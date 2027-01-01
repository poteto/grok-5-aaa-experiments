import { L, FONT_PTS } from '../layout.js';
import { fx, HIT, SPRAY, LIB } from './lib.js';

export const FAR =
  LIB +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let d = norm_safe(si.lp * vec3f(1.2, 1.0, 0.9));
  let fu = vec2f(si.wp.z + si.wp.x * 0.8, si.wp.y); let T = D(fu * 0.35); let T2 = D(fu * 1.3);
  let T3 = D(fu * 3.1 + 0.37);
  let outw = length(si.lp) ;
  let expo = saturate(0.35 + 0.6 * d.y + (si.col.a - 0.6) * 1.2 + (outw - 0.55) * 1.5);
  var alb = si.col.rgb * 1.5 * (0.6 + 0.8 * T.r) * (0.7 + 0.6 * T2.g) * (0.65 + 0.7 * T3.r);
  alb *= mix(vec3f(1.1, 1.0, 0.8), vec3f(0.9, 1.0, 1.15), si.iparams.y);
  s.albedo = alb; s.ao = 0.25 + 0.75 * expo; s.roughness = 0.9; s.specular = 0.1;
  s.n = norm_safe(vec3f(si.v.x * 0.6, 0.6 + d.y * 0.5, si.v.z * 0.6 + d.z * 0.3));
  s.aoBack = saturate(expo * (0.6 + 0.8 * T3.g));
  s.transmission = vec3f(0.04, 0.06, 0.014) * expo * expo * (0.3 + T2.r) * (0.5 + T3.b);
  return s;
}`;
