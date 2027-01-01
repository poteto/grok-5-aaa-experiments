import { interpolate, normalsOf } from './lod_densify.js';
import { refine } from './lod_soft_sub.js';
import { buildChain, weld } from './lod_cluster.js';
import * as SH from './lod_shared.js';
import { toMesh, subset, locator, bindTo, carry, farOf, measureError, reduceOpts, boundsOf } from './lod_shared.js';
const V3 = typeof SH.keepOpts === 'function';
const now = () => performance.now();
export const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const f32 = (a) =>
  !a
    ? null
    : a instanceof Float32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Float32Array.from(Array.from(a).flat(2))
        : Float32Array.from(a);
const MAXD = 4;
/*                                                                                        */
export function bindDense(d) {
  const n = d.n,
    par = d.parents,
    tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3);
  const ids = new Int32Array(6),
    ws = new Float64Array(6);
  for (let i = 0; i < n; i++) {
    if (i < d.sourceCount) {
      tri[i * 3] = tri[i * 3 + 1] = tri[i * 3 + 2] = i;
      bary[i * 3] = 1;
      continue;
    }
    let m = 0;
    for (let s = 0; s < 2; s++) {
      const p = par[i * 2 + s] * 3;
      for (let k = 0; k < 3; k++) {
        const w = bary[p + k] * 0.5;
        if (w <= 0) continue;
        const v = tri[p + k];
        let j = 0;
        while (j < m && ids[j] !== v) j++;
        if (j === m) {
          ids[m] = v;
          ws[m++] = 0;
        }
        ws[j] += w;
      }
    }
    for (let a = 0; a < m; a++)
      for (let b = a + 1; b < m; b++)
        if (ws[b] > ws[a]) {
          const t = ws[a];
          ws[a] = ws[b];
          ws[b] = t;
          const u = ids[a];
          ids[a] = ids[b];
          ids[b] = u;
        }
    const c = Math.min(m, 3);
    let sum = 0;
    for (let k = 0; k < c; k++) sum += ws[k];
    for (let k = 0; k < 3; k++) {
      tri[i * 3 + k] = ids[k < c ? k : 0];
      bary[i * 3 + k] = k < c ? ws[k] / sum : 0;
    }
  }
  return { tri, bary };
}
/*                                                                            */
function shadeGroups(id, nw, N, n) {
  const g = new Int32Array(n),
    head = new Int32Array(nw).fill(-1),
    next = new Int32Array(n).fill(-1),
    rep = [];
  for (let i = 0; i < n; i++) {
    let h = head[id[i]],
      hit = -1;
    while (h >= 0) {
      const r = rep[h] * 3;
      if (N[r] * N[i * 3] + N[r + 1] * N[i * 3 + 1] + N[r + 2] * N[i * 3 + 2] > 0.8) {
        hit = h;
        break;
      }
      h = next[h];
    }
    if (hit < 0) {
      hit = rep.length;
      rep.push(i);
      next[hit] = head[id[i]];
      head[id[i]] = hit;
    }
    g[i] = hit;
  }
  return { g, count: rep.length };
}
function groupNormals(P, I, G) {
  const A = new Float32Array(G.count * 3),
    g = G.g;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const o = g[I[t + k]] * 3;
      A[o] += x;
      A[o + 1] += y;
      A[o + 2] += z;
    }
  }
  for (let i = 0; i < A.length; i += 3) {
    const l = Math.sqrt(A[i] * A[i] + A[i + 1] * A[i + 1] + A[i + 2] * A[i + 2]);
    if (l > 0) {
      A[i] /= l;
      A[i + 1] /= l;
      A[i + 2] /= l;
    }
  }
  return A;
}
const moved = (O, from) => {
  const M = new Float32Array(O.length);
  for (let i = 0; i < M.length; i++) M[i] = from[i] + O[i];
  return M;
};
const norm = (A, D) => {
  const R = new Float32Array(A.length);
  for (let i = 0; i < A.length; i += 3) {
    const x = A[i] + D[i],
      y = A[i + 1] + D[i + 1],
      z = A[i + 2] + D[i + 2],
      l = Math.sqrt(x * x + y * y + z * z) || 1;
    R[i] = x / l;
    R[i + 1] = y / l;
    R[i + 2] = z / l;
  }
  return R;
};
/*                                                                                   */
function bender(P, N, I, n, W) {
  W ||= weld({ positions: P, indices: I });
  const SG = shadeGroups(W.id, W.count, N, n),
    A0 = groupNormals(P, I, SG);
  let agree = 0;
  for (let i = 0; i < n; i += 7) {
    const g = SG.g[i] * 3;
    agree += A0[g] * N[i * 3] + A0[g + 1] * N[i * 3 + 1] + A0[g + 2] * N[i * 3 + 2];
  }
  const sg = agree < 0 ? -1 : 1;
  return (M) => {
    const A1 = groupNormals(M, I, SG),
      D = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const g = SG.g[i] * 3;
      for (let k = 0; k < 3; k++) D[i * 3 + k] = sg * (A1[g + k] - A0[g + k]);
    }
    return D;
  };
}

/* 
                                                                                                          
                                                                                                
 */
export function mapSampler(map, o = {}) {
  const w = map.width,
    h = map.height ?? map.width,
    D = map.data;
  if (!D || !(w > 0) || !(h > 0)) throw new Error('map needs width, height and data');
  const sc =
    D instanceof Uint8Array || D instanceof Uint8ClampedArray ? 1 / 255 : D instanceof Uint16Array ? 1 / 65535 : 1;
  const ch = Math.max(1, Math.round(D.length / (w * h))),
    scale = map.scale ?? map.depth ?? 1,
    bias = map.bias ?? 0;
  const [u0, v0, u1, v1] = map.rect || [0, 0, 1, 1],
    rep = !!map.repeat,
    du = u1 - u0 || 1,
    dv = v1 - v0 || 1;
  const said = map.wrapU ?? map.wrap ?? map.repeatU,
    wu = rep || !!(said ?? o.wrapU),
    wv = rep || !!map.wrapV;
  const tu = o.clampAll ? Infinity : Math.max(4 / w, 0.04),
    tv = o.clampAll ? Infinity : Math.max(4 / h, 0.04),
    bounded = !!map.rect && !rep;
  const at = (x, y) => {
    x = wu ? ((x % w) + w) % w : x < 0 ? 0 : x >= w ? w - 1 : x;
    y = wv ? ((y % h) + h) % h : y < 0 ? 0 : y >= h ? h - 1 : y;
    return D[(y * w + x) * ch] * sc;
  };
  const f = (u, v) => {
    let s = (u - u0) / du,
      t = (v - v0) / dv;
    if (bounded) {
      if ((!wu && (s < -tu || s > 1 + tu)) || (!wv && (t < -tv || t > 1 + tv))) return 0;
      if (wu && !rep && said == null && (s < -0.5 || s > 1.5)) return 0;
    }
    if (wu) s -= Math.floor(s);
    else s = s < 0 ? 0 : s > 1 ? 1 : s;
    if (wv) t -= Math.floor(t);
    else t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = s * w - 0.5,
      y = t * h - 0.5,
      xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi;
    const a = at(xi, yi),
      b = at(xi + 1, yi),
      c = at(xi, yi + 1),
      d = at(xi + 1, yi + 1);
    return ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy - bias) * scale;
  };
  f.covers = (u, v) => {
    const s = (u - u0) / du,
      t = (v - v0) / dv;
    return !bounded || ((wu || (s >= -1e-4 && s <= 1 + 1e-4)) && (wv || (t >= -1e-4 && t <= 1 + 1e-4)));
  };
  return f;
}
/*                                                                                                    */
function fitOf(map, base, W, pick) {
  if (!map.rect || map.repeat || !base.uvs) return {};
  const [u0, v0, u1, v1] = map.rect,
    du = u1 - u0,
    dv = v1 - v0,
    U = base.uvs;
  let lo = Infinity,
    hi = -Infinity,
    lo2 = Infinity,
    hi2 = -Infinity,
    cnt = 0;
  const span = new Map();
  for (let i = 0; i < base.n; i++) {
    if (pick && !pick(i)) continue;
    cnt++;
    const s = (U[i * 2] - u0) / du,
      t = (U[i * 2 + 1] - v0) / dv;
    if (s < lo) lo = s;
    if (s > hi) hi = s;
    if (t < lo2) lo2 = t;
    if (t > hi2) hi2 = t;
    const g = W.id[i],
      e = span.get(g);
    if (!e) span.set(g, [s, s]);
    else {
      if (s < e[0]) e[0] = s;
      if (s > e[1]) e[1] = s;
    }
  }
  if (!cnt) return {};
  let seams = 0;
  for (const e of span.values()) if (e[1] - e[0] > 0.9 && e[1] - e[0] < 1.1) seams++;
  const m = 0.12;
  return { wrapU: seams >= 3, clampAll: lo > -m && hi < 1 + m && lo2 > -m && hi2 < 1 + m };
}

function areaOf(P, I) {
  let A = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    A += Math.sqrt(x * x + y * y + z * z) / 2;
  }
  return A;
}
/*                                                                                      */
export function estimate(base, edge, k = 1) {
  const P = base.positions,
    I = base.indices,
    T = I.length / 3,
    st = Math.max(1, Math.floor(T / 2000));
  let sum = 0;
  const L = (a, b) => Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
  const cuts = (r) => (r > 1 ? 2 ** Math.ceil(Math.log2(r) - 1e-6) : 1);
  for (let t = 0; t < T; t += st) {
    const i = I[t * 3],
      j = I[t * 3 + 1],
      l = I[t * 3 + 2],
      a = i * 3,
      b = j * 3,
      c = l * 3,
      e = Math.min(edge[i], edge[j], edge[l]) * k;
    const x = cuts(L(a, b) / e),
      y = cuts(L(b, c) / e),
      z = cuts(L(c, a) / e),
      mx = Math.max(x, y, z),
      mn = Math.min(x, y, z);
    sum += mx * Math.max(mn, (x + y + z - mx - mn) * 0.75);
  }
  return sum * st;
}
const eachOf = (d, o) => o.each || [{ d, drive: o.drive, localVertex: o.localVertex }];
/*                                                                                                  */
export function edgesOf(base, d, o = {}) {
  const each = eachOf(d, o),
    dflt = o.edge ?? 0.005,
    out = new Float32Array(base.n),
    P = base.positions;
  for (let i = 0; i < base.n; i++) {
    let e = each[each.length > 1 ? Math.min(base.owner[i], each.length - 1) : 0].d.edge ?? dflt;
    if (typeof e === 'function') e = +e(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    if (!(e > 0)) e = dflt;
    if (o.floor && o.floor[i] > e) e = o.floor[i];
    out[i] = e;
  }
  return out;
}
/*                                                                                                                  */
function shadeOf(d, more) {
  const a = d?.ao ?? more,
    c = d?.cavity;
  const one = (x, dark) =>
    isObj(x) && x.data
      ? { map: x, dark }
      : typeof x === 'function'
        ? { fn: x, dark }
        : x
          ? { k: x === true ? 0.5 : +x || 0 }
          : null;
  return a ? one(a, false) : c ? one(c, true) : null;
}
/*                                                                                                 */
export const mapped = (d, o = {}) =>
  eachOf(d, o).every(
    (e) =>
      isObj(e.d) &&
      e.d.adaptive !== false &&
      layersOf(e.d).length &&
      layersOf(e.d).every((L) => L.map && typeof L.fn !== 'function'),
  );

const driveOf = (L) => L?.drive || null;
const layersOf = (d) => [d, ...list(d.layers)].filter((L) => L && (L.map || typeof L.fn === 'function'));
const driveKey = (dr) => {
  if (!dr) return '';
  if (typeof dr === 'function') return 'f' + idOf(dr);
  if (Array.isArray(dr)) return dr.map(driveKey).join('+');
  return Object.keys(dr)
    .sort()
    .map((k) => k + '=' + (typeof dr[k] === 'function' ? 'f' + idOf(dr[k]) : JSON.stringify(dr[k])))
    .join(',');
};
/* 
                                                                                                             
                                                                                                                         
                                                                                                    
 */
export function displaceBound(base, d, o = {}) {
  const flat = new Set(list(o.flat));
  const each = eachOf(d, o);
  const edge = o.edges || edgesOf(base, d, o);
  const smooth = Math.max(...each.map((e) => +e.d.smooth || 0));
  let BW = null;
  const baseWeld = () => (BW ||= weld({ positions: base.positions, indices: base.indices }));
  const chans = [],
    byKey = new Map();
  const plan = each.map((e, s) =>
    layersOf(e.d).map((L, li) => {
      const dr = driveOf(L) || driveOf(e.d) || e.drive || null;
      let ch = -1;
      if (dr) {
        const min = Math.min(1, Math.max(0, +(dr.min ?? L.min ?? e.d.min ?? 0) || 0)),
          key = driveKey(dr) + '|' + min;
        ch = byKey.get(key);
        if (ch === undefined) {
          if (chans.length < MAXD) {
            ch = chans.length;
            chans.push({ drive: dr, min, slot: s, li, D: null });
            byKey.set(key, ch);
          } else ch = -1;
        }
      }
      const S = L.map
        ? mapSampler(L.map, fitOf(L.map, base, baseWeld(), each.length > 1 ? (i) => base.owner[i] === s : null))
        : null;
      return { S, fn: typeof L.fn === 'function' ? L.fn : null, gain: L.gain ?? L.weight ?? 1, ch };
    }),
  );
  const shades = each.map((e, s) => {
    const q = shadeOf(e.d, o.ao);
    if (q?.map)
      q.S = mapSampler(q.map, fitOf(q.map, base, baseWeld(), each.length > 1 ? (i) => base.owner[i] === s : null));
    return q;
  });
  const cap = Math.max(base.indices.length / 3, d.maxTriangles || o.maxTriangles || 4e5),
    adapt = o.adaptive !== false && !!base.uvs && mapped(d, o) && !shades.some((q) => q?.fn);
  let relief = null,
    tol = 0;
  if (adapt) {
    const lit = shades.some((q) => q?.S);
    relief = (u, v, s) => {
      const L = plan[s];
      let h = 0;
      for (let k = 0; k < L.length; k++) h += L[k].S(u, v) * L[k].gain;
      if (lit && shades[s]?.S) h += shades[s].S(u, v) * 0.001;
      return h;
    };
    let e0 = Infinity;
    for (let i = 0; i < base.n; i++) if (edge[i] < e0) e0 = edge[i];
    tol = o.tol || Math.min(0.0005, Math.max(0.00003, (isFinite(e0) ? e0 : 0.004) / 40));
  }
  const guess = estimate(base, edge) * (adapt ? 0.4 : 1);
  let scale = guess > cap ? Math.sqrt(guess / cap) * (adapt ? 1.1 : 1.05) : 1;
  const ro = { edge, smooth, relief, tol, coarse: smooth ? 2 : 3, slot: base.triOwner };
  let den = refine(base, { ...ro, scale, cap: adapt ? cap * 2 : cap });
  if (adapt && scale > 1 && den.indices.length / 3 < cap * 0.8) {
    const k = Math.max(1, scale * Math.sqrt(den.indices.length / 3 / (cap * 0.97))),
      d2 = refine(base, { ...ro, scale: k, cap: cap * 2 });
    if (d2.indices.length / 3 <= cap) {
      den = d2;
      scale = k;
    }
  }
  if (adapt && den.indices.length / 3 > cap) {
    const T0 = base.indices.length / 3,
      over = (n) => Math.max(1, n - T0 * 0.5);
    let lo = scale,
      nlo = den.indices.length / 3,
      hi = 0,
      best = null,
      slope = 1.6;
    for (let i = 0; i < 4; i++) {
      let k = lo * (over(nlo) / over(cap * 0.92)) ** (1 / slope);
      k = Math.max(k, lo * 1.03);
      if (hi && k >= hi) k = (lo + hi) / 2;
      const d2 = refine(base, { ...ro, scale: k, cap: i === 3 && !best ? cap : cap * 2 }),
        n2 = d2.indices.length / 3;
      if (n2 < nlo && k > lo) slope = Math.min(4, Math.max(0.8, Math.log(over(nlo) / over(n2)) / Math.log(k / lo)));
      if (n2 <= cap) {
        best = d2;
        hi = k;
        if (n2 > cap * 0.8) break;
      } else {
        lo = k;
        nlo = n2;
      }
    }
    den = best || refine(base, { ...ro, scale: lo * 1.3, cap });
  } else
    for (let i = 0; i < 3 && den.indices.length / 3 > cap; i++) {
      const r = den.indices.length / 3 / cap;
      scale = Math.max(scale, den.edgeScale) * Math.max(1.04, Math.sqrt(r) * 1.02);
      den = refine(base, { ...ro, scale, cap: i >= 1 ? cap : cap * 1.5 });
    }
  const n = den.positions.length / 3,
    P = den.positions,
    N = den.normals,
    I = den.indices,
    par = den.parents;
  const out = { n, indices: I, parents: par, sourceCount: den.sourceCount, rest: P, localEdge: den.edge };
  out.uvs = base.uvs ? interpolate(den, base.uvs, 2, 2, 0, flat.has('uvs')) : null;
  out.edges = base.edges ? interpolate(den, base.edges, 1, 1, 0, flat.has('edges') || flat.has('mask')) : null;
  out.ao = base.ao ? interpolate(den, base.ao, 1, 1, 0, flat.has('ao')) : null;
  const B = (out.bind = bindDense(out));
  const root = new Uint32Array(n);
  for (let i = 0; i < n; i++) root[i] = B.tri[i * 3];
  out.root = root;
  if (base.triOwner) out.triOwner = Uint32Array.from(den.from, (t) => base.triOwner[t]);
  const Wd = den.weld,
    id = Wd.id,
    nw = Wd.count;
  const GN = new Float32Array(nw * 3),
    first = new Int32Array(nw).fill(-1),
    seen = new Uint8Array(n);
  const next = new Int32Array(n).fill(-1);
  for (const v of I) {
    if (seen[v]) continue;
    seen[v] = 1;
    const g = id[v];
    next[v] = first[g];
    first[g] = v;
    GN[g * 3] += N[v * 3];
    GN[g * 3 + 1] += N[v * 3 + 1];
    GN[g * 3 + 2] += N[v * 3 + 2];
  }
  for (let g = 0; g < nw * 3; g += 3) {
    const l = Math.sqrt(GN[g] * GN[g] + GN[g + 1] * GN[g + 1] + GN[g + 2] * GN[g + 2]) || 1;
    GN[g] /= l;
    GN[g + 1] /= l;
    GN[g + 2] /= l;
  }
  const pin = new Uint8Array(nw);
  if (each.some((e) => e.d.pinBorder !== false)) {
    const E = new Map();
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = id[I[t + k]],
          b = id[I[t + ((k + 1) % 3)]],
          key = a < b ? a * nw + b : b * nw + a;
        E.set(key, (E.get(key) || 0) + 1);
      }
    for (const [key, c] of E)
      if (c === 1) {
        pin[Math.floor(key / nw)] = 1;
        pin[key % nw] = 1;
      }
  }
  const slot = each.length > 1 ? (i) => base.owner[root[i]] : () => 0;
  for (const c of chans) c.D = new Float32Array(nw * 3);
  const F = new Float32Array(nw * 3),
    at = { u: 0, v: 0, vertex: 0, edge: 0, modelVertex: 0, local: 0 };
  const evalAt = (Ly, e, i, g, acc) => {
    at.u = out.uvs ? out.uvs[i * 2] : 0;
    at.v = out.uvs ? out.uvs[i * 2 + 1] : 0;
    const r0 = root[i];
    at.modelVertex = base.model ? base.model[r0] : r0;
    at.local = base.local ? base.local[r0] : r0;
    at.vertex = e.localVertex ? at.local : at.modelVertex;
    at.edge = den.edge[i];
    const q = i * 3,
      r3 = g * 3;
    let h = Ly.S ? Ly.S(at.u, at.v) : 0;
    const r = Ly.fn ? Ly.fn(P[q], P[q + 1], P[q + 2], GN[r3], GN[r3 + 1], GN[r3 + 2], at) : 0;
    if (typeof r === 'number') h += r;
    if (!isFinite(h)) h = 0;
    const vec = r && typeof r === 'object';
    for (let k = 0; k < 3; k++) {
      const v = (GN[r3 + k] * h + (vec ? +r[k] || 0 : 0)) * Ly.gain;
      acc[k] += isFinite(v) ? v : 0;
    }
  };
  let HW = null;
  const holds = V3 ? each.map((e) => SH.pinOf(e.d.pin ?? o.pin)) : [];
  if (holds.some(Boolean)) {
    HW = new Float32Array(nw);
    out.pinned = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = slot(i),
        f = holds[s];
      if (!f) continue;
      const r0 = root[i];
      at.u = out.uvs ? out.uvs[i * 2] : 0;
      at.v = out.uvs ? out.uvs[i * 2 + 1] : 0;
      at.modelVertex = base.model ? base.model[r0] : r0;
      at.local = base.local ? base.local[r0] : r0;
      at.vertex = each[s].localVertex ? at.local : at.modelVertex;
      at.edge = den.edge[i];
      const w = f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], at);
      if (w > HW[id[i]]) HW[id[i]] = w;
    }
    for (let i = 0; i < n; i++) out.pinned[i] = HW[id[i]];
  }
  const acc = [0, 0, 0],
    tmp = new Float64Array((MAXD + 1) * 3),
    reps = [];
  for (let g = 0; g < nw; g++) {
    const i0 = first[g];
    if (i0 < 0) continue;
    reps.length = 0;
    if (next[i0] < 0) reps.push(i0);
    else if (each.length === 1) {
      let best = i0;
      const S = plan[0].find((l) => l.S)?.S;
      for (let i = i0; i >= 0; i = next[i]) {
        if (S && out.uvs) {
          const a = S.covers(out.uvs[i * 2], out.uvs[i * 2 + 1]),
            b = S.covers(out.uvs[best * 2], out.uvs[best * 2 + 1]);
          if (a !== b) {
            if (a) best = i;
            continue;
          }
        }
        if (i < best) best = i;
      }
      reps.push(best);
    } else
      for (let i = i0; i >= 0; i = next[i]) {
        const s = slot(i);
        if (!reps.some((j) => slot(j) === s)) reps.push(i);
      }
    tmp.fill(0);
    for (const i of reps) {
      const s = slot(i),
        e = each[s];
      if (pin[g] && e.d.pinBorder !== false) continue;
      for (const Ly of plan[s]) {
        acc[0] = acc[1] = acc[2] = 0;
        evalAt(Ly, e, i, g, acc);
        const o3 = (Ly.ch + 1) * 3;
        tmp[o3] += acc[0];
        tmp[o3 + 1] += acc[1];
        tmp[o3 + 2] += acc[2];
      }
    }
    let w = 1 / reps.length;
    if (o.fade) {
      let q = 0;
      for (let k = 0; k < 3; k++) q += o.fade[B.tri[i0 * 3 + k]] * B.bary[i0 * 3 + k];
      w *= q;
    }
    if (HW) w *= 1 - HW[g];
    for (let k = 0; k < 3; k++) F[g * 3 + k] = tmp[k] * w;
    for (let c = 0; c < chans.length; c++) for (let k = 0; k < 3; k++) chans[c].D[g * 3 + k] = tmp[(c + 1) * 3 + k] * w;
  }
  const spread = (D) => {
    const O = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const g = id[i] * 3;
      O[i * 3] = D[g];
      O[i * 3 + 1] = D[g + 1];
      O[i * 3 + 2] = D[g + 2];
    }
    return O;
  };
  const fixed = spread(F),
    driven = chans.map((c) => ({ drive: c.drive, min: c.min, slot: c.slot, li: c.li, off: spread(c.D) }));
  const delta = bender(P, N, I, n, Wd);
  const off = new Float32Array(n * 3),
    BP = base.positions;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      let c = 0;
      for (let j = 0; j < 3; j++) c += BP[B.tri[i * 3 + j] * 3 + k] * B.bary[i * 3 + j];
      off[i * 3 + k] = (HW ? (P[i * 3 + k] - c) * (1 - out.pinned[i]) : P[i * 3 + k] - c) + fixed[i * 3 + k];
    }
  out.off = off;
  const Pf = moved(fixed, P);
  out.normals0 = norm(N, delta(Pf));
  const all = fixed.slice();
  for (const L of driven) {
    L.dn = delta(moved(L.off, P));
    for (let i = 0; i < all.length; i++) all[i] += L.off[i];
  }
  out.driven = driven;
  out.positions = driven.length ? moved(all, P) : Pf;
  out.normals = driven.length ? norm(N, delta(out.positions)) : out.normals0;
  let mx = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const l = Math.sqrt(all[i] * all[i] + all[i + 1] * all[i + 1] + all[i + 2] * all[i + 2]);
    if (l > mx) mx = l;
  }
  out.depth = mx;
  if (shades.some((q) => q && (q.S || q.fn || (q.k && mx > 0)))) {
    out.ao = out.ao ? Float32Array.from(out.ao) : new Float32Array(n).fill(1);
    const A0 = out.ao.slice();
    for (let i = 0; i < n; i++) {
      const s = slot(i),
        q = shades[s];
      if (!q) continue;
      let v;
      if (q.S) v = q.S(out.uvs ? out.uvs[i * 2] : 0, out.uvs ? out.uvs[i * 2 + 1] : 0);
      else if (q.fn) {
        at.u = out.uvs ? out.uvs[i * 2] : 0;
        at.v = out.uvs ? out.uvs[i * 2 + 1] : 0;
        const r0 = root[i];
        at.modelVertex = base.model ? base.model[r0] : r0;
        at.local = base.local ? base.local[r0] : r0;
        at.vertex = each[s].localVertex ? at.local : at.modelVertex;
        at.edge = den.edge[i];
        v = +q.fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], at);
      } else {
        const h = all[i * 3] * N[i * 3] + all[i * 3 + 1] * N[i * 3 + 1] + all[i * 3 + 2] * N[i * 3 + 2];
        if (h < 0) out.ao[i] *= 1 - q.k * Math.min(1, -h / mx);
        continue;
      }
      if (isFinite(v)) out.ao[i] *= Math.min(1, Math.max(0, q.dark ? 1 - v : v));
    }
    out.fineAo = Float32Array.from(out.ao, (v, i) => v - A0[i]);
  }
  return out;
}
/*                                                                       */
export function driveIn(e, li) {
  const L = layersOf(e.d)[li];
  return driveOf(L) || driveOf(e.d) || e.drive || null;
}
const pickA = (a, s, map) => {
  if (!a) return a;
  const o = new (ArrayBuffer.isView(a) ? a.constructor : Float32Array)(map.length * s);
  for (let i = 0; i < map.length; i++) for (let k = 0; k < s; k++) o[i * s + k] = a[map[i] * s + k];
  return o;
};
/*                                                                                                 */
function unshare(m, triOwner) {
  const own = new Int32Array(m.n).fill(-1),
    extra = [],
    extraOwn = [],
    dup = new Map(),
    I = m.indices.slice();
  for (let t = 0; t < I.length; t++) {
    const v = I[t],
      p = triOwner[(t / 3) | 0];
    if (own[v] < 0) own[v] = p;
    else if (own[v] !== p) {
      const key = v * 65536 + p;
      let c = dup.get(key);
      if (c === undefined) {
        c = m.n + extra.length;
        dup.set(key, c);
        extra.push(v);
        extraOwn.push(p);
      }
      I[t] = c;
    }
  }
  const owner = new Uint32Array(m.n + extra.length);
  for (let i = 0; i < m.n; i++) owner[i] = Math.max(0, own[i]);
  m.owner = owner;
  if (!extra.length) return m;
  extraOwn.forEach((p, i) => (owner[m.n + i] = p));
  copies(m, extra);
  m.indices = I;
  return m;
}
function copies(m, extra) {
  const grow = (A, s) => {
    if (!A) return A;
    const R = new A.constructor((m.n + extra.length) * s);
    R.set(A.subarray ? A.subarray(0, m.n * s) : A);
    extra.forEach((v, i) => {
      for (let k = 0; k < s; k++) R[(m.n + i) * s + k] = A[v * s + k];
    });
    return R;
  };
  for (const k of ['positions', 'normals', 'normals0', 'off', 'rest']) m[k] = grow(m[k], 3);
  m.uvs = grow(m.uvs, 2);
  m.edges = grow(m.edges, 1);
  m.ao = grow(m.ao, 1);
  m.fineAo = grow(m.fineAo, 1);
  if (m.pinned) m.pinned = grow(m.pinned, 1);
  if (m.mask) m.mask = grow(m.mask, 1);
  if (m.localEdge) m.localEdge = grow(m.localEdge, 1);
  if (m.owner && m.owner.length === m.n) m.owner = grow(m.owner, 1);
  m.root = grow(m.root, 1);
  m.bind = { tri: grow(m.bind.tri, 3), bary: grow(m.bind.bary, 3) };
  for (const L of m.driven || []) {
    L.off = grow(L.off, 3);
    L.dn = grow(L.dn, 3);
  }
  m.n += extra.length;
}
/* 
                                                                                                        
                                                                                                              
 */
function mendSeams(m, cage) {
  const U = m.uvs,
    P = m.positions,
    I = m.indices,
    CU = cage.uvs,
    CP = cage.positions,
    CI = cage.indices,
    B = m.bind,
    cn = CP.length / 3;
  const par = Int32Array.from({ length: cn }, (_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    };
  for (let t = 0; t < CI.length; t += 3) {
    const a = find(CI[t]);
    par[find(CI[t + 1])] = a;
    par[find(CI[t + 2])] = a;
  }
  const dl = (A, a, b) => Math.hypot(A[a * 3] - A[b * 3], A[a * 3 + 1] - A[b * 3 + 1], A[a * 3 + 2] - A[b * 3 + 2]);
  const du = (A, a, b) => Math.hypot(A[a * 2] - A[b * 2], A[a * 2 + 1] - A[b * 2 + 1]);
  const rs = [];
  for (let t = 0; t < CI.length; t += 3 * Math.max(1, Math.floor(CI.length / 1500))) {
    const l = dl(CP, CI[t], CI[t + 1]);
    if (l > 1e-5) rs.push(du(CU, CI[t], CI[t + 1]) / l);
  }
  if (!rs.length) return;
  rs.sort((a, b) => a - b);
  const med = rs[rs.length >> 1];
  if (!(med > 0)) return;
  const lim = Math.max(med * 6, rs[Math.floor(rs.length * 0.98)] * 2);
  const far = (a, b) => {
    const d = du(U, a, b),
      l = dl(P, a, b) + 0.002;
    if (d <= med * 3 * l) return false;
    return d > lim * l || find(B.tri[a * 3]) !== find(B.tri[b * 3]);
  };
  const extra = [],
    uv = [],
    J = Uint32Array.from(I),
    made = new Map();
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]],
      f = [far(v[0], v[1]), far(v[1], v[2]), far(v[2], v[0])];
    if (!f[0] && !f[1] && !f[2]) continue;
    const k0 = !f[0] ? 0 : !f[1] ? 1 : !f[2] ? 2 : 0,
      r = v[k0];
    const a = B.tri[r * 3],
      b = B.tri[r * 3 + 1],
      c = B.tri[r * 3 + 2];
    const e1 = [0, 1, 2].map((k) => CP[b * 3 + k] - CP[a * 3 + k]),
      e2 = [0, 1, 2].map((k) => CP[c * 3 + k] - CP[a * 3 + k]);
    const d11 = dot(e1, e1),
      d12 = dot(e1, e2),
      d22 = dot(e2, e2),
      det = d11 * d22 - d12 * d12;
    for (let k = 0; k < 3; k++) {
      const q = v[k];
      if (q === r || !far(r, q)) continue;
      const key = q * cn + a;
      let w0 = made.get(key);
      if (w0 === undefined) {
        let s = U[r * 2],
          w = U[r * 2 + 1];
        if (det > 1e-20) {
          const e = [0, 1, 2].map((i) => P[q * 3 + i] - P[r * 3 + i]),
            g1 = dot(e, e1),
            g2 = dot(e, e2),
            x = (d22 * g1 - d12 * g2) / det,
            y = (d11 * g2 - d12 * g1) / det;
          const ds = x * (CU[b * 2] - CU[a * 2]) + y * (CU[c * 2] - CU[a * 2]),
            dw = x * (CU[b * 2 + 1] - CU[a * 2 + 1]) + y * (CU[c * 2 + 1] - CU[a * 2 + 1]);
          if (Math.hypot(ds, dw) <= lim * (dl(P, r, q) + 0.002)) {
            s += ds;
            w += dw;
          }
        }
        w0 = m.n + extra.length;
        made.set(key, w0);
        extra.push(q);
        uv.push(s, w);
      }
      J[t + k] = w0;
    }
  }
  if (!extra.length) return;
  const n0 = m.n;
  copies(m, extra);
  m.uvs.set(uv, n0 * 2);
  m.indices = J;
}

function deltaOf(s, n, P, key) {
  let a = key ? s[key] : s.positions || s.deltas || s.delta || s.offset || s.offsets || s.off || s.d || s.displacement;
  a = f32(a);
  if (!a) return null;
  const ix = s.indices || s.idx || s.index;
  let o;
  if (ix && ix.length * 3 === a.length) {
    o = new Float32Array(n * 3);
    for (let j = 0; j < ix.length; j++) {
      const v = ix[j] * 3;
      if (v < n * 3) {
        o[v] = a[j * 3];
        o[v + 1] = a[j * 3 + 1];
        o[v + 2] = a[j * 3 + 2];
      }
    }
  } else if (a.length === n * 3) o = a;
  else if (!key && a.length === n && s._N) {
    o = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) o[i] = s._N[i] * a[(i / 3) | 0];
    return o;
  } else return null;
  if (s.absolute && P) o = Float32Array.from(o, (v, i) => v - P[i]);
  return o;
}
/*                                                                                             */
export function readMesh(src, drive) {
  if (!src) return null;
  if (src._soft) return src;
  if (src.model?.mesh?.positions) src = { ...src.model, error: src.error ?? src.model.error };
  const m = toMesh(src);
  if (!m) return null;
  const raw = src.mesh?.positions ? { ...src, ...src.mesh } : src,
    n = m.n;
  const o = {
    _soft: true,
    positions: m.positions,
    normals: m.normals,
    uvs: m.uvs,
    edges: m.edges || m.mask,
    ao: m.ao,
    partIds: m.partIds,
    indices: m.indices,
    n,
    error: m.error ?? src.error,
    parts: Array.isArray(src.parts) ? src.parts : null,
    given: !!raw.normals,
  };
  for (let i = 0; i < o.indices.length; i++) if (o.indices[i] >= n) throw new Error('index out of range');
  if (m.mask) o.mask = m.mask;
  if (raw.pinned?.length === n) o.pinned = f32(raw.pinned);
  if (!o.ao && raw.cavity?.length === n) o.ao = Float32Array.from(raw.cavity, (v) => Math.min(1, Math.max(0, 1 - v)));
  drive = raw.drive || drive || null;
  const asLayer = (q) => (isObj(q) ? q : { positions: q });
  let layers = [...list(raw.driven), ...list(raw.layers), ...(raw.bend ? [raw.bend] : [])]
    .map(asLayer)
    .map((q) => (q.drive || !drive ? q : { ...q, drive }));
  const sh = raw.shapes || raw.morphs || raw.targets;
  if (sh)
    layers.push(
      ...(Array.isArray(sh)
        ? sh
        : Object.entries(sh).map(([name, q]) => (isObj(q) ? { name, ...q } : { name, positions: q }))
      )
        .filter(Boolean)
        .map((q) =>
          q.drive
            ? q
            : drive
              ? { ...q, drive }
              : q.name != null
                ? { ...q, drive: { shape: q.name }, guessed: true }
                : q,
        ),
    );
  layers = layers
    .filter((q) => q && q.drive)
    .map((q) => {
      const off = deltaOf({ ...q, _N: m.normals }, n, m.positions);
      return (
        off && {
          drive: q.drive,
          guessed: !!q.guessed,
          min: q.drive.min ?? q.min ?? 0,
          off,
          dn: deltaOf(q, n, m.normals, 'normals'),
        }
      );
    })
    .filter(Boolean);
  if (layers.length) o.layers = layers.slice(0, MAXD);
  const b = raw.bind || raw.binding || raw.cage;
  if (isObj(b)) {
    const v = b.tri || b.face || b.faces || b.v || b.verts || b.vertices || b.indices || b.idx,
      w = b.bary || b.w || b.weights || b.weight;
    if (v?.length === n * 3 && w?.length === n * 3) o.given_bind = { tri: Uint32Array.from(v), bary: f32(w) };
    else if (v?.length === n && w?.length === n * 3)
      o.given_bind = { face: Uint32Array.from(v), tri: Uint32Array.from(v), bary: f32(w) };
  } else if (raw.parents?.length === n * 2 && raw.sourceCount > 0)
    o.given_bind = bindDense({ n, parents: raw.parents, sourceCount: raw.sourceCount });
  return o;
}
/*                                */
export function cut(m, idx) {
  const s = subset(m, idx);
  s._soft = true;
  s.error = m.error;
  s.given = m.given;
  if (m.pinned) s.pinned = pickA(m.pinned, 1, s.map);
  if (m.layers) s.layers = m.layers.map((L) => ({ ...L, off: pickA(L.off, 3, s.map), dn: pickA(L.dn, 3, s.map) }));
  if (m.given_bind)
    s.given_bind = m.given_bind.face
      ? {
          face: pickA(m.given_bind.face, 1, s.map),
          tri: pickA(m.given_bind.face, 1, s.map),
          bary: pickA(m.given_bind.bary, 3, s.map),
        }
      : { tri: pickA(m.given_bind.tri, 3, s.map), bary: pickA(m.given_bind.bary, 3, s.map) };
  return s;
}
/*                                  */
export function mergeInstances(I) {
  const shapes = list(I.shapes).map((s) =>
    readMesh(Array.isArray(s) ? s[0] : s?.levels ? s.levels[0] : s?.mesh && !s.positions ? s.mesh : s),
  );
  const L =
    I.list ||
    Array.from({ length: (I.matrix?.length || 0) / 16 }, (_, i) => ({
      shape: I.shape?.[i] || 0,
      matrix: I.matrix.slice(i * 16, i * 16 + 16),
      uvOffset: I.uvOffset ? [I.uvOffset[i * 2], I.uvOffset[i * 2 + 1]] : null,
      uvMap: I.uvMap ? I.uvMap.slice(i * 6, i * 6 + 6) : null,
      edge: I.edge?.[i],
      ao: I.ao?.[i],
    }));
  let n = 0,
    ni = 0;
  for (const it of L) {
    const s = shapes[it.shape || 0];
    if (s && it.matrix) {
      n += s.n;
      ni += s.indices.length;
    }
  }
  if (!ni) return null;
  const o = {
    _soft: true,
    n,
    positions: new Float32Array(n * 3),
    normals: new Float32Array(n * 3),
    uvs: shapes.some((s) => s?.uvs) ? new Float32Array(n * 2) : null,
    edges: L.some((it) => it.edge != null) || shapes.some((s) => s?.edges) ? new Float32Array(n).fill(100) : null,
    ao: new Float32Array(n),
    indices: new Uint32Array(ni),
    partIds: null,
    given: true,
  };
  let v = 0,
    w = 0;
  for (const it of L) {
    const s = shapes[it.shape || 0],
      M = it.matrix;
    if (!s || !M) continue;
    for (let i = 0; i < s.n; i++) {
      for (let k = 0; k < 3; k++) {
        const P = s.positions,
          N = s.normals;
        o.positions[(v + i) * 3 + k] = M[k] * P[i * 3] + M[4 + k] * P[i * 3 + 1] + M[8 + k] * P[i * 3 + 2] + M[12 + k];
        o.normals[(v + i) * 3 + k] = M[k] * N[i * 3] + M[4 + k] * N[i * 3 + 1] + M[8 + k] * N[i * 3 + 2];
      }
      if (o.uvs && s.uvs) {
        let a = s.uvs[i * 2],
          b = s.uvs[i * 2 + 1];
        const q = it.uvMap;
        if (q) [a, b] = [q[0] * a + q[1] * b + q[4], q[2] * a + q[3] * b + q[5]];
        o.uvs[(v + i) * 2] = a + (it.uvOffset?.[0] || 0);
        o.uvs[(v + i) * 2 + 1] = b + (it.uvOffset?.[1] || 0);
      }
      if (o.edges) o.edges[v + i] = it.edge ?? s.edges?.[i] ?? 100;
      o.ao[v + i] = (s.ao ? s.ao[i] : 1) * (it.ao ?? 1);
    }
    for (let i = 0; i < s.indices.length; i++) o.indices[w + i] = s.indices[i] + v;
    v += s.n;
    w += s.indices.length;
  }
  return o;
}
/*                                                                                                        */
function givenBind(l, cage, o) {
  const g = l.given_bind;
  if (!g || !cage.model) return null;
  const tries = [];
  const via = (map, T) => {
    let mx = 0;
    for (let i = 0; i < T.length; i++) if (T[i] > mx) mx = T[i];
    if (mx >= map.length && map.length) return null;
    const t = new Uint32Array(T.length);
    for (let i = 0; i < t.length; i++) {
      const v = map[T[i]];
      if (v === undefined || v < 0) return null;
      t[i] = v;
    }
    return t;
  };
  const faces = (I) => {
    const tri = new Uint32Array(l.n * 3);
    for (let i = 0; i < l.n; i++) {
      const t = g.face[i] * 3;
      if (t + 2 >= I.length) return null;
      tri[i * 3] = I[t];
      tri[i * 3 + 1] = I[t + 1];
      tri[i * 3 + 2] = I[t + 2];
    }
    return tri;
  };
  const way = (map, I) => () => {
    if (!g.face) return via(map, g.tri);
    const T = I && faces(I);
    return T ? via(map, T) : null;
  };
  if (o.fromLocal) tries.push(way(o.fromLocal, o.localIdx));
  if (o.fromModel) tries.push(way(o.fromModel, o.modelIdx));
  if (!o.localVertex) tries.reverse();
  let best = null,
    bs = Infinity;
  for (const f of tries) {
    const t = f();
    if (!t) continue;
    let far = 0,
      c = 0,
      sum = 0;
    const st = Math.max(1, Math.floor(l.n / 256)),
      CP = cage.positions;
    for (let i = 0; i < l.n; i += st, c++) {
      let d = 0;
      for (let k = 0; k < 3; k++) {
        let q = 0;
        for (let j = 0; j < 3; j++) q += CP[t[i * 3 + j] * 3 + k] * g.bary[i * 3 + j];
        d += (q - l.positions[i * 3 + k]) ** 2;
      }
      if (d > 0.1 * 0.1) far++;
      sum += Math.sqrt(d);
    }
    if (far <= c * 0.1 && sum < bs * 0.8) {
      best = t;
      bs = sum;
    }
    if (best && sum / c < 0.004) break;
  }
  return best ? { tri: best, bary: g.bary } : null;
}
/*                                                                */
export function bindMesh(l, cage, flat, o = {}) {
  const n = l.n,
    P = l.positions,
    CP = cage.positions;
  const B = givenBind(l, cage, o) || bindTo(l, cage),
    off = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      let c = 0;
      for (let j = 0; j < 3; j++) c += CP[B.tri[i * 3 + j] * 3 + k] * B.bary[i * 3 + j];
      off[i * 3 + k] = P[i * 3 + k] - c;
    }
  let N = l.normals;
  if (!l.given && l.given !== undefined) {
    const W = weld({ positions: P, indices: l.indices }),
      G = normalsOf(P, l.indices, n, W.id, W.count);
    N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 3 + k] = G.welded[W.id[i] * 3 + k];
  }
  const m = {
    n,
    positions: P,
    normals: N,
    normals0: N,
    indices: l.indices,
    bind: B,
    off,
    driven: [],
    uvs: l.uvs || carry(B, cage.uvs, 2, flat.has('uvs')),
    edges: l.edges || carry(B, cage.edges, 1, flat.has('edges') || flat.has('mask')),
    ao: l.ao || carry(B, cage.ao, 1, flat.has('ao')),
  };
  if (l.mask) m.mask = l.mask;
  if (l.pinned) m.pinned = l.pinned;
  else if (V3 && o.pin) {
    const w = pinsOf(m, cage, o);
    if (w) m.pinned = w;
  }
  if (l.ao) {
    const A0 = cage.ao ? carry(B, cage.ao, 1) : null;
    m.fineAo = Float32Array.from(l.ao, (v, i) => v - (A0 ? A0[i] : 1));
  }
  if (l.layers) {
    const delta = bender(P, N, l.indices, n),
      all = P.slice();
    m.driven = l.layers.map((L, li) => {
      for (let i = 0; i < all.length; i++) all[i] += L.off[i];
      return {
        drive: L.drive,
        guessed: L.guessed,
        min: Math.min(1, Math.max(0, +L.min || 0)),
        li,
        off: L.off,
        dn: L.dn || delta(moved(L.off, P)),
      };
    });
    m.positions = all;
    m.normals = norm(N, delta(all));
  } else if (o.drive) {
    const R0 = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) R0[i] = P[i] - off[i];
    const N0 = carry(B, cage.normals, 3);
    for (let i = 0; i < n * 3; i += 3) {
      const s = Math.hypot(N0[i], N0[i + 1], N0[i + 2]) || 1;
      N0[i] /= s;
      N0[i + 1] /= s;
      N0[i + 2] /= s;
    }
    m.driven = [
      {
        drive: o.drive,
        min: Math.min(1, Math.max(0, +o.drive.min || 0)),
        li: -1,
        off,
        dn: Float32Array.from(N, (v, i) => v - N0[i]),
      },
    ];
    m.off = new Float32Array(n * 3);
    m.normals0 = N0;
  }
  if (o.owner != null) m.owner = new Uint32Array(n).fill(o.owner);
  else if (l.slots) {
    m.owner = l.slots;
    m.multi = true;
  } else {
    const own = carry(B, cage.owner, 1, true),
      T = l.indices.length / 3,
      to = new Uint32Array(T);
    for (let t = 0; t < T; t++) {
      const a = own[l.indices[t * 3]],
        b = own[l.indices[t * 3 + 1]],
        c = own[l.indices[t * 3 + 2]];
      to[t] = b === c ? b : a;
    }
    unshare(m, to);
    m.multi = true;
  }
  if (!l.uvs && m.uvs && !flat.has('uvs')) mendSeams(m, cage);
  return m;
}

/*                              */
function meanEdge(P, I) {
  let s = 0,
    c = 0;
  const st = 3 * Math.max(1, Math.floor(I.length / 3 / 2000));
  for (let t = 0; t < I.length; t += st) {
    const a = I[t] * 3,
      b = I[t + 1] * 3;
    s += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    c++;
  }
  return c ? s / c : 0;
}
/*                                                                                                                          */
function fineShade(m) {
  const A = m.fineAo;
  if (!A) return null;
  let hit = 0,
    c = 0;
  const st = Math.max(1, Math.floor(m.n / 5000));
  for (let i = 0; i < m.n; i += st, c++) if (Math.abs(A[i]) > 0.03) hit++;
  return hit > c * 0.03 ? A : null;
}
/* 
                                                                                       
                                                                                                                     
                                                                                               
 */
/*                                                                         */
function pinsOf(m, cage, o) {
  const f = SH.pinOf(o.pin);
  if (!f) return null;
  const W = new Float32Array(m.n),
    B = m.bind,
    CP = cage.positions,
    at = { u: 0, v: 0, vertex: 0, edge: 0, modelVertex: 0, local: 0 };
  let any = false;
  for (let i = 0; i < m.n; i++) {
    let x = 0,
      y = 0,
      z = 0,
      k0 = 0;
    for (let k = 0; k < 3; k++) {
      const v = B.tri[i * 3 + k] * 3,
        w = B.bary[i * 3 + k];
      x += CP[v] * w;
      y += CP[v + 1] * w;
      z += CP[v + 2] * w;
      if (w > B.bary[i * 3 + k0]) k0 = k;
    }
    const r0 = B.tri[i * 3 + k0];
    at.u = m.uvs ? m.uvs[i * 2] : 0;
    at.v = m.uvs ? m.uvs[i * 2 + 1] : 0;
    at.modelVertex = cage.model ? cage.model[r0] : r0;
    at.local = cage.local ? cage.local[r0] : r0;
    at.vertex = o.localVertex ? at.local : at.modelVertex;
    const w = f(x, y, z, at);
    W[i] = w;
    if (w > 0) any = true;
  }
  return any ? W : null;
}
/*                                                                                                               */
function optsFor(m, src, keep, more) {
  const mm = { ...m, partIds: m.multi ? m.owner : null };
  if (!V3) return reduceOpts(mm, src, more);
  mm.pinned = null;
  const s2 = {
    ...src,
    team: keep || 'owner',
    pin: undefined,
    displace: isObj(src.displace) ? { ...src.displace, pin: undefined } : src.displace,
  };
  if (!keep && src.preserve == null) s2.preserve = false;
  return reduceOpts(mm, s2, more);
}
/*                                                                                                                                       */
const aware = () => V3 && (SH.setting('softAware') ?? awareProbe());
let probed = null;
function awareProbe() {
  if (probed !== null) return probed;
  probed = false;
  try {
    const k = 9,
      n = k * k,
      P = new Float32Array(n * 3),
      A = new Float32Array(n),
      I = [];
    for (let j = 0; j < k; j++)
      for (let i = 0; i < k; i++) {
        const v = j * k + i;
        P[v * 3] = i * 0.01;
        P[v * 3 + 1] = j * 0.01;
        P[v * 3 + 2] = 0.0005 * Math.sin(i * 1.3 + j * 0.7);
        A[v] = 0.5 + 0.5 * Math.sin(i * 2.1 + j * 1.7);
        if (i < k - 1 && j < k - 1) I.push(v, v + 1, v + k, v + 1, v + k + 1, v + k);
      }
    const m = { positions: P, indices: Uint32Array.from(I), ao: A, n },
      o = { ratios: [0.5, 0.25], lockBorder: true };
    const x = SH.keepOpts(m, { preserve: true, team: 'owner' }, 'owner');
    if (x && Object.keys(x).length) {
      const a = buildChain({ positions: P, indices: m.indices }, o).levels,
        b = buildChain({ positions: P, indices: m.indices }, { ...o, ...x }).levels;
      probed =
        a.length !== b.length ||
        a.some(
          (l, i) =>
            Math.abs(l.error - b[i].error) > 1e-9 ||
            l.indices.length !== b[i].indices.length ||
            l.indices.some((v, q) => v !== b[i].indices[q]),
        );
    }
  } catch {
    probed = false;
  }
  return probed;
}

/*                                                                                 */
const PIN_TOL = 0.001;
const inPin = (W, i) => W[i] > 0.5;
/*                                                                                       */
function drawnAt(m, cage, pose, drive = 1) {
  const C = pose || cage.positions,
    B = m.bind,
    P = new Float32Array(m.n * 3);
  for (let i = 0; i < m.n; i++)
    for (let k = 0; k < 3; k++) {
      const o = i * 3 + k;
      let v = m.off[o];
      for (let j = 0; j < 3; j++) v += C[B.tri[i * 3 + j] * 3 + k] * B.bary[i * 3 + j];
      for (const L of m.driven || []) v += L.off[o] * Math.max(drive, L.min || 0);
      P[o] = v;
    }
  return P;
}
/*                                                                                      */
function bentPoses(m, cage, poses, max = 4) {
  if (!poses?.length) return [];
  const I = cage.indices,
    on = new Uint8Array(cage.n),
    E = [];
  for (let i = 0; i < m.n; i++) if (inPin(m.pinned, i)) for (let j = 0; j < 3; j++) on[m.bind.tri[i * 3 + j]] = 1;
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)];
      if (on[a] && on[b] && a < b) E.push(a * 3, b * 3);
    }
  if (!E.length) return [];
  const st = 2 * Math.max(1, Math.floor(E.length / 600));
  const sig = (P) => {
    const s = [],
      R = cage.positions;
    for (let i = 0; i < E.length; i += st)
      for (let k = 0; k < 3; k++) s.push(P[E[i + 1] + k] - P[E[i] + k] - (R[E[i + 1] + k] - R[E[i] + k]));
    return s;
  };
  const S = poses.map(sig),
    gap = (a, b) => {
      let s = 0;
      for (let i = 0; i < a.length; i++) s += (a[i] - (b ? b[i] : 0)) ** 2;
      return Math.sqrt(s / a.length);
    };
  const D = S.map((s) => gap(s)),
    out = [];
  while (out.length < max) {
    let b = -1;
    D.forEach((d, i) => {
      if (d > 2e-4 && (b < 0 || d > D[b])) b = i;
    });
    if (b < 0) break;
    out.push(poses[b]);
    S.forEach((s, i) => (D[i] = Math.min(D[i], gap(s, S[b]))));
  }
  return out;
}
/*                                                                                                                     */
function pinShapes(m, cage, poses, off) {
  const S = [drawnAt(m, cage)];
  (poses || []).forEach((p, i) => S.push(drawnAt(m, cage, p, off && i % 2 ? 0 : 1)));
  if (off) S.push(drawnAt(m, cage, poses?.[0] || null, 0));
  return S;
}
const drivenInPin = (m) =>
  (m.driven || []).some((L) => {
    for (let i = 0; i < m.n; i++)
      if (
        inPin(m.pinned, i) &&
        Math.abs(L.off[i * 3]) + Math.abs(L.off[i * 3 + 1]) + Math.abs(L.off[i * 3 + 2]) > PIN_TOL
      )
        return true;
    return false;
  });
/*                                                                                   */
function pinTris(I, W, n, ring) {
  let on = W;
  if (ring) {
    on = new Float32Array(n);
    for (let t = 0; t < I.length; t += 3)
      if (inPin(W, I[t]) || inPin(W, I[t + 1]) || inPin(W, I[t + 2])) on[I[t]] = on[I[t + 1]] = on[I[t + 2]] = 1;
  }
  const out = [];
  for (let t = 0; t < I.length; t += 3)
    if (inPin(on, I[t]) || inPin(on, I[t + 1]) || inPin(on, I[t + 2])) out.push(I[t], I[t + 1], I[t + 2]);
  return Uint32Array.from(out);
}
function triDist(px, py, pz, P, a, b, c, o) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2],
    abx = P[b] - ax,
    aby = P[b + 1] - ay,
    abz = P[b + 2] - az,
    acx = P[c] - ax,
    acy = P[c + 1] - ay,
    acz = P[c + 2] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  let v = 0,
    w = 0;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else {
      const cpx = apx - acx,
        cpy = apy - acy,
        cpz = apz - acz,
        d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz;
      const vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) w = 1;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
      else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
          w = (d4 - d3) / (d4 - d3 + (d5 - d6));
          v = 1 - w;
        } else {
          const den = 1 / (va + vb + vc || 1);
          v = vb * den;
          w = vc * den;
        }
      }
    }
  }
  o[0] = 1 - v - w;
  o[1] = v;
  o[2] = w;
  const x = apx - abx * v - acx * w,
    y = apy - aby * v - acy * w,
    z = apz - abz * v - acz * w;
  return x * x + y * y + z * z;
}
/*                                                                                   */
function finder(P, I, lim) {
  const cell = 0.006,
    H = 8192,
    bb = [0, 0, 0],
    c = (v) => Math.floor(v / cell),
    key = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (H - 1);
  const cnt = new Int32Array(H + 1),
    T = I.length / 3,
    sp = new Int32Array(T * 6);
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      d = I[t * 3 + 2] * 3,
      o = t * 6;
    for (let k = 0; k < 3; k++) {
      sp[o + k] = c(Math.min(P[a + k], P[b + k], P[d + k]) - lim);
      sp[o + 3 + k] = c(Math.max(P[a + k], P[b + k], P[d + k]) + lim);
    }
    for (let x = sp[o]; x <= sp[o + 3]; x++)
      for (let y = sp[o + 1]; y <= sp[o + 4]; y++) for (let z = sp[o + 2]; z <= sp[o + 5]; z++) cnt[key(x, y, z) + 1]++;
  }
  for (let i = 0; i < H; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, H),
    L = new Int32Array(cnt[H]);
  for (let t = 0; t < T; t++) {
    const o = t * 6;
    for (let x = sp[o]; x <= sp[o + 3]; x++)
      for (let y = sp[o + 1]; y <= sp[o + 4]; y++)
        for (let z = sp[o + 2]; z <= sp[o + 5]; z++) L[fill[key(x, y, z)]++] = t * 3;
  }
  return (x, y, z, enough) => {
    const k = key(c(x), c(y), c(z)),
      e2 = enough * enough;
    let best = Infinity;
    for (let i = cnt[k]; i < cnt[k + 1]; i++) {
      const t = L[i],
        q = triDist(x, y, z, P, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3, bb);
      if (q < best) {
        best = q;
        if (q <= e2) break;
      }
    }
    return best <= lim * lim ? Math.sqrt(best) : Infinity;
  };
}
/*                                                                                       */
function over(P, I, W, step, f) {
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      A = a * 3,
      B = b * 3,
      C = c * 3;
    const L = Math.max(
      Math.hypot(P[A] - P[B], P[A + 1] - P[B + 1], P[A + 2] - P[B + 2]),
      Math.hypot(P[B] - P[C], P[B + 1] - P[C + 1], P[B + 2] - P[C + 2]),
      Math.hypot(P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]),
    );
    const k = Math.max(1, Math.min(12, Math.ceil(L / step)));
    for (let i = 0; i < k; i++)
      for (let j = 0; j < k - i; j++) {
        const u = (i + 1 / 3) / k,
          v = (j + 1 / 3) / k,
          w = 1 - u - v,
          q = W[a] * w + W[b] * u + W[c] * v;
        if (q <= 0.5) continue;
        if (
          f(
            P[A] * w + P[B] * u + P[C] * v,
            P[A + 1] * w + P[B + 1] * u + P[C + 1] * v,
            P[A + 2] * w + P[B + 2] * u + P[C + 2] * v,
            t,
          )
        )
          return true;
      }
  }
  return false;
}
/* 
                                                                                              
                                                                                                                        
 */
function pinGuard(m, shapes) {
  const W = m.pinned,
    n = m.n;
  if (!W) return null;
  const core = pinTris(m.indices, W, n, false);
  if (!core.length) return null;
  const wide = pinTris(m.indices, W, n, true),
    vs = [...new Set(core)].filter((v) => inPin(W, v));
  const e = meanEdge(m.positions, core) || 0.005,
    step = Math.max(0.003, Math.min(0.006, e * 1.5)),
    R = PIN_TOL * 1.2;
  const fine = [],
    pts = shapes.map((P) => {
      const A = [];
      for (const v of vs) A.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], v);
      if (e > 0.004)
        over(P, core, W, step, (x, y, z, t) => {
          A.push(x, y, z, core[t]);
          return false;
        });
      return A;
    });
  return {
    m,
    core,
    vs,
    shapes,
    off(S, I, W2, n2, lim, hit, oneWay) {
      let worst = 0;
      const near = pinTris(I, W2, n2, true),
        mine = oneWay ? null : pinTris(I, W2, n2, false);
      if (!near.length) return Infinity;
      for (let s = 0; s < shapes.length && s < S.length; s++) {
        const Q = S[s],
          C = finder(Q, near, R),
          A = pts[s];
        for (let i = 0; i < A.length; i += 4) {
          const d = C(A[i], A[i + 1], A[i + 2], hit ? lim : worst);
          if (d > worst) worst = d;
          if (d > lim) {
            if (!hit) return worst;
            hit(A[i + 3]);
          }
        }
        if (oneWay) continue;
        const F = (fine[s] ||= finder(shapes[s], wide, R));
        const toF = (x, y, z, t) => {
          const d = F(x, y, z, hit ? lim : worst);
          if (d > worst) worst = d;
          if (d > lim) {
            if (!hit) return true;
            hit(mine[t]);
            hit(mine[t + 1]);
            hit(mine[t + 2]);
          }
          return false;
        };
        if (over(Q, mine, W2, step, toF)) return worst;
        if (S !== shapes) {
          const seen = new Uint8Array(n2);
          for (let t = 0; t < mine.length; t++) {
            const v = mine[t];
            if (seen[v] || !inPin(W2, v)) continue;
            seen[v] = 1;
            if (toF(Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2], t - (t % 3))) return worst;
          }
        }
      }
      return worst;
    },
  };
}
/* 
                                                                                                                     
                                                                                                
 */
function patchOf(m, G, separate) {
  const W = m.pinned,
    I = G.core,
    lim = PIN_TOL * 0.75;
  if (G.vs.length <= 64 || I.length <= 3 * 64) return I;
  const o = {
    lockBorder: true,
    dropSmall: 0,
    looseFallback: false,
    separate,
    poses: G.shapes.slice(1, 3),
    ratios: [0.6, 0.4, 0.27, 0.18, 0.12, 0.08],
  };
  const mesh = { positions: G.shapes[0], indices: I };
  const run = (lock) => {
    const L = [
      I,
      ...buildChain(mesh, { ...o, lock })
        .levels.slice(1)
        .map((l) => l.indices),
    ];
    let lo = 0,
      hi = L.length;
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1;
      if (G.off(G.shapes, L[k], W, m.n, lim) > lim) hi = k;
      else lo = k;
    }
    return { best: L[lo], bad: L[hi] || null };
  };
  let r = run(undefined);
  const lock = new Uint8Array(m.n);
  for (let k = 0; k < 1 && r.bad; k++) {
    let c = 0;
    G.off(G.shapes, r.bad, W, m.n, lim, (v) => {
      if (!lock[v]) {
        lock[v] = 1;
        c++;
      }
    });
    if (!c || c > G.vs.length * 0.3) break;
    const r2 = run(lock);
    if (r2.best.length >= r.best.length) break;
    r = r2;
  }
  return r.best;
}
function chain(m, src, floor, poses, ratios0, keep, G) {
  const n0 = m.indices.length / 3,
    ratios = [];
  for (const r of ratios0 || [0.5, 0.25, 0.12, 0.06]) {
    if (n0 * r < 24) break;
    if (floor && n0 * r < floor * 0.9) {
      const last = ratios.length ? ratios[ratios.length - 1] : 1;
      if (floor / n0 < last * 0.75) ratios.push(floor / n0);
      break;
    }
    ratios.push(r);
  }
  if (!ratios.length || src.reduce === 'none' || src.reduce === false) return [{ indices: m.indices, error: 0 }];
  let shade = src.shadeError === false || (V3 && (src.preserve === false || src.preserve === 0)) ? null : fineShade(m),
    sw = 1;
  const ro = optsFor(m, src, keep, {
    ratios,
    looseFallback: false,
    ...(shade ? { morph: true } : {}),
    ...(poses ? { poses } : {}),
  });
  if (V3 && shade) {
    const w = SH.preserveOf(src, keep || src.team);
    if (w?.ao && (ro.attrs || ro.attrError) && aware()) {
      shade = null;
      delete ro.morph;
    } else if (src.preserve != null && w) {
      sw = w.ao || 0;
      if (!sw) {
        shade = null;
        delete ro.morph;
      }
    }
  }
  let ch, out;
  if (G) {
    const own = m === G.m ? G : pinGuard(m, G.of(m)),
      W = m.pinned,
      I = m.indices;
    if (own) {
      const patch = patchOf(m, own, ro.separate),
        rest = [];
      for (let t = 0; t < I.length; t += 3)
        if (!(inPin(W, I[t]) || inPin(W, I[t + 1]) || inPin(W, I[t + 2]))) rest.push(I[t], I[t + 1], I[t + 2]);
      ch =
        rest.length >= 72
          ? buildChain(
              { positions: m.positions, indices: Uint32Array.from(rest) },
              { ...ro, lockBorder: true, looseFallback: false },
            )
          : {
              levels: [
                { indices: Uint32Array.from(rest), error: 0 },
                { indices: Uint32Array.from(rest), error: PIN_TOL },
              ],
            };
      out = [{ indices: I, error: 0 }];
      for (let l = 1; l < ch.levels.length; l++) {
        const q = ch.levels[l];
        if (l > 1 && q.error > Math.max(ch.levels[l - 1].error * 12, 0.01)) break;
        const J = new Uint32Array(q.indices.length + patch.length);
        J.set(q.indices);
        J.set(patch, q.indices.length);
        if (J.length > out[out.length - 1].indices.length * 0.9) break;
        out.push({ indices: J, error: q.error });
      }
      if (own !== G)
        while (out.length > 1 && G.off(G.of(m), out[out.length - 1].indices, W, m.n, PIN_TOL) > PIN_TOL) out.pop();
      ch.levels.length = Math.min(ch.levels.length, out.length);
    }
  }
  if (!out) {
    ch = buildChain({ positions: m.positions, indices: m.indices }, ro);
    out = ch.levels.map((l) => ({ indices: l.indices, error: l.error }));
  }
  if (shade && out.length > 1) {
    const e0 = meanEdge(m.positions, m.indices),
      used = new Uint8Array(m.n),
      to = Uint32Array.from({ length: m.n }, (_, i) => i);
    for (const v of m.indices) used[v] = 1;
    const st = Math.max(1, Math.floor(m.n / 8000)),
      sum = new Float32Array(m.n),
      cnt = new Uint16Array(m.n);
    let prev = 0;
    for (let l = 1; l < out.length; l++) {
      const mv = ch.levels[l - 1].morphTo,
        I = out[l].indices,
        ds = [];
      sum.fill(0);
      cnt.fill(0);
      for (let t = 0; t < I.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const a = I[t + k],
            b = I[t + ((k + 1) % 3)];
          sum[a] += shade[b];
          cnt[a]++;
        }
      for (let i = 0; i < m.n; i += st) {
        if (!used[i]) continue;
        const j = (to[i] = mv[to[i]]);
        if (j === i) continue;
        ds.push(Math.abs(shade[i] - (cnt[j] ? 0.5 * (shade[j] + sum[j] / cnt[j]) : shade[j])));
      }
      ds.sort((a, b) => a - b);
      const dev = ds[Math.floor(ds.length * 0.9)] || 0,
        size = e0 * Math.sqrt(n0 / (I.length / 3));
      prev = out[l].error = Math.max(prev, out[l].error, Math.min(3, dev / 0.1) * size * 0.05 * sw);
    }
  }
  return out;
}
function settle(src, levels, base, depth, dist) {
  const L = levels.map((l, i) => ({ ...l, depth: i === 0 ? depth : undefined }));
  let s2 = src;
  if (dist && src.farError == null && (src.far || (src.add ? 'none' : 'base')) === 'base' && base.indices.length) {
    const ds = [],
      st = Math.max(1, Math.floor(dist.length / 2000));
    for (let i = 0; i < dist.length; i += st) ds.push(dist[i]);
    ds.sort((a, b) => a - b);
    const e = Math.max(ds[Math.floor(ds.length * 0.95)] || 0, oneWay(base, levels[0]));
    s2 = { ...src, farError: Math.max(e, levels[levels.length - 1].error) };
  }
  let { far, farError } = farOf(s2, L, base);
  if (far !== 'last' && isFinite(farError)) {
    if (src.farError == null) farError = Math.max(farError, levels[levels.length - 1].error * 1.25, 1e-5);
    else while (levels.length > 1 && levels[levels.length - 1].error >= farError) levels.pop();
  }
  return { far, farError };
}
function oneWay(a, b) {
  const find = locator(b.positions, b.indices),
    o = { tri: -1, b: [0, 0, 0], d: 0 },
    ds = [],
    T = a.indices.length / 3,
    st = Math.max(1, Math.floor(T / 500)),
    P = a.positions;
  for (let t = 0; t < T; t += st) {
    const i = a.indices[t * 3] * 3,
      j = a.indices[t * 3 + 1] * 3,
      k = a.indices[t * 3 + 2] * 3;
    ds.push(
      find((P[i] + P[j] + P[k]) / 3, (P[i + 1] + P[j + 1] + P[k + 1]) / 3, (P[i + 2] + P[j + 2] + P[k + 2]) / 3, o).d,
    );
  }
  ds.sort((x, y) => x - y);
  return ds[Math.floor(ds.length * 0.95)] || 0;
}
/* 
                                                                                                                                   
                                                                                                                                  
 */
/*                                                                           */
function bakeInto(m, b, sun) {
  const q = V3 && SH.bakeOf(b);
  if (!q) return;
  const dir =
    Array.isArray(q.sun) || ArrayBuffer.isView(q.sun) ? Array.from(q.sun) : q.sun === false ? null : sun || null;
  const res = SH.bakeLight(
    { positions: m.positions, normals: m.normals, indices: m.indices, n: m.n, uvs: m.uvs, localEdge: m.localEdge },
    { ...q, sun: dir },
  );
  const A = res?.shade || res?.ao;
  if (!A || A.length < m.n) return;
  const A0 = m.ao || new Float32Array(m.n).fill(1),
    out = new Float32Array(m.n),
    F = m.fineAo ? Float32Array.from(m.fineAo) : new Float32Array(m.n);
  for (let i = 0; i < m.n; i++) {
    const v = isFinite(A[i]) ? Math.min(1, Math.max(0, A[i])) : 1;
    out[i] = A0[i] * v;
    F[i] += out[i] - A0[i];
  }
  m.ao = out;
  m.fineAo = F;
}
/*                                                                           */
function fromCage(cage, o) {
  const n = cage.n,
    tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    tri[i * 3] = tri[i * 3 + 1] = tri[i * 3 + 2] = i;
    bary[i * 3] = 1;
  }
  const m = {
    n,
    positions: cage.positions,
    normals: cage.normals,
    normals0: cage.normals,
    indices: Uint32Array.from(cage.indices),
    bind: { tri, bary },
    off: new Float32Array(n * 3),
    driven: [],
    uvs: cage.uvs,
    edges: cage.edges,
    ao: cage.ao,
  };
  if (o.pin) {
    const w = pinsOf(m, cage, o);
    if (w) m.pinned = w;
  }
  if (cage.triOwner) {
    m.positions = cage.positions.slice();
    unshare(m, cage.triOwner);
    m.multi = true;
  } else m.owner = new Uint32Array(n).fill(o.owner ?? 0);
  return m;
}
/*                                                                       */
function shadeStep(fine, coarse, w) {
  const A = fine.ao,
    B = coarse.ao;
  if (!A || !B) return 0;
  const find = locator(coarse.positions, coarse.indices),
    hit = { tri: -1, b: [0, 0, 0], d: 0 },
    I = fine.indices,
    ds = [],
    st = Math.max(1, Math.floor(I.length / 600));
  for (let t = 0; t < I.length; t += st) {
    const i = I[t],
      P = fine.positions;
    find(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], hit);
    if (hit.tri < 0) continue;
    let v = 0;
    for (let k = 0; k < 3; k++) v += B[coarse.indices[hit.tri * 3 + k]] * hit.b[k];
    ds.push(Math.abs(A[i] - v));
  }
  ds.sort((a, b) => a - b);
  const dev = ds[Math.floor(ds.length * 0.9)] || 0;
  return Math.min(3, dev / 0.1) * meanEdge(coarse.positions, coarse.indices) * 0.05 * w;
}
export function buildUnit(src, base, cage, o = {}) {
  const t0 = now();
  const flat = new Set(list(src.flat));
  const keep = V3 ? o.keep : null,
    pin = V3 ? (src.pin ?? src.displace?.pin) : undefined,
    bake = V3 ? (src.bake ?? src.displace?.bake) : null;
  const below = V3 && !src.add ? SH.belowOf(src) : 0;
  const replaces = !src.add && (src.far || 'base') === 'base';
  const floor = below ? 0 : replaces ? base.indices.length / 3 : 0;
  const deep = (n0) => (below ? SH.ratiosTo(n0, Math.max(24, (base.indices.length / 3) * below)) : undefined);
  const sane = below ? Math.max(0.01, boundsOf(base.positions).sphere[3] * 0.06) : Infinity;
  let G = null;
  const first = (m) => {
    if (!V3 || !m.pinned) return;
    const P = bentPoses(m, cage, o.pinPoses),
      off = drivenInPin(m),
      of = (q) => (q.shapes ||= pinShapes(q, cage, P, off));
    G = pinGuard(m, of(m));
    if (G) {
      G.of = of;
      G.poses = P;
    }
  };
  const auto = (m, poses, r) => {
    if (G && !m.pinned) m.pinned = new Float32Array(m.n);
    const lv = chain(m, src, floor, poses, r || deep(m.indices.length / 3), keep, G);
    if (below) while (lv.length > 1 && lv[lv.length - 1].error > sane) lv.pop();
    return lv;
  };
  let meshes = [],
    levels = [],
    depth,
    dist = null;
  const posed = (m) => (o.pose ? [poseOf(m, o.pose, cage)] : null);
  if (src.kind === 'displace') {
    const d = src.displace;
    if (!d || typeof d !== 'object') throw new Error('displace needs { edge, fn | map }');
    const m = displaceBound(base, d, {
      edge: o.edge,
      maxTriangles: o.maxTriangles || src.maxTriangles,
      flat: src.flat,
      localVertex: o.localVertex,
      drive: src.drive,
      each: o.each,
      edges: o.edges,
      floor: o.floor,
      fade: o.fade,
      tol: o.tol,
      adaptive: o.adaptive,
      ao: src.ao,
      pin: src.pin,
    });
    if (!m.indices.length) return null;
    if (m.triOwner) {
      unshare(m, m.triOwner);
      m.multi = true;
    } else m.owner = new Uint32Array(m.n).fill(o.owner ?? 0);
    depth = m.depth;
    if (bake) bakeInto(m, bake, o.sun);
    first(m);
    meshes = [m];
    levels = auto(m, posed(m)).map((l) => ({ ...l, mesh: 0 }));
  } else if (V3 && (src.fromBase || src.mesh === 'base')) {
    const m = fromCage(cage, { ...o, pin });
    if (bake) bakeInto(m, bake, o.sun);
    first(m);
    meshes = [m];
    levels = auto(m, posed(m)).map((l) => ({ ...l, mesh: 0 }));
    if (levels.length < 2 && !bake) return null;
  } else if (src.kind === 'mesh' || src.kind === 'levels' || src.kind === 'instances') {
    let L = (
      src.kind === 'levels'
        ? list(src.levels).map((l) => readMesh(l, src.drive))
        : [src.kind === 'instances' ? mergeInstances(src.instances) : readMesh(src.mesh, src.drive)]
    ).filter((l) => l && l.indices.length);
    if (!L.length) return null;
    const cap = src.maxTriangles || 0;
    if (cap && src.kind === 'levels')
      while (L.length > 1 && L.reduce((s, l) => s + l.indices.length / 3, 0) > cap) L.shift();
    let prev = 0;
    const pw =
      V3 && src.kind === 'levels' && (keep || src.preserve != null) ? SH.preserveOf(src, keep || src.team) : null;
    let cutAt = -1;
    for (let i = 0; i < L.length; i++) {
      const l = L[i],
        m = bindMesh(l, cage, flat, { ...o, drive: src.drive, pin });
      if (!i) first(m);
      else if (G && G.off(G.of(m), m.indices, m.pinned || new Float32Array(m.n), m.n, PIN_TOL) > PIN_TOL) {
        cutAt = i;
        break;
      }
      if (bake) bakeInto(m, bake, o.sun);
      let e = i === 0 ? 0 : (l.error ?? measureError(meshes[0], m));
      if (i && l.error == null && pw?.ao && (L[0].ao || bake)) e = Math.max(e, shadeStep(meshes[0], m, pw.ao));
      if (i) e = Math.max(e, prev * 1.0001 + 1e-7);
      prev = e;
      meshes.push(m);
      levels.push({ mesh: meshes.length - 1, indices: m.indices, error: e });
    }
    if (cage === base) dist = meshes[0].bind.dist || null;
    if (src.kind !== 'levels') {
      const m = meshes[0];
      let lv;
      if (cap && m.indices.length / 3 > cap && G) {
        const r = cap / (m.indices.length / 3);
        lv = auto(m, posed(m), below ? [r, ...deep(cap).map((x) => x * r)] : [r, r / 2, r / 4, r / 8]);
        if (lv.length > 1 && lv[1].indices.length / 3 <= cap * 1.1) {
          lv = lv.slice(1);
          lv[0].error = 0;
        }
      } else if (cap && m.indices.length / 3 > cap) {
        const r = cap / (m.indices.length / 3);
        lv = buildChain(
          { positions: m.positions, indices: m.indices },
          optsFor(m, src, keep, { ratios: below ? [r, ...deep(cap).map((x) => x * r)] : [r, r / 2, r / 4, r / 8] }),
        )
          .levels.slice(1)
          .map((l) => ({ indices: l.indices, error: l.error }));
        if (!lv.length) lv = [{ indices: m.indices, error: 0 }];
        lv[0].error = 0;
      } else lv = auto(m, posed(m));
      levels = lv.map((l) => ({ ...l, mesh: 0 }));
    } else if (below || cutAt > 0) {
      const k = meshes.length - 1,
        m = meshes[k],
        e0 = levels[levels.length - 1].error;
      let lv = auto(m, posed(m)).slice(1);
      if (cutAt > 0 && !below) {
        const end = L[L.length - 1].indices.length;
        lv = lv.filter((l, i) => !i || lv[i - 1].indices.length > end * 1.2);
      }
      const least = cutAt > 0 ? L[cutAt].error || 0 : 0;
      const lift = lv.length ? Math.max(0, least - e0 - lv[0].error) : 0;
      for (const l of lv) levels.push({ mesh: k, indices: l.indices, error: e0 + l.error + lift });
    }
  } else throw new Error(`${src.kind} sources are not supported on deformed meshes`);
  const full = levels.map((l) => ({ positions: meshes[l.mesh].positions, indices: l.indices, error: l.error }));
  let { far, farError } = below ? { far: 'last', farError: Infinity } : settle(src, full, base, depth, dist);
  levels = levels.slice(0, full.length);
  for (let i = 1; i < levels.length; i++)
    levels[i].error = Math.max(levels[i].error, levels[i - 1].error * 1.0001 + 1e-7);
  let gate = farError;
  if (G && far === 'base' && base.indices.length && baseOff(G, base) > PIN_TOL) {
    far = 'last';
    farError = Infinity;
  }
  return { src, meshes, levels, far, farError, gate, pinned: !!G, ms: now() - t0 };
}
/*                                                                 */
function baseOff(G, base) {
  const W = new Float32Array(base.n);
  for (const v of G.vs) for (let j = 0; j < 3; j++) if (G.m.bind.bary[v * 3 + j] > 0.05) W[G.m.bind.tri[v * 3 + j]] = 1;
  const S = [base.positions, ...G.poses];
  return G.off(S, base.indices, W, base.n, PIN_TOL, null, true);
}
function poseOf(m, pose, cage) {
  const P = new Float32Array(m.n * 3),
    B = m.bind;
  for (let i = 0; i < m.n; i++)
    for (let k = 0; k < 3; k++) {
      let a = 0,
        b = 0;
      for (let j = 0; j < 3; j++) {
        const v = B.tri[i * 3 + j],
          w = B.bary[i * 3 + j];
        a += pose[v * 3 + k] * w;
        b += cage.positions[v * 3 + k] * w;
      }
      P[i * 3 + k] = a + (m.positions[i * 3 + k] - b);
    }
  return P;
}
/* 
                                                                                                                                          
                                                   
 */
export function packUnit(u, from0 = 0) {
  const LV = u.levels.slice(from0);
  const order = u.meshes.map((m) => new Int32Array(m.n).fill(-1));
  let cap = 0;
  for (const m of u.meshes) cap += m.n;
  const FM = new Int32Array(cap),
    FV = new Int32Array(cap);
  let n = 0;
  const need = new Array(LV.length).fill(0);
  for (let l = LV.length - 1; l >= 0; l--) {
    const L = LV[l],
      ord = order[L.mesh],
      I = L.indices,
      mi = L.mesh;
    for (let i = 0; i < I.length; i++) {
      const v = I[i];
      if (ord[v] < 0) {
        ord[v] = n;
        FM[n] = mi;
        FV[n++] = v;
      }
    }
    need[l] = n;
  }
  const lead = u.meshes.reduce((a, m) => ((m.driven?.length || 0) > (a?.length || 0) ? m.driven : a), []),
    K = lead.length;
  const pick = (get, s, T = Float32Array, dflt = 0) => {
    const R = new T(n * s),
      As = u.meshes.map(get);
    for (let i = 0; i < n; i++) {
      const A = As[FM[i]],
        v = FV[i] * s,
        w = i * s;
      if (!A) {
        for (let k = 0; k < s; k++) R[w + k] = dflt;
      } else if (s === 3) {
        R[w] = A[v];
        R[w + 1] = A[v + 1];
        R[w + 2] = A[v + 2];
      } else for (let k = 0; k < s; k++) R[w + k] = A[v + k];
    }
    return R;
  };
  const out = {
    n,
    need,
    K,
    positions: pick((m) => m.positions, 3),
    normals: pick((m) => m.normals, 3),
    normals0: pick((m) => m.normals0, 3),
    off: pick((m) => m.off, 3),
    tri: pick((m) => m.bind.tri, 3, Uint32Array),
    bary: pick((m) => m.bind.bary, 3),
    uvs: pick((m) => m.uvs, 2),
    edges: pick((m) => m.edges, 1, Float32Array, 100),
    ao: pick((m) => m.ao, 1, Float32Array, 1),
    owner: pick((m) => m.owner, 1, Uint32Array),
  };
  out.driven = lead.map((L, k) => ({
    drive: L.drive,
    guessed: L.guessed,
    min: L.min,
    slot: L.slot || 0,
    li: L.li,
    off: pick((m) => m.driven[k]?.off, 3),
    dn: pick((m) => m.driven[k]?.dn, 3),
  }));
  out.levels = LV.map((L) => {
    const I = L.indices,
      O = order[L.mesh],
      Y = new Uint32Array(I.length);
    for (let i = 0; i < I.length; i++) Y[i] = O[I[i]];
    return Y;
  });
  out.errors = LV.map((L, i) => (i ? L.error : 0));
  let reach = 0;
  {
    const O = out.off,
      D = out.driven.map((L) => L.off);
    for (let i = 0; i < n * 3; i += 3) {
      let x = O[i],
        y = O[i + 1],
        z = O[i + 2];
      for (let k = 0; k < D.length; k++) {
        const Q = D[k];
        x += Q[i];
        y += Q[i + 1];
        z += Q[i + 2];
      }
      const r = Math.sqrt(x * x + y * y + z * z);
      if (r > reach) reach = r;
    }
  }
  out.reach = reach;
  return out;
}
/*                                                                                                */
export function touching(P, groups, may) {
  const key = (v) =>
    `${Math.round(P[v * 3] * 2e4)},${Math.round(P[v * 3 + 1] * 2e4)},${Math.round(P[v * 3 + 2] * 2e4)}`;
  const par = groups.map((_, i) => i),
    find = (i) => {
      while (par[i] !== i) i = par[i] = par[par[i]];
      return i;
    },
    seen = new Map();
  groups.forEach((I, g) => {
    for (const v of I) {
      const k = key(v),
        h = seen.get(k);
      if (h === undefined) {
        seen.set(k, [g]);
        continue;
      }
      if (h.includes(g)) continue;
      for (const q of h) if (!may || may(g, q)) par[find(g)] = find(q);
      h.push(g);
    }
  });
  const out = new Map();
  groups.forEach((_, g) => {
    const r = find(g);
    if (!out.has(r)) out.set(r, []);
    out.get(r).push(g);
  });
  return [...out.values()];
}
/*                                        */
export function inside(b, x, y, z, pad = 0) {
  if (!b) return false;
  if (b.min && b.max)
    return (
      x >= b.min[0] - pad &&
      x <= b.max[0] + pad &&
      y >= b.min[1] - pad &&
      y <= b.max[1] + pad &&
      z >= b.min[2] - pad &&
      z <= b.max[2] + pad
    );
  return Math.hypot(x - b[0], y - b[1], z - b[2]) <= b[3] + pad;
}
export function geomBounds(s) {
  if (s.bounds) return s.bounds;
  const m = toMesh(s.mesh || s.levels?.[0] || s.proxy);
  if (!m) return null;
  const b = boundsOf(m.positions);
  return { min: b.min, max: b.max };
}

const IDS = new WeakMap();
let nextId = 1;
export const idOf = (o) => {
  let i = IDS.get(o);
  if (!i) IDS.set(o, (i = nextId++));
  return i;
};
export function hasher() {
  let a = 2166136261,
    b = 0x9747b28c;
  const H = {
    i(v) {
      a = Math.imul(a ^ (v | 0), 16777619);
      b = Math.imul(b ^ (v | 0), 0x5bd1e995);
      b ^= b >>> 13;
      return H;
    },
    f(v) {
      return H.i(Math.round(v * 2e5));
    },
    s(s) {
      s = String(s);
      for (let k = 0; k < s.length; k++) H.i(s.charCodeAt(k));
      return H.i(s.length);
    },
    arr(A, max = 4096) {
      if (!A) return H.i(-7);
      H.i(A.length);
      const st = Math.max(1, Math.floor(A.length / max));
      for (let k = 0; k < A.length; k += st) H.f(A[k]);
      if (A.length) H.f(A[A.length - 1]);
      return H;
    },
    key: () => (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36),
  };
  return H;
}
const hashMesh = (H, m) => {
  if (!m) return H.i(0);
  if (m.pinned) H.arr(m.pinned, 512);
  if (m.mask && m.mask !== m.edges) H.arr(m.mask, 256);
  H.arr(m.positions).arr(m.indices).arr(m.uvs, 1024).arr(m.ao, 512).arr(m.edges, 512).arr(m.normals, 512);
  for (const L of m.layers || []) H.arr(L.off, 512).f(L.min || 0);
  if (m.given_bind) H.arr(m.given_bind.tri, 256);
  return H.f(m.error || 0);
};
/* 
                                                                                                                      
                                                   
 */
export function unitKey(src, base, cage, o) {
  const H = hasher();
  H.s(src.kind).s(
    JSON.stringify([
      src.far,
      src.farError,
      src.add,
      src.flat,
      src.keepSmall,
      src.maxTriangles,
      src.reduce,
      src.shadeError,
      src.reach,
      !!src.drive,
      o.maxTriangles,
    ]),
  );
  if (V3) {
    const k = SH.optKey(src);
    if (k) H.s(k);
    if (o.keep) H.s('keep:' + o.keep);
    if (o.sun) for (const v of o.sun) H.i(Math.round(v * 50));
    for (const e of o.each || []) if (e.d?.pin) H.s(SH.optKey({ pin: e.d.pin }));
  }
  hashMesh(H, base);
  H.arr(base.triOwner, 2048);
  if (cage !== base) hashMesh(H, cage);
  H.i(o.owner ?? -1);
  if (src.kind === 'displace') {
    const each = o.each || [{ d: src.displace, drive: src.drive, localVertex: o.localVertex }];
    const at = { u: 0, v: 0, vertex: 0, edge: 0.004, modelVertex: 0, local: 0 };
    each.forEach((e, s) => {
      const d = e.d;
      if (!isObj(d)) throw new Error('displace needs { edge, fn | map }');
      const pts = [];
      const st = Math.max(1, Math.floor(base.n / 400));
      for (
        let i = 0;
        i < base.n && pts.length < 48;
        i += each.length > 1 ? Math.max(1, st >> 2) : Math.max(1, Math.floor(base.n / 48))
      )
        if (each.length === 1 || base.owner[i] === s) pts.push(i);
      H.s(JSON.stringify([d.smooth, d.pinBorder, d.maxTriangles, d.min, d.adaptive]));
      for (const a of [d.ao, d.cavity, src.ao]) {
        if (isObj(a)) H.arr(a.data, 512).f(a.scale ?? 1);
        else if (a) H.s(a);
      }
      if (typeof d.edge === 'function') {
        H.s(d.edge);
        for (const i of pts)
          H.f(Math.min(1e3, +d.edge(base.positions[i * 3], base.positions[i * 3 + 1], base.positions[i * 3 + 2]) || 0));
      } else H.f(d.edge ?? o.edge ?? 0);
      for (const L of layersOf(d)) {
        const dr = driveOf(L) || driveOf(d) || e.drive;
        H.s(JSON.stringify([!!dr, dr ? (dr.min ?? L.min ?? d.min ?? 0) : 0, L.gain, L.weight]));
        if (L.map) {
          const m = L.map;
          H.s(
            JSON.stringify([
              m.width,
              m.height,
              m.scale,
              m.depth,
              m.bias,
              m.rect,
              m.repeat,
              m.wrap,
              m.wrapU,
              m.repeatU,
              m.wrapV,
            ]),
          ).arr(m.data, 2048);
        }
        if (typeof L.fn === 'function') {
          H.s(L.fn);
          for (const i of pts) {
            const P = base.positions,
              N = base.normals;
            at.u = base.uvs ? base.uvs[i * 2] : 0;
            at.v = base.uvs ? base.uvs[i * 2 + 1] : 0;
            at.modelVertex = base.model ? base.model[i] : i;
            at.local = base.local ? base.local[i] : i;
            at.vertex = e.localVertex ? at.local : at.modelVertex;
            const r = L.fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], at);
            if (r && typeof r === 'object') H.f(r[0]).f(r[1]).f(r[2]);
            else H.f(+r || 0);
          }
        }
      }
    });
  } else if (src.kind === 'mesh') hashMesh(H, readMesh(src.mesh, src.drive));
  else if (src.kind === 'levels') for (const l of list(src.levels)) hashMesh(H, readMesh(l, src.drive));
  else H.i(idOf(src.instances));
  return H.key();
}
export { subset, locator, toMesh, measureError, normalsOf, areaOf };
