import React from 'react';
import { FolderOpen, Trash2 } from 'lucide-react';
import {
  SakugaButton,
  SakugaSlider,
  SakugaToggle,
} from '../components/sakuga/SakugaComponents';
import { useSakugaToast } from '../components/sakuga/ToastContext';
import {
  PageHeader,
  SectionCard,
  SettingRow,
  StatusBadge,
} from '../components/ui/SettingRow';
import type { AppConfig, LogEntry, StartupStatus } from '../types/ipc';

interface AutomationPageProps {
  config: AppConfig;
  startup: StartupStatus | null;
  logs: LogEntry[];
  logPath: string;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig | null>;
  onClearLogs: () => Promise<void>;
}

export const AutomationPage: React.FC<AutomationPageProps> = ({
  config,
  startup,
  logs,
  logPath,
  onUpdateConfig,
  onClearLogs,
}) => {
  const { showToast } = useSakugaToast();

  const updateAuto = (patch: Partial<AppConfig['automation']>) =>
    onUpdateConfig({ automation: { ...config.automation, ...patch } });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automation & Logs"
        subtitle="Configure startup automation, crash recovery, exit behavior, and inspect live backend logs."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="Login & Startup Pipeline"
          description="What runs automatically when Windows logs in."
          headerRight={
            <StatusBadge
              status={startup?.enabled ? 'ok' : 'stopped'}
              label={startup?.enabled ? 'Startup On' : 'Startup Off'}
            />
          }
        >
          <div className="space-y-2.5">
            <SettingRow
              label="Windows Login Startup"
              description={startup?.mechanism ?? 'Windows HKCU Run'}
              control={
                <SakugaToggle
                  label="Windows login startup"
                  checked={config.general.launchAtStartup}
                  onChange={async (checked) => {
                    const st = await window.syncrgb.setStartupEnabled(checked);
                    showToast(
                      st.enabled
                        ? 'Startup enabled'
                        : 'Startup disabled'
                    );
                  }}
                />
              }
            />

            <SettingRow
              label="Auto-Start Keyboard Sync (Vibrant Default)"
              description="Runs keyboard_sync.py automatically on launch unless paused"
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
              label="Auto-Start Phone Sync"
              description="Runs Flask phone server automatically on launch"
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
              label="Pause All Auto-Sync"
              description="Keep app startup active without launching sync processes"
              control={
                <SakugaToggle
                  label="Pause auto-sync on startup"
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

        <SectionCard
          title="Resilience & Exit Rules"
          description="Automatic recovery and hardware cleanup when stopping."
        >
          <div className="space-y-3">
            <SettingRow
              label="Apply Exit Color on Stop"
              description={`Sends --exit-color (${config.keyboard.exitColor || 'none'}) when keyboard sync stops`}
              control={
                <SakugaToggle
                  label="Apply exit color on stop"
                  checked={config.automation.exitColorOnStop}
                  onChange={(checked) => void updateAuto({ exitColorOnStop: checked })}
                />
              }
            />

            <SettingRow
              label="Auto-Restart on Process Crash"
              description="Automatically recovers keyboard_sync.py if the capture backend exits unexpectedly"
              control={
                <SakugaToggle
                  label="Auto-restart on crash"
                  checked={config.automation.autoRestartOnCrash}
                  onChange={(checked) => void updateAuto({ autoRestartOnCrash: checked })}
                />
              }
            />

            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
              <div className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                <span>Maximum Crash Restarts</span>
                <span className="font-mono text-white">
                  {config.automation.maxCrashRestarts}
                </span>
              </div>
              <div className="pt-4">
                <SakugaSlider
                  label="Max crash restarts"
                  min={0}
                  max={10}
                  step={1}
                  unit=""
                  disabled={!config.automation.autoRestartOnCrash}
                  value={config.automation.maxCrashRestarts}
                  onChange={(v) => void updateAuto({ maxCrashRestarts: Math.round(v) })}
                />
              </div>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* Live Application Logs */}
      <SectionCard
        title="Application & Backend Logs"
        description={`Log file: ${logPath}`}
        headerRight={
          <div className="flex items-center gap-2">
            <SakugaButton
              variant="secondary"
              compact
              onClick={() => void window.syncrgb.openLogsFolder()}
            >
              <span className="inline-flex items-center gap-1.5">
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Open Folder
              </span>
            </SakugaButton>
            <SakugaButton
              variant="secondary"
              compact
              onClick={async () => {
                await onClearLogs();
                showToast('In-app log buffer cleared');
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </span>
            </SakugaButton>
          </div>
        }
      >
        {logs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-[var(--text-muted)]">
            No log entries recorded yet at the current log level ({config.app.loggingLevel}).
          </div>
        ) : (
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#0a0812] p-3 font-mono text-xs">
            {logs
              .slice()
              .reverse()
              .map((entry) => {
                const levelColor =
                  entry.level === 'error'
                    ? 'text-rose-400'
                    : entry.level === 'warn'
                      ? 'text-amber-300'
                      : entry.level === 'debug'
                        ? 'text-slate-400'
                        : 'text-violet-300';
                return (
                  <div key={entry.id} className="flex gap-2 leading-relaxed">
                    <span className="shrink-0 text-slate-500">
                      {entry.timestamp.slice(11, 19)}
                    </span>
                    <span className={`w-12 shrink-0 uppercase ${levelColor}`}>
                      {entry.level}
                    </span>
                    <span className="w-18 shrink-0 text-fuchsia-300">[{entry.source}]</span>
                    <span className="min-w-0 break-all text-slate-200">{entry.message}</span>
                  </div>
                );
              })}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
