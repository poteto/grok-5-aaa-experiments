import { closest, BARY, surfaceTree, percentile, percentileIn } from './geom.js';

export const SIMPLIFY = {
  normalWeight: 0.3,
  attrWeight: 0.3,
  shadeError: 0.3,
  percentile: 0.9,
  errorScale: 1.0,
  edge: 0,
  coordWeight: 0.3,
  coordError: 0.3,
  border: 8,
  filter: 0.5,
  filterMin: 0.04,
};

export class Store {
  constructor(M, cap) {
    this.nv = M.nv;
    this.na = M.na;
    this.hasN = !!M.N;
    this.n = M.nv;
    this.cap = Math.max(M.nv + 1024, cap || (M.nv * 1.5) | 0);
    this.X = new Float32Array(this.cap * 3);
    this.X.set(M.X);
    this.N = this.hasN ? new Float32Array(this.cap * 3) : null;
    if (this.N) this.N.set(M.N);
    this.A = this.na ? new Float32Array(this.cap * this.na) : null;
    if (this.A) this.A.set(M.A.subarray ? M.A.subarray(0, M.nv * this.na) : M.A);
    this.from = new Int32Array(this.cap);
    for (let i = 0; i < M.nv; i++) this.from[i] = i;
    this.wid = new Int32Array(this.cap).fill(-1);
    this.scale = new Float32Array(this.cap).fill(1);
  }
  grow() {
    const c = Math.ceil(this.cap * 1.6) + 1024,
      g = (a, k, f) => {
        if (!a) return a;
        const b = new a.constructor(c * k);
        b.set(a);
        if (f !== undefined) b.fill(f, a.length);
        return b;
      };
    this.X = g(this.X, 3);
    this.N = g(this.N, 3);
    this.A = g(this.A, this.na);
    this.from = g(this.from, 1);
    this.wid = g(this.wid, 1, -1);
    this.scale = g(this.scale, 1, 1);
    this.cap = c;
  }
  add(src) {
    if (this.n === this.cap) this.grow();
    const v = this.n++,
      na = this.na;
    this.X[v * 3] = this.X[src * 3];
    this.X[v * 3 + 1] = this.X[src * 3 + 1];
    this.X[v * 3 + 2] = this.X[src * 3 + 2];
    if (this.N) {
      this.N[v * 3] = this.N[src * 3];
      this.N[v * 3 + 1] = this.N[src * 3 + 1];
      this.N[v * 3 + 2] = this.N[src * 3 + 2];
    }
    for (let k = 0; k < na; k++) this.A[v * na + k] = this.A[src * na + k];
    this.from[v] = this.from[src];
    this.wid[v] = this.wid[src];
    this.scale[v] = this.scale[src];
    return v;
  }
  addBare(src) {
    const v = this.n++,
      N = this.N;
    if (N) {
      N[v * 3] = N[src * 3];
      N[v * 3 + 1] = N[src * 3 + 1];
      N[v * 3 + 2] = N[src * 3 + 2];
    }
    this.from[v] = this.from[src];
    this.wid[v] = this.wid[src];
    return v;
  }
}

const SC = {
  cap: 0,
  nc: -1,
  tmp: new Float64Array(64),
  from: new Int32Array(16),
  to: new Int32Array(16),
  nb: new Int32Array(256),
  D: new Float64Array(512),
  G: new Float64Array(512),
};
function scratch(nt, nc) {
  if (nt <= SC.cap && nc <= SC.nc) return SC;
  nt = Math.max(nt, SC.cap, 2048);
  nc = Math.max(nc, SC.nc, 1);
  const n3 = nt * 3;
  SC.cap = nt;
  SC.nc = nc;
  SC.T = new Int32Array(n3);
  SC.V = new Int32Array(n3);
  SC.next = new Int32Array(n3);
  SC.dead = new Uint8Array(nt);
  SC.tb = new Int32Array(n3);
  for (let i = 0; i < n3; i++) SC.tb[i] = i - (i % 3);
  SC.head = new Int32Array(n3);
  SC.gid = new Int32Array(n3);
  SC.rep = new Int32Array(n3);
  SC.flag = new Uint8Array(n3);
  SC.stamp = new Int32Array(n3);
  SC.mark = new Int32Array(n3);
  SC.into = new Int32Array(n3);
  SC.P = new Float64Array(n3 * 3);
  SC.Q = new Float64Array(n3 * 11);
  SC.C = new Float64Array(n3 * nc);
  SC.F = new Float64Array(n3 * (nc + 1));
  SC.R = new Float64Array(n3);
  SC.KR = new Float64Array(n3);
  SC.KD = new Float64Array(n3 * 3);
  if (SC.tmp.length < nc) SC.tmp = new Float64Array(nc);
  return SC;
}

let qk,
  qi,
  qa,
  qb,
  qs,
  qn = 0,
  qe = 0;
let dk,
  db,
  da,
  dc,
  ds,
  dn = 0;
let qcap = 0,
  dcap = 0,
  thr = Infinity,
  lazy = false,
  redo = false;
let qP,
  qQ,
  qC,
  qR,
  qKR,
  qW,
  qF,
  qS,
  qH,
  qnc = 0,
  qseam = 4;
const QS = new Float64Array(64);
function qgrow(n) {
  const g = (a, A) => {
    const b = new A(n);
    if (a) b.set(a);
    return b;
  };
  qk = g(qk, Float64Array);
  qi = g(qi, Int32Array);
  qa = g(qa, Int32Array);
  qb = g(qb, Int32Array);
  qs = g(qs, Int32Array);
  qcap = n;
}
function dgrow(n) {
  const g = (a, A) => {
    const b = new A(n);
    if (a) b.set(a);
    return b;
  };
  dk = g(dk, Float64Array);
  db = g(db, Float64Array);
  da = g(da, Int32Array);
  dc = g(dc, Int32Array);
  ds = g(ds, Int32Array);
  dcap = n;
}
qgrow(16384);
dgrow(16384);

function qpush(k, a, b, s) {
  if (qe === qcap) qgrow(qcap * 2);
  const hk = qk,
    hi = qi,
    id = qe++;
  qa[id] = a;
  qb[id] = b;
  qs[id] = s;
  let i = qn++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (hk[p] <= k) break;
    hk[i] = hk[p];
    hi[i] = hi[p];
    i = p;
  }
  hk[i] = k;
  hi[i] = id;
}
function qpop() {
  const hk = qk,
    hi = qi,
    hn = --qn,
    k = hk[hn],
    x = hi[hn];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= hn) break;
    if (c + 1 < hn && hk[c + 1] < hk[c]) c++;
    if (hk[c] >= k) break;
    hk[i] = hk[c];
    hi[i] = hi[c];
    i = c;
  }
  hk[i] = k;
  hi[i] = x;
}
function defer(k, base, a, b, s) {
  if (dn === dcap) dgrow(dcap * 2);
  dk[dn] = k;
  db[dn] = base;
  da[dn] = a;
  dc[dn] = b;
  ds[dn] = s;
  dn++;
}

function offerAll(a, nb, k, both) {
  const P = qP,
    Q = qQ,
    C = qC,
    R = qR,
    KR = qKR,
    W = qW,
    flag = qF,
    stamp = qS,
    nc = qnc,
    seam = qseam;
  const fa = flag[a],
    A3 = a * 3,
    ax = P[A3],
    ay = P[A3 + 1],
    az = P[A3 + 2],
    qa11 = a * 11,
    ca = a * nc,
    sa = stamp[a];
  const aOk = !(fa & 1),
    aNeed = (fa & 2) !== 0,
    aSeam = (fa & seam) !== 0,
    ra = R[a],
    ka = KR[a];
  for (let j = 0; j < k; j++) {
    const b = nb[j],
      fb = flag[b];
    const fwd = aOk && (!aNeed || (fb & 2) !== 0) && (!aSeam || (fb & 6) !== 0);
    const back = both && !(fb & 1) && (!(fb & 2) || (fa & 2) !== 0) && (!(fb & seam) || (fa & 6) !== 0);
    if (!fwd && !back) continue;
    const B3 = b * 3,
      bx = P[B3],
      by = P[B3 + 1],
      bz = P[B3 + 2],
      qb11 = b * 11,
      sb = stamp[b];
    const dx = ax - bx,
      dy = ay - by,
      dz = az - bz,
      l2 = dx * dx + dy * dy + dz * dz,
      le = l2 * 0.0005;
    let d = -1,
      s = 0;
    if (nc) {
      s = Math.min(4, 0.25 + l2 * 0.5);
      if (!lazy) d = 0.25 * cdiff(C, W, ca, b * nc, nc);
    }
    for (let dir = fwd ? 0 : 1; dir < (back ? 2 : 1); dir++) {
      let base, r, x, y, st;
      if (dir === 0) {
        base = qcost(Q, qa11, qb11, bx, by, bz) + le + ka;
        r = ra;
        x = a;
        y = b;
        st = sa * 4096 + (sb & 4095);
      } else {
        base = qcost(Q, qb11, qa11, ax, ay, az) + le + KR[b];
        r = R[b];
        x = b;
        y = a;
        st = sb * 4096 + (sa & 4095);
      }
      if (!lazy) {
        qpush(nc ? base + (r + d) * s : base, x, y, st);
        continue;
      }
      const lb = nc ? base + (r + 0) * s : base;
      if (!(lb < 1e150)) {
        redo = true;
        return;
      }
      if (lb >= thr) {
        defer(lb, nc ? base : -1, x, y, st);
        continue;
      }
      let e = base;
      if (nc) {
        if (d < 0) d = 0.25 * cdiff(C, W, ca, b * nc, nc);
        e = base + (r + d) * s;
      }
      if (e < thr) qpush(e, x, y, st);
      else defer(e, -1, x, y, st);
    }
  }
}

function nth(A, n, q) {
  let lo = 0,
    hi = n - 1;
  while (lo < hi) {
    const pv = A[(lo + hi) >> 1];
    let i = lo,
      j = hi;
    while (i <= j) {
      while (A[i] < pv) i++;
      while (A[j] > pv) j--;
      if (i <= j) {
        const t = A[i];
        A[i] = A[j];
        A[j] = t;
        i++;
        j--;
      }
    }
    if (q <= j) hi = j;
    else if (q >= i) lo = i;
    else break;
  }
  return A[q];
}

function refill(want, first) {
  const P = qP,
    C = qC,
    R = qR,
    W = qW,
    stamp = qS,
    head = qH,
    nc = qnc;
  if (!first) {
    let w = 0;
    for (let i = 0; i < dn; i++) {
      const a = da[i],
        b = dc[i];
      if (head[a] < 0 || head[b] < 0 || ds[i] !== stamp[a] * 4096 + (stamp[b] & 4095)) continue;
      if (w !== i) {
        dk[w] = dk[i];
        db[w] = db[i];
        da[w] = a;
        dc[w] = b;
        ds[w] = ds[i];
      }
      w++;
    }
    dn = w;
  }
  if (!dn) {
    thr = Infinity;
    return;
  }
  if (want >= dn * 0.7) thr = Infinity;
  else {
    const ns = dn < 64 ? dn : 64,
      st = dn / ns;
    for (let i = 0; i < ns; i++) QS[i] = dk[(i * st) | 0];
    thr = nth(QS, ns, Math.min(ns - 1, Math.floor((want / dn) * ns)));
  }
  for (;;) {
    let w = 0;
    const t = thr,
      all = t === Infinity;
    for (let i = 0; i < dn; i++) {
      let e = dk[i];
      if (e < t || all) {
        const a = da[i],
          b = dc[i],
          base = db[i];
        if (base >= 0) {
          const dx = P[a * 3] - P[b * 3],
            dy = P[a * 3 + 1] - P[b * 3 + 1],
            dz = P[a * 3 + 2] - P[b * 3 + 2],
            l2 = dx * dx + dy * dy + dz * dz;
          e = base + (R[a] + 0.25 * cdiff(C, W, a * nc, b * nc, nc)) * Math.min(4, 0.25 + l2 * 0.5);
          if (e >= t) {
            dk[w] = e;
            db[w] = -1;
            da[w] = a;
            dc[w] = b;
            ds[w] = ds[i];
            w++;
            continue;
          }
        }
        qpush(e, a, b, ds[i]);
      } else {
        if (w !== i) {
          dk[w] = e;
          db[w] = db[i];
          da[w] = da[i];
          dc[w] = dc[i];
          ds[w] = ds[i];
        }
        w++;
      }
    }
    dn = w;
    if (qn || !dn) break;
    thr = thr * 2 + 1e-9;
    if (thr > 1e200) thr = Infinity;
  }
  if (!dn) thr = Infinity;
}

function addQ(Q, q, a, b, c, d, w) {
  Q[q] += a * a * w;
  Q[q + 1] += a * b * w;
  Q[q + 2] += a * c * w;
  Q[q + 3] += a * d * w;
  Q[q + 4] += b * b * w;
  Q[q + 5] += b * c * w;
  Q[q + 6] += b * d * w;
  Q[q + 7] += c * c * w;
  Q[q + 8] += c * d * w;
  Q[q + 9] += d * d * w;
}

function qcost(Q, p, q, x, y, z) {
  const e =
    (Q[p] + Q[q]) * x * x +
    2 * (Q[p + 1] + Q[q + 1]) * x * y +
    2 * (Q[p + 2] + Q[q + 2]) * x * z +
    2 * (Q[p + 3] + Q[q + 3]) * x +
    (Q[p + 4] + Q[q + 4]) * y * y +
    2 * (Q[p + 5] + Q[q + 5]) * y * z +
    2 * (Q[p + 6] + Q[q + 6]) * y +
    (Q[p + 7] + Q[q + 7]) * z * z +
    2 * (Q[p + 8] + Q[q + 8]) * z +
    Q[p + 9] +
    Q[q + 9];
  const w = Q[p + 10] + Q[q + 10];
  return w > 0 && e > 0 ? e / w : 0;
}

function cdiff(C, W, p, q, nc) {
  let d = 0;
  for (let i = 0; i < nc; i++) {
    const x = (C[p + i] - C[q + i]) * W[i];
    d += x * x;
  }
  return d;
}

function ring(a, T, tb, head, next, mark, tick) {
  let nb = SC.nb,
    k = 0;
  for (let c = head[a]; c >= 0; c = next[c]) {
    if (k + 3 > nb.length) {
      const g = new Int32Array(nb.length * 2);
      g.set(nb);
      nb = SC.nb = g;
    }
    const t = tb[c];
    let b = T[t];
    if (b !== a && mark[b] !== tick) {
      mark[b] = tick;
      nb[k++] = b;
    }
    b = T[t + 1];
    if (b !== a && mark[b] !== tick) {
      mark[b] = tick;
      nb[k++] = b;
    }
    b = T[t + 2];
    if (b !== a && mark[b] !== tick) {
      mark[b] = tick;
      nb[k++] = b;
    }
  }
  return k;
}

function residual(C, W, nc, a, nb, k) {
  if (!k) return 0;
  const ca = a * nc;
  let e = 0;
  const b0 = nb[0] * nc;
  if (k === 6) {
    const b1 = nb[1] * nc,
      b2 = nb[2] * nc,
      b3 = nb[3] * nc,
      b4 = nb[4] * nc,
      b5 = nb[5] * nc;
    for (let i = 0; i < nc; i++) {
      const d = (C[ca + i] - (0 + C[b0 + i] + C[b1 + i] + C[b2 + i] + C[b3 + i] + C[b4 + i] + C[b5 + i]) / 6) * W[i];
      e += d * d;
    }
    return e;
  }
  if (k === 5) {
    const b1 = nb[1] * nc,
      b2 = nb[2] * nc,
      b3 = nb[3] * nc,
      b4 = nb[4] * nc;
    for (let i = 0; i < nc; i++) {
      const d = (C[ca + i] - (0 + C[b0 + i] + C[b1 + i] + C[b2 + i] + C[b3 + i] + C[b4 + i]) / 5) * W[i];
      e += d * d;
    }
    return e;
  }
  if (k === 7) {
    const b1 = nb[1] * nc,
      b2 = nb[2] * nc,
      b3 = nb[3] * nc,
      b4 = nb[4] * nc,
      b5 = nb[5] * nc,
      b6 = nb[6] * nc;
    for (let i = 0; i < nc; i++) {
      const d =
        (C[ca + i] - (0 + C[b0 + i] + C[b1 + i] + C[b2 + i] + C[b3 + i] + C[b4 + i] + C[b5 + i] + C[b6 + i]) / 7) *
        W[i];
      e += d * d;
    }
    return e;
  }
  if (k === 4) {
    const b1 = nb[1] * nc,
      b2 = nb[2] * nc,
      b3 = nb[3] * nc;
    for (let i = 0; i < nc; i++) {
      const d = (C[ca + i] - (0 + C[b0 + i] + C[b1 + i] + C[b2 + i] + C[b3 + i]) / 4) * W[i];
      e += d * d;
    }
    return e;
  }
  if (k === 8) {
    const b1 = nb[1] * nc,
      b2 = nb[2] * nc,
      b3 = nb[3] * nc,
      b4 = nb[4] * nc,
      b5 = nb[5] * nc,
      b6 = nb[6] * nc,
      b7 = nb[7] * nc;
    for (let i = 0; i < nc; i++) {
      const d =
        (C[ca + i] -
          (0 + C[b0 + i] + C[b1 + i] + C[b2 + i] + C[b3 + i] + C[b4 + i] + C[b5 + i] + C[b6 + i] + C[b7 + i]) / 8) *
        W[i];
      e += d * d;
    }
    return e;
  }
  if (k === 3) {
    const b1 = nb[1] * nc,
      b2 = nb[2] * nc;
    for (let i = 0; i < nc; i++) {
      const d = (C[ca + i] - (0 + C[b0 + i] + C[b1 + i] + C[b2 + i]) / 3) * W[i];
      e += d * d;
    }
    return e;
  }
  for (let i = 0; i < nc; i++) {
    let s = 0 + C[b0 + i];
    for (let j = 1; j < k; j++) s += C[nb[j] * nc + i];
    const d = (C[ca + i] - s / k) * W[i];
    e += d * d;
  }
  return e;
}

function gather(nt, nc, useF, border) {
  const { T, next, head, flag, P, Q, C, F, tb } = SC,
    fs = nc + 1;
  for (let t = 0; t < nt * 3; t += 3) {
    const t0 = T[t],
      t1 = T[t + 1],
      t2 = T[t + 2],
      a = t0 * 3,
      b = t1 * 3,
      c = t2 * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    let open = 0;
    for (let k = 0; k < 3; k++) {
      const e0 = T[t + k],
        e1 = T[k === 2 ? t : t + k + 1];
      let sh = false;
      for (let q = head[e0]; q >= 0; q = next[q]) {
        const u = tb[q];
        if (u !== t && (T[u] === e1 || T[u + 1] === e1 || T[u + 2] === e1)) {
          sh = true;
          break;
        }
      }
      if (!sh) {
        open |= 1 << k;
        flag[e0] |= 2;
        flag[e1] |= 2;
      }
    }
    if (l < 1e-10) continue;
    nx /= l;
    ny /= l;
    nz /= l;
    const d = -(nx * P[a] + ny * P[a + 1] + nz * P[a + 2]),
      w = l * 0.5;
    const q0 = nx * nx * w,
      q1 = nx * ny * w,
      q2 = nx * nz * w,
      q3 = nx * d * w,
      q4 = ny * ny * w,
      q5 = ny * nz * w,
      q6 = ny * d * w,
      q7 = nz * nz * w,
      q8 = nz * d * w,
      q9 = d * d * w;
    for (let k = 0; k < 3; k++) {
      const v = T[t + k],
        q = v * 11;
      Q[q] += q0;
      Q[q + 1] += q1;
      Q[q + 2] += q2;
      Q[q + 3] += q3;
      Q[q + 4] += q4;
      Q[q + 5] += q5;
      Q[q + 6] += q6;
      Q[q + 7] += q7;
      Q[q + 8] += q8;
      Q[q + 9] += q9;
      Q[q + 10] += w;
      if (useF) {
        const f = v * fs,
          cc = v * nc;
        for (let j = 0; j < nc; j++) F[f + j] += C[cc + j] * w;
        F[f + nc] += w;
      }
    }
    if (open)
      for (let k = 0; k < 3; k++) {
        if (!(open & (1 << k))) continue;
        const e0 = T[t + k],
          e1 = T[t + ((k + 1) % 3)];
        const ex = P[e1 * 3] - P[e0 * 3],
          ey = P[e1 * 3 + 1] - P[e0 * 3 + 1],
          ez = P[e1 * 3 + 2] - P[e0 * 3 + 2];
        let bx = ey * nz - ez * ny,
          by = ez * nx - ex * nz,
          bz = ex * ny - ey * nx;
        const bl = Math.sqrt(bx * bx + by * by + bz * bz);
        if (bl < 1e-10) continue;
        bx /= bl;
        by /= bl;
        bz /= bl;
        const bd = -(bx * P[e0 * 3] + by * P[e0 * 3 + 1] + bz * P[e0 * 3 + 2]),
          bw = bl * bl * border;
        addQ(Q, e0 * 11, bx, by, bz, bd, bw);
        addQ(Q, e1 * 11, bx, by, bz, bd, bw);
      }
  }
}

function seed(m, nc, W, nk, kw) {
  const { T, next, head, flag, mark, C, R, KR, tb, KD } = SC;
  const k3 = nk === 3;
  let tick = 0;
  for (let a = 0; a < m; a++) {
    if (flag[a] & 1) continue;
    const k = ring(a, T, tb, head, next, mark, ++tick),
      nb = SC.nb;
    if (nc) R[a] = residual(C, W, nc, a, nb, k);
    let r = 0;
    if (k3 && k) {
      const kx = KD[a * 3],
        ky = KD[a * 3 + 1],
        kz = KD[a * 3 + 2];
      let sx = 0,
        sy = 0,
        sz = 0;
      for (let j = 0; j < k; j++) {
        const b = nb[j] * 3;
        sx += kx - KD[b];
        sy += ky - KD[b + 1];
        sz += kz - KD[b + 2];
      }
      let d = (sx / k) * kw;
      r += d * d;
      d = (sy / k) * kw;
      r += d * d;
      d = (sz / k) * kw;
      r += d * d;
    } else if (nk && !k3 && k)
      for (let i = 0; i < nk; i++) {
        const d = (0 / k) * kw;
        r += d * d;
      }
    KR[a] = r;
    offerAll(a, nb, k, false);
  }
  return tick;
}
const OUT = new Float64Array(2);

function collapse(alive, target, nc, W, loose, useF, tick) {
  const { T, V, next, dead, head, flag, stamp, mark, into, P, Q, C, F, R, KR, tb, from, to } = SC,
    fs = nc + 1;
  let worst = 0;
  const flipK = loose ? 0.05 : 0.2;
  while (alive > target) {
    if (qn === 0) {
      if (!lazy || !dn) break;
      refill(Math.max(32, alive - target), false);
      if (qn === 0) break;
    }
    if (redo) break;
    if (lazy && qn > 1 && (qk[1] === qk[0] || (qn > 2 && qk[2] === qk[0]))) {
      redo = true;
      break;
    }
    const id = qi[0],
      a = qa[id],
      b = qb[id],
      s = qs[id];
    qpop();
    if (head[a] < 0 || head[b] < 0 || s !== stamp[a] * 4096 + (stamp[b] & 4095)) continue;
    let nm = 0,
      ok = true,
      shared = 0,
      deg = 0;
    for (let c = head[a]; c >= 0; c = next[c]) {
      deg++;
      const t3 = tb[c];
      for (let k = 0; k < 3; k++)
        if (T[t3 + k] === b) {
          shared++;
          const f = V[c],
            g = V[t3 + k];
          let j = 0;
          while (j < nm && from[j] !== f) j++;
          if (j < nm) {
            if (to[j] !== g) ok = false;
          } else if (nm < 16) {
            from[nm] = f;
            to[nm++] = g;
          } else ok = false;
        }
    }
    if ((!ok && !loose) || !shared || deg > 40) continue;
    if (!loose && flag[a] & 4 && shared < 2 && !(flag[a] & 2)) continue;
    ok = true;
    const B = b * 3,
      Cc = a * 3,
      bx = P[B],
      by = P[B + 1],
      bz = P[B + 2],
      cx = P[Cc],
      cy = P[Cc + 1],
      cz = P[Cc + 2];
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t3 = tb[c],
        k = c - t3,
        u = T[k === 2 ? t3 : c + 1],
        v = T[k === 0 ? t3 + 2 : c - 1];
      if (u === b || v === b) continue;
      if (from[0] !== V[c]) {
        let j = 1;
        while (j < nm && from[j] !== V[c]) j++;
        if (j >= nm) {
          if (!loose || nm === 16) {
            ok = false;
            break;
          }
          from[nm] = V[c];
          to[nm++] = to[0];
        }
      }
      const U = u * 3,
        W3 = v * 3;
      const ux = P[U] - bx,
        uy = P[U + 1] - by,
        uz = P[U + 2] - bz,
        vx = P[W3] - bx,
        vy = P[W3 + 1] - by,
        vz = P[W3 + 2] - bz;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const ox2 = P[U] - cx,
        oy2 = P[U + 1] - cy,
        oz2 = P[U + 2] - cz,
        px = P[W3] - cx,
        py = P[W3 + 1] - cy,
        pz = P[W3 + 2] - cz;
      const mx = oy2 * pz - oz2 * py,
        my = oz2 * px - ox2 * pz,
        mz = ox2 * py - oy2 * px;
      const dd = nx * mx + ny * my + nz * mz,
        mm = mx * mx + my * my + mz * mz;
      if (mm > 1e-12 && (dd <= 0 || dd * dd < flipK * (nx * nx + ny * ny + nz * nz) * mm)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    tick++;
    const tk = tick;
    for (let c = head[b]; c >= 0; c = next[c]) {
      const t3 = tb[c];
      mark[T[t3]] = mark[T[t3 + 1]] = mark[T[t3 + 2]] = tk;
    }
    let common = 0;
    tick++;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t3 = tb[c];
      for (let k = 0; k < 3; k++) {
        const w = T[t3 + k];
        if (w !== a && w !== b && mark[w] === tk) {
          mark[w] = tick;
          common++;
        }
      }
    }
    if (common > shared) continue;
    const e = qcost(Q, a * 11, b * 11, bx, by, bz);
    if (e > worst) worst = e;
    for (let c = head[a]; c >= 0;) {
      const nx = next[c],
        t3 = tb[c];
      if (T[t3] === b || T[t3 + 1] === b || T[t3 + 2] === b) {
        dead[t3 / 3] = 1;
        alive--;
        for (let k = 0; k < 3; k++) {
          const w = T[t3 + k];
          if (w === a) continue;
          let pr = -1;
          for (let q = head[w]; q >= 0; pr = q, q = next[q])
            if (q === t3 + k) {
              if (pr < 0) head[w] = next[q];
              else next[pr] = next[q];
              break;
            }
        }
      } else {
        T[c] = b;
        let j = 0;
        while (from[j] !== V[c]) j++;
        V[c] = to[j];
        next[c] = head[b];
        head[b] = c;
      }
      c = nx;
    }
    head[a] = -1;
    stamp[b]++;
    into[a] = b;
    if (lazy && stamp[b] >= 4096) redo = true;
    for (let k = 0; k < 11; k++) Q[b * 11 + k] += Q[a * 11 + k];
    if (useF) for (let k = 0; k < fs; k++) F[b * fs + k] += F[a * fs + k];
    if (flag[a] & 2) flag[b] |= 2;
    if (KR[a] > KR[b]) KR[b] = Math.max(KR[b], KR[a] * 0.5);
    if (alive > target) {
      const k = ring(b, T, tb, head, next, mark, ++tick),
        nb = SC.nb;
      if (nc && !(flag[b] & 1)) R[b] = residual(C, W, nc, b, nb, k);
      offerAll(b, nb, k, true);
    }
  }
  OUT[0] = alive;
  OUT[1] = worst;
}
export class Simplifier {
  constructor(store, nw, aw, o = {}) {
    this.S = store;
    this.K = store.K || null;
    this.nk = store.nk || 0;
    this.o = { ...SIMPLIFY, ...o };
    this.loc = new Int32Array(nw).fill(-1);
    this.nc = (store.hasN ? 3 : 0) + store.na;
    this.w = new Float64Array(this.nc);
    let k = 0;
    if (store.hasN) for (let i = 0; i < 3; i++) this.w[k++] = this.o.normalWeight;
    for (let i = 0; i < store.na; i++) this.w[k++] = this.o.attrWeight * aw[i];
    this.cap = 0;
    this.grow(2048);
  }
  grow(nt) {
    if (nt <= this.cap) return;
    this.cap = nt;
    const sc = scratch(nt, this.nc);
    for (const f of [
      'T',
      'V',
      'next',
      'dead',
      'head',
      'gid',
      'rep',
      'flag',
      'stamp',
      'mark',
      'into',
      'P',
      'Q',
      'C',
      'F',
      'R',
      'KR',
    ])
      this[f] = sc[f];
  }
  chan(v, out, o) {
    const S = this.S;
    let k = o;
    if (S.N) {
      out[k++] = S.N[v * 3];
      out[k++] = S.N[v * 3 + 1];
      out[k++] = S.N[v * 3 + 2];
    }
    for (let i = 0; i < S.na; i++) out[k++] = S.A[v * S.na + i];
  }
  run(I, target, locked, loose = false, smp = null, home = null) {
    return this.run1(I, target, locked, loose, smp, home, I.length > 600);
  }
  run1(I, target, locked, loose, smp, home, tryLazy) {
    const nt = I.length / 3,
      nc = this.nc;
    const sc = scratch(nt, nc);
    if (nt > this.cap || this.T !== sc.T) {
      this.cap = 0;
      this.grow(Math.max(nt, 2048));
    }
    const S = this.S,
      o = this.o,
      { T, V, next, dead, head, gid, rep, flag, stamp, mark, into, P, Q, C, F, R, KR, tmp, KD } = sc,
      loc = this.loc,
      W = this.w;
    const wid = S.wid;
    let m = 0;
    for (let i = 0; i < I.length; i++) {
      const v = I[i],
        g = wid[v];
      let l = loc[g];
      if (l < 0) {
        l = loc[g] = m++;
        gid[l] = g;
        rep[l] = v;
        head[l] = -1;
        stamp[l] = 0;
        mark[l] = 0;
        into[l] = -1;
        flag[l] = locked && locked(g) ? 1 : 0;
      } else if (rep[l] !== v) flag[l] |= 4;
      T[i] = l;
      V[i] = v;
      next[i] = head[l];
      head[l] = i;
    }
    const fs = nc + 1,
      useF = nc > 0 && o.filter > 0 && !loose;
    dead.fill(0, 0, nt);
    Q.fill(0, 0, m * 11);
    if (useF) F.fill(0, 0, m * fs);
    const X = S.X,
      r0 = rep[0] * 3,
      ox = X[r0],
      oy = X[r0 + 1],
      oz = X[r0 + 2];
    const SN = S.N,
      SA = S.A,
      na = S.na;
    for (let i = 0; i < m; i++) {
      const v = rep[i],
        p = v * 3;
      P[i * 3] = X[p] - ox;
      P[i * 3 + 1] = X[p + 1] - oy;
      P[i * 3 + 2] = X[p + 2] - oz;
      if (nc) {
        let k = i * nc;
        if (SN) {
          C[k] = SN[p];
          C[k + 1] = SN[p + 1];
          C[k + 2] = SN[p + 2];
          k += 3;
        }
        const q = v * na;
        for (let j = 0; j < na; j++) C[k + j] = SA[q + j];
      }
    }
    let area = 0;
    for (let t = 0; t < nt * 3; t += 3) {
      const a = T[t] * 3,
        b = T[t + 1] * 3,
        c = T[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      area += 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    }
    const L = Math.sqrt(area / Math.max(nt, 1)) || 1e-6,
      inv = 1 / L;
    for (let i = 0; i < m * 3; i++) P[i] *= inv;
    gather(nt, nc, useF, o.border);
    if (o.lockBorder) for (let i = 0; i < m; i++) if (flag[i] & 2) flag[i] |= 1;
    const K = this.K,
      nk = this.nk,
      kw = o.coordWeight * inv;
    let alive = nt,
      worst = 0;
    if (alive > target) {
      const k3 = nk === 3;
      if (k3) {
        const src0 = S.from;
        for (let a = 0; a < m; a++) {
          const va = src0[rep[a]] * 3;
          KD[a * 3] = K[va] - X[va];
          KD[a * 3 + 1] = K[va + 1] - X[va + 1];
          KD[a * 3 + 2] = K[va + 2] - X[va + 2];
        }
      }
      lazy = tryLazy;
      redo = false;
      thr = lazy ? -1 : Infinity;
      qn = qe = dn = 0;
      if (lazy) {
        let big = 0;
        for (let i = 0; i < nc; i++) big += Math.abs(W[i]);
        for (let i = 0, e = m * nc; i < e; i++) big += Math.abs(C[i]);
        if (!(big < 1e30)) {
          lazy = false;
          thr = Infinity;
        }
      }
      qP = P;
      qQ = Q;
      qC = C;
      qR = R;
      qKR = KR;
      qW = W;
      qF = flag;
      qS = stamp;
      qH = head;
      qnc = nc;
      qseam = loose ? 0 : 4;
      const tick = seed(m, nc, W, nk, kw);
      if (lazy) refill(Math.max(32, alive - target), true);
      collapse(alive, target, nc, W, loose, useF, tick);
      alive = OUT[0];
      worst = OUT[1];
      if (redo) {
        for (let i = 0; i < m; i++) loc[gid[i]] = -1;
        return this.run1(I, target, locked, loose, smp, home, false);
      }
    }
    if (useF) {
      for (let b = 0; b < m; b++) {
        if (!stamp[b] || head[b] < 0 || flag[b] & 5) continue;
        const f = b * fs,
          w = F[f + nc];
        if (!(w > 0)) continue;
        const v0 = V[head[b]];
        let d = 0;
        for (let i = 0; i < nc; i++) {
          const c0 = C[b * nc + i],
            c1 = c0 + (F[f + i] / w - c0) * o.filter;
          tmp[i] = c1;
          const x = (c1 - c0) * (W[i] || 0.5);
          d += x * x;
        }
        if (d < o.filterMin * o.filterMin) continue;
        const v1 = S.add(v0);
        let i = 0;
        if (S.N) {
          const l = Math.hypot(tmp[0], tmp[1], tmp[2]);
          if (l > 1e-6) {
            S.N[v1 * 3] = tmp[0] / l;
            S.N[v1 * 3 + 1] = tmp[1] / l;
            S.N[v1 * 3 + 2] = tmp[2] / l;
          }
          i = 3;
        }
        for (let k = 0; k < S.na; k++) S.A[v1 * S.na + k] = tmp[i + k];
        for (let c = head[b]; c >= 0; c = next[c]) V[c] = v1;
      }
    }
    const idx = new Uint32Array(alive * 3),
      kept = new Uint32Array(alive);
    let n = 0;
    for (let t = 0; t < nt; t++)
      if (!dead[t]) {
        kept[n] = t;
        idx[n * 3] = V[t * 3];
        idx[n * 3 + 1] = V[t * 3 + 1];
        idx[n * 3 + 2] = V[t * 3 + 2];
        n++;
      }
    for (let a = 0; a < m; a++)
      if (into[a] >= 0) {
        let b = into[a];
        while (into[b] >= 0) b = into[b];
        into[a] = b;
      }
    let map = null;
    if (this.flatMap) {
      const fm = this.flatMap,
        ml = this.mapList || (this.mapList = []);
      ml.length = 0;
      for (let a = 0; a < m; a++)
        if (into[a] >= 0) {
          fm[gid[a]] = gid[into[a]];
          ml.push(gid[a]);
        }
    } else if (o.keepMap) {
      map = new Map();
      for (let a = 0; a < m; a++) if (into[a] >= 0) map.set(gid[a], gid[into[a]]);
    }
    let me = null;
    if (smp) me = this.measureLocal(smp, home, m);
    for (let i = 0; i < m; i++) loc[gid[i]] = -1;
    return { idx, kept, L, qerr: Math.sqrt(worst) * L, map, me };
  }
  takeMap() {
    const map = new Map(),
      fm = this.flatMap;
    for (const g of this.mapList) {
      map.set(g, fm[g]);
      fm[g] = -1;
    }
    this.mapList.length = 0;
    return map;
  }
  clearMap() {
    const fm = this.flatMap,
      ml = this.mapList;
    for (let i = 0; i < ml.length; i++) fm[ml[i]] = -1;
    ml.length = 0;
  }
  measureLocal(smp, home, m) {
    const S = this.S,
      X = S.X,
      o = this.o,
      { T, V, next, head, into, loc, gid } = this,
      nc = this.nc,
      W = this.w,
      n = smp.length;
    if (SC.D.length < n) {
      SC.D = new Float64Array(n * 2);
      SC.G = new Float64Array(n * 2);
    }
    const D = SC.D,
      G = SC.G;
    let area = 0,
      nt = 0;
    for (let b = 0; b < m; b++)
      for (let c = head[b]; c >= 0; c = next[c])
        if (c % 3 === 0) {
          const p = V[c] * 3,
            q = V[c + 1] * 3,
            r = V[c + 2] * 3,
            ux = X[q] - X[p],
            uy = X[q + 1] - X[p + 1],
            uz = X[q + 2] - X[p + 2],
            vx = X[r] - X[p],
            vy = X[r + 1] - X[p + 1],
            vz = X[r + 2] - X[p + 2];
          const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          area += 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
          nt++;
        }
    const Lr = Math.sqrt(area / Math.max(nt, 1)) || 0,
      k0 = Lr * o.shadeError,
      k00 = k0 * k0;
    const N = S.N,
      A = S.A,
      na = S.na;
    const K = this.K,
      nk = this.nk,
      ke = o.coordError * o.coordError;
    let k = 0;
    for (let i = 0; i < n; i++) {
      let l = loc[home[i]];
      if (l < 0) continue;
      if (into[l] >= 0) {
        l = into[l];
        home[i] = gid[l];
      }
      const h0 = head[l];
      if (h0 < 0) continue;
      const s = smp[i],
        x = X[s * 3],
        y = X[s * 3 + 1],
        z = X[s * 3 + 2];
      let best = Infinity,
        bt = -1,
        bu = 0,
        bv = 0;
      for (let c = h0; c >= 0; c = next[c]) {
        const t = c - (c % 3),
          d = closest(X, V[t] * 3, V[t + 1] * 3, V[t + 2] * 3, x, y, z);
        if (d < best) {
          best = d;
          bt = t;
          bu = BARY[0];
          bv = BARY[1];
          if (d === 0) break;
        }
      }
      const far = V[bt] === V[h0] ? bu + bv > 0.98 : V[bt + 1] === V[h0] ? bu < 0.02 : bv < 0.02;
      if (far)
        for (let e = 0; e < 3; e++) {
          const w = T[bt + e];
          if (w === l) continue;
          for (let c = head[w]; c >= 0; c = next[c]) {
            const t = c - (c % 3),
              d = closest(X, V[t] * 3, V[t + 1] * 3, V[t + 2] * 3, x, y, z);
            if (d < best) {
              best = d;
              bt = t;
              bu = BARY[0];
              bv = BARY[1];
            }
          }
          break;
        }
      let sh = 0;
      if (nc && k0 > 0) {
        const a = V[bt],
          b = V[bt + 1],
          c = V[bt + 2],
          w = 1 - bu - bv;
        let j = 0;
        if (N) {
          const s3 = s * 3,
            a3 = a * 3,
            b3 = b * 3,
            c3 = c * 3;
          for (let e = 0; e < 3; e++, j++) {
            const d = (N[s3 + e] - (N[a3 + e] * w + N[b3 + e] * bu + N[c3 + e] * bv)) * W[j];
            sh += d * d;
          }
        }
        const sa = s * na,
          aa = a * na,
          ba = b * na,
          ca = c * na;
        for (let e = 0; e < na; e++, j++) {
          const d = (A[sa + e] - (A[aa + e] * w + A[ba + e] * bu + A[ca + e] * bv)) * W[j];
          sh += d * d;
        }
        sh *= k00;
      }
      if (nk && ke > 0) {
        const a = S.from[V[bt]] * nk,
          b = S.from[V[bt + 1]] * nk,
          c = S.from[V[bt + 2]] * nk,
          w = 1 - bu - bv;
        let q = 0;
        for (let e = 0; e < nk; e++) {
          const d = K[s * nk + e] - (K[a + e] * w + K[b + e] * bu + K[c + e] * bv);
          q += d * d;
        }
        sh += Math.max(0, q - best) * ke;
      }
      G[k] = Math.sqrt(best);
      D[k] = Math.sqrt(best + sh);
      k++;
    }
    return {
      err: Math.max(percentileIn(D, k, o.percentile), Lr * o.edge) * o.errorScale,
      geo: percentileIn(G, k, o.percentile),
    };
  }
  measure(samples, J, L) {
    const S = this.S,
      X = S.X,
      o = this.o,
      n = samples.length,
      nc = this.nc,
      W = this.w;
    if (!n || !J.length) return { err: 0, geo: 0, shade: 0 };
    const tree = surfaceTree(X, J),
      D = new Float64Array(n),
      E = new Float64Array(n),
      G = new Float64Array(n);
    const c0 = new Float64Array(Math.max(nc, 1)),
      c1 = new Float64Array(Math.max(nc, 1)),
      c2 = new Float64Array(Math.max(nc, 1)),
      c3 = new Float64Array(Math.max(nc, 1));
    let area = 0;
    const nt = J.length / 3;
    for (let t = 0; t < J.length; t += 3) {
      const a = J[t] * 3,
        b = J[t + 1] * 3,
        c = J[t + 2] * 3;
      const ux = X[b] - X[a],
        uy = X[b + 1] - X[a + 1],
        uz = X[b + 2] - X[a + 2],
        vx = X[c] - X[a],
        vy = X[c + 1] - X[a + 1],
        vz = X[c + 2] - X[a + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
    const Lr = Math.sqrt(area / nt) || L;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = samples[i],
        d = tree.query(X[s * 3], X[s * 3 + 1], X[s * 3 + 2]);
      if (tree.tri < 0) continue;
      let sh = 0;
      if (nc && o.shadeError > 0) {
        const t = tree.tri * 3,
          u = tree.u,
          v = tree.v,
          w = 1 - u - v;
        this.chan(s, c0, 0);
        this.chan(J[t], c1, 0);
        this.chan(J[t + 1], c2, 0);
        this.chan(J[t + 2], c3, 0);
        for (let j = 0; j < nc; j++) {
          const x = (c0[j] - (c1[j] * w + c2[j] * u + c3[j] * v)) * W[j];
          sh += x * x;
        }
        sh = Math.sqrt(sh) * Lr * o.shadeError;
      }
      G[k] = d;
      E[k] = sh;
      D[k] = Math.sqrt(d * d + sh * sh);
      k++;
    }
    return {
      err: percentile(D, k, o.percentile) * o.errorScale,
      geo: percentile(G, k, o.percentile),
      shade: percentile(E, k, o.percentile),
    };
  }
}
