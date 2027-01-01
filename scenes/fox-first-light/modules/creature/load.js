import * as FXX from '../../ext/foxbody/fx.js';
import * as FXA from '../../ext/foxbody/aside.js';
import * as SRC from './sources.js';
import { packSpecimen } from './pack.js';
import { packPoseForm } from './prep.js';
import { buildLook } from '../decorate/look/build.js';
const { buildFox, genome } = SRC;

async function poseForm() {
  if (SRC.poseform !== undefined) return SRC.poseform;
  try {
    return await import('./core/' + 'poseform.js');
  } catch {
    return null;
  }
}
export async function generate(o) {
  FXX.fxGen(o);
  const t0 = performance.now();
  const spec = await FXX.fxSpec(
    await buildFox(o.genome ?? genome, { strands: o.strands, seed: o.seed, quality: o.quality ?? 1, gen: o }),
    o,
  );
  const t1 = performance.now();
  const fxA = FXA.aside(spec, o, { ...FXX.fxLook(), ...o.lookSet });
  let form = null;
  const mod = o.poseform === false ? null : await poseForm();
  if (mod?.buildPoseForm) {
    const data = mod.DATA
      ? await (await fetch(new URL('./core/' + mod.DATA, import.meta.url))).arrayBuffer()
      : undefined;
    form = packPoseForm(spec.mesh, await mod.buildPoseForm(spec, data));
  }
  const t2 = performance.now();
  const fxP = fxA && (await fxA(form));
  const packed = fxP || packSpecimen(spec, o);
  packed.form = form;
  if (!fxP && o.look !== false) {
    try {
      buildLook(spec, packed, packed.order, { ...o, lookSet: { ...FXX.fxLook(), ...o.lookSet } });
    } catch (e) {
      console.warn('[look] off', e);
      packed.lookErr = String(e.stack || e);
    }
  }
  await FXX.fxPacked(packed, spec);
  delete packed.order;
  delete spec.coat;
  delete spec.whiskers;
  return { spec, packed, ms: { gen: t1 - t0, form: t2 - t1, pack: performance.now() - t2 } };
}
import { specimen as exSpecimen } from '../../ext/cpu.js';
