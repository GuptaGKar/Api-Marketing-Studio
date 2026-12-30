"""Music and sound effects for the film, placed from its own timeline."""
import json, subprocess, sys, wave
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
import sound as s
from sound import SR

here = Path(__file__).parent; info = json.loads(Path(sys.argv[1]).read_text()); ev = info["events"]; D = info["duration"]
S = {x["id"]: x for x in ev["shots"]}; voice = {v["id"]: v for v in json.loads((here / "voice.json").read_text())}
music, fx, vo = s.Track(D), s.Track(D), s.Track(D)

for sh in ev["shots"]:
    for k, at in sh["say"].items():
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(here / "voice" / f"{k}.wav"), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
        x = np.frombuffer(raw, np.float32).astype(float); vo.add(x / (np.abs(x).max() + 1e-9), at, 1.25 if voice[k]["who"] == "rohan" else 0.92, {"dadi": -0.12, "rohan": 0.1}.get(voice[k]["who"], 0))
vo.room(0.05, 0.012)

# ---- Music: 116 beats a minute, bright major pentatonic in D ----
B = 60 / 116
HOOK = [(0, 74), (.5, 76), (1, 78), (1.5, 81), (2, 78), (2.5, 76), (3, 74), (3.5, 71), (4, 69), (4.5, 71), (5, 74), (5.5, 76), (6, 74), (7, 69)]
ANSWER = [(0, 81), (.5, 83), (1, 81), (1.5, 78), (2, 76), (2.5, 78), (3, 81), (4, 78), (4.5, 76), (5, 74), (5.5, 71), (6, 74), (7, 74)]
ROOTS = [38, 38, 43, 45]


def groove(a, b, level=1.0, melody=True, drums=1.0, lift=0, start_bar=0):
    n = 0; beat = 0.0
    while a + beat * B < b - 0.05:
        t = a + beat * B; i = int(round(beat * 2)) % 16; bar = (int(beat // 4) + start_bar) % 4
        if drums:
            if i % 8 in (0, 3): music.add(s.dha(), t, 0.62 * drums * level)
            if i % 8 == 6: music.add(s.ge(), t, 0.5 * drums * level)
            if i % 4 == 2: music.add(s.na(), t, 0.42 * drums * level, 0.25)
            if i % 8 in (5, 7): music.add(s.na(0.7, 440), t, 0.3 * drums * level, 0.3)
            if i % 8 == 4: music.add(s.clap(), t, 0.6 * drums * level, -0.2)
            music.add(s.shaker(1 if i % 2 else 0.6), t, 0.5 * drums * level, 0.45); music.add(s.shaker(0.5), t + B / 4, 0.4 * drums * level, 0.45)
        if i % 4 == 0: music.add(s.bass(ROOTS[bar] + lift), t, 0.5 * level)
        if i % 4 == 3: music.add(s.bass(ROOTS[bar] + 7 + lift, 0.2), t, 0.32 * level)
        if i % 4 == 2:
            for k, m in enumerate((50, 54, 57) if ROOTS[bar] == 38 else (50, 55, 59) if ROOTS[bar] == 43 else (52, 57, 61)): music.add(s.pluck(m + 12 + lift, 0.35, 0.35), t + k * 0.008, 0.13 * level, -0.35)
        beat += 0.5; n += 1
    if melody:
        k = 0; off = 0.0
        while a + off * B < b - 0.1:
            for q, m in (HOOK if (k + start_bar) % 2 == 0 else ANSWER):
                t = a + (off + q) * B
                if t < b - 0.12:
                    music.add(s.pluck(m + lift, 0.75, 0.75), t, 0.34 * level, 0.12); music.add(s.pluck(m + 12 + lift, 0.5, 0.9), t + 0.006, 0.12 * level, -0.15)
            off += 8; k += 1


empty, zero, week = ev["empty"], ev["zero"], ev["week"]
groove(0, S["arrive"]["b"], 1.0)
groove(S["dabba"]["a"], empty - 0.05, 0.7, melody=False, drums=0.55)
# Dadi: only a drone, a clock and a deadpan note.
for k in range(8):
    t = S["dadi"]["a"] + k * 0.42
    if t < zero - 0.1: fx.add(s.block(0.9, 720 if k % 2 else 900), t, 0.2, 0.3 if k % 2 else -0.3)
for m in (38, 45, 50): music.add(s.pluck(m, 2.3, 0.25), S["dadi"]["a"] + 0.05, 0.22)
music.add(s.pluck(38, 1.6, 0.2), zero + 0.12, 0.6); music.add(s.pluck(32, 1.6, 0.2), zero + 0.42, 0.6)
groove(S["idea"]["a"] + 0.12, S["tap"]["b"], 0.85, drums=0.85)
groove(S["shop"]["a"], S["ride"]["a"], 1.0, start_bar=1)
groove(S["ride"]["a"], S["ride"]["b"], 1.18, drums=1.25, lift=2)
groove(S["door"]["a"], S["rotis"]["a"], 1.0)
groove(S["rotis"]["a"], S["rotis"]["b"], 0.9, melody=False, drums=1.1, lift=2)
for i in range(18): music.add(s.pluck([74, 76, 78, 81, 83, 86][i % 6] + 12 * (i // 6) - 12, 0.4, 0.9), S["rotis"]["a"] + 0.2 + i * 0.135, 0.22, 0.2)
groove(S["uncle"]["a"], week + 0.32, 0.72, melody=False, drums=0.75)
for i, m in enumerate((50, 49, 48, 47)): music.add(s.pluck(m, 0.9, 0.25), S["again"]["a"] + 0.1 + i * 0.26, 0.4)
E = S["end"]["a"]; groove(E, D - 1.25, 1.02)
for m in (50, 57, 62, 66, 69, 74): music.add(s.pluck(m, 1.6, 0.7), D - 1.22 + (m - 50) * 0.0035, 0.3)
music.add(s.dha(), D - 1.22, 0.9); music.add(s.bell(86, 1.2), D - 1.2, 0.3); music.add(s.bell(93, 1.1), D - 1.08, 0.2)

# ---- Sound effects ----
A = S["arrive"]["a"]; fx.add(s.bell(81, 0.9), A + 0.42, 0.55); fx.add(s.bell(77, 1.1), A + 0.78, 0.55); fx.add(s.crowd(1.3), A + 0.95, 0.5); fx.add(s.pop(), A + 1.12, 0.5)
fx.add(s.whoosh(1.1, 260, 1700), A + 0.25, 0.16)
Q = S["dabba"]["a"]; fx.add(s.clank(), Q + 0.22, 0.42, -0.3); fx.add(s.buzz(1.65), Q + 0.55, 0.32, -0.2); fx.add(s.whoosh(0.3), empty - 0.14, 0.4); fx.add(s.slide(520, 150, 0.6, 1, 0.02), empty + 0.16, 0.2); fx.add(s.thud(), empty + 0.02, 0.8)
fx.add(s.whoosh(0.28), S["dadi"]["a"] - 0.08, 0.28); fx.add(s.whoosh(0.25), zero - 0.12, 0.35); fx.add(s.thud(), zero + 0.08, 0.85)
I = S["idea"]["a"]
for k, m in enumerate((86, 90, 93, 98)): fx.add(s.bell(m, 0.8), I + 0.14 + k * 0.055, 0.26, -0.3 + k * 0.2)
P = S["tap"]["a"]; fx.add(s.whoosh(0.42), P - 0.04, 0.5); tap = ev["tap"]; fx.add(s.pop(1, 430), tap + 0.1, 0.75)
for k, m in enumerate((81, 86, 90)): fx.add(s.bell(m, 1.0), tap + 0.2 + k * 0.08, 0.36)
H = S["shop"]["a"]; thr = ev["thr"]; fx.add(s.whoosh(0.8, 300, 2400), H + 0.02, 0.34); fx.add(s.slide(300, 880, 0.32), thr, 0.13); fx.add(s.slide(880, 330, 0.3), thr + 0.32, 0.13); fx.add(s.whoosh(0.55), thr, 0.28); fx.add(s.thud(), thr + 0.62, 1.0); fx.add(s.engine(0.95, 40, 74), thr + 0.95, 0.4, 0.35)
R = S["ride"]["a"]; L = S["ride"]["b"] - R; fx.add(s.engine(L + 0.6, 66, 104), R - 0.02, 0.33); fx.add(s.whoosh(0.4), R - 0.12, 0.5)
for t in (0.55, 0.78, 3.62, 3.82): fx.add(s.horn(), R + t, 0.42, -0.2)
for t, pan in ((0.42, -0.7), (1.95, 0.7), (3.75, -0.7)): fx.add(s.whoosh(0.5, 300, 3000), R + t, 0.4, pan)
moo = s.t_(0.75); fx.add(s.lowpass(np.tanh(2.5 * np.sin(2 * np.pi * np.cumsum(148 - 34 * moo / 0.75 + 14 * np.sin(np.pi * moo / 0.75)) / SR)), 900) * s.env(len(moo), 0.1, 0.25), R + 3.85, 0.33, 0.6)
O = S["door"]["a"]; fx.add(s.skid(0.62), O + 0.1, 0.6, 0.35); fx.add(s.thud(), O + 0.62, 0.7)
fx.add(s.crowd(1.25), S["door"]["say"]["rohan2"] + 0.5, 0.75)
for k, m in enumerate((74, 78, 81, 86)): fx.add(s.bell(m, 0.9), O + 0.66 + k * 0.05, 0.22)
T = S["rotis"]["a"]; Dr = S["rotis"]["b"] - T
for i in range(44):
    t = T + 0.12 + (i / 44) ** (1 / 1.55) * (Dr - 0.45); fx.add(s.block(0.7, 300 + i * 11) * 0.7 + 0.5 * s.clap(0.7)[: len(s.block())] , t, 0.24, 0.25 * (-1) ** i)
U = week + 0.34; fx.add(s.scratch(), S["uncle"]["b"] - 0.36, 0.62); fx.add(s.crowd(0.9), week + 0.1, 0.42)
G = S["again"]["a"]; fx.add(s.block(1, 640), G + 0.3, 0.3); fx.add(s.pop(1, 380), G + 0.78, 0.5)
fx.add(s.whoosh(0.8, 260, 2200), E - 0.05, 0.36); fx.add(s.pop(1, 460), E + 1.02, 0.6)
for k, m in enumerate((86, 90, 93)): fx.add(s.bell(m, 0.9), E + 1.05 + k * 0.05, 0.2)
music.room(0.2); fx.room(0.12)

n = int(D * SR); v = vo.x[:n]; duck = s.follow(np.abs(v).max(1)); duck = 1 / (1 + 5.0 * duck / (duck.max() + 1e-9))
mix = v * 1.0 + music.x[:n] * 0.80 * duck[:, None] + fx.x[:n] * 0.52 * (0.45 + 0.55 * duck)[:, None]
fade = int(0.25 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]; mix = np.tanh(mix / np.abs(mix).max() * 1.35)
with wave.open(sys.argv[2], "wb") as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(mix * 0.94, -1, 1) * 32767).astype("<i2").tobytes())
print("mixed", round(D, 1), "seconds")
bed = music.x[:n] * 0.80 * duck[:, None] + fx.x[:n] * 0.52 * (0.45 + 0.55 * duck)[:, None]
db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
for sh in ev["shots"]:
    for k, at in sh["say"].items():
        a, b = int(at * SR), int((at + voice[k]["dur"]) * SR); print(f"{k:9s} voice is {db(v[a:b]) - db(bed[a:b]):5.1f} dB above the rest")
