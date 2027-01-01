import * as control from './control.js';
import * as levers from './levers.js';

const query = () => {
  try {
    return new URLSearchParams(location.search);
  } catch {
    return new URLSearchParams();
  }
};

export function begin(engine, r) {
  try {
    const Q = query();
    if (Q.get('dense') === '0') return;
    const D = (engine.dense = {
      q: 0,
      families: {},
      log: [],
      query: Q,
      drawn: () => 0,
      report: () => [],
      hold() {},
      touch() {},
    });
    levers.before(engine, r, D);
  } catch (e) {
    engine.dense = null;
    engine.loadLog?.push('frame budget off: ' + e);
  }
}

export async function ready(engine, r, ctrl) {
  const D = engine.dense;
  if (!D) return;
  try {
    await control.ready(engine, r, D, ctrl);
  } catch (e) {
    engine.loadLog?.push('frame budget off: ' + (e?.stack || e));
    D.log.push(String(e?.stack || e));
  }
}
