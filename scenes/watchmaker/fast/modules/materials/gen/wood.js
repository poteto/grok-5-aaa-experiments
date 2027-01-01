const WOOD_COMMON = `
//
//
vec3 wLongCells(vec2 uv, vec2 cells, float seed, float density, float lenMin, float lenMax, float wid, float taper, float wobble) {
  vec2 p = uv * cells;
  vec2 ip = floor(p);
  vec3 best = vec3(0.0, 1.0, 9.0);
  float bestMerit = -1.0;
  for (int y = -1; y <= 1; y++) for (int x = -2; x <= 2; x++) {
    vec2 c = ip + vec2(x, y);
    vec2 cw = mod(c, cells);
    vec3 h = wmHash32(cw + seed * 13.1);
    vec3 h2 = wmHash32(cw * 1.31 + seed * 7.7 + 3.0);
    if (h2.x > density) continue;
    vec2 ctr = c + vec2(h.x, 0.15 + 0.7 * h.y);
    vec2 q = p - ctr;
    float len = mix(lenMin, lenMax, h.z * h.z);
    float t = q.x / len;
    if (abs(t) > 1.3) continue;
    float wob = wobble * sin(q.x * 3.0 + h2.y * 6.28) ;
    float across = q.y - wob - (h2.z - 0.5) * 0.3 * q.x;
    float prof = pow(max(1.0 - t * t, 0.0), taper);
    float w = wid * (0.6 + 0.8 * h2.y) * prof;
    float d = abs(across) / max(w, 1e-4);
    float cov = 1.0 - smoothstep(0.6, 1.0, d);
    //
    cov *= 0.88 + 0.12 * sin(q.x * 9.0 + h.x * 30.0);
    //
    float dd = abs(across) / max(wid, 1e-3) + max(abs(t) - 1.0, 0.0) * 4.0;
    float merit = cov > 0.0 ? 1.0 + cov : 1.0 / (1.0 + dd);
    if (merit > bestMerit) { bestMerit = merit; best = vec3(cov, h2.z, d); }
  }
  return best;
}
`;
export const woodLong = {
  id: 'woodLong',
  size: [1024, 512],
  tileMm: 32,
  tileAspect: 1,
  rawCount: 3,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: { uSeed: 1 },
  glsl:
    WOOD_COMMON +
    `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float sd = uSeed;
  //
  //
  vec3 v1 = wLongCells(uv, vec2(16.0, 64.0), sd, 0.40, 0.3, 1.3, 0.30, 0.4, 0.04);
  vec3 v2 = wLongCells(uv + 0.5, vec2(24.0, 80.0), sd + 3.0, 0.30, 0.25, 1.0, 0.26, 0.45, 0.04);
  vec3 ves = (v1.x > v2.x || (v2.x <= 0.0 && v1.z < v2.z)) ? v1 : v2;
  //
  vec3 f1 = wLongCells(uv, vec2(64.0, 128.0), sd + 5.0, 0.55, 0.25, 0.9, 0.22, 0.5, 0.03);
  vec3 f2 = wLongCells(uv + 0.37, vec2(56.0, 112.0), sd + 8.0, 0.35, 0.25, 0.8, 0.2, 0.5, 0.03);
  vec3 fp = (f1.x > f2.x || (f2.x <= 0.0 && f1.z < f2.z)) ? f1 : f2;

  //
  vec2 wuv = uv + vec2(0.0, 0.006 * wmPGNoise2(uv * vec2(3.0, 6.0), vec2(3.0, 6.0)));
  float fib = wmPGNoise2(wuv * vec2(4.0, 192.0), vec2(4.0, 192.0)) * 0.5
            + wmPGNoise2(wuv * vec2(8.0, 384.0) + 3.0, vec2(8.0, 384.0)) * 0.3
            + wmPGNoise2(wuv * vec2(2.0, 64.0) + 7.0, vec2(2.0, 64.0)) * 0.5;
  float fibTone = wmPGNoise2(wuv * vec2(3.0, 40.0) + 11.0, vec2(3.0, 40.0)) * 0.6 + wmPGNoise2(wuv * vec2(5.0, 96.0) + 5.0, vec2(5.0, 96.0)) * 0.4;

  //
  float rclus = wmPNoise2(uv * vec2(6.0, 6.0), vec2(6.0, 6.0));
  vec3 r1 = wLongCells(uv, vec2(12.0, 24.0), sd + 11.0, 0.3 + 0.6 * rclus, 0.15, 0.7, 0.13, 0.75, 0.02);
  vec3 r2 = wLongCells(uv + 0.21, vec2(18.0, 36.0), sd + 12.0, 0.2 + 0.4 * rclus, 0.12, 0.45, 0.14, 0.75, 0.02);
  vec3 ray = (r1.x > r2.x || (r2.x <= 0.0 && r1.z < r2.z)) ? r1 : r2;
  ray.x = smoothstep(0.2, 0.6, ray.x);

  //
  vec2 ruv = uv + vec2(0.01, 0.02) * vec2(wmPGNoise2(uv * 8.0, vec2(8.0)), wmPGNoise2(uv * 8.0 + 4.0, vec2(8.0)));
  float kclus = smoothstep(0.35, 0.7, wmPNoise2(uv * vec2(5.0, 4.0) + 3.0, vec2(5.0, 4.0)));
  vec3 k1 = wLongCells(ruv.yx, vec2(10.0, 36.0), sd + 21.0, 0.25 + 0.6 * kclus, 0.3, 1.2, 0.30, 0.6, 0.15);
  vec3 k2 = wLongCells(ruv.yx + 0.5, vec2(16.0, 56.0), sd + 22.0, 0.15 + 0.45 * kclus, 0.3, 1.0, 0.26, 0.6, 0.15);
  float flake = max(k1.x, k2.x * 0.8);
  float flakeId = (k1.x > k2.x * 0.8 || (k2.x <= 0.0 && k1.z < k2.z)) ? k1.y : k2.y;
  flake *= 0.75 + 0.25 * wmPGNoise2(uv * vec2(256.0, 16.0), vec2(256.0, 16.0));

  //
  float h = -fp.x * 0.008 + fib * 0.0015 - ray.x * 0.003 + flake * 0.002;
  o0 = vec4(ves.x, ves.y, fp.x, wmSat(0.5 + fibTone * 0.9));
  o1 = vec4(h, 0.0, 0.0, fp.y);
  o2 = vec4(ray.x, flake, ray.x > 0.01 ? ray.y : flakeId, wmSat(0.5 + fib * 0.8));
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  //
  float tx = uTexelMm, ty = uTexelMm;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * tx), -(hu - hd) / (2.0 * ty), 1.0));
  f0 = texture(uRaw0, uv);
  f1 = vec4(n * 0.5 + 0.5, texture(uRaw1, uv).a);
  f2 = texture(uRaw2, uv);
}`,
};
export const woodEnd = {
  id: 'woodEnd',
  size: 256,
  tileMm: 8,
  rawCount: 2,
  outputs: ['rgba8', 'rgba8'],
  params: { uSeed: 2 },
  glsl: `
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  //
  vec2 p = uv * vec2(20.0, 20.0);
  vec3 w = wmPWorley(p, vec2(20.0), 0.9);
  float vr = 0.18 + 0.2 * w.z;
  float ves = (1.0 - smoothstep(vr * 0.7, vr, w.x)) * step(0.35, fract(w.z * 7.13));
  vec3 w2 = wmPWorley(uv * 64.0, vec2(64.0), 1.0);
  float fp = (1.0 - smoothstep(0.15, 0.3, w2.x)) * step(0.3, w2.z);
  vec3 w3 = wmPWorley(uv * 128.0, vec2(128.0), 1.0);
  float cellTone = w3.z * 0.5 + 0.5 * smoothstep(0.0, 0.5, w3.y - w3.x);
  //
  float rx = uv.x * 24.0 + 0.3 * wmPGNoise2(uv * vec2(4.0, 2.0), vec2(4.0, 2.0));
  float rl = abs(fract(rx) - 0.5);
  float rayLine = (1.0 - smoothstep(0.02, 0.06, rl)) * step(0.4, wmHash12(vec2(mod(floor(rx), 24.0), 3.0)));
  float h = -ves * 0.05 - fp * 0.015 + cellTone * 0.003;
  o0 = vec4(ves, fract(w.z * 3.7), fp, cellTone);
  o1 = vec4(h, 0.0, 0.0, rayLine);
  o2 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
  f0 = texture(uRaw0, uv);
  f1 = vec4(n * 0.5 + 0.5, texture(uRaw1, uv).a);
  f2 = vec4(0.0);
}`,
};
