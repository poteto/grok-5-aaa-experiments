export const metalMicro = {
  id: 'metalMicro',
  size: 1024,
  tileMm: 8,
  normalFromHeight: false,
  rawCount: 3,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: { uSeed: 1, uScratchDensity: 1, uScratchAngle: 0.3, uScratchSpread: 1.0, uPrints: 1, uDust: 1 },
  glsl: `
//
vec3 scratches(vec2 uv, float cells, float seed, float density, float ang, float spread, float lenMax, float width) {
  vec2 p = uv * cells;
  vec2 ip = floor(p);
  vec3 acc = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = ip + vec2(x, y);
    vec2 cw = mod(c, cells);
    for (int k = 0; k < 3; k++) {
      vec3 h = wmHash32(cw + seed * 17.0 + float(k) * 101.0);
      vec3 h2 = wmHash32(cw * 1.7 + seed * 3.0 + float(k) * 57.0 + 11.0);
      if (h2.x > density) continue;
      vec2 ctr = c + h.xy;
      float a = ang + (h.z - 0.5) * 2.0 * spread * 3.14159;
      vec2 d = vec2(cos(a), sin(a));
      float len = lenMax * (0.25 + 0.75 * h2.y);
      vec2 q = p - ctr;
      //
      float along = dot(q, d);
      float bend = (h2.z - 0.5) * 0.6;
      float across = dot(q, vec2(-d.y, d.x)) - bend * along * along;
      float t = along / len;
      float ends = 1.0 - smoothstep(0.6, 1.0, abs(t));
      float w = width * (0.5 + h2.z);
      float prof = exp(-across * across / (w * w));
      //
      float br = 0.55 + 0.45 * sin(along * 40.0 * (0.5 + h.x) + h.y * 30.0);
      float s = prof * ends * br * step(abs(t), 1.0);
      acc.x = max(acc.x, s * (0.4 + 0.6 * h2.y));
      acc.y -= s * w;
      acc.z += exp(-across * across / (w * w * 30.0)) * ends * 0.15;
    }
  }
  return acc;
}
//
float fingerprint(vec2 uv, vec2 ctr, float seed, float rot) {
  vec2 q = uv - ctr; q -= floor(q + 0.5); //
  q = wmRot(rot) * q;
  q *= 8.0; //
  vec2 e = q / vec2(5.5, 7.5);
  float patchMask = 1.0 - smoothstep(0.55, 1.0, length(e) + 0.25 * wmGNoise2(q * 0.6 + seed));
  if (patchMask <= 0.0) return 0.0;
  //
  vec2 w = q - vec2(0.0, 1.5);
  float r = length(w * vec2(1.0, 0.8));
  float ang = atan(w.y, w.x);
  float warp = wmGNoise2(q * 0.35 + seed) * 1.2 + 0.4 * sin(ang * 2.0 + seed);
  float ridges = sin((r + warp + 0.15 * ang) * 6.2831 / 0.48);
  float ridge = smoothstep(0.1, 0.8, ridges);
  //
  float press = wmSat(0.6 + 0.8 * wmGNoise2(q * 0.5 + seed * 2.0));
  float pores = step(0.12, wmPNoise2(q * 6.0, vec2(1000.0)));
  return ridge * patchMask * press * (0.75 + 0.25 * pores);
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float sd = uSeed;
  //
  vec3 s1 = scratches(uv, 6.0, sd, 0.55 * uScratchDensity, uScratchAngle, 0.25 * uScratchSpread, 0.9, 0.006);
  vec3 s2 = scratches(uv, 14.0, sd + 5.0, 0.5 * uScratchDensity, uScratchAngle, 0.5 * uScratchSpread, 0.8, 0.012);
  vec3 s3 = scratches(uv, 4.0, sd + 9.0, 0.35 * uScratchDensity, uScratchAngle + 1.3, 1.0, 0.9, 0.004);
  vec3 s4 = scratches(uv, 28.0, sd + 13.0, 0.35 * uScratchDensity, 0.0, 1.0, 0.7, 0.02);
  float scr = max(max(s1.x, s2.x * 0.8), max(s3.x, s4.x * 0.5));
  float hgt = (s1.y + s2.y * 0.5 + s3.y + s4.y * 0.3) * 0.02;
  float haze = wmSat(s1.z + s2.z + s3.z + s4.z);
  //
  float scuffPatch = smoothstep(0.15, 0.45, wmPFbm2(uv, vec2(3.0), 4) + 0.1);
  haze = wmSat(haze + scuffPatch * 0.5 * wmSat(s4.z * 4.0 + s2.z * 2.0));

  //
  float grain = wmPFbm2(uv, vec2(96.0), 3);
  hgt += grain * 0.0004;

  //
  vec2 sq = uv + 0.08 * vec2(wmPFbm2(uv, vec2(2.0), 3), wmPFbm2(uv + 0.37, vec2(2.0), 3));
  float smudge = smoothstep(0.05, 0.35, wmPFbm2(sq, vec2(2.0), 5));
  float drag = wmPFbm2(vec2(sq.x, sq.y) , vec2(4.0, 24.0), 3);
  smudge *= wmSat(0.65 + 0.7 * drag);

  //
  float fp = 0.0;
  if (uPrints > 0.0) {
    fp = max(fingerprint(uv, vec2(0.3, 0.35), sd, 0.4), 0.8 * fingerprint(uv, vec2(0.78, 0.8), sd + 3.0, 2.1));
    fp *= uPrints;
  }

  //
  float dust = 0.0;
  for (int k = 0; k < 3; k++) {
    float cells = k == 0 ? 24.0 : (k == 1 ? 60.0 : 140.0);
    vec2 p = uv * cells;
    vec2 ip = floor(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(x, y);
      vec3 h = wmHash32(mod(c, cells) + float(k) * 71.0 + sd);
      float prob = (k == 0 ? 0.05 : (k == 1 ? 0.06 : 0.05)) * uDust;
      if (h.z > prob) continue;
      vec2 q = p - c - h.xy;
      float rad = (k == 0 ? 0.12 : 0.18) * (0.4 + 1.2 * wmHash12(mod(c, cells) + 7.0 + float(k)));
      float a = atan(q.y, q.x);
      float rr = rad * (0.75 + 0.25 * sin(a * 3.0 + h.x * 20.0) + 0.15 * sin(a * 5.0 + h.y * 9.0));
      dust = max(dust, 1.0 - smoothstep(rr * 0.6, rr, length(q)));
    }
  }
  //
  float fib = 0.0;
  {
    vec2 p = uv * 3.0; vec2 ip = floor(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = ip + vec2(x, y);
      vec3 h = wmHash32(mod(c, 3.0) + 91.0 + sd);
      if (h.z > 0.3 * uDust) continue;
      vec2 q = wmRot(h.x * 6.28) * (p - c - h.xy);
      float along = q.x;
      float curve = 0.15 * sin(along * 5.0 + h.y * 6.0) + 0.3 * along * along;
      float d = abs(q.y - curve);
      fib = max(fib, (1.0 - smoothstep(0.002, 0.005, d)) * (1.0 - smoothstep(0.3, 0.45, abs(along))));
    }
  }
  //
  vec3 wc = wmPWorley(uv * 180.0, vec2(180.0), 1.0);
  float pits = (1.0 - smoothstep(0.05, 0.12, wc.x)) * step(0.93, wc.z);

  float tone = wmPFbm2(uv, vec2(4.0), 4) * 0.5 + 0.5;
  float rbreak = 0.5 + 0.5 * wmPFbm2(uv, vec2(16.0), 4);

  hgt += -pits * 0.002 + dust * 0.004;
  o0 = vec4(scr, haze, smudge, dust);
  o1 = vec4(hgt, rbreak, 0.0, 0.0);
  o2 = vec4(fp, pits, tone, fib);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
  vec4 r1 = texture(uRaw1, uv);
  f0 = texture(uRaw0, uv);
  f1 = vec4(n * 0.5 + 0.5, r1.g);
  f2 = texture(uRaw2, uv);
}`,
};
export const brush = {
  id: 'brush',
  size: 1024,
  tileMm: 4,
  rawCount: 2,
  outputs: ['rgba8', 'rgba8'],
  params: { uSeed: 3, uDepth: 1.0, uCross: 0.0 },
  glsl: `
//
float streak(vec2 uv, float fx, float fy, float seed) {
  return wmPGNoise2(uv * vec2(fx, fy) + seed, vec2(fx, fy));
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float s = uSeed;
  //
  float h = 0.0;
  h += streak(uv, 2.0, 512.0, s) * 0.5;
  h += streak(uv, 3.0, 256.0, s + 1.0) * 0.6;
  h += streak(uv, 2.0, 128.0, s + 2.0) * 0.5;
  h += streak(uv, 4.0, 64.0, s + 3.0) * 0.35;
  h += streak(uv, 1.0, 32.0, s + 4.0) * 0.3;
  //
  float tone = h * 0.5 + 0.5;
  //
  float deep = 0.0;
  for (int k = 0; k < 2; k++) {
    float fy = k == 0 ? 90.0 : 37.0;
    float y = uv.y * fy + float(k) * 0.5;
    float row = floor(y);
    vec3 hh = wmHash32(vec2(mod(row, fy), float(k) + s));
    float c = abs(fract(y) - 0.5 - (hh.x - 0.5) * 0.6);
    float along = wmPNoise2(vec2(uv.x * 6.0, row), vec2(6.0, fy));
    float on = step(0.72, hh.y) * smoothstep(0.35, 0.6, along);
    deep = max(deep, on * exp(-c * c * fy * 0.6 / (0.02 + hh.z * 0.05)) );
  }
  float breakup = wmPFbm2(uv, vec2(8.0, 64.0), 3) * 0.5 + 0.5;
  float hgt = (h * 0.0012 - deep * 0.002) * uDepth;
  o0 = vec4(tone, deep, breakup, 1.0);
  o1 = vec4(hgt, 0.5 + 0.35 * h + 0.3 * deep, 0.0, 0.0);
  o2 = vec4(0.0);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
  f0 = texture(uRaw0, uv);
  f1 = vec4(n * 0.5 + 0.5, clamp(texture(uRaw1, uv).g, 0.0, 1.0));
  f2 = vec4(0.0);
}`,
};
