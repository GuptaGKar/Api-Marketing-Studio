import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { uploadAssetToSupabaseStorage } from './supabaseConnector.ts';
import type { AiUsageRecord, BrandSettings, DashScopeRegion, StudioDatabase } from './types.ts';

const ASSETS_DIR = path.resolve(process.cwd(), '.studio-data/assets');

export const DEFAULT_QWEN_IMAGE_MODEL = 'qwen-image-2.1-turbo';

export const AVAILABLE_QWEN_MODELS = [
  { id: 'qwen-image-2.1-turbo', label: 'Qwen Image 2.1 Turbo (Default · Fast & Low-Cost)' },
  { id: 'qwen-image-plus', label: 'Qwen Image Plus (High Detail Editorial)' },
  { id: 'qwen-image', label: 'Qwen Image Standard' },
  { id: 'wan2.2-t2i-turbo', label: 'Wan 2.2 T2I Turbo (Alibaba Studio Alternative)' },
];

export function resolveDashScopeBaseUrl(settings: BrandSettings): { ok: boolean; baseUrl: string; error?: string } {
  const envBase = (process.env.DASHSCOPE_BASE_URL || '').trim();
  const region: DashScopeRegion = (process.env.DASHSCOPE_REGION as DashScopeRegion) || settings.dashscopeRegion || 'intl';

  let candidate = envBase;
  if (!candidate) {
    if (region === 'custom' && settings.dashscopeCustomBaseUrl?.trim()) {
      candidate = settings.dashscopeCustomBaseUrl.trim();
    } else if (region === 'cn') {
      candidate = 'https://dashscope.aliyuncs.com';
    } else if (region === 'us') {
      candidate = 'https://dashscope-us.aliyuncs.com';
    } else {
      candidate = 'https://dashscope-intl.aliyuncs.com';
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return { ok: false, baseUrl: '', error: 'DashScope custom endpoint must use HTTPS.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local')
    ) {
      return { ok: false, baseUrl: '', error: 'Private or loopback hosts are not allowed for DashScope endpoint.' };
    }
    return { ok: true, baseUrl: `${parsed.origin}` };
  } catch {
    return { ok: false, baseUrl: '', error: 'Invalid DashScope endpoint URL configured.' };
  }
}

export function isQwenApiKeyConfigured(): boolean {
  const key = (process.env.DASHSCOPE_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_DASHSCOPE_API_KEY');
}

function getQwenApiKey(): string {
  const key = (process.env.DASHSCOPE_API_KEY || '').trim();
  if (!key || key === 'MY_DASHSCOPE_API_KEY') {
    const err = new Error(
      'DASHSCOPE_API_KEY is not configured in server environment secrets. Add DASHSCOPE_API_KEY on the server to use Alibaba Cloud Qwen Image.'
    ) as Error & { code?: string };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  return key;
}

function mapAspectOrSizeToDashScopeSize(aspectOrSize?: string): string {
  switch (aspectOrSize) {
    case '3:4':
    case '1080x1350':
      return '960*1280';
    case '9:16':
    case '1080x1920':
      return '720*1280';
    case '16:9':
    case '1200x628':
    case '1920x1080':
      return '1280*720';
    case '1:1':
    case '1080x1080':
    default:
      return '1024*1024';
  }
}

export function getGeneratedAssetFilePath(fileName: string): string | null {
  const safeName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName) return null;
  const full = path.join(ASSETS_DIR, safeName);
  return fs.existsSync(full) ? full : null;
}

function ensureAssetsDir(): void {
  if (!fs.existsSync(ASSETS_DIR)) {
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
  }
}

function bumpQwenStats(
  db: StudioDatabase,
  success: boolean,
  costInr: number,
  status: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR',
  message: string
): void {
  db.providerStats = db.providerStats || {};
  const current = db.providerStats.qwen || {
    successCount: 0,
    failureCount: 0,
    totalEstimatedCostInr: 0,
  };
  db.providerStats.qwen = {
    successCount: current.successCount + (success ? 1 : 0),
    failureCount: current.failureCount + (success ? 0 : 1),
    totalEstimatedCostInr: Number((current.totalEstimatedCostInr + costInr).toFixed(4)),
    lastVerifiedAt: new Date().toISOString(),
    lastStatus: status,
    lastMessage: message,
  };
}

export async function verifyQwenConnection(db: StudioDatabase): Promise<{
  ok: boolean;
  configured: boolean;
  status: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR';
  region: string;
  endpoint: string;
  defaultModel: string;
  message: string;
}> {
  const endpointRes = resolveDashScopeBaseUrl(db.brandSettings);
  const model = db.brandSettings.qwenModel || DEFAULT_QWEN_IMAGE_MODEL;
  const region = process.env.DASHSCOPE_REGION || db.brandSettings.dashscopeRegion || 'intl';

  if (!isQwenApiKeyConfigured()) {
    const msg = 'DASHSCOPE_API_KEY is not present in server environment variables.';
    db.providerStats = db.providerStats || {};
    db.providerStats.qwen = {
      ...(db.providerStats.qwen || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 }),
      lastVerifiedAt: new Date().toISOString(),
      lastStatus: 'UNCONFIGURED',
      lastMessage: msg,
    };
    return {
      ok: false,
      configured: false,
      status: 'UNCONFIGURED',
      region,
      endpoint: endpointRes.baseUrl || 'https://dashscope-intl.aliyuncs.com',
      defaultModel: model,
      message: msg,
    };
  }

  if (!endpointRes.ok) {
    return {
      ok: false,
      configured: true,
      status: 'ERROR',
      region,
      endpoint: '',
      defaultModel: model,
      message: endpointRes.error || 'Invalid DashScope endpoint.',
    };
  }

  const apiKey = getQwenApiKey();
  // Lightweight authenticated probe against DashScope task status endpoint (non-billable)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(`${endpointRes.baseUrl}/api/v1/tasks/00000000-0000-0000-0000-000000000000`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 401 || res.status === 403) {
      const errMsg = `Alibaba Cloud authentication rejected (HTTP ${res.status}). Check DASHSCOPE_API_KEY & region (${region}).`;
      db.providerStats = db.providerStats || {};
      db.providerStats.qwen = {
        ...(db.providerStats.qwen || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 }),
        lastVerifiedAt: new Date().toISOString(),
        lastStatus: 'ERROR',
        lastMessage: errMsg,
      };
      return {
        ok: false,
        configured: true,
        status: 'ERROR',
        region,
        endpoint: endpointRes.baseUrl,
        defaultModel: model,
        message: errMsg,
      };
    }

    // Any 200 or 400/404 from /tasks/{dummy} means bearer token passed DashScope API gateway authentication
    const okMsg = `Authenticated against ${endpointRes.baseUrl} (${region}) · Model ${model} ready.`;
    db.providerStats = db.providerStats || {};
    db.providerStats.qwen = {
      ...(db.providerStats.qwen || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 }),
      lastVerifiedAt: new Date().toISOString(),
      lastStatus: 'VERIFIED',
      lastMessage: okMsg,
    };
    return {
      ok: true,
      configured: true,
      status: 'VERIFIED',
      region,
      endpoint: endpointRes.baseUrl,
      defaultModel: model,
      message: okMsg,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error connecting to Alibaba Cloud Model Studio.';
    return {
      ok: false,
      configured: true,
      status: 'ERROR',
      region,
      endpoint: endpointRes.baseUrl,
      defaultModel: model,
      message: msg,
    };
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 25000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadAndPersistImage(
  db: StudioDatabase,
  remoteUrlOrBase64: string,
  cacheKey: string
): Promise<{
  publicUrl: string;
  dataUrl: string;
  localPath: string;
  supabasePublicUrl?: string;
}> {
  ensureAssetsDir();

  let buffer: Buffer;
  let mimeType = 'image/png';
  let ext = 'png';

  if (remoteUrlOrBase64.startsWith('data:image/')) {
    const m = remoteUrlOrBase64.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) throw new Error('Invalid base64 image payload returned by Qwen.');
    mimeType = m[1];
    ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    buffer = Buffer.from(m[2], 'base64');
  } else {
    const imgRes = await fetchWithTimeout(remoteUrlOrBase64, { method: 'GET' }, 30000);
    if (!imgRes.ok) {
      throw new Error(`Failed to download completed Qwen image (HTTP ${imgRes.status}).`);
    }
    const headerMime = imgRes.headers.get('content-type') || 'image/png';
    if (!headerMime.startsWith('image/')) {
      throw new Error('Alibaba Qwen asset download did not return valid image content.');
    }
    mimeType = headerMime.split(';')[0].trim();
    ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    const arr = await imgRes.arrayBuffer();
    buffer = Buffer.from(arr);
  }

  if (buffer.byteLength < 1024) {
    throw new Error('Downloaded Qwen image was unexpectedly small or empty.');
  }

  const fileName = `qwen-${cacheKey}.${ext}`;
  const localPath = path.join(ASSETS_DIR, fileName);
  fs.writeFileSync(localPath, buffer);

  const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
  let supabasePublicUrl: string | undefined;

  if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
    const uploaded = await uploadAssetToSupabaseStorage(
      db.supabaseConfig,
      'marketing-drafts',
      fileName,
      dataUrl
    );
    if (uploaded.ok) {
      supabasePublicUrl = uploaded.publicUrl || uploaded.storagePath;
    }
  }

  return {
    publicUrl: `/api/assets/generated/${fileName}`,
    dataUrl,
    localPath,
    supabasePublicUrl,
  };
}

export async function generateQwenImage(
  db: StudioDatabase,
  params: {
    prompt: string;
    negativePrompt?: string;
    aspectOrSize?: string;
    modelOverride?: string;
    confirmPaidUsage?: boolean;
    skipCache?: boolean;
    campaignId?: string;
  }
): Promise<{
  dataUrl: string;
  publicUrl: string;
  supabasePublicUrl?: string;
  modelUsed: string;
  provider: 'qwen';
  cacheHit: boolean;
  usage?: AiUsageRecord;
}> {
  const model = (params.modelOverride || db.brandSettings.qwenModel || DEFAULT_QWEN_IMAGE_MODEL).trim();
  const dashSize = mapAspectOrSizeToDashScopeSize(params.aspectOrSize);
  const priceUsd = Number(db.brandSettings.qwenPricePerImageUsd) || 0.025;
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const estCostInr = Number((priceUsd * inrRate).toFixed(4));

  const cacheKey = crypto
    .createHash('sha256')
    .update(`qwen|${model}|${dashSize}|${params.prompt.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 16);

  if (!params.skipCache) {
    const cached = (db.cachedBackgrounds || []).find((c) => c.key === cacheKey);
    if (cached) {
      return {
        dataUrl: cached.dataUrl,
        publicUrl: cached.localPath ? `/api/assets/generated/${path.basename(cached.localPath)}` : cached.dataUrl,
        supabasePublicUrl: cached.supabasePublicUrl,
        modelUsed: cached.model,
        provider: 'qwen',
        cacheHit: true,
      };
    }
  }

  // Strict Free-Tier First & Paid Confirmation Enforcement
  if (!db.brandSettings.enablePaidImageGen && !params.confirmPaidUsage) {
    const err = new Error(
      `Alibaba Cloud Qwen Image (${model}) costs est. ₹${estCostInr.toFixed(2)}/image ($${priceUsd.toFixed(3)}). Enable Paid AI Image Generation in Brand Settings or confirm paid generation.`
    ) as Error & { code?: string };
    err.code = 'CONSENT_REQUIRED';
    throw err;
  }

  // Validate API key & endpoint before generation
  const apiKey = getQwenApiKey();
  const endpointRes = resolveDashScopeBaseUrl(db.brandSettings);
  if (!endpointRes.ok) {
    throw new Error(endpointRes.error || 'Invalid DashScope endpoint.');
  }

  const safePrompt = `${params.prompt.trim()}. Pure studio artwork/backdrop composition with generous negative space. Strictly NO text, NO words, NO letters, NO price numbers, NO watermarks.`;
  const negPrompt =
    params.negativePrompt?.trim() ||
    'text, words, letters, watermark, signature, blurry, low resolution, deformed, distorted objects';

  try {
    let imageUrlOrB64 = '';

    // Attempt 1: DashScope async text2image/image-synthesis API
    const synthRes = await fetchWithTimeout(
      `${endpointRes.baseUrl}/api/v1/services/aigc/text2image/image-synthesis`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-DashScope-Async': 'enable',
        },
        body: JSON.stringify({
          model,
          input: {
            prompt: safePrompt,
            negative_prompt: negPrompt,
          },
          parameters: {
            size: dashSize,
            n: 1,
            prompt_extend: true,
            watermark: false,
          },
        }),
      },
      25000
    );

    if (synthRes.status === 401 || synthRes.status === 403) {
      throw new Error(`Alibaba Cloud DashScope authentication failed (HTTP ${synthRes.status}). Verify DASHSCOPE_API_KEY and region.`);
    }
    if (synthRes.status === 429) {
      throw new Error('Alibaba Cloud DashScope rate limit exceeded (HTTP 429). Retry shortly.');
    }

    const synthJson = (await synthRes.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
      output?: {
        task_id?: string;
        task_status?: string;
        results?: Array<{ url?: string; b64_image?: string }>;
        choices?: Array<{ message?: { content?: Array<{ image?: string }> } }>;
      };
    };

    // Fallback to multimodal-generation endpoint if account routes qwen-image* via multimodal API
    if (!synthRes.ok && /multimodal|not support|InvalidParameter|ModelNotSupported/i.test(`${synthJson.code} ${synthJson.message}`)) {
      const mmRes = await fetchWithTimeout(
        `${endpointRes.baseUrl}/api/v1/services/aigc/multimodal-generation/generation`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            input: {
              messages: [
                {
                  role: 'user',
                  content: [{ text: safePrompt }],
                },
              ],
            },
            parameters: {
              size: dashSize,
              negative_prompt: negPrompt,
              prompt_extend: true,
              watermark: false,
            },
          }),
        },
        35000
      );

      const mmJson = (await mmRes.json().catch(() => ({}))) as typeof synthJson;
      if (!mmRes.ok) {
        throw new Error(mmJson.message || `DashScope multimodal image error (HTTP ${mmRes.status}).`);
      }
      imageUrlOrB64 =
        mmJson.output?.choices?.[0]?.message?.content?.find((c) => c.image)?.image ||
        mmJson.output?.results?.[0]?.url ||
        '';
    } else if (!synthRes.ok) {
      throw new Error(synthJson.message || `DashScope image error (HTTP ${synthRes.status}).`);
    } else if (synthJson.output?.results?.[0]?.url) {
      imageUrlOrB64 = synthJson.output.results[0].url;
    } else if (synthJson.output?.results?.[0]?.b64_image) {
      imageUrlOrB64 = `data:image/png;base64,${synthJson.output.results[0].b64_image}`;
    } else if (synthJson.output?.task_id) {
      // Poll async DashScope task up to 45s
      const taskId = synthJson.output.task_id;
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1800));
        const pollRes = await fetchWithTimeout(
          `${endpointRes.baseUrl}/api/v1/tasks/${taskId}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${apiKey}` },
          },
          15000
        );
        if (!pollRes.ok) continue;
        const pollJson = (await pollRes.json().catch(() => ({}))) as {
          output?: {
            task_status?: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';
            message?: string;
            results?: Array<{ url?: string; b64_image?: string }>;
          };
        };
        const st = pollJson.output?.task_status;
        if (st === 'SUCCEEDED') {
          const first = pollJson.output?.results?.[0];
          if (first?.url) imageUrlOrB64 = first.url;
          else if (first?.b64_image) imageUrlOrB64 = `data:image/png;base64,${first.b64_image}`;
          break;
        }
        if (st === 'FAILED' || st === 'CANCELED') {
          throw new Error(pollJson.output?.message || `Qwen async image task ${st}.`);
        }
      }
    }

    if (!imageUrlOrB64) {
      throw new Error('Alibaba Cloud Qwen Image task completed without returning an image URL.');
    }

    const persisted = await downloadAndPersistImage(db, imageUrlOrB64, cacheKey);

    db.cachedBackgrounds = db.cachedBackgrounds || [];
    db.cachedBackgrounds.unshift({
      key: cacheKey,
      prompt: params.prompt.slice(0, 220),
      aspectRatio: dashSize,
      model,
      provider: 'qwen',
      dataUrl: persisted.dataUrl,
      localPath: persisted.localPath,
      supabasePublicUrl: persisted.supabasePublicUrl,
      createdAt: new Date().toISOString(),
    });
    if (db.cachedBackgrounds.length > 36) {
      db.cachedBackgrounds = db.cachedBackgrounds.slice(0, 36);
    }

    const usage: AiUsageRecord = {
      id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      provider: 'qwen',
      model,
      operation: 'poster_image',
      status: 'SUCCESS',
      inputTokens: params.prompt.length,
      outputTokens: 0,
      estimatedCostUsd: Number(priceUsd.toFixed(6)),
      estimatedCostInr: estCostInr,
      campaignId: params.campaignId,
    };
    db.aiUsage.unshift(usage);
    bumpQwenStats(db, true, estCostInr, 'VERIFIED', `Generated ${dashSize} via ${model}.`);

    return {
      dataUrl: persisted.dataUrl,
      publicUrl: persisted.publicUrl,
      supabasePublicUrl: persisted.supabasePublicUrl,
      modelUsed: model,
      provider: 'qwen',
      cacheHit: false,
      usage,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Qwen image generation failed.';
    bumpQwenStats(db, false, 0, 'ERROR', msg);
    db.aiUsage.unshift({
      id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      provider: 'qwen',
      model,
      operation: 'poster_image',
      status: 'FAILED',
      inputTokens: params.prompt.length,
      outputTokens: 0,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      campaignId: params.campaignId,
    });
    throw err;
  }
}
