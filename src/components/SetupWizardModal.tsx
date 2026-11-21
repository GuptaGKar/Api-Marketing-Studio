import React, { useState } from 'react';
import { Check, ChevronRight, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { BrandSettings, SupabaseMappingConfig } from '../types/studio';

interface SetupWizardModalProps {
  brandSettings: BrandSettings;
  supabaseConfig: SupabaseMappingConfig;
  geminiConfigured: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

export function SetupWizardModal({
  brandSettings,
  supabaseConfig,
  geminiConfigured,
  onComplete,
  onSkip,
}: SetupWizardModalProps) {
  const [step, setStep] = useState(1);
  const [storeName, setStoreName] = useState(brandSettings.storeName);
  const [tagline, setTagline] = useState(brandSettings.tagline);
  const [primaryColor, setPrimaryColor] = useState(brandSettings.primaryColor);
  const [orderingUrl, setOrderingUrl] = useState(brandSettings.customerOrderingUrl);
  const [areas, setAreas] = useState(brandSettings.serviceableAreas.join(', '));
  const [sbUrl, setSbUrl] = useState(supabaseConfig.url);
  const [sbAnon, setSbAnon] = useState('');
  const [sbProductTable, setSbProductTable] = useState(supabaseConfig.productTable);
  const [sbTestResult, setSbTestResult] = useState<string>('');
  const [geminiTestResult, setGeminiTestResult] = useState<string>('');
  const [enableDemo, setEnableDemo] = useState(true);
  const [busy, setBusy] = useState(false);

  const testSupabase = async () => {
    setBusy(true);
    setSbTestResult('');
    try {
      const res = await apiFetch<{ connected: boolean; productCount?: number; error?: string }>(
        '/api/integrations/supabase',
        {
          method: 'POST',
          body: JSON.stringify({
            config: { url: sbUrl, anonKey: sbAnon, productTable: sbProductTable },
          }),
        }
      );
      setSbTestResult(
        res.connected
          ? `Connected! Found ${res.productCount ?? 0} rows in "${sbProductTable}".`
          : res.error || 'Could not connect.'
      );
    } catch (err) {
      setSbTestResult(err instanceof Error ? err.message : 'Test failed.');
    } finally {
      setBusy(false);
    }
  };

  const testGemini = async () => {
    setBusy(true);
    setGeminiTestResult('');
    try {
      await apiFetch('/api/ai/generate-campaign', {
        method: 'POST',
        body: JSON.stringify({
          objective: 'Home Delivery Awareness',
          language: 'Hinglish',
          format: 'Instagram feed post',
          posterSize: '1080x1080',
        }),
      });
      setGeminiTestResult('Gemini API responded and generated a verified starter campaign!');
    } catch (err) {
      setGeminiTestResult(err instanceof Error ? err.message : 'Gemini test failed.');
    } finally {
      setBusy(false);
    }
  };

  const finishSetup = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/studio/setup', {
        method: 'POST',
        body: JSON.stringify({
          demoMode: enableDemo,
          brandSettings: {
            storeName,
            tagline,
            primaryColor,
            customerOrderingUrl: orderingUrl,
            serviceableAreas: areas
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          },
        }),
      });
      onComplete();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-[#15171C]">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              First-Run Studio Setup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Step {step} of 4 · Skip optional integrations anytime
            </p>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
          >
            Skip Setup <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-6">
          {step === 1 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                1. Business Identity & Brand Theme
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Store Name
                  </label>
                  <input
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Primary Brand Accent
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-transparent"
                    />
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{primaryColor}</span>
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Tagline / Positioning
                </label>
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Customer PWA Ordering URL
                  </label>
                  <input
                    value={orderingUrl}
                    onChange={(e) => setOrderingUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Delivery Zones (comma separated)
                  </label>
                  <input
                    value={areas}
                    onChange={(e) => setAreas(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                2. Existing Supabase Connection & Product Mapping (Optional)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connect your existing Balaji Provision Store Supabase project non-destructively, or skip to use the local catalog and Demo Mode first.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Supabase Project URL
                  </label>
                  <input
                    placeholder="https://xxxx.supabase.co"
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Publishable / Anon Key
                  </label>
                  <input
                    type="password"
                    placeholder="eyJhbGci..."
                    value={sbAnon}
                    onChange={(e) => setSbAnon(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>
              </div>
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Existing Product Table Name
                  </label>
                  <input
                    value={sbProductTable}
                    onChange={(e) => setSbProductTable(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#101114] dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={testSupabase}
                  disabled={busy || !sbUrl || !sbAnon}
                  className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200"
                >
                  Test Connection
                </button>
              </div>
              {sbTestResult && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                  {sbTestResult}
                </p>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                3. Gemini AI Generation Check
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Text generation uses <span className="font-mono">gemini-4-hydrogen</span> via your server-side Gemini endpoint.
              </p>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 p-4 dark:border-white/10">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Server-side Gemini Key
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {geminiConfigured ? 'Configured in server environment' : 'Not detected in environment yet'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={testGemini}
                  disabled={busy || !geminiConfigured}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {busy ? 'Testing...' : 'Run Generation Test'}
                </button>
              </div>
              {geminiTestResult && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                  {geminiTestResult}
                </p>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                4. Social & Workflow Readiness
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Meta Graph API (Facebook/Instagram), WhatsApp Business, and n8n Automation Webhooks can be connected anytime inside Integrations. Poster PNG exports and manual publishing kits work immediately.
              </p>
              <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 dark:border-white/10">
                <input
                  type="checkbox"
                  checked={enableDemo}
                  onChange={(e) => setEnableDemo(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#F97316]"
                />
                <div>
                  <span className="block text-sm font-medium text-slate-900 dark:text-white">
                    Start with Demo Mode sample records visible
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    Includes sample campaigns, calendar entries, and tracking links clearly tagged as Demo Mode. You can toggle this off in the top header anytime.
                  </span>
                </div>
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-white/10 dark:bg-white/5">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-white/15 dark:bg-[#101114] dark:text-slate-200"
          >
            Back
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              Next Step <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finishSetup}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-5 py-2 text-xs font-semibold text-white hover:bg-orange-600"
            >
              <Check className="h-4 w-4" />
              {busy ? 'Saving...' : 'Launch Studio Dashboard'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
