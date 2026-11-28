# webgl-lyric-pv

用 Three.js / WebGL 制作音乐动态歌词 PV 的**完整方法论 + 可安装 Skill + 两个实战案例**。

从「一首歌」到「一支作品级 3D 歌词 PV」：音频实测 → 情绪校准 → 分镜 → WebGL 质感 → 多场景调度 → 验收。

所有画面由代码生成，无视频、无位图序列、无外部 3D 模型。一帧是时间 `t` 的纯函数。

---

## 这是什么

| 组成 | 位置 | 说明 |
|---|---|---|
| **Skill** | `SKILL.md` + `references/` + `templates/` | 可安装到 Claude Code / Codex / OpenCode |
| **配方库** | `recipes/` | 水面/雨/雾/丁达尔/景深/辉光/字体，含可直接复制的 GLSL |
| **案例 A** | `cases/umbrella/` | 《Umbrella》Ember Island & Matte Remix：4 版方案 + 4 张图表 + 全部分析脚本 |
| **案例 B** | `cases/yuuai/` | 《雨爱》杨丞琳：实测校正版工程提示词 + 分析数据 |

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

## 两个案例证明了什么

同一个方法论，用在两首完全不同的歌上，都测出了**原方案没测到的东西**：

| 项目 | 原方案以为 | 实测 |
|---|---|---|
| Umbrella 时长 | 04:51.43 | **04:45.68** |
| Umbrella BPM | 140 | **79.0**（double-time 158） |
| Umbrella Drop | 102.86s / 236.57s | **79.45s / 200.65s**，且**两段都无歌词** |
| 雨爱 时长 | 04:24 | **04:20.48** |
| 雨爱 BPM | 72–74 | **79.0** |
| 雨爱「副歌爆发」 | 0:51 | **0:40**（鼓组进入，不是人声） |
| 雨爱「2:04 乐器瞬间抽离」 | 存在 | **不存在**（全曲动态范围只有 2dB） |

最后一条最有价值：原方案想用「音乐变安静」来表现抽离，实测发现音乐根本没变安静——只能改用**画面收缩**。这一条如果没测，整段会做成和音乐对抗的画面。

两首歌的 BPM 恰好都是 79，bar 长度、帧数换算可以共用一套参数。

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
│  └─ 08-multi-scene.md          多场景调度（3 个空间以上必读）
├─ templates/
│  ├─ analyze_audio.py           可跑：numpy 版音频分析
│  ├─ shot-table.md              分镜表模板
│  └─ scene-gate.md              场景自检 8 组
├─ recipes/                      质感配方（含可复制的 GLSL）
│  ├─ 01~08-*.md
│  └─ code/
└─ cases/
   ├─ umbrella/                  方案 v2–v5 + 图表 + 数据 + 脚本
   └─ yuuai/                     工程提示词 + 分析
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

---

## 案例音频与歌词

两个案例的**完整源音频与 LRC 已随仓库提供**，可直接复现全部分析：

| 案例 | 音频 | LRC | 时长 |
|---|---|---|---|
| Umbrella | `cases/umbrella/audio/umbrella.mp3`（MP3 320kbps / 10.9MB） | `cases/umbrella/lyrics/umbrella.lrc`（行级）、`umbrella_enhanced.lrc`（逐字） | 285.68s |
| 雨爱 | `cases/yuuai/audio/yuuai.mp3`（MP3 320kbps / 9.94MB） | `cases/yuuai/雨爱 - 杨丞琳.lrc`（行级） | 260.48s |

重新跑分析：

```bash
# 1) 转单声道 32kHz
ffmpeg -i cases/umbrella/audio/umbrella.mp3 -ac 1 -ar 32000 -c:a pcm_s16le cases/umbrella/umbrella_32k_mono.wav

# 2) 跑分析
python templates/analyze_audio.py cases/umbrella/umbrella_32k_mono.wav cases/umbrella/data
```

已预计算的数据文件（`envelope_60fps.json`、`structure_final.json`、`bpm_v2.json`）在 `cases/*/data/` 与 `cases/yuuai/analysis/`，不必重跑也能直接用。

---

## 免责

案例中的歌曲版权归原作者及词曲版权方所有。本仓库仅包含分析方法、实测数据与工程方案，不含音频文件。
