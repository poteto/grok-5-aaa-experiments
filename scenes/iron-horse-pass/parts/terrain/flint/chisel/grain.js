//
import { rng } from './noise.js';

export function grainTexture(N = 512) {
  const r = rng(321),
    H = new Float32Array(N * N),
    A = new Float32Array(N * N);
  const wrap = (i) => ((i % N) + N) % N;
  //
  for (const [C, amp, ka] of [
    [48, 1.0, 0.6],
    [96, 0.7, 0.8],
    [160, 0.5, 1.0],
  ]) {
    const cs = N / C,
      P = new Float32Array(C * C * 4);
    for (let i = 0; i < C * C; i++) {
      P[i * 4] = r();
      P[i * 4 + 1] = r();
      const q = r();
      P[i * 4 + 2] = q < 0.12 ? -1.6 : q > 0.85 ? 1.1 : (r() - 0.5) * 1.2;
      P[i * 4 + 3] = r() * 2 - 1;
    }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = x / cs,
          fy = y / cs,
          i = fx | 0,
          j = fy | 0;
        let b1 = 9,
          b2 = 9,
          id = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const k = (((((j + dj) % C) + C) % C) * C + ((((i + di) % C) + C) % C)) * 4,
              dx = i + di + P[k] - fx,
              dy = j + dj + P[k + 1] - fy,
              d = dx * dx + dy * dy;
            if (d < b1) {
              b2 = b1;
              b1 = d;
              id = k;
            } else if (d < b2) b2 = d;
          }
        const e = Math.min(1, (Math.sqrt(b2) - Math.sqrt(b1)) * 3);
        H[y * N + x] += amp * (P[id + 3] * 0.6 + e * 0.8 - 0.4);
        A[y * N + x] += ka * P[id + 2] * (0.6 + 0.4 * e) - (1 - e) * 0.3 * ka;
      }
  }
  //
  for (let n = 0; n < 400; n++) {
    const cx = r() * N,
      cy = r() * N,
      rad = 1.5 + r() * r() * 6,
      R = Math.ceil(rad);
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const d = Math.hypot(i, j) / rad;
        if (d < 1) {
          const k = wrap((cy | 0) + j) * N + wrap((cx | 0) + i);
          H[k] -= 2.5 * (1 - d * d);
          A[k] -= 0.6 * (1 - d);
        }
      }
  }
  const norm = (F) => {
    let m = 0,
      s = 0;
    for (const v of F) m += v;
    m /= F.length;
    for (const v of F) s += (v - m) ** 2;
    s = Math.sqrt(s / F.length);
    for (let i = 0; i < F.length; i++) F[i] = (F[i] - m) / s;
  };
  norm(H);
  norm(A);
  const D = new Uint8Array(N * N * 4),
    u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x,
        gx = H[y * N + wrap(x + 1)] - H[y * N + wrap(x - 1)],
        gy = H[wrap(y + 1) * N + x] - H[wrap(y - 1) * N + x];
      D[k * 4] = u8(0.5 - gx * 0.18);
      D[k * 4 + 1] = u8(0.5 - gy * 0.18);
      D[k * 4 + 2] = u8(0.5 + A[k] * 0.18);
      D[k * 4 + 3] = u8(0.5 + H[k] * 0.18);
    }
  return { w: N, h: N, data: D, repeat: true };
}

//
export function grainWGSL(su, sv) {
  const f = (v) => v.toFixed(4);
  return /*wgsl*/ `
@group(1) @binding(8) var chGrain: texture_2d<f32>;
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  let sc = vec2f(${f(su)}, ${f(sv)}) / 3.1;
  let q = I.uv * sc; let qx = I.ux * sc; let qy = I.uy * sc;
  let g1 = textureSampleGrad(chGrain, fRep, q, qx, qy);
  let g2 = textureSampleGrad(chGrain, fRep, q * 0.37 + vec2f(0.31, 0.77), qx * 0.37, qy * 0.37);
  // weathered (rough) rock carries more grain than fresh breaks
  let gs = saturate((I.rough - 0.2) / 0.75);
  O.rough = mix(0.85, 0.93, gs);
  let k0 = mix(0.7, 1.12, gs) * (1.0 - smoothstep(0.08, 0.25, I.fw));
  let g3 = textureSampleGrad(chGrain, fRep, q * 0.11 + vec2f(0.53, 0.19), qx * 0.11, qy * 0.11);
  let k = k0 * clamp(1.0 + (g3.b - 0.5) * 2.0, 0.75, 1.25);
  let a = (g1.b - 0.5) * 5.5 * 0.9 + (g2.b - 0.5) * 5.5 * mix(0.3, 0.45, gs);
  let ga = a * 0.22 * k;
  O.albedo = I.albedo * max(0.25, 1.0 + ga / (1.0 + max(0.0, -ga) * 0.3));
  // tangent frame from derivatives
  let c1 = cross(I.dy, I.gn); let c2 = cross(I.gn, I.dx);
  let T = c1 * I.ux.x + c2 * I.uy.x; let B = c1 * I.ux.y + c2 * I.uy.y;
  let im = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
  let d = ((g1.rg - 0.5) + (g2.rg - 0.5) * 0.55) * 1.8 * k;
  O.n = normalize(I.n + (T * d.x + B * d.y) * im);
  O.cav = I.cav * clamp(1.0 + (g1.a - 0.5) * 0.8 * k, 0.6, 1.1);
  return O;
}`;
}
