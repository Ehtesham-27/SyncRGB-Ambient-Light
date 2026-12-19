import React, { useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, RotateCw, ShieldAlert } from 'lucide-react';
import { QrCodeCanvas } from '../components/sakuga/QrCodeCanvas';
import {
  SakugaButton,
  SakugaButtonHandle,
  SakugaInput,
  SakugaRadio,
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
  AppConfig,
  NetworkAccessMode,
  PhoneImplementation,
  PhoneSyncState,
  PythonEnvironmentStatus,
} from '../types/ipc';

interface PhoneSyncPageProps {
  config: AppConfig;
  phone: PhoneSyncState | null;
  python: PythonEnvironmentStatus | null;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig | null>;
}

export const PhoneSyncPage: React.FC<PhoneSyncPageProps> = ({
  config,
  phone,
  python,
  onUpdateConfig,
}) => {
  const { showToast } = useSakugaToast();
  const startBtnRef = useRef<SakugaButtonHandle>(null);

  const [portDraft, setPortDraft] = useState(String(config.phone.port));
  const [specificHostDraft, setSpecificHostDraft] = useState(config.phone.specificHost);
  const [busy, setBusy] = useState(false);

  const status = phone?.status ?? 'stopped';
  const isRunning = status === 'running' || status === 'starting';

  const portError = useMemo(() => {
    const n = Number(portDraft);
    if (!Number.isInteger(n) || n < 1024 || n > 65535) {
      return 'Port must be an integer between 1024 and 65535.';
    }
    return null;
  }, [portDraft]);

  const updatePhone = async (patch: Partial<AppConfig['phone']>) => {
    await onUpdateConfig({
      phone: { ...config.phone, ...patch },
    });
  };

  const displayIp =
    config.phone.networkAccess === 'localhost'
      ? '127.0.0.1'
      : config.phone.networkAccess === 'specific' && config.phone.specificHost
        ? config.phone.specificHost
        : phone?.localIp ?? python?.localIps[0] ?? 'localhost';

  const displayUrl =
    isRunning && phone?.connectionUrl
      ? phone.connectionUrl
      : `http://${displayIp}:${config.phone.port}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phone Sync"
        subtitle="Stream screen colors or music effects over Wi-Fi or USB tethering."
        actions={<StatusBadge status={status} />}
      />

      {/* Server Control & QR Card */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <SectionCard
          glow
          title="Phone lighting"
          description="Choose the lighting source before starting the server."
          className="lg:col-span-2"
        >
          <div className="space-y-4">
            <SettingRow
              label="Music mode"
              description={config.phone.musicMode
                ? `Uses ${config.musicSync.effect.replace(/_/g, ' ')} from Music Sync. After 1.5 seconds of silence, Vibrant follows your screen.`
                : 'Follow Windows playback using your Music Sync settings, even with keyboard lighting stopped.'}
              control={
                <SakugaToggle
                  label="Phone music mode"
                  checked={config.phone.musicMode}
                  onChange={async (musicMode) => {
                    await updatePhone({ musicMode });
                    if (isRunning) showToast('Restart the phone server to apply the new mode');
                  }}
                />
              }
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="h-12 w-12 rounded-xl border border-white/20 transition-colors"
                  style={{
                    backgroundColor: isRunning ? phone?.currentColor ?? '#000000' : '#141024',
                  }}
                />
                <div>
                  <div className="text-sm font-semibold text-white">
                    {isRunning
                      ? `Listening on ${phone?.host ?? '0.0.0.0'}:${phone?.port ?? config.phone.port}`
                      : 'Server Offline'}
                  </div>
                  <div className="font-mono text-xs text-[var(--text-secondary)]">
                    {isRunning
                      ? `${phone?.implementation === 'standard' ? 'Standard (15 FPS)' : 'Fast (60 FPS)'} · ${phone?.engine ?? 'Initializing capture'}`
                      : `Configured: ${config.phone.implementation} mode on port ${config.phone.port}`}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!isRunning ? (
                  <SakugaButton
                    ref={startBtnRef}
                    disabled={busy || Boolean(portError)}
                    onClick={async () => {
                      setBusy(true);
                      const st = await window.syncrgb.startPhoneSync();
                      setBusy(false);
                      if (st.status !== 'error') {
                        startBtnRef.current?.done(1400);
                        showToast(`Phone sync server started on port ${config.phone.port}`);
                      } else {
                        showToast('Failed to start server');
                      }
                    }}
                  >
                    Start Server
                  </SakugaButton>
                ) : (
                  <>
                    <SakugaButton
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        await window.syncrgb.stopPhoneSync();
                        setBusy(false);
                        showToast('Phone sync server stopped');
                      }}
                    >
                      Stop
                    </SakugaButton>
                    <SakugaButton
                      disabled={busy || Boolean(portError)}
                      onClick={async () => {
                        setBusy(true);
                        await window.syncrgb.restartPhoneSync();
                        setBusy(false);
                        showToast('Phone sync server restarted');
                      }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <RotateCw className="h-4 w-4" aria-hidden="true" />
                        Restart
                      </span>
                    </SakugaButton>
                  </>
                )}
              </div>
            </div>

            {phone?.lastError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <strong>Server Error:</strong> {phone.lastError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Local Network IP</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  {displayIp}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Server Port</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  {phone?.port ?? config.phone.port}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Connected Clients</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {isRunning ? phone?.connectedClients ?? 0 : '0 (Stopped)'}
                </div>
              </div>
            </div>

            {/* Connection URL Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/25 bg-[#110d20] px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-[var(--text-muted)]">Connection URL</div>
                <div className="truncate font-mono text-sm font-semibold text-violet-200">
                  {displayUrl}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <SakugaButton
                  variant="secondary"
                  compact
                  onClick={async () => {
                    await navigator.clipboard.writeText(displayUrl);
                    showToast('URL copied to clipboard');
                  }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy URL
                  </span>
                </SakugaButton>
                <button
                  type="button"
                  disabled={!isRunning}
                  onClick={() => void window.syncrgb.openExternalUrl(displayUrl)}
                  aria-label="Open phone sync page in local browser"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-violet-500/30 px-3 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/15 disabled:opacity-40"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Preview
                </button>
              </div>
            </div>

            {isRunning && phone && phone.clientIps.length > 0 && (
              <div className="text-xs text-[var(--text-secondary)]">
                Active client IPs:{' '}
                <span className="font-mono text-white">{phone.clientIps.join(', ')}</span>
              </div>
            )}
          </div>
        </SectionCard>

        {/* QR Code & Instructions */}
        <SectionCard
          title="Mobile QR Pairing"
          description="Scan from phone or tablet on the same Wi-Fi or USB tethering subnet."
          className="flex flex-col items-center justify-between text-center"
        >
          <div className="my-2">
            <QrCodeCanvas value={displayUrl} size={172} />
          </div>
          <ol className="mt-3 space-y-1.5 text-left text-xs text-[var(--text-secondary)]">
            <li>1. Connect phone and PC to the same Wi-Fi or USB tethering.</li>
            <li>2. Scan the QR code or open the URL in Chrome/Safari.</li>
            <li>3. Tap &ldquo;Start Sync (Full Screen)&rdquo; to keep the phone awake.</li>
          </ol>
        </SectionCard>
      </div>

      {/* Configuration & Security */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="Server Configuration"
          description="Changes apply on next server start or restart."
        >
          <div className="space-y-4">
            <SettingRow
              label="Server Port"
              description="Local TCP port for HTTP & SSE stream (default 5000)"
              control={
                <SakugaInput
                  label="Server Port"
                  width="120px"
                  value={portDraft}
                  error={portError}
                  onInput={(v) => setPortDraft(v)}
                  onChange={(v) => {
                    const n = Number(v);
                    if (Number.isInteger(n) && n >= 1024 && n <= 65535) {
                      void updatePhone({ port: n });
                      showToast(`Port saved: ${n}`);
                    }
                  }}
                />
              }
            />

            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
              <div className="mb-2 text-sm font-medium text-white">
                Streaming Implementation
              </div>
              <SakugaRadio
                label="Streaming implementation"
                value={config.phone.implementation}
                options={[
                  {
                    value: 'fast',
                    label: 'Fast (server_fast.py) — DXCam / MSS at 60 FPS',
                  },
                  {
                    value: 'standard',
                    label: 'Standard (server.py) — Lightweight 15 FPS fallback',
                  },
                ]}
                onChange={(val) => {
                  const impl: PhoneImplementation =
                    val === 'standard' ? 'standard' : 'fast';
                  void updatePhone({ implementation: impl });
                  showToast(`Implementation set to ${impl}`);
                }}
              />
            </div>

            <SettingRow
              label="Automatic Server Startup"
              description="Start phone sync server automatically when SyncRGB opens"
              control={
                <SakugaToggle
                  label="Auto-start phone sync server"
                  checked={config.phone.autoStart}
                  onChange={(checked) => {
                    void onUpdateConfig({
                      phone: { ...config.phone, autoStart: checked },
                      general: { ...config.general, autoStartPhoneSync: checked },
                    });
                    showToast(
                      checked
                        ? 'Phone server auto-start enabled'
                        : 'Phone server auto-start disabled'
                    );
                  }}
                />
              }
            />
          </div>
        </SectionCard>

        <SectionCard
          title="Network Access & Firewall Security"
          description="Keep binding scoped to your local network. Never disable Windows Firewall globally."
        >
          <div className="space-y-4">
            <SettingRow
              label="Bind Scope"
              description="LAN (0.0.0.0) allows local Wi-Fi devices; Localhost restricts to this PC only."
              control={
                <select
                  aria-label="Network Bind Scope"
                  value={config.phone.networkAccess}
                  onChange={(e) =>
                    void updatePhone({
                      networkAccess: e.target.value as NetworkAccessMode,
                    })
                  }
                  className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white focus:outline-2 focus:outline-violet-400"
                >
                  <option value="lan">Local Network (0.0.0.0)</option>
                  <option value="localhost">Localhost Only (127.0.0.1)</option>
                  <option value="specific">Specific Interface IP</option>
                </select>
              }
            />

            {config.phone.networkAccess === 'specific' && (
              <SettingRow
                label="Interface IPv4"
                description={`Detected IPs: ${python?.localIps.join(', ') || 'none'}`}
                control={
                  <SakugaInput
                    label="Specific Host IP"
                    width="170px"
                    placeholder="192.168.1.50"
                    value={specificHostDraft}
                    onInput={(v) => setSpecificHostDraft(v)}
                    onChange={(v) => void updatePhone({ specificHost: v.trim() })}
                  />
                }
              />
            )}

            <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              <div className="mb-1.5 flex items-center gap-2 font-semibold text-violet-200">
                <ShieldAlert className="h-4 w-4 text-[#ff5fa8]" aria-hidden="true" />
                Windows Firewall Guidance
              </div>
              <p>
                SyncRGB binds locally and never exposes ports to the public internet by default.
                If your phone cannot connect on port{' '}
                <code className="text-white">{config.phone.port}</code>, allow Python or TCP port{' '}
                <code className="text-white">{config.phone.port}</code> on Private networks in
                Windows Defender Firewall (or run{' '}
                <code className="text-white">phone-screen-sync/windows/fix_firewall.bat</code> for
                port 5000).
              </p>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
