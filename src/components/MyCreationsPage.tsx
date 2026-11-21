import React, { useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Film,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { downloadReelMp4 } from '../lib/downloadReel';
import type { PosterDesign, ReelProject, RepurposeTargetPreset, StudioStatePayload } from '../types/studio';
import { PosterCanvas } from './PosterCanvas';
import { PosterStudioPage } from './PosterStudioPage';
import { ReelMotionPreview } from './ReelMotionPreview';
import { ReelStudioPage } from './ReelStudioPage';

type CreationFilter =
  | 'all'
  | 'poster'
  | 'product-ad'
  | 'story'
  | 'carousel'
  | 'reel'
  | 'drafts';

interface UnifiedCreationItem {
  kind: 'poster' | 'reel';
  id: string;
  title: string;
  categoryLabel: string;
  filterKey: Exclude<CreationFilter, 'all' | 'drafts'>;
  statusLabel: 'Draft' | 'Needs Approval' | 'Approved' | 'Scheduled' | 'Published' | 'Failed';
  updatedAt: string;
  poster?: PosterDesign;
  reel?: ReelProject;
}

interface MyCreationsPageProps {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onGoToCreate: () => void;
  onGoToPublish: () => void;
  onGoToSettings: (tab?: 'business' | 'ai' | 'integrations' | 'budget' | 'advanced') => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const FILTER_TABS: Array<{ id: CreationFilter; label: string }> = [
  { id: 'all', label: 'All Creations' },
  { id: 'poster', label: 'Posters' },
  { id: 'product-ad', label: 'Product Ads' },
  { id: 'story', label: 'Stories' },
  { id: 'carousel', label: 'Carousels' },
  { id: 'reel', label: 'Reels & Videos' },
  { id: 'drafts', label: 'Drafts' },
];

export function MyCreationsPage({
  state,
  onRefreshState,
  onGoToCreate,
  onGoToPublish,
  onGoToSettings,
  onToast,
}: MyCreationsPageProps) {
  const [filter, setFilter] = useState<CreationFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<UnifiedCreationItem | null>(null);
  const [showAdvancedInfo, setShowAdvancedInfo] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [editingTarget, setEditingTarget] = useState<{ kind: 'poster' | 'reel'; id: string } | null>(null);
  const modalPosterRef = useRef<HTMLDivElement>(null);

  const items: UnifiedCreationItem[] = useMemo(() => {
    const campaignMap = new Map(state.campaigns.map((c) => [c.id, c]));

    const mapCampaignStatus = (
      campaignId?: string,
      fallbackApproved?: boolean,
      isPublished?: boolean
    ): UnifiedCreationItem['statusLabel'] => {
      const c = campaignId ? campaignMap.get(campaignId) : undefined;
      if (c) {
        if (c.state === 'PUBLISHED') return 'Published';
        if (c.state === 'SCHEDULED') return 'Scheduled';
        if (c.state === 'APPROVED') return 'Approved';
        if (c.state === 'FAILED') return 'Failed';
        if (c.state === 'IN_REVIEW' || c.state === 'GENERATED' || c.state === 'CHANGES_REQUESTED') {
          return 'Needs Approval';
        }
        return 'Draft';
      }
      if (isPublished) return 'Published';
      if (fallbackApproved) return 'Approved';
      return 'Draft';
    };

    const posterItems: UnifiedCreationItem[] = state.posters.map((p) => {
      let filterKey: UnifiedCreationItem['filterKey'] = 'poster';
      let categoryLabel = 'Poster';
      if (p.formatType === 'carousel' || (p.carouselSlides && p.carouselSlides.length > 0)) {
        filterKey = 'carousel';
        categoryLabel = 'Carousel';
      } else if (p.formatType === 'story-status' || p.size === '1080x1920') {
        filterKey = 'story';
        categoryLabel = 'Instagram Story';
      } else if (p.formatType === 'portrait-ad' || p.productImages.length > 0) {
        filterKey = 'product-ad';
        categoryLabel = 'Product Ad';
      }

      return {
        kind: 'poster',
        id: p.id,
        title: p.title || p.headline || 'Untitled Ad',
        categoryLabel,
        filterKey,
        statusLabel: mapCampaignStatus(p.campaignId, p.approvalStatus === 'APPROVED', p.isPublishedAsset),
        updatedAt: p.updatedAt || p.createdAt,
        poster: p,
      };
    });

    const reelItems: UnifiedCreationItem[] = state.reels.map((r) => ({
      kind: 'reel',
      id: r.id,
      title: r.title || r.hookLine || 'AI Video Reel',
      categoryLabel: `Reel · ${Math.round(r.durationActualSec || r.scenes.reduce((s, x) => s + x.durationSec, 0))}s`,
      filterKey: 'reel',
      statusLabel: mapCampaignStatus(r.campaignId, Boolean(r.approvedForPublish), false),
      updatedAt: r.updatedAt || r.createdAt,
      reel: r,
    }));

    return [...posterItems, ...reelItems].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [state.posters, state.reels, state.campaigns]);

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      !search.trim() ||
      item.title.toLowerCase().includes(search.toLowerCase()) ||
      item.categoryLabel.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'all') return true;
    if (filter === 'drafts') return item.statusLabel === 'Draft' || item.statusLabel === 'Needs Approval';
    return item.filterKey === filter;
  });

  // Inline Editor View (Preserves Complete PosterStudioPage & ReelStudioPage)
  if (editingTarget?.kind === 'poster') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#15171C]">
          <button
            type="button"
            onClick={() => setEditingTarget(null)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-[#F97316] dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to My Creations
          </button>
          <span className="text-xs text-slate-500">Full Poster Editor</span>
        </div>
        <PosterStudioPage
          state={state}
          activePosterId={editingTarget.id}
          onSelectPoster={(id) => setEditingTarget({ kind: 'poster', id })}
          onRefreshState={onRefreshState}
          onNavigateApprovals={onGoToPublish}
          onNavigateIntegrations={() => onGoToSettings('integrations')}
          onToast={onToast}
        />
      </div>
    );
  }

  if (editingTarget?.kind === 'reel') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#15171C]">
          <button
            type="button"
            onClick={() => setEditingTarget(null)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-[#F97316] dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to My Creations
          </button>
          <span className="text-xs text-slate-500">Full Reel Director</span>
        </div>
        <ReelStudioPage state={state} onRefreshState={onRefreshState} onToast={onToast} />
      </div>
    );
  }

  const handleDownload = async (item: UnifiedCreationItem) => {
    setBusyAction('download');
    try {
      if (item.kind === 'reel' && item.reel) {
        if (!item.reel.renderedVideoUrl) {
          if (item.reel.videoProvider === 'openrouter') {
            onToast(
              item.reel.videoJobError ||
                'OpenRouter generative video is still processing or failed; never substitutes an FFmpeg slideshow.',
              'error'
            );
            return;
          }
          await apiFetch(`/api/reels/${item.reel.id}/render`, { method: 'POST' });
          await onRefreshState();
        }
        await downloadReelMp4(item.reel.id, `${item.title}.mp4`);
        onToast('Downloaded MP4 video.');
      } else if (item.kind === 'poster' && modalPosterRef.current) {
        const dataUrl = await toPng(modalPosterRef.current, { pixelRatio: 2, cacheBust: true });
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `${item.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
        a.click();
        onToast('Downloaded PNG poster.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefreshOpenRouterVideoStatus = async (reel: ReelProject) => {
    setBusyAction('video-status');
    try {
      const res = await apiFetch<{
        reel: ReelProject;
        status?: string;
        jobStatus?: string;
        error?: string;
        message?: string;
        actualCostInr?: number;
      }>(`/api/reels/${reel.id}/video-status`);
      const resolvedStatus = res.status || res.jobStatus || res.reel.videoJobStatus || 'pending';
      const resolvedErr = res.error || res.message;
      await onRefreshState();
      setSelectedItem((prev) =>
        prev && prev.kind === 'reel' && prev.id === reel.id
          ? {
              ...prev,
              reel: res.reel,
              statusLabel:
                res.reel.renderStatus === 'FAILED'
                  ? 'Failed'
                  : res.reel.approvedForPublish
                    ? 'Approved'
                    : prev.statusLabel,
            }
          : prev
      );
      if (resolvedStatus === 'completed') {
        onToast(
          `OpenRouter video ready${typeof res.actualCostInr === 'number' ? ` (Actual spend: ₹${res.actualCostInr.toFixed(2)})` : ''}!`
        );
      } else if (resolvedStatus === 'failed') {
        onToast(resolvedErr || 'OpenRouter video job failed.', 'error');
      } else {
        onToast(resolvedErr || `Video status: ${resolvedStatus}`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to refresh video status.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicate = async (item: UnifiedCreationItem) => {
    setBusyAction('duplicate');
    try {
      const endpoint =
        item.kind === 'poster' ? `/api/posters/${item.id}/duplicate` : `/api/reels/${item.id}/duplicate`;
      await apiFetch(endpoint, { method: 'POST' });
      await onRefreshState();
      setSelectedItem(null);
      onToast('Creation duplicated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Duplicate failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApprove = async (item: UnifiedCreationItem) => {
    setBusyAction('approve');
    try {
      const endpoint =
        item.kind === 'poster' ? `/api/posters/${item.id}/approve` : `/api/reels/${item.id}/approve`;
      await apiFetch(endpoint, { method: 'POST' });
      await onRefreshState();
      setSelectedItem(null);
      onToast('Approved and ready to schedule or publish!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async (item: UnifiedCreationItem) => {
    if (item.kind !== 'poster') {
      onToast('Reels are archived safely in Reel Director.', 'error');
      return;
    }
    setBusyAction('delete');
    try {
      await apiFetch(`/api/posters/${item.id}`, { method: 'DELETE' });
      await onRefreshState();
      setSelectedItem(null);
      onToast('Creation deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRepurpose = async (item: UnifiedCreationItem, target: RepurposeTargetPreset) => {
    setBusyAction(`repurpose-${target}`);
    try {
      const endpoint =
        item.kind === 'poster' ? `/api/posters/${item.id}/repurpose` : `/api/reels/${item.id}/repurpose`;
      const res = await apiFetch<{ createdPosters: PosterDesign[]; visualNotice?: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ target }),
      });
      await onRefreshState();
      onToast(
        res.visualNotice ||
          `Repurposed at ₹0.00 AI cost! Added ${res.createdPosters.length} saved format${res.createdPosters.length > 1 ? 's' : ''} to My Creations.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Repurpose failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative min-w-[240px] flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            data-tour-id="tour-creations-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search posters, reels, products, or campaigns..."
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:outline-none dark:border-white/15 dark:bg-[#15171C] dark:text-white"
          />
        </div>

        <button
          type="button"
          onClick={onGoToCreate}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F97316] px-4 text-xs font-bold text-white shadow-sm hover:bg-orange-600"
        >
          <Plus className="h-4 w-4" />
          Create New Ad
        </button>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-[#15171C] dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Creations Grid */}
      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center dark:border-white/15 dark:bg-[#15171C]">
          <Sparkles className="h-9 w-9 text-[#F97316]" />
          <h3 className="font-display mt-3 text-base font-bold text-slate-900 dark:text-white">
            No matching creations found
          </h3>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            Create your first poster, product ad, story, carousel, or realistic AI video in seconds.
          </p>
          <button
            type="button"
            onClick={onGoToCreate}
            className="mt-4 rounded-xl bg-[#F97316] px-5 py-2.5 text-xs font-bold text-white"
          >
            Create Advertisement
          </button>
        </div>
      ) : (
        <div data-tour-id="tour-creations-grid" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => (
            <button
              key={`${item.kind}-${item.id}`}
              type="button"
              onClick={() => {
                setSelectedItem(item);
                setShowAdvancedInfo(false);
              }}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition-colors hover:border-[#F97316] dark:border-white/10 dark:bg-[#15171C] dark:hover:border-orange-500/60"
            >
              {/* Clean Thumbnail Stage */}
              <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-[#F8FAFC] p-3 dark:bg-[#101114]">
                {item.kind === 'poster' && item.poster ? (
                  <div className="pointer-events-none w-full max-w-[180px]">
                    <PosterCanvas poster={item.poster} brandSettings={state.brandSettings} />
                  </div>
                ) : item.reel ? (
                  <div className="pointer-events-none flex h-full w-full items-center justify-center">
                    <div className="w-[125px]">
                      <ReelMotionPreview
                        reel={item.reel}
                        brand={state.brandSettings}
                        products={state.products}
                        activeSceneIdx={0}
                        isPlaying={false}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Minimal Card Body */}
              <div className="space-y-1 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-slate-900 group-hover:text-[#F97316] dark:text-white">
                    {item.title}
                  </p>
                  <span
                    className={`shrink-0 text-[11px] font-semibold ${
                      item.statusLabel === 'Published'
                        ? 'text-emerald-600'
                        : item.statusLabel === 'Approved' || item.statusLabel === 'Scheduled'
                          ? 'text-[#F97316]'
                          : item.statusLabel === 'Failed'
                            ? 'text-red-500'
                            : 'text-slate-500'
                    }`}
                  >
                    {item.statusLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {item.categoryLabel} · {new Date(item.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Creation Detail Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-[#15171C]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
              <div className="min-w-0">
                <h3 className="font-display truncate text-base font-bold text-slate-900 dark:text-white">
                  {selectedItem.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedItem.categoryLabel} · Status: {selectedItem.statusLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid flex-1 gap-6 overflow-y-auto p-5 md:grid-cols-12">
              <div className="flex items-center justify-center rounded-xl bg-[#F8FAFC] p-4 md:col-span-6 dark:bg-[#101114]">
                {selectedItem.kind === 'poster' && selectedItem.poster ? (
                  <div className="w-full max-w-[300px]">
                    <PosterCanvas
                      canvasRef={modalPosterRef}
                      poster={selectedItem.poster}
                      brandSettings={state.brandSettings}
                    />
                  </div>
                ) : selectedItem.reel ? (
                  selectedItem.reel.renderedVideoUrl ? (
                    <video
                      src={selectedItem.reel.renderedVideoUrl}
                      controls
                      playsInline
                      className="aspect-[9/16] max-h-[380px] rounded-xl bg-black"
                    />
                  ) : selectedItem.reel.videoProvider === 'openrouter' ? (
                    <div className="w-full max-w-[300px] space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-center text-xs dark:border-white/10 dark:bg-[#15171C]">
                      <Film className="mx-auto h-7 w-7 text-[#F97316]" />
                      <div className="space-y-1">
                        <p className="font-bold text-slate-900 dark:text-white">
                          OpenRouter Generative Video ({selectedItem.reel.renderStatus})
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {selectedItem.reel.videoModel || 'OpenRouter Video'}
                        </p>
                        {selectedItem.reel.videoJobId && (
                          <p className="font-mono text-[11px] text-slate-400">
                            Job: {selectedItem.reel.videoJobId}
                          </p>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {selectedItem.reel.videoJobError ||
                          selectedItem.reel.renderStageMessage ||
                          'Waiting for OpenRouter generative MP4 completion. Never substitutes an FFmpeg slideshow.'}
                      </p>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleRefreshOpenRouterVideoStatus(selectedItem.reel!)}
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-3 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'video-status' ? 'animate-spin' : ''}`} />
                        {busyAction === 'video-status' ? 'Checking...' : 'Refresh Video Status'}
                      </button>
                    </div>
                  ) : (
                    <ReelMotionPreview
                      reel={selectedItem.reel}
                      brand={state.brandSettings}
                      products={state.products}
                      activeSceneIdx={0}
                      isPlaying={false}
                    />
                  )
                ) : null}
              </div>

              <div className="flex flex-col justify-between space-y-5 md:col-span-6">
                <div className="space-y-4">
                  {/* Action Strip: Edit | Download | Duplicate | Regenerate | Approve | Publish */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => {
                        const t = selectedItem;
                        setSelectedItem(null);
                        setEditingTarget({ kind: t.kind, id: t.id });
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleDownload(selectedItem)}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleDuplicate(selectedItem)}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Duplicate
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItem(null);
                        onGoToCreate();
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleApprove(selectedItem)}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#F97316] px-3 text-xs font-bold text-white hover:bg-orange-600"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Approve
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItem(null);
                        onGoToPublish();
                      }}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3 text-xs font-semibold text-[#EA580C] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Publish
                    </button>
                  </div>

                  {selectedItem.poster && (
                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {selectedItem.poster.headline}
                      </p>
                      <p>{selectedItem.poster.bodyText}</p>
                    </div>
                  )}

                  {selectedItem.reel && (
                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {selectedItem.reel.hookLine}
                      </p>
                      <p>{selectedItem.reel.caption}</p>
                    </div>
                  )}

                  {/* One-Click Repurposing (Zero AI API Cost) */}
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/10 dark:bg-[#101114]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Repurpose Format (Preserves Original)
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-emerald-600">₹0 AI Cost</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'instagram-post', label: 'Instagram Post' },
                          { id: 'instagram-story', label: 'Instagram Story' },
                          { id: 'facebook-post', label: 'Facebook Post' },
                          { id: 'facebook-story', label: 'Facebook Story' },
                          { id: 'whatsapp-status', label: 'WhatsApp Status' },
                          { id: 'app-banner', label: 'App Banner' },
                          { id: 'all', label: 'Convert to All Formats' },
                        ] as Array<{ id: RepurposeTargetPreset; label: string }>
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRepurpose(selectedItem, preset.id)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            preset.id === 'all'
                              ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900'
                              : 'border border-slate-200 bg-white text-slate-700 hover:border-[#F97316] dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
                          }`}
                        >
                          {busyAction === `repurpose-${preset.id}` ? 'Converting...' : preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Technical details hidden unless user expands Advanced Information */}
                  <div className="border-t border-slate-200 pt-3 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedInfo(!showAdvancedInfo)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      {showAdvancedInfo ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      Advanced Information
                    </button>

                    {showAdvancedInfo && (
                      <div className="mt-2 space-y-1 rounded-xl bg-[#F8FAFC] p-3 font-mono text-[11px] text-slate-600 dark:bg-[#101114] dark:text-slate-400">
                        <p>ID: {selectedItem.id}</p>
                        {selectedItem.poster && (
                          <>
                            <p>Style: {selectedItem.poster.artDirection || 'auto'}</p>
                            <p>Font: {selectedItem.poster.fontFamily}</p>
                            <p>Model: {selectedItem.poster.modelInfo?.imageModel || selectedItem.poster.modelInfo?.textModel || 'template-free'}</p>
                            <p>Hash: {selectedItem.poster.versionHash || 'n/a'}</p>
                          </>
                        )}
                        {selectedItem.reel && (
                          <>
                            <p>Resolution: {selectedItem.reel.resolution} · {selectedItem.reel.fps}fps</p>
                            <p>Render Status: {selectedItem.reel.renderStatus}</p>
                            {selectedItem.reel.videoProvider === 'openrouter' && (
                              <>
                                <p>Video Model: {selectedItem.reel.videoModel || 'Not Configured'}</p>
                                <p>Video Job: {selectedItem.reel.videoJobId || 'n/a'} ({selectedItem.reel.videoJobStatus || 'pending'})</p>
                                <p>
                                  Cost:{' '}
                                  {typeof selectedItem.reel.videoActualCostInr === 'number'
                                    ? `₹${selectedItem.reel.videoActualCostInr.toFixed(2)}`
                                    : typeof selectedItem.reel.videoEstimatedCostInr === 'number'
                                      ? `~₹${selectedItem.reel.videoEstimatedCostInr.toFixed(2)}`
                                      : 'Cost Unavailable'}
                                </p>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {selectedItem.kind === 'poster' && (
                  <div className="flex justify-end border-t border-slate-200 pt-3 dark:border-white/10">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleDelete(selectedItem)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-500 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Creation
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
