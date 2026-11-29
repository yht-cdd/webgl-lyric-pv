import * as THREE from "three";
import { Director } from "./director";
import { Post } from "./gl/kit";
import { AudioClock } from "./core/clock";
import { sample, resetSmooth } from "./core/features";
import { DURATION } from "./core/timeline";
import { Lyrics, Hud } from "./ui";

const canvas = document.getElementById("cv") as HTMLCanvasElement;
const gate = document.getElementById("gate") as HTMLElement;
const lyricsRoot = document.getElementById("lyrics") as HTMLElement;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setClearColor(0x0b1020, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const MAX_DPR = 1.5;
function size() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  return { w: Math.floor(w * dpr), h: Math.floor(h * dpr) };
}

let { w, h } = size();

const director = new Director(w, h);
const post = new Post(w, h);
post.setSize(w, h);

director.prewarm(renderer);

const clock = new AudioClock();
const lyrics = new Lyrics(lyricsRoot);
const hud = new Hud(
  () => { clock.toggle(); hud.setPlaying(clock.playing); },
  (t) => { clock.seek(t); resetSmooth(); lyrics.reset(); }
);

let ready = false;
let exportMode = false;
let exportT = 0;
let exportFps = 60;
let lastWall = performance.now() / 1000;

function renderAt(t: number, dt: number) {
  const a = sample(t, dt);
  const g = director.update(t, a);
  const u = post.mat.uniforms;
  u.uExposure.value = g.exposure;
  u.uSaturation.value = g.saturation;
  u.uVignette.value = g.vignette;
  u.uGrain.value = g.grain;
  u.uHalation.value = g.halation;
  u.uSplit.value = g.split;
  u.uFade.value = g.fade;
  (u.uFadeColor.value as THREE.Color).setHex(g.fadeColor);
  post.render(renderer, director.scene, director.camera);
  lyrics.update(t);
  hud.update(t);
}

function loop() {
  requestAnimationFrame(loop);

  const wall = performance.now() / 1000;
  const dt = Math.min(0.1, Math.max(0.001, wall - lastWall));
  lastWall = wall;

  if (exportMode) {
    renderAt(exportT, 1 / 60);
    return;
  }

  const t = clock.playing || ready ? clock.now() : 0;
  renderAt(t, dt);
  hud.setPlaying(clock.playing);
}

// ---------------------------------------------------------------- 事件

window.addEventListener("resize", () => {
  const s = size();
  w = s.w;
  h = s.h;
  director.resize(window.innerWidth / window.innerHeight);
  post.setSize(w, h);
});

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    if (!ready) return;
    clock.toggle();
    hud.setPlaying(clock.playing);
    hud.show();
  }
  if (e.code === "ArrowRight") { clock.seek(clock.now() + 5); resetSmooth(); lyrics.reset(); }
  if (e.code === "ArrowLeft") { clock.seek(clock.now() - 5); resetSmooth(); lyrics.reset(); }
});

// ---------------------------------------------------------------- 启动

async function start() {
  gate.classList.add("gone");
  try {
    await clock.load("./素材/butterfly.mp3", (m) => {
      const p = gate.querySelector("p");
      if (p) p.textContent = m;
    });
    ready = true;
    await clock.play();
    hud.setPlaying(true);
    hud.show();
  } catch (err) {
    console.error(err);
    const p = gate.querySelector("p");
    if (p) p.textContent = "音频加载失败：" + String(err);
    gate.classList.remove("gone");
  }
}

gate.addEventListener("click", start);

// 先渲染第一帧（黑场），再等点击
renderAt(0, 1 / 60);
loop();

// 诊断用（不影响正常播放）
(window as unknown as Record<string, unknown>).__dbg = {
  renderer, director, post, clock,
  get t() { return clock.now(); },
};

// ---------------------------------------------------------------- 导出接口

interface VideoExport {
  runs: string[];
  begin: (id: string, opts: { fps: number }) => Promise<{ frames: number }>;
  frame: (i: number) => Promise<void>;
  end: () => void;
}

const videoExport: VideoExport = {
  runs: ["pv"],
  async begin(_id: string, opts: { fps: number }) {
    exportMode = true;
    exportFps = opts.fps > 0 ? opts.fps : 60;
    clock.pause();
    exportT = 0;
    resetSmooth();
    lyrics.reset();
    return { frames: Math.ceil(DURATION * exportFps) };
  },
  async frame(i: number) {
    // 时间只由 i / fps 决定，不依赖 wall clock；fps 来自 begin
    exportT = i / exportFps;
    renderAt(exportT, 1 / exportFps);
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  },
  end() {
    exportMode = false;
    lyrics.reset();
  },
};

(window as unknown as { videoExport: VideoExport }).videoExport = videoExport;
