export const clothWeave = {
  id: 'clothWeave',
  size: 512,
  tileMm: 8,
  rawCount: 3,
  outputs: ['srgb', 'rgba8', 'rgba8'],
  params: {
    uSeed: 2,
    uThreads: 32,
    uColor: [0.8, 0.8, 0.78],
    uColor2: [0.62, 0.68, 0.78],
    uStripe: 0.0,
    uWear: 0.5,
    uSlub: 0.5,
    uWeave: 0.0,
  },
  glsl: `
float cwH(float x, float s) { return wmHash12(vec2(x, s)); }
//
float cwProf(float x) { float a = wmSat(1.0 - x * x); return sqrt(a) * (0.75 + 0.25 * a); }

void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  float N = uThreads;
  bool oxford = uWeave > 0.5;
  //
  vec2 wander = vec2(wmPGNoise2(uv * 4.0 + uSeed, vec2(4.0)), wmPGNoise2(uv * 4.0 + uSeed + 9.0, vec2(4.0))) * 0.35;
  vec2 p = uv * N + wander;
  //
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float warpId = mod(cell.x, N), weftId = mod(cell.y, N);

  //
  float over;
  if (oxford) over = mod(floor(cell.x / 2.0) + cell.y, 2.0);
  else over = mod(cell.x + cell.y, 2.0);

  //
  float warpT = 0.92 + 0.16 * uSlub * wmPGNoise2(vec2(warpId * 2.0 + 0.5, uv.y * 5.0 + cwH(warpId, 1.0) * 5.0), vec2(N * 2.0, 5.0));
  float weftT = 0.92 + 0.16 * uSlub * wmPGNoise2(vec2(uv.x * 5.0 + cwH(weftId, 2.0) * 5.0, weftId * 2.0 + 0.5), vec2(5.0, N * 2.0));
  if (oxford) weftT *= 1.08;
  float wx = (f.x - 0.5) * 2.0 / warpT;
  float wy = (f.y - 0.5) * 2.0 / weftT;
  float warpProf = cwProf(wx);
  float weftProf = cwProf(wy);

  //
  float cw = cos((f.y - 0.5) * 3.14159);
  float cf = cos((f.x - 0.5) * 3.14159);
  float warpLift = over > 0.5 ? 0.55 + 0.25 * cw : 0.55 - 0.25 * cw;
  float weftLift = over > 0.5 ? 0.55 - 0.25 * cf : 0.55 + 0.25 * cf;
  float warpZ = warpProf * warpLift;
  float weftZ = weftProf * weftLift;
  float h = max(warpZ, weftZ);
  float isWarp = step(weftZ, warpZ);

  //
  float fibW = wmPNoise2(vec2(p.x * 6.0 + p.y * 6.0, p.y * 2.0), vec2(N * 6.0, N * 2.0));
  float fibF = wmPNoise2(vec2(p.x * 2.0, p.y * 6.0 + p.x * 6.0), vec2(N * 2.0, N * 6.0));
  float fib = mix(fibF, fibW, isWarp);
  h += (fib - 0.5) * 0.06;

  //
  float fuzz = 0.0;
  {
    vec2 q = uv * 12.0; vec2 iq = floor(q);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = iq + vec2(i, j);
      vec3 hh = wmHash32(mod(c, 12.0) + uSeed * 7.0);
      if (hh.z > 0.4 * uWear + 0.1) continue;
      vec2 d = vec2(cos(hh.x * 6.28), sin(hh.x * 6.28));
      vec2 r = q - c - hh.xy;
      float t = dot(r, d);
      float x = dot(r, vec2(-d.y, d.x)) + 0.5 * t * t * (hh.y - 0.5);
      fuzz = max(fuzz, (1.0 - smoothstep(0.008, 0.025, abs(x))) * (1.0 - smoothstep(0.25, 0.55, abs(t))));
    }
  }

  //
  float threadTint = mix(cwH(weftId, 3.0 + uSeed), cwH(warpId, 7.0 + uSeed), isWarp);
  vec3 col = uColor * (0.95 + 0.07 * threadTint) * (0.95 + 0.08 * fib);
  float stripe = step(0.5, fract(uv.x * 4.0)) * uStripe;
  col = mix(col, uColor2 * (0.95 + 0.07 * threadTint), stripe * (0.25 + 0.75 * isWarp));
  if (oxford) col = mix(col, uColor2 * (0.95 + 0.07 * threadTint), isWarp * 0.85);
  float cav = smoothstep(0.1, 0.6, h);
  col *= 0.86 + 0.14 * cav;
  col = mix(col, col * 1.06 + 0.02, fuzz * 0.6);
  o0 = vec4(col, fuzz);
  o1 = vec4(h * 0.07, 0.85 + 0.1 * fib, 0.0, 0.0);
  o2 = vec4(cav, h, isWarp, fuzz);
}`,
  resolve: `
void wmResolve(vec2 uv, out vec4 f0, out vec4 f1, out vec4 f2) {
  vec2 e = uTexel;
  float hl = texture(uRaw1, uv - vec2(e.x, 0.0)).r, hr = texture(uRaw1, uv + vec2(e.x, 0.0)).r;
  float hd = texture(uRaw1, uv - vec2(0.0, e.y)).r, hu = texture(uRaw1, uv + vec2(0.0, e.y)).r;
  vec3 n = normalize(vec3(-(hr - hl) / (2.0 * uTexelMm), -(hu - hd) / (2.0 * uTexelMm), 1.0));
  f0 = texture(uRaw0, uv);
  f1 = vec4(n * 0.5 + 0.5, texture(uRaw1, uv).g);
  f2 = texture(uRaw2, uv);
}`,
};
export const clothNeutral = {
  id: 'clothNeutral',
  cpu() {
    const one = (v) => ({ width: 1, height: 1, data: new Float32Array(v), format: 'rgba8', repeat: true });
    return [one([0.8, 0.8, 0.78, 1]), one([0.5, 0.5, 1, 1]), one([1, 0.88, 0.5, 1])];
  },
};
