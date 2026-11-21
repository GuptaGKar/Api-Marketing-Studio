import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { CampaignRecord, PlatformId, StudioSessionInfo, StudioStatePayload } from '../types/studio';

export function CampaignManagerPage({
  state,
  onOpenPoster,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  onOpenPoster: (posterId: string) => void;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [stateFilter, setStateFilter] = useState<string>('all');
  const filtered = state.campaigns.filter((c) => (stateFilter === 'all' ? true : c.state === stateFilter));

  const submitForReview = async (id: string) => {
    try {
      await apiFetch(`/api/campaigns/${id}/submit-review`, { method: 'POST' });
      await onRefreshState();
      onToast('Submitted campaign to Approval Center.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Submit failed.', 'error');
    }
  };

  const duplicateCampaign = async (id: string) => {
    try {
      await apiFetch(`/api/campaigns/${id}/duplicate`, { method: 'POST' });
      await onRefreshState();
      onToast('Campaign duplicated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Duplicate failed.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          All Campaigns ({filtered.length})
        </h2>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-white/15 dark:bg-[#101114]"
        >
          <option value="all">All States</option>
          <option value="DRAFT">Draft</option>
          <option value="GENERATED">Generated</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="APPROVED">Approved</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="PUBLISHED">Published</option>
          <option value="CHANGES_REQUESTED">Changes Requested</option>
          <option value="REJECTED">Rejected</option>
          <option value="FAILED">Failed</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#15171C]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">Campaign</th>
              <th className="px-4 py-3 font-semibold">Language / Format</th>
              <th className="px-4 py-3 font-semibold">Targets</th>
              <th className="px-4 py-3 font-semibold">State</th>
              <th className="px-4 py-3 font-semibold">Version</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {filtered.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900 dark:text-white">{c.title}</p>
                  <p className="truncate max-w-xs text-slate-500">{c.generatedContent.headline}</p>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                  {c.language} · {c.format}
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                  {c.targetPlatforms.join(', ')}
                </td>
                <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white">
                  {c.state}
                </td>
                <td className="px-4 py-3 font-mono text-slate-500">{c.versionHash}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    {c.posterId && (
                      <button
                        type="button"
                        onClick={() => onOpenPoster(c.posterId!)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                      >
                        <Layers className="h-3 w-3" /> Poster
                      </button>
                    )}
                    {(c.state === 'DRAFT' || c.state === 'GENERATED' || c.state === 'CHANGES_REQUESTED') && (
                      <button
                        type="button"
                        onClick={() => submitForReview(c.id)}
                        className="inline-flex items-center gap-1 rounded bg-[#F97316] px-2.5 py-1 font-semibold text-white hover:bg-orange-600"
                      >
                        <Send className="h-3 w-3" /> Submit Review
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => duplicateCampaign(c.id)}
                      title="Duplicate"
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-orange-500 dark:border-white/15"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ApprovalCenterPage({
  state,
  session,
  onOpenPoster,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  session: StudioSessionInfo;
  onOpenPoster: (posterId: string) => void;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const canApprove = ['owner', 'admin', 'reviewer'].includes(session.role);
  const sorted = [...state.campaigns].sort((a, b) => {
    const score = (s: string) => (s === 'IN_REVIEW' ? 0 : s === 'CHANGES_REQUESTED' ? 1 : 2);
    return score(a.state) - score(b.state);
  });

  const [selectedId, setSelectedId] = useState<string>(sorted[0]?.id || '');
  const [notes, setNotes] = useState('');
  const [scheduleInput, setScheduleInput] = useState(() => new Date(Date.now() + 3600_000 * 4).toISOString().slice(0, 16));

  const selected = state.campaigns.find((c) => c.id === selectedId) || sorted[0];
  const linkedPoster = selected?.posterId ? state.posters.find((p) => p.id === selected.posterId) : undefined;
  const linkedProducts = selected ? state.products.filter((p) => selected.productIds.includes(p.id)) : [];

  const hasOutOfStock = linkedProducts.some((p) => !p.inStock || p.stockQty <= 0 || !p.active);
  const hasPriceMismatch = linkedProducts.some(
    (p) =>
      typeof selected?.productPriceSnapshot?.[p.id] === 'number' &&
      selected.productPriceSnapshot[p.id] !== p.price
  );

  const handleApprove = async () => {
    if (!selected) return;
    try {
      await apiFetch(`/api/campaigns/${selected.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ expectedVersionHash: selected.versionHash, notes }),
      });
      await onRefreshState();
      onToast(`Approved exact version ${selected.versionHash}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    }
  };

  const handleReject = async (requestChanges: boolean) => {
    if (!selected) return;
    try {
      await apiFetch(`/api/campaigns/${selected.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ notes, requestChanges }),
      });
      await onRefreshState();
      onToast(requestChanges ? 'Requested changes on campaign.' : 'Campaign rejected.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const handleScheduleNow = async () => {
    if (!selected) return;
    try {
      const utcIso = new Date(`${scheduleInput}:00+05:30`).toISOString();
      await apiFetch(`/api/campaigns/${selected.id}/schedule`, {
        method: 'POST',
        body: JSON.stringify({ scheduledAtUtc: utcIso }),
      });
      await onRefreshState();
      onToast('Scheduled exact approved version.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Scheduling failed.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1380px] grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Queue List */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C] lg:col-span-4">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Review Queue ({sorted.length})
        </h2>
        <div className="space-y-2">
          {sorted.map((c: CampaignRecord) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                selected?.id === c.id
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15'
                  : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-bold text-slate-900 dark:text-white">{c.title}</span>
                <span className="font-mono text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                  {c.state}
                </span>
              </div>
              <p className="mt-1 truncate text-slate-500">{c.generatedContent.headline}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-400">
                v:{c.versionHash} · {c.targetPlatforms.join(', ')}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Review Detail & Verification Checklist */}
      <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C] lg:col-span-8">
        {!selected ? (
          <p className="text-sm text-slate-500">Select a campaign from the queue to inspect.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/10">
              <div>
                <p className="font-mono text-xs text-slate-500">
                  State: {selected.state} · Version Hash: {selected.versionHash}
                  {selected.approvedVersionHash ? ` · Approved Hash: ${selected.approvedVersionHash}` : ''}
                </p>
                <h3 className="font-display mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {selected.title}
                </h3>
              </div>
              {linkedPoster && (
                <button
                  type="button"
                  onClick={() => onOpenPoster(linkedPoster.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  <Layers className="h-3.5 w-3.5" /> Open Poster in Studio
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Creative Preview */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-500">Creative Preview</h4>
                {linkedPoster ? (
                  <div
                    className="overflow-hidden rounded-xl border border-slate-200 p-4 dark:border-white/10"
                    style={{
                      backgroundColor: linkedPoster.backgroundColor,
                      color: linkedPoster.textColor,
                    }}
                  >
                    {linkedPoster.renderedPngDataUrl ? (
                      <img src={linkedPoster.renderedPngDataUrl} alt={linkedPoster.title} className="w-full rounded-lg" />
                    ) : (
                      <div className="space-y-3 py-4 text-center">
                        <p className="text-xs font-bold uppercase tracking-wide">{state.brandSettings.storeName}</p>
                        <h5 className="font-display text-lg font-extrabold">{linkedPoster.headline}</h5>
                        <span
                          className="inline-block rounded px-2.5 py-1 text-xs font-bold text-white"
                          style={{ backgroundColor: linkedPoster.accentColor }}
                        >
                          {linkedPoster.offerLabel}
                        </span>
                        {linkedPoster.productImages[0] && (
                          <img
                            src={linkedPoster.productImages[0].imageUrl}
                            alt=""
                            className="mx-auto h-36 w-36 rounded-xl object-cover"
                          />
                        )}
                        <p className="font-mono text-sm font-bold">{linkedPoster.priceText}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-200 p-6 text-xs text-slate-500">
                    Text-only campaign (no poster linked yet).
                  </div>
                )}
              </div>

              {/* Caption & Verification Checklist */}
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 p-4 dark:border-white/10">
                  <h4 className="mb-1.5 text-xs font-semibold text-slate-500">Full Caption & Hashtags</h4>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {selected.generatedContent.headline}
                  </p>
                  <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {selected.generatedContent.caption}
                  </p>
                  <p className="mt-2 text-xs font-medium text-orange-600 dark:text-orange-400">
                    {selected.generatedContent.hashtags.join(' ')}
                  </p>
                </div>

                {/* Integrity Verification Checklist */}
                <div className="space-y-2 rounded-lg border border-slate-200 p-4 text-xs dark:border-white/10">
                  <h4 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-orange-500" />
                    Pre-Approval Catalog Verification
                  </h4>
                  <div className="flex items-center gap-2">
                    {hasOutOfStock ? (
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    )}
                    <span>
                      {hasOutOfStock
                        ? 'Blocked: One or more promoted products are out of stock.'
                        : `All ${linkedProducts.length} selected products are active & in stock.`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasPriceMismatch ? (
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    )}
                    <span>
                      {hasPriceMismatch
                        ? 'Price changed since generation — approval invalidated until updated.'
                        : 'Selling prices match verified store catalog.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>
                      Target Platforms: {selected.targetPlatforms.join(', ')}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Reviewer Action Controls */}
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reviewer notes (recorded in immutable audit history)..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
              />
              {!canApprove ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Your current role ({session.role}) cannot approve campaigns. Sign in as Store Owner or Reviewer to approve.
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleApprove}
                      disabled={hasOutOfStock || hasPriceMismatch}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Approve Exact Version
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(false)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <XCircle className="h-4 w-4" /> Reject
                    </button>
                  </div>

                  {selected.approvedVersionHash === selected.versionHash && (
                    <div className="flex items-center gap-2">
                      <input
                        type="datetime-local"
                        value={scheduleInput}
                        onChange={(e) => setScheduleInput(e.target.value)}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#101114]"
                      />
                      <button
                        type="button"
                        onClick={handleScheduleNow}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600"
                      >
                        <Calendar className="h-3.5 w-3.5" /> Schedule IST
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Version & Audit History */}
            <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Campaign Audit & Version History
              </h4>
              <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                {selected.auditTrail.map((a) => (
                  <div key={a.id} className="flex items-start justify-between gap-4 border-b border-slate-100 pb-1.5 dark:border-white/5">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">{a.action}</span>
                      <span className="text-slate-500"> · {a.actor} ({a.role})</span>
                      <p className="text-slate-600 dark:text-slate-400">{a.details}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                      {new Date(a.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function PublishingCenterPage({
  state,
  onRefreshState,
  onNavigateIntegrations,
  onToast,
}: {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onNavigateIntegrations: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const readyCampaigns = state.campaigns.filter(
    (c) => (c.state === 'APPROVED' || c.state === 'SCHEDULED') && c.approvedVersionHash === c.versionHash
  );
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(readyCampaigns[0]?.id || '');
  const [busy, setBusy] = useState(false);

  const selected = state.campaigns.find((c) => c.id === selectedCampaignId) || readyCampaigns[0];

  const handlePublish = async (platforms?: PlatformId[]) => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ jobs: Array<{ platform: string; status: string; lastError?: string }> }>(
        '/api/publish',
        {
          method: 'POST',
          body: JSON.stringify({ campaignId: selected.id, platforms }),
        }
      );
      await onRefreshState();
      const summary = res.jobs.map((j) => `${j.platform}: ${j.status}`).join(' · ');
      onToast(`Publishing result — ${summary}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Publish failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyWhatsAppPack = (c: CampaignRecord) => {
    const link = `${window.location.origin}/go/${c.trackingSlug}`;
    const txt = `*${c.generatedContent.headline}*\n\n${c.generatedContent.caption}\n\n${c.generatedContent.callToAction}: ${link}`;
    navigator.clipboard.writeText(txt);
    onToast('Copied WhatsApp-ready caption & tracking link.');
  };

  const downloadManualPoster = (c: CampaignRecord) => {
    const poster = state.posters.find((p) => p.id === c.posterId);
    if (!poster?.renderedPngDataUrl) {
      onToast('Open poster in Poster Studio and click Save to Gallery first to bundle PNG.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = poster.renderedPngDataUrl;
    a.download = `${c.trackingSlug}.png`;
    a.click();
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      {/* Meta Connection Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Official Meta & Manual Publishing Center
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {state.metaIntegration.connected
              ? `Connected to Facebook Page "${state.metaIntegration.pageName}"${
                  state.metaIntegration.instagramUsername
                    ? ` & Instagram @${state.metaIntegration.instagramUsername}`
                    : ''
                }`
              : 'Meta Graph API is Not Connected. Approved campaigns can still be exported as PNG + WhatsApp/Google Business manual packs.'}
          </p>
        </div>
        {!state.metaIntegration.connected && (
          <button
            type="button"
            onClick={onNavigateIntegrations}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
          >
            Connect Meta Account <ExternalLink className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Approved & Publish-Ready Queue */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
        <h3 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
          Approved Campaigns Ready for Publishing ({readyCampaigns.length})
        </h3>
        {readyCampaigns.length === 0 ? (
          <p className="text-xs text-slate-500">
            No approved campaigns available. Approve an exact campaign version in Approval Center before publishing.
          </p>
        ) : (
          <div className="space-y-4">
            <select
              value={selected?.id || ''}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="w-full max-w-md rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114]"
            >
              {readyCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · Approved v:{c.approvedVersionHash}
                </option>
              ))}
            </select>

            {selected && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handlePublish()}
                  disabled={busy}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F97316] px-4 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {busy ? 'Publishing...' : `Publish to ${selected.targetPlatforms.join(', ')}`}
                </button>
                <button
                  type="button"
                  onClick={() => copyWhatsAppPack(selected)}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  <Copy className="h-4 w-4" /> Copy WhatsApp Status Caption
                </button>
                <button
                  type="button"
                  onClick={() => downloadManualPoster(selected)}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  <Download className="h-4 w-4" /> Download PNG Pack
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Publishing Jobs & Idempotency Inspector */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#15171C]">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Publishing Jobs & Idempotency Log ({state.publishingJobs.length})
          </h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
            <tr>
              <th className="px-4 py-3 font-semibold">Platform</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Idempotency Key</th>
              <th className="px-4 py-3 font-semibold">Platform Post ID / Notes</th>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {state.publishingJobs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No publishing attempts recorded yet.
                </td>
              </tr>
            ) : (
              state.publishingJobs.map((j) => (
                <tr key={j.id}>
                  <td className="px-4 py-3 font-semibold capitalize text-slate-900 dark:text-white">
                    {j.platform}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold">{j.status}</td>
                  <td className="px-4 py-3 font-mono text-slate-500">{j.idempotencyKey}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {j.platformPostId ? `Post ID: ${j.platformPostId}` : j.lastError || 'Ready'}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-400">
                    {new Date(j.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
