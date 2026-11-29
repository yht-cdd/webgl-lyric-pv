# 交接书 · HANDOFF

> 给接手这两个 PV 项目的 AI / 工程师。
> 读完本文你应该能立刻开工，不需要再问「之前做到哪了」。
> 更新：2026-11-29

---

## 0. 一句话状态

| 项目 | 状态 | 卡在哪 |
|---|---|---|
| **A ·《蝴蝶》洛天依 3D 歌词 PV** | **代码已跑通，画面已出，进入打磨阶段** | 6 个场景中 4 个已截图验证，S03/S06 未确认；画面质感待调 |
| **B ·《2050 人类基座模型》纪录片 PV** | **调研完成，未开工** | 等人类决策 3 个技术选型（见 §3） |

两个项目共用同一套方法论仓库。**先读 §1 的三份文档再动代码**，否则会重复踩已经踩过的坑。

---

## 1. 必读顺序（按优先级）

### 第一批：动手前必读（3 份，约 15 分钟）

| 文档 | 为什么必读 | 关键内容 |
|---|---|---|
| **`SKILL.md`** | 10 条硬规则，违反任何一条成片就退化成「静帧+切字幕」 | R1 音乐先行 / R3 一帧=f(t) / R4 镜头 2–6 秒 / R8 质感来自后处理 |
| **`references/11-webgl-benchmark.md`** | **本项目最大的三个坑都在这里**，不看会白干一天 | InstancedMesh 无头 Chrome 只渲染第一个实例；transmission 成本是 IBL 的 77 倍；ShaderMaterial 不自动做 sRGB |
| **`references/09-prompt-spec.md`** | 为什么蝴蝶从 14 镜改成 48 镜 | 「数值与方向分离」：自由度给审美，纪律给时间 |

### 第二批：做蝴蝶时按需查

| 文档 | 什么时候看 |
|---|---|
| `references/01-audio-analysis.md` | 要重跑/复核音频数据时（含 BPM 定案方法） |
| `references/08-multi-scene.md` | 改场景调度、加转场时 |
| `references/03-webgl-recipes.md` | 调水面/雨/雾/丁达尔/DOF/辉光质感时 |
| `references/02-shot-design.md` | 改分镜、加贯穿物时 |
| `references/05-aesthetic-rules.md` | 验收阶段 |
| `references/10-cc0-assets.md` | **做项目 B 必读**（要现成 HDR/材质/模型时） |

### 第三批：项目专属

| 文件 | 内容 |
|---|---|
| `cases/butterfly/蝴蝶PV设计方案_详细版.md` | **48 镜八层分镜表**，实现的唯一依据（74KB / 3 万字） |
| `cases/butterfly/工程设计方案_蝴蝶_实测校正版.md` | BPM 定案 + 六场景矩阵 + 技术规格 |
| `cases/butterfly/README.md` | 蝴蝶案例索引 + 四轮 BPM 检验结论 |
| `cases/butterfly/app/` | **可运行源码**（见 §2） |
| `specs/human-v1/补充方案_技术校验与CC0资产引用.md` | 项目 B 的全部调研结论 |

---

## 2. 项目 A：《蝴蝶》具体方案

### 2.1 时间基准（不可改，改了就返工）

```
BPM        = 120.00        ← 实测，不是方案原稿写的 131
1 beat     = 0.5000s       = 30 帧 @60fps
1 bar      = 2.0000s       = 120 帧 @60fps
第 n 小节起点 = (n − 1) × 2.000 秒
总时长     = 215.504s      = 107.75 bars = 12931 帧 @60
```

**为什么不是 131**：自相关在 83.8 / 122 / 130.4 都有峰，自动检测器容易锁到伪峰。131 与 120 差 9.2%，在 215.5 秒上会累积 **18 秒**相位漂移。定案依据：DP 拍点跟踪 120.00 / CV 0.82% / 命中率 5.82x（131 只有 4.88x）/ 最优相位 0.035s≈0（工程锚点特征）。

**三个容易搞错的时间点**：

| 时间 | 常被误认为 | 实际 |
|---|---|---|
| 57.314s | 副歌起点 | 导歌末尾**弱起**，鼓组在 **60.000s**（第 31 小节第 1 拍）才全开 |
| 167.0s | 全曲最高能量 | **最大跃升点 +13.4dB**；最高 RMS 在 **176.0s（−11.3dB）** |
| 121.0s | 普通段落点 | 全曲唯一瞬时冲击点（+7.4dB），碎裂动画必须卡这一帧 |

### 2.2 频段驱动权重（实测占比决定）

```
20–85Hz     9.7%   → 只做副歌地面涟漪，幅度 ≤0.8%
85–250Hz   22.4%
250–800Hz  33.3%   → ★ 文字出字的能量包络
800–2.5k   27.7%   → ★ 光尘 / 音柱 / 光翼张开
2.5–6k      5.6%
6–16k       1.2%   → 禁止用于任何主力效果
```

方案原稿写「用 2–6kHz 驱动光尘」是错的，已改 800–2.5k。

### 2.3 架构（三个决定，由 file:// 约束倒推）

作品要求 **双击 `dist/index.html` 在 Chrome 里就能跑**。这个约束倒推出三条架构决定，**不要改回去**：

| 约束 | 决定 | 代码位置 |
|---|---|---|
| `<script type="module">` 被拦截 | 打成**单个 IIFE**，不用 Vite | `build.mjs` esbuild `format:"iife"` |
| `fetch` 读本地文件被拦截 | 歌词内联成 `src/data/lyrics.txt`，esbuild `loader:{".txt":"text"}` | `src/ui.ts` 顶部 import |
| `createMediaElementSource()` 对本地音频抛同源错误 | **禁用 Web Audio AnalyserNode**，改离线特征表查表 | `src/core/features.ts` |

特征表：`src/data/features.json`，**120fps / 25861 帧 / 269.6KB**，6 频段 + rms + onset，Uint8 归一化后 base64。生成脚本 `D:\.AI视频模型\analysis\gen_features.py`（仓库外，需要时找人类要）。

顺带解决了确定性：查表让同一时刻永远同一数值。

### 2.4 六个场景的实现状态

| 场景 | 时间 | 源码 | 画面验证 | 已知问题 |
|---|---|---|---|---|
| S01 天空花海岛 | 0–34.86 | `scenes/s01.ts` | ✅ t=15/20/25 | 草叶比例偏大、风车叶片形状待优化 |
| S02 试卷迷宫/破茧 | 34.86–57.31 + 107.5–122.28 | `scenes/s02.ts` | ✅ t=45 | 试卷偏大遮挡严重；画面偏暗 |
| S03 天穹雨幕天台 | 57.31–87 | `scenes/s03.ts` | ❌ **未截图验证** | 雨/反射/光柱效果未知 |
| S04 星海琉璃穹顶 | 87–107.5 + 122.28–155 | `scenes/s04.ts` | ✅ t=95 | 彩带过乱遮挡舞台（已减到 5 条，待复查） |
| S05 晚霞结晶圣殿 | 155–201 | `scenes/s05.ts` | ✅ t=165 | 晶体过大挡画面；云暗部发蓝（应暖） |
| S06 立体水彩绘本 | 201–215.504 | `scenes/s06.ts` | ❌ **未截图验证** | 立体书机关效果未知 |

### 2.5 待办（按优先级）

**P0 必须先做**
1. 截图验证 **S03**（t=65 暴雨 / t=82 丁达尔光柱）和 **S06**（t=208 机关立起 / t=214 蝶落书页）
2. 修 S05 云暗部发蓝 → `makeClouds(..., shadowColor)` 传暖色（base.ts 已加参数，s05 调用处还没传）

**P1 质感打磨**
3. S05 晶体尺寸减半、外移到 r=55–125（现在挡满画面）
4. S02 试卷尺寸缩小 / 外移（现在糊满屏）
5. S04 彩带复查（已 5 条、半径 0.085、y 抬高到 8）
6. 全片 16:9 信箱化（现在跟随窗口比例，导出需要固定 1920×1080）

**P2 交付**
7. 按 `09-prompt-spec.md` §7 的 10 项自检逐条过
8. 用 `videoExport` 以 3fps 抽全片预览（647 帧），人工过一遍有没有黑帧/穿模

### 2.6 怎么跑

```bash
cd cases/butterfly/app
npm install                      # 只有 three + esbuild + typescript
# 音频就在本仓库里，复制过去即可（.gitignore 排除了 public/，所以没随源码走）
mkdir -p public/audio && cp ../audio/butterfly.mp3 public/audio/
npm run build                    # → dist/bundle.js (IIFE) + dist/index.html + dist/素材/butterfly.mp3
```

双击 `dist/index.html` 即可在 Chrome 里运行（这是设计目标，不需要服务器）。
需要服务器预览时用 `node build.mjs --serve` → http://127.0.0.1:5180

**调试时用导出接口锁定时间**（音频会漂，直接 seek 会误判）：

```js
document.getElementById('gate').classList.add('gone');
await window.videoExport.begin('pv', { fps: 60 });
await window.videoExport.frame(3900);   // 永远 = 65.000s
// 截图
```

诊断入口：`window.__dbg = { renderer, director, post, clock }`。

---

## 3. 项目 B：《2050》具体方案

规格书本身质量高（**五幕帧号全部自洽**，35×60=2100…合计 19800=330×60，我逐个核过）。但有 6 项要改，其中 **3 项需要人类决策后才能开工**：

| # | 待决策 | 选项 | 我的建议 |
|---|---|---|---|
| 1 | **transmission 玻璃** | A 全片假反射 / B 全片真 transmission / C 仅特写 10 秒 | **C**（实测 transmission +54.0ms/帧，是 IBL 的 77 倍） |
| 2 | **MCP 面板模糊** | A 预模糊分层贴图 / B 半透明纯色+高光边 | **A**（`backdrop-filter` 在逐帧截图下合成不稳定） |
| 3 | **旁白与 srt 顺序** | A 现有帧号直接用 / B TTS→对齐→反推帧号 | **B**（现在是反的，会导致所有依赖旁白的动效错位） |

已确定的技术红线：

- **禁用 `InstancedMesh`**（无头 Chrome 实测只渲染第一个实例，三角形计数却正常，极难发现）→ 用 `bakeInstances()` 合并几何，蝴蝶项目已验证有效
- **禁用 drei 的 `<Environment preset>`**（走 CDN，离线逐帧会失败）→ 用 Poly Haven 下载的 HDR
- **PMREM 只算一次**（首次 48.7ms / 重复 21.7ms，在 useFrame 里调 = 7500 帧白烧 163 秒）
- **建筑群改用现成模型**：`kayquer/kit-cidade-lowpoly`，CC0，129 个 GLB，整包 5.6MB

资产清单（全部直链已验证 HTTP 206）见 `references/10-cc0-assets.md` 和 `specs/human-v1/补充方案_技术校验与CC0资产引用.md` §3。

**渲染环境门槛**：本机是 Iris Xe 集显，3D 帧实测 69ms/帧。本机只适合 `remotion studio` 预览，正式出片需独显机器或云端（`--gl=angle-egl`）。

---

## 4. 硬约束清单（违反必返工）

| # | 约束 | 来源 |
|---|---|---|
| 1 | 蝴蝶 BPM = **120**，不是 131 | 四轮实测 |
| 2 | 一帧必须是 `f(t)` 纯函数，**禁止 `Math.random()`** | 导出确定性 |
| 3 | 随机数一律 `rnd(seed)` = `fract(sin(seed*12.9898)*43758.5453)` | 同上 |
| 4 | **禁用 `InstancedMesh`**（无头 Chrome） | 实测 |
| 5 | **禁用 Web Audio AnalyserNode**（file:// 同源） | 实测 |
| 6 | 后处理末尾**必须手动 linear→sRGB** | 实测（画面整体发暗） |
| 7 | 光照方向必须转 view space：`(viewMatrix * vec4(uLightDir,0)).xyz` | 实测（转角度就变暗） |
| 8 | 相机 y 必须 > 地形高度 + 0.4 | 实测（穿地纯黑） |
| 9 | 纸纹/材质噪声用**世界坐标**，不用物体 uv | 实测（大物体被拉伸到消失） |
| 10 | 全片不出现纯黑（最暗 `#1A1F2E`）、纯白（最亮 `#FFF4D8`） | 美术规则 |
| 11 | 不使用 air 频段（1.2%）做主力驱动 | 实测占比 |
| 12 | 转场期间不显示歌词 | 美术规则（文字是"纸上的东西"） |

---

## 5. 已验证的坑 · 速查表

| 症状 | 真因 | 修法 |
|---|---|---|
| 16000 实例只画 1 个，但 triangles 计数正常 | InstancedMesh 在无头 Chrome 实例变换失效 | `bakeInstances()` 合并几何 |
| 画面整体发暗，调 exposure 救不回 | ShaderMaterial 不做色彩空间转换 | 后处理末尾手动 sRGB |
| 转个角度就变暗 | 法线 view space、光方向 world space | `normalize((viewMatrix*vec4(L,0)).xyz)` |
| 画面纯黑但 HUD 正常 | 相机穿进地形 | 降振幅 / 抬机位 / `max(y, terrain+0.4)` |
| 大物体上纸纹消失 | 用物体 uv，被拉伸 | 改世界坐标 `vWP.xz*0.16` |
| `renderer.info.render.calls` 永远是 1 | 后处理第二次 render 重置了 info | `autoReset=false` + 手动 `reset()` |
| seek 后截图画面不对 | 音频在漂，截图时时间已过 | 用 `videoExport.frame(i)` 锁定 |
| 间奏时上一句歌词还挂着 | 淡出绑在「下一行开始」 | 改绑「最后一个字结束 +1.0s」 |
| BPM 检测给 130–136 | 自相关多峰歧义 | Ellis DP + 命中率对照 |
| 帧号 3fps 时时间算错 20 倍 | `begin` 的 fps 没传给 `frame` | 已修（`exportFps` 变量） |

---

## 6. 环境信息

| 项 | 值 |
|---|---|
| 工作目录 | `D:\.AI视频模型` |
| 蝴蝶源码 | `D:\.AI视频模型\butterfly-pv-app`（仓库副本在 `cases/butterfly/app/`） |
| 蝴蝶设计文档 | `D:\.AI动画设计\蝴蝶\` |
| 2050 交付物 | `D:\.AI视频模型\human-v1-pv\` |
| 方法论仓库 | `D:\.AI视频模型\repo-webgl-lyric-pv` → https://github.com/yht-cdd/webgl-lyric-pv |
| Skill 本地安装 | `D:\ClaudeCode\opencode\.agents\skills\webgl-lyric-pv` |
| Python | `C:\Users\abc\.hub\runtimes\python\python.exe`（有 numpy/matplotlib/PIL，**无 librosa**） |
| ffmpeg/ffprobe | `D:\.AI视频模型\bili-anthropos\video\node_modules\@remotion\compositor-win32-x64-msvc\` |
| GPU | Intel Iris Xe（集显，ANGLE Direct3D11，**硬件加速为真**，非 SwiftShader） |
| 预览端口 | 5180 |
| 磁盘 | C 盘紧张（清理过，见下），**临时文件请写 D 盘** |

**磁盘提醒**：C 盘一度只剩 30MB，已清理 Temp/npm 缓存约 2.9GB。`npm install` 建议加 `--cache D:\.npm-cache`。

---

## 7. 版权与红线

- 歌曲、歌词、原版 PV 版权归原作者。仓库内音频/视频**仅用于技术复现**，不构成分发授权。
- `specs/human-v1/` 引用的《壱雫空》题面来自 `Wendystar0628/AI-All-Round-Bench`，本仓库只提炼规格结构、未复制正文。
- CC0 资产可商用免署名，但建议在 README 注明来源。
- GitHub 推送：大文件必须走 **Git LFS**（普通 push 11MB 稳定 HTTP 408；Contents/Git Data API 在 15MB JSON 返回 400 malformed）。`.gitattributes` 已配 `cases/*/audio/*.mp3` 与 `cases/*/video/*.mp4`。

---

## 8. 下一步该做什么（如果我是你）

```
1. 读 SKILL.md（10 条硬规则）
2. 读 references/11-webgl-benchmark.md（五个坑，15 分钟，能省一天）
3. 跑起蝴蝶项目，用 videoExport.frame 截图 S03（t=65）和 S06（t=208）
   ← 这是当前唯一两个「不知道长什么样」的场景
4. 按 §2.5 的 P0→P1→P2 顺序打磨
5. 打磨完，把 §3 的三个待决策问题拿去问人类，再开项目 B
```

第 3 步是最该先做的：**两个场景没验证过，可能藏着和 S01 一样「跑起来了但画面不对」的问题**，越晚发现返工越大。
