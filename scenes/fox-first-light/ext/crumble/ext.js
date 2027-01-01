import { softCode } from './soft.js';

const st = { on: false, held: null, live: true };
const KEYS = ['crater', 'matte'],
  ALL = [...KEYS, 'soft'];

export const ext = {
  name: 'crumble',
  order: 30,
  knobs: { k: 1, crater: 0, matte: 0, soft: 0.6 },
  data: 1,
  early(ctx, api) {
    const o = ctx.options?.crumble;
    Object.assign(st, {
      on: o !== false,
      held: null,
      live: true,
      L: null,
      opts: ctx.options || {},
      info: {},
      zone: null,
      log: [],
    });
    api.data(0, [0, 0, 0, 0]);
    if (o && typeof o === 'object') for (const k of ALL) if (Number.isFinite(o[k])) api.params[k] = o[k];
  },
  snow(cache, ctx) {
    if (!st.on) return cache;
    const Z = cache?.zone,
      I = ctx.fox?.impact?.position;
    st.zone = Z?.r > 0 ? [Z.x, Z.z, Z.r] : I ? [I[0], I[2], 0.7] : null;
    return cache;
  },
  shader(code, label) {
    if (!st.zone || label !== 'snowSurface') return code;
    const c = softCode(code, st.log);
    st.info.soft = c !== code;
    return c;
  },
  create(ctx, api) {
    if (st.log.length) console.warn('crumble splices missing', st.log.join(' | '));
    this.update(null, api);
    const L = ctx.world.tunables?.light;
    st.L = st.on && L && typeof L === 'object' ? L : null;
    ctx.world.crumble = st.info;
    st.info.holds = st.L ? KEYS.filter((k) => Number.isFinite(L[k])) : [];
  },
  off(on, api) {
    st.live = on;
    this.update(null, api);
  },
  update(f, api) {
    if (st.zone)
      api.data(0, [
        ...st.zone,
        st.live ? Math.min(1, Math.max(0, +api.params.k || 0)) * Math.max(0, +api.params.soft || 0) : 0,
      ]);
    const L = st.L;
    if (!L) return;
    if (!st.held) {
      if (!f) return;
      st.held = {};
      for (const k of st.info.holds) {
        const given = Number.isFinite(st.opts.tune?.['light.' + k]) || Number.isFinite(st.opts.light?.k?.[k]);
        if (given) continue;
        st.held[k] = { own: L[k], set: L[k] };
      }
      st.info.own = Object.fromEntries(Object.entries(st.held).map(([k, h]) => [k, h.own]));
      console.log('crumble', JSON.stringify(st.info));
    }
    const w = st.live ? Math.min(1, Math.max(0, +api.params.k || 0)) : 0;
    for (const k in st.held) {
      const h = st.held[k];
      if (L[k] !== h.set) {
        h.own = L[k];
        h.free = true;
      }
      const mine = +api.params[k] || 0,
        sig = w + ':' + mine;
      if (h.free && h.sig === sig) {
        h.set = L[k];
        continue;
      }
      h.free = false;
      h.sig = sig;
      L[k] = h.set = h.own + (mine - h.own) * w;
    }
  },
};
