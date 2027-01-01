import { Rng } from '../../corals/util.js';
import { growCushion } from './cushion.js';
import { growAntlers } from './antlers.js';
import { growGiantThicket, shapePatch, patchHabit } from './giant.js';

const MIX = {
  corymb: [
    ['corymb', 0.45],
    ['digitate', 0.25],
    ['tangled', 0.3],
  ],
  branch: [['staghorn', 1]],
  hispid: [['hispid', 1]],
  bush: [
    ['pocillopora', 0.55],
    ['stylophora', 0.45],
  ],
};

export const FAR = { corymb: 20, branch: 16, hispid: 16, bush: 16 };

export function pickHabit(form, h) {
  const L = MIX[form];
  if (!L) return '';
  let a = 0;
  for (const [n, w] of L) {
    a += w;
    if (h < a) return n;
  }
  return L[L.length - 1][0];
}

export const will = (s, F, g) => !!g.infill || !(!MIX[F.form] || (!g.near && s.dist >= (g.far || FAR[F.form])));

export function grow(M, s, F, rng, g) {
  if (g.kind === 'patch' && g.arbor) {
    const q = new Rng(s.seed);
    return { kin: g.kin, H: growAntlers(M, s, F, q, 'arbor', true, true).H };
  }
  if (g.kind === 'patch' && g.shape && g.kin) {
    const hb = patchHabit(s);
    return { kin: g.kin, H: shapePatch(M, s, hb ? { ...g, stock: () => g.stock(hb.V) } : g).H };
  }
  if (g.kind === 'patch' && g.shape) {
    const hb = patchHabit(s);
    if (hb) return { kin: hb.kin, H: shapePatch(M, s, { ...g, stock: () => g.stock(hb.V) }).H };
  }
  if (g.kind === 'patch') return g.shape ? { H: shapePatch(M, s, g).H } : null;
  if (g.infill) return { H: growCushion(M, s, F, rng, g, 'infill').H };
  if (!MIX[F.form] || (!g.near && s.dist >= (g.far || FAR[F.form]))) return null;
  const name = g.arbor ? 'arbor' : pickHabit(F.form, g.habit);
  const q = new Rng(s.seed);
  if (g.kind === 'reef') {
    q.next();
    q.next();
  }
  if (F.form === 'corymb' && g.near) return { H: growCushion(M, s, F, q, { ...g, kin: g.a || s.seed }, g.near).H };
  const r =
    F.form === 'corymb' ? growCushion(M, s, F, q, g, name) : growAntlers(M, s, F, q, g.near || name, g.full, g.mid);
  return { H: r.H };
}
export function giant(M, S, rng, res, E, stock) {
  return growGiantThicket(M, S, rng, res, E, stock);
}
