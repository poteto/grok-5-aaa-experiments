/*load8*/ import { L8 as __l8 } from './load8.js';
/*/load8*/ //
import { ATTR, oct } from './mesh_geom.js';
import { createDeformer, updateDeformer } from './mesh_deform.js';
import { normalsOf, xform } from './soft.js';
import { m4inv, m4mul } from './api.js';
import { CONFIG } from './config.js';

const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/*                                                                                                            */
export function createSoft(d, materials, index) {
  const { G, asset, hidden } = d.softGeom;
  let h;
  if (!asset) {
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
      idx: n
        ? /*load8*/ (__l8.Uint32Array || /*/load8*/ Uint32Array) /*load8*/ /*/load8*/
            .from(idx)
        : new Uint32Array(3),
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
      soft: {
        G,
        at: /*load8*/ (__l8.Int32Array || /*/load8*/ Int32Array) /*load8*/ /*/load8*/
          .from(at),
        rest,
        asset,
        parts: from.map((v) => g.attr[v * ATTR + 4]),
      },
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
  if (h.soft.reuse) return updateKept(h, s, q, look, false);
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
    M =
      MP =
      S.am ||=
        /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
          .from(ID);
    S.off = a;
    for (let k = 0; k < 3; k++) {
      const v = Math.round(P[k] / 64) * 64;
      if (a[k] !== v) moved = true;
      a[k] = M[12 + k] = v;
    }
  }
  //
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
//
//
function firstDiff(a, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return -1;
}
function lastDiff(a, b, from) {
  for (let i = b.length - 1; i > from; i--) if (a[i] !== b[i]) return i;
  return from;
}
function sameM(a, b) {
  for (let k = 0; k < 16; k++) if (a[k] !== b[k]) return false;
  return true;
}
const BOX = new Float64Array(6);
function boxInto(P, n, B) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    const x = P[k],
      y = P[k + 1],
      z = P[k + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  B[0] = x0;
  B[1] = y0;
  B[2] = z0;
  B[3] = x1;
  B[4] = y1;
  B[5] = z1;
}
function gather(P, at, n, ox, oy, oz, out) {
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    const j = at ? at[i] * 3 : k;
    out[k] = P[j] - ox;
    out[k + 1] = P[j + 1] - oy;
    out[k + 2] = P[j + 2] - oz;
  }
  return out;
}
function spread4(src, dst, i0, i1) {
  for (let i = i0, k = i0 * 3, o = i0 * 4; i < i1; i++, k += 3, o += 4) {
    dst[o] = src[k];
    dst[o + 1] = src[k + 1];
    dst[o + 2] = src[k + 2];
  }
}
//
function mark(h, c, i0, i1) {
  const sp = h.soft.span;
  if (i0 < sp[c]) sp[c] = i0;
  if (i1 > sp[c + 1]) sp[c + 1] = i1;
  h.dirty = true;
}
//
function packN(h, N, K, at, n, from, all) {
  const au = h.au;
  let a = n,
    b = -1;
  for (let i = at ? 0 : (from / 3) | 0, o = i * ATTR + 3; i < n; i++, o += ATTR) {
    const j = at ? at[i] * 3 : i * 3,
      x = N[j],
      y = N[j + 1],
      z = N[j + 2];
    if (!all && K[j] === x && K[j + 1] === y && K[j + 2] === z) continue;
    const v = oct(x, y, z);
    if (au[o] !== v) {
      au[o] = v;
      if (i < a) a = i;
      b = i;
    }
  }
  if (b >= 0) mark(h, 2, a, b + 1);
  K.set(N);
}

//
function updateKept(h, s, q, look, follows) {
  const S = h.soft,
    G = S.G,
    P = s.P,
    Q = q.P;
  h.visible = h.indexCount > 0;
  if (!h.visible) return;
  let M = s.M,
    MP = q.M || s.M;
  S.off = null;
  if (!M) {
    const a = h.anchor;
    M =
      MP =
      S.am ||=
        /*load8*/ (__l8.Float32Array || /*/load8*/ Float32Array) /*load8*/ /*/load8*/
          .from(ID);
    S.off = a;
    for (let k = 0; k < 3; k++) a[k] = M[12 + k] = Math.round(P[k] / 64) * 64;
  }
  let R = Q;
  S.M = M;
  if (MP !== M && !sameM(MP, M)) R = xform(m4mul(m4inv(M), MP), Q, (S.tmp ||= new Float32Array(Q.length)));
  const idle = P === G.rest && R === G.rest && !s.N;
  h.castShadow = (h.desc.castShadow ?? true) && look?.castShadow !== false;
  S.look = look;
  S.temp = s.temp;
  const n = h.nV,
    n3 = n * 3,
    sp = (S.span ||= new Int32Array(6));
  if (S.direct === undefined) {
    S.direct = true;
    if (S.at)
      for (let i = 0; i < n; i++)
        if (S.at[i] !== i) {
          S.direct = false;
          break;
        }
  }
  const direct =
    S.direct && !S.off && P instanceof Float32Array && R instanceof Float32Array && P.length === n3 && R.length === n3;
  const at = S.at,
    ox = S.off ? S.off[0] : 0,
    oy = S.off ? S.off[1] : 0,
    oz = S.off ? S.off[2] : 0;
  const first = !S.kR;
  if (first) {
    S.kR = new Float32Array(n3);
    S.kN = new Float32Array(G.n * 3);
    S.lo = [0, 0, 0];
    S.hi = [0, 0, 0];
    S.kMode = -1;
    S.r0 = 0;
    S.r1 = 0;
  }
  if (!direct && !S.gP) {
    S.gP = new Float32Array(n3);
    S.gR = new Float32Array(n3);
  }
  //
  if (S.up !== h.gidx || !h.gidx) {
    S.up = h.gidx;
    sp[0] = sp[2] = sp[4] = 0;
    sp[1] = sp[3] = sp[5] = n;
    h.dirty = true;
  } else if (!h.dirty) {
    sp[0] = sp[2] = sp[4] = n;
    sp[1] = sp[3] = sp[5] = 0;
  }
  //
  const rs = direct ? R : gather(R, at, n, ox, oy, oz, S.gR);
  let r0 = 0,
    r1 = 0,
    d0 = -1;
  const chain = !first && follows && direct && S.kDirect && R === Q;
  if (first) {
    r1 = n;
    d0 = 0;
  } else if (chain) {
    r0 = S.r0;
    r1 = S.r1;
    if (r1 > r0) d0 = r0 * 3;
  } else if ((d0 = firstDiff(rs, S.kR)) >= 0) {
    r0 = (d0 / 3) | 0;
    r1 = ((lastDiff(rs, S.kR, d0) / 3) | 0) + 1;
  }
  if (d0 >= 0) {
    S.kR.set(rs.subarray(r0 * 3, r1 * 3), r0 * 3);
    spread4(S.kR, h.prev, r0, r1);
    mark(h, 4, r0, r1);
  }
  //
  const src = direct ? P : gather(P, at, n, ox, oy, oz, S.gP);
  d0 = first ? 0 : firstDiff(src, h.pos);
  const moved = d0 >= 0;
  let i0 = 0,
    i1 = 0;
  if (moved) {
    i0 = (d0 / 3) | 0;
    i1 = first ? n : ((lastDiff(src, h.pos, d0) / 3) | 0) + 1;
    h.pos.set(src.subarray(i0 * 3, i1 * 3), i0 * 3);
    mark(h, 0, i0, i1);
    boxInto(h.pos, n, BOX);
    for (let k = 0; k < 3; k++) {
      S.lo[k] = BOX[k];
      S.hi[k] = BOX[3 + k];
    }
  }
  //
  if (chain) {
    S.r0 = i0;
    S.r1 = i1;
  } else if (R === P) S.r0 = S.r1 = 0;
  else {
    S.r0 = 0;
    S.r1 = n;
  }
  //
  const mode = idle && at ? 0 : s.N ? 1 : 2;
  if (mode === 0) {
    if (S.kMode !== 0) {
      for (let i = 0, o = 3; i < n; i++, o += ATTR) h.au[o] = h.au[o + 4];
      mark(h, 2, 0, n);
    }
  } else {
    let N = s.N;
    if (mode === 2) {
      let ch = S.kMode !== 2 || moved || S.kRest !== (P === G.rest) || S.kDirect !== direct;
      if (!direct) {
        if (S.kP?.length !== P.length) {
          S.kP = new Float32Array(P.length);
          ch = true;
        }
        if (!ch) ch = firstDiff(P, S.kP) >= 0;
        if (ch) S.kP.set(P);
      }
      N = ch ? normalsOf(G, P) : null;
    }
    if (N) {
      const all = S.kMode <= 0 || N.length !== S.kN.length;
      //
      const rest =
        N === G.nrm ||
        (G.info && N === G.info.normals && N.buffer === G.nrm.buffer && N.byteOffset === G.nrm.byteOffset);
      if (all) {
        if (N.length !== S.kN.length) S.kN = new Float32Array(N.length);
        packN(h, N, S.kN, at, n, 0, true);
      } else if (!(rest && S.kFixed)) {
        const e = firstDiff(N, S.kN);
        if (e >= 0) packN(h, N, S.kN, at, n, e, false);
      }
      S.kFixed = rest;
    }
    S.kRest = P === G.rest;
  }
  S.kDirect = direct;
  S.kMode = mode;
  S.idle = idle;
  place(h, M);
}
/*                                     */
export function uploadSoft(Q, scene, h) {
  const sp = h.soft.span;
  if (sp[1] > sp[0]) Q.writeBuffer(scene.bs[0], (h.v0 + sp[0]) * 12, h.pos, sp[0] * 3, (sp[1] - sp[0]) * 3);
  if (sp[3] > sp[2]) Q.writeBuffer(scene.bs[1], (h.v0 + sp[2]) * ATTR * 4, h.au, sp[2] * ATTR, (sp[3] - sp[2]) * ATTR);
  if (sp[5] > sp[4])
    Q.writeBuffer(scene.prev, (h.v0 - scene.defBase + sp[4]) * 16, h.prev, sp[4] * 4, (sp[5] - sp[4]) * 4);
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
  const G0 = globalThis.__cfg || {},
    pc = { ...CONFIG.perfConfig, ...G0.config?.perfConfig, ...G0.perfConfig },
    pre = G0.config?.preload ?? CONFIG.preload;
  const reuse = pc.softReuse !== false && pc.lean !== false && pre !== false && pre !== 'off';
  const all = W.deformers.filter((d) => d.X).map((d) => d.X),
    add = (X, G, asset, hidden) => {
      const h = mesh.addDeformer({ ...X.d, X: undefined, softGeom: { G, asset, hidden } });
      if (reuse) h.soft.reuse = true;
      return h;
    };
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
  //
  //
  const now = (X, st, G) => {
    const s = W.soft.sample(X, st, G, 0);
    if (reuse) X.real = !!s;
    return s;
  };
  const agree = (K, q) =>
    !!q &&
    q.I === K.I &&
    q.G === K.G &&
    (q.P === K.G.rest) === (K.P === K.G.rest) &&
    !q.M === !K.M &&
    (!q.M || sameM(q.M, K.M)) &&
    (q.P === K.P || firstDiff(q.P, K.P) < 0);
  const before = (X, pst, G, s) => {
    const K = X.kept;
    if (K && K.ok && K.G === G && K.t === pst.f.t && K.si === pst.f.shotIndex && K.local === pst.f.local) {
      if (++K.n > 240 || K.n % 60 !== 1) return K;
      const N = s.N && s.N.slice(),
        q = W.soft.sample(X, pst, G, 1);
      if (!agree(K, q) || (N && firstDiff(N, s.N) >= 0)) K.bad = true;
      return q;
    }
    return W.soft.sample(X, pst, G, 1);
  };
  const hold = (X, h, s, st) => {
    const K = (X.kept ||= { m: new Float64Array(16), b: null, n: 0, bad: false });
    if (K.bad) {
      K.ok = false;
      return;
    }
    K.ok = X.real && h.visible;
    if (!K.ok) return;
    K.t = st.f.t;
    K.si = st.f.shotIndex;
    K.local = st.f.local;
    K.G = s.G;
    K.I = s.I;
    K.h = h;
    if (s.P === s.G.rest) K.P = s.P;
    else if (h.soft.kDirect)
      K.P = h.pos; //
    else {
      if (K.b?.length !== s.P.length) K.b = new Float32Array(s.P.length);
      K.b.set(s.P);
      K.P = K.b;
    }
    if (s.M) {
      K.m.set(s.M);
      K.M = K.m;
    } else K.M = null;
  };
  const show = (X, h, s, pst, st, look) => {
    let q = pst === st ? s : reuse ? before(X, pst, h.soft.G, s) : W.soft.sample(X, pst, h.soft.G, 1);
    if (q && q.I !== s.I) q = s;
    if (X.live !== h) off(X);
    X.live = h;
    if (reuse) {
      updateKept(h, s, q || s, look, !!q && q === X.kept && q.h === h);
      hold(X, h, s, st);
    } else updateSoft(h, s, q || s, look);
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
        let s = now(p.X, st, p.G);
        //
        if (!s && !draw.dynamic)
          s = {
            P: p.G.rest,
            M: st.grp[I.index][Math.max(0, I.groups.indexOf(p.G.group))],
            G: p.G,
            I,
            N: null,
            temp: 0,
          };
        if (!s) continue;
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
          const s = now(X, st, null);
          if (s) show(X, X.only, s, pst, st, null);
        }
    },
    mask(I, e, si) {
      const L = I.skin?.get(si);
      return L ? hide(e, L) : e.hid;
    },
  };
}
