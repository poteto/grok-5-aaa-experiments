export const PLAN = { '1-turn': 1, '2-descend': 1, '3-turn': 0, '4-turn': 1, free: 1 };

export function createPlan(engine, families, fixed) {
  let held = fixed;
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('q');
    if (held == null && v != null && v !== '' && isFinite(+v)) held = +v;
  } catch {}
  let on = true,
    last = null,
    count = -1;
  const P = { ...PLAN };
  return {
    P,
    get on() {
      return on;
    },
    stop() {
      on = false;
    },
    step(t, frame) {
      if (!on) return;
      let q = held;
      if (q == null) {
        const s = engine.cameraIsOverride ? null : engine.timeline?.shotAt?.(t);
        q = (s ? P[s.id] : P.free) ?? 1;
      }
      if (q === last && frame % 30 !== 1) return;
      const C = families();
      if (q === last && C.length === count) return;
      last = q;
      count = C.length;
      const set = globalThis.finetex?.setQ;
      for (const c of C) (set && c === globalThis.finetex.consumer ? set : c.apply)(q);
    },
  };
}
