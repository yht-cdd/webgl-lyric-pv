#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v4: validate LRC against detected onsets, fit real tempo, map sections to lyrics."""
import wave, json, re
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

BASE = Path(__file__).resolve().parent.parent
WAV = BASE / 'umbrella_32k_mono.wav'
OUT = BASE / 'data'
OUT.mkdir(parents=True, exist_ok=True)

with wave.open(str(WAV)) as w:
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
dur = len(x) / sr

WIN, HOP = 1024, 256
pad = (-len(x)) % HOP
x = np.concatenate([x, np.zeros(pad, np.float32)])
frames = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP].astype(np.float32)
mag = np.abs(np.fft.rfft(frames * np.hanning(WIN).astype(np.float32), axis=1))
freqs = np.fft.rfftfreq(WIN, 1.0 / sr)
fps = sr / HOP
t = np.arange(mag.shape[0]) / fps

def bm(lo, hi):
    return (freqs >= lo) & (freqs < hi)

def smooth(v, sec):
    k = max(int(sec * fps), 1)
    return np.convolve(v, np.ones(k, np.float32) / k, mode="same") if k > 1 else v

vocal = mag[:, bm(700, 4500)].sum(1)      # vocal formant zone
low = mag[:, bm(20, 250)].sum(1)
vocal_s = smooth(vocal, 0.05)
db = 10 * np.log10(np.maximum(vocal_s, 1e-12))
# onset = positive derivative, normalized
d = np.diff(db); d[d < 0] = 0
d = smooth(d, 0.02)
d /= max(float(d.max()), 1e-12)

# onset peaks
thr = np.percentile(d, 98.5)
peaks = []
for i in np.where(d > thr)[0]:
    if not peaks or (i - peaks[-1]) > int(0.10 * fps):
        peaks.append(i)
peak_t = np.array(peaks) / fps
peak_str = d[peaks]

# ---- parse LRC ----
lrc = []
for line in (BASE / 'lyrics' / 'umbrella.lrc').read_text(encoding="utf-8").splitlines():
    m = re.match(r"\[(\d+):(\d+\.\d+)\](.*)", line.strip())
    if m:
        lrc.append({"t": int(m.group(1)) * 60 + float(m.group(2)), "text": m.group(3).strip()})

# ---- align each line to nearest onset ----
rows = []
for L in lrc:
    if len(peak_t) == 0:
        continue
    j = int(np.argmin(np.abs(peak_t - L["t"])))
    off = float(peak_t[j] - L["t"])
    near = abs(off) <= 1.2
    rows.append({"t": L["t"], "text": L["text"][:44], "onset": round(float(peak_t[j]), 2),
                 "offset": round(off, 3), "abs_offset": round(abs(off), 3), "within_1s2": near})

aligned = [r for r in rows if r["within_1s2"]]
if aligned:
    offs = np.array([r["offset"] for r in aligned])
    stats = {"n": len(aligned), "median": round(float(np.median(offs)), 3),
             "mean_abs": round(float(np.abs(offs).mean()), 3),
             "p90_abs": round(float(np.percentile(np.abs(offs), 90)), 3),
             "max_abs": round(float(np.abs(offs).max()), 3)}
else:
    stats = {"n": 0}

# ---- tempo: three methods ----
# (a) LRC line-start grid fit over bar period
best = None
for per in np.arange(2.85, 3.35, 0.0005):
    for ph in np.arange(0, per, 0.05):
        r = ((np.array([L["t"] for L in lrc]) - ph) / per) % 1.0
        r = np.minimum(r, 1 - r)
        e = float(np.sqrt((r ** 2).mean()))
        if best is None or e < best[2]:
            best = (per, ph, e)
per, ph, err = best
bpm_from_lrc = 60.0 / per
# (b) onset autocorr
sig = d - d.mean()
ac = np.correlate(sig, sig, "full")[len(sig) - 1:]
ac /= max(ac[0], 1e-12)
lags = np.arange(len(ac)) / fps
sel = np.where((lags >= 2.7) & (lags <= 3.4))[0]
bpm_ac = 60.0 / lags[sel[np.argmax(ac[sel])]]
# (c) LRC inter-line interval clustering
iv = np.diff([L["t"] for L in lrc])
iv = iv[(iv > 1.4)]
iv_sorted = np.sort(iv)
bpm_iv = 60.0 / float(np.median(iv_sorted[iv_sorted < 4.0]))

# ---- section map incl instrumental gaps ----
gap_thr = 6.0
gaps = []
for a, b in zip(lrc[:-1], lrc[1:]):
    if b["t"] - a["t"] > gap_thr:
        gaps.append({"start": round(a["t"], 2), "end": round(b["t"], 2),
                     "len": round(b["t"] - a["t"], 2),
                     "prev": a["text"][:40], "next": b["text"][:40]})

report = {
    "duration": round(dur, 3),
    "tempo": {"bpm_from_lrc_gridfit": round(float(bpm_from_lrc), 2),
              "grid_period_sec": round(float(per), 4), "grid_rmse": round(float(err), 4),
              "bpm_from_onset_autocorr": round(float(bpm_ac), 2),
              "bpm_from_lrc_intervals": round(float(bpm_iv), 2),
              "frames_per_bar_60fps": round(float(per * 60), 2)},
    "lrc_alignment": stats,
    "lrc_rows": rows,
    "instrumental_gaps": gaps,
    "lrc_count": len(lrc),
}
(OUT / "umbrella_report_v4.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

print(json.dumps(report["tempo"], indent=2, ensure_ascii=False))
print("alignment:", json.dumps(stats, ensure_ascii=False))
print("gaps:", json.dumps(gaps, ensure_ascii=False, indent=2))
worst = sorted([r for r in rows if r["within_1s2"]], key=lambda r: -r["abs_offset"])[:8]
print("worst offsets:", json.dumps(worst, ensure_ascii=False, indent=2))
