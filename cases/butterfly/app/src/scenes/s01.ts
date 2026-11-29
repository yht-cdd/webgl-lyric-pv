import * as THREE from "three";
import {
  makeSky, tickSky, makeTerrain, makeGrassField, makeFlowerField,
  makeClouds, cam, lerpCam, easeInOut,
} from "./base";
import type { Scene, CamState, GradeState } from "./base";
import { DEFAULT_GRADE as DG } from "./base";
import { watercolorMat, makeButterfly, rnd, clamp, lerp, smoothstep } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneWindow } from "../core/timeline";

/**
 * S01 天空花海岛（0 – 34.86s）
 * 天青 + 暖白 + 蒲公英金。全片最干净的一段。
 */
export function makeS01(): Scene {
  const root = new THREE.Group();

  const sky = makeSky({
    top: 0x2f8fd0,
    bot: 0xfff7d8,
    horizon: 0xdfefff,
    cloud: 0.62,
    cloudColor: 0xffffff,
  });
  root.add(sky);

  const terrain = makeTerrain(230, 84, 0.9, 0x74c96a);
  terrain.position.y = -0.4;
  root.add(terrain);

  const grass = makeGrassField(16000, 72, 0.62);
  root.add(grass);

  const flowers = makeFlowerField(6000, 64, 0xfacc15);
  root.add(flowers);

  const clouds = makeClouds(18, 160, 0xfffdf5, 34);
  root.add(clouds);

  // ---- 风车 ----
  const pinwheel = new THREE.Group();
  const poleMat = watercolorMat({ base: 0x8a6a4a, shadow: 0x3d2b1e, light: 0xd9b98a, rim: 0.6, grain: 0.5 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 8), poleMat);
  pole.position.y = 2.1;
  pinwheel.add(pole);

  const bladeColors = [0xef6f6c, 0xf5a24b, 0xf7d94c, 0x6fc46f, 0x5bb8e8, 0x8f7fe0];
  const blades = new THREE.Group();
  blades.position.y = 4.2;
  // 风筝形叶片（不是矩形棍）
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0.05, -0.10);
  bladeShape.lineTo(1.30, -0.40);
  bladeShape.lineTo(1.62, 0.0);
  bladeShape.lineTo(1.30, 0.40);
  bladeShape.lineTo(0.05, 0.10);
  for (let i = 0; i < 6; i++) {
    const g = new THREE.ShapeGeometry(bladeShape, 8);
    const m = watercolorMat({
      base: bladeColors[i],
      shadow: 0x2a3f5f,
      light: 0xfff4d8,
      rim: 0.8,
      grain: 0.35,
      steps: 4,
      side: THREE.DoubleSide,
    });
    const blade = new THREE.Mesh(g, m);
    blade.rotation.z = (i / 6) * Math.PI * 2;
    blades.add(blade);
  }
  pinwheel.add(blades);
  pinwheel.position.set(-9, 0, 4);
  root.add(pinwheel);

  // ---- 挂饰穹顶（M06）----
  const mobile = new THREE.Group();
  mobile.position.set(0, 7.0, -6);
  const ringMat = watercolorMat({ base: 0xb98b5e, shadow: 0x4a3524, light: 0xe8c9a0, rim: 0.7, grain: 0.5 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.16, 8, 48), ringMat);
  ring.rotation.x = Math.PI / 2;
  mobile.add(ring);

  const hangColors = [0xfff2c4, 0xa8d8f0, 0xf5a24b, 0x8fd8a0, 0xe8a8d0];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const g = new THREE.PlaneGeometry(1.4, 1.4, 3, 3);
    const m = watercolorMat({
      base: hangColors[i % hangColors.length],
      shadow: 0x5f7fa8,
      light: 0xffffff,
      rim: 0.9,
      grain: 0.45,
      steps: 4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    const item = new THREE.Mesh(g, m);
    item.position.set(Math.cos(a) * 7.5, 1.6 + rnd(i * 3.3) * 4.2, Math.sin(a) * 7.5);
    mobile.add(item);
  }
  root.add(mobile);

  // ---- 白纸蝶群 ----
  const butterflies = [];
  for (let i = 0; i < 9; i++) {
    const b = makeButterfly(0.55 + rnd(i * 2.1) * 0.4, 0xfffaf0);
    const a = rnd(i * 3.7) * Math.PI * 2;
    const r = 6 + rnd(i * 5.3) * 16;
    b.group.position.set(Math.cos(a) * r, 2.5 + rnd(i * 7.1) * 7, Math.sin(a) * r);
    b.group.rotation.y = rnd(i * 9.3) * Math.PI * 2;
    root.add(b.group);
    butterflies.push({ b, a, r, y: b.group.position.y, ph: rnd(i * 11.7) * 10 });
  }

  // ---- 信封（M10）----
  const envelope = new THREE.Group();
  const envMat = watercolorMat({ base: 0xf2ead8, shadow: 0x8a7a62, light: 0xfffdf2, rim: 0.8, grain: 0.6 });
  const envBody = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 1.6), envMat);
  envelope.add(envBody);
  const flapGeo = new THREE.PlaneGeometry(2.4, 0.9);
  const flap = new THREE.Mesh(flapGeo, envMat.clone());
  flap.position.set(0, 0.48, 0);
  flap.rotation.x = -0.5;
  envelope.add(flap);
  envelope.position.set(0, 0.4, -2);
  envelope.rotation.y = 0.3;
  root.add(envelope);

  // ---- 相机关键帧 ----
  type Key = { t: number; c: CamState };
  const KEYS: Key[] = [
    { t: 0.0, c: cam(0, 9, 46, 0, 8, 0, 50) },
    { t: 2.2, c: cam(0, 8.4, 40, 0, 7, 0, 50) },
    { t: 5.2, c: cam(0, 6.2, 30, 0, 4.4, 0, 44) },
    { t: 8.2, c: cam(0, 19, 64, 0, 1, 0, 38) },
    { t: 12.0, c: cam(0, 2.6, 21, 0, 1.7, 6, 42) },
    { t: 15.5, c: cam(2.6, 2.0, 8.4, 2.3, 1.3, 5.2, 55) },
    { t: 17.4, c: cam(3.8, 3.2, 11.5, 0, 7.5, -3.5, 56) },
    { t: 19.0, c: cam(6.0, 2.2, 9.5, 0, 2.4, 1.5, 58) },
    { t: 22.5, c: cam(-7.5, 1.7, 7, 0, 1.6, 3.0, 62) },
    { t: 26.0, c: cam(0, 15, 42, 0, 3, 0, 42) },
    { t: 30.5, c: cam(0, 6.5, 22, 0, 26, -12, 36) },
    { t: 34.86, c: cam(0, 8.5, 56, 0, 2, 0, 24) },
  ];

  function cameraAt(t: number): CamState {
    if (t <= KEYS[0].t) return KEYS[0].c;
    for (let i = 0; i < KEYS.length - 1; i++) {
      const a = KEYS[i];
      const b = KEYS[i + 1];
      if (t >= a.t && t <= b.t) {
        const u = easeInOut((t - a.t) / (b.t - a.t));
        const c = lerpCam(a.c, b.c, u);
        // M07 滑轨额外横移
        if (a.t === 19.0) {
          c.pos.x = lerp(-7.5, 7.5, u);
        }
        return c;
      }
    }
    return KEYS[KEYS.length - 1].c;
  }

  let lastT = 0;

  return {
    id: "s01",
    root,

    update(t: number, _w: SceneWindow, a: Frame) {
      const dt = Math.max(0.001, t - lastT);
      lastT = t;

      tickSky(sky, t);
      // 草与花随风轻摆（整体旋转极微）
      grass.rotation.y = Math.sin(t * 0.12) * 0.004;
      flowers.rotation.y = Math.sin(t * 0.09 + 1.2) * 0.006;

      // 风车转速：12 秒一圈
      blades.rotation.z = -t * (Math.PI * 2 / 12);
      // 风浪：跟着 mid 频段轻微加速
      blades.rotation.z -= a.bands.mid * 0.25;

      // 挂饰公转
      mobile.rotation.y = t * (Math.PI * 2 / 16);
      mobile.children.forEach((c, i) => {
        if (i > 0) c.rotation.y += dt * 0.6 * (i % 2 ? 1 : -1);
      });

      // 蝶群环绕
      for (const it of butterflies) {
        const ang = it.a + t * 0.22;
        it.b.group.position.x = Math.cos(ang) * it.r;
        it.b.group.position.z = Math.sin(ang) * it.r;
        it.b.group.position.y = it.y + Math.sin(t * 0.9 + it.ph) * 0.7;
        it.b.group.rotation.y = -ang + Math.PI / 2;
        it.b.flap(t + it.ph, 7.2, 0.85);
      }

      // 信封翻开（M10）
      const ep = clamp((t - 30.5) / 4.36);
      flap.rotation.x = -0.5 - ep * 1.1;
      envelope.position.y = 0.4 + Math.sin(t * 0.8) * 0.03;
    },

    camera(t: number) {
      return cameraAt(t);
    },

    grade(t: number): GradeState {
      // 开场水墨渐显 + 结尾转冷（为 S02 铺垫）
      const fadeIn = 1 - smoothstep(0.0, 1.6, t);
      const cool = smoothstep(31.5, 34.86, t);
      return {
        ...DG,
        exposure: lerp(1.06, 0.94, cool),
        saturation: lerp(1.06, 0.72, cool),
        split: lerp(0.45, 0.85, cool),
        vignette: 0.38 + cool * 0.2,
        fade: fadeIn,
        fadeColor: 0x141a24,
      };
    },

    prewarm(renderer, camera) {
      renderer.compile(root, camera as THREE.PerspectiveCamera);
    },

    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((x) => x.dispose());
        }
      });
    },
  };
}
