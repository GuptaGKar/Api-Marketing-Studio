"""Instruments and cartoon sounds made from scratch with numpy. No samples, so nothing to license."""
import numpy as np

SR = 48000
rnd = np.random.default_rng(7)


def t_(d):
    return np.arange(int(d * SR)) / SR


def env(n, a=0.004, r=0.05):
    e = np.ones(n)
    k = max(1, int(a * SR)); e[:k] = np.linspace(0, 1, k)
    k = max(1, int(r * SR)); e[-k:] *= np.linspace(1, 0, k)
    return e


def lowpass(x, f):
    X = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X / (1 + (q / f) ** 4), len(x))


def highpass(x, f):
    X = np.fft.rfft(x); q = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(X * (q / f) ** 4 / (1 + (q / f) ** 4), len(x))


def noise(d):
    return rnd.uniform(-1, 1, int(d * SR))


def midi(m):
    return 440 * 2 ** ((m - 69) / 12)


def pluck(m, d=0.9, bright=0.5, vel=1.0):
    """Karplus-Strong string: reads as mandolin or santoor."""
    f = midi(m); n = int(SR / f); size = int(d * SR)
    buf = lowpass(np.tile(rnd.uniform(-1, 1, n), 3), 2500 + 6500 * bright)[n:2 * n]
    out = np.zeros(size); damp = 0.996 - 0.0016 * (m - 60) / 12
    for start in range(0, size, n):
        seg = buf[: min(n, size - start)]; out[start:start + len(seg)] = seg
        buf = damp * (0.5 + 0.08 * bright) * buf + damp * (0.5 - 0.08 * bright) * np.roll(buf, 1)
    out *= env(size, 0.001, 0.08)
    return vel * out / (np.abs(out).max() + 1e-9)


def bass(m, d=0.3, vel=1.0):
    t = t_(d); f = midi(m)
    x = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)
    return vel * x * np.exp(-t * 6) * env(len(t), 0.004, 0.04) * 0.8


def dha(vel=1.0):
    t = t_(0.42); f = 62 + 95 * np.exp(-t * 26)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) + 0.35 * lowpass(noise(0.42), 1800) * np.exp(-t * 70)
    return vel * x * env(len(t), 0.001, 0.05)


def ge(vel=1.0):
    t = t_(0.3); f = 88 + 60 * np.sin(np.pi * np.minimum(t / 0.2, 1))
    return vel * 0.8 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11) * env(len(t), 0.002, 0.04)


def na(vel=1.0, f=392):
    t = t_(0.2)
    x = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for a, k, d in [(1, 1, 26), (0.6, 2.02, 34), (0.4, 3.01, 44)])
    return vel * 0.55 * (x + 0.5 * highpass(noise(0.2), 2500) * np.exp(-t * 120)) * env(len(t), 0.0008, 0.03)


def clap(vel=1.0):
    t = t_(0.18); x = highpass(noise(0.18), 900)
    e = sum(np.where(t >= o, np.exp(-(t - o) * 90), 0) for o in (0, 0.011, 0.022)) + 0.35 * np.exp(-t * 24)
    return vel * 0.32 * x * e


def shaker(vel=1.0):
    t = t_(0.07)
    return vel * 0.2 * highpass(noise(0.07), 6500) * np.exp(-t * 55)


def bell(m, d=1.4, vel=1.0):
    t = t_(d); f = midi(m)
    return vel * 0.45 * sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * q) for a, k, q in [(1, 1, 3.2), (0.5, 2.76, 5), (0.25, 5.4, 9)]) * env(len(t), 0.001, 0.1)


def whoosh(d=0.45, lo=500, hi=4200, vel=1.0):
    x = noise(d); n = len(x); out = np.zeros(n); t = np.linspace(0, 1, n)
    for k in range(8):
        c = lo * (hi / lo) ** (k / 7); band = highpass(lowpass(x, c * 1.5), c * 0.7)
        out += band * np.exp(-((t - (0.2 + 0.6 * k / 7)) ** 2) / 0.03)
    return vel * out / np.abs(out).max() * np.sin(np.pi * t) ** 1.3


def slide(f0, f1, d, vel=1.0, wob=0):
    t = t_(d); f = f0 * (f1 / f0) ** (t / d) * (1 + wob * np.sin(2 * np.pi * 7 * t))
    return vel * np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(t), 0.01, 0.06)


def pop(vel=1.0, f=520):
    t = t_(0.11)
    return vel * np.sin(2 * np.pi * np.cumsum(f * (1 + 1.1 * t / 0.11)) / SR) * np.exp(-t * 28) * env(len(t), 0.001, 0.02)


def block(vel=1.0, f=880):
    t = t_(0.16)
    return vel * (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 2.6 * t)) * np.exp(-t * 48) * env(len(t), 0.0006, 0.02)


def thud(vel=1.0):
    t = t_(0.35)
    return vel * (np.sin(2 * np.pi * np.cumsum(46 + 70 * np.exp(-t * 34)) / SR) * np.exp(-t * 13) + 0.5 * lowpass(noise(0.35), 700) * np.exp(-t * 32)) * env(len(t), 0.001, 0.05)


def clank(vel=1.0):
    t = t_(0.7)
    return vel * 0.4 * sum(a * np.sin(2 * np.pi * f * t + f) * np.exp(-t * q) for a, f, q in [(1, 820, 9), (0.8, 1377, 12), (0.7, 2190, 15), (0.5, 3310, 21), (0.3, 4720, 30)]) * env(len(t), 0.0006, 0.1)


def buzz(d, vel=1.0):
    t = t_(d); f = 205 * (1 + 0.12 * np.sin(2 * np.pi * 3.1 * t) + 0.05 * np.sin(2 * np.pi * 11 * t))
    x = 2 * ((np.cumsum(f) / SR) % 1) - 1
    return vel * highpass(x, 350) * (0.6 + 0.4 * np.sin(2 * np.pi * 2.3 * t)) * env(len(t), 0.15, 0.3) * 0.3


def engine(d, f0=62, f1=96, vel=1.0):
    t = t_(d); f = f0 + (f1 - f0) * (1 - np.exp(-t * 1.6)) + 5 * np.sin(2 * np.pi * 0.7 * t); ph = np.cumsum(f) / SR
    pulse = np.exp(-((ph % 1) * 9)) * 2 - 0.35 + 0.35 * np.exp(-(((ph * 0.5) % 1) * 14))
    return vel * lowpass(pulse + 0.25 * noise(d)[: len(t)] * np.exp(-((ph % 1) * 6)), 1500) * env(len(t), 0.18, 0.35)


def horn(d=0.17, vel=1.0):
    t = t_(d)
    return vel * 0.4 * np.tanh(2.4 * (np.sin(2 * np.pi * 493 * t) + np.sin(2 * np.pi * 622 * t))) * env(len(t), 0.008, 0.03)


def skid(d=0.5, vel=1.0):
    t = t_(d); f = 1150 - 420 * t / d
    x = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.03 * noise(d)[: len(t)])) / SR)
    return vel * 0.3 * (x + 0.8 * highpass(noise(d), 2200)) * np.exp(-t * 4) * env(len(t), 0.01, 0.12)


def scratch(vel=1.0):
    t = t_(0.42); f = 300 + 1500 * np.abs(np.sin(2 * np.pi * 3.6 * t)) ** 1.5
    x = lowpass(noise(0.42), 3800) * 0.7 + 0.6 * np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR))
    return vel * 0.5 * highpass(x, 380) * (0.25 + np.abs(np.sin(2 * np.pi * 3.6 * t))) * env(len(t), 0.004, 0.08)


def crowd(d=1.0, vel=1.0):
    t = t_(d); out = np.zeros(len(t))
    for k in range(14):
        f = rnd.uniform(230, 620); v = rnd.uniform(4.5, 7); ph = 2 * np.pi * np.cumsum(f * (1 + 0.06 * np.sin(2 * np.pi * v * t + k) + 0.16 * t / d)) / SR
        voice = sum(np.sin(ph * h) * g for h, g in [(1, 1), (2, 0.7), (3, 0.5), (4, 0.3), (5, 0.16)])
        out += voice * np.clip((t - rnd.uniform(0, 0.12)) * 12, 0, 1)
    return vel * lowpass(out / 14, 2600) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.6 * env(len(t), 0.03, 0.2)


class Track:
    def __init__(self, seconds):
        self.x = np.zeros((int(seconds * SR) + SR, 2))

    def add(self, sound, at, gain=1.0, pan=0.0):
        i = int(at * SR)
        if i < 0 or i >= len(self.x):
            return
        n = min(len(sound), len(self.x) - i); a = (pan + 1) * np.pi / 4
        self.x[i:i + n, 0] += sound[:n] * gain * np.cos(a) * 1.414
        self.x[i:i + n, 1] += sound[:n] * gain * np.sin(a) * 1.414

    def room(self, amount=0.18, size=0.028):
        wet = np.zeros_like(self.x)
        for k, (d, g) in enumerate([(1, 0.6), (1.37, 0.5), (1.81, 0.42), (2.43, 0.34), (3.17, 0.26), (4.3, 0.18)]):
            s = int(size * d * SR); wet[s:, k % 2] += self.x[:-s, (k + 1) % 2] * g; wet[s:, (k + 1) % 2] += self.x[:-s, k % 2] * g * 0.5
        self.x += wet * amount


def follow(mono, up=0.02, down=0.28):
    """Smooth loudness curve of the voice, used to dip the music under speech."""
    hop = 480; n = len(mono) // hop; e = np.sqrt((mono[: n * hop].reshape(n, hop) ** 2).mean(1)); out = np.zeros(n); y = 0.0
    for i, v in enumerate(e):
        k = 1 - np.exp(-hop / SR / (up if v > y else down)); y += (v - y) * k; out[i] = y
    return np.interp(np.arange(len(mono)), np.arange(n) * hop, out)
