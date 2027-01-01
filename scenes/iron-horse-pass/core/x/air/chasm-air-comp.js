//
//
import { carryXZ } from '../../eng/open/open-far-air.js';
const KEEP = carryXZ(700, -1000)
  .map((v) => v.toFixed(1))
  .join(', ');
export const CHASM_COMP = /*wgsl*/ `
fn x_ca_sep(F: vec4f, uv: vec2f, r: vec4f, fc: vec2f) -> vec4f {
  let amt = xa_caSep() * x_ca_d(); let edge = xa_caEdge() * x_ca_d();
  if (amt + edge <= 0.0 || r.w < 600.0 || mdFar(r.w)) { return F; }
  let w = x_ca_w(); if (w <= 0.0) { return F; }
  let p = frame.camPos.xyz + r.xyz * r.w;
  let zone = w * smoothstep(600.0, 1000.0, r.w) * (1.0 - smoothstep(500.0, 1000.0, p.y)) * smoothstep(300.0, 650.0, length((p.xz - vec2f(${KEEP})) * vec2f(1.0, 0.75)));
  if (zone <= 0.001) { return F; }
  let vm = frame.viewProjNJ; let zoom = clamp(length(vec3f(vm[0].y, vm[1].y, vm[2].y)) / 2.0, 0.7, 1.6);
  let reach = 0.18 * zoom;
  var foot = 0.0; var crest = 0.0; var wf = 0.0; var wc = 0.0;
  for (var i = 0; i < 12; i++) {
    let u = (f32(i) + 0.5) / 12.0;
    let off = reach * (0.03 + 0.97 * u * u);
    let sx = (fract(f32(i) * 0.618) - 0.5) * (0.015 + 0.04 * u);
    let sd = sceneDist(uv + vec2f(sx, off));
    let a = 1.0 - u * u;
    foot += smoothstep(1.12, 1.8, r.w / sd) * smoothstep(350.0, 600.0, sd) * a; wf += a;
    let su = sceneDist(uv - vec2f(sx, off * 0.8));
    let b = 1.0 - u;
    crest += smoothstep(1.12, 1.6, su / r.w) * b; wc += b;
  }
  foot = saturate(foot / wf * 1.4); crest = saturate(crest / wc * 1.2);
  let air = x_ca_src(F.rgb, F.a, r.xyz) * 1.1;
  let a = min(0.36 * foot * zone * amt, 0.5);
  let g = 1.0 - min(edge, 0.5) * crest * zone * (1.0 - foot);
  return vec4f(F.rgb * (1.0 - a) + air * a, F.a * (1.0 - a) * g);
}
`;
