import { HEAD, STRIDE } from './api.js';

export const ROWS = 56;
export const TABLE = 6 + ROWS * 2;

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;

export function makeCrest(M) {
  if (!M || !M.x || !M.n) return null;
  const n = Math.min(M.n, ROWS),
    cr = [-M.dir[1], M.dir[0]];
  const row = (A, z) => {
    const f = clamp((z - M.z0) / M.dz, 0, n - 1.001),
      i = f | 0;
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  const wf = clamp(M.half * 1.1, 8, 12),
    wb = 26;
  const pos = (i, tau) => {
    const v = M.v[i];
    if (tau < 0) return M.x[i] + v * tau;
    const free = v * (tau - 0.12 * tau * tau * 0.5);
    const held = v * 0.5 * (1 - Math.exp(-tau / 0.5));
    return M.x[i] + mix(held, free, M.f[i]);
  };
  const life = (i, tau) => {
    const held = 1 - ss(-0.15, 0.5, tau),
      free = 1 - ss(1.0, 2.6, tau);
    return M.k[i] * mix(held, free, M.f[i]);
  };
  const C = {
    M,
    n,
    wf,
    wb,
    cr,
    toW: (x, z) => [M.at[0] + M.dir[0] * x + cr[0] * z, M.at[1] + M.dir[1] * x + cr[1] * z],
    toL: (x, z) => {
      const a = x - M.at[0],
        b = z - M.at[1];
      return [a * M.dir[0] + b * M.dir[1], a * cr[0] + b * cr[1]];
    },
    at(z, t, o = {}) {
      const tau = t - M.t,
        f = clamp((z - M.z0) / M.dz, 0, n - 1.001),
        i = f | 0,
        w = f - i;
      o.x = mix(pos(i, tau), pos(i + 1, tau), w);
      o.k = z < M.z0 || z > M.z0 + (n - 1) * M.dz ? 0 : mix(life(i, tau), life(i + 1, tau), w);
      o.h = row(M.h, z);
      o.l = row(M.l, z);
      o.s = row(M.s, z);
      o.f = row(M.f, z);
      o.stop = row(M.stop, z);
      o.v = row(M.v, z);
      return o;
    },
    fill(T, t, cfg, on) {
      const tau = t - M.t,
        g = (cfg.crest ?? 1) * on;
      const live = g > 0 && tau < 2.7 ? g : 0;
      T[0] = M.at[0];
      T[1] = M.at[1];
      T[2] = M.dir[0];
      T[3] = M.dir[1];
      T[4] = M.z0;
      T[5] = M.dz;
      T[6] = n;
      T[7] = live;
      T[8] = tau;
      T[9] = M.c;
      T[10] = cfg.crestFace ?? 1;
      T[11] = cfg.crestFoam ?? 1;
      T[12] = cfg.crestShape ?? 1;
      T[13] = cfg.crestGive ?? 0.6;
      T[14] = wf;
      T[15] = wb;
      if (!live) return;
      for (let i = 0; i < n; i++) {
        const o = 24 + i * 8,
          k = life(i, tau) * live;
        const drop = 1 - 0.3 * ss(0.3, 2.6, tau);
        T[o] = pos(i, tau);
        T[o + 1] = M.l[i] + (M.h[i] - M.l[i]) * drop * (cfg.crestH ?? 1);
        T[o + 2] = M.l[i];
        T[o + 3] = k;
        T[o + 4] = M.s[i] * mix(1 - ss(-0.3, 0.4, tau), 1 - ss(1.2, 2.7, tau), M.f[i]) * Math.min(1, live);
        T[o + 5] = M.f[i];
        T[o + 6] = M.stop[i];
        T[o + 7] = 0;
      }
    },
  };
  return C;
}

export const CREST_WGSL = /* wgsl */ `
struct SeamCr { u: f32, z: f32, k: f32, top: f32, low: f32, s: f32, f: f32, stop: f32, x: f32 };
fn seamCrAt(p: vec2f) -> SeamCr {
  var o: SeamCr;
  let h1 = seamT(1);
  if (h1.w <= 0.0) { return o; }
  let h0 = seamT(0); let r = p - h0.xy;
  let x = dot(r, h0.zw); let z = dot(r, vec2f(-h0.w, h0.z));
  let g = (z - h1.x) / h1.y;
  if (g < 0.0 || g > h1.z - 1.0) { return o; }
  let i = min(i32(g), i32(h1.z) - 2); let w = g - f32(i);
  let A = mix(seamT(6 + i * 2), seamT(8 + i * 2), w); let B = mix(seamT(7 + i * 2), seamT(9 + i * 2), w);
  o.x = x; o.z = z; o.u = x - A.x; o.top = A.y; o.low = A.z; o.k = A.w; o.s = B.x; o.f = B.y; o.stop = B.z;
  return o;
}
fn seamCrSeg(z: f32, t: f32) -> f32 {
  let q = z - 7.0 * t;
  return 0.5 + 0.28 * sin(q * 0.21 + 1.3) + 0.16 * sin(q * 0.53 + 4.1) + 0.08 * sin(q * 1.31 + t);
}
fn seamCrTerms(c: SeamCr) -> vec4f {
  if (c.k <= 0.0 || c.u < -45.0 || c.u > 40.0) { return vec4f(0.0); }
  let h2 = seamT(2); let h3 = seamT(3);
  let seg = seamCrSeg(c.z, h2.x);
  let grow = smoothstep(-1.2, 0.6, h2.x);
  let wob = 1.2 * sin(c.z * 0.37 + 2.0) + 0.7 * sin(c.z * 0.91 + h2.x * 1.5);
  let u = c.u + wob;
  let reach = (2.0 + 3.5 * seg) * (0.85 + 0.4 * grow);
  let k = c.k * (1.0 - smoothstep(c.stop - 3.0, c.stop + 2.0, c.x));
  let roll = k * (0.5 + 0.5 * smoothstep(0.25, 0.7, seg)) * smoothstep(-5.0 - 3.0 * seg, -1.5, u) * (1.0 - smoothstep(reach * 0.5, reach * 1.15, u));
  let face = k * smoothstep(reach * 0.4, reach + 1.5, u) * (1.0 - smoothstep(h3.z * 1.1, h3.z * 2.2, u));
  let th = (u - reach - 1.5) / 3.5;
  let thin = k * exp(-th * th);
  let back = k * smoothstep(-30.0, -12.0, u) * (1.0 - smoothstep(-7.0, -2.0, u));
  return vec4f(roll, face, thin, back);
}
`;

export const CREST_READ =
  /* wgsl */ `
fn seamT(i: i32) -> vec4f { let n = vec2i(seamH(2).xy); return seamH(${HEAD} + n.x * n.y * ${STRIDE + 2} + i); }
` + CREST_WGSL;
