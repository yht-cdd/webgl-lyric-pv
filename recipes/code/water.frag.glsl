// 写实水面（片元）
// 依赖：hash.glsl 的 h21 / fbm
//
// uniforms:
//   uTime       float    秒
//   uOpacity    float    0.85–1.0
//   uRipple     float    0（无）/ 0.3（弱）/ 1.0（强）
//   uRainDens   float    0–1   雨点密度
//   uMist       float    0.1–0.5  低空薄雾
//   uBase       vec3     深水底色（例 #050811）
//   uRingColor  vec3     涟漪高光色
//   uHaze       vec3     地平线反射色
//   uMistColor  vec3     雾色
//   uFog        vec3     远景雾色
//   uRip[8]     vec4     xy=世界坐标 z=年龄(秒) w=强度
//   uRip2[8]    vec2     x=时间衰减 y=扩散速度

varying vec3 vWorld;

vec2 rainGrad(vec2 p, float t, float dens) {
  vec2 g = vec2(0.0);
  for (int L = 0; L < 2; L++) {
    float s = (L == 0) ? 2.2 : 1.15;
    vec2 q = p / s + vec2(float(L) * 17.3, float(L) * 9.1);
    vec2 id = floor(q);
    vec2 f = fract(q);
    for (int i = -1; i <= 1; i++) {
      for (int j = -1; j <= 1; j++) {
        vec2 o = vec2(float(i), float(j));
        vec2 cid = id + o;
        float h = h21(cid + float(L) * 5.0);
        if (h > dens * 0.6) continue;
        vec2 c = o + vec2(h21(cid + 3.1), h21(cid + 7.7));
        float ph = fract(t * 0.22 + h21(cid + 11.3));
        vec2 d = f - c;
        float r = length(d) + 1e-4;
        float R = ph * 0.9;
        float w = 0.05 + 0.08 * ph;
        float x = (r - R) / w;
        float env = exp(-x * x) * (1.0 - ph) * (1.0 - ph);
        g += d / r * env * cos(x * 2.6) * 0.8;
      }
    }
  }
  return g;
}

void main() {
  vec2 p = vWorld.xz;
  vec3 V = vWorld - cameraPosition;
  float dist = length(V);
  V /= dist;

  vec2 g = vec2(0.0);
  if (uRainDens > 0.001) g += rainGrad(p, uTime, uRainDens);

  for (int k = 0; k < 8; k++) {
    vec4 r = uRip[k];
    if (r.z < 0.0 || r.w <= 0.0) continue;
    vec2 d = p - r.xy;
    float rr = length(d) + 1e-4;
    float R = r.z * uRip2[k].y;
    float x = (rr - R) / (0.15 + 0.045 * R);
    float env = exp(-x * x) * exp(-r.z * uRip2[k].x) * r.w / (1.0 + R * 0.25);
    g += d / rr * env * cos(x * 2.6) * 1.7;
  }

  float slope = length(g);
  float fres = pow(1.0 - clamp(-V.y, 0.0, 1.0), 3.0);

  vec3 col = uBase;
  float ring = smoothstep(0.0, 1.1, slope);
  col += uRingColor * ring * (0.5 + 1.1 * fres) * uRipple;

  // 地平线方向的环境反射
  float hz = exp(-abs(V.y) * 20.0);
  col += uHaze * hz;
  col += uHaze * 0.25 * exp(-dist * 0.035) * fres;

  // 低空薄雾
  float m = fbm(p * 0.07 + vec2(uTime * 0.015, -uTime * 0.01));
  col += uMistColor * uMist * m * m * (0.25 + 0.75 * smoothstep(6.0, 45.0, dist)) * 1.5;

  // 距离雾
  float fogK = 1.0 - exp(-pow(dist / 95.0, 2.0));
  col = mix(col, uFog, fogK);

  float alpha = uOpacity * mix(0.96, 0.62, fres);
  gl_FragColor = vec4(col, alpha);
}
