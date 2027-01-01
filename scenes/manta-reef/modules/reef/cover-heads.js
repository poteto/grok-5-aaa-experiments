export const K = { vary: 26, grooves: 0.7, wear: 0.6, cut: true, on: true };
export const GONE = -3,
  MID = 100,
  FULL = 101,
  ARBOR = 102,
  LEAD = 1000;
import { H, STRIDE } from './corals/site.js';
import { SPECIES } from './corals/species.js';
import { hash } from './corals/util.js';
import { XW, PLAN } from './grown/plan.js';

export const HEADS = [
  ['platygyra', 'dome', 'meander', 1.15, 0.95, 1.05, 0.98, 0.05, -0.05, 0, 1.0, 1.8],
  ['porites', 'lobed', 'knobs', 1.2, 1.0, 1.05, 0.9, 0.2, 0.05, 1, 1.3, 0.9],
  ['favites', 'dome', 'cerioid', 1.3, 0.9, 0.9, 0.95, -0.12, -0.1, 0, 1.1, 0.9],
  ['lobophyllia', 'flabello', 'valleys', 1.0, 0.95, 1.05, 0.9, 0.18, 0.3, 0, 1.0, 1.1],
  ['dipsastraea', 'knobby', 'plocoid', 1.25, 0.95, 1.0, 1.0, -0.05, 0.25, 0, 1.1, 0.9],
  ['porites', 'skirt', 'nodule', 1.3, 0.9, 1.0, 0.95, 0.1, -0.25, 0, 1.2, 0.7],
  ['lobophyllia', 'phaceloid', 'lobo', 1.0, 0.9, 1.05, 0.88, -0.05, 0.1, 0, 1.0, 0.9],
  ['favites', 'fused', 'valleys', 1.2, 0.9, 0.95, 0.92, 0.25, -0.1, 0, 1.1, 0.9],
  ['platygyra', 'fused', 'meander', 1.0, 0.85, 1.05, 1.04, -0.1, -0.12, 0, 1.2, 1.3],
  ['platygyra', 'dome', 'valleys', 1.1, 0.95, 1.1, 0.98, 0.1, -0.2, 0, 1.0, 1.2],
  ['platygyra', 'dome', 'meander', 1.0, 1.0, 1.0, 1.0, 0, 0, 0, 0.7, 0, 1],
  ['platygyra', 'dome', 'meander', 1.05, 1.0, 1.1, 1.0, 0, 0, 0, 0.8, 0, 2],
  ['platygyra', 'dome', 'valleys', 1.0, 1.0, 1.1, 1.0, 0, 0, 0, 0.7, 0, 2],
  ['favites', 'dome', 'valleys', 1.0, 1.0, 1.1, 1.0, 0, 0, 0, 0.8, 0, 2],
  ['platygyra', 'dome', 'meander', 0.95, 1.0, 1.1, 1.0, 0, 0, 0, 0.8, 0, 2],
  ['dipsastraea', 'dome', 'valleys', 1.1, 1.0, 0.95, 1.0, 0, 0, 0, 0.8, 0, 5],
  ['platygyra', 'dome', 'meander', 1.0, 1.0, 0.95, 1.0, 0, 0, 0, 0.7, 0, 3],
  ['favites', 'dome', 'valleys', 1.0, 1.0, 1.1, 1.0, 0, 0, 0, 0.7, 0, 4],
  ['porites', 'column', 'knobs', 1.1, 1.0, 1.3, 0.95, 0, 0, 0, 0.3, 0.8],
  ['porites', 'tier', 'nodule', 1.2, 1.0, 1.05, 0.95, 0, 0, 0, 1.2, 0.6],
  ['platygyra', 'atoll', 'meander', 1.0, 0.95, 1.0, 0.95, 0, 0, 0, 1.0, 0.5],
  ['dipsastraea', 'spread', 'plocoid', 1.15, 0.95, 0.9, 1.0, 0, 0, 0, 1.1, 0.6],
  ['favites', 'column', 'cerioid', 1.1, 1.0, 1.25, 0.95, 0, 0, 0, 0.3, 0.6],
  ['platygyra', 'dome', 'meander', 1.0, 1.0, 1.0, 1.0, 0, 0, 0, 0.8, 0, 6],
  ['platygyra', 'dome', 'meander', 1.0, 1.0, 1.0, 1.0, 0, 0, 0, 0.8, 0, 7],
];

export const CROWN_HEAD = HEADS.length - 2;
export const HERO = [11, 15, 16, 13, 17, 14, 15, 12, 16, 10];
const GROOVED = [0, 8, 4, 2, 9];
const u = (a, b) => (hash(a, b, 913) & 0xffff) / 65536;

export function varyHeads(D, ids, X, dist, groove) {
  const g = (i, k) => D[i * STRIDE + H[k]],
    L = [];
  for (const i of ids) {
    const F = SPECIES[g(i, 'sp')];
    if (F.form !== 'massive' || (dist(i) > K.vary && !(groove && groove(i))) || g(i, 'R') < 0.16) continue;
    L.push({ i, x: g(i, 'x'), y: g(i, 'y'), z: g(i, 'z'), R: g(i, 'R'), F, c: -1 });
  }
  L.sort((a, b) => b.R - a.R || a.i - b.i);
  const bins = new Map(),
    key = (a, b) => (a + 1024) * 4096 + b + 1024;
  for (const h of L) {
    let best = 0,
      bs = 1e9;
    const ci = Math.floor(h.x / 4),
      cj = Math.floor(h.z / 4),
      want = groove && groove(h.i);
    for (let c = 0; c < HEADS.length; c++) {
      if (!HEADS[c][11]) continue;
      let s = u(g(h.i, 'seed'), c) * 0.6 + (1 - HEADS[c][11]) * 0.6;
      if (h.F.id === 'porites' && HEADS[c][0] !== 'porites') s += 0.5;
      if (h.F.id === 'lobophyllia' && HEADS[c][0] !== 'lobophyllia') s += 0.6;
      if ((HEADS[c][1] === 'atoll' && h.R < 0.3) || (HEADS[c][1] === 'column' && h.R > 0.8)) continue;
      if (want && !GROOVED.includes(c)) s += 1.2;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const o of bins.get(key(ci + a, cj + b)) || []) {
            const d = Math.hypot(o.x - h.x, o.y - h.y, o.z - h.z) - o.R - h.R;
            if (d > 2.5) continue;
            const w = 1 / (0.4 + Math.max(0, d));
            if (o.c === c) s += 2 * w;
            else if (HEADS[o.c][0] === HEADS[c][0]) s += (want ? 0.2 : 0.5) * w;
          }
      if (s < bs) {
        bs = s;
        best = c;
      }
    }
    h.c = best;
    const k = key(ci, cj);
    let l = bins.get(k);
    if (!l) bins.set(k, (l = []));
    l.push(h);
    X[h.i * XW + PLAN.d] = best + 1;
  }
  return L.length;
}
