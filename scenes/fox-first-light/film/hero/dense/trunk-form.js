import { TAU, PI, clamp, sat, lerp, sstep, angd, rng, hash, vn, cn, Surf, NC } from './trunk-kit.js';
import { fields, thetaOf } from '../gen/mesh.js';
import { samp } from '../gen/tex.js';
import { rootFlare } from '../gen/detail.js';

export class Stem {
  constructor(g, ax, A, o) {
    const sf = (this.sf = new Surf(g, ax)),
      C = ax.C;
    this.A = A;
    this.ax = ax;
    this.o = o;
    this.C = C;
    this.r0 = ax.r0;
    this.seed = (A.seed * 1e5) | 0;
    this.R = rng(this.seed + 11);
    const S = [],
      f = {};
    let s = sf.S[0];
    const sEnd = o.sEnd;
    while (s < sEnd) {
      S.push(s);
      C.at(s, f);
      s += o.step(s, f);
    }
    S.push(sEnd);
    this.S = Float32Array.from(S);
    const nr = (this.nr = S.length);
    const TH = o.cols || Array.from({ length: o.nu }, (_, k) => (k / o.nu) * TAU);
    const nu = (this.nu = TH.length),
      n = (this.n = nr * nu);
    this.TH = Float64Array.from([...TH, TAU]);
    this.DC = new Float32Array(nu);
    let dmin = 9;
    for (let k = 0; k < nu; k++) {
      this.DC[k] = this.TH[k + 1] - this.TH[k];
      dmin = Math.min(dmin, this.DC[k]);
    }
    this.dmin = dmin;
    const LU = (this.LU = new Float32Array(2049));
    for (let q = 0, k = 0; q <= 2048; q++) {
      const a = (q / 2048) * TAU;
      while (k < nu - 1 && this.TH[k + 1] <= a) k++;
      LU[q] = k + (a - this.TH[k]) / this.DC[k];
    }
    this.FR = new Float32Array(nr * 13);
    for (let j = 0; j < nr; j++) {
      C.at(S[j], f);
      this.FR.set([...f.p, ...f.d, ...f.u, ...f.v, f.r], j * 13);
    }
    this.cs = new Float32Array(nu);
    this.sn = new Float32Array(nu);
    for (let k = 0; k < nu; k++) {
      this.cs[k] = Math.cos(TH[k]);
      this.sn[k] = Math.sin(TH[k]);
    }
    this.rm = C.at(Math.min(sEnd, sf.S[0] + 1.5)).r;
    this.circ = TAU * this.rm;
    const mk = (v) => {
      const a = new Float32Array(n);
      if (v) a.fill(v);
      return a;
    };
    this.R0 = mk();
    this.B = mk();
    this.H = mk();
    this.CR = mk();
    this.DK = mk();
    this.SN = mk();
    this.OC = mk(1);
    this.KEEP = mk();
    this.AGE = mk();
    this.Y = mk();
    this.UP = mk();
    this.C0 = mk();
    this.BARE = mk();
    this.TN0 = mk();
    this.MOD = mk();
    this.NR = mk();
    this.AT = new Float32Array(n * NC);
    const tmp = new Float32Array(NC);
    for (let j = 0; j < nr; j++) {
      const q = sf.find(S[j]),
        fr = j * 13;
      for (let k = 0; k < nu; k++) {
        const i = j * nu + k,
          t = TH[k] / TAU;
        const r = (this.R0[i] = sf.rad(S[j], t, q));
        sf.attrs(S[j], t, tmp, q);
        this.AT.set(tmp, i * NC);
        this.C0[i] = crustOf(tmp, 0);
        const dy = this.FR[fr + 7] * this.cs[k] + this.FR[fr + 10] * this.sn[k];
        this.UP[i] = dy;
        this.Y[i] = this.FR[fr + 1] + dy * r;
      }
    }
    this.s0 = S[0];
    this.s1 = sEnd;
  }
  row(s) {
    const S = this.S;
    let lo = 0,
      hi = this.nr - 1;
    if (s <= S[0]) return 0;
    if (s >= S[hi]) return hi - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (S[m] <= s) lo = m;
      else hi = m;
    }
    return lo;
  }
  sAtY(y) {
    for (let j = 0; j < this.nr; j++) if (this.FR[j * 13 + 1] >= y) return this.S[j];
    return this.s1;
  }
  yAt(s) {
    return this.FR[this.row(s) * 13 + 1];
  }
  rAt(s) {
    return this.FR[this.row(s) * 13 + 12];
  }
  th(s, d) {
    return thetaOf(this.C.at(s), d);
  }
  col(th) {
    let x = th / TAU;
    x = (x - Math.floor(x)) * 2048;
    const q = Math.min(2047, x | 0);
    return this.LU[q] + (this.LU[q + 1] - this.LU[q]) * (x - q);
  }
  at(F, s, th) {
    const j = this.row(s),
      nu = this.nu,
      v = sat((s - this.S[j]) / (this.S[j + 1] - this.S[j]));
    const x = this.col(th),
      k = Math.min(nu - 1, x | 0),
      u = x - k,
      k1 = (k + 1) % nu,
      i = j * nu;
    return (F[i + k] * (1 - u) + F[i + k1] * u) * (1 - v) + (F[i + nu + k] * (1 - u) + F[i + nu + k1] * u) * v;
  }
  idx(s, th) {
    return this.row(s) * this.nu + (Math.round(this.col(th)) % this.nu);
  }
  pt(s, th, r, o = [0, 0, 0, 0, 0, 0]) {
    const j = this.row(s),
      v = (s - this.S[j]) / (this.S[j + 1] - this.S[j]),
      F = this.FR,
      a = j * 13,
      b = a + 13,
      c = Math.cos(th),
      q = Math.sin(th);
    let dx = 0,
      dy = 0,
      dz = 0;
    dx = lerp(F[a + 6], F[b + 6], v) * c + lerp(F[a + 9], F[b + 9], v) * q;
    dy = lerp(F[a + 7], F[b + 7], v) * c + lerp(F[a + 10], F[b + 10], v) * q;
    dz = lerp(F[a + 8], F[b + 8], v) * c + lerp(F[a + 11], F[b + 11], v) * q;
    const l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    dx *= l;
    dy *= l;
    dz *= l;
    o[0] = lerp(F[a], F[b], v) + dx * r;
    o[1] = lerp(F[a + 1], F[b + 1], v) + dy * r;
    o[2] = lerp(F[a + 2], F[b + 2], v) + dz * r;
    o[3] = dx;
    o[4] = dy;
    o[5] = dz;
    return o;
  }
  base(s, th) {
    return this.at(this.R0, s, th) + this.at(this.B, s, th);
  }
  top(s, th) {
    return this.at(this.R0, s, th) + this.at(this.B, s, th) + this.at(this.H, s, th);
  }
  each(s, th, lo, hi, w, fn) {
    const r = this.rAt(s),
      nu = this.nu,
      j0 = this.row(s - lo),
      j1 = Math.min(this.nr - 1, this.row(s + hi) + 1);
    const aw = Math.min(PI, w / r),
      k0 = Math.floor(this.col(th - aw)),
      k1 = aw >= PI ? k0 + nu - 1 : k0 + Math.min(nu - 1, Math.ceil((((this.col(th + aw) - k0) % nu) + nu) % nu));
    for (let j = j0; j <= j1; j++) {
      const e = this.S[j] - s;
      for (let q = k0; q <= k1; q++) {
        const k = q % nu;
        fn(j * nu + k, e, angd(this.TH[k], th) * r);
      }
    }
  }
}

export function lanes(st, y0, y1, w, len, R, o = {}) {
  const circ = st.circ,
    asp = len / w,
    sd = R.i(1, 900);
  const gx = Math.max(5, Math.round(circ / w)),
    cw = circ / gx,
    chh = cw * asp,
    gy = Math.ceil((y1 - y0) / chh) + 3,
    ya = y0 - chh;
  const plates = [];
  for (let j = 0; j < gy; j++)
    for (let i = 0; i < gx; i++) {
      const x = (i + 0.5 * (j & 1) + R.r(0.05, 0.95)) * cw,
        y = ya + (j + R.r(0.0, 1.0)) * chh;
      plates.push({
        id: plates.length,
        cx: x,
        cy: y,
        wt: R.r(-0.3, 0.35) * cw,
        h: R.r(-1, 1),
        tilt: R.g() * 0.7,
        lean: R.g() * 0.7,
        tone: R.g(),
        proud: R() < (o.proud ?? 0.2) ? R.r(0.4, 1) : 0,
        lift: R() < 0.7 ? 1 : -1,
        keep: R(),
        cut: R.r(0.4, 1),
        sd: R() * 60,
        i,
        j,
        sub: R() < 0.45 ? R.r(-0.25, 0.25) : 9,
        subA: R() < 0.6 ? 1 : 0,
        terr: R() < 0.5 ? R.r(0.008, 0.02) : 9,
      });
    }
  const kk = Math.max(3, Math.round(circ / 0.25)),
    k2 = Math.min(64, Math.round(circ / 0.05)),
    k3 = Math.min(64, Math.round(circ / 0.025));
  const warp = (x, y, o2) => {
    const th = (x / circ) * TAU;
    o2[0] = x + cw * 0.4 * cn(th, y, kk, 3, sd) + 0.01 * cn(th, y, k2, 14, sd + 1) + 0.004 * cn(th, y, k3, 40, sd + 2);
    o2[1] = y + chh * 0.25 * cn(th, y, kk * 2, 4, sd + 3) + 0.012 * cn(th, y, k2, 10, sd + 4);
    return o2;
  };
  const out = { p: null, q: null, d: 0, u: 0, v: 0, gw: 1, rank: 0, side: 1, w: cw },
    W2 = [0, 0];
  const find = (x0, y) => {
    warp(x0, y, W2);
    const x = W2[0],
      yy = W2[1],
      ci = Math.floor(x / cw),
      cj = Math.floor((yy - ya) / chh);
    let b1 = 1e9,
      b2 = 1e9,
      p1 = null,
      p2 = null,
      ax = 0,
      ay = 0,
      bx = 0,
      by = 0;
    for (let j = cj - 1; j <= cj + 1; j++) {
      if (j < 0 || j >= gy) continue;
      for (let i = ci - 2; i <= ci + 2; i++) {
        const p = plates[j * gx + (((i % gx) + gx) % gx)];
        let dx = x - p.cx;
        dx -= circ * Math.round(dx / circ);
        const dy = (yy - p.cy) / asp;
        const qx = dx * dx,
          qy = dy * dy,
          d = Math.sqrt(Math.sqrt(0.3 * (qx * qx + qy * qy) + 0.35 * (qx + qy) * (qx + qy))) - p.wt;
        if (d < b1) {
          b2 = b1;
          p2 = p1;
          bx = ax;
          by = ay;
          b1 = d;
          p1 = p;
          ax = dx;
          ay = dy;
        } else if (d < b2) {
          b2 = d;
          p2 = p;
          bx = dx;
          by = dy;
        }
      }
    }
    if (!p1) p1 = plates[0];
    let d = 0.05,
      nx = 1;
    if (p2) {
      const ex = ax - bx,
        ey = ay - by,
        l = Math.hypot(ex, ey) || 1;
      nx = Math.abs(ex / l);
      const dm = (b2 - b1) * 0.5,
        sx = ex / l,
        sy = ey / l / asp;
      d = Math.min(dm / Math.max(0.35, Math.hypot(sx, sy)), dm * 2);
    }
    out.p = p1;
    out.q = p2 || p1;
    out.u = ax / cw;
    out.v = ay / cw;
    out.d = Math.max(0, d);
    out.side = nx;
    const a = Math.min(out.p.id, out.q.id),
      b = Math.max(out.p.id, out.q.id);
    out.gw = 0.5 + 1.1 * hash(a, b, sd);
    out.rank = hash(a, b, sd + 7);
    return out;
  };
  return { plates, find, circ, lw: cw, lh: chh, warp };
}

export function barkV(M, st, s, th, p, tmp) {
  const i = M.add(),
    q = st.idx(s, th) * NC,
    A = st.AT,
    sf = st.sf;
  M.pos(i, p[0], p[1], p[2]);
  M.N0[i * 3] = p[3];
  M.N0[i * 3 + 1] = p[4];
  M.N0[i * 3 + 2] = p[5];
  for (let c = 0; c < 3; c++) {
    M.C[i * 3 + c] = A[q + 1 + c];
    M.Bc[i * 3 + c] = A[q + 4 + c];
  }
  M.R[i] = 0;
  M.AO[i] = A[q + 8];
  M.W[i] = A[q + 13];
  M.M[i] = 0;
  for (let c = 0; c < 4; c++) M.X[i * 4 + c] = A[q + 9 + c];
  M.K[i] = 0;
  for (let c = 0; c < 7; c++) M.GB[i * 8 + c] = A[q + 14 + c];
  const t = th / TAU;
  M.UV[i * 2] = sf.u0 + t * sf.reps;
  M.UV[i * 2 + 1] = sf.v0 + s * sf.kv;
  M.G[i * 2] = sf.gu0 + t * sf.greps;
  M.G[i * 2 + 1] = sf.gv0 + s * sf.gkv;
  return i;
}

export function oldCrust(x, hag2, girth, z1, young) {
  const hag = hag2 * 2,
    fh = 0.4 * (0.6 + 0.8 * z1) * (0.8 + 0.7 * girth),
    climb = 1 - sstep(fh * 0.5, fh * 2.6, hag),
    foot = 1 - sstep(fh * 0.4, fh * 1.1, hag);
  return lerp(x, Math.min(x, lerp((0.2 + 0.1 * girth) * climb, 1, foot)), 0.8 * (1 - young));
}
export const crustOf = (A, q) => oldCrust(A[q + 9], A[q + 15], A[q + 18], A[q + 19], A[q + 12]);

export function crustAt(M, i, c) {
  M.R[i] = c;
}

export function roots(st, K, lobes) {
  const A = st.A,
    R = st.R,
    fl = A.style?.flare ?? st.o.flare ?? 1;
  const rf = rootFlare((A.seed * 1e5) | 0, A.ri[0], fl * 1.15, A.style?.lobes || 0);
  st.lobes = rf.lobes;
  const extra = [];
  for (let i = 0; i < (lobes || 5); i++)
    extra.push({ a: R() * TAU, w: R.r(0.12, 0.2), k: R.r(0.5, 1), h: R.r(0.12, 0.25) });
  const reach = st.r0 * 0.75 * K.roots * K.k;
  for (let j = 0; j < st.nr; j++) {
    const s = st.S[j];
    if (st.FR[j * 13 + 1] > 1.6) break;
    for (let k = 0; k < st.nu; k++) {
      const i = j * st.nu + k,
        th = st.TH[k],
        y = Math.max(-0.1, st.Y[i]);
      let b = 0,
        c = 0;
      for (const l of rf.lobes) {
        const da =
          Math.abs(angd(th, l.a + l.tw * y + 0.05 * vn(y * 5, l.a * 9, 3))) /
          (l.w * 0.8 * (1 + 0.5 * Math.exp(-Math.max(0, y) / 0.15)));
        if (da > 2.5) continue;
        const pr = Math.pow(Math.max(0, 1 - da / 1.8), 1.6);
        b += l.k * pr * Math.exp(-Math.max(0, y) / (l.h * 1.5));
        c = Math.max(c, pr);
      }
      for (const l of extra) {
        const da = Math.abs(angd(th, l.a)) / l.w;
        if (da > 2) continue;
        const pr = Math.pow(Math.max(0, 1 - da / 2), 1.5);
        b += 0.6 * l.k * pr * Math.exp(-Math.max(0, y) / l.h);
        c = Math.max(c, pr * 0.7);
      }
      const hollow = (1 - c) * Math.exp(-Math.max(0, y) / 0.35);
      st.B[i] += reach * b - st.r0 * 0.1 * K.k * hollow;
      st.OC[i] *= 1 - 0.35 * hollow;
    }
  }
}

export function rootRun(M, st, th, K, len, wid) {
  const R = st.R,
    s = st.sAtY(0.12 * K.m),
    p = st.pt(s, th, st.base(s, th) * 0.8);
  let dx = p[3],
    dz = p[5];
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const ns = 18,
    nc = 12,
    bend = R.g() * 0.5,
    sd = R() * 50,
    gy = K.ground;
  const pts = [];
  for (let i = 0; i <= ns; i++) {
    const t = i / ns,
      a = bend * t + 0.25 * vn(t * 3, sd, 5),
      ca = Math.cos(a),
      sa = Math.sin(a);
    const ex = dx * ca - dz * sa,
      ez = dx * sa + dz * ca,
      d = len * t,
      x = p[0] + (dx + ex) * 0.5 * d,
      z = p[2] + (dz + ez) * 0.5 * d;
    const w = wid * (1 - 0.55 * t) * (1 + 0.15 * vn(t * 6, sd, 8)),
      g = gy(x, z);
    const y = g + lerp(0.6, -1.5, Math.pow(t, 0.7)) * w;
    pts.push([x, y, z, w, ex, ez]);
  }
  const { v0, i0 } = M.patch(nc, ns, (u, v, i, j) => {
    const [x, y, z, w, ex, ez] = pts[j],
      a = (u - 0.5) * PI * 1.5,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const rid = 1 + 0.2 * vn(u * 7, v * 5, sd | 0) + 0.12 * vn(u * 15, v * 14, 3);
    const nx = -ez * sa,
      ny = ca,
      nz = ex * sa,
      q = [x + nx * w * rid, y + ny * w * 1.15 * rid, z + nz * w * rid, nx, ny, nz];
    const id = barkV(M, st, s + v * len * 0.8, th + ((u - 0.5) * w * 4) / st.rm, q);
    crustAt(M, id, 1);
    M.OC[id] = lerp(1, 0.6, Math.abs(u - 0.5) * 2);
    M.TN[id] = (rid - 1) * 1.5;
    M.X[id * 4 + 2] = 0;
  });
  M.face(v0, i0);
}

export function crust(st, K, L, ageAt) {
  const { nu, nr } = st,
    D = K.depth * K.k * clamp(st.r0 / 0.18, 0.6, 1.3),
    gw = K.gap;
  st.D = D;
  for (const p of L.plates) {
    p.ym = p.cy;
    p.th = (p.cx / L.circ) * TAU;
    const s = clamp(p.cy, st.s0, st.s1);
    p.age = ageAt(s, p.th);
    p.full = p.age + (p.keep - 0.5) * 0.5 > 0.55 ? 1 : 0;
  }
  for (let j = 0; j < nr; j++) {
    const s = st.S[j],
      dv = st.S[Math.min(nr - 1, j + 1)] - st.S[Math.max(0, j - 1)];
    for (let k = 0; k < nu; k++) {
      const i = j * nu + k,
        th = st.TH[k],
        cell = Math.max(st.DC[k] * st.rm, dv * 0.4, 0.003),
        age = ageAt(s, th);
      st.AGE[i] = age;
      if (age <= 0.01) continue;
      const x = (th / TAU) * L.circ,
        c = L.find(x, s),
        p = c.p;
      if (!p.full) {
        if (c.q.full && c.d < 0.05) {
          const w = gw * 0.8,
            wall = sstep(w * 0.5, w * 0.5 + cell, c.d);
          st.H[i] += lerp(-D * 0.5, 0.008 * K.k * Math.exp(-Math.max(0, c.d - w) / 0.015), wall);
          st.CR[i] = 1 - sstep(w * 0.6, w * 0.6 + cell * 1.5, c.d);
          st.DK[i] = (1 - wall) * 0.7;
          st.KEEP[i] = 0.6;
        }
        continue;
      }
      let d = c.d;
      const dep = D * lerp(0.7, 1, sstep(0.3, 1, p.age));
      if (p.sub < 5) {
        const e = p.subA
          ? Math.abs(c.v - p.sub + 0.08 * vn(x * 30, p.sd, 3)) * L.lh
          : Math.abs(c.u - p.sub + 0.08 * vn(s * 20, p.sd, 3)) * L.lw;
        d = Math.min(d, e + 0.005);
      }
      const w = gw * c.gw * lerp(0.6, 1.25, sstep(0.3, 0.9, c.side)) * (0.7 + 0.5 * (0.5 + 0.5 * cn(th, s, 24, 8, 9)));
      const wall = sstep(w * 0.5, w * 0.5 + cell * 0.8, d);
      const e = d - w * 0.5;
      const lift = p.proud * sat(0.45 - p.lift * c.v * 1.1);
      const terr = p.terr < 5 ? 0.3 * sstep(p.terr, p.terr + cell * 0.7, e + 0.006 * vn(x * 25, s * 20, 21)) : 0.15;
      const lay = 0.07 * vn(x * 20 + p.sd, s * 80, 12) + 0.08 * vn(x * 70, s * 70, 13);
      const topH =
        dep *
        (0.1 +
          terr +
          0.3 * p.h +
          0.45 * p.tilt * c.u +
          0.35 * p.lean * c.v +
          lift * 0.8 +
          lay +
          0.15 * sstep(0, 0.02, e));
      st.H[i] += lerp(-dep * 0.75, topH, wall);
      st.CR[i] = 1;
      st.DK[i] = 1 - wall;
      st.TN0[i] = p.tone * 0.22 + lay * 1.5 + 0.1;
      st.KEEP[i] = 0.5;
    }
  }
}

export function split(st, K, s, th, len, wid, dk = 1) {
  const R = st.R,
    sd = R() * 80,
    D = (st.D || 0.02) * R.r(0.45, 0.7) * dk,
    bend = R.g() * wid * 2,
    lipL = R.r(0.2, 1.2),
    lipR = R.r(0.2, 1.2),
    lip = R.r(0.004, 0.01) * K.k * dk;
  const cell = Math.max(0.004, st.dmin * st.rm);
  st.each(s, th, len * 0.55, len * 0.55, wid * 2 + 0.05 + Math.abs(bend), (i, e, x0) => {
    const t = e / (len * 0.5);
    if (Math.abs(t) >= 1.05) return;
    const x = x0 - bend * (t * t - 0.3) - 0.012 * vn(e * 9, sd, 3) - 0.004 * vn(e * 35, sd, 5);
    const prof = Math.pow(Math.max(0, 1 - t * t), 0.8);
    const w = wid * prof * (0.5 + 0.9 * (0.5 + 0.5 * vn(e * 22, sd + (x > 0 ? 9 : 0), 4)));
    const d = Math.abs(x) - w;
    if (d > 0.05) return;
    const wall = sstep(-cell * 0.3, cell * 0.7, d);
    const lk = (x > 0 ? lipR : lipL) * sstep(0, 0.5, prof);
    const h = lerp(-D * prof + 0.003 * vn(x * 80, e * 40, 7), lip * lk * Math.exp(-Math.max(0, d) / 0.016), wall);
    if (st.KEEP[i] === 0.5 && st.CR[i] >= 1) return;
    st.H[i] = wall < 1 ? Math.min(st.H[i], h) : Math.max(st.H[i], h);
    st.CR[i] = Math.max(st.CR[i], (1 - sstep(-cell * 0.5, cell, d)) * sstep(0.02, 0.2, prof));
    st.DK[i] = Math.max(st.DK[i], (1 - wall) * prof * 0.8);
    if (d < 0.015 && prof > 0.1) st.KEEP[i] = Math.max(st.KEEP[i], 0.6);
  });
}

export function slab(M, st, L, p, K, o = {}) {
  const R = st.R,
    D = st.D;
  if (p.cy - L.lh < st.s0 || p.cy + L.lh > st.s1) return 0;
  const na = 24,
    rad = [],
    asp = L.lh / L.lw;
  for (let a = 0; a < na; a++) {
    const an = (a / na) * TAU,
      ex = Math.cos(an),
      ey = Math.sin(an) * asp;
    let r = 0.004;
    while (r < L.lw * 1.2 && L.find(p.cx + ex * r, p.cy + ey * r).p === p) r += 0.003;
    rad.push(r * (1 + 0.08 * (R() - 0.5)));
  }
  const mean = rad.reduce((a, b) => a + b) / na;
  if (mean < L.lw * 0.3) return 0;
  const thick = o.thick ?? D * R.r(0.6, 1.0),
    lift = (o.lift ?? R.r(0.3, 1.0)) * thick,
    sd = R() * 80,
    tone = R.g() * 0.25 + 0.1;
  const inset = R.r(0.8, 0.95),
    dir = R() < 0.7 ? -PI / 2 + R.g() * 0.7 : R() * TAU,
    lx = Math.cos(dir),
    ly = Math.sin(dir);
  const q = [0, 0, 0, 0, 0, 0],
    terr = R() < 0.5;
  const put = (a, f, mode) => {
    const an = (a / na) * TAU,
      r = rad[a % na] * inset * f,
      ux = Math.cos(an),
      uy = Math.sin(an);
    const x = p.cx + ux * r,
      y = p.cy + uy * r * asp,
      t = sat(0.5 + 0.5 * (ux * lx + uy * ly) * f);
    let h =
      thick * 0.45 +
      lift * t * 1.2 +
      thick * 0.08 * vn(x * 30 + sd, y * 90, 7) +
      (terr ? thick * 0.3 * sstep(0.62, 0.55, f) : 0);
    let oc = 1,
      tn = tone;
    if (mode === 1) {
      h -= Math.min(0.004, thick * 0.25);
      oc = 0.9;
      tn += 0.1;
    }
    if (mode === 2) {
      h -= thick * 0.6;
      oc = 0.65;
      tn -= 0.4;
    }
    if (mode === 3) {
      h = -D * 0.9;
      oc = 0.4;
      tn = -0.7;
    }
    const th = (x / L.circ) * TAU;
    st.pt(y, th, st.base(y, th) - D * 0.2 + h, q);
    const i = barkV(M, st, y, th, q);
    crustAt(M, i, 1);
    M.OC[i] = oc;
    M.TN[i] = tn;
    M.X[i * 4 + 1] = 0;
    M.X[i * 4 + 2] = 0;
    return i;
  };
  const rings = [
    [0.02, 0],
    [0.5, 0],
    [0.64, 0],
    [0.93, 0],
    [0.94, 0],
    [1.0, 1],
    [1.0, 1],
    [1.01, 2],
    [1.0, 2],
    [0.72, 3],
  ];
  const v0 = M.n,
    i0 = M.ni,
    W = na + 1;
  for (const [f, m] of rings) for (let a = 0; a <= na; a++) put(a, f, m);
  for (let r = 0; r < rings.length - 1; r++) {
    if (r === 3 || r === 5 || r === 7) continue;
    for (let a = 0; a < na; a++) {
      const b = v0 + r * W + a;
      M.quad(b, b + 1, b + W + 1, b + W);
    }
  }
  M.smooth(v0, i0, M.n, i0 + 3 * na * 6);
  let sg = 0;
  for (let i = v0 * 3; i < (v0 + 3 * W) * 3; i++) sg += M.N[i] * M.N0[i];
  if (sg < 0)
    for (let i = i0; i < M.ni; i += 3) {
      const z = M.I[i + 1];
      M.I[i + 1] = M.I[i + 2];
      M.I[i + 2] = z;
    }
  M.smooth(v0, i0);
  const hw = mean * 1.05,
    hh = mean * asp * 1.05;
  st.each(p.cy, p.th, hh * 1.2, hh * 1.2, hw * 1.3, (i, e, x) => {
    const m = 1 - sstep(0.7, 1.15, Math.hypot(x / hw, e / hh));
    if (m <= 0) return;
    st.H[i] = Math.min(st.H[i], lerp(st.H[i], -D * 0.6, m));
    st.OC[i] = Math.min(st.OC[i], 1 - 0.35 * m);
    if (m > 0.5) {
      st.CR[i] = 1;
      st.MOD[i] = 1;
      st.KEEP[i] = 1;
    }
  });
  return 1;
}

export function knot(st, K, s, th, r, o = {}) {
  const R = st.R,
    k = K.k * (o.k ?? 1),
    sd = R() * 70,
    live = !!o.live;
  const w = r * 1.4 + 0.012,
    el = Math.max(o.ext || r, r) * 1.2 + 0.012;
  const cw = Math.min(w * R.r(2.4, 3.4), st.rAt(s) * 1.4),
    drop = R.r(0.5, 0.85),
    asym = R.g() * 0.25,
    chev = o.chev ?? 1;
  const rim = (0.006 + r * 0.2) * k;
  st.each(s, th, Math.max(el * 2.5, cw * drop + 0.06), el * 2.4, cw + 0.03, (i, e, x) => {
    const ax = Math.abs(x),
      wob = 0.1 * vn(x * 30 + sd, e * 30, 5) + 0.05 * vn(x * 80, e * 80 + sd, 6);
    const ex = x / (live ? w : w * 1.4),
      ey = e / (live ? el : el * 0.75),
      d = Math.sqrt(ex * ex + ey * ey) + wob;
    let h = 0,
      cr = 0,
      oc = 1,
      dk = 0;
    if (d < 2.3) {
      const ang = Math.atan2(ey, ex);
      if (live) {
        const col = Math.exp(-((d - 1.0) ** 2) / 0.15);
        h += rim * 1.5 * col * (0.8 + 0.4 * vn(ang * 3, sd, 2)) - rim * 0.8 * Math.exp(-((d - 0.72) ** 2) / 0.012);
        if (e > 0) h += rim * 0.35 * Math.max(0, Math.sin(d * 14 + wob * 8)) * sstep(2.0, 1.2, d) * sstep(0.9, 1.2, d);
        cr = 1 - sstep(0.95, 1.15, d + wob);
        oc = 1 - 0.35 * Math.exp(-((d - 0.75) ** 2) / 0.03);
      } else {
        const core = 1 - sstep(0.4, 0.6, d),
          lip = Math.exp(-((d - 0.78) ** 2) / 0.04);
        const fold = Math.exp(-((d - 1.35) ** 2) / 0.03);
        const slit = Math.exp(-(ey * ey) / 0.02) * core;
        h +=
          -rim * 1.2 * core -
          rim * 0.6 * slit +
          rim * 1.3 * lip * (0.75 + 0.5 * vn(ang * 4, sd, 3)) +
          rim * 0.5 * fold +
          rim * 0.3 * core * vn(x * 100, e * 100, 8);
        cr = 1 - sstep(0.8, 1.0, d + wob);
        oc = 1 - 0.4 * core;
        dk = core;
      }
    }
    if (chev > 0 && ax < cw) {
      const t = ax / cw,
        yy = e + ax * drop * (1 + asym * Math.sign(x)) - el * 0.5 + 0.01 * vn(x * 20, sd, 4);
      const tk = (w * 0.45 + 0.01) * (1 - 0.85 * t) * (0.8 + 0.5 * vn(x * 35, sd, 9)) * chev;
      const q = yy / Math.max(tk, 0.003);
      if (Math.abs(q) < 2.5) {
        const inside = 1 - sstep(0.7, 1.0, Math.abs(q)),
          edge = Math.exp(-((Math.abs(q) - 1.2) ** 2) / 0.1);
        const fade = 1 - sstep(0.7, 1, t);
        h =
          Math.max(h, rim * 0.9 * edge * fade) +
          inside * (-rim * 0.6 + rim * 0.4 * vn(x * 60, e * 50, 11)) * fade * (d > 0.9 ? 1 : 0);
        cr = Math.max(cr, inside * fade);
        oc = Math.min(oc, 1 - 0.25 * inside * fade);
        dk = Math.max(dk, inside * fade * 0.5);
      }
    }
    const m = 1 - sstep(1.5, 2.2, d);
    st.H[i] = lerp(st.H[i], h, m * 0.85) + (m < 1 ? h * (1 - m) : 0);
    if (cr > 0.02) {
      st.CR[i] = Math.max(st.CR[i], cr);
      st.DK[i] = Math.max(st.DK[i], dk);
    }
    st.OC[i] = Math.min(st.OC[i], oc);
    if (d < 1.5 || cr > 0.3) st.KEEP[i] = 1;
  });
}

export function burl(M, st, K, s, th, size) {
  const R = st.R,
    sd = R() * 50,
    hgt = size * R.r(0.5, 0.6) * K.k,
    elong = R.r(1.2, 1.5);
  const lobes = [];
  for (let i = 0; i < 4; i++) {
    const a = R() * TAU,
      d = R.r(0.15, 0.5);
    lobes.push([Math.cos(a) * d, Math.sin(a) * d, R.r(0.35, 0.55), R.r(0.15, 0.3)]);
  }
  const cells = [];
  for (let i = 0; i < 40; i++) {
    const a = R() * TAU,
      d = Math.sqrt(R()) * 1.5;
    cells.push([Math.cos(a) * d, Math.sin(a) * d * 1.3, R.r(-1, 1)]);
  }
  st.each(s, th, size * elong * 2.2, size * elong * 2.8, size * 2.4, (i, e, x) => {
    const u = x / size,
      v = e / (size * elong * (e > 0 ? 1.35 : 0.95));
    const d = Math.hypot(u, v) * (1 + 0.15 * vn(u * 1.5 + sd, v * 1.5, 3));
    if (d > 2.2) return;
    const dome = Math.sqrt(Math.max(0, 1 - d * d * 0.8)) * 0.8 + 0.35 * Math.exp(-d * d * 0.9);
    let b = 0;
    for (const l of lobes) b += l[3] * Math.exp(-((u - l[0]) ** 2 + (v - l[1]) ** 2) / (l[2] * l[2]));
    st.B[i] += hgt * (dome * (0.85 + b) - 0.05) * (1 - sstep(1.6, 2.2, d));
    const cu = u + 0.06 * vn(u * 6, v * 6, 5),
      cv = v * 1.3 + 0.06 * vn(v * 6, u * 6, 6);
    let d1 = 9,
      d2 = 9,
      ch = 0;
    for (const c of cells) {
      const dd = Math.hypot(cu - c[0], cv - c[1]);
      if (dd < d1) {
        d2 = d1;
        d1 = dd;
        ch = c[2];
      } else if (dd < d2) d2 = dd;
    }
    const blk = sstep(0.02, 0.09, d2 - d1);
    const c = 1 - sstep(0.85, 1.05, d + 0.3 * vn(u * 3 + sd, v * 2, 8) + 0.12 * vn(u * 12, v * 12, 9));
    if (c > 0) {
      st.H[i] = lerp(st.H[i], K.k * (0.012 * blk + 0.005 * ch - 0.006), c);
      st.CR[i] = Math.max(st.CR[i], c);
      st.DK[i] = lerp(st.DK[i], (1 - blk) * 0.8, c);
      st.TN0[i] = lerp(st.TN0[i], 0.25 * ch + 0.1, c);
    }
    st.OC[i] = Math.min(st.OC[i], 1 - 0.25 * Math.exp(-((d - 1.15) ** 2) / 0.1) * (e < 0 ? 1 : 0.4));
    if (d < 1.4) st.KEEP[i] = 1;
  });
}

export function paper(st, K) {
  const F = fields(),
    sf = st.sf,
    k = K.k,
    sd = st.seed % 97;
  for (let j = 0; j < st.nr; j++) {
    const s = st.S[j],
      v = sf.v0 + s * sf.kv;
    for (let i0 = 0; i0 < st.nu; i0++) {
      const i = j * st.nu + i0,
        th = st.TH[i0];
      if (st.CR[i] > 0.6) continue;
      const u = sf.u0 + (th / TAU) * sf.reps,
        sc = samp(F.streak, F.S, u, v),
        m = sstep(0.5, 0.85, sc);
      const x = (th / TAU) * st.circ;
      let h = m * (0.004 + 0.003 * vn(x * 30, s * 60, 3)) * k;
      const band = s * 8 + 0.8 * cn(th, s, 5, 2, sd),
        fb = band - Math.floor(band),
        on = sstep(0.1, 0.5, cn(th, Math.floor(band) * 1.7, 6, 1, sd + 3));
      h += 0.003 * k * on * (1 - fb) * (1 - fb);
      st.H[i] += h;
      st.OC[i] *= 1 - 0.1 * on * sstep(0.85, 1, fb) - 0.1 * m;
    }
  }
}

export function peel(M, st, K, s, th, w, h, o = {}) {
  const R = st.R,
    sg = o.sg ?? R.sg(),
    sd = R() * 90,
    r = st.rAt(s),
    down = !!o.down;
  const nu = clamp(Math.round(w / 0.008), 10, 22),
    nv = clamp(Math.round(h / 0.01), 5, 14);
  const lift = o.lift ?? R.r(0.3, 0.6),
    roll = o.roll ?? R.r(3, 5.5),
    skew = R.g() * 0.15,
    sag = down ? 0 : R.r(0, 0.2) * w,
    tw = R.r(-0.3, 0.3);
  const tongues = R.i(1, 2),
    tear = R.r(0.05, 0.18);
  const warm = R(),
    tone = R.r(0.9, 1.05);
  const outer = [lerp(0.68, 0.58, warm) * tone, lerp(0.67, 0.56, warm) * tone, lerp(0.65, 0.53, warm) * tone];
  const inner = [lerp(0.58, 0.5, warm), lerp(0.45, 0.41, warm), lerp(0.35, 0.33, warm)];
  const r0 = Math.max(st.top(s, th), st.base(s, th)),
    P = new Float32Array((nu + 1) * (nv + 1) * 6),
    q = [0, 0, 0, 0, 0, 0];
  const lenK = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    lenK.push(
      Math.max(
        0.6,
        1 - tear * 1.2 * (1 - Math.abs(Math.sin(v * PI * tongues + sd))) - 0.06 * Math.abs(vn(v * 9, sd, 3)),
      ) *
        (0.85 + 0.15 * Math.sin(v * PI)),
    );
  }
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      W = w * lenK[j],
      dl = W / nu;
    let x = 0,
      y = -0.003,
      an = 0.05;
    const rk = roll * (1 + tw * (v - 0.5) * 2);
    for (let i = 0; i <= nu; i++) {
      const t = i / nu;
      const edgeN = Math.abs(v - 0.5) * 2;
      const along =
        (v - 0.5) * h * (1 - 0.3 * t) +
        skew * x -
        sag * t * t +
        vn(t * 5, sd + (v > 0.5 ? 5 : 0), 4) * h * 0.08 * edgeN;
      const ss = clamp(down ? s - x : s + along, st.s0, st.s1),
        a2 = down ? th + along / r : th + (sg * x) / r;
      const ground = Math.max(st.base(ss, a2) + Math.max(0, st.at(st.H, ss, a2)), r0 - 0.01);
      st.pt(ss, a2, ground + y + 0.003, q);
      P.set(q, (j * (nu + 1) + i) * 6);
      an += (t < 0.4 ? lift / 0.4 : rk / 0.6) / nu;
      x += Math.cos(an) * dl;
      y += Math.sin(an) * dl;
    }
  }
  for (let it = 0; it < 2; it++)
    for (let j = 1; j < nv; j++)
      for (let i = 2; i <= nu; i++) {
        const o6 = (j * (nu + 1) + i) * 6,
          a = o6 - (nu + 1) * 6,
          b = o6 + (nu + 1) * 6;
        for (let c = 0; c < 3; c++) P[o6 + c] = 0.5 * P[o6 + c] + 0.25 * (P[a + c] + P[b + c]);
      }
  for (let side = 0; side < 2; side++) {
    const col = side ? inner : outer;
    const { v0, i0 } = M.patch(nu, nv, (u, v, i, j) => {
      const o6 = (j * (nu + 1) + i) * 6,
        id = M.add();
      M.pos(id, P[o6], P[o6 + 1], P[o6 + 2]);
      for (let c = 0; c < 3; c++) M.N0[id * 3 + c] = P[o6 + 3 + c];
      const m = (0.9 + 0.1 * vn(u * 6 + sd, v * 4, 8)) * (side ? lerp(0.78, 1.05, u) : lerp(1, 0.88, u));
      M.col(id, col[0] * m, col[1] * m, col[2] * m);
      M.M[id] = 5;
      M.R[id] = 0.6;
      M.K[id] = 1;
      M.AO[id] = lerp(0.65, 1, sat(u * 2.5));
      M.UV[id * 2] = (down ? v * h : u * w) + sd;
      M.UV[id * 2 + 1] = (down ? u * w : v * h) + sd * 0.37;
      M.X[id * 4] = side;
      M.X[id * 4 + 1] = u;
      M.X[id * 4 + 2] = v;
      M.X[id * 4 + 3] = 0;
      M.G[id * 2] = u * w + sd;
      M.G[id * 2 + 1] = v * h;
      M.OC[id] = side ? lerp(0.75, 1, sat(u * 1.5)) : lerp(0.9, 1, sat(u * 3));
    });
    M.face(v0, i0, side ? -1 : 1);
    if (side) for (let i = v0; i < M.n; i++) for (let c = 0; c < 3; c++) M.P[i * 3 + c] += M.N[i * 3 + c] * 0.001;
  }
  const cs = down ? s - w * 0.45 : s,
    ct = down ? th : th + (sg * w * 0.45) / r,
    ax = (down ? h : w) * 0.6,
    ay = (down ? w : h) * 0.6;
  st.each(cs, ct, ay * 1.3, ay * 1.3, ax * 1.3, (i, e, x) => {
    const d = Math.hypot(x / ax, e / ay) + 0.2 * vn(x * 40, e * 40, sd | 0);
    if (d < 1.1) {
      const m = 1 - sstep(0.6, 1.1, d);
      st.H[i] -= 0.003 * m * K.k;
      st.OC[i] = Math.min(st.OC[i], 1 - 0.25 * m);
      st.BARE[i] = Math.max(st.BARE[i], m * 0.8);
      st.KEEP[i] = Math.max(st.KEEP[i], 0.6);
    }
  });
}

export function clump(M, st, K, s, th, w, h, d) {
  const R = st.R,
    r = st.rAt(s),
    sd = R() * 60,
    q = [0, 0, 0, 0, 0, 0],
    na = 14,
    nr = 6;
  const { v0, i0 } = M.patch(na, nr, (u, v) => {
    const a = (u % 1) * TAU,
      e = v,
      out = 1 + 0.3 * vn(Math.cos(a) * 1.4 + sd, Math.sin(a) * 1.4, 7);
    const x = Math.cos(a) * e * w * out,
      y = Math.sin(a) * e * h * out;
    const prof = Math.sqrt(Math.max(0, 1 - e * e)) * (0.8 + 0.3 * vn(x * 40 + sd, y * 40, 2));
    const ss = s + y,
      tt = th + x / r;
    st.pt(ss, tt, st.top(ss, tt) + prof * d - 0.004 * e * e - 0.002, q);
    const id = M.add();
    M.pos(id, q[0], q[1], q[2]);
    for (let c = 0; c < 3; c++) M.N0[id * 3 + c] = q[3 + c];
    M.col(id, 0.9, 0.92, 0.95);
    M.M[id] = 2;
    M.AO[id] = lerp(1, 0.85, e);
    M.X[id * 4] = d;
    M.GB[id * 8 + 4] = 1;
    M.UV[id * 2] = x;
    M.UV[id * 2 + 1] = y;
    M.G[id * 2] = x;
    M.G[id * 2 + 1] = y;
  });
  M.face(v0, i0);
}
export { hash };

export function layer(M, st, K, s, th, w, h, lift) {
  const R = st.R,
    r = st.rAt(s),
    q = [0, 0, 0, 0, 0, 0],
    sd = R() * 80;
  const nu = clamp(Math.round(w / 0.006), 8, 28),
    nv = clamp(Math.round(h / 0.005), 5, 12);
  const side = R() > 0.6,
    sg = R.sg(),
    tone = R.g() * 0.08 + 0.06,
    wave = R.r(0.7, 1.6),
    thick = 0.0015,
    ph = R() * 3;
  const edge = [];
  for (let i = 0; i <= nu; i++) edge.push(0.85 + 0.15 * vn((i / nu) * 4, sd, 2) + 0.04 * vn((i / nu) * 13, sd, 3));
  const H = (f, g) => {
    const m = Math.pow(Math.sin(g * PI), 0.8) * (0.7 + 0.3 * Math.sin(g * PI * 2 * wave + ph));
    return thick * sstep(0, 0.3, f) * sstep(0, 0.15, Math.min(g, 1 - g)) - 0.0012 + lift * Math.pow(f, 2.5) * m;
  };
  const pos = (f, g, i) => {
    const e = edge[i] * (0.7 + 0.3 * Math.sin(g * PI));
    const a = g - 0.5,
      b = f * e - 0.4;
    return side ? [s + a * h, th + (sg * b * w) / r] : [s - b * h, th + (a * w) / r];
  };
  const base = (ss, tt) => st.base(ss, tt) + Math.max(-0.002, st.at(st.H, ss, tt));
  const { v0, i0 } = M.patch(nu, nv, (g, f, i) => {
    const [ss, tt] = pos(f, g, i);
    st.pt(ss, tt, base(ss, tt) + H(f, g), q);
    const id = barkV(M, st, ss, tt, q);
    M.X[id * 4] *= 0.5;
    M.X[id * 4 + 1] = 0;
    M.X[id * 4 + 2] = 0;
    M.TN[id] = tone;
    M.OC[id] = 1.03;
  });
  M.face(v0, i0);
  const b = M.patch(nu, 3, (g, v, i) => {
    const f = 0.5 + 0.5 * v;
    const [ss, tt] = pos(f, g, i);
    st.pt(ss, tt, base(ss, tt) + H(f, g) - 0.0008 * (1 - v) - 0.0002, q);
    const id = barkV(M, st, ss, tt, q);
    M.X[id * 4] = 0;
    M.X[id * 4 + 1] = 0;
    M.X[id * 4 + 2] = 0;
    M.K[id] = 1;
    M.OC[id] = lerp(0.6, 0.9, v);
    M.LT[id] = 0.3;
    M.TN[id] = -0.6;
  });
  M.face(b.v0, b.i0, -1);
  const cs = side ? s : s - h * 0.45,
    ct = side ? th + (sg * w * 0.45) / r : th,
    ax = side ? w * 0.2 : w * 0.5,
    ay = side ? h * 0.5 : h * 0.25;
  st.each(cs, ct, ay * 1.2, ay * 1.2, ax * 1.2, (i, e, x) => {
    const d = Math.hypot(x / ax, e / ay);
    if (d < 1.1) {
      const m = 1 - sstep(0.4, 1.1, d);
      st.OC[i] = Math.min(st.OC[i], 1 - 0.3 * m);
      st.BARE[i] = Math.max(st.BARE[i], 0.5 * m);
    }
  });
}

export function repeel(M, g, L, out, shift, k = 2) {
  const n = L.length,
    a = L[0];
  if (L[n - 1] - a !== n - 1) return false;
  let W = 1;
  while (W < n && g.aux[(a + W) * 4 + 1] > g.aux[(a + W - 1) * 4 + 1]) W++;
  const H = n / W;
  if (W < 4 || H < 3 || H !== (H | 0)) return false;
  const cr = (p0, p1, p2, p3, t) =>
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const at = (A, w, c, u, v, cub) => {
    const x = u * (W - 1),
      y = v * (H - 1),
      i = Math.min(W - 2, x | 0),
      j = Math.min(H - 2, y | 0),
      fu = x - i,
      fv = y - j;
    const G = (ii, jj) => A[(a + clamp(jj, 0, H - 1) * W + clamp(ii, 0, W - 1)) * w + c];
    if (!cub) return lerp(lerp(G(i, j), G(i + 1, j), fu), lerp(G(i, j + 1), G(i + 1, j + 1), fu), fv);
    const r = (jj) => cr(G(i - 1, jj), G(i, jj), G(i + 1, jj), G(i + 2, jj), fu);
    return cr(r(j - 1), r(j), r(j + 1), r(j + 2), fv);
  };
  const sd = g.positions[a * 3] * 37 + g.positions[a * 3 + 1] * 11;
  const { v0, i0 } = M.patch((W - 1) * k, (H - 1) * k, (u, v) => {
    const id = M.add();
    const uu = u * (1 - 0.06 * Math.abs(vn(v * 9, Math.round(sd), 3)) * sstep(0.7, 1, u));
    for (let c = 0; c < 3; c++) {
      M.P[id * 3 + c] = at(g.positions, 3, c, uu, v, 1) + shift[c];
      M.N0[id * 3 + c] = at(g.normals, 3, c, uu, v);
      M.C[id * 3 + c] = M.Bc[id * 3 + c] = at(g.base, 3, c, uu, v);
    }
    M.M[id] = 5;
    M.R[id] = g.roughness[a];
    M.K[id] = 1;
    M.AO[id] = at(g.ao, 1, 0, uu, v);
    M.UV[id * 2] = at(g.uvs, 2, 0, uu, v);
    M.UV[id * 2 + 1] = at(g.uvs, 2, 1, uu, v);
    for (let c = 0; c < 4; c++) M.X[id * 4 + c] = at(g.aux, 4, c, uu, v);
    M.G[id * 2] = u * 0.1;
    M.G[id * 2 + 1] = v * 0.1;
    M.OC[id] = 1;
    M.LT[id] = 0.4;
  });
  M.face(v0, i0, 1);
  for (let i = v0 * 3; i < M.n * 3; i++) M.N0[i] = out[i % 3];
  return true;
}
