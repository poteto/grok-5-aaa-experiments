const now = () => performance.now();

function waits(E, r) {
  const info = { deferred: 0 },
    all = [];
  r.P.hooks.later = (q, then) => {
    info.deferred++;
    const w = q.onSubmittedWorkDone();
    all.push(
      w.then(
        () => {
          try {
            then?.();
          } catch {}
        },
        () => {},
      ),
    );
    r.ok(info);
    return Promise.resolve();
  };
  r.P.late.push(async () => {
    delete r.P.hooks.later;
    await Promise.all(all);
  });
}

const pooled = (key) => (E, r) => {
  const info = { jobs: 0 };
  r.P.hooks[key] = {
    info,
    ok(ms) {
      info.jobs++;
      info.ms = ms;
      r.ok(info);
    },
    skip(why) {
      r.skip(why);
    },
  };
};

function ahead(E, r) {
  const c = r.cfg,
    p = r.P.part(c.part);
  if (!p) return r.skip(`no ${c.part} part`);
  const url = new URL('../../' + c.mod, import.meta.url).href;
  let job = null;
  const start = (pool) => {
    if (!job && pool) {
      job = pool.run(url, 'vkL2Make', [], { transfer: true, maxMB: 0.001 });
      job.catch(() => {});
    }
    return job;
  };
  r.P.wrapInit(p, async (ctx, init) => {
    try {
      if (ctx.pool) {
        const t0 = now();
        let t;
        const v = await Promise.race([
          start(ctx.pool),
          new Promise((res) => {
            t = setTimeout(() => res(null), r.P.rec ? 5000 : (c.wait ?? 300));
          }),
        ]);
        clearTimeout(t);
        if (v) {
          (await import(url)).vkL2Put(v);
          r.ok({ waitedMs: Math.round(now() - t0) });
        } else r.skip('not ready in time');
      } else r.skip('no worker pool');
    } catch (e) {
      r.skip(e);
    }
    return init(ctx);
  });
  const first = E.parts[0];
  if (first && first !== p && !r.P.rec)
    r.P.wrapInit(first, (ctx, init) => {
      try {
        const C = globalThis.__vkLoad?.cache;
        if (C?.poolFor) start(C.poolFor(p.name, url));
      } catch {}
      return init(ctx);
    });
}

function lodLater(E, r) {
  if (!r.P.part(r.cfg.part)) return r.skip(`no ${r.cfg.part} part`);
  const info = { held: 0 },
    all = [];
  r.P.hooks.lod = {
    hold(p, undo) {
      info.held++;
      r.ok(info);
      const q = Promise.resolve(p).then(
        (v) => v,
        (e) => {
          info.failed = (info.failed || 0) + 1;
          try {
            undo(e);
          } catch {}
          return {};
        },
      );
      all.push(q);
      return q;
    },
  };
  const settle = async () => {
    delete r.P.hooks.lod;
    if (all.length) {
      try {
        globalThis.__vkLoad?.pipes?.flush?.();
      } catch {}
      await Promise.all(all);
    }
  };
  const cap = E.capture;
  if (typeof cap === 'function')
    E.capture = async function (...a) {
      if (all.length) await settle();
      return cap.apply(this, a);
    };
  r.P.late.push(settle);
}

export const MODULES = {
  'lod-later': lodLater,
  'gpu-waits': waits,
  'aerial-field': (E, r) => {
    r.P.hooks.field = () => r.ok();
  },
  'sward-workers': pooled('sward'),
  'hero-noise': ahead,
};

function onDump(P, fn) {
  if (!P.dump) {
    P.dump = [];
    const run = () => {
      const R = globalThis.__rec;
      if (!R || !Array.isArray(R.pipes) || P.dumped) return;
      P.dumped = true;
      for (const f of P.dump)
        try {
          f(R);
        } catch (e) {
          console.warn('[dspeed-load2] ' + (e?.message || e));
        }
    };
    const d0 = globalThis.__recDump;
    if (typeof d0 === 'function')
      globalThis.__recDump = function (...a) {
        run();
        return d0.apply(this, a);
      };
    else {
      const H = globalThis.__vkLoadRec,
        done = H?.done;
      if (H)
        H.done = function (...a) {
          run();
          return done?.apply(this, a);
        };
    }
  }
  P.dump.push(fn);
}
const drawOf = (D, p) => (p.kind === 'r' && D ? D[p.label] || D[String(p.label).replace(/\.shadow$/, '')] : null);

function awaitedFirst(E, r) {
  if (!r.P.rec) {
    const L = globalThis.__vkLoad;
    return L?.active && L.pipes ? r.ok('order set by the load bake') : r.skip('needs the load bake');
  }
  if (!globalThis.__rec) return r.skip('no recording');
  const leave = new Set(r.cfg.leave || []);
  r.ok('recording');
  onDump(r.P, (R) => {
    const D = R.deps?.draws;
    if (!D) return;
    const parts = new Set(R.parts || []),
      used = new Set(),
      marked = new Set();
    for (const p of R.pipes) if (p.use !== undefined && parts.has(p.usePh)) used.add(p.key);
    for (const p of R.pipes.slice().sort((a, b) => a.at - b.at)) {
      if (
        p.sync ||
        p.tx ||
        p.aw ||
        !parts.has(p.ph) ||
        leave.has(p.ph) ||
        used.has(p.key) ||
        marked.has(p.key) ||
        drawOf(D, p)
      )
        continue;
      const a = R.partAt?.[p.ph],
        b = R.partEnd?.[p.ph];
      if (a === undefined || b === undefined || p.at < a || p.at + (p.ms || 0) > b + 5) continue;
      const own = String(p.label || '').split('/');
      if (own.length > 1 && own[0] !== p.ph && parts.has(own[0])) continue;
      marked.add(p.key);
      p.aw = 1;
      p.l2 = 1;
    }
    R.l2Awaited = marked.size;
  });
}

function grassLater(E, r) {
  const p = r.P.part(r.cfg.part);
  if (!p) return r.skip(`no ${r.cfg.part} part`);
  const L = globalThis.__vkLoad;
  if (!r.P.rec && !(L?.active && L.pipes && !L.reshaped?.length)) return r.skip('needs the load bake for these parts');
  const info = { draws: 0 },
    all = [];
  const settle = async () => {
    if (all.length) {
      try {
        L?.pipes?.flush?.();
      } catch {}
      await Promise.allSettled(all.splice(0));
    }
  };
  r.P.wrapInit(p, async (ctx, init) => {
    const a0 = ctx.addDraw,
      held = [];
    let open = true;
    const add = function (o) {
      const d = a0.call(this, o);
      if (open && d && d.ready && !o?.pipelines && typeof d.ready.then === 'function') {
        const real = d.ready,
          soon = Promise.resolve(d);
        Object.defineProperty(d, 'ready', {
          configurable: true,
          enumerable: true,
          get: () => (open ? soon : real),
          set(v) {
            Object.defineProperty(d, 'ready', { value: v, configurable: true, enumerable: true, writable: true });
          },
        });
        held.push([d, real]);
        all.push(real);
        info.draws++;
      }
      return d;
    };
    ctx.addDraw = add;
    r.P.hooks.grass = (q) => {
      all.push(q);
      info.beside = (info.beside || 0) + 1;
    };
    try {
      return await init(ctx);
    } finally {
      open = false;
      delete r.P.hooks.grass;
      if (ctx.addDraw === add) ctx.addDraw = a0;
      for (const [d, real] of held)
        if (Object.getOwnPropertyDescriptor(d, 'ready')?.get)
          Object.defineProperty(d, 'ready', { value: real, configurable: true, enumerable: true, writable: true });
      if (info.draws) r.ok(info);
      else r.skip('no draws');
    }
  });
  const cap = E.capture;
  if (typeof cap === 'function')
    E.capture = async function (...a) {
      await settle();
      return cap.apply(this, a);
    };
  settle.label = 'lb2.grass';
  (E.lateInit ||= []).unshift(settle);
  if (r.P.rec)
    onDump(r.P, (R) => {
      for (const k in R.deps?.draws || {})
        if (R.deps.draws[k].part === p.name && !R.deps.draws[k].odd) delete R.deps.draws[k].wait;
    });
}

MODULES['awaited-first'] = awaitedFirst;
MODULES['grass-later'] = grassLater;
