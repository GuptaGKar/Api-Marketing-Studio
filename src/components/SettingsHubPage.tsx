import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  Building2,
  CheckCircle2,
  CircleHelp,
  CreditCard,
  Film,
  FolderKanban,
  Layers,
  Package,
  Plug,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Workflow,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { BrandSettings, PrimaryNavSection, StudioSessionInfo, StudioStatePayload } from '../types/studio';
import { TopicList, useHelp } from './autopilot/Help';
import { Card } from './autopilot/ui';
import { MarketingAnalyticsPage, ProductCatalogPage } from './CatalogAnalyticsPages';
import { GeneratorPage } from './GeneratorPage';
import { ModelRegistryPanel } from './ModelRegistryPanel';
import { AutomationWorkflowsPage, BrandSettingsPage, IntegrationsPage } from './OperationsPages';
import { PosterStudioPage } from './PosterStudioPage';
import { ReelStudioPage } from './ReelStudioPage';
import { ApprovalCenterPage, CampaignManagerPage } from './WorkflowPages';

export type SettingsTabId = 'help' | 'business' | 'ai' | 'integrations' | 'budget' | 'advanced';

type AdvancedSubTool =
  | 'none'
  | 'ai-registry'
  | 'catalog'
  | 'analytics'
  | 'full-brand-models'
  | 'poster-studio'
  | 'reel-studio'
  | 'generator'
  | 'campaigns'
  | 'approvals'
  | 'automations';

interface SettingsHubPageProps {
  state: StudioStatePayload;
  session: StudioSessionInfo;
  initialTab?: SettingsTabId;
  onGoTo: (page: PrimaryNavSection) => void;
  onRefreshState: () => Promise<void>;
  onToggleDemoMode: () => Promise<void>;
  onGoToCreateWithProducts: (productIds: string[]) => void;
  onGoToPublish: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const TABS: Array<{
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'help', label: 'Setup help', icon: CircleHelp },
  { id: 'business', label: 'Business', icon: Building2 },
  { id: 'ai', label: 'AI Providers', icon: Bot },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'budget', label: 'Budget', icon: CreditCard },
  { id: 'advanced', label: 'Advanced', icon: SlidersHorizontal },
];

export function SettingsHubPage({
  state,
  session,
  initialTab = 'help',
  onGoTo,
  onRefreshState,
  onToggleDemoMode,
  onGoToCreateWithProducts,
  onGoToPublish,
  onToast,
}: SettingsHubPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const setupTopics = useHelp().filter((t) => t.problem);
  const [subTool, setSubTool] = useState<AdvancedSubTool>('none');
  const [activePosterId, setActivePosterId] = useState<string | null>(state.posters[0]?.id || null);

  // Business form state
  const [bizForm, setBizForm] = useState<BrandSettings>(state.brandSettings);
  const [areasText, setAreasText] = useState(state.brandSettings.serviceableAreas.join(', '));
  const [savingBiz, setSavingBiz] = useState(false);

  // Provider testing state
  const [testingProvider, setTestingProvider] = useState<'openrouter' | 'qwen' | null>(null);
  const [providerTestNote, setProviderTestNote] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setSubTool('none');
  }, [initialTab]);

  useEffect(() => {
    setBizForm(state.brandSettings);
    setAreasText(state.brandSettings.serviceableAreas.join(', '));
  }, [state.brandSettings]);

  const handleSaveBusinessAndBudget = async (patch: Partial<BrandSettings>) => {
    setSavingBiz(true);
    try {
      await apiFetch('/api/settings/brand', {
        method: 'PUT',
        body: JSON.stringify({
          ...bizForm,
          ...patch,
          serviceableAreas: areasText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      await onRefreshState();
      onToast('Settings saved.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSavingBiz(false);
    }
  };

  const handleTestProvider = async (provider: 'openrouter' | 'qwen') => {
    setTestingProvider(provider);
    setProviderTestNote(null);
    try {
      if (provider === 'openrouter') {
        const [verifyRes, compatRes] = await Promise.all([
          apiFetch<{ message: string; ok: boolean }>('/api/ai/providers/openrouter/verify', { method: 'POST' }),
          apiFetch<{
            catalogOk: boolean;
            compatibleModelsCount: number;
            totalVideoModels: number;
            billableCallsMade: number;
          }>('/api/ai/openrouter/video-compatibility-test'),
        ]);
        const msg = `${verifyRes.message} Video API: ${compatRes.compatibleModelsCount} compatible models of ${compatRes.totalVideoModels} (₹0 test).`;
        setProviderTestNote(msg);
        await onRefreshState();
        onToast(msg, verifyRes.ok ? 'success' : 'error');
      } else {
        const res = await apiFetch<{ message: string }>('/api/ai/providers/qwen/verify', { method: 'POST' });
        setProviderTestNote(res.message);
        await onRefreshState();
        onToast(res.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection test failed.';
      setProviderTestNote(msg);
      onToast(msg, 'error');
    } finally {
      setTestingProvider(null);
    }
  };

  // Sub-Tool Wrapper (Preserves 100% of Specialist Modules Without Cluttering Main Nav)
  if (subTool !== 'none') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between studio-card px-4 py-3">
          <button
            type="button"
            onClick={() => setSubTool('none')}
            className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700 hover:text-[#F97316] dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Settings
          </button>
          <span className="text-[13px] font-medium text-slate-500 capitalize">
            {subTool.replace(/-/g, ' ')}
          </span>
        </div>

        {subTool === 'ai-registry' && (
          <ModelRegistryPanel
            onToast={onToast}
            assignedVideoModel={state.brandSettings.openRouterVideoModel}
            openRouterConfigured={state.capabilities.openRouterConfigured}
            onModelAssigned={onRefreshState}
          />
        )}

        {subTool === 'catalog' && (
          <ProductCatalogPage
            state={state}
            onBulkCreateCampaign={onGoToCreateWithProducts}
            onRefreshState={onRefreshState}
            onNavigateIntegrations={() => {
              setSubTool('none');
              setActiveTab('integrations');
            }}
            onToast={onToast}
          />
        )}

        {subTool === 'analytics' && (
          <MarketingAnalyticsPage
            state={state}
            onRefreshState={onRefreshState}
            onToast={onToast}
          />
        )}

        {subTool === 'full-brand-models' && (
          <BrandSettingsPage state={state} onRefreshState={onRefreshState} onToast={onToast} />
        )}

        {subTool === 'poster-studio' && (
          <PosterStudioPage
            state={state}
            activePosterId={activePosterId}
            onSelectPoster={setActivePosterId}
            onRefreshState={onRefreshState}
            onNavigateApprovals={onGoToPublish}
            onNavigateIntegrations={() => {
              setSubTool('none');
              setActiveTab('integrations');
            }}
            onToast={onToast}
          />
        )}

        {subTool === 'reel-studio' && (
          <ReelStudioPage state={state} onRefreshState={onRefreshState} onToast={onToast} />
        )}

        {subTool === 'generator' && (
          <GeneratorPage
            state={state}
            onCampaignGenerated={(_c, poster) => setActivePosterId(poster.id)}
            onOpenPosterInStudio={(id) => {
              setActivePosterId(id);
              setSubTool('poster-studio');
            }}
            onRefreshState={onRefreshState}
            onToast={onToast}
          />
        )}

        {subTool === 'campaigns' && (
          <CampaignManagerPage
            state={state}
            onOpenPoster={(id) => {
              setActivePosterId(id);
              setSubTool('poster-studio');
            }}
            onRefreshState={onRefreshState}
            onToast={onToast}
          />
        )}

        {subTool === 'approvals' && (
          <ApprovalCenterPage
            state={state}
            session={session}
            onOpenPoster={(id) => {
              setActivePosterId(id);
              setSubTool('poster-studio');
            }}
            onRefreshState={onRefreshState}
            onToast={onToast}
          />
        )}

        {subTool === 'automations' && (
          <AutomationWorkflowsPage state={state} onRefreshState={onRefreshState} onToast={onToast} />
        )}
      </div>
    );
  }

  const cost = state.costDashboard;

  return (
    <div className="space-y-6">
      {/* Clean 5-Tab Settings Header */}
      <div data-tour-id="tour-settings-tabs" className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition-colors ${
                active
                  ? 'bg-[#EA580C] text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-[#15171C] dark:text-slate-300 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'help' && (
        <Card title="What do you need help with?" hint="Tap your problem. You get a short video and the steps, and a button that takes you to the right page.">
          <TopicList topics={setupTopics} onGo={onGoTo} here="settings" problems />
        </Card>
      )}

      {/* 1. BUSINESS SETTINGS */}
      {activeTab === 'business' && (
        <div className="space-y-6">
          <div className="studio-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Store & Brand Identity
                </h2>
                <p className="text-[13px] text-slate-500">
                  Used automatically across generated posters, reels, and captions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTool('catalog')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
              >
                <Package className="h-4 w-4 text-[#F97316]" />
                Product Catalog ({state.products.length})
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  Store Name
                </label>
                <input
                  value={bizForm.storeName}
                  onChange={(e) => setBizForm({ ...bizForm, storeName: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  Tagline
                </label>
                <input
                  value={bizForm.tagline}
                  onChange={(e) => setBizForm({ ...bizForm, tagline: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  Primary & Secondary Colors
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={bizForm.primaryColor}
                    onChange={(e) => setBizForm({ ...bizForm, primaryColor: e.target.value })}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200 bg-transparent p-1"
                  />
                  <input
                    type="color"
                    value={bizForm.secondaryColor}
                    onChange={(e) => setBizForm({ ...bizForm, secondaryColor: e.target.value })}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200 bg-transparent p-1"
                  />
                  <span className="font-mono text-[13px] text-slate-500">
                    {bizForm.primaryColor} · {bizForm.secondaryColor}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  WhatsApp / Contact Number
                </label>
                <input
                  value={bizForm.whatsappNumber}
                  onChange={(e) => setBizForm({ ...bizForm, whatsappNumber: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  Delivery Zones (comma-separated)
                </label>
                <input
                  value={areasText}
                  onChange={(e) => setAreasText(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-300">
                  Customer Ordering URL
                </label>
                <input
                  value={bizForm.customerOrderingUrl}
                  onChange={(e) => setBizForm({ ...bizForm, customerOrderingUrl: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-sm dark:border-white/15 dark:bg-[#101114]"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                disabled={savingBiz}
                onClick={() => handleSaveBusinessAndBudget({})}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#EA580C] px-5 text-[13px] font-bold text-white hover:bg-[#C2410C] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                Save Business Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. AI PROVIDERS */}
      {activeTab === 'ai' && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Gemini */}
            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Google Gemini AI
                </h3>
                <span
                  className={`text-[13px] font-semibold ${
                    state.capabilities.geminiConfigured ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {state.capabilities.geminiConfigured ? 'Connected' : 'Not Configured'}
                </span>
              </div>
              <p className="mt-1.5 text-[13px] text-slate-500">
                Powers Creative Director scripts, Hindi/Hinglish voice-over TTS, and Gemini image fallback.
              </p>
              <p className="mt-2 font-mono text-[13px] text-slate-600 dark:text-slate-400">
                Text: {state.brandSettings.textModel} · Image: {state.brandSettings.imageModel}
              </p>
            </div>

            {/* OpenRouter */}
            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  OpenRouter (Images &amp; Generative Video)
                </h3>
                <span
                  className={`text-[13px] font-semibold ${
                    state.capabilities.openRouterConfigured ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {state.capabilities.openRouterConfigured ? 'Ready' : 'Not Configured'}
                </span>
              </div>
              <p className="mt-1.5 text-[13px] text-slate-500">
                Active key format: {state.capabilities.openRouterKeyStatus || 'UNCONFIGURED'} · Wallet Balance:{' '}
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {typeof (state.providerStats?.openrouter?.creditBalanceUsd ?? state.costDashboard?.openRouterBalanceUsd) === 'number'
                    ? `$${Number(state.providerStats?.openrouter?.creditBalanceUsd ?? state.costDashboard?.openRouterBalanceUsd).toFixed(4)}`
                    : 'Not checked'}
                </span>
              </p>
              <p className="mt-1 font-mono text-[13px] text-slate-600 dark:text-slate-400">
                Image: {state.capabilities.openRouterConfigured ? state.brandSettings.openRouterModel : 'Not Configured'} · Video:{' '}
                {state.capabilities.openRouterConfigured
                  ? state.brandSettings.openRouterVideoModel || 'Not Configured'
                  : 'Not Configured'}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testingProvider === 'openrouter'}
                  onClick={() => handleTestProvider('openrouter')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingProvider === 'openrouter' ? 'animate-spin' : ''}`} />
                  Test Connection (₹0)
                </button>
              </div>
            </div>

            {/* DashScope / Qwen Direct */}
            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Alibaba Qwen Direct
                </h3>
                <span
                  className={`text-[13px] font-semibold ${
                    state.capabilities.qwenConfigured ? 'text-emerald-600' : 'text-slate-500'
                  }`}
                >
                  {state.capabilities.qwenConfigured ? 'Connected' : 'Optional Fallback'}
                </span>
              </div>
              <p className="mt-1.5 text-[13px] text-slate-500">
                Direct DashScope fallback model: <span className="font-mono">{state.brandSettings.qwenModel}</span>
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  disabled={testingProvider === 'qwen'}
                  onClick={() => handleTestProvider('qwen')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingProvider === 'qwen' ? 'animate-spin' : ''}`} />
                  Test Qwen
                </button>
              </div>
            </div>

            {/* Video Engine */}
            <div className="studio-card p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Video Rendering &amp; Motion Engine
                </h3>
                <span
                  className={`text-[13px] font-semibold ${
                    state.capabilities.ffmpeg.available ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {state.capabilities.ffmpeg.available ? 'FFmpeg Active' : 'Unavailable'}
                </span>
              </div>
              <p className="mt-1.5 text-[13px] text-slate-500">
                {state.capabilities.ffmpeg.version || 'H.264/AAC 30fps MP4 composition'}. Pairs with Qwen/Gemini scene artwork &amp; Hindi/Hinglish voice-over TTS.
              </p>
            </div>
          </div>

          {providerTestNote && (
            <div className="studio-card p-3 text-[13px] text-slate-700 dark:text-slate-300">
              {providerTestNote}
            </div>
          )}

          {/* Embedded AI Model Manager (Searchable Video Models + Assign to Realistic Mode) */}
          <ModelRegistryPanel
            onToast={onToast}
            assignedVideoModel={state.brandSettings.openRouterVideoModel}
            openRouterConfigured={state.capabilities.openRouterConfigured}
            onModelAssigned={onRefreshState}
          />

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setSubTool('full-brand-models')}
              className="text-[13px] font-semibold text-[#F97316] hover:underline"
            >
              Open Manual Model Selection &amp; Provider Controls →
            </button>
          </div>
        </div>
      )}

      {/* 3. INTEGRATIONS */}
      {activeTab === 'integrations' && (
        <IntegrationsPage state={state} onRefreshState={onRefreshState} onToast={onToast} />
      )}

      {/* 4. BUDGET & ANALYTICS */}
      {activeTab === 'budget' && (
        <div className="space-y-6">
          <div className="studio-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/10">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Spending Limits & Cost Tracking
                </h2>
                <p className="text-[13px] text-slate-500">
                  Monthly cap enforced strictly before any paid AI call.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTool('analytics')}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
              >
                <BarChart3 className="h-4 w-4 text-[#F97316]" />
                Marketing Analytics
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                <p className="text-[13px] text-slate-500">Spent This Month</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  ₹{(cost?.monthSpendInr ?? 0).toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                <p className="text-[13px] text-slate-500">Remaining Budget</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600">
                  ₹{(cost?.remainingBudgetInr ?? bizForm.monthlyBudgetInr).toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                <label className="block text-[13px] text-slate-500">Monthly Cap (INR)</label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="number"
                    min={100}
                    value={bizForm.monthlyBudgetInr}
                    onChange={(e) =>
                      setBizForm({ ...bizForm, monthlyBudgetInr: Number(e.target.value) || 500 })
                    }
                    className="h-9 w-28 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 font-mono text-sm font-bold dark:border-white/15 dark:bg-[#101114]"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveBusinessAndBudget({ monthlyBudgetInr: bizForm.monthlyBudgetInr })}
                    className="rounded-lg bg-[#EA580C] px-3 py-2 text-[13px] font-bold text-white"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>

            {/* Recent AI Usage History */}
            <div className="mt-6">
              <h3 className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">
                Recent AI Generation History ({state.aiUsage.length})
              </h3>
              {state.aiUsage.length === 0 ? (
                <p className="mt-3 text-[13px] text-slate-500">No paid AI requests recorded yet.</p>
              ) : (
                <div className="mt-3 max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10">
                        <th className="py-2 pr-4 font-semibold">Date</th>
                        <th className="py-2 pr-4 font-semibold">Model</th>
                        <th className="py-2 pr-4 font-semibold">Operation</th>
                        <th className="py-2 text-right font-semibold">Charge (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {state.aiUsage.slice(0, 20).map((u) => (
                        <tr key={u.id}>
                          <td className="py-2 pr-4 font-mono text-slate-500">
                            {new Date(u.timestamp).toLocaleDateString('en-IN')}
                          </td>
                          <td className="py-2 pr-4 font-mono text-slate-700 dark:text-slate-300">{u.model}</td>
                          <td className="py-2 pr-4 text-slate-600 dark:text-slate-400">{u.operation}</td>
                          <td className="py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                            ₹{u.estimatedCostInr.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. ADVANCED WORKSPACE & DIAGNOSTICS */}
      {activeTab === 'advanced' && (
        <div className="space-y-6">
          <div className="studio-card p-6">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Specialist Editors, Workflows & Diagnostics
            </h2>
            <p className="mt-1 text-[13px] text-slate-500">
              All power-user studios and manual controls live neatly here without cluttering everyday ad creation.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  id: 'ai-registry' as const,
                  title: 'AI Model Manager',
                  desc: 'Search Video Models (Seedance, Kling, Wan, MiniMax), assign Realistic Mode & compare live pricing',
                  icon: Sparkles,
                },
                {
                  id: 'full-brand-models' as const,
                  title: 'Manual Model Selection',
                  desc: 'Explicit Gemini, Qwen & OpenRouter model IDs + API retries',
                  icon: Bot,
                },
                {
                  id: 'poster-studio' as const,
                  title: 'Poster Layer Editor',
                  desc: 'Drag-and-drop typography, 12 styles, Style Fusion & SVG export',
                  icon: Layers,
                },
                {
                  id: 'reel-studio' as const,
                  title: 'Reel Scene Editor',
                  desc: 'Per-scene timing, transitions, music tracks & FFmpeg render queue',
                  icon: Film,
                },
                {
                  id: 'generator' as const,
                  title: 'Prompt & Copy Lab',
                  desc: 'Detailed structured campaign generator & element regeneration',
                  icon: Sparkles,
                },
                {
                  id: 'campaigns' as const,
                  title: 'All Campaign States',
                  desc: 'Inspect all 11 workflow states, hashes & audit trails',
                  icon: FolderKanban,
                },
                {
                  id: 'approvals' as const,
                  title: 'Approval Center',
                  desc: 'Owner hash verification & inventory price lock checks',
                  icon: ShieldCheck,
                },
                {
                  id: 'automations' as const,
                  title: 'n8n Automation Workflows',
                  desc: 'Webhook scheduling, weekly summaries & failure recovery',
                  icon: Workflow,
                },
                {
                  id: 'catalog' as const,
                  title: 'Supabase Product Catalog',
                  desc: `${state.products.length} synced products with SKU image attachment`,
                  icon: Package,
                },
                {
                  id: 'analytics' as const,
                  title: 'Marketing Analytics',
                  desc: 'Tracking links, clicks, verified orders & CSV export',
                  icon: BarChart3,
                },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setSubTool(tool.id)}
                    className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition-colors hover:border-[#F97316] dark:border-white/10 dark:hover:border-orange-500/50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-slate-900 dark:text-white">{tool.title}</p>
                      <p className="mt-0.5 text-[13px] text-slate-500">{tool.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Technical Diagnostics & Demo Switch */}
          <div className="flex flex-wrap items-center justify-between gap-4 studio-card p-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[13px] font-bold text-slate-900 dark:text-white">
                <Wrench className="h-4 w-4 text-[#F97316]" />
                <span>Technical Diagnostics</span>
              </div>
              <p className="font-mono text-[13px] text-slate-500">
                Products: {state.products.length} · Posters: {state.posters.length} · Reels: {state.reels.length} · FFmpeg: {state.capabilities.ffmpeg.available ? 'OK' : 'Missing'} · Role: {session.role}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleDemoMode}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
            >
              <Activity className="h-3.5 w-3.5 text-[#F97316]" />
              {state.demoMode ? 'Disable Demo Mode' : 'Enable Demo Mode'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
