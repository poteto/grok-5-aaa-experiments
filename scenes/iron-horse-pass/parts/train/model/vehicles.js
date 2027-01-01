import { bindParts } from '../../../lib/motion/rig/bind.js';
//
import { buildLoco } from './loco.js';
import { LOCO } from './locoSpec.js';
import { buildTender, TENDER } from './tender.js';
import { DecalSink } from './decalsGeo.js';
import { Geo, packMesh, resolveLoose } from './geo.js';
import { decalLayout } from './decals.js';
import { def as boxcar, buildBoxcar } from './cars/boxcar.js';
import { def as boxcar2, variant as braced } from './cars/boxcar2.js';
import { def as flat, buildFlat } from './cars/flat.js';
import { def as caboose, buildCaboose } from './cars/caboose.js';
import { buildGondola } from './cars/gondola.js';
import { machineryLoad, sackLoad } from './cars/loads.js';
import { sideDecal, endDecal } from './cars/kit.js';
import { cullSmall } from './cull.js';
import { fillFrames } from './frames.js';
import { flapShape } from './flap.js';
import { heroGeo } from '../hero/geo.js';
import { poseLocal } from '../fallback.js';
import { rigSpec, PARTS, BASE, BONE_COUNT, extraBase, FLAP } from '../rigspec.js';

export { FLAP, rigSpec };
const INK = [0.64, 0.62, 0.57];
const car = (kind, look, S, height, halfW, cell, params, build) => ({
  kind,
  look,
  car: S,
  length: S.length,
  height,
  halfW,
  cell,
  params,
  build,
  pivF: S.truckF,
  pivR: S.truckR,
  pinF: S.pinF,
  pinR: S.pinR,
  center: [-S.length / 2, 2, 0],
  radius: Math.hypot(S.length / 2, 2.5, 1.6) + 0.3,
});
const fl = (kind, look, params, o, cell) =>
  car(kind, look, flat.spec, 3.3, 1.45, cell, params, (g, l, d) => buildFlat(g, l, d, { spec: flat.spec, ...o }));
//
export const TYPES = [
  {
    kind: 'loco',
    look: 'loco',
    length: LOCO.length,
    height: LOCO.stackTop,
    halfW: 1.5,
    cell: 0.14,
    params: [0.13, 0.8, 0.7, 0.6, 1, 1, 0],
    pivF: LOCO.drivers[0],
    pivR: LOCO.drivers[3],
    pinF: 1.15,
    pinR: LOCO.rearCoupler,
    center: [-7.3, 2.3, 0],
    radius: 8.3,
  },
  car('tender', 'tender', TENDER, 3.4, 1.5, 0.17, [0.71, 0.85, 0.8, 0.65, 0, 0.5, 0], buildTender),
  fl('machinery', 'canvas', [0.22, 0.8, 0.7, 0.7, 0, 1, 0], { seed: 5, load: machineryLoad }, 0.16),
  car('boxcar', 'box', boxcar.spec, 4.1, 1.45, 0.24, [0.29, 0.75, 0.75, 0.8, 0, 1, 0], (g, l, d) =>
    buildBoxcar(g, l, d, {
      spec: boxcar.spec,
      seed: 3,
      color: [0.36, 0.19, 0.14],
      replace: 0.09,
      open: 0.25,
      lettering(dc, c) {
        for (const s of [1, -1]) {
          const lx = c.cxm - s * (c.bodyL / 4 + 0.45),
            rx = c.cxm + s * (c.bodyL / 4 + 0.45);
          sideDecal(dc, s, lx, c.fy + 1.7, 1.7, 0.42, c.hw, 'boxRoad', INK);
          sideDecal(dc, s, lx, c.fy + 1.25, 1.1, 0.28, c.hw, 'boxNum', INK);
          sideDecal(dc, s, rx + s * 0.6, c.fy + 0.75, 0.8, 0.4, c.hw, 'boxData', INK);
          sideDecal(dc, s, rx + s * 0.6, c.fy + 1.6, 0.7, 0.7, c.hw, 'herald', INK);
        }
        endDecal(dc, 1, c.x0, c.fy + 1.6, -0.1, 0.6, 0.25, 'boxEnd', INK);
        endDecal(dc, -1, c.x1, c.fy + 1.6, -0.15, 0.6, 0.25, 'boxEnd', INK);
      },
    }),
  ),
  car('logs', 'flat', flat.spec, 3.3, 1.45, 0.22, [0.81, 0.65, 0.85, 0.8, 0, 1, 0], (g, l, d) =>
    buildGondola(g, l, d, { seed: 31 }),
  ),
  car('boxcar2', 'box', boxcar2.spec, 3.9, 1.5, 0.24, [0.63, 0.6, 0.85, 0.9, 0, 1, 0], braced([0.3, 0.27, 0.21], 71)),
  fl('logs2', 'flat', [0.44, 0.55, 0.8, 0.6, 0, 1, 0], { seed: 57, piles: 1 }, 0.22),
  fl('sacks', 'canvas', [0.55, 0.5, 0.75, 0.75, 0, 1, 0], { seed: 8, load: sackLoad, num: 'flatNum2' }, 0.22),
  car('caboose', 'caboose', caboose.spec, 4.4, 1.45, 0.22, [0.37, 0.5, 0.75, 0.75, 0, 1, 0.35], (g, l, d) =>
    buildCaboose(g, l, d, {
      spec: caboose.spec,
      color: [0.39, 0.22, 0.185],
      trim: [0.24, 0.15, 0.13],
      sash: [0.56, 0.52, 0.45],
    }),
  ),
];
import { haulTypes } from '../haul/core/consist.js';
const EAVES = { boxcar: 3.75, boxcar2: 3.6, caboose: 3.45 };
TYPES.forEach((T, i) => {
  T.eave = EAVES[T.kind] || 0;
  T.bone0 = BASE[i];
  T.nbones = PARTS[i].length;
  T.extras = rigSpec.vehicles[i].extras;
});
haulTypes(TYPES);
export const NBONES = BONE_COUNT;
export const LODS = [0, 1, 2];
const LAYOUT = decalLayout();
export const ID34 = () => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
export function buildGeo(v, l, flap) {
  const X = heroGeo(v);
  X.prepare?.(v, l);
  if (v === 0) {
    const r = buildLoco(l, LAYOUT, TYPES[0].extras);
    fillFrames(r.geo, true);
    resolveLoose(r.geo, extraBase(0));
    bindParts(r.geo, TYPES[0].extras, extraBase(0));
    X.finish?.(r.geo, v, l, r.decals);
    return r;
  }
  const g = new Geo(l),
    dg = new Geo(l);
  g.extras = TYPES[v].extras;
  g.flap = flap;
  if (l)
    cullSmall(g, l === 1 ? { size: 0.1, thin: 0.02, thinMoving: 0.012 } : { size: 0.3, thin: 0.05, thinMoving: 0.03 });
  TYPES[v].build(g, l, new DecalSink(dg, LAYOUT));
  fillFrames(g, false);
  resolveLoose(g, extraBase(v));
  X.finish?.(g, v, l, dg);
  return { geo: g, decals: dg };
}
export function restPose(v) {
  const loc = Array.from({ length: TYPES[v].nbones }, ID34);
  poseLocal(v, { crank: 0.5, run: 0.3 }, loc);
  return loc;
}
export function buildVehicleLod({ v, l, flap }) {
  const { geo, decals } = buildGeo(v, l, flap);
  return { mesh: packMesh(geo), decals: packMesh(decals), deck: geo.deck || [] };
}
export async function buildAllVehicles() {
  const jobs = [];
  for (const l of LODS) for (let v = 0; v < TYPES.length; v++) jobs.push({ v, l });
  const out = await buildAll(jobs, { nextFrame: () => new Promise((r) => setTimeout(r, 0)) });
  return TYPES.map((_, v) => LODS.map((l) => out[l * TYPES.length + v]));
}
/*                                                                                      */
export async function fitFlap(all, spec) {
  const flap = flapShape(spec);
  if (JSON.stringify(flap) === JSON.stringify(flapShape())) return all;
  all[FLAP.carrier] = await buildAll(
    LODS.map((l) => ({ v: FLAP.carrier, l, flap })),
    { nextFrame: () => new Promise((r) => setTimeout(r, 0)) },
  );
  return all;
}
async function buildAll(jobs, env) {
  const out = new Array(jobs.length);
  const workers = [];
  const n = typeof Worker === 'undefined' ? 0 : Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
  let next = 0,
    left = jobs.length;
  if (n)
    await new Promise((done) => {
      for (let i = 0; i < n; i++) {
        let cur = -1;
        const fail = (e) => {
          e?.preventDefault?.();
          done();
        };
        try {
          const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
          workers.push(w);
          //
          w.onmessage = (e) => {
            if (cur >= 0) {
              out[cur] = e.data;
              if (--left === 0) done();
            }
            if (next >= jobs.length) return;
            cur = next++;
            w.postMessage(jobs[cur]);
          };
          w.onerror = w.onmessageerror = fail;
        } catch {
          fail();
          break;
        }
      }
    });
  for (const w of workers) w.terminate();
  for (let i = 0; i < jobs.length; i++) {
    if (out[i]) continue;
    if (i % 3 === 0) await env.nextFrame();
    out[i] = buildVehicleLod(jobs[i]);
  }
  return out;
}
