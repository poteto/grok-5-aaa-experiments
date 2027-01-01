import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  DOWN,
  perp,
  spin,
  turn,
  dirAE,
  noise3,
} from './core.js';

export const DELTA = 2.2;
export const pipeRest = (r, rc) => Math.pow(Math.max(r ** DELTA - rc ** DELTA, (r * 0.45) ** DELTA), 1 / DELTA);

export const limbR = (L, k = 1) => (0.0015 + 0.0062 * Math.pow(L, 1.37)) * k;

export function tree(seed) {
  return { R: rng(seed), seed, axes: [], twigs: [], props: [], marks: [], occ: null, nTwig: 0 };
}

export function axis(T, p0, d0, r0, lvl, o = {}) {
  const A = {
    id: T.axes.length,
    P: [p0.slice()],
    ri: [r0],
    ro: [r0],
    S: [0],
    kids: [],
    lvl,
    d: norm(d0),
    r: r0,
    L: 0,
    parent: o.parent || null,
    ps: o.ps || 0,
    o,
    seed: T.R(),
    end: 'tip',
    sway0: o.sway0 || 0,
  };
  Object.assign(A, o.props || {});
  T.axes.push(A);
  return A;
}
export const tip = (A) => A.P[A.P.length - 1];
export function step(A, l, taper = 0) {
  const p = add(tip(A), A.d, l);
  A.r = Math.max(0.0008, A.r * Math.max(0.3, 1 - taper * l));
  A.L += l;
  A.P.push(p);
  A.ri.push(A.r);
  A.ro.push(A.r);
  A.S.push(A.L);
  return A.P.length - 1;
}
export function stepTo(A, p, r) {
  const q = tip(A),
    d = sub(p, q),
    l = len(d);
  A.d = mul(d, 1 / l);
  A.L += l;
  A.r = r ?? A.r;
  A.P.push(p.slice());
  A.ri.push(A.r);
  A.ro.push(A.r);
  A.S.push(A.L);
  return A.P.length - 1;
}

export function fork(A, d, rc, o = {}) {
  const i = A.P.length - 1,
    rp = A.r;
  rc = Math.min(rc, rp * (o.maxShare ?? 0.85));
  const share = (rc / rp) ** 2;
  const ang = Math.acos(clamp(dot(d, A.d), -1, 1));
  const k = { i, s: A.L, p: tip(A).slice(), d: norm(d), r: rc, rp, share, pd: A.d.slice(), ...o };
  A.kids.push(k);
  if (!o.keep) {
    A.r = pipeRest(rp, rc * (o.take ?? 1));
    A.ro[i] = A.r;
    A.d = turn(A.d, sub(A.d, d), Math.min(0.5, ang * share * (o.push ?? 0.8)));
  }
  return k;
}

export function scar(A, d, rc, o = {}) {
  const i = A.P.length - 1;
  const k = {
    i,
    s: A.L,
    p: tip(A).slice(),
    d: norm(d),
    r: rc,
    rp: A.r,
    share: (rc / A.r) ** 2,
    pd: A.d.slice(),
    scar: true,
    ...o,
  };
  A.kids.push(k);
  return k;
}

export function at(A, s) {
  const S = A.S;
  let i = 0;
  if (s <= 0) i = 0;
  else {
    let lo = 0,
      hi = S.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (S[m] <= s) lo = m;
      else hi = m;
    }
    i = lo;
  }
  i = Math.min(i, S.length - 2);
  const t = clamp((s - S[i]) / (S[i + 1] - S[i] || 1), 0, 1);
  return { p: mix3(A.P[i], A.P[i + 1], t), d: norm(sub(A.P[i + 1], A.P[i])), r: lerp(A.ro[i], A.ri[i + 1], t), i, t };
}
export function sAtY(A, y) {
  for (let i = 0; i < A.P.length - 1; i++)
    if (A.P[i + 1][1] >= y)
      return A.S[i] + (A.S[i + 1] - A.S[i]) * clamp((y - A.P[i][1]) / (A.P[i + 1][1] - A.P[i][1] || 1), 0, 1);
  return A.L;
}

export function guide(C) {
  const out = [],
    m = C.length - 1;
  for (let k = 0; k < m; k++) {
    const a = C[Math.max(0, k - 1)],
      b = C[k],
      c = C[k + 1],
      d = C[Math.min(m, k + 2)];
    const n = Math.max(2, Math.ceil(len(sub(c, b)) / 0.1));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out.push(
        [0, 1, 2].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
              (3 * (b[q] - c[q]) - a[q] + d[q]) * t * t * t),
        ),
      );
    }
  }
  out.push(C[m].slice(0, 3));
  const S = [0];
  for (let i = 1; i < out.length; i++) S.push(S[i - 1] + len(sub(out[i], out[i - 1])));
  const L = S[S.length - 1];
  const f = (s) => {
    s = clamp(s, 0, L);
    let lo = 0,
      hi = S.length - 1;
    while (hi - lo > 1) {
      const q = (lo + hi) >> 1;
      if (S[q] <= s) lo = q;
      else hi = q;
    }
    return mix3(out[lo], out[hi], (s - S[lo]) / (S[hi] - S[lo] || 1));
  };
  return { at: f, L, dir: (s) => norm(sub(f(s + 0.2), f(s - 0.2))) };
}

export function occupancy(T, c, ext, n = 20) {
  const g = new Float32Array(n * n * n),
    lo = [c[0] - ext[0], c[1] - ext[1], c[2] - ext[2]],
    sc = [n / (2 * ext[0]), n / (2 * ext[1]), n / (2 * ext[2])];
  const idx = (p) => {
    const i = ((p[0] - lo[0]) * sc[0]) | 0,
      j = ((p[1] - lo[1]) * sc[1]) | 0,
      k = ((p[2] - lo[2]) * sc[2]) | 0;
    return i < 0 || j < 0 || k < 0 || i >= n || j >= n || k >= n ? -1 : (j * n + k) * n + i;
  };
  T.occ = {
    get: (p) => {
      const i = idx(p);
      return i < 0 ? 0 : g[i];
    },
    add: (p, v) => {
      const i = idx(p);
      if (i >= 0) g[i] += v;
    },
  };
  return T.occ;
}

export function twig(T, pts, r0, r1, o) {
  const t = {
    par: o.par || null,
    p: pts,
    n: pts.length / 3,
    r0,
    r1,
    col: o.col ?? T.R(),
    keep: T.R(),
    sway: o.sway ?? 0.5,
    dead: o.dead || 0,
    lvl: o.lvl || 3,
    snow: o.snow || 0,
  };
  T.twigs.push(t);
  return t;
}

export function spray(T, p0, d0, L, r0, lvl, G, sway = 0.5, par = null) {
  const R = T.R;
  if (T.twigs.length > (G.budget || 20000)) return;
  const nseg =
    lvl <= 2
      ? clamp(Math.round(L / 0.35), 3, 6)
      : lvl === 3
        ? clamp(Math.round(L / 0.3), 2, 4)
        : clamp(Math.round(L / 0.35), 2, 3);
  const pts = new Float32Array((nseg + 1) * 3);
  let px = p0[0],
    py = p0[1],
    pz = p0[2],
    d = norm(d0);
  pts[0] = px;
  pts[1] = py;
  pts[2] = pz;
  const st = L / nseg,
    dk =
      (G.droop ?? 1) *
      R.range(0.4, 1.5) *
      (G.dead ? 0.4 : 1) *
      (G.upright ? lerp(1.15, 0.35, sstep(G.upright[0], G.upright[1], p0[1])) : 1);
  const droop = (lvl <= 2 ? 0.8 : lvl === 3 ? 1.7 : 2.4) * dk,
    upk = (lvl <= 2 ? 0.25 : lvl === 3 ? 0.05 : 0) * (G.up ?? 1);
  const kink = (lvl <= 2 ? 0.12 : 0.16) * (G.kink ?? 1),
    Ln = Math.max(L, 0.3);
  const dirs = [];
  let side = R.sign();
  for (let i = 1; i <= nseg; i++) {
    const t = (i - 0.5) / nseg;
    const w = lvl <= 2 ? 1.6 * Math.pow(t, 1.2) : 2.0 * Math.pow(1 - t, 1.5);
    d = turn(d, DOWN, (droop * w * st) / Ln);
    if (upk) d = turn(d, UP, (upk * (1 - t) * 2 * st) / Ln);
    d = norm([
      d[0] + R.gauss() * kink + (G.wind ? G.wind[0] * 0.1 : 0),
      d[1] + R.gauss() * kink * 0.8,
      d[2] + R.gauss() * kink + (G.wind ? G.wind[2] * 0.1 : 0),
    ]);
    side = -side;
    const z = 0.06 * side;
    const l = st * R.range(0.8, 1.2);
    px += (d[0] + d[2] * z) * l;
    py += d[1] * l;
    pz += (d[2] - d[0] * z) * l;
    if (G.maxUp && py > G.maxUp * (0.6 + 0.4 * Math.sin(px * 3 + pz))) {
      d = norm([d[0], -0.2, d[2]]);
      py -= 0.05;
    }
    if (G.floor != null && py < G.floor) {
      py = G.floor + R() * 0.04 - (G.sink || 0) * R();
      d = norm([d[0], Math.abs(d[1]) * 0.2, d[2]]);
    }
    pts[i * 3] = px;
    pts[i * 3 + 1] = py;
    pts[i * 3 + 2] = pz;
    dirs.push(d);
  }
  const r1 = Math.max(0.0011, r0 * (lvl >= 4 ? 0.55 : 0.3));
  const col = G.col != null ? sat(G.col + R.gauss() * 0.2) : R();
  const me = twig(T, pts, r0, Math.min(r0, r1), { lvl, sway, dead: G.dead, col, par });
  if (T.occ) T.occ.add([px, py, pz], L);
  if (lvl >= (G.depth ?? 4)) return;
  const per = (lvl <= 2 ? 6 : 5.5) * (G.dens ?? 1);
  const kids = Math.max(1, Math.round(L * per * R.range(0.7, 1.3)));
  let az = R() * TAU;
  const G2 = G.col != null ? G : G;
  for (let k = 0; k < kids; k++) {
    if (R() < 0.12) continue;
    const t0 = G.t0 ?? 0.1,
      t = t0 + (0.97 - t0) * ((k + R()) / kids);
    const f = t * nseg,
      i = Math.min(nseg - 1, f | 0),
      u = f - i;
    const q = [
      lerp(pts[i * 3], pts[i * 3 + 3], u),
      lerp(pts[i * 3 + 1], pts[i * 3 + 4], u),
      lerp(pts[i * 3 + 2], pts[i * 3 + 5], u),
    ];
    az += 2.4 + R.gauss() * 0.3;
    let cd = spin(dirs[i], clamp((lvl <= 2 ? 0.7 : 0.58) + R.gauss() * 0.18, 0.3, 1.2), az);
    if (lvl <= 2) cd = norm([cd[0], cd[1] * 0.75 + 0.05, cd[2]]);
    let cl =
      lvl <= 2
        ? clamp(L * R.range(0.4, 0.7) * (1.1 - 0.6 * t), 0.3, 1.5)
        : clamp(R.range(0.3, 1.0) * (1.15 - 0.4 * t), 0.2, 1.2) * (G.hang ?? 1);
    if (G.dead) cl *= 0.6;
    if (G.dead && R() < 0.3) continue;
    const rr = lerp(r0, r1, t);
    spray(
      T,
      q,
      cd,
      cl,
      Math.max(0.0016, Math.min(rr * 0.8, lvl <= 2 ? 0.0018 + cl * 0.0028 : 0.0021)),
      lvl + 1,
      G2,
      Math.min(1, sway + 0.15),
      me,
    );
  }
}

export function limb(T, p0, d0, L, r0, lvl, o = {}) {
  const R = T.R,
    G = o.G || {};
  const minR = o.minR ?? 0.013;
  if (r0 < minR || L < 0.5) {
    if (L > 2.0) {
      const n = 4,
        pts = new Float32Array(15);
      let p = p0.slice(),
        d = d0;
      pts.set(p, 0);
      for (let i = 1; i <= n; i++) {
        d = turn(
          norm([d[0] + R.gauss() * 0.12, d[1] + R.gauss() * 0.1, d[2] + R.gauss() * 0.12]),
          i < 2 ? UP : DOWN,
          0.12,
        );
        p = add(p, d, (L * 0.7) / n);
        pts.set(p, i * 3);
        spray(
          T,
          p,
          i < n ? spin(d, 0.7, R() * TAU) : d,
          Math.min(1.6, L * 0.5),
          Math.max(0.004, r0 * 0.6),
          2,
          G,
          o.sway0 ?? 0.4,
        );
      }
      twig(T, pts, r0, r0 * 0.5, { lvl: 1, sway: o.sway0 ?? 0.4, dead: G.dead, col: 0.9 });
      return null;
    }
    spray(T, p0, d0, L, r0, r0 > 0.006 ? 2 : 3, G, o.sway0 ?? 0.4);
    return null;
  }
  const A = axis(T, p0, d0, r0, lvl, {
    parent: o.parent,
    ps: o.ps,
    sway0: o.sway0 || 0,
    props: { dead: o.dead || 0, kind: 'limb', ...(o.props || {}) },
  });
  const segL = o.seg ?? clamp(0.3 + r0 * 8, 0.35, 1.0);
  const n = clamp(Math.round(L / segL), 2, o.maxSeg ?? 12);
  const rTip = o.brk ? r0 * (o.brkR ?? 0.6) : Math.max(0.004, Math.min(r0 * 0.3, 0.009));
  let az = R() * TAU;
  const kids = [];
  const lift = o.lift ?? 0.1,
    sag = (o.sag ?? 0.16) * R.range(0.6, 1.4),
    kink = o.kink ?? 0.11;
  const pk = o.kidP ?? 0.85;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n;
    const l = (L / n) * R.range(0.7, 1.3);
    const target = o.brk ? lerp(r0, rTip, t) : lerp(r0, rTip, Math.pow(t, o.taperPow ?? 0.9));
    const before = A.r;
    step(A, l, 0);
    const want = Math.min(before, Math.max(target, before * 0.8));
    A.r = lerp(before, want, 0.6);
    A.ri[i + 1] = A.ro[i + 1] = A.r;
    if (T.occ) T.occ.add(tip(A), l * 2);
    let d = A.d;
    d = norm([d[0] + R.gauss() * kink, d[1] + R.gauss() * kink * 0.8, d[2] + R.gauss() * kink]);
    d = turn(d, UP, lift * (1 - t) * l * 1.6);
    d = turn(d, DOWN, sag * (0.3 + 2.2 * t * t) * l * 1.6);
    if (o.toward) d = turn(d, o.toward, o.pull ?? 0.05);
    if (o.steer) d = o.steer(d, tip(A), t);
    A.d = d;
    if (i === n - 1) break;
    if (R() < pk && (o.depth ?? 2) > 0) {
      az += 2.4 + R.gauss() * 0.6;
      let best = null,
        bs = 1e9;
      for (let c = 0; c < 3; c++) {
        let cd = spin(A.d, clamp((o.ang ?? 0.72) + R.gauss() * 0.16, 0.4, 1.15), az + c * 1.3);
        cd = norm([cd[0], cd[1] * (o.flat ?? 0.75) + (o.kidUp ?? 0.1), cd[2]]);
        const q = add(tip(A), cd, L * 0.3);
        const sc = (T.occ ? T.occ.get(q) : 0) + (o.env ? (1 - o.env(q)) * 6 : 0) + R() * 1.5 + (cd[1] < -0.5 ? 3 : 0);
        if (sc < bs) {
          bs = sc;
          best = cd;
        }
      }
      const cl = L * R.range(0.35, 0.62) * (1.1 - 0.6 * t) * (o.kidLen ?? 1);
      const rc = Math.min(A.r * R.range(0.5, 0.72), limbR(cl, o.thick ?? 1.3));
      const k = fork(A, best, rc, { len: cl });
      kids.push(k);
    } else if (R() < 0.5) {
      az += 2.4;
      scar(A, spin(A.d, 1.2, az), A.r * 0.3);
    }
  }
  A.sway1 = Math.min(1, A.sway0 + 0.15 + L * 0.04);
  const sub = {
    ...o,
    parent: A,
    depth: (o.depth ?? 2) - 1,
    brk: o.brk && o.kidBrk ? 1 : 0,
    steer: o.kidSteer,
    toward: o.kidToward,
    props: o.kidProps,
    maxSeg: 8,
    lift: lift * 0.8,
  };
  for (const k of kids) {
    k.axis = limb(T, k.p, k.d, k.len, k.r, lvl + 1, {
      ...sub,
      ps: k.s,
      sway0: lerp(A.sway0, A.sway1, k.s / A.L),
      brk: o.kidBrk ? (R() < o.kidBrk ? 1 : 0) : 0,
    });
  }
  if (o.brk) {
    A.end = 'break';
    A.brk = o.brkO || {};
  } else if (!o.noTip) spray(T, tip(A), A.d, clamp(L * 0.3, 0.6, 1.4), Math.max(A.r, 0.004), 2, G, A.sway1);
  if (!o.brk || o.shoots) {
    const ns = Math.round(A.L * (o.shoots ?? 3.2) * (G.dens ?? 1));
    for (let i = 0; i < ns; i++) {
      const t = R.range(o.shoot0 ?? 0.22, 0.98),
        q = at(A, t * A.L);
      let cd = spin(q.d, R.range(0.6, 1.0), R() * TAU);
      cd = norm([cd[0], cd[1] * 0.6 + 0.05, cd[2]]);
      const cl = R.range(0.6, 1.4) * (o.shootLen ?? 1);
      spray(T, q.p, cd, cl, Math.min(q.r * 0.5, limbR(cl)), cl > 0.9 ? 2 : 3, G, lerp(A.sway0, A.sway1, t));
    }
  }
  return A;
}

export function stem(T, Gd, r0, o = {}) {
  const R = T.R;
  const p0 = Gd.at(0);
  const A = axis(T, p0, Gd.dir(0.1), r0, o.lvl ?? 0, {
    parent: o.parent,
    ps: o.ps,
    sway0: o.sway0 || 0,
    props: { kind: 'stem', ...(o.props || {}) },
  });
  const ev = (o.events || []).slice().sort((a, b) => a.s - b.s);
  const L = o.L ?? Gd.L,
    rEnd = o.r1 ?? 0.01;
  const prof = o.prof || ((t) => lerp(r0, rEnd, Math.pow(t, 1.0)));
  let s = 0,
    e = 0,
    off = [0, 0, 0];
  const segL = o.seg ?? 0.8,
    wander = o.wander ?? 0.03;
  const out = [];
  while (s < L - 1e-3) {
    let l = (typeof segL === 'function' ? segL(s / L) : segL) * R.range(0.75, 1.25);
    let E = null;
    while (e < ev.length && ev[e].s < s + (o.minGap ?? 0.12) && !ev[e].k?.major && !ev[e].must) e++;
    if (e < ev.length && ev[e].s <= s + l * 1.3) {
      E = ev[e++];
      l = Math.max(0.04, E.s - s);
    }
    if (s + l > L) {
      l = L - s;
      if (E && E.s > L) E = null;
    }
    s += l;
    off = add(mul(off, o.keep ?? 0.8), [R.gauss() * wander * l, 0, R.gauss() * wander * l]);
    const goal = add(Gd.at(s), off);
    const cur = tip(A);
    let d = norm(sub(goal, cur));
    if (A.P.length > 1) d = norm(mix3(A.d, d, o.follow ?? 0.6));
    A.d = d;
    const gl = len(sub(goal, cur));
    const want = prof(s / L);
    const before = A.r;
    const i = step(A, clamp(gl, l * 0.6, l * 1.3), 0);
    A.r = Math.max(rEnd * 0.5, Math.min(before, lerp(before, Math.min(before, want), o.relax ?? 0.7)));
    if (o.exact) A.r = want;
    A.ri[i] = A.ro[i] = A.r;
    if (E) {
      if (E.scar) {
        scar(A, E.d, E.r ?? A.r * 0.25, E);
        continue;
      }
      if (E.fn && !E.d) {
        E.fn(A);
        continue;
      }
      const d0 = A.d;
      const cd = typeof E.d === 'function' ? E.d(A) : E.d;
      const rc = E.r ?? A.r * (E.share ?? 0.5);
      const k = fork(A, cd, rc, E.k || {});
      k.ev = E;
      off = add(off, sub(A.d, d0), E.carry ?? 1.2);
      out.push(k);
    }
  }
  A.sway1 = o.sway1 ?? 0.3;
  if (o.brk) {
    A.end = 'break';
    A.brk = o.brk;
  }
  for (const k of out) if (k.ev.grow) k.axis = k.ev.grow(k, A);
  return A;
}
