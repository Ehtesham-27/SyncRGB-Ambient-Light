"""Synthetic & unit tests for SyncRGB Music Reactive engine."""

from __future__ import annotations

import math
import os
import sys
import unittest

import numpy as np

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SYNC_DIR = os.path.join(REPO_ROOT, "asus-keyboard-sync")
if SYNC_DIR not in sys.path:
    sys.path.insert(0, SYNC_DIR)

from music_reactive import (  # noqa: E402
    VibrantFallback,
    AudioAnalyzer,
    AudioCaptureError,
    MusicEffectEngine,
    MusicReactiveConfig,
    MusicReactiveRunner,
    EFFECT_NAMES,
    list_loopback_devices,
)


def make_sine(freq_hz: float, amplitude: float = 0.5, sample_rate: int = 48000, frames: int = 1024, phase: float = 0.0) -> np.ndarray:
    t = (np.arange(frames, dtype=np.float32) / float(sample_rate)) + phase
    return (amplitude * np.sin(2.0 * math.pi * freq_hz * t)).astype(np.float32)


class TestMusicReactiveEngine(unittest.TestCase):
    def test_vibrant_pause_and_resume(self):
        from unittest.mock import patch
        fallback = VibrantFallback({"monitor": 1}, 0)
        frame = np.zeros((400, 400, 3), dtype=np.uint8)
        frame[:, :, 2] = 255
        with patch("keyboard_sync.frames_mss", return_value=((frame, True) for _ in range(3))) as capture:
            self.assertIsNone(fallback.sample(1, True))
            self.assertIsNone(fallback.sample(2.4, False))
            capture.assert_not_called()
            self.assertEqual(fallback.sample(2.5, False), (255, 0, 0))
            capture.assert_called_once_with(1)
            self.assertIsNone(fallback.sample(2.51, True))
            self.assertIsNone(fallback.frames)
            self.assertIsNone(fallback.sample(3, False))

    def test_silence_stays_gated(self) -> None:
        analyzer = AudioAnalyzer(sample_rate=48000, buffer_size=1024)
        cfg = MusicReactiveConfig(noise_gate=0.015).normalized()
        silence = np.zeros(1024, dtype=np.float32)
        metrics = analyzer.analyze(silence, cfg, now=1.0)
        self.assertEqual(metrics.rms, 0.0)
        self.assertEqual(metrics.bass, 0.0)
        self.assertEqual(metrics.mid, 0.0)
        self.assertEqual(metrics.treble, 0.0)
        self.assertFalse(metrics.beat)

    def test_frequency_band_separation(self) -> None:
        cfg = MusicReactiveConfig(smoothing=0.0, noise_gate=0.005).normalized()

        # Pure Bass (80 Hz)
        a_bass = AudioAnalyzer(sample_rate=48000, buffer_size=2048)
        m_bass = a_bass.analyze(make_sine(80.0, 0.5, 48000, 2048), cfg, now=1.0)
        self.assertGreater(m_bass.bass_raw, m_bass.mid_raw * 3.0)
        self.assertGreater(m_bass.bass_raw, m_bass.treble_raw * 3.0)

        # Pure Midrange (1200 Hz)
        a_mid = AudioAnalyzer(sample_rate=48000, buffer_size=2048)
        m_mid = a_mid.analyze(make_sine(1200.0, 0.5, 48000, 2048), cfg, now=1.0)
        self.assertGreater(m_mid.mid_raw, m_mid.bass_raw * 3.0)
        self.assertGreater(m_mid.mid_raw, m_mid.treble_raw * 3.0)

        # Pure Treble (9000 Hz)
        a_treble = AudioAnalyzer(sample_rate=48000, buffer_size=2048)
        m_treble = a_treble.analyze(make_sine(9000.0, 0.5, 48000, 2048), cfg, now=1.0)
        self.assertGreater(m_treble.treble_raw, m_treble.bass_raw * 3.0)
        self.assertGreater(m_treble.treble_raw, m_treble.mid_raw * 3.0)

    def test_adaptive_normalization_quiet_and_loud(self) -> None:
        cfg = MusicReactiveConfig(smoothing=0.0, noise_gate=0.005, sensitivity=1.0).normalized()
        a_quiet = AudioAnalyzer(sample_rate=48000, buffer_size=1024)
        quiet_sig = make_sine(90.0, 0.05, 48000, 1024)
        for i in range(15):
            m_q = a_quiet.analyze(quiet_sig, cfg, now=1.0 + i * 0.03)

        a_loud = AudioAnalyzer(sample_rate=48000, buffer_size=1024)
        loud_sig = make_sine(90.0, 0.80, 48000, 1024)
        for i in range(15):
            m_l = a_loud.analyze(loud_sig, cfg, now=1.0 + i * 0.03)

        self.assertGreater(m_q.bass, 0.25)
        self.assertLessEqual(m_l.bass, 1.0)

    def test_beat_detection_and_cooldown(self) -> None:
        analyzer = AudioAnalyzer(sample_rate=48000, buffer_size=1024)
        cfg = MusicReactiveConfig(
            smoothing=0.1,
            noise_gate=0.005,
            beat_sensitivity=1.4,
            min_beat_interval=200,
        ).normalized()

        steady = make_sine(70.0, 0.08, 48000, 1024) + make_sine(1000.0, 0.05, 48000, 1024)
        kick = make_sine(70.0, 0.75, 48000, 1024)

        beats = []
        t = 0.0
        # Steady floor followed by periodic kick bursts every ~0.5s
        for frame in range(60):
            t += 0.025
            sig = kick if frame in (12, 32, 52) else steady
            m = analyzer.analyze(sig, cfg, now=t)
            if m.beat:
                beats.append((frame, t))

        self.assertGreaterEqual(len(beats), 2)
        for idx in range(1, len(beats)):
            dt_ms = (beats[idx][1] - beats[idx - 1][1]) * 1000.0
            self.assertGreaterEqual(dt_ms, 199.0)

    def test_all_four_effects_generate_valid_rgb(self) -> None:
        analyzer = AudioAnalyzer(sample_rate=48000, buffer_size=1024)
        engine = MusicEffectEngine()
        mixed = make_sine(70.0, 0.55, 48000, 1024) + make_sine(1500.0, 0.35, 48000, 1024) + make_sine(8000.0, 0.25, 48000, 1024)

        for effect_name in EFFECT_NAMES:
            engine.reset()
            cfg = MusicReactiveConfig(effect=effect_name, brightness=90, smoothing=0.0).normalized()
            colors = []
            for step in range(10):
                sig = mixed if step != 4 else mixed * 1.4
                m = analyzer.analyze(sig, cfg, now=float(step) * 0.04)
                if step == 4 and effect_name == "beat_flash":
                    m.beat = True
                    m.beat_intensity = 0.95
                r, g, b = engine.compute_color(m, cfg, now=float(step) * 0.04)
                self.assertTrue(0 <= r <= 255 and 0 <= g <= 255 and 0 <= b <= 255)
                colors.append((r, g, b))
            self.assertTrue(any(max(c) > 20 for c in colors), f"Effect {effect_name} stayed dark")

    def test_config_validation_rejects_invalid_sample_rate(self) -> None:
        with self.assertRaises(AudioCaptureError):
            MusicReactiveConfig(sample_rate=1234).normalized()

    def test_custom_color_honored_across_all_four_effects(self) -> None:
        analyzer = AudioAnalyzer(sample_rate=48000, buffer_size=1024)
        engine = MusicEffectEngine()
        mixed = (
            make_sine(70.0, 0.55, 48000, 1024)
            + make_sine(1500.0, 0.35, 48000, 1024)
            + make_sine(8000.0, 0.25, 48000, 1024)
        )

        # Pure Red (#ff0000) must produce R > 20 and G == 0, B == 0 for ALL four effects
        for effect_name in EFFECT_NAMES:
            engine.reset()
            cfg = MusicReactiveConfig(
                effect=effect_name,
                color_palette="custom",
                custom_color="#ff0000",
                brightness=100,
                smoothing=0.0,
            ).normalized()
            colors = []
            for step in range(10):
                sig = mixed if step != 4 else mixed * 1.4
                m = analyzer.analyze(sig, cfg, now=float(step) * 0.04)
                if step == 4 and effect_name == "beat_flash":
                    m.beat = True
                    m.beat_intensity = 0.95
                r, g, b = engine.compute_color(m, cfg, now=float(step) * 0.04)
                self.assertEqual(g, 0, f"{effect_name} leaked green channel on custom red: {(r, g, b)}")
                self.assertEqual(b, 0, f"{effect_name} leaked blue channel on custom red: {(r, g, b)}")
                colors.append((r, g, b))
            self.assertTrue(any(r > 20 for r, _, _ in colors), f"{effect_name} stayed dark on custom red")

    def test_live_custom_color_update_and_validation(self) -> None:
        runner = MusicReactiveRunner(
            MusicReactiveConfig(color_palette="custom", custom_color="#ff0000"),
            use_hardware=False,
        )
        errors = []
        runner._emit = lambda event_type, **payload: errors.append((event_type, payload))  # type: ignore[method-assign]

        # Invalid hex must emit explicit error without clobbering existing custom color
        runner.apply_partial_config({"customColor": "ZZZZZZ"})
        self.assertEqual(runner.cfg.custom_color, "#ff0000")
        self.assertTrue(any(t == "error" for t, _ in errors))

        # Valid update switches cleanly and preserves across effect switch
        runner.apply_partial_config({"customColor": "0055FF", "colorPalette": "custom"})
        self.assertEqual(runner.cfg.custom_color, "#0055ff")
        self.assertEqual(runner.cfg.color_palette, "custom")
        runner.apply_effect("beat_flash")
        self.assertEqual(runner.cfg.effect, "beat_flash")
        self.assertEqual(runner.cfg.custom_color, "#0055ff")
        self.assertEqual(runner.cfg.color_palette, "custom")

    def test_wasapi_device_discovery_non_microphone(self) -> None:
        res = list_loopback_devices()
        self.assertIn("wasapiAvailable", res)
        self.assertIn("devices", res)
        if res["devices"]:
            for dev in res["devices"]:
                self.assertIn("name", dev)
                self.assertGreater(dev["sampleRate"], 0)


if __name__ == "__main__":
    unittest.main()
