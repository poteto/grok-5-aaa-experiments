import * as __L1 from './l1snap.js';

import * as SHARED from './lod_shared.js';
import {
  LOD,
  cfg,
  isOn,
  warn,
  pxPerM,
  choose,
  blendOf,
  shadowLevel,
  report,
  tag,
  sources,
  matcher,
  toMesh,
  subset,
  boundsOf,
  filmViews,
  localView,
  pixelAt,
  buildInfo,
  teamOf,
  hasDense,
  locator,
} from './lod_shared.js';
import { ATTR, oct, half2, aoq } from './mesh_geom.js';
import {
  buildUnit,
  packUnit,
  touching,
  estimate,
  edgesOf,
  mapped,
  inside,
  geomBounds,
  unitKey,
  readMesh,
  cut,
  driveIn,
  hasher,
  idOf,
  list,
  mergeInstances,
} from './lod_soft_build.js';
import { CODE } from './lod_soft_wgsl.js';
import { weld } from './lod_cluster.js';
const REG = (globalThis[Symbol.for('of.chars')] ||= { pending: [], shading: '', config: {} });
const S = (LOD.halves.soft = {
  version: 3,
  dress: [],
  recs: [],
  ms: 0,
  hooks: {},
  extra: new Map(),
  blocks: [],
  count: {},
});
const now = () => performance.now();

const opt = (k) => cfg()[k] ?? globalThis.__dense?.cfg?.[k];
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const MARGIN = 0.9;
const PIXELS = 3;
const V3 = typeof SHARED.zoomOf === 'function';
/*                                                                                     */
const isGlove = (src, id) => src?.group === 'glove' || (src?.group == null && /\.glove[LR]?\b/.test(String(id || '')));
const ONE = { keep: 1, gen: 1 };
function zoomFor(src, team, shot, id) {
  if (!V3 || (isGlove(src, id) && src.zoom == null)) return ONE;
  const z = SHARED.zoomOf(src, team, shot);
  return src?.dq && globalThis.__dq?.lod ? { ...z, keep: globalThis.__dq?.lod.keep(src, shot, z.keep, 0, 'soft') } : z;
}
const optKey = (s) => (V3 ? SHARED.optKey(s) : '');
const belowOf = (s) => (V3 && !s.add ? SHARED.belowOf(s) : 0);
const fromBase = (s) => s.kind === 'mesh' && (s.fromBase || s.mesh === 'base');
/*                                                             */
const grown = (team) => Math.max(1, (cfg().budget?.[team]?.stored || 1e6) / 1e6);
LOD.hooks.prepare.push(async function soft(ctx) {
  await prepare(ctx);
  const H = LOD.hooks.prepare,
    i = H.indexOf(late);
  if (i < 0) {
    if (H[H.length - 1] !== soft) H.push(late);
  } else if (i < H.length - 1) {
    H.splice(i, 1);
    H.push(late);
  }
});
LOD.hooks.frame.push(frame);
/*                                                                                                       */
S.give = (T, parts, whole) => {
  S.extra.set(T.G, { parts: parts || {}, whole });
};

function hostItem(X) {
  const O = globalThis.__outside;
  if (!O) return null;
  for (const sid of X.on) {
    const C = O[sid];
    if (!C?.items) continue;
    const it = C.items.find((i) => i.eid === X.host);
    if (it) return { it, C, sid };
  }
  return null;
}
const whoOf = (id) => /(?:^|\/)astro\.([A-Za-z0-9]+)/.exec(String(id))?.[1] || null;
const bodyOf = (h) => {
  if (!h) return null;
  const who = whoOf(h.it.id),
    crew = h.C.crew?.raw?.crew || h.C.built?.astro?.crew;
  return who && crew ? crew[who] || null : null;
};
const isModel = (m) => !!m && typeof m === 'object' && !!m.mesh?.positions && Array.isArray(m.parts);
function sameShape(a, b) {
  if (a === b) return true;
  if (!isModel(a) || !isModel(b)) return false;
  const P = a.mesh.positions,
    Q = b.mesh.positions;
  if (P === Q) return true;
  if (P.length !== Q.length) return false;
  const st = Math.max(1, Math.floor(P.length / 61));
  for (let i = 0; i < P.length; i += st) if (Math.abs(P[i] - Q[i]) > 1e-5) return false;
  return true;
}
/*                                                                                    */
function copiesOf(model, X, h) {
  const out = [];
  const add = (m) => {
    for (const q of list(m)) if (isModel(q) && !out.includes(q) && (q === model || sameShape(q, model))) out.push(q);
  };
  if (h) {
    add(h.it.model);
    add(h.it.o?.model);
  }
  add(model);
  if (h) {
    const b = bodyOf(h),
      id = h.it.id;
    const mover = (L) => {
      for (const mv of list(L)) if (mv && mv.id === id) add(mv.model);
    };
    if (b) {
      mover(b.movers);
      mover(b.gear?.movers);
      mover(b.gloves?.movers);
      if (!/\.glove/.test(id)) {
        add(b.model);
        add(b.suit?.model);
        add(b.gear?.model);
      } else for (const g of Object.values(b.gloves?.gloves || {})) add(g?.model);
    }
    for (const k in h.C.built || {}) if (k !== 'ship' && k !== 'skin') mover(h.C.built[k]?.movers);
    if (h.C.crew?.raw !== h.C.built?.astro) mover(h.C.crew?.raw?.movers);
  }
  return out;
}
/*                                                                                                */
function findSources(model, G, X, h) {
  const ex = S.extra.get(G),
    per = new Map();
  let whole = null,
    from = null;
  if (ex) {
    for (const k in ex.parts) per.set(+k, { d: ex.parts[k], from: model });
    if (ex.whole) {
      whole = ex.whole;
      from = model;
    }
  }
  let copies = null;
  try {
    copies = copiesOf(model, X, h);
  } catch {
    copies = [model];
  }
  let byName = null;
  for (const c of copies) {
    if (!hasDense(c)) continue;
    const aligned =
      c === model ||
      (c.parts.length === model.parts.length && c.parts.every((p, i) => p?.name === model.parts[i].name));
    if (!aligned) byName ||= new Map(model.parts.map((p, i) => [p.name, i]));
    c.parts.forEach((p, i) => {
      if (!p?.dense) return;
      const k = aligned ? i : byName.get(p.name);
      if (k !== undefined && !per.has(k)) per.set(k, { d: p.dense, from: c });
    });
    if (!whole && c.dense) {
      whole = c.dense;
      from = c;
    }
  }
  const ds = list(h?.it.o?.deform),
    di = +(/:d(\d+)$/.exec(String(X.d.id))?.[1] || 0),
    d0 = ds[di] || ds[0];
  let loose = X.d.dense || h?.it.o?.dense || h?.it.dense || d0?.dense || d0?.fn?.dense;
  if (!whole && !loose) {
    const ok = (v) =>
      v &&
      (typeof v === 'function' ||
        (typeof v === 'object' &&
          (Array.isArray(v)
            ? v.length > 0
            : ['mesh', 'levels', 'displace', 'build', 'chunks', 'instances', 'positions', 'below'].some(
                (k) => v[k] != null,
              ))))
        ? v
        : null;
    loose =
      ok(d0?.apply?.dense) ||
      ok(X.d.fn?.dense) ||
      ok(X.d.apply?.dense) ||
      ok(X.dense) ||
      ok(X.d.meta?.dense) ||
      ok(h?.it.o?.meta?.dense) ||
      ok(d0?.meta?.dense);
    if (!loose) for (const c of copies) if ((loose = ok(c.meta?.dense) || ok(c.mesh.dense))) break;
    if (!loose && h)
      for (const mv of list(h.C.built?.[h.it.slot]?.movers))
        if (mv && (mv.id === h.it.id || h.it.id === (h.it.prefix || '') + mv.id)) {
          loose = ok(mv.dense) || ok(mv.deform?.dense) || ok(mv.deform?.fn?.dense);
          break;
        }
    if (!loose) loose = registered(X, h);
  }
  if (!whole && loose) {
    whole = loose;
    from = model;
  }
  return per.size || whole
    ? { per, whole, from: from && from !== model && from.parts.length !== model.parts.length ? from : null }
    : null;
}
/*                                                                                                                                      */
function registered(X, h) {
  const G = globalThis;
  for (const A of [G.__lod?.attach, G.__lodAttach, G.__dense?.attach, h?.C.dense?.attach]) {
    if (!A || typeof A !== 'object') continue;
    const get = (k) =>
      k == null ? null : A instanceof Map ? A.get(k) : Object.prototype.hasOwnProperty.call(A, k) ? A[k] : null;
    const v = get(X.host) || get(h?.it.id) || get(String(X.host).split('/').pop()) || get(X.d.id);
    if (v) return v;
  }
  return null;
}
/*                                                                                                                          */
const DENSE_NAME = /(^|[-_])(lod|dense)|(lod|dense)([-_]|$)/i,
  CTX_NAME = /^(ctx|context|C|S|stage|scene|shot|host|content|world|W|X|env|cx|st)$/;
const NOT_CTX =
  /^(model|m|mdl|mesh|part|p|body|b|name|n|id|item|it|suit|geo|g|geom|unit|u|buf|data|d|o|opt|opts|options|cfg|src|base|cage|info|t|tool|prop|bag|glove|G|K|M|P|B|T|R|\{)$/;
const KNOWN_SLOTS = ['gear', 'hands', 'ship', 'skin', 'steel', 'astro', 'soft', 'look'];
async function lateHooks(film) {
  const O = globalThis.__outside;
  if (!O || opt('lateHooks') === false) return;
  for (const s of film.shots) {
    const C = O[s.id];
    if (!C?.items || C.dense?.on === false) continue;
    const hooks = [];
    for (const k in C.kit?.kits || {}) hooks.push([k, C.kit.kits[k], true]);
    for (const k in C.mods || {}) if (!KNOWN_SLOTS.includes(k) && C.live?.(k)) hooks.push([k, C.mods[k], false]);
    for (const [k, m0, kit] of hooks) {
      const m = isObj(m0?.default) ? { ...m0, ...m0.default } : m0;
      if (!m || m.hostHook === false) continue;
      if (O.shots?.[s.id]?.ms?.['dense:' + k] !== undefined) continue;
      if (kit && (DENSE_NAME.test(k) || DENSE_NAME.test(String(C.cfg?.from?.['kit:' + k] || '')))) continue;
      const name = ['attachDense', 'afterBuild', 'densify'].find((q) => typeof m[q] === 'function');
      if (!name) continue;
      const f = m[name],
        a = /^[^(=]*\(\s*([A-Za-z_$][\w$]*|\{)?|^([A-Za-z_$][\w$]*)\s*=>/.exec(String(f).replace(/^async\s+/, '')),
        arg = a && (a[1] || a[2]);
      if (!arg || NOT_CTX.test(arg) || f.length > 2 || (name === 'densify' && !CTX_NAME.test(arg))) continue;
      if ((C._softHooks ||= new Set()).has(k)) continue;
      C._softHooks.add(k);
      const was = C.cfg,
        lb = C.loadBin,
        b0 = C._base;
      try {
        if (isObj(was?.[k])) C.cfg = { ...was, ...was[k] };
        if (C.api?.loadBin) {
          const url = new URL(`../outside/${kit ? 'kits/' : ''}${k}/index.js`, import.meta.url);
          C._base = url;
          C.loadBin = (q) => C.api.loadBin(new URL(q, url));
        }
        await f.call(m, C, C.dense || globalThis.__dense);
      } catch (e) {
        warn(`${s.id}/${k}: ${name} failed`, e);
      } finally {
        C.cfg = was;
        C.loadBin = lb;
        C._base = b0;
      }
    }
  }
}
const printOf = (F) => {
  if (!F) return '';
  let s = F.whole ? 'w' + (typeof F.whole === 'object' || typeof F.whole === 'function' ? idOf(F.whole) : '') : '';
  for (const [k, v] of F.per)
    s += ',' + k + ':' + (v.d && (typeof v.d === 'object' || typeof v.d === 'function') ? idOf(v.d) : 0);
  return s;
};
/*                                                                                          */
function modelCage(model, G) {
  const M = model.mesh,
    parts = model.parts,
    byId = new Map(parts.map((p, i) => [p.id ?? i, i])),
    sel = new Set(G.partIds.map((id) => byId.get(id)));
  const nT = M.indices.length / 3,
    tp = new Int32Array(nT).fill(-1);
  parts.forEach((p, i) => {
    if (p.count > 0 && p.start != null)
      tp.fill(i, Math.floor(p.start / 3), Math.min(nT, Math.floor((p.start + p.count) / 3)));
  });
  const per = new Map();
  for (let t = 0; t < nT; t++) {
    let p = tp[t];
    if (p < 0) p = byId.get(M.partIds ? M.partIds[M.indices[t * 3]] : 0) ?? 0;
    if (!sel.has(p)) continue;
    let L = per.get(p);
    if (!L) per.set(p, (L = []));
    L.push(M.indices[t * 3], M.indices[t * 3 + 1], M.indices[t * 3 + 2]);
  }
  const n = M.positions.length / 3,
    fit = (a, s) => (a && a.length === n * s ? a : null);
  const whole = {
    positions: M.positions,
    normals: M.normals,
    uvs: fit(M.uvs, 2),
    edges: fit(M.edges, 1),
    ao: fit(M.ao, 1),
    n,
    indices: M.indices,
  };
  const memo = new Map();
  return {
    per,
    mesh: (ps) => {
      const key = ps.join();
      let m = memo.get(key);
      if (m) return m;
      const I = [];
      for (const p of ps) for (const v of per.get(p) || []) I.push(v);
      m = subset(whole, I);
      m.model = m.map;
      if (ps.length > 1) {
        m.partIds = new Uint32Array(m.n);
        const inv = new Map();
        m.map.forEach((v, i) => inv.set(v, i));
        for (const p of ps) for (const v of per.get(p) || []) m.partIds[inv.get(v)] = p;
      }
      memo.set(key, m);
      return m;
    },
  };
}

const coverAll = () => {
  const c = cfg();
  return c.cover === 'all' || (c.force != null && c.force !== 'base');
};
const thinning = () => !coverAll() && opt('trim') !== false;
/*                                                                             */
function viewsNow() {
  const shots = S.ctx.film.shots,
    longest = Math.max(1, ...shots.map((s) => s.duration || 0));
  return filmViews(S.ctx, Math.min(16, Math.max(8, Math.ceil(longest * 2))));
}
function stateAt(v) {
  const { W, film } = S.ctx;
  let si = v.shotIndex;
  if (si == null || !film.shots[si]) si = film.shots.findIndex((s) => s.id === v.shot);
  if (si < 0) return null;
  const s = film.shots[si],
    time = v.time ?? s.start + (v.t ?? s.duration / 2),
    key = si + ':' + time;
  let st = S.states.get(key);
  if (!st) S.states.set(key, (st = W.evaluate(W.fAt(time, si))));
  return st;
}
function samples(X, I, G, model) {
  const { W, film } = S.ctx,
    out = [],
    loose = [];
  const take = (v, st) => {
    if (!st || !st.vis[I.index]) return;
    if (I.lodFor && (I.lods[I.lodFor[st.f.shotIndex]] || I.model) !== model) return;
    const s = W.soft.sample(X, st, G, 2);
    if (!s || !s.M) return;
    out.push({ v: localView(v, s.M), P: Float32Array.from(s.P.subarray(0, G.n * 3)) });
  };
  for (const v of S.views) {
    try {
      const known =
        (v.shot != null && film.shots.some((s) => s.id === v.shot)) || (v.shot == null && film.shots[v.shotIndex]);
      if (!known) {
        loose.push(v);
        continue;
      }
      const sid = v.shot ?? film.shots[v.shotIndex].id;
      if (!X.on.has(sid)) continue;
      take(v, stateAt(v));
    } catch {}
  }
  if (loose.length)
    for (const [si, s] of film.shots.entries()) {
      if (!X.on.has(s.id)) continue;
      for (const v of loose)
        try {
          take(v, stateAt({ shotIndex: si, time: s.start + s.duration / 2 }));
        } catch {}
    }
  return out;
}
/*                                                                                                                */
function restViews(smp, G, vs) {
  if (!vs.length) return smp.map((s) => s.v);
  const step = Math.max(1, Math.floor(vs.length / 200)),
    pick = [];
  for (let i = 0; i < vs.length; i += step) pick.push(vs[i] * 3);
  const R = G.rest,
    c0 = [0, 0, 0];
  for (const i of pick) for (let k = 0; k < 3; k++) c0[k] += R[i + k] / pick.length;
  return smp.map(({ v, P }) => {
    const c1 = [0, 0, 0];
    for (const i of pick) for (let k = 0; k < 3; k++) c1[k] += P[i + k] / pick.length;
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const i of pick)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) A[r * 3 + c] += (P[i + r] - c1[r]) * (R[i + c] - c0[c]);
    const Q = polar(A);
    const back = (d) => [
      Q[0] * d[0] + Q[3] * d[1] + Q[6] * d[2],
      Q[1] * d[0] + Q[4] * d[1] + Q[7] * d[2],
      Q[2] * d[0] + Q[5] * d[1] + Q[8] * d[2],
    ];
    const p = back([v.pos[0] - c1[0], v.pos[1] - c1[1], v.pos[2] - c1[2]]);
    return {
      ...v,
      pos: [p[0] + c0[0], p[1] + c0[1], p[2] + c0[2]],
      fwd: back(v.fwd),
      right: back(v.right),
      up: back(v.up),
      ...(v.sun ? { sun: back(v.sun) } : {}),
    };
  });
}
function polar(A) {
  let q = [0, 0, 0, 1];
  const cols = () => {
    const [x, y, z, w] = q;
    return [
      [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
      [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
      [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
    ];
  };
  const a = [0, 1, 2].map((c) => [A[c], A[3 + c], A[6 + c]]);
  for (let it = 0; it < 20; it++) {
    const r = cols();
    let o = [0, 0, 0],
      d = 0;
    for (let c = 0; c < 3; c++) {
      o[0] += r[c][1] * a[c][2] - r[c][2] * a[c][1];
      o[1] += r[c][2] * a[c][0] - r[c][0] * a[c][2];
      o[2] += r[c][0] * a[c][1] - r[c][1] * a[c][0];
      d += r[c][0] * a[c][0] + r[c][1] * a[c][1] + r[c][2] * a[c][2];
    }
    const s = 1 / (Math.abs(d) + 1e-12);
    o = o.map((v) => v * s);
    const w = Math.hypot(...o);
    if (w < 1e-6) break;
    const h = Math.sin(w / 2) / w,
      b = [o[0] * h, o[1] * h, o[2] * h, Math.cos(w / 2)];
    q = [
      b[3] * q[0] + q[3] * b[0] + b[1] * q[2] - b[2] * q[1],
      b[3] * q[1] + q[3] * b[1] + b[2] * q[0] - b[0] * q[2],
      b[3] * q[2] + q[3] * b[2] + b[0] * q[1] - b[1] * q[0],
      b[3] * q[3] - b[0] * q[0] - b[1] * q[1] - b[2] * q[2],
    ];
    const l = Math.hypot(...q);
    q = q.map((v) => v / l);
  }
  const r = cols();
  return [r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]];
}
/*                                                                                                                              */
function closest(smp, vs, zoom) {
  if (!vs.length) return Infinity;
  const st = Math.max(1, Math.floor(vs.length / 64));
  let best = Infinity;
  for (const { v, P } of smp) {
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let j = 0; j < vs.length; j += st) {
      const i = vs[j] * 3,
        x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const r = (Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2) * 1.05 + 0.02;
    let p = pixelAt([v], (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, r);
    if (zoom) p /= zoom(v);
    if (p < best) best = p;
  }
  return best;
}
/* 
                                                                                                                      
                                     
 */
function seenAt(px, q, vs, W) {
  const b = q.base,
    I = b.indices,
    n = b.n,
    N = new Float32Array(W.count * 3),
    two = !!q.R.h.doubleSided;
  let agree = 0;
  for (let t = 0; t < I.length; t += 21) {
    const P = b.positions,
      a = I[t] * 3,
      c = I[t + 1] * 3,
      d = I[t + 2] * 3,
      ux = P[c] - P[a],
      uy = P[c + 1] - P[a + 1],
      uz = P[c + 2] - P[a + 2],
      vx = P[d] - P[a],
      vy = P[d + 1] - P[a + 1],
      vz = P[d + 2] - P[a + 2];
    agree +=
      (uy * vz - uz * vy) * b.normals[a] +
      (uz * vx - ux * vz) * b.normals[a + 1] +
      (ux * vy - uy * vx) * b.normals[a + 2];
  }
  const sg = agree < 0 ? -1 : 1;
  for (const { v, P } of smpOf(q.plan)) {
    N.fill(0);
    for (let t = 0; t < I.length; t += 3) {
      const a = vs[I[t]] * 3,
        c = vs[I[t + 1]] * 3,
        d = vs[I[t + 2]] * 3,
        ux = P[c] - P[a],
        uy = P[c + 1] - P[a + 1],
        uz = P[c + 2] - P[a + 2],
        vx = P[d] - P[a],
        vy = P[d + 1] - P[a + 1],
        vz = P[d + 2] - P[a + 2];
      const x = (uy * vz - uz * vy) * sg,
        y = (uz * vx - ux * vz) * sg,
        z = (ux * vy - uy * vx) * sg;
      for (let k = 0; k < 3; k++) {
        const g = W.id[I[t + k]] * 3;
        N[g] += x;
        N[g + 1] += y;
        N[g + 2] += z;
      }
    }
    const k1 = v.tanY / 540 / (q.gen ? q.gen(v) : 1),
      ty = v.tanY * 1.2,
      tx = (ty * 16) / 9;
    for (let i = 0; i < n; i++) {
      const o = vs[i] * 3,
        dx = P[o] - v.pos[0],
        dy = P[o + 1] - v.pos[1],
        dz = P[o + 2] - v.pos[2];
      const fz = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2];
      if (fz < -0.1) continue;
      const z = Math.max(fz, 0);
      if (
        Math.abs(dx * v.right[0] + dy * v.right[1] + dz * v.right[2]) > z * tx + 0.12 ||
        Math.abs(dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) > z * ty + 0.12
      )
        continue;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6,
        p = Math.max(d, 0.05) * k1;
      if (p >= px[i]) continue;
      if (!two) {
        const g = W.id[i] * 3,
          l = Math.sqrt(N[g] * N[g] + N[g + 1] * N[g + 1] + N[g + 2] * N[g + 2]);
        if (l > 0 && -(N[g] * dx + N[g + 1] * dy + N[g + 2] * dz) / (l * d) < -0.3) continue;
      }
      px[i] = p;
    }
  }
}
/* 
                                                                                                                       
                                                                                
 */
function concentrate(G, lead) {
  const s = lead.src,
    b = lead.base;
  if (
    s.kind !== 'displace' ||
    !isObj(s.displace) ||
    !G.reqs.every((q) => q.thin) ||
    s.cover === 'all' ||
    opt('concentrate') === false
  )
    return;
  const W = weld({ positions: b.positions, indices: b.indices }),
    px = new Float32Array(b.n).fill(Infinity);
  for (const q of G.reqs) seenAt(px, q, q.vs, W);
  const wp = new Float32Array(W.count).fill(Infinity);
  for (let i = 0; i < b.n; i++) if (px[i] < wp[W.id[i]]) wp[W.id[i]] = px[i];
  const I = b.indices,
    T = I.length / 3;
  const spread = (A, rings, grow) => {
    for (let r = 0; r < rings; r++) {
      const B = A.slice();
      for (let t = 0; t < I.length; t += 3) {
        const a = W.id[I[t]],
          c = W.id[I[t + 1]],
          d = W.id[I[t + 2]],
          m = Math.min(A[a], A[c], A[d]) * grow;
        if (m < B[a]) B[a] = m;
        if (m < B[c]) B[c] = m;
        if (m < B[d]) B[d] = m;
      }
      A.set(B);
    }
  };
  let seen = 0;
  for (let g = 0; g < W.count; g++) if (isFinite(wp[g])) seen++;
  if (!seen) return;
  spread(wp, 2, 1.15);
  const bias = Math.min(1.5, Math.max(0.5, s.bias || 1)),
    k = (s.dq || s.elastic ? 1.5 : PIXELS) * bias * Math.min(2, Math.max(0.5, cfg().error || 1));
  const keep = new Uint8Array(T);
  let kept = 0;
  for (let t = 0; t < T; t++)
    if (isFinite(wp[W.id[I[t * 3]]]) || isFinite(wp[W.id[I[t * 3 + 1]]]) || isFinite(wp[W.id[I[t * 3 + 2]]])) {
      keep[t] = 1;
      kept++;
    }
  let fade = null,
    base = b;
  const split =
    kept < T * 0.93 &&
    kept > 0 &&
    !s.add &&
    (s.far || 'base') === 'base' &&
    !belowOf(s) &&
    s.displace.pinBorder !== false;
  if (split) {
    fade = new Float32Array(W.count).fill(1);
    for (let t = 0; t < T; t++) if (!keep[t]) for (let c = 0; c < 3; c++) fade[W.id[I[t * 3 + c]]] = 0;
    for (let r = 0; r < 3; r++)
      for (let t = 0; t < T; t++)
        if (keep[t])
          for (let c = 0; c < 3; c++) {
            const a = W.id[I[t * 3 + c]],
              e = W.id[I[t * 3 + ((c + 1) % 3)]];
            if (fade[a] + 0.34 < fade[e]) fade[e] = fade[a] + 0.34;
            else if (fade[e] + 0.34 < fade[a]) fade[a] = fade[e] + 0.34;
          }
  }
  const pickT = (A) => {
    const o = new Uint32Array(kept * 3);
    let w = 0;
    for (let t = 0; t < T; t++)
      if (keep[t]) {
        o[w++] = A[t * 3];
        o[w++] = A[t * 3 + 1];
        o[w++] = A[t * 3 + 2];
      }
    return o;
  };
  let inv = null;
  if (split) {
    inv = new Int32Array(lead.b.C.whole.n).fill(-1);
    b.ref.forEach((r, i) => (inv[r] = i));
    for (const q of G.reqs) {
      const J = pickT(q.replaced),
        nb = q.b.C.cut(J, q.slots, q.infoMap);
      if (q.slots.length > 1) nb.triOwner = triOwners(nb);
      q.base = q.cage = nb;
      q.replaced = J;
    }
    base = lead.base;
    S.count.left = (S.count.left || 0) + (T - kept);
  }
  const floor = new Float32Array(base.n),
    fd = fade ? new Float32Array(base.n) : null;
  let best = Infinity;
  for (let i = 0; i < base.n; i++) {
    const g = W.id[inv ? inv[base.ref[i]] : i],
      p = isFinite(wp[g]) ? wp[g] : 0.01;
    if (p < best) best = p;
    floor[i] = p * k;
    if (fd) fd[i] = fade[g];
  }
  G.view = { floor, fade: fd, tol: Math.min(0.0004, Math.max(0.00004, best * 0.1 * bias)) };
}

function select(sel) {
  if (sel == null) return () => true;
  if (typeof sel === 'string' && !sel.includes('*')) {
    const f = matcher(sel);
    return (p, i) => f(p, i) || (p.piece != null && p.piece === sel);
  }
  if (Array.isArray(sel)) {
    const m = sel.map(select);
    return (p, i) => m.some((f) => f(p, i));
  }
  return matcher(sel);
}
const isCrew = (m, s) =>
  s?.team === 'crew' || /^crew/.test(m.name || '') || m.parts.some((p) => /^crew\./.test(p.name || ''));
function gather(model, F, G) {
  const parts = model.parts,
    byId = new Map(parts.map((p, i) => [p.id ?? i, i]));
  const mine = G.partIds.map((id) => byId.get(id)).filter((i) => i !== undefined);
  const out = [];
  for (const i of mine) {
    const q = F.per.get(i);
    if (q)
      for (const s of sources(q.d))
        if (!LOD.refineTake?.(s, model, [i])) out.push({ src: s, parts: [i], whole: false });
  }
  if (F.whole)
    for (const s0 of sources(F.whole)) {
      const e = { src: s0, whole: true, from: F.from };
      aim(e, s0, model, mine);
      if (e.parts.length && !LOD.refineTake?.(s0, model, e.parts)) out.push(e);
    }
  const dflt = isCrew(model) ? 'crew' : 'owner';
  return out.filter((e) => isOn((e.team = teamOf(e.src, model, dflt))));
}
function aim(e, s, model, mine) {
  const parts = model.parts;
  if (s.add && s.part != null) {
    const f = select(s.part),
      i = parts.findIndex((p, k) => f(p, k));
    e.parts = mine.includes(i) ? [i] : [];
    e.mixed = false;
    return e;
  }
  const f = select(s.parts);
  e.parts = mine.filter((i) => f(parts[i], i));
  e.mixed = parts.some((p, i) => !mine.includes(i) && f(p, i) && p.count !== 0);
  return e;
}
function planFor(T) {
  const h = T.host === undefined ? (T.host = hostItem(T.X)) : T.host;
  const F = findSources(T.model, T.G, T.X, h),
    print = printOf(F);
  const old = S.allPlans.get(T.G);
  if (old && old.print === print) return old;
  const plan = { ...T, host: h, print, list: [], todo: [], smp: null };
  S.allPlans.set(T.G, plan);
  S.plans.delete(T.G);
  if (!F) return plan;
  plan.todo = gather(T.model, F, T.G);
  return plan;
}
const smpOf = (plan) => (plan.smp ||= samples(plan.X, plan.I, plan.G, plan.model));
const cageOf = (plan) => (plan.mc ||= modelCage(plan.model, plan.G));
const vsOf = (plan, ps) => {
  const out = [];
  for (const p of ps)
    for (const v of cageOf(plan).per.get(p) || []) {
      const g = plan.G.map[v];
      if (g >= 0) out.push(g);
    }
  return out;
};
const buildKey = (plan, e, src) => {
  const b = cageOf(plan).mesh(e.parts);
  return (
    idOf(src.build) +
    ':' +
    hasher()
      .arr(b.positions, 512)
      .arr(b.indices, 256)
      .s(JSON.stringify(e.bounds || 0))
      .s(src.zoom != null ? JSON.stringify(src.zoom) : '')
      .key()
  );
};
function infoOf(plan, e, src, key) {
  const base = cageOf(plan).mesh(e.parts);
  let rv = S.shared.get(key);
  if (!rv) rv = restViews(smpOf(plan), plan.G, vsOf(plan, e.parts));
  const g = grown(e.team),
    glove = isGlove(src, plan.X.host);
  let s2 = src;
  if (V3)
    s2 = {
      ...src,
      team: e.team,
      ...(glove && src.zoom == null ? { zoom: 1 } : {}),
      ...(belowOf(src) ? { reach: Infinity } : {}),
    };
  const budget =
    src.dq || src.elastic
      ? 1e6
      : glove
        ? Math.min(2e5, Math.max(2e4, (base.indices.length / 3) * 8))
        : Math.min(2e5 * Math.min(g, 3), Math.max(2e4, (base.indices.length / 3) * 8 * Math.min(g, 3)));
  const dqo = src.dq && globalThis.__dq?.lod;
  const info = buildInfo(
    dqo ? globalThis.__dq?.lod.prep({ ...s2 }, 'soft') : s2,
    SHARED.withInterleaved ? SHARED.withInterleaved(base) : base,
    rv,
    { bounds: e.bounds, budget: dqo ? globalThis.__dq?.lod.cap(src, budget, 1e6, 'soft') : budget },
  );
  if (!info) return null;
  const p = plan.model.parts[e.parts[0]];
  Object.assign(info, {
    part: p,
    parts: e.parts.map((i) => plan.model.parts[i]),
    model: plan.model,
    id: plan.X.host,
    shot: [...plan.X.on][0],
    shots: [...plan.X.on],
  });
  return info;
}
/*                                                                                                  */
function* walk(plan, e, src, depth = 0) {
  if (depth > 4) return;
  if (depth > 0 && LOD.refineTake?.(src, plan.model, e.parts)) return;
  if (LOD.softPrep && (src.dq || src.elastic)) src = LOD.softPrep(src);
  if (src.kind === 'build') {
    let r, base;
    try {
      base = cageOf(plan).mesh(e.parts);
      const key = buildKey(plan, e, src);
      if (S.made.has(key)) r = S.made.get(key);
      else {
        const info = infoOf(plan, e, src, key);
        if (!info) return;
        r = yield src.build(info);
        S.made.set(key, r);
      }
    } catch (err) {
      warn(`${plan.X.host}: build failed`, err);
      return;
    }
    if (!r) return;
    const { build, kind, ...opts } = src;
    for (const q of sources(r)) {
      const s2 = { ...opts, ...q },
        e2 = { ...e, built: true, infoMap: base.map, infoIdx: base.indices };
      if (e.whole && (q.parts != null || (s2.add && q.part != null))) {
        aim(e2, s2, plan.model, e.parts);
        e2.mixed = e.mixed && e2.mixed;
        if (!e2.parts.length) continue;
      }
      if (q.team) {
        e2.team = q.team;
        if (!isOn(q.team)) continue;
      }
      yield* walk(plan, e2, s2, depth + 1);
    }
    return;
  }
  if (src.kind === 'chunks') {
    const { chunks, kind, ...opts } = src;
    for (const c of list(chunks)) {
      const q = sources(c)[0];
      if (!q) continue;
      yield* walk(plan, { ...e, chunk: true, bounds: geomBounds(q), proxy: q.proxy }, { ...opts, ...q }, depth + 1);
    }
    return;
  }
  if (src.kind === 'instances') {
    try {
      const m = mergeInstances(src.instances);
      if (m)
        plan.list.push({
          ...e,
          src:
            src.dq && globalThis.__dq?.lod
              ? globalThis.__dq?.lod.prep({ ...src, kind: 'mesh', mesh: m, instances: undefined }, 'soft')
              : { ...src, kind: 'mesh', mesh: m, instances: undefined },
        });
    } catch (err) {
      warn(`${plan.X.host}: instances skipped`, err);
    }
    return;
  }
  plan.list.push({ ...e, src: src.dq && globalThis.__dq?.lod ? globalThis.__dq?.lod.prep({ ...src }, 'soft') : src });
}
async function expandAll(plan) {
  for (const e of plan.todo.splice(0)) {
    const it = walk(plan, e, e.src);
    let s = it.next();
    while (!s.done) {
      let v,
        bad = null;
      try {
        v = await s.value;
      } catch (err) {
        bad = err || new Error('failed');
      }
      s = bad ? it.throw(bad) : it.next(v);
    }
  }
}
function expandNow(plan) {
  for (const e of plan.todo.splice(0)) {
    const it = walk(plan, e, e.src);
    let s = it.next();
    while (!s.done)
      s =
        s.value && typeof s.value.then === 'function'
          ? it.throw(new Error('an async build attached after loading began'))
          : it.next(s.value);
  }
}
async function prepare(ctx) {
  Object.assign(S, {
    recs: [],
    ctx,
    ms: 0,
    plans: new Map(),
    allPlans: new Map(),
    states: new Map(),
    shared: new Map(),
    made: new Map(),
    views: null,
    blocks: [],
    freed: 0,
    count: { built: 0, reused: 0, skipped: 0, thinned: 0, trimmed: 0, sharedBlocks: 0 },
  });
  S.extra.clear();
  const soft = REG.soft;
  if (!soft || soft.lodSoft) return;
  const t0 = now(),
    { W, film } = ctx;
  const targets = [];
  for (const d of W.deformers) {
    const X = d.X;
    if (!X || X.host == null) continue;
    const I = W.instances.find((I) => I.soft?.includes(X));
    if (!I) continue;
    const seen = new Set();
    film.shots.forEach((s, si) => {
      if (!X.on.has(s.id)) return;
      const m = (I.lodFor && I.lods[I.lodFor[si]]) || I.model;
      if (!m || seen.has(m)) return;
      seen.add(m);
      const G = W.soft.geoAt(X, m);
      if (G) targets.push({ X, I, model: m, G });
    });
  }
  S.targets = new Map(targets.map((T) => [T.G, T]));
  for (const f of S.dress)
    try {
      await f(targets, ctx);
    } catch (e) {
      warn('soft example failed', e);
    }
  if (!cfg().on) return;
  try {
    await lateHooks(film);
  } catch (e) {
    warn('late overlays skipped', e);
  }
  S.views = viewsNow();
  await gatherAll(targets);
  S.ms += now() - t0;
  wrap(soft, ctx);
}
async function late() {
  if (!S.views || !S.targets || !cfg().on) return;
  const t0 = now();
  S.views = viewsNow();
  await gatherAll(S.targets.values());
  S.ms += now() - t0;
}
async function gatherAll(targets) {
  const plans = [];
  for (const T of targets)
    try {
      const p = planFor(T);
      if (p.todo.length) plans.push(p);
    } catch (e) {
      warn(`${T.X.d.id}: dense sources skipped`, e);
    }
  const users = new Map();
  for (const p of plans)
    for (const e of p.todo)
      if (e.src.kind === 'build')
        try {
          const k = buildKey(p, e, e.src);
          if (!users.has(k)) users.set(k, []);
          users.get(k).push([p, e]);
        } catch {}
  for (const [k, L] of users)
    if (L.length > 1)
      try {
        S.shared.set(
          k,
          L.flatMap(([p, e]) => restViews(smpOf(p), p.G, vsOf(p, e.parts))),
        );
      } catch {}
  for (const p of plans)
    try {
      await expandAll(p);
      if (p.list.length) S.plans.set(p.G, p);
    } catch (e) {
      warn(`${p.X.d.id}: dense sources skipped`, e);
    }
}
function wrap(soft, ctx) {
  soft.lodSoft = true;
  const handle = soft.handle,
    commit = soft.commit,
    flush = soft.flush,
    dispose = soft.dispose;
  const pending = [];
  soft.handle = function (d, make) {
    const h = handle.call(this, d, make);
    if (h?.ch)
      try {
        const T = S.targets.get(h.ch.G) || { X: h.ch.X, I: h.ch.I, model: h.ch.model, G: h.ch.G };
        const plan = planFor(T);
        if (plan.todo.length) expandNow(plan);
        if (plan.list.length) {
          S.plans.set(plan.G, plan);
          h.ch.lodCache = h.ch.cache?.out || null;
          pending.push({ R: h.ch, plan });
        }
      } catch (e) {
        warn(`${d.id}: dense sources skipped`, e);
      }
    return h;
  };
  const grow = () => {
    if (!pending.length) return;
    const t0 = now(),
      L = pending.splice(0);
    if (!cfg().on) return;
    try {
      buildAll(L);
    } catch (e) {
      warn('soft dense geometry skipped', e);
    }
    S.states.clear();
    S.shared.clear();
    S.made.clear();
    for (const p of S.allPlans.values()) {
      p.smp = null;
      p.mc = null;
    }
    for (const p of L) {
      p.plan.list = [];
      p.plan.todo = [];
    }
    S.ms += now() - t0;
  };
  const mc = ctx.mesh.commit;
  ctx.mesh.commit = function (...a) {
    grow();
    for (const r of S.recs) if (r.freed) regrow(r);
    return mc.apply(this, a);
  };
  soft.commit = function (sc) {
    commit.call(this, sc);
    if (opt('free') !== false) release();
    if (!S.recs.length) return;
    try {
      uploadShared(sc, ctx.device);
    } catch (e) {
      for (const r of S.recs) fail(r, e);
      return;
    }
    for (const r of S.recs)
      try {
        upload(r, sc, ctx.device);
      } catch (e) {
        fail(r, e);
      }
    for (const k of S.blocks) k.host = null;
    if (opt('free') !== false)
      for (const r of S.recs)
        try {
          shed(r);
        } catch {}
  };
  soft.flush = function (enc) {
    if (!S.recs.length) return flush.call(this, enc);
    for (const r of S.recs) {
      if (r.R.queued && r.h.visible) r.dirty = true;
      r.h.nV = r.n0;
    }
    try {
      flush.call(this, enc);
    } finally {
      for (const r of S.recs) r.h.nV = r.n1;
    }
    run(enc);
  };
  soft.dispose = function () {
    for (const b of S.owned || []) b.destroy();
    S.owned = [];
    S.gpu = null;
    S.recs = [];
    S.blocks = [];
    S.store = null;
    return dispose.call(this);
  };
}
/*                                                                                                                            */
function release() {
  S.states.clear();
  S.shared.clear();
  S.made.clear();
  S.extra.clear();
  for (const p of S.allPlans.values()) {
    p.smp = null;
    p.mc = null;
    p.list = [];
    p.todo = [];
  }
  S.allPlans.clear();
}
/*                                                                                                             */
function shed(r) {
  const h = r.h;
  if (r.freed || r.dead || !h.committed || h.dirty || r.R.denseSuit || h.au.length !== r.n1 * ATTR) return;
  const was = h.au.byteLength + h.pos.byteLength + h.idx.byteLength + r.R.C.owner.byteLength;
  const au = h.au.slice(0, Math.max(1, r.n0) * ATTR),
    rest = h.pos.slice(0, r.n0 * 3);
  h.au = au;
  h.af = new Float32Array(au.buffer);
  h.pos = rest;
  h.soft.rest = rest;
  h.idx = r.baseIdx;
  r.R.C.owner = r.R.C.owner.slice(0, r.n0);
  r.freed = true;
  S.freed = (S.freed || 0) + was - (au.byteLength + rest.byteLength + r.R.C.owner.byteLength);
}
/*                                                                                */
function regrow(r) {
  const h = r.h,
    au = new Uint32Array(r.n1 * ATTR),
    rest = new Float32Array(r.n1 * 3),
    own = new Uint32Array(r.n1),
    idx = new Uint32Array(r.cap + r.scap);
  au.set(h.au);
  rest.set(h.pos);
  own.set(r.R.C.owner);
  idx.set(r.baseIdx, 0);
  idx.set(r.baseIdx, r.cap);
  h.au = au;
  h.af = new Float32Array(au.buffer);
  h.pos = rest;
  h.soft.rest = rest;
  h.idx = idx;
  h.indexCount = r.baseIdx.length;
  r.R.C.owner = own;
  r.freed = false;
}
/*                                                 */
function bare(s) {
  const o = {};
  for (const k in s) {
    const v = s[k];
    if (
      k === 'levels' ||
      k === 'mesh' ||
      k === 'displace' ||
      k === 'instances' ||
      k === 'chunks' ||
      k === 'build' ||
      k === 'proxy' ||
      k === 'pin' ||
      k === 'drive' ||
      ArrayBuffer.isView(v)
    )
      continue;
    o[k] = v;
  }
  return o;
}

function handleCage(R) {
  const h = R.h,
    n = h.nV,
    G = R.G,
    at = R.S.subarray(R.mBase, R.mBase + n);
  const P = h.soft.rest.slice(0, n * 3),
    N = new Float32Array(n * 3),
    U = new Float32Array(n * 2),
    E = new Float32Array(n),
    A = new Float32Array(n),
    own = Uint32Array.from(R.C.owner),
    model = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const g = at[i];
    for (let k = 0; k < 3; k++) N[i * 3 + k] = G.nrm[g * 3 + k];
    U[i * 2] = h.af[i * ATTR];
    U[i * 2 + 1] = h.af[i * ATTR + 1];
    E[i] = h.af[i * ATTR + 2];
    A[i] = (h.au[i * ATTR + 6] & 0xffff) / 65535;
    model[i] = G.src ? G.src[g] : g;
  }
  const whole = {
    positions: P,
    normals: N,
    uvs: U,
    edges: E,
    ao: A,
    n,
    indices: h.idx.subarray(0, h.indexCount),
    owner: own,
    model,
  };
  const per = new Map();
  for (let t = 0; t < whole.indices.length; t += 3) {
    const o = own[whole.indices[t]];
    let L = per.get(o);
    if (!L) per.set(o, (L = []));
    L.push(whole.indices[t], whole.indices[t + 1], whole.indices[t + 2]);
  }
  const rank = new Int32Array(n).fill(-1);
  const rankOf = (o) => {
    const L = per.get(o);
    if (!L || rank[L[0]] >= 0) return;
    const vs = [...new Set(L)].sort((a, b) => model[a] - model[b] || a - b);
    vs.forEach((v, i) => (rank[v] = i));
  };
  /*                                  */
  const cutOf = (I, slots, infoMap) => {
    const m = subset(whole, I);
    m.ref = m.map;
    if (!R.model.mesh.uvs) m.uvs = null;
    m.model = Uint32Array.from(m.map, (v) => model[v]);
    const sl = new Map(slots.map((o, i) => [o, i]));
    m.owner = Uint32Array.from(m.map, (v) => sl.get(own[v]) ?? 0);
    if (infoMap) {
      const inv = new Map();
      infoMap.forEach((v, i) => inv.set(v, i));
      m.local = Uint32Array.from(m.model, (v) => inv.get(v) ?? 0);
      m.inv = inv;
    } else {
      for (const o of slots) rankOf(o);
      m.local = Uint32Array.from(m.map, (v) => Math.max(0, rank[v]));
    }
    return m;
  };
  return { whole, per, cut: cutOf, at: Int32Array.from(at) };
}
const triOwners = (m) => {
  const T = new Uint32Array(m.indices.length / 3);
  for (let t = 0; t < T.length; t++) T[t] = m.owner[m.indices[t * 3]];
  return T;
};
const compat = (s) =>
  JSON.stringify([
    s.far,
    s.farError,
    !!s.add,
    s.flat,
    s.keepSmall,
    s.shadow,
    s.reduce,
    s.team,
    s.displace?.pinBorder !== false,
  ]) +
  optKey(s) +
  (V3 && s.meta ? JSON.stringify(s.meta) : '');
const sameField = (a, b) => {
  const x = a.displace,
    y = b.displace;
  if (x === y) return true;
  if (!x || !y) return false;
  return (
    (x.fn && x.fn === y.fn) ||
    (x.map && y.map && (x.map === y.map || x.map.data === y.map.data)) ||
    (x.layers && x.layers === y.layers)
  );
};
function collect(R, plan) {
  const C = handleCage(R),
    g = R.asset.g,
    parts = R.model.parts,
    smp = smpOf(plan);
  const outIdx = (i) => g.byId.get(parts[i].id ?? i) ?? i,
    partOf = new Map(parts.map((p, i) => [outIdx(i), p]));
  const taken = new Set(),
    reqs = [],
    claimed = new Map();
  let all = null;
  const whole = () => {
    if (!all) {
      const sl = [...C.per.keys()];
      all = C.cut(C.whole.indices, sl);
      all.slots = sl;
    }
    return all;
  };
  const shots = [...R.X.on].filter((sid) => {
    const si = S.ctx.film.shots.findIndex((s) => s.id === sid);
    return si >= 0 && (!R.I.lodFor || (R.I.lods[R.I.lodFor[si]] || R.I.model) === plan.model);
  });
  const nameOf = (o) => partOf.get(o)?.name || g.outParts[o]?.name || String(o);
  const add = (e, src, base, cage, slots, o, replaced) => {
    const name = `${R.X.host}/${src.name || o.name || nameOf(slots[0])}`;
    try {
      const vs = Int32Array.from(base.ref, (v) => C.at[v]);
      const Z = new Map(),
        zOf = (v) => {
          let z = Z.get(v.shot);
          if (!z) Z.set(v.shot, (z = zoomFor(src, e.team, v.shot, R.X.host)));
          return z && LOD.softKeep && (src.dq || src.elastic) ? { ...z, keep: LOD.softKeep(src, v.shot, z.keep) } : z;
        };
      const zoomed =
        V3 &&
        smp.some((s) => {
          const z = zOf(s.v);
          return z.keep !== 1 || z.gen !== 1;
        });
      const fac = (k) => (v) => (v.close > 1 ? Math.max(1, zOf(v)[k] / v.close) : zOf(v)[k]);
      const gen = zoomed ? fac('gen') : null,
        px0 = closest(smp, vs),
        px = zoomed ? closest(smp, vs, gen) : px0,
        kpx = zoomed ? closest(smp, vs, fac('keep')) : px0;
      const local = !!e.built;
      const opt = { owner: slots.length > 1 ? null : 0, localVertex: local, ...o.opt };
      if (V3 && !isGlove(src, R.X.host)) opt.keep = e.team;
      if (V3 && (src.bake || src.displace?.bake) && smp.length) {
        const rv = restViews([smp[smp.length >> 1]], R.G, vs);
        opt.sun = rv[0]?.sun || null;
      }
      let held = null;
      if (src.hold) {
        held = {};
        for (const sid of new Set(smp.map((s) => s.v.shot)))
          if (sid != null) {
            const own = smp.filter((s) => s.v.shot === sid && !s.v.extra);
            if (own.length) held[sid] = [closest(own, vs), Math.min(...own.map((s) => s.v.tanY))];
          }
      }
      if (src.kind !== 'displace' && !fromBase(src)) {
        const inv = new Map();
        cage.model.forEach((v, i) => {
          if (!inv.has(v)) inv.set(v, i);
        });
        const fm = new Int32Array(R.model.mesh.positions.length / 3).fill(-1);
        for (const [v, i] of inv) fm[v] = i;
        opt.fromModel = fm;
        opt.modelIdx = R.model.mesh.indices;
        if (e.infoMap) {
          opt.fromLocal = Int32Array.from(e.infoMap, (v) => inv.get(v) ?? -1);
          opt.localIdx = e.infoIdx;
        } else if (slots.length === 1 && cage === base) {
          opt.fromLocal = new Int32Array(cage.n).fill(-1);
          cage.local.forEach((l, i) => (opt.fromLocal[l] = i));
        }
      }
      reqs.push({
        R,
        plan,
        src,
        base,
        cage,
        slots,
        opt,
        name,
        team: e.team,
        px,
        kpx,
        gen,
        held,
        glove: isGlove(src, R.X.host),
        vs,
        infoMap: e.infoMap,
        shots,
        replaced: replaced || new Uint32Array(0),
        proxy: o.proxy,
        members: o.members || [src],
      });
      return true;
    } catch (err) {
      warn(`${name}: dense source skipped`, err);
      return false;
    }
  };
  const tris = (os) => {
    const I = [];
    for (const o of os) {
      const L = C.per.get(o),
        cl = claimed.get(o);
      for (let t = 0; t < L.length; t += 3) if (!cl || !cl.has(t)) I.push(L[t], L[t + 1], L[t + 2]);
    }
    return Uint32Array.from(I);
  };
  const multi = (I, os, infoMap) => {
    const b = C.cut(I, os, infoMap);
    if (os.length > 1) b.triOwner = triOwners(b);
    return b;
  };
  const joined = new Set(),
    singles = [];
  for (const e of plan.list) {
    const s = e.src;
    if (e.whole || e.chunk || s.kind !== 'displace' || s.add || !isObj(s.displace) || s.join === false) continue;
    const o = outIdx(e.parts[0]);
    if (C.per.has(o) && !singles.some((q) => q.o === o)) singles.push({ e, o, s, p: parts[e.parts[0]] });
  }
  if (singles.length > 1 && opt('join') !== false) {
    const compact = (R.G.bounds?.radius ?? 9) < 0.8;
    const may = (a, b) => {
      const A = singles[a],
        B = singles[b];
      if (compat(A.s) !== compat(B.s) || A.e.team !== B.e.team) return false;
      if (A.s.group != null || B.s.group != null) return A.s.group === B.s.group;
      if (A.s.join === true || B.s.join === true) return true;
      if (A.p.piece != null || B.p.piece != null) return A.p.piece === B.p.piece;
      return compact || !!sameField(A.s, B.s);
    };
    for (const grp of touching(
      C.whole.positions,
      singles.map((q) => C.per.get(q.o)),
      may,
    )) {
      if (grp.length < 2) continue;
      const Q = grp.map((k) => singles[k]),
        os = Q.map((q) => q.o),
        I = tris(os),
        base = multi(I, os);
      const each = Q.map((q) => ({ d: q.s.displace, drive: q.s.drive, localVertex: !!q.e.built }));
      const caps = Q.map((q) => q.s.maxTriangles || q.s.displace.maxTriangles || 0),
        cap = caps.every(Boolean) ? caps.reduce((a, b) => a + b, 0) : 0;
      const bias = Math.min(...Q.map((q) => q.s.bias || 1));
      const src = {
        ...Q[0].s,
        displace: { ...Q[0].s.displace, maxTriangles: undefined },
        maxTriangles: cap || undefined,
        bias,
      };
      if (
        add(
          Q[0].e,
          src,
          base,
          base,
          os,
          { name: nameOf(os[0]) + `+${os.length - 1}`, opt: { each }, members: Q.map((q) => q.s) },
          I,
        )
      )
        for (const q of Q) {
          joined.add(q.e);
          taken.add(q.o);
        }
    }
  }
  for (const e of plan.list) {
    if (joined.has(e)) continue;
    const src = e.src,
      owners = e.parts.map(outIdx).filter((o) => C.per.has(o));
    if (!owners.length) continue;
    const free = owners.filter((o) => src.add || !taken.has(o));
    if (!free.length) {
      if (!e.whole)
        warn(`${R.X.host}/${parts[e.parts[0]].name}: a second replacing source was skipped (use add or layers)`);
      continue;
    }
    try {
      if (e.chunk) {
        const b = e.bounds || geomBounds(src);
        if (!b) continue;
        const P = C.whole.positions,
          I = [],
          marks = [];
        for (const o of free) {
          const L = C.per.get(o),
            cl = claimed.get(o);
          for (let t = 0; t < L.length; t += 3) {
            if (cl?.has(t)) continue;
            const c = [0, 1, 2].map((k) => (P[L[t] * 3 + k] + P[L[t + 1] * 3 + k] + P[L[t + 2] * 3 + k]) / 3);
            if (inside(b, c[0], c[1], c[2], 1e-4)) {
              I.push(L[t], L[t + 1], L[t + 2]);
              marks.push([o, t]);
            }
          }
        }
        if (!I.length && !src.add) continue;
        const os = [...new Set(marks.map((m) => m[0]))];
        if (!os.length) os.push(free[0]);
        const base = I.length ? multi(I, os, e.infoMap) : whole();
        const cage = src.add ? whole() : base;
        if (
          add(
            e,
            src,
            base,
            cage,
            os.length > 1 && src.add ? cage.slots : os,
            { name: nameOf(os[0]) + '#chunk', proxy: e.proxy },
            src.add ? null : Uint32Array.from(I),
          ) &&
          !src.add
        )
          for (const [o, t] of marks) {
            let cl = claimed.get(o);
            if (!cl) claimed.set(o, (cl = new Set()));
            cl.add(t);
          }
        continue;
      }
      if (src.add) {
        if (e.whole && e.mixed && src.part == null && !belongs(src, C, R)) continue;
        const base = multi(tris(free), free, e.infoMap),
          nm = nameOf(free[0]) + '+';
        if (src.kind === 'displace') add(e, src, base, base, free, { name: nm }, null);
        else {
          const W = whole();
          add(e, src, base, W, free.length === 1 ? free : W.slots, { name: nm }, null);
        }
        continue;
      }
      if (free.length === 1) {
        let s2 = src;
        if (e.whole && (e.mixed || hasParts(src))) {
          s2 = onlyMine(src, e, R, C, free[0]);
          if (!s2) continue;
        }
        const I = tris(free);
        if (!I.length) continue;
        const base = C.cut(I, free, e.infoMap);
        if (add(e, s2, base, base, free, {}, I)) taken.add(free[0]);
        continue;
      }
      if (src.kind === 'displace' || fromBase(src)) {
        const groups =
          fromBase(src) &&
          (src.group != null || src.join === true || ((R.G.bounds?.radius ?? 9) < 0.8 && src.join !== false))
            ? [free.map((_, k) => k)]
            : touching(
                C.whole.positions,
                free.map((o) => C.per.get(o)),
              );
        const total = free.reduce((s, o) => s + C.per.get(o).length, 0);
        for (const grp of groups) {
          const os = grp.map((k) => free[k]),
            I = tris(os);
          if (!I.length) continue;
          const base = multi(I, os, e.infoMap);
          const s2 =
            src.maxTriangles && groups.length > 1
              ? { ...src, maxTriangles: Math.round((src.maxTriangles * I.length) / total) }
              : src;
          if (add(e, s2, base, base, os, { name: nameOf(os[0]) + (os.length > 1 ? `+${os.length - 1}` : '') }, I))
            os.forEach((o) => taken.add(o));
        }
        continue;
      }
      if (src.kind === 'mesh' || src.kind === 'levels') {
        const compact = (R.G.bounds?.radius ?? 9) < 0.8,
          asOne = src.group != null || src.join === true || (compact && src.join !== false);
        if (
          asOne &&
          !e.mixed &&
          free.length === C.per.size &&
          !rawLevels(src).some((l) => l && (l.partIds || l.parts || l.mesh?.partIds || l.model))
        ) {
          const I = tris(free);
          if (!I.length) continue;
          const base = multi(I, free, e.infoMap);
          if (add(e, src, base, base, free, { name: nameOf(free[0]) + `+${free.length - 1}` }, I))
            free.forEach((o) => taken.add(o));
          continue;
        }
        const split = splitByPart(src, e, R, C, free);
        const os = [...split.keys()];
        let groups;
        if (asOne) groups = [os];
        else
          groups = touching(
            C.whole.positions,
            os.map((o) => C.per.get(o)),
            (a, b) => {
              const A = partOf.get(os[a]),
                B = partOf.get(os[b]);
              return src.join !== false && (A?.piece != null ? A.piece === B?.piece : true);
            },
          ).map((q) => q.map((k) => os[k]));
        for (const grp of groups) {
          if (!grp.length) continue;
          const I = tris(grp);
          if (!I.length) continue;
          const base = multi(I, grp, e.infoMap);
          const s2 =
            grp.length === 1
              ? one(src, split.get(grp[0]))
              : merged(
                  src,
                  grp.map((o) => split.get(o)),
                );
          if (add(e, s2, base, base, grp, { name: nameOf(grp[0]) + (grp.length > 1 ? `+${grp.length - 1}` : '') }, I))
            grp.forEach((o) => taken.add(o));
        }
        continue;
      }
      warn(`${R.X.host}: ${src.kind} sources are not supported on deformed meshes`);
    } catch (err) {
      warn(`${R.X.host}: dense source skipped`, err);
    }
  }
  return reqs.length ? { R, C, reqs, plan, shots } : null;
}
const rawLevels = (src) =>
  src.kind === 'levels' ? list(src.levels) : src.kind === 'mesh' && !fromBase(src) ? [src.mesh] : [];
const hasParts = (src) => rawLevels(src).some((l) => l && (Array.isArray(l.parts) || Array.isArray(l.model?.parts)));
const one = (src, ls) => (src.kind === 'levels' ? { ...src, levels: ls.filter(Boolean) } : { ...src, mesh: ls[0] });
/*                                                                                     */
function merged(src, L) {
  const n = L[0].length,
    out = [];
  for (let l = 0; l < n; l++) {
    const ms = L.map((ls) => {
      for (let k = l; k >= 0; k--) if (ls[k]) return ls[k];
      return null;
    });
    let nv = 0,
      ni = 0;
    for (const m of ms)
      if (m) {
        nv += m.n;
        ni += m.indices.length;
      }
    const has = (k) => ms.some((m) => m?.[k]);
    const o = {
      _soft: true,
      n: nv,
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: has('uvs') ? new Float32Array(nv * 2) : null,
      edges: has('edges') ? new Float32Array(nv).fill(100) : null,
      ao: has('ao') ? new Float32Array(nv).fill(1) : null,
      indices: new Uint32Array(ni),
      slots: new Uint32Array(nv),
      given: true,
      partIds: null,
      error: ms.find(Boolean)?.error,
    };
    if (has('mask')) o.mask = new Float32Array(nv);
    if (has('pinned')) o.pinned = new Float32Array(nv);
    const lead = ms.find((m) => m?.layers);
    if (lead) o.layers = lead.layers.map((q) => ({ ...q, off: new Float32Array(nv * 3), dn: null }));
    if (ms.every((m) => !m || (m.given_bind && !m.given_bind.face)))
      o.given_bind = { tri: new Uint32Array(nv * 3), bary: new Float32Array(nv * 3) };
    let v = 0,
      w = 0;
    ms.forEach((m, s) => {
      if (!m) return;
      o.positions.set(m.positions, v * 3);
      o.normals.set(m.normals, v * 3);
      for (const [k, c] of [
        ['uvs', 2],
        ['edges', 1],
        ['ao', 1],
        ['mask', 1],
        ['pinned', 1],
      ])
        if (o[k] && m[k]) o[k].set(m[k], v * c);
      if (o.layers && m.layers) m.layers.forEach((q, k) => o.layers[k]?.off.set(q.off, v * 3));
      if (o.given_bind) {
        o.given_bind.tri.set(m.given_bind.tri, v * 3);
        o.given_bind.bary.set(m.given_bind.bary, v * 3);
      }
      o.slots.fill(s, v, v + m.n);
      for (let i = 0; i < m.indices.length; i++) o.indices[w + i] = m.indices[i] + v;
      v += m.n;
      w += m.indices.length;
    });
    out.push(o);
  }
  return one(src, out);
}
function partMap(e, R) {
  if (!e.from) return (i) => i;
  const idx = new Map(R.model.parts.map((p, i) => [p.name, i]));
  return (i) => idx.get(e.from.parts[i]?.name) ?? -1;
}
function rigidLocator(R) {
  const M = R.model.mesh,
    I = [];
  R.model.parts.forEach((p, i) => {
    if (!R.G.partIds.includes(p.id ?? i) && p.count > 0)
      for (let t = p.start; t < p.start + p.count; t += 3) I.push(M.indices[t], M.indices[t + 1], M.indices[t + 2]);
  });
  return I.length ? locator(M.positions, I) : null;
}
function belongs(src, C, R) {
  const m = src.kind === 'displace' ? null : readMesh(rawLevels(src)[0]);
  if (!m) return true;
  const rig = rigidLocator(R);
  if (!rig) return true;
  const mine = locator(C.whole.positions, C.whole.indices);
  let a = 0,
    b = 0;
  const st = Math.max(1, Math.floor(m.n / 50));
  for (let i = 0; i < m.n; i += st) {
    const x = m.positions[i * 3],
      y = m.positions[i * 3 + 1],
      z = m.positions[i * 3 + 2];
    a += mine(x, y, z).d;
    b += rig(x, y, z).d;
  }
  return a <= b;
}
function onlyMine(src, e, R, C, o) {
  if (src.kind !== 'mesh' && src.kind !== 'levels') return src;
  const ls = splitByPart(src, e, R, C, [o]).get(o);
  return ls ? one(src, ls) : null;
}
/*                                                                                                */
function splitByPart(src, e, R, C, free) {
  const L = rawLevels(src)
      .map((l) => readMesh(l, src.drive))
      .filter(Boolean),
    map = partMap(e, R),
    g = R.asset.g,
    ok = new Set(free);
  const toOut = (k) => {
    const p = R.model.parts[k];
    return p ? g.byId.get(p.id ?? k) : -1;
  };
  const byName = new Map(R.model.parts.map((p, i) => [p.name, i]));
  let find = null,
    rig = null;
  const near = () => {
    if (!find) {
      find = locator(C.whole.positions, C.whole.indices);
      if (e.mixed) rig = rigidLocator(R);
    }
  };
  const per = new Map(),
    hit = { tri: -1, b: [0, 0, 0], d: 0 };
  let byV = null;
  const bound = (m) => {
    const g = m.given_bind;
    if (!g || g.face || e.mixed || opt('bindParts') === false) return null;
    if (!byV) {
      byV = new Int32Array(R.model.mesh.positions.length / 3).fill(-1);
      for (let i = 0; i < C.whole.n; i++) byV[C.whole.model[i]] = C.whole.owner[i];
    }
    const M = R.model.mesh.positions,
      ways = e.infoMap ? [(v) => e.infoMap[v], (v) => v] : [(v) => v];
    let best = null,
      bs = Infinity;
    for (const w of ways) {
      let s = 0,
        c = 0,
        bad = false;
      const st = Math.max(1, Math.floor(m.n / 200));
      for (let i = 0; i < m.n; i += st, c++) {
        let d = 0;
        for (let k = 0; k < 3; k++) {
          let q = 0;
          for (let j = 0; j < 3; j++) {
            const v = w(g.tri[i * 3 + j]);
            if (v === undefined || !(byV[v] >= 0)) {
              bad = true;
              break;
            }
            q += M[v * 3 + k] * g.bary[i * 3 + j];
          }
          if (bad) break;
          d += (q - m.positions[i * 3 + k]) ** 2;
        }
        if (bad) break;
        s += Math.sqrt(d);
      }
      if (!bad && s / c < 0.1 && s < bs) {
        bs = s;
        best = w;
      }
    }
    const at = (v) => {
      const x = best(g.tri[v * 3]);
      return x !== undefined && byV[x] >= 0 ? byV[x] : -1;
    };
    return (
      best &&
      ((t) => {
        const I = m.indices,
          a = at(I[t * 3]),
          b = at(I[t * 3 + 1]);
        return a === b ? a : at(I[t * 3 + 2]) === b ? b : a;
      })
    );
  };
  L.forEach((m, li) => {
    const via = !m.partIds && !m.parts ? bound(m) : null;
    const bins = new Map(),
      I = m.indices,
      P = m.positions,
      T = I.length / 3;
    const put = (o, t) => {
      if (!ok.has(o)) return;
      let b = bins.get(o);
      if (!b) bins.set(o, (b = []));
      b.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    };
    let own = null;
    if (m.parts?.length) {
      const named = m.parts.some((p) => byName.has(p.name)),
        ref = e.from || R.model;
      const target = m.parts.map((p, j) =>
        toOut(named ? (byName.get(p.name) ?? -1) : m.parts.length === ref.parts.length ? map(j) : -1),
      );
      if (m.parts.some((p) => p.count > 0)) {
        own = new Int32Array(T).fill(-1);
        m.parts.forEach((p, j) =>
          own.fill(
            target[j] ?? -1,
            Math.floor((p.start || 0) / 3),
            Math.min(T, Math.floor(((p.start || 0) + (p.count || 0)) / 3)),
          ),
        );
      } else if (m.partIds) {
        const ids = new Map(m.parts.map((p, j) => [p.id ?? j, target[j] ?? -1]));
        own = Int32Array.from({ length: T }, (_, t) => ids.get(m.partIds[I[t * 3]]) ?? -1);
      }
      if (own && !own.some((o) => ok.has(o))) own = null;
    }
    for (let t = 0; t < T; t++) {
      let o;
      if (own) o = own[t];
      else if (m.partIds && !m.parts) o = toOut(map(m.partIds[I[t * 3]]));
      else if (via && (o = via(t)) >= 0) {
      } else {
        near();
        const a = I[t * 3] * 3,
          b = I[t * 3 + 1] * 3,
          c = I[t * 3 + 2] * 3,
          x = (P[a] + P[b] + P[c]) / 3,
          y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
          z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
        find(x, y, z, hit);
        o = C.whole.owner[C.whole.indices[Math.max(0, hit.tri) * 3]];
        if (rig && rig(x, y, z).d < hit.d) o = -1;
      }
      put(o, t);
    }
    for (const [o, b] of bins) {
      const s = cut(m, b);
      s.partIds = null;
      if (!per.has(o)) per.set(o, new Array(L.length).fill(null));
      per.get(o)[li] = s;
    }
  });
  for (const [o, ls] of per) if (!ls[0]) per.delete(o);
  return per;
}

const sizeOf = (u, from) => {
  let s = 0;
  for (let l = from; l < u.levels.length; l++) s += u.levels[l].indices.length / 3;
  return s;
};
/*                                                                                           */
const scaleOf = (q, margin = MARGIN, px = q.px) =>
  1 / (Math.max(px, 1e-6) * margin * (cfg().error || 1) * (q.src.bias || 1));
/*                                                                            */
function takenElsewhere() {
  const used = {},
    halves = new Set();
  for (const s of LOD.sources)
    if (s.half !== 'soft') {
      halves.add(s.half);
      used[s.team] = (used[s.team] || 0) + (s.stored || 0);
    }
  if (LOD.halves.core && !halves.has('core'))
    for (const t in LOD.used || {}) {
      const v = LOD.used[t];
      used[t] = Math.max(used[t] || 0, (typeof v === 'number' ? v : v?.stored) || 0);
    }
  return used;
}
/*                                                                                        */
function roomOf(team) {
  const cap = cfg().budget?.[team]?.stored;
  if (!cap) return 0;
  const top = cap * (opt('filmShare') || cfg().totalStored || 2),
    other = S.other[team] || 0;
  return Math.max(top * 0.25, top - other);
}
function buildAll(L) {
  const recs = [];
  for (const p of L)
    try {
      const b = collect(p.R, p.plan);
      if (b) recs.push(b);
    } catch (e) {
      warn(`${p.R.X.d.id}: dense geometry skipped`, e);
    }
  const thin = thinning(),
    budget = cfg().budget || {};
  S.other = recs.length ? takenElsewhere() : {};
  const groups = new Map();
  let uniq = 0;
  for (const b of recs)
    for (const q of b.reqs) {
      q.b = b;
      q.thin = thin && b.plan.smp?.length > 0;
      const s = q.src,
        far = belowOf(s) ? 'last' : s.far || (s.add ? 'none' : 'base');
      if (q.thin && far !== 'last' && !q.proxy) {
        const known = s.farError ?? s.reach;
        if (!isFinite(q.px) || (known != null && known * scaleOf(q) * (q.src.lsFar || 1) <= 1)) {
          q.gone = true;
          S.count.skipped++;
          continue;
        }
      }
      try {
        const cap =
          s.maxTriangles ||
          s.displace?.maxTriangles ||
          (s.dq || s.elastic
            ? 1.5e6
            : Math.min(q.glove ? 4e5 : 4e5 * Math.min(grown(q.team), 2.5), (budget[q.team]?.stored || 1e6) * 0.4));
        q.opt.maxTriangles = cap;
        if (s.dq && globalThis.__dq?.lod && !s.maxTriangles && !s.displace?.maxTriangles)
          q.opt.maxTriangles = globalThis.__dq?.lod.cap(s, cap, 1.5e6, 'soft');
        let key =
          opt('reuse') === false
            ? 'u' + uniq++
            : unitKey(s, q.base, q.cage, q.opt) + (q.proxy ? ':p' + idOf(q.proxy) : '');
        let G = groups.get(key);
        if (!G) groups.set(key, (G = { key, reqs: [] }));
        G.reqs.push(q);
        q.G = G;
      } catch (e) {
        q.gone = true;
        warn(`${q.name}: dense source skipped`, e);
      }
    }
  const want = {},
    fixed = {};
  for (const G of groups.values()) {
    const lead = (G.lead = G.reqs.reduce((a, q) => (q.px < a.px ? q : a)));
    const px = coverAll() ? Math.min(lead.px, 0.0015) : lead.px;
    G.o = {
      edge:
        isFinite(px) && (lead.src.dq || lead.src.elastic)
          ? Math.max(0.0004, px * 4)
          : isFinite(px)
            ? Math.max(
                lead.gen && zoomFor(lead.src, lead.team, lead.shots[0], lead.R.X.host).gen > 1 ? 0.0008 : 0.0015,
                px * 4,
              )
            : 0.006,
    };
    if (lead.src.dq && globalThis.__dq?.lod && isFinite(px))
      G.o.edge = globalThis.__dq?.lod.edge(lead.src, G.o.edge, px * 4);
    if (lead.src.kind !== 'displace' || !isObj(lead.src.displace)) {
      try {
        let n = 0;
        for (const l of rawLevels(lead.src)) {
          const m = readMesh(l);
          if (m) n += m.indices.length / 3;
        }
        fixed[lead.team] = (fixed[lead.team] || 0) + n * (lead.src.kind === 'levels' ? 1 : 1.8);
      } catch {}
      continue;
    }
    try {
      concentrate(G, lead);
      if (G.view) Object.assign(G.o, G.view);
      const o = { ...lead.opt, ...G.o };
      G.o.edges = edgesOf(lead.base, lead.src.displace, o);
      G.guess =
        Math.min(lead.opt.maxTriangles, estimate(lead.base, G.o.edges) * (mapped(lead.src.displace, o) ? 0.4 : 1)) *
        blocksOf(G.reqs).length;
      (want[lead.team] ||= []).push(G);
    } catch (e) {
      G.bad = e;
    }
  }
  for (const [team, L] of Object.entries(want)) {
    const all = roomOf(team) || 1e6,
      room = Math.max(all * 0.4, all - (fixed[team] || 0)) * (opt('buildShare') || (thin ? 1.4 : 1)),
      total = L.reduce((a, G) => a + G.guess, 0);
    if (total <= room) continue;
    const k = Math.sqrt(total / room);
    let far = 0,
      near = Infinity;
    for (const G of L) {
      const p = Math.min(G.lead.px, 0.02);
      far = Math.max(far, p);
      near = Math.min(near, p);
    }
    for (const G of L) {
      const w = far > near * 1.05 ? 0.3 + (1.5 * (Math.min(G.lead.px, 0.02) - near)) / (far - near) : 1,
        g = 1 + (k - 1) * w,
        E = G.o.edges;
      for (let i = 0; i < E.length; i++) E[i] *= g;
      if (G.o.tol) G.o.tol *= g;
    }
    S.count.eased = +k.toFixed(2);
  }
  for (const G of groups.values()) {
    const lead = G.lead;
    try {
      if (G.bad) throw G.bad;
      const u = (G.u = buildUnit(lead.src, lead.base, lead.cage, {
        ...lead.opt,
        ...G.o,
        ...(V3 && hasPin(lead) ? { pinPoses: posesOf(G) } : {}),
      }));
      if (u && lead.proxy && u.far === 'base') {
        const pu = buildUnit({ kind: 'levels', levels: [lead.proxy], far: 'last' }, lead.cage, lead.cage, {
          ...lead.opt,
          each: null,
        });
        if (pu) {
          u.levels.push({ mesh: u.meshes.length, indices: pu.meshes[0].indices, error: u.farError });
          u.meshes.push(pu.meshes[0]);
          u.far = 'last';
          u.farError = Infinity;
        }
      }
      if (u) {
        S.count.built++;
        S.count.reused += G.reqs.length - 1;
      }
    } catch (e) {
      G.u = null;
      warn(`${lead.name}: dense source skipped`, e);
    }
    for (const q of G.reqs) {
      if (!G.u) {
        q.gone = true;
        continue;
      }
      const u = (q.u = G.u),
        k = scaleOf(q),
        kk = q.kpx === q.px ? k : scaleOf(q, MARGIN, q.kpx);
      q.first = 0;
      if (!q.thin) continue;
      if ((u.gate ?? u.farError) * k * (q.src.lsFar || 1) <= 1) {
        q.gone = true;
        S.count.skipped++;
        continue;
      }
      while (q.first + 1 < u.levels.length && u.levels[q.first + 1].error * kk <= 1) q.first++;
      let f0 = q.first;
      if (kk !== k) while (f0 + 1 < u.levels.length && u.levels[f0 + 1].error * k <= 1) f0++;
      if (
        f0 &&
        f0 === u.levels.length - 1 &&
        u.far === 'base' &&
        q.src.kind !== 'levels' &&
        u.levels[f0].indices.length < q.replaced.length * 1.1
      ) {
        q.gone = q.weak = true;
        S.count.skipped++;
        continue;
      }
      if (q.first) {
        S.count.thinned++;
        q.thinned = true;
      }
    }
  }
  const live = recs.flatMap((b) => b.reqs.filter((q) => !q.gone));
  fitStored(live);
  for (const G of groups.values())
    for (const q of G.reqs)
      if (q.weak && G.reqs.some((o) => !o.gone && !o.weak && canShare(o, q))) {
        q.gone = false;
        S.count.skipped--;
        live.push(q);
      }
  assignBlocks(live.filter((q) => !q.gone));
  for (const b of recs) {
    b.reqs = b.reqs.filter((q) => !q.gone);
    if (!b.reqs.length) continue;
    try {
      attach(b);
    } catch (e) {
      warn(`${b.R.X.d.id}: dense geometry skipped`, e);
      for (const q of b.reqs) if (q.block.host === b) q.block.host = null;
    }
  }
  packStore();
  for (const G of groups.values()) if (G.u) G.u.meshes = null;
}
const hasPin = (q) =>
  !!(
    q.src.pin ||
    q.src.displace?.pin ||
    q.opt.each?.some((e) => e.d?.pin) ||
    rawLevels(q.src).some((l) => l?.pinned || l?.mesh?.pinned)
  );
/*                                                                                 */
function posesOf(G) {
  const out = [],
    n = G.lead.cage.n,
    Q = G.reqs.slice(0, 4);
  for (const q of Q) {
    const at = q.b.C.at,
      ref = q.cage.ref,
      S = smpOf(q.plan);
    if (ref.length !== n) continue;
    const st = Math.max(1, Math.ceil((S.length * Q.length) / 16));
    for (let j = 0; j < S.length; j += st) {
      const A = S[j].P,
        P = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const g = at[ref[i]] * 3;
        P[i * 3] = A[g];
        P[i * 3 + 1] = A[g + 1];
        P[i * 3 + 2] = A[g + 2];
      }
      out.push(P);
    }
  }
  return out;
}
/*                                                                      */
function metaOf(q) {
  let out = null;
  for (const s of q.members) {
    const l = rawLevels(s)[0];
    for (const m of [l?.model?.meta, l?.mesh?.meta, l?.meta, s.meta]) if (isObj(m)) out = { ...out, ...m };
  }
  return out;
}
/*                                                                          */
const canShare = (a, b) =>
  opt('share') !== false &&
  a.shots.length > 0 &&
  b.shots.length > 0 &&
  !a.shots.some((s) => b.shots.includes(s)) &&
  (a.R.asset === b.R.asset || (a.slots.length < 1024 && a.cage.n < 4e6));
/*                                                                  */
function blocksOf(L) {
  const A = [];
  for (const q of L) {
    let k = A.find((x) => x.users.every((o) => canShare(o, q)));
    if (!k) A.push((k = { users: [], first: q.first || 0 }));
    k.users.push(q);
    k.first = Math.min(k.first, q.first || 0);
  }
  return A;
}
/* 
                                                                                                                
                                                                                                        
 */
function fitStored(live) {
  const teams = {};
  for (const q of live) (teams[q.team] ||= []).push(q);
  for (const [team, L] of Object.entries(teams)) {
    const top = roomOf(team);
    if (!top) continue;
    const by = new Map();
    for (const q of L) {
      if (!by.has(q.G)) by.set(q.G, []);
      by.get(q.G).push(q);
    }
    const B = [];
    let near = Infinity;
    for (const [G, Q] of by)
      for (const k of blocksOf(Q)) {
        k.q = k.users.reduce((a, q) => (q.px < a.px ? q : a));
        k.u = G.u;
        near = Math.min(near, k.q.px);
        let l = k.u.levels.length - 1;
        if (k.u.far === 'base' && k.q.src.kind !== 'levels')
          while (l > k.first && k.u.levels[l].indices.length < k.q.replaced.length * 1.2) l--;
        k.last = l;
        B.push(k);
      }
    let total = B.reduce((s, k) => s + sizeOf(k.u, k.first), 0);
    const before = total;
    if (total <= top) continue;
    const loss = (k) => {
      const u = k.u,
        end = k.first >= k.last;
      if (end && u.far === 'last') return Infinity;
      const e = end ? u.farError : u.levels[k.first + 1].error,
        seen = Math.min(8, Math.max(0.5, e * scaleOf(k.q, 1)));
      if (k.q.glove && V3 && grown(team) > 1) return 1e9 * (1 + seen);
      return (near / Math.max(k.q.px, 1e-6)) ** 3 * Math.sqrt(seen) * (end ? 3 : 1);
    };
    while (total > top) {
      let best = null,
        bl = Infinity;
      for (const k of B) {
        if (k.gone) continue;
        const v = loss(k);
        if (v < bl) {
          bl = v;
          best = k;
        }
      }
      if (!best) break;
      if (best.first < best.last) {
        total -= best.u.levels[best.first].indices.length / 3;
        best.first++;
        for (const q of best.users) q.first = Math.max(q.first, best.first);
      } else {
        total -= sizeOf(best.u, best.first);
        best.gone = true;
        for (const q of best.users) q.gone = true;
      }
      S.count.trimmed++;
    }
    warn(
      `${team}: ${Math.round(before)} stored triangles over the film trimmed to ${Math.round(total)}${S.other[team] ? ` beside ${Math.round(S.other[team])} of other parts` : ''}`,
    );
  }
}
function assignBlocks(live) {
  const by = new Map();
  for (const q of live.slice().sort((a, b) => a.first - b.first)) {
    if (!by.has(q.G)) by.set(q.G, []);
    by.get(q.G).push(q);
  }
  for (const [G, Q] of by)
    for (const { users, first } of blocksOf(Q)) {
      if (users.every((q) => q.weak)) {
        for (const q of users) {
          q.gone = true;
          S.count.skipped++;
        }
        continue;
      }
      const k = {
        G,
        u: G.u,
        first,
        users,
        host: null,
        lead: users[0],
        mixed: users.some((q) => q.R.asset !== users[0].R.asset),
      };
      S.blocks.push(k);
      S.count.sharedBlocks += users.length - 1;
      for (const q of users) {
        q.block = k;
        if (q.first > first) {
          q.first = first;
          if (q.thinned) S.count.thinned--;
        }
      }
      k.p = packUnit(k.u, first);
      k.stored = sizeOf(k.u, first);
    }
}

const R2D = 180 / Math.PI;
const turnOf = (tr) => Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * R2D;
const between = (a, b, c) => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]],
    d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
  return Math.acos(Math.max(-1, Math.min(1, d))) * R2D;
};
function driveFn(dr, R, plan, part, quiet) {
  if (Array.isArray(dr)) {
    const fs = dr.map((q) => driveFn(q, R, plan, part)).filter(Boolean);
    return fs.length ? (t, st, p) => Math.max(...fs.map((f) => f(t, st, p))) : null;
  }
  const ctx = { id: R.X.host, who: whoOf(R.X.host), shot: null, part: part?.name, piece: part?.piece };
  const call = (f, t, st) => {
    ctx.shot = st.f.shot.id;
    ctx.time = st.f.t;
    return +f(t, ctx) || 0;
  };
  if (typeof dr === 'function') return (t, st) => call(dr, t, st);
  if (typeof dr === 'number') return () => dr;
  const lo = dr.from,
    hi = dr.to,
    ramp = (x, a, b) => {
      a = lo ?? a;
      b = hi ?? b;
      return b === a ? (x >= a ? 1 : 0) : Math.min(1, Math.max(0, (x - a) / (b - a)));
    };
  if (typeof dr.value === 'function')
    return (t, st) => {
      const x = call(dr.value, t, st);
      return lo != null || hi != null ? ramp(x, 0, 1) : x;
    };
  if (typeof dr.value === 'number') return () => dr.value;
  const host = plan.host,
    body = bodyOf(host);
  const bone = dr.bone ?? dr.joint;
  if (dr.shape != null) {
    const k = R.sk ? (typeof dr.shape === 'number' ? dr.shape : R.sk.sIndex.get(dr.shape)) : undefined;
    if (k !== undefined && k < R.sk.shapes.length) return (t, st, prev) => ramp((prev ? R.b : R.a).w[k], 0, 1);
    const nm = String(dr.shape);
    if (/squeez|press|squash|strain|crush|compress/i.test(nm)) return squeeze(R, host, ramp, lo, hi);
    const f = limb(nm, R, host, body, part);
    if (f) return (t) => ramp(f(t), 20, 90);
    if (!quiet) warn(`${R.X.host}: no shape ${dr.shape} on this deformer; drive held at 1`);
    return null;
  }
  if (dr.squeeze || dr.press || dr.temp || dr.squash) return squeeze(R, host, ramp, lo, hi);
  if (bone != null) {
    const k = R.sk ? (typeof bone === 'number' ? bone : R.sk.names.indexOf(bone)) : -1;
    if (k >= 0 && k < R.sk.nb) {
      const bones = Array.isArray(R.r.bones) ? R.r.bones : [],
        pb = bones[k]?.parent;
      let p = typeof pb === 'string' ? R.sk.names.indexOf(pb) : typeof pb === 'number' ? pb : -1;
      if (dr.relative != null || dr.parent != null) p = R.sk.names.indexOf(dr.relative ?? dr.parent);
      return (t, st, prev) => {
        const M = (prev ? R.b : R.a).M,
          o = k * 12;
        let tr = 0;
        if (p >= 0 && p < R.sk.nb) {
          const q = p * 12;
          for (let c = 0; c < 3; c++) {
            const la =
              Math.hypot(M[o + c], M[o + 4 + c], M[o + 8 + c]) * Math.hypot(M[q + c], M[q + 4 + c], M[q + 8 + c]) || 1;
            tr += (M[o + c] * M[q + c] + M[o + 4 + c] * M[q + 4 + c] + M[o + 8 + c] * M[q + 8 + c]) / la;
          }
        } else for (let c = 0; c < 3; c++) tr += M[o + c * 5] / (Math.hypot(M[o + c], M[o + 4 + c], M[o + 8 + c]) || 1);
        return ramp(turnOf(tr), 20, 90);
      };
    }
    const gi = R.I.groups.indexOf(bone);
    if (gi >= 0) {
      const ref = Math.max(0, R.I.groups.indexOf(dr.relative ?? dr.parent ?? R.G.group));
      return (t, st) => {
        const G = st.grp[R.I.index],
          a = G[ref],
          b = G[gi];
        let tr = 0;
        for (let c = 0; c < 3; c++) {
          const la =
            Math.hypot(a[c * 4], a[c * 4 + 1], a[c * 4 + 2]) * Math.hypot(b[c * 4], b[c * 4 + 1], b[c * 4 + 2]) || 1;
          tr += (a[c * 4] * b[c * 4] + a[c * 4 + 1] * b[c * 4 + 1] + a[c * 4 + 2] * b[c * 4 + 2]) / la;
        }
        return ramp(turnOf(tr), 20, 90);
      };
    }
    const f = limb(bone, R, host, body, part);
    if (f) return (t) => ramp(f(t), 20, 90);
    warn(`${R.X.host}: no bone or group ${bone} on this deformer; drive held at 1`);
    return null;
  }
  warn(`${R.X.host}: unknown drive`);
  return null;
}
/*                                                                                                      */
function squeeze(R, host, ramp, lo, hi) {
  const soft = host && (globalThis.__soft?.[host.sid] || host.C.built?.soft);
  const own = R.cache ? !!R.cache.temps : R.mode === 'live';
  const bag =
    typeof soft?.bag === 'function'
      ? (t) => {
          const b = soft.bag(t);
          return b ? ramp(Math.max(b.squeeze || 0, b.squash || 0), 0, 0.3) : 0;
        }
      : null;
  if (bag && !own) return bag;
  return (t, st, prev) => {
    const a = prev ? R.b : R.a,
      C = R.cache;
    let v = a.temp || 0;
    if (C) {
      v = R.h.soft.temp || 0;
      const T = C.temps;
      if (prev && T && !C.still) {
        const i = a.ra ?? a.b,
          j = a.rb ?? a.c,
          w = a.rt ?? a.t;
        if (i < T.length && j < T.length) v = T[i] + (T[j] - T[i]) * w;
      }
    }
    return ramp(v, 0, 360);
  };
}
function sideOf(s) {
  s = String(s || '');
  return /(^|[_.\- ])(l|left)($|[_.\- ])|left|L($|[_.\-\d])/.test(s)
    ? 'L'
    : /(^|[_.\- ])(r|right)($|[_.\- ])|right|R($|[_.\-\d])/.test(s)
      ? 'R'
      : null;
}
/*                                                        */
function limb(name, R, host, body, part) {
  const crew = host?.C.crew,
    who = whoOf(R.X.host);
  if (!who || (!crew?.joints && !body)) return null;
  const s = String(name),
    side = sideOf(s) || sideOf(part?.piece) || sideOf(part?.name) || sideOf(R.X.host);
  if (!side) return null;
  const i = side === 'L' ? 0 : 1,
    n = s.toLowerCase();
  let kind = /elbow|fore|farm|lower.?arm|^(l|r|left|right)?[_.\- ]?(arm|sleeve)/.test(n)
    ? 'elbow'
    : /knee|shin|calf|lower.?leg|^(l|r|left|right)?[_.\- ]?leg/.test(n)
      ? 'knee'
      : /shoulder|uarm|upper.?arm/.test(n)
        ? 'shoulder'
        : /hip|thigh|upper.?leg/.test(n)
          ? 'hip'
          : /wrist|hand/.test(n)
            ? 'wrist'
            : /ankle|foot/.test(n)
              ? 'ankle'
              : null;
  const own = String(part?.piece || part?.name || '').toLowerCase();
  if (!sideOf(s) && ((!kind && /bend|joint|limb|flex|auto|self/.test(n)) || kind === 'elbow' || kind === 'knee'))
    kind = /leg|thigh|knee/.test(own) ? 'knee' : /arm|sleeve|elbow/.test(own) ? 'elbow' : kind;
  if (!kind && sideOf(s)) kind = /arm/.test(n) ? 'elbow' : /leg/.test(n) ? 'knee' : null;
  if (!kind) return null;
  const P = (t) => {
    try {
      return body?.state?.(t)?.P || null;
    } catch {
      return null;
    }
  };
  const P0 = typeof body?.state === 'function' ? P(0) : null;
  if (P0?.arm?.[i] && P0?.leg?.[i]) {
    if (kind === 'elbow' && typeof P0.arm[i].bend === 'number') return (t) => (P(t)?.arm[i].bend || 0) * R2D;
    if (kind === 'knee' && typeof P0.leg[i].bend === 'number') return (t) => (P(t)?.leg[i].bend || 0) * R2D;
    if (kind === 'wrist' && typeof P0.arm[i].wrist?.flex === 'number')
      return (t) => {
        const w = P(t)?.arm[i].wrist;
        return w ? Math.hypot(w.flex || 0, w.dev || 0) : 0;
      };
  }
  if (!crew?.joints) return null;
  const J = (t) => crew.joints(t, who);
  if (kind === 'elbow')
    return (t) => {
      const j = J(t);
      return j?.['elbow' + side] ? between(j['shoulder' + side], j['elbow' + side], j['hand' + side]) : 0;
    };
  if (kind === 'knee')
    return (t) => {
      const j = J(t);
      return j?.['knee' + side] ? between(j['hip' + side], j['knee' + side], j['foot' + side]) : 0;
    };
  if (kind === 'shoulder')
    return (t) => {
      const j = J(t);
      return j?.['elbow' + side] && j.pelvis ? 180 - between(j.pelvis, j['shoulder' + side], j['elbow' + side]) : 0;
    };
  if (kind === 'hip')
    return (t) => {
      const j = J(t);
      return j?.['knee' + side] && j.chest ? between(j.chest, j['hip' + side], j['knee' + side]) : 0;
    };
  if (kind === 'ankle' && P0?.B?.['foot' + side]) {
    const rel = (t) => {
      const B = P(t)?.B;
      if (!B) return [0, 0, 0, 1];
      const a = B['shin' + side].q,
        b = B['foot' + side].q,
        x = -a[0],
        y = -a[1],
        z = -a[2],
        w = a[3];
      return [
        w * b[0] + x * b[3] + y * b[2] - z * b[1],
        w * b[1] - x * b[2] + y * b[3] + z * b[0],
        w * b[2] + x * b[1] - y * b[0] + z * b[3],
        w * b[3] - x * b[0] - y * b[1] - z * b[2],
      ];
    };
    const q0 = rel(0);
    return (t) => {
      const q = rel(t);
      return 2 * Math.acos(Math.min(1, Math.abs(q[0] * q0[0] + q[1] * q0[1] + q[2] * q0[2] + q[3] * q0[3]))) * R2D;
    };
  }
  return null;
}

function driveFor(q, L) {
  const s = q.members[Math.min(L.slot || 0, q.members.length - 1)] || q.src;
  if (s.kind === 'displace' || s.displace) return driveIn({ d: s.displace, drive: s.drive }, L.li) || L.drive;
  if (L.li < 0) return s.drive || L.drive;
  for (const l of rawLevels(s)) {
    const m = readMesh(l, s.drive);
    if (m?.layers?.[L.li]) return m.layers[L.li].drive;
  }
  return L.drive;
}
function attach(b) {
  const { R, C, plan } = b,
    h = R.h,
    G = R.G,
    n0 = h.nV,
    g = R.asset.g;
  const partOf = new Map(R.model.parts.map((p, i) => [g.byId.get(p.id ?? i) ?? i, p]));
  const shots = b.shots.length ? b.shots : [...R.X.on];
  let nf = 0;
  for (const q of b.reqs)
    if (!q.block.host) {
      q.block.host = b;
      q.block.off = nf;
      nf += q.block.p.n;
    }
  const n1 = n0 + nf,
    ab = new ArrayBuffer(Math.max(1, n1) * ATTR * 4),
    au = new Uint32Array(ab),
    af = new Float32Array(ab),
    rest = new Float32Array(n1 * 3),
    owner = new Uint32Array(n1);
  au.set(h.au.subarray(0, n0 * ATTR));
  rest.set(h.soft.rest.subarray(0, n0 * 3));
  for (let i = 0; i < n0; i++) owner[i] = R.C.owner[i];
  const weld = G.weld || Int32Array.from({ length: G.n }, (_, i) => i),
    wn = G.wn || G.n,
    rep = G.wsrc || Int32Array.from({ length: G.n }, (_, i) => i);
  const used = new Uint8Array(wn);
  let nmap = 0;
  for (const q of b.reqs) {
    const p = q.block.p,
      ref = q.cage.ref;
    q.map0 = nmap;
    nmap += ref.length + q.slots.length;
    for (let i = 0; i < p.n * 3; i++) used[weld[C.at[ref[p.tri[i]]]]] = 1;
  }
  const GI = G.idx,
    need = used.slice();
  for (let t = 0; t < GI.length; t += 3) {
    const a = weld[GI[t]],
      c = weld[GI[t + 1]],
      d = weld[GI[t + 2]];
    if (used[a] || used[c] || used[d]) need[a] = need[c] = need[d] = 1;
  }
  const pid = new Int32Array(wn).fill(-1),
    pts = [];
  for (let w = 0; w < wn; w++)
    if (need[w]) {
      pid[w] = pts.length;
      pts.push(w);
    }
  const np = pts.length,
    cnt = new Uint32Array(np + 1),
    acc = new Float32Array(np * 3),
    RP = G.rest;
  const live = (a, c, d) => a !== c && c !== d && a !== d;
  for (let t = 0; t < GI.length; t += 3) {
    const a = weld[GI[t]],
      c = weld[GI[t + 1]],
      d = weld[GI[t + 2]];
    if (!live(a, c, d)) continue;
    const A = GI[t] * 3,
      B = GI[t + 1] * 3,
      D = GI[t + 2] * 3,
      ux = RP[B] - RP[A],
      uy = RP[B + 1] - RP[A + 1],
      uz = RP[B + 2] - RP[A + 2],
      vx = RP[D] - RP[A],
      vy = RP[D + 1] - RP[A + 1],
      vz = RP[D + 2] - RP[A + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const w of [a, c, d])
      if (used[w]) {
        const q = pid[w];
        cnt[q + 1]++;
        acc[q * 3] += x;
        acc[q * 3 + 1] += y;
        acc[q * 3 + 2] += z;
      }
  }
  for (let i = 0; i < np; i++) cnt[i + 1] += cnt[i];
  const adj0 = np * 8,
    cv0 = adj0 + cnt[np] * 2,
    mv0 = cv0 + n0 * 4;
  const sb = new ArrayBuffer((mv0 + nmap) * 4 + 16),
    SU = new Uint32Array(sb),
    SF = new Float32Array(sb),
    fill = cnt.slice(0, np);
  for (let t = 0; t < GI.length; t += 3) {
    const w3 = [weld[GI[t]], weld[GI[t + 1]], weld[GI[t + 2]]];
    if (!live(w3[0], w3[1], w3[2])) continue;
    for (let k = 0; k < 3; k++)
      if (used[w3[k]]) {
        const o = adj0 + fill[pid[w3[k]]]++ * 2;
        SU[o] = pid[w3[(k + 1) % 3]];
        SU[o + 1] = pid[w3[(k + 2) % 3]];
      }
  }
  for (let i = 0; i < np; i++) {
    const o = i * 8,
      g0 = rep[pts[i]];
    SF[o] = RP[g0 * 3];
    SF[o + 1] = RP[g0 * 3 + 1];
    SF[o + 2] = RP[g0 * 3 + 2];
    SU[o + 3] = oct(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]);
    SU[o + 4] = g0;
    SU[o + 5] = adj0 + cnt[i] * 2;
    SU[o + 6] = cnt[i + 1] - cnt[i];
  }
  const CN = C.whole.normals;
  for (let i = 0; i < n0; i++) {
    const o = cv0 + i * 4,
      g0 = C.at[i];
    SU[o] = Math.max(0, pid[weld[g0]]);
    SU[o + 1] = g0;
    SU[o + 2] = oct(CN[i * 3], CN[i * 3 + 1], CN[i * 3 + 2]);
  }
  const anyOf = new Map();
  for (let i = 0; i < n0; i++) if (!anyOf.has(owner[i])) anyOf.set(owner[i], i);
  const chans = [],
    units = [];
  let groups = 0,
    reach = 0;
  for (const q of b.reqs) {
    const k = q.block,
      p = k.p,
      ref = q.cage.ref,
      mine = k.host === b,
      skip = q.first - k.first;
    SU.set(ref, mv0 + q.map0);
    q.slots.forEach((o, i) => (SU[mv0 + q.map0 + ref.length + i] = anyOf.get(o) ?? ref[0] ?? 0));
    reach = Math.max(reach, p.reach);
    if (mine)
      for (let i = 0; i < p.n; i++) {
        const v = n0 + k.off + i,
          a = ref[p.tri[i * 3]],
          c = ref[p.tri[i * 3 + 1]],
          d = ref[p.tri[i * 3 + 2]];
        const m =
          p.bary[i * 3 + 1] > p.bary[i * 3]
            ? p.bary[i * 3 + 2] > p.bary[i * 3 + 1]
              ? d
              : c
            : p.bary[i * 3 + 2] > p.bary[i * 3]
              ? d
              : a;
        const own = q.slots[p.owner[i]] ?? q.slots[0],
          src = owner[m] === own ? m : (anyOf.get(own) ?? m),
          o = v * ATTR;
        af[o] = p.uvs[i * 2];
        af[o + 1] = p.uvs[i * 2 + 1];
        af[o + 2] = p.edges[i];
        au[o + 3] = au[o + 7] = oct(p.normals[i * 3], p.normals[i * 3 + 1], p.normals[i * 3 + 2]);
        au[o + 4] = own;
        au[o + 5] = h.au[src * ATTR + 5];
        au[o + 6] = aoq(p.ao[i], 0);
        owner[v] = own;
        rest[v * 3] = p.positions[i * 3];
        rest[v * 3 + 1] = p.positions[i * 3 + 1];
        rest[v * 3 + 2] = p.positions[i * 3 + 2];
      }
    const ch0 = chans.length;
    for (const L of p.driven) {
      const dr = driveFor(q, L),
        part = partOf.get(q.slots[L.slot || 0] ?? q.slots[0]);
      const f = L.guessed && R.sk ? null : driveFn(dr, R, plan, part, L.guessed);
      chans.push({ f: f || (L.guessed ? () => 0 : null), min: L.min, max: dr?.max ?? 1 });
    }
    if (!k.probe) {
      const uniq = [...new Set(p.tri)],
        st = Math.max(1, Math.floor(uniq.length / 48));
      k.probe = uniq.filter((_, i) => i % st === 0);
    }
    const idx = p.levels.slice(skip),
      errors = p.errors.slice(skip).map((e, i) => (i ? e : 0)),
      needL = p.need.slice(skip);
    groups += Math.ceil(needL[0] / 64);
    const u = {
      block: k,
      idx,
      errors,
      need: needL,
      ch0,
      map0: mv0 + q.map0,
      own0: k.mixed ? mv0 + q.map0 + ref.length + 1 : 0,
      K: p.K,
      pad: p.reach,
      name: q.name,
      team: q.team,
      src: bare(q.src),
      far: q.u.far,
      farError: q.u.farError,
      replaced: q.replaced,
      probe: Int32Array.from(k.probe, (v) => C.at[ref[v]]),
    };
    u.opt = { bias: q.src.bias || 1, farError: u.farError, scale: 1 };
    if (q.src.dq)
      try {
        u.dqpx = {};
        const sm = smpOf(plan);
        for (const id of shots)
          u.dqpx[id] = closest(
            sm.filter((s) => s.v.shot === id && !s.v.extra),
            q.vs,
          );
      } catch {}
    u.farIdx = u.far === 'none' ? new Uint32Array(0) : u.replaced;
    u.shadow = q.src.shadow || 'coarse';
    if (q.held) {
      u.held = {};
      u.lens = {};
      for (const sid in q.held) {
        const [p, ty] = q.held[sid];
        u.held[sid] = isFinite(p) ? 1 / (Math.max(p, 1e-6) * MARGIN) / (SHARED.shotError?.(sid) || 1) : 0;
        u.lens[sid] = ty;
      }
      u.hold = true;
    }
    const first = k.lead === q;
    const ms = q.G.paid ? 0 : Math.round(q.u.ms);
    q.G.paid = true;
    u.rec = report({
      team: u.team,
      name: u.name,
      kind: q.src.kind,
      half: 'soft',
      stored: first ? k.stored : 0,
      bytes: first ? p.n * (32 + 108 + p.K * 12) + k.stored * 12 : 0,
      ms,
      levels: idx.length,
      at: [0, 0, 0, 0],
      errors: errors.map((e) => +e.toFixed(6)),
      farError: isFinite(u.farError) ? +u.farError.toFixed(6) : null,
      base: u.replaced.length / 3,
      shot: shots.length === 1 ? shots[0] : shots,
      tris: idx.map((L) => L.length / 3),
      ...(skip + k.first ? { dropped: skip + k.first } : {}),
      ...(first ? {} : { shared: true }),
      ...(u.hold ? { hold: true } : {}),
      ...(belowOf(q.src) ? { below: belowOf(q.src) } : {}),
    });
    const meta = V3 ? metaOf(q) : null;
    if (meta) {
      u.meta = u.rec.meta = meta;
      if (
        meta.contact &&
        !R.I.model?.meta?.contact &&
        isObj(R.I.spec) &&
        !R.I.spec.contact &&
        Object.isExtensible(R.I.spec)
      )
        try {
          R.I.spec.contact = meta.contact;
        } catch {}
    }
    units.push(u);
  }
  const key = (a, c) => a * 67108864 + c;
  const goneMap = new Map();
  for (const u of units)
    for (let t = 0; t < u.replaced.length; t += 3) {
      const k = key(u.replaced[t], u.replaced[t + 1]);
      let L = goneMap.get(k);
      if (!L) goneMap.set(k, (L = []));
      L.push(u.replaced[t + 2]);
    }
  const keep = [],
    BI = C.whole.indices;
  for (let t = 0; t < BI.length; t += 3) {
    const L = goneMap.get(key(BI[t], BI[t + 1]));
    if (L) {
      const j = L.indexOf(BI[t + 2]);
      if (j >= 0) {
        L.splice(j, 1);
        continue;
      }
    }
    keep.push(BI[t], BI[t + 1], BI[t + 2]);
  }
  const fixed = Uint32Array.from(keep);
  let cap = fixed.length,
    scap = fixed.length;
  for (const u of units) {
    const mx = Math.max(u.replaced.length, ...u.idx.map((L) => L.length));
    cap += mx;
    scap +=
      u.shadow === 'same'
        ? mx
        : u.shadow === 'base'
          ? Math.max(u.replaced.length, u.idx[u.idx.length - 1].length)
          : Math.max(u.replaced.length, ...u.idx.slice(Math.min(1, u.idx.length - 1)).map((L) => L.length));
  }
  cap = Math.max(cap, BI.length);
  const idx = new Uint32Array(cap + scap);
  idx.set(BI, 0);
  idx.set(BI, cap);
  const r = (b.r = {
    R,
    h,
    n0,
    n1,
    nf,
    np,
    units,
    fixed,
    cap,
    scap,
    SU,
    lay: { cv0 },
    chans,
    groups,
    reach,
    baseIdx: Uint32Array.from(BI),
    cache: R.lodCache,
    dirty: true,
    sig: '',
    ssig: '',
    work: 0,
    active: 0,
  });
  R.lodCache = null;
  if (r.cache && R.cache?.pt && R.cache.np > 0 && opt('free') !== false && !R.cache.fill) {
    const C = R.cache,
      K = r.cache,
      map = new Int32Array(C.pt.length).fill(-1),
      src = [],
      at = new Map();
    for (const u of units)
      for (const i of u.probe) {
        const k = C.pt[i];
        let j = at.get(k);
        if (j === undefined) {
          at.set(k, (j = src.length));
          src.push(k);
        }
        map[i] = j;
      }
    const m = src.length,
      nf = Math.floor(K.length / (C.np * 2)),
      out = new Uint32Array(Math.max(2, nf * m * 2));
    for (let f = 0, o = 0; f < nf; f++)
      for (let j = 0; j < m; j++) {
        const q = (f * C.np + src[j]) * 2;
        out[o++] = K[q];
        out[o++] = K[q + 1];
      }
    r.cache = out;
    r.slim = { pt: map, np: m };
  }
  Object.assign(h, {
    nV: n1,
    cap: n1,
    au,
    af,
    pos: rest,
    idx,
    indexCount: BI.length,
    lodShadow: { first: 0, count: BI.length },
  });
  h.soft.rest = rest;
  R.C.owner = owner;
  const show = R.show;
  R.show = (p, I, e, draw, st, pst) => {
    const ok = show(p, I, e, draw, st, pst);
    if (ok) {
      r.st = st;
      r.pst = pst;
    }
    return ok;
  };
  S.recs.push(r);
}
/*                                                    */
function packStore() {
  const B = S.blocks.filter((k) => k.host?.r);
  let nf = 0,
    nx = 0;
  for (const k of B) {
    k.f0 = nf;
    nf += k.p.n;
    k.x0 = nx;
    nx += k.p.n * k.p.K * 3;
  }
  const xv0 = nf * 8,
    buf = new ArrayBuffer((xv0 + nx) * 4 + 16),
    U = new Uint32Array(buf),
    F = new Float32Array(buf);
  for (const k of B) {
    const p = k.p;
    for (let i = 0; i < p.n; i++) {
      const o = (k.f0 + i) * 8;
      let wb = Math.round(Math.min(1, Math.max(0, p.bary[i * 3 + 1])) * 65535),
        wc = Math.round(Math.min(1, Math.max(0, p.bary[i * 3 + 2])) * 65535);
      if (wb + wc > 65535) wc = 65535 - wb;
      U[o] = k.mixed ? (p.tri[i * 3] | (p.owner[i] << 22)) >>> 0 : p.tri[i * 3];
      U[o + 1] = p.tri[i * 3 + 1];
      U[o + 2] = p.tri[i * 3 + 2];
      U[o + 3] = (wb | (wc << 16)) >>> 0;
      F[o + 4] = p.off[i * 3];
      F[o + 5] = p.off[i * 3 + 1];
      F[o + 6] = p.off[i * 3 + 2];
      U[o + 7] = oct(p.normals0[i * 3], p.normals0[i * 3 + 1], p.normals0[i * 3 + 2]);
      for (let c = 0; c < p.K; c++) {
        const L = p.driven[c],
          e = xv0 + k.x0 + (i * p.K + c) * 3;
        U[e] = half2(L.off[i * 3], L.off[i * 3 + 1]);
        U[e + 1] = half2(L.off[i * 3 + 2], L.dn[i * 3]);
        U[e + 2] = half2(L.dn[i * 3 + 1], L.dn[i * 3 + 2]);
      }
    }
    globalThis.__mf?.(
      p.positions,
      p.normals,
      p.normals0,
      p.off,
      p.tri,
      p.bary,
      p.uvs,
      p.edges,
      p.ao,
      p.owner,
      ...p.driven.flatMap((L) => [L.off, L.dn]),
    );
    k.n = p.n;
    k.p = null;
    k.users = k.users.length;
    k.G = null;
    k.u = null;
    k.lead = null;
  }
  S.blocks = B;
  S.store = { U, xv0, bytes: buf.byteLength, n: nf };
}

function gpuOf(device) {
  if (S.gpu) return S.gpu;
  const mod = device.createShaderModule({ code: CODE, label: 'lod soft' });
  const ro = (b) => ({ binding: b, visibility: 4, buffer: { type: 'read-only-storage' } }),
    rw = (b) => ({ binding: b, visibility: 4, buffer: { type: 'storage' } });
  const L = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: 4, buffer: {} }, ro(1), ro(2), ro(3), rw(4), rw(5), rw(6), rw(7), ro(8)],
  });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [L] });
  const mk = (e) =>
    device.createComputePipeline({ label: 'lod soft ' + e, layout: pl, compute: { module: mod, entryPoint: e } });
  return (S.gpu = { device, L, cage: mk('cage'), fine: mk('fine') });
}
const gbuf = (device, label, size, usage) => {
  const b = device.createBuffer({
    label: 'lod soft ' + label,
    size: Math.max(256, Math.ceil(size / 16) * 16),
    usage: usage | GPUBufferUsage.COPY_DST,
  });
  (S.owned ||= []).push(b);
  return b;
};
function uploadShared(sc, device) {
  gpuOf(device);
  if (!S.store.b) {
    S.store.b = gbuf(device, 'binding', S.store.bytes, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(S.store.b, 0, S.store.U);
    globalThis.__mf?.(S.store.U);
    S.store.U = null;
  }
  for (const k of S.blocks) {
    k.v0 = k.host.r.h.v0 + k.host.r.n0 + k.off;
    k.by = null;
  }
}
function upload(r, sc, device) {
  const g = gpuOf(device),
    BU = GPUBufferUsage,
    Q = device.queue,
    h = r.h;
  if (!r.sb) {
    r.sb = gbuf(device, 'cage table', r.SU.byteLength, BU.STORAGE);
    Q.writeBuffer(r.sb, 0, r.SU);
    r.bytes = r.SU.byteLength;
    globalThis.__mf?.(r.SU);
    r.SU = null;
    r.cb = gbuf(device, 'cage', r.np * 32, BU.STORAGE);
    r.ub = gbuf(device, 'params', 48, BU.UNIFORM);
    r.w0 = Math.ceil((r.chans.length * 2) / 4) * 4;
    const db = new ArrayBuffer((r.w0 + r.groups * 8 + 8) * 4);
    r.DU = new Uint32Array(db);
    r.DF = new Float32Array(db);
    r.db = gbuf(device, 'work', db.byteLength, BU.STORAGE);
    r.U = new Uint32Array(12);
  }
  r.U.set([r.np, r.R.G.n, sc.defBase, 0, r.lay.cv0, 0, S.store.xv0, r.w0, 0, 0, h.v0, 0]);
  r.bg = device.createBindGroup({
    layout: g.L,
    entries: [r.ub, r.sb, r.db, r.R.wb, r.cb, sc.bs[0], sc.bs[1], sc.prev, S.store.b].map((b, binding) => ({
      binding,
      resource: { buffer: b },
    })),
  });
  r.sc = sc;
  r.sig = r.ssig = r.wsig = '';
  r.dirty = true;
  r.work = 0;
  const abs = (A, o = h.v0) => {
    const Y = new Uint32Array(A.length);
    for (let i = 0; i < A.length; i++) Y[i] = A[i] + o;
    return Y;
  };
  r.gFixed = abs(r.fixed);
  for (const u of r.units) {
    u.g = u.idx.map((L) => abs(L, u.block.v0));
    u.gFar = abs(u.farIdx);
    u.gBase = u.farIdx === u.replaced ? u.gFar : abs(u.replaced);
  }
  r.out = new Uint32Array(Math.max(r.cap, r.scap));
  h.lodShadow.first = h.i0;
  h.lodShadow.count = h.indexCount;
}
function fail(r, e) {
  warn(`${r.R.X.d.id}: dense geometry off`, e);
  r.dead = true;
  const h = r.h,
    sc = r.sc || LOD.scene,
    dev = S.gpu?.device || LOD.device || S.ctx.device;
  try {
    if (sc && h.committed) {
      dev.queue.writeBuffer(
        sc.bs[2],
        h.i0 * 4,
        Uint32Array.from(r.baseIdx, (v) => v + h.v0),
      );
      h.indexCount = r.baseIdx.length;
      h.lodShadow.first = h.i0;
      h.lodShadow.count = h.indexCount;
    }
  } catch {}
  for (const u of r.units) {
    u.rec.drawn = 0;
    u.rec.level = -1;
  }
  tag(r, null);
}
function run(enc) {
  const g = S.gpu;
  if (!g) return;
  const L = S.recs.filter((r) => r.dirty && r.work > 0 && r.bg && !r.dead && r.h.visible && r.R.key !== '');
  if (!L.length) return;
  const Q = g.device.queue;
  for (const r of L) {
    r.dirty = false;
    r.U[9] = r.work;
    Q.writeBuffer(r.ub, 0, r.U);
    Q.writeBuffer(r.db, 0, r.DU, 0, r.w0 + r.work * 8);
    for (const u of r.units) u.block.by = r;
  }
  const p = enc.beginComputePass({ label: 'lod soft' });
  const go = (n) => p.dispatchWorkgroups(Math.min(n, 65535), Math.ceil(n / 65535));
  p.setPipeline(g.cage);
  for (const r of L) {
    p.setBindGroup(0, r.bg);
    go(Math.ceil(r.np / 64));
  }
  p.setPipeline(g.fine);
  for (const r of L) {
    p.setBindGroup(0, r.bg);
    go(r.work);
  }
  p.end();
}

const sn = (v) => Math.max(-1, ((v << 16) >> 16) / 32767);
const __pair = [0, 0];
function cagePoint(r, i, o) {
  const R = r.R,
    G = R.G;
  if (R.mode === 'bake' && r.cache) {
    const C = R.cache,
      M = r.slim || C,
      k = M.pt[i],
      P2 = C.T ? C.T.pair(R.a.b, R.a.c, __pair) : null,
      a = P2 ? P2[0] + k * 2 : (R.a.b * M.np + k) * 2,
      b = P2 ? P2[1] + k * 2 : (R.a.c * M.np + k) * 2,
      t = R.a.t,
      K = r.cache;
    const x = sn(K[a] & 0xffff),
      y = sn(K[a] >>> 16),
      z = sn(K[a + 1] & 0xffff);
    o[0] = G.rest[i * 3] + C.mid[0] + (x + (sn(K[b] & 0xffff) - x) * t) * C.sc[0];
    o[1] = G.rest[i * 3 + 1] + C.mid[1] + (y + (sn(K[b] >>> 16) - y) * t) * C.sc[1];
    o[2] = G.rest[i * 3 + 2] + C.mid[2] + (z + (sn(K[b + 1] & 0xffff) - z) * t) * C.sc[2];
  } else if (R.mode === 'skin' && R.sk) {
    const sk = R.sk,
      M = R.a.M,
      x = G.rest[i * 3],
      y = G.rest[i * 3 + 1],
      z = G.rest[i * 3 + 2];
    o[0] = o[1] = o[2] = 0;
    for (let q = 0; q < 4; q++) {
      const w = sk.W[i * 4 + q];
      if (!w) continue;
      const b = sk.J[i * 4 + q] * 12;
      for (let c = 0; c < 3; c++)
        o[c] += w * (M[b + c * 4] * x + M[b + c * 4 + 1] * y + M[b + c * 4 + 2] * z + M[b + c * 4 + 3]);
    }
  } else {
    const P = R.a.P || G.rest;
    o[0] = P[i * 3];
    o[1] = P[i * 3 + 1];
    o[2] = P[i * 3 + 2];
  }
  return o;
}
const tmp = [0, 0, 0];
function bound(r, u) {
  const m = r.R.M,
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const i of u.probe) {
    cagePoint(r, i, tmp);
    for (let k = 0; k < 3; k++) {
      if (tmp[k] < lo[k]) lo[k] = tmp[k];
      if (tmp[k] > hi[k]) hi[k] = tmp[k];
    }
  }
  const x = (lo[0] + hi[0]) / 2,
    y = (lo[1] + hi[1]) / 2,
    z = (lo[2] + hi[2]) / 2,
    at = u.rec.at;
  at[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
  at[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
  at[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  at[3] = ((Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2) * 1.05 + u.pad + 0.01) * r.scale;
}
function inView(at, view, cam) {
  const dx = at[0] - view.eye[0],
    dy = at[1] - view.eye[1],
    dz = at[2] - view.eye[2],
    f = view.fwd,
    R = cam.right,
    U = cam.up;
  if (!f || !R || !U) return true;
  const r = at[3] * 1.1 + 0.05,
    z = dx * f[0] + dy * f[1] + dz * f[2];
  if (z < -r) return false;
  const ty = view.tanY,
    tx = ty * view.aspect;
  const x = Math.abs(dx * R[0] + dy * R[1] + dz * R[2]),
    y = Math.abs(dx * U[0] + dy * U[1] + dz * U[2]);
  return x - z * tx <= r * Math.hypot(1, tx) && y - z * ty <= r * Math.hypot(1, ty);
}
function pick(r, u, k) {
  const n = u.idx.length;
  let l = choose(u.errors, k, u.opt);
  return Math.max(0, Math.min(n, l));
}
function frame(view, st) {
  if (!S.recs.length) return;
  const c = cfg(),
    cam = LOD.frame?.camera || {},
    live = [];
  const ck = c.force + '/' + c.error;
  for (const r of S.recs) {
    if (!r.bg || r.dead) continue;
    if (!r.h.visible) {
      for (const u of r.units) {
        u.rec.drawn = 0;
        u.rec.level = -1;
      }
      if (r.tagged) {
        tag(r, null);
        r.tagged = false;
        r.sig = '';
      }
      continue;
    }
    const m = r.R.M;
    r.scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])) || 1;
    for (const u of r.units) {
      bound(r, u);
      const at = u.rec.at;
      const d = Math.max(0, Math.hypot(at[0] - view.eye[0], at[1] - view.eye[1], at[2] - view.eye[2]) - at[3]);
      u.k = pxPerM(d, view);
      u.opt.scale = r.scale;
      u.seen = opt('cull') === false || inView(at, view, cam);
      if (u.hold) {
        let h = u.held[view.shot];
        if (h !== undefined && !view.free) {
          const z = u.lens[view.shot] / view.tanY;
          if (z > 1.4) h *= z;
          u.k = h;
        } else if (h > u.k) u.k = h;
        u.seen = true;
      }
      if (LOD.softPick) {
        u.k0 = u.k;
        u.k = LOD.softPick(u, u.k, view, d);
      }
      u.l = pick(r, u, u.k);
    }
    live.push(r);
  }
  if (c.force == null && LOD.softFit) LOD.softFit(live, view);
  if (c.force == null) {
    const teams = {};
    let held = null;
    for (const r of live)
      for (const u of r.units)
        if (u.seen) {
          if (u.hold) {
            held ||= {};
            held[u.team] = (held[u.team] || 0) + (u.l < u.idx.length ? (u.idx[u.l].length - u.replaced.length) / 3 : 0);
          } else (teams[u.team] ||= []).push(u);
        }
    for (const team in teams) {
      let cap = c.budget[team]?.drawn;
      if (!cap) continue;
      if (teams[team].some((u) => u.src.dq || u.src.elastic)) cap = Math.max(cap, 3e6);
      const L = teams[team];
      if (held?.[team] > 0) cap = Math.max(cap * 0.25, cap - held[team]);
      const cost = () =>
        L.reduce((s, u) => s + (u.l < u.idx.length ? (u.idx[u.l].length - u.replaced.length) / 3 : 0), 0);
      let f = 1;
      for (let i = 0; i < 12 && cost() > cap; i++) {
        f *= 0.7;
        for (const u of L) u.l = pick(null, u, u.k * f);
      }
      for (const u of L) u.k *= f;
    }
  }
  for (const r of live)
    try {
      apply(r, st, ck);
    } catch (e) {
      fail(r, e);
    }
}
function apply(r, st, ck) {
  const h = r.h,
    Q = S.gpu.device.queue,
    c = cfg();
  let grp = null;
  for (const u of r.units)
    if (u.src.group != null && u.seen) {
      grp ||= new Map();
      const n = u.idx.length,
        v = u.l >= n ? Infinity : u.l;
      grp.set(u.src.group, Math.min(grp.get(u.src.group) ?? Infinity, v));
    }
  const plain = c.force === 'base';
  let sig = ck + ':',
    ssig = plain ? 'b' : '',
    same = true;
  for (const u of r.units) {
    const n = u.idx.length;
    let l = u.l;
    if (grp && u.src.group != null && grp.has(u.src.group)) {
      const v = grp.get(u.src.group);
      l = v === Infinity ? n : Math.min(n - 1, v);
    }
    let s = l >= n ? n : shadowLevel(l, n, u.shadow);
    if (u.k0 != null && u.k0 < u.k && l < n && (u.src.dq || u.src.elastic) && u.shadow !== 'same')
      s = Math.max(
        s,
        Math.min(
          n - 1,
          shadowLevel(Math.min(n - 1, choose(u.errors, u.k0, { ...u.opt, farError: u.farError })), n, u.shadow),
        ),
      );
    if (u.shadow === 'base' && u.far !== 'base' && !u.src.add) s = n - 1;
    if (plain) l = s = n;
    if (!u.seen && c.force == null) {
      l = u.far === 'last' ? n - 1 : n;
    }
    u.draw = l;
    u.cast = s;
    if (l !== s) same = false;
    sig += l + ',';
    ssig += s + ',';
    u.rec.level = l < n ? l : -1;
    u.rec.drawn = l < n ? u.idx[l].length / 3 : 0;
    u.blend = l < n ? blendOf(u.errors, l, u.k, u.opt) : 0;
  }
  const fillWith = (key, at) => {
    let o = r.gFixed.length;
    r.out.set(r.gFixed, 0);
    for (const u of r.units) {
      const l = u[key],
        I = l < u.g.length ? u.g[l] : plain ? u.gBase : u.gFar;
      u[key + 'At'] = o;
      r.out.set(I, o);
      o += I.length;
    }
    if (o) Q.writeBuffer(r.sc.bs[2], (h.i0 + at) * 4, r.out, 0, o);
    return o;
  };
  let changed = false;
  if (sig !== r.sig) {
    r.sig = sig;
    h.indexCount = fillWith('draw', 0);
    changed = true;
  }
  if (same) {
    h.lodShadow.first = h.i0;
    h.lodShadow.count = h.indexCount;
  } else {
    if (ssig !== r.ssig) {
      r.ssig = ssig;
      r.scount = fillWith('cast', r.cap);
      changed = true;
    }
    h.lodShadow.first = h.i0 + r.cap;
    h.lodShadow.count = r.scount;
  }
  if (changed || r.wsig !== sig + '|' + ssig) {
    r.wsig = sig + '|' + ssig;
    let w = 0,
      act = 0;
    for (const u of r.units) {
      const l = Math.min(u.draw, u.cast);
      if (l >= u.idx.length) continue;
      const n = u.need[l],
        k = u.block,
        D = r.DU;
      act += n;
      for (let i = 0; i < n; i += 64) {
        const o = r.w0 + w++ * 8;
        D[o] = k.f0 + i;
        D[o + 1] = Math.min(64, n - i);
        D[o + 2] = u.K ? k.x0 + i * u.K * 3 : 0xffffffff;
        D[o + 3] = u.K;
        D[o + 4] = k.v0 + i;
        D[o + 5] = u.map0;
        D[o + 6] = u.ch0;
        D[o + 7] = u.own0;
      }
    }
    r.work = w;
    r.active = act;
    r.dirty = true;
  } else if (r.work)
    for (const u of r.units)
      if (u.block.by !== r && u.block.users > 1) {
        r.dirty = true;
        break;
      }
  if (r.chans.length) {
    const s0 = r.st || st,
      s1 = r.pst && r.pst.vis?.[r.R.I.index] ? r.pst : s0;
    const tm = (s) => (s.f.local ?? 0) + (REG.trim?.[s.f.shot.id] || 0);
    const val = (ch, s, prev) => {
      if (!ch.f) return 1;
      let w;
      try {
        w = +ch.f(tm(s), s, prev);
      } catch (e) {
        if (!ch.bad) {
          ch.bad = true;
          warn('drive failed', e);
        }
        w = 1;
      }
      w = Math.min(1, Math.max(0, w || 0));
      return ch.min + (ch.max - ch.min) * w;
    };
    r.chans.forEach((ch, i) => {
      const a = Math.fround(val(ch, s0, false)),
        b = s1 === s0 ? a : Math.fround(val(ch, s1, true));
      if (r.DF[i * 2] !== a || r.DF[i * 2 + 1] !== b) {
        r.DF[i * 2] = a;
        r.DF[i * 2 + 1] = b;
        r.dirty = true;
      }
    });
  }
  const tags = [];
  for (const u of r.units)
    if (u.draw < u.idx.length)
      tags.push({ start: h.i0 + u.drawAt, count: u.idx[u.draw].length, level: u.draw, blend: u.blend });
  if (tags.length || r.tagged) {
    tag(r, tags);
    r.tagged = tags.length > 0;
  }
}
S.info = () => ({
  ms: Math.round(S.ms),
  bakeBytes: globalThis.__charSoft?.bytes || 0,
  ...S.count,
  other: S.other || {},
  vertices: S.store?.n || 0,
  freedMB: +((S.freed || 0) / 1048576).toFixed(1),
  bindMB: +(((S.store?.bytes || 0) + S.recs.reduce((a, r) => a + (r.bytes || 0), 0)) / 1048576).toFixed(2),
  recs: S.recs.map((r) => ({
    id: r.h.id,
    mode: r.R.mode,
    base: r.n0,
    dense: r.nf,
    active: r.active,
    drawn: r.h.indexCount / 3,
    shadow: r.h.lodShadow.count / 3,
    drives: r.chans.map((_, i) => +(r.DF?.[i * 2] || 0).toFixed(3)),
  })),
});
globalThis.__lod.soft = S.info;
S.dqBound = (r, u) => {
  const m = r.R.M;
  r.scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])) || 1;
  bound(r, u);
};
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'lod-soft',
  () => {
    const K = 'o' + 'ut';
    let max = 0,
      n = 0;
    const L = S.recs.filter((r) => r[K] instanceof Uint32Array);
    for (const r of L) {
      max = Math.max(max, r[K].length);
      n += r[K].byteLength;
    }
    if (L.length < 2) return 0;
    const A = new Uint32Array(max);
    for (const r of L) {
      const __s = A.subarray(0, r[K].length);
      globalThis.__mf?.(r[K]);
      r[K] = __s;
    }
    return n - A.byteLength;
  },
]);
