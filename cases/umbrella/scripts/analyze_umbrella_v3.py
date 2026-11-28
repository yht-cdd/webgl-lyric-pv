#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v3: fit tempo grid to section boundaries, refine boundaries, classify sections."""
import wave, json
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
pw = mag ** 2
freqs = np.fft.rfftfreq(WIN, 1.0 / sr)
rms = np.sqrt((frames ** 2).mean(axis=1))
fps = sr / HOP
t = np.arange(len(rms)) / fps
rms_db = 20 * np.log10(np.maximum(rms, 1e-9))

def bm(lo, hi):
    return (freqs >= lo) & (freqs < hi)

def smooth(v, sec):
    k = max(int(sec * fps), 1)
    return np.convolve(v, np.ones(k, np.float32) / k, mode="same") if k > 1 else v

sub = pw[:, bm(20, 120)].sum(1)
mid = pw[:, bm(800, 2500)].sum(1)
air = pw[:, bm(6000, 16000)].sum(1)
low_total = pw[:, bm(20, 250)].sum(1)

# ---- precise boundaries: 0.25s step, +-3s window ----
step = 0.25
nb = int(dur / step)
idx = np.clip((np.arange(nb + 1) * step * fps).astype(int), 0, len(rms_db) - 1)
lev = smooth(rms_db, 1.0)[idx]
k = int(3.0 / step)
delta = np.zeros(len(lev))
delta[k:-k] = lev[k:-k] - lev[:-2 * k]
cands = []
thr = 2.5
for i in range(k, len(lev) - k):
    if abs(delta[i]) >= thr:
        a, b = max(0, i - int(0.6 / step)), min(len(delta), i + int(0.6 / step) + 1)
        if abs(delta[i]) == np.abs(delta[a:b]).max():
            cands.append({"t": round(float(i * step), 2), "d": round(float(delta[i]), 2)})
merged = []
for c in sorted(cands, key=lambda z: -abs(z["d"])):
    if all(abs(c["t"] - m["t"]) > 5 for m in merged):
        merged.append(c)
merged.sort(key=lambda z: z["t"])

# ---- tempo grid fit ----
def grid_err(ts, bpm, offset=0.0):
    per = 60.0 / bpm
    r = ((np.array(ts) - offset) / per) % 1.0
    r = np.minimum(r, 1 - r)
    return float(np.sqrt((r ** 2).mean())), r

fit = []
for bpm in np.arange(60.0, 180.0, 0.02):
    e, r = grid_err([c["t"] for c in merged], bpm)
    fit.append((bpm, e))
fit.sort(key=lambda z: z[1])
best_fits = fit[:5]

# ---- sections ----
music_end = None
tail = np.where(smooth(rms, 0.5) < 1e-3)[0]
if len(tail):
    last_loud = np.where(smooth(rms, 0.5) >= 1e-3)[0][-1]
    music_end = round(float(t / 1.0)[last_loud], 2) if False else round(float(last_loud / fps), 2)

bounds = [0.0] + [c["t"] for c in merged if c["t"] < (music_end or dur)] + [music_end or dur]
sections = []
for i in range(len(bounds) - 1):
    a, b = bounds[i], bounds[i + 1]
    if b - a < 2:
        continue
    ia, ib = int(a * fps), min(int(b * fps), len(rms_db))
    if ib <= ia:
        continue
    sections.append({
        "start": round(a, 2), "end": round(b, 2), "dur": round(b - a, 2),
        "rms_db": round(float(rms_db[ia:ib].mean()), 1),
        "sub_db": round(float(10 * np.log10(max(sub[ia:ib].mean(), 1e-12))), 1),
        "mid_db": round(float(10 * np.log10(max(mid[ia:ib].mean(), 1e-12))), 1),
        "air_db": round(float(10 * np.log10(max(air[ia:ib].mean(), 1e-12))), 1),
        "low_ratio": round(float(low_total[ia:ib].mean() / max(pw[ia:ib].sum(1).mean(), 1e-12)), 3),
    })

# classify by loudness rank
lv = sorted([s["rms_db"] for s in sections])
lo_q, hi_q = lv[int(len(lv) * 0.33)], lv[int(len(lv) * 0.66)]
for s in sections:
    s["energy"] = "LOW" if s["rms_db"] <= lo_q else ("HIGH" if s["rms_db"] >= hi_q else "MID")

report = {
    "duration_sec": round(dur, 3),
    "music_end_sec": music_end,
    "silence_tail_sec": round(dur - (music_end or dur), 2) if music_end else None,
    "tempo_fit_top5": [{"bpm": round(float(b), 2), "grid_rmse": round(float(e), 4)} for b, e in best_fits],
    "beat_sec": round(60.0 / best_fits[0][0], 4),
    "bar_sec": round(4 * 60.0 / best_fits[0][0], 4),
    "bar_frames_60fps": round(4 * 60.0 / best_fits[0][0] * 60, 3),
    "boundaries": merged,
    "sections": sections,
}
(OUT / "umbrella_report_v3.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

# ---- figure: section map ----
plt.rcParams.update({"figure.dpi": 140, "font.size": 8, "axes.edgecolor": "#444",
                     "axes.labelcolor": "#ddd", "text.color": "#ddd",
                     "xtick.color": "#aaa", "ytick.color": "#aaa"})
fig, (a1, a2) = plt.subplots(2, 1, figsize=(15, 7), sharex=True,
                             gridspec_kw={"height_ratios": [2.3, 1]})
fig.patch.set_facecolor("#0B1120")
for a in (a1, a2):
    a.set_facecolor("#050811"); a.grid(color="#1e293b", lw=0.5, alpha=0.5)

col = {"LOW": "#1E3A8A", "MID": "#7C3AED", "HIGH": "#F43F5E"}
for s in sections:
    a1.axvspan(s["start"], s["end"], color=col[s["energy"]], alpha=0.16)
    a1.text((s["start"] + s["end"]) / 2, 0.96, f'{s["energy"]}\n{s["start"]:.1f}', ha="center",
            va="top", color="#CBD5E1", fontsize=5.5)

dec = max(len(x) // 12000, 1)
a1.plot(np.arange(0, len(x), dec) / sr, x[::dec] * 0.5, color="#1E40AF", lw=0.25, alpha=0.4)
a1.plot(t, smooth(rms, 0.25), color="#F59E0B", lw=0.9, label="RMS (0.25s)")
a1.set_ylabel("wave / RMS"); a1.set_ylim(-0.75, 0.55)
a1.legend(loc="lower right", fontsize=7, facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")

# beat grid overlay on second axis
bpm = best_fits[0][0]
per = 60.0 / bpm
for n in range(int(dur / per) + 1):
    a1.axvline(n * per, color="#0EA5E9", lw=0.25, alpha=0.18)

for nm, sig, c in (("sub 20-120", sub, "#F43F5E"), ("mid 800-2.5k", mid, "#7DD3FC"),
                   ("air 6-16k", air, "#FBBF24")):
    a2.plot(t, smooth(10 * np.log10(np.maximum(sig, 1e-12)), 0.6), color=c, lw=0.7, label=nm)
a2.set_ylabel("band dB"); a2.set_xlabel("time (s)")
a2.legend(loc="upper right", ncol=3, fontsize=7, facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")
a2.set_xlim(0, dur)

fig.suptitle(f"Umbrella | music ends {music_end:.2f}s | grid-fit {bpm:.2f} BPM "
             f"(bar {4*60/bpm:.3f}s = {4*60/bpm*60:.1f} frames@60) | silence tail {dur-(music_end or dur):.2f}s",
             color="#E2E8F0", fontsize=10)
fig.tight_layout()
fig.savefig(OUT / "umbrella_structure_v3.png", facecolor=fig.get_facecolor())
plt.close(fig)

print(json.dumps({k: report[k] for k in ("duration_sec", "music_end_sec", "silence_tail_sec",
                                          "tempo_fit_top5", "beat_sec", "bar_sec", "bar_frames_60fps")},
                 indent=2, ensure_ascii=False))
print("sections:")
for s in sections:
    print(f'  {s["start"]:7.2f} - {s["end"]:7.2f} ({s["dur"]:5.2f}s) {s["energy"]:4} '
          f'rms {s["rms_db"]:6.1f} sub {s["sub_db"]:6.1f} mid {s["mid_db"]:6.1f} air {s["air_db"]:6.1f} low% {s["low_ratio"]:.2f}')
