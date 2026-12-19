"""Music Reactive RGB engine for ASUS TUF laptops on Windows.

Captures system playback audio via WASAPI loopback (PyAudioWPatch), analyzes
Bass / Midrange / Treble energy + adaptive onset beats using NumPy FFT, runs
selectable single-zone RGB lighting effects, and drives TufKeyboardController.
"""

from __future__ import annotations

import os

# Keep numeric libraries lightweight in long-running desktop background usage.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "1")

import argparse
from collections import deque
from dataclasses import dataclass
import json
import math
import signal
import sys
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np

try:
    import pyaudiowpatch as pa  # type: ignore
except ImportError as exc:
    pa = None  # type: ignore
    _PYAUDIO_IMPORT_ERROR: Optional[Exception] = exc
else:
    _PYAUDIO_IMPORT_ERROR = None

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from tuf_keyboard import (  # noqa: E402
    TufKeyboardController,
    TufKeyboardError,
    parse_hex_color,
)


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


EFFECT_NAMES = ("bass_pulse", "beat_flash", "spectrum", "smooth_flow")

# Frequency band definitions (Hz)
BASS_BAND = (20.0, 250.0)
MID_BAND = (250.0, 4000.0)
TREBLE_BAND = (4000.0, 16000.0)

COLOR_PALETTES: Dict[str, Tuple[Tuple[int, int, int], Tuple[int, int, int], Tuple[int, int, int]]] = {
    "neon": ((139, 92, 246), (6, 182, 212), (236, 72, 153)),       # Violet, Cyan, Magenta
    "sakuga": ((168, 85, 247), (244, 114, 182), (244, 63, 94)),     # Purple, Sakura, Crimson
    "cyber": ((34, 197, 94), (6, 182, 212), (99, 102, 241)),        # Acid Lime, Cyan, Indigo
    "sunset": ((245, 158, 11), (251, 113, 133), (124, 58, 237)),    # Amber, Coral, Violet
    "ocean": ((37, 99, 235), (20, 184, 166), (56, 189, 248)),       # Deep Blue, Teal, Aqua
}

PALETTE_CHOICES = tuple(COLOR_PALETTES.keys()) + ("custom",)

CONFIG_KEY_MAP: Dict[str, str] = {
    "audioDevice": "audio_device",
    "effect": "effect",
    "sampleRate": "sample_rate",
    "bufferSize": "buffer_size",
    "sensitivity": "sensitivity",
    "noiseGate": "noise_gate",
    "smoothing": "smoothing",
    "bassSensitivity": "bass_sensitivity",
    "midSensitivity": "mid_sensitivity",
    "trebleSensitivity": "treble_sensitivity",
    "brightness": "brightness",
    "beatSensitivity": "beat_sensitivity",
    "flashDuration": "flash_duration",
    "minBeatInterval": "min_beat_interval",
    "transitionSpeed": "transition_speed",
    "smoothness": "smoothness",
    "intensity": "intensity",
    "baseBrightness": "base_brightness",
    "pulseStrength": "pulse_strength",
    "flashIntensity": "flash_intensity",
    "primaryColor": "primary_color",
    "flashColor": "flash_color",
    "customColor": "custom_color",
    "colorPalette": "color_palette",
    "fps": "fps",
    "threshold": "threshold",
    "minUpdateInterval": "min_update_interval",
    "exitColor": "exit_color",
    "biosApply": "bios_apply",
    "hwBrightness": "hw_brightness",
}


class AudioDependencyError(RuntimeError):
    """Raised when PyAudioWPatch is missing."""


class AudioCaptureError(RuntimeError):
    """Raised when WASAPI loopback audio capture cannot start or continue."""


@dataclass
class AudioDeviceInfo:
    index: int
    name: str
    sample_rate: int
    channels: int
    is_default: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return {
            "index": self.index,
            "name": self.name,
            "sampleRate": self.sample_rate,
            "channels": self.channels,
            "isDefault": self.is_default,
        }


@dataclass
class AudioMetrics:
    bass: float = 0.0
    mid: float = 0.0
    treble: float = 0.0
    overall: float = 0.0
    rms: float = 0.0
    beat: bool = False
    beat_intensity: float = 0.0
    bass_raw: float = 0.0
    mid_raw: float = 0.0
    treble_raw: float = 0.0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "bass": round(float(self.bass), 4),
            "mid": round(float(self.mid), 4),
            "treble": round(float(self.treble), 4),
            "overall": round(float(self.overall), 4),
            "rms": round(float(self.rms), 5),
            "beat": bool(self.beat),
            "beatIntensity": round(float(self.beat_intensity), 4),
        }


@dataclass
class MusicReactiveConfig:
    audio_device: str = "default"
    effect: str = "spectrum"
    sample_rate: int = 0  # 0 = Auto (device native WASAPI sample rate)
    buffer_size: int = 1024
    sensitivity: float = 1.0
    noise_gate: float = 0.015
    smoothing: float = 0.25
    bass_sensitivity: float = 1.2
    mid_sensitivity: float = 1.0
    treble_sensitivity: float = 0.9
    brightness: int = 100
    beat_sensitivity: float = 1.3
    flash_duration: int = 120  # ms
    min_beat_interval: int = 180  # ms
    transition_speed: float = 0.35
    smoothness: float = 0.65
    intensity: float = 1.0
    base_brightness: float = 0.12
    pulse_strength: float = 1.0
    flash_intensity: float = 1.0
    primary_color: str = "#8b5cf6"
    flash_color: str = "#f472b6"
    custom_color: str = "#8b5cf6"
    color_palette: str = "neon"
    fps: int = 35
    threshold: int = 2
    min_update_interval: int = 25  # ms
    exit_color: str = "000000"
    bios_apply: bool = False
    hw_brightness: Optional[int] = None

    def normalized(self) -> "MusicReactiveConfig":
        effect = str(self.effect).strip().lower()
        if effect not in EFFECT_NAMES:
            effect = "spectrum"

        palette = str(self.color_palette).strip().lower()
        if palette not in PALETTE_CHOICES:
            palette = "neon"

        buf = int(self.buffer_size)
        if buf not in (256, 512, 1024, 2048, 4096):
            buf = 1024

        sr = int(self.sample_rate)
        if sr < 0 or (sr != 0 and (sr < 8000 or sr > 192000)):
            raise AudioCaptureError(
                f"Invalid sample rate {sr}. Use 0 (Auto) or a supported rate between 8000 and 192000 Hz."
            )

        return MusicReactiveConfig(
            audio_device=str(self.audio_device or "default").strip() or "default",
            effect=effect,
            sample_rate=sr,
            buffer_size=buf,
            sensitivity=float(max(0.1, min(5.0, self.sensitivity))),
            noise_gate=float(max(0.0, min(0.25, self.noise_gate))),
            smoothing=float(max(0.0, min(0.95, self.smoothing))),
            bass_sensitivity=float(max(0.1, min(4.0, self.bass_sensitivity))),
            mid_sensitivity=float(max(0.1, min(4.0, self.mid_sensitivity))),
            treble_sensitivity=float(max(0.1, min(4.0, self.treble_sensitivity))),
            brightness=int(round(_clamp(float(self.brightness), 5, 100))),
            beat_sensitivity=float(max(0.3, min(3.0, self.beat_sensitivity))),
            flash_duration=int(round(_clamp(float(self.flash_duration), 40, 1000))),
            min_beat_interval=int(round(_clamp(float(self.min_beat_interval), 80, 1500))),
            transition_speed=float(max(0.05, min(1.0, self.transition_speed))),
            smoothness=float(max(0.0, min(0.95, self.smoothness))),
            intensity=float(max(0.1, min(2.0, self.intensity))),
            base_brightness=float(max(0.0, min(0.8, self.base_brightness))),
            pulse_strength=float(max(0.2, min(2.5, self.pulse_strength))),
            flash_intensity=float(max(0.2, min(2.0, self.flash_intensity))),
            primary_color=_normalize_hex(self.primary_color, "#8b5cf6"),
            flash_color=_normalize_hex(self.flash_color, "#f472b6"),
            custom_color=_normalize_hex(self.custom_color, "#8b5cf6"),
            color_palette=palette,
            fps=int(round(_clamp(float(self.fps), 5, 60))),
            threshold=int(round(_clamp(float(self.threshold), 0, 40))),
            min_update_interval=int(round(_clamp(float(self.min_update_interval), 16, 250))),
            exit_color=str(self.exit_color or "000000").strip(),
            bios_apply=bool(self.bios_apply),
            hw_brightness=(
                int(_clamp(int(self.hw_brightness), 0, 3))
                if self.hw_brightness is not None
                else None
            ),
        )


def _normalize_hex(value: str, fallback: str) -> str:
    try:
        r, g, b = parse_hex_color(value)
        return f"#{r:02x}{g:02x}{b:02x}"
    except Exception:
        return fallback


def _ensure_pyaudio() -> Any:
    if pa is None:
        raise AudioDependencyError(
            f"PyAudioWPatch is not installed ({_PYAUDIO_IMPORT_ERROR}). "
            "Install with: pip install PyAudioWPatch"
        )
    return pa


def list_loopback_devices() -> Dict[str, Any]:
    """Enumerate Windows WASAPI loopback playback devices without touching microphones."""
    try:
        mod = _ensure_pyaudio()
    except AudioDependencyError as exc:
        return {
            "wasapiAvailable": False,
            "devices": [],
            "defaultIndex": None,
            "defaultName": None,
            "error": str(exc),
        }

    p = None
    try:
        p = mod.PyAudio()
        try:
            p.get_host_api_info_by_type(mod.paWASAPI)
        except OSError as exc:
            return {
                "wasapiAvailable": False,
                "devices": [],
                "defaultIndex": None,
                "defaultName": None,
                "error": f"Windows WASAPI audio driver is unavailable: {exc}",
            }

        default_dev: Optional[Dict[str, Any]] = None
        try:
            default_dev = p.get_default_wasapi_loopback()
        except Exception:
            default_dev = None

        default_idx = int(default_dev["index"]) if default_dev else None
        devices: List[Dict[str, Any]] = []
        for dev in p.get_loopback_device_info_generator():
            if not dev.get("isLoopbackDevice", False):
                continue
            idx = int(dev["index"])
            devices.append(
                AudioDeviceInfo(
                    index=idx,
                    name=str(dev["name"]),
                    sample_rate=int(round(float(dev["defaultSampleRate"]))),
                    channels=max(1, int(dev["maxInputChannels"])),
                    is_default=(default_idx is not None and idx == default_idx),
                ).to_dict()
            )

        if not devices:
            return {
                "wasapiAvailable": True,
                "devices": [],
                "defaultIndex": None,
                "defaultName": None,
                "error": "No Windows playback audio device is currently active for WASAPI loopback.",
            }

        return {
            "wasapiAvailable": True,
            "devices": devices,
            "defaultIndex": default_idx,
            "defaultName": str(default_dev["name"]) if default_dev else devices[0]["name"],
            "error": None,
        }
    except Exception as exc:
        return {
            "wasapiAvailable": False,
            "devices": [],
            "defaultIndex": None,
            "defaultName": None,
            "error": str(exc),
        }
    finally:
        if p is not None:
            try:
                p.terminate()
            except Exception:
                pass


def resolve_loopback_device(pa_instance: Any, mod: Any, selector: str) -> Dict[str, Any]:
    """Resolve user device selector to a valid WASAPI loopback device dictionary."""
    try:
        mod_wasapi = pa_instance.get_host_api_info_by_type(mod.paWASAPI)
        _ = mod_wasapi
    except OSError as exc:
        raise AudioCaptureError(f"WASAPI loopback is unavailable on this system: {exc}") from exc

    loopbacks = [
        dev for dev in pa_instance.get_loopback_device_info_generator() if dev.get("isLoopbackDevice")
    ]
    if not loopbacks:
        raise AudioCaptureError(
            "No Windows playback device is available for WASAPI loopback capture."
        )

    sel = str(selector or "default").strip()
    if sel.lower() == "default":
        try:
            dev = pa_instance.get_default_wasapi_loopback()
            if dev and dev.get("isLoopbackDevice"):
                return dev
        except (OSError, LookupError) as exc:
            raise AudioCaptureError(
                f"Default Windows playback device has no active WASAPI loopback: {exc}"
            ) from exc

    # Try exact integer index lookup among WASAPI loopback devices only.
    try:
        wanted_idx = int(sel)
        for dev in loopbacks:
            if int(dev["index"]) == wanted_idx:
                return dev
        raise AudioCaptureError(
            f"Selected audio device index {wanted_idx} is unavailable or is not a WASAPI loopback device."
        )
    except ValueError:
        pass

    sel_lower = sel.lower()
    for dev in loopbacks:
        if str(dev["name"]).lower() == sel_lower:
            return dev
    for dev in loopbacks:
        if sel_lower in str(dev["name"]).lower():
            return dev

    raise AudioCaptureError(f"Playback audio device '{sel}' could not be found among WASAPI loopback devices.")


class WasapiLoopbackCapture:
    """Thread-safe Windows WASAPI loopback audio capture using PyAudioWPatch."""

    def __init__(
        self,
        device_selector: str = "default",
        sample_rate: int = 0,
        buffer_size: int = 1024,
        on_device_change: Optional[Callable[[AudioDeviceInfo, str], None]] = None,
    ) -> None:
        self.device_selector = device_selector
        self.requested_sample_rate = int(sample_rate)
        self.buffer_size = int(buffer_size)
        self.on_device_change = on_device_change

        self._mod = _ensure_pyaudio()
        self._pa: Any = None
        self._stream: Any = None
        self._lock = threading.Lock()
        self._device_info: Optional[AudioDeviceInfo] = None
        self._active_sample_rate = 48000
        self._active_channels = 2
        self._sample_format = self._mod.paFloat32
        self._mono_slot = np.zeros(self.buffer_size, dtype=np.float32)
        self._frame_seq = 0
        self._last_callback_mono = 0.0
        self._running = False
        self._last_default_check = 0.0

    @property
    def device_info(self) -> Optional[AudioDeviceInfo]:
        return self._device_info

    @property
    def active_sample_rate(self) -> int:
        return self._active_sample_rate

    @property
    def active_channels(self) -> int:
        return self._active_channels

    @property
    def is_running(self) -> bool:
        return self._running

    def start(self) -> AudioDeviceInfo:
        self.stop()
        return self._open_stream(reason="started")

    def _open_stream(self, reason: str) -> AudioDeviceInfo:
        mod = self._mod
        p = mod.PyAudio()
        try:
            dev = resolve_loopback_device(p, mod, self.device_selector)
            channels = max(1, min(8, int(dev["maxInputChannels"])))
            native_rate = max(8000, int(round(float(dev["defaultSampleRate"]))))
            target_rate = native_rate if self.requested_sample_rate == 0 else self.requested_sample_rate

            if target_rate != native_rate:
                try:
                    supported = p.is_format_supported(
                        target_rate,
                        input_device=int(dev["index"]),
                        input_channels=channels,
                        input_format=mod.paFloat32,
                    )
                except ValueError as exc:
                    supported = False
                    raise AudioCaptureError(
                        f"Requested sample rate {target_rate} Hz is not supported by '{dev['name']}' "
                        f"(device native rate is {native_rate} Hz): {exc}"
                    ) from exc
                if not supported:
                    raise AudioCaptureError(
                        f"Requested sample rate {target_rate} Hz is not supported by '{dev['name']}' "
                        f"(native {native_rate} Hz)."
                    )

            fmt = mod.paFloat32
            try:
                p.is_format_supported(
                    target_rate,
                    input_device=int(dev["index"]),
                    input_channels=channels,
                    input_format=mod.paFloat32,
                )
            except Exception:
                fmt = mod.paInt16

            with self._lock:
                self._active_sample_rate = target_rate
                self._active_channels = channels
                self._sample_format = fmt
                if len(self._mono_slot) != self.buffer_size:
                    self._mono_slot = np.zeros(self.buffer_size, dtype=np.float32)
                else:
                    self._mono_slot.fill(0.0)
                self._last_callback_mono = time.monotonic()

            def _callback(in_data: bytes, frame_count: int, _time_info: Any, _status: int) -> Tuple[None, int]:
                if not in_data:
                    return (None, mod.paContinue)
                if self._sample_format == mod.paFloat32:
                    raw = np.frombuffer(in_data, dtype=np.float32)
                else:
                    raw = np.frombuffer(in_data, dtype=np.int16).astype(np.float32) * (1.0 / 32768.0)

                usable = min(frame_count, raw.size // self._active_channels)
                if usable > 0:
                    reshaped = raw[: usable * self._active_channels].reshape(usable, self._active_channels)
                    mono = reshaped.mean(axis=1, dtype=np.float32) if self._active_channels > 1 else reshaped[:, 0]
                    with self._lock:
                        if usable == len(self._mono_slot):
                            np.copyto(self._mono_slot, mono)
                        elif usable > len(self._mono_slot):
                            np.copyto(self._mono_slot, mono[-len(self._mono_slot) :])
                        else:
                            shift = len(self._mono_slot) - usable
                            self._mono_slot[:shift] = self._mono_slot[usable:]
                            self._mono_slot[shift:] = mono
                        self._frame_seq += 1
                        self._last_callback_mono = time.monotonic()
                return (None, mod.paContinue)

            stream = p.open(
                format=fmt,
                channels=channels,
                rate=target_rate,
                frames_per_buffer=self.buffer_size,
                input=True,
                input_device_index=int(dev["index"]),
                stream_callback=_callback,
                start=False,
            )
            stream.start_stream()

            info = AudioDeviceInfo(
                index=int(dev["index"]),
                name=str(dev["name"]),
                sample_rate=target_rate,
                channels=channels,
                is_default=(self.device_selector.lower() == "default"),
            )
            self._pa = p
            self._stream = stream
            self._device_info = info
            self._running = True
            self._last_default_check = time.monotonic()

            if self.on_device_change is not None:
                self.on_device_change(info, reason)
            return info
        except Exception:
            try:
                p.terminate()
            except Exception:
                pass
            raise

    def read_latest(self, out_buffer: np.ndarray) -> Tuple[int, bool]:
        """Copy the latest mono audio buffer without blocking.

        Returns `(frame_seq, is_fresh_audio)` where `is_fresh_audio` is False if
        silence/no recent callback occurred.
        """
        with self._lock:
            np.copyto(out_buffer, self._mono_slot)
            seq = self._frame_seq
            age = time.monotonic() - self._last_callback_mono
        return seq, (age < 1.0)

    def check_health_and_reconnect(self) -> Optional[AudioDeviceInfo]:
        """Verify stream health and follow Windows default playback device changes."""
        if not self._running:
            return None

        now = time.monotonic()
        stream_dead = False
        try:
            if self._stream is None or not self._stream.is_active():
                stream_dead = True
        except Exception:
            stream_dead = True

        # Detect stalled stream callbacks (e.g., USB DAC unplugged)
        with self._lock:
            callback_age = now - self._last_callback_mono
        if callback_age > 2.5:
            stream_dead = True

        # Poll Windows default endpoint periodically if following "default"
        if not stream_dead and self.device_selector.lower() == "default" and (now - self._last_default_check) >= 1.5:
            self._last_default_check = now
            fresh_pa = None
            try:
                fresh_pa = self._mod.PyAudio()
                default_dev = fresh_pa.get_default_wasapi_loopback()
                if self._device_info and str(default_dev["name"]) != self._device_info.name:
                    self._close_only()
                    return self._open_stream(reason="default_device_changed")
            except Exception:
                stream_dead = True
            finally:
                if fresh_pa is not None:
                    try:
                        fresh_pa.terminate()
                    except Exception:
                        pass

        if stream_dead:
            self._close_only()
            return self._open_stream(reason="reconnected")

        return None

    def reconfigure(self, device_selector: Optional[str] = None, sample_rate: Optional[int] = None, buffer_size: Optional[int] = None) -> AudioDeviceInfo:
        if device_selector is not None:
            self.device_selector = device_selector
        if sample_rate is not None:
            self.requested_sample_rate = int(sample_rate)
        if buffer_size is not None and int(buffer_size) != self.buffer_size:
            self.buffer_size = int(buffer_size)
            with self._lock:
                self._mono_slot = np.zeros(self.buffer_size, dtype=np.float32)
        return self.start()

    def _close_only(self) -> None:
        stream = self._stream
        pa_inst = self._pa
        self._stream = None
        self._pa = None
        if stream is not None:
            try:
                if stream.is_active():
                    stream.stop_stream()
            except Exception:
                pass
            try:
                stream.close()
            except Exception:
                pass
        if pa_inst is not None:
            try:
                pa_inst.terminate()
            except Exception:
                pass

    def stop(self) -> None:
        self._running = False
        self._close_only()


class AudioAnalyzer:
    """Real-time NumPy FFT analyzer for Bass, Midrange, Treble, RMS, and beat onset detection."""

    def __init__(
        self,
        sample_rate: int = 48000,
        buffer_size: int = 1024,
        bass_band: Tuple[float, float] = BASS_BAND,
        mid_band: Tuple[float, float] = MID_BAND,
        treble_band: Tuple[float, float] = TREBLE_BAND,
    ) -> None:
        self.bass_band = bass_band
        self.mid_band = mid_band
        self.treble_band = treble_band
        self._sample_rate = 0
        self._buffer_size = 0

        # Pre-allocated buffers and spectral masks
        self._window = np.empty(0, dtype=np.float32)
        self._windowed = np.empty(0, dtype=np.float32)
        self._bass_mask = np.empty(0, dtype=bool)
        self._mid_mask = np.empty(0, dtype=bool)
        self._treble_mask = np.empty(0, dtype=bool)

        # Rolling adaptive peak followers
        self._bass_peak = 0.08
        self._mid_peak = 0.06
        self._treble_peak = 0.04
        self._overall_peak = 0.08

        # Smoothed outputs
        self._bass_smooth = 0.0
        self._mid_smooth = 0.0
        self._treble_smooth = 0.0
        self._overall_smooth = 0.0

        # Beat onset detection state
        self._bass_history: deque[float] = deque(maxlen=24)
        self._prev_bass_energy = 0.0
        self._last_beat_time = 0.0
        self._beat_envelope = 0.0

        self.configure_format(sample_rate, buffer_size)

    def configure_format(self, sample_rate: int, buffer_size: int) -> None:
        sr = max(8000, int(sample_rate))
        bs = max(64, int(buffer_size))
        if sr == self._sample_rate and bs == self._buffer_size:
            return
        self._sample_rate = sr
        self._buffer_size = bs
        self._window = np.hanning(bs).astype(np.float32)
        self._window_norm = float(np.sum(self._window)) * 0.5 or 1.0
        self._windowed = np.zeros(bs, dtype=np.float32)

        freqs = np.fft.rfftfreq(bs, d=1.0 / float(sr))
        self._bass_mask = (freqs >= self.bass_band[0]) & (freqs < self.bass_band[1])
        self._mid_mask = (freqs >= self.mid_band[0]) & (freqs < self.mid_band[1])
        self._treble_mask = (freqs >= self.treble_band[0]) & (freqs <= min(self.treble_band[1], sr * 0.49))

        # Safety fallback if very small buffer causes a band to have zero bins
        if not np.any(self._bass_mask) and len(freqs) > 1:
            self._bass_mask[1 : min(4, len(freqs))] = True
        if not np.any(self._mid_mask) and len(freqs) > 4:
            self._mid_mask[2 : max(3, len(freqs) // 3)] = True
        if not np.any(self._treble_mask) and len(freqs) > 4:
            self._treble_mask[max(1, len(freqs) // 3) :] = True

    def analyze(
        self,
        samples: np.ndarray,
        cfg: MusicReactiveConfig,
        now: Optional[float] = None,
    ) -> AudioMetrics:
        t = time.monotonic() if now is None else float(now)
        if len(samples) != self._buffer_size:
            if len(samples) > self._buffer_size:
                samples = samples[-self._buffer_size :]
            else:
                padded = np.zeros(self._buffer_size, dtype=np.float32)
                padded[-len(samples) :] = samples
                samples = padded

        # Overall RMS
        rms = float(np.sqrt(np.mean(np.square(samples, dtype=np.float32))))

        # Gate silence / sub-threshold noise cleanly
        if rms < cfg.noise_gate or rms < 1e-6:
            decay = 0.72
            self._bass_smooth *= decay
            self._mid_smooth *= decay
            self._treble_smooth *= decay
            self._overall_smooth *= decay
            self._beat_envelope *= 0.65
            self._prev_bass_energy *= decay
            self._bass_history.append(0.0)
            return AudioMetrics(
                bass=self._bass_smooth if self._bass_smooth > 0.004 else 0.0,
                mid=self._mid_smooth if self._mid_smooth > 0.004 else 0.0,
                treble=self._treble_smooth if self._treble_smooth > 0.004 else 0.0,
                overall=self._overall_smooth if self._overall_smooth > 0.004 else 0.0,
                rms=rms,
                beat=False,
                beat_intensity=self._beat_envelope if self._beat_envelope > 0.01 else 0.0,
                bass_raw=0.0,
                mid_raw=0.0,
                treble_raw=0.0,
            )

        # Windowed FFT magnitude
        np.multiply(samples, self._window, out=self._windowed)
        mag = np.abs(np.fft.rfft(self._windowed)) / self._window_norm

        bass_raw = float(np.sqrt(np.mean(np.square(mag[self._bass_mask])))) * cfg.bass_sensitivity * cfg.sensitivity
        mid_raw = float(np.sqrt(np.mean(np.square(mag[self._mid_mask])))) * cfg.mid_sensitivity * cfg.sensitivity
        treble_raw = float(np.sqrt(np.mean(np.square(mag[self._treble_mask])))) * cfg.treble_sensitivity * cfg.sensitivity
        overall_raw = rms * cfg.sensitivity * 2.2

        # Rolling adaptive peak followers (fast rise, slow decay with minimum noise floor)
        self._bass_peak = max(0.035, bass_raw, self._bass_peak * 0.992)
        self._mid_peak = max(0.025, mid_raw, self._mid_peak * 0.992)
        self._treble_peak = max(0.015, treble_raw, self._treble_peak * 0.992)
        self._overall_peak = max(0.04, overall_raw, self._overall_peak * 0.992)

        bass_norm = min(1.0, (bass_raw / self._bass_peak) ** 0.85)
        mid_norm = min(1.0, (mid_raw / self._mid_peak) ** 0.85)
        treble_norm = min(1.0, (treble_raw / self._treble_peak) ** 0.85)
        overall_norm = min(1.0, (overall_raw / self._overall_peak) ** 0.85)

        # Exponential smoothing (lower smoothing = snappier response)
        alpha = 1.0 - max(0.0, min(0.92, cfg.smoothing * 0.92))
        self._bass_smooth = self._bass_smooth + alpha * (bass_norm - self._bass_smooth)
        self._mid_smooth = self._mid_smooth + alpha * (mid_norm - self._mid_smooth)
        self._treble_smooth = self._treble_smooth + alpha * (treble_norm - self._treble_smooth)
        self._overall_smooth = self._overall_smooth + alpha * (overall_norm - self._overall_smooth)

        # Lightweight onset beat detection on raw bass energy flux + adaptive history
        beat_detected = False
        min_interval_s = cfg.min_beat_interval / 1000.0
        if len(self._bass_history) >= 4:
            hist_arr = np.asarray(self._bass_history, dtype=np.float32)
            hist_mean = float(np.mean(hist_arr))
            hist_std = float(np.std(hist_arr))
            # Higher beat_sensitivity makes detection easier (smaller threshold multiplier).
            sens_factor = 1.0 / max(0.35, cfg.beat_sensitivity)
            ratio_thresh = 1.0 + 0.45 * sens_factor
            adaptive_thresh = max(0.02 * sens_factor, hist_mean * ratio_thresh + (0.65 * sens_factor) * hist_std)
            bass_flux = bass_raw - self._prev_bass_energy
            flux_thresh = max(0.008 * sens_factor, hist_mean * 0.22 * sens_factor)

            if (
                bass_raw > adaptive_thresh
                and bass_flux > flux_thresh
                and (t - self._last_beat_time) >= min_interval_s
            ):
                beat_detected = True
                self._last_beat_time = t
                ratio = bass_raw / max(adaptive_thresh, 1e-5)
                self._beat_envelope = min(1.0, max(0.45, (ratio - 0.85) * 0.9))

        if not beat_detected:
            self._beat_envelope = max(0.0, self._beat_envelope * 0.78)

        self._bass_history.append(bass_raw)
        self._prev_bass_energy = bass_raw

        return AudioMetrics(
            bass=float(min(1.0, max(0.0, self._bass_smooth))),
            mid=float(min(1.0, max(0.0, self._mid_smooth))),
            treble=float(min(1.0, max(0.0, self._treble_smooth))),
            overall=float(min(1.0, max(0.0, self._overall_smooth))),
            rms=rms,
            beat=beat_detected,
            beat_intensity=float(min(1.0, max(0.0, self._beat_envelope))),
            bass_raw=bass_raw,
            mid_raw=mid_raw,
            treble_raw=treble_raw,
        )


def _lerp_rgb(a: Tuple[float, float, float], b: Tuple[float, float, float], t: float) -> Tuple[float, float, float]:
    k = max(0.0, min(1.0, float(t)))
    return (
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
    )


def _hsv_to_rgb(h: float, s: float, v: float) -> Tuple[float, float, float]:
    h = h % 1.0
    i = int(h * 6.0)
    f = (h * 6.0) - i
    p = v * (1.0 - s)
    q = v * (1.0 - f * s)
    t = v * (1.0 - (1.0 - f) * s)
    i = i % 6
    if i == 0:
        return (v * 255.0, t * 255.0, p * 255.0)
    if i == 1:
        return (q * 255.0, v * 255.0, p * 255.0)
    if i == 2:
        return (p * 255.0, v * 255.0, t * 255.0)
    if i == 3:
        return (p * 255.0, q * 255.0, v * 255.0)
    if i == 4:
        return (t * 255.0, p * 255.0, v * 255.0)
    return (v * 255.0, p * 255.0, q * 255.0)


class MusicEffectEngine:
    """Computes single-zone RGB output from live AudioMetrics for 4 selectable effects."""

    def __init__(self) -> None:
        self._current_rgb: Tuple[float, float, float] = (0.0, 0.0, 0.0)
        self._flow_phase: float = 0.0
        self._last_flash_time: float = -10.0
        self._flash_peak: float = 0.0
        self._last_time: float = time.monotonic()
        self._preview_until: float = -10.0

    def reset(self) -> None:
        self._current_rgb = (0.0, 0.0, 0.0)
        self._flash_peak = 0.0
        self._last_flash_time = -10.0
        self._preview_until = -10.0

    def notify_color_preview(self, duration_s: float = 1.1) -> None:
        self._preview_until = time.monotonic() + max(0.2, duration_s)
        self._preview_duration = max(0.2, duration_s)

    def compute_color(
        self,
        metrics: AudioMetrics,
        cfg: MusicReactiveConfig,
        now: Optional[float] = None,
    ) -> Tuple[int, int, int]:
        t = time.monotonic() if now is None else float(now)
        dt = max(0.001, min(0.25, t - self._last_time))
        self._last_time = t

        palette = COLOR_PALETTES.get(cfg.color_palette, COLOR_PALETTES["neon"])
        custom_rgb: Optional[Tuple[float, float, float]] = None
        if cfg.color_palette == "custom":
            cr, cg, cb = parse_hex_color(cfg.custom_color)
            custom_rgb = (float(cr), float(cg), float(cb))

        brightness_scale = cfg.brightness / 100.0
        effect = cfg.effect

        if effect == "bass_pulse":
            target = self._effect_bass_pulse(metrics, cfg, palette, custom_rgb)
            blend = max(0.15, min(1.0, cfg.transition_speed * 1.6))
        elif effect == "beat_flash":
            target = self._effect_beat_flash(metrics, cfg, palette, t, custom_rgb)
            blend = max(0.35, min(1.0, cfg.transition_speed * 2.0))
        elif effect == "spectrum":
            target = self._effect_spectrum(metrics, cfg, palette, custom_rgb)
            blend = max(0.10, min(1.0, cfg.transition_speed))
        else:  # smooth_flow
            target = self._effect_smooth_flow(metrics, cfg, palette, dt, custom_rgb)
            blend = max(0.04, min(0.85, (1.0 - cfg.smoothness) * cfg.transition_speed + 0.08))

        # Apply overall user brightness scaling
        scaled = (
            target[0] * brightness_scale,
            target[1] * brightness_scale,
            target[2] * brightness_scale,
        )

        # Ensure immediate physical feedback when selecting a new custom color even during quiet passages
        if custom_rgb is not None and t < self._preview_until:
            dur = getattr(self, "_preview_duration", 1.1)
            preview_floor = 0.80 * ((self._preview_until - t) / dur) * brightness_scale
            scaled = (
                max(scaled[0], custom_rgb[0] * preview_floor),
                max(scaled[1], custom_rgb[1] * preview_floor),
                max(scaled[2], custom_rgb[2] * preview_floor),
            )
            blend = max(blend, 0.78)

        self._current_rgb = _lerp_rgb(self._current_rgb, scaled, blend)
        return (
            int(_clamp(round(self._current_rgb[0]), 0, 255)),
            int(_clamp(round(self._current_rgb[1]), 0, 255)),
            int(_clamp(round(self._current_rgb[2]), 0, 255)),
        )

    def _effect_bass_pulse(
        self,
        metrics: AudioMetrics,
        cfg: MusicReactiveConfig,
        palette: Tuple[Tuple[int, int, int], Tuple[int, int, int], Tuple[int, int, int]],
        custom_rgb: Optional[Tuple[float, float, float]] = None,
    ) -> Tuple[float, float, float]:
        bass = min(1.0, metrics.bass * cfg.pulse_strength * cfg.intensity)
        drop_boost = min(1.0, metrics.beat_intensity * 0.65)
        level = min(
            1.0,
            max(
                cfg.base_brightness if metrics.rms >= cfg.noise_gate else metrics.overall * 0.4,
                bass + drop_boost * 0.35,
            ),
        )

        if custom_rgb is not None:
            # Keep the user's selected hue intact and modulate pulse intensity purely by bass energy
            return (custom_rgb[0] * level, custom_rgb[1] * level, custom_rgb[2] * level)

        pr, pg, pb = parse_hex_color(cfg.primary_color)
        base_col = (float(pr), float(pg), float(pb))
        accent = (float(palette[2][0]), float(palette[2][1]), float(palette[2][2]))
        mixed = _lerp_rgb(base_col, accent, min(0.75, bass * 0.55 + drop_boost * 0.35))
        return (mixed[0] * level, mixed[1] * level, mixed[2] * level)

    def _effect_beat_flash(
        self,
        metrics: AudioMetrics,
        cfg: MusicReactiveConfig,
        palette: Tuple[Tuple[int, int, int], Tuple[int, int, int], Tuple[int, int, int]],
        now: float,
        custom_rgb: Optional[Tuple[float, float, float]] = None,
    ) -> Tuple[float, float, float]:
        if metrics.beat:
            self._last_flash_time = now
            self._flash_peak = max(0.55, min(1.0, metrics.beat_intensity * cfg.flash_intensity))

        flash_elapsed_ms = max(0.0, (now - self._last_flash_time) * 1000.0)
        if flash_elapsed_ms <= float(cfg.flash_duration) and self._flash_peak > 0.0:
            decay = math.exp(-3.0 * (flash_elapsed_ms / max(30.0, float(cfg.flash_duration))))
            flash_amount = min(1.0, self._flash_peak * decay)
        else:
            flash_amount = 0.0

        ambient = cfg.base_brightness * (0.25 + 0.75 * metrics.overall) if metrics.rms >= cfg.noise_gate else 0.0
        if custom_rgb is not None:
            # Hold subtle base level in chosen color and spike brightness cleanly on detected beats
            level = min(1.0, max(ambient, flash_amount))
            return (custom_rgb[0] * level, custom_rgb[1] * level, custom_rgb[2] * level)

        fr, fg, fb = parse_hex_color(cfg.flash_color)
        base_col = (float(palette[0][0]), float(palette[0][1]), float(palette[0][2]))
        flash_col = (float(fr), float(fg), float(fb))

        col = _lerp_rgb(base_col, flash_col, flash_amount)
        level = min(1.0, max(ambient, flash_amount))
        return (col[0] * level, col[1] * level, col[2] * level)

    def _effect_spectrum(
        self,
        metrics: AudioMetrics,
        cfg: MusicReactiveConfig,
        palette: Tuple[Tuple[int, int, int], Tuple[int, int, int], Tuple[int, int, int]],
        custom_rgb: Optional[Tuple[float, float, float]] = None,
    ) -> Tuple[float, float, float]:
        b = min(1.0, metrics.bass * cfg.intensity)
        m = min(1.0, metrics.mid * cfg.intensity)
        h = min(1.0, metrics.treble * cfg.intensity)
        total = b + m + h
        if total <= 1e-5:
            return (0.0, 0.0, 0.0)

        energy = min(1.0, max(metrics.overall * 1.15, (b * 0.45 + m * 0.35 + h * 0.30) * cfg.intensity))
        if custom_rgb is not None:
            # Respond to bass, mid, and treble dynamics while preserving the exact chosen hue
            band_balance = 0.72 + 0.28 * ((b * 0.40 + m * 0.35 + h * 0.25) / max(1e-5, max(b, m, h)))
            level = min(1.0, energy * band_balance + min(0.25, metrics.beat_intensity * 0.20))
            return (custom_rgb[0] * level, custom_rgb[1] * level, custom_rgb[2] * level)

        # Combine weighted palette stops driven by bass / mid / treble dominance
        wb, wm, wh = b / total, m / total, h / total
        c0, c1, c2 = palette
        r = c0[0] * wb + c1[0] * wm + c2[0] * wh
        g = c0[1] * wb + c1[1] * wm + c2[1] * wh
        bl = c0[2] * wb + c1[2] * wm + c2[2] * wh

        return (r * energy, g * energy, bl * energy)

    def _effect_smooth_flow(
        self,
        metrics: AudioMetrics,
        cfg: MusicReactiveConfig,
        palette: Tuple[Tuple[int, int, int], Tuple[int, int, int], Tuple[int, int, int]],
        dt: float,
        custom_rgb: Optional[Tuple[float, float, float]] = None,
    ) -> Tuple[float, float, float]:
        # Advance phase smoothly proportional to audio energy
        velocity = (0.08 + metrics.overall * 0.65 + metrics.treble * 0.25) * (0.4 + cfg.transition_speed * 1.5)
        self._flow_phase = (self._flow_phase + dt * velocity) % 3.0

        energy = min(1.0, max(0.08 if metrics.rms >= cfg.noise_gate else 0.0, (metrics.overall * 0.8 + metrics.bass * 0.4) * cfg.intensity))
        if custom_rgb is not None:
            # Smoothly breathe the selected color's intensity along the flow phase without changing hue
            wave = 0.68 + 0.32 * math.sin((self._flow_phase / 3.0) * 2.0 * math.pi)
            level = min(1.0, max(0.06 if metrics.rms >= cfg.noise_gate else 0.0, energy * wave))
            return (custom_rgb[0] * level, custom_rgb[1] * level, custom_rgb[2] * level)

        idx0 = int(self._flow_phase) % 3
        idx1 = (idx0 + 1) % 3
        frac = self._flow_phase - int(self._flow_phase)
        c0 = (float(palette[idx0][0]), float(palette[idx0][1]), float(palette[idx0][2]))
        c1 = (float(palette[idx1][0]), float(palette[idx1][1]), float(palette[idx1][2]))
        flow_col = _lerp_rgb(c0, c1, frac)

        return (flow_col[0] * energy, flow_col[1] * energy, flow_col[2] * energy)


class VibrantFallback:
    """Keep WASAPI running while the same keyboard owner samples the screen."""

    def __init__(self, settings, now):
        # Load capture dependencies before opening WASAPI so the first pause
        # never blocks the audio loop on module initialization.
        import keyboard_sync
        self.screen = keyboard_sync
        self.settings = settings
        self.last_sound = now
        self.next_capture = now
        self.frames = None
        self.color = None

    def close(self):
        if self.frames is not None:
            self.frames.close()
            self.frames = None
        self.color = None

    def sample(self, now, audible):
        if audible:
            self.last_sound = now
            self.close()
            return None
        if now - self.last_sound < 1.5 or now < self.next_capture:
            return self.color

        options = self.settings
        self.next_capture = now + 1 / max(1, options.get("fps", 30))
        if self.frames is None:
            self.frames = self.screen.frames_mss(options.get("monitor", 0))
        frame, bgr = next(self.frames)
        if frame is None:
            raise RuntimeError("Screen capture unavailable")
        target = self.screen.boost_color(
            *self.screen.extract_vibrant_rgb(frame, is_bgr=bgr),
            saturation=options.get("saturation", 1.6),
            brightness_gain=options.get("gain", 1.45),
            gamma=options.get("gamma", 1.05),
        )
        alpha = options.get("smoothing", 0.3)
        if self.color is None:
            self.color = target
        else:
            self.color = tuple(round(a + alpha * (b - a)) for a, b in zip(self.color, target))
        return self.color


class MusicReactiveRunner:
    """Coordinates WASAPI loopback capture, FFT analysis, effects, and TufKeyboardController."""

    def __init__(
        self,
        config: MusicReactiveConfig,
        use_hardware: bool = True,
        json_events: bool = False,
        duration: float = 0.0,
        screen_settings: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.cfg = config.normalized()
        self.use_hardware = use_hardware
        self.json_events = json_events
        self.duration = float(duration)
        self.screen_settings = screen_settings

        self._cfg_lock = threading.Lock()
        self._stop_event = threading.Event()
        self._pending_device_change: Optional[str] = None
        self._capture: Optional[WasapiLoopbackCapture] = None
        self._analyzer: Optional[AudioAnalyzer] = None
        self._effect_engine = MusicEffectEngine()
        self._kb: Optional[TufKeyboardController] = None

    def _emit(self, event_type: str, **payload: Any) -> None:
        if not self.json_events:
            return
        msg = {"type": event_type, **payload}
        print(json.dumps(msg, ensure_ascii=False), flush=True)

    def request_stop(self) -> None:
        self._stop_event.set()

    def apply_effect(self, effect_name: str) -> None:
        with self._cfg_lock:
            candidate = MusicReactiveConfig(**{**self.cfg.__dict__, "effect": effect_name}).normalized()
            self.cfg = candidate
        self._emit("effect_changed", effect=candidate.effect)

    def apply_partial_config(self, updates: Dict[str, Any]) -> None:
        device_changed = False
        rate_or_buf_changed = False
        new_device = None
        new_rate = None
        new_buf = None
        with self._cfg_lock:
            merged = dict(self.cfg.__dict__)
            # Validate explicit hex color updates loudly so malformed colors are reported rather than silent
            for color_field in ("customColor", "custom_color", "primaryColor", "primary_color", "flashColor", "flash_color"):
                if color_field in updates:
                    try:
                        parse_hex_color(str(updates[color_field]))
                    except Exception as exc:
                        self._emit("error", message=f"Invalid color value for {color_field}: {exc}")
                        return
            for k, v in updates.items():
                mapped = CONFIG_KEY_MAP.get(k, k)
                if mapped in merged:
                    merged[mapped] = v
            try:
                validated = MusicReactiveConfig(**merged).normalized()
            except AudioCaptureError as exc:
                self._emit("error", message=str(exc))
                return

            if validated.audio_device != self.cfg.audio_device:
                device_changed = True
                new_device = validated.audio_device
            if validated.sample_rate != self.cfg.sample_rate or validated.buffer_size != self.cfg.buffer_size:
                rate_or_buf_changed = True
                new_rate = validated.sample_rate
                new_buf = validated.buffer_size
            color_changed = (
                validated.custom_color != self.cfg.custom_color
                or (validated.color_palette == "custom" and self.cfg.color_palette != "custom")
            )
            self.cfg = validated

        if color_changed:
            self._effect_engine.notify_color_preview()

        if (device_changed or rate_or_buf_changed) and self._capture is not None:
            try:
                info = self._capture.reconfigure(
                    device_selector=new_device,
                    sample_rate=new_rate,
                    buffer_size=new_buf,
                )
                if self._analyzer is not None:
                    self._analyzer.configure_format(info.sample_rate, self._capture.buffer_size)
            except Exception as exc:
                self._emit("error", message=f"Audio device reconfiguration failed: {exc}")

    def _start_stdin_listener(self) -> None:
        if sys.stdin is None:
            return

        def _reader() -> None:
            try:
                while not self._stop_event.is_set():
                    line = sys.stdin.readline()
                    if not line:
                        break
                    cmd = line.strip()
                    if not cmd:
                        continue
                    upper = cmd.upper()
                    if upper == "STOP":
                        self.request_stop()
                        break
                    if upper.startswith("EFFECT:"):
                        self.apply_effect(cmd[7:].strip())
                    elif upper.startswith("COLOR:"):
                        self.apply_partial_config({"customColor": cmd[6:].strip(), "colorPalette": "custom"})
                    elif upper.startswith("DEVICE:"):
                        self.apply_partial_config({"audioDevice": cmd[7:].strip()})
                    elif upper.startswith("CONFIG:"):
                        try:
                            payload = json.loads(cmd[7:].strip())
                            if isinstance(payload, dict):
                                self.apply_partial_config(payload)
                        except json.JSONDecodeError as exc:
                            self._emit("error", message=f"Invalid live CONFIG command: {exc}")
            except Exception:
                pass

        t = threading.Thread(target=_reader, name="music-stdin-watcher", daemon=True)
        t.start()

    def run(self) -> int:
        with self._cfg_lock:
            cfg = self.cfg

        fallback = None
        if self.screen_settings is not None:
            fallback = VibrantFallback(self.screen_settings, time.monotonic())

        # 1. Initialize hardware controller if requested
        if self.use_hardware:
            try:
                self._kb = TufKeyboardController(save_to_bios=cfg.bios_apply)
                if cfg.hw_brightness is not None:
                    self._kb.set_brightness(cfg.hw_brightness)
            except TufKeyboardError as exc:
                self._emit("error", message=str(exc))
                print(f"[ERROR] Keyboard hardware unavailable: {exc}", file=sys.stderr, flush=True)
                return 2

        # 2. Initialize WASAPI loopback audio capture (fails loudly if unavailable; never uses mic)
        def _on_device(info: AudioDeviceInfo, reason: str) -> None:
            if self._analyzer is not None and self._capture is not None:
                self._analyzer.configure_format(info.sample_rate, self._capture.buffer_size)
            self._emit("device", **info.to_dict(), reason=reason)

        try:
            self._capture = WasapiLoopbackCapture(
                device_selector=cfg.audio_device,
                sample_rate=cfg.sample_rate,
                buffer_size=cfg.buffer_size,
                on_device_change=_on_device,
            )
            dev_info = self._capture.start()
        except Exception as exc:
            if self._kb is not None:
                self._kb.close()
                self._kb = None
            self._emit("error", message=str(exc))
            print(f"[ERROR] Audio loopback initialization failed: {exc}", file=sys.stderr, flush=True)
            return 3

        self._analyzer = AudioAnalyzer(
            sample_rate=dev_info.sample_rate,
            buffer_size=cfg.buffer_size,
        )

        # Start stdin listener before emitting init so immediate UI commands are never delayed
        self._start_stdin_listener()

        self._emit(
            "init",
            backend=self._kb.backend_info if self._kb else "Dry-Run (No Hardware)",
            audioDevice=dev_info.name,
            deviceIndex=dev_info.index,
            sampleRate=dev_info.sample_rate,
            channels=dev_info.channels,
            effect=cfg.effect,
            fps=cfg.fps,
            brightness=cfg.brightness,
            saveToBios=cfg.bios_apply,
        )

        audio_buf = np.zeros(cfg.buffer_size, dtype=np.float32)
        start_time = time.monotonic()
        last_sent_rgb: Optional[Tuple[int, int, int]] = None
        last_hw_send_time = 0.0
        last_telemetry_time = 0.0
        reconnect_backoff = 0.0
        last_health_check = time.monotonic()
        if fallback is not None:
            fallback.last_sound = start_time
        previous_seq = None
        last_music_color = None

        try:
            while not self._stop_event.is_set():
                loop_start = time.monotonic()
                if self.duration > 0.0 and (loop_start - start_time) >= self.duration:
                    break

                with self._cfg_lock:
                    cfg = self.cfg

                if len(audio_buf) != self._capture.buffer_size:
                    audio_buf = np.zeros(self._capture.buffer_size, dtype=np.float32)

                # Periodic stream / default-device check
                if (loop_start - last_health_check) >= 0.8 and loop_start >= reconnect_backoff:
                    last_health_check = loop_start
                    try:
                        self._capture.check_health_and_reconnect()
                    except Exception as exc:
                        reconnect_backoff = loop_start + 2.0
                        self._emit("error", message=f"Audio device warning: {exc}")

                seq, fresh = self._capture.read_latest(audio_buf)
                # Some WASAPI endpoints stop delivering callbacks entirely on pause.
                if not fresh:
                    audio_buf.fill(0)
                metrics = self._analyzer.analyze(audio_buf, cfg, now=loop_start)
                music_color = self._effect_engine.compute_color(metrics, cfg, now=loop_start)
                screen_color = None
                if fallback is not None:
                    audible = fresh and seq != previous_seq and metrics.rms >= max(cfg.noise_gate, 1e-6)
                    previous_seq = seq
                    if audible and any(music_color):
                        last_music_color = music_color
                    try:
                        screen_color = fallback.sample(loop_start, audible)
                    except Exception as exc:
                        fallback.close()
                        fallback.next_capture = loop_start + 5
                        self._emit("error", message=f"Vibrant fallback: {exc}")
                    # Hold the last lit frame across the pause detection interval.
                    if not audible and last_music_color is not None and metrics.rms < max(cfg.noise_gate, 1e-6):
                        music_color = last_music_color
                r, g, b = screen_color if screen_color is not None else music_color

                # Hardware output gated by threshold & minimum update interval
                min_hw_s = max(cfg.min_update_interval / 1000.0, 1.0 / max(1, cfg.fps))
                diff_ok = (
                    last_sent_rgb is None
                    or max(
                        abs(r - last_sent_rgb[0]),
                        abs(g - last_sent_rgb[1]),
                        abs(b - last_sent_rgb[2]),
                    )
                    >= cfg.threshold
                )
                if diff_ok and (loop_start - last_hw_send_time) >= min_hw_s:
                    last_hw_send_time = loop_start
                    last_sent_rgb = (r, g, b)
                    if self._kb is not None:
                        try:
                            self._kb.set_color(r, g, b, save=cfg.bios_apply)
                        except TufKeyboardError as exc:
                            self._emit("error", message=f"Keyboard write error: {exc}")

                # Throttled telemetry to Electron (~20 Hz max, or immediate on beat onset)
                if self.json_events and (metrics.beat or (loop_start - last_telemetry_time) >= 0.05):
                    last_telemetry_time = loop_start
                    self._emit(
                        "audio",
                        **metrics.to_dict(),
                        vibrantFallback=screen_color is not None,
                        effect=cfg.effect,
                        r=r,
                        g=g,
                        b=b,
                        color=f"#{r:02x}{g:02x}{b:02x}",
                        deviceName=self._capture.device_info.name if self._capture.device_info else "",
                        sampleRate=self._capture.active_sample_rate,
                        latencyMs=round((time.monotonic() - loop_start) * 1000.0, 2),
                    )

                target_dt = 1.0 / max(10, cfg.fps)
                elapsed = time.monotonic() - loop_start
                remaining = target_dt - elapsed
                if remaining > 0.0:
                    self._stop_event.wait(timeout=remaining)
        finally:
            if fallback is not None:
                fallback.close()
            if self._capture is not None:
                self._capture.stop()
            if self._kb is not None:
                try:
                    if self.cfg.exit_color:
                        er, eg, eb = parse_hex_color(self.cfg.exit_color)
                        self._kb.set_color(er, eg, eb, save=False)
                except Exception:
                    pass
                try:
                    self._kb.close()
                except Exception:
                    pass
            self._emit("stopped", reason="clean_shutdown")
        return 0


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Music Reactive RGB controller for ASUS TUF keyboards")
    parser.add_argument("--list-devices", action="store_true", help="Print WASAPI loopback devices as JSON and exit")
    parser.add_argument("--probe-capture", type=float, default=0.0, help="Capture audio for N seconds without hardware and print summary JSON")
    parser.add_argument("--effect", choices=EFFECT_NAMES, default="spectrum")
    parser.add_argument("--device", default="default")
    parser.add_argument("--sample-rate", type=int, default=0, help="0 = Auto (device native sample rate)")
    parser.add_argument("--buffer-size", type=int, default=1024)
    parser.add_argument("--sensitivity", type=float, default=1.0)
    parser.add_argument("--noise-gate", type=float, default=0.015)
    parser.add_argument("--smoothing", type=float, default=0.25)
    parser.add_argument("--bass-sensitivity", type=float, default=1.2)
    parser.add_argument("--mid-sensitivity", type=float, default=1.0)
    parser.add_argument("--treble-sensitivity", type=float, default=0.9)
    parser.add_argument("--brightness", type=int, default=100)
    parser.add_argument("--beat-sensitivity", type=float, default=1.3)
    parser.add_argument("--flash-duration", type=int, default=120)
    parser.add_argument("--min-beat-interval", type=int, default=180)
    parser.add_argument("--transition-speed", type=float, default=0.35)
    parser.add_argument("--smoothness", type=float, default=0.65)
    parser.add_argument("--intensity", type=float, default=1.0)
    parser.add_argument("--base-brightness", type=float, default=0.12)
    parser.add_argument("--pulse-strength", type=float, default=1.0)
    parser.add_argument("--flash-intensity", type=float, default=1.0)
    parser.add_argument("--primary-color", default="#8b5cf6")
    parser.add_argument("--flash-color", default="#f472b6")
    parser.add_argument("--custom-color", default="#8b5cf6")
    parser.add_argument("--palette", choices=PALETTE_CHOICES, default="neon")
    parser.add_argument("--fps", type=int, default=35)
    parser.add_argument("--threshold", type=int, default=2)
    parser.add_argument("--min-update-interval", type=int, default=25)
    parser.add_argument("--exit-color", default="000000")
    parser.add_argument("--bios-apply", action="store_true")
    parser.add_argument("--hw-brightness", type=int, default=None)
    parser.add_argument("--duration", type=float, default=0.0)
    parser.add_argument("--no-hardware", action="store_true")
    parser.add_argument("--json-events", action="store_true")
    parser.add_argument("--config-json", default=None, help="Optional JSON object overriding music config fields")
    return parser.parse_args(argv)


def _probe_capture(seconds: float, device: str, sample_rate: int, buffer_size: int) -> int:
    cap = WasapiLoopbackCapture(
        device_selector=device,
        sample_rate=sample_rate,
        buffer_size=buffer_size,
    )
    info = cap.start()
    analyzer = AudioAnalyzer(sample_rate=info.sample_rate, buffer_size=buffer_size)
    cfg = MusicReactiveConfig().normalized()
    buf = np.zeros(buffer_size, dtype=np.float32)
    end = time.monotonic() + max(0.2, seconds)
    max_rms = 0.0
    max_bass = 0.0
    beats = 0
    seqs = set()
    try:
        while time.monotonic() < end:
            seq, _fresh = cap.read_latest(buf)
            seqs.add(seq)
            m = analyzer.analyze(buf, cfg)
            max_rms = max(max_rms, m.rms)
            max_bass = max(max_bass, m.bass)
            if m.beat:
                beats += 1
            time.sleep(0.02)
    finally:
        cap.stop()
    print(
        json.dumps(
            {
                "ok": True,
                "device": info.to_dict(),
                "framesObserved": len(seqs),
                "maxRms": round(max_rms, 6),
                "maxBass": round(max_bass, 4),
                "beats": beats,
            }
        ),
        flush=True,
    )
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    args = parse_args(argv)

    if args.list_devices:
        print(json.dumps(list_loopback_devices(), ensure_ascii=False), flush=True)
        return 0

    if args.probe_capture > 0.0:
        try:
            return _probe_capture(args.probe_capture, args.device, args.sample_rate, args.buffer_size)
        except Exception as exc:
            print(json.dumps({"ok": False, "error": str(exc)}), flush=True)
            return 1

    cfg = MusicReactiveConfig(
        audio_device=args.device,
        effect=args.effect,
        sample_rate=args.sample_rate,
        buffer_size=args.buffer_size,
        sensitivity=args.sensitivity,
        noise_gate=args.noise_gate,
        smoothing=args.smoothing,
        bass_sensitivity=args.bass_sensitivity,
        mid_sensitivity=args.mid_sensitivity,
        treble_sensitivity=args.treble_sensitivity,
        brightness=args.brightness,
        beat_sensitivity=args.beat_sensitivity,
        flash_duration=args.flash_duration,
        min_beat_interval=args.min_beat_interval,
        transition_speed=args.transition_speed,
        smoothness=args.smoothness,
        intensity=args.intensity,
        base_brightness=args.base_brightness,
        pulse_strength=args.pulse_strength,
        flash_intensity=args.flash_intensity,
        primary_color=args.primary_color,
        flash_color=args.flash_color,
        custom_color=args.custom_color,
        color_palette=args.palette,
        fps=args.fps,
        threshold=args.threshold,
        min_update_interval=args.min_update_interval,
        exit_color=args.exit_color,
        bios_apply=args.bios_apply,
        hw_brightness=args.hw_brightness,
    )

    screen_settings = None
    if args.config_json:
        try:
            overrides = json.loads(args.config_json)
            if isinstance(overrides, dict):
                screen_settings = overrides.get("vibrantFallback")
                merged = dict(cfg.__dict__)
                for k, v in overrides.items():
                    mapped = CONFIG_KEY_MAP.get(k, k)
                    if mapped in merged:
                        merged[mapped] = v
                cfg = MusicReactiveConfig(**merged)
        except Exception as exc:
            if args.json_events:
                print(json.dumps({"type": "error", "message": f"Invalid config-json: {exc}"}), flush=True)
            return 1

    runner = MusicReactiveRunner(
        config=cfg,
        use_hardware=not args.no_hardware,
        json_events=args.json_events,
        duration=args.duration,
        screen_settings=screen_settings,
    )

    def _handle_sig(_sig: int, _frame: Any) -> None:
        runner.request_stop()

    signal.signal(signal.SIGINT, _handle_sig)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_sig)

    return runner.run()


if __name__ == "__main__":
    raise SystemExit(main())
