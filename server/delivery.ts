import path from 'node:path';
import { KitError, fingerprint, getKits, isBusy } from './autopilot.ts';
import { getSelectedPage } from './metaConnector.ts';
import { howPicturesArePublic, isUncertain, publishToMeta } from './publisher.ts';
import { MEDIA_DIR } from './reelRenderer.ts';
import { appendAuditLog, loadDatabase, saveDatabase } from './store.ts';
import type { KitDelivery, KitTarget, MarketingKit, StudioDatabase } from './types.ts';
import { getWhatsAppStatus, sendWhatsAppCampaign } from './whatsapp.ts';

const now = () => new Date().toISOString();
const same = (a: KitTarget, b: KitTarget) => a.platform === b.platform && a.placement === b.placement;

const FILE_FOR: Record<KitTarget['placement'], (k: MarketingKit) => string | undefined> = {
  reel: (k) => k.assets.reelFile,
  feed: (k) => k.assets.postFile,
  story: (k) => k.assets.storyFile,
  message: (k) => k.assets.postFile,
};

export interface TargetOption extends KitTarget {
  ready: boolean;
  /** Why it cannot be used yet, in the owner's words. */
  reason?: string;
}

/** Every place this kit could go, and what is missing for the ones that are not ready. */
export function listTargets(db: StudioDatabase, kit: MarketingKit): TargetOption[] {
  const page = getSelectedPage();
  const pictures = howPicturesArePublic(db);
  const wa = getWhatsAppStatus(db);
  const options: TargetOption[] = [];
  const add = (platform: KitTarget['platform'], placement: KitTarget['placement'], reason?: string) =>
    options.push({ platform, placement, ready: !reason, reason });

  const ig = !page ? 'Connect Facebook and Instagram first.' : !page.instagramAccountId ? 'No Instagram professional account is linked to your Page.' : undefined;
  const igPicture = ig || (pictures ? undefined : 'Instagram needs a public link for pictures. See Connections.');
  const fb = page ? undefined : 'Connect your Facebook Page first.';
  if (kit.formats.includes('reel')) {
    add('instagram', 'reel', ig);
    add('facebook', 'reel', fb);
  }
  if (kit.formats.includes('post')) {
    add('instagram', 'feed', igPicture);
    add('facebook', 'feed', fb);
  }
  if (kit.formats.includes('story')) {
    add('instagram', 'story', igPicture);
    add('facebook', 'story', fb);
  }
  if (kit.formats.includes('whatsapp')) {
    add('whatsapp', 'message',
      !wa.configured ? 'Connect WhatsApp Business first.'
        : !wa.template ? 'Enter your approved template name in Connections.'
          : !wa.enabled ? 'Paid WhatsApp messages are switched off.'
            : !wa.recipients ? 'No customer with a number has agreed to messages yet.' : undefined);
  }
  return options;
}

/** Stock and prices are checked again at approval and again at the moment of publishing. */
export function findCatalogueChanges(db: StudioDatabase, kit: MarketingKit): string[] {
  return Object.entries(kit.priceSnapshot).flatMap(([id, price]) => {
    const p = db.products.find((x) => x.id === id);
    if (!p) return ['A product in this piece was removed from your catalogue.'];
    if (!p.active || !p.inStock || p.stockQty <= 0) return [`${p.name.trim()} is out of stock.`];
    if (p.price !== price) return [`${p.name.trim()} now costs ₹${p.price}, but this piece says ₹${price}.`];
    return [];
  });
}

export interface Approval {
  expectedHash: string;
  targets: KitTarget[];
  scheduledAtUtc?: string;
}

/** The owner's permission. It covers exactly the files and words they were looking at, and nothing else. */
export function approveKit(db: StudioDatabase, kit: MarketingKit, input: Approval, actor: { name: string; role: string }): void {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  if (!kit.content || !kit.contentHash || !['AWAITING_APPROVAL', 'SCHEDULED', 'PARTLY_PUBLISHED', 'NEEDS_ATTENTION', 'PUBLISHED'].includes(kit.status)) {
    throw new KitError('Make the video and images first, then approve them.');
  }
  if (kit.issues.length) throw new KitError('Fix the highlighted problems first.');
  const current = fingerprint(kit);
  if (input.expectedHash !== current || kit.contentHash !== current) {
    throw new KitError('This piece changed while you were looking at it. Check the latest version and approve again.', 409);
  }
  const changes = findCatalogueChanges(db, kit);
  if (changes.length) throw new KitError(`${changes.join(' ')} Rewrite the script so it matches.`, 409);

  const options = listTargets(db, kit);
  const targets = options.filter((o) => (input.targets || []).some((t) => same(t, o)));
  if (!targets.length) throw new KitError('Choose at least one place to publish.');
  const blocked = targets.find((t) => !t.ready);
  if (blocked) throw new KitError(blocked.reason || 'That place is not connected.');

  let when: string | undefined;
  if (input.scheduledAtUtc) {
    const at = new Date(input.scheduledAtUtc);
    if (Number.isNaN(at.getTime())) throw new KitError('That date and time is not valid.');
    if (at.getTime() < Date.now() - 60_000) throw new KitError('Choose a time in the future.');
    when = at.toISOString();
  }
  // Places that already have the post keep their record and are not posted to twice.
  const done = kit.deliveries.filter((d) => d.status === 'PUBLISHED');
  const pending = targets.filter((t) => !done.some((d) => same(d, t)));
  if (!pending.length) throw new KitError('It is already published in every place you chose.');
  Object.assign(kit, {
    targets: targets.map(({ platform, placement }) => ({ platform, placement })),
    approvedHash: current, approvedBy: actor.name, approvedAt: now(), scheduledAtUtc: when, error: undefined,
    status: 'SCHEDULED', message: when ? 'Approved and scheduled.' : 'Approved. Publishing now...', updatedAt: now(),
    deliveries: [
      ...done,
      ...pending.map((t): KitDelivery => {
        const before = kit.deliveries.find((d) => same(d, t));
        return { platform: t.platform, placement: t.placement, status: 'PENDING', attempts: before?.attempts || 0, sentTo: before?.sentTo, updatedAt: now() };
      }),
    ],
  });
  appendAuditLog(db, {
    actor: actor.name, role: actor.role, action: 'KIT_APPROVED', versionHash: current,
    details: `Approved "${kit.content.title}" for ${targets.map((t) => `${t.platform} ${t.placement}`).join(', ')}${when ? ` at ${when}` : ' now'}.`,
  });
  saveDatabase(db);
}

export function cancelSchedule(db: StudioDatabase, kit: MarketingKit, actor: { name: string; role: string }): void {
  if (kit.status !== 'SCHEDULED') throw new KitError('This piece is not scheduled.');
  Object.assign(kit, {
    status: 'AWAITING_APPROVAL', message: 'Schedule cancelled.', scheduledAtUtc: undefined, approvedHash: undefined, approvedBy: undefined, approvedAt: undefined,
    deliveries: kit.deliveries.filter((d) => d.status === 'PUBLISHED'), updatedAt: now(),
  });
  appendAuditLog(db, { actor: actor.name, role: actor.role, action: 'KIT_SCHEDULE_CANCELLED', details: `Cancelled "${kit.content?.title}".` });
  saveDatabase(db);
}

const MAX_ATTEMPTS = 3;

function hold(db: StudioDatabase, kit: MarketingKit, error: string): void {
  Object.assign(kit, { status: 'NEEDS_ATTENTION', error, message: 'Not published.', approvedHash: undefined, scheduledAtUtc: undefined, updatedAt: now() });
  appendAuditLog(db, { actor: 'Scheduler', role: 'system', action: 'KIT_HELD', details: `"${kit.content?.title}": ${error}` });
  saveDatabase(db);
}

export async function publishKit(db: StudioDatabase, kit: MarketingKit): Promise<void> {
  if (!kit.approvedHash || kit.approvedHash !== fingerprint(kit)) return hold(db, kit, 'The approved version no longer matches the files. Please check and approve it again.');
  const changes = findCatalogueChanges(db, kit);
  if (changes.length) return hold(db, kit, `Stopped before publishing: ${changes.join(' ')}`);

  Object.assign(kit, { status: 'PUBLISHING', message: 'Publishing...', error: undefined, updatedAt: now() });
  saveDatabase(db);
  const caption = [kit.content!.caption, kit.content!.hashtags.join(' ')].filter(Boolean).join('\n\n');
  let retryLater = false;

  for (const d of kit.deliveries) {
    if (d.status !== 'PENDING') continue;
    const name = FILE_FOR[d.placement](kit);
    Object.assign(d, { status: 'SENDING', attempts: d.attempts + 1, error: undefined, updatedAt: now() });
    saveDatabase(db);
    try {
      if (!name) throw new Error('The file for this place was not made.');
      const file = path.join(MEDIA_DIR, name);
      if (d.platform === 'whatsapp') {
        const sentTo = new Set(d.sentTo || []);
        const res = await sendWhatsAppCampaign(db, file, kit.content!.whatsappMessage, sentTo, (id) => {
          sentTo.add(id);
          d.sentTo = [...sentTo];
          saveDatabase(db);
        });
        Object.assign(d, { status: res.sent || !res.failed ? 'PUBLISHED' : 'FAILED', sentCount: sentTo.size, failedCount: res.failed, error: res.firstError });
      } else {
        const res = await publishToMeta(db, {
          platform: d.platform, placement: d.placement as 'reel' | 'feed' | 'story', file, caption, aiDisclosure: kit.aiDisclosure,
        });
        Object.assign(d, { status: 'PUBLISHED', ...res });
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Publishing failed.';
      const again = !isUncertain(err) && Boolean((err as { transient?: boolean }).transient) && d.attempts < MAX_ATTEMPTS;
      retryLater ||= again;
      Object.assign(d, { status: isUncertain(err) ? 'UNKNOWN' : again ? 'PENDING' : 'FAILED', error: text });
    }
    d.updatedAt = now();
    saveDatabase(db);
  }

  const count = (s: KitDelivery['status']) => kit.deliveries.filter((d) => d.status === s).length;
  const published = count('PUBLISHED');
  const all = kit.deliveries.length;
  if (retryLater) {
    Object.assign(kit, { status: 'SCHEDULED', scheduledAtUtc: new Date(Date.now() + 5 * 60_000).toISOString(), message: 'Meta was busy. Trying the rest again in 5 minutes.' });
  } else {
    Object.assign(kit, {
      status: published === all ? 'PUBLISHED' : published ? 'PARTLY_PUBLISHED' : 'NEEDS_ATTENTION',
      message: published === all ? 'Published everywhere you chose.' : `${published} of ${all} places published.`,
      error: published === all ? undefined : kit.deliveries.filter((d) => d.error).map((d) => `${d.platform} ${d.placement}: ${d.error}`).join(' '),
    });
  }
  kit.updatedAt = now();
  appendAuditLog(db, {
    actor: kit.approvedBy || 'Scheduler', role: 'system', action: 'KIT_PUBLISHED', versionHash: kit.approvedHash,
    details: `"${kit.content!.title}": ${kit.deliveries.map((d) => `${d.platform} ${d.placement} ${d.status}`).join(', ')}.`,
  });
  saveDatabase(db);
}

/** A post meant for this morning should not appear tonight just because the computer was off. */
const LATE_LIMIT_MS = 2 * 60 * 60_000;

export async function publishDueKits(): Promise<void> {
  const db = loadDatabase();
  for (const kit of getKits(db)) {
    if (kit.status !== 'SCHEDULED') continue;
    const due = kit.scheduledAtUtc ? new Date(kit.scheduledAtUtc).getTime() : 0;
    if (due > Date.now()) continue;
    if (due && Date.now() - due > LATE_LIMIT_MS) {
      hold(db, kit, 'The studio was not running at the scheduled time, so this was held back. Approve it again to publish.');
      continue;
    }
    await publishKit(db, kit);
  }
}
