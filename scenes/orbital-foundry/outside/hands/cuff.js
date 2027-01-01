//
//
import { clamp, lerp, sstep, gauss } from './math.js';
import { makeField, surfPoint } from './field.js';

let FIELD = null,
  WR = null;
export const handField = () => (FIELD ||= makeField());
/*                                                      */
export function wristTable() {
  if (WR) return WR;
  const F = handField(),
    na = 48,
    nz = 16,
    z0 = -0.06,
    dz = 0.008,
    T = new Float32Array(na * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < na; i++) {
      const p = surfPoint(F.bodyD, (i / na) * 6.2831853, z0 + j * dz);
      T[j * na + i] = Math.min(0.07, Math.hypot(p[0], p[1]));
    }
  return (WR = (th, z) => {
    let u = (th / 6.2831853) % 1;
    if (u < 0) u += 1;
    u *= na;
    const i = Math.floor(u) % na,
      i1 = (i + 1) % na,
      fu = u - Math.floor(u),
      v = clamp((z - z0) / dz, 0, nz - 1.001),
      j = Math.floor(v),
      fv = v - j;
    return lerp(lerp(T[j * na + i], T[j * na + i1], fu), lerp(T[(j + 1) * na + i], T[(j + 1) * na + i1], fu), fv);
  });
}

const da = (th, c) => Math.atan2(Math.sin(th - c), Math.cos(th - c));
/*                                                                                                 */
export const over = (th) => {
  const s = Math.sin(th),
    c = Math.cos(th);
  return (
    0.013 +
    0.012 * sstep(-0.6, 0.8, s) +
    0.006 * gauss(da(th, 1.9), 0.9) -
    0.002 * c -
    0.008 * gauss(da(th, -0.45), 0.7) +
    0.0025 * Math.sin(3 * th + 1.1) +
    0.0012 * Math.sin(5 * th + 0.3)
  );
};
//
//
const SPREAD = 0.07,
  V0 = 0.05,
  SLOPE = 1.01;
/*                                                                                         */
export const patA = (th) => {
  const a = th - Math.PI / 2;
  return a - SPREAD * Math.sin(2 * a);
};
export const thOf = (p) => {
  let a = p;
  for (let i = 0; i < 4; i++) a = p + SPREAD * Math.sin(2 * a);
  return a + Math.PI / 2;
};
export const vOfZ = (z) => (V0 - z) * SLOPE;
const f5 = (v) => (+v).toFixed(5);
/*                                                                         */
export const cuffWgsl = () => /* wgsl */ `
fn glv_da(th: f32, c: f32) -> f32 { let d = th - c; return d - 6.2831853 * round(d / 6.2831853); }
fn glv_hem(p: f32) -> f32 {
  var a = p; for (var i = 0; i < 3; i++) { a = p + ${f5(SPREAD)} * sin(2.0 * a); }
  let th = a + 1.5707963; let s = sin(th);
  let o = 0.013 + 0.012 * smoothstep(-0.6, 0.8, s) + 0.006 * glv_g(glv_da(th, 1.9), 0.9) - 0.002 * cos(th)
    - 0.008 * glv_g(glv_da(th, -0.45), 0.7) + 0.0025 * sin(3.0 * th + 1.1) + 0.0012 * sin(5.0 * th + 0.3);
  return (${f5(V0)} - o) * ${f5(SLOPE)};
}
`;

/*                                                                                                        */
export function cuffForm({ len = 0.084, radius = 0.065, ring = false } = {}) {
  const wrist = wristTable(),
    R0 = radius;
  const A = R0 * 1.12,
    B = R0 * 0.7; //
  //
  const oval = (th, a, b, e) => {
    const c = Math.abs(Math.cos(th)) / a,
      s = Math.abs(Math.sin(th)) / b;
    return 1 / Math.pow(c ** e + s ** e, 1 / e);
  };
  const zOf = (th, t) => lerp(over(th), -len, t);
  const ringR = Math.min(0.05, R0 - 0.022) + 0.012;
  const rOf = (th, t) => {
    const z = zOf(th, t),
      s = Math.sin(th),
      u = clamp(t);
    //
    const ka = 1 - (1 - u) ** 1.15,
      kb = u * (1.2 - 0.2 * u);
    const a = lerp(A, R0, ka),
      b = lerp(s > 0 ? B : B * 0.95, R0, kb),
      e = lerp(2.2, 2, sstep(0, 0.8, u));
    //
    let r = oval(th, a, b, e) - 0.0025 * (1 - sstep(0, 0.1, u));
    const w = wrist(th, z),
      free = 1 - sstep(0.1, 0.95, u);
    //
    r = lerp(r, Math.min(r, w + 0.007), 0.7 * sstep(0.0, 0.9, s) * (1 - sstep(0.05, 0.7, u)));
    //
    r +=
      free *
      (0.004 * gauss(da(th, 2.8), 0.6) +
        0.004 * Math.sin(3 * th + 0.6 + 2.2 * u) +
        0.0025 * Math.sin(5 * th - 1 + 3 * u));
    if (ring) r = Math.max(r, lerp(0, ringR, sstep(0.1, 0.4, u)));
    //
    const f = w + 0.0045,
      d = r - f;
    const clear = f + (d > 0.02 ? d : 0.003 * Math.log(1 + Math.exp(d / 0.003)));
    return lerp(clear, r, sstep(0.75, 1, u));
  };
  //
  let C = 0;
  const N = 64;
  for (const t of [0.3, 0.6])
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * 6.2831853,
        a1 = a0 + 6.2831853 / N,
        r0 = rOf(a0, t),
        r1 = rOf(a1, t);
      C += 0.5 * Math.hypot(r0 * Math.cos(a0) - r1 * Math.cos(a1), r0 * Math.sin(a0) - r1 * Math.sin(a1));
    }
  const L = vOfZ(-len);
  const uAt = (f) => (patA(-Math.PI / 2 + f * 2 * Math.PI) / (2 * Math.PI)) * C;
  const vAt = (th, t) => vOfZ(zOf(th, t));
  return { over, zOf, rOf, wrist, L, C, uAt, vAt };
}
