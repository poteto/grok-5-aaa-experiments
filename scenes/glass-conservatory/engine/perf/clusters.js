import { buildLods } from './simplify.js';

export const LEVEL_ERR = [0.0015, 0.003, 0.006, 0.012];
export const NL = LEVEL_ERR.length + 1;
export const BOX = 8;
export const F_SOLID = 1;
export const F_LINK = 2;

function morton(x, y, z) {
  const sp = (v) => {
    v &= 1023;
    v = (v | (v << 16)) & 0x030000ff;
    v = (v | (v << 8)) & 0x0300f00f;
    v = (v | (v << 4)) & 0x030c30c3;
    return (v | (v << 2)) & 0x09249249;
  };
  return (sp(x) | (sp(y) << 1) | (sp(z) << 2)) >>> 0;
}

export function componentsOf(g, weld = true) {
  const I = g.index,
    nv = g.position.length / 3,
    U = new Uint32Array(g.position.buffer, g.position.byteOffset, nv * 3);
  const up = new Int32Array(nv);
  for (let i = 0; i < nv; i++) up[i] = i;
  const find = (a) => {
    while (up[a] !== a) {
      up[a] = up[up[a]];
      a = up[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]),
      b = find(I[t + 1]);
    if (a !== b) up[b] = a;
    const c = find(I[t + 2]);
    if (a !== c) up[c] = a;
  }
  if (!weld) {
    for (let i = 0; i < nv; i++) up[i] = find(i);
    return up;
  }
  let cap = 16;
  while (cap < nv * 2) cap *= 2;
  const H = new Int32Array(cap).fill(-1),
    mask = cap - 1,
    V = g.position;
  const bits = (i) => (V[i] === 0 ? 0 : U[i]);
  for (let i = 0; i < nv; i++) {
    const x = bits(i * 3),
      y = bits(i * 3 + 1),
      z = bits(i * 3 + 2);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const j = H[h];
      if (j < 0) {
        H[h] = i;
        break;
      }
      if (V[j * 3] === V[i * 3] && V[j * 3 + 1] === V[i * 3 + 1] && V[j * 3 + 2] === V[i * 3 + 2]) {
        const a = find(i),
          b = find(j);
        if (a !== b) up[a] = b;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  for (let i = 0; i < nv; i++) up[i] = find(i);
  return up;
}

let HELD = null;

export function holdStamps() {
  if (HELD) return () => {};
  HELD = new Map();
  return () => {
    HELD = null;
  };
}
export function stamp(A) {
  if (!HELD) return stamp0(A);
  let h = HELD.get(A);
  if (h === undefined) HELD.set(A, (h = stamp0(A)));
  return h;
}
function stamp0(A) {
  const U = A instanceof Uint32Array ? A : new Uint32Array(A.buffer, A.byteOffset, A.length),
    n = U.length;
  let a = n | 0,
    b = 0x9e3779b9 | 0,
    c = 0x85ebca6b | 0,
    d = 0xc2b2ae35 | 0,
    i = 0;
  for (; i + 7 < n; i += 8) {
    a = Math.imul(a ^ U[i], 0x01000193);
    b = Math.imul(b ^ U[i + 1], 0x01000193);
    c = Math.imul(c ^ U[i + 2], 0x01000193);
    d = Math.imul(d ^ U[i + 3], 0x01000193);
    a = Math.imul(a ^ U[i + 4], 0x01000193);
    b = Math.imul(b ^ U[i + 5], 0x01000193);
    c = Math.imul(c ^ U[i + 6], 0x01000193);
    d = Math.imul(d ^ U[i + 7], 0x01000193);
  }
  for (; i + 3 < n; i += 4) {
    a = Math.imul(a ^ U[i], 0x01000193);
    b = Math.imul(b ^ U[i + 1], 0x01000193);
    c = Math.imul(c ^ U[i + 2], 0x01000193);
    d = Math.imul(d ^ U[i + 3], 0x01000193);
  }
  for (; i < n; i++) a = Math.imul(a ^ U[i], 0x01000193);
  return (Math.imul(a ^ (b >>> 7), 0x2c1b3c6d) ^ Math.imul(c ^ (d >>> 11), 0x297a2d39) ^ d) >>> 0;
}
const hashable = (g) => g.position instanceof Float32Array && g.index instanceof Uint32Array;
export function indexStamp(g) {
  return stamp(g.index instanceof Uint32Array ? g.index : Uint32Array.from(g.index));
}
export function signature(g) {
  const P = g.position,
    I = g.index;
  if (P instanceof Float32Array) return indexStamp(g) * 2097152 + (stamp(P) & 0x1fffff);
  let h = P.length * 31 + I.length;
  for (let i = 0; i < P.length; i += Math.max(1, (P.length / 257) | 0)) h = (h * 1.000123 + P[i]) % 1e9;
  for (let i = 0; i < I.length; i += Math.max(1, (I.length / 257) | 0)) h = (h * 33 + I[i]) % 1e9;
  return h;
}

export function signed(sig, g) {
  const P = g.position;
  if (!(P instanceof Float32Array)) return sig === signature(g);
  const i = indexStamp(g);
  if (Math.floor(sig / 2097152) !== i) return false;
  return sig === i * 2097152 + (stamp(P) & 0x1fffff);
}

export function clusterStamp(U, I, s, n) {
  let h = 0x811c9dc5 | 0;
  for (let i = s, e = s + n; i < e; i++) {
    const v = I[i] * 3;
    h = Math.imul(h ^ U[v], 0x01000193) ^ U[v + 1];
    h = Math.imul(h ^ U[v + 2], 0x01000193);
  }
  return h >>> 0;
}

export function buildClusters(g, bb, { per = 96, whole = false, lod = true, hard = false } = {}) {
  const I = g.index,
    V = g.position,
    W = g.wind,
    nt = I.length / 3,
    nv = V.length / 3;
  let levels = [I, I, I, I, I];
  if (lod && nt >= 24 && g.normal) {
    try {
      levels = [I, ...buildLods(g, { errors: LEVEL_ERR, hard }).map((l) => l.index)];
    } catch (e) {
      levels = [I, I, I, I, I];
    }
  }
  levels = levels.map((l, i) => (l.length > I.length ? I : l));
  const vc = new Int32Array(nv).fill(-1);
  const order = [];
  const flags = [],
    link = [];
  if (whole) {
    vc.fill(0);
    const a = new Uint32Array(nt);
    for (let t = 0; t < nt; t++) a[t] = t;
    order.push(a);
    flags.push(0);
    link.push(0);
  } else {
    const comp = componentsOf(g);
    let own = null;
    const cnt = new Int32Array(nv);
    for (let t = 0; t < nt; t++) cnt[comp[I[t * 3]]]++;
    const ext = Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]) || 1,
      s = 1023 / ext;
    const key = (v) =>
      morton(
        ((V[v * 3] - bb.min[0]) * s) | 0,
        ((V[v * 3 + 1] - bb.min[1]) * s) | 0,
        ((V[v * 3 + 2] - bb.min[2]) * s) | 0,
      );
    const start = new Int32Array(nv);
    let acc = 0;
    const ids = [];
    for (let t = 0; t < nt; t++) {
      const c = comp[I[t * 3]];
      if (cnt[c] > 0) {
        start[c] = acc;
        acc += cnt[c];
        ids.push(c);
        cnt[c] = -cnt[c];
      }
    }
    const fill = start.slice(),
      tris = new Uint32Array(nt);
    for (let t = 0; t < nt; t++) tris[fill[comp[I[t * 3]]]++] = t;
    const sorted = (A, kf) => {
      const K = Uint32Array.from(A, kf);
      return Uint32Array.from(A.keys()).sort((p, q) => K[p] - K[q] || p - q);
    };
    let cur = [],
      used = 0;
    const flush = () => {
      if (!used) return;
      const a = new Uint32Array(used);
      let w = 0;
      for (const c of cur) {
        a.set(tris.subarray(start[c], fill[c]), w);
        w += -cnt[c];
      }
      link.push(order.length);
      order.push(a);
      flags.push(0);
      cur = [];
      used = 0;
    };
    for (const i of sorted(ids, (c) => key(I[tris[start[c]] * 3]))) {
      const c = ids[i],
        n = -cnt[c];
      if (n <= per * 3) {
        if (used && used + n > per) flush();
        cur.push(c);
        used += n;
        continue;
      }
      flush();
      own ||= componentsOf(g, false);
      const sub = tris.subarray(start[c], fill[c]),
        k0 = order.length,
        pieces = new Map();
      for (const t of sub) {
        const o = own[I[t * 3]];
        let L = pieces.get(o);
        if (!L) pieces.set(o, (L = []));
        L.push(t);
      }
      const big = pieces.size > 1 ? per * 2 : per * 4;
      let acc2 = [];
      const put = (L, f) => {
        order.push(Uint32Array.from(L));
        flags.push(f | F_LINK);
        link.push(k0);
      };
      const P = [...pieces.values()];
      for (const j of sorted(P, (L) => key(I[L[0] * 3]))) {
        const L = P[j];
        if (L.length > big * 2) {
          const Q = sorted(L, (t) => key(I[t * 3])).map((x) => L[x]);
          for (let k = 0; k < Q.length; k += big) put(Q.subarray(k, k + big), F_SOLID);
          continue;
        }
        if (acc2.length && acc2.length + L.length > big) {
          put(acc2, 0);
          acc2 = [];
        }
        for (const t of L) acc2.push(t);
      }
      if (acc2.length) put(acc2, 0);
    }
    flush();
  }
  const nC = order.length,
    ranges = new Uint32Array(nC * NL * 2),
    boxes = new Float32Array(nC * BOX);
  for (let c = 0; c < nC; c++) {
    const T = order[c];
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity,
      sw = 0;
    for (let i = 0; i < T.length; i++)
      for (let j = 0; j < 3; j++) {
        const v = I[T[i] * 3 + j];
        vc[v] = c;
        const x = V[v * 3],
          y = V[v * 3 + 1],
          z = V[v * 3 + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
        if (W && W[v * 4] > sw) sw = W[v * 4];
      }
    boxes.set(
      [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, sw * sw, flags[c]],
      c * BOX,
    );
    ranges[c * NL * 2 + 1] = T.length * 3;
  }
  const per_ = [null];
  for (let L = 1; L < NL; L++) {
    const A = levels[L];
    if (A === levels[L - 1]) {
      per_.push(per_[L - 1]);
      for (let c = 0; c < nC; c++) ranges[(c * NL + L) * 2 + 1] = ranges[(c * NL + L - 1) * 2 + 1];
      continue;
    }
    const n = new Int32Array(nC),
      own = (t) => {
        let c = vc[A[t]];
        for (let j = 1; j < 3; j++) {
          const d = vc[A[t + j]];
          if (d >= 0 && (c < 0 || d < c)) c = d;
        }
        return c;
      };
    for (let t = 0; t < A.length; t += 3) {
      const c = own(t);
      if (c >= 0) n[c] += 3;
    }
    const off = new Int32Array(nC);
    let o = 0;
    for (let c = 0; c < nC; c++) {
      off[c] = o;
      o += n[c];
      ranges[(c * NL + L) * 2 + 1] = n[c];
    }
    const out = new Uint32Array(o),
      f = off.slice();
    for (let t = 0; t < A.length; t += 3) {
      const c = own(t);
      if (c < 0) continue;
      const q = f[c];
      f[c] += 3;
      out[q] = A[t];
      out[q + 1] = A[t + 1];
      out[q + 2] = A[t + 2];
    }
    per_.push({ out, off, n });
  }
  for (let L = 1; L < NL; L++) {
    const A = levels[L];
    if (A === levels[L - 1]) continue;
    for (let t = 0; t < A.length; t += 3) {
      const a = vc[A[t]],
        b = vc[A[t + 1]],
        c = vc[A[t + 2]];
      if ((a !== b || a !== c) && a >= 0 && b >= 0 && c >= 0)
        for (const k of [a, b, c]) {
          flags[k] |= F_SOLID;
          boxes[k * BOX + 7] = flags[k];
        }
    }
  }
  for (let L = NL - 1; L >= 1; L--) {
    const P = per_[L];
    if (!P) break;
    if (P === per_[L + 1]) continue;
    for (let c = 0; c < nC; c++) {
      if (!flags[c]) continue;
      const k = c * BOX;
      let lo = [0, 1, 2].map((a) => boxes[k + a] - boxes[k + 3 + a]),
        hi = [0, 1, 2].map((a) => boxes[k + a] + boxes[k + 3 + a]);
      for (let j = P.off[c]; j < P.off[c] + P.n[c]; j++) {
        const v = P.out[j];
        if (vc[v] === c) continue;
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], V[v * 3 + a]);
          hi[a] = Math.max(hi[a], V[v * 3 + a]);
        }
      }
      for (let a = 0; a < 3; a++) {
        boxes[k + a] = (lo[a] + hi[a]) / 2;
        boxes[k + 3 + a] = (hi[a] - lo[a]) / 2;
      }
    }
  }
  let total = I.length;
  const keep = new Uint8Array(nC * NL);
  for (let c = 0; c < nC; c++) {
    let last = ranges[c * NL * 2 + 1];
    for (let L = 1; L < NL; L++) {
      const n = ranges[(c * NL + L) * 2 + 1];
      if (per_[L] && per_[L] !== per_[L - 1] && (flags[c] || n < last * 0.9)) {
        keep[c * NL + L] = 1;
        total += n;
        last = n;
      }
    }
  }
  const index = new Uint32Array(total);
  let w = 0;
  for (let c = 0; c < nC; c++) {
    const T = order[c];
    ranges[c * NL * 2] = w;
    for (let i = 0; i < T.length; i++) {
      const t = T[i] * 3;
      index[w++] = I[t];
      index[w++] = I[t + 1];
      index[w++] = I[t + 2];
    }
  }
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < nC; c++) {
      const k = (c * NL + L) * 2;
      if (!keep[c * NL + L]) {
        ranges[k] = ranges[k - 2];
        ranges[k + 1] = ranges[k - 1];
        continue;
      }
      const P = per_[L];
      index.set(P.out.subarray(P.off[c], P.off[c] + P.n[c]), w);
      ranges[k] = w;
      w += P.n[c];
    }
  const K = { index, ranges, boxes, link: Uint32Array.from(link), n: nC, count0: I.length, whole, sig: signature(g) };
  if (!whole && hashable(g)) {
    const U = new Uint32Array(V.buffer, V.byteOffset, V.length),
      cs = new Uint32Array(nC);
    for (let c = 0; c < nC; c++) cs[c] = clusterStamp(U, index, ranges[c * NL * 2], ranges[c * NL * 2 + 1]);
    Object.assign(K, { nv, cstamp: cs, istamp: indexStamp(g) });
  }
  return K;
}
