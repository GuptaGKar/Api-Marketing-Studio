import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  FolderHeart,
  LogOut,
  Moon,
  Send,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { BrandSettings, PrimaryNavSection, StudioSessionInfo } from '../types/studio';

interface PrimaryNavItem {
  id: PrimaryNavSection;
  label: string;
  subtitle: string;
  tourId: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const PRIMARY_NAV_ITEMS: PrimaryNavItem[] = [
  {
    id: 'create-ad',
    label: 'Create Ad',
    subtitle: 'AI Creative Director for posters, ads & realistic reels',
    tourId: 'tour-nav-create',
    icon: Sparkles,
  },
  {
    id: 'creations',
    label: 'My Creations',
    subtitle: 'All posters, videos, carousels, stories & saved drafts',
    tourId: 'tour-nav-creations',
    icon: FolderHeart,
  },
  {
    id: 'publish',
    label: 'Publish',
    subtitle: 'Approval, scheduling, Instagram & Facebook publishing',
    tourId: 'tour-nav-publish',
    icon: Send,
  },
  {
    id: 'settings',
    label: 'Settings',
    subtitle: 'Business details, AI providers, integrations, budget & tools',
    tourId: 'tour-nav-settings',
    icon: Settings,
  },
];

interface LayoutShellProps {
  activeSection: PrimaryNavSection;
  onSelectSection: (section: PrimaryNavSection) => void;
  brandSettings: BrandSettings;
  session: StudioSessionInfo;
  demoMode: boolean;
  onToggleDemoMode: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  pendingApprovalCount: number;
  onLogout: () => void;
  onOpenGuide: () => void;
  children: React.ReactNode;
}

export function LayoutShell({
  activeSection,
  onSelectSection,
  brandSettings,
  session,
  demoMode,
  onToggleDemoMode,
  darkMode,
  onToggleDarkMode,
  pendingApprovalCount,
  onLogout,
  onOpenGuide,
  children,
}: LayoutShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  const activeItem = PRIMARY_NAV_ITEMS.find((n) => n.id === activeSection) || PRIMARY_NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#1F2937] dark:bg-[#101114] dark:text-slate-100">
      {/* Desktop Sidebar — Clean 4-item Navigation */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-white/10 dark:bg-[#15171C] lg:flex ${
          collapsed ? 'w-[76px]' : 'w-[244px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-white/10">
          <button
            type="button"
            onClick={() => onSelectSection('create-ad')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            {brandSettings.logoDataUrl ? (
              <img
                src={brandSettings.logoDataUrl}
                alt={brandSettings.storeName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
                style={{ backgroundColor: brandSettings.primaryColor || '#F97316' }}
              >
                {brandSettings.logoText?.slice(0, 1) || 'B'}
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <span className="font-display block truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  Balaji Studio
                </span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                  AI Marketing
                </span>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 p-3" aria-label="Primary navigation">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tour-id={item.tourId}
                onClick={() => onSelectSection(item.id)}
                title={collapsed ? item.label : undefined}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                  active
                    ? 'bg-orange-50 text-[#EA580C] dark:bg-orange-500/15 dark:text-orange-400'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? 'text-[#F97316] dark:text-orange-400' : 'text-slate-400 group-hover:text-slate-700 dark:text-slate-400'
                  }`}
                />
                {!collapsed && <span className="flex-1 truncate whitespace-nowrap">{item.label}</span>}
                {!collapsed && item.id === 'publish' && pendingApprovalCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#F97316]">
                    {pendingApprovalCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-3 dark:border-white/10">
          {!collapsed && (
            <button
              type="button"
              data-tour-id="tour-help-sidebar"
              onClick={onOpenGuide}
              className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 transition-colors hover:border-orange-300 hover:bg-orange-50/50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <Compass className="h-4 w-4 shrink-0 text-[#F97316]" />
              <span className="truncate">How to Use Studio</span>
            </button>
          )}

          {!collapsed ? (
            <div className="flex items-center justify-between gap-2 px-1 pt-1">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{session.name}</p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{session.role}</p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur dark:border-white/10 dark:bg-[#15171C]/95 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F97316] text-xs font-bold text-white lg:hidden">
              {brandSettings.logoText?.slice(0, 1) || 'B'}
            </div>
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-bold text-slate-900 dark:text-white">
                {activeItem.label}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 sm:block">
                {activeItem.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-tour-id="tour-help-btn"
              onClick={onOpenGuide}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-orange-300 hover:bg-orange-50/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <Compass className="h-4 w-4 text-[#F97316]" />
              <span>How to Use</span>
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle color theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10 lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {demoMode && (
          <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Demo Mode Active:</strong> Sample records are displayed alongside your live studio.
              </span>
              <button
                type="button"
                onClick={onToggleDemoMode}
                className="font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-white"
              >
                Switch to Live Mode
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      {/* Mobile Bottom Navigation Bar — 4 Primary Sections */}
      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#15171C]/95 lg:hidden"
      >
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors ${
                active
                  ? 'text-[#F97316]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="truncate">{item.label}</span>
              {item.id === 'publish' && pendingApprovalCount > 0 && (
                <span className="absolute top-1.5 right-4 font-mono text-[10px] font-bold text-[#F97316]">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
