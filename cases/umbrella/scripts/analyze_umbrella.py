#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Umbrella (Ember Island & Matte Remix) - audio analysis for PV storyboard calibration."""
import wave, json
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import MultipleLocator

BASE = Path(__file__).resolve().parent.parent
WAV = BASE / 'umbrella_32k_mono.wav'
OUT = BASE / 'data'
OUT.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

with wave.open(str(WAV)) as w:
    sr = w.getframerate()
    n = w.getnframes()
    x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0

dur = len(x) / sr
print(f"sr={sr} samples={len(x)} duration={dur:.3f}s ({int(dur//60)}:{dur%60:06.3f})")

WIN, HOP = 2048, 512
pad = (-len(x)) % HOP
x = np.concatenate([x, np.zeros(pad, np.float32)])
frames = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP]
winfn = np.hanning(WIN).astype(np.float32)
spec = np.abs(np.fft.rfft(frames * winfn, axis=1))
freqs = np.fft.rfftfreq(WIN, 1.0 / sr)
rms = np.sqrt((frames ** 2).mean(axis=1))
times = np.arange(len(rms)) * HOP / sr
fps = sr / HOP

def band(lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    return spec[:, m].mean(axis=1) if m.any() else np.zeros(len(rms))

bands = {
    "sub_20_85": band(20, 85),
    "lowmid_85_300": band(85, 300),
    "mid_300_2500": band(300, 2500),
    "vocal_2500_8000": band(2500, 8000),
    "high_8000_16000": band(8000, 16000),
}

def to_db(v):
    return 20 * np.log10(np.maximum(v, 1e-9))

rms_db = to_db(rms)
peak_db = 20 * np.log10(max(float(np.abs(x).max()), 1e-9))

# ---- BPM via spectral-flux autocorrelation ----
flux = np.maximum(0.0, np.diff(spec.sum(axis=1)))
flux = flux - flux.mean()
ac = np.correlate(flux, flux, "full")[len(flux) - 1:]
ac = ac / max(ac[0], 1e-12)
lags_s = np.arange(len(ac)) / fps
sel = np.where((lags_s >= 60.0 / 200) & (lags_s <= 60.0 / 60))[0]
order = sel[np.argsort(ac[sel])[-10:]][::-1]
bpm_cands = [{"bpm": round(float(60.0 / lags_s[i]), 2), "score": round(float(ac[i]), 4)} for i in order]

# ---- onset peaks ----
on = flux.copy()
on[on < 0] = 0
thr = np.percentile(on, 97)
peaks = np.where(on > thr)[0]
onsets = []
for p in peaks:
    if not onsets or (times[p] - onsets[-1]) > 0.12:
        onsets.append(float(times[p]))

# ---- block energy for section detection ----
blk = int(0.5 * fps)
nb = len(rms) // blk
pwr = (rms[: nb * blk].reshape(nb, blk) ** 2).mean(axis=1)
blk_db = 10 * np.log10(np.maximum(pwr, 1e-12))
bt = np.arange(nb) * 0.5
k = 8  # 4s half-window
diff = np.zeros(nb)
diff[k:-k] = blk_db[k:-k] - blk_db[:-2 * k]
jumps = [{"t": round(float(bt[i]), 2), "delta_db": round(float(diff[i]), 2), "level_db": round(float(blk_db[i]), 2)}
         for i in np.where(np.abs(diff) > 3.0)[0]]

# ---- 60fps normalized envelopes for Remotion ----
t60 = np.arange(0, dur, 1.0 / 60.0)
def resamp(v):
    vv = v / max(float(v.max()), 1e-9)
    return np.interp(t60, times, vv)
env60 = {
    "fps": 60,
    "frames": len(t60),
    "duration": round(dur, 3),
    "rms": [round(float(v), 4) for v in resamp(rms)],
    "sub": [round(float(v), 4) for v in resamp(bands["sub_20_85"])],
    "vocal": [round(float(v), 4) for v in resamp(bands["vocal_2500_8000"])],
    "high": [round(float(v), 4) for v in resamp(bands["high_8000_16000"])],
}
(OUT / "umbrella_envelope_60fps.json").write_text(json.dumps(env60, separators=(",", ":")), encoding="utf-8")

# ---- compare proposed storyboard timings against measured energy ----
proposed = [("S01", 0.00), ("S02", 23.14), ("S03", 51.43), ("S04", 75.43), ("S05", 102.86),
            ("S06", 130.29), ("S07", 157.71), ("S08", 185.14), ("S09", 208.29), ("S10", 236.57),
            ("S11", 264.00), ("S12", 281.14)]
cmp_rows = []
for name, t in proposed:
    i = int(min(max(t * fps, 0), len(rms) - 1))
    lo = max(i - int(1.5 * fps), 0)
    hi = min(i + int(1.5 * fps), len(rms))
    pre = float(rms_db[max(i - int(1.5 * fps), 0):max(i, 1)].mean()) if i > 0 else float(rms_db[0])
    post = float(rms_db[i:hi].mean())
    cmp_rows.append({"shot": name, "t": t, "rms_db_before": round(pre, 1), "rms_db_after": round(post, 1),
                     "delta": round(post - pre, 1), "in_range": t <= dur})

report = {
    "file": "Ember Island&Matte - Umbrella.mp3",
    "duration_sec": round(dur, 3),
    "duration_hms": f"{int(dur//60):02d}:{dur%60:05.2f}",
    "sample_rate_src": 44100,
    "channels_src": 2,
    "bitrate_src": 320000,
    "peak_dbfs": round(peak_db, 2),
    "mean_rms_db": round(float(rms_db.mean()), 2),
    "bpm_candidates": bpm_cands,
    "onsets_count": len(onsets),
    "section_jumps": jumps,
    "storyboard_check": cmp_rows,
    "band_energy_share_pct": {k: round(float((v ** 2).sum() / sum((vv ** 2).sum() for vv in bands.values()) * 100), 2)
                              for k, v in bands.items()},
}
(OUT / "umbrella_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

# ---- figures ----
plt.rcParams.update({"figure.dpi": 130, "font.size": 8, "axes.edgecolor": "#444",
                     "axes.labelcolor": "#ddd", "text.color": "#ddd",
                     "xtick.color": "#aaa", "ytick.color": "#aaa"})

fig, ax = plt.subplots(3, 1, figsize=(13, 9), sharex=True,
                       gridspec_kw={"height_ratios": [2.2, 2.2, 1]})
fig.patch.set_facecolor("#0B1120")
for a in ax:
    a.set_facecolor("#050811")
    a.grid(color="#1e293b", lw=0.5, alpha=0.6)

dec = max(len(x) // 6000, 1)
ax[0].plot(np.arange(0, len(x), dec) / sr, x[::dec], color="#38BDF8", lw=0.35, alpha=0.75)
ax[0].plot(times, rms_db - rms_db.min(), color="#F59E0B", lw=0.7, alpha=0.9, label="RMS envelope (shifted)")
ax[0].set_ylabel("waveform / RMS dB")
ax[0].legend(loc="upper right", facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")

colors = {"sub_20_85": "#F43F5E", "lowmid_85_300": "#8B5CF6", "mid_300_2500": "#7DD3FC",
          "vocal_2500_8000": "#34D399", "high_8000_16000": "#FBBF24"}
for k, v in bands.items():
    d = to_db(v)
    ax[1].plot(times, d - d.min(), color=colors[k], lw=0.55, alpha=0.85, label=k.replace("_", " ") + " Hz")

ax[1].set_ylabel("band energy (dB, min-shifted)")
ax[1].legend(loc="upper right", ncol=5, fontsize=6, facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")

ax[2].plot(times[:-1], flux / max(flux.max(), 1e-9), color="#94A3B8", lw=0.4)
ax[2].plot(times, rms / max(rms.max(), 1e-9), color="#7DD3FC", lw=0.5, alpha=0.6, label="RMS norm")
ax[2].set_ylabel("onset flux")
ax[2].set_xlabel("time (s)")

bpm_main = bpm_cands[0]["bpm"] if bpm_cands else 0
for name, t in proposed:
    for a in ax:
        a.axvline(t, color="#475569", lw=0.6, ls="--", alpha=0.55)
    ax[0].text(t + 0.15, ax[0].get_ylim()[1] * 0.92 if ax[0].get_ylim()[1] > 0 else 0.5,
               name, color="#64748B", fontsize=6)
for j in jumps:
    ax[0].axvline(j["t"], color="#F43F5E", lw=0.7, alpha=0.45)
ax[2].xaxis.set_major_locator(MultipleLocator(15))
fig.suptitle(f"Umbrella (Ember Island & Matte) | {dur/60:.2f} min | dur {dur:.2f}s | est. BPM {bpm_main:.1f}",
             color="#E2E8F0", fontsize=10)
fig.tight_layout()
fig.savefig(OUT / "umbrella_energy.png", facecolor=fig.get_facecolor())
plt.close(fig)

# section energy bars
fig2, axb = plt.subplots(figsize=(13, 3.4))
fig2.patch.set_facecolor("#0B1120")
axb.set_facecolor("#050811")
axb.bar(bt, blk_db, width=0.5, color="#1D4ED8", alpha=0.75)
for name, t in proposed:
    axb.axvline(t, color="#64748B", lw=0.5, ls="--")
    axb.text(t + 0.2, blk_db.max() * 0.98, name, color="#94A3B8", fontsize=6)
axb.set_xlabel("time (s)"); axb.set_ylabel("0.5s block power (dB)")
axb.grid(color="#1e293b", lw=0.5, alpha=0.6)
fig2.tight_layout()
fig2.savefig(OUT / "umbrella_sections.png", facecolor=fig2.get_facecolor())
plt.close(fig2)

print(json.dumps({k: report[k] for k in ("duration_sec", "duration_hms", "peak_dbfs", "mean_rms_db",
                                          "bpm_candidates", "onsets_count", "band_energy_share_pct")},
                 indent=2, ensure_ascii=False))
print("jumps:", json.dumps(jumps[:20], ensure_ascii=False))
print("storyboard:", json.dumps(cmp_rows, ensure_ascii=False))
