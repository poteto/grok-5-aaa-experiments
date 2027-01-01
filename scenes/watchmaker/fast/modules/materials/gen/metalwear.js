export const metalWear = {
  id: 'metalWear',
  size: 1024,
  tileMm: 16,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: { uSeed: 2, uScratchAngle: 0.0, uDensity: 1.0 },
  glsl: `
const float TILE = 16.0;
//
//
void scratchPop(vec2 p, float cells, float seed, float prob, float ang, float spread, float lenMax, float wid, float curvMax, float depth,
                inout float cov, inout vec2 dir, inout float slope, inout float dep) {
  float cs = TILE / cells;
  vec2 g = p / cs;
  vec2 ip = floor(g);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = ip + vec2(x, y);
    vec2 cw = mod(c, cells);
    for (int k = 0; k < 2; k++) {
      vec3 h = wmHash32(cw + seed * 31.7 + float(k) * 71.3);
      vec3 h2 = wmHash32(cw * 1.31 + seed * 11.1 + float(k) * 13.7 + 5.0);
      if (h.x > prob) continue;
      vec2 ctr = (c + h.yz) * cs;
      float a = ang + (h2.x - 0.5) * 2.0 * spread;
      vec2 d = vec2(cos(a), sin(a));
      vec2 n = vec2(-d.y, d.x);
      float L = lenMax * (0.3 + 0.7 * h2.y);
      float curv = (h2.z - 0.5) * 2.0 * curvMax;   //
      vec2 q = p - ctr;
      float t = dot(q, d);
      float s = dot(q, n) - 0.5 * curv * t * t;
      float tl = t / (0.5 * L);
      if (abs(tl) > 1.0) continue;
      float taper = sqrt(max(1.0 - tl * tl, 0.0));
      //
      float along = wmNoise2(vec2(t * 3.0 + h.y * 50.0, seed + h.z * 10.0));
      float w = wid * (0.55 + 0.9 * along) * (0.35 + 0.65 * taper);
      float dist = abs(s);
      //
      float tx = TILE / 1024.0;
      float cv = clamp((min(dist + tx * 0.5, w * 0.5) - max(dist - tx * 0.5, -w * 0.5)) / tx, 0.0, 1.0);
      cv = max(cv, (1.0 - smoothstep(w * 0.5, w * 0.5 + tx, dist)) * min(1.0, w / tx));
      float inten = cv * taper * (0.45 + 0.55 * smoothstep(0.2, 0.6, along + h2.y * 0.3));
      if (inten <= 0.0) continue;
      vec2 td = normalize(d + n * curv * t);
      vec2 dd = vec2(td.x * td.x - td.y * td.y, 2.0 * td.x * td.y);
      float sl = clamp(s / max(w * 0.5, 1e-4), -1.0, 1.0) * inten;
      if (inten > cov) { slope = sl; dep = depth; }
      dir += dd * inten;
      cov = max(cov, inten) + 0.15 * min(cov, inten);
    }
  }
}
float printRidges(vec2 q, float seed) {
  //
  vec2 core = vec2(0.3, 1.2), delta = vec2(-2.8, -3.5);
  vec2 a = q - core, b = q - delta;
  float th = 0.5 * (atan(a.y, a.x) - atan(b.y, b.x));
  //
  float r = length(a * vec2(1.0, 0.85));
  float warp = wmGNoise2(q * 0.35 + seed) * 0.9 + 0.25 * sin(atan(a.y, a.x) * 3.0 + seed);
  float ph = (r + warp) / 0.46 + th * 0.6;
  float ridge = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(ph * WM_TAU));
  //
  float br = wmNoise2(q * 5.0 + seed * 3.0);
  ridge *= smoothstep(0.18, 0.4, br + 0.15);
  return ridge;
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  vec2 p = uv * TILE;
  float cov = 0.0, slope = 0.0, dep = 0.0; vec2 dir = vec2(0.0);
  float sd = uSeed;
  //
  scratchPop(p, 6.0, sd + 1.0, 0.55 * uDensity, uScratchAngle, 0.18, 5.0, 0.012, 0.05, 0.2, cov, dir, slope, dep);
  scratchPop(p, 10.0, sd + 2.0, 0.45 * uDensity, uScratchAngle, 0.35, 3.0, 0.010, 0.08, 0.2, cov, dir, slope, dep);
  //
  scratchPop(p, 4.0, sd + 3.0, 0.40 * uDensity, uScratchAngle + 0.6, 1.6, 7.0, 0.014, 0.12, 0.35, cov, dir, slope, dep);
  //
  scratchPop(p, 3.0, sd + 4.0, 0.22 * uDensity, uScratchAngle + 1.2, 1.6, 4.0, 0.035, 0.10, 1.0, cov, dir, slope, dep);
  cov = clamp(cov, 0.0, 1.0);
  vec2 dn = length(dir) > 1e-4 ? normalize(dir) : vec2(1.0, 0.0);

  //
  vec2 sq = uv + 0.06 * vec2(wmPFbm2(uv, vec2(3.0), 3), wmPFbm2(uv + 0.41, vec2(3.0), 3));
  float smudge = smoothstep(0.08, 0.40, wmPFbm2(sq, vec2(3.0), 4));
  smudge *= 0.55 + 0.45 * wmSat(wmPFbm2(sq * vec2(1.0, 1.0), vec2(4.0, 24.0), 3) * 1.5 + 0.5);

  //
  float pr = 0.0;
  for (int k = 0; k < 1; k++) {
    vec2 c = k == 0 ? vec2(4.5, 5.0) : vec2(11.5, 11.0);
    vec2 q = p - c; q -= TILE * floor(q / TILE + 0.5);
    q = wmRot(k == 0 ? 0.5 : 2.3) * q;
    float m = 1.0 - smoothstep(0.55, 1.0, length(q / vec2(4.2, 5.6)) + 0.3 * wmGNoise2(q * 0.5 + float(k) * 7.0));
    //
    float press = wmSat(0.25 + 1.3 * wmGNoise2(q * 0.45 + 3.0 + float(k))) * smoothstep(-0.2, 0.3, wmGNoise2(q * 1.3 + 9.0 + float(k)));
    pr = max(pr, printRidges(q, float(k) * 5.0 + sd) * m * press);
  }

  //
  float dust = 0.0;
  for (int k = 0; k < 3; k++) {
    float cells = k == 0 ? 20.0 : (k == 1 ? 48.0 : 110.0);
    vec2 g = uv * cells; vec2 ip = floor(g);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(x, y);
      vec3 h = wmHash32(mod(c, cells) + float(k) * 71.0 + sd);
      float prob = k == 0 ? 0.10 : (k == 1 ? 0.10 : 0.08);
      if (h.z > prob) continue;
      vec2 q = (g - c - h.xy) * (TILE / cells);   //
      float rad = (k == 0 ? 0.045 : (k == 1 ? 0.025 : 0.014)) * (0.5 + wmHash12(mod(c, cells) + 7.0 + float(k)));
      float a = atan(q.y, q.x);
      float rr = rad * (0.75 + 0.25 * sin(a * 3.0 + h.x * 20.0) + 0.12 * sin(a * 5.0 + h.y * 9.0));
      dust = max(dust, 1.0 - smoothstep(rr * 0.55, rr, length(q)));
    }
  }

  float low = wmPFbm2(uv, vec2(3.0), 5) * 0.5 + 0.5;
  float mid = wmPFbm2(uv + 0.23, vec2(12.0), 4) * 0.5 + 0.5;
  float grime = wmPFbm2(uv + 0.61, vec2(20.0), 4) * 0.5 + 0.5;
  float film = wmPFbm2(uv + 0.17, vec2(40.0), 3) * 0.5 + 0.5;
  o0 = vec4(cov, dn * 0.5 + 0.5, dep);
  o1 = vec4(slope * 0.5 + 0.5, smudge, pr, dust);
  o2 = vec4(low, mid, grime, film);
}`,
};
