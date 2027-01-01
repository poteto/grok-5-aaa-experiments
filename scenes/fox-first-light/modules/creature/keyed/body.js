import * as FXX from '../../../ext/foxbody/fx.js';
import * as FH from '../../../ext/foxbody/force.js';
import { finish, loadBin } from './finish.js';
import { walkUnq, unpackForms } from './codec.js';
import { growCoat } from './groom.js';
import { CFG } from './cfg.js';
import * as coat from './coat.js';
import { playTake } from './track.js';
const get = (f) => loadBin(new URL('./' + f, import.meta.url)).then(walkUnq);
import { BONES as FB, BI as FBI, MARKS as FMK } from './canon.js';
import * as FTR from './track.js';
let fTake = null;
export async function loadTake() {
  if (!(await FH.ready()).some((p) => p.take)) return get(CFG.take);
  return (fTake ||= get(CFG.take).then((T) =>
    FH.afold('take', T, {
      BONES: FB,
      BI: FBI,
      MARKS: FMK,
      ...FTR,
      loadBin: (rel) => loadBin(new URL('../../force/' + rel, import.meta.url)).then(walkUnq),
    }),
  ));
}
let pending = null;

export async function buildFox(_, o = {}) {
  pending = CFG.forms ? get(CFG.forms) : null;
  let [D, src] = await Promise.all([get('donor.bin'), get(CFG.body)]);
  const n = CFG.strands || o.strands || 260000;
  src = await FXX.fxBody(src, {
    ...(await import('./finish.js')),
    donor: D,
    opts: o.gen || {},
    strands: n,
    BONES: FB,
    BI: FBI,
    MARKS: FMK,
    loadTake,
  });
  if (src.at) {
    src.coat = growCoat(D.G, src.C, src.mesh, src.at, { sample: () => 1 }, n, 1);
    delete src.at;
    return src;
  }
  await coat.preload?.();
  if (coat.groomEdit) src.groomEdit = coat.groomEdit;
  if (coat.coatEdit) src.coatEdit = coat.coatEdit;
  src.groomParams = { ...coat.groomParams, ...src.groomParams };
  src.look = { ...coat.look, ...src.look };
  FXX.fxGroom(src);
  const s = FXX.fxKeep(finish(src, D, { strands: n, seed: o.seed || 1, keep: true }));
  return FH.afold('spec', s);
}
export const poseform = {
  async buildPoseForm(spec) {
    if (!pending) return null;
    let F = unpackForms(await pending, spec.mesh.count);
    pending = null;
    if (F.shapes.some((s) => !s.weights)) {
      const P = playTake(await loadTake());
      for (const s of F.shapes)
        if (!s.weights) {
          s.t0 = -0.5;
          s.hz = 30;
          s.weights = Float32Array.from({ length: 631 }, (_, i) => P.chan(-0.5 + i / 30, s.ch || 'pf:' + s.name));
        }
    }
    F = await FXX.fxForms(await FH.afold('forms', F, spec), spec);
    const driver = {
      t0: F.t0 ?? -0.5,
      hz: F.hz ?? 30,
      w: F.shapes.map((s) => ({
        weights: Float32Array.from(s.weights),
        t0: s.t0 ?? F.t0 ?? -0.5,
        hz: s.hz ?? F.hz ?? 30,
      })),
    };
    return { shapes: F.shapes, driver };
  },
};
