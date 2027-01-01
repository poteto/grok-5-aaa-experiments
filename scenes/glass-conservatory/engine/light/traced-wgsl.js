import { LAYOUT } from './traced-layout.js';

const f = (v) => (+v).toFixed(6),
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`,
  i3 = (a) => `vec3i(${a.join(', ')})`;
const [AW, AH, AD] = LAYOUT.atlas;
const lv = (L, k) => `fn gtcAt${k}(p: vec3f) -> vec4f {
  let g = (p - ${v3(L.o)}) * ${f(1 / L.cs)} - 0.5;
  let b = floor(g * 0.25); let bi = vec3i(b);
  if (any(g < vec3f(0.0)) || any(bi >= ${i3(L.b)})) { return vec4f(0.0); }
  let e = textureLoad(gtcIdx, bi + vec3i(0, 0, ${L.z}), 0);
  if (e.w < 0.5) { return vec4f(0.0); }
  return vec4f((round(e.xyz * 255.0) * 5.0 + (g - b * 4.0) + 0.5) * GTC_INV, ${f(L.tex ? -L.cs : L.cs)});
}`;
const order = LAYOUT.levels.map((L, k) => k).slice(1);
const texL = order.filter((k) => LAYOUT.levels[k].tex),
  cellL = order.filter((k) => !LAYOUT.levels[k].tex);

export const TRACED_WGSL = /* wgsl */ `
@group(0) @binding(22) var gtcIdx: texture_3d<f32>;
@group(0) @binding(23) var gtcTex: texture_3d<f32>;
const GTC_INV = ${v3([1 / (AW * 20), 1 / (AH * 5), 1 / (AD * 5)])};
const GTC_MAX = ${f(LAYOUT.lmax)};
const GTC_TMAX = ${f(LAYOUT.tmax)};
const GTC_TILT = ${f(LAYOUT.tilt ?? 1.0)};
const GTC_SUNREL = ${f(LAYOUT.sunRel ?? 0.5)};
const GTC_SHEEN = ${f(LAYOUT.sheen ?? 1.0)};
${LAYOUT.levels.map(lv).join('\n')}
struct GtcCell { a: vec3f, b: vec3f, c: vec3f, c2: vec3f, t: vec3f, d: vec3f, m: vec2f, fine: bool };

var<private> gtcLeaf: vec3f = vec3f(1.0, 1.0, -1.0);

var<private> gtcFree: bool = false;

var<private> gtcLoose: bool = false;

fn gtcFind(p: vec3f) -> vec4f {
  var t = vec4f(0.0);
  ${cellL.map((k) => `if (t.w == 0.0) { t = gtcAt${k}(p); }`).join('\n  ')}
  if (t.w == 0.0) { t = gtcAt0(p); }
  return t;
}

fn gtcNear(p: vec3f, off: vec3f, sel: f32) -> vec4f {
  var t = vec4f(0.0); let m = u32(sel); let tl = m & 7u; let cl = m >> 3u;
  ${texL.map((k) => `if (tl == ${k}u) { t = gtcAt${k}(p); }`).join('\n  ')}
  if (t.w == 0.0) {
    let q = p + off;
    ${cellL.map((k) => `if (cl == ${k}u) { t = gtcAt${k}(q); }`).join('\n    ')}
    if (t.w == 0.0) { t = gtcAt0(q); }
  }
  return t;
}
fn gtcChroma(rb0: vec2f) -> vec3f {
  let rb = rb0 * vec2f(2.5, 3.0); return vec3f(rb.x, max((1.0 - 0.2126 * rb.x - 0.0722 * rb.y) / 0.7152, 0.0), rb.y);
}
fn gtcRead(t: vec4f) -> GtcCell {
  var o: GtcCell; o.t = t.xyz; o.fine = t.w < 0.0;
  let A = textureSampleLevel(gtcTex, linSamp, t.xyz, 0.0);
  let B = textureSampleLevel(gtcTex, linSamp, t.xyz + vec3f(0.25, 0.0, 0.0), 0.0);
  let C = textureSampleLevel(gtcTex, linSamp, t.xyz + vec3f(0.5, 0.0, 0.0), 0.0);
  let E = textureSampleLevel(gtcTex, linSamp, t.xyz + vec3f(0.75, 0.0, 0.0), 0.0);
  o.c2 = gtcChroma(E.xy);
  if (o.fine) {
    o.a = vec3f(A.x * A.x * A.x, A.y * A.y * A.y, 0.0) * GTC_MAX; o.m = vec2f(A.z * A.z * GTC_TMAX, (A.w - 0.5) * 3.0);
    let n = B.xyz * 2.0 - 1.0; o.b = n * inverseSqrt(max(dot(n, n), 1e-4));
    o.c = gtcChroma(vec2f(B.w, C.w)); o.d = C.xyz * 2.0 - 1.0;
    return o;
  }
  let pa = vec3f(A.x, A.z, B.x); let pb = vec3f(A.y, A.w, B.y);
  o.a = pa * pa * pa * GTC_MAX; o.b = pb * pb * pb * GTC_MAX;
  o.c = gtcChroma(B.zw); o.m = vec2f(C.x * C.x * GTC_TMAX, 0.0); o.d = C.yzw * 2.0 - 1.0;
  return o;
}

fn gtcMore(c: GtcCell) -> vec2f { return c.m; }
fn gtcLum(c: GtcCell, n: vec3f) -> f32 {
  if (c.fine) {
    let s = dot(n, c.b); let w = smoothstep(-0.35, 0.35, s);
    let k = clamp(1.0 + GTC_TILT * dot(n - c.b, c.d), 0.55, 1.6);
    return mix(c.a.y, c.a.x * k, w);
  }
  return dot(n * n, select(c.b, c.a, n >= vec3f(0.0)));
}

fn gtcCol(c: GtcCell, n: vec3f) -> vec3f {
  if (c.fine) { return mix(c.c2, c.c, smoothstep(-0.35, 0.35, dot(n, c.b))); }
  let w = n * n; let l = w * select(c.b, c.a, n >= vec3f(0.0));
  let up = select(0.5 * (l.x + l.z), l.y + 0.5 * (l.x + l.z), n.y >= 0.0) / max(l.x + l.y + l.z, 1e-5);
  return mix(c.c2, c.c, saturate(up));
}
fn gtcEval(c: GtcCell, n: vec3f) -> vec3f { return gtcCol(c, n) * gtcLum(c, n); }

fn gtcGloss(e: f32, wide: f32, d: vec3f, n: vec3f, R: vec3f, rough: f32, k: f32) -> f32 {
  let c = min(length(d), 0.95); let L = d / max(c, 1e-3);
  let x = saturate(dot(R, L) * 0.8 + 0.2); let x2 = x * x; let x4 = x2 * x2; let x8 = x4 * x4;
  let lobe = mix(x8 * x4 * 7.0, x8 * 5.0, saturate(rough * 1.2)) * GTC_SHEEN;
  let share = c * saturate(dot(n, L) * 2.0 + 0.3);
  return mix(wide, e * (1.0 - share) + e * share * min(lobe, 10.0), k);
}
`;
