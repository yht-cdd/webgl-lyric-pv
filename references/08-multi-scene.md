# 多场景调度 · 补充方法

> 适用：一支 PV 需要 3 个以上的空间（室内/室外/云上/虚空/水面），靠镜头切换调度。
> 前提：仍然是纯代码程序化、确定性渲染、无外部模型。

---

## 0. 先判断：真的需要多场景吗

多场景的代价不是"多写几个模型"，而是**加载、转场、一致性、显存**四件事同时变复杂。

先自问三条：

| 问题 | 如果否 |
|---|---|
| 单场景里能否用「镜头穿过一扇窗/一层水面」实现空间变化？ | 先试这个，成本最低 |
| 现有场景换个机位、换套材质，能不能达到目的？ | 先试这个 |
| 情绪变化是否必须靠"换地方"来表达？ | 先用光/雾/色彩换段 |

三条都否，再做多场景。

**经验值**：3–6 个场景是甜点区；超过 8 个，加载与一致性成本会吃掉收益。

---

## 1. 场景矩阵（先设计，再建模）

不要先建模型，先填这张表。每一行是一个场景，列是它的"配方"。

| ID | 空间 | 主几何 | 材质 | 光源 | 雾/大气 | 情绪 | 出现段落 | 复用元素 |
|---|---|---|---|---|---|---|---|---|
| S1 | 雨夜水面（全景） | 平面 + 雨 | 湿玻璃/墨 | 单冷光 | 距离雾 | 孤独 | A/B 段 | 雨滴、伞 |
| S2 | 伞下（内景） | 半球 + 骨 | 半透明布 | 透射光 | 低空雾 | 庇护 | 副歌 | 伞、雨帘 |
| S3 | 镜面房间 | 六面盒 | 镜面/玻璃 | 点光×2 | 薄雾 | 窒息 | Verse2 | 水痕 |
| S4 | 城市远景 | 体块阵列 | 哑光 | 光斑 | 浓雾 | 距离 | 副歌 2 | 光点 |
| S5 | 云上 | 体积云 | 散射 | 逆光 | 极浓 | 希望 | Build | 棱镜 |
| S6 | 纯黑虚空 | 无 | 自发光 | 无 | 无 | 失重 | DROP/solo | 粒子 |
| S7 | 雨后清晨 | 平面 + 天 | 柔光 | 暖阳 | 薄雾 | 释然 | Outro | 雨滴 |

### 填表的三条规则

1. **每个场景必须能说出"它比别的场景多了什么"**——多一种光、多一种材质、多一层纵深。说不出就合并。
2. **共享元素列不能全空**——每个场景至少复用一个跨场景资产（雨滴、伞、棱镜、光点），否则观众会觉得「换了部片子」。
3. **情绪列不能重复**——两个场景承担同一种情绪，就是浪费。

---

## 2. Scene 接口（统一契约）

每个场景是一个模块，实现同一套接口。这样路由、预加载、导出都不需要特判。

```ts
export interface SceneModule {
  id: string;

  /** 构建（纯函数：只依赖参数与 seed） */
  build(shared: SharedCtx): THREE.Group;

  /** 每帧更新（只接收 t 与音频包络） */
  update(t: number, env: Envelope): void;

  /** 该场景的相机轨迹 */
  camera(t: number): CameraState;

  /** 该场景的 Look 参数（bloom/ca/fog/rain…） */
  look(t: number): LookParams;

  /** 预热：编译 shader、上传纹理、烘焙一次 render */
  prewarm(renderer: THREE.WebGLRenderer): void;

  /** 释放（切走且不再回来时调用） */
  dispose(): void;
}

export interface SharedCtx {
  renderer: THREE.WebGLRenderer;
  assets: AssetRegistry;      // 共享几何/材质
  palette: Palette;           // 全局色彩
  seed: number;               // 全局种子
  scale: number;              // 世界尺度（1 单位 = ? 米）
}
```

### 为什么必须有 `prewarm`

Three.js 的 shader 是**首次渲染时才编译**的。如果一个复杂场景在镜头切过去的那一刻才第一次渲染，会掉 200–800ms，表现为主观"卡一下"。

`prewarm` 要做三件事：

```ts
prewarm(renderer) {
  // 1) 编译 shader
  renderer.compile(this.group, this.probeCamera);
  // 2) 上传纹理
  this.group.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m?.map) renderer.initTexture(m.map);
  });
  // 3) 烘焙一帧到 1×1（把首帧开销提前）
  const rt = new THREE.WebGLRenderTarget(1, 1);
  renderer.setRenderTarget(rt);
  renderer.render(this.group, this.probeCamera);
  renderer.setRenderTarget(null);
  rt.dispose();
}
```

---

## 3. 场景路由

```ts
type SceneId = 'S1' | 'S2' | ...;

interface Cue {
  t: number;
  from: SceneId;
  to: SceneId;
  transition: TransitionKind;
  duration: number;
}

const CUES: Cue[] = [
  { t: 40.0,  from: 'S1', to: 'S2', transition: 'dive',    duration: 0.6 },
  { t: 102.0, from: 'S2', to: 'S6', transition: 'hardcut', duration: 0.0 },
  { t: 128.0, from: 'S6', to: 'S3', transition: 'fade',    duration: 1.2 },
];
```

路由逻辑是**纯函数**：

```ts
function sceneAt(t: number): { id: SceneId; blend?: number } {
  // 找到最后一个 t <= 当前时间的 cue
  // 若在 transition 窗口内，返回 { id: to, blend: 0..1 }
}
```

**禁止**用事件回调切场景——那样 seek 到任意时刻就会错。

---

## 4. 六种转场语法

| 类型 | 做法 | 何时用 | 成本 |
|---|---|---|---|
| **hardcut** | 直接换 | 重拍、DROP、情绪断层 | 0 |
| **dive** | 相机穿过一个真实开口（窗/水面/伞沿） | 内外景切换 | 中（需要开口几何） |
| **fade** | 过曝到白 / 压暗到黑 | 段落过渡、时间跳跃 | 低 |
| **morph** | 几何形变（伞骨→棱镜切面） | 同构物体之间 | 高（需要顶点对齐） |
| **wipe** | 前景物体扫过全屏遮挡 | 快速切换、保持动势 | 低（1 个大 quad） |
| **match** | 相同构图、不同内容 | 复现/回忆 | 0（靠构图设计） |

### dive 的实现要点

```ts
// 相机沿着一条曲线穿过开口，穿过的瞬间切换 scene.visible
const curve = new THREE.CatmullRomCurve3([start, nearHole, throughHole, end]);
// 在第 60% 处把 from 场景 visible=false, to 场景 visible=true（此时镜头被开口遮住）
```

关键：**开口的边缘要在两个场景里都出现**（比如窗框），观众才不会看到接缝。

### morph 的实现要点

- 两个几何的顶点数必须一致（或用同一套参数曲面）
- 用 `position` 的两个 attribute + `mix()` 在 shader 里插值
- 法线也要插值，否则中间帧光照会跳

---

## 5. 加载策略（三段式）

```
idle         预编译：在当前场景播放时，后台 prewarm 下一个场景（每帧只做 1/3）
approaching  预热：距离切换点 < 2 秒时，把下一场景渲染到 1×1 RT
swap         切换：visible 切换 + 两个场景同时在场（转场期间）
cooldown     回收：切换完成后 3 秒，dispose 上一场景（若不再复用）
```

### 每帧预算

| 阶段 | 每帧额外耗时 |
|---|---|
| prewarm 分片 | ≤2ms |
| approaching 烘帧 | ≤1ms |
| 转场双场景 | 由 GPU 承担，需在预算内 |

### 内存上限

- 同屏最多 **2 个场景**
- 常驻最多 **3 个**（当前 + 下一个 + 上一个的缓存）
- 超过就 dispose，下次重建（程序化场景重建成本低）

---

## 6. 性能分摊

单个场景的预算（1080p/60fps）：

| 项 | 预算 |
|---|---|
| 三角面 | ≤ 8 万 |
| drawcall | ≤ 30 |
| 光源 | ≤ 4（其中实时阴影 ≤1） |
| 纹理 | ≤ 6 张 1024² |
| 粒子 | ≤ 4000 |
| shader 分支 | 避免循环内 `if`，用 mix |

**转场期间**（两场景同屏）：各自预算减半，或一方降级（关阴影、降粒子）。

---

## 7. 一致性规则（最容易忽略）

多场景最容易"像拼贴"，原因是三件事没统一：

### 7.1 坐标与尺度

```ts
const SCALE = 1;          // 1 单位 = 1 米
const EYE_HEIGHT = 1.6;   // 所有场景的人眼高度一致
const HORIZON_Y = 0;      // 所有场景的地平线/水线在 y=0
```

场景之间的相机高度、地平线位置必须一致，否则切换时会有"地面跳了一下"。

### 7.2 色彩

- 所有场景共用同一个 `Palette`
- 共用同一个 `GradeShader`（色散/暗角/颗粒参数可按场景微调，但不换实现）
- 场景之间的色温差 ≤ 800K（否则像换了片子）

```ts
const PALETTE = {
  ink:   0x070D19,
  mist:  0x94A3B8,
  ice:   0x7DD3FC,
  warm:  0xF59E0B,
  // 每个场景只能在这 4 个色 + 一个强调色里选
};
```

### 7.3 尺度参照物

每个场景至少有一个**可识别的尺度参照**（栏杆、台阶、雨滴、手），否则观众会失去空间感，切换时觉得"这个场景是假的"。

---

## 8. 代码结构

```
src/
├─ scenes/
│  ├─ index.ts            // SceneRegistry + CUES
│  ├─ types.ts            // SceneModule / SharedCtx / Cue
│  ├─ router.ts           // sceneAt(t) 纯函数
│  ├─ S1_rainNight.ts
│  ├─ S2_underUmbrella.ts
│  ├─ S3_mirrorRoom.ts
│  └─ ...
├─ assets/
│  ├─ registry.ts         // 共享几何/材质缓存
│  ├─ raindrop.ts         // 雨滴（多场景复用）
│  ├─ umbrella.ts         // 伞
│  └─ prism.ts            // 棱镜
├─ engine/
│  ├─ scene.ts            // 主渲染器 + composer
│  ├─ look.ts             // 参数
│  └─ shaders.ts
└─ data/
   ├─ envelope.ts
   └─ structure.json
```

### SceneRegistry

```ts
export const SCENES: Record<SceneId, () => SceneModule> = {
  S1: () => new RainNight(),
  S2: () => new UnderUmbrella(),
  // ...
};
```

懒创建：只有被路由到才 `new`。

---

## 9. 跨场景资产库（复用是连贯性的来源）

```ts
export class AssetRegistry {
  private cache = new Map<string, unknown>();

  geometry(key: string, make: () => THREE.BufferGeometry) {
    if (!this.cache.has(key)) this.cache.set(key, make());
    return this.cache.get(key) as THREE.BufferGeometry;
  }

  material(key: string, make: () => THREE.Material) { /* 同 */ }
}
```

必须复用的四样：

| 资产 | 为什么 |
|---|---|
| 雨滴（几何 + shader） | 全片视觉主线 |
| 伞 / 棱镜 | 贯穿物，跨场景要一眼认出 |
| 雾 shader | 保证空气感一致 |
| GradeShader | 保证调色一致 |

---

## 10. 确定性导出

多场景 + 异步加载 = 导出时可能"某帧场景还没准备好"。

规则：

```ts
// 导出模式：先全量预热，再开始出帧
async function beginExport(fps: number) {
  for (const id of Object.keys(SCENES)) {
    const m = SCENES[id]();
    m.prewarm(renderer);
    keepAlive.set(id, m);      // 导出期间不 dispose
  }
  exporting = true;
}

// 出帧
async function frame(i: number) {
  const t = i / fps;
  const { id, blend } = sceneAt(t);
  renderAt(t);                 // 纯函数，无 await
}
```

**导出模式下禁止任何 `await`**，所有场景必须已就绪。

---

## 11. 验收

### 11.1 结构

- [ ] 场景矩阵填满，无两个场景情绪重复
- [ ] 每个场景至少复用一个跨场景资产
- [ ] 同屏场景 ≤2
- [ ] 常驻场景 ≤3

### 11.2 转场

- [ ] 转场期间无黑帧/白闪（除非是设计里的 fade）
- [ ] dive 的开口在两侧场景里都出现
- [ ] 切场景前后相机高度差 < 0.3m（除设计意图）
- [ ] seek 到转场中间，画面正确（纯函数）

### 11.3 性能

- [ ] 单场景 ≤8 万面 / ≤30 drawcall
- [ ] 切场景时无 >100ms 的卡顿（prewarm 生效）
- [ ] 转场期间帧率下降 ≤20%

### 11.4 一致性

- [ ] 所有场景共用同一 Palette
- [ ] 地平线 y=0 一致
- [ ] 色温差 ≤800K
- [ ] 每个场景有尺度参照物

### 11.5 导出

- [ ] 全量预热后逐帧导出，无空帧
- [ ] 同一帧多次渲染结果一致

---

## 12. 两个项目的场景清单

### Umbrella（雨夜/伞）

| ID | 场景 | 段落 | 关键差异 |
|---|---|---|---|
| S1 | 雨夜水面全景 | A/B | 反射、雾、远景光斑 |
| S2 | 伞下内景 | 副歌 | 透射光、雨帘、内壁 |
| S3 | 镜面房间 | Verse2 | 六面反射、极度安静 |
| S4 | 城市远景 | 副歌2 | 体块阵列、浓雾、光点 |
| S5 | 云上 | Build | 体积云、逆光 |
| S6 | 纯黑虚空 | DROP | 无几何、纯粒子 |
| S7 | 雨后清晨 | Outro | 暖阳、薄雾、水痕 |

### 雨爱（玻璃/棱镜）

| ID | 场景 | 段落 | 关键差异 |
|---|---|---|---|
| S1 | 玻璃窗内侧 | A/B | 雾、水痕、窗棂 |
| S2 | 窗外城市 | B/C | 雨幕、远景虚化 |
| S3 | 水面 | C | 涟漪、倒影 |
| S4 | 示波器空间 | Solo | 纯黑、线框、高对比 |
| S5 | 万滴矩阵 | E2 | Z 轴纵深、悬停粒子 |
| S6 | 棱镜空间 | F | 折射、色散、光谱 |
| S7 | 雨后初晴 | G | 暖光、薄雾 |

每首歌 7 个场景，同屏最多 2 个，常驻 3 个。

---

## 13. 一句话

**多场景的难点不在"建"，在"换"。** 把场景矩阵、Scene 接口、转场语法、预热流水线四件事定好，剩下的就是往每个模块里填参数。
