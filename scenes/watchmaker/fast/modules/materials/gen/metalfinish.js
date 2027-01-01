const GRAIN_GLSL = `
//
float wmGrainNoise(vec2 uv, float n, float m, float seed) {
  vec2 p = vec2(uv.x * m, uv.y * n);
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = wmHash12(mod(i, vec2(m, n)) + seed * 17.13);
  float b = wmHash12(mod(i + vec2(1, 0), vec2(m, n)) + seed * 17.13);
  float c = wmHash12(mod(i + vec2(0, 1), vec2(m, n)) + seed * 17.13);
  float d = wmHash12(mod(i + vec2(1, 1), vec2(m, n)) + seed * 17.13);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) - 0.5;
}
//
float wmGrainRidge(vec2 uv, float n, float m, float seed) {
  float v = wmGrainNoise(uv, n, m, seed);
  return 0.5 - abs(v) * 2.0;
}
`;
export const metalGrain = {
  id: 'metalGrain',
  size: [512, 1024],
  tileMm: 8,
  rawCount: 1,
  outputs: ['rgba16f', 'rgba8'],
  params: { uSeed: 3, uFine: 1.0, uCoarse: 1.0, uWobble: 1.0 },
  glsl:
    GRAIN_GLSL +
    `
//
float grainH(vec2 uv, out float tone, out float brk, out float glint) {
  float s = uSeed;
  //
  float wob = (wmGrainNoise(uv, 6.0, 3.0, s + 9.0) * 0.004 + wmGrainNoise(uv, 24.0, 5.0, s + 4.0) * 0.0015) * uWobble;
  vec2 q = vec2(uv.x, uv.y + wob);
  float h = 0.0;
  //
  h += wmGrainRidge(q, 400.0, 6.0, s + 1.0) * 0.30 * uFine;
  h += wmGrainNoise(q, 260.0, 9.0, s + 2.0) * 0.55 * uFine;
  h += wmGrainRidge(q, 150.0, 5.0, s + 3.0) * 0.50;
  h += wmGrainNoise(q, 90.0, 4.0, s + 4.0) * 0.80;
  h += wmGrainNoise(q, 48.0, 3.0, s + 5.0) * 0.90 * uCoarse;
  h += wmGrainNoise(q, 24.0, 2.0, s + 6.0) * 0.90 * uCoarse;
  h += wmGrainNoise(q, 12.0, 2.0, s + 12.0) * 0.80 * uCoarse;
  //
  float life = wmGrainNoise(uv, 120.0, 14.0, s + 7.0) + 0.5;
  h *= 0.6 + 0.8 * life;
  tone = wmGrainNoise(q, 60.0, 3.0, s + 8.0) * 0.9 + wmGrainNoise(q, 14.0, 2.0, s + 10.0) * 0.8 + 0.5;
  brk = wmGrainNoise(uv, 30.0, 10.0, s + 11.0) * 1.2 + 0.5 + (life - 0.5) * 0.5;
  //
  vec2 gc = floor(vec2(uv.x * 160.0, uv.y * 300.0));
  float g = wmHash12(gc + s * 3.1);
  glint = step(0.985, g) * wmHash12(gc + 7.7);
  return h;
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float tone, brk, glint;
  float h = grainH(uv, tone, brk, glint);
  o0 = vec4(h, tone, brk, glint);
  o1 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  //
  float hu = (texture(uRaw0, uv + vec2(e.x, 0.0)).r - texture(uRaw0, uv - vec2(e.x, 0.0)).r) / (2.0 * e.x * 8.0);
  float hv = (texture(uRaw0, uv + vec2(0.0, e.y)).r - texture(uRaw0, uv - vec2(0.0, e.y)).r) / (2.0 * e.y * 2.0);
  //
  float k = 0.0023;
  float sa = hv * k, sl = hu * k;
  vec4 r = texture(uRaw0, uv);
  f0 = vec4(sa, sl, sa * sa, sl * sl);
  f1 = vec4(clamp(sa * sl * 200.0, -1.0, 1.0) * 0.5 + 0.5, clamp(r.g, 0.0, 1.0), clamp(r.b, 0.0, 1.0), r.a);
  f2 = vec4(0.0);
}`,
};
export const metalPerlage = {
  id: 'metalPerlage',
  size: [1024, 820],
  tileMm: 8,
  rawCount: 2,
  outputs: ['rgba16f', 'rgba8', 'rgba8'],
  params: { uSeed: 1, uDish: 0.016, uTwist: 0.08, uGrain: 1.0 },
  glsl:
    GRAIN_GLSL +
    `
const float COLS = 8.0, ROWS = 8.0, S = 1.0, RH = 0.8, R = 0.64;
vec2 tileSize() { return vec2(COLS * S, ROWS * RH); }
//
vec2 spotC(vec2 cell, out float id) {
  vec2 w = mod(cell, vec2(COLS, ROWS));
  vec3 h = wmHash33(vec3(w, uSeed));
  float off = mod(w.y, 2.0) * 0.5;
  id = h.z;
  return vec2((cell.x + off + 0.5) * S, (cell.y + 0.5) * RH) + (h.xy - 0.5) * 0.06 * S;
}
//
//
void perlageWinner(vec2 p, out vec2 bq, out float bid, out float edge, out float own) {
  vec2 cell0 = floor(vec2(p.x / S, p.y / RH));
  float best = -1e9; bq = vec2(0.0); bid = 0.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 cell = cell0 + vec2(i, j);
    float id; vec2 c = spotC(cell, id);
    vec2 q = p - c;
    float ord = cell.y * 64.0 + cell.x;
    if (dot(q, q) < R * R && ord > best) { best = ord; bq = q; bid = id; }
  }
  own = R - length(bq);
  edge = own;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 cell = cell0 + vec2(i, j);
    float id; vec2 c = spotC(cell, id);
    float ord = cell.y * 64.0 + cell.x;
    if (ord > best) edge = min(edge, length(p - c) - R);
  }
  edge = max(edge, 0.0);
}
//
float ringNoise(float r, float a, float f, float seed) {
  float x = r * f;
  float i = floor(x), u = fract(x);
  u = u * u * (3.0 - 2.0 * u);
  float h0 = wmHash12(vec2(i, seed)), h1 = wmHash12(vec2(i + 1.0, seed));
  //
  float ph = wmHash12(vec2(i, seed + 3.1)) * WM_TAU;
  float ph1 = wmHash12(vec2(i + 1.0, seed + 3.1)) * WM_TAU;
  float m0 = 0.8 + 0.2 * sin(a * 2.0 + ph), m1 = 0.8 + 0.2 * sin(a * 2.0 + ph1);
  return mix((h0 - 0.5) * m0, (h1 - 0.5) * m1, u);
}
float perlageH(vec2 p, out vec4 info, out vec2 tdir, out float tone) {
  vec2 q; float id, edge, own;
  perlageWinner(p, q, id, edge, own);
  float r = length(q);
  vec2 rd = q / max(r, 1e-5);
  float a = atan(q.y, q.x);
  //
  float twist = uTwist * (r / R);
  vec2 t = vec2(-rd.y, rd.x);
  tdir = normalize(t * cos(twist) + rd * sin(twist));
  float seed = floor(id * 97.0);
  float rr = r - twist * 0.008 * sin(a);
  //
  float g = 0.0;
  g += ringNoise(rr, a, 66.0, seed + 1.0) * 0.55;
  g += ringNoise(rr, a, 40.0, seed + 2.0) * 0.75;
  g += ringNoise(rr, a, 22.0, seed + 3.0) * 0.60;
  g += ringNoise(rr, a, 11.0, seed + 4.0) * 0.30;
  g *= smoothstep(0.0, 0.05, r);
  tone = ringNoise(rr, a, 30.0, seed + 5.0) * 0.6 + ringNoise(rr, a, 55.0, seed + 6.0) * 0.5 + 0.5;
  //
  float dish = uDish * 0.5 * r * r / R;
  //
  float dimple = -0.0005 * exp(-r * r / 0.0008);
  info = vec4(id, edge, r / R, own);
  return dish + dimple + g * 0.0050 * uGrain;
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  vec2 p = uv * tileSize();
  vec4 info; vec2 t; float tone;
  float h = perlageH(p, info, t, tone);
  o0 = vec4(h, t, tone);
  o1 = info;
  o2 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  vec2 mmPerTexel = vec2(8.0, 6.4) * e;
  vec4 c = texture(uRaw0, uv);
  vec4 info = texture(uRaw1, uv);
  //
  vec4 l = texture(uRaw0, uv - vec2(e.x, 0.0)), r = texture(uRaw0, uv + vec2(e.x, 0.0));
  vec4 d = texture(uRaw0, uv - vec2(0.0, e.y)), u = texture(uRaw0, uv + vec2(0.0, e.y));
  float il = texture(uRaw1, uv - vec2(e.x, 0.0)).r, ir = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float idn = texture(uRaw1, uv - vec2(0.0, e.y)).r, iu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  float sx, sy;
  bool L = il == info.r, Rr = ir == info.r, D = idn == info.r, U = iu == info.r;
  if (L && Rr) sx = (r.r - l.r) / (2.0 * mmPerTexel.x); else if (Rr) sx = (r.r - c.r) / mmPerTexel.x; else if (L) sx = (c.r - l.r) / mmPerTexel.x; else sx = 0.0;
  if (D && U) sy = (u.r - d.r) / (2.0 * mmPerTexel.y); else if (U) sy = (u.r - c.r) / mmPerTexel.y; else if (D) sy = (c.r - d.r) / mmPerTexel.y; else sy = 0.0;
  vec2 t = c.gb;
  float c2 = t.x * t.x - t.y * t.y, s2 = 2.0 * t.x * t.y;
  //
  float rimOwn = 1.0 - smoothstep(0.0, 0.025, info.a);
  float rimCut = 1.0 - smoothstep(0.0, 0.018, info.g);
  float rim = max(rimOwn, rimCut * 0.5);
  f0 = vec4(sx, sy, sx * sx, sy * sy);
  f1 = vec4(clamp(sx * sy * 25.0, -1.0, 1.0), c2, s2, 1.0 - rim) * vec4(0.5, 0.5, 0.5, 1.0) + vec4(0.5, 0.5, 0.5, 0.0);
  f2 = vec4(clamp(c.a, 0.0, 1.0), info.r, clamp(info.g * 4.0, 0.0, 1.0), info.b);
}`,
};
export const metalFrost = {
  id: 'metalFrost',
  size: 512,
  tileMm: 2,
  rawCount: 1,
  outputs: ['rgba16f'],
  params: { uSeed: 5 },
  glsl: `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  //
  vec3 w1 = wmPWorley(uv * 160.0, vec2(160.0), 1.0);
  vec3 w2 = wmPWorley(uv * 70.0 + 3.1, vec2(70.0), 1.0);
  float h = (w1.x * w1.x) * 0.5 + (w2.x * w2.x) * 0.35 + wmPFbm2(uv, vec2(32.0), 3) * 0.3;
  o0 = vec4(h, w1.z, 0.0, 0.0);
  o1 = vec4(0.0); o2 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hx = (texture(uRaw0, uv + vec2(e.x, 0.0)).r - texture(uRaw0, uv - vec2(e.x, 0.0)).r) * 0.5;
  float hy = (texture(uRaw0, uv + vec2(0.0, e.y)).r - texture(uRaw0, uv - vec2(0.0, e.y)).r) * 0.5;
  vec2 s = vec2(hx, hy) * 2.5;
  f0 = vec4(s, dot(s, s), texture(uRaw0, uv).g);
  f1 = vec4(0.0); f2 = vec4(0.0);
}`,
};
