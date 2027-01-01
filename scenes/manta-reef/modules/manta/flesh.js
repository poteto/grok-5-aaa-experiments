import { leadingZ, trailingZ } from './shape.js';

export const U_EXT = 8;

export const TAIL_VIS = 0.58;

export const MUSCLE = {
  strength: 1,
  pose: 0.008,
  effort: 0.012,
  soft: 0.003,
  shade: 9.0,
  hollow: 0.25,
  cx: 0.74,
  cc: 0.36,
  rx: 0.3,
  rc: 0.22,
  ...(globalThis.__MUSCLE || {}),
};
const M = MUSCLE,
  f = (v) => (+v).toFixed(5);

function quad(fn) {
  const xs = [0.4, 0.9, 1.4],
    [a, b, c] = xs.map(fn),
    h = 0.5;
  const A = (a - 2 * b + c) / (2 * h * h),
    B = (c - a) / (2 * h) - 2 * A * 0.9;
  return [b - A * 0.81 - B * 0.9, B, A];
}
const LE = quad(leadingZ),
  CH = quad((x) => leadingZ(x) - trailingZ(x));
const qe = (q, x) => q[0] + (q[1] + q[2] * x) * x;

export function fleshLift(E, o, ax, z, face) {
  const u = (ax - M.cx) / M.rx,
    v = ((qe(LE, ax) - z) / qe(CH, ax) - M.cc) / M.rc;
  const p = E[o] * face,
    e = face > 0 ? E[o + 1] : E[o + 2];
  return Math.exp(-(u * u + v * v)) * (M.pose * p + M.effort * e + M.soft * E[o + 3] * face);
}
const Q = (q, x) => `(${f(q[0])} + (${f(q[1])} + ${f(q[2])} * ${x}) * ${x})`;

export const FLESH_WGSL = `
fn wkOf(x: f32) -> vec4f { return select(mu.ext[1], mu.ext[0], x >= 0.0); }
//
fn wkChord(ax: f32) -> vec4f {
  let x = clamp(ax, 0.3, 1.5);
  return vec4f(${Q(LE, 'x')}, ${Q(CH, 'x')}, ${f(LE[1])} + ${f(2 * LE[2])} * x, ${f(CH[1])} + ${f(2 * CH[2])} * x);
}
fn wkAmp(E: vec4f, face: f32) -> vec2f {
  let e = select(E.z, E.y, face > 0.0);
  return vec2f(${f(M.pose)} * E.x * face + ${f(M.soft)} * E.w * face, ${f(M.effort)} * e);
}
//
fn wkGrad(K: vec4f, c: f32, gx: f32, gc: f32) -> vec2f { return vec2f(gx + gc * (K.z - c * K.w) / K.y, -gc / K.y); }
//
fn fleshLift(p: vec3f) -> vec3f {
  let ax = abs(p.x);
  if (ax > 1.5 || ax < 0.15 || p.y == 0.0) { return vec3f(0.0); }
  let face = select(-1.0, 1.0, p.y > 0.0);
  let a = wkAmp(wkOf(p.x), face);
  let K = wkChord(ax); let c = (K.x - p.z) / K.y;
  let u = (ax - ${f(M.cx)}) / ${f(M.rx)}; let v = (c - ${f(M.cc)}) / ${f(M.rc)};
  let w = smoothstep(0.0, 0.03, abs(p.y)) * smoothstep(0.15, 0.4, ax) * (1.0 - smoothstep(1.2, 1.5, ax));
  let g = (a.x + a.y) * w * exp(-(u * u + v * v));
  let d = wkGrad(K, c, -2.0 * u / ${f(M.rx)} * g, -2.0 * v / ${f(M.rc)} * g);
  return vec3f(g * face, d.x * sign(p.x), d.y);
}
fn fleshShade(p: vec3f, n: vec3f) -> vec4f {
  let ax = abs(p.x);
  if (ax > 1.5 || ax < 0.2) { return vec4f(0.0, 0.0, 1.0, 0.0); }
  let face = select(-1.0, 1.0, n.y >= 0.0);
  let E = wkOf(p.x);
  let a = wkAmp(E, face);
  let K = wkChord(ax); let c = (K.x - p.z) / K.y;
  let w = smoothstep(0.3, 0.8, abs(n.y)) * smoothstep(0.2, 0.5, ax) * (1.0 - smoothstep(1.2, 1.5, ax)) * smoothstep(0.02, 0.12, c) * (1.0 - smoothstep(0.82, 0.97, c));
  let ten = clamp(a.y / ${f(M.effort)}, 0.0, 1.4);
  let rx = ${f(M.rx)}; let rc = ${f(M.rc * 0.85)};
  let u = (ax - ${f(M.cx)}) / rx; let v = (c - ${f(M.cc)}) / rc;
  //
  let g = (a.x * ${f(M.shade * 0.5)} + a.y * ${f(M.shade)}) * w * exp(-(u * u + v * v));
  let d = wkGrad(K, c, -2.0 * u / rx * g, -2.0 * v / rc * g);
  //
  let hu = (ax - ${f(M.cx - 0.08)}) / ${f(M.rx * 1.05)}; let hv = (c - ${f(M.cc + M.rc * 1.15)} - 0.04 * hu) / 0.11;
  let hol = exp(-(hu * hu + hv * hv));
  let occ = ${f(M.hollow)} * hol * (ten + 0.4 * max(E.x * face, 0.0));
  return vec4f(d.x * sign(p.x), d.y, 1.0 - min(occ, 0.4) * w, 0.0);
}
`;
