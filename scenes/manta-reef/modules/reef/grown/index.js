import { GROWN } from './config.js';
import { SPECIES } from '../corals/species.js';
import { Rng } from '../corals/util.js';
import { recoverGrowth } from '../material/coral/growth.js';
import { packThicket } from '../material/coral/thicket.js';
import * as branch from './branch/index.js';
import * as solid from './solid/index.js';

const FAMILY = {
  branch: 'branch',
  hispid: 'branch',
  corymb: 'branch',
  bush: 'branch',
  column: 'branch',
  massive: 'solid',
  crust: 'solid',
  table: 'solid',
  shelf: 'solid',
  whorl: 'solid',
};
const MODS = { branch, solid };

export function regrow(M, s, F, g) {
  if (!GROWN.on || s.dist > GROWN.far) return null;
  const G = g.form >= 0 && SPECIES[g.form] ? SPECIES[g.form] : F;
  const fam = FAMILY[G.form];
  if (!GROWN[fam]) return null;
  if (GROWN.pick[G.form] === 'stock' && !g.infill) return null;
  const v0 = M.nv,
    i0 = M.ni,
    st = [M.mat, M.uvs, M.canopy, M.fade, M.extra, M.soft, M.col];
  const rng = new Rng(s.seed + 4049);
  if (G !== F) {
    M.mat = G.pat;
    M.uvs = rng.range(0.85, 1.2) / G.tile;
  }
  g.F0 = F;
  g.variant = GROWN.variant;
  const r = MODS[fam].grow(M, s, G, rng, g);
  [M.mat, M.uvs, M.canopy, M.fade, M.extra, M.soft, M.col] = st;
  if (!r) {
    M.nv = v0;
    M.ni = i0;
    return null;
  }
  r.F = G;
  r.v0 = v0;
  r.i0 = i0;
  return r;
}

export function willRegrow(s, F, g) {
  if (!GROWN.on || s.dist > GROWN.far) return false;
  const G = g.form >= 0 && SPECIES[g.form] ? SPECIES[g.form] : F;
  const fam = FAMILY[G.form];
  if (!GROWN[fam]) return false;
  if (GROWN.pick[G.form] === 'stock' && !g.infill) return false;
  return MODS[fam].will(s, G, g);
}

export function finish(M, s, r) {
  if (r.own === 'all') return;
  if (r.own === 'trace') packThicket(M, r.v0, M.nv, r.i0, M.ni, s);
  else recoverGrowth(M, r.v0, M.nv, r.i0, M.ni, s, r.F.form);
}

export function regrowGiant(M, S, rng, res, E, stock) {
  if (!GROWN.on) return false;
  const fam = E ? 'branch' : 'solid';
  if (!GROWN[fam] || !MODS[fam].giant || GROWN.pickGiant[S.kind] === 'stock') return false;
  return !!MODS[fam].giant(M, S, rng, res, E, stock);
}
