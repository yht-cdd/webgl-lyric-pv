#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v6: key detection + spectral centroid + dynamic range => emotional profile."""
import wave, json
from pathlib import Path
import numpy as np

BASE = Path(__file__).resolve().parent.parent
WAV = BASE / 'umbrella_32k_mono.wav'
OUT = BASE / 'data'

with wave.open(str(WAV)) as w:
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
dur = len(x) / sr

WIN, HOP = 4096, 1024
pad = (-len(x)) % HOP
x = np.concatenate([x, np.zeros(pad, np.float32)])
frames = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP].astype(np.float32)
win = np.hanning(WIN).astype(np.float32)
mag = np.abs(np.fft.rfft(frames * win, axis=1))
freqs = np.fft.rfftfreq(WIN, 1.0 / sr)
fps = sr / HOP
t = np.arange(mag.shape[0]) / fps

# ---- chroma (12 pitch classes) ----
A4 = 440.0
# only 55Hz..2000Hz for pitch classes (avoid bass mud / air)
sel = (freqs >= 55) & (freqs <= 2000)
fsel = freqs[sel]
msel = mag[:, sel]
midi = 69 + 12 * np.log2(fsel / A4)
pc = np.mod(np.round(midi).astype(int), 12)
chroma = np.zeros((msel.shape[0], 12), np.float32)
for k in range(12):
    m = pc == k
    if m.any():
        chroma[:, k] = msel[:, m].sum(axis=1)
chroma /= np.maximum(chroma.sum(axis=1, keepdims=True), 1e-9)

# ---- Krumhansl-Schmuckler key profiles ----
MAJ = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MIN = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
avg = chroma.mean(axis=0)
avg = (avg - avg.mean()) / max(avg.std(), 1e-9)

def corr(a, b):
    a = (a - a.mean()) / max(a.std(), 1e-9)
    b = (b - b.mean()) / max(b.std(), 1e-9)
    return float((a * b).mean())

scores = []
for i in range(12):
    scores.append((names[i] + " major", corr(avg, np.roll(MAJ, i))))
    scores.append((names[i] + " minor", corr(avg, np.roll(MIN, i))))
scores.sort(key=lambda z: -z[1])
top = [{"key": k, "score": round(s, 4)} for k, s in scores[:6]]

# chroma per section
SECTION = {
    "verse1": (11.42, 34.96), "chorus1": (36.62, 79.45), "drop1": (79.45, 107.19),
    "chorus2": (107.19, 133.32), "verse2": (133.32, 156.48), "chorus3": (156.48, 200.65),
    "drop2": (200.65, 254.39), "outro": (254.39, 281.75),
}
sec_chroma = {}
for name, (a, b) in SECTION.items():
    ia, ib = int(a * fps), min(int(b * fps), chroma.shape[0])
    v = chroma[ia:ib].mean(axis=0)
    v = v / max(v.sum(), 1e-9)
    sec_chroma[name] = {names[i]: round(float(v[i]), 3) for i in range(12)}

# ---- spectral centroid (brightness) ----
cent = (mag * freqs[None, :]).sum(axis=1) / np.maximum(mag.sum(axis=1), 1e-9)
def sm(v, s):
    k = max(int(s * fps), 1)
    return np.convolve(v, np.ones(k, np.float32) / k, "same") if k > 1 else v
cent_s = sm(cent, 1.0)

# ---- dynamic range ----
rms = np.sqrt((frames ** 2).mean(axis=1))
rms_db = 20 * np.log10(np.maximum(rms, 1e-9))
rms_1s = sm(rms_db, 1.0)
p5, p95 = np.percentile(rms_1s, 5), np.percentile(rms_1s, 95)

report = {
    "duration": round(dur, 3),
    "top_keys": top,
    "is_minor": "minor" in top[0]["key"],
    "section_chroma": sec_chroma,
    "centroid_hz": {
        "mean": round(float(cent_s.mean()), 1),
        "p5": round(float(np.percentile(cent_s, 5)), 1),
        "p95": round(float(np.percentile(cent_s, 95)), 1),
        "by_section": {name: round(float(cent_s[int(a*fps):min(int(b*fps), len(cent_s))].mean()), 1)
                        for name, (a, b) in SECTION.items()},
    },
    "dynamic_range_db": round(float(p95 - p5), 2),
    "crest_factor_db": round(float(20 * np.log10(np.max(np.abs(x)) / max(np.sqrt((x**2).mean()), 1e-9))), 2),
}
(OUT / "umbrella_mood.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(report, indent=2, ensure_ascii=False))
