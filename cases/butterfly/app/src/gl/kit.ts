import * as THREE from "three";

/**
 * 水彩 NPR 材质 + 纸纹 + 后处理。
 *
 * 四条硬规则（来自设计方案 4.10）：
 *  1. 边缘渗色：屏幕空间法线导数 fwidth 检测轮廓
 *  2. 双色向光：暗部冷青靛蓝，亮部暖奶油黄
 *  3. 5 阶色阶（3 阶太漫画）
 *  4. 三层纸纹（8 / 32 / 96 频率）
 *
 * 禁忌：PBR 金属度、强 Bloom、色散、纯黑纯白。
 */

// ---------------------------------------------------------------- 噪声

const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm2(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}
`;

// ---------------------------------------------------------------- 水彩材质

const WC_VERT = /* glsl */ `
varying vec3 vN;
varying vec2 vUv;
varying vec3 vWP;
varying float vDepth;
void main() {
  vUv = uv;
  vN = normalize(normalMatrix * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWP = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const WC_FRAG = /* glsl */ `
${NOISE_GLSL}
uniform vec3 uBase;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform vec3 uLightDir;
uniform float uRim;
uniform float uGrain;
uniform float uSteps;
uniform float uOpacity;
uniform float uProgress;
uniform float uGlow;
uniform float uAlpha;
uniform float uFogNear;
uniform float uFogFar;
uniform float uSeed;
uniform float uTime;
uniform float uSoftEdge;

varying vec3 vN;
varying vec2 vUv;
varying vec3 vWP;
varying float vDepth;

void main() {
  vec3 N = normalize(vN);
  // vN 是 view space，光照方向必须也转到 view space，否则点积没有意义
  vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
  float ndl = dot(N, L) * 0.5 + 0.5;

  // 1. 边缘渗色（用世界坐标，避免大物体上纹理被拉伸）
  vec2 wUv = vWP.xz * 0.16 + vec2(vWP.y * 0.11);
  float edge = 1.0 - smoothstep(0.0, 1.6, length(fwidth(N)));
  float bleed = edge * mix(0.35, 1.0, fbm2(wUv * 6.0 + uSeed));

  // 2. 双色向光 + 3. 色阶
  float q = floor(ndl * uSteps + 0.5) / uSteps;
  vec3 col = mix(uShadow, uLight, smoothstep(0.04, 0.96, q));
  col = mix(col, uBase, 0.5);

  // 边缘积色（水彩颜料在纸边堆积）
  col = mix(col, uShadow * 1.12, bleed * uRim);

  // 4. 三层纸纹（世界坐标保证大物体不被拉伸 + 物体 uv 补小细节）
  vec2 dUv = vUv * 3.0;
  float paper = fbm2(wUv * 8.0) * 0.45 + fbm2(wUv * 32.0) * 0.25 + fbm2(dUv * 22.0) * 0.30;
  col *= 1.0 - uGrain * (1.0 - paper) * 0.42;

  // 柔和边缘高光（不是镜面反射）
  float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 14.0);
  col += uLight * spec * 0.09;

  // 自发光
  col += uBase * uGlow;

  // 纵深雾（伪造无限延伸）
  float fog = smoothstep(uFogNear, uFogFar, vDepth);
  col = mix(col, uShadow * 0.85, fog * 0.55);

  // 笔触生长：progress 控制从下往上的显影
  float d = vUv.x * 0.55 + (1.0 - vUv.y) * 0.45;
  float grow = uProgress >= 0.999 ? 1.0 : smoothstep(0.0, 0.18, uProgress - d);

  float a = uOpacity * uAlpha * grow;

  // 软边（云片 / 花瓣这类需要羽化的几何）
  if (uSoftEdge > 0.001) {
    vec2 sd = vUv - 0.5;
    float r = length(sd) * 2.0;
    a *= smoothstep(1.0, 1.0 - uSoftEdge, r);
  }

  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}
`;

export interface WatercolorOpts {
  base?: number;
  shadow?: number;
  light?: number;
  rim?: number;
  grain?: number;
  steps?: number;
  opacity?: number;
  glow?: number;
  side?: THREE.Side;
  transparent?: boolean;
  fogNear?: number;
  fogFar?: number;
  lightDir?: THREE.Vector3;
  softEdge?: number;
}

const DEFAULT_LIGHT_DIR = new THREE.Vector3(0.4, 0.85, 0.35).normalize();

export function watercolorMat(o: WatercolorOpts = {}): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader: WC_VERT,
    fragmentShader: WC_FRAG,
    transparent: o.transparent ?? false,
    side: o.side ?? THREE.FrontSide,
    depthWrite: !(o.transparent ?? false),
    uniforms: {
      uBase: { value: new THREE.Color(o.base ?? 0xf4ede0) },
      uShadow: { value: new THREE.Color(o.shadow ?? 0x1e3a5f) },
      uLight: { value: new THREE.Color(o.light ?? 0xfef08a) },
      uLightDir: { value: (o.lightDir ?? DEFAULT_LIGHT_DIR).clone() },
      uRim: { value: o.rim ?? 0.85 },
      uGrain: { value: o.grain ?? 0.55 },
      uSteps: { value: o.steps ?? 5 },
      uOpacity: { value: o.opacity ?? 1 },
      uProgress: { value: 1 },
      uGlow: { value: o.glow ?? 0 },
      uAlpha: { value: 1 },
      uFogNear: { value: o.fogNear ?? 80 },
      uFogFar: { value: o.fogFar ?? 260 },
      uSeed: { value: Math.random() * 20 },
      uTime: { value: 0 },
      uSoftEdge: { value: o.softEdge ?? 0 },
    },
  });
  return m;
}

/** 批量更新所有水彩材质的共享时间 */
export function tickMaterial(m: THREE.Material, t: number) {
  const u = (m as THREE.ShaderMaterial).uniforms;
  if (u && u.uTime) u.uTime.value = t;
}

// ---------------------------------------------------------------- 纸纹贴图

let _paper: THREE.Texture | null = null;

export function paperTexture(): THREE.Texture {
  if (_paper) return _paper;
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // 纤维：横向拉长的噪声
      const n =
        Math.random() * 0.45 +
        Math.sin((x * 0.9 + Math.sin(y * 0.13) * 4) * 0.8) * 0.06 +
        Math.sin(y * 0.35) * 0.04;
      const v = Math.floor(200 + n * 55);
      const i = (y * S + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v - 4;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // 撒一些纤维点
  ctx.globalAlpha = 0.12;
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const w = 1 + Math.random() * 6;
    ctx.strokeStyle = Math.random() > 0.5 ? "#fff" : "#b9b3a6";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + (Math.random() - 0.5) * 1.2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _paper = tex;
  return tex;
}

// ---------------------------------------------------------------- 后处理

const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const POST_FRAG = /* glsl */ `
${NOISE_GLSL}
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uExposure;
uniform float uVignette;
uniform float uGrain;
uniform float uHalation;
uniform float uSaturation;
uniform float uSplit;
uniform float uFade;
uniform vec3 uFadeColor;
varying vec2 vUv;

void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;

  // halation：只对亮部做 4-tap 扩散，保留高频笔触
  vec2 px = 1.0 / uRes;
  vec3 halo =
      texture2D(tDiffuse, vUv + vec2( 2.5,  1.5) * px).rgb +
      texture2D(tDiffuse, vUv + vec2(-1.5,  2.5) * px).rgb +
      texture2D(tDiffuse, vUv + vec2( 1.5, -2.5) * px).rgb +
      texture2D(tDiffuse, vUv + vec2(-2.5, -1.5) * px).rgb;
  halo *= 0.25;
  float hl = max(0.0, dot(halo, vec3(0.299, 0.587, 0.114)) - 0.82);
  c += halo * hl * uHalation * 2.2;

  c *= uExposure;

  // 冷暖分离
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 coolTint = vec3(-0.022, 0.004, 0.052);
  vec3 warmTint = vec3(0.042, 0.020, -0.032);
  c += mix(coolTint, warmTint, smoothstep(0.0, 1.0, l)) * uSplit;

  // 饱和度
  c = mix(vec3(l), c, uSaturation);

  // 暗角
  vec2 d = vUv - 0.5;
  float vig = 1.0 - dot(d, d) * uVignette * 2.6;
  c *= clamp(vig, 0.0, 1.0);

  // 纸纹颗粒
  float g = hash21(vUv * uRes * 0.7);
  c *= 1.0 - uGrain * (g - 0.5) * 0.30;

  c = mix(c, pow(uFadeColor, vec3(2.2)), uFade);
  c = max(c, vec3(0.0));

  // linear -> sRGB（ShaderMaterial 不会自动做，漏了这一步整片会发暗）
  vec3 srgb = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  gl_FragColor = vec4(srgb, 1.0);
}
`;

export class Post {
  readonly rt: THREE.WebGLRenderTarget;
  readonly quad: THREE.Mesh;
  readonly scene: THREE.Scene;
  readonly cam: THREE.OrthographicCamera;
  readonly mat: THREE.ShaderMaterial;

  constructor(w: number, h: number) {
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      sampling: THREE.LinearFilter,
    });

    this.mat = new THREE.ShaderMaterial({
      vertexShader: POST_VERT,
      fragmentShader: POST_FRAG,
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        uRes: { value: new THREE.Vector2(w, h) },
        uExposure: { value: 1 },
        uVignette: { value: 0.42 },
        uGrain: { value: 0.07 },
        uHalation: { value: 0.18 },
        uSaturation: { value: 1 },
        uSplit: { value: 0.55 },
        uFade: { value: 1 },
        uFadeColor: { value: new THREE.Color(0x0b1020) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(w: number, h: number) {
    this.rt.setSize(w, h);
    (this.mat.uniforms.uRes.value as THREE.Vector2).set(w, h);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.cam);
  }

  dispose() {
    this.rt.dispose();
    this.mat.dispose();
    this.quad.geometry.dispose();
  }
}

// ---------------------------------------------------------------- 几何工具

/** 一片草叶：细长的四边形，底部收窄 */
export function grassBlade(height = 1, width = 0.06): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(width, height, 1, 3);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y + height / 2) / height; // 0 底 1 顶
    pos.setX(i, pos.getX(i) * (1 - t * 0.85));
    pos.setZ(i, Math.sin(t * 3.0) * width * 0.5);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** 五瓣纸花（扇形拼片） */
export function paperFlower(r = 0.3, petals = 5): THREE.BufferGeometry {
  const shapes: number[] = [];
  const idx: number[] = [];
  for (let p = 0; p < petals; p++) {
    const a0 = (p / petals) * Math.PI * 2;
    const a1 = ((p + 0.62) / petals) * Math.PI * 2;
    const base = shapes.length / 3;
    shapes.push(0, 0, 0);
    shapes.push(Math.cos(a0) * r, Math.sin(a0) * r, 0);
    shapes.push(Math.cos(a1) * r, Math.sin(a1) * r, 0);
    idx.push(base, base + 1, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(shapes, 3));
  g.setIndex(idx);
  const uvs: number[] = [];
  for (let i = 0; i < shapes.length / 3; i++) uvs.push(0.5, 0.5);
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

/** 剪纸蝴蝶：两片翅膀 + 身体。返回 Group，可单独控制翅膀扇动 */
export interface Butterfly {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  flap: (t: number, speed?: number, amp?: number) => void;
}

export function makeButterfly(scale = 1, color = 0xf4ede0): Butterfly {
  const group = new THREE.Group();

  // 蝴蝶翅膀：上翅大、下翅小，外缘有尖角（不能是圆片）
  const shape = new THREE.Shape();
  shape.moveTo(0.02, 0.02);
  shape.bezierCurveTo(0.34, 0.56, 0.92, 0.96, 1.26, 0.62);
  shape.bezierCurveTo(1.46, 0.36, 1.06, 0.02, 0.78, -0.06);
  shape.bezierCurveTo(0.94, -0.32, 0.74, -0.74, 0.42, -0.62);
  shape.bezierCurveTo(0.16, -0.52, 0.05, -0.22, 0.02, 0.02);

  const geo = new THREE.ShapeGeometry(shape, 24);

  const mat = watercolorMat({
    base: color,
    shadow: 0x6f8fb8,
    light: 0xfff4d8,
    rim: 1.0,
    grain: 0.35,
    steps: 4,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    glow: 0.12,
  });

  const wingL = new THREE.Mesh(geo, mat);
  wingL.position.set(0, 0, 0);
  wingL.rotation.y = 0.35;

  const wingR = new THREE.Mesh(geo, mat.clone());
  wingR.scale.x = -1;
  wingR.position.set(0, 0, 0);
  wingR.rotation.y = -0.35;

  const bodyGeo = new THREE.CapsuleGeometry(0.035, 0.42, 4, 8);
  const bodyMat = watercolorMat({ base: 0x2a3f5f, shadow: 0x16243a, light: 0x6d86a8, rim: 0.6, grain: 0.2 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.rotation.z = Math.PI / 2;
  body.position.z = -0.01;

  group.add(wingL, wingR, body);
  group.scale.setScalar(scale);

  return {
    group,
    wingL,
    wingR,
    flap(time: number, speed = 7.5, amp = 0.9) {
      const a = Math.sin(time * speed) * amp;
      wingL.rotation.y = 0.35 + a;
      wingR.rotation.y = -0.35 - a;
    },
  };
}

/** 确定性随机 */
export function rnd(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * 把一份基础几何按一组变换烘焙成单一 BufferGeometry。
 *
 * 为什么不用 InstancedMesh：无头 Chrome（SwiftShader）下实例化只渲染第一个实例，
 * 三角形数却按 count 计。合并几何在所有环境下都一致。
 */
export function bakeInstances(
  base: THREE.BufferGeometry,
  mats: THREE.Matrix4[]
): THREE.BufferGeometry {
  const b = base.index ? base.toNonIndexed() : base;
  const pos = b.attributes.position.array as Float32Array;
  const uv = b.attributes.uv ? (b.attributes.uv.array as Float32Array) : null;
  const vCount = pos.length / 3;
  const n = mats.length;

  const outP = new Float32Array(pos.length * n);
  const outU = new Float32Array((uv ? uv.length : vCount * 2) * n);
  const v = new THREE.Vector3();

  for (let m = 0; m < n; m++) {
    const mat = mats[m];
    const off = m * pos.length;
    for (let i = 0; i < vCount; i++) {
      v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(mat);
      outP[off + i * 3] = v.x;
      outP[off + i * 3 + 1] = v.y;
      outP[off + i * 3 + 2] = v.z;
    }
    if (uv) outU.set(uv, m * uv.length);
    else for (let i = 0; i < vCount; i++) { outU[(m * vCount + i) * 2] = 0.5; outU[(m * vCount + i) * 2 + 1] = 0.5; }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(outP, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(outU, 2));
  g.computeVertexNormals();
  return g;
}

export function clamp(x: number, lo = 0, hi = 1): number {
  return Math.min(hi, Math.max(lo, x));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
