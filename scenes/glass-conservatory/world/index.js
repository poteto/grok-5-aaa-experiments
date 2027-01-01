import { GENS } from './gens.js';
import { drop as dropAhead, dropLater } from '../fast/cpu/early.js';
import { holdBack, release, genIdle, stopJobs, helpGens, helpWith } from '../fast/cpu/job.js';
import { loadAhead, loadRest } from '../fast/cpu/ahead.js';
import { startHabitat } from '../fast/cpu/habitat.js';
import { startSprays } from '../fast/cpu/sprays.js';
import { dropPalms } from '../fast/cpu/palm.js';
import { habitatOn } from '../engine/spd/load/habitat.js';
import { init as heirInit } from './heir/index.js';
import { DURATION } from './layout.js';
import { PERF } from '../engine/perf/config.js';
import materials from './materials/module.js';
import lighting from './lighting/module.js';
import anim from './anim/module.js';
import fx from './fx/module.js';
import structures from './structures/module.js';
import plants from './plants/module.js';
import physics from './physics/module.js';
import camera from './camera/module.js';
import perf from './perf/module.js';
import squall from './squall/module.js';
import sprays from './sprays/module.js';
import foliage from './focus/foliage/module.js';
import foliageLate from './focus/foliage/late.js';
import surfaces from './focus/surfaces/module.js';
import surfacesLate from './focus/surfaces/late.js';
import water from './focus/water/module.js';
import waterLate from './focus/water/late.js';
import engineSlot from './focus/engine/module.js';
import engineLate from './focus/engine/late.js';
import creatureSlot from './focus/creature/module.js';
import creatureLate from './focus/creature/late.js';
import motionSlot from './focus/motion/module.js';
import motionLate from './focus/motion/late.js';
import { noteScene } from '../fast/shaders/index.js';
import lightSlot from './focus/light/module.js';
import lightLate from './focus/light/late.js';
const ORDER = [
  ['structures', structures],
  ['plants', plants],
  ['materials', materials],
  ['foliage', foliage],
  ['surfaces', surfaces],
  ['water', water],
  ['engine', engineSlot],
  ['creature', creatureSlot],
  ['motion', motionSlot],
  ['light', lightSlot],
  ['physics', physics],
  ['fx', fx],
  ['squall', squall],
  ['anim', anim],
  ['foliage-late', foliageLate],
  ['surfaces-late', surfacesLate],
  ['water-late', waterLate],
  ['engine-late', engineLate],
  ['creature-late', creatureLate],
  ['motion-late', motionLate],
  ['light-late', lightLate],
  ['camera', camera],
  ['perf', perf],
  ['sprays', sprays],
  ['lighting', lighting],
];
import dlod from './dlod/module.js';
ORDER.push(['dlod', dlod]);
const ENVS = [
  materials,
  lighting,
  anim,
  fx,
  structures,
  plants,
  physics,
  camera,
  perf,
  foliage,
  foliageLate,
  surfaces,
  surfacesLate,
  water,
  waterLate,
  engineSlot,
  engineLate,
  creatureSlot,
  creatureLate,
  motionSlot,
  motionLate,
  lightSlot,
  lightLate,
];

export function startGeneration(engine) {
  noteScene(engine);
  heirInit(engine);
  for (const [k, v] of Object.entries(engine.options?.tune || {}))
    if (k.startsWith('gen.') && engine.genOpts && engine.genOpts[k.slice(4)] == null) engine.genOpts[k.slice(4)] = v;
  const names = Object.keys(GENS)
      .filter((n) => !engine.only || engine.only.includes(n))
      .sort((a, b) => PERF.first.includes(b) - PERF.first.includes(a)),
    jobs = new Map();
  let next = 0;
  const done = {};
  for (const n of names) jobs.set(n, new Promise((res, rej) => (done[n] = { res, rej })));
  engine.workers = [];
  const nw = Math.min(names.length, Math.max(1, Math.min(PERF.workers, (navigator.hardwareConcurrency || 4) >> 1)));
  const rank = (n) => {
      const i = (PERF.order || []).indexOf(n);
      return i < 0 ? 99 : i;
    },
    queue = names.slice().sort((a, b) => rank(a) - rank(b));
  const running = new Map(),
    first = new Set(),
    cost = (n) => PERF.cost?.[n] ?? 100;
  for (let k = 0; k < nw; k++) {
    const w = new Worker(new URL('./gen-worker.js', import.meta.url), { type: 'module' });
    engine.workers.push(w);
    const feed = () => {
      if (next < queue.length) {
        const name = queue[next++];
        running.set(name, performance.now());
        if (next <= nw) first.add(name);
        w.postMessage({ name, seed: engine.seed, opts: engine.genOpts });
      } else {
        w.terminate();
        genIdle();
      }
    };
    w.onmessage = ({ data }) => {
      running.delete(data.name);
      if (data.parts && foliage.genReads?.(data.name)) helpWith(() => foliage.genAhead(data.name, data.parts), 50);
      data.error ? done[data.name].rej(new Error(data.name + ': ' + data.error)) : done[data.name].res(data.parts);
      feed();
    };
    w.onerror = (e) => {
      for (const n of names) done[n].rej(new Error('generator worker failed: ' + e.message));
    };
    feed();
  }
  engine.genJobs = jobs;
  const rest = () => {
    const now = performance.now();
    let sum = 0,
      top = 0;
    for (let i = next; i < queue.length; i++) {
      const c = cost(queue[i]);
      sum += c;
      if (c > top) top = c;
    }
    for (const [n, t] of running) {
      const c = Math.max(0, cost(n) + (first.has(n) ? 400 : 0) - (now - t));
      sum += c;
      if (c > top) top = c;
    }
    return Math.max(top, sum / nw);
  };
  holdBack(Promise.all(jobs.values()), rest);
}

export function partToObject(p, M) {
  const mat = p.material || M[p.mat];
  if (!mat) throw new Error('no material ' + p.mat);
  const o = { name: p.name, geometry: p.geometry, material: mat, instances: p.instances };
  if (p.mat === 'glass') o.layer = 'glass';
  else if (p.mat === 'water') o.layer = 'water';
  if (p.mat === 'leaf') o.giMode = 'foliage';
  if (p.castShadow != null) o.castShadow = p.castShadow;
  if (p.far) {
    o.castShadow = false;
    o.noGI = true;
  }
  if (p.doubleSided && !mat.doubleSided) o.material = { ...mat, doubleSided: true };
  if (p.far) o.far = true;
  if (p.far && p.mat === 'leaf' && M.far) o.material = M.far;
  for (const k of ['rig', 'anchors', 'flow', 'keep', 'meta', 'records', 'perf', 'noLod', 'boundsPad', 'lod', 'gen'])
    if (p[k] != null) o[k] = p[k];
  if (p.noLod) o.noLod = true;
  if (mat.giMode) o.giMode = mat.giMode;
  if (mat.layer) o.layer = mat.layer;
  return o;
}

import { hooks as draftHooks, BREATH_ON as draftOn } from './draft/index.js';
if (draftOn) {
  ORDER.push(['draft', draftHooks]);
  ENVS.push(draftHooks);
}

export const MODULES = [
  {
    name: 'prepare',
    async build({ engine, renderer }) {
      helpGens();
      let parts = (await Promise.all([...engine.genJobs.values()])).flat();
      globalThis.fastMark?.('gens');
      release();
      const ctx = {
        engine,
        renderer,
        device: engine.device,
        seed: engine.seed,
        duration: DURATION,
        opts: engine.genOpts,
      };
      parts = sprays.take(parts, ctx);
      engine.coverDefer = true;
      for (const [n9, m] of [
        ['perf', perf],
        ...ORDER.filter((x) => x[0] !== 'perf'),
        ['perf2', { prepare: perf.finish }],
      ])
        if (m.prepare) {
          if (globalThis.fastBreathe) await globalThis.fastBreathe();
          globalThis.fastMark?.('p:' + n9);
          parts = (await m.prepare(parts, ctx)) || parts;
        }
      globalThis.fastMark?.('prepped');
      engine.coverDefer = false;
      dropPalms();
      engine.parts = parts;
      engine.objectsByGen = {};
      for (const p of parts) {
        let o = partToObject(p, engine.mats);
        for (const [, m] of ORDER) if (o && m.object) o = m.object(p, o, engine);
        if (o) (engine.objectsByGen[p.gen || 'extra'] ||= []).push(o);
      }
      if (habitatOn) startHabitat(engine.parts);
      startSprays(engine.canopyRecs, engine.parts, engine.options.tune?.cproxy);
    },
  },
  ...[...Object.keys(GENS), 'extra'].map((name) => ({
    name,
    build: ({ engine }) => (engine.objectsByGen[name] ? { objects: engine.objectsByGen[name] } : null),
  })),
  ...ORDER.filter(([, m]) => m.build || m.setup).map(([name, m]) => ({
    name,
    setup: m.setup && ((c) => m.setup(c)),
    build: (c) => m.build?.(c),
  })),
];
import { objects as j8objects } from './j8/hook.js';
j8objects(ORDER, MODULES, partToObject);

{
  const env = lighting.env;
  ENVS[ENVS.indexOf(lighting)] = {
    ...lighting,
    env(engine, r) {
      loadAhead(engine);
      for (const m of ENVS)
        try {
          m.ahead?.(engine);
        } catch {}
      return env?.call(lighting, engine, r);
    },
  };
}
export async function setupEnvironment(engine, r) {
  engine.mats = {};
  heirInit(engine);
  for (const m of ENVS) {
    if (globalThis.fastBreathe) await globalThis.fastBreathe();
    await m.env?.(engine, r);
  }
  for (const m of ENVS) {
    if (globalThis.fastBreathe) await globalThis.fastBreathe();
    await m.materials?.(engine.mats, engine);
  }
  dropAhead();
  loadRest();
  engine.freeCamera = camera.freeCamera;
  r.captureWarmupFrames = PERF.captureWarmup;
}
export async function afterLoad(engine, r) {
  for (const [, m] of ORDER) await m.afterLoad?.(engine, r);
  stopJobs();
  dropLater();
}
