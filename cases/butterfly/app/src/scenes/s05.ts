import * as THREE from "three";
import { makeSky, tickSky, makeClouds, makeFlowerField, cam, lerpCam, easeInOut } from "./base";
import type { Scene, CamState, GradeState } from "./base";
import { DEFAULT_GRADE as DG } from "./base";
import { watercolorMat, makeButterfly, rnd, clamp, lerp, smoothstep } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneWindow } from "../core/timeline";

/**
 * S05 晚霞结晶圣殿（155 – 201s）
 *
 * 155–167 云海与晶体山；167.0 最大能量跃升 → 晶体解体 + 全片唯一镜头震颤；
 * 172–190 暖光护蝶；190–201 花海盛开并融为纸面。
 */
export function makeS05(): Scene {
  const root = new THREE.Group();

  const sky = makeSky({
    top: 0x2a1a3a,
    bot: 0xf28b4a,
    horizon: 0xffd08a,
    cloud: 0.85,
    cloudColor: 0xffb47a,
  });
  root.add(sky);

  // 夕阳
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.9 });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(26, 48), sunMat);
  sun.position.set(-30, 26, -180);
  root.add(sun);

  // 云海（3 层）——暗部必须给暖色，否则背光面会发蓝，与晚霞冲突
  const seaA = makeClouds(18, 150, 0xffc9a0, 8, 0xb8705a);
  const seaB = makeClouds(14, 110, 0xffd8b8, 2, 0xc07f5f);
  const seaC = makeClouds(10, 70, 0xffe6cc, -6, 0xca8f6a);
  root.add(seaA, seaB, seaC);

  // 晶体山
  const crystalMat = watercolorMat({
    base: 0xffb98a, shadow: 0x5a2a3a, light: 0xfff2d0, rim: 1.15, grain: 0.2,
    steps: 4, transparent: true, opacity: 0.86, glow: 0.18, fogNear: 90, fogFar: 300,
  });
  const crystals: THREE.Mesh[] = [];
  const crystalData: { base: THREE.Vector3; scale: number; rot: number }[] = [];
  for (let i = 0; i < 22; i++) {
    const a = rnd(i * 1.7) * Math.PI * 2;
    const r = 58 + rnd(i * 3.1) * 72;      // 外移，避免怼在镜头上
    const h = 9 + rnd(i * 5.3) * 20;       // 降高度
    const g = new THREE.ConeGeometry(2.6 + rnd(i * 7.7) * 4, h, 5 + Math.floor(rnd(i * 9.1) * 3));
    const m = new THREE.Mesh(g, crystalMat);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    m.position.set(x, h / 2, z);
    m.rotation.y = rnd(i * 11.3) * Math.PI;
    root.add(m);
    crystals.push(m);
    crystalData.push({ base: new THREE.Vector3(x, h / 2, z), scale: 1, rot: m.rotation.y });
  }

  // 花海
  const flowers = makeFlowerField(4200, 120, 0xffb36b);
  flowers.position.y = -2;
  root.add(flowers);

  // 光罩（护蝶）
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0xfff0c8) }, uOpacity: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vP=mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec3 vN; varying vec3 vP;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(-vP))), 2.4);
        gl_FragColor = vec4(uColor, (0.12 + f * 0.9) * uOpacity);
      }
    `,
  });
  const shield = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 18), shieldMat);
  shield.position.set(0, 8, -6);
  shield.visible = false;
  root.add(shield);

  // 主角蝶
  const hero = makeButterfly(1.9, 0xffe8c8);
  hero.group.position.set(0, 8, -6);
  hero.group.visible = false;
  root.add(hero.group);

  // 花种粒子（晶体→花种）
  const seedCount = 700;
  const seedGeo = new THREE.BufferGeometry();
  const seedPos = new Float32Array(seedCount * 3);
  const seedSeed = new Float32Array(seedCount);
  for (let i = 0; i < seedCount; i++) {
    const a = rnd(i * 1.9) * Math.PI * 2;
    const r = rnd(i * 3.7) * 90;
    seedPos[i * 3] = Math.cos(a) * r;
    seedPos[i * 3 + 1] = 12 + rnd(i * 5.1) * 40;
    seedPos[i * 3 + 2] = Math.sin(a) * r;
    seedSeed[i] = rnd(i * 7.3);
  }
  seedGeo.setAttribute("position", new THREE.BufferAttribute(seedPos, 3));
  seedGeo.setAttribute("aSeed", new THREE.BufferAttribute(seedSeed, 1));
  const seedMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0xffe08a) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      attribute float aSeed; uniform float uTime; varying float vA;
      void main(){
        vec3 p = position;
        float fall = fract(uTime * 0.06 + aSeed);
        p.y = mix(52.0, -2.0, fall);
        p.x += sin(uTime * 0.8 + aSeed * 12.0) * 2.6 * fall;
        p.z += cos(uTime * 0.7 + aSeed * 9.0) * 2.6 * fall;
        vA = smoothstep(0.0,0.12,fall) * (1.0-smoothstep(0.86,1.0,fall));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (3.0 + aSeed * 5.0) * (140.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; varying float vA;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float r = 1.0 - smoothstep(0.24, 0.5, length(d));
        gl_FragColor = vec4(uColor, r * vA * uOpacity);
      }
    `,
  });
  const seeds = new THREE.Points(seedGeo, seedMat);
  seeds.frustumCulled = false;
  root.add(seeds);

  const KEYS = [
    { t: 155.0, c: cam(0, 10, 58, 0, 8, 0, 35) },
    { t: 160.0, c: cam(0, 16, 46, 0, 10, -10, 35) },
    { t: 166.0, c: cam(6, 12, 30, 0, 12, -14, 38) },
    { t: 172.0, c: cam(0, 11, 22, 0, 10, -8, 42) },
    { t: 180.0, c: cam(0, 9, 16, 0, 8, -6, 50) },
    { t: 190.0, c: cam(0, 12, 34, 0, 5, -4, 45) },
    { t: 201.0, c: cam(0, 34, 6, 0, 0, -4, 50) },
  ];

  function cameraAt(t: number): CamState {
    let base: CamState;
    if (t <= KEYS[0].t) base = KEYS[0].c;
    else if (t >= KEYS[KEYS.length - 1].t) base = KEYS[KEYS.length - 1].c;
    else {
      base = KEYS[KEYS.length - 1].c;
      for (let i = 0; i < KEYS.length - 1; i++) {
        if (t >= KEYS[i].t && t <= KEYS[i + 1].t) {
          const u = easeInOut((t - KEYS[i].t) / (KEYS[i + 1].t - KEYS[i].t));
          base = lerpCam(KEYS[i].c, KEYS[i + 1].c, u);
          break;
        }
      }
    }
    // 167 起的镜头震颤（全片唯一）
    if (t > 166.5 && t < 180) {
      const amp = smoothstep(166.5, 168, t) * (1 - smoothstep(176, 180, t)) * 0.55;
      const s1 = Math.sin(t * 93.1) * amp;
      const s2 = Math.sin(t * 61.7 + 1.3) * amp;
      base = {
        ...base,
        pos: base.pos.clone().add(new THREE.Vector3(s1 * 0.5, s2 * 0.42, s1 * 0.28)),
        roll: base.roll + s1 * 0.02,
      };
    }
    return base;
  }

  let lastT = 0;

  return {
    id: "s05",
    root,

    update(t: number, _w: SceneWindow, a: Frame) {
      const dt = Math.max(0.001, t - lastT);
      lastT = t;
      tickSky(sky, t);

      // 云海缓慢翻涌
      seaA.rotation.y = t * 0.012;
      seaB.rotation.y = -t * 0.018;
      seaC.rotation.y = t * 0.026;
      seaA.position.y = Math.sin(t * 0.3) * 1.6;
      seaB.position.y = Math.sin(t * 0.4 + 1.2) * 1.2;

      // 晶体解体（167 起）
      const collapse = smoothstep(166.8, 173, t);
      const regrow = smoothstep(180, 190, t);
      for (let i = 0; i < crystals.length; i++) {
        const c = crystals[i];
        const d = crystalData[i];
        if (collapse > 0) {
          const ang = i * 0.7;
          const push = collapse * (18 + (i % 5) * 9) * (1 - regrow * 0.92);
          c.position.set(
            d.base.x + Math.cos(ang) * push,
            d.base.y + Math.sin(t * 1.1 + i) * collapse * 5 - collapse * 3,
            d.base.z + Math.sin(ang) * push
          );
          c.rotation.y = d.rot + collapse * (1.4 + (i % 3) * 0.6);
          c.rotation.x = collapse * 0.9;
          c.scale.setScalar(1 - collapse * 0.35 + regrow * 0.3);
        }
      }

      // 光罩与蝶（172 起）
      const shieldOn = smoothstep(171, 175, t);
      shield.visible = shieldOn > 0.01;
      shieldMat.uniforms.uOpacity.value = shieldOn * 0.9;
      shield.scale.setScalar(1 + Math.sin(t * 1.4) * 0.02);

      const heroOn = smoothstep(174, 179, t);
      hero.group.visible = heroOn > 0.01;
      hero.group.position.y = lerp(7, 12, smoothstep(179, 189, t)) + Math.sin(t * 1.2) * 0.6;
      hero.group.position.z = lerp(-6, -2, smoothstep(179, 189, t));
      hero.flap(t, 6.6, 0.95);

      // 花种（179 起）
      const seedOn = smoothstep(178, 182, t) * (1 - smoothstep(196, 199, t));
      seedMat.uniforms.uOpacity.value = seedOn * 0.95;
      seedMat.uniforms.uTime.value = t;
      seeds.visible = seedOn > 0.01;

      // 花海随 energy 呼吸
      flowers.rotation.y = Math.sin(t * 0.06) * 0.01;
      flowers.position.y = -2 + a.bands.lowmid * 0.35;
      void dt;
    },

    camera(t: number) {
      return cameraAt(t);
    },

    grade(t: number): GradeState {
      const heat = smoothstep(160, 172, t);
      const settle = smoothstep(190, 201, t);
      return {
        ...DG,
        exposure: lerp(1.04, 1.18, heat) * lerp(1, 0.92, settle),
        saturation: lerp(0.9, 1.1, heat) * lerp(1, 0.55, settle),
        vignette: 0.4 + heat * 0.1,
        grain: 0.07,
        halation: 0.24 + heat * 0.4,
        split: 0.3,
        fade: settle * 0.35,
        fadeColor: 0xfaf5e8,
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
