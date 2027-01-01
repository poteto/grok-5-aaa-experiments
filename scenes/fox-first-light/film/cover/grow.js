import {
  TAU,
  GOLDEN,
  clamp,
  sat,
  lerp,
  sstep,
  mix3,
  rng,
  nrm,
  add,
  sub,
  mad,
  cross,
  dot,
  nv,
  lerp3,
  perp,
  spin,
  dirAT,
  makeNoise,
  M_GRASS,
  M_WOOD,
  M_SNOW,
  M_SEED,
  M_NEEDLE,
  M_FLUFF,
  M_LEAF,
  K_SNOW,
  K_BARK,
  K_BIRCH,
  K_THATCH,
  K_CORE,
  Fibers,
  MeshB,
  RW,
} from './util.js';
import { growClump, SPECIES } from './brush.js';
import { growLegacy } from './legacy.js';

export const PAL = {
  straw: [0.42, 0.35, 0.25],
  gold: [0.44, 0.35, 0.21],
  ochre: [0.37, 0.29, 0.19],
  fawn: [0.36, 0.31, 0.25],
  grey: [0.29, 0.27, 0.24],
  bleach: [0.5, 0.46, 0.39],
  russet: [0.3, 0.21, 0.15],
  rot: [0.19, 0.155, 0.125],
  plume: [0.46, 0.39, 0.29],
  olive: [0.3, 0.28, 0.2],
};
const WHITE = [0.9, 0.92, 0.95];

export function curve(R, p, az, th, L, n, droop, o = {}) {
  const P = [p.slice()];
  let [x, y, z] = p;
  const st = L / n,
    tw = o.tw ?? R.g() * 0.25,
    g = o.ground;
  const ki = o.kink ? clamp(Math.round(o.kink * n), 1, n - 1) : -1,
    pw = o.pw ?? 1.2;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    if (i === ki) {
      th += o.kinkA ?? R.range(0.7, 1.5);
      az += R.g() * 0.6;
    }
    const d = (droop / n) * (1 - pw / 2 + pw * t);
    const m = th + d * 0.5;
    x += Math.cos(az) * Math.sin(m) * st;
    z += Math.sin(az) * Math.sin(m) * st;
    y += Math.cos(m) * st;
    th = Math.min(o.max ?? 2.7, th + d);
    az += tw / n;
    const gy = (g ? g(x, z) : 0) + (o.lift ?? 0.004);
    if (y < gy && i > 0) {
      y = gy - 0.004;
      if (th > 1.57) th = 1.57;
    }
    P.push([x, y, z]);
  }
  return P;
}
export const at = (P, t) => {
  const f = clamp(t, 0, 1) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0);
  return lerp3(P[i], P[i + 1], f - i);
};
export const tan = (P, t) => {
  const f = clamp(t, 0, 1) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0);
  return nv(sub(P[i + 1], P[i]));
};

function legacy(F, seed, fn, o = {}, k = 1, rk = 1) {
  const D = growLegacy(seed, fn, o),
    n = D.length / 16;
  let last = -1;
  for (let i = 0; i < n; i++) {
    const q = i * 16,
      link =
        i > 0 &&
        D[q + 14] === last &&
        Math.abs(D[q] - D[q - 12]) + Math.abs(D[q + 1] - D[q - 11]) + Math.abs(D[q + 2] - D[q - 10]) < 1e-5;
    if (D[q + 12] === 2 && !o.snowKeep) continue;
    if (!link && (D[q + 14] !== last || D[q + 14] === 0 || i === 0)) F.begin(o.prio ?? 1);
    else if (!link && D[q + 12] === 1) F.begin(o.prio ?? 1);
    last = D[q + 14];
    const nx = i + 1 < n && Math.abs(D[q + 16] - D[q + 4]) + Math.abs(D[q + 17] - D[q + 5]) < 1e-5;
    F.put(
      D[q],
      D[q + 1],
      D[q + 2],
      D[q + 4],
      D[q + 5],
      D[q + 6],
      D[q + 3] * rk,
      D[q + 7] * rk,
      [D[q + 8], D[q + 9], D[q + 10]],
      k,
      D[q + 12],
      D[q + 13],
      nx ? D[q + 29] : D[q + 13],
      D[q + 15],
    );
  }
}

export function plume(F, R, p, d, L, o) {
  const { c, sw, open = 0.35, flag = 0.4, n = 26, wid = 0.0022, op = 0.6, mat = M_FLUFF, nod = 0.8 } = o;
  const hn = 4,
    Q = [p];
  let q = p,
    dd = d;
  for (let i = 0; i < hn; i++) {
    dd = nv([dd[0] + flag * 0.25, dd[1] - nod * 0.22, dd[2] + R.g() * 0.05]);
    q = mad(q, dd, L / hn);
    Q.push(q);
  }
  F.line(Q, { r0: 0.0009, r1: 0.0004, c, k: 0.8, mat: M_GRASS, s0: sw, s1: sw * 1.05 });
  const keep = o.keep ?? 1;
  for (let i = 0; i < n; i++) {
    if (R() > keep) continue;
    const u = Math.min(0.99, (Math.floor(i / 3) * 3 + R() * 2.5) / n),
      a = at(Q, u),
      t = tan(Q, u);
    const prof = Math.sin(Math.PI * (0.15 + 0.8 * u)) ** 0.8;
    const l = L * (0.16 + 0.2 * prof) * R.range(0.7, 1.25) * (o.reach ?? 1);
    let e = spin(t, open * R.range(0.6, 1.4), i * GOLDEN + R());
    e = nv([e[0] + flag * 0.6, e[1] - 0.15 * flag, e[2]]);
    const m = mad(a, e, l * 0.5),
      e2 = nv([e[0] + t[0] * 0.5, e[1] + t[1] * 0.5 - 0.2 * nod, e[2] + t[2] * 0.5]),
      b = mad(m, e2, l * 0.55);
    const k = R.range(0.8, 1.15);
    F.seg(a, m, wid * 0.45, wid, c, k, mat, sw, sw, op);
    F.seg(m, b, wid, wid * 0.35, c, k * 1.05, mat, sw, sw, op);
  }
}

export function panicle(F, R, p, d, L, o) {
  const { c, sw } = o,
    Q = [p];
  let q = p,
    dd = d;
  for (let i = 0; i < 4; i++) {
    dd = nv([dd[0] + 0.15, dd[1] - 0.2, dd[2]]);
    q = mad(q, dd, L / 4);
    Q.push(q);
  }
  F.line(Q, { r0: 0.0007, r1: 0.0003, c, mat: M_GRASS, s0: sw, s1: sw });
  const n = o.n ?? 12;
  for (let i = 0; i < n; i++) {
    const u = (i / n) * 0.85,
      a = at(Q, u),
      t = tan(Q, u),
      l = L * (0.5 - 0.35 * u) * R.range(0.7, 1.2);
    const e = spin(t, R.range(0.35, 0.75), i * GOLDEN);
    const m = mad(a, e, l * 0.55),
      b = mad(m, nv([e[0], e[1] - 0.5, e[2]]), l * 0.5);
    F.seg(a, m, 0.0005, 0.0004, c, 0.9, M_GRASS, sw, sw, 0.8);
    F.seg(m, b, 0.0004, 0.0004, c, 0.9, M_GRASS, sw, sw, 0.8);
    for (let s = 0; s < 3; s++) {
      const w = lerp3(m, b, R()),
        e3 = spin(e, 0.6, R() * TAU);
      F.seg(w, mad(w, e3, 0.008), 0.0012, 0.0016, c, 1.1, M_FLUFF, sw, sw, 0.6);
    }
  }
}

function awns(F, R, p, d, L, c, sw) {
  const n = R.int(3, 4);
  for (let i = 0; i < n; i++) {
    const a0 = mad(p, d, -i * 0.025),
      az = R.g() * 0.6,
      th = Math.acos(clamp(d[1], -1, 1)) + R.range(0.1, 0.5);
    const Q = curve(R, a0, az, th, L * R.range(0.7, 1.2), 7, R.range(0.9, 1.7), {
      tw: R.g() * 1.0,
      kink: 0.25,
      kinkA: R.range(0.15, 0.45),
      pw: 0.8,
    });
    const k = R.range(0.9, 1.1);
    F.seg(Q[0], Q[1], 0.0012, 0.0014, PAL.ochre, k, M_SEED, sw, sw, 0.9);
    F.seg(Q[1], Q[2], 0.0006, 0.0006, c, k * 0.85, M_GRASS, sw, sw, 0.9);
    for (let j = 2; j < 7; j++) {
      const u = (j - 2) / 5;
      F.seg(
        Q[j],
        Q[j + 1],
        0.0026 * (1 - 0.5 * u),
        0.0026 * (0.9 - 0.6 * u),
        c,
        k,
        M_FLUFF,
        sw + 0.01 * u,
        sw + 0.01 * (u + 0.2),
        0.4,
      );
    }
  }
}
function spike(F, R, p, d, L, r, c, sw, mat = M_SEED) {
  const m = mad(p, d, L * 0.4),
    b = mad(p, d, L);
  F.seg(p, m, r * 0.6, r, c, 1, mat, sw, sw, 0.9);
  F.seg(m, b, r, r * 0.4, c, 1.05, mat, sw, sw, 0.9);
}

const GRASS = {
  reedgrass: {
    h: 0.85,
    blades: 46,
    culms: 16,
    spread: 0.2,
    rad: 0.0024,
    bl: 0.62,
    arch: 0.45,
    lodge: 0.25,
    kink: 0.12,
    head: 'plume',
    hl: 0.2,
    pal: [
      [PAL.gold, PAL.straw],
      [PAL.straw, PAL.ochre],
      [PAL.fawn, PAL.gold],
    ],
    hc: PAL.plume,
    share: 0.55,
  },
  hairgrass: {
    h: 0.6,
    blades: 64,
    culms: 12,
    spread: 0.11,
    rad: 0.0016,
    bl: 0.6,
    arch: 0.6,
    lodge: 0.2,
    kink: 0.1,
    head: 'panicle',
    hl: 0.26,
    pal: [
      [PAL.straw, PAL.bleach],
      [PAL.fawn, PAL.straw],
      [PAL.grey, PAL.fawn],
    ],
    hc: PAL.bleach,
    share: 0.4,
  },
  sedge: {
    h: 0.5,
    blades: 90,
    culms: 3,
    spread: 0.12,
    rad: 0.0026,
    bl: 1.15,
    arch: 0.7,
    lodge: 0.35,
    kink: 0.2,
    head: 'spike',
    hl: 0.08,
    pal: [
      [PAL.ochre, PAL.fawn],
      [PAL.straw, PAL.russet],
      [PAL.olive, PAL.ochre],
    ],
    hc: PAL.rot,
    share: 0.5,
  },
  cotton: {
    h: 0.42,
    blades: 70,
    culms: 6,
    spread: 0.1,
    rad: 0.0017,
    bl: 1.0,
    arch: 0.35,
    lodge: 0.15,
    kink: 0.12,
    head: 'spike',
    hl: 0.06,
    pal: [
      [PAL.russet, PAL.ochre],
      [[0.33, 0.22, 0.14], PAL.fawn],
    ],
    hc: PAL.rot,
    share: 0.45,
  },
  low: {
    h: 0.4,
    blades: 40,
    culms: 3,
    spread: 0.12,
    rad: 0.002,
    bl: 1.1,
    arch: 0.5,
    lodge: 0.3,
    kink: 0.12,
    head: 'spike',
    hl: 0.12,
    pal: [
      [PAL.straw, PAL.fawn],
      [[0.44, 0.37, 0.26], PAL.straw],
      [PAL.gold, PAL.fawn],
    ],
    hc: PAL.straw,
    share: 0.6,
  },
  lodged: {
    h: 0.4,
    blades: 60,
    culms: 4,
    spread: 0.2,
    rad: 0.0026,
    bl: 1.3,
    arch: 0.5,
    lodge: 0.85,
    kink: 0.2,
    head: 'plume',
    hl: 0.18,
    pal: [
      [PAL.straw, PAL.bleach],
      [PAL.fawn, PAL.straw],
    ],
    hc: PAL.plume,
    share: 0.85,
  },
  feather: {
    h: 0.6,
    blades: 70,
    culms: 10,
    spread: 0.09,
    rad: 0.0017,
    bl: 0.85,
    arch: 0.55,
    lodge: 0.25,
    kink: 0.08,
    head: 'awn',
    hl: 0.34,
    pal: [
      [
        [0.46, 0.39, 0.27],
        [0.5, 0.45, 0.35],
      ],
      [[0.43, 0.36, 0.25], PAL.straw],
      [
        [0.4, 0.35, 0.27],
        [0.48, 0.42, 0.31],
      ],
    ],
    hc: [0.48, 0.43, 0.34],
    share: 0.65,
    heads: 0.55,
  },
  needlegrass: {
    h: 0.5,
    blades: 70,
    culms: 10,
    spread: 0.12,
    rad: 0.0017,
    bl: 0.8,
    arch: 0.45,
    lodge: 0.3,
    kink: 0.12,
    head: 'plume',
    hl: 0.2,
    pal: [
      [PAL.gold, PAL.straw],
      [[0.4, 0.34, 0.25], PAL.fawn],
    ],
    hc: [0.42, 0.36, 0.27],
    share: 0.6,
    heads: 0.6,
  },
  bent: {
    h: 0.6,
    blades: 16,
    culms: 7,
    spread: 0.1,
    rad: 0.002,
    bl: 0.9,
    arch: 0.9,
    lodge: 0.35,
    kink: 0.35,
    head: 'plume',
    hl: 0.2,
    pal: [
      [PAL.straw, PAL.fawn],
      [PAL.fawn, PAL.grey],
      [PAL.ochre, PAL.straw],
    ],
    hc: PAL.plume,
    share: 0.85,
    bow: 1,
  },
  sunk: {
    h: 0.22,
    blades: 14,
    culms: 3,
    spread: 0.16,
    rad: 0.002,
    bl: 1.1,
    arch: 0.6,
    lodge: 0.4,
    kink: 0.4,
    head: 'spike',
    hl: 0.15,
    pal: [
      [PAL.fawn, PAL.straw],
      [PAL.grey, PAL.fawn],
    ],
    hc: PAL.ochre,
    share: 0.7,
  },
  wisp: {
    h: 0.4,
    blades: 9,
    culms: 2,
    spread: 0.1,
    rad: 0.002,
    bl: 1.0,
    arch: 0.5,
    lodge: 0.2,
    kink: 0.15,
    head: 'plume',
    hl: 0.18,
    pal: [
      [PAL.straw, PAL.fawn],
      [PAL.grey, PAL.straw],
    ],
    hc: PAL.plume,
    share: 0.6,
  },
};

export function grass(R, kind, o = {}) {
  const G = { ...GRASS[kind], ...o },
    F = o.F || new Fibers(1024);
  const [ca, cb] = G.pal[G.pi != null ? G.pi % G.pal.length : (R() * G.pal.length) | 0];
  const H = G.h,
    g = o.ground,
    cx = o.x || 0,
    cz = o.z || 0,
    dens = o.dens ?? 1;
  const gy = (x, z) => (g ? g(x, z) : 0);
  const nb = Math.round(G.blades * dens),
    ntl = Math.max(1, Math.round(nb / R.range(6, 11)));
  const el = R.range(1, 1.8),
    face = R() * TAU,
    cf = Math.cos(face),
    sf = Math.sin(face);
  const tone = R.range(0.88, 1.1);
  for (let t = 0; t < ntl; t++) {
    const a = R.g() * G.spread * el * 0.6,
      b = R.g() * G.spread * 0.6,
      tx = cx + a * cf - b * sf,
      tz = cz + a * sf + b * cf;
    const out = Math.atan2(tz - cz, tx - cx),
      tl = H * G.bl * R.range(0.7, 1.2),
      tc = mix3(ca, cb, R());
    const shared = R() < G.share;
    for (let i = 0; i < nb / ntl; i++) {
      const x = tx + R.g() * 0.02,
        z = tz + R.g() * 0.02,
        L = R.logn(tl, 0.25, tl * 0.4, tl * 1.5);
      const u = R(),
        lodged = u < G.lodge,
        arched = !lodged && R() < G.arch;
      const az = lodged || shared ? R.g() * (lodged ? 0.45 : 0.8) : R() < 0.7 ? out + R.g() * 0.9 : R() * TAU;
      let th,
        dr,
        len = L;
      if (lodged) {
        th = R.range(0.7, 1.25);
        dr = R.range(0.5, 1.3);
        len *= 1.25;
      } else if (arched) {
        th = R.range(0.2, 0.65);
        dr = R.range(1.2, 2.3);
        len *= 1.25;
      } else {
        th = R.range(0.04, 0.4);
        dr = R.range(0.2, 0.8);
      }
      const kink = R() < G.kink ? R.range(0.3, 0.7) : 0;
      const n = clamp(Math.round(3 + len * 5 + dr * 2.2), 4, 9);
      const P = curve(R, [x, gy(x, z) - 0.03, z], az, th, len, n, dr, { kink, ground: g, tw: R.g() * 0.5 });
      const q = R(),
        c =
          q < 0.2
            ? mix3(tc, PAL.grey, 0.6)
            : q < 0.32
              ? mix3(tc, PAL.bleach, 0.5)
              : q < 0.47
                ? mix3(tc, PAL.rot, 0.55)
                : tc;
      const r = G.rad * R.range(0.75, 1.3),
        sw = lodged ? 0.002 : Math.min(0.04, 0.045 * len);
      F.begin(1);
      F.line(P, {
        r0: r,
        r1: r * 0.25,
        tp: 1.6,
        c: mix3(c, PAL.rot, 0.35),
        c1: mix3(c, PAL.grey, 0.15),
        k: tone * R.range(0.62, 1.25),
        k0: 0.7,
        k1: 1.12,
        mat: M_GRASS,
        s1: sw,
      });
    }
  }
  const nc = R.count(G.culms * dens);
  for (let i = 0; i < nc; i++) {
    const x = cx + R.g() * G.spread * 0.7,
      z = cz + R.g() * G.spread * 0.7;
    const fate = R(),
      broken = fate < 0.1,
      lodged = G.lodge > 0.7 && R() < 0.7,
      kinked = !broken && fate < (G.bow ? 0.5 : 0.22);
    let L = H * R.logn(1, 0.13, 0.65, 1.3);
    if (broken) L *= R.range(0.4, 0.75);
    const az = R() < 0.7 ? R.g() * 0.7 : R() * TAU;
    const th = lodged ? R.range(0.8, 1.2) : G.bow ? R.range(0.2, 0.6) : R.range(0.03, 0.3),
      dr = lodged
        ? 0.5
        : G.bow
          ? kinked
            ? 0.4
            : R.range(1.5, 2.6)
          : G.head === 'panicle'
            ? R.range(0.4, 1.0)
            : R.range(0.15, 0.6) + 0.6 * R() ** 4;
    const P = curve(R, [x, gy(x, z) - 0.03, z], az, th, L, G.bow ? 8 : 6, dr, {
      kink: kinked ? R.range(0.4, 0.75) : 0,
      kinkA: R.range(0.9, 1.9),
      ground: g,
      tw: R.g() * 0.2,
    });
    const c = mix3(ca, PAL.straw, R.range(0.2, 0.7)),
      k = tone * R.range(0.85, 1.15),
      r = clamp(0.0011 + L * 0.0012, 0.0011, 0.0026);
    const sw = lodged ? 0.003 : Math.min(0.06, 0.055 * L);
    F.begin(1.6);
    F.line(P, { r0: r, r1: r * 0.6, c, k, k0: 0.75, k1: 1.1, mat: M_GRASS, s1: sw });
    if (L > 0.4 && R() < 0.6) {
      const t = R.range(0.25, 0.55),
        Q = curve(R, at(P, t), az + R.g() * 1.5, R.range(0.5, 1.1), L * R.range(0.2, 0.35), 5, R.range(1, 2), {
          ground: g,
        });
      F.line(Q, { r0: r * 1.2, r1: 0.0004, c, k, mat: M_GRASS, s0: sw * t ** 1.5, s1: sw * t ** 1.5 + 0.006 });
    }
    if (broken || R() > (G.heads ?? 0.85)) continue;
    const p = P[P.length - 1],
      d = tan(P, 1),
      hl = L * G.hl * R.range(0.75, 1.2),
      hc = mix3(G.hc, c, R() * 0.5);
    if (G.head === 'plume')
      plume(F, R, p, d, hl, {
        c: hc,
        sw,
        open: R.range(0.2, 0.42),
        flag: R.range(0.2, 0.6),
        n: 22,
        wid: 0.0013,
        op: 0.5,
        keep: R.range(0.5, 1),
        nod: R.range(0.3, 1.1),
        reach: 0.85,
      });
    else if (G.head === 'awn') awns(F, R, p, d, hl, hc, sw);
    else if (G.head === 'panicle') panicle(F, R, p, d, hl, { c: hc, sw, n: 10 });
    else spike(F, R, p, d, Math.max(0.02, hl), 0.003, hc, sw);
  }
  return F;
}

export function reeds(R, o = {}) {
  const F = new Fibers(2048),
    H = o.h ?? 1.7,
    n = o.n ?? 16,
    sp = o.spread ?? 0.3;
  for (let i = 0; i < n; i++) {
    const x = R.g() * sp,
      z = R.g() * sp * 0.8,
      L = H * R.logn(1, 0.18, 0.6, 1.3),
      dead = R() < 0.2;
    const P = curve(R, [x, -0.05, z], R.g() * 0.9, R.range(0.02, 0.16), dead ? L * 0.7 : L, 7, R.range(0.1, 0.4), {
      kink: dead && R() < 0.5 ? 0.6 : 0,
      tw: 0.1,
    });
    const c = mix3(PAL.gold, PAL.bleach, R() * 0.6),
      k = R.range(0.8, 1.1),
      r = 0.0032 * R.range(0.8, 1.2),
      sw = 0.05;
    F.begin(1.5);
    F.line(P, { r0: r, r1: r * 0.5, c, k, k0: 0.7, k1: 1.1, mat: M_GRASS, s1: sw });
    for (let j = R.int(1, 3); j > 0; j--) {
      const t = R.range(0.3, 0.8),
        Q = curve(R, at(P, t), R.g() * 1.0, R.range(0.5, 1.0), L * R.range(0.15, 0.28), 5, R.range(1.2, 2.2));
      F.line(Q, {
        r0: 0.005,
        r1: 0.0008,
        tp: 1.5,
        c: mix3(c, PAL.grey, 0.4),
        k,
        mat: M_LEAF,
        s0: sw * t ** 1.5,
        s1: sw * t ** 1.5 + 0.01,
        op: 0.9,
      });
    }
    if (!dead && R() < 0.85)
      plume(F, R, P[7], tan(P, 1), R.range(0.18, 0.28), {
        c: mix3([0.4, 0.33, 0.27], PAL.plume, R() * 0.6),
        sw,
        open: 0.4,
        flag: 0.9,
        n: 44,
        wid: 0.0028,
        op: 0.5,
        nod: 1.6,
        reach: 1.3,
      });
  }
  return F;
}

function umbel(F, R, p, d, S, c, sw, o = {}) {
  const rays = o.rays ?? R.int(10, 18),
    nest = o.nest ?? R.range(0, 0.8),
    loss = o.loss ?? R.range(0.1, 0.5);
  const seedC = mix3(c, [0.16, 0.12, 0.09], 0.6);
  for (let i = 0; i < rays; i++) {
    const f = Math.sqrt((i + 0.5) / rays),
      az = i * GOLDEN + R.g() * 0.2;
    if (R() < loss * 0.4) continue;
    const ang = 0.15 + f * lerp(1.25, 0.8, nest),
      e = spin(d, ang, az),
      l = S * (0.8 + 0.35 * f) * R.range(0.85, 1.1);
    const m = mad(p, e, l * 0.55),
      e2 = nv(lerp3(e, d, 0.35 + nest * 0.6 * f)),
      b = mad(m, e2, l * 0.5);
    F.seg(p, m, 0.0011, 0.0009, c, 1, M_GRASS, sw, sw);
    F.seg(m, b, 0.0009, 0.0007, c, 1.05, M_GRASS, sw, sw);
    if (R() < loss) continue;
    const k2 = o.sub ?? 5,
      s2 = S * 0.28;
    for (let j = 0; j < 3; j++) {
      const e3 = spin(e2, R.range(0.4, 1.0), j * 2.1 + R()),
        q = mad(b, e3, s2 * R.range(0.7, 1.2));
      F.seg(b, q, 0.0006, 0.0006, c, 1, M_GRASS, sw, sw, 0.9);
      F.seg(q, mad(q, e3, 0.006), 0.0028 * (S / 0.08) ** 0.5, 0.0022, seedC, R.range(0.8, 1.3), M_SEED, sw, sw, 0.85);
    }
    void k2;
  }
  if (o.snow) {
    const q = mad(p, d, S * 0.75);
    F.seg(mad(q, [-1, 0, 0], S * 0.4), mad(q, [1, 0, 0], S * 0.4), S * 0.2, S * 0.16, WHITE, 1, M_SNOW, sw, sw, 0.8);
  }
}

export function umbellifer(R, o = {}) {
  const F = new Fibers(1024),
    H = o.h ?? 1.2,
    n = o.n ?? R.int(1, 3);
  const c0 = R.pick([
    [0.3, 0.24, 0.17],
    [0.26, 0.2, 0.16],
    [0.34, 0.29, 0.22],
    [0.24, 0.18, 0.15],
  ]);
  for (let s = 0; s < n; s++) {
    const x = R.g() * 0.12,
      z = R.g() * 0.12,
      L = H * (s ? R.range(0.6, 0.95) : 1),
      k = R.range(0.85, 1.15),
      r = 0.0025 + L * 0.0032;
    const broken = R() < 0.15,
      sw = 0.025 * L;
    const P = [[x, -0.05, z]];
    let az = R() * TAU,
      th = R.range(0.02, 0.18);
    const nn = 6;
    for (let i = 0; i < nn; i++) {
      P.push(mad(P[i], dirAT(az, th), L / nn));
      az += R.g() * 1.2;
      th = clamp(th + R.g() * 0.08 + 0.02, 0, 0.5);
    }
    if (broken) {
      const a = R() * TAU;
      for (let i = 4; i <= nn; i++) P[i] = mad(P[i - 1], dirAT(a, 2.3 + i * 0.05), L / nn);
    }
    F.begin(3);
    F.line(P, { r0: r, r1: r * 0.5, c: c0, k, k0: 0.7, k1: 1.15, mat: M_GRASS, s1: sw });
    const S = clamp(L * 0.075, 0.04, 0.11) * R.range(0.85, 1.2),
      nest = R() < 0.4 ? R.range(0.6, 1) : R.range(0, 0.4);
    let ba = R() * TAU;
    for (let i = 2; i < nn; i++) {
      const t = i / nn,
        s0 = sw * t ** 1.5,
        d = tan(P, t + 0.01);
      F.seg(
        mad(P[i], d, -0.008),
        mad(P[i], d, 0.008),
        r * (1.25 - t * 0.5),
        r * (1.15 - t * 0.5),
        c0,
        k * 0.8,
        M_GRASS,
        s0,
      );
      ba += GOLDEN + R.g() * 0.4;
      if (i >= 3 && R() < 0.75 && !(broken && i > 3)) {
        const bl = L * (0.42 - 0.3 * t) * R.range(0.7, 1.2);
        const Q = curve(R, P[i], ba, R.range(0.7, 1.1), bl, 4, -R.range(0.5, 0.9), { tw: 0.2 });
        F.line(Q, { r0: r * 0.5, r1: r * 0.3, c: c0, k, mat: M_GRASS, s0, s1: sw });
        if (R() < 0.85)
          umbel(F, R, Q[4], tan(Q, 1), S * R.range(0.55, 0.8), mix3(c0, c0, 0, k), sw, { rays: R.int(7, 11), nest });
      } else if (i < 4) {
        const Q = curve(R, P[i], ba, 0.5, 0.07, 3, 1.8);
        F.line(Q, { r0: r * 1.3, r1: r * 0.4, c: mix3(c0, PAL.rot, 0.4), k, mat: M_LEAF, s0, s1: s0, op: 0.9 });
      }
    }
    if (!broken) umbel(F, R, P[nn], tan(P, 1), S, mix3(c0, c0, 0, k), sw, { nest });
  }
  return F;
}

export function fireweed(R, o = {}) {
  const F = new Fibers(1500),
    H = o.h ?? 1.15,
    n = o.n ?? R.int(4, 8),
    sp = o.spread ?? 0.22;
  const c0 = R.pick([
    [0.27, 0.17, 0.13],
    [0.3, 0.22, 0.16],
    [0.24, 0.17, 0.14],
  ]);
  for (let s = 0; s < n; s++) {
    const x = R.g() * sp,
      z = R.g() * sp,
      L = H * R.logn(1, 0.15, 0.6, 1.25),
      k = R.range(0.8, 1.2),
      r = 0.0035;
    const fate = R(),
      P = curve(
        R,
        [x, -0.05, z],
        R() < 0.5 ? R.g() : R() * TAU,
        R.range(0.02, 0.2),
        L,
        8,
        R.range(0.1, 0.5) + (fate < 0.2 ? 0.8 : 0),
        { kink: fate > 0.88 ? 0.6 : 0, tw: 0.3 },
      );
    const sw = 0.03 * L;
    F.begin(2);
    F.line(P, { r0: r, r1: r * 0.35, c: c0, c1: mix3(c0, PAL.fawn, 0.4), k, k0: 0.75, k1: 1.15, mat: M_GRASS, s1: sw });
    for (let j = R.int(2, 5); j > 0; j--) {
      const t = R.range(0.2, 0.65),
        Q = curve(R, at(P, t), R() * TAU, R.range(1.2, 2.2), R.range(0.06, 0.12), 3, 0.8, { tw: 1.5 });
      F.line(Q, {
        r0: 0.004,
        r1: 0.001,
        c: mix3(c0, PAL.rot, 0.5),
        k,
        mat: M_LEAF,
        s0: sw * t ** 1.5,
        s1: sw * t ** 1.5,
        op: 0.85,
      });
    }
    const np = R.int(12, 22),
      silk = R.range(0.1, 0.6);
    for (let j = 0; j < np; j++) {
      const u = j / np,
        t = 0.66 + 0.33 * u,
        a = at(P, t),
        d = tan(P, t),
        s0 = sw * t ** 1.5,
        pl = R.range(0.05, 0.08) * (1 - 0.5 * u);
      const e = spin(d, R.range(0.5, 0.9), j * GOLDEN),
        m = mad(a, e, pl * 0.5),
        e2 = nv(lerp3(e, d, 0.5)),
        b = mad(m, e2, pl * 0.5);
      const pc = mix3(c0, PAL.fawn, 0.5);
      F.seg(a, m, 0.001, 0.0013, pc, k, M_GRASS, s0);
      F.seg(m, b, 0.0013, 0.001, pc, k, M_GRASS, s0);
      if (R() < 0.6)
        for (let v = 0; v < 2; v++) {
          const e3 = spin(e2, 1.2, R() * TAU),
            q = mad(b, e3, 0.015),
            q2 = mad(q, nv([-e2[0] + e3[0] * 0.3, -e2[1], -e2[2] + e3[2] * 0.3]), 0.018);
          F.seg(b, q, 0.0008, 0.0008, PAL.fawn, k, M_GRASS, s0);
          F.seg(q, q2, 0.0008, 0.0005, PAL.fawn, k, M_GRASS, s0);
        }
      if (R() < silk)
        for (let v = 0; v < 4; v++) {
          const e3 = nv([R.g() + 0.4, R.g() * 0.7, R.g()]);
          F.seg(b, mad(b, e3, R.range(0.012, 0.025)), 0.004, 0.002, [0.62, 0.6, 0.56], 1, M_FLUFF, s0, s0, 0.4);
        }
    }
  }
  return F;
}

export function meadowsweet(R, o = {}) {
  const F = new Fibers(800),
    H = o.h ?? 0.8,
    n = o.n ?? R.int(2, 5),
    c0 = [0.2, 0.13, 0.09];
  for (let s = 0; s < n; s++) {
    const L = H * R.range(0.7, 1.15),
      k = R.range(0.8, 1.25),
      sw = 0.02 * L;
    const P = curve(R, [R.g() * 0.1, -0.04, R.g() * 0.1], R() * TAU, R.range(0.05, 0.3), L, 6, R.range(0.1, 0.5), {
      tw: 0.6,
      kink: R() < 0.15 ? 0.5 : 0,
    });
    F.begin(2);
    F.line(P, { r0: 0.003, r1: 0.0015, c: c0, k, mat: M_WOOD, s1: sw });
    const top = P[6],
      d = tan(P, 1);
    for (let j = 0; j < 7; j++) {
      const a = at(P, R.range(0.85, 1)),
        e = spin(d, R.range(0.3, 0.9), j * GOLDEN),
        b = mad(a, e, R.range(0.04, 0.09));
      F.seg(a, b, 0.0012, 0.0009, c0, k, M_WOOD, sw);
      for (let v = 0; v < 4; v++) {
        const q = mad(b, spin(e, 0.9, R() * TAU), R.range(0.01, 0.025));
        F.seg(b, q, 0.001, 0.004, [0.22, 0.14, 0.09], k * R.range(0.8, 1.3), M_SEED, sw, sw, 0.8);
      }
    }
    void top;
    for (let j = 0; j < 3; j++) {
      const t = R.range(0.3, 0.7),
        Q = curve(R, at(P, t), R() * TAU, 1.3, 0.1, 3, 1.0);
      F.line(Q, { r0: 0.006, r1: 0.002, c: PAL.rot, k, mat: M_LEAF, s0: sw * t, s1: sw * t, op: 0.85 });
    }
  }
  return F;
}

export function wormwood(R, o = {}) {
  const F = new Fibers(1200),
    H = o.h ?? 0.6,
    n = o.n ?? R.int(5, 9),
    c0 = [0.3, 0.28, 0.25];
  for (let s = 0; s < n; s++) {
    const L = H * R.range(0.6, 1.1),
      k = R.range(0.8, 1.15),
      sw = 0.02 * L;
    const P = curve(R, [R.g() * 0.06, -0.04, R.g() * 0.06], R() * TAU, R.range(0.1, 0.5), L, 6, R.range(0.1, 0.6), {
      tw: 0.5,
    });
    F.begin(2);
    F.line(P, { r0: 0.0028, r1: 0.001, c: [0.24, 0.21, 0.18], c1: c0, k, mat: M_GRASS, s1: sw });
    for (let j = 0; j < 9; j++) {
      const t = 0.35 + (0.62 * j) / 9,
        a = at(P, t),
        d = tan(P, t),
        e = spin(d, R.range(0.5, 0.9), j * GOLDEN),
        l = L * 0.3 * (1.15 - t) * R.range(0.7, 1.3);
      const Q = curve(R, a, Math.atan2(e[2], e[0]), Math.acos(clamp(e[1], -1, 1)), l, 3, R.range(0.2, 1.0));
      const s0 = sw * t ** 1.5;
      F.line(Q, { r0: 0.0012, r1: 0.0006, c: c0, k, mat: M_GRASS, s0, s1: s0 + 0.004 });
      for (let v = 0; v < 4; v++) {
        const w = at(Q, 0.3 + v * 0.23),
          e3 = spin(e, 0.8, R() * TAU),
          w2 = mad(w, e3, 0.015);
        F.seg(w, w2, 0.0007, 0.0006, c0, k, M_GRASS, s0, s0);
        F.seg(w2, mad(w2, e3, 0.004), 0.002, 0.002, [0.25, 0.22, 0.18], k, M_SEED, s0, s0, 0.8);
      }
    }
  }
  return F;
}

Object.assign(SPECIES, {
  osier: {
    n: [9, 16],
    girth: 0.0055,
    base: 0.25,
    splay: 0.6,
    rise: 0.11,
    sag: 0.08,
    crook: 0.07,
    ang: [0.35, 0.65],
    len: [0.35, 0.65],
    kids: 4.5,
    t0: 0.2,
    zig: 0.02,
    fork: 0.35,
    reach: 0.9,
    old: [0.16, 0.135, 0.1],
    young: [0.27, 0.19, 0.09],
  },
  redosier: {
    n: [8, 14],
    girth: 0.0055,
    base: 0.25,
    splay: 0.55,
    rise: 0.11,
    sag: 0.08,
    crook: 0.08,
    ang: [0.35, 0.7],
    len: [0.35, 0.65],
    kids: 4.5,
    t0: 0.2,
    zig: 0.02,
    fork: 0.35,
    reach: 0.8,
    old: [0.15, 0.11, 0.09],
    young: [0.25, 0.12, 0.08],
  },
  nana: {
    n: [7, 12],
    girth: 0.008,
    base: 0.3,
    splay: 0.75,
    rise: 0.12,
    sag: 0.06,
    crook: 0.22,
    ang: [0.6, 1.1],
    len: [0.35, 0.7],
    kids: 9,
    t0: 0.1,
    zig: 0.14,
    fork: 0.7,
    reach: 0.8,
    old: [0.12, 0.085, 0.07],
    young: [0.17, 0.1, 0.08],
  },
  sapling: {
    n: [1, 2],
    girth: 0.0075,
    base: 0.1,
    splay: 0.15,
    rise: 0.12,
    sag: 0.16,
    crook: 0.1,
    ang: [0.6, 1.0],
    len: [0.3, 0.5],
    kids: 6,
    t0: 0.18,
    zig: 0.08,
    fork: 0.3,
    reach: 0.5,
    old: [0.17, 0.13, 0.11],
    young: [0.16, 0.105, 0.095],
  },
  pea: {
    n: [10, 16],
    girth: 0.0065,
    base: 0.3,
    splay: 0.38,
    rise: 0.13,
    sag: 0.05,
    crook: 0.09,
    ang: [0.35, 0.7],
    len: [0.3, 0.55],
    kids: 5.5,
    t0: 0.2,
    zig: 0.06,
    fork: 0.45,
    reach: 0.5,
    old: [0.14, 0.13, 0.095],
    young: [0.19, 0.175, 0.11],
  },
  spirea: {
    n: [16, 24],
    girth: 0.005,
    base: 0.4,
    splay: 0.6,
    rise: 0.08,
    sag: 0.12,
    crook: 0.12,
    ang: [0.45, 0.9],
    len: [0.3, 0.55],
    kids: 9,
    t0: 0.12,
    zig: 0.1,
    fork: 0.4,
    reach: 0.6,
    old: [0.14, 0.11, 0.1],
    young: [0.21, 0.135, 0.11],
  },
  rose: {
    n: [9, 13],
    girth: 0.0055,
    base: 0.3,
    splay: 0.5,
    rise: 0.06,
    sag: 0.24,
    crook: 0.1,
    ang: [0.6, 1.1],
    len: [0.25, 0.45],
    kids: 7,
    t0: 0.2,
    zig: 0.1,
    fork: 0.3,
    reach: 0.9,
    old: [0.15, 0.105, 0.09],
    young: [0.21, 0.125, 0.1],
  },
  rasp: {
    n: [5, 9],
    girth: 0.005,
    base: 0.5,
    splay: 0.5,
    rise: 0.04,
    sag: 0.3,
    crook: 0.08,
    ang: [0.6, 1.0],
    len: [0.15, 0.3],
    kids: 4,
    t0: 0.3,
    zig: 0.05,
    fork: 0.05,
    reach: 0.7,
    old: [0.19, 0.13, 0.13],
    young: [0.23, 0.15, 0.15],
  },
});

export function shrub(R, sp, h, o = {}) {
  const F = o.F || new Fibers(2048),
    M = o.M;
  const G = growClump(R, {
    sp,
    h,
    stems: o.stems,
    budget: o.budget ?? 900,
    seg: o.seg ?? 0.06 + h * 0.04,
    depth: o.depth ?? 3,
    girthK: o.girth ?? 1.1,
    dens: o.dens ?? 1.2,
    lean: R() * TAU,
  });
  const swK = o.sway ?? 0.012,
    snowK = o.snow ?? 0,
    snowAz = R() * TAU;
  for (const b of G.out) {
    const Q = b.p;
    F.begin(b.lvl === 0 ? 6 : b.lvl === 1 ? 2.5 : 1);
    const P = [],
      rr = [];
    for (let i = 0; i <= b.n; i++) {
      P.push([Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2]]);
      rr.push(Q[i * 4 + 3]);
    }
    let i0 = 0;
    if (M && rr[0] > (o.meshR ?? 0.012)) {
      let j = 0;
      while (j < b.n && rr[j] > (o.meshR ?? 0.012) * 0.7) j++;
      if (j > 1) {
        tube(M, R, P.slice(0, j + 1), rr.slice(0, j + 1), {
          sides: 7,
          c: o.bark || b.c0,
          kind: o.barkKind ?? K_BARK,
          snow: 0,
        });
        i0 = j;
      }
    }
    const sw = (y) => swK * Math.pow(Math.max(0, y), 1.3) * (i0 ? 0.3 : 1);
    for (let i = i0; i < b.n; i++) {
      const t = (i + 0.5) / b.n;
      F.seg(P[i], P[i + 1], rr[i], rr[i + 1], mix3(b.c0, b.c1, t), 1, M_WOOD, sw(P[i][1]), sw(P[i + 1][1]));
    }
    if (snowK > 0 && b.lvl >= 1 && P[0][1] > 0.12 * h) {
      const d0 = tan(P, 0.1),
        flat = 1 - Math.abs(tan(P, 0.5)[1]);
      const side = 0.5 + (0.5 * (Math.cos(snowAz) * P[0][0] + Math.sin(snowAz) * P[0][2])) / (0.3 * h + 0.1);
      if (R() < snowK * (0.04 + 0.22 * flat) * clamp(side, 0.1, 1.3) && P[0][1] < 0.8 * h) {
        const t = R() < 0.6 ? R.range(0.0, 0.2) : R.range(0.3, 0.7),
          a = at(P, t),
          d = tan(P, t),
          s0 = sw(a[1]);
        const r = clamp(rr[0] * 1.8 + 0.004, 0.005, 0.011) * R.range(0.8, 1.3);
        for (let q = 0, m = R.int(3, 5); q < m; q++) {
          const c = mad(a, d, q * r * 1.1);
          c[1] += r * 0.6;
          c[0] += R.g() * r * 0.3;
          c[2] += R.g() * r * 0.3;
          const rq = r * (1 - q * 0.15);
          F.seg(
            c,
            [c[0] + d[0] * rq * 0.8, c[1] + rq * 0.1, c[2] + d[2] * rq * 0.8],
            rq,
            rq * 0.8,
            WHITE,
            1,
            M_SNOW,
            s0,
            s0,
            0.9,
          );
        }
      }
      void d0;
    }
    if (!b.dead && b.lvl >= 1 && (o.fine ?? 1) > 0) {
      const nf = R.count((o.fine ?? 1) * b.L * 5);
      for (let j = 0; j < nf; j++) {
        const t = R.range(0.3, 1),
          a = at(P, t),
          d = tan(P, t),
          l = clamp(b.L * R.range(0.2, 0.45), 0.05, 0.3);
        let e = spin(d, R.range(0.4, 0.9), R() * TAU);
        e = nv([e[0], e[1] + (o.hang ? -0.3 : 0.25), e[2]]);
        const m = mad(a, e, l * 0.5),
          e2 = nv([e[0] + R.g() * 0.3, e[1] + (o.hang ? -0.6 : 0.15) + R.g() * 0.2, e[2] + R.g() * 0.3]),
          q = mad(m, e2, l * 0.5);
        const s0 = sw(a[1]);
        F.seg(a, m, 0.0016, 0.0012, b.c1, 1.05, M_WOOD, s0, s0 * 1.1);
        F.seg(m, q, 0.0012, 0.0007, b.c1, 1.1, M_WOOD, s0 * 1.1, s0 * 1.2);
        if (o.hips && R() < o.hips) {
          const e3 = nv([e2[0] * 0.4, -1, e2[2] * 0.4]),
            hc = mix3([0.26, 0.08, 0.05], [0.15, 0.07, 0.05], R());
          F.seg(q, mad(q, e3, 0.012), 0.0055, 0.006, hc, 1, M_SEED, s0 * 1.2);
          F.seg(mad(q, e3, 0.012), mad(q, e3, 0.022), 0.006, 0.003, hc, 0.8, M_SEED, s0 * 1.2);
        }
        if (o.pods && R() < o.pods)
          for (let v = 0; v < 2; v++) {
            const e3 = nv([R.g() * 0.5, -1, R.g() * 0.5]);
            F.seg(q, mad(q, e3, 0.04), 0.0022, 0.0015, [0.24, 0.19, 0.13], 1, M_SEED, s0 * 1.2, s0 * 1.2, 0.9);
          }
        if (snowK > 0 && o.corymb && R() < o.corymb * 0.2 * snowK) {
          const r = R.range(0.007, 0.012);
          F.seg(q, [q[0] + 0.004, q[1] + 0.006, q[2]], r, r * 0.8, WHITE, 1, M_SNOW, s0 * 1.2, s0 * 1.2, 0.95);
          F.seg(
            q,
            [q[0] + r, q[1] + 0.002, q[2] + r * 0.5],
            r * 0.7,
            r * 0.6,
            WHITE,
            1,
            M_SNOW,
            s0 * 1.2,
            s0 * 1.2,
            0.95,
          );
        }
        if (o.corymb && R() < o.corymb * 1.8)
          for (let v = 0; v < 6; v++) {
            const e3 = spin(e2, R.range(0.3, 1.1), v * 2.4),
              w = mad(q, e3, 0.016 + 0.006 * (v % 2));
            F.seg(q, w, 0.0006, 0.0006, b.c1, 1, M_WOOD, s0 * 1.2, s0 * 1.2, 0.9);
            F.seg(
              w,
              mad(w, e3, 0.005),
              0.0034,
              0.0028,
              [0.21, 0.12, 0.085],
              R.range(0.8, 1.2),
              M_SEED,
              s0 * 1.2,
              s0 * 1.2,
              0.95,
            );
          }
        if (o.catkin && R() < o.catkin)
          F.seg(
            q,
            [q[0] + 0.004, q[1] - 0.03, q[2]],
            0.0022,
            0.0025,
            [0.2, 0.15, 0.1],
            1,
            M_SEED,
            s0 * 1.2,
            s0 * 1.2,
            0.9,
          );
        if (o.leaf && R() < o.leaf) dryLeaf(F, R, q, nv([R.g() * 0.5, -1, R.g() * 0.5]), R.range(0.03, 0.05), s0 * 1.2);
      }
    }
  }
  return F;
}
function dryLeaf(F, R, p, d, L, sw, flat = false) {
  const c = R() < 0.5 ? [0.3, 0.2, 0.11] : [0.24, 0.16, 0.1],
    k = R.range(0.8, 1.2);
  let [a] = perp(d);
  if (flat) a = nrm(-d[2], 0, d[0]);
  const w = L * 0.3;
  for (let s = -1; s <= 1; s++) {
    const m = mad(mad(p, d, L * 0.4), a, s * w * 0.7),
      b = mad(mad(p, d, L * (1 - 0.25 * Math.abs(s))), a, s * w * 0.3);
    if (flat) {
      m[1] += 0.004 * Math.abs(s) + 0.003;
      b[1] += 0.006;
    }
    F.seg(p, m, w * 0.3, w * 0.5, c, k, M_LEAF, sw, sw, 0.95);
    F.seg(m, b, w * 0.5, w * 0.15, c, k, M_LEAF, sw, sw, 0.95);
  }
}

export function sapling(R, h, o = {}) {
  const F = new Fibers(3000),
    M = new MeshB();
  const stems = o.stems ?? (R() < 0.6 ? 1 : R.int(2, 3)),
    bow = o.bow ?? 0;
  const pale = sstep(1.8, 3.5, h) * R.range(0.5, 1);
  const bark = mix3([0.17, 0.125, 0.105], [0.42, 0.39, 0.35], pale),
    twig = [0.17, 0.105, 0.095];
  const swf = (y) => 0.01 * Math.pow(Math.max(0, y), 1.4);
  const limb = (p, d, L, r, lvl, s0) => {
    const n = clamp(Math.round(L / (lvl ? 0.14 : 0.22)), 3, 14),
      P = [p],
      rr = [r];
    let q = p,
      dd = d,
      side = 1;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      side = -side;
      const g = lvl === 0 ? 0.12 - bow * t * 0.5 : lvl === 1 ? 0.06 - 0.22 * t : -0.25;
      dd = nv([dd[0] + R.g() * 0.08 + (lvl === 0 ? bow * 0.12 : 0), dd[1] + g + R.g() * 0.05, dd[2] + R.g() * 0.08]);
      const e = spin(dd, 0.07, side > 0 ? 0 : 3.1);
      q = mad(q, e, L / n);
      P.push(q);
      rr.push(Math.max(0.0008, r * (1 - 0.9 * t)));
    }
    let i0 = 0;
    if (r > 0.009) {
      let j = 0;
      while (j < n && rr[j] > 0.007) j++;
      if (j > 1) {
        tube(M, R, P.slice(0, j + 1), rr.slice(0, j + 1), {
          sides: 8,
          c: bark,
          kind: pale > 0.3 ? K_BIRCH : K_BARK,
          snow: 0,
        });
        i0 = j;
      }
    }
    F.begin(lvl === 0 ? 8 : lvl === 1 ? 3 : 1.2);
    for (let i = i0; i < n; i++) {
      const t = i / n;
      F.seg(
        P[i],
        P[i + 1],
        rr[i],
        rr[i + 1],
        lvl === 0 ? mix3(bark, twig, t) : mix3([0.16, 0.12, 0.1], twig, t),
        1,
        M_WOOD,
        swf(P[i][1]) * (lvl ? 1 : 0.5),
        swf(P[i + 1][1]) * (lvl ? 1 : 0.5),
      );
    }
    if (lvl < 2) {
      const kids = lvl ? Math.round(L * 6 + 1.5) : Math.round(L * 7 + 4);
      let az = R() * TAU;
      for (let k = 0; k < kids; k++) {
        const t0 = lvl ? 0.15 : (o.t0 ?? 0.22),
          t = t0 + (0.97 - t0) * ((k + R()) / kids);
        az += GOLDEN + R.g() * 0.5;
        const a = at(P, t),
          td = tan(P, t);
        let e = spin(td, R.range(0.6, 1.05) * (1.15 - 0.4 * t), az);
        e = nv([e[0], Math.max(e[1], -0.1) + 0.15, e[2]]);
        const prof = lvl
          ? 1 - 0.5 * t
          : Math.sin(Math.PI * clamp(0.25 + (0.75 * (t - t0)) / (1 - t0), 0, 1)) * 0.8 + 0.25;
        const l = (lvl ? L * R.range(0.35, 0.65) : 0.15 + h * R.range(0.26, 0.4)) * prof;
        if (l < 0.05) continue;
        limb(a, e, l, Math.max(0.0012, Math.min(rr[Math.floor(t * n)] * 0.6, 0.001 + l * 0.005)), lvl + 1, s0);
      }
    }
    if (lvl >= 1)
      for (let k = R.count(L * (5 + 6 / h) + 1); k > 0; k--) {
        const t = R.range(0.3, 1),
          a = at(P, t),
          td = tan(P, t),
          l = R.range(0.1, 0.28) * (0.7 + h * 0.15);
        const e = spin(td, R.range(0.4, 0.8), R() * TAU);
        const Q = curve(R, a, Math.atan2(e[2], e[0]), Math.acos(clamp(e[1], -1, 1)), l, 3, R.range(0.6, 1.6), {
          tw: R.g(),
        });
        F.line(Q, {
          r0: 0.0012,
          r1: 0.0006,
          c: twig,
          k: R.range(0.9, 1.2),
          mat: M_WOOD,
          s0: swf(a[1]),
          s1: swf(a[1]) * 1.3,
          sp: 1,
        });
        const tq = tan(Q, 1),
          sq = swf(a[1]) * 1.3;
        if (R() < 0.05)
          for (let v = 0; v < 3; v++)
            F.seg(
              Q[3],
              mad(Q[3], spin(tq, 0.6, v * 2.1), 0.032),
              0.0022,
              0.002,
              [0.28, 0.18, 0.1],
              1,
              M_SEED,
              sq,
              sq,
              0.95,
            );
        else if (R() < 0.4) {
          F.seg(Q[3], mad(Q[3], tq, 0.008), 0.002, 0.0006, [0.24, 0.15, 0.11], 1, M_WOOD, sq, sq);
          if (R() < 0.5) {
            const bq = Q[2],
              eb = spin(tan(Q, 0.6), 0.6, R() * TAU);
            F.seg(bq, mad(bq, eb, 0.008), 0.0019, 0.0006, [0.24, 0.15, 0.11], 1, M_WOOD, sq, sq);
          }
        }
        if (o.leaf && R() < o.leaf) dryLeaf(F, R, Q[3], nv([R.g() * 0.4, -1, R.g() * 0.4]), 0.045, swf(a[1]) * 1.3);
      }
  };
  for (let s = 0; s < stems; s++) {
    const L = h * (s ? R.range(0.55, 0.85) : 1),
      az = bow ? R.g() * 0.4 : R() * TAU;
    limb(
      [Math.cos(az) * 0.05 * s, -0.15, Math.sin(az) * 0.05 * s],
      dirAT(az, stems > 1 ? R.range(0.12, 0.3) : R.range(0.02, 0.12) + bow * 0.1),
      L + 0.15,
      0.004 + L * 0.0065,
      0,
      0,
    );
  }
  return { F, M };
}

export function juniper(R, h, o = {}) {
  const F = new Fibers(4000),
    sprawl = o.sprawl ?? 0,
    W = h * lerp(0.36, 0.8, sprawl);
  const green = [0.055, 0.085, 0.06],
    blue = [0.085, 0.115, 0.105],
    brown = [0.14, 0.1, 0.07];
  const N = makeNoise((R() * 1e6) | 0);
  const leaders = sprawl > 0.5 ? R.int(6, 8) : R.int(4, 6);
  const spray = (p, d, l, depth) => {
    const c = mix3(green, blue, R() * 0.8),
      k = R.range(0.8, 1.25) * (0.7 + 0.5 * depth);
    const b = mad(p, d, l),
      s = 0.004;
    F.seg(p, b, 0.011, 0.005, c, k * 0.8, M_NEEDLE, s, s, 0.9);
    const nn = 6;
    for (let i = 0; i < nn; i++) {
      const t = (i + R()) / nn,
        a = lerp3(p, b, t),
        e = spin(d, R.range(0.5, 1.0), i * 2.1 + R());
      F.seg(
        a,
        mad(a, e, l * R.range(0.3, 0.5) * (1 - 0.4 * t)),
        0.007,
        0.002,
        mix3(c, blue, t * 0.6),
        k * (0.9 + 0.3 * t),
        M_NEEDLE,
        s,
        s,
        0.85,
      );
    }
  };
  for (let L = 0; L < leaders; L++) {
    const az = L * GOLDEN + R(),
      tilt = L === 0 && sprawl < 0.5 ? 0.05 : lerp(R.range(0.12, 0.3), R.range(0.7, 1.2), sprawl);
    const len = h * (L === 0 ? 1.05 : R.range(0.55, 0.95)) * (1 + sprawl * 0.5);
    const P = curve(
      R,
      [Math.cos(az) * 0.05, -0.1, Math.sin(az) * 0.05],
      az,
      tilt,
      len,
      8,
      sprawl > 0.5 ? -0.5 : -0.25 + R.g() * 0.2,
      { tw: R.g() * 0.8 },
    );
    F.begin(5);
    F.line(P, { r0: 0.008 + h * 0.005, r1: 0.003, c: brown, k: 0.7, mat: M_WOOD, s1: 0.004 });
    const nb = Math.round(len * 20);
    for (let i = 0; i < nb; i++) {
      const t = 0.1 + 0.9 * (i / nb),
        a = at(P, t),
        d = tan(P, t);
      const prof = sprawl > 0.5 ? 0.8 : Math.sin(Math.PI * clamp(t * 0.85 + 0.15, 0, 1)) ** 0.7 * (1.1 - 0.5 * t);
      const ba = i * GOLDEN,
        lump = 0.65 + 0.7 * (N.simplex3(Math.cos(ba) + L, t * 3, Math.sin(ba)) * 0.5 + 0.5);
      if (lump < 0.78 && R() < 0.5) continue;
      const bl = Math.max(0.08, W * prof * lump * R.range(0.7, 1.2));
      let e = spin(d, R.range(0.6, 1.1), ba);
      e = nv([e[0], e[1] + 0.2, e[2]]);
      const Q = curve(R, a, Math.atan2(e[2], e[0]), Math.acos(clamp(e[1], -1, 1)), bl, 3, -0.6, { tw: 0.3 });
      F.begin(1);
      F.line(Q, { r0: 0.004, r1: 0.0015, c: brown, k: 0.7, mat: M_WOOD, s1: 0.004 });
      const ns = Math.max(3, Math.round(bl * 20));
      for (let j = 0; j < ns; j++) {
        const u = 0.2 + 0.8 * Math.sqrt(R()),
          q = at(Q, u),
          qd = tan(Q, u);
        let f = spin(qd, R.range(0.3, 0.9), R() * TAU);
        f = nv([f[0], f[1] + 0.35, f[2]]);
        spray(q, f, R.range(0.09, 0.16), u);
      }
      if (o.snow !== 0 && R() < 0.18 * (o.snow ?? 1) && t > 0.3) {
        const q = at(Q, 0.55),
          q2 = at(Q, 0.85),
          r = R.range(0.02, 0.04);
        F.seg(
          [q[0], q[1] + r * 0.6, q[2]],
          [q2[0], q2[1] + r * 0.5, q2[2]],
          r,
          r * 0.6,
          WHITE,
          1,
          M_SNOW,
          0.004,
          0.004,
          0.95,
        );
      }
    }
  }
  return F;
}

export function tube(M, R, P, rr, o = {}) {
  const sides = o.sides ?? 8,
    n = P.length,
    c = o.c || [0.15, 0.12, 0.1],
    kind = o.kind ?? K_BARK,
    rough = o.rough ?? 0.08,
    seed = R() * 100;
  let [a] = perp(nv(sub(P[1], P[0])));
  let v = 0;
  const base = M.n;
  const flat = o.flat ?? 1;
  for (let i = 0; i < n; i++) {
    const d = nv(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]));
    a = nv(mad(a, d, -dot(a, d)));
    const b = cross(d, a);
    if (i) v += Math.hypot(...sub(P[i], P[i - 1]));
    for (let s = 0; s <= sides; s++) {
      const an = ((s % sides) / sides) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const nn = [a[0] * ca + b[0] * sa, a[1] * ca + b[1] * sa, a[2] * ca + b[2] * sa];
      const w =
        1 +
        rough * (Math.sin(an * 3 + seed + v * 4) * 0.6 + Math.sin(an * 5 - v * 9 + seed) * 0.4) +
        (o.jag && (i === 0 || i === n - 1) ? 0 : 0);
      const r = rr[i] * w;
      let p = mad(P[i], nn, r);
      if (flat !== 1) p[1] = P[i][1] + (p[1] - P[i][1]) * flat;
      if (o.jag && i === 0)
        p = mad(p, d, -o.jag * rr[i] * (0.5 + 0.5 * Math.sin(an * 4 + seed * 3) * Math.sin(an * 7 + 1)));
      const ao = o.ao ? o.ao(p, nn) : lerp(0.6, 1, sat(nn[1] * 0.5 + 0.6));
      M.vert(p, nn, s / sides, v, c, ao, kind, o.snow ?? 0, rr[i]);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let s = 0; s < sides; s++) {
      const q = base + i * (sides + 1) + s,
        q2 = q + sides + 1;
      M.quad(q, q + 1, q2 + 1, q2);
    }
  if (o.cap) {
    const d = nv(sub(P[0], P[1])),
      ci = M.vert(mad(P[0], d, -rr[0] * 0.3), d, 0.5, 0, o.capC || [0.25, 0.19, 0.13], 0.7, K_BARK, 0, rr[0]);
    for (let s = 0; s < sides; s++) M.tri(ci, base + s + 1, base + s);
  }
}

export function mound(M, hf, ex, ez, res, o = {}) {
  const nx = Math.max(4, Math.round((res * ex) / Math.max(ex, ez))),
    nz = Math.max(4, Math.round((res * ez) / Math.max(ex, ez)));
  const H = new Float32Array((nx + 1) * (nz + 1)),
    dx = (2 * ex) / nx,
    dz = (2 * ez) / nz;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = -ex + i * dx,
        z = -ez + j * dz,
        e = Math.min(i, nx - i, j, nz - j);
      H[j * (nx + 1) + i] = e === 0 ? -0.06 : hf(x, z) - (o.sink ?? 0.015);
    }
  const base = M.n,
    g = (i, j) => H[clamp(j, 0, nz) * (nx + 1) + clamp(i, 0, nx)];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = -ex + i * dx,
        z = -ez + j * dz,
        h = g(i, j);
      const n = nrm((g(i - 1, j) - g(i + 1, j)) / (2 * dx), 1, (g(i, j - 1) - g(i, j + 1)) / (2 * dz));
      const cav = (g(i - 2, j) + g(i + 2, j) + g(i, j - 2) + g(i, j + 2)) / 4 - h;
      const ao = clamp((o.ao ? o.ao(x, z, h) : 1) - Math.max(0, cav) * 6, 0.4, 1);
      M.vert([x, h, z], n, x, z, o.c || WHITE, ao, o.kind ?? K_SNOW, o.mask ? o.mask(x, z, h, n) : 1, h);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      if (Math.max(g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1)) < -0.005) continue;
      const q = base + j * (nx + 1) + i;
      M.quad(q, q + nx + 1, q + nx + 2, q + 1);
    }
}

export function tussock(R, o = {}) {
  const M = new MeshB(),
    F = new Fibers(1500),
    N = makeNoise((R() * 1e6) | 0);
  const rad = o.r ?? R.range(0.2, 0.3),
    h = o.h ?? R.range(0.08, 0.15),
    el = R.range(1.1, 1.7);
  const lobes = [[0, 0, 1, 1]];
  for (let i = R.int(1, 3); i > 0; i--) {
    const a = R() * TAU;
    lobes.push([Math.cos(a) * rad * 0.7, Math.sin(a) * rad * 0.6, R.range(0.5, 0.8), R.range(0.4, 0.8)]);
  }
  const hf = (x, z) => {
    let s = 0;
    for (const [lx, lz, lr, lh] of lobes) {
      const q = Math.hypot((x - lx) / (rad * lr * el), (z - lz) / (rad * lr));
      const v = h * lh * (Math.exp(-q * q * 1.5) * 0.8 + 0.2 * Math.exp(-q * q * 0.4));
      s = Math.max(s, v) + 0.15 * Math.min(s, v);
    }
    return s * (1 + 0.6 * N.fbm2(x * 5, z * 5, 3)) + 0.012 * N.simplex2(x * 14, z * 14) * sat(s * 10);
  };
  const bare = o.bare ?? R.range(0, 0.6),
    side = R() * TAU;
  const mask = (x, z, y, n) =>
    sat(
      1.3 -
        bare * 1.6 * sstep(0.2, 0.9, (x * Math.cos(side) + z * Math.sin(side)) / rad + 0.5) * sstep(0.95, 0.6, n[1]) +
        N.simplex2(x * 9, z * 9) * 0.4,
    );
  const E = rad * 2.3;
  mound(M, hf, E * el, E, o.res ?? 26, {
    mask,
    c: [0.2, 0.16, 0.11],
    kind: K_THATCH,
    ao: (x, z, y) => 1 - 0.25 * sstep(h * 0.5, h, y) * (o.grass ?? 1),
  });
  const gk = o.grass ?? 1;
  if (gk > 0)
    grass(R, o.kind || 'sedge', {
      F,
      ground: (x, z) => Math.max(0, hf(x, z) - 0.02),
      h: o.gh ?? R.range(0.35, 0.55),
      spread: rad * 0.75,
      dens: gk * R.range(1.1, 1.6),
      arch: 0.8,
      pi: o.pi,
    });
  return { F, M };
}

export function branch(R, o = {}) {
  const M = new MeshB(),
    F = new Fibers(800),
    N = makeNoise((R() * 1e6) | 0);
  const L = o.L ?? R.range(1.2, 2.4),
    r0 = o.r ?? L * R.range(0.014, 0.024),
    birch = o.birch ?? R() < 0.5;
  const c = birch
    ? [0.32, 0.3, 0.27]
    : R.pick([
        [0.17, 0.15, 0.13],
        [0.14, 0.115, 0.1],
        [0.22, 0.2, 0.18],
      ]);
  const kind = birch ? K_BIRCH : K_BARK,
    segsW = [];
  const arch = o.arch ?? R.range(0.01, 0.05) * L * (R() < 0.2 ? 1.8 : 0.7),
    pk = R.range(0.2, 0.7);
  const n = 14,
    P = [],
    rr = [];
  let az = 0,
    x = -L / 2,
    z = 0,
    da = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      lift = t < pk ? Math.sin((t / pk) * 1.5708) : Math.cos(((t - pk) / (1 - pk)) * 1.5708);
    const r = r0 * (1 - 0.75 * t);
    P.push([
      x,
      -r * 0.9 +
        (arch + r * 0.9) * Math.max(0, lift) * (0.4 + 0.6 * sstep(0, 0.15, t) + (o.prop ? 0 : 0)) -
        (t > 0.9 ? r : 0),
      z,
    ]);
    rr.push(r);
    da = da * 0.6 + R.g() * 0.16;
    if (R() < 0.15) da += R.g() * 0.3;
    az = az * 0.85 + da;
    x += (Math.cos(az) * L) / n;
    z += (Math.sin(az) * L) / n;
  }
  const zc = P[n >> 1][2];
  for (const p of P) p[2] -= zc;
  const aoF = (p, nn) => lerp(0.55, 1, sat(p[1] / 0.08 + 0.3 + nn[1] * 0.3));
  tube(M, R, P, rr, { sides: 10, c, kind, rough: 0.12, jag: 1.2, cap: true, snow: 0.5, ao: aoF });
  segsW.push([P, rr]);
  const kids = R.int(3, 6);
  let side = R() < 0.5 ? 1 : -1;
  for (let k = 0; k < kids; k++) {
    const t = R.range(0.2, 0.85),
      a = at(P, t),
      d = tan(P, t);
    side = -side;
    const stub = R() < 0.3,
      l = stub ? R.range(0.06, 0.18) : L * R.range(0.2, 0.45) * (1.1 - t * 0.6),
      r = r0 * (1 - 0.75 * t) * R.range(0.4, 0.65);
    let ba = Math.atan2(d[2], d[0]) + side * R.range(0.45, 1.0),
      up = R() < 0.25 ? R.range(0.25, 0.6) : R.range(-0.1, 0.2);
    const Q = [a],
      qr = [r];
    let q = a;
    const m = stub ? 3 : 7;
    for (let i = 1; i <= m; i++) {
      ba += R.g() * 0.15;
      up -= stub ? 0 : (0.12 / m) * 2;
      const st = l / m;
      q = [q[0] + Math.cos(ba) * st, Math.max(-r, q[1] + up * st), q[2] + Math.sin(ba) * st];
      Q.push(q);
      qr.push(r * (1 - ((stub ? 0.2 : 0.8) * i) / m));
    }
    if (r > 0.007) {
      tube(M, R, Q, qr, {
        sides: 6,
        c: birch ? mix3(c, [0.16, 0.13, 0.11], 0.6) : c,
        kind: K_BARK,
        rough: 0.1,
        snow: 0.4,
        ao: aoF,
      });
      segsW.push([Q, qr]);
    } else {
      F.begin(3);
      F.line(Q, { r0: r, r1: qr[m], c: [0.15, 0.12, 0.1], mat: M_WOOD });
    }
    if (!stub)
      for (let j = 0; j < 3; j++) {
        const u = R.range(0.3, 1),
          b = at(Q, u),
          td = tan(Q, u),
          e = spin(td, R.range(0.4, 0.9), R() * TAU);
        const T = curve(
          R,
          b,
          Math.atan2(e[2], e[0]),
          clamp(Math.acos(clamp(e[1], -1, 1)), 1.1, 1.8),
          l * R.range(0.2, 0.4),
          4,
          0.5,
          { tw: 1, lift: -0.01 },
        );
        F.begin(1);
        F.line(T, { r0: 0.003, r1: 0.001, c: [0.15, 0.115, 0.1], k: R.range(0.8, 1.2), mat: M_WOOD });
        const T2 = curve(R, T[2], Math.atan2(e[2], e[0]) + R.g(), 1.3, l * 0.15, 2, 0.3, { lift: -0.01 });
        F.line(T2, { r0: 0.0016, r1: 0.0008, c: [0.15, 0.115, 0.1], mat: M_WOOD });
      }
  }
  const load = o.snow ?? R.range(0.5, 1);
  const caps = [];
  for (const [Q, qr] of segsW)
    for (let i = 0; i < Q.length - 1; i++) {
      if (qr[i] < 0.012) continue;
      const a = Q[i],
        b = Q[i + 1],
        w = N.simplex2(a[0] * 2.2 + 7, a[2] * 2.2) + (load - 0.6);
      if (w < -0.15) continue;
      caps.push([a, b, qr[i], qr[i + 1], 0.5 + 0.5 * sat(w * 2.5)]);
    }
  caps.forEach(([a, b, ra, rb, w], i) =>
    snowCap(M, a, b, ra, rb, w * load, N, caps[i - 1]?.[1] !== a, caps[i + 1]?.[0] !== b),
  );
  let ex = 0,
    ez = 0;
  for (const [Q] of segsW)
    for (const p of Q) {
      ex = Math.max(ex, Math.abs(p[0]));
      ez = Math.max(ez, Math.abs(p[2]));
    }
  const near = [];
  for (const [Q, qr] of segsW)
    for (let i = 0; i < Q.length - 1; i++) if (Q[i][1] < qr[i] * 3 + 0.04) near.push([Q[i], Q[i + 1], qr[i]]);
  const hf = (px, pz) => {
    let s = 0;
    for (const [a, b, r] of near) {
      const dx = b[0] - a[0],
        dz = b[2] - a[2],
        t = sat(((px - a[0]) * dx + (pz - a[2]) * dz) / (dx * dx + dz * dz + 1e-9));
      const d = Math.hypot(px - a[0] - dx * t, pz - a[2] - dz * t),
        w = r * 1.8 + 0.03;
      if (d < w * 2.5) s = Math.max(s, (r * 0.8 + 0.018) * Math.exp(-(d * d) / (w * w)));
    }
    return s * (0.6 + 0.6 * (N.simplex2(px * 3, pz * 3) * 0.5 + 0.5)) * 1.2;
  };
  mound(M, hf, ex + 0.3, ez + 0.3, 40, { sink: 0.012 });
  return { F, M };
}

function snowCap(M, a, b, ra, rb, w, N, e0, e1) {
  const d = sub(b, a),
    L = Math.hypot(...d);
  if (L < 1e-4) return;
  const t = nv(d);
  if (Math.abs(t[1]) > 0.6) return;
  const s = nrm(-t[2], 0, t[0]),
    u = cross(s, t);
  const up = u[1] < 0 ? u.map((v) => -v) : u;
  const base = M.n,
    K = 6,
    S = 3;
  for (let i = 0; i <= S; i++) {
    const f = lerp(e0 ? -0.1 : -0.04, e1 ? 1.1 : 1.04, i / S),
      p = lerp3(a, b, f),
      r = lerp(ra, rb, sat(f));
    const lump = 0.8 + 0.4 * N.simplex2(p[0] * 5, p[2] * 5 + p[1] * 3),
      end = (i === 0 && e0) || (i === S && e1) ? 0.15 : 1;
    const hh = r * (0.4 + 0.7 * w) * lump * end,
      ww = r * (0.85 + 0.3 * w) * (0.5 + 0.5 * end);
    for (let k = 0; k <= K; k++) {
      const an = lerp(-1.9, 1.9, k / K),
        cx = Math.sin(an),
        cy = Math.cos(an);
      const q = add(mad(p, s, cx * ww), [
        up[0] * (r * 0.55 + cy * hh),
        up[1] * (r * 0.55 + cy * hh),
        up[2] * (r * 0.55 + cy * hh),
      ]);
      const vi = M.vert(
        q,
        nv(add([s[0] * cx, 0, s[2] * cx], [up[0] * cy, up[1] * cy + 0.3, up[2] * cy])),
        f,
        k / K,
        WHITE,
        1,
        K_SNOW,
        1,
        1,
      );
      M.v[vi * 16 + 15] = 1;
    }
  }
  for (let i = 0; i < S; i++)
    for (let k = 0; k < K; k++) {
      const q = base + i * (K + 1) + k;
      M.quad(q, q + 1, q + K + 2, q + K + 1);
    }
}

export function litter(R, o = {}) {
  const F = new Fibers(600),
    rad = o.r ?? 0.7,
    n = o.n ?? 60;
  const knots = [0, 1, 2].map(() => [R.g() * rad * 0.5, R.g() * rad * 0.3]);
  for (let i = 0; i < n; i++) {
    const kn = R.pick(knots),
      x = kn[0] + R.g() * rad * 0.35,
      z = kn[1] + R.g() * rad * 0.22,
      a = R() * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      q = R(),
      v = R.range(0.7, 1.3);
    F.begin(1);
    if (q < 0.4) {
      const l = R.logn(0.07, 0.6, 0.02, 0.3),
        r = R.range(0.0012, 0.003),
        col = [0.15, 0.115, 0.095];
      const m = [x + c * l * 0.5 - s * l * 0.06, r + R() * 0.006, z + s * l * 0.5 + c * l * 0.06],
        b = [x + c * l, R() < 0.3 ? -0.004 : r + R() * 0.01, z + s * l];
      F.seg([x, -0.001, z], m, r, r * 0.85, col, v, M_WOOD, 0);
      F.seg(m, b, r * 0.85, r * 0.6, col, v, M_WOOD, 0);
      if (l > 0.1)
        F.seg(
          m,
          [m[0] + Math.cos(a + 0.7) * l * 0.35, 0.004, m[2] + Math.sin(a + 0.7) * l * 0.35],
          r * 0.6,
          r * 0.3,
          col,
          v,
          M_WOOD,
          0,
        );
    } else if (q < 0.55) {
      const l = R.range(0.012, 0.02),
        r = R.range(0.0022, 0.0032),
        col = [0.22, 0.16, 0.1];
      F.seg([x, 0, z], [x + c * l, r * 0.7, z + s * l], r * 0.6, r, col, v, M_SEED, 0);
      F.seg(
        [x + c * l, r * 0.7, z + s * l],
        [x + (c - s * 0.4) * l * 2, r * 0.3, z + (s + c * 0.4) * l * 2],
        r,
        r * 0.5,
        col,
        v,
        M_SEED,
        0,
      );
    } else if (q < 0.85) {
      for (let k = 0; k < 6; k++) {
        const ox = x + R.g() * 0.06,
          oz = z + R.g() * 0.06,
          b = R() * TAU;
        F.seg(
          [ox, 0.001, oz],
          [ox + Math.cos(b) * 0.005, 0.0015, oz + Math.sin(b) * 0.005],
          0.0022,
          0.0014,
          [0.32, 0.23, 0.14],
          v * R.range(0.8, 1.2),
          M_SEED,
          0,
          0,
          0.9,
        );
      }
    } else if (q < 0.93) {
      const w = R.logn(0.02, 0.5, 0.01, 0.05),
        col = R() < 0.6 ? [0.5, 0.46, 0.4] : [0.36, 0.26, 0.19];
      for (let k = -1; k <= 1; k++)
        F.seg(
          [x - (c * w) / 2 - s * k * 0.005, 0.004 + (1 - Math.abs(k)) * 0.004, z - (s * w) / 2 + c * k * 0.005],
          [x + (c * w) / 2 - s * k * 0.005, 0.006, z + (s * w) / 2 + c * k * 0.005],
          0.003,
          0.0025,
          col,
          v,
          M_LEAF,
          0,
        );
    } else dryLeaf(F, R, [x, 0.002, z], [c, 0, s], R.range(0.03, 0.055), 0, true);
  }
  return F;
}

export function twigs(R, seed, o = {}) {
  const F = new Fibers(300);
  legacy(F, seed, (A) => A.fallen(o.scale ?? 1.6, o.hmax ?? 0.25, o.min ?? 0.3, o.max ?? 1.4), { snow: 0 }, 1.1, 1.5);
  let cx = 0,
    cz = 0;
  for (let i = 0; i < F.n; i++) {
    cx += F.d[i * RW];
    cz += F.d[i * RW + 2];
  }
  cx /= F.n || 1;
  cz /= F.n || 1;
  for (let i = 0; i < F.n; i++) {
    const q = i * RW;
    F.d[q] -= cx;
    F.d[q + 4] -= cx;
    F.d[q + 2] -= cz;
    F.d[q + 6] -= cz;
  }
  return F;
}
export function legacyWoody(seed, type, h) {
  const F = new Fibers(800);
  legacy(F, seed, (A) => A.woody(type, 1.1, 9, h), { snow: 0 }, 1.1, 1.3);
  return F;
}
export function matGrass(seed) {
  const F = new Fibers(300);
  legacy(F, seed, (A) => A.mat(A.genome(2), 1), { snow: 0, lean: 1 }, 0.85, 1.3);
  return F;
}

export function weed(R, o = {}) {
  const F = new Fibers(600),
    H = o.h ?? 0.35,
    n = o.n ?? 3,
    rk = o.rk ?? 1,
    lean = o.lean ?? 0.15;
  const c0 = o.c || [0.4, 0.34, 0.26],
    ch = o.ch || [0.32, 0.26, 0.2];
  const head = (p, d, s, sw, k) => {
    const m = o.fine ? R.int(1, 2) : R.int(1, 3);
    for (let i = 0; i < m; i++) {
      const e = spin(d, R.range(0.2, 1.1), i * GOLDEN + R()),
        q = mad(p, e, R.range(0.006, 0.016) * s),
        r = R.range(0.0024, 0.004) * s * rk;
      F.seg(p, q, 0.0008 * rk, 0.0007 * rk, c0, k, M_GRASS, sw, sw);
      F.seg(q, mad(q, e, r * 1.2), r, r * 0.8, ch, k * R.range(0.85, 1.25), M_SEED, sw, sw, 0.9);
    }
  };
  const az0 = R.g() * 0.3;
  for (let s = 0; s < n; s++) {
    const L = H * (s ? R.range(0.55, 0.95) : 1.05),
      k = R.range(0.85, 1.15),
      sw = 0.03 * L,
      sc = clamp(L / 0.4, 0.7, 1.4);
    const az = az0 + R.g() * (o.fan ?? 0.9),
      th = lean + R.range(0, 0.25) * (s ? 1.3 : 0.6);
    const P = curve(
      R,
      [R.g() * 0.05 * sc, -0.04, R.g() * 0.05 * sc],
      az,
      th,
      L,
      6,
      R.range(0.0, 0.45) + (o.bow || 0) * R.range(0.5, 1.2),
      { tw: R.g() * 0.6, kink: R() < (o.kink ?? 0.2) ? 0.6 : 0, kinkA: 0.8 },
    );
    F.begin(3);
    F.line(P, {
      r0: 0.0026 * rk * sc,
      r1: 0.0011 * rk * sc,
      c: mix3(c0, PAL.russet, 0.5),
      c1: c0,
      k,
      mat: M_GRASS,
      s1: sw,
    });
    head(P[6], tan(P, 1), sc, sw, k);
    const nb = o.fine ? R.int(2, 4) : R.int(3, 6);
    for (let j = 0; j < nb; j++) {
      const t = 0.4 + (0.5 * (j + R())) / nb,
        a = at(P, t),
        d = tan(P, t),
        e = spin(d, R.range(0.45, 0.95), j * GOLDEN + R() * 0.8);
      const l = L * (0.42 - 0.28 * t) * R.range(0.7, 1.3),
        s0 = sw * t ** 1.5;
      const Q = curve(R, a, Math.atan2(e[2], e[0]), Math.acos(clamp(e[1], -1, 1)), l, 3, -R.range(0.1, 0.6), {
        tw: R.g() * 0.5,
      });
      F.line(Q, { r0: 0.0013 * rk * sc, r1: 0.0008 * rk * sc, c: c0, k, mat: M_GRASS, s0, s1: s0 + 0.004 });
      head(Q[3], tan(Q, 1), sc * 0.85, s0 + 0.004, k);
      if (R() < 0.6) {
        const b = at(Q, 0.6),
          e2 = spin(tan(Q, 0.6), 0.7, R() * TAU),
          q = mad(b, e2, l * 0.4);
        F.seg(b, q, 0.0009 * rk, 0.0007 * rk, c0, k, M_GRASS, s0, s0);
        head(q, e2, sc * 0.7, s0, k);
      }
    }
    for (let j = o.fine ? 0 : R.int(0, 2); j > 0; j--) {
      const t = R.range(0.15, 0.5),
        Q = curve(R, at(P, t), R() * TAU, 1.0, 0.07 * sc, 3, 1.1);
      F.line(Q, { r0: 0.005 * sc, r1: 0.0015, c: PAL.russet, k, mat: M_LEAF, s0: sw * t, s1: sw * t, op: 0.85 });
    }
  }
  for (let i = o.blades ?? 5; i > 0; i--) {
    const Q = curve(
      R,
      [R.g() * 0.04, -0.03, R.g() * 0.04],
      az0 + R.g() * 1.5,
      R.range(0.2, 0.7),
      H * R.range(0.3, 0.6),
      4,
      R.range(0.5, 1.3),
    );
    F.begin(1);
    F.line(Q, { r0: 0.0022 * rk, r1: 0.0006, c: PAL.straw, k: R.range(0.85, 1.1), mat: M_GRASS, s1: 0.01 });
  }
  return F;
}

export function sparse(R, o = {}) {
  const F = new Fibers(500),
    H = o.h ?? 0.5,
    n = o.n ?? 8,
    sp = o.spread ?? 0.15;
  const pal = [PAL.straw, PAL.fawn, PAL.bleach, PAL.ochre, PAL.straw, PAL.grey];
  const knots = [
    [0, 0],
    [R.g() * sp, R.g() * sp],
    [R.g() * sp * 1.2, R.g() * sp],
  ];
  const face = R.g() * 0.5;
  for (let i = 0; i < n; i++) {
    const K = knots[i === 0 ? 0 : (R() * R() * 3) | 0],
      x = K[0] + R.g() * sp * 0.45,
      z = K[1] + R.g() * sp * 0.45;
    const culm = i === 0 || R() < (o.culms ?? 0.5);
    const L = H * (i === 0 ? 1.05 : culm ? R.range(0.6, 1.05) : R.range(0.3, 0.8));
    const az = R() < 0.55 ? face + R.g() * 1.0 : R() * TAU,
      u = i === 0 ? 0.9 : R();
    let th = R.range(0.02, 0.3),
      dr = R.range(0.05, 0.5),
      kink = 0,
      len = L;
    if (u < 0.2) {
      th = R.range(0.15, 0.4);
      dr = R.range(0.9, 1.7);
      len *= 1.15;
    } else if (u < 0.42) {
      kink = R.range(0.45, 0.8);
    } else if (u < 0.5 && !culm) {
      th = R.range(0.5, 0.8);
      dr = R.range(0.3, 0.8);
    }
    const P = curve(R, [x, -0.03, z], az, th, len, 8, dr, { kink, kinkA: R.range(0.5, 1.2), tw: R.g() * 0.7 });
    const c = R.pick(pal),
      k = R.range(0.85, 1.2),
      r = culm ? R.range(0.0013, 0.0018) : R.range(0.0014, 0.002),
      sw = Math.min(0.04, 0.05 * L);
    F.begin(culm ? 1.5 : 1);
    F.line(P, {
      r0: r,
      r1: r * (culm ? 0.65 : 0.35),
      c: mix3(c, PAL.rot, 0.2),
      c1: c,
      k,
      k0: 0.85,
      k1: 1.1,
      mat: M_GRASS,
      s1: sw,
    });
    if (!culm) continue;
    const p = P[8],
      d = tan(P, 1),
      q = R();
    if (q < 0.35)
      spike(F, R, p, d, clamp(L * 0.1, 0.025, 0.07), R.range(0.0022, 0.0032), mix3(c, PAL.rot, R.range(0.05, 0.3)), sw);
    else if (q < 0.7)
      plume(F, R, p, d, clamp(L * 0.16, 0.05, 0.13), {
        c: mix3(PAL.plume, c, 0.5),
        sw,
        open: R.range(0.2, 0.4),
        flag: 0.4,
        n: 14,
        wid: 0.0015,
        op: 0.7,
        keep: 0.85,
        nod: R.range(0.4, 1.2),
        reach: 0.8,
      });
    else if (q < 0.85) panicle(F, R, p, d, clamp(L * 0.2, 0.06, 0.14), { c: mix3(PAL.bleach, c, 0.5), sw, n: 8 });
    if (R() < 0.4) {
      const t = R.range(0.3, 0.6),
        Q = curve(R, at(P, t), R() * TAU, R.range(0.4, 0.9), L * R.range(0.2, 0.35), 4, R.range(0.6, 1.6));
      F.line(Q, { r0: 0.0015, r1: 0.0005, c, k, mat: M_GRASS, s0: sw * t, s1: sw * t + 0.005 });
    }
  }
  return F;
}
