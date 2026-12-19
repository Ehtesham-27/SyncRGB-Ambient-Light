export type KeyboardMode = 'vibrant' | 'average';
export type ActiveSyncMode = 'vibrant' | 'average' | 'music';
export type MusicEffect = 'bass_pulse' | 'beat_flash' | 'spectrum' | 'smooth_flow';
export type MusicColorPalette = 'neon' | 'sakuga' | 'cyber' | 'sunset' | 'ocean' | 'custom';
export type CaptureBackend = 'auto' | 'dxcam' | 'mss';
export type PhoneImplementation = 'fast' | 'standard';
export type NetworkAccessMode = 'lan' | 'localhost' | 'specific';
export type ThemePreset = 'sakuga-dark' | 'midnight-violet' | 'ame-noir';
export type AnimationIntensity = 'full' | 'balanced' | 'reduced';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface AppConfig {
  version: number;
  general: {
    launchAtStartup: boolean;
    startMinimized: boolean;
    minimizeToTray: boolean;
    releaseWindowOnTray: boolean;
    autoStartKeyboardSync: boolean;
    autoStartPhoneSync: boolean;
    startMinimizedAfterLogin: boolean;
    disableAutoSyncOnStartup: boolean;
  };
  keyboard: {
    mode: KeyboardMode;
    fps: number;
    smoothing: number;
    threshold: number;
    monitor: number;
    brightness: 0 | 1 | 2 | 3;
    backend: CaptureBackend;
    exitColor: string;
    biosApply: boolean;
    saturation: number;
    gain: number;
    gamma: number;
  };
  phone: {
    port: number;
    implementation: PhoneImplementation;
    musicMode: boolean;
    autoStart: boolean;
    networkAccess: NetworkAccessMode;
    specificHost: string;
    monitor: number;
  };
  appearance: {
    theme: ThemePreset;
    animationIntensity: AnimationIntensity;
    accentColor: string;
    sidebarCollapsed: boolean;
  };
  app: {
    notifications: boolean;
    loggingLevel: LogLevel;
    maxLogSizeMB: number;
    maxLogFiles: number;
  };
  automation: {
    exitColorOnStop: boolean;
    autoRestartOnCrash: boolean;
    maxCrashRestarts: number;
  };
  musicSync: {
    enabled: boolean;
    autoStart: boolean;
    audioDevice: string;
    effect: MusicEffect;
    sampleRate: number;
    bufferSize: number;
    sensitivity: number;
    noiseGate: number;
    smoothing: number;
    bassSensitivity: number;
    midSensitivity: number;
    trebleSensitivity: number;
    brightness: number;
    beatSensitivity: number;
    flashDuration: number;
    minBeatInterval: number;
    transitionSpeed: number;
    smoothness: number;
    intensity: number;
    baseBrightness: number;
    pulseStrength: number;
    flashIntensity: number;
    primaryColor: string;
    flashColor: string;
    customColor: string;
    colorPalette: MusicColorPalette;
    fps: number;
    threshold: number;
    exitColor: string;
    biosApply: boolean;
  };
}

export interface AudioDeviceInfo {
  index: number;
  name: string;
  sampleRate: number;
  channels: number;
  isDefault: boolean;
}

export interface MonitorInfo {
  index: number;
  width: number;
  height: number;
  is_primary: boolean;
}

export interface PythonEnvironmentStatus {
  available: boolean;
  pythonPath: string | null;
  source: 'bundled' | 'venv' | 'system' | 'missing';
  pythonVersion: string | null;
  dependencies: {
    flask: boolean;
    numpy: boolean;
    mss: boolean;
    dxcam: boolean;
    cv2: boolean;
    pyaudiowpatch: boolean;
  };
  hardwareDetected: boolean;
  hardwareInfo: string | null;
  hardwareBrightness: number | null;
  hardwareError: string | null;
  monitors: MonitorInfo[];
  localIps: string[];
  audioDevices: AudioDeviceInfo[];
  audioWasapiAvailable: boolean;
  audioError: string | null;
  error: string | null;
}

export interface KeyboardSyncState {
  status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
  pid: number | null;
  mode: KeyboardMode;
  hex: string;
  rgb: [number, number, number];
  fps: number;
  wps: number;
  writes: number;
  brightness: number | null;
  captureBackend: string | null;
  kbBackend: string | null;
  monitor: number;
  startedAt: number | null;
  restartCount: number;
  lastError: string | null;
}

export interface PhoneSyncState {
  status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
  pid: number | null;
  implementation: PhoneImplementation;
  engine: string | null;
  port: number;
  host: string;
  localIp: string | null;
  availableIps: string[];
  connectionUrl: string | null;
  connectedClients: number;
  clientIps: string[];
  currentColor: string;
  startedAt: number | null;
  lastError: string | null;
}

export interface MusicSyncState {
  vibrantFallback?: boolean;
  status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
  pid: number | null;
  effect: MusicEffect;
  audioDevice: string;
  sampleRate: number;
  channels: number;
  hex: string;
  rgb: [number, number, number];
  bass: number;
  mid: number;
  treble: number;
  overall: number;
  rms: number;
  beat: boolean;
  beatIntensity: number;
  intensity: number;
  kbBackend: string | null;
  startedAt: number | null;
  restartCount: number;
  lastError: string | null;
}

export interface StartupStatus {
  enabled: boolean;
  supported: boolean;
  launchedAtLogin: boolean;
  mechanism: string;
  lastError: string | null;
}

export interface LogEntry {
  id: number;
  timestamp: string;
  level: LogLevel;
  source: 'app' | 'keyboard' | 'music' | 'phone' | 'startup' | 'tray';
  message: string;
}

export interface MemoryProcessStat {
  pid: number;
  role: string;
  workingSetMB: number;
  privateMB: number;
}

export interface MemorySnapshot {
  timestamp: number;
  totalWorkingSetMB: number;
  totalPrivateMB: number;
  processes: MemoryProcessStat[];
  leakWarning: string | null;
  sampleCount: number;
}

export interface SystemStateSnapshot {
  appVersion: string;
  isPackaged: boolean;
  configPath: string;
  logPath: string;
  python: PythonEnvironmentStatus;
  keyboard: KeyboardSyncState;
  music: MusicSyncState;
  phone: PhoneSyncState;
  startup: StartupStatus;
  memory: MemorySnapshot;
}
