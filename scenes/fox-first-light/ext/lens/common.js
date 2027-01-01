import { COMMON, COC } from '../../modules/post/common.js';

export const sub = (s, a, b) => {
  if (!s.includes(a)) throw new Error('lens: missing ' + a.slice(0, 80));
  return s.split(a).join(b);
};
export const between = (s, a, b, r) => {
  const i = s.indexOf(a),
    j = s.indexOf(b, i + a.length);
  if (i < 0 || j < 0) throw new Error('lens: missing ' + a.slice(0, 80));
  return s.slice(0, i) + r + s.slice(j);
};

export const XU = /* wgsl */ `
struct LensU {
  a: vec4f,  // x master, y toe, z shoulder, w key softening
  b: vec4f,  // x background calm, y diffusion, z grain, w vignette (stops)
  c: vec4f,  // xy output size, zw 1/size
  d: vec4f,  // x bokeh rim, y layering, z highlight glow, w onset
  e: vec4f,  // x subject presence, y rim ease, z focus hold px, w debug
  f: vec4f,  // x background exposure, y background chroma, z subject chroma, w shadow open on subject
  g: vec4f,  // x subject sharpening gain, y share of the tone changes kept off the subject, z mip bias, w share of defocused depth weights
  h: vec4f,  // x blur gain near focus relative to the far gain, yz ramp (in CoC share u), w
};
@group(1) @binding(11) var<uniform> X: LensU;
fn lin(p: vec2i, dim: vec2u) -> vec2i { return clamp(vec2i((vec2f(p) + 0.5) * X.c.zw * vec2f(dim)), vec2i(0), vec2i(dim) - 1); }
// raw thin-lens CoC, full-res px
fn lraw(d: f32) -> f32 { return U.b.y - d * U.l.x; }
fn lhold(m: f32) -> f32 { let h = X.e.z; return mix(max(m - h * smoothstep(0.0, h * 2.0 + 1e-3, m), 0.0), m, smoothstep(h * 2.0, h * 8.0 + 1e-3, m)); }
// Far blur radius. The extra blur is held back through the middle distance, where the landmark trees and
// fallen trunks stand, and opens up behind them.
fn lfar(c: f32) -> f32 {
  let u = c / max(U.b.y, 1e-3);
  let s = lhold(c * mix(X.h.x, 1.0, smoothstep(X.h.y, X.h.z, u)));
  let r = s / U.b.z; let r2 = r * r;
  return s * inverseSqrt(sqrt(1.0 + r2 * r2));
}
fn lshape(c: f32) -> f32 { if (c < 0.0) { return -min(-nearCap(-lhold(-c)), U.b.z); } return lfar(c); }
`;

export const LCOC = sub(
  sub(
    COC,
    'fn nearD(d: f32) -> f32 { return smoothstep(0.7, 2.5, -cocD(d)); }',
    'fn nearD(d: f32) -> f32 { let t = sat1(d * U.e.w + U.h.z); return t * t * (3.0 - 2.0 * t); }',
  ),
  'fn nearD4(d: vec4f) -> vec4f { return smoothstep(vec4f(0.7), vec4f(2.5), -cocD4(d)); }',
  'fn nearD4(d: vec4f) -> vec4f { let t = clamp(d * U.e.w + U.h.z, vec4f(0.0), vec4f(1.0)); return t * t * (3.0 - 2.0 * t); }',
);

export const LC = COMMON + LCOC + XU + '@group(1) @binding(7) var<uniform> U: PostU;\n';
