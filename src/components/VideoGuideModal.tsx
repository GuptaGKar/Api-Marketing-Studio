import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Info,
  Play,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

interface WalkthroughChapterItem {
  id: string;
  number: number;
  title: string;
  navPath: string;
  tagline: string;
  narration: string;
  steps: string[];
  tinyDetails: string[];
  accentHex: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  ttsUsed: boolean;
}

interface WalkthroughManifestResponse {
  ready: boolean;
  videoUrl: string;
  downloadUrl: string;
  manifest?: {
    generatedAt: string;
    totalDurationSec: number;
    fileSizeBytes: number;
    resolution: string;
    chapters: WalkthroughChapterItem[];
  };
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function VideoGuideModal({
  open,
  onClose,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [data, setData] = useState<WalkthroughManifestResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedChapterIdx, setSelectedChapterIdx] = useState(0);

  const loadManifest = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<WalkthroughManifestResponse>('/api/assets/walkthrough-manifest');
      setData(res);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not load video guide.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadManifest();
    }
  }, [open]);

  const chapters = data?.manifest?.chapters || [];

  const handleTimeUpdate = () => {
    const t = videoRef.current?.currentTime ?? 0;
    setCurrentTime(t);
    if (chapters.length > 0) {
      const active = chapters.findIndex((c) => t >= c.startSec && t < c.endSec);
      if (active >= 0) {
        setSelectedChapterIdx(active);
      }
    }
  };

  const jumpToChapter = (idx: number) => {
    const ch = chapters[idx];
    if (!ch) return;
    setSelectedChapterIdx(idx);
    if (videoRef.current) {
      videoRef.current.currentTime = ch.startSec + 0.05;
      void videoRef.current.play().catch(() => undefined);
    }
  };

  const handleRebuild = async () => {
    setBuilding(true);
    try {
      const res = await apiFetch<WalkthroughManifestResponse>('/api/assets/walkthrough-generate', {
        method: 'POST',
        body: JSON.stringify({ force: true }),
      });
      setData(res);
      onToast?.('Walkthrough video regenerated in HD MP4.');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Video generation failed.', 'error');
    } finally {
      setBuilding(false);
    }
  };

  if (!open) return null;

  const activeChapter = chapters[selectedChapterIdx] || chapters[0];
  const sizeMb = data?.manifest?.fileSizeBytes
    ? (data.manifest.fileSizeBytes / (1024 * 1024)).toFixed(1)
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-[#15171C]">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F97316] text-white">
              <Film className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Complete App Video Walkthrough (All 12 Chapters)
              </h2>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {data?.ready && data.manifest
                  ? `HD ${data.manifest.resolution} H.264/AAC MP4 · ${formatTime(data.manifest.totalDurationSec)} · ${sizeMb} MB`
                  : 'Every module, setting, shortcut & guardrail explained'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.ready && (
              <a
                href={data.downloadUrl}
                download="balaji-studio-complete-guide.mp4"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600"
              >
                <Download className="h-3.5 w-3.5" />
                Download MP4
              </a>
            )}
            <button
              type="button"
              onClick={handleRebuild}
              disabled={building}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${building ? 'animate-spin' : ''}`} />
              {building ? 'Generating HD MP4...' : data?.ready ? 'Rebuild Video' : 'Generate Video Now'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close video guide"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
          {/* Left: Video Player & Active Chapter Deep-Dive */}
          <div className="space-y-4 border-b border-slate-200 p-5 dark:border-white/10 lg:col-span-8 lg:border-r lg:border-b-0">
            {loading ? (
              <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-slate-900 text-xs text-slate-300">
                Loading walkthrough video manifest...
              </div>
            ) : !data?.ready ? (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-950 p-6 text-center text-white dark:border-white/15">
                <Sparkles className="h-8 w-8 text-[#F97316]" />
                <p className="font-display text-base font-bold">
                  {building
                    ? 'Rendering 12-Chapter Narrated HD MP4 via Gemini TTS & FFmpeg...'
                    : 'Walkthrough MP4 is not built yet'}
                </p>
                <p className="max-w-md text-xs text-slate-400">
                  Generates a 1280×720 H.264/AAC video with voice-over covering every feature, workflow, and guardrail.
                </p>
                {!building && (
                  <button
                    type="button"
                    onClick={handleRebuild}
                    className="rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
                  >
                    Generate Walkthrough Video
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-black shadow-lg">
                <video
                  ref={videoRef}
                  src={`${data.videoUrl}?v=${encodeURIComponent(data.manifest?.generatedAt || '')}`}
                  controls
                  playsInline
                  onTimeUpdate={handleTimeUpdate}
                  className="aspect-video w-full bg-black"
                />
              </div>
            )}

            {/* Active Chapter Details */}
            {activeChapter && (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] font-semibold text-[#F97316]">
                      CHAPTER {String(activeChapter.number).padStart(2, '0')} · {activeChapter.navPath} ·{' '}
                      {formatTime(activeChapter.startSec)} – {formatTime(activeChapter.endSec)}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {activeChapter.title}
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    Now at {formatTime(currentTime)}
                  </span>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#101114]">
                    <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                      Step-by-Step Usage
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                      {activeChapter.steps.map((st, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{st}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2 rounded-lg border border-orange-200/80 bg-orange-50/50 p-3.5 dark:border-orange-500/25 dark:bg-orange-500/5">
                    <p className="text-[11px] font-bold tracking-wide text-[#F97316] uppercase">
                      Tiny Details, Guards & Shortcuts
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                      {activeChapter.tinyDetails.map((dt, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F97316]" />
                          <span>{dt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-800 dark:text-slate-100">Narration Script: </strong>
                  {activeChapter.narration}
                </p>
              </div>
            )}
          </div>

          {/* Right: Clickable Chapter List */}
          <div className="space-y-2 p-4 lg:col-span-4">
            <p className="px-1 text-xs font-bold tracking-wide text-slate-500 uppercase">
              Jump to Chapter ({chapters.length})
            </p>
            <div className="space-y-1.5">
              {chapters.map((ch, idx) => {
                const isActive = idx === selectedChapterIdx;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => jumpToChapter(idx)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                      isActive
                        ? 'border-[#F97316] bg-orange-50/80 dark:bg-orange-500/15'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                        isActive
                          ? 'bg-[#F97316] text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {isActive ? <Play className="h-3 w-3 fill-current" /> : String(ch.number).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {ch.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
                          {formatTime(ch.startSec)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {ch.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
