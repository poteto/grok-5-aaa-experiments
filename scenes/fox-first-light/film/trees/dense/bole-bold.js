import { TAU, clamp, sat, lerp, sstep, tagWord, C_CURL, C_SNOW, C_ROOT } from './bole-util.js';
import { bare } from './bole-parts.js';

class Piece {
  constructor(S, cls, sub = 0) {
    this.S = S;
    this.m1 = tagWord(cls, sub, S.seedB, S.r0B);
    this.P = [];
    this.Q = [];
    this.I = [];
    S.parts.push(this);
  }
  v(x, y, off, ao = 1, mask = 0, rad) {
    const p = this.S.pos(x, y, off, [0, 0, 0], rad);
    return this.w(p, x, y, off, ao, mask);
  }
  w(p, x, y, off, ao = 1, mask = 0) {
    this.P.push(p[0], p[1], p[2]);
    this.Q.push(x, y, off, ao, mask);
    return this.P.length / 3 - 1;
  }
  grid(v0, rows, cols, flip = false) {
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = v0 + j * cols + i,
          b = a + cols,
          c = b + 1,
          d = a + 1;
        if (flip) this.I.push(a, c, b, a, d, c);
        else this.I.push(a, b, c, a, c, d);
      }
  }
}
const top = (S, x, y) => Math.max(S.samp(S.h, x, y), S.samp(S.occ, x, y));

export function root(S, x, len, r) {
  const { R, N2, C } = S,
    pc = new Piece(S, C_ROOT, 0),
    seed = R() * 50;
  const th0 = (x / C) * TAU,
    cx = S.sampR(S.cx, 0.1),
    cz = S.sampR(S.cz, 0.1),
    r0 = S.samp(S.rad, x, 0.1);
  const n = 12,
    sides = 10,
    bend = R.r(-0.5, 0.5),
    crest = [],
    g = S.cfg.g;
  let px = cx + Math.cos(th0) * r0 * 0.5,
    pz = cz + Math.sin(th0) * r0 * 0.5;
  const L = len + r0 * 0.5;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      th = th0 + bend * t * t + 0.15 * Math.sin(t * 5 + seed);
    if (i) {
      px += (Math.cos(th) * L) / n;
      pz += (Math.sin(th) * L) / n;
    }
    const out = sat((t * L - r0 * 0.4) / len);
    const rr = r * (1 - 0.4 * out) * (1 + 0.1 * Math.sin(t * 11 + seed));
    const y = r * 1.6 * Math.pow(1 - out, 1.6) - rr * 0.4 - sstep(0.3, 1, out) * r * 1.6;
    const sx = -Math.sin(th),
      sz = Math.cos(th);
    for (let k = 0; k <= sides; k++) {
      const a = ((k % sides) / sides) * TAU,
        cs = Math.cos(a),
        sn = Math.sin(a);
      const q = rr * (1 + 0.2 * (N2.pn(((k % sides) / sides) * 5, t * 6 + seed, 5) - 0.5));
      const up = sn > 0 ? sn * 1.25 : sn;
      pc.w(
        [px + sx * cs * q, y + up * q * Math.sqrt(g), pz + sz * cs * q],
        x + cs * q,
        0.2 + t * L,
        0,
        lerp(0.55, 1, sat(sn + 0.5)),
        1,
      );
    }
    crest.push([px, y + rr * 1.2 * Math.sqrt(g), pz, rr, out]);
  }
  pc.grid(0, n + 1, sides + 1);
  pc.noField = true;
  return crest;
}

export function sheet(S, x, y, len, hgt, dir) {
  const { R, N2, cfg } = S,
    pc = new Piece(S, C_CURL, R() < 0.5 ? 2 : 5),
    seed = R() * 90;
  const ns = 16,
    nt = 12,
    roll = R.r(2.6, 4.2),
    lift0 = R.r(0.8, 1.1),
    droop = R.r(0.0, 0.4),
    twist = R.r(-0.6, 0.6);
  const surf = (xx, yy) => S.samp(S.rad, xx, yy) + clamp(S.samp(S.h, xx, yy), -0.004, 0.01);
  const paths = [];
  let far = 0;
  for (let j = 0; j <= nt; j++) {
    const v = j / nt - 0.5,
      L =
        len *
        (0.7 + 0.3 * Math.sin(Math.PI * (0.1 + 0.8 * (v + 0.5)))) *
        (0.85 + 0.3 * N2.n(j * 0.35 + seed, 3)) *
        (1 + twist * v * 0.4);
    const ds = L / ns,
      path = [];
    let a = -0.012,
      z = -0.003;
    for (let i = 0; i <= ns; i++) {
      const t = i / ns;
      path.push([a, z]);
      far = Math.max(far, a);
      const ang = lift0 * sstep(0.03, 0.3, t) + roll * (1 + twist * v * 0.6) * Math.pow(t, 2.0);
      a += Math.cos(ang) * ds;
      z += Math.sin(ang) * ds;
    }
    paths.push(path);
  }
  for (let j = 0; j <= nt; j++) {
    const v = j / nt - 0.5,
      rad0 = surf(x, y + v * hgt);
    for (let i = 0; i <= ns; i++) {
      const t = i / ns,
        [A, Z] = paths[j][i];
      const rag = (N2.pl(i * 0.7 + seed, v < 0 ? 1 : 9, 4096) - 0.5) * 0.2 * hgt * Math.abs(v * 2) ** 2;
      const yy = y + v * hgt * (1 - 0.4 * t) + rag - droop * t * t * hgt * 0.5;
      const xx = x + dir * A,
        wave = 0.006 * Math.sin(v * 9 + t * 5 + seed) * t;
      pc.v(xx, yy, Z + wave, lerp(0.6, 1, sstep(0, 0.35, t)), t, i < 3 ? lerp(surf(xx, yy), rad0, i / 3) : rad0);
    }
  }
  pc.grid(0, nt + 1, ns + 1, dir < 0);
  const mid = paths[nt >> 1];
  S.each(x + dir * far * 0.5, y, far * 0.5 + 0.005, hgt * 0.45, (q, dx) => {
    const a = dx * dir + far * 0.5;
    let z = 0;
    for (const p of mid) if (Math.abs(p[0] - a) < len / ns) z = Math.max(z, p[1]);
    if (z > 0) S.occ[q] = Math.max(S.occ[q], S.h[q] + Math.min(z, 0.06));
  });
  bare(S, x, y, Math.min(S.C * 0.4, len * 1.1), hgt * 0.9, dir, seed);
  return pc;
}

export function plaster(S, x, y, w, h, thick) {
  const { R, N2 } = S,
    pc = new Piece(S, C_SNOW, 0),
    seed = R() * 70;
  const rows = clamp(Math.round(h / 0.015), 8, 30),
    cols = 10;
  const bed = (xx, yy) => {
    let s = 0,
      m = -1;
    for (let k = -1; k <= 1; k++)
      for (let l = -1; l <= 1; l++) {
        const v = top(S, xx + k * 0.02, yy + l * 0.03);
        s += v;
        m = Math.max(m, v);
      }
    return lerp(s / 9, m, 0.6);
  };
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      yy = y + (t - 0.5) * 2 * h;
    const env = Math.pow(Math.sin(Math.PI * t), 0.8) * (1.2 - 0.5 * t);
    const c = x + (N2.n(t * 2.5 + seed, 1) - 0.5) * w * 0.8;
    const wl = w * env * (0.4 + 1.2 * N2.n(t * 7 + seed, 4)),
      wr = w * env * (0.4 + 1.2 * N2.n(t * 7 + seed, 8));
    for (let i = 0; i <= cols; i++) {
      const u = (i / cols) * 2 - 1,
        xx = c + u * Math.max(0.004, u < 0 ? wl : wr);
      const prof = Math.pow(Math.max(0, 1 - u * u), 0.6) * env;
      const lump = 0.5 + 1.0 * N2.n(xx * 16 + seed, yy * 12);
      const z = bed(xx, yy) - 0.012 + (thick * lump + 0.012) * prof + 0.004 * prof;
      pc.v(xx, yy, z, lerp(0.8, 1, prof), prof);
    }
  }
  pc.grid(0, rows + 1, cols + 1);
  return pc;
}

export function lump(S, c, ax, len, wid, hgt, x, y) {
  const { R, N2 } = S,
    pc = new Piece(S, C_SNOW, 0),
    seed = R() * 70,
    n = 10,
    m = 6;
  const l = Math.hypot(ax[0], ax[2]) || 1,
    ux = ax[0] / l,
    uz = ax[2] / l,
    slope = ax[1] / l;
  for (let j = 0; j <= m; j++) {
    const p = j / m,
      el = lerp(-0.5, Math.PI / 2, p),
      rr = Math.cos(el),
      up = Math.sin(el);
    for (let i = 0; i <= n; i++) {
      const a = ((i % n) / n) * TAU,
        k = 0.8 + 0.4 * N2.pn(((i % n) / n) * 5, p * 2 + seed, 5);
      const A = Math.cos(a) * rr * len * k,
        B = Math.sin(a) * rr * wid * k;
      pc.w(
        [c[0] + ux * A - uz * B, c[1] + up * hgt * k + A * slope, c[2] + uz * A + ux * B],
        x,
        y,
        0,
        lerp(0.7, 1, p),
        p,
      );
    }
  }
  pc.grid(0, m + 1, n + 1);
  pc.noField = true;
  return pc;
}

export function scar(S, x, y, len, w, depth, side) {
  const { R, N2 } = S,
    seed = R() * 60,
    drift = R.r(-1, 1) * w * 1.5;
  S.each(x, y, Math.min(S.C / 2, w * 5 + Math.abs(drift)), len * 0.55, (q, dx, dy) => {
    const t = dy / len + 0.5;
    if (t <= 0 || t >= 1) return;
    const env = Math.pow(Math.sin(Math.PI * t), 0.7);
    const c = drift * (t - 0.5) + (N2.pl(t * 4 + seed, 2, 4096) - 0.5) * w * 1.4;
    const hw = w * env * (0.45 + 1.1 * N2.pl(t * 7 + seed, 5, 4096)) + 1e-4;
    const u = ((dx - c) * side) / hw;
    const inside = u > 0 ? sat(1 - u) * 2.5 : sat(1 + u * 0.8);
    const cut = Math.min(1, inside) * env;
    const lip = Math.exp(-(((dx - c) * side - hw - w * 0.5) ** 2) / (w * w * 0.5)) * env;
    S.h[q] -= depth * cut;
    S.rad[q] += depth * 1.3 * lip;
    S.dark[q] = Math.max(S.dark[q], sstep(0.15, 0.4, cut));
    S.knotF[q] = Math.max(S.knotF[q], sstep(0, 0.3, Math.max(cut, lip)));
  });
}
