const MAGIC = 0x3254534c;
const TYPES = [
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
];

class Out {
  constructor(n = 1 << 16) {
    this.b = new Uint8Array(n);
    this.n = 0;
    this.dv = new DataView(this.b.buffer);
  }
  room(k) {
    if (this.n + k > this.b.length) {
      let c = this.b.length * 2;
      while (c < this.n + k) c *= 2;
      const b = new Uint8Array(c);
      b.set(this.b.subarray(0, this.n));
      this.b = b;
      this.dv = new DataView(b.buffer);
    }
  }
  u8(x) {
    if (this.n >= this.b.length) this.room(1);
    this.b[this.n++] = x;
  }
  v(x) {
    this.room(10);
    while (x >= 128) {
      this.b[this.n++] = (x % 128) | 128;
      x = Math.floor(x / 128);
    }
    this.b[this.n++] = x;
  }
  f64(x) {
    this.room(8);
    this.dv.setFloat64(this.n, x, true);
    this.n += 8;
  }
  u32(x) {
    this.room(4);
    this.dv.setUint32(this.n, x, true);
    this.n += 4;
  }
  raw(B) {
    this.room(B.length);
    this.b.set(B, this.n);
    this.n += B.length;
  }
  blob(B) {
    this.v(B.length);
    this.raw(B);
  }
  done() {
    return this.b.slice(0, this.n);
  }
}
class In {
  constructor(b) {
    this.b = b;
    this.n = 0;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8() {
    if (this.n >= this.b.length) throw new Error('lod store: truncated');
    return this.b[this.n++];
  }
  v() {
    let x = 0,
      m = 1,
      c;
    do {
      c = this.u8();
      x += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    return x;
  }
  f64() {
    const x = this.dv.getFloat64(this.n, true);
    this.n += 8;
    return x;
  }
  u32() {
    const x = this.dv.getUint32(this.n, true);
    this.n += 4;
    return x;
  }
  raw(k) {
    if (this.n + k > this.b.length) throw new Error('lod store: truncated');
    const s = this.b.subarray(this.n, this.n + k);
    this.n += k;
    return s;
  }
  blob() {
    return this.raw(this.v());
  }
}

const NSYM = 8 + 29 * 4,
  PB = 12,
  PT = 1 << PB,
  RL = 1 << 23,
  NCTX = 4;
const zz = (d) => ((d << 1) ^ (d >> 31)) >>> 0;
const unzz = (u) => (u >>> 1) ^ -(u & 1);

const SB = new Float64Array(NSYM),
  SR = new Uint8Array(NSYM),
  SC = new Uint8Array(NSYM);
for (let s = 0; s < NSYM; s++) {
  if (s < 8) {
    SB[s] = s;
    SR[s] = 0;
    SC[s] = s === 0 ? 0 : 1;
    continue;
  }
  const k = ((s - 8) >> 2) + 4,
    m = (s - 8) & 3;
  SR[s] = k - 3;
  SB[s] = (4 + m) * 2 ** (k - 3);
  SC[s] = k <= 7 ? 2 : 3;
}
const POW = Float64Array.from({ length: 33 }, (_, i) => 2 ** i);

function normalize(H, off) {
  const F = new Uint16Array(NSYM);
  let tot = 0;
  for (let s = 0; s < NSYM; s++) tot += H[off + s];
  if (!tot) return F;
  let sum = 0,
    big = 0;
  for (let s = 0; s < NSYM; s++) {
    const h = H[off + s];
    if (!h) continue;
    F[s] = Math.max(1, Math.round((h * PT) / tot));
    sum += F[s];
    if (F[s] > F[big]) big = s;
  }
  while (sum !== PT) {
    if (sum < PT) {
      F[big] += PT - sum;
      sum = PT;
    } else {
      let moved = false;
      for (let s = 0; s < NSYM && sum > PT; s++)
        if (F[s] > 1) {
          const d = Math.min(sum - PT, Math.max(1, F[s] >> 4));
          F[s] -= d;
          sum -= d;
          moved = true;
        }
      if (!moved) break;
    }
  }
  return F;
}

function putStream(O, U, n = U.length) {
  if (n < 48) {
    const o = new Out(n * 2 + 8);
    for (let i = 0; i < n; i++) o.v(U[i]);
    O.u8(0);
    O.blob(o.b.subarray(0, o.n));
    return;
  }
  const nc = n < 2048 ? 1 : NCTX,
    cm = nc - 1;
  const S = new Uint8Array(n),
    H = new Uint32Array(nc * NSYM);
  const raw = new Uint8Array(n * 4 + 8);
  let acc = 0,
    nb = 0,
    rn = 0,
    c = 0;
  for (let i = 0; i < n; i++) {
    const v = U[i];
    let s;
    if (v < 8) s = v;
    else {
      const k = 32 - Math.clz32(v),
        r = k - 3;
      s = 8 + (k - 4) * 4 + ((v >>> r) & 3);
      if (r) {
        let x = v & ((1 << r) - 1);
        if (r > 16) {
          acc |= (x & 0xffff) << nb;
          nb += 16;
          while (nb >= 8) {
            raw[rn++] = acc;
            acc >>>= 8;
            nb -= 8;
          }
          x >>>= 16;
          acc |= x << nb;
          nb += r - 16;
        } else {
          acc |= x << nb;
          nb += r;
        }
        while (nb >= 8) {
          raw[rn++] = acc;
          acc >>>= 8;
          nb -= 8;
        }
      }
    }
    S[i] = s;
    H[c * NSYM + s]++;
    c = SC[s] & cm;
  }
  if (nb) raw[rn++] = acc;
  const F = new Uint16Array(nc * NSYM),
    C = new Uint16Array(nc * NSYM);
  O.u8(nc);
  for (let k = 0; k < nc; k++) {
    const f = normalize(H, k * NSYM);
    let cum = 0,
      last = 0;
    for (let s = 0; s < NSYM; s++) {
      F[k * NSYM + s] = f[s];
      C[k * NSYM + s] = cum;
      cum += f[s];
      if (f[s]) last = s + 1;
    }
    O.u8(last);
    for (let s = 0; s < last; s++) O.v(f[s]);
  }
  const B = new Uint8Array(n * 2 + 16);
  let p = B.length,
    x = RL;
  for (let i = n - 1; i >= 0; i--) {
    const q = (i ? SC[S[i - 1]] & cm : 0) * NSYM + S[i],
      f = F[q],
      lim = ((RL >>> PB) << 8) * f;
    while (x >= lim) {
      B[--p] = x & 255;
      x = Math.floor(x / 256);
    }
    x = Math.floor(x / f) * PT + (x % f) + C[q];
  }
  O.u32(x >>> 0);
  O.blob(B.subarray(p));
  O.blob(raw.subarray(0, rn));
}

function getStream(R, n) {
  const nc = R.u8(),
    U = new Uint32Array(n);
  if (nc === 0) {
    const r = new In(R.blob());
    for (let i = 0; i < n; i++) U[i] = r.v();
    return U;
  }
  const cm = nc - 1,
    F = new Uint16Array(nc * NSYM),
    C = new Uint16Array(nc * NSYM),
    D = new Uint8Array(nc * PT);
  for (let k = 0; k < nc; k++) {
    const last = R.u8();
    let cum = 0;
    for (let s = 0; s < last; s++) {
      const f = R.v();
      F[k * NSYM + s] = f;
      C[k * NSYM + s] = cum;
      if (f) D.fill(s, k * PT + cum, k * PT + cum + f);
      cum += f;
    }
  }
  let x = R.u32();
  const B = R.blob(),
    raw = R.blob();
  let p = 0,
    rn = 0,
    acc = 0,
    nb = 0,
    c = 0;
  const bl = B.length;
  for (let i = 0; i < n; i++) {
    const slot = x & (PT - 1),
      s = D[c * PT + slot],
      q = c * NSYM + s;
    x = F[q] * (x >>> PB) + slot - C[q];
    while (x < RL) x = x * 256 + (p < bl ? B[p++] : 0);
    let r = SR[s];
    if (r === 0) U[i] = SB[s];
    else {
      let v = 0,
        got = 0;
      if (r > 16) {
        while (nb < 16) {
          acc |= raw[rn++] << nb;
          nb += 8;
        }
        v = acc & 0xffff;
        acc >>>= 16;
        nb -= 16;
        r -= 16;
        got = 16;
      }
      while (nb < r) {
        acc |= raw[rn++] << nb;
        nb += 8;
      }
      const w = acc & ((1 << r) - 1);
      acc >>>= r;
      nb -= r;
      U[i] = SB[s] + v + w * POW[got];
    }
    c = SC[s] & cm;
  }
  return U;
}

const EDGES = 16,
  RECENT = 8;
function indexState() {
  return { e: new Float64Array(EDGES * 2), en: 0, r: new Float64Array(RECENT), rn: 0, next: 0, last: 0 };
}
function pushTri(S, a, b, c) {
  const e = S.e;
  let n = S.en;
  e[(n & 15) * 2] = b;
  e[(n & 15) * 2 + 1] = a;
  n++;
  e[(n & 15) * 2] = c;
  e[(n & 15) * 2 + 1] = b;
  n++;
  e[(n & 15) * 2] = a;
  e[(n & 15) * 2 + 1] = c;
  n++;
  S.en = n;
}
function pushV(S, v) {
  S.r[S.rn & 7] = v;
  S.rn++;
  S.last = v;
}
function codeV(S, v, U, k) {
  if (v === S.next) {
    U[k] = 0;
    S.next++;
    pushV(S, v);
    return;
  }
  for (let i = 0; i < RECENT && i < S.rn; i++)
    if (S.r[(S.rn - 1 - i) & 7] === v) {
      U[k] = 1 + i;
      S.last = v;
      return;
    }
  U[k] = (zz((v - S.last) | 0) + 9) >>> 0;
  if (v > S.next) S.next = v + 1;
  pushV(S, v);
}
function readV(S, u) {
  let v;
  if (u === 0) {
    v = S.next++;
    pushV(S, v);
    return v;
  }
  if (u < 9) {
    v = S.r[(S.rn - u) & 7];
    S.last = v;
    return v;
  }
  v = (S.last + unzz((u - 9) >>> 0)) >>> 0;
  if (v > S.next) S.next = v + 1;
  pushV(S, v);
  return v;
}
function putIndex(O, I) {
  const n = I.length,
    S = indexState(),
    C = new Uint32Array((n / 3) | 0),
    U = new Uint32Array(n);
  let k = 0,
    t = 0;
  for (let i = 0; i + 2 < n; i += 3, t++) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    let code = 0,
      third = 0;
    const lim = Math.min(EDGES, S.en);
    for (let j = 0; j < lim; j++) {
      const q = ((S.en - 1 - j) & 15) * 2,
        x = S.e[q],
        y = S.e[q + 1];
      if (x === a && y === b) {
        code = 1 + j * 3;
        third = c;
        break;
      }
      if (x === b && y === c) {
        code = 2 + j * 3;
        third = a;
        break;
      }
      if (x === c && y === a) {
        code = 3 + j * 3;
        third = b;
        break;
      }
    }
    C[t] = code;
    if (code) codeV(S, third, U, k++);
    else {
      codeV(S, a, U, k++);
      codeV(S, b, U, k++);
      codeV(S, c, U, k++);
    }
    pushTri(S, a, b, c);
  }
  for (let i = t * 3; i < n; i++) codeV(S, I[i], U, k++);
  putStream(O, C);
  O.v(k);
  putStream(O, U, k);
}
function getIndex(R, I) {
  const n = I.length,
    nt = (n / 3) | 0,
    C = getStream(R, nt),
    U = getStream(R, R.v()),
    S = indexState();
  let k = 0;
  for (let t = 0; t < nt; t++) {
    const code = C[t];
    let a, b, c;
    if (code) {
      const j = ((code - 1) / 3) | 0,
        r = (code - 1) % 3,
        q = ((S.en - 1 - j) & 15) * 2,
        x = S.e[q],
        y = S.e[q + 1],
        z = readV(S, U[k++]);
      if (r === 0) {
        a = x;
        b = y;
        c = z;
      } else if (r === 1) {
        b = x;
        c = y;
        a = z;
      } else if (r === 2) {
        c = x;
        a = y;
        b = z;
      }
    } else {
      a = readV(S, U[k++]);
      b = readV(S, U[k++]);
      c = readV(S, U[k++]);
    }
    I[t * 3] = a;
    I[t * 3 + 1] = b;
    I[t * 3 + 2] = c;
    pushTri(S, a, b, c);
  }
  for (let i = nt * 3; i < n; i++) I[i] = readV(S, U[k++]);
}

function predictors(nv, I, carried) {
  const A = new Int32Array(nv).fill(-1),
    B = new Int32Array(nv).fill(-1),
    D = new Int32Array(nv).fill(-1);
  if (I) {
    let cap = 64;
    while (cap < I.length * 2) cap *= 2;
    const mask = cap - 1;
    const K1 = new Int32Array(cap).fill(-1),
      K2 = new Int32Array(cap),
      K3 = new Int32Array(cap);
    const slot = (x, y) => {
      let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77)) & mask;
      while (K1[h] >= 0 && (K1[h] !== x || K2[h] !== y)) h = (h + 1) & mask;
      return h;
    };
    const lim = I.length - (I.length % 3);
    for (let t = 0; t < lim; t += 3) {
      const p = I[t],
        q = I[t + 1],
        r = I[t + 2];
      if (!(p < nv && q < nv && r < nv && p >= 0 && q >= 0 && r >= 0)) continue;
      for (let e = 0; e < 3; e++) {
        const x = I[t + e],
          y = I[t + ((e + 1) % 3)],
          z = I[t + ((e + 2) % 3)],
          h = slot(x < y ? x : y, x < y ? y : x);
        if (K1[h] < 0) {
          K1[h] = x < y ? x : y;
          K2[h] = x < y ? y : x;
          K3[h] = z;
        } else if (z < K3[h]) K3[h] = z;
      }
    }
    for (let t = 0; t < lim; t += 3) {
      const p = I[t],
        q = I[t + 1],
        r = I[t + 2];
      if (!(p < nv && q < nv && r < nv && p >= 0 && q >= 0 && r >= 0)) continue;
      for (let e = 0; e < 3; e++) {
        const v = I[t + e];
        if (B[v] >= 0) continue;
        const x = I[t + ((e + 1) % 3)],
          y = I[t + ((e + 2) % 3)];
        if (x < v && y < v && x !== y) {
          const d = K3[slot(x < y ? x : y, x < y ? y : x)];
          if (d < v && d !== x && d !== y) {
            A[v] = x;
            B[v] = y;
            D[v] = d;
          } else if (A[v] < 0) A[v] = x > y ? x : y;
        } else if (A[v] < 0) {
          if (x < v) A[v] = x;
          else if (y < v) A[v] = y;
        }
      }
    }
  }
  if (carried) {
    const { base, source } = carried;
    for (let i = 0; i < source.length && base + i < nv; i++) {
      const v = base + i,
        s = source[i];
      if (s < v && s >= 0) {
        A[v] = s;
        B[v] = -1;
        D[v] = -1;
      }
    }
  }
  for (let v = 1; v < nv; v++) if (A[v] < 0) A[v] = v - 1;
  return { A, B, D };
}

function predict(Q, i, mode, pr) {
  if (i === 0) return 0;
  if (mode === 1) return Q[pr.A[i]];
  if (mode === 2) {
    const a = Q[pr.A[i]],
      b = pr.B[i];
    return b < 0 ? a : a + Q[b] - Q[pr.D[i]];
  }
  if (mode === 3) return i > 1 ? 2 * Q[i - 1] - Q[i - 2] : Q[i - 1];
  return Q[i - 1];
}
function putCol(O, Q, pr) {
  const n = Q.length;
  let same = true;
  for (let i = 1; i < n; i++)
    if (Q[i] !== Q[0]) {
      same = false;
      break;
    }
  if (same) {
    O.u8(9);
    O.v(n ? zz(Q[0]) : 0);
    return;
  }
  const modes = pr ? [0, 1, 2, 3] : [0, 3];
  let best = 0,
    bc = Infinity;
  const step = Math.max(1, (n / 4096) | 0);
  for (const m of modes) {
    let cost = 0;
    for (let i = 1; i < n; i += step) cost += 32 - Math.clz32(zz((Q[i] - predict(Q, i, m, pr)) | 0));
    if (cost < bc) {
      bc = cost;
      best = m;
    }
  }
  const U = new Uint32Array(n);
  for (let i = 0; i < n; i++) U[i] = zz((Q[i] - predict(Q, i, best, pr)) | 0);
  O.u8(best);
  putStream(O, U);
}
function getCol(R, n, pr) {
  const m = R.u8(),
    Q = new Int32Array(n);
  if (m === 9) return Q.fill(unzz(R.v()));
  const U = getStream(R, n);
  for (let i = 0; i < n; i++) Q[i] = (predict(Q, i, m, pr) + unzz(U[i])) | 0;
  return Q;
}

const ordF = (u) => (u & 0x80000000 ? u ^ 0x7fffffff : u | 0);

function putFloatCol(O, W, pr) {
  const n = W.length,
    F = new Float32Array(W.buffer, W.byteOffset, n),
    Q = new Int32Array(n);
  let ints = true;
  for (let i = 0; i < n; i++) {
    const f = F[i],
      q = f | 0;
    if (q !== f || (q === 0 && W[i] !== 0)) {
      ints = false;
      break;
    }
    Q[i] = q;
  }
  if (ints) {
    O.u8(0);
    putCol(O, Q, pr);
    return;
  }
  const dict = new Map();
  let ok = true;
  const lim = Math.min(4096, Math.max(16, n >> 3));
  for (let i = 0; i < n; i++) {
    let d = dict.get(W[i]);
    if (d === undefined) {
      if (dict.size >= lim) {
        ok = false;
        break;
      }
      d = dict.size;
      dict.set(W[i], d);
    }
    Q[i] = d;
  }
  if (ok) {
    O.u8(1);
    O.v(dict.size);
    const K = new Int32Array(dict.size);
    for (const [w, d] of dict) K[d] = ordF(w);
    putCol(O, K, null);
    putCol(O, Q, pr);
    return;
  }
  for (let i = 0; i < n; i++) Q[i] = ordF(W[i]);
  O.u8(2);
  putCol(O, Q, pr);
}
function getFloatCol(R, W, pr) {
  const m = R.u8(),
    n = W.length;
  if (m === 0) {
    new Float32Array(W.buffer, W.byteOffset, n).set(getCol(R, n, pr));
    return;
  }
  if (m === 1) {
    const K = getCol(R, R.v(), null),
      Q = getCol(R, n, pr);
    for (let i = 0; i < K.length; i++) K[i] = ordF(K[i]);
    for (let i = 0; i < n; i++) W[i] = K[Q[i]];
    return;
  }
  const Q = getCol(R, n, pr);
  for (let i = 0; i < n; i++) W[i] = ordF(Q[i]);
}

function words(A) {
  return new Uint32Array(A.buffer.slice(A.byteOffset, A.byteOffset + A.byteLength));
}

function putExact(O, A, w, pr) {
  const n = (A.length / w) | 0;
  O.v(w);
  if (A instanceof Float64Array) {
    const W = words(A),
      Q = new Int32Array(n);
    for (let c = 0; c < w * 2; c++) {
      for (let i = 0; i < n; i++) Q[i] = W[i * w * 2 + c];
      putCol(O, Q, pr);
    }
    return;
  }
  if (A instanceof Float32Array) {
    const W = words(A),
      Q = new Uint32Array(n);
    for (let c = 0; c < w; c++) {
      for (let i = 0; i < n; i++) Q[i] = W[i * w + c];
      putFloatCol(O, Q, pr);
    }
    return;
  }
  const Q = new Int32Array(n);
  for (let c = 0; c < w; c++) {
    for (let i = 0; i < n; i++) Q[i] = A[i * w + c];
    putCol(O, Q, pr);
  }
}
function getExact(R, A, pr) {
  const w = R.v(),
    n = (A.length / w) | 0;
  if (A instanceof Float64Array) {
    const W = new Uint32Array(A.buffer, A.byteOffset, A.length * 2);
    for (let c = 0; c < w * 2; c++) {
      const Q = getCol(R, n, pr);
      for (let i = 0; i < n; i++) W[i * w * 2 + c] = Q[i];
    }
    return;
  }
  if (A instanceof Float32Array) {
    const W = new Uint32Array(A.buffer, A.byteOffset, A.length),
      C = new Uint32Array(n);
    for (let c = 0; c < w; c++) {
      getFloatCol(R, C, pr);
      for (let i = 0; i < n; i++) W[i * w + c] = C[i];
    }
    return;
  }
  for (let c = 0; c < w; c++) {
    const Q = getCol(R, n, pr);
    for (let i = 0; i < n; i++) A[i * w + c] = Q[i];
  }
}

function range(A, w, c) {
  let lo = Infinity,
    hi = -Infinity,
    ints = true;
  for (let i = c; i < A.length; i += w) {
    const v = A[i];
    if (!Number.isFinite(v)) return null;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    if (ints && v !== Math.floor(v)) ints = false;
  }
  return { lo, hi, ints };
}

function putQuant(O, A, w, plan, pr) {
  const n = A.length / w,
    Q = new Int32Array(n);
  O.v(w);
  for (let c = 0; c < w; c++) {
    const p = plan[c];
    if (!p) {
      O.u8(0);
      const W = new Uint32Array(A.buffer, A.byteOffset, A.length),
        C = new Uint32Array(n);
      for (let i = 0; i < n; i++) C[i] = W[i * w + c];
      putFloatCol(O, C, pr);
      continue;
    }
    const [lo, step] = p;
    O.u8(1);
    O.f64(lo);
    O.f64(step);
    const inv = step > 0 ? 1 / step : 0;
    for (let i = 0; i < n; i++) Q[i] = Math.round((A[i * w + c] - lo) * inv);
    putCol(O, Q, pr);
  }
}
function getQuant(R, A, pr) {
  const w = R.v(),
    n = A.length / w;
  for (let c = 0; c < w; c++) {
    if (R.u8() === 0) {
      const W = new Uint32Array(A.buffer, A.byteOffset, A.length),
        C = new Uint32Array(n);
      getFloatCol(R, C, pr);
      for (let i = 0; i < n; i++) W[i * w + c] = C[i];
      continue;
    }
    const lo = R.f64(),
      step = R.f64(),
      Q = getCol(R, n, pr);
    for (let i = 0; i < n; i++) A[i * w + c] = lo + Q[i] * step;
  }
}

function putNormals(O, N, bits, pr) {
  const n = N.length / 3,
    m = (1 << (bits - 1)) - 1,
    X = new Int32Array(n),
    Y = new Int32Array(n);
  O.u8(bits);
  for (let i = 0; i < n; i++) {
    let x = N[i * 3],
      y = N[i * 3 + 1],
      z = N[i * 3 + 2];
    const s = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z));
    x *= s;
    y *= s;
    if (z < 0) {
      const ox = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1),
        oy = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1);
      x = ox;
      y = oy;
    }
    X[i] = Math.round(x * m);
    Y[i] = Math.round(y * m);
  }
  putCol(O, X, pr);
  putCol(O, Y, pr);
}
function getNormals(R, N, pr) {
  const m = (1 << (R.u8() - 1)) - 1,
    n = N.length / 3,
    X = getCol(R, n, pr),
    Y = getCol(R, n, pr);
  for (let i = 0; i < n; i++) {
    let x = X[i] / m,
      y = Y[i] / m;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) {
      const ox = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1),
        oy = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1);
      x = ox;
      y = oy;
    }
    const l = 1 / Math.sqrt(x * x + y * y + z * z);
    N[i * 3] = x * l;
    N[i * 3 + 1] = y * l;
    N[i * 3 + 2] = z * l;
  }
}

const KIT = 0x31444f4c;
function isKitPack(A) {
  if (!(A instanceof Uint8Array) || A.length < 16) return false;
  const d = new DataView(A.buffer, A.byteOffset, 16);
  return d.getUint32(0, true) === KIT && A.length === 16 + d.getUint32(4, true) * 65 + d.getUint32(8, true) * 4;
}
function putKit(O, A) {
  const W = words(A.subarray(0, 16)),
    count = W[1],
    ni = W[2],
    all = words(A.subarray(0, 16 + count * 64 + ni * 4));
  O.v(count);
  O.v(ni);
  O.u32(W[3]);
  putExact(O, new Float32Array(all.buffer, 16, count * 16), 16, null);
  putIndexAny(O, all.subarray(4 + count * 16));
  putExact(O, A.subarray(16 + count * 64 + ni * 4), 1, null);
}
function getKit(R) {
  const count = R.v(),
    ni = R.v(),
    src = R.u32(),
    out = new Uint8Array(16 + count * 65 + ni * 4);
  new Uint32Array(out.buffer, 0, 4).set([KIT, count, ni, src]);
  getExact(R, new Float32Array(out.buffer, 16, count * 16), null);
  getIndexAny(R, new Uint32Array(out.buffer, 16 + count * 64, ni));
  getExact(R, out.subarray(16 + count * 64 + ni * 4), null);
  return out;
}
function putIndexAny(O, I) {
  let big = false;
  for (let i = 0; i < I.length; i++)
    if (I[i] >= 0x40000000) {
      big = true;
      break;
    }
  O.u8(big ? 1 : 0);
  if (big) putExact(O, I, 1, null);
  else putIndex(O, I);
}
function getIndexAny(R, I) {
  if (R.u8()) getExact(R, I, null);
  else getIndex(R, I);
}

const SHADE = new Set(['ao', 'sun', 'spread', 'rough', 'roughness', 'cavity', 'occlusion', 'variance', 'occ']);
const EXACT = new Set(['wind', 'extra', 'skin', 'bind']);
const typeOf = (A) => {
  for (let i = 0; i < TYPES.length; i++) if (A.constructor === TYPES[i]) return i;
  for (let i = 0; i < TYPES.length; i++) if (A instanceof TYPES[i]) return i;
  return -1;
};
const isIdx = (k, A) =>
  (k === 'index' || k === 'indices') &&
  (A instanceof Uint32Array || A instanceof Uint16Array || A instanceof Int32Array);
const posOf = (o) => {
  const P = o.position || o.positions;
  return P instanceof Float32Array && P.length >= 3 && P.length % 3 === 0 && !(o.stride > 3) && !o.offset ? P : null;
};

function fineEdge(P, I) {
  const nt = I ? (I.length / 3) | 0 : 0;
  if (!nt) return 0;
  const n = Math.min(nt, 4096),
    E = [];
  for (let i = 0; i < n; i++) {
    const t = Math.floor((i * nt) / n) * 3,
      a = I[t] * 3,
      b = I[t + 1] * 3;
    const e = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    if (e > 0) E.push(e);
  }
  if (!E.length) return 0;
  E.sort((x, y) => x - y);
  return E[Math.floor(E.length * 0.1)];
}
function positionPlan(P, I, o) {
  const r = [0, 1, 2].map((c) => range(P, 3, c));
  if (r.some((x) => !x)) return null;
  const ext = Math.max(...r.map((x) => x.hi - x.lo));
  if (!(ext > 0)) return null;
  let step = o.positionStep;
  if (!(step > 0)) {
    if (o.positionBits) step = ext / ((1 << Math.min(24, Math.max(4, o.positionBits))) - 1);
    else {
      const e = fineEdge(P, I);
      step = Math.min(ext / 65535, e > 0 ? e / 16 : Infinity);
      const mag = Math.max(...r.map((x) => Math.max(Math.abs(x.lo), Math.abs(x.hi))));
      step = Math.max(step, ext / (1 << 22), mag * 2 ** -22);
    }
    step = 2 ** Math.floor(Math.log2(step));
  }
  if (ext / step > 2 ** 28) return null;
  return r.map((x) => [Math.floor(x.lo / step) * step, step]);
}
function unitNormals(N) {
  for (let i = 0; i < N.length; i += 3) {
    const l = N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2];
    if (!(l > 0.98 && l < 1.02)) return false;
  }
  return true;
}
function colPlan(A, w, c, bits, unit) {
  const r = range(A, w, c);
  if (!r || r.lo === r.hi) return null;
  if (unit && r.lo >= 0 && r.hi <= 1) return [0, 1 / ((1 << bits) - 1)];
  if (r.ints && !unit) return null;
  return [r.lo, (r.hi - r.lo) / ((1 << bits) - 1)];
}
function guessWidth(A) {
  const n = A.length;
  if (n < 256) return 1;
  const W = A.BYTES_PER_ELEMENT === 4 ? new Int32Array(A.buffer, A.byteOffset, n) : A;
  let best = 1,
    bc = Infinity;
  for (const w of [1, 2, 3, 4, 8, 12, 16, 20]) {
    if (n % w) continue;
    let cost = 0;
    const st = Math.max(1, (n / 2048) | 0);
    for (let i = w; i < n; i += st) cost += 32 - Math.clz32(zz((W[i] - W[i - w]) | 0));
    if (cost < bc * 0.95) {
      bc = cost;
      best = w;
    }
  }
  return best;
}

const T = {
  undef: 0,
  nul: 1,
  no: 2,
  yes: 3,
  int: 4,
  num: 5,
  str: 6,
  arr: 7,
  obj: 8,
  view: 9,
  ref: 10,
  buf: 11,
  map: 12,
  set: 13,
  big: 14,
};
const M = { exact: 0, index: 1, quant: 2, normal: 3, kit: 4, raw: 5, copy: 6, shared: 7, pred: 8 };

export function encode(value, opts = {}) {
  const o = opts || {},
    exact = new Set(o.exact || []),
    more = o.bits || {};
  const ents = [],
    byArr = new Map(),
    byBuf = new Map(),
    seen = new Set(),
    preds = [],
    ctx = new Map();
  const add = (A, k, parent) => {
    if (byArr.has(A)) return;
    const e = { id: 0, A, k, parent };
    ents.push(e);
    byArr.set(A, e);
    const b = A.buffer;
    const l = byBuf.get(b);
    if (l) l.push(e);
    else byBuf.set(b, [e]);
  };
  const walk = (v, k, parent, hint) => {
    if (v === null || typeof v !== 'object') return;
    if (ArrayBuffer.isView(v)) {
      add(v, k, parent);
      return;
    }
    if (v instanceof ArrayBuffer) {
      const l = byBuf.get(v);
      if (l) l.push(null);
      else byBuf.set(v, [null]);
      return;
    }
    if (seen.has(v)) return;
    seen.add(v);
    if (Array.isArray(v) || v instanceof Set) {
      for (const x of v) walk(x, k, parent, hint);
      return;
    }
    if (v instanceof Map) {
      for (const [a, b] of v) {
        walk(a, '', v, hint);
        walk(b, String(a), v, hint);
      }
      return;
    }
    let h = hint;
    const lv =
      v.levels ||
      (Array.isArray(v.groups) ? v.groups.flatMap((g) => (g && g.levels && g.levels[0] ? [g.levels[0]] : [])) : null);
    if (Array.isArray(lv) && lv.length && lv[0])
      h = {
        I: v.levels ? lv[0].index || lv[0].indices : null,
        many: v.levels ? null : lv.map((l) => l.index || l.indices),
        carried: v.carried,
      };
    const P = posOf(v);
    if (P)
      ctx.set(v, {
        P,
        I: v.index || v.indices || (h && h.I) || null,
        many: h && h.many,
        carried: (h && h.carried) || v.carried || null,
        pred: -1,
      });
    for (const key of Object.keys(v)) walk(v[key], key, v, h);
  };
  walk(value, '', null, null);
  const shared = new Map();
  for (const [b, l] of byBuf) {
    if (l.length < 2 && l[0] !== null) continue;
    let over = l.includes(null);
    if (!over) {
      const s = l.filter((e) => e.A.byteLength).sort((x, y) => x.A.byteOffset - y.A.byteOffset);
      let end = 0;
      for (const e of s) {
        if (e.A.byteOffset < end) {
          over = true;
          break;
        }
        end = e.A.byteOffset + e.A.byteLength;
      }
    }
    if (over) {
      shared.set(b, shared.size);
      for (const e of l) if (e) e.shared = shared.get(b);
    }
  }
  const O = new Out(1 << 16);
  O.u32(MAGIC);
  O.v(shared.size);
  for (const [b] of shared) {
    O.v(b.byteLength);
    const l = byBuf.get(b),
      e = l.find((x) => x && x.parent && x.parent.count * 16 === x.A.length && x.A instanceof Float32Array);
    if (b.byteLength % 4 === 0 && b.byteLength) {
      const F = new Float32Array(b);
      O.u8(1);
      putExact(O, F, e && F.length % 16 === 0 ? 16 : guessWidth(F), null);
    } else {
      O.u8(0);
      O.raw(new Uint8Array(b));
    }
  }
  const first = (e) =>
    e.shared !== undefined ||
    !(e.A instanceof Float32Array || e.A instanceof Float64Array) ||
    !ctx.has(e.parent) ||
    !isVert(e);
  const isVert = (e) => {
    const c = ctx.get(e.parent);
    const nv = c.P.length / 3;
    return e.A.length >= nv && e.A.length % nv === 0 && e.A.length / nv <= 16 && !isIdx(e.k, e.A);
  };
  const order = [...ents.filter(first), ...ents.filter((e) => !first(e))];
  order.forEach((e, i) => (e.id = i));
  const idOf = (A) => {
    const e = A && byArr.get(A);
    return e && e.shared === undefined && e.written ? e.id : -1;
  };
  const body = new Out(1 << 16),
    sigs = new Map();
  const predFor = (c) => {
    if (c.pred !== -1) return c.pred;
    let ids = [];
    if (idOf(c.I) >= 0 && isIdx('index', c.I)) ids = [c.I];
    else if (c.many) ids = c.many.filter((I) => idOf(I) >= 0 && isIdx('index', I));
    const cr =
      c.carried &&
      idOf(c.carried.source) >= 0 &&
      !(c.carried.source instanceof Float32Array) &&
      Number.isInteger(c.carried.base) &&
      c.carried.base >= 0
        ? c.carried
        : null;
    if (!ids.length && !cr) {
      c.pred = -2;
      return -2;
    }
    c.pred = preds.length;
    const nv = c.P.length / 3;
    preds.push({
      nv,
      ids: ids.map(idOf),
      cr: cr ? [cr.base, idOf(cr.source)] : null,
      p: predictors(nv, join(ids), cr),
    });
    return c.pred;
  };
  for (const e of order) {
    const { A, k } = e,
      ty = typeOf(A);
    if (e.shared !== undefined) {
      body.u8(M.shared);
      body.u8(ty + 1);
      body.v(e.shared);
      body.v(A.byteOffset);
      body.v(ty < 0 ? A.byteLength : A.length);
      if (ty < 0) body.u8(rawKind(A));
      continue;
    }
    body.u8(255);
    body.u8(ty + 1);
    body.v(ty < 0 ? A.byteLength : A.length);
    e.written = true;
    if (ty < 0 || !A.length) {
      body.u8(M.raw);
      body.u8(ty < 0 ? rawKind(A) : 0);
      body.raw(new Uint8Array(A.buffer, A.byteOffset, A.byteLength));
      continue;
    }
    if (A.byteLength >= 256) {
      const s = sig(A, ty),
        l = sigs.get(s) || [];
      const twin = l.find((x) => sameBytes(x.A, A));
      if (twin) {
        body.u8(M.copy);
        body.v(twin.id);
        continue;
      }
      l.push(e);
      sigs.set(s, l);
    }
    if (isKitPack(A)) {
      body.u8(M.kit);
      putKit(body, A);
      continue;
    }
    if (isIdx(k, A) && !(A instanceof Int32Array)) {
      body.u8(M.index);
      putIndexAny(body, A);
      continue;
    }
    const c = ctx.get(e.parent),
      vert = c && isVert(e),
      w = vert ? A.length / (c.P.length / 3) : guessWidth(A);
    const pid = vert ? predFor(c) : -2,
      pr = pid >= 0 ? preds[pid].p : null;
    body.u8(M.pred);
    body.v(pid >= 0 ? pid + 1 : 0);
    const f32 = A instanceof Float32Array && !o.lossless && !exact.has(k) && !EXACT.has(k);
    if (f32) {
      let plan = null;
      if (vert && A === c.P) plan = positionPlan(A, c.I || (c.many && join(c.many.filter(Boolean))), o);
      else if (vert && (k === 'normal' || k === 'normals') && w === 3) {
        if (unitNormals(A)) {
          body.u8(M.normal);
          putNormals(body, A, Math.min(16, Math.max(6, o.normalBits || 12)), pr);
          continue;
        }
      } else if ((SHADE.has(k) && w <= 4) || (SHADE.has(k) && !vert)) {
        const ww = vert ? w : 1;
        plan = [];
        for (let i = 0; i < ww; i++) plan.push(colPlan(A, ww, i, o.shadeBits || 8, true));
      } else if (vert && k === 'color') {
        plan = [];
        for (let i = 0; i < w; i++) plan.push(colPlan(A, w, i, o.colorBits || 12, true));
      }
      if (vert && !plan && Object.keys(more).some((s) => s === k || s.startsWith(k + '.'))) {
        plan = [];
        for (let i = 0; i < w; i++) {
          const b = more[k + '.' + 'xyzw'[i]] ?? more[k];
          plan.push(b ? colPlan(A, w, i, Math.min(24, b), false) : null);
        }
      }
      if (plan && plan.some(Boolean)) {
        body.u8(M.quant);
        putQuant(body, A, plan.length, plan, pr);
        continue;
      }
    }
    body.u8(M.exact);
    putExact(body, A, w, pr);
  }
  O.v(preds.length);
  for (const p of preds) {
    O.v(p.nv);
    O.v(p.ids.length);
    for (const i of p.ids) O.v(i);
    if (p.cr) {
      O.v(p.cr[1] + 1);
      O.v(p.cr[0]);
    } else O.v(0);
  }
  O.v(order.length);
  O.raw(body.b.subarray(0, body.n));
  const refs = new Map(),
    te = new TextEncoder();
  const str = (s) => {
    O.blob(te.encode(s));
  };
  const put = (v) => {
    switch (typeof v) {
      case 'undefined':
      case 'function':
      case 'symbol':
        O.u8(T.undef);
        return;
      case 'boolean':
        O.u8(v ? T.yes : T.no);
        return;
      case 'number':
        if (Number.isInteger(v) && (v | 0) === v && !Object.is(v, -0)) {
          O.u8(T.int);
          O.v(zz(v));
        } else {
          O.u8(T.num);
          O.f64(v);
        }
        return;
      case 'string':
        O.u8(T.str);
        str(v);
        return;
      case 'bigint':
        O.u8(T.big);
        str(v.toString());
        return;
    }
    if (v === null) {
      O.u8(T.nul);
      return;
    }
    if (ArrayBuffer.isView(v)) {
      O.u8(T.view);
      O.v(byArr.get(v).id);
      return;
    }
    if (v instanceof ArrayBuffer) {
      O.u8(T.buf);
      O.v(shared.get(v));
      return;
    }
    if (refs.has(v)) {
      O.u8(T.ref);
      O.v(refs.get(v));
      return;
    }
    refs.set(v, refs.size);
    if (Array.isArray(v)) {
      O.u8(T.arr);
      O.v(v.length);
      for (let i = 0; i < v.length; i++) put(v[i]);
    } else if (v instanceof Map) {
      O.u8(T.map);
      O.v(v.size);
      for (const [a, b] of v) {
        put(a);
        put(b);
      }
    } else if (v instanceof Set) {
      O.u8(T.set);
      O.v(v.size);
      for (const a of v) put(a);
    } else {
      const ks = Object.keys(v).filter((k) => typeof v[k] !== 'function');
      O.u8(T.obj);
      O.v(ks.length);
      for (const k of ks) {
        str(k);
        put(v[k]);
      }
    }
  };
  put(value);
  return O.done();
}

function join(l) {
  if (l.length === 1) return l[0];
  if (!l.length) return null;
  let n = 0;
  for (const a of l) n += a.length - (a.length % 3);
  const I = new Uint32Array(n);
  n = 0;
  for (const a of l) {
    const m = a.length - (a.length % 3);
    I.set(m === a.length ? a : a.subarray(0, m), n);
    n += m;
  }
  return I;
}
const RAWS = [() => DataView, () => BigInt64Array, () => BigUint64Array, () => globalThis.Float16Array];
function rawKind(A) {
  for (let i = 0; i < RAWS.length; i++) {
    const C = RAWS[i]();
    if (C && A instanceof C) return i;
  }
  return 0;
}
function rawView(kind, buf, off, len) {
  const C = RAWS[kind]() || DataView;
  return C === DataView ? new C(buf, off, len) : new C(buf, off, len / C.BYTES_PER_ELEMENT);
}
function sig(A, ty) {
  const b = new Uint8Array(A.buffer, A.byteOffset, A.byteLength);
  let h = 2166136261 ^ ty;
  const st = Math.max(1, (b.length / 512) | 0);
  for (let i = 0; i < b.length; i += st) h = Math.imul(h ^ b[i], 16777619);
  return b.length + ':' + (h >>> 0);
}
function sameBytes(A, B) {
  if (A.byteLength !== B.byteLength) return false;
  const a = new Uint8Array(A.buffer, A.byteOffset, A.byteLength),
    b = new Uint8Array(B.buffer, B.byteOffset, B.byteLength);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function decode(bytes) {
  const b =
    bytes instanceof Uint8Array
      ? bytes
      : ArrayBuffer.isView(bytes)
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : new Uint8Array(bytes);
  const R = new In(b);
  if (b.length < 4 || R.u32() !== MAGIC) throw new Error('lod store: not an encoded value');
  const bufs = [];
  for (let n = R.v(); n--;) {
    const len = R.v(),
      buf = new ArrayBuffer(len);
    if (R.u8()) getExact(R, new Float32Array(buf), null);
    else new Uint8Array(buf).set(R.raw(len));
    bufs.push(buf);
  }
  const preds = [];
  for (let n = R.v(); n--;) {
    const nv = R.v(),
      ids = [];
    for (let m = R.v(); m--;) ids.push(R.v());
    const c = R.v();
    preds.push({ nv, ids, cr: c ? [R.v(), c - 1] : null, p: null });
  }
  const arrs = [];
  const pred = (i) => {
    const p = preds[i];
    if (!p.p)
      p.p = predictors(p.nv, join(p.ids.map((j) => arrs[j])), p.cr ? { base: p.cr[0], source: arrs[p.cr[1]] } : null);
    return p.p;
  };
  for (let n = R.v(); n--;) {
    let m = R.u8();
    const ty = R.u8() - 1;
    if (m === M.shared) {
      const buf = bufs[R.v()],
        off = R.v(),
        len = R.v();
      arrs.push(ty < 0 ? rawView(R.u8(), buf, off, len) : new TYPES[ty](buf, off, len));
      continue;
    }
    const len = R.v();
    m = R.u8();
    let pr = null;
    if (m === M.pred) {
      const p = R.v();
      pr = p ? pred(p - 1) : null;
      m = R.u8();
    }
    let A;
    if (m === M.raw) {
      const kind = R.u8(),
        C = ty < 0 ? RAWS[kind]() || DataView : TYPES[ty],
        bl = ty < 0 ? len : len * C.BYTES_PER_ELEMENT,
        buf = new ArrayBuffer(bl);
      new Uint8Array(buf).set(R.raw(bl));
      A = new C(buf);
    } else if (m === M.copy) {
      const S = arrs[R.v()];
      A = new TYPES[ty](S.buffer.slice(S.byteOffset, S.byteOffset + S.byteLength));
    } else if (m === M.kit) A = getKit(R);
    else {
      A = new TYPES[ty](len);
      if (m === M.index) getIndexAny(R, A);
      else if (m === M.quant) getQuant(R, A, pr);
      else if (m === M.normal) getNormals(R, A, pr);
      else if (m === M.exact) getExact(R, A, pr);
      else throw new Error('lod store: unknown coding');
    }
    arrs.push(A);
  }
  const refs = [],
    td = new TextDecoder('utf-8', { ignoreBOM: true }),
    str = () => td.decode(R.blob());
  const get = () => {
    const t = R.u8();
    switch (t) {
      case T.undef:
        return undefined;
      case T.nul:
        return null;
      case T.no:
        return false;
      case T.yes:
        return true;
      case T.int:
        return unzz(R.v());
      case T.num:
        return R.f64();
      case T.str:
        return str();
      case T.big:
        return BigInt(str());
      case T.view:
        return arrs[R.v()];
      case T.buf:
        return bufs[R.v()];
      case T.ref:
        return refs[R.v()];
      case T.arr: {
        const a = [];
        refs.push(a);
        for (let n = R.v(); n--;) a.push(get());
        return a;
      }
      case T.map: {
        const a = new Map();
        refs.push(a);
        for (let n = R.v(); n--;) {
          const k = get();
          a.set(k, get());
        }
        return a;
      }
      case T.set: {
        const a = new Set();
        refs.push(a);
        for (let n = R.v(); n--;) a.add(get());
        return a;
      }
      case T.obj: {
        const a = {};
        refs.push(a);
        for (let n = R.v(); n--;) {
          const k = str(),
            v = get();
          if (k === '__proto__')
            Object.defineProperty(a, k, { value: v, enumerable: true, writable: true, configurable: true });
          else a[k] = v;
        }
        return a;
      }
    }
    throw new Error('lod store: unknown tag ' + t);
  };
  return get();
}
