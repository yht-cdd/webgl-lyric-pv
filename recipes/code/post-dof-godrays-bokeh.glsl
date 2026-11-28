// ============================================================
// 后处理三件套：DOF / God Rays / Bokeh
// 依赖：hash.glsl 的 h21
// ============================================================

// ---------- ① 深度线性化 ----------
// uniforms: tDepth, uNear, uFar
varying vec2 vUv;

// depthCopyFrag
void mainDepthCopy() {
  float d = texture2D(tDepth, vUv).x;
  float z = d > 0.9999
    ? 1000.0
    : 2.0 * uNear * uFar / ((uFar + uNear) - (d * 2.0 - 1.0) * (uFar - uNear));
  gl_FragColor = vec4(z, z, z, 1.0);
}

// ---------- ② 景深 ----------
// uniforms: tDiffuse, tDepth(线性化后), uTexel, uFocus, uAperture,
//           uMaxBlur(16–32), uFarCoc(1–4)
float coc(vec2 uv) {
  float z = texture2D(tDepth, uv).x;
  if (z > 500.0) return uFarCoc;
  return clamp(abs(z - uFocus) / z * uAperture, 0.0, uMaxBlur);
}

void mainDof() {
  float c = coc(vUv);
  if (c < 0.5) { gl_FragColor = texture2D(tDiffuse, vUv); return; }

  vec3 acc = vec3(0.0);
  float ws = 0.0;
  for (int i = 0; i < 20; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 20.0) * c;
    float a = fi * 2.39996;                      // 黄金角，避免采样纹
    vec2 suv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
    float cs = coc(suv);
    float w = mix(0.08, 1.0, step(r, cs + 1.0)); // 防止前景糊到背景
    acc += texture2D(tDiffuse, suv).rgb * w;
    ws += w;
  }
  gl_FragColor = vec4(acc / ws, 1.0);
}

// ---------- ③ 丁达尔光（屏幕空间） ----------
// uniforms: uRayPos(vec2 0–1), uRays(0–1.5), uRayColor, uTime, uAspect
// 用法：在最终合成里 col += godRays(...)
vec3 godRays(vec2 uv) {
  vec2 rp = (uv - uRayPos) * vec2(uAspect, 1.0);
  float rr = length(rp);
  float ang = atan(rp.y, rp.x);

  // 四个互质频率，避免花瓣状重复
  float n = 0.50 * sin(ang * 17.0 + uTime * 0.15)
          + 0.35 * sin(ang * 41.0 - uTime * 0.23 + 1.3)
          + 0.25 * sin(ang * 7.0 + uTime * 0.07)
          + 0.20 * sin(ang * 93.0 + uTime * 0.30);

  float ray = pow(clamp(n * 0.5 + 0.55, 0.0, 1.0), 2.2);
  vec3 c = vec3(0.0);
  c += uRayColor * ray * exp(-rr * 1.6) * uRays * 0.5;
  c += uRayColor * exp(-rr * rr * 45.0) * uRays * 0.55;
  return c;
}

// ---------- ④ 散景光斑（顶点 + 片元） ----------
// uniforms: uScale, uTime, uAlpha, uShrink, uFlow, uMirror(-1=倒影),
//           uSizeMul, uAudio, uPhase, uSoft(0=硬边 1=柔光), uColA, uColB, uCenter
// attribute: aSeed(xyzw), aKind(0/1 双色), aSize

// bokehVert（要点）
// float sz = aSize * uSizeMul * (1.0 - 0.65*uShrink);
// gl_PointSize = clamp(sz*uScale/max(-mv.z, 0.1), 1.5, 340.0);
// float tw = 0.55 + 0.45*sin(uTime*(0.6 + aSeed.y*1.8) + aSeed.z*30.0);
// vA = uAlpha * tw * (0.45 + aSeed.x*0.7) * (1.0 + uAudio*(0.3 + aSeed.w*1.4))
//    * (uMirror < 0.0 ? 0.6 : 1.0) * mix(0.42, 1.0, uSoft);

// bokehFrag
void mainBokeh() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float disc = smoothstep(1.0, 0.86, d);         // 实心圆盘
  float rim = smoothstep(0.55, 0.95, d) * 0.6;   // 亮边 = 真实散景
  float soft = exp(-d * d * 5.0);
  float a = mix(disc * (0.4 + rim), soft, uSoft);
  gl_FragColor = vec4(vCol, a * vA);
}

// ============================================================
// 过曝防护：在 final shader 末尾加 shoulder 压缩
// ============================================================
// col = col / (1.0 + max(col - 0.7, 0.0) * 1.6);
