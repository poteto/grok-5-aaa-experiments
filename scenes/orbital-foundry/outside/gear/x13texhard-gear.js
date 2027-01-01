import { texhardOn, texhardLib } from './x13texhard-core.js';
import { texhardRelief, texhardReliefWgsl } from './x13texhard-relief.js';
const SRC = `
fn $gear(s0: MkSurf, uv0: vec2f, F: GwFrame, kind: u32, pk: vec4f, f: f32, T: vec3f, B: vec3f, tc: f32) -> MkSurf {
  var s = s0; var uv = uv0; var a = select(0.4 + tc, 0.0, F.zone == 5u);
  let m = kind == 3u || kind == 10u; let l = mk_lum(pk.rgb); let p = F.p; let zn = F.zone;
  var k = select(select(4u, 3u, kind == 9u), select(0u, 1u, kind == 10u || zn == 7u), m);
  if (kind == 8u && pk.a < 0.6) {
    let id = floor(uv.x / 2.0); let q = vec2f(uv.x - id * 2.0, uv.y) - 0.5;
    if (id < 3.0 || id > 4.0 || (id == 4.0 && q.y > 0.22) || f > 0.001) { return s; }
    s.albedo = vec3f(0.74, 0.73, 0.69); k = 11u;
    uv = vec2f(0.032 + 0.064 * select(id - 2.0, 0.0, id == 3.0 && zn == 5u), 0.032) + q * 0.06;
    a = 0.0;
  } else if (!(m || kind == 1u || kind == 9u) || f > 0.003 || l < select(0.02, 0.05, kind == 1u)) { return s; }
  else if (zn == 5u && m) {
    let r = p.xy - vec2f(0.0, 0.125); let sx = sign(p.x); a = 1.0;
    if (p.z > 0.0455 && length(r) < 0.045) { k = 9u; uv = vec2f(atan2(r.y, r.x) * 0.04074, min(p.z - 0.04, 0.14)); }
    else if (l < 0.1) {
      k = 8u; uv = vec2f(uv.x, 0.165 + abs(fract(uv.y / 0.14) - 0.5) * 0.14);
      if (abs(p.x) > 0.0315 && abs(p.y - 0.12) < 0.031 && abs(p.z + 0.03) < 0.076) { uv = vec2f(0.128 - (p.z + 0.03) * sx, 0.08 - 0.04 * sx + p.y - 0.12); }
    }
  } else if (zn == 7u && kind == 3u && abs(F.n.y) < 0.7) {
    let vr = F.vr & 15u;
    let h = select(select(0.0075, 0.01, vr == 2u), select(0.0125, 0.015, vr == 5u), vr >= 4u);
    if (vr != 1u && abs(p.y - h) < 0.015) { k = 9u; uv = vec2f(atan2(p.x, p.z) * 0.12222, 0.16 + p.y - h); }
  }
  return $ap(s, uv, k, f, T, B, min(a, 1.0));
}
`;
const SRC4 = `
fn $rel(s: MkSurf, i: MkIn, F: GwFrame, kind: u32, pk: vec4f, uv: vec2f, gx: vec2f, gy: vec2f, T: vec3f, B: vec3f) -> MkSurf {
  if (F.zone != 5u) { return s; }
  let p = F.p; let r = p.xy - vec2f(0.0, 0.125); let rad = length(r);
  var q = uv; var qx = gx; var qy = gy; var a = T; var b = B; var k = 9u;
  if (kind == 9u) { k = 1u; }
  else if (kind == 1u) { if (p.y < -0.09 && mk_lum(pk.rgb) < 0.1) { k = 1u; q *= 1.3; qx *= 1.3; qy *= 1.3; } }
  else if (kind == 3u || kind == 10u) {
    if (p.z > 0.0455 && rad < 0.045) {
      if ((p.z > 0.08 && p.z < 0.098) || (p.z > 0.1225 && p.z < 0.1365) || (p.z > 0.155 && p.z < 0.168) || (p.z > 0.18 && p.z < 0.2)) {
        let tg = vec3f(r.y, -r.x, 0.0) / max(rad, 1e-4); let sc = 0.04074 / max(rad, 0.01);
        let u = gw_in(F.cs, i.dpx); let v = gw_in(F.cs, i.dpy);
        k = 2u; q = vec2f(atan2(r.x, r.y) * 0.04074, p.z); qx = vec2f(dot(u, tg) * sc, u.z); qy = vec2f(dot(v, tg) * sc, v.z);
        a = gw_out(F.cs, tg); b = gw_out(F.cs, vec3f(0.0, 0.0, 1.0));
      }
    } else if (abs(p.x) > 0.0315 && abs(F.n.x) > 0.5) {
      let l = vec2f(p.z + 0.03, p.y - 0.12); let e = abs(l - vec2f(0.028, 0.0));
      if ((e.x < 0.019 && e.y < 0.012) || length(abs(l) - vec2f(0.062, 0.018)) < 0.0055) {
        k = 0u; q = l + 0.128; qx = gw_in(F.cs, i.dpx).zy; qy = gw_in(F.cs, i.dpy).zy;
        a = gw_out(F.cs, vec3f(0.0, 0.0, 1.0)); b = gw_out(F.cs, vec3f(0.0, 1.0, 0.0));
      }
    }
  }
  if (k > 8u) { return s; }
  let w = x13texhard_grw(i);
  if (w <= 0.0) { return s; }
  return x13texhard_grl(s, q, k, qx, qy, a, b, w);
}
`;
export const x13texhardGear =
  texhardLib('g', SRC) + (texhardRelief ? texhardReliefWgsl('g') + texhardLib('g', SRC4, false) : '');
export const x13texhardGearCall = texhardOn
  ? '\n  o.s = x13texhard_ggear(o.s, uv, Fr, kind, pk, f, T, B, tch.x);' +
    (texhardRelief ? '\n  o.s = x13texhard_grel(o.s, i, Fr, kind, pk, uv, gx, gy, T, B);' : '')
  : '';
