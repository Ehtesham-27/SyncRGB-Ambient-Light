import { useCallback, useEffect, useState } from 'react';
import type {
  AppConfig,
  KeyboardSyncState,
  LogEntry,
  MemorySnapshot,
  MusicSyncState,
  PhoneSyncState,
  PythonEnvironmentStatus,
  StartupStatus,
  SystemStateSnapshot,
} from '../types/ipc';

export function useSyncRGB() {
  const [snapshot, setSnapshot] = useState<SystemStateSnapshot | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [keyboard, setKeyboard] = useState<KeyboardSyncState | null>(null);
  const [music, setMusic] = useState<MusicSyncState | null>(null);
  const [phone, setPhone] = useState<PhoneSyncState | null>(null);
  const [startup, setStartup] = useState<StartupStatus | null>(null);
  const [python, setPython] = useState<PythonEnvironmentStatus | null>(null);
  const [memory, setMemory] = useState<MemorySnapshot | null>(null);
  const [windowHidden, setWindowHidden] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    if (!window.syncrgb) {
      setLoadError('Electron IPC bridge (window.syncrgb) is unavailable.');
      setLoading(false);
      return;
    }
    try {
      const [snap, cfg, initialLogs] = await Promise.all([
        window.syncrgb.getSnapshot(),
        window.syncrgb.getConfig(),
        window.syncrgb.getLogs(),
      ]);
      setSnapshot(snap);
      setConfig(cfg);
      setKeyboard(snap.keyboard);
      setMusic(snap.music);
      setPhone(snap.phone);
      setStartup(snap.startup);
      setPython(snap.python);
      setMemory(snap.memory);
      setLogs(initialLogs.slice(-200));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
    if (!window.syncrgb) return;

    const unsubs = [
      window.syncrgb.onKeyboardState((s) => setKeyboard(s)),
      window.syncrgb.onMusicState((s) => setMusic(s)),
      window.syncrgb.onPhoneState((s) => setPhone(s)),
      window.syncrgb.onConfigChanged((c) => setConfig(c)),
      window.syncrgb.onStartupChanged((st) => setStartup(st)),
      window.syncrgb.onMemoryUpdate((m) => setMemory(m)),
      window.syncrgb.onVisibilityChanged((v) => setWindowHidden(v.hidden)),
      window.syncrgb.onLogEntry((entry) =>
        setLogs((prev) => [...prev.slice(-199), entry])
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [loadInitial]);

  const updateConfig = useCallback(async (patch: Partial<AppConfig>) => {
    if (!window.syncrgb) return null;
    const next = await window.syncrgb.updateConfig(patch);
    setConfig(next);
    return next;
  }, []);

  const refreshEnvironment = useCallback(async () => {
    if (!window.syncrgb) return null;
    const env = await window.syncrgb.refreshEnvironment();
    setPython(env);
    return env;
  }, []);

  const sampleMemory = useCallback(async () => {
    if (!window.syncrgb) return null;
    const snap = await window.syncrgb.sampleMemory();
    setMemory(snap);
    return snap;
  }, []);

  const clearLogs = useCallback(async () => {
    await window.syncrgb?.clearLogs();
    setLogs([]);
  }, []);

  return {
    snapshot,
    config,
    keyboard,
    music,
    phone,
    startup,
    python,
    memory,
    windowHidden,
    logs,
    loading,
    loadError,
    reload: loadInitial,
    updateConfig,
    refreshEnvironment,
    sampleMemory,
    clearLogs,
  };
}
