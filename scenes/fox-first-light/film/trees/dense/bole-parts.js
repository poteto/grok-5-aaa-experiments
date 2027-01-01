import {
  TAU,
  clamp,
  sat,
  lerp,
  sstep,
  un8,
  sn8,
  tagWord,
  C_CORE,
  C_PLATE,
  C_CURL,
  C_WOOD,
  C_BARE,
  C_BURL,
  C_STUB,
} from './bole-util.js';
import { plateSpan, plateTop } from './bole-crust.js';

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
    this.P.push(p[0], p[1], p[2]);
    this.Q.push(x, y, off, ao, mask);
    return this.P.length / 3 - 1;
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

export function slab(S, p) {
  const { cfg, N2 } = S,
    D = cfg.depth,
    len = p.yb - p.ya;
  const rows = Math.max(5, Math.round(len / cfg.slabStep)),
    across = cfg.slabAcross;
  const pc = new Piece(S, C_PLATE, (p.tone * 8) | 0),
    o = [0, 0];
  const floor = -D * 0.4,
    bev = cfg.bevel,
    und = cfg.under * (0.7 + p.proud);
  const ya = Math.max(p.ya + 0.002, cfg.y0 - 0.05),
    yb = p.yb - 0.002;
  const R = [];
  for (let j = 0; j <= rows; j++) {
    const s = j / rows,
      tt = lerp(s, 0.5 - 0.5 * Math.cos(Math.PI * s), 0.5),
      y = lerp(ya, yb, tt),
      t = (y - p.ya) / len;
    plateSpan(S, p, y, o);
    R.push({ y, t, m: (o[0] + o[1]) / 2, hw: Math.max(0.003, (o[1] - o[0]) / 2) });
  }
  const topAt = (r, u) => floor + plateTop(S, p, clamp(u, -1, 1), r.t);
  const maskAt = (r, u, x) => {
    const isl =
      p.white * 1.25 -
      0.2 -
      0.45 * Math.abs(u) * (1.1 - p.white) +
      (N2.pl(x * 28 + p.seed, r.y * 12, 4096) - 0.5) * 0.9;
    return 1 - sstep(0.4, 0.6, isl);
  };
  const inset = (r) => Math.min(bev, r.hw * 0.4);
  const cols = across + 1;
  for (let j = 0; j <= rows; j++) {
    const r = R[j],
      e = 1 - inset(r) / r.hw;
    for (let c = 0; c <= across; c++) {
      const u = (-1 + (2 * c) / across) * e,
        x = r.m + u * r.hw;
      pc.v(x, r.y, topAt(r, u) - (j === 0 || j === rows ? bev * 0.6 : 0), 1, maskAt(r, u, x));
    }
  }
  pc.grid(0, rows + 1, cols);
  const ring = [];
  for (let j = 0; j <= rows; j++) ring.push([j, 1, 0]);
  for (let c = across - 1; c > 0; c--) ring.push([rows, -1 + (2 * c) / across, 1]);
  for (let j = rows; j >= 0; j--) ring.push([j, -1, 0]);
  for (let c = 1; c < across; c++) ring.push([0, -1 + (2 * c) / across, -1]);
  ring.push(ring[0]);
  const v0 = pc.P.length / 3;
  for (let b = 0; b < 4; b++)
    for (const [j, u, ey] of ring) {
      const r = R[j],
        ins = inset(r),
        e = 1 - ins / r.hw,
        ue = ey ? u * e : u * e,
        top = topAt(r, ue) - (j === 0 || j === rows ? bev * 0.6 : 0);
      const dy = j === 0 ? -1 : j === rows ? 1 : 0,
        sx = ey ? 0 : u;
      let out = 0,
        z = top,
        ao = 1,
        mk = maskAt(r, ue, r.m + ue * r.hw);
      const chip = (N2.pl(r.y * 80 + p.seed + u * 5, b, 4096) - 0.5) * bev;
      if (b === 1) {
        out = ins + chip * 0.6;
        z = top - bev * 0.8;
        ao = 0.9;
        mk = Math.max(mk, 0.5);
      }
      if (b === 2) {
        out = ins * 0.8;
        z = Math.max(-D * 0.6, top - Math.max(bev * 1.5, (top + D * 0.7) * 0.45));
        ao = 0.6;
        mk = 1;
      }
      if (b === 3) {
        out = -Math.min(und, r.hw * 0.5);
        z = -D * 0.8;
        ao = 0.3;
        mk = 1;
      }
      pc.v(r.m + ue * r.hw + sx * out, r.y + dy * out, z, ao, mk);
    }
  const n = ring.length;
  for (let b = 0; b < 3; b++)
    for (let k = 0; k < n - 1; k++) {
      const a = v0 + b * n + k,
        c = a + n;
      pc.I.push(a, c + 1, c, a, a + 1, c + 1);
    }
}

export function curl(S, x, y, len, hgt, dir, o = {}) {
  const { R, N2, cfg } = S;
  const pc = new Piece(S, C_CURL, o.sub ?? R.i(0, 6));
  const ns = cfg.curlSeg,
    nt = clamp(Math.round(hgt / 0.01), 4, 10);
  const roll = o.roll ?? R.r(3, 7),
    lift0 = o.lift ?? R.r(0.4, 1.0),
    seed = R() * 90,
    droop = R.r(-0.2, 0.6),
    twist = R.r(-0.5, 0.5);
  const surf = (xx, yy) => S.samp(S.rad, xx, yy) + clamp(S.samp(S.h, xx, yy), -0.004, 0.01);
  const rad0 = surf(x, y);
  const tear = Array.from({ length: nt + 1 }, (_, j) => 0.75 + 0.35 * N2.n(j * 0.6 + seed, 3));
  const paths = [];
  let reach = 0,
    far = 0;
  for (let j = 0; j <= nt; j++) {
    const v = j / nt - 0.5,
      L = len * (0.55 + 0.45 * Math.sin(Math.PI * (0.15 + 0.7 * (v + 0.5)))) * lerp(1, tear[j], 0.8) * (1 + twist * v);
    const ds = L / ns,
      path = [];
    let a = -0.006,
      z = -0.0015;
    const rl = roll * (1 + twist * v * 1.2);
    for (let i = 0; i <= ns; i++) {
      const t = i / ns;
      path.push([a, z]);
      reach = Math.max(reach, z);
      far = Math.max(far, a);
      const ang = lift0 * sstep(0.02, 0.3, t) + rl * t * t * 1.3;
      a += Math.cos(ang) * ds;
      z += Math.sin(ang) * ds;
    }
    paths.push(path);
  }
  const e0 = Array.from({ length: ns + 1 }, () => R.r(-1, 1)),
    e1 = Array.from({ length: ns + 1 }, () => R.r(-1, 1));
  for (let j = 0; j <= nt; j++) {
    const v = j / nt - 0.5;
    for (let i = 0; i <= ns; i++) {
      const t = i / ns,
        [A, Z] = paths[j][i];
      const taper = 1 - 0.35 * t;
      const rag = (v < 0 ? e0[i] : e1[i]) * 0.05 * hgt * Math.abs(v * 2) ** 2;
      const yy = y + v * hgt * taper + rag - droop * t * t * hgt * 0.6;
      const xx = x + dir * A;
      const rr = i < 3 ? lerp(surf(xx, yy), rad0, i / 3) : rad0;
      pc.v(xx, yy, Z, lerp(0.65, 1, sstep(0, 0.3, t)), t, rr);
    }
  }
  pc.grid(0, nt + 1, ns + 1, dir < 0);
  const mid = paths[nt >> 1];
  S.each(x + dir * far * 0.5, y, far * 0.5 + 0.005, hgt * 0.45, (q, dx) => {
    const a = dx * dir + far * 0.5;
    let z = 0;
    for (const p of mid) if (Math.abs(p[0] - a) < len / ns) z = Math.max(z, p[1]);
    if (z > 0) S.occ[q] = Math.max(S.occ[q], S.h[q] + z);
  });
  if (o.bare !== false) bare(S, x, y, len * R.r(0.8, 1.3), hgt, dir, seed);
  return pc;
}

export function bare(S, x, y, len, hgt, dir, seed) {
  const pc = new Piece(S, C_BARE, (seed | 0) & 7),
    { N2, R } = S;
  const ns = clamp(Math.round(len / 0.01), 5, 12),
    nt = 3,
    sl = R.r(-0.3, 0.3);
  const top = [],
    bot = [];
  for (let i = 0; i <= ns; i++) {
    const t = i / ns,
      w = hgt * 0.5 * Math.pow(1 - t, 0.6) * (0.75 + 0.5 * N2.pl(t * 6 + seed, 2, 4096));
    top.push(w * R.r(0.8, 1.15));
    bot.push(-w * (0.6 + 0.7 * N2.pl(t * 6 + seed, 5, 4096)) * R.r(0.8, 1.15));
  }
  for (let j = 0; j <= nt; j++)
    for (let i = 0; i <= ns; i++) {
      const t = i / ns,
        xx = x + dir * (t * len - 0.004),
        yy = y + lerp(bot[i], top[i], j / nt) + sl * t * hgt;
      pc.v(
        xx,
        yy,
        S.samp(S.h, xx, yy) + (j === 0 || j === nt || i === ns ? -0.0015 : 0.0012),
        lerp(0.6, 1, sstep(0, 0.4, t)),
        t,
      );
    }
  pc.grid(0, nt + 1, ns + 1, dir < 0);
}

export function flap(S, x, y, len, wid, dir) {
  const { R, N2, cfg } = S,
    pc = new Piece(S, C_CURL, 7),
    seed = R() * 80;
  const rows = Math.max(6, Math.round(len / 0.015)),
    cols = 6,
    lift = cfg.flapLift * R.r(0.6, 1.4);
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      yy = y + (t - 0.5) * len,
      env = Math.sin(Math.PI * t) ** 0.7;
    const w = wid * (0.25 + 0.75 * env) * (0.75 + 0.5 * N2.pl(t * 9 + seed, 1, 4096));
    const lf = lift * env * (0.6 + 0.8 * N2.n(t * 3 + seed, 4));
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const xx = x - dir * w * (1 - u) + dir * (N2.pl(t * 14 + seed, 8, 4096) - 0.5) * 0.012 * u;
      const base = S.samp(S.h, x - dir * w, yy);
      const z = Math.max(base, -0.004) - 0.002 + lf * u * u * 1.0 + 0.003 * u;
      pc.v(xx, yy, z, lerp(0.9, 1, u), u * 0.5);
    }
    S.each(x - dir * w * 0.3, yy, w * 0.5, (len / rows) * 0.6, (q) => {
      S.occ[q] = Math.max(S.occ[q], lf * 0.7);
    });
  }
  pc.grid(0, rows + 1, cols + 1, dir < 0);
}

export function stub(S, x, y, pts, r0, r1, o = {}) {
  const { R, N2 } = S,
    pc = new Piece(S, C_STUB, R.i(0, 7)),
    sides = S.cfg.stubSides,
    seed = R() * 50;
  const segL = [];
  let tot = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    segL.push(l);
    tot += l;
  }
  const n = Math.max(5, Math.round(tot / 0.03));
  const at = (s) => {
    let i = 0;
    while (i < segL.length - 1 && s > segL[i]) {
      s -= segL[i];
      i++;
    }
    const t = clamp(s / segL[i], 0, 1),
      a = pts[i],
      b = pts[i + 1];
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const nz = (v) => {
      const l = Math.hypot(...v) || 1;
      return v.map((c) => c / l);
    },
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const jag = [];
  const side = R() * TAU;
  for (let k = 0; k < sides; k++) {
    const th = (k / sides) * TAU;
    jag.push((0.5 + 0.5 * Math.cos(th - side)) * R.r(0.6, 1.6) + (R() < 0.25 ? R.r(0.8, 2.2) : 0));
  }
  const emerge = o.emerge ?? 0.3;
  let A = null;
  const ring = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = t * tot,
      c = at(s),
      c2 = at(Math.min(tot, s + 0.01)),
      c1 = at(Math.max(0, s - 0.01));
    const d = nz([c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]]);
    if (!A) A = nz(cr(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const dt = A[0] * d[0] + A[1] * d[1] + A[2] * d[2];
    A = nz([A[0] - d[0] * dt, A[1] - d[1] * dt, A[2] - d[2] * dt]);
    const B = cr(d, A);
    const e = (t - emerge) * tot;
    const collar = 1 + 0.8 * Math.exp(-Math.max(0, e) / (r0 * 1.5));
    const r = lerp(r0, r1, t) * collar * (1 + 0.08 * Math.sin(t * 9 + seed));
    for (let k = 0; k <= sides; k++) {
      const kk = k % sides,
        th = (kk / sides) * TAU,
        cs = Math.cos(th),
        sn = Math.sin(th);
      const rr = r * (1 + 0.12 * (N2.pn((kk / sides) * 6, t * tot * 30 + seed, 6) - 0.5));
      const ext = i === n ? jag[kk] * r1 * 1.3 : i === n - 1 ? jag[kk] * r1 * 0.4 : 0;
      const p = [0, 1, 2].map((a) => c[a] + (A[a] * cs + B[a] * sn) * rr + d[a] * ext);
      // mask: dark collar near the stem, weathered wood toward the break
      const wood = sstep(0.6, 0.9, t + (N2.pn((kk / sides) * 4, t * 4 + seed, 4) - 0.5) * 0.6);
      pc.w(p, x + cs * r, y + sn * r + e * 0.3, Math.max(0, e), lerp(0.5, 1, sstep(0, r0 * 2, e)), wood);
      if (i === n) ring.push(p);
    }
    if (i === n) {
      const cap = new Piece(S, C_WOOD, 0),
        back = r1 * 0.6;
      const cc = cap.w([c[0] - d[0] * back, c[1] - d[1] * back, c[2] - d[2] * back], x, y, tot, 0.5, 0.5);
      for (let k = 0; k <= sides; k++) cap.w(ring[k], x, y, tot, 0.9, 1);
      for (let k = 0; k < sides; k++) cap.I.push(cc, 1 + k, 2 + k);
    }
  }
  pc.grid(0, n + 1, sides + 1, true);
  pc.noField = true;
  S.each(x, y, r0 * 4, r0 * 4, (q, dx, dy) => {
    const d = Math.hypot(dx, dy) / r0;
    if (d < 1.3) S.occ[q] = Math.max(S.occ[q], Math.min(0.08, tot * 0.5));
  });
  return pc;
}
