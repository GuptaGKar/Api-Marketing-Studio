import React, { useState } from 'react';
import {
  Calendar as CalendarIcon,
  Copy,
  Download,
  Edit3,
  FileJson,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { downloadReelMp4 } from '../lib/downloadReel';
import { ART_STYLE_LIST, ART_STYLE_MAP, normalizeDesignStyleId } from '../lib/posterStyles';
import type { CampaignRecord, PlatformId, PosterDesign, StudioStatePayload } from '../types/studio';
import { PosterCanvas } from './PosterCanvas';

export function CreativeGalleryPage({
  state,
  onEditPoster,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  onEditPoster: (posterId: string) => void;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [styleFilter, setStyleFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [downloadingReelId, setDownloadingReelId] = useState<string | null>(null);

  const filteredPosters = state.posters.filter((p) => {
    if (sizeFilter !== 'all' && p.size !== sizeFilter) return false;
    if (styleFilter !== 'all' && p.artDirection !== styleFilter) return false;
    if (
      search &&
      !p.title.toLowerCase().includes(search.toLowerCase()) &&
      !p.headline.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleDeletePoster = async (id: string) => {
    try {
      await apiFetch(`/api/posters/${id}`, { method: 'DELETE' });
      await onRefreshState();
      onToast('Removed poster from gallery.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const downloadStoredPng = (poster: PosterDesign) => {
    if (!poster.renderedPngDataUrl) {
      onEditPoster(poster.id);
      onToast('Opened in Poster Studio — click PNG or JPG to export full resolution.');
      return;
    }
    const a = document.createElement('a');
    a.href = poster.renderedPngDataUrl;
    a.download = `${poster.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${poster.size}.png`;
    a.click();
  };

  const exportPosterJson = (poster: PosterDesign) => {
    const clean = { ...poster, renderedPngDataUrl: undefined };
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${poster.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-project.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            placeholder="Search saved posters..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-60 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
          />
          <select
            value={styleFilter}
            onChange={(e) => setStyleFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-white/15 dark:bg-[#101114] dark:text-white"
          >
            <option value="all">All Art Styles</option>
            {ART_STYLE_LIST.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shortName}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/15 dark:bg-[#101114]">
          {['all', '1080x1080', '1080x1350', '1080x1920', '1200x628', '1920x1080'].map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => setSizeFilter(sz)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${
                sizeFilter === sz ? 'bg-[#F97316] text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {sz === 'all' ? 'All Sizes' : sz}
            </button>
          ))}
        </div>
      </div>

      {filteredPosters.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-12 text-center dark:border-white/10 dark:bg-[#15171C]">
          <p className="text-sm font-semibold text-slate-800 dark:text-white">No matching posters</p>
          <p className="mt-1 text-xs text-slate-500">
            Generate a poster in Poster Studio or adjust your filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredPosters.map((poster) => {
            const normStyle = normalizeDesignStyleId(poster.artDirection);
            const styleName = ART_STYLE_MAP[normStyle]?.shortName || poster.templateId;
            const providerLabel = poster.modelInfo?.aiProvider
              ? poster.modelInfo.aiProvider.toUpperCase()
              : poster.modelInfo?.mode === 'ai-assisted'
                ? 'AI'
                : 'Template';
            return (
              <div
                key={poster.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#15171C]"
              >
                {/* Artwork Preview */}
                <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-slate-100 p-3 dark:bg-[#0B0C0E]">
                  {poster.renderedPngDataUrl ? (
                    <img
                      src={poster.renderedPngDataUrl}
                      alt={poster.title}
                      className="h-full w-full rounded-lg object-contain shadow-md"
                    />
                  ) : (
                    <div className="w-full max-w-[300px]">
                      <PosterCanvas
                        poster={poster}
                        brandSettings={state.brandSettings}
                        interactive={false}
                        scale={0.62}
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h4 className="truncate text-sm font-bold text-slate-900 dark:text-white">{poster.title}</h4>
                    <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {poster.size} · {styleName} · {providerLabel}
                      {poster.carouselSlides?.length ? ` · ${poster.carouselSlides.length} Slides` : ''}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onEditPoster(poster.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-3 py-2 text-xs font-semibold text-white hover:bg-orange-600"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadStoredPng(poster)}
                      title="Download PNG"
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPosterJson(poster)}
                      title="Export Project JSON"
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePoster(poster.id)}
                      title="Delete"
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-500 hover:text-red-600 dark:border-white/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rendered Reels Section */}
      {state.reels.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Reel Projects ({state.reels.length})
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {state.reels.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]"
              >
                {r.renderStatus === 'READY' && r.renderedVideoUrl && (
                  <div className="overflow-hidden rounded-lg bg-black">
                    <video
                      src={`${r.renderedVideoUrl}?preview=1&v=${encodeURIComponent(r.updatedAt)}`}
                      controls
                      preload="metadata"
                      playsInline
                      className="mx-auto max-h-56 w-full object-contain"
                    />
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{r.title}</p>
                    <p className="font-mono text-[11px] tabular-nums text-slate-500">
                      {r.resolution} · {r.scenes.length} scenes · {r.durationActualSec ? `${r.durationActualSec}s · ` : ''}
                      {r.fileSizeBytes ? `${Math.round(r.fileSizeBytes / 1024)} KB · ` : ''}
                      {r.approvedForPublish ? 'APPROVED' : r.renderStatus}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingReelId === r.id}
                    onClick={async () => {
                      setDownloadingReelId(r.id);
                      try {
                        const res = await downloadReelMp4(r.id, r.title);
                        if (!res.ok) {
                          onToast(res.error || 'MP4 download failed.', 'error');
                        } else {
                          await onRefreshState();
                          onToast(`Downloaded MP4 (${res.sizeKb} KB).`);
                        }
                      } finally {
                        setDownloadingReelId(null);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F97316] px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingReelId === r.id ? 'Preparing...' : 'MP4'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ContentCalendarPage({
  state,
  onRefreshState,
  onOpenPoster,
  onToast,
}: {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onOpenPoster: (posterId: string) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('week');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(state.campaigns[0]?.id || '');
  const [scheduleDateTimeIst, setScheduleDateTimeIst] = useState<string>(() => {
    const d = new Date(Date.now() + 86400_000);
    return d.toISOString().slice(0, 16);
  });

  const filteredCampaigns = state.campaigns.filter((c) => {
    if (platformFilter === 'all') return true;
    return c.targetPlatforms.includes(platformFilter as PlatformId);
  });

  const daysToShow = viewMode === 'month' ? 28 : viewMode === 'week' ? 7 : 1;
  const calendarDays = Array.from({ length: daysToShow }, (_, i) => {
    const d = new Date(Date.now() + i * 86400_000);
    const istKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
    const label = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(d);
    return { istKey, label };
  });

  const scheduleCampaignToDate = async (campaignId: string, istDateStr: string) => {
    try {
      // Schedule at 10:30 AM IST (+05:30) converted safely to UTC ISO string
      const utcIso = new Date(`${istDateStr}T10:30:00+05:30`).toISOString();
      await apiFetch(`/api/campaigns/${campaignId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({ scheduledAtUtc: utcIso }),
      });
      await onRefreshState();
      onToast(`Scheduled for ${istDateStr} 10:30 AM IST (saved as UTC).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not schedule campaign.', 'error');
    }
  };

  const handleManualSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCampaignId || !scheduleDateTimeIst) return;
    try {
      const utcIso = new Date(`${scheduleDateTimeIst}:00+05:30`).toISOString();
      await apiFetch(`/api/campaigns/${selectedCampaignId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({ scheduledAtUtc: utcIso }),
      });
      await onRefreshState();
      onToast('Campaign scheduled in Asia/Kolkata timezone.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Scheduling failed.', 'error');
    }
  };

  const duplicateCampaign = async (id: string) => {
    try {
      await apiFetch(`/api/campaigns/${id}/duplicate`, { method: 'POST' });
      await onRefreshState();
      onToast('Duplicated campaign as a new draft.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Duplicate failed.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1380px] space-y-6">
      {/* Calendar Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/15 dark:bg-[#101114]">
            {(['month', 'week', 'day'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                  viewMode === m ? 'bg-[#F97316] text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-white/15 dark:bg-[#101114]"
          >
            <option value="all">All Platforms</option>
            <option value="instagram">Instagram</option>
            <option value="facebook">Facebook</option>
            <option value="whatsapp">WhatsApp</option>
          </select>

          <span className="text-xs text-slate-500">Timezone: Asia/Kolkata (stored in UTC)</span>
        </div>

        <form onSubmit={handleManualSchedule} className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCampaignId}
            onChange={(e) => setSelectedCampaignId(e.target.value)}
            className="h-9 max-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#101114]"
          >
            {state.campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.state})
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            value={scheduleDateTimeIst}
            onChange={(e) => setScheduleDateTimeIst(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#101114]"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600"
          >
            <CalendarIcon className="h-3.5 w-3.5" /> Schedule
          </button>
        </form>
      </div>

      {/* Draggable Unscheduled Approved Campaigns Tray */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]">
        <p className="mb-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          Drag an Approved campaign onto any day below to reschedule (Asia/Kolkata):
        </p>
        <div className="flex flex-wrap gap-2">
          {filteredCampaigns.map((c: CampaignRecord) => (
            <div
              key={c.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', c.id)}
              className="flex cursor-grab items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/5"
            >
              <span className="font-semibold text-slate-900 dark:text-white">{c.title}</span>
              <span className="text-slate-500">· {c.state}</span>
              <button
                type="button"
                onClick={() => duplicateCampaign(c.id)}
                title="Duplicate campaign"
                className="text-slate-400 hover:text-orange-500"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Calendar Grid */}
      <div
        className={`grid gap-3 ${
          viewMode === 'day'
            ? 'grid-cols-1'
            : viewMode === 'week'
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-7'
              : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7'
        }`}
      >
        {calendarDays.map((day) => {
          const dayCampaigns = filteredCampaigns.filter((c) => {
            if (!c.scheduledAtUtc) return false;
            const ist = new Intl.DateTimeFormat('en-CA', {
              timeZone: 'Asia/Kolkata',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(new Date(c.scheduledAtUtc));
            return ist === day.istKey;
          });

          return (
            <div
              key={day.istKey}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const campId = e.dataTransfer.getData('text/plain');
                if (campId) scheduleCampaignToDate(campId, day.istKey);
              }}
              className="min-h-[140px] rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#15171C]"
            >
              <div className="mb-2 border-b border-slate-100 pb-1.5 text-xs font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200">
                {day.label}
              </div>
              <div className="space-y-2">
                {dayCampaigns.map((c) => (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', c.id)}
                    className="cursor-grab rounded-lg border border-orange-200 bg-orange-50/70 p-2 text-xs dark:border-orange-500/30 dark:bg-orange-500/10"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">{c.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      {c.targetPlatforms.join(', ')} · {c.state}
                    </p>
                    {c.posterId && (
                      <button
                        type="button"
                        onClick={() => onOpenPoster(c.posterId!)}
                        className="mt-1 text-[11px] font-semibold text-orange-600 hover:underline dark:text-orange-400"
                      >
                        Preview Poster
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
