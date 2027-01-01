/*shiponce:*/ import { bound as soBound } from '../../lib/shiponce.js';
/*/shiponce*/

import * as k from './kit.js';
import * as PR from './profile.js';
import { Fine, finish } from './fine.js';
import { denseRim } from './rim.js';
import { denseRail, RAIL_FINISHES } from './raildense.js';
import { x13hardTag } from './x13hard-wear.js';
import { x13dhardShip } from './x13dhard-ship.js';

export const LEVELS = {
  rim: { errors: [0, 0.0024, 0.0055], far: null, reach: 0.012 },
  rail: { errors: [0, 0.002], far: 0.004, reach: 0.01 },
};
const keyOf = (name) => String(name).replace(/^ss-/, '').split('#').slice(0, 2).join('#').replace(/#$/, '');
/*                                                                       */
export function splitZone(model, zone, name) {
  const take = model.parts.filter((p) => p.shipZone === zone),
    keep = model.parts.filter((p) => p.shipZone !== zone);
  if (!take.length) return [model, null];
  return [subset(model, keep, model.name), subset(model, take, name)];
}
function subset(model, parts, name) {
  const keepZone = name === model.name;
  const S = model.mesh,
    map = new Int32Array(S.positions.length / 3).fill(-1);
  let nv = 0,
    ni = 0;
  for (const p of parts) ni += p.count;
  const I = new Uint32Array(ni),
    src = [];
  const out = [];
  let o = 0;
  parts.forEach((p, id) => {
    const start = o;
    for (let i = p.start; i < p.start + p.count; i++) {
      const v = S.indices[i];
      if (map[v] < 0) {
        map[v] = nv++;
        src.push(v, id);
      }
      I[o++] = map[v];
    }
    const q = { ...p, id, start, name: 'ss-' + keyOf(p.name) };
    if (!keepZone) delete q.shipZone;
    out.push(q);
  });
  const M = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv),
    partIds: new Uint32Array(nv),
    indices: I,
  };
  const mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < nv; i++) {
    const v = src[i * 2];
    for (let c = 0; c < 3; c++) {
      const x = S.positions[v * 3 + c];
      M.positions[i * 3 + c] = x;
      M.normals[i * 3 + c] = S.normals[v * 3 + c];
      if (x < mn[c]) mn[c] = x;
      if (x > mx[c]) mx[c] = x;
    }
    M.uvs[i * 2] = S.uvs[v * 2];
    M.uvs[i * 2 + 1] = S.uvs[v * 2 + 1];
    M.edges[i] = S.edges[v];
    M.ao[i] = S.ao[v];
    M.partIds[i] = src[i * 2 + 1];
  }
  return {
    ...model,
    name,
    mesh: M,
    parts: out,
    triangles: ni / 3,
    bounds: { min: mn, max: mx },
    meta: { ...model.meta },
  };
}
/*                                                                        */
function carryAO(base, mesh) {
  const B = base.mesh,
    cs = 0.06,
    grid = new Map(),
    key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  for (let i = 0; i < B.ao.length; i++) {
    const x = Math.floor(B.positions[i * 3] / cs),
      y = Math.floor(B.positions[i * 3 + 1] / cs),
      z = Math.floor(B.positions[i * 3 + 2] / cs),
      h = key(x, y, z);
    const e = grid.get(h);
    if (e) {
      e[0] += B.ao[i];
      e[1]++;
    } else grid.set(h, [B.ao[i], 1]);
  }
  const memo = new Map();
  for (let i = 0; i < mesh.ao.length; i++) {
    const x = Math.floor(mesh.positions[i * 3] / cs),
      y = Math.floor(mesh.positions[i * 3 + 1] / cs),
      z = Math.floor(mesh.positions[i * 3 + 2] / cs),
      h = key(x, y, z);
    let v = memo.get(h);
    if (v === undefined) {
      let s = 0,
        n = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const e = grid.get(key(x + a, y + b, z + c));
            if (e) {
              const w = a || b || c ? 1 : 4;
              s += (e[0] / e[1]) * w;
              n += w;
            }
          }
      v = n ? s / n : 1;
      memo.set(h, v);
    }
    mesh.ao[i] *= v;
  }
}
const cache = new Map();
/*                                                                   */
function level(base, id, q, gen, ao) {
  const ck = id + '@' + q;
  let d = cache.get(ck);
  if (!d) {
    const K = new Fine(11, q);
    gen(K);
    d = finish(K, base.name + '-dense' + q);
    if (ao) carryAO(base, d.mesh);
    cache.set(ck, d);
  }
  const ids = new Map(base.parts.map((p, i) => [keyOf(p.name), i]));
  const remap = d.parts.map((p) => {
    const i = ids.get(keyOf(p.name));
    if (i === undefined) {
      console.warn('ship: no base part for', p.name);
      return 0;
    }
    return i;
  });
  const partIds = new Uint32Array(d.mesh.partIds.length);
  for (let i = 0; i < partIds.length; i++) partIds[i] = remap[d.mesh.partIds[i]];
  return {
    ...d.mesh,
    partIds,
    _parts: d.parts.map((p, i) => ({ i: remap[i], start: p.start, count: p.count, bounds: p.bounds })),
    _bounds: d.bounds,
  };
}
/*                                                                                                         */
function shown(base, L) {
  const { _parts, _bounds, ...mesh } = L;
  const parts = _parts.map((p, i) => ({ ...base.parts[p.i], id: i, start: p.start, count: p.count, bounds: p.bounds }));
  const ids = new Map(_parts.map((p, i) => [p.i, i]));
  mesh.partIds = mesh.partIds.map((v) => ids.get(v));
  return {
    ...base,
    name: base.name + '-dense',
    mesh,
    parts,
    triangles: mesh.indices.length / 3,
    bounds: _bounds,
    meta: { ...base.meta },
  };
}
/* 
                                                                                                            
                       
 */
/*shiponce:export%20function%20withDense(base%2C%20kind%2C%20id%2C%20gen%2C%20mode%2C%20%7B%20ao%20%3D%20false%20%7D%20%3D%20%7B%7D)%20%7B*/ export function withDense(
  base,
  kind,
  id,
  gen,
  mode,
  o = {},
) {
  const r = soWithDense(base, kind, id, gen, mode, o);
  if (r === base) soBound(r, (c) => soWithDense(c, kind, id, gen, mode, o));
  return r;
}
function soWithDense(base, kind, id, gen, mode, { ao = false } = {}) {
  /*/shiponce*/
  if (mode === false || mode === 'off' || !base) return base;
  const spec = LEVELS[kind];
  x13hardTag(base, kind);
  if (mode === 'show' || typeof mode === 'number')
    return shown(base, level(base, id, mode === 'show' ? 0 : Math.min(spec.errors.length - 1, mode), gen, ao));
  const strip = (L, error) => {
    const { _parts, _bounds, ...m } = L;
    return { ...m, error };
  };
  base.dense = {
    reach: spec.reach,
    ...(spec.far == null ? { far: 'last' } : { far: 'base', farError: spec.far }),
    team: 'owner',
    keepSmall: true,
    shadow: 'same',
    build: (info) => {
      const px = (info?.pixel ?? 0) * 0.5;
      let q0 = 0;
      while (q0 < spec.errors.length - 1 && spec.errors[q0 + 1] <= px) q0++;
      const levels = [];
      for (let q = q0; q < spec.errors.length; q++) {
        const L = level(base, id, q, gen, ao);
        if (
          !levels.length &&
          q < spec.errors.length - 1 &&
          info?.budget > 0 &&
          L.indices.length / 3 > info.budget * 1.5
        )
          continue;
        levels.push(strip(L, levels.length ? spec.errors[q] : 0));
      }
      return { levels };
    },
  };
  x13dhardShip(base, kind, id, gen, ao ? carryAO : null);
  return base;
}
export const rimGen = (top) => (K) => denseRim(K, PR.OPENINGS[0], top);
/*                                                       */
export function railModels(plan, build, seed, mode) {
  const out = [];
  plan.forEach((q, i) => {
    const K = new k.Kit(seed + i, 0);
    if (!q.short)
      for (const m of RAIL_FINISHES) k.box(K.g(m), 0.001, 0.001, 0.001, k.G.xfP(q.frame, [q.x0 + 0.03, 0, 0]));
    build(K, [q]);
    const id = i ? 'ship-rails-' + q.r.id : 'ship-rails',
      base = K.build(id);
    if (!base.triangles) return;
    const key = 'rail' + JSON.stringify([q.r, q.ends, q.mids]);
    out.push({ id, model: q.short ? base : withDense(base, 'rail', key, (F) => denseRail(F, q), mode) });
  });
  return out;
}
/*
 */
export function denseMode(cfg) {
  const G = globalThis.__cfg || {};
  const v = cfg?.dense ?? cfg?.shipDense ?? G.shipDense ?? G.outside?.ship?.dense;
  if (v !== undefined && v !== null) return v === 'off' || v === 'false' ? false : v;
  if (globalThis.__dense?.on === false) return false;
  const g = G.lod ?? G.config?.lod;
  if (
    G.dense === false ||
    g === false ||
    g === 0 ||
    g === 'off' ||
    g?.dense === false ||
    g?.on === false ||
    g?.off === true ||
    g?.enabled === false ||
    g?.teams?.owner === false ||
    cfg?.lod === false
  )
    return false;
  return true;
}
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'ship-dense',
  () => {
    cache.clear();
  },
]);
