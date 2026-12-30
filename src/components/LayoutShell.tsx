import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FolderHeart,
  Image,
  LogOut,
  Moon,
  Plug,
  Send,
  Settings,
  Sparkles,
  Store,
  Sun,
  Users,
} from 'lucide-react';
import type { BrandSettings, PrimaryNavSection, StudioSessionInfo } from '../types/studio';

interface PrimaryNavItem {
  id: PrimaryNavSection;
  label: string;
  subtitle: string;
  tourId: string;
  icon: React.ComponentType<{ className?: string }>;
}

/** The order the owner asked for: make it, look after it, then set it up. */
export const PRIMARY_NAV_ITEMS: PrimaryNavItem[] = [
  { id: 'autopilot', label: 'Autopilot', subtitle: 'From an idea to a film that is ready to publish', tourId: 'tour-nav-autopilot', icon: Sparkles },
  { id: 'characters', label: 'Characters', subtitle: 'The faces and voices of your brand', tourId: 'tour-nav-characters', icon: Users },
  { id: 'create-ad', label: 'Poster Editor', subtitle: 'Posters, product ads, stories and carousels', tourId: 'tour-nav-create', icon: Image },
  { id: 'creations', label: 'My Creations', subtitle: 'Everything you have made, in one place', tourId: 'tour-nav-creations', icon: FolderHeart },
  { id: 'publish', label: 'Publish', subtitle: 'Approve, schedule and post to Instagram and Facebook', tourId: 'tour-nav-publish', icon: Send },
  { id: 'business', label: 'My Business', subtitle: 'The facts, offers and preferences every model works from', tourId: 'tour-nav-business', icon: Store },
  { id: 'models', label: 'AI Models', subtitle: 'Choose who writes, draws, films and speaks', tourId: 'tour-nav-models', icon: Bot },
  { id: 'connections', label: 'Connections', subtitle: 'Keys, Facebook, Instagram and WhatsApp', tourId: 'tour-nav-connections', icon: Plug },
  { id: 'settings', label: 'Settings', subtitle: 'Setup help, shop details, budget and extra tools', tourId: 'tour-nav-settings', icon: Settings },
];
/** Reached from "How to use" at the top, so it has a title but no place in the menu. */
const GUIDE_ITEM: PrimaryNavItem = { id: 'guide', label: 'How to use the studio', subtitle: 'The full tour, and every step', tourId: 'tour-help-sidebar', icon: CircleHelp };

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

  const activeItem = [...PRIMARY_NAV_ITEMS, GUIDE_ITEM].find((n) => n.id === activeSection) || PRIMARY_NAV_ITEMS[0];
  const ActiveIcon = activeItem.icon;
  // On a phone the page you are on is always visible in the bottom bar.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const now = bar.current?.querySelector<HTMLElement>('[aria-current]');
    if (now && bar.current) bar.current.scrollTo({ left: now.offsetLeft - (bar.current.clientWidth - now.clientWidth) / 2, behavior: 'smooth' });
    window.scrollTo(0, 0);
  }, [activeSection]);

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#1F2937] dark:bg-[#101114] dark:text-slate-100">
      {/* Sidebar on a computer */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col self-start border-r border-slate-200 bg-white transition-all duration-200 dark:border-white/10 dark:bg-[#15171C] lg:flex ${
          collapsed ? 'w-[76px]' : 'w-[244px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-white/10">
          <button
            type="button"
            onClick={() => onSelectSection('autopilot')}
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

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary navigation">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <React.Fragment key={item.id}>
              {item.id === 'business' && <div className="!my-3 border-t border-slate-200 dark:border-white/10" />}
              <button
                type="button"
                data-tour-id={item.tourId}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectSection(item.id)}
                title={collapsed ? item.label : undefined}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                  active
                    ? 'bg-orange-50 text-[#C2410C] dark:bg-orange-500/15 dark:text-orange-300'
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
              </React.Fragment>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-3 dark:border-white/10">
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
      <div className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur dark:border-white/10 dark:bg-[#15171C]/95 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div aria-hidden className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-[#C2410C] dark:bg-orange-500/20 dark:text-orange-300 sm:flex">
              <ActiveIcon className="h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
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
              className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-orange-100 px-3.5 text-sm font-semibold text-[#9A3412] transition-colors hover:bg-orange-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-orange-500/20 dark:text-orange-200 dark:hover:bg-orange-500/30"
            >
              <CircleHelp className="h-4 w-4" />
              <span>How to use</span>
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to the light look' : 'Switch to the dark look'}
              data-theme-toggle
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10 lg:hidden"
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

      {/* Bottom bar on a phone */}
      <nav
        ref={bar}
        aria-label="Mobile navigation"
        className="no-scrollbar fixed right-0 bottom-0 left-0 z-40 flex overflow-x-auto border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgb(15_23_42/0.25)] dark:border-white/10 dark:bg-[#15171C] lg:hidden"
      >
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectSection(item.id)}
              className={`relative flex min-w-[82px] flex-1 flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-xs font-semibold ${active ? 'text-[#C2410C] dark:text-orange-300' : 'text-slate-600 dark:text-slate-400'}`}
            >
              <span className={`flex h-7 w-14 items-center justify-center rounded-full transition-colors ${active ? 'bg-orange-100 dark:bg-orange-500/20' : ''}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="whitespace-nowrap">{item.label}</span>
              {item.id === 'publish' && pendingApprovalCount > 0 && (
                <span className="absolute top-1 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EA580C] px-1 text-[11px] font-bold tabular-nums text-white">{pendingApprovalCount}</span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
