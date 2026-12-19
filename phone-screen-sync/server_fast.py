import os
import gc
import sys
import time
import json
import uuid
import shutil
import socket
import argparse
import threading
import subprocess
import importlib.util

# Keep OpenBLAS/OMP single-threaded to avoid reserving ~480MB of virtual commit memory.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "1")

import numpy as np
from flask import Flask, render_template, Response, request, jsonify

# Optional capture backends
try:
    import dxcam
except Exception:
    dxcam = None

try:
    import mss
except Exception:
    mss = None

app = Flask(__name__)

# Global variable to store current color
current_color = "#000000"
current_engine = "initializing"
last_error = None
bound_port = 5000
bind_host = "0.0.0.0"
lock = threading.Lock()
connected_clients = {}
clients_lock = threading.Lock()
json_events_enabled = False


_print_lock = threading.Lock()


def emit_event(payload):
    if json_events_enabled:
        with _print_lock:
            sys.stdout.write(f"\n{json.dumps(payload)}\n")
            sys.stdout.flush()


def publish_music(color, engine):
    global current_color, current_engine
    with lock:
        changed = color != current_color
        switched = engine != current_engine
        current_color, current_engine = color, engine
    if switched:
        emit_event({"type": "capture", "engine": engine})
    if changed:
        emit_event({"type": "color", "color": color})


def boost_color(r, g, b):
    """Calculates vibrancy and saturation boost for ambient lighting."""
    max_val = max(r, g, b)
    if max_val < 10:
        return "#000000"

    # Brightness scale
    scale = 255.0 / max_val
    r = min(255.0, r * scale)
    g = min(255.0, g * scale)
    b = min(255.0, b * scale)

    # Saturation boost
    min_val = min(r, g, b)
    r = (r - min_val) * 1.2 + min_val
    g = (g - min_val) * 1.2 + min_val
    b = (b - min_val) * 1.2 + min_val

    r = min(255, max(0, int(r)))
    g = min(255, max(0, int(g)))
    b = min(255, max(0, int(b)))
    return "#{:02x}{:02x}{:02x}".format(r, g, b)


def parse_ppm(raw_bytes):
    """Parses binary PPM image (P6) from grim."""
    pos = 0

    def next_token():
        nonlocal pos
        while pos < len(raw_bytes) and raw_bytes[pos:pos+1] in (b' ', b'\t', b'\r', b'\n'):
            pos += 1
        if pos < len(raw_bytes) and raw_bytes[pos:pos+1] == b'#':
            while pos < len(raw_bytes) and raw_bytes[pos:pos+1] not in (b'\r', b'\n'):
                pos += 1
            return next_token()
        start = pos
        while pos < len(raw_bytes) and raw_bytes[pos:pos+1] not in (b' ', b'\t', b'\r', b'\n'):
            pos += 1
        return raw_bytes[start:pos]

    magic = next_token()
    if magic != b'P6':
        return None
    w = int(next_token())
    h = int(next_token())
    _ = next_token()
    if pos < len(raw_bytes) and raw_bytes[pos:pos+1] in (b' ', b'\t', b'\r', b'\n'):
        pos += 1
    data = raw_bytes[pos:pos + w * h * 3]
    return np.frombuffer(data, dtype=np.uint8).reshape((h, w, 3))


def resolve_wayland_monitor():
    """Detects available monitors on Wayland/Hyprland."""
    monitor_arg = None
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        if args[i] == '--port':
            i += 2
            continue
        elif args[i].startswith('--port='):
            i += 1
            continue
        else:
            monitor_arg = args[i]
            break

    if monitor_arg and not monitor_arg.isdigit():
        return monitor_arg

    try:
        res = subprocess.run(["hyprctl", "monitors", "-j"], capture_output=True, text=True, timeout=2)
        if res.returncode == 0:
            import json
            mons = json.loads(res.stdout)
            real_mons = [m for m in mons if m.get("name") != "phone-display"]
            candidates = real_mons if real_mons else mons

            if monitor_arg and monitor_arg.isdigit():
                idx = int(monitor_arg)
                if 0 <= idx < len(candidates):
                    return candidates[idx].get("name")

            for m in candidates:
                if m.get("focused"):
                    return m.get("name")
            if candidates:
                return candidates[0].get("name")
    except Exception:
        pass
    return None


def get_screen_color_grim():
    """High-performance capture on Linux Wayland using grim (zwlr_screencopy)."""
    global current_color
    output_name = resolve_wayland_monitor()

    cmd = ["grim", "-t", "ppm"]
    if output_name:
        cmd.extend(["-o", output_name])
        print(f"Capture Engine: Grim (Wayland - High Performance) on output: {output_name}")
    else:
        print("Capture Engine: Grim (Wayland - High Performance) on full display")
    cmd.append("-")

    target_fps = 60
    interval = 1.0 / target_fps

    while True:
        t0 = time.perf_counter()
        try:
            res = subprocess.run(cmd, capture_output=True, timeout=1.0)
            if res.returncode == 0 and len(res.stdout) > 20:
                img = parse_ppm(res.stdout)
                if img is not None:
                    height = img.shape[0]
                    crop_margin = int(height * 0.15)
                    # Subsample aggressively for 60 FPS performance
                    pixels = img[crop_margin : height - crop_margin : 50, ::50, :]
                    avg_color = np.mean(pixels, axis=(0, 1))
                    r, g, b = avg_color
                    new_color = boost_color(r, g, b)
                    with lock:
                        current_color = new_color
        except Exception as e:
            time.sleep(0.01)

        elapsed = time.perf_counter() - t0
        sleep_time = interval - elapsed
        if sleep_time > 0.001:
            time.sleep(sleep_time)


def get_screen_color_dxcam(target_idx=0):
    """High-performance capture on Windows using DXCam."""
    global current_color, current_engine, last_error
    print("Starting background capture service (DXCam)...")

    kwargs = {"output_idx": target_idx, "output_color": "BGR", "max_buffer_len": 2}
    if importlib.util.find_spec("cv2") is None:
        kwargs["processor_backend"] = "numpy"
    try:
        camera = dxcam.create(**kwargs)
    except TypeError:
        kwargs.pop("processor_backend", None)
        try:
            camera = dxcam.create(**kwargs)
        except TypeError:
            kwargs.pop("max_buffer_len", None)
            try:
                camera = dxcam.create(**kwargs)
            except Exception as e:
                camera = None
                last_error = f"DXCam init failed ({e}); falling back to MSS"
        except Exception as e:
            camera = None
            last_error = f"DXCam init failed ({e}); falling back to MSS"
    except Exception as e:
        print(f"Error initializing DXCam: {e}")
        camera = None
        last_error = f"DXCam init failed ({e}); falling back to MSS"

    if camera is None:
        if mss is not None:
            print("DXCam unavailable, falling back to MSS...")
            get_screen_color_mss(target_idx + 1)
            return
        last_error = "DXCam camera not found and MSS is unavailable."
        emit_event({"type": "error", "message": last_error})
        print(last_error)
        return

    camera.start(target_fps=60, video_mode=True)
    current_engine = "DXCam (60 FPS)"
    last_error = None
    emit_event({"type": "capture", "engine": current_engine})
    print("Capture Engine: High Performance Mode (DXCam 60 FPS)")

    get_view = getattr(camera, "get_latest_frame_view", None)
    last_emitted_color = None
    try:
        while True:
            try:
                img = get_view() if get_view is not None else camera.get_latest_frame()
                if img is None:
                    time.sleep(0.01)
                    continue

                height = img.shape[0]
                crop_margin = int(height * 0.15)
                pixels = img[crop_margin : height - crop_margin : 50, ::50, :]
                avg_color = np.mean(pixels, axis=(0, 1))
                b, g, r = avg_color

                new_color = boost_color(r, g, b)
                with lock:
                    current_color = new_color
                if new_color != last_emitted_color:
                    last_emitted_color = new_color
                    emit_event({"type": "color", "color": new_color})

                with clients_lock:
                    has_clients = len(connected_clients) > 0
                if not has_clients:
                    time.sleep(0.25)
            except Exception as e:
                last_error = str(e)
                time.sleep(0.05)
    finally:
        try:
            if hasattr(camera, "release"):
                camera.release()
            else:
                camera.stop()
        except Exception:
            pass
        del camera
        gc.collect()


def get_screen_color_mss(monitor_idx=1):
    """Fallback capture using MSS."""
    global current_color, current_engine, last_error
    print("Starting fallback capture service (MSS)...")

    if mss is None:
        last_error = "mss module is not installed."
        emit_event({"type": "error", "message": last_error})
        print(f"Error: {last_error}")
        return

    with mss.mss() as sct:
        if len(sct.monitors) <= monitor_idx or monitor_idx < 1:
            monitor_idx = 1
        if len(sct.monitors) <= 1:
            last_error = "No monitors detected by MSS."
            emit_event({"type": "error", "message": last_error})
            print(f"Error: {last_error}")
            return

        monitor = sct.monitors[monitor_idx]
        current_engine = "MSS (60 FPS)"
        last_error = None
        emit_event({"type": "capture", "engine": current_engine})
        print(f"Capture Engine: MSS on monitor {monitor_idx}: {monitor}")

        last_emitted_color = None
        while True:
            t0 = time.perf_counter()
            try:
                sct_img = sct.grab(monitor)
                img = np.asarray(sct_img)
                height = img.shape[0]
                crop_margin = int(height * 0.15)
                pixels = img[crop_margin : height - crop_margin : 50, ::50, :3]
                avg_color = np.mean(pixels, axis=(0, 1))
                b, g, r = avg_color
                new_color = boost_color(r, g, b)
                with lock:
                    current_color = new_color
                if new_color != last_emitted_color:
                    last_emitted_color = new_color
                    emit_event({"type": "color", "color": new_color})
            except Exception as e:
                last_error = str(e)
                time.sleep(0.05)

            with clients_lock:
                has_clients = len(connected_clients) > 0
            target_interval = (1.0 / 60.0) if has_clients else 0.25
            elapsed = time.perf_counter() - t0
            sleep_time = target_interval - elapsed
            if sleep_time > 0.001:
                time.sleep(sleep_time)


def generate_color_stream(client_ip):
    client_id = uuid.uuid4().hex
    with clients_lock:
        connected_clients[client_id] = client_ip
        count = len(connected_clients)
        ips = sorted(set(connected_clients.values()))
        print(f"\n[+] New Connection: {client_ip}")
        print(f"    Total Connected Devices: {count}")
    emit_event({"type": "clients", "count": count, "client_ips": ips})

    try:
        while True:
            with lock:
                color = current_color
            yield f"data: {color}\n\n"
            time.sleep(0.016)  # Update phone at ~60 FPS
    except GeneratorExit:
        with clients_lock:
            connected_clients.pop(client_id, None)
            count = len(connected_clients)
            ips = sorted(set(connected_clients.values()))
            print(f"\n[-] Device Disconnected: {client_ip}")
            print(f"    Total Connected Devices: {count}")
        emit_event({"type": "clients", "count": count, "client_ips": ips})
    except Exception as e:
        with clients_lock:
            connected_clients.pop(client_id, None)
            count = len(connected_clients)
            ips = sorted(set(connected_clients.values()))
            print(f"\n[!] Connection Error ({client_ip}): {e}")
        emit_event({"type": "clients", "count": count, "client_ips": ips})


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/stream')
def stream():
    client_ip = request.remote_addr
    return Response(generate_color_stream(client_ip), mimetype="text/event-stream")


@app.route('/api/status')
def api_status():
    with lock:
        color = current_color
    with clients_lock:
        count = len(connected_clients)
        ips = sorted(set(connected_clients.values()))
    return jsonify({
        "running": True,
        "implementation": "fast",
        "engine": current_engine,
        "color": color,
        "clients": count,
        "client_ips": ips,
        "port": bound_port,
        "host": bind_host,
        "error": last_error,
    })


def get_available_ips():
    """Detects available network IPv4 addresses including Wi-Fi, Ethernet, and USB Tethering."""
    ips = set()
    try:
        hostname = socket.gethostname()
        for ip in socket.gethostbyname_ex(hostname)[2]:
            if not ip.startswith("127."):
                ips.add(ip)
    except Exception:
        pass

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ips.add(s.getsockname()[0])
    except Exception:
        pass

    if sys.platform.startswith("linux"):
        try:
            res = subprocess.run(["ip", "-br", "addr"], capture_output=True, text=True, timeout=1)
            for line in res.stdout.splitlines():
                parts = line.split()
                if len(parts) >= 3 and parts[1].upper() in ("UP", "UNKNOWN"):
                    for addr in parts[2:]:
                        ip = addr.split("/")[0]
                        if "." in ip and not ip.startswith("127.") and not ip.startswith("172.17."):
                            ips.add(ip)
        except Exception:
            pass

    return sorted(list(ips))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description="High-performance SyncRGB phone sync server.")
    parser.add_argument("monitor_pos", nargs="?", default=None, help="Optional monitor index or Wayland output name.")
    parser.add_argument("--monitor", type=int, default=None, help="0-based monitor index (0 = primary).")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 5000)), help="Port to bind.")
    parser.add_argument("--host", type=str, default="0.0.0.0", help="Host interface to bind (default: 0.0.0.0).")
    parser.add_argument("--music-json", help="Music effect and fallback screen settings")
    parser.add_argument("--json-events", action="store_true", help="Emit structured JSON events for GUI.")
    args, _ = parser.parse_known_args()

    json_events_enabled = args.json_events
    bound_port = args.port
    bind_host = args.host

    monitor_0 = 0
    if args.monitor is not None:
        monitor_0 = max(0, args.monitor)
    elif args.monitor_pos is not None and args.monitor_pos.isdigit():
        # Preserve legacy MSS 1-based positional index if > 0 when DXCam isn't primary, or map safely
        val = int(args.monitor_pos)
        monitor_0 = max(0, val - 1) if (sys.platform != 'win32' or dxcam is None) and val >= 1 else max(0, val)

    print("=============================================")
    print("      HIGH-PERFORMANCE SYNC SERVER           ")
    print("=============================================")
    print("Connect your phone to:")

    ips = get_available_ips()
    primary_url = None
    if bind_host == "127.0.0.1":
        ips = ["127.0.0.1"]
        primary_url = f"http://127.0.0.1:{bound_port}"
        print(f"  {primary_url}")
    elif ips:
        for ip in ips:
            url = f"http://{ip}:{bound_port}"
            print(f"  {url}")
            # Prefer USB tethering if available
            if not primary_url or ip.startswith("10.121."):
                primary_url = url
    else:
        primary_url = f"http://localhost:{bound_port}"
        print(f"  {primary_url}")

    if not json_events_enabled and shutil.which("qrencode") and primary_url:
        print("\nScan QR Code with your phone camera:")
        try:
            subprocess.run(["qrencode", "-t", "ansiutf8", primary_url], timeout=2)
        except Exception:
            pass

    print("\nNOTE: With multiple network interfaces or USB Tethering,")
    print("ensure your phone is connected to the corresponding IP from above.")

    # Start capture thread with best available engine
    if args.music_json:
        from phone_music import run_phone_music
        capture_fn = lambda: run_phone_music(json.loads(args.music_json), publish_music, emit_event)
    elif sys.platform == 'win32' and dxcam is not None:
        capture_fn = lambda: get_screen_color_dxcam(monitor_0)
    elif shutil.which("grim") is not None:
        capture_fn = get_screen_color_grim
    elif mss is not None:
        capture_fn = lambda: get_screen_color_mss(monitor_0 + 1)
    else:
        msg = "No screen capture backend available (need dxcam, grim, or mss)."
        emit_event({"type": "error", "message": msg})
        print(f"Error: {msg}")
        sys.exit(1)

    t = threading.Thread(target=capture_fn, daemon=True)
    t.start()

    emit_event({
        "type": "ready",
        "implementation": "fast",
        "port": bound_port,
        "host": bind_host,
        "ips": ips,
        "primary_url": primary_url,
    })

    app.run(host=bind_host, port=bound_port, debug=False, threaded=True)
