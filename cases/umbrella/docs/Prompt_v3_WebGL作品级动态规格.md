# Prompt v3：WebGL 作品级动态 PV 硬规格

> 适用：Remotion + three.js / @react-three/fiber 的 3D 动态歌词 PV
> 配套参考实现：`reference/threejs-water-stage/`（可运行的 Three.js 场景，水面/粒子/后处理均为实测可用代码）
> 本文档替代 v2 方案里的「模块 02」「模块 03」「模块 04」三节提示词

---

## 0. 上一版为什么做出来像 PPT

逐条对照，这五条是「动态不足、水面假、雨假」的直接原因：

| 失败现象 | 旧提示词的写法 | 根因 |
|---|---|---|
| 画面不动，只切字幕 | 「3D 视觉：漆黑镜面水面，首滴雨激起波纹」 | 只描述了**静态构图**，没有规定相机运动、粒子演化、材质变化 |
| 水面像一张贴图 | 「使用自定义 ShaderMaterial，在底色上渲染涟漪」 | 自写平面着色器**没有真实平面反射**，反射只是画上去的高光 |
| 雨像贴图 | 「InstancedMesh 渲染 3000 条雨丝」 | 单层、同速度、无深度分层、无风场、无落水反馈 |
| 画面平淡 | 未提后处理 | 直出 WebGL，没有 Bloom / 色调映射 / 颗粒，必然塑料感 |
| 只有字幕在动 | 分镜表的「动态排版」列写得很细，「3D 场景」列却是名词 | 提示词的注意力全给了文字，3D 只是背景板 |

**新提示词的核心原则：**
1. 每个镜头必须同时规定 **相机轨迹 + 粒子行为 + 材质/光照变化 + 后处理参数**，四者缺一不可
2. 水面**必须**是真实反射平面（`Water` / `Reflector`），禁止用贴图或纯色平面冒充
3. 雨**必须**三层以上视差，且落水要有涟漪反馈
4. 任意连续 4 小节内，必须有至少 1 次「视觉事件」（新粒子爆发 / 光照突变 / 几何形变 / 镜头冲击）
5. 相机**禁止**在任何超过 2 秒的区间内保持静止

---

## 1. 技术栈硬约束（不可替换）

```
three@>=0.160
@react-three/fiber@8
@react-three/drei
@react-three/postprocessing（或 three/examples/jsm/postprocessing）
```

必须使用以下 WebGL 能力，缺一判不合格：

| 能力 | 必须用的实现 | 禁止替代方案 |
|---|---|---|
| 水面反射 | `three/examples/jsm/objects/Water.js` 或自行实现 `Reflector` 平面反射 | 纯色平面、canvas 贴图、屏幕空间假反射 |
| 纹理 | 程序化生成（Canvas2D / `DataTexture`） | 外部图片、网络资源 |
| 后处理 | `EffectComposer` + `UnrealBloomPass` + 自定义 `ShaderPass` + `OutputPass` | 直出 renderer |
| 粒子 | GPU 顶点着色器驱动（`ShaderMaterial` + `BufferGeometry`） | CPU 每帧 `for` 循环写 position（520 个以内可以，上千必须 GPU） |
| 随机 | `mulberry32(seed)` 确定性 PRNG | `Math.random()`（破坏 Remotion 帧确定性） |
| 色调映射 | `ACESFilmicToneMapping` + `exposure ≈ 0.8` | 默认 NoToneMapping |

---

## 2. 水面：必须真实反射

### 2.1 基础实现（照抄可用）

```ts
import { Water } from "three/examples/jsm/objects/Water.js";
import { makeWaterNormals } from "./textures"; // 见 2.2

const water = new Water(new THREE.PlaneGeometry(1200, 1200), {
  textureWidth: 1024,          // 反射渲染目标分辨率，1080p 下 1024 够用
  textureHeight: 1024,
  waterNormals: makeWaterNormals(512),
  sunDirection: new THREE.Vector3(0.1, 0.35, -1).normalize(),
  sunColor: 0xffa878,
  waterColor: 0x34162a,
  distortionScale: 2.6,        // 法线扰动强度，2.2~3.2 之间
  fog: true,
  alpha: 1,
});
water.material.uniforms["size"].value = 3.2;   // 法线平铺密度
water.rotation.x = -Math.PI / 2;
scene.add(water);

// 每帧推进
water.material.uniforms["time"].value += dt * 0.32;
```

**验收**：把 water 从场景移除后，画面整体亮度应下降 >15%（说明反射真的在贡献像素）。如果几乎没变化，说明你在用假水面。

### 2.2 程序化法线贴图（5 阶周期值噪声）

```ts
export function makeWaterNormals(size = 512) {
  const rnd = mulberry32(99);
  const octaves = [
    { f: 8, a: 1.0 }, { f: 16, a: 0.6 }, { f: 32, a: 0.38 },
    { f: 64, a: 0.2 }, { f: 128, a: 0.11 },
  ];
  const lattices = octaves.map((o) => {
    const arr = new Float32Array(o.f * o.f);
    for (let i = 0; i < arr.length; i++) arr[i] = rnd();
    return arr;
  });
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const height = new Float32Array(size * size);
  // ...（完整代码见 reference/threejs-water-stage/src/scene/textures.ts）
  const strength = 7.0;  // 法线梯度放大，越大水面越"碎"
  // 中心差分求法线 → Uint8Array RGBA → DataTexture，RepeatWrapping + mipmap + anisotropy 8
}
```

关键：`RepeatWrapping` 必须开，`generateMipmaps = true`，`anisotropy = 8`。缺任何一个，远景水面会糊成一片。

### 2.3 进阶：雨滴涟漪注入（作品级必做）

官方 `Water` 只有一层滚动法线，缺少「雨滴砸出水花」的局部扰动。做法：

```glsl
// 在 Water 的 fragment shader 里追加
uniform vec4 uRipples[8];   // xy=世界坐标, z=起始时间, w=强度
uniform float uTime;

float ripple(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 1.6) continue;
    float d = distance(p, r.xy);
    float radius = age * 2.4;                 // 扩散速度
    float wave = sin((d - radius) * 18.0) * exp(-d * 0.6) * exp(-age * 1.8);
    h += wave * r.w;
  }
  return h;
}
```

- 每帧把「最近落水的雨滴」写入 8 个槽位（环形缓冲）
- 涟漪只影响法线的 xz 分量，幅度 0.02~0.06
- DROP 段把强度乘 3，Outro 段设为 0

---

## 3. 雨：三层视差 + 风场 + 落水反馈

旧写法（单层 3000 条同速）必然假。必须拆三层：

| 层 | 数量 | 深度范围 | 线宽 | 速度 | 透明度 | 混合 |
|---|---|---|---|---|---|---|
| 近 | 300 | z 2–6 m | 1.2 px | 12 m/s | 0.75 | Normal |
| 中 | 1200 | z 6–20 m | 0.6 px | 8 m/s | 0.45 | Normal |
| 远 | 4000 | z 20–60 m | 0.25 px | 5 m/s | 0.22 | Additive |

### 3.1 GPU 驱动（禁止 CPU 循环）

```glsl
// vertex shader
attribute vec3 aSeed;      // x,y=初始位置, z=随机相位
uniform float uTime;
uniform vec2  uWind;       // 风场，随时间低频变化
uniform float uSpeed;
uniform float uHeight;     // 下降总高度，用于循环

void main() {
  vec3 p = position;
  // 垂直循环：y = mod(y0 - t*speed, height)
  p.y = mod(aSeed.y - uTime * uSpeed * (0.8 + fract(aSeed.z) * 0.4), uHeight);
  // 风偏移随高度增加（模拟风切变）
  p.xz += uWind * (1.0 - p.y / uHeight) * 2.0;
  // 雨丝拉长：用 instance 的缩放模拟运动模糊
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
```

### 3.2 风场

```ts
// 每帧更新，不要用随机
const windX = Math.sin(t * 0.13) * 0.8 + Math.sin(t * 0.047) * 0.4;
const windZ = Math.cos(t * 0.09) * 0.5;
rainMat.uniforms.uWind.value.set(windX, windZ);
```

### 3.3 落水触发涟漪

每条雨丝的落点由 `hash(seed) * 50 - 25` 决定 xz，落地时（`mod` 周期归零帧）把 `(x, z, t, intensity)` 写入 `uRipples`。

DTOP 段：每帧最多写 2 个槽位（8 槽轮转）；Verse 段每 0.4s 写 1 个。

---

## 4. 相机：每个镜头必须有轨迹

**硬规则**：任何 >2s 的区间，相机位置或旋转必须持续变化。禁止「设定机位后不动」。

### 4.1 手持噪声（通用，替代死板的 sin）

```ts
// 3 阶伪柏林噪声，确定性
function handheld(t: number, amp = 0.02, freq = 0.7) {
  return new THREE.Vector3(
    (Math.sin(t * freq * 1.0 + 1.3) * 0.6 + Math.sin(t * freq * 2.7 + 4.1) * 0.3 + Math.sin(t * freq * 5.3) * 0.1) * amp,
    (Math.cos(t * freq * 1.1 + 2.2) * 0.6 + Math.cos(t * freq * 3.1 + 0.7) * 0.3 + Math.cos(t * freq * 6.1) * 0.1) * amp,
    0
  );
}
// 每帧：camera.position.add(handheld(t))
```

### 4.2 逐镜头运动规格（直接写进代码）

| 镜号 | 时间 | 运动类型 | 具体参数 | 必须的动态事件 |
|---|---|---|---|---|
| S01 | 0–3s | 静止（唯一允许） | 无 | 第 3 秒雨滴落入水面，触发第一圈涟漪 |
| S02 | 3–11.42s | Dolly In + 呼吸 | z 从 6.5 → 4.8，叠加 `sin(t*0.4)*0.03` | 每 2 句歌词（约 6s）相机高度抬升 0.08m |
| S03 | 11.42–34.96s | 手持 + 缓慢横移 | 手持 amp 0.02/freq 0.7，x 从 -0.6 → 0.6 | 每次响指（onset）雨速×0.5 一帧、光晕扩散 1 圈 |
| S04 | 34.96–36.62s | 急推 + 荷兰角 | z 4.8 → 3.2，roll 0 → 12° | 单字 `BECAUSE` 从中心炸开，背景光斑收缩 |
| S05 | 36.62–64s | Orbit + Crane Up | 方位角 8°/s，y +0.15 m/s | 丁达尔光束开启，雨滴减速到 0.35x |
| S06 | 64–79.45s | 加速推进 + 扫描线 | z 3.2 → 2.0，roll 12°→18° | 每个 `ella/eh` 触发 2 帧反色闪白 |
| S07 | 79.45–107.19s | **冲击震动**（DROP） | 每次 kick：camera.position.y -= 0.02，0.15s 指数衰减；FOV 45→52 脉动 | 起始帧镜面粉碎；每 2 小节 1 次顶点爆炸；涟漪强度×3 |
| S08 | 107.19–133.32s | Reverse-Shatter 慢推 | z 2.0 → 4.0，fov 52 → 45 | 碎片重组，每 4 小节消灭 1/4 碎片 |
| S09 | 133.32–156.48s | 微距横移 | 100mm 等效，x 位移 1.2m 全程 | 玻璃花水珠滑落 1 滴（每 4 小节） |
| S10 | 156.48–180s | 螺旋上升 | 半径 3→1.2，y +0.2 m/s，角度 22°/s | 双螺旋粒子流开启 |
| S11 | 180–200.65s | 极端加速变焦 | fov 45→28，z 后退 4→8 | 最后 2 拍 0.15s 绝对黑场 |
| S12 | 200.65–254.39s | **多重曝光 + 万花筒**（DROP 2） | 每拍切换 1 个视口；12mm 鱼眼 | 12a 超新星爆裂 / 12b 每拍 30% 碎片负片 / 12c 收束 |
| S13 | 254.39–271.81s | 急停 + 缓后拉 | 停止 0.5s，然后 z 2.0 → 6.5 | 碎片在 1s 内融化为雨 |
| S14 | 271.81–281.75s | 静止 | 无（与 S01 对称） | 最后一滴雨 → 涟漪扩散到画面边缘 → 淡出 |
| S15 | 281.75–285.68s | 纯黑 | 无 | 无 |

---

## 5. 后处理链（必须有）

```ts
const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(renderer.getPixelRatio());
composer.addPass(new RenderPass(scene, camera));

const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.7, 1.0);
composer.addPass(bloom);

composer.addPass(new ShaderPass(GradeShader));   // 见 5.1
composer.addPass(new OutputPass());
```

### 5.1 GradeShader（色散 + 分离色调 + 暗角 + 颗粒）

```glsl
uniform sampler2D tDiffuse;
uniform float uTime;
uniform vec2 uRes;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 c = vUv - 0.5;
  float d = dot(c, c);
  vec2 off = c * d * 0.005;              // 径向色散，边缘更强
  vec3 col;
  col.r = texture2D(tDiffuse, vUv + off).r;
  col.g = texture2D(tDiffuse, vUv).g;
  col.b = texture2D(tDiffuse, vUv - off).b;

  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, col * vec3(1.05, 0.97, 1.05), 0.7);          // 分离色调：冷影暖高光
  col += vec3(0.010, 0.002, 0.016) * (1.0 - smoothstep(0.0, 0.6, l));
  col += vec3(0.020, 0.006, 0.0) * smoothstep(0.6, 2.0, l);

  float v = smoothstep(0.95, 0.2, length(c) * 1.15);          // 暗角
  col *= mix(0.55, 1.0, v);

  col += (hash(vUv * uRes + fract(uTime) * 91.7) - 0.5) * 0.018;  // 颗粒
  gl_FragColor = vec4(col, 1.0);
}
```

### 5.2 DROP 段参数覆盖

| 参数 | Verse | DROP |
|---|---|---|
| Bloom intensity | 0.5 | 1.6–2.2 |
| Bloom radius | 0.7 | 0.9 |
| 色散系数 | 0.005 | 0.012 |
| 颗粒 | 0.018 | 0.055 |
| 暗角强度 | 0.55 | 0.35（弱化，让破碎感保留到边缘） |

---

## 6. 氛围粒子（至少 4 层，否则画面是空的）

| 层 | 数量 | 实现 | 更新方式 |
|---|---|---|---|
| 花瓣 / 雪 | 520 | `Points` + 程序化花瓣贴图 | CPU 可（≤600） |
| 水面闪光 | 2200 | `ShaderMaterial`，顶点里 `pow(max(sin(t*w+φ),0),6)` 闪烁 | GPU |
| 上升余烬 | 160 | `Points` + 星芒贴图，加色混合 | CPU |
| 体积雾 | 8 个大 Sprite | 径向渐变贴图，加色，opacity 0.04–0.1 | 静态 + 缓慢呼吸 |

水面闪光的 shader（这是参考实现里最有"贵气"的一层，必须做）：

```glsl
// vertex
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uScale;
varying float vFlash;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float s = sin(uTime * (1.2 + fract(aPhase) * 2.2) + aPhase * 6.2831);
  float f = pow(max(s, 0.0), 6.0);          // 尖锐的闪烁包络
  vFlash = f;
  gl_PointSize = aSize * (0.35 + f * 1.4) * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}
// fragment
void main() {
  vec4 c = texture2D(uTex, gl_PointCoord);
  gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * c.rgb * (0.15 + vFlash * 3.2), c.a * (0.15 + vFlash));
}
```

---

## 7. 逐镜头动态清单（补齐旧分镜表缺的那一列）

旧分镜表的「3D 视觉」列写的是名词，这里补成动词。**每个镜头都必须填满四格**：

```
镜号 S05（36.62–64.00）
├─ 相机：Orbit 8°/s + Crane Up 0.15m/s + 手持噪声 amp 0.015
├─ 粒子：雨滴减速到 0.35x；水面闪光密度 +30%；雾团 opacity 0.04→0.09
├─ 材质/光照：丁达尔光束开启（体积光 4 条，随和弦强度呼吸）；水面 waterColor 0x34162a → 0x2a1a3a
├─ 后处理：bloom 0.5→0.8；色散 0.005→0.007
└─ 事件帧：每句起唱（LRC 行起点）触发 1 次光晕脉冲，持续 12 帧
```

照此格式，把 S02–S14 每镜都写满。**任何一格留空，该镜头必然退化成静帧。**

---

## 8. 验收清单（可量化，不达标就重做）

### 8.1 动态性

- [ ] 任意连续 2 秒，相机位姿变化量 > 0（S01/S14/S15 除外）
- [ ] 每 4 小节（12.15s）内至少 1 个视觉事件（粒子爆发 / 光照突变 / 几何形变）
- [ ] 相邻帧像素差均值：Verse > 0.8%，DROP > 3.5%（用 ffmpeg `ssim` 或逐帧 diff 测）
- [ ] 全片无「同一构图连续超过 3 秒」的片段

### 8.2 水面

- [ ] 移除 water 后画面平均亮度下降 > 15%（证明反射真实参与）
- [ ] 水面法线贴图 `RepeatWrapping` + mipmap + anisotropy ≥ 8
- [ ] DROP 段涟漪强度 ≥ Verse 段的 3 倍

### 8.3 雨

- [ ] 至少 3 个深度层的雨丝，且线宽/速度/透明度逐层递减
- [ ] 雨丝位置在顶点着色器计算（`performance.now()` 里无 per-particle JS 循环）
- [ ] 落水有涟漪反馈（截取 1 秒内 3 个落点，水面出现 3 组同心波）

### 8.4 后处理

- [ ] `EffectComposer` 链路存在且顺序为 Render → Bloom → Grade → Output
- [ ] `HalfFloatType` + `samples: 4`
- [ ] `ACESFilmicToneMapping`，exposure 0.75–0.85

### 8.5 性能

- [ ] 1080p / 60fps，RTX 3060 级别单帧渲染 < 16.6ms
- [ ] 粒子总数 ≤ 8000（不含雨丝），drawcall ≤ 120

---

## 9. 参考实现索引（本仓库 `reference/threejs-water-stage/`）

可运行的 Three.js 场景（兰音 琵琶行 3D LIVE），各文件与技术点对应：

| 文件 | 对应本文档章节 | 可复用内容 |
|---|---|---|
| `src/scene/index.ts` | §2 水面 / §5 后处理 / §4 相机 | `Water` 配置、EffectComposer 链、GradeShader 全文、相机自动漂移 |
| `src/scene/textures.ts` | §2.2 法线 / §6 贴图 | `makeWaterNormals`（5 阶噪声）、`makeGlowTexture`、`makeStarTexture`、`makePetalTexture`、`mulberry32` |
| `src/scene/effects.ts` | §6 粒子 | 花瓣/闪光/余烬/雾四层粒子的完整实现，含闪烁 shader |
| `src/scene/props.ts` | §6 Sprite | `glowSprite` 加色 Sprite 封装 |
| `src/scene/materials.ts` | §5 材质 | MeshStandardMaterial 参数组织方式 |
| `src/App.tsx` | §4 相机 | 自动运镜开关与重置逻辑 |

原说明：该场景由「使用3D.js建模此场景，还原光影与气氛，非常精致，不要将就」这一句提示词生成，能作为基准是因为它**把水面做到反射级、把粒子做到四层、把后处理做成一条链**。直接复用这三件事，动态质感就能跨一个台阶。

---

## 10. 交付给 AI 的提示词模板（替换旧模块 02/03/04）

```markdown
# 任务
实现《Umbrella》3D 动态歌词 PV 中【镜头 SXX】的完整场景，要求达到 WebGL 作品级动态，不是静态背景 + 字幕。

# 硬性技术约束
1. 水面必须用 three/examples/jsm/objects/Water.js（或自实现 Reflector 平面反射），
   配 5 阶程序化法线（strength 7.0，RepeatWrapping + mipmap + anisotropy 8）。
   禁止用纯色平面、canvas 贴图、屏幕空间假反射。
2. 雨必须三层视差（近 300 / 中 1200 / 远 4000），线宽 1.2/0.6/0.25 px，
   速度 12/8/5 m/s，位置在顶点着色器计算，不得用 CPU 每帧循环。
   雨落水必须写入涟漪槽位（uRipples[8]），在水面 shader 里扩散。
3. 相机必须有轨迹：本镜头【时间区间】内，按【运动类型+参数】持续运动，
   叠加三阶手持噪声（amp 0.02, freq 0.7）。禁止静止。
4. 后处理必须有：EffectComposer(HalfFloat, samples 4) → RenderPass →
   UnrealBloomPass → 自定义 GradeShader(色散+分离色调+暗角+颗粒) → OutputPass。
5. 至少 4 层氛围粒子（花瓣 / 水面闪烁 / 余烬 / 体积雾），
   水面闪烁必须用 pow(max(sin(t*w+φ),0),6) 的尖锐闪烁包络。
6. 所有随机用 mulberry32(seed)，禁止 Math.random()。

# 本镜头的四要素（必须全部实现）
- 相机：【轨迹 + 参数 + 冲击/衰减】
- 粒子：【哪些层在变、怎么变】
- 材质/光照：【哪些 uniform 在动、什么曲线】
- 后处理：【bloom/色散/颗粒 的起止值】

# 验收
- 本镜头内任意 2 秒，相机位姿变化 > 0
- 本镜头内每 4 小节至少 1 个视觉事件
- 相邻帧像素差均值 > 0.8%（Verse）/ 3.5%（DROP）
- 移除水面后平均亮度下降 > 15%
```

---

## 11. 一句话总结

**旧提示词在描述"一幅画"，新提示词在描述"一台机器怎么运转"。**
水面靠反射、雨靠视差与落点反馈、动感靠相机轨迹与事件密度、质感靠后处理链——这四件事写进硬约束并给出验收阈值，出来的东西才不会是带字幕的静帧。
