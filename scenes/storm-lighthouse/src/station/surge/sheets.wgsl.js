import { SFPS, NS, SK, NSTR } from './sheets.js';

export const NODE = /* wgsl */ `
const NS = ${NS}u; const NST = ${NSTR / 4}u;
fn nkey(b: u32, f: f32) -> vec3f {
  let x = clamp(f, 0.0, 1.0) * ${SK - 1}.0; let i = min(u32(x), ${SK - 2}u); let t = x - f32(i);
  let o = b + 1u + i; let p1 = N_[o].xyz; let p2 = N_[o + 1u].xyz;
  var p0 = 2.0 * p1 - p2; if (i > 0u) { p0 = N_[o - 1u].xyz; }
  var p3 = 2.0 * p2 - p1; if (i < ${SK - 2}u) { p3 = N_[o + 2u].xyz; }
  return 0.5 * (2.0 * p1 + (p2 - p0) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t * t + (3.0 * p1 - p0 - 3.0 * p2 + p3) * t * t * t);
}
struct Nd { p: vec3f, v: vec3f, amt: f32, th: f32, air: f32, age: f32, f: f32 };
fn node(id: u32, s: u32) -> Nd {
  let b = u32(max(IX[id * NS + s], 0)) * NST; let h = N_[b];
  var n: Nd;
  let age0 = fract((u.a.x - f32(s) / ${SFPS}.0) / 24.0 + 1.5) * 24.0 - 12.0;
  let age = clamp(age0, 0.0, h.y); let f = age / h.y; let df = 0.04 / h.y;
  let fa = max(f - df, 0.0); let fb = min(f + df, 1.0);
  n.p = nkey(b, f); n.v = (nkey(b, fb) - nkey(b, fa)) / ((fb - fa) * h.y);
  n.age = age; n.f = f; n.th = h.z; n.air = h.w;
  n.amt = h.x * smoothstep(-0.05, 0.06, age0) * (1.0 - smoothstep(h.y - 0.3, h.y, age0));
  return n;
}`;
