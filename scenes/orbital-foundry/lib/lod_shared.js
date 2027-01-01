import * as __L1 from './l1snap.js';

import { densify, interpolate, interpolateSkin, normalsOf } from './lod_densify.js';
import { buildChain, weld } from './lod_cluster.js';
import * as X from './lod_extra.js';
export {
  setting,
  zoomOf,
  zoomOver,
  shotError,
  preserveOf,
  attrChannels,
  attrScale,
  belowOf,
  ratiosTo,
  pinOf,
  pinWeights,
  bakeOf,
  bakeLight,
  keepOpts,
  optKey,
} from './lod_extra.js';
const G = globalThis;
const KEY = Symbol.for('of.lod');
export const BUDGET = {
  surface: { drawn: 6e6, stored: 12e6 },
  crew: { drawn: 3e6, stored: 8e6 },
  owner: { drawn: 8e6, stored: 20e6 },
};
export const COLORS = [
  [0.9, 0.08, 0.06],
  [1, 0.45, 0.05],
  [0.95, 0.85, 0.1],
  [0.15, 0.75, 0.2],
  [0.1, 0.4, 1],
  [0.6, 0.2, 0.9],
];
export const GREY = [0.45, 0.45, 0.45];
function readCfg() {
  const T = G.__cfg || {};
  let c = T.lod ?? T.config?.lod;
  if (c === undefined || c === null || c === true) c = {};
  if (c === false || c === 0 || c === 'off') c = { on: false };
  if (T.dense === false) c = { ...c, on: false };
  if (T.lodForce != null || T.lodError != null || T.lodDebug != null)
    c = { force: T.lodForce, error: T.lodError, debug: T.lodDebug, ...c };
  const on = !(c.on === false || c.dense === false || c.off === true || c.enabled === false);
  const budget = {};
  for (const k in BUDGET)
    budget[k] = { ...BUDGET[k], ...(c.budget && typeof c.budget[k] === 'object' ? c.budget[k] : {}) };
  return {
    ...c,
    on,
    error: c.error > 0 ? +c.error : 1,
    force: c.force ?? null,
    debug: !!c.debug,
    teams: c.teams || {},
    cover: c.cover || 'film',
    budget,
  };
}
const R = (G[KEY] ||= {
  cfg: readCfg(),
  frame: null,
  view: null,
  halves: {},
  sources: [],
  hooks: { prepare: [], frame: [] },
  ranges: new Map(),
  warnings: [],
});
export const LOD = R;
export const cfg = () => R.cfg;
export const isOn = (team) => R.cfg.on && R.cfg.teams[team] !== false;
export function warn(msg, e) {
  const s = `lod: ${msg}${e ? ': ' + (e.message || e) : ''}`;
  R.warnings.push(s);
  console.warn(s);
}

export function setFrame(f) {
  R.frame = f;
  const c = f.camera,
    tanY = c.tanHalfY || Math.tan(((c.fovY || 45) * Math.PI) / 360);
  R.view = {
    eye: c.position,
    fwd: c.forward,
    tanY,
    ppu: 540 / tanY / X.shotError(f.shot?.id),
    aspect: c.aspect || 16 / 9,
    viewProj: c.viewProjNJ || c.viewProj,
    t: f.t,
    local: f.local,
    shot: f.shot?.id,
    shotIndex: f.shotIndex,
    free: f.authored === false,
  };
}
/*                                                                                                   */
export function afterPose(st, list) {
  if (!R.view) return;
  for (const h of R.hooks.frame) {
    try {
      h(R.view, st, list);
    } catch (e) {
      if (!h.failed) {
        h.failed = true;
        warn('frame hook failed', e);
      }
    }
  }
}
/*                                                                                                                               */
export async function prepare(ctx) {
  R.ctx = ctx;
  const H = G.__dense?.cfg;
  if (H && typeof H === 'object')
    for (const k in H) if (R.cfg[k] === undefined && !['on', 'off', 'dense', 'enabled'].includes(k)) R.cfg[k] = H[k];
  const t0 = performance.now();
  R.prepMs = {};
  if (!globalThis.__dq && R.cfg.on)
    try {
      await import('../outside/x13/dense/q.js');
    } catch {}
  for (const h of R.hooks.prepare) {
    const t = performance.now();
    try {
      await h(ctx);
    } catch (e) {
      warn('prepare failed', e);
    }
    R.prepMs[h.name || Object.keys(R.prepMs).length] = Math.round(performance.now() - t);
  }
  R.prepTotal = Math.round(performance.now() - t0);
}

/*                                                                                  */
export const pxPerM = (d, view = R.view) => view.ppu / Math.max(d, 0.02);
/* 
                                                             
                                                                                                
 */
export function choose(errors, k, { bias = 1, farError = Infinity, scale = 1 } = {}) {
  const n = errors.length,
    f = R.cfg.force;
  if (f === 'base') return n;
  if (typeof f === 'number') return Math.max(0, Math.min(n - 1, f | 0));
  const s = (k * scale) / (R.cfg.error * (bias || 1));
  if (farError * s <= 1) return n;
  let l = 0;
  while (l + 1 < n && errors[l + 1] * s <= 1) l++;
  return l;
}
/*                                      */
export function blendOf(errors, l, k, { bias = 1, farError = Infinity, scale = 1 } = {}) {
  if (l >= errors.length || R.cfg.force != null) return 0;
  const next = l + 1 < errors.length ? errors[l + 1] : farError;
  if (!isFinite(next) || next <= 0) return 0;
  const s = (k * scale) / (R.cfg.error * (bias || 1)),
    a = (errors[l] || 0) * s,
    b = next * s;
  const lo = a > 0 ? a / b : 0.5,
    u = 1 / Math.max(b, 1e-6);
  return Math.max(0, Math.min(1, (u - lo) / Math.max(1 - lo, 1e-6)));
}
/*                          */
export function shadowLevel(l, n, mode = 'coarse') {
  return mode === 'same' ? l : mode === 'base' ? n : Math.min(n - 1, l + 1) < l ? l : Math.min(n - 1, l + 1);
}

/*                                                                                                                       */
export function report(rec) {
  const r = {
    team: 'owner',
    name: '',
    kind: '',
    half: '',
    stored: 0,
    drawn: 0,
    bytes: 0,
    ms: 0,
    levels: 0,
    level: -1,
    ...rec,
  };
  R.sources.push(r);
  return r;
}
/* 
                                                                                 
                                                                                                                       
 */
export function tag(owner, list) {
  if (list && list.length) R.ranges.set(owner, list);
  else R.ranges.delete(owner);
  R.tagVersion = (R.tagVersion || 0) + 1;
}
export function stats() {
  const teams = {};
  for (const s of R.sources) {
    const t = (teams[s.team] ||= { sources: 0, stored: 0, drawn: 0, MB: 0, ms: 0 });
    t.sources++;
    t.stored += s.stored;
    t.drawn += s.drawn;
    t.MB += s.bytes / 1048576;
    t.ms += s.ms;
  }
  for (const t of Object.values(teams)) {
    t.MB = +t.MB.toFixed(1);
    t.ms = Math.round(t.ms);
  }
  return {
    on: R.cfg.on,
    error: R.cfg.error,
    force: R.cfg.force,
    halves: Object.keys(R.halves),
    teams,
    sources: R.sources.map((s) => ({ ...s })),
    warnings: R.warnings.slice(),
    prepareMs: R.prepTotal || 0,
  };
}
G.__lod = Object.assign(G.__lod || {}, {
  stats,
  cfg: R.cfg,
  version: 6,
  views: G.__lod?.views || [],
  zoom: (shot, team) => X.zoomOf(null, team || 'owner', shot).keep,
  bake: (m, o) => X.bakeLight(toMesh(m), o || {}),
  reduce: (m, o = {}) => levelsOf({ preserve: true, team: 'owner', ...o, kind: 'mesh', mesh: m }, null, o),
});

const KINDS = ['mesh', 'levels', 'displace', 'build', 'chunks', 'instances', 'lazy', 'refine'];
const isMesh = (m) => !!m && typeof m === 'object' && !!(m.positions || (m.v && m.i) || m.mesh?.positions);
const kindOf = (s) =>
  s && typeof s === 'object'
    ? KINDS.find((k) => s[k] != null && !(k === 'mesh' && s.parts && s.mesh?.positions && s.error != null))
    : null;
const isLevels = (a) =>
  Array.isArray(a) &&
  a.length > 0 &&
  a.every(
    (x) =>
      isMesh(x) &&
      !KINDS.some((k) => k !== 'mesh' && x[k] != null) &&
      (x.error != null || x.positions || x.v || x.parts),
  );
/*                                                                            */
export function sources(d) {
  if (typeof d === 'function') return [{ kind: 'build', build: d }];
  if (!d || typeof d !== 'object') return [];
  if (Array.isArray(d)) return isLevels(d) ? [{ kind: 'levels', levels: d }] : d.flatMap(sources);
  const k = kindOf(d);
  if (k) return [{ ...d, kind: k }];
  if (d.below && !isMesh(d)) return [{ ...d, kind: 'mesh', mesh: 'base', fromBase: true }];
  if (isMesh(d)) return [{ kind: 'mesh', mesh: d }];
  warn('unknown dense source with keys ' + Object.keys(d).join(','));
  return [];
}
/*                                                                   */
export async function resolve(list, makeInfo, depth = 0) {
  const out = [];
  for (const s of list) {
    if (s.kind !== 'build') {
      out.push(s);
      continue;
    }
    if (depth > 3) continue;
    try {
      const info = await makeInfo(s);
      if (!info) continue;
      const r = await s.build(info.base && !info.base.v ? { ...info, base: withInterleaved(info.base) } : info);
      if (!r) continue;
      const { build, kind, ...opts } = s;
      out.push(
        ...(await resolve(
          sources(r).map((q) => ({ ...opts, ...q })),
          makeInfo,
          depth + 1,
        )),
      );
    } catch (e) {
      warn('build failed', e);
    }
  }
  return out;
}
/*                                */
export function matcher(sel) {
  if (sel == null) return () => true;
  if (typeof sel === 'function') return (p, i) => !!sel(p, i);
  if (sel instanceof RegExp)
    return (p) => {
      sel.lastIndex = 0;
      return sel.test(p.name || '');
    };
  if (Array.isArray(sel)) {
    const m = sel.map(matcher);
    return (p, i) => m.some((f) => f(p, i));
  }
  if (typeof sel === 'number') return (p, i) => i === sel;
  if (typeof sel === 'string' && sel.includes('*')) {
    const re = new RegExp(
      '^' +
        sel
          .split('*')
          .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
          .join('.*') +
        '$',
    );
    return (p) => re.test(p.name || '');
  }
  return (p) => p.name === sel || p.name === 'crew.' + sel;
}
const f32 = (a) =>
  !a
    ? null
    : a instanceof Float32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Float32Array.from(a.flat(2))
        : Float32Array.from(a);
const u32 = (a) =>
  !a
    ? null
    : a instanceof Uint32Array
      ? a
      : a.length && typeof a[0] === 'object'
        ? Uint32Array.from(a.flat(2))
        : Uint32Array.from(a);
export const ATTRS = { uvs: 2, edges: 1, ao: 1, mask: 1, partIds: 1 };
/*                                                                                                                                     */
export function toMesh(m) {
  if (!m) return null;
  if (m.v && m.i && !m.positions) {
    const n = m.n ?? Math.floor(m.v.length / 10),
      cnt = m.m ?? m.i.length,
      V = m.v;
    const P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      U = new Float32Array(n * 2),
      E = new Float32Array(n),
      A = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 10;
      P[i * 3] = V[o];
      P[i * 3 + 1] = V[o + 1];
      P[i * 3 + 2] = V[o + 2];
      N[i * 3] = V[o + 3];
      N[i * 3 + 1] = V[o + 4];
      N[i * 3 + 2] = V[o + 5];
      U[i * 2] = V[o + 6];
      U[i * 2 + 1] = V[o + 7];
      E[i] = V[o + 8];
      A[i] = V[o + 9];
    }
    return {
      positions: P,
      normals: N,
      uvs: U,
      edges: E,
      ao: A,
      mask: null,
      partIds: null,
      indices: u32(m.i).slice(0, cnt),
      n,
      error: m.error,
    };
  }
  const src = m.mesh?.positions ? { ...m, ...m.mesh, mesh: undefined } : m;
  const P = f32(src.positions);
  if (!P) return null;
  const n = Math.floor(P.length / 3),
    I = src.indices ? u32(src.indices) : Uint32Array.from({ length: n }, (_, i) => i);
  let N = f32(src.normals);
  if (!N || N.length !== n * 3) N = normalsOf(P, I, n, null, 0).per;
  const fit = (a, s) => {
    a = f32(a);
    return a && a.length === n * s ? a : null;
  };
  const pid = src.partIds ? u32(src.partIds) : null;
  return {
    ...src,
    positions: P,
    normals: N,
    indices: I,
    n,
    uvs: fit(src.uvs || src.uv, 2),
    edges: fit(src.edges || src.edge, 1),
    ao: fit(src.ao, 1),
    mask: fit(src.mask, 1),
    partIds: pid && pid.length === n ? pid : null,
  };
}

export function subset(m, idx) {
  const remap = new Int32Array(m.n).fill(-1),
    map = [],
    I = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (remap[v] < 0) {
      remap[v] = map.length;
      map.push(v);
    }
    I[i] = remap[v];
  }
  const n = map.length,
    pick = (a, s) => {
      if (!a) return null;
      const o = new a.constructor(n * s);
      for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) o[i * s + k] = a[map[i] * s + k];
      return o;
    };
  const out = {
    positions: pick(m.positions, 3),
    normals: pick(m.normals, 3),
    indices: I,
    n,
    map: Uint32Array.from(map),
  };
  for (const k in ATTRS) out[k] = pick(m[k], ATTRS[k]);
  return out;
}
export function boundsOf(P) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (lo[0] > hi[0]) return { min: [0, 0, 0], max: [0, 0, 0], sphere: [0, 0, 0, 0] };
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  return { min: lo, max: hi, sphere: [...c, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2] };
}

export function sampler(map) {
  const { width: w, height: h } = map;
  let D = map.data;
  const sc =
    D instanceof Uint8Array || D instanceof Uint8ClampedArray ? 1 / 255 : D instanceof Uint16Array ? 1 / 65535 : 1;
  const ch = Math.max(1, Math.round(D.length / (w * h))),
    scale = map.scale ?? map.depth ?? 1,
    bias = map.bias ?? 0;
  const [u0, v0, u1, v1] = map.rect || [0, 0, 1, 1],
    rep = !!(map.repeat || (map.wrap && map.wrapU == null && map.wrapV == null));
  const ru = !!(map.wrapU ?? rep),
    rv = !!(map.wrapV ?? rep);
  const at = (x, y) => {
    x = ru ? ((x % w) + w) % w : x < 0 ? 0 : x >= w ? w - 1 : x;
    y = rv ? ((y % h) + h) % h : y < 0 ? 0 : y >= h ? h - 1 : y;
    return D[(y * w + x) * ch] * sc;
  };
  return (u, v) => {
    let s = (u - u0) / (u1 - u0),
      t = (v - v0) / (v1 - v0);
    if (ru) s -= Math.floor(s);
    else if (map.rect && (s < 0 || s > 1)) return 0;
    if (rv) t -= Math.floor(t);
    else if (map.rect && (t < 0 || t > 1)) return 0;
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
}
/* 
                                                                                                                               
                                                                                                                            
                                                                                                        
 */
export function displace(m, d, o = {}) {
  const flat = new Set(o.flat || []);
  const edge = d.edge ?? o.edge ?? 0.005;
  const base = densify(
    { positions: m.positions, normals: m.normals, indices: m.indices },
    { edge, smooth: d.smooth || 0, maxTriangles: d.maxTriangles || o.maxTriangles || 4e5 },
  );
  const n = base.positions.length / 3,
    par = base.parents,
    out = {
      positions: base.positions.slice(),
      normals: base.normals.slice(),
      indices: base.indices,
      n,
      parents: par,
      sourceCount: base.sourceCount,
      rest: base.positions,
      localEdge: base.edge,
    };
  for (const k in ATTRS)
    out[k] = m[k] ? interpolate(base, m[k], ATTRS[k], ATTRS[k], 0, k === 'partIds' || flat.has(k)) : null;
  if (o.skin) Object.assign(out, interpolateSkin(base, o.skin.joints, o.skin.weights, o.skin.size || 4));
  const root = new Uint32Array(n);
  for (let i = 0; i < n; i++) root[i] = i < base.sourceCount ? i : root[par[i * 2]];
  out.root = root;
  const W = weld({ positions: base.positions, indices: base.indices }),
    id = W.id,
    nw = W.count;
  const P = base.positions,
    N = base.normals,
    I = base.indices;
  const GN = new Float32Array(nw * 3),
    first = new Int32Array(nw).fill(-1);
  for (let i = 0; i < n; i++) {
    const g = id[i];
    if (first[g] < 0) first[g] = i;
    for (let k = 0; k < 3; k++) GN[g * 3 + k] += N[i * 3 + k];
  }
  for (let g = 0; g < nw; g++) {
    const l = Math.hypot(GN[g * 3], GN[g * 3 + 1], GN[g * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) GN[g * 3 + k] /= l;
  }
  const used = new Uint8Array(nw);
  for (const v of I) used[id[v]] = 1;
  const pin = new Uint8Array(nw);
  if (d.pinBorder !== false) {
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
  const at = { u: 0, v: 0, vertex: 0, edge: 0 };
  const hold = X.pinOf(d.pin ?? o.pin);
  let HW = null;
  if (hold) {
    HW = new Float32Array(nw);
    out.pinned = new Float32Array(n);
    for (let g = 0; g < nw; g++) {
      if (!used[g]) continue;
      const i = first[g];
      at.u = out.uvs ? out.uvs[i * 2] : 0;
      at.v = out.uvs ? out.uvs[i * 2 + 1] : 0;
      at.vertex = root[i];
      at.edge = base.edge[i];
      HW[g] = hold(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], at);
    }
    for (let i = 0; i < n; i++) out.pinned[i] = HW[id[i]];
  }
  const field = (L) => {
    const S = L.map ? sampler(L.map) : null,
      fn = L.fn,
      D = new Float32Array(nw * 3),
      O = new Float32Array(n * 3);
    if (!S && !fn) return O;
    for (let g = 0; g < nw; g++) {
      if (!used[g] || pin[g]) continue;
      const i = first[g];
      at.u = out.uvs ? out.uvs[i * 2] : 0;
      at.v = out.uvs ? out.uvs[i * 2 + 1] : 0;
      at.vertex = root[i];
      at.edge = base.edge[i];
      let h = S ? S(at.u, at.v) : 0,
        r = fn ? fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], GN[g * 3], GN[g * 3 + 1], GN[g * 3 + 2], at) : 0;
      if (typeof r === 'number') h += r;
      for (let k = 0; k < 3; k++)
        D[g * 3 + k] = GN[g * 3 + k] * (h || 0) + (r && typeof r === 'object' ? r[k] || 0 : 0);
      if (HW && HW[g] > 0) for (let k = 0; k < 3; k++) D[g * 3 + k] *= 1 - HW[g];
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) O[i * 3 + k] = D[id[i] * 3 + k];
    return O;
  };
  const O = field(d);
  if (d.layers) {
    out.layerOffsets = d.layers.map(field);
    for (const L of out.layerOffsets) for (let i = 0; i < O.length; i++) O[i] += L[i];
  }
  out.offset = O;
  let mx = 0;
  for (let i = 0; i < O.length; i += 3) {
    out.positions[i] += O[i];
    out.positions[i + 1] += O[i + 1];
    out.positions[i + 2] += O[i + 2];
    const l = Math.hypot(O[i], O[i + 1], O[i + 2]);
    if (l > mx) mx = l;
  }
  out.depth = mx;
  out.normals = bentNormals(P, out.positions, N, I);
  const sh = d.ao ?? o.ao,
    cv = sh == null ? d.cavity : null,
    q = sh ?? cv;
  if (q) {
    const A = out.ao ? Float32Array.from(out.ao) : new Float32Array(n).fill(1),
      S = q.data ? sampler(q) : null,
      fn = typeof q === 'function' ? q : null,
      kk = S || fn ? 0 : q === true ? 0.5 : +q || 0;
    for (let i = 0; i < n; i++) {
      const g = id[i] * 3;
      let v;
      if (S) v = S(out.uvs ? out.uvs[i * 2] : 0, out.uvs ? out.uvs[i * 2 + 1] : 0);
      else if (fn) {
        at.u = out.uvs ? out.uvs[i * 2] : 0;
        at.v = out.uvs ? out.uvs[i * 2 + 1] : 0;
        at.vertex = root[i];
        at.edge = base.edge[i];
        v = +fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], GN[g], GN[g + 1], GN[g + 2], at);
      } else {
        const h = O[i * 3] * GN[g] + O[i * 3 + 1] * GN[g + 1] + O[i * 3 + 2] * GN[g + 2];
        if (h < 0 && mx > 0) A[i] *= 1 - kk * Math.min(1, -h / mx);
        continue;
      }
      if (isFinite(v)) A[i] *= Math.min(1, Math.max(0, cv != null ? 1 - v : v));
    }
    out.ao = A;
  }
  return out;
}
/*                                                                                            */
export function bentNormals(rest, moved, N, I) {
  const n = rest.length / 3,
    a = normalsOf(rest, I, n, null, 0).per,
    b = normalsOf(moved, I, n, null, 0).per,
    out = new Float32Array(n * 3);
  let agree = 0;
  for (let i = 0; i < n * 3; i++) agree += a[i] * N[i];
  const s = agree < 0 ? -1 : 1;
  for (let i = 0; i < n * 3; i += 3) {
    const x = N[i] + s * (b[i] - a[i]),
      y = N[i + 1] + s * (b[i + 1] - a[i + 1]),
      z = N[i + 2] + s * (b[i + 2] - a[i + 2]),
      l = Math.hypot(x, y, z) || 1;
    out[i] = x / l;
    out[i + 1] = y / l;
    out[i + 2] = z / l;
  }
  return out;
}

function closest(px, py, pz, P, a, b, c, o) {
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
/*                                                                                                         */
export function locator(P, I) {
  const T = I.length / 3,
    B = boundsOf(P),
    ext = Math.max(B.max[0] - B.min[0], B.max[1] - B.min[1], B.max[2] - B.min[2], 1e-6);
  let area = 0;
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  const cell = Math.max(ext / 96, Math.sqrt(area / Math.max(T, 1)) * 2, 1e-5);
  const dim = [0, 1, 2].map((k) => Math.max(1, Math.min(127, Math.ceil((B.max[k] - B.min[k]) / cell))));
  const cs = [0, 1, 2].map((k) => Math.max((B.max[k] - B.min[k]) / dim[k], 1e-6));
  const ci = (v, k) => {
    const q = Math.floor((v - B.min[k]) / cs[k]);
    return q < 0 ? 0 : q >= dim[k] ? dim[k] - 1 : q;
  };
  const key = (x, y, z) => (z * dim[1] + y) * dim[0] + x,
    nc = dim[0] * dim[1] * dim[2];
  const cnt = new Uint32Array(nc + 1),
    span = new Int32Array(T * 6);
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) {
      span[t * 6 + k] = ci(Math.min(P[a + k], P[b + k], P[c + k]), k);
      span[t * 6 + 3 + k] = ci(Math.max(P[a + k], P[b + k], P[c + k]), k);
    }
    for (let z = span[t * 6 + 2]; z <= span[t * 6 + 5]; z++)
      for (let y = span[t * 6 + 1]; y <= span[t * 6 + 4]; y++)
        for (let x = span[t * 6]; x <= span[t * 6 + 3]; x++) cnt[key(x, y, z) + 1]++;
  }
  for (let i = 0; i < nc; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, nc),
    list = new Uint32Array(cnt[nc]);
  for (let t = 0; t < T; t++)
    for (let z = span[t * 6 + 2]; z <= span[t * 6 + 5]; z++)
      for (let y = span[t * 6 + 1]; y <= span[t * 6 + 4]; y++)
        for (let x = span[t * 6]; x <= span[t * 6 + 3]; x++) list[fill[key(x, y, z)]++] = t;
  const seen = new Uint32Array(T),
    bb = [0, 0, 0],
    cmin = Math.min(...cs.filter((c, k) => dim[k] > 1), Math.max(...cs));
  let stamp = 0;
  return (x, y, z, out = { tri: -1, b: [1, 0, 0], d: Infinity }) => {
    stamp++;
    let best = Infinity;
    out.tri = -1;
    const cx = ci(x, 0),
      cy = ci(y, 1),
      cz = ci(z, 2),
      lim = Math.max(...dim);
    const outside = Math.hypot(
      Math.max(B.min[0] - x, 0, x - B.max[0]),
      Math.max(B.min[1] - y, 0, y - B.max[1]),
      Math.max(B.min[2] - z, 0, z - B.max[2]),
    );
    for (let r = 0; r <= lim; r++) {
      for (let k = Math.max(0, cz - r); k <= Math.min(dim[2] - 1, cz + r); k++)
        for (let j = Math.max(0, cy - r); j <= Math.min(dim[1] - 1, cy + r); j++) {
          const edgeRow = Math.abs(k - cz) === r || Math.abs(j - cy) === r;
          for (let i = Math.max(0, cx - r); i <= Math.min(dim[0] - 1, cx + r); i++) {
            if (!edgeRow && Math.abs(i - cx) !== r) {
              i = cx + r - 1;
              continue;
            }
            const q = key(i, j, k);
            for (let e = cnt[q]; e < cnt[q + 1]; e++) {
              const t = list[e];
              if (seen[t] === stamp) continue;
              seen[t] = stamp;
              const d = closest(x, y, z, P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3, bb);
              if (d < best) {
                best = d;
                out.tri = t;
                out.b[0] = bb[0];
                out.b[1] = bb[1];
                out.b[2] = bb[2];
              }
            }
          }
        }
      if (out.tri >= 0 && Math.sqrt(best) <= r * cmin + outside * 0) break;
    }
    out.d = Math.sqrt(best);
    return out;
  };
}
/*                                                                                                                                               */
var bindTo__w;
export function bindTo(...a) {
  return (bindTo__w ||= __L1.cached('bindTo', bindTo__0, (a, b) => __L1.sig([a.positions, b.positions, b.indices])))(
    ...a,
  );
}
function bindTo__0(fine, cage) {
  const find = locator(cage.positions, cage.indices),
    n = fine.positions.length / 3,
    tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3),
    dist = new Float32Array(n),
    o = { tri: -1, b: [1, 0, 0], d: 0 };
  for (let i = 0; i < n; i++) {
    find(fine.positions[i * 3], fine.positions[i * 3 + 1], fine.positions[i * 3 + 2], o);
    const t = Math.max(o.tri, 0) * 3;
    for (let k = 0; k < 3; k++) {
      tri[i * 3 + k] = cage.indices[t + k];
      bary[i * 3 + k] = o.b[k];
    }
    dist[i] = o.d;
  }
  return { tri, bary, dist };
}
/*                                                                 */
export function bindParents(d) {
  const n = d.n,
    tri = new Uint32Array(n * 3),
    bary = new Float32Array(n * 3),
    par = d.parents;
  for (let i = 0; i < n; i++) {
    if (i < d.sourceCount) {
      tri[i * 3] = tri[i * 3 + 1] = tri[i * 3 + 2] = i;
      bary[i * 3] = 1;
      continue;
    }
    const acc = new Map();
    for (const p of [par[i * 2], par[i * 2 + 1]])
      for (let k = 0; k < 3; k++) {
        const w = bary[p * 3 + k] * 0.5;
        if (w > 0) acc.set(tri[p * 3 + k], (acc.get(tri[p * 3 + k]) || 0) + w);
      }
    const L = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 3),
      s = L.reduce((q, e) => q + e[1], 0);
    for (let k = 0; k < 3; k++) {
      tri[i * 3 + k] = (L[k] || L[0])[0];
      bary[i * 3 + k] = L[k] ? L[k][1] / s : 0;
    }
  }
  return { tri, bary };
}
/*                                                              */
export function carry(B, A, s = 1, nearest = false) {
  if (!A) return null;
  const n = B.tri.length / 3,
    o = new Float32Array(n * s);
  for (let i = 0; i < n; i++) {
    if (nearest) {
      let m = 0;
      for (let k = 1; k < 3; k++) if (B.bary[i * 3 + k] > B.bary[i * 3 + m]) m = k;
      for (let c = 0; c < s; c++) o[i * s + c] = A[B.tri[i * 3 + m] * s + c];
      continue;
    }
    for (let c = 0; c < s; c++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += A[B.tri[i * 3 + k] * s + c] * B.bary[i * 3 + k];
      o[i * s + c] = v;
    }
  }
  return o;
}

/*                                                                                                     */
var measureError__w;
export function measureError(...a) {
  return (measureError__w ||= __L1.cached('measureError', measureError__0, (a, b, n) =>
    __L1.sig([a.positions, a.indices, b.positions, b.indices, n]),
  ))(...a);
}
function measureError__0(fine, coarse, samples = 1500) {
  if (!coarse.indices.length || !fine.indices.length) return Infinity;
  const one = (A, B) => {
    const find = locator(B.positions, B.indices),
      T = A.indices.length / 3,
      step = Math.max(1, Math.floor(T / samples)),
      ds = [],
      o = { tri: -1, b: [0, 0, 0], d: 0 },
      P = A.positions;
    for (let t = 0; t < T; t += step) {
      const a = A.indices[t * 3] * 3,
        b = A.indices[t * 3 + 1] * 3,
        c = A.indices[t * 3 + 2] * 3;
      ds.push(
        find((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, o).d,
      );
      ds.push(find(P[a], P[a + 1], P[a + 2], o).d);
    }
    ds.sort((x, y) => x - y);
    return ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.95))];
  };
  return Math.max(one(fine, coarse), one(coarse, fine));
}
/*                                                                                  */
export function separateIds(m, flat = []) {
  const F = [].concat(flat || []).filter((k) => m[k]);
  if (!m.partIds && !F.length) return undefined;
  const ids = new Uint32Array(m.n),
    seen = new Map();
  for (let i = 0; i < m.n; i++) {
    let key = m.partIds ? String(m.partIds[i]) : '';
    for (const k of F) {
      const s = ATTRS[k] || 1;
      for (let c = 0; c < s; c++) key += '|' + m[k][i * s + c];
    }
    let v = seen.get(key);
    if (v === undefined) seen.set(key, (v = seen.size));
    ids[i] = v;
  }
  return ids;
}
export const reduceOpts = (m, src = {}, more = {}) => ({
  lockBorder: true,
  dropSmall: src.keepSmall ? 0 : 0.5,
  separate: separateIds(m, src.flat),
  ...(src.team || src.preserve != null || src.pin || src.bake || src.displace?.pin ? X.keepOpts(m, src) : {}),
  ...more,
});
/* 
                                                                                                 
                                                                                               
 */
export function levelsOf(src, dense, o = {}) {
  if (src.kind === 'levels' || (!dense && src.levels)) {
    const L = src.levels.map(toMesh).filter((l) => l && l.indices.length);
    let prev = 0;
    L.forEach((l, i) => {
      let e = i === 0 ? 0 : (l.error ?? measureError(L[0], l));
      if (i) e = Math.max(e, prev * 1.0001 + 1e-7);
      l.error = prev = e;
    });
    return L;
  }
  const m = dense || toMesh(src.mesh);
  if (!m || !m.indices.length) return [];
  const ch = buildChain(
    { positions: m.positions, indices: m.indices },
    reduceOpts(m, src, {
      ratios:
        o.ratios ||
        (X.belowOf(src)
          ? X.ratiosTo(m.indices.length / 3, (o.base || m.indices.length / 3) * X.belowOf(src))
          : [0.5, 0.25, 0.12, 0.06]),
      ...(o.poses ? { poses: o.poses } : {}),
      ...(o.lockBorder === false ? { lockBorder: false } : {}),
    }),
  );
  return ch.levels.map((l) => ({ ...m, indices: l.indices, error: l.error }));
}
/*                                             */
export function farOf(src, levels, base) {
  const far = src.far || (src.add ? 'none' : 'base'),
    last = levels.length ? levels[levels.length - 1].error : 0;
  if (far === 'last') return { far, farError: Infinity };
  let e = src.farError;
  if (e == null) {
    if (far === 'none') {
      const b = levels.length ? boundsOf(levels[0].positions) : null;
      e = Math.max(
        last * 2,
        src.reach || (b ? Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 0),
        0.001,
      );
    } else if (base && base.indices.length && levels.length)
      e = levels[0].depth != null ? Math.max(levels[0].depth * 0.7, 1e-5) : measureError(levels[0], base);
    else return { far: 'last', farError: Infinity };
    e = Math.max(e, last);
  }
  return { far, farError: e };
}

export function filmViews(ctx = R.ctx, per = 8) {
  const out = [],
    { film, camAt } = ctx;
  film.shots.forEach((s, si) => {
    for (let k = 0; k < per; k++) {
      const t = (s.duration * (k + 0.5)) / per,
        c = (camAt || film.cameraAt)(s.start + t),
        f = norm(sub(c.target, c.position)),
        r = norm(cross(f, c.up || [0, 1, 0])),
        u = cross(r, f);
      out.push({
        pos: [...c.position],
        fwd: f,
        right: r,
        up: u,
        fov: c.fovY,
        tanY: Math.tan((c.fovY * Math.PI) / 360),
        shot: s.id,
        shotIndex: si,
        t,
        time: s.start + t,
        sun: sunOf(ctx, s, t),
      });
    }
  });
  for (const c of [].concat(R.cfg.views || [], G.__lod?.views || [])) {
    if (c && !c.position && (c.zoom || c.at || c.shot != null)) {
      closeViews(ctx, c, out);
      continue;
    }
    if (!c?.position || !c.target) continue;
    film.shots.forEach((s, si) => {
      if (c.shot != null ? c.shot !== s.id : si !== 0) return;
      const t = Math.min(s.duration, Math.max(0, c.t ?? s.duration / 2)),
        fov = c.fov ?? c.fovY ?? 45,
        f = norm(sub(c.target, c.position)),
        r = norm(cross(f, c.up || [0, 1, 0])),
        u = cross(r, f);
      out.push({
        pos: [...c.position],
        fwd: f,
        right: r,
        up: u,
        fov,
        tanY: Math.tan((fov * Math.PI) / 360),
        shot: s.id,
        shotIndex: si,
        t,
        time: s.start + t,
        extra: true,
        sun: sunOf(ctx, s, t),
      });
    });
  }
  return out;
}
function sunOf(ctx, s, t) {
  try {
    const C = R.ctx || ctx,
      f = C.film,
      q = f.shots.find((x) => x.id === s.id) || s,
      d = f.sunAt?.(q.start + (q === s ? t : q.duration / 2))?.dir;
    return d ? norm(d) : null;
  } catch {
    return null;
  }
}
/*                                                                                                             */
function closeViews(ctx, c, out) {
  const { film, camAt } = ctx,
    z = c.zoom > 0 ? +c.zoom : X.CLOSE,
    at = c.at || [0.5, 0.5];
  film.shots.forEach((s, si) => {
    if (c.shot != null ? c.shot !== s.id : si !== 0) return;
    const span = Array.isArray(c.t) ? c.t : c.from != null ? [c.from, c.to ?? c.from] : null;
    const ts = span
      ? Array.from({ length: span[1] > span[0] ? 5 : 1 }, (_, i) => span[0] + ((span[1] - span[0]) * i) / 4)
      : c.t != null
        ? [c.t]
        : [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => u * s.duration);
    for (const t0 of ts) {
      const t = Math.min(s.duration, Math.max(0, t0)),
        k = (camAt || film.cameraAt)(s.start + t),
        f0 = norm(sub(k.target, k.position)),
        r0 = norm(cross(f0, k.up || [0, 1, 0])),
        u0 = cross(r0, f0);
      const ty = Math.tan((k.fovY * Math.PI) / 360),
        ax = ((at[0] * 2 - 1) * ty * 16) / 9,
        ay = (1 - at[1] * 2) * ty;
      const f = norm([0, 1, 2].map((i) => f0[i] + r0[i] * ax + u0[i] * ay)),
        r = norm(cross(f, u0)),
        u = cross(r, f),
        tanY = ty / z;
      out.push({
        pos: [...k.position],
        fwd: f,
        right: r,
        up: u,
        fov: (Math.atan(tanY) * 360) / Math.PI,
        tanY,
        shot: s.id,
        shotIndex: si,
        t,
        time: s.start + t,
        extra: true,
        close: z,
        sun: sunOf(ctx, s, t),
      });
    }
  });
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/*                                                                                  */
export function localView(v, m) {
  const s2 = m[0] ** 2 + m[1] ** 2 + m[2] ** 2 || 1,
    s = Math.sqrt(s2);
  const dir = (d) => [
    (m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) / s2,
    (m[4] * d[0] + m[5] * d[1] + m[6] * d[2]) / s2,
    (m[8] * d[0] + m[9] * d[1] + m[10] * d[2]) / s2,
  ];
  return {
    ...v,
    pos: dir(sub(v.pos, [m[12], m[13], m[14]])),
    fwd: norm(dir(v.fwd)),
    right: norm(dir(v.right)),
    up: norm(dir(v.up)),
    scale: s,
    ...(v.sun ? { sun: norm(dir(v.sun)) } : {}),
  };
}
/*                                                                          */
export function pixelAt(views, x, y, z, r = 0) {
  let best = Infinity;
  for (const v of views) {
    const dx = x - v.pos[0],
      dy = y - v.pos[1],
      dz = z - v.pos[2],
      fz = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2];
    if (fz < -r) continue;
    const lim = Math.max(fz, 0) * v.tanY * 1.15,
      pad = r * 1.5;
    if (
      Math.abs(dx * v.right[0] + dy * v.right[1] + dz * v.right[2]) > (lim * 16) / 9 + pad ||
      Math.abs(dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) > lim + pad
    )
      continue;
    const p = (Math.max(Math.hypot(dx, dy, dz) - r, 0.05) * v.tanY) / 540;
    if (p < best) best = p;
  }
  return best;
}
/*                                                                                      */
export function withInterleaved(m) {
  if (!m?.positions || !m.indices || m.v) return m;
  const o = { ...m },
    n = m.positions.length / 3;
  let V = null;
  Object.defineProperties(o, {
    v: {
      configurable: true,
      get() {
        if (V) return V;
        V = new Float32Array(n * 10);
        for (let i = 0; i < n; i++) {
          const q = i * 10;
          for (let k = 0; k < 3; k++) {
            V[q + k] = m.positions[i * 3 + k];
            V[q + 3 + k] = m.normals ? m.normals[i * 3 + k] : 0;
          }
          if (m.uvs) {
            V[q + 6] = m.uvs[i * 2];
            V[q + 7] = m.uvs[i * 2 + 1];
          }
          V[q + 8] = m.edges ? m.edges[i] : 100;
          V[q + 9] = m.ao ? m.ao[i] : 1;
        }
        return V;
      },
    },
    i: { configurable: true, value: m.indices },
    m: { configurable: true, value: m.indices.length },
  });
  if (o.n == null) o.n = n;
  return o;
}
/*                                                                                                 */
export function buildInfo(src, base, views, { bounds, budget = 2e5 } = {}) {
  const b = bounds || (base?.positions?.length ? boundsOf(base.positions) : null);
  const sph = !b
    ? null
    : b.sphere ||
      (b.length >= 4
        ? b
        : [
            (b.min[0] + b.max[0]) / 2,
            (b.min[1] + b.max[1]) / 2,
            (b.min[2] + b.max[2]) / 2,
            Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2,
          ]);
  let pixel = Infinity,
    near = Infinity;
  if (base?.positions?.length && !bounds) {
    const P = base.positions,
      step = Math.max(1, Math.floor(P.length / 3 / 400));
    for (let i = 0; i < P.length; i += step * 3) {
      const p = pixelAt(views, P[i], P[i + 1], P[i + 2], 0.05);
      if (p < pixel) pixel = p;
    }
  }
  if (sph) {
    if (!isFinite(pixel)) pixel = pixelAt(views, sph[0], sph[1], sph[2], sph[3]);
    for (const v of views)
      near = Math.min(
        near,
        Math.max(0.05, Math.hypot(v.pos[0] - sph[0], v.pos[1] - sph[1], v.pos[2] - sph[2]) - sph[3]),
      );
  } else {
    pixel = 0.0015;
    near = 1.5;
  }
  const all = R.cfg.cover === 'all' || (R.cfg.force != null && R.cfg.force !== 'base');
  const reach = src.reach ?? src.farError ?? 0.02,
    Z = X.zoomOver(src, src.team, views);
  if (!all && (!isFinite(pixel) || (reach * Z.gen) / pixel < R.cfg.error * (src.bias || 1))) return null;
  if (!isFinite(pixel) || (all && pixel > 0.0015)) {
    pixel = 0.0015;
    near = Math.min(near, 1.5);
  } else if (sph && base?.positions?.length && !bounds) near = (pixel * 540) / (views[0]?.tanY || 0.45);
  const floor = all ? pixel : Infinity,
    g = Z.gen,
    mid = views[views.length >> 1];
  return {
    base,
    near,
    pixel: pixel / g,
    edge: (pixel / g) * 4,
    budget: src.maxTriangles || budget,
    views: views.map((v) => ({ pos: v.pos, fwd: v.fwd, fov: v.fov, shot: v.shot, t: v.t, sun: v.sun })),
    pixelAt: (x, y, z) => Math.min(floor, pixelAt(views, x, y, z, 0.1)) / g,
    zoom: Z.keep,
    closePixel: pixel / Z.keep,
    closePixelAt: (x, y, z) => Math.min(floor, pixelAt(views, x, y, z, 0.1)) / Z.keep,
    sun: mid?.sun || null,
  };
}

/*                                                 */
export function seen(m, it) {
  if (!m || typeof m !== 'object' || !(m.dense || m.parts?.some((p) => p.dense))) return;
  const slot = String(it.slot || ''),
    id = String(it.id || '');
  const team =
    slot === 'skin' ||
    slot === 'steel' ||
    /skin/.test(id) ||
    m.parts?.some((p) => p.skin === 'steel' || p.skin === 'tiles')
      ? 'surface'
      : /^crew/.test(m.name || '') || m.parts?.some((p) => /^crew\./.test(p.name || ''))
        ? 'crew'
        : 'owner';
  (R.owners ||= new WeakMap()).set(m, { team, slot, id });
  (R.models ||= new Set()).add(m);
}
export const teamOf = (src, m, dflt) => src?.team || R.owners?.get(m)?.team || dflt || 'owner';
export const hasDense = (m) => !!(m && (m.dense || m.parts?.some?.((p) => p && p.dense)));
