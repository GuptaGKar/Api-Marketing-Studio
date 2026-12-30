import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  fetchOpenRouterImageModels,
  generateAdImageUnified,
  getCostDashboardMetrics,
  getOpenRouterKeyFormatStatus,
  getProviderOverviewReport,
  isGeminiApiKeyConfigured,
  isOpenRouterConfigured,
  resetOpenRouterConnectionState,
  verifyOpenRouterConnection,
  verifyQwenConnection,
} from './server/aiProviders.ts';
import { getGeneratedAssetFilePath, isQwenApiKeyConfigured } from './server/alibabaQwenProvider.ts';
import {
  WALKTHROUGH_MP4_PATH,
  generateCompleteWalkthroughVideo,
  getWalkthroughManifest,
} from './server/walkthroughGenerator.ts';
import {
  clearSessionCookie,
  createSessionToken,
  extractSessionFromRequest,
  isDirectLocalRequest,
  rateLimit,
  requireRole,
  requireStudioAuth,
  setSessionCookie,
  verifySupabaseUserJwt,
  type AuthenticatedRequest,
  type StudioSession,
} from './server/auth.ts';
import {
  ART_DIRECTIONS,
  buildArtDirectedPoster,
  buildGroundedFallbackCopy,
  buildImagePromptForStyle,
  fuseDesignStyles,
  inferFormatTypeFromSize,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
  runQualityControlAndRepair,
  selectArtDirectionAuto,
  type ConcreteArtStyleId,
} from './server/creativeDirector.ts';
import {
  executeCreativeDirectorPlan,
  getRecentPlan,
  planAndEstimateCreativeDirector,
  updateRecentPlan,
} from './server/creativeDirectorEngine.ts';
import {
  PublishBlocked,
  ensureTrackingLink,
  publishCampaign,
  publishDueCampaigns,
  refreshCampaignPrices,
  sampleContactProblem,
  savePosterPicture,
} from './server/campaignPublish.ts';
import { recoverKits } from './server/autopilot.ts';
import { publishDueKits } from './server/delivery.ts';
import { applyDirectorInstruction } from './server/directorSupervisor.ts';
import { useBundledFonts } from './server/fonts.ts';
import { kitRoutes } from './server/kitRoutes.ts';
import { resolveSignedMedia } from './server/publisher.ts';
import { runWeeklyAutopilot } from './server/weekly.ts';
import { normalisePhone, maskPhone, publicContacts } from './server/whatsapp.ts';
import {
  generateCampaignWithGemini,
  generatePosterCopyWithCreativeDirector,
  generateReelStoryboardWithGemini,
  generateReelVoiceoverWithGeminiTts,
  getReelVoiceoverPath,
  regenerateCampaignElementWithGemini,
  transcribeAudioWithGemini,
} from './server/geminiService.ts';
import {
  buildMetaAuthUrl,
  consumeMetaAuthState,
  disconnectMetaVault,
  exchangeMetaCodeForTokens,
  getMetaOAuthConfig,
  currentMetaState,
  getBaseUrl,
} from './server/metaConnector.ts';
import {
  MIN_PASSWORD_LENGTH,
  checkOwnerPassword,
  isOwnerPasswordSet,
  loadStoredKeys,
  setOwnerPassword,
  setupCode,
} from './server/secrets.ts';
import { triggerN8nWorkflow, verifyN8nInboundSignature } from './server/n8nConnector.ts';
import { getAiModelRegistry, refreshAiModelRegistry } from './server/modelRegistry.ts';
import {
  DEFAULT_OPENROUTER_VIDEO_MODEL,
  estimateOpenRouterVideoCost,
  fetchOpenRouterVideoModels,
  pollOpenRouterVideoJob,
  runNonBillableVideoCompatibilityReport,
  validateOpenRouterVideoRequest,
} from './server/openrouterProvider.ts';
import { auditGeneratedPoster, auditGeneratedReel } from './server/postGenAuditor.ts';
import {
  applyLocalFixesToPlan,
  applyLocalFixesToPoster,
  applyLocalFixesToReel,
} from './server/preflightValidator.ts';
import { computeSubtitleTimeline } from './server/reelMotionEngine.ts';
import { checkFfmpegStatus, getRenderedReelPath, renderReelToMp4 } from './server/reelRenderer.ts';
import { repurposePosterAsset, repurposeReelAsset } from './server/repurposeEngine.ts';
import {
  appendAuditLog,
  buildPosterElements,
  loadDatabase,
  recomputeCampaignHash,
  saveDatabase,
  verifyCampaignProducts,
} from './server/store.ts';
import {
  fetchSupabaseProductImages,
  proxySupabaseImage,
  saveCreativeToSupabase,
  setSupabaseServiceRoleKey,
  syncProductsFromSupabase,
  testSupabaseConnection,
  uploadAssetToSupabaseStorage,
} from './server/supabaseConnector.ts';
import type {
  AiImageProviderId,
  BrandSettings,
  CampaignRecord,
  CreativeArtStyleId,
  ImageSourceMode,
  LanguageOption,
  N8nIntegrationState,
  PlatformId,
  PosterDesign,
  PosterFormatType,
  PosterRevision,
  PosterSize,
  PublishingJob,
  SavedStylePreset,
  StyleFusionConfig,
  SupabaseMappingConfig,
  TrackingLink,
} from './server/types.ts';

loadStoredKeys();
useBundledFonts();

const PORT = Number(process.env.PORT) || 3000;

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** JSON that is safe inside an inline <script>. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value ?? '').replace(/</g, '\\u003c');
}

const app = express();
const VALID_POSTER_SIZES: PosterSize[] = ['1080x1080', '1080x1350', '1080x1920', '1200x628', '1920x1080'];

function resolvePosterSize(raw?: string): PosterSize {
  return VALID_POSTER_SIZES.includes(raw as PosterSize) ? (raw as PosterSize) : '1080x1080';
}

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve locally persisted AI generated assets (Qwen / Gemini downloads)
app.get('/api/assets/generated/:filename', (req, res) => {
  const filePath = getGeneratedAssetFilePath(req.params.filename);
  if (!filePath) {
    res.status(404).json({ error: 'Generated asset not found.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// One file, for one hour, to whoever holds the signed link. Instagram uses this to collect pictures.
app.get('/public-media/:expires/:signature/*', (req, res) => {
  const name = (req.params as unknown as Record<string, string>)[0];
  const file = resolveSignedMedia(name, Number(req.params.expires), req.params.signature);
  if (!file) {
    res.status(404).end();
    return;
  }
  res.sendFile(file);
});

// 1. Health & Capability Check
app.get('/api/health', async (_req, res) => {
  const ffmpeg = await checkFfmpegStatus();
  const metaCfg = getMetaOAuthConfig();
  res.json({
    ok: true,
    timestamp: new Date().toISOString(),
    geminiConfigured: isGeminiApiKeyConfigured(),
    qwenConfigured: isQwenApiKeyConfigured(),
    openRouterConfigured: isOpenRouterConfigured(),
    openRouterKeyStatus: getOpenRouterKeyFormatStatus(),
    ffmpeg,
    metaOAuthConfigured: metaCfg.configured,
    metaRedirectUri: metaCfg.redirectUri,
  });
});

// 2. Authentication & Session (Admin-only, no public signup)
app.get('/api/auth/session', (req, res) => {
  const session = extractSessionFromRequest(req);
  const db = loadDatabase();
  res.json({
    authenticated: Boolean(session),
    session,
    needsPasswordSetup: !isOwnerPasswordSet(),
    needsSetupCode: !isDirectLocalRequest(req),
    supabaseAuthConfigured: Boolean(db.supabaseConfig.url && db.supabaseConfig.anonKey),
  });
});

app.post('/api/auth/login', rateLimit(10, 60_000), (req, res) => {
  const { password, name, code } = (req.body || {}) as { password?: string; name?: string; code?: string };
  const typed = String(password || '');

  if (!isOwnerPasswordSet()) {
    // First run: whoever is at this computer (or can read the server log) becomes the owner.
    if (!isDirectLocalRequest(req) && code !== setupCode) {
      res.status(403).json({ error: 'Enter the setup code printed in the server log to create the owner password.' });
      return;
    }
    if (typed.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.` });
      return;
    }
    setOwnerPassword(typed);
  } else if (!checkOwnerPassword(typed)) {
    res.status(401).json({ error: 'Wrong password.' });
    return;
  }

  const session: StudioSession = {
    userId: 'local-owner',
    email: 'owner@balajiprovision.in',
    name: (name || 'Balaji Store Owner').trim(),
    role: 'owner',
    authProvider: 'local_studio',
    issuedAt: Date.now(),
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };

  const token = createSessionToken(session);
  setSessionCookie(req, res, token);

  const db = loadDatabase();
  appendAuditLog(db, {
    actor: session.name,
    role: session.role,
    action: 'ADMIN_LOGIN',
    details: `Signed in via Studio Session (${session.email})`,
  });
  saveDatabase(db);

  res.json({ authenticated: true, session, token });
});

app.post('/api/auth/supabase-login', rateLimit(20, 60_000), async (req, res) => {
  const { accessToken } = (req.body || {}) as { accessToken?: string };
  if (!accessToken) {
    res.status(400).json({ error: 'Supabase access token is required.' });
    return;
  }
  const db = loadDatabase();
  const session = await verifySupabaseUserJwt(
    accessToken,
    db.supabaseConfig.url,
    db.supabaseConfig.anonKey
  );
  if (!session) {
    res.status(401).json({ error: 'This Supabase account is not allowed in. Set app_metadata.role to owner, admin, reviewer or editor.' });
    return;
  }
  const token = createSessionToken(session);
  setSessionCookie(req, res, token);
  appendAuditLog(db, {
    actor: session.email,
    role: session.role,
    action: 'SUPABASE_AUTH_LOGIN',
    details: 'Authenticated with Supabase Auth JWT.',
  });
  saveDatabase(db);
  res.json({ authenticated: true, session, token });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// 3. Studio State Hydration
app.get('/api/studio/state', requireStudioAuth, async (_req, res) => {
  const db = loadDatabase();
  const ffmpeg = await checkFfmpegStatus();
  const metaCfg = getMetaOAuthConfig();

  const visibleCampaigns = db.demoMode ? db.campaigns : db.campaigns.filter((c) => !c.isDemo);
  const visiblePosters = db.demoMode
    ? db.posters
    : db.posters.filter((p) => !p.id.startsWith('poster-demo-'));
  const visibleLinks = db.demoMode
    ? db.trackingLinks
    : db.trackingLinks.filter((l) => !l.id.startsWith('trk-demo-'));

  res.json({
    demoMode: db.demoMode,
    brandSettings: db.brandSettings,
    supabaseConfig: {
      ...db.supabaseConfig,
      anonKey: db.supabaseConfig.anonKey ? '••••••••' : '',
    },
    metaIntegration: { ...currentMetaState(), lastError: db.metaIntegration.lastError },
    n8nIntegration: db.n8nIntegration,
    products: db.products,
    campaigns: visibleCampaigns,
    posters: visiblePosters,
    reels: db.reels,
    publishingJobs: db.publishingJobs,
    trackingLinks: visibleLinks,
    trackingEvents: db.trackingEvents,
    aiUsage: db.aiUsage,
    whatsappContacts: publicContacts(db),
    stylePresets: db.stylePresets || [],
    savedVideoBriefs: db.savedVideoBriefs || [],
    providerStats: db.providerStats || {},
    costDashboard: getCostDashboardMetrics(db),
    auditLogs: db.auditLogs.slice(0, 60),
    capabilities: {
      geminiConfigured: isGeminiApiKeyConfigured(),
      qwenConfigured: isQwenApiKeyConfigured(),
      openRouterConfigured: isOpenRouterConfigured(),
      openRouterKeyStatus: getOpenRouterKeyFormatStatus(),
      ffmpeg,
      metaOAuthConfigured: metaCfg.configured,
      metaRedirectUri: metaCfg.redirectUri,
    },
  });
});

app.post('/api/studio/demo-mode', requireStudioAuth, requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  const { enabled } = (req.body || {}) as { enabled?: boolean };
  const db = loadDatabase();
  db.demoMode = Boolean(enabled);
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'TOGGLE_DEMO_MODE',
    details: `Demo Mode set to ${db.demoMode ? 'ON' : 'OFF'}.`,
  });
  saveDatabase(db);
  res.json({ demoMode: db.demoMode });
});

app.post('/api/studio/setup', requireStudioAuth, requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  const { brandSettings, demoMode } = (req.body || {}) as {
    brandSettings?: Partial<BrandSettings>;
    demoMode?: boolean;
  };
  const db = loadDatabase();
  if (brandSettings) {
    db.brandSettings = { ...db.brandSettings, ...brandSettings, setupCompleted: true };
  } else {
    db.brandSettings.setupCompleted = true;
  }
  if (typeof demoMode === 'boolean') {
    db.demoMode = demoMode;
  }
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'SETUP_WIZARD_COMPLETED',
    details: 'Owner completed initial studio setup wizard.',
  });
  saveDatabase(db);
  res.json({ ok: true, brandSettings: db.brandSettings, demoMode: db.demoMode });
});

// 4. Settings & Integrations
app.put('/api/settings/brand', requireStudioAuth, requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const incoming = req.body || {};
  db.brandSettings = { ...db.brandSettings, ...incoming };
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'UPDATE_BRAND_SETTINGS',
    details: `Updated settings (Text model: ${db.brandSettings.textModel}, Image model: ${db.brandSettings.imageModel}, Budget: ₹${db.brandSettings.monthlyBudgetInr}).`,
  });
  saveDatabase(db);
  res.json({ brandSettings: db.brandSettings });
});

app.post('/api/integrations/supabase', requireStudioAuth, requireRole(['owner', 'admin']), async (req: AuthenticatedRequest, res) => {
  const { config, serviceRoleKey } = (req.body || {}) as {
    config: Partial<SupabaseMappingConfig>;
    serviceRoleKey?: string;
  };
  if (serviceRoleKey) {
    setSupabaseServiceRoleKey(serviceRoleKey);
  }
  const db = loadDatabase();
  db.supabaseConfig = {
    ...db.supabaseConfig,
    ...config,
    anonKey: config.anonKey && !config.anonKey.includes('••') ? config.anonKey : db.supabaseConfig.anonKey,
    hasServiceRoleKey: Boolean(serviceRoleKey || db.supabaseConfig.hasServiceRoleKey),
    lastTestedAt: new Date().toISOString(),
  };

  const testResult = await testSupabaseConnection(db.supabaseConfig, serviceRoleKey);
  db.supabaseConfig.connectionStatus = testResult.connected ? 'CONNECTED' : 'ERROR';
  db.supabaseConfig.lastError = testResult.error;

  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'TEST_SUPABASE_CONNECTION',
    details: testResult.connected
      ? `Connected to existing Supabase table "${db.supabaseConfig.productTable}" (${testResult.productCount} rows).`
      : `Supabase connection test failed: ${testResult.error}`,
  });
  saveDatabase(db);

  res.json({
    ...testResult,
    supabaseConfig: {
      ...db.supabaseConfig,
      anonKey: db.supabaseConfig.anonKey ? '••••••••' : '',
    },
  });
});

app.post('/api/integrations/supabase/sync', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  const { serviceRoleKey } = (req.body || {}) as { serviceRoleKey?: string };
  const db = loadDatabase();
  const result = await syncProductsFromSupabase(db.supabaseConfig, serviceRoleKey);
  if (!result.ok) {
    res.status(400).json({ error: result.error || 'Sync failed.' });
    return;
  }
  db.products = result.products;
  // Re-verify any approved/scheduled campaigns against fresh prices & stock
  for (const campaign of db.campaigns) {
    if (campaign.state === 'APPROVED' || campaign.state === 'SCHEDULED') {
      const check = verifyCampaignProducts(db, campaign);
      if (!check.ok) {
        campaign.state = 'CHANGES_REQUESTED';
        campaign.approvedVersionHash = undefined;
        campaign.reviewerNotes = check.errors.join(' ');
        appendAuditLog(
          db,
          {
            actor: 'Supabase Product Sync',
            role: 'system',
            action: 'APPROVAL_INVALIDATED_ON_SYNC',
            details: campaign.reviewerNotes,
          },
          campaign
        );
      }
    }
  }
  saveDatabase(db);
  res.json({ ok: true, count: result.products.length, products: db.products });
});

app.get('/api/integrations/supabase/images', requireStudioAuth, async (req, res) => {
  const db = loadDatabase();
  const bucket = typeof req.query.bucket === 'string' ? req.query.bucket : undefined;
  const folder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const result = await fetchSupabaseProductImages(db.supabaseConfig, { bucket, folder, search });
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.get('/api/integrations/supabase/image-proxy', async (req, res) => {
  const rawUrl = String(req.query.url || '');
  if (!rawUrl) {
    res.status(400).json({ error: 'Missing url parameter.' });
    return;
  }
  const db = loadDatabase();
  const inCatalogue = db.products.some((p) => p.imageUrl.includes(encodeURIComponent(rawUrl)) || p.imageUrl === rawUrl);
  if (!inCatalogue && !extractSessionFromRequest(req)) {
    res.status(403).json({ error: 'Sign in to load this picture.' });
    return;
  }
  const result = await proxySupabaseImage(rawUrl, db.supabaseConfig);
  if (!result.ok || !result.buffer) {
    res.status(400).json({ error: result.error || 'Could not load image.' });
    return;
  }
  if (/svg/i.test(result.contentType || '')) {
    res.status(415).json({ error: 'SVG pictures are not supported.' });
    return;
  }
  res.setHeader('Content-Type', result.contentType || 'image/jpeg');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=1800');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.send(result.buffer);
});

app.post('/api/products/:id/attach-image', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const { imageUrl } = (req.body || {}) as { imageUrl?: string };
  if (!imageUrl) {
    res.status(400).json({ error: 'imageUrl is required.' });
    return;
  }
  const db = loadDatabase();
  const prod = db.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  prod.imageUrl = imageUrl;
  prod.syncedFromSupabase = true;
  prod.updatedAt = new Date().toISOString();
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'PRODUCT_IMAGE_ATTACHED',
    details: `Updated product image for "${prod.name}" from Supabase.`,
  });
  saveDatabase(db);
  res.json({ product: prod });
});

app.put('/api/integrations/n8n', requireStudioAuth, requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  const { webhookBaseUrl, workflows } = (req.body || {}) as {
    webhookBaseUrl?: string;
    workflows?: N8nIntegrationState['workflows'];
  };
  const db = loadDatabase();
  if (typeof webhookBaseUrl === 'string') {
    db.n8nIntegration.webhookBaseUrl = webhookBaseUrl.trim();
    db.n8nIntegration.configured = Boolean(db.n8nIntegration.webhookBaseUrl);
  }
  if (Array.isArray(workflows)) {
    db.n8nIntegration.workflows = workflows;
  }
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'UPDATE_N8N_CONFIG',
    details: `n8n integration ${db.n8nIntegration.configured ? 'configured' : 'cleared'}.`,
  });
  saveDatabase(db);
  res.json({ n8nIntegration: db.n8nIntegration });
});

// 5. Meta OAuth Popup Flow (follow oauth-integration skill)
app.get('/api/meta/oauth/url', requireStudioAuth, (_req, res) => {
  const result = buildMetaAuthUrl();
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.get(['/auth/meta/callback', '/auth/meta/callback/'], async (req, res) => {
  const code = String(req.query.code || '');
  const errorDesc = consumeMetaAuthState(String(req.query.state || ''))
    ? String(req.query.error_description || req.query.error || '')
    : 'This sign-in link has expired or was not started from the studio. Please connect again';
  const db = loadDatabase();

  if (errorDesc || !code) {
    db.metaIntegration.lastError = errorDesc || 'Authorization cancelled.';
    saveDatabase(db);
    res.send(`
      <html><body style="font-family:sans-serif;padding:24px;">
        <p>Meta authorization did not complete: ${escapeHtml(errorDesc || 'Missing code')}.</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'META_OAUTH_ERROR', error: ${scriptJson(errorDesc || 'Missing code')} }, '*');
            window.close();
          }
        </script>
      </body></html>
    `);
    return;
  }

  const exchange = await exchangeMetaCodeForTokens(code);
  if (!exchange.ok || !exchange.metaState) {
    db.metaIntegration.lastError = exchange.error;
    saveDatabase(db);
    res.send(`
      <html><body style="font-family:sans-serif;padding:24px;">
        <p>Meta connection error: ${escapeHtml(exchange.error)}</p>
        <script>
          if (window.opener) {
            window.opener.postMessage({ type: 'META_OAUTH_ERROR', error: ${scriptJson(exchange.error)} }, '*');
            window.close();
          }
        </script>
      </body></html>
    `);
    return;
  }

  db.metaIntegration = exchange.metaState;
  appendAuditLog(db, {
    actor: 'Meta Graph OAuth',
    role: 'system',
    action: 'META_CONNECTED',
    details: `Connected Facebook Page "${exchange.metaState.pageName || 'Unknown'}"${
      exchange.metaState.instagramUsername ? ` & Instagram @${exchange.metaState.instagramUsername}` : ''
    }.`,
  });
  saveDatabase(db);

  res.send(`
    <html><body style="font-family:sans-serif;padding:24px;">
      <p>Meta account connected successfully. Closing window...</p>
      <script>
        if (window.opener) {
          window.opener.postMessage({ type: 'META_OAUTH_SUCCESS' }, '*');
          window.close();
        } else {
          window.location.href = '/';
        }
      </script>
    </body></html>
  `);
});

app.post('/api/meta/disconnect', requireStudioAuth, requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  disconnectMetaVault();
  const db = loadDatabase();
  db.metaIntegration = { connected: false, scopes: [] };
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'META_DISCONNECTED',
    details: 'Disconnected Meta Graph API session.',
  });
  saveDatabase(db);
  res.json({ metaIntegration: db.metaIntegration });
});

// 6. Product Catalog (Server-side Pagination, Search, Category & Stock Verification)
app.get('/api/products', requireStudioAuth, (req, res) => {
  const db = loadDatabase();
  const search = String(req.query.search || '').toLowerCase().trim();
  const category = String(req.query.category || 'all');
  const stockOnly = req.query.inStock === 'true';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 24)));

  let list = db.products;
  if (search) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.nameHindi.toLowerCase().includes(search) ||
        p.sku.toLowerCase().includes(search) ||
        p.category.toLowerCase().includes(search)
    );
  }
  if (category && category !== 'all') {
    list = list.filter((p) => p.category === category);
  }
  if (stockOnly) {
    list = list.filter((p) => p.active && p.inStock && p.stockQty > 0);
  }

  const total = list.length;
  const start = (page - 1) * limit;
  const items = list.slice(start, start + limit);
  const categories = Array.from(new Set(db.products.map((p) => p.category)));

  res.json({ items, total, page, limit, categories });
});

app.post('/api/products', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body || {};
  const db = loadDatabase();
  const newProd = {
    id: `prod-${crypto.randomUUID().slice(0, 8)}`,
    sku: String(body.sku || `BAL-${Date.now().toString().slice(-4)}`),
    name: String(body.name || 'New Grocery Item'),
    nameHindi: String(body.nameHindi || ''),
    category: String(body.category || 'Groceries'),
    price: Number(body.price || 0),
    mrp: Number(body.mrp || body.price || 0),
    unit: String(body.unit || '1 Pack'),
    stockQty: Number(body.stockQty ?? 10),
    inStock: Number(body.stockQty ?? 10) > 0,
    active: body.active !== false,
    offerEligible: Boolean(body.offerText),
    offerText: String(body.offerText || ''),
    imageUrl: String(body.imageUrl || '/src/assets/images/product_basmati_rice_1794829352590.jpg'),
    syncedFromSupabase: false,
    updatedAt: new Date().toISOString(),
  };
  db.products.unshift(newProd);
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'PRODUCT_ADDED',
    details: `Added product "${newProd.name}" at ₹${newProd.price}.`,
  });
  saveDatabase(db);
  res.json({ product: newProd });
});

app.put('/api/products/:id', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const prod = db.products.find((p) => p.id === req.params.id);
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const updates = req.body || {};
  Object.assign(prod, updates, {
    inStock: typeof updates.stockQty === 'number' ? updates.stockQty > 0 : prod.inStock,
    updatedAt: new Date().toISOString(),
  });

  // Invalidate any approved/scheduled campaigns promoting this product if price changed or out of stock
  for (const campaign of db.campaigns) {
    if (campaign.productIds.includes(prod.id)) {
      const check = verifyCampaignProducts(db, campaign);
      if (!check.ok && (campaign.state === 'APPROVED' || campaign.state === 'SCHEDULED')) {
        campaign.state = 'CHANGES_REQUESTED';
        campaign.approvedVersionHash = undefined;
        campaign.reviewerNotes = check.errors.join(' ');
        appendAuditLog(
          db,
          {
            actor: 'Product Integrity Guard',
            role: 'system',
            action: 'APPROVAL_INVALIDATED',
            details: campaign.reviewerNotes,
          },
          campaign
        );
      }
    }
  }
  saveDatabase(db);
  res.json({ product: prod });
});

// 7. AI Content Generation Engine & Dual-Provider Image Studio (Qwen Image + Gemini)
app.get('/api/ai/models', requireStudioAuth, (_req, res) => {
  const db = loadDatabase();
  res.json(getProviderOverviewReport(db));
});

app.get('/api/ai/registry', requireStudioAuth, async (_req, res) => {
  try {
    const db = loadDatabase();
    const report = await getAiModelRegistry(db);
    res.json(report);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load AI model registry.',
    });
  }
});

app.post('/api/ai/registry/refresh', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const db = loadDatabase();
    const report = await refreshAiModelRegistry(db, true);
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'AI_MODEL_REGISTRY_REFRESHED',
      details: `Refreshed live provider registry (${report.totalModels} models, ${report.freeModelsCount} free/free-tier).`,
    });
    saveDatabase(db);
    res.json(report);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to refresh AI model registry.',
    });
  }
});

app.get('/api/ai/openrouter/models', requireStudioAuth, async (req, res) => {
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const result = await fetchOpenRouterImageModels(refresh);
  res.json(result);
});

// Live OpenRouter video model catalog (non-billable GET /api/v1/videos/models)
app.get('/api/ai/openrouter/video-models', requireStudioAuth, async (req, res) => {
  const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const db = loadDatabase();
  const result = await fetchOpenRouterVideoModels(refresh);
  res.json({
    ...result,
    defaultModelId: db.brandSettings.openRouterVideoModel || DEFAULT_OPENROUTER_VIDEO_MODEL,
    inrRate: Number(db.brandSettings.usdToInrRate) || 85,
  });
});

// Non-billable parameter validation & SKU pricing estimate for OpenRouter video
app.post('/api/ai/openrouter/video-models/validate', requireStudioAuth, async (req, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    modelId?: string;
    durationSec?: number;
    resolution?: string;
    aspectRatio?: string;
    generateAudio?: boolean;
    hasReferenceImage?: boolean;
  };
  const catalog = await fetchOpenRouterVideoModels(false);
  const modelId = (body.modelId || db.brandSettings.openRouterVideoModel || DEFAULT_OPENROUTER_VIDEO_MODEL).trim();
  const modelMeta = catalog.models.find((m) => m.id === modelId) || null;
  const durationSec = Number(body.durationSec) || 5;
  const resolution = body.resolution || modelMeta?.supportedResolutions[0] || '720p';
  const aspectRatio = body.aspectRatio || '9:16';
  const generateAudio = typeof body.generateAudio === 'boolean' ? body.generateAudio : modelMeta?.generateAudio === true;
  const hasReferenceImage = Boolean(body.hasReferenceImage);

  const validation = validateOpenRouterVideoRequest(modelMeta, {
    modelId,
    durationSec,
    resolution,
    aspectRatio,
    generateAudio,
    hasReferenceImage,
  });

  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const cost = estimateOpenRouterVideoCost(
    modelMeta,
    { durationSec, resolution, aspectRatio, generateAudio, hasReferenceImage },
    inrRate
  );

  res.json({
    billableCallsMade: 0,
    modelId,
    modelMeta,
    validation,
    cost,
    inrRate,
  });
});

// Full non-billable connection & compatibility test across all OpenRouter video models
app.get('/api/ai/openrouter/video-compatibility-test', requireStudioAuth, async (_req, res) => {
  const db = loadDatabase();
  try {
    const report = await runNonBillableVideoCompatibilityReport(db);
    saveDatabase(db);
    res.json(report);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Compatibility test failed.',
    });
  }
});

app.post(
  '/api/ai/providers/openrouter/verify',
  requireStudioAuth,
  requireRole(['owner', 'admin']),
  async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const result = await verifyOpenRouterConnection(db);
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'OPENROUTER_CONNECTION_VERIFIED',
      details: `OpenRouter Qwen check (${result.status}): ${result.message}`,
    });
    saveDatabase(db);
    res.json({
      ...result,
      providerStats: db.providerStats || {},
      costDashboard: getCostDashboardMetrics(db),
    });
  }
);

app.post(
  '/api/ai/providers/openrouter/reset',
  requireStudioAuth,
  requireRole(['owner', 'admin']),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    resetOpenRouterConnectionState(db);
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'OPENROUTER_STATE_RESET',
      details: 'Cleared cached OpenRouter verification/error state.',
    });
    saveDatabase(db);
    res.json({
      ok: true,
      status: 'UNCONFIGURED',
      openRouterKeyStatus: getOpenRouterKeyFormatStatus(),
      providerStats: db.providerStats || {},
      costDashboard: getCostDashboardMetrics(db),
    });
  }
);

app.post(
  '/api/ai/providers/qwen/verify',
  requireStudioAuth,
  requireRole(['owner', 'admin']),
  async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const result = await verifyQwenConnection(db);
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'QWEN_CONNECTION_VERIFIED',
      details: `Alibaba Qwen Image verification (${result.status}): ${result.message}`,
    });
    saveDatabase(db);
    res.json({
      ...result,
      providerStats: db.providerStats || {},
    });
  }
);

app.get('/api/brand-presets', requireStudioAuth, (_req, res) => {
  const db = loadDatabase();
  res.json({ presets: db.stylePresets || [] });
});

app.post('/api/brand-presets', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as Partial<SavedStylePreset>;
  const name = String(body.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Preset name is required.' });
    return;
  }
  const preset: SavedStylePreset = {
    id: `preset-${crypto.randomUUID().slice(0, 8)}`,
    name,
    primaryStyle: normalizeDesignStyleId(body.primaryStyle || 'minimalism'),
    secondaryStyles: Array.isArray(body.secondaryStyles)
      ? body.secondaryStyles.slice(0, 2).map((s) => normalizeDesignStyleId(s))
      : [],
    imageSourceMode: body.imageSourceMode || 'auto',
    preferredProvider: body.preferredProvider || 'auto',
    fontFamily: body.fontFamily,
    notes: body.notes,
    createdAt: new Date().toISOString(),
  };
  db.stylePresets = db.stylePresets || [];
  db.stylePresets.unshift(preset);
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'BRAND_PRESET_SAVED',
    details: `Saved Brand Style Preset "${preset.name}" (${preset.primaryStyle}).`,
  });
  saveDatabase(db);
  res.json({ preset, presets: db.stylePresets });
});

app.delete('/api/brand-presets/:id', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const list = db.stylePresets || [];
  const idx = list.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Style preset not found.' });
    return;
  }
  const [removed] = list.splice(idx, 1);
  db.stylePresets = list;
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'BRAND_PRESET_DELETED',
    details: `Deleted Brand Style Preset "${removed.name}".`,
  });
  saveDatabase(db);
  res.json({ ok: true, presets: db.stylePresets });
});

app.post('/api/ai/director/plan-and-estimate', requireStudioAuth, rateLimit(30, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    format?: import('./server/types.ts').DirectorFormatType;
    campaignIdea?: string;
    durationSec?: number;
    styleId?: CreativeArtStyleId;
    tier?: import('./server/types.ts').GenerationQualityTier;
    language?: LanguageOption;
    productIds?: string[];
    referenceImageUrls?: string[];
    verifiedOffer?: string;
    videoModel?: string;
    videoResolution?: string;
    videoAspectRatio?: string;
    videoGenerateAudio?: boolean;
  };
  try {
    const plan = await planAndEstimateCreativeDirector(db, body);
    saveDatabase(db);
    res.json({
      plan,
      costDashboard: getCostDashboardMetrics(db),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to prepare Creative Director plan.',
    });
  }
});

app.post('/api/ai/director/execute', requireStudioAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    plan?: import('./server/types.ts').CreativeDirectorPlan;
    planId?: string;
    executionMode?: 'free-branded' | 'test-scene' | 'full';
    confirmPaidUsage?: boolean;
    referenceImageUrls?: string[];
  };

  try {
    const result = await executeCreativeDirectorPlan(
      db,
      { name: req.studioSession!.name, role: req.studioSession!.role },
      {
        plan: body.plan,
        planId: body.planId,
        executionMode: body.executionMode || 'free-branded',
        confirmPaidUsage: Boolean(body.confirmPaidUsage),
        referenceImageUrls: body.referenceImageUrls,
      }
    );
    saveDatabase(db);
    res.json({
      ...result,
      costDashboard: getCostDashboardMetrics(db),
    });
  } catch (err) {
    saveDatabase(db);
    const typed = err as {
      code?: string;
      statusCode?: number;
      suggestedModels?: string[];
      preflightReport?: unknown;
    };
    const code = typed.code || 'API_ERROR';
    const status =
      typed.statusCode ||
      (code === 'CONSENT_REQUIRED' ||
      code === 'INSUFFICIENT_CREDITS' ||
      code === 'BUDGET_EXCEEDED' ||
      code === 'AD_COST_CAP_EXCEEDED' ||
      code === 'SCENE_COST_CAP_EXCEEDED'
        ? 402
        : code === 'DAILY_LIMIT_REACHED'
          ? 429
          : code === 'PREFLIGHT_BLOCKED' || code === 'REALISTIC_VIDEO_UNAVAILABLE'
            ? 422
            : code === 'MODEL_UNAVAILABLE'
              ? 404
              : code === 'PROVIDER_NOT_CONFIGURED'
                ? 503
                : 500);
    res.status(status).json({
      code,
      error: err instanceof Error ? err.message : 'Execution failed.',
      suggestedModels: typed.suggestedModels,
      preflightReport: typed.preflightReport,
      costDashboard: getCostDashboardMetrics(db),
    });
  }
});

// Conversational AI Marketing Director Instruction (Zero AI Image/Video Spend)
app.post('/api/ai/director/instruct', requireStudioAuth, rateLimit(40, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    targetType?: 'plan' | 'poster' | 'reel';
    planId?: string;
    plan?: import('./server/types.ts').CreativeDirectorPlan;
    posterId?: string;
    reelId?: string;
    instruction?: string;
    sceneIndex?: number;
  };

  if (!body.instruction || !body.instruction.trim()) {
    res.status(400).json({ error: 'Instruction text is required.' });
    return;
  }

  try {
    const targetType = body.targetType || (body.posterId ? 'poster' : body.reelId ? 'reel' : 'plan');
    const resolvedPlan = body.plan || (body.planId ? getRecentPlan(body.planId) : undefined);
    const resolvedPoster = body.posterId ? db.posters.find((p) => p.id === body.posterId) : undefined;
    const resolvedReel = body.reelId ? db.reels.find((r) => r.id === body.reelId) : undefined;

    if (targetType === 'plan' && !resolvedPlan) {
      res.status(404).json({ error: 'Storyboard plan not found or expired.' });
      return;
    }
    if (targetType === 'poster' && !resolvedPoster) {
      res.status(404).json({ error: 'Poster not found.' });
      return;
    }
    if (targetType === 'reel' && !resolvedReel) {
      res.status(404).json({ error: 'Reel not found.' });
      return;
    }

    const result = await applyDirectorInstruction(db, {
      targetType,
      plan: resolvedPlan,
      poster: resolvedPoster,
      reel: resolvedReel,
      instruction: body.instruction,
      sceneIndex: body.sceneIndex,
    });

    if (result.plan) {
      updateRecentPlan(result.plan);
    }

    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'DIRECTOR_INSTRUCTION_APPLIED',
      details: `${targetType}: "${body.instruction.slice(0, 60)}" -> ${result.actionsTaken.join('; ')} (Cost delta: ₹${result.costDeltaInr.toFixed(2)})`,
    });
    saveDatabase(db);
    res.json({
      ...result,
      costDashboard: getCostDashboardMetrics(db),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Director instruction failed.' });
  }
});

// Deterministic Zero-Cost Local Repairs ("Fix Without AI Credits")
app.post('/api/ai/director/fix-local', requireStudioAuth, rateLimit(40, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    targetType?: 'plan' | 'poster' | 'reel';
    planId?: string;
    plan?: import('./server/types.ts').CreativeDirectorPlan;
    posterId?: string;
    reelId?: string;
    patch?: Record<string, unknown>;
  };

  try {
    const targetType = body.targetType || (body.posterId ? 'poster' : body.reelId ? 'reel' : 'plan');
    if (targetType === 'plan') {
      const plan = body.plan || (body.planId ? getRecentPlan(body.planId) : undefined);
      if (!plan) {
        res.status(404).json({ error: 'Plan not found.' });
        return;
      }
      const fixed = applyLocalFixesToPlan(db, plan, (body.patch || {}) as Parameters<typeof applyLocalFixesToPlan>[2]);
      updateRecentPlan(fixed.plan);
      saveDatabase(db);
      res.json({ plan: fixed.plan, preflight: fixed.preflight, changesApplied: fixed.changesApplied, aiCostInr: 0 });
      return;
    }

    if (targetType === 'poster' && body.posterId) {
      const poster = db.posters.find((p) => p.id === body.posterId);
      if (!poster) {
        res.status(404).json({ error: 'Poster not found.' });
        return;
      }
      const fixed = applyLocalFixesToPoster(db, poster, (body.patch || {}) as Parameters<typeof applyLocalFixesToPoster>[2]);
      const review = auditGeneratedPoster(db, poster);
      if (poster.campaignId) {
        const linked = db.campaigns.find((c) => c.id === poster.campaignId);
        if (linked) {
          linked.generatedContent.headline = poster.headline;
          linked.generatedContent.callToAction = poster.ctaText;
          recomputeCampaignHash(db, linked);
        }
      }
      appendAuditLog(db, {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'LOCAL_ZERO_COST_REPAIR',
        details: `Applied ₹0 local fixes on Poster "${poster.title}": ${fixed.changesApplied.join(', ')}`,
      });
      saveDatabase(db);
      res.json({ poster, postGenReview: review, changesApplied: fixed.changesApplied, aiCostInr: 0 });
      return;
    }

    if (targetType === 'reel' && body.reelId) {
      const reel = db.reels.find((r) => r.id === body.reelId);
      if (!reel) {
        res.status(404).json({ error: 'Reel not found.' });
        return;
      }
      const fixed = applyLocalFixesToReel(db, reel, (body.patch || {}) as Parameters<typeof applyLocalFixesToReel>[2]);
      const review = await auditGeneratedReel(db, reel);
      appendAuditLog(db, {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'LOCAL_ZERO_COST_REPAIR',
        details: `Applied ₹0 local fixes on Reel "${reel.title}": ${fixed.changesApplied.join(', ')}`,
      });
      saveDatabase(db);
      res.json({ reel, postGenReview: review, changesApplied: fixed.changesApplied, aiCostInr: 0 });
      return;
    }

    res.status(400).json({ error: 'Valid targetType and ID/plan required.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Local repair failed.' });
  }
});

// Re-run Honest Post-Generation Audit on an Existing Poster or Reel
app.post('/api/ai/director/review', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as { posterId?: string; reelId?: string };
  if (body.posterId) {
    const poster = db.posters.find((p) => p.id === body.posterId);
    if (!poster) {
      res.status(404).json({ error: 'Poster not found.' });
      return;
    }
    const postGenReview = auditGeneratedPoster(db, poster);
    saveDatabase(db);
    res.json({ poster, postGenReview });
    return;
  }
  if (body.reelId) {
    const reel = db.reels.find((r) => r.id === body.reelId);
    if (!reel) {
      res.status(404).json({ error: 'Reel not found.' });
      return;
    }
    const postGenReview = await auditGeneratedReel(db, reel);
    saveDatabase(db);
    res.json({ reel, postGenReview });
    return;
  }
  res.status(400).json({ error: 'posterId or reelId is required.' });
});

// Save & Manage Natural-Language Video Briefs + Director Conversations
app.post('/api/ai/director/briefs', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    id?: string;
    title?: string;
    description?: string;
    language?: LanguageOption;
    durationSec?: number;
    styleId?: CreativeArtStyleId;
    directorHistory?: import('./server/types.ts').DirectorMessage[];
  };

  const description = (body.description || '').trim();
  if (!description) {
    res.status(400).json({ error: 'Video description cannot be empty.' });
    return;
  }

  db.savedVideoBriefs = db.savedVideoBriefs || [];
  const now = new Date().toISOString();
  const title =
    (body.title || '').trim() ||
    description.split(/[.!\n]/)[0].trim().slice(0, 64) ||
    `${db.brandSettings.storeName} Video Brief`;

  const existing = body.id ? db.savedVideoBriefs.find((b) => b.id === body.id) : undefined;
  if (existing) {
    existing.title = title;
    existing.description = description;
    existing.language = body.language || existing.language || 'Hindi';
    existing.durationSec = Number(body.durationSec) || existing.durationSec || 20;
    existing.styleId = body.styleId || existing.styleId;
    if (body.directorHistory) existing.directorHistory = body.directorHistory;
    existing.updatedAt = now;
    saveDatabase(db);
    res.json({ brief: existing, savedVideoBriefs: db.savedVideoBriefs });
    return;
  }

  const created: import('./server/types.ts').SavedVideoBrief = {
    id: `vbrief-${crypto.randomUUID().slice(0, 8)}`,
    title,
    description,
    language: body.language || 'Hindi',
    durationSec: Number(body.durationSec) || 20,
    styleId: body.styleId,
    directorHistory: body.directorHistory || [],
    createdAt: now,
    updatedAt: now,
  };
  db.savedVideoBriefs.unshift(created);
  if (db.savedVideoBriefs.length > 30) {
    db.savedVideoBriefs = db.savedVideoBriefs.slice(0, 30);
  }
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'VIDEO_BRIEF_SAVED',
    details: `Saved video brief "${created.title}".`,
  });
  saveDatabase(db);
  res.json({ brief: created, savedVideoBriefs: db.savedVideoBriefs });
});

app.delete('/api/ai/director/briefs/:id', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const before = (db.savedVideoBriefs || []).length;
  db.savedVideoBriefs = (db.savedVideoBriefs || []).filter((b) => b.id !== req.params.id);
  if (db.savedVideoBriefs.length === before) {
    res.status(404).json({ error: 'Saved video brief not found.' });
    return;
  }
  saveDatabase(db);
  res.json({ ok: true, savedVideoBriefs: db.savedVideoBriefs });
});

// Consent-Gated In-Memory Audio Transcription Fallback (Gemini 3.5 Transcribe — Never stores raw audio files)
app.post('/api/ai/director/transcribe', requireStudioAuth, rateLimit(15, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    audioBase64?: string;
    mimeType?: string;
    languageHint?: string;
    consentToUpload?: boolean;
  };

  if (!body.consentToUpload) {
    res.status(402).json({
      code: 'CONSENT_REQUIRED',
      error: 'Explicit owner consent is required before sending recorded microphone audio to Gemini transcription.',
    });
    return;
  }

  try {
    const result = await transcribeAudioWithGemini(db, {
      audioBase64: body.audioBase64 || '',
      mimeType: body.mimeType || 'audio/webm',
      languageHint: body.languageHint,
      consentToUpload: true,
    });
    saveDatabase(db);
    res.json({
      transcript: result.transcript,
      detectedLanguage: result.detectedLanguage,
      modelUsed: result.modelUsed,
      estimatedCostInr: result.estimatedCostInr,
      costDashboard: getCostDashboardMetrics(db),
    });
  } catch (err) {
    saveDatabase(db);
    const code = (err as { code?: string })?.code || 'API_ERROR';
    const status = (err as { statusCode?: number })?.statusCode || (code === 'CONSENT_REQUIRED' ? 402 : 400);
    res.status(status).json({
      code,
      error: err instanceof Error ? err.message : 'Audio transcription failed.',
    });
  }
});

app.post('/api/ai/explore-styles', requireStudioAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    brief?: string;
    objective?: string;
    productIds?: string[];
    language?: LanguageOption;
    styles?: CreativeArtStyleId[];
    imageSourceMode?: ImageSourceMode;
    formatType?: PosterFormatType;
    size?: PosterSize;
    verifiedOffer?: string;
  };

  const imageSourceMode: ImageSourceMode = body.imageSourceMode || db.brandSettings.defaultImageSourceMode || 'auto';
  const productIds = Array.isArray(body.productIds) ? body.productIds : [];
  const selectedProducts =
    imageSourceMode === 'ai-generated' ? [] : db.products.filter((p) => productIds.includes(p.id));
  const outOfStock = selectedProducts.filter((p) => !p.inStock || p.stockQty <= 0 || !p.active);
  if (outOfStock.length > 0) {
    res.status(400).json({
      error: `Cannot promote out-of-stock or inactive products: ${outOfStock.map((p) => p.name).join(', ')}`,
    });
    return;
  }

  const language: LanguageOption = body.language || 'Hinglish';
  const objective = body.objective || 'Home Delivery Awareness';
  const brief = (body.brief || `Create a premium ${objective.toLowerCase()} poster for ${db.brandSettings.storeName}`).trim();
  const size = resolvePosterSize(body.size);
  const formatType = inferFormatTypeFromSize(size, body.formatType);
  const verifiedOffer = (body.verifiedOffer ?? '').trim();

  const requestedList =
    Array.isArray(body.styles) && body.styles.length > 0
      ? body.styles.slice(0, 4).map((s) => normalizeDesignStyleId(s))
      : (['minimalism', 'swiss-design', 'pop-art', 'victorian-style'] as ConcreteArtStyleId[]);

  const fallbackCopy = buildGroundedFallbackCopy({
    brief,
    objective,
    language,
    brand: db.brandSettings,
    products: selectedProducts,
    verifiedOffer,
  });

  let headline = fallbackCopy.headline;
  let bodyText = fallbackCopy.bodyText;
  let ctaText = fallbackCopy.ctaText;
  let deliveryBadge = fallbackCopy.deliveryBadge;
  let textModelUsed: string | undefined;
  let textCost = 0;

  try {
    const aiCopy = await generatePosterCopyWithCreativeDirector(db, {
      brief,
      objective,
      language,
      artDirection: requestedList[0],
      products: selectedProducts,
      verifiedOffer,
    });
    headline = aiCopy.headline || headline;
    bodyText = aiCopy.bodyText || bodyText;
    ctaText = aiCopy.ctaText || ctaText;
    deliveryBadge = aiCopy.deliveryBadge || deliveryBadge;
    textModelUsed = aiCopy.modelUsed;
    textCost = aiCopy.usage.estimatedCostInr;
  } catch {
    // Use grounded local copy cleanly
  }

  const comparisons = requestedList.map((st, idx) => {
    const { poster } = buildArtDirectedPoster({
      title: `${objective} · ${ART_DIRECTIONS[st].name}`,
      artDirection: st,
      imageSourceMode,
      formatType,
      size,
      language,
      brief,
      brand: db.brandSettings,
      products: selectedProducts,
      headline,
      bodyText,
      offerLabel: verifiedOffer,
      ctaText,
      deliveryBadge,
      modelInfo: {
        mode: 'template-free',
        textModel: idx === 0 ? textModelUsed : undefined,
        estimatedCostInr: idx === 0 ? textCost : 0,
        generationStatus: 'COMPLETED',
      },
    });
    return {
      styleId: st,
      styleName: ART_DIRECTIONS[st].name,
      category: ART_DIRECTIONS[st].tagline,
      typography: recommendTypographyForStyle(st, language, headline),
      poster,
    };
  });

  res.json({ comparisons });
});

app.post('/api/ai/generate-poster', requireStudioAuth, rateLimit(25, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as {
    brief?: string;
    objective?: string;
    productIds?: string[];
    language?: LanguageOption;
    artDirection?: CreativeArtStyleId;
    styleFusion?: StyleFusionConfig;
    imageSourceMode?: ImageSourceMode;
    formatType?: PosterFormatType;
    size?: PosterSize;
    generationMode?: 'template-free' | 'ai-backdrop' | 'ai-generated';
    aiProvider?: AiImageProviderId;
    variationsCount?: number;
    confirmPaidImage?: boolean;
    verifiedOffer?: string;
    imageModel?: string;
  };

  const imageSourceMode: ImageSourceMode = body.imageSourceMode || db.brandSettings.defaultImageSourceMode || 'auto';
  const productIds = Array.isArray(body.productIds) ? body.productIds : [];
  const selectedProducts =
    imageSourceMode === 'ai-generated' ? [] : db.products.filter((p) => productIds.includes(p.id));
  const outOfStock = selectedProducts.filter((p) => !p.inStock || p.stockQty <= 0 || !p.active);
  if (outOfStock.length > 0) {
    res.status(400).json({
      error: `Cannot promote out-of-stock or inactive products: ${outOfStock.map((p) => p.name).join(', ')}`,
    });
    return;
  }

  const language: LanguageOption = body.language || 'Hinglish';
  const objective = body.objective || 'Home Delivery Awareness';
  const brief = (body.brief || `Create a premium ${objective.toLowerCase()} poster for ${db.brandSettings.storeName}`).trim();
  const size = resolvePosterSize(body.size);
  const formatType = inferFormatTypeFromSize(size, body.formatType);

  const requestedStyle: CreativeArtStyleId = body.artDirection || 'auto';
  const primaryStyle: ConcreteArtStyleId =
    requestedStyle === 'auto'
      ? selectArtDirectionAuto(brief, objective, selectedProducts, imageSourceMode)
      : normalizeDesignStyleId(requestedStyle);

  const normalizedFusion: StyleFusionConfig | undefined =
    body.styleFusion && Array.isArray(body.styleFusion.secondaryStyles) && body.styleFusion.secondaryStyles.length > 0
      ? {
          primaryStyle,
          secondaryStyles: body.styleFusion.secondaryStyles
            .map((s) => normalizeDesignStyleId(s))
            .filter((s) => s !== primaryStyle)
            .slice(0, 2),
        }
      : undefined;

  const fusedSpec = normalizedFusion ? fuseDesignStyles(normalizedFusion) : ART_DIRECTIONS[primaryStyle];
  const verifiedOffer = (body.verifiedOffer ?? '').trim();
  const fallbackCopy = buildGroundedFallbackCopy({
    brief,
    objective,
    language,
    brand: db.brandSettings,
    products: selectedProducts,
    verifiedOffer,
  });

  let headline = fallbackCopy.headline;
  let bodyText = fallbackCopy.bodyText;
  let ctaText = fallbackCopy.ctaText;
  let deliveryBadge = fallbackCopy.deliveryBadge;
  const promptPair = buildImagePromptForStyle({
    styleId: primaryStyle,
    fusion: normalizedFusion,
    brief,
    imageSourceMode,
    products: selectedProducts,
  });
  let backgroundPrompt = promptPair.positivePrompt;
  const negativePrompt = promptPair.negativePrompt;
  let textModelUsed: string | undefined;
  let textUsageCostInr = 0;
  let notice: string | undefined;

  // Step 1: Use free-tier-compatible Gemini Flash text Creative Director if available
  try {
    const aiCopy = await generatePosterCopyWithCreativeDirector(db, {
      brief,
      objective,
      language,
      artDirection: primaryStyle,
      products: selectedProducts,
      verifiedOffer,
    });
    headline = aiCopy.headline || headline;
    bodyText = aiCopy.bodyText || bodyText;
    ctaText = aiCopy.ctaText || ctaText;
    deliveryBadge = aiCopy.deliveryBadge || deliveryBadge;
    if (aiCopy.backgroundPrompt) {
      backgroundPrompt = `${aiCopy.backgroundPrompt}. ${fusedSpec.imagePromptDirectives}`;
    }
    textModelUsed = aiCopy.modelUsed;
    textUsageCostInr = aiCopy.usage.estimatedCostInr;
  } catch (err) {
    notice =
      err instanceof Error
        ? `Creative copy used instant local director (${err.message})`
        : 'Creative copy used local director.';
  }

  // Step 2: Optional AI Background Generation ONLY when explicitly requested & authorized
  let aiBackdropUrl: string | undefined;
  let supabasePublicUrl: string | undefined;
  let supabaseStoragePath: string | undefined;
  let imageModelUsed: string | undefined;
  let providerUsed: AiImageProviderId | undefined;
  let imageCostInr = 0;
  let cacheHit = false;
  let generationStatus: 'COMPLETED' | 'FALLBACK' | 'FAILED' = 'COMPLETED';

  const wantsAiImage = body.generationMode === 'ai-backdrop' || body.generationMode === 'ai-generated';
  if (wantsAiImage) {
    const aspectRatio: '1:1' | '3:4' | '9:16' | '16:9' =
      size === '1080x1350' ? '3:4' : size === '1080x1920' ? '9:16' : size === '1200x628' || size === '1920x1080' ? '16:9' : '1:1';
    const refUrls =
      imageSourceMode === 'hybrid' || imageSourceMode === 'auto'
        ? selectedProducts.map((p) => p.imageUrl).filter(Boolean)
        : [];
    try {
      const bgRes = await generateAdImageUnified(db, {
        prompt: backgroundPrompt,
        negativePrompt,
        aspectRatio,
        sizeStr: size,
        provider: body.aiProvider || db.brandSettings.preferredImageProvider || 'auto',
        model: body.imageModel,
        referenceImageUrls: refUrls,
        confirmPaidUsage: Boolean(body.confirmPaidImage),
      });
      aiBackdropUrl = bgRes.publicUrl || bgRes.dataUrl;
      supabasePublicUrl = bgRes.supabasePublicUrl;
      supabaseStoragePath = bgRes.supabaseStoragePath;
      imageModelUsed = bgRes.modelUsed;
      providerUsed = bgRes.providerUsed;
      cacheHit = bgRes.cacheHit;
      imageCostInr = bgRes.usage?.estimatedCostInr ?? 0;
    } catch (err) {
      generationStatus = 'FALLBACK';
      const msg = err instanceof Error ? err.message : 'AI image generation unavailable.';
      notice = notice ? `${notice} · ${msg}` : `${msg} Rendered with ${fusedSpec.name} Universal Design Architecture instead.`;
    }
  }

  // Step 3: Assemble primary poster (+ optional extra comparisons; budget-capped to 1 paid image per request)
  const count = body.variationsCount === 3 && (db.brandSettings.maxImagesPerGeneration || 1) >= 1 ? 3 : 1;
  const allStyles = Object.keys(ART_DIRECTIONS) as ConcreteArtStyleId[];
  const stylesToBuild: ConcreteArtStyleId[] = [primaryStyle];
  if (count === 3) {
    for (const st of allStyles) {
      if (!stylesToBuild.includes(st) && stylesToBuild.length < 3) {
        stylesToBuild.push(st);
      }
    }
  }

  const builtPosters = stylesToBuild.map((st, idx) => {
    const { poster } = buildArtDirectedPoster({
      title: `${objective} · ${ART_DIRECTIONS[st].name}${idx > 0 ? ` (Var ${idx + 1})` : ''}`,
      artDirection: st,
      styleFusion: idx === 0 ? normalizedFusion : undefined,
      imageSourceMode,
      formatType,
      size,
      language,
      brief,
      brand: db.brandSettings,
      products: selectedProducts,
      headline,
      bodyText,
      offerLabel: verifiedOffer,
      ctaText,
      deliveryBadge,
      backgroundImageUrl: idx === 0 ? aiBackdropUrl : undefined,
      supabasePublicUrl: idx === 0 ? supabasePublicUrl : undefined,
      aiProvider: idx === 0 ? providerUsed : undefined,
      modelInfo: {
        mode:
          idx === 0 && aiBackdropUrl
            ? imageSourceMode === 'ai-generated'
              ? 'ai-generated'
              : 'ai-assisted'
            : 'template-free',
        aiProvider: idx === 0 ? providerUsed : undefined,
        textModel: textModelUsed,
        imageModel: idx === 0 ? imageModelUsed : undefined,
        imagePrompt: idx === 0 ? backgroundPrompt : undefined,
        estimatedCostInr: Number(((idx === 0 ? textUsageCostInr + imageCostInr : 0)).toFixed(4)),
        cacheHit: idx === 0 ? cacheHit : false,
        generationStatus: idx === 0 ? generationStatus : 'COMPLETED',
      },
    });
    return poster;
  });

  const primaryPoster = builtPosters[0];
  if (supabaseStoragePath) {
    primaryPoster.supabaseStoragePath = supabaseStoragePath;
  }
  db.posters.unshift(primaryPoster);
  if (db.posters.length > 80) {
    db.posters = db.posters.slice(0, 80);
  }

  if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
    void saveCreativeToSupabase(db.supabaseConfig, primaryPoster);
  }

  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'CREATIVE_DIRECTOR_POSTER_GENERATED',
    details: `Generated "${primaryPoster.title}" (${primaryPoster.artDirection}, ${primaryPoster.size}, mode: ${imageSourceMode}, QC min ${primaryPoster.qualityReport?.minScore}/10).`,
    versionHash: primaryPoster.versionHash,
  });
  saveDatabase(db);

  res.json({
    poster: primaryPoster,
    variations: builtPosters,
    qualityReport: primaryPoster.qualityReport,
    typographyRecommendation: recommendTypographyForStyle(primaryStyle, language, headline),
    notice,
  });
});

app.post('/api/ai/generate-campaign', requireStudioAuth, rateLimit(25, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = req.body || {};
  const imageSourceMode: ImageSourceMode = body.imageSourceMode || db.brandSettings.defaultImageSourceMode || 'auto';
  const productIds: string[] = Array.isArray(body.productIds) ? body.productIds : [];
  const selectedProducts =
    imageSourceMode === 'ai-generated' ? [] : db.products.filter((p) => productIds.includes(p.id));

  const outOfStock = selectedProducts.filter((p) => !p.inStock || p.stockQty <= 0 || !p.active);
  if (outOfStock.length > 0) {
    res.status(400).json({
      error: `Cannot promote out-of-stock or inactive products: ${outOfStock.map((p) => p.name).join(', ')}`,
    });
    return;
  }

  try {
    const requestedArt: CreativeArtStyleId = body.artDirection || 'auto';
    const objective = body.objective || 'Home Delivery Awareness';
    const resolvedArt: ConcreteArtStyleId =
      requestedArt === 'auto'
        ? selectArtDirectionAuto(body.brief || objective, objective, selectedProducts, imageSourceMode)
        : normalizeDesignStyleId(requestedArt);

    const { content, usage } = await generateCampaignWithGemini(db, {
      objective,
      brief: body.brief,
      platform: body.platform || 'instagram',
      targetAudience: body.targetAudience || 'Nearby families and homemakers',
      language: body.language || 'Hinglish',
      tone: body.tone || 'Warm, trustworthy, local',
      deliveryArea: body.deliveryArea || db.brandSettings.serviceableAreas.join(', '),
      style: body.style || ART_DIRECTIONS[resolvedArt].name,
      artDirection: resolvedArt,
      format: body.format || 'Instagram feed post',
      verifiedOffer: body.verifiedOffer || '',
      products: selectedProducts,
    });

    const campaignId = `camp-${crypto.randomUUID().slice(0, 8)}`;
    const posterId = `poster-${crypto.randomUUID().slice(0, 8)}`;
    const slug = `${objective.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 22)}-${crypto
      .randomUUID()
      .slice(0, 4)}`;

    const posterSize = resolvePosterSize(body.posterSize);
    const formatType = inferFormatTypeFromSize(posterSize, body.formatType);
    const priceSnapshot: Record<string, number> = {};
    for (const p of selectedProducts) {
      priceSnapshot[p.id] = p.price;
    }

    const { poster } = buildArtDirectedPoster({
      id: posterId,
      campaignId,
      title: `${objective} Poster`,
      artDirection: resolvedArt,
      styleFusion: body.styleFusion,
      imageSourceMode,
      formatType,
      size: posterSize,
      language: body.language || 'Hinglish',
      brief: body.brief || objective,
      brand: db.brandSettings,
      products: selectedProducts,
      headline: content.headline,
      bodyText: content.caption.slice(0, 140),
      offerLabel: body.verifiedOffer || '',
      ctaText: content.callToAction.slice(0, 26),
      modelInfo: {
        mode: 'template-free',
        textModel: usage.model,
        estimatedCostInr: usage.estimatedCostInr,
        generationStatus: 'COMPLETED',
      },
    });

    const targetPlatforms: PlatformId[] = Array.isArray(body.targetPlatforms) && body.targetPlatforms.length > 0
      ? body.targetPlatforms
      : [body.platform || 'instagram', 'facebook'];

    const campaign: CampaignRecord = {
      id: campaignId,
      title: `${body.objective || 'Campaign'} (${body.language || 'Hinglish'})`,
      objective: body.objective || 'Home Delivery Awareness',
      platform: body.platform || 'instagram',
      targetPlatforms,
      targetAudience: body.targetAudience || 'Nearby families and homemakers',
      language: body.language || 'Hinglish',
      tone: body.tone || 'Warm, neighborhood friendly',
      deliveryArea: body.deliveryArea || db.brandSettings.serviceableAreas.join(', '),
      style: body.style || ART_DIRECTIONS[resolvedArt].name,
      format: body.format || 'Instagram feed post',
      productIds: imageSourceMode === 'ai-generated' ? [] : productIds,
      productPriceSnapshot: priceSnapshot,
      verifiedOffer: body.verifiedOffer || '',
      generatedContent: content,
      posterId,
      state: 'GENERATED',
      versionHash: '',
      timezone: db.brandSettings.timezone || 'Asia/Kolkata',
      trackingSlug: slug,
      isDemo: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      auditTrail: [],
    };

    db.posters.unshift(poster);
    db.campaigns.unshift(campaign);
    recomputeCampaignHash(db, campaign);

    const trackingLink: TrackingLink = {
      id: `trk-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      campaignId,
      platform: campaign.platform,
      creativeId: posterId,
      destinationUrl: db.brandSettings.customerOrderingUrl || 'https://order.balajiprovision.in',
      utmSource: campaign.platform,
      utmMedium: 'social_post',
      utmCampaign: slug,
      clicks: 0,
      verifiedOrders: 0,
      attributedRevenueInr: 0,
      createdAt: new Date().toISOString(),
    };
    db.trackingLinks.unshift(trackingLink);

    if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
      void saveCreativeToSupabase(db.supabaseConfig, poster);
    }

    appendAuditLog(
      db,
      {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'AI_CAMPAIGN_GENERATED',
        details: `Generated campaign "${campaign.title}" (${resolvedArt}, ${posterSize}) via ${usage.model} (Est. ₹${usage.estimatedCostInr.toFixed(2)}).`,
        versionHash: campaign.versionHash,
      },
      campaign
    );
    saveDatabase(db);

    res.json({ campaign, poster, trackingLink, usage });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Campaign generation failed.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/ai/regenerate-element', requireStudioAuth, rateLimit(40, 60_000), async (req: AuthenticatedRequest, res) => {
  const { campaignId, element } = (req.body || {}) as {
    campaignId?: string;
    element?: 'headline' | 'caption' | 'hashtags' | 'callToAction' | 'imageGenerationPrompt' | 'reelScript';
  };
  const db = loadDatabase();
  const campaign = db.campaigns.find((c) => c.id === campaignId);
  if (!campaign || !element) {
    res.status(404).json({ error: 'Campaign or element not found.' });
    return;
  }

  try {
    const { value, usage } = await regenerateCampaignElementWithGemini(db, element, campaign.generatedContent, {
      language: campaign.language,
      objective: campaign.objective,
      tone: campaign.tone,
      deliveryArea: campaign.deliveryArea,
    });

    if (element === 'hashtags' && Array.isArray(value)) {
      campaign.generatedContent.hashtags = value;
    } else if (typeof value === 'string') {
      if (element === 'headline') campaign.generatedContent.headline = value;
      else if (element === 'caption') campaign.generatedContent.caption = value;
      else if (element === 'callToAction') campaign.generatedContent.callToAction = value;
      else if (element === 'imageGenerationPrompt') campaign.generatedContent.imageGenerationPrompt = value;
      else if (element === 'reelScript') campaign.generatedContent.reelScript = value;
    }
    campaign.updatedAt = new Date().toISOString();
    recomputeCampaignHash(db, campaign);
    appendAuditLog(
      db,
      {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'AI_ELEMENT_REGENERATED',
        details: `Regenerated "${element}" without overwriting campaign.`,
        versionHash: campaign.versionHash,
      },
      campaign
    );
    saveDatabase(db);
    res.json({ campaign, value, usage });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Element regeneration failed.' });
  }
});

app.post('/api/ai/generate-image', requireStudioAuth, rateLimit(15, 60_000), async (req: AuthenticatedRequest, res) => {
  const {
    prompt,
    negativePrompt,
    aspectRatio,
    sizeStr,
    provider,
    model,
    referenceImageUrls,
    confirmPaidUsage,
    skipCache,
    isRegeneration,
    campaignId,
  } = (req.body || {}) as {
    prompt?: string;
    negativePrompt?: string;
    aspectRatio?: '1:1' | '3:4' | '9:16' | '16:9';
    sizeStr?: string;
    provider?: AiImageProviderId;
    model?: string;
    referenceImageUrls?: string[];
    confirmPaidUsage?: boolean;
    skipCache?: boolean;
    isRegeneration?: boolean;
    campaignId?: string;
  };
  if (!prompt) {
    res.status(400).json({ error: 'Image prompt is required.' });
    return;
  }
  const db = loadDatabase();
  try {
    const result = await generateAdImageUnified(db, {
      prompt,
      negativePrompt,
      aspectRatio: aspectRatio || '1:1',
      sizeStr,
      provider,
      model,
      referenceImageUrls,
      confirmPaidUsage: Boolean(confirmPaidUsage),
      skipCache: Boolean(skipCache),
      isRegeneration: Boolean(isRegeneration),
      campaignId,
    });
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: result.cacheHit ? 'AI_BACKGROUND_REUSED_CACHE' : 'AI_BACKGROUND_GENERATED',
      details: `${result.cacheHit ? 'Reused cached' : 'Generated'} ad visual via ${result.providerUsed} (${result.modelUsed}).`,
    });
    saveDatabase(db);
    res.json({
      ...result,
      providerStats: db.providerStats || {},
      costDashboard: getCostDashboardMetrics(db),
    });
  } catch (err) {
    saveDatabase(db);
    const typedErr = err as { code?: string; suggestedModels?: string[] };
    const code = typedErr?.code || 'API_ERROR';
    const message = err instanceof Error ? err.message : 'AI image generation failed.';
    const status =
      code === 'CONSENT_REQUIRED' || code === 'INSUFFICIENT_CREDITS' || code === 'BUDGET_EXCEEDED'
        ? 402
        : code === 'MODEL_UNAVAILABLE'
          ? 404
          : code === 'RATE_LIMITED' || code === 'DAILY_LIMIT_REACHED'
            ? 429
            : code === 'PROVIDER_NOT_CONFIGURED'
              ? 503
              : 500;
    res.status(status).json({
      code,
      error: message,
      suggestedModels: typedErr?.suggestedModels,
      providerStats: db.providerStats || {},
      costDashboard: getCostDashboardMetrics(db),
      hint: 'Free template rendering remains available at ₹0 cost. Add your new sk-or-v1-... key to OPENROUTER_NEW_API_KEY or OPENROUTER_API_KEY in Variables and enable Paid AI Image Generation in Brand Settings when ready.',
    });
  }
});

app.post('/api/ai/generate-reel', requireStudioAuth, rateLimit(15, 60_000), async (req: AuthenticatedRequest, res) => {
  const {
    topic,
    campaignType,
    language,
    visualStyle,
    resolution,
    musicTrackId,
    enableSfx,
    enableVoiceoverTts,
    voiceName,
    productIds,
    durationTargetSec,
    campaignId,
  } = (req.body || {}) as {
    topic?: string;
    campaignType?: string;
    language?: 'Hindi' | 'Hinglish' | 'English';
    visualStyle?: import('./server/types.ts').ReelVisualStyleId;
    resolution?: '1080x1920' | '720x1280' | '540x960';
    musicTrackId?: import('./server/types.ts').ReelMusicTrackId;
    enableSfx?: boolean;
    enableVoiceoverTts?: boolean;
    voiceName?: 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir';
    productIds?: string[];
    durationTargetSec?: number;
    campaignId?: string;
  };
  const db = loadDatabase();
  const inStockPool = db.products.filter((p) => p.inStock && p.active);
  const selectedProducts = inStockPool.filter((p) => (productIds || []).includes(p.id));
  const targetProducts = selectedProducts.length > 0 ? selectedProducts : inStockPool.slice(0, 4);

  try {
    const generated = await generateReelStoryboardWithGemini(db, {
      topic: topic || campaignType || 'Home Delivery Express Showcase',
      campaignType: campaignType || 'Home delivery advertisement',
      language: language || 'Hinglish',
      visualStyle: visualStyle || 'auto',
      products: targetProducts,
      durationTargetSec: durationTargetSec || 18,
    });

    const reelId = `reel-${crypto.randomUUID().slice(0, 8)}`;
    const chosenMusicTrack = musicTrackId || generated.musicTrackId || 'upbeat-quick-commerce';
    const trackLabelMap: Record<string, string> = {
      'upbeat-quick-commerce': 'Upbeat Quick-Commerce Groove (122 BPM)',
      'festive-warm': 'Festive Marigold Chime Pulse (112 BPM)',
      'minimal-groove': 'Modern Minimal Acoustic Chord (104 BPM)',
      none: 'No Background Music',
    };

    const reel: import('./server/types.ts').ReelProject = {
      id: reelId,
      campaignId,
      campaignType: campaignType || 'Home delivery advertisement',
      title: generated.title,
      briefPrompt: topic,
      visualStyle: visualStyle || 'auto',
      resolvedVisualStyle: generated.resolvedVisualStyle,
      hookLine: generated.hookLine,
      voiceoverScript: generated.voiceoverScript,
      caption: generated.caption,
      hashtags: generated.hashtags,
      language: language || 'Hinglish',
      aspectRatio: '9:16',
      resolution: resolution || '1080x1920',
      fps: 30,
      audioTrackName: trackLabelMap[chosenMusicTrack] || 'Upbeat Quick-Commerce Groove',
      musicTrackId: chosenMusicTrack,
      enableSfx: enableSfx !== false,
      enableVoiceoverTts: Boolean(enableVoiceoverTts),
      voiceName: voiceName || 'Kore',
      includeEndCard: true,
      endCardHeadline: generated.endCardHeadline,
      endCardCta: generated.endCardCta,
      scenes: generated.scenes,
      renderStatus: 'DRAFT',
      renderProgress: 0,
      renderStage: 'planning',
      renderStageMessage: 'Scene storyboard planned.',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    reel.subtitleTimings = computeSubtitleTimeline(reel);

    let ttsNotice: string | undefined;
    if (enableVoiceoverTts && reel.voiceoverScript) {
      const tts = await generateReelVoiceoverWithGeminiTts(db, reel.id, reel.voiceoverScript, {
        language: reel.language,
        voiceName: reel.voiceName,
      });
      if (tts.ok && tts.publicUrl) {
        reel.voiceoverAudioUrl = tts.publicUrl;
        reel.voiceoverDurationSec = tts.durationSec;
      } else {
        ttsNotice = tts.error || 'Voice-over TTS skipped; continuing with music + transition SFX.';
      }
    }

    db.reels.unshift(reel);
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'AI_REEL_STORYBOARD_CREATED',
      details: `Created 9:16 Reel "${reel.title}" (${reel.resolvedVisualStyle}, ${reel.scenes.length} scenes, ${reel.resolution}).`,
    });
    saveDatabase(db);
    res.json({ reel, usage: generated.usage, ttsNotice });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Reel generation failed.' });
  }
});

// 8. Posters, Quality Control & Creative Gallery
app.post('/api/posters/:id/qc', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const existing = db.posters.find((p) => p.id === req.params.id);
  const draftPayload = (req.body || {}) as Partial<PosterDesign>;
  const target: PosterDesign | undefined = existing
    ? { ...existing, ...draftPayload, updatedAt: new Date().toISOString() }
    : (draftPayload as PosterDesign);

  if (!target || !target.elements) {
    res.status(404).json({ error: 'Poster not found.' });
    return;
  }

  const { poster, report } = runQualityControlAndRepair(target, db.brandSettings, db.products);
  if (existing) {
    Object.assign(existing, poster);
    saveDatabase(db);
  }
  res.json({ poster, report });
});

app.post('/api/posters', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const payload = (req.body || {}) as Partial<PosterDesign> & { revisionLabel?: string };
  const existing = payload.id ? db.posters.find((p) => p.id === payload.id) : undefined;

  let revisionEntry: PosterRevision | undefined;
  if (existing) {
    const cleanSnapshotObj = { ...existing, renderedPngDataUrl: undefined, revisions: undefined };
    revisionEntry = {
      id: `rev-${crypto.randomUUID().slice(0, 6)}`,
      savedAt: new Date().toISOString(),
      label: payload.revisionLabel || `Saved Revision (${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})`,
      headline: existing.headline,
      artDirection: existing.artDirection,
      snapshotJson: JSON.stringify(cleanSnapshotObj),
    };
  }

  for (const key of ['approvalStatus', 'publicationStatus', 'isPublishedAsset', 'versionHash'] as const) delete payload[key];
  const versionBefore = existing?.versionHash;
  const rawPoster: PosterDesign = existing
    ? {
        ...existing,
        ...payload,
        revisions: revisionEntry
          ? [revisionEntry, ...(existing.revisions || [])].slice(0, 8)
          : existing.revisions || [],
        updatedAt: new Date().toISOString(),
      }
    : {
        id: `poster-${crypto.randomUUID().slice(0, 8)}`,
        title: payload.title || 'Balaji Marketing Poster',
        templateId: payload.templateId || 'home-delivery',
        artDirection: normalizeDesignStyleId(payload.artDirection || 'vector-art'),
        styleFusion: payload.styleFusion,
        imageSourceMode: payload.imageSourceMode || 'auto',
        formatType: inferFormatTypeFromSize(resolvePosterSize(payload.size), payload.formatType),
        size: resolvePosterSize(payload.size),
        backgroundColor: payload.backgroundColor || '#171717',
        secondaryColor: payload.secondaryColor || '#292524',
        accentColor: payload.accentColor || db.brandSettings.primaryColor,
        textColor: payload.textColor || '#FFFFFF',
        fontFamily: payload.fontFamily || 'Plus Jakarta Sans',
        backgroundImageUrl: payload.backgroundImageUrl,
        gradientCss: payload.gradientCss,
        headline: payload.headline || 'Fresh Kirana Delivered Fast!',
        subheadline: payload.subheadline || db.brandSettings.storeName,
        bodyText: payload.bodyText || '',
        offerLabel: payload.offerLabel || 'TRUSTED LOCAL QUALITY',
        priceText: payload.priceText || '',
        ctaText: payload.ctaText || 'Order Now',
        deliveryBadge: payload.deliveryBadge || 'LOCAL HOME DELIVERY',
        storePhone: payload.storePhone || db.brandSettings.whatsappNumber,
        showPodium: payload.showPodium ?? true,
        showLogo: payload.showLogo ?? true,
        productFrameMode: payload.productFrameMode || 'pedestal-hero',
        knockoutWhiteBg: payload.knockoutWhiteBg ?? false,
        productImages: payload.productImages || [],
        carouselSlides: payload.carouselSlides,
        elements: payload.elements || buildPosterElements(payload.templateId || 'home-delivery'),
        versionHash: '',
        isPublishedAsset: Boolean(payload.isPublishedAsset),
        approvalStatus: payload.approvalStatus || 'PENDING',
        publicationStatus: payload.publicationStatus || 'NOT_PUBLISHED',
        campaignId: payload.campaignId,
        modelInfo: payload.modelInfo || { mode: 'template-free' },
        revisions: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

  const { poster } = runQualityControlAndRepair(rawPoster, db.brandSettings, db.products);
  if (versionBefore && versionBefore !== poster.versionHash) poster.approvalStatus = 'PENDING';
  if (existing) {
    Object.assign(existing, poster);
  } else {
    db.posters.unshift(poster);
  }
  if (payload.renderedPngDataUrl) {
    await savePosterPicture(poster, payload.renderedPngDataUrl).catch((err) => console.error('Poster picture:', err.message));
  }

  if (poster.renderedPngDataUrl && db.supabaseConfig.connectionStatus === 'CONNECTED') {
    const up = await uploadAssetToSupabaseStorage(
      db.supabaseConfig,
      'marketing-drafts',
      `${poster.id}.png`,
      poster.renderedPngDataUrl
    );
    if (up.ok && up.storagePath) {
      poster.supabaseStoragePath = up.storagePath;
    }
  }
  if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
    await saveCreativeToSupabase(db.supabaseConfig, poster);
  }

  if (poster.campaignId) {
    const linked = db.campaigns.find((c) => c.id === poster.campaignId);
    if (linked) {
      linked.posterId = poster.id;
      linked.updatedAt = new Date().toISOString();
      recomputeCampaignHash(db, linked);
    }
  }

  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: existing ? 'POSTER_SAVED' : 'POSTER_CREATED',
    details: `Saved poster "${poster.title}" (${poster.size}) to Creative Gallery.`,
    versionHash: poster.versionHash,
  });
  saveDatabase(db);
  res.json({ poster });
});

/** Stores the finished picture of the version on screen, so that exact picture is what gets published. */
app.post('/api/posters/:id/picture', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  const poster = loadDatabase().posters.find((p) => p.id === req.params.id);
  if (!poster) {
    res.status(404).json({ error: 'Poster not found.' });
    return;
  }
  try {
    await savePosterPicture(poster, String(req.body?.pngDataUrl || ''));
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'The picture could not be saved.' });
  }
});

app.delete('/api/posters/:id', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const idx = db.posters.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Poster not found.' });
    return;
  }
  const [removed] = db.posters.splice(idx, 1);
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'POSTER_DELETED',
    details: `Deleted poster "${removed.title}".`,
  });
  saveDatabase(db);
  res.json({ ok: true });
});

app.post(
  '/api/posters/:id/approve',
  requireStudioAuth,
  requireRole(['owner', 'admin', 'reviewer']),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const poster = db.posters.find((p) => p.id === req.params.id);
    if (!poster) {
      res.status(404).json({ error: 'Poster not found.' });
      return;
    }

    // Ensure a campaign record exists & is also exact-hash approved so Publish works directly
    let campaign = poster.campaignId ? db.campaigns.find((c) => c.id === poster.campaignId) : undefined;
    if (!campaign) {
      const campId = `camp-${crypto.randomUUID().slice(0, 8)}`;
      const slug = `${(poster.title || 'balaji-ad').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 22)}-${crypto
        .randomUUID()
        .slice(0, 4)}`;
      campaign = {
        id: campId,
        title: poster.title,
        objective: poster.title,
        platform: 'instagram',
        targetPlatforms: ['instagram', 'facebook'],
        targetAudience: 'Nearby families and homemakers',
        language: /[\u0900-\u097F]/.test(poster.headline) ? 'Hindi' : 'Hinglish',
        tone: 'Warm, local, trustworthy',
        deliveryArea: db.brandSettings.serviceableAreas.join(', '),
        style: poster.artDirection || 'vector-art',
        format: poster.formatType || 'poster',
        productIds: poster.productImages.map((pi) => pi.productId),
        productPriceSnapshot: Object.fromEntries(poster.productImages.map((pi) => [pi.productId, pi.price])),
        verifiedOffer: poster.offerLabel || '',
        generatedContent: {
          headline: poster.headline,
          caption: `${poster.headline}\n\n${poster.bodyText}`,
          hashtags: ['#BalajiProvisionStore', '#FreshGroceries', '#KiranaHomeDelivery'],
          callToAction: poster.ctaText || 'Order Now',
          creativeDescription: poster.creativeBriefPrompt || poster.title,
          visualLayoutRecommendation: poster.artDirection || 'auto',
          imageGenerationPrompt: poster.modelInfo?.imagePrompt || '',
          suggestedSchedule: '7:00 PM IST',
          alternatives: [],
        },
        posterId: poster.id,
        state: 'GENERATED',
        versionHash: '',
        timezone: db.brandSettings.timezone || 'Asia/Kolkata',
        trackingSlug: slug,
        isDemo: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        auditTrail: [],
      };
      poster.campaignId = campId;
      db.campaigns.unshift(campaign);
    }

    ensureTrackingLink(db, campaign);
    const sampleProblem = sampleContactProblem(db, campaign);
    if (sampleProblem) {
      res.status(400).json({ error: sampleProblem });
      return;
    }
    if (refreshCampaignPrices(db, campaign)) {
      Object.assign(poster, runQualityControlAndRepair(poster, db.brandSettings, db.products).poster, { approvalStatus: 'PENDING' });
      recomputeCampaignHash(db, campaign);
      saveDatabase(db);
      res.status(409).json({ error: 'A price changed in your catalogue, so this creative was updated to the new price. Check it and approve again.', code: 'PRICES_UPDATED' });
      return;
    }
    const verification = verifyCampaignProducts(db, campaign);
    if (!verification.ok) {
      res.status(400).json({ error: `Approval blocked: ${verification.errors.join(' ')}` });
      return;
    }

    const currentHash = recomputeCampaignHash(db, campaign);
    campaign.state = campaign.scheduledAtUtc ? 'SCHEDULED' : 'APPROVED';
    campaign.approvedVersionHash = currentHash;
    campaign.approvedBy = req.studioSession!.name;
    campaign.approvedAt = new Date().toISOString();
    campaign.reviewerNotes = 'Approved from studio preview.';
    poster.approvalStatus = 'APPROVED';
    poster.updatedAt = new Date().toISOString();
    campaign.updatedAt = new Date().toISOString();

    appendAuditLog(
      db,
      {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'APPROVED',
        details: `Approved creative "${poster.title}" (version ${currentHash}).`,
        versionHash: currentHash,
      },
      campaign
    );
    saveDatabase(db);
    res.json({ poster, campaign });
  }
);

app.post('/api/posters/:id/duplicate', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const src = db.posters.find((p) => p.id === req.params.id);
  if (!src) {
    res.status(404).json({ error: 'Poster not found.' });
    return;
  }
  const copy: PosterDesign = {
    ...JSON.parse(JSON.stringify(src)),
    id: `poster-${crypto.randomUUID().slice(0, 8)}`,
    campaignId: undefined,
    title: `${src.title} (Copy)`,
    isPublishedAsset: false,
    approvalStatus: 'PENDING',
    publicationStatus: 'NOT_PUBLISHED',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const { poster } = runQualityControlAndRepair(copy, db.brandSettings, db.products);
  db.posters.unshift(poster);
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'POSTER_DUPLICATED',
    details: `Duplicated creative "${src.title}".`,
  });
  saveDatabase(db);
  res.json({ poster });
});

app.post('/api/posters/:id/repurpose', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as { target?: import('./server/types.ts').RepurposeTargetPreset };
  const target: import('./server/types.ts').RepurposeTargetPreset = body.target || 'instagram-post';
  try {
    const result = repurposePosterAsset(db, req.params.id, target, {
      name: req.studioSession!.name,
      role: req.studioSession!.role,
    });
    saveDatabase(db);
    res.json(result);
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode || 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Repurpose failed.' });
  }
});

// 9. Campaigns, Approval Center & Calendar Scheduling
app.put('/api/campaigns/:id', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const campaign = db.campaigns.find((c) => c.id === req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  const updates = req.body || {};
  if (updates.generatedContent) {
    campaign.generatedContent = { ...campaign.generatedContent, ...updates.generatedContent };
  }
  if (Array.isArray(updates.targetPlatforms)) {
    campaign.targetPlatforms = updates.targetPlatforms;
  }
  if (typeof updates.verifiedOffer === 'string') {
    campaign.verifiedOffer = updates.verifiedOffer;
  }
  if (typeof updates.title === 'string') {
    campaign.title = updates.title;
  }
  if (typeof updates.posterId === 'string') {
    campaign.posterId = updates.posterId;
  }
  campaign.updatedAt = new Date().toISOString();
  recomputeCampaignHash(db, campaign);
  saveDatabase(db);
  res.json({ campaign });
});

app.post('/api/campaigns/:id/submit-review', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const campaign = db.campaigns.find((c) => c.id === req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  const verification = verifyCampaignProducts(db, campaign);
  if (!verification.ok) {
    res.status(400).json({ error: verification.errors.join(' ') });
    return;
  }
  recomputeCampaignHash(db, campaign);
  campaign.state = 'IN_REVIEW';
  campaign.updatedAt = new Date().toISOString();
  appendAuditLog(
    db,
    {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'SUBMITTED_FOR_REVIEW',
      details: `Submitted exact version (${campaign.versionHash}) for owner review.`,
      versionHash: campaign.versionHash,
    },
    campaign
  );
  saveDatabase(db);
  res.json({ campaign });
});

app.post(
  '/api/campaigns/:id/approve',
  requireStudioAuth,
  requireRole(['owner', 'admin', 'reviewer']),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    ensureTrackingLink(db, campaign);
    const sampleProblem = sampleContactProblem(db, campaign);
    if (sampleProblem) {
      res.status(400).json({ error: sampleProblem });
      return;
    }
    if (refreshCampaignPrices(db, campaign)) {
      const linked = db.posters.find((p) => p.id === campaign.posterId);
      if (linked) Object.assign(linked, runQualityControlAndRepair(linked, db.brandSettings, db.products).poster, { approvalStatus: 'PENDING' });
      recomputeCampaignHash(db, campaign);
      saveDatabase(db);
      res.status(409).json({ error: 'A price changed in your catalogue, so this creative was updated to the new price. Check it and approve again.', code: 'PRICES_UPDATED' });
      return;
    }

    // Mandatory product & stock verification before approval
    const verification = verifyCampaignProducts(db, campaign);
    if (!verification.ok) {
      res.status(400).json({
        error: `Approval blocked: ${verification.errors.join(' ')}`,
      });
      return;
    }

    const currentHash = recomputeCampaignHash(db, campaign);
    const { expectedVersionHash, notes } = (req.body || {}) as {
      expectedVersionHash?: string;
      notes?: string;
    };
    if (expectedVersionHash && expectedVersionHash !== currentHash) {
      res.status(409).json({
        error: 'Content changed while reviewing. Refresh and review the latest version before approving.',
      });
      return;
    }

    campaign.state = campaign.scheduledAtUtc ? 'SCHEDULED' : 'APPROVED';
    campaign.approvedVersionHash = currentHash;
    campaign.approvedBy = req.studioSession!.name;
    campaign.approvedAt = new Date().toISOString();
    campaign.reviewerNotes = notes || 'Verified product prices, stock, and brand layout.';
    campaign.updatedAt = new Date().toISOString();

    appendAuditLog(
      db,
      {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'APPROVED',
        details: `Approved exact version hash ${currentHash}.`,
        versionHash: currentHash,
      },
      campaign
    );
    saveDatabase(db);
    res.json({ campaign });
  }
);

app.post(
  '/api/campaigns/:id/reject',
  requireStudioAuth,
  requireRole(['owner', 'admin', 'reviewer']),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const { notes, requestChanges } = (req.body || {}) as { notes?: string; requestChanges?: boolean };
    campaign.state = requestChanges ? 'CHANGES_REQUESTED' : 'REJECTED';
    campaign.approvedVersionHash = undefined;
    campaign.reviewerNotes = notes || (requestChanges ? 'Changes requested by reviewer.' : 'Rejected by reviewer.');
    campaign.updatedAt = new Date().toISOString();

    appendAuditLog(
      db,
      {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: requestChanges ? 'CHANGES_REQUESTED' : 'REJECTED',
        details: campaign.reviewerNotes,
        versionHash: campaign.versionHash,
      },
      campaign
    );
    saveDatabase(db);
    res.json({ campaign });
  }
);

app.post('/api/campaigns/:id/schedule', requireStudioAuth, requireRole(['owner', 'admin']), (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const campaign = db.campaigns.find((c) => c.id === req.params.id);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  const { scheduledAtUtc, targetPlatforms } = (req.body || {}) as {
    scheduledAtUtc?: string;
    targetPlatforms?: PlatformId[];
  };
  if (!scheduledAtUtc) {
    res.status(400).json({ error: 'scheduledAtUtc is required.' });
    return;
  }
  const scheduledTime = new Date(scheduledAtUtc).getTime();
  if (Number.isNaN(scheduledTime) || scheduledTime < Date.now() - 60_000) {
    res.status(400).json({ error: 'Choose a time in the future.' });
    return;
  }

  if (Array.isArray(targetPlatforms) && targetPlatforms.length > 0) {
    campaign.targetPlatforms = targetPlatforms;
  }
  recomputeCampaignHash(db, campaign);

  if (db.brandSettings.requireOwnerApproval && campaign.approvedVersionHash !== campaign.versionHash) {
    res.status(400).json({
      error: 'Exact campaign version must be approved in Approval Center before scheduling.',
    });
    return;
  }

  campaign.scheduledAtUtc = new Date(scheduledAtUtc).toISOString();
  campaign.state = 'SCHEDULED';
  campaign.updatedAt = new Date().toISOString();

  appendAuditLog(
    db,
    {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'SCHEDULED',
      details: `Scheduled for ${campaign.scheduledAtUtc} (UTC) across ${campaign.targetPlatforms.join(', ')}.`,
      versionHash: campaign.versionHash,
    },
    campaign
  );
  saveDatabase(db);
  res.json({ campaign });
});

app.post('/api/campaigns/:id/duplicate', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const source = db.campaigns.find((c) => c.id === req.params.id);
  if (!source) {
    res.status(404).json({ error: 'Source campaign not found.' });
    return;
  }
  const copyId = `camp-${crypto.randomUUID().slice(0, 8)}`;
  const copy: CampaignRecord = {
    ...JSON.parse(JSON.stringify(source)),
    id: copyId,
    title: `${source.title} (Copy)`,
    state: 'DRAFT',
    approvedVersionHash: undefined,
    approvedBy: undefined,
    approvedAt: undefined,
    scheduledAtUtc: undefined,
    trackingSlug: `${source.trackingSlug}-${crypto.randomUUID().slice(0, 4)}`,
    isDemo: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    auditTrail: [],
  };
  recomputeCampaignHash(db, copy);
  db.campaigns.unshift(copy);
  appendAuditLog(
    db,
    {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'CAMPAIGN_DUPLICATED',
      details: `Duplicated from campaign "${source.title}".`,
    },
    copy
  );
  saveDatabase(db);
  res.json({ campaign: copy });
});

// 10. Reel Studio & Real FFmpeg Motion-Graphics Rendering
const activeRenderJobs = new Map<
  string,
  {
    reelId: string;
    stage: import('./server/types.ts').ReelRenderStage;
    progress: number;
    message: string;
    renderStatus: 'DRAFT' | 'RENDERING' | 'READY' | 'FAILED';
    renderedVideoUrl?: string;
    fileSizeBytes?: number;
    durationActualSec?: number;
    renderError?: string;
    updatedAt: string;
  }
>();

app.post('/api/reels', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const payload = { ...(req.body || {}) };
  for (const key of ['approvedForPublish', 'approvedAt', 'approvedBy', 'renderedVideoUrl', 'videoJobId', 'videoPollingUrl']) delete payload[key];
  const existing = payload.id ? db.reels.find((r) => r.id === payload.id) : undefined;
  if (existing) existing.approvedForPublish = false;
  const reel = existing
    ? Object.assign(existing, payload, { updatedAt: new Date().toISOString() })
    : {
        ...payload,
        id: `reel-${crypto.randomUUID().slice(0, 8)}`,
        renderStatus: 'DRAFT',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
  reel.subtitleTimings = computeSubtitleTimeline(reel);
  if (!existing) {
    db.reels.unshift(reel);
  }
  saveDatabase(db);
  res.json({ reel });
});

app.post(
  '/api/reels/:id/approve',
  requireStudioAuth,
  requireRole(['owner', 'admin', 'reviewer']),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const reel = db.reels.find((r) => r.id === req.params.id);
    if (!reel) {
      res.status(404).json({ error: 'Reel project not found.' });
      return;
    }
    if (!getRenderedReelPath(reel.id)) {
      res.status(400).json({ error: 'Make the final video before approving it.' });
      return;
    }
    reel.approvedForPublish = true;
    reel.approvedBy = req.studioSession!.name;
    reel.approvedAt = new Date().toISOString();
    reel.updatedAt = new Date().toISOString();

    let campaign = reel.campaignId ? db.campaigns.find((c) => c.id === reel.campaignId) : undefined;
    if (!campaign) {
      const campId = `camp-${crypto.randomUUID().slice(0, 8)}`;
      const slug = `${(reel.title || 'balaji-reel').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 22)}-${crypto
        .randomUUID()
        .slice(0, 4)}`;
      const createdCampaign: CampaignRecord = {
        id: campId,
        title: reel.title || 'Balaji Reel Campaign',
        objective: reel.campaignType || 'Reel Showcase',
        platform: 'instagram',
        targetPlatforms: ['instagram', 'facebook'],
        targetAudience: 'Nearby families and shoppers',
        language: reel.language,
        tone: 'Warm, dynamic, neighborhood friendly',
        deliveryArea: db.brandSettings.serviceableAreas.join(', '),
        style: reel.resolvedVisualStyle || reel.visualStyle || 'auto',
        format: 'reel',
        productIds: Array.from(new Set(reel.scenes.map((s) => s.productId).filter((x): x is string => Boolean(x)))),
        productPriceSnapshot: Object.fromEntries(
          reel.scenes.flatMap((s) => {
            const p = db.products.find((x) => x.id === s.productId);
            return p ? [[p.id, p.price]] : [];
          })
        ),
        verifiedOffer: '',
        generatedContent: {
          headline: reel.hookLine || reel.title || 'Balaji Provision Store',
          caption: reel.caption || reel.hookLine || reel.title || '',
          hashtags: Array.isArray(reel.hashtags) ? reel.hashtags : ['#BalajiProvisionStore'],
          callToAction: reel.endCardCta || 'Order Now',
          creativeDescription: reel.briefPrompt || reel.title || '',
          visualLayoutRecommendation: reel.resolvedVisualStyle || '9:16 Reel',
          imageGenerationPrompt: '',
          reelScript: reel.voiceoverScript,
          reelVoiceoverScript: reel.voiceoverScript,
          suggestedSchedule: '7:30 PM IST',
          alternatives: [],
        },
        reelId: reel.id,
        state: 'GENERATED',
        versionHash: '',
        timezone: db.brandSettings.timezone || 'Asia/Kolkata',
        trackingSlug: slug,
        isDemo: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        auditTrail: [],
      };
      reel.campaignId = campId;
      db.campaigns.unshift(createdCampaign);
      campaign = createdCampaign;
    }
    ensureTrackingLink(db, campaign);
    const reelCheck = verifyCampaignProducts(db, campaign);
    if (!reelCheck.ok) {
      reel.approvedForPublish = false;
      saveDatabase(db);
      res.status(409).json({ error: `Approval blocked: ${reelCheck.errors.join(' ')} Update the reel and render it again.` });
      return;
    }

    const currentHash = recomputeCampaignHash(db, campaign);
    campaign.state = campaign.scheduledAtUtc ? 'SCHEDULED' : 'APPROVED';
    campaign.approvedVersionHash = currentHash;
    campaign.approvedBy = req.studioSession!.name;
    campaign.approvedAt = new Date().toISOString();
    campaign.reviewerNotes = 'Approved Reel from studio.';
    campaign.updatedAt = new Date().toISOString();

    appendAuditLog(
      db,
      {
        actor: req.studioSession!.name,
        role: req.studioSession!.role,
        action: 'REEL_APPROVED',
        details: `Approved Reel "${reel.title}" (version ${currentHash}).`,
        versionHash: currentHash,
      },
      campaign
    );
    saveDatabase(db);
    res.json({ reel, campaign });
  }
);

app.post('/api/reels/:id/duplicate', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const src = db.reels.find((r) => r.id === req.params.id);
  if (!src) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }
  const copy = {
    ...JSON.parse(JSON.stringify(src)),
    id: `reel-${crypto.randomUUID().slice(0, 8)}`,
    campaignId: undefined,
    title: `${src.title} (Copy)`,
    approvedForPublish: false,
    approvedAt: undefined,
    approvedBy: undefined,
    renderStatus: 'DRAFT' as const,
    renderedVideoUrl: undefined,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.reels.unshift(copy);
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'REEL_DUPLICATED',
    details: `Duplicated Reel "${src.title}".`,
  });
  saveDatabase(db);
  res.json({ reel: copy });
});

app.post('/api/reels/:id/repurpose', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const body = (req.body || {}) as { target?: import('./server/types.ts').RepurposeTargetPreset };
  const target: import('./server/types.ts').RepurposeTargetPreset = body.target || 'instagram-story';
  try {
    const result = repurposeReelAsset(db, req.params.id, target, {
      name: req.studioSession!.name,
      role: req.studioSession!.role,
    });
    saveDatabase(db);
    res.json(result);
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode || 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Reel repurpose failed.' });
  }
});

app.post('/api/reels/:id/generate-voiceover', requireStudioAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const reel = db.reels.find((r) => r.id === req.params.id);
  if (!reel) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }
  const body = (req.body || {}) as { script?: string; voiceName?: 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir' };
  const script = (body.script ?? reel.voiceoverScript ?? '').trim();
  const voiceName = body.voiceName || reel.voiceName || 'Kore';

  const result = await generateReelVoiceoverWithGeminiTts(db, reel.id, script, {
    language: reel.language,
    voiceName,
  });
  if (!result.ok || !result.publicUrl) {
    res.status(400).json({ error: result.error || 'Voice-over generation failed.' });
    return;
  }

  reel.voiceoverScript = script;
  reel.voiceName = voiceName;
  reel.enableVoiceoverTts = true;
  reel.voiceoverAudioUrl = result.publicUrl;
  reel.voiceoverDurationSec = result.durationSec;
  reel.updatedAt = new Date().toISOString();

  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'REEL_VOICEOVER_GENERATED',
    details: `Generated real Gemini TTS voice-over WAV (${result.durationSec}s, voice: ${voiceName}) for "${reel.title}".`,
  });
  saveDatabase(db);
  res.json({ reel, durationSec: result.durationSec, usage: result.usage });
});

app.get('/api/reels/:id/voiceover', requireStudioAuth, (req, res) => {
  const wavPath = getReelVoiceoverPath(req.params.id);
  if (!wavPath) {
    res.status(404).json({ error: 'Voice-over audio file has not been generated for this Reel.' });
    return;
  }
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.sendFile(wavPath);
});

app.post('/api/reels/:id/scene-backdrop', requireStudioAuth, rateLimit(12, 60_000), async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const reel = db.reels.find((r) => r.id === req.params.id);
  if (!reel) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }
  const { sceneIndex, prompt, provider, confirmPaidImage, markDefectiveOnly } = (req.body || {}) as {
    sceneIndex?: number;
    prompt?: string;
    provider?: AiImageProviderId;
    confirmPaidImage?: boolean;
    markDefectiveOnly?: boolean;
  };
  const idx = Math.max(0, Math.min(reel.scenes.length - 1, Number(sceneIndex) || 0));
  const targetScene = reel.scenes[idx];

  // Allow flagging a single defective scene without spending any credits yet
  if (markDefectiveOnly) {
    reel.defectiveSceneIndices = Array.from(new Set([...(reel.defectiveSceneIndices || []), idx])).sort(
      (a, b) => a - b
    );
    const postGenReview = await auditGeneratedReel(db, reel);
    reel.updatedAt = new Date().toISOString();
    saveDatabase(db);
    res.json({ reel, postGenReview, sceneIndex: idx });
    return;
  }

  const generatedPair = prompt
    ? { positivePrompt: prompt, negativePrompt: undefined }
    : buildImagePromptForStyle({
        styleId: normalizeDesignStyleId(reel.resolvedVisualStyle || reel.visualStyle || 'vector-art'),
        brief: targetScene.title,
        imageSourceMode: 'ai-generated',
        products: [],
      });

  try {
    const bg = await generateAdImageUnified(db, {
      prompt: generatedPair.positivePrompt,
      negativePrompt: generatedPair.negativePrompt,
      aspectRatio: '9:16',
      sizeStr: '1080x1920',
      referenceImageUrls: targetScene.mediaUrl ? [targetScene.mediaUrl] : [],
      provider: provider || db.brandSettings.preferredImageProvider || 'auto',
      confirmPaidUsage: Boolean(confirmPaidImage),
      isRegeneration: true,
      campaignId: reel.campaignId,
    });
    // Replace ONLY the targeted defective scene, preserving all other scenes untouched
    targetScene.backdropImageUrl = bg.publicUrl || bg.dataUrl;
    reel.defectiveSceneIndices = (reel.defectiveSceneIndices || []).filter((x) => x !== idx);
    reel.updatedAt = new Date().toISOString();
    const postGenReview = await auditGeneratedReel(db, reel);
    appendAuditLog(db, {
      actor: req.studioSession!.name,
      role: req.studioSession!.role,
      action: 'REEL_SINGLE_SCENE_REGENERATED',
      details: `Regenerated ONLY Scene ${idx + 1} ("${targetScene.title}") via ${bg.modelUsed}; other ${Math.max(0, reel.scenes.length - 1)} scenes untouched.`,
    });
    saveDatabase(db);
    res.json({
      reel,
      postGenReview,
      regeneratedSceneIndex: idx,
      backdropImageUrl: targetScene.backdropImageUrl,
      modelUsed: bg.modelUsed,
      providerUsed: bg.providerUsed,
      cacheHit: bg.cacheHit,
      actualCostInr: bg.usage?.estimatedCostInr ?? 0,
      costDashboard: getCostDashboardMetrics(db),
    });
  } catch (err) {
    saveDatabase(db);
    const code = (err as { code?: string })?.code || 'API_ERROR';
    const status =
      code === 'CONSENT_REQUIRED' ||
      code === 'INSUFFICIENT_CREDITS' ||
      code === 'BUDGET_EXCEEDED' ||
      code === 'AD_COST_CAP_EXCEEDED' ||
      code === 'SCENE_COST_CAP_EXCEEDED'
        ? 402
        : code === 'MODEL_UNAVAILABLE'
          ? 404
          : code === 'RATE_LIMITED' || code === 'DAILY_LIMIT_REACHED'
            ? 429
            : code === 'PROVIDER_NOT_CONFIGURED'
              ? 503
              : 500;
    res.status(status).json({
      code,
      error: err instanceof Error ? err.message : 'Backdrop generation failed.',
    });
  }
});

app.post('/api/reels/:id/render-async', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const reel = db.reels.find((r) => r.id === req.params.id);
  if (!reel) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }

  reel.renderStatus = 'RENDERING';
  reel.renderProgress = 8;
  reel.renderStage = 'assets';
  reel.renderStageMessage = 'Starting FFmpeg 30 FPS motion-graphics pipeline...';
  reel.renderError = undefined;
  reel.updatedAt = new Date().toISOString();
  saveDatabase(db);

  activeRenderJobs.set(reel.id, {
    reelId: reel.id,
    stage: 'assets',
    progress: 8,
    message: 'Starting FFmpeg 30 FPS motion-graphics pipeline...',
    renderStatus: 'RENDERING',
    updatedAt: new Date().toISOString(),
  });

  const actorName = req.studioSession!.name;
  const actorRole = req.studioSession!.role;

  // Run genuine non-blocking FFmpeg render job & publish real progress transitions
  void (async () => {
    const result = await renderReelToMp4(
      reel,
      db.brandSettings,
      undefined,
      db.supabaseConfig,
      db.products,
      (stage, progress, message) => {
        activeRenderJobs.set(reel.id, {
          reelId: reel.id,
          stage,
          progress,
          message,
          renderStatus: stage === 'failed' ? 'FAILED' : stage === 'completed' ? 'READY' : 'RENDERING',
          updatedAt: new Date().toISOString(),
        });
      }
    );

    const freshDb = loadDatabase();
    const freshReel = freshDb.reels.find((r) => r.id === reel.id);
    if (!freshReel) return;

    if (!result.ok) {
      freshReel.renderStatus = 'FAILED';
      freshReel.renderProgress = 0;
      freshReel.renderStage = 'failed';
      freshReel.renderStageMessage = result.error;
      freshReel.renderError = result.error;
      freshReel.updatedAt = new Date().toISOString();
      activeRenderJobs.set(reel.id, {
        reelId: reel.id,
        stage: 'failed',
        progress: 0,
        message: result.error || 'Render failed.',
        renderStatus: 'FAILED',
        renderError: result.error,
        updatedAt: new Date().toISOString(),
      });
      saveDatabase(freshDb);
      return;
    }

    freshReel.renderStatus = 'READY';
    freshReel.renderProgress = 100;
    freshReel.renderStage = 'completed';
    freshReel.renderStageMessage = 'MP4 video rendered and verified.';
    freshReel.renderedVideoUrl = result.publicUrl;
    freshReel.fileSizeBytes = result.fileSizeBytes;
    freshReel.durationActualSec = result.durationActualSec;
    freshReel.renderError = undefined;
    freshReel.updatedAt = new Date().toISOString();

    activeRenderJobs.set(reel.id, {
      reelId: reel.id,
      stage: 'completed',
      progress: 100,
      message: 'MP4 video rendered and verified.',
      renderStatus: 'READY',
      renderedVideoUrl: result.publicUrl,
      fileSizeBytes: result.fileSizeBytes,
      durationActualSec: result.durationActualSec,
      updatedAt: new Date().toISOString(),
    });

    appendAuditLog(freshDb, {
      actor: actorName,
      role: actorRole,
      action: 'REEL_MP4_RENDERED',
      details: `Rendered ${freshReel.resolution} @ ${freshReel.fps || 30} FPS H.264 MP4 (${Math.round((result.fileSizeBytes || 0) / 1024)} KB) for "${freshReel.title}".`,
    });
    saveDatabase(freshDb);
  })();

  res.json({ job: activeRenderJobs.get(reel.id), reel });
});

app.get('/api/reels/:id/render-status', requireStudioAuth, (req, res) => {
  const live = activeRenderJobs.get(req.params.id);
  const db = loadDatabase();
  const reel = db.reels.find((r) => r.id === req.params.id);
  if (!reel && !live) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }
  res.json({
    job: live || {
      reelId: reel!.id,
      stage: reel!.renderStage || (reel!.renderStatus === 'READY' ? 'completed' : 'idle'),
      progress: reel!.renderProgress ?? (reel!.renderStatus === 'READY' ? 100 : 0),
      message: reel!.renderStageMessage || reel!.renderStatus,
      renderStatus: reel!.renderStatus,
      renderedVideoUrl: reel!.renderedVideoUrl,
      fileSizeBytes: reel!.fileSizeBytes,
      durationActualSec: reel!.durationActualSec,
      renderError: reel!.renderError,
      updatedAt: reel!.updatedAt,
    },
    reel,
  });
});

app.post('/api/reels/:id/render', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const reel = db.reels.find((r) => r.id === req.params.id);
  if (!reel) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }
  reel.renderStatus = 'RENDERING';
  reel.renderProgress = 10;
  reel.renderStage = 'assets';
  saveDatabase(db);

  const result = await renderReelToMp4(
    reel,
    db.brandSettings,
    undefined,
    db.supabaseConfig,
    db.products,
    (stage, progress, message) => {
      activeRenderJobs.set(reel.id, {
        reelId: reel.id,
        stage,
        progress,
        message,
        renderStatus: stage === 'failed' ? 'FAILED' : stage === 'completed' ? 'READY' : 'RENDERING',
        updatedAt: new Date().toISOString(),
      });
    }
  );

  if (!result.ok) {
    reel.renderStatus = 'FAILED';
    reel.renderStage = 'failed';
    reel.renderError = result.error;
    saveDatabase(db);
    res.status(500).json({ error: result.error, reel });
    return;
  }

  reel.renderStatus = 'READY';
  reel.renderProgress = 100;
  reel.renderStage = 'completed';
  reel.renderStageMessage = 'MP4 video rendered and verified.';
  reel.renderedVideoUrl = result.publicUrl;
  reel.fileSizeBytes = result.fileSizeBytes;
  reel.durationActualSec = result.durationActualSec;
  reel.renderError = undefined;
  reel.updatedAt = new Date().toISOString();

  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'REEL_MP4_RENDERED',
    details: `Rendered ${reel.resolution} @ ${reel.fps || 30} FPS H.264 MP4 (${Math.round((result.fileSizeBytes || 0) / 1024)} KB) for "${reel.title}".`,
  });
  saveDatabase(db);
  res.json({ reel });
});

app.get('/api/reels/:id/video-status', requireStudioAuth, async (req, res) => {
  const db = loadDatabase();
  const reel = db.reels.find((r) => r.id === req.params.id);
  if (!reel) {
    res.status(404).json({ error: 'Reel project not found.' });
    return;
  }

  if (reel.videoProvider === 'openrouter' && reel.renderStatus === 'RENDERING' && reel.videoJobId) {
    const result = await pollOpenRouterVideoJob(db, reel);
    await auditGeneratedReel(db, reel);
    saveDatabase(db);
    res.json({
      reel,
      status: result.status,
      jobStatus: result.status,
      error: result.error,
      message: result.error,
      fileSizeBytes: result.fileSizeBytes,
      actualCostUsd: result.actualCostUsd,
      actualCostInr: result.actualCostInr,
    });
    return;
  }

  const resolvedStatus =
    reel.videoJobStatus ||
    (reel.renderStatus === 'READY' ? 'completed' : reel.renderStatus === 'FAILED' ? 'failed' : 'pending');
  res.json({
    reel,
    status: resolvedStatus,
    jobStatus: resolvedStatus,
    error: reel.videoJobError || reel.renderError,
    message: reel.videoJobError || reel.renderError,
    fileSizeBytes: reel.fileSizeBytes,
    actualCostUsd: reel.videoActualCostUsd,
    actualCostInr: reel.videoActualCostInr,
  });
});

// Drafts are private: a reel leaves the studio only when it is approved and uploaded, never through a guessed address.
/** One moment of the finished film as a small picture, so a list of films loads quickly on any phone. */
app.get('/api/reels/:id/thumb', requireStudioAuth, async (req, res) => {
  const film = getRenderedReelPath(req.params.id);
  if (!film) {
    res.status(404).json({ error: 'This film has not been made yet.' });
    return;
  }
  const picture = `${film}.thumb.jpg`;
  if (!fs.existsSync(picture) || fs.statSync(picture).mtimeMs < fs.statSync(film).mtimeMs) {
    await new Promise<void>((done) => execFile('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '2', '-i', film, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', picture], () => done()));
  }
  if (!fs.existsSync(picture)) {
    res.status(404).json({ error: 'No picture could be taken from this film.' });
    return;
  }
  res.setHeader('Cache-Control', 'private, no-cache');
  res.sendFile(picture);
});
app.get('/api/reels/:id/download', requireStudioAuth, async (req, res) => {
  let filePath = getRenderedReelPath(req.params.id);
  if (!filePath) {
    const db = loadDatabase();
    const reel = db.reels.find((r) => r.id === req.params.id);
    if (!reel || !extractSessionFromRequest(req)) {
      res.status(404).json({ error: 'Reel project not found.' });
      return;
    }
    // Never substitute an FFmpeg image slideshow for OpenRouter generative AI video!
    if (reel.videoProvider === 'openrouter') {
      res.status(409).json({
        error:
          reel.renderStatus === 'RENDERING'
            ? 'OpenRouter generative video is still processing. Please wait for completion.'
            : reel.videoJobError || reel.renderError || 'OpenRouter generated MP4 file is not available on disk.',
      });
      return;
    }
    const rendered = await renderReelToMp4(reel, db.brandSettings, undefined, db.supabaseConfig, db.products);
    if (!rendered.ok || !rendered.filePath) {
      res.status(500).json({ error: rendered.error || 'Could not render MP4 video.' });
      return;
    }
    reel.renderStatus = 'READY';
    reel.renderProgress = 100;
    reel.renderStage = 'completed';
    reel.renderedVideoUrl = rendered.publicUrl;
    reel.fileSizeBytes = rendered.fileSizeBytes;
    reel.durationActualSec = rendered.durationActualSec;
    reel.renderError = undefined;
    reel.updatedAt = new Date().toISOString();
    saveDatabase(db);
    filePath = rendered.filePath;
  }

  const inline = req.query.preview === '1';
  const safeName = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
  res.setHeader(
    'Content-Disposition',
    inline ? 'inline' : `attachment; filename="balaji-reel-${safeName}.mp4"`
  );
  res.sendFile(filePath);
});

// 11. Official Publishing Center (Strict Approval + Product Verification + Idempotency)
app.post(
  '/api/publish',
  requireStudioAuth,
  requireRole(['owner', 'admin']),
  async (req: AuthenticatedRequest, res) => {
    const { campaignId, platforms } = (req.body || {}) as {
      campaignId?: string;
      platforms?: PlatformId[];
    };
    const db = loadDatabase();
    const campaign = db.campaigns.find((c) => c.id === campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    try {
      const jobs = await publishCampaign(db, campaign, platforms, { name: req.studioSession!.name, role: req.studioSession!.role });
      res.json({ jobs, campaign });
    } catch (err) {
      res.status(err instanceof PublishBlocked ? err.status : 500).json({ error: err instanceof Error ? err.message : 'Publishing failed.' });
    }
  }
);

// 12. Tracking Links, Public Redirect Click Recorder & CSV Analytics Export
app.get('/go/:slug', (req, res) => {
  const db = loadDatabase();
  const link = db.trackingLinks.find((l) => l.slug === req.params.slug);
  if (!link) {
    res.redirect(db.brandSettings.customerOrderingUrl || 'https://order.balajiprovision.in');
    return;
  }
  link.clicks += 1;
  db.trackingEvents.unshift({
    id: `evt-${crypto.randomUUID().slice(0, 8)}`,
    slug: link.slug,
    campaignId: link.campaignId,
    platform: link.platform,
    eventType: 'CLICK',
    landingPage: link.destinationUrl,
    userAgent: String(req.headers['user-agent'] || 'Unknown').slice(0, 120),
    timestamp: new Date().toISOString(),
  });
  saveDatabase(db);

  const dest = new URL(link.destinationUrl || 'https://order.balajiprovision.in');
  dest.searchParams.set('utm_source', link.utmSource);
  dest.searchParams.set('utm_medium', link.utmMedium);
  dest.searchParams.set('utm_campaign', link.utmCampaign);
  dest.searchParams.set('balaji_ref', link.slug);
  res.redirect(dest.toString());
});

app.post('/api/tracking/record-order', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const { slug, orderReference, orderAmountInr } = (req.body || {}) as {
    slug?: string;
    orderReference?: string;
    orderAmountInr?: number;
  };
  const db = loadDatabase();
  const link = db.trackingLinks.find((l) => l.slug === slug);
  if (!link || !orderReference || !orderAmountInr) {
    res.status(400).json({ error: 'Valid tracking slug, orderReference, and orderAmountInr are required.' });
    return;
  }
  link.verifiedOrders += 1;
  link.attributedRevenueInr += Number(orderAmountInr);
  db.trackingEvents.unshift({
    id: `evt-${crypto.randomUUID().slice(0, 8)}`,
    slug: link.slug,
    campaignId: link.campaignId,
    platform: link.platform,
    eventType: 'VERIFIED_ORDER',
    orderReference,
    orderAmountInr: Number(orderAmountInr),
    landingPage: link.destinationUrl,
    userAgent: 'Verified Order Webhook',
    timestamp: new Date().toISOString(),
  });
  saveDatabase(db);
  res.json({ ok: true, link });
});

app.get('/api/analytics/export.csv', requireStudioAuth, (_req, res) => {
  const db = loadDatabase();
  const rows = [
    ['Campaign ID', 'Slug', 'Platform', 'Clicks (Measured)', 'Verified Orders (Attributed)', 'Revenue INR (Attributed)', 'Destination URL'].join(','),
    ...db.trackingLinks.map((l) =>
      [l.campaignId, l.slug, l.platform, l.clicks, l.verifiedOrders, l.attributedRevenueInr, `"${l.destinationUrl}"`].join(',')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="balaji-marketing-attribution.csv"');
  res.send(rows.join('\n'));
});

// 13. n8n Automation Webhooks (Outbound & Authenticated Inbound)
app.post('/api/n8n/trigger', requireStudioAuth, async (req: AuthenticatedRequest, res) => {
  const { workflowKey, payload } = (req.body || {}) as {
    workflowKey?: N8nIntegrationState['workflows'][number]['key'];
    payload?: Record<string, unknown>;
  };
  if (!workflowKey) {
    res.status(400).json({ error: 'workflowKey is required.' });
    return;
  }
  const db = loadDatabase();
  const result = await triggerN8nWorkflow(db.n8nIntegration, workflowKey, payload || {});
  appendAuditLog(db, {
    actor: req.studioSession!.name,
    role: req.studioSession!.role,
    action: 'N8N_WORKFLOW_TRIGGERED',
    details: result.message,
  });
  saveDatabase(db);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/webhooks/n8n/:workflow', (req, res) => {
  const rawBody = JSON.stringify(req.body || {});
  const sig = req.headers['x-balaji-signature'] as string | undefined;
  if (!verifyN8nInboundSignature(rawBody, sig)) {
    res.status(401).json({ error: 'Invalid or missing X-Balaji-Signature HMAC header.' });
    return;
  }
  const db = loadDatabase();
  appendAuditLog(db, {
    actor: 'n8n Automation',
    role: 'system',
    action: `N8N_INBOUND_${String(req.params.workflow).toUpperCase()}`,
    details: `Received authenticated n8n webhook event (idempotency: ${req.headers['x-idempotency-key'] || 'none'}).`,
  });
  saveDatabase(db);
  res.json({ ok: true, receivedAt: new Date().toISOString() });
});

// 14. WhatsApp Opt-In Contacts
app.post('/api/whatsapp/contacts', requireStudioAuth, (req: AuthenticatedRequest, res) => {
  const phoneE164 = normalisePhone(String(req.body?.phoneMasked || '')) || undefined;
  const { name, phoneMasked, area, optedIn, consentSource } = (req.body || {}) as {
    name?: string;
    phoneMasked?: string;
    area?: string;
    optedIn?: boolean;
    consentSource?: string;
  };
  if (!name || !phoneMasked) {
    res.status(400).json({ error: 'Contact name and masked phone are required.' });
    return;
  }
  const db = loadDatabase();
  const contact = {
    id: `wa-${crypto.randomUUID().slice(0, 8)}`,
    name,
    phoneMasked: phoneE164 ? maskPhone(phoneE164) : phoneMasked,
    phoneE164,
    area: area || db.brandSettings.serviceableAreas[0] || 'Local',
    optedIn: Boolean(optedIn),
    consentSource: consentSource || 'In-Store / App Opt-In',
    consentedAt: new Date().toISOString(),
  };
  db.whatsappContacts.unshift(contact);
  saveDatabase(db);
  res.json({ contact: { ...contact, phoneE164: undefined } });
});

// 15. Serve Supabase SQL Migration Files (001 base & 002 universal upgrade)
app.get('/api/migration/sql', requireStudioAuth, (req, res) => {
  const ver = String(req.query.version || '001');
  const m1Path = path.resolve(process.cwd(), 'supabase/migrations/001_balaji_marketing_studio.sql');
  const m2Path = path.resolve(process.cwd(), 'supabase/migrations/002_universal_design_qwen_upgrade.sql');
  if (ver === '002') {
    if (!fs.existsSync(m2Path)) {
      res.status(404).json({ error: 'Migration 002 SQL file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(fs.readFileSync(m2Path, 'utf-8'));
    return;
  }
  if (!fs.existsSync(m1Path)) {
    res.status(404).json({ error: 'Migration SQL file not found.' });
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (ver === 'all' && fs.existsSync(m2Path)) {
    res.send(`${fs.readFileSync(m1Path, 'utf-8')}\n\n${fs.readFileSync(m2Path, 'utf-8')}`);
    return;
  }
  res.send(fs.readFileSync(m1Path, 'utf-8'));
});

// 16. Complete App Walkthrough Video (Manifest, Generator & Range-Streamable MP4)
app.get('/api/assets/walkthrough-manifest', (_req, res) => {
  const manifest = getWalkthroughManifest();
  res.json({
    ready: Boolean(manifest && fs.existsSync(WALKTHROUGH_MP4_PATH)),
    videoUrl: '/api/assets/walkthrough-guide.mp4',
    downloadUrl: '/api/assets/walkthrough-guide.mp4?download=1',
    manifest: manifest ?? undefined,
  });
});

app.post('/api/assets/walkthrough-generate', requireStudioAuth, async (req, res) => {
  try {
    const force = Boolean((req.body || {})?.force);
    const manifest = await generateCompleteWalkthroughVideo(force);
    res.json({
      ready: true,
      videoUrl: '/api/assets/walkthrough-guide.mp4',
      downloadUrl: '/api/assets/walkthrough-guide.mp4?download=1',
      manifest,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Walkthrough video generation failed.',
    });
  }
});

app.get('/api/assets/walkthrough-guide.mp4', (req, res) => {
  if (!fs.existsSync(WALKTHROUGH_MP4_PATH)) {
    res.status(404).json({ error: 'Walkthrough video has not been generated yet.' });
    return;
  }
  const stat = fs.statSync(WALKTHROUGH_MP4_PATH);
  const total = stat.size;
  const isDownload = req.query.download === '1';

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Content-Disposition',
    isDownload ? 'attachment; filename="balaji-studio-complete-guide.mp4"' : 'inline'
  );

  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = Math.max(0, parseInt(parts[0], 10) || 0);
    const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(chunkSize));
    fs.createReadStream(WALKTHROUGH_MP4_PATH, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(total));
  fs.createReadStream(WALKTHROUGH_MP4_PATH).pipe(res);
});

app.use('/api', kitRoutes);

// Start Server with Vite Middleware in Dev / Static Dist in Production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Business data and server code must never be served as static files.
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.studio-data/**', '**/server/**', '**/server.ts'] },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  recoverKits(loadDatabase());
  let ticking = false;
  setInterval(async () => {
    // A slow upload must not start a second round on top of itself.
    if (ticking) return;
    ticking = true;
    try {
      await publishDueKits();
      await publishDueCampaigns();
      await runWeeklyAutopilot();
    } catch (err) {
      console.error('Scheduler:', err);
    } finally {
      ticking = false;
    }
  }, 30_000);

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Balaji AI Marketing Studio running on http://localhost:${PORT}`);
    if (!isOwnerPasswordSet()) {
      console.log(`No owner password yet. Open the studio to create one (setup code from another device: ${setupCode}).`);
    }
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code !== 'EADDRINUSE') throw err;
    console.error(`Port ${PORT} is already used by another program. Set a different one in the .env file, for example PORT=3100.`);
    process.exit(1);
  });
}

startServer();
