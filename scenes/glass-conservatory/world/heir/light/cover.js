import { Sprays } from '../../sprays/kit.js';
import * as C from '../../sprays/top-core.js';
import { strand } from '../../sprays/top-trees.js';
import { Mesh } from '../../gen/kit.js';
import { COVER, SUN_DIR as S, SUN_U as U, SUN_V as V, openD, openingsD } from '../../plan/light.js';
import { fbm } from '../../plan/lib.js';
import { L, roofAt, groundH } from '../../plan/ground.js';

const CS = 0.35,
  NU = 128,
  NV = 96,
  U0 = -32,
  V0 = -16;
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const cell = (u, v) => {
  const i = Math.floor((u - U0) / CS),
    j = Math.floor((v - V0) / CS);
  return i < 0 || j < 0 || i >= NU || j >= NV ? -1 : j * NU + i;
};

function tally(G, A, from, to) {
  for (let i = from; i < to; i += 16) {
    if (A[i + 12] > 5 || A[i + 3] <= 0) continue;
    const h = A[i + 3] * 0.5,
      x = A[i] + A[i + 4] * h,
      y = A[i + 1] + A[i + 5] * h,
      z = A[i + 2] + A[i + 6] * h;
    if (y < 1.0) continue;
    const c = cell(dot(U, x, y, z), dot(V, x, y, z));
    if (c < 0) continue;
    G[c] += (A[i + 3] * A[i + 7] * 0.65 * Math.max(0.25, Math.abs(dot(S, A[i + 8], A[i + 9], A[i + 10])))) / (CS * CS);
  }
}

export function growCover(recs, gain = 1) {
  const G = new Float32Array(NU * NV);
  for (const r of recs)
    if (r?.leaves && r.sprays)
      for (let b = 0; b < r.sprays.length; b += 16)
        tally(G, r.leaves, r.sprays[b + 8] * 16, (r.sprays[b + 8] + r.sprays[b + 9]) * 16);
  const K = new Sprays('hrLight'),
    T = C.makeCtx({ ground: groundH }, { K, bark: new Mesh(256), state: {} });
  T.scale = 1;
  T.dens = 1;
  T.rng = C.makeRng(77);
  const r = T.rng,
    P = (col, shape, o = {}) => K.palette({ col, shape, gloss: 0.4, trans: 0.6, cup: 0.2, vary: 0.6, ...o });
  const a = P([0.038, 0.07, 0.03], 'heart', { young: [0.1, 0.14, 0.035] }),
    b = P([0.046, 0.08, 0.03], 'ovate', { young: [0.11, 0.14, 0.035] });
  const sp = {
    kind: 'vine',
    pal: a,
    pal2: b,
    wood: T.pal.wood,
    L: 0.17,
    W: 0.72,
    n: 34,
    arr: 'alt',
    fwd: 0.6,
    droop: 0.35,
    curl: 0.3,
    roll: 0.6,
    jit: 0.6,
    t0: 0.05,
    flex: 0.3,
    flutter: 0.3,
    r: 0.004,
    miss: 0.05,
  };
  const ivy = {
    ...sp,
    pal: P([0.032, 0.06, 0.028], 'heart', {
      trans: 0.3,
      gloss: 0.3,
      young: [0.075, 0.105, 0.03],
      back: [0.042, 0.07, 0.036],
    }),
    pal2: P([0.036, 0.064, 0.028], 'lobed', {
      trans: 0.3,
      gloss: 0.3,
      young: [0.075, 0.105, 0.03],
      back: [0.046, 0.074, 0.036],
    }),
  };
  const hang = {
    ...sp,
    wood: T.pal.green,
    L: 0.11,
    n: 40,
    arr: 'spiral',
    fwd: 0.3,
    droop: 0.8,
    roll: 1.4,
    flex: 0.5,
    r: 0.003,
  };
  const done = new Uint8Array(NU * NV);
  for (const o of COVER) {
    if (o.fill === false) continue;
    const wing = o.at[2] < L.z0,
      x1 = wing ? L.wx1 : L.x1,
      x0 = wing ? L.wx0 : L.x0,
      z0 = wing ? L.wz0 : L.z0,
      z1 = wing ? L.wz1 : L.z1,
      low = o.low ?? 3.2;
    const shell = (x, y, z) =>
      Math.min(x - x0 - 0.1, x1 - 0.12 - x, z - z0 - 0.15, z1 - 0.15 - z, roofAt(x, z) - (wing ? 0.2 : 0.5) - y);
    const free = (x, y, z) => Math.min(shell(x, y, z), openingsD(x, y, z) - 0.05, y - low + 0.3);
    T.free = free;
    for (let dv = -o.h - 0.3; dv <= o.h + 0.3; dv += CS)
      for (let du = -o.w - 0.3; du <= o.w + 0.3; du += CS) {
        const c = cell(o.u0 + du, o.v0 + dv);
        if (c < 0 || done[c]) continue;
        const p = [0, 1, 2].map((k) => o.at[k] + U[k] * du + V[k] * dv),
          d = openD(o, ...p, 0);
        if (d > 0.3) continue;
        let want = -Math.log(1 - Math.min(0.93, o.k)) * Math.min(1, (0.3 - d) / 0.6) * gain;
        if (o.screen) {
          const fall = Math.min(1, Math.max(0, (fbm(p[2] * 1.1, (o.v0 + dv) * 0.7, 23, 2) - 0.36) * 5));
          want *= fall;
          G[c] = Math.min(G[c], want * (1 - o.screen));
        }
        if (G[c] >= want) continue;
        done[c] = 1;
        let t = o.screen ? 0.2 : 1.0;
        const at = (s) => [p[0] + S[0] * s, p[1] + S[1] * s, p[2] + S[2] * s];
        while (t < 16 && shell(...at(t + 0.2)) > 0) t += 0.2;
        const q = at(t - 0.25);
        if (q[1] < low || free(...q) < 0) continue;
        if (wing && x1 - q[0] > 1.6) continue;
        const wall = x1 - q[0] < 0.8,
          n = wall ? [-1, 0.35, 0] : [-0.4, 1, 0];
        for (let k = 0; k < 14 && G[c] < want; k++) {
          const s = at(o.screen ? t - 0.1 - 0.3 * r() : t - 0.2 - 0.5 * r()),
            e = [0, 1, 2].map((i) => s[i] + U[i] * (r() - 0.5) * 0.5 + V[i] * (r() - 0.5) * 0.5);
          const ang = r() * C.TAU,
            len = 0.45 + 0.3 * r(),
            dir =
              o.screen && wall
                ? [0, Math.sin(ang) * 0.8 - 0.4, Math.cos(ang)]
                : [0, 1, 2].map((i) => U[i] * Math.cos(ang) + V[i] * Math.sin(ang) * 0.8 - (i === 1 ? 0.4 : 0));
          const pts = [0, 0.33, 0.66, 1].map((u) => [
            e[0] + dir[0] * len * (u - 0.5),
            e[1] + dir[1] * len * (u - 0.5) - 0.1 * u * u,
            e[2] + dir[2] * len * (u - 0.5),
          ]);
          if (free(...pts[0]) < 0 || free(...pts[3]) < 0) continue;
          const c0 = K.L.n;
          C.shootS(T, pts, o.screen ? ivy : sp, -1, {
            up: C.jit(r, [S[0] * 0.8 + n[0] * 0.2, S[1] * 0.8 + n[1] * 0.2, n[2]], 0.8),
            tone: 0.4 + (r() - 0.5) * 0.15,
          });
          tally(G, K.L.a, c0, K.L.n);
        }
        if (wall && fbm(q[2] * 0.8, q[1] * 0.8, 5, 2) > 0.5 && r() < 0.5)
          strand(T, q, [-1, -0.5, 0], 0.5 + 0.8 * r(), o.screen ? { ...hang, pal: ivy.pal, pal2: ivy.pal2 } : hang, {
            free,
            k: 1.1,
          });
      }
  }
  if (!K.sprays) return null;
  const A = K.L.a,
    B = K.S.a;
  let w = 0;
  for (let k = 0; k < K.sprays; k++) {
    const o = k * 16,
      f = B[o + 8],
      n = B[o + 9];
    B[o + 8] = w;
    let m = 0;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16,
        h = A[i + 3] * 0.5;
      if (openingsD(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h) < -0.05) continue;
      if (w !== f + j) A.copyWithin(w * 16, i, i + 16);
      w++;
      m++;
    }
    B[o + 9] = m;
  }
  K.L.n = w * 16;
  const rec = K.records();
  rec.hrLight = true;
  rec.hrPlantSkip = true;
  return rec;
}
