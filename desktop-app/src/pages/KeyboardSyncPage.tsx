import React, { useMemo, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import {
  SakugaButton,
  SakugaButtonHandle,
  SakugaInput,
  SakugaRadio,
  SakugaSlider,
  SakugaToggle,
  SakugaTooltip,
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
  CaptureBackend,
  KeyboardMode,
  KeyboardSyncState,
  MusicSyncState,
  PythonEnvironmentStatus,
} from '../types/ipc';

interface KeyboardSyncPageProps {
  config: AppConfig;
  keyboard: KeyboardSyncState | null;
  music: MusicSyncState | null;
  python: PythonEnvironmentStatus | null;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig | null>;
}

export const KeyboardSyncPage: React.FC<KeyboardSyncPageProps> = ({
  config,
  keyboard,
  music,
  python,
  onUpdateConfig,
}) => {
  const { showToast } = useSakugaToast();
  const startBtnRef = useRef<SakugaButtonHandle>(null);
  const restartBtnRef = useRef<SakugaButtonHandle>(null);

  const [exitColorDraft, setExitColorDraft] = useState(config.keyboard.exitColor);
  const [staticHex, setStaticHex] = useState('#8b5cf6');
  const [busyAction, setBusyAction] = useState(false);

  const status = keyboard?.status ?? 'stopped';
  const isRunning = status === 'running' || status === 'starting';
  const musicRunning = music?.status === 'running' || music?.status === 'starting';

  const exitColorError = useMemo(() => {
    const trimmed = exitColorDraft.trim();
    if (trimmed === '') return null;
    return /^#?[0-9a-fA-F]{6}$/.test(trimmed)
      ? null
      : 'Use 6-digit hex like #8f8df7 or leave empty.';
  }, [exitColorDraft]);

  const staticHexError = useMemo(() => {
    return /^#?[0-9a-fA-F]{6}$/.test(staticHex.trim())
      ? null
      : 'Enter a valid 6-digit hex color (e.g. #ff5fa8).';
  }, [staticHex]);

  const monitors = python?.monitors?.length
    ? python.monitors
    : [{ index: 0, width: 1920, height: 1080, is_primary: true }];

  const updateKb = async (patch: Partial<AppConfig['keyboard']>) => {
    await onUpdateConfig({
      keyboard: { ...config.keyboard, ...patch },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Keyboard Sync"
        subtitle="Control ASUS TUF ATKACPI keyboard synchronization, detection mode, and capture tuning."
        actions={<StatusBadge status={status} />}
      />

      {/* Live Preview & Transport Controls */}
      <SectionCard glow>
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div
              className="h-16 w-16 shrink-0 rounded-2xl border-2 border-white/20 transition-colors duration-150"
              style={{
                backgroundColor: isRunning ? keyboard?.hex ?? '#000000' : '#141024',
                boxShadow: isRunning ? `0 0 28px -4px ${keyboard?.hex ?? '#8b5cf6'}` : 'none',
              }}
            />
            <div>
              <div className="text-sm font-semibold text-white">
                {isRunning ? `Syncing (${keyboard?.mode})` : 'Synchronization Stopped'}
              </div>
              <div className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">
                {isRunning
                  ? `${keyboard?.hex} · ${keyboard?.fps.toFixed(1)} fps · ${keyboard?.wps.toFixed(1)} writes/s · ${keyboard?.captureBackend ?? 'Capture'}`
                  : python?.hardwareDetected
                    ? `Ready: ${python.hardwareInfo}`
                    : python?.hardwareError || 'Hardware probe pending'}
              </div>
              {keyboard?.lastError && (
                <div className="mt-1 text-xs text-rose-300">{keyboard.lastError}</div>
              )}
              {musicRunning && !isRunning && (
                <div className="mt-1 text-xs text-violet-300">
                  Music Reactive RGB ({music?.effect}) is currently using the keyboard. Starting Screen Sync will cleanly switch modes.
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isRunning ? (
              <SakugaButton
                ref={startBtnRef}
                disabled={busyAction}
                onClick={async () => {
                  setBusyAction(true);
                  const st = await window.syncrgb.startKeyboardSync();
                  setBusyAction(false);
                  if (st.status !== 'error') {
                    startBtnRef.current?.done(1400);
                    showToast(`Started in ${config.keyboard.mode} mode`);
                  } else {
                    showToast('Failed to start Keyboard Sync');
                  }
                }}
              >
                Start Sync
              </SakugaButton>
            ) : (
              <>
                <SakugaButton
                  variant="secondary"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    await window.syncrgb.stopKeyboardSync();
                    setBusyAction(false);
                    showToast('Keyboard Sync stopped');
                  }}
                >
                  Stop
                </SakugaButton>
                <SakugaButton
                  ref={restartBtnRef}
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    const st = await window.syncrgb.restartKeyboardSync();
                    setBusyAction(false);
                    if (st.status !== 'error') {
                      restartBtnRef.current?.done(1400);
                      showToast('Keyboard Sync restarted with current settings');
                    }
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
      </SectionCard>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Detection Mode */}
        <SectionCard
          title="Color Detection Mode"
          description="Vibrant (default) picks the dominant chromatic accent; Average blends the entire cropped frame."
        >
          <SakugaRadio
            label="Color detection mode"
            value={config.keyboard.mode}
            options={[
              {
                value: 'vibrant',
                label: 'Vibrant (Default) — Dominant accent hue, ignores grey/black bars',
              },
              {
                value: 'average',
                label: 'Average — Mean screen RGB across cropped display region',
              },
            ]}
            onChange={async (val) => {
              const mode: KeyboardMode = val === 'average' ? 'average' : 'vibrant';
              await updateKb({ mode });
              showToast(`Mode saved: ${mode}${isRunning ? ' (Restart to apply)' : ''}`);
            }}
          />
          {isRunning && keyboard?.mode !== config.keyboard.mode && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <span>Mode changed to {config.keyboard.mode}. Restart sync to apply live.</span>
              <button
                type="button"
                onClick={() => void window.syncrgb.restartKeyboardSync()}
                className="font-semibold underline hover:text-white"
              >
                Apply Now
              </button>
            </div>
          )}
        </SectionCard>

        {/* Direct Hardware Controls */}
        <SectionCard
          title="Direct Hardware Control"
          description="Instant ATKACPI commands via tuf_keyboard.py (safe while stopped)."
        >
          <div className="space-y-4">
            <div className="pt-2">
              <div className="mb-1 text-xs font-medium text-[var(--text-secondary)]">
                Keyboard Backlight Brightness (0 = Off, 3 = Max)
              </div>
              <SakugaSlider
                label="Keyboard brightness"
                min={0}
                max={3}
                step={1}
                unit="/3"
                value={config.keyboard.brightness}
                onChange={async (val) => {
                  const lvl = Math.max(0, Math.min(3, Math.round(val))) as 0 | 1 | 2 | 3;
                  const res = await window.syncrgb.setKeyboardBrightness(lvl);
                  if (res.ok) {
                    showToast(`Brightness set to ${lvl}/3`);
                  } else {
                    showToast('Brightness command failed');
                  }
                }}
              />
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t border-white/[0.06] pt-3">
              <div className="min-w-[160px] flex-1">
                <SakugaInput
                  label="Static Color"
                  value={staticHex}
                  placeholder="#8b5cf6"
                  error={staticHexError}
                  onInput={(v) => setStaticHex(v)}
                />
              </div>
              <SakugaButton
                variant="secondary"
                compact
                disabled={Boolean(staticHexError) || isRunning}
                onClick={async () => {
                  const res = await window.syncrgb.setStaticColor(staticHex);
                  showToast(res.ok ? `Static color ${staticHex} applied` : 'Failed to apply color');
                }}
              >
                Set Static
              </SakugaButton>
              <SakugaButton
                variant="secondary"
                compact
                disabled={isRunning}
                onClick={async () => {
                  showToast('Running hardware RGB test cycle...');
                  const res = await window.syncrgb.testKeyboardHardware();
                  showToast(res.ok ? 'Hardware test passed' : 'Hardware test failed');
                }}
              >
                Test Cycle
              </SakugaButton>
            </div>
            {isRunning && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Stop live sync before running static color or hardware test cycles.
              </p>
            )}
          </div>
        </SectionCard>
      </div>

      {/* Advanced Capture & Smoothing Settings */}
      <SectionCard
        title="Advanced Synchronization Parameters"
        description="Mapped directly to keyboard_sync.py CLI arguments. Restart sync after changing parameters while running."
        headerRight={
          isRunning ? (
            <SakugaButton
              compact
              variant="secondary"
              onClick={async () => {
                await window.syncrgb.restartKeyboardSync();
                showToast('Restarted with updated parameters');
              }}
            >
              Restart & Apply
            </SakugaButton>
          ) : undefined
        }
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
              <span>Target Capture FPS (--fps)</span>
              <span className="font-mono text-white">{config.keyboard.fps} fps</span>
            </div>
            <div className="pt-4">
              <SakugaSlider
                label="Target FPS"
                min={5}
                max={60}
                step={1}
                unit=" fps"
                value={config.keyboard.fps}
                onChange={(v) => void updateKb({ fps: Math.round(v) })}
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
              <span>Color Smoothing (--smoothing)</span>
              <span className="font-mono text-white">{config.keyboard.smoothing.toFixed(2)}</span>
            </div>
            <div className="pt-4">
              <SakugaSlider
                label="Smoothing"
                min={0.05}
                max={1.0}
                step={0.05}
                unit=""
                value={config.keyboard.smoothing}
                onChange={(v) => void updateKb({ smoothing: Number(v.toFixed(2)) })}
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
              <span>Update Threshold (--threshold)</span>
              <span className="font-mono text-white">{config.keyboard.threshold}</span>
            </div>
            <div className="pt-4">
              <SakugaSlider
                label="Threshold"
                min={0}
                max={25}
                step={1}
                unit=""
                value={config.keyboard.threshold}
                onChange={(v) => void updateKb({ threshold: Math.round(v) })}
              />
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
              <span>Saturation Boost (--saturation)</span>
              <span className="font-mono text-white">{config.keyboard.saturation.toFixed(2)}x</span>
            </div>
            <div className="pt-4">
              <SakugaSlider
                label="Saturation"
                min={0.5}
                max={3.0}
                step={0.1}
                unit="x"
                value={config.keyboard.saturation}
                onChange={(v) => void updateKb({ saturation: Number(v.toFixed(2)) })}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <SettingRow
            label="Monitor Selection (--monitor)"
            description="Display captured for ambient color extraction"
            control={
              <select
                aria-label="Monitor Selection"
                value={config.keyboard.monitor}
                onChange={(e) => void updateKb({ monitor: Number(e.target.value) })}
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white focus:outline-2 focus:outline-violet-400"
              >
                {monitors.map((m) => (
                  <option key={m.index} value={m.index}>
                    Monitor {m.index} ({m.width}×{m.height}
                    {m.is_primary ? ' - Primary' : ''})
                  </option>
                ))}
              </select>
            }
          />

          <SettingRow
            label="Capture Backend (--backend)"
            description="Auto prefers DXCam Desktop Duplication and falls back to MSS"
            control={
              <select
                aria-label="Capture Backend"
                value={config.keyboard.backend}
                onChange={(e) =>
                  void updateKb({ backend: e.target.value as CaptureBackend })
                }
                className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white focus:outline-2 focus:outline-violet-400"
              >
                <option value="auto">Auto (DXCam → MSS)</option>
                <option value="dxcam">DXCam (Windows Desktop Duplication)</option>
                <option value="mss">MSS (Cross-platform GDI)</option>
              </select>
            }
          />

          <SettingRow
            label="Exit Color (--exit-color)"
            description="Static color applied when synchronization stops gracefully"
            control={
              <div className="flex items-center gap-2">
                <SakugaInput
                  label="Exit color hex"
                  width="140px"
                  placeholder="#8f8df7"
                  value={exitColorDraft}
                  error={exitColorError}
                  onInput={(v) => setExitColorDraft(v)}
                  onChange={(v) => {
                    const clean = v.trim();
                    if (clean === '' || /^#?[0-9a-fA-F]{6}$/.test(clean)) {
                      const normalized =
                        clean === '' ? '' : clean.startsWith('#') ? clean : `#${clean}`;
                      setExitColorDraft(normalized);
                      void updateKb({ exitColor: normalized });
                    }
                  }}
                />
              </div>
            }
          />

          <SettingRow
            label="BIOS Apply Mode (--bios-apply)"
            description="Uses 0xB4 NVRAM writes instead of 0xB3 volatile RAM. Enable only if your TUF BIOS ignores 0xB3."
            control={
              <div className="flex items-center gap-2">
                <SakugaTooltip
                  text="0xB3 updates volatile EC RAM safely at high FPS. Only enable 0xB4 if keys never change under 0xB3."
                  label="BIOS Apply Warning"
                >
                  !
                </SakugaTooltip>
                <SakugaToggle
                  label="Enable BIOS apply mode"
                  checked={config.keyboard.biosApply}
                  onChange={(checked) => {
                    void updateKb({ biosApply: checked });
                    showToast(
                      checked
                        ? 'BIOS Apply (0xB4) enabled'
                        : 'Volatile RAM (0xB3) restored'
                    );
                  }}
                />
              </div>
            }
          />
        </div>
      </SectionCard>
    </div>
  );
};
