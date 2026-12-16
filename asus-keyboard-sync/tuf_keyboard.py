"""ASUS TUF Gaming laptop keyboard RGB controller.

Communicates directly with the ASUS System Control Interface (ATKACPI) driver
on Windows (\\\\.\\ATKACPI) via DeviceIoControl, with Linux sysfs support via
asus-nb-wmi. Requires no third-party dependencies or administrator rights.
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
import os
import struct
import sys
import time
from typing import Optional, Tuple


# Windows Win32 constants
GENERIC_READ = 0x80000000
GENERIC_WRITE = 0x40000000
FILE_SHARE_READ = 0x00000001
FILE_SHARE_WRITE = 0x00000002
OPEN_EXISTING = 3
INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value

# ASUS ATKACPI driver constants (same protocol as G-Helper / Linux asus-wmi)
ATKACPI_DEVICE_PATH = r"\\.\ATKACPI"
IOCTL_ATKACPI = 0x0022240C

METHOD_DSTS = 0x53545344  # ASCII "DSTS" - Device Status (query)
METHOD_DEVS = 0x53564544  # ASCII "DEVS" - Device Set

DEVID_TUF_KB = 0x00100056          # ASUS_WMI_DEVID_TUF_RGB_MODE (primary)
DEVID_TUF_KB2 = 0x0010005A         # Alternate TUF RGB endpoint
DEVID_TUF_KB_BRIGHTNESS = 0x00050021  # ASUS_WMI_DEVID_KBD_BACKLIGHT

DSTS_PRESENCE_BIT = 0x00010000

# Command verbs for TUF RGB mode packet: [cmd, mode, R, G, B, speed]
# 0xB3 applies immediately in volatile EC RAM (safe for real-time streaming).
# 0xB4 applies AND saves to BIOS/NVRAM (avoid calling at high FPS).
CMD_APPLY_VOLATILE = 0xB3
CMD_APPLY_AND_SAVE = 0xB4

MODE_STATIC = 0x00
SPEED_SLOW = 0xE1
SPEED_MEDIUM = 0xEB
SPEED_FAST = 0xF5

# Linux asus-wmi sysfs paths
LINUX_RGB_MODE_PATHS = (
    "/sys/devices/platform/asus-nb-wmi/kbd_rgb_mode",
    "/sys/class/leds/asus::kbd_backlight/kbd_rgb_mode",
)
LINUX_BRIGHTNESS_PATH = "/sys/class/leds/asus::kbd_backlight/brightness"


class TufKeyboardError(RuntimeError):
    """Raised when the ASUS TUF keyboard controller cannot be accessed."""


class TufKeyboardController:
    """Direct controller for ASUS TUF laptop single-zone RGB keyboard."""

    def __init__(self, save_to_bios: bool = False):
        """Open a connection to the TUF keyboard RGB controller.

        Args:
            save_to_bios: If False (default), uses volatile 0xB3 writes so
                high-FPS ambient updates do not wear out BIOS/EC NVRAM.
                Set True only if your firmware ignores 0xB3 or when saving a
                persistent static color.
        """
        self.save_to_bios = save_to_bios
        self._handle: Optional[int] = None
        self._kernel32 = None
        self._rgb_devid: int = DEVID_TUF_KB
        self._linux_rgb_path: Optional[str] = None
        self._closed = False

        if sys.platform == "win32":
            self._init_windows()
        elif sys.platform.startswith("linux"):
            self._init_linux()
        else:
            raise TufKeyboardError(f"Unsupported platform: {sys.platform}")

    def _init_windows(self) -> None:
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)

        k32.CreateFileW.argtypes = [
            wintypes.LPCWSTR,
            wintypes.DWORD,
            wintypes.DWORD,
            wintypes.LPVOID,
            wintypes.DWORD,
            wintypes.DWORD,
            wintypes.HANDLE,
        ]
        k32.CreateFileW.restype = wintypes.HANDLE

        k32.DeviceIoControl.argtypes = [
            wintypes.HANDLE,
            wintypes.DWORD,
            wintypes.LPVOID,
            wintypes.DWORD,
            wintypes.LPVOID,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.DWORD),
            wintypes.LPVOID,
        ]
        k32.DeviceIoControl.restype = wintypes.BOOL

        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        k32.CloseHandle.restype = wintypes.BOOL

        self._kernel32 = k32

        handle = k32.CreateFileW(
            ATKACPI_DEVICE_PATH,
            GENERIC_READ | GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            0,
            None,
        )
        if handle == INVALID_HANDLE_VALUE or handle is None:
            err = ctypes.get_last_error()
            raise TufKeyboardError(
                f"Could not open {ATKACPI_DEVICE_PATH} (Win32 error {err}). "
                "Make sure 'ASUS System Control Interface v3' driver is installed."
            )
        self._handle = handle

        # Detect which TUF RGB device ID the BIOS exposes
        status_primary = self._win_dsts(DEVID_TUF_KB)
        if status_primary is not None and (status_primary & DSTS_PRESENCE_BIT):
            self._rgb_devid = DEVID_TUF_KB
        else:
            status_alt = self._win_dsts(DEVID_TUF_KB2)
            if status_alt is not None and (status_alt & DSTS_PRESENCE_BIT):
                self._rgb_devid = DEVID_TUF_KB2
            else:
                self.close()
                raise TufKeyboardError(
                    "ATKACPI opened, but neither TUF_KB (0x00100056) nor "
                    "TUF_KB2 (0x0010005A) reported present on this laptop."
                )

    def _init_linux(self) -> None:
        for path in LINUX_RGB_MODE_PATHS:
            if os.path.exists(path):
                self._linux_rgb_path = path
                return
        raise TufKeyboardError(
            "ASUS TUF keyboard sysfs interface not found "
            f"(checked {', '.join(LINUX_RGB_MODE_PATHS)}). "
            "Ensure the asus-nb-wmi kernel module is loaded."
        )

    def _win_call_method(self, method_id: int, args: bytes) -> Optional[int]:
        if self._handle is None or self._kernel32 is None:
            raise TufKeyboardError("Controller is closed.")

        in_buf = struct.pack("<II", method_id, len(args)) + args
        out_buf = ctypes.create_string_buffer(16)
        bytes_returned = wintypes.DWORD(0)

        ok = self._kernel32.DeviceIoControl(
            self._handle,
            IOCTL_ATKACPI,
            in_buf,
            len(in_buf),
            out_buf,
            len(out_buf),
            ctypes.byref(bytes_returned),
            None,
        )
        if not ok or bytes_returned.value < 4:
            return None
        return struct.unpack("<I", out_buf.raw[:4])[0]

    def _win_dsts(self, dev_id: int) -> Optional[int]:
        return self._win_call_method(METHOD_DSTS, struct.pack("<I", dev_id))

    def _win_devs(self, dev_id: int, payload: bytes) -> Optional[int]:
        return self._win_call_method(METHOD_DEVS, struct.pack("<I", dev_id) + payload)

    @property
    def backend_info(self) -> str:
        if sys.platform == "win32":
            cmd_hex = "0xB4 (BIOS save)" if self.save_to_bios else "0xB3 (volatile RAM)"
            return f"Windows ATKACPI (devid=0x{self._rgb_devid:08X}, cmd={cmd_hex})"
        return f"Linux sysfs ({self._linux_rgb_path})"

    def get_brightness(self) -> Optional[int]:
        """Return current keyboard backlight level (0..3), or None if unavailable."""
        if sys.platform == "win32":
            val = self._win_dsts(DEVID_TUF_KB_BRIGHTNESS)
            if val is None or not (val & DSTS_PRESENCE_BIT):
                return None
            return val & 0x03
        if os.path.exists(LINUX_BRIGHTNESS_PATH):
            try:
                with open(LINUX_BRIGHTNESS_PATH, "r", encoding="ascii") as f:
                    return int(f.read().strip())
            except OSError:
                return None
        return None

    def set_brightness(self, level: int) -> bool:
        """Set keyboard backlight brightness level (0=off, 1=low, 2=med, 3=high)."""
        level = max(0, min(3, int(level)))
        if sys.platform == "win32":
            payload = struct.pack("<I", 0x80 | level)
            res = self._win_devs(DEVID_TUF_KB_BRIGHTNESS, payload)
            return res == 1
        if os.path.exists(LINUX_BRIGHTNESS_PATH):
            try:
                with open(LINUX_BRIGHTNESS_PATH, "w", encoding="ascii") as f:
                    f.write(f"{level}\n")
                return True
            except OSError:
                return False
        return False

    def set_color(
        self,
        r: int,
        g: int,
        b: int,
        *,
        mode: int = MODE_STATIC,
        speed: int = SPEED_SLOW,
        save: Optional[bool] = None,
    ) -> bool:
        """Set the entire TUF keyboard to a solid RGB color (0..255 per channel)."""
        r = max(0, min(255, int(r)))
        g = max(0, min(255, int(g)))
        b = max(0, min(255, int(b)))
        do_save = self.save_to_bios if save is None else save

        if sys.platform == "win32":
            cmd = CMD_APPLY_AND_SAVE if do_save else CMD_APPLY_VOLATILE
            packet = bytes((cmd, mode & 0xFF, r, g, b, speed & 0xFF))
            res = self._win_devs(self._rgb_devid, packet)
            if res == 1:
                return True
            # Fallback to alternate endpoint if primary did not accept it
            if self._rgb_devid == DEVID_TUF_KB:
                alt_res = self._win_devs(DEVID_TUF_KB2, packet)
                if alt_res == 1:
                    self._rgb_devid = DEVID_TUF_KB2
                    return True
            return False

        assert self._linux_rgb_path is not None
        cmd_flag = 1 if do_save else 0
        speed_idx = 0 if speed == SPEED_SLOW else (1 if speed == SPEED_MEDIUM else 2)
        try:
            with open(self._linux_rgb_path, "w", encoding="ascii") as f:
                f.write(f"{cmd_flag} {mode} {r} {g} {b} {speed_idx}\n")
        except PermissionError as exc:
            raise TufKeyboardError(
                f"Permission denied writing to {self._linux_rgb_path}. "
                "Run ./install_rgb.sh to grant keyboard LED permissions, or run with sudo."
            ) from exc
        return True

    def close(self) -> None:
        if not self._closed:
            self._closed = True
            if self._handle is not None and self._kernel32 is not None:
                self._kernel32.CloseHandle(self._handle)
                self._handle = None

    def __enter__(self) -> "TufKeyboardController":
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self.close()


def parse_hex_color(value: str) -> Tuple[int, int, int]:
    """Parse a hex color string like '#00c8ff' or '00c8ff' into (r, g, b)."""
    s = value.strip().lstrip("#")
    if len(s) != 6:
        raise ValueError(f"Expected 6-digit hex color (e.g. '#00c8ff'), got: {value!r}")
    return int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Test and control ASUS TUF F15 keyboard RGB lighting."
    )
    parser.add_argument(
        "--color",
        type=str,
        help="Set a single static hex color (e.g. ff4400 or #00c8ff).",
    )
    parser.add_argument(
        "--brightness",
        type=int,
        choices=(0, 1, 2, 3),
        help="Set keyboard backlight brightness (0=off .. 3=max).",
    )
    parser.add_argument(
        "--test",
        action="store_true",
        help="Cycle through red, green, blue, and white to verify hardware control.",
    )
    parser.add_argument(
        "--save",
        action="store_true",
        help="Use 0xB4 (save to BIOS) instead of 0xB3 (volatile RAM).",
    )
    args = parser.parse_args()

    with TufKeyboardController(save_to_bios=args.save) as kb:
        print(f"Connected: {kb.backend_info}")
        print(f"Current brightness: {kb.get_brightness()}")

        if args.brightness is not None:
            ok = kb.set_brightness(args.brightness)
            print(f"Set brightness {args.brightness}: {'OK' if ok else 'FAILED'}")

        if args.color:
            r, g, b = parse_hex_color(args.color)
            ok = kb.set_color(r, g, b)
            print(f"Set color #{r:02x}{g:02x}{b:02x}: {'OK' if ok else 'FAILED'}")
            return 0 if ok else 1

        if args.test or args.brightness is None:
            demo = [
                ("Red", (255, 0, 0)),
                ("Green", (0, 255, 0)),
                ("Blue", (0, 100, 255)),
                ("White", (255, 255, 255)),
            ]
            for name, (r, g, b) in demo:
                t0 = time.perf_counter()
                ok = kb.set_color(r, g, b)
                dt_ms = (time.perf_counter() - t0) * 1000
                print(f"  {name:6s} ({r:3d}, {g:3d}, {b:3d}) -> {'OK' if ok else 'FAILED'} ({dt_ms:.2f} ms)")
                time.sleep(0.5)
    return 0


if __name__ == "__main__":
    sys.exit(main())
