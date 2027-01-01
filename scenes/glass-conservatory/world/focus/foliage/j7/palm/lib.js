import { open } from '../botgrow.js';

export const Q = 8000;
export const LH = 10;

export function unpack({ H, S }) {
  const { rp, rn, rr, lh, lp, ln } = S;
  const lib = H.lib.map((h) => {
    const K = h.K,
      M = h.M,
      nl = h.nl;
    const R = new Float32Array((K + 1) * 3),
      N = new Float32Array((K + 1) * 3),
      T = new Float32Array((K + 1) * 3),
      rad = new Float32Array(K + 1);
    for (let i = 0; i < (K + 1) * 3; i++) {
      R[i] = rp[h.r0 * 3 + i] / Q;
      N[i] = rn[h.r0 * 3 + i] / 127;
    }
    for (let i = 0; i <= K; i++) rad[i] = rr[h.r0 + i] / 1e5;
    tangents(R, T, 0, K);
    const cnt = nl * (M + 1) * 3,
      P = new Float32Array(cnt),
      LN = new Float32Array(cnt),
      D = new Float32Array(cnt),
      SN = new Float32Array(cnt);
    const b0 = h.l0 * (M + 1) * 3;
    for (let i = 0; i < cnt; i++) {
      P[i] = lp[b0 + i] / Q;
      LN[i] = ln[b0 + i] / 127;
    }
    const leaves = [];
    for (let j = 0; j < nl; j++) {
      const o = (h.l0 + j) * LH;
      const l = {
        o: j * (M + 1) * 3,
        u: lh[o] / 1e4,
        sd: lh[o + 1] ? 1 : -1,
        i: lh[o + 2],
        l: lh[o + 3] / Q,
        w: lh[o + 4] / 1e5,
        fold: lh[o + 5] / 1000,
        strip: lh[o + 6],
        burn: lh[o + 7] / 1000,
        tear: lh[o + 8] / 1000,
        end: lh[o + 9] / 1000,
      };
      l.t = h.pet + l.u * (1 - h.pet);
      tangents(P, D, l.o, M);
      leaves.push(l);
    }
    const F = {
      ...h,
      R,
      N,
      T,
      rad,
      P,
      LN,
      D,
      SN,
      leaves,
      ranks: [leaves.filter((l) => l.sd > 0), leaves.filter((l) => l.sd < 0)],
    };
    smooth(F);
    measure(F);
    return F;
  });
  return { lib, byId: Object.fromEntries(lib.map((f) => [f.id, f])), H };
}
function tangents(P, T, o, K) {
  for (let i = 0; i <= K; i++) {
    const a = o + Math.max(0, i - 1) * 3,
      b = o + Math.min(K, i + 1) * 3;
    const x = P[b] - P[a],
      y = P[b + 1] - P[a + 1],
      z = P[b + 2] - P[a + 2],
      l = Math.hypot(x, y, z) || 1;
    T[o + i * 3] = x / l;
    T[o + i * 3 + 1] = y / l;
    T[o + i * 3 + 2] = z / l;
  }
}

function smooth(F) {
  const { LN, SN, M } = F;
  for (const A of F.ranks)
    for (let i = 0; i < A.length; i++)
      for (let k = 0; k <= M; k++) {
        let x = 0,
          y = 0,
          z = 0;
        for (let j = -4; j <= 4; j++) {
          const o = A[Math.max(0, Math.min(A.length - 1, i + j))].o + k * 3,
            w = 5 - Math.abs(j);
          x += LN[o] * w;
          y += LN[o + 1] * w;
          z += LN[o + 2] * w;
        }
        const l = Math.hypot(x, y, z) || 1,
          o = A[i].o + k * 3;
        SN[o] = x / l;
        SN[o + 1] = y / l;
        SN[o + 2] = z / l;
      }
}

function measure(F) {
  let top = -1e9,
    bot = 1e9,
    reach = 0;
  const pr = [];
  for (let i = 0; i <= F.K; i++) {
    top = Math.max(top, F.R[i * 3 + 1]);
    bot = Math.min(bot, F.R[i * 3 + 1]);
    reach = Math.max(reach, Math.hypot(F.R[i * 3], F.R[i * 3 + 2]));
    if (i >= F.K * 0.35 && i % 4 === 0) pr.push(F.R[i * 3], F.R[i * 3 + 1], F.R[i * 3 + 2]);
  }
  const st = Math.max(1, Math.floor(F.leaves.length / 8));
  F.leaves.forEach((l, i) => {
    for (let k = 0; k <= F.M; k += 3) {
      const o = l.o + k * 3;
      top = Math.max(top, F.P[o + 1]);
      bot = Math.min(bot, F.P[o + 1]);
      reach = Math.max(reach, Math.hypot(F.P[o], F.P[o + 2]));
    }
    if (i % st === 0)
      for (const k of [F.M >> 1, F.M]) pr.push(F.P[l.o + k * 3], F.P[l.o + k * 3 + 1], F.P[l.o + k * 3 + 2]);
  });
  F.top = top / F.L;
  F.bot = bot / F.L;
  F.reach = reach / F.L;
  F.probes = Float32Array.from(pr);
}

let lib = null;
export const load = () => (lib ||= open('palm/palm.bin').then(unpack));
export const use = (d) => {
  lib = Promise.resolve(d);
};
