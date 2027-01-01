import { unpackU8 } from '../../engine/zstd.js';

import { Geo, MAT } from '../geo.js';
import { guideRock } from '../../teams/geometry/share.js';

async function readAsset() {
  const url = new URL('../../teams/geometry/reef-sim.bin', import.meta.url);
  return await (await fetch(url)).arrayBuffer();
}

let cache = null;
async function load() {
  if (cache) return cache;
  cache = (async () => {
    let raw = new Uint8Array(await readAsset());
    raw = await unpackU8(raw);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
      levels = [];
    for (let o = 0; o + 40 <= raw.length;) {
      const h = [];
      for (let i = 0; i < 10; i++) h.push(dv.getUint32(o + i * 4, true));
      o += 40;
      const s = [];
      for (let i = 3; i < 10; i++) {
        s.push(raw.subarray(o, o + h[i]));
        o += h[i];
      }
      levels.push({ nv: h[0], nt: h[1], q: h[2] / 1000, s });
    }
    return levels;
  })();
  return cache;
}

function decode(L) {
  const { nv, nt, q, s } = L,
    [code, ref, d0, d1, d2, sa, sc] = s,
    D = [d0, d1, d2];
  const P = new Int32Array(nv * 3),
    A = new Int8Array(nv * 2),
    I = new Uint32Array(nt * 3),
    F = new Int32Array(nt * 6 + 9);
  let v = 0,
    ci = 0,
    ri = 0,
    di = 0,
    ii = 0,
    fh = 0,
    ft = 0;
  const vr = () => {
    let r = 0,
      sh = 0,
      b;
    do {
      b = ref[ri++];
      r |= (b & 127) << sh;
      sh += 7;
    } while (b & 128);
    return r;
  };
  const un = (z) => (z >>> 1) ^ -(z & 1);
  const add = (x, y, z, a, c, wide) => {
    const o = v * 3;
    P[o] = x;
    P[o + 1] = y;
    P[o + 2] = z;
    for (let k = 0; k < 3; k++) P[o + k] += un(wide ? vr() : D[k][di]);
    if (!wide) di++;
    A[v * 2] = a + un(sa[v]);
    A[v * 2 + 1] = c + un(sc[v]);
    return v++;
  };
  const push = (a, b, o) => {
    F[ft++] = a;
    F[ft++] = b;
    F[ft++] = o;
  };
  let lx = 0,
    ly = 0,
    lz = 0;
  while (ci < code.length) {
    ci++;
    ft = fh = 0;
    const t = [0, 0, 0];
    for (let e = 0; e < 3; e++) {
      const r = vr();
      t[e] = r ? v - r : add(lx, ly, lz, 16, 0, true);
      lx = P[t[e] * 3];
      ly = P[t[e] * 3 + 1];
      lz = P[t[e] * 3 + 2];
      I[ii++] = t[e];
    }
    push(t[0], t[1], t[2]);
    push(t[1], t[2], t[0]);
    push(t[2], t[0], t[1]);
    while (fh < ft) {
      const a = F[fh++],
        b = F[fh++],
        o = F[fh++],
        k = code[ci++];
      if (k === 2) continue;
      let c;
      if (k === 1) c = v - vr();
      else
        c = add(
          P[a * 3] + P[b * 3] - P[o * 3],
          P[a * 3 + 1] + P[b * 3 + 1] - P[o * 3 + 1],
          P[a * 3 + 2] + P[b * 3 + 2] - P[o * 3 + 2],
          A[a * 2],
          A[a * 2 + 1],
          k === 4,
        );
      I[ii++] = b;
      I[ii++] = a;
      I[ii++] = c;
      push(a, c, b);
      push(c, b, a);
    }
  }
  const pos = new Float32Array(nv * 3),
    inv = 1 / q;
  for (let i = 0; i < nv * 3; i += 3) {
    pos[i] = P[i] * inv - 120;
    pos[i + 1] = P[i + 1] * inv - 8;
    pos[i + 2] = P[i + 2] * inv - 120;
  }
  return { nv, pos, A, I };
}

const X0 = -112,
  Z0 = -96,
  CELL = 0.4,
  NX = 580,
  NZ = 360;
let HG = null;
function raster(pos, I) {
  HG = new Float32Array(NX * NZ).fill(-1e9);
  const inv = 1 / CELL;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = (pos[a] - X0) * inv,
      az = (pos[a + 2] - Z0) * inv,
      bx = (pos[b] - X0) * inv,
      bz = (pos[b + 2] - Z0) * inv,
      cx = (pos[c] - X0) * inv,
      cz = (pos[c + 2] - Z0) * inv;
    const ay = pos[a + 1],
      by = pos[b + 1],
      cy = pos[c + 1];
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      i1 = Math.min(NX - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))),
      j1 = Math.min(NZ - 1, Math.floor(Math.max(az, bz, cz)));
    const d = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(d) < 1e-9 || i0 > i1 || j0 > j1) continue;
    const id = 1 / d;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const u = ((i - ax) * (cz - az) - (j - az) * (cx - ax)) * id,
          w = ((bx - ax) * (j - az) - (bz - az) * (i - ax)) * id;
        if (u < -1e-4 || w < -1e-4 || u + w > 1.0001) continue;
        const y = ay + (by - ay) * u + (cy - ay) * w,
          o = j * NX + i;
        if (y > HG[o]) HG[o] = y;
      }
  }
}

export function reefHeight(x, z) {
  if (!HG) return guideRock(x, z);
  const fx = (x - X0) / CELL,
    fz = (z - Z0) / CELL;
  const i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return guideRock(x, z);
  const o = j * NX + i,
    a = HG[o],
    b = HG[o + 1],
    c = HG[o + NX],
    d = HG[o + NX + 1];
  if (a < -1e8 || b < -1e8 || c < -1e8 || d < -1e8) {
    const n = HG[Math.round(fz) * NX + Math.round(fx)];
    return n > -1e8 ? n : guideRock(x, z);
  }
  const u = fx - i,
    w = fz - j;
  return (a + (b - a) * u) * (1 - w) + (c + (d - c) * u) * w;
}

const LONE = [
  [42.8, -75.4, 11],
  [-17.2, -77.7, 11],
  [-58.7, 32.0, 12],
  [-85.4, 12.3, 10],
  [-60.5, -64.3, 10],
  [102.7, 0.1, 13],
  [58.8, 24.8, 7],
];
function sinkLone(pos) {
  for (let i = 0; i < pos.length; i += 3)
    for (const [x, z, r] of LONE) {
      const d = Math.hypot(pos[i] - x, pos[i + 2] - z);
      if (d < r + 3 && pos[i + 1] > -8) pos[i + 1] = Math.max(-8, pos[i + 1] - 14 * Math.min(1, (r + 3 - d) / 3));
    }
}

export async function buildReef(world, { lod = 1, opts = {} } = {}) {
  const levels = await load();
  const L = decode(levels[lod < 0.3 && levels[1] ? 1 : 0]);
  const { nv, pos, A, I } = L;
  sinkLone(pos);
  raster(pos, I);
  const nf = I.length / 3,
    FN = new Float32Array(nf * 3),
    best = new Float32Array(nv),
    refN = new Int32Array(nv);
  for (let f = 0; f < nf; f++) {
    const a = I[f * 3] * 3,
      b = I[f * 3 + 1] * 3,
      c = I[f * 3 + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const ar = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9;
    FN[f * 3] = nx;
    FN[f * 3 + 1] = ny;
    FN[f * 3 + 2] = nz;
    for (let e = 0; e < 3; e++) {
      const v = I[f * 3 + e];
      if (ar > best[v]) {
        best[v] = ar;
        refN[v] = f;
      }
    }
  }
  const split = new Int32Array(nv).fill(-1);
  let extra = 0;
  const N2 = new Float32Array(nv * 3 * 2);
  const J = new Uint32Array(I.length);
  for (let f = 0; f < nf; f++) {
    const nx = FN[f * 3],
      ny = FN[f * 3 + 1],
      nz = FN[f * 3 + 2],
      ar = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9,
      w = 1 / Math.sqrt(ar);
    for (let e = 0; e < 3; e++) {
      const v = I[f * 3 + e],
        r = refN[v];
      let o = v;
      if (r !== f && nx * FN[r * 3] + ny * FN[r * 3 + 1] + nz * FN[r * 3 + 2] < 0.5 * ar * best[v]) {
        if (split[v] < 0) split[v] = nv + extra++;
        o = split[v];
      }
      J[f * 3 + e] = o;
      N2[o * 3] += nx * w;
      N2[o * 3 + 1] += ny * w;
      N2[o * 3 + 2] += nz * w;
    }
  }
  const tot = nv + extra,
    src = new Int32Array(tot);
  for (let i = 0; i < nv; i++) {
    src[i] = i;
    if (split[i] >= 0) src[split[i]] = i;
  }
  const g = new Geo(tot),
    F = g.f,
    U = g.u,
    S = g.s;
  for (let i = 0; i < tot; i++) {
    const sv = src[i],
      i3 = sv * 3,
      n3 = i * 3,
      x = pos[i3],
      y = pos[i3 + 1],
      z = pos[i3 + 2];
    const l = 127 / (Math.hypot(N2[n3], N2[n3 + 1], N2[n3 + 2]) || 1),
      o = i * 8,
      q = i * 32 + 12;
    F[o] = x;
    F[o + 1] = y;
    F[o + 2] = z;
    F[o + 4] = x;
    F[o + 5] = z;
    S[q] = Math.round(N2[n3] * l);
    S[q + 1] = Math.round(N2[n3 + 1] * l);
    S[q + 2] = Math.round(N2[n3 + 2] * l);
    const ao = A[sv * 2] / 20,
      cav = A[sv * 2 + 1] / 10;
    const wear = Math.max(0, Math.min(1, 0.55 - Math.max(0, y) * 0.035 - cav * 0.2));
    const tn = Math.sin(x * 0.045 + z * 0.03) * 0.6 + Math.sin(z * 0.07 - x * 0.02 + y * 0.1) * 0.4;
    const r = (127.5 * (1 + 0.05 * tn) + 0.5) | 0,
      gg = (127.5 * (1 + 0.03 * tn) + 0.5) | 0,
      bb = (127.5 * (1 + 0.01 * tn) + 0.5) | 0;
    U[o + 6] = (MAT.ROCK | (128 << 8) | (((wear * 255) | 0) << 16) | (((cav * 255) | 0) << 24)) >>> 0;
    U[o + 7] = (r | (gg << 8) | (bb << 16) | (((ao * 255) | 0) << 24)) >>> 0;
  }
  g.nv = tot;
  g.idx = J;
  g.ni = J.length;
  world.add(g, { name: 'rock' });
  return { tris: g.tris, verts: tot, source: 'reef-sim' };
}
