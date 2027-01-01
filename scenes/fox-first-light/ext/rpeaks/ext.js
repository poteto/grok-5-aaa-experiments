import { SPIRE, spireShader } from '../../film/rpeaks/spires.js';
const st = { live: true, hit: 0 };
export const ext = {
  name: 'rpeaks',
  order: 500,
  knobs: { ...SPIRE },
  data: 3,
  shader(code, label) {
    if (label !== 'treesImp') return code;
    const c = spireShader(code);
    if (c !== code) st.hit++;
    return c;
  },
  create(ctx, api) {
    ctx.world.rpeaks = st;
    this.update(null, api);
  },
  off(on, api) {
    st.live = on;
    this.update(null, api);
  },
  update(f, api) {
    const p = api.params;
    api.data(0, [st.live ? p.k : 0, p.from, Math.max(0.2, p.size), p.dens]);
    api.data(1, [p.wide, p.form, p.tone, p.gap]);
    api.data(2, [p.slope, Math.max(0.3, p.spread), Math.max(0.2, p.soft), p.clump]);
  },
};
