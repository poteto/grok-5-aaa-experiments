import { buildClearance } from './lib/clearance.js';
import { getPool, disposePool } from './lib/pool.js';
import { buildQueries, substrateView } from './lib/query.js';
import { flushBakes } from './lib/bake.js';
import * as terrainMod from './terrain/index.js';
import * as sandMod from './sand/index.js';
import * as coralMod from './corals/index.js';
import { lodAttach } from './lod/attach.js';

const guard = (p) => {
  p = Promise.resolve(p);
  p.catch(() => {});
  return p;
};

function start(ctx) {
  const rctx = { ...ctx, clearance: buildClearance(ctx.layout) };
  const terrainPre = guard(terrainMod.preloadTerrain?.(rctx));
  const sandPre = guard(sandMod.preloadSand?.(rctx));
  getPool().prime(coralMod.WORKERS || []);
  const coralPre = guard(coralMod.preloadCorals?.(rctx));
  return { rctx, terrainPre, sandPre, coralPre };
}
export function preload(ctx) {
  return start(ctx);
}

function preparePipes(pre) {
  if (pre.pipes) return;
  pre.pipes = true;
  const { rctx } = pre;
  guard((async () => terrainMod.prepareTerrain?.(rctx))());
  guard((async () => sandMod.prepareSand?.(rctx))());
  guard((async () => coralMod.prepareCorals?.(rctx, pre.coralPre))());
}
export function prepare(ctx) {
  if (ctx.preloaded) preparePipes(ctx.preloaded);
}

function adapt(list) {
  const W = 12;
  let n = 0;
  for (const c of list) n += c.slabs.length;
  const S = new Float32Array(n * W),
    start = new Int32Array(list.length + 1);
  let o = 0;
  const colonies = list.map((c, i) => {
    const [x, y, z] = c.base,
      [ax, ay, az] = c.axis || [0, 1, 0];
    let lo = Infinity,
      hi = -Infinity,
      R = 0;
    for (const [h0, h1] of c.slabs) {
      lo = Math.min(lo, h0);
      hi = Math.max(hi, h1);
    }
    const mid = (lo + hi) / 2,
      o0 = o;
    const slabs = c.slabs.map(([h0, h1, r], k) => {
      const m = (h0 + h1) / 2,
        hh = Math.max((h1 - h0) / 2, 0.005);
      const s0 = k ? h0 : h0 - 0.1,
        sm = (s0 + h1) / 2,
        sh = Math.max((h1 - s0) / 2, 0.005);
      R = Math.max(R, Math.abs(sm) + Math.hypot(sh, r));
      S.set([x + ax * sm, y + ay * sm, z + az * sm, sh, r, ax, ay, az, x, y, z], o);
      o += W;
      return { x: x + ax * m, y: y + ay * m, z: z + az * m, hh, r: r * (c.solid ?? 1) };
    });
    for (let s = o0; s < o; s += W) S[s + 11] = R;
    start[i + 1] = o;
    return { B: [0, 0, 0, ax, ay, az], cx: x + ax * mid, cy: y + ay * mid, cz: z + az * mid, R: 0, slabs };
  });
  return { colonies, seats: { S, start } };
}

export default async function create(ctx) {
  const t0 = performance.now();
  const timing = {};
  const mark = (k, t) => {
    timing[k] = Math.round(performance.now() - t);
  };
  const pre = ctx.preloaded || start(ctx);
  preparePipes(pre);
  const rctx = { ...ctx, clearance: pre.rctx.clearance, preloaded: undefined, prepared: undefined };
  let t = performance.now();
  let sand = null,
    com = null,
    ahead = 0;
  const onFloor = async (floor) => {
    const t1 = performance.now();
    sand = await sandMod.createSand(rctx, floor, await pre.sandPre);
    mark('sand', t1);
    const t2 = performance.now();
    com = await coralMod.settleCorals(rctx, substrateView(floor, sand), true);
    ahead = performance.now() - t2;
  };
  const terrain = await terrainMod.createTerrain(rctx, await pre.terrainPre, onFloor);
  mark('terrain', t + ahead + timing.sand);
  t = performance.now() - ahead;
  const view = substrateView(terrain, sand);
  const corals = await coralMod.createCorals(rctx, view, await pre.coralPre, com);
  com = null;
  mark('corals', t);
  t = performance.now();
  pre.terrainPre = pre.sandPre = pre.coralPre = null;
  await flushBakes(ctx.device || ctx.engine.device);
  mark('bakes', t);
  const { colonies, seats } = adapt(corals.colonies || []);
  seats.tint = corals.tint;
  terrain.settle?.(seats);
  const late = corals.lod?.pending,
    pool = getPool(),
    stop = () => disposePool(pool);
  if (late) {
    corals.lod.built?.(stop);
    late.then(stop, stop);
  } else disposePool();
  const anchors = (ctx.layout.ANEMONE_ANCHORS || []).map((a) => {
    const s = view.surfaceAt(a.x, a.z);
    return {
      pos: [a.x, s.y, a.z],
      normal: [...s.normal],
      size: a.size,
      kind: 'anemone',
      exposure: 0.8,
      ao: s.ao ?? 1,
      species: a.species,
      anchor: true,
    };
  });
  const parts = [terrain, sand, corals];
  ctx.shared.reef = buildQueries(terrain, sand, {
    colonies: corals.swim ? adapt(corals.swim).colonies : colonies,
    attachPoints: [...anchors, ...(corals.attachPoints || [])],
  });
  ctx.shared.reefHabitat = terrain.habitat;
  if (terrain.monument) ctx.shared.monument = terrain.monument.field;
  timing.total = Math.round(performance.now() - t0);
  console.log(
    'reef timing',
    JSON.stringify(timing),
    JSON.stringify({ terrain: terrain.stats, sand: sand.stats, corals: corals.stats }),
  );
  const api = {
    name: 'reef',
    timing,
    parts: { terrain, sand, corals },
    preUpdate(state) {
      for (const p of parts) p.preUpdate?.(state);
    },
    update(enc, state) {
      for (const p of parts) p.update?.(enc, state);
    },
    staticCasters: [
      { name: 'reef.terrain', part: terrain },
      { name: 'reef.corals', part: corals },
    ],
    drawShadow(pass, c, state) {
      for (const p of parts) if (!ctx.engine.cachesShadow?.(p)) p.drawShadow?.(pass, c, state);
      terrain.drawLiveShadow?.(pass, c);
    },
    drawOpaque(pass, state) {
      for (const p of parts) p.drawOpaque?.(pass, state);
    },
    dispose() {
      for (const p of parts) p.dispose?.();
      if (late) stop();
    },
  };
  await lodAttach(rctx, api);
  if (late) {
    api.late = late;
    ctx.shared.reefLate = late;
  }
  return api;
}
