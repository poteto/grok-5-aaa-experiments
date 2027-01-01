import { len3, NA } from './core.js';

export class Surf {
  constructor(cap = 4096) {
    this.n = 0;
    this.cap = 0;
    this.grow(cap);
    this.I = new Uint32Array(0);
  }
  grow(cap) {
    const g = (T, o, k) => {
      const a = new T(cap * k);
      if (o) a.set(o.subarray(0, this.n * k));
      return a;
    };
    this.P = g(Float32Array, this.P, 3);
    this.N = g(Float32Array, this.N, 3);
    this.A = g(Float32Array, this.A, NA);
    this.T = g(Int32Array, this.T, 1);
    this.E = g(Float32Array, this.E, 1);
    this.B = g(Float32Array, this.B, 2);
    this.Pa = g(Int32Array, this.Pa, 2);
    this.cap = cap;
  }
  add() {
    if (this.n === this.cap) this.grow(this.cap * 2);
    return this.n++;
  }
  snap() {
    return { n: this.n, I: this.I };
  }
}

const sc = { cap: 0, head: new Int32Array(0), ratio: null, hi: null, next: null, v: null, slot: null, cand: null };
function scratch(ne, nv) {
  if (sc.cap < ne) {
    const c = Math.ceil(ne * 1.5) + 256;
    sc.cap = c;
    sc.ratio = new Float32Array(c);
    sc.cand = new Int32Array(c);
    sc.slot = new Int32Array(c);
    sc.hi = new Int32Array(c);
    sc.next = new Int32Array(c);
    sc.v = new Int32Array(c);
  }
  if (sc.head.length < nv) sc.head = new Int32Array(Math.ceil(nv * 1.5) + 256).fill(-1);
  return sc;
}

export function refinePass(S, scale, maxT, smooth = 0.6) {
  const I = S.I,
    ne = I.length,
    nt = ne / 3,
    nv = S.n;
  const { head, ratio, cand, slot, hi, next, v: V } = scratch(ne, nv);
  const P0 = S.P,
    E0 = S.E;
  let thr = 1.25,
    added = 0;
  for (let t = 0; t < ne; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + (k === 2 ? 0 : k + 1)],
        A3 = a * 3,
        B3 = b * 3;
      const dx = P0[A3] - P0[B3],
        dy = P0[A3 + 1] - P0[B3 + 1],
        dz = P0[A3 + 2] - P0[B3 + 2],
        ea = E0[a],
        eb = E0[b];
      const r = Math.fround(Math.sqrt(dx * dx + dy * dy + dz * dz) / (Math.min(ea, eb) * scale));
      if (r > 1.25) {
        ratio[added] = r;
        cand[added++] = t + k;
      }
    }
  }
  if (!(nt + added <= maxT)) {
    if (maxT - nt < nt * 0.08) return false;
    const all = added;
    for (let tr = 1; ; tr++) {
      thr *= 1.1;
      added = 0;
      for (let e = 0; e < all; e++) if (ratio[e] > thr) added++;
      if (nt + added <= maxT) break;
      if (tr > 24) return false;
    }
    let m = 0;
    for (let e = 0; e < all; e++) if (ratio[e] > thr) cand[m++] = cand[e];
  }
  if (!added) return false;
  let E = 0;
  for (let q = 0; q < added; q++) {
    const h = cand[q],
      k = h % 3,
      a = I[h],
      b = I[k === 2 ? h - 2 : h + 1],
      lo = a < b ? a : b,
      up = a < b ? b : a;
    let e = head[lo];
    while (e >= 0 && hi[e] !== up) e = next[e];
    if (e < 0) {
      e = E++;
      hi[e] = up;
      next[e] = head[lo];
      head[lo] = e;
      V[e] = -1;
    }
    slot[q] = e;
  }
  for (let q = 0; q < added; q++) {
    const h = cand[q],
      k = h % 3,
      a = I[h],
      b = I[k === 2 ? h - 2 : h + 1];
    head[a < b ? a : b] = -1;
  }
  if (nv + E > S.cap) {
    let c = S.cap;
    while (c < nv + E) c *= 2;
    S.grow(c);
  }
  const { P, N, A, Pa, T, E: SE, B } = S,
    w = 0.5 * smooth;
  const out = new Uint32Array((nt + added) * 3);
  let n = 0,
    q = 0,
    t = 0;
  while (q < added) {
    const h = cand[q],
      tt = h - (h % 3);
    if (tt > t) {
      out.set(I.subarray(t, tt), n);
      n += tt - t;
    }
    t = tt + 3;
    let h0 = -1,
      h1 = -1,
      h2 = -1,
      a = I[tt],
      b = I[tt + 1],
      c = I[tt + 2];
    if (cand[q] === tt) h0 = slot[q++];
    if (q < added && cand[q] === tt + 1) h1 = slot[q++];
    if (q < added && cand[q] === tt + 2) h2 = slot[q++];
    const m0 = h0 >= 0,
      m1 = h1 >= 0,
      m2 = h2 >= 0,
      s = m0 + m1 + m2;
    if (s === 3) {
      let ab = V[h0],
        bc = V[h1],
        ca = V[h2];
      if (ab < 0) ab = V[h0] = mid(S, P, N, A, Pa, T, SE, B, a, b, smooth, w);
      if (bc < 0) bc = V[h1] = mid(S, P, N, A, Pa, T, SE, B, b, c, smooth, w);
      if (ca < 0) ca = V[h2] = mid(S, P, N, A, Pa, T, SE, B, c, a, smooth, w);
      out[n] = a;
      out[n + 1] = ab;
      out[n + 2] = ca;
      out[n + 3] = ab;
      out[n + 4] = b;
      out[n + 5] = bc;
      out[n + 6] = ca;
      out[n + 7] = bc;
      out[n + 8] = c;
      out[n + 9] = ab;
      out[n + 10] = bc;
      out[n + 11] = ca;
      n += 12;
      continue;
    }
    let turn = s === 1 ? (m1 ? 1 : m2 ? 2 : 0) : !m2 ? 2 : !m1 ? 1 : 0;
    while (turn--) {
      let z = a;
      a = b;
      b = c;
      c = z;
      z = h0;
      h0 = h1;
      h1 = h2;
      h2 = z;
    }
    if (s === 1) {
      let ab = V[h0];
      if (ab < 0) ab = V[h0] = mid(S, P, N, A, Pa, T, SE, B, a, b, smooth, w);
      out[n] = a;
      out[n + 1] = ab;
      out[n + 2] = c;
      out[n + 3] = ab;
      out[n + 4] = b;
      out[n + 5] = c;
      n += 6;
      continue;
    }
    let bc = V[h1],
      ca = V[h2];
    if (bc < 0) bc = V[h1] = mid(S, P, N, A, Pa, T, SE, B, b, c, smooth, w);
    if (ca < 0) ca = V[h2] = mid(S, P, N, A, Pa, T, SE, B, c, a, smooth, w);
    out[n] = a;
    out[n + 1] = b;
    out[n + 2] = bc;
    out[n + 3] = a;
    out[n + 4] = bc;
    out[n + 5] = ca;
    out[n + 6] = ca;
    out[n + 7] = bc;
    out[n + 8] = c;
    n += 9;
  }
  if (t < ne) out.set(I.subarray(t, ne), n);
  S.I = out;
  return true;
}

function mid(S, P, N, A, Pa, T, E, B, a, b, smooth, w) {
  const g = S.n++,
    A3 = a * 3,
    B3 = b * 3,
    G3 = g * 3;
  const ax = P[A3],
    ay = P[A3 + 1],
    az = P[A3 + 2],
    bx = P[B3],
    by = P[B3 + 1],
    bz = P[B3 + 2];
  const nax = N[A3],
    nay = N[A3 + 1],
    naz = N[A3 + 2],
    nbx = N[B3],
    nby = N[B3 + 1],
    nbz = N[B3 + 2];
  let mx = (ax + bx) / 2,
    my = (ay + by) / 2,
    mz = (az + bz) / 2;
  const dt = nax * nbx + nay * nby + naz * nbz;
  if (smooth && dt > 0.5) {
    const da = (mx - ax) * nax + (my - ay) * nay + (mz - az) * naz;
    const db = (mx - bx) * nbx + (my - by) * nby + (mz - bz) * nbz;
    mx -= (da * nax + db * nbx) * w;
    my -= (da * nay + db * nby) * w;
    mz -= (da * naz + db * nbz) * w;
  }
  P[G3] = mx;
  P[G3 + 1] = my;
  P[G3 + 2] = mz;
  const nx = nax + nbx,
    ny = nay + nby,
    nz = naz + nbz,
    l = 1 / (len3(nx, ny, nz) || 1);
  N[G3] = nx * l;
  N[G3 + 1] = ny * l;
  N[G3 + 2] = nz * l;
  for (let c = 0, ga = g * NA, aa = a * NA, ba = b * NA; c < NA; c++) A[ga + c] = 0.5 * (A[aa + c] + A[ba + c]);
  Pa[g * 2] = a;
  Pa[g * 2 + 1] = b;
  T[g] = T[g & 1 ? a : b];
  E[g] = 0.5 * (E[a] + E[b]);
  B[g * 2] = 0.5 * (B[a * 2] + B[b * 2]);
  B[g * 2 + 1] = 0.5 * (B[a * 2 + 1] + B[b * 2 + 1]);
  return g;
}

export function edgeLen(S, I, n) {
  const L = new Float32Array(n),
    C = new Uint16Array(n),
    P = S.P;
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)],
        l = len3(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      L[a] += l;
      C[a]++;
    }
  for (let i = 0; i < n; i++) L[i] = C[i] ? L[i] / C[i] : 0.01;
  return L;
}

export function fold(S, n0, m, C, k) {
  const n = S.n,
    acc = new Float32Array(n * k),
    w = new Float32Array(n).fill(1);
  acc.set(C.subarray(0, n * k));
  for (let g = n - 1; g >= Math.max(m, n0); g--) {
    const a = S.Pa[g * 2],
      b = S.Pa[g * 2 + 1],
      h = w[g] * 0.5;
    for (let c = 0; c < k; c++) {
      const v = acc[g * k + c] * 0.5;
      acc[a * k + c] += v;
      acc[b * k + c] += v;
    }
    w[a] += h;
    w[b] += h;
  }
  const out = acc.slice(0, m * k);
  for (let i = 0; i < m; i++) for (let c = 0; c < k; c++) out[i * k + c] /= w[i];
  return out;
}
