import * as THREE from "three";
import { cam, lerpCam, easeInOut } from "./base";
import type { Scene, CamState, GradeState } from "./base";
import { DEFAULT_GRADE as DG } from "./base";
import { watercolorMat, makeButterfly, rnd, smoothstep, lerp } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneWindow } from "../core/timeline";

/**
 * S06 立体水彩绘本（201 – 215.504s）
 *
 * 首尾同构：开场是一张空白纸，结尾是一本立起来的绘本。
 * 立体机关用「绕底边旋转」实现，不做真纸张物理。
 */
export function makeS06(): Scene {
  const root = new THREE.Group();

  // 桌面
  const deskMat = watercolorMat({ base: 0xc89b6e, shadow: 0x4a2f1c, light: 0xe8c9a0, rim: 0.5, grain: 0.9, steps: 5, fogNear: 80, fogFar: 260 });
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), deskMat);
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = -0.4;
  root.add(desk);

  // 绘本（两页）
  const pageMat = watercolorMat({
    base: 0xfaf5e8, shadow: 0xb9a888, light: 0xffffff, rim: 0.9, grain: 0.85, steps: 4,
    fogNear: 100, fogFar: 300,
  });
  const book = new THREE.Group();
  book.position.set(0, 0.3, 0);   // 必须高于桌面 -0.4 加上页面下凹量

  for (const sx of [-1, 1]) {
    const g = new THREE.PlaneGeometry(19, 27, 18, 22);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / 19;
      const y = pos.getY(i) / 27;
      // 书页中间微微下凹 + 边缘翘起
      // 书脊略低、页边翘起。注意：整页必须始终高于桌面（desk y=-0.4），
      // 否则中间沉下去会被桌面遮住，两页会被看成四条白带。
      const sag = -Math.cos(x * Math.PI) * 0.13;
      const curl = Math.pow(Math.abs(x), 3) * 0.22;
      pos.setZ(i, sag + curl + Math.sin(y * 4) * 0.03);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    const page = new THREE.Mesh(g, pageMat);
    page.rotation.x = -Math.PI / 2;
    page.position.set(sx * 9.6, 0, 0);
    book.add(page);
  }
  root.add(book);

  // ---- 立体机关 ----
  interface Popup {
    group: THREE.Group;
    at: number;      // 弹出的时间
    delay: number;
  }
  const popups: Popup[] = [];

  function makePopup(x: number, z: number, build: (g: THREE.Group) => void, at: number, delay: number) {
    const g = new THREE.Group();
    g.position.set(x, 0.05, z);
    build(g);
    book.add(g);
    popups.push({ group: g, at, delay });
  }

  const greenMat = watercolorMat({ base: 0x6bbf72, shadow: 0x2a4a35, light: 0xd8f0b8, rim: 0.9, grain: 0.5, steps: 4, side: THREE.DoubleSide });
  const redMat = watercolorMat({ base: 0xe06a5a, shadow: 0x5a2020, light: 0xffc0a8, rim: 0.9, grain: 0.5, steps: 4, side: THREE.DoubleSide });
  const trunkMat = watercolorMat({ base: 0x9a6a42, shadow: 0x3a2414, light: 0xd8b080, rim: 0.6, grain: 0.6, steps: 4 });

  // 松树 / 枫树
  const treeSpecs: Array<[number, number, number, THREE.Material]> = [
    [-8, -6, 4.4, greenMat],
    [-11, 2, 3.4, greenMat],
    [-4, 5, 3.0, redMat],
    [6, -7, 4.0, redMat],
    [9, 2, 3.2, greenMat],
    [4, 6, 2.6, greenMat],
  ];
  for (const [x, z, h, mat] of treeSpecs) {
    makePopup(x, z, (g) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h * 0.36, 6), trunkMat);
      trunk.position.y = h * 0.18;
      g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const cg = new THREE.ConeGeometry(h * (0.42 - i * 0.09), h * 0.4, 7);
        const cone = new THREE.Mesh(cg, mat);
        cone.position.y = h * (0.34 + i * 0.22);
        g.add(cone);
      }
    }, 207.0, rnd(x * 3.1 + z) * 1.2);
  }

  // 彩虹拱门
  makePopup(0, -4, (g) => {
    const colors = [0xf87171, 0xfbbf24, 0xfde047, 0x4ade80, 0x38bdf8, 0x8b7fe8];
    colors.forEach((c, i) => {
      const m = watercolorMat({ base: c, shadow: 0x3a4a6a, light: 0xffffff, rim: 0.8, grain: 0.3, steps: 3, side: THREE.DoubleSide });
      const geo = new THREE.TorusGeometry(5.2 - i * 0.34, 0.3, 4, 32, Math.PI);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.y = 0.1;
      g.add(mesh);
    });
  }, 208.2, 0);

  // 蓝白纸折小人
  for (const [x, z] of [[-2.2, -1.4], [2.4, -1.0], [0.2, 1.8]]) {
    makePopup(x, z, (g) => {
      const bodyMat = watercolorMat({ base: 0x38bdf8, shadow: 0x1b4a6a, light: 0xd8f4ff, rim: 0.9, grain: 0.35, steps: 3, side: THREE.DoubleSide });
      const headMat = watercolorMat({ base: 0xfef3e0, shadow: 0x8a7a60, light: 0xffffff, rim: 0.8, grain: 0.3, steps: 3, side: THREE.DoubleSide });
      const body = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.9), bodyMat);
      body.position.y = 0.95;
      g.add(body);
      const head = new THREE.Mesh(new THREE.CircleGeometry(0.44, 12), headMat);
      head.position.y = 2.2;
      g.add(head);
    }, 209.0, rnd(x + z) * 0.9);
  }

  // 蜡笔
  const crayonMat = watercolorMat({ base: 0x38bdf8, shadow: 0x1b4a6a, light: 0xbfe8ff, rim: 0.8, grain: 0.4, steps: 4 });
  for (const [x, z, rot] of [[13, 6, 0.5], [-14, -4, -0.9]]) {
    const g = new THREE.CylinderGeometry(0.22, 0.22, 3.4, 8);
    const crayon = new THREE.Mesh(g, crayonMat);
    crayon.rotation.z = Math.PI / 2;
    crayon.rotation.y = rot;
    crayon.position.set(x, 0.24, z);
    root.add(crayon);
  }

  // 主角蝶
  const hero = makeButterfly(1.6, 0xcdeeff);
  hero.group.position.set(0, 3.2, 2);
  hero.group.rotation.x = -0.5;
  hero.group.visible = false;
  root.add(hero.group);

  const KEYS = [
    { t: 201.0, c: cam(0, 34, 30, 0, 0, 0, 40) },
    { t: 207.0, c: cam(0, 26, 22, 0, 0, -2, 42) },
    { t: 212.0, c: cam(0, 20, 18, 0, 0.5, 0, 46) },
    { t: 215.504, c: cam(0, 17, 15, 0, 0.6, 0, 50) },
  ];

  function cameraAt(t: number): CamState {
    if (t <= KEYS[0].t) return KEYS[0].c;
    for (let i = 0; i < KEYS.length - 1; i++) {
      const a = KEYS[i];
      const b = KEYS[i + 1];
      if (t >= a.t && t <= b.t) {
        const u = easeInOut((t - a.t) / (b.t - a.t));
        return lerpCam(a.c, b.c, u);
      }
    }
    return KEYS[KEYS.length - 1].c;
  }

  let lastT = 0;

  return {
    id: "s06",
    root,

    update(t: number, _w: SceneWindow, a: Frame) {
      const dt = Math.max(0.001, t - lastT);
      lastT = t;

      // 机关立起：绕底边旋转 -PI/2 → 0
      for (const p of popups) {
        const tt = p.at + p.delay;
        const u = THREE.MathUtils.clamp((t - tt) / 0.75, 0, 1);
        // 过冲回弹
        const e = u < 1 ? 1 - Math.pow(1 - u, 3) : 1;
        const bounce = Math.sin(u * Math.PI) * 0.06;
        p.group.rotation.x = -Math.PI / 2 * (1 - e) - bounce;
        p.group.visible = t > tt - 0.05;
      }

      // 蝶落下
      const land = smoothstep(212.0, 214.2, t);
      hero.group.visible = t > 211.6;
      hero.group.position.y = lerp(14, 1.9, land);
      hero.group.position.z = lerp(-6, 2, land);
      hero.group.rotation.x = lerp(-1.1, 0.15, land);
      hero.flap(t, lerp(7.0, 1.2, land), lerp(1.0, 0.08, land));

      // 书页轻微呼吸
      book.position.y = Math.sin(t * 0.6) * 0.02;
      void dt;
      void a;
    },

    camera(t: number) {
      return cameraAt(t);
    },

    grade(t: number): GradeState {
      const out = smoothstep(213.6, 215.4, t);
      return {
        ...DG,
        exposure: 1.06,
        saturation: lerp(0.95, 0.32, smoothstep(212, 215, t)),
        vignette: 0.4,
        grain: lerp(0.08, 0.13, smoothstep(210, 215, t)),
        halation: 0.14,
        split: 0.3,
        fade: out,
        fadeColor: 0x0b1020,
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
