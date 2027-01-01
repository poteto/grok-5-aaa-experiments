import { refresh } from '../../engine/perf/refresh.js';
import { seedCuts } from '../../engine/perf/seed.js';
import { warmLater } from '../../engine/up/warm/warm.js';
import { cameraAt, DURATION } from '../camera.js';
import { SHOTS } from '../shots.js';
import { watchTrim, finishTrim } from '../../engine/spd/mem/trim.js';
const hook = {
  env(engine, r) {
    watchTrim(engine, r);
  },
  finish(parts, ctx) {
    const E = ctx.engine,
      M = E?.mats,
      t = E?.options?.tune || ctx.renderer?.opts?.tune || {};
    if (!M || !(t.gpu ?? 1)) return parts;
    return refresh(
      parts,
      (p) => {
        const m = p.material || M[p.mat];
        if (!m) return null;
        const o = {
          ...p,
          material: p.doubleSided && !m.doubleSided ? { ...m, doubleSided: true } : m,
          giMode: m.giMode || (p.mat === 'leaf' ? 'foliage' : undefined),
          layer: m.layer || p.layer,
        };
        if (p.far && p.mat === 'leaf' && M.far) o.material = M.far;
        return hook.object(p, o);
      },
      !!ctx.opts?.draft,
    );
  },
  afterLoad(engine, r) {
    finishTrim(engine, r);
    warmLater(engine, r, cameraAt, DURATION);
    seedCuts(
      engine,
      r,
      SHOTS.map((s) => [s.t0 ?? s.start ?? 0, s.t1 ?? s.end ?? Infinity]),
      cameraAt,
    );
  },
  object(part, o) {
    if (
      o.rig &&
      !o.dynamic &&
      !o.skin &&
      !o.soft &&
      !o.material?.vertexWgsl &&
      !o.ownPipeline &&
      o.geometry === part.geometry
    )
      o.inertRig = true;
    return o;
  },
};
export default hook;
