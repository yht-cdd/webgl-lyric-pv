// 确定性哈希与噪声（无 Math.random，同一输入永远同一输出）
// 依赖：无

float h11(float p) {
  return fract(sin(p * 127.1) * 43758.5453123);
}

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = h21(i);
  float b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0));
  float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 两层 fbm：足够做雾和云，代价只有 vnoise 的 2 倍
float fbm(vec2 p) {
  float v = 0.0;
  v += vnoise(p) * 0.65;
  v += vnoise(p * 2.03 + 7.1) * 0.35;
  return v;
}
