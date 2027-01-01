const HEAD = `
  var s = s0;
  let f = max(max(length(i.dpx), length(i.dpy)), 1e-5);
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + vec3f(1e-6));
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let uv = i.uv;`;
const bump = (n) => `s.n = normalize(s.n - (T * ${n}.x + B * ${n}.y));`;
export const SHADERS = {
  sfFoil: `
fn sfFoil_c(p: vec2f, k: u32) -> vec3f {
  let c = floor(p); let q = fract(p);
  var best = 9.0; var second = 9.0; var g = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2f(f32(x), f32(y)); let id = vec2i(c + o);
    let r = mk_h2v(id, k); let d = o + r - q; let l = dot(d, d);
    if (l < best) { second = best; best = l; g = mk_h2v(id, k + 7u) - 0.5; } else if (l < second) { second = l; }
  } }
  return vec3f(g, sqrt(second) - sqrt(best));
}
fn sfFoil(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let w = vec2f(mk_vn(uv * 9.0, 3u), mk_vn(uv * 9.0 + 4.0, 5u)) - 0.5;
  let p = uv + w * 0.03;
  let a = sfFoil_c(p * vec2f(16.0, 11.0), 11u);
  let b = sfFoil_c(vec2f(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6) * vec2f(45.0, 28.0), 21u);
  let c = sfFoil_c(p * vec2f(110.0, 80.0), 31u);
  let va = 1.0 - mk_ss(0.01, 0.04, f); let vb = 1.0 - mk_ss(0.004, 0.015, f); let vc = 1.0 - mk_ss(0.0015, 0.006, f);
  let k = x.extra.x;
  let sl = (a.xy * 0.55 * va + b.xy * 0.5 * vb + c.xy * 0.4 * vc) * k;
  let crease = (1.0 - mk_ss(0.0, 0.08, b.z)) * vb;
  ${bump('sl')}
  s.albedo = s0.albedo * (0.9 + 0.2 * mk_vn(uv * 6.0, 9u)) * (1.0 - 0.15 * crease);
  s.rough = clamp(s0.rough + (1.0 - vb) * 0.1 + a.x * 0.08, 0.2, 0.6);
  s.metal = 1.0 - x.extra.y;
  return s;
}`,
  sfCell: `fn sfCell(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let g = mk_pulses(uv.y / 0.004, 0.12, f / 0.004);
  let v = mk_h2(vec2i(floor(uv / 0.06)), 3u);
  s.albedo = mix(s0.albedo * (0.85 + 0.3 * v), vec3f(0.3, 0.33, 0.4), g * 0.3);
  //                                                                                 
  let j = mk_h2v(vec2i(floor(uv / 0.05)), 8u) - 0.5;
  let sl = j * 0.12;
  ${bump('sl')}
  s.metal = 0.0; s.f0 = 0.012; s.rough = 0.6; s.coat = 0.0; s.coatRough = 0.5; s.aniso = 0.0;
  return s;
}`,
  sfGlove: `fn sfGlove(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let pt = x.extra.x; let dig = x.extra.y;
  let vis = 1.0 - mk_ss(pt * 0.2, pt * 0.6, f);
  let q = uv / pt; let c = abs(fract(q) - 0.5);
  let g = max(mk_pulses(q.x, 0.18, f / pt), mk_pulses(q.y, 0.18, f / pt));
  let cr = clamp(i.edge, 0.0, 1.0) * x.extra.z;
  //                                              
  let n1 = mk_vn(vec2f(uv.x * 50.0, uv.y * 40.0), 8u);
  let n2 = mk_vn(vec2f(uv.x * 90.0, uv.y * 120.0), 3u);
  let ph = (uv.y + (n1 - 0.5) * 0.012 + (n2 - 0.5) * 0.003) / 0.0065 * 6.2832;
  let vc = 1.0 - mk_ss(0.0015, 0.005, f);
  let brk = 0.3 + 0.7 * mk_ss(0.3, 0.6, mk_vn(vec2f(uv.x * 55.0, uv.y * 110.0), 12u));
  let cw = mk_ss(0.2, 0.75, cr) * brk * vc;
  let fold = sin(ph);
  let groove = mk_ss(0.5, 1.0, -cos(ph)) * cw;
  //                                                
  let under = dig * mk_ss(0.016, 0.024, abs(uv.x));
  let rp = 0.009; let vr = 1.0 - mk_ss(rp * 0.2, rp * 0.6, f);
  let rib = sin(uv.y / rp * 6.2832) * under * (1.0 - cr) * vr;
  let e = (fract(q) - 0.5) * 2.0;
  //                                              
  let sm = dig * mk_line(abs(uv.x) - 0.017, 0.0007, f);
  let sl = vec2f(e.x * 0.08 * vis * mk_ss(0.2, 0.5, c.x), e.y * 0.08 * vis * mk_ss(0.2, 0.5, c.y) + fold * 0.6 * cw + rib * 0.25);
  ${bump('sl')}
  let mott = 0.9 + 0.2 * mk_vn(uv * 60.0, 21u);
  s.albedo = s0.albedo * mott * (0.95 + 0.4 * g) * (1.0 - 0.5 * groove) * (1.0 + 0.25 * max(cos(ph), 0.0) * cw) * (1.0 + 0.2 * rib) * (1.0 - 0.4 * sm) * (1.0 - 0.15 * under);
  s.rough = mix(0.8, 0.68, g) - 0.12 * under;
  s.cavity *= 1.0 - 0.5 * groove;
  return s;
}`,
  sfBack: `fn sfBack(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let d = i.edge;
  let st = mk_line(d - 0.005, 0.0005, f) * mk_pulses((uv.x + uv.y) / 0.004, 0.65, f / 0.004);
  let hem = 1.0 - mk_ss(0.0, 0.008, d);
  let n = mk_vn(uv * vec2f(30.0, 50.0), 4u);
  let ph = (uv.y * 0.8 + uv.x * 0.5) / 0.022 * 6.2832 + n * 5.0;
  let w = mk_ss(0.45, 0.75, mk_vn(uv * 18.0, 9u));
  let sl = vec2f(0.3, 0.5) * sin(ph) * w * 0.45;
  ${bump('sl')}
  s.albedo = s0.albedo * (1.0 - 0.22 * hem) * (1.0 - 0.08 * w * (0.5 - 0.5 * cos(ph))) * (0.94 + 0.1 * mk_vn(uv * 25.0, 11u));
  s.albedo = mix(s.albedo, s0.albedo * 0.65, st * 0.7);
  return s;
}`,
  sfCuff: `fn sfCuff(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let pt = 0.004; let vis = 1.0 - mk_ss(pt * 0.2, pt * 0.7, f);
  let ph = uv.y / pt * 6.2832 + mk_vn(uv * 40.0, 2u) * 1.5;
  let sl = vec2f(0.0, sin(ph) * 0.18 * vis);
  ${bump('sl')}
  s.albedo = s0.albedo * (1.0 + 0.12 * cos(ph) * vis);
  return s;
}`,
  sfQuilt: `fn sfQuilt(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let cs = x.extra.xy;
  let q = uv / cs;
  let c = fract(q) - 0.5;
  let dm = (0.5 - abs(c)) * cs;
  let d = min(dm.x, dm.y);
  let top = 1.0 - clamp(i.edge, 0.0, 1.0);
  let seam = mk_line(d, 0.003, f) * top;
  let along = select(uv.x, uv.y, dm.x < dm.y);
  let st = mk_line(d - 0.009, 0.0012, f) * mk_pulses(along / 0.01, 0.6, f / 0.01) * top;
  let near = (1.0 - mk_ss(0.0, 0.045, d)) * top;
  //                                                             
  let wr = (mk_vn(vec2f(along * 40.0, d * 10.0), 5u) - 0.5) * 2.0 * near * (1.0 - mk_ss(0.006, 0.02, f));
  let tuft = (1.0 - mk_ss(0.004, 0.014, length(dm))) * top;
  var sl = select(vec2f(wr * 0.4, sign(c.y) * near * 0.6), vec2f(sign(c.x) * near * 0.6, wr * 0.4), dm.x < dm.y);
  sl += (vec2f(mk_vn(uv * 22.0, 1u), mk_vn(uv * 22.0 + 3.0, 2u)) - 0.5) * 0.35;
  ${bump('sl')}
  let tone = 0.9 + 0.16 * mk_h2(vec2i(floor(q)), 4u);
  s.albedo = s0.albedo * tone * (1.0 - 0.35 * near) * (1.0 - 0.55 * seam) * (1.0 - 0.5 * tuft) * (0.92 + 0.16 * mk_vn(uv * 8.0, 7u));
  s.albedo = mix(s.albedo, s0.albedo * 1.5, st * 0.7);
  s.cavity *= 1.0 - 0.5 * near;
  return s;
}`,
  sfPad: `fn sfPad(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {${HEAD}
  let u = uv.x - 2.0 * floor(uv.x / 2.0 + 0.5);
  let sd = (abs(u) - x.extra.x) * sign(u); let d = abs(sd);
  let seam = mk_line(d, 0.003, f);
  let st = mk_line(d - 0.01, 0.0013, f) * mk_pulses(uv.y / 0.012, 0.6, f / 0.012);
  let near = 1.0 - mk_ss(0.0, 0.04, d);
  let wr = (mk_vn(vec2f(uv.y * 40.0, uv.x * 10.0), 5u) - 0.5) * 2.0 * near * (1.0 - mk_ss(0.006, 0.02, f));
  let q = vec2f(uv.x + uv.y, uv.y - uv.x) / 0.06;
  let c = fract(q) - 0.5;
  let qd = (0.5 - max(abs(c.x), abs(c.y))) * 0.06;
  let quilt = (1.0 - mk_ss(0.0, 0.01, qd)) * (1.0 - near);
  let qs = select(vec2f(-c.y, c.y), vec2f(c.x, c.x), abs(c.x) > abs(c.y)) * quilt * 0.5;
  let sl = vec2f(-sign(sd) * near * 0.5, wr * 0.5) + qs + (vec2f(mk_vn(uv * 16.0, 1u), mk_vn(uv * 16.0 + 3.0, 2u)) - 0.5) * 0.3;
  ${bump('sl')}
  s.albedo = s0.albedo * (1.0 - 0.3 * near) * (1.0 - 0.5 * seam) * (1.0 - 0.14 * quilt) * (0.88 + 0.24 * mk_vn(uv * 7.0, 7u));
  s.albedo = mix(s.albedo, s0.albedo * 1.7 + 0.04, st * 0.7);
  s.cavity *= 1.0 - 0.4 * near - 0.25 * quilt;
  return s;
}`,
};

import { PAYLOAD_SHADERS } from './payload-surf.js';
Object.assign(SHADERS, PAYLOAD_SHADERS);
