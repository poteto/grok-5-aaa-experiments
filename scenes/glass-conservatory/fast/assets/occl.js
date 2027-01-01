export const ONE = 256;
const HALF = 128;
export const entry = (v) => {
  v = (v + HALF) >> 8;
  return v < 0 ? 0 : v > 2048 ? 2048 : v;
};
export const SHARED = 0,
  NONE = 1,
  SMOOTH = 2;

class In {
  constructor(b, n = 0) {
    this.b = b;
    this.n = n;
  }
  v() {
    const b = this.b;
    let c = b[this.n++];
    if (c < 128) return c;
    let x = c & 127,
      s = 7;
    do {
      c = b[this.n++];
      x |= (c & 127) << s;
      s += 7;
    } while (c & 128);
    return x >>> 0;
  }
  z() {
    const x = this.v();
    return (x >>> 1) ^ -(x & 1);
  }
}

export const RUNS = 0,
  FIRST = 1,
  PICK = 2,
  STEPS = 3,
  CLASS = 4,
  ODD = 5,
  NSTREAMS = 6;

export function open(bytes, at) {
  const r = new In(bytes, at),
    len = [],
    S = [],
    tabs = [];
  for (let i = 0; i < NSTREAMS; i++) len.push(r.v());
  for (let n = r.v(); n > 0; n--) {
    const T = new Int32Array(1026);
    for (let i = 0, p = 0; i < 1026; i++) T[i] = p += r.z();
    tabs.push(T);
  }
  for (const l of len) {
    S.push(new In(bytes.subarray(r.n, r.n + l)));
    r.n += l;
  }
  if (r.n > bytes.length) throw new Error('short');
  return { S, tabs, end: r.n };
}

export const start = (T, o, a) => T[o + (((a > 0 ? (a < 1 ? a : 1) : 0) * 512 + 0.5) | 0)];

function fill(S, C, T, e0, e1, V, nv) {
  const R = S[RUNS],
    A = S[FIRST],
    Q = S[PICK],
    D = S[STEPS],
    L = S[CLASS],
    qb = Q.b;
  let qn = Q.n,
    last = 0,
    o = 0,
    E = e0,
    flips = L.v(),
    wait = flips ? L.v() : -1;
  for (let i = 0; i < nv; wait--) {
    if (wait === 0) {
      o = 513 - o;
      E = o ? e1 : e0;
      wait = --flips ? L.v() : -1;
    }
    const code = R.v(),
      e = i + ((code / 3) | 0) + 1,
      kind = code % 3;
    if (e > nv) throw new Error('run');
    if (kind === NONE) {
      for (; i < e; i++) V[i] = E[entry(start(T, o, C[i * 4 + 3]))];
      continue;
    }
    if (kind === SMOOTH) {
      for (; i < e; i++) {
        const b = start(T, o, C[i * 4 + 3]),
          x = entry(b + last) + D.z();
        V[i] = E[x];
        last = x * ONE - b;
      }
      continue;
    }
    let b = start(T, o, C[i * 4 + 3]),
      x = entry(b + last) + A.z(),
      v = E[x];
    V[i++] = v;
    let lo = x * ONE - HALF - b,
      hi = lo + ONE - 1;
    for (; i < e; i++) {
      const d = start(T, o, C[i * 4 + 3]);
      if (d !== b) {
        b = d;
        x = entry(b + lo);
        const y = entry(b + hi);
        if (x !== y) {
          const mid = entry(b + ((lo + hi) >> 1));
          if (y === x + 1) x = qb[qn++] ? (mid === x ? y : x) : mid;
          else x = mid + A.z();
          const l = x * ONE - HALF - b,
            h = l + ONE - 1;
          if (l > lo) lo = l;
          if (h < hi) hi = h;
        }
        v = E[x];
      }
      V[i] = v;
    }
    last = (lo + hi) >> 1;
  }
  if (qn > qb.length) throw new Error('short');
  Q.n = qn;
}

export function expand(K, ri, C, enc, V) {
  fill(K.S, C, K.tabs[ri], enc[0], enc[1], V, V.length);
  const O = K.S[ODD];
  for (let c = O.v(), i = 0; c > 0; c--) {
    i += O.v();
    const x = O.v();
    V[i] = enc[x >> 12][x & 4095];
  }
}
