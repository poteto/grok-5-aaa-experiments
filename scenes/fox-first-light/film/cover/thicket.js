import {
  TAU,
  GOLDEN,
  clamp,
  lerp,
  sstep,
  mix3,
  nrm,
  spin,
  mad,
  dirAT,
  M_GRASS,
  M_WOOD,
  M_SEED,
  Fibers,
} from './util.js';

export const SPECIES = {
  hazel: {
    n: [4, 7],
    girth: 0.0062,
    base: 0.22,
    splay: 0.45,
    rise: 0.1,
    sag: 0.05,
    crook: 0.13,
    ang: [0.55, 1.0],
    len: [0.3, 0.62],
    kids: 4.2,
    t0: 0.16,
    zig: 0.05,
    fork: 0.5,
    reach: 0.8,
    old: [0.15, 0.125, 0.105],
    young: [0.19, 0.135, 0.1],
  },
  dogwood: {
    n: [6, 10],
    girth: 0.005,
    base: 0.4,
    splay: 0.5,
    rise: 0.12,
    sag: 0.07,
    crook: 0.09,
    ang: [0.5, 0.85],
    len: [0.3, 0.55],
    kids: 4.2,
    t0: 0.15,
    zig: 0.0,
    opp: 1,
    fork: 0.2,
    reach: 0.5,
    old: [0.15, 0.115, 0.1],
    young: [0.21, 0.13, 0.105],
  },
  willow: {
    n: [4, 8],
    girth: 0.0056,
    base: 0.2,
    splay: 0.55,
    rise: 0.09,
    sag: 0.09,
    crook: 0.08,
    ang: [0.35, 0.7],
    len: [0.4, 0.75],
    kids: 3.8,
    t0: 0.18,
    zig: 0.0,
    fork: 0.4,
    reach: 0.9,
    old: [0.16, 0.14, 0.105],
    young: [0.26, 0.2, 0.12],
  },
  thorn: {
    n: [2, 4],
    girth: 0.0075,
    base: 0.15,
    splay: 0.38,
    rise: 0.06,
    sag: 0.04,
    crook: 0.18,
    ang: [0.8, 1.25],
    len: [0.3, 0.6],
    kids: 5.0,
    t0: 0.15,
    zig: 0.12,
    fork: 0.7,
    reach: 1.0,
    old: [0.13, 0.125, 0.125],
    young: [0.17, 0.155, 0.15],
  },
  birch: {
    n: [1, 3],
    girth: 0.0065,
    base: 0.12,
    splay: 0.22,
    rise: 0.1,
    sag: 0.13,
    crook: 0.12,
    ang: [0.65, 1.1],
    len: [0.28, 0.5],
    kids: 5.2,
    t0: 0.14,
    zig: 0.07,
    fork: 0.35,
    reach: 0.7,
    old: [0.17, 0.13, 0.115],
    young: [0.15, 0.1, 0.1],
  },
  cane: {
    n: [3, 6],
    girth: 0.0048,
    base: 0.45,
    splay: 0.6,
    rise: 0.05,
    sag: 0.16,
    crook: 0.1,
    ang: [0.6, 1.0],
    len: [0.2, 0.4],
    kids: 4.0,
    t0: 0.2,
    zig: 0.06,
    fork: 0.1,
    reach: 0.6,
    old: [0.17, 0.12, 0.115],
    young: [0.22, 0.15, 0.15],
  },
};
const DEAD = [0.24, 0.22, 0.2];

export function growClump(R, o) {
  const S = SPECIES[o.sp],
    H = o.h,
    out = [];
  const budget = o.budget || 600,
    segL = o.seg || 0.16,
    maxD = o.depth ?? 3,
    gk = o.girthK || 1;
  const lean = o.lean ?? R() * TAU,
    leanK = R.range(0.1, 0.35);
  const ns = o.stems || R.int(S.n[0], S.n[1]);
  const tone = R.range(0.85, 1.15),
    hue = R.range(-0.08, 0.08);
  const old = [S.old[0] * tone * (1 + hue), S.old[1] * tone, S.old[2] * tone * (1 - hue)];
  const young = [S.young[0] * tone * (1 + hue), S.young[1] * tone, S.young[2] * tone * (1 - hue)];
  let used = 0;
  const coreR = H * (0.16 + S.splay * 0.3),
    maxR = (o.reach ?? 0.25 + S.splay * 0.4) * H + S.base * 0.6,
    maxY = H * 1.12;
  const branch = (p, d, L, r0, lvl, dead, cap, opt = {}) => {
    const n = clamp(
      Math.round(L / (segL * (lvl === 0 ? 1 : lvl === 1 ? 1.1 : 1.5))),
      lvl >= 2 ? 2 : 4,
      lvl === 0 ? 16 : lvl === 1 ? 8 : 4,
    );
    const st = L / n,
      g = Math.min(2.5, st / 0.15);
    const pts = new Float32Array((n + 1) * 4);
    let x = p[0],
      y = p[1],
      z = p[2],
      dx = d[0],
      dy = d[1],
      dz = d[2];
    let wx = 0,
      wy = 0,
      wz = 0;
    const ck = S.crook * (lvl ? 1.15 : 0.8) * Math.sqrt(g);
    const rise = S.rise * g * (lvl === 0 ? 1 : lvl === 1 ? 0.8 : 0.5) * R.range(0.5, 1.5);
    const sag =
      S.sag *
      g *
      (lvl === 0 ? (o.sp === 'cane' ? 1 : 0.25) : lvl === 1 ? 0.7 : 1.1) *
      R.range(0.3, 1.7) *
      (opt.sag || 1);
    const tip =
      dead && opt.brk ? r0 * 0.6 : Math.max(0.0013 * gk, Math.min(r0 * 0.6, (lvl === 0 ? 0.002 : 0.0016) * gk));
    const rad = (t) => tip + (r0 - tip) * Math.pow(1 - t, lvl === 0 ? 1.3 : 1.0);
    pts[0] = x;
    pts[1] = y;
    pts[2] = z;
    pts[3] = r0;
    const crookAt = lvl < 2 && R() < 0.75 ? 1 + ((R() * (n - 1)) | 0) : -1;
    let side = R() < 0.5 ? 1 : -1;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      wx = wx * 0.7 + R.gauss() * ck * 0.5;
      wy = wy * 0.7 + R.gauss() * ck * 0.35;
      wz = wz * 0.7 + R.gauss() * ck * 0.5;
      let ex = dx + wx,
        ey = dy + wy + rise * (1 - t * 0.6) - sag * (0.2 + t),
        ez = dz + wz;
      if (i === crookAt) {
        const a = R() * TAU,
          m = S.crook * R.range(1.5, 3);
        ex += Math.cos(a) * m;
        ez += Math.sin(a) * m;
        ey += R.gauss() * m * 0.5;
      }
      if (y < 0.08 && ey < 0.1 && i > 2) ey += 0.5;
      const rr0 = Math.hypot(x, z);
      if (rr0 > maxR * 0.7) {
        const q = (rr0 / maxR - 0.7) * 1.5 * g;
        ex -= (x / rr0) * q;
        ez -= (z / rr0) * q;
        ey += q * 0.5;
      }
      [dx, dy, dz] = nrm(ex, ey, ez);
      side = -side;
      const zz = S.zig * side * (lvl ? 1 : 0.4);
      x += (dx + dz * zz) * st;
      y += dy * st;
      z += (dz - dx * zz) * st;
      pts[i * 4] = x;
      pts[i * 4 + 1] = y;
      pts[i * 4 + 2] = z;
      pts[i * 4 + 3] = rad(t);
    }
    used += n;
    const v = R.range(0.8, 1.2),
      yk = clamp(lvl / 2.5, 0, 1);
    const b = {
      p: pts,
      n,
      lvl,
      L,
      dead,
      keep: lvl === 0 ? -1 : R(),
      c0: dead ? mix3(DEAD, DEAD, 0, v) : mix3(old, young, yk * 0.7, v),
      c1: dead ? mix3(DEAD, DEAD, 0, v * 1.1) : mix3(old, young, 0.45 + yk * 0.55, v * 1.08),
    };
    out.push(b);
    if (lvl >= maxD || L < 0.12 || (opt.brk && R() < 0.6)) return b;
    const at = (t) => {
      const f = clamp(t, 0, 1) * n,
        i = Math.min(n - 1, f | 0),
        u = f - i,
        a = i * 4,
        c = a + 4;
      return {
        i,
        p: [lerp(pts[a], pts[c], u), lerp(pts[a + 1], pts[c + 1], u), lerp(pts[a + 2], pts[c + 2], u)],
        d: nrm(pts[c] - pts[a], pts[c + 1] - pts[a + 1], pts[c + 2] - pts[a + 2]),
        r: lerp(pts[a + 3], pts[c + 3], u),
      };
    };
    if (lvl < 2 && !opt.sub && L > 0.5 && R() < S.fork * (lvl ? 0.5 : 1) && used < cap) {
      const t = R.range(0.2, 0.55),
        a = at(t),
        e = spin(a.d, R.range(0.4, 0.7), R() * TAU);
      const fl = Math.min(L * (1 - t) * R.range(0.6, 1.0), Math.max(0.2, (maxY - a.p[1]) * 1.05));
      const sh = 0.18;
      for (let i = a.i + 1; i <= n; i++) {
        const q = (i - a.i) * st;
        pts[i * 4] -= (e[0] - a.d[0]) * q * sh * 1.5;
        pts[i * 4 + 2] -= (e[2] - a.d[2]) * q * sh * 1.5;
        pts[i * 4 + 3] *= 0.85;
      }
      branch(
        a.p,
        nrm(e[0], e[1] + 0.15, e[2]),
        fl,
        a.r * 0.8,
        lvl + (lvl ? 1 : 0) || 0,
        dead,
        used + (cap - used) * 0.4,
        { sub: 1 },
      );
    }
    let k = Math.round(
      L * S.kids * (lvl === 0 ? 1 : lvl === 1 ? 1.5 : 2.2) * (o.dens || 1) * (dead ? 0.4 : 1) * R.range(0.7, 1.3),
    );
    if (lvl === 0) k = Math.max(3, k);
    const t0 = lvl === 0 ? S.t0 * R.range(0.6, 1.5) : 0.15;
    const bursts = [R.range(t0, 0.6), R.range(0.5, 0.9)];
    let az = R() * TAU;
    const ts = [];
    for (let i = 0; i < k; i++)
      ts.push(clamp(R() < 0.5 ? bursts[i & 1] + R.gauss() * 0.12 : t0 + (0.95 - t0) * R(), t0, 0.95));
    ts.sort((p, q) => p - q);
    for (let i = 0; i < ts.length; i++) {
      if (used >= cap) break;
      const t = ts[i],
        a = at(t);
      az += S.opp ? 1.57 + R.gauss() * 0.3 : 2.4 + R.gauss() * 0.8;
      const pairs = S.opp && R() < 0.7 ? 2 : 1;
      for (let q = 0; q < pairs; q++) {
        let e = spin(a.d, R.range(S.ang[0], S.ang[1]) * (1.15 - 0.4 * t), az + q * Math.PI);
        e = nrm(
          e[0] + Math.cos(lean) * leanK,
          e[1] + (lvl === 0 ? 0.15 : 0.1) + (e[1] < -0.3 ? 0.5 : 0),
          e[2] + Math.sin(lean) * leanK,
        );
        const rr = Math.hypot(a.p[0], a.p[2]) / coreR;
        let len = L * lerp(S.len[0], S.len[1], R() * R() * 0.6 + R() * 0.4) * (1.25 - 0.6 * t);
        len = Math.min(
          len,
          H * 0.5,
          Math.max(0.1, (maxY - a.p[1]) / Math.max(0.35, e[1])),
          Math.max(0.1, (maxR * 1.15 - Math.hypot(a.p[0], a.p[2])) * 1.3),
        );
        len = Math.max(0.07, len);
        const rc = Math.max(0.0018 * gk, Math.min(a.r * 0.8, (0.0014 + len * S.girth * 0.8) * gk));
        const share = ((cap - used) / Math.max(1, ts.length - i)) * (rr > 1.2 ? 0.7 : 1.3);
        branch(a.p, e, len, rc, lvl + 1, dead, used + Math.max(3, share * 1.6));
      }
    }
    return b;
  };
  for (let i = 0; i < ns; i++) {
    const a = R() * TAU,
      off = (S.base + 0.1) * Math.sqrt(R()) * (0.7 + H * 0.4);
    const u = i === 0 ? 1 : R();
    const L = H * (0.45 + 0.65 * Math.pow(u, 1.1)) * (o.sp === 'cane' ? 1.25 : 1.0);
    const b = R() < 0.55 ? lean + R.gauss() * 1.0 : a + R.gauss() * 1.1;
    let tilt = S.splay * (0.1 + 1.0 * R() * R()) * (1.2 - 0.5 * u);
    const dead = i > 0 && R() < 0.14,
      brk = dead && R() < 0.6;
    let sag = 1;
    if (i === 1 && R() < S.reach * 0.4) {
      tilt = R.range(0.45, 0.65);
      sag = 1.4;
    }
    const r0 = (0.002 + L * S.girth) * gk * R.range(0.8, 1.2) * (0.6 + 0.5 * u);
    const cap = used + ((budget - used) / (ns - i)) * (0.7 + 0.6 * u);
    branch(
      [Math.cos(a) * off, -0.12, Math.sin(a) * off],
      nrm(Math.cos(b) * tilt, 1, Math.sin(b) * tilt),
      (brk ? L * 0.5 : L) + 0.12,
      r0,
      0,
      dead,
      Math.min(cap, budget * 1.05),
      { sag, brk },
    );
  }
  let guard = 0;
  while (used < budget * 0.9 && guard++ < 400 && out.length) {
    const b = out[(R() * out.length) | 0];
    if (b.dead || b.lvl >= maxD || (b.lvl === 0 && R() < 0.6)) continue;
    const i = 1 + ((R() * (b.n - 1)) | 0),
      q = i * 4,
      P = b.p;
    const rr = Math.hypot(P[q], P[q + 2]) / coreR;
    if (rr > 1.3 && R() < 0.7) continue;
    const d = nrm(P[q] - P[q - 4], P[q + 1] - P[q - 3], P[q + 2] - P[q - 2]);
    let e = spin(d, R.range(0.45, 0.95), R() * TAU);
    e = nrm(e[0], e[1] + 0.25, e[2]);
    const len = clamp(b.L * R.range(0.4, 1.0), 0.1, 0.6);
    branch(
      [P[q], P[q + 1], P[q + 2]],
      e,
      len,
      Math.max(0.0016 * gk, Math.min(P[q + 3] * 0.85, (0.0014 + len * 0.005) * gk)),
      Math.max(2, b.lvl + 1) > maxD ? maxD : Math.max(2, b.lvl + 1),
      false,
      used + 8,
    );
  }
  return { out, used, coreR };
}

function emitClump(F, G, h, k = 1, rk = 1) {
  for (const b of G.out) {
    F.begin(b.lvl === 0 ? 2.5 : b.lvl === 1 ? 1.6 : 1);
    const Q = b.p;
    for (let i = 0; i < b.n; i++) {
      const a = i * 4,
        c = a + 4,
        t = (i + 0.5) / b.n,
        d = Math.hypot(Q[c] / G.coreR, (Q[c + 1] - h * 0.5) / (h * 0.6), Q[c + 2] / G.coreR);
      F.put(
        Q[a],
        Q[a + 1],
        Q[a + 2],
        Q[c],
        Q[c + 1],
        Q[c + 2],
        Math.min(Q[a + 3], 0.014) * rk,
        Math.min(Q[c + 3], 0.014) * rk,
        mix3(b.c0, b.c1, t),
        k,
        M_WOOD,
        0.006 * Math.max(0, Q[a + 1]),
        0.006 * Math.max(0, Q[c + 1]),
        1,
        0.62 + 0.38 * sstep(0.2, 1.3, d),
      );
    }
  }
}

const PAL = [
  [0.34, 0.28, 0.21],
  [0.28, 0.235, 0.18],
  [0.39, 0.34, 0.27],
  [0.31, 0.25, 0.18],
  [0.32, 0.29, 0.25],
  [0.35, 0.27, 0.19],
];

function blade(F, R, x, z, h, az, form, c, k, rk = 1, n = 5, head = 0) {
  let th,
    dr,
    len = h;
  if (form === 0) {
    th = R.range(0.08, 0.4);
    dr = R.range(0.2, 0.7);
    len *= 1.1;
  } else if (form === 1) {
    th = R.range(0.3, 0.75);
    dr = R.range(1.0, 1.8);
    len *= 1.5;
  } else if (form === 2) {
    th = R.range(0.8, 1.15);
    dr = R.range(0.4, 0.8);
    len *= 1.8;
  } else {
    th = R.range(0.1, 0.4);
    dr = 0.3;
    len *= 1.4;
  }
  const st = len / n,
    rad = R.range(0.002, 0.0034) * rk,
    tw = R.g() * 0.1,
    sw = form === 2 ? 0 : 0.02 * len;
  let y = -0.03,
    r = rad,
    d = [0, 1, 0];
  F.begin(form === 0 ? 2 : 1);
  for (let i = 0; i < n; i++) {
    const t = i / n,
      t1 = (i + 1) / n;
    d = dirAT(az, th);
    const nx = x + d[0] * st,
      ny = Math.max(-0.01, y + d[1] * st),
      nz = z + d[2] * st,
      r1 = rad * (1 - 0.78 * t1);
    F.put(x, y, z, nx, ny, nz, r, r1, c, k * (0.75 + 0.35 * t), M_GRASS, sw * t * t, sw * t1 * t1, 1, lerp(0.6, 1, t1));
    x = nx;
    y = ny;
    z = nz;
    r = r1;
    az += tw;
    th = Math.min(2.3, th + (dr / n) * (0.4 + 1.2 * t));
    if (form === 3 && i === (n >> 1) - 1) {
      th += R.range(1.0, 1.6);
      az += R.g() * 0.5;
    }
  }
  if (head) {
    const p = [x, y, z],
      hl = Math.min(0.07, len * 0.16),
      hr = 0.0032 * rk;
    F.seg(mad(p, d, -hl * 0.5), mad(p, d, hl * 0.3), hr * 0.7, hr, c, k * 0.95, M_GRASS, sw, sw, 0.85);
    F.seg(mad(p, d, hl * 0.3), mad(p, d, hl), hr, hr * 0.3, c, k, M_GRASS, sw, sw, 0.8);
  }
}

function tuft(F, R, x, z, h, nb, lean, o = {}) {
  const base = o.c || R.pick(PAL),
    rk = o.rk || 1,
    n = o.n || 5,
    sp = 0.03 + h * 0.18;
  for (let i = 0; i < nb; i++) {
    const u = R(),
      form = u < 0.4 ? 0 : u < 0.75 ? 1 : u < 0.9 ? 2 : 3;
    blade(
      F,
      R,
      x + R.g() * sp,
      z + R.g() * sp,
      h * R.logn(0.85, 0.35, 0.4, 1.5),
      R() < 0.6 ? lean + R.g() * 0.7 : R() * TAU,
      form,
      R() < 0.5 ? base : R.pick(PAL),
      R.range(0.65, 1.2),
      rk,
      n,
      form === 0 && R() < 0.4,
    );
  }
}

function rasp(F, R, x, z, h, lean, rk = 1, n = 7) {
  F.begin(2);
  const old = R() < 0.45,
    c = old ? [0.17, 0.135, 0.12] : [0.19, 0.135, 0.125],
    k = R.range(0.85, 1.15);
  const L = h * R.range(0.6, 1.25) * 1.15,
    st = L / n,
    r0 = (0.0032 + L * 0.002) * rk,
    bend = R.range(0.3, 1.1) * (old ? 1.2 : 0.8);
  let a = lean + R.g() * 1.1,
    th = R.range(0.05, 0.5),
    p = [x, -0.04, z];
  for (let i = 0; i < n; i++) {
    const t = i / n,
      t1 = (i + 1) / n;
    th += (bend / n) * (0.4 + 1.2 * t) + R.g() * 0.06;
    a += R.g() * 0.08;
    const d = dirAT(a, th),
      q = mad(p, d, st);
    F.put(
      p[0],
      p[1],
      p[2],
      q[0],
      q[1],
      q[2],
      r0 * (1 - 0.75 * t),
      r0 * (1 - 0.75 * t1),
      c,
      k * (0.8 + 0.35 * t),
      M_WOOD,
      0.01 * t * L,
      0.01 * t1 * L,
      1,
      0.7 + 0.3 * t,
    );
    if (old && i > n * 0.3 && R() < 0.8) {
      const e = spin(d, R.range(0.6, 1.0), i * 2.4 + R()),
        l2 = R.range(0.08, 0.22),
        m = mad(q, e, l2 * 0.6);
      m[1] += 0.02;
      const f = mad(m, e, l2 * 0.5);
      f[1] -= 0.02;
      F.seg(q, m, 0.0018 * rk, 0.0013 * rk, c, k, M_WOOD, 0.01);
      F.seg(m, f, 0.0013 * rk, 0.0008 * rk, c, k, M_WOOD, 0.012);
      if (R() < 0.3)
        F.seg(f, [f[0] + 0.01, f[1] - 0.03, f[2]], 0.005 * rk, 0.003 * rk, [0.2, 0.14, 0.09], k, M_SEED, 0.012);
    }
    p = q;
  }
}

function weed(F, R, x, z, h, lean, rk = 1) {
  F.begin(3);
  const L = h * R.range(0.75, 1.25),
    a = lean + R.g() * 0.6,
    c = [0.2, 0.15, 0.11],
    k = R.range(0.85, 1.15);
  let th = R.range(0.02, 0.25),
    p = [x, -0.03, z];
  for (let s = 0; s < 6; s++) {
    const q = mad(p, dirAT(a, th), L / 6);
    F.seg(p, q, (0.0035 - s * 0.0004) * rk, (0.0031 - s * 0.0004) * rk, c, k, M_WOOD, 0.003 * s, 0.003 * s + 0.003);
    if (s >= 3)
      for (let m = 0; m < 4; m++) {
        const b = R() * TAU,
          l2 = R.range(0.04, 0.08),
          o = mix3(p, q, m / 4),
          e = [o[0] + Math.cos(b) * l2 * 0.6, o[1] + l2 * 0.7, o[2] + Math.sin(b) * l2 * 0.6];
        F.seg(o, e, 0.0014 * rk, 0.001 * rk, c, k * 1.1, M_WOOD, 0.015);
        F.seg(
          e,
          [e[0] + Math.cos(b) * l2 * 0.5, e[1] + l2 * 0.1, e[2] + Math.sin(b) * l2 * 0.5],
          0.001 * rk,
          0.0007 * rk,
          c,
          k * 1.2,
          M_WOOD,
          0.015,
        );
      }
    p = q;
    th += R.range(0, 0.08);
  }
}

function umbel(F, R, x, z, h, lean, rk = 1, m = 12) {
  F.begin(3);
  const L = h,
    c = [0.22, 0.18, 0.14],
    r = (0.003 + L * 0.0025) * rk,
    sw = 0.01 * L,
    a = lean + R.g() * 0.5;
  let p = [x, -0.04, z],
    th = R.range(0.05, 0.3),
    d;
  const bend = R.range(0.1, 0.6);
  for (let s = 0; s < 5; s++) {
    d = dirAT(a, th);
    const q = mad(p, d, L / 5);
    F.seg(p, q, r * (1 - s * 0.08), r * (0.92 - s * 0.08), c, 1, M_WOOD, (sw * s) / 5, (sw * (s + 1)) / 5);
    p = q;
    th += bend / 5;
  }
  const R0 = clamp(L * 0.13, 0.06, 0.11);
  for (let j = 0; j < m; j++) {
    const e = spin(d, R.range(0.3, 1.35), j * GOLDEN),
      b = mad(p, e, R0 * R.range(0.8, 1.1));
    F.seg(p, b, r * 0.4, r * 0.3, c, 1.05, M_WOOD, sw, sw);
    if (R() < 0.7)
      for (let q = 0; q < (m > 8 ? 2 : 1); q++)
        F.seg(
          b,
          mad(b, spin(e, 0.8, R() * TAU), 0.014 * rk),
          0.0045 * rk,
          0.003 * rk,
          [0.17, 0.13, 0.1],
          1,
          M_SEED,
          sw,
          sw,
          0.9,
        );
  }
}

export const KINDS = [
  ['hazel', 2.1, 8, 640],
  ['willow', 2.0, 10, 600],
  ['birch', 2.4, 4, 420],
  ['thorn', 1.7, 5, 520],
  ['hazel', 1.5, 8, 480],
  ['willow', 1.4, 10, 460],
  ['dogwood', 1.3, 10, 440],
  ['birch', 1.7, 4, 340],
  ['hazel', 1.0, 7, 320],
  ['willow', 0.95, 8, 300],
  ['thorn', 0.8, 4, 240],
  ['rasp', 0.85, 16, 0],
  ['rasp', 0.6, 13, 0],
  ['weed', 0.8, 7, 0],
  ['umbel', 0.85, 3, 0],
  ['hazel', 0.55, 5, 160],
  ['willow', 0.55, 6, 150],
  ['thorn', 0.45, 3, 110],
  ['cane', 0.6, 7, 160],
];
export function grow(R, i) {
  const [sp, h, n, bud] = KINDS[i],
    F = new Fibers(bud + 400),
    lean = R() * TAU;
  if (bud)
    emitClump(
      F,
      growClump(R, {
        sp,
        h,
        stems: n,
        budget: bud * 0.9,
        seg: 0.12 + h * 0.1,
        depth: h > 0.7 ? 3 : 2,
        girthK: h > 1.2 ? 1.5 : 1.4,
        dens: 1.6,
        lean,
      }),
      h,
    );
  else
    for (let j = 0; j < n; j++) {
      const x = R.g() * 0.2,
        z = R.g() * 0.25;
      if (sp === 'rasp') rasp(F, R, x, z, h, lean, 1.5, 6);
      else if (sp === 'weed') weed(F, R, x, z, h, lean, 1.4);
      else umbel(F, R, x, z, h * (j ? 0.8 : 1), lean);
    }
  const gh = Math.min(0.5, h * 0.6);
  tuft(F, R, 0.05, 0.05, gh, h < 1 ? 14 : 12, lean, { n: 4, rk: 1.1 });
  return F;
}

export const SWARD = [
  [0.24, 26, 0.12],
  [0.32, 34, 0.14],
  [0.4, 32, 0.16],
  [0.32, 14, 0.12],
];
export function sward(R, i) {
  const [h, nb, sp] = SWARD[i],
    F = new Fibers(300),
    lean = R.g() * 0.6,
    c = R.pick(PAL);
  for (let j = 0; j < nb; j++) {
    const stray = R() < 0.12 ? 2.0 : 1,
      a = R.g() * stray,
      b = R.g() * stray,
      core = Math.exp(-(a * a + b * b) * 0.5),
      u = R();
    const form = u < 0.45 ? 0 : u < 0.8 ? 1 : u < 0.92 ? 2 : 3;
    blade(
      F,
      R,
      a * sp * 1.8,
      b * sp,
      h * (0.5 + 0.8 * R() ** 1.3) * (0.65 + 0.45 * core),
      R() < 0.55 ? lean + R.g() * 0.6 : R() * TAU,
      form,
      R() < 0.45 ? c : R.pick(PAL),
      R.range(0.65, 1.2),
      1.15,
      4,
      form === 0 && R() < 0.4,
    );
  }
  if (i === 1 || i === 2)
    emitClump(
      F,
      growClump(R, {
        sp: i === 1 ? 'hazel' : 'cane',
        h: h * 1.1,
        stems: 3,
        budget: 50,
        seg: 0.08,
        depth: 2,
        girthK: 1.1,
      }),
      h,
    );
  return F;
}

export const FAR = [
  [
    ['hazel', 2.0, 7],
    ['willow', 1.5, 7],
    ['rasp', 1.0, 8],
    ['hazel', 1.1, 5],
  ],
  [
    ['willow', 2.3, 7],
    ['thorn', 1.6, 4],
    ['hazel', 1.2, 6],
    ['rasp', 0.9, 8],
  ],
  [
    ['willow', 1.4, 7],
    ['rasp', 1.0, 9],
    ['dogwood', 1.1, 7],
    ['hazel', 0.9, 5],
  ],
];
export function far(R, i) {
  const F = new Fibers(900),
    lean = R() * TAU;
  FAR[i].forEach(([sp, h, n], j) => {
    const x = [0, 0.8, -0.8, 1.5][j] + R.g() * 0.2,
      z = R.g() * 0.6,
      G = new Fibers(300);
    if (sp === 'rasp') for (let q = 0; q < n; q++) rasp(G, R, R.g() * 0.3, R.g() * 0.3, h, lean, 2.6, 4);
    else
      emitClump(
        G,
        growClump(R, { sp, h, stems: n, budget: 150, seg: 0.25 + h * 0.1, depth: 2, girthK: 1.8, dens: 2.0, lean }),
        h,
        1,
        1.2,
      );
    F.append(G, x, 0, z, R() * TAU);
  });
  for (let j = 0; j < 4; j++) tuft(F, R, R.g() * 0.9, R.g() * 0.5, 0.5, 7, lean, { rk: 2.6, n: 3 });
  return F;
}
