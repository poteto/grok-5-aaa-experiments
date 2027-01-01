import { juniper, mat } from './juniper.js';
import { thicket, heather, tufts } from './broadleaf.js';
import { chooseSpot } from './edges.js';
import { rng } from './util.js';

export const frame = (shot) => {
  const l = Math.hypot(shot.r[0], shot.r[2]);
  return [shot.r[0] / l, shot.r[2] / l];
};
export const anchor =
  (name, dx = 0, dz = 0) =>
  (S, shot) => {
    const a = S.anchors[name],
      [rx, rz] = frame(shot);
    return [a.x + rx * dx + rz * dz, a.z + rz * dx - rx * dz];
  };
const spot = (u, d) => (S, shot) => shot.xzAt(u, d);

const FRONT = -Math.PI / 2,
  F = FRONT,
  PI = Math.PI,
  RT = 0,
  LT = PI;

const FLAME = [
  [0, 0.55],
  [0.15, 0.85],
  [0.35, 1],
  [0.55, 0.92],
  [0.7, 0.75],
  [0.85, 0.5],
  [0.95, 0.28],
  [1, 0.1],
];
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

const FAR = { shoot: 0.17, sw: 0.032, sl: 0.32, bough: 0.5, inner: 0.6, dens: 0.8, fill: 1.3, gaps: 0.03, massK: 0.7 };

function stand(S, ground, list, seed, o = {}) {
  const R = rng(seed);
  const shapes = [FLAME, PILLAR, WAIST, VASE];
  list.forEach(([x, z, h, r, lx = R.r(-0.1, 0.15) * h], i) => {
    juniper(S, {
      ...FAR,
      seed: seed * 10 + i,
      ground,
      crown: [x, z],
      ...o,
      cols: [
        {
          x,
          z,
          h,
          r,
          lx,
          shape: R.pick(shapes),
          rough: 0.3,
          leaders: h > 1 ? 1 : 0,
          lead: h * 0.12,
          leadW: r * 0.4,
          leadX: lx * 0.5,
          tone: R.g() * 0.06,
          bumps: [[R.r(0.3, 0.7), R() * 6.28, 0.35]],
        },
      ],
    });
  });
}

export const GROUPS = [
  {
    name: 'meadow',
    shot: 'meadow',
    at: anchor('meadowJuniper', 0.8, 0),
    build(S, ground) {
      juniper(S, {
        seed: 11,
        ground,
        crown: [-0.2, 0.2],
        sweep: [0.12, 0, 0],
        bough: 0.36,
        mass: 0.65,
        cols: [
          {
            x: -0.2,
            z: 0.2,
            h: 2.85,
            r: 0.68,
            lx: 0.2,
            shape: WAIST,
            bend: [
              [0, 0],
              [0.3, -0.1],
              [0.55, 0.12],
              [0.8, 0.05],
              [1, 0.15],
            ],
            rough: 0.32,
            asym: 0.15,
            asymA: RT,
            bumps: [
              [0.3, RT, 0.45, 0.12],
              [0.62, LT, 0.4, 0.1],
              [0.72, RT + 0.3, 0.3],
              [0.45, F, -0.35, 0.1, 0.6],
            ],
            leaders: 2,
            lead: 0.4,
            leadX: 0.15,
            leadW: 0.2,
            lead2: LT,
            rust: [[0.36, F - 0.7, 0.9, 0.08]],
            extra: [
              [0.58, RT, 1.5, 1.3],
              [0.8, LT, 1.5, 1.0],
            ],
          },
          {
            x: 0.35,
            z: -0.15,
            h: 1.5,
            r: 0.45,
            lx: 0.35,
            shape: VASE,
            rough: 0.3,
            leaders: 1,
            lead: 0.2,
            leadW: 0.14,
            leadX: 0.1,
            tone: 0.05,
          },
        ],
        cuts: [[0.25, 1.45, -0.3, 0.25, 0.28, 0.5]],
        dead: [[[0.3, 1.3, 0.1], [0.8, 1.85, -0.05], 0.018]],
      });
      juniper(S, {
        seed: 12,
        ground,
        crown: [-1.45, -0.3],
        mat: 'juniperBlue',
        bough: 0.32,
        mass: 0.55,
        cols: [
          {
            x: -1.45,
            z: -0.3,
            h: 2.15,
            r: 0.42,
            lx: -0.22,
            shape: PILLAR,
            bend: [
              [0, 0],
              [0.5, 0.08],
              [1, -0.05],
            ],
            rough: 0.3,
            leaders: 1,
            lead: 0.3,
            leadW: 0.15,
            leadX: -0.08,
            bumps: [
              [0.4, LT, 0.4],
              [0.7, RT, -0.3],
            ],
            rust: [[0.55, F + 0.5, 0.8]],
          },
        ],
      });
      juniper(S, {
        seed: 13,
        ground,
        crown: [1.25, -1.0],
        bough: 0.3,
        mass: 0.5,
        tone: 0.56,
        cols: [
          {
            x: 1.3,
            z: -0.9,
            h: 1.5,
            r: 0.32,
            lx: 0.2,
            shape: PILLAR,
            bend: [
              [0, 0],
              [0.5, -0.08],
              [1, 0.05],
            ],
            rough: 0.35,
            leaders: 1,
            lead: 0.25,
            leadW: 0.11,
            leadX: 0.1,
            bumps: [[0.5, LT, 0.5]],
          },
          { x: 1.5, z: -1.0, h: 0.95, r: 0.28, lx: 0.35, shape: VASE, rough: 0.35, leaders: 0 },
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
  {
    name: 'meadow2',
    shot: 'meadow',
    at: anchor('meadowJuniper2', -1.0, 0),
    sky: { warm: 0.6 },
    build(S, ground) {
      juniper(S, {
        seed: 21,
        ground,
        crown: [-0.3, 0],
        sweep: [0.25, 0, 0],
        mat: 'juniperOlive',
        bough: 0.34,
        mass: 0.6,
        open: 1.1,
        gaps: 0.08,
        cols: [
          {
            x: -0.1,
            z: 0,
            y0: 0.55,
            h: 2.2,
            r: 0.7,
            lx: 0.55,
            shape: VASE,
            rough: 0.35,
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
            x: -0.7,
            z: -0.2,
            y0: 0.4,
            h: 1.55,
            r: 0.5,
            lx: -0.35,
            shape: VASE,
            rough: 0.35,
            root: 0.1,
            stemR: 0.04,
            stems: 2,
            leaders: 0,
            tone: -0.04,
          },
          { x: 0.9, z: -0.4, h: 1.0, r: 0.5, lx: 0.2, shape: SKIRT, root: 0.6, leaders: 0 },
        ],
        cuts: [[0.2, 1.3, -0.6, 0.22, 0.25, 0.5]],
        dead: [
          [[-0.3, 0.3, 0], [-0.35, 2.0, -0.1], 0.022],
          [[-0.8, 1.0, -0.1], [-1.6, 1.5, -0.2], 0.016],
        ],
      });
      tufts(S, { seed: 4, ground, ring: [0, 0, 0.4, 1.6, 0.7], n: 26, h: 0.5, dry: 0.7 });
      return { occ: [[0.1, 0, 2.1, 1.0]] };
    },
  },
  {
    name: 'meadowFar1',
    shot: 'meadow',
    at: spot(0.32, 47),
    look: { sway: 0.5 },
    build(S, ground) {
      stand(
        S,
        ground,
        [
          [0, 0, 1.3, 0.42],
          [0.9, 0.5, 0.9, 0.36],
          [-0.8, -0.3, 0.7, 0.4],
        ],
        51,
      );
      return { occ: [[0, 0, 1.2, 0.8]] };
    },
  },
  {
    name: 'meadowFar2',
    shot: 'meadow',
    at: spot(0.27, 62),
    look: { sway: 0.5 },
    build(S, ground) {
      stand(
        S,
        ground,
        [
          [0, 0, 1.9, 0.5],
          [1.1, 0.4, 1.3, 0.45],
        ],
        52,
        { mat: 'juniperBlue' },
      );
      return { occ: [[0.4, 0, 1.6, 0.9]] };
    },
  },
  {
    name: 'meadowFar3',
    shot: 'meadow',
    at: spot(0.815, 44),
    look: { sway: 0.5 },
    build(S, ground) {
      stand(
        S,
        ground,
        [
          [0, 0, 1.6, 0.45],
          [-0.9, -0.4, 1.0, 0.45],
        ],
        53,
      );
      return { occ: [[-0.3, 0, 1.4, 0.8]] };
    },
  },
  {
    name: 'chapel',
    shot: 'chapel',
    plan(S, shot, { G, F }) {
      const [rx, rz] = frame(shot),
        taken = [],
        defs = [];
      const MID = { shoot: 0.1, sw: 0.018, sl: 0.2, bough: 0.36 };
      const put = (name, want, build, look) => {
        const p = chooseSpot(F, shot, G, want, taken);
        if (!p) return;
        taken.push(p);
        const e = p.edge ? [p.edge[0] * rx + p.edge[1] * rz, p.edge[0] * rz - p.edge[1] * rx] : null;
        defs.push({
          name,
          at: () => [p.x, p.z],
          look: look || { sway: 0.7, limb: 0.015 },
          edge: e,
          where: [+p.u.toFixed(3), +p.d.toFixed(1), e ? 1 : 0],
          build(St, ground, env) {
            const onRock = (x, z) => {
              const [wx, wz] = env.toW(x, z);
              return F.sample(env.x + wx, env.z + wz).bare > 0.4;
            };
            const occ = build(St, ground, e, onRock);
            return { occ, where: [+p.u.toFixed(3), +p.d.toFixed(1), e ? 1 : 0] };
          },
        });
      };
      const foot = (St, ground, seed, r, onRock, n = 14) =>
        tufts(St, { seed, ground, ring: [0, 0, r * 0.7, r * 1.3, 0.7], n, per: 16, h: 0.45, dry: 0.65, skip: onRock });
      const lowJ = (St, ground, e, onRock, seed, w, h, o = {}) => {
        const dx = e ? e[0] : -1;
        mat(St, {
          seed,
          ground,
          wind: [dx >= 0 ? 0.8 : -0.8, 0.1],
          lean: 0.5,
          up: 1.0,
          root: [0, 0],
          bough: 0.28,
          rustK: 0.03,
          ...o,
          mounds: [
            [0, 0, w * 0.6, w * 0.5, h * 0.8],
            [dx * w * 0.5, 0.1, w * 0.55, w * 0.4, h * 0.5],
            [-dx * w * 0.45, -0.15, w * 0.4, w * 0.35, h * 0.6],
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
          ...o,
          cols: [
            {
              x: -dx * 0.1,
              z: 0.1,
              h: h * 0.92,
              r: w * 0.36,
              lx: -dx * 0.15,
              shape: VASE,
              rough: 0.38,
              leaders: 1,
              lead: 0.1,
              leadW: 0.12,
              bumps: [[0.5, RT, 0.4]],
              rust: [[0.5, FRONT + 0.4, 0.8]],
            },
            { x: dx * 0.3, z: 0.0, h: h * 0.7, r: w * 0.28, lx: dx * 0.25, shape: FLAME, rough: 0.35, leaders: 0 },
          ],
        });
      };
      put(
        'chapelSlim2',
        { u: 0.154, d: 42.5, r: 0.45, du: 0.012, dd: 1, uMin: 0.03, uMax: 0.45, ugap: 0, gap: 0, crown: 0, pull: 1 },
        (St, ground, e, onRock) => {
          juniper(St, {
            ...MID,
            seed: 72,
            ground,
            crown: [0, 0],
            mass: 0.5,
            cols: [
              {
                x: 0,
                z: 0,
                h: 1.8,
                r: 0.36,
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
                  [0.6, RT, 0.55],
                  [0.35, LT, 0.4],
                ],
              },
            ],
          });
          return [[0, 0, 1.9, 0.45]];
        },
        { sway: 0.6 },
      );
      put(
        'chapelLow1',
        { u: 0.23, d: 21, r: 1.0, du: 0.012, dd: 1, uMin: 0.03, uMax: 0.45, ugap: 0, gap: 0, crown: 0, pull: 1 },
        (St, ground, e, onRock) => {
          lowJ(St, ground, e, onRock, 73, 1.4, 1.15, { shoot: 0.08, sw: 0.0145, sl: 0.18 });
          foot(St, ground, 82, 1.1, onRock);
          return [[0, 0, 1.1, 1.0]];
        },
      );
      put(
        'chapelLow2',
        { u: 0.343, d: 15, r: 1.1, du: 0.012, dd: 1, uMin: 0.03, uMax: 0.45, ugap: 0, gap: 0, crown: 0, pull: 1 },
        (St, ground, e, onRock) => {
          thicket(St, {
            seed: 75,
            ground,
            h: 1.0,
            rx: 1.2,
            rz: 0.6,
            stems: 60,
            loose: 0.7,
            gaps: 0.1,
            mat: 'bramble',
            leaf: 0.06,
            asp: 0.7,
            step: 0.09,
            sl: 0.28,
            arch: 0.6,
            bare: 0.06,
            tone: 0.65,
            lobes: [
              [-0.35, 0.1, 0.55, 1.0, 3],
              [0.4, -0.1, 0.45, 0.8, 2],
              [0.95, 0.15, 0.35, 0.55, 1],
              [-0.95, -0.15, 0.4, 0.7, 1],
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
      );
      put(
        'chapelLow3',
        { u: 0.1, d: 15.6, r: 0.9, du: 0.012, dd: 1, uMin: 0.03, uMax: 0.45, ugap: 0, gap: 0, crown: 0, pull: 1 },
        (St, ground, e, onRock) => {
          thicket(St, {
            seed: 76,
            ground,
            h: 0.95,
            rx: 0.8,
            rz: 0.6,
            stems: 56,
            crowns: 3,
            mat: 'scrub',
            leaf: 0.052,
            asp: 0.6,
            dens: 0.85,
            arch: 0.3,
            bare: 0.15,
            gaps: 0.08,
            twigR: 0.0045,
            tone: 0.55,
            step: 0.08,
            sl: 0.26,
            leaders: 2,
            peak: 0.4,
            dry: 0.05,
          });
          foot(St, ground, 84, 0.9, onRock);
          return [[0, 0, 0.9, 0.9, 0.35]];
        },
      );
      put(
        'chapelLow4',
        { u: 0.11, d: 35.8, r: 0.9, du: 0.012, dd: 1, uMin: 0.03, uMax: 0.45, ugap: 0, gap: 0, crown: 0, pull: 1 },
        (St, ground, e, onRock) => {
          lowJ(St, ground, e, onRock, 77, 1.1, 0.95, { ...MID, mat: 'juniperBlue' });
          return [[0, 0, 0.9, 0.9]];
        },
      );
      return defs;
    },
  },
  {
    name: 'shore',
    shot: 'shore',
    at: hollow,
    look: { sway: 0.8, limb: 0.015 },
    sky: { warm: 0.6 },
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
        mat: 'juniperOlive',
        wind: [1, 0.1],
        root: [-0.8, 0.2],
        bough: 0.3,
        berries: 0.03,
        rustK: 0.04,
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
];

export function hollow(S, shot, env) {
  const [x0, z0] = shot.xzAt(0.9, 22);
  const G = env?.G;
  if (!G?.coverAt) return [x0, z0];
  const h = env.height,
    c = {};
  let best = [x0, z0],
    bs = -1e9;
  for (let i = -6; i <= 6; i++)
    for (let j = -6; j <= 6; j++) {
      const x = x0 + i * 0.3,
        z = z0 + j * 0.3,
        y = h(x, z);
      G.coverAt(x, z, c);
      if (c.built > 0.2 || y < 0.6) continue;
      let m = 0,
        gr = c.grass;
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785,
          px = x + Math.cos(a) * 1.2,
          pz = z + Math.sin(a) * 1.2;
        m += h(px, pz) / 8;
        G.coverAt(px, pz, c);
        gr += c.grass - (c.built || 0);
      }
      const s = (m - y) * 3 + (gr / 9) * 1.5 - Math.hypot(i, j) * 0.3 * 0.25;
      if (s > bs) {
        bs = s;
        best = [x, z];
      }
    }
  return best;
}
