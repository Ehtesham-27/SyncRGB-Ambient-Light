import React, { useRef, useState } from 'react';
import { Copy, Keyboard, RefreshCw, Server, Smartphone } from 'lucide-react';
import { QrCodeCanvas } from '../components/sakuga/QrCodeCanvas';
import { SakugaButton, SakugaButtonHandle } from '../components/sakuga/SakugaComponents';
import { useSakugaToast } from '../components/sakuga/ToastContext';
import { PageHeader, SectionCard, StatusBadge } from '../components/ui/SettingRow';
import type {
  AppConfig,
  KeyboardSyncState,
  MusicSyncState,
  NavPage,
  PhoneSyncState,
  PythonEnvironmentStatus,
  SystemStateSnapshot,
} from '../types/ipc';

interface DashboardPageProps {
  snapshot: SystemStateSnapshot | null;
  config: AppConfig;
  keyboard: KeyboardSyncState | null;
  music: MusicSyncState | null;
  phone: PhoneSyncState | null;
  python: PythonEnvironmentStatus | null;
  onNavigate: (page: NavPage) => void;
  onRefreshEnv: () => Promise<PythonEnvironmentStatus | null>;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  snapshot,
  config,
  keyboard,
  music,
  phone,
  python,
  onNavigate,
  onRefreshEnv,
}) => {
  const { showToast } = useSakugaToast();
  const kbStartRef = useRef<SakugaButtonHandle>(null);
  const kbStopRef = useRef<SakugaButtonHandle>(null);
  const [refreshing, setRefreshing] = useState(false);

  const kbStatus = keyboard?.status ?? 'stopped';
  const kbRunning = kbStatus === 'running' || kbStatus === 'starting';
  const musicStatus = music?.status ?? 'stopped';
  const musicRunning = musicStatus === 'running' || musicStatus === 'starting';
  const phoneStatus = phone?.status ?? 'stopped';
  const phoneRunning = phoneStatus === 'running' || phoneStatus === 'starting';

  const liveHex = musicRunning
    ? music?.hex ?? '#000000'
    : kbRunning
      ? keyboard?.hex ?? '#000000'
      : phoneRunning
        ? phone?.currentColor ?? '#000000'
        : '#000000';
  const liveActive = kbRunning || musicRunning || phoneRunning;

  const lastSyncError =
    keyboard?.lastError || music?.lastError || phone?.lastError || python?.hardwareError || python?.error || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="Real-time status for ASUS TUF keyboard synchronization, phone ambient streaming, and Python backend health."
        actions={
          <SakugaButton
            variant="secondary"
            compact
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await onRefreshEnv();
              setRefreshing(false);
              showToast('Hardware and Python environment refreshed');
            }}
          >
            <span className="inline-flex items-center gap-2">
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Status
            </span>
          </SakugaButton>
        }
      />

      {/* Prominent Live Color Preview */}
      <SectionCard glow className="overflow-hidden">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            <div
              className="h-20 w-20 shrink-0 rounded-2xl border-2 border-white/20 transition-colors duration-150"
              style={{
                backgroundColor: liveActive ? liveHex : '#141024',
                boxShadow: liveActive ? `0 0 36px -6px ${liveHex}` : 'none',
              }}
              aria-label={`Live detected color ${liveActive ? liveHex : 'inactive'}`}
            />
            <div>
              <div className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Live Screen Ambient Preview
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="font-mono text-3xl font-bold text-white">
                  {liveActive ? liveHex.toUpperCase() : 'IDLE'}
                </span>
                {musicRunning && music && (
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    RGB({music.rgb[0]}, {music.rgb[1]}, {music.rgb[2]}) · {music.effect}
                  </span>
                )}
                {!musicRunning && kbRunning && keyboard && (
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    RGB({keyboard.rgb[0]}, {keyboard.rgb[1]}, {keyboard.rgb[2]})
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {musicRunning
                  ? `Streaming Music Reactive (${music?.effect}) from ${music?.audioDevice || 'WASAPI loopback'}.`
                  : kbRunning
                    ? `Streaming via ${keyboard?.captureBackend ?? 'capture backend'} in ${keyboard?.mode ?? config.keyboard.mode} mode.`
                    : phoneRunning
                      ? `Streaming via phone server (${phone?.engine ?? 'capture backend'}).`
                      : 'Start Keyboard Sync, Music Sync, or Phone Sync to stream live color.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {musicRunning ? (
              <SakugaButton
                variant="secondary"
                onClick={async () => {
                  await window.syncrgb.stopMusicSync();
                  showToast('Music Sync stopped');
                }}
              >
                Stop Music Sync
              </SakugaButton>
            ) : !kbRunning ? (
              <>
                <SakugaButton
                  ref={kbStartRef}
                  onClick={async () => {
                    const st = await window.syncrgb.startKeyboardSync();
                    if (st.status !== 'error') {
                      kbStartRef.current?.done(1400);
                      showToast('Keyboard Sync started');
                    } else {
                      showToast('Keyboard Sync failed');
                    }
                  }}
                >
                  Start Keyboard
                </SakugaButton>
                <SakugaButton
                  variant="secondary"
                  onClick={() => onNavigate('music')}
                >
                  Music Sync
                </SakugaButton>
              </>
            ) : (
              <SakugaButton
                ref={kbStopRef}
                variant="secondary"
                onClick={async () => {
                  await window.syncrgb.stopKeyboardSync();
                  kbStopRef.current?.done(1200);
                  showToast('Keyboard Sync stopped');
                }}
              >
                Stop Keyboard
              </SakugaButton>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Main Status Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Keyboard Synchronization Card */}
        <SectionCard
          title="Keyboard Synchronization"
          description="Direct ATKACPI hardware stream to ASUS TUF RGB keyboard"
          headerRight={<StatusBadge status={kbStatus} />}
        >
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Mode</div>
              <div className="mt-1 text-sm font-semibold capitalize text-white">
                {keyboard?.mode ?? config.keyboard.mode}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Current FPS</div>
              <div className="mt-1 font-mono text-sm font-semibold text-white">
                {kbRunning ? `${keyboard?.fps.toFixed(1) ?? '0.0'} fps` : '0.0 fps'}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Brightness</div>
              <div className="mt-1 text-sm font-semibold text-white">
                {keyboard?.brightness ?? python?.hardwareBrightness ?? config.keyboard.brightness} / 3
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <span
                className="h-5 w-5 rounded-md border border-white/25"
                style={{ backgroundColor: kbRunning ? keyboard?.hex ?? '#000000' : '#000000' }}
              />
              <span className="font-mono text-xs text-[var(--text-secondary)]">
                {kbRunning ? keyboard?.hex ?? '#000000' : 'Not streaming'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('keyboard')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:text-violet-200"
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              Configure Keyboard
            </button>
          </div>
        </SectionCard>

        {/* Phone Synchronization Card */}
        <SectionCard
          title="Phone Synchronization"
          description="Flask SSE color broadcast for phones and tablets on local network"
          headerRight={<StatusBadge status={phoneStatus} />}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Local IP</div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-white">
                    {phone?.localIp ?? python?.localIps[0] ?? 'Unavailable'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Port</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-white">
                    {phone?.port ?? config.phone.port}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                <div className="text-[11px] text-[var(--text-muted)]">Connection URL</div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs text-violet-200">
                    {phoneRunning && phone?.connectionUrl
                      ? phone.connectionUrl
                      : `http://${python?.localIps[0] ?? 'localhost'}:${config.phone.port}`}
                  </span>
                  <button
                    type="button"
                    aria-label="Copy phone connection URL"
                    onClick={async () => {
                      const url =
                        phoneRunning && phone?.connectionUrl
                          ? phone.connectionUrl
                          : `http://${python?.localIps[0] ?? 'localhost'}:${config.phone.port}`;
                      await navigator.clipboard.writeText(url);
                      showToast('Connection URL copied');
                    }}
                    className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-white/10 hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  Connected Clients:{' '}
                  <strong className="text-white">
                    {phoneRunning ? phone?.connectedClients ?? 0 : 'Server stopped'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('phone')}
                  className="inline-flex items-center gap-1 font-semibold text-violet-300 hover:text-violet-200"
                >
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Manage Server
                </button>
              </div>
            </div>

            {phoneRunning && phone?.connectionUrl ? (
              <div className="flex shrink-0 flex-col items-center">
                <QrCodeCanvas value={phone.connectionUrl} size={118} />
              </div>
            ) : (
              <div className="flex h-[118px] w-[118px] shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-violet-500/30 bg-white/[0.02] p-2 text-center text-[11px] text-[var(--text-muted)]">
                <Server className="mb-1.5 h-5 w-5 text-violet-400/70" aria-hidden="true" />
                Start server to generate live QR
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      {/* System Information Card */}
      <SectionCard
        title="System Information"
        description="Verified runtime state from Python backend probe and Electron main process"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Application Version</div>
            <div className="mt-1 text-sm font-semibold text-white">
              v{snapshot?.appVersion ?? '1.0.0'}{' '}
              <span className="text-xs font-normal text-[var(--text-secondary)]">
                ({snapshot?.isPackaged ? 'Packaged' : 'Development'})
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Python Backend</div>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge
                status={python?.available ? 'ok' : 'error'}
                label={
                  python?.available
                    ? `Python ${python.pythonVersion} (${python.source})`
                    : 'Unavailable'
                }
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Keyboard Controller</div>
            <div className="mt-1 text-xs font-medium text-white">
              {python?.hardwareDetected
                ? python.hardwareInfo
                : python?.hardwareError || 'Hardware not probed'}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <div className="text-[11px] text-[var(--text-muted)]">Screen Capture Backend</div>
            <div className="mt-1 text-sm font-semibold text-white">
              {keyboard?.captureBackend ||
                phone?.engine ||
                (python?.dependencies.dxcam
                  ? 'DXCam ready (MSS fallback)'
                  : python?.dependencies.mss
                    ? 'MSS ready'
                    : 'No capture backend')}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:col-span-2">
            <div className="text-[11px] text-[var(--text-muted)]">Last Synchronization Error</div>
            <div
              className={`mt-1 text-xs font-medium ${
                lastSyncError ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {lastSyncError || 'None recorded in current session'}
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
