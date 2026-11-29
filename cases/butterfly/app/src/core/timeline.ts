/**
 * 时间轴：全部来自实测。
 *
 * BPM = 120.00（Ellis DP 拍点跟踪，CV 0.82%，命中率 5.82x vs 131 的 4.88x）
 * 1 beat = 0.5000s = 30 帧 @60
 * 1 bar  = 2.0000s = 120 帧 @60
 * 小节线从 0.0 开始（12.0 / 36.0 / 60.0 三个边界都是 2.0 的整数倍）
 */

export const BPM = 120;
export const BEAT = 60 / BPM; // 0.5
export const BAR = BEAT * 4;  // 2.0
export const DURATION = 215.504;

export type SceneId =
  | "s01"
  | "s02"
  | "s03"
  | "s04"
  | "s05"
  | "s06";

export interface Shot {
  i: number;
  id: string;
  start: number;
  end: number;
  scene: SceneId;
  title: string;
  move: string;
}

export const SHOTS: Shot[] = [
  { i: 1,  id: "M01", start: 0.0,    end: 2.2,    scene: "s01", title: "纸从黑暗里浮出", move: "50mm 固定" },
  { i: 2,  id: "M02", start: 2.2,    end: 5.2,    scene: "s01", title: "水彩晕开，片名浮现", move: "50mm Crane Down" },
  { i: 3,  id: "M03", start: 5.2,    end: 8.2,    scene: "s01", title: "浮岛升起", move: "35mm 后拉" },
  { i: 4,  id: "M04", start: 8.2,    end: 12.0,   scene: "s01", title: "降落花海", move: "35mm Crane Down" },
  { i: 5,  id: "M05", start: 12.0,   end: 15.5,   scene: "s01", title: "花海近景，白蝶停驻", move: "85mm 微距" },
  { i: 6,  id: "M06", start: 15.5,   end: 19.0,   scene: "s01", title: "挂饰穹顶", move: "50mm Orbit Up" },
  { i: 7,  id: "M07", start: 19.0,   end: 22.5,   scene: "s01", title: "风车与草浪", move: "85mm 低角度滑轨" },
  { i: 8,  id: "M08", start: 22.5,   end: 26.0,   scene: "s01", title: "云海上的人影", move: "50mm 后拉" },
  { i: 9,  id: "M09", start: 26.0,   end: 30.5,   scene: "s01", title: "蒲公英穿过光束", move: "35mm 仰角跟随" },
  { i: 10, id: "M10", start: 30.5,   end: 34.86,  scene: "s01", title: "信封与 Dolly Zoom", move: "24mm 希区柯克变焦" },
  { i: 11, id: "M11", start: 34.86,  end: 39.0,   scene: "s02", title: "花絮 Morph 成试卷", move: "24mm 固定" },
  { i: 12, id: "M12", start: 39.0,   end: 43.0,   scene: "s02", title: "课桌矩阵", move: "24mm 反向 Dolly Zoom" },
  { i: 13, id: "M13", start: 43.0,   end: 47.0,   scene: "s02", title: "试卷风暴，红笔批注", move: "28mm 缓转" },
  { i: 14, id: "M14", start: 47.0,   end: 51.5,   scene: "s02", title: "麦克风架森林", move: "35mm 贴地平移" },
  { i: 15, id: "M15", start: 51.5,   end: 54.8,   scene: "s02", title: "玻璃屋檐下的纸人", move: "50mm 推近 + 荷兰角" },
  { i: 16, id: "M16", start: 54.8,   end: 57.31,  scene: "s02", title: "「走吧」浮现", move: "35mm 前推" },
  { i: 17, id: "M17", start: 57.31,  end: 60.0,   scene: "s03", title: "文字镂空穿越", move: "35mm 穿字" },
  { i: 18, id: "M18", start: 60.0,   end: 63.5,   scene: "s03", title: "暴雨天台全貌", move: "28mm 疾速下压" },
  { i: 19, id: "M19", start: 63.5,   end: 67.0,   scene: "s03", title: "蝶群雨中流光", move: "35mm 横向跟随" },
  { i: 20, id: "M20", start: 67.0,   end: 70.5,   scene: "s03", title: "水面倒影", move: "24mm 贴水面滑行" },
  { i: 21, id: "M21", start: 70.5,   end: 74.0,   scene: "s03", title: "穿入水下的纸城", move: "28mm 上升" },
  { i: 22, id: "M22", start: 74.0,   end: 78.5,   scene: "s03", title: "琉璃蝶破水而出", move: "35mm 冲天拉升" },
  { i: 23, id: "M23", start: 78.5,   end: 82.5,   scene: "s03", title: "云隙裂开，光柱灌下", move: "35mm 仰角上升" },
  { i: 24, id: "M24", start: 82.5,   end: 87.0,   scene: "s03", title: "光中的蝶，翅膀透光", move: "65mm 环绕后拉" },
  { i: 25, id: "M25", start: 87.0,   end: 90.5,   scene: "s04", title: "白闪，舞台全貌", move: "18mm 快速升格" },
  { i: 26, id: "M26", start: 90.5,   end: 94.5,   scene: "s04", title: "琉璃音柱随频谱", move: "24mm 横移" },
  { i: 27, id: "M27", start: 94.5,   end: 100.0,  scene: "s04", title: "360° 环绕 Solo", move: "18mm 环绕" },
  { i: 28, id: "M28", start: 100.0,  end: 107.5,  scene: "s04", title: "彩带缠镜头，灯光熄灭", move: "24mm 被遮挡" },
  { i: 29, id: "M29", start: 107.5,  end: 111.5,  scene: "s02", title: "暗场，玻璃茧", move: "65mm 极慢推近" },
  { i: 30, id: "M30", start: 111.5,  end: 115.5,  scene: "s02", title: "茧内挣扎", move: "65mm 环绕微震" },
  { i: 31, id: "M31", start: 115.5,  end: 119.1,  scene: "s02", title: "破茧，残翅", move: "50mm 退后仰拍" },
  { i: 32, id: "M32", start: 119.1,  end: 122.28, scene: "s02", title: "Voronoi 碎裂", move: "固定机位" },
  { i: 33, id: "M33", start: 122.28, end: 126.5,  scene: "s04", title: "光丝缝合碎片", move: "35mm 环绕" },
  { i: 34, id: "M34", start: 126.5,  end: 131.0,  scene: "s04", title: "碎片归位，蝶重生", move: "50mm 推近" },
  { i: 35, id: "M35", start: 131.0,  end: 136.0,  scene: "s04", title: "光翼展开", move: "24mm Dynamic Crane" },
  { i: 36, id: "M36", start: 136.0,  end: 141.0,  scene: "s04", title: "彩带风暴", move: "28mm 穿行" },
  { i: 37, id: "M37", start: 141.0,  end: 147.0,  scene: "s04", title: "群蝶漩涡", move: "18mm 环绕" },
  { i: 38, id: "M38", start: 147.0,  end: 155.0,  scene: "s04", title: "穿过穹顶棱镜", move: "24mm 冲刺" },
  { i: 39, id: "M39", start: 155.0,  end: 160.0,  scene: "s05", title: "晚霞云海", move: "35mm 升起俯瞰" },
  { i: 40, id: "M40", start: 160.0,  end: 166.0,  scene: "s05", title: "晶体山峰通道", move: "35mm 沿通道前进" },
  { i: 41, id: "M41", start: 166.0,  end: 172.0,  scene: "s05", title: "晶体解体", move: "35mm 手持震颤" },
  { i: 42, id: "M42", start: 172.0,  end: 180.0,  scene: "s05", title: "暖光护蝶", move: "50mm 缓慢推近" },
  { i: 43, id: "M43", start: 180.0,  end: 190.0,  scene: "s05", title: "花种坠落成花海", move: "35mm 下降" },
  { i: 44, id: "M44", start: 190.0,  end: 195.5,  scene: "s05", title: "花海全景", move: "50mm 俯视推进" },
  { i: 45, id: "M45", start: 195.5,  end: 201.0,  scene: "s05", title: "花海融为纸面", move: "50mm 垂直下降" },
  { i: 46, id: "M46", start: 201.0,  end: 207.0,  scene: "s06", title: "摊开的绘本", move: "40mm 俯视推进" },
  { i: 47, id: "M47", start: 207.0,  end: 212.0,  scene: "s06", title: "立体书机关立起", move: "40mm 平移" },
  { i: 48, id: "M48", start: 212.0,  end: DURATION, scene: "s06", title: "蝶落回书页，收束", move: "50mm 静止" },
];

export interface SceneWindow {
  scene: SceneId;
  start: number;
  end: number;
  peak?: number;
}

export const SCENE_WINDOWS: SceneWindow[] = [
  { scene: "s01", start: 0, end: 34.86 },
  { scene: "s02", start: 34.86, end: 57.31, peak: 46 },
  { scene: "s03", start: 57.31, end: 87, peak: 80 },
  { scene: "s04", start: 87, end: 107.5, peak: 95 },
  { scene: "s02", start: 107.5, end: 122.28, peak: 119.1 },
  { scene: "s04", start: 122.28, end: 155, peak: 140 },
  { scene: "s05", start: 155, end: 201, peak: 167 },
  { scene: "s06", start: 201, end: DURATION },
];

export function currentShot(t: number): Shot {
  for (let i = SHOTS.length - 1; i >= 0; i--) if (t >= SHOTS[i].start) return SHOTS[i];
  return SHOTS[0];
}

export function currentWindow(t: number): SceneWindow {
  for (let i = SCENE_WINDOWS.length - 1; i >= 0; i--) if (t >= SCENE_WINDOWS[i].start) return SCENE_WINDOWS[i];
  return SCENE_WINDOWS[0];
}

/** 场景在时刻 t 内的相对进度 0..1 */
export function windowProgress(t: number, w: SceneWindow): number {
  return Math.min(1, Math.max(0, (t - w.start) / (w.end - w.start)));
}

export interface Transition {
  type: string;
  start: number;
  end: number;
}

export const TRANSITIONS: Transition[] = [
  { type: "T1", start: 0.2, end: 1.4 },
  { type: "T2", start: 34.86, end: 36.4 },
  { type: "T3", start: 57.31, end: 60.0 },
  { type: "T4", start: 86.4, end: 87.0 },
  { type: "T5", start: 70.5, end: 74.0 },
  { type: "T6", start: 199.4, end: 201.4 },
];

export function transitionAt(t: number): { type: string; p: number } | null {
  for (const s of TRANSITIONS) {
    if (t >= s.start && t <= s.end) return { type: s.type, p: (t - s.start) / (s.end - s.start) };
  }
  return null;
}
