import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Download,
  Edit3,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Monitor,
  Package,
  Play,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '../lib/api';
import { downloadReelMp4 } from '../lib/downloadReel';
import { ART_STYLE_LIST } from '../lib/posterStyles';
import type {
  CreativeArtStyleId,
  CreativeDirectorPlan,
  DirectorFormatType,
  GenerationQualityTier,
  LanguageOption,
  OpenRouterVideoModelInfo,
  PosterDesign,
  ReelProject,
  RepurposeTargetPreset,
  SavedVideoBrief,
  StudioStatePayload,
} from '../types/studio';
import { ModelPick } from './autopilot/ModelPick';
import { PosterCanvas } from './PosterCanvas';
import { PosterStudioPage } from './PosterStudioPage';
import { ReelMotionPreview } from './ReelMotionPreview';
import { ReelStudioPage } from './ReelStudioPage';
import { VoiceRecorderInput } from './VoiceRecorderInput';

interface CreateAdPageProps {
  state: StudioStatePayload;
  preselectedProductIds?: string[];
  onRefreshState: () => Promise<void>;
  onGoToPublish: () => void;
  onGoToCreations: () => void;
  onGoToSettings: (tab?: 'business' | 'ai' | 'integrations' | 'budget' | 'advanced') => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const FORMAT_OPTIONS: Array<{
  id: DirectorFormatType;
  label: string;
  desc: string;
  spec: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'poster',
    label: 'Poster / Image Ad',
    desc: 'Shareable square storefront & neighborhood ad',
    spec: '1080×1080',
    icon: ImageIcon,
  },
  {
    id: 'reel',
    label: 'Realistic AI Reel',
    desc: 'Vertical commercial with voiceover & scenes',
    spec: '9:16 Video',
    icon: Film,
  },
  {
    id: 'product-ad',
    label: 'Product Advertisement',
    desc: 'Highlight grocery items with authentic pricing',
    spec: '1080×1350',
    icon: Package,
  },
  {
    id: 'story',
    label: 'Instagram Story',
    desc: 'Full-screen daily announcement for WhatsApp/IG',
    spec: '1080×1920',
    icon: Smartphone,
  },
  {
    id: 'carousel',
    label: 'Carousel',
    desc: 'Multi-slide catalogue swipe advertisement',
    spec: 'Multi-slide',
    icon: LayoutGrid,
  },
  {
    id: 'other',
    label: 'Other Formats',
    desc: 'Wide banner for website, WhatsApp & displays',
    spec: '1200×628',
    icon: Monitor,
  },
];

const QUALITY_MODES: Array<{
  id: GenerationQualityTier;
  label: string;
  badge?: string;
  summary: string;
}> = [
  {
    id: 'economy',
    label: 'Economy',
    summary: 'No paid pictures, only your own',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    badge: 'Default',
    summary: 'A low-cost AI picture',
  },
  {
    id: 'premium',
    label: 'Premium',
    summary: 'A detailed AI picture',
  },
  {
    id: 'realistic',
    label: 'Realistic',
    summary: 'Genuine AI video engines (Seedance/Kling/Wan)',
  },
];

const QUICK_IDEAS = [
  'Create a realistic 20-second Hindi advertisement for Balaji grocery home delivery.',
  'Fresh atta, rice and cooking oil home delivery poster for local families',
  'Weekend family pantry essentials showcase in warm Hinglish tone',
];

export function CreateAdPage({
  state,
  preselectedProductIds,
  onRefreshState,
  onGoToPublish,
  onGoToCreations,
  onGoToSettings,
  onToast,
}: CreateAdPageProps) {
  const [format, setFormat] = useState<DirectorFormatType>('poster');
  const [campaignIdea, setCampaignIdea] = useState('');
  const [durationSec, setDurationSec] = useState<number>(20);
  const [tier, setTier] = useState<GenerationQualityTier>('balanced');
  const [styleId, setStyleId] = useState<CreativeArtStyleId>('auto');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(preselectedProductIds || []);
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [showOptionalSection, setShowOptionalSection] = useState(false);
  const [showProductDrawer, setShowProductDrawer] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Planning & Execution State
  const [planning, setPlanning] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [plan, setPlan] = useState<CreativeDirectorPlan | null>(null);
  const [paidCostApproved, setPaidCostApproved] = useState(false);
  const [resultPoster, setResultPoster] = useState<PosterDesign | null>(null);
  const [resultReel, setResultReel] = useState<ReelProject | null>(null);
  const [actualCostInr, setActualCostInr] = useState<number>(0);
  const [resultNotice, setResultNotice] = useState<string | null>(null);
  const [regeneratingSceneIdx, setRegeneratingSceneIdx] = useState<number | null>(null);
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [repurposingTarget, setRepurposingTarget] = useState<string | null>(null);

  // Realistic AI Video (OpenRouter /videos/models) State
  const [videoModels, setVideoModels] = useState<OpenRouterVideoModelInfo[]>([]);
  const [loadingVideoModels, setLoadingVideoModels] = useState(false);
  const [videoCatalogError, setVideoCatalogError] = useState<string | null>(null);
  const [selectedVideoModelId, setSelectedVideoModelId] = useState<string>(
    state.brandSettings.openRouterVideoModel || 'x-ai/grok-imagine-video-1.5-lite'
  );
  const [videoResolution, setVideoResolution] = useState<string>('720p');
  const [videoAspectRatio, setVideoAspectRatio] = useState<string>('9:16');
  const [videoGenerateAudio, setVideoGenerateAudio] = useState<boolean>(true);
  const [pollingVideoStatus, setPollingVideoStatus] = useState(false);

  // Full inline editor toggle ('Edit' button preserves complete Poster/Reel Studio!)
  const [inlineEditor, setInlineEditor] = useState<'none' | 'poster' | 'reel'>('none');

  // Voice-Powered Video Director & Storyboard Collaboration State
  const [detectedLanguage, setDetectedLanguage] = useState<LanguageOption>('Hindi');
  const [referenceVideoName, setReferenceVideoName] = useState<string | null>(null);
  const [savingBrief, setSavingBrief] = useState(false);
  const [directorInput, setDirectorInput] = useState('');
  const [talkingToDirector, setTalkingToDirector] = useState(false);
  const [editingStoryboard, setEditingStoryboard] = useState(false);
  const [expandedSceneIdx, setExpandedSceneIdx] = useState<number | null>(0);
  const [showTechnicalPayload, setShowTechnicalPayload] = useState(false);

  const loadVideoModels = async (refresh = false) => {
    setLoadingVideoModels(true);
    setVideoCatalogError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        models: OpenRouterVideoModelInfo[];
        defaultModelId?: string;
        error?: string;
      }>(`/api/ai/openrouter/video-models${refresh ? '?refresh=1' : ''}`);
      if (res.ok && Array.isArray(res.models)) {
        setVideoModels(res.models);
        const preferred =
          res.models.find((m) => m.id === selectedVideoModelId) ||
          res.models.find((m) => m.id === res.defaultModelId && m.compatibleForTextToVideo) ||
          res.models.find((m) => m.compatibleForTextToVideo && m.supportedAspectRatios.includes('9:16')) ||
          res.models.find((m) => m.compatibleForTextToVideo);
        if (preferred) {
          applyModelDefaults(preferred, false);
        }
      } else {
        setVideoCatalogError(res.error || 'Could not load OpenRouter video models.');
      }
    } catch (err) {
      setVideoCatalogError(err instanceof Error ? err.message : 'Failed to query OpenRouter video catalog.');
    } finally {
      setLoadingVideoModels(false);
    }
  };

  const applyModelDefaults = (m: OpenRouterVideoModelInfo, forceDuration = true) => {
    setSelectedVideoModelId(m.id);
    if (m.supportedDurations.length > 0 && (forceDuration || !m.supportedDurations.includes(durationSec))) {
      const ideal =
        m.supportedDurations.find((d) => d >= 5 && d <= 10) ?? m.supportedDurations[0];
      setDurationSec(ideal);
    }
    if (m.supportedResolutions.length > 0) {
      const resPick = m.supportedResolutions.includes('720p')
        ? '720p'
        : m.supportedResolutions.includes('480p')
          ? '480p'
          : m.supportedResolutions[0];
      setVideoResolution(resPick);
    }
    if (m.supportedAspectRatios.length > 0) {
      const arPick = m.supportedAspectRatios.includes('9:16')
        ? '9:16'
        : m.supportedAspectRatios[0];
      setVideoAspectRatio(arPick);
    }
    if (m.generateAudio === false) {
      setVideoGenerateAudio(false);
    } else if (m.generateAudio === true) {
      setVideoGenerateAudio(true);
    }
  };

  useEffect(() => {
    if (format === 'reel' && tier === 'realistic' && videoModels.length === 0 && !loadingVideoModels) {
      void loadVideoModels(false);
    }
  }, [format, tier]);

  // Poll OpenRouter async video job status automatically while RENDERING
  useEffect(() => {
    if (!resultReel || resultReel.videoProvider !== 'openrouter' || resultReel.renderStatus !== 'RENDERING') {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{
          reel: ReelProject;
          status: string;
          error?: string;
          actualCostInr?: number;
        }>(`/api/reels/${resultReel.id}/video-status`);
        setResultReel(res.reel);
        if (typeof (res.actualCostInr ?? res.reel.videoActualCostInr) === 'number') {
          setActualCostInr(res.actualCostInr ?? res.reel.videoActualCostInr ?? 0);
        }
        if (res.status === 'completed') {
          await onRefreshState();
          onToast('Realistic AI Video completed and saved to My Creations!');
        } else if (res.status === 'failed') {
          await onRefreshState();
          onToast(res.error || 'OpenRouter video generation failed.', 'error');
        }
      } catch {
        // retry on next interval
      }
    }, 7000);
    return () => window.clearInterval(timer);
  }, [resultReel?.id, resultReel?.renderStatus, resultReel?.videoProvider]);

  useEffect(() => {
    if (preselectedProductIds && preselectedProductIds.length > 0) {
      setSelectedProductIds(preselectedProductIds);
      setShowOptionalSection(true);
      setFormat('product-ad');
    }
  }, [preselectedProductIds]);

  const inStockProducts = state.products.filter((p) => p.active && p.inStock && p.stockQty > 0);
  const filteredProducts = inStockProducts.filter((p) =>
    `${p.name} ${p.nameHindi} ${p.category}`.toLowerCase().includes(productSearch.toLowerCase())
  );

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  };

  const handleUploadReference = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onToast('Reference photo must be under 4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReferenceImages((prev) => [reader.result as string, ...prev].slice(0, 2));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadReferenceVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) {
      onToast('Reference video must be under 40 MB.', 'error');
      return;
    }
    setReferenceVideoName(`${file.name} (${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB)`);
    onToast(`Attached reference clip note "${file.name}".`, 'success');
  };

  const handleSaveVideoBrief = async () => {
    if (!campaignIdea.trim()) {
      onToast('Enter or dictate a video description before saving.', 'error');
      return;
    }
    setSavingBrief(true);
    try {
      await apiFetch<{ brief: SavedVideoBrief }>('/api/ai/director/briefs', {
        method: 'POST',
        body: JSON.stringify({
          description: campaignIdea.trim(),
          language: detectedLanguage,
          durationSec,
          styleId,
          directorHistory: plan?.directorHistory || [],
        }),
      });
      await onRefreshState();
      onToast('Saved video brief & Director notes.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save video brief.', 'error');
    } finally {
      setSavingBrief(false);
    }
  };

  const handleDeleteVideoBrief = async (id: string) => {
    try {
      await apiFetch(`/api/ai/director/briefs/${id}`, { method: 'DELETE' });
      await onRefreshState();
      onToast('Removed saved video brief.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to remove brief.', 'error');
    }
  };

  const handleLoadSavedBrief = (brief: SavedVideoBrief) => {
    setFormat('reel');
    setCampaignIdea(brief.description);
    setDetectedLanguage(brief.language || 'Hindi');
    setDurationSec(brief.durationSec || 20);
    if (brief.styleId) setStyleId(brief.styleId);
    setPlan(null);
    onToast(`Loaded saved brief: "${brief.title}"`);
  };

  const handleTalkToDirector = async (e?: React.FormEvent, overrideInstruction?: string) => {
    if (e) e.preventDefault();
    const textToSend = (overrideInstruction ?? directorInput).trim();
    if (!plan || !textToSend) return;
    setTalkingToDirector(true);
    try {
      const res = await apiFetch<{
        plan: CreativeDirectorPlan;
        directorReply: string;
      }>('/api/ai/director/instruct', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'plan',
          planId: plan.planId,
          plan,
          instruction: textToSend,
        }),
      });
      setPlan(res.plan);
      if (!overrideInstruction) setDirectorInput('');
      onToast(res.directorReply || 'AI Director updated the requested scenes cleanly.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Director update failed.', 'error');
    } finally {
      setTalkingToDirector(false);
    }
  };

  const handleSaveLocalPlanPatch = async (patch: Record<string, unknown>, successToast: string) => {
    if (!plan) return;
    try {
      const res = await apiFetch<{ plan: CreativeDirectorPlan }>('/api/ai/director/fix-local', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'plan',
          planId: plan.planId,
          plan,
          patch,
        }),
      });
      setPlan(res.plan);
      onToast(successToast);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save storyboard edits.', 'error');
    }
  };

  // Step 1: Plan & Cost Estimate (Stage B: no paid image/video submission yet!)
  const handlePreparePlan = async (
    e?: React.FormEvent,
    overrideTier?: GenerationQualityTier,
    overrideCampaignIdea?: string,
    overrideLanguage?: LanguageOption
  ) => {
    if (e) e.preventDefault();
    const effectiveTier = overrideTier || tier;
    if (overrideTier) setTier(overrideTier);
    const effectiveIdea = (overrideCampaignIdea ?? campaignIdea).trim();
    const effectiveLang = overrideLanguage ?? detectedLanguage;
    setPlanning(true);
    setPaidCostApproved(false);
    setResultNotice(null);
    try {
      const isRealisticReelReq = format === 'reel' && effectiveTier === 'realistic';
      const res = await apiFetch<{ plan: CreativeDirectorPlan }>('/api/ai/director/plan-and-estimate', {
        method: 'POST',
        body: JSON.stringify({
          format,
          campaignIdea: effectiveIdea || undefined,
          durationSec: format === 'reel' ? durationSec : undefined,
          styleId,
          tier: effectiveTier,
          language: format === 'reel' ? effectiveLang : undefined,
          productIds: selectedProductIds,
          referenceImageUrls: referenceImages,
          ...(isRealisticReelReq
            ? {
                videoModel: selectedVideoModelId,
                videoResolution,
                videoAspectRatio,
                videoGenerateAudio,
              }
            : {}),
        }),
      });
      setPlan(res.plan);
      setDetectedLanguage(res.plan.language);
      setEditingStoryboard(false);
      setResultPoster(null);
      setResultReel(null);
      onToast('Your AI Director video plan & cost estimate is ready.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to prepare ad plan.', 'error');
    } finally {
      setPlanning(false);
    }
  };

  // Step 2: Execute Generation with Strict Consent Guard
  const handleExecute = async (executionMode: 'free-branded' | 'test-scene' | 'full') => {
    if (!plan) return;
    const isPaid = executionMode === 'test-scene' || executionMode === 'full';
    const estCost =
      executionMode === 'free-branded'
        ? 0
        : executionMode === 'test-scene'
          ? plan.costEstimate.testSceneCostInr
          : plan.costEstimate.fullAdCostInr;

    if (isPaid && estCost > 0 && !paidCostApproved) {
      onToast('Please confirm the estimated cost checkbox before submitting a paid request.', 'error');
      return;
    }

    setExecuting(true);
    setResultNotice(null);
    try {
      const res = await apiFetch<{
        poster?: PosterDesign;
        reel?: ReelProject;
        actualCostInr: number;
        notice?: string;
      }>('/api/ai/director/execute', {
        method: 'POST',
        body: JSON.stringify({
          plan,
          planId: plan.planId,
          executionMode,
          confirmPaidUsage: isPaid && paidCostApproved,
          referenceImageUrls: referenceImages,
        }),
      });

      setResultPoster(res.poster || null);
      setResultReel(res.reel || null);
      setActualCostInr(res.actualCostInr || 0);
      setResultNotice(res.notice || null);
      await onRefreshState();
      onToast(
        res.reel
          ? `Reel "${res.reel.title}" created${res.reel.renderedVideoUrl ? ' and MP4 rendered!' : '!'}`
          : 'Advertisement generated & saved to My Creations!'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        onToast(err.message, 'error');
      } else {
        onToast(err instanceof Error ? err.message : 'Generation failed.', 'error');
      }
    } finally {
      setExecuting(false);
    }
  };

  // Selective Single-Scene AI Visual Regeneration (with consent check)
  const handleRegenerateSingleScene = async (sceneIndex: number) => {
    if (!resultReel) return;
    if (!paidCostApproved && (plan?.costEstimate.perSceneCostInr || 0) > 0) {
      onToast('Tick the cost approval checkbox above to regenerate a paid scene visual.', 'error');
      return;
    }
    setRegeneratingSceneIdx(sceneIndex);
    try {
      const res = await apiFetch<{ reel: ReelProject }>(`/api/reels/${resultReel.id}/scene-backdrop`, {
        method: 'POST',
        body: JSON.stringify({
          sceneIndex,
          confirmPaidImage: true,
        }),
      });
      setResultReel(res.reel);
      await onRefreshState();
      onToast(`Scene ${sceneIndex + 1} updated.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Scene regeneration failed.', 'error');
    } finally {
      setRegeneratingSceneIdx(null);
    }
  };

  const handleRefreshVideoStatus = async () => {
    if (!resultReel) return;
    setPollingVideoStatus(true);
    try {
      const res = await apiFetch<{
        reel: ReelProject;
        status: string;
        error?: string;
        actualCostInr?: number;
      }>(`/api/reels/${resultReel.id}/video-status`);
      setResultReel(res.reel);
      if (typeof (res.actualCostInr ?? res.reel.videoActualCostInr) === 'number') {
        setActualCostInr(res.actualCostInr ?? res.reel.videoActualCostInr ?? 0);
      }
      await onRefreshState();
      if (res.status === 'completed') {
        onToast('Realistic AI Video completed and saved to My Creations!');
      } else if (res.status === 'failed') {
        onToast(res.error || 'Video generation failed.', 'error');
      } else {
        onToast(`Video job status: ${res.status}`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to check video status.', 'error');
    } finally {
      setPollingVideoStatus(false);
    }
  };

  const handleRenderMp4 = async () => {
    if (!resultReel) return;
    setRenderingVideo(true);
    try {
      const res = await apiFetch<{ reel: ReelProject }>(`/api/reels/${resultReel.id}/render`, {
        method: 'POST',
      });
      setResultReel(res.reel);
      await onRefreshState();
      onToast('HD MP4 video rendered and ready!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'MP4 rendering failed.', 'error');
    } finally {
      setRenderingVideo(false);
    }
  };

  const handleSaveCurrent = async () => {
    try {
      if (resultPoster) {
        const res = await apiFetch<{ poster: PosterDesign }>('/api/posters', {
          method: 'POST',
          body: JSON.stringify(resultPoster),
        });
        setResultPoster(res.poster);
        await onRefreshState();
        onToast('Saved to My Creations.');
      } else if (resultReel) {
        const res = await apiFetch<{ reel: ReelProject }>('/api/reels', {
          method: 'POST',
          body: JSON.stringify(resultReel),
        });
        setResultReel(res.reel);
        await onRefreshState();
        onToast('Reel saved to My Creations.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  };

  const handleApproveCurrent = async () => {
    try {
      if (resultPoster) {
        const res = await apiFetch<{ poster: PosterDesign }>(`/api/posters/${resultPoster.id}/approve`, {
          method: 'POST',
        });
        setResultPoster(res.poster);
        await onRefreshState();
        onToast('Creative approved and ready to Publish!');
      } else if (resultReel) {
        const res = await apiFetch<{ reel: ReelProject }>(`/api/reels/${resultReel.id}/approve`, {
          method: 'POST',
        });
        setResultReel(res.reel);
        await onRefreshState();
        onToast('Reel approved and ready to Publish!');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    }
  };

  const handleRepurposePoster = async (target: RepurposeTargetPreset) => {
    if (!resultPoster) return;
    setRepurposingTarget(target);
    try {
      const res = await apiFetch<{ createdPosters: PosterDesign[]; visualNotice?: string }>(
        `/api/posters/${resultPoster.id}/repurpose`,
        {
          method: 'POST',
          body: JSON.stringify({ target }),
        }
      );
      await onRefreshState();
      onToast(
        res.visualNotice ||
          `Repurposed at ₹0.00 AI cost (${res.createdPosters.length} saved format${res.createdPosters.length > 1 ? 's' : ''} added to My Creations).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Repurpose failed.', 'error');
    } finally {
      setRepurposingTarget(null);
    }
  };

  // Inline Full Specialist Editors (Opened when user clicks "Edit")
  if (inlineEditor === 'poster' && resultPoster) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 studio-card px-4 py-3">
          <button
            type="button"
            onClick={() => setInlineEditor('none')}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700 hover:text-[#F97316] dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Simple View
          </button>
          <span className="text-[13px] text-slate-500 dark:text-slate-400">
            Full Poster Editor · All 12 styles, typography, layers & AI tools
          </span>
        </div>
        <PosterStudioPage
          state={state}
          activePosterId={resultPoster.id}
          onSelectPoster={(id) => {
            const found = state.posters.find((p) => p.id === id);
            if (found) setResultPoster(found);
          }}
          onRefreshState={onRefreshState}
          onNavigateApprovals={onGoToPublish}
          onNavigateIntegrations={() => onGoToSettings('integrations')}
          onToast={onToast}
        />
      </div>
    );
  }

  if (inlineEditor === 'reel' && resultReel) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 studio-card px-4 py-3">
          <button
            type="button"
            onClick={() => setInlineEditor('none')}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700 hover:text-[#F97316] dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Simple View
          </button>
          <span className="text-[13px] text-slate-500 dark:text-slate-400">
            Full Reel Director · Scene timelines, voiceover studio & FFmpeg export
          </span>
        </div>
        <ReelStudioPage state={state} onRefreshState={onRefreshState} onToast={onToast} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Hero & Single-Column Clean Input Flow */}
      <section className="studio-card p-5 sm:p-7">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            What would you like to create today?
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Describe your advertisement idea in Hindi, Hinglish, or English — AI Creative Director handles script, design style, typography, scenes, and branding automatically.
          </p>
        </div>

        <form onSubmit={handlePreparePlan} className="mt-6 space-y-6">
          {/* 1. Ad Format Cards */}
          <div data-tour-id="tour-format-grid" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FORMAT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = format === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setFormat(opt.id);
                    setPlan(null);
                  }}
                  className={`flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                    selected
                      ? 'border-[#F97316] bg-orange-50/70 dark:bg-orange-500/10'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/20'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                      selected
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{opt.label}</span>
                      <span className="font-mono text-[13px] text-slate-500 dark:text-slate-400">{opt.spec}</span>
                    </div>
                    <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 7-Step Video Workflow Progress Indicator (Visible in AI Reel / Commercial flow) */}
          {format === 'reel' && (
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 dark:border-white/10 dark:bg-[#101114]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold text-slate-600 dark:text-slate-300">
                {[
                  { n: 1, label: 'Describe', active: true },
                  { n: 2, label: 'Director Plans', active: planning || Boolean(plan) },
                  { n: 3, label: 'Review & Edit', active: Boolean(plan) },
                  { n: 4, label: 'Approve Cost', active: Boolean(plan && (paidCostApproved || plan.storyboardApproved)) },
                  { n: 5, label: 'Generate', active: executing || Boolean(resultReel) },
                  { n: 6, label: 'Process', active: Boolean(resultReel) },
                  { n: 7, label: 'Preview', active: Boolean(resultReel && (resultReel.renderStatus === 'READY' || resultReel.renderedVideoUrl)) },
                ].map((step) => (
                  <div
                    key={step.n}
                    className={`inline-flex items-center gap-1.5 ${
                      step.active ? 'text-[#F97316]' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[13px] font-bold ${
                        step.active
                          ? 'bg-[#EA580C] text-white'
                          : 'border border-slate-300 bg-white text-slate-500 dark:border-white/15 dark:bg-transparent'
                      }`}
                    >
                      {step.n}
                    </span>
                    <span>{step.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Describe Your Video (Voice + Natural Language Brief) OR Poster Idea Input */}
          {format === 'reel' ? (
            <div
              data-tour-id="tour-idea-input"
              className="space-y-4 rounded-2xl border border-orange-200 bg-orange-50/40 p-4 sm:p-5 dark:border-orange-500/25 dark:bg-orange-500/[0.04]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Describe Your Video
                  </h3>
                  <p className="text-[13px] text-slate-600 dark:text-slate-400">
                    Speak or type naturally in Hindi, Hinglish, or English — include characters, locations, emotions, music, or dialogue.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Ad Script Language"
                    value={detectedLanguage}
                    onChange={(e) => setDetectedLanguage(e.target.value as LanguageOption)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-[13px] font-semibold text-slate-800 dark:border-white/15 dark:bg-[#15171C] dark:text-white"
                  >
                    <option value="Hindi">Language: Hindi</option>
                    <option value="Hinglish">Language: Hinglish</option>
                    <option value="English">Language: English</option>
                  </select>
                  <button
                    type="button"
                    disabled={savingBrief || !campaignIdea.trim()}
                    onClick={() => void handleSaveVideoBrief()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:border-[#F97316] disabled:opacity-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200"
                  >
                    <Save className="h-3.5 w-3.5 text-[#F97316]" />
                    {savingBrief ? 'Saving...' : 'Save Brief'}
                  </button>
                </div>
              </div>

              <textarea
                id="campaign-idea-input"
                rows={4}
                value={campaignIdea}
                onChange={(e) => {
                  const v = e.target.value;
                  setCampaignIdea(v);
                  if (/[\u0900-\u097F]/.test(v)) {
                    setDetectedLanguage('Hindi');
                  } else if (/\bhindi\b/i.test(v)) {
                    setDetectedLanguage('Hindi');
                  } else if (/\bhinglish\b/i.test(v)) {
                    setDetectedLanguage('Hinglish');
                  }
                }}
                placeholder='Example: "I want a realistic 20-second advertisement for Balaji Provision Store. A woman is cooking in an Indian kitchen. She realizes groceries are finished, orders using our app, receives delivery, and speaks a short Hindi dialogue at the end. Make it cinematic and professional."'
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white"
              />

              <div className="flex flex-wrap items-start justify-between gap-3">
                <VoiceRecorderInput
                  language={detectedLanguage}
                  onLanguageDetected={(lang) => setDetectedLanguage(lang)}
                  onTranscriptReady={(transcript, lang) => {
                    setCampaignIdea((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
                    if (lang) setDetectedLanguage(lang);
                  }}
                  onConfirmTranscript={(confirmedText, lang) => {
                    const nextIdea = campaignIdea.trim()
                      ? `${campaignIdea.trim()} ${confirmedText}`
                      : confirmedText;
                    setCampaignIdea(nextIdea);
                    const nextLang = lang || detectedLanguage;
                    if (lang) setDetectedLanguage(lang);
                    void handlePreparePlan(undefined, undefined, nextIdea, nextLang);
                  }}
                  confirmButtonLabel="Confirm & Send to AI Director"
                  onToast={onToast}
                  label="Tap to Record"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5 text-[#F97316]" />
                    Ref Image ({referenceImages.length})
                    <input type="file" accept="image/*" onChange={handleUploadReference} className="hidden" />
                  </label>
                  <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200">
                    <Film className="h-3.5 w-3.5 text-slate-500" />
                    {referenceVideoName ? 'Ref Video Attached' : 'Ref Video'}
                    <input type="file" accept="video/*" onChange={handleUploadReferenceVideo} className="hidden" />
                  </label>
                </div>
              </div>

              {(referenceImages.length > 0 || referenceVideoName) && (
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600 dark:text-slate-300">
                  {referenceImages.map((img, i) => (
                    <div key={i} className="relative flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1 pr-2 dark:border-white/10 dark:bg-[#15171C]">
                      <img src={img} alt="Reference" className="h-7 w-7 rounded object-cover" />
                      <span>Ref Photo {i + 1}</span>
                      <button
                        type="button"
                        onClick={() => setReferenceImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {referenceVideoName && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 dark:border-white/10 dark:bg-[#15171C]">
                      <Film className="h-3.5 w-3.5 text-[#F97316]" />
                      <span>{referenceVideoName}</span>
                      <button
                        type="button"
                        onClick={() => setReferenceVideoName(null)}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {(state.savedVideoBriefs?.length || 0) > 0 && (
                <div className="space-y-1.5 border-t border-orange-200/70 pt-3 dark:border-white/10">
                  <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">
                    Saved Video Descriptions ({state.savedVideoBriefs?.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {state.savedVideoBriefs?.slice(0, 5).map((br) => (
                      <div
                        key={br.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[13px] dark:border-white/15 dark:bg-[#15171C]"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadSavedBrief(br)}
                          className="font-semibold text-slate-700 hover:text-[#F97316] dark:text-slate-200"
                        >
                          {br.title} · {br.language} · {br.durationSec}s
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteVideoBrief(br.id)}
                          className="text-slate-400 hover:text-rose-500"
                          title="Delete saved brief"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div data-tour-id="tour-idea-input" className="space-y-2">
              <label
                htmlFor="campaign-idea-input"
                className="block text-sm font-semibold text-slate-900 dark:text-white"
              >
                Campaign idea
              </label>
              <textarea
                id="campaign-idea-input"
                rows={3}
                value={campaignIdea}
                onChange={(e) => setCampaignIdea(e.target.value)}
                placeholder="Example: Highlight fresh atta, basmati rice, and doorstep home delivery for local families..."
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white dark:focus:bg-[#101114]"
              />
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[13px] text-slate-500">
                <span>Try:</span>
                {QUICK_IDEAS.map((idea, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCampaignIdea(idea);
                      if (idea.includes('20-second')) {
                        setFormat('reel');
                        setDurationSec(20);
                      }
                    }}
                    className="text-left text-[13px] text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-[#F97316] dark:text-slate-400 dark:hover:text-orange-400"
                  >
                    “{idea.slice(0, 48)}…”
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 3. Video Duration (Only visible for Reel / Video) + Quality Mode */}
          <div className="grid gap-5 md:grid-cols-12">
            {format === 'reel' && (
              <div className="space-y-2 md:col-span-4">
                <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                  Video duration
                </label>
                {tier === 'realistic' &&
                (() => {
                  const selModel = videoModels.find((vm) => vm.id === selectedVideoModelId);
                  if (selModel && selModel.supportedDurations.length > 0) {
                    const durs = selModel.supportedDurations;
                    if (durs.length <= 6) {
                      return (
                        <div className="grid grid-cols-3 gap-2">
                          {durs.map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => {
                                setDurationSec(sec);
                                setPlan(null);
                              }}
                              className={`h-11 rounded-xl border font-mono text-sm font-semibold transition-colors ${
                                durationSec === sec
                                  ? 'border-[#F97316] bg-orange-50 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-400'
                                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300'
                              }`}
                            >
                              {sec}s
                            </button>
                          ))}
                        </div>
                      );
                    }
                    return (
                      <select
                        value={durationSec}
                        onChange={(e) => {
                          setDurationSec(Number(e.target.value));
                          setPlan(null);
                        }}
                        className="h-11 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 font-mono text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-[#101114] dark:text-white"
                      >
                        {!durs.includes(durationSec) && (
                          <option value={durationSec}>{durationSec}s (Unsupported by model)</option>
                        )}
                        {durs.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec} seconds
                          </option>
                        ))}
                      </select>
                    );
                  }
                  return null;
                })()}
                {(tier !== 'realistic' ||
                  !videoModels.find((vm) => vm.id === selectedVideoModelId)?.supportedDurations.length) && (
                  <div className="grid grid-cols-3 gap-2">
                    {[15, 20, 24].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setDurationSec(sec);
                          setPlan(null);
                        }}
                        className={`h-11 rounded-xl border font-mono text-sm font-semibold transition-colors ${
                          durationSec === sec
                            ? 'border-[#F97316] bg-orange-50 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-400'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className={`space-y-2 ${format === 'reel' ? 'md:col-span-8' : 'md:col-span-12'}`}>
              <label className="block text-sm font-semibold text-slate-900 dark:text-white">
                Quality & budget mode
              </label>
              <div data-tour-id="tour-quality-modes" className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {QUALITY_MODES.map((m) => {
                  const active = tier === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setTier(m.id);
                        setPlan(null);
                        if (m.id === 'realistic' && format === 'reel') {
                          const curModel = videoModels.find((vm) => vm.id === selectedVideoModelId);
                          if (curModel && curModel.compatibleForTextToVideo) {
                            applyModelDefaults(curModel, false);
                          }
                        }
                      }}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#F97316] bg-orange-50/70 dark:bg-orange-500/10'
                          : 'border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{m.label}</span>
                        {m.badge && (
                          <span className="text-[13px] font-semibold text-[#F97316]">{m.badge}</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{m.summary}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <ModelPick className="w-full" label="AI that writes the words" step="script" task="poster" onToast={onToast} />
            {tier !== 'economy' && !(format === 'reel' && tier === 'realistic') && (
              <ModelPick className="w-full" label="AI that makes the picture" step="image" task="poster-picture" auto="Chosen by the quality mode" onToast={onToast} />
            )}
          </div>

          {/* 3B. Realistic AI Video Model & Capabilities Selector (OpenRouter /videos/models) */}
          {format === 'reel' && tier === 'realistic' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#101114]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[13px] font-bold tracking-wide text-slate-900 uppercase dark:text-white">
                    Realistic AI Video Model (OpenRouter Live Catalog)
                  </p>
                  <p className="text-[13px] text-slate-500 dark:text-slate-400">
                    Fetched from <code className="font-mono">/api/v1/videos/models</code> · No paid video call is made until you explicitly confirm.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingVideoModels}
                  onClick={() => void loadVideoModels(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingVideoModels ? 'animate-spin' : ''}`} />
                  {loadingVideoModels ? 'Syncing...' : 'Refresh Video Models'}
                </button>
              </div>

              {videoCatalogError && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                  {videoCatalogError}
                </div>
              )}

              {(() => {
                const inrRate = Number(state.brandSettings.usdToInrRate) || 85;
                const compatibleList = videoModels.filter((vm) => vm.compatibleForTextToVideo);
                const incompatibleList = videoModels.filter((vm) => !vm.compatibleForTextToVideo);
                const currentVm = videoModels.find((vm) => vm.id === selectedVideoModelId);

                return (
                  <div className="space-y-3">
                    <div className="grid gap-3 md:grid-cols-12">
                      <div className="space-y-1 md:col-span-6">
                        <label className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
                          Video Model
                        </label>
                        <select
                          value={selectedVideoModelId}
                          onChange={(e) => {
                            const found = videoModels.find((vm) => vm.id === e.target.value);
                            if (found) {
                              applyModelDefaults(found, true);
                            } else {
                              setSelectedVideoModelId(e.target.value);
                            }
                            setPlan(null);
                          }}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-900 dark:border-white/15 dark:bg-[#15171C] dark:text-white"
                        >
                          {videoModels.length === 0 && (
                            <option value={selectedVideoModelId}>{selectedVideoModelId}</option>
                          )}
                          {compatibleList.length > 0 && (
                            <optgroup label={`Compatible Text-to-Video (${compatibleList.length})`}>
                              {compatibleList.map((vm) => (
                                <option key={vm.id} value={vm.id}>
                                  {vm.name} ·{' '}
                                  {vm.minCostPerSecUsd !== null
                                    ? `₹${(vm.minCostPerSecUsd * inrRate).toFixed(2)}/s`
                                    : 'Pricing Not available'}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {incompatibleList.length > 0 && (
                            <optgroup label={`Not Compatible for Standalone Text-to-Video (${incompatibleList.length})`}>
                              {incompatibleList.map((vm) => (
                                <option key={vm.id} value={vm.id}>
                                  {vm.name} (Incompatible)
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
                          Resolution
                        </label>
                        <select
                          value={videoResolution}
                          onChange={(e) => {
                            setVideoResolution(e.target.value);
                            setPlan(null);
                          }}
                          disabled={!currentVm || currentVm.supportedResolutions.length === 0}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[13px] font-semibold text-slate-900 disabled:opacity-50 dark:border-white/15 dark:bg-[#15171C] dark:text-white"
                        >
                          {currentVm && currentVm.supportedResolutions.length > 0 ? (
                            currentVm.supportedResolutions.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))
                          ) : (
                            <option value={videoResolution}>{videoResolution}</option>
                          )}
                        </select>
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
                          Aspect Ratio
                        </label>
                        <select
                          value={videoAspectRatio}
                          onChange={(e) => {
                            setVideoAspectRatio(e.target.value);
                            setPlan(null);
                          }}
                          disabled={!currentVm || currentVm.supportedAspectRatios.length === 0}
                          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[13px] font-semibold text-slate-900 disabled:opacity-50 dark:border-white/15 dark:bg-[#15171C] dark:text-white"
                        >
                          {currentVm && currentVm.supportedAspectRatios.length > 0 ? (
                            currentVm.supportedAspectRatios.map((ar) => (
                              <option key={ar} value={ar}>
                                {ar}
                              </option>
                            ))
                          ) : (
                            <option value={videoAspectRatio}>{videoAspectRatio}</option>
                          )}
                        </select>
                      </div>

                      <div className="space-y-1 md:col-span-2">
                        <label className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
                          Native Audio
                        </label>
                        <button
                          type="button"
                          disabled={currentVm?.generateAudio === false}
                          onClick={() => {
                            setVideoGenerateAudio((prev) => !prev);
                            setPlan(null);
                          }}
                          className={`h-10 w-full rounded-xl border px-3 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            videoGenerateAudio
                              ? 'border-[#F97316] bg-orange-50 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-300'
                              : 'border-slate-200 bg-white text-slate-600 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-300'
                          }`}
                        >
                          {currentVm?.generateAudio === false
                            ? 'Unsupported'
                            : videoGenerateAudio
                              ? 'Audio On'
                              : 'Silent'}
                        </button>
                      </div>
                    </div>

                    {currentVm && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-slate-600 dark:text-slate-400">
                        <span>
                          Durations:{' '}
                          <strong className="font-mono text-slate-800 dark:text-slate-200">
                            {currentVm.supportedDurations.length > 0
                              ? `${currentVm.supportedDurations[0]}s–${currentVm.supportedDurations[currentVm.supportedDurations.length - 1]}s`
                              : 'Not available'}
                          </strong>{' '}
                          · Frame images:{' '}
                          <strong>
                            {currentVm.supportedFrameImages.length > 0
                              ? currentVm.supportedFrameImages.join(', ')
                              : 'Text-to-video only'}
                          </strong>
                        </span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          Rate: {currentVm.minCostPerSecUsd !== null ? currentVm.pricingNote : 'Not available'}
                        </span>
                      </div>
                    )}

                    {currentVm && !currentVm.compatibleForTextToVideo && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[13px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                        <strong>Model Cannot Be Used:</strong> {currentVm.compatibilityReason}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* 4. Optional Design Style & Product/Reference Images (Collapsed by default for Scalio simplicity) */}
          <div className="border-t border-slate-200 pt-4 dark:border-white/10">
            <button
              type="button"
              onClick={() => setShowOptionalSection(!showOptionalSection)}
              className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              {showOptionalSection ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              Optional: Design style ({styleId === 'auto' ? 'Auto Style' : ART_STYLE_LIST.find((s) => s.id === styleId)?.name}) & product images ({selectedProductIds.length + referenceImages.length} attached)
            </button>

            {showOptionalSection && (
              <div className="mt-4 grid gap-5 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                    Design style (Auto recommended by default)
                  </label>
                  <select
                    value={styleId}
                    onChange={(e) => setStyleId(e.target.value as CreativeArtStyleId)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  >
                    <option value="auto">Auto Style (Let AI Creative Director pick best fit)</option>
                    {ART_STYLE_LIST.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                    Product or reference images (Optional)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProductDrawer(true)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
                    >
                      <Package className="h-4 w-4 text-[#F97316]" />
                      Select Catalog Products ({selectedProductIds.length})
                    </button>
                    <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5">
                      <Upload className="h-4 w-4 text-slate-500" />
                      Upload Photo ({referenceImages.length})
                      <input type="file" accept="image/*" onChange={handleUploadReference} className="hidden" />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 5. Primary CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <p className="text-[13px] text-slate-500 dark:text-slate-400">
              Preview concept, script & estimated cost before any paid generation starts.
            </p>
            <button
              type="submit"
              data-tour-id="tour-generate-btn"
              disabled={planning}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#C2410C] disabled:opacity-60"
            >
              {planning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {planning ? 'Planning Creative Direction...' : 'Generate Advertisement'}
            </button>
          </div>
        </form>
      </section>

      {/* AI Creative Director Plan + Strict Cost Approval Panel */}
      {plan && (
        <section
          data-tour-id="tour-cost-panel"
          className="space-y-5 studio-card p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/10">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[#F97316]">
                <Sparkles className="h-4 w-4" />
                <span>
                  {plan.format === 'reel'
                    ? "Your AI Director's Video Plan"
                    : 'AI Creative Director Plan Ready'}
                </span>
                {plan.storyboardApproved && (
                  <span className="font-mono text-[13px] font-bold text-emerald-600 dark:text-emerald-400">
                    · Approved by Owner
                  </span>
                )}
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {plan.campaignName || plan.headline}
              </h3>
              <p className="text-[13px] text-slate-500 dark:text-slate-400">
                Style: {plan.selectedStyleName} · Typography: {plan.typographyRecommendation.headlineFont} · Language: {plan.language}
                {plan.format === 'reel'
                  ? ` · Est. Duration: ${plan.durationSec}s · Planned Calls: ${plan.plannedGenerationCount ?? 1}`
                  : ` · Audience: ${plan.targetAudience}`}
              </p>
            </div>

            <div className="text-right">
              <p className="text-[13px] text-slate-500 dark:text-slate-400">Estimated generation cost</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {plan.costEstimate.pricingAvailable === false || plan.modelSelection.realisticBlockedReason
                  ? 'Not available'
                  : `₹${plan.costEstimate.fullAdCostInr.toFixed(2)}`}
              </p>
              {plan.costEstimate.pricingAvailable !== false &&
                !plan.modelSelection.realisticBlockedReason &&
                typeof plan.costEstimate.estimatedCostUsd === 'number' && (
                  <p className="font-mono text-[13px] text-slate-500 tabular-nums dark:text-slate-400">
                    ~${plan.costEstimate.estimatedCostUsd.toFixed(4)} USD
                  </p>
                )}
              <p className="font-mono text-[13px] text-slate-500 tabular-nums dark:text-slate-400">
                Monthly budget left: ₹{plan.costEstimate.remainingBudgetInr.toFixed(2)} / ₹{plan.costEstimate.monthlyBudgetInr}
              </p>
            </div>
          </div>

          {/* Clarification Questions (Only when brief is too brief/ambiguous) */}
          {plan.clarificationQuestions && plan.clarificationQuestions.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-[13px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="font-bold">Director Quick Clarifications (Optional — answer via Talk to Director):</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {plan.clarificationQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Audio & Lip-Sync Limitation Disclosure (Honest disclosure before paid spend) */}
          {plan.audioLipSyncNote && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-[13px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{plan.audioLipSyncNote}</span>
            </div>
          )}

          {/* Human Creative Brief + Cost & Engine Transparency */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">
                {plan.format === 'reel' ? 'Story Summary & Creative Direction' : 'Creative Concept & Copy'}
              </p>
              {plan.format !== 'reel' && plan.headline && (
                <div className="rounded-xl bg-orange-50 p-3.5 dark:bg-orange-500/10">
                  <p className="font-display text-lg font-bold text-slate-900 dark:text-white">{plan.headline}</p>
                  {plan.bodyCopy && <p className="text-sm text-slate-700 dark:text-slate-200">{plan.bodyCopy}</p>}
                </div>
              )}
              {plan.coreMessage && (
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {plan.coreMessage}
                </p>
              )}
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {plan.creativeConcept}
              </p>
              {plan.storyline && (
                <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">Story Summary: </strong>
                  {plan.storyline}
                </p>
              )}
              {plan.characters && plan.characters.length > 0 && (
                <p className="text-[13px] text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-200">Characters: </strong>
                  {plan.characters.join(' · ')}
                </p>
              )}
              {plan.locations && plan.locations.length > 0 && (
                <p className="text-[13px] text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-200">Locations: </strong>
                  {plan.locations.join(' · ')}
                </p>
              )}
              {plan.musicDirection && (
                <p className="text-[13px] text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-200">Music & Audio: </strong>
                  {plan.musicDirection}
                </p>
              )}
              {plan.voiceoverScript && (
                <div className="rounded-xl bg-[#F8FAFC] p-3.5 text-[13px] text-slate-700 dark:bg-[#101114] dark:text-slate-300">
                  <strong className="block pb-1 text-slate-900 dark:text-white">
                    Full Script & Dialogues ({plan.language})
                  </strong>
                  {plan.voiceoverScript}
                </div>
              )}
            </div>

            <div className="space-y-2.5 lg:col-span-5">
              <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">
                Selected Models & Cost Transparency
              </p>
              <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-[13px] dark:border-white/10 dark:bg-[#101114]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Quality Mode</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {plan.modelSelection.tierLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">Text Planning Model</span>
                  <span className="truncate font-mono text-[13px] font-semibold text-slate-900 dark:text-white">
                    {plan.modelSelection.textModel}{' '}
                    {plan.modelSelection.textModelFree ? '(Free)' : ''}
                  </span>
                </div>
                {plan.format === 'reel' && plan.tier === 'realistic' ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Video Model</span>
                      <span className="truncate font-mono text-[13px] font-semibold text-slate-900 dark:text-white">
                        {plan.modelSelection.videoModel || 'Not Configured'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Video Specs</span>
                      <span className="font-mono text-[13px] font-semibold text-slate-900 dark:text-white">
                        {plan.durationSec}s · {plan.modelSelection.videoResolution || '720p'} ·{' '}
                        {plan.modelSelection.videoAspectRatio || '9:16'}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">Visual Model</span>
                    <span className="truncate font-mono text-[13px] font-semibold text-slate-900 dark:text-white">
                      {!plan.modelSelection.imageModel || plan.modelSelection.imageModel === 'none'
                        ? 'Not Configured'
                        : plan.modelSelection.imageModel === 'template-free'
                          ? 'Reusable Assets (₹0)'
                          : plan.modelSelection.imageModel}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Rendering / Hosting</span>
                  <span className="font-mono font-semibold text-emerald-600">
                    ₹{(plan.costEstimate.renderingHostingCostInr ?? 0).toFixed(2)}
                  </span>
                </div>
                {plan.costEstimate.testSceneCostInr > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Estimated One Test Scene</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      ₹{plan.costEstimate.testSceneCostInr.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Estimated Full AI Ad</span>
                  <span className="font-mono font-semibold tabular-nums text-[#F97316]">
                    {plan.costEstimate.pricingAvailable === false || plan.modelSelection.realisticBlockedReason
                      ? 'Cost Unavailable'
                      : `₹${plan.costEstimate.fullAdCostInr.toFixed(2)}`}
                  </span>
                </div>
                <p className="border-t border-slate-200 pt-2 text-[13px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
                  {plan.costEstimate.pricingNote}
                </p>
                {plan.format === 'reel' && (
                  <p
                    className={`text-[13px] leading-relaxed ${
                      plan.modelSelection.realisticBlockedReason
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {plan.modelSelection.videoSupportNote}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 5 Interactive Video Director Actions Bar (Approve | Edit | Change Budget | Change Style) */}
          {plan.format === 'reel' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/10 dark:bg-[#101114]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleSaveLocalPlanPatch(
                      { storyboardApproved: !plan.storyboardApproved },
                      plan.storyboardApproved ? 'Storyboard unlocked for edits.' : 'Storyboard approved!'
                    )
                  }
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-bold transition-colors ${
                    plan.storyboardApproved
                      ? 'bg-emerald-600 text-white'
                      : 'border border-emerald-400 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-[#15171C] dark:text-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {plan.storyboardApproved ? 'Storyboard Approved' : 'Approve Storyboard'}
                </button>

                <button
                  type="button"
                  onClick={() => setEditingStoryboard((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold ${
                    editingStoryboard
                      ? 'border-[#F97316] bg-orange-50 text-[#EA580C] dark:bg-orange-500/15'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200'
                  }`}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {editingStoryboard ? 'Done Editing' : 'Edit Storyboard'}
                </button>

                <button
                  type="button"
                  onClick={() => onGoToSettings('budget')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-200"
                >
                  Change Budget
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-semibold text-slate-500">Change Video Style:</span>
                <select
                  aria-label="Change Video Style"
                  value={plan.selectedStyleId}
                  onChange={(e) => {
                    const nextStyle = e.target.value as CreativeArtStyleId;
                    setStyleId(nextStyle);
                    void handleSaveLocalPlanPatch(
                      { selectedStyleId: nextStyle },
                      `Switched style to ${ART_STYLE_LIST.find((s) => s.id === nextStyle)?.name || nextStyle} (₹0)`
                    );
                  }}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-semibold text-slate-800 dark:border-white/15 dark:bg-[#15171C] dark:text-white"
                >
                  {ART_STYLE_LIST.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Scene-by-Scene Rich Storyboard Cards (With Inline Zero-Cost Editor & Detailed Director Prompts) */}
          {plan.scenes && plan.scenes.length > 0 && (
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">
                  Scene-by-Scene Storyboard ({plan.scenes.length} Scenes · {plan.durationSec}s)
                </p>
                <span className="text-[13px] text-slate-500">{plan.audioDirection}</span>
              </div>

              <div className="space-y-2.5">
                {plan.scenes.map((sc, idx) => {
                  const expanded = expandedSceneIdx === idx || editingStoryboard;
                  return (
                    <div
                      key={sc.sceneNumber}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-[13px] dark:border-white/10 dark:bg-[#101114]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[13px] font-bold text-[#F97316]">
                            SCENE {sc.sceneNumber} · {sc.durationSec}s
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-white">{sc.title}</span>
                          {sc.emotionalTone && (
                            <span className="text-[13px] text-slate-500 dark:text-slate-400">
                              · {sc.emotionalTone}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedSceneIdx(expandedSceneIdx === idx ? null : idx)}
                          className="inline-flex items-center gap-1 text-[13px] font-semibold text-slate-600 hover:text-[#F97316] dark:text-slate-300"
                        >
                          {expanded ? 'Hide Prompt Details' : 'Inspect Prompt & Shot'}
                          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      </div>

                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-white">Visual: </strong>
                          {sc.visualDescription || sc.shotDescription}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-white">Dialogue / Audio: </strong>
                          “{sc.dialogueLine}”
                        </p>
                      </div>

                      {expanded && (
                        <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
                          {editingStoryboard ? (
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              <div>
                                <label className="block text-[13px] font-semibold text-slate-500">
                                  Scene {sc.sceneNumber} Title
                                </label>
                                <input
                                  type="text"
                                  defaultValue={sc.title}
                                  onBlur={(e) =>
                                    void handleSaveLocalPlanPatch(
                                      { sceneUpdates: [{ sceneIndex: idx, title: e.target.value }] },
                                      `Updated Scene ${sc.sceneNumber} title (₹0)`
                                    )
                                  }
                                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] dark:border-white/15 dark:bg-[#15171C]"
                                />
                              </div>
                              <div>
                                <label className="block text-[13px] font-semibold text-slate-500">
                                  Emotional Tone
                                </label>
                                <input
                                  type="text"
                                  defaultValue={sc.emotionalTone || ''}
                                  onBlur={(e) =>
                                    void handleSaveLocalPlanPatch(
                                      { sceneUpdates: [{ sceneIndex: idx, emotionalTone: e.target.value }] },
                                      `Updated Scene ${sc.sceneNumber} tone (₹0)`
                                    )
                                  }
                                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] dark:border-white/15 dark:bg-[#15171C]"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[13px] font-semibold text-slate-500">
                                  Dialogue / Voiceover Line ({plan.language})
                                </label>
                                <input
                                  type="text"
                                  defaultValue={sc.dialogueLine}
                                  onBlur={(e) =>
                                    void handleSaveLocalPlanPatch(
                                      { sceneUpdates: [{ sceneIndex: idx, dialogueLine: e.target.value }] },
                                      `Updated Scene ${sc.sceneNumber} dialogue (₹0)`
                                    )
                                  }
                                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] dark:border-white/15 dark:bg-[#15171C]"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[13px] font-semibold text-slate-500">
                                  Visual / AI Video Prompt
                                </label>
                                <textarea
                                  rows={2}
                                  defaultValue={sc.videoPrompt || sc.visualPrompt}
                                  onBlur={(e) =>
                                    void handleSaveLocalPlanPatch(
                                      { sceneUpdates: [{ sceneIndex: idx, videoPrompt: e.target.value }] },
                                      `Updated Scene ${sc.sceneNumber} video prompt (₹0)`
                                    )
                                  }
                                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] dark:border-white/15 dark:bg-[#15171C]"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="grid gap-1.5 text-[13px] text-slate-600 sm:grid-cols-2 dark:text-slate-400">
                              {sc.sceneObjective && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Objective:</strong> {sc.sceneObjective}</p>
                              )}
                              {sc.characterContinuity && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Character Continuity:</strong> {sc.characterContinuity}</p>
                              )}
                              {sc.environment && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Environment:</strong> {sc.environment}</p>
                              )}
                              {sc.physicalActions && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Action:</strong> {sc.physicalActions}</p>
                              )}
                              <p><strong className="text-slate-800 dark:text-slate-200">Camera & Movement:</strong> {sc.cameraAngle}{sc.cameraMovement ? ` · ${sc.cameraMovement}` : ''}</p>
                              {sc.lightingAndColor && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Lighting:</strong> {sc.lightingAndColor}</p>
                              )}
                              {sc.audioRequirements && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Audio Cue:</strong> {sc.audioRequirements}</p>
                              )}
                              {sc.negativeConstraints && (
                                <p><strong className="text-slate-800 dark:text-slate-200">Avoid:</strong> {sc.negativeConstraints}</p>
                              )}
                              <p className="font-mono text-[13px] text-slate-500 sm:col-span-2">
                                <strong className="text-slate-700 dark:text-slate-300">Model Prompt:</strong> {sc.videoPrompt || sc.visualPrompt}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Talk to Director (Voice & Text Follow-Up Revisions at ₹0 Credits) */}
          {plan.format === 'reel' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#101114]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-bold tracking-wide text-slate-800 uppercase dark:text-white">
                  Talk to Director (Revisions & Feedback · ₹0 AI Credits)
                </p>
                <span className="text-[13px] text-slate-500">
                  Example: “Make scene three more emotional and change the woman&apos;s dialogue”
                </span>
              </div>

              {plan.directorHistory && plan.directorHistory.length > 0 && (
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-[13px] dark:border-white/10 dark:bg-[#15171C]">
                  {plan.directorHistory.slice(-6).map((msg) => (
                    <div key={msg.id} className="flex gap-2">
                      <span
                        className={`shrink-0 font-bold ${
                          msg.role === 'owner' ? 'text-slate-800 dark:text-slate-200' : 'text-[#F97316]'
                        }`}
                      >
                        {msg.role === 'owner' ? 'You:' : 'Director:'}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">{msg.text}</span>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={(e) => void handleTalkToDirector(e)} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={directorInput}
                    onChange={(e) => setDirectorInput(e.target.value)}
                    placeholder="Tell AI Director what to refine (e.g. Scene 3 shirt color, Scene 4 Hindi dialogue, lighting)..."
                    className="h-10 min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-900 focus:border-[#F97316] focus:outline-none dark:border-white/15 dark:bg-[#15171C] dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={talkingToDirector || !directorInput.trim()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-[13px] font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
                  >
                    {talkingToDirector ? 'Updating...' : 'Apply Direction'}
                  </button>
                </div>
                <VoiceRecorderInput
                  compact
                  language={plan.language}
                  disabled={talkingToDirector}
                  onTranscriptReady={(t) =>
                    setDirectorInput((prev) => (prev.trim() ? `${prev.trim()} ${t}` : t))
                  }
                  onConfirmTranscript={(confirmedInstruction) => {
                    const combined = directorInput.trim()
                      ? `${directorInput.trim()} ${confirmedInstruction}`
                      : confirmedInstruction;
                    setDirectorInput('');
                    void handleTalkToDirector(undefined, combined);
                  }}
                  confirmButtonLabel="Confirm & Apply to Storyboard"
                  onToast={onToast}
                  label="Tap to Record Direction"
                />
              </form>
            </div>
          )}

          {/* Collapsible Separated Model-Specific Video Payload */}
          {plan.modelSpecificVideoPayload && (
            <div className="border-t border-slate-200 pt-3 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowTechnicalPayload((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showTechnicalPayload ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {showTechnicalPayload ? 'Hide Technical Model API Payload' : 'Inspect Technical Model API Payload'}
              </button>
              {showTechnicalPayload && (
                <pre className="mt-2 max-h-48 overflow-auto rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 font-mono text-[13px] text-slate-700 dark:border-white/10 dark:bg-[#101114] dark:text-slate-300">
                  {JSON.stringify(plan.modelSpecificVideoPayload, null, 2)}
                </pre>
              )}
            </div>
          )}

          {/* Mandatory Explicit Cost Consent + Realistic Capability / Budget Guard + Action Buttons */}
          <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-white/10">
            {(plan.modelSelection.realisticBlockedReason ||
              plan.costEstimate.pricingAvailable === false ||
              (plan.preflightReport && !plan.preflightReport.passed)) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-[13px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                <div className="max-w-2xl space-y-1">
                  <p className="font-bold">
                    {plan.modelSelection.realisticBlockedReason
                      ? 'Realistic AI Video Configuration Blocked'
                      : 'Pre-Generation Quality / Budget Guard'}
                  </p>
                  <p>
                    {plan.modelSelection.realisticBlockedReason ||
                      plan.costEstimate.costUnavailableReason ||
                      plan.preflightReport?.blockingReasons.join(' ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {plan.preflightReport?.blockingReasons.some((r) => /per-ad|budget|cap/i.test(r)) && (
                    <button
                      type="button"
                      onClick={() => onGoToSettings('budget')}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-4 text-[13px] font-bold text-amber-900 hover:bg-amber-100"
                    >
                      Adjust Budget Cap
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePreparePlan(undefined, 'balanced')}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#EA580C] px-4 text-[13px] font-bold text-white hover:bg-[#C2410C]"
                  >
                    Switch to Balanced Motion Video
                  </button>
                </div>
              </div>
            )}

            {plan.costEstimate.requiresExplicitConsent &&
              !plan.modelSelection.realisticBlockedReason &&
              plan.costEstimate.pricingAvailable !== false &&
              (plan.preflightReport?.passed ?? true) && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-orange-200 bg-orange-50/70 p-3.5 text-[13px] text-slate-800 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={paidCostApproved}
                    onChange={(e) => setPaidCostApproved(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#F97316]"
                  />
                  <span>
                    <strong>Approve Paid AI Generation:</strong>{' '}
                    {plan.format === 'reel' && plan.tier === 'realistic' ? (
                      <>
                        Model <span className="font-mono font-semibold">{plan.modelSelection.videoModel}</span> ·{' '}
                        <span className="font-mono font-semibold">
                          {plan.durationSec}s · {plan.modelSelection.videoResolution || '720p'} ·{' '}
                          {plan.modelSelection.videoAspectRatio || '9:16'} ·{' '}
                          {plan.modelSelection.videoAudioEnabled ? 'Audio On' : 'Visual Only'}
                        </span>{' '}
                        ·{' '}
                      </>
                    ) : null}
                    Estimated spend{' '}
                    <strong className="font-mono">₹{plan.costEstimate.fullAdCostInr.toFixed(2)}</strong>
                    {typeof plan.costEstimate.estimatedCostUsd === 'number' && (
                      <span className="font-mono"> (${plan.costEstimate.estimatedCostUsd.toFixed(4)})</span>
                    )}
                    {plan.costEstimate.pricingReliability !== 'verified' &&
                      ' (estimate; final confirmed charge comes from provider usage)'}
                    . Automatic retries and duplicate submissions are disabled — no paid call runs until you check this box and click generate.
                  </span>
                </label>
              )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              {!(plan.format === 'reel' && plan.tier === 'realistic') && !plan.modelSelection.realisticBlockedReason && (
                <button
                  type="button"
                  disabled={executing}
                  onClick={() => handleExecute('free-branded')}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  Create Instant Branded {plan.format === 'reel' ? 'Video' : 'Layout'} (₹0)
                </button>
              )}

              {plan.costEstimate.testSceneCostInr > 0 && !plan.modelSelection.realisticBlockedReason && (
                <button
                  type="button"
                  disabled={executing || !paidCostApproved}
                  onClick={() => handleExecute('test-scene')}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 text-[13px] font-bold text-[#EA580C] hover:bg-orange-100 disabled:opacity-50 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-300"
                >
                  <Play className="h-3.5 w-3.5" />
                  Generate One Test Scene (₹{plan.costEstimate.testSceneCostInr.toFixed(2)})
                </button>
              )}

              {!plan.modelSelection.realisticBlockedReason &&
                plan.costEstimate.pricingAvailable !== false &&
                (plan.preflightReport?.passed ?? true) && (
                  <button
                    type="button"
                    disabled={
                      executing ||
                      (plan.costEstimate.requiresExplicitConsent && !paidCostApproved) ||
                      (plan.tier !== 'realistic' && plan.modelSelection.imageProvider === 'none' && plan.tier !== 'economy')
                    }
                    onClick={() => handleExecute('full')}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#EA580C] px-5 text-[13px] font-bold text-white shadow-sm hover:bg-[#C2410C] disabled:opacity-50"
                  >
                    {executing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {executing
                      ? plan.tier === 'realistic'
                        ? 'Submitting OpenRouter Video Job...'
                        : 'Generating Advertisement...'
                      : plan.tier === 'realistic'
                        ? `Generate Realistic AI Video (₹${plan.costEstimate.fullAdCostInr.toFixed(2)})`
                        : `Generate Full Advertisement (₹${plan.costEstimate.fullAdCostInr.toFixed(2)})`}
                  </button>
                )}
            </div>
          </div>
        </section>
      )}

      {/* Finished Preview & Immediate Action Bar */}
      {(resultPoster || resultReel) && (
        <section
          data-tour-id="tour-result-actions"
          className="space-y-5 studio-card p-5 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {resultPoster ? resultPoster.title : resultReel?.title}
              </h3>
              <p className="text-[13px] text-slate-500 dark:text-slate-400">
                Actual generation spend: <strong className="font-mono">₹{actualCostInr.toFixed(2)}</strong> ·{' '}
                {resultPoster ? `Format ${resultPoster.size} · Status ${resultPoster.approvalStatus || 'PENDING'}` : `9:16 Commercial · ${resultReel?.scenes.length} Scenes`}
              </p>
            </div>

            {/* Required Bar: Preview | Edit | Regenerate | Save | Approve */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setInlineEditor(resultPoster ? 'poster' : 'reel')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => handlePreparePlan()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </button>
              <button
                type="button"
                onClick={handleSaveCurrent}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={handleApproveCurrent}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#EA580C] px-3.5 text-[13px] font-bold text-white hover:bg-[#C2410C]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                onClick={onGoToPublish}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 text-[13px] font-semibold text-[#EA580C] hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300"
              >
                <Send className="h-3.5 w-3.5" />
                Publish
              </button>
            </div>
          </div>

          {resultNotice && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{resultNotice}</span>
            </div>
          )}

          {/* Poster Preview */}
          {resultPoster && (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="flex justify-center rounded-xl bg-[#F8FAFC] p-4 lg:col-span-6 dark:bg-[#101114]">
                <div className="w-full max-w-[340px]">
                  <PosterCanvas poster={resultPoster} brandSettings={state.brandSettings} />
                </div>
              </div>
              <div className="space-y-4 lg:col-span-6">
                <div>
                  <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">Headline</p>
                  <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{resultPoster.headline}</p>
                </div>
                <div>
                  <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">Body & CTA</p>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{resultPoster.bodyText}</p>
                  <p className="mt-1 font-semibold text-[#F97316]">{resultPoster.ctaText}</p>
                </div>

                {/* One-Click Zero-Cost Format Repurposing */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/10 dark:bg-[#101114]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-slate-800 dark:text-slate-200">
                      One-Click Repurpose Across Channels
                    </span>
                    <span className="font-mono text-[13px] font-semibold text-emerald-600">₹0 AI Cost</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'instagram-post', label: 'IG Post' },
                        { id: 'instagram-story', label: 'IG Story' },
                        { id: 'facebook-post', label: 'FB Post' },
                        { id: 'whatsapp-status', label: 'WhatsApp' },
                        { id: 'app-banner', label: 'App Banner' },
                        { id: 'all', label: 'Convert All Formats' },
                      ] as Array<{ id: RepurposeTargetPreset; label: string }>
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={repurposingTarget !== null}
                        onClick={() => void handleRepurposePoster(preset.id)}
                        className={`rounded-lg px-2.5 py-1.5 text-[13px] font-semibold transition-colors disabled:opacity-50 ${
                          preset.id === 'all'
                            ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900'
                            : 'border border-slate-200 bg-white text-slate-700 hover:border-[#F97316] dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
                        }`}
                      >
                        {repurposingTarget === preset.id ? 'Converting...' : preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onGoToCreations}
                  className="text-[13px] font-semibold text-slate-600 underline underline-offset-2 hover:text-[#F97316] dark:text-slate-400"
                >
                  View inside My Creations →
                </button>
              </div>
            </div>
          )}

          {/* Reel Commercial Preview + Async OpenRouter Video Job Tracking OR Selective Scene Regeneration */}
          {resultReel && (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <div className="flex flex-col items-center gap-3 rounded-xl bg-[#F8FAFC] p-4 lg:col-span-5 dark:bg-[#101114]">
                {resultReel.renderedVideoUrl ? (
                  <video
                    src={resultReel.renderedVideoUrl}
                    controls
                    playsInline
                    className="aspect-[9/16] max-h-[420px] rounded-xl bg-black shadow-md"
                  />
                ) : resultReel.videoProvider === 'openrouter' ? (
                  <div className="flex aspect-[9/16] w-full max-w-[260px] flex-col items-center justify-center gap-3 studio-card p-5 text-center">
                    <RefreshCw
                      className={`h-8 w-8 text-[#F97316] ${resultReel.renderStatus === 'RENDERING' ? 'animate-spin' : ''}`}
                    />
                    <div className="space-y-1">
                      <p className="text-[13px] font-bold text-slate-900 dark:text-white">
                        {resultReel.renderStatus === 'FAILED'
                          ? 'OpenRouter Video Failed'
                          : 'Generating Realistic AI Video'}
                      </p>
                      <p className="font-mono text-[13px] text-slate-500">
                        {resultReel.videoModel} · Status: {resultReel.videoJobStatus || resultReel.renderStatus}
                      </p>
                      <p className="text-[13px] text-slate-500">
                        {resultReel.videoJobError || resultReel.renderStageMessage}
                      </p>
                    </div>
                  </div>
                ) : (
                  <ReelMotionPreview
                    reel={resultReel}
                    brand={state.brandSettings}
                    products={state.products}
                    activeSceneIdx={0}
                    isPlaying={false}
                  />
                )}

                <div className="flex flex-wrap items-center justify-center gap-2">
                  {resultReel.videoProvider === 'openrouter' ? (
                    resultReel.renderStatus === 'RENDERING' && (
                      <button
                        type="button"
                        disabled={pollingVideoStatus}
                        onClick={() => void handleRefreshVideoStatus()}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 text-[#F97316] ${pollingVideoStatus ? 'animate-spin' : ''}`} />
                        {pollingVideoStatus ? 'Checking...' : 'Check Video Status'}
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={renderingVideo}
                      onClick={handleRenderMp4}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                    >
                      <Clapperboard className="h-3.5 w-3.5 text-[#F97316]" />
                      {renderingVideo ? 'Rendering MP4...' : resultReel.renderedVideoUrl ? 'Re-render MP4' : 'Render Playable MP4'}
                    </button>
                  )}
                  {resultReel.renderedVideoUrl && (
                    <button
                      type="button"
                      onClick={() => downloadReelMp4(resultReel.id, `${resultReel.title || 'balaji-reel'}.mp4`)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[13px] font-semibold text-white dark:bg-white dark:text-slate-900"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download MP4
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 lg:col-span-7">
                {resultReel.videoProvider === 'openrouter' ? (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-[13px] dark:border-white/10 dark:bg-[#101114]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-white/10">
                      <span className="font-bold text-slate-900 dark:text-white">
                        OpenRouter Generative AI Video Job
                      </span>
                      <span className="font-mono text-[13px] text-[#F97316]">
                        {resultReel.videoJobStatus || resultReel.renderStatus}
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <p className="text-slate-600 dark:text-slate-400">
                        Model: <strong className="font-mono text-slate-900 dark:text-white">{resultReel.videoModel}</strong>
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">
                        Format:{' '}
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {resultReel.videoResolution || resultReel.resolution} · {resultReel.aspectRatio}
                        </strong>
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">
                        Job ID: <strong className="font-mono text-slate-900 dark:text-white">{resultReel.videoJobId}</strong>
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">
                        Est. / Billed Cost:{' '}
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {resultReel.videoActualCostInr != null
                            ? `₹${resultReel.videoActualCostInr.toFixed(2)} (billed)`
                            : resultReel.videoEstimatedCostInr != null
                              ? `₹${resultReel.videoEstimatedCostInr.toFixed(2)} (est.)`
                              : 'Not available'}
                        </strong>
                      </p>
                    </div>
                    {resultReel.voiceoverScript && (
                      <div className="rounded-lg bg-white p-3 text-slate-700 dark:bg-[#15171C] dark:text-slate-300">
                        <strong className="block pb-1 text-slate-900 dark:text-white">Script & Caption</strong>
                        {resultReel.caption}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <p className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">
                        Scenes ({resultReel.scenes.length}) — Regenerate Any Scene Individually
                      </p>
                    </div>
                    <div className="space-y-2.5">
                      {resultReel.scenes.map((sc, idx) => (
                        <div
                          key={sc.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-[13px] dark:border-white/10"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            {sc.backdropImageUrl || sc.mediaUrl ? (
                              <img
                                src={sc.backdropImageUrl || sc.mediaUrl}
                                alt={sc.title}
                                className="h-12 w-12 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono font-bold text-slate-500 dark:bg-white/10">
                                {idx + 1}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                Scene {idx + 1}: {sc.title} · {sc.durationSec}s
                              </p>
                              <p className="truncate text-slate-500 dark:text-slate-400">{sc.voiceoverSegment}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={regeneratingSceneIdx === idx}
                            onClick={() => handleRegenerateSingleScene(idx)}
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
                          >
                            <RefreshCw className={`h-3 w-3 ${regeneratingSceneIdx === idx ? 'animate-spin' : ''}`} />
                            Regenerate Scene
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Optional Product Catalog Picker Modal */}
      {showProductDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-white/15 dark:bg-[#15171C]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Attach Authentic Store Products (Max 3)
                </h3>
                <p className="text-[13px] text-slate-500">
                  Prices and packaging photos stay 100% authentic from your synced Supabase catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProductDrawer(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="border-b border-slate-200 px-5 py-3 dark:border-white/10">
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search atta, rice, oil, biscuits..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto p-5 sm:grid-cols-2">
              {filteredProducts.slice(0, 60).map((p) => {
                const picked = selectedProductIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProduct(p.id)}
                    className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                      picked
                        ? 'border-[#F97316] bg-orange-50/70 dark:bg-orange-500/15'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
                    }`}
                  >
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-11 w-11 shrink-0 rounded-lg bg-white object-contain p-1"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{p.name}</p>
                      <p className="font-mono text-[13px] text-slate-500">
                        ₹{p.price} / {p.unit}
                      </p>
                    </div>
                    {picked && <Check className="h-4 w-4 shrink-0 text-[#F97316]" />}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end border-t border-slate-200 px-5 py-3 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowProductDrawer(false)}
                className="rounded-xl bg-[#EA580C] px-5 py-2 text-[13px] font-bold text-white"
              >
                Done ({selectedProductIds.length} Selected)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
