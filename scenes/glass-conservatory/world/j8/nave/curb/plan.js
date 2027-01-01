import { clamp, mix, ss, n2 } from './noise.js';
import { notch, wedge } from './carve.js';

export const FIG = [
  [-2.988, -19.315],
  [-2.97, -19.337],
  [-2.974, -19.309],
  [-3.004, -19.232],
];
export const figD = (x, z) => {
  let d = 9;
  for (let i = 0; i < FIG.length; i++) {
    const a = FIG[i],
      b = FIG[i === 2 ? 3 : Math.min(i + 1, 3)];
    const ex = b[0] - a[0],
      ez = b[1] - a[1],
      t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1));
    d = Math.min(d, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t));
  }
  return d;
};

const FR = [0, 0, -1],
  BK = [0, 0, 1],
  E0 = [-1, 0, 0],
  E1 = [1, 0, 0],
  TX = [1, 0, 0],
  TZ = [0, 0, 1];

function edges({ L, W, top, R, K }) {
  const E = {
    f: [(u) => [u, top(u, 0.004), 0], TX, FR],
    b: [(u) => [u, top(u, W - 0.004), W], TX, BK],
    l: [(u) => [0, top(0.004, u), u], TZ, E0],
    r: [(u) => [L, top(L - 0.004, u), u], TZ, E1],
  };
  const out = [];
  const brd = (side, u0, u1, d, w, o) => {
    const [p, t, n] = E[side],
      sg = u1 > u0 ? 1 : -1;
    out.push(
      notch(
        p(u0),
        t.map((v) => v * sg),
        n,
        Math.abs(u1 - u0),
        d * K,
        w * K,
        R,
        o,
      ),
    );
  };
  const wdg = (x, z, d, gx, gz, walls, x0, x1, o) => {
    const y = top(clamp(x, 0.004, L - 0.004), clamp(z, 0.004, W - 0.004));
    out.push(wedge([x, y - d * K, z, gx, gz], walls, [x0, y - d * K - 0.04, -0.05, x1, y + 0.06, W + 0.05], o));
  };
  return { out, brd, wdg, R, L, W };
}

const HERO = {
  19: {
    cell: 0.0022,
    blocks: [
      {
        u0: 0.004,
        u1: 0.25,
        lift: 0.003,
        tilt: -0.012,
        roll: 0.03,
        shift: 0.002,
        yaw: 0.03,
        skew1: 0.012,
        hard: 0.8,
        boss: 0.011,
        rough: 1,
        bed: 0.8,
        tool: 0.7,
        tone: 1.03,
        r1: 0.005,
        wear: (x, z, L) => 0.1 + 0.5 * ss(0.07, 0.0, z) * (0.4 + 0.6 * ss(0.2, 0.05, x)),
        cuts: (e) => {
          e.wdg(0.24, 0.11, 0.022, -0.12, -0.12, [[0.2, 0.11, -1, -0.9, 0.45]], 0.14, 0.3);
        },
      },
      {
        u0: 0.266,
        u1: 0.73,
        lift: 0.004,
        tilt: -0.02,
        roll: -0.02,
        shift: 0.0,
        yaw: 0.0,
        skew0: 0.006,
        hard: 1.2,
        boss: 0.01,
        rough: 0.9,
        bed: 0.6,
        tool: 0.7,
        tone: 0.97,
        dish: 0.004,
        wear: (x, z, L) => (0.15 + 0.85 * ss(0.11, 0.01, z)) * (0.2 + 0.8 * Math.exp(-(((x - 0.27) / 0.13) ** 2))),
        cuts: (e) => {
          e.wdg(
            0.07,
            0.0,
            0.024,
            -0.06,
            0.12,
            [
              [0.115, 0.0, 1, 0.35, 0.45],
              [0.07, 0.08, 0.5, 1, 0.5],
            ],
            -0.05,
            0.16,
          );
          e.wdg(0.02, 0.0, 0.027, 0.1, 0.35, [[0.06, 0.0, 1, 0.9, 0.5]], -0.05, 0.1);
          e.wdg(
            0.22,
            0.1,
            0.023,
            -0.1,
            -0.1,
            [
              [0.275, 0.117, 1, -0.6, 0.45],
              [0.2, 0.055, 0.25, -1, 0.55],
              [0.13, 0.07, -0.6, -1, 0.6],
            ],
            0.02,
            0.34,
          );
        },
      },
    ],
  },
  18: {
    cell: 0.0035,
    flip: true,
    blocks: [
      {
        u0: 0.002,
        u1: 0.768,
        lift: -0.003,
        tilt: 0,
        roll: 0,
        shift: 0,
        yaw: 0,
        hard: 1,
        boss: 0.01,
        rough: 0.9,
        bed: 0.4,
        tool: 0.6,
        tone: 1,
        fade: 0.45,
        wear: (x, z, L) => 0.2 + 0.5 * ss(0.08, 0, z) * Math.exp(-(((x - 0.12) / 0.15) ** 2)),
        cuts: (e) => {
          e.wdg(0.06, 0.0, 0.024, -0.1, 0.2, [[0.1, 0.0, 1, 0.5, 0.6]], -0.05, 0.16);
        },
      },
    ],
  },
  17: {
    cell: 0.004,
    blocks: [
      {
        u0: 0.002,
        u1: 0.498,
        lift: -0.0013,
        tilt: 0,
        roll: 0,
        shift: 0,
        yaw: 0,
        hard: 1.1,
        boss: 0.009,
        rough: 0.8,
        bed: 0.3,
        tool: 0.5,
        tone: 1,
        gain: 0.6,
        wear: (x, z, L) => 0.25 + 0.4 * ss(0.08, 0, z),
        cuts: (e) => {
          e.brd('f', 0.3, 0.44, 0.016, 0.035, { fresh: 0.7, lean: 0.6, step: 0.6 });
        },
      },
    ],
  },
  16: {
    cell: 0.0045,
    blocks: [
      {
        u0: 0.002,
        u1: 0.528,
        lift: -0.0018,
        tilt: 0,
        roll: 0,
        shift: 0,
        yaw: 0,
        hard: 1.2,
        boss: 0.008,
        rough: 0.8,
        bed: 0.3,
        tool: 0.4,
        tone: 1,
        gain: 0.4,
        wear: (x, z, L) => 0.25 + 0.4 * ss(0.08, 0, z),
        cuts: (e) => {},
      },
    ],
  },
};

export function planFor(s, P, o = {}) {
  const h = HERO[s.id];
  if (!h || (o.only && s.id !== 19)) return null;
  return { ...h, blocks: h.blocks.map((b) => ({ ...b, u1: Math.min(b.u1, s.L - (s.id === 19 ? 0 : 0.002)) })) };
}

export function specOf(s, P, plan, b, i, K = 1) {
  const L = b.u1 - b.u0,
    W = s.W,
    flip = !!plan.flip;
  const map = (x, z) => {
    const zz = z + b.shift + b.yaw * (x - L / 2);
    return flip ? [b.u1 - x, W - zz] : [b.u0 + x, zz];
  };
  let A = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
    Bv = [0, 0, 0];
  for (let p = 0; p <= 6; p++)
    for (let q = 0; q <= 2; q++) {
      const x = (L * p) / 6,
        z = (W * q) / 2,
        [u, v] = map(x, z),
        r = [1, x - L / 2, z - W / 2],
        y = s.topAt(clamp(u, 0, s.L), clamp(v, 0, W));
      for (let m = 0; m < 3; m++) {
        Bv[m] += r[m] * y;
        for (let n = 0; n < 3; n++) A[m][n] += r[m] * r[n];
      }
    }
  const c0 = Bv[0] / A[0][0],
    c1 = Bv[1] / A[1][1],
    c2_ = Bv[2] / A[2][2];
  const hold = (x) => {
    const [u, v] = map(x, 0),
      [wx, wz] = P.to(u, v);
    return 1 - ss(0.09, 0.16, figD(wx, wz));
  };
  const H = new Float32Array(65);
  for (let k = 0; k <= 64; k++) H[k] = hold((L * k) / 64);
  const holdAt = (x) => {
    const f = clamp((x / L) * 64, 0, 63.999),
      k = f | 0;
    return mix(H[k], H[k + 1], f - k);
  };
  const top = (x, z) => {
    const k = 1 - holdAt(x);
    return c0 + c1 * (x - L / 2) + c2_ * (z - W / 2) + k * (b.lift + b.tilt * (x - L / 2) + b.roll * (z - W / 2));
  };
  const seed = s.id * 13 + i * 101 + 5;
  const wear = (x, z) => clamp(b.wear(x, z, L) / (HERO[s.id] ? Math.sqrt(b.hard) : 1) + 0.12 * n2(x * 9 + seed, z * 9));
  const cellF = Math.max(0.0008, plan.cell * 0.7);
  return {
    map,
    L,
    W,
    y0: -0.03,
    seed,
    K,
    top,
    wear,
    hold: holdAt,
    cell: cellF,
    bed: b.bed,
    tool: b.tool,
    dish: b.dish ?? 0.003 / b.hard,
    flakes: b.flakes,
    r1: b.r1 ?? 0.009 / Math.sqrt(b.hard),
    r0: 0.0018,
    rE: 0.002,
    sides: [
      { boss: b.boss, rough: b.rough, fine: plan.cell < 0.003 },
      { boss: b.boss * 0.7, rough: 0.8, bed: 0.3 },
      { boss: 0.004, rough: 0.6, span: 0.035, skew: b.skew0 || 0, bed: 0.3 },
      { boss: 0.004, rough: 0.6, span: 0.035, skew: b.skew1 || 0, bed: 0.3 },
    ],
    cuts: (ctx) => {
      const e = edges(ctx);
      b.cuts(e);
      return e.out;
    },
  };
}
