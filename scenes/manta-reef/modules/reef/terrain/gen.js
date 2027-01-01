import { buildVolume, VF } from './volume.js';
import { extract, bakeLight, sampleSurface, packQuery } from './mesh.js';
import { CHUNK, sstep, glook } from './common.js';

export const VBYTES = 32;

const q8 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
export function packVerts(V, nv, cell = 1, P = null) {
  const buf = new ArrayBuffer(nv * VBYTES);
  const f = new Float32Array(buf),
    s8 = new Int8Array(buf),
    u8 = new Uint8Array(buf);
  let A = null,
    na = 0,
    ceil = null;
  if (P) {
    ceil = P.ceil;
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (let v = 0; v < nv; v++) {
      const x = V[v * VF],
        z = V[v * VF + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    A = new Float64Array(P.anchors.length * 4);
    for (const a of P.anchors) {
      const r = Math.max(a.r, a.size * 0.45),
        e = r + 0.31;
      if (a.x + e < x0 || a.x - e > x1 || a.z + e < z0 || a.z - e > z1) continue;
      A[na] = a.x;
      A[na + 1] = a.z;
      A[na + 2] = r;
      A[na + 3] = a.h;
      na += 4;
    }
  }
  for (let v = 0; v < nv; v++) {
    const o = v * VF,
      b = v * VBYTES,
      w = v * 8;
    f[w] = V[o];
    f[w + 1] = V[o + 1];
    f[w + 2] = V[o + 2];
    const nx = Math.round(V[o + 3] * 127),
      ny = Math.round(V[o + 4] * 127),
      nz = Math.round(V[o + 5] * 127);
    s8[b + 12] = nx;
    s8[b + 13] = ny;
    s8[b + 14] = nz;
    s8[b + 15] = 127;
    u8[b + 16] = q8(V[o + 6]);
    u8[b + 17] = q8(V[o + 7]);
    u8[b + 18] = q8(V[o + 8]);
    u8[b + 19] = q8(V[o + 10]);
    const tag = V[o + 9];
    u8[b + 20] = q8(V[o + 11] / 4);
    u8[b + 21] = tag >= 200 ? q8(0.4 + (tag - 200) / 90) : 0;
    let free = P ? 1 : 0;
    if (P) {
      const x = V[o],
        y = V[o + 1],
        z = V[o + 2];
      for (let q = 0; q < na; q += 4) {
        const ah = A[q + 3];
        if (!(y > ah - 0.6)) continue;
        const d = Math.hypot(x - A[q], z - A[q + 1]) - A[q + 2];
        if (d < 0.3) free = Math.min(free, sstep(0.0, 0.3, d) + (1 - sstep(ah - 0.6, ah - 0.3, y)));
      }
      free = Math.min(free, sstep(0.0, 0.15, glook(ceil, x, z) - y));
    }
    u8[b + 22] = q8(free);
    u8[b + 23] = q8(V[o + 12] * 0.5 + 0.5);
    f[w + 6] = cell;
    u8[b + 28] = tag > 0 && tag < 200 ? q8(tag / 199) : 128;
    s8[b + 29] = nx;
    s8[b + 30] = ny;
    s8[b + 31] = nz;
  }
  return buf;
}

function cluster(V, I, size) {
  const nt = I.length / 3,
    keys = new Int32Array(nt);
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9;
  for (let o = 0; o < V.length; o += VF) {
    x0 = Math.min(x0, V[o]);
    y0 = Math.min(y0, V[o + 1]);
    z0 = Math.min(z0, V[o + 2]);
  }
  let kmax = 0,
    kmin = 0;
  for (let t = 0; t < nt; t++) {
    const o = I[t * 3] * VF;
    const k = (((V[o] - x0) / size) | 0) + (((V[o + 2] - z0) / size) | 0) * 64 + (((V[o + 1] - y0) / size) | 0) * 4096;
    keys[t] = k;
    if (k > kmax) kmax = k;
    if (k < kmin) kmin = k;
  }
  if (kmin < 0 || kmax > 1 << 22) return clusterSlow(V, I, keys);
  const cnt = new Int32Array(kmax + 1);
  let nc = 0;
  for (let t = 0; t < nt; t++) if (cnt[keys[t]]++ === 0) nc++;
  const start = new Int32Array(nc + 1),
    fill = cnt;
  for (let k = 0, c = 0, acc = 0; k <= kmax; k++) {
    const n = cnt[k];
    if (n) {
      start[c++] = acc;
      fill[k] = acc;
      acc += n;
    }
    start[nc] = acc;
  }
  const J = new Uint32Array(I.length);
  for (let t = 0; t < nt; t++) {
    const d = fill[keys[t]]++ * 3;
    J[d] = I[t * 3];
    J[d + 1] = I[t * 3 + 1];
    J[d + 2] = I[t * 3 + 2];
  }
  const out = new Float32Array(nc * 6);
  for (let c = 0; c < nc; c++) {
    const s = start[c],
      n = start[c + 1] - s;
    let lx = 1e9,
      ly = 1e9,
      lz = 1e9,
      hx = -1e9,
      hy = -1e9,
      hz = -1e9;
    for (let e = s * 3; e < (s + n) * 3; e++) {
      const o = J[e] * VF,
        x = V[o],
        y = V[o + 1],
        z = V[o + 2];
      if (x < lx) lx = x;
      if (x > hx) hx = x;
      if (y < ly) ly = y;
      if (y > hy) hy = y;
      if (z < lz) lz = z;
      if (z > hz) hz = z;
    }
    const w = c * 6;
    out[w] = s;
    out[w + 1] = n;
    out[w + 2] = (lx + hx) / 2;
    out[w + 3] = (ly + hy) / 2;
    out[w + 4] = (lz + hz) / 2;
    out[w + 5] = Math.hypot(hx - lx, hy - ly, hz - lz) / 2;
  }
  return { J, out };
}
function clusterSlow(V, I, keys) {
  const nt = keys.length,
    cnt = new Map();
  for (let t = 0; t < nt; t++) {
    const k = keys[t];
    cnt.set(k, (cnt.get(k) || 0) + 1);
  }
  const ks = [...cnt.keys()].sort((a, b) => a - b),
    start = new Map();
  let acc = 0;
  for (const k of ks) {
    start.set(k, acc);
    acc += cnt.get(k);
  }
  const J = new Uint32Array(I.length),
    fill = new Map(start);
  for (let t = 0; t < nt; t++) {
    const k = keys[t],
      d = fill.get(k);
    fill.set(k, d + 1);
    J[d * 3] = I[t * 3];
    J[d * 3 + 1] = I[t * 3 + 1];
    J[d * 3 + 2] = I[t * 3 + 2];
  }
  const out = new Float32Array(ks.length * 6);
  ks.forEach((k, c) => {
    const s = start.get(k),
      n = cnt.get(k),
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let e = s * 3; e < (s + n) * 3; e++)
      for (let a = 0; a < 3; a++) {
        const v = V[J[e] * VF + a];
        if (v < lo[a]) lo[a] = v;
        if (v > hi[a]) hi[a] = v;
      }
    out.set(
      [
        s,
        n,
        (lo[0] + hi[0]) / 2,
        (lo[1] + hi[1]) / 2,
        (lo[2] + hi[2]) / 2,
        Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2,
      ],
      c * 6,
    );
  });
  return { J, out };
}

export function genChunk(P, c, list) {
  const t0 = performance.now();
  const G = buildVolume(P, c, list);
  const t1 = performance.now();
  const mesh = extract(G, c);
  const t2 = performance.now();
  bakeLight(G, P, mesh);
  const t3 = performance.now();
  const smp = sampleSurface(G, P, mesh, c, [0.1, 0.18, 0.4][c.slevel ?? c.level], P.seed);
  const { V, nv, I } = mesh;
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let v = 0; v < nv; v++) {
    const o = v * VF;
    const x = V[o],
      z = V[o + 2];
    const over = Math.max(c.x0 - x, x - c.x0 - CHUNK, c.z0 - z, z - c.z0 - CHUNK);
    const diff =
      (x < c.x0 && c.nb[1] !== c.level) ||
      (x > c.x0 + CHUNK && c.nb[0] !== c.level) ||
      (z < c.z0 && c.nb[3] !== c.level) ||
      (z > c.z0 + CHUNK && c.nb[2] !== c.level);
    if (diff && over > 0) {
      const s = over * 0.6;
      V[o] -= V[o + 3] * s;
      V[o + 1] -= V[o + 4] * s;
      V[o + 2] -= V[o + 5] * s;
    }
    for (let k = 0; k < 3; k++) {
      if (V[o + k] < box[k]) box[k] = V[o + k];
      if (V[o + k] > box[k + 3]) box[k + 3] = V[o + k];
    }
  }
  const cl = cluster(V, I, [0.8, 1.2, 1.6][c.level]);
  return {
    id: c.id,
    nv,
    verts: packVerts(V, nv, c.cell, P),
    idx: cl.J,
    cl: cl.out,
    box,
    samples: smp.data,
    area: smp.area,
    query: packQuery(G, c),
    tm: [t1 - t0, t2 - t1, t3 - t2],
  };
}
