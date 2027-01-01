import {
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  sstep,
  X,
  Y,
  Z,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  frameX,
  frameY,
  frameZ,
  wall,
  azp,
  rng,
  noise3,
  rect,
  rrect,
  circle,
} from './geo.js';
import { door } from './door.js';
import * as K from './structure-kit.js';
import * as DS from './structure-shell.js';
import * as RL from './structure-relief.js';
import { bolt, bolts4, label, handrail, dring, ext, gusset, workLight, line, cables } from './props.js';
import * as L2F from './l2-frame.js';
export const SKIN = 4.38,
  FR = 4.24;
export const RINGS = [1.83, 3.66, 5.49, 7.32];
export const RING_IN = 3.92;
export const HULL = [1.83, 0, (TAU * SKIN) / 6, 0];
export const wrapA = (a) => (((a % 360) + 540) % 360) - 180;

export function spans(L, y0, y1, pad = 0) {
  const d = L.door;
  if (y1 <= d.y0 - 0.001 || y0 >= d.y1 + 0.001) return [[-180, 180]];
  return [[d.az + d.half + pad, d.az + 360 - d.half - pad]];
}
function skin(g, a0, a1, y0, y1, r = SKIN, out = false) {
  const na = Math.max(1, Math.ceil((a1 - a0) / (g.lod ? 6 : 2))),
    ny = Math.max(1, Math.ceil((y1 - y0) / (g.lod ? 2 : 0.45)));
  g.grid(
    out ? 'steelD' : 'hull',
    na,
    ny,
    (i, j) => {
      const a = lerp(a0, a1, i / na),
        y = lerp(y0, y1, j / ny),
        s = Math.sin(a * D2R),
        c = Math.cos(a * D2R),
        k = out ? 1 : -1;
      return [r * s, y, r * c, a * D2R * SKIN, y, 1, 0, [k * s, 0, k * c]];
    },
    { flip: !out, seed: 0.5 },
  );
}

function ringFrame(g, y, a0, a1, depth = SKIN - FR, w = 0.1, mat = 'steel') {
  const ri = SKIN - depth;
  if (depth > 0.3 && g.hi)
    for (let a = a0 + 4; a < a1 - 2; a += 7.5)
      g.at(M(T(...azp(a, ri + 0.1, y)), RX(PI / 2)), () => {
        g.cyl('dark', 0.045, -0.008, 0.008, 14, { ch: 0 });
      });
  g.arc(
    mat,
    [
      [ri + 0.012, y - 0.006],
      [SKIN, y - 0.006],
      [SKIN, y + 0.006],
      [ri + 0.012, y + 0.006],
    ],
    a0,
    a1,
  );
  g.arc(
    mat,
    [
      [ri, y - w / 2 + 0.004],
      [ri + 0.004, y - w / 2],
      [ri + 0.014, y - w / 2],
      [ri + 0.014, y + w / 2],
      [ri + 0.004, y + w / 2],
      [ri, y + w / 2 - 0.004],
    ],
    a0,
    a1,
  );
  if (g.hi)
    g.arc(
      'steelD',
      [
        [SKIN - 0.012, y - 0.04],
        [SKIN, y - 0.04],
        [SKIN, y + 0.04],
        [SKIN - 0.012, y + 0.04],
      ],
      a0,
      a1,
    );
  if (a1 > a0) L2F.ring(g, y, a0, a1, depth, w, mat);
  if (a1 > a0)
    K.detail(g, 'shell', () => {
      DS.ring(g, y, a0, a1, depth, w, mat);
      RL.ring(g, y, a0, a1, depth, w, mat);
    });
}
export function shell(g, L, gaps = [], cams, o) {
  K.reseed();
  K.setViews(o?.views || []);
  const { y0, y1 } = L.bay,
    d = L.door,
    A0 = d.az - d.half,
    A1 = d.az + d.half;
  for (const [a, b, c, e] of [
    [-180, 180, y0 - 0.1, d.y0],
    [A1, A0 + 360, d.y0, d.y1],
    [-180, 180, d.y1, y1 + 0.1],
  ]) {
    skin(g, a, b, c, e);
    skin(g, a, b, c, e, SKIN + 0.015, true);
  }
  L2F.members(g, () => {
    for (const y of RINGS)
      for (const [a, b] of spans(L, y - 0.05, y + 0.05, 9)) {
        let segs = [[a, b]];
        for (const [c, w, b0, b1] of [...gaps, [d.az, d.half + 10, 0, 9]])
          if (y > b0 && y < b1)
            for (const o of [-360, 0, 360])
              segs = segs.flatMap(([s0, s1]) => {
                const p = c - w + o,
                  q = c + w + o;
                if (q <= s0 || p >= s1) return [[s0, s1]];
                ringFrame(g, y, Math.max(s0, p), Math.min(s1, q));
                return [
                  [s0, p],
                  [q, s1],
                ].filter((v) => v[1] - v[0] > 1);
              });
        for (const [s0, s1] of segs) ringFrame(g, y, s0, s1, SKIN - RING_IN, 0.12);
      }
    for (const y of [0.915, 2.745, 4.575, 6.405, 8.235])
      for (const [a, b] of spans(L, y - 0.05, y + 0.05, 3)) ringFrame(g, y, a, b, 0.1, 0.05, 'steelD');
    const NS = 90,
      cuts = [y0, ...RINGS, y1];
    const hat = [
      [-0.045, 0],
      [-0.028, 0],
      [-0.016, 0.05],
      [0.016, 0.05],
      [0.028, 0],
      [0.045, 0],
    ];
    for (let i = 0; i < NS; i++) {
      const a = -180 + ((i + 0.5) * 360) / NS;
      for (let k = 0; k < cuts.length - 1; k++) {
        let s0 = cuts[k] + 0.03,
          s1 = cuts[k + 1] - 0.03;
        if (Math.abs(wrapA(a - d.az)) < d.half + 4) {
          if (s1 > d.y0 - 0.3 && s0 < d.y1 + 0.3) {
            if (s1 > d.y1 + 0.6) s0 = d.y1 + 0.35;
            else if (s0 < d.y0 - 0.5) s1 = d.y0 - 0.3;
            else continue;
          }
        }
        const deep = K.live(g) && RL.deepStringer(a, s0, s1);
        g.at(wall(a, SKIN, 0), () => {
          if (g.lod) {
            if (i % 2) g.box('steel', 0.04, s1 - s0, 0.04, 0, (s0 + s1) / 2, 0.02);
            return;
          }
          if (deep) return RL.stringer(g, s0, s1, g.r());
          g.sweep(
            'steel',
            [
              [0, s0, 0],
              [0, s1, 0],
            ],
            hat.map(([x, z]) => [-x, z]),
            { up: Z, closed: false, caps: false },
          );
        });
        K.detail(g, 'shell', () => DS.stringer(g, a, s0, s1, deep ? RL.DEEP - 0.05 : 0));
      }
    }
    K.detail(g, 'shell', () => RL.bays(g, L));
    if (g.hi)
      for (const y of RINGS)
        for (let i = 0; i < 24; i++) {
          const a = i * 15 + 7.5;
          if (y < d.y1 && Math.abs(wrapA(a - d.az)) < d.half + 5) continue;
          g.at(wall(a, RING_IN, y), () => {
            if (
              Math.abs(wrapA(a - d.az)) < d.half + 12 ||
              gaps.some(([c, w, b0, b1]) => y > b0 && y < b1 && Math.abs(wrapA(a - c)) < w + 2)
            )
              return;
            g.box('steelD', 0.16, 0.13, 0.008, 0, 0, 0.004, 0.002);
            for (const sx of [-1, 1]) for (const sy of [-1, 1]) bolt(g, sx * 0.055, sy * 0.04, 0.008, 0.006);
          });
        }
  });
  bulkhead(g, L, y0, 1);
  bulkhead(g, L, y1, -1);
  door(g, L, cams, o);
  hatch(g, L);
}

function bulkhead(g, L, y, s) {
  const H = s < 0 ? L.hatch : null;
  const n = g.lod ? 48 : 96;
  const inHole = (x, z, m = 0) => H && Math.hypot(x - H.at[0], z - H.at[2]) < H.r + m;
  g.at(M(T(0, y, 0), s < 0 ? RX(PI) : T(0, 0, 0)), () => {
    const hz = H ? -H.at[2] : 0,
      hx = H ? H.at[0] : 0;
    const far = (dx, dz) => {
      const b = hx * dx + hz * dz,
        c = hx * hx + hz * hz - (SKIN + 0.02) ** 2;
      return -b + Math.sqrt(b * b - c);
    };
    const r0 = H ? H.r : 0;
    for (const [yy, fl, mat] of [
      [s > 0 && K.live(g) ? -0.02 - RL.SINK : -0.02, true, 'steelD'],
      [-0.2, false, 'steelD'],
    ])
      g.grid(
        mat,
        n,
        6,
        (i, j) => {
          const a = (i / n) * TAU,
            dx = Math.cos(a),
            dz = Math.sin(a),
            r = lerp(r0, far(dx, dz), j / 6),
            x = hx + dx * r,
            z = hz + dz * r;
          return [x, yy, z, x, z, 1, 0, [0, fl ? 1 : -1, 0]];
        },
        { flip: !fl },
      );
    const RR = [0.5, 1.3, 2.2, 3.1, 3.7, SKIN - 0.1];
    const lattice = s > 0;
    if (lattice) deckGrid(g);
    const near = (a, rr, m) => H && Math.hypot(rr * Math.sin(a * D2R) - hx, rr * Math.cos(a * D2R) - hz) < H.r + m;
    for (let k = 0; k < RR.length - 1 && !lattice; k++) {
      const n = [8, 12, 16, 24, 24][k];
      for (let i = 0; i < n; i++) {
        const a0 = (i * 360) / n,
          a1 = a0 + 360 / n,
          am = (a0 + a1) / 2,
          rm = (RR[k] + RR[k + 1]) / 2;
        if (
          near(am, rm, 0.75) ||
          near(a0, RR[k], 0.5) ||
          near(a1, RR[k + 1], 0.5) ||
          near(a0, RR[k + 1], 0.5) ||
          near(a1, RR[k], 0.5)
        )
          continue;
        const q = (i * 7 + k * 5) % 11;
        const mat =
          s > 0 ? (q === 0 ? 'perf' : q < 3 ? 'panelG' : 'floor') : q < 4 ? 'panelG' : q < 6 ? 'quilt' : 'steelD';
        g.arc(
          mat,
          [
            [RR[k] + 0.01, -0.02],
            [RR[k + 1] - 0.01, -0.02],
            [RR[k + 1] - 0.01, 0],
            [RR[k] + 0.01, 0],
          ],
          a0 + 0.2,
          a1 - 0.2,
          { step: 5 },
        );
        if (g.hi && k > 0)
          g.at(RY(a0 * D2R), () =>
            g.box(
              s > 0 ? 'track' : 'steel',
              0.05,
              s > 0 ? 0.012 : 0.08,
              RR[k + 1] - RR[k],
              0,
              s > 0 ? 0.006 : 0.04,
              rm,
              0,
            ),
          );
        if (g.hi && s < 0 && k > 0 && mat !== 'quilt')
          g.at(M(RY(am * D2R), T(0, 0, rm)), () => {
            const L2 = RR[k + 1] - RR[k],
              W2 = (rm * TAU) / n;
            if (q % 3 === 0)
              for (const o of [-0.25, 0, 0.25]) g.box('steel', 0.025, 0.03, L2 - 0.12, o * W2, 0.015, 0, 0);
            else if (q % 3 === 1) {
              g.cyl('mach', 0.16, 0, 0.02, 20);
              g.cyl('panelM', 0.13, 0.02, 0.03, 20);
            } else {
              g.box('vent', W2 * 0.5, 0.02, L2 * 0.4, 0, 0.01, 0, 0);
              g.box('steelD', W2 * 0.6, 0.03, 0.03, 0, 0.015, L2 * 0.3, 0);
            }
          });
      }
      if (k > 0) {
        let st = null;
        for (let i = 0; i <= 72; i++) {
          const ok = i < 72 && !near(i * 5 + 2.5, RR[k], 0.45);
          if (ok && st === null) st = i * 5;
          if (!ok && st !== null) {
            const hh = s > 0 ? 0.015 : 0.1;
            g.arc(
              'steel',
              [
                [RR[k] - 0.03, 0],
                [RR[k] + 0.03, 0],
                [RR[k] + 0.03, hh],
                [RR[k] - 0.03, hh],
              ],
              st,
              i * 5,
              { step: 5 },
            );
            st = null;
          }
        }
      }
    }
    g.arc(
      'steel',
      [
        [SKIN - 0.16, 0],
        [SKIN, 0],
        [SKIN, 0.16],
        [SKIN - 0.02, 0.16],
        [SKIN - 0.02, 0.02],
        [SKIN - 0.16, 0.02],
      ],
      -180,
      180,
    );
    if (g.hi)
      for (let i = 0; i < 36; i++)
        g.at(RY(i * 10 * D2R), () =>
          g.at(M(T(0, 0, SKIN - 0.02), RY(PI / 2)), () => gusset(g, 'steel', 0.22, 0.22, 0.01)),
        );
  });
}
function hatch(g, L) {
  const H = L.hatch,
    r = H.r;
  g.at(M(T(H.at[0], H.at[1], H.at[2]), RX(PI)), () => {
    g.lathe(
      'greyL',
      [
        [r, 0.1],
        [r, -1.6],
      ],
      64,
      { noEdge: true },
    );
    g.lathe(
      'dark',
      [
        [r, -1.6],
        [0, -1.6],
      ],
      48,
    );
    g.lathe(
      'mach',
      [
        [r + 0.32, -0.02],
        [r + 0.32, 0.03],
        [r + 0.2, 0.05],
        [r + 0.16, 0.14],
        [r + 0.04, 0.16],
        [r, 0.12],
        [r, 0.08],
      ],
      72,
    );
    g.lathe(
      'rubberO',
      [
        [r + 0.1, 0.152],
        [r + 0.1, 0.162],
        [r + 0.08, 0.164],
        [r + 0.08, 0.155],
      ],
      72,
      { noEdge: true },
    );
    if (g.hi)
      for (let i = 0; i < 16; i++)
        g.at(RY((i / 16) * TAU), () => {
          g.at(M(T(r + 0.17, 0.03, 0), RZ(0)), () =>
            g.plate(
              'mach',
              [
                [0, 0],
                [0.13, 0],
                [0.13, 0.02],
                [0.02, 0.1],
                [0, 0.1],
              ],
              -0.01,
              0.01,
            ),
          );
          g.at(M(RY(TAU / 32), T(r + 0.26, 0.04, 0)), () => g.cyl('steelD', 0.012, 0, 0.015, 6, { exact: true }));
        });
    for (let k = 0; k < 4; k++)
      g.at(RY((k * PI) / 2), () => {
        g.box('panelG', 2.6, 0.03, 0.4, 0, 0.0, 1.12, 0.006);
      });
    for (let k = 0; k < 4; k++)
      g.at(M(RY((k * PI) / 2 + PI / 4)), () =>
        handrail(g, [-0.3, 0.2, r + 0.42], [0.3, 0.2, r + 0.42], Y, { off: 0.18 }),
      );
    g.lathe(
      'lampC',
      [
        [r - 0.005, -0.5],
        [r - 0.005, -0.56],
      ],
      48,
    );
    g.lathe(
      'grey',
      [
        [r * 0.8, -1.58],
        [0, -1.55],
      ],
      32,
    );
  });
}

function deckGrid(g) {
  const R = SKIN - 0.14,
    n = g.lod ? 48 : 96;
  const gy = K.live(g) ? -0.004 - RL.SINK : -0.004;
  g.grid(
    'grate',
    n,
    4,
    (i, j) => {
      const a = (i / n) * TAU,
        r = lerp(0, R + 0.02, j / 4),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      return [x, gy, z, x, z, 1, 0, Y];
    },
    { flip: false },
  );
  K.swap(
    g,
    'deck',
    () => deckBeams(g, R),
    () => RL.deck(g, R),
  );
}
function deckBeams(g, R) {
  const pitch = 0.9;
  for (let k = 0; k < 3; k++)
    g.at(RY((k * PI) / 3), () => {
      for (let i = -4; i <= 4; i++) {
        const o = i * pitch,
          half = Math.sqrt(Math.max(0, R * R - o * o));
        if (half < 0.2) continue;
        const main = i % 2 === 0;
        g.box(main ? 'track' : 'steelD', main ? 0.08 : 0.05, 0.02, half * 2, o, 0.004 + k * 0.0015, 0, 0.003);
      }
    });
  if (g.hi) {
    for (let i = -5; i <= 5; i++)
      for (let j = -10; j <= 10; j++) {
        const x = i * pitch,
          z = (x * 0.5 - j * pitch) / Math.sin(PI / 3);
        if (Math.hypot(x, z) > R - 0.1) continue;
        g.at(T(x, 0, z), () => g.cyl('mach', 0.075, 0, 0.02, 6, { exact: true, ch: 0 }));
      }
  }
  g.arc(
    'steel',
    [
      [R - 0.08, 0],
      [R + 0.02, 0],
      [R + 0.02, 0.02],
      [R - 0.08, 0.02],
    ],
    -180,
    180,
    { step: 5 },
  );
}
