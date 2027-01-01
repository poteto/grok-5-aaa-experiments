//
//
import { ATTR } from './mesh_geom.js';

const spread = (v) => {
  v &= 1023;
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  return (v | (v << 2)) & 0x09249249;
};

/** g: prepared geometry. Returns { idx, chunks: [{ g, start, count, box }] } or null for small or instanced models. */
export function chunkModel(g, { min = 30000, per = 6000 } = {}) {
  const r = g.ranges[0];
  if (!r || r.set >= 0 || r.start !== 0 || r.count / 3 < min) return null;
  const n = r.count / 3,
    I = g.idx,
    P = g.P,
    A = g.attr,
    ng = g.groups.length;
  const C = new Float32Array(n * 3),
    grp = new Uint16Array(n),
    lo = new Float64Array(ng * 3).fill(Infinity),
    hi = new Float64Array(ng * 3).fill(-Infinity);
  for (let t = 0; t < n; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3,
      k = (grp[t] = A[I[t * 3] * ATTR + 6] >>> 16);
    for (let j = 0; j < 3; j++) {
      const v = (C[t * 3 + j] = (P[a + j] + P[b + j] + P[c + j]) / 3);
      if (v < lo[k * 3 + j]) lo[k * 3 + j] = v;
      if (v > hi[k * 3 + j]) hi[k * 3 + j] = v;
    }
  }
  const sc = new Float64Array(ng);
  for (let k = 0; k < ng; k++)
    sc[k] = 1023 / Math.max(hi[k * 3] - lo[k * 3], hi[k * 3 + 1] - lo[k * 3 + 1], hi[k * 3 + 2] - lo[k * 3 + 2], 1e-6);
  //
  const B = 32768,
    key = new Int32Array(n),
    cnt = new Int32Array(ng * B + 1);
  if (ng > 256) return null;
  for (let t = 0; t < n; t++) {
    const k = grp[t],
      o = k * 3,
      s = sc[k] / 32;
    const m =
      spread(((C[t * 3] - lo[o]) * s) | 0) |
      (spread(((C[t * 3 + 1] - lo[o + 1]) * s) | 0) << 1) |
      (spread(((C[t * 3 + 2] - lo[o + 2]) * s) | 0) << 2);
    key[t] = k * B + m;
    cnt[key[t] + 1]++;
  }
  for (let i = 0; i < ng * B; i++) cnt[i + 1] += cnt[i];
  const idx = new Uint32Array(n * 3),
    order = new Uint32Array(n);
  for (let t = 0; t < n; t++) {
    const o = cnt[key[t]]++ * 3;
    order[o / 3] = t;
    idx[o] = I[t * 3];
    idx[o + 1] = I[t * 3 + 1];
    idx[o + 2] = I[t * 3 + 2];
  }
  const chunks = [];
  for (let k = 0; k < ng; k++) {
    const s0 = k ? cnt[k * B - 1] : 0,
      s1 = cnt[k * B + B - 1],
      m = s1 - s0;
    if (!m) continue;
    const parts = Math.max(1, Math.round(m / per));
    for (let q = 0; q < parts; q++) {
      const a = s0 + Math.floor((m * q) / parts),
        b = s0 + Math.floor((m * (q + 1)) / parts),
        box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = a * 3; i < b * 3; i++) {
        const v = idx[i] * 3;
        for (let j = 0; j < 3; j++) {
          const x = P[v + j];
          if (x < box[j]) box[j] = x;
          if (x > box[j + 3]) box[j + 3] = x;
        }
      }
      chunks.push({ g: k, start: a * 3, count: (b - a) * 3, box });
    }
  }
  globalThis.__mf?.(C, key, cnt);
  return { idx, chunks, order };
}

/*                                                                                                                   */
export function cutChunks(ch, full, kept) {
  const n = full.length / 3,
    keep = new Uint8Array(n);
  let k = 0;
  for (let t = 0; t < n && k + 2 < kept.length; t++)
    if (full[t * 3] === kept[k] && full[t * 3 + 1] === kept[k + 1] && full[t * 3 + 2] === kept[k + 2]) {
      keep[t] = 1;
      k += 3;
    }
  if (k !== kept.length || !ch.order) return null;
  const idx = new Uint32Array(kept.length),
    chunks = [];
  let o = 0;
  for (const c of ch.chunks) {
    const s = o;
    for (let i = c.start; i < c.start + c.count; i += 3)
      if (keep[ch.order[i / 3]]) {
        idx[o++] = ch.idx[i];
        idx[o++] = ch.idx[i + 1];
        idx[o++] = ch.idx[i + 2];
      }
    if (o > s) chunks.push({ g: c.g, start: s, count: o - s, box: c.box });
  }
  return { idx, chunks };
}
