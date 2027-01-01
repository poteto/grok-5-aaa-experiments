import { tonemap } from '../tonemap.js';
import { LOOK } from './medium.js';
import { lookWGSL } from '../x/gladelook.js';
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x, d) => (Number.isFinite(x) ? x : d);
const rgb = (x, d = [1, 1, 1]) =>
  Array.isArray(x) || ArrayBuffer.isView(x)
    ? [0, 1, 2].map((i) => num(x[i], d[i]))
    : x && typeof x === 'object'
      ? [num(x.r, d[0]), num(x.g, d[1]), num(x.b, d[2])]
      : d;
const normY = (c) => {
  const y = Math.max(lum(c), 1e-4);
  return c.map((v) => v / y);
};
const kel = (x) => (Math.abs(num(x, 0)) > 100 ? cl(-Math.log2(x / 6500) * 2.5, -2, 2) : num(x, 0));
const warm = (w, t = 0) => {
  w = cl(w, -2, 2);
  t = cl(t, -2, 2);
  return normY([Math.exp(0.16 * w + 0.05 * t), Math.exp(-0.1 * t), Math.exp(-0.26 * w + 0.05 * t)]);
};
const tone = (x) => (typeof x === 'number' ? warm(kel(x)) : rgb(x).map((v) => cl(v, 0, 4)));
const pick = (g, ...k) => {
  for (const n of k) if (g[n] !== undefined && g[n] !== null) return g[n];
};
export function packGrade(g) {
  g = g && typeof g === 'object' ? g : {};
  const e = cl(num(g.exposure, 1), 0.1, 10) * 2 ** cl(num(pick(g, 'ev', 'stops'), 0), -4, 4);
  const wb = warm(kel(pick(g, 'warmth', 'temperature', 'temp')), num(g.tint, 0)),
    wh = rgb(pick(g, 'white', 'whiteBalance'));
  const sh = tone(pick(g, 'shade', 'shadows', 'shadowTint', 'shadowsTint')),
    li = tone(pick(g, 'light', 'highlights', 'highlightTint', 'highlightsTint'));
  const base = [0, 1, 2].map((i) => e * wb[i] * cl(wh[i], 0, 4) * LOOK.white[i]);
  const shd = base.map((v, i) => v * sh[i] * LOOK.shade[i]),
    lit = base.map((v, i) => v * li[i] * LOOK.light[i]);
  const off = typeof g.lift === 'object' && g.lift ? rgb(g.lift, [0, 0, 0]).map((v) => cl(v, -0.2, 0.2)) : [0, 0, 0];
  if (off.some((v) => v)) {
    const m = (off[0] + off[1] + off[2]) / 3;
    for (let i = 0; i < 3; i++) shd[i] *= Math.max(0, 1 + 8 * (off[i] - m));
  }
  const lift = LOOK.lift + (typeof g.lift === 'number' ? g.lift : (off.reduce((a, b) => a + b, 0) / 3) * 8);
  return new Float32Array([
    ...shd,
    cl(num(g.contrast, 1), 0.3, 2.5),
    ...lit,
    LOOK.sat * cl(num(pick(g, 'sat', 'saturation'), 1), 0, 2.5),
    cl(lift, -0.8, 3),
    0,
    0,
    0,
  ]);
}
const q4 = (x) => +x.toFixed(4),
  G_RICH = LOOK.rich ?? 0,
  R0 = q4(G_RICH),
  R1 = q4(G_RICH * 0.35),
  R2 = q4(G_RICH * 0.45),
  CV = q4(LOOK.curve ?? 0);
const N = packGrade();
const v4 = (i) => `vec4f(${[...N.slice(i, i + 4)].map((x) => x.toFixed(5)).join(',')})`;
export const GRADE_WGSL = lookWGSL(`
struct GradeU { g0: vec4f, g1: vec4f, g2: vec4f };
const GRADE_N0 = ${v4(0)}; const GRADE_N1 = ${v4(4)}; const GRADE_N2 = ${v4(8)};
fn L_(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn gradeLook(c0: vec3f, G: GradeU) -> vec3f {
  var c = max(c0, vec3f(0.0)) * mix(G.g0.rgb, G.g1.rgb, smoothstep(0.03, 0.6, L_(c0)));
  let l = max(L_(c), 1e-6);
  var k = 1.0 + G.g2.x * (1.0 - smoothstep(0.0, 0.14, l));
  if (abs(G.g0.w - 1.0) > 0.001) { k *= clamp(pow(l / 0.25, G.g0.w - 1.0), 0.4, 2.5); }
  c *= k;
  // golden richness: sunlit warm colours gain a little light and chroma
  let mx = max(c.x, max(c.y, c.z)) + 1e-5; let wm = saturate((c.x - c.z) / mx * 2.0 - 0.3) * saturate((c.x - c.y) / mx * 8.0 + 0.6) * smoothstep(0.02, 0.25, l);
  c *= vec3f(1.0 + ${R1.toFixed(4)} * wm, 1.0 + ${R2.toFixed(4)} * wm, 1.0);
  var o = tonemap(c);
  // gentle S contrast carried by luminance
  let y0 = L_(o); o = saturate(o * (1.0 + ${CV.toFixed(4)} * (y0 * (3.0 - 2.0 * y0) - 1.0)));
  let y = L_(o);
  // stronger colours take less extra saturation
  let ch = max(o.x, max(o.y, o.z)) - min(o.x, min(o.y, o.z));
  let s = select(G.g1.w, 1.0 + (G.g1.w - 1.0) * (1.0 - smoothstep(0.45, 0.95, ch)), G.g1.w > 1.0) + ${R0.toFixed(4)} * wm * (1.0 - smoothstep(0.4, 0.85, ch));
  // extra saturation stops short of clipping the weakest channel
  let mn = min(o.x, min(o.y, o.z));
  return saturate(y + (o - y) * min(s, max(1.0, (y - 0.35 * mn) / max(y - mn, 1e-4))));
}
`);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const tmp = [0, 0, 0];
export function gradeLook(c, o, g) {
  const G = g && g.length === 12 ? g : g ? packGrade(g) : N,
    m = ss(0.03, 0.6, lum(c));
  for (let i = 0; i < 3; i++) tmp[i] = Math.max(c[i], 0) * (G[i] + (G[i + 4] - G[i]) * m);
  const l = Math.max(lum(tmp), 1e-6);
  let k = 1 + G[8] * (1 - ss(0, 0.14, l));
  if (Math.abs(G[3] - 1) > 0.001) k *= cl(Math.pow(l / 0.25, G[3] - 1), 0.4, 2.5);
  for (let i = 0; i < 3; i++) tmp[i] *= k;
  const mx = Math.max(tmp[0], tmp[1], tmp[2]) + 1e-5,
    wm =
      cl(((tmp[0] - tmp[2]) / mx) * 2 - 0.3, 0, 1) * cl(((tmp[0] - tmp[1]) / mx) * 8 + 0.6, 0, 1) * ss(0.02, 0.25, l);
  tmp[0] *= 1 + R1 * wm;
  tmp[1] *= 1 + R2 * wm;
  tonemap(tmp, o);
  const y0 = lum(o),
    kc = 1 + CV * (y0 * (3 - 2 * y0) - 1);
  for (let i = 0; i < 3; i++) o[i] = cl(o[i] * kc, 0, 1);
  const y = lum(o),
    ch = Math.max(o[0], o[1], o[2]) - Math.min(o[0], o[1], o[2]);
  const s0 = G[7] > 1 ? 1 + (G[7] - 1) * (1 - ss(0.45, 0.95, ch)) : G[7];
  const mn = Math.min(o[0], o[1], o[2]),
    s = Math.min(s0 + R0 * wm * (1 - ss(0.4, 0.85, ch)), Math.max(1, (y - 0.35 * mn) / Math.max(y - mn, 1e-4)));
  for (let i = 0; i < 3; i++) o[i] = cl(y + (o[i] - y) * s, 0, 1);
  return o;
}
