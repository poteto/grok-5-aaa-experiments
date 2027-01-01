import {
  TAU,
  clamp,
  sat,
  lerp,
  sstep,
  rng,
  un8,
  sn8,
  Noise,
  wrapA,
  Out,
  tagWord,
  C_CORE,
  C_PLATE,
  C_CURL,
  C_WOOD,
  C_BARE,
  C_BURL,
  C_STUB,
} from './bole-util.js';

const b8 = (w, k) => ((w >>> (k * 8)) & 255) / 255;

function baseOf(info, l, o, top) {
  const S = 64,
    M = new info.Mesh();
  const clean = { ...l, ev: [] };
  info.tube(M, info.T, clean, info.LF, { ...o, sides: S, fine: 0.04, fineTop: top + 1 });
  const f = M.v.f,
    u = M.v.u,
    W = S + 1,
    rows = Math.floor(M.v.n / W);
  const P = l.p,
    cum = [0];
  for (let i = 1; i < P.length; i++)
    cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  const at = (s) => {
    let i = 0;
    while (i < P.length - 2 && cum[i + 1] < s) i++;
    const t = clamp((s - cum[i]) / Math.max(1e-6, cum[i + 1] - cum[i]), 0, 1);
    return { c: info.catmull(P, i, t), r: lerp(l.r[i], l.r[i + 1], t) };
  };
  const R = [];
  for (let q = 0; q < rows; q++) {
    const o0 = q * W * 8,
      s = f[o0 + 5],
      { c, r } = at(s),
      rad = new Float32Array(S);
    for (let k = 0; k < S; k++) rad[k] = Math.hypot(f[o0 + k * 8] - c[0], f[o0 + k * 8 + 2] - c[2]);
    R.push({ s, y: f[o0 + 1], c, r, rad, ao: b8(u[o0 + 6], 0), white: b8(u[o0 + 6], 1), cr: b8(u[o0 + 6], 2) });
    if (f[o0 + 1] > top + 0.5) break;
  }
  return { S, R, cum, at, m1: u[7] };
}

export class Stem {
  constructor(info, l, o, cfg, seed) {
    this.info = info;
    this.l = l;
    this.o = o;
    this.cfg = cfg;
    this.r0 = l.r0;
    this.R = rng(seed);
    this.N = new Noise(seed + 11);
    this.N2 = new Noise(seed + 977);
    this.top = cfg.top;
    const B = (this.B = baseOf(info, l, o, this.top));
    this.seedB = (B.m1 >>> 8) & 255;
    this.r0B = (B.m1 >>> 16) & 255;
    this.C = TAU * this.r0;
    const ys = [];
    let y = cfg.y0;
    const yEnd = this.top;
    while (y < yEnd - 1e-4) {
      ys.push(y);
      y += cfg.rowAt(y);
    }
    ys.push(yEnd);
    this.ys = Float32Array.from(ys);
    this.nv = ys.length;
    this.nu = Math.max(48, Math.round(this.C / cfg.du));
    this.du = this.C / this.nu;
    const n = this.nu * this.nv;
    this.n = n;
    this.rad = new Float32Array(n);
    this.h = new Float32Array(n);
    this.dark = new Float32Array(n);
    this.occ = new Float32Array(n).fill(-1);
    this.burlF = new Float32Array(n);
    this.knotF = new Float32Array(n);
    this.ao = new Float32Array(n);
    this.hz0 = new Float32Array(n);
    this.hz1 = new Float32Array(n);
    this.cx = new Float32Array(this.nv);
    this.cz = new Float32Array(this.nv);
    this.rr = new Float32Array(this.nv);
    this.ss = new Float32Array(this.nv);
    this.ao0 = new Float32Array(this.nv);
    this.cos = new Float32Array(this.nu);
    this.sin = new Float32Array(this.nu);
    for (let i = 0; i < this.nu; i++) {
      this.cos[i] = Math.cos((i / this.nu) * TAU);
      this.sin[i] = Math.sin((i / this.nu) * TAU);
    }
    let q = 0;
    for (let j = 0; j < this.nv; j++) {
      const yy = this.ys[j];
      while (q < B.R.length - 2 && B.R[q + 1].y < yy) q++;
      const a = B.R[q],
        b = B.R[q + 1],
        t = clamp((yy - a.y) / Math.max(1e-6, b.y - a.y), 0, 1);
      const s = lerp(a.s, b.s, t),
        { c, r } = B.at(s);
      this.cx[j] = c[0];
      this.cz[j] = c[2];
      this.rr[j] = r;
      this.ss[j] = s;
      this.ao0[j] = lerp(a.ao, b.ao, t);
      for (let i = 0; i < this.nu; i++) {
        const fk = (i / this.nu) * B.S,
          k = Math.floor(fk),
          w = fk - k,
          k1 = (k + 1) % B.S;
        this.rad[j * this.nu + i] = lerp(lerp(a.rad[k], a.rad[k1], w), lerp(b.rad[k], b.rad[k1], w), t);
      }
    }
    this.rad0 = this.rad.slice();
    this.parts = [];
  }
  row(y) {
    const Y = this.ys;
    let lo = 0,
      hi = this.nv - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (Y[m] <= y) lo = m;
      else hi = m;
    }
    return lo;
  }
  fade(y) {
    return 1 - sstep(this.top - this.cfg.fadeLen, this.top - 0.05, y);
  }
  samp(F, x, y) {
    const j = this.row(y),
      j1 = Math.min(this.nv - 1, j + 1),
      t = clamp((y - this.ys[j]) / Math.max(1e-6, this.ys[j1] - this.ys[j]), 0, 1);
    let fi = x / this.du;
    fi = ((fi % this.nu) + this.nu) % this.nu;
    const i = Math.floor(fi) % this.nu,
      i1 = (i + 1) % this.nu,
      w = fi - Math.floor(fi);
    return lerp(
      lerp(F[j * this.nu + i], F[j * this.nu + i1], w),
      lerp(F[j1 * this.nu + i], F[j1 * this.nu + i1], w),
      t,
    );
  }
  sampR(F, y) {
    const j = this.row(y),
      j1 = Math.min(this.nv - 1, j + 1),
      t = clamp((y - this.ys[j]) / Math.max(1e-6, this.ys[j1] - this.ys[j]), 0, 1);
    return lerp(F[j], F[j1], t);
  }
  pos(x, y, off, out, rad) {
    const th = (x / this.C) * TAU,
      r = (rad ?? this.samp(this.rad, x, y)) + off;
    out[0] = this.sampR(this.cx, y) + Math.cos(th) * r;
    out[1] = y;
    out[2] = this.sampR(this.cz, y) + Math.sin(th) * r;
    return out;
  }
  each(x, y, hw, hh, fn) {
    const j0 = this.row(y - hh),
      j1 = Math.min(this.nv - 1, this.row(y + hh) + 1),
      i0 = Math.floor((x - hw) / this.du),
      i1 = Math.min(i0 + this.nu - 1, Math.ceil((x + hw) / this.du));
    for (let j = j0; j <= j1; j++) {
      const dy = this.ys[j] - y;
      for (let i = i0; i <= i1; i++) {
        const ii = ((i % this.nu) + this.nu) % this.nu;
        fn(j * this.nu + ii, i * this.du - x, dy, ii, j);
      }
    }
  }
  nz(N, x, y, sx, sy, off = 0) {
    const P = Math.max(1, Math.round(this.C / sx));
    return N.pn((x / this.C) * P, y / sy + off, P);
  }
  nl(N, x, y, sx, sy, off = 0) {
    const P = Math.max(1, Math.round(this.C / sx));
    return N.pl((x / this.C) * P, y / sy + off, P);
  }
}

export function form(S) {
  const { R, N, cfg, r0, nu, nv, ys, C } = S;
  const pins = S.l.kids
    .filter((k) => !k.c.stub && k.c.p[0][1] < S.top + 1 && k.c.r[0] > 0.012)
    .map((k) => [k.c.p[0][1], k.c.leader ? 0 : 0.35]);
  const amp = (cfg.wander * (0.012 + r0 * 0.2)) / Math.sqrt(cfg.g);
  const across = cfg.face + Math.PI / 2;
  const K = [[0, 0, 0, 0]];
  let side = R() < 0.5 ? -1 : 1;
  for (let y = R.r(0.7, 1.2); y < S.top + 1.2; y += R.r(0.8, 1.6)) {
    if (R() < 0.7) side = -side;
    const a = across + R.r(-0.7, 0.7),
      m = side * R.r(0.5, 1.2);
    K.push([y, Math.cos(a) * m, Math.sin(a) * m, R.g()]);
  }
  const at = (y, c) => {
    let k = 0;
    while (k < K.length - 2 && K[k + 1][0] < y) k++;
    const p0 = K[Math.max(0, k - 1)][c],
      p1 = K[k][c],
      p2 = K[k + 1][c],
      p3 = K[Math.min(K.length - 1, k + 2)][c],
      t = sat((y - K[k][0]) / (K[k + 1][0] - K[k][0]));
    return (
      0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
    );
  };
  S.wx = new Float32Array(nv);
  S.wz = new Float32Array(nv);
  for (let j = 0; j < nv; j++) {
    const y = ys[j];
    let w = sstep(0.1, 0.7, y) * S.fade(y);
    for (const [p, keep] of pins) w *= lerp(keep, 1, sstep(0.0, 0.9, Math.abs(y - p)));
    S.wx[j] = amp * w * at(y, 1);
    S.wz[j] = amp * w * at(y, 2);
    S.cx[j] += S.wx[j];
    S.cz[j] += S.wz[j];
    const g = 1 + cfg.wander * 0.05 * w * clamp(at(y, 3), -1.3, 1.3);
    for (let i = 0; i < nu; i++) S.rad[j * nu + i] *= g;
  }
  for (let y = R.r(0.4, 0.8); y < S.top - 0.5; y += R.r(0.35, 0.9)) {
    const th = cfg.face + (R() < 0.5 ? -1 : 1) * R.r(0.9, 2.2),
      x = (th / TAU) * C,
      w = C * R.r(0.12, 0.22),
      h = R.r(0.12, 0.35),
      a = r0 * (R() < 0.7 ? R.r(0.07, 0.16) : -R.r(0.04, 0.08)) * cfg.wander;
    S.each(x, y, Math.min(w * 2.3, C / 2), h * 2.3, (q, dx, dy) => {
      S.rad[q] += a * Math.exp(-(dx * dx) / (w * w) - (dy * dy) / (h * h));
    });
  }
  const nr = cfg.roots,
    roots = (S.roots = []);
  const a0 = ((across + R.r(-0.3, 0.3)) / TAU) * C;
  for (let k = 0; k < nr; k++)
    roots.push({
      x: a0 + ((k + R.r(-0.25, 0.25)) / nr) * C,
      w: (C / nr) * R.r(0.25, 0.4),
      a: (0.015 + r0 * 0.55) * R.r(0.6, 1.25) * cfg.flare,
      H: (0.18 + r0 * 1.6) * R.r(0.7, 1.4) * (1 + 0.3 * (cfg.bold || 0)),
      tw: (R.r(-0.2, 0.2) * C) / nr,
    });
  for (let j = 0; j < nv; j++) {
    const y = Math.max(0, ys[j]);
    if (y > 2.5) break;
    const even = (0.005 + r0 * 0.12) * cfg.flare * Math.exp(-y / (0.15 + r0 * 1.2));
    for (let i = 0; i < nu; i++) {
      const x = i * S.du;
      let e = 0;
      for (const r of roots) {
        let dx = x - r.x - r.tw * y * 2;
        dx -= C * Math.round(dx / C);
        const w = r.w * (1 + 0.6 * Math.exp(-y / 0.15)),
          d = Math.abs(dx) / w;
        e += r.a * (Math.exp(-d * d * 1.6) * 0.7 + Math.max(0, 1 - d * 0.8) * 0.3) * Math.exp(-y / r.H);
      }
      S.rad[j * nu + i] += e + even;
    }
  }
}

export function burl(S, x, y, w, h, rise) {
  const { R, N2, C } = S,
    lobes = [];
  const nl = R.i(14, 18);
  for (let k = 0; k < nl; k++) {
    const a = R() * TAU,
      d = Math.sqrt(R()) * 0.85;
    lobes.push([Math.cos(a) * d * w, Math.sin(a) * d * h, R.r(0.18, 0.38) * w, R.r(0.4, 1)]);
  }
  const cr = [];
  for (let k = 0; k < 40; k++) cr.push([R.r(-1.2, 1.2) * w, R.r(-1.2, 1.2) * h, R()]);
  const off = R() * 40;
  (S.burls ||= []).push({ x, y, w, h, rise });
  S.each(x, y, Math.min(w * 2.6, C / 2), h * 3.6, (q, dx, dy) => {
    const wob = 1 + 0.3 * (N2.n((dx / w) * 1.3 + off, (dy / h) * 1.3) - 0.5);
    const d = Math.hypot(dx / w, dy / h) * wob;
    const cd = (dx / (w * 1.25)) ** 2 + (dy / (h * (dy < 0 ? 1.9 : 1.5))) ** 2;
    const collar =
      Math.exp(-cd * 1.1) * (1 - sstep(2.2, 3.4, Math.abs(dy / h))) * (1 - sstep(1.8, 2.5, Math.abs(dx / w)));
    const dome = Math.pow(Math.max(0, 1 - d * d * 0.85), 0.9);
    let lb = 0;
    for (const L of lobes) {
      const e = Math.hypot(dx - L[0], dy - L[1]) / L[2];
      if (e < 1) lb = Math.max(lb, L[3] * Math.sqrt(1 - e * e));
    }
    S.rad[q] += rise * (collar * 0.4 + dome * 0.45 + lb * 0.42 * sstep(1.2, 0.8, d));
    if (d > 1.5) return;
    let f1 = 1e9,
      f2 = 1e9,
      id = 0;
    for (const c of cr) {
      const e = Math.hypot(dx - c[0], (dy - c[1]) * 0.8);
      if (e < f1) {
        f2 = f1;
        f1 = e;
        id = c[2];
      } else if (e < f2) f2 = e;
    }
    const crack = 1 - sstep(0.002, 0.004 + S.du * 1.3, f2 - f1),
      on = sstep(1.1, 0.8, d);
    S.h[q] += on * rise * (0.16 * (id - 0.5) - 0.2 * crack);
    S.burlF[q] = Math.max(S.burlF[q], sstep(1.3, 1.0, d));
    const rag = (N2.pl(dx * 30 + off, dy * 18, 4096) - 0.5) * 0.5;
    const core = sstep(1.0, 0.8, d + rag + (id - 0.5) * 0.6);
    S.dark[q] = Math.max(S.dark[q], core * (0.75 + 0.25 * crack), crack * sstep(1.2, 1.0, d + rag));
  });
}

export function knot(S, x, y, w, h, rise, o = {}) {
  const { R, N2, C } = S,
    off = R() * 60,
    brow = o.brow ?? R.r(0.6, 1.3),
    tilt = R.r(-0.1, 0.1),
    asym = R.r(0.8, 1.2),
    drop = o.drop ?? 0.8;
  (S.knots ||= []).push({ x, y, w, h });
  const Lmax = Math.min((C * 0.13) / Math.sqrt(S.cfg.g), w * (1.0 + brow * 1.0));
  const reach = Math.min(C * 0.5, Math.max(w * 3, Lmax * 1.3));
  S.each(x, y, reach, Math.max(h * 4, Lmax * 1.3 * drop + h * 2), (q, dx, dy0) => {
    const dy = dy0 - dx * tilt;
    const ex = dx / w,
      ey = dy / h;
    const rag = (N2.pl(dx * 50 + off, dy * 70, 4096) - 0.5) * 0.4;
    const d = Math.sqrt(ex * ex + (ey * (1 + 0.5 * Math.min(1.5, Math.abs(ex)))) ** 2) + rag * 0.4;
    const swell = Math.exp(-(ex * ex * 0.45 + ey * ey * (ey < 0 ? 0.25 : 0.4))) * (1 - sstep(2.2, 3, Math.abs(ex)));
    const collar = Math.exp(-((d - 1.1) ** 2) / 0.15);
    const pit = sstep(0.9, 0.4, d);
    S.rad[q] += rise * (swell * 0.85 + collar * 0.4);
    S.h[q] -= rise * (o.stub ? 0.1 : 0.8) * pit;
    let m = sstep(1.25, 1.0, d);
    if (brow > 0.3) {
      const L = Lmax * (dx > 0 ? asym : 2 - asym),
        ax = Math.abs(dx) / L;
      if (ax < 1) {
        const cy = h * 0.2 - Math.pow(ax, 1.1) * L * 0.55 * drop * S.cfg.g;
        const th = Math.max(h * 0.7, 0.014) * Math.pow(1 - ax, 1.0) * (0.5 + 1.0 * N2.pl(dx * 30 + off, 7.7, 4096));
        const e = (dy - cy) / Math.max(th, 1e-4);
        const b = sstep(1.0, 0.7, (e > 0 ? e * 1.3 : -e * 0.8) + rag * 2.2);
        m = Math.max(m, b * sstep(1, 0.85, ax));
        S.h[q] -= 0.006 * b;
      }
    }
    S.dark[q] = Math.max(S.dark[q], m);
    S.knotF[q] = Math.max(S.knotF[q], sstep(1.8, 1.0, d));
  });
}

export function bake(S) {
  const { nu, nv, ys, du, r0, cfg } = S,
    n = S.n;
  const Z = (S.Z = new Float32Array(n)),
    T = new Float32Array(n);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = j * nu + i;
      Z[q] = S.rad[q] - S.rr[j] + S.h[q];
      T[q] = S.rad[q] - S.rr[j] + Math.max(S.h[q], S.occ[q]);
    }
  S.T = T;
  const steps = [1, 2, 3, 5, 8, 12, 18, 26].map((s) => s * Math.max(du, 0.004) * (cfg.bakeK || 1));
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.7, 0.7],
    [-0.7, 0.7],
    [0.7, -0.7],
    [-0.7, -0.7],
  ];
  const rowOff = dirs.map((d) =>
    steps.map((s) => {
      const a = new Int32Array(nv);
      if (d[1]) for (let j = 0; j < nv; j++) a[j] = S.row(ys[j] + d[1] * s + 1e-4);
      else for (let j = 0; j < nv; j++) a[j] = j;
      return a;
    }),
  );
  const curv = (s) => (s * s) / (2 * r0);
  const sunSteps = [];
  for (let s = du; s < Math.min(0.3, S.C * 0.3); s *= 1.35) sunSteps.push(s);
  const io = dirs.map((d) => steps.map((s) => Math.round((d[0] * s) / du) + nu * 4));
  const cv = dirs.map((d) => steps.map((s) => curv(d[0] * s)));
  const sunI = sunSteps.map((s) => Math.max(1, Math.round(s / du))),
    sunS = sunSteps.map((s) => Math.sin(s / r0)),
    sunC = sunSteps.map((s) => Math.cos(s / r0));
  const sunJ = sunSteps.map((s) => {
    const a = new Int32Array(nv);
    for (let j = 0; j < nv; j++) a[j] = S.row(ys[j] + s * 0.12) * nu;
    return a;
  });
  const evalAt = (i, j, z0, out) => {
    let vis = 0;
    for (let d = 0; d < 8; d++) {
      let m = 0;
      const D = dirs[d],
        RO = rowOff[d],
        IO = io[d],
        CV = cv[d];
      for (let k = 0; k < steps.length; k++) {
        const jj = RO[k][j],
          dz = T[jj * nu + ((i + IO[k]) % nu)] - z0 - CV[k];
        if (dz <= 0) continue;
        const s = steps[k],
          dist = D[1] ? Math.sqrt((D[0] * s) ** 2 + (ys[jj] - ys[j]) ** 2) || s : s;
        const sl = dz / dist;
        if (sl > m) m = sl;
      }
      vis += 1 / (1 + m * m);
    }
    out[0] = vis / 8;
    const ra = r0 + z0;
    for (let s2 = 0; s2 < 2; s2++) {
      const sg = s2 ? -1 : 1;
      let m = -0.2;
      for (let k = 0; k < sunSteps.length; k++) {
        const rb = r0 + T[sunJ[k][j] + ((i + sg * sunI[k] + nu * 4) % nu)];
        const sl = (rb * sunC[k] - ra) / (rb * sunS[k]);
        if (sl > m) m = sl;
      }
      out[1 + s2] = Math.atan(m);
    }
    return out;
  };
  S.evalAt = evalAt;
  const o = [0, 0, 0];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = j * nu + i;
      evalAt(i, j, Z[q] + 0.0005, o);
      const under = T[q] - Z[q];
      S.ao[q] = o[0] * (under > 0.004 ? lerp(1, 0.45, sat(under / 0.02)) : 1);
      S.hz0[q] = o[1];
      S.hz1[q] = o[2];
    }
}
export const encH = (a) => sat((a + 0.2) / 1.6);

export function emit(S, out) {
  const { nu, nv, ys, C, cfg } = S,
    W = nu + 1,
    v0 = out.n;
  const m1 = tagWord(C_CORE, cfg.sub || 0, S.seedB, S.r0B),
    m1b = tagWord(C_BURL, 0, S.seedB, S.r0B);
  const P = new Float32Array(S.n * 3);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = j * nu + i,
        r = S.rad[q] + S.h[q];
      P[q * 3] = S.cx[j] + S.cos[i] * r;
      P[q * 3 + 1] = ys[j];
      P[q * 3 + 2] = S.cz[j] + S.sin[i] * r;
    }
  const sway = (y) => 0.15 * sat(Math.max(0, y) / S.info.T.H) ** 2;
  for (let j = 0; j < nv; j++) {
    const ja = Math.max(0, j - 1),
      jb = Math.min(nv - 1, j + 1),
      sw = sway(ys[j]),
      f = S.fade(ys[j]);
    for (let i = 0; i <= nu; i++) {
      const ii = i % nu,
        q = j * nu + ii,
        a = (j * nu + ((ii + nu - 1) % nu)) * 3,
        b = (j * nu + ((ii + 1) % nu)) * 3,
        c = (ja * nu + ii) * 3,
        e = (jb * nu + ii) * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[e] - P[c],
        vy = P[e + 1] - P[c + 1],
        vz = P[e + 2] - P[c + 2];
      let nx = vy * uz - vz * uy,
        ny = vz * ux - vx * uz,
        nz = vx * uy - vy * ux;
      const l = Math.hypot(nx, ny, nz) || 1;
      const ao = lerp(1, S.ao[q], f);
      out.v(
        P[q * 3],
        P[q * 3 + 1],
        P[q * 3 + 2],
        sn8(nx / l, ny / l, nz / l, sw),
        i / nu,
        S.ss[j] + cfg.vOff,
        un8(ao, encH(lerp(-0.2, S.hz0[q], f)), encH(lerp(-0.2, S.hz1[q], f)), S.dark[q] * f),
        S.burlF[q] > 0.5 ? m1b : m1,
      );
    }
  }
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * W + i,
        b = a + W;
      const q = j * nu + i,
        q1 = j * nu + ((i + 1) % nu);
      if (Math.abs(S.h[q] - S.h[q1 + nu]) < Math.abs(S.h[q1] - S.h[q + nu])) {
        out.tri(a, b, b + 1);
        out.tri(a, b + 1, a + 1);
      } else {
        out.tri(a, b, a + 1);
        out.tri(a + 1, b, b + 1);
      }
    }
  {
    const b = out.n;
    for (let i = 0; i <= nu; i++) {
      const k = out.copy(out.u, v0 + i);
      out.f[k * 8 + 1] = -0.6;
      out.f[k * 8 + 5] -= 0.5;
    }
    for (let i = 0; i < nu; i++) out.quad(b + i, v0 + i, v0 + i + 1, b + i + 1);
  }
  const cache = new Map(),
    o = [0, 0, 0];
  for (const pc of S.parts) {
    const b0 = out.n,
      i0 = out.ni,
      n = pc.P.length / 3;
    const sw = sway(pc.Q[1]);
    for (let k = 0; k < n; k++) {
      const x = pc.Q[k * 5],
        y = pc.Q[k * 5 + 1],
        off = pc.Q[k * 5 + 2],
        am = pc.Q[k * 5 + 3],
        mask = pc.Q[k * 5 + 4];
      const j = S.row(y),
        i = ((Math.round(x / S.du) % nu) + nu) % nu,
        q = j * nu + i;
      let ao, h0, h1;
      if (pc.noField) {
        ao = 1;
        h0 = h1 = -0.2;
      } else {
        const z = S.rad[q] - S.rr[j] + off,
          key = q * 64 + clamp(Math.round(off / 0.004) + 16, 0, 63);
        let c = cache.get(key);
        if (!c) {
          S.evalAt(i, j, Math.max(z, S.Z[q]) + 0.001, o);
          c = [o[0], o[1], o[2]];
          if (S.T[q] - z > 0.006) c[0] *= 0.7;
          cache.set(key, c);
        }
        [ao, h0, h1] = c;
      }
      out.v(
        pc.P[k * 3],
        pc.P[k * 3 + 1],
        pc.P[k * 3 + 2],
        0,
        x / C,
        S.ss[j] + (y - ys[j]) + cfg.vOff,
        un8(ao * am, encH(h0), encH(h1), mask),
        pc.m1,
      );
    }
    for (let t = 0; t < pc.I.length; t += 3) out.tri(b0 + pc.I[t], b0 + pc.I[t + 1], b0 + pc.I[t + 2]);
    out.normals(b0, i0, sw);
  }
  return v0;
}
