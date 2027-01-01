import { rng } from './util.js';
import { u8 } from '../kit.js';
export function litter(N = 256) {
  const r = rng(91),
    S = new Float32Array(N * N),
    Gt = new Float32Array(N * N),
    M = new Float32Array(N * N),
    w = (i) => i & (N - 1);
  for (const [C, amp] of [
    [4, 0.5],
    [8, 0.3],
    [16, 0.2],
  ]) {
    const V = Float32Array.from({ length: C * C }, () => r());
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * C,
          fy = (y / N) * C,
          i = fx | 0,
          j = fy | 0;
        let u = fx - i,
          v = fy - j;
        u = u * u * (3 - 2 * u);
        v = v * v * (3 - 2 * v);
        const i2 = (i + 1) % C,
          r0 = j * C,
          r1 = ((j + 1) % C) * C,
          t = V[r0 + i] + (V[r0 + i2] - V[r0 + i]) * u,
          b = V[r1 + i] + (V[r1 + i2] - V[r1 + i]) * u;
        M[y * N + x] += (t + (b - t) * v) * amp;
      }
  }
  for (let d = 0; d < 40; d++) {
    const cx = r() * N,
      cy = r() * N,
      a0 = r() * 6.28,
      val = r.range(0.4, 1);
    for (let i = 0; i < 22; i++) {
      let x = cx + r.g() * 18,
        y = cy + r.g() * 18,
        a = a0 + r.g() * 0.9;
      const L = r.range(8, 26),
        v = val * r.range(0.6, 1.1),
        bend = r.g() * 0.05;
      for (let s = 0; s < L; s++) {
        const o = w(y | 0) * N + w(x | 0);
        S[o] = Math.max(S[o], v);
        x += Math.cos(a);
        y += Math.sin(a);
        a += bend;
      }
    }
  }
  for (let i = 0; i < 1400; i++) {
    const cx = r() * N,
      cy = r() * N,
      R = 0.8 + 4 * r() ** 3,
      v = r.range(0.3, 1),
      m = Math.ceil(R);
    for (let j = -m; j <= m; j++)
      for (let k = -m; k <= m; k++) {
        const d = (Math.abs(k) * 0.8 + Math.abs(j)) / R;
        if (d < 1.2) {
          const o = w((cy | 0) + j) * N + w((cx | 0) + k);
          Gt[o] = Math.max(Gt[o], v * (1 - d * 0.4));
        }
      }
  }
  const D = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    D[k * 4] = u8(S[k]);
    D[k * 4 + 1] = u8(Gt[k]);
    D[k * 4 + 2] = u8((M[k] - 0.5) * 1.8 + 0.5);
    D[k * 4 + 3] = u8(0.3 * M[k] + 0.4 * S[k] + 0.5 * Gt[k]);
  }
  return { w: N, h: N, data: D, repeat: true };
}
export function material(size = 3.1) {
  return `
@group(1) @binding(8) var drGrain: texture_2d<f32>;
@group(1) @binding(9) var drLitter: texture_2d<f32>;
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  if (I.aux.x + I.aux.y < 0.01) { return O; }
  let c1 = cross(I.dy, I.gn); let c2 = cross(I.gn, I.dx);
  let T = c1 * I.ux.x + c2 * I.uy.x; let B = c1 * I.ux.y + c2 * I.uy.y;
  let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
  let fade = 1.0 - smoothstep(0.08, 0.25, I.fw);
  if (I.aux.y > 0.01) {
    let s = 0.5; let q = I.uv * s;
    let l1 = textureSampleGrad(drLitter, fRep, q, I.ux * s, I.uy * s);
    let l2 = textureSampleGrad(drLitter, fRep, q * 0.23 + vec2f(0.4, 0.1), I.ux * s * 0.23, I.uy * s * 0.23);
    let veg = I.aux.z;
    let m = (l1.b - 0.5) * 0.5 + (l2.b - 0.5) * 0.7;
    var c = I.albedo * (1.0 + m * 0.8);
    c *= 1.0 + (l1.r - 0.25) * 0.9 * veg;
    c = mix(c, c * vec3f(1.25, 1.3, 1.4) + vec3f(0.02), saturate(l1.g * 1.3) * (1.0 - veg * 0.8));
    O.albedo = max(c, vec3f(0.0));
    let e = 1.5 / 256.0;
    let hx = textureSampleGrad(drLitter, fRep, q + vec2f(e, 0.0), I.ux * s, I.uy * s).a - l1.a;
    let hy = textureSampleGrad(drLitter, fRep, q + vec2f(0.0, e), I.ux * s, I.uy * s).a - l1.a;
    O.n = normalize(I.n - (T * hx + B * hy) * im * 1.6 * fade);
    O.cav = I.cav * clamp(0.85 + l1.a * 0.4 + m * 0.3, 0.7, 1.0);
    O.rough = 0.95;
    return O;
  }
  let sc = 1.0 / ${size.toFixed(4)};
  let q = I.uv * sc; let qx = I.ux * sc; let qy = I.uy * sc;
  let g1 = textureSampleGrad(drGrain, fRep, q, qx, qy);
  let g2 = textureSampleGrad(drGrain, fRep, q * 0.37 + vec2f(0.31, 0.77), qx * 0.37, qy * 0.37);
  let k = mix(0.55, 1.0, smoothstep(0.78, 0.92, I.rough)) * fade * I.aux.x;
  let a = (g1.b - 0.5) * 5.5 * 0.75 + (g2.b - 0.5) * 5.5 * 0.6;
  let w1 = textureSampleGrad(drLitter, fRep, I.uv * 0.6, I.ux * 0.6, I.uy * 0.6);
  let w2 = textureSampleGrad(drLitter, fRep, I.uv * 2.1 + vec2f(0.7, 0.2), I.ux * 2.1, I.uy * 2.1);
  var c = I.albedo * max(0.2, 1.0 + a * 0.2 * k) * (1.0 + (w1.b - 0.5) * 0.5 * I.aux.z + (w2.b - 0.5) * 0.25);
  let li = smoothstep(0.62, 0.68, w1.b * 0.6 + w2.b * 0.4 + (g2.a - 0.5) * 0.3) * I.aux.w;
  c = mix(c, c * vec3f(1.05, 1.12, 0.85) + vec3f(0.03, 0.035, 0.01), li * 0.7);
  O.albedo = c;
  let d = ((g1.rg - 0.5) + (g2.rg - 0.5) * 0.8) * 1.6 * k;
  O.n = normalize(I.n + (T * d.x + B * d.y) * im);
  O.cav = I.cav * clamp(1.0 + (g1.a - 0.5) * 0.8 * k, 0.6, 1.1);
  return O;
}`;
}
