export function install(E, r) {
  const p = r.P.part('trees');
  if (!p) return r.skip('no trees part');
  const info = { overlapped: false, deferred: 0 };
  const waits = [];
  const H = {
    on: true,
    later(q) {
      info.deferred++;
      const w = q.onSubmittedWorkDone();
      w.catch(() => {});
      waits.push(w);
      return Promise.resolve();
    },
    async expect(ctx, list, O) {
      if (O?.hcfg || !list.length) return null;
      try {
        const buf = await ctx.load(r.cfg.data || 'hero/data.bin');
        const n = new Uint32Array(buf, 0, 1)[0];
        if (!(n > 0 && n < buf.byteLength)) return null;
        const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
        const have = new Set(head.trees.map((t) => t.id));
        const ids = list.filter((h) => have.has(h.id)).map((h) => h.id);
        return ids.length ? { ids, buf } : null;
      } catch {
        return null;
      }
    },
    side(ctx, file, buf) {
      const mine = new Set(),
        c = Object.create(Object.getPrototypeOf(ctx), Object.getOwnPropertyDescriptors(ctx));
      c.addDraw = (o) => {
        const d = ctx.addDraw(o);
        mine.add(d);
        return d;
      };
      if (ctx.addPass)
        c.addPass = (o) => {
          const h = ctx.addPass(o);
          mine.add(h);
          return h;
        };
      if (file)
        Object.defineProperty(c, 'load', {
          value: (rel) => (rel === file ? Promise.resolve(buf) : ctx.load(rel)),
          configurable: true,
          enumerable: true,
          writable: true,
        });
      return {
        ctx: c,
        mine,
        drop() {
          buf = null;
        },
      };
    },
    order(a, b) {
      for (const L of [E.draws, E.hooks]) {
        const A = L.filter((x) => a.mine.has(x)),
          B = L.filter((x) => b.mine.has(x));
        if (!A.length || !B.length) continue;
        const seq = [...A, ...B];
        let k = 0;
        for (let i = 0; i < L.length; i++) if (a.mine.has(L[i]) || b.mine.has(L[i])) L[i] = seq[k++];
      }
    },
    async both(ctx, list, O, makeHero, makeRest) {
      const X = await H.expect(ctx, list, O);
      if (!X) {
        const hero = await makeHero(ctx);
        return { hero, r: await makeRest(ctx, new Set(hero?.ids || [])) };
      }
      const A = H.side(ctx, r.cfg.data || 'hero/data.bin', X.buf),
        B = H.side(ctx);
      const hp = makeHero(A.ctx);
      let rest = await makeRest(B.ctx, new Set(X.ids));
      const hero = await hp;
      A.drop();
      X.buf = null;
      const got = new Set(hero?.ids || []);
      if (got.size !== X.ids.length || !X.ids.every((i) => got.has(i))) {
        rest.dispose();
        for (const h of B.mine) {
          const i = E.hooks.indexOf(h);
          if (i >= 0) E.hooks.splice(i, 1);
        }
        rest = await makeRest(ctx, got);
        info.mismatch = true;
      } else {
        H.order(A, B);
        info.overlapped = true;
      }
      return { hero, r: rest };
    },
  };
  const L = globalThis.__vkLoad,
    held = new Map(),
    all = [];
  const defer = !globalThis.__vkLoadRec && L?.active && L.pipes && !L.reshaped?.length;
  const cap = E.capture;
  if (defer && typeof cap === 'function')
    E.capture = async function (...a) {
      if (all.length) {
        L.pipes?.flush?.();
        await Promise.all(all);
      }
      return cap.apply(this, a);
    };
  r.P.wrapInit(p, async (ctx, init) => {
    ctx.vkTrees = H;
    const p0 = ctx.pipeline,
      a0 = ctx.addDraw;
    if (defer) {
      ctx.pipeline = (o) => {
        const q = p0(o);
        if (!/^hero-/.test(o?.label || '')) return q;
        const h = {};
        held.set(h, q);
        q.catch(() => {});
        info.held = held.size;
        return Promise.resolve(h);
      };
      ctx.addDraw = (o) => {
        const q = held.get(o?.pipelines);
        if (!q) return a0(o);
        let d;
        const w = q.then(
          (v) => {
            d.pipelines = v;
            return v;
          },
          (e) => {
            ctx.warn?.('heroes failed: ' + e.message);
            d.remove();
            return {};
          },
        );
        d = a0({ ...o, pipelines: w });
        all.push(d.ready);
        return d;
      };
    }
    try {
      return await init(ctx);
    } finally {
      delete ctx.vkTrees;
      ctx.pipeline = p0;
      ctx.addDraw = a0;
    }
  });
  const wait = () => Promise.all(waits);
  wait.label = 'lb.trees';
  (E.lateInit ||= []).push(wait);
  r.ok(info);
}
