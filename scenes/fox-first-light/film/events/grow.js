import { add, sub, mul, ma, dot, len, nrm, cross, perp, mix, cl, ss, rotv, rng, vn3, flat, UP } from './util.js';
import { Rod, MAT } from './rod.js';

export function walk(R, p0, dir, L, n, o = {}) {
  const P = [p0.slice()];
  let d = nrm(dir),
    p = p0;
  const h = L / n;
  let k = [0, 0, 0];
  const every = o.every || 2;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    if (i % every === 0) k = R.v(o.kink ?? 0.08);
    d = add(d, mul(k, 0.5));
    d = ma(d, R.v(1), o.wander ?? 0.03);
    if (o.up) d = ma(d, UP, o.up * h);
    if (o.droop) d = ma(d, UP, -o.droop * h * (0.3 + 1.4 * u));
    if (o.pull) d = ma(d, o.pull, (o.pullK ?? 0.5) * h);
    if (o.bend) d = o.bend(d, u, h);
    d = nrm(d);
    p = ma(p, d, h);
    P.push(p);
  }
  return P;
}
export const taper = (n, r0, r1, e = 1) =>
  Array.from({ length: n + 1 }, (_, i) => r1 + (r0 - r1) * Math.pow(1 - i / n, e));
const pipe = (a, b) => Math.pow(Math.max(a ** 2.2 - b ** 2.2, (a * 0.6) ** 2.2), 1 / 2.2);

function sideDir(T, az, ang, ref) {
  let X = ref ? nrm(ma(ref, T, -dot(ref, T))) : perp(T);
  const Y = cross(T, X);
  const s = add(mul(X, Math.cos(az)), mul(Y, Math.sin(az)));
  return nrm(add(mul(T, Math.cos(ang)), mul(s, Math.sin(ang))));
}

export function twigs(R, out, rod, j, p, d, L, r, depth, o = {}) {
  const n = depth === 0 ? 5 : 3;
  const zs = perp(nrm(d)),
    zk = o.zig ? R.r(0.12, 0.24) : 0;
  let zi = R() < 0.5 ? 1 : -1;
  const P = walk(R, p, d, L, n, {
    kink: 0.16,
    every: 1,
    wander: 0.05,
    droop: (o.droop ?? 1.2) * (depth ? 1.3 : 1),
    up: o.up ?? 0.2,
    pull: o.pull,
    pullK: 0.4,
    bend: zk
      ? (dd) => {
          zi = -zi;
          return ma(dd, zs, zi * zk * (zi > 0 ? 1.6 : 1.6));
        }
      : undefined,
  });
  const tw = { rod, j, pts: P, r0: r, r1: Math.max(0.0006, r * 0.4), depth, L, tone: R() };
  out.push(tw);
  if (depth < (o.max ?? 2)) {
    const cnt = depth === 0 ? 2 + ((R() * 3) | 0) : R() < 0.6 ? 1 + ((R() * 2) | 0) : 0;
    let az = R() * 6.28;
    for (let c = 0; c < cnt; c++) {
      const i = cl(1 + Math.floor(((c + R()) / cnt) * (n - 1)), 1, n - 1),
        T = nrm(sub(P[i + 1], P[i - 1]));
      az += 2.4 + R.g(0.4);
      twigs(
        R,
        out,
        rod,
        j,
        P[i],
        sideDir(T, az, R.r(0.45, 0.85)),
        L * R.r(0.35, 0.6) * (1.2 - (0.5 * i) / n),
        Math.max(0.0009, r * 0.6),
        depth + 1,
        o,
      );
    }
  }
  return tw;
}

export function growBirch(tree, R, spec) {
  const { root, dir, L, r0 } = spec,
    n = spec.n || 12,
    sc = spec.sc || 1;
  const P = walk(R, root, dir, L, n, {
    kink: spec.kink ?? 0.07,
    every: 2,
    wander: 0.02,
    up: spec.up ?? 0.05,
    droop: spec.droop ?? 0.12,
    bend: spec.bend,
    pull: spec.pull,
    pullK: spec.pullK,
  });
  const plan = [];
  let az = R() * 6.28;
  const cnt = spec.limbs ?? 9,
    from = spec.from ?? 0.3;
  for (let c = 0; c < cnt; c++) {
    const u = from + (0.93 - from) * Math.pow((c + R.r(0.1, 0.9)) / cnt, 0.9),
      j = cl(Math.round(u * n), 1, n - 1);
    az += 2.39996 + R.g(0.35);
    const big = c === (spec.forkAt ?? 2);
    plan.push({ j, u, az, big, k: big ? 0.78 : R.r(0.45, 0.62) });
  }
  const rad = [r0];
  let r = r0;
  for (let i = 1; i <= n; i++) {
    r *= 1 - ((spec.thin ?? 0.9) / n) * 0.75;
    for (const b of plan)
      if (b.j === i) {
        b.r = Math.max(0.0025 * sc, r * b.k);
        r = Math.max(r * 0.8, pipe(r, b.r * 0.8));
      }
    rad.push(Math.max(r, 0.0022 * sc));
  }
  const fall = nrm(cross(flat(spec.lean || dir), [0, -1, 0]));
  const main = tree.add(
    new Rod(P, rad, MAT.birch, { massK: 1.1, areaK: 2, fallback: fall, axis: spec.axis, ...(spec.rod || {}) }),
  );
  main.level = 0;
  main.plan = plan;
  main.seed = R();
  const out = { main, limbs: [], twigs: [], stubs: [] };
  for (const b of plan) {
    const T = nrm(sub(P[b.j + 1], P[b.j - 1]));
    let d = sideDir(T, b.az, b.big ? R.r(0.5, 0.65) : R.r(0.6, 0.95));
    if (spec.shape) d = spec.shape(d, b, T);
    const Lb = L * (spec.limbLen ?? 0.42) * (b.big ? 1.35 : R.r(0.75, 1.2)) * (1.15 - 0.75 * b.u);
    const m = Lb > 0.7 * sc ? 6 : 5;
    const Q = walk(R, P[b.j], d, Lb, m, {
      kink: 0.1,
      every: 1,
      wander: 0.04,
      up: spec.limbUp ?? 0.5,
      droop: spec.limbDroop ?? 0.7,
      pull: T,
      pullK: 0.5,
    });
    const rb = taper(m, b.r, Math.max(0.0012 * sc, b.r * 0.25), 0.9);
    const c = tree.add(
      new Rod(Q, rb, MAT.birch, { massK: 1.1, areaK: 2.5, nA: 1, maxBend: 1.1, ...(spec.limbRod || {}) }),
      main,
      b.j,
    );
    c.level = 1;
    c.seed = R();
    c.big = b.big;
    out.limbs.push(c);
    const nt = Math.round((Lb / (0.16 * sc)) * (spec.density ?? 1));
    let a2 = R() * 6.28;
    for (let t = 0; t < nt; t++) {
      const jj = cl(1 + Math.floor(((t + R()) / nt) * (m - 0.5)), 1, m - 1),
        TT = nrm(sub(Q[jj + 1], Q[jj - 1]));
      a2 += 2.4 + R.g(0.5);
      let dd = sideDir(TT, a2, R.r(0.5, 0.9));
      if (spec.shape2) dd = spec.shape2(dd, TT);
      const Lt = cl(Lb * R.r(0.3, 0.5) * (1.1 - (0.5 * jj) / m), 0.12 * sc, 0.6 * sc);
      if (b.big && t % 3 === 1 && Lt > 0.3 * sc && jj < m - 1) {
        const Q3 = walk(R, Q[jj], dd, Lt * 1.3, 4, { kink: 0.12, every: 1, up: 0.3, droop: 1.0 });
        const c3 = tree.add(
          new Rod(Q3, taper(4, rb[jj] * 0.6, 0.0012 * sc), MAT.birch, {
            massK: 1.5,
            areaK: 5,
            nA: 1,
            maxBend: 1.2,
            ...(spec.limbRod || {}),
          }),
          c,
          jj,
        );
        c3.level = 2;
        c3.seed = R();
        out.limbs.push(c3);
        for (let s = 1; s < 4; s++)
          twigs(
            R,
            out.twigs,
            c3,
            s,
            Q3[s],
            sideDir(nrm(sub(Q3[s + 1], Q3[s - 1])), s * 2.4, 0.7),
            Lt * 0.5,
            0.0016 * sc,
            1,
            spec.tw,
          );
        twigs(R, out.twigs, c3, 4, Q3[4], nrm(sub(Q3[4], Q3[3])), Lt * 0.4, 0.0013 * sc, 1, spec.tw);
      } else twigs(R, out.twigs, c, jj, Q[jj], dd, Lt, cl(rb[jj] * 0.55, 0.0013 * sc, 0.003 * sc), 0, spec.tw);
    }
    twigs(
      R,
      out.twigs,
      c,
      m,
      Q[m],
      nrm(sub(Q[m], Q[m - 1])),
      cl(Lb * 0.35, 0.1 * sc, 0.4 * sc),
      Math.max(0.0012 * sc, rb[m]),
      0,
      spec.tw,
    );
  }
  for (let j = Math.ceil(n * (from + 0.1)); j < n; j++) {
    if (R() < 0.35) continue;
    const T = nrm(sub(P[j + 1], P[j - 1]));
    az += 2.4;
    let d = sideDir(T, az, R.r(0.6, 1.0));
    if (spec.shape2) d = spec.shape2(d, T);
    twigs(R, out.twigs, main, j, P[j], d, R.r(0.2, 0.45) * sc, 0.0026 * sc, 0, spec.tw);
  }
  const Tt = nrm(sub(P[n], P[n - 1]));
  for (let t = 0; t < 3; t++)
    twigs(
      R,
      out.twigs,
      main,
      n,
      P[n],
      sideDir(Tt, t * 2.3, t ? 0.5 : 0.1),
      R.r(0.25, 0.4) * sc,
      Math.max(0.0015 * sc, rad[n] * 0.8),
      0,
      spec.tw,
    );
  for (const t of out.twigs) t.rod.m[t.j] += MAT.birch.rho * Math.PI * ((t.r0 + t.r1) / 2) ** 2 * t.L;
  return out;
}

export function bowShape(reach, h, n = 14, o = {}) {
  const lean = o.lean ?? 0.5,
    a0 = o.base ?? 0.3,
    foot = o.foot ?? 0.1;
  const g = (u) => 0.3 * u + 0.7 * Math.pow(u, 1.25);
  const walkA = (L, A) => {
    let x = 0,
      y = 0,
      top = 0;
    const ang = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + A * g((i + 0.5) / n);
      ang.push(a);
      x += (Math.sin(a) * L) / n;
      y += (Math.cos(a) * L) / n;
      top = Math.max(top, y);
    }
    return { x, y, top, ang };
  };
  const fit = (L) => {
    let lo = 0.2,
      hi = 4.2;
    for (let i = 0; i < 28; i++) {
      const A = (lo + hi) / 2;
      if (walkA(L, A).y > h) lo = A;
      else hi = A;
    }
    return walkA(L, lo);
  };
  let L = reach * 1.25,
    S = fit(L);
  for (let i = 0; i < 4; i++) {
    L = cl((L * reach) / Math.max(0.2, S.x), reach, reach * 2.2);
    S = fit(L);
  }
  const rest = (A) => {
    let x = 0,
      y = 0;
    const ang = [],
      pts = [[0, 0]];
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n,
        a = foot + A * (0.06 * u + 0.94 * ss(0.22, 0.85, u));
      ang.push(a);
      x += (Math.sin(a) * L) / n;
      y += (Math.cos(a) * L) / n;
      pts.push([x, y]);
    }
    return { x, ang, pts };
  };
  let lo = -4,
    hi = 4.5;
  for (let i = 0; i < 28; i++) {
    const A = (lo + hi) / 2;
    if (rest(A).x < lean * reach) lo = A;
    else hi = A;
  }
  const Rs = rest(lo),
    bend = new Float64Array(n);
  for (let i = 0; i < n; i++) bend[i] = S.ang[i] - Rs.ang[i] - (i ? S.ang[i - 1] - Rs.ang[i - 1] : 0);
  return { L, ang: Rs.ang, laden: S.ang, bend, top: S.top, rest: Rs.pts };
}
