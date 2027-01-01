import * as XM from './lod_core_more.js';
import * as S from './lod_shared.js';
import { weld } from './lod_cluster.js';
import { normalsOf } from './lod_densify.js';
const G = globalThis,
  { LOD, warn } = S;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
export const errAt = (q) => (q >= 0 ? Math.pow(0.5, q) : 1 - 0.75 * q);
export const reachAt = (q) => (q >= 0 ? Math.pow(2, q) : 1 + 0.4 * q);
const EXTRA = { lock: 1.5e6, '*': 5e6 };
export const closeCap = (q, full = 4e6) => {
  const c = LOD.cfg.closeCap;
  if (c === false) return Infinity;
  const top = Math.min(full, c?.[1] ?? 4e6),
    lo = Math.min(c?.[0] ?? 0.8e6, Math.max(2e5, top * 0.5));
  return q >= 0 ? lo * Math.pow(top / Math.max(lo, 1), q) : lo * (1 + 0.6 * q);
};
export const Q = {
  on: true,
  q: 0,
  raw: 0,
  over: null,
  err: 1,
  reach: 1,
  capture: false,
  cut: true,
  subs: [],
  cost: {},
  st: { tris: 0, base: 0, extra: 0, cells: 0, hidden: 0 },
  cov: { all: 0, had: 0, now: 0 },
  sampling: false,
  handle: null,
  lens: 1,
};
export const isOn = () => LOD.cfg.on !== false && LOD.cfg.rigid !== false;
function setQ(v) {
  Q.raw = cl(+v || 0, -1, 1);
  const q = Q.over ?? Q.raw;
  if (q === Q.q && Q.told) return;
  Q.q = q;
  Q.err = errAt(q);
  Q.reach = reachAt(q);
  Q.told = true;
  for (const f of Q.subs)
    try {
      f(q, Q.err);
    } catch (e) {
      warn('listener failed', e);
    }
}
const fixedCfg = () => {
  const c = G.__cfg || {};
  let v = c.lod?.q ?? c.q ?? (typeof c.budget === 'number' ? c.budget : c.budget?.q);
  if (v && typeof v === 'object') v = v['lod.rigid'] ?? v['*'];
  return v != null && isFinite(+v) ? +v : 0;
};
export function register(cost) {
  Q.cost = cost;
  const b = G.__budget;
  if (!b?.add) {
    setQ(fixedCfg());
    return;
  }
  Q.handle = b.add({
    name: 'lod.rigid',
    kind: 'geometry',
    cost,
    weight: 1.3,
    min: -1,
    max: 1,
    apply(v, f) {
      if (f) {
        if (f.capture != null) Q.capture = !!f.capture;
        if (f.cut) Q.cut = true;
      }
      setQ(v);
    },
    stats: () => ({
      triangles: Q.st.tris,
      trianglesMax: Q.st.max || 0,
      covered: selecting(),
      gpuMB: Math.round(Q.st.mb || 0),
    }),
  });
  Q.told = false;
  setQ(Q.handle?.q ?? Q.raw);
}
const covered = () => (Q.cov.all ? Math.min(1, Q.cov.now / Q.cov.all) : 0);
const share = (n) => (Q.cov.all ? +Math.min(1, (n || 0) / Q.cov.all).toFixed(3) : 0);
const selecting = () => share(Q.cov.had);
export const ahead = (t) => {
  if (Q.over != null) return Q.over;
  try {
    const b = G.__budget;
    const v = b?.at?.(t, 'lod.rigid') ?? b?.ahead?.(1)?.perConsumer?.['lod.rigid'];
    return isFinite(v) ? +v : Q.q;
  } catch {
    return Q.q;
  }
};
export const spare = () => {
  try {
    const b = G.__budget;
    const v = b?.left?.() ?? b?.spareMs?.();
    return v == null ? 2 : v;
  } catch {
    return 2;
  }
};
export const extraCap = (shot) => {
  const c = LOD.cfg.extra;
  return (typeof c === 'number' ? c : c?.[shot]) ?? EXTRA[shot] ?? EXTRA['*'];
};
const NEW = ['elastic', 'dqRange', 'refine', 'stream', 'lazy', 'qErr', 'dqErr', 'dqZoom', 'dqCap'];
export const fresh = (s) =>
  !!s &&
  Q.on &&
  s.elastic !== false &&
  (s.dq != null ||
    NEW.some((k) => s[k] != null) ||
    s.reduce === 'cells' ||
    s.normals === 'derive' ||
    typeof s.range === 'number' ||
    Array.isArray(s.range));
const rangeOf = (r) =>
  r == null
    ? null
    : typeof r === 'number'
      ? r > 0
        ? [r, r * 2]
        : null
      : r.length >= 2
        ? [+r[0] || 0, +r[1] || 0]
        : null;
export function rangeAt(R, q) {
  return q >= 0
    ? R[0] > 0 && R[1] > 0
      ? R[0] * Math.pow(R[1] / R[0], q)
      : R[0] + (R[1] - R[0]) * q
    : R[0] * (1 + 0.4 * q);
}
const pair = (r) =>
  typeof r === 'number' && r > 0 ? [1, r] : Array.isArray(r) && r[0] > 0 && r[1] > 0 ? [+r[0], +r[1]] : null;
export function opts(s) {
  if (!Q.on || !s) return null;
  const f = fresh(s);
  if (!f && s.elastic !== false) return null;
  return {
    k: s.elastic === false ? 0 : typeof s.elastic === 'number' ? s.elastic : 1,
    range: rangeOf(s.dqRange ?? s.range),
    shots: s.shots ? [].concat(s.shots) : null,
    fresh: f,
    dq: s.dq,
    e: s.qErr ?? s.dqErr,
    subject: !!s.subject,
    film: s.film,
    free: s.nearCap === false,
    cap: s.dqCap > 0 ? +s.dqCap : 0,
  };
}
export function prep(s) {
  if (!fresh(s)) return s;
  const o = { ...s };
  if (o.cavity != null && o.cavity !== false && !o.bake && o.kind !== 'displace')
    o.bake = { strength: o.cavity === true ? 0.6 : +o.cavity || 0.6, sun: false, shadow: 0 };
  if (o.cavity != null && o.kind === 'displace' && o.displace.cavity == null)
    o.displace = { ...o.displace, cavity: o.cavity === true ? 0.5 : +o.cavity };
  if (o.dqZoom != null) o.zoom = o.dqZoom;
  else if (o.zoom == null) o.zoom = 6;
  if (o.zoom && typeof o.zoom === 'object' && o.zoom['*'] == null && o.zoom.all == null) o.zoom = { ...o.zoom, '*': 1 };
  o.keepZ = o.dq != null && o.dqZoom == null && typeof o.zoom === 'number' && o.zoom < 6 ? 6 : 1;
  if (o.dqCap != null) o.maxTriangles = o.dqCap;
  else if (o.dq != null && o.maxTriangles > 0 && o.maxTriangles < 4e6) {
    const tn = (m) => ((m?.indices || m?.i || m?.mesh?.indices || m?.mesh?.i)?.length || 0) / 3;
    const n =
      o.kind === 'mesh'
        ? tn(o.mesh) * 2
        : o.kind === 'levels'
          ? Array.from(o.levels).reduce((a, l) => a + tn(l), 0)
          : 0;
    if (n > o.maxTriangles) o.maxTriangles = Math.min(4e6, n + 1);
    else if (o.kind === 'chunks' || o.kind === 'instances') o.maxTriangles = 4e6;
  }
  const rg = rangeOf(o.dqRange ?? o.range);
  if (rg && o.kind !== 'refine') {
    if (o.far === 'last') o.far = o.add ? 'none' : 'base';
    o.farError = (Math.max(rg[0], rg[1]) / 1200) * (o.bias || 1);
    o.reach = Math.max(o.reach || 0, o.farError * 8);
  } else if (o.shots && o.far === 'last') {
    o.far = o.add ? 'none' : 'base';
    o.farError = 1e3;
  }
  if (o.dqShadow) o.shadow = o.dqShadow;
  else if (
    o.shadow === 'base' &&
    o.dq != null &&
    !o.add &&
    o.team !== 'surface' &&
    o.group != null &&
    !o.keepShadow &&
    LOD.cfg.keepBaseShadow !== true
  )
    o.shadow = 'own';
  if (o.shadow == null && o.kind !== 'refine') o.shadow = LOD.cfg.freshShadow || 'coarse';
  if (o.kind === 'lazy' || (o.lazy && o.kind !== 'levels')) {
    o.kind = 'levels';
    o.levels = [];
  }
  if (o.kind === 'refine') {
    o.kind = 'mesh';
    o.mesh = 'base';
    o.fromBase = true;
    o.onlyRefine = true;
  }
  return o;
}
export const keepOf = (s, shot) => {
  const e = s.qErr ?? s.dqErr,
    p = e == null ? null : pair(typeof e === 'object' && !Array.isArray(e) ? (e[shot] ?? e['*']) : e);
  const fl = p ? Math.min(...p) : 0.5;
  const z = s.zoom,
    own = +(z && typeof z === 'object' ? (z[shot] ?? z['*'] ?? z.all) : z) || 1;
  return Math.max(XM.keep(s, shot), s.keepZ || 1, Math.min(12, own), Math.min(6, 0.6 / fl));
};
export const gain = (u, q = Q.q, o) => {
  const O = u.o;
  if (!O) return q === Q.q ? Q.err : errAt(q);
  if (O.e != null && q >= 0) {
    const e = typeof O.e === 'object' && !Array.isArray(O.e) ? pair(O.e[o?.shot] ?? O.e['*']) : pair(O.e);
    if (e) return e[0] * Math.pow(e[1] / e[0], q);
  }
  return O.k === 1 ? errAt(q) : O.k === 0 ? 1 : Math.pow(errAt(q), O.k);
};
export function derive(m) {
  return m && m.indices.length ? { ...m, normals: normalsOf(m.positions, m.indices, m.n, null, 0).per } : m;
}
let spent = 0;
export const resetSpent = () => {
  spent = 0;
};
export function measure(L, mode, budget = 4e5) {
  if (mode === false || L.length < 2) return L;
  const top = L.find((l) => !l.empty);
  if (!top) return L;
  let prev = 0;
  const out = L.slice();
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (!i) continue;
    let e = l.error;
    if (!l.empty && l !== top && (spent < budget || mode === 'replace' || mode === 'always')) {
      const m = S.measureError(top, l, 100);
      spent += (top.indices.length + l.indices.length) / 3 + 2000;
      if (isFinite(m)) e = mode === 'replace' ? Math.max(m, 1e-6) : Math.max(e, Math.min(m, Math.max(e * 4, 0.0005)));
    }
    e = Math.max(e, prev * 1.0001 + 1e-7);
    prev = e;
    if (e !== l.error) out[i] = { ...l, error: e, authored: l.error };
  }
  if (L.pinArea) out.pinArea = L.pinArea;
  return out;
}
export function measureH(m, h) {
  const n = h.levels.length;
  if (n < 2) return;
  const F = h.data,
    U = h.u32,
    pts = [[0, 0]];
  if (spent > 4e5) return;
  spent += m.indices.length / 3;
  const find = S.locator(m.positions, m.indices);
  for (const l of [...new Set([1, Math.max(1, n >> 1), n - 1])]) {
    const parts = [];
    let tot = 0,
      err = 0,
      c = 0;
    for (let i = 0; i < h.count; i++)
      if (h.level[i] === l) {
        parts.push(h.indices.subarray(U[i * 16 + 14], U[i * 16 + 14] + U[i * 16 + 15]));
        tot += U[i * 16 + 15];
        err += F[i * 16 + 12];
        c++;
      }
    if (!c || !tot) continue;
    const I = new Uint32Array(tot);
    let o = 0;
    for (const p of parts) {
      I.set(p, o);
      o += p.length;
    }
    err /= c;
    const hit = { tri: -1, b: [0, 0, 0], d: 0 },
      P = m.positions,
      ds = [],
      st = 3 * Math.max(1, (tot / 3 / 200) | 0);
    for (let t = 0; t < tot; t += st) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        d = I[t + 2] * 3;
      ds.push(
        find((P[a] + P[b] + P[d]) / 3, (P[a + 1] + P[b + 1] + P[d + 1]) / 3, (P[a + 2] + P[b + 2] + P[d + 2]) / 3, hit)
          .d,
      );
    }
    ds.sort((x, y) => x - y);
    const e = ds[Math.floor(ds.length * 0.95)] || 0;
    const last = pts[pts.length - 1];
    if (err > last[0]) pts.push([err, Math.max(last[1], err * cl(e / err, 0.7, 2))]);
  }
  if (pts.length < 2) return;
  const f = (e) => {
    if (!(e > 0) || e > 1e38) return e;
    let i = 1;
    while (i < pts.length - 1 && pts[i][0] < e) i++;
    const [x0, y0] = pts[i - 1],
      [x1, y1] = pts[i];
    return e >= x1 ? (e * y1) / x1 : y0 + ((e - x0) * (y1 - y0)) / (x1 - x0);
  };
  for (let c = 0; c < h.count; c++) {
    F[c * 16 + 12] = f(F[c * 16 + 12]);
    F[c * 16 + 13] = f(F[c * 16 + 13]);
  }
}
function comps(P, I, n) {
  const W = weld({ positions: P, indices: I }),
    up = new Int32Array(W.count);
  for (let i = 0; i < W.count; i++) up[i] = i;
  const find = (a) => {
    while (up[a] !== a) {
      up[a] = up[up[a]];
      a = up[a];
    }
    return a;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(W.id[I[t]]),
      b = find(W.id[I[t + 1]]),
      c = find(W.id[I[t + 2]]);
    up[b] = a;
    up[find(c)] = a;
  }
  const id = new Int32Array(W.count).fill(-1),
    of = new Int32Array(I.length / 3),
    box = [],
    cnt = [];
  for (let t = 0; t < of.length; t++) {
    const r = find(W.id[I[t * 3]]);
    let c = id[r];
    if (c < 0) {
      c = id[r] = cnt.length;
      cnt.push(0);
      box.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
    }
    of[t] = c;
    cnt[c]++;
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k] * 3;
      for (let a = 0; a < 3; a++) {
        const x = P[v + a];
        if (x < box[c * 6 + a]) box[c * 6 + a] = x;
        if (x > box[c * 6 + 3 + a]) box[c * 6 + 3 + a] = x;
      }
    }
  }
  return { of, box, cnt };
}
function bins(C, Wt, n, want) {
  const g = new Int32Array(n);
  let groups = [Array.from({ length: n }, (_, i) => i)];
  while (groups.length < want) {
    let bi = -1,
      bw = 0;
    groups.forEach((L, i) => {
      let w = 0;
      for (const j of L) w += Wt[j];
      if (L.length > 1 && w > bw) {
        bw = w;
        bi = i;
      }
    });
    if (bi < 0) break;
    const L = groups[bi],
      lo = [1e30, 1e30, 1e30],
      hi = [-1e30, -1e30, -1e30];
    for (const j of L)
      for (let a = 0; a < 3; a++) {
        const x = C[j * 3 + a];
        if (x < lo[a]) lo[a] = x;
        if (x > hi[a]) hi[a] = x;
      }
    const e = [0, 1, 2].map((a) => hi[a] - lo[a]),
      ax = e.indexOf(Math.max(...e));
    L.sort((p, q) => C[p * 3 + ax] - C[q * 3 + ax]);
    let acc = 0,
      k = 0;
    while (k < L.length - 1 && acc + Wt[L[k]] / 2 < bw / 2) acc += Wt[L[k++]];
    k = Math.max(1, k);
    groups[bi] = L.slice(0, k);
    groups.push(L.slice(k));
  }
  groups.forEach((L, i) => {
    for (const j of L) g[j] = i;
  });
  return { g, n: groups.length };
}
function sph(P, I, into) {
  let a = into[0],
    b = into[1],
    c = into[2],
    d = into[3],
    e = into[4],
    f = into[5];
  for (let i = 0; i < I.length; i++) {
    const v = I[i] * 3,
      x = P[v],
      y = P[v + 1],
      z = P[v + 2];
    if (x < a) a = x;
    if (x > d) d = x;
    if (y < b) b = y;
    if (y > e) e = y;
    if (z < c) c = z;
    if (z > f) f = z;
  }
  into[0] = a;
  into[1] = b;
  into[2] = c;
  into[3] = d;
  into[4] = e;
  into[5] = f;
}
const toSph = (b) =>
  b[0] > b[3]
    ? [0, 0, 0, 0]
    : [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2];
const E6 = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
function deal(I, of, n) {
  const cnt = new Uint32Array(n + 1);
  for (let t = 0; t < of.length; t++) cnt[of[t] + 1] += 3;
  const out = Array.from({ length: n }, (_, i) => new Uint32Array(cnt[i + 1])),
    at = new Uint32Array(n);
  for (let t = 0; t < of.length; t++) {
    const c = of[t],
      o = at[c];
    out[c][o] = I[t * 3];
    out[c][o + 1] = I[t * 3 + 1];
    out[c][o + 2] = I[t * 3 + 2];
    at[c] += 3;
  }
  return out;
}
export function cells(meshes, far, o = {}) {
  const top = meshes.find((m) => m && m.I.length);
  if (!top) return null;
  const T = top.I.length / 3,
    A = comps(top.P, top.I),
    nc = A.cnt.length;
  const all = E6();
  sph(top.P, top.I, all);
  const R = toSph(all)[3];
  const want = cl(Math.round(o.size ? Math.pow((2 * R) / o.size, 2) : T / (o.per || 6000)), 2, o.max || 48);
  let big = 0;
  for (const c of A.cnt) if (c > big) big = c;
  if (nc < 2 || big > T * 0.7) return o.grid ? grid(meshes, far, want) : null;
  const C = new Float32Array(nc * 3);
  for (let c = 0; c < nc; c++) for (let a = 0; a < 3; a++) C[c * 3 + a] = (A.box[c * 6 + a] + A.box[c * 6 + 3 + a]) / 2;
  const { g, n } = bins(C, A.cnt, nc, want);
  if (n < 2) return null;
  const cs = Math.max(R / 12, 1e-4),
    H = new Map(),
    key = (x, y, z) =>
      ((Math.floor(x / cs) & 1023) << 20) | ((Math.floor(y / cs) & 1023) << 10) | (Math.floor(z / cs) & 1023);
  for (let c = 0; c < nc; c++) {
    const k = key(C[c * 3], C[c * 3 + 1], C[c * 3 + 2]);
    (H.get(k) || H.set(k, []).get(k)).push(c);
  }
  const mid = Array.from({ length: n }, () => [0, 0, 0, 0]);
  for (let c = 0; c < nc; c++) {
    const m = mid[g[c]];
    for (let a = 0; a < 3; a++) m[a] += C[c * 3 + a];
    m[3]++;
  }
  for (const m of mid) for (let a = 0; a < 3; a++) m[a] /= m[3] || 1;
  const near = (x, y, z) => {
    let best = -1,
      bd = Infinity;
    const X = Math.floor(x / cs),
      Y = Math.floor(y / cs),
      Z = Math.floor(z / cs);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const L = H.get((((X + i) & 1023) << 20) | (((Y + j) & 1023) << 10) | ((Z + k) & 1023));
          if (L)
            for (const c of L) {
              const d = (C[c * 3] - x) ** 2 + (C[c * 3 + 1] - y) ** 2 + (C[c * 3 + 2] - z) ** 2;
              if (d < bd) {
                bd = d;
                best = g[c];
              }
            }
        }
    if (best < 0)
      for (let c = 0; c < n; c++) {
        const m = mid[c],
          d = (m[0] - x) ** 2 + (m[1] - y) ** 2 + (m[2] - z) ** 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    return best;
  };
  const B = Array.from({ length: n }, E6);
  const cut = (m) => {
    if (!m) return null;
    if (!m.I.length) return Array.from({ length: n }, () => m.I);
    let of;
    if (m === top) {
      of = new Int32Array(A.of.length);
      for (let t = 0; t < of.length; t++) of[t] = g[A.of[t]];
    } else {
      const K = comps(m.P, m.I),
        map = new Int32Array(K.cnt.length);
      for (let c = 0; c < map.length; c++) {
        const b = K.box,
          o6 = c * 6;
        if (Math.hypot(b[o6 + 3] - b[o6], b[o6 + 4] - b[o6 + 1], b[o6 + 5] - b[o6 + 2]) > R * 1.2 && K.cnt[c] > 200)
          return null;
        map[c] = near((b[o6] + b[o6 + 3]) / 2, (b[o6 + 1] + b[o6 + 4]) / 2, (b[o6 + 2] + b[o6 + 5]) / 2);
      }
      of = new Int32Array(K.of.length);
      for (let t = 0; t < of.length; t++) of[t] = map[K.of[t]];
    }
    const r = deal(m.I, of, n);
    r.forEach((I, c) => sph(m.P, I, B[c]));
    return r;
  };
  const out = meshes.map(cut);
  if (meshes.some((m, i) => m && !out[i])) return o.grid ? grid(meshes, far, want) : null;
  const f = far && far.I.length ? cut(far) : null;
  if (far && far.I.length && !f) return o.grid ? grid(meshes, far, want) : null;
  const S4 = new Float32Array(n * 4);
  B.forEach((b, c) => S4.set(toSph(b), c * 4));
  return { n, sph: S4, cut: out, far: f };
}
function grid(meshes, far, want) {
  const top = meshes.find((m) => m && m.I.length),
    b = E6();
  sph(top.P, top.I, b);
  const e = [0, 1, 2].map((a) => Math.max(b[a + 3] - b[a], 1e-4)),
    s = Math.cbrt((e[0] * e[1] * e[2]) / (want * 2));
  const D = e.map((x) => cl(Math.round(x / s), 1, 6)),
    id = new Int32Array(D[0] * D[1] * D[2]).fill(-1);
  let n = 0;
  const of = (m) => {
    const o = new Int32Array(m.I.length / 3),
      P = m.P,
      I = m.I;
    for (let t = 0; t < o.length; t++) {
      let k = 0;
      for (let a = 0; a < 3; a++) {
        const x = (P[I[t * 3] * 3 + a] + P[I[t * 3 + 1] * 3 + a] + P[I[t * 3 + 2] * 3 + a]) / 3;
        k = k * D[a] + cl(Math.floor(((x - b[a]) / e[a]) * D[a]), 0, D[a] - 1);
      }
      if (id[k] < 0) id[k] = n++;
      o[t] = id[k];
    }
    return o;
  };
  const O = meshes.map((m) => m && of(m)),
    F = far && far.I.length ? of(far) : null;
  if (n < 2) return null;
  const B = Array.from({ length: n }, E6),
    cut = (m, o) => {
      const r = deal(m.I, o, n);
      r.forEach((I, c) => sph(m.P, I, B[c]));
      return r;
    };
  const out = meshes.map((m, i) => m && cut(m, O[i])),
    f = F ? cut(far, F) : null,
    S4 = new Float32Array(n * 4);
  B.forEach((q, c) => S4.set(toSph(q), c * 4));
  return { n, sph: S4, cut: out, far: f, lock: true };
}
export function tiles(P, I, per, max = 256) {
  const T = I.length / 3,
    want = cl(Math.round(T / per), 1, max),
    C = new Float32Array(T * 3);
  for (let t = 0; t < T; t++) {
    const i = I[t * 3] * 3,
      j = I[t * 3 + 1] * 3,
      k = I[t * 3 + 2] * 3;
    C[t * 3] = (P[i] + P[j] + P[k]) / 3;
    C[t * 3 + 1] = (P[i + 1] + P[j + 1] + P[k + 1]) / 3;
    C[t * 3 + 2] = (P[i + 2] + P[j + 2] + P[k + 2]) / 3;
  }
  const b = E6();
  sph(P, I, b);
  const ext = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2], 1e-6);
  const sp = (v) => {
    v &= 1023;
    v = (v | (v << 16)) & 0x030000ff;
    v = (v | (v << 8)) & 0x0300f00f;
    v = (v | (v << 4)) & 0x030c30c3;
    return (v | (v << 2)) & 0x09249249;
  };
  const K = new Uint32Array(T),
    ord = new Uint32Array(T);
  for (let t = 0; t < T; t++) {
    ord[t] = t;
    K[t] =
      (sp((((C[t * 3] - b[0]) / ext) * 1023) | 0) |
        (sp((((C[t * 3 + 1] - b[1]) / ext) * 1023) | 0) << 1) |
        (sp((((C[t * 3 + 2] - b[2]) / ext) * 1023) | 0) << 2)) >>>
      0;
  }
  let A = ord,
    Z = new Uint32Array(T);
  for (let sh = 0; sh < 30; sh += 10) {
    const n = new Uint32Array(1025);
    for (let t = 0; t < T; t++) n[((K[t] >>> sh) & 1023) + 1]++;
    for (let i = 0; i < 1024; i++) n[i + 1] += n[i];
    for (let t = 0; t < T; t++) {
      const x = A[t];
      Z[n[(K[x] >>> sh) & 1023]++] = x;
    }
    const w = A;
    A = Z;
    Z = w;
  }
  const of = new Int32Array(T);
  for (let i = 0; i < T; i++) of[A[i]] = Math.floor((i * want) / T);
  const cut = deal(I, of, want),
    S4 = new Float32Array(want * 4);
  cut.forEach((X, c) => {
    const q = E6();
    sph(P, X, q);
    S4.set(toSph(q), c * 4);
  });
  return { n: want, sph: S4, cut, of };
}
const match = (sel, v, o) =>
  sel == null
    ? true
    : typeof sel === 'function'
      ? !!sel(o, v)
      : sel instanceof RegExp
        ? ((sel.lastIndex = 0), sel.test(v || ''))
        : Array.isArray(sel)
          ? sel.some((s) => match(s, v, o))
          : sel === v || (typeof sel === 'string' && sel.includes('*') && S.matcher(sel)({ name: v }));
export function rulesFor(m, list) {
  const R = G.__lodRules;
  if (!Q.on || !Array.isArray(R) || !R.length || !m.parts) return null;
  const out = { parts: new Map(), whole: [], repl: new Set() };
  let any = false;
  for (const r of R)
    try {
      if (!r || !r.dense) continue;
      if (!match(r.model, m.name, m) && !(r.id != null && list.some((I) => match(r.id, I.id, I)))) continue;
      if (r.model == null && r.id != null && !list.some((I) => match(r.id, I.id, I))) continue;
      if (r.shots && !list.some((I) => !I.shots || [].concat(r.shots).some((s) => I.shots.includes(s)))) continue;
      const tag = (d) =>
        d &&
        []
          .concat(d)
          .filter(Boolean)
          .map((s) => ({ elastic: true, ...(r.shots ? { shots: r.shots } : {}), ...s }));
      if (r.parts == null) {
        const d = tag(typeof r.dense === 'function' ? r.dense(m, null) : r.dense);
        if (d?.length) {
          out.whole.push(...d);
          any = true;
        }
        continue;
      }
      const f = S.matcher(r.parts);
      m.parts.forEach((p, i) => {
        if (!p || !f(p, i)) return;
        const d = tag(typeof r.dense === 'function' ? r.dense(m, p, i) : r.dense);
        if (!d?.length) return;
        (out.parts.get(i) || out.parts.set(i, []).get(i)).push(...d);
        if (r.replace) out.repl.add(i);
        any = true;
      });
    } catch (e) {
      warn('rule failed', e);
    }
  return any ? out : null;
}
export const join = (a, b) => (!b ? a : !a ? b : [...S.sources(a), ...b]);
export const autoFor = (m, list) =>
  Q.on &&
  LOD.cfg.auto !== false &&
  (m.mesh?.indices?.length || 0) >= 3 * 6000 &&
  !m.mesh.instances &&
  !m.instances &&
  !m.meta?.character &&
  list.every((I) => !I.soft?.length && !I.skin && !I.charHost && !I.spec?.character);
export const autoCells = (g, idx) => tiles(g.P, idx, 2500, 64);
const key1 = (X) => (X[0] ^ Math.imul(X[X.length - 1], 31) ^ X.length) | 0;
export function learn(b, si, e, kept) {
  const s = b.lodSlot;
  if (!s) return;
  let lay = s.lays?.get(e.n + ':' + e.sig);
  if (!lay && e.xl) lay = { m: e.xl, sig: e.xs, rec: true };
  const pre = s.k,
    K = kept;
  const seen = ((s.seen ||= [])[si] ||= {
    hid: new Map(),
    sub: new Map(),
    later: new Map(),
    parts: new Map(),
    pre: 0,
    sigs: new Set(),
    nv: 0,
    want: e.xv || s.all?.[si]?.size || 1,
  });
  let i = 0;
  while (i < K.length && K[i] < e.first + pre) i++;
  seen.pre = Math.max(seen.pre, i);
  seen.e = e;
  seen.nv++;
  if (!lay) {
    seen.want = 1e9;
    return;
  }
  seen.sigs.add(lay.sig);
  const W = lay.rec ? 4 : 3,
    M = lay.m,
    xl = lay.rec ? null : new Int32Array((M.length / 3) * 4);
  for (let j = 0, q = 0, p = i; j < M.length; j += W, q++) {
    const id = M[j],
      a = e.first + pre + M[j + 1],
      z = a + M[j + 2],
      X = lay.X?.[q],
      one = lay.rec ? M[j + 3] : X ? key1(X) : 0,
      ok = lay.rec ? one !== 0 : !!X;
    if (xl) xl.set([id, M[j + 1], M[j + 2], ok ? one || 1 : 0], q * 4);
    while (p < K.length && K[p] < a) p++;
    let r = p;
    while (r < K.length && K[r] < z) r += 3;
    seen.hid.set(id, seen.hid.get(id) || r > p);
    let P = seen.parts.get(id);
    if (!P) seen.parts.set(id, (P = { c: 0, X, n: z - a, one: one || 1, m: ok ? new Uint8Array((z - a) / 3) : null }));
    else if (P.one !== (one || 1) || P.n !== z - a) P.m = null;
    P.c++;
    if (P.m) for (let w = p; w < r; w += 3) P.m[(K[w] - a) / 3] = 1;
  }
  if (xl) {
    e.xv = seen.want;
    if (seen.want <= 6) {
      e.xl = xl;
      e.xs = lay.sig;
    }
  }
}
export function settle(S2) {
  S2.done = true;
  S2.ok = S2.nv === S2.want && S2.want <= 6;
  if (S2.ok) {
    for (const [id, P] of S2.parts) {
      if (P.c < S2.nv) {
        S2.hid.delete(id);
        continue;
      }
      if (!P.m || !S2.hid.get(id)) continue;
      let c = 0;
      for (let t = 0; t < P.m.length; t++) c += P.m[t];
      if (c === P.m.length) continue;
      const off = new Uint32Array(c);
      c = 0;
      for (let t = 0; t < P.m.length; t++) if (P.m[t]) off[c++] = t * 3;
      if (P.X) S2.sub.set(P.X, subset(P.X, off));
      else S2.later.set(id, { n: P.n, one: P.one, off });
    }
  }
  S2.parts = null;
  return S2;
}
export function stored(by, si) {
  try {
    for (const [b, B] of by)
      if (b?.lodSlot)
        for (const e of B.list) {
          if (!e.m) continue;
          const K = new Uint32Array(e.count);
          let o = 0;
          for (let t = 0; t < e.n / 3; t++)
            if (e.m[t >> 3] & (1 << (t & 7))) {
              const k = e.first + t * 3;
              K[o++] = k;
              K[o++] = k + 1;
              K[o++] = k + 2;
            }
          learn(b, si, e, K);
        }
  } catch (e) {
    warn('stored visibility skipped', e);
  }
}
const subset = (X, off) => {
  const Y = new Uint32Array(off.length * 3);
  for (let t = 0; t < off.length; t++) {
    const o = off[t];
    Y[t * 3] = X[o];
    Y[t * 3 + 1] = X[o + 1];
    Y[t * 3 + 2] = X[o + 2];
  }
  return Y;
};
export function subOf(S2, id, X) {
  let Y = S2.sub.get(X);
  if (!Y && S2.later.size) {
    const L = S2.later.get(id);
    if (L && L.n === X.length && L.one === (key1(X) || 1)) {
      Y = subset(X, L.off);
      S2.sub.set(X, Y);
      S2.later.delete(id);
    }
  }
  return Y;
}
export function expose(more) {
  const api = (G.__lod.rigid = {
    version: 6,
    get q() {
      return Q.q;
    },
    get err() {
      return Q.err;
    },
    get reach() {
      return Q.reach;
    },
    errAt,
    reachAt,
    closeCap,
    set(q) {
      Q.over = q == null ? null : cl(+q, -1, 1);
      Q.told = false;
      setQ(Q.raw);
    },
    listen(f) {
      Q.subs.push(f);
      f(Q.q, Q.err);
    },
    stats: () => ({
      q: Q.q,
      error: Q.err * (LOD.cfg.error || 1),
      reach: Q.reach,
      triangles: Q.st.tris,
      base: Q.st.base,
      extra: Q.st.extra,
      hidden: Q.st.hidden,
      covered: selecting(),
      selects: selecting(),
      culls: +covered().toFixed(3),
      cullsBefore: share(Q.cov.had),
      coverage: { ...Q.cov },
      gpuMB: Math.round(Q.st.mb || 0),
      cost: Q.cost,
      ...more(),
    }),
  });
  api.more = XM.api;
  Object.defineProperty(api, 'film', { get: isOn, enumerable: true });
  return api;
}
