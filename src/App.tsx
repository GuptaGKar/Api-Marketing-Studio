import React, { useCallback, useEffect, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { AutopilotPage } from './components/autopilot/AutopilotPage';
import { BusinessPage } from './components/autopilot/BusinessPage';
import { CharactersPage } from './components/autopilot/CharactersPage';
import { ConnectionsPage } from './components/autopilot/ConnectionsPage';
import { GuidePage } from './components/autopilot/GuidePage';
import { HelpPanel } from './components/autopilot/Help';
import { GoTo } from './components/autopilot/ModelPick';
import { ModelsPage } from './components/autopilot/ModelsPage';
import { CreateAdPage } from './components/CreateAdPage';
import { InteractiveGuideTour } from './components/InteractiveGuideTour';
import { LayoutShell, PRIMARY_NAV_ITEMS } from './components/LayoutShell';
import { MyCreationsPage } from './components/MyCreationsPage';
import { PublishSimplePage } from './components/PublishSimplePage';
import { SettingsHubPage, type SettingsTabId } from './components/SettingsHubPage';
import { SetupWizardModal } from './components/SetupWizardModal';
import { VideoGuideModal } from './components/VideoGuideModal';
import { apiFetch, setStoredToken } from './lib/api';
import type { PrimaryNavSection, StudioSessionInfo, StudioStatePayload } from './types/studio';

export default function App() {
  const [session, setSession] = useState<StudioSessionInfo | null>(null);
  const [supabaseAuthConfigured, setSupabaseAuthConfigured] = useState(false);
  const [passwordSetup, setPasswordSetup] = useState({ needed: false, codeNeeded: false });
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [studioState, setStudioState] = useState<StudioStatePayload | null>(null);

  const [activeSection, setActiveSection] = useState<PrimaryNavSection>('autopilot');
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('help');
  const [showHelp, setShowHelp] = useState(false);
  const [visit, setVisit] = useState(0);
  const [preselectedProductIds, setPreselectedProductIds] = useState<string[]>([]);

  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const [showGuideHub, setShowGuideHub] = useState(false);
  const [showLegacyMp4Guide, setShowLegacyMp4Guide] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('balaji_dark_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', darkMode ? 'only dark' : 'only light');
    try {
      localStorage.setItem('balaji_dark_mode', String(darkMode));
    } catch {
      // ignore
    }
  }, [darkMode]);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const loadStudioState = useCallback(async () => {
    const data = await apiFetch<StudioStatePayload>('/api/studio/state');
    setStudioState(data);
    if (!data.brandSettings.setupCompleted) {
      setShowSetupWizard(true);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const authRes = await apiFetch<{
          authenticated: boolean;
          session: StudioSessionInfo | null;
          supabaseAuthConfigured: boolean;
          needsPasswordSetup: boolean;
          needsSetupCode: boolean;
        }>('/api/auth/session');
        setSupabaseAuthConfigured(authRes.supabaseAuthConfigured);
        setPasswordSetup({ needed: authRes.needsPasswordSetup, codeNeeded: authRes.needsSetupCode });
        if (authRes.authenticated && authRes.session) {
          setSession(authRes.session);
          await loadStudioState();
        }
      } catch {
        // Not signed in yet
      } finally {
        setCheckingAuth(false);
      }
    })();
  }, [loadStudioState]);

  const handleAuthenticated = async (newSession: StudioSessionInfo) => {
    setPasswordSetup({ needed: false, codeNeeded: false });
    setSession(newSession);
    await loadStudioState();
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setStoredToken(null);
    setSession(null);
    setStudioState(null);
  };

  const handleToggleDemoMode = async () => {
    if (!studioState) return;
    const res = await apiFetch<{ demoMode: boolean }>('/api/studio/demo-mode', {
      method: 'POST',
      body: JSON.stringify({ enabled: !studioState.demoMode }),
    });
    await loadStudioState();
    showToast(res.demoMode ? 'Demo Mode enabled (sample records shown).' : 'Switched to Live Mode.');
  };

  const openSettingsTab = useCallback((tab: SettingsTabId = 'business') => {
    setSettingsInitialTab(tab);
    setActiveSection('settings');
  }, []);

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#101114]">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#F97316] border-t-transparent" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Loading Balaji AI Marketing Studio...
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthGate
        supabaseAuthConfigured={supabaseAuthConfigured}
        needsPasswordSetup={passwordSetup.needed}
        needsSetupCode={passwordSetup.codeNeeded}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (!studioState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#101114]">
        <p className="text-sm text-slate-600 dark:text-slate-300">Hydrating studio workspace...</p>
      </div>
    );
  }

  const pendingApprovalCount = studioState.campaigns.filter(
    (c) => c.state === 'IN_REVIEW' || c.state === 'GENERATED' || c.state === 'CHANGES_REQUESTED'
  ).length;

  return (
    <GoTo.Provider value={setActiveSection}>
      <LayoutShell
        activeSection={activeSection}
        onSelectSection={(section) => {
          // Pressing the page you are on starts it afresh, so an open film goes back to the list.
          if (section === activeSection) setVisit((n) => n + 1);
          setActiveSection(section);
        }}
        brandSettings={studioState.brandSettings}
        session={session}
        demoMode={studioState.demoMode}
        onToggleDemoMode={handleToggleDemoMode}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
        pendingApprovalCount={pendingApprovalCount}
        onLogout={handleLogout}
        onOpenGuide={() => setShowHelp(true)}
      >
        {activeSection === 'autopilot' && (
          <AutopilotPage
            key={visit}
            products={studioState.products}
            limits={{ perScene: Number(studioState.brandSettings.maxCostPerSceneInr) || 15, perPiece: Number(studioState.brandSettings.maxCostPerAdInr) || 50 }}
            isOwner={session.role === 'owner' || session.role === 'admin'}
            onChanged={loadStudioState}
            onToast={showToast}
            onGoTo={setActiveSection}
          />
        )}
        {activeSection === 'characters' && <CharactersPage key={visit} onToast={showToast} />}
        {activeSection === 'business' && <BusinessPage brand={studioState.brandSettings} onSaved={loadStudioState} onToast={showToast} />}
        {activeSection === 'models' && <ModelsPage brand={studioState.brandSettings} onSaved={loadStudioState} onToast={showToast} onGoToConnections={() => setActiveSection('connections')} />}
        {activeSection === 'connections' && <ConnectionsPage onChanged={loadStudioState} onToast={showToast} />}

        {activeSection === 'guide' && <GuidePage onGoTo={setActiveSection} onOpenTours={() => setShowGuideHub(true)} />}

        {activeSection === 'create-ad' && (
          <CreateAdPage
            state={studioState}
            preselectedProductIds={preselectedProductIds}
            onRefreshState={loadStudioState}
            onGoToPublish={() => setActiveSection('publish')}
            onGoToCreations={() => setActiveSection('creations')}
            onGoToSettings={openSettingsTab}
            onToast={showToast}
          />
        )}

        {activeSection === 'creations' && (
          <MyCreationsPage
            state={studioState}
            onRefreshState={loadStudioState}
            onGoToCreate={() => setActiveSection('create-ad')}
            onGoToPublish={() => setActiveSection('publish')}
            onGoToSettings={openSettingsTab}
            onToast={showToast}
          />
        )}

        {activeSection === 'publish' && (
          <PublishSimplePage
            state={studioState}
            onRefreshState={loadStudioState}
            onGoToCreate={() => setActiveSection('create-ad')}
            onGoToIntegrations={() => openSettingsTab('integrations')}
            onToast={showToast}
          />
        )}

        {activeSection === 'settings' && (
          <SettingsHubPage
            state={studioState}
            session={session}
            initialTab={settingsInitialTab}
            onGoTo={setActiveSection}
            onRefreshState={loadStudioState}
            onToggleDemoMode={handleToggleDemoMode}
            onGoToCreateWithProducts={(ids) => {
              setPreselectedProductIds(ids);
              setActiveSection('create-ad');
            }}
            onGoToPublish={() => setActiveSection('publish')}
            onToast={showToast}
          />
        )}
      </LayoutShell>

      {showHelp && activeSection !== 'guide' && (
        <HelpPanel page={activeSection} title={PRIMARY_NAV_ITEMS.find((n) => n.id === activeSection)?.label || ''} onClose={() => setShowHelp(false)} onGo={setActiveSection} />
      )}

      {showSetupWizard && (
        <SetupWizardModal
          brandSettings={studioState.brandSettings}
          supabaseConfig={studioState.supabaseConfig}
          geminiConfigured={studioState.capabilities.geminiConfigured}
          onComplete={async () => {
            setShowSetupWizard(false);
            await loadStudioState();
            showToast('Studio setup saved.');
          }}
          onSkip={async () => {
            setShowSetupWizard(false);
            await apiFetch('/api/studio/setup', {
              method: 'POST',
              body: JSON.stringify({ demoMode: true }),
            });
            await loadStudioState();
          }}
        />
      )}

      <InteractiveGuideTour
        openGuideHub={showGuideHub}
        onCloseGuideHub={() => setShowGuideHub(false)}
        onNavigate={setActiveSection}
        onOpenLegacyMp4Guide={() => setShowLegacyMp4Guide(true)}
        onToast={showToast}
      />

      <VideoGuideModal
        open={showLegacyMp4Guide}
        onClose={() => setShowLegacyMp4Guide(false)}
        onToast={showToast}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg lg:bottom-5 lg:right-5 ${
            toast.type === 'error'
              ? 'border-red-300 bg-red-600 text-white'
              : 'border-slate-200 bg-slate-900 text-white dark:border-white/15 dark:bg-white dark:text-slate-900'
          }`}
        >
          {toast.message}
        </div>
      )}
    </GoTo.Provider>
  );
}
