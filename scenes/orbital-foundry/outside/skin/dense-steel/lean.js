//
//
//
//
import { SPREAD } from './edge.js';

const f = (v) => (+v).toFixed(5);

export function lean(o, T_EDGE) {
  const st = o.strength ?? 1;
  const far = (o.edgeFade || [0.0056, 0.00776])[1] / 0.97,
    forced = typeof o.force === 'number';
  const gain = (o.edge ?? 1) * Math.min(1.5, Math.max(0.3, 0.4 + 0.6 * st));
  const W = o.feats?.[0]?.spec.W || { width: 0.0135 };
  const M = o.feats?.find((q) => q.mouths)?.mouths[0] || { k: 2.7, lip: 0.008 };
  const hw = (W.width + SPREAD) / 2;
  //
  const deep = (o.beadKeep ?? 0.7) < 0.6;
  const dark = Math.min(0.85, (o.dark ?? (deep ? 0.62 : 0.65)) * (o.contact ?? 1) * gain);
  const g1 = Math.min(gain, 1.4);
  const glint = Math.min(1, (o.glint ?? 0.32) * g1);
  const lift = (o.lift ?? 0.55) * g1;
  const rough = (o.rough ?? 0.2) * Math.min(gain, 1.2);
  const lean_ = (o.tilt ?? 0.015) * g1;
  return /* wgsl */ `
fn sk_dense_post(c: SkCtx, s0: SkSurf) -> SkSurf {
  if (c.tag != ${T_EDGE}u) { return s0; }
  var s = s0;
  let cd = i32(c.vedge + 0.5);
  //                                                                                                          
  //                                                                                                     
  //                                       
  let fade = ${forced ? '1.0' : `1.0 - smoothstep(${f(far * 0.6)}, ${f(far * 0.9)}, c.dist * OF.up.w / 540.0)`};
  let fp = max(c.fp, 3e-4);
  var lit = 0.0; var dk = 0.0; var tilt = vec3f(0.0);
  if ((cd & 4) != 0) {
    //                                                         
    let r = f32((cd >> 4) - 4) * 0.001;
    let k0 = max(length(c.uv), 0.5);
    let d = k0 * (k0 - 1.0) / length(c.uv / vec2f(r * ${f(M.k)}, r) + 1e-3);
    let lw = max(${f(M.lip / 2)}, fp * 0.7);
    lit = mk_line(d - lw, lw, fp) * 0.6;
    dk = saturate(1.0 - (d - 2.0 * lw) / max(0.012, fp * 1.5)) * step(2.0 * lw, d) * 0.8 + saturate(1.0 + d / 0.015) * step(d, 0.0) * saturate(0.3 - c.uv.x) * 0.8;
  } else {
    //                                                                            
    let x = c.uv.y;
    if (x > -0.06) {
      let fit = (cd & 8) != 0;
      let g = cross(c.dpy, c.hn) * c.i.duvx.y + cross(c.hn, c.dpx) * c.i.duvy.y;
      let B = normalize(g * select(1.0, -1.0, dot(cross(c.dpx, c.dpy), c.hn) < 0.0) + c.B * 1e-12);
      let fd = max(length(vec2f(dot(c.dpx, B), dot(c.dpy, B))), 3e-4);
      let hid = saturate((-dot(B, c.V) / max(dot(c.V, c.hn), 0.1) - 0.3) * 0.7);
      let w = clamp(fd * 1.2, 0.003, 0.01);
      let lw = w * 0.75;
      let m = c.uv.x;
      let vary = sin(m * 23.0 + 2.0 * sin(m * 7.0)) * 0.6 + sin(m * 3.1 + 1.0) * 0.4;
      //                                                                                                   
      let mid = -hid * (w + ${f(hw * 0.6)});
      let lx = x - (mid - ${f(hw)} - lw);
      //                                                               
      lit = mk_line(lx, lw, fd) * saturate(0.8 + 0.4 * vary) * (1.0 - saturate(s0.aux.w * 2.0 - s0.aux.z * 2.0) * ${deep ? '1.0' : '0.0'}) * select(1.0, 0.7, fit);
      let xo = x - (mid + ${f(hw * 0.6)} + w * 0.6);
      let soft = max(0.02, w * 3.0);
      dk = max(mk_line(xo, w, fd) * (0.85 + 0.15 * vary), 0.7 * saturate(1.0 - xo / soft) * step(0.0, xo)) * saturate((0.058 - x) / 0.02);
      tilt = B * (clamp(lx / lw, -1.0, 1.0) * lit * ${f(lean_)});
    }
  }
  lit *= fade; dk *= fade * ${f(dark)};
  s.albedo = min(s0.albedo * (1.0 + ${f(lift)} * lit), max(s0.albedo, vec3f(0.95))) * (1.0 - dk);
  s.rough = s0.rough + ${f(rough)} * lit;
  s.sheen = max(s0.sheen, ${f(glint)} * lit) * (1.0 - dk);
  s.occl = s0.occl * (1.0 - 0.8 * dk);
  s.n = normalize(s0.n + tilt * fade);
  ${o.debug ? 's.albedo = vec3f(0.9, 0.1, 0.1); s.metal = 0.0;' : ''}
  return s;
}
`;
}
