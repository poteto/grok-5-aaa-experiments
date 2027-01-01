import * as yardGen from './yard.js';
import { omitWings, omitDrive } from './yard-stage.js';
export * from './yard-stage.js';
//
import { bakeAO, applyPoint, applyDir, merge } from './util.js';
import {
  finishModel,
  finishSection,
  finishVessel,
  scaleModel,
  setMass,
  graft,
  rebase,
  finishPusher,
} from './finish.js';
export * from './util.js';
export { squeezeModel } from './soft.js';
export { HULL_ZONES, encodeZoneFlags, frameMatrix, placeOnStage, posed as bakePose } from './finish.js';
import * as m0 from './vessel.js';
import * as m1 from './hull-section.js';
import * as m2 from './foundry.js';
import * as m3 from './tug.js';
import * as m4 from './loader.js';
import * as m5 from './drone.js';
import * as m6 from './habitat.js';
import * as m7 from './berth.js';
const berth = m7;
import { frameMatrix } from './finish.js';
const grafted =
  (V, B, X = {}) =>
  (o) => {
    const h = V.build(o),
      a = h.sockets.find((q) => q.name === 'bay-anchor');
    h.meta = { ...(h.meta || {}), ...X };
    h.joints ||= [];
    if (!a) return h;
    return graft(
      h,
      B.buildReceiver({
        lod: o.lod,
        seed: o.seed,
        params: { count: h.meta.bayCount || 3, ...(h.meta.bayMount ? { mount: h.meta.bayMount } : {}) },
      }),
      frameMatrix(a),
      a.group || 'root',
    );
  };
const REG = {
  vessel: {
    fn: grafted(m0, m1, {
      carrierClear: [
        [-35.3, -4, -8.3],
        [-4.2, 5.5, 8.1],
      ],
    }),
    P: m0.PARAMS || {},
    D: {},
    fixed: {},
    big: true,
    tints: null,
    masses: {},
    carried: false,
    mass: 0,
    scale: 1,
    meta: {
      carrierClear: [
        [-35.3, -4, -8.3],
        [-4.2, 5.5, 8.1],
      ],
    },
    section: 'hull-section',
  },
  'hull-section': {
    fn: m1.build,
    P: m1.PARAMS || {},
    D: {},
    fixed: {},
    big: false,
    tints: null,
    masses: {},
    carried: true,
    mass: 16000,
    scale: 1,
    meta: {},
  },
  foundry: {
    fn: m2.build,
    P: m2.PARAMS || {},
    D: {},
    fixed: {},
    big: false,
    tints: null,
    masses: {},
    carried: false,
    mass: 0,
    scale: 1,
    meta: {},
  },
  tug: {
    fn: m3.build,
    P: m3.PARAMS || {},
    D: {},
    fixed: {},
    big: false,
    tints: { 'paint-safety': [0.85, 0.9, 1.3] },
    masses: {},
    carried: false,
    mass: 12000,
    scale: 1,
    meta: { bodyLength: 13, bow: [1, 0, 0] },
    rest: 'push',
  },
  loader: {
    fn: m4.build,
    P: m4.PARAMS || {},
    D: {},
    fixed: {},
    big: false,
    tints: null,
    masses: {},
    carried: false,
    mass: 26000,
    scale: 1,
    meta: { bodyLength: 15, bow: [1, 0, 0] },
    pusher: true,
    lift: [1.4, 1.65, 2.1],
  },
  drone: {
    fn: m5.build,
    P: m5.PARAMS || {},
    D: {},
    fixed: {},
    big: false,
    tints: null,
    masses: {},
    carried: false,
    mass: 0,
    scale: 1.4,
    meta: { workNormal: [0, 1, 0] },
  },
  habitat: {
    fn: m6.build,
    P: m6.PARAMS || {},
    D: {},
    fixed: {},
    big: true,
    tints: null,
    masses: {},
    carried: false,
    mass: 0,
    scale: 1,
    meta: { ringRadius: 170, center: [0, 0, 0] },
  },
};
for (const v of berth.VARIANTS)
  REG['berth-' + v] = { fn: berth.build, P: berth.PARAMS, D: {}, fixed: { variant: v }, meta: {} };
REG['berth-assembly'] = {
  fn: (o) => {
    const g = merge('berth-assembly', layout(SAMPLE_LAYOUT, { lod: o.lod, seed: o.seed, share: true }));
    g.lights = g.lights.filter((l) => l.range > 25);
    return g;
  },
  P: {},
  D: {},
  fixed: {},
  big: true,
  meta: () => assemblyMeta(),
};
let AM;
const assemblyMeta = () =>
  (AM ||= (() => {
    const g = berth.assembly({ lod: 2 });
    const { hullAxis, ...rest } = g.meta || {};
    return { hullAxis, ...rest };
  })());

REG['yard'] = {
  fn: yardGen.build,
  P: yardGen.PARAMS || {},
  D: {},
  fixed: {},
  big: false,
  tints: null,
  masses: {},
  carried: false,
  mass: 0,
  scale: 1,
  meta: {},
};
export const YARD = yardGen.LAYOUT || null;
{
  const g0 = REG['vessel'].fn;
  REG['vessel'].fn = (o) => {
    const { omitWings: w, omitDrive: d, ...r } = o.params || {};
    return omitDrive(omitWings(g0({ ...o, params: r }), w), d);
  };
}
export const MODELS = Object.keys(REG);
const entry = (n) => {
  const e = REG[n];
  if (!e) throw new Error('unknown model ' + n + '; known: ' + MODELS.join(', '));
  return e;
};
export const params = (name) => {
  const e = entry(name);
  return { ...e.P, ...e.D, ...e.fixed };
};

//
export function build(name, { lod = 0, seed = 1, params = {}, ao = false } = {}) {
  const e = entry(name),
    { scale = 1, mass = 0, ...prm } = params,
    P = { ...e.D, ...prm, ...e.fixed },
    m = e.fn({ lod: clampLod(lod), seed, params: P });
  m.name = name;
  m.lod = clampLod(lod);
  m.joints ||= [];
  m.views ||= [];
  m.zones ||= [];
  m.lights ||= [];
  m.bodies ||= [];
  m.sockets ||= [];
  m.meta = { ...(m.meta || {}), ...(typeof e.meta === 'function' ? e.meta() : e.meta), params: { ...e.P, ...P } };
  if (!m.demo) {
    const j = m.joints.find((q) => q.follow === undefined && q.type !== 'look' && !/latch/.test(q.name));
    m.demo = j ? idle(m) : () => ({});
  }
  if (e.carried) finishSection(m);
  if (e.rest) rebase(m, e.rest);
  if (e.pusher) finishPusher(m, e.lift);
  finishModel(m, { big: !!e.big, tints: e.tints });
  if (e.section) finishVessel(m, e.section, build(e.section, { lod: 2, seed, params: prm }));
  const k = (e.scale || 1) * scale;
  if (k !== 1) scaleModel(m, k);
  if (mass || e.mass) setMass(m, mass || e.mass);
  for (const g in e.masses || {}) setMass(m, e.masses[g], g);
  if (ao) bakeAO(m);
  return m;
}
const clampLod = (l) => Math.max(0, Math.min(2, l | 0));
function idle(m) {
  const J = m.joints.filter((j) => j.type !== 'look' && !j.follow && !/latch/.test(j.name));
  return (t) =>
    Object.fromEntries(
      J.map((j, i) => {
        const r = Math.min(
          0.5 * Math.max(Math.abs(j.limits[0]), Math.abs(j.limits[1])),
          j.type === 'slider' ? 1e9 : 0.5,
        );
        return [j.name, Math.max(j.limits[0], Math.min(j.limits[1], r * 0.5 * Math.sin(t * 0.6 + i * 1.3)))];
      }),
    );
}

//
//
//
export const SAMPLE_LAYOUT = berth.SAMPLE_LAYOUT.map((i) => ({ ...i, model: 'berth-' + i.variant }));
export function layout(items = SAMPLE_LAYOUT, { lod = 0, seed = 1, share = false, ao = false } = {}) {
  const done = {},
    res = [],
    cache = new Map();
  for (const it of items) {
    let name = it.model || it.variant;
    if (!REG[name]) name = 'berth-' + name;
    const params = it.params || {},
      sd = share ? seed : seed + (it.seed || 0),
      key = name + sd + JSON.stringify(params);
    let model = cache.get(key);
    if (!model) cache.set(key, (model = build(name, { lod, seed: sd, params, ao })));
    let matrix = Float32Array.from(it.matrix || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    if (it.on) {
      const [pid, hs, os, roll = 0] = it.on,
        H = done[pid];
      if (!H) throw new Error('layout: place ' + pid + ' before ' + it.id);
      const h = H.model.sockets.find((s) => s.name === hs),
        o = model.sockets.find((s) => s.name === os);
      if (!h || !o) throw new Error(`layout: no socket ${hs} / ${os}`);
      const X = berth.mate(
        {
          position: applyPoint(H.matrix, h.position),
          forward: applyDir(H.matrix, h.forward),
          up: applyDir(H.matrix, h.up),
        },
        o,
        roll,
      );
      matrix = new Float32Array([X[0], X[1], X[2], 0, X[3], X[4], X[5], 0, X[6], X[7], X[8], 0, X[9], X[10], X[11], 1]);
    }
    res.push((done[it.id] = { id: it.id, name, params, seed: sd, model, matrix, on: it.on }));
  }
  return res;
}

//
export function placeByCenter(model, center, quat = [0, 0, 0, 1]) {
  const [x, y, z, w] = quat,
    R = [
      1 - 2 * (y * y + z * z),
      2 * (x * y + z * w),
      2 * (x * z - y * w),
      2 * (x * y - z * w),
      1 - 2 * (x * x + z * z),
      2 * (y * z + x * w),
      2 * (x * z + y * w),
      2 * (y * z - x * w),
      1 - 2 * (x * x + y * y),
    ];
  const M = new Float32Array([...R.slice(0, 3), 0, ...R.slice(3, 6), 0, ...R.slice(6, 9), 0, 0, 0, 0, 1]);
  const c = applyDir(
    M,
    model.bounds.min.map((v, i) => (v + model.bounds.max[i]) / 2),
  );
  for (let i = 0; i < 3; i++) M[12 + i] = center[i] - c[i];
  return M;
}

//
//
export const ASYNC_DEFAULTS = { ao: true };
let pool = null;
let pick = null;
/*                                                                          */
export const schedule = (fn) => {
  pick = fn;
};
function startPool() {
  const n = Math.max(1, Math.min(4, ((globalThis.navigator && navigator.hardwareConcurrency) || 4) - 1)),
    queue = [],
    free = [],
    busy = new Map(),
    all = [];
  const me = { dead: false, timer: 0 };
  const local = (j) => {
    try {
      j.ok(build(j.name, j.o));
    } catch (e) {
      j.no(e);
    }
  };
  const stop = () => {
    clearTimeout(me.timer);
    all.forEach((w) => w.terminate());
    if (pool === me) pool = null;
  };
  const pump = () => {
    clearTimeout(me.timer);
    for (let f = free.length - 1; f >= 0 && queue.length; f--) {
      const w = free[f],
        at = pick ? pick(queue, w, all) : 0;
      if (at < 0 && (busy.size || f > 0)) continue;
      free.splice(f, 1);
      const j = queue.splice(Math.max(at, 0), 1)[0];
      busy.set(j.id, j);
      w.postMessage({ id: j.id, name: j.name, o: j.o });
    }
    if (!busy.size && !queue.length) me.timer = setTimeout(stop, 3000);
  };
  let seq = 0;
  for (let i = 0; i < n; i++) {
    const w = new Worker(new URL('./builder.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      const j = busy.get(data.id);
      if (!j) return;
      busy.delete(data.id);
      free.push(w);
      if (data.error) {
        j.no(new Error(data.error));
      } else j.ok(data.m);
      pump();
    };
    w.onerror = (ev) => {
      ev.preventDefault?.();
      if (me.dead) return;
      me.dead = true;
      stop();
      const left = [...busy.values(), ...queue.splice(0)];
      busy.clear();
      left.forEach(local);
    };
    all.push(w);
    free.push(w);
  }
  me.run = (name, o) =>
    new Promise((ok, no) => {
      const j = { id: seq++, name, o, ok, no };
      if (me.dead) local(j);
      else {
        queue.push(j);
        if (pick) {
          clearTimeout(me.timer);
          queueMicrotask(pump);
        } else pump();
      }
    });
  return me;
}
export async function buildAsync(name, o = {}) {
  entry(name);
  const opt = { ...o, ao: !!o.ao || ASYNC_DEFAULTS.ao };
  if (typeof Worker === 'undefined') return build(name, opt);
  try {
    pool ||= startPool();
  } catch {
    return build(name, opt);
  }
  return pool.run(name, opt);
}

//
export const KIT_ID = '66b658a93ea6-bc1131f84c';
