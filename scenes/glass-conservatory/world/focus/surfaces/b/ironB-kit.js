import { Iron, PAINT, finish } from '../../../gen/arch-iron-geo.js';

const ATTR = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

export const fresh = (n = 2048, base = PAINT.base) => {
  const m = new Iron(n, base);
  m.paint(base, 0, 0.3);
  return m;
};
const cache = new Map();
export function pat(key, fn) {
  let P = cache.get(key);
  if (!P) {
    P = fresh();
    fn(P);
    cache.set(key, P);
  }
  return P;
}
export const clearPats = () => cache.clear();

export class Cutter {
  constructor(g, keep = () => true) {
    this.g = g;
    this.n = g.position.length / 3;
    this.drop = new Uint8Array(this.n);
    this.at = 0;
    this.found = 0;
    this.missed = 0;
    this.gaps = [];
    const P = g.position;
    let cap = 1024;
    while (cap < this.n) cap *= 2;
    this.mask = cap - 1;
    this.head = new Int32Array(cap).fill(-1);
    this.next = new Int32Array(this.n);
    for (let i = this.n - 1; i >= 0; i--) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2];
      if (!keep(x, y, z)) continue;
      const k = this.key(x, y, z);
      this.next[i] = this.head[k];
      this.head[k] = i;
    }
  }
  key(x, y, z) {
    return (
      (Math.imul(Math.floor(x * 10), 73856093) ^
        Math.imul(Math.floor(y * 10), 19349663) ^
        Math.imul(Math.floor(z * 10), 83492791)) &
      this.mask
    );
  }
  same(i, d, j) {
    const P = this.g.position;
    return (
      Math.abs(P[i * 3] - d[j * 20]) < 2e-3 &&
      Math.abs(P[i * 3 + 1] - d[j * 20 + 1]) < 2e-3 &&
      Math.abs(P[i * 3 + 2] - d[j * 20 + 2]) < 2e-3
    );
  }
  find(m, v0 = 0, v1 = m.n) {
    const d = m.d,
      len = v1 - v0;
    if (len <= 0) return -1;
    const ok = (i) =>
      i >= 0 &&
      i + len <= this.n &&
      !this.drop[i] &&
      this.same(i, d, v0) &&
      this.same(i + len - 1, d, v1 - 1) &&
      this.same(i + (len >> 1), d, v0 + (len >> 1)) &&
      this.same(i + (len >> 2), d, v0 + (len >> 2));
    if (ok(this.at)) return this.at;
    const x = d[v0 * 20],
      y = d[v0 * 20 + 1],
      z = d[v0 * 20 + 2],
      seen = [];
    for (let q = 0; q < 8; q++) {
      const k = this.key(x + (q & 1 ? 2e-3 : -2e-3), y + (q & 2 ? 2e-3 : -2e-3), z + (q & 4 ? 2e-3 : -2e-3));
      if (seen.includes(k)) continue;
      seen.push(k);
      for (let i = this.head[k]; i >= 0; i = this.next[i]) if (ok(i)) return i;
    }
    return -1;
  }
  cut(m, v0 = 0, v1 = m.n) {
    const i = this.find(m, v0, v1);
    if (i < 0) {
      this.missed++;
      return -1;
    }
    this.drop.fill(1, i, i + v1 - v0);
    this.at = i + v1 - v0;
    this.found++;
    return i;
  }
  gap(m, lo, hi) {
    const i = this.cut(m);
    if (i < 0) return -1;
    const K = m.n >> 1,
      P = this.g.position,
      y0 = P[i * 3 + 1],
      y1 = P[(i + K) * 3 + 1];
    if (y1 > y0) this.gaps.push({ i, K, y0, y1, lo, hi });
    return i;
  }
  result() {
    const g = this.g,
      I = g.index,
      J = new Uint32Array(I.length);
    let n = 0;
    const out = { ...g },
      add = [];
    if (this.gaps.length) {
      const by = new Map();
      for (const q of this.gaps) {
        q.tris = [];
        for (let v = 0; v < 2 * q.K; v++) by.set(q.i + v, q);
      }
      for (let t = 0; t < I.length; t += 3) {
        const q = by.get(I[t]);
        if (q) q.tris.push(I[t] - q.i, I[t + 1] - q.i, I[t + 2] - q.i);
      }
      for (const q of this.gaps) {
        const f = (y) => (y - q.y0) / (q.y1 - q.y0);
        if (q.lo > q.y0 + 0.05) add.push([q, 0, f(q.lo)]);
        if (q.hi < q.y1 - 0.02) add.push([q, f(q.hi), 1]);
      }
    }
    for (let t = 0; t < I.length; t += 3) {
      if (this.drop[I[t]]) continue;
      J[n++] = I[t];
      J[n++] = I[t + 1];
      J[n++] = I[t + 2];
    }
    let nv = 0,
      ni = 0;
    for (const [q] of add) {
      nv += 2 * q.K;
      ni += q.tris.length;
    }
    this.removed = (I.length - n - ni) / 3;
    const X = new Uint32Array(n + ni);
    X.set(J.subarray(0, n));
    out.index = X;
    if (!nv) return out;
    for (const [k, s] of ATTR) {
      const A = g[k];
      if (!A) continue;
      const B = new Float32Array((this.n + nv) * s);
      B.set(A.subarray(0, this.n * s));
      let o = this.n * s;
      for (const [q, f0, f1] of add)
        for (const f of [f0, f1])
          for (let v = 0; v < q.K; v++)
            for (let c = 0; c < s; c++) {
              const a = A[(q.i + v) * s + c],
                b = A[(q.i + q.K + v) * s + c];
              B[o++] = a + (b - a) * f;
            }
      out[k] = B;
    }
    let base = this.n;
    for (const [q] of add) {
      for (const v of q.tris) X[n++] = base + v;
      base += 2 * q.K;
    }
    return out;
  }
}

export class Survey {
  constructor(g) {
    const P = g.position,
      I = g.index,
      C = g.color,
      E = g.extra;
    this.cells = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        A = a * 3,
        B = b * 3,
        D = c * 3;
      const y = (P[A + 1] + P[B + 1] + P[D + 1]) / 3;
      if (y < 1.5) continue;
      const r = C[a * 4],
        gg = C[a * 4 + 1],
        bb = C[a * 4 + 2];
      if (bb < r * 0.75 || gg < 0.2) continue;
      const ux = P[B] - P[A],
        uy = P[B + 1] - P[A + 1],
        uz = P[B + 2] - P[A + 2],
        vx = P[D] - P[A],
        vy = P[D + 1] - P[A + 1],
        vz = P[D + 2] - P[A + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        ar = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const n = Math.min(
        8,
        1 + (Math.max(Math.abs(uy), Math.abs(vy), Math.abs(ux), Math.abs(vx), Math.abs(uz), Math.abs(vz)) | 0),
      );
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n,
          h = f / 2,
          w = 1 - f,
          L = (X, s, k) => X[a * s + k] * w + (X[b * s + k] + X[c * s + k]) * h;
        const k = this.key(Math.floor(L(P, 3, 0) * 2), Math.floor(L(P, 3, 1) * 2), Math.floor(L(P, 3, 2) * 2));
        let q = this.cells.get(k);
        if (!q) this.cells.set(k, (q = new Float64Array(7)));
        const e = ar / n;
        q[0] += e;
        for (let j = 0; j < 4; j++) q[1 + j] += L(C, 4, j) * e;
        q[5] += L(E, 4, 0) * e;
        q[6] += L(E, 4, 1) * e;
      }
    }
  }
  key(i, j, k) {
    return ((i + 64) * 128 + j + 64) * 128 + k + 64;
  }
  around(b, pad) {
    const s = new Float64Array(7);
    for (let p = pad; s[0] < 1 && p < pad + 4; p += 1) {
      s.fill(0);
      const q0 = b.map((v) => v * 2),
        e = p * 2;
      for (let i = Math.floor(q0[0] - e); i <= Math.floor(q0[3] + e); i++)
        for (let j = Math.floor(q0[1] - e); j <= Math.floor(q0[4] + e); j++)
          for (let k = Math.floor(q0[2] - e); k <= Math.floor(q0[5] + e); k++) {
            const q = this.cells.get(this.key(i, j, k));
            if (q) for (let c = 0; c < 7; c++) s[c] += q[c];
          }
    }
    return s[0] > 0
      ? { col: [s[1] / s[0], s[2] / s[0], s[3] / s[0]], ao: s[4] / s[0], wear: s[5] / s[0], moss: s[6] / s[0] }
      : null;
  }
}

export const barWear = (g, i, len, y) => {
  const P = g.position,
    j = i + (len >> 1),
    f = Math.min(1, Math.max(0, (y - P[i * 3 + 1]) / (P[j * 3 + 1] - P[i * 3 + 1])));
  return g.extra[i * 4] + (g.extra[j * 4] - g.extra[i * 4]) * f;
};
export function ownWear(g, i, len) {
  let w = 0,
    n = 0;
  for (let k = i; k < i + len; k += Math.max(1, len >> 6)) {
    w += g.extra[k * 4];
    n++;
  }
  return w / n;
}

export class Out {
  constructor(salt = 733) {
    this.m = fresh(1 << 15);
    this.m.salt = salt;
    this.groups = [];
    this.cur = null;
  }
  begin(tag, site = {}) {
    this.end();
    this.cur = { v0: this.m.n, t0: this.m.tris, tag, site };
    this.m.paint(PAINT.base, 0.06, 0.3);
    return this.m;
  }
  end() {
    const G = this.cur;
    if (G) {
      G.v1 = this.m.n;
      G.tris = this.m.tris - G.t0;
      if (G.v1 > G.v0) this.groups.push(G);
      this.cur = null;
    }
  }
  build(survey, gain = 1) {
    this.end();
    const m = this.m,
      d = m.d;
    if (!m.ni) return null;
    const acc = new Uint8Array(m.n);
    for (let i = 0; i < m.n; i++) if (d[i * 20 + 10] < d[i * 20 + 8] * 0.75) acc[i] = 1;
    finish(m, 0, m.n, []);
    const cnt = new Map(),
      cell = (o) =>
        (Math.floor(d[o] * 12) + 512) * 1e6 + (Math.floor(d[o + 1] * 12) + 512) * 1e3 + Math.floor(d[o + 2] * 12) + 512;
    for (const G of this.groups) {
      const S = G.site,
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let i = G.v0; i < G.v1; i++)
        for (let c = 0; c < 3; c++) {
          const v = d[i * 20 + c];
          if (v < b[c]) b[c] = v;
          if (v > b[c + 3]) b[c + 3] = v;
        }
      if (S.look === undefined) S.look = survey.around(S.box || b, S.pad ?? 0.5);
      const L = S.look;
      if (!L) continue;
      cnt.clear();
      let mean = 0;
      for (let i = G.v0; i < G.v1; i++) {
        const k = cell(i * 20);
        cnt.set(k, (cnt.get(k) || 0) + 1);
      }
      for (const v of cnt.values()) mean += v * v;
      mean /= G.v1 - G.v0;
      const s = [0, 0, 0];
      let w = 0,
        n = 0,
        ao = 0,
        ms = 0;
      const H = Math.max(0.3, b[4] - b[1]);
      for (let i = G.v0; i < G.v1; i++) {
        const o = i * 20,
          j = Math.min(1, Math.max(0, cnt.get(cell(o)) / mean - 0.8)),
          low = 1 - (d[o + 1] - b[1]) / H,
          up = Math.max(0, d[o + 4]);
        const cause = 0.55 + 0.7 * j + 0.5 * low * low + 0.2 * up;
        d[o + 16] *= cause;
        w += d[o + 16];
        d[o + 17] = 0.3 + j + up * 0.6 + low * 0.4;
        ms += d[o + 17];
        d[o + 15] = j;
        ao += j;
        if (acc[i]) continue;
        const g = 1 - 0.07 * j - 0.04 * low;
        for (let c = 0; c < 3; c++) {
          d[o + 8 + c] *= g;
          s[c] += d[o + 8 + c];
        }
        n++;
      }
      const N = G.v1 - G.v0,
        target = Math.max(L.wear, Math.min(S.own || 0, L.wear * 1.6)) * gain,
        kw = Math.min(3, Math.max(0.4, target / Math.max(1e-3, w / N)));
      const ka = Math.min(0.5, (1 - L.ao) / Math.max(0.02, ao / N)),
        km = L.moss / (ms / N);
      for (let i = G.v0; i < G.v1; i++) {
        const o = i * 20;
        if (!acc[i]) for (let c = 0; c < 3; c++) d[o + 8 + c] = Math.min(1, (d[o + 8 + c] * L.col[c] * n) / s[c]);
        d[o + 16] = Math.min(1, d[o + 16] * kw);
        d[o + 17] = Math.min(1, d[o + 17] * km);
        d[o + 11] = Math.min(d[o + 11], 1 - ka * d[o + 15]);
      }
    }
    return m.build();
  }
}
