"""Voice, music and sounds for a cartoon made from the studio. usage: python3 score.py <job folder> <mix.wav>"""
import json, subprocess, sys, wave, zlib
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
import sound as s
from sound import SR

here = Path(sys.argv[1]); job = json.loads((here / "job.json").read_text()); info = json.loads((here / "events.json").read_text()); ev = info["events"]; D = info["duration"]
S = {x["id"]: x for x in ev["shots"]}; by = {x["id"]: x for x in job["scenes"]}; seed = zlib.crc32(job["id"].encode()); music, fx, vo = s.Track(D), s.Track(D), s.Track(D)
for sh in ev["shots"]:
    for k, at in sh["say"].items():
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(here / by[k]["wav"]), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
        x = np.frombuffer(raw, np.float32).astype(float); vo.add(x / (np.abs(x).max() + 1e-9), at, 1.05)
vo.room(0.05, 0.012)

# ---- Each piece gets its own speed, key and tune, always the same for the same piece ----
B = 60 / (104 + seed % 5 * 4); KEY = (seed // 7) % 5 - 2; MAJOR = [0, 2, 4, 7, 9]; pick = np.random.default_rng(seed)
HOOKS = [[(0, 74), (.5, 76), (1, 78), (1.5, 81), (2, 78), (2.5, 76), (3, 74), (3.5, 71), (4, 69), (4.5, 71), (5, 74), (5.5, 76), (6, 74), (7, 69)], [(0, 69), (1, 74), (1.5, 76), (2, 78), (3, 76), (3.5, 74), (4, 76), (5, 71), (5.5, 74), (6, 69), (7, 74)], [(0, 81), (.5, 78), (1, 76), (2, 78), (2.5, 76), (3, 74), (4, 71), (4.5, 74), (5, 76), (5.5, 78), (6, 76), (7, 74)]]
TUNE = HOOKS[seed % 3]; REPLY = HOOKS[(seed // 3 + 1) % 3]; ROOTS = [[38, 38, 43, 45], [38, 35, 43, 45], [38, 43, 38, 45]][seed % 3]


def groove(a, b, level=1.0, melody=True, drums=1.0, bar0=0):
    beat = 0.0
    while a + beat * B < b - 0.05:
        t = a + beat * B; i = int(round(beat * 2)) % 16; root = ROOTS[(int(beat // 4) + bar0) % 4] + KEY
        if drums:
            if i % 8 in (0, 3): music.add(s.dha(), t, 0.58 * drums * level)
            if i % 8 == 6: music.add(s.ge(), t, 0.48 * drums * level)
            if i % 4 == 2: music.add(s.na(), t, 0.4 * drums * level, 0.25)
            if i % 8 == 4: music.add(s.clap(), t, 0.5 * drums * level, -0.2)
            music.add(s.shaker(1 if i % 2 else 0.6), t, 0.45 * drums * level, 0.45)
        if i % 4 == 0: music.add(s.bass(root), t, 0.48 * level)
        if i % 4 == 2:
            for k, m in enumerate((12, 16, 19)): music.add(s.pluck(root + 12 + m, 0.4, 0.35), t + k * 0.009, 0.12 * level, -0.35)
        beat += 0.5
    if melody:
        off, k = 0.0, bar0
        while a + off * B < b - 0.1:
            for q, m in (TUNE if k % 2 == 0 else REPLY):
                t = a + (off + q) * B
                if t < b - 0.12: music.add(s.pluck(m + KEY, 0.75, 0.7), t, 0.32 * level, 0.12); music.add(s.pluck(m + KEY + 12, 0.5, 0.9), t + 0.006, 0.10 * level, -0.15)
            off += 8; k += 1


GAME = job.get("look") == "game"


def chip(m, d=0.2, duty=0.5, vel=1.0, slide=0.0):
    """The square-wave voice of an old game console."""
    t = s.t_(d); f = s.midi(m) * 2 ** (slide * t / d / 12); ph = np.cumsum(f) / SR % 1.0
    return vel * (np.where(ph < duty, 1.0, -1.0) * 0.5) * np.clip((d - t) * 40, 0, 1) * np.clip(t * 400, 0, 1)


def hop(a, b, level, brave):
    """Eight-bit music: brave when things go well, low and nervous when they do not."""
    step = 60 / 150 / 2; i = 0; good = [69, 74, 78, 81, 78, 74, 76, 79, 71, 74, 79, 83, 79, 74, 73, 76]; bad = [57, 57, 60, 57, 63, 60, 57, 55]
    while a + i * step < b - 0.05:
        t = a + i * step
        if brave:
            music.add(chip(good[i % 16] + KEY, step * 0.9, 0.25), t, 0.13 * level, 0.2)
            if i % 2 == 0: music.add(chip([50, 50, 43, 45][(i // 8) % 4] + KEY, step * 1.6, 0.5), t, 0.17 * level, -0.1)
        elif i % 2 == 0: music.add(chip(bad[(i // 2) % 8] - 12 + KEY, step * 1.5, 0.5), t, 0.18 * level)
        if i % 4 == 2: music.add(s.highpass(s.noise(0.06), 5000) * np.linspace(1, 0, int(0.06 * SR)), t, 0.16 * level, 0.3)
        i += 1


MOOD = {"worry": (0.55, False, 0.35), "shock": (0.5, False, 0.3), "deadpan": (0.45, False, 0.25), "sly": (0.7, False, 0.7), "angry": (0.7, False, 0.8)}
for n, sh in enumerate(ev["shots"]):
    m = by.get(sh["id"], {}).get("mood", "joy"); level, melody, drums = MOOD.get(m, (0.95, True, 0.95))
    if GAME: hop(sh["a"], sh["b"] if n < len(ev["shots"]) - 1 else D - 1.0, 1.0, m not in MOOD or m == "sly" or n == 0)
    else: groove(sh["a"] + (0.05 if n else 0), sh["b"] if n < len(ev["shots"]) - 1 else D - 1.0, level if sh["id"] != "end" else 1.05, melody, drums, n)
    a = sh["a"]
    if n: fx.add(s.whoosh(0.32), a - 0.12, 0.3, (-1) ** n * 0.4)
    if sh["id"] in by:
        x = by[sh["id"]]
        if x.get("title"): fx.add(s.pop(1, 430), a + 0.16, 0.5)
        if x.get("product"): fx.add(s.pop(1, 560), a + 0.5, 0.5, 0.4); [fx.add(s.bell(88 + KEY + 5 * j, 0.8), a + 0.56 + j * 0.06, 0.18, 0.4) for j in range(2)]
        if GAME:
            hit = a + (sh["b"] - a) * 0.42
            for j, q in enumerate((76, 83)): fx.add(chip(q, 0.08 + j * 0.16, 0.25), a + 0.02 + j * 0.08, 0.3)
            if "game over" in x.get("title", "").lower(): [fx.add(chip(q, 0.3, 0.5), hit + j * 0.2, 0.42) for j, q in enumerate((64, 62, 59, 52))]
            elif n and m in ("worry", "angry", "shock", "deadpan"): fx.add(chip(62, 0.28, 0.5, slide=-24), hit, 0.5); fx.add(s.thud(), hit, 0.7)
            elif x.get("app"): [fx.add(chip(q, 0.09, 0.25), a + 0.5 + j * 0.07, 0.34) for j, q in enumerate((72, 76, 79, 84, 88, 91))]
            elif n: [fx.add(chip(q, 0.12, 0.25), a + 0.45 + j * 0.09, 0.34) for j, q in enumerate((67, 72, 76, 79, 84))]
        if m == "shock": fx.add(s.thud(), sh["say"][sh["id"]], 0.8)
        if m == "joy": [fx.add(s.bell(q + KEY, 0.7), sh["say"][sh["id"]] + j * 0.05, 0.13, -0.3 + j * 0.2) for j, q in enumerate((86, 90, 93))]
        if x["place"] == "market":
            L = sh["b"] - a; fx.add(s.crowd(L + 0.2), a, 0.55, -0.2); jam = x.get("spot") == "jam"
            for q, g, side in ([(0.05, 0.42, -0.5), (0.22, 0.42, -0.5), (0.62 * L, 0.3, 0.6), (0.62 * L + 0.2, 0.3, 0.6)] if jam else [(0.55 * L, 0.18, 0.6)]): fx.add(s.horn(0.17 if q < 1 else 0.24), a + q, g, side)
            if jam: fx.add(s.engine(L + 0.2, 58, 66), a, 0.16, 0.4)
        if x["place"] == "road": L = sh["b"] - a; fx.add(s.engine(L + 0.2, 62, 104), a, 0.3); [fx.add(s.horn(), a + t, 0.36, -0.2) for t in (0.35, 0.55)]
if ev.get("tap"):
    tap = ev["tap"]; fx.add(s.whoosh(0.4), S["phone"]["a"], 0.45); fx.add(s.pop(1, 430), tap + 0.1, 0.75); [fx.add(s.bell(q + KEY, 1.0), tap + 0.2 + j * 0.08, 0.34) for j, q in enumerate((81, 86, 90))]
for tap in ev.get("taps") or []:
    fx.add(s.pop(1, 520), tap, 0.7); [fx.add(s.bell(q + KEY, 0.8), tap + 0.12 + j * 0.07, 0.24, 0.2) for j, q in enumerate((81, 88))]
E = S["end"]["a"]; fx.add(s.whoosh(0.8, 260, 2200), E - 0.05, 0.34); fx.add(s.pop(1, 460), E + 0.32, 0.55); fx.add(s.crowd(1.2), E + 0.4, 0.35)
for m in (50, 57, 62, 66, 69, 74): music.add(s.pluck(m + KEY, 1.5, 0.7), D - 0.98 + (m - 50) * 0.0035, 0.3)
music.add(s.dha(), D - 0.98, 0.85); music.add(s.bell(86 + KEY, 1.1), D - 0.95, 0.24); music.room(0.2); fx.room(0.12)

n = int(D * SR); v = vo.x[:n]; duck = s.follow(np.abs(v).max(1)); duck = 1 / (1 + 5.0 * duck / (duck.max() + 1e-9)); mix = v + music.x[:n] * 0.84 * duck[:, None] + fx.x[:n] * 0.52 * (0.45 + 0.55 * duck)[:, None]
fade = int(0.25 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]; mix = np.tanh(mix / (np.abs(mix).max() + 1e-9) * 1.35)
with wave.open(sys.argv[2], "wb") as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(mix * 0.94, -1, 1) * 32767).astype("<i2").tobytes())
