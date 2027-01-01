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
  UP,
  DOWN,
  TAU,
  GOLD,
} from './broadleaf-leaf.js';
import { resolveVariant, path } from './broadleaf-grow.js';
import { growCrown, horiz, profile } from './broadleaf-crown.js';
import { shootSpray } from './broadleaf-spray.js';
import { shingle } from './broadleaf-fill.js';

export const species = 'alder';

const BROAD = {
  prof: [0.58, 0.45, 0.3],
  perM: 4,
  angle: [1.25, 0.7],
  up: 0.3,
  lobeAmp: 0.22,
  gaps: 0.5,
  lump: 1.6,
  lumpW: 0.4,
  lumpTone: 0.6,
  weak: 0.8,
  asym: 0.1,
  clumpR: 1.0,
  clumpSp: 2.6,
  clumpIn: 0.55,
  clumpJit: 0.25,
  clumpShare: 0.6,
  inset: 0.3,
  clumpTone: 2.5,
};
export const variants = [
  {
    id: 'hero-t0',
    hero: true,
    height: 10,
    radius: 4.2,
    age: 0.9,
    exposure: 0.1,
    crowd: 0.05,
    stems: 1,
    base: 0.1,
    fill: 0.88,
    tone: -0.3,
    fixSeed: 5,
    lean: 0.02,
    p: {
      ...BROAD,
      prof: [0.6, 0.42, 0.22],
      gaps: 0,
      lobeAmp: 0.22,
      lobes: 9,
      clumpR: 1.2,
      clumpIn: 0.62,
      inset: 0.35,
      deep: 0.3,
      stubs: 0,
      deadLimbs: 0,
      leader: 0.95,
      dbhK: 1.1,
    },
  },
  {
    id: 'broad',
    height: 7.5,
    radius: 3.15,
    age: 0.7,
    exposure: 0.2,
    crowd: 0.1,
    stems: 2,
    base: 0.16,
    fill: 0.87,
    p: BROAD,
  },
  {
    id: 'open',
    height: 9.5,
    radius: 3.6,
    age: 0.8,
    exposure: 0.2,
    crowd: 0.1,
    stems: 1,
    base: 0.18,
    p: { ...BROAD, prof: [0.6, 0.5, 0.3], gaps: 1 },
  },
  {
    id: 'young',
    height: 4.5,
    age: 0.12,
    exposure: 0.2,
    crowd: 0.1,
    stems: 2,
    base: 0.15,
    fill: 0.8,
    cover: [0.76, 0.95],
  },
  { id: 'shore', height: 9.5, age: 0.65, exposure: 0.3, crowd: 0.3, stems: 3, lean: 0.14, leanAz: 0, asym: 0.28 },
  { id: 'crowded', height: 12, age: 0.6, exposure: 0.15, crowd: 0.85, stems: 1 },
  { id: 'wind', height: 6.5, age: 0.7, exposure: 0.85, crowd: 0.1, stems: 3 },
];

function shapes() {
  const ob = (m, q) => {
    const f = outlineFn(m, 1.7, 0.75, 2.0, q);
    return (v) => f(v * 0.965);
  };
  const base = {
    aspect: 0.9,
    veins: 7,
    teeth: 14,
    depth: 0.035,
    vAng: 0.36,
    vCurve: 0.12,
    v0: 0.03,
    v1: 0.72,
    t0: 0.2,
    fold: 0.1,
    curl: -0.06,
    quilt: 0.14,
    notch: 0.05,
    notchW: 0.2,
    shoulder: 0.16,
    wave: 0.03,
    vw: 0.8,
    veinTone: 0.05,
    tert: 0.4,
  };
  return [
    blade({ ...base, name: 'alder_a', prof: ob(0.6, 0.5), seed: 11 }),
    blade({ ...base, name: 'alder_b', aspect: 0.97, prof: ob(0.56, 0.45), notch: 0.065, seed: 12, asym: 0.04 }),
    blade({
      ...base,
      name: 'alder_c',
      aspect: 0.82,
      prof: ob(0.62, 0.6),
      notch: 0.035,
      veins: 8,
      seed: 13,
      fold: 0.16,
    }),
    blade({
      ...base,
      name: 'alder_worn',
      prof: ob(0.6, 0.5),
      seed: 14,
      bites: [[0.9, 0.6, 0.07]],
      spots: -0.15,
      mottle: 0.25,
    }),
    fruit('alder_cone', [0.07, 0.055, 0.035], 0.62),
  ];
}

function leafFn(o) {
  return ({ mb, R, p, d, radial, out, up, t, tone }) => {
    let rad = add(radial, mul(out, 0.8));
    if (o.flat) rad = mad(rad, up, -dot(rad, up) * o.flat * 0.6);
    const incl = clamp((((o.incl ?? 36) + R.g() * 15) * Math.PI) / 180, 0.05, 1.4);
    const f = inclined(mad(rad, d, 0.45), up, incl, R() < 0.4 ? 1 : -1, R.g() * 0.3);
    const n = norm(mad(f.n, out, o.outK ?? 0.35));
    const L = clamp(0.082 * (1 + R.g() * 0.15), 0.058, 0.105) * (o.size || 1) * (t > 0.93 ? 0.85 : 1);
    const r = R(),
      si = r < 0.06 ? 3 : r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
    addLeaf(
      mb,
      o.sh,
      si,
      mad(p, f.d, -L * 0.25),
      f.d,
      n,
      L,
      0.38 + t * 0.22 + R.g() * 0.08 + tone,
      0.012,
      false,
      R.r(0.94, 1.06),
    );
    return 1;
  };
}
function cones(p0) {
  return (mb, R, c, d, up, base) => {
    if (R() > p0) return;
    const n = R.i(3, 5),
      s0 = c,
      stalk = mad(s0, norm(mad(d, up, -0.6)), 0.04);
    mb.twig(s0, stalk, 0.0016, 0.0013);
    for (let i = 0; i < n; i++) {
      const cd = norm(mad(cone(d, R.r(0.4, 1.0), i * 2.4), up, -0.6)),
        b = mad(stalk, cd, 0.014);
      mb.twig(stalk, b, 0.001, 0.001);
      mb.leaf(b, mul(cd, 0.022), perp(cd), 0.014, 4, 0.5);
    }
  };
}

export function buildKit(seed = 1) {
  const R = rng((seed | 0) * 7919 + 29),
    sh = shapes(),
    modules = [];
  const A = (name, o) => {
    o = {
      sh,
      role: 'spray',
      leaves: 150,
      ext3: [0.3, 0.33, 0.22],
      shoots: 7,
      lobe: 0.5,
      r0: 0.006,
      phyllo: 2.094,
      up: [0, 0.4, 1],
      flat: 0.4,
      spurTwig: true,
      ...o,
    };
    o.leaf = leafFn(o);
    modules.push(shootSpray(R, sh, name, o));
  };
  A('spray_a', {});
  A('spray_b', { ext3: [0.28, 0.35, 0.23], bend: [0.05, 0, -0.06] });
  A('spray_c', { ext3: [0.33, 0.3, 0.21], bend: [-0.04, 0, 0.05] });
  A('spray_cones', { role: 'cones', onShoot: cones(0.25) });
  A('mass_a', {
    role: 'mass',
    leaves: 230,
    ext3: [0.36, 0.4, 0.28],
    shoots: 10,
    lobe: 0.42,
    size: 1.04,
    r0: 0.007,
    lobeTone: 0.12,
  });
  A('mass_b', {
    role: 'mass',
    leaves: 230,
    ext3: [0.4, 0.36, 0.28],
    shoots: 10,
    lobe: 0.42,
    size: 1.04,
    r0: 0.007,
    lobeTone: 0.12,
    bend: [0.05, 0, -0.08],
  });
  A('mass_c', {
    role: 'mass',
    leaves: 230,
    ext3: [0.36, 0.4, 0.3],
    shoots: 10,
    lobe: 0.42,
    size: 1.04,
    r0: 0.007,
    lobeTone: 0.12,
    up: [0, 0.7, 1],
  });
  A('layer_a', {
    role: 'low',
    incl: 26,
    up: [0, 0.1, 1],
    ext3: [0.33, 0.34, 0.16],
    flat: 0.8,
    size: 1.04,
    tone: -0.1,
    leaves: 140,
  });
  A('bush_a', { role: 'bush', ext3: [0.27, 0.32, 0.26], flat: 0, incl: 42, up: [0, 0.7, 0.8] });
  A('bush_b', { role: 'bush', ext3: [0.28, 0.3, 0.26], flat: 0, incl: 40, up: [0, 0.7, 0.8], onShoot: cones(0.15) });
  A('top_a', {
    role: 'top',
    ext3: [0.2, 0.3, 0.19],
    flat: 0,
    incl: 50,
    up: [0, 1, 0.35],
    tone: 0.12,
    size: 0.95,
    leaves: 110,
    shoots: 6,
    fwd: 0.8,
  });
  A('small', { role: 'tuft', leaves: 80, ext3: [0.2, 0.23, 0.17], shoots: 5, lobe: 0.6, up: [0, 0.6, 0.8], y0: 0.06 });
  return {
    species,
    shapes: sh,
    modules,
    optics: {
      R: [0.064, 0.09, 0.037],
      T: [0.053, 0.081, 0.003],
      Rback: [0.084, 0.116, 0.052],
      rough: 0.45,
      young: [0.093, 0.129, 0.038],
    },
    twigColor: [0.1, 0.075, 0.06],
    wind: { trunkHz: 0.6, limbHz: 1.2, flutterHz: 6, flutter: 0.5, stiff: 0.6 },
    bark: { low: 'alder', high: 'alder', split: 0.5, blend: 0.1 },
  };
}

const ALLO = { k: [0.62, 0.96, 1.54], a: 0.42, c: 0.75, m: [1, 1.4, 1.3], cr: [0.55, 0.8, 0.82], wMin: 0.4, wMax: 0.8 };

export function growTree(kit, variant, seed = 1) {
  const V = resolveVariant(variants, variant),
    age = V.age ?? 0.6,
    old = ss(0.5, 1, age);
  const P = {
    allo: ALLO,
    cover: [0.86, 0.4],
    covGain: 1.45,
    pad: 0.6,
    clumpR: 0.8,
    clumpShare: 0.55,
    inset: 0.15,
    shellD: 0.6,
    shootRise: 0.3,
    stems: (c) => (c.R() < 0.5 ? c.R.i(2, 4) : 1),
    baseAdd: -0.03,
    env: profile(...(V.p?.prof || [mix(0.8, 0.58, age), mix(0.85, 0.5, age), mix(0.2, 0.35, age)])),
    lobes: (c) => 7 + Math.round(c.H / 3),
    lobeAmp: mix(0.12, 0.22, old),
    gaps: 1.2,
    asym: 0.14,
    splay: 0.26,
    stemMin: 0.82,
    mainSplay: 0.6,
    recover: 0.3,
    recK: 0.4,
    lean: 0.04,
    sway: 0.03,
    wob: 0.015,
    windLean: 0.22,
    perM: 4.5,
    perMK: (c) => mix(1.6, 1, ss(4, 12, c.H)),
    phyllo: 2.3,
    angle: [1.25, 0.72],
    angleSD: 0.17,
    up: 0.2,
    upFade: -0.8,
    sag: 0.1 + 0.2 * old,
    limbWob: 0.1,
    kink: 0.03,
    reachK: 1.3,
    under: 0.2,
    dominant: 0.35,
    weak: 0.7,
    orders: 3,
    levels: [
      {
        perM: 5,
        from: 0.25,
        angle: 0.85,
        len: 0.55,
        taper: 0.55,
        up: 0.35,
        sag: 0.15,
        flat: 0.6,
        rise: 0.25,
        maxL: 2.2,
        wob: 0.14,
        kink: 0.02,
      },
      {
        perM: 4,
        from: 0.3,
        angle: 0.8,
        len: 0.6,
        taper: 0.4,
        up: 0.4,
        sag: 0.1,
        flat: 0.4,
        rise: 0.3,
        maxL: 1.1,
        wob: 0.18,
        kink: 0,
      },
    ],
    deadLimbs: 1.5,
    stubs: 3,
    limbFol: 0.35,
    kidFol: 0.2,
    over: 1.6,
    stemFol: 0.5,
    lightW: 0.9,
    randW: 0.9,
    tone: 0.45,
    minY: 0.35,
    rMin: 0.005,
    flare: 0.5,
    lump: 1.1,
    lumpW: 0.4,
    lumpTone: 0.4,
    bigFrom: 300,
    bigSpan: 300,
    maxKids: 300,
    extraWood(c) {
      if (c.age < 0.4) return;
      const n = 3 + c.nSt;
      for (let i = 0; i < n; i++) {
        const st = c.stems[i % c.nSt],
          a = (c.nSt > 1 ? st.az : (i / n) * TAU) + c.R.r(-0.5, 0.5),
          t = c.S.tAtY(st, 0.12),
          A = c.S.at(st, t);
        const L = (c.R.r(0.4, 0.9) * c.H) / 10;
        c.S.add(
          path(
            A.p,
            [Math.cos(a), -0.25, Math.sin(a)],
            L,
            0.15,
            (t, d) => jit(c.R, [d[0], -0.25 - t * 0.5, d[2]], 0.1),
            6,
          ),
          st.i,
          t,
          1,
          { keep: true, extraW: c.H * c.H * 0.03, root: true, noFol: true },
        );
      }
    },
    place(c, x) {
      const R = x.R,
        ro = x.roles,
        w = x.wk * 0.4,
        r = R();
      let set;
      if (r < x.big * 0.9 && c.h < 0.95) set = ro.mass;
      else if (c.h > 0.85) set = x.big > 0.3 ? ro.bush : ro.top;
      else if (c.h < 0.25) set = R() < 0.6 ? ro.low : ro.spray;
      else {
        const q = R();
        set = q < 0.08 && x.age > 0.3 ? ro.cones : q < 0.4 ? ro.bush : ro.spray;
      }
      if (x.H < 6 && R() < 0.4) set = ro.tuft;
      c.mod = R.pick(set);
      if (set === ro.top) {
        c.dir = jit(R, norm(add(mad(mul(c.n, 0.6), c.out, 0.2), [w, 1, 0])), 0.2);
        c.up = norm(add(c.out, [0, 0.5, 0]));
        return;
      }
      const poke = R() < 0.2 ? 1.4 : 0.5;
      shingle(c, R, { lift: c.h < 0.2 ? 0.1 : 0.6, poke, sky: set === ro.low ? 1.2 : 0.55, side: 0.9, wind: w });
    },
  };
  return growCrown(kit, V, seed, P);
}
