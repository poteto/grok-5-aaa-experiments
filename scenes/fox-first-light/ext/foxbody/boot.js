import * as FXX from './fx.js';

const at = (p) => new URL('../../modules/' + p, import.meta.url).href;
const ENABLED = true;
const cores = globalThis.navigator?.hardwareConcurrency || 4;
const page = ENABLED && typeof document !== 'undefined' && typeof Worker !== 'undefined' && cores >= 4;
const rep = (globalThis.__fxLoad = {});
const DEF = { early: 1, lean: 1, aside: 1 };
let cfg = { ...DEF },
  off = false,
  pre = null,
  lean = null,
  GEN = null,
  started = false,
  taken = false;

function key(v) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'u';
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v !== 'object') throw 0;
  const p = Object.getPrototypeOf(v);
  if (Array.isArray(v)) return '[' + Array.from(v, key).join() + ']';
  if (p !== Object.prototype) throw 0;
  return (
    '{' +
    Object.keys(v)
      .map((k) => JSON.stringify(k) + ':' + key(v[k]))
      .join() +
    '}'
  );
}
const keyOf = (o) => {
  try {
    return key(o);
  } catch {
    return null;
  }
};
const spawn = () => new Worker(new URL('./genw.js', import.meta.url), { type: 'module' });

const leanP = () =>
  (lean ||= import(at('force/parts.js') + '?fxload').then(
    (m) => Array.isArray(m.PARTS) && !m.PARTS.some((p) => p && (p.take || p.spec || p.forms)),
    () => false,
  ));
const flags = async (c) => ({ lean: !!c.lean && (await leanP()), aside: !!c.aside, tell: !!c.tell });

function start(o) {
  const k = keyOf(o);
  if (k === null) return;
  let w;
  try {
    w = spawn();
  } catch {
    return;
  }
  const J = (pre = { w, k, c: keyOf(cfg), err: null, t: performance.now() }),
    copy = structuredClone(o);
  w.onerror = (e) => {
    e.preventDefault?.();
    J.err = e;
  };
  J.idle = setTimeout(() => {
    if (pre === J) drop();
  }, 30000);
  flags(cfg).then((f) => {
    if (!J.dead) w.postMessage({ fxBoot: f, o: copy });
  });
}
function drop() {
  if (pre) {
    pre.dead = true;
    clearTimeout(pre.idle);
    pre.w.terminate();
    pre = null;
  }
}

function take(o) {
  taken = true;
  if (off) {
    drop();
    return null;
  }
  const J = pre;
  if (J && !J.err && J.k === keyOf(o)) {
    pre = null;
    clearTimeout(J.idle);
    J.w.onerror = null;
    rep.early = Math.round(performance.now() - J.t);
    return J.w;
  }
  if (J) {
    drop();
    rep.early = 'restarted';
  }
  let w;
  try {
    w = spawn();
  } catch {
    return null;
  }
  const c = cfg;
  w.postMessage = function (d) {
    delete w.postMessage;
    let copy = d;
    try {
      copy = structuredClone(d);
    } catch {
      return w.postMessage(d);
    }
    flags(c).then((f) => w.postMessage({ fxBoot: f, o: copy, now: true }));
  };
  return w;
}

if (page) {
  globalThis.__fxWorker = take;
  import(at('creature/loader.js'))
    .then((L) => {
      GEN = L.GEN;
      if (!GEN || pre || off || started || taken) return;
      const g = FXX.SHIP?.gen && Object.keys(FXX.SHIP.gen).length ? FXX.fxMerge(FXX.SHIP.gen, {}) : {};
      start({ ...GEN, ...g });
    })
    .catch(() => {});
}

export function boot(o) {
  started = true;
  taken = false;
  if (!page) return;
  const c = o.foxload;
  off = c === false || c === 0 || o.foxParts === false || !!o.noWorkers || ['legacy', 'proxy'].includes(o.body);
  cfg = { ...DEF, ...(c && typeof c === 'object' ? c : {}) };
  if (off || !cfg.early) {
    drop();
    return;
  }
  const go = () => {
    if (!GEN || taken) return;
    const want = { ...GEN, ...(o.gen || {}) };
    if (pre && pre.k === keyOf(want) && pre.c === keyOf(cfg)) return;
    drop();
    start(want);
  };
  if (GEN) go();
  else
    import(at('creature/loader.js'))
      .then((L) => {
        GEN = L.GEN;
        go();
      })
      .catch(() => {});
}
