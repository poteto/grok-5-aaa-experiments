import { buildHierarchy, buildChain, pack, unpack } from './kit/lod.js';
import * as G from './geo.js';
import * as foliage from './foliage.js';
import * as deform from './deform.js';
import * as shade from './shade.js';
import * as store from './store.js';
import { defaultKeep } from './motion.js';
import { lodBake } from './bake.js';
import { attrOpts } from './attrs.js';

export const RATIOS = [0.5, 0.25, 0.12, 0.05];
export const CLUSTER_MIN = 20000;
const VERSION = 3;

const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function keepFor(g, kind, mat) {
  if (kind === 'foliage') return defaultKeep(g, 'foliage', { suffix: true });
  if (kind === 'deform') return defaultKeep(g, 'skinned', { suffix: true });
  return defaultKeep(g, /bark/.test(mat || '') ? 'bark' : 'hard', { suffix: true });
}

function solidChain(g, o) {
  const sep = G.idOf(g, o.keep);
  const c = buildChain(G.kitMesh(g), {
    ...(o.attr || {}),
    ratios: o.ratios || RATIOS,
    separate: sep || undefined,
    lockBorder: o.lockBorder,
    poses: o.poses,
    dropSmall: o.dropSmall ?? 0.5,
  });
  return {
    geometry: g,
    sphere: c.sphere,
    levels: c.levels.map((l) => ({ index: l.indices, error: l.error, tris: l.triangles })),
  };
}

const deformKeep = (K) =>
  (K || []).map((k) =>
    typeof k === 'string'
      ? k
          .replace(/:int$/, ':floor')
          .replace(/:class$/, '/0.0625')
          .replace(/:air$/, '/3.9')
      : k,
  );

function chainOf(g, kind, o) {
  const c =
    kind === 'foliage'
      ? foliage.foliageChain(g, given({ ...o, deferSteps: true }))
      : kind === 'deform'
        ? deform.deformChain(g, given({ ...o, keep: deformKeep(o.keep) }))
        : solidChain(g, o);
  return tidy(c);
}

function carry(b, kind, o) {
  filter(b, kind, o);
  if (kind === 'foliage')
    for (const q of b.groups) {
      const plans = q.plans;
      delete q.plans;
      if (plans) {
        q.levels = q.levels.map((l, i) => (plans[i] ? { ...l, plan: plans[i] } : l));
        foliage.addSteps(q);
        tidy(q);
      }
    }
  return b;
}
function filter(b, kind, o) {
  if (kind === 'deform' || o.carry === false) return b;
  const side = !!(b.geometry.sun || b.geometry.rough);
  if (side && !b.geometry.rough) b.geometry = { ...b.geometry, rough: new Float32Array(G.nv(b.geometry)) };
  const before = b.geometry;
  try {
    const c = shade.carryShade(
      { geometry: b.geometry, groups: b.groups },
      given({
        kind,
        keep: o.keep,
        pieces: o.pieces,
        coded: o.coded,
        share: true,
        from: kind === 'foliage' ? 2 : 1,
        spread: side,
        widen: side,
        ...(typeof o.carry === 'object' ? o.carry : {}),
      }),
    );
    b.geometry = { ...c.geometry };
    delete b.geometry.spread;
    b.groups = c.groups;
  } catch (e) {
    b.geometry = before;
    console.warn('dlod carry:', e);
  }
  return b;
}

function tidy(c) {
  let err = 0;
  const L = c.levels.filter((l) => l.index?.length >= 3);
  if (L.some((l) => l.plan)) c.plans = L.map((l) => l.plan || null);
  c.levels = L.map((l, i) => {
    err = i ? Math.max(err * 1.02, l.error || 0, 1e-7) : 0;
    return {
      index: l.index instanceof Uint32Array ? l.index : Uint32Array.from(l.index),
      error: err,
      tris: l.index.length / 3,
    };
  });
  c.sphere = Array.from(c.sphere || G.sphereOf(c.geometry.position, c.levels[0].index));
  return c;
}

function rejoin(g, parts, chains) {
  const extra = chains.reduce((a, c, i) => a + G.nv(c.geometry) - parts[i].map.length, 0),
    n0 = G.nv(g);
  const geo = { ...g };
  if (extra)
    for (const [k, s] of G.channels(g)) {
      const B = (geo[k] = new Float32Array((n0 + extra) * s));
      B.set(g[k]);
      let at = n0;
      chains.forEach((c, i) => {
        const m = parts[i].map.length,
          e = G.nv(c.geometry) - m;
        if (c.geometry[k]) B.set(c.geometry[k].subarray(m * s, (m + e) * s), at * s);
        at += e;
      });
    }
  let at = n0;
  const groups = chains.map((c, i) => {
    const map = parts[i].map,
      m = map.length,
      off = at - m;
    at += G.nv(c.geometry) - m;
    return {
      sphere: c.sphere,
      plans: c.plans,
      levels: c.levels.map((l) => ({ ...l, index: l.index.map((v) => (v < m ? map[v] : v + off)) })),
    };
  });
  return { type: 'chain', geometry: geo, groups };
}

function fillFrom(g, src) {
  const miss = G.channels(g).filter(([k]) => k !== 'position' && k !== 'normal' && (k === 'wind' || !src[k]));
  if (!miss.length) return;
  const near = G.nearestIndex(g.position),
    P = src.position,
    n = P.length / 3,
    M = new Int32Array(n);
  for (let i = 0; i < n; i++) M[i] = Math.max(0, near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  for (const [k, s] of miss) {
    const A = (src[k] = new Float32Array(n * s));
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) A[i * s + c] = g[k][M[i] * s + c];
  }
}

function supplied(g, list0, kind, o) {
  let list = list0.map((l) =>
    ArrayBuffer.isView(l) || Array.isArray(l)
      ? { index: l }
      : { ...l, index: l.index || l.indices, error: l.error ?? l.err },
  );
  const f = list[0],
    fn = (f.index || f.geometry?.index)?.length;
  if (f.geometry === g || (fn === g.index.length && !f.error && list.length > 1)) list = list.slice(1);
  if (kind === 'deform' && list.every((l) => !l.geometry))
    return tidy(deform.deformChain(g, given({ ...o, levels: list })));
  const geos = [g],
    at = [];
  for (const l of list) {
    if (l.geometry && l.geometry !== g) {
      at.push(geos.length);
      geos.push(G.normalize(l.geometry));
    } else at.push(0);
  }
  for (let i = 1; i < geos.length; i++) fillFrom(g, geos[i]);
  const { geometry, offsets } = geos.length > 1 ? G.concat(geos) : { geometry: g, offsets: [0] };
  const levels = [{ index: g.index, error: 0 }];
  list.forEach((l, i) => {
    const src = geos[at[i]],
      I = Uint32Array.from(l.index || src.index),
      off = offsets[at[i]];
    const error = l.error ?? shade.measureError(g, at[i] ? src : I);
    if (off) for (let k = 0; k < I.length; k++) I[k] += off;
    levels.push({ index: I, error });
  });
  return tidy({ geometry: { ...geometry, index: g.index }, levels, sphere: G.sphereOf(g.position, g.index) });
}

export function buildLevels(job) {
  let g = G.normalize(job.geometry);
  const kind = job.kind || 'solid',
    leafy = kind === 'foliage' || (kind === 'deform' && !!(job.foliage ?? job.rig?.foliage));
  if (job.shade && (!g.ao || (job.shade.sunDir && !g.sun))) {
    const s = lodBake(g, { kind: leafy ? 'leaf' : kind === 'deform' ? 'body' : 'solid', ...job.shade });
    g = { ...g, ao: g.ao || s.ao, ...(s.sun || g.sun ? { sun: g.sun || s.sun } : {}) };
  }
  const rig = job.rig || {};
  let keep = job.keep || rig.keep || keepFor(g, kind, job.mat);
  if (job.keep && rig.keep)
    keep = [
      ...rig.keep,
      ...deformKeep(job.keep).filter((k) => !rig.keep.includes(k) && (typeof k !== 'string' || deform.actsAsId(g, k))),
    ];
  const o = {
    ...rig,
    ...given({
      ratios: job.ratios || RATIOS,
      keep,
      lockBorder: job.lockBorder || rig.lockBorder,
      poses: job.poses,
      pin: job.pin,
      pieces: job.pieces,
      carry: job.carry,
      dropSmall: job.dropSmall,
      foliage: kind === 'deform' ? leafy : undefined,
      coded: !!job.coded,
    }),
    ...(job.opts || {}),
  };
  if (kind === 'solid' && job.attrs !== false && !job.full && !job.levels?.length) {
    try {
      const fine = !!(job.vertexShade || g.ao || g.sun);
      if (fine || job.attrs)
        o.attr = attrOpts(g, { coded: !!job.coded, ...(typeof job.attrs === 'object' ? job.attrs : {}) });
    } catch (e) {
      console.warn('dlod attrs:', e);
    }
  }
  const one = (c) => ({
    type: 'chain',
    geometry: c.geometry,
    groups: [{ sphere: c.sphere, levels: c.levels, plans: c.plans }],
  });
  if (job.full) return one(tidy({ geometry: g, levels: [{ index: g.index, error: 0 }] }));
  if (job.levels?.length) return one(supplied(g, job.levels, kind, o));
  const n = G.tris(g);
  if (kind === 'solid' && !job.instanced && (job.clusters ?? n >= CLUSTER_MIN)) {
    const sep = G.idOf(g, o.keep);
    const h = buildHierarchy(G.kitMesh(g), {
      ...(o.attr || {}),
      clusterSize: job.clusterSize || 128,
      separate: sep || undefined,
      lockBorder: o.lockBorder,
      dropSmall: o.dropSmall ?? 0.5,
    });
    return { type: 'clusters', geometry: g, h };
  }
  if (kind === 'deform') {
    const parts =
      job.parts ||
      ((leafy && n > 40000 && job.groups !== 1) || job.groups > 1
        ? deform.splitGroups(
            g,
            given({
              pin: o.pin,
              rest: o.rest,
              skin: o.skin,
              groups: job.groups,
              maxTris: job.groups ? undefined : 30000,
            }),
          )
        : null);
    if (parts?.length > 1)
      return {
        type: 'chain',
        geometry: g,
        groups: parts.map((p) => {
          const c = chainOf(g, kind, { ...o, ...(p.opts || {}), index: p.index, pin: p.pin || o.pin });
          return { sphere: c.sphere, levels: c.levels };
        }),
      };
    const c = chainOf(g, kind, o);
    if (c.levels[0].index !== g.index) c.geometry = { ...g, index: c.levels[0].index };
    return one(c);
  }
  if (kind === 'foliage' && !job.instanced && job.groups !== 1 && (n > 40000 || job.groups > 1)) {
    const parts = foliage.splitPieces(
      g,
      given({ groups: job.groups || Math.min(16, Math.ceil(n / 30000)), keep: o.keep, pieces: o.pieces }),
    );
    if (parts.length > 1) {
      const sub = (A, map, s) => {
        const B = new A.constructor(map.length * s);
        for (let i = 0; i < map.length; i++) for (let k = 0; k < s; k++) B[i * s + k] = A[map[i] * s + k];
        return B;
      };
      const cs = parts.map((p) =>
        chainOf(p.geometry, kind, {
          ...o,
          poses: o.poses?.map((q) => sub(q, p.map, 3)),
          pieces: o.pieces && sub(o.pieces, p.map, 1),
        }),
      );
      return carry(rejoin(g, parts, cs), kind, o);
    }
  }
  return carry(one(chainOf(g, kind, o)), kind, o);
}

export function fingerprint(job) {
  const g = job.geometry;
  let h = 2166136261 | 0,
    h2 = 0x9e3779b9 | 0;
  const mix = (v) => {
    h = Math.imul(h ^ v, 16777619);
    h2 = (Math.imul(h2 ^ v, 0x85ebca6b) + 0x27d4eb2f) | 0;
  };
  const arr = (A) => {
    if (!A || !ArrayBuffer.isView(A)) {
      mix(7);
      return;
    }
    const U =
      A.BYTES_PER_ELEMENT === 4
        ? new Uint32Array(A.buffer, A.byteOffset, A.length)
        : new Uint8Array(A.buffer, A.byteOffset, A.byteLength);
    mix(U.length);
    const n = U.length,
      st = Math.max(1, (n / 50000) | 0);
    let a = h,
      b = h2;
    for (let i = 0; i < n; i += st) {
      const v = U[i];
      a = Math.imul(a ^ v, 16777619);
      b = (Math.imul(b ^ v, 0x85ebca6b) + 0x27d4eb2f) | 0;
    }
    h = a;
    h2 = b;
  };
  for (const k of ['position', 'normal', 'index', 'color', 'wind', 'extra', 'uv', 'ao', 'sun', 'rough']) arr(g[k]);
  arr(job.pin || job.rig?.pin);
  arr(job.pieces);
  arr(job.rig?.index);
  arr(job.rig?.rest);
  for (const p of job.poses || job.rig?.poses || []) arr(p);
  for (const p of job.parts || []) arr(p.index);
  for (const l of job.levels || []) {
    arr(l.index || l.indices || l);
    arr(l.geometry?.position);
    mix(Math.round((l.error || 0) * 1e7));
  }
  for (const c of JSON.stringify([
    VERSION,
    job.kind,
    job.mat,
    job.foliage,
    !!job.instanced,
    job.keep,
    job.rig?.keep,
    job.ratios,
    job.lockBorder,
    job.shade,
    job.groups,
    job.clusters,
    job.carry,
    job.dropSmall,
    job.coded,
    job.opts,
    job.attrs,
    job.vertexShade,
  ]))
    mix(c.charCodeAt(0));
  return (h >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

export function encodeLevels(job, b) {
  const src = job.geometry,
    g = b.geometry,
    n0 = G.nv(src),
    n1 = G.nv(g);
  const baked = {},
    more = {};
  for (const [k, s] of G.channels(g)) {
    if (!src[k]) baked[k] = g[k].slice(0, n0 * s);
    if (n1 > n0) more[k] = g[k].slice(n0 * s);
  }
  return store.encode({
    print: fingerprint(job),
    type: b.type,
    baked,
    more: n1 > n0 ? more : null,
    h: b.h ? pack(b.h) : null,
    groups: b.groups?.map((q) => ({
      sphere: Array.from(q.sphere),
      levels: q.levels.map((l) => ({ index: l.index, error: l.error, tris: l.tris })),
    })),
  });
}

export function decodeLevels(job, bytes, print, stored) {
  const s = stored || store.decode(bytes);
  if (s.print !== (print || fingerprint(job))) return null;
  const geo = { ...G.normalize(job.geometry), ...s.baked };
  if (s.more)
    for (const k in s.more) {
      const A = geo[k],
        B = s.more[k];
      if (!A) return null;
      const C = new Float32Array(A.length + B.length);
      C.set(A);
      C.set(B, A.length);
      geo[k] = C;
    }
  return s.type === 'clusters'
    ? { type: 'clusters', geometry: geo, h: unpack(s.h) }
    : { type: 'chain', geometry: geo, groups: s.groups };
}
