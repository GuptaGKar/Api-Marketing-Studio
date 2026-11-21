import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  ImagePlus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ProductItem, StudioStatePayload } from '../types/studio';
import { SupabaseImageModal, type SupabaseFetchedImageItem } from './SupabaseImageModal';

export function ProductCatalogPage({
  state,
  onBulkCreateCampaign,
  onRefreshState,
  onNavigateIntegrations,
  onToast,
}: {
  state: StudioStatePayload;
  onBulkCreateCampaign: (productIds: string[]) => void;
  onRefreshState: () => Promise<void>;
  onNavigateIntegrations?: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ProductItem[]>(state.products);
  const [total, setTotal] = useState(state.products.length);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [showImagesModal, setShowImagesModal] = useState(false);
  const [targetProductForImage, setTargetProductForImage] = useState<ProductItem | null>(null);

  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newUnit, setNewUnit] = useState('1 kg Pack');
  const [newStock, setNewStock] = useState('25');

  const fetchCatalog = async () => {
    try {
      const qs = new URLSearchParams({
        search,
        category,
        inStock: String(inStockOnly),
        page: String(page),
        limit: '12',
      });
      const res = await apiFetch<{ items: ProductItem[]; total: number; categories: string[] }>(
        `/api/products?${qs.toString()}`
      );
      setItems(res.items);
      setTotal(res.total);
      setCategories(res.categories);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    fetchCatalog();
  }, [search, category, inStockOnly, page, state.products.length]);

  const handleSupabaseSync = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{ count: number }>('/api/integrations/supabase/sync', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await onRefreshState();
      onToast(`Synced ${res.count} products from Supabase catalog.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Supabase sync unavailable.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleAttachSupabaseImage = async (img: SupabaseFetchedImageItem) => {
    const target =
      targetProductForImage ||
      (selectedIds.length > 0 ? items.find((p) => p.id === selectedIds[0]) : undefined) ||
      (img.productId ? items.find((p) => p.id === img.productId) : undefined);

    if (!target) {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(img.url).catch(() => {});
      }
      onToast(`Fetched "${img.name}" from Supabase. Use "Supabase Photo" on any product row to attach it.`);
      return;
    }

    try {
      await apiFetch(`/api/products/${target.id}/attach-image`, {
        method: 'POST',
        body: JSON.stringify({ imageUrl: img.proxyUrl }),
      });
      await onRefreshState();
      await fetchCatalog();
      onToast(`Updated "${target.name}" photo from Supabase.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to attach image.', 'error');
    } finally {
      setTargetProductForImage(null);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName || !newPrice) return;
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          price: Number(newPrice),
          mrp: Number(newPrice),
          unit: newUnit,
          stockQty: Number(newStock),
        }),
      });
      setNewName('');
      setNewPrice('');
      await onRefreshState();
      await fetchCatalog();
      onToast('Added product to catalog.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add product.', 'error');
    }
  };

  const toggleStock = async (prod: ProductItem) => {
    try {
      await apiFetch(`/api/products/${prod.id}`, {
        method: 'PUT',
        body: JSON.stringify({ stockQty: prod.inStock ? 0 : 25 }),
      });
      await onRefreshState();
      await fetchCatalog();
      onToast(
        prod.inStock
          ? `Marked "${prod.name}" out of stock (auto-blocked from promotions).`
          : `Restocked "${prod.name}".`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              placeholder="Search SKU, Hindi or English name..."
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              className="h-9 w-64 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>

          <select
            value={category}
            onChange={(e) => {
              setPage(1);
              setCategory(e.target.value);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#101114]"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => {
                setPage(1);
                setInStockOnly(e.target.checked);
              }}
              className="accent-[#F97316]"
            />
            In-stock only
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onBulkCreateCampaign(selectedIds)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Create Campaign ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTargetProductForImage(null);
              setShowImagesModal(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 text-xs font-semibold text-orange-700 hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300"
          >
            <Database className="h-3.5 w-3.5" />
            Fetch Images from Supabase
          </button>
          <button
            type="button"
            onClick={handleSupabaseSync}
            disabled={syncing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync Supabase Catalog
          </button>
        </div>
      </div>

      {/* Quick Add Local Product */}
      <form
        onSubmit={handleAddProduct}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-[#15171C]"
      >
        <div className="min-w-[180px] flex-1">
          <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Product Name</label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g., Desi Cow Ghee 500ml"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-white/15 dark:bg-[#101114]"
          />
        </div>
        <div className="w-28">
          <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Price (₹)</label>
          <input
            type="number"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            placeholder="340"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono dark:border-white/15 dark:bg-[#101114]"
          />
        </div>
        <div className="w-28">
          <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Unit</label>
          <input
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-white/15 dark:bg-[#101114]"
          />
        </div>
        <div className="w-24">
          <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Stock</label>
          <input
            type="number"
            value={newStock}
            onChange={(e) => setNewStock(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono dark:border-white/15 dark:bg-[#101114]"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-900 px-3.5 font-semibold text-white dark:bg-white dark:text-slate-900"
        >
          <Plus className="h-3.5 w-3.5" /> Add SKU
        </button>
      </form>

      {/* Catalog Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#15171C]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
            <tr>
              <th className="px-4 py-3 font-semibold">Select</th>
              <th className="px-4 py-3 font-semibold">Product</th>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">Selling Price / MRP</th>
              <th className="px-4 py-3 font-semibold">Stock Status</th>
              <th className="px-4 py-3 text-right font-semibold">Promotion Guard</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {items.map((p) => {
              const checked = selectedIds.includes(p.id);
              return (
                <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      disabled={!p.inStock}
                      checked={checked}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                      className="h-4 w-4 accent-[#F97316]"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-lg object-cover"
                      />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {p.nameHindi} · {p.sku}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.category}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">
                    <span className="font-bold text-slate-900 dark:text-white">₹{p.price}</span>
                    <span className="ml-1.5 text-slate-400 line-through">₹{p.mrp}</span>
                    <span className="ml-1 text-slate-500">/ {p.unit}</span>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums">
                    {p.inStock ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        In Stock ({p.stockQty})
                      </span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400">Out of Stock (0)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTargetProductForImage(p);
                          setShowImagesModal(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                      >
                        <ImagePlus className="h-3 w-3 text-orange-500" />
                        Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStock(p)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                      >
                        {p.inStock ? 'Mark Out of Stock' : 'Restock'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-white/10">
          <span>Showing {items.length} of {total} products</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-white/15"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page * 12 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-white/15"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <SupabaseImageModal
        open={showImagesModal}
        defaultBucket={state.supabaseConfig.productImagesBucket || 'products'}
        onClose={() => {
          setShowImagesModal(false);
          setTargetProductForImage(null);
        }}
        onSelectImage={handleAttachSupabaseImage}
        onGoToIntegrations={onNavigateIntegrations}
        title={
          targetProductForImage
            ? `Attach Supabase Image to "${targetProductForImage.name}"`
            : 'Fetch Product Images from Supabase'
        }
      />
    </div>
  );
}

export function MarketingAnalyticsPage({
  state,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const totalClicks = state.trackingLinks.reduce((s, l) => s + l.clicks, 0);
  const totalOrders = state.trackingLinks.reduce((s, l) => s + l.verifiedOrders, 0);
  const totalRevenue = state.trackingLinks.reduce((s, l) => s + l.attributedRevenueInr, 0);
  const totalAiCost = state.aiUsage.reduce((s, u) => s + u.estimatedCostInr, 0);
  const cac = totalOrders > 0 ? totalAiCost / totalOrders : null;

  const [orderSlug, setOrderSlug] = useState(state.trackingLinks[0]?.slug || '');
  const [orderRef, setOrderRef] = useState('ORD-BALAJI-1042');
  const [orderAmt, setOrderAmt] = useState('640');

  const recordOrderConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/tracking/record-order', {
        method: 'POST',
        body: JSON.stringify({
          slug: orderSlug,
          orderReference: orderRef,
          orderAmountInr: Number(orderAmt),
        }),
      });
      await onRefreshState();
      onToast('Recorded verified order attribution.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record order.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Campaign Attribution & Performance Rigor
          </h2>
          <p className="text-xs text-slate-500">
            Every metric explicitly distinguishes Measured, Attributed, Estimated, and Unavailable external data.
          </p>
        </div>
        <a
          href="/api/analytics/export.csv"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 text-xs font-semibold text-white hover:bg-orange-600"
        >
          <Download className="h-3.5 w-3.5" /> Download CSV Report
        </a>
      </div>

      {/* Classified Metric Tiles */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          classification="Measured"
          label="Link Clicks (/go redirects)"
          value={String(totalClicks)}
          detail="Direct HTTP redirect telemetry"
        />
        <MetricTile
          classification="Attributed"
          label="Verified Orders & Revenue"
          value={`${totalOrders} · ₹${totalRevenue.toLocaleString('en-IN')}`}
          detail={state.demoMode ? 'Includes Demo Mode samples' : 'Matched balaji_ref checkout'}
        />
        <MetricTile
          classification="Estimated"
          label="AI Content Cost / Order"
          value={cac !== null ? `₹${cac.toFixed(2)}` : `₹${totalAiCost.toFixed(2)} spent`}
          detail="Based on Gemini token ledger"
        />
        <MetricTile
          classification={state.metaIntegration.connected ? 'Measured' : 'Unavailable'}
          label="Social Impressions & Reach"
          value={state.metaIntegration.connected ? 'Sync via n8n/Meta' : 'Not Connected'}
          detail="Requires Meta Graph API Insights"
        />
      </div>

      {/* Tracking Links Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#15171C]">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Campaign UTM Tracking Links ({state.trackingLinks.length})
          </h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
            <tr>
              <th className="px-4 py-3 font-semibold">Short Tracking Link</th>
              <th className="px-4 py-3 font-semibold">Platform / UTM</th>
              <th className="px-4 py-3 text-right font-semibold">Clicks</th>
              <th className="px-4 py-3 text-right font-semibold">Orders</th>
              <th className="px-4 py-3 text-right font-semibold">Revenue (₹)</th>
              <th className="px-4 py-3 text-right font-semibold">Test</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/10">
            {state.trackingLinks.map((l) => {
              const fullUrl = `${window.location.origin}/go/${l.slug}`;
              return (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono text-orange-600 dark:text-orange-400">
                    /go/{l.slug}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {l.platform} · utm_campaign={l.utmCampaign}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{l.clicks}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{l.verifiedOrders}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    ₹{l.attributedRevenueInr.toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(fullUrl);
                          onToast('Copied tracking URL.');
                        }}
                        className="rounded border border-slate-200 p-1 hover:bg-slate-50 dark:border-white/15"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <a
                        href={`/go/${l.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded border border-slate-200 p-1 hover:bg-slate-50 dark:border-white/15"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Record Verified Order Webhook Simulator / Endpoint Tester */}
      {state.trackingLinks.length > 0 && (
        <form
          onSubmit={recordOrderConversion}
          className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-white/10 dark:bg-[#15171C]"
        >
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
              Record Verified Checkout Order Attribution (PWA / Android Webhook)
            </label>
            <select
              value={orderSlug}
              onChange={(e) => setOrderSlug(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 dark:border-white/15 dark:bg-[#101114]"
            >
              {state.trackingLinks.map((l) => (
                <option key={l.id} value={l.slug}>
                  /go/{l.slug}
                </option>
              ))}
            </select>
          </div>
          <div className="w-40">
            <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Order Ref</label>
            <input
              value={orderRef}
              onChange={(e) => setOrderRef(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono dark:border-white/15 dark:bg-[#101114]"
            />
          </div>
          <div className="w-28">
            <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Amount (₹)</label>
            <input
              type="number"
              value={orderAmt}
              onChange={(e) => setOrderAmt(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono dark:border-white/15 dark:bg-[#101114]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-4 font-semibold text-white dark:bg-white dark:text-slate-900"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Record Order
          </button>
        </form>
      )}
    </div>
  );
}

function MetricTile({
  classification,
  label,
  value,
  detail,
}: {
  classification: 'Measured' | 'Attributed' | 'Estimated' | 'Unavailable';
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
      <div className="flex items-center justify-between text-[11px] font-semibold">
        <span className="text-slate-500">{label}</span>
        <span className="font-mono text-orange-600 dark:text-orange-400">{classification}</span>
      </div>
      <p className="font-display mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}
