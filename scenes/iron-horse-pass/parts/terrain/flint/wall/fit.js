//
//
import { toU, toD } from './frame.js';
import { clamp, pl, blur, sstep } from './util.js';
import { SEAM4, SEAM_TOL, SEAM_OUT } from '../p4/plan.js';

const S = SEAM4.map(([x, y, z]) => [toU(x, z), toD(x, z), y]);
const SD = S.map((s) => [s[0], s[1]]),
  SY = S.map((s) => [s[0], s[2]]);
export const seamD = (u) => pl(SD, u),
  seamY = (u) => pl(SY, u);
export const SEAM = { u0: S[0][0], u1: S[S.length - 1][0], out: SEAM_OUT, tol: SEAM_TOL };

const U0 = Math.floor(SEAM.u0) - 8,
  N = Math.ceil(SEAM.u1 - U0) + 9,
  Y0 = -34,
  NY = 24;
const look = (A, u) => {
  const f = clamp(u - U0, 0, N - 1.001),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};

export let FIT = null;
//
export function fitSeam(pos) {
  const G = new Float32Array(N * NY).fill(-99),
    bot = new Float32Array(N).fill(99),
    top = new Float32Array(N).fill(-99);
  if (pos)
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i],
        y = pos[i + 1],
        z = pos[i + 2],
        c = Math.round(toU(x, z) - U0);
      if (c < 0 || c >= N) continue;
      if (y < bot[c]) bot[c] = y;
      if (y > top[c]) top[c] = y;
      const r = Math.floor(y - Y0);
      if (r < 0 || r >= NY) continue;
      const d = toD(x, z),
        k = r * N + c;
      if (d > G[k]) G[k] = d;
    }
  const face = new Float32Array(N),
    foot = new Float32Array(N),
    has = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    const u = U0 + c,
      sy = seamY(u),
      sd = seamD(u);
    let f = -99;
    if (bot[c] < sy + 1)
      for (let y = Math.max(bot[c], sy - 4); y <= sy + 1.5; y += 1) {
        const r = Math.floor(y - Y0);
        if (r >= 0 && r < NY) f = Math.max(f, G[r * N + c]);
      }
    has[c] = pos ? (f > -90 && f > sd - 14 ? 1 : 0) : u >= SEAM.u0 && u <= SEAM.u1 ? 1 : 0;
    face[c] = has[c] && pos ? clamp(f, sd - 8, sd + SEAM_TOL + 2) : sd;
    foot[c] = has[c] && pos ? clamp(bot[c], sy - 8, sy) : sy - 3;
  }
  //
  let a = has.indexOf(1),
    b = has.lastIndexOf(1);
  if (a < 0) {
    a = 8;
    b = N - 9;
    has.fill(1, a, b + 1);
  }
  for (let c = 0; c < N; c++) {
    if (c < a) {
      face[c] = face[a] + (seamD(U0 + c) - seamD(U0 + a));
      foot[c] = foot[a];
    } else if (c > b) {
      face[c] = face[b];
      foot[c] = foot[b];
    } else has[c] = 1;
  }
  const F1 = blur(face, N, 1, 2, 1),
    F6 = blur(face, N, 1, 5, 2),
    B1 = blur(foot, N, 1, 2, 1);
  //
  const at = (u, y) => {
    const c = clamp(Math.round(u - U0), 1, N - 2),
      r = clamp(Math.floor(y - Y0), 1, NY - 2);
    let m = -99;
    for (let e = -1; e <= 1; e++) for (let g = -1; g <= 1; g++) m = Math.max(m, G[(r + e) * N + c + g]);
    return m > -90 ? m : look(F1, u);
  };
  const u0 = U0 + a,
    u1 = U0 + b;
  //
  const cand = [],
    feats = [];
  for (let c = a + 5; c <= b - 5; c++) {
    const u = U0 + c;
    if (u < SEAM.u0 + 3 || u > Math.min(SEAM.u1 - 6, 64)) continue;
    const l = (face[c - 3] + face[c - 2]) / 2,
      r = (face[c + 2] + face[c + 3]) / 2,
      st = r - l - (seamD(u + 2.5) - seamD(u - 2.5)),
      hol = Math.max(0, Math.min(l, r) - face[c], (l + r) / 2 - face[c] - 0.3);
    const s = Math.abs(st) + hol * 1.5;
    if (s > 0.8) cand.push([u, st, hol, s]);
  }
  cand.sort((p, q) => q[3] - p[3]);
  for (const f of cand) if (feats.length < 3 && feats.every((g) => Math.abs(g[0] - f[0]) > 7)) feats.push(f);
  if (!feats.length) feats.push([50, 2, 2.5, 5], [60, 1.2, 0.8, 2], [41, 1.5, 0, 1.5]);
  return (FIT = {
    u0,
    u1,
    live: !!pos,
    feats,
    face: (u) => look(F1, u),
    broad: (u) => look(F6, u),
    foot: (u) => look(B1, u),
    at,
    w: (u) => sstep(u0 - 4, u0 + 1, u) * sstep(u1 + 4, u1 - 1, u),
    //
    limit: (u, y) => {
      const o = seamY(u) - y;
      return Math.max(seamD(u), look(F6, u)) + 1 + SEAM_OUT * clamp(o, 0, 20) + Math.max(0, o - 20) * 1.5;
    },
  });
}
fitSeam(null);
