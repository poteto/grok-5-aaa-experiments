import {
  rng,
  clamp,
  sat,
  mix,
  ss,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  rot,
  cone,
  ortho,
  lerp3,
  ModuleBuilder,
} from './util.js';
import {
  blade,
  fruit,
  outlineFn,
  twigPath,
  jit,
  addLeaf,
  finishModule,
  inclined,
  rolesOf,
  UP,
  DOWN,
  TAU,
  GOLD,
} from './broadleaf-leaf.js';
import { resolveVariant, sagPath, toward } from './broadleaf-grow.js';
import { growCrown, horiz, profile } from './broadleaf-crown.js';
import { shootSpray } from './broadleaf-spray.js';
import { shingle } from './broadleaf-fill.js';

export const species = 'rowan';

const ROUND = {
  prof: [0.55, 0.5, 0.5],
  lobeAmp: 0.16,
  gaps: 0.6,
  asym: 0.1,
  splay: 0.3,
  weak: 0.8,
  lump: 0.9,
  lumpW: 0.4,
  angle: [1.15, 0.55],
};
export const variants = [
  {
    id: 'hero-t3',
    hero: true,
    height: 6,
    radius: 2.52,
    age: 0.6,
    exposure: 0.15,
    crowd: 0.05,
    stems: 3,
    base: 0.16,
    fill: 0.82,
    fruit: 0,
    tone: 0.25,
    fixSeed: 7,
    lean: 0.02,
    p: {
      ...ROUND,
      prof: [0.56, 0.5, 0.5],
      gaps: 0,
      deep: 0.3,
      stemMin: 0.88,
      stubs: 0,
      deadLimbs: 0,
      airyTop: 1,
      stemOff: 0.08,
      clumpR: 0.8,
      clumpJit: 0.25,
    },
  },
  {
    id: 'bush',
    height: 4.5,
    radius: 1.9,
    age: 0.45,
    exposure: 0.25,
    crowd: 0.05,
    stems: 4,
    base: 0.14,
    fruit: 0.03,
    p: ROUND,
  },
  {
    id: 'clump',
    height: 6,
    radius: 2.5,
    age: 0.6,
    exposure: 0.25,
    crowd: 0.1,
    stems: 4,
    base: 0.18,
    fruit: 0.04,
    p: { ...ROUND, prof: [0.55, 0.5, 0.45], gaps: 1 },
  },
  {
    id: 'young',
    height: 3.2,
    age: 0.12,
    exposure: 0.2,
    crowd: 0.1,
    stems: 3,
    fruit: 0,
    base: 0.18,
    fill: 0.74,
    cover: [0.7, 0.92],
  },
  {
    id: 'open',
    height: 6.5,
    radius: 2.6,
    age: 0.7,
    exposure: 0.2,
    crowd: 0.05,
    stems: 1,
    fruit: 0.06,
    base: 0.22,
    p: { angle: [1.15, 0.55] },
  },
  { id: 'crowded', height: 8, age: 0.6, exposure: 0.15, crowd: 0.85, stems: 1, fruit: 0 },
  {
    id: 'wind',
    height: 4,
    age: 0.7,
    exposure: 0.85,
    crowd: 0.1,
    stems: 4,
    fruit: 0.03,
    base: 0.18,
    fill: 0.76,
    cover: [0.72, 0.92],
  },
];

function shapes() {
  const base = {
    aspect: 0.38,
    veins: 11,
    teeth: 14,
    depth: 0.1,
    vAng: 0.1,
    vCurve: 0.3,
    v0: 0.08,
    v1: 0.88,
    t0: 0.25,
    fold: 0.15,
    curl: -0.05,
    quilt: 0.15,
    asym: 0.12,
    rib: 1.6,
    vw: 0.8,
    fade: 0.6,
    veinTone: 0.08,
  };
  return [
    blade({ ...base, name: 'rowan_a', prof: outlineFn(0.45, 2.4, 0.5, 1.7, 0.9), seed: 21 }),
    blade({
      ...base,
      name: 'rowan_b',
      aspect: 0.36,
      prof: outlineFn(0.4, 2.2, 0.55, 1.6, 1.0),
      asym: -0.12,
      bend: 0.08,
      seed: 22,
    }),
    blade({ ...base, name: 'rowan_c', aspect: 0.4, prof: outlineFn(0.5, 2.4, 0.5, 1.8, 0.85), seed: 23 }),
    blade({
      ...base,
      name: 'rowan_worn',
      prof: outlineFn(0.45, 2.4, 0.5, 1.7, 0.9),
      seed: 24,
      bites: [[0.9, 0.55, 0.05]],
      spots: 0.3,
      mottle: 0.35,
      edgeTone: 0.2,
    }),
    fruit('rowan_berry', [0.52, 0.085, 0.012]),
  ];
}

function compound(mb, sh, R, p, d, n, L, tone, o = {}) {
  n = ortho(n, d);
  const side = cross(d, n);
  const pairs = o.pairs || R.i(5, 6),
    pet = 0.14,
    ll = L * 0.31;
  const arch = o.arch ?? R.r(0.2, 0.45),
    rach = L - ll * 0.8;
  const at = (t) => mad(mad(p, d, rach * t), n, -arch * rach * t * t * 0.6);
  const tan = (t) => norm(mad(d, n, -arch * 1.2 * t));
  const segs = 2;
  let prev = p;
  for (let i = 1; i <= segs; i++) {
    const q = at(i / segs);
    mb.twig(prev, q, mix(0.0014, 0.0007, (i - 1) / segs), mix(0.0014, 0.0007, i / segs));
    prev = q;
  }
  const si0 = R.i(0, 2),
    fold = R.r(0.05, 0.35);
  for (let i = 0; i < pairs; i++) {
    const f = i / (pairs - 1),
      t = mix(pet, 0.93, f),
      b = at(t),
      tg = tan(t),
      nn = ortho(n, tg);
    const k = 0.8 + 0.2 * Math.sin(Math.PI * (0.15 + f * 0.8));
    for (const s of [-1, 1]) {
      if (o.worn && R() < 0.08) continue;
      const ang = mix(1.3, 0.95, f) + R.g() * 0.08;
      const ld = norm(
        add(
          add(mul(tg, Math.cos(ang)), mul(side, s * Math.sin(ang))),
          mul(nn, fold * (1 - f * 0.5) - 0.12 + R.g() * 0.08),
        ),
      );
      const len1 = ll * k * R.r(0.93, 1.07),
        si = R() < 0.05 ? 3 : si0;
      mb.leaf(
        mad(b, tg, s * 0.001),
        mul(ld, len1),
        mad(nn, tg, R.g() * 0.25 - 0.15),
        len1 * sh[si].aspect,
        si,
        sat(tone + R.g() * 0.05),
      );
    }
  }
  const tg = tan(1);
  mb.leaf(at(1), mul(tg, ll), n, ll * sh[si0].aspect, si0, sat(tone));
  return pairs * 2 + 1;
}

function berries(mb, R, p, d, up) {
  const hangD = norm(add(mul(d, 0.5), mul(up, -0.8)));
  const c = mad(p, hangD, 0.06);
  mb.twig(p, c, 0.002, 0.0015);
  const ax = norm(add(hangD, mul(up, 0.3))),
    s1 = perp(ax),
    s2 = cross(ax, s1),
    rad = R.r(0.04, 0.055);
  const ripe = R();
  const nb = 6;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * TAU + R(),
      rr = i === 0 ? 0 : rad * 0.7;
    const q = add(mad(c, ax, 0.03), add(mul(s1, Math.cos(a) * rr), mul(s2, Math.sin(a) * rr)));
    mb.twig(c, q, 0.001, 0.0008);
    const m = R.i(6, 9);
    for (let j = 0; j < m; j++) {
      const off = add(add(mul(s1, R.g() * 0.014), mul(s2, R.g() * 0.014)), mul(ax, R.r(0, 0.022)));
      const bd = norm(add(ax, mul(off, 20))),
        sz = R.r(0.011, 0.014);
      mb.leaf(add(q, off), mul(bd, sz), perp(bd), sz, 4, ripe);
    }
  }
}

function leafFn(o) {
  return ({ mb, R, p, d, radial, out, up, t, tone, c }) => {
    const incl = clamp((((o.incl ?? 34) + (t - 0.5) * 20 + R.g() * 13) * Math.PI) / 180, 0.05, 1.35);
    const u2 = norm(mad(up, out, o.outK ?? 0.6));
    const f = inclined(mad(add(radial, out), d, 0.4), u2, incl, R() < 0.5 ? 1 : -1, R.g() * 0.3);
    const L = clamp(0.2 * (1 + R.g() * 0.12), 0.16, 0.24) * (o.size || 1);
    const b = lerp3(mad(p, f.d, -L * 0.5), c, 0.25);
    if (len(sub(b, c)) > 0.03) mb.twig(c, b, 0.0016, 0.0013);
    return compound(mb, o.sh, R, b, f.d, f.n, L, 0.38 + t * 0.2 + R.g() * 0.07 + tone, {
      worn: o.worn,
      pairs: o.pairs,
    });
  };
}

export function buildKit(seed = 1) {
  const R = rng((seed | 0) * 7919 + 47),
    sh = shapes(),
    modules = [];
  const A = (name, o) => {
    o = {
      sh,
      role: 'spray',
      leaves: 480,
      perNode: 12,
      ext3: [0.24, 0.27, 0.18],
      shoots: 6,
      lobe: 0.55,
      r0: 0.007,
      up: [0, 0.6, 0.8],
      flat: 0.3,
      fwd: 0.6,
      shell: 0.6,
      ...o,
    };
    o.leaf = leafFn(o);
    modules.push(shootSpray(R, sh, name, o));
  };
  A('spray_a', {});
  A('spray_b', { incl: 38, ext3: [0.26, 0.25, 0.18], bend: [0.04, 0, -0.05] });
  A('spray_c', { leaves: 300, ext3: [0.18, 0.21, 0.15], shoots: 4, lobe: 0.65 });
  A('mass_a', { role: 'mass', leaves: 580, size: 1.12, ext3: [0.29, 0.32, 0.22], shoots: 7 });
  A('mass_b', { role: 'mass', leaves: 580, size: 1.12, ext3: [0.32, 0.29, 0.22], shoots: 7, bend: [-0.04, 0, 0.04] });
  A('open_a', { role: 'open', leaves: 300, ext3: [0.18, 0.22, 0.15], shoots: 4, lobe: 0.65, worn: true, tone: -0.05 });
  A('low_a', { role: 'low', incl: 26, up: [0, 0.3, 1], ext3: [0.27, 0.27, 0.13], flat: 0.7, outK: 0.4, tone: -0.1 });
  A('top_a', {
    role: 'top',
    leaves: 300,
    ext3: [0.16, 0.24, 0.15],
    shoots: 4,
    lobe: 0.65,
    incl: 42,
    up: [0, 1, 0.3],
    tone: 0.1,
    flat: 0,
    fwd: 1,
  });
  A('top_b', { role: 'top', incl: 44, up: [0, 1, 0.35], tone: 0.1, flat: 0, ext3: [0.22, 0.27, 0.21], fwd: 1 });
  A('tuft', { role: 'tuft', leaves: 170, ext3: [0.11, 0.13, 0.1], shoots: 3, lobe: 0.8, size: 0.95, y0: 0.06 });
  A('fruit_a', {
    role: 'fruit',
    leaves: 300,
    ext3: [0.18, 0.21, 0.15],
    shoots: 4,
    lobe: 0.65,
    onShoot: (mb, R, c, d, up, b, i) => {
      if (i === 3) berries(mb, R, c, d, up);
    },
  });
  A('fruit_b', {
    role: 'fruit',
    leaves: 440,
    onShoot: (mb, R, c, d, up, b, i) => {
      if (i === 2 || i === 5) berries(mb, R, c, d, up);
    },
  });
  return {
    species,
    shapes: sh,
    modules,
    optics: {
      R: [0.076, 0.109, 0.04],
      T: [0.072, 0.111, 0.003],
      Rback: [0.115, 0.15, 0.075],
      rough: 0.68,
      young: [0.114, 0.158, 0.042],
    },
    twigColor: [0.12, 0.09, 0.08],
    wind: { trunkHz: 0.8, limbHz: 1.5, flutterHz: 5, flutter: 0.6, stiff: 0.5 },
    bark: { low: 'rowan', high: 'rowan', split: 0.5, blend: 0.1 },
  };
}

const ALLO = { k: [0.72, 1.12, 2.01], a: 0.5, c: 0.75, m: [1, 1.3, 1.2], cr: [0.55, 0.8, 0.85], wMin: 0.4, wMax: 0.8 };

export function growTree(kit, variant, seed = 1) {
  const V = resolveVariant(variants, variant),
    age = V.age ?? 0.6,
    old = ss(0.3, 0.9, age);
  const P = {
    allo: ALLO,
    cover: [0.8, 0.4],
    covGain: 1.3,
    pad: 0.5,
    clumpR: 0.7,
    clumpShare: 0.5,
    inset: 0.1,
    shootRise: 0.6,
    shootLift: 0.4,
    stems: (c) => (c.R() < 0.55 ? c.R.i(2, 5) : 1),
    env: profile(...(V.p?.prof || [mix(0.6, 0.5, age), mix(0.5, 0.4, age), 0.45])),
    lobes: (c) => 5 + Math.round(c.H / 2),
    lobeAmp: 0.18,
    gaps: 1.5,
    asym: 0.15,
    splay: 0.34,
    stemMin: 0.8,
    mainSplay: 0.5,
    recover: 0.45,
    recK: 0.35,
    lean: 0.05,
    sway: 0.05,
    wob: 0.03,
    windLean: 0.25,
    leader: mix(1, 0.93, old),
    perM: 5,
    perMK: (c) => mix(1.6, 1, ss(3, 8, c.H)),
    angle: [1.05, 0.5],
    angleSD: 0.16,
    up: 0.45,
    upFade: 0.2,
    sag: 0.05 + 0.15 * old,
    limbWob: 0.12,
    kink: 0.04,
    reachK: 1.35,
    under: 0.4,
    dominant: 0.35,
    weak: 0.75,
    orders: 3,
    levels: [
      {
        perM: 4.5,
        from: 0.3,
        angle: 0.7,
        len: 0.55,
        taper: 0.5,
        up: 0.5,
        sag: 0.1,
        flat: 0.3,
        rise: 0.3,
        maxL: 1.8,
        wob: 0.16,
        kink: 0.02,
      },
      { perM: 3.5, from: 0.35, angle: 0.7, len: 0.55, taper: 0.4, up: 0.5, sag: 0.1, maxL: 0.9, wob: 0.18, kink: 0 },
    ],
    deadLimbs: 1.3,
    stubs: 2,
    limbFol: 0.4,
    kidFol: 0.25,
    over: 1.7,
    stemFol: 0.5,
    lightW: 1.0,
    randW: 0.9,
    tone: 0.5,
    minY: 0.3,
    rMin: 0.004,
    flare: 0.2,
    dbhK: 0.9,
    bigFrom: 80,
    bigSpan: 120,
    lump: 0.9,
    maxKids: 300,
    place(c, x) {
      const R = x.R,
        ro = x.roles,
        w = x.wk * 0.4;
      let set = c.h > 0.78 ? ro.top : c.h < 0.22 ? ro.low : c.dep > 1.2 ? ro.open : ro.spray;
      if (R() < x.big * 0.85 && !(set === ro.top && R() < 0.4)) set = ro.mass;
      if (x.big > 0.5 && set === ro.top) set = [ro.top[1]];
      if (x.H < 4 && R() < 0.5) set = R() < 0.4 ? ro.tuft : [ro.spray[2]];
      c.mod = R.pick(set);
      if (set === ro.top) {
        c.dir = jit(R, norm(add(mul(c.n, 0.7), [w, 1, 0])), 0.2);
        c.up = norm(add(c.out, [0, 0.6, 0]));
        return;
      }
      shingle(c, R, {
        lift: c.h < 0.2 ? 0.3 : 0.8,
        poke: R() < 0.2 ? 1.3 : 0.55,
        sky: set === ro.low ? 1.2 : 0.7,
        side: 0.7,
        wind: w,
      });
    },
    after(chosen, x) {
      const fr = V.fruit ?? (x.age > 0.35 && x.R() < 0.5 ? 0.05 : 0);
      if (fr <= 0) return;
      const hot = new Set([...new Set(chosen.map((c) => c.lobe))].filter(() => x.R() < 0.5));
      const pool = chosen
        .filter((c) => c.h > 0.25 && c.shell > 0.6)
        .map((c) => [c.light + (hot.has(c.lobe) ? 0.5 : 0) + x.R() * 0.5, c])
        .sort((a, b) => b[0] - a[0]);
      const n = Math.round(chosen.length * Math.min(fr, 0.15));
      for (let i = 0; i < Math.min(n, pool.length); i++) pool[i][1].mod = x.roles.fruit[x.R() < 0.6 ? 0 : 1];
    },
  };
  if (V.p?.airyTop) P.dens = (u) => 1 - 0.55 * ss(0.68, 1, u);
  return growCrown(kit, V, seed, P);
}
