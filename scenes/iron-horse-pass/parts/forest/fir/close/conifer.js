//
import { stockModels, stockPick, hsh, rng, clamp, EW } from './kit.js';
import { bakeConifer } from './conifer-grow.js';
import { sliceModel, SLICE_K, slicePrepare, slicePlace } from './slices.js';
import { firPrepare, firBuild, firPlace } from '../../ascent/conifer.js';

export const ON = true;
export const CFG = { slices: true, near: 100, shape: false, cast: 0.6 };
export const KNOBS = {
  ...SLICE_K,
  gain: 0.48,
  amb: 0.48,
  bl: 0.25,
  cb: 1.08,
  cr: 0.93,
  cg: 1.04,
  con: 1.15,
  floor: 0.21,
  fcov: 1.6,
  fgain: 0.87,
  flank: 0.75,
  fsh: 0.25,
  hue: 1.1,
  wood: 1.2,
  sharp: 0.35,
  crisp: 0.25,
  bias: -1.0,
  cov: 1.15,
  ao: 2.0,
  knee: 13.5,
  jit: 0.12,
  tv: 0.5,
  depth: 0.7,
  sat: 0.97,
  fsat: 1.08,
};

const CLS = {
  C1: 'young',
  C2: 'young',
  C8: 'young',
  C12: 'young',
  C3: 'mature',
  C4: 'mature',
  C7: 'mature',
  C10: 'mature',
  C11: 'mature',
  C15: 'mature',
  C9: 'veteran',
  C13: 'veteran',
  C14: 'edge',
  C5: 'open',
  C6: 'worn',
};
const P = {
  young: [0.2, 0.9, 1.1, 0.07, 1.15, 1.05, 1.0, 0.6, 0.06, 0.95],
  mature: [0.55, 1.1, 0.88, 0.14, 1.0, 1.0, 0.97, 1.0, 0, 0.78],
  veteran: [0.55, 1.15, 0.82, 0.14, 0.95, 1.1, 1.0, 1.1, -0.04, 0.74],
  edge: [0.5, 1.05, 0.9, 0.26, 1.0, 1.0, 1.0, 1.0, 0, 0.8],
  worn: [0.75, 1.4, 0.9, 0.2, 0.9, 0.95, 0.95, 1.4, -0.08, 0.7],
  open: [0.6, 1.2, 0.85, 0.12, 1.05, 1.0, 0.97, 1.1, 0, 0.72],
};
const ALT = {
  C10: 'edge',
  C7: 'edge',
  C15: 'edge',
  C3: 'open',
  C11: 'open',
  C13: 'open',
  C2: 'mature',
  C12: 'mature',
  C8: 'veteran',
  C5: 'mature',
};
export const MODELS = stockModels('conifer', 2).map((s, i) => {
  const r = rng(i + 5),
    cls = (s.v && ALT[s.id]) || CLS[s.id] || 'mature',
    [open, irr, tp, side, per, th, wk, clump, rise, sh0] = P[cls];
  return {
    ...s,
    cls,
    fir: (+s.id.slice(1) + s.v * 2) % 3 !== 0,
    open: clamp(open + (r() - 0.5) * 0.25, 0.15, 1),
    irr: irr * (0.85 + 0.3 * r()),
    tp: tp * (0.9 + 0.2 * r()),
    side,
    sd: i % 2 ? 1 : -1,
    per: per * (0.9 + 0.2 * r()),
    th,
    wk,
    clump,
    sh0,
    rise: rise + (r() - 0.5) * 0.1,
    lift: cls === 'mature' ? 0.05 * r() : 0,
  };
});
const NB = MODELS.length / 2;
export function prepare(ctx, trees, sites) {
  if (firPrepare(prepare, MODELS, ctx, trees, sites)) return;
  slicePrepare(ctx, trees, sites);
  const sun = ctx.layout?.SUN_DIR || [0, 1, 0],
    order = trees.map((t, i) => i).sort((a, b) => sites[b].px - sites[a].px),
    used = new Float32Array(MODELS.length),
    got = new Map();
  for (const i of order) {
    const t = trees[i],
      s = sites[i],
      O = MODELS[stockPick(MODELS, t, s.r) % NB],
      fir = t.species === 'fir',
      r = hsh(s.id + 57),
      sparse = t.form === 'sparse' || t.form === 'flagged';
    const rx = Math.sin(s.face),
      rz = -Math.cos(s.face),
      free = (Math.cos(s.open) * rx + Math.sin(s.open) * rz) * (sun[0] * rx + sun[2] * rz > 0 ? -1 : 1);
    let best = 0,
      bc = 1e9;
    const nb = [];
    s.near(t.x, t.z, 10, (o) => {
      if (got.has(o) && Math.hypot(o.x - t.x, o.z - t.z) < 10) nb.push(got.get(o));
    });
    MODELS.forEach((m, k) => {
      if (!!m.dead !== !!O.dead) return;
      let c =
        Math.abs(m.w - O.w) * 12 +
        (m.id === O.id && !sparse ? -0.6 : 0) +
        hsh(s.id * 31 + k) * 0.8 +
        used[k] * (s.px > 250 ? 0.6 : 0.04);
      if (t.species !== 'pine' && m.fir !== fir) c += 0.3;
      if (m.cls === 'young') c += t.height > 16 ? 1.5 : -0.5;
      if (m.cls === 'edge')
        c += !t.s2 ? 2 : (s.openK > 0.85 || t.form === 'flagged' ? -0.8 : 1.0) - free * m.sd * s.openK;
      if (m.cls === 'veteran') c += s.expo > 0.1 && (t.age ?? r) > 0.6 ? -0.5 : 0.4;
      if (sparse) c += m.cls === 'open' || m.cls === 'edge' ? -1.5 : 0;
      else if (m.cls === 'open') c += (t.vigor ?? r) < 0.7 ? -0.8 : 1.5;
      for (const q of nb) c += q === k ? 3 : MODELS[q].cls === m.cls ? 0.25 : 0;
      if (c < bc) {
        bc = c;
        best = k;
      }
    });
    s.pick = best;
    used[best]++;
    got.set(t, best);
  }
}
export const pick = (t, site) => site.pick ?? stockPick(MODELS, t, site.r);
export function build(sp, i, sunEl) {
  if (sp?.asc || (!sp && i >= ASC0)) return firBuild(sp?.asc ? sp : i - ASC0, sunEl);
  const K = bakeConifer(sp, i + 1, sunEl);
  K.hard = 1;
  const B = sliceModel(K, K.O),
    f = new Float32Array(B.buf);
  for (let j = 0; j < B.nFar; j++) {
    f[j * EW] *= 1.25;
    f[j * EW + 2] *= 1.25;
  }
  for (const m of B.mips) {
    const n = m.length / 10;
    for (let o = 6 * n; o < 7 * n; o += 4) m[o] = Math.min(255, m[o] * 2.2);
  }
  return B;
}
export function place(t, site, sp, R) {
  if (sp.asc) return firPlace(t, site, sp, R);
  slicePlace(t, site, R, 0.96 * 1.0);
  const c = R.col,
    l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    m = [0.72, 1.12, 0.62];
  R.col = c.map((v, k) => v + (m[k] * l - v) * (t.species === 'pine' ? 0.6 : 0.3));
  //
  if (!t.s2) {
    R.w = 0.55 + 0.5 * R.w;
    R.col = R.col.map((v, k) => v * [1.45, 1.4, 1.6][k]);
    R.nb = R.nb.map((v) => 0.45 + 0.55 * v);
  }
}

const ASC0 = MODELS.length;
