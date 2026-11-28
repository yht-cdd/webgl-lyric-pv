# 03 · WebGL 质感配方

六件套：真实水面、三层雨、体积雾、丁达尔、景深、辉光。缺任何一件，画面都会「平」。

所有配方都是程序化 GLSL，无贴图、无外部资源。

---

## 1. 水面：程序化涟漪 + Fresnel + 假倒影

**不要用 `Reflector` 除非倒影占画面 >30%。** 便宜 10 倍的替代：

```glsl
// 两层哈希网格，避免周期重复
vec2 rainGrad(vec2 p, float t, float dens) {
  vec2 g = vec2(0.0);
  for (int L = 0; L < 2; L++) {
    float s = (L == 0) ? 2.2 : 1.15;
    vec2 q = p / s + vec2(float(L) * 17.3, float(L) * 9.1);
    vec2 id = floor(q), f = fract(q);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 cid = id + vec2(float(i), float(j));
      float h = h21(cid + float(L) * 5.0);
      if (h > dens * 0.6) continue;
      vec2 c = vec2(float(i), float(j)) + vec2(h21(cid + 3.1), h21(cid + 7.7));
      float ph = fract(t * 0.22 + h21(cid + 11.3));
      vec2 d = f - c; float r = length(d) + 1e-4;
      float R = ph * 0.9, w = 0.05 + 0.08 * ph;
      float x = (r - R) / w;
      g += d / r * exp(-x*x) * (1.0-ph) * (1.0-ph) * cos(x * 2.6) * 0.8;
    }
  }
  return g;
}
```

关键点：
- **`cos` 不是 `sin`**：波心必须是凹的
- 事件涟漪用 8 个槽环形缓冲（`uRip[8]`：xy 坐标、z 年龄、w 强度）
- 透明度随 fresnel 变化：`alpha = uOpacity * mix(0.96, 0.62, fres)`
- 距离雾：`1 - exp(-pow(dist/95.0, 2.0))`
- 假倒影：散景粒子克隆一份，`uMirror = -1`，alpha ×0.6，`renderOrder` 小于水面

| 参数 | 值 |
|---|---|
| `uRainDens` | 0–1 |
| `uRipple` | 0–1.5 |
| 雾距离 | 80–120 |
| `uMist` | 0.1–0.5 |

---

## 2. 雨：三层视差 + 相位表

**禁止 CPU 每帧循环。** 用 `LineSegments`（每滴 2 顶点）+ 顶点着色器。

```ts
// 构造时预积分，保证 seek 确定性
for (let f = 0; f < TOTAL_FRAMES; f++) {
  rainPhase[f] = ph;
  ph += rainSpeedAt(f / FPS) / FPS;
}
```

```glsl
float f = fract(aSeed.z - uPhase * rate);        // 无限循环
vec3 pos = vec3((aSeed.x-0.5)*56.0, f*20.0, (aSeed.y-0.72)*62.0);
pos += vec3(sin(jt), sin(jt*1.31+1.0), cos(jt*0.93)) * uJitter;   // 抖动
float edge = smoothstep(0.0,0.05,f) * smoothstep(1.0,0.93,f);     // 首尾淡出
vA = uAlpha * vis * (0.12 + 0.88*aEnd)          // 尾端更亮 = 运动模糊
   * exp(-max(dd-5.0,0.0)*0.02)                  // 远处变淡
   * (0.45 + 0.55*aSeed.w)                       // 个体差异
   * mix(edge, 1.0, uCollapse);
```

| 参数 | Verse | Chorus | DROP |
|---|---|---|---|
| 长度 | 0.9 | 1.2 | 1.8 |
| 密度 | 0.35 | 0.7 | 1.0 |
| 透明 | 0.35 | 0.6 | 0.95 |

倾角必须 >0（4° ≈ `vec3(0.07, -1.0, 0.02)`），垂直雨反而假。

---

## 3. 体积雾：三层叠加

| 层 | 实现 | 参数 |
|---|---|---|
| 低空薄雾 | 两层 fbm，平方后随距离加权 | `uMist` 0.1–0.5，频率 0.05–0.09 |
| 距离雾 | `1 - exp(-(d/far)²)` | far 80–120 |
| 云层 | 天空球 fbm | `uCloud` 0–1 |

```glsl
float m = fbm(p*0.07 + vec2(uTime*0.015, -uTime*0.01));
col += uMistColor * uMist * m*m * (0.25 + 0.75*smoothstep(6.0, 45.0, dist)) * 1.5;
```

- 用**平方**，雾才有团块感
- 雾色从天空地平线取，往暖/冷偏 3–8%
- 雾要参与 alpha，不能只混 RGB

---

## 4. 丁达尔：屏幕空间角度噪声

```glsl
vec2 rp = (vUv - uRayPos) * asp;
float rr = length(rp), ang = atan(rp.y, rp.x);
float n = 0.50*sin(ang*17.0 + uTime*0.15)
        + 0.35*sin(ang*41.0 - uTime*0.23 + 1.3)
        + 0.25*sin(ang* 7.0 + uTime*0.07)
        + 0.20*sin(ang*93.0 + uTime*0.30);
float ray = pow(clamp(n*0.5 + 0.55, 0.0, 1.0), 2.2);
col += uRayColor * ray * exp(-rr*1.6) * uRays * 0.5;      // 长光柱
col += uRayColor * exp(-rr*rr*45.0) * uRays * 0.55;       // 中心核
```

- 四个频率必须**互质**（7/17/41/93），否则出现花瓣重复
- 只用加法 `+=`，不要 `*=`
- `uRays` 0.4 已经明显，1.5 会过曝
- 先有雾再加光，否则像激光

---

## 5. 景深：独立 depthRT + 黄金角

**必须先把深度线性化拷到独立 RT**，否则在 ping-pong 缓冲上采样自身深度会闪。

```glsl
// 线性化
float z = d > 0.9999 ? 1000.0
        : 2.0*uNear*uFar / ((uFar+uNear) - (d*2.0-1.0)*(uFar-uNear));

// CoC
float coc(vec2 uv) {
  float z = texture2D(tDepth, uv).x;
  if (z > 500.0) return uFarCoc;
  return clamp(abs(z - uFocus) / z * uAperture, 0.0, uMaxBlur);
}

// 黄金角 20 采样
for (int i = 0; i < 20; i++) {
  float r = sqrt((float(i)+0.5)/20.0) * c;
  float a = float(i) * 2.39996;
  vec2 suv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
  float w = mix(0.08, 1.0, step(r, coc(suv) + 1.0));   // 防前景糊到背景
  acc += texture2D(tDiffuse, suv).rgb * w; ws += w;
}
```

| 参数 | 值 |
|---|---|
| `uAperture` | 8–60（要乘渲染缩放） |
| `uMaxBlur` | 16–32 px |
| `uFarCoc` | 1–4 px（天空不要 0） |
| 采样数 | 16–24 |

`if (c < 0.5) return 原图` 必须留，否则掉 8–10ms。

---

## 6. 辉光与散景

```ts
const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
bloomPass.strength  = L.bloom * 0.5;
bloomPass.threshold = L.bloomThreshold;   // 0.15–0.3
```

**过曝的唯一主因是 `threshold = 0.06`**——94% 的亮度都在发光。有大量加色粒子时提到 0.22+。

散景（`Points`）：

```glsl
// 片元：圆盘 + rim
float disc = smoothstep(1.0, 0.86, d);
float rim  = smoothstep(0.55, 0.95, d) * 0.6;   // 真实散景有亮边
float soft = exp(-d*d*5.0);
float a = mix(disc*(0.4 + rim), soft, uSoft);
```

- 闪烁用 `0.55 + 0.45*sin(...)`，不要随机跳变
- `gl_PointSize` 必须 clamp（近处会撑满屏）
- `uScale = h * pr * 0.35`，随分辨率变

### 过曝急救

```glsl
col = col / (1.0 + max(col - 0.7, 0.0) * 1.6);   // shoulder 压缩
```

---

## 7. 后处理链顺序（不可乱）

```
RenderPass
  → DofPass     （要深度，紧跟 Render）
  → BloomPass   （必须在 DOF 之后）
  → FinalPass   （畸变/色散/丁达尔/颗粒/暗角）
  → OutputPass
```

---

## 8. 字体与逐字动画

**本地打包**（`@fontsource/*`），不用 CDN，否则首帧 FOUT。

逐字最有效的一招是**模糊**：

```ts
const blur = (1 - act) * 4.5;                    // 未唱 4.5px，唱到 0
sp.style.filter = blur > 0.05 ? `blur(${blur}px)` : "none";
sp.style.letterSpacing = `${0.08 + 0.08 * act}em`;
sp.style.textShadow = act > 0.05 ? `0 0 ${u*2.4*act}px rgba(125,211,252,.55)` : "none";
```

其他可用：SVG `feTurbulence` 折射、`clip-path: inset()` 切片、`perspective + rotateY` 视差、`mix-blend-mode: difference`。

性能：每次只写 `transform/opacity/filter`；同时 blur 的字 ≤20 个；>200 字改用 Canvas/SDF。

---

## 9. 性能预算

| 项 | 预算 |
|---|---|
| 1080p / 60fps | 单帧 < 16.6ms |
| 粒子总数 | ≤ 8000（不含雨） |
| drawcall | ≤ 120 |
| 像素比 | `min(devicePixelRatio, 1.25)` |
| 降级策略 | 帧时 EMA > 27ms 连续 90 帧 → 分辨率 ×0.85（**不降帧率**） |
