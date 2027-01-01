export const PERLAGE_TILE = 10;
export const perlageLite = {
  id: 'metalPerlageLite2',
  size: 896,
  tileMm: 10,
  rawCount: 2,
  outputs: ['rgba16f', 'rgba8'],
  params: { uR: 0.77, uJit: 0.06, uDish: 0.04, uGrain: 1.0, uVar: 1.0 },
  glsl: `
const float COLS = 10.0, ROWS = 12.0, S = 1.0, RH = 10.0 / 12.0;
vec2 spotC(vec2 cell, out vec3 h) {
  vec2 w = mod(cell, vec2(COLS, ROWS));
  h = wmHash33(vec3(w, 3.0));
  float rowShift = (wmHash12(vec2(w.y, 17.0)) - 0.5) * 0.3 * uVar;
  float off = mod(w.y, 2.0) * 0.5 + rowShift;
  return vec2((cell.x + off + 0.5) * S, (cell.y + 0.5) * RH) + (h.xy - 0.5) * 2.0 * uJit;
}
float spotR(vec3 h) { return uR * (1.0 + (h.z - 0.5) * 0.08 * uVar); }
float ring(float r, float a, float f, float seed) {
  float x = r * f, i = floor(x), u = fract(x);
  u = u * u * (3.0 - 2.0 * u);
  vec2 h0 = wmHash22(vec2(i, seed)), h1 = wmHash22(vec2(i + 1.0, seed));
  float m0 = 0.7 + 0.3 * sin(a * 2.0 + h0.y * WM_TAU), m1 = 0.7 + 0.3 * sin(a * 2.0 + h1.y * WM_TAU);
  return mix((h0.x - 0.5) * m0, (h1.x - 0.5) * m1, u);
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  vec2 p = uv * 10.0;
  vec2 c0 = floor(vec2(p.x / S, p.y / RH));
  float best = -1e9, R = uR; vec2 q = vec2(0.0); vec3 bh = vec3(0.5);
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 cell = c0 + vec2(i, j); vec3 h; vec2 d = p - spotC(cell, h);
    float rr = spotR(h), ord = cell.y * 64.0 + cell.x;
    if (dot(d, d) < rr * rr && ord > best) { best = ord; q = d; bh = h; R = rr; }
  }
  float r = length(q), own = R - r, edge = own;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 cell = c0 + vec2(i, j); vec3 h; vec2 d = p - spotC(cell, h);
    if (cell.y * 64.0 + cell.x > best) edge = min(edge, length(d) - spotR(h));
  }
  vec2 rd = q / max(r, 1e-5);
  float a = atan(q.y, q.x);
  float seed = floor(bh.z * 211.0);
  float tw = 0.12 * r / R;
  vec2 t = vec2(-rd.y, rd.x);
  t = t * cos(tw) + rd * sin(tw);
  //
  float press = 1.0 + (fract(bh.x * 7.31 + bh.y * 3.17) - 0.5) * 0.5 * uVar;
  //
  float cut = smoothstep(0.05, 0.45, r / R);
  float g = ring(r, a, 60.0, seed + 1.0) * 0.5 + ring(r, a, 34.0, seed + 2.0) * 0.7 + ring(r, a, 18.0, seed + 3.0) * 0.9 + ring(r, a, 9.0, seed + 4.0) * 1.1;
  float tone = ring(r, a, 22.0, seed + 5.0) * 0.7 + ring(r, a, 10.0, seed + 6.0) * 0.6;
  tone = tone * cut + (fract(bh.y * 5.77) - 0.5) * 0.35 * uVar + 0.5;
  float h = uDish * press * 0.5 * r * r / R + g * 0.006 * uGrain * press * (0.4 + 0.6 * cut);
  float rim = max(1.0 - smoothstep(0.0, 0.05, own), 0.6 * (1.0 - smoothstep(0.0, 0.035, max(edge, 0.0))));
  o0 = vec4(h, t, clamp(tone, 0.0, 1.0));
  o1 = vec4(bh.z, rim, r / R, clamp(0.5 + (press - 1.0) * 1.2, 0.0, 1.0));
  o2 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel; float mm = 10.0 * e.x;
  vec4 c = texture(uRaw0, uv), info = texture(uRaw1, uv);
  vec2 dx = vec2(e.x, 0.0), dy = vec2(0.0, e.y);
  bool L = texture(uRaw1, uv - dx).r == info.r, Rr = texture(uRaw1, uv + dx).r == info.r;
  bool D = texture(uRaw1, uv - dy).r == info.r, U = texture(uRaw1, uv + dy).r == info.r;
  float l = L ? texture(uRaw0, uv - dx).r : c.r, r = Rr ? texture(uRaw0, uv + dx).r : c.r;
  float d = D ? texture(uRaw0, uv - dy).r : c.r, u = U ? texture(uRaw0, uv + dy).r : c.r;
  vec2 s = vec2((r - l) / (max(float(L) + float(Rr), 1.0) * mm), (u - d) / (max(float(D) + float(U), 1.0) * mm));
  vec2 t = c.gb;
  vec2 dir = vec2(t.x * t.x - t.y * t.y, 2.0 * t.x * t.y) * smoothstep(0.05, 0.3, info.b);
  f0 = vec4(s, dot(s, s), c.a);
  f1 = vec4(dir * 0.5 + 0.5, info.a, 1.0 - info.g);
  f2 = vec4(0.0);
}`,
};
