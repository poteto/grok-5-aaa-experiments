import { TAU, PI, D2R, lerp, Y, Z, T, RX, RY, M, wall, azp } from './geo.js';
import * as K from './structure-kit.js';
import * as C from './structure-cull.js';
const SKIN = 4.38;
const wrapA = (a) => (((a % 360) + 540) % 360) - 180;

const PITCH = 0.9;

const run = (g, mat, o, half, sec) =>
  g.sweep(
    mat,
    [
      [o, 0, -half],
      [o, 0, half],
    ],
    sec,
    { up: Y, closed: false, caps: false },
  );
const cap = (hw, y0, y1, c) => [
  [hw, y0],
  [hw, y1 - c],
  [hw - c, y1],
  [-hw + c, y1],
  [-hw, y1 - c],
  [-hw, y0],
];

export const SINK = 0.014;
export function deck(g, R) {
  const lo = -0.004 - SINK;
  for (let k = 0; k < 3; k++)
    g.at(RY((k * PI) / 3), () => {
      for (let i = -4; i <= 4; i++) {
        const o = i * PITCH,
          half = Math.sqrt(Math.max(0, R * R - o * o));
        if (half < 0.2) continue;
        const main = i % 2 === 0,
          hw = main ? 0.04 : 0.025,
          y = (main ? 0.014 : 0.012) + k * 0.0015;
        run(g, main ? 'track' : 'steel', o, half, cap(hw, lo, y, 0.008));
      }
    });
  for (let i = -5; i <= 5; i++)
    for (let j = -10; j <= 10; j++) {
      const x = i * PITCH,
        z = (x * 0.5 - j * PITCH) / Math.sin(PI / 3);
      if (Math.hypot(x, z) > R - 0.1) continue;
      g.at(T(x, 0, z), () => {
        g.lathe(
          'mach',
          [
            [0.09, lo],
            [0.09, 0.012],
            [0.08, 0.018],
            [0, 0.018],
          ],
          6,
          { exact: true },
        );
        if (!K.near(g, [0, 0, 0], 8)) return;
        g.at(M(T(0, 0.018, 0), RX(-PI / 2)), () => {
          g.use('machD', 0, 0);
          for (let k = 0; k < 6; k++) {
            const q = ((k + 0.5) / 6) * TAU;
            K.disc(g, Math.cos(q) * 0.058, Math.sin(q) * 0.058, 0.001, 0.011, 6);
          }
          g.use('dark', 0, 0);
          K.disc(g, 0, 0, 0.001, 0.024, 8);
        });
      });
    }
  g.arc(
    'steel',
    [
      [R - 0.1, lo],
      [R + 0.02, lo],
      [R + 0.02, 0.02],
      [R - 0.09, 0.02],
      [R - 0.1, 0.01],
    ],
    -180,
    180,
    { step: 5 },
  );
}

function runs(a0, a1, r, y, step = 6) {
  const out = [];
  let st = null;
  const n = Math.max(1, Math.ceil((a1 - a0) / step));
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n),
      ok = i < n && K.seen(azp(lerp(a0, a1, (i + 0.5) / n), r, y), 0.6);
    if (ok && st === null) st = a;
    if (!ok && st !== null) {
      out.push([st, a]);
      st = null;
    }
  }
  return out;
}

export function ring(g, y, a0, a1, depth, w, mat) {
  const ri = SKIN - depth,
    hw = w / 2;
  for (const [s0, s1] of runs(a0, a1, ri, y)) {
    if (depth > 0.3) {
      for (const s of [-1, 1])
        g.arc(
          mat,
          [
            [ri + 0.004, y + s * hw],
            [ri + 0.05, y + s * hw],
            [ri + 0.05, y + s * (hw - 0.012)],
            [ri + 0.004, y + s * (hw - 0.012)],
          ],
          s0,
          s1,
          { step: 4 },
        );
      g.arc(
        'steelD',
        [
          [ri + 0.002, y - 0.02],
          [ri - 0.012, y - 0.012],
          [ri - 0.012, y + 0.012],
          [ri + 0.002, y + 0.02],
        ],
        s0,
        s1,
        { step: 4 },
      );
      g.arc(
        'steelD',
        [
          [SKIN - 0.03, y - 0.055],
          [SKIN, y - 0.065],
          [SKIN, y + 0.065],
          [SKIN - 0.03, y + 0.055],
        ],
        s0,
        s1,
        { step: 4 },
      );
      for (let a = a0 + 4 + 3.75; a < a1 - 1; a += 7.5)
        if (a > s0 && a < s1)
          g.at(wall(a, ri + 0.014, y), () => {
            for (const s of [-1, 1]) g.box('steelD', 0.016, 0.05, depth - 0.04, 0, s * 0.03, -(depth - 0.04) / 2, 0);
          });
    } else {
      const e = hw + 0.016,
        d = 0.02;
      g.arc(
        mat,
        [
          [ri - d, y - e + 0.008],
          [ri - d + 0.008, y - e],
          [ri + 0.03, y - e],
          [ri + 0.03, y + e],
          [ri - d + 0.008, y + e],
          [ri - d, y + e - 0.008],
        ],
        s0,
        s1,
        { step: 4 },
      );
      g.arc(
        'steelD',
        [
          [SKIN - 0.02, y - 0.05],
          [SKIN, y - 0.06],
          [SKIN, y + 0.06],
          [SKIN - 0.02, y + 0.05],
        ],
        s0,
        s1,
        { step: 4 },
      );
    }
  }
}
export const DEEP = 0.095;
export const deepStringer = (a, s0, s1) =>
  K.seen(azp(a, SKIN, (s0 + s1) / 2), 1.0) || K.seen(azp(a, SKIN, s0), 0.5) || K.seen(azp(a, SKIN, s1), 0.5);

export function stringer(g, s0, s1, seed) {
  const d = DEEP;
  const sec = [
    [0.046, 0],
    [0.036, 0.008],
    [0.031, d - 0.012],
    [0.023, d],
    [-0.023, d],
    [-0.031, d - 0.012],
    [-0.036, 0.008],
    [-0.046, 0],
  ];
  if (K.firstOnly(g.world([0, (s0 + s1) / 2, 0])))
    return g.sweep(
      'alu',
      [
        [0, s0, 0],
        [0, s1, 0],
      ],
      sec,
      { up: Z, closed: false, caps: false, seed },
    );
  const b = g.nv;
  g.sweep(
    'steel',
    [
      [0, s0, 0],
      [0, s1, 0],
    ],
    sec,
    { up: Z, closed: false, caps: false, seed },
  );
  for (let i = b; i < g.nv; i++) {
    const r = Math.hypot(g.f[i * 16], g.f[i * 16 + 2]);
    if (r > SKIN - 0.02) g.f[i * 16 + 13] = 0.55;
  }
}

const RIB = [
  [-0.014, 0],
  [-0.024, 0.05],
  [-0.016, 0.064],
  [0.016, 0.064],
  [0.024, 0.05],
  [0.014, 0],
];
const RIBN = RIB.slice(1).map((b, e) => {
  const a = RIB[e],
    dy = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dy, dz);
  return [-dz / l, dy / l];
});
function rib(g, x0, x1, y) {
  return C.piece(g, 53, x0, y, 0, x1 - x0, () => rib_(g, x0, x1, y), [x0, x1, y]);
}
function rib_(g, x0, x1, y) {
  const lift = K.firstOnly(g.world([0, y, 0])),
    lo = lift ? 1 : 0.5;
  g.use(lift ? 'alu' : 'steel', x1 - x0, 0.03);
  for (let e = 0; e < RIBN.length; e++) {
    const a = RIB[e],
      b = RIB[e + 1],
      n = RIBN[e],
      v = g.nv;
    g.ao = a[1] ? 1 : lo;
    g.v(x0, y + a[0], a[1], 0, n[0], n[1], 0, 0, 1, 0, 0);
    g.v(x1, y + a[0], a[1], 0, n[0], n[1], x1 - x0, 0, 1, 0, 0);
    g.ao = b[1] ? 1 : lo;
    g.v(x1, y + b[0], b[1], 0, n[0], n[1], x1 - x0, 0.03, 1, 0, 0);
    g.v(x0, y + b[0], b[1], 0, n[0], n[1], 0, 0.03, 1, 0, 0);
    g.quad(v, v + 1, v + 2, v + 3);
  }
  g.ao = 1;
}

export function bays(g, L) {
  const d = L.door,
    NS = 90,
    da = 360 / NS,
    hw = (da * D2R * SKIN) / 2 - 0.03;
  for (let i = 0; i < NS; i++) {
    const a = -180 + i * da,
      overDoor = Math.abs(wrapA(a - d.az)) < d.half + 8;
    g.at(wall(a, SKIN, 0), () => {
      for (let k = 0; k < 10; k++) {
        const y = 0.4575 + k * 0.915;
        if (y > L.bay.y1 - 0.2) break;
        if ((overDoor && y < d.y1 + 0.6) || !K.seen(azp(a, SKIN, y), 0.5)) continue;
        rib(g, -hw, hw, y);
      }
    });
  }
}
