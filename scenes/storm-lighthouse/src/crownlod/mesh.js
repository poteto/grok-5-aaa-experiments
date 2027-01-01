export function weld(g) {
  const nv = g.nv,
    F = g.f;
  let hs = 1024;
  while (hs < nv * 2) hs <<= 1;
  const tab = new Int32Array(hs).fill(-1),
    mask = hs - 1,
    W = new Int32Array(nv),
    Q = new Int32Array(nv * 3),
    rep = new Int32Array(nv);
  let nw = 0;
  for (let v = 0; v < nv; v++) {
    const x = Math.round(F[v * 8] * 200),
      y = Math.round(F[v * 8 + 1] * 200),
      z = Math.round(F[v * 8 + 2] * 200);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const r = tab[h];
      if (r < 0) {
        tab[h] = nw;
        Q[nw * 3] = x;
        Q[nw * 3 + 1] = y;
        Q[nw * 3 + 2] = z;
        rep[nw] = v;
        W[v] = nw++;
        break;
      }
      if (Q[r * 3] === x && Q[r * 3 + 1] === y && Q[r * 3 + 2] === z) {
        W[v] = r;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return { W, nw, rep: rep.subarray(0, nw) };
}

export function prepare(g) {
  const { W, nw, rep } = weld(g),
    F = g.f,
    I = g.idx,
    S = g.s,
    B = g.b,
    nt = (g.ni / 3) | 0;
  const P = new Float32Array(nw * 3);
  for (let i = 0; i < nw; i++) {
    const v = rep[i];
    P[i * 3] = F[v * 8];
    P[i * 3 + 1] = F[v * 8 + 1];
    P[i * 3 + 2] = F[v * 8 + 2];
  }
  let agree = 0;
  const T = new Uint32Array(nt * 3);
  for (let i = 0; i < nt * 3; i++) T[i] = W[I[i]];
  const fn = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      c = T[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    fn[t * 3] = nx;
    fn[t * 3 + 1] = ny;
    fn[t * 3 + 2] = nz;
    const q = I[t * 3] * 32 + 12;
    agree += nx * S[q] + ny * S[q + 1] + nz * S[q + 2] > 0 ? 1 : -1;
  }
  const sign = agree >= 0 ? 1 : -1;
  const N = new Float32Array(nw * 3),
    cnt = new Int32Array(nw + 1);
  for (let t = 0; t < nt; t++) {
    let nx = fn[t * 3] * sign,
      ny = fn[t * 3 + 1] * sign,
      nz = fn[t * 3 + 2] * sign;
    const q = I[t * 3] * 32 + 12;
    if (nx * S[q] + ny * S[q + 1] + nz * S[q + 2] < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    fn[t * 3] = nx;
    fn[t * 3 + 1] = ny;
    fn[t * 3 + 2] = nz;
    for (let k = 0; k < 3; k++) {
      const w = T[t * 3 + k];
      N[w * 3] += nx;
      N[w * 3 + 1] += ny;
      N[w * 3 + 2] += nz;
      cnt[w + 1]++;
    }
  }
  for (let i = 0; i < nw; i++) cnt[i + 1] += cnt[i];
  const adj = new Uint32Array(nt * 3),
    fill = cnt.slice(0, nw);
  for (let i = 0; i < nt * 3; i++) adj[fill[T[i]]++] = i;
  const A = new Float32Array(nw * 6),
    an = new Float32Array(nw);
  for (let v = 0; v < g.nv; v++) {
    const w = W[v],
      o = w * 6,
      q = v * 32;
    an[w]++;
    A[o] += B[q + 25] / 255;
    A[o + 1] += B[q + 26] / 255;
    A[o + 2] += Math.min(1, B[q + 27] / 255 / 0.8);
    A[o + 3] += B[q + 30] / 255;
    A[o + 4] += Math.min(1, Math.max(0, F[v * 8 + 4] - 1000));
    A[o + 5] += Math.min(1, Math.max(0, F[v * 8 + 5]));
  }
  for (let w = 0; w < nw; w++) for (let k = 0; k < 6; k++) A[w * 6 + k] /= an[w];
  const M = { g, W, nw, nt, P, T, N, fn, off: cnt, adj, A, sign };
  normalize(N, nw);
  for (let w = 0; w < nw; w++) if (N[w * 3] === 0 && N[w * 3 + 1] === 0 && N[w * 3 + 2] === 0) N[w * 3 + 1] = 1;
  return M;
}

export function normalize(N, n) {
  for (let i = 0; i < n * 3; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l > 1e-12) {
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }
}

export function smooth(M, list, X, dim, iters, keep = 0.5) {
  const { off, adj, T } = M,
    tmp = new Float32Array(list.length * dim),
    acc = new Float64Array(dim);
  for (let it = 0; it < iters; it++) {
    for (let n = 0; n < list.length; n++) {
      const w = list[n];
      acc.fill(0);
      let c = 0;
      for (let e = off[w]; e < off[w + 1]; e++) {
        const i = adj[e],
          t = i - (i % 3),
          o = T[t + ((i + 1) % 3)];
        for (let k = 0; k < dim; k++) acc[k] += X[o * dim + k];
        c++;
      }
      for (let k = 0; k < dim; k++)
        tmp[n * dim + k] = c ? X[w * dim + k] * keep + (acc[k] / c) * (1 - keep) : X[w * dim + k];
    }
    for (let n = 0; n < list.length; n++) for (let k = 0; k < dim; k++) X[list[n] * dim + k] = tmp[n * dim + k];
  }
}

export function curvature(M, list) {
  const { P, N, nw } = M,
    Q = P.slice();
  smooth(M, list, Q, 3, 3, 0.3);
  const Q0 = Q.slice();
  smooth(M, list, Q, 3, 14, 0.2);
  const C = new Float32Array(nw);
  for (const w of list) {
    const o = w * 3,
      d = (Q0[o] - Q[o]) * N[o] + (Q0[o + 1] - Q[o + 1]) * N[o + 1] + (Q0[o + 2] - Q[o + 2]) * N[o + 2];
    C[w] = Math.tanh(d / 0.22);
  }
  smooth(M, list, C, 1, 3, 0.4);
  return C;
}

function select(ids, K, U, V, l, r, k) {
  while (l < r) {
    const piv = K[(l + r) >> 1];
    let i = l,
      j = r;
    while (i <= j) {
      while (K[i] < piv) i++;
      while (K[j] > piv) j--;
      if (i <= j) {
        if (i < j) {
          const s = ids[i],
            a = K[i],
            b = U[i],
            c = V[i];
          ids[i] = ids[j];
          ids[j] = s;
          K[i] = K[j];
          K[j] = a;
          U[i] = U[j];
          U[j] = b;
          V[i] = V[j];
          V[j] = c;
        }
        i++;
        j--;
      }
    }
    if (k <= j) r = j;
    else if (k >= i) l = i;
    else return;
  }
}
function split(ids, X, Y, Z, size, s, e, out) {
  const m = e - s;
  if (m <= size * 1.4) {
    out.push([s, e]);
    return;
  }
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = s; i < e; i++) {
    const x = X[i],
      y = Y[i],
      z = Z[i];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const ex = x1 - x0,
    ey = y1 - y0,
    ez = z1 - z0;
  const parts = Math.ceil(m / size),
    mid = s + Math.round((m * Math.max(1, parts >> 1)) / parts);
  if (ex >= ey && ex >= ez) select(ids, X, Y, Z, s, e - 1, mid);
  else if (ez >= ey) select(ids, Z, X, Y, s, e - 1, mid);
  else select(ids, Y, X, Z, s, e - 1, mid);
  split(ids, X, Y, Z, size, s, mid, out);
  split(ids, X, Y, Z, size, mid, e, out);
}
export function cluster(M, tris, size) {
  const { P, T } = M,
    n = tris.length,
    X = new Float32Array(n),
    Y = new Float32Array(n),
    Z = new Float32Array(n),
    ids = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const t = tris[i];
    ids[i] = t;
    const a = T[t * 3] * 3,
      b = T[t * 3 + 1] * 3,
      c = T[t * 3 + 2] * 3;
    X[i] = (P[a] + P[b] + P[c]) / 3;
    Y[i] = (P[a + 1] + P[b + 1] + P[c + 1]) / 3;
    Z[i] = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
  }
  const out = [];
  if (n) split(ids, X, Y, Z, size, 0, n, out);
  return { order: ids, ranges: out };
}

export function meshKey(g, iters) {
  let h = 2166136261;
  const mix = (x) => {
    h = Math.imul(h ^ (x | 0), 16777619);
  };
  mix(g.nv);
  mix(g.ni);
  mix(iters);
  mix(3);
  const U = new Uint32Array(g.b.buffer, g.b.byteOffset, g.nv * 8),
    sv = Math.max(1, (g.nv / 4096) | 0),
    si = Math.max(1, (g.ni / 4096) | 0);
  for (let v = 0; v < g.nv; v += sv) {
    mix(U[v * 8]);
    mix(U[v * 8 + 1]);
    mix(U[v * 8 + 2]);
    mix(U[v * 8 + 3]);
  }
  for (let i = 0; i < g.ni; i += si) mix(g.idx[i]);
  return h >>> 0;
}

export function fields(M, list, iters) {
  const { P, T, nw, off, adj } = M;
  const curv = curvature(M, list);
  smooth(M, list, M.N, 3, iters, 0.4);
  normalize(M.N, nw);
  const elen = new Float32Array(nw);
  for (const w of list) {
    let s = 0,
      c = 0;
    for (let e = off[w]; e < off[w + 1]; e++) {
      const i = adj[e],
        o = T[i - (i % 3) + ((i + 1) % 3)];
      if (o === w) continue;
      s += Math.hypot(P[w * 3] - P[o * 3], P[w * 3 + 1] - P[o * 3 + 1], P[w * 3 + 2] - P[o * 3 + 2]);
      c++;
    }
    elen[w] = c ? s / c : 0.3;
  }
  smooth(M, list, elen, 1, 6, 0.4);
  return { curv, elen };
}

function unlayFields(b, M) {
  const { nw, T } = M;
  if (b.byteLength !== 16 + nw * 4) return null;
  const H = new Uint32Array(b.buffer, b.byteOffset, 4);
  if (H[0] !== 0x36444c43 || H[2] !== nw) return null;
  const out = new Uint8Array(b.byteLength),
    O = new Uint32Array(out.buffer, 0, 4);
  O.set([0x35444c43, H[1], nw, 0]);
  let h = 2166136261;
  const A = new Int32Array(nw).fill(-1),
    B = new Int32Array(nw).fill(-1);
  for (let t = 0; t < T.length; t += 3) {
    const i = T[t],
      j = T[t + 1],
      k = T[t + 2];
    for (let c = 0; c < 3; c++) {
      const a = c === 0 ? i : c === 1 ? j : k;
      let p = c === 0 ? j : i,
        q = c === 2 ? j : k;
      if (p < q) {
        const s = p;
        p = q;
        q = s;
      }
      let x = A[a],
        y = B[a];
      if (p < a) {
        if (p > x) {
          y = x;
          x = p;
        } else if (p !== x && p > y) y = p;
      }
      if (q < a) {
        if (q > x) {
          y = x;
          x = q;
        } else if (q !== x && q > y) y = q;
      }
      A[a] = x;
      B[a] = y;
    }
  }
  const V = new Int32Array(nw + 1);
  for (let w = 0; w < nw; w++) {
    const a = A[w] + 1,
      c = B[w] + 1;
    A[w] = a;
    B[w] = c > 0 ? c : a;
  }
  for (let k = 0; k < 4; k++) {
    const o = 16 + k * nw,
      sh = k === 1 || k === 2 ? 24 : 0;
    V[0] = k === 0 ? 128 : k === 3 ? 100 : 0;
    for (let w = 0; w < nw; w++) {
      const pr = (V[A[w]] + V[B[w]]) >> 1,
        z = b[o + w],
        v = (pr + ((z >>> 1) ^ -(z & 1))) & 255;
      out[o + w] = v;
      h = Math.imul(h ^ v, 16777619);
      V[w + 1] = (v << sh) >> sh;
    }
  }
  return h >>> 0 === H[3] ? out : null;
}
export function readFields(raw, M, list, iters) {
  if (!raw || raw.byteLength < 16) return null;
  let b = raw.byteOffset % 4 ? raw.slice() : raw;
  if (b[3] === 0x36) {
    b = unlayFields(b, M);
    if (!b) return null;
  }
  const H = new Uint32Array(b.buffer, b.byteOffset, 4),
    nw = M.nw;
  if (H[0] !== 0x35444c43 || H[1] !== meshKey(M.g, iters) || H[2] !== nw || b.byteLength !== 16 + nw * 4) return null;
  const curv = new Float32Array(nw),
    elen = new Float32Array(nw),
    N = M.N;
  const CT = new Float32Array(256),
    ET = new Float32Array(256),
    NT = new Float32Array(65536 * 3),
    done = new Uint8Array(65536);
  for (let i = 0; i < 256; i++) {
    CT[i] = (i / 255) * 2 - 1;
    ET[i] = 2 ** (i / 20 - 6);
  }
  const o1 = 16 + nw,
    o2 = 16 + nw * 2,
    o3 = 16 + nw * 3;
  for (let n = 0; n < list.length; n++) {
    const w = list[n],
      p = b[o1 + w],
      q = b[o2 + w],
      key = (p << 8) | q,
      e = key * 3;
    curv[w] = CT[b[16 + w]];
    elen[w] = ET[b[o3 + w]];
    if (!done[key]) {
      done[key] = 1;
      let x = ((p << 24) >> 24) / 127,
        y = ((q << 24) >> 24) / 127;
      const z = 1 - Math.abs(x) - Math.abs(y),
        t = Math.max(-z, 0);
      x += x >= 0 ? -t : t;
      y += y >= 0 ? -t : t;
      const l = Math.hypot(x, y, z) || 1;
      NT[e] = x / l;
      NT[e + 1] = y / l;
      NT[e + 2] = z / l;
    }
    N[w * 3] = NT[e];
    N[w * 3 + 1] = NT[e + 1];
    N[w * 3 + 2] = NT[e + 2];
  }
  return { curv, elen };
}

export function stitch(L, lv) {
  const S = 1 << L,
    out = [];
  const area = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const tri = (p, q, r) => {
    const s = area(p, q, r);
    if (s > 0) out.push([p, q, r]);
    else if (s < 0) out.push([p, r, q]);
  };
  const edge = (e) => {
    const g = 1 << (L - lv[e]),
      v = [];
    for (let a = 0; a <= S; a += g) v.push({ a: a / S, p: e === 0 ? [a, 0] : e === 1 ? [S - a, a] : [0, a] });
    return v;
  };
  if (S === 2) {
    const ring = [...edge(0).slice(0, -1), ...edge(1).slice(0, -1), ...edge(2).reverse().slice(0, -1)].map((x) => x.p);
    for (let s = 0; s < ring.length; s++) {
      const R = ring.slice(s).concat(ring.slice(0, s)),
        T = [];
      let ok = true;
      for (let k = 1; k + 1 < R.length; k++) {
        if (area(R[0], R[k], R[k + 1]) <= 0) ok = false;
        T.push([R[0], R[k], R[k + 1]]);
      }
      if (ok) return T;
    }
    return null;
  }
  for (let j = 1; j < S; j++)
    for (let i = 1; i + j < S - 1; i++) {
      tri([i, j], [i + 1, j], [i, j + 1]);
      if (i + j < S - 2) tri([i + 1, j], [i + 1, j + 1], [i, j + 1]);
    }
  const inner = [[], [], []];
  for (let a = 1; a <= S - 2; a++) {
    const f = (a + 0.5) / S;
    inner[0].push({ a: f, p: [a, 1] });
    inner[1].push({ a: f, p: [S - 1 - a, a] });
    inner[2].push({ a: f, p: [1, a] });
  }
  for (let e = 0; e < 3; e++) {
    const O = edge(e),
      I = inner[e];
    let x = 0,
      y = 0;
    while (x < O.length - 1 || y < I.length - 1) {
      if (y === I.length - 1 || (x < O.length - 1 && O[x + 1].a <= I[y + 1].a)) {
        tri(O[x].p, O[x + 1].p, I[y].p);
        x++;
      } else {
        tri(O[x].p, I[y + 1].p, I[y].p);
        y++;
      }
    }
  }
  return out;
}
