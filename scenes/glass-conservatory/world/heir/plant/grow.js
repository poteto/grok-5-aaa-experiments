import { Flora, Mesh, openEnv, clamp, mix } from '../../gen/plants-flora.js';
import { SPECIES, crownR, costOf } from '../../gen/plants-cat.js';
import * as Palm from '../../gen/plants-palmmech.js';
import * as Fern from '../../gen/plants-fernlace.js';
import { crownAO } from '../../gen/plants-occl.js';
import { flutterFill } from '../../gen/plants-motion.js';
import { finisher } from '../../gen/plants-dress.js';
import { Out, frond, FORMS, LODS, rng as frng } from '../../focus/foliage/fern/grow.js';
import { Mesh as PMesh, findFronds, rebuild } from '../../focus/foliage/palm/frond.js';
import { concat, extract } from './util.js';
import { readFronds } from '../../focus/foliage/fern/read.js';

const CLASS = { kentia: 1, areca: 2, fanpalm: 3, fern: 8, treefern: 9, maiden: 10, nest: 11 };
const CAT = {};
for (const M of [Palm.CATALOG, Fern.CATALOG])
  for (const [k, d] of Object.entries(M))
    CAT[k] = { ...SPECIES[k], ...d, r: d.r || ((h) => crownR(k, h)), group: SPECIES[k].group };

const FIN = { tone: 0.97, red: 0.95, fore: 0.4, ao: 0, desat: 0.08, drift: 0.7, vary: 0.2, flutter: 0.35, petal: 1 };
const CARE = { palm: 0.7, treefern: 0.9, fern: 0.6 };
let fin = null;

function tag(d, v0, v1, cls, id) {
  for (let i = v0; i < v1; i++) {
    const o = i * 20;
    if (d[o + 18] >= 1) continue;
    let e = d[o + 16];
    if (e === 3 && d[o + 19] <= 0.16 && Math.abs(d[o + 17] - 0.4) < 1e-3) d[o + 16] = 6;
    d[o + 18] = 32 * cls + id + Math.min(0.998, Math.max(0, d[o + 18]));
  }
}

export function growOne(sp, o = {}) {
  const def = CAT[sp];
  if (!def) return null;
  fin ||= finisher({}, FIN);
  const cls = CLASS[sp],
    seed = o.seed ?? 1,
    id = (seed * 7) % 32,
    f = fin(sp, def.group),
    h = o.h ?? 1,
    q = o.q ?? 0.6;
  const env = o.wall
    ? openEnv({ wall: -0.04, ground: () => -h * 1.5 })
    : openEnv(
        o.free
          ? { env: { free: o.free, solid: o.free, roof: o.roof || (() => 50) } }
          : o.room
            ? { radius: o.room }
            : {},
      );
  const ph = 0.7 + ((seed * 0.618) % 1) * 0.25;
  const post = (m, v0, mat, B) => {
    if (mat !== 'leaf') return;
    flutterFill(m.d, v0, m.n);
    crownAO(m.d, v0, m.n, B.p, 1, 0.74);
    tag(m.d, v0, m.n, cls, id);
    f(m.d, v0, m.n, false, B.S);
  };
  const T = new Flora('bank', env, { sites: [], lean: true, chunk: () => 'k', post });
  T.guard = true;
  const set = T.protos.set.bind(T.protos);
  T.protos.set = (k, e) => {
    if (e.mat === 'leaf') {
      const m = e.mesh.src;
      flutterFill(m.d, 0, m.n);
      crownAO(m.d, 0, m.n, null, 0.6, 0.74);
      tag(m.d, 0, m.n, cls, id);
      f(m.d, 0, m.n, false, S);
    }
    return set(k, e);
  };
  const S = {
    species: sp,
    x: 0,
    y: 0,
    z: 0,
    h,
    r: o.r ?? def.r(h),
    q,
    cap: o.cap ?? costOf(sp, h, q),
    seed,
    moist: def.niche.moist,
    I: o.I ?? def.niche.I,
    care: o.care ?? CARE[def.group] ?? 0.5,
    age: o.age ?? 0.6,
    stress: o.stress ?? 0.15,
  };
  for (const k of ['taxon', 'L', 'off', 'hero']) if (o[k] != null) S[k] = o[k];
  if (o.wall) {
    S.host = { kind: 'wall' };
    S.L ||= [0.8, 0.6, 0];
  }
  const B = T.grow(CAT, S);
  const by = {},
    get = (m) => (by[m] ||= new Mesh(4096));
  for (const c of T.ch.values())
    get(c.mat).add(c.m, null, (d, i) => {
      d[i + 13] = ph;
      d[i + 15] = B.stiff;
    });
  for (const e of T.protos.values())
    for (const it of e.list) {
      const tv = 0.92 + 0.16 * it.p[1];
      get(e.mat).add(e.mesh.src, it.xf, (d, i) => {
        d[i + 13] = ph;
        if (e.mat === 'leaf') {
          d[i + 8] *= tv;
          d[i + 9] *= tv;
          d[i + 10] *= tv;
        }
      });
    }
  if (o.fold && by.bark && by.leaf) {
    const k = by.bark;
    for (let i = 0; i < k.n; i++) {
      const j = i * 20;
      k.d[j + 6] = 0.5;
      k.d[j + 7] = 0.5;
      k.d[j + 16] = 6;
      k.d[j + 17] = 0.4;
      k.d[j + 18] = 32 * cls + 5.5;
      k.d[j + 19] = 0.02;
    }
    by.leaf.add(k);
    delete by.bark;
  }
  return Object.entries(by)
    .filter(([, m]) => m.ni)
    .map(([mat, m]) => ({ name: `grown-${sp}-${mat}`, mat, geometry: m.build(), doubleSided: mat !== 'bark' }));
}

const TAXA = ['athyrium', 'dryopteris', 'davallia', 'nephrolepis', 'thelypteris'];
const u = (i, k) => (i * 0.618034 + k * 0.381966 + 0.17) % 1;

export const RECIPES = {
  tallpalm: [
    ['kentia', { h: 4.3 }],
    ['kentia', { h: 4.9 }],
    ['kentia', { h: 5.5 }],
    ['kentia', { h: 6.2 }],
    ['kentia', { h: 6.8 }],
    ['kentia', { h: 7.4 }],
    ['areca', { h: 4.2 }],
    ['areca', { h: 4.9 }],
    ['areca', { h: 5.6 }],
    ['kentia', { h: 6.5 }],
  ].map(([s, o], i) => [
    s,
    {
      ...o,
      r: s === 'kentia' ? 2.1 + (o.h - 4) * 0.25 : 1.7 + (o.h - 4) * 0.25,
      seed: 2100 + i * 37,
      q: 0.6,
      age: 0.6 + 0.3 * u(i, 1),
      I: 0.6 + 0.25 * u(i, 2),
      care: 0.6,
      cap: s === 'kentia' ? 24000 : 30000,
      fine: s === 'kentia',
    },
  ]),
  talltreefern: [4.2, 4.8, 5.3, 5.8, 6.4, 7.0].map((h, i) => [
    'treefern',
    {
      h,
      r: Math.min(2.8, 2.0 + (h - 4) * 0.27),
      seed: 3100 + i * 41,
      q: 0.6,
      taxon: i % 3 === 2 ? 'dicksonia' : 'cyathea',
      age: 0.6 + 0.3 * u(i, 3),
      cap: 40000,
    },
  ]),
  bigfern: [
    [1.05, 'athyrium'],
    [1.25, 'dryopteris'],
    [1.4, 'athyrium'],
    [1.2, 'thelypteris'],
    [1.1, 'davallia'],
    [1.45, 'dryopteris'],
  ].map(([h, taxon], i) => [
    'fern',
    { h, r: h * (0.85 + 0.15 * u(i, 4)), seed: 4100 + i * 29, taxon, age: 0.7 + 0.2 * u(i, 5), lace: true },
  ]),
  fern: Array.from({ length: 12 }, (_, i) => {
    const h = 0.4 + (0.6 * ((i * 5) % 12)) / 11;
    return [
      'fern',
      {
        h,
        r: h * (0.8 + 0.25 * u(i, 6)),
        seed: 5100 + i * 31,
        q: 0.55,
        taxon: TAXA[i % 5],
        age: 0.4 + 0.45 * u(i, 7),
        I: 0.3 + 0.25 * u(i, 8),
        cap: 4200,
        fold: true,
      },
    ];
  }),
  maidenhair: Array.from({ length: 6 }, (_, i) => [
    'maiden',
    { h: 0.3 + 0.08 * i, seed: 6100 + i * 23, q: 0.55, age: 0.45 + 0.4 * u(i, 9), cap: 3600, fold: true },
  ]),
  wallfern: Array.from({ length: 8 }, (_, i) => {
    const m = i % 4 === 3,
      h = 0.28 + 0.3 * u(i, 10);
    return [
      m ? 'maiden' : 'fern',
      {
        h,
        r: h * 1.05,
        seed: 7100 + i * 19,
        q: 0.55,
        taxon: m
          ? undefined
          : ['davallia', 'nephrolepis', 'athyrium', 'dryopteris'][i % 4 === 2 ? (i >> 2) + 2 : i % 4],
        age: 0.5 + 0.3 * u(i, 11),
        cap: 3000,
        wall: true,
        fold: true,
      },
    ];
  }),
};

function resample(S, K) {
  const acc = [0];
  for (let i = 1; i < S.length; i++)
    acc.push(acc[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1], S[i][2] - S[i - 1][2]));
  const L = acc[acc.length - 1],
    o = [];
  let i = 0;
  for (let k = 0; k <= K; k++) {
    const s = (L * k) / K;
    while (i < acc.length - 2 && acc[i + 1] < s) i++;
    const t = clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1));
    o.push([0, 1, 2].map((j) => S[i][j] + (S[i + 1][j] - S[i][j]) * t));
  }
  return { o, L };
}

const FINE = { pairs: 21, pinn: 15, shape: 0, cost: 3000 };

const HABIT = {
  athyrium: [0.9, 1.0, 0.2],
  dryopteris: [0.88, 1.05, 0.18],
  thelypteris: [0.98, 0.95, 0.22],
  davallia: [1.02, 0.9, 0.24],
};
export function laceFern(o = {}) {
  const parts = growOne('fern', { q: 0.6, cap: 5500, ...o });
  const leaf = parts.find((p) => p.mat === 'leaf');
  if (!leaf) return parts;
  const g = leaf.geometry,
    F = readFronds(g);
  if (F.length < 4) return parts;
  const form = FORMS[o.taxon] || FORMS.athyrium,
    r = frng(o.seed * 977 + 13),
    K = 12,
    M = new Out();
  let area = 0;
  const mean = [0, 0, 0];
  let ao = 0,
    tr = 0,
    age = 0;
  for (const f of F) {
    area += f.area;
    for (let k = 0; k < 3; k++) mean[k] += f.col[k] * f.area;
    ao += f.ao * f.area;
    tr += f.tr * f.area;
    age += f.age * f.area;
  }
  for (let k = 0; k < 3; k++) mean[k] /= area;
  ao /= area;
  tr /= area;
  age /= area;
  const lift = clamp(0.074 / Math.max(1e-3, mean[1]), 1, 1.5);
  for (let k = 0; k < 3; k++) mean[k] *= lift * (k === 0 ? 1.06 : 1);
  tr = Math.max(tr, 0.62);
  const H = o.h ?? 1.2,
    [reach, rise, arch] = HABIT[o.taxon] || HABIT.athyrium;
  const src = F.map((f) => {
    const R = resample(f.spine, K),
      b = R.o[0],
      e = R.o[K],
      d = Math.hypot(e[0] - b[0], e[2] - b[2]);
    return { f, ...R, b, az: Math.atan2(e[2] - b[2], e[0] - b[0]), el: Math.atan2(e[1] - b[1], d) };
  }).sort((a, b) => a.el - b.el);
  const Lm = src.reduce((a, q) => a + q.L, 0) / src.length,
    N = o.fronds ?? 14,
    plan = [];
  const az0 = src[0].az;
  for (let i = 0; i < N; i++) {
    const rank = i / (N - 1),
      q = src[Math.min(src.length - 1, Math.floor(rank * src.length))];
    let az = az0 + i * 2.4 + r.s(0.2);
    const da = Math.atan2(Math.sin(q.az - az), Math.cos(q.az - az));
    if (Math.abs(da) < 0.8) az += da * 0.5;
    const k = clamp(q.L / Lm, 0.88, 1.12) * r.r(0.94, 1.05);
    const d = H * reach * mix(1.0, 0.42, Math.pow(rank, 0.9)) * k,
      top = H * rise * mix(0.42, 0.98, Math.pow(rank, 0.8)) * k,
      bow = H * arch * mix(1.25, 0.6, rank);
    const cx = Math.cos(az),
      cz = Math.sin(az),
      b = [cx * 0.05, 0.05 + 0.05 * rank, cz * 0.05],
      side = r.s(0.08) * H,
      pts = [];
    for (let j = 0; j <= K; j++) {
      const u = j / K,
        w = 4 * u * (1 - u),
        a = d * Math.pow(u, mix(1.25, 1.6, rank)),
        y = top * u + bow * w;
      pts.push([b[0] + cx * a - cz * side * u * u, Math.max(0.04, b[1] + y), b[2] + cz * a + cx * side * u * u]);
    }
    plan.push({ f: q.f, rank, ...resample(pts, K) });
  }
  const cv = { vee: r.s(0.05), droop: r.r(0.9, 1.15), hang: r.r(0.22, 0.34) };
  const specs = plan.map(({ f, o: S, L, rank }) => {
    const v = mix(0.84, 1.1, rank) * (1 + r.s(0.05)),
      hue = r.s(0.04) + (0.5 - rank) * 0.04;
    return {
      pts: S,
      L,
      form,
      r: frng((r() * 4294967295) >>> 0),
      col: [mean[0] * v * (1 + hue), mean[1] * v, mean[2] * v * (1 - hue)],
      stem: f.stem.map((x, j) => mix(x, mean[j], 0.35) * 1.15),
      ao: clamp(ao * mix(0.84, 1.08, rank), 0.3, 1),
      age: clamp(age + (0.5 - rank) * 0.12, 0.1, 0.75),
      tr: tr * 0.95,
      tag: f.tag,
      ph: f.ph,
      wmax: f.wmax,
      wcls: 5,
      wal: 0.6,
      fl: Math.min(f.fl, 0.45) * 0.6,
      lod: 5,
      pk: clamp(0.8 + L * 0.15, 0.9, 1.05),
      fill: 1.1,
      dense: 1.08,
      open: 0.58,
      tilt: 0.12,
      wk: (o.wk ?? 1.0) * r.r(0.95, 1.05),
      roll: r.s(0.25),
      vee: cv.vee + r.s(0.04) + (rank - 0.5) * 0.1,
      droop: cv.droop * r.r(0.9, 1.1),
      hang: cv.hang,
    };
  });
  const li = LODS.length;
  LODS.push(FINE);
  try {
    for (const s of specs) {
      s.lod = li;
      frond(M, s);
    }
  } finally {
    LODS.length = li;
  }
  const gn = [0, 1, 2].map((k) => (mean[k] * 0.95 * (k === 2 ? 0.9 : 1) * M.area) / Math.max(1e-9, M.sum[k])),
    ga = clamp((ao * M.area) / Math.max(1e-9, M.aov), 0.8, 1.25);
  for (let i = 0; i < M.n; i++) {
    const q = i * 20;
    M.d[q + 15] = 0.3;
    if (M.d[q + 16] < 2) {
      for (let k = 0; k < 3; k++) M.d[q + 8 + k] *= gn[k];
      M.d[q + 11] = Math.min(1, M.d[q + 11] * ga);
    }
  }
  const out = M.build(),
    P = out.position;
  let top = 0;
  for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  if (top > 0) {
    const k = H / top;
    for (let i = 0; i < P.length; i++) P[i] *= k;
  }
  return [
    ...parts.filter((p) => p !== leaf),
    { name: 'grown-fern-leaf', mat: 'leaf', geometry: out, doubleSided: true },
  ];
}

function finePalm(parts) {
  return parts.map((p) => {
    if (p.mat !== 'leaf') return p;
    const g = p.geometry,
      M = new PMesh(16384),
      drop = new Uint8Array(g.position.length / 3);
    try {
      for (const f of findFronds(g)) if (rebuild(M, f, null, 0, f.v0 * 7919 + 13)) drop.fill(1, f.v1, f.v2);
    } catch {
      return p;
    }
    if (!M.ni) return p;
    const keep = [];
    for (let t = 0; t < g.index.length; t += 3) if (!drop[g.index[t]]) keep.push(t);
    return { ...p, geometry: concat([extract(g, keep), M.build()]) };
  });
}

function toneFern(parts, want = 0.064) {
  for (const p of parts) {
    if (p.mat !== 'leaf') continue;
    const C = p.geometry.color,
      E = p.geometry.extra;
    let s = 0,
      n = 0;
    for (let i = 0; i < C.length; i += 4)
      if (E[i] < 2) {
        s += C[i + 1];
        n++;
      }
    if (!n) continue;
    const k = clamp(want / Math.max(1e-3, s / n), 1, 1.45);
    for (let i = 0; i < C.length; i += 4)
      if (E[i] < 2) {
        C[i] *= k * 1.05;
        C[i + 1] *= k;
        C[i + 2] *= k;
      }
  }
  return parts;
}
export const growRecipe = ([sp, o]) =>
  o.lace ? laceFern(o) : o.fine ? finePalm(growOne(sp, o)) : sp === 'fern' ? toneFern(growOne(sp, o)) : growOne(sp, o);
