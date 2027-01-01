import { watchCode } from './fresh.js';

export function install(E, r) {
  if (globalThis.__vkLoadRec) return r.skip('recording for the load bake');
  const L = globalThis.__vkLoad;
  if (!L?.active || !L.pipes || L.reshaped?.length) return r.skip('needs the load bake for these parts');
  const ok = new Set(r.cfg.draws || []);
  if (!ok.size) return r.skip('no draws');
  const info = { draws: 0 },
    all = [];
  const mineOf = (p) => !p.standin && [...ok].some((n) => n.startsWith(p.name + '/'));
  const code = r.cfg.code || {};
  const fresh = watchCode(
    Object.fromEntries(E.parts.filter((p) => mineOf(p) && code[p.name]).map((p) => [p.name, code[p.name]])),
  );
  const settle = async () => {
    if (all.length) {
      L.pipes?.flush?.();
      await Promise.allSettled(all.splice(0));
    }
  };
  const cap = E.capture;
  if (typeof cap === 'function')
    E.capture = async function (...a) {
      await settle();
      return cap.apply(this, a);
    };
  for (const p of E.parts) {
    const mine = mineOf(p);
    if (!mine && !r.cfg.settle) continue;
    r.P.wrapInit(p, async (ctx, init) => {
      const api = await load(ctx, init);
      if (r.cfg.settle)
        try {
          if (api && typeof api.ready === 'function') {
            const f = api.ready;
            api.ready = async function (...a) {
              await settle();
              return f.apply(this, a);
            };
          } else if (!api?.ready && typeof p.mod.ready === 'function') {
            const f = p.mod.ready;
            p.mod = {
              ...p.mod,
              ready: async (...a) => {
                await settle();
                return f(...a);
              },
            };
          }
        } catch {}
      return api;
    });
    async function load(ctx, init) {
      if (!mine) return init(ctx);
      if (!(await fresh(p.name))) {
        (info.changed ||= []).push(p.name);
        try {
          L.pipes?.flush?.();
        } catch {}
        return init(ctx);
      }
      const a0 = ctx.addDraw,
        held = [];
      let open = true;
      const add = function (o) {
        const d = a0.call(this, o);
        if (open && d && d.ready && !o?.pipelines && ok.has(d.name)) {
          const real = d.ready,
            now = Promise.resolve(d);
          Object.defineProperty(d, 'ready', {
            configurable: true,
            enumerable: true,
            get: () => (open ? now : real),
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
      try {
        return await init(ctx);
      } finally {
        open = false;
        if (ctx.addDraw === add) ctx.addDraw = a0;
        for (const [d, real] of held)
          if (Object.getOwnPropertyDescriptor(d, 'ready')?.get)
            Object.defineProperty(d, 'ready', { value: real, configurable: true, enumerable: true, writable: true });
      }
    }
  }
  r.ok(info);
  r.live(() =>
    info.changed && !info.draws
      ? { on: false, skipped: 'code changed since the bake: ' + info.changed.join(', ') }
      : {},
  );
}
