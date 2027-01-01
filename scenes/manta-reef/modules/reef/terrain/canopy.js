import { discBins } from '../lib/habitat-shade.js';

export const FLOOR_CANOPY = {
  reach: 2.2,
  opacity: 0.9,
  ao: 0.55,
  sky: 0.5,
  depth: 0.85,
  warm: 0.8,
  vary: 0.85,
  crease: 0.7,
  crack: 0.75,
  skyK: 1.2,
  gain: 1.45,
};

export function packPlain(vb, v0, v1) {
  for (let v = v0; v < v1; v++) vb[v * 32 + 21] = Math.round((vb[v * 32 + 21] / 255) * 15) << 4;
}

export function shadeFloor(vb, vf, nv, seats, K = 1, P = FLOOR_CANOPY) {
  const { S, start, tint } = seats,
    O = [];
  const n = start ? start.length - 1 : 0,
    useTint = tint && tint.length >= 7;
  if (useTint)
    for (let o = 0; o + 6 < tint.length; o += 7) {
      const R = tint[o + 3];
      if (!(R > 0.1)) continue;
      const r = Math.min(R, 2.5);
      O.push(
        tint[o],
        tint[o + 1] + r * 0.4,
        tint[o + 2],
        r * 1.15,
        Math.max(0.12, r * 0.5),
        P.opacity * Math.min(1, 0.5 + R * 2),
      );
    }
  for (let i = 0; i < n; i++) {
    const a = start[i],
      e = start[i + 1];
    const table = e - a >= 24 && S[a + 4] < S[a + 16] * 0.7;
    let r = 0,
      lo = 1e9,
      hi = -1e9,
      last = a;
    const ax = S[a + 5],
      ay = S[a + 6],
      az = S[a + 7],
      bx = S[a + 8],
      by = S[a + 9],
      bz = S[a + 10];
    for (let s = a; s < e; s += 12) {
      const h = (S[s] - bx) * ax + (S[s + 1] - by) * ay + (S[s + 2] - bz) * az;
      lo = Math.min(lo, h - S[s + 3]);
      hi = Math.max(hi, h + S[s + 3]);
      if (S[s + 4] >= r) {
        r = S[s + 4];
        last = s;
      }
    }
    if (useTint && !table && r < 1.2) continue;
    const hh = Math.max(0.08, (hi - Math.max(lo, 0)) * 0.5);
    O.push(
      S[last],
      S[last + 1],
      S[last + 2],
      r * 1.25,
      table ? 0.35 : Math.max(hh, r * 0.4),
      hi - Math.max(lo, 0) < 0.1 && !table ? 0.25 : table ? 0.9 : 0.75,
    );
  }
  const vs8 = new Int8Array(vb.buffer, vb.byteOffset, vb.byteLength),
    E = P.reach;
  const m = O.length / 6,
    D = new Float64Array(m * 8);
  for (let i = 0; i < m; i++) {
    const o = i * 6,
      t = i * 8,
      r = O[o + 3],
      L = r * E + 1e-3;
    D[t] = O[o];
    D[t + 1] = O[o + 1];
    D[t + 2] = O[o + 2];
    D[t + 3] = r;
    D[t + 4] = Math.max(O[o + 4], 0.2);
    D[t + 5] = O[o + 5];
    D[t + 6] = r * E;
    D[t + 7] = L * L;
  }
  const G =
    E > 0.9
      ? discBins(D, 8, m, (t) => (D[t + 3] > 0 && Number.isFinite(D[t + 1]) && D[t + 4] < 1e9 ? D[t + 6] + 1e-3 : NaN))
      : null;
  if (G) shadeAll(vb, vf, vs8, nv, D, G, K, P);
  else shadeSlow(vb, vf, vs8, nv, O, K, P);
}

function shadeAll(vb, vf, vs8, nv, D, G, K, P) {
  const { x0, z0, inv, nx, nz, head, list } = G,
    E = P.reach,
    ao = P.ao,
    sky = P.sky,
    gain = Math.min(1.2, K * 1.2),
    span = E - 0.9;
  for (let v = 0; v < nv; v++) {
    const w = v * 8,
      b = v * 32,
      x = vf[w],
      z = vf[w + 2],
      fx = (x - x0) * inv,
      fz = (z - z0) * inv;
    let t = 1;
    if (fx >= 0 && fz >= 0 && fx < nx && fz < nz) {
      const c = (fz | 0) * nx + (fx | 0),
        e = head[c + 1];
      let q = head[c];
      if (q < e) {
        const y = vf[w + 1],
          mx = vs8[b + 12] / 127,
          my = vs8[b + 13] / 127,
          mz = vs8[b + 14] / 127;
        for (; q < e; q++) {
          const o = list[q],
            dx = D[o] - x,
            dz = D[o + 2] - z,
            L2 = D[o + 7];
          if (dx * dx + dz * dz > L2) continue;
          const r = D[o + 3],
            dy = D[o + 1] - y,
            sy = (dy / D[o + 4]) * r * (dy > 0 ? 0.45 : 0.8),
            d2 = dx * dx + sy * sy + dz * dz;
          if (d2 > L2) continue;
          const d = Math.sqrt(d2) / r;
          if (d >= E) continue;
          const face = (dx * mx + dy * my + dz * mz) / Math.max(0.1, Math.sqrt(dx * dx + dy * dy + dz * dz));
          const cover = d < 0.9 ? 1 : (1 - (d - 0.9) / span) ** 1.6;
          t *= 1 - D[o + 5] * cover * Math.min(1, Math.max(0.2, 0.6 + face));
        }
      }
    }
    const s = Math.min(1, (1 - t) * gain);
    vb[b + 16] = Math.round(vb[b + 16] * (1 - ao * s));
    vb[b + 17] = Math.round(vb[b + 17] * (1 - sky * s));
    vb[b + 21] = (Math.round((vb[b + 21] / 255) * 15) << 4) | Math.round(s * 15);
  }
}

function shadeSlow(vb, vf, vs8, nv, O, K, P) {
  const E = P.reach;
  const bins = new Map(),
    key = (i, j) => (i + 512) * 1024 + j + 512;
  for (let o = 0; o < O.length; o += 6) {
    const R = O[o + 3] * E;
    for (let a = Math.floor((O[o] - R) / 2); a <= Math.floor((O[o] + R) / 2); a++)
      for (let b = Math.floor((O[o + 2] - R) / 2); b <= Math.floor((O[o + 2] + R) / 2); b++) {
        const k = key(a, b);
        let l = bins.get(k);
        if (!l) bins.set(k, (l = []));
        l.push(o);
      }
  }
  for (let v = 0; v < nv; v++) {
    const w = v * 8,
      b = v * 32,
      x = vf[w],
      y = vf[w + 1],
      z = vf[w + 2],
      l = bins.get(key(Math.floor(x / 2), Math.floor(z / 2)));
    let t = 1;
    if (l) {
      const nx = vs8[b + 12] / 127,
        ny = vs8[b + 13] / 127,
        nz = vs8[b + 14] / 127;
      for (let q = 0; q < l.length; q++) {
        const o = l[q],
          r = O[o + 3],
          dx = O[o] - x,
          dz = O[o + 2] - z,
          lim = r * E;
        if (dx > lim || dx < -lim || dz > lim || dz < -lim) continue;
        const dy = O[o + 1] - y,
          sy = (dy / Math.max(O[o + 4], 0.2)) * r * (dy > 0 ? 0.45 : 0.8);
        const d = Math.sqrt(dx * dx + sy * sy + dz * dz) / r;
        if (d >= E) continue;
        const face = (dx * nx + dy * ny + dz * nz) / Math.max(0.1, Math.sqrt(dx * dx + dy * dy + dz * dz));
        const cover = d < 0.9 ? 1 : (1 - (d - 0.9) / (E - 0.9)) ** 1.6;
        t *= 1 - O[o + 5] * cover * Math.min(1, Math.max(0.2, 0.6 + face));
      }
    }
    const s = Math.min(1, (1 - t) * Math.min(1.2, K * 1.2));
    vb[b + 16] = Math.round(vb[b + 16] * (1 - P.ao * s));
    vb[b + 17] = Math.round(vb[b + 17] * (1 - P.sky * s));
    vb[b + 21] = (Math.round((vb[b + 21] / 255) * 15) << 4) | Math.round(s * 15);
  }
}
