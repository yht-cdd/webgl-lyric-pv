# webgl-lyric-pv

> **接手本项目请先读 [`HANDOFF.md`](HANDOFF.md)** —— 当前状态、必读顺序、硬约束清单、待办优先级都在那里。

用 Three.js / WebGL 制作音乐动态歌词 PV 的**完整方法论 + 可安装 Skill + 三个实战案例 + 提示词规格标准**。

从「一首歌」到「一支作品级 3D 歌词 PV」：音频实测 → 情绪校准 → 分镜 → WebGL 质感 → 多场景调度 → 验收。

所有画面由代码生成，无视频、无位图序列、无外部 3D 模型。一帧是时间 `t` 的纯函数。

仓库同时收录三份**工程方法论文档**：`09` 提示词该写多细（八层分镜标准）、`10` CC0 资产怎么找与验证、`11` WebGL 性能怎么测（含五个实测踩坑）。

---

## 这是什么

| 组成 | 位置 | 说明 |
|---|---|---|
| **Skill** | `SKILL.md` + `references/` + `templates/` | 可安装到 Claude Code / Codex / OpenCode |
| **配方库** | `recipes/` | 水面/雨/雾/丁达尔/景深/辉光/字体，含可直接复制的 GLSL |
| **案例 A** | `cases/umbrella/` | 《Umbrella》Ember Island & Matte Remix：4 版方案 + 4 张图表 + 全部分析脚本 |
| **案例 B** | `cases/yuuai/` | 《雨爱》杨丞琳：实测校正版工程提示词 + 分析数据 |
| **案例 C** | `cases/butterfly/` | 《蝴蝶》洛天依：**48 镜八层完整规格** + 四轮 BPM 定案 + 逐字 LRC + 源音频 |
| **规格范例** | `specs/human-v1/` | 非歌词类：《2050 人类基座模型》纪录片 PV 的技术校验 + CC0 资产清单 + 基准脚本 |

两个案例都不是「好看的截图」，是**实测数据 + 可复现脚本 + 分镜表 + 验收标准**。

---

## 安装为 Skill

```bash
git clone https://github.com/yht-cdd/webgl-lyric-pv.git
cp -r webgl-lyric-pv ~/.claude/skills/webgl-lyric-pv     # Claude Code
cp -r webgl-lyric-pv ~/.config/opencode/skills/          # OpenCode
```

或直接把 `SKILL.md` 贴进你的 agent 系统提示。

触发词：「给这首歌做 3D 动态歌词」「做一支 WebGL 音乐可视化」「歌词跟着音乐动」。

---

## 十条硬规则

违反任何一条，成片都会退化成「静帧 + 切字幕」。

| # | 规则 | 一句话 |
|---|---|---|
| R1 | 音乐先行 | 网格残差 ≤15ms 之前不分镜 |
| R2 | 情绪先于视觉 | 先查这首歌在讲什么，再定视觉 |
| R3 | 一帧 = f(t) | 禁止 `Math.random()` 与累加状态 |
| R4 | 镜头 2–6 秒 | 20 秒一镜必然被看成静帧 |
| R5 | 每镜只讲一个动效 | 一种手法全片只当一次主角 |
| R6 | 落定必须呼吸 | 关键信息 hold ≥1s |
| R7 | 卡点管时机不管幅度 | 全画面冲击全片 ≤3 处 |
| R8 | 质感来自后处理 | 不是模型精度 |
| R9 | 门控式验收 | 失败即阻塞 |
| R10 | 交付前独立终检 | 制作者对自己有确认偏差 |

完整版见 `SKILL.md`。

---

## 三个案例证明了什么

同一个方法论，用在三首完全不同的歌上，每次都测出**原方案没测到的东西**：

| 项目 | 原方案以为 | 实测 |
|---|---|---|
| Umbrella 时长 | 04:51.43 | **04:45.68** |
| Umbrella BPM | 140 | **79.0**（double-time 158） |
| Umbrella Drop | 102.86s / 236.57s | **79.45s / 200.65s**，且**两段都无歌词** |
| 雨爱 时长 | 04:24 | **04:20.48** |
| 雨爱 BPM | 72–74 | **79.0** |
| 雨爱「副歌爆发」 | 0:51 | **0:40**（鼓组进入，不是人声） |
| 雨爱「2:04 乐器瞬间抽离」 | 存在 | **不存在**（全曲动态范围只有 2dB） |
| 蝴蝶 BPM | **131** | **120.00** |
| 蝴蝶「走吧 57.31 = 副歌起点」 | 副歌起点 | **导歌末尾弱起**，鼓组在 60.000s（第 31 小节第 1 拍）才全开 |
| 蝴蝶「167s = 全曲最高能量」 | 最高能量 | 167s 是**最大跃升点 +13.4dB**，最高 RMS 在 **176s** |
| 蝴蝶「用 2–6kHz 驱动光尘」 | 可行 | 该频段只占 **5.6%**，改用 800–2500Hz（27.7%） |

雨爱那条最有价值：原方案想用「音乐变安静」表现抽离，实测发现音乐根本没变安静——只能改用**画面收缩**。没测就会做成和音乐对抗的画面。

蝴蝶那条代价最大：**131 与 120 差 9.2%，在 215.5 秒上会累积 18 秒相位漂移**，整条时间轴会彻底错位。三首歌三套参数，Umbrella 79 / 雨爱 79 / 蝴蝶 120，**不能复用**。

---

## 结构

```
webgl-lyric-pv/
├─ SKILL.md                      Skill 入口：10 条硬规则 + 工作流
├─ references/
│  ├─ 01-audio-analysis.md       网格拟合、鼓点三分类、结构表、渲后回测
│  ├─ 02-shot-design.md          贯穿物、形状接力、镜头密度、六种文字手法
│  ├─ 03-webgl-recipes.md        水面/雨/雾/丁达尔/DOF/辉光/字体
│  ├─ 04-emotion.md              调研清单、情绪三词、观众测试
│  ├─ 05-aesthetic-rules.md      R/Q/S/C/P 判例 + 量化验收总表
│  ├─ 06-review.md               分阶段 gate、独立终检、假通过识别
│  ├─ 07-procedural-modeling.md  代码建模（无 Blender）
│  ├─ 08-multi-scene.md          多场景调度（3 个空间以上必读）
│  ├─ 09-prompt-spec.md          提示词规格标准：八层分镜 / 数值与方向分离 / 九章结构
│  ├─ 10-cc0-assets.md           CC0 资产调研：Poly Haven API 与直链 / 已验证清单
│  └─ 11-webgl-benchmark.md      WebGL 性能基准：三档对照法 + 五个实测坑
├─ templates/
│  ├─ analyze_audio.py           可跑：numpy 版音频分析
│  ├─ shot-table.md              分镜表模板
│  └─ scene-gate.md              场景自检 8 组
├─ recipes/                      质感配方（含可复制的 GLSL）
│  ├─ 01~08-*.md
│  └─ code/
├─ cases/
│  ├─ umbrella/                  方案 v2–v5 + 图表 + 数据 + 脚本 + 音频 + 歌词
│  ├─ yuuai/                    工程提示词 + 分析 + 音频 + 逐字 LRC
│  └─ butterfly/                48 镜规格 + BPM 定案四轮记录 + 拍点 + 音频 + 歌词
└─ specs/
   └─ human-v1/                  非歌词类范例：纪录片 PV 技术校验 + 基准脚本
      ├─ 补充方案_技术校验与CC0资产引用.md
      └─ tools/bench-materials.ts, bench-ibl.ts
```

---

## 快速上手

```bash
# 1. 准备音频
ffmpeg -i song.mp3 -ac 1 -ar 32000 -c:a pcm_s16le analysis.wav

# 2. 跑分析（只需 numpy）
python templates/analyze_audio.py analysis.wav out/

# 3. 看输出
#    bpm_structure.json  → BPM / 边界 / 频段占比
#    envelope_60fps.json → 逐帧包络，直接喂给渲染
#    hits.json           → kick / snare / hihat 命中
```

然后按 `references/01 → 02 → 03` 顺序推进。

---

## 常见错误

| 错误 | 症状 | 正确做法 |
|---|---|---|
| 用 `Reflector` 做水面但倒影不重要 | 掉帧 | 程序化法线 + Fresnel + 镜像粒子假倒影 |
| 雨用单层同速 InstancedMesh | 像贴图 | 相位表 + 5 重衰减 + 3 层视差 |
| `bloom.threshold < 0.1` | 整片发白 | 提到 0.22+，加 shoulder 压缩 |
| 每拍都触发全画面冲击 | 廉价、抖 | 全片 ≤3 处 |
| 歌词底部字幕条 | 像 MV 字幕 | 沿结构排 / 被物理事件加工 / 成为物体本身 |
| 20 秒一镜 | 静帧感 | 2–6 秒一镜 |
| `Math.random()` | 导出不可复现 | `hash(seed)` |
| 用高频驱动主力效 | 几乎没反应 | 先测频段占比 |
| 赛博/碎裂/霓虹套在任何歌上 | 情绪错位 | 先做情绪校准 |
| **`transmission` 大面积使用** | 帧时间 +54ms（是 IBL 的 77 倍） | 常规镜头 CubeMap+Fresnel 假反射，仅特写启用 |
| **`InstancedMesh` 在无头 Chrome** | **只渲染第一个实例**，但 triangles 计数正常 | 合并几何（bake）；需逐帧改变换的用独立 Mesh |
| **ShaderMaterial 不做色彩空间转换** | 整片发暗，调 exposure 救不回 | 后处理末尾手动 linear→sRGB |
| **光方向用 world space、法线用 view space** | 转个角度就变暗 | `L = normalize((viewMatrix * vec4(uLightDir,0)).xyz)` |
| **file:// 下用 AnalyserNode** | `createMediaElementSource` 抛同源错误 | 离线预计算特征表，运行时查表插值 |
| **`backdrop-filter: blur()` 逐帧渲染** | 面板背景不模糊或整块变黑 | 预模糊分层贴图，或半透明纯色+高光边 |
| **相机 y 低于地形起伏** | 画面纯黑（HUD 正常） | 降振幅 / 抬机位 / `y = max(y, terrain(x,z)+0.4)` |
| **PMREM 在 useFrame 里重建** | 每帧多 21.7ms | 挂载时 `useMemo` 一次生成并缓存 |

---

## 案例音频与歌词

三个案例的**完整源音频与 LRC 已随仓库提供**（Git LFS），可直接复现全部分析：

| 案例 | 音频 | LRC | 时长 |
|---|---|---|---|
| Umbrella | `cases/umbrella/audio/umbrella.mp3`（10.9MB） | `lyrics/umbrella.lrc`（行级）、`umbrella_enhanced.lrc`（逐字） | 285.68s |
| 雨爱 | `cases/yuuai/audio/yuuai.mp3`（9.94MB） | `雨爱_enhanced.lrc`（逐字）、`雨爱 - 杨丞琳.lrc`（行级） | 260.48s |
| 蝴蝶 | `cases/butterfly/audio/butterfly.mp3`（4.93MB） | `蝴蝶_enhanced.lrc`（逐字，`[bpm]` 已校正为 120.00） | 215.504s |

蝴蝶另附 `video/` 两件套：原版参考 PV（17.4MB）与场景样片（5.5MB），同样走 LFS。

**clone 需要装 git-lfs**；不装 LFS 时音频/视频是指针文件，直接点 raw 链接下载不受影响：

```
https://github.com/yht-cdd/webgl-lyric-pv/raw/main/cases/butterfly/audio/butterfly.mp3
```

重新跑分析：

```bash
# 1) 转单声道（蝴蝶用 24kHz 以便 120fps 特征表整除）
ffmpeg -i cases/butterfly/audio/butterfly.mp3 -ac 1 -ar 24000 -c:a pcm_s16le bwav.wav

# 2) 跑分析
python templates/analyze_audio.py bwav.wav cases/butterfly/data
```

已预计算的数据文件在 `cases/*/data/` 与 `cases/*/analysis/`，不必重跑也能直接用。蝴蝶的 `analysis/envelope_60fps.json` 可直接作为运行时特征表雏形。

---

## 免责

案例中的歌曲、歌词、原版 PV 版权归原作者及词曲版权方所有。仓库内音频与视频**仅用于技术研究与时间轴对齐复现**，不构成对原作品的分发授权。若权利人要求下架，请告知删除。

`specs/human-v1/` 引用的《壱雫空》题面来自 `Wendystar0628/AI-All-Round-Bench`，本仓库只提炼其规格结构、未复制题面正文。
