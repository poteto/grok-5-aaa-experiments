//
import { stockModels, stockPick, hsh, clamp } from './kit.js';
import { bakeLarch } from './grow-l.js';
import { sliceModel, SLICE_K, slicePrepare, slicePlace } from './slices.js';
import { ascPrepare, ascBuild, ascPick, ascPlace } from '../../ascent/larch.js';

export const ON = true;
export const CFG = { slices: true, near: 90, shape: false, cast: 0.7 };
export const KNOBS = {
  ...SLICE_K,
  gain: 1.16,
  amb: 1.1,
  con: 1.55,
  floor: 0.15,
  flank: 1.0,
  fsh: 0.38,
  sharp: 0.9,
  crisp: 0.7,
  bias: -0.6,
  sat: 0.95,
  gold: 1.35,
  tv: 0.65,
  cov: 1.0,
  ao: 1.15,
  knee: 1.9,
  jit: 0.16,
  low: 0.5,
  occ: 0.5,
  core: 0.35,
  depth: 0.7,
  fsat: 0.83,
  fgold: 2.1,
  fcov: 2.4,
  fgain: 0.96,
  wood: 1.35,
  cb: 1.08,
};
const seedOf = (t) => (Math.imul(Math.round(t.x * 8), 73856093) ^ Math.imul(Math.round(t.z * 8), 19349663)) | 0;
//
const ALL = stockModels('larch', 2),
  STAND = { L1: [6, 5], L3: [3, 4], L7: [11, 7], L9: [4, 2] };
export const MODELS = [3, 7, 10, 11, 13, 15, 18, 21, 22, 26, 29, 31, 33, 28, 30, 9].map((i, j) =>
  j < 13 ? ALL[i] : { ...ALL[i], hab: j === 14 ? 7 : 6 },
);
export const pick = (t, site) => {
  if (t.asc) return ascPick(t, site, MODELS);
  const h = seedOf(t),
    O = ALL[stockPick(ALL, t, site.r)];
  //
  if (site.shot > 0 && !O.dead && hsh(h + 17) < 0.45) return 13 + ((site.nsp ?? 0) % 3);
  return STAND[O.id] ? STAND[O.id][(hsh(h + 11) * 2) | 0] : MODELS.findIndex((m) => m.id === O.id);
};
export function build(sp, i, sunEl) {
  if (sp?.asc || (!sp && i >= ASC0)) return ascBuild(sp?.asc ? sp : i - ASC0, sunEl);
  const K = bakeLarch(sp, sp.stock + 1, sunEl),
    B = sliceModel(K, K.O);
  //
  B.mips.forEach((m, l) => {
    if (l < 1) return;
    const n = (256 >> l) * (512 >> l) * 4,
      k = [0, 0.05, 0.45, 1.1, 1.6, 1.8][l];
    for (let s = 0; s < 3; s++)
      for (let o = s * 2 * n; o < (s * 2 + 1) * n; o += 4)
        if (m[o]) m[o] = Math.min(255, 255 * (1 - Math.pow(1 - m[o] / 255, 1 + k)));
  });
  return B;
}

//
const STAGES = [
  [0.08, 1.24, 0.19],
  [0.22, 1.4, 0.2],
  [0.38, 1.55, 0.2],
  [0.22, 1.78, 0.18],
  [0.1, 1.98, 0.17],
];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const tint = (k, b) => {
  const c = [k, 1, b],
    l = lum(c);
  return c.map((v) => v / l);
};
let MEAN = null;
export function prepare(ctx, trees, sites) {
  if (ascPrepare(prepare, MODELS, ctx, trees, sites)) return;
  slicePrepare(ctx, trees, sites);
  //
  const done = [];
  let nsp = 0;
  trees.forEach((t, i) => {
    const s = sites[i],
      h = seedOf(t);
    let u = hsh(h + 3);
    for (let k = done.length - 1, n = 0; k >= 0 && n < 3; k--) {
      const o = trees[done[k]];
      if (Math.abs(o.x - t.x) + Math.abs(o.z - t.z) < 12) {
        n++;
        if (Math.abs(sites[done[k]].hu - u) < 0.25) u = (u + 0.45) % 1;
      }
    }
    s.hu = u;
    s.hh = h;
    s.nsp = nsp;
    if (pick(t, s) > 12) nsp++;
    done.push(i);
  });
  MEAN = [0, 0, 0];
  for (const [w, k, b] of STAGES) tint(k, b).forEach((v, j) => (MEAN[j] += v * w));
}
export function place(t, site, sp, R) {
  if (t.asc) return ascPlace(t, site, sp, R);
  const h = site.hh ?? seedOf(t);
  slicePlace(t, site, R, 0.84 * (0.9 + 0.2 * hsh(h + 5)));
  let u = site.hu ?? hsh(h + 3),
    st = STAGES[STAGES.length - 1];
  for (const S of STAGES) {
    if (u < S[0]) {
      st = S;
      break;
    }
    u -= S[0];
  }
  const c = tint(st[1] * (0.95 + 0.1 * hsh(h + 7)), st[2]),
    l = lum(R.col);
  const ref = tint(1.52, 0.225);
  R.col = c.map((v, j) => (v / MEAN[j]) * ref[j] * l);
  R.X[1] = clamp((st[1] - 1.55) * 1.2, -1, 1) * 0.5 + R.X[1] * 0.3;
}

const ASC0 = MODELS.length;
