import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ProductItem, SupabaseMappingConfig } from './types.ts';

let serverServiceRoleVault = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export function setSupabaseServiceRoleKey(key?: string): void {
  if (key && key.trim()) {
    serverServiceRoleVault = key.trim();
  }
}

export function getEffectiveSupabaseServiceRoleKey(override?: string): string {
  return override?.trim() || serverServiceRoleVault || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

export function buildSupabaseAdminClient(config: SupabaseMappingConfig, serviceRoleOverride?: string): SupabaseClient | null {
  const url = config.url || process.env.SUPABASE_URL;
  const key =
    getEffectiveSupabaseServiceRoleKey(serviceRoleOverride) ||
    config.anonKey ||
    process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function extractRawImageValue(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val.length > 0) {
    return extractRawImageValue(val[0]);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    return extractRawImageValue(obj.url || obj.publicUrl || obj.src || obj.path || obj.image_url || obj.image_path);
  }
  return '';
}

function extractRowImageField(row: Record<string, unknown>, configuredCol?: string): unknown {
  if (configuredCol && row[configuredCol] != null && String(row[configuredCol]).trim() !== '') {
    return row[configuredCol];
  }
  return (
    row.image_path ??
    row.image_url ??
    row.images ??
    row.image ??
    row.thumbnail_url ??
    row.photo_url ??
    row.picture
  );
}

export async function resolveProductImageUrl(
  client: SupabaseClient,
  config: SupabaseMappingConfig,
  rawFieldValue: unknown,
  useSignedUrls: boolean
): Promise<string> {
  const raw = extractRawImageValue(rawFieldValue);
  if (!raw) {
    return '/src/assets/images/product_basmati_rice_1794829352590.jpg';
  }
  if (raw.startsWith('/src/') || raw.startsWith('data:')) {
    return raw;
  }
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return `/api/integrations/supabase/image-proxy?url=${encodeURIComponent(raw)}`;
  }

  // Relative Supabase storage path: either "bucket/folder/file.jpg" or "folder/file.jpg"
  const cleaned = raw.replace(/^\/+/, '');
  const defaultBucket = config.productImagesBucket || 'products';
  let bucket = defaultBucket;
  let objectPath = cleaned;

  // If the path already starts with "<bucket>/", avoid duplicating bucket
  if (cleaned.startsWith(`${defaultBucket}/`)) {
    objectPath = cleaned.slice(defaultBucket.length + 1);
  }

  if (useSignedUrls) {
    const { data, error } = await client.storage.from(bucket).createSignedUrl(objectPath, 3600);
    if (!error && data?.signedUrl) {
      return `/api/integrations/supabase/image-proxy?url=${encodeURIComponent(data.signedUrl)}`;
    }
  }

  const { data } = client.storage.from(bucket).getPublicUrl(objectPath);
  if (data?.publicUrl) {
    return `/api/integrations/supabase/image-proxy?url=${encodeURIComponent(data.publicUrl)}`;
  }
  return '/src/assets/images/product_basmati_rice_1794829352590.jpg';
}

export async function testSupabaseConnection(
  config: SupabaseMappingConfig,
  serviceRoleOverride?: string
): Promise<{
  connected: boolean;
  productCount?: number;
  marketingTablesReady?: boolean;
  buckets?: string[];
  error?: string;
}> {
  const client = buildSupabaseAdminClient(config, serviceRoleOverride);
  if (!client) {
    return { connected: false, error: 'Supabase URL and key are required.' };
  }

  try {
    const { count, error } = await client
      .from(config.productTable || 'products')
      .select(config.idColumn || 'id', { count: 'exact', head: true });

    if (error) {
      return {
        connected: false,
        error: `Connected to Supabase, but could not query "${config.productTable}": ${error.message}`,
      };
    }

    const { error: mktErr } = await client
      .from('marketing_campaigns')
      .select('id', { count: 'exact', head: true });

    const { data: bucketList } = await client.storage.listBuckets();

    return {
      connected: true,
      productCount: count ?? 0,
      marketingTablesReady: !mktErr,
      buckets: (bucketList || []).map((b) => b.name),
    };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Failed to connect to Supabase.',
    };
  }
}

export async function syncProductsFromSupabase(
  config: SupabaseMappingConfig,
  serviceRoleOverride?: string
): Promise<{ ok: boolean; products: ProductItem[]; error?: string }> {
  const client = buildSupabaseAdminClient(config, serviceRoleOverride);
  if (!client) {
    return { ok: false, products: [], error: 'Supabase connection is not configured.' };
  }

  const useSigned = Boolean(getEffectiveSupabaseServiceRoleKey(serviceRoleOverride));

  try {
    const { data, error } = await client
      .from(config.productTable || 'products')
      .select('*')
      .limit(500);

    if (error) {
      return { ok: false, products: [], error: error.message };
    }

    const mapped: ProductItem[] = await Promise.all(
      (data || []).map(async (row: Record<string, unknown>, idx: number) => {
        const stockNum = Number(row[config.stockColumn] ?? row.stock_qty ?? 0);
        const rawActive = row[config.activeColumn] ?? row.active ?? row.available;
        const activeVal = rawActive !== undefined ? Boolean(rawActive) : true;

        let price = 0;
        if (row[config.priceColumn] != null) {
          const rawP = Number(row[config.priceColumn]);
          price = config.priceColumn.toLowerCase().includes('paise') ? rawP / 100 : rawP;
        } else if (row.price_paise != null) {
          price = Number(row.price_paise) / 100;
        } else if (row.price != null) {
          price = Number(row.price);
        }

        let mrp = price;
        if (row[config.mrpColumn] != null) {
          const rawM = Number(row[config.mrpColumn]);
          mrp = config.mrpColumn.toLowerCase().includes('paise') ? rawM / 100 : rawM;
        } else if (row.mrp_paise != null) {
          mrp = Number(row.mrp_paise) / 100;
        } else if (row.mrp != null) {
          mrp = Number(row.mrp);
        }

        price = Math.round(price * 100) / 100;
        mrp = Math.round((mrp >= price ? mrp : price) * 100) / 100;

        const rawImage = extractRowImageField(row, config.imageColumn);
        const imageUrl = await resolveProductImageUrl(client, config, rawImage, useSigned);
        const unitLabel = String(
          row[config.unitColumn] ?? row.pack_size_label ?? row.unit_label ?? '1 Unit'
        );

        return {
          id: String(row[config.idColumn] ?? `sb-${idx}`),
          sku: String(row.sku ?? row[config.idColumn] ?? `SKU-${idx}`),
          name: String(row[config.nameColumn] ?? row.name ?? 'Unnamed Product'),
          nameHindi: String(row[config.nameHindiColumn] ?? row[config.nameColumn] ?? row.name ?? ''),
          category: String(row[config.categoryColumn] ?? row.category ?? 'Groceries'),
          price,
          mrp,
          unit: unitLabel,
          stockQty: stockNum,
          inStock: stockNum > 0,
          active: activeVal,
          offerEligible: mrp > price,
          offerText: mrp > price ? `Save ₹${Math.round(mrp - price)}` : '',
          imageUrl,
          syncedFromSupabase: true,
          updatedAt: new Date().toISOString(),
        };
      })
    );

    return { ok: true, products: mapped };
  } catch (err) {
    return {
      ok: false,
      products: [],
      error: err instanceof Error ? err.message : 'Failed to fetch Supabase products.',
    };
  }
}

export interface SupabaseFetchedImage {
  id: string;
  name: string;
  source: 'storage_bucket' | 'product_table';
  bucket?: string;
  path: string;
  url: string;
  proxyUrl: string;
  productId?: string;
  productName?: string;
  updatedAt?: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|avif|gif)$/i;

export async function fetchSupabaseProductImages(
  config: SupabaseMappingConfig,
  options?: { bucket?: string; folder?: string; search?: string; serviceRoleOverride?: string }
): Promise<{
  ok: boolean;
  buckets: string[];
  activeBucket: string;
  images: SupabaseFetchedImage[];
  error?: string;
}> {
  const client = buildSupabaseAdminClient(config, options?.serviceRoleOverride);
  if (!client) {
    return {
      ok: false,
      buckets: [],
      activeBucket: config.productImagesBucket || 'products',
      images: [],
      error: 'Supabase is not connected. Configure your Supabase Project URL and key in Integrations first.',
    };
  }

  const useSigned = Boolean(getEffectiveSupabaseServiceRoleKey(options?.serviceRoleOverride));
  const activeBucket = (options?.bucket || config.productImagesBucket || 'products').trim();
  const folder = (options?.folder ?? config.productImagesFolder ?? '').replace(/^\/+|\/+$/g, '');
  const search = (options?.search || '').toLowerCase().trim();

  try {
    const { data: bucketList } = await client.storage.listBuckets();
    const buckets = (bucketList || []).map((b) => b.name);
    if (activeBucket && !buckets.includes(activeBucket)) {
      buckets.unshift(activeBucket);
    }

    const collected: SupabaseFetchedImage[] = [];

    // 1. Fetch files from the selected Supabase Storage bucket (plus 1st-level subfolders)
    const { data: rootFiles, error: listErr } = await client.storage
      .from(activeBucket)
      .list(folder, { limit: 100, sortBy: { column: 'updated_at', order: 'desc' } });

    if (!listErr && rootFiles) {
      const folderItems = rootFiles.filter((f) => !f.id && f.name && !f.name.startsWith('.'));
      const fileItems = rootFiles.filter((f) => f.id && IMAGE_EXT_RE.test(f.name));

      const addStorageEntry = async (prefix: string, fileName: string, updatedAt?: string) => {
        const objectPath = prefix ? `${prefix}/${fileName}` : fileName;
        let resolvedUrl = '';
        if (useSigned) {
          const { data: signed } = await client.storage.from(activeBucket).createSignedUrl(objectPath, 3600);
          resolvedUrl = signed?.signedUrl || '';
        }
        if (!resolvedUrl) {
          const { data: pub } = client.storage.from(activeBucket).getPublicUrl(objectPath);
          resolvedUrl = pub.publicUrl;
        }
        if (resolvedUrl) {
          collected.push({
            id: `sb-obj-${activeBucket}-${objectPath}`,
            name: fileName,
            source: 'storage_bucket',
            bucket: activeBucket,
            path: objectPath,
            url: resolvedUrl,
            proxyUrl: `/api/integrations/supabase/image-proxy?url=${encodeURIComponent(resolvedUrl)}`,
            updatedAt,
          });
        }
      };

      for (const f of fileItems) {
        await addStorageEntry(folder, f.name, f.updated_at || undefined);
      }

      // Inspect up to 5 subfolders for product imagery
      for (const sub of folderItems.slice(0, 5)) {
        const subPath = folder ? `${folder}/${sub.name}` : sub.name;
        const { data: subFiles } = await client.storage.from(activeBucket).list(subPath, { limit: 40 });
        for (const sf of (subFiles || []).filter((x) => x.id && IMAGE_EXT_RE.test(x.name))) {
          await addStorageEntry(subPath, sf.name, sf.updated_at || undefined);
        }
      }
    }

    // 2. Also fetch distinct product images referenced in the mapped product table
    const { data: tableRows } = await client
      .from(config.productTable || 'products')
      .select('*')
      .limit(250);

    const seenUrls = new Set(collected.map((i) => i.url));
    for (const row of (tableRows || []) as Array<Record<string, unknown>>) {
      const raw = extractRowImageField(row, config.imageColumn);
      const rawStr = extractRawImageValue(raw);
      if (!rawStr) continue;
      const proxyOrLocal = await resolveProductImageUrl(client, config, rawStr, useSigned);
      const originalUrl = proxyOrLocal.startsWith('/api/integrations/supabase/image-proxy?url=')
        ? decodeURIComponent(proxyOrLocal.split('url=')[1])
        : proxyOrLocal;
      if (seenUrls.has(originalUrl)) continue;
      seenUrls.add(originalUrl);

      collected.push({
        id: `sb-row-${row[config.idColumn] ?? collected.length}`,
        name: String(row[config.nameColumn] || 'Product Image'),
        source: 'product_table',
        path: rawStr,
        url: originalUrl,
        proxyUrl: proxyOrLocal,
        productId: String(row[config.idColumn] || ''),
        productName: String(row[config.nameColumn] || ''),
      });
    }

    const filtered = search
      ? collected.filter(
          (img) =>
            img.name.toLowerCase().includes(search) ||
            img.path.toLowerCase().includes(search) ||
            (img.productName || '').toLowerCase().includes(search)
        )
      : collected;

    return {
      ok: true,
      buckets,
      activeBucket,
      images: filtered,
    };
  } catch (err) {
    return {
      ok: false,
      buckets: [],
      activeBucket,
      images: [],
      error: err instanceof Error ? err.message : 'Failed to fetch images from Supabase.',
    };
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  const m172 = host.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }
  if (/^(fc|fd|fe80)/i.test(host)) {
    return true;
  }
  return false;
}

export async function proxySupabaseImage(
  targetUrl: string,
  config: SupabaseMappingConfig
): Promise<{ ok: boolean; buffer?: Buffer; contentType?: string; error?: string }> {
  try {
    const supabaseBase = (config.url || process.env.SUPABASE_URL || '').trim();
    const parsedTarget = new URL(targetUrl);
    const parsedBase = supabaseBase ? new URL(supabaseBase) : null;

    if (isPrivateOrLocalHostname(parsedTarget.hostname)) {
      return { ok: false, error: 'Private or loopback image hosts are not permitted.' };
    }

    const isSameSupabaseHost = Boolean(parsedBase && parsedTarget.hostname === parsedBase.hostname);
    const isSupabaseCloudHost =
      parsedTarget.hostname.endsWith('.supabase.co') || parsedTarget.hostname.endsWith('.supabase.in');

    if (parsedTarget.protocol !== 'https:' && !isSameSupabaseHost) {
      return { ok: false, error: 'Only HTTPS image URLs or configured Supabase project URLs are permitted.' };
    }
    if (!isSameSupabaseHost && !isSupabaseCloudHost && parsedTarget.protocol !== 'https:') {
      return { ok: false, error: 'Untrusted image host.' };
    }

    const res = await fetch(parsedTarget.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; BalajiMarketingStudio/1.0)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      return { ok: false, error: `Upstream returned HTTP ${res.status}` };
    }
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return { ok: false, error: 'Upstream asset is not an image.' };
    }
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength > 15 * 1024 * 1024) {
      return { ok: false, error: 'Image exceeds 15MB size limit.' };
    }
    return { ok: true, buffer: Buffer.from(arrayBuffer), contentType };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to proxy Supabase image.' };
  }
}

export async function uploadAssetToSupabaseStorage(
  config: SupabaseMappingConfig,
  bucket: 'marketing-drafts' | 'marketing-published',
  fileName: string,
  base64DataUrl: string,
  serviceRoleOverride?: string
): Promise<{ ok: boolean; publicUrl?: string; storagePath?: string; error?: string }> {
  const client = buildSupabaseAdminClient(config, serviceRoleOverride);
  if (!client) {
    return { ok: false, error: 'Supabase not configured.' };
  }

  try {
    const match = base64DataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return { ok: false, error: 'Invalid base64 image payload.' };
    }
    const contentType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    const storagePath = `creatives/${Date.now()}-${fileName}`;

    const { error } = await client.storage.from(bucket).upload(storagePath, buffer, {
      contentType,
      upsert: true,
    });
    if (error) {
      return { ok: false, error: error.message };
    }

    if (bucket === 'marketing-published') {
      const { data } = client.storage.from(bucket).getPublicUrl(storagePath);
      return { ok: true, storagePath, publicUrl: data.publicUrl };
    }

    return { ok: true, storagePath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Supabase Storage upload failed.',
    };
  }
}

function deterministicPosterUuid(posterId: string): string {
  const hex = crypto.createHash('sha256').update(`balaji-creative:${posterId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function saveCreativeToSupabase(
  config: SupabaseMappingConfig,
  poster: import('./types.ts').PosterDesign,
  serviceRoleOverride?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = buildSupabaseAdminClient(config, serviceRoleOverride);
  if (!client) return { ok: false, error: 'Supabase not configured.' };

  try {
    const cleanPayload = { ...poster, renderedPngDataUrl: undefined };
    const rowId = deterministicPosterUuid(poster.id);
    const baseRow = {
      id: rowId,
      title: poster.title,
      creative_type: 'POSTER',
      template_id: poster.templateId,
      dimensions: poster.size,
      design_payload: cleanPayload,
      draft_storage_path: poster.supabaseStoragePath || null,
      published_public_url: poster.supabasePublicUrl || null,
      version_hash: poster.versionHash || 'draft',
      is_published_asset: Boolean(poster.isPublishedAsset),
    };

    const fullRow = {
      ...baseRow,
      art_style: poster.artDirection || null,
      style_fusion: poster.styleFusion || null,
      format_type: poster.formatType || 'poster',
      image_source_mode: poster.imageSourceMode || 'auto',
      ai_provider: poster.modelInfo?.aiProvider || 'local',
      model_id: poster.modelInfo?.imageModel || poster.modelInfo?.textModel || null,
      image_prompt: poster.modelInfo?.imagePrompt || null,
      image_url: poster.backgroundImageUrl && !poster.backgroundImageUrl.startsWith('data:') ? poster.backgroundImageUrl : null,
      final_poster_url: poster.supabasePublicUrl || null,
      headline: poster.headline,
      caption: poster.bodyText,
      estimated_cost_inr: poster.modelInfo?.estimatedCostInr || 0,
      generation_status: poster.modelInfo?.generationStatus || 'COMPLETED',
      approval_status: poster.approvalStatus || 'PENDING',
      publication_status: poster.publicationStatus || 'NOT_PUBLISHED',
    };

    const { error } = await client.from('marketing_creatives').upsert(fullRow, { onConflict: 'id' });
    if (error) {
      // Fallback safely to 001 base columns if migration 002 hasn't been executed on Supabase yet
      if (/column/i.test(error.message)) {
        const fallbackRes = await client.from('marketing_creatives').upsert(baseRow, { onConflict: 'id' });
        if (fallbackRes.error) {
          return { ok: false, error: fallbackRes.error.message };
        }
        return { ok: true };
      }
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save creative record to Supabase.' };
  }
}
