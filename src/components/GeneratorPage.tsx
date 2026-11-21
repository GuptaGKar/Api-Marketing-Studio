import React, { useState } from 'react';
import { Check, Layers, RefreshCw, Send, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { AI_PROVIDER_OPTIONS, ART_STYLE_LIST, normalizeDesignStyleId } from '../lib/posterStyles';
import type {
  AiImageProviderId,
  CampaignRecord,
  CreativeArtStyleId,
  ImageSourceMode,
  LanguageOption,
  PlatformId,
  PosterDesign,
  PosterFormatType,
  PosterSize,
  PosterTemplateId,
  ProductItem,
  StudioStatePayload,
  StyleFusionConfig,
  UniversalDesignStyleId,
} from '../types/studio';

interface GeneratorPageProps {
  state: StudioStatePayload;
  preselectedProductIds?: string[];
  onCampaignGenerated: (campaign: CampaignRecord, poster: PosterDesign) => void;
  onOpenPosterInStudio: (posterId: string) => void;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const OBJECTIVES = [
  'Home Delivery Awareness',
  'Weekly Grocery Essentials',
  'Weekend Special Offers',
  'New Product Arrival',
  'Festival Grocery Shopping',
  'Customer Appreciation',
];

const FORMATS = [
  'Instagram feed post',
  'Facebook feed post',
  'Instagram Story graphic',
  'WhatsApp Status graphic',
  'Carousel',
  'Facebook / Web Banner Ad',
  'Reel concept',
  'Promotional video',
  'Product advertisement',
  'Festival promotion',
  'Customer education post',
  'Home-delivery awareness post',
];

export function GeneratorPage({
  state,
  preselectedProductIds,
  onCampaignGenerated,
  onOpenPosterInStudio,
  onRefreshState,
  onToast,
}: GeneratorPageProps) {
  const [objective, setObjective] = useState('Home Delivery Awareness');
  const [brief, setBrief] = useState('Create an attractive advertisement for grocery home delivery.');
  const [artDirection, setArtDirection] = useState<CreativeArtStyleId>('auto');
  const [fusionSecondaryStyle, setFusionSecondaryStyle] = useState<'' | UniversalDesignStyleId>('');
  const [imageSourceMode, setImageSourceMode] = useState<ImageSourceMode>(
    state.brandSettings.defaultImageSourceMode || 'auto'
  );
  const [aiProvider, setAiProvider] = useState<AiImageProviderId>(
    state.brandSettings.preferredImageProvider || 'auto'
  );
  const [platform, setPlatform] = useState<PlatformId>('instagram');
  const [targetPlatforms, setTargetPlatforms] = useState<PlatformId[]>(['instagram', 'facebook']);
  const [targetAudience, setTargetAudience] = useState('Nearby families, homemakers, and working professionals within 3 km');
  const [language, setLanguage] = useState<LanguageOption>('Hinglish');
  const [tone, setTone] = useState('Warm, neighborhood-trusted, clear value');
  const [deliveryArea, setDeliveryArea] = useState(state.brandSettings.serviceableAreas.join(', '));
  const [style, setStyle] = useState('Quick-commerce clean bold');
  const [format, setFormat] = useState('Instagram feed post');
  const [posterSize, setPosterSize] = useState<PosterSize>('1080x1080');
  const [templateId, setTemplateId] = useState<PosterTemplateId>('home-delivery');
  const [verifiedOffer, setVerifiedOffer] = useState('Free Home Delivery on Orders Above ₹299');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(
    preselectedProductIds && preselectedProductIds.length > 0
      ? preselectedProductIds
      : state.products.filter((p) => p.inStock).slice(0, 1).map((p) => p.id)
  );

  const [generating, setGenerating] = useState(false);
  const [regenField, setRegenField] = useState<string | null>(null);
  const [latestCampaign, setLatestCampaign] = useState<CampaignRecord | null>(null);
  const [latestPoster, setLatestPoster] = useState<PosterDesign | null>(null);

  const inStockProducts = state.products.filter((p) => p.active && p.inStock && p.stockQty > 0);

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleTargetPlatform = (plat: PlatformId) => {
    setTargetPlatforms((prev) => (prev.includes(plat) ? prev.filter((p) => p !== plat) : [...prev, plat]));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const formatType: PosterFormatType =
        format === 'Carousel'
          ? 'carousel'
          : posterSize === '1200x628' || posterSize === '1920x1080' || format.toLowerCase().includes('banner')
            ? 'banner'
            : posterSize === '1080x1920'
              ? 'story-status'
              : posterSize === '1080x1350'
                ? 'portrait-ad'
                : 'poster';

      const styleFusion: StyleFusionConfig | undefined =
        artDirection !== 'auto' && fusionSecondaryStyle && fusionSecondaryStyle !== normalizeDesignStyleId(artDirection)
          ? {
              primaryStyle: normalizeDesignStyleId(artDirection),
              secondaryStyles: [fusionSecondaryStyle],
            }
          : undefined;

      const res = await apiFetch<{ campaign: CampaignRecord; poster: PosterDesign }>('/api/ai/generate-campaign', {
        method: 'POST',
        body: JSON.stringify({
          objective,
          brief,
          artDirection,
          styleFusion,
          imageSourceMode,
          aiProvider,
          formatType,
          platform,
          targetPlatforms: targetPlatforms.length > 0 ? targetPlatforms : [platform],
          targetAudience,
          language,
          tone,
          deliveryArea,
          style,
          format,
          posterSize,
          templateId,
          verifiedOffer,
          productIds: imageSourceMode === 'ai-generated' ? [] : selectedProductIds,
        }),
      });
      setLatestCampaign(res.campaign);
      setLatestPoster(res.poster);
      onCampaignGenerated(res.campaign, res.poster);
      await onRefreshState();
      onToast('Campaign copy and agency-directed poster generated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Generation failed.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateElement = async (
    element: 'headline' | 'caption' | 'hashtags' | 'callToAction' | 'imageGenerationPrompt' | 'reelScript'
  ) => {
    if (!latestCampaign) return;
    setRegenField(element);
    try {
      const res = await apiFetch<{ campaign: CampaignRecord }>('/api/ai/regenerate-element', {
        method: 'POST',
        body: JSON.stringify({ campaignId: latestCampaign.id, element }),
      });
      setLatestCampaign(res.campaign);
      await onRefreshState();
      onToast(`Regenerated ${element} without overwriting the campaign.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not regenerate element.', 'error');
    } finally {
      setRegenField(null);
    }
  };

  const applyAlternative = async (alt: { headline: string; caption: string; callToAction: string }) => {
    if (!latestCampaign) return;
    try {
      const res = await apiFetch<{ campaign: CampaignRecord }>(`/api/campaigns/${latestCampaign.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          generatedContent: {
            ...latestCampaign.generatedContent,
            headline: alt.headline,
            caption: alt.caption,
            callToAction: alt.callToAction,
          },
        }),
      });
      setLatestCampaign(res.campaign);
      await onRefreshState();
      onToast('Applied alternative version.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const submitForReview = async () => {
    if (!latestCampaign) return;
    try {
      const res = await apiFetch<{ campaign: CampaignRecord }>(`/api/campaigns/${latestCampaign.id}/submit-review`, {
        method: 'POST',
      });
      setLatestCampaign(res.campaign);
      await onRefreshState();
      onToast('Submitted to Approval Center.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Submit failed.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Configuration Form */}
      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C] lg:col-span-5"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            AI Campaign Brief
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Model: <span className="font-mono">{state.brandSettings.textModel}</span> · Grounded in verified catalog stock
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Creative Prompt / Campaign Request
          </label>
          <textarea
            rows={2}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="e.g., Create an attractive advertisement for grocery home delivery."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Campaign Objective
            </label>
            <select
              value={objective}
              onChange={(e) => {
                setObjective(e.target.value);
                if (e.target.value.includes('Home Delivery')) setTemplateId('home-delivery');
                else if (e.target.value.includes('Festival')) setTemplateId('festival-shopping');
                else if (e.target.value.includes('Weekend')) setTemplateId('weekend-offers');
                else if (e.target.value.includes('Weekly')) setTemplateId('weekly-essentials');
                else if (e.target.value.includes('New Product')) setTemplateId('new-arrival');
                else setTemplateId('customer-appreciation');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              {OBJECTIVES.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Design Style (12 Universal Styles)
            </label>
            <select
              value={artDirection}
              onChange={(e) => {
                const next = e.target.value as CreativeArtStyleId;
                setArtDirection(next);
                if (next === 'auto') setFusionSecondaryStyle('');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              <option value="auto">Auto Style (Smart Creative Match)</option>
              {ART_STYLE_LIST.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.indexLabel}. {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Image Source Mode
            </label>
            <select
              value={imageSourceMode}
              onChange={(e) => setImageSourceMode(e.target.value as ImageSourceMode)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              <option value="auto">Auto Smart Mix</option>
              <option value="hybrid">Hybrid (Products + Art)</option>
              <option value="product-catalog">Catalog Photos Only</option>
              <option value="ai-generated">Pure Conceptual (No SKUs)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              AI Image Provider
            </label>
            <select
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value as AiImageProviderId)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              {AI_PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.id === 'auto'
                    ? 'Auto (OpenRouter Qwen -> Gemini)'
                    : opt.id === 'openrouter'
                      ? 'OpenRouter (Qwen 2.1 Turbo)'
                      : opt.id === 'qwen'
                        ? 'DashScope (Qwen Direct)'
                        : 'Google Gemini'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Style Fusion (Optional)
            </label>
            <select
              value={fusionSecondaryStyle}
              disabled={artDirection === 'auto'}
              onChange={(e) => setFusionSecondaryStyle(e.target.value as '' | UniversalDesignStyleId)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs disabled:opacity-50 dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              <option value="">None (Pure Style)</option>
              {ART_STYLE_LIST.filter((s) => s.id !== artDirection).map((s) => (
                <option key={s.id} value={s.id}>
                  + {s.shortName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Language
          </label>
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/15 dark:bg-[#101114]">
            {(['Hindi', 'Hinglish', 'English'] as LanguageOption[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  language === lang
                    ? 'bg-[#F97316] text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Content Format
            </label>
            <select
              value={format}
              onChange={(e) => {
                const nextFmt = e.target.value;
                setFormat(nextFmt);
                if (nextFmt.includes('Banner')) setPosterSize('1200x628');
                else if (nextFmt.includes('Story') || nextFmt.includes('Status')) setPosterSize('1080x1920');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Poster Dimensions
            </label>
            <select
              value={posterSize}
              onChange={(e) => setPosterSize(e.target.value as PosterSize)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            >
              <option value="1080x1080">Square Feed (1080×1080)</option>
              <option value="1080x1350">Portrait Ad (1080×1350)</option>
              <option value="1080x1920">Story / Status (1080×1920)</option>
              <option value="1200x628">Facebook / Web Banner (1200×628)</option>
              <option value="1920x1080">Widescreen Hero (1920×1080)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Target Publishing Platforms
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['instagram', 'Instagram'],
                ['facebook', 'Facebook'],
                ['whatsapp', 'WhatsApp Status'],
                ['google_business', 'Google Business'],
              ] as Array<[PlatformId, string]>
            ).map(([pid, label]) => {
              const active = targetPlatforms.includes(pid);
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    toggleTargetPlatform(pid);
                    setPlatform(pid);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300'
                      : 'border-slate-200 text-slate-600 dark:border-white/15 dark:text-slate-300'
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Verified Offer / Price Hook
          </label>
          <input
            value={verifiedOffer}
            onChange={(e) => setVerifiedOffer(e.target.value)}
            placeholder="e.g., Free delivery above ₹299"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Target Audience
            </label>
            <input
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Delivery Area
            </label>
            <input
              value={deliveryArea}
              onChange={(e) => setDeliveryArea(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tone
            </label>
            <input
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Visual Style
            </label>
            <input
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
        </div>

        {/* Verified In-Stock Catalog Picker (optional in Pure AI Conceptual mode) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {imageSourceMode === 'ai-generated'
                ? 'Conceptual Visual Mode Active (Product SKUs skipped)'
                : `Select Verified In-Stock Products (${selectedProductIds.length} selected)`}
            </label>
            <span className="text-[11px] text-slate-400">
              {imageSourceMode === 'ai-generated' ? 'Switch mode to attach SKUs' : 'Out-of-stock SKUs hidden'}
            </span>
          </div>
          {imageSourceMode !== 'ai-generated' && (
            <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-white/15">
              {inStockProducts.map((p: ProductItem) => {
                const checked = selectedProductIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-md p-2 text-xs transition-colors ${
                      checked ? 'bg-orange-50 dark:bg-orange-500/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProduct(p.id)}
                      className="h-4 w-4 accent-[#F97316]"
                    />
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 rounded object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900 dark:text-white">{p.name}</p>
                      <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        ₹{p.price} / {p.unit} · Stock: {p.stockQty}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={generating}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#F97316] px-4 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
          {generating ? 'Generating Campaign...' : 'Generate Campaign & Poster'}
        </button>
      </form>

      {/* Generated Output Column */}
      <div className="space-y-6 lg:col-span-7">
        {!latestCampaign ? (
          <div className="flex min-h-[460px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center dark:border-white/10 dark:bg-[#15171C]">
            <Sparkles className="mb-3 h-8 w-8 text-orange-500" />
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Ready to generate your next Balaji Provision Store campaign
            </h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Choose an objective like &ldquo;Home Delivery Awareness&rdquo;, pick any of the 12 Universal Design Styles, and click Generate for Hindi/Hinglish copy, an editable multi-format visual, and UTM tracking.
            </p>
          </div>
        ) : (
          <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
              <div>
                <p className="text-xs font-medium text-orange-600 dark:text-orange-400">
                  {latestCampaign.language} · {latestCampaign.format}
                  {latestPoster ? ` · ${latestPoster.artDirection} · ${latestPoster.fontFamily} · ${latestPoster.size}` : ''}
                  {latestPoster?.carouselSlides?.length ? ` · ${latestPoster.carouselSlides.length} Slides` : ''}
                  {' · '}Version {latestCampaign.versionHash}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {latestCampaign.title}
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {latestPoster && (
                  <button
                    type="button"
                    onClick={() => onOpenPosterInStudio(latestPoster.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Edit in Poster Studio
                  </button>
                )}
                <button
                  type="button"
                  onClick={submitForReview}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit for Approval
                </button>
              </div>
            </div>

            <GeneratedField
              label="Catchy Headline"
              value={latestCampaign.generatedContent.headline}
              loading={regenField === 'headline'}
              onRegenerate={() => handleRegenerateElement('headline')}
            />
            <GeneratedField
              label="Caption"
              value={latestCampaign.generatedContent.caption}
              loading={regenField === 'caption'}
              onRegenerate={() => handleRegenerateElement('caption')}
            />
            <GeneratedField
              label="Call to Action"
              value={latestCampaign.generatedContent.callToAction}
              loading={regenField === 'callToAction'}
              onRegenerate={() => handleRegenerateElement('callToAction')}
            />
            <GeneratedField
              label="Hashtags"
              value={latestCampaign.generatedContent.hashtags.join(' ')}
              loading={regenField === 'hashtags'}
              onRegenerate={() => handleRegenerateElement('hashtags')}
            />
            <GeneratedField
              label="Visual Layout & Creative Direction"
              value={`${latestCampaign.generatedContent.creativeDescription}\nLayout: ${latestCampaign.generatedContent.visualLayoutRecommendation}\nSuggested Schedule: ${latestCampaign.generatedContent.suggestedSchedule}`}
            />
            <GeneratedField
              label="Clean Background Image Prompt (No Text/Logos)"
              value={latestCampaign.generatedContent.imageGenerationPrompt}
              loading={regenField === 'imageGenerationPrompt'}
              onRegenerate={() => handleRegenerateElement('imageGenerationPrompt')}
            />

            {latestCampaign.generatedContent.whatsappCaption && (
              <GeneratedField
                label="WhatsApp Status & Broadcast Copy"
                value={latestCampaign.generatedContent.whatsappCaption}
              />
            )}

            {latestCampaign.generatedContent.facebookDescription && (
              <GeneratedField
                label="Facebook Page Post Copy"
                value={latestCampaign.generatedContent.facebookDescription}
              />
            )}

            {latestCampaign.generatedContent.reelScript && (
              <GeneratedField
                label="Reel Script"
                value={latestCampaign.generatedContent.reelScript}
                loading={regenField === 'reelScript'}
                onRegenerate={() => handleRegenerateElement('reelScript')}
              />
            )}

            {latestCampaign.generatedContent.reelVoiceoverScript && (
              <GeneratedField
                label="Reel Voice-Over Script"
                value={latestCampaign.generatedContent.reelVoiceoverScript}
              />
            )}

            {latestCampaign.generatedContent.alternatives?.length > 0 && (
              <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Alternative Copy Versions
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  {latestCampaign.generatedContent.alternatives.map((alt, i) => (
                    <div
                      key={i}
                      className="flex flex-col justify-between rounded-lg border border-slate-200 p-3 dark:border-white/10"
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                          {alt.versionName}
                        </p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{alt.headline}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">{alt.caption}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyAlternative(alt)}
                        className="mt-3 self-start text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
                      >
                        Use This Version
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function GeneratedField({
  label,
  value,
  loading,
  onRegenerate,
}: {
  label: string;
  value: string;
  loading?: boolean;
  onRegenerate?: () => void;
}) {
  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 p-3.5 dark:border-white/10">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</span>
        {onRegenerate && (
          <button
            type="button"
            disabled={loading}
            onClick={onRegenerate}
            className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 hover:underline disabled:opacity-50 dark:text-orange-400"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Regenerating...' : 'Regenerate'}
          </button>
        )}
      </div>
      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}
