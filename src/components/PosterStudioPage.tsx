import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toJpeg, toPng } from 'html-to-image';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  Grid2x2,
  History,
  ImagePlus,
  Layers,
  Monitor,
  Move,
  Palette,
  Redo2,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '../lib/api';
import {
  AI_PROVIDER_OPTIONS,
  ART_STYLE_LIST,
  ART_STYLE_MAP,
  elementsForArtDirection,
  fuseDesignStyles,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
} from '../lib/posterStyles';
import type {
  AiImageProviderId,
  CreativeArtStyleId,
  ImageSourceMode,
  LanguageOption,
  PosterDesign,
  PosterElement,
  PosterFormatType,
  PosterRevision,
  PosterSize,
  ProductFrameMode,
  ProductItem,
  QualityRubricReport,
  SavedStylePreset,
  StudioStatePayload,
  StyleFusionConfig,
  UniversalDesignStyleId,
} from '../types/studio';
import { PosterCanvas } from './PosterCanvas';
import { SupabaseImageModal, type SupabaseFetchedImageItem } from './SupabaseImageModal';

interface PosterStudioPageProps {
  state: StudioStatePayload;
  activePosterId: string | null;
  onSelectPoster: (posterId: string) => void;
  onRefreshState: () => Promise<void>;
  onNavigateApprovals: () => void;
  onNavigateIntegrations?: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

interface ModelStatusInfo {
  id: string;
  label: string;
  modality: 'text' | 'image' | 'video';
  tier: string;
  available: boolean;
  consentEnabled?: boolean;
  estimatedCostInr?: number;
  notes?: string;
}

interface ExploreComparisonItem {
  styleId: UniversalDesignStyleId;
  styleName: string;
  category: string;
  typography: {
    fontFamily: PosterDesign['fontFamily'];
    rationale: string;
  };
  poster: PosterDesign;
}

const OBJECTIVES = [
  'Home Delivery Awareness',
  'Weekly Grocery Essentials',
  'Weekend Special Offers',
  'New Product Arrival',
  'Festival Grocery Shopping',
  'Customer Appreciation',
];

function createInitialDraft(state: StudioStatePayload): PosterDesign {
  const defaultId = normalizeDesignStyleId('vector-art');
  const spec = ART_STYLE_MAP[defaultId];
  const firstProd = state.products.find((p) => p.inStock && p.active);
  return {
    id: '',
    title: `Home Delivery · ${spec.name}`,
    templateId: spec.templateId,
    artDirection: spec.id,
    imageSourceMode: state.brandSettings.defaultImageSourceMode || 'auto',
    formatType: 'poster',
    size: '1080x1080',
    backgroundColor: spec.backgroundColor,
    secondaryColor: spec.secondaryColor,
    accentColor: spec.accentColor,
    textColor: spec.textColor,
    gradientCss: spec.gradientCss,
    fontFamily: spec.fontFamily,
    headline: 'घर बैठे मंगाएं ताज़ा राशन — सिर्फ 30 मिनट में!',
    subheadline: `${state.brandSettings.storeName} · ${state.brandSettings.serviceableAreas[0] || 'Local Delivery'}`,
    bodyText: 'ताज़ा सब्ज़ियां, चक्की आटा, बासमती चावल और रोज़मर्रा का सामान सीधे आपके दरवाज़े पर।',
    offerLabel: 'FREE DELIVERY ABOVE ₹299',
    priceText: firstProd ? `₹${firstProd.price} / ${firstProd.unit}` : '₹149 से शुरू',
    ctaText: 'Order via WhatsApp',
    deliveryBadge: '30-MIN HOME DELIVERY',
    storePhone: state.brandSettings.whatsappNumber,
    showPodium: spec.showPodium,
    showLogo: true,
    productFrameMode: spec.productFrameMode,
    knockoutWhiteBg: spec.knockoutWhiteBg,
    productImages: firstProd
      ? [{ productId: firstProd.id, name: firstProd.name, imageUrl: firstProd.imageUrl, price: firstProd.price, unit: firstProd.unit }]
      : [],
    elements: elementsForArtDirection(spec.id, '1080x1080'),
    versionHash: '',
    isPublishedAsset: false,
    modelInfo: { mode: 'template-free' },
    revisions: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function PosterStudioPage({
  state,
  activePosterId,
  onSelectPoster,
  onRefreshState,
  onNavigateApprovals,
  onNavigateIntegrations,
  onToast,
}: PosterStudioPageProps) {
  const initialPoster =
    state.posters.find((p) => p.id === activePosterId) ||
    state.posters[0] ||
    createInitialDraft(state);

  const [draft, setDraftRaw] = useState<PosterDesign>(initialPoster);
  const [undoStack, setUndoStack] = useState<PosterDesign[]>([]);
  const [redoStack, setRedoStack] = useState<PosterDesign[]>([]);

  const [selectedElId, setSelectedElId] = useState<string>('el-headline');
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);
  const [previewMode, setPreviewMode] = useState<'studio' | 'mobile'>('studio');
  const [busy, setBusy] = useState<string | null>(null);
  const [showSupabaseImages, setShowSupabaseImages] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');

  // Creative Director Controls
  const [directorBrief, setDirectorBrief] = useState(
    'Create an attractive advertisement for grocery home delivery.'
  );
  const [directorObjective, setDirectorObjective] = useState(OBJECTIVES[0]);
  const [directorLanguage, setDirectorLanguage] = useState<LanguageOption>('Hinglish');
  const [directorStyle, setDirectorStyle] = useState<CreativeArtStyleId>('auto');
  const [fusionEnabled, setFusionEnabled] = useState(false);
  const [fusionSecondaries, setFusionSecondaries] = useState<UniversalDesignStyleId[]>(['editorial-design']);
  const [imageSourceMode, setImageSourceMode] = useState<ImageSourceMode>(
    initialPoster.imageSourceMode || state.brandSettings.defaultImageSourceMode || 'auto'
  );
  const [formatType, setFormatType] = useState<PosterFormatType>(initialPoster.formatType || 'poster');
  const [aiProvider, setAiProvider] = useState<AiImageProviderId>(
    state.brandSettings.preferredImageProvider || 'auto'
  );
  const [generationMode, setGenerationMode] = useState<'template-free' | 'ai-backdrop'>('template-free');
  const [variationsCount, setVariationsCount] = useState<1 | 3>(1);
  const [variations, setVariations] = useState<PosterDesign[]>([]);

  // Brand Presets & Explore Styles
  const [presetNameInput, setPresetNameInput] = useState('');
  const [showSavePresetInput, setShowSavePresetInput] = useState(false);
  const [exploreComparisons, setExploreComparisons] = useState<ExploreComparisonItem[] | null>(null);

  // AI Background & Model Availability
  const [aiPrompt, setAiPrompt] = useState(
    'Warm modern Indian grocery kitchen counter, soft morning sunlight streaks, clean negative space for typography'
  );
  const [models, setModels] = useState<ModelStatusInfo[]>([]);
  const [consentModal, setConsentModal] = useState<{
    action: 'backdrop' | 'director';
    modelLabel: string;
    costInr: number;
  } | null>(null);

  const [qcReport, setQcReport] = useState<QualityRubricReport | undefined>(initialPoster.qualityReport);

  const canvasRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    snapshot: PosterDesign;
  } | null>(null);

  // Sync when switching saved poster
  useEffect(() => {
    if (activePosterId) {
      const found = state.posters.find((p) => p.id === activePosterId);
      if (found) {
        setDraftRaw(found);
        setQcReport(found.qualityReport);
        setActiveSlideIdx(0);
        setUndoStack([]);
        setRedoStack([]);
      }
    }
  }, [activePosterId, state.posters]);

  // Fetch available AI models cleanly once
  useEffect(() => {
    apiFetch<{ models: ModelStatusInfo[] }>('/api/ai/models')
      .then((res) => setModels(res.models || []))
      .catch(() => undefined);
  }, []);

  // Push history helper for discrete edits
  const commitDraft = useCallback(
    (updater: PosterDesign | ((prev: PosterDesign) => PosterDesign), recordHistory = true) => {
      setDraftRaw((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (recordHistory && next !== prev) {
          setUndoStack((u) => [...u.slice(-24), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const previous = prevUndo[prevUndo.length - 1];
      setDraftRaw((current) => {
        setRedoStack((r) => [current, ...r.slice(0, 24)]);
        return previous;
      });
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[0];
      setDraftRaw((current) => {
        setUndoStack((u) => [...u.slice(-24), current]);
        return next;
      });
      return prevRedo.slice(1);
    });
  }, []);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const sizeDims: Record<PosterSize, { w: number; h: number; aspect: '1:1' | '3:4' | '9:16' | '16:9' }> = {
    '1080x1080': { w: 1080, h: 1080, aspect: '1:1' },
    '1080x1350': { w: 1080, h: 1350, aspect: '3:4' },
    '1080x1920': { w: 1080, h: 1920, aspect: '9:16' },
    '1200x628': { w: 1200, h: 628, aspect: '16:9' },
    '1920x1080': { w: 1920, h: 1080, aspect: '16:9' },
  };
  const dims = sizeDims[draft.size] || sizeDims['1080x1080'];

  const updateElement = (id: string, patch: Partial<PosterElement>, recordHistory = true) => {
    commitDraft(
      (prev) => ({
        ...prev,
        elements: prev.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
      }),
      recordHistory
    );
  };

  const applyArtDirection = (
    styleInput: CreativeArtStyleId,
    fusionOverride?: StyleFusionConfig
  ) => {
    const baseId = normalizeDesignStyleId(styleInput);
    const activeFusion: StyleFusionConfig | undefined =
      fusionOverride ||
      (fusionEnabled && fusionSecondaries.length > 0
        ? {
            primaryStyle: baseId,
            secondaryStyles: fusionSecondaries.filter((s) => s !== baseId).slice(0, 2),
          }
        : undefined);
    const spec = activeFusion ? fuseDesignStyles(activeFusion) : ART_STYLE_MAP[baseId];
    if (!spec) return;

    commitDraft((prev) => {
      const typo = recommendTypographyForStyle(baseId, directorLanguage, prev.headline);
      const hasProducts = imageSourceMode !== 'ai-generated' && prev.productImages.length > 0;
      return {
        ...prev,
        artDirection: baseId,
        styleFusion: activeFusion,
        templateId: spec.templateId,
        backgroundColor: spec.backgroundColor,
        secondaryColor: spec.secondaryColor,
        accentColor: spec.accentColor,
        textColor: spec.textColor,
        gradientCss: spec.gradientCss,
        fontFamily: typo.fontFamily,
        showPodium: spec.showPodium,
        productFrameMode: spec.productFrameMode,
        knockoutWhiteBg: spec.knockoutWhiteBg,
        backgroundImageUrl: spec.defaultBackdropUrl,
        elements: elementsForArtDirection(baseId, prev.size, hasProducts),
      };
    });
    onToast(`Applied "${spec.name}" design system & typography (${recommendTypographyForStyle(baseId, directorLanguage).fontFamily}).`);
  };

  const preferredProviderEffective =
    aiProvider === 'auto'
      ? state.capabilities.openRouterConfigured
        ? 'openrouter'
        : state.capabilities.qwenConfigured
          ? 'qwen'
          : state.capabilities.geminiConfigured
            ? 'gemini'
            : 'openrouter'
      : aiProvider;

  const orModelName = state.brandSettings.openRouterModel || 'qwen/qwen-image-2.1-turbo';
  const selectedImageModelInfo =
    preferredProviderEffective === 'openrouter'
      ? models.find((m) => m.id === orModelName) || {
          id: orModelName,
          label: `OpenRouter Qwen (${orModelName})`,
          estimatedCostInr: Number(
            ((state.brandSettings.openRouterPricePerImageUsd || 0.0184) * (state.brandSettings.usdToInrRate || 85)).toFixed(2)
          ),
          available: Boolean(state.capabilities.openRouterConfigured),
        }
      : preferredProviderEffective === 'qwen'
        ? models.find((m) => m.id.includes('qwen') && !m.id.includes('/')) || {
            id: state.brandSettings.qwenModel || 'qwen-image-2.1-turbo',
            label: `DashScope Qwen (${state.brandSettings.qwenModel || 'qwen-image-2.1-turbo'})`,
            estimatedCostInr: Number(
              ((state.brandSettings.qwenPricePerImageUsd || 0.0184) * (state.brandSettings.usdToInrRate || 85)).toFixed(2)
            ),
            available: state.capabilities.qwenConfigured,
          }
        : models.find((m) => m.id === state.brandSettings.imageModel) || {
            id: state.brandSettings.imageModel,
            label: state.brandSettings.imageModel,
            estimatedCostInr: 1.7,
            available: state.capabilities.geminiConfigured,
          };

  const buildCurrentFusion = (primary: CreativeArtStyleId): StyleFusionConfig | undefined => {
    if (!fusionEnabled || fusionSecondaries.length === 0) return undefined;
    const pId = primary === 'auto' ? normalizeDesignStyleId(draft.artDirection) : normalizeDesignStyleId(primary);
    const secs = fusionSecondaries.filter((s) => s !== pId).slice(0, 2);
    if (secs.length === 0) return undefined;
    return { primaryStyle: pId, secondaryStyles: secs };
  };

  const runCreativeDirector = async (confirmPaidImage = false) => {
    if (generationMode === 'ai-backdrop' && !state.brandSettings.enablePaidImageGen && !confirmPaidImage) {
      setConsentModal({
        action: 'director',
        modelLabel: selectedImageModelInfo.label,
        costInr: selectedImageModelInfo.estimatedCostInr ?? 1.56,
      });
      return;
    }

    setBusy('director');
    try {
      const productIds =
        imageSourceMode === 'ai-generated'
          ? []
          : draft.productImages
              .map((p) => p.productId)
              .filter((id) => state.products.some((prod) => prod.id === id));

      const res = await apiFetch<{
        poster: PosterDesign;
        variations: PosterDesign[];
        qualityReport: QualityRubricReport;
        notice?: string;
      }>('/api/ai/generate-poster', {
        method: 'POST',
        body: JSON.stringify({
          brief: directorBrief,
          objective: directorObjective,
          productIds,
          language: directorLanguage,
          artDirection: directorStyle,
          styleFusion: buildCurrentFusion(directorStyle),
          imageSourceMode,
          formatType,
          size: draft.size,
          generationMode,
          aiProvider,
          variationsCount,
          confirmPaidImage,
          verifiedOffer: draft.offerLabel,
          imageModel:
            preferredProviderEffective === 'openrouter'
              ? orModelName
              : preferredProviderEffective === 'qwen'
                ? state.brandSettings.qwenModel
                : state.brandSettings.imageModel,
        }),
      });

      commitDraft(res.poster);
      setVariations(res.variations || [res.poster]);
      setActiveSlideIdx(0);
      setQcReport(res.qualityReport);
      onSelectPoster(res.poster.id);
      await onRefreshState();
      onToast(
        res.notice
          ? `Poster created · ${res.notice}`
          : `Creative Director built ${res.variations?.length || 1} agency-ready composition(s).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Creative Director failed.', 'error');
    } finally {
      setBusy(null);
      setConsentModal(null);
    }
  };

  const handleGenerateAiBackground = async (confirmPaidUsage = false) => {
    if (!state.brandSettings.enablePaidImageGen && !confirmPaidUsage) {
      setConsentModal({
        action: 'backdrop',
        modelLabel: selectedImageModelInfo.label,
        costInr: selectedImageModelInfo.estimatedCostInr ?? 1.56,
      });
      return;
    }

    setBusy('ai-bg');
    try {
      const refUrls =
        imageSourceMode === 'hybrid' || imageSourceMode === 'auto'
          ? draft.productImages.map((p) => p.imageUrl).filter(Boolean)
          : [];
      const res = await apiFetch<{
        dataUrl: string;
        publicUrl?: string;
        modelUsed: string;
        providerUsed?: AiImageProviderId;
        cacheHit?: boolean;
      }>('/api/ai/generate-image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: aiPrompt,
          aspectRatio: dims.aspect,
          sizeStr: draft.size,
          provider: aiProvider,
          model:
            preferredProviderEffective === 'openrouter'
              ? orModelName
              : preferredProviderEffective === 'qwen'
                ? state.brandSettings.qwenModel
                : state.brandSettings.imageModel,
          referenceImageUrls: refUrls,
          isRegeneration: Boolean(draft.backgroundImageUrl),
          confirmPaidUsage: true,
        }),
      });
      commitDraft((prev) => ({
        ...prev,
        backgroundImageUrl: res.publicUrl || res.dataUrl,
        modelInfo: {
          mode: 'ai-assisted',
          aiProvider: res.providerUsed || aiProvider,
          imageModel: res.modelUsed,
          cacheHit: res.cacheHit,
        },
      }));
      await onRefreshState();
      onToast(
        res.cacheHit
          ? `Reused cached AI backdrop (${res.modelUsed}, ₹0 cost).`
          : `Background generated via ${res.providerUsed || aiProvider} (${res.modelUsed}).`
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONSENT_REQUIRED' && !confirmPaidUsage) {
        setConsentModal({
          action: 'backdrop',
          modelLabel: selectedImageModelInfo.label,
          costInr: selectedImageModelInfo.estimatedCostInr ?? 1.56,
        });
      } else {
        onToast(err instanceof Error ? err.message : 'AI background generation failed.', 'error');
      }
    } finally {
      setBusy(null);
      setConsentModal(null);
    }
  };

  const handleExploreStyles = async () => {
    setBusy('explore');
    try {
      const productIds =
        imageSourceMode === 'ai-generated'
          ? []
          : draft.productImages
              .map((p) => p.productId)
              .filter((id) => state.products.some((prod) => prod.id === id));
      const basePrimary =
        directorStyle === 'auto'
          ? normalizeDesignStyleId(draft.artDirection)
          : normalizeDesignStyleId(directorStyle);
      const comparisonStyles: UniversalDesignStyleId[] = [basePrimary];
      for (const candidate of ['minimalism', 'swiss-design', 'pop-art', 'victorian-style', 'surrealism', 'clay-style'] as UniversalDesignStyleId[]) {
        if (!comparisonStyles.includes(candidate) && comparisonStyles.length < 4) {
          comparisonStyles.push(candidate);
        }
      }
      const res = await apiFetch<{ comparisons: ExploreComparisonItem[] }>('/api/ai/explore-styles', {
        method: 'POST',
        body: JSON.stringify({
          brief: directorBrief,
          objective: directorObjective,
          productIds,
          language: directorLanguage,
          styles: comparisonStyles,
          imageSourceMode,
          formatType,
          size: draft.size,
          verifiedOffer: draft.offerLabel,
        }),
      });
      setExploreComparisons(res.comparisons || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not compare styles.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleSavePreset = async () => {
    const clean = presetNameInput.trim();
    if (!clean) {
      onToast('Enter a name for this Brand Style Preset.', 'error');
      return;
    }
    try {
      const primary =
        directorStyle === 'auto'
          ? normalizeDesignStyleId(draft.artDirection)
          : normalizeDesignStyleId(directorStyle);
      await apiFetch('/api/brand-presets', {
        method: 'POST',
        body: JSON.stringify({
          name: clean,
          primaryStyle: primary,
          secondaryStyles: fusionEnabled ? fusionSecondaries.filter((s) => s !== primary).slice(0, 2) : [],
          imageSourceMode,
          preferredProvider: aiProvider,
          fontFamily: draft.fontFamily,
        }),
      });
      setPresetNameInput('');
      setShowSavePresetInput(false);
      await onRefreshState();
      onToast(`Saved brand preset "${clean}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save preset.', 'error');
    }
  };

  const handleApplyPreset = (preset: SavedStylePreset) => {
    setDirectorStyle(preset.primaryStyle);
    setFusionEnabled(preset.secondaryStyles.length > 0);
    setFusionSecondaries(preset.secondaryStyles);
    setImageSourceMode(preset.imageSourceMode);
    setAiProvider(preset.preferredProvider);
    applyArtDirection(preset.primaryStyle, {
      primaryStyle: preset.primaryStyle,
      secondaryStyles: preset.secondaryStyles,
    });
  };

  const handleDeletePreset = async (presetId: string) => {
    try {
      await apiFetch(`/api/brand-presets/${presetId}`, { method: 'DELETE' });
      await onRefreshState();
      onToast('Deleted preset.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleRunQualityControl = async () => {
    setBusy('qc');
    try {
      const targetId = draft.id || 'draft';
      const res = await apiFetch<{ poster: PosterDesign; report: QualityRubricReport }>(`/api/posters/${targetId}/qc`, {
        method: 'POST',
        body: JSON.stringify(draft),
      });
      commitDraft(res.poster);
      setQcReport(res.report);
      if (res.report.repairsApplied.length > 0) {
        onToast(`Quality Check repaired ${res.report.repairsApplied.length} item(s).`);
      } else {
        onToast('All 10 Quality Control checks verified.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Quality check failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleProductToggle = (product: ProductItem) => {
    if (!product.inStock || product.stockQty <= 0) {
      onToast(`"${product.name}" is out of stock and cannot be promoted.`, 'error');
      return;
    }
    commitDraft((prev) => {
      const exists = prev.productImages.some((p) => p.productId === product.id);
      const nextProducts = exists
        ? prev.productImages.filter((p) => p.productId !== product.id)
        : [
            ...prev.productImages.slice(0, 2),
            {
              productId: product.id,
              name: product.name,
              imageUrl: product.imageUrl,
              price: product.price,
              unit: product.unit,
            },
          ];
      const lead = nextProducts[0];
      const formattedPrice = lead
        ? product.mrp > product.price && !exists
          ? `₹${lead.price} (MRP ₹${product.mrp}) / ${lead.unit}`
          : `₹${lead.price} / ${lead.unit}`
        : prev.priceText;
      return {
        ...prev,
        productImages: nextProducts,
        priceText: formattedPrice,
        offerLabel: product.offerText || prev.offerLabel,
      };
    });
  };

  const handleUploadProductPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      commitDraft((prev) => ({
        ...prev,
        productImages: [
          {
            productId: `upload-${Date.now()}`,
            name: file.name.replace(/\.[^.]+$/, ''),
            imageUrl: url,
            price: 0,
            unit: 'Custom Photo',
          },
          ...prev.productImages.slice(0, 2),
        ],
      }));
      onToast('Uploaded custom product photo.');
    };
    reader.readAsDataURL(file);
  };

  const handleUploadStoreLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const logoDataUrl = String(reader.result || '');
      try {
        await apiFetch('/api/settings/brand', {
          method: 'PUT',
          body: JSON.stringify({ logoDataUrl }),
        });
        await onRefreshState();
        onToast('Updated Balaji Store logo across studio.');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSupabaseImage = (img: SupabaseFetchedImageItem) => {
    const matchedProduct = img.productId ? state.products.find((p) => p.id === img.productId) : undefined;
    commitDraft((prev) => ({
      ...prev,
      productImages: [
        {
          productId: matchedProduct?.id || img.productId || img.id,
          name: matchedProduct?.name || img.productName || img.name,
          imageUrl: img.proxyUrl,
          price: matchedProduct?.price ?? 0,
          unit: matchedProduct?.unit || 'Supabase Asset',
        },
        ...prev.productImages.slice(0, 2),
      ],
      priceText: matchedProduct ? `₹${matchedProduct.price} / ${matchedProduct.unit}` : prev.priceText,
    }));
    onToast(`Added "${img.productName || img.name}" from Supabase.`);
  };

  const captureCanvas = async (format: 'png' | 'jpg-hq' | 'jpg-compact'): Promise<string | undefined> => {
    if (!canvasRef.current) return undefined;
    const prevSelected = selectedElId;
    setSelectedElId('');
    await new Promise((r) => setTimeout(r, 70));
    try {
      const rect = canvasRef.current.getBoundingClientRect();
      const pixelRatio = Math.max(1.5, dims.w / Math.max(1, rect.width));
      if (format === 'png') {
        return await toPng(canvasRef.current, {
          cacheBust: true,
          pixelRatio,
          width: rect.width,
          height: rect.height,
        });
      }
      if (format === 'jpg-hq') {
        return await toJpeg(canvasRef.current, {
          cacheBust: true,
          pixelRatio,
          quality: 0.94,
          backgroundColor: draft.backgroundColor,
          width: rect.width,
          height: rect.height,
        });
      }
      // Compact JPG < 500 KB for fast WhatsApp Business broadcast
      let q = 0.82;
      let jpg = await toJpeg(canvasRef.current, {
        cacheBust: true,
        pixelRatio: Math.min(2, pixelRatio),
        quality: q,
        backgroundColor: draft.backgroundColor,
        width: rect.width,
        height: rect.height,
      });
      while (jpg.length * 0.75 > 495_000 && q > 0.35) {
        q -= 0.12;
        jpg = await toJpeg(canvasRef.current, {
          cacheBust: true,
          pixelRatio: Math.min(1.6, pixelRatio),
          quality: q,
          backgroundColor: draft.backgroundColor,
          width: rect.width,
          height: rect.height,
        });
      }
      return jpg;
    } finally {
      setSelectedElId(prevSelected);
    }
  };

  const handleSavePoster = async (revisionLabel?: string) => {
    setBusy('save');
    try {
      const png = await captureCanvas('png');
      const res = await apiFetch<{ poster: PosterDesign }>('/api/posters', {
        method: 'POST',
        body: JSON.stringify({ ...draft, renderedPngDataUrl: png, revisionLabel }),
      });
      setDraftRaw(res.poster);
      setQcReport(res.poster.qualityReport);
      onSelectPoster(res.poster.id);
      await onRefreshState();
      onToast(revisionLabel ? `Saved revision "${revisionLabel}".` : 'Saved poster to Creative Gallery.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save poster.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleExportImage = async (mode: 'png' | 'jpg-hq' | 'jpg-compact') => {
    setBusy(`export-${mode}`);
    try {
      const dataUrl = await captureCanvas(mode);
      if (!dataUrl) throw new Error('Canvas not ready.');
      const ext = mode === 'png' ? 'png' : 'jpg';
      const kb = Math.round((dataUrl.length * 0.75) / 1024);
      const link = document.createElement('a');
      link.download = `${draft.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${draft.size}${mode === 'jpg-compact' ? '-whatsapp' : ''}.${ext}`;
      link.href = dataUrl;
      link.click();
      onToast(`Exported ${draft.size} ${ext.toUpperCase()} (${kb} KB).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Image export failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleExportProjectJson = () => {
    const clean = { ...draft, renderedPngDataUrl: undefined };
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-project.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Exported editable Poster Project JSON.');
  };

  const handleImportProjectJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as PosterDesign;
        if (!parsed.elements || !parsed.headline) throw new Error('Invalid poster project JSON');
        commitDraft({ ...parsed, id: '', versionHash: '' });
        onToast('Loaded editable project JSON into studio.');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not parse project JSON.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleRestoreRevision = (rev: PosterRevision) => {
    try {
      const parsed = JSON.parse(rev.snapshotJson) as PosterDesign;
      commitDraft({
        ...parsed,
        revisions: draft.revisions,
      });
      onToast(`Restored "${rev.label}".`);
    } catch {
      onToast('Could not restore revision snapshot.', 'error');
    }
  };

  const handleSubmitCampaignForApproval = async () => {
    setBusy('submit');
    try {
      const png = await captureCanvas('png');
      const saved = await apiFetch<{ poster: PosterDesign }>('/api/posters', {
        method: 'POST',
        body: JSON.stringify({ ...draft, renderedPngDataUrl: png }),
      });
      setDraftRaw(saved.poster);
      if (saved.poster.campaignId) {
        await apiFetch(`/api/campaigns/${saved.poster.campaignId}/submit-review`, { method: 'POST' });
        await onRefreshState();
        onToast('Poster saved and campaign submitted for approval.');
        onNavigateApprovals();
      } else {
        await onRefreshState();
        onToast('Poster saved to Creative Gallery.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Submit failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  // Dragging without cluttering undo history on every pointer pixel
  const startDrag = (el: PosterElement, e: React.PointerEvent) => {
    e.stopPropagation();
    setSelectedElId(el.id);
    dragState.current = {
      id: el.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: el.x,
      origY: el.y,
      snapshot: draft,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!dragState.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragState.current.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragState.current.startY) / rect.height) * 100;
    const nextX = Math.max(0, Math.min(88, Math.round(dragState.current.origX + dxPct)));
    const nextY = Math.max(0, Math.min(90, Math.round(dragState.current.origY + dyPct)));
    updateElement(dragState.current.id, { x: nextX, y: nextY }, false);
  };

  const stopDrag = () => {
    if (dragState.current) {
      const { snapshot, origX, origY, id } = dragState.current;
      const moved = draft.elements.find((e) => e.id === id);
      if (moved && (moved.x !== origX || moved.y !== origY)) {
        setUndoStack((u) => [...u.slice(-24), snapshot]);
        setRedoStack([]);
      }
    }
    dragState.current = null;
  };

  const selectedEl = draft.elements.find((e) => e.id === selectedElId);
  const filteredCatalog = state.products.filter((p) => {
    if (!catalogSearch.trim()) return true;
    const q = catalogSearch.toLowerCase();
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const activeStyleId = normalizeDesignStyleId(draft.artDirection);
  const typoRec = recommendTypographyForStyle(activeStyleId, directorLanguage, draft.headline);
  const activeSlide =
    draft.carouselSlides && draft.carouselSlides.length > 0
      ? draft.carouselSlides[Math.min(activeSlideIdx, draft.carouselSlides.length - 1)]
      : null;

  return (
    <div className="mx-auto max-w-[1460px] space-y-4">
      {/* Intelligent Creative Director Quick-Generate Strip */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1 space-y-1">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Sparkles className="h-3.5 w-3.5 text-[#F97316]" />
              AI Creative Director Brief (12 Universal Design Styles · Dual AI Engine)
            </label>
            <input
              value={directorBrief}
              onChange={(e) => setDirectorBrief(e.target.value)}
              placeholder="e.g., Create an attractive advertisement for grocery home delivery."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:flex lg:items-end">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Objective</label>
              <select
                value={directorObjective}
                onChange={(e) => setDirectorObjective(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                {OBJECTIVES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Language</label>
              <select
                value={directorLanguage}
                onChange={(e) => setDirectorLanguage(e.target.value as LanguageOption)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="Hinglish">Hinglish</option>
                <option value="Hindi">Hindi (Devanagari)</option>
                <option value="English">English</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Design Style (12)</label>
              <select
                value={directorStyle}
                onChange={(e) => setDirectorStyle(e.target.value as CreativeArtStyleId)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="auto">Auto Style (Smart Match)</option>
                {ART_STYLE_LIST.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.indexLabel}. {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Format Type</label>
              <select
                value={formatType}
                onChange={(e) => {
                  const nextFmt = e.target.value as PosterFormatType;
                  setFormatType(nextFmt);
                  if (nextFmt === 'banner') {
                    commitDraft((prev) => ({
                      ...prev,
                      formatType: nextFmt,
                      size: '1200x628',
                      elements: elementsForArtDirection(prev.artDirection || 'vector-art', '1200x628', prev.productImages.length > 0),
                    }));
                  } else if (nextFmt === 'story-status') {
                    commitDraft((prev) => ({
                      ...prev,
                      formatType: nextFmt,
                      size: '1080x1920',
                      elements: elementsForArtDirection(prev.artDirection || 'vector-art', '1080x1920', prev.productImages.length > 0),
                    }));
                  } else if (nextFmt === 'portrait-ad') {
                    commitDraft((prev) => ({
                      ...prev,
                      formatType: nextFmt,
                      size: '1080x1350',
                      elements: elementsForArtDirection(prev.artDirection || 'vector-art', '1080x1350', prev.productImages.length > 0),
                    }));
                  }
                }}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="poster">Square / Feed Poster</option>
                <option value="portrait-ad">Portrait Social Ad</option>
                <option value="story-status">Story / Status Graphic</option>
                <option value="banner">Web / FB Banner</option>
                <option value="carousel">Carousel (Multi-Slide)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExploreStyles}
              disabled={busy !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
            >
              <Grid2x2 className="h-3.5 w-3.5 text-[#F97316]" />
              {busy === 'explore' ? 'Comparing...' : 'Explore Styles'}
            </button>
            <button
              type="button"
              onClick={() => runCreativeDirector(false)}
              disabled={busy !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy === 'director' ? 'Directing...' : 'Generate Creative'}
            </button>
          </div>
        </div>

        {/* Row 2: Image Sourcing Mode, AI Provider, Style Fusion & Saved Brand Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs dark:border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={imageSourceMode}
              onChange={(e) => setImageSourceMode(e.target.value as ImageSourceMode)}
              aria-label="Image Sourcing Mode"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              <option value="auto">Source: Auto Smart Mix</option>
              <option value="hybrid">Source: Hybrid (Catalog + Art)</option>
              <option value="product-catalog">Source: Catalog SKUs Only</option>
              <option value="ai-generated">Source: Pure Conceptual (No SKUs)</option>
            </select>

            <select
              value={generationMode}
              onChange={(e) => setGenerationMode(e.target.value as 'template-free' | 'ai-backdrop')}
              aria-label="Render Engine"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              <option value="template-free">Engine: ₹0 Design Architecture</option>
              <option value="ai-backdrop">Engine: AI Backdrop (Consent / Cached)</option>
            </select>

            <select
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value as AiImageProviderId)}
              aria-label="AI Image Provider"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              {AI_PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.id === 'auto'
                    ? 'Provider: Auto (OpenRouter Qwen)'
                    : opt.id === 'openrouter'
                      ? 'Provider: OpenRouter Qwen 2.1'
                      : opt.id === 'qwen'
                        ? 'Provider: DashScope Qwen'
                        : 'Provider: Gemini'}
                </option>
              ))}
            </select>

            <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 dark:border-white/15">
              <input
                type="checkbox"
                checked={variationsCount === 3}
                onChange={(e) => setVariationsCount(e.target.checked ? 3 : 1)}
                className="accent-[#F97316]"
              />
              <span>3 Variations</span>
            </label>

            <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 dark:border-white/15">
              <input
                type="checkbox"
                checked={fusionEnabled}
                onChange={(e) => setFusionEnabled(e.target.checked)}
                className="accent-[#F97316]"
              />
              <span>Fuse Styles</span>
            </label>

            {fusionEnabled && (
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={fusionSecondaries[0] || ''}
                  onChange={(e) => {
                    const v = e.target.value as UniversalDesignStyleId;
                    setFusionSecondaries((prev) => [v, ...(prev[1] ? [prev[1]] : [])].filter(Boolean));
                  }}
                  className="h-8 rounded-lg border border-orange-300 bg-orange-50/50 px-2 text-xs dark:border-orange-500/30 dark:bg-orange-500/10"
                >
                  {ART_STYLE_LIST.map((s) => (
                    <option key={s.id} value={s.id}>
                      +2nd: {s.shortName}
                    </option>
                  ))}
                </select>
                <select
                  value={fusionSecondaries[1] || ''}
                  onChange={(e) => {
                    const v = e.target.value as UniversalDesignStyleId | '';
                    setFusionSecondaries((prev) =>
                      v ? [prev[0] || 'editorial-design', v] : [prev[0] || 'editorial-design']
                    );
                  }}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114]"
                >
                  <option value="">+3rd (Optional)</option>
                  {ART_STYLE_LIST.map((s) => (
                    <option key={s.id} value={s.id}>
                      +3rd: {s.shortName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Saved Brand Style Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            {state.stylePresets?.map((preset) => (
              <div
                key={preset.id}
                className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 text-[11px] dark:border-white/15 dark:bg-white/5"
              >
                <button
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="px-2.5 py-1 font-medium text-slate-700 hover:text-[#F97316] dark:text-slate-200"
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePreset(preset.id)}
                  title="Delete preset"
                  className="border-l border-slate-200 px-1.5 py-1 text-slate-400 hover:text-red-500 dark:border-white/10"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}

            {showSavePresetInput ? (
              <div className="inline-flex items-center gap-1">
                <input
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Preset name..."
                  className="h-8 w-32 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-white/15 dark:bg-[#101114]"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="h-8 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowSavePresetInput(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowSavePresetInput(true)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-[#F97316]" /> Save Preset
              </button>
            )}
          </div>
        </div>

        {/* Optional 3-Variation Switcher Strip */}
        {variations.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
            <span className="text-xs font-semibold text-slate-500">Select Variation:</span>
            {variations.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  commitDraft(v);
                  setQcReport(v.qualityReport);
                  setActiveSlideIdx(0);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  draft.artDirection === v.artDirection && draft.versionHash === v.versionHash
                    ? 'border-[#F97316] bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300'
                }`}
              >
                Variation {idx + 1}: {v.artDirection ? ART_STYLE_MAP[normalizeDesignStyleId(v.artDirection)]?.shortName : v.templateId}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Explore Styles Side-by-Side Comparison Modal */}
      {exploreComparisons && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/10">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Explore Styles — Side-by-Side Creative Comparison
                </h3>
                <p className="text-xs text-slate-500">
                  Live multi-style renderings with automatic typography pairings for {directorLanguage}. Pick any direction to load into the editor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExploreComparisons(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {exploreComparisons.map((item) => (
                <div
                  key={item.styleId}
                  className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200 p-3 dark:border-white/10"
                >
                  <div className="space-y-2">
                    <PosterCanvas poster={item.poster} brandSettings={state.brandSettings} />
                    <div>
                      <p className="font-display text-sm font-bold text-slate-900 dark:text-white">{item.styleName}</p>
                      <p className="font-mono text-[11px] text-orange-600 dark:text-orange-400">
                        Font: {item.typography.fontFamily}
                      </p>
                      <p className="mt-1 text-[11px] leading-snug text-slate-500">{item.typography.rationale}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDirectorStyle(item.styleId);
                      commitDraft(item.poster);
                      setQcReport(item.poster.qualityReport);
                      setExploreComparisons(null);
                      onToast(`Loaded "${item.styleName}" into Studio.`);
                    }}
                    className="w-full rounded-lg bg-[#F97316] px-3 py-2 text-xs font-bold text-white hover:bg-orange-600"
                  >
                    Apply {item.styleName}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Paid Image Consent Modal */}
      {consentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#15171C]">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Confirm Paid AI Image Generation
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Paid AI image generation is disabled by default in Brand Settings. Calling{' '}
                  <span className="font-mono font-semibold">{consentModal.modelLabel}</span> incurs an estimated cost of{' '}
                  <span className="font-mono font-bold text-[#F97316]">~₹{consentModal.costInr.toFixed(2)}</span> unless an
                  exact cached backdrop already exists (₹0).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConsentModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:border-white/15 dark:text-slate-300"
              >
                Cancel (Keep ₹0 Template)
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = consentModal.action;
                  setConsentModal(null);
                  if (action === 'director') runCreativeDirector(true);
                  else handleGenerateAiBackground(true);
                }}
                className="rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-white hover:bg-orange-600"
              >
                Authorize Paid Call
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Studio Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-white/15 dark:text-slate-200"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-white/15 dark:text-slate-200"
          >
            <Redo2 className="h-3.5 w-3.5" /> Redo
          </button>

          <select
            value={activeStyleId}
            onChange={(e) => applyArtDirection(e.target.value as UniversalDesignStyleId)}
            aria-label="Universal Design Style"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 dark:border-white/15 dark:bg-[#101114] dark:text-white"
          >
            {ART_STYLE_LIST.map((s) => (
              <option key={s.id} value={s.id}>
                {s.indexLabel}. {s.name}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/15 dark:bg-[#101114]">
            {(['1080x1080', '1080x1350', '1080x1920', '1200x628', '1920x1080'] as PosterSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() =>
                  commitDraft((prev) => ({
                    ...prev,
                    size: sz,
                    formatType: sz === '1200x628' || sz === '1920x1080' ? 'banner' : prev.formatType,
                    elements: elementsForArtDirection(
                      normalizeDesignStyleId(prev.artDirection),
                      sz,
                      prev.productImages.length > 0 && imageSourceMode !== 'ai-generated'
                    ),
                  }))
                }
                className={`rounded-md px-2 py-1 font-mono text-[11px] font-medium ${
                  draft.size === sz
                    ? 'bg-[#F97316] text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/15 dark:bg-[#101114]">
            <button
              type="button"
              onClick={() => setPreviewMode('studio')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                previewMode === 'studio' ? 'bg-white text-slate-900 shadow-xs dark:bg-white/10 dark:text-white' : 'text-slate-500'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('mobile')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                previewMode === 'mobile' ? 'bg-white text-slate-900 shadow-xs dark:bg-white/10 dark:text-white' : 'text-slate-500'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Mobile
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunQualityControl}
            disabled={busy !== null}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            {busy === 'qc' ? 'Checking...' : 'Check Quality'}
          </button>
          <button
            type="button"
            onClick={() => handleSavePoster()}
            disabled={busy !== null}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
          >
            <Save className="h-3.5 w-3.5" />
            {busy === 'save' ? 'Saving...' : 'Save Revision'}
          </button>
          <button
            type="button"
            onClick={() => handleExportImage('png')}
            disabled={busy !== null}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={() => handleExportImage('jpg-hq')}
            disabled={busy !== null}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
          >
            JPG HQ
          </button>
          <button
            type="button"
            onClick={() => handleExportImage('jpg-compact')}
            disabled={busy !== null}
            title="WhatsApp-optimized JPG under 500 KB"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
          >
            JPG &lt;500KB
          </button>
          <button
            type="button"
            onClick={handleExportProjectJson}
            title="Export editable project JSON"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
          >
            <FileJson className="h-3.5 w-3.5" /> JSON
          </button>
          {draft.campaignId && (
            <button
              type="button"
              onClick={handleSubmitCampaignForApproval}
              disabled={busy !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
            >
              <Send className="h-3.5 w-3.5" />
              Approval
            </button>
          )}
        </div>
      </div>

      {/* Main Editor 3-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C] lg:col-span-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Layers className="h-4 w-4 text-orange-500" />
                Editable Copy & Verified Labels
              </h3>
              <button
                type="button"
                onClick={() => runCreativeDirector(false)}
                disabled={busy !== null}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:underline dark:text-orange-400"
              >
                <RefreshCw className="h-3 w-3" /> Regenerate Copy
              </button>
            </div>
            <input
              value={draft.headline}
              onChange={(e) => commitDraft({ ...draft, headline: e.target.value })}
              placeholder="Poster Headline"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
            <input
              value={draft.subheadline}
              onChange={(e) => commitDraft({ ...draft, subheadline: e.target.value })}
              placeholder="Subheadline / Store Area"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
            <textarea
              rows={2}
              value={draft.bodyText}
              onChange={(e) => commitDraft({ ...draft, bodyText: e.target.value })}
              placeholder="Body description"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={draft.offerLabel}
                onChange={(e) => commitDraft({ ...draft, offerLabel: e.target.value })}
                placeholder="Verified Offer"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              />
              <input
                value={draft.priceText}
                onChange={(e) => commitDraft({ ...draft, priceText: e.target.value })}
                placeholder="₹95 (MRP ₹110) / 1 kg"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={draft.ctaText}
                onChange={(e) => commitDraft({ ...draft, ctaText: e.target.value })}
                placeholder="CTA Button"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              />
              <input
                value={draft.deliveryBadge}
                onChange={(e) => commitDraft({ ...draft, deliveryBadge: e.target.value })}
                placeholder="Delivery Badge"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Palette className="h-4 w-4 text-orange-500" />
                Typography, Framing & Brand Logo
              </h3>
              <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-orange-600 hover:underline dark:text-orange-400">
                <Upload className="h-3 w-3" /> Upload Store Logo
                <input type="file" accept="image/*" onChange={handleUploadStoreLogo} className="hidden" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={draft.backgroundColor}
                  onChange={(e) => commitDraft({ ...draft, backgroundColor: e.target.value, gradientCss: undefined })}
                  className="h-7 w-7 cursor-pointer rounded border border-slate-200"
                />
                <span>Canvas</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) => commitDraft({ ...draft, accentColor: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded border border-slate-200"
                />
                <span>Accent</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={draft.textColor}
                  onChange={(e) => commitDraft({ ...draft, textColor: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded border border-slate-200"
                />
                <span>Text</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={draft.fontFamily}
                onChange={(e) =>
                  commitDraft({
                    ...draft,
                    fontFamily: e.target.value as PosterDesign['fontFamily'],
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Barlow Condensed">Barlow Condensed (Ad Display)</option>
                <option value="DM Sans">DM Sans (Minimalist)</option>
                <option value="Playfair Display">Playfair Display (Editorial)</option>
                <option value="Cormorant Garamond">Cormorant Garamond (Victorian)</option>
                <option value="Bricolage Grotesque">Bricolage Grotesque (Expressive)</option>
                <option value="Fredoka">Fredoka (Clay Rounded)</option>
                <option value="Silkscreen">Silkscreen (Pixel 16-bit)</option>
                <option value="Kalam">Kalam (Handwritten Hindi/EN)</option>
                <option value="Noto Sans Devanagari">Noto Sans Devanagari (Hindi Sans)</option>
                <option value="Noto Serif Devanagari">Noto Serif Devanagari (Hindi Serif)</option>
              </select>
              <select
                value={draft.productFrameMode || 'pedestal-hero'}
                onChange={(e) =>
                  commitDraft({
                    ...draft,
                    productFrameMode: e.target.value as ProductFrameMode,
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
              >
                <option value="pedestal-hero">3D Pedestal Hero</option>
                <option value="floating-cutout">Floating Showcase</option>
                <option value="studio-card">Studio Frame</option>
                <option value="minimal-clean">Minimal Cutout</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/5">
              <div className="min-w-0">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Rec: {typoRec.fontFamily}
                </span>
                <p className="truncate text-slate-500">{typoRec.rationale}</p>
              </div>
              {draft.fontFamily !== typoRec.fontFamily && (
                <button
                  type="button"
                  onClick={() => commitDraft({ ...draft, fontFamily: typoRec.fontFamily })}
                  className="shrink-0 font-semibold text-[#F97316] hover:underline"
                >
                  Apply
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draft.showPodium}
                  onChange={(e) => commitDraft({ ...draft, showPodium: e.target.checked })}
                  className="h-4 w-4 accent-[#F97316]"
                />
                3D Podium
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draft.showLogo}
                  onChange={(e) => commitDraft({ ...draft, showLogo: e.target.checked })}
                  className="h-4 w-4 accent-[#F97316]"
                />
                Balaji Logo
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={Boolean(draft.knockoutWhiteBg)}
                  onChange={(e) => commitDraft({ ...draft, knockoutWhiteBg: e.target.checked })}
                  className="h-4 w-4 accent-[#F97316]"
                />
                Blend White BG
              </label>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <ImagePlus className="h-4 w-4 text-orange-500" />
                Catalog Photos (Up to 3)
              </h3>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowSupabaseImages(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
                >
                  <Database className="h-3.5 w-3.5" />
                  Supabase
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-slate-600 hover:underline dark:text-slate-300">
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                  <input type="file" accept="image/*" onChange={handleUploadProductPhoto} className="hidden" />
                </label>
              </div>
            </div>
            <input
              type="search"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search grocery products..."
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
            <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto">
              {filteredCatalog.slice(0, 12).map((prod) => {
                const active = draft.productImages.some((p) => p.productId === prod.id);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => handleProductToggle(prod)}
                    className={`flex items-center gap-2 rounded-lg border p-2 text-left text-xs transition-colors ${
                      active
                        ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
                    } ${!prod.inStock ? 'opacity-50' : ''}`}
                  >
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded bg-white object-contain p-0.5"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-white">{prod.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {prod.inStock ? `₹${prod.price}` : 'Out of stock'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional AI Background Generator */}
          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Sparkles className="h-4 w-4 text-orange-500" />
                AI Backdrop ({selectedImageModelInfo.label})
              </h3>
              <span className="font-mono text-[10px] text-slate-500">
                {state.brandSettings.enablePaidImageGen ? 'Paid Enabled' : 'Consent Required'}
              </span>
            </div>
            <textarea
              rows={2}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleGenerateAiBackground(false)}
                disabled={busy !== null}
                className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
              >
                {busy === 'ai-bg' ? 'Generating...' : 'Regenerate AI Backdrop'}
              </button>
              {draft.backgroundImageUrl && (
                <button
                  type="button"
                  onClick={() => commitDraft({ ...draft, backgroundImageUrl: undefined })}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 dark:border-white/15 dark:text-slate-300"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Center Live Interactive Canvas */}
        <div className="flex flex-col items-center justify-start rounded-xl border border-slate-200 bg-slate-100/70 p-4 dark:border-white/10 dark:bg-[#0B0C0E] sm:p-6 lg:col-span-5">
          <div className="mb-3 flex w-full items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Drag any layer directly on canvas</span>
            <span className="font-mono">
              {draft.size} · {draft.modelInfo?.mode === 'ai-assisted' ? draft.modelInfo.imageModel : 'Design System (₹0)'}
            </span>
          </div>

          {draft.carouselSlides && draft.carouselSlides.length > 0 && (
            <div className="mb-3 flex w-full flex-wrap items-center justify-center gap-1.5">
              {draft.carouselSlides.map((sl, idx) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => setActiveSlideIdx(idx)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    activeSlideIdx === idx
                      ? 'border-[#F97316] bg-[#F97316] text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:bg-[#15171C] dark:text-slate-300'
                  }`}
                >
                  Slide {sl.order}
                </button>
              ))}
            </div>
          )}

          <div
            className={
              previewMode === 'mobile'
                ? 'w-full max-w-[340px] rounded-[28px] border-[6px] border-slate-900 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-[#15171C]'
                : draft.size === '1200x628' || draft.size === '1920x1080'
                  ? 'w-full max-w-[540px]'
                  : 'w-full max-w-[460px]'
            }
          >
            {previewMode === 'mobile' && (
              <div className="mb-2 flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>{state.brandSettings.storeName}</span>
                <span>Sponsored · Local</span>
              </div>
            )}

            <PosterCanvas
              poster={draft}
              brandSettings={state.brandSettings}
              interactive
              selectedElId={selectedElId}
              onSelectElement={setSelectedElId}
              onStartDrag={startDrag}
              onPointerMove={handleCanvasPointerMove}
              onStopDrag={stopDrag}
              canvasRef={canvasRef}
              scale={previewMode === 'mobile' ? 0.85 : 1}
              slideOverride={activeSlide}
            />
          </div>

          {/* Quality Control Inspection Summary */}
          {qcReport && (
            <div className="mt-4 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-[#15171C]">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  Creative Quality Inspection
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {qcReport.autoRepairedCount > 0 ? `${qcReport.autoRepairedCount} auto-repaired` : 'All clear'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {qcReport.checks.map((c) => (
                  <div
                    key={c.dimension}
                    className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1 dark:border-white/5"
                  >
                    <span className="truncate text-slate-700 dark:text-slate-300">{c.dimension}</span>
                    <span
                      className={`shrink-0 font-mono text-[10px] font-semibold uppercase ${
                        c.status === 'pass'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : c.status === 'repaired'
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Panel: Element Placement, Project JSON, Revisions & Saved Posters */}
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C] lg:col-span-3">
          <div>
            <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Move className="h-4 w-4 text-orange-500" />
              Element Placement & Size
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">Select a layer to adjust coordinates or visibility</p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {draft.elements.map((el) => (
              <button
                key={el.id}
                type="button"
                onClick={() => setSelectedElId(el.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  selectedElId === el.id
                    ? 'bg-[#F97316] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                {el.label}
              </button>
            ))}
          </div>

          {selectedEl && (
            <div className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">{selectedEl.label}</span>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={selectedEl.visible}
                    onChange={(e) => updateElement(selectedEl.id, { visible: e.target.checked })}
                    className="accent-[#F97316]"
                  />
                  Visible
                </label>
              </div>
              <div className="space-y-2 text-xs">
                <label className="block">
                  <span className="flex justify-between text-[11px] text-slate-500">
                    <span>Horizontal (X)</span>
                    <span className="font-mono tabular-nums">{selectedEl.x}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    value={selectedEl.x}
                    onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })}
                    className="w-full accent-[#F97316]"
                  />
                </label>
                <label className="block">
                  <span className="flex justify-between text-[11px] text-slate-500">
                    <span>Vertical (Y)</span>
                    <span className="font-mono tabular-nums">{selectedEl.y}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    value={selectedEl.y}
                    onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })}
                    className="w-full accent-[#F97316]"
                  />
                </label>
                <label className="block">
                  <span className="flex justify-between text-[11px] text-slate-500">
                    <span>Width</span>
                    <span className="font-mono tabular-nums">{selectedEl.width}%</span>
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={94}
                    value={selectedEl.width}
                    onChange={(e) => updateElement(selectedEl.id, { width: Number(e.target.value) })}
                    className="w-full accent-[#F97316]"
                  />
                </label>
                {typeof selectedEl.fontSize === 'number' && (
                  <label className="block">
                    <span className="flex justify-between text-[11px] text-slate-500">
                      <span>Font Scale</span>
                      <span className="font-mono tabular-nums">{selectedEl.fontSize}px</span>
                    </span>
                    <input
                      type="range"
                      min={12}
                      max={64}
                      value={selectedEl.fontSize}
                      onChange={(e) => updateElement(selectedEl.id, { fontSize: Number(e.target.value) })}
                      className="w-full accent-[#F97316]"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Revision History */}
          {draft.revisions && draft.revisions.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <History className="h-3.5 w-3.5 text-orange-500" />
                Revision History ({draft.revisions.length})
              </h4>
              <div className="max-h-32 space-y-1.5 overflow-y-auto">
                {draft.revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] dark:border-white/10"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">{rev.label}</p>
                      <p className="truncate text-slate-500">{rev.headline}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreRevision(rev)}
                      className="shrink-0 font-semibold text-orange-600 hover:underline dark:text-orange-400"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Switch Saved Poster Drafts + Import Project JSON */}
          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Saved Posters ({state.posters.length})
              </h4>
              <label className="cursor-pointer text-[11px] font-semibold text-orange-600 hover:underline dark:text-orange-400">
                Import JSON
                <input type="file" accept=".json,application/json" onChange={handleImportProjectJson} className="hidden" />
              </label>
            </div>
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {state.posters.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    commitDraft(p);
                    setQcReport(p.qualityReport);
                    onSelectPoster(p.id);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs ${
                    draft.id === p.id
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/15'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-white">{p.title}</p>
                    <p className="font-mono text-[11px] text-slate-500">{p.size}</p>
                  </div>
                  {draft.id === p.id && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-orange-500" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <SupabaseImageModal
        open={showSupabaseImages}
        defaultBucket={state.supabaseConfig.productImagesBucket || 'products'}
        onClose={() => setShowSupabaseImages(false)}
        onSelectImage={handleSelectSupabaseImage}
        onGoToIntegrations={onNavigateIntegrations}
        title="Fetch Product Image from Supabase"
      />
    </div>
  );
}
