//
//
//

const words = (a) =>
  a.BYTES_PER_ELEMENT === 4 && !(a.byteOffset & 3)
    ? new Uint32Array(a.buffer, a.byteOffset, a.length)
    : Uint32Array.from(a, (v) => Math.round(v * 1e5));
const mix = (h, v) => Math.imul(h ^ v, 16777619);

/*                                     */
function glance(h, U, o, n) {
  h = mix(h, n);
  const st = Math.max(1, (n / 48) | 0);
  for (let i = 0; i < n; i += st) h = mix(h, U[o + i]);
  return n ? mix(h, U[o + n - 1]) : h;
}

const SKIP = new Set(['id', 'start', 'count', 'dense', 'local', 'triangles', 'tris']);
const plain = (v) => (ArrayBuffer.isView(v) ? Array.from(v) : v);
/*                                                                 */
function partKey(p) {
  if (!p) return '';
  const o = {};
  for (const k of Object.keys(p).sort()) {
    if (SKIP.has(k) || p[k] === undefined || typeof p[k] === 'function') continue;
    o[k] = plain(p[k]);
  }
  try {
    return JSON.stringify(o);
  } catch {
    return null;
  }
}
const modelKey = (m) => {
  try {
    return JSON.stringify([m.fxSurface ?? null, m.meta?.fxSurface ?? null, !!m.doubleSided]);
  } catch {
    return null;
  }
};

/*                                                                                                    */
export const sharable = (m, users) =>
  !m.mesh.instances &&
  !m.instances &&
  !m.meta?.character &&
  users.every((I) => !I.soft?.length && !I.skin && !I.charHost && !I.spec?.character && I.spec?.fxSurface == null);

//
/* 
                                                                                                         
                                      
 */
export function ledger() {
  const seen = new Map(),
    keys = new WeakMap();
  const keyOf = (u, l) => {
    let K = keys.get(u);
    if (!K) keys.set(u, (K = []));
    if (K[l] !== undefined) return K[l];
    const m = u.type === 'cluster' ? u.D.m : u.L[l],
      I = u.type === 'cluster' ? u.h.indices : m.indices;
    if (!I.length || !m.n) return (K[l] = null);
    let h = glance(2166136261, words(m.positions), 0, m.n * 3);
    h = glance(h, words(I), 0, I.length);
    if (m.uvs) h = glance(h, words(m.uvs), 0, m.n * 2);
    if (m.ao) h = glance(h, words(m.ao), 0, m.n);
    return (K[l] = (h >>> 0) + ':' + m.n + ':' + I.length + ':' + u.team + ':' + u.pk());
  };
  const each = (u, f) => {
    if (!u.pk || u.gone || u.hide) return;
    if (u.type === 'cluster') {
      if (u.D) f(0, u.cost);
      return;
    }
    if (u.type !== 'chain' || !u.L) return;
    for (let l = u.tie ? u.from() : u.first; l < u.L.length; l++) if (!u.L[l].empty) f(l, u.L[l].indices.length / 3);
  };
  return {
    /*                                                                                   */
    add(units, owner) {
      let s = 0;
      for (const u of units)
        each(u, (l, c) => {
          const k = keyOf(u, l);
          if (k == null) return;
          const o = seen.get(k);
          if (o === undefined) seen.set(k, owner);
          else if (o !== owner) s += c;
        });
      return s;
    },
    /*                                                    */
    saved(units) {
      const got = new Map();
      let s = 0;
      for (const u of units)
        each(u, (l, c) => {
          const k = keyOf(u, l);
          if (k == null) return;
          const o = got.get(k);
          if (o === undefined) got.set(k, u.own);
          else if (o !== u.own) s += c;
        });
      return s;
    },
  };
}
export function noteParts(model, units) {
  const mk = modelKey(model),
    cache = new Map();
  if (mk == null) return;
  for (const u of units) {
    if (u.part == null || u.type === 'field') continue;
    u.own = model;
    u.pk = () => {
      let k = cache.get(u.part);
      if (k === undefined) cache.set(u.part, (k = mk + partKey(model.parts[u.part])));
      return k;
    };
  }
}

//
const SPAN = 16384; //

/* 
                                                                                                 
                                                                                                                    
                               
 */
export function lay(live, assets) {
  let total = 0;
  for (const L of live) total += L.nv;
  const can = live.filter((L) => L.plan.store.blocks?.length && L.plan.share && !L.a.g.ranges.some((r) => r.set >= 0));
  if (can.length < 2) return { v: total, tris: 0, bytes: 0 };
  const ok = new Set(can);
  //
  const p0 = new Map();
  let np = 0;
  for (const a of assets) {
    p0.set(a, np);
    np += a.g.outParts.length;
  }
  const sig = new Map();
  const sigOf = (L, p) => {
    let S = sig.get(L);
    if (!S) sig.set(L, (S = []));
    if (S[p] !== undefined) return S[p];
    const g = L.a.g.outParts[p],
      raw = L.plan.model.parts[p];
    if (!g || !raw || g.zones?.length || g.deform) return (S[p] = null);
    const a = partKey(g),
      b = partKey(raw),
      c = modelKey(L.plan.model);
    return (S[p] = a == null || b == null || c == null ? null : c + a + b);
  };
  const hides = (L) =>
    (L.hides ??= L.plan.users.some((I) => I.spec?.hide?.length) || L.plan.model.parts.some((p) => p.role));
  const buckets = new Map();
  let v = 0,
    tris = 0,
    bytes = 0;
  for (const L of live) {
    const st = L.plan.store;
    L.vo = v;
    L.map = null;
    L.alias = null;
    if (!ok.has(L)) {
      v += L.nv;
      continue;
    }
    const P = new Uint32Array(st.P.buffer, st.P.byteOffset, st.n * 3),
      U = st.U;
    st.W = P;
    const alias = new Map(),
      taken = new Set(),
      got = [];
    let lo = p0.get(L.a),
      hi = lo + L.a.g.outParts.length;
    for (const b of st.blocks) {
      b.from = null;
      b.lists = null;
      b.L = L;
      if (!b.n) continue;
      let h = glance(2166136261, P, b.o * 3, b.n * 3);
      const w = b.o * 8;
      h = mix(mix(mix(h, U[w]), U[w + 3]), U[w + 6]);
      const key = (h >>> 0) + ':' + b.n;
      let list = buckets.get(key);
      if (!list) buckets.set(key, (list = []));
      for (const c of list) {
        if (c.L === L) continue;
        const Q = c.L.plan.store.W,
          V = c.L.plan.store.U,
          pairs = new Map();
        let same = true;
        for (let i = 0, x = b.o * 3, y = c.o * 3; i < b.n * 3; i++)
          if (P[x + i] !== Q[y + i]) {
            same = false;
            break;
          }
        if (!same) continue;
        let last = -1,
          lastQ = -1;
        for (let i = 0, x = b.o * 8, y = c.o * 8; i < b.n; i++, x += 8, y += 8) {
          if (
            U[x] !== V[y] ||
            U[x + 1] !== V[y + 1] ||
            U[x + 2] !== V[y + 2] ||
            U[x + 3] !== V[y + 3] ||
            U[x + 5] !== V[y + 5] ||
            U[x + 6] !== V[y + 6] ||
            U[x + 7] !== V[y + 7]
          ) {
            same = false;
            break;
          }
          const p = U[x + 4],
            q = V[y + 4];
          if (p !== last || q !== lastQ) {
            const had = pairs.get(p);
            if (had === undefined) pairs.set(p, q);
            else if (had !== q) {
              same = false;
              break;
            }
            last = p;
            lastQ = q;
          }
        }
        if (!same) continue;
        const fresh = [];
        let l2 = lo,
          h2 = hi;
        const used = new Set();
        for (const [p, q] of pairs) {
          const id = p0.get(c.L.a) + q,
            had = alias.get(p);
          if (had) {
            if (had.id !== id) {
              same = false;
              break;
            }
            continue;
          }
          if (taken.has(id) || used.has(id)) {
            same = false;
            break;
          }
          if (p !== q && hides(L)) {
            same = false;
            break;
          } //
          const s = sigOf(L, p);
          if (s == null || s !== sigOf(c.L, q)) {
            same = false;
            break;
          }
          l2 = Math.min(l2, id);
          h2 = Math.max(h2, id + 1);
          if (h2 - l2 > SPAN) {
            same = false;
            break;
          }
          used.add(id);
          fresh.push([p, { id, L: c.L, q }]);
        }
        if (!same) continue;
        for (const [p, t] of fresh) {
          alias.set(p, t);
          taken.add(t.id);
        }
        lo = l2;
        hi = h2;
        b.from = c;
        got.push(b);
        break;
      }
      if (!b.from) list.push(b);
    }
    if (!got.length) {
      for (const b of st.blocks) b.at = v + b.o;
      v += L.nv;
      continue;
    }
    const map = (L.map = new Uint32Array(st.n));
    L.alias = alias;
    let at = 0,
      n = 0;
    for (const b of st.blocks) {
      for (; at < b.o; at++) map[at] = v + n++;
      b.at = b.from ? b.from.at : v + n;
      for (let i = 0; i < b.n; i++) map[at++] = b.at + i;
      if (!b.from) n += b.n;
    }
    for (; at < st.n; at++) map[at] = v + n++;
    L.nv = n;
    v += n;
    for (const b of got) bytes += b.n * 44;
    tris += credit(L);
  }
  for (const L of live) {
    L.plan.store.W = null;
  }
  return { v, tris, bytes };
}

const listsOf = (u) => {
  if (u.proxy && u.type === 'field') return [[u.proxy, false]];
  const out = [];
  if (u.type === 'chain') {
    const s = new Set();
    for (const l of u.lv)
      if (l && l.length && !s.has(l)) {
        s.add(l);
        out.push([l, true]);
      }
  } else if (u.type === 'cluster') out.push([u.h.indices, true]);
  if (u.proxy?.length) out.push([u.proxy, false]);
  return out;
};
function blockAt(B, x) {
  let lo = 0,
    hi = B.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (B[m].o <= x) lo = m;
    else hi = m - 1;
  }
  const b = B[lo];
  return b && x >= b.o && x < b.o + b.n ? b : null;
}
function listKey(X, o) {
  let h = 2166136261;
  for (let i = 0; i < X.length; i++) h = mix(h, X[i] - o);
  return (h >>> 0) + ':' + X.length;
}
function index(L) {
  if (L.indexed) return;
  L.indexed = true;
  for (const u of L.units)
    for (const [X, counts] of listsOf(u)) {
      if (!counts) continue;
      const b = blockAt(L.plan.store.blocks, X[0]);
      if (!b) continue;
      const r = b.from || b;
      (r.lists ||= new Set()).add(listKey(X, b.o));
    }
}
/*                                                    */
function credit(L) {
  let sum = 0;
  const paid = new Set();
  for (const u of L.units) {
    let t = 0,
      by = 0;
    for (const [X, counts] of listsOf(u)) {
      const b = blockAt(L.plan.store.blocks, X[0]);
      if (!b?.from) continue;
      if (!paid.has(b)) {
        paid.add(b);
        by += b.n * 44;
      }
      if (!counts) continue;
      index(b.from.L);
      const k = listKey(X, b.o),
        S = (b.from.lists ||= new Set());
      if (S.has(k)) {
        t += X.length / 3;
        by += X.length * 4;
      } else S.add(k);
    }
    u.saved = t;
    u.savedBytes = by;
    sum += t;
  }
  return sum;
}

/*                                                                                 */
export function fillShared(L, pos, attr, v0) {
  const a = L.a,
    st = L.plan.store,
    g = a.g,
    n = g.outParts.length,
    id = new Uint32Array(n);
  for (let i = 0; i < n; i++) id[i] = a.p0 + i;
  for (const [p, t] of L.alias) {
    id[p] = t.L.a.p0 + t.q;
    a.parts[p].globalId = id[p] + 1;
  }
  for (let k = 0, w = a.v0 * 8 + 4; k < g.nV; k++, w += 8) attr[w] = id[g.attr[k * 8 + 4]];
  let o = v0 + L.vo,
    at = 0;
  const copy = (s, e) => {
    if (e <= s) return;
    pos.set(st.P.subarray(s * 3, e * 3), o * 3);
    attr.set(st.U.subarray(s * 8, e * 8), o * 8);
    for (let k = 0; k < e - s; k++) {
      const w = (o + k) * 8 + 4;
      attr[w] = id[attr[w]];
    }
    o += e - s;
  };
  for (const b of st.blocks)
    if (b.from) {
      copy(at, b.o);
      at = b.o + b.n;
    }
  copy(at, st.n);
}
