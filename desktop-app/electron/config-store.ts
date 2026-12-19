import fs from 'fs';
import path from 'path';
import { AppConfig } from './types';

export function createDefaultConfig(): AppConfig {
  return {
    version: 1,
    general: {
      launchAtStartup: false,
      startMinimized: false,
      minimizeToTray: true,
      releaseWindowOnTray: true,
      autoStartKeyboardSync: false,
      autoStartPhoneSync: false,
      startMinimizedAfterLogin: true,
      disableAutoSyncOnStartup: false,
    },
    keyboard: {
      mode: 'vibrant',
      fps: 40,
      smoothing: 0.15,
      threshold: 1,
      monitor: 0,
      brightness: 3,
      backend: 'auto',
      exitColor: '#8f8df7',
      biosApply: false,
      saturation: 1.6,
      gain: 1.45,
      gamma: 1.05,
    },
    phone: {
      port: 5000,
      implementation: 'fast',
      musicMode: false,
      autoStart: false,
      networkAccess: 'lan',
      specificHost: '',
      monitor: 0,
    },
    appearance: {
      theme: 'sakuga-dark',
      animationIntensity: 'full',
      accentColor: '#ff5fa8',
      sidebarCollapsed: false,
    },
    app: {
      notifications: true,
      loggingLevel: 'info',
      maxLogSizeMB: 2,
      maxLogFiles: 3,
    },
    automation: {
      exitColorOnStop: true,
      autoRestartOnCrash: true,
      maxCrashRestarts: 3,
    },
    musicSync: {
      enabled: false,
      autoStart: false,
      audioDevice: 'default',
      effect: 'spectrum',
      sampleRate: 0,
      bufferSize: 1024,
      sensitivity: 1.0,
      noiseGate: 0.015,
      smoothing: 0.25,
      bassSensitivity: 1.2,
      midSensitivity: 1.0,
      trebleSensitivity: 0.9,
      brightness: 100,
      beatSensitivity: 1.3,
      flashDuration: 120,
      minBeatInterval: 180,
      transitionSpeed: 0.35,
      smoothness: 0.65,
      intensity: 1.0,
      baseBrightness: 0.12,
      pulseStrength: 1.0,
      flashIntensity: 1.0,
      primaryColor: '#8b5cf6',
      flashColor: '#f472b6',
      customColor: '#8b5cf6',
      colorPalette: 'neon',
      fps: 35,
      threshold: 2,
      exitColor: '#8f8df7',
      biosApply: false,
    },
  };
}

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeHex(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed === '') return '';
  const clean = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean.toLowerCase() : fallback;
}

export function validateConfig(raw: unknown): AppConfig {
  const def = createDefaultConfig();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, Record<string, unknown>>;

  const g = obj.general ?? {};
  const k = obj.keyboard ?? {};
  const p = obj.phone ?? {};
  const a = obj.appearance ?? {};
  const appCfg = obj.app ?? {};
  const auto = obj.automation ?? {};
  const ms = obj.musicSync ?? {};

  const validEffects = ['bass_pulse', 'beat_flash', 'spectrum', 'smooth_flow'] as const;
  const validPalettes = ['neon', 'sakuga', 'cyber', 'sunset', 'ocean', 'custom'] as const;
  const validBuffers = [256, 512, 1024, 2048, 4096];
  const rawBuffer = Math.round(Number(ms.bufferSize ?? def.musicSync.bufferSize));
  const rawSampleRate = Math.round(Number(ms.sampleRate ?? def.musicSync.sampleRate));
  const validSampleRate =
    rawSampleRate === 0 || (Number.isFinite(rawSampleRate) && rawSampleRate >= 8000 && rawSampleRate <= 192000)
      ? rawSampleRate
      : def.musicSync.sampleRate;

  const brightnessNum = Math.round(clamp(Number(k.brightness ?? def.keyboard.brightness), 0, 3, def.keyboard.brightness));

  return {
    version: 1,
    general: {
      launchAtStartup: Boolean(g.launchAtStartup ?? def.general.launchAtStartup),
      startMinimized: Boolean(g.startMinimized ?? def.general.startMinimized),
      minimizeToTray: Boolean(g.minimizeToTray ?? def.general.minimizeToTray),
      releaseWindowOnTray: Boolean(g.releaseWindowOnTray ?? def.general.releaseWindowOnTray),
      autoStartKeyboardSync: Boolean(g.autoStartKeyboardSync ?? def.general.autoStartKeyboardSync),
      autoStartPhoneSync: Boolean(g.autoStartPhoneSync ?? def.general.autoStartPhoneSync),
      startMinimizedAfterLogin: Boolean(g.startMinimizedAfterLogin ?? def.general.startMinimizedAfterLogin),
      disableAutoSyncOnStartup: Boolean(g.disableAutoSyncOnStartup ?? def.general.disableAutoSyncOnStartup),
    },
    keyboard: {
      mode: k.mode === 'average' ? 'average' : 'vibrant',
      fps: Math.round(clamp(Number(k.fps ?? def.keyboard.fps), 5, 60, def.keyboard.fps)),
      smoothing: Number(clamp(Number(k.smoothing ?? def.keyboard.smoothing), 0.05, 1.0, def.keyboard.smoothing).toFixed(2)),
      threshold: Math.round(clamp(Number(k.threshold ?? def.keyboard.threshold), 0, 30, def.keyboard.threshold)),
      monitor: Math.max(0, Math.round(clamp(Number(k.monitor ?? def.keyboard.monitor), 0, 15, def.keyboard.monitor))),
      brightness: brightnessNum as 0 | 1 | 2 | 3,
      backend: k.backend === 'dxcam' || k.backend === 'mss' ? k.backend : 'auto',
      exitColor: sanitizeHex(k.exitColor, def.keyboard.exitColor),
      biosApply: Boolean(k.biosApply ?? def.keyboard.biosApply),
      saturation: Number(clamp(Number(k.saturation ?? def.keyboard.saturation), 0.5, 3.0, def.keyboard.saturation).toFixed(2)),
      gain: Number(clamp(Number(k.gain ?? def.keyboard.gain), 0.5, 3.0, def.keyboard.gain).toFixed(2)),
      gamma: Number(clamp(Number(k.gamma ?? def.keyboard.gamma), 0.5, 2.5, def.keyboard.gamma).toFixed(2)),
    },
    phone: {
      port: Math.round(clamp(Number(p.port ?? def.phone.port), 1024, 65535, def.phone.port)),
      musicMode: p.musicMode === true,
      implementation: p.implementation === 'standard' ? 'standard' : 'fast',
      autoStart: Boolean(p.autoStart ?? def.phone.autoStart),
      networkAccess:
        p.networkAccess === 'localhost' || p.networkAccess === 'specific'
          ? p.networkAccess
          : 'lan',
      specificHost: typeof p.specificHost === 'string' ? p.specificHost.trim() : '',
      monitor: Math.max(0, Math.round(clamp(Number(p.monitor ?? def.phone.monitor), 0, 15, def.phone.monitor))),
    },
    appearance: {
      theme:
        a.theme === 'midnight-violet' || a.theme === 'ame-noir'
          ? a.theme
          : 'sakuga-dark',
      animationIntensity:
        a.animationIntensity === 'balanced' || a.animationIntensity === 'reduced'
          ? a.animationIntensity
          : 'full',
      accentColor: sanitizeHex(a.accentColor, def.appearance.accentColor) || def.appearance.accentColor,
      sidebarCollapsed: Boolean(a.sidebarCollapsed ?? def.appearance.sidebarCollapsed),
    },
    app: {
      notifications: Boolean(appCfg.notifications ?? def.app.notifications),
      loggingLevel:
        appCfg.loggingLevel === 'debug' ||
        appCfg.loggingLevel === 'warn' ||
        appCfg.loggingLevel === 'error'
          ? appCfg.loggingLevel
          : 'info',
      maxLogSizeMB: Number(
        clamp(Number(appCfg.maxLogSizeMB ?? def.app.maxLogSizeMB), 0.5, 20, def.app.maxLogSizeMB).toFixed(1)
      ),
      maxLogFiles: Math.round(
        clamp(Number(appCfg.maxLogFiles ?? def.app.maxLogFiles), 1, 10, def.app.maxLogFiles)
      ),
    },
    automation: {
      exitColorOnStop: Boolean(auto.exitColorOnStop ?? def.automation.exitColorOnStop),
      autoRestartOnCrash: Boolean(auto.autoRestartOnCrash ?? def.automation.autoRestartOnCrash),
      maxCrashRestarts: Math.round(
        clamp(Number(auto.maxCrashRestarts ?? def.automation.maxCrashRestarts), 0, 10, def.automation.maxCrashRestarts)
      ),
    },
    musicSync: {
      enabled: Boolean(ms.enabled ?? def.musicSync.enabled),
      autoStart: Boolean(ms.autoStart ?? def.musicSync.autoStart),
      audioDevice: typeof ms.audioDevice === 'string' && ms.audioDevice.trim() ? ms.audioDevice.trim() : def.musicSync.audioDevice,
      effect: (validEffects as readonly string[]).includes(String(ms.effect))
        ? (ms.effect as AppConfig['musicSync']['effect'])
        : def.musicSync.effect,
      sampleRate: validSampleRate,
      bufferSize: validBuffers.includes(rawBuffer) ? rawBuffer : def.musicSync.bufferSize,
      sensitivity: Number(clamp(Number(ms.sensitivity ?? def.musicSync.sensitivity), 0.1, 5.0, def.musicSync.sensitivity).toFixed(2)),
      noiseGate: Number(clamp(Number(ms.noiseGate ?? def.musicSync.noiseGate), 0.0, 0.25, def.musicSync.noiseGate).toFixed(3)),
      smoothing: Number(clamp(Number(ms.smoothing ?? def.musicSync.smoothing), 0.0, 0.95, def.musicSync.smoothing).toFixed(2)),
      bassSensitivity: Number(clamp(Number(ms.bassSensitivity ?? def.musicSync.bassSensitivity), 0.1, 4.0, def.musicSync.bassSensitivity).toFixed(2)),
      midSensitivity: Number(clamp(Number(ms.midSensitivity ?? def.musicSync.midSensitivity), 0.1, 4.0, def.musicSync.midSensitivity).toFixed(2)),
      trebleSensitivity: Number(clamp(Number(ms.trebleSensitivity ?? def.musicSync.trebleSensitivity), 0.1, 4.0, def.musicSync.trebleSensitivity).toFixed(2)),
      brightness: Math.round(clamp(Number(ms.brightness ?? def.musicSync.brightness), 5, 100, def.musicSync.brightness)),
      beatSensitivity: Number(clamp(Number(ms.beatSensitivity ?? def.musicSync.beatSensitivity), 0.3, 3.0, def.musicSync.beatSensitivity).toFixed(2)),
      flashDuration: Math.round(clamp(Number(ms.flashDuration ?? def.musicSync.flashDuration), 40, 1000, def.musicSync.flashDuration)),
      minBeatInterval: Math.round(clamp(Number(ms.minBeatInterval ?? def.musicSync.minBeatInterval), 80, 1500, def.musicSync.minBeatInterval)),
      transitionSpeed: Number(clamp(Number(ms.transitionSpeed ?? def.musicSync.transitionSpeed), 0.05, 1.0, def.musicSync.transitionSpeed).toFixed(2)),
      smoothness: Number(clamp(Number(ms.smoothness ?? def.musicSync.smoothness), 0.0, 0.95, def.musicSync.smoothness).toFixed(2)),
      intensity: Number(clamp(Number(ms.intensity ?? def.musicSync.intensity), 0.1, 2.0, def.musicSync.intensity).toFixed(2)),
      baseBrightness: Number(clamp(Number(ms.baseBrightness ?? def.musicSync.baseBrightness), 0.0, 0.8, def.musicSync.baseBrightness).toFixed(2)),
      pulseStrength: Number(clamp(Number(ms.pulseStrength ?? def.musicSync.pulseStrength), 0.2, 2.5, def.musicSync.pulseStrength).toFixed(2)),
      flashIntensity: Number(clamp(Number(ms.flashIntensity ?? def.musicSync.flashIntensity), 0.2, 2.0, def.musicSync.flashIntensity).toFixed(2)),
      primaryColor: sanitizeHex(ms.primaryColor, def.musicSync.primaryColor) || def.musicSync.primaryColor,
      flashColor: sanitizeHex(ms.flashColor, def.musicSync.flashColor) || def.musicSync.flashColor,
      customColor: sanitizeHex(ms.customColor, def.musicSync.customColor) || def.musicSync.customColor,
      colorPalette: (validPalettes as readonly string[]).includes(String(ms.colorPalette))
        ? (ms.colorPalette as AppConfig['musicSync']['colorPalette'])
        : def.musicSync.colorPalette,
      fps: Math.round(clamp(Number(ms.fps ?? def.musicSync.fps), 5, 60, def.musicSync.fps)),
      threshold: Math.round(clamp(Number(ms.threshold ?? def.musicSync.threshold), 0, 40, def.musicSync.threshold)),
      exitColor: sanitizeHex(ms.exitColor, def.musicSync.exitColor),
      biosApply: Boolean(ms.biosApply ?? def.musicSync.biosApply),
    },
  };
}

export class ConfigStore {
  private filePath: string;
  private config: AppConfig;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.filePath = path.join(userDataDir, 'config.json');
    this.config = this.load();
  }

  getPath(): string {
    return this.filePath;
  }

  get(): AppConfig {
    return structuredClone(this.config);
  }

  save(next: AppConfig): AppConfig {
    this.config = validateConfig(next);
    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(this.config, null, 2), 'utf8');
    fs.renameSync(tempPath, this.filePath);
    return this.get();
  }

  update(patch: Partial<AppConfig>): AppConfig {
    const merged: AppConfig = {
      ...this.config,
      ...patch,
      general: { ...this.config.general, ...(patch.general ?? {}) },
      keyboard: { ...this.config.keyboard, ...(patch.keyboard ?? {}) },
      phone: { ...this.config.phone, ...(patch.phone ?? {}) },
      appearance: { ...this.config.appearance, ...(patch.appearance ?? {}) },
      app: { ...this.config.app, ...(patch.app ?? {}) },
      automation: { ...this.config.automation, ...(patch.automation ?? {}) },
      musicSync: { ...this.config.musicSync, ...(patch.musicSync ?? {}) },
    };
    return this.save(merged);
  }

  reset(): AppConfig {
    return this.save(createDefaultConfig());
  }

  private load(): AppConfig {
    try {
      if (!fs.existsSync(this.filePath)) {
        const def = createDefaultConfig();
        fs.writeFileSync(this.filePath, JSON.stringify(def, null, 2), 'utf8');
        return def;
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      const validated = validateConfig(raw);
      return validated;
    } catch {
      const def = createDefaultConfig();
      return def;
    }
  }
}
