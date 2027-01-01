//
//
//
//
import { HABITS, HERO, ALDERS, LEAFY, bakeAscent, bakeAlder, bakeLeafy, GEN } from './larchgen.js';
import { hsh, clamp, sat, EW, pack4 } from '../fir/close/kit.js';
import { sliceModel, slicePlace } from '../fir/close/slices.js';
import { ascPack } from './grade.js';
import { join, stockOnly, ascSettle } from './cap.js';
import { ascHeldCrown } from './crownpack.js';

export const LOOK = { wide: 1.08, gain: 1.08, sun: 0.1, sky: 0.15, alderW: 1.5, shaft: 0.8 };

//
const LEAF = { alder: 0.6, birch: 0.7, grey: 0.8 },
  KIND = { 3: 'alder', 4: 'birch', 5: 'grey' };
export const ASC_MODELS = [...HABITS, ...ALDERS, ...LEAFY, ...HERO].map((h) => ({
  id: h.id,
  kind: 'larch',
  w: LEAF[h.cls] ? h.w : h.w * 0.85,
  base: h.base,
  dens: 1.05,
  dead: 0,
  asc: h,
  gen: LEAF[h.cls] ? 0 : GEN,
}));
export const isLeaf = (m) => !!LEAF[m.asc.cls];
const BY = {};
ASC_MODELS.forEach((m, i) => (BY[m.asc.cls] ||= []).push(i));
//
//
export const NEAR_HABITS = ['A22', 'A15', 'A2', 'A3', 'A7', 'A8', 'A12', 'A17', 'A21'],
  NEAR = 200;
const NEARK = NEAR_HABITS.map((id) => ASC_MODELS.findIndex((m) => m.id === id));

export function ascBuild(sp, sunEl) {
  if (typeof sp === 'number') sp = ASC_MODELS[sp];
  const held = ascHeldCrown(sp, sunEl);
  if (held) return held;
  const cls = sp.asc.cls,
    leaf = LEAF[cls];
  const K =
      cls === 'alder' ? bakeAlder(sp.asc, sunEl) : leaf ? bakeLeafy(sp.asc, sunEl) : bakeAscent(sp.asc, sunEl, GEN),
    B = sliceModel(K, K.O);
  B.mips.forEach((m, l) => {
    if (l < 1) return;
    const n = (256 >> l) * (512 >> l) * 4,
      k = [0, 0.05, 0.4, 1.0, 1.5, 1.7][l] * (leaf ? 0.5 : 1);
    for (let s = 0; s < 3; s++)
      for (let o = s * 2 * n; o < (s * 2 + 1) * n; o += 4)
        if (m[o]) m[o] = Math.min(255, 255 * (1 - Math.pow(1 - m[o] / 255, 1 + k)));
  });
  //
  const u = new Uint32Array(B.buf);
  for (let j = 0; j < B.n; j++) {
    const v = u[j * EW + 12];
    u[j * EW + 12] = pack4((v & 255) / 255, ((v >> 8) & 255) / 255, ((v >> 16) & 255) / 255, leaf || 1);
  }
  return B;
}

//
function weights(t, site) {
  const crowd = site.crowd ?? 0.5,
    edge = t.asc === 2,
    tall = t.ascR > 0;
  if (t.ascFull) return t.ascFull === 1 ? { full: 1 } : { full: 1, old: 0.6, edge: 0.4 };
  //
  if (t.ascOdd)
    return t.height < 8
      ? { young: 3, edge: 1, old: 0.4, full: 0.3 }
      : { full: 1.1, stand: 0.4, spire: 0.6, old: 1.5, edge: 1.5, worn: 0.8, young: t.height < 11 ? 0.8 : 0 };
  if (t.height < 8) return { young: 3, full: 0.5, spire: 0.2, edge: edge ? 0.8 : 0.3 };
  return {
    full: 1.8,
    stand: 0.5 + 0.7 * crowd,
    spire: tall ? 1.2 : t.height > 15 ? 0.4 : 0.2,
    old: tall ? 0.5 : t.height > 11 ? 1.0 : 0.5,
    edge: edge ? 1.5 : 0.5,
    worn: edge ? 0.4 : 0.25,
    young: t.height < 11 ? 0.8 : 0,
  };
}

//
export function ascPrepare(prepare, MODELS, ctx, trees, sites) {
  const at = stockOnly(prepare, ctx, trees, sites, MODELS, ASC_MODELS);
  if (at < 0) return false;
  const mine = [],
    ms = [];
  trees.forEach((t, i) => {
    if (t.asc) {
      mine.push(t);
      ms.push(sites[i]);
    }
  });
  ascSettle(mine, ms);
  const got = new Map();
  mine.forEach((t, i) => {
    const s = ms[i],
      nb = [];
    s.near?.(t.x, t.z, 10, (o) => {
      if (got.has(o)) nb.push(got.get(o));
    });
    const W = KIND[t.asc] ? { [KIND[t.asc]]: 1 } : weights(t, s);
    let best = 0,
      bc = 1e9;
    ASC_MODELS.forEach((m, k) => {
      const w = (W[m.asc.cls] || 0) / BY[m.asc.cls].length;
      if (w <= 0) return;
      let c = -Math.log(Math.max(1e-3, hsh(s.id * 31 + k * 7))) / w;
      for (const q of nb) c += (q === k ? 5 : ASC_MODELS[q].asc.cls === m.asc.cls ? 0.8 : 0) / w;
      if (c < bc) {
        bc = c;
        best = k;
      }
    });
    got.set(t, best);
    s.ascPick = at + best;
  });
  //
  const near = [],
    move = [];
  mine.forEach((t, i) => {
    if (KIND[t.asc] || !(t.ascFull || t.ascPx > NEAR)) return;
    const k = t.ascFull === 1 ? NEARK[0] : got.get(t);
    if (NEARK.includes(k)) {
      near.push([t, k]);
      ms[i].ascPick = at + k;
    } else move.push(i);
  });
  for (const i of move) {
    const t = mine[i],
      s = ms[i];
    let k = got.get(t);
    const A = ASC_MODELS[k].asc;
    let bc = 1e9;
    for (const q of NEARK) {
      const B = ASC_MODELS[q].asc;
      if (q === NEARK[0]) continue;
      let c = (A.cls === B.cls ? 0 : 1) + Math.abs(A.w - B.w) * 8 + 0.8 * hsh(s.id * 17 + q);
      for (const [o, p] of near) if (p === q && Math.hypot(o.x - t.x, o.z - t.z) < 14) c += 3;
      if (c < bc) {
        bc = c;
        k = q;
      }
    }
    near.push([t, k]);
    s.ascPick = at + k;
  }
  return true;
}

export function ascPick(t, site, MODELS) {
  if (site.ascPick !== undefined) return site.ascPick;
  if (t.ascFull === 1) return join(MODELS, ASC_MODELS) + NEARK[0];
  const l = BY[KIND[t.asc] || (t.height < 8 ? 'young' : 'full')];
  return join(MODELS, ASC_MODELS) + l[(hsh(((t.id ?? 0) | 0) * 13 + 9) * l.length) | 0];
}

//
const STAGES = [
  [0, 1.1, 0.17, 0.86],
  [0.12, 1.28, 0.16, 0.98],
  [0.28, 1.46, 0.16, 1.03],
  [0.5, 1.62, 0.15, 1.04],
  [0.72, 1.8, 0.14, 1.02],
  [0.88, 1.98, 0.13, 0.97],
  [1, 2.15, 0.13, 0.9],
];
const stageAt = (u) => {
  let k = 1;
  while (k < STAGES.length - 1 && u > STAGES[k][0]) k++;
  const a = STAGES[k - 1],
    b = STAGES[k],
    f = sat((u - a[0]) / (b[0] - a[0]));
  return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function ascPlace(t, site, sp, R) {
  const id = (t.id ?? 0) | 0;
  slicePlace(t, site, R, 1);
  if (t.ascFace !== undefined) R.Y = [Math.cos(t.ascFace), Math.sin(t.ascFace), 0, 0];
  R.shape =
    t.ascCast && !t.ascFull
      ? t.ascCast
      : ascPack(1, t.ascLift || 0, t.ascDim || 0, t.ascFull === 1 ? LOOK.shaft : t.ascFull ? LOOK.shaft / 3 : 0);
  if (t.asc >= 3) {
    R.w = (t.asc === 3 ? LOOK.alderW : 1.1) * (0.85 + 0.35 * hsh(id + 5));
    if (t.asc === 3) R.lean = [0, 0];
    const c0 = [1.6, 1, 0.16],
      l0 = lum(c0);
    R.col = c0.map((v) => (v / l0) * 0.2 * (0.8 + 0.4 * hsh(id + 17)));
    R.X[1] = clamp(((t.hue ?? 0.5) - 0.5) * 2, -1, 1);
    R.X[2] = 0;
    R.nb = [Math.max(R.nb[0], 0.5), Math.max(R.nb[1], 0.7), Math.max(R.nb[2], 0.8), Math.max(R.nb[3], 0.7)];
    return;
  }
  //
  const wk =
    (t.ascW || 1) *
    (0.9 + 0.2 * hsh(id + 5)) *
    clamp(1.06 - 0.008 * (t.height - 10), 0.94, 1.1) *
    (t.ascR > 0 ? 0.95 : t.ascR < 0 ? 1.06 : 1);
  //
  const hw = sp.asc?.w || 0.34;
  R.w = LOOK.wide * Math.max(wk < 0.95 ? 0.95 - (0.95 - wk) * 0.6 : wk, Math.min(1.12, 0.27 / hw));
  //
  const u = sat((t.hue ?? 0.5) + 0.16 * (hsh(id + 3) - 0.5)),
    st = stageAt(u);
  const c = [st[0] * (0.97 + 0.06 * hsh(id + 7)), 1, st[1]],
    l = lum(c),
    L0 = 0.2 * LOOK.gain * st[2] * (t.tone || 1) * (0.9 + 0.2 * hsh(id + 17));
  R.col = c.map((v) => (v / l) * L0);
  R.X[1] = clamp((u - 0.5) * 2, -1, 1);
  if (t.ascFull === 1) {
    R.X[2] = 0;
    R.X[3] = 0.3;
  }
  if (t.lean > 0.14) {
    const a = t.leanYaw || 0;
    R.lean = [Math.cos(a) * t.lean, Math.sin(a) * t.lean];
  }
  const k = LOOK.sun + (t.ascSun || 0);
  R.nb = [
    R.nb[0] + (1 - R.nb[0]) * k * 0.6,
    R.nb[1] + (1 - R.nb[1]) * k,
    R.nb[2] + (1 - R.nb[2]) * Math.min(1, k * 1.5),
    R.nb[3] + (1 - R.nb[3]) * LOOK.sky,
  ];
}
