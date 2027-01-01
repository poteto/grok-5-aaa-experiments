export const shared = [];
let orphans = [];
const live = [];
const busy = [];
const state = new WeakMap();
let started = false;

const engineOf = (x) => x && (x.engine || (x.options || x.loadLog || state.has(x) ? x : null));
export function stateOf(E) {
  let s = state.get(E);
  if (!s) state.set(E, (s = { ops: [], done: false, early: new Set() }));
  return s;
}

export function begin(E) {
  if (!E) return null;
  const s = stateOf(E);
  if (!s.begun) {
    s.begun = true;
    started = true;
    live.push(E);
    if (orphans.length) {
      s.ops.push(...orphans);
      orphans = [];
    }
  }
  return s;
}
export function end(E) {
  const s = stateOf(E);
  s.done = true;
  const i = live.indexOf(E);
  if (i >= 0) live.splice(i, 1);
}

export function forget(E) {
  const s = state.get(E);
  if (!s?.done) return;
  s.gone = (s.gone || 0) + s.ops.length;
  s.ops = [];
  s.early = new Set();
}

function owner(hint) {
  const E = engineOf(hint);
  if (E) return E;
  if (busy.length) return busy[busy.length - 1];
  return live.length ? live[live.length - 1] : null;
}
export function push(op, hint) {
  const E = owner(hint || op.engine || op.ctx);
  if (op.engine || op.ctx) {
    op = { ...op };
    delete op.engine;
    delete op.ctx;
  }
  if (E) {
    const s = begin(E);
    if (s.done) console.warn(`plant: '${op.op}' was queued after this engine's planting pass`);
    else s.ops.push(op);
  } else (started ? orphans : shared).push(op);
  return op;
}
export const pending = (E) => [...shared, ...(E ? begin(E).ops : orphans)];

export function within(E, f) {
  busy.push(E);
  const out = () => {
    const i = busy.lastIndexOf(E);
    if (i >= 0) busy.splice(i, 1);
  };
  let r;
  try {
    r = f();
  } catch (e) {
    out();
    throw e;
  }
  if (r && typeof r.then === 'function')
    return r.then(
      (v) => {
        out();
        return v;
      },
      (e) => {
        out();
        throw e;
      },
    );
  out();
  return r;
}

export function watch(E) {
  if (!Array.isArray(E.heir) || stateOf(E).watching) return;
  stateOf(E).watching = true;
  E.heir = E.heir.map(([n, s]) => {
    if (n === 'plant' || !s) return [n, s];
    const w = { ...s };
    for (const k of ['pre', 'prepare', 'late', 'last', 'env', 'materials'])
      if (typeof s[k] === 'function')
        w[k] = function (...a) {
          return within(E, () => s[k].apply(s, a));
        };
    return [n, w];
  });
}
export function count(hint) {
  const E = owner(hint);
  return shared.length + (E ? stateOf(E).ops.length + (stateOf(E).gone || 0) : orphans.length);
}
