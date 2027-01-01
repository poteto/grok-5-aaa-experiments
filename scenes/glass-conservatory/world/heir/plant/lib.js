import { joinCover } from '../../../fast/cpu/cover.js';

import { Garden, matcher, kindName, GROUPS } from './garden.js';
import { apply, OPS, isGeo } from './ops.js';
import { region, heightFn } from './region.js';
import { harvest, stockFor, loadKits, registerKit, GROWN } from './stock.js';
import { surface, faces } from './surface.js';
import * as Q from './queue.js';
import { hueOf } from './garden.js';
import { loadWorld, events, camera, oldGround, usePlan, planFor, plantable, waterD, waterY, sunDir } from './world.js';
import { find } from './find.js';
import { KINDS, about, aboutUp } from './util.js';

export {
  Garden,
  apply,
  OPS,
  region,
  heightFn,
  harvest,
  stockFor,
  loadKits,
  registerKit,
  loadWorld,
  events,
  camera,
  oldGround,
  find,
  KINDS,
  GROUPS,
  matcher,
  kindName,
  about,
  aboutUp,
  surface,
  faces,
  GROWN,
  hueOf,
  plantable,
  waterD,
  waterY,
  sunDir,
};

export const queue = Q.shared;
function api(E) {
  const edit = (...ops) => {
    for (const o of ops.flat()) if (o) Q.push(o, E);
    return ops[0];
  };
  return {
    edit,
    place: (plant, x, y, z, o = {}) =>
      edit({ seed: Q.count(E || o.engine || o.ctx) + 1, ...o, op: 'place', plant, at: [x, y ?? null, z] }),
    setGround: (ground, o = {}) =>
      edit(
        isGeo(ground) || typeof ground === 'string' || ground?.__surface
          ? { ...o, op: 'ground', on: ground }
          : { op: 'ground', in: 'all', ...o, ground },
      ),
    setGroundOn: (on, o = {}) => edit({ ...o, op: 'ground', on }),
    clear: (R, o = {}) => edit({ ...o, op: 'clear', in: R }),
    lift: (R, by, o = {}) => edit({ ...o, op: 'lift', in: R, by }),
    settle: (R, ground, o = {}) =>
      edit(
        (typeof R === 'string' && R !== 'all') || isGeo(R) || R?.__surface
          ? { ...(ground || {}), ...o, op: 'settle', on: R }
          : { ...o, op: 'settle', in: R, ground },
      ),
    scatter: (R, o = {}) =>
      edit(
        R && typeof R === 'object' && !Array.isArray(R) && (R.on != null || R.op) && !Object.keys(o).length
          ? { ...R, op: 'scatter' }
          : { ...o, op: 'scatter', in: R },
      ),
    cling: (o = {}) => edit({ ...o, op: 'cling' }),
    calm: (o = {}) => edit({ ...o, op: 'calm' }),
  };
}
export const { edit, place, setGround, setGroundOn, clear, lift, settle, scatter, cling, calm } = api(null);

export const forEngine = (ctx) => api(ctx?.engine || ctx);

export async function open(parts, ctx = {}, o = {}) {
  await joinCover(ctx.engine);
  await loadWorld();
  const G = new Garden(parts, { engine: ctx.engine, ctx, ...o });
  if (ctx.engine && o.inherit !== false && !!ctx.engine.hrPlantPlanned === G.planned) {
    if (ctx.engine.hrPlantLayers && !o.layers) G.layers.push(...ctx.engine.hrPlantLayers);
    if (ctx.engine.hrPlantKeepOut) G.keepOut.push(...ctx.engine.hrPlantKeepOut);
  }
  G.place = (plant, x, y, z, q = {}) => OPS.place(G, { seed: G.plants.length, ...q, plant, at: [x, y ?? null, z] });
  G.run = (ops) => apply(G, ops);
  return G;
}
export async function replant(parts, ctx = {}, ops = [], o = {}) {
  const t0 = performance.now(),
    G = await open(parts, ctx, o);
  if (o.layers) G.layers.push(...o.layers);
  if (o.ground) G.setGround('all', o.ground);
  if (o.on != null) OPS.ground(G, { on: o.on });
  const t1 = performance.now();
  await (o.hold || apply)(G, ops);
  G.stats.opsMs = Math.round(performance.now() - t1);
  const out = G.commit();
  if (ctx.engine && G.late && (G.layers.length || G.keepOut.length)) {
    ctx.engine.hrPlantLayers = G.layers.slice();
    ctx.engine.hrPlantKeepOut = G.keepOut.slice();
    ctx.engine.hrPlantPlanned = G.planned;
  }
  G.stats.ms = Math.round(performance.now() - t0);
  const report = { stats: G.stats, plants: census(G) };
  if (ctx.engine) {
    (ctx.engine.hrPlantRuns ||= []).push(report);
    ctx.engine.hrPlant = report;
  }
  if (o.log !== false) console.log('plant: ' + JSON.stringify(G.stats));
  o.done?.(G);
  return out;
}

export function census(G, o = {}) {
  const r2 = (v) => Math.round(v * 100) / 100,
    out = [];
  for (const p of G.plants) {
    if (p.dead && !o.dead) continue;
    if (!o.all && (p.s.litter || p.s.patch)) continue;
    const e = {
      id: p.id,
      kind: p.kind,
      species: p.species,
      root: p.root.map(r2),
      height: r2(p.height),
      radius: r2(p.radius),
      tris: p.tris,
      src: p.copy ? 'copy' : p.src,
    };
    for (const k of ['pot', 'stump', 'regrown', 'stamped', 'small', 'litter', 'patch']) if (p.s[k]) e[k] = 1;
    if (p.s.x) e.family = p.s.x;
    if (p.event) e.event = p.event;
    if (p.host) e.host = p.host.id;
    if (p.tags) e.tags = p.tags;
    out.push(e);
  }
  return out;
}

export function stageOf(ops, stage, def = 'late') {
  const out = [];
  for (const o of [].concat(ops || [])) {
    if (!o) continue;
    if (Array.isArray(o)) {
      out.push(...stageOf(o, stage, def));
      continue;
    }
    const s = o.stage || def;
    if (o.ops) {
      const inner = stageOf(o.ops, stage, s);
      if (inner.length) out.push({ ...o, ops: inner });
    } else if (s === stage) out.push(o);
  }
  return out;
}
