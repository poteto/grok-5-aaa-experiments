const MISC_COMMON = `
float mFbm(vec2 uv, vec2 per, int oct, float seed) { return wmPFbm2(uv + seed * 0.1731, per, oct); }
//
vec4 mCells(vec2 p, vec2 per, float jit, float seed) {
  vec2 i = floor(p), f = fract(p);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 c = mod(i + g, per);
    vec2 o = wmHash22(c + seed) * jit + (1.0 - jit) * 0.5;
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = wmHash12(c + seed + 31.0); } else if (d < f2) f2 = d;
  }
  return vec4(f1, f2, id, f2 - f1);
}
//
vec2 mScratch(vec2 uv, float cells, float seed, float density, float ang, float spread, float lenMax, float width, float curve) {
  vec2 p = uv * cells;
  vec2 ip = floor(p);
  vec2 acc = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = ip + vec2(x, y);
    vec2 cw = mod(c, cells);
    for (int k = 0; k < 2; k++) {
      vec3 h = wmHash32(cw + seed * 17.0 + float(k) * 101.0);
      vec3 h2 = wmHash32(cw * 1.7 + seed * 3.0 + float(k) * 57.0 + 11.0);
      if (h2.x > density) continue;
      vec2 q = p - c - h.xy;
      float a = ang + (h.z - 0.5) * 2.0 * spread;
      vec2 d = vec2(cos(a), sin(a));
      float len = lenMax * (0.2 + 0.8 * h2.y * h2.y);
      float along = dot(q, d);
      float t = along / len;
      if (abs(t) > 1.0) continue;
      float across = dot(q, vec2(-d.y, d.x)) - (h2.z - 0.5) * curve * along * along;
      float ends = smoothstep(1.0, 0.5, abs(t));
      float w = width * (0.5 + h2.z) * (0.4 + 0.6 * ends);
      float core = exp(-across * across / (w * w));
      float br = 0.6 + 0.4 * sin(along * 23.0 / len + h.x * 40.0) * sin(along * 7.0 / len + h.y * 10.0);
      acc.x = max(acc.x, core * ends * br * (0.35 + 0.65 * h.y));
      acc.y = max(acc.y, exp(-across * across / (w * w * 40.0)) * ends * 0.5);
    }
  }
  return acc;
}
//
float mSpecks(vec2 uv, float cells, float seed, float prob, float rmin, float rmax) {
  vec2 p = uv * cells; vec2 ip = floor(p);
  float acc = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = ip + vec2(x, y);
    vec3 h = wmHash32(mod(c, cells) + seed);
    if (h.z > prob) continue;
    vec3 h2 = wmHash32(mod(c, cells) + seed + 7.0);
    vec2 q = p - c - h.xy;
    float a = atan(q.y, q.x);
    float rr = mix(rmin, rmax, h2.x * h2.x) * (0.8 + 0.2 * sin(a * 3.0 + h2.y * 20.0) + 0.1 * sin(a * 5.0 + h2.z * 9.0));
    acc = max(acc, (1.0 - smoothstep(rr * 0.5, rr, length(q))) * (0.5 + 0.5 * h2.y));
  }
  return acc;
}
`;
const MISC_RESOLVE = (extra0, extra2) => `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
  vec4 r0 = texture(uRaw0, uv), r1 = texture(uRaw1, uv), r2 = texture(uRaw2, uv);
  f0 = ${extra0};
  f1 = vec4(n * 0.5 + 0.5, r1.g);
  f2 = ${extra2};
}`;
export const miscNoise = {
  id: 'miscNoise',
  size: 512,
  tileMm: 64,
  outputs: ['rgba8', 'rgba8'],
  params: { uSeed: 4 },
  glsl:
    MISC_COMMON +
    `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  float a = mFbm(uv, vec2(4.0), 5, s);
  float b = mFbm(uv, vec2(8.0), 5, s + 1.0);
  float c = mFbm(uv, vec2(32.0), 4, s + 2.0);
  float r = 1.0 - abs(mFbm(uv, vec2(6.0), 5, s + 3.0) * 1.6);
  vec4 w = mCells(uv * 12.0, vec2(12.0), 1.0, s);
  //
  float m = 0.0, amp = 0.5, fr = 6.0;
  for (int i = 0; i < 5; i++) { m += amp * (1.0 - abs(wmPGNoise2(uv * fr + float(i) * 3.1, vec2(fr)))); amp *= 0.55; fr *= 2.0; }
  o0 = vec4(wmSat(0.5 + a * 0.9), wmSat(0.5 + b * 0.9), wmSat(0.5 + c * 0.9), wmSat(r));
  o1 = vec4(wmSat(w.x), wmSat(w.w * 1.5), w.z, wmSat(m * 0.95));
  o2 = vec4(0.0);
}`,
};
export const miscWear = {
  id: 'miscWear',
  size: 768,
  tileMm: 40,
  rawCount: 2,
  outputs: ['rgba8', 'rgba8'],
  params: { uSeed: 7 },
  glsl:
    MISC_COMMON +
    `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  //
  vec2 s1 = mScratch(uv, 5.0, s, 0.55, 1.5708, 0.5, 0.9, 0.0045, 0.3);
  vec2 s2 = mScratch(uv, 9.0, s + 1.0, 0.5, 1.5708, 1.6, 0.8, 0.007, 0.4);
  vec2 s3 = mScratch(uv, 19.0, s + 2.0, 0.45, 0.0, 3.14, 0.7, 0.014, 0.5);
  vec2 s4 = mScratch(uv, 4.0, s + 3.0, 0.5, 0.0, 0.25, 0.95, 0.004, 0.2);
  float scr = max(max(s1.x, s2.x * 0.8), max(s3.x * 0.6, s4.x * 0.7));
  //
  float patchF = smoothstep(0.1, 0.4, mFbm(uv, vec2(4.0), 4, s + 4.0));
  vec2 s5 = mScratch(uv, 32.0, s + 5.0, 0.8, 1.2, 0.5, 0.8, 0.025, 0.3);
  float haze = wmSat(s1.y + s2.y + s3.y + patchF * (s5.y + s5.x * 0.5) * 0.8);
  float abrasion = s5.x * patchF;

  //
  float dent = 0.0;
  {
    vec2 p = uv * 12.0; vec2 ip = floor(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(x, y);
      vec3 h = wmHash32(mod(c, 12.0) + s + 40.0);
      if (h.z > 0.22) continue;
      vec3 h2 = wmHash32(mod(c, 12.0) + s + 41.0);
      vec2 q = wmRot(h2.x * 3.14) * (p - c - h.xy);
      q.x /= 1.0 + 2.5 * h2.y * h2.y;
      float r = 0.06 + 0.16 * h2.z;
      float d = length(q) / r;
      float bowl = (1.0 - smoothstep(0.0, 1.0, d));
      dent = max(dent, bowl * bowl * (0.4 + 0.6 * h.x));
    }
  }
  //
  float dcl = smoothstep(0.45, 0.75, wmPNoise2(uv * 5.0, vec2(5.0)));   //
  float dust = max(mSpecks(uv, 75.0, s + 50.0, 0.10 * dcl, 0.06, 0.2), mSpecks(uv, 180.0, s + 51.0, 0.10 * dcl, 0.12, 0.3) * 0.8);
  float lint = 0.0;
  {
    vec2 p = uv * 7.0; vec2 ip = floor(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(x, y);
      vec3 h = wmHash32(mod(c, 7.0) + s + 60.0);
      if (h.z > 0.035) continue;
      vec2 q = wmRot(h.x * 6.28) * (p - c - h.xy);
      float cur = 0.05 * sin(q.x * 14.0 + h.y * 6.0) + 0.6 * q.x * q.x;
      float d = abs(q.y - cur);
      lint = max(lint, (1.0 - smoothstep(0.002, 0.005, d)) * (1.0 - smoothstep(0.08, 0.2, abs(q.x))));
    }
  }
  float grime = wmSat(0.5 + 0.9 * mFbm(uv, vec2(5.0), 5, s + 8.0));
  //
  float oil = 0.0;
  {
    vec2 p = uv * 4.0; vec2 ip = floor(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(x, y);
      vec3 h = wmHash32(mod(c, 4.0) + s + 70.0);
      if (h.z > 0.3) continue;
      vec2 q = p - c - h.xy;
      float r = 0.10 + 0.25 * h.x;
      float d = length(q * vec2(1.0, 0.8 + 0.4 * h.y)) / r + 0.35 * mFbm(uv, vec2(16.0), 3, s);
      float blob = 1.0 - smoothstep(0.55, 1.0, d);
      float rim = smoothstep(0.6, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d));
      oil = max(oil, (blob * 0.8 + rim * 0.3) * (0.5 + 0.5 * h.y));
    }
    oil = max(oil, mSpecks(uv, 30.0, s + 71.0, 0.04, 0.1, 0.3) * 0.8);
  }
  float h = -scr * 0.012 - dent * 0.12 - abrasion * 0.004 + dust * 0.01;
  o0 = vec4(scr, haze, dent, max(dust, lint * 0.8));
  o1 = vec4(h, grime, oil, 0.0);
  o2 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
  vec4 r1 = texture(uRaw1, uv);
  f0 = texture(uRaw0, uv);
  f1 = vec4(n.xy * 0.5 + 0.5, r1.g, r1.b);
  f2 = vec4(0.0);
}`,
};
export const miscSurf = {
  id: 'miscSurf',
  size: 512,
  tileMm: 8,
  rawCount: 3,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: { uSeed: 3 },
  glsl:
    MISC_COMMON +
    `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  //
  vec4 c1 = mCells(uv * 56.0, vec2(56.0), 1.0, s);
  vec4 c2 = mCells(uv * 110.0, vec2(110.0), 1.0, s + 1.0);
  float b1 = sqrt(wmSat(1.0 - c1.x * c1.x * 1.6));
  float b2 = sqrt(wmSat(1.0 - c2.x * c2.x * 1.6));
  float stip = b1 * (0.55 + 0.45 * c1.z) * 0.65 + b2 * 0.35;
  stip += (mFbm(uv, vec2(64.0), 2, s) ) * 0.15;
  stip = wmSat(stip * 1.1);
  float cav = wmSat(1.0 - stip * 1.3) * wmSat(c1.w * 3.0);
  float grain = mFbm(uv, vec2(96.0), 3, s + 2.0);
  float speck = mSpecks(uv, 40.0, s + 3.0, 0.06, 0.05, 0.16);
  //
  vec4 c3 = mCells(uv * 9.0 + 0.3 * vec2(mFbm(uv, vec2(4.0), 2, s), mFbm(uv, vec2(4.0), 2, s + 5.0)), vec2(9.0), 1.0, s + 4.0);
  float peel = mFbm(uv, vec2(8.0), 3, s + 6.0) * 0.8 + (smoothstep(0.0, 0.8, c3.x) - 0.5) * 0.25;
  o0 = vec4(wmSat(stip), cav, wmSat(0.5 + grain), speck);
  o1 = vec4(stip * 0.045, wmSat(0.5 + 0.8 * mFbm(uv, vec2(24.0), 3, s + 7.0)), 0.0, 0.0);
  o2 = vec4(peel * 0.03, 0.0, 0.0, 0.0);
}`,
  resolve: `
vec3 mN(sampler2D t, vec2 uv) {
  vec2 e = uTexel;
  float hl = texture(t, uv - vec2(e.x, 0.0)).r, hr = texture(t, uv + vec2(e.x, 0.0)).r;
  float hd = texture(t, uv - vec2(0.0, e.y)).r, hu = texture(t, uv + vec2(0.0, e.y)).r;
  return normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
}
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  f0 = texture(uRaw0, uv);
  f1 = vec4(mN(uRaw1, uv) * 0.5 + 0.5, texture(uRaw1, uv).g);
  f2 = vec4(mN(uRaw2, uv) * 0.5 + 0.5, wmSat(0.5 + texture(uRaw2, uv).r * 25.0));
}`,
};
export const miscFibre = {
  id: 'miscFibre',
  size: 512,
  tileMm: 10,
  rawCount: 3,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: { uSeed: 5 },
  glsl:
    MISC_COMMON +
    `
//
vec3 mFibres(vec2 uv, float cells, float seed, int per, float lenMax, float width, float curl, float align, float alignAmt) {
  vec2 p = uv * cells; vec2 ip = floor(p);
  float hsum = 0.0, top = 0.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = ip + vec2(x, y);
    vec2 cw = mod(c, cells);
    for (int k = 0; k < 6; k++) {
      if (k >= per) break;
      vec3 h = wmHash32(cw + seed * 7.0 + float(k) * 131.0);
      vec3 h2 = wmHash32(cw * 1.3 + seed * 3.0 + float(k) * 71.0 + 5.0);
      float a = mix(h.z * 3.14159, align + (h.z - 0.5) * 0.8, alignAmt);
      vec2 d = vec2(cos(a), sin(a));
      vec2 q = p - c - h.xy;
      float len = lenMax * (0.4 + 0.6 * h2.x);
      float t = dot(q, d) / len;
      if (abs(t) > 1.0) continue;
      float off = dot(q, vec2(-d.y, d.x)) - curl * (h2.y - 0.5) * (t * t * len * len) - 0.05 * sin(t * 6.0 + h2.z * 6.0) * curl;
      float w = width * (0.6 + 0.8 * h2.z) * sqrt(max(1.0 - t * t, 0.0));
      float f = exp(-off * off / (w * w));
      hsum += f * 0.5;
      if (f * (0.5 + h2.y) > top) { top = f * (0.5 + h2.y); id = h2.y; }
    }
  }
  return vec3(hsum, id, top);
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  //
  vec3 p1 = mFibres(uv, 16.0, s, 6, 0.8, 0.045, 0.5, 0.0, 0.35);
  vec3 p2 = mFibres(uv, 28.0, s + 1.0, 6, 0.8, 0.06, 0.5, 0.0, 0.3);
  vec3 p3 = mFibres(uv, 40.0, s + 2.0, 5, 0.7, 0.08, 0.4, 0.0, 0.2);
  float paper = p1.x * 0.5 + p2.x * 0.45 + p3.x * 0.35;
  //
  vec4 fl = mCells(uv * 7.0 + 0.4 * vec2(mFbm(uv, vec2(4.0), 2, s), mFbm(uv, vec2(4.0), 2, s + 1.0)), vec2(7.0), 1.0, s + 3.0);
  float form = mFbm(uv, vec2(5.0), 5, s + 3.0) * 0.6 + mFbm(uv, vec2(14.0), 3, s + 4.0) * 0.35 + (0.5 - fl.x) * 0.25;
  //
  vec3 lf = mFibres(uv, 6.0, s + 7.0, 1, 0.7, 0.010, 1.2, 0.0, 0.0);
  float incl = mSpecks(uv, 24.0, s + 8.0, 0.06, 0.04, 0.14);
  float loose = lf.z * step(0.72, lf.y);
  //
  vec3 f1 = mFibres(uv, 18.0, s + 11.0, 6, 1.0, 0.05, 2.5, 0.0, 0.0);
  vec3 f2 = mFibres(uv, 26.0, s + 12.0, 6, 1.0, 0.06, 3.0, 0.0, 0.0);
  vec3 f3 = mFibres(uv, 12.0, s + 13.0, 4, 1.0, 0.035, 2.0, 0.0, 0.0);
  float felt = f1.x * 0.5 + f2.x * 0.4 + f3.x * 0.4;
  float feltTone = wmSat(0.35 + 0.3 * f1.y * f1.z + 0.25 * f2.z + (felt - 1.2) * 0.25);
  o0 = vec4(wmSat(0.5 + (paper - 1.0) * 0.45 + (p1.y - 0.5) * 0.2 * p1.z), wmSat(loose * 0.7 + incl), wmSat(0.5 + form * 1.1), feltTone);
  o1 = vec4(paper * 0.006 + form * 0.006, 0.0, 0.0, 0.0);
  o2 = vec4(felt * 0.012, wmSat(felt * 0.4), 0.0, 0.0);
}`,
  resolve: `
vec3 mN(sampler2D t, vec2 uv) {
  vec2 e = uTexel;
  float hl = texture(t, uv - vec2(e.x, 0.0)).r, hr = texture(t, uv + vec2(e.x, 0.0)).r;
  float hd = texture(t, uv - vec2(0.0, e.y)).r, hu = texture(t, uv + vec2(0.0, e.y)).r;
  return normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
}
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  f0 = texture(uRaw0, uv);
  f1 = vec4(mN(uRaw1, uv) * 0.5 + 0.5, texture(uRaw2, uv).g);
  f2 = vec4(mN(uRaw2, uv) * 0.5 + 0.5, 0.0);
}`,
};
export const miscCell = {
  id: 'miscCell',
  size: 384,
  tileMm: 6,
  rawCount: 3,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: { uSeed: 9 },
  glsl:
    MISC_COMMON +
    `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  //
  vec2 wq = uv + 0.012 * vec2(mFbm(uv, vec2(6.0), 2, s), mFbm(uv, vec2(6.0), 2, s + 1.0));
  vec4 c = mCells(wq * 40.0, vec2(40.0), 0.9, s);
  float wall = 1.0 - smoothstep(0.03, 0.12, c.w);
  float torn = step(0.9, c.z);
  float cellDepth = (1.0 - wall) * (0.55 + 0.45 * fract(c.z * 7.0)) * (1.0 + torn * 0.6);
  //
  vec2 lq = uv + 0.02 * vec2(mFbm(uv, vec2(8.0), 3, s + 2.0), mFbm(uv, vec2(8.0), 3, s + 3.0));
  vec4 l = mCells(lq * 14.0, vec2(14.0), 1.0, s + 4.0);
  vec4 l2 = mCells(lq * 30.0, vec2(30.0), 1.0, s + 5.0);
  float pebble = smoothstep(0.0, 0.35, l.w) * 0.7 + smoothstep(0.0, 0.3, l2.w) * 0.3;
  float crease = 1.0 - smoothstep(0.0, 0.06, abs(mFbm(uv, vec2(3.0), 4, s + 6.0)) * 2.0);
  float pores = (1.0 - smoothstep(0.05, 0.12, l2.x)) * step(0.7, l2.z);
  //
  vec2 sq = uv + vec2(0.0, 0.01 * mFbm(uv, vec2(3.0, 6.0), 2, s + 7.0));
  float fibA = wmPGNoise2(sq * vec2(3.0, 72.0), vec2(3.0, 72.0));
  float fibB = wmPGNoise2(sq * vec2(5.0, 128.0) + 5.0, vec2(5.0, 128.0));
  float fibC = wmPGNoise2(sq * vec2(2.0, 32.0) + 9.0, vec2(2.0, 32.0));
  vec4 lc = mCells(vec2(sq.x * 5.0, sq.y * 64.0), vec2(5.0, 64.0), 1.0, s + 8.0);
  float lwall = 1.0 - smoothstep(0.02, 0.12, lc.w);
  float side = wmSat(0.5 + fibA * 0.42 + fibB * 0.18 + fibC * 0.35 + (lwall - 0.3) * 0.05 * smoothstep(0.3, 0.7, lc.z));
  o0 = vec4(wall, c.z, pebble, wmSat(crease * 0.7 + pores));
  o1 = vec4(-cellDepth * 0.04, wmSat(1.0 - cellDepth * 0.7), 0.0, 0.0);
  o2 = vec4(pebble * 0.02 - crease * 0.02 - pores * 0.01, 0.0, 0.0, side);
}`,
  resolve: `
vec3 mN(sampler2D t, vec2 uv) {
  vec2 e = uTexel;
  float hl = texture(t, uv - vec2(e.x, 0.0)).r, hr = texture(t, uv + vec2(e.x, 0.0)).r;
  float hd = texture(t, uv - vec2(0.0, e.y)).r, hu = texture(t, uv + vec2(0.0, e.y)).r;
  return normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
}
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  f0 = texture(uRaw0, uv);
  vec4 r2 = texture(uRaw2, uv);
  f1 = vec4(mN(uRaw1, uv) * 0.5 + 0.5, texture(uRaw1, uv).g);
  f2 = vec4(mN(uRaw2, uv) * 0.5 + 0.5, r2.a);
}`,
};
export const miscPutty = {
  id: 'miscPutty',
  size: 512,
  tileMm: 16,
  rawCount: 2,
  outputs: ['rgba8', 'rgba8'],
  params: { uSeed: 12 },
  glsl:
    MISC_COMMON +
    `
//
float mPrint(vec2 q, float seed, float kind) {
  vec2 w = q - vec2(0.3 * sin(seed), 1.0);
  float r = length(w * vec2(1.0, 0.72));
  float ang = atan(w.y, w.x);
  //
  float warp = wmGNoise2(q * 0.25 + seed) * 0.6;
  float loop = kind * 0.35 * sin(ang) * smoothstep(0.0, 3.0, r);
  //
  float ph = (r + warp + loop + (1.0 - kind) * 0.25 * cos(ang)) / 0.48;
  float ridge = sin(ph * 6.2831);
  // ridges break up into short segments and dots in places
  float br = wmGNoise2(q * vec2(2.5, 2.5) + seed * 3.0);
  float br2 = wmGNoise2(q * vec2(0.9, 0.9) + seed * 5.0);
  return ridge * smoothstep(-0.5, 0.3, br + 0.2) * smoothstep(-0.6, 0.4, br2 + 0.3);
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  vec2 mm = uv * 16.0;
  //
  vec2 wq = uv + 0.10 * vec2(mFbm(uv, vec2(2.0), 2, s), mFbm(uv, vec2(2.0), 2, s + 1.0));
  float bulge = mFbm(wq, vec2(3.0), 3, s + 4.0);
  //
  float f1 = mFbm(wq, vec2(2.0), 2, s + 2.0);
  float seg1 = smoothstep(0.55, 0.72, wmPNoise2(uv * 3.0 + 7.0, vec2(3.0)));
  float crease = exp(-f1 * f1 / 0.004) * seg1;
  float shoulder = exp(-f1 * f1 / 0.03) * seg1;
  float f2 = mFbm(wq + 0.3, vec2(3.0), 2, s + 3.0);
  float seg2 = smoothstep(0.62, 0.75, wmPNoise2(uv * 4.0 + 3.0, vec2(4.0)));
  float crease2 = exp(-f2 * f2 / 0.003) * seg2;
  //
  float print = 0.0, pmask = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 ctr = k == 0 ? vec2(4.5, 5.0) : vec2(11.5, 11.0);
    vec2 q = mm - ctr; q -= 16.0 * floor(q / 16.0 + 0.5);
    q = wmRot(float(k) * 2.1 + 0.4) * q;
    float e = length(q / vec2(4.5, 6.0));
    float m = 1.0 - smoothstep(0.35, 1.0, e + 0.35 * wmGNoise2(q * 0.4 + float(k) * 5.0));
    print += mPrint(q, float(k) * 3.7 + 1.0, float(k)) * m;
    pmask = max(pmask, m);
  }
  //
  float spc = smoothstep(0.4, 0.75, wmPNoise2(uv * 4.0 + 1.0, vec2(4.0)));
  float sp = max(mSpecks(uv, 40.0, s + 5.0, 0.30 * spc, 0.08, 0.30), mSpecks(uv, 110.0, s + 6.0, 0.15 * spc, 0.15, 0.35) * 0.8);
  float sp2 = mSpecks(uv, 14.0, s + 7.0, 0.35 * spc, 0.05, 0.14);
  vec2 sm = mScratch(uv, 10.0, s + 9.0, 0.25 * spc, 0.7, 0.6, 0.5, 0.02, 0.3);
  float streakF = mFbm(wq + 0.05 * f1, vec2(5.0, 5.0), 4, s + 8.0);
  float fine = mFbm(uv, vec2(40.0), 2, s);
  float h = bulge * 0.25 - crease * 0.06 - crease2 * 0.04 + shoulder * 0.02 + print * 0.016 - pmask * 0.05 + sp * 0.006 + fine * 0.002;
  o0 = vec4(wmSat(crease + crease2 * 0.7 + max(-print, 0.0) * 0.25), wmSat(max(max(sp, sp2), sm.x * 0.7)), pmask, wmSat(0.5 + bulge));
  o1 = vec4(h, wmSat(0.5 + streakF * 1.2), 0.0, 0.0);
  o2 = vec4(0.0);
}`,
  resolve: MISC_RESOLVE('r0', 'vec4(0.0)'),
};
