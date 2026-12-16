import { app } from 'electron';
import { AppLogger } from './logger';
import { StartupStatus } from './types';

export const STARTUP_ARG = '--autostart';

export class StartupManager {
  private lastError: string | null = null;
  private readonly launchedAtLogin: boolean;

  constructor(private logger: AppLogger) {
    this.launchedAtLogin = process.argv.includes(STARTUP_ARG);
  }

  wasLaunchedAtLogin(): boolean {
    return this.launchedAtLogin;
  }

  getStatus(): StartupStatus {
    if (process.platform !== 'win32') {
      return {
        enabled: false,
        supported: false,
        launchedAtLogin: this.launchedAtLogin,
        mechanism: 'Unsupported on non-Windows platform',
        lastError: null,
      };
    }

    try {
      const settings = app.getLoginItemSettings({
        path: process.execPath,
        args: this.getLoginArgs(),
      });
      return {
        enabled: settings.openAtLogin,
        supported: true,
        launchedAtLogin: this.launchedAtLogin,
        mechanism: 'Windows HKCU Run (Electron LoginItem)',
        lastError: this.lastError,
      };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return {
        enabled: false,
        supported: false,
        launchedAtLogin: this.launchedAtLogin,
        mechanism: 'Windows HKCU Run (Electron LoginItem)',
        lastError: this.lastError,
      };
    }
  }

  setEnabled(enabled: boolean): StartupStatus {
    if (process.platform !== 'win32') {
      this.lastError = 'Windows startup registration is only available on Windows.';
      return this.getStatus();
    }

    if (!app.isPackaged) {
      // In dev mode, registering electron.exe without app path would launch bare Electron.
      // Passing app.getAppPath() ensures dev testing also works if desired.
      this.logger.info('startup', `Updating dev-mode login item (${enabled})`);
    }

    try {
      app.setLoginItemSettings({
        openAtLogin: enabled,
        openAsHidden: false,
        path: process.execPath,
        args: this.getLoginArgs(),
      });
      this.lastError = null;
      this.logger.info('startup', `Windows startup ${enabled ? 'enabled' : 'disabled'} (${process.execPath})`);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.logger.error('startup', `Failed to update startup setting: ${this.lastError}`);
    }

    return this.getStatus();
  }

  private getLoginArgs(): string[] {
    if (app.isPackaged) {
      return [STARTUP_ARG];
    }
    return [app.getAppPath(), STARTUP_ARG];
  }
}
