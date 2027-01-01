import * as S from './lod_shared.js';
import { Q, fresh, measure, cells, derive } from './lod_core_q.js';
import * as PL from './lod_core_pool.js';
const EMPTY = new Uint32Array(0);
let K = null;
export const bind = (k) => {
  K = k;
};
const lazyOf = (s) => (!s.lazy ? null : typeof s.lazy === 'function' ? { build: s.lazy } : s.lazy);
export const special = (s) => fresh(s) && !!(s.onlyRefine || s.lazy || s.stream || s.refine);
export function clusters(J, s, nT, r) {
  if (s.group != null || special(s) || s.fromBase || !J.env.clusters) return false;
  if (s.reduce === 'clusters') return true;
  if (s.reduce || s.kind === 'levels') return false;
  return nT >= 12000 && (nT <= 150000 || (r > 1.5 && nT <= 400000));
}
function unit(J, s, free, sph, o) {
  const add = !!s.add;
  const u = {
    type: 'chain',
    ...K.common(J, s),
    farMode: 'base',
    farError: Infinity,
    sph,
    sel: sph,
    first: 0,
    L: [],
    ...o,
  };
  u.pix = K.pix(J.V, ...sph);
  u.rank = isFinite(u.pix) ? u.pix : 1;
  u.claim = add ? EMPTY : K.claim(J, free);
  u.baseTris = u.claim;
  u.farTris = u.farMode === 'base' ? u.claim : EMPTY;
  if (!J.multi) u.part = J.part;
  u.costNow = () => {
    let c = 0;
    for (let l = u.first; l < (u.L?.length || 0); l++) if (!u.pg?.[l]) c += u.L[l].indices.length / 3;
    return c;
  };
  u.drop = () => 0;
  u.cost = u.costNow();
  J.units.push(u);
  return u;
}
function maker(lz, s, base, J, bb, grp) {
  const { levels, mesh, ...o } = s,
    job = { src: o, part: J.part, multi: J.multi, covers: J.covers, team: J.team, codeEdges: J.codeEdges },
    views = J.views,
    none = grp ? { m: null } : null;
  let info = null;
  const conv = (r) => {
    if (!r) return none;
    let m = K.mesh(r.levels ? r.levels[0] : r.mesh && !r.positions && !r.v ? r.mesh : r);
    if (!m) return none;
    if (o.normals === 'derive') m = derive(m);
    return K.dress(m, base, job);
  };
  return () => {
    info ||= K.infoFor({ ...o, keep: true, maxTriangles: lz.triangles || o.maxTriangles }, base, views, {
      bounds: bb || undefined,
      budget: lz.triangles || 2e5,
      team: job.team,
    });
    const r = lz.build(info);
    return r && r.then ? r.then(conv) : conv(r);
  };
}
export function single(J, s, free, base, chunk) {
  if (!special(s) || s.group != null) return false;
  const rb = K.real(base),
    pad = s.data ? J.env.data(s.data) : 0,
    job = { ...J, src: s };
  if (s.onlyRefine) {
    if (!rb) return true;
    const m = J.multi ? { ...rb, partIds: rb.pid } : rb;
    const R = PL.refine(s.refine, m, s);
    if (!R) return true;
    R.fromBase = Uint32Array.from(R.src, (v) => rb.map[v]);
    R.src = null;
    const u = unit(J, s, free, S.boundsOf(rb.positions).sphere, {
      R,
      errors: [0],
      nLevels: 1,
      farMode: 'last',
      shadow: 'same',
      plain: true,
    });
    u.sph = [u.sph[0], u.sph[1], u.sph[2], u.sph[3] + R.depth];
    u.emit = () => {
      u.lv = [EMPTY];
      u.stored = 0;
      u.bytes = 0;
      u.L = null;
      u.proxy = null;
    };
    u.proxy = null;
    u.on = true;
    return true;
  }
  const lz = lazyOf(s);
  let L = Array.from(s.levels || []).length
    ? K.levels(s, null, { team: J.team })
    : s.mesh
      ? K.levels(s, null, { auto: true, team: J.team })
      : s.displace
        ? null
        : [];
  if (L === null) return false;
  if (L.length) L = measure(L, s.measure ?? true);
  if (s.normals === 'derive') L = L.map((l) => (l.empty ? l : derive(l)));
  if (s.bake && L.length) {
    const bq = S.bakeOf(s.bake);
    if (bq) L = K.bakeLevels(L, bq, null);
  }
  let far = s.far || (s.add ? 'none' : 'base');
  const top = L.find((l) => !l.empty);
  if (!top && !lz) return true;
  const bb = top
    ? K.boxOf(top.positions, top.indices)
    : chunk?.b || K.normBounds(s.bounds) || (rb ? K.boxOf(rb.positions) : null);
  if (!bb) {
    S.warn(`${J.rec.name}: a lazy source without levels needs bounds`);
    return true;
  }
  const pg = [];
  if (lz) {
    const e = lz.error > 0 ? +lz.error : s.farError > 0 ? s.farError : s.reach > 0 ? s.reach : 0.001;
    const p = PL.page(
      { make: maker(lz, s, base, J, bb, false), tris: lz.triangles || (top ? top.indices.length : 150000) },
      J.groupOf,
      pad,
    );
    p.again = lz.keep !== true;
    L = [
      { positions: new Float32Array(0), indices: EMPTY, error: 0, empty: true, lazy: true },
      ...L.map((l, i) => ({ ...l, error: Math.max(l.error, e) })),
    ];
    for (let i = 2; i < L.length; i++)
      if (L[i].error <= L[i - 1].error) L[i] = { ...L[i], error: L[i - 1].error * 1.5 };
    pg[0] = p;
    if (!top && s.farError == null) s = { ...s, farError: e };
    if (!top && far === 'last') far = 'base';
  }
  const ns = s.stream === true ? 1 : Math.max(0, s.stream | 0);
  for (let i = lz ? 1 : 0, c = 0; i < L.length && c < ns; i++, c++)
    if (!L[i].empty && (i < L.length - 1 || far !== 'last')) pg[i] = PL.page(K.dress(L[i], base, job), J.groupOf, pad);
  const F = top
    ? K.farFor(
        J,
        s,
        far,
        L.filter((l) => !l.lazy),
        s.add ? null : rb,
        chunk,
        bb,
        false,
      )
    : { far: far === 'base' && !rb ? 'none' : far, farError: s.farError };
  let R = null;
  if (s.refine && top && !pg[0]) {
    const D = K.dress(top, base, job);
    R = PL.refine(s.refine, D.m, s);
  }
  const u = unit(J, s, free, bb.sphere, {
    L,
    pg: pg.length ? pg : null,
    R,
    errors: L.map((l) => l.error),
    nLevels: L.length,
    farMode: F.far,
    farError: Math.max(F.farError, L[L.length - 1].error),
  });
  if (rb && !s.add) u.sph = K.sphereUnion([u.sph, K.boxOf(rb.positions).sphere]);
  u.sel = u.sph;
  if (s.hold) u.hold = K.holdOf(J.views || [], u.sel, s.hold);
  u.emit = () => {
    const all = u.L;
    u.L = all.map((l, i) => (pg[i] ? { ...l, empty: true, indices: EMPTY } : l));
    const o0 = J.store.n;
    K.emitChain(J, s, u, base);
    if (R) {
      R.off = o0;
    }
    u.pgMax = Math.max(0, ...pg.map((p) => (p ? p.tris * 3 : 0)));
  };
  return true;
}
export function after(J, s, u, base, L) {
  if (!Q.on || u.tie || s.group != null || u.hide) return;
  const f = fresh(s),
    n = L.length;
  let t0 = -1;
  for (let l = u.first; l < n; l++)
    if (u.lv[l]?.length) {
      t0 = l;
      break;
    }
  if (t0 < 0) return;
  const T = u.lv[t0].length / 3,
    rb = K.real(base);
  const wantCells = s.reduce === 'cells' || s.cell > 0 || (!s.reduce && f && T > 40000);
  if (wantCells && !u.pg && !u.R && !u.proxyMesh && !u.proxy) {
    const seen = new Map();
    const ms = u.lv.map((X, l) => {
      if (!X) return null;
      if (seen.has(X)) return seen.get(X);
      const m = { P: J.store.P, I: X };
      seen.set(X, m);
      return m;
    });
    const far = u.farMode === 'base' && rb && u.farTris.length ? { P: rb.positions, I: rb.indices } : null;
    if (u.farMode === 'base' && u.farTris.length && (!rb || rb.indices.length !== u.farTris.length * 3)) return;
    const C = cells(ms, far, { size: s.cell, per: f ? 8000 : 12000, max: f ? 48 : 24, grid: true });
    if (C) {
      if (C.far) C.farT = splitFar(C, rb, u);
      u.cells = { n: C.n, sph: C.sph, cut: C.cut, farT: C.farT || null, legacy: !f, lock: !!C.lock };
      if (u.hold)
        u.cells.hold = Array.from({ length: C.n }, (_, c) =>
          K.holdOf(J.views || [], C.sph.subarray(c * 4, c * 4 + 4), s.hold),
        );
      Q.st.cells += C.n;
    }
  }
}
function splitFar(C, rb, u) {
  const key = new Map(),
    I = rb.indices;
  for (let t = 0; t < I.length; t += 3) key.set(I[t] + ',' + I[t + 1] + ',' + I[t + 2], rb.tri[t / 3]);
  return C.far.map((X) => {
    const o = new Uint32Array(X.length / 3);
    for (let t = 0; t < o.length; t++) o[t] = key.get(X[t * 3] + ',' + X[t * 3 + 1] + ',' + X[t * 3 + 2]);
    return o;
  });
}
export function grouped(J, s, L, base) {
  if (!fresh(s) || s.group == null || !(s.lazy || s.stream)) return L;
  const lz = lazyOf(s),
    pad = s.data ? J.env.data(s.data) : 0,
    job = { ...J, src: s },
    A = L.pinArea;
  L = L.slice();
  const ns = s.stream === true ? 1 : Math.max(0, s.stream | 0);
  for (let i = 0; i < ns && i < L.length - 1; i++)
    if (!L[i].empty) L[i] = { ...L[i], page: PL.page(K.dress(L[i], base, job), J.groupOf, pad) };
  if (lz && L.length) {
    const e = lz.error > 0 ? +lz.error : 0.001,
      top = L.find((l) => !l.empty);
    const bb = top ? K.boxOf(top.positions, top.indices) : null;
    const p = PL.page(
      {
        make: maker(lz, s, base, J, bb, true),
        tris: lz.triangles || Math.max(2000, (top ? top.indices.length / 3 : 1000) * 4),
      },
      J.groupOf,
      pad,
    );
    p.again = lz.keep !== true;
    p.hollow = true;
    L = [
      {
        positions: new Float32Array(0),
        normals: new Float32Array(0),
        indices: EMPTY,
        n: 0,
        error: 0,
        empty: true,
        page: p,
      },
      ...L.map((l, i) => ({ ...l, error: i ? Math.max(l.error, e * (1 + i * 0.01)) : e })),
    ];
  }
  if (A) L.pinArea = A;
  return L;
}
export function tied(units, fit) {
  const by = new Map();
  for (const u of units) if (u.tie) (by.get(u.tie) || by.set(u.tie, []).get(u.tie)).push(u);
  for (const [G, L] of by) {
    const o = L.find((u) => u.o?.fresh)?.o || L.find((u) => u.o)?.o;
    if (!o) continue;
    for (const u of L) {
      if (u.o?.cap > (o.cap || 0)) o.cap = u.o.cap;
    }
    o.film ??= L.find((u) => u.o?.film !== undefined)?.o.film;
    for (const u of L) {
      u.o = o;
      if (
        o.fresh &&
        u.shadow === 'base' &&
        !u.add &&
        !u.src?.dqShadow &&
        !u.src?.keepShadow &&
        u.team !== 'surface' &&
        S.LOD.cfg.keepBaseShadow !== true
      )
        u.shadow = 'own';
    }
    const cap = Math.max(...L.map((u) => u.o.cap || 0));
    if (cap && L[0].costAt)
      while (G.first < G.E.length - 1 && L.reduce((a, u) => a + u.costAt[G.first], 0) > cap) G.first++;
  }
}
