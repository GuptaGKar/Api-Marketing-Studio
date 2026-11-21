import React from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Layers,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import type { NavSection, StudioStatePayload } from '../types/studio';

interface OverviewPageProps {
  state: StudioStatePayload;
  onNavigate: (section: NavSection) => void;
  onOpenCampaignPoster: (posterId: string) => void;
  onOpenVideoGuide?: () => void;
}

export function OverviewPage({ state, onNavigate, onOpenCampaignPoster, onOpenVideoGuide }: OverviewPageProps) {
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const generatedThisMonth = state.campaigns.filter((c) => c.createdAt.startsWith(monthPrefix)).length;
  const awaitingApproval = state.campaigns.filter(
    (c) => c.state === 'IN_REVIEW' || c.state === 'CHANGES_REQUESTED'
  ).length;
  const scheduledPosts = state.campaigns.filter((c) => c.state === 'SCHEDULED').length;
  const publishedJobs = state.publishingJobs.filter((j) => j.status === 'PUBLISHED').length;
  const failedJobs = state.publishingJobs.filter((j) => j.status === 'FAILED').length;
  const connectedAccounts =
    (state.metaIntegration.pageId ? 1 : 0) + (state.metaIntegration.instagramAccountId ? 1 : 0);

  const totalClicks = state.trackingLinks.reduce((sum, l) => sum + l.clicks, 0);
  const totalOrders = state.trackingLinks.reduce((sum, l) => sum + l.verifiedOrders, 0);
  const totalRevenue = state.trackingLinks.reduce((sum, l) => sum + l.attributedRevenueInr, 0);
  const aiSpendInr = state.aiUsage
    .filter((u) => u.timestamp.startsWith(monthPrefix))
    .reduce((sum, u) => sum + u.estimatedCostInr, 0);

  const ordersSourceConnected = state.supabaseConfig.connectionStatus === 'CONNECTED' || state.demoMode;
  const socialConnected = state.metaIntegration.connected;

  // Build 7-day calendar preview in Asia/Kolkata
  const nextSevenDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() + i * 86400_000);
    const istDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
    const label = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(d);

    const items = state.campaigns.filter((c) => {
      if (!c.scheduledAtUtc) return false;
      const campDay = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(c.scheduledAtUtc));
      return campDay === istDate;
    });

    return { istDate, label, items };
  });

  // Chart bars: Link clicks & AI jobs across recent campaigns or days
  const chartBars = state.trackingLinks.slice(0, 6).map((l) => ({
    label: l.slug.slice(0, 14),
    clicks: l.clicks,
    orders: l.verifiedOrders,
  }));
  const maxBar = Math.max(10, ...chartBars.map((b) => b.clicks));

  return (
    <div className="mx-auto max-w-[1320px] space-y-8">
      {/* First-Day Quick Action Hero Strip */}
      <section className="flex flex-col justify-between gap-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C] lg:flex-row lg:items-center">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-orange-600 dark:text-orange-400">
            {state.brandSettings.storeName} · {state.demoMode ? 'Demo Mode Workspace' : 'Live Studio Workspace'}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Create, verify, and schedule neighborhood grocery campaigns
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            Generate Hindi, Hinglish, or English copy backed by verified product stock, design editable posters in Poster Studio, and route every version through owner approval.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F97316] px-4 text-sm font-semibold text-white hover:bg-orange-600"
          >
            <Sparkles className="h-4 w-4" />
            Create Campaign
          </button>
          <button
            type="button"
            onClick={() => onNavigate('poster-studio')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <Layers className="h-4 w-4" />
            Open Poster Studio
          </button>
          {onOpenVideoGuide && (
            <button
              type="button"
              onClick={onOpenVideoGuide}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-orange-200 bg-orange-50/70 px-4 text-sm font-semibold text-orange-700 hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300 dark:hover:bg-orange-500/20"
            >
              <PlayCircle className="h-4 w-4 text-[#F97316]" />
              Video Walkthrough
            </button>
          )}
        </div>
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Generated This Month"
          value={String(generatedThisMonth)}
          subtext="Campaigns & creatives"
        />
        <KpiCard
          label="Awaiting Approval"
          value={String(awaitingApproval)}
          subtext={awaitingApproval > 0 ? 'Review required' : 'Queue clear'}
          onClick={() => onNavigate('approvals')}
        />
        <KpiCard
          label="Scheduled Posts"
          value={String(scheduledPosts)}
          subtext="Asia/Kolkata queue"
          onClick={() => onNavigate('calendar')}
        />
        <KpiCard
          label="Published / Failed"
          value={`${publishedJobs} / ${failedJobs}`}
          subtext={socialConnected ? 'Meta Graph API active' : 'Meta Not Connected'}
          onClick={() => onNavigate('publishing')}
        />
        <KpiCard
          label="Connected Socials"
          value={socialConnected ? String(connectedAccounts) : 'Not Connected'}
          subtext={socialConnected ? state.metaIntegration.pageName || 'Meta linked' : 'Connect in Integrations'}
          onClick={() => onNavigate('integrations')}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Marketing Link Clicks"
          value={String(totalClicks)}
          subtext={state.demoMode ? 'Demo sample + live /go clicks' : 'Measured /go/:slug redirects'}
        />
        <KpiCard
          label="Orders Attributed"
          value={ordersSourceConnected ? String(totalOrders) : 'Not Connected'}
          subtext={
            ordersSourceConnected
              ? state.demoMode
                ? 'Demo sample attribution'
                : 'Verified Supabase orders'
              : 'Connect Supabase orders table'
          }
        />
        <KpiCard
          label="Attributed Revenue"
          value={ordersSourceConnected ? `₹${totalRevenue.toLocaleString('en-IN')}` : 'Not Connected'}
          subtext={ordersSourceConnected ? 'Verified checkout refs' : 'Requires order mapping'}
        />
        <KpiCard
          label="AI Generation Cost"
          value={`₹${aiSpendInr.toFixed(2)}`}
          subtext={`Est. vs ₹${state.brandSettings.monthlyBudgetInr} monthly cap`}
        />
      </section>

      {/* Split Section: Attribution Chart + 7-Day Calendar Preview */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C] lg:col-span-7">
          <div className="mb-6 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Campaign Link Traffic & Verified Orders
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Measured redirects via tracking slugs · {state.demoMode ? 'Includes Demo Mode records' : 'Live Studio records only'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
            >
              Full Analytics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {chartBars.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 p-6 text-center dark:border-white/10">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No tracking links recorded yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Generate your first campaign to create a UTM-tagged ordering link, or enable Demo Mode to inspect sample analytics.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('generator')}
                className="mt-4 rounded-lg bg-[#F97316] px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-600"
              >
                Generate First Campaign
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {chartBars.map((bar) => {
                const widthPct = Math.max(4, Math.round((bar.clicks / maxBar) * 100));
                return (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{bar.label}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {bar.clicks} clicks · {bar.orders} orders
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#F97316] transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 7-Day Calendar Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C] lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                7-Day Schedule (IST)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming approved & review queue</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
            >
              Calendar <CalendarDays className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/10">
            {nextSevenDays.map((day) => (
              <div key={day.istDate} className="flex items-center justify-between py-2.5 text-xs">
                <span className="w-28 shrink-0 font-medium text-slate-700 dark:text-slate-200">{day.label}</span>
                <div className="min-w-0 flex-1 text-right">
                  {day.items.length === 0 ? (
                    <span className="text-slate-400 dark:text-slate-500">No posts scheduled</span>
                  ) : (
                    <div className="space-y-1">
                      {day.items.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => (c.posterId ? onOpenCampaignPoster(c.posterId) : onNavigate('calendar'))}
                          className="block w-full truncate text-right font-medium text-orange-600 hover:underline dark:text-orange-400"
                        >
                          {c.title} · {c.state}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Integration Status Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#15171C]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Connected Store Systems
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
          >
            Configure Integrations <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <IntegrationSummaryTile
            name="Dual AI Engine"
            status={
              state.capabilities.openRouterConfigured ||
              state.capabilities.qwenConfigured ||
              state.capabilities.geminiConfigured
                ? 'Connected'
                : 'Local Mode'
            }
            detail={`Image: ${state.brandSettings.preferredImageProvider || 'auto'} (${
              state.brandSettings.openRouterModel || state.brandSettings.qwenModel || 'qwen/qwen-image-2.1-turbo'
            })`}
            ok={Boolean(
              state.capabilities.openRouterConfigured ||
                state.capabilities.qwenConfigured ||
                state.capabilities.geminiConfigured
            )}
          />
          <IntegrationSummaryTile
            name="Existing Supabase"
            status={state.supabaseConfig.connectionStatus === 'CONNECTED' ? 'Connected' : 'Not Connected'}
            detail={
              state.supabaseConfig.connectionStatus === 'CONNECTED'
                ? `Mapped: ${state.supabaseConfig.productTable}`
                : 'Using local starter catalog'
            }
            ok={state.supabaseConfig.connectionStatus === 'CONNECTED'}
          />
          <IntegrationSummaryTile
            name="Meta Graph API"
            status={state.metaIntegration.connected ? 'Connected' : 'Not Connected'}
            detail={
              state.metaIntegration.connected
                ? state.metaIntegration.pageName || 'Page Linked'
                : 'Manual PNG export active'
            }
            ok={state.metaIntegration.connected}
          />
          <IntegrationSummaryTile
            name="FFmpeg & n8n"
            status={state.capabilities.ffmpeg.available ? 'MP4 Ready' : 'FFmpeg Missing'}
            detail={state.n8nIntegration.configured ? 'n8n Webhooks Active' : 'n8n Not Connected'}
            ok={state.capabilities.ffmpeg.available}
          />
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  subtext,
  onClick,
}: {
  label: string;
  value: string;
  subtext: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`rounded-xl border border-slate-200 bg-white p-5 text-left dark:border-white/10 dark:bg-[#15171C] ${
        onClick ? 'transition-colors hover:border-orange-300 dark:hover:border-orange-500/40' : ''
      }`}
    >
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="font-display mt-2 text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{subtext}</p>
    </Tag>
  );
}

function IntegrationSummaryTile({
  name,
  status,
  detail,
  ok,
}: {
  name: string;
  status: string;
  detail: string;
  ok: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-white/10">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">{name}</span>
        <span
          className={`inline-flex items-center gap-1 text-xs font-medium ${
            ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {status}
        </span>
      </div>
      <p className="mt-1.5 truncate text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}
