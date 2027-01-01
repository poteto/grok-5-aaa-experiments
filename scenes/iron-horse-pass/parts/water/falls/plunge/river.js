import { toHalf, blur } from '../../util.js';
import { layoutOf, tierOf } from './layout.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sat = (x) => clamp(x, 0, 1);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export function fromHalf(h) {
  if (typeof Float16Array !== 'undefined') return new Float32Array(new Float16Array(h.buffer, h.byteOffset, h.length));
  const o = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) {
    const x = h[i],
      e = (x >> 10) & 31,
      m = x & 1023,
      s = x & 0x8000 ? -1 : 1;
    o[i] = s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
  }
  return o;
}
export const RIVER = {
  foam: 1.2,
  churn: 1.0,
  bub: 1.0,
  light: 2.5,
  soft: 2.0,
  scale: 1.1,
  thread: 1.0,
  contrast: 1.2,
  deep: 0.9,
  warp: 1.3,
  debug: 0,
  refl: 0.3,
  tgain: 1.45,
  tcap: 0.76,
  tfresh: 1.0,
  twisp: 0.5,
  tplume: 1.0,
  thole: 0.6,
  twarp: 1.6,
  tkeep: 0.5,
  tthick: 1.4,
  tlight: 1.45,
  tveil: 0.3,
  tfib: 1,
  tscale: 1.4,
  tdet: 1.0,
  tx1: 0.95,
  chop: 1.5,
  lace: 0.45,
  pale: 1.1,
  reach: 28,
  clear: 1,
};
export function riverKnobs(H, X9, over = {}) {
  Object.entries(RIVER).forEach(([k, d], i) => {
    X9[i] = over[k] ?? H.param('plunge.r.' + k, d);
  });
}

export function layPlunge(H, D) {
  const { C, B } = H,
    M = D.meta,
    G = M.fields,
    F = D.fields,
    nc = G.nc,
    gn = G.nx * G.nz;
  const { NX, NZ, dx, W, fr } = C,
    N = NX * NZ;
  const K = (k) => H.param('pl' + k, 1);
  const kFoam = K('Foam'),
    kChurn = K('Churn'),
    kBub = K('Bub'),
    kHeave = K('Heave');
  const O = M.origin,
    [fx, fz] = M.dir;
  const loc = (x, z) => {
    const a = x - O[0],
      b = z - O[2];
    return [fz * a - fx * b, fx * a + fz * b];
  };
  const at = (c, x, z) => {
    const u = clamp((x - G.x0) / G.cell - 0.5, 0, G.nx - 1.001),
      v = clamp((z - G.z0) / G.cell - 0.5, 0, G.nz - 1.001),
      i = u | 0,
      j = v | 0,
      o = c * gn + i + G.nx * j,
      a = u - i,
      b = v - j;
    return mix(mix(F[o], F[o + 1], a), mix(F[o + G.nx], F[o + G.nx + 1], a), b);
  };
  const L = B.layers.map(fromHalf);
  while (L.length < 8) L.push(new Float32Array(N * 4));
  const [L0, L1, L2, , L4, L5, L6, L7] = L;
  const X8 = new Float32Array(N * 4),
    X9 = new Float32Array(N * 4);
  const corr = new Float32Array(gn),
    cw = new Float32Array(gn);
  const lift = new Float32Array(N),
    own = new Float32Array(N),
    heave = new Float32Array(N),
    wet = new Float32Array(N);
  const z1 = G.z0 + G.nz * G.cell,
    x1 = G.x0 + G.nx * G.cell;
  const yTop = O[1] + 0.3 * M.H;
  let j0 = NZ,
    j1 = -1;
  for (let j = 0; j < NZ; j++) {
    const [, z] = loc(fr[4 * j], fr[4 * j + 1]);
    if (z > G.z0 - 30 && z < z1 + 30) {
      j0 = Math.min(j0, j);
      j1 = j;
    }
  }
  const rowK = new Float32Array(NZ);
  for (let j = j0; j <= j1; j++) {
    const [, z] = loc(fr[4 * j], fr[4 * j + 1]);
    rowK[j] = (1 - ss(M.zEnd - 16, M.zEnd - 2, z)) * ss(G.z0 - 10, G.z0, z);
  }
  const land = M.land[1],
    LY = layoutOf(M),
    zs = LY.blur(LY.z, 2),
    TR = tierOf(M, H);
  const past = (x, z) => {
    const d = z - LY.at(zs, x);
    return mix(d, z - land, ss(30, 70, z - land));
  };
  for (let j = j0; j <= j1; j++) {
    const rk = rowK[j],
      casc = B.rows[8 * j + 7] > 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        o = 4 * k,
        a = (i + 0.5) * dx - W / 2;
      const [x, z] = loc(fr[4 * j] + fr[4 * j + 3] * a, fr[4 * j + 1] - fr[4 * j + 2] * a);
      const isW = B.extra[o] > 0.02;
      wet[k] = isW ? 1 : 0;
      X9[o] = at(9, x, z);
      X9[o + 1] = at(10, x, z) - ((j + 0.5) * dx) / 3 + 0;
      const dl = past(x, z);
      X9[o + 3] = clamp(dl, -20, 200);
      if (!isW || rk <= 0 || B.surface[k] > yTop) continue;
      const inside = x > G.x0 && x < x1 && z > G.z0 && z < z1;
      const w = rk;
      own[k] = w;
      const stp = TR.lip ? 0 : ss(26, 36, dl) * ss(0.12, 0.6, L1[o + 2]) * 0.8,
        kc = TR.lip && !M.clearD ? 1 - ss(0.6 * TR.clear, 1.2 * TR.clear, dl) : 1;
      const ch = Math.max(inside ? sat(at(2, x, z) * kChurn) * kc : 0, stp),
        fo = inside ? sat(at(3, x, z) * kFoam) * kc : 0,
        bu = Math.max(inside ? sat(at(4, x, z) * kBub) * kc : 0, stp * 0.5);
      const tb = inside ? at(5, x, z) : 0.2,
        hv = inside ? at(6, x, z) * kHeave : 0,
        frs = inside ? at(11, x, z) : 0;
      X8[o] = ch;
      X8[o + 1] = fo;
      X8[o + 2] = bu;
      X8[o + 3] = w;
      X9[o + 2] = frs;
      heave[k] = hv;
      lift[k] = (hv - 0.7 * L6[o + 3] * L6[o]) * w;
      if (inside) {
        const gi = Math.min(G.nx - 1, ((x - G.x0) / G.cell) | 0),
          gk = Math.min(G.nz - 1, ((z - G.z0) / G.cell) | 0),
          q = gi + G.nx * gk;
        corr[q] += clamp(B.surface[k] + lift[k] - O[1] - at(7, x, z) - at(6, x, z), -3, 3);
        cw[q] += 1;
      }
      if (inside && at(8, x, z) > 0.5) {
        const u = at(0, x, z),
          v = at(1, x, z);
        L0[o] = mix(L0[o], fz * u + fx * v, w);
        L0[o + 1] = mix(L0[o + 1], -fx * u + fz * v, w);
      }
      L1[o + 2] = mix(L1[o + 2], ch * 0.6, w);
      L1[o + 3] = mix(L1[o + 3], tb, w);
      L2[o] = mix(L2[o], fo * 0.5, w);
      L2[o + 1] = mix(L2[o + 1], bu * 0.4, w);
      L4[o] *= 1 - 0.8 * w * (1 - ss(20, 30, dl));
      if (casc) {
        L5[o + 2] = mix(L5[o + 2], frs * 0.5, w);
        L5[o + 3] = mix(L5[o + 3], 0.3 * bu, w);
      }
      L6[o + 2] = mix(L6[o + 2], 0, w);
      L6[o + 3] = mix(L6[o + 3], sat(ch * 0.8), w);
      L7[o] = mix(L7[o], 0, w);
      L7[o + 1] = mix(L7[o + 1], 0, w);
      L7[o + 3] = mix(L7[o + 3], 1, w);
      B.white[k] = mix(B.white[k], Math.max(ch, fo), w);
      B.extra[o + 1] = L2[o + 1];
      B.extra[o + 2] = L2[o];
    }
  }
  let off = 0,
    cnt = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (own[k] > 0.5) {
        off += X9[4 * k + 1];
        cnt++;
      }
    }
  off = cnt ? off / cnt : 0;
  for (let k = j0 * NX; k < (j1 + 1) * NX; k++) X9[4 * k + 1] -= off;
  const rows = j1 - j0 + 1,
    base = j0 * NX;
  if (rows > 0) {
    const wsub = wet.subarray(base, base + rows * NX);
    const spread = (arr, c) => {
      const t = new Float32Array(rows * NX);
      for (let k = 0; k < t.length; k++) t[k] = arr[4 * (base + k) + c];
      blur(t, NX, rows, 3, 3, wsub, 2);
      for (let k = 0; k < t.length; k++) if (!wsub[k]) arr[4 * (base + k) + c] = t[k];
    };
    for (let c = 0; c < 4; c++) spread(X8, c);
    spread(X9, 2);
    for (let c = 0; c < 2; c++) {
      const t = new Float32Array(rows * NX);
      for (let k = 0; k < t.length; k++) t[k] = L0[4 * (base + k) + c];
      blur(t, NX, rows, 4, 4, wsub, 2);
      for (let k = 0; k < t.length; k++) L0[4 * (base + k) + c] = mix(L0[4 * (base + k) + c], t[k], own[base + k]);
    }
    for (let j = Math.max(1, j0); j < Math.min(NZ - 1, j1); j++)
      for (let i = 1; i < NX - 1; i++) {
        const k = j * NX + i,
          o = 4 * k;
        if (own[k] <= 0) continue;
        const ga = (heave[k + 1] - heave[k - 1]) / (2 * dx),
          gs = (heave[k + NX] - heave[k - NX]) / (2 * dx),
          cx = fr[4 * j + 2],
          cz = fr[4 * j + 3];
        L1[o] += (cz * ga + cx * gs) * own[k];
        L1[o + 1] += (-cx * ga + cz * gs) * own[k];
      }
  }
  const V = B.V;
  for (let o = 0; o < V.length; o += 12) {
    const i = clamp(Math.round(V[o + 4] * NX - 0.5), 0, NX - 1),
      j = clamp(Math.round(V[o + 5] * NZ - 0.5), 0, NZ - 1),
      k = j * NX + i;
    if (own[k] <= 0) continue;
    V[o + 1] += lift[k];
    V[o + 3] = mix(V[o + 3], sat(X8[4 * k] * 0.8), own[k]);
  }
  for (let k = 0; k < N; k++) B.surface[k] += lift[k];
  riverKnobs(H, X9);
  B.layers = [...L.slice(0, 8), X8, X9].map(toHalf);
  B.layers.push(new Uint16Array(N * 4));
  D.knobs = X9.slice(0, 32);
  for (let q = 0; q < gn; q++)
    if (cw[q]) {
      corr[q] /= cw[q];
      cw[q] = 1;
    }
  blur(corr, G.nx, G.nz, 3, 3, cw, 2);
  D.corr = corr;
  return { j0, j1, cells: cnt };
}
