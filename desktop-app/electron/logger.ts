import fs from 'fs';
import path from 'path';
import { LogEntry, LogLevel } from './types';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

export class AppLogger {
  private logFilePath: string;
  private level: LogLevel = 'info';
  private maxFileBytes = 2 * 1024 * 1024;
  private maxBackupFiles = 3;
  private currentFileBytes = 0;
  private buffer: LogEntry[] = [];
  private nextId = 1;
  private maxBuffer = 200;
  private listeners = new Set<(entry: LogEntry) => void>();

  constructor(userDataDir: string) {
    const logsDir = path.join(userDataDir, 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    this.logFilePath = path.join(logsDir, 'syncrgb.log');
    this.refreshFileSize();
    this.rotateIfNeeded();
  }

  getPath(): string {
    return this.logFilePath;
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  configureRotation(maxSizeMB: number, maxFiles: number): void {
    this.maxFileBytes = Math.max(256 * 1024, Math.round(maxSizeMB * 1024 * 1024));
    this.maxBackupFiles = Math.max(1, Math.min(10, Math.round(maxFiles)));
    this.rotateIfNeeded();
  }

  onLog(listener: (entry: LogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getEntries(): LogEntry[] {
    return [...this.buffer];
  }

  clearBuffer(): void {
    this.buffer = [];
  }

  log(level: LogLevel, source: LogEntry['source'], message: string): void {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[this.level]) {
      return;
    }
    const entry: LogEntry = {
      id: this.nextId++,
      timestamp: new Date().toISOString(),
      level,
      source,
      message: message.trimEnd(),
    };
    this.buffer.push(entry);
    if (this.buffer.length > this.maxBuffer) {
      this.buffer.shift();
    }

    const line = `[${entry.timestamp}] [${level.toUpperCase()}] [${source}] ${entry.message}\n`;
    try {
      this.rotateIfNeeded();
      fs.appendFileSync(this.logFilePath, line, 'utf8');
      this.currentFileBytes += Buffer.byteLength(line, 'utf8');
    } catch {
      // Ignore disk write errors to avoid crashing app loop
    }

    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // Ignore renderer detach errors
      }
    }
  }

  debug(source: LogEntry['source'], msg: string): void {
    this.log('debug', source, msg);
  }
  info(source: LogEntry['source'], msg: string): void {
    this.log('info', source, msg);
  }
  warn(source: LogEntry['source'], msg: string): void {
    this.log('warn', source, msg);
  }
  error(source: LogEntry['source'], msg: string): void {
    this.log('error', source, msg);
  }

  private refreshFileSize(): void {
    try {
      if (fs.existsSync(this.logFilePath)) {
        this.currentFileBytes = fs.statSync(this.logFilePath).size;
      } else {
        this.currentFileBytes = 0;
      }
    } catch {
      this.currentFileBytes = 0;
    }
  }

  private rotateIfNeeded(): void {
    try {
      if (this.currentFileBytes < this.maxFileBytes || !fs.existsSync(this.logFilePath)) {
        return;
      }
      for (let idx = this.maxBackupFiles; idx >= 1; idx--) {
        const src = idx === 1 ? this.logFilePath : `${this.logFilePath}.${idx - 1}`;
        const dst = `${this.logFilePath}.${idx}`;
        if (fs.existsSync(src)) {
          if (idx === this.maxBackupFiles && fs.existsSync(dst)) {
            fs.unlinkSync(dst);
          }
          fs.renameSync(src, dst);
        }
      }
      this.currentFileBytes = 0;
    } catch {
      // Non-fatal
    }
  }
}
