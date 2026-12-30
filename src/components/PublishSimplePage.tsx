import React, { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Instagram,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { CampaignRecord, PlatformId, PosterDesign, ReelProject, StudioStatePayload } from '../types/studio';
import { ContentCalendarPage } from './GalleryCalendarPages';
import { PosterThumb, ReelThumb } from './CreationThumb';
import { PosterCanvas } from './PosterCanvas';

type PublishTab = 'workflow' | 'calendar' | 'history';
type SimplePublishStatus = 'Draft' | 'Needs Approval' | 'Approved' | 'Scheduled' | 'Published' | 'Failed';

interface PublishCandidate {
  key: string;
  kind: 'campaign' | 'poster' | 'reel';
  campaignId?: string;
  posterId?: string;
  reelId?: string;
  title: string;
  caption: string;
  cta: string;
  status: SimplePublishStatus;
  exactApproved: boolean;
  versionHash?: string;
  scheduledAtUtc?: string;
  updatedAt: string;
  poster?: PosterDesign;
  reel?: ReelProject;
  campaign?: CampaignRecord;
}

interface PublishSimplePageProps {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onGoToCreate: () => void;
  onGoToIntegrations: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

function mapCampaignStatus(c: CampaignRecord): SimplePublishStatus {
  if (c.state === 'PUBLISHED') return 'Published';
  if (c.state === 'SCHEDULED') return 'Scheduled';
  if (c.state === 'APPROVED' && c.approvedVersionHash === c.versionHash) return 'Approved';
  if (c.state === 'FAILED') return 'Failed';
  if (c.state === 'IN_REVIEW' || c.state === 'GENERATED' || c.state === 'CHANGES_REQUESTED') {
    return 'Needs Approval';
  }
  return 'Draft';
}

export function PublishSimplePage({
  state,
  onRefreshState,
  onGoToCreate,
  onGoToIntegrations,
  onToast,
}: PublishSimplePageProps) {
  const [tab, setTab] = useState<PublishTab>('workflow');

  // Build unified selectable publishable items
  const candidates: PublishCandidate[] = useMemo(() => {
    const list: PublishCandidate[] = [];
    const seenPosterIds = new Set<string>();
    const seenReelIds = new Set<string>();

    for (const c of state.campaigns) {
      const poster = c.posterId ? state.posters.find((p) => p.id === c.posterId) : undefined;
      const reel = c.reelId ? state.reels.find((r) => r.id === c.reelId) : undefined;
      if (poster) seenPosterIds.add(poster.id);
      if (reel) seenReelIds.add(reel.id);

      list.push({
        key: `camp:${c.id}`,
        kind: 'campaign',
        campaignId: c.id,
        posterId: poster?.id,
        reelId: reel?.id,
        title: c.title,
        caption: c.generatedContent.caption || '',
        cta: c.generatedContent.callToAction || 'Order Now',
        status: mapCampaignStatus(c),
        exactApproved: c.approvedVersionHash === c.versionHash && (c.state === 'APPROVED' || c.state === 'SCHEDULED'),
        versionHash: c.versionHash,
        scheduledAtUtc: c.scheduledAtUtc,
        updatedAt: c.updatedAt,
        poster,
        reel,
        campaign: c,
      });
    }

    for (const p of state.posters) {
      if (seenPosterIds.has(p.id)) continue;
      list.push({
        key: `poster:${p.id}`,
        kind: 'poster',
        posterId: p.id,
        title: p.title,
        caption: `${p.headline}\n\n${p.bodyText}`,
        cta: p.ctaText || 'Order Now',
        status: p.isPublishedAsset ? 'Published' : p.approvalStatus === 'APPROVED' ? 'Approved' : 'Needs Approval',
        exactApproved: p.approvalStatus === 'APPROVED',
        versionHash: p.versionHash,
        updatedAt: p.updatedAt,
        poster: p,
      });
    }

    for (const r of state.reels) {
      if (seenReelIds.has(r.id)) continue;
      list.push({
        key: `reel:${r.id}`,
        kind: 'reel',
        reelId: r.id,
        title: r.title,
        caption: r.caption || r.hookLine || '',
        cta: r.endCardCta || 'Order Now',
        status: r.approvedForPublish ? 'Approved' : 'Needs Approval',
        exactApproved: Boolean(r.approvedForPublish),
        updatedAt: r.updatedAt,
        reel: r,
      });
    }

    return list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [state.campaigns, state.posters, state.reels]);

  const [selectedKey, setSelectedKey] = useState<string>(candidates[0]?.key || '');
  const selected = candidates.find((c) => c.key === selectedKey) || candidates[0];

  const [channels, setChannels] = useState<Array<'instagram' | 'facebook'>>(['instagram']);
  const [captionDraft, setCaptionDraft] = useState<string>('');
  const [ctaDraft, setCtaDraft] = useState<string>('');
  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [scheduleDatetimeLocal, setScheduleDatetimeLocal] = useState<string>(() => {
    // Shown and read as Indian time, whatever this computer is set to.
    return new Date(Date.now() + 7.5 * 3600 * 1000).toISOString().slice(0, 16);
  });
  const [busy, setBusy] = useState(false);
  const captureRef = useRef<HTMLDivElement>(null);

  /** Saves the poster exactly as shown, so the published picture is the approved one. */
  const savePicture = async (poster: PosterDesign) => {
    if (!captureRef.current) throw new Error('The poster is not on screen yet. Please try again.');
    await document.fonts.ready;
    const pngDataUrl = await toPng(captureRef.current, { pixelRatio: 2, backgroundColor: poster.backgroundColor || '#ffffff' });
    await apiFetch(`/api/posters/${poster.id}/picture`, { method: 'POST', body: JSON.stringify({ pngDataUrl }) });
  };

  const selectCandidate = (cand: PublishCandidate) => {
    setSelectedKey(cand.key);
    setCaptionDraft(cand.caption);
    setCtaDraft(cand.cta);
  };

  const activeCaption = captionDraft || selected?.caption || '';
  const activeCta = ctaDraft || selected?.cta || '';

  const toggleChannel = (ch: 'instagram' | 'facebook') => {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((x) => x !== ch) : prev) : [...prev, ch]
    );
  };

  const handleApproveSelected = async (): Promise<string | undefined> => {
    if (!selected) return undefined;
    setBusy(true);
    try {
      let campaignId = selected.campaignId;
      if (selected.poster && !selected.reelId) await savePicture(selected.poster);
      if (selected.kind === 'campaign' && campaignId) {
        // Persist edited caption/cta first if changed
        if (
          selected.campaign &&
          (activeCaption !== selected.campaign.generatedContent.caption ||
            activeCta !== selected.campaign.generatedContent.callToAction)
        ) {
          await apiFetch(`/api/campaigns/${campaignId}`, {
            method: 'PUT',
            body: JSON.stringify({
              generatedContent: {
                ...selected.campaign.generatedContent,
                caption: activeCaption,
                callToAction: activeCta,
              },
            }),
          });
        }
        const res = await apiFetch<{ campaign: CampaignRecord }>(`/api/campaigns/${campaignId}/approve`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        campaignId = res.campaign.id;
      } else if (selected.kind === 'poster' && selected.posterId) {
        const res = await apiFetch<{ campaign: CampaignRecord }>(`/api/posters/${selected.posterId}/approve`, {
          method: 'POST',
        });
        campaignId = res.campaign.id;
      } else if (selected.kind === 'reel' && selected.reelId) {
        const res = await apiFetch<{ campaign: CampaignRecord }>(`/api/reels/${selected.reelId}/approve`, {
          method: 'POST',
        });
        campaignId = res.campaign.id;
      }
      await onRefreshState();
      if (campaignId) setSelectedKey(`camp:${campaignId}`);
      onToast('Creative approved for exact-version publishing.');
      return campaignId;
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval blocked.', 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPublishing = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      let targetCampaignId = selected.campaignId;

      // Ensure owner-approved exact campaign version before publishing or scheduling
      if (!selected.exactApproved || !targetCampaignId) {
        onToast('Please approve this exact creative version first.', 'error');
        setBusy(false);
        return;
      }

      if (publishMode === 'schedule') {
        const iso = new Date(`${scheduleDatetimeLocal}:00+05:30`).toISOString();
        await apiFetch(`/api/campaigns/${targetCampaignId}/schedule`, {
          method: 'POST',
          body: JSON.stringify({
            scheduledAtUtc: iso,
            targetPlatforms: channels as PlatformId[],
          }),
        });
        await onRefreshState();
        onToast('Scheduled successfully!');
      } else {
        const res = await apiFetch<{ jobs: Array<{ platform: string; status: string; lastError?: string }> }>(
          '/api/publish',
          {
            method: 'POST',
            body: JSON.stringify({
              campaignId: targetCampaignId,
              platforms: channels as PlatformId[],
            }),
          }
        );
        await onRefreshState();
        const failed = res.jobs.find((j) => j.status === 'FAILED');
        if (failed?.lastError) {
          onToast(failed.lastError, 'error');
        } else {
          onToast(`Published: ${res.jobs.map((j) => `${j.platform} (${j.status})`).join(', ')}`);
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Publishing action failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {selected?.poster && (
        <div aria-hidden className="pointer-events-none fixed top-0 -left-[2000px]">
          <div ref={captureRef} style={{ width: 540 }}>
            <PosterCanvas poster={selected.poster} brandSettings={state.brandSettings} />
          </div>
        </div>
      )}
      {/* Sub-navigation inside Publish */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="studio-card no-scrollbar flex max-w-full overflow-x-auto p-1">
          {[
            { id: 'workflow' as const, label: 'Publish & Schedule', icon: Send },
            { id: 'calendar' as const, label: 'Content Calendar', icon: Calendar },
            { id: 'history' as const, label: `Publishing History (${state.publishingJobs.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-colors ${
                  active
                    ? 'bg-[#EA580C] text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Meta Account Status Strip */}
        <div className="flex items-center gap-2 text-[13px]">
          {state.metaIntegration.connected ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Connected: {state.metaIntegration.pageName || 'Meta'}
              {state.metaIntegration.instagramUsername ? ` · @${state.metaIntegration.instagramUsername}` : ''}
            </span>
          ) : (
            <button
              type="button"
              onClick={onGoToIntegrations}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Instagram & Facebook Not Connected · Connect
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {tab === 'calendar' && (
        <ContentCalendarPage
          state={state}
          onRefreshState={onRefreshState}
          onOpenPoster={() => onGoToCreate()}
          onToast={onToast}
        />
      )}

      {tab === 'history' && (
        <div className="studio-card p-5">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Recent Publishing Activity
          </h3>
          {state.publishingJobs.length === 0 ? (
            <p className="mt-4 text-[13px] text-slate-500">No publishing jobs submitted yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10">
                    <th className="py-2 pr-4 font-semibold">Platform</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 pr-4 font-semibold">Updated</th>
                    <th className="py-2 font-semibold">Details / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {state.publishingJobs.map((job) => (
                    <tr key={job.id}>
                      <td className="py-2.5 pr-4 font-semibold capitalize text-slate-900 dark:text-white">
                        {job.platform}
                      </td>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {job.status}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-500">
                        {new Date(job.updatedAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 text-slate-600 dark:text-slate-400">
                        {job.lastError || job.permalink || job.platformPostId || 'Queued'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'workflow' && (
        <div data-tour-id="tour-publish-workflow" className="grid gap-6 lg:grid-cols-12 [&>*]:min-w-0">
          {/* Step 1: Select Creative */}
          <div className="space-y-3 studio-card p-5 lg:col-span-5">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              1. Select an ad to publish
            </h2>
            {candidates.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-slate-500">
                <p>No creations ready yet.</p>
                <button
                  type="button"
                  onClick={onGoToCreate}
                  className="mt-3 rounded-lg bg-[#EA580C] px-4 py-2 font-semibold text-white"
                >
                  Create First Ad
                </button>
              </div>
            ) : (
              <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                {candidates.map((cand) => {
                  const active = selected?.key === cand.key;
                  return (
                    <button
                      key={cand.key}
                      type="button"
                      onClick={() => selectCandidate(cand)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-[#F97316] bg-orange-50/70 dark:bg-orange-500/15'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-slate-900 dark:text-white">
                          {cand.title}
                        </p>
                        <p className="mt-0.5 text-[13px] text-slate-500">
                          {cand.kind === 'reel' ? 'Video Reel' : 'Image Ad'} · {cand.status}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[13px] font-bold ${
                          cand.status === 'Published'
                            ? 'text-emerald-600'
                            : cand.status === 'Approved' || cand.status === 'Scheduled'
                              ? 'text-[#F97316]'
                              : cand.status === 'Failed'
                                ? 'text-red-500'
                                : 'text-slate-500'
                        }`}
                      >
                        {cand.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Steps 2–5: Channel, Caption/CTA, Approve & Publish/Schedule */}
          <div className="space-y-5 studio-card p-5 sm:p-6 lg:col-span-7">
            {selected ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/10">
                  <div className="flex items-center gap-3">
                    {selected.poster ? <PosterThumb poster={selected.poster} brand={state.brandSettings} height={96} />
                      : selected.reel ? <ReelThumb reel={selected.reel} brand={state.brandSettings} products={state.products} height={110} /> : null}
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {selected.title}
                      </h3>
                      <p className="text-[13px] text-slate-500">
                        State: <strong className="text-slate-800 dark:text-slate-200">{selected.status}</strong>
                        {selected.versionHash ? ` · Version ${selected.versionHash.slice(0, 8)}` : ''}
                      </p>
                    </div>
                  </div>

                  {!selected.exactApproved && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleApproveSelected}
                      data-tour-id="tour-approve-btn"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-[13px] font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
                    >
                      <ShieldCheck className="h-4 w-4 text-[#F97316]" />
                      Approve Exact Version
                    </button>
                  )}
                </div>

                {/* 2. Channel Picker */}
                <div className="space-y-2">
                  <p className="text-[13px] font-bold text-slate-700 dark:text-slate-300">
                    2. Select Instagram or Facebook
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {(['instagram', 'facebook'] as const).map((ch) => {
                      const picked = channels.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => toggleChannel(ch)}
                          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-[13px] font-semibold capitalize transition-colors ${
                            picked
                              ? 'border-[#F97316] bg-orange-50/70 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-300'
                              : 'border-slate-200 text-slate-600 dark:border-white/15 dark:text-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Instagram className="h-4 w-4" />
                            {ch}
                          </span>
                          {picked && <Check className="h-4 w-4" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Caption & CTA Review */}
                <div className="space-y-3">
                  <p className="text-[13px] font-bold text-slate-700 dark:text-slate-300">
                    3. Review caption & call-to-action
                  </p>
                  <textarea
                    rows={3}
                    value={activeCaption}
                    onChange={(e) => setCaptionDraft(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-sm text-slate-900 dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                  <input
                    type="text"
                    value={activeCta}
                    onChange={(e) => setCtaDraft(e.target.value)}
                    placeholder="Call to action"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-sm text-slate-900 dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>

                {/* 4. Publish Now vs Schedule */}
                <div className="space-y-3">
                  <p className="text-[13px] font-bold text-slate-700 dark:text-slate-300">
                    4. Choose timing
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPublishMode('now')}
                      className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-[13px] font-semibold ${
                        publishMode === 'now'
                          ? 'border-[#F97316] bg-orange-50/70 text-[#EA580C] dark:bg-orange-500/15'
                          : 'border-slate-200 text-slate-600 dark:border-white/15 dark:text-slate-300'
                      }`}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Publish Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setPublishMode('schedule')}
                      className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-[13px] font-semibold ${
                        publishMode === 'schedule'
                          ? 'border-[#F97316] bg-orange-50/70 text-[#EA580C] dark:bg-orange-500/15'
                          : 'border-slate-200 text-slate-600 dark:border-white/15 dark:text-slate-300'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Schedule Post
                    </button>
                  </div>

                  {publishMode === 'schedule' && (
                    <input
                      type="datetime-local"
                      value={scheduleDatetimeLocal}
                      onChange={(e) => setScheduleDatetimeLocal(e.target.value)}
                      className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 font-mono text-[13px] dark:border-white/15 dark:bg-[#101114]"
                    />
                  )}
                </div>

                {/* Notice when approval missing or Meta disconnected */}
                {!selected.exactApproved && (
                  <p className="text-[13px] text-amber-700 dark:text-amber-300">
                    Owner approval is required before publishing or scheduling. Click <strong>Approve Exact Version</strong> above first.
                  </p>
                )}

                {!state.metaIntegration.connected && publishMode === 'now' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                    Instagram / Facebook account is not connected yet. Publishing live requires Meta OAuth permissions —{' '}
                    <button type="button" onClick={onGoToIntegrations} className="font-bold underline">
                      Connect in Settings → Integrations
                    </button>
                    .
                  </div>
                )}

                <p className="text-[13px] text-slate-500">
                  Paid Meta boost / ad spend campaigns remain disabled unless configured separately.
                </p>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    data-tour-id="tour-confirm-publish-btn"
                    disabled={busy || !selected.exactApproved}
                    onClick={handleConfirmPublishing}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#EA580C] px-6 text-[13px] font-bold text-white shadow-sm hover:bg-[#C2410C] disabled:opacity-50"
                  >
                    {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {publishMode === 'schedule' ? 'Confirm Schedule' : 'Confirm Publishing'}
                  </button>
                </div>
              </>
            ) : (
              <p className="py-12 text-center text-[13px] text-slate-500">Select a creative on the left to continue.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
