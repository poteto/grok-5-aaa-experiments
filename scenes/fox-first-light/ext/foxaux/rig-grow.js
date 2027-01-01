import { normals } from '../../modules/creature/keyed/meshutil.js';

const MESH = { pos: 3, nrm: 3, boneIdx: 4, boneW: 4, mat: 4, color: 3, blink: 3, comb: 3, breathe: 1 };
const grow = (A, len, fill = 0) => {
  if (A.length >= len) return A;
  const B = new A.constructor(len);
  if (fill) B.fill(fill, A.length);
  B.set(A);
  return B;
};
const flat = (a) =>
  a == null
    ? null
    : ArrayBuffer.isView(a)
      ? a
      : Array.isArray(a[0]) || ArrayBuffer.isView(a[0])
        ? Float32Array.from(a.flatMap((v) => Array.from(v)))
        : a;

function grid(ctx, P, key) {
  const G = (ctx.keep.grids ||= {});
  let g = G[key];
  if (g && g.n === ctx.n && g.P === P) return g;
  const cell = 0.01,
    map = new Map(),
    id = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512;
  for (let v = 0; v < ctx.n; v++) {
    if (P[3 * v] < 0.05) continue;
    const q = id(Math.floor(P[3 * v] / cell), Math.floor(P[3 * v + 1] / cell), Math.floor(P[3 * v + 2] / cell));
    let a = map.get(q);
    if (!a) map.set(q, (a = []));
    a.push(v);
  }
  return (G[key] = g = { n: ctx.n, P, cell, map, id });
}

export function nearest(ctx, p, k = 0, side = 0, stock = false) {
  const P = stock ? ctx.base.pos : ctx.m.pos,
    g = grid(ctx, P, stock ? 'b' : 'm'),
    c = g.cell;
  const i = Math.floor(p[0] / c),
    j = Math.floor(p[1] / c),
    l = Math.floor(p[2] / c);
  let best = -1,
    bd = Infinity;
  for (let r = 0; r < 12; r++) {
    if (best >= 0 && (r - 1) * c > Math.sqrt(bd)) break;
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++)
        for (let d = -r; d <= r; d++) {
          if (Math.max(Math.abs(a), Math.abs(b), Math.abs(d)) !== r) continue;
          const L = g.map.get(g.id(i + a, j + b, l + d));
          if (!L) continue;
          for (const v of L) {
            if (k >= 0 && ctx.part[v] !== k) continue;
            if (side && P[3 * v + 2] * side < 0) continue;
            if (ctx.hidden?.[v]) continue;
            const e = (P[3 * v] - p[0]) ** 2 + (P[3 * v + 1] - p[1]) ** 2 + (P[3 * v + 2] - p[2]) ** 2;
            if (e < bd) {
              bd = e;
              best = v;
            }
          }
        }
  }
  return best;
}
export const stale = (ctx) => {
  if (ctx.keep.grids) delete ctx.keep.grids.m;
};

function growSide(ctx, n0, n1, src) {
  const ext = (o, k, fill) => {
    const A = o[k];
    if (!ArrayBuffer.isView(A) || !A.length || A.length % n0) return;
    const c = A.length / n0;
    if (c > 16) return;
    const B = grow(A, c * n1);
    for (let v = n0; v < n1; v++)
      for (let q = 0; q < c; q++) B[c * v + q] = fill ? fill(v, q, A[c * src[v - n0] + q]) : A[c * src[v - n0] + q];
    o[k] = B;
  };
  for (const k of ['part', 'dom', 'headW', 'neckW', 'w']) ext(ctx, k);
  ext(ctx, 'raw', (v, q) => ctx.m.pos[3 * v + q]);
  ext(ctx.base, 'pos', (v, q) => ctx.m.pos[3 * v + q]);
  ext(ctx.base, 'nrm', (v, q) => ctx.m.nrm[3 * v + q]);
  ext(ctx.base, 'color', (v, q) => ctx.m.color[3 * v + q]);
  ext(ctx.keep, 'carried', (v, q) => ctx.m.pos[3 * v + q]);
  ext(ctx.keep, 'carriedN', (v, q) => ctx.m.nrm[3 * v + q]);
  ext(ctx.keep, 'from', (v, q, x) => x);
  for (let v = n0; v < n1; v++) ctx.keep.from[v] = ctx.keep.from[src[v - n0]];
  if (ctx.hidden) ext(ctx, 'hidden', () => 0);
  const known = new Set(['part', 'dom', 'headW', 'neckW', 'w', 'raw', 'hidden', 'own']);
  for (const k in ctx) if (!known.has(k)) ext(ctx, k);
  if (ctx.A) for (const k in ctx.A) ext(ctx.A, k);
  for (const s of ctx.shapes || []) ext(s, 'delta', () => 0);
  if (ctx.fur) {
    if (ctx.fur.v) for (const k in ctx.fur.v) ext(ctx.fur.v, k);
    ext(ctx.fur, 'sunk', () => 0);
    ext(ctx.keep, 'sinkD', () => 0);
  }
  ctx.n = n1;
  ctx.m.count = n1;
  ctx.adj = null;
}

function setW(m, v, pairs) {
  pairs = pairs
    .filter((p) => p[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const s = pairs.reduce((a, p) => a + p[1], 0) || 1;
  for (let j = 0; j < 4; j++) {
    m.boneIdx[4 * v + j] = pairs[j] ? pairs[j][0] : 0;
    m.boneW[4 * v + j] = pairs[j] ? pairs[j][1] / s : 0;
  }
}
const domOf = (m, v) => {
  let b = 0,
    w = -1;
  for (let j = 0; j < 4; j++)
    if (m.boneW[4 * v + j] > w) {
      w = m.boneW[4 * v + j];
      b = m.boneIdx[4 * v + j];
    }
  return b;
};

export function install(ctx) {
  ctx.keep.from = new Int32Array(ctx.n);
  for (let i = 0; i < ctx.n; i++) ctx.keep.from[i] = i;
  ctx.added = [];
  ctx.append = (g) => {
    adopt(ctx);
    const m = ctx.m,
      pos = flat(g.pos),
      k = (pos.length / 3) | 0,
      n0 = ctx.n,
      n1 = n0 + k;
    if (!k) return { i0: n0, i1: n0, t0: m.index.length / 3, t1: m.index.length / 3 };
    const idx = flat(g.index) || [],
      t0 = m.index.length / 3;
    const I = new Uint32Array(m.index.length + idx.length);
    I.set(m.index);
    for (let i = 0; i < idx.length; i++) I[m.index.length + i] = idx[i] + (g.abs ? 0 : n0);
    const src = new Int32Array(k),
      kind = g.fromPart ?? 0;
    for (let i = 0; i < k; i++) {
      let s = g.from == null ? -1 : typeof g.from === 'number' ? g.from : g.from[i];
      if (!(s >= 0 && s < n0)) s = nearest(ctx, [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], kind);
      src[i] = s < 0 ? 0 : s;
    }
    const given = {};
    for (const f in MESH) given[f] = f === 'pos' ? pos : flat(g[f]);
    for (const f in m) {
      if (!ArrayBuffer.isView(m[f]) || f === 'index') continue;
      const c = MESH[f] || m[f].length / n0;
      if (!Number.isInteger(c)) continue;
      const A = (m[f] = grow(m[f], c * n1)),
        G = given[f];
      for (let i = 0; i < k; i++)
        for (let q = 0; q < c; q++)
          A[c * (n0 + i) + q] = G
            ? G.length === c && k > 1
              ? G[q]
              : G[c * i + q]
            : f === 'blink' || f === 'breathe'
              ? 0
              : A[c * src[i] + q];
    }
    m.index = I;
    if (!given.nrm) {
      const N = normals(m.pos, I.subarray(3 * t0));
      for (let i = 3 * n0; i < 3 * n1; i += 3)
        if (N[i] || N[i + 1] || N[i + 2]) {
          m.nrm[i] = N[i];
          m.nrm[i + 1] = N[i + 1];
          m.nrm[i + 2] = N[i + 2];
        }
    }
    const bi = (b) => (typeof b === 'string' ? ctx.BI[b] : b);
    if (g.bone != null) for (let i = 0; i < k; i++) setW(m, n0 + i, [[bi(g.bone), 1]]);
    else if (g.weights) {
      const W = Object.entries(g.weights).map(([b, w]) => [bi(b), w]);
      for (let i = 0; i < k; i++) setW(m, n0 + i, W);
    }
    growSide(ctx, n0, n1, src);
    let z = 0;
    for (let i = 0; i < k; i++) z += pos[3 * i + 2];
    const part = g.part ?? 7,
      side = g.side ?? (z >= 0 ? 1 : -1);
    for (let v = n0; v < n1; v++) {
      ctx.part[v] = part;
      ctx.dom[v] = domOf(m, v);
      if (g.w != null) ctx.w[v] = g.w;
      else if (part) ctx.w[v] = 1;
      let h = 0,
        nk = 0;
      for (let j = 0; j < 4; j++) {
        const b = m.boneIdx[4 * v + j],
          w = m.boneW[4 * v + j];
        if (b >= 8 && b < 16) h += w;
        else if (b >= 5 && b < 8) nk += w;
      }
      ctx.headW[v] = part ? 1 : Math.min(1, h);
      ctx.neckW[v] = nk;
    }
    const rec = { k: part, i0: n0, i1: n1, side, r: n0, t0, t1: I.length / 3, name: g.name || '', added: true };
    ctx.list.push(rec);
    ctx.added.push(rec);
    return rec;
  };
  ctx.hide = (what, side = 0) => {
    adopt(ctx);
    const V = typeof what === 'number' ? ctx.verts(what, side) : what,
      m = ctx.m,
      I = m.index,
      C = ctx.C;
    const H = (ctx.hidden ||= new Uint8Array(ctx.n));
    for (const v of V) H[v] = 1;
    const gone = new Uint8Array(I.length / 3);
    for (let t = 0; t < I.length; t += 3)
      if (H[I[t]] && H[I[t + 1]] && H[I[t + 2]]) {
        gone[t / 3] = 1;
        I[t + 1] = I[t + 2] = I[t];
      }
    for (let s = 0; s < C.count; s++)
      if (gone[C.tri[s]]) {
        C.width[s] = 0;
        if (C.opacity) C.opacity[s] = 0;
        ctx.own[s] = 1;
      }
    ctx.adj = null;
    stale(ctx);
  };
  ctx.addStrands = (count, like) => {
    adopt(ctx);
    const C = ctx.C,
      n0 = C.count,
      n1 = n0 + count,
      L = (i) =>
        typeof like === 'number' ? like : like ? like[i % like.length] : ctx.strands[0][i % ctx.strands[0].length];
    growCoat(ctx, n0, n1, L);
    for (let i = 0; i < count; i++) {
      ctx.own[n0 + i] = 1;
      const v = ctx.m.index[3 * C.tri[n0 + i]],
        k = ctx.part[v];
      (ctx.strands[k] ||= []).push(n0 + i);
    }
    return n0;
  };
  ctx.seat = (s, t, b1 = 1 / 3, b2 = 1 / 3) => {
    const { m, C, K } = ctx,
      I = m.index,
      o = 3 * K * s;
    C.tri[s] = t;
    C.bary[2 * s] = b1;
    C.bary[2 * s + 1] = b2;
    for (let c = 0; c < 3; c++) {
      const p =
          m.pos[3 * I[3 * t] + c] * (1 - b1 - b2) + m.pos[3 * I[3 * t + 1] + c] * b1 + m.pos[3 * I[3 * t + 2] + c] * b2,
        d = p - C.pos[o + c];
      for (let i = 0; i < K; i++) C.pos[o + 3 * i + c] += d;
    }
  };
  ctx.triOf = (v) => {
    let T = ctx.keep.triOf;
    if (!T || T.I !== ctx.m.index) {
      const a = new Int32Array(ctx.n).fill(-1),
        I = ctx.m.index;
      for (let t = 0; t < I.length; t += 3)
        if (I[t] !== I[t + 1]) for (let q = 0; q < 3; q++) if (a[I[t + q]] < 0) a[I[t + q]] = t / 3;
      T = ctx.keep.triOf = { I, a };
    }
    return T.a[v];
  };
  ctx.skinFrom = (v, s) => {
    const m = ctx.m;
    for (let j = 0; j < 4; j++) {
      m.boneIdx[4 * v + j] = m.boneIdx[4 * s + j];
      m.boneW[4 * v + j] = m.boneW[4 * s + j];
    }
    ctx.dom[v] = domOf(m, v);
  };
  ctx.bind = (v, w) => {
    setW(
      ctx.m,
      v,
      Object.entries(w).map(([b, x]) => [isNaN(b) ? ctx.BI[b] : +b, x]),
    );
    ctx.dom[v] = domOf(ctx.m, v);
  };
}

function growCoat(ctx, n0, n1, like) {
  const C = ctx.C;
  const ext = (o, skip) => {
    for (const f in o) {
      const A = o[f];
      if (!ArrayBuffer.isView(A) || f === skip) continue;
      const c = ctx.keep.coatC?.[f] ?? A.length / n0;
      if (!Number.isInteger(c) || !c) continue;
      const had = A.length / c,
        B = (o[f] = grow(A, c * n1));
      for (let s = Math.max(n0, had); s < n1; s++) {
        const l = like(s - n0);
        for (let q = 0; q < c; q++) B[c * s + q] = B[c * l + q];
      }
    }
  };
  ext(C);
  if (C.groom) {
    const save = ctx.keep.coatC;
    ctx.keep.coatC = ctx.keep.groomC;
    ext(C.groom);
    ctx.keep.coatC = save;
  }
  ctx.own = grow(ctx.own, n1, 1);
  C.count = n1;
}

export function adopt(ctx) {
  const m = ctx.spec.mesh,
    C = ctx.spec.coat;
  if (m !== ctx.m) ctx.m = m;
  if (C && C !== ctx.C) ctx.C = C;
  if (!ctx.keep.coatC) {
    ctx.keep.coatC = {};
    for (const f in C) if (ArrayBuffer.isView(C[f])) ctx.keep.coatC[f] = C[f].length / C.count;
    if (C.groom) {
      ctx.keep.groomC = {};
      for (const f in C.groom) if (ArrayBuffer.isView(C.groom[f])) ctx.keep.groomC[f] = C.groom[f].length / C.count;
    }
  }
  if (!(m.index instanceof Uint32Array)) m.index = Uint32Array.from(m.index);
  const n0 = ctx.n,
    n1 = m.pos.length / 3;
  if (n1 > n0) {
    const src = new Int32Array(n1 - n0);
    for (let i = 0; i < src.length; i++) {
      const v = n0 + i,
        s = nearest(ctx, [m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2]], 0);
      src[i] = s < 0 ? 0 : s;
    }
    let needN = false;
    for (const f in m) {
      if (!ArrayBuffer.isView(m[f]) || f === 'index') continue;
      const c = MESH[f] || m[f].length / n0;
      if (!Number.isInteger(c) || m[f].length >= c * n1) continue;
      if (f === 'nrm') needN = true;
      const had = m[f].length / c,
        A = (m[f] = grow(m[f], c * n1));
      for (let v = Math.max(n0, had); v < n1; v++)
        for (let q = 0; q < c; q++) A[c * v + q] = f === 'blink' || f === 'breathe' ? 0 : A[c * src[v - n0] + q];
    }
    if (needN) {
      const N = normals(m.pos, m.index);
      m.nrm.set(N.subarray(3 * n0), 3 * n0);
    }
    const hadPart = ctx.part.length >= n1;
    growSide(ctx, n0, n1, src);
    let z = 0;
    for (let v = n0; v < n1; v++) {
      if (!hadPart) ctx.part[v] = 7;
      ctx.dom[v] = domOf(m, v);
      z += m.pos[3 * v + 2];
    }
    const rec = { k: ctx.part[n0], i0: n0, i1: n1, side: z >= 0 ? 1 : -1, r: n0, name: '', added: true };
    ctx.list.push(rec);
    ctx.added.push(rec);
  } else if (m.count !== n1 && n1 === n0) m.count = n1;
  const c0 = ctx.own.length,
    c1 = Math.max(C.count, C.tri.length);
  if (c1 > c0) growCoat(ctx, c0, c1, (i) => ctx.strands[0][i % ctx.strands[0].length]);
  const W = ctx.spec.whiskers;
  if (W) {
    const c = W.tri.length;
    if (c !== W.count) W.count = c;
    const per = { pos: 3 * W.k, color: 3 * W.k, ao: W.k, nrm: 3, bary: 2, width: 1, opacity: 1, gloss: 1 };
    for (const f in per)
      if (W[f] && W[f].length < per[f] * c) {
        const had = W[f].length,
          B = (W[f] = grow(W[f], per[f] * c));
        for (let i = had; i < B.length; i++)
          B[i] = had >= per[f] ? B[i % per[f]] : f === 'opacity' || f === 'gloss' || f === 'ao' ? 1 : 0;
      }
  }
}
