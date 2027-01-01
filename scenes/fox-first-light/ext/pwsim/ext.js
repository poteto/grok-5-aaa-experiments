import { LIST } from '../list.js';
import { readBake, player } from './bake.js';
import { solve } from './solve.js';

const st = {};
export const ext = {
  name: 'pwsim',
  order: 45,
  async early(ctx) {
    const o = ctx.options?.pwsim;
    globalThis.__pwsim = null;
    st.on = o !== false;
    st.o = o && typeof o === 'object' ? o : {};
    st.ms = 0;
    if (!st.on) return;
    const t0 = performance.now();
    try {
      const r = await fetch(new URL('./' + (st.o.file || 'sim.bin'), import.meta.url));
      if (r.ok) globalThis.__pwsim = player(await readBake(await r.arrayBuffer()), st.o);
    } catch (e) {
      console.warn('pwsim: no bake', e?.message || e);
    }
    st.ms = performance.now() - t0;
  },
  snow(cache, ctx) {
    if (!st.on) return cache;
    const t0 = performance.now(),
      b = solve(cache, ctx);
    if (b) {
      globalThis.__pwsim = player(b, st.o);
      st.ms = performance.now() - t0;
    }
    const tr = LIST.find((e) => e.name === 'pwtrench');
    if (tr && !tr.__pwsim) {
      const f = tr.snow;
      tr.__pwsim = true;
      tr.snow = function (c, x) {
        const r = f.call(this, c, x);
        if (globalThis.__pwsim)
          console.log('pwsim', JSON.stringify({ ...globalThis.__pwsim.stats, ms: Math.round(st.ms) }));
        return r;
      };
    }
    return cache;
  },
  create(ctx) {
    ctx.world.pwsim = globalThis.__pwsim ? { ...globalThis.__pwsim, ms: st.ms } : null;
  },
};
