# 场景自检清单

每个场景组件交付前逐条过。**任何一条「否」都算未完成。**

---

## A. 时间与确定性

- [ ] `render(t)` 是纯函数，同一 `t` 永远同一帧
- [ ] 没有 `Math.random()`（用 `hash(seed)` / `mulberry32`）
- [ ] 没有累加状态（`pos += v*dt`），全部由 `t` 推导
- [ ] 雨/粒子的位移用预积分表或闭式函数
- [ ] `seek(任意时刻)` 后画面正确

## B. 水面

- [ ] 程序化法线（≥2 层哈希网格，非周期重复）
- [ ] 事件涟漪 8 槽环形缓冲
- [ ] Fresnel 影响透明度
- [ ] 距离雾 `1-exp(-(d/far)²)`
- [ ] **移除水面后画面亮度下降 >15%**
- [ ] 倒影是镜像粒子（`uMirror=-1`）且 `renderOrder` 正确

## C. 雨

- [ ] 至少 3 个深度层的线宽/速度/透明度差异
- [ ] 顶点着色器计算位置（无 CPU 逐粒子循环）
- [ ] 首尾淡出（避免循环点闪现）
- [ ] 尾端比头端亮
- [ ] 倾角 >0（4° 左右）
- [ ] 落水写入涟漪槽
- [ ] 密度用 `step()` 而非 alpha 缩放

## D. 雾与大气

- [ ] 三层雾（低空 fbm / 距离 / 云）
- [ ] 雾参与 alpha，不只混 RGB
- [ ] 雾色从天空取样偏移，不手填
- [ ] 天空球 `depthWrite:false` + `renderOrder:-10`

## E. 光

- [ ] 丁达尔是屏幕空间（不是硬贴白色梯形）
- [ ] 角度频率互质
- [ ] 只用 `+=` 加光
- [ ] `uRays ≤ 1.2`
- [ ] 先有雾再有光

## F. 后处理

- [ ] 顺序：Render → DOF → Bloom → Final → Output
- [ ] DOF 用独立 depthRT 线性化
- [ ] `bloom.threshold ≥ 0.2`（有加色粒子时）
- [ ] final 有 shoulder 压缩
- [ ] `HalfFloatType` + `samples ≥ 2`

## G. 性能

- [ ] 像素比 ≤ `min(dpr, 1.25)`
- [ ] 帧时 EMA > 27ms 时降分辨率（不降帧率）
- [ ] 粒子总数 ≤ 8000
- [ ] drawcall ≤ 120
- [ ] 1080p 单帧 < 16.6ms

## H. 视觉

- [ ] 没有整片白帧（过曝）
- [ ] 主体在任意镜头内可见
- [ ] 文字可读（≥5% 帧高）
- [ ] 4 个视角出过图（几何类）
- [ ] 情绪判据：这一镜让人「想躲进去」

---

## 快速诊断命令

```bash
# 出 4 个关键时间点的帧
for t in 12 50 85 210; do
  ffmpeg -ss $t -i out.mp4 -frames:v 1 "chk_$t.png" -y
done

# 逐帧差异（判断动态是否足够）
ffmpeg -i out.mp4 -vf "select='gt(scene,0.003)',showinfo" -f null - 2>&1 | grep showinfo | head

# 抽音轨回测卡点
ffmpeg -i out.mp4 -vn -ac 1 -ar 32000 -y back.wav
```
