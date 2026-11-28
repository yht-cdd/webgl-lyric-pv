#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""v5: final energy map with lyrics + drops, generate syllable-timed enhanced LRC."""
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
BPM = 79.0
BAR = 4 * 60.0 / BPM          # 3.03797 s
BEAT = 60.0 / BPM             # 0.75949 s
FPS = 60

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
fps = sr / HOP
t = np.arange(mag.shape[0]) / fps
rms = np.sqrt((frames ** 2).mean(1))

def bm(lo, hi):
    return (freqs >= lo) & (freqs < hi)

def smooth(v, s):
    k = max(int(s * fps), 1)
    return np.convolve(v, np.ones(k, np.float32) / k, "same") if k > 1 else v

sub = pw[:, bm(20, 250)].sum(1)
mid = pw[:, bm(800, 2500)].sum(1)
air = pw[:, bm(6000, 16000)].sum(1)
vocal = pw[:, bm(700, 4500)].sum(1)

lrc = []
for line in (BASE / 'lyrics' / 'umbrella.lrc').read_text(encoding="utf-8").splitlines():
    m = re.match(r"\[(\d+):(\d+\.\d+)\](.*)", line.strip())
    if m:
        lrc.append({"t": int(m.group(1)) * 60 + float(m.group(2)), "text": m.group(3).strip()})

DROPS = [(79.45, 107.19, "DROP 1 / instrumental"),
         (200.65, 254.39, "DROP 2 / final")]
STRUCT = [
    (0.00, 3.00, "silence head"),
    (3.00, 11.42, "intro"),
    (11.42, 34.96, "verse 1"),
    (36.62, 79.45, "chorus 1"),
    (79.45, 107.19, "DROP 1 (no vocal)"),
    (107.19, 133.32, "chorus 2"),
    (133.32, 156.48, "verse 2"),
    (156.48, 200.65, "chorus 3 + build"),
    (200.65, 254.39, "DROP 2 (no vocal)"),
    (254.39, 271.81, "outro vocal"),
    (271.81, 281.75, "outro ambient"),
    (281.75, dur, "silence tail"),
]

# ---- final figure ----
plt.rcParams.update({"figure.dpi": 150, "font.size": 8, "axes.edgecolor": "#444",
                     "axes.labelcolor": "#ddd", "text.color": "#ddd",
                     "xtick.color": "#aaa", "ytick.color": "#aaa"})
fig, (a0, a1) = plt.subplots(2, 1, figsize=(16, 8), sharex=True,
                             gridspec_kw={"height_ratios": [1.3, 1.5]})
fig.patch.set_facecolor("#0B1120")
for a in (a0, a1):
    a.set_facecolor("#050811")
    a.grid(color="#1e293b", lw=0.45, alpha=0.45)

# structure bands
for s, e, name in STRUCT:
    col = "#F43F5E" if "DROP" in name else ("#0E7490" if "silence" in name else "#1E3A8A")
    a0.axvspan(s, e, color=col, alpha=0.13)
    a1.axvspan(s, e, color=col, alpha=0.08)
    if e - s > 4:
        a0.text((s + e) / 2, 0.30, name, ha="center", va="bottom",
                color="#94A3B8", fontsize=6, rotation=0)

dec = max(len(x) // 14000, 1)
a0.plot(np.arange(0, len(x), dec) / sr, x[::dec] * 0.45, color="#1E40AF", lw=0.25, alpha=0.45)
a0.plot(t, smooth(rms, 0.2), color="#F59E0B", lw=0.85, label="RMS 0.2s")
a0.set_ylabel("waveform / RMS"); a0.set_ylim(-0.55, 0.40)
a0.legend(loc="lower right", fontsize=7, facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")

# lyric tick marks
for L in lrc:
    a0.axvline(L["t"], color="#7DD3FC", lw=0.5, alpha=0.55)
    a0.text(L["t"], 0.33, "|", color="#7DD3FC", fontsize=8)

for nm, sig, c in (("sub 20-250Hz", sub, "#F43F5E"), ("mid 800-2.5k", mid, "#7DD3FC"),
                   ("air 6-16k", air, "#FBBF24")):
    a1.plot(t, smooth(10 * np.log10(np.maximum(sig, 1e-12)), 0.5), color=c, lw=0.7, label=nm)
a1.set_ylabel("band power dB"); a1.set_xlabel("time (s)")
a1.legend(loc="upper right", ncol=3, fontsize=7, facecolor="#0B1120", edgecolor="#334155", labelcolor="#ddd")
a1.set_xlim(0, dur)

# bar grid markers every 8 bars
step = BAR * 8
n = 0
while n * step < dur:
    a1.axvline(n * step, color="#334155", lw=0.4, ls=":", alpha=0.5)
    n += 1

fig.suptitle(f"Umbrella (Ember Island & Matte Remix) | 320kbps/44.1kHz | 285.68s | "
             f"BPM {BPM:.1f} (bar {BAR:.4f}s = {BAR*FPS:.1f}f@60) | drops at 79.45 / 200.65",
             color="#E2E8F0", fontsize=10)
fig.tight_layout()
fig.savefig(OUT / "umbrella_final_map.png", facecolor=fig.get_facecolor())
plt.close(fig)

# ---- syllable-timed enhanced LRC ----
VOW = "aeiouyAEIOUY"

def syllables(word):
    w = re.sub(r"[^A-Za-z]", "", word)
    if not w:
        return 1
    groups = 0
    prev = False
    for ch in w.lower():
        cur = ch in "aeiouy"
        if cur and not prev:
            groups += 1
        prev = cur
    return max(groups, 1)

def tokenize(text):
    raw = re.findall(r"\(?[A-Za-z']+\)?|,", text)
    toks = [r for r in raw if r.strip()]
    if not toks:
        return [(text, 1)]
    return [(tk.strip("()"), syllables(tk)) for tk in toks]

# onset peaks on vocal band for snapping
db = 10 * np.log10(np.maximum(smooth(vocal, 0.05), 1e-12))
d = np.diff(db); d[d < 0] = 0
d = smooth(d, 0.02); d /= max(float(d.max()), 1e-12)
pk = []
for i in np.where(d > np.percentile(d, 98.0))[0]:
    if not pk or i - pk[-1] > int(0.09 * fps):
        pk.append(i)
pk_t = np.array(pk) / fps

def snap(ts):
    j = np.argmin(np.abs(pk_t - ts))
    return float(pk_t[j]) if abs(pk_t[j] - ts) <= 0.16 else ts

out = ["[ti:Umbrella (Ember Island & Matte Remix)]",
       "[ar:Ember Island & Matte]",
       f"[bpm:{BPM:.2f}]", "[offset:0]",
       "# syllable timings auto-derived: line starts = provided LRC, intra-line = syllable-weighted + onset snap (±0.16s)",
       ""]
for i, L in enumerate(lrc):
    nxt = lrc[i + 1]["t"] if i + 1 < len(lrc) else L["t"] + 3.2
    span = nxt - L["t"]
    # don't let an instrumental gap stretch the line
    if span > 5.0:
        span = min(span, 0.42 * sum(syl for _, syl in tokenize(L["text"])) + 0.8)
    toks = tokenize(L["text"])
    total_syl = sum(s for _, s in toks)
    line = f"[{int(L['t']//60):02d}:{L['t']%60:05.2f}]"
    acc = 0
    for tk, sy in toks:
        for k in range(sy):
            at = L["t"] + span * (acc / max(total_syl, 1))
            at = snap(at)
            line += f" <{int(at//60):02d}:{at%60:05.2f}>{tk if k == 0 else '~'}"
            acc += 1
    out.append(line)
(BASE / 'lyrics' / 'umbrella_enhanced.lrc').write_text("\n".join(out), encoding="utf-8")

summary = {
    "duration_sec": round(dur, 3),
    "music_end_sec": 281.75,
    "bpm": BPM,
    "bar_sec": round(BAR, 4),
    "beat_sec": round(BEAT, 4),
    "bar_frames_60fps": round(BAR * FPS, 2),
    "beat_frames_60fps": round(BEAT * FPS, 2),
    "total_bars": round(281.75 / BAR, 2),
    "loop_period_sec": 121.5,
    "drops": [{"start": a, "end": b, "len": round(b - a, 2), "label": n} for a, b, n in DROPS],
    "structure": [{"start": a, "end": b, "len": round(b - a, 2), "label": n} for a, b, n in STRUCT],
}
(OUT / "umbrella_structure_final.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(summary, indent=2, ensure_ascii=False))
print("enhanced lrc lines:", len(out))
