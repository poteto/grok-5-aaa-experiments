import { balance } from '../../lib.js';
import { views, Rng, pieces, clamp, hash, mix, sstep } from './core.js';
import { buildTable } from './tables.js';
import { buildSheets } from './sheets.js';

export const takes = ['table', 'shelf', 'whorl'];

export async function init(env) {}

export function build(col, env) {
  if (!takes.includes(col.form) || !col.i || col.i.length < 30) return null;
  const K = col.opts || env.opts || {};
  const M = views(col.v);
  const { limbs, parts } = pieces(col, M);
  if (!parts.length) return null;
  const ax = col.axis || [0, 1, 0],
    l = Math.hypot(ax[0], ax[1], ax[2]);
  const up = l > 0.1 ? [ax[0] / l, ax[1] / l, ax[2] / l] : [0, 1, 0];
  const sun = col.sun || env.sun || [0.26, 0.93, -0.24];
  const strength = clamp(
    Number.isFinite(+K.strength) && K.strength !== undefined && K.strength !== null ? +K.strength : 1,
    0,
    3,
  );
  const dist = col.dist || 6;
  const fdist = col.filmDist > 0 ? col.filmDist : Math.max(dist, 6);
  const budget = Math.min((col.budget || col.tris * 4) * (K.spend ?? 1), col.form === 'table' ? 140000 : 45000);
  const ctx = { M, col, env, rng: new Rng(hash(col.seed | 0, col.id, 17)), up, sun, K, strength, fdist, budget };
  const r = col.form === 'table' ? buildTable(ctx, parts, limbs) : buildSheets(ctx, parts, limbs, col.form);
  if (!r) return r;
  const trim =
    (K.trim ?? 1) *
    (col.form === 'table'
      ? mix(TRIM.near, TRIM.far, sstep(1.5, 3.5, dist))
      : mix(TRIM.sheetNear, TRIM.sheet, sstep(2, 4, dist)));
  balance(r, sun, trim);
  for (const L of r.levels || []) balance(L, sun, trim);
  r.hold = false;
  return r;
}
const TRIM = { near: 1.2, far: 0.93, sheet: 1.0, sheetNear: 1.12 };
