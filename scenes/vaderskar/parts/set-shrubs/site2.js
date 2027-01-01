import { GROUPS } from './site.js';
import { juniper, mat } from './juniper.js';
import { thicket, heather, tufts } from './broadleaf.js';

const PI = Math.PI,
  F = -PI / 2,
  RT = 0,
  LT = PI;
const PILLAR = [
  [0, 0.6],
  [0.2, 0.95],
  [0.5, 1],
  [0.75, 0.85],
  [0.9, 0.6],
  [1, 0.25],
];
const VASE = [
  [0, 0.35],
  [0.2, 0.6],
  [0.45, 0.95],
  [0.65, 1],
  [0.82, 0.85],
  [0.93, 0.55],
  [1, 0.2],
];
const WAIST = [
  [0, 0.7],
  [0.2, 1],
  [0.38, 0.85],
  [0.5, 0.6],
  [0.65, 0.8],
  [0.8, 0.7],
  [0.93, 0.4],
  [1, 0.15],
];
const SKIRT = [
  [0, 0.8],
  [0.25, 1],
  [0.5, 0.9],
  [0.75, 0.65],
  [1, 0.2],
];
const TORCH = [
  [0, 0.4],
  [0.2, 0.7],
  [0.45, 1],
  [0.7, 0.92],
  [0.88, 0.62],
  [1, 0.2],
];

export const G2 = { bark: 'bark2', twig: 'twig2', wild: 0.8, vary: 1.1, bury: 0.06 };

const NEW = {
  meadow: {
    sky: { k: 0.45, floor: 0.02 },
    build(S, ground) {
      juniper(S, {
        ...G2,
        seed: 11,
        ground,
        crown: [-0.2, 0.2],
        sweep: [0.12, 0, 0],
        bough: 0.35,
        mass: 0.65,
        massK: 1.2,
        fill: 1.5,
        tone: 0.6,
        cols: [
          {
            x: -0.1,
            z: 0.2,
            h: 2.85,
            r: 0.6,
            lx: 0.2,
            shape: WAIST,
            bend: [
              [0, 0],
              [0.3, -0.1],
              [0.55, 0.12],
              [0.8, 0.05],
              [1, 0.15],
            ],
            rough: 0.36,
            asym: 0.15,
            asymA: RT,
            root: 0.5,
            stems: 2,
            stemR: 0.05,
            bumps: [
              [0.3, RT, 0.4, 0.12],
              [0.66, LT, 0.4, 0.1],
              [0.75, RT + 0.3, 0.25],
              [0.45, F, -0.4, 0.1, 0.6],
            ],
            leaders: 1,
            lead: 0.4,
            leadX: 0.15,
            leadW: 0.23,
            rust: [[0.36, F - 0.7, 0.9, 0.08]],
            extra: [[0.8, LT, 1.4, 1.0]],
          },
          {
            x: -0.55,
            z: 0.05,
            h: 2.2,
            r: 0.33,
            lx: -0.08,
            shape: TORCH,
            rough: 0.38,
            root: 0.45,
            stems: 1,
            stemR: 0.04,
            leaders: 1,
            lead: 0.25,
            leadW: 0.14,
            leadX: -0.05,
            tone: 0.04,
            hue: 0.08,
            bumps: [
              [0.6, LT, 0.35],
              [0.3, LT, -0.35],
            ],
          },
          {
            x: 0.35,
            z: -0.15,
            h: 1.45,
            r: 0.4,
            lx: 0.3,
            shape: VASE,
            rough: 0.36,
            root: 0.5,
            stems: 1,
            stemR: 0.035,
            leaders: 1,
            lead: 0.15,
            leadW: 0.14,
            leadX: 0.1,
            tone: 0.05,
            nod: 0.3,
          },
          {
            x: -0.25,
            z: -0.4,
            h: 1.15,
            r: 0.36,
            lx: 0.05,
            shape: TORCH,
            rough: 0.38,
            root: 0.6,
            stems: 1,
            leaders: 0,
            hue: -0.1,
            tone: -0.03,
            popen: 1.15,
            nod: 0.35,
          },
        ],
        cuts: [
          [0.25, 1.45, -0.3, 0.24, 0.3, 0.5],
          [-0.38, 1.4, -0.25, 0.14, 0.42, 0.5],
        ],
        dead: [[[0.3, 1.3, 0.1], [0.8, 1.85, -0.05], 0.018]],
      });
      juniper(S, {
        ...G2,
        seed: 12,
        ground,
        crown: [-1.5, -0.3],
        mat: 'juniperBlue',
        bough: 0.32,
        mass: 0.55,
        massK: 1.2,
        fill: 1.6,
        tone: 0.6,
        cols: [
          {
            x: -1.55,
            z: -0.3,
            h: 2.15,
            r: 0.38,
            lx: -0.22,
            shape: PILLAR,
            bend: [
              [0, 0],
              [0.5, 0.08],
              [1, -0.05],
            ],
            rough: 0.36,
            leaders: 1,
            lead: 0.32,
            leadW: 0.17,
            leadX: -0.08,
            bumps: [
              [0.4, LT, 0.35],
              [0.7, RT, -0.35],
              [0.25, RT, -0.3],
            ],
            rust: [[0.55, F + 0.5, 0.8]],
          },
          {
            x: -1.42,
            z: -0.55,
            h: 1.25,
            r: 0.24,
            lx: 0.05,
            shape: TORCH,
            rough: 0.38,
            root: 0.5,
            stems: 1,
            leaders: 0,
            tone: 0.06,
            hue: 0.1,
          },
        ],
      });
      juniper(S, {
        ...G2,
        seed: 13,
        ground,
        crown: [1.4, -1.0],
        bough: 0.3,
        mass: 0.5,
        massK: 1.2,
        tone: 0.62,
        fill: 1.6,
        cols: [
          {
            x: 1.42,
            z: -0.9,
            h: 1.5,
            r: 0.3,
            lx: 0.2,
            shape: PILLAR,
            bend: [
              [0, 0],
              [0.5, -0.08],
              [1, 0.05],
            ],
            rough: 0.4,
            leaders: 1,
            lead: 0.25,
            leadW: 0.11,
            leadX: 0.1,
            bumps: [
              [0.5, LT, 0.5],
              [0.3, RT, -0.3],
            ],
          },
          {
            x: 1.6,
            z: -1.0,
            h: 0.95,
            r: 0.26,
            lx: 0.28,
            shape: VASE,
            rough: 0.4,
            root: 0.5,
            stems: 1,
            leaders: 0,
            hue: -0.1,
          },
          {
            x: 1.3,
            z: -1.2,
            h: 0.7,
            r: 0.2,
            lx: -0.08,
            shape: TORCH,
            rough: 0.4,
            root: 0.6,
            stems: 1,
            leaders: 0,
            tone: 0.04,
          },
        ],
      });
      tufts(S, { seed: 3, ground, ring: [-0.1, -0.2, 0.8, 2.0, 0.6], n: 34, h: 0.5, dry: 0.7 });
      return {
        occ: [
          [-0.1, 0.2, 2.8, 0.8],
          [-1.5, -0.3, 2.1, 0.5],
          [1.3, -1, 1.4, 0.45],
        ],
      };
    },
  },
  meadow2: {
    build(S, ground) {
      juniper(S, {
        ...G2,
        seed: 21,
        ground,
        crown: [-0.3, 0],
        sweep: [0.25, 0, 0],
        mat: 'juniperOlive',
        bough: 0.34,
        mass: 0.6,
        massK: 1.25,
        open: 1.1,
        gaps: 0.08,
        fill: 1.5,
        cols: [
          {
            x: -0.1,
            z: 0,
            y0: 0.55,
            h: 2.2,
            r: 0.56,
            lx: 0.5,
            shape: VASE,
            rough: 0.4,
            root: 0.1,
            stemR: 0.05,
            stems: 3,
            leaders: 1,
            lead: 0.25,
            leadX: 0.25,
            leadW: 0.18,
            bumps: [
              [0.6, RT, 0.4, 0.15],
              [0.3, LT, -0.4],
            ],
            rust: [[0.5, F - 0.6, 0.9]],
          },
          {
            x: 0.4,
            z: 0.3,
            y0: 0.65,
            h: 1.7,
            r: 0.38,
            lx: 0.6,
            shape: TORCH,
            rough: 0.4,
            root: 0.1,
            stemR: 0.04,
            stems: 1,
            leaders: 0,
            tone: 0.05,
            hue: 0.1,
            nod: 0.32,
          },
          {
            x: -0.75,
            z: -0.2,
            y0: 0.4,
            h: 1.55,
            r: 0.44,
            lx: -0.38,
            shape: VASE,
            rough: 0.4,
            root: 0.1,
            stemR: 0.04,
            stems: 2,
            leaders: 1,
            lead: 0.12,
            leadW: 0.14,
            tone: -0.04,
          },
          { x: 0.9, z: -0.4, h: 1.0, r: 0.45, lx: 0.2, shape: SKIRT, rough: 0.36, root: 0.6, leaders: 0 },
        ],
        cuts: [[0.2, 1.3, -0.6, 0.22, 0.25, 0.5]],
        dead: [
          [[-0.3, 0.3, 0], [-0.35, 1.85, -0.1], 0.022],
          [[-0.8, 1.0, -0.1], [-1.6, 1.5, -0.2], 0.016],
        ],
      });
      tufts(S, { seed: 4, ground, ring: [0, 0, 0.4, 1.6, 0.7], n: 26, h: 0.5, dry: 0.7 });
      return { occ: [[0.1, 0, 2.1, 1.0]] };
    },
  },
  shore: {
    sky: { warm: 0.4, k: 0.52, floor: 0.03 },
    build(S, ground, env) {
      const cov = {};
      const turf = (x, z) => {
        if (!env.G?.coverAt) return 1;
        const [wx, wz] = env.toW(x, z);
        env.G.coverAt(env.x + wx, env.z + wz, cov);
        return cov.built > 0.3 ? -1 : cov.grass;
      };
      mat(S, {
        seed: 41,
        ground,
        mat: 'jun2Shore',
        rustMat: 'jun2Rust',
        bark: 'bark2',
        twig: 'twig2',
        wind: [1, 0.1],
        root: [-0.8, 0.2],
        bough: 0.3,
        berries: 0.03,
        rustK: 0.04,
        tone: 0.7,
        mounds: [
          [-0.9, 0.3, 0.9, 0.8, 0.55],
          [0.1, 0.2, 1.2, 1.0, 0.95],
          [1.2, 0.5, 1.1, 1.0, 1.2],
          [0.5, -0.8, 0.9, 0.6, 0.5],
          [1.6, -0.6, 0.7, 0.6, 0.6],
        ],
        keep: (x, z) => turf(x, z),
        dead: [
          [[-1.0, 0.05, 0.0], [-2.0, 0.35, -0.3], 0.028],
          [[-0.9, 0.2, 0.4], [-1.5, 0.95, 0.3], 0.02],
        ],
        rag: 1.1,
        loose: 0.4,
        gaps: 0.04,
        cuts: [
          [-0.15, 0.75, -0.2, 0.22, 0.4, 0.25],
          [-0.95, 0.45, 0.0, 0.2, 0.3, 0.25],
          [0.4, 0.8, -0.1, 0.2, 0.4, 0.25],
        ],
        sprays: [
          [-1.1, null, 0.45, 0.4],
          [-0.45, null, 0.55, 0.55],
          [0.15, null, 0.42, 0.7, 1.2],
          [-1.5, null, 0.35, -0.2, 0.8],
        ],
      });
      heather(S, {
        seed: 43,
        ground,
        bloom: 0.4,
        patches: [
          [-1.9, 0.6, 0.5, 0.4, 0.28],
          [-0.6, -1.0, 0.45, 0.3, 0.22],
        ].filter((p) => turf(p[0], p[1]) > 0.3),
      });
      tufts(S, {
        seed: 6,
        ground,
        ring: [0.2, 0, 1.6, 2.4, 0.7],
        n: 22,
        h: 0.35,
        dry: 0.6,
        skip: (x, z) => turf(x, z) < 0.4,
      });
      return { occ: [[0.3, 0.2, 1.0, 1.4]] };
    },
  },
};

const MID = { shoot: 0.1, sw: 0.018, sl: 0.2, bough: 0.36 };
const foot = (St, ground, seed, r, onRock, n = 14) =>
  tufts(St, { seed, ground, ring: [0, 0, r * 0.7, r * 1.3, 0.7], n, per: 16, h: 0.45, dry: 0.65, skip: onRock });
function lowJ2(St, ground, e, onRock, seed, w, h, o = {}) {
  const dx = e ? e[0] : -1;
  const B = { ...G2, mat: 'jun2Chapel', rustMat: 'jun2Rust', ...o };
  mat(St, {
    seed,
    ground,
    wind: [dx >= 0 ? 0.8 : -0.8, 0.1],
    lean: 0.5,
    up: 1.0,
    root: [0, 0],
    bough: 0.28,
    rustK: 0.02,
    ...B,
    mounds: [
      [0, 0, w * 0.6, w * 0.5, h * 0.75],
      [dx * w * 0.5, 0.1, w * 0.55, w * 0.4, h * 0.5],
      [-dx * w * 0.45, -0.15, w * 0.4, w * 0.35, h * 0.55],
    ],
    keep: (x, z) => (onRock(x, z) ? 0 : 1),
    dead: [[[-dx * w * 0.3, 0.2, 0], [-dx * w * 0.85, h * 0.5, -0.1], 0.016]],
  });
  juniper(St, {
    seed: seed + 1,
    ground,
    crown: [-dx * 0.1, 0.1],
    bough: 0.28,
    mass: 0.45,
    massK: 1.3,
    ...B,
    cols: [
      {
        x: -dx * 0.1,
        z: 0.1,
        h: h * 0.92,
        r: w * 0.32,
        lx: -dx * 0.15,
        shape: VASE,
        rough: 0.4,
        leaders: 1,
        lead: 0.1,
        leadW: 0.12,
        bumps: [[0.5, RT, 0.4]],
        rust: [[0.5, F + 0.4, 0.7, 0.08]],
      },
      {
        x: dx * 0.3,
        z: 0.0,
        h: h * 0.7,
        r: w * 0.26,
        lx: dx * 0.25,
        shape: TORCH,
        rough: 0.38,
        leaders: 0,
        tone: 0.05,
      },
      {
        x: -dx * 0.45,
        z: -0.2,
        h: h * 0.5,
        r: w * 0.24,
        lx: -dx * 0.2,
        shape: SKIRT,
        rough: 0.38,
        leaders: 0,
        hue: -0.1,
      },
    ],
  });
}

const CHAPEL = {
  chapelSlim2: {
    sky: { warm: 0.6 },
    build(St, ground) {
      juniper(St, {
        ...G2,
        ...MID,
        mat: 'jun2Chapel',
        rustMat: 'jun2Rust',
        seed: 72,
        ground,
        crown: [0, 0],
        mass: 0.5,
        massK: 1.2,
        cols: [
          {
            x: 0,
            z: 0,
            h: 1.8,
            r: 0.33,
            lx: 0.25,
            shape: WAIST,
            bend: [
              [0, 0],
              [0.5, -0.1],
              [1, 0.05],
            ],
            rough: 0.42,
            asym: 0.2,
            asymA: RT,
            leaders: 1,
            lead: 0.25,
            leadX: 0.1,
            leadW: 0.14,
            bumps: [
              [0.6, RT, 0.5],
              [0.35, LT, 0.4],
            ],
          },
          {
            x: -0.25,
            z: -0.1,
            h: 1.05,
            r: 0.22,
            lx: -0.12,
            shape: TORCH,
            rough: 0.4,
            root: 0.5,
            stems: 1,
            leaders: 0,
            tone: 0.05,
          },
        ],
      });
      return [[0, 0, 1.9, 0.45]];
    },
  },
  chapelLow1: {
    sky: { warm: 0.6 },
    build(St, ground, e, onRock) {
      lowJ2(St, ground, e, onRock, 73, 1.4, 1.15, { shoot: 0.08, sw: 0.0145, sl: 0.18 });
      foot(St, ground, 82, 1.1, onRock);
      return [[0, 0, 1.1, 1.0]];
    },
  },
  chapelLow2: {
    sky: { k: 0.42, floor: 0.06 },
    build(St, ground, e, onRock) {
      thicket(St, {
        seed: 75,
        ground,
        h: 1.08,
        rx: 1.2,
        rz: 0.6,
        stems: 56,
        loose: 0.7,
        gaps: 0.1,
        mat: 'bramble2',
        agedMat: 'brambleAged',
        aged: 0.3,
        compound: 5,
        leaf: 0.066,
        asp: 0.62,
        dens: 0.9,
        step: 0.11,
        sl: 0.28,
        arch: 0.7,
        bare: 0.06,
        tone: 0.62,
        lobes: [
          [-0.35, 0.1, 0.55, 0.95, 3],
          [0.4, -0.1, 0.48, 0.88, 3],
          [0.95, 0.15, 0.35, 0.6, 1],
          [-0.95, -0.15, 0.4, 0.75, 1],
        ],
        strays: [
          [-0.6, -1.4, 0.4, -0.3, 0.75],
          [0.5, 1.4, 0.35, -0.2, 0.65],
          [-0.2, 0.45, 0.8, 0.0, 0.95],
        ],
        lean: e ? [e[0] * 0.2, e[1] * 0.2] : [0.1, 0],
        leaders: 0,
        wood: 'cane',
      });
      foot(St, ground, 83, 1.1, onRock);
      return [[0, 0, 0.9, 1.1, 0.4]];
    },
  },
  chapelLow4: {
    sky: { warm: 0.6 },
    build(St, ground, e, onRock) {
      lowJ2(St, ground, e, onRock, 77, 1.1, 0.95, MID);
      return [[0, 0, 0.9, 0.9]];
    },
  },
};

const chapel = GROUPS.find((g) => g.name === 'chapel');
NEW.chapel = {
  plan(S, shot, env) {
    return chapel.plan(S, shot, env).map((q) => {
      const C = CHAPEL[q.name];
      if (!C) return q;
      return {
        ...q,
        sky: C.sky,
        build(St, ground, E) {
          const onRock = (x, z) => {
            const [wx, wz] = E.toW(x, z);
            return E.F.sample(E.x + wx, E.z + wz).bare > 0.4;
          };
          return { occ: C.build(St, ground, q.edge, onRock), where: q.where };
        },
      };
    });
  },
};

export const GROUPS2 = GROUPS.map((g) => (NEW[g.name] ? { ...g, ...NEW[g.name] } : g));
