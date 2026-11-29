import * as THREE from "three";
import { watercolorMat, rnd, clamp, lerp, bakeInstances } from "../gl/kit";
import type { Frame } from "../core/features";
import type { SceneId, SceneWindow } from "../core/timeline";

export interface CamState {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  roll: number;
}

export interface GradeState {
  exposure: number;
  saturation: number;
  vignette: number;
  grain: number;
  halation: number;
  split: number;
  fade: number;
  fadeColor: number;
}

export const DEFAULT_GRADE: GradeState = {
  exposure: 1,
  saturation: 1,
  vignette: 0.42,
  grain: 0.07,
  halation: 0.18,
  split: 0.55,
  fade: 0,
  fadeColor: 0x0b1020,
};

export interface Scene {
  readonly id: SceneId;
  readonly root: THREE.Group;
  update(t: number, w: SceneWindow, a: Frame): void;
  camera(t: number, w: SceneWindow, a: Frame): CamState;
  grade(t: number, w: SceneWindow, a: Frame): GradeState;
  /** 预编译/预热（切场景前调用） */
  prewarm(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void;
  dispose(): void;
}

// ---------------------------------------------------------------- 天空

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uBot;
uniform vec3 uHorizon;
uniform float uCloud;
uniform float uTime;
uniform vec3 uCloudColor;
varying vec3 vDir;

float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  float h = vDir.y * 0.5 + 0.5;
  vec3 c = mix(uHorizon, uBot, smoothstep(0.48, 0.62, h));
  c = mix(c, uTop, smoothstep(0.55, 0.95, h));

  // 水彩云：投影到天顶方向
  vec2 uv = vDir.xz / max(abs(vDir.y) + 0.18, 0.18);
  float n = fbm(uv * 1.6 + vec2(uTime * 0.012, uTime * 0.006));
  n = smoothstep(0.42, 0.78, n);
  float band = smoothstep(0.02, 0.30, h) * (1.0 - smoothstep(0.72, 0.98, h));
  c = mix(c, uCloudColor, n * band * uCloud);

  // 湿画纸的水痕边缘
  float edge = smoothstep(0.40, 0.46, n) - smoothstep(0.46, 0.52, n);
  c += edge * band * 0.10 * uCloud;

  gl_FragColor = vec4(c, 1.0);
}
`;

export interface SkyOpts {
  top: number;
  bot: number;
  horizon?: number;
  cloud?: number;
  cloudColor?: number;
}

export function makeSky(o: SkyOpts): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(o.top) },
      uBot: { value: new THREE.Color(o.bot) },
      uHorizon: { value: new THREE.Color(o.horizon ?? o.bot) },
      uCloud: { value: o.cloud ?? 0.65 },
      uCloudColor: { value: new THREE.Color(o.cloudColor ?? 0xffffff) },
      uTime: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function tickSky(sky: THREE.Mesh, t: number) {
  const u = (sky.material as THREE.ShaderMaterial).uniforms;
  if (u.uTime) u.uTime.value = t;
}

// ---------------------------------------------------------------- 地面

/** 起伏地形：径向弯曲的平面，带轻微波纹 */
export function makeTerrain(size = 260, seg = 90, amp = 1.6, color = 0x4ade80): THREE.Mesh {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const d = Math.sqrt(x * x + z * z);
    const h =
      Math.sin(x * 0.035) * Math.cos(z * 0.03) * amp +
      Math.sin(d * 0.05) * amp * 0.6 +
      (rnd(i * 0.37) - 0.5) * 0.25;
    // 边缘下沉，形成浮岛感
    const rim = 1 - Math.min(1, Math.max(0, (d - size * 0.28) / (size * 0.22)));
    pos.setY(i, h * rim - (1 - rim) * 22);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();

  const m = watercolorMat({
    base: color,
    shadow: 0x1e3a5f,
    light: 0xfff4c2,
    rim: 0.55,
    grain: 0.7,
    steps: 5,
    fogNear: 90,
    fogFar: 300,
  });
  return new THREE.Mesh(g, m);
}

// ---------------------------------------------------------------- 草与花

export function makeGrassField(count: number, radius: number, height = 1.1): THREE.Mesh {
  // 用十字交叉的两片，从任何角度都不会看成一条线
  const blade = new THREE.PlaneGeometry(0.07, height, 1, 3);
  const posA = blade.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posA.count; i++) {
    const y = posA.getY(i);
    const t = (y + height / 2) / height;
    posA.setX(i, posA.getX(i) * (1 - t * 0.92));
    posA.setZ(i, Math.sin(t * 3.2) * 0.16);
  }
  posA.needsUpdate = true;

  const cross = blade.clone();
  cross.rotateY(Math.PI / 2);

  const ga = blade.toNonIndexed();
  const gb = cross.toNonIndexed();
  const pa = ga.attributes.position.array as Float32Array;
  const pb = gb.attributes.position.array as Float32Array;
  const ua = ga.attributes.uv.array as Float32Array;
  const ub = gb.attributes.uv.array as Float32Array;
  const merged = new THREE.BufferGeometry();
  const P = new Float32Array(pa.length + pb.length);
  P.set(pa, 0);
  P.set(pb, pa.length);
  const U = new Float32Array(ua.length + ub.length);
  U.set(ua, 0);
  U.set(ub, ua.length);
  merged.setAttribute("position", new THREE.BufferAttribute(P, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(U, 2));
  merged.computeVertexNormals();

  const m = watercolorMat({
    base: 0x6fae63,
    shadow: 0x2f5a3a,
    light: 0xdcf0a8,
    rim: 0.45,
    grain: 0.8,
    steps: 4,
    side: THREE.DoubleSide,
    fogNear: 55,
    fogFar: 190,
  });

  // 先算好每株的位置，再一次性烘焙（不用 InstancedMesh）
  const mat4s: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = rnd(i * 1.7) * Math.PI * 2;
    const r = Math.sqrt(rnd(i * 3.1)) * radius;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.55 + rnd(i * 5.3) * 1.15;
    const th =
      Math.sin(x * 0.035) * Math.cos(z * 0.03) * 0.9 +
      Math.sin(Math.sqrt(x * x + z * z) * 0.05) * 0.54;
    dummy.position.set(x, th + h * height * 0.45, z);
    dummy.rotation.set(0, rnd(i * 7.1) * Math.PI, (rnd(i * 2.3) - 0.5) * 0.4);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    mat4s.push(dummy.matrix.clone());
  }

  const geo = bakeInstances(merged, mat4s);
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  return mesh;
}

export function makeFlowerField(count: number, radius: number, color = 0xfacc15): THREE.Mesh {
  const g = (() => {
    const shapes: number[] = [];
    const idx: number[] = [];
    const petals = 5;
    for (let p = 0; p < petals; p++) {
      const a0 = (p / petals) * Math.PI * 2;
      const a1 = ((p + 0.62) / petals) * Math.PI * 2;
      const base = shapes.length / 3;
      shapes.push(0, 0, 0);
      shapes.push(Math.cos(a0) * 0.13, Math.sin(a0) * 0.13, 0);
      shapes.push(Math.cos(a1) * 0.13, Math.sin(a1) * 0.13, 0);
      idx.push(base, base + 1, base + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(shapes, 3));
    geo.setIndex(idx);
    const uvs: number[] = [];
    for (let i = 0; i < shapes.length / 3; i++) uvs.push(0.5, 0.5);
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  })();

  const m = watercolorMat({
    base: color,
    shadow: 0xc27d2a,
    light: 0xfff9c4,
    rim: 0.7,
    grain: 0.4,
    steps: 4,
    side: THREE.DoubleSide,
    fogNear: 60,
    fogFar: 190,
  });

  const mat4s: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = rnd(i * 2.9) * Math.PI * 2;
    const r = Math.sqrt(rnd(i * 4.7)) * radius;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const th =
      Math.sin(x * 0.035) * Math.cos(z * 0.03) * 0.9 +
      Math.sin(Math.sqrt(x * x + z * z) * 0.05) * 0.54;
    dummy.position.set(x, th + 0.55 + rnd(i * 6.1) * 0.9, z);
    dummy.rotation.set(-Math.PI / 2 + (rnd(i * 8.3) - 0.5) * 0.6, 0, rnd(i * 9.7) * Math.PI);
    const s = 0.6 + rnd(i * 11.3) * 0.9;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    mat4s.push(dummy.matrix.clone());
  }

  const geo = bakeInstances(g, mat4s);
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- 云

export function makeClouds(count: number, radius: number, color = 0xfffdf5, y = 24, shadowColor = 0x9fb8d6): THREE.Group {
  const group = new THREE.Group();
  const mat = watercolorMat({
    base: color,
    shadow: shadowColor,
    light: 0xffffff,
    rim: 1.0,
    grain: 0.6,
    steps: 4,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    fogNear: 120,
    fogFar: 340,
    softEdge: 0.45,
  });

  for (let i = 0; i < count; i++) {
    const a = rnd(i * 3.7) * Math.PI * 2;
    const r = radius * (0.45 + rnd(i * 5.9) * 0.75);
    const w = 12 + rnd(i * 7.3) * 26;
    const h = w * (0.34 + rnd(i * 9.1) * 0.22);
    const g = new THREE.PlaneGeometry(w, h, 6, 4);
    // 让云边缘起伏
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      const px = pos.getX(k) / w;
      const py = pos.getY(k) / h;
      const edge = Math.abs(px) * 0.7 + Math.abs(py) * 0.9;
      pos.setZ(k, (rnd(k + i * 13) - 0.5) * 1.6 - edge * 1.2);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.position.set(Math.cos(a) * r, y + (rnd(i * 11.7) - 0.5) * 10, Math.sin(a) * r);
    m.lookAt(0, y, 0);
    group.add(m);
  }
  return group;
}

// ---------------------------------------------------------------- 雨

export function makeRain(count: number, radius: number, height = 90): THREE.LineSegments {
  const positions = new Float32Array(count * 6);
  const seeds = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const a = rnd(i * 1.3) * Math.PI * 2;
    const r = Math.sqrt(rnd(i * 2.7)) * radius;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = rnd(i * 3.9) * height;
    const len = 1.6 + rnd(i * 4.3) * 2.4;
    positions[i * 6 + 0] = x;
    positions[i * 6 + 1] = y;
    positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x + 0.22;
    positions[i * 6 + 4] = y - len;
    positions[i * 6 + 5] = z;

    seeds[i * 2 + 0] = rnd(i * 5.1);
    seeds[i * 2 + 1] = rnd(i * 6.7);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 2));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uHeight: { value: height },
      uColor: { value: new THREE.Color(0x7fd8ff) },
      uOpacity: { value: 0.55 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aSeed;
      uniform float uTime;
      uniform float uHeight;
      varying float vA;
      void main() {
        vec3 p = position;
        float speed = 55.0 + aSeed.x * 45.0;
        p.y = mod(p.y - uTime * speed, uHeight);
        p.x += sin(uTime * 0.7 + aSeed.y * 6.28) * 0.4;
        vA = 0.35 + aSeed.y * 0.65;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vA;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity * vA);
      }
    `,
  });

  const mesh = new THREE.LineSegments(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- 光柱

export function makeGodRay(color = 0xf5c86a, height = 120, radius = 16): THREE.Mesh {
  const g = new THREE.CylinderGeometry(radius * 0.35, radius, height, 24, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      void main() {
        vUv = uv;
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vN;
      void main() {
        // 竖向渐隐 + 边缘柔化
        float a = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
        float edge = pow(abs(vN.z), 1.6);
        gl_FragColor = vec4(uColor, uOpacity * a * (0.35 + 0.65 * (1.0 - edge)));
      }
    `,
  });
  return new THREE.Mesh(g, mat);
}

// ---------------------------------------------------------------- 相机工具

export function cam(
  px: number, py: number, pz: number,
  tx: number, ty: number, tz: number,
  fov = 35, roll = 0
): CamState {
  return {
    pos: new THREE.Vector3(px, py, pz),
    target: new THREE.Vector3(tx, ty, tz),
    fov,
    roll,
  };
}

export function lerpCam(a: CamState, b: CamState, t: number): CamState {
  return {
    pos: a.pos.clone().lerp(b.pos, t),
    target: a.target.clone().lerp(b.target, t),
    fov: lerp(a.fov, b.fov, t),
    roll: lerp(a.roll, b.roll, t),
  };
}

export function easeInOut(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
