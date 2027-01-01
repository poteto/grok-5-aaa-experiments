import { describe, responseWGSL, WARP, fl } from './gust.js';
import { ENV, usableField } from './adapter.js';
import { BASE, BEND0, MASK0, FIELD_SIZE } from './field.js';

export const GUST = /* wgsl */ `
fn sgMask(i: i32, j: i32, nx: i32) -> f32 { let c = u32(i + j * nx); return fldPhys[${MASK0}u + (c >> 2u)][c & 3u]; }
fn sgCover(p: vec3f, h0: vec4f, dim: vec4f) -> f32 {
  let g = (p.xz - h0.yz) / h0.w - 0.5;
  if (g.x < 0.0 || g.y < 0.0 || g.x >= dim.x - 1.0 || g.y >= dim.y - 1.0) { return 0.0; }
  let i = vec2i(floor(g)); let f = fract(g); let nx = i32(dim.x);
  let tol = 0.35 + h0.w * 1.2;
  var w = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let v = sgMask(i.x + o.x, i.y + o.y, nx);
    let hq = floor(v / 16.0); let cov = (v - hq * 16.0) / 15.0;
    let dy = abs(p.y - (hq / 64.0 - 64.0));
    let bw = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
    w += bw * cov * (1.0 - smoothstep(tol, tol * 1.8, dy));
  }
  return smoothstep(0.1, 0.7, w);
}
fn sgBend(xz: vec2f, h0: vec4f, dim: vec4f, K: f32) -> vec3f {
  let g = clamp((xz - h0.yz) / (h0.w * K), vec2f(0.0), dim.zw - 1.001);
  let i = vec2u(floor(g)); let f = fract(g); let nx = u32(dim.z); let c = ${BEND0}u + i.x + i.y * nx;
  return mix(mix(fldPhys[c].xyz, fldPhys[c + 1u].xyz, f.x), mix(fldPhys[c + nx].xyz, fldPhys[c + nx + 1u].xyz, f.x), f.y);
}
fn sgHash(i: vec2f) -> f32 { let q = vec2u(vec2i(i) + 4096); var h = (q.x * 1597334677u) ^ (q.y * 3812015801u); h = (h ^ (h >> 16u)) * 2246822519u; return f32((h ^ (h >> 13u)) & 65535u) / 65535.0; }
fn sgNoise(x: vec2f) -> f32 { let i = floor(x); let f = fract(x); let u = f * f * (3.0 - 2.0 * f); return mix(mix(sgHash(i), sgHash(i + vec2f(1, 0)), u.x), mix(sgHash(i + vec2f(0, 1)), sgHash(i + vec2f(1, 1)), u.x), u.y); }
fn softGustWeighted(M: Mat, p: vec3f, n: vec3f, w: f32) -> Mat {
  if (w <= 0.0 || arrayLength(&fldPhys) < ${FIELD_SIZE}u) { return M; }
  let h0 = fldPhys[${BASE}u]; if (h0.x <= 0.0) { return M; }
  let dim = fldPhys[${BASE + 1}u]; let h2 = fldPhys[${BASE + 2}u]; let h3 = fldPhys[${BASE + 3}u];
  let b = sgBend(p.xz, h0, dim, h3.w);
  let tuft = sgNoise(p.xz * 0.8) * 0.65 + sgNoise(p.xz * 2.3 + 17.0) * 0.35;
  let k = w * h0.x; let d0 = clamp(b.x * (0.45 + 1.15 * tuft), -1.2, 1.2);
  let d = select(d0 * 0.7, d0, d0 > 0.0) * k;
  var o = M;
  if (h3.z > 0.5) { o.emi = vec3f(1.0 + b.x, 1.0 - b.x, 0.1) * 0.2 * w; return o; }
  let V = normalize(frame.camPos.xyz - p);
  let dir = h2.xy; let side = vec2f(-dir.y, dir.x);
  let tilt = (-dir * d - side * b.y * k * 0.5) * h2.z;
  o.n = normalize(M.n + vec3f(tilt.x, 0.0, tilt.y));
  o.nc = normalize(M.nc + vec3f(tilt.x, 0.0, tilt.y));
  let g = h3.x * d * clamp(0.4 + 2.0 * (M.ao - 0.6), 0.6, 1.2);
  o.alb = M.alb * (1.0 + g) * mix(vec3f(1.0), vec3f(1.06, 1.0, 1.04), clamp(d, 0.0, 1.0));
  o.ao = M.ao * (1.0 + 0.3 * h3.x * d);
  let vh = normalize(V.xz + vec2f(1e-4, 0.0)); let along = abs(dot(vh, dir));
  let graze = 1.0 - clamp(dot(n, V), 0.0, 1.0);
  let sh = h2.w * max(d, 0.0) * (0.55 + 0.45 * along) * (0.5 + 0.5 * graze);
  o.f0 = M.f0 + sh * 0.04;
  o.rough = min(M.rough, max(0.4, M.rough - sh * 0.25));
  return o;
}
fn softGust(M: Mat, p: vec3f, n: vec3f) -> Mat {
  if (arrayLength(&fldPhys) < ${FIELD_SIZE}u) { return M; }
  let h0 = fldPhys[${BASE}u]; if (h0.x <= 0.0) { return M; }
  let dim = fldPhys[${BASE + 1}u];
  let rel = (p.xz - h0.yz) / h0.w;
  if (rel.x < 0.5 || rel.y < 0.5 || rel.x >= dim.x - 0.5 || rel.y >= dim.y - 0.5) { return M; }
  var w = sgCover(p, h0, dim) * smoothstep(0.15, 0.45, n.y);
  if (w <= 0.0) { return M; }
  let gate = fldPhys[${BASE + 3}u].y;
  let chroma = (min(M.alb.r * 1.05, M.alb.g) - M.alb.b) / max(M.alb.g, 1e-4);
  let plant = select(smoothstep(0.08, 0.18, chroma) * (1.0 - smoothstep(0.02, 0.1, M.glaze)) * (1.0 - smoothstep(0.0, 0.2, M.mirror)), 1.0, M.trans > 0.3);
  w *= mix(1.0, plant, gate) * select(1.0, 0.0, M.metal > 0.2);
  return softGustWeighted(M, p, n, w);
}
`;

export function makeSway(field = null, { travel = 0.12 } = {}) {
  const D = describe({ ...ENV, field: usableField(field?.windField || field) });
  const keep = D.broad.filter((m) => m.w > 2.2).slice(-6);
  const A = responseWGSL(keep.length ? keep : D.broad, 1.2, 0.3),
    B = responseWGSL(D.fine.slice(0, 5), 1.6, 0.35),
    R = responseWGSL(keep.length ? keep : D.broad, 0.7, 0.2);
  return `//
fn sgBroad(s: f32, c: f32, t: f32) -> f32 { return ${A.u}; }
fn sgFine(s: f32, c: f32, t: f32) -> f32 { return ${B.u}; }
fn sgSide(s: f32, c: f32, t: f32) -> f32 { return ${B.v}; }
fn sgRope(s: f32, c: f32, t: f32) -> f32 { return ${R.u}; }
fn teamSway(p: vec3f, s0: f32, rope: bool, t: f32, gain: f32) -> vec3f {
  if (s0 <= 0.0) { return vec3f(0.0); }
  let wd = vec2f(${fl(D.dx)}, ${fl(D.dz)}); let sd = vec2f(-wd.y, wd.x);
  let c = dot(p.xz, sd); let s = dot(p.xz, wd);
  if (rope) {
    let q = sgRope(s, c, t) * 0.5;
    let o = wd * (0.22 + 0.05 * q) * s0 * gain;
    return vec3f(o.x, 0.04 * s0 * gain, o.y);
  }
  let sw = ${WARP};
  let fine = sgFine(sw, c, t);
  let u = 0.4 * sgBroad(s, c, t) + 0.45 * fine;
  let th = 0.85 + 0.4 * tanh(u);
  let L = ${fl(travel)} * (s0 * s0 * 0.6 + s0 * 0.4) * gain;
  let o = (wd * sin(th) + sd * 0.18 * tanh(sgSide(sw, c, t))) * L;
  return vec3f(o.x, -L * (1.0 - cos(th)) * 0.8, o.y);
}
`;
}
export const SWAY = makeSway(null);
