import { contextBridge, ipcRenderer } from 'electron';
import type {
  ActiveSyncMode,
  AppConfig,
  AudioDeviceInfo,
  KeyboardSyncState,
  LogEntry,
  MemorySnapshot,
  MusicEffect,
  MusicSyncState,
  PhoneSyncState,
  PythonEnvironmentStatus,
  StartupStatus,
  SystemStateSnapshot,
} from './types';

export interface SyncRGBBridge {
  getSnapshot: () => Promise<SystemStateSnapshot>;
  getConfig: () => Promise<AppConfig>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig>;
  resetConfig: () => Promise<AppConfig>;
  refreshEnvironment: () => Promise<PythonEnvironmentStatus>;

  startKeyboardSync: () => Promise<KeyboardSyncState>;
  stopKeyboardSync: () => Promise<KeyboardSyncState>;
  restartKeyboardSync: () => Promise<KeyboardSyncState>;
  setKeyboardBrightness: (level: number) => Promise<{ ok: boolean; output: string }>;
  testKeyboardHardware: () => Promise<{ ok: boolean; output: string }>;
  setStaticColor: (hex: string) => Promise<{ ok: boolean; output: string }>;

  startMusicSync: () => Promise<MusicSyncState>;
  stopMusicSync: () => Promise<MusicSyncState>;
  restartMusicSync: () => Promise<MusicSyncState>;
  setMusicEffect: (effect: MusicEffect) => Promise<MusicSyncState>;
  setMusicColor: (
    color: string,
    selectCustomPalette?: boolean
  ) => Promise<{ ok: boolean; error?: string; state: MusicSyncState }>;
  listAudioDevices: () => Promise<{ wasapiAvailable: boolean; devices: AudioDeviceInfo[]; error: string | null }>;
  switchSyncMode: (mode: ActiveSyncMode) => Promise<void>;

  startPhoneSync: () => Promise<PhoneSyncState>;
  stopPhoneSync: () => Promise<PhoneSyncState>;
  restartPhoneSync: () => Promise<PhoneSyncState>;

  setStartupEnabled: (enabled: boolean) => Promise<StartupStatus>;

  getLogs: () => Promise<LogEntry[]>;
  clearLogs: () => Promise<void>;
  openLogsFolder: () => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  sampleMemory: () => Promise<MemorySnapshot>;

  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  quitApplication: () => Promise<void>;

  onKeyboardState: (cb: (state: KeyboardSyncState) => void) => () => void;
  onMusicState: (cb: (state: MusicSyncState) => void) => () => void;
  onPhoneState: (cb: (state: PhoneSyncState) => void) => () => void;
  onConfigChanged: (cb: (config: AppConfig) => void) => () => void;
  onStartupChanged: (cb: (status: StartupStatus) => void) => () => void;
  onLogEntry: (cb: (entry: LogEntry) => void) => () => void;
  onMemoryUpdate: (cb: (snapshot: MemorySnapshot) => void) => () => void;
  onVisibilityChanged: (cb: (payload: { hidden: boolean }) => void) => () => void;
}

const bridge: SyncRGBBridge = {
  getSnapshot: () => ipcRenderer.invoke('app:get-snapshot'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateConfig: (patch) => ipcRenderer.invoke('config:update', patch),
  resetConfig: () => ipcRenderer.invoke('config:reset'),
  refreshEnvironment: () => ipcRenderer.invoke('python:refresh'),

  startKeyboardSync: () => ipcRenderer.invoke('keyboard:start'),
  stopKeyboardSync: () => ipcRenderer.invoke('keyboard:stop'),
  restartKeyboardSync: () => ipcRenderer.invoke('keyboard:restart'),
  setKeyboardBrightness: (level) => ipcRenderer.invoke('keyboard:set-brightness', level),
  testKeyboardHardware: () => ipcRenderer.invoke('keyboard:test-hardware'),
  setStaticColor: (hex) => ipcRenderer.invoke('keyboard:set-static-color', hex),

  startMusicSync: () => ipcRenderer.invoke('music:start'),
  stopMusicSync: () => ipcRenderer.invoke('music:stop'),
  restartMusicSync: () => ipcRenderer.invoke('music:restart'),
  setMusicEffect: (effect) => ipcRenderer.invoke('music:set-effect', effect),
  setMusicColor: (color, selectCustomPalette = true) =>
    ipcRenderer.invoke('music:set-color', color, selectCustomPalette),
  listAudioDevices: () => ipcRenderer.invoke('music:list-devices'),
  switchSyncMode: (mode) => ipcRenderer.invoke('mode:switch', mode),

  startPhoneSync: () => ipcRenderer.invoke('phone:start'),
  stopPhoneSync: () => ipcRenderer.invoke('phone:stop'),
  restartPhoneSync: () => ipcRenderer.invoke('phone:restart'),

  setStartupEnabled: (enabled) => ipcRenderer.invoke('startup:set', enabled),

  getLogs: () => ipcRenderer.invoke('logs:get'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  openLogsFolder: () => ipcRenderer.invoke('logs:open-folder'),
  openExternalUrl: (url) => ipcRenderer.invoke('app:open-external', url),
  sampleMemory: () => ipcRenderer.invoke('memory:sample'),

  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  quitApplication: () => ipcRenderer.invoke('app:quit'),

  onKeyboardState: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: KeyboardSyncState) => cb(state);
    ipcRenderer.on('keyboard:state', handler);
    return () => ipcRenderer.removeListener('keyboard:state', handler);
  },
  onMusicState: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: MusicSyncState) => cb(state);
    ipcRenderer.on('music:state', handler);
    return () => ipcRenderer.removeListener('music:state', handler);
  },
  onPhoneState: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: PhoneSyncState) => cb(state);
    ipcRenderer.on('phone:state', handler);
    return () => ipcRenderer.removeListener('phone:state', handler);
  },
  onConfigChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, cfg: AppConfig) => cb(cfg);
    ipcRenderer.on('config:changed', handler);
    return () => ipcRenderer.removeListener('config:changed', handler);
  },
  onStartupChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, status: StartupStatus) => cb(status);
    ipcRenderer.on('startup:changed', handler);
    return () => ipcRenderer.removeListener('startup:changed', handler);
  },
  onLogEntry: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, entry: LogEntry) => cb(entry);
    ipcRenderer.on('logs:entry', handler);
    return () => ipcRenderer.removeListener('logs:entry', handler);
  },
  onMemoryUpdate: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, snap: MemorySnapshot) => cb(snap);
    ipcRenderer.on('memory:update', handler);
    return () => ipcRenderer.removeListener('memory:update', handler);
  },
  onVisibilityChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { hidden: boolean }) => cb(payload);
    ipcRenderer.on('app:visibility', handler);
    return () => ipcRenderer.removeListener('app:visibility', handler);
  },
};

contextBridge.exposeInMainWorld('syncrgb', bridge);
