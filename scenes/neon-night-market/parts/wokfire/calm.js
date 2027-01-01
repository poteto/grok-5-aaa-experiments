export const CALM = { armed: false, end: 3.05, on: false, clock: 0, gen: 0 };
export const calmGen = () => CALM.gen;
const HOLD = 0.5,
  chains = new WeakMap();

export const at = (t) => (CALM.on || (CALM.armed && t > CALM.end) ? HOLD : t);

export const drift = (t) => (CALM.armed && t > CALM.end ? 1.5 : t);
export const isCalm = (t) => CALM.on || (CALM.armed && t > CALM.end);

function decide(t, cam) {
  if (cam && cam.calm) return Number.isFinite(cam.calmT) ? cam.calmT : t || 0;
  if (t > CALM.end) return cam && Number.isFinite(cam.calmT) ? cam.calmT : t || 0;
  return null;
}
function set(c) {
  const on = c !== null;
  if (on !== CALM.on) CALM.gen++;
  CALM.on = on;
  CALM.clock = on ? c : 0;
}
function during(c, fn) {
  const was = CALM.on ? CALM.clock : null;
  set(c);
  try {
    return fn();
  } finally {
    set(was);
  }
}

export function enter(r, core) {
  if (!CALM.armed || !core || typeof core.draw !== 'function') return core;
  let held = null;
  const inner = (t, cam) => {
    if (!held) return null;
    if (held.c === null) return decide(t, cam);
    return cam && Number.isFinite(cam.calmT) && cam.calmT !== held.c ? cam.calmT : held.c + ((t || 0) - held.t);
  };
  const d0 = core.draw,
    f0 = core.finish;
  const out = {
    ...core,
    draw: (t, cam, mode) => during(held ? inner(t, cam) : t > CALM.end ? t : null, () => d0(t, cam, mode)),
  };
  if (f0) out.finish = (v, o) => during(held ? held.c : null, () => f0(v, o));
  r.draw = (t, cam, mode) => {
    const was = held;
    held = { c: decide(t, cam), t: t || 0 };
    try {
      return during(held.c, () => d0(t, cam, mode));
    } finally {
      held = was;
    }
  };
  out.capture = async (t, cam) => {
    const was = held;
    held = { c: decide(t, cam), t: t || 0 };
    try {
      return await core.capture(t, cam);
    } finally {
      held = was;
    }
  };
  chains.set(r, (chain) => async (t, cam) => {
    const was = held,
      c = decide(t, cam);
    held = { c, t: t || 0 };
    const prev = CALM.on ? CALM.clock : null;
    set(c);
    try {
      return await chain(t, cam);
    } finally {
      held = was;
      set(prev);
    }
  });
  return out;
}
export const leave = (r) => {
  const wrap = chains.get(r);
  if (wrap) {
    r.capture = wrap(r.capture);
    chains.delete(r);
  }
};
