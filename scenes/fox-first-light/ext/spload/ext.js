import { unblock, opt, installed, guard } from './wait.js';
import { trim } from './trim.js';
import { ahead } from './ahead.js';
import { overlap } from './overlap.js';
import { steady } from './steady.js';

const KNOBS = {
  flesh: 1,
  gape: 1,
  gapeEarly: 1,
  saliva: 1,
  twins: 1,
  unused: 1,
  solve: 1,
  again: 1,
  beside: 1,
  overlap: 1,
  steady: 1,
};
let st = null,
  settle = null,
  busy = null;
const undo = [];
const done = () => {
  while (undo.length)
    try {
      undo.pop()();
    } catch {}
};

function health(s, K) {
  const why = [...new Set(s.skip.map((w) => String(w).split('\n')[0].slice(0, 160)))];
  const note = (k, w) => {
    if (!why.some((x) => x.startsWith(k))) why.push(k + ': ' + w);
  };
  if (K.solve && s.ahead?.solve && !s.ahead.solve.includes('own'))
    note('solve', 'early result not used, inputs changed');
  if (K.overlap && busy && !busy.ran) note('overlap', 'the scene did not wait for its compiles where expected');
  const served = [
      s.gape,
      s.saliva,
      s.twins,
      s.unused,
      s.gapeEarly,
      s.overlap,
      s.ahead?.solve?.length,
      typeof s.flesh === 'number' && s.flesh,
    ].filter(Boolean).length,
    acted = served > 0;
  return {
    state: !acted ? 'off' : why.length ? 'partial' : 'on',
    served,
    total: served + why.length,
    why: acted || why.length ? why : ['nothing to do in this build'],
    ...(s.note?.length ? { note: [...new Set(s.note)].join('; ') } : {}),
  };
}
const report = (ctx, s, h) => {
  Object.defineProperty(s, 'health', {
    value: () => {
      try {
        return h();
      } catch (e) {
        return { state: 'off', served: 0, total: 0, why: ['health: ' + (e?.message || e)] };
      }
    },
    configurable: true,
  });
  ctx.world.spload = s;
  return s;
};

export const ext = {
  name: 'spload',
  order: 3100,
  async early(ctx, api) {
    done();
    st = settle = busy = null;
    try {
      const o = ctx.options.spload;
      if (o === false || o === 0) {
        report(ctx, { on: false, skip: [] }, () => ({ state: 'off', served: 0, total: 0, why: ['switched off'] }));
        return;
      }
      const me = { on: true, flesh: 0, gape: 0, saliva: 0, twins: 0, skip: [] };
      const K = Object.assign(api?.params || {}, KNOBS, o && typeof o === 'object' ? o : {});
      st = report(ctx, me, () => health(me, K));
      const exts = (await opt('../core.js'))?.EXTS || [];
      if (exts.length) installed(exts);
      const peer = (n) => ctx.options[n] !== false && ctx.options[n] !== 0 && exts.some((e) => e.name === n);
      if (peer('spflesh')) st.flesh = 'spflesh';
      await guard(st, 'steady', () => steady(ctx, K, st, undo, exts));
      busy = await guard(st, 'overlap', () => overlap(ctx, K, st, exts));
      await guard(st, 'solve', () => ahead(ctx, K, st, undo, exts));
      settle = await guard(st, 'unused', () => trim(ctx, K, st, undo));
      await guard(st, 'compiles', () => unblock(ctx, { ...K, ...(peer('spflesh') ? { flesh: 0 } : {}) }, st, undo));
    } catch (e) {
      done();
      const w = 'gave up: ' + (e?.message || e);
      try {
        if (st) st.skip.push(w);
        else report(ctx, { on: false, skip: [w] }, () => ({ state: 'off', served: 0, total: 0, why: [w] }));
      } catch {}
    }
  },
  create(ctx) {
    if (!st) return null;
    if (!ctx.world.spload) ctx.world.spload = st;
    try {
      settle?.();
    } catch (e) {
      st.skip.push('unused: ' + (e?.message || e));
    }
    console.log('[spload]', JSON.stringify(st));
    return null;
  },
  update() {
    if (undo.length && !busy?.on) done();
  },
  off(v) {
    if (st) st.on = !!v;
  },
};
