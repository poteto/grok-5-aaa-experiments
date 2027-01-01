const GEN = `
float lbCells(vec2 uv, vec2 per, float density, float len, float wid, float seed) {
  vec2 p = uv * per;
  vec2 i = floor(p);
  float m = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y);
    vec3 h = wmHash32(mod(c, per) + seed);
    if (h.z > density) continue;
    vec2 d = (p - c - h.xy) / vec2(len * (0.6 + 0.8 * fract(h.z * 13.7)), wid);
    m = max(m, 1.0 - smoothstep(0.5, 1.0, length(d)));
  }
  return m;
}
float lbStipple(vec2 uv) {
  vec3 a = wmPWorley(uv * 96.0, vec2(96.0), 1.0);
  vec3 b = wmPWorley(uv * 180.0 + 5.0, vec2(180.0), 1.0);
  return wmSat((sqrt(wmSat(1.0 - a.x * a.x * 1.6)) * (0.55 + 0.45 * a.z) * 0.65 + sqrt(wmSat(1.0 - b.x * b.x * 1.6)) * 0.35) * 1.1);
}
void wmGen(vec2 uv, out vec4 o0, out vec4 o1, out vec4 o2) {
  //
  float h = lbStipple(uv);
  vec2 e = vec2(uTexel.x, 0.0);
  vec2 g = vec2(lbStipple(uv + e.xy) - h, lbStipple(uv + e.yx) - h);
  float tone = wmSat(0.5 + 1.3 * wmPFbm2(uv, vec2(4.0), 4));
  o0 = vec4(0.5 - g * 1.2, h, tone);

  //
  float warp = wmPFbm2(uv + 0.31, vec2(3.0, 2.0), 3) * 5.0 + wmPFbm2(uv + 0.57, vec2(8.0, 6.0), 2) * 0.8;
  float rc = uv.y * 36.0 + warp + 0.6 * sin(uv.y * WM_TAU * 5.0 + 1.0) + 0.4 * sin(uv.y * WM_TAU * 11.0);
  float ri = floor(rc), t = rc - ri;
  float rv = wmHash12(vec2(mod(ri, 36.0), 7.0));
  float late = smoothstep(0.55 + 0.15 * rv, 0.93, t) * (1.0 - smoothstep(0.93, 1.0, t));
  o1 = vec4(late, rv, wmSat(0.5 + 1.4 * wmPFbm2(uv + 0.11, vec2(3.0, 8.0), 3)), wmSat(0.5 + 1.5 * wmPFbm2(uv + 0.73, vec2(16.0, 4.0), 3)));

  //
  float pores = lbCells(uv, vec2(96.0, 192.0), 0.6, 0.6, 0.3, 3.0);
  float rays = lbCells(uv, vec2(24.0, 48.0), 0.55, 0.55, 0.16, 11.0);
  float fib = wmPGNoise2(uv * vec2(6.0, 128.0), vec2(6.0, 128.0)) * 0.6 + wmPGNoise2(uv * vec2(12.0, 320.0) + 3.0, vec2(12.0, 320.0)) * 0.4;
  float scr = lbCells(vec2(uv.x + uv.y, uv.y), vec2(6.0, 40.0), 0.25, 1.2, 0.06, 21.0);
  o2 = vec4(pores, rays, wmSat(0.5 + fib), scr);
}`;
const benchGen = {
  id: 'benchLite',
  size: 1024,
  tileMm: 16,
  outputs: ['rgba8', 'rgba8', 'rgba8'],
  params: {},
  glsl: GEN,
};
const SURFACE = `
void materialSurface(in SurfaceInput si, inout Surface s) {
  vec3 lp = si.localPos;
  vec3 c = s.baseColor;
  float rough = s.roughness;
  vec4 m = si.color;
  if (uLbMode.x < 0.5) {
    vec2 p = lp.xz;
    vec4 a = texture(tLbMat, p / 16.0);
    float big = texture(tLbMat, mat2(0.8, 0.6, -0.6, 0.8) * p / 150.0).a;
    float mid = texture(tLbMat, p / 53.0 + 0.37).a;
    c *= (0.92 + 0.2 * (a.b - 0.5)) * (1.0 + (big - 0.5) * 0.2 + (mid - 0.5) * 0.1);
    rough -= (a.b - 0.5) * 0.1;
    float rub = smoothstep(0.2, 0.8, m.r * 0.7 * (0.4 + mid));
    c = mix(c, c * 1.35 + 0.008, rub);
    rough = mix(rough, 0.45, rub);
    float grime = saturate((m.b + m.g * 0.7) * 0.5 * (0.55 + 0.9 * mid));
    c = mix(c, uLbC0, grime * 0.75);
    float oil = saturate(m.a * 0.6 * smoothstep(0.35, 0.65, mid));
    c *= 1.0 - oil * 0.25;
    rough = mix(rough, 0.2, oil * 0.8);
    c = mix(c, vec3(0.52, 0.49, 0.45), 0.02 * smoothstep(0.35, 0.75, big) * (1.0 - rub));
    vec2 n = (a.xy - 0.5) * 2.0 * (1.0 - rub * 0.6) * uLbMode.y;
    s.normal = normalize(s.normal + si.objToWorld * vec3(n.x, 0.0, n.y));
    s.occlusion = 1.0 - m.g * 0.6;
  } else {
    vec3 an = abs(si.localNormal);
    vec2 p = an.y > an.z ? lp.xz : lp.xy;
    if (an.x > 0.7) p = lp.zy;
    //
    vec2 du = fwidth(si.uv); vec3 dp = fwidth(lp);
    if (length(du) > 0.3 * length(dp)) p = si.uv;
    //
    float staveTone = 1.0;
    if (uLbStave.x > 0.0) {
      float sz = (lp.z + uLbStave.y) / uLbStave.x;
      float id = floor(sz);
      float h = fract(id * 0.618034 + 0.31);
      p += vec2(h * 397.0, fract(h * 7.13) * 113.0) * min(uLbStave.w, 1.0);
      float seam = min(fract(sz), 1.0 - fract(sz)) * uLbStave.x;
      staveTone = (1.0 + (h - 0.5) * 0.2 * uLbStave.w) * (1.0 - (1.0 - smoothstep(0.0, max(fwidth(lp.z) * 1.2, 0.1), seam)) * uLbStave.z);
    }
    vec4 f = texture(tLbWood, p / vec2(480.0, 120.0));
    vec4 d = texture(tLbDetail, p / vec2(64.0, 32.0));
    c = mix(c, uLbC0, f.r * uLbMode.z) * (1.0 + (f.g - 0.5) * 0.1) * (0.88 + 0.24 * f.b) * (1.0 + (d.b - 0.5) * 0.2);
    c *= staveTone * (1.0 - d.r * 0.3);
    c = mix(c, uLbC1, d.g * uLbMode.w);
    float rub = saturate(m.r * 0.8 * (0.55 + 0.9 * f.a));
    c = mix(c, uLbC2, saturate(rub * 0.36 + d.a * (0.1 + rub) * 0.4));
    c = mix(c, vec3(0.07, 0.05, 0.035), saturate(m.g * 0.4 + m.b * 0.35 * f.a));
    c *= 1.0 - m.b * 0.22;
    rough += d.r * 0.1 - rub * 0.08 - m.a * 0.06 + (f.a - 0.5) * 0.08;
    s.normal = normalize(s.normal + si.bitangent * ((d.b - 0.5) * 0.06 + (f.r - 0.2) * 0.02) * uLbMode.y);
    s.occlusion = 1.0 - m.g * 0.6;
  }
  s.baseColor = c;
  s.roughness = clamp(rough, 0.1, 1.0);
}`;
const v3 = { type: 'vec3', default: [0, 0, 0] };
export const LITE_BENCH_MODEL = {
  params: {
    lbMode: { type: 'vec4', default: [0, 1, 0, 0] },
    lbStave: { type: 'vec4', default: [0, 0, 0, 0] },
    lbC0: v3,
    lbC1: v3,
    lbC2: v3,
  },
  textures: { lbMat: { srgb: false }, lbWood: { srgb: false }, lbDetail: { srgb: false } },
  surface: SURFACE,
};
const tex = (bake) => {
  const t = bake(benchGen);
  return { lbMat: t[0], lbWood: t[1], lbDetail: t[2] };
};
export function liteMat(mat, bake) {
  const p = mat.params;
  return {
    model: 'wm.lite.bench',
    textures: tex(bake),
    params: { baseColor: p.baseColor, roughness: p.roughness, lbMode: [0, 0.6 * p.detail, 0, 0], lbC0: p.grimeColor },
  };
}
export function oiled(c, oil) {
  const w = c.map((v) => Math.max(v, 1e-4) ** (1 + 0.35 * oil) * (1 + 0.1 * oil));
  const l = 0.2126 * w[0] + 0.7152 * w[1] + 0.0722 * w[2];
  return w.map((v) => Math.max(l + (v - l) * (1 + 0.25 * oil), 0));
}
export function liteWood(mat, bake) {
  const p = mat.params,
    f = p.finish;
  const o = (c) => oiled(c, f.oil);
  return {
    model: 'wm.lite.bench',
    textures: tex(bake),
    params: {
      baseColor: o(p.early),
      roughness: f.roughness,
      lbMode: [1, 1, p.ring.contrast * 0.7, p.rays.fleck * 0.7],
      lbStave: [p.stave.width || 0, p.stave.offset || 0, p.stave.glue ?? 0.5, p.stave.variation ?? 1],
      lbC0: o(p.late),
      lbC1: o(p.rayColor),
      lbC2: p.wearColor,
    },
  };
}
