import { depDense } from './l2-paygeo-dep.js';
import { satDense } from './l2-paygeo-sat.js';
import { ON } from './payload-surf.js';
import './l2-paygeo-rules.js';
function pgDep(models, fns) {
  if (ON) for (const n in fns) depDense(models['dep-' + n], fns[n]);
}
function pgSat(m, build) {
  ON && satDense(m, build);
}
export { pgDep, pgSat };
