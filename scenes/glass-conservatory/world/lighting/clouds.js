import { SUN_DIR } from '../plan/sun.js';

export const CLOUD_DIR = [-0.8, -0.6];
export const BANDS = [
  { at: [0.5, -0.5], t: -10, v: 2.6, open: true, depth: 0.97, gone: -5, rain: [0.75, 0.75], ex: [1.1, 1.1] },
];
const B = BANDS[0];
const proj = (x, z) => x * CLOUD_DIR[0] + z * CLOUD_DIR[1];
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const HALF = 90,
  SOFT = 2.4;

export function stormAt(t, lag = 0) {
  return 1 - sm(B.t - 1.8, B.t + 1.8, t - lag);
}
export function rainAt(t) {
  return B.rain[1] + (B.rain[0] - B.rain[1]) * stormAt(t);
}
export function exposureAt(t, T = {}, hold) {
  const k = hold ?? stormAt(t),
    a = B.ex[0] * (T.darkx ?? 1),
    c = B.ex[1] * (T.sunx ?? 1);
  return c + (a - c) * k;
}

export const LEAKY = [
  [1.6, 1.5, 2.6, 1.0],
  [0.3, -2.4, 2.2, 0.9],
  [-1.6, 1.0, 1.8, 0.8],
  [2.6, -4.6, 2.2, 0.8],
  [3.4, 5.2, 2.4, 1.0],
  [-2.4, 5.0, 1.8, 0.7],
  [-0.8, -6.8, 1.8, 0.7],
  [4.4, -1.2, 1.3, 0.5],
  [-2.8, -19.6, 2.4, 0.9],
  [-2.4, -23.4, 2.6, 1.0],
  [-3.0, -14.5, 2.4, 0.9],
];
export function leakAt(x, z) {
  let k = 0;
  for (const [cx, cz, r, d] of LEAKY) k = Math.max(k, d * sm(1.25, 0.35, Math.hypot(x - cx, z - cz) / r));
  return k;
}

export const RUNS = [
  { x: 0.75, z: -0.9, y: null, n: 220, w: 0.22, pool: true },
  { x: 3.2, z: -2.6, y: 4.3, n: 100, w: 0.15 },
  { x: 2.5, z: 2.2, y: 4.3, n: 110, w: 0.18 },
  { x: -2.6, z: -21.0, y: null, n: 90, w: 0.2 },
  { x: -3.9, z: -18.6, y: null, n: 30, w: 0.15 },
];
export function runAt(x, z) {
  let k = 0;
  for (const r of RUNS) k = Math.max(k, sm(1.3, 0.3, Math.hypot(x - r.x, z - r.z)));
  return k;
}

export const OPENS = {
  door: [0.35, 2.05, 9.0, 2.5],
  bays: [
    [-2.9, -0.1],
    [3.1, 5.9],
    [6.1, 8.9],
  ],
  sill: 0.9,
  head: 2.55,
};

export const STORM = { amb: [0.46, 0.55, 0.68], sunAmb: [0.74, 0.74, 0.76], wet: 1 };
export function writeClouds(put, r, t) {
  if (!r.cloudsOn) {
    put(1, [0, 0, 0, 0]);
    put(5, [0, 0, 0, 0]);
    put(6, [0, r.stormWet ?? 0, 0, 0]);
    return;
  }
  const g = r.cloudGain ?? 1,
    s = r.stormHold ?? stormAt(t);
  const edge = t >= B.gone ? 1e4 : proj(...B.at) + B.v * (t - B.t);
  put(1, [CLOUD_DIR[0], CLOUD_DIR[1], 0, r.stormHold == null ? 1 : 3 - r.stormHold]);
  put(2, [edge + HALF, HALF, B.depth * g, 1 / SOFT]);
  put(5, [...STORM.sunAmb.map((a, i) => a + (STORM.amb[i] - a) * s), s]);
  put(6, [rainAt(t) * (r.rainGain ?? 1), r.stormWet ?? 0, 0, 0]);
}
const f = (v) => v.toFixed(4);
export const CLOUD_WGSL = /* wgsl */ `
fn cloudBand(b: vec4f, s: f32) -> f32 { return b.z * (1.0 - smoothstep(-1.0, 1.0, (abs(s - b.x) - b.y) * b.w)); }

fn cloudSun(wp: vec3f) -> f32 {
  let C = F.ext[1]; if (C.w <= 0.0) { return 1.0; }
  if (C.w > 1.5) { return select(0.05, 1.0, C.w > 2.5); }
  let g = wp.xz - vec2f(${f(SUN_DIR[0] / SUN_DIR[1])}, ${f(SUN_DIR[2] / SUN_DIR[1])}) * wp.y;
  let s = dot(g, C.xy) - C.z; let w = dot(g, vec2f(-C.y, C.x));
  let wob = 1.6 * sin(w * 0.31 + s * 0.07) + 0.8 * sin(w * 0.83 - s * 0.21 + 1.7) + 0.35 * sin(w * 2.1 + 4.0);
  return 1.0 - cloudBand(F.ext[2], s + wob);
}

fn stormAmb() -> vec3f { return select(vec3f(1.0), F.ext[5].rgb, F.ext[1].w > 0.0); }
fn stormK() -> f32 { return F.ext[5].a; }
fn rainNow() -> f32 { return F.ext[6].x; }

fn leakZone(p: vec2f) -> f32 { var k = 0.0;
  ${RUNS.map((r) => `  k = max(k, 1.0 - smoothstep(0.3, 1.3, distance(p, vec2f(${f(r.x)}, ${f(r.z)}))));`).join('\n')}
  return k;
}

fn rainRings(p: vec2f, t: f32, amt: f32, far: f32) -> vec2f {
  var s = vec2f(0.0);
  if (amt <= 0.01 || (distance(p, vec2f(1.2, 9.0)) > 3.0 && p.x < 5.6 && p.y < 9.0 && p.y > -28.0)) { return s; }
  for (var l = 0; l < 3; l++) {
    let cs = 0.34 + 0.11 * f32(l); let q = p / cs + f32(l) * 7.31; let ci = floor(q);
    let h0 = hash22(ci + 17.0 * f32(l));
    let per = 0.7 + 0.6 * h0.x; let tt = t / per + h0.y * 7.0; let n0 = floor(tt); let age = fract(tt) * per;
    let h1 = hash22(ci * 1.7 + n0 * 3.1);
    let d = (q - ci - 0.38 - 0.24 * h1) * cs; let dl = length(d) + 1e-4; let x = dl - age * 0.17;
    let wd = 0.022 + age * 0.03;
    let e = exp(-x * x / (wd * wd)) * exp(-age * 4.0) * step(hash12(ci + n0 * 1.3), amt) * (1.0 - smoothstep(cs * 0.25, cs * 0.37, dl));
    s += d / dl * cos(x * 90.0) * e * 0.4;
  }
  return s * (1.0 - 0.7 * smoothstep(6.0, 18.0, far));
}`;
