import {
  TAU,
  GOLDEN,
  clamp,
  sat,
  lerp,
  mix3,
  nrm,
  add,
  sub,
  mad,
  cross,
  nv,
  lerp3,
  perp,
  spin,
  dirAT,
  M_GRASS,
  M_WOOD,
  M_SNOW,
  M_SEED,
  M_NEEDLE,
  M_FLUFF,
  M_LEAF,
  M_FINE,
  Fibers,
  RW,
} from './util.js';
import { curve, at, tan, plume } from './grow.js';

const STRAW = [
  [0.36, 0.26, 0.13],
  [0.33, 0.25, 0.14],
  [0.39, 0.29, 0.16],
  [0.32, 0.23, 0.12],
  [0.35, 0.27, 0.16],
];
const NODE = [0.16, 0.11, 0.07],
  BASE = [0.22, 0.16, 0.1],
  RUST = [0.3, 0.2, 0.12],
  FROST = [0.86, 0.89, 0.93],
  HEAD = [0.22, 0.15, 0.09],
  TIP = [0.4, 0.31, 0.19],
  GOLD = [0.3, 0.2, 0.1],
  FORB = [0.16, 0.105, 0.075],
  CAPS = [0.2, 0.115, 0.075];

function spikelet(F, R, p, d, L, r, c, k, sw, awn = 0, mat = M_FINE) {
  const m = mad(p, d, L * 0.4),
    b = mad(p, d, L);
  F.seg(p, m, r * 0.45, r, c, k * 0.92, mat, sw, sw, 0.95);
  F.seg(m, b, r, r * 0.3, c, k * 1.08, mat, sw, sw, 0.95);
  if (awn > 0)
    F.seg(
      b,
      mad(b, nv(add(d, [R.g() * 0.2, R.g() * 0.2, R.g() * 0.2])), awn),
      0.00045,
      0.0002,
      c,
      k * 1.1,
      M_FLUFF,
      sw,
      sw,
      0.7,
    );
}
function axis(R, p, d, L, n, nod, flag = 0) {
  const Q = [p];
  let q = p,
    dd = d;
  for (let i = 0; i < n; i++) {
    dd = nv([dd[0] + flag * 0.2, dd[1] - nod * 0.25, dd[2] + R.g() * 0.03]);
    q = mad(q, dd, L / n);
    Q.push(q);
  }
  return Q;
}

export function head(F, R, kind, p, d, L, c, sw, o = {}) {
  const loss = o.loss ?? R.range(0.05, 0.4),
    k0 = o.k ?? 1,
    sc = o.sc ?? 1;
  if (kind === 'spike') {
    const Q = axis(R, p, d, L, 4, o.nod ?? 0.3, 0.1);
    F.line(Q, { r0: 0.0008 * sc, r1: 0.0004 * sc, c, k: k0 * 0.85, mat: M_FINE, s0: sw, s1: sw });
    const n = clamp(Math.round(L / (0.009 * sc)), 5, 14),
      ph = R() * TAU;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.3) / n;
      if (R() < loss * (0.4 + u)) continue;
      const t = tan(Q, u),
        e = spin(t, R.range(0.18, 0.38), ph + (i % 2) * Math.PI + R.g() * 0.3),
        prof = 1 - 0.45 * u * u;
      spikelet(
        F,
        R,
        at(Q, u),
        e,
        0.016 * sc * prof * R.range(0.85, 1.15),
        0.0021 * sc * prof,
        mix3(c, RUST, R() * 0.35),
        k0 * R.range(0.85, 1.15),
        sw,
        R() < 0.7 ? 0.008 * sc * R.range(0.6, 1.4) : 0,
      );
    }
  } else if (kind === 'narrow') {
    const Q = axis(R, p, d, L, 4, o.nod ?? 0.4, 0.2);
    F.line(Q, { r0: 0.0007 * sc, r1: 0.00035 * sc, c, k: k0 * 0.9, mat: M_FINE, s0: sw, s1: sw });
    const n = clamp(Math.round(L / (0.012 * sc)), 5, 12);
    for (let i = 0; i < n; i++) {
      const u = (i / n) * 0.92,
        t = tan(Q, u),
        a = at(Q, u),
        e = spin(t, R.range(0.12, 0.3) * (1.2 - u * 0.6), i * GOLDEN);
      const l = L * (0.32 - 0.2 * u) * R.range(0.7, 1.2),
        b = mad(a, e, l);
      F.seg(a, b, 0.0005 * sc, 0.00035 * sc, c, k0 * 0.9, M_FINE, sw, sw, 0.9);
      for (let j = 0; j < 3; j++) {
        if (R() < loss) continue;
        const q = lerp3(a, b, 0.45 + j * 0.27),
          e2 = spin(e, R.range(0.1, 0.35), R() * TAU);
        spikelet(
          F,
          R,
          q,
          e2,
          0.011 * sc,
          0.0017 * sc,
          mix3(c, HEAD, R()),
          k0 * R.range(0.88, 1.15),
          sw,
          R() < 0.4 ? 0.012 * sc * R.range(0.6, 1.3) : 0,
          M_FINE,
        );
      }
    }
  } else if (kind === 'comb') {
    const Q = axis(R, p, d, L, 3, o.nod ?? 0.15, 0.05),
      cc = mix3(c, GOLD, 0.6);
    F.line(Q, { r0: 0.0009 * sc, r1: 0.0004 * sc, c: cc, k: k0 * 0.8, mat: M_FINE, s0: sw, s1: sw });
    const n = clamp(Math.round(L / (0.0026 * sc)), 10, 20),
      ph = R() * TAU;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      if (R() < loss * 0.5 * (0.3 + u)) continue;
      const t = tan(Q, u),
        prof = (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.2 + u * 0.95))) * (1 - 0.3 * u);
      const e = spin(t, R.range(0.85, 1.1) - 0.35 * u, ph + (i % 2) * Math.PI + R.g() * 0.18),
        a = at(Q, u),
        l = 0.0095 * sc * prof * R.range(0.9, 1.1);
      const b = mad(a, e, l),
        kk = k0 * R.range(0.85, 1.15) * (i % 2 ? 0.9 : 1.08);
      F.seg(a, b, 0.0012 * sc, 0.0017 * sc * prof, mix3(cc, RUST, R() * 0.3), kk * 0.9, M_FINE, sw, sw, 1);
      F.seg(
        b,
        mad(b, nv(add(e, [t[0] * 0.6, t[1] * 0.6, t[2] * 0.6])), l * 0.7),
        0.0013 * sc,
        0.0003,
        mix3(cc, TIP, 0.4),
        kk * 1.2,
        M_FINE,
        sw,
        sw,
        0.95,
      );
    }
  } else if (kind === 'awn') {
    const Q = axis(R, p, d, L, 3, o.nod ?? 0.5, 0.3),
      n = o.n ?? R.int(5, 8),
      al = o.awn ?? 0.12;
    F.line(Q, { r0: 0.0006 * sc, r1: 0.0003 * sc, c, k: k0, mat: M_FINE, s0: sw, s1: sw });
    for (let i = 0; i < n; i++) {
      if (R() < loss * 0.6) continue;
      const u = (i + R() * 0.7) / n,
        t = tan(Q, u),
        a = at(Q, u),
        e = spin(t, R.range(0.1, 0.4), i * GOLDEN);
      const b = mad(a, e, L * R.range(0.15, 0.35)),
        s2 = mad(b, e, 0.013 * sc),
        kk = k0 * R.range(0.85, 1.1);
      F.seg(a, b, 0.0004 * sc, 0.00035 * sc, c, kk, M_FINE, sw, sw, 0.9);
      F.seg(b, s2, 0.0007 * sc, 0.0011 * sc, mix3(c, RUST, 0.4), kk * 0.85, M_FINE, sw, sw, 1);
      const A = curve(
        R,
        s2,
        Math.atan2(e[2] + R.g() * 0.2, e[0] + 0.3),
        Math.acos(clamp(e[1], -1, 1)),
        al * R.range(0.7, 1.2),
        4,
        R.range(0.5, 1.3),
        { tw: R.g() * 0.8, kink: R() < 0.4 ? 0.3 : 0, kinkA: 0.35 },
      );
      F.line(A, {
        r0: 0.0007 * sc,
        r1: 0.0004 * sc,
        c: mix3(c, TIP, 0.4),
        k: kk * 1.1,
        mat: M_FINE,
        s0: sw,
        s1: sw * 1.2,
        op: 0.85,
        sp: 1,
      });
    }
  } else if (kind === 'open') {
    const Q = axis(R, p, d, L, 4, o.nod ?? 0.9, 0.3);
    F.line(Q, { r0: 0.0008 * sc, r1: 0.00035 * sc, c, k: k0 * 0.9, mat: M_FINE, s0: sw, s1: sw });
    const W = 5;
    for (let w = 0; w < W; w++) {
      const u = (w / W) * 0.85,
        t = tan(Q, u),
        a = at(Q, u),
        nb = w < 2 ? 3 : 2;
      for (let i = 0; i < nb; i++) {
        const e = spin(t, R.range(0.5, 1.0), (i * TAU) / nb + w + R.g() * 0.4),
          l = L * (0.5 - 0.35 * u) * R.range(0.7, 1.2);
        const m = mad(a, e, l * 0.55),
          b = mad(m, nv([e[0], e[1] - 0.9, e[2]]), l * 0.5);
        F.seg(a, m, 0.00055 * sc, 0.00045 * sc, c, k0 * 0.9, M_FINE, sw, sw, 0.85);
        F.seg(m, b, 0.00045 * sc, 0.00035 * sc, c, k0 * 0.95, M_FINE, sw, sw, 0.85);
        if (R() > loss)
          spikelet(
            F,
            R,
            b,
            nv([e[0] * 0.4, -1, e[2] * 0.4]),
            0.014 * sc,
            0.0022 * sc,
            mix3(c, HEAD, R()),
            k0 * R.range(0.9, 1.15),
            sw,
            0.006 * sc,
          );
        if (w < 3 && R() > loss) {
          const q = mad(m, nv([e[0] + R.g() * 0.6, e[1] - 0.4, e[2] + R.g() * 0.6]), l * 0.35);
          F.seg(m, q, 0.0004 * sc, 0.0003 * sc, c, k0, M_FINE, sw, sw, 0.8);
          spikelet(F, R, q, [e[0] * 0.3, -0.95, e[2] * 0.3], 0.012 * sc, 0.002 * sc, c, k0, sw);
        }
      }
    }
  } else if (kind === 'umbel') {
    const n = R.int(6, 10),
      cc = mix3(c, RUST, 0.35),
      R0 = L * 0.4;
    for (let i = 0; i < n; i++) {
      const e = spin(d, R.range(0.25, 1.0), i * GOLDEN),
        l = R0 * R.range(0.75, 1.1),
        m = mad(p, e, l * 0.6),
        e2 = nv(add(e, [d[0] * 0.6, d[1] * 0.6, d[2] * 0.6])),
        b = mad(m, e2, l * 0.45);
      F.seg(p, m, 0.0008 * sc, 0.0006 * sc, cc, k0 * 0.9, M_FINE, sw, sw, 1);
      F.seg(m, b, 0.0006 * sc, 0.0005 * sc, cc, k0, M_FINE, sw, sw, 1);
      for (let j = 0; j < 3; j++) {
        if (R() < loss) continue;
        const e3 = spin(e2, R.range(0.3, 0.9), j * 2.1 + R());
        spikelet(F, R, b, e3, 0.008 * sc, 0.0024 * sc, mix3(cc, NODE, R() * 0.3), k0 * R.range(0.85, 1.15), sw);
      }
    }
  } else if (kind === 'pods') {
    const Q = axis(R, p, d, L, 4, o.nod ?? 0.5, 0.1),
      cc = mix3(c, RUST, 0.35);
    F.line(Q, { r0: 0.001 * sc, r1: 0.0005 * sc, c: cc, k: k0 * 0.9, mat: M_FINE, s0: sw, s1: sw });
    const n = clamp(Math.round(L / (0.011 * sc)), 4, 10);
    for (let i = 0; i < n; i++) {
      if (R() < loss) continue;
      const u = i / n,
        t = tan(Q, u),
        a = at(Q, u),
        e = spin(t, R.range(0.5, 1.0), i * GOLDEN),
        b = mad(a, e, 0.008 * sc);
      F.seg(a, b, 0.0006 * sc, 0.0005 * sc, cc, k0, M_FINE, sw, sw, 1);
      spikelet(
        F,
        R,
        b,
        nv(add(e, t)),
        0.011 * sc * (1 - 0.3 * u),
        0.0032 * sc,
        mix3(cc, NODE, R() * 0.4),
        k0 * R.range(0.85, 1.15),
        sw,
      );
    }
  } else {
    plume(F, R, p, d, L, {
      c: mix3(c, HEAD, 0.6),
      sw,
      open: R.range(0.25, 0.45),
      flag: R.range(0.3, 0.7),
      n: 18,
      wid: 0.0024 * sc,
      op: 0.9,
      keep: 1 - loss,
      nod: o.nod ?? R.range(0.4, 1.2),
      reach: 1.0,
    });
  }
}

function rime(F, R, P, t0, t1, n, r, sw, s = 1) {
  for (let i = 0; i < n; i++) {
    const t = R.range(t0, t1),
      p = at(P, t),
      d = tan(P, t);
    let e = spin(d, R.range(0.9, 1.5), R() * TAU);
    if (e[1] < -0.2) e = [e[0], -e[1], e[2]];
    const a = mad(p, e, r * 0.6),
      l = R.range(0.003, 0.008) * s;
    F.seg(a, mad(a, e, l), 0.0009 * s, 0.0004 * s, FROST, 1, M_SNOW, sw * t ** 1.5, sw * t ** 1.5, 0.8);
  }
}

function lump(F, R, P, t, s, sw) {
  const n = R.int(2, 4);
  for (let i = 0; i < n; i++) {
    const u = t + i * 0.03,
      p = at(P, u),
      q = at(P, u + 0.035),
      r = R.range(0.006, 0.011) * s;
    F.seg(
      [p[0], p[1] + r * 0.5, p[2]],
      [q[0], q[1] + r * 0.5, q[2]],
      r * R.range(0.6, 1),
      r * R.range(0.5, 0.9),
      FROST,
      1,
      M_SNOW,
      sw * u ** 1.5,
      sw * u ** 1.5,
      0.95,
    );
  }
}

function fray(F, R, p, d, r, c, k, sw) {
  for (let i = 0; i < 3; i++)
    F.seg(
      p,
      mad(p, spin(d, R.range(0.1, 0.6), R() * TAU), R.range(0.006, 0.02)),
      r * 0.4,
      r * 0.12,
      mix3(c, TIP, 0.6),
      k * 1.1,
      M_FINE,
      sw,
      sw,
      0.85,
    );
}

function blade(F, R, P, r, c, k, sw, o = {}) {
  const n = P.length - 1,
    tw = R.range(0.5, 2.2),
    ph = R() * TAU,
    c0 = mix3(c, BASE, 0.5),
    c1 = o.tip || mix3(c, TIP, 0.5);
  const blot = R() < 0.35 ? R.int(1, n - 1) : -1,
    s0 = o.s0 || 0;
  let ra = r * 0.8;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n,
      m = (i + 0.5) / n;
    const twist = 0.72 + 0.28 * Math.abs(Math.cos(ph + m * tw * Math.PI));
    const rb =
      r *
      (o.blunt
        ? 1 - 0.3 * t
        : Math.max(0.12, (1 - t * t * 0.95) * (0.85 + 0.3 * Math.sin(Math.min(1, t * 2) * 1.57)))) *
      twist;
    let col = m < 0.3 ? mix3(c0, c, m / 0.3) : mix3(c, c1, (m - 0.3) / 0.7);
    let kk = k * (0.72 + 0.46 * m) * (0.9 + (0.2 * (twist - 0.72)) / 0.28);
    if (i === blot) {
      col = mix3(col, RUST, 0.6);
      kk *= 0.8;
    }
    if (o.fold === i) {
      col = mix3(col, TIP, 0.6);
      kk *= 1.1;
    }
    F.seg(P[i], P[i + 1], ra, rb, col, kk, M_FINE, s0 + (sw - s0) * (i / n) ** 1.5, s0 + (sw - s0) * t ** 1.5, 1);
    ra = rb;
  }
}

function culm(F, R, p, az, th, L, r, c, k, sw, o = {}) {
  const nodes = [],
    nn = L > 0.45 ? R.int(3, 4) : R.int(2, 3);
  let t = R.range(0.12, 0.22);
  for (let i = 0; i < nn && t < 0.8; i++) {
    nodes.push(t);
    t += R.range(0.16, 0.26) * (1 + i * 0.15);
  }
  const n = o.n || 10,
    dr = o.droop ?? 0.4,
    fold = o.fold ?? -1;
  const P = [p.slice()];
  let [x, y, z] = p;
  const st = L / n;
  let ni = 0,
    fi = -1;
  const marks = [];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    if (ni < nodes.length && u > nodes[ni]) {
      marks.push(i);
      th = Math.max(0, th + R.g() * 0.07);
      az += R.g() * 0.25;
      ni++;
    }
    if (fold > 0 && fi < 0 && u > fold) {
      fi = i;
      th += o.foldA ?? R.range(1.3, 2.3);
      az += R.g() * 0.5;
    }
    const d = (dr / n) * (0.4 + 1.2 * u),
      m = th + d * 0.5;
    x += Math.cos(az) * Math.sin(m) * st;
    z += Math.sin(az) * Math.sin(m) * st;
    y += Math.cos(m) * st;
    th = Math.min(2.8, th + d);
    if (y < 0.004 && i > 0) {
      y = 0.0;
      if (th > 1.57) th = 1.57;
    }
    P.push([x, y, z]);
  }
  const rad = (u) => r * (1 - 0.45 * u),
    S = (u) => sw * u ** 1.5;
  for (let i = 0; i < n; i++) {
    const u0 = i / n,
      u1 = (i + 1) / n,
      a = P[i],
      b = P[i + 1];
    const col = mix3(mix3(c, BASE, 0.45), c, sat(u0 * 2.5)),
      kk = k * (0.78 + 0.34 * u0) * R.range(0.95, 1.05);
    if (marks.includes(i)) {
      const q = lerp3(a, b, Math.min(0.3, 0.007 / st)),
        q2 = lerp3(a, b, 0.75);
      F.seg(a, q, rad(u0) * 1.45, rad(u0) * 1.4, mix3(c, NODE, 0.75), kk, M_FINE, S(u0), S(u0), 1);
      F.seg(q, q2, rad(u0) * 1.18, rad(u0) * 1.08, mix3(col, TIP, 0.35), kk * 1.04, M_FINE, S(u0), S(u1), 1);
      F.seg(q2, b, rad(u1), rad(u1), col, kk * 0.95, M_FINE, S(u1), S(u1), 1);
    } else F.seg(a, b, rad(u0), rad(u1), col, kk, M_FINE, S(u0), S(u1), 1);
  }
  return { P, marks: marks.map((i) => i / n), S, rad, fi };
}

export function tuft(R, o = {}) {
  const F = new Fibers(2500),
    H = o.h ?? 0.5,
    nb = o.blades ?? 40,
    nc = o.culms ?? 6,
    sp = o.spread ?? 0.1;
  const kinds = o.heads || ['spike', 'narrow'],
    frost = o.frost ?? 0.5,
    wear = o.wear ?? 0.5,
    rk = o.rk ?? 1,
    share = o.share ?? 0.6;
  const base = STRAW[(o.pi ?? (R() * 5) | 0) % 5],
    alt = R.pick(STRAW);
  const knots = [[0, 0, 1]];
  for (let i = 0; i < (o.knots ?? 3); i++) knots.push([R.g() * sp * 1.2, R.g() * sp * 1.2, R.range(0.4, 0.8)]);
  const pickK = () => knots[Math.min(knots.length - 1, (R() * R() * knots.length * 1.3) | 0)];
  const tone = () => {
    const q = R();
    let c = mix3(base, alt, R() * 0.5);
    if (q < 0.1) c = mix3(c, RUST, 0.4);
    else if (q < 0.16) c = mix3(c, [0.3, 0.28, 0.2], 0.5);
    else if (q < 0.22) c = mix3(c, BASE, 0.4);
    return c;
  };
  for (let i = 0; i < nb; i++) {
    const K = pickK(),
      x = K[0] + R.g() * sp * 0.35,
      z = K[1] + R.g() * sp * 0.35;
    const out = Math.atan2(z, x),
      az = R() < share ? R.g() * 0.7 : out + R.g() * 1.0;
    const L = H * R.logn(0.62, 0.35, 0.25, 1.15) * (0.7 + 0.3 * K[2]),
      u = R();
    const c = tone(),
      k = R.range(0.75, 1.15),
      r = (R() < 0.4 ? R.range(0.0011, 0.0015) : R.range(0.0016, 0.0024)) * rk,
      sw = Math.min(0.035, 0.045 * L);
    let th = R.range(0.1, 0.45) + (o.splay || 0),
      dr = R.range(0.5, 1.3),
      len = L * 1.15,
      kink = 0,
      blunt = false;
    if (u < 0.25) {
      th = R.range(0.2, 0.5) + (o.splay || 0);
      dr = R.range(1.3, 2.2);
      len = L * 1.25;
    } else if (u < 0.3 + 0.25 * wear) {
      kink = R.range(0.35, 0.7);
      dr = 0.4;
      len = L * 1.2;
    } else if (u < 0.3 + 0.4 * wear) {
      blunt = true;
      len = L * R.range(0.35, 0.7);
      dr = 0.3;
    } else if (u > 0.9 - (o.flat || 0)) {
      th = R.range(0.8, 1.2);
      dr = R.range(0.5, 1.0);
      len = L * 1.0;
    }
    const n = clamp(Math.round(5 + len * 8), 5, 10);
    const P = curve(R, [x, -0.03, z], az, th, len, n, dr, { kink, kinkA: R.range(1.2, 2.2), tw: R.g() * 0.8 });
    F.begin(1);
    blade(F, R, P, r, c, k, sw, { blunt, fold: kink ? clamp(Math.round(kink * n), 1, n - 1) : -1 });
    if (blunt) fray(F, R, P[n], tan(P, 1), r, c, k, sw);
    if (R() < frost * 0.35) rime(F, R, P, 0.5, 1, R.int(2, 4), r, sw);
    if (dr > 1.4 && R() < (o.snow ?? 0.08)) lump(F, R, P, R.range(0.35, 0.6), 1, sw);
  }
  for (let i = 0; i < nc; i++) {
    const K = pickK(),
      x = K[0] + R.g() * sp * 0.4,
      z = K[1] + R.g() * sp * 0.4;
    let L = H * (i === 0 ? 1.0 : R.range(0.5, 0.95));
    const az = R() < 0.75 ? R.g() * 0.6 : R() * TAU,
      fate = i === 0 ? 1 : R();
    const snapped = fate < 0.15 * wear,
      folded = !snapped && !o.upright && fate < 0.4 * wear,
      bowed = !snapped && !folded && fate < 0.4 * wear + (o.bow ?? 0.25);
    if (snapped) L *= R.range(0.4, 0.7);
    const c = mix3(tone(), HEAD, 0.25),
      k = R.range(0.9, 1.1),
      r = clamp(0.0011 + L * 0.0011, 0.0012, 0.0019) * rk,
      sw = Math.min(0.05, 0.055 * L);
    F.begin(1.8);
    const C = culm(
      F,
      R,
      [x, -0.03, z],
      az,
      bowed ? R.range(0.25, 0.5) : R.range(0.05, 0.3) + (o.lean || 0),
      L,
      r,
      c,
      k,
      sw,
      {
        droop: bowed ? R.range(1.3, 2.2) : o.upright ? R.range(0.1, 0.4) : R.range(0.2, 0.7),
        fold: folded ? R.range(0.45, 0.7) : -1,
        n: L > 0.5 ? 10 : 8,
      },
    );
    for (const t of C.marks)
      if (t > 0.1 && t < 0.7 && R() < 0.7) {
        const Q = curve(
          R,
          at(C.P, t),
          az + (R() < 0.5 ? 0 : 2.5) + R.g() * 0.8,
          R.range(0.35, 0.8),
          L * R.range(0.22, 0.4),
          6,
          R.range(1.0, 2.2),
          { kink: R() < 0.3 * wear ? 0.5 : 0, kinkA: 1.6, tw: R.g() },
        );
        blade(F, R, Q, r * 1.1, tone(), k, C.S(t) + 0.008, { s0: C.S(t) });
      }
    if (frost > 0 && R() < frost * 0.7) rime(F, R, C.P, 0.5, 1, R.int(3, 6), r, sw);
    if (bowed && R() < (o.snow ?? 0.08) * 2) lump(F, R, C.P, R.range(0.5, 0.7), 1.1, sw);
    const p = C.P[C.P.length - 1],
      d = tan(C.P, 1);
    if (snapped) {
      fray(F, R, p, d, r, c, k, sw);
      continue;
    }
    const kind = R() < 0.7 ? kinds[0] : R.pick(kinds);
    if (kind === 'comb') {
      head(F, R, kind, p, d, clamp(L * 0.14, 0.03, 0.055) * R.range(0.85, 1.15), c, sw, {
        k,
        sc: 1.25 * rk,
        loss: R.range(0, 0.4 * wear),
      });
      continue;
    }
    if (kind === 'awn') {
      head(F, R, kind, p, d, clamp(L * 0.18, 0.04, 0.1), c, sw, { k, sc: rk, awn: clamp(L * 0.28, 0.06, 0.14), n: 5 });
      continue;
    }
    const hl = clamp(L * (kind === 'open' ? 0.24 : kind === 'spike' ? 0.18 : 0.21) * R.range(0.8, 1.2), 0.035, 0.13);
    head(F, R, kind, p, d, hl, mix3(c, HEAD, 0.75), sw, {
      k,
      sc: clamp(0.7 + hl * 5, 0.85, 1.35) * rk,
      loss: R.range(0.05, 0.25 + 0.5 * wear),
    });
  }
  for (let i = 0; i < (o.forbs ?? 0); i++)
    forb(F, R, [R.g() * sp * 1.5, -0.03, R.g() * sp * 1.5], H * R.range(0.55, 0.95), { rk });
  return F;
}

export function forb(F, R, p, H, o = {}) {
  const c = mix3(FORB, RUST, R() * 0.4),
    k = R.range(0.85, 1.2),
    sw = Math.min(0.03, 0.04 * H),
    rk = o.rk ?? 1,
    r = clamp(0.0012 + H * 0.002, 0.0013, 0.0024) * rk;
  F.begin(1.6);
  const P = curve(R, p, R() * TAU, R.range(0.03, 0.25), H, 6, R.range(0.05, 0.4), {
    kink: R() < 0.5 ? R.range(0.4, 0.8) : 0,
    kinkA: R.range(0.2, 0.6),
    tw: R.g(),
  });
  F.line(P, { r0: r, r1: r * 0.5, c, k, mat: M_FINE, s1: sw });
  const knot = (q, d, s) => {
    for (let i = R.int(2, 4); i > 0; i--) {
      const e = spin(d, R.range(0.3, 1.2), R() * TAU),
        b = mad(q, e, R.range(0.004, 0.008) * rk);
      F.seg(q, b, 0.0005 * rk, 0.0024 * rk, mix3(CAPS, c, R()), k * R.range(0.8, 1.25), M_SEED, s, s, 1);
    }
  };
  const n = R.int(4, 8);
  for (let i = 0; i < n; i++) {
    const t = 0.45 + (0.5 * (i + R())) / n,
      a = at(P, t),
      d = tan(P, t),
      e = spin(d, R.range(0.4, 1.0), i * GOLDEN),
      l = H * (0.22 - 0.15 * t) * R.range(0.6, 1.3),
      s = sw * t ** 1.5;
    const m = mad(a, e, l * 0.6),
      e2 = nv([e[0], e[1] + 0.5, e[2]]),
      b = mad(m, e2, l * 0.5);
    F.seg(a, m, r * 0.5, r * 0.4, c, k, M_FINE, s, s);
    F.seg(m, b, r * 0.4, r * 0.3, c, k, M_FINE, s, s);
    if (R() < 0.85) knot(b, e2, s);
    if (R() < 0.4) knot(m, e, s);
  }
  knot(P[6], tan(P, 1), sw);
}

export function stipa(R, o = {}) {
  const F = new Fibers(1500),
    H = o.h ?? 0.45,
    n = o.stems ?? 22,
    sp = o.spread ?? 0.035,
    rk = o.rk ?? 1,
    lean = o.lean ?? 0.22;
  const base = STRAW[(o.pi ?? 0) % 5],
    alt = R.pick(STRAW),
    feet = [[0, 0]];
  if (o.feet > 1) feet.push([R.range(0.05, 0.1), R.g() * 0.05]);
  for (let i = 0; i < n; i++) {
    const [fx, fz] = feet[i % 3 === 2 ? feet.length - 1 : 0],
      x = fx + R.g() * sp,
      z = fz + R.g() * sp;
    const flat = R() < (o.flat ?? 0.15),
      c = mix3(base, alt, R() * 0.6),
      k = R.range(0.72, 1.2);
    const az = R.g() * (flat ? 0.35 : 0.7) + (R() < 0.15 ? R.g() * 1.8 : 0);
    const th = flat ? R.range(1.15, 1.45) : Math.max(0.02, lean + R.g() * 0.2 + (x - fx) * 3);
    const L = H * R.range(0.7, 1.15),
      r = R.range(0.001, 0.0014) * rk,
      sw = flat ? 0.004 : Math.min(0.05, 0.06 * L);
    const headed = !flat && R() < (o.heads ?? 0.3);
    F.begin(headed ? 1.6 : 1);
    const P = curve(
      R,
      [x, -0.03, z],
      az,
      th,
      headed ? L * 0.85 : L,
      5,
      flat ? 0.4 : R() < 0.2 ? R.range(0.7, 1.2) : R.range(0.15, 0.55),
      { kink: R() < 0.12 ? R.range(0.4, 0.7) : 0, kinkA: R.range(0.5, 1.2), tw: R.g() * 0.3 },
    );
    F.line(P, {
      r0: r,
      r1: r * (headed ? 0.7 : 0.3),
      c: mix3(c, BASE, 0.5),
      c1: mix3(c, TIP, 0.4),
      k,
      k0: 0.72,
      k1: 1.18,
      mat: M_FINE,
      s1: sw,
    });
    if (headed)
      head(F, R, 'awn', P[5], tan(P, 1), clamp(L * 0.2, 0.04, 0.1), mix3(c, HEAD, 0.6), sw, {
        k,
        sc: rk,
        awn: clamp(H * 0.3, 0.07, 0.15),
        n: o.awns ?? R.int(3, 5),
        loss: R.range(0, 0.3),
      });
    if (R() < (o.frost ?? 0.15) * 0.5) rime(F, R, P, 0.5, 1, 3, r, sw);
  }
  for (let i = 0; i < (o.forbs ?? 0); i++)
    forb(F, R, [R.g() * 0.12 + 0.04, -0.03, R.g() * 0.1], H * R.range(0.6, 1.0), { rk });
  return F;
}

export function spireaLow(R, o = {}) {
  const F = new Fibers(1500),
    H = o.h ?? 0.35,
    n = o.canes ?? 4,
    rk = o.rk ?? 1;
  const old = [0.17, 0.125, 0.1],
    young = [0.24, 0.16, 0.11];
  const corymb = (q, d, s, sz) => {
    const m = R.int(4, 6),
      cc = mix3([0.24, 0.13, 0.09], [0.17, 0.1, 0.08], R());
    for (let i = 0; i < m; i++) {
      const e = spin(d, R.range(0.2, 1.15), i * GOLDEN),
        b = mad(q, e, sz * R.range(0.7, 1.1));
      F.seg(q, b, 0.0005 * rk, 0.0004 * rk, young, 1, M_WOOD, s, s, 0.9);
      F.seg(b, mad(b, e, 0.004 * rk), 0.003 * rk, 0.0024 * rk, cc, R.range(0.8, 1.25), M_SEED, s, s, 1);
    }
  };
  const shoot = (p, d, L, r, lvl, s0) => {
    const m = lvl ? 3 : 7,
      P = [p];
    let q = p,
      dd = d,
      side = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < m; i++) {
      side = -side;
      dd = nv([
        dd[0] + R.g() * 0.15 + 0.03,
        dd[1] - (lvl ? 0.03 : 0.06 + (0.1 * i) / m) + R.g() * 0.08,
        dd[2] + R.g() * 0.15,
      ]);
      q = mad(q, spin(dd, 0.12, side > 0 ? 0.5 : 3.6), L / m);
      if (q[1] < 0.01) {
        q[1] = 0.01;
        dd = nv([dd[0], 0.3, dd[2]]);
      }
      P.push(q);
    }
    const s1 = s0 + 0.012 * L;
    F.line(P, {
      r0: r,
      r1: r * 0.35,
      c: lvl ? young : old,
      c1: young,
      k: R.range(0.9, 1.15),
      mat: M_WOOD,
      s0,
      s1,
      sp: 1,
    });
    if (lvl < 2)
      for (let i = R.int(lvl ? 1 : 4, lvl ? 2 : 5); i > 0; i--) {
        const t = R.range(0.3, 0.95);
        let e = spin(tan(P, t), R.range(0.5, 1.0), R() * TAU);
        e = nv([e[0], e[1] + 0.5, e[2]]);
        shoot(at(P, t), e, L * R.range(0.28, 0.45), r * 0.6, lvl + 1, lerp(s0, s1, t));
      }
    if (lvl && R() < (o.bloom ?? 0.6)) corymb(q, nv([dd[0], dd[1] + 0.4, dd[2]]), s1, R.range(0.008, 0.014) * rk);
  };
  for (let i = 0; i < n; i++) {
    F.begin(2);
    shoot(
      [R.g() * 0.04, -0.03, R.g() * 0.04],
      dirAT(i * GOLDEN + R.g() * 0.5, i ? R.range(0.3, 0.65) : R.range(0.1, 0.3)),
      H * R.range(1.05, 1.3),
      (0.0018 + H * 0.003) * rk,
      0,
      0,
    );
  }
  return F;
}

const OCHRE = [
  [0.36, 0.25, 0.13],
  [0.33, 0.24, 0.14],
  [0.39, 0.28, 0.15],
  [0.31, 0.22, 0.13],
];
const BROWN = [
    [0.19, 0.12, 0.07],
    [0.22, 0.14, 0.08],
    [0.17, 0.115, 0.075],
  ],
  DARK = [0.15, 0.095, 0.06];

const off2 = (d, a, z = 0) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return nv([d[0] * c + d[1] * s, d[1] * c - d[0] * s, d[2] + z]);
};
const grain = (F, p, d, L, r, c, k, sw) => {
  const m = mad(p, d, L * 0.45);
  F.seg(p, m, r * 0.55, r, c, k * 0.85, M_SEED, sw, sw);
  F.seg(m, mad(p, d, L), r, r * 0.35, c, k * 1.12, M_SEED, sw, sw);
};

function boldHead(F, R, kind, p, d, L, c, sw, k = 1) {
  const sc = L / 0.05;
  if (kind === 'comb') {
    const Q = [p];
    let q = p,
      dd = d;
    for (let i = 0; i < 3; i++) {
      dd = off2(dd, 0.06);
      q = mad(q, dd, L / 3);
      Q.push(q);
    }
    F.line(Q, { r0: 0.0013 * sc, r1: 0.0007 * sc, c: DARK, k, mat: M_SEED, s0: sw, s1: sw });
    const n = 17;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.4) / n,
        t = tan(Q, u),
        a = at(Q, u),
        side = i % 2 ? 1 : -1,
        prof = (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, 0.15 + u))) * (1 - 0.35 * u * u);
      const e = off2(t, side * (0.95 - 0.4 * u + R.g() * 0.08), R.g() * 0.15),
        l = 0.0115 * sc * prof;
      grain(F, a, e, l, 0.0021 * sc * (0.7 + 0.3 * prof), c, k * R.range(0.85, 1.15) * (side > 0 ? 1.15 : 0.85), sw);
      const b = mad(a, e, l * 0.9);
      F.seg(b, mad(b, off2(e, -side * 0.35), l * 0.55), 0.0009 * sc, 0.0004 * sc, c, k * 1.15, M_SEED, sw, sw);
    }
  } else if (kind === 'spike') {
    const Q = [p];
    let q = p,
      dd = d;
    for (let i = 0; i < 4; i++) {
      dd = nv([dd[0] + 0.05, dd[1] - 0.08, dd[2]]);
      q = mad(q, dd, L / 4);
      Q.push(q);
    }
    F.line(Q, { r0: 0.0014 * sc, r1: 0.0008 * sc, c: DARK, k, mat: M_SEED, s0: sw, s1: sw });
    for (let i = 0; i < 11; i++) {
      const u = i / 11,
        t = tan(Q, u),
        side = i % 2 ? 1 : -1;
      if (R() < 0.1) continue;
      grain(
        F,
        at(Q, u),
        off2(t, side * R.range(0.3, 0.5), R.g() * 0.2),
        0.015 * sc * (1 - 0.3 * u),
        0.0026 * sc,
        c,
        k * R.range(0.85, 1.15),
        sw,
      );
    }
  } else if (kind === 'umbel') {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const f = (i / (n - 1)) * 2 - 1,
        e = off2(d, f * 1.05 + R.g() * 0.08, (i % 2 ? 0.35 : -0.3) + R.g() * 0.1),
        l = L * (1 - 0.15 * Math.abs(f)) * R.range(0.9, 1.08);
      const m = mad(p, e, l * 0.55),
        e2 = off2(e, -f * 0.4),
        b = mad(m, e2, l * 0.5);
      F.seg(p, m, 0.0012 * sc, 0.001 * sc, c, k * 1.2, M_FINE, sw, sw);
      F.seg(m, b, 0.001 * sc, 0.0009 * sc, c, k * 1.2, M_FINE, sw, sw);
      if (R() < 0.12) continue;
      for (let j = -1; j <= 1; j++)
        grain(F, b, off2(e2, j * 0.75, R.g() * 0.3), 0.011 * sc, 0.0032 * sc, c, k * R.range(0.8, 1.2), sw);
    }
  } else if (kind === 'pods') {
    const Q = [p];
    let q = p,
      dd = d;
    for (let i = 0; i < 4; i++) {
      dd = off2(dd, 0.1);
      q = mad(q, dd, L / 4);
      Q.push(q);
    }
    F.line(Q, { r0: 0.0015, r1: 0.0009, c, k: k * 1.2, mat: M_FINE, s0: sw, s1: sw });
    for (let i = 0; i < 7; i++) {
      const u = (i / 7) * 0.95,
        t = tan(Q, u),
        a = at(Q, u),
        side = i % 2 ? 1 : -1,
        e = off2(t, side * R.range(0.7, 1.1), R.g() * 0.25),
        b = mad(a, e, 0.014 * sc * (1 - 0.5 * u));
      F.seg(a, b, 0.001 * sc, 0.0009 * sc, c, k * 1.2, M_FINE, sw, sw);
      grain(F, b, off2(e, -side * 0.5), 0.011 * sc * (1 - 0.25 * u), 0.003 * sc, c, k * R.range(0.85, 1.2), sw);
    }
  } else {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const e = off2(d, (i - 1.5) * 0.16 + R.g() * 0.06, R.g() * 0.2),
        b = mad(p, e, L * R.range(0.15, 0.3)),
        s2 = mad(b, e, 0.016);
      F.seg(p, b, 0.0009, 0.0008, c, k * 1.3, M_FINE, sw, sw);
      grain(F, b, e, 0.016, 0.0018, c, k, sw);
      const A = curve(
        R,
        s2,
        R.g() * 0.25,
        Math.max(0.05, Math.atan2(e[0], e[1])),
        L * R.range(0.7, 1.0),
        6,
        R.range(0.9, 1.5),
        { tw: 0.1 },
      );
      F.line(A, {
        r0: 0.0009,
        r1: 0.0005,
        c: mix3(c, OCHRE[0], 0.6),
        k: k * 1.1,
        mat: M_FINE,
        s0: sw,
        s1: sw * 1.2,
        sp: 1,
      });
    }
  }
}

function stalkOn(F, R, P, r, c, k, sw, s0 = 0) {
  const n = P.length - 1,
    S = (u) => s0 + (sw - s0) * u ** 1.5,
    rad = (u) => r * (1 - 0.4 * u);
  for (let i = 0; i < n; i++) {
    const u0 = i / n,
      u1 = (i + 1) / n,
      a = P[i],
      b = P[i + 1],
      col = mix3(mix3(c, BASE, 0.5), c, sat(u0 * 2.2)),
      kk = k * (0.85 + 0.25 * u0);
    if (i % 3 === 2 && i < n - 1) {
      const q = lerp3(a, b, 0.18);
      F.seg(a, q, rad(u0) * 1.4, rad(u0) * 1.35, mix3(c, NODE, 0.8), kk, M_FINE, S(u0), S(u0));
      F.seg(q, b, rad(u0) * 1.1, rad(u1), col, kk * 1.05, M_FINE, S(u0), S(u1));
    } else F.seg(a, b, rad(u0), rad(u1), col, kk, M_FINE, S(u0), S(u1));
  }
  return S;
}

function leafOn(F, R, p, az, th, L, dr, r, c, k, sw, o = {}) {
  const P = curve(R, p, az, th, L, 7, dr, { kink: o.kink || 0, kinkA: o.kinkA ?? 1.6, tw: R.g() * 0.3 });
  blade(F, R, P, r, c, k, sw, { s0: o.s0 || 0, tip: mix3(c, TIP, 0.25), fold: o.kink ? Math.round(o.kink * 7) : -1 });
  return P;
}

export const FORMS = ['comb', 'fold', 'umbel', 'bow', 'pods', 'feather'];
export function form(R, o = {}) {
  const F = new Fibers(400),
    H = o.h ?? 0.28,
    kind = o.kind || 'comb',
    slim = o.slim,
    sc = clamp(0.5 + (0.6 * H) / 0.28, 0.75, 1.4) * (o.rk ?? 1);
  const c = OCHRE[(o.pi ?? 0) % 4],
    hc = R.pick(BROWN),
    k = R.range(0.92, 1.08),
    sw = Math.min(0.03, 0.05 * H),
    r = 0.0017 * sc;
  const woody = kind === 'umbel' || kind === 'pods',
    cs = woody ? mix3(hc, c, 0.35) : c;
  const foot = [0, -0.03, 0],
    side = () => (R() < 0.7 ? 0 : Math.PI) + R.g() * 0.35;
  const one = (p, h, main) => {
    const rr = main ? r : r * 0.8,
      s = main ? sw : sw * 0.7,
      kk = main ? k : k * R.range(0.85, 1.0);
    F.begin(3);
    let P, S;
    if (kind === 'fold' && main) {
      const A = curve(R, p, 0, R.range(0.05, 0.15), h * 1.0, 6, 0.12, { tw: 0 });
      S = stalkOn(F, R, A, rr, cs, kk, s);
      const B = curve(R, A[6], R.g() * 0.2, R.range(2.0, 2.3), h * 0.28, 4, 0.3, { tw: 0 });
      F.seg(A[6], mad(A[6], [0.3, 1, 0], 0.006 * sc), rr * 0.8, rr * 0.3, c, kk * 1.2, M_FINE, s, s);
      stalkOn(F, R, B, rr * 0.7, cs, kk, s * 1.1, s);
      boldHead(F, R, 'spike', B[4], tan(B, 1), 0.05 * sc, hc, s * 1.1, kk);
      P = A;
    } else if (kind === 'bow' && main) {
      P = curve(R, p, R.g() * 0.15, R.range(0.02, 0.12), h * 1.15, 10, R.range(1.5, 1.8), { tw: 0.1, pw: 2.0 });
      S = stalkOn(F, R, P, rr, cs, kk, s);
      boldHead(F, R, 'spike', P[10], tan(P, 1), 0.055 * sc, hc, s, kk);
    } else if (kind === 'feather') {
      P = curve(R, p, R.g() * 0.3, R.range(0.12, 0.3), h * 0.85, 7, R.range(0.2, 0.45), { tw: 0.1 });
      S = stalkOn(F, R, P, rr * 0.8, cs, kk, s);
      boldHead(F, R, 'feather', P[7], tan(P, 1), 0.12 * sc, hc, s, kk);
    } else {
      const hl = (kind === 'umbel' ? 0.042 : kind === 'pods' ? 0.085 : 0.05) * sc * (main ? 1 : 0.8);
      P = curve(
        R,
        p,
        main ? R.g() * 0.2 : side(),
        main ? R.range(0.06, 0.2) : R.range(0.2, 0.4),
        h - hl * 0.7,
        8,
        R.range(0.1, 0.35),
        { tw: 0.15, kink: woody && R() < 0.5 ? 0.5 : 0, kinkA: 0.25 },
      );
      S = stalkOn(F, R, P, woody ? rr * 1.3 : rr, cs, kk, s);
      const hk = kind === 'fold' || kind === 'bow' ? 'comb' : kind;
      boldHead(F, R, hk, P[8], tan(P, 1), hl, hk === 'comb' ? mix3(hc, c, 0.35) : hc, s, kk);
      if (woody && main && !slim) {
        const t = R.range(0.5, 0.65),
          B = curve(R, at(P, t), Math.PI + R.g() * 0.3, 0.75, h * 0.3, 4, -0.5, { tw: 0 });
        stalkOn(F, R, B, rr * 0.65, cs, kk, s, S(t));
        boldHead(F, R, hk, B[4], tan(B, 1), hl * 0.65, hc, s, kk * 0.95);
      }
    }
    if (main)
      for (let i = 0; i < (woody || slim ? 1 : 2); i++) {
        const t = 0.25 + i * 0.25 + R() * 0.1;
        leafOn(
          F,
          R,
          at(P, t),
          i % 2 ? Math.PI : 0,
          R.range(0.5, 0.8),
          h * (slim ? 0.22 : R.range(0.3, 0.42)),
          R.range(1.2, 2.0),
          rr * 1.5,
          woody ? cs : c,
          kk,
          S(t) + 0.006,
          { s0: S(t) },
        );
      }
  };
  one(foot, H, true);
  if (o.pair) one([R.range(0.015, 0.03) * (R() < 0.5 ? 1 : -1), -0.03, 0.02], H * R.range(0.6, 0.75), false);
  for (let i = 0; i < (o.blades ?? 3); i++) {
    F.begin(1.5);
    const fold = i === 1 && R() < 0.6;
    leafOn(
      F,
      R,
      [R.g() * 0.02, -0.03, R.g() * 0.02],
      (i % 2 ? Math.PI : 0) + R.g() * 0.5,
      R.range(0.2, 0.5),
      H * R.range(0.45, 0.8),
      fold ? 0.4 : R.range(0.8, 1.8),
      (kind === 'feather' ? 0.0015 : 0.0023) * sc,
      mix3(c, R.pick(OCHRE), 0.5),
      R.range(0.8, 1.1),
      sw * 0.5,
      { kink: fold ? 0.6 : 0 },
    );
  }
  return F;
}

export function tangle(R, o = {}) {
  const F = spireaLow(R, { h: o.h ?? 0.6, canes: o.canes ?? 7, rk: o.rk ?? 1.15, bloom: 0.25 });
  const G = tuft(R, {
    h: (o.h ?? 0.6) * 0.7,
    blades: 14,
    culms: 3,
    spread: 0.16,
    knots: 3,
    heads: ['comb', 'narrow'],
    wear: 0.7,
    bow: 0.4,
    share: 0.4,
    frost: 0,
    snow: 0,
    rk: 1.2,
    pi: o.pi ?? 0,
  });
  F.append(G, 0.05, 0, 0.03, R() * TAU, 1, 1);
  return F;
}

const TWIG = [
  [0.24, 0.15, 0.1],
  [0.21, 0.14, 0.1],
  [0.27, 0.18, 0.11],
  [0.25, 0.19, 0.14],
];
const SCALE = [
    [0.22, 0.11, 0.065],
    [0.17, 0.09, 0.06],
    [0.28, 0.16, 0.095],
  ],
  WING = [0.5, 0.38, 0.24],
  CATKIN = [0.3, 0.19, 0.1];
const BARK = [
  [0.46, 0.38, 0.28],
  [0.44, 0.33, 0.22],
  [0.4, 0.28, 0.18],
  [0.22, 0.16, 0.12],
];
const LIT = [
  [0.34, 0.26, 0.16],
  [0.29, 0.22, 0.14],
  [0.38, 0.3, 0.2],
  [0.27, 0.2, 0.13],
];
const SEEDC = [
  [0.3, 0.21, 0.13],
  [0.24, 0.17, 0.11],
  [0.36, 0.27, 0.17],
  [0.19, 0.14, 0.1],
];

export function litterKit(F, R, g, s = 1) {
  const G = (x, z, up = 0) => [x, g(x, z) + up, z];
  const seg = (a, b, ra, rb, c, k, mat, op = 1) => F.seg(a, b, ra, rb, c, k, mat, 0, 0, op);
  const cat = (x, z, a, big = 1) => {
    const L = R.range(0.026, 0.036) * s * big,
      r = 0.0025 * s * big,
      k = R.range(0.8, 1.2),
      bend = R.g() * 0.3;
    let p = G(x, z, r * 0.7);
    for (let i = 0; i < 5; i++) {
      a += bend / 3;
      x += (Math.cos(a) * L) / 5;
      z += (Math.sin(a) * L) / 5;
      const q = G(x, z, r * 0.7);
      seg(p, q, r * (i ? 1 : 0.7), r * (i === 4 ? 0.6 : 1), CATKIN, k * (i % 2 ? 1.15 : 0.85), M_SEED);
      p = q;
    }
  };
  const K = {
    scales(x, z, a, n = R.int(5, 11), rad = 0.07 * s) {
      const c = R.pick(SCALE);
      for (let i = 0; i < n; i++) {
        F.begin(0.8);
        const u = R.g() * rad * 1.5,
          v = R.g() * rad,
          px = x + Math.cos(a) * u - Math.sin(a) * v,
          pz = z + Math.cos(a) * v + Math.sin(a) * u,
          b = R() * TAU,
          k = R.range(0.8, 1.25);
        const l = R.range(0.0045, 0.0065) * s,
          A = G(px, pz, 0.0015),
          D = (o, f, up = 0.002) => G(px + Math.cos(b + o) * l * f, pz + Math.sin(b + o) * l * f, up);
        if (R() < 0.25) {
          seg(A, D(0, 0.6), l * 0.3, l * 0.22, WING, k, M_SEED, 0.9);
          continue;
        }
        const cc = R() < 0.7 ? c : R.pick(SCALE);
        seg(A, D(0, 1, 0.004), l * 0.32, l * 0.24, cc, k, M_SEED);
        seg(D(0, 0.4), D(1.3, 0.75, 0.005), l * 0.28, l * 0.2, cc, k * 1.15, M_SEED);
        seg(D(0, 0.4), D(-1.3, 0.75), l * 0.28, l * 0.2, cc, k * 0.85, M_SEED);
      }
    },
    twig(x, z, a, L = R.logn(0.1, 0.4, 0.05, 0.2) * s, cats, big) {
      F.begin(2);
      const c = R.pick(TWIG),
        k = R.range(0.8, 1.25),
        r = big ? R.range(0.0026, 0.0032) : clamp(0.001 + L * 0.008, 0.0013, 0.003) * R.range(0.8, 1.2),
        lift = big ? R.range(0.02, 0.05) * s : R() < 0.3 ? R.range(0.01, 0.05) * s : 0,
        trio = cats ?? (R() < 0.25 ? R.int(2, 3) : 0);
      const go = (px, pz, ang, len, rr, dep, h0) => {
        const n = dep ? 3 : 7;
        let p = G(px, pz, rr * 0.6 + h0),
          q0 = p;
        for (let i = 0; i < n; i++) {
          ang += R.g() * 0.16;
          px += (Math.cos(ang) * len) / n;
          pz += (Math.sin(ang) * len) / n;
          const t = (i + 1) / n,
            up = rr * 0.6 + h0 * (1 - t) + (R() < 0.2 ? -0.004 : R() * 0.006 * s);
          const q = G(px, pz, up),
            r1 = rr * (1 - 0.6 * t);
          seg(p, q, rr * (1 - 0.6 * (i / n)), r1, c, k * R.range(0.9, 1.1), M_WOOD);
          if (R() < 0.3) {
            const e = ang + (i % 2 ? 0.55 : -0.55),
              bl = 0.007 * s,
              m = G(px + Math.cos(e) * bl * 0.45, pz + Math.sin(e) * bl * 0.45, up + 0.002);
            seg(q, m, r1 * 0.9, Math.max(r1 * 1.5, 0.002 * s), [0.24, 0.15, 0.11], k, M_WOOD);
            seg(
              m,
              G(px + Math.cos(e) * bl, pz + Math.sin(e) * bl, up + 0.003),
              Math.max(r1 * 1.5, 0.002 * s),
              0.0004,
              [0.3, 0.19, 0.13],
              k,
              M_WOOD,
            );
          }
          if (dep < 2 && i > 0 && i < n - 1 && R() < (dep ? 0.3 : 0.35))
            go(
              px,
              pz,
              ang + (R() < 0.5 ? 1 : -1) * R.range(0.4, 0.9),
              len * R.range(0.3, 0.55),
              r1 * 0.8,
              dep + 1,
              h0 * (1 - t),
            );
          p = q;
        }
        if (!dep && trio) for (let j = 0; j < trio; j++) cat(px, pz, ang + (j - (trio - 1) / 2) * 0.6, 1);
        return q0;
      };
      const q0 = go(x, z, a, L, r, 0, lift);
      seg(
        q0,
        [q0[0] - Math.cos(a) * 0.004, q0[1], q0[2] - Math.sin(a) * 0.004],
        r,
        r * 0.8,
        [0.5, 0.42, 0.32],
        1,
        M_WOOD,
      );
    },
    bark(x, z, a) {
      F.begin(1.5);
      const w = R.logn(0.018, 0.3, 0.01, 0.03) * s,
        c = R() < 0.75 ? BARK[R.int(1, 2)] : BARK[3],
        k = R.range(0.85, 1.1),
        ca = Math.cos(a),
        sa = Math.sin(a);
      const h = w * R.range(0.35, 0.6),
        rows = 3;
      for (let i = 0; i < rows; i++) {
        const o = ((i - 1) * h) / rows,
          len = w * R.range(0.6, 1),
          off = R.g() * w * 0.1,
          up = 0.002 + (i === 2 ? 0.004 * s : 0);
        const px = x - sa * o + ca * off,
          pz = z + ca * o + sa * off,
          rr = (h / rows) * 0.6;
        const A = G(px - (ca * len) / 2, pz - (sa * len) / 2, up),
          B = G(px + (ca * len) / 2, pz + (sa * len) / 2, up + R() * 0.004);
        seg(A, B, rr, rr * 0.8, c, k * (i === 1 ? 1.05 : 0.85), M_LEAF);
      }
      if (c !== BARK[3]) {
        const A = G(x - ca * w * 0.15, z - sa * w * 0.15, 0.002 + (h / rows) * 0.6);
        seg(A, [A[0] + ca * w * 0.3, A[1], A[2] + sa * w * 0.3], 0.0012 * s, 0.001 * s, [0.12, 0.1, 0.09], 1, M_WOOD);
      }
    },
    catkin(x, z, a) {
      F.begin(1.5);
      cat(x, z, a);
    },
    seeds(x, z, a, n = R.int(4, 10), rad = 0.08 * s) {
      const c = R.pick(SEEDC);
      for (let i = 0; i < n; i++) {
        F.begin(0.6);
        const u = R.g() * rad * 1.6,
          v = R.g() * rad * 0.7,
          px = x + Math.cos(a) * u - Math.sin(a) * v,
          pz = z + Math.sin(a) * u + Math.cos(a) * v,
          b = R() * TAU;
        const l = R.range(0.004, 0.007) * s,
          r = R.range(0.0012, 0.0019) * s,
          k = R.range(0.75, 1.25),
          cc = R() < 0.7 ? c : R.pick(SEEDC);
        const A = G(px, pz, r * 0.5),
          B = G(px + Math.cos(b) * l, pz + Math.sin(b) * l, r * 0.5);
        seg(A, B, r, r * 0.6, cc, k, M_SEED, 0.95);
        if (R() < 0.3)
          seg(
            A,
            G(px + Math.cos(b + 1.2) * l, pz + Math.sin(b + 1.2) * l, r * 0.5),
            r * 0.7,
            r * 0.4,
            cc,
            k * 1.2,
            M_SEED,
            0.8,
          );
      }
    },
    straw(x, z, a, L = R.logn(0.06, 0.5, 0.025, 0.18) * s) {
      F.begin(1.2);
      const c = R.pick(LIT),
        k = R.range(0.75, 1.15),
        r = R.range(0.0013, 0.002) * Math.sqrt(s) * Math.sqrt(Math.sqrt(s)),
        n = L > 0.08 ? 3 : 1,
        arch = R() < 0.3 ? R.range(0.005, 0.025) * s : 0;
      let p = G(x, z, R() < 0.3 ? -0.003 : r);
      for (let i = 0; i < n; i++) {
        if (i && R() < 0.4) a += (R() < 0.5 ? 1 : -1) * R.range(0.5, 1.4);
        else a += R.g() * 0.15;
        x += (Math.cos(a) * L) / n;
        z += (Math.sin(a) * L) / n;
        const q = G(x, z, r + arch * Math.sin((Math.PI * (i + 1)) / n) - (i === n - 1 && R() < 0.3 ? 0.004 : 0));
        seg(p, q, r, r * 0.85, i === 1 && R() < 0.5 ? mix3(c, RUST, 0.5) : c, k, M_FINE);
        p = q;
      }
    },
    fallen(x, z, a) {
      F.begin(1.5);
      const L = R.range(0.05, 0.1) * s,
        c = mix3(R.pick(LIT), RUST, 0.3),
        k = R.range(0.8, 1.05),
        n = 7;
      let p = G(x, z, 0.003);
      for (let i = 0; i < n; i++) {
        a += R.g() * 0.08;
        x += (Math.cos(a) * L) / n;
        z += (Math.sin(a) * L) / n;
        const q = G(x, z, 0.003 * s);
        seg(p, q, 0.0008 * s, 0.0007 * s, c, k * 0.9, M_FINE);
        const e = a + (i % 2 ? 0.4 : -0.4),
          l = 0.015 * s;
        if (R() < 0.8)
          seg(
            q,
            G(x + Math.cos(e) * l, z + Math.sin(e) * l, 0.004 * s),
            0.0022 * s,
            0.0008 * s,
            c,
            k * R.range(0.9, 1.15),
            M_FINE,
          );
        p = q;
      }
    },
    needles(x, z, n = R.int(3, 8)) {
      for (let i = 0; i < n; i++) {
        F.begin(0.6);
        const px = x + R.g() * 0.08 * s,
          pz = z + R.g() * 0.08 * s,
          b = R() * TAU,
          l = R.range(0.015, 0.03) * s;
        seg(
          G(px, pz, 0.001),
          G(px + Math.cos(b) * l, pz + Math.sin(b) * l, 0.001),
          0.0011 * s,
          0.0008 * s,
          R() < 0.5 ? [0.3, 0.2, 0.12] : [0.16, 0.17, 0.1],
          R.range(0.8, 1.2),
          M_WOOD,
        );
      }
    },
    leaf(x, z, a) {
      F.begin(1.5);
      const L = R.range(0.025, 0.045) * s,
        w = L * 0.3,
        c = R.pick([
          [0.4, 0.28, 0.14],
          [0.32, 0.22, 0.13],
          [0.45, 0.34, 0.18],
        ]),
        k = R.range(0.8, 1.15),
        ca = Math.cos(a),
        sa = Math.sin(a);
      const P = (u, v, up) => G(x + ca * u * L - sa * v * w, z + sa * u * L + ca * v * w, up * s);
      for (const v of [-1, 0, 1]) {
        const m = P(0.45, v * 0.7, 0.004 + Math.abs(v) * 0.006);
        seg(P(0, 0, 0.003), m, w * 0.2, w * 0.36, c, k * (v ? 0.9 : 1.05), M_LEAF);
        seg(m, P(1 - Math.abs(v) * 0.25, v * 0.3, 0.01), w * 0.36, w * 0.1, c, k, M_LEAF);
      }
      seg(P(0, 0, 0.003), P(-0.3, 0.1, 0.002), 0.001 * s, 0.0008 * s, c, 0.8, M_WOOD);
    },
    curl(x, z, a) {
      F.begin(3);
      const L = R.range(0.04, 0.055) * s,
        rad = R.range(0.007, 0.009) * s,
        ca = Math.cos(a),
        sa = Math.sin(a),
        y0 = g(x, z) + rad * 0.8,
        tilt = R.g() * 0.15;
      const P = (u, th, rr = rad) => {
        const o = Math.cos(th) * rr;
        return [x + ca * u - sa * o, y0 + Math.sin(th) * rr + u * tilt, z + sa * u + ca * o];
      };
      const c = R.pick([
          [0.5, 0.44, 0.37],
          [0.46, 0.38, 0.3],
        ]),
        k = R.range(0.9, 1.1);
      for (let i = 0; i < 9; i++) {
        const th = (i / 9) * 5.6 + 0.2,
          rr = rad * (0.75 + 0.04 * i),
          l0 = (-L / 2) * R.range(0.6, 1),
          l1 = (L / 2) * R.range(0.6, 1),
          inner = i < 2;
        const m = P(R.g() * L * 0.1, th + 0.15, rr * 1.1),
          col = inner ? [0.36, 0.22, 0.13] : c,
          kk = k * (0.75 + 0.35 * Math.sin(th));
        seg(P(l0, th, rr * 0.7), m, rad * 0.25, rad * 0.45, col, kk, M_LEAF);
        seg(m, P(l1, th + 0.3, rr * 0.8), rad * 0.45, rad * 0.2, col, kk * 0.95, M_LEAF);
      }
      for (let i = 0; i < 4; i++) {
        const u = R.range(-0.3, 0.3) * L,
          th = R.range(0.6, 2.6);
        seg(
          P(u, th, rad * 1.5),
          P(u + 0.003, th + 0.7, rad * 1.5),
          0.0015 * s,
          0.0012 * s,
          [0.12, 0.1, 0.09],
          1,
          M_WOOD,
        );
      }
    },
    cane(x, z, a) {
      F.begin(3);
      const L = R.range(0.1, 0.16) * s,
        c = R.pick(LIT),
        k = R.range(0.85, 1.1),
        r = 0.0017 * Math.sqrt(s),
        lift = R.range(0.004, 0.012) * s,
        bend = R.int(2, 4);
      let p = G(x, z, r);
      for (let i = 0; i < 6; i++) {
        a += i === bend ? (R() < 0.5 ? 1 : -1) * R.range(0.3, 0.7) : R.g() * 0.04;
        x += (Math.cos(a) * L) / 6;
        z += (Math.sin(a) * L) / 6;
        const q = G(x, z, r + lift * (i < bend ? (i + 1) / bend : Math.max(0, 1 - (i + 1 - bend) / (6 - bend))));
        seg(p, q, r, r, i === bend ? mix3(c, NODE, 0.4) : c, k, M_FINE);
        p = q;
      }
      for (let i = 0; i < 7; i++) {
        const e = a + (i % 2 ? 0.5 : -0.5),
          q = [p[0] + Math.cos(a) * 0.007 * s, p[1], p[2] + Math.sin(a) * 0.007 * s];
        seg(p, q, r * 0.6, r * 0.6, c, k * 0.8, M_FINE);
        seg(
          q,
          [q[0] + Math.cos(e) * 0.016 * s, q[1] + 0.004, q[2] + Math.sin(e) * 0.016 * s],
          0.0022 * s,
          0.0009 * s,
          R.pick(SEEDC),
          k * R.range(0.8, 1.2),
          M_SEED,
        );
        p = q;
      }
    },
    dryLeaf(x, z, a) {
      F.begin(3);
      const L = R.range(0.035, 0.05) * s,
        w = L * 0.34,
        c = R.pick([
          [0.34, 0.21, 0.1],
          [0.28, 0.17, 0.09],
          [0.4, 0.27, 0.13],
        ]),
        k = R.range(0.85, 1.15),
        ca = Math.cos(a),
        sa = Math.sin(a),
        cup = R.range(0.008, 0.016);
      const P = (u, v, up) =>
        G(x + ca * u * L - sa * v * w, z + sa * u * L + ca * v * w, (up + cup * v * v + cup * u * u) * s);
      for (const v of [-1, -0.5, 0, 0.5, 1]) {
        const m = P(0.4, v * 0.8, 0.004),
          e = P(1 - Math.abs(v) * 0.35, v * 0.4, 0.004);
        seg(P(0, 0, 0.004), m, w * 0.15, w * 0.3, c, k * (1 + v * 0.15), M_LEAF);
        seg(m, e, w * 0.3, w * 0.08, c, k * (0.9 + v * 0.15), M_LEAF);
      }
      seg(P(0, 0, 0.004 + w * 0.3), P(0.9, 0, 0.006 + w * 0.15), 0.0012 * s, 0.0006 * s, c, 0.6, M_WOOD);
      seg(P(0, 0, 0.004), P(-0.35, 0.15, 0.002), 0.0014 * s, 0.001 * s, c, 0.7, M_WOOD);
    },
    drift5(x, z, a) {
      const c = R.pick(SCALE),
        n = R.int(14, 24);
      for (let i = 0; i < n; i++) {
        F.begin(1.2);
        const u = R.g() * 0.09 * s,
          v = R.g() * 0.05 * s,
          px = x + Math.cos(a) * u - Math.sin(a) * v,
          pz = z + Math.cos(a) * v + Math.sin(a) * u,
          b = R() * TAU,
          k = R.range(0.75, 1.3);
        const l = R.logn(0.006, 0.25, 0.004, 0.009) * s,
          up = R() < 0.35 ? l * 0.8 : 0.004,
          A = G(px, pz, 0.002),
          D = (o, f) => G(px + Math.cos(b + o) * l * f, pz + Math.sin(b + o) * l * f, up);
        if (R() < 0.2) {
          seg(A, D(0, 0.7), l * 0.35, l * 0.25, WING, k, M_SEED);
          continue;
        }
        const cc = R() < 0.7 ? c : R.pick(SCALE);
        seg(A, D(0, 1), l * 0.34, l * 0.26, cc, k, M_SEED);
        seg(D(0, 0.4), D(1.3, 0.8), l * 0.3, l * 0.22, cc, k * 1.15, M_SEED);
        seg(D(0, 0.4), D(-1.3, 0.8), l * 0.3, l * 0.22, cc, k * 0.85, M_SEED);
      }
    },
    plumes(x, z, a, n = R.int(3, 6)) {
      for (let i = 0; i < n; i++) {
        F.begin(0.8);
        let px = x + R.g() * 0.08 * s,
          pz = z + R.g() * 0.08 * s,
          b = R() * TAU;
        const k = R.range(0.85, 1.15),
          turn = R.range(0.3, 0.8) * (R() < 0.5 ? 1 : -1);
        let p = G(px, pz, 0.002);
        seg(
          p,
          G(px - Math.cos(b) * 0.005 * s, pz - Math.sin(b) * 0.005 * s, 0.002),
          0.0018 * s,
          0.001 * s,
          [0.2, 0.13, 0.09],
          k,
          M_SEED,
        );
        for (let j = 0; j < 4; j++) {
          b += turn * (0.5 + j * 0.4);
          px += Math.cos(b) * 0.009 * s;
          pz += Math.sin(b) * 0.009 * s;
          const q = G(px, pz, 0.003 + j * 0.001);
          seg(p, q, 0.0011 * s, 0.0009 * s, [0.4, 0.34, 0.27], k, M_FINE, 0.7);
          p = q;
        }
      }
    },
    stubs(x, z, a, n = R.int(3, 7)) {
      const c = mix3(R.pick(STRAW), R.pick(LIT), 0.6);
      for (let i = 0; i < n; i++) {
        F.begin(1);
        const px = x + R.g() * 0.05 * s,
          pz = z + R.g() * 0.05 * s,
          L = R.range(0.03, 0.09) * s,
          b = R() < 0.6 ? a + R.g() * 0.6 : R() * TAU;
        const P = curve(R, G(px, pz, -0.01), b, R.range(0.2, 0.9), L, 3, R.range(0.4, 1.6), {
          kink: R() < 0.3 ? 0.6 : 0,
          ground: g,
        });
        const r = R.range(0.0012, 0.0018) * Math.sqrt(s),
          k = R.range(0.8, 1.1);
        for (let j = 0; j < 3; j++) {
          const q = P[j + 1];
          q[1] = Math.max(q[1], g(q[0], q[2]) + 0.002);
          seg(P[j], q, r * (1 - j * 0.25), r * (0.75 - j * 0.25), c, k, M_FINE);
        }
        if (R() < 0.4) {
          const q = P[3],
            hr = R.range(0.0014, 0.0024) * Math.sqrt(s);
          seg(q, [q[0], q[1] + hr * 3.2, q[2]], hr, hr * 0.5, R.pick(SCALE), k, M_SEED);
        }
      }
    },
  };
  return K;
}
