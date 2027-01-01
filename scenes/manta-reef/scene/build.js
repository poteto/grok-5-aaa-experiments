import { extrasAhead } from '../modules/extras/index.js';
import { startFast } from '../modules/fast/store.js';
import { prepareSeen } from './assembly.js';
import { earlySeen } from './assembly.js';

import * as layout from './layout.js';
import { deferPipelines } from '../engine/pipelines.js';
import { moduleOrder, beginAssembly, installShared, solveCamera, finishAssembly, sceneHooks } from './assembly.js';

const MODULES = [
  ['water', () => import('../modules/water/index.js')],
  ['reef', () => import('../modules/reef/index.js')],
  ['physics', () => import('../modules/physics/index.js')],
  ['soft', () => import('../modules/soft/index.js')],
  ['manta', () => import('../modules/manta/index.js')],
  ['fish', () => import('../modules/fish/index.js')],
  ['particles', () => import('../modules/particles/index.js')],
];

let REQUIRED = null;
async function moduleExists(name) {
  try {
    const r = await fetch(new URL(`../modules/${name}/index.js`, import.meta.url), { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}
async function loadRequired() {
  try {
    const r = await fetch(new URL('./modules.json', import.meta.url));
    if (r.ok) REQUIRED = await r.json();
  } catch {
    REQUIRED = null;
  }
}

export const DEFAULT_WATER_PARAMS = [
  0.3, 0.055, 0.025, 0, 0.1, 0.42, 0.62, 0, 0.06, 0.035, 0.022, 0, 0.05, 0.12, 0.14, 0,
];

const INDEPENDENT = new Set(['manta']);

let early = null;
function prefetch(options = {}) {
  startFast(options, ['lod', 'seen']);
  const only = options.modules || null;
  const required = loadRequired();
  const mods = new Map();
  const started = required.then(() => {
    for (const [name, load] of moduleOrder(MODULES, REQUIRED)) {
      if ((only && !only.includes(name)) || (REQUIRED && !REQUIRED.includes(name))) continue;
      const p = load();
      p.catch(() => {});
      mods.set(name, p);
    }
  });
  early = { required: started, mods };
}

export default async function build(engine, options = {}) {
  engine.duration = layout.DURATION;
  engine.setSun(layout.SUN_DIR_AIR, [1.0, 0.97, 0.92], 7.0);
  engine.waterParams.set(DEFAULT_WATER_PARAMS);
  engine.clearColor = [0.02, 0.12, 0.2, 1];
  const only = options.modules || null;
  const shared = { layout, mantaState: null, colliders: [] };
  const ctx = { engine, device: engine.device, options, layout, shared, quality: options.quality || 'high' };
  const loaded = [];
  const fetched = early;
  early = null;
  if (!fetched) startFast(options, ['lod', 'seen']);
  await (fetched ? fetched.required : loadRequired());
  await beginAssembly(ctx);
  const wanted = moduleOrder(MODULES, REQUIRED).filter(
    ([name]) => !(only && !only.includes(name)) && !(REQUIRED && !REQUIRED.includes(name)),
  );
  const loadOne = async (name, load) => {
    try {
      return await (fetched?.mods.get(name) || load());
    } catch (e) {
      if (!REQUIRED && !(await moduleExists(name))) {
        console.warn('module missing:', name);
        return null;
      }
      throw new Error(`module ${name} failed to load: ${(e && e.message) || e}`);
    }
  };
  const mods = await Promise.all(wanted.map(([name, load]) => loadOne(name, load)));
  const pre = mods.map((m) => (m && m.preload ? Promise.resolve(m.preload(ctx)) : undefined));
  pre.forEach((p) => p && p.catch(() => {}));
  const finishPipes = options.syncPipelines ? null : deferPipelines(engine.device);
  const ready = [],
    ahead = [];
  let prepared = false,
    started = false;
  const hold = wanted.findIndex(([name], k) => name === 'physics' && mods[k] && mods[k].BEFORE_EARLY !== false);
  const ctxFor = async (i) =>
    pre[i] || ready[i]
      ? { ...ctx, preloaded: pre[i] ? await pre[i] : undefined, prepared: ready[i] ? await ready[i] : undefined }
      : ctx;
  for (let i = 0; i < wanted.length; i++) {
    const name = wanted[i][0];
    if (!mods[i]) continue;
    if (name !== 'water' && !prepared) {
      prepared = true;
      await installShared(ctx, mods);
      extrasAhead(engine, options);
      for (let k = i; k < wanted.length; k++) {
        if (!mods[k] || !mods[k].prepare) continue;
        ready[k] = (async () => mods[k].prepare({ ...ctx, preloaded: pre[k] ? await pre[k] : undefined }))();
        ready[k].catch(() => {});
      }
    }
    if (prepared && !started && i > hold) {
      started = true;
      for (let k = i + 1; k < wanted.length; k++) {
        if (!mods[k] || !INDEPENDENT.has(wanted[k][0])) continue;
        ahead[k] = (async () => {
          const c = await ctxFor(k);
          await new Promise((r) => setTimeout(r, 0));
          return mods[k].default(c);
        })();
        ahead[k].catch(() => {});
      }
    }
    await solveCamera(ctx, name);
    const t0 = performance.now();
    const m = await (ahead[i] || mods[i].default(await ctxFor(i)));
    if (m) {
      m.name = m.name || name;
      engine.add(m);
      loaded.push({ name, ms: performance.now() - t0 });
      if (name === 'reef') earlySeen(ctx);
      if (name === 'physics') {
        const k = wanted.findIndex(([n]) => n === 'f8-surge');
        if (k > i && mods[k]?.startEarly) setTimeout(() => mods[k].startEarly(ctx), 0);
      }
    }
  }
  const tl = await finishAssembly(ctx);
  shared.surge?.release?.();
  if (shared.reefLate) {
    const t0 = performance.now();
    prepareSeen(ctx);
    await shared.reefLate;
    shared.reefLate = null;
    loaded.push({ name: 'lod', ms: performance.now() - t0 });
  }
  if (finishPipes) {
    const t0 = performance.now();
    await finishPipes();
    loaded.push({ name: 'pipelines', ms: performance.now() - t0 });
  }
  engine.updaters.push((state) => {
    const u = state.time / layout.DURATION;
    shared.mantaState = shared.mantaAt ? shared.mantaAt(u) : layout.mantaAt(u);
    state.manta = shared.mantaState;
  });
  return {
    duration: layout.DURATION,
    camera: layout.cameraAt,
    ...sceneHooks(ctx, tl),
    stats: () => ({ modules: loaded.map((l) => `${l.name}:${l.ms.toFixed(0)}ms`).join(' ') }),
    debugInfo: () => ({
      floor: layout.CHANNEL_FLOOR,
      surfaceY: 0,
      bommies: layout.BOMMIES,
      modules: loaded,
      manta: shared.mantaState,
    }),
  };
}
build.prefetch = prefetch;
