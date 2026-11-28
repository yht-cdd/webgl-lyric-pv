# 01 · 音频实测

目标：把一首歌变成**可编程的时间轴**——BPM、相位、鼓点、结构、包络。

---

## 1. 解码与预处理

```bash
ffmpeg -i input.mp3 -ac 1 -ar 32000 -c:a pcm_s16le analysis.wav
```

- 单声道 32kHz 足够：Nyquist 16kHz，覆盖 hihat 分析
- 分析用 32kHz，成片音频仍用原始 320kbps 文件，不二次转码

---

## 2. 节拍网格（不要相信 tempo 标量）

`librosa.beat.beat_track` 返回的 BPM 可能偏 2%+，但它输出的 beat 时刻序列是好的。用整个序列拟合直线：

```python
# T = 拍周期，t0 = 相位
A = np.vstack([np.arange(len(beats)), np.ones(len(beats))]).T
(T, t0), *_ = np.linalg.lstsq(A, beats, rcond=None)
bpm = 60.0 / T
residual = beats - (t0 + np.arange(len(beats)) * T)
```

**验收**：`max(|residual|) ≤ 15ms`（半帧内）才可信；否则有变速段，需分段拟合。

### 没有 librosa 时（numpy 版）

用谱通量做 onset，再自相关求周期，最后对候选 BPM 做网格拟合：

```python
flux = np.maximum(0, np.diff(np.abs(np.fft.rfft(frames * np.hanning(WIN), axis=1)).sum(1)))
flux = flux - flux.mean()
ac = np.correlate(flux, flux, "full")[len(flux)-1:]
ac /= ac[0]
lags = np.arange(len(ac)) / fps
sel = np.where((lags >= 60/200) & (lags <= 60/60))[0]   # 60–200 BPM
for i in sel[np.argsort(ac[sel])[-5:]]:
    print(60 / lags[i], ac[i])            # 候选
```

再拿每个候选去套**段落边界**（§4），选残差最小的那个。

### 半倍/双倍歧义必查

70 BPM 常被报成 140。判据不是听感：正确网格下 kick 应主要落在整数拍；若一半落拍、一半落半拍，网格快了一倍。三个候选（0.5x / 1x / 2x）各算一遍，选覆盖率最高的。

---

## 3. 鼓点三分类（决定什么钉在哪一拍）

| 类别 | 频段 | 驱动的动效 |
|---|---|---|
| **kick** | 20–160 Hz | 冲击 / slam / 骤缩 —— 画面「被砸」的一拍 |
| **snare** | 150–500 Hz 体 + 1–3 kHz 打击面（两者都要有） | 替换 / 闪切 / 构图切换 —— 「换一件事」的一拍 |
| **hihat** | 6–14 kHz | 微动密度 —— 密的段落可以密，稀的必须收 |

```python
def band_env(x, sr, lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    e = pw[:, m].sum(1)
    d = np.diff(10*np.log10(np.maximum(e, 1e-12)))
    d[d < 0] = 0
    return d
```

**命中表是候选池，不是触发器。** 每个 kick 不等于配一次画面冲击（见 R7）。kick 只用于挑出全片 2–3 个最强 hit。

### 先测频段占比

很多歌的高频能量不到 5%。开工前先算：

```python
for lo, hi in [(20,85),(85,250),(250,800),(800,2500),(2500,6000),(6000,16000)]:
    print(lo, hi, pw[:, (freqs>=lo)&(freqs<hi)].sum() / total)
```

高频 <3% 就别用 6–14kHz 当主力驱动，改用 700–4500Hz（人声主体）。

---

## 4. 结构表（RMS + 跳变）

0.5 秒块 RMS，做 ±4 秒差分，找 |Δ| > 3dB 的局部峰，按强度去重（间隔 6 秒内只留最强）：

```python
blk = int(0.5 * fps)
pwr = (rms[:len(rms)//blk*blk].reshape(-1, blk)**2).mean(1)
db = 10*np.log10(np.maximum(pwr, 1e-12))
k = 8
diff = np.zeros(len(db)); diff[k:-k] = db[k:-k] - db[:-2*k]
```

得到边界后，给每段算：`rms_db / sub_db / mid_db / air_db / low_ratio`，按能量分 LOW / MID / HIGH。

**输出两张表**：
1. 音乐结构表（段落起止 + 能量等级）
2. 最强 hit 拍号清单（全片 2–3 个）

---

## 5. 60fps 包络导出（给渲染用）

逐帧 FFT 在渲染时是瓶颈。预计算成表：

```python
t60 = np.arange(0, dur, 1/60)
env = {
  "fps": 60, "frames": len(t60),
  "rms":   [round(float(v),4) for v in np.interp(t60, times, rms/rms.max())],
  "sub":   [round(float(v),4) for v in np.interp(t60, times, sub/sub.max())],
  "vocal": [round(float(v),4) for v in np.interp(t60, times, vocal/vocal.max())],
  "high":  [round(float(v),4) for v in np.interp(t60, times, high/high.max())],
}
```

单文件约 400KB（17141 帧 × 4 通道），比运行时 FFT 便宜两个数量级。

---

## 6. 渲后回测（必须做）

渲染完成后从成片抽音轨，复测每个切点与网格的偏差：

```bash
ffmpeg -i out.mp4 -vn -ac 1 -ar 32000 back.wav
# 用同一套 onset 检测，取每个镜头的切换帧对应的音轨时刻，算偏差
```

**门槛**：
- 30fps 项目：≤ 3 帧（100ms）
- **60fps 项目：≤ 1.5 帧（25ms）**

> 注意：video-shotcraft 的「≤3 帧」是 30fps 标准。我们是 60fps，直接照搬等于放宽一倍。

若超差，先查是不是「把 slam 钉在了两拍之间」——强鼓点曲的重音几乎总在整数拍上。

---

## 7. 产物清单

| 文件 | 内容 |
|---|---|
| `bpm.json` | bpm / t0 / bar 长度 / 残差 |
| `hits.json` | kick/snare/hihat 命中（t, 强度, 类别） |
| `structure.json` | 段落表（起止 / 能量 / 主导频段） |
| `envelope_60fps.json` | 逐帧包络 |
| `lyrics.lrc` / `lyrics_enhanced.lrc` | 行级 / 逐字 |

用 `templates/analyze_audio.py` 起步，改两个常量即可跑。
