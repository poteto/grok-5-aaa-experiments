import { STRIDE, H } from '../corals/site.js';
import { SPECIES } from '../corals/species.js';

export const CANOPY = { reach: 2.2, drop: 0.8, cover: 0.5, region: 6.0 };

const OPAQUE = {
  massive: 0.95,
  column: 0.9,
  table: 0.9,
  shelf: 0.9,
  whorl: 0.9,
  crust: 0.4,
  corymb: 0.85,
  branch: 0.75,
  hispid: 0.8,
  bush: 0.8,
};
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a, b, v) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);

export function coloniesOf(list) {
  const O = [];
  for (const r of list) {
    if (!r.n || !r.D) continue;
    for (const c of r.chunks || []) {
      const g = c.r;
      if (!g || !g.i || !g.i.length) continue;
      const info = g.seen || g.info;
      c.list.forEach((i, m) => {
        const o = m * 6,
          d = i * STRIDE,
          D = r.D,
          F = SPECIES[D[d + H.sp]] || {};
        const rad = info[o + 4];
        if (!(rad > 0.06)) return;
        const R = Math.min(rad * 0.8, Math.max(D[d + H.R] || rad, rad * 0.6), 3.5);
        const flat = info[o] < 0.12;
        O.push(
          info[o + 1],
          info[o + 2],
          info[o + 3],
          Math.max(R, 0.12),
          flat ? 0.35 : (OPAQUE[F.form] ?? 0.7),
          D[d],
          D[d + 1],
          D[d + 2],
        );
      });
    }
  }
  return new Float32Array(O);
}

export function shadeWalls(vb, vf, parts, O, K = CANOPY) {
  const n = O.length / 8,
    U = new Uint32Array(vb.buffer, vb.byteOffset, vb.byteLength >> 2),
    S8 = new Int8Array(vb.buffer, vb.byteOffset, vb.byteLength);
  const C = 2.5,
    G = 3,
    wide = new Map();
  const D = new Float64Array(n * 12),
    cell = new Int32Array(n * 6),
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) {
    const o = i * 8,
      t = i * 12,
      R = O[o + 3],
      e = R * K.reach + R * K.drop + K.cover,
      lim = R * (K.reach + K.drop) + K.cover;
    for (let a = 0; a < 8; a++) D[t + a] = O[o + a];
    D[t + 8] = lim * lim;
    D[t + 9] = Math.min(1, 0.3 + R * 1.2);
    D[t + 10] = R * 0.7;
    D[t + 11] = R + K.cover;
    for (let a = 0; a < 3; a++) {
      const c0 = Math.floor((O[o + a] - e) / C),
        c1 = Math.floor((O[o + a] + e) / C);
      cell[i * 6 + a] = c0;
      cell[i * 6 + 3 + a] = c1;
      if (c0 < lo[a]) lo[a] = c0;
      if (c1 > hi[a]) hi[a] = c1;
    }
    const k = key(Math.floor(O[o] / G), Math.floor(O[o + 1] / G), Math.floor(O[o + 2] / G));
    wide.set(k, (wide.get(k) || 0) + R * R);
  }
  const nx = n ? hi[0] - lo[0] + 1 : 0,
    ny = n ? hi[1] - lo[1] + 1 : 0,
    nz = n ? hi[2] - lo[2] + 1 : 0;
  const head = new Int32Array(nx * ny * nz + 1);
  let list = null;
  for (let pass = 0; pass < 2; pass++) {
    const at = pass ? head.slice() : head;
    for (let i = 0; i < n; i++) {
      const c = i * 6;
      for (let a = cell[c]; a <= cell[c + 3]; a++)
        for (let b = cell[c + 1]; b <= cell[c + 4]; b++)
          for (let k = cell[c + 2]; k <= cell[c + 5]; k++) {
            const q = ((a - lo[0]) * ny + (b - lo[1])) * nz + (k - lo[2]);
            if (pass) list[at[q]++] = i * 12;
            else at[q + 1]++;
          }
    }
    if (!pass) {
      for (let q = 0; q < head.length - 1; q++) head[q + 1] += head[q];
      list = new Int32Array(head[head.length - 1]);
    }
  }
  const span = Math.ceil(K.region / G),
    memo = new Map(),
    fall = [];
  for (let a = -span; a <= span; a++)
    for (let b = -span; b <= span; b++)
      for (let c = -span; c <= span; c++) fall.push(1 - ss(K.region * 0.5, K.region * 1.3, Math.hypot(a, b, c) * G));
  const region = (i, j, k) => {
    const id = key(i, j, k);
    let v = memo.get(id);
    if (v !== undefined) return v;
    v = 0;
    let f = 0;
    for (let a = -span; a <= span; a++)
      for (let b = -span; b <= span; b++)
        for (let c = -span; c <= span; c++, f++) {
          const w = wide.get(key(i + a, j + b, k + c));
          if (w) v += w * fall[f];
        }
    v = ss(0.3, 3.0, v);
    memo.set(id, v);
    return v;
  };
  const B = {
    D,
    head,
    list,
    x0: lo[0],
    y0: lo[1],
    z0: lo[2],
    nx,
    ny,
    nz,
    C,
    G,
    region: n ? region : () => 0,
    reach: K.reach,
    down: 1 + K.drop * 1.6,
  };
  for (const p of parts) shadePart(B, U, vf, S8, p.v0, p.v0 + p.nv);
}
const q5 = (v) => Math.round(sat(v) * 31);
function shadePart(B, U, vf, S8, v0, v1) {
  const { D, head, list, x0, y0, z0, nx, ny, nz, C, G, region, reach, down } = B;
  let ri = NaN,
    rj = NaN,
    rk = NaN,
    reg = 0;
  for (let v = v0; v < v1; v++) {
    const w = v * 8,
      b = v * 32,
      x = vf[w],
      y = vf[w + 1],
      z = vf[w + 2];
    let t = 1,
      cov = 0;
    const ci = Math.floor(x / C) - x0,
      cj = Math.floor(y / C) - y0,
      ck = Math.floor(z / C) - z0;
    if (ci >= 0 && cj >= 0 && ck >= 0 && ci < nx && cj < ny && ck < nz) {
      const c = (ci * ny + cj) * nz + ck,
        e1 = head[c + 1];
      let m = head[c];
      if (m < e1) {
        const mx = S8[b + 12] / 127,
          my = S8[b + 13] / 127,
          mz = S8[b + 14] / 127;
        for (; m < e1; m++) {
          const o = list[m],
            dx = D[o] - x,
            dy = D[o + 1] - y,
            dz = D[o + 2] - z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > D[o + 8]) continue;
          const R = D[o + 3],
            d = Math.sqrt(d2);
          const ey = dy > 0 ? dy / down : dy * 1.3,
            e = Math.sqrt(dx * dx + ey * ey + dz * dz) / R;
          if (e < reach) {
            const face = (dx * mx + dy * my + dz * mz) / Math.max(d, 0.1);
            const s = e < 0.95 ? 1 : (1 - (e - 0.95) / (reach - 0.95)) ** 1.5;
            t *= 1 - D[o + 4] * s * Math.min(1, Math.max(0.4, 0.8 + face));
          }
          const ex = D[o + 5] - x,
            ey2 = D[o + 6] - y,
            ez = D[o + 7] - z;
          const g = Math.min(d, Math.sqrt(ex * ex + ey2 * ey2 + ez * ez));
          cov += (1 - ss(D[o + 10], D[o + 11], g)) * D[o + 9];
        }
      }
    }
    const c = U[w + 6],
      lush = ((c >> 5) & 31) / 31;
    const i = Math.floor(x / G),
      j = Math.floor(y / G),
      k = Math.floor(z / G);
    if (i !== ri || j !== rj || k !== rk) {
      ri = i;
      rj = j;
      rk = k;
      reg = region(i, j, k);
    }
    const cover = lush + (sat(cov) - lush) * reg;
    U[w + 6] = (c & 0xfff0001f) | (q5(cover) << 5) | (q5(1 - t) << 10) | (q5(reg) << 15);
  }
}
