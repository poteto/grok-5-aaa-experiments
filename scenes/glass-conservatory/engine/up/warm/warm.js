const shown = (o) => !!o.visible && o.instCount > 0;

export function firstAppearances(engine, cameraAt, duration, step = 0.25, max = 2) {
  const r = engine.renderer,
    T = r.temporal,
    saved = { ...T },
    now = r.time;
  const pose = (t, dt) => {
    Object.assign(T, { reset: dt === 0, dt });
    for (const u of engine.updaters) u(t, engine);
    r.time = t;
    const cam = cameraAt(t);
    for (const h of r.frameHooks) h(cam, t);
  };
  const out = [];
  try {
    pose(0, 0);
    let hidden = r.objects.filter((o) => !shown(o) && (o.dynamic || o.skin || o.soft));
    const times = [];
    let prev = cameraAt(0).shot,
      next = 1;
    for (let t = step; t < duration - 0.05; t += step) {
      const s = cameraAt(t).shot;
      if (s !== prev) {
        prev = s;
        next = t + 0.5;
      }
      if (t >= next) {
        times.push(t);
        next = t + 1;
      }
    }
    for (const t of times) {
      if (!hidden.length || out.length >= max) break;
      pose(t, 1 / 60);
      if (!hidden.some(shown)) continue;
      hidden = hidden.filter((o) => !shown(o));
      if (out.length && cameraAt(t).shot != null && cameraAt(out[out.length - 1]).shot === cameraAt(t).shot) continue;
      out.push(t);
    }
  } finally {
    Object.assign(T, saved);
    pose(0, 0);
    r.time = now;
  }
  return out;
}

export const hiddenSig = (r) => {
  let h = 2166136261;
  r.objects.forEach((o, i) => {
    if (!shown(o) && (o.dynamic || o.skin || o.soft)) h = Math.imul(h ^ i, 16777619);
  });
  return h >>> 0;
};

function replay(engine, cameraAt, { at, sig }) {
  const r = engine.renderer,
    T = r.temporal,
    saved = { ...T },
    now = r.time;
  const pose = (t, dt) => {
    Object.assign(T, { reset: dt === 0, dt });
    for (const u of engine.updaters) u(t, engine);
    r.time = t;
    const cam = cameraAt(t);
    for (const h of r.frameHooks) h(cam, t);
  };
  try {
    pose(0, 0);
    if (hiddenSig(r) !== sig) return null;
    for (const t of at) pose(t, 1 / 60);
    return at;
  } finally {
    Object.assign(T, saved);
    pose(0, 0);
    r.time = now;
  }
}

export function warmLater(engine, r, cameraAt, duration) {
  if (engine.options?.capture || (engine.options?.tune || {}).warm === 0) return;
  const render = r.render;
  r.render = function (cam, now) {
    r.render = render;
    const out = render.call(this, cam, now),
      t0 = performance.now(),
      T = r.temporal,
      saved = { ...T };
    try {
      const draw = (t, k) => {
        for (const u of engine.updaters) u(t, engine);
        Object.assign(T, { reset: k === 0, reason: k ? null : 'init', frames: k, dt: k ? 1 / 60 : 0, still: false });
        if (!k) for (const f of r.features) f.resetHistory?.('init', r);
        render.call(r, cameraAt(t), t);
      };
      const known = engine.bakes?.warm || engine.bakes?.now('cuts')?.meta.warm;
      engine.bakes?.end();
      const at =
        (known && known.duration === duration && replay(engine, cameraAt, known)) ||
        firstAppearances(engine, cameraAt, duration);
      for (const t of at) {
        draw(t, 0);
        draw(t + 1 / 60, 1);
      }
      if (at.length) draw(now, 0);
      engine.loadLog?.push(`warm: ${at.length} in ${(performance.now() - t0).toFixed(0)} ms`);
    } catch (e) {
      console.warn('warm-up skipped:', e?.message || e);
    } finally {
      Object.assign(T, saved);
    }
    return out;
  };
}
