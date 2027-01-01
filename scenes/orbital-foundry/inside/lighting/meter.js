//
import { LT_MATH, LT_TRACE, LT_UNIF, LT_ENV, LT_CACHE, LT_LIGHTFN } from './wgsl.js';
export const MW = 64,
  MH = 36;
export const METER =
  LT_MATH +
  LT_UNIF +
  LT_TRACE(0, 2) +
  LT_CACHE(0, 4) +
  LT_ENV(0, 6) +
  LT_LIGHTFN +
  /* wgsl */ `
struct MU { cam: vec4f, f: vec4f, r: vec4f, u: vec4f, l: array<LtLight, 16> }
@group(0) @binding(0) var<uniform> ltU: LtU;
@group(0) @binding(1) var<uniform> M: MU;
@group(0) @binding(8) var<storage, read_write> out_: array<f32>;
@compute @workgroup_size(8, 4) fn meter(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${MW}u || g.y >= ${MH}u) { return; }
  let q = (vec2f(g.xy) + 0.5) / vec2f(${MW}.0, ${MH}.0) * 2.0 - 1.0;
  let d = normalize(M.f.xyz + M.r.xyz * q.x + M.u.xyz * q.y);
  let h = ltTrace(M.cam.xyz, d, 1e6, false);
  var v = -1.0; var open = -1.0;
  if (h.id != 0xffffffffu) {
    let x = M.cam.xyz + d * h.t; let I = ltIrradiance(x, h.n); var E = I.E + I.resp;
    let o = x + h.n * ltU.g1.x * 2.0; let c = max(dot(h.n, ltU.sun.xyz), 0.0);
    if (c > 0.0) { E += ltU.sunC.rgb * (c * ltVis(o, ltU.sun.xyz, 1e6) / LT_PI); }
    for (var i = 0; i < min(i32(M.cam.w), 16); i++) { let s = ltSample(M.l[i], x, h.n); let k = max(dot(h.n, s.l), 0.0);
      if (k * ltLum(s.E) > 1e-3) { E += s.E * (k / LT_PI) * ltVis(o, s.l, max(s.dist - M.l[i].c.w, 0.0)); } }
    let sc = h.t * M.f.w; let B = ltOnb(ltU.sun.xyz); let an = f32(g.x * 7u + g.y * 13u);
    open = ltVis(x + h.n * ltU.g1.x * 2.0 + (B[0] * cos(an) + B[1] * sin(an)) * sc * 0.6 - d * min(h.t * 0.3, sc * 0.5), ltU.sun.xyz, 1e6);
    v = ltLum(unpack4x8unorm(ltPrims[h.id].alb).rgb * E);
  }
  out_[g.y * ${MW}u + g.x] = v; out_[${MW * MH}u + g.y * ${MW}u + g.x] = open;
}`;
