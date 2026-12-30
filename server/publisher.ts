import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GRAPH, GRAPH_VERSION, getBaseUrl, getSelectedPage, graph, postJson, type GraphError } from './metaConnector.ts';
import { MEDIA_DIR } from './reelRenderer.ts';
import { getSessionSecret } from './secrets.ts';
import { getEffectiveSupabaseServiceRoleKey, uploadAssetToSupabaseStorage } from './supabaseConnector.ts';
import type { KitPlacement, StudioDatabase } from './types.ts';

export interface PublishResult {
  postId?: string;
  permalink?: string;
}

export interface PublishJob {
  platform: 'instagram' | 'facebook';
  placement: Exclude<KitPlacement, 'message'>;
  /** Absolute path of the JPEG or MP4. */
  file: string;
  caption: string;
  aiDisclosure: boolean;
}

const isVideo = (file: string) => file.endsWith('.mp4');

/** Marks the one request that makes a post live. If it gets no answer, the post may exist. */
async function goLive<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if ((err as GraphError).noAnswer) throw Object.assign(new Error('Meta did not answer, so this may already be live. Check the account before trying again.'), { uncertain: true });
    throw err;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---- Public links: Instagram collects pictures from a web address, it does not accept uploads. ---- */

const LINK_LIFETIME_MS = 60 * 60_000;
const sign = (name: string, expires: number) =>
  crypto.createHmac('sha256', getSessionSecret()).update(`media:${name}:${expires}`).digest('base64url');

/** Serves one file to anyone holding a signed link that has not expired. */
export function resolveSignedMedia(name: string, expires: number, signature: string): string | null {
  if (!Number.isFinite(expires) || expires < Date.now()) return null;
  const expected = Buffer.from(sign(name, expires));
  const given = Buffer.from(String(signature));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  const full = path.resolve(MEDIA_DIR, name);
  return full.startsWith(MEDIA_DIR + path.sep) && fs.existsSync(full) ? full : null;
}

const isPublicAddress = (url: string) => /^https:\/\//.test(url) && !/\/\/(localhost|127\.|10\.|192\.168\.|\[)/.test(url);

/** null when Instagram has no way to fetch pictures from this studio. */
export function howPicturesArePublic(db: StudioDatabase): 'supabase' | 'address' | null {
  if (db.supabaseConfig.connectionStatus === 'CONNECTED' && getEffectiveSupabaseServiceRoleKey()) return 'supabase';
  return isPublicAddress(getBaseUrl()) ? 'address' : null;
}

async function publicPictureUrl(db: StudioDatabase, file: string): Promise<string> {
  const how = howPicturesArePublic(db);
  if (how === 'supabase') {
    const up = await uploadAssetToSupabaseStorage(
      db.supabaseConfig, 'marketing-published', `${crypto.randomUUID()}.jpg`, `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`
    );
    if (up.ok && up.publicUrl) return up.publicUrl;
    throw new Error(`The picture could not be uploaded to Supabase: ${up.error}`);
  }
  if (how === 'address') {
    const name = path.relative(MEDIA_DIR, file);
    const expires = Date.now() + LINK_LIFETIME_MS;
    return `${getBaseUrl()}/public-media/${expires}/${sign(name, expires)}/${name.split(path.sep).map(encodeURIComponent).join('/')}`;
  }
  throw new Error('Instagram needs a public web link to collect pictures. Add your Supabase service key in Connections, or set the public address of this studio.');
}

/* ---- Instagram ---- */

async function instagram(db: StudioDatabase, job: PublishJob): Promise<PublishResult> {
  const page = getSelectedPage();
  if (!page) throw new Error('Facebook and Instagram are not connected.');
  if (!page.instagramAccountId) throw new Error(`No Instagram professional account is linked to the Page "${page.name}".`);
  const auth = { Authorization: `Bearer ${page.accessToken}` };
  const account = `${GRAPH}/${page.instagramAccountId}`;
  const disclose = job.aiDisclosure ? { is_ai_generated: true } : {};
  const caption = job.placement === 'story' ? {} : { caption: job.caption };

  let container: string;
  if (isVideo(job.file)) {
    const made = await graph<{ id: string }>(`${account}/media`, postJson({
      media_type: job.placement === 'story' ? 'STORIES' : 'REELS', upload_type: 'resumable', ...caption, ...disclose,
    }, auth));
    container = made.id;
    const bytes = fs.readFileSync(job.file);
    await graph(`https://rupload.facebook.com/ig-api-upload/${GRAPH_VERSION}/${container}`, {
      method: 'POST',
      headers: { Authorization: `OAuth ${page.accessToken}`, offset: '0', file_size: String(bytes.length) },
      body: bytes,
    }, 5 * 60_000);
  } else {
    const made = await graph<{ id: string }>(`${account}/media`, postJson({
      ...(job.placement === 'story' ? { media_type: 'STORIES' } : {}), image_url: await publicPictureUrl(db, job.file), ...caption, ...disclose,
    }, auth));
    container = made.id;
  }

  // Meta prepares the file first. Publishing before it is FINISHED fails.
  const deadline = Date.now() + 6 * 60_000;
  for (;;) {
    const { status_code: code, status } = await graph<{ status_code: string; status?: string }>(`${GRAPH}/${container}?fields=status_code,status`, { headers: auth });
    if (code === 'FINISHED') break;
    if (code === 'ERROR' || code === 'EXPIRED') throw new Error(`Instagram could not use this file: ${status || code}`);
    if (Date.now() > deadline) throw new Error('Instagram is still preparing the file. Nothing was posted; try again in a few minutes.');
    await wait(isVideo(job.file) ? 15_000 : 4_000);
  }
  const published = await goLive(graph<{ id: string }>(`${account}/media_publish`, postJson({ creation_id: container }, auth), 120_000));
  const link = await graph<{ permalink?: string }>(`${GRAPH}/${published.id}?fields=permalink`, { headers: auth }).catch(() => undefined);
  return { postId: published.id, permalink: link?.permalink };
}

/* ---- Facebook Page ---- */

async function uploadPhoto(pageId: string, token: string, file: string, fields: Record<string, string>): Promise<{ id: string; post_id?: string }> {
  const form = new FormData();
  form.set('source', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), 'photo.jpg');
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return graph(`${GRAPH}/${pageId}/photos`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form }, 120_000);
}

async function facebook(job: PublishJob): Promise<PublishResult> {
  const page = getSelectedPage();
  if (!page) throw new Error('Facebook is not connected.');
  const auth = { Authorization: `Bearer ${page.accessToken}` };

  if (!isVideo(job.file)) {
    if (job.placement === 'story') {
      const photo = await uploadPhoto(page.id, page.accessToken, job.file, { published: 'false' });
      const story = await goLive(graph<{ post_id?: string }>(`${GRAPH}/${page.id}/photo_stories`, postJson({ photo_id: photo.id }, auth)));
      return { postId: story.post_id || photo.id };
    }
    const post = await goLive(uploadPhoto(page.id, page.accessToken, job.file, { caption: job.caption }));
    const id = post.post_id || post.id;
    return { postId: id, permalink: `https://www.facebook.com/${id}` };
  }

  const edge = job.placement === 'story' ? 'video_stories' : 'video_reels';
  const start = await graph<{ video_id: string; upload_url?: string }>(`${GRAPH}/${page.id}/${edge}`, postJson({ upload_phase: 'start' }, auth));
  const uploadUrl = start.upload_url && new URL(start.upload_url).hostname === 'rupload.facebook.com'
    ? start.upload_url
    : `https://rupload.facebook.com/video-upload/${GRAPH_VERSION}/${start.video_id}`;
  const bytes = fs.readFileSync(job.file);
  await graph(uploadUrl, {
    method: 'POST',
    headers: { Authorization: `OAuth ${page.accessToken}`, offset: '0', file_size: String(bytes.length) },
    body: bytes,
  }, 5 * 60_000);
  const finish = await goLive(graph<{ post_id?: string }>(`${GRAPH}/${page.id}/${edge}`, postJson({
    upload_phase: 'finish',
    video_id: start.video_id,
    ...(job.placement === 'story' ? {} : { video_state: 'PUBLISHED', description: job.caption }),
    ...(job.aiDisclosure ? { is_ai_generated: true } : {}),
  }, auth), 120_000));
  return {
    postId: finish.post_id || start.video_id,
    permalink: job.placement === 'story' ? undefined : `https://www.facebook.com/reel/${start.video_id}`,
  };
}

/**
 * Publishes one file. An error with `uncertain` means the final request got no
 * answer: it may be live, so it must not be sent again without looking.
 */
export async function publishToMeta(db: StudioDatabase, job: PublishJob): Promise<PublishResult> {
  if (!fs.existsSync(job.file)) throw new Error('The file to publish is missing. Press Make to create it again.');
  return job.platform === 'instagram' ? instagram(db, job) : facebook(job);
}

export const isUncertain = (err: unknown) => Boolean((err as { uncertain?: boolean })?.uncertain);
