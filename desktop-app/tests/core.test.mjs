import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ConfigStore, createDefaultConfig, validateConfig } = require('../dist-electron/config-store.js');
const { AppLogger } = require('../dist-electron/logger.js');
const { resolveBackendPaths, resolvePythonExecutable } = require('../dist-electron/python-runtime.js');
const { ProcessManager } = require('../dist-electron/process-manager.js');

test('Default config uses Vibrant mode and startup disabled', () => {
  const def = createDefaultConfig();
  assert.equal(def.keyboard.mode, 'vibrant');
  assert.equal(def.general.launchAtStartup, false);
  assert.equal(def.phone.port, 5000);
  assert.equal(def.phone.musicMode, false);
  assert.equal(def.phone.implementation, 'fast');
});

test('validateConfig clamps out-of-range values and sanitizes invalid hex', () => {
  const validated = validateConfig({
    keyboard: {
      mode: 'invalid',
      fps: 999,
      smoothing: -2,
      threshold: 99,
      brightness: 9,
      exitColor: 'not-a-color',
    },
    phone: {
      port: 80,
      implementation: 'unknown',
    },
  });

  assert.equal(validated.keyboard.mode, 'vibrant');
  assert.equal(validated.keyboard.fps, 60);
  assert.equal(validated.keyboard.smoothing, 0.05);
  assert.equal(validated.keyboard.threshold, 30);
  assert.equal(validated.keyboard.brightness, 3);
  assert.equal(validated.keyboard.exitColor, '#8f8df7');
  assert.equal(validated.phone.port, 1024);
  assert.equal(validated.phone.musicMode, false);
  assert.equal(validated.phone.implementation, 'fast');
});

test('ConfigStore persists updates and resets cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncrgb-cfg-'));
  try {
    const store = new ConfigStore(tmpDir);
    assert.equal(store.get().keyboard.mode, 'vibrant');

    store.update({
      keyboard: { ...store.get().keyboard, mode: 'average', fps: 30 },
      phone: { ...store.get().phone, port: 5123 },
    });

    const reloaded = new ConfigStore(tmpDir);
    assert.equal(reloaded.get().keyboard.mode, 'average');
    assert.equal(reloaded.get().keyboard.fps, 30);
    assert.equal(reloaded.get().phone.port, 5123);

    const resetCfg = reloaded.reset();
    assert.equal(resetCfg.keyboard.mode, 'vibrant');
    assert.equal(resetCfg.phone.port, 5000);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AppLogger filters by level and persists log lines', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncrgb-log-'));
  try {
    const logger = new AppLogger(tmpDir);
    logger.setLevel('warn');
    logger.info('app', 'should-be-filtered');
    logger.warn('keyboard', 'test-warning');
    logger.error('phone', 'test-error');

    const entries = logger.getEntries();
    assert.equal(entries.length, 2);
    assert.equal(entries[0].message, 'test-warning');
    assert.equal(entries[1].message, 'test-error');

    const content = fs.readFileSync(logger.getPath(), 'utf8');
    assert.match(content, /test-warning/);
    assert.match(content, /test-error/);
    assert.doesNotMatch(content, /should-be-filtered/);

    // Test rotating logs with configurable limits
    logger.configureRotation(0.25, 2);
    const bigLine = 'X'.repeat(128 * 1024);
    logger.warn('app', bigLine);
    logger.warn('app', bigLine);
    logger.warn('app', 'after-rotation');
    assert.ok(fs.existsSync(logger.getPath() + '.1'), 'Rotated .1 log file should exist');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

async function waitFor(predicate, timeoutMs = 6000, stepMs = 100) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  return false;
}

test('ProcessManager starts, guards duplicates, and gracefully stops real Python backends', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncrgb-pm-'));
  try {
    const logger = new AppLogger(tmpDir);
    const appPath = path.resolve(import.meta.dirname, '..');
    const backend = resolveBackendPaths(false, appPath, appPath);
    const py = await resolvePythonExecutable(false, appPath, backend.repoRoot);
    assert.ok(py.pythonPath, 'Python executable must resolve');

    const cfg = createDefaultConfig();
    cfg.phone.port = 5099;
    cfg.phone.networkAccess = 'localhost';

    const pm = new ProcessManager(logger, () => py.pythonPath, backend, cfg, {
      onKeyboardChange: () => {},
      onMusicChange: () => {},
      onPhoneChange: () => {},
    });

    try {
      // Start Keyboard Sync (real hardware + capture init)
      await pm.startKeyboardSync(cfg);
      const kbReady = await waitFor(() => pm.getKeyboardState().status === 'running', 8000);
      assert.ok(kbReady, `Keyboard sync did not reach running state: ${JSON.stringify(pm.getKeyboardState())}`);
      const kbRunning = pm.getKeyboardState();
      assert.equal(kbRunning.mode, 'vibrant');
      assert.ok(kbRunning.pid > 0);

      // Guard against duplicate start
      const dupState = await pm.startKeyboardSync(cfg);
      assert.equal(dupState.pid, kbRunning.pid);

      await pm.stopKeyboardSync();
      assert.equal(pm.getKeyboardState().status, 'stopped');

      // Start Phone Sync
      await pm.startPhoneSync(cfg);
      const phReady = await waitFor(() => pm.getPhoneState().status === 'running', 8000);
      assert.ok(phReady, `Phone sync did not reach running state: ${JSON.stringify(pm.getPhoneState())}`);
      const phRunning = pm.getPhoneState();
      assert.equal(phRunning.port, 5099);

      let json = null;
      const gotStatus = await waitFor(async () => {
        try {
          const r = await fetch('http://127.0.0.1:5099/api/status');
          if (r.ok) {
            json = await r.json();
            return true;
          }
        } catch {}
        return false;
      }, 5000);
      assert.ok(gotStatus && json, 'Phone /api/status did not respond');
      assert.equal(json.running, true);
      assert.equal(json.port, 5099);
    } finally {
      await pm.shutdownAll();
      assert.equal(pm.getPhoneState().status, 'stopped');
    }
  } finally {
    await Promise.resolve();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('musicSync config defaults, backward migration, and validation work cleanly', () => {
  const def = createDefaultConfig();
  assert.equal(def.musicSync.enabled, false);
  assert.equal(def.musicSync.autoStart, false);
  assert.equal(def.musicSync.effect, 'spectrum');
  assert.equal(def.musicSync.audioDevice, 'default');
  assert.equal(def.musicSync.sampleRate, 0);
  assert.equal(def.musicSync.bufferSize, 1024);
  assert.equal(def.musicSync.customColor, '#8b5cf6');
  assert.equal(def.musicSync.colorPalette, 'neon');

  // Legacy config missing musicSync migrates without losing existing fields
  const migrated = validateConfig({
    keyboard: { mode: 'average', fps: 35 },
    musicSync: {
      effect: 'nonexistent',
      bufferSize: 123,
      sampleRate: 999999,
      brightness: 500,
      customColor: 'FF00AA',
      colorPalette: 'custom',
    },
  });
  assert.equal(migrated.keyboard.mode, 'average');
  assert.equal(migrated.keyboard.fps, 35);
  assert.equal(migrated.musicSync.effect, 'spectrum');
  assert.equal(migrated.musicSync.bufferSize, 1024);
  assert.equal(migrated.musicSync.sampleRate, 0);
  assert.equal(migrated.musicSync.brightness, 100);
  assert.equal(migrated.musicSync.customColor, '#ff00aa');
  assert.equal(migrated.musicSync.colorPalette, 'custom');

  // Invalid customColor falls back cleanly
  const badColor = validateConfig({ musicSync: { customColor: 'bad-hex' } });
  assert.equal(badColor.musicSync.customColor, '#8b5cf6');
});

test('ProcessManager Music Sync live effect switch and single-controller mode switch', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncrgb-music-pm-'));
  try {
    const logger = new AppLogger(tmpDir);
    const appPath = path.resolve(import.meta.dirname, '..');
    const backend = resolveBackendPaths(false, appPath, appPath);
    const py = await resolvePythonExecutable(false, appPath, backend.repoRoot);
    assert.ok(py.pythonPath, 'Python executable must resolve');

    const cfg = createDefaultConfig();
    const pm = new ProcessManager(logger, () => py.pythonPath, backend, cfg, {
      onKeyboardChange: () => {},
      onMusicChange: () => {},
      onPhoneChange: () => {},
    });

    try {
      await pm.startMusicSync(cfg);
      const musicReady = await waitFor(() => pm.getMusicState().status === 'running', 8000);
      assert.ok(musicReady, `Music sync did not reach running state: ${JSON.stringify(pm.getMusicState())}`);
      const initialPid = pm.getMusicState().pid;
      assert.ok(initialPid > 0);

      // Switching effects & custom colors live keeps the same audio capture PID (no restart)
      pm.setMusicEffect('bass_pulse');
      pm.setMusicColor('#ff0000', true);
      await new Promise((r) => setTimeout(r, 250));
      assert.equal(pm.getMusicState().effect, 'bass_pulse');
      assert.equal(pm.getMusicState().pid, initialPid);

      pm.setMusicColor('#0055ff', true);
      await new Promise((r) => setTimeout(r, 250));
      assert.equal(pm.getMusicState().pid, initialPid);

      // Switching to Keyboard Sync stops Music Sync cleanly before owning hardware
      await pm.startKeyboardSync(cfg);
      const kbReady = await waitFor(() => pm.getKeyboardState().status === 'running', 8000);
      assert.ok(kbReady);
      assert.equal(pm.getMusicState().status, 'stopped');
      assert.equal(pm.getActivePythonPids().length, 1);
      assert.equal(pm.getActivePythonPids()[0].role, 'Python Keyboard Sync');

      // Switching back stops Keyboard Sync cleanly first
      await pm.startMusicSync(cfg);
      const musicReady2 = await waitFor(() => pm.getMusicState().status === 'running', 8000);
      assert.ok(musicReady2);
      assert.equal(pm.getKeyboardState().status, 'stopped');
      assert.equal(pm.getActivePythonPids().length, 1);
      assert.equal(pm.getActivePythonPids()[0].role, 'Python Music Sync');
    } finally {
      await pm.shutdownAll();
      assert.equal(pm.getMusicState().status, 'stopped');
      assert.equal(pm.getKeyboardState().status, 'stopped');
      assert.equal(pm.getActivePythonPids().length, 0);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
