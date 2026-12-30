"""Music and sound effects for "Razai", placed from the film's own timeline.

usage: python3 score.py events-razai.json mix.wav
"""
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
        x = np.frombuffer(raw, np.float32).astype(float); vo.add(x / (np.abs(x).max() + 1e-9), at, 1.25 if voice[k]["who"] == "rohan" else 0.95, {"dadi": 0.12, "chintu": -0.1}.get(voice[k]["who"], 0))
vo.room(0.05, 0.012)

# ---- A lazy swung tune in G, 92 beats a minute: warm, sleepy, a little cheeky ----
B = 60 / 92
TUNE = [(0, 71), (.67, 74), (1, 76), (2, 74), (2.67, 71), (3, 69), (4, 67), (4.67, 69), (5, 71), (6, 69), (6.67, 67), (7, 64)]
REPLY = [(0, 67), (.67, 71), (1, 74), (2, 76), (2.67, 79), (3, 76), (4, 74), (4.67, 71), (5, 69), (6, 67), (7, 67)]
CHORDS = [(43, (55, 59, 62)), (40, (55, 59, 64)), (36, (55, 60, 64)), (38, (54, 57, 62))]


def sway(a, b, level=1.0, melody=True, drums=1.0, lift=0, beat_len=B, bar0=0):
    beat = 0
    while a + beat * beat_len < b - 0.05:
        t = a + beat * beat_len; root, chord = CHORDS[(beat // 2 + bar0) % 4]
        music.add(s.bass(root + lift, 0.45), t, (0.5 if beat % 2 == 0 else 0.3) * level)
        for k, m in enumerate(chord): music.add(s.pluck(m + 12 + lift, 0.5, 0.25), t + beat_len * 0.67 + k * 0.012, 0.13 * level, -0.3)
        if drums:
            music.add(s.dha() if beat % 2 == 0 else s.ge(), t, 0.5 * drums * level); music.add(s.na(), t + beat_len * 0.67, 0.34 * drums * level, 0.25)
            music.add(s.shaker(0.9), t, 0.36 * drums * level, 0.4); music.add(s.shaker(0.6), t + beat_len * 0.67, 0.36 * drums * level, 0.4)
        beat += 1
    if melody:
        off, k = 0, bar0 // 4
        while a + off * beat_len < b - 0.1:
            for q, m in (TUNE if k % 2 == 0 else REPLY):
                t = a + (off + q) * beat_len
                if t < b - 0.12: music.add(s.pluck(m + lift, 0.85, 0.55), t, 0.32 * level, 0.12); music.add(s.pluck(m + 12 + lift, 0.5, 0.8), t + 0.008, 0.09 * level, -0.2)
            off += 8; k += 1


empty, ask, tap = ev["empty"], ev["ask"], ev["tap"]
sway(S["cold"]["a"] + 0.12, S["cold"]["b"], 0.7, drums=0.4)
sway(S["chai"]["a"], empty - 0.05, 0.75, drums=0.6, bar0=1)
for m, at in ((38, 0.1), (32, 0.4)): music.add(s.pluck(m, 1.6, 0.2), empty + at, 0.6)
# "Who will go outside?" The music holds its breath, then tiptoes.
for i in range(5): music.add(s.pluck((43, 46, 43, 46, 43)[i], 0.35, 0.3), S["who"]["a"] + 0.12 + i * 0.46, 0.3)
for i, t in enumerate(ev["ducks"]): music.add(s.pluck((74, 71, 67, 55)[i], 0.5, 0.6), t, 0.38, -0.3 + 0.2 * i)
sway(S["hand"]["a"] + 0.05, S["tap"]["b"], 0.8, melody=False, drums=0.8)
sway(S["ride"]["a"], S["ride"]["b"], 1.1, drums=1.2, lift=2, beat_len=B * 0.66)
sway(S["give"]["a"], S["offer"]["b"], 0.85, drums=0.75)
sway(S["twist"]["a"], S["twist"]["b"], 1.0, drums=0.95, bar0=4)
E = S["end"]["a"]; sway(E, D - 1.2, 0.9, drums=0.85)
for m in (43, 55, 59, 62, 67, 71): music.add(s.pluck(m, 1.5, 0.6), D - 1.16 + (m - 43) * 0.005, 0.3)
music.add(s.dha(), D - 1.16, 0.8); music.add(s.bell(83, 1.1), D - 1.12, 0.24); music.add(s.bell(91, 1.0), D - 0.99, 0.16)


# ---- Sounds only this film needs ----
def wind(d, vel=1.0):
    t = s.t_(d); n = s.noise(d); swell = 0.55 + 0.45 * np.sin(2 * np.pi * 0.37 * t - 1.2)
    x = s.lowpass(s.highpass(n, 240), 900) * swell + 0.5 * s.lowpass(s.highpass(n, 1100), 1700) * swell ** 3
    return vel * x / (np.abs(x).max() + 1e-9) * s.env(len(t), 0.12, 0.3)


def shivering_cow(d=1.0):
    t = s.t_(d); f = 150 - 30 * t / d + 13 * np.sin(np.pi * t / d); chatter = 0.35 + 0.65 * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 9.5 * t)))
    return s.lowpass(np.tanh(2.6 * np.sin(2 * np.pi * np.cumsum(f) / SR)) * s.lowpass(chatter, 60), 950) * s.env(len(t), 0.08, 0.25)


def snore(d=0.75, f0=74):
    t = s.t_(d); buzz = np.sign(np.sin(2 * np.pi * np.cumsum(f0 + 12 * np.sin(np.pi * t / d)) / SR)) * 0.5 + 0.8 * s.noise(d)[: len(t)]
    return s.lowpass(s.highpass(buzz, 110), 720) * np.sin(np.pi * t / d) ** 1.4


def sip(d=0.42):
    t = s.t_(d); x = s.highpass(s.noise(d), 1500) * (0.55 + 0.45 * np.sin(2 * np.pi * 31 * t)); return s.lowpass(x, 5200) * np.sin(np.pi * (t / d) ** 1.8)


def rustle(d=0.3):
    x = s.highpass(s.noise(d), 900); return s.lowpass(x, 4200) * np.sin(np.pi * s.t_(d) / d) ** 0.7


# ---- Placing them ----
fx.add(wind(S["cold"]["b"] + 0.2), 0, 0.42); fx.add(shivering_cow(), 0.62, 0.5, -0.25)
for i in range(16): fx.add(s.block(0.5, 1500 + 160 * (i % 2)), 0.25 + i * 0.075, 0.09, -0.3)
C = S["chai"]["a"]; fx.add(sip(), C + 0.05, 0.3, 0.2); fx.add(s.whoosh(0.3), empty - 0.14, 0.4); fx.add(s.thud(), empty + 0.02, 0.85)
W = S["who"]["a"]; fx.add(wind(ask + 0.6 - W), W, 0.15)
for i, t in enumerate(ev["ducks"]): fx.add(s.slide(760 - 90 * i, 210, 0.2), t - 0.02, 0.15, -0.4 + 0.27 * i); fx.add(rustle(), t, 0.42, -0.4 + 0.27 * i)
z = ev["ducks"][3] + 0.26
while z < S["who"]["b"] - 0.25: fx.add(snore(min(0.62, S["who"]["b"] - z)), z, 0.55); z += 0.66
H = S["hand"]["a"]; fx.add(rustle(0.25), H + 0.08, 0.4); fx.add(s.pop(1, 520), H + 0.16, 0.7)
for k, m in enumerate((83, 88, 91)): fx.add(s.bell(m, 0.8), S["hand"]["say"]["chintu1"] + 0.62 + k * 0.06, 0.2, -0.2 + k * 0.2)
P = S["tap"]["a"]; fx.add(s.whoosh(0.42), P - 0.04, 0.5); fx.add(s.pop(1, 430), tap + 0.1, 0.75)
for k, m in enumerate((79, 83, 88)): fx.add(s.bell(m, 1.0), tap + 0.2 + k * 0.08, 0.36)
R = S["ride"]["a"]; L = S["ride"]["b"] - R; fx.add(s.engine(L + 0.3, 60, 92), R - 0.02, 0.3); fx.add(wind(L), R, 0.22); fx.add(s.whoosh(0.4), R - 0.12, 0.45)
for t in (0.4, 0.6): fx.add(s.horn(), R + t, 0.4, -0.2)
for i in range(12): fx.add(s.block(0.5, 1500 + 160 * (i % 2)), R + 2.9 + i * 0.07, 0.12, 0.15)
G = S["give"]["a"]; fx.add(s.skid(0.35), G - 0.08, 0.3, 0.4); fx.add(s.thud(), G + 0.24, 0.6); fx.add(rustle(0.4), G + 0.05, 0.35)
for i, t in enumerate(ev["pops"]): fx.add(s.pop(1, 420 + 90 * i), t, 0.55, -0.4 + 0.27 * i)
fx.add(s.crowd(0.95), ev["pops"][0] + 0.45, 0.6)
O = S["offer"]["a"]; fx.add(s.block(1, 620), O + 0.06, 0.25); [fx.add(s.bell(m, 0.7), S["offer"]["b"] - 0.28 + k * 0.05, 0.2) for k, m in enumerate((86, 91))]
Q = S["twist"]["a"]; fx.add(s.whoosh(0.8, 260, 1900), Q + 0.3, 0.26); done = S["twist"]["say"]["rohan3"] + voice["rohan3"]["dur"]
fx.add(s.crowd(0.7), done - 0.05, 0.45); fx.add(sip(0.5), done + 0.12, 0.55); fx.add(sip(0.45), done + 0.3, 0.4, -0.4); fx.add(sip(0.4), done + 0.42, 0.35, 0.4)
fx.add(s.whoosh(0.7, 260, 2200), E - 0.05, 0.34); fx.add(s.pop(1, 460), E + 1.02, 0.6)
for k, m in enumerate((83, 88, 91)): fx.add(s.bell(m, 0.9), E + 1.05 + k * 0.05, 0.2)
last = S["end"]["say"]["bhaiya1"] + voice["bhaiya1"]["dur"]; fx.add(s.block(1, 640), last + 0.3, 0.3); fx.add(s.block(1, 520), last + 0.52, 0.3)
music.room(0.2); fx.room(0.12)

n = int(D * SR); v = vo.x[:n]; duck = s.follow(np.abs(v).max(1)); duck = 1 / (1 + 5.0 * duck / (duck.max() + 1e-9))
bed = music.x[:n] * 0.98 * duck[:, None] + fx.x[:n] * 0.52 * (0.45 + 0.55 * duck)[:, None]; mix = v + bed
fade = int(0.25 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]; mix = np.tanh(mix / np.abs(mix).max() * 1.35)
with wave.open(sys.argv[2], "wb") as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(mix * 0.94, -1, 1) * 32767).astype("<i2").tobytes())
print("mixed", round(D, 1), "seconds")
db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
for sh in ev["shots"]:
    a, b = int(sh["a"] * SR), int(sh["b"] * SR); print(f"{sh['id']:6s} picture {sh['a']:5.2f}-{sh['b']:5.2f}  sound {db(mix[a:b]):6.1f} dB")
    for k, at in sh["say"].items():
        a, b = int(at * SR), int((at + voice[k]["dur"]) * SR); print(f"       {k:9s} voice is {db(v[a:b]) - db(bed[a:b]):5.1f} dB above the rest")
