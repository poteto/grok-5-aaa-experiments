const LIMIT = 3000,
  SLICE = 4;

export function restful(ctrl, r, world, opts, draw, free) {
  if (opts.capture || typeof requestAnimationFrame !== 'function') return;
  const settle0 = ctrl.settle;
  const stats = (world.rest = {
    calls: 0,
    waited: 0,
    ms: 0,
    dropped: 0,
    late: 0,
    frames: 0,
    busy: false,
    done: Promise.resolve(),
  });
  let job = null;
  const warn = (e) => console.warn('[rest] ' + (e?.message || e));
  const idle = () => r.device.queue.onSubmittedWorkDone();
  const stop = (dropped) => {
    if (!job) return;
    const j = job;
    job = null;
    cancelAnimationFrame(j.raf);
    stats.busy = false;
    if (dropped) stats.dropped++;
    j.end();
  };
  for (const k of [
    'setCamera',
    'setTime',
    'renderFrame',
    'resize',
    'play',
    'dispose',
    'tune',
    'setDebug',
    'renderReference',
  ]) {
    const f0 = ctrl[k];
    if (typeof f0 === 'function')
      ctrl[k] = function (...a) {
        stop(true);
        return f0.apply(this, a);
      };
  }
  {
    const set0 = ctrl.setCamera;
    let held = null;
    ctrl.setCamera = function (...a) {
      const out = set0.apply(this, a),
        K = world.foxauxLod?.params;
      if (K && K.close > 0 && K.budget > 0) {
        if (free()) {
          if (held === null) {
            held = K.close;
            K.close = Math.min(held, K.budget);
          }
        } else if (held !== null) {
          K.close = held;
          held = null;
        }
      }
      return out;
    };
  }
  const begin = (n, owed = 0) => {
    const tex = world.tex?.fill && world.tex.K?.on > 0 ? world.tex : null,
      L = free() ? [...(world.restWork || [])] : [];
    if (!tex && !L.length && !owed) return;
    const j = (job = {
      raf: 0,
      t0: performance.now(),
      open: L.length,
      first: true,
      tail: !tex && !L.length ? owed : -1,
      any: owed > 0,
      end: null,
    });
    stats.busy = true;
    stats.frames = 0;
    stats.done = new Promise((ok) => {
      j.end = ok;
    });
    const seen = () => world.lod?.stats?.tris,
      was = seen();
    let begun = false;
    const next = () => {
      if (job === j) j.raf = requestAnimationFrame(tick);
    };
    const one = () => {
      draw();
      stats.frames++;
      idle().then(next, () => {
        if (job === j) stop(true);
      });
    };
    function tick() {
      if (job !== j) return;
      try {
        if (!begun) {
          begun = true;
          j.t0 = performance.now();
          if (L.length) {
            for (const f of L)
              Promise.resolve()
                .then(f)
                .catch(warn)
                .then(() => {
                  j.open--;
                });
            return next();
          }
        }
        if (j.tail < 0) {
          let left = -1;
          if (tex) {
            left = tex.fill(SLICE, j.first);
            if (left >= 0) j.any = true;
          }
          j.first = false;
          if (j.open > 0) j.any = true;
          const late = performance.now() - j.t0 > LIMIT;
          if ((left > 0 || j.open > 0) && !late) return one();
          if (late) stats.late++;
          if (L.length)
            for (const f of world.restEnd || [])
              try {
                f();
              } catch (e) {
                warn(e);
              }
          stats.ms = Math.round(performance.now() - j.t0);
          if (!j.any) {
            if (!L.length) return stop(false);
            draw();
            if (seen() === was) return stop(false);
          }
          stats.waited++;
          j.tail = Math.max(1, n);
        }
        if (j.tail-- > 0) return one();
        stop(false);
      } catch (e) {
        warn(e);
        stop(true);
      }
    }
    j.go = tick;
    return j;
  };
  ctrl.settle = function (n = 16) {
    stop(true);
    stats.calls++;
    if (free() && !world.tex?.rest && n > 0) {
      const j = begin(n, n);
      j.raf = requestAnimationFrame(() => j.go());
      return Promise.resolve();
    }
    const tex = world.tex,
      held = tex?.fill && tex.rest;
    if (held) tex.rest = undefined;
    let p;
    try {
      p = settle0.call(this, n);
    } finally {
      if (held) tex.rest = held;
    }
    const q = (stats.quiet = Promise.resolve(p)
      .catch(() => {})
      .then(() => {
        if (stats.quiet === q) stats.quiet = null;
      }));
    const j = begin(n);
    if (j)
      Promise.resolve(p).then(
        () => {
          if (job === j) j.raf = requestAnimationFrame(() => j.go());
        },
        () => {
          if (job === j) stop(true);
        },
      );
    return p;
  };
}
