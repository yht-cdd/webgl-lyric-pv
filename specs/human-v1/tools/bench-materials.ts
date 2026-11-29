import * as THREE from "three";

/**
 * 基准测试：复刻《2050》规格 2.2 节描述的 3D 管线，
 * 测这台机器（Iris Xe）在 1920x1080 下能跑多少帧。
 *
 * 三档对照：
 *   A 基线    —— 混凝土 PBR + 2048 PCFSoft 阴影
 *   B 玻璃    —— A + MeshPhysicalMaterial transmission（规格要求 0.88）
 *   C 全配    —— B + 程序化法线贴图 + 步态微动
 */

const W = 1920;
const H = 1080;

const canvas = document.createElement("canvas");
canvas.width = W;
canvas.height = H;
canvas.style.cssText = "position:fixed;left:0;top:0;width:640px;height:360px;";
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfd6ee);

const camera = new THREE.PerspectiveCamera(62, W / H, 0.1, 500);

// 光照（按规格：第三幕 10:30，方位角 42°，仰角 52°，5500K）
const hemi = new THREE.HemisphereLight(0xb8d4f5, 0x4a453e, 0.45);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff8eb, 2.8);
const az = (42 * Math.PI) / 180;
const el = (52 * Math.PI) / 180;
sun.position.set(Math.cos(el) * Math.sin(az) * 80, Math.sin(el) * 80, Math.cos(el) * Math.cos(az) * 80);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.camera.left = -60;
sun.shadow.camera.right = 60;
sun.shadow.camera.top = 60;
sun.shadow.camera.bottom = -60;
sun.shadow.camera.far = 220;
scene.add(sun);

// 地面（人行道地砖）
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 240),
  new THREE.MeshStandardMaterial({ color: 0x76736d, roughness: 0.65, metalness: 0.0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// 程序化噪声法线贴图（规格要求：清水混凝土外墙）
function makeNormalMap(size = 512): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const h = (x: number, y: number) => {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = 0.08;
      const l = h(x - 1, y) + h(x + 1, y) + h(x, y - 1) + h(x, y + 1);
      const dx = (h(x + 1, y) - h(x - 1, y)) * s;
      const dy = (h(x, y + 1) - h(x, y - 1)) * s;
      const i = (y * size + x) * 4;
      data[i] = Math.floor((dx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.floor((dy * 0.5 + 0.5) * 255);
      data[i + 2] = 255;
      data[i + 3] = 255;
      void l;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const concreteMat = new THREE.MeshStandardMaterial({
  color: 0x9c968c, roughness: 0.85, metalness: 0.05,
});
const concreteNormalMat = new THREE.MeshStandardMaterial({
  color: 0x9c968c, roughness: 0.85, metalness: 0.05,
  normalMap: makeNormalMap(), normalScale: new THREE.Vector2(0.6, 0.6),
});

// 玻璃幕墙（规格：transmission 0.88 / ior 1.5 / roughness 0.08）
const glassMat = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, transmission: 0.88, ior: 1.5, roughness: 0.08,
  metalness: 0.0, reflectivity: 0.9, thickness: 0.4, transparent: true,
});

const buildings: THREE.Mesh[] = [];
const glass: THREE.Mesh[] = [];

function buildCity(withNormal: boolean) {
  for (const b of buildings) scene.remove(b);
  for (const g of glass) scene.remove(g);
  buildings.length = 0;
  glass.length = 0;

  const mat = withNormal ? concreteNormalMat : concreteMat;
  for (let i = 0; i < 34; i++) {
    const w = 6 + ((i * 7) % 9);
    const hgt = 12 + ((i * 13) % 40);
    const dpt = 6 + ((i * 5) % 8);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, dpt), mat);
    const side = i % 2 === 0 ? -1 : 1;
    m.position.set(side * (12 + (i % 6) * 9), hgt / 2, -60 + i * 4.2);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    buildings.push(m);
  }
  // 咖啡馆玻璃幕墙 + 橱窗
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 0.25), glassMat);
    g.position.set(-10 + i * 5, 2.6, 6 + (i % 2) * 2);
    g.castShadow = false;
    scene.add(g);
    glass.push(g);
  }
}

// 行道树（阴影来源之一）
const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6b3a, roughness: 0.9 });
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.9 });
for (let i = 0; i < 14; i++) {
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 3.2, 6), trunkMat);
  t.position.set(i % 2 === 0 ? -7 : 7, 1.6, -40 + i * 6);
  t.castShadow = true;
  scene.add(t);
  const c = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), leafMat);
  c.position.set(t.position.x, 4.2, t.position.z);
  c.castShadow = true;
  scene.add(c);
}

// ---- 测量 ----
type Mode = "A" | "B" | "C";
const results: Record<string, unknown> = { running: true, mode: null };
(window as unknown as { __bench: unknown }).__bench = results;

let frames = 0;
let t0 = 0;
let rafId = 0;
let current: Mode = "A";

function setMode(m: Mode) {
  current = m;
  if (m === "A") { buildCity(false); for (const g of glass) g.visible = false; }
  if (m === "B") { buildCity(false); for (const g of glass) g.visible = true; }
  if (m === "C") { buildCity(true); for (const g of glass) g.visible = true; }
  frames = 0;
  t0 = performance.now();
}

let walkT = 0;
function tick() {
  rafId = requestAnimationFrame(tick);
  walkT += 1 / 60;
  // 第一人称步态（规格：垂直 3.2Hz，水平 1.6Hz）
  const bobY = current === "C" ? Math.abs(Math.sin(walkT * 3.2)) * 0.035 : 0;
  const swX = current === "C" ? Math.sin(walkT * 1.6) * 0.015 : 0;
  camera.position.set(-2 + swX, 1.68 + bobY, 26 - walkT * 1.4);
  camera.lookAt(-1, 2.4, walkT > 12 ? 2 : 0);

  renderer.render(scene, camera);
  frames++;
  const el = performance.now() - t0;
  if (el > 2500) {
    const fps = (frames / el) * 1000;
    const ms = el / frames;
    results[current] = { fps: +fps.toFixed(1), msPerFrame: +ms.toFixed(1), frames: frames };
    if (current === "A") setMode("B");
    else if (current === "B") setMode("C");
    else { results.running = false; cancelAnimationFrame(rafId); }
  }
}

setMode("A");
tick();
