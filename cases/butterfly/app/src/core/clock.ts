/**
 * 音频主时钟。
 *
 * 唯一时间源是 <audio>.currentTime，用 performance.now() 做帧间插值，
 * 因为浏览器 currentTime 的更新粒度是 ~15-50ms，直接用会让画面一顿一顿。
 * 偏差被钳制在 80ms 内，保证画面永远不跑到声音前面。
 */
export class AudioClock {
  readonly audio: HTMLAudioElement;
  duration = 215.504;
  ready = false;

  private baseT = 0;
  private baseWall = 0;
  private lastAudioT = -1;
  private objectUrl: string | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.audio.crossOrigin = "anonymous";
    this.audio.loop = false;
  }

  async load(url: string, onProgress?: (msg: string) => void): Promise<void> {
    onProgress?.("正在载入音频…");
    this.audio.src = url;

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        this.audio.removeEventListener("loadedmetadata", ok);
        this.audio.removeEventListener("canplay", ok);
        this.audio.removeEventListener("error", bad);
      };
      const ok = () => {
        cleanup();
        resolve();
      };
      const bad = () => {
        cleanup();
        const code = this.audio.error?.code;
        reject(new Error(`音频加载失败${code ? `（code ${code}）` : ""}`));
      };
      if (this.audio.readyState >= 1) return ok();
      this.audio.addEventListener("loadedmetadata", ok);
      this.audio.addEventListener("canplay", ok);
      this.audio.addEventListener("error", bad);
      this.audio.load();
    });

    if (isFinite(this.audio.duration) && this.audio.duration > 10) {
      this.duration = this.audio.duration;
    }
    this.ready = true;
  }

  get playing(): boolean {
    return !this.audio.paused && !this.audio.ended;
  }

  async play() {
    if (this.audio.ended || this.audio.currentTime >= this.duration - 0.05) {
      this.seek(0);
    }
    await this.audio.play();
    this.baseT = this.audio.currentTime;
    this.baseWall = performance.now() / 1000;
    this.lastAudioT = this.audio.currentTime;
  }

  pause() {
    this.audio.pause();
  }

  toggle() {
    if (this.playing) this.pause();
    else void this.play();
  }

  seek(t: number) {
    const tt = Math.max(0, Math.min(this.duration - 0.01, t));
    this.audio.currentTime = tt;
    this.baseT = tt;
    this.baseWall = performance.now() / 1000;
    this.lastAudioT = tt;
  }

  setVolume(v: number) {
    this.audio.volume = Math.max(0, Math.min(1, v));
  }

  /** 插值后的音频时间（秒） */
  now(): number {
    const a = this.audio.currentTime;
    if (!this.playing) return a;

    const w = performance.now() / 1000;
    if (a !== this.lastAudioT) {
      this.lastAudioT = a;
      this.baseT = a;
      this.baseWall = w;
    }
    let t = this.baseT + (w - this.baseWall);
    if (t > a + 0.08) t = a + 0.08;
    if (t < a) t = a;
    return t;
  }

  dispose() {
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }
}
