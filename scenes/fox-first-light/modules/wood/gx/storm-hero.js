import * as W from './wild-core.js';
import { rng, makeNoise, clamp, lerp, sat, sstep, smin, smax, nrm, spin } from './wild-core.js';
import * as G from './storm-geo.js';
import * as P from './storm-plan.js';
import * as Wd from './storm-wood.js';
const { TAU, add, sub, cross, dot, norm, spline, along, frames, sweep, barkVert, barkM1, tube, snowCap, blob, wander } =
  G;

const barkM1d = (seed, r, d) => W.un8(seed, Math.min(1, r / 0.5), 1, 0.75 + 0.25 * d);
const angd = (a, b) => {
  let d = a - b;
  return d - TAU * Math.round(d / TAU);
};
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function breakEnd(B, f, R, len, sg, lod, rot = 0.5, m1 = null, fill = false) {
  const n = [18, 10, 6][lod],
    r = f.r,
    d = f.d.map((v) => v * sg),
    slant = R() * TAU;
  const rad = (a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [f.A[0] * c + f.B[0] * s, f.A[1] * c + f.B[1] * s, f.A[2] * c + f.B[2] * s];
  };
  const N = makeNoise((R() * 1e6) | 0);
  const hgt = (a) => {
    const side = 0.5 + 0.5 * Math.cos(a - slant);
    const j = N.simplex2(Math.cos(a) * 2.5, Math.sin(a) * 2.5);
    return len * (0.08 + 0.75 * side ** 2.2) * (0.7 + 0.5 * j) + r * 0.1 * (1 + j);
  };
  const rows = lod ? 2 : 5;
  const v0 = B.M.v.n;
  for (let j = 0; j <= rows; j++)
    for (let k = 0; k <= n; k++) {
      const a = ((k % n) / n) * TAU,
        o = rad(a),
        t = j / rows,
        e = hgt(a) * t - r * 0.15 * (1 - t);
      const rr = r * (1 - 0.12 * t * t) * (1 + 0.04 * N.simplex2(a * 3, t * 2));
      const p = add(add(f.p, o, rr), d, e);
      if (m1 != null) barkVert(B, p[0], p[1], p[2], o, k / n, f.s + e * sg, 0.95, 0.45 + 0.5 * t, 0, m1);
      else B.vert(p[0], p[1], p[2], o[0], o[1], o[2], G.M_SPLIT, 0.95, 0, rot);
    }
  for (let j = 0; j < rows; j++)
    for (let k = 0; k < n; k++) {
      const q = v0 + j * (n + 1) + k;
      B.quad(q, q + 1, q + n + 2, q + n + 1);
    }
  const v1 = B.M.v.n;
  for (let j = 0; j <= 2; j++)
    for (let k = 0; k <= n; k++) {
      const a = ((k % n) / n) * TAU,
        o = rad(a),
        h = hgt(a);
      const rr = r * [0.88, 0.62, 0.05][j],
        e = (fill ? [h, h * 0.5 + r * 0.05, r * 0.12] : [h, h * 0.45 - r * 0.1, -r * 0.7])[j];
      const p = add(add(f.p, o, rr), d, e),
        nn = norm(add(d, o, -0.8));
      B.vert(
        p[0],
        p[1],
        p[2],
        nn[0],
        nn[1],
        nn[2],
        G.M_SPLIT,
        (fill ? [0.95, 0.9, 0.85] : [0.95, 0.7, 0.4])[j],
        0,
        Math.min(1, rot + j * (fill ? 0.08 : 0.25)),
      );
    }
  for (let j = 0; j < 2; j++)
    for (let k = 0; k < n; k++) {
      const q = v1 + j * (n + 1) + k;
      B.quad(q, q + 1, q + n + 2, q + n + 1);
    }
  if (lod < 2)
    for (let i = 0; i < (lod ? 3 : 6); i++) {
      const a = slant + R.gauss() * 0.7,
        o = rad(a),
        t = rad(a + 1.57),
        w = r * R.range(0.1, 0.22);
      const b0 = add(add(f.p, o, r * R.range(0.6, 0.85)), d, hgt(a) * 0.5),
        L = len * R.range(0.25, 0.6);
      const tip = add(add(b0, d, L), o, r * R.range(-0.15, 0.2));
      const pts = [add(b0, t, w), add(b0, t, -w), add(b0, o, -w * 1.2)];
      for (let q = 0; q < 3; q++) {
        const A = pts[q],
          C = pts[(q + 1) % 3];
        let nn = norm(cross(sub(C, A), sub(tip, A)));
        if (dot(nn, sub(mix3(A, C, 0.5), mix3(mix3(pts[0], pts[1], 0.5), pts[2], 0.33))) < 0) nn = nn.map((v) => -v);
        const V = (p, ao) => B.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], G.M_SPLIT, ao, 0, rot);
        B.tri(V(A, 0.8), V(C, 0.8), V(tip, 1));
      }
    }
}

function fungus(B, p, out, s, lod, pale = 0) {
  const o = nrm(out[0], 0, out[2]),
    sd = [o[2], 0, -o[0]];
  const nu = lod ? 6 : 12,
    nv = lod ? 3 : 7;
  B.grid(
    nu,
    nv,
    (u, v) => {
      const a = (u - 0.5) * 2.9,
        q = Math.max(0, (v - 0.2) / 0.8),
        prof = v < 0.2 ? lerp(0.2, 1, v / 0.2) : Math.sqrt(Math.max(0, 1 - q * q * 0.98));
      const y = v < 0.2 ? -0.04 * s : q * s * 0.8;
      const rr = s * prof * (1 + 0.05 * Math.sin(v * 22));
      const fx = Math.cos(a) * rr * 0.85 - s * 0.2,
        sx = Math.sin(a) * rr * 1.15;
      return [
        p[0] + o[0] * fx + sd[0] * sx,
        p[1] + y,
        p[2] + o[2] * fx + sd[2] * sx,
        v < 0.2 ? 0.65 : 0.95,
        v > 0.7 ? 0.5 : 0,
        v < 0.25 ? 1 : pale * 0.6,
      ];
    },
    G.M_FUNGUS,
  );
}

function curl(B, p, out, ax, s, R) {
  const t = norm(cross(ax, out)),
    sg = R() < 0.5 ? 1 : -1,
    turn = R.range(2.5, 4.5);
  B.grid(
    6,
    2,
    (u, v) => {
      const a = u * turn,
        rr = s * 0.3;
      const q = add(
        add(add(p, t, sg * (Math.sin(a) * rr + u * s * 0.4)), out, (1 - Math.cos(a)) * rr * 0.8),
        ax,
        (v - 0.5) * s * (1 - u * 0.5) + u * s * 0.2,
      );
      return [q[0], q[1], q[2], 0.9, 0, u > 0.45 ? 0.7 : 0.1];
    },
    G.M_PEEL,
  );
}

function stub(B, R, p, d, len, rr, lod, sd, loss = 0.6) {
  const S = frames(wander(R, p, d, len, rr * 1.25, rr * 0.8, 4, { kink: 0.08 }));
  if (lod > 1) return;
  const m1 = barkM1(sd, rr, true, 1);
  sweep(
    B,
    S,
    lod ? 5 : 9,
    (f, th) => 1 + 0.1 * Math.sin(th * 3 + f.s * 20),
    (x, y, z, n, u, v, f) => barkVert(B, x, y, z, n, u, v, 0.85, sat(loss + f.t * 0.3), 0, m1),
  );
  if (!lod) breakEnd(B, S[S.length - 1], R, rr * 2, 1, 2, 0.6);
}

export function hero(B, lod, alt = 0) {
  const R = rng(901 + alt),
    N = makeNoise(77 + alt * 5),
    r0 = P.HERO.r;
  const C = [
    [0, -0.5, 0, r0 * 1.1],
    [0.0, 0.0, 0, r0 * 1.05],
    [0.02, 0.45, 0.0, r0],
    [0.08, 0.9, -0.02, r0 * 0.86],
    [0.15, 1.4, -0.04, r0 * 0.83],
    [0.2, 2.0, -0.05, r0 * 0.76],
    [0.2, 3.0, -0.03, r0 * 0.72],
    [0.12, 5, 0.05, r0 * 0.64],
    [0.3, 9, 0.1, r0 * 0.48],
    [0.5, 14, 0, r0 * 0.25],
    [0.6, 18, 0, 0.02],
  ];
  const lowN = [alt ? 70 : 100, 36, 12][lod],
    sides = [alt ? 64 : 96, 28, 10][lod];
  const low = spline(C.slice(0, 7), lowN),
    high = spline(C.slice(6), [16, 8, 5][lod]).slice(1);
  const F = frames(low.concat(high));
  const limbAz = alt ? Math.atan2(0.25, 1) : Math.atan2(0.25, -1);
  const knots = [
    [1.2, 0.3, 0.07, 0.09, 0.12],
    [2.0, 1.15, 0.08, 0.1, 0.16],
    [0.5, 0.75, 0.06, 0.08, 0.1],
    [4.0, 1.6, 0.1, 0.12, 0.12],
    [1.6, 2.3, 0.08, 0.1, 0.1],
    [2.6, 0.55, 0.05, 0.07, 0.08],
  ];
  const roots = [0.3, 1.5, 2.5, 3.7, 5.0].map((a) => [a + R.gauss() * 0.2, R.range(0.15, 0.32)]);
  const crustAt = (az, y) => {
    const tongue =
      0.55 +
      0.3 * N.simplex2(Math.cos(az) * 1.3 + 3, Math.sin(az) * 1.3) +
      0.2 * N.simplex2(Math.cos(az) * 4, Math.sin(az) * 4 + 9);
    return sat(1.05 - (y + 0.05) / (tongue + 0.45));
  };
  const fiss = (az, y) => {
    const cx = Math.cos(az),
      cz = Math.sin(az);
    const w = N.simplex3(cx * 2.2, y * 1.4, cz * 2.2);
    const a = Math.abs(N.simplex3(cx * 4.2 + w * 0.35, y * 1.8 + 5, cz * 4.2));
    return 1 - sstep(0.0, 0.3, a);
  };
  const knotAt = (az, y, sc = 1) => {
    let m = 0,
      s = 0;
    for (const [a, ky, kw, kh, mm] of knots) {
      const dx = angd(az, a) * r0,
        q = (dx / (kw * sc)) ** 2 + ((y - ky + Math.abs(dx) * 0.5) / (kh * sc)) ** 2;
      if (q < 9) {
        const g = Math.exp(-q);
        s += mm * g;
        m = Math.max(m, g);
      }
    }
    return [m, s];
  };
  const shape = (f, th, dx, dy, dz) => {
    const y = f.p[1],
      az = Math.atan2(dz, dx);
    let k = 1 + 0.04 * Math.sin(az * 2 + y * 0.7) + 0.035 * N.simplex3(dx * 1.5, y * 1.3, dz * 1.5);
    const fl = Math.exp(-Math.max(y, -0.1) / 0.25);
    let bt = 0;
    for (const [a, m] of roots) bt += m * Math.exp(-((angd(az, a) / 0.35) ** 2));
    k += fl * (0.08 + bt);
    const dl = angd(az, limbAz);
    k += 0.2 * Math.exp(-((dl / 0.6) ** 2) - ((y - 0.45) / 0.3) ** 2);
    if (y < 3) {
      k += knotAt(az, y)[1];
      if (lod < 2) {
        const c = crustAt(az, y);
        k -= 0.06 * fiss(az, y) * sstep(0.2, 0.7, c);
        k += 0.02 * c * N.simplex3(dx * 9, y * 6, dz * 9);
      }
    }
    return k;
  };
  const m1 = barkM1(alt ? 0.71 : 0.37, r0, false, 1);
  sweep(B, F, sides, shape, (x, y, z, n, u, v, f) => {
    const az = Math.atan2(z - f.p[2], x - f.p[0]);
    let c = crustAt(az, y);
    if (y < 3) {
      c = Math.max(c, 0.95 * knotAt(az, y, 1.3)[0]);
      const dl = angd(az, limbAz);
      c = Math.max(c, 0.85 * Math.exp(-((dl / 0.45) ** 2) - ((y - 0.72) / 0.14) ** 2));
    }
    const cav = lod < 2 && y < 3 ? fiss(az, y) * sstep(0.2, 0.7, c) : 0;
    barkVert(B, x, y, z, n, u, v, 0.78 + 0.22 * sstep(-0.05, 0.4, y), c, cav, m1);
  });
  const OUT = [-1, -0.35, 0],
    IN = [0.8, 0.6, 0];
  const side = (v, z) => [v[0], v[1], z];
  const A = Wd.growAxis(
    [0.02, 0.34, 0],
    [-0.8, 0.6, 0.12],
    0.105,
    [
      { len: 0.3, lift: 0.1, jit: 0 },
      { len: 0.2, lift: 0.09, jit: 0, scar: [-0.4, -0.3, 1] },
      {
        len: 0.2,
        lift: 0.03,
        kid: { to: side(OUT, 0.45), ang: 0.5, share: 0.42, len: 0.75, o: { lift: 0.2, sag: 0.12 } },
      },
      { len: 0.36, lift: 0.02, kid: { to: side(IN, -0.35), ang: 0.6, share: 0.6, len: 1.25 } },
      { len: 0.3, lift: 0.05, scar: [0.1, -0.4, 1] },
      { len: 0.26, lift: 0.04, kid: { to: side(OUT, -0.3), ang: 0.6, share: 0.58, len: 1.0, o: { lift: 0.12 } } },
      { len: 0.4, lift: 0.05, kid: { to: side(IN, 0.5), ang: 0.7, share: 0.55, len: 1.1 } },
      { len: 0.42, lift: 0.05, kid: { to: side(OUT, 0.4), ang: 0.72, share: 0.6, len: 1.0 } },
      { len: 0.6 },
    ],
    { seed: 5, taper: 0.1 },
  );
  const limbCrust = (c0, reach) => (f, n, th, x, y, z) => {
    const tongue =
      reach * (0.75 + 0.5 * N.simplex2(Math.cos(th) * 1.5 + 4, Math.sin(th) * 1.5) + 0.35 * sstep(0.2, -0.8, n[1]));
    return Math.max(
      c0 * (1 - sstep(0.15, tongue, f.s)),
      0.3 * sstep(-0.2, -0.9, n[1]),
      0.5 * sstep(0.35, 0.7, N.simplex3(x * 2.5, y * 4, z * 2.5)),
      0.7 * sstep(0.045, 0.03, f.r),
    );
  };
  Wd.meshAxis(B, A, lod, { seed: 61, sd: 0.61, collar: 0.35, collarLen: 0.55, crust: limbCrust(0.85, 0.75), ao: 1 });
  A.kids.forEach((k, i) => Wd.bough(B, k, lod, 300 + i * 7, { dark: 0.5 + 0.08 * i, bud: 16, ...(k.o || {}) }));
  Wd.twigs(B, A.end.p, A.end.d, 1.4, A.end.r * 0.8, 14);
  const lr = Wd.runs(A.C, 0.05);
  for (const [s, d, l] of [
    [0.62, [-0.3, 0.5, -1], 0.5],
    [1.45, [-0.2, 0.3, 1], 0.55],
    [2.3, [0.2, 0.5, -1], 0.7],
  ])
    Wd.twigs(B, lr.at(s), d, l, 0.008, 10);
  const A2 = Wd.growAxis(
    [0.12, 1.3, 0],
    [0.62, 0.78, -0.2],
    0.075,
    [
      { len: 0.35, lift: 0.08 },
      { len: 0.4, lift: 0.04, kid: { to: [1, -0.3, 0.3], ang: 0.7, share: 0.5, len: 0.9 } },
      { len: 0.45, lift: 0.05, kid: { to: [-0.6, 0.6, -0.6], ang: 0.65, share: 0.55, len: 1.0 } },
      { len: 0.5, lift: 0.05, kid: { to: [1, 0, -0.3], ang: 0.7, share: 0.55, len: 0.9 } },
      { len: 0.6 },
    ],
    { seed: 9, taper: 0.12 },
  );
  Wd.meshAxis(B, A2, lod, { seed: 23, sd: 0.23, collar: 0.3, collarLen: 0.4, crust: limbCrust(0.7, 0.6), ao: 1 });
  A2.kids.forEach((k, i) => Wd.bough(B, k, lod, 400 + i * 7, { dark: 0.6, bud: 12 }));
  Wd.twigs(B, A2.end.p, A2.end.d, 1.2, A2.end.r * 0.8, 12);
  for (let i = 0; i < (alt ? 3 : 6); i++) {
    const y = 5 + i * 2,
      az = i * 2.4,
      f = F.find((q) => q.p[1] > y) || F[F.length - 1];
    B.branch(f.p, [Math.cos(az), 0.9, Math.sin(az)], 4.5 - i * 0.25, 0.07 - i * 0.004, {
      kind: W.K_BARK,
      dead: 0,
      droop: 0.9,
      up: 0.8,
      depth: 1,
      budget: 8,
    });
  }
  stub(B, R, [0.18, 1.75, 0], nrm(0.8, 0.5, 0.5), 0.42, 0.035, lod, 0.8, 0.5);
  stub(B, R, [0.1, 1.05, 0], nrm(0.9, 0.4, -0.2), 0.36, 0.025, lod, 0.5, 0.6);
}

export function logAxes(H) {
  const out = [];
  P.LOGS.forEach((l) => {
    const R = rng(l.seed * 31),
      dx = l.b[0] - l.a[0],
      dz = l.b[1] - l.a[1],
      L = Math.hypot(dx, dz),
      ux = dx / L,
      uz = dz / L;
    const n = Math.ceil(L / 0.2),
      ph = R() * 6,
      kinkT = R.range(0.35, 0.65),
      kink = R.range(0.12, 0.22) * (R() < 0.5 ? -1 : 1);
    const taper = l.taper ?? (l.old ? 0.65 : 0.42);
    const pts = [],
      g0 = H(l.a[0], l.a[1]),
      g1 = H(l.b[0], l.b[1]);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off =
        (l.bend || 0.15) * Math.sin(t * Math.PI) +
        kink * sstep(kinkT - 0.08, kinkT + 0.08, t) * (1 - t * 0.5) +
        0.025 * Math.sin(t * 9 + ph);
      const x = l.a[0] + dx * t - uz * off,
        z = l.a[1] + dz * t + ux * off;
      const r =
        l.r *
        lerp(1, taper, Math.pow(t, 1.1)) *
        (l.plate ? 1 + 0.45 * Math.exp((-t * L) / 0.3) : 1) *
        (1 - 0.08 * sstep(kinkT, kinkT + 0.05, t));
      let y = lerp(g0 + l.ya, g1 + l.yb, l.plate ? 1 - (1 - t) ** 1.6 : t);
      if (l.sag) y -= l.sag * Math.sin(t * Math.PI);
      y += 0.05 * Math.sin(t * 5 + ph) + 0.06 * sstep(kinkT - 0.05, kinkT + 0.1, t) * (1 - t);
      pts.push([x, y, z, r]);
    }
    const sup = pts.map(
      (p, i) =>
        H(p[0], p[2]) + p[3] * (l.old ? -0.1 + 0.5 * Math.sin(i * 0.35 + ph) : 0.35 + 0.3 * Math.sin(i * 0.3 + ph)),
    );
    if (l.over != null) {
      const O = out[l.over];
      let bi = -1,
        best = -1e9;
      for (let i = 0; i <= n; i++)
        for (const q of O.pts) {
          const d = Math.hypot(q[0] - pts[i][0], q[2] - pts[i][2]);
          if (d < 0.25) {
            const s = q[1] + q[3] + pts[i][3] * 0.95;
            if (s - pts[i][1] > best) {
              best = s - pts[i][1];
              bi = i;
              sup[i] = s;
            }
          }
        }
      const y0 = Math.max(pts[0][1], sup[0]);
      if (bi > 0) {
        const sl = (sup[bi] - y0) / bi;
        for (let i = 0; i <= n; i++) pts[i][1] = y0 + sl * i - 0.004 * Math.max(0, i - bi) ** 1.5;
      }
    }
    for (let i = 0; i <= n; i++) pts[i][1] = Math.max(pts[i][1], sup[i]);
    for (let k = 0; k < 8; k++) {
      const Y = pts.map((p) => p[1]);
      for (let i = 1; i < n; i++) pts[i][1] = Math.max(sup[i] - 0.03, (Y[i - 1] + 2 * Y[i] + Y[i + 1]) / 4);
    }
    out.push({ l, pts, L, u: [ux, uz] });
  });
  return out;
}

export function log(B, lod, A, detail = 1) {
  const { l, pts, L } = A,
    R = rng(l.seed * 7 + 1),
    N = makeNoise(l.seed),
    H = B.H;
  const step = [0.06, 0.2, 0.5][lod] / detail,
    sides = Math.max(6, Math.round([24, 10, 6][lod] * Math.min(1, detail + 0.2)));
  const F = frames(spline(pts, Math.max(4, Math.ceil(L / step))));
  const sd = R(),
    m1 = barkM1(sd, l.r, true, 1);
  const side = [-A.u[1], 0, A.u[0]],
    fw = [A.u[0], 0, A.u[1]];
  const limbs = [],
    nb = Math.round(L * l.br * 1.6);
  for (let i = 0; i < nb; i++) {
    const t = lerp(l.old ? 0.2 : 0.28, 0.96, Math.pow((i + R()) / nb, 0.8));
    const sg = R() < 0.5 ? -1 : 1,
      el = R.range(-0.15, 1.25),
      f = R.range(0.6, 1.3);
    const d = norm([fw[0] * f + side[0] * sg * Math.cos(el), Math.sin(el), fw[2] * f + side[2] * sg * Math.cos(el)]);
    limbs.push({ t, d, big: !l.old && R() < 0.5, len: R(), rr: R() });
  }
  const extra = (
    l.big
      ? [
          [0.24, 0.9, -0.8, 0.8, 0.8, 0.036],
          [0.44, 1.0, 0.9, 0.5, 0.65, 0.028],
          [0.6, 0.8, -0.4, 1.0, 0.8, 0.03],
        ]
      : []
  ).map(([t, f, q, u, len, r]) => ({ t, d: norm([fw[0] * f + side[0] * q, u, fw[2] * f + side[2] * q]), len, r }));
  const lossBase = (1 - l.bark) * 1.15 - (l.big ? 0.15 : 0);
  const lossAt = (f, u, gy) =>
    sat(
      lossBase +
        0.3 * N.simplex2(f.s * 0.8 + sd * 20, Math.cos(u * TAU) * 0.8 + Math.sin(u * TAU) * 0.5) +
        (l.plate ? 0.6 * (1 - sstep(0.0, 0.7, f.s)) : 0) +
        0.3 * sstep(0.85, 1, f.t) +
        (l.brk ? 0.4 * (1 - sstep(0, l.big ? 0.25 : 0.6, f.s)) : 0) +
        0.2 * sstep(0.08, 0, gy),
    );
  const DUST = [
    [0.4, 0.17, 0.9, 0.4],
    [0.88, 0.26, 1.0, 0.55],
    [1.52, 0.15, 0.9, 0.35],
    [2.0, 0.3, 1.0, 0.5],
    [2.78, 0.22, 1.0, 0.45],
    [3.38, 0.26, 0.95, 0.4],
    [3.92, 0.15, 0.85, 0.5],
  ];
  const dustAt = (f, dx, dy, dz) => {
    let a = 0;
    for (const [c, w, k, lean] of DUST) {
      const e = Math.abs(f.s - c + 0.07 * N.simplex2(f.s * 7 + dx * 3, dz * 3 + 11)) / w;
      if (e > 1.3) continue;
      const up = dy + lean * dz + 0.18 * N.simplex2(f.s * 5, dx * 2 + dz * 2);
      a = Math.max(a, k * (1 - sstep(0.55, 1.15, e)) * sstep(0.35 + 0.35 * e, 0.8 + 0.2 * e, up));
    }
    return sat(a);
  };
  const shape = (f, th, dx, dy, dz) => {
    let k =
      1 +
      0.1 * N.simplex3(dx * 1.3 + sd * 9, dy * 1.3 + dz, f.s * 1.4) +
      0.05 * Math.sin(f.s * 6 + sd * 9) +
      0.06 * Math.sin(th * 2 + f.s * 1.5);
    for (const q of limbs) {
      const e = (f.t - q.t) * L;
      if (e > -0.3 && e < 0.3)
        k += 0.22 * Math.exp(-((e / 0.08) ** 2)) * Math.max(0, dx * q.d[0] + dy * q.d[1] + dz * q.d[2]) ** 3;
    }
    for (const q of extra) {
      const e = (f.t - q.t) * L;
      if (e > -0.5 && e < 0.3)
        k +=
          0.3 *
          Math.exp(-((e / (e < 0 ? 0.16 : 0.08)) ** 2)) *
          Math.max(0, dx * q.d[0] + dy * q.d[1] + dz * q.d[2]) ** 2;
    }
    if (l.big) k += (dustAt(f, dx, dy, dz) * 0.025) / f.r;
    if (l.big) {
      k += 0.06 * Math.cos(2 * th + f.s * 0.8) - 0.07 * sstep(0.24, 0.28, f.t) + 0.05;
    }
    const col = sstep(0.1, 0.6, N.simplex2(f.s * 0.7 + sd * 30, 5)) * (l.old ? 1 : 0.5);
    k -= col * 0.2 * Math.max(0, dy);
    if (l.old) k *= 1 - 0.2 * Math.max(0, dy) + 0.1 * (1 - Math.abs(dy));
    if (lod === 0) k += 0.025 * N.simplex3(dx * 5, dy * 5 + dz * 5, f.s * 4);
    return k;
  };
  sweep(
    B,
    F,
    sides,
    shape,
    (x, y, z, n, u, v, f, th) => {
      const gy = y - H(x, z);
      const moss = sat(
        (l.old ? 0.5 : 0.25) + 0.4 * N.simplex2(f.s * 1.1 + 50, Math.cos(u * TAU)) + 0.3 * sstep(0.2, 0.02, gy),
      );
      barkVert(
        B,
        x,
        y,
        z,
        n,
        u,
        v,
        lerp(0.68, 1, sstep(0, 0.25, gy)) * lerp(0.9, 1, sstep(-1, 0.3, n[1])),
        lossAt(f, u, gy),
        moss,
        l.big
          ? barkM1d(
              sd,
              l.r,
              dustAt(
                f,
                f.A[0] * Math.cos(th) + f.B[0] * Math.sin(th),
                f.A[1] * Math.cos(th) + f.B[1] * Math.sin(th),
                f.A[2] * Math.cos(th) + f.B[2] * Math.sin(th),
              ),
            )
          : m1,
      );
    },
    { seam: -Math.PI / 2 },
  );
  const patches = [];
  for (let s = R.range(0.5, 1.2); s < L; s += R.range(1.0, 2.2))
    patches.push([s, R.range(0.3, 0.8), R.range(0.5, 1.2)]);
  if (!l.big)
    snowCap(
      B,
      F,
      0.22 * l.snow,
      (f) => {
        let a = 0;
        for (const [s, w, k] of patches)
          a = Math.max(a, k * (1 - sstep(w * 0.4, w, Math.abs(f.s - s) + 0.12 * N.simplex2(f.s * 4, 1))));
        return a * sstep(0.02, 0.1, f.t) * sstep(1, 0.92, f.t) * (l.plate ? sstep(0.4, 0.9, f.s) : 1);
      },
      N,
      lod,
      { seed: sd * 50, max: 0.06, rk: l.old ? 0.85 : 1, wid: 0.7 },
    );
  if (l.big) {
    const sink = {
      M: { v: { n: 0 } },
      vert() {
        return 0;
      },
      quad() {},
      tri() {},
    };
    sink.M.vert = sink.vert;
    breakEnd(sink, F[0], R, l.r * 1.8, -1, lod, 0.4, m1);
    shard(sink, F[0], R, l.r * 2.0, -1, lod, m1, [side[0], 0.3, Math.abs(side[2])]);
    Wd.tornEnd(B, F[0], 71, lod, {
      sg: -1,
      dir: [0, 1, 0],
      rise: l.r * 1.3,
      m1,
      rot: 0.55,
      fibres: 12,
      flen: 0.8,
      k: 1.0,
    });
  } else if (l.brk || l.old) breakEnd(B, F[0], R, l.r * 2.6, -1, lod, l.old ? 0.8 : 0.4, m1);
  breakEnd(B, F[F.length - 1], R, l.r * 1.8, 1, lod, 0.6, m1);
  for (const q of limbs) {
    const a = along(pts, q.t),
      d = q.d;
    const lim = Math.min(W.sunLimit(a.p[0], a.p[2], 0.6), l.top ?? 9) - a.p[1];
    if (!q.big)
      stub(B, R, a.p, d, a.r + lerp(0.06, 0.35, q.len ** 1.5), Math.min(a.r * 0.42, lerp(0.014, 0.032, q.rr)), lod, sd);
    else {
      let len = lerp(0.6, 1.6, q.len) * (0.6 + q.t * 0.6);
      if (d[1] > 0.1) len = Math.min(len, Math.max(0.35, lim / d[1]));
      B.branch(a.p, d, len, Math.min(a.r * 0.45, 0.008 + len * 0.013), {
        dead: 1,
        droop: 0.3,
        up: 0.25,
        kink: 0.18,
        ang2: 42,
        depth: 2,
        budget: 45,
        twigs: 1.1,
        n: 8,
      });
    }
  }
  extra.forEach((q, i) => {
    const a = along(pts, q.t);
    Wd.bough(B, { p: a.p, d: q.d, r: q.r, rp: a.r, len: q.len }, lod, 500 + i * 5, {
      dead: 1,
      dark: 0.6,
      lift: 0.0,
      sag: 0.05,
      n: 3,
      bud: 14,
      twig: { kind: W.K_DEAD, dead: 1, droop: 0.3, up: 0.2, kink: 0.16 },
    });
  });
  for (let i = 0; i < 3; i++) {
    const a = along(pts, 0.5 + i * 0.17 + R() * 0.08),
      gy = H(a.p[0], a.p[2]);
    if (a.p[1] - gy < 0.28 || lod > 1 || i > 1) continue;
    const sg = i % 2 ? 1 : -1,
      e = [a.p[0] + side[0] * sg * 0.35 + fw[0] * 0.4, gy - 0.1, a.p[2] + side[2] * sg * 0.35 + fw[2] * 0.4];
    const S = frames(
      spline(
        [
          [...a.p, 0.024],
          [...add(mix3(a.p, e, 0.5), fw, 0.05), 0.019],
          [...e, 0.013],
        ],
        6,
      ),
    );
    sweep(B, S, 7, null, (x, y, z, n, u, v) => barkVert(B, x, y, z, n, u, v, 0.8, 0.8, 0, barkM1(sd, 0.025, true, 1)));
  }
  if (lod < 2) {
    const face = side[2] > 0 ? 1 : -1,
      o = [side[0] * face, 0, side[2] * face];
    if (l.hero) {
      const t0 = R.range(0.3, 0.6);
      for (let i = 0; i < 3; i++) {
        const a = along(pts, t0 + i * R.range(0.02, 0.06));
        fungus(B, add(add(a.p, o, a.r * 0.95), [0, 1, 0], R.range(-0.3, 0.3) * a.r), o, R.range(0.045, 0.075), lod, 0);
      }
    }
    if (!lod && !l.old)
      for (let i = 0; i < L * 2; i++) {
        const a = along(pts, R.range(0.15, 0.9)),
          sg = R() < 0.7 ? face : -face,
          oo = nrm(side[0] * sg, R.range(-0.3, 0.5), side[2] * sg);
        curl(B, add(a.p, oo, a.r * 0.98), oo, a.d, R.range(0.04, 0.09), R);
      }
  }
}

export const STUMPS = {
  33: {
    r: 0.125,
    h: 0.42,
    rise: 0.22,
    lean: [0.08, -0.08],
    fall: 0.9,
    loss: 0.3,
    foot: 0.3,
    rot: 0.6,
    fibres: 10,
    flen: 0.7,
    fs1: 0.0,
    snow: { depth: 0.045, cx: 0.15, cy: 0.25, ext: 0.8 },
  },
  32: {
    r: 0.125,
    h: 1.7,
    rise: 0.3,
    lean: [0.03, -0.03],
    fall: 0.4,
    loss: 0.25,
    foot: 0.4,
    rot: 0.5,
    fibres: 10,
    flen: 1.0,
    fs1: 0.2,
  },
};

function snagKept(B, lod, s) {
  const R = rng(s.seed),
    N = makeNoise(s.seed),
    sd = R();
  const n = [Math.ceil(s.h / 0.04), 12, 5][lod],
    sides = [24, 10, 6][lod];
  const C = [];
  let ox = 0,
    oz = 0;
  for (let i = 0; i <= 5; i++) {
    const t = i / 5,
      y = lerp(-0.3, s.h, t);
    ox += R.gauss() * 0.015;
    oz += R.gauss() * 0.015;
    C.push([
      P.FALL[0] * s.lean * y + ox,
      y,
      P.FALL[1] * s.lean * y + oz,
      s.r * (1 - 0.18 * t) * (1 + 0.04 * R.gauss()),
    ]);
  }
  const F = frames(spline(C, n)),
    m1 = barkM1(sd, s.r, true, 1);
  const kn = [
    [R() * TAU, s.h * R.range(0.3, 0.6)],
    [R() * TAU, s.h * R.range(0.6, 0.9)],
  ];
  sweep(
    B,
    F,
    sides,
    (f, th, dx, dy, dz) => {
      let k = 1 + 0.07 * N.simplex3(dx * 1.5, f.p[1] * 2.2, dz * 1.5) + 0.18 * Math.exp(-Math.max(0, f.p[1]) / 0.2);
      for (const [a, y] of kn) k += 0.2 * Math.exp(-((angd(th, a) / 0.5) ** 2) - ((f.p[1] - y) / 0.07) ** 2);
      return k;
    },
    (x, y, z, nn, u, v) => {
      const loss = sat(
        (s.big ? 0.1 : 0.2) +
          (s.big ? 0.5 : 0.6) * (1 - sstep(0, s.big ? 0.3 : 0.45, y)) +
          0.45 * sstep(s.h - (s.big ? 0.25 : 0.45), s.h, y) +
          0.3 * N.simplex2(Math.cos(u * TAU) + sd * 9, y * 1.5 + Math.sin(u * TAU)),
      );
      barkVert(B, x, y, z, nn, u, v, lerp(0.75, 1, sstep(0, 0.4, y)), loss, 0.45 * (1 - sstep(0, 0.3, y)), m1);
    },
  );
  breakEnd(B, F[F.length - 1], R, s.r * (s.big ? 2.2 : 3.2), 1, lod, 0.45, m1, true);
  if (s.big) shard(B, F[F.length - 1], R, s.r * (s.h > 0.6 ? 2.6 : 1.8), 1, lod, m1, [-1, 0, -0.5]);
  const at = (y) => along(C, (y + 0.3) / (s.h + 0.3));
  if (lod < 2) {
    const a0 = R.range(0.6, 2.4),
      y0 = s.h * R.range(0.45, 0.7);
    if (s.big) {
      const sd2 = [[0.5, 0.1, 0.07]];
      for (const [t, a, z] of sd2) {
        const y = s.h * t,
          q = at(y);
        fungus(
          B,
          [q.p[0] + Math.cos(a) * q.r * 0.95, y, q.p[2] + Math.sin(a) * q.r * 0.95],
          [Math.cos(a), 0, Math.sin(a)],
          z,
          lod,
          0,
        );
      }
    } else
      for (let i = 0; i < 3; i++) {
        const y = y0 + i * R.range(0.08, 0.16),
          a = a0 + R.gauss() * 0.5,
          q = at(y);
        if (y < s.h)
          fungus(
            B,
            [q.p[0] + Math.cos(a) * q.r * 0.95, y, q.p[2] + Math.sin(a) * q.r * 0.95],
            [Math.cos(a), 0, Math.sin(a)],
            R.range(0.05, 0.085) * (1 - i * 0.15),
            lod,
            0,
          );
      }
    for (let i = 0; i < 4; i++) {
      const y = s.h * R.range(0.35, 0.9),
        a = R() * TAU,
        d = nrm(Math.cos(a), R.range(0.4, 0.9), Math.sin(a));
      if (s.big && i > 1) continue;
      if (i === 0 && s.h > 1.1)
        B.branch(at(y).p, d, R.range(0.7, 1.2), 0.022, { dead: 1, depth: 2, budget: 25, kink: 0.2 });
      else stub(B, R, at(y).p, d, s.r + R.range(0.08, 0.3), R.range(0.015, 0.028), lod, sd);
    }
    if (!lod)
      for (let i = 0; i < 6; i++) {
        const a = R() * TAU,
          o = [Math.cos(a), 0, Math.sin(a)],
          q = at(s.h * R.range(0.3, 0.95));
        const cs = R.range(0.05, 0.09);
        if (o[2] > 0.2) {
          R();
          R.range(2.5, 4.5);
        } else curl(B, add(q.p, o, q.r), o, [0, 1, 0], cs, R);
      }
  }
}

export function snag(B, lod, s) {
  if (s.seed === 30) return snagKept(B, lod, s);
  const o = { seed: s.seed, ...STUMPS[s.seed] },
    R = rng(s.seed + 77);
  const S = Wd.stump(B, lod, o);
  if (lod > 1) return S;
  const out = (a) => [Math.cos(a), 0, Math.sin(a)];
  const fa = o.fa ?? 2.5,
    fy = o.h * 0.62;
  fungus(B, S.at(fa, fy, 0.93), out(fa), 0.06, lod, 0);
  if (o.h > 1)
    for (let i = 0; i < 2; i++) {
      const a = 1.2 + i * 0.7,
        y = o.h * (0.55 + i * 0.12);
      fungus(B, S.at(a, y, 0.93), out(a), 0.07 - i * 0.015, lod, 0);
    }
  if (!lod)
    for (let i = 0; i < 4; i++) {
      const a = R.range(0.3, 3.0),
        y = o.h * R.range(0.45, 0.95);
      Wd.flap(B, S.at(a, y), out(a), [0, 1, 0], R.range(0.05, 0.09), R.range(0.04, 0.08), R);
    }
  if (o.h > 1) {
    const [cx, cz] = S.ax(1.2);
    B.branch([cx, 1.2, cz], [0.8, 0.6, 0.2], 0.9, 0.02, { dead: 1, depth: 2, budget: 25, kink: 0.2 });
    stub(B, R, [cx, 0.9, cz], nrm(-0.8, 0.5, 0.3), 0.3, 0.022, lod, S.sd);
  }
  return S;
}

function shard(B, f, R, len, sg, lod, m1, dir) {
  const d = f.d.map((v) => v * sg),
    r = f.r,
    N = makeNoise((R() * 1e6) | 0);
  const rad = (a) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [f.A[0] * c + f.B[0] * s, f.A[1] * c + f.B[1] * s, f.A[2] * c + f.B[2] * s];
  };
  const a0 = dir ? Math.atan2(dot(dir, f.B), dot(dir, f.A)) : R() * TAU;
  const one = (ac, half, L) => {
    const nu = lod ? 6 : 14,
      nv = lod ? 3 : 8,
      tip = R.range(-0.3, 0.3),
      ph = R() * 20;
    const top = (u) => {
      let k = Math.max(0.1, 1 - (Math.abs(u - tip) / 1.3) ** 2.2);
      k *= 0.75 + 0.35 * N.simplex2(u * 3 + ph, 1) + 0.18 * N.simplex2(u * 9 + ph, 5);
      return L * k;
    };
    const O = B.M.v.n;
    const pt = (u, t, inset) => {
      const a = ac + (u * (1 - 0.3 * t) + tip * 0.3 * t) * half,
        o = rad(a),
        e = lerp(-r * 0.8, top(u), t);
      return { p: add(add(f.p, o, r * (1.0 - inset) + Math.max(0, e) * 0.06), d, e), o, a, e };
    };
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1,
          t = j / nv,
          q = pt(u, t, 0);
        barkVert(
          B,
          q.p[0],
          q.p[1],
          q.p[2],
          q.o,
          q.a / TAU + 2,
          f.s + q.e * sg,
          0.95,
          sat(0.4 + 0.6 * sstep(0.4, 1, Math.abs(u)) + 0.5 * sstep(0.5, 1, t)),
          0,
          m1,
        );
      }
    const I = B.M.v.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1,
          t = j / nv,
          q = pt(u, t, lerp(0.45, 0.04, Math.max(t, Math.abs(u) * 0.9)));
        B.vert(q.p[0], q.p[1], q.p[2], -q.o[0], -q.o[1], -q.o[2], G.M_SPLIT, lerp(0.65, 1, t), 0, 0.25);
      }
    for (const b of [O, I])
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const q = b + j * (nu + 1) + i;
          B.quad(q, q + 1, q + nu + 2, q + nu + 1);
        }
  };
  one(a0, 1.1, len);
  one(a0 + 1.5, 0.55, len * 0.55);
  one(a0 - 1.6, 0.5, len * 0.4);
}

export function hero2(B, lod) {
  const R = rng(977),
    N = makeNoise(131),
    r0 = P.HERO2.r;
  const C = [
    [0, -0.5, 0, r0 * 1.12],
    [0.02, 0.0, 0, r0 * 1.06],
    [0.16, 0.4, 0.02, r0],
    [0.4, 0.85, 0.05, r0 * 0.95],
    [0.62, 1.35, 0.06, r0 * 0.9],
    [0.74, 1.95, 0.04, r0 * 0.84],
    [0.78, 2.7, 0.0, r0 * 0.78],
    [0.74, 3.6, -0.03, r0 * 0.72],
    [0.7, 6, 0, r0 * 0.6],
    [0.8, 11, 0.1, r0 * 0.4],
    [0.9, 17, 0, 0.02],
  ];
  const F = frames(spline(C.slice(0, 8), [70, 24, 10][lod]).concat(spline(C.slice(7), [10, 6, 4][lod]).slice(1)));
  const m1 = barkM1(0.83, r0, false, 1);
  const burls = [
    [2.2, 1.6, 0.12, 0.3],
    [2.6, 0.7, 0.1, 0.22],
    [0.3, 2.1, 0.1, 0.2],
  ];
  const burl = (az, y, sc) => {
    let m = 0,
      k = 0;
    for (const [a, by, w, mm] of burls) {
      const g = Math.exp(-(((angd(az, a) * r0) / (w * sc)) ** 2) - ((y - by) / (w * 1.3 * sc)) ** 2);
      m = Math.max(m, g);
      k += mm * g;
    }
    return [m, k];
  };
  const crust = (az, y) =>
    sat(
      1.0 -
        y / (0.55 + 0.3 * N.simplex2(Math.cos(az) * 1.5, Math.sin(az) * 1.5) + 0.35 * Math.max(0, Math.cos(az - 3.1))),
    );
  const fiss = (az, y) => 1 - sstep(0, 0.3, Math.abs(N.simplex3(Math.cos(az) * 4, y * 1.8, Math.sin(az) * 4)));
  sweep(
    B,
    F,
    [64, 20, 8][lod],
    (f, th, dx, dy, dz) => {
      const y = f.p[1],
        az = Math.atan2(dz, dx);
      let k =
        1 +
        0.05 * N.simplex3(dx * 1.5, y * 1.4, dz * 1.5) +
        0.22 * Math.exp(-Math.max(y, -0.1) / 0.25) * (0.6 + 0.4 * Math.cos(az * 4));
      if (y < 3.5) {
        k += burl(az, y, 1)[1];
        if (lod < 2) k -= 0.06 * fiss(az, y) * sstep(0.2, 0.7, crust(az, y));
      }
      return k;
    },
    (x, y, z, n, u, v, f) => {
      const az = Math.atan2(n[2], n[0]);
      let c = y < 3.5 ? Math.max(crust(az, y), 0.95 * burl(az, y, 1.3)[0], 0.55 * sstep(-0.2, -0.6, n[1])) : 0;
      barkVert(
        B,
        x,
        y,
        z,
        n,
        u,
        v,
        0.78 + 0.22 * sstep(0, 0.4, y),
        c,
        y < 3.5 && lod < 2 ? fiss(az, y) * sstep(0.2, 0.7, c) : 0,
        m1,
      );
    },
  );
  {
    const sink = {
      M: { v: { n: 0 } },
      vert() {
        return 0;
      },
      quad() {},
      tri() {},
    };
    sink.M.vert = sink.vert;
    breakEnd(sink, F[0], R, 0.2, 1, lod, 0.5, m1);
  }
  const LL = Wd.growAxis(
    [0.52, 1.08, 0.05],
    [0.75, 0.65, 0.15],
    0.062,
    [
      { len: 0.3, lift: 0.05, jit: 0 },
      { len: 0.22, lift: 0.1, kid: { to: [-0.3, 1, 0.3], ang: 0.7, share: 0.6, len: 0.8 } },
      { len: 0.22, jit: 0 },
    ],
    { seed: 12, taper: 0.3 },
  );
  const LF = Wd.meshAxis(B, LL, lod, {
    seed: 20,
    sd: 0.2,
    dead: true,
    collar: 0.5,
    collarLen: 0.35,
    crust: (f) => 0.35 + 0.5 * f.t,
  });
  Wd.tornEnd(B, LF[LF.length - 1], 91, Math.max(lod, 1), {
    rise: 0.06,
    m1: barkM1(0.2, 0.062, true, 1),
    rot: 0.5,
    fibres: 6,
  });
  Wd.bough(B, LL.kids[0], lod, 610, { dark: 0.6, bud: 14 });
  stub(B, R, [0.76, 2.1, 0.03], nrm(-0.8, 0.5, 0.4), 0.45, 0.035, lod, 0.3, 0.5);
  for (const [p, d, len] of [
    [[0.78, 2.5, 0], [0.9, 0.6, 0.2], 1.6],
    [[0.76, 2.9, 0], [-0.8, 0.8, -0.3], 1.4],
    [[0.75, 3.4, 0], [0.5, 0.8, 0.7], 1.5],
  ])
    B.branch(p, d, len, 0.025, {
      kind: W.K_BARK,
      dead: 0,
      droop: 1.0,
      up: 0.5,
      kink: 0.15,
      twigs: 1.2,
      depth: 2,
      budget: 40,
    });
  for (let i = 0; i < 5; i++) {
    const az = i * 2.4;
    B.branch([0.72, 5 + i * 2.2, 0], [Math.cos(az), 0.9, Math.sin(az)], 4 - i * 0.4, 0.06, {
      kind: W.K_BARK,
      dead: 0,
      droop: 0.9,
      up: 0.8,
      depth: 1,
      budget: 8,
    });
  }
}
