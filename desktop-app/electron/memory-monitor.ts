import { app } from 'electron';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { AppLogger } from './logger';
import { MemoryProcessStat, MemorySnapshot } from './types';

const execFileAsync = promisify(execFile);

export class MemoryMonitor {
  private timer: NodeJS.Timeout | null = null;
  private latest: MemorySnapshot = {
    timestamp: Date.now(),
    totalWorkingSetMB: 0,
    totalPrivateMB: 0,
    processes: [],
    leakWarning: null,
    sampleCount: 0,
  };
  private historyByRole = new Map<string, number[]>();
  private leakWarned = false;
  private sampling = false;

  constructor(
    private logger: AppLogger,
    private getPythonPids: () => Array<{ pid: number; role: string }>,
    private onUpdate: (snapshot: MemorySnapshot) => void
  ) {}

  getLatest(): MemorySnapshot {
    return { ...this.latest, processes: [...this.latest.processes] };
  }

  start(intervalMs = 8000): void {
    this.stop();
    void this.sample();
    this.timer = setInterval(() => {
      void this.sample();
    }, intervalMs);
  }

  setIntervalMs(intervalMs: number): void {
    this.stop();
    this.timer = setInterval(() => {
      void this.sample();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sample(): Promise<MemorySnapshot> {
    if (this.sampling) return this.getLatest();
    this.sampling = true;
    try {
      const processes: MemoryProcessStat[] = [];
      const metrics = app.getAppMetrics();
      for (const m of metrics) {
        const role =
          m.type === 'Browser'
            ? 'Electron Main'
            : m.type === 'Tab'
              ? 'Electron Renderer'
              : m.type === 'GPU'
                ? 'Electron GPU'
                : `Electron ${m.type}`;
        processes.push({
          pid: m.pid,
          role,
          workingSetMB: Number((m.memory.workingSetSize / 1024).toFixed(2)),
          privateMB: Number(((m.memory.privateBytes ?? m.memory.workingSetSize) / 1024).toFixed(2)),
        });
      }

      const pyList = this.getPythonPids();
      if (pyList.length > 0 && process.platform === 'win32') {
        const pidMap = new Map(pyList.map((p) => [p.pid, p.role]));
        const ids = pyList.map((p) => p.pid).join(',');
        try {
          const psCmd = `Get-Process -Id ${ids} -ErrorAction SilentlyContinue | Select-Object Id, WorkingSet64, PrivateMemorySize64 | ConvertTo-Json -Compress`;
          const { stdout } = await execFileAsync(
            'powershell',
            ['-NoProfile', '-Command', psCmd],
            { timeout: 3000, windowsHide: true }
          );
          const trimmed = stdout.trim();
          if (trimmed) {
            const parsed = JSON.parse(trimmed);
            const rows = Array.isArray(parsed) ? parsed : [parsed];
            for (const row of rows) {
              const pid = Number(row.Id);
              processes.push({
                pid,
                role: pidMap.get(pid) ?? 'Python Worker',
                workingSetMB: Number((Number(row.WorkingSet64 || 0) / (1024 * 1024)).toFixed(2)),
                privateMB: Number((Number(row.PrivateMemorySize64 || 0) / (1024 * 1024)).toFixed(2)),
              });
            }
          }
        } catch {
          // Non-fatal if Python process exited mid-query
        }
      }

      const totalWorkingSetMB = Number(
        processes.reduce((acc, p) => acc + p.workingSetMB, 0).toFixed(2)
      );
      const totalPrivateMB = Number(
        processes.reduce((acc, p) => acc + p.privateMB, 0).toFixed(2)
      );

      const leakWarning = this.evaluateLeakTrend(processes);

      this.latest = {
        timestamp: Date.now(),
        totalWorkingSetMB,
        totalPrivateMB,
        processes,
        leakWarning,
        sampleCount: this.latest.sampleCount + 1,
      };
      this.onUpdate(this.getLatest());
      return this.getLatest();
    } finally {
      this.sampling = false;
    }
  }

  private evaluateLeakTrend(processes: MemoryProcessStat[]): string | null {
    const activeRoles = new Set<string>();
    let detected: string | null = null;

    for (const proc of processes) {
      activeRoles.add(proc.role);
      const series = this.historyByRole.get(proc.role) ?? [];
      series.push(proc.workingSetMB);
      if (series.length > 12) series.shift();
      this.historyByRole.set(proc.role, series);

      // Flag monotonic upward climb of >45 MB across at least 6 samples
      if (series.length >= 6) {
        const recent = series.slice(-6);
        let monotonic = true;
        for (let i = 1; i < recent.length; i++) {
          if (recent[i] < recent[i - 1] - 0.5) {
            monotonic = false;
            break;
          }
        }
        const delta = recent[recent.length - 1] - recent[0];
        if (monotonic && delta > 45) {
          detected = `Sustained memory growth detected in ${proc.role} (+${delta.toFixed(1)} MB over last ${recent.length} samples).`;
        }
      }
    }

    for (const key of this.historyByRole.keys()) {
      if (!activeRoles.has(key)) {
        this.historyByRole.delete(key);
      }
    }

    if (detected && !this.leakWarned) {
      this.leakWarned = true;
      this.logger.warn('app', detected);
    } else if (!detected) {
      this.leakWarned = false;
    }
    return detected;
  }
}
