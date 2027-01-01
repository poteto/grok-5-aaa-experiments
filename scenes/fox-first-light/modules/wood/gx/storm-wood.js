import * as W from './wild-core.js';
import { rng, makeNoise, clamp, lerp, sat, sstep, nrm, spin } from './wild-core.js';
import {
  TAU,
  add,
  sub,
  cross,
  dot,
  norm,
  frames,
  sweep,
  barkVert,
  barkM1,
  snowVert,
  fixUp,
  M_SPLIT,
  M_PEEL,
} from './storm-geo.js';

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const angd = (a, b) => {
  const d = a - b;
  return d - TAU * Math.round(d / TAU);
};
const UP = [0, 1, 0];
const DELTA = 2.1;

const turn = (d, e, a) => {
  const q = sub(
      e,
      d.map((v) => v * dot(d, e)),
    ),
    l = Math.hypot(...q);
  if (l < 1e-5) return d.slice();
  return norm(
    add(
      d.map((v) => v * Math.cos(a)),
      q,
      Math.sin(a) / l,
    ),
  );
};

export function runs(C, step, w = 0.06) {
  const S = [0];
  for (let i = 1; i < C.length; i++)
    S.push(S[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1], C[i][2] - C[i - 1][2]));
  const L = S[S.length - 1],
    n = Math.max(2, Math.ceil(L / step)),
    out = [];
  const at = (s) => {
    s = clamp(s, 0, L);
    let i = 0;
    while (i < C.length - 2 && S[i + 1] < s) i++;
    const t = (s - S[i]) / (S[i + 1] - S[i] || 1);
    return [0, 1, 2, 3].map((k) => lerp(C[i][k], C[i + 1][k], t));
  };
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L,
      p = at(s),
      ww = Math.min(w, s, L - s),
      a = at(s - ww),
      b = at(s + ww);
    out.push([0, 1, 2].map((k) => (a[k] + 2 * p[k] + b[k]) / 4).concat(p[3]));
  }
  return { pts: out, S, L, at };
}

export function growAxis(p0, d0, r0, segs, o = {}) {
  const taper = o.taper ?? 0.12,
    R = rng(o.seed || 1);
  let p = p0.slice(),
    d = norm(d0),
    r = r0,
    s = 0;
  const C = [[...p, r]],
    nodes = [],
    kids = [];
  for (const g of segs) {
    const r1 = r * Math.max(0.5, 1 - taper * g.len);
    p = add(p, d, g.len);
    s += g.len;
    let nd = d;
    if (g.lift) nd = turn(nd, UP, g.lift);
    if (g.jit !== 0)
      nd = norm([
        nd[0] + R.gauss() * (g.jit ?? 0.03),
        nd[1] + R.gauss() * (g.jit ?? 0.03),
        nd[2] + R.gauss() * (g.jit ?? 0.03),
      ]);
    let r2 = r1;
    if (g.kid) {
      const k = g.kid,
        rc = r1 * k.share,
        cd = k.dir ? norm(k.dir) : turn(d, norm(k.to), k.ang ?? 0.75);
      r2 = Math.pow(Math.max(1e-9, r1 ** DELTA - rc ** DELTA), 1 / DELTA);
      const ang = Math.acos(clamp(dot(cd, d), -1, 1)),
        share = (rc * rc) / (r1 * r1);
      nd = turn(nd, sub(d, cd), ang * share * (k.push ?? 0.9));
      const node = { s, p: p.slice(), d: cd, r: rc, rp: r1, share };
      nodes.push(node);
      kids.push({ ...k, ...node });
    } else if (g.scar) nodes.push({ s, p: p.slice(), d: norm(g.scar), r: r1 * 0.3, rp: r1, share: 0.09, scar: 1 });
    C.push([...p, r1]);
    d = nd;
    r = r2;
    if (r2 < r1 - 1e-4) {
      const st = Math.min(0.07, r1 * 1.1);
      p = add(p, d, st);
      s += st;
      C.push([...p, r]);
    }
  }
  return { C, nodes, kids, L: s, end: { p, d, r } };
}

export function meshAxis(B, A, lod, o = {}) {
  const seed = o.seed || 1,
    N = makeNoise(seed * 131 + 7),
    R = rng(seed * 17 + 3);
  const r0 = A.C[0][3],
    fine = o.fine ?? 1;
  const step = [Math.max(0.025, r0 * 0.35) / fine, 0.12, 0.3][lod];
  const { pts } = runs(A.C, step, o.ease ?? Math.max(0.03, r0 * 0.9));
  const F = frames(pts),
    sides = o.sides ? o.sides[lod] : [r0 > 0.06 ? 28 : r0 > 0.03 ? 14 : 8, r0 > 0.06 ? 10 : 6, 5][lod];
  const mm = barkM1(o.sd ?? R(), r0, !!o.dead, 1);
  const fAt = (s) => {
    let i = 0;
    while (i < F.length - 1 && F[i].s < s) i++;
    return F[i];
  };
  const nodes = A.nodes.map((n) => {
    const f = fAt(n.s);
    return { ...n, th: Math.atan2(dot(n.d, f.B), dot(n.d, f.A)) };
  });
  const ph = R() * 6,
    tw = R.range(0.3, 0.8),
    collar = o.collar ?? 0.3,
    cl = o.collarLen ?? r0 * 4;
  const oval = o.oval ?? 0.1;
  const nodeK = (s, th) => {
    let k = 0;
    for (const n of nodes) {
      const e = s - n.s,
        w = n.rp * 1.6;
      if (e < -w * 4 || e > w * 2.5) continue;
      const f = Math.max(0, Math.cos(th - n.th));
      const along = e < 0 ? Math.exp(-((e / (w * 1.8)) ** 2)) : Math.exp(-((e / (w * 0.8)) ** 2));
      k += (0.08 + 0.5 * n.share) * along * f * f * (n.scar ? 0.6 : 1);
    }
    return k;
  };
  const scarK = (s, th, r) => {
    let c = 0;
    for (const n of nodes) {
      const e = s - n.s;
      if (e < -0.4 || e > 0.2) continue;
      const x = Math.abs(angd(th, n.th)) * r,
        w = n.r * 1.5 + 0.015;
      const y = e + x * 0.9 + n.r * 0.4;
      const core = Math.exp(-((x / w) ** 2) - (e / (w * 1.1)) ** 2);
      const chev = Math.exp(-((y / (w * 0.55)) ** 2)) * (1 - sstep(w, w * 3.2, x));
      c = Math.max(c, core, chev * 0.95);
    }
    return c;
  };
  sweep(
    B,
    F,
    sides,
    (f, th, dx, dy, dz) => {
      const tilt = 1 - Math.abs(f.d[1]);
      let k =
        1 +
        oval * tilt * 1.6 * (dy * dy - 0.4) +
        0.05 * Math.cos(2 * (th - ph - f.s * tw)) +
        0.03 * Math.cos(3 * th + ph * 2);
      k += 0.045 * N.simplex3(Math.cos(th) * 1.8, Math.sin(th) * 1.8, f.s * 3.5);
      if (f.s < cl) k += collar * (1 - f.s / cl) ** 2;
      k += nodeK(f.s, th);
      if (o.shape) k += o.shape(f, th, dx, dy, dz);
      return k;
    },
    (x, y, z, n, u, v, f, th) => {
      let c = scarK(f.s, th, f.r);
      if (o.crust) c = Math.max(c, o.crust(f, n, th, x, y, z));
      const cav =
        lod < 2 && c > 0.3
          ? 0.6 * (1 - sstep(0, 0.25, Math.abs(N.simplex3(Math.cos(th) * 3, Math.sin(th) * 3, f.s * 2))))
          : 0;
      barkVert(B, x, y, z, n, u, v + (o.v0 ?? 3), (o.ao ?? 0.95) * lerp(0.85, 1, sstep(0, cl, f.s)), sat(c), cav, mm);
    },
  );
  return F;
}

export function twigs(B, p, d, len, r, bud = 12, o = {}) {
  return B.branch(p, norm(d), len, Math.max(0.004, r), {
    kind: W.K_DARK,
    dead: 0,
    droop: 0.8,
    up: 0.5,
    kink: 0.13,
    ang2: 43,
    twigs: 1.3,
    dens: 1.2,
    depth: 2,
    budget: bud,
    n: 6,
    ...o,
  });
}

export function bough(B, k, lod, seed, o = {}) {
  const R = rng(seed),
    n = o.n ?? 4,
    segs = [];
  let az = R() * TAU;
  for (let i = 0; i < n; i++) {
    az += 2.4 + R.gauss() * 0.3;
    const to = spin(k.d, 1.4, az);
    to[1] = Math.abs(to[1]) * 0.5 + 0.1;
    segs.push({
      len: (k.len / n) * R.range(0.8, 1.2),
      lift: (o.lift ?? 0.08) - (o.sag ?? 0.12) * (i / n),
      jit: 0.06,
      kid:
        i < n - 1
          ? {
              to,
              ang: clamp(0.75 + R.gauss() * 0.17, 0.5, 1.05),
              share: R.range(0.45, 0.6),
              len: k.len * R.range(0.35, 0.55) * (1 - i * 0.12),
            }
          : null,
    });
  }
  const A = growAxis(add(k.p, k.d, -k.rp * 0.3), k.d, k.r, segs, { seed, taper: o.taper ?? 0.35 });
  const dark = o.dark ?? 0.5;
  meshAxis(B, A, lod, {
    seed,
    sd: R(),
    collar: 0.45,
    collarLen: k.rp + k.r * 3,
    v0: 5,
    dead: o.dead,
    crust: (f, nn) =>
      Math.max(0.85 * (1 - sstep(k.rp, k.rp + 0.12, f.s)), dark * sstep(0.1, 0.8, f.t), sstep(0.022, 0.012, f.r) * 0.9),
  });
  const bud = o.bud ?? 10,
    to = o.twig || {};
  for (const c of A.kids) twigs(B, c.p, c.d, c.len, c.r, bud, to);
  twigs(B, A.end.p, A.end.d, k.len * 0.5, A.end.r, bud + 4, to);
  return A;
}

export function tear(seed, r, o = {}) {
  const R = rng(seed),
    N = makeNoise(seed + 11);
  const fa = o.fall ?? 0,
    ux = Math.cos(fa),
    uy = Math.sin(fa);
  const rise = o.rise ?? r * 1.2,
    rough = o.rough ?? 1,
    hollow = o.hollow ?? 0.25;
  const slabs = [];
  let s0 = -1.1;
  while (s0 < 1.1) {
    const w = R.range(0.12, 0.3),
      cuts = [];
    let t0 = -1.2;
    while (t0 < 1.2) {
      cuts.push([t0, R.gauss() * 0.5, R()]);
      t0 += R.range(0.3, 0.8);
    }
    slabs.push({ s: s0, w, off: R.gauss() * 0.5, cuts, tilt: R.gauss() * 0.3 });
    s0 += w;
  }
  const slabAt = (s, t) => {
    const sw = s + 0.08 * N.simplex2(t * 1.5, 3.3);
    let q = slabs[0];
    for (const b of slabs) {
      if (b.s <= sw) q = b;
      else break;
    }
    let c = q.cuts[0];
    for (const k of q.cuts) {
      if (k[0] <= t) c = k;
      else break;
    }
    return [q, c, (sw - q.s) / q.w];
  };
  const st = (x, y) => [x * ux + y * uy, -x * uy + y * ux];
  const broad = (x, y) => {
    const [s, t] = st(x, y);
    const k = sat(0.5 - 0.5 * s + (o.skew || 0) * t);
    return rise * (o.prof ? o.prof(k, t) : k * k * (1.6 - 0.6 * k) + 0.0 * k);
  };
  const H = (x, y) => {
    const [s, t] = st(x, y),
      [q, c, u] = slabAt(s, t),
      rad = Math.hypot(x, y);
    let h = broad(x, y);
    h += r * rough * (0.16 * q.off + 0.1 * c[1] + 0.12 * q.tilt * (u - 0.5) * 2);
    h +=
      r *
      rough *
      (0.07 * N.simplex2(s * 4, t * 2.5) +
        0.04 * N.simplex2(s * 8 + 9, t * 5) +
        0.023 * N.simplex2(s * 16, t * 10 + 4));
    h -= r * hollow * (1 - sstep(0.1, 0.85, rad));
    return h;
  };
  return { H, broad, st, slabAt, ux, uy, r, rise };
}

export function tearFace(B, T, map, up, lod, o = {}) {
  const na = [40, 14, 8][lod],
    nr = [12, 4, 2][lod],
    rim = o.rim || (() => 1),
    rot = o.rot ?? 0.5,
    r = T.r;
  const G = [];
  for (let j = 0; j <= nr; j++) {
    const row = [];
    for (let i = 0; i < na; i++) {
      const a = ((i + (j % 2) * 0.5) / na) * TAU,
        q = Math.max(0.03, j / nr) * 0.985,
        x = Math.cos(a) * q,
        y = Math.sin(a) * q,
        k = rim(a);
      const h = T.H(x, y) - (j === nr ? r * 0.04 : 0),
        [s, t] = T.st(x, y),
        c = T.slabAt(s, t)[1];
      row.push({ p: map(x * k, y * k, h), h, q, c: c[2], x, y });
    }
    G.push(row);
  }
  const ao = (v) => clamp(0.62 + 0.3 * v.q + 0.25 * (v.h / (T.rise + 1e-3)), 0.5, 1);
  const tri = (A, Bq, C) => {
    let n = norm(cross(sub(Bq.p, A.p), sub(C.p, A.p)));
    if (dot(n, up) < 0) n = n.map((v) => -v);
    n = norm(add(n, up, 0.35));
    const tn = sat(rot + (C.c - 0.5) * 0.35 + (1 - C.q) * 0.3);
    const V = (v) =>
      B.vert(v.p[0], v.p[1], v.p[2], n[0], n[1], n[2], M_SPLIT, ao(v), o.dust ? o.dust(v.x, v.y, v.h) : 0, tn);
    B.tri(V(A), V(Bq), V(C));
  };
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < na; i++) {
      const A = G[j][i],
        Bq = G[j][(i + 1) % na],
        C = G[j + 1][(i + 1) % na],
        D = G[j + 1][i];
      tri(A, Bq, C);
      tri(A, C, D);
    }
  const c0 = G[0][0];
  for (let i = 1; i < na - 1; i++) tri(c0, G[0][i], G[0][i + 1]);
}

export function fibres(B, T, map, up, lod, seed, o = {}) {
  if (lod > 1) return;
  const R = rng(seed),
    n = Math.round((o.n ?? 10) * (lod ? 0.5 : 1)),
    r = T.r,
    rot = o.rot ?? 0.45;
  const tri = (a, b, c, ctr, ao, tn) => {
    let nn = norm(cross(sub(b, a), sub(c, a)));
    if (dot(nn, sub(mix3(a, b, 0.5), ctr)) < 0) nn = nn.map((v) => -v);
    const V = (p, i) => B.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], M_SPLIT, ao[i], 0, tn);
    B.tri(V(a, 0), V(b, 1), V(c, 2));
  };
  for (let i = 0; i < n; i++) {
    const s = lerp(o.s0 ?? -0.9, o.s1 ?? 0.3, R() ** 1.3),
      tm = Math.sqrt(Math.max(0, 0.85 - s * s)),
      t = R.range(-tm, tm);
    const L = r * (o.len ?? 0.6) * (0.25 + 1.2 * R() ** 2.2),
      w = R.range(0.07, 0.2),
      th = R.range(0.03, 0.07);
    const P = (ds, dt, e) => {
      const ss = s + ds,
        tt = t + dt;
      return map(ss * T.ux - tt * T.uy, ss * T.uy + tt * T.ux, e);
    };
    const h = T.H(s * T.ux - t * T.uy, s * T.uy + t * T.ux) - r * 0.15;
    const lean = ((o.lean ?? 0.1) * L) / r + R.gauss() * 0.04,
      sk = R.gauss() * 0.06,
      tipw = w * R.range(0.15, 0.6);
    const ring = (k, ww, tt) =>
      [
        [-tt, -ww],
        [-tt, ww],
        [tt, ww * 0.8],
        [tt, -ww * 0.8],
      ].map(([a, b], m) => P(a + lean * k, b + sk * k, h + (L + r * 0.15) * k - (k > 0.9 ? (m % 2) * L * 0.25 : 0)));
    const A = ring(0, w, th),
      M = ring(0.6, lerp(w, tipw, 0.5), th * 0.8),
      C = ring(1, tipw, th * 0.3);
    const tn = sat(rot + R.range(-0.2, 0.2));
    for (const [X, Y, a0, a1] of [
      [A, M, 0.7, 0.9],
      [M, C, 0.9, 1],
    ]) {
      const ctr = mix3(X[0], X[2], 0.5);
      for (let m = 0; m < 4; m++) {
        const m1 = (m + 1) % 4;
        tri(X[m], X[m1], Y[m1], ctr, [a0, a0, a1], tn);
        tri(X[m], Y[m1], Y[m], ctr, [a0, a1, a1], tn);
      }
    }
    tri(C[0], C[1], C[2], [C[0][0], C[0][1] - 1, C[0][2]], [1, 1, 1], tn);
    tri(C[0], C[2], C[3], [C[0][0], C[0][1] - 1, C[0][2]], [1, 1, 1], tn);
  }
}

export function topSnow(B, T, map, lod, seed, o = {}) {
  const N = makeNoise(seed),
    r = T.r,
    na = [28, 12, 8][lod],
    nr = [8, 4, 2][lod];
  const depth = o.depth ?? 0.05,
    rho = 120,
    mu = 0.5,
    coh = 75,
    g = 9.81;
  const sm = (x, y) => {
    let a = 0;
    for (const [i, j] of [
      [0, 0],
      [0.3, 0],
      [-0.3, 0],
      [0, 0.3],
      [0, -0.3],
    ])
      a += T.H(clamp(x + i, -1, 1), clamp(y + j, -1, 1));
    return a / 5;
  };
  const cx = o.cx || 0,
    cy = o.cy || 0,
    ext = o.ext ?? 0.95;
  const v0 = B.M.v.n,
    i0 = B.M.ni;
  for (let j = 0; j <= nr + 1; j++)
    for (let i = 0; i < na; i++) {
      const a = (i / na) * TAU,
        q = Math.min(1, j / nr);
      const e = ext * (1 + 0.12 * N.simplex2(Math.cos(a) * 1.3, Math.sin(a) * 1.3));
      let x = cx + Math.cos(a) * q * e,
        y = cy + Math.sin(a) * q * e;
      const l = Math.hypot(x, y),
        lim = 1.0 + (o.over ?? 0.012) / r;
      if (l > lim) {
        x *= lim / l;
        y *= lim / l;
      }
      const hx = clamp(x, -0.97, 0.97),
        hy = clamp(y, -0.97, 0.97),
        base = sm(hx, hy);
      const gx = (sm(hx + 0.25, hy) - sm(hx - 0.25, hy)) / (0.5 * r),
        gy = (sm(hx, hy + 0.25) - sm(hx, hy - 0.25)) / (0.5 * r);
      const th = Math.atan(Math.hypot(gx, gy)),
        drive = Math.sin(th) - mu * Math.cos(th);
      const hmax = drive <= 0 ? 1 : coh / (rho * g * drive);
      const prof = Math.sqrt(Math.max(0, 1 - q ** 3));
      let h = Math.min(depth, hmax) * prof * (1 + 0.25 * N.simplex2(x * 2.5 + 5, y * 2.5));
      if (o.mask) h *= o.mask(x, y);
      const top = j > nr ? base - 0.03 : Math.max(base + h, h > 0.004 ? T.H(hx, hy) + h * 0.5 : base - 0.02);
      const p = map(j > nr ? x * 0.93 : x, j > nr ? y * 0.93 : y, top);
      snowVert(B, p[0], p[1], p[2], lerp(1, 0.85, q));
    }
  for (let j = 0; j <= nr; j++)
    for (let i = 0; i < na; i++) {
      const a = v0 + j * na + i,
        b = v0 + j * na + ((i + 1) % na);
      B.quad(a, b, b + na, a + na);
    }
  fixUp(B, v0, i0);
}

export function flap(B, p, out, ax, w, h, R) {
  const t = norm(cross(ax, out)),
    sg = R() < 0.5 ? 1 : -1,
    cu = R.range(0.6, 1.6);
  B.grid(
    5,
    3,
    (u, v) => {
      const a = u * cu,
        rr = w / cu;
      const q = add(
        add(add(p, t, sg * Math.sin(a) * rr), out, (1 - Math.cos(a)) * rr + 0.004),
        ax,
        (v - 0.5) * h * (1 - 0.4 * u) + 0.01 * Math.sin(u * 7 + v * 3),
      );
      return [q[0], q[1], q[2], 0.9, 0, 0.25 + 0.5 * u];
    },
    M_PEEL,
  );
}

export function stump(B, lod, o) {
  const R = rng(o.seed),
    N = makeNoise(o.seed + 5),
    r = o.r,
    h0 = o.h,
    sd = o.sd ?? R();
  const lean = o.lean || [0, 0],
    m1 = barkM1(sd, r, true, 1);
  const T = tear(o.seed, r, {
    fall: o.fall ?? 0,
    rise: o.rise ?? r * 1.3,
    rough: o.rough ?? 1,
    hollow: o.hollow ?? 0.25,
    skew: o.skew,
    prof: o.prof,
  });
  const ph = R() * 6,
    ph2 = R() * 6;
  const roots = Array.from({ length: 5 }, (_, i) => [i * 1.26 + R.gauss() * 0.3, R.range(0.1, 0.25)]);
  const knots = o.knots || [[R() * TAU, h0 * R.range(0.4, 0.8), 0.12]];
  const ax = (y) => {
    const k = Math.max(0, y + 0.1);
    return [lean[0] * k + 0.012 * N.simplex2(y * 2, 1), lean[1] * k + 0.012 * N.simplex2(y * 2, 7)];
  };
  const rad = (a, y) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    let k =
      1 + 0.06 * Math.cos(2 * a + ph) + 0.04 * Math.cos(3 * a + ph2 + y) + 0.05 * N.simplex3(c * 1.4, y * 2.5, s * 1.4);
    const fl = Math.exp(-Math.max(0, y) / 0.16);
    let bt = 0;
    for (const [b, m] of roots) bt += m * Math.exp(-((angd(a, b) / 0.4) ** 2));
    k += fl * (0.06 + bt);
    for (const [b, ky, m] of knots) k += m * Math.exp(-((angd(a, b) / 0.45) ** 2) - ((y - ky) / 0.06) ** 2);
    return r * k * (1 - 0.08 * sat(y / (h0 + 0.2)));
  };
  const [tx, tz] = ax(h0);
  const map = (x, y, e) => [tx + x * r + lean[0] * e, h0 + e, tz + y * r + lean[1] * e];
  const rim = (a) => rad(a, h0) / r;
  const na = [40, 14, 8][lod],
    nv = [Math.min(30, Math.ceil((h0 + 0.4) / 0.035)), 8, 4][lod];
  const G = [],
    E = [];
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU;
    E.push(T.H(Math.cos(a) * 0.985, Math.sin(a) * 0.985) - r * 0.02 + (o.lip ? o.lip(a) : 0));
  }
  for (let j = 0; j <= nv; j++) {
    const row = [];
    for (let i = 0; i < na; i++) {
      const a = (i / na) * TAU,
        t = j / nv,
        y = lerp(-0.3, h0 + E[i], t);
      let x, z;
      if (y <= h0) {
        const [cx, cz] = ax(y),
          q = rad(a, y);
        x = cx + Math.cos(a) * q;
        z = cz + Math.sin(a) * q;
      } else {
        const e = y - h0,
          q = rad(a, h0) * (1 - 0.03 * sat(e / 0.2));
        [x, , z] = map((Math.cos(a) * q) / r, (Math.sin(a) * q) / r, e);
      }
      row.push([x, y, z]);
    }
    G.push(row);
  }
  const v0 = B.M.v.n,
    Wd = na + 1;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= na; i++) {
      const ii = i % na,
        p = G[j][ii],
        A = G[j][(ii + na - 1) % na],
        C = G[j][(ii + 1) % na],
        D = G[Math.max(0, j - 1)][ii],
        U = G[Math.min(nv, j + 1)][ii];
      const a = (ii / na) * TAU;
      let n = norm(cross(sub(C, A), sub(U, D)));
      if (n[0] * Math.cos(a) + n[2] * Math.sin(a) < 0) n = n.map((v) => -v);
      const y = p[1],
        below = h0 + E[ii] - y;
      let loss =
        (o.loss ?? 0.3) +
        0.45 * (1 - sstep(0, o.foot ?? 0.3, y)) +
        0.4 * (1 - sstep(0, 0.12, below)) +
        0.25 * N.simplex2(Math.cos(a) * 1.2 + sd * 9, y * 1.8 + Math.sin(a));
      if (o.lossAt) loss += o.lossAt(a, y, below);
      for (const [b, ky] of knots)
        loss = Math.max(loss, 0.9 * Math.exp(-((angd(a, b) / 0.35) ** 2) - ((y - ky) / 0.05) ** 2));
      barkVert(
        B,
        p[0],
        y,
        p[2],
        n,
        i / na,
        y + 0.3,
        lerp(0.72, 1, sstep(0, 0.35, y)) * (o.ao ?? 1),
        sat(loss),
        (o.moss ?? 0.4) * (1 - sstep(0, 0.3, y)),
        m1,
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < na; i++) {
      const q = v0 + j * Wd + i;
      B.quad(q, q + 1, q + Wd + 1, q + Wd);
    }
  const mapR = (x, y, e) => {
    const k = rim(Math.atan2(y, x));
    return map(x * k, y * k, e);
  };
  tearFace(B, T, map, UP, lod, { rim, rot: o.rot ?? 0.5, dust: o.dust });
  fibres(B, T, mapR, UP, lod, o.seed + 3, {
    n: o.fibres ?? 10,
    len: o.flen ?? 0.6,
    rot: (o.rot ?? 0.5) - 0.1,
    s0: o.fs0,
    s1: o.fs1,
    lean: o.flean,
  });
  if (o.snow) topSnow(B, T, mapR, lod, o.seed + 9, o.snow);
  return {
    T,
    map,
    rad,
    ax,
    m1,
    sd,
    at: (a, y, k = 1) => {
      const [cx, cz] = ax(y),
        q = rad(a, y) * k;
      return [cx + Math.cos(a) * q, y, cz + Math.sin(a) * q];
    },
  };
}

export function tornEnd(B, f, seed, lod, o = {}) {
  const sg = o.sg ?? 1,
    d = f.d.map((v) => v * sg),
    r = f.r;
  const fall = o.dir ? Math.atan2(dot(o.dir, f.B), dot(o.dir, f.A)) : 0;
  const T = tear(seed, r, {
    fall,
    rise: o.rise ?? r * 1.4,
    rough: o.rough ?? 1.2,
    hollow: o.hollow ?? 0.3,
    prof: o.prof,
  });
  const k = o.k ?? 0.97;
  const map = (x, y, e) => [
    f.p[0] + (f.A[0] * x + f.B[0] * y) * r * k + d[0] * e,
    f.p[1] + (f.A[1] * x + f.B[1] * y) * r * k + d[1] * e,
    f.p[2] + (f.A[2] * x + f.B[2] * y) * r * k + d[2] * e,
  ];
  const na = [32, 12, 8][lod],
    nv = lod ? 2 : 5,
    v0 = B.M.v.n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= na; i++) {
      const a = ((i % na) / na) * TAU,
        x = Math.cos(a),
        y = Math.sin(a),
        t = j / nv,
        e = lerp(-r * 0.4, T.H(x * 0.985, y * 0.985), t);
      const p = map(x, y, e),
        n = norm(sub(map(x, y, 0), f.p));
      if (o.m1 != null)
        barkVert(B, p[0], p[1], p[2], n, i / na, f.s + e * sg, 0.95, lerp(o.loss0 ?? 0.4, 0.85, t), 0, o.m1);
      else B.vert(p[0], p[1], p[2], n[0], n[1], n[2], M_SPLIT, 0.9, 0, o.rot ?? 0.5);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < na; i++) {
      const q = v0 + j * (na + 1) + i;
      B.quad(q, q + 1, q + na + 2, q + na + 1);
    }
  tearFace(B, T, map, d, lod, { rot: o.rot ?? 0.5 });
  fibres(B, T, map, d, lod, seed + 1, { n: o.fibres ?? 10, len: o.flen ?? 0.7, rot: (o.rot ?? 0.5) - 0.1, lean: 0 });
}
