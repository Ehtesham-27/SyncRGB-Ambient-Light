import { BrowserWindow, app, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { ConfigStore } from './config-store';
import { AppLogger } from './logger';
import { MemoryMonitor } from './memory-monitor';
import { ProcessManager } from './process-manager';
import {
  BackendPaths,
  listAudioDevices,
  probePythonEnvironment,
  resolveBackendPaths,
  resolvePythonExecutable,
  runHardwareAction,
} from './python-runtime';
import { StartupManager } from './startup-manager';
import { TrayManager } from './tray-manager';
import { ActiveSyncMode, AppConfig, MusicEffect, PythonEnvironmentStatus } from './types';

// Keep Chromium V8 heap compact for background tray operation.
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=128');

let mainWindow: BrowserWindow | null = null;
let trayReleaseTimer: NodeJS.Timeout | null = null;
let isQuitting = false;
let logger: AppLogger;
let configStore: ConfigStore;
let startupManager: StartupManager;
let processManager: ProcessManager;
let trayManager: TrayManager;
let memoryMonitor: MemoryMonitor;
let backendPaths: BackendPaths;
let pythonResolution: { pythonPath: string | null; source: PythonEnvironmentStatus['source'] };
let pythonStatus: PythonEnvironmentStatus;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

function getIconPath(): string {
  const candidates = [
    path.join(process.resourcesPath, 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[1];
}

function isWindowInteractive(): boolean {
  return Boolean(
    mainWindow &&
      !mainWindow.isDestroyed() &&
      mainWindow.isVisible() &&
      !mainWindow.isMinimized()
  );
}

function sendToRenderer(channel: string, payload: unknown, forceWhenHidden = false): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!forceWhenHidden && !isWindowInteractive()) return;
  mainWindow.webContents.send(channel, payload);
}

function cancelPendingWindowRelease(): void {
  if (trayReleaseTimer) {
    clearTimeout(trayReleaseTimer);
    trayReleaseTimer = null;
  }
}

function scheduleWindowReleaseIfConfigured(): void {
  cancelPendingWindowRelease();
  const cfg = configStore.get();
  if (!cfg.general.releaseWindowOnTray || isQuitting) return;
  // Release Renderer & GPU processes after hiding to tray so only Electron Main + Python syncs stay resident.
  trayReleaseTimer = setTimeout(() => {
    trayReleaseTimer = null;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible() && !isQuitting) {
      mainWindow.destroy();
      mainWindow = null;
      logger.info('tray', 'Released hidden renderer/GPU window resources while in tray.');
    }
  }, 1500);
}

function enterBackgroundMode(): void {
  sendToRenderer('app:visibility', { hidden: true }, true);
  memoryMonitor?.setIntervalMs(60000);
}

function exitBackgroundMode(): void {
  cancelPendingWindowRelease();
  memoryMonitor?.setIntervalMs(8000);
  sendToRenderer('app:visibility', { hidden: false }, true);
  if (processManager) {
    sendToRenderer('keyboard:state', processManager.getKeyboardState(), true);
    sendToRenderer('music:state', processManager.getMusicState(), true);
    sendToRenderer('phone:state', processManager.getPhoneState(), true);
  }
  if (memoryMonitor) {
    void memoryMonitor.sample();
  }
}

function showMainWindow(): void {
  cancelPendingWindowRelease();
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(false);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  exitBackgroundMode();
}

function createMainWindow(startHidden: boolean): void {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 660,
    show: !startHidden,
    frame: false,
    backgroundColor: '#0b0914',
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: true,
    },
  });

  if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (
    !app.isPackaged &&
    process.env.NODE_ENV !== 'production' &&
    !fs.existsSync(path.join(__dirname, '..', 'dist', 'index.html'))
  ) {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('minimize', () => {
    enterBackgroundMode();
  });

  mainWindow.on('restore', () => {
    exitBackgroundMode();
  });

  mainWindow.on('show', () => {
    exitBackgroundMode();
  });

  mainWindow.on('hide', () => {
    enterBackgroundMode();
  });

  mainWindow.on('close', (event) => {
    const cfg = configStore.get();
    if (!isQuitting && cfg.general.minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
      enterBackgroundMode();
      logger.info('tray', 'Window hidden to system tray.');
      scheduleWindowReleaseIfConfigured();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function performFullShutdown(): Promise<void> {
  if (isQuitting) return;
  isQuitting = true;
  cancelPendingWindowRelease();
  logger.info('app', 'Performing full application shutdown...');
  memoryMonitor?.stop();
  try {
    await processManager.shutdownAll();
  } catch (err) {
    logger.error('app', `Shutdown cleanup error: ${err instanceof Error ? err.message : String(err)}`);
  }
  trayManager?.destroy();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.destroy();
    mainWindow = null;
  }
  app.quit();
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:get-snapshot', async () => {
    const mem = await memoryMonitor.sample();
    return {
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      configPath: configStore.getPath(),
      logPath: logger.getPath(),
      python: pythonStatus,
      keyboard: processManager.getKeyboardState(),
      music: processManager.getMusicState(),
      phone: processManager.getPhoneState(),
      startup: startupManager.getStatus(),
      memory: mem,
    };
  });

  ipcMain.handle('config:get', () => configStore.get());

  ipcMain.handle('config:update', (_e, patch: Partial<AppConfig>) => {
    const prev = configStore.get();
    const next = configStore.update(patch);
    logger.setLevel(next.app.loggingLevel);
    logger.configureRotation(next.app.maxLogSizeMB, next.app.maxLogFiles);

    if (prev.general.launchAtStartup !== next.general.launchAtStartup) {
      const st = startupManager.setEnabled(next.general.launchAtStartup);
      trayManager.updateState({ startupEnabled: st.enabled });
      sendToRenderer('startup:changed', st, true);
    }

    if (patch.musicSync) {
      processManager?.updateLiveMusicConfig(next);
    }

    sendToRenderer('config:changed', next, true);
    return next;
  });

  ipcMain.handle('config:reset', () => {
    const next = configStore.reset();
    logger.setLevel(next.app.loggingLevel);
    logger.configureRotation(next.app.maxLogSizeMB, next.app.maxLogFiles);
    const st = startupManager.setEnabled(next.general.launchAtStartup);
    trayManager.updateState({ startupEnabled: st.enabled });
    sendToRenderer('startup:changed', st, true);
    sendToRenderer('config:changed', next, true);
    logger.info('app', 'Settings reset to safe defaults.');
    return next;
  });

  ipcMain.handle('python:refresh', async () => {
    pythonResolution = await resolvePythonExecutable(app.isPackaged, process.resourcesPath, backendPaths.repoRoot);
    pythonStatus = await probePythonEnvironment(pythonResolution.pythonPath, pythonResolution.source, backendPaths);
    return pythonStatus;
  });

  ipcMain.handle('keyboard:start', () => processManager.startKeyboardSync(configStore.get()));
  ipcMain.handle('keyboard:stop', () => processManager.stopKeyboardSync());
  ipcMain.handle('keyboard:restart', () => processManager.restartKeyboardSync(configStore.get()));

  ipcMain.handle('music:start', () => {
    const next = configStore.update({ musicSync: { ...configStore.get().musicSync, enabled: true } });
    sendToRenderer('config:changed', next, true);
    return processManager.startMusicSync(next);
  });
  ipcMain.handle('music:stop', () => {
    const next = configStore.update({ musicSync: { ...configStore.get().musicSync, enabled: false } });
    sendToRenderer('config:changed', next, true);
    return processManager.stopMusicSync();
  });
  ipcMain.handle('music:restart', () => processManager.restartMusicSync(configStore.get()));
  ipcMain.handle('music:set-effect', (_e, effect: MusicEffect) => {
    const allowed: MusicEffect[] = ['bass_pulse', 'beat_flash', 'spectrum', 'smooth_flow'];
    if (!allowed.includes(effect)) {
      return processManager.getMusicState();
    }
    const next = configStore.update({
      musicSync: { ...configStore.get().musicSync, effect },
    });
    sendToRenderer('config:changed', next, true);
    return processManager.setMusicEffect(effect);
  });
  ipcMain.handle(
    'music:set-color',
    (_e, color: string, selectCustomPalette = true) => {
      if (typeof color !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(color.trim())) {
        return {
          ok: false,
          error: 'Invalid 6-digit HEX color (expected #RRGGBB).',
          state: processManager.getMusicState(),
        };
      }
      const trimmed = color.trim().toLowerCase();
      const cleanHex = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
      const cur = configStore.get();
      const next = configStore.update({
        musicSync: {
          ...cur.musicSync,
          customColor: cleanHex,
          colorPalette: selectCustomPalette ? 'custom' : cur.musicSync.colorPalette,
        },
      });
      sendToRenderer('config:changed', next, true);
      const state = processManager.setMusicColor(cleanHex, Boolean(selectCustomPalette));
      return { ok: true, state };
    }
  );
  ipcMain.handle('music:list-devices', async () => {
    const res = await listAudioDevices(pythonResolution.pythonPath, backendPaths.musicReactiveScript);
    if (pythonStatus) {
      pythonStatus.audioDevices = res.devices;
      pythonStatus.audioWasapiAvailable = res.wasapiAvailable;
      pythonStatus.audioError = res.error;
    }
    return res;
  });
  ipcMain.handle('mode:switch', async (_e, mode: ActiveSyncMode) => {
    const cur = configStore.get();
    if (mode === 'music') {
      const next = configStore.update({ musicSync: { ...cur.musicSync, enabled: true } });
      sendToRenderer('config:changed', next, true);
      await processManager.startMusicSync(next);
      return;
    }
    const kbMode = mode === 'average' ? 'average' : 'vibrant';
    const next = configStore.update({
      keyboard: { ...cur.keyboard, mode: kbMode },
      musicSync: { ...cur.musicSync, enabled: false },
    });
    sendToRenderer('config:changed', next, true);
    await processManager.startKeyboardSync(next);
  });

  ipcMain.handle('keyboard:set-brightness', async (_e, level: number) => {
    const safeLevel = Math.max(0, Math.min(3, Math.round(Number(level))));
    if (!Number.isFinite(safeLevel) || !pythonResolution.pythonPath) {
      return { ok: false, output: 'Invalid brightness level or missing Python runtime.' };
    }
    const res = await runHardwareAction(pythonResolution.pythonPath, backendPaths.tufKeyboardScript, [
      '--brightness',
      String(safeLevel),
    ]);
    if (res.ok) {
      const next = configStore.update({
        keyboard: { ...configStore.get().keyboard, brightness: safeLevel as 0 | 1 | 2 | 3 },
      });
      sendToRenderer('config:changed', next, true);
      pythonStatus.hardwareBrightness = safeLevel;
    }
    return res;
  });

  ipcMain.handle('keyboard:test-hardware', async () => {
    if (!pythonResolution.pythonPath) {
      return { ok: false, output: 'Python runtime not found.' };
    }
    return runHardwareAction(pythonResolution.pythonPath, backendPaths.tufKeyboardScript, ['--test']);
  });

  ipcMain.handle('keyboard:set-static-color', async (_e, hex: string) => {
    if (typeof hex !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(hex.trim())) {
      return { ok: false, output: 'Invalid 6-digit hex color.' };
    }
    if (!pythonResolution.pythonPath) {
      return { ok: false, output: 'Python runtime not found.' };
    }
    const clean = hex.trim().startsWith('#') ? hex.trim() : `#${hex.trim()}`;
    return runHardwareAction(pythonResolution.pythonPath, backendPaths.tufKeyboardScript, ['--color', clean]);
  });

  ipcMain.handle('phone:start', () => processManager.startPhoneSync(configStore.get()));
  ipcMain.handle('phone:stop', () => processManager.stopPhoneSync());
  ipcMain.handle('phone:restart', () => processManager.restartPhoneSync(configStore.get()));

  ipcMain.handle('startup:set', (_e, enabled: boolean) => {
    const status = startupManager.setEnabled(Boolean(enabled));
    const next = configStore.update({
      general: { ...configStore.get().general, launchAtStartup: status.enabled },
    });
    trayManager.updateState({ startupEnabled: status.enabled });
    sendToRenderer('startup:changed', status, true);
    sendToRenderer('config:changed', next, true);
    return status;
  });

  ipcMain.handle('logs:get', () => logger.getEntries());
  ipcMain.handle('logs:clear', () => {
    logger.clearBuffer();
  });
  ipcMain.handle('logs:open-folder', async () => {
    await shell.openPath(path.dirname(logger.getPath()));
  });
  ipcMain.handle('app:open-external', async (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });
  ipcMain.handle('memory:sample', () => memoryMonitor.sample());

  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggle-maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('app:quit', () => performFullShutdown());
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.shantoshdurai.syncrgb');

  const userDataDir = app.getPath('userData');
  logger = new AppLogger(userDataDir);
  configStore = new ConfigStore(userDataDir);
  const initialConfig = configStore.get();
  logger.setLevel(initialConfig.app.loggingLevel);
  logger.configureRotation(initialConfig.app.maxLogSizeMB, initialConfig.app.maxLogFiles);
  logger.onLog((entry) => sendToRenderer('logs:entry', entry));

  startupManager = new StartupManager(logger);
  backendPaths = resolveBackendPaths(app.isPackaged, process.resourcesPath, app.getAppPath());
  pythonResolution = await resolvePythonExecutable(app.isPackaged, process.resourcesPath, backendPaths.repoRoot);
  pythonStatus = await probePythonEnvironment(pythonResolution.pythonPath, pythonResolution.source, backendPaths);

  logger.info(
    'app',
    `Initialized v${app.getVersion()} | Python=${pythonStatus.pythonVersion ?? 'missing'} (${pythonStatus.source}) | Hardware=${pythonStatus.hardwareDetected}`
  );

  processManager = new ProcessManager(
    logger,
    () => pythonResolution.pythonPath,
    backendPaths,
    initialConfig,
    {
      onKeyboardChange: (state) => {
        trayManager?.updateState({ kbStatus: state.status });
        sendToRenderer('keyboard:state', state);
      },
      onMusicChange: (state) => {
        trayManager?.updateState({ musicStatus: state.status });
        sendToRenderer('music:state', state);
      },
      onPhoneChange: (state) => {
        trayManager?.updateState({ phoneStatus: state.status });
        sendToRenderer('phone:state', state);
      },
    }
  );

  memoryMonitor = new MemoryMonitor(
    logger,
    () => processManager.getActivePythonPids(),
    (memSnap) => sendToRenderer('memory:update', memSnap)
  );

  trayManager = new TrayManager(logger, getIconPath(), {
    onOpen: () => showMainWindow(),
    onStartKeyboard: () => void processManager.startKeyboardSync(configStore.get()),
    onStopKeyboard: () => void processManager.stopKeyboardSync(),
    onStartMusic: () => void processManager.startMusicSync(configStore.get()),
    onStopMusic: () => void processManager.stopMusicSync(),
    onStartPhone: () => void processManager.startPhoneSync(configStore.get()),
    onStopPhone: () => void processManager.stopPhoneSync(),
    onToggleStartup: (next) => {
      const st = startupManager.setEnabled(next);
      const updated = configStore.update({
        general: { ...configStore.get().general, launchAtStartup: st.enabled },
      });
      trayManager.updateState({ startupEnabled: st.enabled });
      sendToRenderer('startup:changed', st, true);
      sendToRenderer('config:changed', updated, true);
    },
    onExit: () => void performFullShutdown(),
  });
  trayManager.init();
  trayManager.updateState({ startupEnabled: startupManager.getStatus().enabled });

  const launchedAtLogin = startupManager.wasLaunchedAtLogin();
  const startMinimized =
    (launchedAtLogin && initialConfig.general.startMinimizedAfterLogin) ||
    (!launchedAtLogin && initialConfig.general.startMinimized);

  registerIpcHandlers();

  // If starting minimized to tray AND releaseWindowOnTray is enabled, skip spawning Renderer/GPU altogether until opened!
  // Note: when remote debugging is active (automated test probes), keep the window created so CDP can attach.
  const hasRemoteDebug = process.argv.some((a) => a.startsWith('--remote-debugging-port'));
  if (startMinimized && initialConfig.general.releaseWindowOnTray && !hasRemoteDebug) {
    logger.info('tray', 'Started minimized in tray-only mode (renderer/GPU skipped until opened).');
    memoryMonitor.start(60000);
  } else {
    createMainWindow(startMinimized);
    memoryMonitor.start(startMinimized ? 60000 : 8000);
  }

  // Automatic synchronization startup (respects disableAutoSyncOnStartup + single controller ownership)
  if (!initialConfig.general.disableAutoSyncOnStartup) {
    if (initialConfig.general.autoStartKeyboardSync && !initialConfig.musicSync.autoStart) {
      logger.info('app', 'Auto-starting keyboard synchronization...');
      void processManager.startKeyboardSync(initialConfig);
    } else if (initialConfig.musicSync.autoStart) {
      logger.info('app', 'Auto-starting music reactive synchronization...');
      void processManager.startMusicSync(initialConfig);
    } else if (initialConfig.general.autoStartKeyboardSync) {
      logger.info('app', 'Auto-starting keyboard synchronization...');
      void processManager.startKeyboardSync(initialConfig);
    }
    if (initialConfig.general.autoStartPhoneSync || initialConfig.phone.autoStart) {
      logger.info('app', 'Auto-starting phone synchronization server...');
      void processManager.startPhoneSync(initialConfig);
    }
  } else {
    logger.info('app', 'Auto-sync on startup is disabled by user preference.');
  }
});

app.on('before-quit', (event) => {
  if (!isQuitting) {
    event.preventDefault();
    void performFullShutdown();
  }
});

app.on('window-all-closed', () => {
  // Keep running in system tray on Windows unless quitting
  if (process.platform !== 'win32' && isQuitting) {
    app.quit();
  }
});
