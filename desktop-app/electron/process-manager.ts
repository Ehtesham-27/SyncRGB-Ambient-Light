import { ChildProcess, execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { promisify } from 'util';
import { AppLogger } from './logger';
import { BackendPaths } from './python-runtime';
import { AppConfig, KeyboardSyncState, MusicEffect, MusicSyncState, PhoneSyncState } from './types';

const execFileAsync = promisify(execFile);

const LOW_RAM_PYTHON_ENV: Record<string, string> = {
  OPENBLAS_NUM_THREADS: '1',
  OMP_NUM_THREADS: '1',
  MKL_NUM_THREADS: '1',
  NUMEXPR_NUM_THREADS: '1',
};

export class ProcessManager {
  private kbProc: ChildProcess | null = null;
  private musicProc: ChildProcess | null = null;
  private phoneProc: ChildProcess | null = null;
  private kbStopping = false;
  private musicStopping = false;
  private phoneStopping = false;
  private hardwareTransition: Promise<void> = Promise.resolve();

  private kbState: KeyboardSyncState;
  private musicState: MusicSyncState;
  private phoneState: PhoneSyncState;

  private onKeyboardChange: (state: KeyboardSyncState) => void;
  private onMusicChange: (state: MusicSyncState) => void;
  private onPhoneChange: (state: PhoneSyncState) => void;

  constructor(
    private logger: AppLogger,
    private getPythonPath: () => string | null,
    private backendPaths: BackendPaths,
    initialConfig: AppConfig,
    callbacks: {
      onKeyboardChange: (state: KeyboardSyncState) => void;
      onMusicChange: (state: MusicSyncState) => void;
      onPhoneChange: (state: PhoneSyncState) => void;
    }
  ) {
    this.onKeyboardChange = callbacks.onKeyboardChange;
    this.onMusicChange = callbacks.onMusicChange;
    this.onPhoneChange = callbacks.onPhoneChange;

    this.kbState = {
      status: 'stopped',
      pid: null,
      mode: initialConfig.keyboard.mode,
      hex: '#000000',
      rgb: [0, 0, 0],
      fps: 0,
      wps: 0,
      writes: 0,
      brightness: initialConfig.keyboard.brightness,
      captureBackend: null,
      kbBackend: null,
      monitor: initialConfig.keyboard.monitor,
      startedAt: null,
      restartCount: 0,
      lastError: null,
    };

    this.musicState = {
      status: 'stopped',
      pid: null,
      effect: initialConfig.musicSync.effect,
      audioDevice: initialConfig.musicSync.audioDevice,
      sampleRate: 0,
      channels: 2,
      hex: '#000000',
      rgb: [0, 0, 0],
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      rms: 0,
      beat: false,
      beatIntensity: 0,
      intensity: initialConfig.musicSync.intensity,
      kbBackend: null,
      startedAt: null,
      restartCount: 0,
      lastError: null,
    };

    this.phoneState = {
      status: 'stopped',
      pid: null,
      implementation: initialConfig.phone.implementation,
      engine: null,
      port: initialConfig.phone.port,
      host: initialConfig.phone.networkAccess === 'localhost' ? '127.0.0.1' : '0.0.0.0',
      localIp: null,
      availableIps: [],
      connectionUrl: null,
      connectedClients: 0,
      clientIps: [],
      currentColor: '#000000',
      startedAt: null,
      lastError: null,
    };
  }

  getKeyboardState(): KeyboardSyncState {
    return { ...this.kbState };
  }

  getMusicState(): MusicSyncState {
    return { ...this.musicState };
  }

  getPhoneState(): PhoneSyncState {
    return { ...this.phoneState };
  }

  getActivePythonPids(): Array<{ pid: number; role: string }> {
    const list: Array<{ pid: number; role: string }> = [];
    if (this.kbProc?.pid) {
      list.push({ pid: this.kbProc.pid, role: 'Python Keyboard Sync' });
    }
    if (this.musicProc?.pid) {
      list.push({ pid: this.musicProc.pid, role: 'Python Music Sync' });
    }
    if (this.phoneProc?.pid) {
      list.push({ pid: this.phoneProc.pid, role: 'Python Phone Sync' });
    }
    return list;
  }

  private enqueueHardwareTransition<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.hardwareTransition.then(fn, fn);
    this.hardwareTransition = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async startKeyboardSync(config: AppConfig, isAutoRestart = false): Promise<KeyboardSyncState> {
    return this.enqueueHardwareTransition(async () => {
      if (this.musicProc || this.musicState.status === 'running' || this.musicState.status === 'starting') {
        this.logger.info('keyboard', 'Stopping active Music Sync before starting screen keyboard sync (single controller rule).');
        await this.stopMusicSyncInternal();
      }
      return this.startKeyboardSyncInternal(config, isAutoRestart);
    });
  }

  private async startKeyboardSyncInternal(config: AppConfig, isAutoRestart = false): Promise<KeyboardSyncState> {
    if (this.kbProc && (this.kbState.status === 'running' || this.kbState.status === 'starting')) {
      this.logger.warn('keyboard', 'Keyboard sync is already running; skipping duplicate start.');
      return this.getKeyboardState();
    }

    const pythonPath = this.getPythonPath();
    if (!pythonPath) {
      this.updateKb({ status: 'error', lastError: 'Python runtime not found.' });
      return this.getKeyboardState();
    }

    if (!fs.existsSync(this.backendPaths.keyboardSyncScript)) {
      this.updateKb({
        status: 'error',
        lastError: `Missing script: ${this.backendPaths.keyboardSyncScript}`,
      });
      return this.getKeyboardState();
    }

    const mode = config.keyboard.mode === 'average' ? 'average' : 'vibrant';
    const args: string[] = [
      '-u',
      this.backendPaths.keyboardSyncScript,
      '--mode',
      mode,
      '--monitor',
      String(config.keyboard.monitor),
      '--fps',
      String(config.keyboard.fps),
      '--smoothing',
      String(config.keyboard.smoothing),
      '--threshold',
      String(config.keyboard.threshold),
      '--backend',
      config.keyboard.backend,
      '--brightness',
      String(config.keyboard.brightness),
      '--saturation',
      String(config.keyboard.saturation),
      '--gain',
      String(config.keyboard.gain),
      '--gamma',
      String(config.keyboard.gamma),
      '--json-events',
    ];

    if (config.keyboard.biosApply) {
      args.push('--bios-apply');
    }
    if (config.automation.exitColorOnStop && config.keyboard.exitColor) {
      args.push('--exit-color', config.keyboard.exitColor);
    }

    this.kbStopping = false;
    const restartCount = isAutoRestart ? this.kbState.restartCount + 1 : 0;

    this.updateKb({
      status: 'starting',
      mode,
      monitor: config.keyboard.monitor,
      brightness: config.keyboard.brightness,
      lastError: null,
      restartCount,
      fps: 0,
      wps: 0,
    });

    this.logger.info('keyboard', `Spawning keyboard_sync.py (mode=${mode}, fps=${config.keyboard.fps}, monitor=${config.keyboard.monitor})`);

    const proc = spawn(pythonPath, args, {
      cwd: path.dirname(this.backendPaths.keyboardSyncScript),
      env: { ...process.env, ...LOW_RAM_PYTHON_ENV },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.kbProc = proc;
    this.updateKb({ pid: proc.pid ?? null });

    if (proc.stdout) {
      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const evt = JSON.parse(trimmed);
          if (evt.type === 'init') {
            this.updateKb({
              status: 'running',
              captureBackend: evt.backend ?? null,
              kbBackend: evt.kb_backend ?? null,
              brightness: typeof evt.brightness === 'number' ? evt.brightness : this.kbState.brightness,
              startedAt: Date.now(),
              lastError: null,
            });
            this.logger.info('keyboard', `Keyboard sync active: ${evt.backend} -> ${evt.kb_backend}`);
          } else if (evt.type === 'status') {
            this.updateKb({
              status: 'running',
              hex: evt.hex ?? this.kbState.hex,
              rgb: [Number(evt.r ?? 0), Number(evt.g ?? 0), Number(evt.b ?? 0)],
              fps: Number(evt.fps ?? 0),
              wps: Number(evt.wps ?? 0),
              writes: Number(evt.writes ?? 0),
            });
          } else if (evt.type === 'error') {
            this.updateKb({ lastError: String(evt.message || 'Unknown keyboard error') });
            this.logger.error('keyboard', String(evt.message || 'Unknown keyboard error'));
          } else if (evt.type === 'stopped') {
            this.logger.info('keyboard', 'Keyboard sync reported clean stop.');
          }
        } catch {
          this.logger.debug('keyboard', trimmed);
        }
      });
    }

    if (proc.stderr) {
      const errRl = readline.createInterface({ input: proc.stderr });
      errRl.on('line', (line) => {
        const msg = line.trim();
        if (msg) {
          this.logger.warn('keyboard', msg);
          if (!msg.startsWith('File "') && !msg.startsWith('^')) {
            this.updateKb({ lastError: msg });
          }
        }
      });
    }

    proc.on('error', (err) => {
      this.logger.error('keyboard', `Process spawn error: ${err.message}`);
      this.kbProc = null;
      this.updateKb({ status: 'error', pid: null, lastError: err.message });
    });

    proc.on('exit', (code, signal) => {
      const wasStopping = this.kbStopping;
      this.kbProc = null;
      this.kbStopping = false;

      if (wasStopping || code === 0) {
        this.logger.info('keyboard', `Keyboard sync exited cleanly (code=${code}, signal=${signal}).`);
        this.updateKb({
          status: 'stopped',
          pid: null,
          fps: 0,
          wps: 0,
          startedAt: null,
        });
      } else {
        const errMsg = this.kbState.lastError || `Keyboard sync exited unexpectedly (code=${code}, signal=${signal}).`;
        this.logger.error('keyboard', errMsg);
        this.updateKb({
          status: 'error',
          pid: null,
          fps: 0,
          wps: 0,
          startedAt: null,
          lastError: errMsg,
        });

        if (
          config.automation.autoRestartOnCrash &&
          this.kbState.restartCount < config.automation.maxCrashRestarts
        ) {
          const attempt = this.kbState.restartCount + 1;
          this.logger.warn('keyboard', `Scheduling crash recovery restart (${attempt}/${config.automation.maxCrashRestarts})...`);
          setTimeout(() => {
            if (!this.kbProc && !this.kbStopping) {
              void this.startKeyboardSync(config, true);
            }
          }, 1500);
        }
      }
    });

    return this.getKeyboardState();
  }

  async stopKeyboardSync(): Promise<KeyboardSyncState> {
    return this.enqueueHardwareTransition(() => this.stopKeyboardSyncInternal());
  }

  private async stopKeyboardSyncInternal(): Promise<KeyboardSyncState> {
    const proc = this.kbProc;
    if (!proc) {
      this.updateKb({ status: 'stopped', pid: null, fps: 0, wps: 0, startedAt: null });
      return this.getKeyboardState();
    }

    this.kbStopping = true;
    this.updateKb({ status: 'stopping' });
    this.logger.info('keyboard', 'Stopping keyboard sync gracefully...');

    try {
      if (proc.stdin && !proc.stdin.destroyed) {
        proc.stdin.write('STOP\n');
        proc.stdin.end();
      }
    } catch {
      // ignore
    }

    const exitedCleanly = await this.waitForExit(proc, 2500);
    if (!exitedCleanly) {
      this.logger.warn('keyboard', 'Graceful stop timed out; terminating process tree.');
      await this.forceKillProcess(proc);
    }

    this.kbProc = null;
    this.kbStopping = false;
    this.updateKb({
      status: 'stopped',
      pid: null,
      fps: 0,
      wps: 0,
      startedAt: null,
    });
    return this.getKeyboardState();
  }

  async restartKeyboardSync(config: AppConfig): Promise<KeyboardSyncState> {
    return this.enqueueHardwareTransition(async () => {
      await this.stopKeyboardSyncInternal();
      if (this.musicProc) {
        await this.stopMusicSyncInternal();
      }
      return this.startKeyboardSyncInternal(config, false);
    });
  }

  async startMusicSync(config: AppConfig, isAutoRestart = false): Promise<MusicSyncState> {
    return this.enqueueHardwareTransition(async () => {
      if (this.kbProc || this.kbState.status === 'running' || this.kbState.status === 'starting') {
        this.logger.info('music', 'Stopping active screen Keyboard Sync before starting Music Sync (single controller rule).');
        await this.stopKeyboardSyncInternal();
      }
      return this.startMusicSyncInternal(config, isAutoRestart);
    });
  }

  private async startMusicSyncInternal(config: AppConfig, isAutoRestart = false): Promise<MusicSyncState> {
    if (this.musicProc && (this.musicState.status === 'running' || this.musicState.status === 'starting')) {
      this.logger.warn('music', 'Music sync is already running; skipping duplicate start.');
      return this.getMusicState();
    }

    const pythonPath = this.getPythonPath();
    if (!pythonPath) {
      this.updateMusic({ status: 'error', lastError: 'Python runtime not found.' });
      return this.getMusicState();
    }

    if (!fs.existsSync(this.backendPaths.musicReactiveScript)) {
      this.updateMusic({
        status: 'error',
        lastError: `Missing script: ${this.backendPaths.musicReactiveScript}`,
      });
      return this.getMusicState();
    }

    const ms = config.musicSync;
    const args: string[] = [
      '-u',
      this.backendPaths.musicReactiveScript,
      '--effect',
      ms.effect,
      '--device',
      ms.audioDevice || 'default',
      '--sample-rate',
      String(ms.sampleRate),
      '--buffer-size',
      String(ms.bufferSize),
      '--fps',
      String(ms.fps),
      '--threshold',
      String(ms.threshold),
      '--hw-brightness',
      String(config.keyboard.brightness),
      '--config-json',
      JSON.stringify({
        vibrantFallback: config.keyboard,
        sensitivity: ms.sensitivity,
        noiseGate: ms.noiseGate,
        smoothing: ms.smoothing,
        bassSensitivity: ms.bassSensitivity,
        midSensitivity: ms.midSensitivity,
        trebleSensitivity: ms.trebleSensitivity,
        brightness: ms.brightness,
        beatSensitivity: ms.beatSensitivity,
        flashDuration: ms.flashDuration,
        minBeatInterval: ms.minBeatInterval,
        transitionSpeed: ms.transitionSpeed,
        smoothness: ms.smoothness,
        intensity: ms.intensity,
        baseBrightness: ms.baseBrightness,
        pulseStrength: ms.pulseStrength,
        flashIntensity: ms.flashIntensity,
        primaryColor: ms.primaryColor,
        flashColor: ms.flashColor,
        customColor: ms.customColor,
        colorPalette: ms.colorPalette,
      }),
      '--json-events',
    ];

    if (ms.biosApply) {
      args.push('--bios-apply');
    }
    if (config.automation.exitColorOnStop && ms.exitColor) {
      args.push('--exit-color', ms.exitColor);
    }

    this.musicStopping = false;
    const restartCount = isAutoRestart ? this.musicState.restartCount + 1 : 0;

    this.updateMusic({
      status: 'starting',
      effect: ms.effect,
      audioDevice: ms.audioDevice || 'default',
      intensity: ms.intensity,
      restartCount,
      lastError: null,
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      rms: 0,
      beat: false,
      beatIntensity: 0,
    });

    this.logger.info('music', `Spawning music_reactive.py (effect=${ms.effect}, device=${ms.audioDevice}, buffer=${ms.bufferSize})`);

    const proc = spawn(pythonPath, args, {
      cwd: path.dirname(this.backendPaths.musicReactiveScript),
      env: { ...process.env, ...LOW_RAM_PYTHON_ENV },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.musicProc = proc;
    this.updateMusic({ pid: proc.pid ?? null });

    if (proc.stdout) {
      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const evt = JSON.parse(trimmed);
          if (evt.type === 'init') {
            this.updateMusic({
              status: 'running',
              vibrantFallback: false,
              kbBackend: evt.backend ?? null,
              audioDevice: evt.audioDevice ?? this.musicState.audioDevice,
              sampleRate: Number(evt.sampleRate ?? 0),
              channels: Number(evt.channels ?? 2),
              effect: evt.effect ?? this.musicState.effect,
              startedAt: Date.now(),
              lastError: null,
            });
            this.logger.info('music', `Music reactive active: ${evt.audioDevice} (${evt.sampleRate} Hz) -> ${evt.backend}`);
          } else if (evt.type === 'device') {
            this.updateMusic({
              audioDevice: evt.name ?? this.musicState.audioDevice,
              sampleRate: Number(evt.sampleRate ?? this.musicState.sampleRate),
              channels: Number(evt.channels ?? this.musicState.channels),
            });
            this.logger.info('music', `Audio device (${evt.reason ?? 'active'}): ${evt.name} @ ${evt.sampleRate} Hz`);
          } else if (evt.type === 'effect_changed') {
            this.updateMusic({ effect: evt.effect ?? this.musicState.effect });
          } else if (evt.type === 'audio') {
            this.updateMusic({
              status: 'running',
              vibrantFallback: Boolean(evt.vibrantFallback),
              bass: Number(evt.bass ?? 0),
              mid: Number(evt.mid ?? 0),
              treble: Number(evt.treble ?? 0),
              overall: Number(evt.overall ?? 0),
              rms: Number(evt.rms ?? 0),
              beat: Boolean(evt.beat),
              beatIntensity: Number(evt.beatIntensity ?? 0),
              effect: evt.effect ?? this.musicState.effect,
              hex: evt.color ?? this.musicState.hex,
              rgb: [Number(evt.r ?? 0), Number(evt.g ?? 0), Number(evt.b ?? 0)],
              audioDevice: evt.deviceName || this.musicState.audioDevice,
              sampleRate: Number(evt.sampleRate ?? this.musicState.sampleRate),
            });
          } else if (evt.type === 'error') {
            const msg = String(evt.message || 'Unknown music reactive error');
            this.updateMusic({ lastError: msg });
            this.logger.error('music', msg);
          } else if (evt.type === 'stopped') {
            this.logger.info('music', 'Music reactive engine reported clean stop.');
          }
        } catch {
          this.logger.debug('music', trimmed);
        }
      });
    }

    if (proc.stderr) {
      const errRl = readline.createInterface({ input: proc.stderr });
      errRl.on('line', (line) => {
        const msg = line.trim();
        if (msg) {
          this.logger.warn('music', msg);
          if (!msg.startsWith('File "') && !msg.startsWith('^')) {
            this.updateMusic({ lastError: msg });
          }
        }
      });
    }

    proc.on('error', (err) => {
      this.logger.error('music', `Music process spawn error: ${err.message}`);
      this.musicProc = null;
      this.updateMusic({ status: 'error', pid: null, lastError: err.message });
    });

    proc.on('exit', (code, signal) => {
      const wasStopping = this.musicStopping;
      this.musicProc = null;
      this.musicStopping = false;

      if (wasStopping || code === 0) {
        this.logger.info('music', `Music reactive exited cleanly (code=${code}, signal=${signal}).`);
        this.updateMusic({
          status: 'stopped',
          pid: null,
          bass: 0,
          mid: 0,
          treble: 0,
          overall: 0,
          rms: 0,
          beat: false,
          beatIntensity: 0,
          startedAt: null,
        });
      } else {
        const errMsg = this.musicState.lastError || `Music reactive exited unexpectedly (code=${code}, signal=${signal}).`;
        this.logger.error('music', errMsg);
        this.updateMusic({
          status: 'error',
          pid: null,
          bass: 0,
          mid: 0,
          treble: 0,
          overall: 0,
          rms: 0,
          beat: false,
          beatIntensity: 0,
          startedAt: null,
          lastError: errMsg,
        });

        // Do not auto-restart on deterministic dependency/device errors (codes 2/3)
        if (
          code !== 2 &&
          code !== 3 &&
          config.automation.autoRestartOnCrash &&
          this.musicState.restartCount < config.automation.maxCrashRestarts
        ) {
          const attempt = this.musicState.restartCount + 1;
          this.logger.warn('music', `Scheduling music crash recovery restart (${attempt}/${config.automation.maxCrashRestarts})...`);
          setTimeout(() => {
            if (!this.musicProc && !this.musicStopping && !this.kbProc) {
              void this.startMusicSync(config, true);
            }
          }, 1500);
        }
      }
    });

    return this.getMusicState();
  }

  async stopMusicSync(): Promise<MusicSyncState> {
    return this.enqueueHardwareTransition(() => this.stopMusicSyncInternal());
  }

  private async stopMusicSyncInternal(): Promise<MusicSyncState> {
    const proc = this.musicProc;
    if (!proc) {
      this.updateMusic({
        status: 'stopped',
        pid: null,
        bass: 0,
        mid: 0,
        treble: 0,
        overall: 0,
        rms: 0,
        beat: false,
        beatIntensity: 0,
        startedAt: null,
      });
      return this.getMusicState();
    }

    this.musicStopping = true;
    this.updateMusic({ status: 'stopping' });
    this.logger.info('music', 'Stopping music sync gracefully...');

    try {
      if (proc.stdin && !proc.stdin.destroyed) {
        proc.stdin.write('STOP\n');
        proc.stdin.end();
      }
    } catch {
      // ignore
    }

    const exitedCleanly = await this.waitForExit(proc, 2500);
    if (!exitedCleanly) {
      this.logger.warn('music', 'Graceful music stop timed out; terminating process tree.');
      await this.forceKillProcess(proc);
    }

    this.musicProc = null;
    this.musicStopping = false;
    this.updateMusic({
      status: 'stopped',
      pid: null,
      bass: 0,
      mid: 0,
      treble: 0,
      overall: 0,
      rms: 0,
      beat: false,
      beatIntensity: 0,
      startedAt: null,
    });
    return this.getMusicState();
  }

  async restartMusicSync(config: AppConfig): Promise<MusicSyncState> {
    return this.enqueueHardwareTransition(async () => {
      await this.stopMusicSyncInternal();
      if (this.kbProc) {
        await this.stopKeyboardSyncInternal();
      }
      return this.startMusicSyncInternal(config, false);
    });
  }

  private sendPhoneMusicConfig(settings: Partial<AppConfig['musicSync']>): void {
    const input = this.phoneProc?.stdin;
    if (input?.writable && !this.phoneStopping) {
      input.write(`CONFIG:${JSON.stringify(settings)}\n`);
    }
  }

  setMusicEffect(effect: MusicEffect): MusicSyncState {
    this.sendPhoneMusicConfig({ effect });
    this.updateMusic({ effect });
    if (this.musicProc && this.musicProc.stdin && !this.musicProc.stdin.destroyed) {
      try {
        this.musicProc.stdin.write(`EFFECT:${effect}\n`);
      } catch {
        // ignore
      }
    }
    return this.getMusicState();
  }

  setMusicColor(hex: string, selectCustomPalette = true): MusicSyncState {
    this.sendPhoneMusicConfig(selectCustomPalette
      ? { customColor: hex, colorPalette: 'custom' }
      : { customColor: hex });
    const clean = hex.trim().startsWith('#') ? hex.trim().toLowerCase() : `#${hex.trim().toLowerCase()}`;
    if (this.musicProc && this.musicProc.stdin && !this.musicProc.stdin.destroyed) {
      try {
        const payload: Record<string, string> = { customColor: clean };
        if (selectCustomPalette) {
          payload.colorPalette = 'custom';
        }
        this.musicProc.stdin.write(`CONFIG:${JSON.stringify(payload)}\n`);
      } catch {
        // ignore
      }
    }
    return this.getMusicState();
  }

  updateLiveMusicConfig(config: AppConfig): void {
    this.sendPhoneMusicConfig(config.musicSync);
    const ms = config.musicSync;
    this.updateMusic({
      effect: ms.effect,
      intensity: ms.intensity,
    });
    if (this.musicProc && this.musicProc.stdin && !this.musicProc.stdin.destroyed) {
      try {
        this.musicProc.stdin.write(
          `CONFIG:${JSON.stringify({
            audioDevice: ms.audioDevice,
            effect: ms.effect,
            sampleRate: ms.sampleRate,
            bufferSize: ms.bufferSize,
            sensitivity: ms.sensitivity,
            noiseGate: ms.noiseGate,
            smoothing: ms.smoothing,
            bassSensitivity: ms.bassSensitivity,
            midSensitivity: ms.midSensitivity,
            trebleSensitivity: ms.trebleSensitivity,
            brightness: ms.brightness,
            beatSensitivity: ms.beatSensitivity,
            flashDuration: ms.flashDuration,
            minBeatInterval: ms.minBeatInterval,
            transitionSpeed: ms.transitionSpeed,
            smoothness: ms.smoothness,
            intensity: ms.intensity,
            baseBrightness: ms.baseBrightness,
            pulseStrength: ms.pulseStrength,
            flashIntensity: ms.flashIntensity,
            primaryColor: ms.primaryColor,
            flashColor: ms.flashColor,
            customColor: ms.customColor,
            colorPalette: ms.colorPalette,
            fps: ms.fps,
            threshold: ms.threshold,
            exitColor: ms.exitColor,
            biosApply: ms.biosApply,
            hwBrightness: config.keyboard.brightness,
          })}\n`
        );
      } catch {
        // ignore
      }
    }
  }

  async startPhoneSync(config: AppConfig): Promise<PhoneSyncState> {
    if (this.phoneProc && (this.phoneState.status === 'running' || this.phoneState.status === 'starting')) {
      this.logger.warn('phone', 'Phone sync server is already running; skipping duplicate start.');
      return this.getPhoneState();
    }

    const pythonPath = this.getPythonPath();
    if (!pythonPath) {
      this.updatePhone({ status: 'error', lastError: 'Python runtime not found.' });
      return this.getPhoneState();
    }

    const scriptPath =
      config.phone.implementation === 'standard'
        ? this.backendPaths.phoneStandardScript
        : this.backendPaths.phoneFastScript;

    if (!fs.existsSync(scriptPath)) {
      this.updatePhone({ status: 'error', lastError: `Missing script: ${scriptPath}` });
      return this.getPhoneState();
    }

    const host =
      config.phone.networkAccess === 'localhost'
        ? '127.0.0.1'
        : config.phone.networkAccess === 'specific' && config.phone.specificHost
          ? config.phone.specificHost
          : '0.0.0.0';

    const args = [
      '-u',
      scriptPath,
      '--port',
      String(config.phone.port),
      '--host',
      host,
      '--monitor',
      String(config.phone.monitor),
      '--json-events',
    ];

    if (config.phone.musicMode) {
      const screen = { ...config.keyboard, monitor: config.phone.monitor };
      args.push('--music-json', JSON.stringify({ music: config.musicSync, screen }));
    }

    this.phoneStopping = false;
    this.updatePhone({
      status: 'starting',
      implementation: config.phone.implementation,
      port: config.phone.port,
      host,
      engine: null,
      lastError: null,
      connectedClients: 0,
      clientIps: [],
    });

    this.logger.info(
      'phone',
      `Starting ${config.phone.implementation} server on ${host}:${config.phone.port}`
    );

    const proc = spawn(pythonPath, args, {
      cwd: path.dirname(scriptPath),
      env: { ...process.env, ...LOW_RAM_PYTHON_ENV },
      stdio: [config.phone.musicMode ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    proc.stdin?.on('error', (err) => this.logger.warn('phone', err.message));
    this.phoneProc = proc;
    this.updatePhone({ pid: proc.pid ?? null });

    if (proc.stdout) {
      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          const evt = JSON.parse(trimmed);
          if (evt.type === 'ready') {
            const ips: string[] = Array.isArray(evt.ips) ? evt.ips : [];
            const primaryUrl = evt.primary_url || (ips[0] ? `http://${ips[0]}:${config.phone.port}` : `http://localhost:${config.phone.port}`);
            const localIp = ips.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) || ips[0] || '127.0.0.1';
            this.updatePhone({
              status: 'running',
              availableIps: ips,
              localIp,
              connectionUrl: primaryUrl,
              startedAt: Date.now(),
              lastError: null,
            });
            this.logger.info('phone', `Phone sync server listening at ${primaryUrl}`);
          } else if (evt.type === 'capture') {
            this.updatePhone({ engine: evt.engine ?? null });
          } else if (evt.type === 'color') {
            if (typeof evt.color === 'string' && evt.color !== this.phoneState.currentColor) {
              this.updatePhone({ currentColor: evt.color });
            }
          } else if (evt.type === 'clients') {
            this.updatePhone({
              connectedClients: Number(evt.count ?? 0),
              clientIps: Array.isArray(evt.client_ips) ? evt.client_ips : [],
            });
          } else if (evt.type === 'error') {
            this.updatePhone({ lastError: String(evt.message || 'Server error') });
            this.logger.error('phone', String(evt.message || 'Server error'));
          }
        } catch {
          this.logger.debug('phone', trimmed);
        }
      });
    }

    if (proc.stderr) {
      const errRl = readline.createInterface({ input: proc.stderr });
      errRl.on('line', (line) => {
        const msg = line.trim();
        if (!msg) return;
        // Werkzeug logs HTTP requests to stderr
        if (msg.includes('Address already in use') || msg.includes('WinError 10048') || msg.includes('WinError 10049') || msg.includes('Error')) {
          this.logger.error('phone', msg);
          this.updatePhone({ lastError: msg });
        } else {
          this.logger.debug('phone', msg);
        }
      });
    }

    proc.on('error', (err) => {
      this.logger.error('phone', `Server spawn error: ${err.message}`);
      this.phoneProc = null;
      this.updatePhone({ status: 'error', pid: null, lastError: err.message });
    });

    proc.on('exit', (code, signal) => {
      const wasStopping = this.phoneStopping;
      this.phoneProc = null;
      this.phoneStopping = false;

      if (wasStopping || code === 0) {
        this.logger.info('phone', `Phone sync server stopped (code=${code}).`);
        this.updatePhone({
          status: 'stopped',
          pid: null,
          connectedClients: 0,
          clientIps: [],
          startedAt: null,
        });
      } else {
        const errMsg = this.phoneState.lastError || `Server exited unexpectedly (code=${code}, signal=${signal}).`;
        this.logger.error('phone', errMsg);
        this.updatePhone({
          status: 'error',
          pid: null,
          connectedClients: 0,
          clientIps: [],
          startedAt: null,
          lastError: errMsg,
        });
      }
    });

    return this.getPhoneState();
  }

  async stopPhoneSync(): Promise<PhoneSyncState> {
    const proc = this.phoneProc;
    if (!proc) {
      this.updatePhone({
        status: 'stopped',
        pid: null,
        connectedClients: 0,
        clientIps: [],
        startedAt: null,
      });
      return this.getPhoneState();
    }

    this.phoneStopping = true;
    this.updatePhone({ status: 'stopping' });
    this.logger.info('phone', 'Stopping phone sync server...');
    await this.forceKillProcess(proc);
    this.phoneProc = null;
    this.phoneStopping = false;

    this.updatePhone({
      status: 'stopped',
      pid: null,
      connectedClients: 0,
      clientIps: [],
      startedAt: null,
    });
    return this.getPhoneState();
  }

  async restartPhoneSync(config: AppConfig): Promise<PhoneSyncState> {
    await this.stopPhoneSync();
    return this.startPhoneSync(config);
  }

  async shutdownAll(): Promise<void> {
    await Promise.all([this.stopKeyboardSync(), this.stopMusicSync(), this.stopPhoneSync()]);
  }

  private updateKb(patch: Partial<KeyboardSyncState>): void {
    this.kbState = { ...this.kbState, ...patch };
    this.onKeyboardChange(this.getKeyboardState());
  }

  private updateMusic(patch: Partial<MusicSyncState>): void {
    this.musicState = { ...this.musicState, ...patch };
    this.onMusicChange(this.getMusicState());
  }

  private updatePhone(patch: Partial<PhoneSyncState>): void {
    this.phoneState = { ...this.phoneState, ...patch };
    this.onPhoneChange(this.getPhoneState());
  }

  private waitForExit(proc: ChildProcess, timeoutMs: number): Promise<boolean> {
    if (proc.exitCode !== null || proc.killed) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        proc.removeListener('exit', onExit);
        resolve(false);
      }, timeoutMs);
      const onExit = () => {
        clearTimeout(timer);
        resolve(true);
      };
      proc.once('exit', onExit);
    });
  }

  private async forceKillProcess(proc: ChildProcess): Promise<void> {
    if (proc.exitCode !== null) return;
    const pid = proc.pid;
    if (process.platform === 'win32' && pid) {
      try {
        await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], {
          windowsHide: true,
          timeout: 4000,
        });
        return;
      } catch {
        // fallback to proc.kill
      }
    }
    try {
      proc.kill('SIGKILL');
    } catch {
      // already exited
    }
    await this.waitForExit(proc, 1000);
  }
}
