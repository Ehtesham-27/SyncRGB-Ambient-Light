import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { AudioDeviceInfo, PythonEnvironmentStatus } from './types';

const execFileAsync = promisify(execFile);

export interface BackendPaths {
  repoRoot: string;
  keyboardSyncScript: string;
  musicReactiveScript: string;
  tufKeyboardScript: string;
  phoneFastScript: string;
  phoneStandardScript: string;
}

export function resolveBackendPaths(isPackaged: boolean, resourcesPath: string, appPath: string): BackendPaths {
  const base = isPackaged
    ? path.join(resourcesPath, 'backend')
    : path.resolve(appPath, '..');

  return {
    repoRoot: base,
    keyboardSyncScript: path.join(base, 'asus-keyboard-sync', 'keyboard_sync.py'),
    musicReactiveScript: path.join(base, 'asus-keyboard-sync', 'music_reactive.py'),
    tufKeyboardScript: path.join(base, 'asus-keyboard-sync', 'tuf_keyboard.py'),
    phoneFastScript: path.join(base, 'phone-screen-sync', 'server_fast.py'),
    phoneStandardScript: path.join(base, 'phone-screen-sync', 'server.py'),
  };
}

export function listPythonCandidates(
  isPackaged: boolean,
  resourcesPath: string,
  repoRoot: string
): Array<{ p: string; src: PythonEnvironmentStatus['source'] }> {
  const candidates: Array<{ p: string; src: PythonEnvironmentStatus['source'] }> = [];
  const seen = new Set<string>();
  const push = (p: string, src: PythonEnvironmentStatus['source']) => {
    const norm = path.normalize(p).toLowerCase();
    if (!seen.has(norm) && fs.existsSync(p)) {
      seen.add(norm);
      candidates.push({ p, src });
    }
  };

  if (isPackaged) {
    push(path.join(resourcesPath, 'python-runtime', 'python.exe'), 'bundled');
  }

  push(path.join(repoRoot, 'asus-keyboard-sync', '.venv', 'Scripts', 'python.exe'), 'venv');
  push(path.join(repoRoot, 'phone-screen-sync', '.venv', 'Scripts', 'python.exe'), 'venv');
  push(path.join(repoRoot, '.venv', 'Scripts', 'python.exe'), 'venv');
  push(path.join(repoRoot, 'desktop-app', 'python-runtime', 'python.exe'), 'bundled');

  if (process.platform === 'win32') {
    // Prefer PATH entries before scanning LocalAppData Python versions
    const pathDirs = (process.env.PATH || '').split(';').filter(Boolean);
    for (const dir of pathDirs) {
      if (dir.toLowerCase().includes('windowsapps')) continue;
      push(path.join(dir, 'python.exe'), 'system');
    }

    const localAppData = process.env.LOCALAPPDATA || '';
    const pyRoot = path.join(localAppData, 'Programs', 'Python');
    if (fs.existsSync(pyRoot)) {
      try {
        const dirs = fs.readdirSync(pyRoot).sort().reverse();
        for (const d of dirs) {
          push(path.join(pyRoot, d, 'python.exe'), 'system');
        }
      } catch {
        // ignore
      }
    }
  }

  return candidates;
}

export async function resolvePythonExecutable(
  isPackaged: boolean,
  resourcesPath: string,
  repoRoot: string
): Promise<{ pythonPath: string | null; source: PythonEnvironmentStatus['source'] }> {
  const candidates = listPythonCandidates(isPackaged, resourcesPath, repoRoot);

  // Pick first candidate that has core dependencies (flask, numpy, mss) installed.
  // Allow generous timeout (12s) so first-run cold antivirus scan on bundled python-runtime never times out.
  for (const c of candidates) {
    try {
      await execFileAsync(c.p, ['-c', 'import flask, numpy, mss, pyaudiowpatch'], {
        timeout: 12000,
        windowsHide: true,
      });
      return { pythonPath: c.p, source: c.src };
    } catch {
      try {
        await execFileAsync(c.p, ['-c', 'import flask, numpy, mss'], {
          timeout: 12000,
          windowsHide: true,
        });
        return { pythonPath: c.p, source: c.src };
      } catch {
        // try next candidate
      }
    }
  }

  if (candidates.length > 0) {
    return { pythonPath: candidates[0].p, source: candidates[0].src };
  }

  return {
    pythonPath: process.platform === 'win32' ? 'python' : 'python3',
    source: 'system',
  };
}

export async function probePythonEnvironment(
  pythonPath: string | null,
  source: PythonEnvironmentStatus['source'],
  backend: BackendPaths
): Promise<PythonEnvironmentStatus> {
  if (!pythonPath) {
    return {
      available: false,
      pythonPath: null,
      source: 'missing',
      pythonVersion: null,
      dependencies: { flask: false, numpy: false, mss: false, dxcam: false, cv2: false, pyaudiowpatch: false },
      hardwareDetected: false,
      hardwareInfo: null,
      hardwareBrightness: null,
      hardwareError: 'Python executable not found.',
      monitors: [],
      localIps: [],
      audioDevices: [],
      audioWasapiAvailable: false,
      audioError: 'Python executable not found.',
      error: 'Python executable not found.',
    };
  }

  const probeScript = `
import importlib.util, json, os, sys
sys.path.insert(0, os.path.dirname(${JSON.stringify(backend.tufKeyboardScript)}))
sys.path.insert(0, os.path.dirname(${JSON.stringify(backend.phoneFastScript)}))

deps = {m: importlib.util.find_spec(m) is not None for m in ("flask", "numpy", "mss", "dxcam", "cv2", "pyaudiowpatch")}
hw_ok = False
hw_info = None
hw_brightness = None
hw_err = None
try:
    import tuf_keyboard
    with tuf_keyboard.TufKeyboardController() as kb:
        hw_ok = True
        hw_info = kb.backend_info
        hw_brightness = kb.get_brightness()
except Exception as e:
    hw_err = str(e)

monitors = []
try:
    import keyboard_sync
    monitors = keyboard_sync.list_monitors()
except Exception:
    pass

ips = []
try:
    import server_fast
    ips = server_fast.get_available_ips()
except Exception:
    pass

audio_res = {"wasapiAvailable": False, "devices": [], "error": None}
try:
    import music_reactive
    audio_res = music_reactive.list_loopback_devices()
except Exception as e:
    audio_res["error"] = str(e)

print(json.dumps({
    "pythonVersion": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
    "executable": sys.executable,
    "dependencies": deps,
    "hardwareDetected": hw_ok,
    "hardwareInfo": hw_info,
    "hardwareBrightness": hw_brightness,
    "hardwareError": hw_err,
    "monitors": monitors,
    "localIps": ips,
    "audioDevices": audio_res.get("devices", []),
    "audioWasapiAvailable": bool(audio_res.get("wasapiAvailable", False)),
    "audioError": audio_res.get("error"),
}))
`.trim();

  try {
    const { stdout } = await execFileAsync(pythonPath, ['-c', probeScript], {
      timeout: 10000,
      windowsHide: true,
    });
    const parsed = JSON.parse(stdout.trim());
    return {
      available: true,
      pythonPath: parsed.executable || pythonPath,
      source,
      pythonVersion: parsed.pythonVersion ?? null,
      dependencies: parsed.dependencies,
      hardwareDetected: Boolean(parsed.hardwareDetected),
      hardwareInfo: parsed.hardwareInfo ?? null,
      hardwareBrightness: parsed.hardwareBrightness ?? null,
      hardwareError: parsed.hardwareError ?? null,
      monitors: Array.isArray(parsed.monitors) ? parsed.monitors : [],
      localIps: Array.isArray(parsed.localIps) ? parsed.localIps : [],
      audioDevices: Array.isArray(parsed.audioDevices) ? parsed.audioDevices : [],
      audioWasapiAvailable: Boolean(parsed.audioWasapiAvailable),
      audioError: parsed.audioError ?? null,
      error: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      available: false,
      pythonPath,
      source,
      pythonVersion: null,
      dependencies: { flask: false, numpy: false, mss: false, dxcam: false, cv2: false, pyaudiowpatch: false },
      hardwareDetected: false,
      hardwareInfo: null,
      hardwareBrightness: null,
      hardwareError: msg,
      monitors: [],
      localIps: [],
      audioDevices: [],
      audioWasapiAvailable: false,
      audioError: msg,
      error: `Failed to execute Python (${pythonPath}): ${msg}`,
    };
  }
}

export async function listAudioDevices(
  pythonPath: string | null,
  musicScript: string
): Promise<{ wasapiAvailable: boolean; devices: AudioDeviceInfo[]; error: string | null }> {
  if (!pythonPath || !fs.existsSync(musicScript)) {
    return { wasapiAvailable: false, devices: [], error: 'Python runtime or music_reactive.py missing.' };
  }
  try {
    const { stdout } = await execFileAsync(pythonPath, [musicScript, '--list-devices'], {
      timeout: 5000,
      windowsHide: true,
    });
    const parsed = JSON.parse(stdout.trim());
    return {
      wasapiAvailable: Boolean(parsed.wasapiAvailable),
      devices: Array.isArray(parsed.devices) ? parsed.devices : [],
      error: parsed.error ?? null,
    };
  } catch (err) {
    return {
      wasapiAvailable: false,
      devices: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function runHardwareAction(
  pythonPath: string,
  tufKeyboardScript: string,
  args: string[]
): Promise<{ ok: boolean; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(pythonPath, [tufKeyboardScript, ...args], {
      timeout: 8000,
      windowsHide: true,
    });
    return { ok: true, output: (stdout || stderr || 'OK').trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, output: msg };
  }
}
