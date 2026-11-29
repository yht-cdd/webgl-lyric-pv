import * as THREE from "three";
import { makeSky, tickSky, cam, lerpCam, easeInOut } from "./base";
import type { Scene, CamState, GradeState } from "./base";
import { DEFAULT_GRADE as DG } from "./base";
import { watercolorMat, makeButterfly, rnd, clamp, lerp, smoothstep, bakeInstances } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneWindow } from "../core/timeline";

/**
 * S02 试卷迷宫塔楼（36 – 57.31s）/ 破茧暗场（107.5 – 122.28s）
 *
 * 同一场景出现两次，靠 t 切换两套内容：
 *   maze   —— 课桌矩阵 / 试卷风暴 / 麦克风架 / 玻璃屋檐
 *   cocoon —— 玻璃茧 / 残缺蝶 / Voronoi 碎片
 *
 * 压迫感只来自「太多」，不出现人脸、红叉、恐怖元素。
 */
export function makeS02(): Scene {
  const root = new THREE.Group();

  const sky = makeSky({ top: 0x1b2a3d, bot: 0x2e4256, horizon: 0x3a5068, cloud: 0.3, cloudColor: 0x8aa0b8 });
  root.add(sky);

  // ================= maze =================
  const maze = new THREE.Group();
  root.add(maze);

  // 地面
  const floorMat = watercolorMat({ base: 0x6b5a4a, shadow: 0x1e2a3a, light: 0x9fa8b4, rim: 0.4, grain: 0.8, steps: 5, fogNear: 40, fogFar: 150 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.2;
  maze.add(floor);

  // 课桌矩阵（合并几何，不用 InstancedMesh）
  const deskGeo = new THREE.BoxGeometry(2.6, 0.16, 1.5);
  const deskMat = watercolorMat({ base: 0x8a6c50, shadow: 0x22303f, light: 0xc9a878, rim: 0.6, grain: 0.7, steps: 5, fogNear: 30, fogFar: 130 });
  const legGeo = new THREE.BoxGeometry(0.12, 1.15, 0.12);
  const deskMats: THREE.Matrix4[] = [];
  const legMats: THREE.Matrix4[] = [];
  const d = new THREE.Object3D();
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 10; col++) {
      const x = (col - 4.5) * 5.2 + (rnd(row * 3 + col) - 0.5) * 0.4;
      const z = -6 - row * 6.5;
      const y = -1.1 - row * 0.12;
      d.position.set(x, y, z);
      d.rotation.set(0, (rnd(row * 7 + col) - 0.5) * 0.06, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      deskMats.push(d.matrix.clone());
      for (const [ox, oz] of [[-1.15, -0.6], [1.15, -0.6], [-1.15, 0.6], [1.15, 0.6]]) {
        d.position.set(x + ox, y - 0.6, z + oz);
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        legMats.push(d.matrix.clone());
      }
    }
  }
  const desks = new THREE.Mesh(bakeInstances(deskGeo, deskMats), deskMat);
  const legs = new THREE.Mesh(bakeInstances(legGeo, legMats), deskMat);
  desks.frustumCulled = false;
  legs.frustumCulled = false;
  maze.add(desks, legs);

  // 试卷风暴（整体旋转 + 内层反相，制造盘旋）
  const paperMat = watercolorMat({
    base: 0xf2efe4, shadow: 0x5d6b7a, light: 0xfffdf4, rim: 1.0, grain: 0.55,
    steps: 4, side: THREE.DoubleSide, transparent: true, opacity: 0.96, fogNear: 25, fogFar: 110,
  });
  const paperGeo = new THREE.PlaneGeometry(1.5, 2.1, 2, 2);
  const paperCount = 170;
  const swirlA = new THREE.Group();
  const swirlB = new THREE.Group();
  const paperMats: THREE.Matrix4[] = [];
  const pp = new THREE.Object3D();
  for (let i = 0; i < paperCount; i++) {
    const a = rnd(i * 1.9) * Math.PI * 2;
    const r = 3 + rnd(i * 3.3) * 17;
    const y = -0.5 + rnd(i * 5.7) * 13;
    pp.position.set(Math.cos(a) * r, y, Math.sin(a) * r - 6);
    pp.rotation.set(rnd(i * 7.9) * Math.PI, rnd(i * 9.1) * Math.PI, rnd(i * 11.3) * Math.PI);
    pp.scale.setScalar(0.7 + rnd(i * 13.7) * 0.8);
    pp.updateMatrix();
    paperMats.push(pp.matrix.clone());
  }
  const papers = new THREE.Mesh(bakeInstances(paperGeo, paperMats), paperMat);
  papers.frustumCulled = false;
  swirlA.add(papers);
  maze.add(swirlA, swirlB);

  // 红笔批注：几片带红字的纸，浮在近景
  const redMat = watercolorMat({ base: 0xef4444, shadow: 0x7a1d1d, light: 0xff9c95, rim: 0.9, grain: 0.3, steps: 3, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const g = new THREE.PlaneGeometry(0.7, 0.12);
    const m = new THREE.Mesh(g, redMat);
    const a = rnd(i * 4.1) * Math.PI * 2;
    const r = 4 + rnd(i * 6.3) * 6;
    m.position.set(Math.cos(a) * r, 2 + rnd(i * 8.1) * 5, Math.sin(a) * r - 6);
    m.rotation.z = (rnd(i * 2.7) - 0.5) * 0.7;
    m.rotation.y = rnd(i * 3.9) * Math.PI;
    swirlA.add(m);
  }

  // 百叶窗光（竖向光条）
  const barMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0x9fd8ff) }, uOpacity: { value: 0.16 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
      void main(){ float a = smoothstep(0.0,0.2,vUv.y)*(1.0-smoothstep(0.8,1.0,vUv.y)); gl_FragColor=vec4(uColor, a*uOpacity); }`,
  });
  for (let i = 0; i < 9; i++) {
    const g = new THREE.PlaneGeometry(0.5, 16);
    const m = new THREE.Mesh(g, barMat);
    m.position.set(-16 + i * 4, 6, -14);
    m.rotation.z = 0.16;
    maze.add(m);
  }

  // 麦克风架森林
  const micMat = watercolorMat({ base: 0x2b3442, shadow: 0x0f151f, light: 0xc8d4e4, rim: 1.0, grain: 0.35, steps: 4, fogNear: 20, fogFar: 80 });
  const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 1, 6);
  const baseGeo = new THREE.CylinderGeometry(0.5, 0.55, 0.08, 8);
  const poleMats: THREE.Matrix4[] = [];
  const baseMats: THREE.Matrix4[] = [];
  const mp = new THREE.Object3D();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + rnd(i * 2.3) * 0.12;
    const r = 5.2 + (i % 3) * 1.4;
    const h = 1.7 + rnd(i * 5.1) * 1.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r - 4;
    mp.position.set(x, -1.2 + h / 2, z);
    mp.rotation.set(0, 0, 0);
    mp.scale.set(1, h, 1);
    mp.updateMatrix();
    poleMats.push(mp.matrix.clone());
    mp.position.set(x, -1.18, z);
    mp.scale.set(1, 1, 1);
    mp.updateMatrix();
    baseMats.push(mp.matrix.clone());
  }
  const micPoles = new THREE.Mesh(bakeInstances(poleGeo, poleMats), micMat);
  const micBases = new THREE.Mesh(bakeInstances(baseGeo, baseMats), micMat);
  micPoles.frustumCulled = false;
  micBases.frustumCulled = false;
  maze.add(micPoles, micBases);

  // 玻璃屋檐
  const eaveMat = watercolorMat({
    base: 0xbfd4e8, shadow: 0x3d5570, light: 0xeaf4ff, rim: 0.5, grain: 0.25,
    steps: 4, transparent: true, opacity: 0.42, side: THREE.DoubleSide, fogNear: 40, fogFar: 120,
  });
  const eave = new THREE.Mesh(new THREE.PlaneGeometry(16, 5), eaveMat);
  eave.position.set(0, 3.2, -9);
  eave.rotation.x = -0.36;
  maze.add(eave);

  // ================= cocoon =================
  const cocoon = new THREE.Group();
  cocoon.visible = false;
  root.add(cocoon);

  const cocoonMat = watercolorMat({
    base: 0x9fc4e8, shadow: 0x14243a, light: 0xdff0ff, rim: 0.9, grain: 0.3,
    steps: 4, transparent: true, opacity: 0.28, side: THREE.DoubleSide, glow: 0.16,
  });
  const cocoonMesh = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 18), cocoonMat);
  cocoonMesh.scale.set(0.78, 1.25, 0.78);
  cocoonMesh.position.set(0, 1.5, -2);
  cocoon.add(cocoonMesh);

  const innerButterfly = makeButterfly(2.1, 0x86a8cc);
  innerButterfly.group.position.set(0, 1.5, -2);
  innerButterfly.group.rotation.z = 0.4;
  cocoon.add(innerButterfly.group);

  // Voronoi 碎片（120 片）
  const shardCount = 120;
  const shardMat = watercolorMat({
    base: 0x8fd8ff, shadow: 0x1b3a5f, light: 0xd8f4ff, rim: 1.0, grain: 0.2,
    steps: 3, transparent: true, opacity: 0.72, side: THREE.DoubleSide, glow: 0.35,
  });
  const shardGeo = new THREE.PlaneGeometry(0.42, 0.42);
  // 碎片用独立 Mesh（需要每帧改变换，且 InstancedMesh 在无头 Chrome 下只画第一个）
  const shardMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < shardCount; i++) {
    const m = new THREE.Mesh(shardGeo, shardMat);
    m.visible = false;
    cocoon.add(m);
    shardMeshes.push(m);
  }
  const shardData: { dir: THREE.Vector3; rot: THREE.Euler; pos0: THREE.Vector3; seed: number }[] = [];
  for (let i = 0; i < shardCount; i++) {
    const dir = new THREE.Vector3(rnd(i * 1.1) - 0.5, rnd(i * 2.2) - 0.5, rnd(i * 3.3) - 0.5).normalize();
    shardData.push({
      dir,
      rot: new THREE.Euler(rnd(i * 4.4) * Math.PI, rnd(i * 5.5) * Math.PI, rnd(i * 6.6) * Math.PI),
      pos0: new THREE.Vector3((rnd(i * 7.7) - 0.5) * 1.6, (rnd(i * 8.8) - 0.5) * 2.0, (rnd(i * 9.9) - 0.5) * 0.8),
      seed: rnd(i * 11.1),
    });
  }

  // ---- 相机 ----
  const MAZE_KEYS = [
    { t: 34.86, c: cam(0, 2.4, 20, 0, 1.6, 0, 24) },
    { t: 39.0, c: cam(0, 2.2, 16, 0, 1.4, -2, 24) },
    { t: 43.0, c: cam(0, 3.0, 13, 0, 1.8, -6, 34) },
    { t: 47.0, c: cam(1.5, 2.6, 9, 0, 1.6, -7, 30) },
    { t: 51.5, c: cam(-5.5, 0.2, 4.5, 0, 1.2, -5, 40) },
    { t: 54.8, c: cam(0, 1.4, -0.5, 0, 1.2, -8, 52) },
    { t: 57.31, c: cam(0, 1.5, 2.2, 0, 1.3, -10, 44) },
  ];
  const COCOON_KEYS = [
    { t: 107.5, c: cam(0, 1.9, 8.2, 0, 1.6, -2, 62) },
    { t: 111.5, c: cam(0, 1.6, 6.4, 0, 1.5, -2, 60) },
    { t: 115.5, c: cam(2.4, 2.0, 4.2, 0, 1.5, -2, 54) },
    { t: 119.1, c: cam(0, 2.6, 9.5, 0, 1.6, -3, 48) },
    { t: 122.28, c: cam(0, 2.4, 10.5, 0, 1.6, -3, 46) },
  ];

  function camFromKeys(keys: { t: number; c: CamState }[], t: number, shake = 0): CamState {
    let base: CamState;
    if (t <= keys[0].t) base = keys[0].c;
    else if (t >= keys[keys.length - 1].t) base = keys[keys.length - 1].c;
    else {
      base = keys[keys.length - 1].c;
      for (let i = 0; i < keys.length - 1; i++) {
        if (t >= keys[i].t && t <= keys[i + 1].t) {
          const u = easeInOut((t - keys[i].t) / (keys[i + 1].t - keys[i].t));
          base = lerpCam(keys[i].c, keys[i + 1].c, u);
          break;
        }
      }
    }
    if (shake > 0) {
      const s = Math.sin(t * 91.7) * 0.06 + Math.sin(t * 57.3) * 0.04;
      base = {
        ...base,
        pos: base.pos.clone().add(new THREE.Vector3(s, s * 0.6, 0).multiplyScalar(shake)),
        roll: base.roll + s * shake,
      };
    }
    return base;
  }

  let lastT = 0;

  return {
    id: "s02",
    root,

    update(t: number, _w: SceneWindow, a: Frame) {
      const dt = Math.max(0.001, t - lastT);
      lastT = t;
      tickSky(sky, t);

      const inCocoon = t > 100;
      maze.visible = !inCocoon;
      cocoon.visible = inCocoon;

      if (!inCocoon) {
        swirlA.rotation.y = t * 0.11;
        swirlA.position.y = Math.sin(t * 0.4) * 0.2;
        // 鼓点进入时试卷加速（36.0s）
        swirlA.rotation.y += a.bands.lowmid * 0.02;
        swirlB.rotation.y = -t * 0.07;
      } else {
        // 茧的脉动
        const pulse = 1 + Math.sin(t * 2.6) * 0.03 * (0.4 + a.bands.sub);
        cocoonMesh.scale.set(0.78 * pulse, 1.25 * pulse, 0.78 * pulse);

        const isBreak = t >= 119.1;
        innerButterfly.group.visible = !isBreak && t < 122.0;
        cocoonMesh.visible = t < 119.6;

        innerButterfly.flap(t, 3.2, 0.5);
        innerButterfly.group.rotation.z = 0.4 + Math.sin(t * 1.7) * 0.12;

        if (isBreak) {
          const bt = t - 119.1;
          // 121.0 是能量峰值：碎片在这一刻速度最大
          const burst = smoothstep(0.0, 2.0, bt);
          const peak = smoothstep(1.4, 1.9, bt) * (1 - smoothstep(2.6, 3.18, bt) * 0.55);
          for (let i = 0; i < shardCount; i++) {
            const s = shardData[i];
            const mesh = shardMeshes[i];
            mesh.visible = true;
            const speed = 1.6 + s.seed * 2.4;
            const dist = (burst * 7.0 + peak * 2.0) * speed;
            mesh.position.copy(s.pos0).addScaledVector(s.dir, dist);
            mesh.position.y += Math.sin(t * 1.4 + s.seed * 6.28) * 0.14;
            mesh.rotation.set(s.rot.x + t * 1.5 * s.seed, s.rot.y + t * 1.1, s.rot.z + t * 1.7);
            mesh.scale.setScalar(0.7 + s.seed * 0.9);
          }
        } else {
          for (const m of shardMeshes) m.visible = false;
        }
      }

      // 麦克风架轻微晃动
      if (!inCocoon) micPoles.rotation.y = Math.sin(t * 0.5) * 0.01;
      void dt;
    },

    camera(t: number) {
      if (t > 100) return camFromKeys(COCOON_KEYS, t, t > 111.5 && t < 119.1 ? 0.5 : 0);
      return camFromKeys(MAZE_KEYS, t);
    },

    grade(t: number): GradeState {
      if (t > 100) {
        // 破茧：全片最暗。119.1 起短暂过曝（碎裂闪白）
        const burst = smoothstep(119.1, 121.0, t) * (1 - smoothstep(121.2, 122.28, t));
        return {
          ...DG,
          exposure: 0.55 + burst * 0.9,
          saturation: lerp(0.45, 0.9, smoothstep(107.5, 122.28, t)),
          vignette: 0.72,
          grain: 0.1,
          halation: 0.1 + burst * 0.5,
          split: 0.8,
          fade: 0,
          fadeColor: 0x05070c,
        };
      }
      const cold = smoothstep(34.86, 40, t);
      return {
        ...DG,
        exposure: lerp(1.0, 0.86, cold),
        saturation: lerp(0.95, 0.6, cold),
        vignette: 0.5 + cold * 0.18,
        grain: 0.1,
        halation: 0.12,
        split: 0.8,
        fade: 0,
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
