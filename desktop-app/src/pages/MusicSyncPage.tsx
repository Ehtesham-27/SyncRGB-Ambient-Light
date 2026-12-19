import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Disc3,
  Music,
  RefreshCw,
  RotateCw,
  Sliders,
  Sparkles,
  Volume2,
  Waves,
  Zap,
} from 'lucide-react';
import {
  SakugaButton,
  SakugaButtonHandle,
  SakugaInput,
  SakugaSlider,
  SakugaTabs,
  SakugaToggle,
} from '../components/sakuga/SakugaComponents';
import { useSakugaToast } from '../components/sakuga/ToastContext';
import { ColorWheelPicker } from '../components/ui/ColorWheelPicker';
import {
  PageHeader,
  SectionCard,
  SettingRow,
  StatusBadge,
} from '../components/ui/SettingRow';
import type {
  ActiveSyncMode,
  AppConfig,
  KeyboardSyncState,
  MusicColorPalette,
  MusicEffect,
  MusicSyncState,
  PythonEnvironmentStatus,
} from '../types/ipc';

interface MusicSyncPageProps {
  config: AppConfig;
  music: MusicSyncState | null;
  keyboard: KeyboardSyncState | null;
  python: PythonEnvironmentStatus | null;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig | null>;
}

interface EffectMeta {
  id: MusicEffect;
  name: string;
  description: string;
  gradient: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}

const EFFECTS: EffectMeta[] = [
  {
    id: 'bass_pulse',
    name: 'Bass Pulse',
    description: 'Drives pulse brightness and drop accents directly from 20-250 Hz sub-bass energy.',
    gradient: 'from-violet-600/70 via-fuchsia-500/60 to-purple-900/70',
    badge: 'Low-End Impact',
    icon: Waves,
  },
  {
    id: 'beat_flash',
    name: 'Beat Flash',
    description: 'Detects adaptive rhythmic onsets to trigger crisp flashes that fade to your base tint.',
    gradient: 'from-pink-500/75 via-rose-500/65 to-violet-800/70',
    badge: 'Onset Bursts',
    icon: Zap,
  },
  {
    id: 'spectrum',
    name: 'Spectrum',
    description: 'Maps Bass, Midrange, and Treble bands onto your selected palette color axes.',
    gradient: 'from-violet-500/75 via-cyan-500/65 to-pink-500/75',
    badge: '3-Band Mix',
    icon: Activity,
  },
  {
    id: 'smooth_flow',
    name: 'Smooth Flow',
    description: 'Fluid color cycling whose speed and radiance respond organically to music dynamics.',
    gradient: 'from-indigo-500/70 via-purple-500/65 to-teal-400/70',
    badge: 'Ambient Fluid',
    icon: Disc3,
  },
];

const PALETTE_SWATCHES: Array<{ id: MusicColorPalette; label: string; colors: [string, string, string] }> = [
  { id: 'neon', label: 'Neon Violet', colors: ['#8b5cf6', '#06b6d4', '#ec4899'] },
  { id: 'sakuga', label: 'Sakuga Bloom', colors: ['#a855f7', '#f472b6', '#f43f5e'] },
  { id: 'cyber', label: 'Cyber Lime', colors: ['#22c55e', '#06b6d4', '#6366f1'] },
  { id: 'sunset', label: 'Anime Sunset', colors: ['#f59e0b', '#fb7185', '#7c3aed'] },
  { id: 'ocean', label: 'Midnight Ocean', colors: ['#2563eb', '#14b8a6', '#38bdf8'] },
];

export const MusicSyncPage: React.FC<MusicSyncPageProps> = ({
  config,
  music,
  keyboard,
  python,
  onUpdateConfig,
}) => {
  const { showToast } = useSakugaToast();
  const startBtnRef = useRef<SakugaButtonHandle>(null);
  const restartBtnRef = useRef<SakugaButtonHandle>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [refreshingDevices, setRefreshingDevices] = useState(false);
  const [devicesOverride, setDevicesOverride] = useState<PythonEnvironmentStatus['audioDevices'] | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advTab, setAdvTab] = useState('audio');

  const ms = config.musicSync;
  const status = music?.status ?? 'stopped';
  const isRunning = status === 'running' || status === 'starting';
  const kbScreenRunning = keyboard?.status === 'running' || keyboard?.status === 'starting';

  const devices = devicesOverride ?? python?.audioDevices ?? [];
  const activeHex = isRunning ? music?.hex || '#8b5cf6' : '#141024';

  const currentMode: ActiveSyncMode = isRunning
    ? 'music'
    : kbScreenRunning
      ? keyboard?.mode === 'average'
        ? 'average'
        : 'vibrant'
      : ms.enabled
        ? 'music'
        : config.keyboard.mode;

  const primaryHexValid = useMemo(() => /^#?[0-9a-fA-F]{6}$/.test(ms.primaryColor.trim()), [ms.primaryColor]);
  const flashHexValid = useMemo(() => /^#?[0-9a-fA-F]{6}$/.test(ms.flashColor.trim()), [ms.flashColor]);

  const updateMusic = async (patch: Partial<AppConfig['musicSync']>) => {
    await onUpdateConfig({
      musicSync: { ...ms, ...patch },
    });
  };

  const refreshDevices = async () => {
    setRefreshingDevices(true);
    const res = await window.syncrgb.listAudioDevices();
    setRefreshingDevices(false);
    setDevicesOverride(res.devices);
    setDeviceError(res.error);
    if (res.error) {
      showToast(`Audio probe: ${res.error}`);
    } else {
      showToast(`Found ${res.devices.length} WASAPI loopback device(s)`);
    }
  };

  const bassPct = isRunning ? Math.round((music?.bass ?? 0) * 100) : 0;
  const midPct = isRunning ? Math.round((music?.mid ?? 0) * 100) : 0;
  const treblePct = isRunning ? Math.round((music?.treble ?? 0) * 100) : 0;
  const overallPct = isRunning ? Math.round((music?.overall ?? 0) * 100) : 0;
  const beatPct = isRunning ? Math.round((music?.beatIntensity ?? 0) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Music Sync"
        subtitle="After 1.5 seconds of silence, Vibrant follows your screen. Playback restores your music effect."
        actions={<StatusBadge status={status} />}
      />

      {/* Active Mode Switcher Strip (Single Controller Guarantee) */}
      <SectionCard
        title="Keyboard Synchronization Mode"
        description="Only one engine controls the ASUS TUF keyboard at a time. Switching stops the previous mode automatically."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {([
            {
              id: 'vibrant' as ActiveSyncMode,
              title: 'Screen: Vibrant (Default)',
              desc: 'Dominant screen accent color capture',
              active: kbScreenRunning && keyboard?.mode === 'vibrant',
            },
            {
              id: 'average' as ActiveSyncMode,
              title: 'Screen: Average',
              desc: 'Mean screen color blend',
              active: kbScreenRunning && keyboard?.mode === 'average',
            },
            {
              id: 'music' as ActiveSyncMode,
              title: 'Music Reactive RGB',
              desc: 'WASAPI loopback FFT & beat detection',
              active: isRunning,
            },
          ]).map((modeOpt) => {
            const highlighted = modeOpt.active || currentMode === modeOpt.id;
            return (
              <button
                key={modeOpt.id}
                type="button"
                disabled={busyAction}
                onClick={async () => {
                  setBusyAction(true);
                  await window.syncrgb.switchSyncMode(modeOpt.id);
                  setBusyAction(false);
                  showToast(
                    modeOpt.id === 'music'
                      ? 'Switched to Music Reactive RGB'
                      : `Switched keyboard to ${modeOpt.id} screen sync`
                  );
                }}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                  modeOpt.active
                    ? 'border-violet-400/70 bg-violet-500/20 shadow-[0_0_20px_-6px_rgba(139,92,246,0.7)]'
                    : highlighted
                      ? 'border-violet-500/35 bg-white/[0.04] hover:border-violet-400/60'
                      : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">{modeOpt.title}</span>
                  {modeOpt.active && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      LIVE
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">{modeOpt.desc}</div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Main Transport + Live Audio Visualization + Keyboard Status */}
      <SectionCard glow>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <div
              className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-2 border-white/20 transition-colors duration-100"
              style={{
                backgroundColor: activeHex,
                boxShadow: isRunning ? `0 0 ${18 + Math.round(beatPct * 0.25)}px -2px ${activeHex}` : 'none',
              }}
            >
              <Music
                className={`h-7 w-7 transition-transform duration-100 ${
                  isRunning ? 'text-white drop-shadow' : 'text-violet-300/60'
                }`}
                style={{
                  transform: isRunning && beatPct > 15 ? `scale(${1 + beatPct / 400})` : 'scale(1)',
                }}
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-white">
                  {isRunning && music?.vibrantFallback
                    ? 'Vibrant screen sync · Waiting for audio'
                    : isRunning
                    ? `Music Sync Active (${EFFECTS.find((e) => e.id === ms.effect)?.name ?? ms.effect})`
                    : 'Music Reactive Stopped'}
                </span>
                {isRunning && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase transition-opacity ${
                      music?.beat
                        ? 'bg-pink-500 text-white shadow-[0_0_12px_rgba(236,72,153,0.9)]'
                        : 'bg-white/10 text-[var(--text-muted)]'
                    }`}
                  >
                    {music?.beat ? 'BEAT' : 'Audio'}
                  </span>
                )}
              </div>

              <div className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                {isRunning
                  ? `${music?.hex.toUpperCase()} · RGB(${music?.rgb.join(', ')}) · ${music?.sampleRate || ms.sampleRate || 48000} Hz · ${music?.channels ?? 2}ch`
                  : python?.dependencies.pyaudiowpatch
                    ? python?.hardwareDetected
                      ? `Ready · WASAPI Loopback · ${python.hardwareInfo}`
                      : `Audio Ready · ${python?.hardwareError || 'Hardware probe pending'}`
                    : 'PyAudioWPatch missing from Python environment'}
              </div>
              <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                Output Device: {isRunning ? music?.audioDevice : ms.audioDevice === 'default' ? 'Windows Default Playback Device [Loopback]' : ms.audioDevice}
              </div>
              {(music?.lastError || deviceError) && (
                <div className="mt-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-200">
                  {music?.lastError || deviceError}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isRunning ? (
              <SakugaButton
                ref={startBtnRef}
                disabled={busyAction || !python?.dependencies.pyaudiowpatch}
                onClick={async () => {
                  setBusyAction(true);
                  const st = await window.syncrgb.startMusicSync();
                  setBusyAction(false);
                  if (st.status !== 'error') {
                    startBtnRef.current?.done(1400);
                    showToast('Music Reactive RGB started');
                  } else {
                    showToast(st.lastError || 'Failed to start Music Sync');
                  }
                }}
              >
                Start Music Sync
              </SakugaButton>
            ) : (
              <>
                <SakugaButton
                  variant="secondary"
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    await window.syncrgb.stopMusicSync();
                    setBusyAction(false);
                    showToast('Music Sync stopped');
                  }}
                >
                  Stop Music Sync
                </SakugaButton>
                <SakugaButton
                  ref={restartBtnRef}
                  disabled={busyAction}
                  onClick={async () => {
                    setBusyAction(true);
                    const st = await window.syncrgb.restartMusicSync();
                    setBusyAction(false);
                    if (st.status !== 'error') {
                      restartBtnRef.current?.done(1400);
                      showToast('Music Sync restarted');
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

        {/* Live FFT Frequency Bars + Telemetry (100% Real Captured Audio Metrics) */}
        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-white/[0.07] pt-5 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-white">
              <span>Live WASAPI Spectrum Analyzer</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                RMS {isRunning ? (music?.rms ?? 0).toFixed(4) : '0.0000'}
              </span>
            </div>

            {([
              { label: 'Bass (20-250 Hz)', pct: bassPct, bar: 'from-violet-600 to-fuchsia-500' },
              { label: 'Midrange (250-4k Hz)', pct: midPct, bar: 'from-cyan-500 to-violet-500' },
              { label: 'Treble (4k-16k Hz)', pct: treblePct, bar: 'from-pink-500 to-rose-400' },
              { label: 'Overall Level', pct: overallPct, bar: 'from-indigo-400 to-pink-400' },
            ]).map((band) => (
              <div key={band.label}>
                <div className="mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>{band.label}</span>
                  <span className="font-mono text-white">{band.pct}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${band.bar} transition-[width] duration-75`}
                    style={{ width: `${band.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="rounded-lg bg-white/[0.03] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Audio Capture</div>
              <div className="mt-1 text-sm font-semibold text-white">
                {isRunning ? 'WASAPI Active' : 'Stopped'}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                No mic required
              </div>
            </div>

            <div className="rounded-lg bg-white/[0.03] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Beat Intensity</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-white">{beatPct}%</span>
                <span
                  className={`h-2.5 w-2.5 rounded-full transition-colors ${
                    beatPct > 35 ? 'bg-pink-400 shadow-[0_0_8px_#f472b6]' : 'bg-white/15'
                  }`}
                />
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Adaptive onset detector
              </div>
            </div>

            <div className="rounded-lg bg-white/[0.03] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Keyboard Hardware</div>
              <div className="mt-1 text-xs font-semibold text-white">
                {python?.hardwareDetected ? 'ATKACPI Connected' : 'Disconnected'}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                Single-zone RGB
              </div>
            </div>

            <div className="rounded-lg bg-white/[0.03] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Current Effect</div>
              <div className="mt-1 text-xs font-semibold text-violet-200">
                {EFFECTS.find((e) => e.id === ms.effect)?.name ?? ms.effect}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Intensity {ms.intensity.toFixed(2)}x ·{' '}
                {ms.colorPalette === 'custom' ? `Custom (${ms.customColor.toUpperCase()})` : ms.colorPalette}
              </div>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 4 Selectable Lighting Effect Cards */}
      <SectionCard
        title="Lighting Effects"
        description="Switch effects instantly without interrupting WASAPI audio capture or reconnecting keyboard hardware."
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {EFFECTS.map((eff) => {
            const Icon = eff.icon;
            const selected = ms.effect === eff.id;
            return (
              <button
                key={eff.id}
                type="button"
                onClick={async () => {
                  await window.syncrgb.setMusicEffect(eff.id);
                  showToast(`Effect active: ${eff.name}`);
                }}
                className={`group relative overflow-hidden rounded-2xl border p-4 text-left transition ${
                  selected
                    ? 'border-violet-400/75 bg-violet-500/15 shadow-[0_0_24px_-6px_rgba(139,92,246,0.75)]'
                    : 'border-white/[0.08] bg-white/[0.02] hover:border-violet-400/40 hover:bg-white/[0.04]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`mb-3 h-2 w-full rounded-full bg-gradient-to-r ${eff.gradient} ${
                    selected && isRunning ? 'opacity-100' : 'opacity-65 group-hover:opacity-90'
                  }`}
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                        selected
                          ? 'border-violet-400/60 bg-violet-500/25 text-white'
                          : 'border-white/10 bg-white/[0.04] text-violet-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">{eff.name}</div>
                      <div className="text-[11px] text-violet-300/80">{eff.badge}</div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                      selected
                        ? 'bg-violet-500/30 text-violet-100 border border-violet-400/50'
                        : 'bg-white/[0.05] text-[var(--text-muted)]'
                    }`}
                  >
                    {selected ? 'Selected' : 'Select'}
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {eff.description}
                </p>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Keyboard Color Wheel Section */}
      <SectionCard
        title="Keyboard Color"
        description="Choose any custom RGB color via the color wheel, HEX/RGB controls, or presets. Applies live to all four music effects without restarting audio capture."
      >
        <ColorWheelPicker
          value={ms.customColor}
          isCustomActive={ms.colorPalette === 'custom'}
          onActivateCustom={() => void window.syncrgb.setMusicColor(ms.customColor, true)}
          onSelectColor={(hex) => {
            void window.syncrgb.setMusicColor(hex, true);
          }}
        />
      </SectionCard>

      {/* Playback Device + Palette + Core Tuning */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="Playback Device & Palette"
          description="Select a Windows WASAPI loopback endpoint and color scheme."
        >
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="music-device-select"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-white"
                >
                  <Volume2 className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                  Windows Playback Source (Loopback)
                </label>
                <button
                  type="button"
                  onClick={() => void refreshDevices()}
                  disabled={refreshingDevices}
                  className="inline-flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-white"
                >
                  <RefreshCw className={`h-3 w-3 ${refreshingDevices ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
              <select
                id="music-device-select"
                value={ms.audioDevice}
                onChange={(e) => {
                  void updateMusic({ audioDevice: e.target.value });
                  showToast('Audio loopback source updated');
                }}
                className="w-full rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
              >
                <option value="default">Windows Default Playback Device (Recommended)</option>
                {devices.map((d) => (
                  <option key={`${d.index}-${d.name}`} value={d.name}>
                    {d.name} ({d.sampleRate} Hz · {d.channels}ch){d.isDefault ? ' [Default]' : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                Captures audio playing through speakers or headphones via Windows WASAPI loopback. No microphone permission needed.
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                Color Palette
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await window.syncrgb.setMusicColor(ms.customColor, true);
                    showToast(`Custom Color active (${ms.customColor.toUpperCase()})`);
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    ms.colorPalette === 'custom'
                      ? 'border-violet-400 bg-violet-500/25 text-white shadow-[0_0_16px_-6px_rgba(139,92,246,0.85)]'
                      : 'border-white/10 bg-white/[0.03] text-[var(--text-secondary)] hover:border-white/25'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/40"
                    style={{ backgroundColor: ms.customColor }}
                  />
                  Custom Color
                </button>
                {PALETTE_SWATCHES.map((pal) => {
                  const active = ms.colorPalette === pal.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => void updateMusic({ colorPalette: pal.id })}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border-violet-400 bg-violet-500/25 text-white'
                          : 'border-white/10 bg-white/[0.03] text-[var(--text-secondary)] hover:border-white/25'
                      }`}
                    >
                      <span className="flex -space-x-1">
                        {pal.colors.map((c) => (
                          <span
                            key={c}
                            className="h-3 w-3 rounded-full border border-black/40"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </span>
                      {pal.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SakugaInput
                label="Primary Color (Bass Pulse)"
                value={ms.primaryColor}
                error={primaryHexValid ? null : 'Use 6-digit hex like #8b5cf6'}
                onInput={(v) => {
                  if (/^#?[0-9a-fA-F]{6}$/.test(v.trim())) {
                    void updateMusic({ primaryColor: v.trim().startsWith('#') ? v.trim() : `#${v.trim()}` });
                  }
                }}
              />
              <SakugaInput
                label="Flash Color (Beat Flash)"
                value={ms.flashColor}
                error={flashHexValid ? null : 'Use 6-digit hex like #f472b6'}
                onInput={(v) => {
                  if (/^#?[0-9a-fA-F]{6}$/.test(v.trim())) {
                    void updateMusic({ flashColor: v.trim().startsWith('#') ? v.trim() : `#${v.trim()}` });
                  }
                }}
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Live Response Tuning"
          description="Changes stream live to the running analyzer without restarting audio capture."
        >
          <div className="space-y-4">
            <SakugaSlider
              label="Music Lighting Brightness"
              min={10}
              max={100}
              step={5}
              unit="%"
              value={ms.brightness}
              onChange={(v) => void updateMusic({ brightness: Math.round(v) })}
            />
            <SakugaSlider
              label="Overall Audio Sensitivity"
              min={0.3}
              max={3.0}
              step={0.1}
              unit="x"
              value={ms.sensitivity}
              onChange={(v) => void updateMusic({ sensitivity: Number(v.toFixed(1)) })}
            />
            <SakugaSlider
              label="Effect Intensity"
              min={0.2}
              max={2.0}
              step={0.1}
              unit="x"
              value={ms.intensity}
              onChange={(v) => void updateMusic({ intensity: Number(v.toFixed(1)) })}
            />
            <SakugaSlider
              label="Beat Sensitivity"
              min={0.4}
              max={2.5}
              step={0.1}
              unit="x"
              value={ms.beatSensitivity}
              onChange={(v) => void updateMusic({ beatSensitivity: Number(v.toFixed(1)) })}
            />
          </div>
        </SectionCard>
      </div>

      {/* Expandable Advanced Settings */}
      <SectionCard
        title="Advanced Audio & Lighting Settings"
        description="Fine-tune FFT buffers, band gains, beat timings, and hardware write throttling."
        headerRight={
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            {advancedOpen ? 'Hide Advanced' : 'Expand Advanced'}
            {advancedOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        }
      >
        {!advancedOpen ? (
          <div className="flex flex-wrap gap-3 text-xs text-[var(--text-muted)]">
            <span>Buffer: {ms.bufferSize} samples</span>
            <span>·</span>
            <span>Rate: {ms.sampleRate === 0 ? 'Auto Native' : `${ms.sampleRate} Hz`}</span>
            <span>·</span>
            <span>Noise Gate: {ms.noiseGate}</span>
            <span>·</span>
            <span>FPS: {ms.fps}</span>
            <span>·</span>
            <span>Flash: {ms.flashDuration} ms</span>
          </div>
        ) : (
          <div className="space-y-5">
            <SakugaTabs
              label="Advanced music settings"
              options={[
                { value: 'audio', label: 'Audio Capture' },
                { value: 'bands', label: 'Frequency & Beat' },
                { value: 'lighting', label: 'Lighting & Hardware' },
              ]}
              value={advTab}
              onChange={(val) => setAdvTab(val)}
            />

            {advTab === 'audio' && (
              <div className="space-y-4">
                <SettingRow
                  label="Sample Rate"
                  description="Auto (0) uses your Windows WASAPI endpoint native rate cleanly"
                  control={
                    <select
                      aria-label="Music sample rate"
                      value={ms.sampleRate}
                      onChange={(e) => void updateMusic({ sampleRate: Number(e.target.value) })}
                      className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
                    >
                      <option value={0}>Auto (Device Native)</option>
                      <option value={44100}>44,100 Hz</option>
                      <option value={48000}>48,000 Hz</option>
                      <option value={96000}>96,000 Hz</option>
                    </select>
                  }
                />
                <SettingRow
                  label="FFT Buffer Size"
                  description="1024 samples gives a balanced ~21 ms latency and clean 46 Hz bass bin resolution"
                  control={
                    <select
                      aria-label="FFT buffer size"
                      value={ms.bufferSize}
                      onChange={(e) => void updateMusic({ bufferSize: Number(e.target.value) })}
                      className="rounded-xl border border-violet-500/35 bg-[#1a1433] px-3 py-2 text-sm text-white"
                    >
                      {[256, 512, 1024, 2048, 4096].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} samples
                        </option>
                      ))}
                    </select>
                  }
                />
                <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                  <SakugaSlider
                    label="Noise Gate Threshold"
                    min={0.0}
                    max={0.12}
                    step={0.005}
                    value={ms.noiseGate}
                    onChange={(v) => void updateMusic({ noiseGate: Number(v.toFixed(3)) })}
                  />
                  <SakugaSlider
                    label="Audio Smoothing"
                    min={0.0}
                    max={0.85}
                    step={0.05}
                    value={ms.smoothing}
                    onChange={(v) => void updateMusic({ smoothing: Number(v.toFixed(2)) })}
                  />
                </div>
              </div>
            )}

            {advTab === 'bands' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <SakugaSlider
                  label="Bass Sensitivity (20-250 Hz)"
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  unit="x"
                  value={ms.bassSensitivity}
                  onChange={(v) => void updateMusic({ bassSensitivity: Number(v.toFixed(1)) })}
                />
                <SakugaSlider
                  label="Midrange Sensitivity (250-4k Hz)"
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  unit="x"
                  value={ms.midSensitivity}
                  onChange={(v) => void updateMusic({ midSensitivity: Number(v.toFixed(1)) })}
                />
                <SakugaSlider
                  label="Treble Sensitivity (4k-16k Hz)"
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  unit="x"
                  value={ms.trebleSensitivity}
                  onChange={(v) => void updateMusic({ trebleSensitivity: Number(v.toFixed(1)) })}
                />
                <SakugaSlider
                  label="Beat Flash Duration"
                  min={50}
                  max={500}
                  step={10}
                  unit="ms"
                  value={ms.flashDuration}
                  onChange={(v) => void updateMusic({ flashDuration: Math.round(v) })}
                />
                <SakugaSlider
                  label="Minimum Beat Interval"
                  min={100}
                  max={600}
                  step={20}
                  unit="ms"
                  value={ms.minBeatInterval}
                  onChange={(v) => void updateMusic({ minBeatInterval: Math.round(v) })}
                />
                <SakugaSlider
                  label="Pulse Strength (Bass Pulse)"
                  min={0.3}
                  max={2.2}
                  step={0.1}
                  unit="x"
                  value={ms.pulseStrength}
                  onChange={(v) => void updateMusic({ pulseStrength: Number(v.toFixed(1)) })}
                />
              </div>
            )}

            {advTab === 'lighting' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <SakugaSlider
                    label="Transition Speed"
                    min={0.05}
                    max={1.0}
                    step={0.05}
                    value={ms.transitionSpeed}
                    onChange={(v) => void updateMusic({ transitionSpeed: Number(v.toFixed(2)) })}
                  />
                  <SakugaSlider
                    label="Smooth Flow Damping"
                    min={0.0}
                    max={0.95}
                    step={0.05}
                    value={ms.smoothness}
                    onChange={(v) => void updateMusic({ smoothness: Number(v.toFixed(2)) })}
                  />
                  <SakugaSlider
                    label="Update Rate (FPS)"
                    min={10}
                    max={60}
                    step={5}
                    unit="fps"
                    value={ms.fps}
                    onChange={(v) => void updateMusic({ fps: Math.round(v) })}
                  />
                  <SakugaSlider
                    label="Color Change Threshold"
                    min={0}
                    max={25}
                    step={1}
                    value={ms.threshold}
                    onChange={(v) => void updateMusic({ threshold: Math.round(v) })}
                  />
                  <SakugaSlider
                    label="Idle Base Brightness"
                    min={0.0}
                    max={0.6}
                    step={0.05}
                    value={ms.baseBrightness}
                    onChange={(v) => void updateMusic({ baseBrightness: Number(v.toFixed(2)) })}
                  />
                  <SakugaSlider
                    label="Flash Burst Intensity"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    unit="x"
                    value={ms.flashIntensity}
                    onChange={(v) => void updateMusic({ flashIntensity: Number(v.toFixed(1)) })}
                  />
                </div>

                <SettingRow
                  label="Auto-start Music Sync on Launch"
                  description="Start Music Reactive RGB automatically when SyncRGB opens (disabled by default)"
                  control={
                    <SakugaToggle
                      label="Auto-start Music Sync"
                      checked={ms.autoStart}
                      onChange={(checked) => void updateMusic({ autoStart: checked })}
                    />
                  }
                />

                <SettingRow
                  label="Apply Colors to ASUS BIOS (0xB4)"
                  description="Only writes volatile RAM when off; keep off during high-FPS music sync to save flash wear"
                  control={
                    <SakugaToggle
                      label="BIOS apply for music"
                      checked={ms.biosApply}
                      onChange={(checked) => void updateMusic({ biosApply: checked })}
                    />
                  }
                />
              </div>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  );
};
