import React, { useRef } from 'react';
import {
  SakugaButton,
  SakugaButtonHandle,
  SakugaToggle,
} from '../components/sakuga/SakugaComponents';
import { useSakugaToast } from '../components/sakuga/ToastContext';
import {
  PageHeader,
  SectionCard,
  SettingRow,
  StatusBadge,
} from '../components/ui/SettingRow';
import type {
  AnimationIntensity,
  AppConfig,
  KeyboardMode,
  LogLevel,
  MonitorInfo,
  PhoneImplementation,
  StartupStatus,
  ThemePreset,
} from '../types/ipc';

interface SettingsPageProps {
  config: AppConfig;
  startup: StartupStatus | null;
  monitors: MonitorInfo[];
  configPath: string;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig | null>;
  onResetConfig: () => Promise<AppConfig | null>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  config,
  startup,
  monitors,
  configPath,
  onUpdateConfig,
  onResetConfig,
}) => {
  const { showToast } = useSakugaToast();
  const resetBtnRef = useRef<SakugaButtonHandle>(null);

  const displayMonitors = monitors.length
    ? monitors
    : [{ index: 0, width: 1920, height: 1080, is_primary: true }];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Persistent configuration stored in JSON and synchronized across Windows startup, tray, and Python services."
      />

      {/* General */}
      <SectionCard
        title="General & Windows Startup"
        description="Per-user startup registration (HKCU Run) requires no Administrator rights."
        headerRight={
          <StatusBadge
            status={startup?.enabled ? 'ok' : 'stopped'}
            label={startup?.enabled ? 'Startup Registered' : 'Startup Disabled'}
          />
        }
      >
        <div className="space-y-2.5">
          <SettingRow
            label="Launch at Windows Startup"
            description={
              startup?.lastError
                ? `Startup error: ${startup.lastError}`
                : `Mechanism: ${startup?.mechanism ?? 'Windows Login Item'}`
            }
            control={
              <SakugaToggle
                label="Launch at Windows Startup"
                checked={config.general.launchAtStartup}
                onChange={async (checked) => {
                  const st = await window.syncrgb.setStartupEnabled(checked);
                  if (st.lastError) {
                    showToast(`Startup error: ${st.lastError}`);
                  } else {
                    showToast(
                      st.enabled
                        ? 'Registered for Windows startup'
                        : 'Removed from Windows startup'
                    );
                  }
                }}
              />
            }
          />

          <SettingRow
            label="Start Minimized"
            description="Hide main window to system tray on manual launch"
            control={
              <SakugaToggle
                label="Start minimized"
                checked={config.general.startMinimized}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, startMinimized: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Start Minimized After Login"
            description="Keep window hidden in system tray when launched automatically at Windows login"
            control={
              <SakugaToggle
                label="Start minimized after login"
                checked={config.general.startMinimizedAfterLogin}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, startMinimizedAfterLogin: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Minimize to System Tray"
            description="Closing the window hides SyncRGB to the notification tray instead of quitting"
            control={
              <SakugaToggle
                label="Minimize to system tray"
                checked={config.general.minimizeToTray}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, minimizeToTray: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Low-RAM Tray Mode (Release Hidden Window)"
            description="Destroys hidden UI/GPU processes while in tray so only Electron Main and active Python syncs stay in RAM"
            control={
              <SakugaToggle
                label="Release window resources in tray"
                checked={config.general.releaseWindowOnTray}
                disabled={!config.general.minimizeToTray}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, releaseWindowOnTray: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Launch Keyboard Synchronization Automatically"
            description="Automatically start ASUS TUF keyboard sync when the app launches"
            control={
              <SakugaToggle
                label="Auto-start keyboard sync"
                checked={config.general.autoStartKeyboardSync}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, autoStartKeyboardSync: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Launch Phone Synchronization Automatically"
            description="Automatically start the Flask phone server when the app launches"
            control={
              <SakugaToggle
                label="Auto-start phone sync"
                checked={config.general.autoStartPhoneSync}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, autoStartPhoneSync: checked },
                    phone: { ...config.phone, autoStart: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Launch Music Reactive RGB Automatically"
            description="Automatically start WASAPI Music Sync on launch (exclusive with Screen Keyboard Sync)"
            control={
              <SakugaToggle
                label="Auto-start music sync"
                checked={config.musicSync.autoStart}
                onChange={(checked) =>
                  void onUpdateConfig({
                    musicSync: { ...config.musicSync, autoStart: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Disable Automatic Synchronization on Startup"
            description="Keep Windows startup enabled while temporarily preventing sync services from auto-starting"
            control={
              <SakugaToggle
                label="Disable automatic synchronization on startup"
                checked={config.general.disableAutoSyncOnStartup}
                onChange={(checked) =>
                  void onUpdateConfig({
                    general: { ...config.general, disableAutoSyncOnStartup: checked },
                  })
                }
              />
            }
          />
        </div>
      </SectionCard>

      {/* Keyboard Defaults */}
      <SectionCard
        title="Keyboard Defaults"
        description="Saved parameters passed to asus-keyboard-sync/keyboard_sync.py."
      >
        <div className="space-y-2.5">
          <SettingRow
            label="Default Detection Mode"
            description="Vibrant is the recommended default for screen ambient lighting"
            control={
              <select
                aria-label="Default Detection Mode"
                value={config.keyboard.mode}
                onChange={(e) =>
                  void onUpdateConfig({
                    keyboard: { ...config.keyboard, mode: e.target.value as KeyboardMode },
                  })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                <option value="vibrant">Vibrant (Default)</option>
                <option value="average">Average</option>
              </select>
            }
          />

          <SettingRow
            label="Default Monitor"
            description="Target display index for keyboard sync"
            control={
              <select
                aria-label="Default Monitor"
                value={config.keyboard.monitor}
                onChange={(e) =>
                  void onUpdateConfig({
                    keyboard: { ...config.keyboard, monitor: Number(e.target.value) },
                  })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                {displayMonitors.map((m) => (
                  <option key={m.index} value={m.index}>
                    Monitor {m.index} ({m.width}×{m.height})
                  </option>
                ))}
              </select>
            }
          />

          <SettingRow
            label="FPS / Smoothing / Threshold / Brightness"
            description="Quick summary of active persisted values (fine-tune with sliders on Keyboard Sync)"
            control={
              <span className="font-mono text-xs text-violet-200">
                {config.keyboard.fps} fps · smooth {config.keyboard.smoothing} · thresh{' '}
                {config.keyboard.threshold} · bright {config.keyboard.brightness}/3
              </span>
            }
          />
        </div>
      </SectionCard>

      {/* Phone Defaults */}
      <SectionCard
        title="Phone Sync Defaults"
        description="Saved parameters passed to phone-screen-sync."
      >
        <div className="space-y-2.5">
          <SettingRow
            label="Streaming Mode"
            description="Choose 60 FPS Fast server or 15 FPS Standard fallback"
            control={
              <select
                aria-label="Phone Streaming Mode"
                value={config.phone.implementation}
                onChange={(e) =>
                  void onUpdateConfig({
                    phone: {
                      ...config.phone,
                      implementation: e.target.value as PhoneImplementation,
                    },
                  })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                <option value="fast">Fast (60 FPS)</option>
                <option value="standard">Standard (15 FPS)</option>
              </select>
            }
          />

          <SettingRow
            label="Port & Network Binding"
            description="Configure exact port and host scope on the Phone Sync page"
            control={
              <span className="font-mono text-xs text-violet-200">
                {config.phone.networkAccess.toUpperCase()} : {config.phone.port}
              </span>
            }
          />
        </div>
      </SectionCard>

      {/* Application Settings */}
      <SectionCard
        title="Application"
        description={`Configuration file: ${configPath}`}
      >
        <div className="space-y-2.5">
          <SettingRow
            label="Theme"
            description="Dark-first palette preset"
            control={
              <select
                aria-label="Theme"
                value={config.appearance.theme}
                onChange={(e) =>
                  void onUpdateConfig({
                    appearance: { ...config.appearance, theme: e.target.value as ThemePreset },
                  })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                <option value="sakuga-dark">Sakuga Dark</option>
                <option value="midnight-violet">Midnight Violet</option>
                <option value="ame-noir">Ame Noir</option>
              </select>
            }
          />

          <SettingRow
            label="Animation Intensity"
            description="Control Sakuga VFX particle intensity"
            control={
              <select
                aria-label="Animation Intensity"
                value={config.appearance.animationIntensity}
                onChange={(e) =>
                  void onUpdateConfig({
                    appearance: {
                      ...config.appearance,
                      animationIntensity: e.target.value as AnimationIntensity,
                    },
                  })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                <option value="full">Full Sakuga VFX</option>
                <option value="balanced">Balanced</option>
                <option value="reduced">Reduced Motion</option>
              </select>
            }
          />

          <SettingRow
            label="In-App Toast Notifications"
            description="Show Sakuga toast alerts on sync actions and saved changes"
            control={
              <SakugaToggle
                label="Enable notifications"
                checked={config.app.notifications}
                onChange={(checked) =>
                  void onUpdateConfig({
                    app: { ...config.app, notifications: checked },
                  })
                }
              />
            }
          />

          <SettingRow
            label="Logging Level"
            description="Controls verbosity written to syncrgb.log"
            control={
              <select
                aria-label="Logging Level"
                value={config.app.loggingLevel}
                onChange={(e) =>
                  void onUpdateConfig({
                    app: { ...config.app, loggingLevel: e.target.value as LogLevel },
                  })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                <option value="debug">Debug</option>
                <option value="info">Info</option>
                <option value="warn">Warn</option>
                <option value="error">Error</option>
              </select>
            }
          />

          <SettingRow
            label="Log Rotation Limit"
            description="Maximum size per log file and rotated archive count"
            control={
              <div className="flex items-center gap-2">
                <select
                  aria-label="Max Log File Size"
                  value={config.app.maxLogSizeMB}
                  onChange={(e) =>
                    void onUpdateConfig({
                      app: { ...config.app, maxLogSizeMB: Number(e.target.value) },
                    })
                  }
                  className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value={0.5}>0.5 MB</option>
                  <option value={1}>1 MB</option>
                  <option value={2}>2 MB</option>
                  <option value={5}>5 MB</option>
                  <option value={10}>10 MB</option>
                </select>
                <select
                  aria-label="Max Rotated Log Files"
                  value={config.app.maxLogFiles}
                  onChange={(e) =>
                    void onUpdateConfig({
                      app: { ...config.app, maxLogFiles: Number(e.target.value) },
                    })
                  }
                  className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-2.5 py-1.5 text-xs text-white"
                >
                  <option value={1}>1 backup</option>
                  <option value={3}>3 backups</option>
                  <option value={5}>5 backups</option>
                  <option value={10}>10 backups</option>
                </select>
              </div>
            }
          />

          <SettingRow
            label="Reset All Settings"
            description="Restore defaults (Vibrant mode, Launch at Startup off, port 5000)"
            control={
              <SakugaButton
                ref={resetBtnRef}
                variant="secondary"
                compact
                onClick={async () => {
                  await onResetConfig();
                  resetBtnRef.current?.done(1400);
                  showToast('Settings reset to defaults');
                }}
              >
                Reset Settings
              </SakugaButton>
            }
          />
        </div>
      </SectionCard>
    </div>
  );
};
