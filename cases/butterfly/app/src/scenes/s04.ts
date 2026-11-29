import * as THREE from "three";
import { makeSky, tickSky, cam, lerpCam, easeInOut } from "./base";
import type { Scene, CamState, GradeState } from "./base";
import { DEFAULT_GRADE as DG } from "./base";
import { watercolorMat, makeButterfly, rnd, clamp, lerp, smoothstep } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneWindow } from "../core/timeline";

/**
 * S04 星海琉璃穹顶（87 – 107.5s / 122.28 – 155s）
 *
 * 间奏：炫技（音柱 / 360 环绕 / 彩带）
 * 副歌二：重生（光丝缝合 / 光翼展开 / 群蝶漩涡）
 */
export function makeS04(): Scene {
  const root = new THREE.Group();

  const sky = makeSky({ top: 0x0a0518, bot: 0x1e1b4b, horizon: 0x2a2560, cloud: 0.35, cloudColor: 0x3a3470 });
  root.add(sky);

  // 星点
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const v = new THREE.Vector3(rnd(i * 1.3) - 0.5, rnd(i * 2.7) - 0.2, rnd(i * 3.9) - 0.5).normalize().multiplyScalar(320);
    starPos[i * 3] = v.x;
    starPos[i * 3 + 1] = v.y;
    starPos[i * 3 + 2] = v.z;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xaad4ff, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false,
  }));
  root.add(stars);

  // 舞台
  const stageMat = watercolorMat({
    base: 0x2a3560, shadow: 0x0b0e24, light: 0xa8c8ff, rim: 0.7, grain: 0.3, steps: 5,
    transparent: true, opacity: 0.8, glow: 0.12, fogNear: 60, fogFar: 220,
  });
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.6, 64), stageMat);
  stage.position.y = -0.6;
  root.add(stage);

  const rimMat = watercolorMat({ base: 0x66ccff, shadow: 0x123060, light: 0xd8f4ff, rim: 1.2, grain: 0.1, steps: 3, glow: 0.6 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(16, 0.09, 6, 96), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.28;
  root.add(rim);

  // 桁架穹顶
  const trussMat = new THREE.LineBasicMaterial({ color: 0x5f7fd8, transparent: true, opacity: 0.34 });
  const truss = new THREE.Group();
  for (let ring = 0; ring < 4; ring++) {
    const y = 10 + ring * 7;
    const r = 26 - ring * 4.5;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    truss.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), trussMat));
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pts = [
      new THREE.Vector3(Math.cos(a) * 26, 10, Math.sin(a) * 26),
      new THREE.Vector3(Math.cos(a) * 21.5, 17, Math.sin(a) * 21.5),
      new THREE.Vector3(Math.cos(a) * 17, 24, Math.sin(a) * 17),
      new THREE.Vector3(Math.cos(a) * 12.5, 31, Math.sin(a) * 12.5),
    ];
    truss.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), trussMat));
  }
  root.add(truss);

  // 12 根琉璃音柱
  const pillars: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 12.5;
    const g = new THREE.BoxGeometry(0.85, 1, 0.85);
    g.translate(0, 0.5, 0);
    const m = watercolorMat({
      base: 0x7fd8ff, shadow: 0x123060, light: 0xe0f8ff, rim: 1.1, grain: 0.15,
      steps: 4, transparent: true, opacity: 0.62, glow: 0.45,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    mesh.userData.phase = i * 0.3;
    mesh.userData.base = 2;
    root.add(mesh);
    pillars.push(mesh);
  }

  // 光翼（两个大平面 + fresnel）
  const wingMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0x66ccff) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv=uv; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      varying vec2 vUv; varying vec3 vN;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec2 d = vUv - 0.5;
        float r = fract(length(d) * 3.2 - uTime * 0.22);
        float rings = smoothstep(0.94, 1.0, r);
        float edge = pow(1.0 - abs(vN.z), 2.2);
        float alpha = (0.16 + edge * 0.55 + rings * 0.18) * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const wings = new THREE.Group();
  for (const sx of [-1, 1]) {
    const g = new THREE.PlaneGeometry(22, 34, 12, 16);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / 22;
      const y = pos.getY(i) / 34;
      pos.setZ(i, Math.sin(x * 3.4) * 1.6 + Math.cos(y * 3.1) * 1.2);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, wingMat);
    m.position.set(sx * 12, 16, -14);
    m.rotation.y = sx * 0.42;
    wings.add(m);
  }
  wings.visible = false;
  root.add(wings);

  // 彩带
  const ribbons: THREE.Mesh[] = [];
  const ribbonColors = [0xfbbf24, 0x66ccff, 0x8f7fe0];
  for (let i = 0; i < 5; i++) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI * 2.6 + i * 0.9;
      const r = 15 + Math.sin(k * 0.7 + i) * 4.5;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 8 + Math.sin(k * 0.9) * 9 + i * 1.6, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 36, 0.085, 5, false);
    const m = watercolorMat({
      base: ribbonColors[i % 3], shadow: 0x203060, light: 0xffffff, rim: 0.9, grain: 0.2,
      steps: 3, transparent: true, opacity: 0.7, glow: 0.35,
    });
    const mesh = new THREE.Mesh(g, m);
    root.add(mesh);
    ribbons.push(mesh);
  }

  // 主角蝶
  const hero = makeButterfly(1.7, 0xcdeeff);
  hero.group.position.set(0, 8, 0);
  root.add(hero.group);

  // 群蝶漩涡
  const swarm = [];
  for (let i = 0; i < 40; i++) {
    const b = makeButterfly(0.5 + rnd(i * 2.1) * 0.45, 0x9fe4ff);
    root.add(b.group);
    swarm.push({ b, a: rnd(i * 3.3) * Math.PI * 2, r: 5 + rnd(i * 4.7) * 16, y: 2 + rnd(i * 5.9) * 26, sp: 0.4 + rnd(i * 7.1) * 0.8 });
  }

  // 重组光丝
  const threadMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0x8fe0ff) }, uOpacity: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
      void main(){ float a = smoothstep(0.0,0.3,vUv.x)*(1.0-smoothstep(0.7,1.0,vUv.x)); gl_FragColor=vec4(uColor, a*uOpacity); }`,
  });
  const threads = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const a = (i / 16) * Math.PI * 2 + k * 0.5;
      pts.push(new THREE.Vector3(Math.cos(a) * (2 + k * 1.6), 8 + Math.sin(k * 1.3 + i) * 3, Math.sin(a) * (2 + k * 1.6)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 24, 0.05, 4, false);
    threads.add(new THREE.Mesh(g, threadMat));
  }
  threads.visible = false;
  root.add(threads);

  const INTRO_KEYS = [
    { t: 87.0, c: cam(0, 1.5, 34, 0, 10, 0, 18) },
    { t: 90.5, c: cam(0, 9, 30, 0, 12, 0, 22) },
    { t: 94.5, c: cam(0, 11, 26, 0, 11, 0, 24) },
    { t: 100.0, c: cam(0, 16, 30, 0, 12, 0, 20) },
    { t: 107.5, c: cam(0, 6, 20, 0, 8, 0, 26) },
  ];
  const CH2_KEYS = [
    { t: 122.28, c: cam(0, 8, 16, 0, 8, 0, 38) },
    { t: 126.5, c: cam(4, 9, 13, 0, 8, 0, 40) },
    { t: 131.0, c: cam(0, 7.5, 11, 0, 9, -2, 44) },
    { t: 136.0, c: cam(0, 12, 24, 0, 14, -6, 32) },
    { t: 141.0, c: cam(-9, 14, 26, 0, 15, 0, 26) },
    { t: 147.0, c: cam(0, 20, 30, 0, 16, 0, 24) },
    { t: 155.0, c: cam(0, 30, 26, 0, 24, 0, 22) },
  ];

  function camFrom(keys: { t: number; c: CamState }[], t: number, orbit = 0): CamState {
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
    if (orbit !== 0) {
      const p = base.pos.clone();
      const c = Math.cos(orbit);
      const s = Math.sin(orbit);
      base = { ...base, pos: new THREE.Vector3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) };
    }
    return base;
  }

  let lastT = 0;

  return {
    id: "s04",
    root,

    update(t: number, _w: SceneWindow, a: Frame) {
      const dt = Math.max(0.001, t - lastT);
      lastT = t;
      tickSky(sky, t);
      stars.rotation.y = t * 0.008;

      // 音柱：跟着 mid（800–2.5k）升降，相位错开
      for (const p of pillars) {
        const ph = p.userData.phase as number;
        const base = p.userData.base as number;
        const amp = 1 + (a.bands.mid * 0.8 + a.bands.lowmid * 0.4) * 7;
        const h = base + Math.max(0, Math.sin(t * 3.1 + ph) * 0.6 + amp) * 1.6;
        p.scale.y = h;
        const m = (p as THREE.Mesh).material as THREE.ShaderMaterial;
        m.uniforms.uGlow.value = 0.3 + a.bands.mid * 0.8;
      }

      // 彩带摆动
      ribbons.forEach((r, i) => {
        r.rotation.y = t * (0.08 + i * 0.008) * (i % 2 ? 1 : -1);
        r.rotation.z = Math.sin(t * 0.5 + i) * 0.08;
      });

      // 光翼（131s 起）
      const wingOn = smoothstep(131, 135.5, t);
      wings.visible = wingOn > 0.01;
      wingMat.uniforms.uOpacity.value = wingOn * 0.85;
      wingMat.uniforms.uTime.value = t;

      // 光丝（122.28 起）
      const threadOn = smoothstep(122.28, 125.5, t) * (1 - smoothstep(128, 131, t));
      threads.visible = threadOn > 0.01;
      threadMat.uniforms.uOpacity.value = threadOn * 0.9;
      threads.rotation.y = t * 0.4;

      // 主角蝶
      const born = smoothstep(126.5, 131, t);
      hero.group.visible = t > 126.0;
      hero.group.scale.setScalar(1.7 * (0.6 + born * 0.4));
      hero.group.position.y = 8 + Math.sin(t * 1.1) * 0.5;
      hero.group.position.x = Math.sin(t * 0.7) * 1.2;
      hero.flap(t, 7.0, 1.05);

      // 群蝶漩涡（141s 起）
      const swirl = smoothstep(136, 143, t);
      for (const it of swarm) {
        const ang = it.a + t * it.sp * (0.5 + swirl * 2.2);
        const r = it.r * (1 - swirl * 0.35);
        it.b.group.position.set(Math.cos(ang) * r, it.y + Math.sin(t * 1.6 + it.a) * 1.2, Math.sin(ang) * r);
        it.b.group.rotation.y = -ang;
        it.b.flap(t + it.a, 8.0 + swirl * 4, 1.0);
        it.b.group.visible = t > 136;
      }
      void dt;
    },

    camera(t: number) {
      if (t < 110) {
        // 间奏：360° 环绕（94.5–100）
        const orbit = t >= 94.5 && t <= 100 ? ((t - 94.5) / 5.5) * Math.PI * 2 : 0;
        return camFrom(INTRO_KEYS, t, orbit);
      }
      return camFrom(CH2_KEYS, t);
    },

    grade(t: number): GradeState {
      if (t < 110) {
        const dim = smoothstep(100, 107.5, t);
        return {
          ...DG,
          exposure: lerp(1.06, 0.6, dim),
          saturation: lerp(1.05, 0.7, dim),
          vignette: 0.46 + dim * 0.2,
          grain: 0.06,
          halation: 0.22,
          split: 0.4,
          fade: smoothstep(106.4, 107.2, t) * 0.6,
          fadeColor: 0x05070c,
        };
      }
      const heat = smoothstep(140, 155, t);
      return {
        ...DG,
        exposure: lerp(0.98, 1.16, heat),
        saturation: lerp(0.96, 1.12, heat),
        vignette: 0.44 - heat * 0.1,
        grain: 0.06,
        halation: 0.22 + heat * 0.3,
        split: 0.35,
        fade: smoothstep(154.2, 154.9, t) * 0.85,
        fadeColor: 0xfff4e0,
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
