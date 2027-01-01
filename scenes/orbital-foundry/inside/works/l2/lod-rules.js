import * as frame from '../bay/l2-frame-rules.js';
import * as suitgeo from '../crew/l2-suitgeo-rules.js';
import * as paygeo from '../crew/soft/l2-paygeo-rules.js';
const MODS = { frame, suitgeo, paygeo },
  G = globalThis;
let done = !1;
function collect() {
  const out = (G.__lodRules ||= []);
  if (done) return out;
  const c = G.__cfg?.l2 || {},
    skip = [].concat(c.skip || []);
  if (c.off) return out;
  let ok = !0;
  for (const owner in MODS) {
    if (skip.includes(owner)) continue;
    let R;
    try {
      R = MODS[owner].RULES || MODS[owner].default || [];
    } catch {
      ok = !1;
      continue;
    }
    for (const r of [].concat(typeof R == 'function' ? R() : R))
      !r || out.includes(r) || (r.owner == null && !Object.isFrozen(r) && (r.owner = owner), out.push(r));
  }
  return ((done = ok), out);
}
(collect(), done || queueMicrotask(collect));
export { collect };
