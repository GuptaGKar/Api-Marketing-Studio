export type {
  AiImageProviderId,
  AiUsageRecord,
  AuditEntry,
  BrandSettings,
  CachedBackgroundAsset,
  CampaignRecord,
  CreativeArtStyleId,
  CreativeDirectorPlan,
  CreativeDirectorScenePlan,
  DashScopeRegion,
  DirectorFormatType,
  DirectorMessage,
  DiscoveredAiModel,
  GeneratedCampaignContent,
  GenerationQualityTier,
  ImageSourceMode,
  LanguageOption,
  LegacyGroceryStyleId,
  MetaIntegrationState,
  ModelAvailabilityState,
  ModelCapabilityCategory,
  ModelPricingCategory,
  N8nIntegrationState,
  OpenRouterVideoModelInfo,
  PlatformId,
  PosterDesign,
  PosterElement,
  PosterFormatType,
  PosterRevision,
  PosterSize,
  PosterSlide,
  PosterTemplateId,
  PostGenAuditCheck,
  PostGenIssue,
  PostGenReviewReport,
  PreflightCheckStatus,
  PreflightReport,
  PreflightValidationCheck,
  ProductFrameMode,
  ProductItem,
  ProviderConnectionSummary,
  ProviderRegistryReport,
  ProviderStatRecord,
  PublishingJob,
  QualityRubricCheck,
  QualityRubricReport,
  ReelMotionEffect,
  ReelMusicTrackId,
  ReelProject,
  ReelRenderStage,
  ReelResolution,
  ReelScene,
  ReelSceneType,
  ReelSubtitleCue,
  ReelTransitionType,
  ReelVisualStyleId,
  RepurposeTargetPreset,
  ReusableAssetMatch,
  SavedStylePreset,
  SavedVideoBrief,
  StyleFusionConfig,
  SupabaseMappingConfig,
  TrackingEvent,
  TrackingLink,
  UniversalDesignStyleId,
  WhatsAppOptInContact,
  WorkflowState,
} from '../../server/types.ts';

export type PrimaryNavSection =
  | 'autopilot'
  | 'characters'
  | 'business'
  | 'models'
  | 'connections'
  | 'create-ad'
  | 'creations'
  | 'publish'
  | 'settings'
  | 'guide';

export type NavSection =
  | PrimaryNavSection
  | 'overview'
  | 'generator'
  | 'poster-studio'
  | 'reel-studio'
  | 'gallery'
  | 'calendar'
  | 'campaigns'
  | 'approvals'
  | 'publishing'
  | 'catalog'
  | 'analytics'
  | 'automations'
  | 'integrations';

export interface CostDashboardMetrics {
  monthSpendInr: number;
  monthSpendUsd: number;
  todaySpendInr: number;
  dailyBudgetInr: number;
  monthlyBudgetInr: number;
  maxCostPerAdInr: number;
  maxCostPerSceneInr: number;
  maxPaidRetries: number;
  remainingBudgetInr: number;
  budgetUsedPct: number;
  budgetWarningReached: boolean;
  budgetExhausted: boolean;
  imagesGeneratedThisMonth: number;
  todayImagesCount: number;
  maxDailyJobs: number;
  maxImagesPerGeneration: number;
  failedRequestsThisMonth: number;
  regenerationSpendInr: number;
  plannedTotalInr: number;
  actualTotalInr: number;
  estimatedCostPerImageUsd: number;
  estimatedCostPerImageInr: number;
  openRouterBalanceUsd: number | null;
  openRouterKeyLimitUsd: number | null;
  openRouterMonthlyUsd: number | null;
}

export interface StudioStatePayload {
  demoMode: boolean;
  brandSettings: import('../../server/types.ts').BrandSettings;
  supabaseConfig: import('../../server/types.ts').SupabaseMappingConfig;
  metaIntegration: import('../../server/types.ts').MetaIntegrationState;
  n8nIntegration: import('../../server/types.ts').N8nIntegrationState;
  products: import('../../server/types.ts').ProductItem[];
  campaigns: import('../../server/types.ts').CampaignRecord[];
  posters: import('../../server/types.ts').PosterDesign[];
  reels: import('../../server/types.ts').ReelProject[];
  stylePresets: import('../../server/types.ts').SavedStylePreset[];
  savedVideoBriefs?: import('../../server/types.ts').SavedVideoBrief[];
  providerStats?: Record<string, import('../../server/types.ts').ProviderStatRecord>;
  costDashboard?: CostDashboardMetrics;
  publishingJobs: import('../../server/types.ts').PublishingJob[];
  trackingLinks: import('../../server/types.ts').TrackingLink[];
  trackingEvents: import('../../server/types.ts').TrackingEvent[];
  aiUsage: import('../../server/types.ts').AiUsageRecord[];
  whatsappContacts: import('../../server/types.ts').WhatsAppOptInContact[];
  auditLogs: import('../../server/types.ts').AuditEntry[];
  capabilities: {
    geminiConfigured: boolean;
    qwenConfigured: boolean;
    openRouterConfigured?: boolean;
    openRouterKeyStatus?: 'VALID_FORMAT' | 'NON_OPENROUTER_KEY' | 'UNCONFIGURED';
    ffmpeg: { available: boolean; version?: string; error?: string };
    metaOAuthConfigured: boolean;
    metaRedirectUri: string;
  };
}

export interface StudioSessionInfo {
  userId: string;
  email: string;
  name: string;
  role: 'owner' | 'admin' | 'reviewer' | 'editor';
  authProvider: 'local_studio' | 'supabase_auth';
}
