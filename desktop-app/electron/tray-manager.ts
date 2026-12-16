import { Menu, Tray, nativeImage } from 'electron';
import fs from 'fs';
import path from 'path';
import { AppLogger } from './logger';
import { KeyboardSyncState, MusicSyncState, PhoneSyncState } from './types';

export interface TrayCallbacks {
  onOpen: () => void;
  onStartKeyboard: () => void;
  onStopKeyboard: () => void;
  onStartMusic: () => void;
  onStopMusic: () => void;
  onStartPhone: () => void;
  onStopPhone: () => void;
  onToggleStartup: (next: boolean) => void;
  onExit: () => void;
}

export class TrayManager {
  private tray: Tray | null = null;
  private kbStatus: KeyboardSyncState['status'] = 'stopped';
  private musicStatus: MusicSyncState['status'] = 'stopped';
  private phoneStatus: PhoneSyncState['status'] = 'stopped';
  private startupEnabled = false;

  constructor(
    private logger: AppLogger,
    private iconPath: string,
    private callbacks: TrayCallbacks
  ) {}

  init(): void {
    if (this.tray) return;

    let image = nativeImage.createEmpty();
    if (fs.existsSync(this.iconPath)) {
      image = nativeImage.createFromPath(this.iconPath);
    }
    if (image.isEmpty()) {
      // Fallback 16x16 violet icon data URL
      image = nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4T2NkoBAwUqifAa+By16//89g6uQ8A2rAqg8f/jN07djNgK4Jm8FY5AhmMKKlM7g4OBlggMFe/jNgswuXAXgNIGkAbpcM4h2A7A50C0gYMAIA1l0n0M5k60gAAAAASUVORK5CYII='
      );
    }

    this.tray = new Tray(image);
    this.tray.setToolTip('SyncRGB Control Center');
    this.tray.on('double-click', () => {
      this.callbacks.onOpen();
    });
    this.rebuildMenu();
    this.logger.info('tray', `System tray initialized (${path.basename(this.iconPath)})`);
  }

  updateState(params: {
    kbStatus?: KeyboardSyncState['status'];
    musicStatus?: MusicSyncState['status'];
    phoneStatus?: PhoneSyncState['status'];
    startupEnabled?: boolean;
  }): void {
    if (params.kbStatus !== undefined) this.kbStatus = params.kbStatus;
    if (params.musicStatus !== undefined) this.musicStatus = params.musicStatus;
    if (params.phoneStatus !== undefined) this.phoneStatus = params.phoneStatus;
    if (params.startupEnabled !== undefined) this.startupEnabled = params.startupEnabled;
    this.rebuildMenu();
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  private rebuildMenu(): void {
    if (!this.tray) return;

    const kbRunning = this.kbStatus === 'running' || this.kbStatus === 'starting';
    const musicRunning = this.musicStatus === 'running' || this.musicStatus === 'starting';
    const phoneRunning = this.phoneStatus === 'running' || this.phoneStatus === 'starting';

    const menu = Menu.buildFromTemplate([
      {
        label: 'Open SyncRGB',
        click: () => this.callbacks.onOpen(),
      },
      { type: 'separator' },
      {
        label: 'Start Keyboard Sync',
        enabled: !kbRunning,
        click: () => this.callbacks.onStartKeyboard(),
      },
      {
        label: 'Stop Keyboard Sync',
        enabled: kbRunning,
        click: () => this.callbacks.onStopKeyboard(),
      },
      { type: 'separator' },
      {
        label: 'Start Music Sync',
        enabled: !musicRunning,
        click: () => this.callbacks.onStartMusic(),
      },
      {
        label: 'Stop Music Sync',
        enabled: musicRunning,
        click: () => this.callbacks.onStopMusic(),
      },
      { type: 'separator' },
      {
        label: 'Start Phone Sync',
        enabled: !phoneRunning,
        click: () => this.callbacks.onStartPhone(),
      },
      {
        label: 'Stop Phone Sync',
        enabled: phoneRunning,
        click: () => this.callbacks.onStopPhone(),
      },
      { type: 'separator' },
      {
        label: 'Launch at Startup',
        type: 'checkbox',
        checked: this.startupEnabled,
        click: (item) => this.callbacks.onToggleStartup(item.checked),
      },
      { type: 'separator' },
      {
        label: 'Exit',
        click: () => this.callbacks.onExit(),
      },
    ]);

    this.tray.setContextMenu(menu);
    const rgbLabel = musicRunning ? 'Music: Active' : kbRunning ? 'KB: Active' : 'RGB: Off';
    const phLabel = phoneRunning ? 'Phone: Active' : 'Phone: Off';
    this.tray.setToolTip(`SyncRGB Control Center (${rgbLabel} | ${phLabel})`);
  }
}
