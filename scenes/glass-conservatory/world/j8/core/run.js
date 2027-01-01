import { openAfter, inner } from '../../heir/plant/afterrun.js';
import { finishLate } from '../../heir/plant/finish.js';
import { region } from '../../heir/plant/region.js';
import { complete, about, bakeXf, mul, runsOf as runs } from '../../heir/plant/util.js';
import { previewGeometry } from '../../sprays/kit.js';
import { keyOf, report } from '../registry.js';
import { fail, link } from '../hook.js';
import { extend, piecesOf, pieceTris, islands, empty } from './catalog.js';
import { CH, pick, join, xform, boxOf, nearest, moves } from './mesh.js';
import { near, camera } from './near.js';
import { scene } from './scene.js';
import * as lod from './lod.js';
import { keepRecipe, ownAir } from './release.js';
import { bare } from '../carry.js';
import { floor } from './floor.js';
import {
  airInfo,
  rigged,
  windForm,
  perInstance,
  fromOf,
  srcOf as recountSrc,
  fromList,
  fitAir,
  wasSurveyed,
  remapAir,
  note,
  sortOut,
} from './air.js';

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const LEAFY = /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|grass|needle|hrBloom)/i;
const HARD =
  /^(bark|iron|brick|stone|pave|rock|soil|wood|clay|metal|brass|matte|glossy|glass|water|paint|rope|nave_|soilA|dressA)/;
const DROP = [
  'instances',
  'perf',
  'anchors',
  'hosts',
  'records',
  'rig',
  'previewGeometry',
  'bkWas',
  'atWas',
  'atEdit',
  'atNew',
  'hrPlant',
  'hrLedger',
  'hrSpans',
  'hrBloomSpans',
  'hrBloom',
  'hrLily',
  'hrFlora',
  'botSpans',
  'bkSpans',
  'hrAfter',
  'j8src',
  'j8',
  'flow',
];
const STOCK = new Set(['moss', 'far', 'scale']);
const trisOf = (p) => ((p.geometry?.index?.length || 0) / 3) * (p.instances ? p.instances.length / 16 : 1);
const matOf = (p) => String(p.mat || p.material?.name || '');
const isPlant = (p) => {
  const m = matOf(p);
  return (
    LEAFY.test(m) ||
    m === 'bark' ||
    m === 'blade' ||
    (!HARD.test(m) &&
      (p.material?.giMode === 'foliage' ||
        !!p.material?.translucentShadow ||
        /^(understory|canopy)$/.test(p.gen || '') ||
        !!p.botTag ||
        !!p.atNew))
  );
};

const drawn = new WeakMap(),
  shapeOf = (p) => drawn.get(p)?.() || p.geometry;
const copy = (g) => {
  const o = { ...g };
  for (const c in o) if (ArrayBuffer.isView(o[c])) o[c] = o[c].slice();
  return o;
};
const range = (n) => {
  const T = new Uint32Array(n);
  for (let i = 0; i < n; i++) T[i] = i * 3;
  return T;
};

function fields(p) {
  const o = { name: p.name, mat: p.mat, gen: p.gen };
  for (const f of [
    'doubleSided',
    'occlCoded',
    'castShadow',
    'lod',
    'noLod',
    'keep',
    'bk',
    'bkTag',
    'settle',
    'meta',
    'boundsPad',
    'material',
    'botTag',
    'botCarried',
    'hrFol',
    'atNew',
  ])
    if (p[f] != null) o[f] = p[f];
  return o;
}

const tailPals = new WeakMap(),
  GREY = { col: [0.05, 0.1, 0.03], young: [0.06, 0.12, 0.03] };
function sprayRec(rec, ks) {
  const A = rec.leaves,
    B = rec.sprays;
  let n = 0;
  for (const k of ks) n += B[k * 16 + 9];
  const L = new Float32Array(n * 16),
    S = new Float32Array(ks.length * 16),
    at = new Map(ks.map((k, i) => [k, i]));
  let w = 0;
  ks.forEach((k, i) => {
    const b = k * 16,
      f = B[b + 8],
      c = B[b + 9];
    S.set(B.subarray(b, b + 16), i * 16);
    S[i * 16 + 8] = w;
    S[i * 16 + 10] = at.get(B[b + 10]) ?? -1;
    L.set(A.subarray(f * 16, (f + c) * 16), w * 16);
    w += c;
  });
  return { kind: 'sprays', leaves: L, sprays: S, pals: rec.pals || tailPals.get(rec) || [] };
}
function sprayShape(rec) {
  const L = rec.leaves,
    n = L.length / 16,
    K = new Float32Array(L.length);
  let m = 0,
    top = 0;
  for (let i = 0; i < n * 16; i += 16)
    if (L[i + 3] > 0) {
      K.set(L.subarray(i, i + 16), m * 16);
      top = Math.max(top, L[i + 11] | 0);
      m++;
    }
  const pals = Array.from({ length: Math.max(rec.pals.length, top + 1) }, (_, i) =>
    rec.pals[i]?.col ? { ...rec.pals[i], young: rec.pals[i].young || rec.pals[i].col } : GREY,
  );
  const g = complete(previewGeometry({ leaves: K.subarray(0, m * 16), pals }));
  for (let i = 0; i < g.extra.length; i += 4) g.extra.set([1, 0.4, 0.5, 0.6], i);
  return g;
}

function extract(pieces, name) {
  const out = [];
  for (const c of pieces) {
    if (c.T) {
      const { geometry, map } = pick(shapeOf(c.part), c.T);
      out.push({
        ...fields(c.part),
        name: name || c.part.name,
        geometry,
        links: [{ part: c.part, map, count: map.length }],
      });
    } else if (c.inst) {
      const g = c.part.geometry,
        n = g.position.length / 3,
        L = [],
        links = [];
      for (const i of c.inst) {
        const M = Array.from(c.part.instances.subarray(i * 16, i * 16 + 16));
        L.push(xform(g, M));
        links.push({ part: c.part, map: null, M, count: n });
      }
      const raw = new Float32Array(c.inst.length * 16);
      c.inst.forEach((i, k) => raw.set(c.part.instances.subarray(i * 16, i * 16 + 16), k * 16));
      out.push({
        ...fields(c.part),
        name: name || c.part.name,
        geometry: L.length > 1 ? join(L) : copy(L[0]),
        j8inst: { instances: raw, verts: n },
        links,
      });
    } else {
      const rec = sprayRec(c.rec, c.ks),
        g = sprayShape(rec);
      out.push({
        name: name || 'sprays',
        mat: 'leaf',
        gen: 'extra',
        doubleSided: true,
        geometry: g,
        j8sprays: rec,
        links: [{ rec: c.rec, ks: c.ks, count: g.position.length / 3 }],
      });
    }
  }
  return out;
}

function source(pieces, info) {
  const got = extract(pieces, info.id);
  const gs = got.map((p) => complete(p.geometry));
  const geometry = gs.length ? join(gs) : complete({ position: new Float32Array(0), index: new Uint32Array(0) });
  const main = got.reduce((a, q) => (!a || q.geometry.index.length > a.geometry.index.length ? q : a), null);
  const src = {
    id: info.id,
    plant: info.plant || null,
    mat: main?.mat,
    geometry,
    parts: got.map(({ links, ...p }) => ({ ...p, hrTaken: 1 })),
    pieces: got.flatMap((p) => p.links),
  };
  Object.defineProperty(src, 'main', { value: main, enumerable: false });
  Object.defineProperty(src, 'own', { value: null, writable: true, enumerable: false });
  Object.defineProperty(src, 'find', { value: null, writable: true, enumerable: false });
  Object.defineProperty(src, 'finds', { value: null, writable: true, enumerable: false });
  Object.defineProperty(src, 'airFrom', { value: null, writable: true, enumerable: false });
  Object.defineProperty(src, 'legacy', { value: geometry.wind, writable: true, enumerable: false });
  keepRecipe(src, pieces);
  return src;
}

function rebuild(pieces, info, now, W) {
  const s = source(pieces, info);
  if (now) refreshWind(s, now);
  if (W) setWind(s, W);
  return s;
}

const finder = (s) => (s.find ||= nearest(s.geometry.position));

function bind(g, s, M) {
  const f = finder(s),
    P = M ? xform({ position: g.position }, M).position : g.position,
    n = P.length / 3,
    B = new Int32Array(n);
  for (let i = 0; i < n; i++) B[i] = f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  return B;
}

function rigid(g, B, W) {
  const R = runs(g),
    out = B.slice(),
    P = g.position;
  for (let r = 0; r < R.n; r++) {
    const a = R.V0[r],
      b = R.V1[r];
    if (b - a < 1) continue;
    const k0 = W[B[a] * 4 + 1];
    let q = a + 1;
    while (q <= b && W[B[q] * 4 + 1] === k0) q++;
    if (q > b) continue;
    const votes = new Map();
    for (let v = a; v <= b; v++) {
      const k = W[B[v] * 4 + 1];
      const e = votes.get(k);
      if (e) e[0]++;
      else votes.set(k, [1, v]);
    }
    if (votes.size < 2) continue;
    const bx = boxOf(P, null, a, b + 1);
    if (Math.max(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]) > 0.6) continue;
    let best = null;
    for (const [k, e] of votes) if (!best || e[0] > best[1][0]) best = [k, e];
    const mine = [];
    for (let v = a; v <= b; v++) if (W[B[v] * 4 + 1] === best[0]) mine.push(B[v]);
    const st = Math.max(1, Math.floor(mine.length / 48)),
      S = g.j8pos || P,
      Q = g.j8srcPos;
    for (let v = a; v <= b; v++) {
      if (W[B[v] * 4 + 1] === best[0]) continue;
      let bd = Infinity,
        bv = mine[0];
      for (let i = 0; i < mine.length; i += st) {
        const u = mine[i] * 3,
          d = (Q[u] - S[v * 3]) ** 2 + (Q[u + 1] - S[v * 3 + 1]) ** 2 + (Q[u + 2] - S[v * 3 + 2]) ** 2;
        if (d < bd) {
          bd = d;
          bv = mine[i];
        }
      }
      out[v] = bv;
    }
  }
  return out;
}
function carry(g, s, B, W = s.geometry.wind) {
  const O = new Float32Array(B.length * 4);
  for (let i = 0; i < B.length; i++) {
    const v = B[i] * 4;
    if (v < 0) continue;
    O[i * 4] = W[v];
    O[i * 4 + 1] = W[v + 1];
    O[i * 4 + 2] = W[v + 2];
    O[i * 4 + 3] = W[v + 3];
  }
  g.wind = O;
  return g;
}

function refreshWind(s, now) {
  const W = s.legacy.slice();
  let o = 0,
    any = false;
  for (const c of s.pieces) {
    const part = c.part && (now.get(c.part) || c.part),
      A = part?.geometry?.wind;
    if (A && A.length >= (c.map ? 0 : c.count * 4))
      for (let i = 0; i < c.count; i++) {
        const v = (c.map ? c.map[i] : i) * 4;
        if (c.M && A[v + 1] >= 2) {
          c.local = true;
          continue;
        }
        for (let k = 0; k < 4; k++)
          if (W[(o + i) * 4 + k] !== A[v + k]) {
            W[(o + i) * 4 + k] = A[v + k];
            any = true;
          }
      }
    o += c.count;
  }
  if (any) setWind(s, W);
  return any;
}
function setWind(s, W) {
  s.geometry = { ...s.geometry, wind: W };
  let a = 0;
  for (const p of s.parts) {
    const n = (p.geometry.position.length / 3) * 4;
    if (p.geometry.wind) p.geometry = { ...p.geometry, wind: W.slice(a, a + n) };
    a += n;
  }
}

const BAKE_MAX = 1500000;
function bakeAll(g0, inst) {
  const g = { ...g0, position: Float32Array.from(g0.position) },
    L = [];
  if (!g.index) g.index = Uint32Array.from({ length: g.position.length / 3 }, (_, i) => i);
  for (const c in CH) if (g[c] && !(g[c] instanceof Float32Array)) g[c] = Float32Array.from(g[c]);
  for (let i = 0; i < inst.length; i += 16) L.push(xform(g, inst, i));
  return L.length > 1 ? join(L) : L[0];
}

export async function run(parts, ctx, J) {
  const E = ctx.engine,
    t = E.options?.tune || {},
    t0 = performance.now();
  link.peek = lod.peek;
  const A = await openAfter(parts, ctx),
    { G, all, byId } = A;
  const { alias } = await extend(A, parts, E);
  const findMs = Math.round(performance.now() - t0);
  const guards = await A.guards();
  const hard = { W: [], S: [], soft: [], core: guards.core.map((f) => (x, y, z) => (f(x, y, z) === 2 ? 2 : 0)) };
  const live = parts.filter((p) => p && !empty(p.geometry)),
    isPart = new Set(live),
    byName = new Map();
  for (const p of live) (byName.get(p.name) || byName.set(p.name, []).get(p.name)).push(p);
  const edits = new Map(),
    sprays = new Map(),
    fresh = [],
    recs = [],
    binds = [],
    sources = new Map();
  let serial = 0;
  const sent = new Set(),
    after = new Map(),
    carriers = new Map();
  let noted = null,
    riggedNow = null;
  let AIR = await airInfo(E, false);
  const airBinds = AIR.binds;
  const airMod = async () => {
    if (!AIR.mod && !AIR.pass && !AIR.asked) AIR = { ...(await airInfo(E, true)), asked: true };
    return AIR.mod;
  };
  for (const [p, f] of await floor(E, parts)) drawn.set(p, f);
  for (const r of E.canopyRecs || []) if (r?.tail && r.pals) tailPals.set(r.tail, r.pals);
  const editOf = (p) => {
    let e = edits.get(p);
    if (!e)
      edits.set(
        p,
        (e = {
          part: p,
          mask: new Uint8Array(p.instances ? p.instances.length / 16 : p.geometry.index.length / 3),
          ops: [],
        }),
      );
    return e;
  };
  const sprayOf = (r) => sprays.get(r) || sprays.set(r, new Uint8Array(r.sprays.length / 16)).get(r);
  const entry = (x) => {
    if (x == null) return [];
    const id = typeof x === 'string' ? x : x.id;
    if (id == null || (typeof x === 'object' && x.geometry)) return [];
    const q = byId.get(id) || alias.get(id);
    return q ? [q] : [];
  };
  const gone = (q) => q.dead || !!q.parent?.dead;
  const named = (x) =>
    byName.get(x) ||
    (/^more-/.test(x) && byName.get('hrMore-' + x.slice(5))) ||
    (/^bloom-/.test(x) && byName.get('hrbloom-' + x.slice(6))) ||
    null;
  const partsFor = (x) =>
    typeof x === 'string'
      ? named(x) || []
      : x instanceof RegExp
        ? live.filter((p) => x.test(p.name || ''))
        : isPart.has(x)
          ? [x]
          : [];
  const targets = (x) => {
    if (x instanceof RegExp) return partsFor(x).map((part) => ({ part }));
    if (x === 'spray:dress') return all.filter((q) => q.e.owner === 'dress' && !q.e.prop).map((q) => ({ q }));
    return list(x).flatMap((v) => {
      if (v instanceof RegExp) return targets(v);
      if (v?.pieces && v.geometry) return v.targets || [];
      const Q = entry(v);
      if (Q.length) return Q.map((q) => ({ q }));
      return partsFor(v && typeof v === 'object' && !v.geometry ? (typeof v.part === 'string' ? v.part : v.id) : v).map(
        (part) => ({ part }),
      );
    });
  };
  const whereOf = (o) => {
    if (!o) return null;
    const w = o.where,
      R = o.in != null ? region(o.in) : null;
    if (w && R) return (x, y, z, i) => R.has(x, y, z) && w(x, y, z, i);
    return w || (R && ((x, y, z) => R.has(x, y, z))) || null;
  };
  const whole = (p) =>
    p.instances
      ? [{ part: p, inst: Array.from({ length: p.instances.length / 16 }, (_, i) => i) }]
      : [{ part: p, T: range(p.geometry.index.length / 3) }];
  function limit(c, w, free) {
    const m = free && edits.get(c.part)?.mask;
    if (c.T) {
      const { position: P, index: I } = w ? shapeOf(c.part) : c.part.geometry,
        out = [];
      for (let i = 0; i < c.T.length; i++) {
        const s = c.T[i];
        if (m && m[s / 3]) continue;
        if (w) {
          const a = I[s] * 3,
            b = I[s + 1] * 3,
            d = I[s + 2] * 3;
          if (
            !w(
              (P[a] + P[b] + P[d]) / 3,
              (P[a + 1] + P[b + 1] + P[d + 1]) / 3,
              (P[a + 2] + P[b + 2] + P[d + 2]) / 3,
              s / 3,
            )
          )
            continue;
        }
        out.push(s);
      }
      return { ...c, T: Uint32Array.from(out) };
    }
    if (c.inst) {
      const M = c.part.instances;
      return {
        ...c,
        inst: c.inst.filter((i) => !(m && m[i]) && (!w || w(M[i * 16 + 3], M[i * 16 + 7], M[i * 16 + 11], i))),
      };
    }
    const B = c.rec.sprays,
      s = free && sprays.get(c.rec);
    return {
      ...c,
      ks: c.ks.filter(
        (k) =>
          !(s && s[k]) &&
          (!w ||
            w(
              (B[k * 16] + B[k * 16 + 4]) / 2,
              (B[k * 16 + 1] + B[k * 16 + 5]) / 2,
              (B[k * 16 + 2] + B[k * 16 + 6]) / 2,
              k,
            )),
      ),
    };
  }
  const pieces = (L, o = {}, free = false) => {
    const w = whereOf(o),
      out = [];
    for (const { q, part } of L)
      for (let c of q ? piecesOf(q) : whole(part)) {
        if (o.keepWood && c.wood) continue;
        if (w || free) c = limit(c, w, free);
        if (pieceTris(c) > 0) out.push(c);
      }
    return out;
  };
  function srcOf(from, o = {}) {
    if (from?.pieces && from.geometry) return from;
    if (from?.position)
      return source([{ part: { name: 'source', mat: 'leaf', geometry: from }, T: range(from.index.length / 3) }], {
        id: 'source',
      });
    const L = targets(from);
    if (!L.length) {
      const G0 = list(from).filter((p) => p?.geometry?.position);
      if (!G0.length) return null;
      return source(G0.flatMap(whole), { id: G0[0].name || 'source' });
    }
    const sel = { where: o.where, in: o.in, keepWood: o.keepWood },
      key =
        sel.where || sel.in || sel.keepWood
          ? null
          : L.map((x) => (x.q ? x.q.e.id : '#' + live.indexOf(x.part))).join('|');
    if (key && sources.has(key)) return sources.get(key);
    const P = pieces(L, sel);
    if (!P.length) return null;
    const s = source(P, { id: L[0].q ? L[0].q.e.id : L[0].part.name, plant: L[0].q?.e });
    s.ids = L.map((x) => (x.q ? x.q.e.id : x.part.name));
    Object.defineProperty(s, 'targets', { value: L, enumerable: false });
    if (key) sources.set(key, s);
    return s;
  }
  const held = (L) =>
    L.map(({ q, part }) => {
      if (q && (q.p || q.pts)) return q;
      const g = part.geometry,
        P = g.position,
        st = Math.max(1, Math.floor(P.length / 3 / 4000)) * 3,
        pts = [];
      if (part.instances)
        for (let i = 0; i < part.instances.length; i += 16)
          pts.push(part.instances[i + 3], part.instances[i + 7], part.instances[i + 11]);
      else for (let i = 0; i < P.length; i += st) pts.push(P[i], P[i + 1], P[i + 2]);
      return { e: { kind: 'part', root: [0, 0, 0], radius: 9, box: boxOf(P) }, pts: Float32Array.from(pts) };
    });
  const taken = new WeakMap(),
    byFrom = new WeakMap(),
    split = new WeakMap();
  const isSrc = (x) =>
    !!x && typeof x === 'object' && Array.isArray(x.pieces) && Array.isArray(x.parts) && !!x.geometry;
  const fromFor = (s) => {
    const f = fromOf(s);
    byFrom.set(f, s);
    return f;
  };
  const recount = (f, src) => {
    const s = f && typeof f === 'object' && byFrom.get(f);
    return s && s.airFrom === f ? recountSrc(s, src) : src;
  };
  const resolveFrom = (x) => {
    if (isSrc(x)) return fromFor(x);
    if (x && typeof x === 'object' && split.has(x)) return split.get(x);
    let out = x;
    if (Array.isArray(x)) {
      const L = x.map((v) => resolveFrom(v));
      if (!L.every((v, i) => v === x[i])) out = L.flat();
    } else if (
      typeof x === 'string' ||
      (x &&
        typeof x === 'object' &&
        !x.geometry &&
        !x.position &&
        !x.parts &&
        !x.limbs &&
        !x.g &&
        (x.id != null || typeof x.part === 'string'))
    ) {
      const s = srcOf(x);
      return s ? fromFor(s) : x;
    } else if (x?.j8inst && x.geometry) {
      const L = perInstance(x);
      if (L.length > 1) out = L;
    }
    if (x && typeof x === 'object') {
      split.set(x, out);
      if (out !== x) {
        split.set(out, out);
        const s = sourceBehind(x);
        if (s) byFrom.set(out, s);
      }
    }
    return out;
  };
  const sourceBehind = (x) => {
    if (x == null || typeof x !== 'object') return null;
    if (byFrom.has(x)) return byFrom.get(x);
    const L = fromList(x),
      P = L.map((q) => taken.get(q.geometry.position) || (isPart.has(q) && !q.instances ? whole(q)[0] : null));
    const s = L.length && P.every(Boolean) ? source(P, { id: L[0].name || 'source' }) : null;
    byFrom.set(x, s);
    return s;
  };
  const loose = (x) => {
    const L = fromList(x).filter((q) => q.geometry.index?.length >= 3 && q.geometry.wind);
    return L.length
      ? source(
          L.flatMap((q) => whole({ ...q, mat: q.mat || 'leaf' })),
          { id: 'source' },
        )
      : null;
  };
  const airDefault = (s, q) => {
    const a = { from: fromFor(s), shadow: q.castShadow ? 'proxy' : 'none' };
    ownAir.add(a);
    return a;
  };
  const prebind = (b) => {
    const q = b.q;
    b.B ||= bind(q.geometry, b.s, q.instances);
    q.geometry = carry({ ...q.geometry }, b.s, b.B, b.s.legacy);
    return b;
  };
  const unmember = (f) => {
    const M = all.filter((q) => q.parent && !q.dead);
    for (const q of M) q.dead = true;
    try {
      return f();
    } finally {
      for (const q of M) q.dead = false;
    }
  };
  function make(e, st, tx) {
    const key = keyOf(e),
      u = [],
      seen = new WeakMap();
    u.parts = [];
    u.recs = [];
    const H = A.make(
      { name: key },
      { removed: 0, removedTris: 0, added: 0, addedTris: 0, cut: { well: 0, sight: 0, event: 0 }, refused: 0, why: [] },
      u,
    );
    const mine = [];
    let memo = { k: null, f: null };
    const refuse = (why) => {
      st.refused = (st.refused || 0) + 1;
      (st.why ||= []).length < 8 && st.why.push(why);
    };
    function select(o = {}) {
      if (typeof o === 'string' || typeof o === 'function' || Array.isArray(o)) o = { in: o };
      const { team, prop, members, ...rest } = o,
        teams = team != null ? new Set(list(team)) : null;
      let out;
      if (rest.id != null)
        out = list(rest.id)
          .flatMap(entry)
          .filter((q) => !gone(q))
          .map((q) => q.e);
      else {
        out = H.list(rest);
        if (rest.kind !== 'prop' && !prop) out = out.filter((x) => !x.prop);
        out =
          members && rest.area == null
            ? out.filter((x) => !x.members && !(x.member && byId.get(x.member).dead))
            : out.filter((x) => !x.member);
      }
      return teams ? out.filter((x) => teams.has(x.team)) : out;
    }
    const get = (id) => {
      const q = entry(id).find((q) => !gone(q));
      return q ? q.e : null;
    };
    const find = (c, r) => {
      if (typeof c === 'string') return get(c);
      if (c?.part && !c.root && !get(c.id)) return partsFor(c.part)[0] || null;
      return (
        (c?.id != null &&
        get(c.id) &&
        (!c.root || Math.hypot(get(c.id).root[0] - c.root[0], get(c.id).root[2] - c.root[2]) <= (r ?? 0.3))
          ? get(c.id)
          : null) || unmember(() => H.find(c, r))
      );
    };
    const matchParts = (m) =>
      m == null
        ? live.slice()
        : typeof m === 'function'
          ? live.filter(m)
          : m instanceof RegExp
            ? live.filter((p) => {
                m.lastIndex = 0;
                return m.test(p.name || '');
              })
            : named(m)
              ? named(m).slice()
              : live.filter((p) => (p.name || '').includes(m));
    function geometry(x, o) {
      const L = targets(x);
      if (!L.length) return [];
      const P = pieces(L, o || {});
      return extract(P, L.length === 1 && L[0].q ? L[0].q.e.id : null).map(({ links, ...p }, i) => {
        p.hrTaken = 1;
        if (links[0].part) p.j8from = links[0].part.name;
        taken.set(p.geometry.position, P[i]);
        return p;
      });
    }
    function hide(x, o = {}) {
      let L = targets(x);
      if (!L.length) {
        if (list(x).length) refuse(`nothing called '${typeof x === 'string' ? x : x?.id || x?.name || '?'}'`);
        return 0;
      }
      const all2 = [],
        seen = new Set();
      for (const it of L) {
        if (it.q) {
          const q = it.q;
          if (gone(q)) continue;
          if (q.e.locked && !o.force) {
            refuse(`${q.e.id} locked (${q.e.locked})`);
            continue;
          }
          if (!seen.has(q)) {
            seen.add(q);
            all2.push(it);
          }
          if (!o.keepWood && !o.where && !o.in)
            for (const g of q.e.guests || []) {
              const k = byId.get(g);
              if (k && !k.dead && !seen.has(k)) {
                seen.add(k);
                all2.push({ q: k });
              }
            }
        } else all2.push(it);
      }
      const v = o.drop ? 2 : 1,
        w = whereOf(o);
      let n = 0;
      for (const it of all2) {
        const P = pieces([it], o, true);
        for (const c of P) {
          const m = c.rec ? sprayOf(c.rec) : editOf(c.part).mask,
            idx = c.T ? Array.from(c.T, (s) => s / 3) : c.inst || c.ks;
          for (const i of idx) m[i] = v;
          tx.undo.push(() => {
            for (const i of idx) m[i] = 0;
          });
          n += pieceTris(c);
        }
        if (it.part) {
          const ed = editOf(it.part),
            op = { w, v, all: !w };
          ed.ops.push(op);
          tx.undo.push(() => ed.ops.splice(ed.ops.indexOf(op), 1));
        }
        if (it.q && !w) {
          it.q.dead = true;
          tx.undo.push(() => {
            it.q.dead = false;
          });
          const up = it.q.parent;
          if (up && !up.dead && up.kids.every((k) => k.dead)) {
            up.dead = true;
            tx.undo.push(() => {
              up.dead = false;
            });
          }
        }
        mine.push(it);
      }
      tx.removed += n;
      return n;
    }
    function wind(g, from, o = {}) {
      const s = srcOf(from, o);
      if (!s) throw new Error('j8 wind: unknown source');
      const G1 = g.geometry || g,
        B = bind(G1, s, o.matrix);
      carry(G1, s, B);
      tx.binds.push({ g: G1, s, B, own: true });
      return G1;
    }
    async function add(src, o = {}) {
      const name = o.name || key,
        cut = { well: 0, sight: 0, event: 0 };
      let at = o.at;
      if (at && (at.length === 2 || at[1] == null)) {
        const z = at.length === 2 ? at[1] : at[2];
        at = [at[0], G.ground(at[0], z), z];
      }
      const M = at ? about([0, 0, 0], at, o.yaw || 0, o.scale ?? 1) : null;
      const from = o.from ?? o.replaces ?? null,
        L = o._held || (from != null ? targets(from) : []);
      const s = from != null ? srcOf(from, o.src || {}) : null;
      if (from != null && !s) refuse('add: unknown source');
      const still = !!s && !s.plant && s.parts.every((q) => q.mat === 'bark') && !moves(s.legacy);
      const grown = !!s && (s.plant ? !s.plant.prop : !still && s.parts.some(isPlant));
      const leafy1 = (p) =>
        still && p.mat === 'bark' ? false : isPlant(p) || (grown && !HARD.test(matOf(p)) && !STOCK.has(p.mat));
      const follow = grown && o.wind == null && (moves(s.legacy) || !s.parts.some((q) => q.j8sprays));
      let input = []
        .concat(src?.parts || src || [])
        .filter(Boolean)
        .map((p) => (p.position && !p.geometry ? { geometry: p } : p));
      const out = [],
        spr = [];
      for (const p0 of input) {
        if (p0.records?.kind === 'sprays') {
          spr.push(...inner.prepare(E, [p0], M, { ...o, name }, serial).sprays);
          continue;
        }
        if (!p0.geometry?.position) continue;
        const p = { ...p0 };
        if (p.mat == null && !p.material) {
          if (!o.mat && s?.main?.material) p.material = s.main.material;
          p.mat = o.mat || s?.mat || (p.material ? undefined : 'leaf');
        }
        if (p.mat === undefined) delete p.mat;
        if (E.mats && Object.keys(E.mats).length && !p.material && !E.mats[p.mat])
          throw new Error(`material '${p.mat}' is not registered`);
        const plant = leafy1(p) || (!p.mat && !p.material);
        let inst = p.instances ? Float32Array.from(p.instances) : null;
        if (inst && !inst.length) continue;
        const L8 = lod.begin(e, p, o, seen, { partial: !!(o.where || o.in), placed: !!M, plant: !!plant });
        p.geometry = bare(p.geometry);
        delete p.dlod;
        delete p.j8dlod;
        let own = p.air ?? o.air;
        if (own && typeof own === 'object' && own.from != null && !own.skeleton) {
          const f = resolveFrom(own.from);
          if (Array.isArray(f) && !f.length && byFrom.has(f)) own = null;
        }
        const aired = !!own && typeof own === 'object';
        let place = M;
        if (
          inst &&
          plant &&
          (aired
            ? own.from != null &&
              !own.skeleton &&
              !own.local &&
              own.src == null &&
              own.limb == null &&
              typeof own.s !== 'object'
            : follow)
        ) {
          const total = (((p.geometry.index?.length || p.geometry.position.length) / 3) * inst.length) / 16;
          if (o.bake ?? (airBinds && total <= BAKE_MAX && !lod.keepsInstances(L8))) {
            if (M) for (let i = 0; i < inst.length; i += 16) inst.set(mul(M, inst, i), i);
            p.geometry = bakeAll(p.geometry, inst);
            lod.bake(L8, inst.length / 16);
            inst = null;
            place = null;
          }
        }
        if (s && o.inherit !== false) inherit(p, s, inst ? (M ? mul(M, inst, 0) : inst) : place, plant);
        let q,
          raw = false;
        if (aired) {
          const f = windForm(p.geometry.wind);
          await airMod();
          raw = o.wind === 'raw' || (o.wind == null && (f === 'raw' || (f === 'kit' && !own.skeleton)));
        }
        if (plant) {
          const one = { ...p };
          delete one.instances;
          delete one.j8from;
          delete one.j8src;
          delete one.j8sprays;
          delete one.j8inst;
          let w = follow || inst || own ? (o.wind ?? false) : o.wind;
          if (aired) {
            delete one.air;
            w = raw && !AIR.mod ? 'raw' : false;
          }
          q = inner.prepare(E, [one], inst ? null : place, { ...o, name, wind: w }, serial++).out[0];
          if (!q) continue;
          if (aired && w === 'raw') raw = wasSurveyed(p.geometry.wind, q.geometry.wind);
          if (p0.gen && p0.mat !== 'leaf' && !p0.hrTaken) q.gen = p0.gen;
        } else {
          const g = copy(complete(p.geometry));
          if (g.index.length < 3) continue;
          if (place && !inst) bakeXf(g, place);
          q = { ...p, geometry: g };
          for (const f of DROP) delete q[f];
          for (const f of ['hrTaken', 'j8from', 'j8sprays', 'j8inst']) delete q[f];
          q.gen = p0.gen && !p0.hrTaken ? p0.gen : 'extra';
          if (p0.hrTaken) {
            delete q.settle;
            delete q.meta;
          }
        }
        if (inst) {
          if (M) for (let i = 0; i < inst.length; i += 16) inst.set(mul(M, inst, i), i);
          q.instances = inst;
        }
        q.j8name = p0.hrTaken ? (o.name ? null : s?.id) : p0.name || (o.name ? null : s?.id);
        q.j8plant = plant;
        if (aired) q.air = fitAir(own, { M: place, inst, raw, resolve: resolveFrom, remap: AIR.mod ? recount : null });
        else if (own === null) q.air = null;
        if (p0.hrTaken) {
          delete q.noLod;
          delete q.lod;
          delete q.keep;
        }
        lod.place(L8, inst ? null : place, (g) => {
          const one = { ...p, geometry: bare(g) };
          delete one.instances;
          delete one.air;
          if (s && o.inherit !== false) inherit(one, s, inst ? (M ? mul(M, inst, 0) : inst) : place, plant);
          if (plant)
            return (
              inner.prepare(E, [one], inst ? null : place, { ...o, name, wind: false }, serial).out[0]?.geometry || null
            );
          const G1 = copy(complete(one.geometry));
          if (place && !inst) bakeXf(G1, place);
          return G1;
        });
        lod.hold(q, L8);
        out.push(q);
      }
      let test = null;
      const mode = t.j8cut === 0 ? false : o.cut;
      if (mode !== false && (out.length || spr.length)) {
        const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        for (const q of out) {
          if (q.instances) continue;
          boxOf(q.geometry.position, null, 0, q.geometry.position.length / 3, box);
        }
        for (const r of spr)
          for (let i = 0; i < r.sprays.length; i += 16) {
            boxOf(r.sprays.subarray(i, i + 3), null, 0, 1, box);
            boxOf(r.sprays.subarray(i + 4, i + 7), null, 0, 1, box);
          }
        for (let k = 0; k < 3; k++) {
          box[k] -= 0.1;
          box[k + 3] += 0.1;
        }
        const who = held(L.length ? L : mine);
        if (mode === true) test = inner.tester(guards, box, inner.held(G, who, o.pad));
        else if (
          G.events.some((v) => v.c[0] > box[0] - 8 && v.c[0] < box[3] + 8 && v.c[2] > box[2] - 8 && v.c[2] < box[5] + 8)
        ) {
          const f = inner.tester(hard, box, null),
            own = s ? (s.own ||= occupied(s)) : null;
          test = own
            ? (x, y, z) => {
                const h = f(x, y, z);
                return h && !own(x, y, z) ? h : '';
              }
            : f;
        }
      }
      let kept = [];
      for (const q of out) {
        if (test && !q.instances && (mode === true || q.j8plant)) {
          const g0 = q.geometry;
          q.geometry = inner.trim(g0, test, cut);
          lod.trim(q, g0);
        }
        if (q.geometry.index.length < 3) continue;
        q.name = `j8-${key}-${q.j8name || name}-${serial++}`;
        q.j8 = key;
        kept.push(q);
      }
      const leafy = kept.filter((q) => q.j8plant);
      if (leafy.length) {
        for (const q of leafy) {
          const h = lod.of(q);
          if (h) h.g = q.geometry;
        }
        const done = lod.refit(
          (await finishLate(leafy, ctx)).map((q) =>
            refit(q.mat !== 'leaf' && q.gen === 'understory' ? { ...q, gen: 'extra' } : q, leafy),
          ),
          leafy,
        );
        kept = [...kept.filter((q) => !q.j8plant), ...done];
      }
      let tris = 0;
      for (const q of kept) {
        q.castShadow = !!(q.cast ?? o.cast ?? false);
        q.noGI = !(o.gi ?? q.gi ?? false);
        if (o.noLod ?? q.noLod) q.noLod = true;
        else delete q.noLod;
        if (o.lod != null) q.lod = o.lod;
        if (o.boundsPad != null) q.boundsPad = o.boundsPad;
        delete q.j8name;
        delete q.j8plant;
        delete q.cast;
        delete q.gi;
        delete q.perf;
        q.j8 = key;
        q.hrPlantSkip = true;
        lod.settle(q);
        if (q.air === null) delete q.air;
        else if (o.air != null && q.air == null) q.air = o.air;
        if (s) q.j8src = s;
        if (follow && q.air == null && leafy1(q)) {
          q.air = airDefault(s, q);
          const b = { q, s, B: null, rigid: true };
          if (!(airBinds && !q.instances && moves(s.legacy))) prebind(b);
          tx.binds.push(b);
        } else if (q.air == null && tx.binds.length) {
          const b = tx.binds.find(
            (b) =>
              b.own &&
              (!s || b.s === s) &&
              !b.used &&
              b.B.length * 3 === q.geometry.position.length &&
              same(b.g.wind, q.geometry.wind),
          );
          if (b) {
            b.used = true;
            q.j8src ||= b.s;
            q.air = airDefault(b.s, q);
            tx.binds.push({ q, s: b.s, B: b.B, rigid: true });
          }
        } else if (
          q.air &&
          typeof q.air === 'object' &&
          q.air.from != null &&
          !q.air.skeleton &&
          (!q.air.local || q.air.placed) &&
          !AIR.mod
        ) {
          const a = q.air,
            bare = !moves(q.geometry.wind),
            behind = a.local ? null : sourceBehind(a.from);
          const f =
            behind ||
            loose(
              a.local
                ? fromList(a.from).map((p) => ({ mat: p.mat, geometry: xform(complete(p.geometry), a.placed) }))
                : a.from,
            );
          if (f && moves(f.legacy)) {
            const n = q.geometry.position.length / 3,
              last = f.geometry.position.length / 3 - 1;
            const B =
              a.src?.length === n
                ? Int32Array.from(a.src, (v) => Math.max(0, Math.min(v, last)))
                : bind(q.geometry, f, q.instances);
            if (bare || a.raw) q.geometry = carry({ ...q.geometry }, f, B, f.legacy);
            if (behind && a.limb == null) tx.binds.push({ q, s: behind, B, rigid: a.rigid !== false, caller: true });
          }
        }
        tris += trisOf(q);
      }
      for (const r of spr) {
        const B = r.sprays;
        for (let b = 0; b < B.length; b += 16) {
          const h =
            test &&
            (test((B[b] + B[b + 4]) / 2, (B[b + 1] + B[b + 5]) / 2, (B[b + 2] + B[b + 6]) / 2) ||
              test(B[b + 4], B[b + 5], B[b + 6]));
          if (h) {
            cut[h] += B[b + 9] * 2;
            B[b + 9] = 0;
          }
          tris += B[b + 9] * 2;
        }
        tx.recs.push({ ...r, hrKeep: true, hrPlantSkip: true, j8: key });
      }
      tx.parts.push(...kept);
      tx.added += tris;
      for (const k in cut) if (cut[k]) (st.cut ||= {})[k] = (st.cut[k] || 0) + cut[k];
      return { tris, parts: kept, cut };
    }
    async function replace(x, src, o = {}) {
      const L = targets(x).filter((it) => !it.q || (!gone(it.q) && (!it.q.e.locked || o.force)));
      if (!L.length) {
        hide(x, o);
        return null;
      }
      const first = L[0].q ? L[0].q.e : L[0].part,
        sel = { where: o.where, in: o.in, keepWood: o.keepWood };
      const s = srcOf(
        L.map((it) => (it.q ? it.q.e : it.part)),
        sel,
      );
      if (!s) return null;
      const made = typeof src === 'function' ? await src(first, s) : src;
      if (!made) return null;
      const mark = tx.undo.length,
        before = tx.removed;
      hide(
        L.map((it) => (it.q ? it.q.e : it.part)),
        o,
      );
      try {
        return await add(made, { ...o, from: o.from ?? s, src: undefined, _held: L });
      } catch (err) {
        while (tx.undo.length > mark) tx.undo.pop()();
        tx.removed = before;
        throw err;
      }
    }
    const blocked = (x, y, z, rep) => {
      const k = rep === undefined ? mine.length : rep;
      if (memo.k !== k)
        memo = { k, f: inner.tester(guards, null, inner.held(G, held(rep === undefined ? mine : targets(rep)))) };
      return memo.f(x, y, z);
    };
    const dense = (x) => {
      if (!lod.installed(link)) {
        refuse('dense: no level-of-detail system installed');
        return false;
      }
      tx.dense.push(
        typeof x === 'function'
          ? x
          : (L) => {
              for (const m of list(x)) L.add(m);
            },
      );
      return true;
    };
    return {
      ...H,
      name: key,
      team: e.team,
      part: e.part,
      engine: E,
      ctx,
      tune: t,
      stats: st,
      dense,
      j8seen: seen,
      list: select,
      get,
      find,
      parts: matchParts,
      geometry,
      hide,
      remove: hide,
      add,
      replace,
      near,
      camera,
      wind,
      blocked,
      source: (x, o) => srcOf(x, o),
      islands: (p, weld) => islands(p.geometry ? shapeOf(p) : p, weld),
      asset: (f) => new URL(`../../../assets/j8/${e.team}/${f}`, import.meta.url).href,
    };
  }
  for (const e of J) {
    const st = report(E, e),
      t1 = performance.now(),
      tx = { undo: [], parts: [], recs: [], binds: [], dense: [], removed: 0, added: 0 };
    try {
      await (e.run.own || e.run).call(e, make(e, st, tx));
      fresh.push(...tx.parts);
      recs.push(...tx.recs);
      lod.commit(E, e, tx.dense);
      binds.push(...tx.binds.filter((b) => b.q));
      st.removed += tx.removed;
      st.added += tx.added;
      st.parts = (st.parts || 0) + tx.parts.length;
    } catch (err) {
      while (tx.undo.length) tx.undo.pop()();
      fail(E, e, 'run', err);
    }
    st.ms = Math.round(performance.now() - t1);
  }
  for (const q of fresh) lod.sync(q);
  E.loadLog?.push(`j8: find ${findMs} ms, ${Math.round(performance.now() - t0)} ms ` + JSON.stringify(E.j8));
  return {
    forAir() {
      const bound = new Set(binds.filter((b) => !b.caller).map((b) => b.q));
      const L = fresh.filter((q) =>
        bound.has(q)
          ? airBinds && !q.instances && moves(q.j8src.legacy)
          : q.air === false
            ? false
            : q.air
              ? true
              : isPlant(q) && (!q.j8src || !moves(q.j8src.legacy)) && moves(q.geometry.wind),
      );
      if (airBinds)
        for (const b of binds)
          if (!b.B && !carriers.has(b.s) && b.s.pieces.some((c) => c.M)) {
            const g = b.s.geometry,
              c = {
                name: `j8-carrier-${carriers.size}`,
                j8: b.q.j8,
                mat: 'leaf',
                castShadow: false,
                geometry: { position: g.position.slice(), index: g.index, wind: b.s.legacy.slice() },
                air: { from: fromFor(b.s), shadow: 'none', rigid: false },
              };
            carriers.set(b.s, c);
            L.push(c);
          }
      noted = note(L);
      return L;
    },
    fromAir(out, before, L) {
      const { back, rest, more } = sortOut(before, L, out, noted);
      fresh.forEach((q, i) => {
        const n = back.get(q);
        if (!n) return;
        fresh[i] = n;
        after.set(q, n);
        if (rigged(n.geometry.wind)) sent.add(q);
      });
      for (const { p, host } of more) {
        p.j8 ||= host.j8;
        p.j8proxy = host.name;
        p.castShadow ??= true;
        p.noGI ??= true;
        p.hrPlantSkip = true;
        fresh.push(p);
      }
      return rest;
    },
    async finish(now, aired) {
      if (aired) {
        const map = new Map(),
          byPos = new Map();
        for (const p of now) if (p?.geometry) byPos.set(p.geometry.index, p);
        for (const p of live) {
          const q = byPos.get(p.geometry.index);
          if (q && q !== p) map.set(p, q);
        }
        riggedNow = map;
        const done = new Map(),
          refresh = (s) => {
            if (!done.has(s)) {
              let any = refreshWind(s, map);
              const c = carriers.get(s);
              if (c && rigged(c.geometry.wind)) {
                setWind(s, c.geometry.wind);
                any = true;
              }
              done.set(s, any);
            }
            return done.get(s);
          };
        const handled = airBinds && binds.some((b) => sent.has(b.q));
        for (const b of binds) {
          const any = refresh(b.s),
            q = after.get(b.q) || b.q;
          if (sent.has(b.q) || (handled && after.has(b.q))) continue;
          if (!b.B) {
            b.q = q;
            prebind(b);
          }
          if (!any) continue;
          const g = q.geometry,
            W = b.s.geometry.wind;
          if (b.B.length * 3 !== g.position.length) continue;
          const B = b.rigid
            ? rigid(
                {
                  ...g,
                  j8srcPos: b.s.geometry.position,
                  j8pos: q.instances ? xform({ position: g.position }, q.instances).position : null,
                },
                b.B,
                W,
              )
            : b.B;
          q.geometry = carry({ ...g }, b.s, B);
        }
        for (const q of fresh) if (q.j8src) refresh(q.j8src);
      } else for (const b of binds) if (!b.B) prebind(b);
      if (AIR.rest && !airBinds)
        try {
          AIR.rest(
            fresh.filter((q) => q.air && typeof q.air === 'object'),
            ctx,
          );
        } catch (e) {
          console.warn('j8 air: ' + e);
        }
      for (const q of fresh)
        if (q.j8dlod?.plant && q.j8dlod.opt?.levels && moves(q.geometry.wind)) lod.follow(q, (P) => nearest(P));
      if (recs.length) (E.canopyRecs ||= []).push(...recs);
      const S = (E.j8scene = scene({ E, ctx, edits, sprays, fresh, link, now }));
      await S.prepare();
      for (const q of fresh) if (q.j8src) keepRecipe(q.j8src, null, rebuild, riggedNow);
    },
  };
}

const same = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 97) if (a[i] !== b[i]) return false;
  return true;
};

function occupied(s) {
  const C = 0.05,
    cells = new Set(),
    P = s.geometry.position,
    I = s.geometry.index,
    k = (a, b, c) => ((a + 1024) * 2048 + (b + 512)) * 2048 + c + 1024;
  const put = (x, y, z) => cells.add(k(Math.floor(x / C), Math.floor(y / C), Math.floor(z / C)));
  for (let i = 0; i < P.length; i += 3) put(P[i], P[i + 1], P[i + 2]);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3,
      b = I[i + 1] * 3,
      c = I[i + 2] * 3;
    put((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3);
  }
  return (x, y, z) => {
    const a = Math.floor(x / C),
      b = Math.floor(y / C),
      c = Math.floor(z / C);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) if (cells.has(k(a + i, b + j, c + l))) return true;
    return false;
  };
}

function inherit(p, s, M, plant) {
  const g = p.geometry,
    real = s.parts.some((q) => !q.j8sprays) ? s.parts.filter((q) => !q.j8sprays) : s.parts;
  const own = real.filter((q) => q.mat === p.mat && (q.mat || q.material === p.material));
  const like = own.length ? own : real.filter((q) => isPlant(q) === plant || plant);
  if (!like.length) return;
  if (own.length && p.doubleSided == null && own[0].doubleSided != null) p.doubleSided = own[0].doubleSided;
  const miss = ['color', 'extra'].filter((c) => !g[c] && like[0].geometry[c]);
  if (own.length && !plant) for (const c of ['uv', 'wind']) if (!g[c] && like[0].geometry[c]) miss.push(c);
  if (!miss.length) return;
  const k0 = own.length ? p.mat || p.material : plant,
    F = (s.finds ||= new Map());
  let L = F.get(k0);
  if (!L) {
    const G = like.length > 1 ? join(like.map((q) => complete(q.geometry))) : like[0].geometry;
    F.set(k0, (L = { G, f: nearest(G.position) }));
  }
  const P = M ? xform({ position: g.position }, M).position : g.position,
    n = P.length / 3,
    B = new Int32Array(n);
  for (let i = 0; i < n; i++) B[i] = L.f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  p.geometry = { ...g };
  for (const c of miss) {
    const A = L.G[c];
    if (!A) continue;
    const k = CH[c],
      O = (p.geometry[c] = new Float32Array(n * k));
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) O[i * k + j] = A[B[i] * k + j];
  }
  if (miss.includes('color') && like[0].occlCoded && p.mat === 'leaf' && !p.material) p.occlCoded = 1;
}

function refit(q, before) {
  const was =
    before.find((b) => b === q) ||
    before.find((b) => b.name === q.name) ||
    before.find((b) => q.name?.startsWith(b.name + '-')) ||
    (before.length === 1 ? before[0] : null);
  if (!was) return q;
  if (was !== q) {
    for (const k of ['air', 'cast', 'gi', 'noLod', 'instances', 'boundsPad', 'lodBias', 'hardLod', 'noCull'])
      if (q[k] == null && was[k] != null) q[k] = was[k];
  }
  if (q.air && was.geometry !== q.geometry) q.air = remapAir(q.air, was.geometry, q.geometry);
  return q;
}
