# 10 · CC0 3D 资产调研方法与已验证清单

> 目标：为 WebGL PV 找**可直接程序化拉取**的 CC0 资产（HDR 环境贴图 / PBR 材质 / 3D 模型）。
> 本文含本次调研踩过的 API 坑、验证方法，以及一份实测可用的资产清单。

---

## 1. 结论先行

**GitHub 不是找 CC0 3D 资产的主战场。**

搜索 `PBR textures CC0` / `HDRI environment maps` / `3D models CC0 city` 得到的仓库，star 普遍在 1–172 之间，且多为"下载器"而非资产本体：

| 仓库 | Star | 实际形态 |
|---|---|---|
| Kimbatt/cc0-textures | 82 | **种子文件**列表，不能直接 HTTP 拉 |
| repalash/cc0textures-threejs | 25 | 加载器代码 |
| yuki-koyama/cc0assetsloader | 9 | Blender 插件 |
| mjurczyk/three-environment-shadows | 7 | 示例代码 |

真正的主力是 **Poly Haven**（一个站就是 999 HDRis + 873 Textures + 522 Models，全 CC0，有公开 API 和稳定直链）。

GitHub 的价值在**工具链**和**少数整包仓库**（如 5.6MB 的城市套件）。

---

## 2. Poly Haven API：三个坑

### 坑 1：资产类型参数

```
✅ https://api.polyhaven.com/assets?type=hdris
❌ https://api.polyhaven.com/assets?type=hdri      → "Must be: hdris/textures/models/all"
❌ https://api.polyhaven.com/hdris                  → HTTP 404
```

只有 `hdris` / `textures` / `models` / `all` 四个值。**音频不在 API 里**（`type=audio` 返回 Unsupported）。

### 坑 2：PowerShell 解析大 JSON 会截断

`assets?type=hdris` 返回 **1.05MB**。用 `curl | ConvertFrom-Json` 在 PowerShell 里会报 `Invalid JSON primitive`。

正确做法：**先落盘再用 Python 解析**：

```powershell
curl.exe -s --ssl-no-revoke -o hdris.json "https://api.polyhaven.com/assets?type=hdris"
```

### 坑 3：返回结构是 dict 不是 array

```python
data = json.load(open("hdris.json", encoding="utf-8"))
ids = list(data.keys())          # 999 个 ID
meta = data["urban_street_04"]   # {name, tags, resolution, date_added, ...}
```

---

## 3. 直链 URL 格式（全部实测验证）

### HDR 环境贴图

```
https://dl.polyhaven.org/file/ph-assets/HDRIs/{fmt}/{RES}/{ID}_{RES}.hdr
fmt ∈ hdr | exr | png | jpg        RES ∈ 1k | 2k | 4k | 8k | 16k
```

实测：`urban_street_04` 1k = **1.64MB**，2k = **6.54MB**，HTTP 206。

### PBR 材质贴图（单通道）

```
https://dl.polyhaven.org/file/ph-assets/Textures/{fmt}/{RES}/{ID}/{ID}_{CHANNEL}_{RES}.{EXT}
fmt ∈ jpg | png | exr      RES ∈ 1k | 2k | 4k | 8k
```

实测：`anti_slip_concrete` 1k diff jpg = **1035KB**，png = 5726KB。

注意路径里 **ID 出现两次**（目录 + 文件名），少一层就 404：

```
✅ .../Textures/jpg/1k/anti_slip_concrete/anti_slip_concrete_diff_1k.jpg
❌ .../Textures/jpg/1k/anti_slip_concrete_diff_1k.jpg                    → 404
```

**没有 zip 打包端点**（`Textures/zip/1k/xxx_1k.zip` 全部 404），要逐通道取。

### 权威通道名

通道名不统一（法线有 `nor_gl` 和 `nor_dx` 两种），**必须查 files 端点**：

```
https://api.polyhaven.com/files/{ID}
```

返回该资产所有「通道 × 分辨率 × 格式」的真实 URL 与 size。这是唯一可靠的来源。

常见通道：`diff`（漫反射）/ `nor_gl` `nor_dx`（法线）/ `rough`（粗糙度）/ `ao`（环境光遮蔽）/ `disp`（位移）/ `arm`（打包通道）/ `sub`（次表面）

---

## 4. 验证方法：Range 请求，不整包下载

调研阶段只需要知道"能不能下、多大"，不需要真的拉下来：

```python
import urllib.request

def probe(url):
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0",
        "Range": "bytes=0-1023",
    })
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            cr = r.headers.get("Content-Range") or ""
            total = cr.split("/")[-1] if "/" in cr else r.headers.get("Content-Length", "?")
            return r.status, int(total) if total.isdigit() else total
    except Exception as e:
        return "ERR", str(e)[:60]
```

**只支持 Range 的端点会返回 206**，不支持的返回 200。两者都算可用。

curl 等价写法：

```powershell
curl.exe -s -L -I -H "Range: bytes=0-1023" $url | Select-String 'HTTP/|content-range'
```

⚠️ **urllib 与 curl 行为可能不同**：本次 `api.polyhaven.com/hdris` 用 urllib 拿到 404，用 curl 拿到 200。遇到分歧以 curl 为准，或统一用 `assets?type=` 端点。

---

## 5. 已验证资产清单

### 5.1 HDR 环境贴图

| 用途 | 主选 ID | 备选 | 验证 |
|---|---|---|---|
| 白天城市街角 | `urban_street_04` | `modern_buildings`、`bethnal_green_entrance`、`braustuble_alley`、`bloem_hill_01` | 1k/2k 均 206 ✓ |
| 傍晚城市街景 | `modern_evening_street` | `evening_museum_courtyard` | ✓ |
| 室内工作室 | `poly_haven_studio` | `small_empty_room_1`、`studio_small_03`、`abandoned_games_room_01` | 1k 206 ✓ |
| 黄昏/日落外景 | `qwantani_dusk_2` | `cedar_bridge_sunset_2`、`belfast_sunset_puresky` | 1k 206 ✓ |
| 纯天空（远景） | `kloofendal_48d_partly_cloudy_puresky` | `belfast_sunset_puresky` | 1k 1.4MB ✓ |

库存量参考：city 类 54 个、street 类 58 个、sunset 38 个、room 36 个、office 8 个、indoor 仅 1 个（`indoor_pool`）。

### 5.2 PBR 材质

| 需求 | 主选 ID | 同类库存 |
|---|---|---|
| 清水混凝土 | `anti_slip_concrete` | concrete **156** 个 |
| 人行道地砖 | `brick_pavement` | pavement **80** 个 |
| 木地板/吧台 | `old_wood_floor` | wood_floor 4 个 |
| 粉刷墙面 | `blue_plaster_wall` | plaster **73** 个 |
| 沥青马路 | `asphalt_01` | asphalt **22** 个 |
| 砖墙 | `brick_4`、`brick_wall_04` | brick **111** 个 |
| 地砖 | `floor_tiles_02` | marble 17 个 |

**比程序化生成更划算**：现成贴图带 diff + normal + rough + ao 全套通道，程序化噪声做不出骨料颗粒与模板接缝，且省掉调参工时。

### 5.3 3D 模型

**Poly Haven Models（522 个）**，与街景/室内相关的类目实测命中：

| 关键词 | 数量 | 示例 ID |
|---|---|---|
| table | 50 | `ClassicConsole_01`、`CoffeeCart_01` |
| chair | 24 | `ArmChair_01`、`BarberShopChair_01` |
| furniture | 18 | `GothicCabinet_01` |
| shelf | 16 | — |
| cafe | 2 | `outdoor_table_chair_set_01`、**`standing_chalkboard_01`** |
| building | 5 | `modular_fire_escape`、`ladder_sectioned_01` |

**GitHub 整包：`kayquer/kit-cidade-lowpoly`** —— 本次最实用的发现

- **129 个 GLB，整包仅 5.6MB**，单文件 30–75KB
- CC0，全部 glTF/GLB，`GLTFLoader` 直接可用
- 分类齐全：

| 目录 | 数量 | 覆盖需求 |
|---|---|---|
| `mobiliario` 家具 | 20 | 室内桌椅柜 |
| `publicos` 公共设施 | 12 | 路灯、长椅、垃圾桶 |
| `ruas` 道路 | 12 | 人行道、斑马线、路缘 |
| `energia` 电力 | 11 | 电线杆、变压器 |
| `veiculos` 车辆 | 10 | 街景停车 |
| `terreno` 地形 | 9 | 地面模块 |
| `comercial` 商业 | 8 | 店铺外观、遮阳棚 |
| `vegetacao` 植被 | 7 | 行道树 |
| `residencial` 住宅 | 5 | 民居 |
| `parques` 公园 | 5 | 绿地设施 |
| `industrial` / `residuos` / `beira_rio` / `agua` | 4/4/6/16 | 厂区、河岸 |

获取方式：

```bash
git clone --depth 1 https://github.com/kayquer/kit-cidade-lowpoly vendor/kit-cidade
```

---

## 6. npm 内置资产（离线渲染首选）

| 包 | 体积 | 内容 | 为什么重要 |
|---|---|---|---|
| **`@pmndrs/assets`** | 13.14MB（tgz 实测） | `hdri/` `textures/` `normals/` `matcaps/` `fonts/` `models/`，资产以模块形式内联（`0000.webp.js` 这种） | **打进 bundle，完全不依赖网络** |
| `@pmndrs/env` | — | 浏览器内创建/编辑/预览 HDR（GitHub 172★） | 自定义 envMap |
| `@pmndrs/matcap` | — | MatCap 贴图 | 手绘感道具 |

用法：

```ts
import { studio_small_03 } from "@pmndrs/assets/hdri/studio_small_03";
```

⚠️ **`@react-three/drei` 的 `<Environment preset="city">` 会走 CDN 拉取**。离线逐帧渲染时，网络抖动 = 该帧失败。必须换成自己下载的 HDR + `useTexture`。

---

## 7. 下载脚本模板

```js
// scripts/fetch-assets.mjs
import { mkdirSync, createWriteStream } from "node:fs";
import { get } from "node:https";

const PH = "https://dl.polyhaven.org/file/ph-assets";
const OUT = "public/assets";

const HDRIS = [
  ["urban_street_04", "2k"],
  ["poly_haven_studio", "2k"],
  ["qwantani_dusk_2", "1k"],
];

const TEXTURES = [
  ["anti_slip_concrete", "2k", ["diff", "nor_gl", "rough", "ao"]],
  ["brick_pavement",     "2k", ["diff", "nor_gl", "rough", "ao"]],
  ["old_wood_floor",     "2k", ["diff", "nor_gl", "rough"]],
];

const dl = (url, path) => new Promise((res, rej) =>
  get(url, (r) => {
    if (r.statusCode !== 200) return rej(new Error(`${r.statusCode} ${url}`));
    const f = createWriteStream(path);
    r.pipe(f);
    f.on("finish", () => (f.close(), console.log("ok", path), res()));
  }).on("error", rej));

for (const [id, r] of HDRIS)
  await dl(`${PH}/HDRIs/hdr/${r}/${id}_${r}.hdr`, `${OUT}/hdri/${id}_${r}.hdr`);

for (const [id, r, chans] of TEXTURES)
  for (const c of chans)
    await dl(`${PH}/Textures/jpg/${r}/${id}/${id}_${c}_${r}.jpg`,
             `${OUT}/textures/${id}_${c}.jpg`);
```

**跑之前先用 `api.polyhaven.com/files/{ID}` 确认通道名**（`nor_gl` vs `nor_dx` 因资产而异）。

---

## 8. 选型决策表

| 需求 | 首选 | 次选 | 不要用 |
|---|---|---|---|
| 环境光/反射源 | Poly Haven HDR + PMREM | `@pmndrs/assets` 内联 | drei `preset`（走 CDN） |
| 墙面/地面材质 | Poly Haven Textures 全套通道 | ambientCG（直链需 JS 页面，程序化拉取不便） | 程序化噪声法线 |
| 城市建筑/街道 | `kit-cidade-lowpoly` 整包 | Poly Haven models 单品 | 从零程序化建模 |
| 家具道具 | Poly Haven models（chair/table） | kit-cidade `mobiliario` | Sketchfab（授权复杂） |
| 角色 | 需另找（本报告未覆盖） | — | — |

**ambientCG 说明**：官网 `https://ambientcg.com/a/v2/{Name}/download?...` 返回的是 **HTML 页面**而非文件（实测 12.4KB HTML），程序化下载需要解析页面或走浏览器。相比之下 Poly Haven 的直链是纯 HTTP 200/206，更适合脚本。

---

## 关联

- 性能基准方法：`11-webgl-benchmark.md`
- 程序化建模（何时仍需要）：`07-procedural-modeling.md`
- 质感配方：`03-webgl-recipes.md`
- 提示词规格：`09-prompt-spec.md`
