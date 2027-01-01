import { L, FONT_PTS } from '../layout.js';
import { fx, HIT, SPRAY, LIB } from './lib.js';
export const BARK =
  LIB +
  /* wgsl */ `
fn bh(p: vec2f, st: f32) -> f32 {
  if (st < 0.5) { let a = DL(vec2f(p.x * 2.4, p.y * 0.45)); let r = abs(a.r - 0.5) * 3.0 + a.g * 0.3; return clamp(r, 0.0, 1.0) ; }
  if (st < 1.5) { let a = DL(vec2f(p.x * 0.7, p.y * 1.5)); let y = p.y * 9.0 + a.r * 1.6; let ring = smoothstep(0.0, 0.25, fract(y)) * (1.0 - fract(y) * 0.5); return ring * 0.6 + a.g * 0.4; }
  if (st < 2.5) { let a = DL(vec2f(p.x * 5.0, p.y * 1.6)); let b = DL(p * 2.0); return a.r * 0.5 + b.b * 0.4 + a.g * 0.3; }
  let a = DL(vec2f(p.x * 1.2, p.y * 0.8)); return a.r * 0.7 + a.g * 0.3;
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let st = si.extra.x; let uv = si.uv + si.extra.w * 3.0;
  let h0 = bh(uv, st); let hx = bh(uv + vec2f(0.004, 0.0), st); let hy = bh(uv + vec2f(0.0, 0.004), st);
  let A = D(uv * 0.6); let C = D(uv * 3.1);
  let k = select(select(1.0, 0.45, st > 2.5), 0.6, st > 0.5 && st < 1.5);
  var alb = si.col.rgb * mix(1.0, 0.45 + 1.0 * h0, k) * (0.75 + 0.5 * A.r) * (0.85 + 0.3 * C.g);
  let lich = smoothstep(0.62, 0.7, A.r + (C.g - 0.5) * 0.3) * step(st, 1.5);
  alb = mix(alb, vec3f(0.16, 0.18, 0.13), lich * 0.5);
  let mk = smoothstep(0.45, 0.62, si.extra.y * 0.8 + (A.r - 0.5) + (C.g - 0.5) * 0.3 - 0.1 + si.n.y * 0.15) * smoothstep(0.0, 0.15, si.extra.y);
  alb = mix(alb, mossCol(C.b, A.g), mk);
  let wet = si.extra.z;
  s.albedo = mix(alb, wetAlbedo(alb, 0.8), wet * 0.8);
  s.roughness = mix(select(0.9, 0.6, st > 2.5), 0.3, wet);
  s.specular = 0.4; s.ao = si.col.a * mix(1.0, 0.6 + 0.4 * h0, k);
  s.n = relief(si.n, si.wp, uv, vec2f(hx - h0, hy - h0) * 5.0 * k);
  return s;
}`;
