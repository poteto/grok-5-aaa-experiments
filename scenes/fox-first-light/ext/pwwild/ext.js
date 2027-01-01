import { PW } from '../../modules/force/pw/contract.js';
import { LOOK } from '../../world/look.js';
import { FIELD } from '../../modules/force/pw/field.js';
import { LIST } from '../list.js';
import { build, DEF } from './hole.js';
import { FILL, fillCode } from './fill.js';

const GEO = ['size', 'depth', 'rim'];
const st = { on: false, live: true, r: null, shown: true };

export const ext = {
  name: 'pwwild',
  order: 60,
  knobs: { k: 1, size: DEF.size, depth: DEF.depth, fill: 1 },
  data: 3,
  early(ctx, api) {
    const o = ctx.options?.pwwild;
    Object.assign(st, {
      on: o !== false,
      live: true,
      r: null,
      shown: true,
      log: [],
      opts: ctx.options || {},
      O: o && typeof o === 'object' ? o : {},
    });
    for (let i = 0; i < 3; i++) api.data(i, [0, 0, 0, 0]);
    st.b = api.params.b = { ...FILL, ...(st.O.look || {}) };
    if (st.on && st.O.look !== false)
      FIELD.add({ name: 'pwwild', order: 60, patch: (code) => (st.r ? fillCode(code, st.log) : code) });
  },
  snow(cache, ctx) {
    if (!st.on || !cache?.seek || !cache.data) return cache;
    const T = { ...(globalThis.__perfTune || LOOK.tune || {}), ...(st.opts?.tune || {}), ...(ctx.options?.tune || {}) };
    const P = {};
    for (const k of GEO) if (Number.isFinite(T['pwwild.' + k])) P[k] = Math.max(0, T['pwwild.' + k]);
    const tr = LIST.find((e) => e.name === 'pwtrench');
    if (tr?.knobs && 'sink' in tr.knobs && cache.pwTrail && st.opts.pwtrench !== false && T['pwtrench.sink'] !== 0)
      P.collar = 0;
    Object.assign(P, st.O);
    delete P.look;
    const r = build(cache, ctx, PW, P);
    const c = r.cache,
      mine = c.seek,
      theirs = r.base.seek,
      zero = c.data.length / 1024;
    const d2 = new Uint32Array(c.data.length + 1024);
    d2.set(c.data);
    c.data = d2;
    const Z = [zero, zero, 0];
    c.seek = (ti, t) => (st.shown ? mine(ti, t) : theirs(ti, t) || (mine(ti, t) ? Z : null));
    st.r = r;
    console.log('pwwild', JSON.stringify(c.stats.pwwild));
    return c;
  },
  create(ctx, api) {
    const r = st.r;
    if (st.log.length) console.warn('pwwild splices missing', st.log.join(' | '));
    ctx.world.pwwild = r
      ? {
          stats: r.cache.stats.pwwild,
          look: false,
          tile: false,
          join: false,
          clods: r.clods,
          clear: r.clear,
          view: r.view,
          stand: r.way,
          hole: r.hole,
          zone: r.zone,
          missing: st.log,
          feet: r.foot,
        }
      : null;
    this.update(null, api);
  },
  off(on, api) {
    st.live = on;
    this.update(null, api);
  },
  update(f, api) {
    if (!st.r) return;
    const P = api.params;
    st.shown = st.live && (+P.k || 0) > 0.5;
    const r = st.r,
      b = st.b,
      num = (v) => Math.max(0, +v || 0);
    api.data(0, [
      r.centre[0],
      r.centre[1],
      Math.max(0.3, r.hole[2] + 0.1),
      st.shown && r.hole[3] > 0 ? Math.min(1, num(P.fill ?? 1)) : 0,
    ]);
    api.data(1, [num(b.lift), num(b.hue), num(b.grain), num(b.level)]);
    api.data(2, [r.lip[0], r.lip[1], num(b.clean) * r.lip[2], Math.min(1, num(b.core))]);
  },
};
