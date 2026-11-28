# 07 · 代码程序化建模

**不用 Blender。** 所有几何由 Three.js 代码生成：可 diff、可调参、无外部资产、任意分辨率。

---

## 1. 原则

| 原则 | 说明 |
|---|---|
| 只生成代码，不生成网格文件 | 像 `img2threejs` 那样：「reconstruction-by-code, not photogrammetry, mesh extraction」 |
| 参数化优先 | 骨数、曲率、褶皱全部是变量，改一个数字就变形 |
| spec 先行 | 建模决策写进可读的表，不要只存在于代码里 |
| 四视角验收 | 单视角不是证据，非平面形体 ≥2 个角度成立 |
| 纯函数 | 几何只由参数决定，不含随机状态 |

---

## 2. 几何选择速查

| 形状 | 用什么 | 注意 |
|---|---|---|
| 弧线/骨架 | `CatmullRomCurve3` → `TubeGeometry` | 不要用旋转对齐 |
| 旋转体（伞面、碗、灯罩） | `LatheGeometry` | 轮廓点从下到上 |
| 参数曲面（布、膜） | 自定义 `ParametricGeometry` | 法线要重算 |
| 规则阵列 | `InstancedMesh` | 矩阵一次性写入 |
| 碎裂 | 预切好的 `BufferGeometry` + 顶点位移 | 不要运行时做布尔 |
| 线框 | `LineSegments` + 自定义 shader | 比 `wireframe:true` 可控 |

---

## 3. 连接图（写代码之前）

照搬 Blender 建模的纪律：**先把接缝列出来**，否则零件会「看起来炸开」。

```
Connector Map: umbrella
  骨[i].tip        ↔ 伞面.edge[i]       overlap ≥ 0.02 (世界单位)
  骨[i].base       ↔ 中心毂.surface     贴合
  伞面.rim         ↔ 骨[i].tip          半径一致
  中心毂.axis      ↔ 握柄.top           重合
```

写成注释块放在组件文件顶部，或单独一个 `connectors.ts`。

**关键**：重叠量用世界单位，不用像素；5mm 级别的缝在特写下可见。

### 参数化伞（示例骨架）

```ts
const R = 1.2;                     // 伞面半径
const BONES = 8;                   // 骨数（必须是变量）
const SEG = 24;                    // 伞面径向细分

// 骨：从中心到边缘的弧，用曲线而非旋转
function makeBone(i: number) {
  const a = (i / BONES) * Math.PI * 2;
  const pts = [
    new THREE.Vector3(0, 0.05, 0),
    new THREE.Vector3(R * 0.45, R * 0.22, 0),
    new THREE.Vector3(R * 0.85, R * 0.12, 0),
    new THREE.Vector3(R, -0.02, 0),
  ].map(p => p.applyAxisAngle(new THREE.Vector3(0, 1, 0), a));
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 24, 0.008, 6, false);
}

// 面：参数曲面，半径随角度起伏（伞褶）
function makeCanopy() {
  const geo = new THREE.ParametricGeometry((u, v, target) => {
    const a = u * Math.PI * 2;
    const r = v * R;
    const pleat = 1 + 0.03 * Math.cos(a * BONES);   // 褶皱由骨数决定
    const y = Math.sin(v * Math.PI * 0.5) * 0.22 * pleat;
    target.set(Math.cos(a) * r * pleat, y, Math.sin(a) * r * pleat);
  }, SEG, 12);
  geo.computeVertexNormals();
  return geo;
}
```

改 `BONES = 12`，骨和褶同时变——这就是参数化的意义。

---

## 4. 四视角 gate

每个几何版本出 4 张图（0/90/180/270°），否则「背面穿模」「骨没接到面」这类问题看不见。

```ts
const angles = [0, 90, 180, 270];
for (const deg of angles) {
  camera.position.setFromSphericalCoords(dist, Math.PI / 3, (deg * Math.PI) / 180);
  camera.lookAt(center);
  renderer.render(scene, camera);
  saveCanvas(`gate_${deg}.png`);
}
```

检查：

- [ ] 4 个角度轮廓都成立（没有「从背面看是一张纸」）
- [ ] 骨与面在 4 个角度都接触
- [ ] 没有背面剔除导致的黑洞
- [ ] 比例与连接图一致

---

## 5. 几何验收函数（写成代码，不靠肉眼）

```ts
function validateUmbrella(root: THREE.Object3D) {
  const issues: string[] = [];
  const bones = root.children.filter(o => o.userData.kind === 'bone');
  const canopy = root.getObjectByName('canopy');

  if (bones.length < 6) issues.push(`骨数过少: ${bones.length}`);

  // 每个骨尖端到伞面边缘的距离
  for (const b of bones) {
    const tip = b.userData.tip as THREE.Vector3;
    const d = distanceToCanopyEdge(canopy, tip);
    if (d > 0.02) issues.push(`骨 ${b.name} 与伞面间隙 ${d.toFixed(3)}`);
  }

  // 法线朝向：伞面法线应朝外（y > 0）
  const n = canopy.geometry.attributes.normal;
  let wrong = 0;
  for (let i = 0; i < n.count; i++) if (n.getY(i) < -0.1) wrong++;
  if (wrong > n.count * 0.02) issues.push(`法线反向 ${wrong}/${n.count}`);

  return issues;
}
```

验收不过就阻塞，不进入渲染。

---

## 6. 什么时候才考虑外部模型（GLTF）

只有三个条件同时成立：

1. 需要「镜头贴着物体表面滑行」的极端特写
2. 参数化几何做不出（如有机曲面、扫描级细节）
3. 团队里有人能维护建模资产

否则一律用代码几何。理由：

| 对比 | 代码几何 | GLTF |
|---|---|---|
| 版本控制 | 可 diff | 二进制，不可读 |
| 调参 | 改数字 | 回 Blender 重导 |
| 分辨率 | 任意 | 固定拓扑 |
| 加载 | 无 IO | 体积 + 解析 |
| 与 shader 联动 | 顶点属性随意扩展 | 受限 |

---

## 7. 自检

- [ ] 所有尺寸是变量，没有一个魔法数字
- [ ] 连接图写在文件里
- [ ] 4 个角度出过图
- [ ] `validate*()` 返回空数组
- [ ] 没有 `Math.random()`
- [ ] 改骨数/曲率后无需改其他代码
