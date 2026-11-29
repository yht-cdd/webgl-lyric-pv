import * as THREE from "three";
import { makeSky, tickSky, makeRain, makeGodRay, cam, lerpCam, easeInOut } from "./base";
import type { Scene, CamState, GradeState } from "./base";
import { DEFAULT_GRADE as DG } from "./base";
import { watercolorMat, makeButterfly, rnd, clamp, lerp, smoothstep } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneWindow } from "../core/timeline";

/**
 * S03 天穹雨幕都市（57.31 – 87s）
 * 深蓝 + 冰青 + 破晓金。全片第一次「全画面运动」。
 */
export function makeS03(): Scene {
  const root = new THREE.Group();

  const sky = makeSky({
    top: 0x081426,
    bot: 0x1d3a5c,
    horizon: 0x2f5a78,
    cloud: 0.9,
    cloudColor: 0x24384f,
  });
  root.add(sky);

  // 天台地面（半光泽，不用真反射保性能）
  const groundMat = watercolorMat({
    base: 0x1e2e42, shadow: 0x0a121c, light: 0x8fc0e0, rim: 0.5, grain: 0.35, steps: 5,
    fogNear: 40, fogFar: 160,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.6;
  root.add(ground);

  // 湿面反光：碎、小、随机，避免被读成斑马线
  const sheenMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0x6fc8ff) }, uOpacity: { value: 0.1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5;
        float a = (1.0 - smoothstep(0.18, 0.5, abs(d.x))) * (1.0 - smoothstep(0.1, 0.5, abs(d.y)));
        gl_FragColor = vec4(uColor, a * uOpacity);
      }`,
  });
  for (let i = 0; i < 26; i++) {
    const w = 0.7 + rnd(i * 1.7) * 2.6;
    const l = 2.2 + rnd(i * 2.9) * 5.5;
    const g = new THREE.PlaneGeometry(w, l);
    const m = new THREE.Mesh(g, sheenMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rnd(i * 6.1) * Math.PI;
    m.position.set((rnd(i * 3.1) - 0.5) * 46, -1.54, (rnd(i * 5.3) - 0.5) * 46);
    root.add(m);
  }

  // 城市剪影
  const cityMat = watercolorMat({ base: 0x1b2c40, shadow: 0x07101a, light: 0x40607e, rim: 0.3, grain: 0.5, steps: 4, fogNear: 80, fogFar: 240 });
  const city = new THREE.Group();
  for (let i = 0; i < 46; i++) {
    const w = 2.5 + rnd(i * 2.1) * 6;
    const h = 6 + rnd(i * 3.7) * 26;
    const g = new THREE.BoxGeometry(w, h, w * 0.8);
    const m = new THREE.Mesh(g, cityMat);
    const a = rnd(i * 4.3) * Math.PI * 2;
    const r = 78 + rnd(i * 6.1) * 55;
    m.position.set(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r);
    city.add(m);
  }
  root.add(city);

  // 雨
  const rain = makeRain(4200, 120, 95);
  root.add(rain);
  const rain2 = makeRain(1600, 60, 70);
  root.add(rain2);

  // 天依蓝蝶群
  const swarm = [];
  for (let i = 0; i < 20; i++) {
    const b = makeButterfly(0.38 + rnd(i * 2.3) * 0.3, 0x4fc0ff);
    b.group.position.set((rnd(i * 3.1) - 0.5) * 24, 1 + rnd(i * 4.7) * 10, (rnd(i * 5.3) - 0.5) * 24);
    root.add(b.group);
    swarm.push({ b, ph: rnd(i * 7.1) * 10, ax: rnd(i * 8.3) * 6 + 2, az: rnd(i * 9.7) * 6 + 2 });
  }

  // 主角琉璃蝶
  const hero = makeButterfly(1.15, 0x7fd8ff);
  hero.group.position.set(0, 4, 4);
  root.add(hero.group);

  // 云隙光柱（M23）
  const rays = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const ray = makeGodRay(0xf5c86a, 160, 11 + i * 3.5);
    ray.position.set((i - 1.5) * 5.5, 60, -30 - i * 6);
    ray.rotation.z = (rnd(i * 2.3) - 0.5) * 0.16;
    rays.add(ray);
  }
  rays.visible = false;
  root.add(rays);

  const KEYS = [
    { t: 57.31, c: cam(0, 3.2, 26, 0, 2.6, 0, 35) },
    { t: 60.0, c: cam(0, 9.5, 30, 0, 2.2, -2, 30) },
    { t: 63.5, c: cam(0, 1.6, 17, 0, 2.4, -4, 34) },
    { t: 67.0, c: cam(-7, 2.2, 12, 0, 2.8, -6, 36) },
    { t: 70.5, c: cam(0, 0.35, 10, 0, 0.9, -8, 30) },
    { t: 74.0, c: cam(0, -1.5, 7, 0, 1.5, -9, 32) },
    { t: 78.5, c: cam(0, 4.5, 12, 0, 8, -12, 34) },
    { t: 82.5, c: cam(0, 12, 16, 0, 22, -18, 32) },
    { t: 87.0, c: cam(0, 18, 24, 0, 30, -24, 28) },
  ];

  function cameraAt(t: number): CamState {
    if (t <= KEYS[0].t) return KEYS[0].c;
    for (let i = 0; i < KEYS.length - 1; i++) {
      const a = KEYS[i];
      const b = KEYS[i + 1];
      if (t >= a.t && t <= b.t) {
        const u = easeInOut((t - a.t) / (b.t - a.t));
        const c = lerpCam(a.c, b.c, u);
        // 手持微抖
        const s = Math.sin(t * 37.1) * 0.05;
        c.pos.add(new THREE.Vector3(s, s * 0.7, 0));
        return c;
      }
    }
    return KEYS[KEYS.length - 1].c;
  }

  let lastT = 0;

  return {
    id: "s03",
    root,

    update(t: number, _w: SceneWindow, a: Frame) {
      const dt = Math.max(0.001, t - lastT);
      lastT = t;
      tickSky(sky, t);

      (rain.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      (rain2.material as THREE.ShaderMaterial).uniforms.uTime.value = t * 1.4;
      (rain.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.25 + a.bands.bass * 0.5;
      (rain2.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.18 + a.bands.mid * 0.4;

      // 蝶群
      for (const it of swarm) {
        const ang = t * 0.7 + it.ph;
        it.b.group.position.x += Math.sin(ang * 1.7) * 0.02 * (1 + a.bands.mid);
        it.b.group.position.y = 2.5 + Math.sin(ang * 1.3) * it.ax * 0.5 + it.az;
        it.b.group.position.z += Math.cos(ang * 1.1) * 0.02;
        it.b.group.rotation.y = ang;
        it.b.flap(t + it.ph, 8.5, 1.0);
        // 边界回绕
        if (Math.abs(it.b.group.position.x) > 18) it.b.group.position.x *= -0.9;
        if (Math.abs(it.b.group.position.z) > 18) it.b.group.position.z *= -0.9;
      }

      // 主角蝶：破水而出（74s）
      const rise = smoothstep(73.5, 79, t);
      hero.group.position.y = lerp(-2, 14, rise);
      hero.group.position.z = lerp(4, -6, rise);
      hero.group.rotation.y = Math.sin(t * 0.9) * 0.5;
      hero.flap(t, 7.8, 1.05);
      hero.group.visible = t > 73.0;

      // 云隙光（M23 起）
      const rayOn = smoothstep(78.5, 81.5, t);
      rays.visible = rayOn > 0.01;
      rays.children.forEach((r, i) => {
        const m = (r as THREE.Mesh).material as THREE.ShaderMaterial;
        m.uniforms.uOpacity.value = rayOn * (0.42 - i * 0.06);
      });
      void dt;
    },

    camera(t: number) {
      return cameraAt(t);
    },

    grade(t: number): GradeState {
      const warm = smoothstep(79, 86, t);
      return {
        ...DG,
        exposure: lerp(1.1, 1.24, warm),
        saturation: lerp(0.95, 1.08, warm),
        vignette: 0.4 - warm * 0.1,
        grain: 0.08,
        halation: 0.18 + warm * 0.22,
        split: lerp(0.85, 0.4, warm),
        fade: 0,
        fadeColor: 0x07101c,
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
