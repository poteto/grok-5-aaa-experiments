import { build, bakeHorizon, farMesh } from './build.js';
import { buildDetail } from './detail.js';
import { finishCascade } from './cascade.js';
export function runJob(j) {
  if (j.kind === 'detail') return buildDetail(j.seed);
  if (j.kind === 'build') {
    const t = performance.now(),
      o = build(j.C, j.P, j.S, j.seed);
    o.far = farMesh(j.C.far);
    finishCascade(j.C, o);
    o.ms = Math.round(performance.now() - t);
    return o;
  }
  return bakeHorizon(j.st, j.G, j.sun);
}
