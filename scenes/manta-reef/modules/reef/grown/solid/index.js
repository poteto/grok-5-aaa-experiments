import { giantTables } from './giant.js';
import { growMassive } from './massive.js';
import { growCrust, growTable } from './crust.js';
import { growShelf } from './shelf.js';
import { h01 } from './geo.js';

const whorl = (M, s, F, rng, g) =>
  g.kind === 'reef' && s.dist > 7 && h01(s.seed, 67) < 0.3 ? growMassive(M, s, F, rng, g, 'spread') : null;

const shelf = (M, s, F, rng, g) => (s.dist < 7.5 ? null : growShelf(M, s, F, rng, g));

const GROW = {
  massive: (M, s, F, rng, g) => growMassive(M, s, F, rng, g),
  crust: growCrust,
  table: growTable,
  shelf,
  whorl,
};

export const will = (s, F, g) =>
  !!GROW[F.form] &&
  !(s.rmean < 0.03) &&
  !(GROW[F.form] === shelf && s.dist < 7.5) &&
  !(GROW[F.form] === whorl && !(g.kind === 'reef' && s.dist > 7 && h01(s.seed, 67) < 0.3));

export function grow(M, s, F, rng, g) {
  const fn = GROW[F.form];
  if (!fn || !(g.H > 0) || s.rmean < 0.03) return null;
  if (g.infill) {
    g.habit ??= 0.5;
    g.wear ??= 0.3;
    g.fuse ??= 0;
  }
  return fn(M, s, F, rng, g);
}
export function giant(M, S, rng, res, E, stock) {
  return giantTables(M, S, rng, res, stock);
}
