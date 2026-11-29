import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

/**
 * 基准 2：IBL 管线成本。
 * 重点验证 PMREMGenerator 的耗时 —— 如果在每帧重建，离线渲染会直接爆炸。
 */

const W = 1920;
const H = 1080;
const canvas = document.createElement("canvas");
canvas.width = W;
canvas.height = H;
canvas.style.cssText = "position:fixed;left:0;top:0;width:560px;height:315px;";
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, W / H, 0.1, 500);
camera.position.set(-2, 1.68, 26);
camera.lookAt(0, 2, 0);

const results: Record<string, unknown> = { running: true };
(window as unknown as { __bench2: unknown }).__bench2 = results;

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

let hdrTex: THREE.Texture | null = null;
let envMap: THREE.Texture | null = null;

// 场景内容：与 bench1 同规模
const concrete = new THREE.MeshStandardMaterial({ color: 0x9c968c, roughness: 0.85, metalness: 0.05 });
const glass = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, transmission: 0.88, ior: 1.5, roughness: 0.08,
  reflectivity: 0.9, thickness: 0.4, transparent: true,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: 0x76736d, roughness: 0.65 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

for (let i = 0; i < 34; i++) {
  const w = 6 + ((i * 7) % 9);
  const hgt = 12 + ((i * 13) % 40);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, 6 + ((i * 5) % 8)), concrete);
  m.position.set((i % 2 ? 1 : -1) * (12 + (i % 6) * 9), hgt / 2, -60 + i * 4.2);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
}
for (let i = 0; i < 5; i++) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 0.25), glass);
  g.position.set(-10 + i * 5, 2.6, 6 + (i % 2) * 2);
  scene.add(g);
}

const sun = new THREE.DirectionalLight(0xfff8eb, 2.8);
sun.position.set(40, 63, 44);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
const sc = sun.shadow.camera as THREE.OrthographicCamera;
sc.left = sc.bottom = -60;
sc.right = sc.top = 60;
sc.far = 220;
sc.updateProjectionMatrix();
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xb8d4f5, 0x4a453e, 0.45));

function measure(label: string, fn: () => void) {
  const t0 = performance.now();
  fn();
  const ms = performance.now() - t0;
  results[label] = +ms.toFixed(1);
  return ms;
}

function fpsRun(label: string, frames: number, cb?: () => void) {
  return new Promise<number>((resolve) => {
    let n = 0;
    const t0 = performance.now();
    function step() {
      if (n >= frames) {
        const ms = (performance.now() - t0) / n;
        results[label] = { msPerFrame: +ms.toFixed(1), fps: +(1000 / ms).toFixed(1) };
        resolve(ms);
        return;
      }
      if (cb) cb();
      renderer.render(scene, camera);
      n++;
      requestAnimationFrame(step);
    }
    step();
  });
}

async function main() {
  // 1. HDR 解析
  await new Promise<void>((resolve, reject) => {
    new RGBELoader().load("./assets/urban_street_04_1k.hdr", (tex) => {
      hdrTex = tex as THREE.Texture;
      resolve();
    }, undefined, reject);
  });
  results.hdrLoaded = true;

  // 2. PMREM 首次生成（一次性成本）
  measure("pmrem_first_ms", () => {
    envMap = pmrem.fromEquirectangular(hdrTex!).texture;
    scene.environment = envMap;
    hdrTex!.dispose();
  });

  // 3. 有 IBL 的稳态帧时间
  await fpsRun("withIBL", 60);

  // 4. 每帧重建 PMREM 的成本（离线渲染必须避免的陷阱）
  results.pmrem_repeat_ms = (() => {
    const t0 = performance.now();
    const e = pmrem.fromScene(new THREE.Scene(), 0.04);
    e.texture.dispose();
    return +(performance.now() - t0).toFixed(1);
  })();

  // 5. 关 IBL、保留 transmission
  scene.environment = null;
  await fpsRun("noIBL_keepTransmission", 60);

  // 6. 开 IBL、关 transmission
  scene.environment = envMap;
  for (const c of scene.children) {
    const m = c as THREE.Mesh;
    if (m.material === glass) m.visible = false;
  }
  await fpsRun("withIBL_noTransmission", 60);

  // 7. 两者都关（纯混凝土 + 2048 阴影）
  scene.environment = null;
  await fpsRun("barePBR_shadowOnly", 60);

  results.running = false;
}

main().catch((e) => { results.error = String(e); results.running = false; });
