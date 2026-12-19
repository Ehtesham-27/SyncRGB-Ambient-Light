import os
import sys
import time
import json
import uuid
import shutil
import socket
import argparse
import threading
import subprocess

# Keep OpenBLAS/OMP single-threaded to avoid reserving ~480MB of virtual commit memory.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "1")

import numpy as np
from flask import Flask, render_template, Response, request, jsonify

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
    max_val = max(r, g, b)
    if max_val < 10:
        return "#000000"

    scale = 255.0 / max_val
    r = min(255.0, r * scale)
    g = min(255.0, g * scale)
    b = min(255.0, b * scale)

    # Boost Saturation
    min_val = min(r, g, b)
    r = (r - min_val) * 1.2 + min_val
    g = (g - min_val) * 1.2 + min_val
    b = (b - min_val) * 1.2 + min_val

    r = min(255, max(0, int(r)))
    g = min(255, max(0, int(g)))
    b = min(255, max(0, int(b)))
    return "#{:02x}{:02x}{:02x}".format(r, g, b)


def parse_ppm(raw_bytes):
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
    global current_color
    output_name = resolve_wayland_monitor()

    cmd = ["grim", "-t", "ppm"]
    if output_name:
        cmd.extend(["-o", output_name])
        print(f"Capturing Wayland Output: {output_name}")
    else:
        print("Capturing entire Wayland display")
    cmd.append("-")

    while True:
        last_time = time.time()
        try:
            res = subprocess.run(cmd, capture_output=True, timeout=1.0)
            if res.returncode == 0 and len(res.stdout) > 20:
                img = parse_ppm(res.stdout)
                if img is not None:
                    height = img.shape[0]
                    crop_margin = int(height * 0.15)
                    pixels = img[crop_margin : height - crop_margin : 100, ::100, :]
                    avg_color = np.mean(pixels, axis=(0, 1))
                    r, g, b = avg_color
                    new_color = boost_color(r, g, b)
                    with lock:
                        current_color = new_color
        except Exception as e:
            print(f"Error capturing screen: {e}")
            time.sleep(1)

        # 15 FPS standard mode
        elapsed = time.time() - last_time
        if elapsed < 0.066:
            time.sleep(0.066 - elapsed)


def get_screen_color_mss(monitor_idx=1):
    global current_color, current_engine, last_error
    print("Initializing Screen Capture (MSS)...")

    if mss is None:
        last_error = "mss module is not installed."
        emit_event({"type": "error", "message": last_error})
        print(f"Error: {last_error}")
        return

    with mss.mss() as sct:
        print("Monitors found:", sct.monitors)
        if len(sct.monitors) <= monitor_idx or monitor_idx < 1:
            print(f"Error: Monitor {monitor_idx} not found! Defaulting to 1.")
            monitor_idx = 1

        if len(sct.monitors) <= 1:
            last_error = "No monitors detected!"
            emit_event({"type": "error", "message": last_error})
            print(f"Error: {last_error}")
            return

        monitor = sct.monitors[monitor_idx]
        current_engine = "MSS (15 FPS)"
        last_error = None
        emit_event({"type": "capture", "engine": current_engine})
        print(f"Capturing Monitor {monitor_idx}: {monitor}")

        last_emitted_color = None
        while True:
            last_time = time.time()
            try:
                sct_img = sct.grab(monitor)
                img = np.asarray(sct_img)
                height = img.shape[0]
                crop_margin = int(height * 0.15)
                img_cropped = img[crop_margin : height - crop_margin, :, :3]
                pixels = img_cropped[::100, ::100, :]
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
                print(f"Error capturing screen: {e}")
                time.sleep(1)

            with clients_lock:
                has_clients = len(connected_clients) > 0
            target_interval = 0.066 if has_clients else 0.25
            elapsed = time.time() - last_time
            if elapsed < target_interval:
                time.sleep(target_interval - elapsed)


def get_screen_color(monitor_idx=1):
    if os.environ.get("WAYLAND_DISPLAY") and shutil.which("grim"):
        get_screen_color_grim()
    else:
        get_screen_color_mss(monitor_idx)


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
            time.sleep(0.066)  # ~15 FPS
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
        "implementation": "standard",
        "engine": current_engine,
        "color": color,
        "clients": count,
        "client_ips": ips,
        "port": bound_port,
        "host": bind_host,
        "error": last_error,
    })


def get_available_ips():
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
    parser = argparse.ArgumentParser(description="Standard SyncRGB phone sync server.")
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

    monitor_1 = 1
    if args.monitor is not None:
        monitor_1 = max(1, args.monitor + 1)
    elif args.monitor_pos is not None and args.monitor_pos.isdigit():
        monitor_1 = max(1, int(args.monitor_pos))

    print("Starting Screen Sync Server...")
    print("Connect your phone/projector to:")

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

    print("\nIf using USB Tethering, ensure your phones can reach this IP.")

    if args.music_json:
        from phone_music import run_phone_music
        capture_fn = lambda: run_phone_music(json.loads(args.music_json), publish_music, emit_event)
    else:
        capture_fn = lambda: get_screen_color(monitor_1)

    t = threading.Thread(target=capture_fn, daemon=True)
    t.start()

    emit_event({
        "type": "ready",
        "implementation": "standard",
        "port": bound_port,
        "host": bind_host,
        "ips": ips,
        "primary_url": primary_url,
    })

    app.run(host=bind_host, port=bound_port, debug=False, threaded=True)
