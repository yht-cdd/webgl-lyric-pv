#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
音频实测模板：BPM 网格拟合 + 鼓点三分类 + 结构表 + 60fps 包络
依赖：numpy（不需要 librosa）

用法：
    ffmpeg -i input.mp3 -ac 1 -ar 32000 -c:a pcm_s16le analysis.wav
    python analyze_audio.py analysis.wav out_dir
"""
import sys, json, wave
from pathlib import Path
import numpy as np

WAV = Path(sys.argv[1] if len(sys.argv) > 1 else "analysis.wav")
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "analysis")
OUT.mkdir(parents=True, exist_ok=True)

# ---------------- 读取 ----------------
with wave.open(str(WAV)) as w:
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
dur = len(x) / sr
print(f"sr={sr} dur={dur:.3f}s")

# ---------------- STFT ----------------
WIN, HOP = 1024, 256
pad = (-len(x)) % HOP
x = np.concatenate([x, np.zeros(pad, np.float32)])
frames = np.lib.stride_tricks.sliding_window_view(x, WIN)[::HOP].astype(np.float32)
pw = np.abs(np.fft.rfft(frames * np.hanning(WIN).astype(np.float32), axis=1)) ** 2
freqs = np.fft.rfftfreq(WIN, 1 / sr)
rms = np.sqrt((frames ** 2).mean(1))
fps = sr / HOP
times = np.arange(len(rms)) / fps
rms_db = 20 * np.log10(np.maximum(rms, 1e-9))

def band(lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    return pw[:, m].sum(1)

sub, bass, lowmid = band(20, 85), band(85, 250), band(250, 800)
mid, pres, air = band(800, 2500), band(2500, 6000), band(6000, 16000)
total = pw.sum()
share = {k: round(float(v.sum() / total * 100), 2) for k, v in
         {"sub": sub, "bass": bass, "lowmid": lowmid, "mid": mid, "pres": pres, "air": air}.items()}

# ---------------- 节拍候选 ----------------
flux = np.maximum(0, np.diff(pw.sum(1)))
flux -= flux.mean()
ac = np.correlate(flux, flux, "full")[len(flux) - 1:]
ac /= max(ac[0], 1e-12)
lags = np.arange(len(ac)) / fps
sel = np.where((lags >= 60 / 220) & (lags <= 60 / 50))[0]
cand = [(float(60 / lags[i]), float(ac[i])) for i in sel[np.argsort(ac[sel])[-12:]][::-1]]

# ---------------- 段落边界（0.5s 块 +-4s 差分） ----------------
blk = int(0.5 * fps)
nb = len(rms) // blk
blk_db = 10 * np.log10(np.maximum((rms[:nb * blk].reshape(nb, blk) ** 2).mean(1), 1e-12))
k = 8
diff = np.zeros(nb)
diff[k:-k] = blk_db[k:-k] - blk_db[:-2 * k]
cand_b = []
for i in range(k, nb - k):
    if abs(diff[i]) >= 3.0 and abs(diff[i]) == np.abs(diff[max(0, i - 2):i + 3]).max():
        cand_b.append((round(float(i * 0.5), 2), round(float(diff[i]), 2)))
merged = []
for t, d in sorted(cand_b, key=lambda z: -abs(z[1])):
    if all(abs(t - m[0]) > 6 for m in merged):
        merged.append((t, d))
merged.sort()

# ---------------- 用边界拟合 BPM（选残差最小的候选） ----------------
def grid_err(ts, bpm):
    per = 60 / bpm
    r = (np.array(ts) / per) % 1.0
    r = np.minimum(r, 1 - r)
    return float(np.sqrt((r ** 2).mean()))

fit = []
for bpm, _ in cand:
    for mult in (0.5, 1, 2):
        b = bpm * mult
        if 50 <= b <= 220 and len(merged) >= 3:
            fit.append((b, grid_err([m[0] for m in merged], b)))
fit.sort(key=lambda z: z[1])

# ---------------- 鼓点三分类 ----------------
def onsets(v, thr=99.2):
    d = np.diff(10 * np.log10(np.maximum(v, 1e-12)))
    d[d < 0] = 0
    idx = []
    t0 = np.percentile(d, thr)
    for i in np.where(d > t0)[0]:
        if not idx or i - idx[-1] > int(0.08 * fps):
            idx.append(int(i))
    return [round(float(i / fps), 3) for i in idx]

hits = {
    "kick": onsets(sub + bass),
    "snare": onsets(lowmid * 0.4 + mid),
    "hihat": onsets(air),
}

# ---------------- 60fps 包络 ----------------
t60 = np.arange(0, dur, 1 / 60)

def norm(v):
    v = v / max(float(v.max()), 1e-12)
    return [round(float(q), 4) for q in np.interp(t60, times, v)]

envelope = {"fps": 60, "frames": len(t60), "duration": round(dur, 3),
            "rms": norm(rms), "sub": norm(sub), "vocal": norm(mid + pres), "high": norm(air)}

report = {
    "duration": round(dur, 3),
    "sample_rate": sr,
    "band_share_pct": share,
    "bpm_candidates": [{"bpm": round(b, 2), "grid_rmse": round(e, 4)} for b, e in
                       [(c[0], grid_err([m[0] for m in merged], c[0])) for c in cand[:5]]],
    "best_grid": {"bpm": round(fit[0][0], 2), "bar_sec": round(4 * 60 / fit[0][0], 4),
                  "rmse": round(fit[0][1], 4)} if fit else None,
    "boundaries": [{"t": t, "delta_db": d} for t, d in merged],
    "hits_count": {k: len(v) for k, v in hits.items()},
}

(OUT / "bpm_structure.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
(OUT / "hits.json").write_text(json.dumps(hits, ensure_ascii=False), encoding="utf-8")
(OUT / "envelope_60fps.json").write_text(json.dumps(envelope, separators=(",", ":")), encoding="utf-8")

print(json.dumps({k: report[k] for k in ("duration", "band_share_pct", "best_grid", "hits_count")},
                 indent=2, ensure_ascii=False))
print("boundaries:", merged[:12])
