"""Reads lines aloud with Kokoro (Apache-2.0), fully offline.

stdin:  {"model": path, "voices": path, "lines": [{"text", "voice", "speed", "lang", "out"}]}
stdout: {"lines": [{"out", "durationSec"}]}
The model is loaded once for the whole batch.
"""
import json
import sys

import soundfile as sf
from kokoro_onnx import Kokoro


def main() -> None:
    job = json.load(sys.stdin)
    engine = Kokoro(job["model"], job["voices"])
    done = []
    for line in job["lines"]:
        samples, rate = engine.create(
            line["text"], voice=line["voice"], speed=float(line["speed"]), lang=line["lang"]
        )
        sf.write(line["out"], samples, rate, subtype="PCM_16")
        done.append({"out": line["out"], "durationSec": round(len(samples) / rate, 3)})
    json.dump({"lines": done}, sys.stdout)


if __name__ == "__main__":
    main()
