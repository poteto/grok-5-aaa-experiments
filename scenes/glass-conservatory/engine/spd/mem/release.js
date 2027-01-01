export const releaseOn = (r) => !!(r?.opts?.tune?.spd_release ?? 1) && !!(r?.opts?.tune?.j8 ?? 1);
const isClusters = (K) => !!K && typeof K === 'object' && !!K.ranges && !!K.index && !!K.boxes;

function slim(w) {
  if (!w || typeof w !== 'object' || !w.geometry) return w;
  const out = { name: w.name, mat: w.mat, geometry: { position: w.geometry.position } };
  if (w.instances) out.instances = w.instances;
  return out;
}

export function releaseNow(engine, r) {
  const live = new Set(r.objects),
    done = new Set(),
    memo = new Map();
  const fit = (w) => {
    if (!w || typeof w !== 'object') return w;
    let s = memo.get(w);
    if (!s) memo.set(w, (s = slim(w)));
    return s;
  };
  let n = 0;
  const drop = (o) => {
    if (!o || typeof o !== 'object' || done.has(o) || Object.isFrozen(o)) return;
    done.add(o);
    if (!live.has(o) && isClusters(o.perf)) {
      o.perf = null;
      n++;
    }
    for (const k of ['folFit', 'atFit'])
      if (o[k] && typeof o[k] === 'object') {
        const w = o[k];
        if (isClusters(w.perf) && !Object.isFrozen(w)) w.perf = null;
        o[k] = fit(w);
      }
  };
  for (const o of r.objects) drop(o);
  for (const L of Object.values(engine.objectsByGen || {})) for (const o of L) drop(o);
  for (const m of engine.modules || []) for (const o of m.res?.objects || []) drop(o);
  for (const p of engine.parts || []) drop(p);
  for (const p of engine.hrBloom?.parts || []) drop(p);
  if (engine.genJobs instanceof Map)
    for (const k of [...engine.genJobs.keys()]) engine.genJobs.set(k, Promise.resolve([]));
  return n;
}

export function releaseLater(engine, r) {
  if (!releaseOn(r)) return;
  const render = r.render;
  let done = false;
  r.render = function (...a) {
    r.render = render;
    const out = render.apply(this, a);
    if (done) return out;
    done = true;
    try {
      releaseNow(engine, r);
    } catch (e) {
      console.warn('spd release:', e?.message || e);
    }
    return out;
  };
}
