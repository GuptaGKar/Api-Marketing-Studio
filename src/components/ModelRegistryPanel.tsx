import React, { useEffect, useMemo, useState } from 'react';
import { Check, Film, RefreshCw, Search, ShieldAlert, Volume2, VolumeX, Wifi } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  DiscoveredAiModel,
  OpenRouterVideoModelInfo,
  ProviderRegistryReport,
} from '../types/studio';

type RegistryFilter = 'all' | 'free' | 'text' | 'image' | 'video' | 'audio';
type RegistrySort = 'lowest-cost' | 'best-quality';
type VideoFamilyFilter = 'compatible' | 'audio' | 'seedance' | 'kling' | 'wan' | 'minimax' | 'all';

interface ModelRegistryPanelProps {
  onToast: (msg: string, type?: 'success' | 'error') => void;
  assignedVideoModel?: string;
  openRouterConfigured?: boolean;
  onModelAssigned?: () => Promise<void> | void;
}

const FILTER_OPTIONS: Array<{ id: RegistryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'free', label: 'Free Only' },
  { id: 'text', label: 'Text' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
];

const VIDEO_FAMILY_FILTERS: Array<{ id: VideoFamilyFilter; label: string }> = [
  { id: 'compatible', label: 'Compatible Only' },
  { id: 'audio', label: 'With Audio' },
  { id: 'seedance', label: 'Seedance' },
  { id: 'kling', label: 'Kling' },
  { id: 'wan', label: 'Wan' },
  { id: 'minimax', label: 'MiniMax' },
  { id: 'all', label: 'All Catalog' },
];

export function ModelRegistryPanel({
  onToast,
  assignedVideoModel,
  openRouterConfigured,
  onModelAssigned,
}: ModelRegistryPanelProps) {
  const [report, setReport] = useState<ProviderRegistryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<RegistryFilter>('all');
  const [sortBy, setSortBy] = useState<RegistrySort>('lowest-cost');
  const [generalSearch, setGeneralSearch] = useState('');

  // Dedicated Live OpenRouter Video Models state
  const [videoModels, setVideoModels] = useState<OpenRouterVideoModelInfo[]>([]);
  const [defaultVideoModel, setDefaultVideoModel] = useState<string>(assignedVideoModel || '');
  const [inrRate, setInrRate] = useState(85);
  const [loadingVideoCatalog, setLoadingVideoCatalog] = useState(true);
  const [videoSearch, setVideoSearch] = useState('');
  const [videoFamily, setVideoFamily] = useState<VideoFamilyFilter>('compatible');
  const [assigningModelId, setAssigningModelId] = useState<string | null>(null);

  // Free Test Connection (checks API access + video discovery at ₹0)
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionCheckResult, setConnectionCheckResult] = useState<{
    ok: boolean;
    status: string;
    message: string;
    compatibleModelsCount: number;
    totalVideoModels: number;
    balanceUsd: number | null;
    billableCallsMade: number;
  } | null>(null);

  useEffect(() => {
    if (assignedVideoModel !== undefined) {
      setDefaultVideoModel(assignedVideoModel);
    }
  }, [assignedVideoModel]);

  const loadRegistry = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ProviderRegistryReport>('/api/ai/registry');
      setReport(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load AI model catalog.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadVideoModels = async (refresh = false) => {
    setLoadingVideoCatalog(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        models: OpenRouterVideoModelInfo[];
        compatibleCount: number;
        defaultModelId?: string;
        inrRate?: number;
        error?: string;
      }>(`/api/ai/openrouter/video-models${refresh ? '?refresh=1' : ''}`);
      if (res.ok) {
        setVideoModels(res.models || []);
        if (!assignedVideoModel && res.defaultModelId) {
          setDefaultVideoModel(res.defaultModelId);
        }
        if (res.inrRate) setInrRate(res.inrRate);
      } else {
        onToast(res.error || 'Could not load OpenRouter video models.', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to query OpenRouter video models.', 'error');
    } finally {
      setLoadingVideoCatalog(false);
    }
  };

  useEffect(() => {
    void loadRegistry();
    void loadVideoModels(false);
  }, []);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      const [data] = await Promise.all([
        apiFetch<ProviderRegistryReport>('/api/ai/registry/refresh', {
          method: 'POST',
        }),
        loadVideoModels(true),
      ]);
      setReport(data);
      onToast(`Model catalog refreshed (${data.totalModels} models synced).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Model refresh failed.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const handleTestConnectionFree = async () => {
    setTestingConnection(true);
    try {
      const res = await apiFetch<{
        billableCallsMade: number;
        catalogOk: boolean;
        totalVideoModels: number;
        compatibleModelsCount: number;
        inrRate: number;
        connection: {
          ok: boolean;
          status: string;
          message: string;
          accountCredits?: { limitRemainingUsd: number | null };
        };
      }>('/api/ai/openrouter/video-compatibility-test');

      const summary = {
        ok: Boolean(res.connection?.ok && res.catalogOk),
        status: res.connection?.status || (res.catalogOk ? 'OK' : 'ERROR'),
        message: `${res.connection?.message || 'Checked OpenRouter API.'} Discovered ${res.compatibleModelsCount} compatible text-to-video models (${res.totalVideoModels} total).`,
        compatibleModelsCount: res.compatibleModelsCount,
        totalVideoModels: res.totalVideoModels,
        balanceUsd: res.connection?.accountCredits?.limitRemainingUsd ?? null,
        billableCallsMade: res.billableCallsMade ?? 0,
      };
      setConnectionCheckResult(summary);
      if (res.inrRate) setInrRate(res.inrRate);
      await loadVideoModels(false);
      await onModelAssigned?.();
      onToast(
        summary.ok
          ? `Connected (${summary.compatibleModelsCount} compatible video models, ₹0 spent).`
          : summary.message,
        summary.ok ? 'success' : 'error'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection test failed.';
      setConnectionCheckResult({
        ok: false,
        status: 'ERROR',
        message: msg,
        compatibleModelsCount: 0,
        totalVideoModels: 0,
        balanceUsd: null,
        billableCallsMade: 0,
      });
      onToast(msg, 'error');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleAssignVideoModel = async (model: OpenRouterVideoModelInfo) => {
    if (!model.compatibleForTextToVideo) {
      onToast(model.compatibilityReason || 'This model is incompatible with text-to-video.', 'error');
      return;
    }
    setAssigningModelId(model.id);
    try {
      await apiFetch('/api/settings/brand', {
        method: 'PUT',
        body: JSON.stringify({
          openRouterVideoModel: model.id,
          enablePaidVideoGen: true,
        }),
      });
      setDefaultVideoModel(model.id);
      await onModelAssigned?.();
      onToast(`Assigned ${model.name} (${model.id}) to Realistic Mode.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to assign video model.', 'error');
    } finally {
      setAssigningModelId(null);
    }
  };

  const filteredVideoModels = useMemo(() => {
    const q = videoSearch.trim().toLowerCase();
    return videoModels.filter((m) => {
      if (videoFamily === 'compatible' && !m.compatibleForTextToVideo) return false;
      if (videoFamily === 'audio' && (!m.compatibleForTextToVideo || m.generateAudio !== true)) return false;
      if (videoFamily === 'seedance' && !`${m.id} ${m.name}`.toLowerCase().includes('seedance')) return false;
      if (videoFamily === 'kling' && !`${m.id} ${m.name}`.toLowerCase().includes('kling')) return false;
      if (videoFamily === 'wan' && !`${m.id} ${m.name}`.toLowerCase().includes('wan')) return false;
      if (videoFamily === 'minimax' && !`${m.id} ${m.name}`.toLowerCase().includes('minimax')) return false;

      if (!q) return true;
      return `${m.id} ${m.name} ${m.description} ${m.supportedResolutions.join(' ')} ${m.supportedAspectRatios.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [videoModels, videoSearch, videoFamily]);

  const visibleModels = useMemo(() => {
    const q = generalSearch.trim().toLowerCase();
    const base = report?.models || [];
    const filtered = base.filter((m) => {
      if (filter === 'free') {
        if (m.pricingCategory !== 'free_api' && m.pricingCategory !== 'free_tier_quota') return false;
      } else if (filter !== 'all' && m.capability !== filter) {
        return false;
      }
      if (!q) return true;
      return `${m.name} ${m.modelId} ${m.providerLabel} ${m.capability}`.toLowerCase().includes(q);
    });

    return filtered.slice().sort((a, b) => {
      if (sortBy === 'lowest-cost') {
        const freeScoreA = a.isFreeApi ? 0 : a.pricingCategory === 'free_tier_quota' ? 1 : 2;
        const freeScoreB = b.isFreeApi ? 0 : b.pricingCategory === 'free_tier_quota' ? 1 : 2;
        if (freeScoreA !== freeScoreB) return freeScoreA - freeScoreB;
        if (a.estimatedCostInr !== b.estimatedCostInr) return a.estimatedCostInr - b.estimatedCostInr;
        return b.qualityScore - a.qualityScore;
      }
      return b.qualityScore - a.qualityScore;
    });
  }, [report, filter, sortBy, generalSearch]);

  const formatPricingBadgeText = (m: DiscoveredAiModel) => {
    switch (m.pricingCategory) {
      case 'free_api':
        return 'Free API (₹0)';
      case 'free_tier_quota':
        return 'Free Tier Quota';
      case 'credits_required':
        return 'Credits Required';
      case 'restricted':
        return 'In-Client Only';
      case 'free_trial':
        return 'Trial / Limited';
      default:
        return 'Paid API';
    }
  };

  const formatStatusText = (m: DiscoveredAiModel) => {
    switch (m.availability) {
      case 'connected':
        return { label: 'Connected', cls: 'text-emerald-600 dark:text-emerald-400' };
      case 'rate_limited':
        return { label: 'Rate Limited', cls: 'text-amber-600 dark:text-amber-400' };
      case 'restricted':
        return { label: 'Restricted', cls: 'text-red-600 dark:text-red-400' };
      case 'requires_configuration':
        return { label: 'Not Configured', cls: 'text-slate-500 dark:text-slate-400' };
      default:
        return { label: 'Unavailable', cls: 'text-amber-600 dark:text-amber-400' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Free Connection Check */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            AI Model Manager &amp; Live Provider Pricing
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Authenticated discovery of OpenRouter Video Models (Seedance, Kling, Wan, MiniMax, Veo, Grok), free routes, and live pricing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {report && (
            <span className="font-mono text-[11px] text-slate-500">
              {report.freeModelsCount} free · {videoModels.filter((v) => v.compatibleForTextToVideo).length} compatible video ·{' '}
              Updated {new Date(report.refreshedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            disabled={testingConnection}
            onClick={() => void handleTestConnectionFree()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:border-[#F97316] hover:text-[#F97316] disabled:opacity-50 dark:border-white/15 dark:bg-[#101114] dark:text-slate-100"
          >
            <Wifi className={`h-3.5 w-3.5 text-emerald-600 ${testingConnection ? 'animate-pulse' : ''}`} />
            {testingConnection ? 'Testing...' : 'Test Connection (₹0)'}
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#F97316] px-4 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Models
          </button>
        </div>
      </div>

      {/* Free Connection Test Banner */}
      {connectionCheckResult && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
            connectionCheckResult.ok
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
              : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200'
          }`}
        >
          <div className="space-y-0.5">
            <p className="font-bold">
              OpenRouter API Check ({connectionCheckResult.status}) · Billable Calls: {connectionCheckResult.billableCallsMade} (₹0.00)
            </p>
            <p>{connectionCheckResult.message}</p>
          </div>
          {typeof connectionCheckResult.balanceUsd === 'number' && (
            <span className="font-mono text-xs font-bold">
              Credits Remaining: ${connectionCheckResult.balanceUsd.toFixed(4)}
            </span>
          )}
        </div>
      )}

      {/* Searchable Live OpenRouter Video Models List (Assign to Realistic Mode) */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Film className="h-5 w-5 text-[#F97316]" />
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                OpenRouter Live Video Models — Realistic Mode Assignment
              </h3>
              <p className="text-[11px] text-slate-500">
                Fetched from <code className="font-mono">GET /api/v1/videos/models</code> · Active Realistic Model:{' '}
                <strong className="font-mono text-slate-800 dark:text-slate-200">
                  {openRouterConfigured === false
                    ? 'Not Configured'
                    : defaultVideoModel || 'Not Configured'}
                </strong>
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={videoSearch}
              onChange={(e) => setVideoSearch(e.target.value)}
              placeholder="Search Seedance, Kling, Wan, MiniMax..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] pr-3 pl-8 text-xs text-slate-900 focus:border-[#F97316] focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
        </div>

        {/* Family / Compatibility Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {VIDEO_FAMILY_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setVideoFamily(f.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                videoFamily === f.id
                  ? 'bg-[#F97316] text-white'
                  : 'border border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-[#F97316] dark:border-white/10 dark:bg-[#101114] dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loadingVideoCatalog ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Loading live video models from OpenRouter...
          </div>
        ) : filteredVideoModels.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#101114]">
            No video models matched your filter/search. Click <strong>Refresh Models</strong> or clear search.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:border-white/10 dark:bg-[#101114]">
                  <th className="px-3.5 py-2.5">Video Model</th>
                  <th className="px-3.5 py-2.5">Durations</th>
                  <th className="px-3.5 py-2.5">Resolutions &amp; Ratios</th>
                  <th className="px-3.5 py-2.5">Audio</th>
                  <th className="px-3.5 py-2.5 text-right">Estimated Price</th>
                  <th className="px-3.5 py-2.5 text-right">Realistic Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {filteredVideoModels.map((vm) => {
                  const isAssigned = vm.id === defaultVideoModel;
                  const minInrPerSec =
                    vm.minCostPerSecUsd !== null ? vm.minCostPerSecUsd * inrRate : null;
                  const maxInrPerSec =
                    vm.maxCostPerSecUsd !== null ? vm.maxCostPerSecUsd * inrRate : null;
                  const defaultDur = vm.supportedDurations[0] || 5;
                  return (
                    <tr key={vm.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-3.5 py-3 align-top">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900 dark:text-white">{vm.name}</span>
                          {!vm.compatibleForTextToVideo && (
                            <span className="font-mono text-[10px] font-bold text-amber-600">
                              [Incompatible]
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-slate-500">{vm.id}</p>
                        {vm.compatibilityReason && (
                          <p className="mt-0.5 max-w-xs text-[11px] text-amber-700 dark:text-amber-300">
                            {vm.compatibilityReason}
                          </p>
                        )}
                      </td>
                      <td className="px-3.5 py-3 align-top font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {vm.supportedDurations.length > 0
                          ? vm.supportedDurations.length > 6
                            ? `${vm.supportedDurations[0]}–${vm.supportedDurations[vm.supportedDurations.length - 1]}s`
                            : `${vm.supportedDurations.join(', ')}s`
                          : 'None'}
                      </td>
                      <td className="px-3.5 py-3 align-top font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        <p>{vm.supportedResolutions.join(', ') || 'None'}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {vm.supportedAspectRatios.join(', ') || 'No ratios'}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 align-top">
                        {vm.generateAudio === true ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <Volume2 className="h-3.5 w-3.5" />
                            Audio Yes
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <VolumeX className="h-3.5 w-3.5" />
                            Visual Only
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right align-top font-mono text-[11px]">
                        {minInrPerSec !== null ? (
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              ₹{minInrPerSec.toFixed(2)}
                              {maxInrPerSec !== null && Math.abs(maxInrPerSec - minInrPerSec) > 0.05
                                ? `–₹${maxInrPerSec.toFixed(2)}`
                                : ''}
                              /s
                            </p>
                            <p className="text-[10px] text-slate-500">
                              ~₹{(minInrPerSec * defaultDur).toFixed(2)} ({defaultDur}s) · {vm.pricingNote}
                            </p>
                          </div>
                        ) : (
                          <span className="font-semibold text-amber-600">Cost Unavailable</span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right align-top">
                        {vm.compatibleForTextToVideo ? (
                          <button
                            type="button"
                            disabled={assigningModelId === vm.id || isAssigned}
                            onClick={() => void handleAssignVideoModel(vm)}
                            className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[11px] font-bold transition-colors ${
                              isAssigned
                                ? 'bg-emerald-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-800 hover:border-[#F97316] hover:text-[#F97316] dark:border-white/15 dark:bg-[#101114] dark:text-slate-100'
                            }`}
                          >
                            {isAssigned ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Assigned
                              </>
                            ) : assigningModelId === vm.id ? (
                              'Saving...'
                            ) : (
                              'Assign to Realistic'
                            )}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Not Eligible</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Provider Connection Strip */}
      {report && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {report.providers.map((p) => (
            <div
              key={p.provider}
              className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#15171C]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">{p.label}</span>
                <span
                  className={`text-[11px] font-semibold ${
                    p.status === 'connected'
                      ? 'text-emerald-600'
                      : p.status === 'restricted'
                        ? 'text-red-600'
                        : p.status === 'rate_limited'
                          ? 'text-amber-600'
                          : 'text-slate-500'
                  }`}
                >
                  {p.status === 'requires_configuration' ? 'Not Configured' : p.status.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{p.note}</p>
            </div>
          ))}
        </div>
      )}

      {/* OpenCode Honesty Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#101114] dark:text-slate-300">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <span>
          <strong>External Access Compliance:</strong> OpenRouter <code className="font-mono">:free</code> text routes are used automatically in Economy &amp; Balanced modes when connected. OpenCode Zen free-tier models are strictly restricted to OpenCode’s official client (HTTP 403 externally) and are never routed from external APIs.
        </span>
      </div>

      {/* Filters + Search + Sort Controls for All Models */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                filter === opt.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-[#15171C] dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={generalSearch}
              onChange={(e) => setGeneralSearch(e.target.value)}
              placeholder="Filter all models..."
              className="h-8 w-full rounded-lg border border-slate-200 bg-white pr-2.5 pl-8 text-xs text-slate-900 dark:border-white/15 dark:bg-[#15171C] dark:text-white"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">Sort:</span>
            <button
              type="button"
              onClick={() => setSortBy('lowest-cost')}
              className={`rounded-lg px-2.5 py-1 font-semibold ${
                sortBy === 'lowest-cost'
                  ? 'bg-orange-50 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Lowest Cost
            </button>
            <button
              type="button"
              onClick={() => setSortBy('best-quality')}
              className={`rounded-lg px-2.5 py-1 font-semibold ${
                sortBy === 'best-quality'
                  ? 'bg-orange-50 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Best Quality
            </button>
          </div>
        </div>
      </div>

      {/* Clean Tabular Model Matrix */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#15171C]">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Discovering live provider capabilities &amp; pricing...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:border-white/10 dark:bg-[#101114]">
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Capability</th>
                  <th className="px-4 py-3">Free / Paid</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {visibleModels.map((m) => {
                  const st = formatStatusText(m);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{m.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{m.modelId}</p>
                        {m.capability === 'video' &&
                          (m.limits?.supportedDurations?.length || m.limits?.supportedResolutions?.length) && (
                            <p className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {m.limits?.supportedDurations?.length
                                ? `Durations: ${m.limits.supportedDurations.join(', ')}s`
                                : 'Durations: custom'}
                              {m.limits?.supportedResolutions?.length
                                ? ` · Resolutions: ${m.limits.supportedResolutions.join(', ')}`
                                : ''}
                            </p>
                          )}
                        {m.availabilityReason && (
                          <p className="mt-0.5 text-[11px] text-slate-500">{m.availabilityReason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{m.providerLabel}</td>
                      <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">{m.capability}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            m.isFreeApi
                              ? 'text-emerald-600'
                              : m.pricingCategory === 'free_tier_quota'
                                ? 'text-sky-600 dark:text-sky-400'
                                : m.pricingCategory === 'restricted'
                                  ? 'text-red-600'
                                  : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {formatPricingBadgeText(m)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {m.pricingKnown ? m.costDisplay : 'Cost Unavailable'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-semibold ${st.cls}`}>{st.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
