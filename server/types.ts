export type WorkflowState =
  | 'DRAFT'
  | 'GENERATED'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHING'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'CHANGES_REQUESTED'
  | 'FAILED'
  | 'CANCELLED';

export type LanguageOption = 'Hindi' | 'Hinglish' | 'English';
export type PlatformId = 'instagram' | 'facebook' | 'whatsapp' | 'google_business' | 'download_only';
export type PosterSize = '1080x1080' | '1080x1350' | '1080x1920' | '1200x628' | '1920x1080';
export type PosterFormatType =
  | 'poster'
  | 'portrait-ad'
  | 'story-status'
  | 'banner'
  | 'landscape-ad'
  | 'carousel'
  | 'flyer';

export type PosterTemplateId =
  | 'home-delivery'
  | 'weekly-essentials'
  | 'weekend-offers'
  | 'new-arrival'
  | 'festival-shopping'
  | 'customer-appreciation';

export type UniversalDesignStyleId =
  | 'minimalism'
  | 'maximalism'
  | 'surrealism'
  | 'swiss-design'
  | 'editorial-design'
  | 'pixel-art'
  | 'clay-style'
  | 'pop-art'
  | 'retro-design'
  | 'vector-art'
  | 'handwritten-design'
  | 'victorian-style';

export type LegacyGroceryStyleId =
  | 'premium-orange-podium'
  | 'cinematic-grocery-photo'
  | 'modern-minimalist-ad'
  | 'floating-product-showcase'
  | 'premium-festival-campaign'
  | 'clean-lifestyle-ad'
  | 'grocery-basket-hero'
  | 'bold-typography-ad'
  | 'luxury-dark-orange'
  | 'family-convenience'
  | 'weekend-promo'
  | 'modern-3d-ecommerce';

export type CreativeArtStyleId = 'auto' | UniversalDesignStyleId | LegacyGroceryStyleId;

export type ImageSourceMode = 'auto' | 'ai-generated' | 'product-catalog' | 'hybrid';
export type AiImageProviderId = 'auto' | 'qwen' | 'gemini' | 'openrouter';
export type DashScopeRegion = 'intl' | 'cn' | 'us' | 'custom';

export interface StyleFusionConfig {
  primaryStyle: UniversalDesignStyleId;
  secondaryStyles: UniversalDesignStyleId[];
  weights?: number[];
}

export interface SavedStylePreset {
  id: string;
  name: string;
  primaryStyle: UniversalDesignStyleId;
  secondaryStyles: UniversalDesignStyleId[];
  imageSourceMode: ImageSourceMode;
  preferredProvider: AiImageProviderId;
  primaryColor?: string;
  accentColor?: string;
  fontFamily?: PosterDesign['fontFamily'];
  notes?: string;
  createdAt: string;
}

export interface PosterSlide {
  id: string;
  order: number;
  headline: string;
  subheadline: string;
  bodyText: string;
  offerLabel?: string;
  priceText?: string;
  ctaText: string;
  backgroundImageUrl?: string;
  productImages: Array<{ productId: string; name: string; imageUrl: string; price: number; unit: string }>;
}

export type ProductFrameMode = 'pedestal-hero' | 'floating-cutout' | 'studio-card' | 'minimal-clean';

export interface QualityRubricCheck {
  dimension: string;
  score: number;
  status: 'pass' | 'repaired' | 'warning';
  note: string;
}

export interface QualityRubricReport {
  checkedAt: string;
  minScore: number;
  autoRepairedCount: number;
  repairsApplied: string[];
  checks: QualityRubricCheck[];
}

export interface PosterRevision {
  id: string;
  savedAt: string;
  label: string;
  headline: string;
  artDirection?: Exclude<CreativeArtStyleId, 'auto'>;
  snapshotJson: string;
}

export interface CachedBackgroundAsset {
  key: string;
  prompt: string;
  aspectRatio: string;
  model: string;
  provider?: AiImageProviderId;
  dataUrl: string;
  localPath?: string;
  supabasePublicUrl?: string;
  createdAt: string;
}

export interface ProductItem {
  id: string;
  sku: string;
  name: string;
  nameHindi: string;
  category: string;
  price: number;
  mrp: number;
  unit: string;
  stockQty: number;
  inStock: boolean;
  active: boolean;
  offerEligible: boolean;
  offerText: string;
  imageUrl: string;
  syncedFromSupabase: boolean;
  updatedAt: string;
}

export interface PosterElement {
  id: string;
  type: 'headline' | 'subheadline' | 'body' | 'offer' | 'price' | 'cta' | 'product' | 'podium' | 'logo' | 'delivery';
  label: string;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  width: number; // percentage 0..100
  height: number; // percentage 0..100
  fontSize?: number;
  color?: string;
  bgColor?: string;
  fontWeight?: string;
  align?: 'left' | 'center' | 'right';
  visible: boolean;
}

export interface PosterDesign {
  id: string;
  campaignId?: string;
  title: string;
  templateId: PosterTemplateId;
  artDirection?: Exclude<CreativeArtStyleId, 'auto'>;
  styleFusion?: StyleFusionConfig;
  imageSourceMode?: ImageSourceMode;
  formatType?: PosterFormatType;
  creativeBriefPrompt?: string;
  size: PosterSize;
  backgroundColor: string;
  secondaryColor: string;
  accentColor: string;
  textColor: string;
  fontFamily:
    | 'Plus Jakarta Sans'
    | 'DM Sans'
    | 'Noto Sans Devanagari'
    | 'Noto Serif Devanagari'
    | 'Barlow Condensed'
    | 'Playfair Display'
    | 'Cormorant Garamond'
    | 'Kalam'
    | 'Silkscreen'
    | 'Fredoka'
    | 'Bricolage Grotesque';
  backgroundImageUrl?: string;
  gradientCss?: string;
  headline: string;
  subheadline: string;
  bodyText: string;
  offerLabel: string;
  priceText: string;
  ctaText: string;
  deliveryBadge: string;
  storePhone: string;
  showPodium: boolean;
  showLogo: boolean;
  productFrameMode?: ProductFrameMode;
  knockoutWhiteBg?: boolean;
  productImages: Array<{ productId: string; name: string; imageUrl: string; price: number; unit: string }>;
  carouselSlides?: PosterSlide[];
  elements: PosterElement[];
  renderedPngDataUrl?: string;
  supabaseStoragePath?: string;
  supabasePublicUrl?: string;
  versionHash: string;
  isPublishedAsset: boolean;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
  publicationStatus?: 'NOT_PUBLISHED' | 'QUEUED' | 'PUBLISHED' | 'FAILED';
  modelInfo?: {
    mode: 'template-free' | 'ai-assisted' | 'ai-generated';
    aiProvider?: AiImageProviderId;
    textModel?: string;
    imageModel?: string;
    imagePrompt?: string;
    plannedCostInr?: number;
    estimatedCostInr?: number;
    cacheHit?: boolean;
    generationStatus?: 'COMPLETED' | 'FALLBACK' | 'FAILED' | 'UNCERTAIN';
  };
  qualityReport?: QualityRubricReport;
  postGenReview?: PostGenReviewReport;
  directorHistory?: DirectorMessage[];
  revisions?: PosterRevision[];
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedCampaignContent {
  headline: string;
  caption: string;
  hashtags: string[];
  callToAction: string;
  creativeDescription: string;
  visualLayoutRecommendation: string;
  imageGenerationPrompt: string;
  whatsappCaption?: string;
  facebookDescription?: string;
  reelScript?: string;
  reelVoiceoverScript?: string;
  suggestedSchedule: string;
  alternatives: Array<{
    versionName: string;
    headline: string;
    caption: string;
    callToAction: string;
  }>;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  details: string;
  versionHash?: string;
}

export interface CampaignRecord {
  id: string;
  title: string;
  objective: string;
  platform: PlatformId;
  targetPlatforms: PlatformId[];
  targetAudience: string;
  language: LanguageOption;
  tone: string;
  deliveryArea: string;
  style: string;
  format: string;
  productIds: string[];
  productPriceSnapshot: Record<string, number>;
  verifiedOffer: string;
  generatedContent: GeneratedCampaignContent;
  posterId?: string;
  reelId?: string;
  state: WorkflowState;
  versionHash: string;
  approvedVersionHash?: string;
  approvedBy?: string;
  approvedAt?: string;
  reviewerNotes?: string;
  scheduledAtUtc?: string;
  timezone: string;
  trackingSlug: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  auditTrail: AuditEntry[];
}

export type ReelVisualStyleId =
  | 'auto'
  | UniversalDesignStyleId
  | 'premium-orange-quick-commerce'
  | 'cinematic-product-showcase'
  | '3d-grocery-podium'
  | 'bold-typography-ad'
  | 'modern-minimal-grocery'
  | 'festival-special'
  | 'high-energy-promo';

export type ReelSceneType =
  | 'hook'
  | 'product-showcase'
  | 'convenience'
  | 'easy-ordering'
  | 'offer-highlight'
  | 'brand-endcard';

export type ReelMotionEffect =
  | 'pop-bounce'
  | 'zoom-burst'
  | 'parallax-pan'
  | 'float-orbit'
  | 'slide-reveal';

export type ReelTransitionType =
  | 'fade'
  | 'slide'
  | 'zoom'
  | 'cut'
  | 'wipe-left'
  | 'wipe-up'
  | 'zoom-blur'
  | 'radial';

export type ReelResolution = '1080x1920' | '720x1280' | '540x960';

export type ReelRenderStage =
  | 'idle'
  | 'planning'
  | 'assets'
  | 'voiceover'
  | 'compositing'
  | 'encoding'
  | 'completed'
  | 'failed';

export type ReelMusicTrackId =
  | 'upbeat-quick-commerce'
  | 'festive-warm'
  | 'minimal-groove'
  | 'custom'
  | 'none';

export interface ReelSubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface ReelScene {
  id: string;
  order: number;
  title: string;
  sceneType?: ReelSceneType;
  overlayText: string;
  subText: string;
  subtitleText?: string;
  voiceoverSegment?: string;
  badgeText?: string;
  durationSec: number;
  transition: ReelTransitionType;
  motionEffect?: ReelMotionEffect;
  particlesEnabled?: boolean;
  bgColor: string;
  accentColor: string;
  showPodium?: boolean;
  mediaUrl?: string;
  productId?: string;
  extraProductIds?: string[];
  extraMediaUrls?: string[];
  backdropImageUrl?: string;
}

export interface ReelProject {
  id: string;
  campaignId?: string;
  campaignType?: string;
  title: string;
  briefPrompt?: string;
  visualStyle?: ReelVisualStyleId;
  resolvedVisualStyle?: Exclude<ReelVisualStyleId, 'auto'>;
  hookLine?: string;
  voiceoverScript?: string;
  caption?: string;
  hashtags?: string[];
  language: LanguageOption;
  aspectRatio: string;
  resolution: ReelResolution;
  fps?: number;
  audioTrackName: string;
  musicTrackId?: ReelMusicTrackId;
  enableSfx?: boolean;
  enableVoiceoverTts?: boolean;
  voiceName?: 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir';
  voiceoverAudioUrl?: string;
  voiceoverDurationSec?: number;
  subtitleTimings?: ReelSubtitleCue[];
  customAudioDataUrl?: string;
  includeEndCard: boolean;
  endCardHeadline: string;
  endCardCta: string;
  scenes: ReelScene[];
  renderStatus: 'DRAFT' | 'RENDERING' | 'READY' | 'FAILED';
  renderProgress?: number;
  renderStage?: ReelRenderStage;
  renderStageMessage?: string;
  renderedVideoUrl?: string;
  renderError?: string;
  fileSizeBytes?: number;
  durationActualSec?: number;
  approvedForPublish?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  defectiveSceneIndices?: number[];
  postGenReview?: PostGenReviewReport;
  directorHistory?: DirectorMessage[];
  videoProvider?: 'openrouter' | 'local-ffmpeg';
  videoModel?: string;
  videoResolution?: string;
  videoGenerateAudio?: boolean;
  videoJobId?: string;
  videoPollingUrl?: string;
  videoJobStatus?: 'pending' | 'processing' | 'completed' | 'failed';
  videoJobCreatedAt?: string;
  videoJobCompletedAt?: string;
  videoJobError?: string;
  videoEstimatedCostUsd?: number;
  videoEstimatedCostInr?: number;
  videoActualCostUsd?: number;
  videoActualCostInr?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublishingJob {
  id: string;
  idempotencyKey: string;
  campaignId: string;
  posterId?: string;
  platform: PlatformId;
  scheduledForUtc?: string;
  status: 'QUEUED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED' | 'MANUAL_EXPORT';
  platformPostId?: string;
  permalink?: string;
  attempts: number;
  lastError?: string;
  errorCategory?: 'TRANSIENT' | 'PERMANENT' | 'NOT_CONNECTED';
  createdAt: string;
  updatedAt: string;
}

export interface TrackingLink {
  id: string;
  slug: string;
  campaignId: string;
  platform: PlatformId;
  creativeId?: string;
  destinationUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  clicks: number;
  verifiedOrders: number;
  attributedRevenueInr: number;
  createdAt: string;
}

export interface TrackingEvent {
  id: string;
  slug: string;
  campaignId: string;
  platform: PlatformId;
  eventType: 'CLICK' | 'VERIFIED_ORDER';
  orderReference?: string;
  orderAmountInr?: number;
  landingPage: string;
  userAgent: string;
  timestamp: string;
}

export interface AiUsageRecord {
  id: string;
  timestamp: string;
  provider?: AiImageProviderId | 'gemini' | 'qwen' | 'openrouter' | 'local';
  model: string;
  operation: 'campaign_text' | 'element_regen' | 'poster_image' | 'reel_script' | 'tts_audio' | 'video_generation';
  status?: 'SUCCESS' | 'FAILED' | 'CACHED' | 'UNCERTAIN';
  isRegeneration?: boolean;
  errorMessage?: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  plannedEstimatedCostInr?: number;
  campaignId?: string;
}

export interface ProviderStatRecord {
  successCount: number;
  failureCount: number;
  totalEstimatedCostInr: number;
  lastVerifiedAt?: string;
  lastStatus?: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR';
  lastMessage?: string;
  creditBalanceUsd?: number | null;
  keyLimitRemainingUsd?: number | null;
  keyLimitUsd?: number | null;
  keyUsageMonthlyUsd?: number | null;
  isFreeTier?: boolean;
}

export interface BrandSettings {
  storeName: string;
  tagline: string;
  businessDescription: string;
  logoText: string;
  logoDataUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  darkBgColor: string;
  lightBgColor: string;
  serviceableAreas: string[];
  customerOrderingUrl: string;
  androidAppUrl: string;
  whatsappNumber: string;
  storeAddress: string;
  timezone: string;
  textModel: string;
  imageModel: string;
  preferredImageProvider: AiImageProviderId;
  openRouterModel: string;
  openRouterVideoModel?: string;
  openRouterPricePerImageUsd: number;
  qwenModel: string;
  dashscopeRegion: DashScopeRegion;
  dashscopeCustomBaseUrl?: string;
  qwenPricePerImageUsd: number;
  usdToInrRate: number;
  defaultImageSourceMode: ImageSourceMode;
  generationQuality: 'cost-saving' | 'balanced' | 'high';
  maxDailyJobs: number;
  dailyBudgetInr?: number;
  monthlyBudgetInr: number;
  maxCostPerAdInr?: number;
  maxCostPerSceneInr?: number;
  maxImagesPerGeneration: number;
  maxApiRetries: number;
  maxPaidRetries?: number;
  allowAutoPremiumEscalation?: boolean;
  allowAutoMultiVariation?: boolean;
  costWarningThresholdPct: number;
  publishingFrequency: string;
  requireOwnerApproval: boolean;
  enablePaidImageGen?: boolean;
  enablePaidVideoGen: boolean;
  enablePaidWhatsAppMessaging: boolean;
  setupCompleted: boolean;
}

export interface SupabaseMappingConfig {
  url: string;
  anonKey: string;
  hasServiceRoleKey: boolean;
  productTable: string;
  idColumn: string;
  nameColumn: string;
  nameHindiColumn: string;
  categoryColumn: string;
  priceColumn: string;
  mrpColumn: string;
  unitColumn: string;
  stockColumn: string;
  activeColumn: string;
  imageColumn: string;
  productImagesBucket: string;
  productImagesFolder?: string;
  ordersTable: string;
  deliveryZonesTable: string;
  lastTestedAt?: string;
  connectionStatus: 'NOT_CONFIGURED' | 'CONNECTED' | 'ERROR';
  lastError?: string;
}

export interface MetaIntegrationState {
  connected: boolean;
  accountName?: string;
  pageId?: string;
  pageName?: string;
  instagramAccountId?: string;
  instagramUsername?: string;
  instagramAccountType?: 'BUSINESS' | 'CREATOR' | 'PERSONAL_UNSUPPORTED';
  tokenExpiresAt?: string;
  scopes: string[];
  lastError?: string;
}

export interface N8nIntegrationState {
  configured: boolean;
  webhookBaseUrl: string;
  hasSecret: boolean;
  workflows: Array<{
    key: 'daily_planning' | 'approved_scheduling' | 'scheduled_publishing' | 'analytics_sync' | 'weekly_report' | 'failed_recovery';
    name: string;
    description: string;
    enabled: boolean;
    lastTriggeredAt?: string;
    lastStatus?: 'IDLE' | 'SUCCESS' | 'ERROR' | 'NOT_CONFIGURED';
    lastJobId?: string;
    lastMessage?: string;
  }>;
}

export interface WhatsAppOptInContact {
  id: string;
  name: string;
  phoneMasked: string;
  area: string;
  optedIn: boolean;
  consentSource: string;
  consentedAt: string;
}

export interface SavedVideoBrief {
  id: string;
  title: string;
  description: string;
  language: LanguageOption;
  durationSec: number;
  styleId?: CreativeArtStyleId;
  directorHistory?: DirectorMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface StudioDatabase {
  demoMode: boolean;
  brandSettings: BrandSettings;
  supabaseConfig: SupabaseMappingConfig;
  metaIntegration: MetaIntegrationState;
  n8nIntegration: N8nIntegrationState;
  products: ProductItem[];
  campaigns: CampaignRecord[];
  posters: PosterDesign[];
  reels: ReelProject[];
  stylePresets: SavedStylePreset[];
  savedVideoBriefs?: SavedVideoBrief[];
  providerStats?: Record<string, ProviderStatRecord>;
  publishingJobs: PublishingJob[];
  trackingLinks: TrackingLink[];
  trackingEvents: TrackingEvent[];
  aiUsage: AiUsageRecord[];
  whatsappContacts: WhatsAppOptInContact[];
  auditLogs: AuditEntry[];
  cachedBackgrounds?: CachedBackgroundAsset[];
}

export type GenerationQualityTier = 'economy' | 'balanced' | 'premium' | 'realistic';

export type ModelCapabilityCategory = 'text' | 'image' | 'video' | 'audio';

export type ModelPricingCategory =
  | 'free_api'
  | 'free_tier_quota'
  | 'free_trial'
  | 'promo'
  | 'credits_required'
  | 'paid_api'
  | 'restricted';

export type ModelAvailabilityState =
  | 'connected'
  | 'unavailable'
  | 'rate_limited'
  | 'requires_configuration'
  | 'restricted';

export interface DiscoveredAiModel {
  id: string; // canonical key: provider:modelId
  provider: 'openrouter' | 'gemini' | 'qwen' | 'opencode' | 'local-ffmpeg';
  providerLabel: string;
  modelId: string;
  name: string;
  capability: ModelCapabilityCategory;
  inputModalities: string[];
  outputModalities: string[];
  pricingCategory: ModelPricingCategory;
  isFreeApi: boolean;
  estimatedCostInr: number;
  estimatedCostUsd: number;
  costUnit: 'free' | 'per_request' | 'per_image' | 'per_1m_tokens' | 'per_sec_video' | 'unknown';
  costDisplay: string;
  pricingKnown: boolean;
  supportedEndpoints: string[];
  limits: {
    contextLength?: number;
    maxResolution?: string;
    maxDurationSec?: number;
    supportedDurations?: number[];
    supportedResolutions?: string[];
    supportedAspectRatios?: string[];
    supportedFrameImages?: string[];
  };
  supportsAudio: boolean;
  rateLimitNote?: string;
  qualityScore: number; // 1..100 for Best Quality / Balanced sorting
  availability: ModelAvailabilityState;
  availabilityReason?: string;
  lastVerifiedAt: string;
}

export interface ProviderConnectionSummary {
  provider: 'openrouter' | 'gemini' | 'qwen' | 'opencode' | 'local-ffmpeg';
  label: string;
  status: ModelAvailabilityState;
  freeModelsCount: number;
  paidModelsCount: number;
  note: string;
  lastCheckedAt: string;
}

export interface ProviderRegistryReport {
  refreshedAt: string;
  cacheTtlSec: number;
  totalModels: number;
  freeModelsCount: number;
  providers: ProviderConnectionSummary[];
  models: DiscoveredAiModel[];
}

export type RepurposeTargetPreset =
  | 'instagram-post'
  | 'instagram-story'
  | 'facebook-post'
  | 'facebook-story'
  | 'whatsapp-status'
  | 'app-banner'
  | 'all';

export type DirectorFormatType =
  | 'poster'
  | 'reel'
  | 'product-ad'
  | 'story'
  | 'carousel'
  | 'other';

export interface CreativeDirectorScenePlan {
  sceneNumber: number;
  title: string;
  sceneType: ReelSceneType;
  durationSec: number;
  sceneObjective?: string;
  shotDescription: string;
  visualDescription?: string;
  characterContinuity?: string;
  environment?: string;
  physicalActions?: string;
  cameraAngle: string;
  cameraMovement?: string;
  lightingAndColor?: string;
  emotionalTone?: string;
  transition: ReelTransitionType;
  motionEffect: ReelMotionEffect;
  visualPrompt: string;
  videoPrompt?: string;
  negativeConstraints?: string;
  audioRequirements?: string;
  dialogueLine: string;
  onScreenText: string;
  subtitleText: string;
  productId?: string;
  modelSettings?: {
    modelId?: string;
    durationSec?: number;
    resolution?: string;
    aspectRatio?: string;
    generateAudio?: boolean;
  };
}

export interface CreativeDirectorPlan {
  planId: string;
  campaignName?: string;
  format: DirectorFormatType;
  posterSize: PosterSize;
  posterFormatType: PosterFormatType;
  campaignIdea: string;
  objective: string;
  coreMessage?: string;
  openingHook?: string;
  targetAudience: string;
  language: LanguageOption;
  creativeConcept: string;
  selectedStyleId: UniversalDesignStyleId;
  selectedStyleName: string;
  typographyRecommendation: {
    headlineFont: string;
    bodyFont: string;
    hindiFont: string;
    reason: string;
  };
  headline: string;
  subheadline: string;
  bodyCopy: string;
  caption: string;
  ctaText: string;
  hashtags: string[];
  imagePrompt: string;
  negativePrompt: string;
  imageSourceMode: ImageSourceMode;
  matchedProductIds: string[];
  audioDirection?: string;
  musicDirection?: string;
  locations?: string[];
  characters?: string[];
  storyline?: string;
  voiceoverScript?: string;
  scenes?: CreativeDirectorScenePlan[];
  durationSec: number;
  tier: GenerationQualityTier;
  storyboardApproved?: boolean;
  clarificationQuestions?: string[];
  plannedGenerationCount?: number;
  requiresExternalAudio?: boolean;
  audioLipSyncNote?: string;
  modelSpecificVideoPayload?: Record<string, unknown>;
  modelSelection: {
    tierLabel: string;
    textProvider: 'openrouter' | 'gemini' | 'local';
    textModel: string;
    textModelFree: boolean;
    imageProvider: 'openrouter' | 'qwen' | 'gemini' | 'none';
    imageModel: string;
    imageModelFree: boolean;
    audioModel?: string;
    videoProvider?: 'openrouter' | 'gemini' | 'none';
    videoModel?: string;
    videoResolution?: string;
    videoAspectRatio?: string;
    videoAudioEnabled?: boolean;
    videoCostPerSecUsd?: number | null;
    videoPricingKnown?: boolean;
    videoPricingBasis?: string;
    videoEngine: 'ffmpeg-motion' | 'native-ai-video' | 'generative-cloud-unconfigured';
    videoSupportNote: string;
    realisticBlockedReason?: string;
    selectionReason: string;
  };
  costEstimate: {
    currency: 'INR';
    pricingAvailable: boolean;
    costUnavailableReason?: string;
    estimatedCostUsd?: number | null;
    planningCostInr: number;
    freeBrandedCostInr: number;
    testSceneCostInr: number;
    fullAdCostInr: number;
    perSceneCostInr: number;
    sceneImageCount: number;
    ttsCostInr: number;
    renderingHostingCostInr: number;
    pricingReliability: 'verified' | 'estimated' | 'unknown';
    pricingNote: string;
    remainingBudgetInr: number;
    monthlyBudgetInr: number;
    withinBudget: boolean;
    requiresExplicitConsent: boolean;
  };
  preflightReport?: PreflightReport;
  directorHistory?: DirectorMessage[];
  createdAt: string;
}

export interface OpenRouterVideoModelInfo {
  id: string;
  canonicalSlug?: string;
  name: string;
  description: string;
  supportedDurations: number[];
  hasAutoDuration?: boolean;
  supportedResolutions: string[];
  supportedAspectRatios: string[];
  supportedSizes: string[];
  supportedFrameImages: string[];
  generateAudio: boolean | null;
  supportsSeed: boolean;
  allowedPassthroughParameters: string[];
  pricingSkus: Record<string, number>;
  compatibleForTextToVideo: boolean;
  compatibilityReason?: string;
  minCostPerSecUsd: number | null;
  maxCostPerSecUsd: number | null;
  pricingCalculationType: 'per_second' | 'video_tokens' | 'uncomputable';
  pricingNote: string;
}

export type PreflightCheckStatus = 'pass' | 'repaired' | 'warning' | 'blocked';

export interface PreflightValidationCheck {
  id: string;
  label: string;
  status: PreflightCheckStatus;
  detail: string;
  autoFixApplied?: string;
}

export interface ReusableAssetMatch {
  assetType: 'cached-background' | 'product-photo' | 'logo' | 'voiceover';
  label: string;
  url?: string;
  cacheKey?: string;
  savingsInr: number;
}

export interface PreflightReport {
  passed: boolean;
  blockingReasons: string[];
  warnings: string[];
  autoRepairs: string[];
  checks: PreflightValidationCheck[];
  reusableAssetMatches: ReusableAssetMatch[];
  canonicalStoreName: string;
  logoAvailable: boolean;
  checkedAt: string;
}

export interface DirectorMessage {
  id: string;
  role: 'owner' | 'director';
  text: string;
  timestamp: string;
  actionsTaken?: string[];
  costDeltaInr?: number;
}

export interface PostGenAuditCheck {
  dimension: string;
  status: 'verified_pass' | 'verified_issue' | 'not_verified';
  method: 'deterministic' | 'ffprobe' | 'filesystem' | 'uninspected';
  detail: string;
}

export interface PostGenIssue {
  id: string;
  target: 'global' | 'headline' | 'brand' | 'scene' | 'audio' | 'capability';
  sceneIndex?: number;
  severity: 'critical' | 'warning';
  description: string;
  fixType: 'local' | 'paid_regen';
  suggestedAction: string;
  estimatedCostInr: number;
  targetModel?: string;
}

export interface PostGenReviewReport {
  reviewedAt: string;
  campaignObjective: string;
  creativeStatus: 'READY_FOR_APPROVAL' | 'NEEDS_LOCAL_FIX' | 'NEEDS_TARGETED_REGEN' | 'BLOCKED';
  outputType: 'poster' | 'reel';
  outputLabel: string;
  outputVerified: boolean;
  dimensionsVerified?: string;
  durationVerifiedSec?: number;
  modelUsedSummary: string;
  estimatedCostInr: number;
  actualCostInr: number;
  estimatedCorrectionCostInr: number;
  reusableSuggestions: string[];
  issues: PostGenIssue[];
  checks: PostGenAuditCheck[];
  defectiveSceneIndices: number[];
}



