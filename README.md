# SyncRGB Control Center

An anime-inspired Windows desktop application and ambient lighting suite built around **SyncRGB-Ambient-Light**, combining real-time ASUS TUF keyboard RGB synchronization, local Wi-Fi / USB tethering phone screen synchronization, and **Sakuga VFX** UI physics.

---

## Features

- **ASUS TUF Keyboard Synchronization (`asus-keyboard-sync/`)**
  - Direct Win32 `\\.\ATKACPI` communication (`0xB3` volatile EC RAM writes, optional `0xB4` BIOS save) with Linux `asus-nb-wmi` support preserved.
  - Real-time screen capture via **DXCam** (Windows Desktop Duplication) with automatic **MSS** (and Linux **Grim**) fallback.
  - **Vibrant** color extraction selected by default (18-bucket hue histogram ignoring dark/grey/letterbox areas) plus **Average** mode.
  - Configurable FPS (`5–60`), smoothing (`0.05–1.0`), update threshold, saturation, brightness (`0–3`), monitor index, and exit color.
- **Music Reactive RGB (`asus-keyboard-sync/music_reactive.py`)**
  - Captures live Windows system playback audio via **WASAPI loopback** (`PyAudioWPatch`) — zero microphone or virtual audio cable needed.
  - Real-time **NumPy FFT** analysis into **Bass** (20–250 Hz), **Midrange** (250–4,000 Hz), and **Treble** (4,000–16,000 Hz) energy bands with rolling adaptive normalization, noise gating, and adaptive onset **beat detection**.
  - **Four live-switchable effects:** **Bass Pulse**, **Beat Flash**, **Spectrum**, and **Smooth Flow** driving `TufKeyboardController` (`0xB3` volatile single-zone RGB).
  - **Custom Color Wheel (`Keyboard Color`):** Interactive circular HSV color wheel, Saturation/Brightness bar & sliders, validated HEX (`#RRGGBB`) and RGB readout, live swatch, and 9 quick presets (**Red**, **Orange**, **Yellow**, **Green**, **Cyan**, **Blue**, **Purple**, **Pink**, **White**) with a persistent **Custom Color** palette mode honored across all four effects.
  - Strict **single-controller ownership**: switching between Vibrant, Average, and Music Reactive RGB stops the outgoing backend cleanly before starting the incoming mode.
  - Full Windows **System Tray** support and playback endpoint hot-switch / reconnect recovery.
- **Phone / Browser Screen Sync (`phone-screen-sync/`)**
  - Preserves the Flask HTTP + Server-Sent Events (`/stream`) backend in both **Fast** (`server_fast.py`, 60 FPS) and **Standard** (`server.py`, 15 FPS) implementations.
  - Built-in QR code generation, one-click URL copy, live connected client count/IPs via `/api/status`, and configurable local network bind scope.
- **Desktop Control Center (`desktop-app/`)**
  - Dark-first purple/violet anime UI integrating all **11 official Sakuga VFX** Web Components (`button`, `toggle`, `slider`, `checkbox`, `radio`, `input`, `tabs`, `progress`, `rating`, `toast`, `tooltip`), plus a live **Component Playground**.
  - Persistent validated JSON configuration (`%APPDATA%\syncrgb-control-center\config.json`).
  - Per-user **Windows Startup** registration (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, no admin elevation required) with auto-sync controls and **System Tray** integration.
  - Self-contained Windows x64 NSIS installer (`dist/SyncRGB-Control-Center-Setup.exe`) bundling the Python runtime and required packages.

---

## Technology Stack

- **Desktop & Frontend:** Electron, Electron Builder, React 18, TypeScript, Vite, Tailwind CSS, Sakuga VFX, Lucide React, QRCode
- **Backend:** Python 3.11+, Flask, NumPy, MSS, DXCam, PyAudioWPatch (WASAPI loopback), Win32 ATKACPI (`ctypes`)

---

## Repository Structure

```text
SyncRGB-Ambient-Light/
├── asus-keyboard-sync/     # Preserved Python ASUS TUF controller, screen sync, & Music Reactive engine
├── phone-screen-sync/      # Preserved Flask SSE phone/browser ambient server & templates
├── desktop-app/            # Electron + React + TypeScript + Sakuga VFX desktop application
│   ├── electron/           # Main process, preload IPC bridge, process/startup/tray managers
│   ├── public/sakuga-vfx/  # Official 11 Sakuga VFX scripts
│   ├── scripts/            # Portable Python runtime packager
│   ├── src/                # React pages, hooks, Sakuga wrappers, Tailwind styles
│   └── tests/              # Automated unit & backend integration tests
├── dist/                   # Built Windows installer output (SyncRGB-Control-Center-Setup.exe)
├── README.md               # Project overview & setup guide
└── requirements.txt        # Python dependencies
```

---

## Prerequisites (Hardware / OS Notes)

For **ASUS TUF** laptops (`F15`, `F17`, `A15`, `A17`) on Windows 10/11:
1. Turn **OFF** **Settings → Personalization → Dynamic Lighting**.
2. Set **Armoury Crate → Keyboard Lighting → Static** *(Aura Sync OFF)*.
3. Ensure keyboard backlight brightness is above `0` (`Fn + Up` or via the **Keyboard Sync** page).

---

## Installation & Running

### Option 1: Windows Installer (End Users)
1. Download the latest Windows x64 installer directly from GitHub Releases:
   - **Direct `.exe` download:** [SyncRGB-Control-Center-Setup.exe](https://github.com/Ehtesham-27/SyncRGB-Ambient-Light/releases/latest/download/SyncRGB-Control-Center-Setup.exe)
   - Or browse all versions on [GitHub Releases](https://github.com/Ehtesham-27/SyncRGB-Ambient-Light/releases).
2. Run `SyncRGB-Control-Center-Setup.exe` (x64 per-user NSIS installer) and launch **SyncRGB Control Center** from the Start Menu or Desktop shortcut.
3. No separate Python installation is required — the bundled Python runtime and scripts are included inside the app resources.

### Option 2: Standalone Python CLI (Original Workflow)
```bash
pip install -r requirements.txt
python asus-keyboard-sync/keyboard_sync.py --mode vibrant --monitor 0 --fps 40 --smoothing 0.15 --threshold 1
```
Or run `phone-screen-sync/server_fast.py --port 5000` (see `asus-keyboard-sync/README.md` and `phone-screen-sync/README.md`).

---

## Development Setup

```bash
# 1. Install Python dependencies (Windows)
pip install -r requirements.txt

# 2. Install desktop-app Node dependencies
cd desktop-app
npm install
# If npm v11 blocks postinstall scripts for electron/esbuild:
node node_modules/electron/install.js
node node_modules/esbuild/install.js

# 3. Run in development mode (Vite + Electron)
npm run dev

# 4. Run unit & backend integration tests
npm run test:unit
```

---

## Production Build Instructions (Windows x64)

```bash
cd desktop-app
npm run prepare:python   # Bundles self-contained python-runtime/
npm run dist:win         # Builds renderer, main process, and dist/SyncRGB-Control-Center-Setup.exe
```

---

## Usage Guide

### Windows Startup & System Tray
1. Open **Settings → General & Windows Startup** (or **Automation**).
2. Enable **Launch at Windows Startup** to register a per-user Windows login item (no Administrator prompt needed).
3. Enable **Launch Keyboard Synchronization Automatically** (and optionally **Launch Phone Synchronization Automatically**) and **Start Minimized After Login**.
4. Use **Disable Automatic Synchronization on Startup** if you want the app to launch at login without starting sync services automatically.
5. Closing the window hides SyncRGB to the **System Tray** when **Minimize to System Tray** is enabled. Right-click the tray icon to start/stop sync or choose **Exit** for full process and hardware cleanup.

### Keyboard Synchronization
- Open **Keyboard Sync** (or start directly from **Dashboard** / System Tray).
- **Vibrant** mode is selected by default and persisted in `config.json`. **Average** mode remains selectable.
- Tune **FPS**, **Smoothing**, **Threshold**, **Saturation**, **Monitor**, **Brightness**, **Exit Color**, or **BIOS Apply (`0xB4`)**.

### Music Reactive RGB
- Open **Music Sync** to stream Windows desktop playback audio from Spotify, YouTube, browsers, games, or media players to your ASUS TUF keyboard.
- Choose a playback loopback endpoint (**Windows Default Playback Device** by default, or any active speaker/headphone WASAPI loopback device).
- Click any of the four effect cards (**Bass Pulse**, **Beat Flash**, **Spectrum**, **Smooth Flow**) to switch visuals instantaneously without interrupting audio capture.
- Use the **Keyboard Color** section to pick any color from the circular HSV wheel, HEX input, or quick presets (**Red**, **Orange**, **Yellow**, **Green**, **Cyan**, **Blue**, **Purple**, **Pink**, **White**), or choose **Custom Color** vs. predefined palettes in **Color Palette** — changes apply immediately without restarting audio capture and persist across restarts.
- Expand **Advanced Audio & Lighting Settings** to tune sample rate (`Auto` uses your WASAPI endpoint's native rate), FFT buffer size, noise gate, smoothing, per-band sensitivity, beat timing, color palettes, and hardware update thresholds.

### Phone Synchronization
- Open **Phone Sync**, verify the port (default `5000`) and implementation (**Fast** 60 FPS or **Standard** 15 FPS), and click **Start Server**.
- Scan the generated **QR code** or copy the local URL (`http://<LOCAL_IP>:<PORT>`) on a phone connected to the same Wi-Fi or USB tethering network.
- **Firewall note:** The server binds locally (`0.0.0.0` for LAN or `127.0.0.1` for localhost-only) and never disables Windows Firewall globally. If your phone cannot connect on port `5000`, allow TCP port `5000` on Private networks in Windows Defender Firewall (or run `phone-screen-sync/windows/fix_firewall.bat` as Administrator).

---

## Troubleshooting

- **Keyboard keys do not change color:** Confirm Windows Dynamic Lighting is OFF, Armoury Crate Aura Sync is OFF (Static), and keyboard brightness is > 0 (`Fn + Up`).
- **Phone cannot reach connection URL:** Ensure phone and PC are on the same Wi-Fi/tethering network, check Windows Defender Firewall inbound rules for the configured port, and verify **Bind Scope** is set to `Local Network (0.0.0.0)`.
- **Screen capture shows 0 FPS / Access Denied:** Windows blocks DXGI Desktop Duplication and BitBlt while the workstation is locked or on a UAC secure desktop; capture resumes automatically once unlocked.
- **Music Sync fails with sample rate error:** Windows WASAPI shared-mode loopback only accepts the audio endpoint's native sample rate (typically `48000` Hz). Set **Sample Rate** to `Auto (Device Native)` (`0`) unless your Windows Sound mixer matches the chosen rate.
- **Music Sync reports no playback device:** Ensure speakers or headphones are active in Windows Sound settings. Music Sync intentionally refuses to fall back to a microphone.
- **Where are logs and config stored?** Config is at `%APPDATA%\syncrgb-control-center\config.json` and logs are at `%APPDATA%\syncrgb-control-center\logs\syncrgb.log` (accessible via **Automation → Open Folder**).
