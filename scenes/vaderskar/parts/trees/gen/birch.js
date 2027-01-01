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
  rolesOf,
  inclined,
  UP,
  DOWN,
  TAU,
  GOLD,
} from './broadleaf-leaf.js';
import { resolveVariant } from './broadleaf-grow.js';
import { growCrown, horiz, profile } from './broadleaf-crown.js';
import { shootSpray, forkSpray } from './broadleaf-spray.js';
import { shingle } from './broadleaf-fill.js';
import { heroBirch } from './broadleaf-hero.js';

export const species = 'birch';

export const variants = [
  {
    id: 'hero-t2',
    hero: true,
    shape: 'twin-young',
    height: 5.5,
    radius: 1.54,
    age: 0.2,
    exposure: 0.15,
    crowd: 0.1,
    stems: 3,
    base: 0.06,
    fill: 0.8,
    fixSeed: 5,
    modScale: 1.0,
  },
  {
    id: 'young',
    height: 4.5,
    age: 0.12,
    exposure: 0.2,
    crowd: 0.15,
    stems: 1,
    base: 0.15,
    fill: 0.7,
    cover: [0.66, 0.9],
  },
  { id: 'open', height: 10.5, age: 0.65, exposure: 0.2, crowd: 0.05, stems: 1 },
  { id: 'crowded', height: 13, age: 0.6, exposure: 0.15, crowd: 0.85, stems: 1 },
  { id: 'wind', height: 6.5, age: 0.7, exposure: 0.85, crowd: 0.1, stems: 2, droop: 0.45 },
  { id: 'clump', height: 9, age: 0.55, exposure: 0.35, crowd: 0.35, stems: 3, droop: 0.6 },
  {
    id: 'twin',
    height: 7.5,
    radius: 2.1,
    age: 0.4,
    exposure: 0.25,
    crowd: 0.2,
    stems: 2,
    base: 0.14,
    droop: 0.6,
    p: { ownCrown: 0.78, stemH: [1, 0.9], splay: 0.2, mainSplay: 1, recK: 0.15, ownK: 0.5, stemKeep: 0.92 },
  },
];

function shapes() {
  const base = {
    aspect: 0.8,
    veins: 7,
    teeth: 7,
    depth: 0.08,
    dbl: 2,
    vAng: 0.36,
    vCurve: 0.15,
    v0: 0.02,
    v1: 0.8,
    t0: 0.16,
    fold: 0.12,
    curl: -0.08,
    quilt: 0.15,
  };
  return [
    blade({ ...base, name: 'birch_a', prof: outlineFn(0.3, 2.4, 0.55, 1.4, 1.5), seed: 1 }),
    blade({
      ...base,
      name: 'birch_b',
      aspect: 0.86,
      prof: outlineFn(0.27, 2.8, 0.5, 1.3, 1.6),
      seed: 2,
      asym: 0.05,
      bend: 0.04,
    }),
    blade({
      ...base,
      name: 'birch_c',
      aspect: 0.78,
      prof: outlineFn(0.4, 2.0, 0.6, 1.5, 1.3),
      seed: 3,
      teeth: 16,
      depth: 0.06,
      dbl: 0,
      veins: 6,
      fold: 0.16,
    }),
    blade({
      ...base,
      name: 'birch_worn',
      prof: outlineFn(0.32, 2.4, 0.55, 1.4, 1.45),
      seed: 4,
      bites: [
        [0.85, 0.42, 0.07],
        [-0.55, 0.62, 0.05],
        [0.25, 0.3, 0.025],
      ],
      spots: 0.25,
      mottle: 0.3,
    }),
  ];
}
const pickShape = (R) => {
  const r = R();
  return r < 0.06 ? 3 : r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
};

function leafFn(o) {
  return ({ mb, R, p, d, radial, out, up, t, tone }) => {
    const cnt = R() < (o.spur ?? 0.6) ? 2 : 1;
    for (let k = 0; k < cnt; k++) {
      const hd = add(rot(radial, up, k * 1.8 + R.g() * 0.4), mul(out, 0.5));
      const incl = clamp(((o.incl + R.g() * 16) * Math.PI) / 180, 0.1, 1.5);
      const f = inclined(mad(hd, d, 0.4), up, incl, R() < o.hangP ? -1 : 1, R.g() * 0.4);
      const n = norm(mad(f.n, out, o.outK ?? 0.35));
      const L = clamp(0.066 * (1 + R.g() * 0.15), 0.048, 0.082) * (t > 0.9 ? 0.88 : 1) * (o.size || 1);
      addLeaf(
        mb,
        o.sh,
        pickShape(R),
        mad(p, f.d, -L * 0.3),
        f.d,
        n,
        L,
        0.38 + t * 0.22 + R.g() * 0.1 + tone,
        L * 0.2,
        false,
        R.r(0.93, 1.07),
      );
    }
    return cnt;
  };
}

export function buildKit(seed = 1) {
  const R = rng((seed | 0) * 7919 + 13),
    sh = shapes(),
    modules = [];
  const add1 = (name, o) => {
    o = {
      sh,
      perNode: 1.6,
      leaves: 340,
      ext3: [0.28, 0.32, 0.22],
      shoots: 8,
      lobe: 0.48,
      r0: 0.004,
      incl: 55,
      hangP: 0.7,
      spurTwig: true,
      spurEvery: 8,
      flat: 0.3,
      ...o,
    };
    o.ext3 = o.ext3.map((x) => x * 0.93);
    o.leaf = leafFn(o);
    modules.push(shootSpray(R, sh, name, o));
  };
  const hang = {
    role: 'hang',
    up: [0, -1, 0.35],
    bend: [0, 0, -0.08],
    incl: 62,
    hangP: 0.9,
    ext3: [0.25, 0.4, 0.17],
    lobeEl: 1.5,
    lobe: 0.45,
    fwd: 1.2,
    flat: 0.6,
    y0: 0.1,
  };
  add1('curtain_a', { ...hang });
  add1('curtain_b', { ...hang, ext3: [0.28, 0.37, 0.18], bend: [0.06, 0, -0.05] });
  add1('strand_a', {
    ...hang,
    role: 'strand',
    leaves: 200,
    ext3: [0.15, 0.42, 0.13],
    shoots: 5,
    lobe: 0.6,
    lobeEl: 0.8,
    fwd: 1.5,
  });
  add1('strand_b', {
    ...hang,
    role: 'strand',
    leaves: 200,
    ext3: [0.16, 0.4, 0.14],
    shoots: 5,
    lobe: 0.6,
    lobeEl: 0.8,
    fwd: 1.5,
    tone: -0.06,
    bend: [0.05, 0, 0.04],
  });
  const half = {
    role: 'half',
    up: [0, -0.6, 0.8],
    bend: [0, 0, -0.1],
    incl: 52,
    hangP: 0.8,
    ext3: [0.27, 0.35, 0.2],
    lobeEl: 1.3,
    fwd: 0.8,
  };
  add1('half_a', { ...half });
  add1('half_b', { ...half, bend: [-0.06, 0, -0.08] });
  const spr = { role: 'spray', up: [0, 0.5, 1], bend: [0, 0, -0.05], incl: 48, hangP: 0.6 };
  add1('spray_a', { ...spr });
  add1('spray_b', { ...spr, ext3: [0.3, 0.3, 0.22] });
  add1('bush_a', {
    ...spr,
    role: 'bush',
    up: [0, 0.8, 0.6],
    ext3: [0.26, 0.32, 0.25],
    flat: 0,
    incl: 50,
    hangP: 0.5,
    bend: [0, 0, 0.03],
    fwd: 0.8,
  });
  add1('bush_b', {
    ...spr,
    role: 'bush',
    up: [0, 0.8, 0.6],
    ext3: [0.2, 0.25, 0.19],
    flat: 0,
    incl: 46,
    hangP: 0.5,
    leaves: 200,
    shoots: 6,
    lobe: 0.55,
    fwd: 0.8,
  });
  add1('top_a', {
    ...spr,
    role: 'top',
    leaves: 170,
    ext3: [0.17, 0.32, 0.16],
    shoots: 6,
    lobe: 0.6,
    lobeEl: 0.8,
    flat: 0,
    up: [0, 1, 0.3],
    incl: 62,
    hangP: 0.5,
    tone: 0.1,
    fwd: 1.2,
  });
  add1('low_a', {
    ...spr,
    role: 'low',
    up: [0, 0.2, 1],
    ext3: [0.31, 0.32, 0.17],
    flat: 0.7,
    incl: 32,
    hangP: 0.5,
    tone: -0.08,
  });
  const fine = {
    ...spr,
    role: 'fine',
    up: [0, 0.7, 0.7],
    ext3: [0.27, 0.3, 0.24],
    flat: 0.1,
    incl: 45,
    hangP: 0.55,
    leaves: 390,
    shoots: 9,
    lobe: 0.52,
    fwd: 0.7,
    tone: 0.22,
    lobeTone: 0.14,
    size: 1.06,
    y0: 0.06,
    r0: 0.0035,
    shell: 0.7,
  };
  const fork = (name, bunches, o = {}) => {
    o = {
      sh,
      perNode: 1.6,
      role: 'fine',
      up: [0, 0.7, 0.7],
      incl: 45,
      hangP: 0.55,
      shoots: 7,
      tone: 0.2,
      lobeTone: 0.1,
      size: 1.06,
      elong: 1.4,
      fan: 1.15,
      brk: 1.3,
      yk: 0.9,
      tuck: 0.6,
      leaves: 110,
      bunches,
      ...o,
    };
    o.leaf = leafFn(o);
    modules.push(forkSpray(R, sh, name, o));
  };
  fork('fine_a', [
    [-0.15, 0.2, 0.05, 0.12],
    [0.16, 0.25, -0.05, 0.11],
    [-0.12, 0.68, -0.04, 0.11],
    [0.13, 0.74, 0.06, 0.12],
  ]);
  fork('fine_b', [
    [-0.17, 0.22, -0.06, 0.11],
    [0.14, 0.2, 0.07, 0.12],
    [-0.1, 0.72, 0.05, 0.12],
    [0.17, 0.66, -0.05, 0.1],
  ]);
  add1('fine_c', { ...fine, role: 'fine2', ext3: [0.24, 0.3, 0.22], incl: 50, leaves: 360, shoots: 6, lobe: 0.45 });
  add1('wisp_a', {
    ...fine,
    role: 'wisp',
    leaves: 150,
    ext3: [0.14, 0.3, 0.14],
    shoots: 5,
    lobe: 0.7,
    lobeEl: 0.7,
    flat: 0,
    up: [0, 1, 0.3],
    incl: 58,
    fwd: 1.4,
    size: 0.95,
  });
  return {
    species,
    shapes: sh,
    modules,
    optics: {
      R: [0.084, 0.125, 0.041],
      T: [0.087, 0.137, 0.003],
      Rback: [0.122, 0.167, 0.072],
      rough: 0.55,
      young: [0.135, 0.185, 0.045],
    },
    twigColor: [0.085, 0.045, 0.032],
    wind: { trunkHz: 0.6, limbHz: 1.1, flutterHz: 8, flutter: 0.9, stiff: 0.3 },
    bark: { low: 'birch_low', high: 'birch', split: 0.08, blend: 0.05 },
  };
}

const ALLO = {
  k: [0.52, 0.88, 1.93],
  a: 0.42,
  c: 0.75,
  m: [1, 1.45, 1.3],
  cr: [0.55, 0.78, 0.8],
  wMin: 0.38,
  wMax: 0.65,
};

export function growTree(kit, variant, seed = 1) {
  const V = resolveVariant(variants, variant);
  if (V.shape === 'twin-young') return heroBirch(kit, V, seed);
  const age = V.age ?? 0.6,
    droop = (V.droop ?? 1) * mix(0.25, 1, ss(0.1, 0.6, age));
  const small = V.p?.small || (V.height < 6 ? 0.6 : 0);
  const P = {
    allo: ALLO,
    cover: [0.76, 0.4],
    pad: 0.5,
    clumpR: 0.7,
    clumpShare: 0.5,
    inset: 0.1,
    shootRise: 0.6,
    shootLift: 0.4,
    maxKids: 350,
    stemCost: 2,
    stems: (c) => (c.R() < 0.15 ? 2 : 1),
    env: profile(...(V.p?.prof || [mix(0.68, 0.55, age), mix(0.7, 0.5, age), 0.4])),
    lobes: (c) => 6 + Math.round(c.H / 3),
    lobeAmp: 0.2,
    gaps: 1.5,
    asym: 0.15,
    splay: 0.24,
    recover: 0.35,
    recK: 0.35,
    lean: 0.06,
    sway: 0.06,
    wob: 0.03,
    windLean: 0.25,
    perM: 5,
    perMK: (c) => mix(1.5, 0.85, ss(4, 13, c.H)),
    angle: [0.95, 0.55],
    angleSD: 0.15,
    up: 0.45,
    upFade: 1.1,
    sag: 0.2 + 0.5 * droop,
    limbWob: 0.12,
    kink: 0.04,
    reachK: 1.35,
    under: 0.5,
    dominant: 0.35,
    weak: 0.72,
    orders: 3,
    levels: [
      {
        perM: 4.5,
        from: 0.25,
        angle: 0.7,
        len: 0.55,
        taper: 0.55,
        up: 0.35,
        upFade: 1,
        sag: 0.4 + 1.3 * droop,
        flat: 0.5,
        rise: 0.25,
        maxL: 2.2,
        wob: 0.16,
        kink: 0.02,
      },
      {
        perM: 3.5,
        from: 0.3,
        angle: 0.65,
        len: 0.6,
        taper: 0.4,
        up: 0.15,
        sag: 0.6 + 1.8 * droop,
        hang: droop > 0.5,
        maxL: 1.2,
        wob: 0.18,
        kink: 0,
      },
    ],
    deadLimbs: 1.5,
    stubs: 3,
    limbFol: 0.4,
    kidFol: 0.2,
    over: 1.7,
    lightW: 1.0,
    randW: 0.9,
    tone: 0.5,
    minY: 0.4,
    rMin: 0.004,
    flare: 0.25,
    lump: 1.0,
    lumpW: 0.35,
    dens: (u, x, p) => {
      let d = small ? 1 - 0.45 * ss(0.75, 1, u) : 1;
      if (x.P.clear && u > 0.25 && u < 0.7) {
        const st = x.stems[0],
          q = x.S.at(st, x.S.tAtY(st, p[1])).p,
          dx = p[0] - q[0],
          dz = p[2] - q[2];
        const f = dx * 0.966 - dz * 0.257,
          s = dx * 0.257 + dz * 0.966;
        if (f > -0.1 && Math.abs(s) < 0.22) d *= 0.25;
      }
      return d;
    },
    place(c, x) {
      const R = x.R,
        ro = x.roles,
        w = x.wk * 0.5,
        top = c.h > 0.85;
      const pHang = droop * mix(0.95, 0.3, c.h) * (top ? 0.3 : 1),
        r = R();
      if (small && R() < small) {
        const tipz = c.h > 0.75;
        c.mod = tipz ? R.pick(ro.top) : R() < 0.6 ? ro.bush[1] : R() < 0.6 ? ro.bush[0] : R.pick(ro.spray);
        c.flex = 0.7;
        if (tipz) {
          c.dir = jit(R, norm(add(mul(c.n, 0.45), [w, 1, 0])), 0.2);
          c.up = norm(add(c.out, [0, 0.4, 0]));
          c.scale *= mix(1, 0.8, ss(0.75, 1, c.h));
        } else shingle(c, R, { lift: 0.9, poke: 0.6, sky: 0.6, side: 0.6, wind: w });
      } else if (top || (r > pHang + 0.5 && c.h > 0.6)) {
        c.mod = R() < 0.6 ? ro.bush[0] : R.pick(ro.top);
        c.dir = jit(R, norm(add(mul(c.n, 0.6), [w, 1, 0])), 0.15);
        c.up = norm(add(c.out, [0, 0.3, 0]));
        c.flex = 0.7;
      } else if (r < pHang * 0.72) {
        c.mod = c.dep < 0.3 && R() < 0.4 ? R.pick(ro.strand) : R.pick(ro.hang);
        c.dir = jit(R, norm(add(mul(c.out, R.r(0.1, 0.45)), [w, -1, 0])), 0.1);
        c.up = jit(R, c.out, 0.4);
        c.flex = R.r(0.85, 1);
        c.keepDir = true;
      } else if (r < pHang + 0.2) {
        c.mod = R.pick(ro.half);
        c.dir = jit(R, norm(add(mul(c.out, 0.9), [w, -0.7, 0])), 0.25);
        c.up = norm(add(c.out, [0, 1, 0]));
        c.flex = 0.8;
        c.keepDir = true;
      } else {
        c.mod = R.pick(c.h < 0.3 ? ro.low : R() < 0.4 ? [ro.bush[0]] : ro.spray);
        shingle(c, R, { lift: 0.6, poke: 0.7, sky: 0.9, side: 0.8, wind: w });
        c.flex = 0.65;
      }
    },
  };
  return growCrown(kit, V, seed, P);
}
