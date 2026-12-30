import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
import { content, product, useTempStudio } from './helpers.ts';

const dir = useTempStudio();
process.env.APP_URL = 'https://studio.example.com';
const { loadDatabase } = await import('../server/store.ts');
const { fingerprint } = await import('../server/autopilot.ts');
const { approveKit, listTargets, publishDueKits } = await import('../server/delivery.ts');
const { updateSecrets } = await import('../server/secrets.ts');
const { resolveSignedMedia } = await import('../server/publisher.ts');

type Call = { url: string; method: string; body: unknown; headers: Record<string, string> };
let calls: Call[] = [];
let answer: (c: Call) => unknown;
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body instanceof FormData ? Object.fromEntries(init.body) : init.body;
  const call = { url: String(input), method: init.method || 'GET', body, headers: (init.headers || {}) as Record<string, string> };
  calls.push(call);
  const reply = answer(call);
  if (reply instanceof Error) throw reply;
  const error = Boolean((reply as { error?: unknown }).error);
  return new Response(JSON.stringify(reply), { status: error ? 400 : 200 });
}) as typeof fetch;

const happy = (c: Call): unknown => {
  if (c.url.includes('rupload')) return { success: true };
  if (c.url.includes('status_code')) return { status_code: 'FINISHED' };
  if (c.url.includes('fields=permalink')) return { permalink: 'https://instagram.com/p/x' };
  if (c.url.endsWith('/video_reels') && (c.body as { upload_phase: string }).upload_phase === 'start') return { video_id: 'v1', upload_url: 'https://rupload.facebook.com/video-upload/v1' };
  return { id: 'new-id', success: true };
};
const owner = { name: 'Owner', role: 'owner' };
let kit: ReturnType<typeof makeKit>;

function makeKit() {
  const folder = path.join(dir, '.studio-data/media/kit-1');
  fs.mkdirSync(folder, { recursive: true });
  for (const f of ['reel.mp4', 'post.jpg', 'story.jpg']) fs.writeFileSync(path.join(folder, f), `file ${f}`);
  const k = {
    id: 'kit-1', idea: 'x', source: 'owner', language: 'Hinglish', formats: ['reel', 'post', 'story'], characterIds: [], productIds: ['p1'], visualMode: 'animated',
    visualStyle: 'real-photo', status: 'AWAITING_APPROVAL', progress: 100, message: '', models: {}, prompts: [], readiness: [], cost: { lines: [], approvedInr: 0, spentInr: 0 },
    content: content(), issues: [], notes: [], priceSnapshot: { p1: 475 }, assets: { scenes: [], reelFile: 'kit-1/reel.mp4', postFile: 'kit-1/post.jpg', storyFile: 'kit-1/story.jpg' },
    targets: [], deliveries: [], aiDisclosure: true, feedback: [], createdAt: '', updatedAt: '',
  } as never as import('../server/types.ts').MarketingKit;
  k.contentHash = fingerprint(k);
  return k;
}

beforeEach(() => {
  calls = [];
  answer = happy;
  updateSecrets({ meta: { selectedPageId: 'page', pages: [{ id: 'page', name: 'Shop', accessToken: 'tok', instagramAccountId: 'ig' }] } });
  const db = loadDatabase();
  db.products = [product()] as never;
  kit = makeKit();
  db.kits = [kit];
});

const approve = (over = {}) => approveKit(loadDatabase(), kit, { expectedHash: kit.contentHash!, targets: listTargets(loadDatabase(), kit), ...over }, owner);

test('nothing is published without approval', async () => {
  await publishDueKits();
  assert.equal(calls.length, 0);
});

test('approval publishes to every chosen place with the right requests', async () => {
  approve();
  await publishDueKits();
  assert.equal(kit.status, 'PUBLISHED');
  assert.equal(kit.deliveries.length, 6);
  const reel = calls.find((c) => c.url.endsWith('/ig/media') && (c.body as { media_type?: string }).media_type === 'REELS')!;
  assert.deepEqual(reel.body, { media_type: 'REELS', upload_type: 'resumable', caption: 'Aashirvaad Atta 10 kg ₹475\n\n#Balaji', is_ai_generated: true });
  const story = calls.find((c) => (c.body as { media_type?: string })?.media_type === 'STORIES')!;
  assert.match((story.body as { image_url: string }).image_url, /^https:\/\/studio\.example\.com\/public-media\/\d+\/[\w-]+\/kit-1\/story\.jpg$/);
  const finish = calls.find((c) => (c.body as { upload_phase?: string })?.upload_phase === 'finish')!;
  assert.equal((finish.body as { video_state: string }).video_state, 'PUBLISHED');
  assert.ok(calls.every((c) => !c.url.includes('tok')), 'access tokens stay out of addresses');
});

test('publishing twice does not post twice', async () => {
  approve({ targets: [{ platform: 'facebook', placement: 'feed' }] });
  await publishDueKits();
  const count = calls.length;
  await publishDueKits();
  assert.equal(calls.length, count);
  assert.throws(() => approve({ targets: [{ platform: 'facebook', placement: 'feed' }] }), /already published/);
});

test('a file changed after approval is not published', async () => {
  approve();
  fs.writeFileSync(path.join(dir, '.studio-data/media/kit-1/post.jpg'), 'different');
  await publishDueKits();
  assert.equal(calls.length, 0);
  assert.equal(kit.status, 'NEEDS_ATTENTION');
});

test('an old version cannot be approved', () => {
  kit.content!.caption = 'New words';
  assert.throws(() => approve(), /changed while you were looking/);
});

test('a price change or empty shelf stops both approval and publishing', async () => {
  const db = loadDatabase();
  db.products[0].price = 480;
  assert.throws(() => approve(), /now costs ₹480/);
  db.products[0].price = 475;
  approve();
  Object.assign(db.products[0], { stockQty: 0, inStock: false });
  await publishDueKits();
  assert.equal(calls.length, 0);
  assert.match(kit.error!, /out of stock/);
});

test('scheduled posts wait for their time, and very late ones ask again', async () => {
  approve({ scheduledAtUtc: new Date(Date.now() + 3_600_000).toISOString() });
  await publishDueKits();
  assert.equal(calls.length, 0);
  kit.scheduledAtUtc = new Date(Date.now() - 60_000).toISOString();
  await publishDueKits();
  assert.equal(kit.status, 'PUBLISHED');

  kit = makeKit();
  loadDatabase().kits = [kit];
  calls = [];
  approve({ scheduledAtUtc: new Date(Date.now() + 1000).toISOString() });
  kit.scheduledAtUtc = new Date(Date.now() - 5 * 3_600_000).toISOString();
  await publishDueKits();
  assert.equal(calls.length, 0);
  assert.equal(kit.status, 'NEEDS_ATTENTION');
});

test('no answer to the final request is never retried blindly', async () => {
  answer = (c) => (c.url.endsWith('/media_publish') ? new Error('socket closed') : happy(c));
  approve({ targets: [{ platform: 'instagram', placement: 'reel' }] });
  await publishDueKits();
  assert.equal(kit.deliveries[0].status, 'UNKNOWN');
  const count = calls.length;
  await publishDueKits();
  assert.equal(calls.length, count);
});

test('a busy answer is retried later, a refusal is not', async () => {
  answer = () => ({ error: { message: 'Try later', is_transient: true } });
  approve({ targets: [{ platform: 'facebook', placement: 'feed' }] });
  await publishDueKits();
  assert.equal(kit.status, 'SCHEDULED');
  assert.ok(new Date(kit.scheduledAtUtc!).getTime() > Date.now());

  kit = makeKit();
  loadDatabase().kits = [kit];
  answer = () => ({ error: { message: 'Not allowed' } });
  approve({ targets: [{ platform: 'facebook', placement: 'feed' }] });
  await publishDueKits();
  assert.equal(kit.deliveries[0].status, 'FAILED');
});

test('signed picture links cannot be changed or reused later', () => {
  assert.equal(resolveSignedMedia('kit-1/post.jpg', Date.now() + 1000, 'wrong'), null);
  assert.equal(resolveSignedMedia('../secrets.json', Date.now() + 1000, 'wrong'), null);
});
