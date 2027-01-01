import { compose } from './crown.js';

const PIECE = 'fern-arch',
  AT = [-4.3, -1.4];

export default {
  async after(parts, ctx) {
    const H = ctx.hr;
    if (!H || !H.on(PIECE)) return;
    const p = H.near(AT[0], AT[1], { kind: 'treefern' });
    if (!p || p.src === 'atelier' || p.src === 'botanist') return;
    const R = compose(H, H.geo(p), p.root);
    if (!R || R.stats.tris > R.stats.tris0) {
      H.note(PIECE, 'left as it was');
      return;
    }
    const root = Array.from(p.root);
    H.remove(p, { wood: false, guests: false });
    H.add(PIECE, R.geometry, { kind: 'treefern', root });
    const { info, ...st } = R.stats;
    H.note(PIECE, st);
  },
};
