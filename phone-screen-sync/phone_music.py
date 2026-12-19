"""Feed Windows playback colors to the phone SSE server without keyboard access."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "asus-keyboard-sync"))
from music_reactive import MusicReactiveConfig, MusicReactiveRunner


def run_phone_music(settings, publish, emit_event):
    class PhoneRunner(MusicReactiveRunner):
        def _emit(self, event_type, **payload):
            if event_type == "audio":
                engine = "Vibrant" if payload["vibrantFallback"] else "Music: " + payload["effect"].replace("_", " ")
                publish(payload["color"], engine)
            elif event_type == "error":
                emit_event({"type": "error", **payload})

    try:
        runner = PhoneRunner(
            MusicReactiveConfig(), use_hardware=False, json_events=True,
            screen_settings=settings["screen"],
        )
        runner.apply_partial_config(settings["music"])
        code = runner.run()
    except Exception as exc:
        emit_event({"type": "error", "message": str(exc)})
        code = 1
    # The server has no other color source. Let Electron report a failed start.
    if code:
        os._exit(code)
