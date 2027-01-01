import { Mesh } from '../../../../../gen/kit.js';
import * as C from '../../../b/clayA-plan.js';
import * as M from './model.js';
const { U, BASE } = M;
const Y = (mm) => BASE + mm / 1000;
export const TAG = 100;
export const code = (i, j) => (i + 64) * 128 + (j + 64);
const KEYS = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

export function survey(g) {
  const { position: P, normal: N, color: K, extra: E, uv: V, index: I } = g,
    nv = P.length / 3;
  const par = new Int32Array(nv);
  for (let v = 0; v < nv; v++) par[v] = v;
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  const mine = new Uint8Array(I.length / 3);
  for (let t = 0; t < I.length; t += 3) {
    if (V[I[t] * 2] < 40) continue;
    mine[t / 3] = 1;
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const G = new Map();
  for (let t = 0; t < I.length; t += 3) {
    if (!mine[t / 3]) continue;
    const r = f(I[t]);
    let q = G.get(r);
    if (!q) G.set(r, (q = { tris: [], vs: new Set() }));
    q.tris.push(t);
    q.vs.add(I[t]);
    q.vs.add(I[t + 1]);
    q.vs.add(I[t + 2]);
  }
  const cells = new Map(),
    crumbs = [];
  for (const q of G.values()) {
    const vs = [...q.vs];
    let cx = 0,
      cz = 0,
      top = vs[0],
      best = -9;
    for (const v of vs) {
      cx += P[v * 3] / vs.length;
      cz += P[v * 3 + 2] / vs.length;
      const s = N[v * 3 + 1] + K[v * 4 + 3] - (V[v * 2] - 50);
      if (s > best) {
        best = s;
        top = v;
      }
    }
    const piece = { vs, tris: q.tris, cx, cz, top };
    if (V[vs[0] * 2 + 1] > 1.5) {
      crumbs.push(piece);
      continue;
    }
    const [i, j, dir] = C.cellAt(cx, cz),
      k = C.key(i, j);
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { i, j, dir, k, pieces: [], lo: [9, 9], hi: [-9, -9], area: 0 }));
    c.pieces.push(piece);
    for (const v of vs) {
      const l = M.toLocal(c, P[v * 3], P[v * 3 + 2]);
      for (let a = 0; a < 2; a++) {
        c.lo[a] = Math.min(c.lo[a], l[a]);
        c.hi[a] = Math.max(c.hi[a], l[a]);
      }
    }
    for (const t of q.tris) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      c.area += Math.abs((P[b] - P[a]) * (P[d + 2] - P[a + 2]) - (P[d] - P[a]) * (P[b + 2] - P[a + 2])) / 2;
    }
  }
  const full = (2 * U - 2 * C.GAP) * (U - 2 * C.GAP);
  for (const c of cells.values()) {
    c.pieces.sort((a, b) => K[b.top * 4] - K[a.top * 4]);
    const t = c.pieces[0].top;
    c.col = [K[t * 4], K[t * 4 + 1], K[t * 4 + 2]];
    c.ex = [E[t * 4], E[t * 4 + 1], E[t * 4 + 2], E[t * 4 + 3]];
    c.full =
      c.area > 0.93 * full && c.lo[0] < 0.012 && c.lo[1] < 0.012 && c.hi[0] > 2 * U - 0.012 && c.hi[1] > U - 0.012;
  }
  return { cells, crumbs, mine };
}

export function subset(g, keep) {
  const I = g.index,
    nv = g.position.length / 3,
    map = new Int32Array(nv).fill(-1),
    idx = [];
  let n = 0;
  for (let t = 0; t < I.length; t += 3) {
    if (!keep(t / 3)) continue;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      if (map[v] < 0) map[v] = n++;
      idx.push(map[v]);
    }
  }
  const out = { index: Uint32Array.from(idx) };
  for (const [k, s] of KEYS) {
    const A = new Float32Array(n * s),
      S = g[k];
    for (let v = 0; v < nv; v++) if (map[v] >= 0) for (let c = 0; c < s; c++) A[map[v] * s + c] = S[v * s + c];
    out[k] = A;
  }
  return out;
}

export function moved(g, S, T, bed, joint = 1) {
  const out = subset(g, (t) => S.mine[t]),
    { position: P, normal: N, uv: V, color: K } = out;
  const map = new Int32Array(g.position.length / 3).fill(-1);
  let n = 0;
  for (let t = 0; t < g.index.length; t += 3)
    if (S.mine[t / 3])
      for (let k = 0; k < 3; k++) {
        const v = g.index[t + k];
        if (map[v] < 0) map[v] = n++;
      }
  const m = new Mesh(8000);
  for (const c of S.cells.values()) {
    const Q = T.get(c.k),
      cd = TAG + 2 * code(c.i, c.j);
    const [ox, oz] = C.local(c, 0, 0),
      [ax, az] = C.local(c, 1, 0),
      [bx, bz] = C.local(c, 0, 1);
    for (const q of c.pieces)
      for (const v0 of q.vs) {
        const v = map[v0];
        V[v * 2] += cd - 50;
        if (!Q || !c.full) continue;
        const [a, b] = M.toLocal(c, P[v * 3], P[v * 3 + 2]);
        let dy = (M.plane(Q, a, b) - M.plane(Q.old, a, b)) / 1000;
        if (N[v * 3 + 1] < 0.3 && K[v * 4 + 3] < 0.7) dy = Math.min(dy, 0) - 0.02;
        P[v * 3 + 1] += dy;
      }
    if (!Q || !c.full) continue;
    const b0 = m.n;
    m.col[0] = 0.06;
    m.col[1] = 0.045;
    m.col[2] = 0.035;
    m.ao = 0.7;
    m.wind[0] = 0;
    m.wind[1] = -0.5;
    m.wind[2] = 0;
    m.wind[3] = 0.8;
    m.ex[0] = 0;
    m.ex[1] = Math.min(1, c.ex[1] + 0.22);
    m.ex[2] = 0;
    m.ex[3] = c.ex[3];
    for (const [a, b] of [
      [0, 0],
      [2 * U, 0],
      [2 * U, U],
      [0, U],
    ]) {
      const x = ox + (ax - ox) * a + (bx - ox) * b,
        z = oz + (az - oz) * a + (bz - oz) * b;
      m.v(x, Y(Math.min(bed(x, z) - 6 - Q.jd * 0.8 * joint, M.plane(Q, a, b) - 4 - 4 * joint)), z, 0, 1, 0, cd, 4);
    }
    const cr = (ax - ox) * (bz - oz) - (az - oz) * (bx - ox);
    if (cr < 0) {
      m.tri(b0, b0 + 1, b0 + 2);
      m.tri(b0, b0 + 2, b0 + 3);
    } else {
      m.tri(b0, b0 + 2, b0 + 1);
      m.tri(b0, b0 + 3, b0 + 2);
    }
  }
  for (const q of S.crumbs) {
    const [i, j] = C.cellAt(q.cx, q.cz),
      k = C.key(i, j),
      Q = T.get(k);
    let d = 0;
    if (Q && S.cells.get(k)?.full) {
      const [a, b] = M.toLocal(Q, q.cx, q.cz);
      d = (M.plane(Q, a, b) - M.plane(Q.old, a, b)) / 1000;
    }
    for (const v0 of q.vs) {
      const v = map[v0];
      V[v * 2] += TAG - 50;
      P[v * 3 + 1] += d;
    }
  }
  const G = m.build(),
    res = {};
  for (const [k] of KEYS) {
    const A = new Float32Array(out[k].length + G[k].length);
    A.set(out[k]);
    A.set(G[k], out[k].length);
    res[k] = A;
  }
  res.index = new Uint32Array(out.index.length + G.index.length);
  res.index.set(out.index);
  for (let i = 0; i < G.index.length; i++) res.index[out.index.length + i] = G.index[i] + n;
  return { geometry: res, tris: res.index.length / 3 };
}

export function bedOf(T, S) {
  const acc = new Map();
  for (const [key, P] of T) {
    if (S && !S.cells.has(key)) continue;
    for (let q = 0; q <= 2; q++)
      for (let r = 0; r <= 1; r++) {
        const i = P.i + (P.dir ? r : q),
          j = P.j + (P.dir ? q : r),
          k = C.key(i, j),
          v = acc.get(k) || [0, 0, 0, 1, 1e9];
        v[0] += P.old.h;
        v[1] += (P.dh - P.own) * P.d;
        v[2]++;
        v[3] = Math.min(v[3], P.free);
        v[4] = Math.min(v[4], M.plane(P.old, q * U, r * U));
        acc.set(k, v);
      }
  }
  let H = new Map([...acc].map(([k, v]) => [k, [v[0] / v[2], v[1] / v[2]]]));
  for (let it = 0; it < 2; it++) {
    const N = new Map();
    for (const [k, v] of H) {
      let s0 = v[0] * 2,
        s1 = v[1] * 2,
        w = 2;
      for (const d of [1, -1, 256, -256]) {
        const o = H.get(k + d);
        if (o != null) {
          s0 += o[0];
          s1 += o[1];
          w++;
        }
      }
      N.set(k, [s0 / w, s1 / w]);
    }
    H = N;
  }
  const F = new Map();
  for (const [k, v] of H) {
    const a = acc.get(k),
      t = Math.min(1, a[3] * 2.5),
      held = Math.min(a[0] / a[2], a[4] + 1);
    F.set(k, held + (v[0] + v[1] - held) * t);
  }
  return (x, z) => {
    const [gi, gj] = C.toG(x, z),
      i = Math.floor(gi + 1e-4),
      j = Math.floor(gj + 1e-4),
      u = Math.max(0, gi - i),
      w = Math.max(0, gj - j);
    let s = 0,
      n = 0;
    for (const [di, dj, wt] of [
      [0, 0, (1 - u) * (1 - w)],
      [1, 0, u * (1 - w)],
      [0, 1, (1 - u) * w],
      [1, 1, u * w],
    ]) {
      if (wt < 1e-3) continue;
      const v = F.get(C.key(i + di, j + dj));
      if (v != null) {
        s += v * wt;
        n += wt;
      }
    }
    return n ? s / n : C.settleAt(x, z);
  };
}
