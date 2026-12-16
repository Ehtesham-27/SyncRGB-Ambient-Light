import React, { useState } from 'react';
import { ExternalLink, Power, RefreshCw } from 'lucide-react';
import { SakugaButton } from '../components/sakuga/SakugaComponents';
import { PageHeader, SectionCard, StatusBadge } from '../components/ui/SettingRow';
import type { MemorySnapshot, PythonEnvironmentStatus, SystemStateSnapshot } from '../types/ipc';

interface AboutPageProps {
  snapshot: SystemStateSnapshot | null;
  python: PythonEnvironmentStatus | null;
  memory: MemorySnapshot | null;
  onSampleMemory: () => Promise<MemorySnapshot | null>;
}

export const AboutPage: React.FC<AboutPageProps> = ({
  snapshot,
  python,
  memory,
  onSampleMemory,
}) => {
  const [sampling, setSampling] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader
        title="About SyncRGB Control Center"
        subtitle="Windows desktop control center wrapping the SyncRGB-Ambient-Light Python hardware & SSE backends."
        actions={
          <SakugaButton
            variant="secondary"
            compact
            onClick={() => void window.syncrgb.quitApplication()}
          >
            <span className="inline-flex items-center gap-1.5">
              <Power className="h-3.5 w-3.5" aria-hidden="true" />
              Quit Application
            </span>
          </SakugaButton>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard title="Application & Stack" glow>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between border-b border-white/[0.06] pb-2">
              <dt className="text-[var(--text-secondary)]">Version</dt>
              <dd className="font-mono font-semibold text-white">
                v{snapshot?.appVersion ?? '1.0.0'}
              </dd>
            </div>
            <div className="flex justify-between border-b border-white/[0.06] pb-2">
              <dt className="text-[var(--text-secondary)]">Desktop Shell</dt>
              <dd className="text-white">Electron + React + TypeScript + Tailwind CSS</dd>
            </div>
            <div className="flex justify-between border-b border-white/[0.06] pb-2">
              <dt className="text-[var(--text-secondary)]">UI Effects Library</dt>
              <dd className="text-white">Sakuga VFX (11 official Web Components)</dd>
            </div>
            <div className="flex justify-between border-b border-white/[0.06] pb-2">
              <dt className="text-[var(--text-secondary)]">Keyboard Backend</dt>
              <dd className="text-white">asus-keyboard-sync (ATKACPI 0xB3 / 0xB4)</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">Phone Streaming Backend</dt>
              <dd className="text-white">phone-screen-sync (Flask SSE)</dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() =>
                void window.syncrgb.openExternalUrl(
                  'https://github.com/finktheartist/sakuga-vfx'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
            >
              Sakuga VFX GitHub
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() =>
                void window.syncrgb.openExternalUrl(
                  'https://sakuga-vfx.vercel.app/gallery/'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
            >
              Sakuga VFX Gallery
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </SectionCard>

        <SectionCard title="Python Environment Diagnostics">
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Runtime Source</span>
              <StatusBadge
                status={python?.available ? 'ok' : 'error'}
                label={
                  python?.available
                    ? `${python.source} (${python.pythonVersion})`
                    : 'Missing'
                }
              />
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 font-mono text-[11px] break-all text-slate-300">
              {python?.pythonPath ?? 'No Python executable resolved'}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
              {python &&
                Object.entries(python.dependencies).map(([pkg, installed]) => (
                  <div
                    key={pkg}
                    className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2"
                  >
                    <span className="font-mono text-white">{pkg}</span>
                    <StatusBadge
                      status={installed ? 'ok' : 'warn'}
                      label={installed ? 'OK' : 'No'}
                    />
                  </div>
                ))}
            </div>
          </div>
        </SectionCard>
      </div>

      {/* Live Memory & Leak Monitor */}
      <SectionCard
        title="Memory & Resource Monitor"
        description="Per-process Working Set and Private Commit memory measured by Electron Main (app.getAppMetrics + Win32 process telemetry)."
        headerRight={
          <div className="flex items-center gap-2">
            <StatusBadge
              status={memory?.leakWarning ? 'warn' : 'ok'}
              label={memory?.leakWarning ? 'Growth Detected' : 'Memory Stable'}
            />
            <SakugaButton
              variant="secondary"
              compact
              disabled={sampling}
              onClick={async () => {
                setSampling(true);
                await onSampleMemory();
                setSampling(false);
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw
                  className={`h-3.5 w-3.5 ${sampling ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Sample Now
              </span>
            </SakugaButton>
          </div>
        }
      >
        {memory ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Total Working Set</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {memory.totalWorkingSetMB.toFixed(1)} MB
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Total Private Commit</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {memory.totalPrivateMB.toFixed(1)} MB
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Active Processes</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">
                  {memory.processes.length} (samples: {memory.sampleCount})
                </div>
              </div>
            </div>

            {memory.leakWarning && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                {memory.leakWarning}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] bg-white/[0.02] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Process Role</th>
                    <th className="px-3 py-2 font-semibold">PID</th>
                    <th className="px-3 py-2 text-right font-semibold">Working Set</th>
                    <th className="px-3 py-2 text-right font-semibold">Private Commit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {memory.processes.map((proc) => (
                    <tr key={`${proc.role}-${proc.pid}`} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-medium text-white">{proc.role}</td>
                      <td className="px-3 py-2 font-mono text-[var(--text-secondary)]">
                        {proc.pid}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-violet-200">
                        {proc.workingSetMB.toFixed(2)} MB
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text-secondary)]">
                        {proc.privateMB.toFixed(2)} MB
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="text-xs text-[var(--text-muted)]">
            Waiting for initial memory sample...
          </div>
        )}
      </SectionCard>
    </div>
  );
};
