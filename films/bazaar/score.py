"""Music and sound for "Balaji hai na", placed from the film's own timeline. Everything is made from scratch.

usage: python3 score.py events-bazaar.json mix.wav
The music is a 6-beat dadra in D (pentatonic). It gains one layer per scene, falls silent with the power cut,
and comes back in full when the lights do.
"""
import json, sys, wave
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
import sound as s
from sound import SR

info = json.loads(Path(sys.argv[1]).read_text()); ev = info["events"]; D = info["duration"]; B = ev["beat"]
S = {x["id"]: x["a"] for x in ev["shots"]}; END = {x["id"]: x["b"] for x in ev["shots"]}
music, fx = s.Track(D), s.Track(D); rnd = np.random.default_rng(11)


# ---- Instruments ----
def flute(notes, vel=1.0):
    """A bansuri line: notes are (beat, midi, beats). The pitch slides from note to note."""
    total = max(b + n for b, _, n in notes) * B + 0.35; t = s.t_(total); f = np.zeros(len(t)); a = np.zeros(len(t)); prev = None
    for b, m, n in notes:
        i, j = int(b * B * SR), int((b + n) * B * SR); q = np.arange(j - i) / SR; tail = len(t) - j if (b, m, n) == notes[-1] else 0
        target = s.midi(m); start = prev or target * 0.97; f[i:j] = target + (start - target) * np.exp(-q / 0.028); a[i:j] = np.minimum(1, 0.25 + q / 0.075) * (0.8 + 0.2 * np.sin(np.pi * np.minimum(q / (n * B), 1))); prev = target
        if tail: f[j:] = target; a[j:] = a[j - 1] * np.exp(-np.arange(tail) / SR / 0.09)
    a = np.convolve(a, np.ones(480) / 480, "same"); f = f * (1 + 0.0065 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t % (3 * B)) / 0.5, 0, 1)); ph = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(ph) + 0.30 * np.sin(2 * ph + 0.4) + 0.10 * np.sin(3 * ph) + 0.03 * np.sin(4 * ph); breath = s.highpass(s.lowpass(s.noise(total)[: len(t)], 5200), 1500)
    return vel * 0.42 * (x + 0.16 * breath) * a


def strings(chord, d, vel=1.0, attack=0.5, side=0):
    t = s.t_(d + 0.7); out = np.zeros(len(t))
    for i, m in enumerate(chord):
        for k in (-1, 1):
            f = s.midi(m) * (1 + 0.0019 * k + 0.0007 * side + 0.0011 * np.sin(2 * np.pi * (4.6 + 0.3 * i) * t + i + side)); ph = 2 * np.pi * np.cumsum(f) / SR
            out += sum(np.sin(h * ph + k) / h ** 1.25 for h in range(1, 8))
    e = np.minimum(1, t / attack) * np.minimum(1, np.maximum(0, d + 0.7 - t) / 0.7); return vel * 0.05 * s.lowpass(out, 2600) * e


def pad(chord, at, beats, vel, attack=0.5):
    for side in (-1, 1): music.add(strings(chord, beats * B, vel, attack, side), at, 1.0, side * 0.65)


def ting(vel=1.0):
    t = s.t_(0.5); return vel * 0.2 * sum(np.sin(2 * np.pi * f * t) * np.exp(-t * q) for f, q in ((3120, 9), (4630, 13), (6240, 18)))


def dhol(vel=1.0):
    t = s.t_(0.5); return vel * (np.sin(2 * np.pi * np.cumsum(58 + 70 * np.exp(-t * 30)) / SR) * np.exp(-t * 7) + 0.4 * s.lowpass(s.noise(0.5), 2400) * np.exp(-t * 55)) * s.env(len(t), 0.001, 0.08)


# ---- Tune ----
T1 = [(0, 74, 1.5), (1.5, 76, .5), (2, 78, 1), (3, 76, 1), (4, 74, 1), (5, 71, 1)]
T2 = [(0, 69, 1.5), (1.5, 71, .5), (2, 74, 1), (3, 76, 1.5), (4.5, 74, .5), (5, 71, 1)]
T3 = [(0, 74, 1), (1, 76, 1), (2, 78, 1), (3, 81, 2), (5, 83, 1)]
T4 = [(0, 83, 1.5), (1.5, 81, .5), (2, 78, 1), (3, 76, 1), (4, 78, .5), (4.5, 76, .5), (5, 74, 1)]
T5 = [(0, 74, 1.5), (1.5, 76, .5), (2, 78, 1), (3, 81, 2), (5, 78, 1), (6, 83, 1.5), (7.5, 81, .5), (8, 78, 1), (9, 76, 1), (10, 78, 1), (11, 76, 1)]
T6 = [(0, 78, 1.5), (1.5, 81, .5), (2, 83, 1), (3, 81, 1), (4, 78, 1), (5, 76, 1), (6, 74, 2.4)]
CH = {"D": (50, 57, 62, 66), "G": (43, 55, 59, 62), "Bm": (47, 54, 59, 62), "A": (45, 52, 57, 61), "Dhi": (62, 66, 69, 74), "Ghi": (59, 62, 67, 74), "Ahi": (57, 61, 64, 69), "Bmhi": (59, 62, 66, 71)}


def santoor(notes, at, vel, up=0):
    for b, m, n in notes:
        music.add(s.pluck(m + up, 0.95, 0.7), at + b * B, vel, 0.18); music.add(s.pluck(m + up + 12, 0.55, 0.85), at + b * B + 0.007, vel * 0.3, -0.25)


def ripple(chord, at, beats, vel):
    for i in range(int(beats * 2)): music.add(s.pluck(chord[[0, 2, 3, 1, 3, 2][i % 6]] + 12, 0.6, 0.45), at + i * B / 2, vel * (1 if i % 2 == 0 else 0.7), -0.4 + 0.16 * (i % 6))


def dadra(at, beats, vel, big=0.0):
    for i in range(int(beats * 2)):
        t = at + i * B / 2; k = i % 12
        if k in (0, 6): music.add(s.dha(), t, 0.75 * vel)
        if k in (2, 8): music.add(s.ge(), t, 0.55 * vel)
        if k in (4, 10, 11): music.add(s.na(), t, 0.5 * vel, 0.2)
        if k in (1, 3, 5, 7, 9): music.add(s.na(0.6, 440), t, 0.24 * vel, 0.3)
        music.add(s.shaker(1.0 if k % 2 else 0.6), t, 0.42 * vel, 0.45)
        if big:
            if k in (0, 6): music.add(dhol(), t, 0.85 * big)
            if k in (5, 9): music.add(dhol(0.6), t, 0.55 * big)
            if k in (4, 10): music.add(s.clap(), t, 0.62 * big, -0.2)
            if k in (2, 8): music.add(ting(), t, 0.5 * big, 0.5)


def low(root, at, beats, vel):
    for i in range(int(beats)): music.add(s.bass(root if i % 3 != 2 else root + 7, 0.5), at + i * B, vel * (1 if i % 3 == 0 else 0.6))


# 0  One look at the finished bazaar, then back to the beginning
a = S["hook"]; music.add(dhol(), a, 0.8); music.add(s.bass(38, 1.2), a, 0.6); pad(CH["D"] + CH["Dhi"][1:], a, 2.6, 0.95, 0.05); music.add(flute([(0, 78, 1), (1, 81, 1), (2, 83, 0.9)]), a, 0.46, 0.05); santoor([(0, 78, 1), (1, 81, 1), (2, 83, 1)], a, 0.26); dadra(a, 3, 0.7, 0.35); fx.add(s.crowd(1.9), a, 0.36); fx.add(s.whoosh(0.7, 2600, 260), END["hook"] - 0.45, 0.5)
# 1  The clay shop: a lone santoor climbs as the floors go up
a = S["dukaan"]; santoor([(0, 62, 1), (1, 66, 1), (2, 69, 1), (3, 71, 1), (4, 74, 1), (5, 78, 1)], a + 0.04, 0.62); pad((50, 57, 62), a, 6, 0.62, 1.4)
# 2  Colour arrives: flute and strings
a = S["saamaan"]; music.add(flute(T1), a, 0.44, 0.05); ripple(CH["D"], a, 3, 0.2); ripple(CH["G"], a + 3 * B, 3, 0.2); pad(CH["D"], a, 3, 0.75); pad(CH["G"], a + 3 * B, 3, 0.75); low(38, a, 3, 0.3); low(43, a + 3 * B, 3, 0.3)
# 3  People: the tabla joins
a = S["log"]; music.add(flute(T2), a, 0.44, 0.05); santoor(T2, a, 0.2, 12); dadra(a, 6, 0.72); pad(CH["Bm"], a, 3, 0.7); pad(CH["A"], a + 3 * B, 3, 0.7); low(35, a, 3, 0.42); low(45, a + 3 * B, 3, 0.42)
# 4  Morning to evening: rising strings
a = S["din"]; music.add(flute(T3), a, 0.42, 0.05); dadra(a, 6, 0.75, 0.22); ripple(CH["Ghi"], a, 3, 0.16); ripple(CH["Ahi"], a + 3 * B, 3, 0.18); pad(CH["G"] + CH["Ghi"][1:], a, 3, 0.62); pad(CH["A"] + CH["Ahi"][1:], a + 3 * B, 3, 0.8); low(43, a, 3, 0.45); low(45, a + 3 * B, 3, 0.5)
# 5  Rain: the tune thins out to drops
a = S["baarish"]; music.add(flute([(0, 78, 2), (2, 76, 1), (3, 74, 2.6)]), a, 0.34, -0.05); pad(CH["Bm"], a, 3, 0.6, 0.9); pad((43, 55, 59, 66), a + 3 * B, 3, 0.55, 0.9)
for i in range(16): music.add(s.pluck(int(rnd.choice([74, 76, 78, 81, 83, 86])) + 12, 0.7, 0.35), a + 0.2 + i * B * 0.36 + rnd.uniform(0, 0.08), rnd.uniform(0.07, 0.15), rnd.uniform(-0.8, 0.8))
# 6  Power cut, then everything at once
a = S["andhera"]; on = ev["on"]; pad((38, 50), a, 2, 0.35, 0.8)
for i, v in enumerate((0.3, 0.42, 0.55, 0.75)): music.add(dhol(), on - (4 - i) * B / 4, v)
music.add(flute([(0, 74, .5), (.5, 78, .5), (1, 81, 1), (2, 83, 1), (3, 86, 1.1)]), on, 0.46, 0.05); santoor([(0, 74, .5), (.5, 78, .5), (1, 81, 1), (2, 83, 1), (3, 86, 1)], on, 0.26); dadra(on, 4, 0.9, 0.85); pad(CH["D"] + CH["Dhi"][1:], on, 4, 0.95, 0.08); low(38, on, 4, 0.62)
# 7  "Balaji hai na": the full tune
a = S["hai"]; music.add(flute(T4), a, 0.50, 0.05); santoor(T4, a, 0.24); dadra(a, 6, 0.85, 0.7); pad(CH["G"] + CH["Ghi"][1:], a, 3, 0.9, 0.15); pad(CH["D"] + CH["Dhi"][1:], a + 3 * B, 3, 0.9, 0.2); low(43, a, 3, 0.6); low(38, a + 3 * B, 3, 0.6)
# 8  The app and the ride
a = S["app"]; music.add(flute(T5), a, 0.42, 0.05); dadra(a, 6, 0.7, 0.3); dadra(a + 6 * B, 6, 1.0, 0.95); santoor([(b - 6, m, n) for b, m, n in T5 if b >= 6], a + 6 * B, 0.22)
for k, (c, r) in enumerate((("G", 43), ("A", 45), ("Bm", 47), ("A", 45))): pad(CH[c] + CH[c + "hi"][1:], a + 3 * k * B, 3, 0.8, 0.2); low(r, a + 3 * k * B, 3, 0.58); ripple(CH[c + "hi"], a + 3 * k * B, 3, 0.16)
# 9  Home
a = S["end"]; music.add(flute(T6), a, 0.48, 0.05); santoor(T6[:-1], a, 0.24); dadra(a, 6, 0.85, 0.75); pad(CH["D"] + CH["Dhi"][1:], a, 3, 0.9, 0.15); pad(CH["A"] + CH["Ahi"][1:], a + 3 * B, 3, 0.9, 0.2); pad(CH["D"] + CH["Dhi"][1:], a + 6 * B, 2.2, 1.0, 0.08); low(38, a, 3, 0.6); low(45, a + 3 * B, 3, 0.6)
F = a + 6 * B; music.add(dhol(), F, 1.0); music.add(s.bass(38, 1.6), F, 0.8)
for k, m in enumerate((50, 57, 62, 66, 69, 74, 78, 86)): music.add(s.pluck(m, 1.9, 0.6), F + k * 0.022, 0.3, -0.5 + k * 0.14)


# ---- Sounds of the place ----
def rain_bed(d):
    x = s.highpass(s.noise(d), 700); return (0.55 * s.lowpass(x, 5200) + 0.3 * s.highpass(x, 3500)) * s.env(len(x), 0.35, 0.2)


def thunder(d=2.6):
    t = s.t_(d); x = s.lowpass(s.noise(d), 130) * 9 + s.lowpass(s.noise(d), 420) * 1.4 * np.exp(-t * 3.2); return np.tanh(x * (np.exp(-t * 1.5) + 0.35 * np.exp(-((t - 0.7) / 0.3) ** 2))) * s.env(len(t), 0.02, 0.8)


def moo(d=0.95):
    t = s.t_(d); f = 138 - 26 * t / d + 14 * np.sin(np.pi * t / d); return s.lowpass(np.tanh(2.4 * np.sin(2 * np.pi * np.cumsum(f) / SR)), 820) * s.env(len(t), 0.1, 0.3)


def crickets(d):
    t = s.t_(d); return np.sin(2 * np.pi * 4350 * t) * (np.sin(2 * np.pi * 27 * t) > 0) * (np.sin(2 * np.pi * 1.9 * t) > -0.2) * s.env(len(t), 0.2, 0.25)


def bird(d=0.09): return s.slide(2500, 3500, d) * 0.7


a = S["dukaan"]
for i in range(26): fx.add(s.block(1, 330 + i * 26), a + 0.12 + i * 0.092, 0.20, rnd.uniform(-0.6, 0.6))
for t, g in ((0.30, 0.55), (0.92, 0.6), (1.5, 0.5), (2.05, 0.4)): fx.add(s.thud(), a + t, g)
fx.add(s.bell(90, 1.3), a + 2.5, 0.22); fx.add(s.bell(97, 1.1), a + 2.6, 0.13)
a = S["saamaan"]; fx.add(s.whoosh(1.7, 180, 3600), a, 0.6)
for i, m in enumerate((74, 78, 81, 83, 86, 90, 93, 95, 98, 102)): fx.add(s.bell(m, 1.1), a + 0.12 + i * 0.105, 0.17, -0.7 + i * 0.15)
for i in range(60): fx.add(s.pop(1, rnd.uniform(480, 1150)), ev["stock"] + 0.05 + i * 0.027 + rnd.uniform(0, 0.02), 0.13, rnd.uniform(-0.8, 0.8))
for i in range(6): fx.add(s.bell(98 + (i * 5) % 9, 0.25), ev["stock"] + 0.55 + i * 0.07, 0.12, -0.5)
fx.add(s.whoosh(0.9, 300, 1800), a + 1.1, 0.25)
a = S["log"]; fx.add(s.crowd(3.4), a + 0.25, 0.42); fx.add(moo(), a + 0.95, 0.42, -0.45); fx.add(s.clank(0.5), a + 0.8, 0.10, -0.45)
for i in range(18): fx.add(s.pop(1, rnd.uniform(330, 640)), ev["people"] + i * 0.085, 0.17, rnd.uniform(-0.8, 0.8))
a = S["din"]; fx.add(s.crowd(3.4), a, 0.26); fx.add(s.whoosh(3.3, 160, 1500), a, 0.26)
for i in range(9): fx.add(bird(), a + 0.2 + i * 0.3 + rnd.uniform(0, 0.1), 0.10, rnd.uniform(-0.9, 0.9)); fx.add(bird(0.06), a + 0.32 + i * 0.3, 0.07, rnd.uniform(-0.9, 0.9))
a = S["baarish"]; fx.add(thunder(), a - 0.12, 0.62); fx.add(rain_bed(END["baarish"] - a + 0.15), a - 0.1, 0.62, -0.25); fx.add(rain_bed(END["baarish"] - a + 0.15), a - 0.1, 0.62, 0.25)
for i in range(9): fx.add(s.whoosh(0.17, 350, 1700), a + 0.3 + i * 0.09 + rnd.uniform(0, 0.03), 0.34, rnd.uniform(-0.8, 0.8))
for i in range(26): fx.add(s.block(1, rnd.uniform(1300, 2300)), a + 0.3 + i * 0.12, 0.05, rnd.uniform(-0.9, 0.9))
a = S["andhera"]; fx.add(s.clank(0.7), a, 0.35); fx.add(s.slide(330, 46, 0.5), a, 0.28); fx.add(crickets(on - a + 0.2), a + 0.15, 0.06, 0.4); fx.add(moo(0.7), a + 0.45, 0.16, -0.5)
fx.add(s.whoosh(0.62, 200, 4200), on - 0.55, 0.5); fx.add(s.thud(), on, 0.9)
for i in range(7): fx.add(s.block(1, 2500), on + i * 0.055, 0.16 * (i % 3 != 1), -0.2)
for i, m in enumerate((86, 90, 93, 95, 98, 102, 105, 107, 110)): fx.add(s.bell(m, 1.0), ev["strings"] + i * 0.085, 0.13, -0.8 + 0.2 * i)
fx.add(s.crowd(1.5), on + 0.35, 0.5)
a = S["hai"]; fx.add(s.crowd(3.3), a, 0.2)
for i in range(46): fx.add(s.block(1, rnd.uniform(2600, 4200)), a + rnd.uniform(0, 3.5), rnd.uniform(0.02, 0.06), rnd.uniform(0, 0.8))
fx.add(s.bell(86, 1.4), a + 3 * B, 0.13); fx.add(s.bell(93, 1.2), a + 3 * B + 0.09, 0.09)
a = S["app"]; ride, done = ev["ride"], ev["placed"]; fx.add(s.whoosh(0.45), a - 0.04, 0.5)
for t in (ev["basketTap"], ev["track"]): fx.add(s.pop(1, 520), t - 0.03, 0.6)
fx.add(s.slide(330, 990, 0.52), ev["slide"], 0.10); fx.add(s.whoosh(0.5, 400, 2600), ev["slide"], 0.3); fx.add(s.pop(1, 430), done - 0.02, 0.85)
for k, m in enumerate((81, 86, 90, 93)): fx.add(s.bell(m, 1.1), done + 0.03 + k * 0.08, 0.34)
fx.add(s.whoosh(0.25, 500, 2200), ev["track"], 0.3)
L = END["app"] - ride; fx.add(s.engine(L + 0.25, 64, 128), ride - 0.06, 0.34, 0.2); fx.add(s.whoosh(0.4), ride - 0.15, 0.4)
for t in (0.62, 0.82): fx.add(s.horn(), ride + t, 0.4, 0.2)
fx.add(s.whoosh(1.0, 260, 3000), END["app"] - 0.85, 0.5, -0.3); fx.add(s.highpass(s.noise(0.7), 1200) * np.exp(-s.t_(0.7) * 5) * s.env(int(0.7 * SR), 0.12, 0.2), END["app"] - 0.6, 0.22, -0.2)
a = S["end"]; fx.add(s.whoosh(0.9, 240, 2000), a - 0.05, 0.3); fx.add(s.pop(1, 460), a + 0.36, 0.5); fx.add(s.crowd(2.6), a + 0.4, 0.26)
for k, m in enumerate((86, 90, 93)): fx.add(s.bell(m, 1.2), a + 0.4 + k * 0.05, 0.18)
fx.add(s.bell(98, 1.6), F, 0.16); fx.add(s.bell(105, 1.5), F + 0.1, 0.1)

music.room(0.26); fx.room(0.14)
n = int(D * SR); mix = music.x[:n] * 0.95 + fx.x[:n] * 0.62; fade = int(0.7 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.4
peak = np.percentile(np.abs(mix), 99.95); mix = np.tanh(mix / peak * 1.05)
with wave.open(sys.argv[2], "wb") as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(mix * 0.93, -1, 1) * 32767).astype("<i2").tobytes())
print("mixed", round(D, 1), "seconds")
db = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
for x in ev["shots"]:
    i, j = int(x["a"] * SR), min(n, int(x["b"] * SR)); seg = mix[i:j].mean(1); P = np.abs(np.fft.rfft(seg)) ** 2; q = np.fft.rfftfreq(len(seg), 1 / SR); tot = P.sum(); part = [100 * P[(q >= lo) & (q < hi)].sum() / tot for lo, hi in ((0, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 24000))]
    print(f"{x['id']:8s} {x['a']:5.1f}s level {db(mix[i:j]):6.1f} dB  music/sounds {db(music.x[i:j]*0.95) - db(fx.x[i:j]*0.62):5.1f} dB  low {part[0]:3.0f}% lowmid {part[1]:3.0f}% mid {part[2]:3.0f}% high {part[3]:3.0f}% air {part[4]:3.0f}%")
