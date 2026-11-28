#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Umbrella - analysis v2: correct power-band shares, kick tempo, real section boundaries."""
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

WIN, HOP = 2048, 512
pad = (-len(x)) % HOP
x = np.concatenate([x, np.zeros(pad, np.float32)])
frames = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP].astype(np.float32)
winfn = np.hanning(WIN).astype(np.float32)
mag = np.abs(np.fft.rfft(frames * winfn, axis=1))
pw = mag ** 2
freqs = np.fft.rfftfreq(WIN, 1.0 / sr)
rms = np.sqrt((frames ** 2).mean(axis=1))
t = np.arange(len(rms)) * HOP / sr
fps = sr / HOP
rms_db = 20 * np.log10(np.maximum(rms, 1e-9))

def bmask(lo, hi):
    return (freqs >= lo) & (freqs < hi)

BANDS = {
    "sub_20_85": (20, 85),
    "bass_85_250": (85, 250),
    "lowmid_250_800": (250, 800),
    "mid_800_2500": (800, 2500),
    "presence_2500_6000": (2500, 6000),
    "air_6000_16000": (6000, 16000),
}
bser = {k: pw[:, bmask(*v)].sum(axis=1) for k, v in BANDS.items()}
total_pw = sum(bser.values())
share = {k: float(v.sum() / total_pw.sum() * 100) for k, v in bser.items()}

def smooth(v, sec=1.0):
    k = max(int(sec * fps), 1)
    if k <= 1:
        return v
    ker = np.ones(k, np.float32) / k
    return np.convolve(v, ker, mode="same")

rms_s = smooth(rms, 1.0)
rms_s_db = 20 * np.log10(np.maximum(rms_s, 1e-9))

# ---------- kick / tempo ----------
sub = bser["sub_20_85"] + bser["bass_85_250"]
sub_s = smooth(sub, 0.03)
sdb = 10 * np.log10(np.maximum(sub_s, 1e-12))
d = np.diff(sdb)
d[d < 0] = 0
thr = np.percentile(d, 99.2)
peaks = []
for i in np.where(d > thr)[0]:
    if not peaks or (i - peaks[-1]) > int(0.18 * fps):
        peaks.append(i)
pt = np.array(peaks) / fps
ioi = np.diff(pt)
ioi = ioi[(ioi > 0.25) & (ioi < 1.4)]
bpm_kick = 60.0 / np.median(ioi) if len(ioi) else 0

# global tempo candidates from kick autocorr (two tempo bands)
def tempo_from(sig, lo_bpm, hi_bpm):
    s = sig - sig.mean()
    ac = np.correlate(s, s, "full")[len(s) - 1:]
    ac /= max(ac[0], 1e-12)
    lag_s = np.arange(len(ac)) / fps
    sel = np.where((lag_s >= 60.0 / hi_bpm) & (lag_s <= 60.0 / lo_bpm))[0]
    if not len(sel):
        return None
    i = sel[np.argmax(ac[sel])]
    return {"bpm": round(float(60.0 / lag_s[i]), 2), "score": round(float(ac[i]), 4)}

kick_sig = d.copy()
fast = tempo_from(kick_sig, 120, 200)
slow = tempo_from(kick_sig, 55, 100)

# ---------- section boundaries ----------
step = 0.5
nb = int(dur / step)
idx = np.clip((np.arange(nb + 1) * step * fps).astype(int), 0, len(rms_s_db) - 1)
lev = rms_s_db[idx]
k = 8  # +-4s
delta = np.zeros(len(lev))
delta[k:-k] = lev[k:-k] - lev[:-2 * k]
cand = []
for i in range(k, len(lev) - k):
    if abs(delta[i]) >= 3.0 and abs(delta[i]) == np.abs(delta[max(0, i - 2):i + 3]).max():
        cand.append({"t": round(float(i * step), 2), "delta_db": round(float(delta[i]), 2),
                     "level_db": round(float(lev[i]), 2)})
# merge within 6s keep strongest
merged = []
for c in sorted(cand, key=lambda z: -abs(z["delta_db"])):
    if all(abs(c["t"] - m["t"]) > 6 for m in merged):
        merged.append(c)
merged.sort(key=lambda z: z["t"])

# silence / low-energy windows
low_thr = float(np.median(rms_s_db) - 12)
lowmask = rms_s_db < low_thr
low_runs = []
i = 0
while i < len(lowmask):
    if lowmask[i]:
        j = i
        while j < len(lowmask) and lowmask[j]:
            j += 1
        if (j - i) / fps > 0.8:
            low_runs.append({"start": round(float(i / fps), 2), "end": round(float(j / fps), 2)})
        i = j
    else:
        i += 1

# 10s energy table
table = []
for s in range(0, int(dur), 10):
    a, b = int(s * fps), min(int((s + 10) * fps), len(rms_s_db))
    table.append({"t": s, "rms_db": round(float(rms_s_db[a:b].mean()), 1),
                  "sub_db": round(float(10 * np.log10(max(bser["sub_20_85"][a:b].mean(), 1e-12))), 1),
                  "mid_db": round(float(10 * np.log10(max(bser["mid_800_2500"][a:b].mean(), 1e-12))), 1),
                  "air_db": round(float(10 * np.log10(max(bser["air_6000_16000"][a:b].mean(), 1e-12))), 1)})

report = {
    "duration_sec": round(dur, 3),
    "duration_hms": f"{int(dur//60):02d}:{dur%60:05.2f}",
    "peak_dbfs": round(float(20 * np.log10(max(np.abs(x).max(), 1e-9))), 2),
    "mean_rms_db": round(float(rms_db.mean()), 2),
    "median_rms_db": round(float(np.median(rms_s_db)), 2),
    "band_power_share_pct": {k: round(v, 2) for k, v in share.items()},
    "kick_bpm_median_ioi": round(float(bpm_kick), 2),
    "kick_count": len(pt),
    "tempo_fast_band": fast,
    "tempo_slow_band": slow,
    "section_boundaries": merged,
    "low_energy_runs": low_runs,
    "energy_table_10s": table,
}
(OUT / "umbrella_report_v2.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

# ---------- figures ----------
plt.rcParams.update({"figure.dpi": 130, "font.size": 8, "axes.edgecolor": "#444",
                     "axes.labelcolor": "#ddd", "text.color": "#ddd",
                     "xtick.color": "#aaa", "ytick.color": "#aaa"})

fig, ax = plt.subplots(3, 1, figsize=(14, 9.5), sharex=True,
                       gridspec_kw={"height_ratios": [1.5, 2.2, 1.1]})
fig.patch.set_facecolor("#0B1120")
for a in ax:
    a.set_facecolor("#050811")
    a.grid(color="#1e293b", lw=0.5, alpha=0.5)
    for sp in a.spines.values():
        sp.set_color("#334155")

dec = max(len(x) // 9000, 1)
ax[0].plot(np.arange(0, len(x), dec) / sr, x[::dec], color="#1E40AF", lw=0.3, alpha=0.55)
ax[0].plot(t, rms_s * 6, color="#F59E0B", lw=0.8)
ax[0].set_ylabel("waveform / RMS(x6)")
ax[0].set_ylim(-1.15, 1.15)

cmap = {"sub_20_85": "#F43F5E", "bass_85_250": "#FB7185", "lowmid_250_800": "#8B5CF6",
        "mid_800_2500": "#7DD3FC", "presence_2500_6000": "#34D399", "air_6000_16000": "#FBBF24"}
for k, v in bser.items():
    curve = smooth(10 * np.log10(np.maximum(v, 1e-12)), 1.2)
    ax[1].plot(t, curve, color=cmap[k], lw=0.7, alpha=0.9, label=f"{k} Hz ({share[k]:.1f}%)")
ax[1].set_ylabel("band power (dB, 1.2s smooth)")
ax[1].legend(loc="upper right", ncol=3, fontsize=6.5, facecolor="#0B1120",
             edgecolor="#334155", labelcolor="#ddd")

ax[2].plot(t, rms_s_db, color="#7DD3FC", lw=0.7, label="RMS dB (1s smooth)")
ax[2].axhline(float(np.median(rms_s_db)), color="#64748B", ls=":", lw=0.6)
ax[2].set_ylabel("loudness dBFS"); ax[2].set_xlabel("time (s)")
ax[2].legend(loc="lower left", fontsize=7, facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")

for c in merged:
    for a in ax:
        a.axvline(c["t"], color="#22D3EE", lw=0.7, ls="--", alpha=0.5)
    ax[0].text(c["t"] + 0.4, 0.95, f'{c["t"]:.1f}s {c["delta_db"]:+.1f}dB', color="#22D3EE", fontsize=5.5)

ax[2].set_xlim(0, dur)
fig.suptitle(f'Umbrella (Ember Island & Matte Remix) | 320kbps 44.1kHz | {dur:.2f}s | '
             f'kick-IOI {bpm_kick:.1f} BPM | fast {fast["bpm"] if fast else 0} / slow {slow["bpm"] if slow else 0}',
             color="#E2E8F0", fontsize=10)
fig.tight_layout()
fig.savefig(OUT / "umbrella_energy_v2.png", facecolor=fig.get_facecolor())
plt.close(fig)

# band share donut
fig3, ax3 = plt.subplots(figsize=(5.6, 5.6))
fig3.patch.set_facecolor("#0B1120"); ax3.set_facecolor("#0B1120")
ax3.pie([share[k] for k in BANDS], labels=[f"{k}\n{share[k]:.1f}%" for k in BANDS],
        colors=[cmap[k] for k in BANDS], textprops={"color": "#ddd", "fontsize": 7},
        wedgeprops={"edgecolor": "#0B1120"})
ax3.set_title("band power share", color="#E2E8F0")
fig3.tight_layout()
fig3.savefig(OUT / "umbrella_bandshare.png", facecolor=fig3.get_facecolor())
plt.close(fig3)

print(json.dumps({k: report[k] for k in ("duration_hms", "peak_dbfs", "mean_rms_db", "median_rms_db",
                                          "band_power_share_pct", "kick_bpm_median_ioi", "kick_count",
                                          "tempo_fast_band", "tempo_slow_band", "low_energy_runs")},
                 indent=2, ensure_ascii=False))
print("boundaries:", json.dumps(merged, ensure_ascii=False))
print("table:", json.dumps(table, ensure_ascii=False))
