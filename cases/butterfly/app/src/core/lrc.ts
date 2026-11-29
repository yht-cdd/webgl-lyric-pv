/** 逐字增强 LRC 解析。内联成字符串，避免 file:// 下 fetch 被拦截。 */

export interface Word {
  t: number;
  ch: string;
}

export interface Line {
  t: number;
  /** 整行纯文本 */
  text: string;
  words: Word[];
  /** 是否为间奏/结尾标记 */
  meta: boolean;
}

const TIME = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
const WORD = /<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g;

function parseTime(mm: string, ss: string): number {
  return parseInt(mm, 10) * 60 + parseFloat(ss);
}

export function parseLrc(src: string): Line[] {
  const out: Line[] = [];
  for (const rawLine of src.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("[ti:") || line.startsWith("[ar:") ||
        line.startsWith("[al:") || line.startsWith("[by:") ||
        line.startsWith("[bpm:") || line.startsWith("[offset:") ||
        line.startsWith("[re:") || line.startsWith("[note:")) continue;

    const head = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
    if (!head) continue;

    const lineT = parseTime(head[1], head[2]);
    const body = head[3];

    const words: Word[] = [];
    WORD.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = WORD.exec(body))) {
      const wt = parseTime(m[1], m[2]);
      const ch = m[3];
      if (ch) words.push({ t: wt, ch });
    }

    const text = words.map((w) => w.ch).join("").trim();
    const isMeta = /^\[(INTERLUDE|OUTRO|END)/.test(text) || text.startsWith("[");
    if (!text) continue;

    out.push({ t: lineT, text, words, meta: isMeta });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

/** 找出当前正在唱的行与字进度 */
export function currentLine(lines: Line[], t: number): { line: Line; index: number } | null {
  let idx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (t >= lines[i].t) { idx = i; break; }
  }
  if (idx < 0) return null;
  return { line: lines[idx], index: idx };
}
