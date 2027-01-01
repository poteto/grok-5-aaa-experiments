import { fastPackOn, fastVarying, dropPack } from '../spd/load/pack.js';

export const CSTRIDE = 40;
const CW = CSTRIDE / 4;
const f32 = Math.fround;
const bitsOf = (A) => new Uint32Array(A.buffer, A.byteOffset, A.length);

let HT = new Int32Array(1 << 10),
  TAB = new Uint32Array(1 << 12),
  IX = [new Uint32Array(1 << 10), new Uint32Array(1 << 10)],
  scratch = null;

function palette(U, nv, limit, idx, T) {
  let cap = 64;
  while (cap < Math.min(limit, nv) * 1.5) cap *= 2;
  if (HT.length < cap) HT = new Int32Array(cap);
  else HT.fill(0, 0, cap);
  const H = HT,
    mask = cap - 1;
  let n = 0,
    last = 0,
    a0 = ~U[0],
    b0 = 0,
    c0 = 0,
    d0 = 0;
  for (let i = 0, q = 0; i < nv; i++, q += 4) {
    const a = U[q],
      b = U[q + 1],
      c = U[q + 2],
      d = U[q + 3];
    if (a !== a0 || c !== c0 || b !== b0 || d !== d0) {
      a0 = a;
      b0 = b;
      c0 = c;
      d0 = d;
      let h = Math.imul(a ^ Math.imul(b, 0x2c1b3c6d) ^ Math.imul(c, 0x297a2d39) ^ Math.imul(d, 0x1b873593), 0x9e3779b1);
      h = (h >>> 8) & mask;
      for (;;) {
        const j = H[h];
        if (j === 0) {
          if (n >= limit) return -1;
          H[h] = n + 1;
          const k = n * 4;
          T[k] = a;
          T[k + 1] = b;
          T[k + 2] = c;
          T[k + 3] = d;
          last = n++;
          break;
        }
        const k = (j - 1) * 4;
        if (T[k] === a && T[k + 1] === b && T[k + 2] === c && T[k + 3] === d) {
          last = j - 1;
          break;
        }
        h = (h + 1) & mask;
      }
    }
    idx[i] = last;
  }
  return n;
}

export function dropScratch() {
  dropPack();
  scratch = null;
  HT = new Int32Array(1 << 10);
  TAB = new Uint32Array(1 << 12);
  IX = [new Uint32Array(1 << 10), new Uint32Array(1 << 10)];
}

const NEED = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

export function compact(g, { maxTable = 0xffffff } = {}) {
  const P = g.position,
    N = g.normal,
    C = g.color,
    T = g.uv,
    nv = P.length / 3;
  if (!nv || !g.index) return null;
  for (const [k, s] of NEED) {
    const a = g[k];
    if (a ? !(a instanceof Float32Array) || a.length < nv * s : s === 3) return null;
  }
  if (C) {
    let lo = 0,
      hi = 0;
    for (let i = 0; i < nv * 4; i++) {
      const v = C[i];
      if (v < lo) lo = v;
      else if (v > hi) hi = v;
    }
    if (lo < 0 || hi > 1) return null;
  }
  let nm = 0;
  for (let i = 0; i < nv * 3; i++) {
    const v = Math.abs(N[i]);
    if (v > nm) nm = v;
  }
  if (nm > 1e4) return null;
  const ns = nm > 1 ? f32(nm * 1.0001) : 1,
    nk = 32767 / ns;
  const lim = Math.min(0xffffff, maxTable, Math.max(16, nv));
  if (IX[0].length < nv) IX = [new Uint32Array(nv), new Uint32Array(nv)];
  if (TAB.length < lim * 8) TAB = new Uint32Array(lim * 8);
  const WX = IX[0],
    EX = IX[1],
    TB = TAB;
  let wn = 1,
    en = 1;
  if (g.wind) {
    wn = palette(bitsOf(g.wind), nv, lim, WX, TB);
    if (wn < 0) return null;
  } else {
    TB.fill(0, 0, 4);
    WX.fill(0, 0, nv);
  }
  const ET = TB.subarray(wn * 4);
  if (g.extra) {
    en = palette(bitsOf(g.extra), nv, lim, EX, ET);
    if (en < 0) return null;
  } else {
    ET.fill(0, 0, 4);
    EX.fill(0, 0, nv);
  }
  const recs = Math.ceil((wn + en) / 4) + 1,
    tail = new Uint32Array(recs * 16),
    h = (recs - 1) * 16;
  tail.set(TB.subarray(0, (wn + en) * 4));
  new Float32Array(tail.buffer).set([ns, recs * 4, recs * 4 - wn, 0], h);
  const len = nv * CW;
  if (!scratch || scratch.byteLength < len * 4) scratch = new ArrayBuffer(len * 4);
  const data = new Uint32Array(scratch, 0, len),
    PU = bitsOf(P),
    TU = T ? bitsOf(T) : null;
  for (let i = 0, o = 0, a = 0; i < nv; i++, o += CW, a += 3) {
    data[o] = PU[a];
    data[o + 1] = PU[a + 1];
    data[o + 2] = PU[a + 2];
    const w = WX[i],
      e = EX[i];
    data[o + 3] = (Math.round(N[a] * nk) & 0xffff) | (Math.round(N[a + 1] * nk) << 16);
    data[o + 4] = (Math.round(N[a + 2] * nk) & 0xffff) | ((w >>> 16) << 16) | ((e >>> 16) << 24);
    if (TU) {
      data[o + 5] = TU[i * 2];
      data[o + 6] = TU[i * 2 + 1];
    } else {
      data[o + 5] = 0;
      data[o + 6] = 0;
    }
    data[o + 9] = (w & 0xffff) | (e << 16);
  }
  if (C)
    for (let i = 0, o = 7; i < nv * 4; i += 4, o += CW) {
      data[o] = (C[i] * 65535 + 0.5) | 0 | (((C[i + 1] * 65535 + 0.5) | 0) << 16);
      data[o + 1] = (C[i + 2] * 65535 + 0.5) | 0 | (((C[i + 3] * 65535 + 0.5) | 0) << 16);
    }
  else
    for (let o = 7; o < len; o += CW) {
      data[o] = 0xffffffff;
      data[o + 1] = 0xffffffff;
    }
  return { data, tail };
}

export function varyingExtra(E, I) {
  if (fastPackOn) return fastVarying(E, I);
  let mask = 0;
  if (!E) return 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 4,
      b = I[t + 1] * 4,
      c = I[t + 2] * 4;
    for (let k = 0; k < 4; k++) {
      const v = E[a + k];
      if (v !== E[b + k] || v !== E[c + k]) mask |= 1 << k;
    }
  }
  return mask;
}
