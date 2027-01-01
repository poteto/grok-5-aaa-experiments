import { rng, tex3, c5, v3 } from './core.js';
import { fireNoise } from '../kitchen/fire/soft/noise.js';
function noise3(N, P, seed) {
  const R = rng(seed),
    out = new Uint8Array(N * N * N * 4),
    acc = new Float32Array(N * N * N);
  for (let c = 0; c < 4; c++) {
    acc.fill(0);
    for (const [per, amp] of [
      [P, 1],
      [P * 2, 0.5],
    ]) {
      const G = new Float32Array(per * per * per * 3);
      for (let i = 0; i < per * per * per; i++) {
        const z = R() * 2 - 1,
          a = R() * 6.2832,
          r = Math.sqrt(1 - z * z);
        G[i * 3] = r * Math.cos(a);
        G[i * 3 + 1] = r * Math.sin(a);
        G[i * 3 + 2] = z;
      }
      const s = per / N,
        fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
      const I0 = new Int32Array(N),
        I1 = new Int32Array(N),
        F = new Float64Array(N),
        W = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const f = i * s,
          k = f | 0,
          t = f - k;
        I0[i] = k % per;
        I1[i] = (k + 1) % per;
        F[i] = t;
        W[i] = fade(t);
      }
      const row = per * 3,
        sl = per * row;
      for (let z = 0, i = 0; z < N; z++) {
        const tz = F[z],
          uz = tz - 1,
          wz = W[z],
          z0 = I0[z] * sl,
          z1 = I1[z] * sl;
        for (let y = 0; y < N; y++) {
          const ty = F[y],
            uy = ty - 1,
            wy = W[y],
            y0 = I0[y] * row,
            y1 = I1[y] * row;
          for (let x = 0; x < N; x++, i++) {
            const tx = F[x],
              ux = tx - 1,
              wx = W[x],
              x0 = I0[x] * 3,
              x1 = I1[x] * 3;
            let o = z0 + y0 + x0;
            const a0 = G[o] * tx + G[o + 1] * ty + G[o + 2] * tz;
            o = z0 + y0 + x1;
            const a1 = G[o] * ux + G[o + 1] * ty + G[o + 2] * tz;
            o = z0 + y1 + x0;
            const b0 = G[o] * tx + G[o + 1] * uy + G[o + 2] * tz;
            o = z0 + y1 + x1;
            const b1 = G[o] * ux + G[o + 1] * uy + G[o + 2] * tz;
            o = z1 + y0 + x0;
            const c0 = G[o] * tx + G[o + 1] * ty + G[o + 2] * uz;
            o = z1 + y0 + x1;
            const c1 = G[o] * ux + G[o + 1] * ty + G[o + 2] * uz;
            o = z1 + y1 + x0;
            const d0 = G[o] * tx + G[o + 1] * uy + G[o + 2] * uz;
            o = z1 + y1 + x1;
            const d1 = G[o] * ux + G[o + 1] * uy + G[o + 2] * uz;
            const lo = (a0 + (a1 - a0) * wx) * (1 - wy) + (b0 + (b1 - b0) * wx) * wy,
              hi = (c0 + (c1 - c0) * wx) * (1 - wy) + (d0 + (d1 - d0) * wx) * wy;
            acc[i] += (lo + (hi - lo) * wz) * amp;
          }
        }
      }
    }
    let m = 0,
      s2 = 0;
    for (let i = 0; i < acc.length; i++) {
      m += acc[i];
      s2 += acc[i] * acc[i];
    }
    m /= acc.length;
    const sd = Math.sqrt(s2 / acc.length - m * m);
    for (let i = 0; i < acc.length; i++) out[i * 4 + c] = Math.max(0, Math.min(255, 128 + ((acc[i] - m) / sd) * 48));
  }
  return out;
}
export function noiseTex(d) {
  const data = (globalThis.__fxNoise ||= noise3(64, 4, 5));
  return {
    ...tex3(d, [64, 64, 64], 'rgba8unorm', data),
    s: d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    }),
  };
}
export const NOISE = (
  b,
) => `@group(0) @binding(${b}) var NT: texture_3d<f32>; @group(0) @binding(${b + 1}) var rs: sampler;
fn nzs(q: vec3f) -> vec4f { return (textureSampleLevel(NT, rs, q, 0.0) - 0.5) * 5.3; }`;

export function eddies(name, { n = 14, seed = 3, l0 = 0.45, l1 = 0.12, ys = 0.65, rate = 1 } = {}) {
  const R = rng(seed);
  let body = '',
    norm = 0;
  const rv = () => {
    const z = R() * 2 - 1,
      a = R() * 6.2832,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), r * Math.sin(a), z];
  };
  for (let i = 0; i < n; i++) {
    const L = l0 * Math.pow(l1 / l0, i / (n - 1)),
      k = rv(),
      a = rv();
    let b = [k[1] * a[2] - k[2] * a[1], k[2] * a[0] - k[0] * a[2], k[0] * a[1] - k[1] * a[0]];
    const bl = Math.hypot(...b) || 1,
      amp = Math.pow(L / l0, 0.5);
    norm += (amp * amp) / 2;
    body += `v += ${v3(b.map((v) => (v / bl) * amp))} * sin(dot(q, ${v3(k.map((v) => (v * 6.2832) / L))}) + ${c5(R() * 6.2832)} + t * ${c5(((R() - 0.5) * 5 * rate) / Math.sqrt(L / 0.2))});\n`;
  }
  return `fn ${name}(p: vec3f, t: f32) -> vec3f { let q = p * vec3f(1.0, ${c5(ys)}, 1.0); var v = vec3f(0);\n${body}return v * ${c5(1 / Math.sqrt(norm / 3))}; }`;
}

export const RING = `
fn ring(p: vec3f, C: vec3f, A: vec3f, R: f32, a: f32, s: f32) -> vec3f {
  let d = p - C; let h = dot(d, A); let rv = d - A * h; let r = length(rv) + 1e-5; let rd = rv / r;
  let x = r - R; let q2 = x * x + h * h; let w = s * a * (1.0 - exp(-q2 / (a * a))) / (q2 + 1e-6);
  let x2 = -r - R; let q3 = x2 * x2 + h * h; let w2_ = s * a / (q3 + a * a);
  return rd * (h * (w - w2_)) - A * (x * w - x2 * w2_);
}
`;

const NZ = 64;
export { fireNoise };
export function wispTex(d) {
  const data = (globalThis.__fxWisp ||= fireNoise());
  return tex3(d, [64, 64, 64], 'rgba8unorm', data);
}
