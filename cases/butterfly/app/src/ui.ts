import lrcRaw from "./data/lyrics.txt";
import { parseLrc, type Line } from "./core/lrc";
import { DURATION, currentShot, BAR } from "./core/timeline";

/**
 * 歌词层 + 播放控制条。
 *
 * 歌词不是底部字幕条：每句按段落换位置与排版（竖排 / 横排 / 巨字），
 * 颜色随画面明暗切换。唱到的字才点亮。
 */

const LINES: Line[] = parseLrc(lrcRaw).filter((l) => !l.meta);

type Layout = "vert-right" | "vert-left" | "horiz-center" | "horiz-low" | "huge";

interface Slot {
  layout: Layout;
  color: string;
}

/** 按段落分配版式：主歌竖排、副歌横排、高潮巨字 */
function slotFor(index: number, t: number): Slot {
  if (t < 36) return { layout: index % 2 === 0 ? "vert-right" : "horiz-low", color: "#fdf8ea" };
  if (t < 57.31) return { layout: index % 2 === 0 ? "vert-left" : "horiz-center", color: "#e8f0fa" };
  if (t < 87) return { layout: index % 3 === 0 ? "huge" : "horiz-center", color: "#dff0ff" };
  if (t < 107.5) return { layout: "horiz-low", color: "#cfe4ff" };
  if (t < 122.28) return { layout: "vert-right", color: "#9fc4e8" };
  if (t < 155) return { layout: index % 2 === 0 ? "huge" : "horiz-center", color: "#e8f6ff" };
  if (t < 201) return { layout: index % 2 === 0 ? "horiz-center" : "vert-left", color: "#fff4e0" };
  return { layout: "horiz-low", color: "#4a3f30" };
}

const LAYOUT_CSS: Record<Layout, { style: (n: number) => string; size: number }> = {
  "vert-right": {
    size: 40,
    style: () => `right:7vw; top:16vh; writing-mode:vertical-rl; letter-spacing:.16em;`,
  },
  "vert-left": {
    size: 38,
    style: () => `left:8vw; top:20vh; writing-mode:vertical-rl; letter-spacing:.14em;`,
  },
  "horiz-center": {
    size: 46,
    style: () => `left:50%; top:74vh; transform:translateX(-50%); letter-spacing:.1em;`,
  },
  "horiz-low": {
    size: 40,
    style: () => `left:50%; top:80vh; transform:translateX(-50%); letter-spacing:.08em;`,
  },
  huge: {
    size: 64,
    style: () => `left:50%; top:22vh; transform:translateX(-50%); letter-spacing:.06em;`,
  },
};

export class Lyrics {
  private root: HTMLElement;
  private lineEls: HTMLDivElement[] = [];
  private charEls: HTMLSpanElement[][] = [];
  private shown = -1;

  constructor(root: HTMLElement) {
    this.root = root;
    for (let i = 0; i < LINES.length; i++) {
      const line = LINES[i];
      const el = document.createElement("div");
      el.className = "ln";
      el.style.opacity = "0";

      const chars: HTMLSpanElement[] = [];
      for (const w of line.words) {
        const s = document.createElement("span");
        s.className = "ch";
        s.textContent = w.ch;
        el.appendChild(s);
        chars.push(s);
      }
      this.root.appendChild(el);
      this.lineEls.push(el);
      this.charEls.push(chars);
    }
  }

  /** t: 音频时间 */
  update(t: number) {
    // 找当前行：t 已经过它的起点，且还没过下一行的起点
    let idx = -1;
    for (let i = LINES.length - 1; i >= 0; i--) {
      if (t >= LINES[i].t) { idx = i; break; }
    }

    if (idx !== this.shown) {
      if (this.shown >= 0) {
        const prev = this.lineEls[this.shown];
        prev.style.opacity = "0";
      }
      this.shown = idx;
      if (idx >= 0) {
        const line = LINES[idx];
        const el = this.lineEls[idx];
        const slot = slotFor(idx, t);
        const L = LAYOUT_CSS[slot.layout];
        el.style.cssText = L.style(idx) + `font-size:${L.size}px;color:${slot.color};opacity:1;`;
        // 换行时重置所有字
        for (const c of this.charEls[idx]) c.classList.remove("on");
      }
    }

    if (idx < 0) return;

    const line = LINES[idx];
    const chars = this.charEls[idx];
    const el = this.lineEls[idx];

    const words = line.words;
    const lastWordT = words.length ? words[words.length - 1].t : line.t;
    const sinceEnd = t - lastWordT;
    if (sinceEnd > 1.0) {
      el.style.opacity = String(Math.max(0, 1 - (sinceEnd - 1.0) / 1.4));
    } else {
      el.style.opacity = "1";
    }

    // 逐字点亮
    for (let k = 0; k < line.words.length; k++) {
      const on = t >= line.words[k].t - 0.06;
      const c = chars[k];
      if (on && !c.classList.contains("on")) c.classList.add("on");
      // 弹一下：唱到后 0.35s 内 scale 稍大
      const dt = t - line.words[k].t;
      if (dt >= 0 && dt < 0.35) {
        const p = dt / 0.35;
        c.style.transform = `translateY(0) scale(${1 + 0.18 * (1 - p)})`;
      } else if (dt >= 0.35) {
        c.style.transform = "";
      }
    }
  }

  reset() {
    for (const el of this.lineEls) el.style.opacity = "0";
    for (const cs of this.charEls) for (const c of cs) c.classList.remove("on");
    this.shown = -1;
  }
}

// ---------------------------------------------------------------- HUD

export class Hud {
  private play: HTMLButtonElement;
  private bar: HTMLElement;
  private fill: HTMLElement;
  private knob: HTMLElement;
  private time: HTMLElement;
  private shot: HTMLElement;
  private root: HTMLElement;
  private hideTimer = 0;

  constructor(onToggle: () => void, onSeek: (t: number) => void) {
    this.root = document.getElementById("hud")!;
    this.play = document.getElementById("play") as HTMLButtonElement;
    this.bar = document.getElementById("bar")!;
    this.fill = this.bar.querySelector("i")!;
    this.knob = this.bar.querySelector("b")!;
    this.time = document.getElementById("t")!;
    this.shot = document.getElementById("shot")!;

    this.play.addEventListener("click", onToggle);

    const seek = (e: MouseEvent) => {
      const r = this.bar.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      onSeek(p * DURATION);
    };
    this.bar.addEventListener("click", seek);

    // 鼠标移动时显示控制条
    window.addEventListener("mousemove", () => {
      this.root.classList.add("show");
      clearTimeout(this.hideTimer);
      this.hideTimer = window.setTimeout(() => this.root.classList.remove("show"), 2600);
    });
  }

  setPlaying(p: boolean) {
    this.play.textContent = p ? "❚❚" : "▶";
  }

  update(t: number) {
    const p = Math.min(1, t / DURATION);
    this.fill.style.width = (p * 100).toFixed(3) + "%";
    this.knob.style.left = (p * 100).toFixed(3) + "%";
    this.time.textContent = `${fmt(t)} / ${fmt(DURATION)}`;
    const s = currentShot(t);
    this.shot.textContent = `${s.id} · 第 ${Math.floor(t / BAR) + 1} 小节`;
  }

  show() {
    this.root.classList.add("show");
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.root.classList.remove("show"), 2600);
  }
}

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}
