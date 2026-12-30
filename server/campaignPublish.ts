import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { showsSampleContact } from './brandBrain.ts';
import { getBaseUrl, getSelectedPage } from './metaConnector.ts';
import { isUncertain, publishToMeta } from './publisher.ts';
import { MEDIA_DIR, getRenderedReelPath } from './reelRenderer.ts';
import { appendAuditLog, loadDatabase, recomputeCampaignHash, saveDatabase, verifyCampaignProducts } from './store.ts';
import type { CampaignRecord, PlatformId, PosterDesign, PublishingJob, StudioDatabase } from './types.ts';

const execFileAsync = promisify(execFile);
const posterFile = (p: PosterDesign) => path.join(MEDIA_DIR, 'posters', `${p.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${p.versionHash}.jpg`);

/** The finished picture of exactly this version of the poster, or null when it was not captured yet. */
export function getPosterPicture(p: PosterDesign | undefined): string | null {
  return p && fs.existsSync(posterFile(p)) ? posterFile(p) : null;
}

export async function savePosterPicture(p: PosterDesign, pngDataUrl: string): Promise<void> {
  const match = /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(pngDataUrl);
  if (!match) throw new Error('The poster picture could not be read.');
  const file = posterFile(p);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = `${file}.raw`;
  fs.writeFileSync(raw, Buffer.from(match[1], 'base64'));
  try {
    await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-frames:v', '1', '-vf', "scale='min(1440,iw)':-2,format=yuvj420p", '-q:v', '2', file]);
  } finally {
    fs.rmSync(raw, { force: true });
  }
}

/** Adds the short link that counts clicks, for campaigns that never got one. */
export function ensureTrackingLink(db: StudioDatabase, campaign: CampaignRecord): void {
  if (db.trackingLinks.some((l) => l.slug === campaign.trackingSlug)) return;
  db.trackingLinks.unshift({
    id: `trk-${crypto.randomUUID().slice(0, 8)}`,
    slug: campaign.trackingSlug,
    campaignId: campaign.id,
    platform: campaign.platform,
    creativeId: campaign.posterId || campaign.reelId,
    destinationUrl: db.brandSettings.customerOrderingUrl || db.brandSettings.androidAppUrl,
    utmSource: campaign.platform,
    utmMedium: 'social_post',
    utmCampaign: campaign.trackingSlug,
    clicks: 0,
    verifiedOrders: 0,
    attributedRevenueInr: 0,
    createdAt: new Date().toISOString(),
  });
}

/** Why this may not be approved or published yet, or null. */
export function sampleContactProblem(db: StudioDatabase, campaign: CampaignRecord): string | null {
  const poster = db.posters.find((p) => p.id === campaign.posterId);
  const c = campaign.generatedContent;
  const text = [c.headline, c.caption, c.callToAction, poster?.storePhone, poster?.headline, poster?.subheadline, poster?.bodyText, poster?.ctaText].join('\n');
  return showsSampleContact(db, text)
    ? 'This still shows the sample phone number or address that came with the template. Enter your real details in My Business first.'
    : null;
}

export class PublishBlocked extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function publishCampaign(
  db: StudioDatabase, campaign: CampaignRecord, platforms: PlatformId[] | undefined, actor: { name: string; role: string }
): Promise<PublishingJob[]> {
  const hash = recomputeCampaignHash(db, campaign);
  if (campaign.approvedVersionHash !== hash || (campaign.state !== 'APPROVED' && campaign.state !== 'SCHEDULED')) {
    saveDatabase(db);
    throw new PublishBlocked('This exact version is not approved. Review and approve it first.', 403);
  }
  const sample = sampleContactProblem(db, campaign);
  if (sample) throw new PublishBlocked(sample, 409);
  const check = verifyCampaignProducts(db, campaign);
  if (!check.ok) {
    Object.assign(campaign, { state: 'CHANGES_REQUESTED', approvedVersionHash: undefined, reviewerNotes: check.errors.join(' ') });
    saveDatabase(db);
    throw new PublishBlocked(`Stopped before publishing: ${check.errors.join(' ')}`, 409);
  }

  const targets = platforms?.length ? platforms : campaign.targetPlatforms;
  const poster = campaign.posterId ? db.posters.find((p) => p.id === campaign.posterId) : undefined;
  const reelFile = campaign.reelId ? getRenderedReelPath(campaign.reelId) : null;
  const file = reelFile || getPosterPicture(poster);
  const c = campaign.generatedContent;
  const link = /^https:/.test(getBaseUrl()) ? `\nOrder: ${getBaseUrl()}/go/${campaign.trackingSlug}` : '';
  const caption = `${c.headline}\n\n${c.caption}\n\n${c.callToAction}${link}\n\n${c.hashtags.join(' ')}`;

  campaign.state = 'PUBLISHING';
  const results: PublishingJob[] = [];
  for (const platform of targets) {
    const idempotencyKey = `${campaign.id}:${platform}:${hash}`;
    const earlier = db.publishingJobs.find((j) => j.idempotencyKey === idempotencyKey && (j.status === 'PUBLISHED' || j.status === 'PUBLISHING'));
    if (earlier) {
      results.push(earlier);
      continue;
    }
    const at = new Date().toISOString();
    const job: PublishingJob = {
      id: `pub-${crypto.randomUUID().slice(0, 8)}`, idempotencyKey, campaignId: campaign.id, posterId: poster?.id, platform,
      status: 'PUBLISHING', attempts: 1, createdAt: at, updatedAt: at,
    };
    db.publishingJobs.unshift(job);
    results.push(job);
    saveDatabase(db);
    if (platform !== 'facebook' && platform !== 'instagram') {
      Object.assign(job, { status: 'MANUAL_EXPORT', errorCategory: 'NOT_CONNECTED', lastError: 'Download the picture or video and share it yourself. This place has no official posting service.' });
    } else if (!getSelectedPage()) {
      Object.assign(job, { status: 'MANUAL_EXPORT', errorCategory: 'NOT_CONNECTED', lastError: 'Facebook and Instagram are not connected.' });
    } else if (!file) {
      Object.assign(job, { status: 'FAILED', errorCategory: 'PERMANENT', lastError: 'The finished picture or video is missing, so nothing was posted. Open it in Publish and approve it again.' });
    } else {
      try {
        const res = await publishToMeta(db, { platform, placement: reelFile ? 'reel' : 'feed', file, caption, aiDisclosure: true });
        Object.assign(job, { status: 'PUBLISHED', platformPostId: res.postId, permalink: res.permalink });
      } catch (err) {
        Object.assign(job, {
          status: 'FAILED', lastError: err instanceof Error ? err.message : 'Publishing failed.',
          errorCategory: !isUncertain(err) && (err as { transient?: boolean }).transient ? 'TRANSIENT' : 'PERMANENT',
        });
      }
    }
    job.updatedAt = new Date().toISOString();
    saveDatabase(db);
  }

  const published = results.some((r) => r.status === 'PUBLISHED');
  const failed = results.some((r) => r.status === 'FAILED');
  // With nothing posted automatically the approval stands, so it can be published once connected.
  campaign.state = failed ? 'FAILED' : published ? 'PUBLISHED' : 'APPROVED';
  if (!published && !failed) campaign.scheduledAtUtc = undefined;
  campaign.updatedAt = new Date().toISOString();
  if (poster) {
    poster.publicationStatus = published ? 'PUBLISHED' : failed ? 'FAILED' : poster.publicationStatus || 'NOT_PUBLISHED';
    poster.isPublishedAsset = published || poster.isPublishedAsset;
  }
  appendAuditLog(db, {
    actor: actor.name, role: actor.role, action: 'PUBLISH_ATTEMPTED', versionHash: hash,
    details: results.map((r) => `${r.platform}: ${r.status}`).join(' | '),
  }, campaign);
  saveDatabase(db);
  return results;
}

const LATE_LIMIT_MS = 2 * 60 * 60_000;

export async function publishDueCampaigns(): Promise<void> {
  const db = loadDatabase();
  for (const campaign of db.campaigns) {
    if (campaign.state !== 'SCHEDULED' || campaign.isDemo || !campaign.scheduledAtUtc) continue;
    const late = Date.now() - new Date(campaign.scheduledAtUtc).getTime();
    if (late < 0) continue;
    if (late > LATE_LIMIT_MS) {
      Object.assign(campaign, {
        state: 'CHANGES_REQUESTED', approvedVersionHash: undefined, scheduledAtUtc: undefined,
        reviewerNotes: 'The studio was not running at the scheduled time, so this was held back. Approve it again to publish.',
      });
      saveDatabase(db);
      continue;
    }
    await publishCampaign(db, campaign, undefined, { name: 'Scheduler', role: 'system' }).catch((err) => console.error(`Campaign ${campaign.id}:`, err.message));
  }
}

/** Puts today's prices into the campaign and its poster. The owner then sees and approves the new version. */
export function refreshCampaignPrices(db: StudioDatabase, campaign: CampaignRecord): boolean {
  const poster = campaign.posterId ? db.posters.find((p) => p.id === campaign.posterId) : undefined;
  let changed = false;
  for (const [id, before] of Object.entries(campaign.productPriceSnapshot || {})) {
    const product = db.products.find((p) => p.id === id);
    if (!product || product.price === before) continue;
    changed = true;
    // Only amounts written as money, and never part of a longer number.
    const money = new RegExp(`(₹\\s*|Rs\\.?\\s*)${String(before).replace('.', '\\.')}(?![\\d.]*\\d)`, 'g');
    const swap = <T,>(v: T): T => (typeof v === 'string' ? (v.replace(money, `$1${product.price}`) as T) : v);
    campaign.productPriceSnapshot[id] = product.price;
    const c = campaign.generatedContent;
    Object.assign(c, { headline: swap(c.headline), caption: swap(c.caption), callToAction: swap(c.callToAction) });
    if (poster) {
      for (const key of ['headline', 'subheadline', 'bodyText', 'offerLabel', 'priceText', 'ctaText'] as const) poster[key] = swap(poster[key]);
      poster.productImages.filter((p) => p.productId === id).forEach((p) => (p.price = product.price));
    }
  }
  return changed;
}
