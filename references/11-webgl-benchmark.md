# 11 · WebGL 性能基准与诊断方法

> 本文记录一套**可复用的 WebGL 性能验证流程**，以及在同机实测中抓到的五个坑。
> 每个坑都给出「症状 → 错误假设 → 真实原因 → 验证手段」，因为踩坑时最贵的是走错诊断方向。

---

## 1. 三档对照法（核心方法）

**一次只开关一个变量**，其余完全相同。这是唯一能分离成本的做法。

```ts
// 同一场景，同一相机，同一光照，只切换材质开关
await fpsRun("barePBR_shadowOnly", 60);      // 基线
await fpsRun("withIBL", 60);                  // + IBL
await fpsRun("noIBL_keepTransmission", 60);   // + transmission，无 IBL
await fpsRun("withIBL_noTransmission", 60);   // + IBL，无 transmission
```

测法：

```ts
function fpsRun(label: string, frames: number) {
  return new Promise<number>((resolve) => {
    let n = 0;
    const t0 = performance.now();
    (function step() {
      if (n >= frames) {
        const ms = (performance.now() - t0) / n;
        results[label] = { msPerFrame: +ms.toFixed(1), fps: +(1000 / ms).toFixed(1) };
        return resolve(ms);
      }
      renderer.render(scene, camera);
      n++;
      requestAnimationFrame(step);
    })();
  });
}
```

跑 60 帧取平均，比单帧计时稳定得多（单帧会被 GC 和 shader 编译污染）。

### 实测结果（1920×1080，Intel Iris Xe 集显，34 栋楼 + 14 棵树 + 2048² PCFSoft）

| 配置 | ms/帧 | 相对基线 |
|---|---|---|
| 纯混凝土 PBR + 2048² 阴影 | **14.5** | 基线 |
| + transmission 玻璃（**无** IBL） | 68.5 | **+54.0** |
| + IBL（有 transmission） | 69.2 | +0.7 |
| 有 IBL、无 transmission | 38.4 | +23.9 |

**结论：transmission 的成本是 IBL 的约 77 倍。**

如果只测「全开 vs 全关」，会得出「IBL 和 transmission 都很贵」的错误结论，进而砍掉免费的 IBL、保留昂贵的 transmission —— 恰好砍反。

### 为什么 transmission 这么贵

three.js 的 `MeshPhysicalMaterial.transmission` 需要**额外完整渲染一遍场景**到 `transmissionRenderTarget`（官方文档与论坛均确认）。5 面玻璃 = 场景画两遍。

**降级方案**：常规镜头用 PMREM CubeMap + Fresnel 假反射（+2~3ms），只在特写段落启用真 transmission。

### IBL 几乎免费，且必须缓存

| 操作 | 实测 |
|---|---|
| `PMREMGenerator.fromEquirectangular` **首次** | **48.7ms**（含 shader 编译） |
| 重复调用 | 21.7ms |
| 稳态帧时间里 IBL 的增量 | **+0.7ms** |

多套 HDR（如上午/黄昏）时，**挂载时一次生成两张并同时持有**，切换只改 `scene.environment` 引用：

```ts
const [envMorning, envDusk] = useMemo(() => [
  pmrem.fromEquirectangular(hdrMorning).texture,
  pmrem.fromEquirectangular(hdrDusk).texture,
], []);
scene.environment = t < duskAt ? envMorning : envDusk;
```

在 `useFrame` 里调 PMREM = 每帧多 21.7ms。按 7500 帧 3D 内容算，白烧 **163 秒**。

---

## 2. 坑：`renderer.info` 会被第二次 render 覆盖

**症状**：想看场景的 draw call 数，读出来永远是 1。

**原因**：`renderer.info.autoReset` 默认 true，**每次 `render()` 前重置**。后处理管线有两次 render（场景→RT，RT→屏幕），所以读到的永远是最后一次（quad，1 个 call）。

**正确做法**：

```ts
renderer.info.autoReset = false;
renderer.info.reset();
renderer.setRenderTarget(post.rt);
renderer.render(scene, camera);
const sceneCalls = renderer.info.render.calls;      // ← 在这里读
const sceneTris  = renderer.info.render.triangles;
renderer.setRenderTarget(null);
renderer.info.autoReset = true;
```

蝴蝶项目实测：`calls: 21, triangles: 239,078` —— 这个数字直接暴露了下面的坑。

---

## 3. 坑：`InstancedMesh` 在无头 Chrome 下只渲染第一个实例

这是最阴的一个，因为**所有诊断数据都告诉你"它是正常的"**。

### 症状

16000 株草，屏幕上只有 1 株。

### 错误假设（按踩中顺序）

1. ❌ "被地形遮挡了" → 抬高 y，无效
2. ❌ "被雾吃掉了" → 改 fogNear，无效
3. ❌ "颜色太接近地面" → 强制 `uBase=(6,0.2,0.2)` + `uGlow=4` 让它自发光，**仍然只有 1 根**
4. ❌ "alpha 被 discard 了" → 读 `uAlpha/uOpacity/uProgress`，全是 1，无效
5. ❌ "数量太多导致卡死" → 降到 `count = 3`，看到 1 根（合理，因为另外 2 根在相机背后）

### 真实原因

**无头 Chrome（SwiftShader / 部分 ANGLE 配置）下 InstancedMesh 的实例变换不生效**，只画第一个实例。

### 决定性证据

```js
// 三角形数正常 → draw call 确实发了 16000 次实例
renderer.info.render.triangles === 239078   // 16000×12 在内

// 实例矩阵数据本身完全正确
const a = mesh.instanceMatrix.array;
a.slice(0, 16)   // 实例 0：位置 (0, 0.47, 0)
a.slice(16, 32)  // 实例 1：位置 (8.946, 1.417, 18.973)
a.slice(8000, 8016) // 实例 500：位置 (-10.021, 1.157, 10.299)

// 前 2000 个实例有 1863 个不同的 z 值 → 分布完全正常
new Set(Array.from({length:2000}, (_,i) => a[i*16+14].toFixed(2))).size === 1863
```

**数据对、draw call 对、三角形数对，但屏幕只有一个。** 这种"所有指标都正常"的 bug 只能靠**换实现方式**来确认。

### 解法：合并几何（bake）

```ts
export function bakeInstances(base: THREE.BufferGeometry, mats: THREE.Matrix4[]): THREE.BufferGeometry {
  const b = base.index ? base.toNonIndexed() : base;
  const pos = b.attributes.position.array as Float32Array;
  const uv  = b.attributes.uv ? b.attributes.uv.array as Float32Array : null;
  const vCount = pos.length / 3;
  const outP = new Float32Array(pos.length * mats.length);
  const outU = new Float32Array((uv ? uv.length : vCount * 2) * mats.length);
  const v = new THREE.Vector3();
  for (let m = 0; m < mats.length; m++) {
    const off = m * pos.length;
    for (let i = 0; i < vCount; i++) {
      v.set(pos[i*3], pos[i*3+1], pos[i*3+2]).applyMatrix4(mats[m]);
      outP[off+i*3] = v.x; outP[off+i*3+1] = v.y; outP[off+i*3+2] = v.z;
    }
    if (uv) outU.set(uv, m * uv.length);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(outP, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(outU, 2));
  g.computeVertexNormals();
  return g;
}
```

**改成合并几何后立刻正常**（`calls: 14`，草和花全部出现）。

代价：顶点数从「共享 + 实例矩阵」变成「每实例独立」，16000 株草 = 576k 顶点 / 约 7MB。需要把数量从 60000 降到 16000 控帧时间。

**需要逐帧改变换的（如碎裂动画）不能用 bake**，改用独立 Mesh 数组（120 个碎片 → 120 个 Mesh，120 draw call 可接受）。

### 推论

`@react-three/drei` 的 `<Instances>` 内部也是 InstancedMesh，**同样有险**。程序化建筑群如果用它，可能只渲染出一栋楼。

---

## 4. 坑：ShaderMaterial 不自动做色彩空间转换

**症状**：画面整体发暗，像蒙了一层灰，调 `toneMappingExposure` 也救不回来。

**原因**：`renderer.outputColorSpace = SRGBColorSpace` 只对**内置材质**生效。自定义 `ShaderMaterial` 的 `gl_FragColor` 会被**原样输出**。

如果渲染目标是 `WebGLRenderTarget`（存 linear 值），后处理 pass 采样后直接输出，就等于把 linear 当 sRGB 显示 → 中间调整体压暗。

**解法**：在后处理 fragment 末尾手动转换：

```glsl
c = max(c, vec3(0.0));
vec3 srgb = mix(c * 12.92,
                1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055,
                step(vec3(0.0031308), c));
gl_FragColor = vec4(srgb, 1.0);
```

同时注意：fade 颜色（`THREE.Color`）在 ColorManagement 开启时**已经是 linear**，如果要和它 mix，需要先 `pow(uFadeColor, vec3(2.2))` 或反过来，取决于你在哪个空间做混合。

---

## 5. 坑：光照方向的坐标空间不一致

**症状**：某些角度画面突然变暗，某些角度正常。

```glsl
varying vec3 vN;
vN = normalize(normalMatrix * normal);   // ← view space

vec3 L = normalize(uLightDir);           // ← world space！
float ndl = dot(N, L);                   // 两个空间点积，无意义
```

**解法**：把光方向也转到 view space。

```glsl
vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
float ndl = dot(N, L) * 0.5 + 0.5;
```

这类 bug 的特征是**跟相机朝向耦合**，所以「转个角度就不对了」是第一线索。

---

## 6. 坑：相机穿进地形

**症状**：画面全黑（不是暗，是纯黑），但 HUD 和歌词正常。

**原因**：地形起伏振幅 ±1.5m，而微距机位 y=1.05 —— 相机在地面以下，看到的是地形背面（被剔除）。

**验证**：读 `camera.position` 和地形高度函数，比对。

**解法**：
- 降低地形振幅（1.5 → 0.9）
- 抬高机位（1.05 → 2.0）
- 或者在相机函数里加地面碰撞：`y = max(y, terrainHeight(x, z) + 0.4)`

**草叶同理**：草的 y 必须用**和地形完全相同的高度公式**，否则一半埋进地里。

---

## 7. 诊断手段：用导出接口锁定时间

调试时最大的干扰是**音频在漂**：`seek(20)` 之后截图，等工具往返几秒，时间已经跑到 38s，画面变成了另一个场景，于是误判为"渲染坏了"。

**解法**：用逐帧导出接口锁定时间，它不依赖 wall clock：

```js
document.getElementById('gate').classList.add('gone');
await window.videoExport.begin('pv', { fps: 60 });
await window.videoExport.frame(1200);   // 永远 = 20.000s
// 现在截图，画面稳定在 20s
```

配合一个调试导出：

```ts
(window as any).__dbg = { renderer, director, post, clock, get t() { return clock.now(); } };
```

就能在浏览器里直接读 `renderer.info`、改材质 uniform、做对照实验。

**另一个症状识别**：如果画面「暗但能隐约看到内容」，先怀疑段落调色（grade）；如果「纯黑且 HUD 正常」，先怀疑相机穿模或 fade=1。

---

## 8. 基准脚本

本仓库 `specs/human-v1/tools/` 下有两份可直接跑的脚本：

| 脚本 | 测什么 |
|---|---|
| `bench-materials.ts` | 三档材质对照（混凝土 PBR / +transmission / +程序化法线），每档 2.5s 自动切换 |
| `bench-ibl.ts` | IBL 管线成本拆解 + PMREM 首次/重复 + 四组开关对照 |

用法：esbuild 打成 IIFE，静态服务器打开，读 `window.__bench` / `window.__bench2`。

```bash
npx esbuild tools/bench-ibl.ts --bundle --outfile=dist/bench2.js --format=iife --minify
```

---

## 9. 环境判定：先确认是不是软件渲染

跑基准前**必须先确认 GPU 路径**，否则测出来的数字没有参考价值：

```js
const gl = canvas.getContext('webgl2');
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
console.log(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
```

| 返回值 | 含义 | 数据可用性 |
|---|---|---|
| `ANGLE (Intel/AMD/NVIDIA ... Direct3D11)` | 真实硬件加速 | ✓ 可作该机器基准 |
| `SwiftShader` | **软件渲染** | ✗ 数字会比真实 GPU 慢 5–20 倍 |

Remotion 侧对应 `--gl` 参数：桌面推荐 `angle`，云 GPU 用 `angle-egl`，Lambda 默认 `swangle`（软件）。**用错 `--gl` 会让同一份代码的渲染时间差一个数量级。**

---

## 关联

- 质感配方（水面/雨/雾/丁达尔/DOF/辉光）：`03-webgl-recipes.md`
- 程序化建模：`07-procedural-modeling.md`
- 多场景调度与预热：`08-multi-scene.md`
- 音频实测（BPM 定案方法）：`01-audio-analysis.md`
- CC0 资产：`10-cc0-assets.md`
