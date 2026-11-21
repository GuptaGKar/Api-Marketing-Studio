import React, { useEffect, useState } from 'react';
import { Database, RefreshCw, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

export interface SupabaseFetchedImageItem {
  id: string;
  name: string;
  source: 'storage_bucket' | 'product_table';
  bucket?: string;
  path: string;
  url: string;
  proxyUrl: string;
  productId?: string;
  productName?: string;
}

interface SupabaseImageModalProps {
  open: boolean;
  defaultBucket: string;
  onClose: () => void;
  onSelectImage: (image: SupabaseFetchedImageItem) => void;
  onGoToIntegrations?: () => void;
  title?: string;
}

export function SupabaseImageModal({
  open,
  defaultBucket,
  onClose,
  onSelectImage,
  onGoToIntegrations,
  title = 'Fetch Product Images from Supabase',
}: SupabaseImageModalProps) {
  const [bucket, setBucket] = useState(defaultBucket || 'products');
  const [buckets, setBuckets] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  const [search, setSearch] = useState('');
  const [images, setImages] = useState<SupabaseFetchedImageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchImages = async (targetBucket = bucket) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (targetBucket) qs.set('bucket', targetBucket);
      if (folder) qs.set('folder', folder);
      if (search) qs.set('search', search);
      const res = await apiFetch<{
        buckets: string[];
        activeBucket: string;
        images: SupabaseFetchedImageItem[];
      }>(`/api/integrations/supabase/images?${qs.toString()}`);
      setBuckets(res.buckets || []);
      if (res.activeBucket) setBucket(res.activeBucket);
      setImages(res.images || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch images from Supabase.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      const target = defaultBucket || bucket;
      setBucket(target);
      fetchImages(target);
    }
  }, [open, defaultBucket]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-orange-500" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-white/10 dark:bg-white/5">
          <select
            value={bucket}
            onChange={(e) => {
              setBucket(e.target.value);
              fetchImages(e.target.value);
            }}
            aria-label="Supabase Storage Bucket"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs dark:border-white/15 dark:bg-[#101114]"
          >
            {(buckets.length > 0 ? buckets : [bucket]).map((b) => (
              <option key={b} value={b}>
                Bucket: {b}
              </option>
            ))}
          </select>

          <input
            placeholder="Subfolder (optional)"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="h-9 w-36 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#101114]"
          />

          <div className="relative flex-1 min-w-[160px]">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              placeholder="Filter filename or product..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>

          <button
            type="button"
            onClick={() => fetchImages(bucket)}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Fetch
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center dark:border-amber-500/30 dark:bg-amber-500/10">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">{error}</p>
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                Connect your Supabase Project URL, Anon/Service Key, and Product Image Bucket in Integrations to fetch live images.
              </p>
              {onGoToIntegrations && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToIntegrations();
                  }}
                  className="mt-4 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
                >
                  Configure Supabase in Integrations
                </button>
              )}
            </div>
          ) : loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-square animate-pulse rounded-lg bg-slate-100 dark:bg-white/10" />
              ))}
            </div>
          ) : images.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center dark:border-white/10">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No product images found in bucket &ldquo;{bucket}&rdquo; or table
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try another storage bucket above, verify your image column mapping in Integrations, or ensure your Supabase service role / storage policy allows listing objects.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    onSelectImage(img);
                    onClose();
                  }}
                  className="group overflow-hidden rounded-xl border border-slate-200 text-left transition-colors hover:border-orange-500 dark:border-white/10"
                >
                  <div className="aspect-square w-full overflow-hidden bg-slate-100 dark:bg-white/5">
                    <img
                      src={img.proxyUrl}
                      alt={img.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{img.name}</p>
                    <p className="truncate font-mono text-[10px] text-slate-500">
                      {img.source === 'storage_bucket' ? `bucket:${img.bucket}` : 'product table'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
