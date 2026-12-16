import React, { useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { ToastProvider } from './components/sakuga/ToastContext';
import { useSyncRGB } from './hooks/useSyncRGB';
import { AboutPage } from './pages/AboutPage';
import { AppearancePage } from './pages/AppearancePage';
import { AutomationPage } from './pages/AutomationPage';
import { DashboardPage } from './pages/DashboardPage';
import { KeyboardSyncPage } from './pages/KeyboardSyncPage';
import { MusicSyncPage } from './pages/MusicSyncPage';
import { PhoneSyncPage } from './pages/PhoneSyncPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { SettingsPage } from './pages/SettingsPage';
import type { NavPage } from './types/ipc';

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const {
    snapshot,
    config,
    keyboard,
    music,
    phone,
    startup,
    python,
    memory,
    windowHidden,
    logs,
    loading,
    loadError,
    reload,
    updateConfig,
    refreshEnvironment,
    sampleMemory,
    clearLogs,
  } = useSyncRGB();

  // Apply theme, accent, and motion intensity tokens to document root (pause Sakuga VFX when hidden/minimized)
  useEffect(() => {
    if (!config) return;
    const root = document.documentElement;
    root.setAttribute('data-theme', config.appearance.theme);
    root.setAttribute(
      'data-motion',
      windowHidden ? 'reduced' : config.appearance.animationIntensity
    );
    root.style.setProperty('--sk-acc', config.appearance.accentColor);
    root.style.setProperty('--sk-fill', config.appearance.accentColor);
    if (window.SakugaFX) {
      window.SakugaFX.paused =
        windowHidden || config.appearance.animationIntensity === 'reduced';
    }
  }, [config, windowHidden]);

  if (loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0b0914] text-[#f3efff]">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-violet-500 border-t-transparent" />
        <p className="mt-4 text-sm text-[var(--text-secondary)]">
          Initializing SyncRGB Control Center and probing hardware...
        </p>
      </div>
    );
  }

  if (loadError || !config) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#0b0914] p-8 text-center text-[#f3efff]">
        <h1 className="text-xl font-bold text-rose-300">Failed to Initialize Control Center</h1>
        <p className="mt-2 max-w-md text-sm text-[var(--text-secondary)]">
          {loadError || 'Configuration failed to load.'}
        </p>
        <button
          type="button"
          onClick={() => void reload()}
          className="mt-5 rounded-xl border border-violet-500/40 bg-violet-600/25 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-600/40"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <ToastProvider enabled={config.app.notifications}>
      <AppShell
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={config.appearance.sidebarCollapsed}
        onToggleCollapse={() =>
          void updateConfig({
            appearance: {
              ...config.appearance,
              sidebarCollapsed: !config.appearance.sidebarCollapsed,
            },
          })
        }
        appVersion={snapshot?.appVersion ?? '1.0.0'}
        keyboard={keyboard}
        music={music}
        phone={phone}
      >
        {activePage === 'dashboard' && (
          <DashboardPage
            snapshot={snapshot}
            config={config}
            keyboard={keyboard}
            music={music}
            phone={phone}
            python={python}
            onNavigate={setActivePage}
            onRefreshEnv={refreshEnvironment}
          />
        )}
        {activePage === 'keyboard' && (
          <KeyboardSyncPage
            config={config}
            keyboard={keyboard}
            music={music}
            python={python}
            onUpdateConfig={updateConfig}
          />
        )}
        {activePage === 'music' && (
          <MusicSyncPage
            config={config}
            music={music}
            keyboard={keyboard}
            python={python}
            onUpdateConfig={updateConfig}
          />
        )}
        {activePage === 'phone' && (
          <PhoneSyncPage
            config={config}
            phone={phone}
            python={python}
            onUpdateConfig={updateConfig}
          />
        )}
        {activePage === 'appearance' && (
          <AppearancePage config={config} onUpdateConfig={updateConfig} />
        )}
        {activePage === 'settings' && (
          <SettingsPage
            config={config}
            startup={startup}
            monitors={python?.monitors ?? []}
            configPath={snapshot?.configPath ?? ''}
            onUpdateConfig={updateConfig}
            onResetConfig={() => window.syncrgb.resetConfig()}
          />
        )}
        {activePage === 'automation' && (
          <AutomationPage
            config={config}
            startup={startup}
            logs={logs}
            logPath={snapshot?.logPath ?? ''}
            onUpdateConfig={updateConfig}
            onClearLogs={clearLogs}
          />
        )}
        {activePage === 'playground' && <PlaygroundPage />}
        {activePage === 'about' && (
          <AboutPage
            snapshot={snapshot}
            python={python}
            memory={memory}
            onSampleMemory={sampleMemory}
          />
        )}
      </AppShell>
    </ToastProvider>
  );
};
export default App;
