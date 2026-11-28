// 逐字歌词渲染（DOM 版，最小可用）
// 特点：每个字的 opacity / blur / letterSpacing 都是时间的纯函数
//
// 用法：
//   const view = new LyricView(container);
//   view.build(lines);            // 一次性建 span
//   view.update(t);               // 每帧调用

export interface Word {
  text: string;
  start: number; // 秒
  end: number;
}

export interface Line {
  start: number;
  words: Word[];
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = (k: number, p = 3) => 1 - Math.pow(1 - clamp(k), p);

export class LyricView {
  private root: HTMLElement;
  private lineEls: HTMLElement[] = [];
  private wordEls: HTMLElement[][] = [];
  private lines: Line[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.style.position = "absolute";
    this.root.style.inset = "0";
    this.root.style.pointerEvents = "none";
  }

  build(lines: Line[]) {
    this.lines = lines;
    this.root.innerHTML = "";
    this.lineEls = [];
    this.wordEls = [];

    for (const line of lines) {
      const el = document.createElement("div");
      el.style.position = "absolute";
      el.style.left = "50%";
      el.style.bottom = "18%";
      el.style.transform = "translateX(-50%)";
      el.style.textAlign = "center";
      el.style.whiteSpace = "nowrap";
      el.style.fontFamily = '"Cormorant Garamond", "Songti SC", serif';
      el.style.fontWeight = "300";
      el.style.opacity = "0";

      const spans: HTMLElement[] = [];
      for (const w of line.words) {
        const s = document.createElement("span");
        s.textContent = w.text + " ";
        s.style.display = "inline-block";
        s.style.willChange = "opacity, filter, letter-spacing";
        el.appendChild(s);
        spans.push(s);
      }

      this.root.appendChild(el);
      this.lineEls.push(el);
      this.wordEls.push(spans);
    }
  }

  /** 每帧调用；t 为音频时间（秒） */
  update(t: number, opts: { unit?: number } = {}) {
    const unit = opts.unit ?? window.innerWidth / 100;

    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i];
      const el = this.lineEls[i];
      const spans = this.wordEls[i];

      const lineEnd = this.lines[i + 1]?.start ?? line.start + 4;
      const lineLen = Math.max(0.4, lineEnd - line.start);

      // 行级可见度：前后各 0.35s 淡入淡出
      const inA = clamp((t - line.start + 0.35) / 0.7);
      const outA = 1 - clamp((t - (lineEnd - 0.2)) / 0.5);
      const lineAlpha = clamp(inA) * clamp(outA);

      if (lineAlpha <= 0.001) {
        if (el.style.opacity !== "0") el.style.opacity = "0";
        continue;
      }

      el.style.opacity = "1";
      el.style.fontSize = `${unit * 3.4}px`;

      for (let j = 0; j < line.words.length; j++) {
        const w = line.words[j];
        const sp = spans[j];

        // 该字的激活进度 0→1
        const dur = Math.max(0.08, w.end - w.start);
        const act = clamp((t - w.start) / dur);

        // 未唱到：模糊 + 半透明；唱到：清晰 + 发光
        const blur = (1 - act) * 4.5;
        const op = (0.22 + 0.78 * act) * lineAlpha;

        sp.style.opacity = op.toFixed(3);
        sp.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
        sp.style.letterSpacing = `${(0.08 + 0.08 * act).toFixed(3)}em`;
        sp.style.textShadow =
          act > 0.05
            ? `0 0 ${(unit * 2.4 * act).toFixed(1)}px rgba(125,211,252,${(0.55 * act).toFixed(2)})`
            : "none";
        sp.style.color = act > 0.6 ? "#eaf6ff" : "#9fb6c6";

        // 过冲：刚唱到时轻微放大，然后回落（模拟「字被点亮」）
        const pop = 1 + 0.06 * Math.sin(clamp((t - w.start) / 0.28) * Math.PI);
        sp.style.transform = `scale(${pop.toFixed(3)})`;
      }

      // 行整体：按人声能量做轻微上浮（可选，接 env.vocal）
      const lift = easeOut(clamp((t - line.start) / lineLen)) * 1.2 * unit * 0.01;
      el.style.transform = `translateX(-50%) translateY(${(-lift).toFixed(2)}px)`;
    }
  }
}

/* ------------------------------------------------------------------
 * 增强 LRC 解析（[mm:ss.xx] <mm:ss.xx>word ...）
 * ------------------------------------------------------------------ */
export function parseEnhancedLrc(src: string): Line[] {
  const out: Line[] = [];
  const lineRe = /^\[(\d+):(\d+\.\d+)\](.*)$/;
  const wordRe = /<(\d+):(\d+\.\d+)>([^<]+)/g;

  for (const raw of src.split(/\r?\n/)) {
    const m = lineRe.exec(raw.trim());
    if (!m) continue;
    const lineStart = +m[1] * 60 + +m[2];
    const rest = m[3];

    const words: Word[] = [];
    let wm: RegExpExecArray | null;
    wordRe.lastIndex = 0;
    while ((wm = wordRe.exec(rest))) {
      words.push({
        text: wm[3].trim(),
        start: +wm[1] * 60 + +wm[2],
        end: 0,
      });
    }
    for (let i = 0; i < words.length; i++) {
      words[i].end = words[i + 1]?.start ?? words[i].start + 0.45;
    }
    if (words.length) out.push({ start: lineStart, words });
  }
  return out;
}

/* ------------------------------------------------------------------
 * 性能注意
 *  1. 每次 update 只写 transform / opacity / filter，不碰 left/top/width
 *  2. 同时处于 blur 状态的 span 控制在 20 个以内
 *  3. 超过 200 字改用 Canvas 或 SDF（troika-three-text）
 * ------------------------------------------------------------------ */
