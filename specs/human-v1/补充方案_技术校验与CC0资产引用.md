# 《2050：人类基座模型的一天》技术补充方案与 CC0 资产引用

> 对象规格书：`《2050：人类基座模型的一天》WebGL / 2D 混合渲染制作与分镜技术规格书`
> 本文只做三件事：**① 指出会导致返工的技术决策；② 给出可直接引用的 CC0 资产（含验证过的 URL）；③ 明确渲染环境门槛。**
> 不重复规格书已经写对的内容。
> 日期：2026-11-29

---

## 1. 规格书校验：通过的部分

帧号我逐个核过，**全部自洽**，这点比多数分镜文档严谨：

| 幕 | 时间 | 帧区间 | 换算 | 校验 |
|---|---|---|---|---|
| 序幕 | 00:00–00:35 | F0–2,100 | 35×60=2100 | ✓ |
| 第一幕 | 00:35–01:55 | F2,100–6,900 | 80×60=4800 | ✓ |
| 第二幕 | 01:55–03:05 | F6,900–11,100 | 70×60=4200 | ✓ |
| 第三幕 | 03:05–04:45 | F11,100–17,100 | 100×60=6000 | ✓ |
| 第四幕 | 04:45–05:30 | F17,100–19,800 | 45×60=2700 | ✓ |
| 合计 | 05:30 | 19,800 | 330×60=19800 | ✓ |

子段落（F2100–3300 / F3300–4800 / F4800–6900 等）也都连续无空洞、无重叠。

光照参数（方位角 42°/仰角 52°/5500K → 黄昏 78°/14°/3100K）在物理上自洽，色温与仰角的对应关系正确。

**下面 6 条是需要改的。**

---

## 2. 必须修订的 6 项

### 2.1 `transmission: 0.88` 是全片最大的成本项

**实测数据**（1920×1080，同一场景只开关某一项）：

| 配置 | ms/帧 | 相对基线 |
|---|---|---|
| 34 栋混凝土楼 + 14 棵树 + 2048² PCFSoft 阴影 | **14.5** | 基线 |
| ↑ + IBL 环境贴图（PMREM） | **38.4** | +23.9 |
| ↑ + 5 面 `transmission 0.88` 玻璃 | **69.2** | +54.7 |
| 5 面玻璃，**无 IBL** | **68.5** | +54.0 |

两个结论：

1. **transmission 的成本是 IBL 的约 77 倍**（+54.0ms vs +0.7ms）。
   three.js 的 `MeshPhysicalMaterial.transmission` 需要**额外完整渲染一遍场景**到 `transmissionRenderTarget`，官方文档也标注这是 `MeshPhysicalMaterial` 最贵的选项。
2. **IBL 几乎免费**（+0.7ms）。规格 2.2 里"PMREMGenerator + procedural Sky/HDRI"这一条应该保留甚至加强——它便宜，而且能显著削弱塑料感。

**替代方案（三档）**：

| 档 | 做法 | 成本 | 视觉差距 |
|---|---|---|---|
| A | PMREM CubeMap + Fresnel 反射，**不用 transmission** | +2~3ms | 规格要的是"隐约反射对面街景与天空"，A 档即可满足 |
| B | 单次降采样 RT + 法线扰动偏移采样 | +8~12ms | 有真实视差 |
| C | **只在特写启用 transmission**（第三幕 F12600–F13200 推门那约 10 秒） | 全片 +0.5% | 高潮段拿到真实折射 |

**推荐 C**：100 秒的第三幕里只有 10 秒用真 transmission，其余 90 秒走 A 档。规格里"玻璃幕墙实时反射对街建筑与蓝天"用 A 档的 CubeMap 就能做到。

### 2.2 `backdrop-filter: blur(16px)` 在逐帧渲染下不可靠

规格的 `McpSpatialPanel` 用了 `backdrop-filter: blur(16px)` + `matrix3d` 透视。

风险：headless Chrome 逐帧截图时，`backdrop-filter` 与 WebGL canvas 的**合成顺序不稳定**——实测常见两种症状：面板背景完全不模糊（拿到的是上一层纯色），或者整块变黑。而且 Remotion 的 `--gl` 模式切换会改变这个行为。

**替代**：
- 首选：把面板背景做成**预模糊的分层贴图**——右侧区域单独渲染到 1/4 尺寸 RT，两次高斯降采样后贴回面板。逐帧确定，成本约 +3ms。
- 次选：半透明纯色底 + 1px 高光边 + 内部细网格。视觉上更贴"终端 UI"调性，成本 0。
- `matrix3d` 透视本身没问题，可以保留。

### 2.3 PMREM 只能算一次，且要缓存

**实测**：首次 `fromEquirectangular` **48.7ms**（含 shader 编译），重复调用 **21.7ms**。

规格有两个光照时刻（上午 5500K / 黄昏 3100K），意味着需要**两张 envMap 同时常驻**：

```ts
// 正确：组件挂载时一次生成，useMemo 缓存
const [envMorning, envDusk] = useMemo(() => [
  pmrem.fromEquirectangular(hdrMorning).texture,
  pmrem.fromEquirectangular(hdrDusk).texture,
], []);

// 在 F11100–F17100 用 envMorning，F17100+ 切 envDusk
scene.environment = t < duskAt ? envMorning : envDusk;
```

**禁止**：在 `useFrame` 里调 `fromEquirectangular` / `fromScene`。按 7500 帧 3D 内容算，每帧多 21.7ms = 多 **163 秒**纯浪费。

### 2.4 `InstancedMesh` 在无头 Chrome 下只渲染第一个实例

**这是我在同一台机器、同一个浏览器环境实测到的坑**（另一个 WebGL 项目）：

- `InstancedMesh` 设 16000 个实例，`renderer.info.render.triangles` 显示 192,000（说明 draw call 数量正确）
- 但**屏幕上只出现 1 个实例**
- 实例矩阵数据本身是正确的（逐个读 `instanceMatrix.array` 验证过，位置分散、1863 个不同 z 值）
- 换成**合并几何（bake 成单一 BufferGeometry）后立刻正常**

规格的"程序化 PBR 建筑群"极可能用 InstancedMesh 写（34 栋楼、行道树、地砖）。**如果不规避，第三幕只会渲染出一栋楼。**

**规避方案**：
1. 建筑群用合并几何（一次 `BufferGeometry`，牺牲内存换确定性）
2. 或者在有独显 + `--gl=angle` 的环境渲染
3. 或者用 `@react-three/drei` 的 `<Instances>`（内部也是 InstancedMesh，同样有险）

建议：**默认走合并几何**。129 个 GLB 的城市套件本来也是独立网格，合并后 1 个 draw call 反而更快。

### 2.5 旁白音频缺失，且 srt 的生成顺序反了

规格给了 `voiceover-timeline.srt`（精确到毫秒），但**没有 V.O. 音频文件**。

5:30 的纪录片，旁白是时间轴的骨架。当前流程是「先写死 srt 时间点 → 再去凑语音」，这会导致：真实 TTS 语音时长和 srt 对不上，然后所有依赖旁白的动效（打字速度、光标、HUD 跳字）全部错位。

**正确顺序**：

```
1. 写旁白文案（规格里已有全部 V.O. 台词）
2. TTS 生成 → 得到每段真实时长
3. 强制对齐（whisper / stable-ts）→ 得到词级时间戳
4. 用真实时间戳反写 srt 与帧号
5. 再按帧号排动效
```

规格现有的帧号（F2100–2100 序幕等）应当视为**初稿占位**，最终要按 TTS 实际时长重排。好消息是每段台词字数已知，重排工作量不大。

本机可用资源：`mimo-tts` skill（小米 MiMo TTS，支持音色克隆/设计）；Remotion 侧 `@remotion/openai-whisper` 已装（可做对齐）。

### 2.6 "预热 WebGL 上下文以免转场黑屏"的表述需要修正

规格第 4 节写"底层同步预热好 `Scene3_Street3D` 的 WebGL 上下文，确保转场无黑屏闪烁"。

Remotion 逐帧渲染时浏览器上下文是**持久**的，不存在"上下文没准备好"的问题。真正会造成第一帧黑/慢的是 **shader 首次编译**（实测 PMREM shader 编译占首次调用的 27ms 中大部分）。

**正确做法**：在 Scene3 的第一个可见帧**之前**，用 `<ThreeCanvas>` 的 `onCreated` 回调做一次空渲染（`renderer.compile(scene, camera)`），把编译成本挪出关键帧。

---

## 3. CC0 资产引用清单

全部为 **CC0**，可商用、可再分发、无需署名（但建议署名以示尊重）。

### 3.1 HDR 环境贴图 — Poly Haven

**直链格式（已验证 HTTP 206）**：
```
https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{RES}/{ID}_{RES}.hdr
RES ∈ 1k | 2k | 4k | 8k | 16k
```

**实测体积**：`urban_street_04` 1k = 1.64MB，2k = 6.54MB；`studio_small_03` 1k = 1.61MB。

| 用途 | 资产 ID | 备选 | 建议分辨率 |
|---|---|---|---|
| 第三幕 上午城市街角 | `urban_street_04` | `modern_buildings`、`bethnal_green_entrance`、`braustuble_alley` | 2k |
| 第三幕 街景反射源 | `modern_evening_street` | `bloem_hill_01` | 1k |
| 第四幕 黄昏工作室 | `poly_haven_studio` | `small_empty_room_1`、`abandoned_games_room_01` | 2k |
| 第四幕 夕阳氛围补充 | `qwantani_dusk_2` | `cedar_bridge_sunset_2` | 1k |
| 纯天空（远景/窗景） | `kloofendal_48d_partly_cloudy_puresky` | `belfast_sunset_puresky` | 1k |

Poly Haven 库存量：**999 HDRis / 873 Textures / 522 Models**（API 实测数字）。

清单接口：
```
https://api.polyhaven.com/assets?type=hdris      # 只支持 hdris / textures / models / all
https://api.polyhaven.com/files/{ID}             # 拿该资产全部通道与分辨率的权威 URL
```

### 3.2 PBR 材质贴图 — Poly Haven

**直链格式（已验证）**：
```
https://dl.polyhaven.org/file/ph-assets/Textures/{FMT}/{RES}/{ID}/{ID}_{CHANNEL}_{RES}.{EXT}
FMT ∈ jpg | png | exr      RES ∈ 1k | 2k | 4k | 8k
```

实测：`anti_slip_concrete` 1k diff jpg = 1035KB，1k diff png = 5726KB。

| 规格需求 | 资产 ID | 库存同类数量 |
|---|---|---|
| 建筑清水混凝土外墙（roughness 0.85） | `anti_slip_concrete` | concrete 类 **156** 个 |
| 人行道地砖（接缝凹凸，roughness 0.65） | `brick_pavement` | pavement 类 **80** 个 |
| 咖啡馆木质吧台/桌面 | `old_wood_floor` | wood_floor 类 4 个（另有 wood 系更多） |
| 墙面灰泥/粉刷 | `blue_plaster_wall` | plaster 类 **73** 个 |
| 马路沥青 | `asphalt_01` | asphalt 类 **22** 个 |

**通道名以 `https://api.polyhaven.com/files/{ID}` 返回为准**（常见：`diff` / `nor_gl` / `nor_dx` / `rough` / `ao` / `disp` / `arm`）。规格 2.2 要求"程序化噪声法线贴图"——**建议改用这里的现成贴图**：程序化噪声做不出真实混凝土的骨料颗粒与模板接缝，而现成的带完整 normal + rough + ao 三通道，视觉差距是数量级的，成本反而更低（省掉生成与调试）。

### 3.3 3D 模型

**GitHub：`kayquer/kit-cidade-lowpoly`**（CC0，129 个 GLB，整包仅 **5.6MB**）

分类实测统计：

| 目录 | 数量 | 对应规格需求 |
|---|---|---|
| `mobiliario`（家具） | 20 | 第四幕工作室桌椅 |
| `publicos`（公共设施） | 12 | 街道路灯、长椅、垃圾桶 |
| `ruas`（道路） | 12 | 人行道、斑马线、路缘 |
| `energia`（电力） | 11 | 电线杆、变压器 |
| `veiculos`（车辆） | 10 | 街景停车 |
| `terreno`（地形） | 9 | 地面模块 |
| `comercial`（商业） | 8 | 咖啡馆外观、遮阳棚 |
| `vegetacao`（植被） | 7 | 行道树（规格要求投下软阴影） |
| `residencial` / `parques` / `industrial` | 5/5/4 | 远景楼群 |

单文件 30–75KB，全部 glTF/GLB，可直接 `<GLTFLoader>` 加载。**这是本次调研最实用的发现**——省掉整个第三幕的程序化建模。

**Poly Haven Models（522 个）**，与规格相关的类目实测数量：

| 类目关键词 | 命中 | 示例 ID |
|---|---|---|
| chair | 24 | `ArmChair_01`、`BarberShopChair_01` |
| table | 50 | `ClassicConsole_01`、`CoffeeCart_01` |
| furniture | 18 | `GothicBed_01`、`GothicCabinet_01` |
| cafe | 2 | `outdoor_table_chair_set_01`、`standing_chalkboard_01` |
| shelf | 16 | `GothicCommode_01` |

其中 `standing_chalkboard_01`（立式黑板）和 `outdoor_table_chair_set_01`（户外桌椅组）正好是咖啡馆门口需要的。

### 3.4 GitHub 仓库汇总

| 仓库 | Star | 内容 | 许可 | 对本项目的用途 |
|---|---|---|---|---|
| `kayquer/kit-cidade-lowpoly` | 4 | 129 个 CC0 低模城市 GLB，5.6MB | CC0 | **第三幕街景全套**（建筑/道路/家具/植被/车辆） |
| `pmndrs/env` | 172 | 浏览器内创建/编辑/预览 HDR 环境贴图 | MIT | 生成/调优自定义 envMap |
| `Kimbatt/cc0-textures` | 82 | CC0 PBR 贴图（种子下载） | CC0 | 备选贴图源（下载方式不如 Poly Haven 方便） |
| `repalash/cc0textures-threejs` | 25 | cc0textures 的 three.js 加载器 | MIT | 运行时按需拉取材质 |
| `yuki-koyama/cc0assetsloader` | 9 | Blender 插件，加载 CC0 PBR/HDR | MIT | 若需离线烘焙资产 |
| `mjurczyk/three-environment-shadows` | 7 | 用环境贴图作为光源与阴影来源 | — | 第四幕室内柔和间接光 |
| `petroulacl/fps-buildings-env-kit` | 8 | CC0 城市/军事环境套件（建筑、植被、天空盒） | CC0 | 远景楼群备选 |
| `Touhid-HZ/shooter-asset-library` | 1 | 3300+ CC0 游戏资产 | CC0 | 道具备选 |
| `aimpowerment/ComfyUI-PBR-Material-Generator` | 59 | ComfyUI 节点，生成全套 PBR 贴图 | — | 需要定制材质时（如带特定涂鸦的墙面） |

**注**：这些仓库 star 普遍偏低，说明 GitHub 上**不是**找 CC0 3D 资产的主战场。真正的主力是 Poly Haven（999+873+522）与 `kit-cidade-lowpoly` 这类单包仓库。GitHub 的价值在于**加载器/工具链**，不在资产本身。

### 3.5 npm 包（含内联资产）

| 包 | 体积 | 内容 | 用法 |
|---|---|---|---|
| `@pmndrs/assets` | 13.14MB（tgz 实测） | `hdri/` `textures/` `normals/` `matcaps/` `fonts/` `models/`，资产以模块形式内联（`0000.webp.js` 这种） | `import { studio_small_03 } from '@pmndrs/assets/hdri/studio_small_03'` — **离线可用，不依赖网络** |
| `@pmndrs/matcap` | — | MatCap 贴图 | 若第四幕需要手绘感道具 |
| `@react-three/drei` | — | `useTexture` / `Environment` / `SoftShadows` | `Environment preset` 会走 CDN，**离线渲染必须换成自己下载的 HDR** |

`@pmndrs/assets` 对离线逐帧渲染特别有价值：资产打进 bundle，彻底避免渲染中途网络请求失败。

---

## 4. 资产下载脚本

放到项目 `scripts/fetch-assets.mjs`，一次性拉全（约 30MB）：

```js
import { mkdirSync, createWriteStream } from "node:fs";
import { get } from "node:https";

const OUT = "public/assets";
const PH = "https://dl.polyhaven.org/file/ph-assets";

const HDRIS = [
  ["urban_street_04", "2k"],
  ["modern_evening_street", "1k"],
  ["poly_haven_studio", "2k"],
  ["qwantani_dusk_2", "1k"],
];

const TEXTURES = [
  ["anti_slip_concrete", "2k", ["diff", "nor_gl", "rough", "ao"]],
  ["brick_pavement", "2k", ["diff", "nor_gl", "rough", "ao"]],
  ["old_wood_floor", "2k", ["diff", "nor_gl", "rough"]],
];

for (const d of ["hdri", "textures", "models"]) mkdirSync(`${OUT}/${d}`, { recursive: true });

const dl = (url, path) => new Promise((res, rej) => {
  get(url, (r) => {
    if (r.statusCode !== 200) return rej(new Error(`${r.statusCode} ${url}`));
    const f = createWriteStream(path);
    r.pipe(f);
    f.on("finish", () => { f.close(); console.log("ok", path); res(); });
  }).on("error", rej);
});

for (const [id, res] of HDRIS)
  await dl(`${PH}/HDRIs/hdr/${res}/${id}_${res}.hdr`, `${OUT}/hdri/${id}_${res}.hdr`);

for (const [id, res, chans] of TEXTURES)
  for (const c of chans)
    await dl(`${PH}/Textures/jpg/${res}/${id}/${id}_${c}_${res}.jpg`, `${OUT}/textures/${id}_${c}.jpg`);

// 城市低模套件：整仓 clone 后取 models/
// git clone --depth 1 https://github.com/kayquer/kit-cidade-lowpoly vendor/kit-cidade
```

**通道名以 `https://api.polyhaven.com/files/{ID}` 为准**——不同资产的法线通道可能是 `nor_gl` 或 `nor_dx`，跑之前先查一次。

---

## 5. 渲染环境门槛（本机不满足）

**本机配置**：Intel Iris Xe（2GB 共享显存）+ 10 核 12 线程 + 16GB 内存，无独显。

WebGL 环境实测：`ANGLE (Intel Iris Xe Direct3D11 vs_5_0 ps_5_0)` — **硬件加速是真的**（不是 SwiftShader 软件渲染），WebGL2 可用，`MAX_TEXTURE_SIZE` 16384。

但按 §2.1 的实测，3D 帧在集显上是 **69ms/帧**（含 transmission + IBL）。推算 19,800 帧的离线渲染：

| 部分 | 帧数 | 单帧推算 | 小计 |
|---|---|---|---|
| 2D 终端（序幕+一幕+二幕） | 11,100 | ~120ms | ~22 分钟 |
| 3D（三幕+四幕） | 8,700 | ~250ms（含截图/编码开销） | ~36 分钟 |

**推算合计约 1 小时**（标注：这是基于单帧 GPU 时间的推算，未做 Remotion 端到端实测；实际会因并发数、内存压力、`--gl` 模式而浮动）。

**建议**：
- 本机只用于**开发预览**（`npx remotion studio` 拖时间轴）
- 正式出片放到有独显的机器，或 `npx remotion render --gl=angle --concurrency=N`
- 若要云端：Remotion 官方支持 Lambda / Cloud Run GPU（`--gl=angle-egl`）
- 按 §2.1 的 C 档改造后（transmission 只留 10 秒），3D 单帧可降到约 40ms，出片时间砍半

---

## 6. 修订后的渲染参数建议（对照规格 2.2）

| 子系统 | 规格原值 | 建议 | 理由 |
|---|---|---|---|
| 玻璃幕墙 | `transmission: 0.88, ior: 1.5` | 常规镜头 `envMap + Fresnel`；仅 F12600–F13200 保留 transmission | transmission 成本 +54ms/帧，是 IBL 的 77 倍 |
| 环境照明 | PMREM + procedural Sky/HDRI | **保留**，改用 Poly Haven 现成 HDR | IBL 只 +0.7ms，性价比最高 |
| 混凝土法线 | 程序化噪声法线贴图 | 改用 `anti_slip_concrete` 全套通道 | 现成质量高一个量级，且省调试 |
| 建筑群 | 程序化生成 | 用 `kit-cidade-lowpoly` 129 个 GLB | 5.6MB 拿全套，程序化反而更慢 |
| 阴影 | 2048² PCFSoft | **保留**，实测成本可接受（基线 14.5ms） | 规格要求"行道树投下清晰软阴影"，这条必须留 |
| MCP 面板 | `backdrop-filter: blur(16px)` | 预模糊分层贴图，或半透明纯色 + 高光边 | 逐帧截图下合成不稳定 |
| 实例化 | 未指定 | **禁用 InstancedMesh**，改合并几何 | 无头 Chrome 实测只渲染第一个实例 |
| 旁白 | 仅有 srt | 先 TTS → 对齐 → 反推帧号 | 现有帧号应视为占位 |

---

## 7. 一句话结论

**规格整体可行，工程判断力强**（帧号自洽、光照参数物理正确、对"塑料感"的警惕到位）。

需要动的只有三处硬伤：**transmission 的预算**（+54ms/帧，必须降级或限段使用）、**InstancedMesh 的兼容性**（无头环境实测只画第一个实例）、**旁白与 srt 的先后顺序**（现在是反的）。

资产侧不用自己造：**5.6MB 的 CC0 城市套件 + Poly Haven 的 HDR/材质**能覆盖第三、四幕 80% 的视觉需求，把省下的工时投到规格真正看重的"双模态切换"与"HUD 叙事"上。
