import { pattern, balance as hold } from '../../lib.js';
import { Rng, views, pieces, Out, balance, clamp, sstep } from './core.js';
import { planHead } from './head.js';
import { planColumns } from './column.js';

export const takes = ['massive', 'column', 'crust'];

export function build(col, env) {
  const o = col.opts || env.opts || {};
  if (o.off || !takes.includes(col.form) || col.tris < 24) return null;
  const src = views(col.v);
  const { limbs, solids } = pieces(src, col.i);
  const sun = col.sun || env.sun || [0.26, 0.93, -0.24];
  const dist = col.dist || 6;
  const K =
    clamp(o.strength !== undefined && Number.isFinite(+o.strength) ? +o.strength : 1, 0, 3) *
    (1 + 0.3 * sstep(3, 6, dist));
  const fd = col.filmDist || (col.film ? Math.max(dist, 4) : Math.max(dist, 6));
  const ctx = { col, env, src, rng: new Rng((col.seed | 0) ^ 0x5c17), sun, o, K, fd };
  ctx.pat = pattern(col, env);
  const budget = Math.max(col.tris, col.budget || col.tris * 4) * (o.k || 1);
  const shoots = limbs.filter((l) => l.limb),
    kept = limbs.filter((l) => !l.limb),
    parts = [];
  const sum = (l) => l.reduce((a, s) => a + s.nt, 0),
    lt = sum(shoots),
    st = sum(solids);
  const share = lt / Math.max(1, lt + st);
  let head = null;
  if (solids.length) {
    head = planHead(ctx, solids, budget * (1 - share));
    if (head) parts.push(head);
    else kept.push(...solids);
  }
  if (shoots.length) {
    const p = planColumns(ctx, shoots, budget * share);
    if (p) parts.push(p);
    else kept.push(...shoots);
  }
  if (!parts.length) return null;
  const gain = o.gain ?? (col.form === 'crust' ? 1.02 : 1.06 + 0.12 * (head ? head.close : 0));
  const make = (lv) => {
    const out = new Out(src, Math.max(1024, (budget >> 1) >> lv));
    for (const p of parts) p.emit(out, Math.min(lv, p.nlev));
    if (kept.length) {
      const m = new Int32Array(src.n).fill(-1);
      for (const p of kept) out.keep(col.i, p.t0, p.t1, m);
    }
    balance(out);
    const r = out.pack(true);
    if (head && head.tscale) {
      const H = new Int16Array(r.v),
        U = new Uint8Array(r.v);
      for (let i = 0; i < out.nv; i++) if (U[i * 32 + 30] === head.mat0) H[i * 16 + 8] = head.tscale;
    }
    hold(r, sun, gain);
    return r;
  };
  const r = make(0);
  if (!r.i.length) return null;
  const levels = [];
  const nlev = 0;
  let prev = r.i.length,
    perr = 0;
  for (let lv = 1; lv <= nlev; lv++) {
    const L = make(lv);
    if (!L.i.length || L.i.length > prev * 0.8) continue;
    let err = 0;
    for (const p of parts) if (p.nlev) err = Math.max(err, p.err(Math.min(lv, p.nlev)));
    err = Math.max(Number.isFinite(err) ? err : 0.004 * lv, perr * 1.3, 1e-3);
    levels.push({ err, ...L });
    prev = L.i.length;
    perr = err;
  }
  return { ...r, levels: levels.length ? levels : undefined, hold: false, reduce: 'solid' };
}
