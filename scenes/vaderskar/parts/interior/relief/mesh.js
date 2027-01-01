export const VS = 18;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;

export function rnd(i, s = 0) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul((s | 0) + 0x165667b1, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const n1 = (x, s) => {
  const i = Math.floor(x),
    f = x - i;
  return mix(rnd(i, s), rnd(i + 1, s), f * f * (3 - 2 * f));
};
export const l1 = (x, s) => {
  const i = Math.floor(x);
  return mix(rnd(i, s), rnd(i + 1, s), x - i);
};

export function members(V, I) {
  const nv = V.length / VS,
    par = new Int32Array(nv),
    W = new Int32Array(nv),
    seen = new Map();
  for (let i = 0; i < nv; i++) {
    par[i] = i;
    const o = i * VS;
    const k =
      (Math.round(V[o] * 4000) + 40000) * 1.6e9 +
      (Math.round(V[o + 1] * 4000) + 2000) * 80000 +
      Math.round(V[o + 2] * 4000) +
      40000;
    const j = seen.get(k);
    if (j === undefined) {
      seen.set(k, i);
      W[i] = i;
    } else W[i] = j;
  }
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let i = 0; i < I.length; i += 3) {
    const a = find(W[I[i]]);
    par[find(W[I[i + 1]])] = a;
    par[find(W[I[i + 2]])] = a;
  }
  const map = new Map(),
    list = [];
  for (let i = 0; i < I.length; i += 3) {
    const r = find(W[I[i]]);
    let m = map.get(r);
    if (!m) {
      map.set(r, (m = { tris: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
      list.push(m);
    }
    m.tris.push(i);
    for (let k = 0; k < 3; k++) {
      const o = I[i + k] * VS;
      for (let c = 0; c < 3; c++) {
        const v = V[o + c];
        if (v < m.lo[c]) m.lo[c] = v;
        if (v > m.hi[c]) m.hi[c] = v;
      }
    }
  }
  return { list, W };
}

export class Piece {
  constructor(cap = 4096) {
    this.n = 0;
    this.nw = 0;
    this.grow(cap);
    this.T = [];
  }
  grow(cap) {
    const re = (A, old, k) => {
      const a = new A(cap * k);
      if (old) a.set(old);
      return a;
    };
    this.V = re(Float32Array, this.V, VS);
    this.D = re(Float32Array, this.D, 3);
    this.W = re(Int32Array, this.W, 1);
    this.src = re(Uint32Array, this.src, 1);
    this.cap = cap;
  }
  add() {
    if (this.n === this.cap) this.grow(this.cap * 2);
    return this.n++;
  }
}

export function cut(V, I, W, tris, base) {
  const P = new Piece(Math.max(256, tris.length)),
    map = new Map(),
    wm = new Map();
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      let i = map.get(v);
      if (i === undefined) {
        i = P.add();
        map.set(v, i);
        P.V.set(V.subarray(v * VS, v * VS + VS), i * VS);
        P.src[i] = base + v;
        let w = wm.get(W[v]);
        if (w === undefined) wm.set(W[v], (w = P.nw++));
        P.W[i] = w;
      }
      P.T.push(i);
    }
  return P;
}

export function refine(P, measure, limit = 200000) {
  const K = 2097152;
  for (let pass = 0; pass < 12 && P.T.length < limit * 3; pass++) {
    const T = P.T,
      N = [],
      mid = new Map(),
      mw = new Map();
    let any = false;
    const half = (a, b) => {
      const V = P.V,
        W = P.W,
        wa = W[a],
        wb = W[b];
      if (wa === wb || measure(V, a * VS, b * VS) <= 1) return -1;
      const key = a < b ? a * K + b : b * K + a;
      let m = mid.get(key);
      if (m !== undefined) return m;
      m = P.add();
      mid.set(key, m);
      any = true;
      const wk = wa < wb ? wa * K + wb : wb * K + wa;
      let w = mw.get(wk);
      if (w === undefined) mw.set(wk, (w = P.nw++));
      P.W[m] = w;
      P.src[m] = P.src[a];
      const X = P.V,
        oa = a * VS,
        ob = b * VS,
        om = m * VS;
      for (let k = 0; k < VS; k++) X[om + k] = (X[oa + k] + X[ob + k]) * 0.5;
      X[om + 15] = X[oa + 15];
      if (X[oa + 16] < 0) {
        X[om + 16] = X[oa + 16];
        X[om + 17] = X[oa + 17];
      }
      return m;
    };
    for (let t = 0; t < T.length; t += 3) {
      let a = T[t],
        b = T[t + 1],
        c = T[t + 2];
      let m0 = half(a, b),
        m1 = half(b, c),
        m2 = half(c, a);
      const cnt = (m0 >= 0) + (m1 >= 0) + (m2 >= 0);
      if (cnt === 0) {
        N.push(a, b, c);
        continue;
      }
      if (cnt === 3) {
        N.push(a, m0, m2, m0, b, m1, m2, m1, c, m0, m1, m2);
        continue;
      }
      for (let r = 0; r < 2 && (cnt === 1 ? m0 < 0 : m0 >= 0); r++) {
        [a, b, c] = [b, c, a];
        [m0, m1, m2] = [m1, m2, m0];
      }
      if (cnt === 1) {
        N.push(a, m0, c, m0, b, c);
        continue;
      }
      N.push(m2, m1, c);
      if (measure(P.V, a * VS, m1 * VS) < measure(P.V, b * VS, m2 * VS)) N.push(a, b, m1, a, m1, m2);
      else N.push(a, b, m2, b, m1, m2);
    }
    P.T = N;
    if (!any) break;
  }
  return P;
}

function uvGradients(P) {
  const J = new Float32Array(P.n * 6),
    best = new Float32Array(P.n),
    V = P.V,
    T = P.T,
    g = new Float32Array(6);
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * VS,
      b = T[t + 1] * VS,
      c = T[t + 2] * VS;
    const e1 = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]],
      e2 = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]];
    const d11 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2],
      d12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2],
      d22 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2];
    const det = d11 * d22 - d12 * d12;
    if (det < 1e-14) continue;
    for (let k = 0; k < 2; k++) {
      const u1 = V[b + 6 + k] - V[a + 6 + k],
        u2 = V[c + 6 + k] - V[a + 6 + k],
        s1 = (u1 * d22 - u2 * d12) / det,
        s2 = (u2 * d11 - u1 * d12) / det;
      for (let m = 0; m < 3; m++) g[k * 3 + m] = e1[m] * s1 + e2[m] * s2;
    }
    for (let k = 0; k < 3; k++) {
      const i = T[t + k];
      if (det > best[i]) {
        best[i] = det;
        J.set(g, i * 6);
      }
    }
  }
  return J;
}

export function shape(P, field, gain = 1, eps = 0.006, under = null) {
  const n = P.n,
    V = P.V,
    D = new Float32Array(P.nw * 16).fill(NaN),
    o = new Float64Array(10),
    soft = (k) => o[k] - o[4 + k] - o[7 + k] * 0.75,
    s0 = [0, 0, 0];
  const ev = (x, y, z) => {
    o.fill(0);
    field(x, y, z, o);
    return o;
  };
  const J = uvGradients(P);
  for (let i = 0; i < n; i++) {
    const w = P.W[i] * 16,
      q = i * VS,
      x = V[q],
      y = V[q + 1],
      z = V[q + 2];
    if (D[w] !== D[w]) {
      ev(x, y, z);
      for (let k = 0; k < 4; k++) D[w + k] = k < 3 ? clamp(o[k] || 0, -0.09, 0.09) : o[k];
      for (let k = 0; k < 3; k++) {
        D[w + 13 + k] = o[4 + k];
        s0[k] = soft(k);
      }
      for (let a = 0; a < 3; a++) {
        ev(x + (a === 0 ? eps : 0), y + (a === 1 ? eps : 0), z + (a === 2 ? eps : 0));
        for (let k = 0; k < 3; k++)
          D[w + 4 + a * 3 + k] = (soft(k) - s0[k]) / eps + (a === k ? 1 : ((o[4 + k] - D[w + 13 + k]) / eps) * 0.5);
      }
    }
    const a0 = D[w + 4],
      a1 = D[w + 5],
      a2 = D[w + 6],
      b0 = D[w + 7],
      b1 = D[w + 8],
      b2 = D[w + 9],
      c0 = D[w + 10],
      c1 = D[w + 11],
      c2 = D[w + 12];
    const nx = V[q + 3],
      ny = V[q + 4],
      nz = V[q + 5];
    let mx = (b1 * c2 - b2 * c1) * nx + (c1 * a2 - c2 * a1) * ny + (a1 * b2 - a2 * b1) * nz;
    let my = (b2 * c0 - b0 * c2) * nx + (c2 * a0 - c0 * a2) * ny + (a2 * b0 - a0 * b2) * nz;
    let mz = (b0 * c1 - b1 * c0) * nx + (c0 * a1 - c1 * a0) * ny + (a0 * b1 - a1 * b0) * nz;
    const l = Math.hypot(mx, my, mz) || 1;
    mx /= l;
    my /= l;
    mz /= l;
    const d = mx * nx + my * ny + mz * nz;
    let tx = 0,
      ty = 0,
      tz = 0;
    if (d > 0.3) {
      tx = (mx / d - nx) * gain;
      ty = (my / d - ny) * gain;
      tz = (mz / d - nz) * gain;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 0.4) {
        tx *= 0.4 / tl;
        ty *= 0.4 / tl;
        tz *= 0.4 / tl;
      }
    }
    V[q] = x + D[w];
    V[q + 1] = y + D[w + 1];
    V[q + 2] = z + D[w + 2];
    P.D[i * 3] = D[w];
    P.D[i * 3 + 1] = D[w + 1];
    P.D[i * 3 + 2] = D[w + 2];
    const g = i * 6,
      kx = D[w + 13],
      ky = D[w + 14],
      kz = D[w + 15];
    V[q + 6] += J[g] * kx + J[g + 1] * ky + J[g + 2] * kz;
    V[q + 7] += J[g + 3] * kx + J[g + 4] * ky + J[g + 5] * kz;
    encode(
      V,
      q,
      tx,
      ty,
      tz,
      Math.hypot(D[w], D[w + 1], D[w + 2]),
      D[w + 3] + (under ? under(x, y, z, nx, ny, nz) : 0),
      !!under,
    );
  }
  return P;
}

export function encode(V, q, dx, dy, dz, h, occ = 0, lift = false) {
  let nx = V[q + 3],
    ny = V[q + 4],
    nz = V[q + 5];
  const ln = Math.hypot(nx, ny, nz) || 1;
  nx /= ln;
  ny /= ln;
  nz /= ln;
  let tx = V[q + 12],
    ty = V[q + 13],
    tz = V[q + 14];
  const lt = Math.hypot(tx, ty, tz) || 1;
  tx /= lt;
  ty /= lt;
  tz /= lt;
  const s = V[q + 15] < 0 ? -1 : 1,
    d = tx * nx + ty * ny + tz * nz;
  let ax = tx - nx * d + 1e-6,
    ay = ty - ny * d,
    az = tz - nz * d;
  const la = Math.hypot(ax, ay, az) || 1;
  ax /= la;
  ay /= la;
  az /= la;
  const bx = (ny * az - nz * ay) * s,
    by = (nz * ax - nx * az) * s,
    bz = (nx * ay - ny * ax) * s;
  const u = clamp((dx * ax + dy * ay + dz * az) * 0.5, -1, 1) * 0.5 + 0.5,
    v = clamp((dx * bx + dy * by + dz * bz) * 0.5, -1, 1) * 0.5 + 0.5;
  const k = 1 + clamp(h, 0, 0.08) * 10;
  V[q + 3] = nx * (1 + v);
  V[q + 4] = ny * (1 + v);
  V[q + 5] = nz * (1 + v);
  V[q + 12] = tx * k;
  V[q + 13] = ty * k;
  V[q + 14] = tz * k;
  const L = lift ? 32 + Math.round(clamp((occ + 0.2) / 1.2) * 31) : Math.round(clamp(occ) * 31);
  V[q + 15] = (4 + u + 2 * L) * s;
}
