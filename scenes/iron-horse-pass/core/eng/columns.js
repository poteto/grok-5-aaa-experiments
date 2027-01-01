//
//
import { unpack } from '../util.js';

export const OUT = {
  f32: Float32Array,
  u32: Uint32Array,
  i32: Int32Array,
  u16: Uint16Array,
  i16: Int16Array,
  u8: Uint8Array,
  i8: Int8Array,
};

//
export function zigIn(b, n, planes) {
  const o = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let z = b[i];
    for (let p = 1; p < planes; p++) z |= b[p * n + i] << (p * 8);
    o[i] = (z >>> 1) ^ -(z & 1);
  }
  return o;
}

//
export function parents(idx, n) {
  const P = new Int32Array(n).fill(-1);
  for (let t = 0; t + 2 < idx.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const v = idx[t + e];
      if (P[v] >= 0 || v >= n) continue;
      let a = idx[t + ((e + 1) % 3)],
        b = idx[t + ((e + 2) % 3)];
      if (a >= v) a = -1;
      if (b >= v) b = -1;
      P[v] = Math.max(a, b);
    }
  return P;
}

//
export function predict(q, i, k, c, pred, P) {
  const j = i * k + c;
  if (pred === 0) return 0;
  if (pred === 'm') {
    const p = P[i];
    return p >= 0 ? q[p * k + c] : i ? q[j - k] : 0;
  }
  if (i === 0) return 0;
  if (pred === 1) return q[j - k];
  if (pred === 2) return i > 1 ? 2 * q[j - k] - q[j - 2 * k] : q[j - k];
  const d = pred;
  return i >= d ? q[j - d * k] : q[j - k];
}

export function indicesIn(r) {
  const o = new Uint32Array(r.length);
  let hw = 0;
  for (let i = 0; i < r.length; i++) {
    const v = hw - r[i];
    o[i] = v;
    if (v >= hw) hw = v + 1;
  }
  return o;
}

/*bk:*/ //
function zigFast(b, n, planes) {
  const o = new Int32Array(n);
  if (planes === 1) {
    for (let i = 0; i < n; i++) {
      const z = b[i];
      o[i] = (z >>> 1) ^ -(z & 1);
    }
  } else if (planes === 2) {
    for (let i = 0; i < n; i++) {
      const z = b[i] | (b[n + i] << 8);
      o[i] = (z >>> 1) ^ -(z & 1);
    }
  } else if (planes === 3) {
    const m = 2 * n;
    for (let i = 0; i < n; i++) {
      const z = b[i] | (b[n + i] << 8) | (b[m + i] << 16);
      o[i] = (z >>> 1) ^ -(z & 1);
    }
  } else return zigIn(b, n, planes);
  return o;
}
//
function undo(r, at, n, pred, P) {
  if (pred === 0 || !n) return;
  const e = at + n;
  if (pred === 1) {
    let v = r[at];
    for (let i = at + 1; i < e; i++) r[i] = v = (v + r[i]) | 0;
  } else if (pred === 2) {
    if (n < 2) return;
    let a = r[at],
      v = (r[at + 1] = (a + r[at + 1]) | 0);
    for (let i = at + 2; i < e; i++) {
      const w = (2 * v - a + r[i]) | 0;
      r[i] = w;
      a = v;
      v = w;
    }
  } else if (pred === 'm') {
    for (let i = 0; i < n; i++) {
      const p = P[i];
      if (p >= 0) r[at + i] = (r[at + p] + r[at + i]) | 0;
      else if (i) r[at + i] = (r[at + i - 1] + r[at + i]) | 0;
    }
  } else {
    const d = pred;
    for (let i = 1; i < n; i++) r[at + i] = (r[at + i - (i >= d ? d : 1)] + r[at + i]) | 0;
  }
}
function putF(d, r, at, n, k, c, base, s) {
  for (let i = 0, j = c; i < n; i++, j += k) d[j] = base + r[at + i] * s;
}
function putI(d, r, at, n, k, c) {
  if (k === 1) {
    d.set(r.subarray(at, at + n));
    return;
  }
  for (let i = 0, j = c; i < n; i++, j += k) d[j] = r[at + i];
}
//
const colsOff = (q) => q.get('brisk.cols') === '0' || q.get('brisk') === '0';
let colsOn = !(typeof location !== 'undefined' && colsOff(new URLSearchParams(location.search || '')));
readColumns.for = (q) => {
  colsOn = !colsOff(q);
  return readColumns;
};
const colsOk = (h, b) =>
  colsOn &&
  b instanceof Uint8Array &&
  b.length >= h.n * h.k * h.p &&
  Number.isInteger(h.p) &&
  h.p >= 1 &&
  h.p <= 4 &&
  (h.idx || (OUT[h.t] && (h.pred === 'm' || (Number.isInteger(h.pred) && h.pred >= 0))));
function colsFast(h, b, n, k, P) {
  const r = zigFast(b, n * k, h.p),
    d = new OUT[h.t](n * k),
    fl = h.t === 'f32';
  for (let c = 0; c < k; c++) {
    undo(r, c * n, n, h.pred, P);
    if (fl) putF(d, r, c * n, n, k, c, h.o[c], h.s[c]);
    else putI(d, r, c * n, n, k, c);
  }
  return d;
}
/*kb*/ export function readColumns(buf) {
  const C = unpack(buf),
    M = C.__cols;
  if (!M) throw new Error('not a columns file');
  const o = { ...(C.__meta || {}) },
    par = new Map();
  /*bk:*/ if (typeof window !== 'undefined') {
    const S = ((globalThis.__briskStats ||= {}).cols ||= { on: colsOn ? 1 : 0, n: 0 });
    if (colsOn) S.n++;
  } /*kb*/
  for (const [name, h] of M) {
    const b = C[name];
    if (h.raw) {
      o[name] = b;
      continue;
    }
    /*bk:const%20n%20%3D%20h.n%2C%20k%20%3D%20h.k%2C%20r%20%3D%20zigIn(b%2C%20n%20%2A%20k%2C%20h.p)%3B*/ const n = h.n,
      k = h.k,
      quick = colsOk(h, b),
      r = quick ? (h.idx ? zigFast(b, n * k, h.p) : null) : zigIn(b, n * k, h.p); /*kb*/
    if (h.idx) {
      o[name] = indicesIn(r);
      continue;
    }
    let P = null;
    if (h.pred === 'm') {
      const key = h.mesh + '/' + n;
      P = par.get(key) || parents(o[h.mesh], n);
      par.set(key, P);
    }
    /*bk:*/ if (quick) {
      o[name] = colsFast(h, b, n, k, P);
      continue;
    }
    /*kb*/ const q = new Int32Array(n * k),
      d = new OUT[h.t](n * k);
    for (let c = 0; c < k; c++) {
      const base = h.o[c],
        s = h.s[c];
      for (let i = 0; i < n; i++) {
        const j = i * k + c,
          v = (predict(q, i, k, c, h.pred, P) + r[c * n + i]) | 0;
        q[j] = v;
        d[j] = h.t === 'f32' ? base + v * s : v;
      }
    }
    o[name] = d;
  }
  return o;
}
