import { nrm, spin } from '../geo.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t, k = 1) => [lerp(a[0], b[0], t) * k, lerp(a[1], b[1], t) * k, lerp(a[2], b[2], t) * k];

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
    old: [0.15, 0.095, 0.085],
    young: [0.27, 0.085, 0.065],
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
    young: [0.28, 0.2, 0.09],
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
  const coreR = H * (0.18 + S.splay * 0.35),
    maxR = (o.reach ?? 0.35 + S.splay * 0.6) * H + S.base,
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
    const tip = dead && opt.brk ? r0 * 0.6 : Math.max(0.0007, Math.min(r0 * 0.5, lvl === 0 ? 0.0016 : 0.001));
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
        if (lvl === 0 && R() < 0.15 * S.reach) len *= 1.5;
        len = Math.min(
          len,
          H * 0.6,
          Math.max(0.1, (maxY - a.p[1]) / Math.max(0.35, e[1])),
          Math.max(0.1, (maxR * 1.15 - Math.hypot(a.p[0], a.p[2])) * 1.3),
        );
        len = Math.max(0.07, len);
        const rc = Math.max(0.0011, Math.min(a.r * 0.72, 0.001 + len * S.girth * 0.75 * gk));
        const share = ((cap - used) / Math.max(1, ts.length - i)) * (rr > 1.2 ? 0.7 : 1.3);
        branch(a.p, e, len, rc, lvl + 1, dead, used + Math.max(3, share * 1.6));
      }
    }
    return b;
  };
  for (let i = 0; i < ns; i++) {
    const a = R() * TAU,
      off = S.base * Math.sqrt(R()) * (0.6 + H * 0.3);
    const u = i === 0 ? 1 : R();
    const L = H * (0.3 + 0.8 * Math.pow(u, 1.1)) * (o.sp === 'cane' ? 1.25 : 1.0);
    const b = R() < 0.55 ? lean + R.gauss() * 1.0 : a + R.gauss() * 1.1;
    let tilt = S.splay * (0.15 + 1.3 * R() * R()) * (1.25 - 0.5 * u);
    const dead = i > 0 && R() < 0.14,
      brk = dead && R() < 0.6;
    let sag = 1;
    if (i === 1 && R() < S.reach) {
      tilt = R.range(0.7, 1.1);
      sag = 1.8;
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
      Math.max(0.001, Math.min(P[q + 3] * 0.8, 0.0012 + len * 0.004)),
      Math.max(2, b.lvl + 1) > maxD ? maxD : Math.max(2, b.lvl + 1),
      false,
      used + 8,
    );
  }
  return { out, used, coreR };
}
