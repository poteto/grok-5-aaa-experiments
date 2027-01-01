import { ATTR, oct } from './mesh_geom.js';
import { createDeformer, updateDeformer } from './mesh_deform.js';
import { normalsOf, xform } from './soft.js';
import { m4inv, m4mul } from './api.js';
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/*                                                                                                            */
export function createSoft(d, materials, index) {
  const { G, asset, hidden } = d.softGeom;
  let h;
  if (asset && G.direct) {
    const g = asset.g,
      n = g.nV,
      ab = new ArrayBuffer(Math.max(1, n) * ATTR * 4),
      au = new Uint32Array(ab),
      parts = new Uint32Array(n);
    au.set(g.attr.subarray(0, n * ATTR));
    let at = null;
    if (n > G.n) {
      at = Int32Array.from({ length: n }, (_, i) => i);
      for (let k = 0; k < g.idx.length; k++) if (g.idx[k] >= G.n) at[g.idx[k]] = G.idx[k];
    }
    for (let i = 0; i < n; i++) {
      const o = i * ATTR;
      parts[i] = au[o + 4];
      au[o + 6] &= 0xffff;
      au[o + 7] = au[o + 3];
    }
    h = {
      id: d.id,
      kind: 'mesh',
      index,
      cap: n,
      ring: 1,
      nV: n,
      idx: g.idx,
      af: new Float32Array(ab),
      au,
      dynamic: false,
      desc: d,
      indexCount: g.idx.length,
      doubleSided: g.doubleSided,
      pos: new Float32Array(n * 3),
      prev: new Float32Array(n * 4),
      anchor: [0, 0, 0],
      sphere: [0, 0, 0, 0],
      part: { ...g.outParts[0], zones: [] },
      soft: { G, at, rest: g.P, asset, parts },
    };
  } else if (!asset) {
    let uvs = d.uvs;
    if (uvs && G.more?.length) {
      uvs = new Float32Array(G.n * 2);
      uvs.set(d.uvs);
      G.more.forEach((v, j) => uvs.copyWithin((G.given + j) * 2, v * 2, v * 2 + 2));
    }
    h = createDeformer({ ...d, softGeom: null, kind: 'mesh', count: G.n, indices: G.idx, uvs }, materials, index);
    h.desc = d;
    updateDeformer(h, G.rest, G.rest, null, null, true);
    for (let i = 0; i < G.n; i++)
      h.au[i * ATTR + 7] = G.loose ? 0 : oct(G.nrm[i * 3], G.nrm[i * 3 + 1], G.nrm[i * 3 + 2]);
    h.soft = { G, at: null, rest: G.rest };
  } else {
    const g = asset.g,
      want = new Set(G.partIds.filter((id) => !hidden?.has(id)).map((id) => g.byId.get(id))),
      map = new Map(),
      at = [],
      from = [],
      idx = [];
    let byPos = null;
    const find = (v) => {
      if (v < G.map.length && G.map[v] >= 0) return G.map[v];
      if (!byPos) {
        byPos = new Map();
        for (let i = 0; i < G.n; i++) byPos.set(`${G.rest[i * 3]},${G.rest[i * 3 + 1]},${G.rest[i * 3 + 2]}`, i);
      }
      return byPos.get(`${g.P[v * 3]},${g.P[v * 3 + 1]},${g.P[v * 3 + 2]}`) ?? -1;
    };
    const r = g.ranges.find((r) => r.set < 0);
    for (let t = r ? r.start : 0; r && t < r.start + r.count; t += 3) {
      if (!want.has(g.attr[g.idx[t] * ATTR + 4])) continue;
      const tri = [0, 1, 2].map((k) => {
        const v = g.idx[t + k];
        let j = map.get(v);
        if (j === undefined) {
          const s = find(v);
          j = s < 0 ? -1 : at.length;
          if (s >= 0) {
            at.push(s);
            from.push(v);
          }
          map.set(v, j);
        }
        return j;
      });
      if (!tri.includes(-1)) idx.push(...tri);
    }
    const n = at.length,
      ab = new ArrayBuffer(Math.max(1, n) * ATTR * 4),
      au = new Uint32Array(ab),
      rest = new Float32Array(n * 3);
    from.forEach((v, i) => {
      const o = i * ATTR;
      au.set(g.attr.subarray(v * ATTR, v * ATTR + ATTR), o);
      au[o + 6] &= 0xffff;
      au[o + 7] = au[o + 3];
      rest.set(g.P.subarray(v * 3, v * 3 + 3), i * 3);
    });
    h = {
      id: d.id,
      kind: 'mesh',
      index,
      cap: n,
      ring: 1,
      nV: n,
      idx: n ? Uint32Array.from(idx) : new Uint32Array(3),
      af: new Float32Array(ab),
      au,
      dynamic: false,
      desc: d,
      indexCount: idx.length,
      doubleSided: g.doubleSided,
      pos: new Float32Array(n * 3),
      prev: new Float32Array(n * 4),
      anchor: [0, 0, 0],
      sphere: [0, 0, 0, 0],
      part: { ...g.outParts[0], zones: [] },
      soft: { G, at: Int32Array.from(at), rest, asset, parts: from.map((v) => g.attr[v * ATTR + 4]) },
    };
  }
  Object.assign(h, { visible: false, dirty: false, idirty: false, uvReady: true, react: 0 });
  return h;
}
export function commitSoft(h) {
  const s = h.soft;
  if (s.asset && s.parts)
    s.parts.forEach((p, i) => {
      h.au[i * ATTR + 4] = p + s.asset.p0;
    });
}
/*                                                               */
export function updateSoft(h, s, q, look) {
  const S = h.soft,
    G = S.G,
    P = s.P,
    Q = q.P;
  h.visible = h.indexCount > 0;
  if (!h.visible) return;
  let M = s.M,
    MP = q.M || s.M,
    moved = false;
  S.off = null;
  if (!M) {
    const a = h.anchor;
    M = MP = S.am ||= Float32Array.from(ID);
    S.off = a;
    for (let k = 0; k < 3; k++) {
      const v = Math.round(P[k] / 64) * 64;
      if (a[k] !== v) moved = true;
      a[k] = M[12 + k] = v;
    }
  }
  let R = Q;
  S.M = M;
  let same = MP === M;
  if (!same) {
    same = true;
    for (let k = 0; k < 16; k++)
      if (MP[k] !== M[k]) {
        same = false;
        break;
      }
  }
  if (!same) R = xform(m4mul(m4inv(M), MP), Q, (S.tmp ||= new Float32Array(Q.length)));
  const idle = P === G.rest && R === G.rest && !s.N;
  h.castShadow = (h.desc.castShadow ?? true) && look?.castShadow !== false;
  S.look = look;
  S.temp = s.temp;
  if (idle && S.idle && !moved) {
    place(h, M);
    h.dirty = true;
    return;
  }
  S.idle = idle;
  const N = s.N || normalsOf(G, P),
    at = S.at,
    o = S.off || [0, 0, 0],
    lo = (S.lo ||= [0, 0, 0]),
    hi = (S.hi ||= [0, 0, 0]);
  if (G.direct) {
    const H = h.pos,
      V = h.prev,
      U = h.au;
    let x0 = 1e30,
      y0 = 1e30,
      z0 = 1e30,
      x1 = -1e30,
      y1 = -1e30,
      z1 = -1e30;
    if (!at) H.set(P.length === H.length ? P : P.subarray(0, H.length));
    for (let i = 0, k = 0; i < h.nV; i++, k += 3) {
      const j = at ? at[i] * 3 : k,
        x = P[j],
        y = P[j + 1],
        z = P[j + 2];
      if (at) {
        H[k] = x;
        H[k + 1] = y;
        H[k + 2] = z;
      }
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      V[i * 4] = R[j];
      V[i * 4 + 1] = R[j + 1];
      V[i * 4 + 2] = R[j + 2];
      U[i * ATTR + 3] = oct(N[j], N[j + 1], N[j + 2]);
    }
    lo[0] = x0;
    lo[1] = y0;
    lo[2] = z0;
    hi[0] = x1;
    hi[1] = y1;
    hi[2] = z1;
    place(h, M);
    h.dirty = true;
    return;
  }
  lo.fill(Infinity);
  hi.fill(-Infinity);
  for (let i = 0, k = 0; i < h.nV; i++, k += 3) {
    const j = at ? at[i] * 3 : k,
      x = P[j] - o[0],
      y = P[j + 1] - o[1],
      z = P[j + 2] - o[2];
    h.pos[k] = x;
    h.pos[k + 1] = y;
    h.pos[k + 2] = z;
    if (x < lo[0]) lo[0] = x;
    if (x > hi[0]) hi[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (y > hi[1]) hi[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (z > hi[2]) hi[2] = z;
    h.prev[i * 4] = R[j] - o[0];
    h.prev[i * 4 + 1] = R[j + 1] - o[1];
    h.prev[i * 4 + 2] = R[j + 2] - o[2];
    h.au[i * ATTR + 3] = idle && at ? h.au[i * ATTR + 7] : oct(N[j], N[j + 1], N[j + 2]);
  }
  place(h, M);
  h.dirty = true;
}
function place(h, m) {
  const { lo, hi } = h.soft,
    c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2),
    sc = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
  h.sphere = [
    m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12],
    m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13],
    m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14],
    (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2) * sc + 0.01,
  ];
}
/*                                              */
globalThis.__charSoftHook = true;
export function softDraws(W, mesh, film, S, hiddenOf) {
  const all = W.deformers.filter((d) => d.X).map((d) => d.X),
    add = (X, G, asset, hidden) => mesh.addDeformer({ ...X.d, X: undefined, softGeom: { G, asset, hidden } });
  for (const X of all) {
    X.hs = new Map();
    X.live = null;
    if (X.host == null) {
      X.only = add(X, X.main, null);
      continue;
    }
    for (const I of W.instances)
      if (I.soft?.includes(X))
        for (const [si, s] of film.shots.entries()) {
          if (!X.on.has(s.id) || S.get(X.host, W.fAt(s.start, si)) !== I) continue;
          const e = I.assets[I.lodFor[si]],
            G = W.soft.geoAt(X, e.m);
          if (!G) continue;
          let h = X.hs.get(e.m);
          if (!h) X.hs.set(e.m, (h = add(X, G, e.a, hiddenOf(I, e.m))));
          (I.skin ||= new Map()).set(si, [...(I.skin.get(si) || []), { X, G, h }]);
        }
  }
  const off = (X) => {
    if (X.live) {
      X.live.visible = false;
      X.live = null;
    }
  };
  const show = (X, h, s, pst, st, look) => {
    let q = pst === st ? s : W.soft.sample(X, pst, h.soft.G, 1);
    if (q && q.I !== s.I) q = s;
    if (X.live !== h) off(X);
    X.live = h;
    updateSoft(h, s, q || s, look);
    return true;
  };
  const merges = new WeakMap();
  const hide = (e, ids) => {
    let m = merges.get(e);
    if (!m || m.base !== e.hid) merges.set(e, (m = { base: e.hid, c: new Map() }));
    const k = ids.map((p) => p.X.d.id).join('\n');
    let v = m.c.get(k);
    if (!v) m.c.set(k, (v = new Set([...(e.hid || []), ...ids.flatMap((p) => p.G.partIds)])));
    return v;
  };
  return {
    begin() {
      for (const X of all) off(X);
    },
    /*                                                                      */
    host(I, e, draw, st, pst) {
      const L = I.skin?.get(st.f.shotIndex);
      if (!L) return;
      const on = [];
      for (const p of L) {
        if (p.h.ch) {
          if (p.h.ch.show(p, I, e, draw, st, pst)) on.push(p);
          continue;
        }
        let s = W.soft.sample(p.X, st, p.G, 0);
        if (!s && !draw.dynamic)
          s = {
            P: p.G.rest,
            M: st.grp[I.index][Math.max(0, I.groups.indexOf(p.G.group))],
            G: p.G,
            I,
            N: null,
            temp: 0,
          };
        if (!s) {
          if (p.G.direct) on.push(p);
          continue;
        }
        on.push(p);
        show(p.X, p.h, s, pst, st, draw);
      }
      if (on.length) draw.hidden = hide(e, on);
    },
    /*                                                        */
    keep(I, si) {
      return !!I.skin?.has(si);
    },
    free(st, pst) {
      for (const X of all)
        if (X.only) {
          const s = W.soft.sample(X, st, null, 0);
          if (s) show(X, X.only, s, pst, st, null);
        }
    },
    mask(I, e, si) {
      const L = I.skin?.get(si);
      return L ? hide(e, L) : e.hid;
    },
  };
}
