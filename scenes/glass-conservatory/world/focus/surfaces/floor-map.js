import { L } from '../../layout.js';
export const FM = { x0: L.x0 - 0.1, z0: L.wz0 - 0.3, x1: L.x1 - 1.2, z1: L.z1 + 0.2, c: 0.02 };

const hash = (i, k) => {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

function dist(seed, nx, nz) {
  const d = new Float32Array(nx * nz);
  for (let i = 0; i < d.length; i++) d[i] = seed[i] ? 0 : 1e6;
  const D = 1.4142;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      let v = d[c];
      if (!v) continue;
      if (i > 0) v = Math.min(v, d[c - 1] + 1);
      if (j > 0) {
        v = Math.min(v, d[c - nx] + 1);
        if (i > 0) v = Math.min(v, d[c - nx - 1] + D);
        if (i < nx - 1) v = Math.min(v, d[c - nx + 1] + D);
      }
      d[c] = v;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let i = nx - 1; i >= 0; i--) {
      const c = j * nx + i;
      let v = d[c];
      if (!v) continue;
      if (i < nx - 1) v = Math.min(v, d[c + 1] + 1);
      if (j < nz - 1) {
        v = Math.min(v, d[c + nx] + 1);
        if (i < nx - 1) v = Math.min(v, d[c + nx + 1] + D);
        if (i > 0) v = Math.min(v, d[c + nx - 1] + D);
      }
      d[c] = v;
    }
  return d;
}

export function bakeFloor(parts) {
  const { x0, z0, c } = FM,
    nx = Math.ceil((FM.x1 - x0) / c),
    nz = Math.ceil((FM.z1 - z0) / c),
    N = nx * nz;
  const id = new Int32Array(N).fill(-1),
    top = new Float32Array(N).fill(-9),
    wear = new Float32Array(N);
  let base = 0;
  for (const p of parts) {
    if (p.mat !== 'pave' || p.instances || !p.geometry?.index) continue;
    const { position: P, normal: Nn, index: I, extra: E } = p.geometry,
      nv = P.length / 3;
    const par = new Int32Array(nv);
    for (let i = 0; i < nv; i++) par[i] = i;
    const f = (i) => {
      while (par[i] !== i) {
        par[i] = par[par[i]];
        i = par[i];
      }
      return i;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = f(I[t]);
      par[f(I[t + 1])] = a;
      par[f(I[t + 2])] = a;
    }
    const map = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        e = I[t + 2];
      if (Nn[3 * a + 1] < 0.6 || P[3 * a + 1] > 0.25) continue;
      const r = f(a);
      let s = map.get(r);
      if (s === undefined) map.set(r, (s = base++));
      const ax = (P[3 * a] - x0) / c,
        az = (P[3 * a + 2] - z0) / c,
        bx = (P[3 * b] - x0) / c,
        bz = (P[3 * b + 2] - z0) / c,
        cx = (P[3 * e] - x0) / c,
        cz = (P[3 * e + 2] - z0) / c;
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        i1 = Math.min(nx - 1, Math.ceil(Math.max(ax, bx, cx))),
        j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))),
        j1 = Math.min(nz - 1, Math.ceil(Math.max(az, bz, cz)));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = i + 0.5 - ax,
            pz = j + 0.5 - az,
            u = (px * (cz - az) - (cx - ax) * pz) / det,
            v = ((bx - ax) * pz - px * (bz - az)) / det;
          if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
          const y = P[3 * a + 1] * (1 - u - v) + P[3 * b + 1] * u + P[3 * e + 1] * v,
            k = j * nx + i;
          if (y > top[k]) {
            top[k] = y;
            id[k] = s;
            wear[k] = E ? E[4 * a] : 0.5;
          }
        }
    }
  }
  const id2 = id.slice();
  for (let pass = 0; pass < 2; pass++) {
    const src = id2.slice();
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (src[k] >= 0) continue;
        const q =
          src[k - 1] >= 0
            ? k - 1
            : src[k + 1] >= 0
              ? k + 1
              : src[k - nx] >= 0
                ? k - nx
                : src[k + nx] >= 0
                  ? k + nx
                  : -1;
        if (q >= 0) {
          id2[k] = src[q];
          wear[k] = wear[q];
        }
      }
  }
  const S = new Float64Array(base * 5);
  for (let k = 0; k < N; k++) {
    const s = id2[k];
    if (s < 0) continue;
    const x = k % nx,
      z = (k / nx) | 0,
      o = s * 5;
    S[o] += x;
    S[o + 1] += z;
    S[o + 2] += x * x;
    S[o + 3] += z * z;
    S[o + 4]++;
  }
  const joint = new Uint8Array(N),
    out = new Uint8Array(N);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        s = id2[k];
      if (s < 0) {
        out[k] = 1;
        joint[k] = 1;
        continue;
      }
      if ((i < nx - 1 && id2[k + 1] !== s) || (j < nz - 1 && id2[k + nx] !== s)) joint[k] = 1;
    }
  const dj = dist(joint, nx, nz),
    dm = dist(out, nx, nz);
  const data = new Uint8Array(N * 4),
    q8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let k = 0; k < N; k++) {
    const s = id2[k],
      o = k * 4;
    if (s < 0) {
      data[o] = 128;
      data[o + 3] = 128;
      continue;
    }
    const n = S[s * 5 + 4],
      mx = S[s * 5] / n,
      mz = S[s * 5 + 1] / n,
      rad = Math.max(2, Math.sqrt(Math.max(1, S[s * 5 + 2] / n - mx * mx + S[s * 5 + 3] / n - mz * mz)) * 1.7);
    const x = ((k % nx) - mx) / rad,
      z = (((k / nx) | 0) - mz) / rad;
    const ang = hash(s, 1) * 6.283,
      tilt = 0.5 + 0.8 * hash(s, 2),
      dish = hash(s, 3);
    const ox = (hash(s, 4) - 0.5) * 0.8,
      oz = (hash(s, 5) - 0.5) * 0.8;
    const big = n * c * c > 0.08;
    let v = (hash(s, 6) - 0.5) * (big ? 0.5 : 0.35);
    if (big)
      v +=
        (x * Math.cos(ang) + z * Math.sin(ang)) * 0.45 * tilt + (0.35 - ((x - ox) ** 2 + (z - oz) ** 2)) * 0.5 * dish;
    data[o] = q8(0.5 + v * 0.6);
    data[o + 1] = q8((dj[k] * c) / 0.25);
    data[o + 2] = q8((dm[k] * c) / 0.6);
    data[o + 3] = q8(hash(s, 7));
  }
  return { data, nx, nz, slabs: base };
}
