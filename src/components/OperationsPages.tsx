import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  ImagePlus,
  Play,
  Plus,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  AiImageProviderId,
  BrandSettings,
  CostDashboardMetrics,
  DashScopeRegion,
  ImageSourceMode,
  N8nIntegrationState,
  StudioStatePayload,
  SupabaseMappingConfig,
} from '../types/studio';
import { SupabaseImageModal, type SupabaseFetchedImageItem } from './SupabaseImageModal';

export function AutomationWorkflowsPage({
  state,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [webhookBaseUrl, setWebhookBaseUrl] = useState(state.n8nIntegration.webhookBaseUrl);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const saveN8n = async () => {
    try {
      await apiFetch('/api/integrations/n8n', {
        method: 'PUT',
        body: JSON.stringify({ webhookBaseUrl }),
      });
      await onRefreshState();
      onToast('Saved n8n webhook configuration.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    }
  };

  const triggerWorkflow = async (key: N8nIntegrationState['workflows'][number]['key']) => {
    setBusyKey(key);
    try {
      const res = await apiFetch<{ message: string }>('/api/n8n/trigger', {
        method: 'POST',
        body: JSON.stringify({ workflowKey: key, payload: { store: state.brandSettings.storeName } }),
      });
      await onRefreshState();
      onToast(res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Trigger failed.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]">
        <div className="min-w-[260px] flex-1 space-y-1">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            n8n Authenticated HTTPS Webhook Base URL
          </label>
          <input
            value={webhookBaseUrl}
            onChange={(e) => setWebhookBaseUrl(e.target.value)}
            placeholder="https://n8n.yourdomain.com/webhook"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
          />
        </div>
        <button
          type="button"
          onClick={saveN8n}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 text-xs font-semibold text-white hover:bg-orange-600"
        >
          <Save className="h-4 w-4" /> Save n8n Endpoint
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {state.n8nIntegration.workflows.map((wf) => (
          <div
            key={wf.key}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#15171C]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">{wf.name}</h3>
                <span className="font-mono text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                  {wf.lastStatus || 'IDLE'}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {wf.description}
              </p>
              {wf.lastMessage && (
                <p className="mt-2 rounded bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
                  {wf.lastMessage}
                </p>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-white/10">
              <span className="font-mono text-[11px] text-slate-400">
                POST /balaji/{wf.key.replace(/_/g, '-')}
              </span>
              <button
                type="button"
                onClick={() => triggerWorkflow(wf.key)}
                disabled={busyKey === wf.key}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
              >
                <Play className="h-3 w-3" />
                {busyKey === wf.key ? 'Dispatching...' : 'Test Trigger'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Webhook Contract Reference */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-white/10 dark:bg-[#15171C]">
        <h3 className="font-display mb-2 text-sm font-bold text-slate-900 dark:text-white">
          n8n Security & Idempotency Contract
        </h3>
        <ul className="list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">
          <li>
            Outbound triggers include <span className="font-mono">X-Idempotency-Key</span> and{' '}
            <span className="font-mono">X-Balaji-Signature: sha256=...</span> HMAC using <span className="font-mono">N8N_WEBHOOK_SECRET</span>.
          </li>
          <li>
            Inbound callbacks to <span className="font-mono">{window.location.origin}/api/webhooks/n8n/:workflow</span> validate the same HMAC signature before logging or updating state.
          </li>
          <li>
            Publishing jobs check persisted <span className="font-mono">idempotencyKey</span> and exact <span className="font-mono">approvedVersionHash</span> so n8n and the web app never double-publish.
          </li>
        </ul>
      </div>
    </div>
  );
}

export function IntegrationsPage({
  state,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [sb, setSb] = useState<SupabaseMappingConfig>(state.supabaseConfig);
  const [serviceRoleKey, setServiceRoleKey] = useState('');
  const [sqlText, setSqlText] = useState('');
  const [showSql, setShowSql] = useState(false);
  const [showImagesModal, setShowImagesModal] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setSb(state.supabaseConfig);
  }, [state.supabaseConfig]);

  const [waName, setWaName] = useState('');
  const [waPhone, setWaPhone] = useState('');
  const [waOptIn, setWaOptIn] = useState(true);

  useEffect(() => {
    const handleOAuthMsg = (event: MessageEvent) => {
      if (event.data?.type === 'META_OAUTH_SUCCESS') {
        onRefreshState();
        onToast('Connected Meta Graph API (Facebook Page & Instagram).');
      } else if (event.data?.type === 'META_OAUTH_ERROR') {
        onToast(event.data.error || 'Meta OAuth failed.', 'error');
      }
    };
    window.addEventListener('message', handleOAuthMsg);
    return () => window.removeEventListener('message', handleOAuthMsg);
  }, [onRefreshState, onToast]);

  const handleTestSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('sb');
    try {
      const res = await apiFetch<{ connected: boolean; productCount?: number; marketingTablesReady?: boolean; error?: string }>(
        '/api/integrations/supabase',
        {
          method: 'POST',
          body: JSON.stringify({ config: sb, serviceRoleKey: serviceRoleKey || undefined }),
        }
      );
      await onRefreshState();
      if (res.connected) {
        onToast(
          `Supabase connected (${res.productCount} products). Marketing tables: ${
            res.marketingTablesReady ? 'Ready' : 'Run SQL Migration'
          }.`
        );
      } else {
        onToast(res.error || 'Supabase connection failed.', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Test failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const [sqlVersion, setSqlVersion] = useState<'001' | '002' | 'all'>('002');

  const loadMigrationSql = async (targetVer: '001' | '002' | 'all' = sqlVersion) => {
    if (showSql && targetVer === sqlVersion && sqlText) {
      setShowSql(false);
      return;
    }
    try {
      const res = await fetch(`/api/migration/sql?version=${targetVer}`, { credentials: 'include' });
      const text = await res.text();
      setSqlVersion(targetVer);
      setSqlText(text);
      setShowSql(true);
    } catch {
      onToast('Could not load SQL migration.', 'error');
    }
  };

  const connectMetaOAuth = async () => {
    try {
      const res = await apiFetch<{ url: string }>('/api/meta/oauth/url');
      const popup = window.open(res.url, 'meta_oauth', 'width=640,height=740');
      if (!popup) {
        onToast('Popup blocked. Allow popups to authorize Meta.', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Meta App credentials not configured.', 'error');
    }
  };

  const disconnectMeta = async () => {
    await apiFetch('/api/meta/disconnect', { method: 'POST' });
    await onRefreshState();
    onToast('Disconnected Meta account.');
  };

  const addWaContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waName || !waPhone) return;
    await apiFetch('/api/whatsapp/contacts', {
      method: 'POST',
      body: JSON.stringify({ name: waName, phoneMasked: waPhone, optedIn: waOptIn }),
    });
    setWaName('');
    setWaPhone('');
    await onRefreshState();
    onToast('Saved WhatsApp consent record.');
  };

  return (
    <div className="mx-auto max-w-[1320px] space-y-6">
      {/* 1. Existing Supabase Mapping */}
      <form
        onSubmit={handleTestSupabase}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Database className="h-4 w-4 text-orange-500" />
              Existing Business Supabase Project Mapping
            </h2>
            <p className="text-xs text-slate-500">
              Non-destructive read mapping for your existing Balaji Provision Store tables. Service-role credentials stay server-side only.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-orange-600 dark:text-orange-400">
            {state.supabaseConfig.connectionStatus}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Supabase Project URL
            </label>
            <input
              value={sb.url}
              onChange={(e) => setSb({ ...sb, url: e.target.value })}
              placeholder="https://xxxx.supabase.co"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Publishable / Anon Key
            </label>
            <input
              type="password"
              value={sb.anonKey}
              onChange={(e) => setSb({ ...sb, anonKey: e.target.value })}
              placeholder="eyJhbGci..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Server Service Role Key (Optional)
            </label>
            <input
              type="password"
              value={serviceRoleKey}
              onChange={(e) => setServiceRoleKey(e.target.value)}
              placeholder="Stored server-side only"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(
            [
              ['productTable', 'Products Table'],
              ['nameColumn', 'Name Column'],
              ['priceColumn', 'Price Column'],
              ['stockColumn', 'Stock Column'],
              ['imageColumn', 'Image Column'],
              ['productImagesBucket', 'Images Bucket'],
              ['productImagesFolder', 'Images Folder (opt.)'],
              ['ordersTable', 'Orders Table'],
              ['deliveryZonesTable', 'Delivery Zones'],
            ] as Array<[keyof SupabaseMappingConfig, string]>
          ).map(([field, label]) => (
            <div key={field}>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">{label}</label>
              <input
                value={String(sb[field] || '')}
                onChange={(e) => setSb({ ...sb, [field]: e.target.value })}
                placeholder={field === 'productImagesFolder' ? 'e.g. grocery/' : undefined}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy === 'sb'}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 text-xs font-semibold text-white hover:bg-orange-600"
          >
            {busy === 'sb' ? 'Testing...' : 'Save & Test Supabase Connection'}
          </button>
          <button
            type="button"
            onClick={() => setShowImagesModal(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3.5 text-xs font-semibold text-orange-700 hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300"
          >
            <ImagePlus className="h-3.5 w-3.5" /> Fetch Product Images
          </button>
          <button
            type="button"
            onClick={() => loadMigrationSql(sqlVersion)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> {showSql ? 'Hide' : 'View'} Non-Destructive SQL Migration
          </button>
        </div>

        {showSql && sqlText && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-950 p-4 text-slate-100 dark:border-white/15">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => loadMigrationSql('001')}
                  className={`rounded px-2 py-1 font-mono text-[11px] ${
                    sqlVersion === '001' ? 'bg-[#F97316] text-white' : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  001_base.sql
                </button>
                <button
                  type="button"
                  onClick={() => loadMigrationSql('002')}
                  className={`rounded px-2 py-1 font-mono text-[11px] ${
                    sqlVersion === '002' ? 'bg-[#F97316] text-white' : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  002_universal_qwen.sql
                </button>
                <button
                  type="button"
                  onClick={() => loadMigrationSql('all')}
                  className={`rounded px-2 py-1 font-mono text-[11px] ${
                    sqlVersion === 'all' ? 'bg-[#F97316] text-white' : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  Combined (001 + 002)
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(sqlText);
                  onToast(`Copied SQL migration (${sqlVersion}).`);
                }}
                className="inline-flex items-center gap-1 text-xs text-white hover:underline"
              >
                <Copy className="h-3.5 w-3.5" /> Copy SQL
              </button>
            </div>
            <pre className="max-h-64 overflow-auto font-mono text-[11px] leading-relaxed">{sqlText}</pre>
          </div>
        )}
      </form>

      <SupabaseImageModal
        open={showImagesModal}
        defaultBucket={sb.productImagesBucket || 'products'}
        onClose={() => setShowImagesModal(false)}
        onSelectImage={(img: SupabaseFetchedImageItem) => {
          if (navigator.clipboard) {
            navigator.clipboard.writeText(img.url).catch(() => {});
          }
          onToast(`Fetched "${img.name}" from Supabase (${img.source === 'storage_bucket' ? img.bucket : 'product table'}).`);
        }}
      />

      {/* 2. Official Meta Graph API OAuth */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Official Meta Graph API (Facebook Page & Instagram Professional)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Uses official OAuth v21.0 flow. Personal Instagram accounts cannot publish via API; link an Instagram Business or Creator account to your Facebook Page.
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              OAuth Callback URI: {state.capabilities.metaRedirectUri}
            </p>
          </div>

          {state.metaIntegration.connected ? (
            <div className="flex items-center gap-3">
              <div className="text-right text-xs">
                <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Connected: {state.metaIntegration.pageName}
                </p>
                <p className="text-slate-500">
                  IG: {state.metaIntegration.instagramUsername ? `@${state.metaIntegration.instagramUsername}` : 'Not linked'}
                </p>
              </div>
              <button
                type="button"
                onClick={disconnectMeta}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={connectMetaOAuth}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F97316] px-4 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <ExternalLink className="h-4 w-4" /> Connect Meta Business Account
            </button>
          )}
        </div>
      </div>

      {/* 3. WhatsApp Business Opt-In & Compliance */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Shield className="h-4 w-4 text-orange-500" />
              WhatsApp Business Opt-In & Policy Guard
            </h2>
            <p className="text-xs text-slate-500">
              Paid WhatsApp messaging defaults to OFF. Unofficial Status automation and unsolicited bulk messaging are strictly disabled.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
            Paid Messaging: {state.brandSettings.enablePaidWhatsAppMessaging ? 'ENABLED' : 'OFF (Default)'}
          </span>
        </div>

        <form onSubmit={addWaContact} className="flex flex-wrap items-end gap-3 text-xs">
          <input
            value={waName}
            onChange={(e) => setWaName(e.target.value)}
            placeholder="Customer Name"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 dark:border-white/15 dark:bg-[#101114]"
          />
          <input
            value={waPhone}
            onChange={(e) => setWaPhone(e.target.value)}
            placeholder="+91 98*** **123"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 font-mono dark:border-white/15 dark:bg-[#101114]"
          />
          <label className="flex h-9 items-center gap-1.5">
            <input
              type="checkbox"
              checked={waOptIn}
              onChange={(e) => setWaOptIn(e.target.checked)}
              className="accent-[#F97316]"
            />
            Explicit Opt-In Consent
          </label>
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-900 px-3.5 font-semibold text-white dark:bg-white dark:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" /> Record Opt-In
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-xs dark:divide-white/10">
          {state.whatsappContacts.map((c) => (
            <div key={c.id} className="flex items-center justify-between py-2">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">{c.name}</span>
                <span className="ml-2 font-mono text-slate-500">{c.phoneMasked}</span>
                <span className="ml-2 text-slate-400">· {c.area} · {c.consentSource}</span>
              </div>
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  c.optedIn ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {c.optedIn ? 'Opted In' : 'Opted Out'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface OpenRouterCatalogEntry {
  id: string;
  name: string;
  description: string;
  isQwen: boolean;
  supportedAspectRatios: string[];
  supportedResolutions: string[];
  maxN: number;
  maxInputReferences: number;
  supportsSeed: boolean;
  costUsdPerImage: number | null;
}

export function BrandSettingsPage({
  state,
  onRefreshState,
  onToast,
}: {
  state: StudioStatePayload;
  onRefreshState: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [form, setForm] = useState<BrandSettings>(state.brandSettings);
  const [areasText, setAreasText] = useState(state.brandSettings.serviceableAreas.join(', '));
  const [saving, setSaving] = useState(false);

  // OpenRouter + Qwen verification & live catalog
  const [verifyingOr, setVerifyingOr] = useState(false);
  const [resettingOr, setResettingOr] = useState(false);
  const [orVerifyResult, setOrVerifyResult] = useState<{
    ok: boolean;
    configured: boolean;
    status: string;
    message: string;
    selectedModel?: string;
    modelAvailable?: boolean;
    supportedAspectRatios?: string[];
    supportedResolutions?: string[];
    maxInputReferences?: number;
    estimatedCostUsd?: number;
    estimatedCostInr?: number;
    accountCredits?: {
      checked: boolean;
      limitUsd: number | null;
      limitRemainingUsd: number | null;
      usageMonthlyUsd: number | null;
    };
  } | null>(null);
  const [orModels, setOrModels] = useState<OpenRouterCatalogEntry[]>([]);
  const [showConfirmTestImage, setShowConfirmTestImage] = useState(false);
  const [testingImage, setTestingImage] = useState(false);
  const [testImagePreview, setTestImagePreview] = useState<{
    url: string;
    modelUsed: string;
    costInr: number;
    costUsd: number;
  } | null>(null);

  // DashScope direct verification (optional secondary Qwen route)
  const [verifyingQwen, setVerifyingQwen] = useState(false);
  const [qwenVerifyResult, setQwenVerifyResult] = useState<{
    ok: boolean;
    status: string;
    message: string;
    endpoint?: string;
    model?: string;
  } | null>(null);

  const [costMetrics, setCostMetrics] = useState<CostDashboardMetrics | undefined>(state.costDashboard);
  const [aiModels, setAiModels] = useState<
    Array<{
      id: string;
      label: string;
      modality: string;
      tier: string;
      available: boolean;
      estimatedCostInr?: number;
      notes: string;
    }>
  >([]);

  useEffect(() => {
    setForm(state.brandSettings);
    setAreasText(state.brandSettings.serviceableAreas.join(', '));
    if (state.costDashboard) {
      setCostMetrics(state.costDashboard);
    }
  }, [state.brandSettings, state.costDashboard]);

  useEffect(() => {
    apiFetch<{
      models: Array<{
        id: string;
        label: string;
        modality: string;
        tier: string;
        available: boolean;
        estimatedCostInr?: number;
        notes: string;
      }>;
      costDashboard?: CostDashboardMetrics;
    }>('/api/ai/models')
      .then((res) => {
        setAiModels(res.models || []);
        if (res.costDashboard) setCostMetrics(res.costDashboard);
      })
      .catch(() => undefined);

    apiFetch<{ ok: boolean; models: OpenRouterCatalogEntry[] }>('/api/ai/openrouter/models')
      .then((res) => {
        if (res.ok && res.models?.length) setOrModels(res.models);
      })
      .catch(() => undefined);
  }, [
    state.brandSettings.enablePaidImageGen,
    state.brandSettings.enablePaidVideoGen,
    state.brandSettings.openRouterModel,
    state.brandSettings.qwenModel,
    state.brandSettings.dashscopeRegion,
  ]);

  const monthPrefix = new Date().toISOString().slice(0, 7);
  const monthSpend =
    costMetrics?.monthSpendInr ??
    state.aiUsage
      .filter((u) => u.timestamp.startsWith(monthPrefix))
      .reduce((s, u) => s + u.estimatedCostInr, 0);

  const selectedOrModelMeta = orModels.find(
    (m) => m.id === (form.openRouterModel || 'qwen/qwen-image-2.1-turbo')
  );
  const liveOrCostUsd =
    selectedOrModelMeta?.costUsdPerImage ?? Number(form.openRouterPricePerImageUsd || 0.0184);
  const liveInrRate = Number(form.usdToInrRate || 85);
  const liveOrCostInr = Number((liveOrCostUsd * liveInrRate).toFixed(2));

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setForm({ ...form, logoDataUrl: String(reader.result || '') });
    reader.readAsDataURL(file);
  };

  const handleVerifyOpenRouter = async () => {
    setVerifyingOr(true);
    try {
      await apiFetch('/api/settings/brand', {
        method: 'PUT',
        body: JSON.stringify({
          preferredImageProvider: form.preferredImageProvider,
          openRouterModel: form.openRouterModel || 'qwen/qwen-image-2.1-turbo',
          openRouterPricePerImageUsd: liveOrCostUsd,
        }),
      });
      const res = await apiFetch<typeof orVerifyResult & { costDashboard?: CostDashboardMetrics }>(
        '/api/ai/providers/openrouter/verify',
        { method: 'POST' }
      );
      setOrVerifyResult(res);
      if (res?.costDashboard) setCostMetrics(res.costDashboard);
      await onRefreshState();
      onToast(res?.message || 'Checked OpenRouter status.', res?.ok ? 'success' : 'error');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'OpenRouter verification failed.', 'error');
    } finally {
      setVerifyingOr(false);
    }
  };

  const handleResetOpenRouter = async () => {
    setResettingOr(true);
    try {
      await apiFetch('/api/ai/providers/openrouter/reset', { method: 'POST' });
      setOrVerifyResult(null);
      await onRefreshState();
      onToast('Cleared cached OpenRouter status. Add your new key to OPENROUTER_NEW_API_KEY or OPENROUTER_API_KEY in Variables.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed clearing OpenRouter cache.', 'error');
    } finally {
      setResettingOr(false);
    }
  };

  const handleGenerateTestImage = async () => {
    setShowConfirmTestImage(false);
    setTestingImage(true);
    try {
      const res = await apiFetch<{
        publicUrl?: string;
        dataUrl: string;
        modelUsed: string;
        usage?: { estimatedCostUsd: number; estimatedCostInr: number };
        costDashboard?: CostDashboardMetrics;
      }>('/api/ai/generate-image', {
        method: 'POST',
        body: JSON.stringify({
          provider: 'openrouter',
          model: form.openRouterModel || 'qwen/qwen-image-2.1-turbo',
          prompt:
            'Warm bright minimalist Indian grocery display with clean cream pedestal and fresh botanical leaves, studio lighting, zero text',
          aspectRatio: '1:1',
          sizeStr: '1080x1080',
          confirmPaidUsage: true,
          skipCache: true,
        }),
      });
      setTestImagePreview({
        url: res.publicUrl || res.dataUrl,
        modelUsed: res.modelUsed,
        costUsd: res.usage?.estimatedCostUsd ?? liveOrCostUsd,
        costInr: res.usage?.estimatedCostInr ?? liveOrCostInr,
      });
      if (res.costDashboard) setCostMetrics(res.costDashboard);
      await onRefreshState();
      onToast(`Generated test image via ${res.modelUsed} and saved to storage.`);
    } catch (err) {
      await onRefreshState();
      onToast(err instanceof Error ? err.message : 'Test image generation failed.', 'error');
    } finally {
      setTestingImage(false);
    }
  };

  const handleVerifyQwen = async () => {
    setVerifyingQwen(true);
    try {
      await apiFetch('/api/settings/brand', {
        method: 'PUT',
        body: JSON.stringify({
          preferredImageProvider: form.preferredImageProvider,
          qwenModel: form.qwenModel,
          dashscopeRegion: form.dashscopeRegion,
          dashscopeCustomBaseUrl: form.dashscopeCustomBaseUrl,
        }),
      });
      const res = await apiFetch<{
        ok: boolean;
        status: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR';
        message: string;
        endpoint: string;
        model: string;
      }>('/api/ai/providers/qwen/verify', { method: 'POST' });
      setQwenVerifyResult(res);
      await onRefreshState();
      onToast(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Qwen connection check failed.', 'error');
    } finally {
      setVerifyingQwen(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/settings/brand', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          openRouterPricePerImageUsd: liveOrCostUsd,
          serviceableAreas: areasText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      await onRefreshState();
      onToast('Saved brand, OpenRouter Qwen, and cost control settings.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const orStats = state.providerStats?.openrouter;
  const qwenStats = state.providerStats?.qwen;
  const geminiStats = state.providerStats?.gemini;
  const orKeyStatus = state.capabilities.openRouterKeyStatus;
  const remainingBudgetInr = Math.max(0, (form.monthlyBudgetInr || 1500) - monthSpend);
  const budgetPct = form.monthlyBudgetInr > 0 ? Math.min(100, Math.round((monthSpend / form.monthlyBudgetInr) * 100)) : 0;

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-[1160px] space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Brand Identity */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Store Identity &amp; Ordering Channels
          </h2>
          <div className="flex items-center gap-4">
            {form.logoDataUrl ? (
              <img src={form.logoDataUrl} alt="Logo" className="h-14 w-14 rounded-xl object-cover" />
            ) : (
              <div
                className="flex h-14 w-14 items-center justify-center rounded-xl text-xl font-bold text-white"
                style={{ backgroundColor: form.primaryColor }}
              >
                {form.logoText.slice(0, 1) || 'B'}
              </div>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5" /> Upload Store Logo
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Store Name</label>
              <input
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">WhatsApp Number</label>
              <input
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Business Description
            </label>
            <textarea
              rows={2}
              value={form.businessDescription}
              onChange={(e) => setForm({ ...form, businessDescription: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Customer PWA Ordering URL
            </label>
            <input
              value={form.customerOrderingUrl}
              onChange={(e) => setForm({ ...form, customerOrderingUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Serviceable Areas (comma separated)
            </label>
            <input
              value={areasText}
              onChange={(e) => setAreasText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
            />
          </div>
        </div>

        {/* OpenRouter + Qwen Image Provider & Cost Control Dashboard */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                OpenRouter Qwen Image &amp; Cost Control Dashboard
              </h2>
              <p className="text-[11px] text-slate-500">
                Low-cost artwork generation via OpenRouter (<span className="font-mono">qwen/qwen-image-2.1-turbo</span>) · Gemini retains creative copy &amp; backup image routing.
              </p>
            </div>
            {(() => {
              const effectiveStatus = orVerifyResult?.status || orStats?.lastStatus;
              if (orKeyStatus === 'NON_OPENROUTER_KEY') {
                return (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    OLD KEY FORMAT · REPLACE
                  </span>
                );
              }
              if (!state.capabilities.openRouterConfigured) {
                return (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    NOT CONNECTED
                  </span>
                );
              }
              if (effectiveStatus === 'ERROR') {
                return (
                  <span className="rounded-md bg-red-50 px-2 py-0.5 font-mono text-[11px] font-bold text-red-700 dark:bg-red-500/15 dark:text-red-300">
                    AUTH ERROR
                  </span>
                );
              }
              if (effectiveStatus === 'VERIFIED') {
                return (
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    OPENROUTER VERIFIED
                  </span>
                );
              }
              return (
                <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  KEY PRESENT · TEST NEEDED
                </span>
              );
            })()}
          </div>

          {orKeyStatus === 'NON_OPENROUTER_KEY' && (
            <div className="rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <span className="font-bold">Old OpenCode key detected &amp; ignored:</span> Paste your new OpenRouter key (<span className="font-mono font-semibold">sk-or-v1-...</span>) into <span className="font-mono font-semibold">OPENROUTER_NEW_API_KEY</span> (or overwrite <span className="font-mono">OPENROUTER_API_KEY</span>) in AI Studio&apos;s <span className="font-semibold">Variables / Secrets</span> panel, then click <span className="font-semibold">Test Connection</span>.
            </div>
          )}

          {/* OpenRouter Qwen Section */}
          <div className="space-y-3 rounded-lg border border-orange-200/70 bg-orange-50/40 p-4 dark:border-orange-500/20 dark:bg-orange-500/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                OpenRouter Unified Image API (https://openrouter.ai/api/v1)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleVerifyOpenRouter}
                  disabled={verifyingOr}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-orange-700 hover:bg-orange-50 disabled:opacity-50 dark:border-orange-500/30 dark:bg-[#101114] dark:text-orange-300"
                >
                  <RefreshCw className={`h-3 w-3 ${verifyingOr ? 'animate-spin' : ''}`} />
                  {verifyingOr ? 'Checking...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={handleResetOpenRouter}
                  disabled={resettingOr}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-[#101114] dark:text-slate-300"
                >
                  {resettingOr ? 'Resetting...' : 'Reset Status'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowConfirmTestImage(true)}
                  disabled={testingImage}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {testingImage ? 'Generating...' : 'Generate Test Image'}
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Preferred AI Image Provider
                </label>
                <select
                  value={form.preferredImageProvider || 'auto'}
                  onChange={(e) => setForm({ ...form, preferredImageProvider: e.target.value as AiImageProviderId })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
                >
                  <option value="auto">Auto (OpenRouter Qwen First, Gemini Backup)</option>
                  <option value="openrouter">OpenRouter — Qwen Image Turbo (Primary)</option>
                  <option value="qwen">Alibaba Cloud DashScope Direct</option>
                  <option value="gemini">Google Gemini Image (Backup)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  OpenRouter Image Model
                </label>
                <select
                  value={form.openRouterModel || 'qwen/qwen-image-2.1-turbo'}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const found = orModels.find((m) => m.id === nextId);
                    setForm({
                      ...form,
                      openRouterModel: nextId,
                      openRouterPricePerImageUsd: found?.costUsdPerImage ?? form.openRouterPricePerImageUsd ?? 0.0184,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-white/15 dark:bg-[#101114]"
                >
                  {orModels.length > 0 ? (
                    orModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}
                        {m.costUsdPerImage !== null ? ` ($${m.costUsdPerImage.toFixed(4)}/img)` : ''}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="qwen/qwen-image-2.1-turbo">qwen/qwen-image-2.1-turbo ($0.0184/img · Default)</option>
                      <option value="qwen/qwen-image-3">qwen/qwen-image-3 ($0.0300/img)</option>
                      <option value="qwen/qwen-image-2.1-pro">qwen/qwen-image-2.1-pro ($0.0460/img)</option>
                      <option value="qwen/qwen-image-3-pro">qwen/qwen-image-3-pro ($0.0400/img)</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            {/* Live Supported Capabilities & Pricing */}
            <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <p className="text-[10px] text-slate-400">Est. Cost / Image</p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  ${liveOrCostUsd.toFixed(4)} (₹{liveOrCostInr.toFixed(2)})
                </p>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <p className="text-[10px] text-slate-400">Resolutions</p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {(selectedOrModelMeta?.supportedResolutions || orVerifyResult?.supportedResolutions || ['1K', '2K']).join(', ')}
                </p>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <p className="text-[10px] text-slate-400">Image Inputs (Hybrid)</p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  Up to {selectedOrModelMeta?.maxInputReferences ?? orVerifyResult?.maxInputReferences ?? 10} refs
                </p>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <p className="text-[10px] text-slate-400">Account Credit / Cap</p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {orVerifyResult?.accountCredits?.limitRemainingUsd !== null &&
                  orVerifyResult?.accountCredits?.limitRemainingUsd !== undefined
                    ? `$${Number(orVerifyResult.accountCredits.limitRemainingUsd).toFixed(4)}`
                    : costMetrics?.openRouterBalanceUsd !== null && costMetrics?.openRouterBalanceUsd !== undefined
                      ? `$${Number(costMetrics.openRouterBalanceUsd).toFixed(4)}`
                      : 'Check via Test'}
                </p>
              </div>
            </div>

            {selectedOrModelMeta && (
              <p className="truncate font-mono text-[10px] text-slate-500">
                Supported Ratios: {selectedOrModelMeta.supportedAspectRatios.join(', ')}
              </p>
            )}

            {orVerifyResult && (
              <div
                className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
                  orVerifyResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                }`}
              >
                <span className="font-mono font-bold">{orVerifyResult.status}:</span> {orVerifyResult.message}
              </div>
            )}

            {testImagePreview && (
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-white p-2.5 dark:border-emerald-500/20 dark:bg-[#101114]">
                <img src={testImagePreview.url} alt="Test Qwen visual" className="h-16 w-16 rounded-md object-cover" />
                <div className="min-w-0 text-[11px]">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Test Generation Succeeded ({testImagePreview.modelUsed})
                  </p>
                  <p className="font-mono text-slate-500">
                    Recorded Cost: ${testImagePreview.costUsd.toFixed(4)} (₹{testImagePreview.costInr.toFixed(2)})
                  </p>
                </div>
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-500" />
              API keys (<span className="font-mono">OPENROUTER_NEW_API_KEY</span>, <span className="font-mono">OPENROUTER_API_KEY</span>, <span className="font-mono">GEMINI_API_KEY</span>) stay strictly on server Variables / Secrets — never stored in browser or Supabase tables.
            </p>
          </div>

          {/* Monthly Cost Control Dashboard */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-100">Monthly Budget &amp; Usage Control</span>
              <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                ₹{monthSpend.toFixed(2)} / ₹{form.monthlyBudgetInr} ({budgetPct}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div
                className={`h-full transition-all ${
                  budgetPct >= 100 ? 'bg-red-500' : budgetPct >= (form.costWarningThresholdPct || 80) ? 'bg-amber-500' : 'bg-[#F97316]'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] sm:grid-cols-3">
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <span className="block text-[10px] text-slate-400">Images This Month</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-white">
                  {costMetrics?.imagesGeneratedThisMonth ?? 0} images
                </span>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <span className="block text-[10px] text-slate-400">Remaining Budget</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  ₹{remainingBudgetInr.toFixed(2)}
                </span>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-white/10 dark:bg-[#101114]">
                <span className="block text-[10px] text-slate-400">Failed / Regen</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {costMetrics?.failedRequestsThisMonth ?? 0} fail · ₹{(costMetrics?.regenerationSpendInr ?? 0).toFixed(2)} regen
                </span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px]">
              <div className="rounded border border-slate-200/80 bg-white px-2 py-1 dark:border-white/10 dark:bg-[#101114]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">OpenRouter: </span>
                <span className="font-mono text-slate-500">{orStats?.successCount ?? 0} ok / {orStats?.failureCount ?? 0} fail</span>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2 py-1 dark:border-white/10 dark:bg-[#101114]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">DashScope: </span>
                <span className="font-mono text-slate-500">{qwenStats?.successCount ?? 0} ok / {qwenStats?.failureCount ?? 0} fail</span>
              </div>
              <div className="rounded border border-slate-200/80 bg-white px-2 py-1 dark:border-white/10 dark:bg-[#101114]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Gemini: </span>
                <span className="font-mono text-slate-500">{geminiStats?.successCount ?? 0} ok / {geminiStats?.failureCount ?? 0} fail</span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Gemini Copy &amp; Creative Director Model
              </label>
              <select
                value={form.textModel}
                onChange={(e) => setForm({ ...form, textModel: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Flash Default)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Ultra-Light)</option>
                <option value="gemini-4-argon">gemini-4-argon (Pro Reasoning)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Gemini Backup Image Model
              </label>
              <select
                value={form.imageModel}
                onChange={(e) => setForm({ ...form, imageModel: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
              >
                <option value="gemini-3.1-flash-lite-image">Nano Banana 2 Lite (gemini-3.1-flash-lite-image)</option>
                <option value="gemini-3.1-flash-image">Nano Banana 2 (gemini-3.1-flash-image / 2.1)</option>
                <option value="gemini-3-pro-image">Nano Banana Pro (gemini-3-pro-image · Highest Quality)</option>
              </select>
            </div>
          </div>

          {/* Configurable Limits & Guardrails */}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Monthly Limit (₹)
              </label>
              <input
                type="number"
                min={50}
                value={form.monthlyBudgetInr}
                onChange={(e) => setForm({ ...form, monthlyBudgetInr: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Daily Image Cap
              </label>
              <input
                type="number"
                min={1}
                value={form.maxDailyJobs}
                onChange={(e) => setForm({ ...form, maxDailyJobs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Max Imgs / Req
              </label>
              <input
                type="number"
                min={1}
                max={3}
                value={form.maxImagesPerGeneration ?? 1}
                onChange={(e) => setForm({ ...form, maxImagesPerGeneration: Math.max(1, Math.min(3, Number(e.target.value))) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                API Retry Cap
              </label>
              <input
                type="number"
                min={0}
                max={2}
                value={form.maxApiRetries ?? 1}
                onChange={(e) => setForm({ ...form, maxApiRetries: Math.max(0, Math.min(2, Number(e.target.value))) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Warn at (%)
              </label>
              <input
                type="number"
                min={20}
                max={99}
                value={form.costWarningThresholdPct ?? 80}
                onChange={(e) => setForm({ ...form, costWarningThresholdPct: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs tabular-nums dark:border-white/15 dark:bg-[#101114]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Default Image Source
              </label>
              <select
                value={form.defaultImageSourceMode || 'auto'}
                onChange={(e) => setForm({ ...form, defaultImageSourceMode: e.target.value as ImageSourceMode })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
              >
                <option value="auto">Auto Smart</option>
                <option value="hybrid">Hybrid (Product + Qwen BG)</option>
                <option value="product-catalog">Catalog SKUs Only</option>
                <option value="ai-generated">Pure AI Visual</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Direct DashScope Region
              </label>
              <select
                value={form.dashscopeRegion || 'intl'}
                onChange={(e) => setForm({ ...form, dashscopeRegion: e.target.value as DashScopeRegion })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/15 dark:bg-[#101114]"
              >
                <option value="intl">Singapore (Intl)</option>
                <option value="cn">Beijing (CN)</option>
                <option value="us">Virginia (US)</option>
                <option value="custom">Custom URL</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={handleVerifyQwen}
                disabled={verifyingQwen}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
              >
                <RefreshCw className={`h-3 w-3 ${verifyingQwen ? 'animate-spin' : ''}`} />
                {verifyingQwen ? 'Testing...' : 'Test DashScope Direct'}
              </button>
            </div>
          </div>

          {qwenVerifyResult && (
            <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
              <span className="font-mono font-bold">DashScope {qwenVerifyResult.status}:</span> {qwenVerifyResult.message}
            </div>
          )}

          {/* Paid Test Image Confirmation Modal */}
          {showConfirmTestImage && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
              <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/15 dark:bg-[#15171C]">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Confirm Paid OpenRouter Test Image
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      This sends 1 real request to <span className="font-mono font-semibold">{form.openRouterModel || 'qwen/qwen-image-2.1-turbo'}</span> via OpenRouter. Estimated cost:{' '}
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        ${liveOrCostUsd.toFixed(4)} (~₹{liveOrCostInr.toFixed(2)})
                      </span>.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmTestImage(false)}
                    className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateTestImage}
                    className="rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-white hover:bg-orange-600"
                  >
                    Approve &amp; Generate (₹{liveOrCostInr.toFixed(2)})
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2.5 pt-2 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.requireOwnerApproval}
                onChange={(e) => setForm({ ...form, requireOwnerApproval: e.target.checked })}
                className="accent-[#F97316]"
              />
              Require explicit owner approval before scheduling or publishing
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(form.enablePaidImageGen)}
                onChange={(e) => setForm({ ...form, enablePaidImageGen: e.target.checked })}
                className="accent-[#F97316]"
              />
              Allow paid AI image generation (Alibaba Qwen Image / Gemini — defaults OFF, uses ₹0 Design System first)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.enablePaidVideoGen}
                onChange={(e) => setForm({ ...form, enablePaidVideoGen: e.target.checked })}
                className="accent-[#F97316]"
              />
              Allow paid AI video generation (off by default, uses local FFmpeg MP4 first)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.enablePaidWhatsAppMessaging}
                onChange={(e) => setForm({ ...form, enablePaidWhatsAppMessaging: e.target.checked })}
                className="accent-[#F97316]"
              />
              Enable paid WhatsApp Business promotional templates (consented opt-ins only)
            </label>
          </div>

          {aiModels.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Project Model Availability Status
              </p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {aiModels.map((m) => (
                  <div
                    key={m.id}
                    title={m.notes}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-2.5 py-1.5 text-[11px] dark:border-white/5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">{m.label}</p>
                      <p className="truncate font-mono text-[10px] text-slate-400">
                        {m.modality} · {typeof m.estimatedCostInr === 'number' ? `~₹${m.estimatedCostInr.toFixed(2)}` : m.tier}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[10px] font-semibold ${
                        m.id.startsWith('openrouter/') && (orVerifyResult?.status === 'ERROR' || orStats?.lastStatus === 'ERROR')
                          ? 'text-red-600 dark:text-red-400'
                          : m.available
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {m.id.startsWith('openrouter/') && (orVerifyResult?.status === 'ERROR' || orStats?.lastStatus === 'ERROR')
                        ? 'Key Rejected'
                        : m.available
                          ? 'Ready'
                          : 'Key Not Set'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F97316] px-6 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Studio Settings'}
        </button>
      </div>
    </form>
  );
}
