import raw from "../data/features.json";

/**
 * 预计算音频特征表。
 *
 * 为什么不用 Web Audio AnalyserNode：作品要能 file:// 双击打开，
 * 本地音频通过 <audio> 播放时 createMediaElementSource() 会因同源策略抛错，
 * 整条音频管线会断。所以离线算好、运行时查表。
 *
 * 附带好处：同一时刻永远同一数值，逐帧导出不会抖。
 */

interface RawFeatures {
  fps: number;
  frames: number;
  duration: number;
  bands: Record<string, string>;
  rms: string;
  onset: string;
}

const F = raw as unknown as RawFeatures;

function b64ToU8(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const FPS = F.fps;
export const FRAMES = F.frames;

const SUB = b64ToU8(F.bands.sub);
const BASS = b64ToU8(F.bands.bass);
const LOWMID = b64ToU8(F.bands.lowmid);
const MID = b64ToU8(F.bands.mid);
const PRES = b64ToU8(F.bands.pres);
const AIR = b64ToU8(F.bands.air);
const RMS = b64ToU8(F.rms);
const ONSET = b64ToU8(F.onset);

/** 线性插值取帧 */
function pick(arr: Uint8Array, x: number): number {
  const i0 = Math.floor(x);
  if (i0 < 0) return arr[0] / 255;
  if (i0 >= FRAMES - 1) return arr[FRAMES - 1] / 255;
  const f = x - i0;
  return (arr[i0] * (1 - f) + arr[i0 + 1] * f) / 255;
}

export interface Bands {
  sub: number;
  bass: number;
  lowmid: number;
  mid: number;
  pres: number;
  air: number;
}

export interface Frame {
  rms: number;
  bands: Bands;
  /** 本帧的 onset 强度 0..1 */
  onset: number;
  beat: number;
  beatPhase: number;
  barPhase: number;
}

/**
 * 取某一时刻的音频状态。
 * 带着一点时间平滑：视觉上比逐帧精确更重要，
 * 逐帧跳变会让画面"抽搐"。
 */
const smooth = { sub: 0, bass: 0, lowmid: 0, mid: 0, pres: 0, air: 0, rms: 0 };

export function sample(t: number, dt = 1 / 60): Frame {
  const x = Math.max(0, t) * FPS;

  // 平滑系数：低频慢（要厚重），高频快（要灵敏）
  const kSlow = 1 - Math.exp(-dt * 6);
  const kFast = 1 - Math.exp(-dt * 15);

  const raw: Bands = {
    sub: pick(SUB, x),
    bass: pick(BASS, x),
    lowmid: pick(LOWMID, x),
    mid: pick(MID, x),
    pres: pick(PRES, x),
    air: pick(AIR, x),
  };

  smooth.sub += (raw.sub - smooth.sub) * kSlow;
  smooth.bass += (raw.bass - smooth.bass) * kSlow;
  smooth.lowmid += (raw.lowmid - smooth.lowmid) * kFast;
  smooth.mid += (raw.mid - smooth.mid) * kFast;
  smooth.pres += (raw.pres - smooth.pres) * kFast;
  smooth.air += (raw.air - smooth.air) * kFast;

  const r = pick(RMS, x);
  smooth.rms += (r - smooth.rms) * kFast;

  const beat = Math.floor(t / 0.5);
  const beatPhase = t / 0.5 - beat;
  const barPhase = t / 2.0 - Math.floor(t / 2.0);

  return {
    rms: smooth.rms,
    bands: { ...smooth },
    onset: pick(ONSET, x),
    beat,
    beatPhase,
    barPhase,
  };
}

/** 重置平滑状态（跳转后调用，避免残留旧值） */
export function resetSmooth() {
  smooth.sub = smooth.bass = smooth.lowmid = smooth.mid = smooth.pres = smooth.air = smooth.rms = 0;
}
