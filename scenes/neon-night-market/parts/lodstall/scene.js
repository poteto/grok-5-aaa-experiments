export const GW = 14;
export const MATS = [
  'plain',
  'steel',
  'alu',
  'iron',
  'galv',
  'brass',
  'paint',
  'enamel',
  'wood',
  'bamboo',
  'wicker',
  'concrete',
  'plaster',
  'brick',
  'tile',
  'ground',
  'plastic',
  'film',
  'ceramic',
  'rubber',
  'cloth',
  'tarp',
  'sack',
  'rope',
  'paper',
  'card',
  'foam',
  'glass',
  'liquid',
  'food',
  'produce',
  'leaf',
  'grain',
  'emit',
  'label',
  'sign',
  'lantern',
  'mesh',
  'tape',
];
export const MAT = Object.fromEntries(MATS.map((m, i) => [m, i]));

export const AREA = { lo: [-3.0, -0.1, -5.6], hi: [-0.2, 2.5, -1.4] };

export function octDec(w, out = [0, 0, 0]) {
  let x = Math.max(-1, ((w << 16) >> 16) / 32767),
    y = Math.max(-1, (w >> 16) / 32767),
    z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  const l = Math.hypot(x, y, z) || 1;
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
  return out;
}
export function octEnc(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  x /= l;
  y /= l;
  z /= l;
  if (z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1);
    y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1);
  }
  return ((Math.round(x * 32767) & 0xffff) | ((Math.round(y * 32767) & 0xffff) << 16)) >>> 0;
}

export function makeScene(D, o = {}) {
  const { U, F, I, H } = D,
    area = o.area || AREA;
  const nt = (D.ni / 3) | 0;
  const taken = new Uint8Array(nt);
  const chunkOf = new Int32Array(nt).fill(-1);
  const chunks = H.chunks;
  const near = [],
    byMat = new Array(256).fill(null);
  const [x0, y0, z0] = area.lo,
    [x1, y1, z1] = area.hi;
  let buf = new Int32Array(1 << 16),
    nn = 0;
  const cnt = new Int32Array(256);
  chunks.forEach((c, ci) => {
    if (c.kind > 2 || c.kind === 1 || c.far) return;
    if ([0, 1, 2].some((a) => c.hi[a] < area.lo[a] || c.o[a] > area.hi[a])) return;
    const need = nn + ((c.ni / 3) | 0) + 1;
    if (need > buf.length) {
      const b2 = new Int32Array(Math.max(need, buf.length * 2));
      b2.set(buf);
      buf = b2;
    }
    for (let t = c.i0 / 3, e = (c.i0 + c.ni) / 3; t < e; t++) {
      const v = I[t * 3] * GW,
        x = F[v],
        y = F[v + 1],
        z = F[v + 2];
      if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue;
      chunkOf[t] = ci;
      buf[nn++] = t;
      cnt[U[v + 6] >>> 24]++;
    }
  });
  for (let m = 0; m < 256; m++)
    if (cnt[m]) {
      byMat[m] = new Int32Array(cnt[m]);
      cnt[m] = 0;
    }
  for (let i = 0; i < nn; i++) {
    const t = buf[i],
      m = U[I[t * 3] * GW + 6] >>> 24;
    near.push(t);
    byMat[m][cnt[m]++] = t;
  }
  const S = {
    D,
    U,
    F,
    I,
    H,
    MAT,
    MATS,
    area,
    chunks,
    taken,
    near,
    opts: o.opts || {},
    tris(mats, test) {
      const out = [];
      for (const m of [].concat(mats)) {
        const id = typeof m === 'string' ? MAT[m] : m;
        const L = byMat[id];
        if (L)
          for (let i = 0; i < L.length; i++) {
            const t = L[i];
            if (!taken[t] && (!test || test(t))) out.push(t);
          }
      }
      return out;
    },
    v: (t, k = 0) => I[t * 3 + k],
    pos: (v) => [F[v * GW], F[v * GW + 1], F[v * GW + 2]],
    nrm: (v) => octDec(U[v * GW + 3]),
    uv: (v) => [F[v * GW + 4], F[v * GW + 5]],
    mat: (v) => U[v * GW + 6] >>> 24,
    col: (v) => {
      const w = U[v * GW + 6],
        r = (w & 255) / 255,
        g = ((w >>> 8) & 255) / 255,
        b = ((w >>> 16) & 255) / 255;
      return [r * r, g * g, b * b];
    },
    mask: (v) => {
      const w = U[v * GW + 7];
      return [(w & 255) / 255, ((w >>> 8) & 255) / 255, ((w >>> 16) & 255) / 255, (w >>> 24) / 255];
    },
    ao: (v) => (U[v * GW + 8] & 255) / 255,
    sway: (v) => ((U[v * GW + 8] >>> 8) & 255) / 255,
    seed: (v) => ((U[v * GW + 8] >>> 16) & 255) / 255,
    aux: (v) => F[v * GW + 9],
    centre(t) {
      const a = I[t * 3] * GW,
        b = I[t * 3 + 1] * GW,
        c = I[t * 3 + 2] * GW;
      return [(F[a] + F[b] + F[c]) / 3, (F[a + 1] + F[b + 1] + F[c + 1]) / 3, (F[a + 2] + F[b + 2] + F[c + 2]) / 3];
    },
    faceN(t) {
      const a = I[t * 3] * GW,
        b = I[t * 3 + 1] * GW,
        c = I[t * 3 + 2] * GW;
      const ux = F[b] - F[a],
        uy = F[b + 1] - F[a + 1],
        uz = F[b + 2] - F[a + 2],
        vx = F[c] - F[a],
        vy = F[c + 1] - F[a + 1],
        vz = F[c + 2] - F[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx,
        l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l, l / 2];
    },
    chunk: (t) => chunks[chunkOf[t]],
    loose(t) {
      const c = chunks[chunkOf[t]];
      return c && c.obj !== undefined ? (H.loose || [])[c.obj] || null : null;
    },
    inBox: (p, lo, hi) =>
      p[0] >= lo[0] && p[0] <= hi[0] && p[1] >= lo[1] && p[1] <= hi[1] && p[2] >= lo[2] && p[2] <= hi[2],
    pieces(tris, tol = 0.0004) {
      const n = tris.length,
        par = new Int32Array(n);
      for (let i = 0; i < n; i++) par[i] = i;
      const find = (i) => {
        while (par[i] !== i) {
          par[i] = par[par[i]];
          i = par[i];
        }
        return i;
      };
      let cap = 1024;
      while (cap < n * 2) cap *= 2;
      const mask = cap - 1,
        K = new Float64Array(cap),
        HV = new Int32Array(cap).fill(-1);
      let vmin = 2e9,
        vmax = 0;
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 3; k++) {
          const v = I[tris[i] * 3 + k];
          if (v < vmin) vmin = v;
          if (v > vmax) vmax = v;
        }
      const vs = new Int32Array(Math.max(0, vmax - vmin + 1)).fill(-1);
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 3; k++) {
          const v = I[tris[i] * 3 + k];
          let j = vs[v - vmin];
          if (j < 0) {
            const o = v * GW,
              kx = Math.round(F[o] / tol) + 16384,
              ky = Math.round(F[o + 1] / tol) + 2048,
              kz = Math.round(F[o + 2] / tol) + 24576,
              kk = (kx * 16384 + ky) * 32768 + kz;
            let h = Math.imul(kx, 73856093) ^ Math.imul(ky, 19349663) ^ Math.imul(kz, 83492791);
            h = (h ^ (h >>> 13)) & mask;
            while (HV[h] >= 0 && K[h] !== kk && (kk === kk || K[h] === K[h])) h = (h + 1) & mask;
            j = HV[h];
            if (j < 0) {
              K[h] = kk;
              HV[h] = i;
            }
            vs[v - vmin] = j < 0 ? i : j;
          }
          if (j >= 0 && j !== i) {
            const a = find(i),
              b = find(j);
            if (a !== b) par[a] = b;
          }
        }
      const G = [],
        slot = new Int32Array(n).fill(-1);
      for (let i = 0; i < n; i++) {
        const r = find(i),
          t = tris[i] * 3;
        let g;
        if (slot[r] < 0) {
          slot[r] = G.length;
          G.push((g = { tris: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], area: 0 }));
        } else g = G[slot[r]];
        g.tris.push(tris[i]);
        const lo = g.lo,
          hi = g.hi;
        for (let k = 0; k < 3; k++) {
          const o = I[t + k] * GW;
          for (let a = 0; a < 3; a++) {
            const x = F[o + a];
            if (x < lo[a]) lo[a] = x;
            if (x > hi[a]) hi[a] = x;
          }
        }
        const a = I[t] * GW,
          b = I[t + 1] * GW,
          c = I[t + 2] * GW,
          ux = F[b] - F[a],
          uy = F[b + 1] - F[a + 1],
          uz = F[b + 2] - F[a + 2],
          vx = F[c] - F[a],
          vy = F[c + 1] - F[a + 1],
          vz = F[c + 2] - F[a + 2];
        g.area += (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) || 1) / 2;
      }
      return G.map((g) => {
        const v = I[g.tris[0] * 3];
        g.c = g.lo.map((x, a) => (x + g.hi[a]) / 2);
        g.size = g.lo.map((x, a) => g.hi[a] - x);
        g.mat = S.mat(v);
        g.seed = S.seed(v);
        g.aux = S.aux(v);
        g.col = S.col(v);
        g.loose = S.loose(g.tris[0]);
        g.sway = S.sway(v);
        return g;
      });
    },
    onTop(p, pad = 0.01) {
      for (const T of H.tops || []) {
        if (Math.abs(p[1] - T.c[1]) > 0.03) continue;
        const dx = p[0] - T.c[0],
          dz = p[2] - T.c[2],
          cs = Math.cos(T.yaw),
          sn = Math.sin(T.yaw);
        if (Math.abs(dx * cs - dz * sn) < T.hw + pad && Math.abs(dx * sn + dz * cs) < T.hd + pad) return T;
      }
      return null;
    },
  };
  return S;
}
