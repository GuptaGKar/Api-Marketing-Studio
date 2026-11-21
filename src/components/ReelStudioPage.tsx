import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  Film,
  Image as ImageIcon,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { ApiError, apiFetch } from '../lib/api';
import { downloadReelMp4 } from '../lib/downloadReel';
import { REEL_MUSIC_TRACKS, REEL_STYLE_LIST, REEL_STYLE_MAP } from '../lib/reelStyles';
import type {
  LanguageOption,
  ReelMotionEffect,
  ReelMusicTrackId,
  ReelProject,
  ReelRenderStage,
  ReelResolution,
  ReelScene,
  ReelSceneType,
  ReelTransitionType,
  ReelVisualStyleId,
  StudioStatePayload,
} from '../types/studio';
import { ReelMotionPreview } from './ReelMotionPreview';
import { SupabaseImageModal, type SupabaseFetchedImageItem } from './SupabaseImageModal';

interface ReelStudioPageProps {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const REEL_CAMPAIGN_TYPES = [
  'Home delivery advertisement',
  'Product showcase',
  'Grocery convenience',
  'Festival campaign',
  'Weekend shopping',
  'New arrivals',
  'App promotion',
];

const SCENE_TYPE_LABELS: Array<{ id: ReelSceneType; label: string }> = [
  { id: 'hook', label: 'Hook (0–2s)' },
  { id: 'product-showcase', label: 'Product Showcase' },
  { id: 'convenience', label: 'Home Delivery Convenience' },
  { id: 'easy-ordering', label: 'Easy Ordering App UI' },
  { id: 'offer-highlight', label: 'Verified Value Pick' },
];

const MOTION_EFFECT_LABELS: Array<{ id: ReelMotionEffect; label: string }> = [
  { id: 'pop-bounce', label: 'Pop-In Bounce' },
  { id: 'zoom-burst', label: 'Dynamic Zoom Burst' },
  { id: 'parallax-pan', label: 'Smooth Parallax Pan' },
  { id: 'float-orbit', label: 'Floating Orbit' },
  { id: 'slide-reveal', label: 'Kinetic Slide Reveal' },
];

const TRANSITION_LABELS: Array<{ id: ReelTransitionType; label: string }> = [
  { id: 'wipe-left', label: 'Wipe Left' },
  { id: 'wipe-up', label: 'Wipe Up' },
  { id: 'zoom-blur', label: 'Zoom Burst' },
  { id: 'radial', label: 'Radial Iris' },
  { id: 'slide', label: 'Smooth Slide' },
  { id: 'zoom', label: 'Zoom Up' },
  { id: 'fade', label: 'Fast Fade' },
  { id: 'cut', label: 'Quick Cut' },
];

export function ReelStudioPage({ state, onRefreshState, onToast }: ReelStudioPageProps) {
  const [reel, setReel] = useState<ReelProject>(
    state.reels[0] || {
      id: '',
      campaignType: 'Home delivery advertisement',
      title: 'Balaji Provision Store — Home Delivery Reel',
      visualStyle: 'auto',
      resolvedVisualStyle: 'vector-art',
      hookLine: 'किराने के लिए बाहर क्यों जाना?',
      voiceoverScript:
        'किराने के लिए बाहर क्यों जाना? बालाजी प्रोविज़न स्टोर से ताज़ा आटा, दाल, चावल और रोज़ का सामान सीधे आपके घर। अब किराना मंगाइए घर बैठे!',
      language: 'Hindi',
      aspectRatio: '9:16',
      resolution: '1080x1920',
      fps: 30,
      audioTrackName: 'Upbeat Quick-Commerce Groove (122 BPM)',
      musicTrackId: 'upbeat-quick-commerce',
      enableSfx: true,
      enableVoiceoverTts: false,
      voiceName: 'Kore',
      includeEndCard: true,
      endCardHeadline: state.brandSettings.storeName,
      endCardCta: 'अब किराना मंगाइए घर बैठे!',
      scenes: [
        {
          id: 'sc-1',
          order: 1,
          title: 'Hook',
          sceneType: 'hook',
          overlayText: 'किराने के लिए बाहर क्यों जाना?',
          subText: `${state.brandSettings.storeName} · ताज़ा किराना`,
          subtitleText: 'किराने के लिए बाहर क्यों जाना?',
          badgeText: 'होम डिलीवरी',
          durationSec: 2.5,
          transition: 'zoom-blur',
          motionEffect: 'zoom-burst',
          particlesEnabled: true,
          bgColor: '#EA580C',
          accentColor: '#171717',
          showPodium: false,
          mediaUrl: state.products[0]?.imageUrl,
          productId: state.products[0]?.id,
        },
      ],
      renderStatus: 'DRAFT',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  );

  const [campaignType, setCampaignType] = useState(reel.campaignType || REEL_CAMPAIGN_TYPES[0]);
  const [topic, setTopic] = useState(
    'Create an energetic, premium, 18-second Hindi promotional Reel for Balaji Provision Store, showcasing grocery home delivery, daily essentials, convenient ordering, and the Balaji brand.'
  );
  const [visualStyle, setVisualStyle] = useState<ReelVisualStyleId>(reel.visualStyle || 'auto');
  const [language, setLanguage] = useState<LanguageOption>(reel.language || 'Hindi');
  const [durationTargetSec, setDurationTargetSec] = useState<number>(18);
  const [resolution, setResolution] = useState<ReelResolution>(reel.resolution || '1080x1920');
  const [musicTrackId, setMusicTrackId] = useState<ReelMusicTrackId>(
    reel.musicTrackId || 'upbeat-quick-commerce'
  );
  const [autoGenerateTts, setAutoGenerateTts] = useState<boolean>(true);
  const [voiceName, setVoiceName] = useState<'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir'>(
    reel.voiceName || 'Kore'
  );

  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [previewTab, setPreviewTab] = useState<'video' | 'motion'>(
    reel.renderStatus === 'READY' && reel.renderedVideoUrl ? 'video' : 'motion'
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [renderProgress, setRenderProgress] = useState<{
    stage: ReelRenderStage;
    progress: number;
    message: string;
  } | null>(null);
  const [supabasePickerTarget, setSupabasePickerTarget] = useState<{
    sceneIdx: number;
    slot: 'primary' | 'extra';
  } | null>(null);
  const [paidBackdropModal, setPaidBackdropModal] = useState<{
    sceneIndex: number;
    message: string;
  } | null>(null);

  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const totalSlides = reel.includeEndCard ? reel.scenes.length + 1 : reel.scenes.length;
    const currentDur =
      activeSceneIdx < reel.scenes.length ? (reel.scenes[activeSceneIdx]?.durationSec || 3) * 1000 : 3000;
    const timer = setTimeout(() => {
      setActiveSceneIdx((prev) => (prev + 1) % Math.max(1, totalSlides));
    }, currentDur);
    return () => clearTimeout(timer);
  }, [playing, activeSceneIdx, reel.scenes, reel.includeEndCard]);

  const startPollingRenderJob = async (reelId: string) => {
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    return new Promise<ReelProject>((resolve, reject) => {
      const checkOnce = async () => {
        try {
          const statusRes = await apiFetch<{
            job: {
              stage: ReelRenderStage;
              progress: number;
              message: string;
              renderStatus: ReelProject['renderStatus'];
              renderError?: string;
            };
            reel: ReelProject;
          }>(`/api/reels/${reelId}/render-status`);

          setRenderProgress({
            stage: statusRes.job.stage,
            progress: statusRes.job.progress,
            message: statusRes.job.message,
          });

          if (statusRes.job.renderStatus === 'READY') {
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setReel(statusRes.reel);
            setPreviewTab('video');
            await onRefreshState();
            resolve(statusRes.reel);
          } else if (statusRes.job.renderStatus === 'FAILED') {
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setReel(statusRes.reel);
            reject(new Error(statusRes.job.renderError || statusRes.job.message || 'Render failed.'));
          }
        } catch (err) {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          reject(err);
        }
      };

      void checkOnce();
      pollTimerRef.current = window.setInterval(() => {
        void checkOnce();
      }, 900);
    });
  };

  const handleSaveProject = async (override?: ReelProject): Promise<ReelProject> => {
    const payload = override || reel;
    const res = await apiFetch<{ reel: ReelProject }>('/api/reels', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setReel(res.reel);
    await onRefreshState();
    return res.reel;
  };

  const handleGenerateReelPipeline = async (alsoRenderMp4: boolean) => {
    setBusy(alsoRenderMp4 ? 'pipeline' : 'ai');
    setRenderProgress({
      stage: 'planning',
      progress: 8,
      message: 'AI Creative Director is planning 5 cinematic scenes & copy...',
    });

    try {
      const inStockIds = state.products
        .filter((p) => p.inStock && p.active)
        .slice(0, 4)
        .map((p) => p.id);

      const genRes = await apiFetch<{ reel: ReelProject; ttsNotice?: string }>('/api/ai/generate-reel', {
        method: 'POST',
        body: JSON.stringify({
          topic,
          campaignType,
          language,
          visualStyle,
          resolution,
          musicTrackId,
          enableSfx: true,
          enableVoiceoverTts: autoGenerateTts,
          voiceName,
          productIds: inStockIds,
          durationTargetSec,
        }),
      });

      setReel(genRes.reel);
      setActiveSceneIdx(0);
      setPreviewTab('motion');

      if (genRes.ttsNotice) {
        onToast(genRes.ttsNotice, 'error');
      }

      if (!alsoRenderMp4) {
        setRenderProgress(null);
        await onRefreshState();
        onToast('Planned cinematic 9:16 storyboard! Click "Render MP4" whenever ready.');
        return;
      }

      if (!state.capabilities.ffmpeg.available) {
        setRenderProgress(null);
        await onRefreshState();
        onToast('Storyboard created, but FFmpeg is unavailable for MP4 encoding.', 'error');
        return;
      }

      setRenderProgress({
        stage: 'assets',
        progress: 14,
        message: 'Starting server-side 30 FPS motion-graphics MP4 render...',
      });

      await apiFetch(`/api/reels/${genRes.reel.id}/render-async`, {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const finished = await startPollingRenderJob(genRes.reel.id);
      onToast(
        `Rendered ${finished.resolution} MP4 (${Math.round((finished.fileSizeBytes || 0) / 1024)} KB) and saved to Gallery!`
      );
    } catch (err) {
      setRenderProgress(null);
      onToast(err instanceof Error ? err.message : 'Reel generation failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleRenderMp4 = async () => {
    if (!state.capabilities.ffmpeg.available) {
      onToast('FFmpeg is not available on the server runtime.', 'error');
      return;
    }
    setBusy('render');
    setRenderProgress({
      stage: 'assets',
      progress: 10,
      message: 'Saving scene layers & starting FFmpeg 30 FPS render...',
    });
    try {
      const saved = await handleSaveProject();
      await apiFetch(`/api/reels/${saved.id}/render-async`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const finished = await startPollingRenderJob(saved.id);
      onToast(
        `Rendered ${finished.resolution} H.264 MP4 (${Math.round((finished.fileSizeBytes || 0) / 1024)} KB).`
      );
    } catch (err) {
      setRenderProgress(null);
      onToast(err instanceof Error ? err.message : 'MP4 render failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateVoiceover = async () => {
    setBusy('tts');
    try {
      const saved = await handleSaveProject();
      const res = await apiFetch<{ reel: ReelProject; durationSec: number }>(
        `/api/reels/${saved.id}/generate-voiceover`,
        {
          method: 'POST',
          body: JSON.stringify({
            script: reel.voiceoverScript,
            voiceName: reel.voiceName || voiceName,
          }),
        }
      );
      setReel(res.reel);
      await onRefreshState();
      onToast(`Generated ${res.durationSec}s Hindi/Hinglish WAV narration! Re-render MP4 to include it.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'TTS generation failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleApproveReel = async () => {
    if (!reel.id) return;
    setBusy('approve');
    try {
      const res = await apiFetch<{ reel: ReelProject }>(`/api/reels/${reel.id}/approve`, {
        method: 'POST',
      });
      setReel(res.reel);
      await onRefreshState();
      onToast('Reel approved and logged for publishing & gallery!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleGeneratePaidBackdrop = async (sceneIndex: number, confirmPaidImage: boolean) => {
    setBusy('backdrop');
    try {
      const saved = await handleSaveProject();
      const res = await apiFetch<{
        reel: ReelProject;
        cacheHit: boolean;
        modelUsed?: string;
        providerUsed?: string;
      }>(`/api/reels/${saved.id}/scene-backdrop`, {
        method: 'POST',
        body: JSON.stringify({
          sceneIndex,
          provider: state.brandSettings.preferredImageProvider || 'auto',
          confirmPaidImage,
        }),
      });
      setReel(res.reel);
      setPaidBackdropModal(null);
      await onRefreshState();
      onToast(
        res.cacheHit
          ? 'Reused cached AI backdrop (₹0 cost)!'
          : `Generated studio backdrop via ${res.providerUsed || 'AI'} (${res.modelUsed || ''}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backdrop request failed.';
      const needsConsent =
        (err instanceof ApiError && err.code === 'CONSENT_REQUIRED') ||
        /enable Paid AI Image/i.test(msg);
      if (needsConsent && !confirmPaidImage) {
        setPaidBackdropModal({ sceneIndex, message: msg });
      } else {
        onToast(msg, 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadMp4 = async () => {
    if (!reel.id) {
      onToast('Generate or save the Reel first before downloading.', 'error');
      return;
    }
    setBusy('download');
    try {
      const result = await downloadReelMp4(reel.id, reel.title);
      if (!result.ok) {
        onToast(result.error || 'Could not download MP4.', 'error');
      } else {
        onToast(`Downloaded MP4 (${result.sizeKb} KB).`);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCopyMp4Link = async () => {
    if (!reel.id) return;
    const url = `${window.location.origin}/api/reels/${reel.id}/download`;
    try {
      await navigator.clipboard.writeText(url);
      onToast('Copied direct MP4 download link.');
    } catch {
      onToast(url);
    }
  };

  const handleCopyCaption = async () => {
    const txt = `${reel.caption || reel.hookLine || reel.title}\n\n${(reel.hashtags || []).join(' ')}`.trim();
    try {
      await navigator.clipboard.writeText(txt);
      onToast('Copied Reel caption & hashtags.');
    } catch {
      onToast(txt);
    }
  };

  const updateScene = (idx: number, patch: Partial<ReelScene>) => {
    setReel((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const handleSceneMediaUpload = (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateScene(idx, { mediaUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setReel((prev) => ({
        ...prev,
        musicTrackId: 'custom',
        audioTrackName: file.name,
        customAudioDataUrl: String(reader.result || ''),
      }));
      onToast(`Attached custom audio track "${file.name}".`);
    };
    reader.readAsDataURL(file);
  };

  const handleSupabaseScenePick = (img: SupabaseFetchedImageItem) => {
    if (!supabasePickerTarget) return;
    const { sceneIdx, slot } = supabasePickerTarget;
    const matched = img.productId ? state.products.find((p) => p.id === img.productId) : undefined;
    if (slot === 'primary') {
      updateScene(sceneIdx, {
        productId: matched?.id || img.productId,
        mediaUrl: img.proxyUrl,
        badgeText: matched ? `₹${matched.price} / ${matched.unit}` : undefined,
      });
    } else {
      const target = reel.scenes[sceneIdx];
      updateScene(sceneIdx, {
        extraProductIds: [...(target.extraProductIds || []), matched?.id || img.productId || ''].slice(0, 2),
        extraMediaUrls: [...(target.extraMediaUrls || []), img.proxyUrl].slice(0, 2),
      });
    }
    onToast(`Added "${img.productName || img.name}" to Scene ${sceneIdx + 1}.`);
    setSupabasePickerTarget(null);
  };

  const addScene = () => {
    const nextOrder = reel.scenes.length + 1;
    const prod = state.products[nextOrder % Math.max(1, state.products.length)];
    setReel((prev) => ({
      ...prev,
      scenes: [
        ...prev.scenes,
        {
          id: `sc-${Date.now()}`,
          order: nextOrder,
          title: `Scene ${nextOrder}`,
          sceneType: 'product-showcase',
          overlayText: prod ? `${prod.name} — ₹${prod.price}` : 'Fresh Stock Arrived Today',
          subText: prod ? `${prod.unit} · In Stock` : 'Order via Balaji Provision Store',
          subtitleText: 'Doorstep neighborhood delivery across local areas',
          badgeText: 'FRESH STOCK',
          durationSec: 3.5,
          transition: 'wipe-left',
          motionEffect: 'pop-bounce',
          particlesEnabled: true,
          bgColor: '#171717',
          accentColor: '#F97316',
          showPodium: true,
          mediaUrl: prod?.imageUrl,
          productId: prod?.id,
        },
      ],
    }));
  };

  const totalDuration = Number(
    (reel.scenes.reduce((a, s) => a + (Number(s.durationSec) || 3), 0) + (reel.includeEndCard ? 3 : 0)).toFixed(1)
  );
  const resolvedStyleLabel = reel.resolvedVisualStyle
    ? REEL_STYLE_MAP[reel.resolvedVisualStyle]?.name || reel.resolvedVisualStyle
    : 'Auto Creative Director';

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      {/* Top Cinematic Reel Director Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-1 lg:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Cinematic Reel Prompt / Brief
            </label>
            <textarea
              rows={2}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Describe the promotional Reel, products, tone, and Hindi/Hinglish goal..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>

          <div className="space-y-1 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Visual Design Style & Campaign Type
            </label>
            <div className="space-y-2">
              <select
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value as ReelVisualStyleId)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="auto">Auto Creative Director (Recommended)</option>
                {REEL_STYLE_LIST.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
              <select
                value={campaignType}
                onChange={(e) => setCampaignType(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                {REEL_CAMPAIGN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1 lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Language, Length, Output Quality & Voice-Over
            </label>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="Hindi">Hindi</option>
                <option value="Hinglish">Hinglish</option>
                <option value="English">English</option>
              </select>
              <select
                value={durationTargetSec}
                onChange={(e) => setDurationTargetSec(Number(e.target.value))}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value={15}>15s</option>
                <option value={18}>18s</option>
                <option value={20}>20s</option>
                <option value={24}>24s</option>
              </select>
              <select
                value={resolution}
                onChange={(e) => {
                  const resVal = e.target.value as ReelResolution;
                  setResolution(resVal);
                  setReel((prev) => ({ ...prev, resolution: resVal }));
                }}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="1080x1920">1080×1920</option>
                <option value="720x1280">720×1280</option>
                <option value="540x960">540×960</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoGenerateTts}
                  onChange={(e) => setAutoGenerateTts(e.target.checked)}
                  className="accent-[#F97316]"
                />
                <span>Auto Voice-Over (TTS ~₹0.08)</span>
              </label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as typeof voiceName)}
                className="h-7 rounded border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="Kore">Voice: Kore (Warm)</option>
                <option value="Puck">Voice: Puck (Energetic)</option>
                <option value="Zephyr">Voice: Zephyr (Crisp)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Action Row */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Free-Tier Cost Mode: Uses Gemini Flash planning + verified Supabase images + FFmpeg 30 FPS motion compositor (₹0 video render).
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleGenerateReelPipeline(true)}
              disabled={busy !== null}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-[#F97316] px-4 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {busy === 'pipeline' ? 'Generating & Rendering Reel...' : 'Generate Cinematic Reel'}
            </button>
            <button
              type="button"
              onClick={() => handleGenerateReelPipeline(false)}
              disabled={busy !== null}
              className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
            >
              Plan Storyboard Only
            </button>
            <button
              type="button"
              onClick={() => handleSaveProject().then(() => onToast('Saved Reel project.'))}
              disabled={busy !== null}
              className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <Save className="h-4 w-4" />
              Save
            </button>
          </div>
        </div>

        {/* Saved Reel Switcher */}
        {state.reels.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 text-xs dark:border-white/10">
            <span className="font-semibold text-slate-500">Saved Reels:</span>
            {state.reels.slice(0, 8).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setReel(r);
                  setResolution(r.resolution || '1080x1920');
                  setMusicTrackId(r.musicTrackId || 'upbeat-quick-commerce');
                  setActiveSceneIdx(0);
                  setPreviewTab(r.renderStatus === 'READY' && r.renderedVideoUrl ? 'video' : 'motion');
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  reel.id === r.id
                    ? 'border-[#F97316] bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300'
                }`}
              >
                {r.title}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Storyboard Scene Editor + Audio & Voiceover */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">{reel.title}</h2>
              <p className="font-mono text-xs tabular-nums text-slate-500">
                9:16 · {reel.resolution} · {reel.fps || 30} FPS · {totalDuration}s · {resolvedStyleLabel}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200">
                <Music className="h-3.5 w-3.5 text-orange-500" />
                Upload Audio
                <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" />
              </label>
              <button
                type="button"
                onClick={addScene}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" /> Add Scene
              </button>
            </div>
          </div>

          {/* Audio Mixing & Voice-Over Studio */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.02]">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Music className="h-3 w-3 text-orange-500" /> Music Track & Sound Effects
                </label>
                <select
                  value={reel.musicTrackId || musicTrackId}
                  onChange={(e) => {
                    const tid = e.target.value as ReelMusicTrackId;
                    setMusicTrackId(tid);
                    setReel((prev) => ({
                      ...prev,
                      musicTrackId: tid,
                      audioTrackName:
                        REEL_MUSIC_TRACKS.find((t) => t.id === tid)?.label || prev.audioTrackName,
                    }));
                  }}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
                >
                  {REEL_MUSIC_TRACKS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                  {reel.customAudioDataUrl && <option value="custom">Custom: {reel.audioTrackName}</option>}
                </select>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={reel.enableSfx !== false}
                    onChange={(e) => setReel({ ...reel, enableSfx: e.target.checked })}
                    className="accent-[#F97316]"
                  />
                  Transition Whoosh SFX & Auto Music Ducking
                </label>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <Mic className="h-3 w-3 text-orange-500" /> Voice-Over Script & Gemini TTS
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateVoiceover}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white/10 dark:hover:bg-white/20"
                  >
                    <Volume2 className="h-3 w-3" />
                    {busy === 'tts' ? 'Generating...' : 'Generate WAV'}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={reel.voiceoverScript || ''}
                  onChange={(e) => setReel({ ...reel, voiceoverScript: e.target.value })}
                  placeholder="Hindi/Hinglish voice-over script..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
                />
                {reel.voiceoverAudioUrl ? (
                  <div className="mt-1.5 flex items-center gap-2">
                    <audio
                      key={reel.updatedAt}
                      src={reel.voiceoverAudioUrl}
                      controls
                      className="h-7 w-full"
                    />
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-emerald-600 dark:text-emerald-400">
                      {reel.voiceoverDurationSec || ''}s WAV
                    </span>
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    No TTS audio file rendered yet. Click Generate WAV for real narration.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Scene Cards */}
          <div className="space-y-3">
            {reel.scenes.map((scene, idx) => (
              <div
                key={scene.id}
                onClick={() => {
                  setActiveSceneIdx(idx);
                  setPreviewTab('motion');
                }}
                className={`cursor-pointer rounded-lg border p-4 transition-colors ${
                  activeSceneIdx === idx
                    ? 'border-orange-500 bg-orange-50/40 dark:bg-orange-500/10'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Scene {idx + 1} · {scene.title}
                    </span>
                    <select
                      value={scene.sceneType || 'product-showcase'}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateScene(idx, { sceneType: e.target.value as ReelSceneType })
                      }
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] dark:border-white/15 dark:bg-[#101114]"
                    >
                      {SCENE_TYPE_LABELS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={scene.showPodium !== false}
                        onChange={(e) => updateScene(idx, { showPodium: e.target.checked })}
                        className="accent-[#F97316]"
                      />
                      3D Podium
                    </label>
                    <label className="flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={scene.particlesEnabled !== false}
                        onChange={(e) => updateScene(idx, { particlesEnabled: e.target.checked })}
                        className="accent-[#F97316]"
                      />
                      Particles
                    </label>
                    <select
                      value={scene.motionEffect || 'pop-bounce'}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateScene(idx, { motionEffect: e.target.value as ReelMotionEffect })
                      }
                      title="Layer Animation"
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-white/15 dark:bg-[#101114]"
                    >
                      {MOTION_EFFECT_LABELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={scene.transition}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateScene(idx, { transition: e.target.value as ReelTransitionType })
                      }
                      title="Scene Transition"
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-white/15 dark:bg-[#101114]"
                    >
                      {TRANSITION_LABELS.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step={0.5}
                      min={2}
                      max={8}
                      value={scene.durationSec}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateScene(idx, { durationSec: Number(e.target.value) })}
                      className="w-14 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114]"
                    />
                    <span className="text-xs text-slate-500">s</span>
                    {reel.scenes.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReel((prev) => ({
                            ...prev,
                            scenes: prev.scenes.filter((_, i) => i !== idx),
                          }));
                        }}
                        className="p-1 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={scene.overlayText}
                    onChange={(e) => updateScene(idx, { overlayText: e.target.value })}
                    placeholder="Primary Kinetic Headline"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                  <input
                    value={scene.subText}
                    onChange={(e) => updateScene(idx, { subText: e.target.value })}
                    placeholder="Secondary Price / Area Line"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                  <input
                    value={scene.subtitleText || ''}
                    onChange={(e) => updateScene(idx, { subtitleText: e.target.value })}
                    placeholder="Timed Bottom Subtitle"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                  <input
                    value={scene.badgeText || ''}
                    onChange={(e) => updateScene(idx, { badgeText: e.target.value })}
                    placeholder="Top Badge (e.g. ₹95 / 400g)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select
                    value={scene.productId || ''}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const prod = state.products.find((p) => p.id === e.target.value);
                      updateScene(idx, {
                        productId: e.target.value,
                        mediaUrl: prod?.imageUrl || scene.mediaUrl,
                        badgeText: prod ? `₹${prod.price} / ${prod.unit}` : scene.badgeText,
                      });
                    }}
                    className="max-w-[190px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114]"
                  >
                    <option value="">Catalog Product...</option>
                    {state.products
                      .filter((p) => p.inStock && p.active)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (₹{p.price})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSupabasePickerTarget({ sceneIdx: idx, slot: 'primary' });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-orange-600 hover:bg-orange-50 dark:border-white/15 dark:text-orange-400"
                  >
                    <Database className="h-3.5 w-3.5" /> Supabase
                  </button>
                  {scene.sceneType === 'product-showcase' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSupabasePickerTarget({ sceneIdx: idx, slot: 'extra' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
                    >
                      <Plus className="h-3 w-3" /> Extra SKU ({scene.extraMediaUrls?.length || 0}/2)
                    </button>
                  )}
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                  >
                    <Upload className="h-3.5 w-3.5" /> Upload
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSceneMediaUpload(idx, e)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleGeneratePaidBackdrop(idx, false);
                    }}
                    title="Optional Paid AI Image Backdrop (Qwen 2.1 / Gemini)"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-orange-500" /> AI Backdrop
                  </button>
                  <input
                    type="color"
                    value={scene.bgColor}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateScene(idx, { bgColor: e.target.value })}
                    title="Scene Backdrop Color"
                    className="h-7 w-8 cursor-pointer rounded border border-slate-200"
                  />
                </div>
              </div>
            ))}

            {/* Brand Ending Card + Caption Config */}
            <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-white/10">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <input
                  type="checkbox"
                  checked={reel.includeEndCard}
                  onChange={(e) => setReel({ ...reel, includeEndCard: e.target.checked })}
                  className="accent-[#F97316]"
                />
                Include 3-second Brand Ending Card
              </label>
              {reel.includeEndCard && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={reel.endCardHeadline}
                    onChange={(e) => setReel({ ...reel, endCardHeadline: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold dark:border-white/15 dark:bg-[#101114]"
                  />
                  <input
                    value={reel.endCardCta}
                    onChange={(e) => setReel({ ...reel, endCardCta: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114]"
                  />
                </div>
              )}

              <div className="border-t border-slate-200 pt-3 dark:border-white/10">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Instagram / WhatsApp Caption & Hashtags
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F97316] hover:underline"
                  >
                    <Copy className="h-3 w-3" /> Copy Caption
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={reel.caption || ''}
                  onChange={(e) => setReel({ ...reel, caption: e.target.value })}
                  placeholder="Reel social post caption..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Rendered MP4 Video Player + Animated Motion Preview + Approval */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C] lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-white/5">
              <button
                type="button"
                onClick={() => setPreviewTab('video')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  previewTab === 'video'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#101114] dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Rendered MP4
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('motion')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  previewTab === 'motion'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#101114] dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Motion Stage ({activeSceneIdx + 1})
              </button>
            </div>

            {previewTab === 'motion' && (
              <button
                type="button"
                onClick={() => setPlaying(!playing)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Pause' : 'Play Sequence'}
              </button>
            )}
          </div>

          {/* Live Pipeline Progress Tracker */}
          {renderProgress && renderProgress.stage !== 'completed' && (
            <div className="rounded-lg border border-orange-200 bg-orange-50/80 p-3 text-xs dark:border-orange-500/30 dark:bg-orange-500/10">
              <div className="mb-1.5 flex items-center justify-between font-semibold text-orange-800 dark:text-orange-200">
                <span>{renderProgress.message}</span>
                <span className="font-mono tabular-nums">{renderProgress.progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-orange-200/70 dark:bg-orange-950">
                <div
                  className="h-full bg-[#F97316] transition-all duration-300"
                  style={{ width: `${renderProgress.progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Video Player vs Animated Motion Stage */}
          {previewTab === 'video' && reel.renderStatus === 'READY' && reel.renderedVideoUrl ? (
            <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[24px] border-4 border-slate-900 bg-black shadow-2xl dark:border-slate-700">
              <video
                key={`${reel.id}-${reel.updatedAt}`}
                src={`${reel.renderedVideoUrl}?preview=1&v=${encodeURIComponent(reel.updatedAt)}`}
                controls
                playsInline
                className="aspect-[9/16] w-full bg-black object-contain"
              />
            </div>
          ) : (
            <div className="space-y-2">
              {previewTab === 'video' && reel.renderStatus !== 'READY' && (
                <p className="text-center text-xs text-slate-500">
                  No final MP4 rendered yet for this edit. Showing animated Motion Stage preview below.
                </p>
              )}
              <ReelMotionPreview
                reel={reel}
                brand={state.brandSettings}
                products={state.products}
                activeSceneIdx={activeSceneIdx}
                isPlaying={playing}
              />
            </div>
          )}

          {/* Render / Download / Approve Controls */}
          <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-white/10">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                FFmpeg 30 FPS Motion Render ({reel.resolution})
              </span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {reel.renderStatus === 'READY' && reel.fileSizeBytes
                  ? `${Math.round(reel.fileSizeBytes / 1024)} KB · ${reel.durationActualSec || totalDuration}s`
                  : state.capabilities.ffmpeg.available
                    ? 'FFmpeg Ready'
                    : 'FFmpeg Unavailable'}
              </span>
            </div>

            {!state.capabilities.ffmpeg.available ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                Server FFmpeg dependency was not detected ({state.capabilities.ffmpeg.error}). Install ffmpeg to export MP4 videos.
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleRenderMp4}
                  disabled={busy !== null}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  {reel.renderStatus === 'READY' ? <RefreshCw className="h-4 w-4" /> : <Film className="h-4 w-4" />}
                  {busy === 'render' || busy === 'pipeline'
                    ? `Rendering ${reel.resolution} MP4...`
                    : reel.renderStatus === 'READY'
                      ? `Re-Render ${reel.resolution} H.264 MP4`
                      : `Render ${reel.resolution} H.264 MP4`}
                </button>

                {reel.renderStatus === 'READY' && reel.renderedVideoUrl && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadMp4}
                      disabled={busy !== null}
                      className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-500 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      <Download className="h-4 w-4" />
                      {busy === 'download' ? 'Preparing MP4...' : 'Download MP4'}
                    </button>
                    <button
                      type="button"
                      onClick={handleApproveReel}
                      disabled={busy !== null || reel.approvedForPublish}
                      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                        reel.approvedForPublish
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {reel.approvedForPublish ? 'Approved' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyMp4Link}
                      title="Copy direct MP4 URL"
                      className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              {reel.approvedForPublish
                ? `Approved by ${reel.approvedBy || 'Owner'} · Ready for Instagram Reels, Facebook Reels & WhatsApp Status.`
                : 'Exports Instagram Reels / Facebook Reels / WhatsApp Status compatible H.264 MP4 + AAC audio at ₹0 render cost.'}
            </p>
          </div>
        </div>
      </div>

      {/* Paid AI Scene Backdrop Confirmation Modal */}
      {paidBackdropModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/15 dark:bg-[#15171C]">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Confirm Paid AI Image Generation
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {paidBackdropModal.message}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaidBackdropModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
              >
                Cancel (Keep ₹0 Style Backdrop)
              </button>
              <button
                type="button"
                onClick={() => handleGeneratePaidBackdrop(paidBackdropModal.sceneIndex, true)}
                className="rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-white hover:bg-orange-600"
              >
                Approve &amp; Generate
              </button>
            </div>
          </div>
        </div>
      )}

      <SupabaseImageModal
        open={supabasePickerTarget !== null}
        defaultBucket={state.supabaseConfig.productImagesBucket || 'products'}
        onClose={() => setSupabasePickerTarget(null)}
        onSelectImage={handleSupabaseScenePick}
        title="Pick Supabase Product Image for Reel Scene"
      />
    </div>
  );
}
