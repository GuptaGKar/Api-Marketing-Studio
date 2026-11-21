import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { VoiceRecorderInput } from './VoiceRecorderInput';
import type {
  PosterDesign,
  PostGenReviewReport,
  ReelProject,
} from '../types/studio';

interface DirectorReviewPanelProps {
  kind: 'poster' | 'reel';
  poster?: PosterDesign;
  reel?: ReelProject;
  onUpdatedPoster?: (poster: PosterDesign) => void;
  onUpdatedReel?: (reel: ReelProject) => void;
  onAcceptCreative: () => Promise<void>;
  onRequestSingleSceneRegen?: (sceneIndex: number) => Promise<void>;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const QUICK_COMMANDS = [
  'Fix the branding',
  'Make this more cinematic',
  'Use better product imagery',
  'Change the dialogue',
];

export function DirectorReviewPanel({
  kind,
  poster,
  reel,
  onUpdatedPoster,
  onUpdatedReel,
  onAcceptCreative,
  onRequestSingleSceneRegen,
  onRefreshState,
  onToast,
}: DirectorReviewPanelProps) {
  const review: PostGenReviewReport | undefined =
    kind === 'poster' ? poster?.postGenReview : reel?.postGenReview;
  const history = (kind === 'poster' ? poster?.directorHistory : reel?.directorHistory) || [];

  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [showLocalEditor, setShowLocalEditor] = useState(false);
  const [showRegenPicker, setShowRegenPicker] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selectedSceneIdx, setSelectedSceneIdx] = useState<number>(
    review?.defectiveSceneIndices?.[0] ?? 0
  );
  const [regenConsent, setRegenConsent] = useState(false);

  // Local Zero-Cost Edit fields
  const [headlineEdit, setHeadlineEdit] = useState(poster?.headline || reel?.hookLine || '');
  const [subheadlineEdit, setSubheadlineEdit] = useState(poster?.subheadline || '');
  const [ctaEdit, setCtaEdit] = useState(poster?.ctaText || reel?.endCardCta || '');
  const [offerEdit, setOfferEdit] = useState(poster?.offerLabel || '');

  const runReAudit = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ poster?: PosterDesign; reel?: ReelProject }>(
        '/api/ai/director/review',
        {
          method: 'POST',
          body: JSON.stringify(
            kind === 'poster' ? { posterId: poster?.id } : { reelId: reel?.id }
          ),
        }
      );
      if (res.poster && onUpdatedPoster) onUpdatedPoster(res.poster);
      if (res.reel && onUpdatedReel) onUpdatedReel(res.reel);
      await onRefreshState();
      onToast('Director review updated cleanly (₹0).');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Review check failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleInstruct = async (cmdText?: string) => {
    const msg = (cmdText ?? instruction).trim();
    if (!msg) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        poster?: PosterDesign;
        reel?: ReelProject;
        directorReply: string;
        proposedPaidAction?: { sceneIndex?: number; estimatedCostInr: number };
      }>('/api/ai/director/instruct', {
        method: 'POST',
        body: JSON.stringify({
          targetType: kind,
          posterId: poster?.id,
          reelId: reel?.id,
          instruction: msg,
        }),
      });
      if (res.poster && onUpdatedPoster) onUpdatedPoster(res.poster);
      if (res.reel && onUpdatedReel) onUpdatedReel(res.reel);
      if (typeof res.proposedPaidAction?.sceneIndex === 'number') {
        setSelectedSceneIdx(res.proposedPaidAction.sceneIndex);
        setShowRegenPicker(true);
      }
      if (!cmdText) setInstruction('');
      await onRefreshState();
      onToast(res.directorReply);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Instruction failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyLocalFix = async (quickPatch?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const patch =
        quickPatch ||
        (kind === 'poster'
          ? {
              headline: headlineEdit,
              subheadline: subheadlineEdit,
              ctaText: ctaEdit,
              offerLabel: offerEdit,
              normalizeBrand: true,
            }
          : {
              hookLine: headlineEdit,
              endCardCta: ctaEdit,
              normalizeBrand: true,
            });
      const res = await apiFetch<{
        poster?: PosterDesign;
        reel?: ReelProject;
        changesApplied: string[];
      }>('/api/ai/director/fix-local', {
        method: 'POST',
        body: JSON.stringify({
          targetType: kind,
          posterId: poster?.id,
          reelId: reel?.id,
          patch,
        }),
      });
      if (res.poster && onUpdatedPoster) onUpdatedPoster(res.poster);
      if (res.reel && onUpdatedReel) onUpdatedReel(res.reel);
      await onRefreshState();
      setShowLocalEditor(false);
      onToast(res.changesApplied[0] || 'Fixed locally at ₹0 AI spend.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Local fix failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!review) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#101114]">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          <strong className="text-slate-900 dark:text-white">AI Director Quality Review</strong> · Run instant ₹0 inspection before approving or publishing.
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={runReAudit}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[#F97316]" />
          {busy ? 'Auditing...' : 'Run Director Review (₹0)'}
        </button>
      </div>
    );
  }

  const verifiedChecks = review.checks.filter((c) => c.status !== 'not_verified');
  const unverifiedChecks = review.checks.filter((c) => c.status === 'not_verified');

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 dark:border-white/10 dark:bg-[#101114]">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/10">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#F97316]">
            <Sparkles className="h-4 w-4" />
            <span>AI Director Review Panel</span>
          </div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">{review.outputLabel}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Objective: {review.campaignObjective} · Status:{' '}
            <strong
              className={
                review.creativeStatus === 'READY_FOR_APPROVAL'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {review.creativeStatus.replace(/_/g, ' ')}
            </strong>
          </p>
        </div>

        <div className="text-right text-xs">
          <p className="text-slate-500 dark:text-slate-400">Estimated vs Actual Spend</p>
          <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            Est.{' '}
            {kind === 'reel' && reel?.videoProvider === 'openrouter' && !reel?.videoEstimatedCostInr
              ? 'Not available'
              : `₹${review.estimatedCostInr.toFixed(2)}`}{' '}
            · Actual ₹{review.actualCostInr.toFixed(2)}
          </p>
          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
            Est. correction: ₹{review.estimatedCorrectionCostInr.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Verified Checks vs Unverified Checks (Strict Honesty!) */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-[#15171C]">
          <p className="font-bold tracking-wide text-slate-500 uppercase">Verified Quality Checks</p>
          {verifiedChecks.map((chk, idx) => (
            <div key={idx} className="flex items-start gap-2 pt-1">
              {chk.status === 'verified_pass' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              )}
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{chk.dimension}: </span>
                <span className="text-slate-600 dark:text-slate-400">{chk.detail}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-[#15171C]">
          <p className="font-bold tracking-wide text-slate-500 uppercase">
            Requires Owner Review (Not Auto-Verified)
          </p>
          {unverifiedChecks.map((chk, idx) => (
            <div key={idx} className="flex items-start gap-2 pt-1">
              <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">{chk.dimension}: </span>
                <span className="text-slate-600 dark:text-slate-400">{chk.detail}</span>
              </div>
            </div>
          ))}
          {review.reusableSuggestions.length > 0 && (
            <p className="border-t border-slate-100 pt-2 text-[11px] text-emerald-700 dark:border-white/5 dark:text-emerald-400">
              {review.reusableSuggestions[0]}
            </p>
          )}
        </div>
      </div>

      {/* Detected Issues */}
      {review.issues.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-bold">Detected Issues ({review.issues.length})</p>
          {review.issues.map((iss) => (
            <div key={iss.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                • {iss.description} <em>({iss.suggestedAction})</em>
              </span>
              <span className="font-mono text-[11px] font-semibold">
                {iss.fixType === 'local' ? '₹0 Local Fix' : `~₹${iss.estimatedCostInr.toFixed(2)} AI`}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Director Instruction Chat Box */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <MessageSquare className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleInstruct();
                }
              }}
              placeholder='Tell AI Director e.g. "Fix the branding", "Improve scene 2", "Use better product imagery"...'
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:outline-none dark:border-white/15 dark:bg-[#15171C] dark:text-white"
            />
          </div>
          <button
            type="button"
            disabled={busy || !instruction.trim()}
            onClick={() => void handleInstruct()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
          >
            Apply Direction (₹0)
          </button>
        </div>

        <VoiceRecorderInput
          compact
          language={(kind === 'reel' ? reel?.language : 'Hinglish') || 'Hinglish'}
          disabled={busy}
          onConfirmTranscript={(confirmedText) => void handleInstruct(confirmedText)}
          onTranscriptReady={(t) => setInstruction((prev) => (prev.trim() ? `${prev.trim()} ${t}` : t))}
          confirmButtonLabel="Confirm & Apply Direction"
          onToast={onToast}
          label="Speak Edit"
        />

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          <span>Quick:</span>
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={busy}
              onClick={() => void handleInstruct(cmd)}
              className="underline decoration-slate-300 underline-offset-2 hover:text-[#F97316]"
            >
              {cmd}
            </button>
          ))}
        </div>

        {history.length > 0 && (
          <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] dark:border-white/10 dark:bg-[#15171C]">
            {history.slice(-4).map((m) => (
              <p key={m.id} className={m.role === 'director' ? 'text-slate-700 dark:text-slate-300' : 'font-semibold text-[#F97316]'}>
                {m.role === 'owner' ? 'Owner: ' : 'Director: '}
                {m.text}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Primary Three Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-white/10">
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Advanced Model & Cost Log
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowLocalEditor(!showLocalEditor)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
          >
            <Wrench className="h-3.5 w-3.5 text-emerald-600" />
            Fix Without AI Credits
          </button>

          {kind === 'reel' && onRequestSingleSceneRegen && reel && reel.videoProvider !== 'openrouter' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowRegenPicker(!showRegenPicker)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 text-xs font-semibold text-[#EA580C] hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Request AI Regeneration
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void onAcceptCreative()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Accept Creative
          </button>
        </div>
      </div>

      {/* Inline Zero-Cost Local Editor */}
      {showLocalEditor && (
        <div className="space-y-3 rounded-xl border border-emerald-300 bg-white p-4 text-xs dark:border-emerald-500/30 dark:bg-[#15171C]">
          <div className="flex items-center justify-between">
            <strong className="text-slate-900 dark:text-white">
              Deterministic Local Repairs (₹0.00 AI Cost · Preserves Images)
            </strong>
            <button
              type="button"
              onClick={() => void handleApplyLocalFix({ normalizeBrand: true, improveContrast: true })}
              className="font-semibold text-[#F97316] hover:underline"
            >
              Auto-Fix Branding & Contrast (₹0)
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-slate-500">Headline / Hook</label>
              <input
                value={headlineEdit}
                onChange={(e) => setHeadlineEdit(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-500">CTA Button Text</label>
              <input
                value={ctaEdit}
                onChange={(e) => setCtaEdit(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            {kind === 'poster' && (
              <>
                <div className="space-y-1">
                  <label className="text-slate-500">Subheadline</label>
                  <input
                    value={subheadlineEdit}
                    onChange={(e) => setSubheadlineEdit(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 dark:border-white/15 dark:bg-[#101114]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-slate-500">Verified Offer Tag</label>
                  <input
                    value={offerEdit}
                    onChange={(e) => setOfferEdit(e.target.value)}
                    placeholder="Optional verified offer"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 dark:border-white/15 dark:bg-[#101114]"
                  />
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLocalEditor(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-slate-600 dark:border-white/15 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApplyLocalFix()}
              className="rounded-lg bg-emerald-600 px-4 py-1.5 font-bold text-white hover:bg-emerald-700"
            >
              Apply Local Fix (₹0)
            </button>
          </div>
        </div>
      )}

      {/* Targeted Single-Scene Paid AI Regeneration Panel */}
      {showRegenPicker && kind === 'reel' && reel && onRequestSingleSceneRegen && (
        <div className="space-y-3 rounded-xl border border-orange-300 bg-white p-4 text-xs dark:border-orange-500/30 dark:bg-[#15171C]">
          <p className="font-bold text-slate-900 dark:text-white">
            Targeted Single-Scene AI Repair (Preserves All Other Scenes)
          </p>
          <p className="text-slate-500">
            Select ONLY the defective scene to regenerate. Remaining {Math.max(0, reel.scenes.length - 1)} scenes stay completely untouched.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedSceneIdx}
              onChange={(e) => setSelectedSceneIdx(Number(e.target.value))}
              className="h-9 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 dark:border-white/15 dark:bg-[#101114]"
            >
              {reel.scenes.map((sc, idx) => (
                <option key={sc.id} value={idx}>
                  Scene {idx + 1}: {sc.title} ({sc.durationSec}s)
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={regenConsent}
                onChange={(e) => setRegenConsent(e.target.checked)}
                className="h-4 w-4 accent-[#F97316]"
              />
              Approve single-scene spend (~₹1.60)
            </label>
            <button
              type="button"
              disabled={busy || !regenConsent}
              onClick={() => void onRequestSingleSceneRegen(selectedSceneIdx)}
              className="rounded-lg bg-[#F97316] px-4 py-2 font-bold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              Regenerate Only Scene {selectedSceneIdx + 1}
            </button>
          </div>
        </div>
      )}

      {/* Advanced Technical Diagnostics (Hidden by Default) */}
      {showAdvanced && (
        <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-600 dark:border-white/10 dark:bg-[#15171C] dark:text-slate-400">
          <p>Models: {review.modelUsedSummary}</p>
          <p>
            Verified Dimensions: {review.dimensionsVerified || 'unknown'} · Duration:{' '}
            {review.durationVerifiedSec ? `${review.durationVerifiedSec}s` : 'n/a'} · Disk Verified:{' '}
            {review.outputVerified ? 'YES' : 'NO'}
          </p>
          <p>Defective Scene Indices: {review.defectiveSceneIndices.length > 0 ? review.defectiveSceneIndices.map((i) => i + 1).join(', ') : 'None'}</p>
        </div>
      )}
    </div>
  );
}
