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
  /** Character shown (and speaking) in this scene. Art lives in .studio-data/characters. */
  characterId?: string;
  /** Moments (seconds from scene start) when the speaking character's mouth is open. */
  mouthOpen?: Array<[number, number]>;
  /** AI-generated picture or clip that fills the frame. File name inside .studio-data/media. */
  plate?: { image?: string; clip?: string };
}

export interface ReelProject {
  id: string;
  campaignId?: string;
  campaignType?: string;
  title: string;
  briefPrompt?: string;
  visualStyle?: ReelVisualStyleId;
  resolvedVisualStyle?: Exclude<ReelVisualStyleId, 'auto'>;
  /** 'kit' = the bright Autopilot design with a talking presenter. */
  look?: 'kit';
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
  provider?: AiImageProviderId | 'vaaya' | 'gemini' | 'qwen' | 'openrouter' | 'local' | 'claude';
  model: string;
  operation: 'kit_script' | 'campaign_text' | 'element_regen' | 'poster_image' | 'reel_script' | 'tts_audio' | 'video_generation';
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
  /** Every Facebook Page the signed-in user can publish to (tokens stay in the server vault). */
  availablePages?: Array<{ id: string; name: string; instagramUsername?: string }>;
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
  /** Full number for Cloud API sends. Server-side only: stripped from every API response. */
  phoneE164?: string;
  canReceive?: boolean;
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
  brandBrain?: BrandBrain;
  characters?: StudioCharacter[];
  kits?: MarketingKit[];
  weeklyAutopilot?: WeeklyAutopilotSettings;
  weekPlan?: WeekPlan;
  modelChoices?: Partial<ModelChoices>;
  /** The last picture and video model used for each kind of AI video, so 3D and realistic can have their own. */
  modelsByStyle?: Partial<Record<VisualStyle, Partial<Pick<ModelChoices, 'image' | 'video'>>>>;
  /** A model of its own for one kind of work. What is not listed here uses the default writer. */
  modelsByTask?: Partial<Record<ModelTask, ModelChoice>>;
  /** Offer the owner's own Claude sign-in as a writer. Off unless they switch it on. */
  useClaudePlan?: boolean;
  promptLessons?: PromptLesson[];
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
    imageProvider: 'openrouter' | 'vaaya' | 'qwen' | 'gemini' | 'none';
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

/* ------------------------------------------------------------------ */
/* Autopilot: brand memory, characters and idea-to-publish kits         */
/* ------------------------------------------------------------------ */

export interface BrandBrain {
  about: string;
  audience: string;
  tone: string;
  language: LanguageOption;
  sellingPoints: string[];
  appFeatures: string[];
  /** Offers the owner has confirmed. Only these and catalogue prices may appear in content. */
  offers: string[];
  always: string[];
  never: string[];
  hashtags: string[];
  /** Learned from the owner's change requests ("remember this"). */
  preferences: Array<{ id: string; text: string; createdAt: string }>;
  /** The owner has checked phone, address and links. Until then template sample values are never printed. */
  contactsConfirmed: boolean;
  /** Empty until the owner saves the page once. */
  updatedAt: string;
}

export interface CharacterLook {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'bun' | 'long' | 'bald' | 'curly' | 'turban' | 'dupatta';
  outfit: string;
  outfitStyle: 'shirt' | 'kurta' | 'saree' | 'apron' | 'tshirt' | 'delivery';
  accent: string;
  glasses?: boolean;
  moustache?: boolean;
  bindi?: boolean;
  cap?: boolean;
}

export type CharacterKind = 'cartoon' | '3d' | 'realistic' | 'illustration';

export interface StudioCharacter {
  id: string;
  name: string;
  role: string;
  personality: string;
  /** How the person looks to a photographer: face, build, hair, clothes. Used by every AI picture instead of the drawing settings. */
  appearance?: string;
  gender: 'female' | 'male';
  ageGroup: 'child' | 'young' | 'adult' | 'senior';
  look: CharacterLook;
  voiceId: string;
  voiceSpeed: number;
  /** Voice picked for each paid voice model, keyed by model id. */
  modelVoices?: Record<string, string>;
  /** Which shelf the character is on. The same person can have a version on each. */
  kind?: CharacterKind;
  /** 'illustrated' is drawn locally for free; 'image' is an uploaded or AI-generated portrait. */
  artType: 'illustrated' | 'image';
  artVersion: number;
  createdAt: string;
  updatedAt: string;
}

export type KitFormat = 'reel' | 'post' | 'story' | 'whatsapp';
export type KitStatus =
  | 'WRITING'
  | 'SCRIPT_READY'
  | 'PRODUCING'
  | 'AWAITING_APPROVAL'
  | 'SCHEDULED'
  | 'PUBLISHING'
  | 'PUBLISHED'
  | 'PARTLY_PUBLISHED'
  | 'NEEDS_ATTENTION'
  | 'FAILED'
  | 'REJECTED';

export interface KitScene {
  characterId?: string;
  productId?: string;
  /** Shown big on screen. */
  onScreenText: string;
  subText: string;
  /** Caption burned under the video. */
  subtitle: string;
  /** What the voice reads. Devanagari for Hindi and Hinglish so it is pronounced correctly. */
  spoken: string;
  /** What the camera sees. The studio turns this into the exact prompt for the chosen model. */
  direction: SceneDirection;
  /** Used only by the 3D cartoon: which set, face and prop to draw. */
  stage?: SceneStage;
}

export interface SceneStage {
  place: 'kitchen' | 'lane' | 'shop' | 'courtyard' | 'road' | 'market';
  mood: 'joy' | 'happy' | 'worry' | 'shock' | 'angry' | 'deadpan' | 'sly';
  holds: 'none' | 'phone' | 'parchi' | 'bag' | 'two bags' | 'bag and stick' | 'atta sack' | 'cup' | 'thali' | 'stick' | 'belan' | 'empty box';
  /** Someone uses the app here. The first such scene is followed by the real app screen. */
  app: boolean;
  /** Explains the app here: real screens of one feature, with a finger doing the taps, while the character talks. */
  demo?: 'parchi' | 'list-open' | 'list-write' | 'list-found' | 'list-add' | 'list-again';
  /** Which corner of the market is seen. Left out, the corners take turns. */
  spot?: 'jam' | 'line' | 'busy';
  /** The character who is seen while somebody else tells the story, or 'nobody' to show only the place. */
  onScreen?: string;
  walk?: boolean;
}

export interface SceneDirection {
  /** One visible action, written so that someone who never read the script could film it. */
  action: string;
  shot: 'close-up' | 'medium' | 'wide' | 'over-the-shoulder' | 'top-down';
  camera: 'locked' | 'slow push in' | 'slow pull back' | 'gentle pan' | 'handheld follow';
  emotion: string;
  /** How the line is said: pace, energy, where to pause. */
  delivery: string;
}

export interface KitContent {
  title: string;
  hook: string;
  /** The one place, time of day and light shared by every shot, so the reel looks like a single film. */
  world: string;
  scenes: KitScene[];
  caption: string;
  hashtags: string[];
  post: { headline: string; subheadline: string; body: string; cta: string; productId?: string };
  story: { headline: string; body: string; cta: string };
  whatsappMessage: string;
}

export type ModelStep = 'script' | 'image' | 'video' | 'voice';
export type ModelProvider = 'claude-subscription' | 'claude-api' | 'gemini' | 'openrouter' | 'vaaya' | 'qwen' | 'local';

export interface ModelChoice {
  provider: ModelProvider;
  /** Empty means the provider's own default. */
  model: string;
  /** Video only: '720p', '1080p', '4K'... as the model names it. Empty means the studio's usual quality. */
  quality?: string;
}

export type ModelChoices = Record<ModelStep, ModelChoice>;

/** Every job in the studio that can have its own AI model. */
export type ModelTask = 'character' | 'story' | 'advice' | 'script' | 'week' | 'film' | 'poster' | 'poster-picture';

/**
 * How the reel is made. 'cartoon-3d' and 'animated' are drawn on this computer for free, 'ai-images' and
 * 'ai-video' use the owner's picture and video models, and 'own-film' is a finished video that only needs words.
 */
export type VisualMode = 'cartoon-3d' | 'animated' | 'ai-images' | 'ai-video' | 'own-film';
export type CartoonLook = 'game';
export type VisualStyle = 'real-photo' | '3d-animated' | 'flat-illustration';

/** The exact text handed to a model, visible to the owner and editable before any money is spent. */
export interface KitPrompt {
  key: string;
  step: Exclude<ModelStep, 'script'>;
  label: string;
  sceneIndex: number;
  text: string;
  edited: boolean;
}

export interface ReadinessItem {
  level: 'stop' | 'improve' | 'good';
  area: 'business' | 'products' | 'characters' | 'idea' | 'models' | 'budget';
  message: string;
  /** The model step this belongs to, so an earlier step can still be made. */
  step?: ModelStep;
}

export interface CostLine {
  step: ModelStep;
  label: string;
  /** null = the provider does not publish a price we can calculate in advance. */
  inr: number | null;
}

export interface PromptLesson {
  id: string;
  step: ModelStep;
  /** Empty applies to every model of that step. */
  model: string;
  verdict: 'keep' | 'avoid';
  text: string;
  createdAt: string;
}

export type KitPlacement = 'reel' | 'feed' | 'story' | 'message';

export interface KitTarget {
  platform: 'instagram' | 'facebook' | 'whatsapp';
  placement: KitPlacement;
}

export interface KitDelivery extends KitTarget {
  status: 'PENDING' | 'SENDING' | 'PUBLISHED' | 'FAILED' | 'UNKNOWN' | 'MANUAL';
  postId?: string;
  permalink?: string;
  error?: string;
  attempts: number;
  sentCount?: number;
  failedCount?: number;
  /** WhatsApp contacts already served, so a retry never messages someone twice. */
  sentTo?: string[];
  updatedAt: string;
}

export interface KitSceneAssets {
  image?: string;
  imageKey?: string;
  clip?: string;
  clipKey?: string;
  /** A picture that was asked for on its own, instead of the frame from the storyboard sheet. */
  solo?: boolean;
  /** Cartoon only: a quick drawing of the scene, to check it before the film is made. */
  preview?: string;
  previewKey?: string;
  /** The owner's own recording of this line. It is used instead of the AI voice. */
  ownVoice?: { file: string; text: string; seconds: number };
  /** A paid video job that was sent but not collected yet. Survives a restart. */
  clipJob?: { id: string; url: string; key: string; model: string; usd: number };
}

export interface MarketingKit {
  id: string;
  idea: string;
  source: 'owner' | 'weekly' | 'film';
  language: LanguageOption;
  formats: KitFormat[];
  characterIds: string[];
  productIds: string[];
  visualMode: VisualMode;
  visualStyle: VisualStyle;
  /** The 3D cartoon can also be played as a video game, with hearts, levels and power-ups. */
  look?: CartoonLook;
  /** The length the owner asked for, in seconds. */
  lengthSec?: number;
  /** 'sheet' buys all frames as one picture; otherwise each scene has its own. */
  frames?: 'sheet';
  /** Which steps are done, scene by scene. */
  ready?: { frames: boolean[]; voices: boolean[] };
  status: KitStatus;
  progress: number;
  message: string;
  error?: string;
  /** The exact model that answered, as reported by the provider. */
  engine?: string;
  /** Models this kit was made with. Fixed when the kit is created. */
  models: ModelChoices;
  prompts: KitPrompt[];
  readiness: ReadinessItem[];
  cost: { lines: CostLine[]; approvedInr: number; spentInr: number };
  content?: KitContent;
  /** Problems the owner must fix before approving, such as a price that is not in the catalogue. */
  issues: string[];
  /** Useful to know, but does not block approval. */
  notes: string[];
  priceSnapshot: Record<string, number>;
  assets: {
    reelId?: string;
    reelFile?: string;
    reelDurationSec?: number;
    postFile?: string;
    storyFile?: string;
    voiceNote?: string;
    /** The one picture that holds every frame. */
    sheet?: { file: string; key: string };
    /** Paid results per scene, kept with the prompt that made them so nothing is bought twice. */
    scenes: KitSceneAssets[];
    /** Fingerprint of everything visible or audible; a caption edit does not need a new render. */
    renderKey?: string;
  };
  rating?: { verdict: 'keep' | 'avoid'; note: string };
  /** Fingerprint of the copy AND the rendered files. Approval is tied to it. */
  contentHash?: string;
  approvedHash?: string;
  approvedBy?: string;
  approvedAt?: string;
  targets: KitTarget[];
  scheduledAtUtc?: string;
  deliveries: KitDelivery[];
  aiDisclosure: boolean;
  feedback: Array<{ text: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

/** One film of the planned week. Day and hour are Indian time. */
export interface WeekSlot {
  id: string;
  date: string;
  hour: number;
  title: string;
  idea: string;
  characterIds: string[];
  productIds: string[];
  look?: CartoonLook;
  /** The piece made from it. */
  kitId?: string;
}

export interface WeekPlan {
  createdAt: string;
  slots: WeekSlot[];
}

export interface WeeklyAutopilotSettings {
  enabled: boolean;
  /** 0 = Sunday ... 6 = Saturday, in Asia/Kolkata. */
  days: number[];
  /** Hour (0-23, Asia/Kolkata) at which the draft is prepared. */
  hour: number;
  language?: LanguageOption;
  formats: KitFormat[];
  characterIds: string[];
  topics: string[];
  lastRunDate?: string;
}
