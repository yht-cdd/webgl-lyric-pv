// 自然雨滴（顶点，LineSegments）
// 依赖：外部把「速度对时间的积分」预计算成表 rainPhase[TOTAL_FRAMES]
//
// 每滴雨 = 2 个顶点，attribute aEnd = 0 / 1（线的两端）
//
// uniforms:
//   uPhase    float   查表得到的积分相位（保证 seek 确定性）
//   uLen      float   雨丝长度 0.9（Verse）/ 1.2（Chorus）/ 1.8（DROP）
//   uDensity  float   0.35–1.0
//   uCollapse float   0 = 正常下落，1 = 向中心坍缩
//   uJitter   float   0–0.06 抖动
//   uTime     float
//   uDirSign  float   1 = 向下，-1 = 向上
//   uAlpha    float   0.35–0.95
//   uCenter   vec3    坍缩/上升的中心

attribute vec4 aSeed;   // xy=平面位置 z=初始相位 w=随机权重
attribute vec2 aRand;   // x=可见性阈值
attribute float aEnd;

varying float vA;

void main() {
  float vis = step(aRand.x, uDensity);

  float rate = 0.5 * (0.75 + 0.5 * aSeed.w);
  float f = fract(aSeed.z - uPhase * rate);

  vec3 pos = vec3((aSeed.x - 0.5) * 56.0, f * 20.0, (aSeed.y - 0.72) * 62.0);

  float jt = uTime * 37.0 + aSeed.w * 100.0 + aSeed.x * 40.0;
  pos += vec3(sin(jt), sin(jt * 1.31 + 1.0), cos(jt * 0.93)) * uJitter;

  // 4° 微风倾角，垂直雨会显得假
  vec3 dir = normalize(vec3(0.07, -1.0, 0.02));
  vec3 toC = uCenter - pos;
  float dc = length(toC) + 1e-3;
  vec3 cdir = toC / dc;
  vec3 d2 = normalize(mix(dir * uDirSign, cdir, uCollapse));
  pos = mix(pos, uCenter + (pos - uCenter) * (1.0 - 0.992 * uCollapse), uCollapse);

  float len = uLen * (0.4 + aSeed.w * 0.9);
  vec3 p = pos + d2 * len * (aEnd - 0.5);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float dd = -mv.z;
  float edge = smoothstep(0.0, 0.05, f) * smoothstep(1.0, 0.93, f);
  vA = uAlpha * vis
     * (0.12 + 0.88 * aEnd)
     * exp(-max(dd - 5.0, 0.0) * 0.02)
     * (0.45 + 0.55 * aSeed.w)
     * mix(edge, 1.0, uCollapse);
}
