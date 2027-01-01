import { FONT_PTS } from '../layout.js';
export const fx = (v) => v.toFixed(3);
export const HIT = `vec2f(${fx(FONT_PTS.poolHit[0] + 0.06)}, ${fx(FONT_PTS.poolHit[2] - 0.02)})`;
export const SPRAY = (k) =>
  `wet = max(wet, ${k} * (1.0 - smoothstep(0.4, 1.5, length(wp.xz - ${HIT}) + max(wp.y - 0.1, 0.0) * 1.2 + (A.r - 0.5) * 0.6)));`;

export const LIB = /* wgsl */ `
fn D(p: vec2f) -> vec4f { return textureSample(matTex0, anisoSamp, p); }
fn DL(p: vec2f) -> vec4f { return textureSampleLevel(matTex0, repSamp, p, 1.0); }
fn proj(p: vec3f, n: vec3f) -> vec2f {
  let a = abs(n);
  if (a.y > a.x && a.y > a.z) { return p.xz; }
  if (a.x > a.z) { return vec2f(p.z, p.y); }
  return vec2f(p.x, p.y);
}

fn relief(n: vec3f, wp: vec3f, uv: vec2f, dh: vec2f) -> vec3f {
  let d1 = dpdx(wp); let d2 = dpdy(wp); let u1 = dpdx(uv); let u2 = dpdy(uv);
  let p2 = cross(d2, n); let p1 = cross(n, d1);
  let sg = select(1.0, -1.0, dot(d1, p2) < 0.0);
  let T = norm_safe((p2 * u1.x + p1 * u2.x) * sg); let B = norm_safe((p2 * u1.y + p1 * u2.y) * sg);
  return norm_safe(n - T * dh.x - B * dh.y);
}

fn mossCol(a: f32, b: f32) -> vec3f {
  return mix(vec3f(0.02, 0.028, 0.008), vec3f(0.06, 0.075, 0.02), clamp(a * 0.7 + b * 0.7 - 0.2, 0.0, 1.0));
}
`;
