import {
  G,
  add,
  sub,
  mul,
  ma,
  dot,
  len,
  nrm,
  cross,
  mix,
  cl,
  ss,
  sat,
  lerp,
  rng,
  vn1,
  flat,
  spline,
  qrot,
  qax,
  qmul,
  UP,
} from './util.js';
import { Tree, Rod, MAT } from './rod.js';
import { growBirch, walk, taper, twigs } from './grow.js';
import { SNOW } from './snow.js';
import { clod, fuse } from './cushion.js';
import { Mesh, K, tube, blade } from './mesh.js';
import { Bake } from './bake.js';
import { Fall } from './fall.js';
import { rigRods, keyRods, meshRod, meshTwig, Sprays, bind } from './wood.js';
import { attachBody, bodyPos, bodyRot, runAir, finishEvent } from './bough.js';

export const BRUSH = {
  pre: 0.4,
  dur: 3.2,
  stems: 16,
  blades: 36,
  height: 0.62,
  spread: 0.32,
  reach: 0.16,
  side: -1,
  whip: 1.0,
  whipReach: 0.13,
  load: 1,
  wind: 0.5,
  powder: 1,
  life: 0.6,
  thick: 1,
  lumpK: 0.75,
  mu: 0.45,
  follow: true,
};

const STRAW = [
  [0.42, 0.34, 0.23],
  [0.5, 0.42, 0.3],
  [0.34, 0.28, 0.21],
  [0.45, 0.41, 0.34],
  [0.4, 0.3, 0.2],
];
const tone = (c, k, w = 0) => [c[0] * k * (1 - 0.08 * w), c[1] * k, c[2] * k * (1 + 0.12 * w)];

export function track(env, t0, t1, hz = 60) {
  const N = Math.ceil((t1 - t0) * hz) + 2,
    F = [];
  for (let i = 0; i < N; i++)
    F.push(
      (env.body(t0 + i / hz) || []).map((c) => ({
        a: [...c.a],
        b: [...c.b],
        ra: c.ra + (c.coat || 0) * 0.7,
        rb: c.rb + (c.coat || 0) * 0.7,
        kind: c.kind,
        name: c.name,
      })),
    );
  for (let i = 0; i < N; i++) {
    const A = F[Math.max(0, i - 1)],
      B = F[Math.min(N - 1, i + 1)],
      k = hz / (Math.min(N - 1, i + 1) - Math.max(0, i - 1));
    F[i].forEach((c, j) => {
      const a = A[j] || c,
        b = B[j] || c;
      c.v = mul(sub(mix(b.a, b.b, 0.5), mix(a.a, a.b, 0.5)), k);
      c.d = sub(c.b, c.a);
      c.dd = dot(c.d, c.d) || 1e-9;
    });
  }
  return { at: (t) => F[cl(Math.round((t - t0) * hz), 0, N - 1)], F, hz };
}

function follow(com, c, dir, reach) {
  const P = [[c[0], 0, c[2]]],
    S = [0];
  for (let t = 0.05; t < 4 && S[S.length - 1] < reach; t += 0.05) {
    const q = com(t),
      l = P[P.length - 1],
      d = Math.hypot(q[0] - l[0], q[2] - l[2]);
    if (d > 0.08) {
      P.push([q[0], 0, q[2]]);
      S.push(S[S.length - 1] + d);
    }
  }
  if (P.length < 4) return null;
  const end = S[S.length - 1];
  const pt = (s) => {
    if (s <= 0) return ma(P[0], dir, s);
    if (s >= end) {
      const n = P.length - 1;
      return ma(P[n], flat(sub(P[n], P[Math.max(0, n - 3)])), s - end);
    }
    let i = 0;
    while (S[i + 1] < s) i++;
    return mix(P[i], P[i + 1], (s - S[i]) / (S[i + 1] - S[i]));
  };
  return (s) => {
    const a = pt(s - 0.25),
      b = pt(s + 0.25),
      m = pt(s);
    return { p: mix(m, mix(a, b, 0.5), 0.5), d: flat(sub(b, a)) };
  };
}

export function buildBrush(cfg, env) {
  const C = { ...BRUSH, ...cfg },
    sc = C.scale || 1,
    Q = cl(C.quality ?? 1, 0.3, 1.5);
  C.stems = Math.max(12, Math.round(C.stems * Q));
  C.blades = Math.round(C.blades * Q);
  const R = rng((C.seed ?? 2) * 13 + 1),
    H = env.ground;
  const tStart = -C.pre,
    tEnd = C.dur;
  const wd = C.windDir ? flat(C.windDir) : flat(env.wind || [0.8, 0, 0.6]);
  const body = env.body ? track(env, tStart, tEnd) : { at: () => [], F: [], hz: 60 };
  let pos = C.pos ? C.pos.slice() : [0, 0, 0],
    dir = flat(C.dir || [1, 0, 0]),
    path = null,
    s0 = 0;
  if (env.com && C.follow) {
    const a = env.com(-0.15),
      b = env.com(0.15),
      c = env.com(0);
    if (len(sub(b, a)) > 0.02 && !C.dir) dir = flat(sub(b, a));
    let lead = -1e9;
    for (const k of body.at(0)) for (const q of [k.a, k.b]) lead = Math.max(lead, dot(q, dir));
    if (lead < -1e8) lead = dot(c, dir) + 0.4;
    s0 = lead - dot(c, dir) + C.spread * sc * 0.6;
    pos = ma([c[0], 0, c[2]], dir, s0);
    if (!C.dir) {
      path = follow(env.com, c, dir, s0 + 1.5 + C.spread * sc);
      if (path) {
        pos = path(s0).p;
        dir = path(s0).d;
      }
    }
  }
  const sideOf = (d) => mul([-d[2], 0, d[0]], C.side);
  const side = sideOf(dir);
  const frame = (u) => (path ? path(s0 + u) : { p: ma(pos, dir, u), d: dir });
  const at = (u, v) => {
    const f = frame(u),
      p = ma(f.p, sideOf(f.d), v);
    return [p[0], H(p[0], p[2]), p[2]];
  };
  const th = C.thick,
    lk = C.lumpK,
    off = C.stand ?? 0;
  const flank = (u) => {
    const f = frame(u),
      sd = sideOf(f.d);
    let out = -1e9,
      h = 0,
      n = 0;
    for (let i = 0; i < body.F.length; i += 2)
      for (const c of body.F[i]) {
        if (c.kind !== 'body') continue;
        for (let k = 0; k <= 4; k++) {
          const q = mix(c.a, c.b, k / 4),
            d = sub(q, f.p);
          if (Math.abs(dot(d, f.d)) > 0.06) continue;
          out = Math.max(out, dot(d, sd) + lerp(c.ra, c.rb, k / 4));
          h += q[1] - H(q[0], q[2]);
          n++;
        }
      }
    return n ? { out, h: h / n } : null;
  };
  const live = !!(env.com && C.follow && body.F.length);
  const fl0 = live ? flank(0) : null,
    shift = fl0 ? cl(fl0.out - 0.08, -0.08, 0.12) : 0;
  const tree = new Tree(),
    culms = [];
  const tufts = [
    [-0.7, 0.06, 1],
    [-0.1, 0.14, 0.9],
    [0.9, 0.16, 0.8],
  ];
  const edge = fl0 ? Math.max(fl0.out, 0.07) : 0.08;
  for (let i = 0; i < C.stems; i++) {
    const tf = tufts[i % 5 === 4 ? 2 : i % 2],
      u = (tf[0] + R.g(0.18)) * C.spread * sc,
      fringe = i % (off ? 4 : 3) === 0 && tf !== tufts[2];
    const v = fringe
      ? edge + R.r(off ? -0.05 : -0.03, off ? 0 : 0.02)
      : edge + (C.reach - 0.07 + tf[1]) * sc + off + Math.abs(R.g(0.08)) * th;
    const root = at(u, v),
      L = C.height * sc * tf[2] * (fringe ? R.r(0.7, 0.9) : R.r(0.7, 1.1)),
      side = sideOf(frame(u).d);
    const az = R() * 6.283,
      lean = R.r(0.05, 0.5),
      out = [Math.cos(az), 0, Math.sin(az)];
    const od = nrm(add(mul(out, 0.6), mul(side, fringe ? -0.25 : 0.7 + (v - edge) * 3)));
    const d0 = nrm([od[0] * lean, 1, od[2] * lean]),
      n = 6;
    const P = walk(R, [root[0], root[1] - 0.02, root[2]], d0, L, n, {
      kink: 0.04,
      every: 2,
      wander: 0.02,
      droop: R.r(0.3, 1.6) / Math.max(1, L / 0.6),
      pull: od,
      pullK: 0.3,
    });
    const r0 = R.r(0.0013, 0.0018) * sc * th * (0.5 + (0.6 * L) / (C.height * sc));
    const r = tree.add(
      new Rod(P, taper(n, r0, r0 * 0.5), MAT.grass, {
        massK: 1.2,
        nA: 1,
        maxBend: 0.9,
        fallback: nrm(cross(od, [0, -1, 0])),
        axis: nrm(cross(flat(od), [0, -1, 0])),
        zeta: R.r(0.09, 0.14),
      }),
    );
    r.level = 0;
    r.grass = true;
    r.seed = R();
    r.col = mix(STRAW[(tufts.indexOf(tf) * 2) % 5], R.pick(STRAW), 0.55).map((x) => x * R.r(0.88, 1.12));
    r.head = R() < 0.75;
    r.od = od;
    r.side = side;
    r.v = v - edge;
    r.fringe = fringe;
    culms.push(r);
  }
  let g = null;
  if (C.whip > 0) {
    const wu = (C.whipAt ?? 0.15) * sc,
      L = C.whip * sc,
      dir = frame(wu).d,
      side = sideOf(dir),
      R = rng((C.seed ?? 2) * 29 + 5);
    const toPath = mul(side, -1),
      lean = 0.1 / Math.sqrt(Math.max(1, L)),
      d0 = nrm(add(add([0, 1, 0], mul(toPath, off ? -0.12 : lean)), mul(dir, 0.08)));
    const fl = live && cfg.whipReach == null ? flank(wu) : null;
    const root = at(wu, fl ? Math.max(fl.out, 0.07) + lean * fl.h + (C.whipGap ?? 0.1 + off * 0.6) : C.whipReach * sc);
    g = growBirch(tree, R, {
      root,
      dir: d0,
      lean: toPath,
      axis: nrm(cross(dir, [0, -1, 0])),
      L,
      r0: 0.0046 * L * Math.sqrt(Math.max(1, L / sc)),
      n: 9,
      sc: 0.6 * sc * Math.sqrt(Math.max(1, L / sc)),
      limbs: off ? 6 : C.sparse ? 7 : L > 1.3 ? 10 : 7,
      from: off ? 0.3 / L : Math.min(0.18, 0.16 / L),
      limbLen: off ? 0.34 : 0.42,
      up: 0.3,
      droop: 0.1,
      kink: 0.16,
      forkAt: 1,
      limbUp: 0.5,
      limbDroop: 0.6,
      density: (off ? 0.6 : C.sparse ? 0.7 : 1.0) * Math.min(1.2, Q),
      tw: { droop: 0.6, up: 0.5, zig: 1, max: Q < 0.6 ? 0 : 1 },
      shape: (d, b) =>
        off
          ? nrm(ma(ma(d, toPath, -Math.max(0, dot(d, toPath)) - 0.5), UP, 0.3))
          : b.u * L < 0.5
            ? nrm(add(add(mul(toPath, 1), mul(dir, -0.4 + 0.3 * dot(d, dir))), [0, 0.15, 0]))
            : nrm(ma(d, toPath, -0.1)),
      ...(off ? { shape2: (d) => nrm(ma(d, toPath, -Math.max(0, dot(d, toPath)) - 0.3)) } : {}),
      rod: { zeta: 0.1, maxBend: 1.0 },
      limbRod: { zeta: 0.12, stiff: 0.5 },
    });
    if (off && fl) {
      const M = g.main,
        j = cl(Math.round(((fl.h * 0.7) / L) * M.n), 1, 4),
        a = M.P0[j],
        f = frame(wu);
      const b = ma(ma(f.p, side, Math.max(fl.out, 0.07) - 0.07), dir, -0.06);
      b[1] = f.p[1] + H(b[0], b[2]) + fl.h + 0.02;
      const Q = [0, 1, 2, 3, 4, 5].map((i) => {
        const u = i / 5;
        return add(mix(a, b, u), [0, 0.04 * Math.sin(Math.PI * u), 0]);
      });
      const c = tree.add(
        new Rod(Q, taper(5, Math.max(0.0025 * sc, M.rad[j] * 0.5), 0.0012 * sc, 0.9), MAT.birch, {
          massK: 1.1,
          areaK: 2.5,
          nA: 1,
          maxBend: 1.1,
          zeta: 0.12,
          stiff: 0.5,
        }),
        M,
        j,
      );
      c.level = 1;
      c.seed = R();
      g.limbs.push(c);
      twigs(R, g.twigs, c, 5, Q[5], nrm(add(sub(Q[5], Q[4]), [0, 0.2, 0])), 0.06, 0.0012 * sc, 1, {
        droop: 0.6,
        up: 0.5,
        zig: 1,
        max: 1,
      });
      twigs(
        R,
        g.twigs,
        c,
        3,
        Q[3],
        nrm(add(sub(Q[4], Q[3]), [dir[0] * 0.8, 0.5, dir[2] * 0.8])),
        0.08,
        0.0012 * sc,
        1,
        { droop: 0.6, up: 0.5, zig: 1, max: 1 },
      );
    }
  }
  const bake = new Bake(tStart, tEnd, 30),
    wood = new Mesh(),
    snow = new Mesh();
  const fall = new Fall({
    seed: (C.seed ?? 2) + 9,
    ground: H,
    sc: 0.5 * sc,
    amount: C.powder,
    budget: (C.budget ?? 500) * Q,
    erode: 1.5,
    fine: 0.05,
    grain: C.grain ?? 0.0035,
    grainMax: C.grainMax ?? 0.009,
    grainLife: 1.0,
  });
  const plan = [];
  const reached = (r) => {
    for (let i = 0; i < body.F.length; i += 3)
      for (const c of body.F[i]) {
        if (c.kind !== 'body' && c.kind !== 'tail') continue;
        for (let j = 1; j <= 4; j++) {
          const d = sub(r.P0[j], c.a),
            u = sat(dot(d, c.d) / c.dd);
          if (len(ma(d, c.d, -u)) < c.ra + 0.03) return true;
        }
      }
    return false;
  };
  let nCr = 0;
  const maxCr = Math.round((C.crumbs ?? 6) * Math.min(1.3, C.load));
  const order = culms
    .filter((r) => r.head)
    .map((r) => ({ r, k: R() * 0.6 + (live && reached(r) ? 0.7 : 0) + (r.L / (C.height * sc)) * 1.2 }))
    .sort((a, b) => b.k - a.k);
  for (const { r } of order) {
    if (nCr >= maxCr) break;
    nCr++;
    const s = cl(R.logn(0.017, 0.3), 0.011, 0.026) * sc * lk;
    const rr = r.rad[2],
      EI = (MAT.grass.E * Math.PI * rr ** 4) / 4,
      bow = R.r(0.3, 0.55);
    const m = cl((bow * 2.2 * EI) / (r.L * r.L) / G, 0.0003, 0.02);
    plan.push({ r, j: r.n, s: [s * R.r(1.1, 1.7), s * R.r(0.7, 1.0), s * R.r(0.8, 1.2)], m, nc: 1 + ((R() * 3) | 0) });
  }
  if (g) {
    let nw = 0;
    for (const r of g.limbs) {
      if (nw >= 6 || R() > 0.7 * C.load) continue;
      let j = 2;
      for (let k = 2; k < r.n; k++)
        if (Math.abs(nrm(sub(r.P0[k], r.P0[k - 1]))[1]) < Math.abs(nrm(sub(r.P0[j], r.P0[j - 1]))[1])) j = k;
      if (r.P0[j][1] - g.main.P0[0][1] < 0.3) continue;
      nw++;
      const s = cl(R.logn(0.015, 0.3), 0.01, 0.022) * sc * lk;
      plan.push({ r, j, s: [s * R.r(1.3, 2.0), s * R.r(0.75, 1.05), s * R.r(0.9, 1.3)], nc: 2 + ((R() * 2) | 0) });
    }
  }
  for (const q of plan) {
    q.l = { j: q.j, m: q.m ?? 4.19 * q.s[0] * q.s[1] * q.s[2] * 0.9 * SNOW.rho, on: 1 };
    q.r.loads.push(q.l);
  }
  tree.settle({ iters: 30 });
  const loaded = tree.rods.map((r) => r.P.map((p) => p.slice())),
    loadedQ = tree.rods.map((r) => r.Q.slice());
  rigRods(tree, bake);
  const sprays = new Sprays(g ? g.twigs : [], bake, R);
  const groups = [];
  for (const q of plan) {
    const P = loaded[q.r.id],
      T = nrm(sub(P[q.j], P[q.j - 1]));
    const c = add(mix(P[q.j - 1], P[q.j], q.r.grass ? R.r(0.6, 0.9) : 0.6), [0, q.s[1] * 0.25, 0]);
    const parts = [
      clod(
        R,
        c,
        add(T, R.v(0.3)),
        q.s.map((x) => x * 1.15),
        { nu: 12, nv: 8, lobes: 3, flat: 0.75, cuts: 1 },
      ),
    ];
    for (let k = 1; k < q.nc; k++) {
      const z = R.r(0.45, 0.75),
        o = add(ma(c, T, -q.s[0] * R.r(0.7, 1.3) * (k === 2 && !q.r.grass ? -1 : 1)), R.v(q.s[1] * 0.6));
      parts.push(
        clod(R, o, add(T, R.v(0.6)), [q.s[0] * z, q.s[1] * z, q.s[2] * z], { nu: 9, nv: 6, lobes: 2, cuts: 0 }),
      );
    }
    const pc = parts.length > 1 ? fuse(parts) : parts[0];
    const b = attachBody(fall, bake, snow, pc, q.r, q.j, loaded, loadedQ);
    b.load = q.l;
    b.str = cl(R.logn(1, 0.4), 0.5, 2);
    b.shatter = true;
    b.crumb = R.r(0.0, 0.25);
    groups.push(b);
  }
  let cnt = 0;
  for (const r of culms) {
    const rings = [],
      n = r.n * 2;
    for (let i = 0; i <= n; i++) {
      const u = i / 2,
        f = i / n,
        node = i % 4 === 2;
      rings.push({
        p: spline(r.P0, u),
        r: lerp(r.rad[0], r.rad[r.n], f) * (node ? 1.45 : 1),
        ...bind(r, u),
        s: f,
        c: tone(r.col, (0.72 + 0.45 * f) * (node ? 0.75 : 1), 1 - f),
        e: 0.6 + 0.4 * ss(0, 0.6, f),
      });
    }
    tube(wood, rings, 3, K.SEED);
    const tip = r.P0[r.n],
      T = nrm(sub(tip, r.P0[r.n - 1])),
      b = r.bones[r.n].i;
    if (r.head) {
      const Lh = cl(r.L * R.r(0.12, 0.22), 0.05, 0.12 * th),
        col = mix(r.col, [0.58, 0.5, 0.37], 0.45),
        open = R.r(0.12, 0.55);
      const ns = Q < 0.8 ? 7 : 10;
      for (let k = 0; k < ns; k++) {
        const f = k / ns,
          o = spline(r.P0, r.n - ((1 - f) * Lh) / r.h[0]),
          az = k * 2.4,
          s = nrm(cross(T, [Math.cos(az), 0.1, Math.sin(az)]));
        const d = nrm(add(T, mul(s, open * (1.2 - f)))),
          l = Lh * (0.5 - 0.3 * f) * R.r(0.7, 1.2);
        tube(
          wood,
          [0, 0.5, 1].map((x) => ({
            p: ma(ma(o, d, l * x), [0, -1, 0], l * 0.25 * x * x),
            r: (x === 0.5 ? 0.0022 : 0.0007) * sc * th,
            b0: b,
            s: 1 + x,
            c: tone(col, 0.8 + 0.35 * x),
            e: 1,
          })),
          3,
          K.SEED,
        );
      }
    }
    const nb = r.fringe ? 0 : Math.round(C.blades / C.stems);
    for (let k = 0; k < nb; k++) {
      const az = R() * 6.283;
      let o = [Math.cos(az), 0, Math.sin(az)];
      const inward = dot(o, r.side);
      if (inward < 0.1) o = nrm(ma(o, r.side, 0.25 - inward * 1.3));
      const kind = R(),
        flatB = kind < 0.2,
        kinked = !flatB && kind < 0.5;
      const L = r.L * (flatB ? R.r(0.3, 0.5) : R.r(0.4, 0.8)),
        w = R.r(0.002, 0.004) * sc * th;
      const p0 = add(r.P0[0], [o[0] * 0.02, 0, o[2] * 0.02]),
        arch = R.r(0.8, 3.2),
        ku = R.r(0.3, 0.65);
      let folded = false;
      cnt = 0;
      const Q = walk(R, p0, flatB ? nrm([o[0], 0.45, o[2]]) : nrm([o[0] * 0.4, 1, o[2] * 0.4]), L, 7, {
        kink: 0.05,
        wander: 0.03,
        droop: (kinked ? 0.5 : flatB ? 1.2 : arch) / Math.max(1, L / 0.4),
        pull: o,
        pullK: 0.8,
        bend: (d) => {
          if (kinked && !folded && ++cnt / 7 > ku) {
            folded = true;
            return nrm(add(mul(d, 0.3), [o[0] * 0.8, -0.7, o[2] * 0.8]));
          }
          return flatB && d[1] < 0 ? [d[0], d[1] * 0.3, d[2]] : d;
        },
      });
      const col = mix(r.col, R.pick(STRAW), 0.6),
        sd = nrm(add(cross(o, UP), [0, R.g(0.6), 0])),
        tw_ = R.g(1.2);
      blade(
        wood,
        Q.map((p, i) => {
          const f = i / 7;
          return {
            p: [p[0], Math.max(p[1], p0[1] + 0.025 * Math.min(1, i)), p[2]],
            r: w * (1 - f * f * 0.9),
            ...bind(r, Math.min(r.n, ((f * L) / r.h[0]) * (flatB ? 0.4 : 1))),
            s: f,
            x: nrm(add(sd, [0, tw_ * f, 0])),
            c: tone(col, 0.72 + 0.45 * f, 1 - f),
            e: 0.6 + 0.4 * ss(0, 0.6, f),
          };
        }),
        sd,
      );
    }
  }
  if (g) {
    for (const r of [g.main, ...g.limbs])
      meshRod(wood, R, r, {
        sc: 0.6 * Math.sqrt(Math.max(1, C.whip)),
        bury: !r.parent,
        white: 0.5,
        wk: 0.6,
        girth: 1.3 + (off ? 0.7 : C.sparse ? 0.9 : 1.0) * (th - 1),
        detail: 1,
        snowy: () => 0.3,
      });
    for (const t of g.twigs) {
      t.r0 *= th;
      t.r1 *= th;
      meshTwig(wood, R, t, t.spray.bone.i, { catkins: 0.06, buds: 0.1 });
    }
  }
  for (const r of tree.rods) {
    const lim0 = r.grass ? (C.grassLim ?? 0.6) : r.level ? 0.6 : 0;
    r.md.forEach((m, k) => {
      const lim = lim0 || ((C.whipLim ?? (off ? 0.4 : 0.55)) * r.L) / Math.max(0.2, m.lev[r.n]);
      m.soft = lim;
      m.q0 = r.q[k];
      m.lim = k === 1 && m.a === 0 ? [-0.3, 0.3] : [Math.min(r.q[k], 0) - lim * 1.2, Math.max(r.q[k], 0) + lim * 1.2];
    });
    r.touch = 0;
    r.hitT = null;
    r.rime = 1;
    r.P_rest = r.P.map((p) => p.slice());
  }
  let tnow = 0,
    caps = [],
    first = null,
    last = null,
    nHit = 0,
    peak = 0;
  const hook = (r, dt) => {
    r.touch = 0;
    if (!caps.length) return;
    if (!r.grass) {
      let o = r;
      while (o.parent) o = o.parent;
      if (o.free) return;
    }
    const root = r.P[0];
    for (let it = 0; it < 3; it++) {
      let best = 0,
        bj = 0,
        bn = null,
        bc = null;
      for (const c of caps) {
        if (Math.abs(c.a[0] - root[0]) > r.L + 0.4 || Math.abs(c.a[2] - root[2]) > r.L + 0.4) continue;
        for (let j = 1; j <= r.n; j++) {
          const p = r.P[j],
            dx = p[0] - c.a[0],
            dy = p[1] - c.a[1],
            dz = p[2] - c.a[2];
          const u = sat((dx * c.d[0] + dy * c.d[1] + dz * c.d[2]) / c.dd);
          const ex = dx - c.d[0] * u,
            ey = dy - c.d[1] * u,
            ez = dz - c.d[2] * u,
            rad = c.ra + (c.rb - c.ra) * u + r.rad[j] + 0.006;
          const d2 = ex * ex + ey * ey + ez * ez;
          if (d2 >= rad * rad) continue;
          const d = Math.sqrt(d2) || 1e-6,
            pen = rad - d;
          if (pen > best) {
            best = pen;
            bj = j;
            bn = [ex / d, ey / d, ez / d];
            bc = c;
          }
        }
      }
      if (!bc) break;
      const sp = len(bc.v);
      if (sp > 0.1) {
        const vh = mul(bc.v, 1 / sp),
          al = dot(bn, vh);
        if (al > 0.5) {
          const sd = r.side || side,
            lat = dot(sub(r.P[bj], bc.a), sd) >= -0.03 ? sd : mul(sd, -1);
          bn = nrm(ma(bn, lat, (al - 0.5) * 1.6));
        }
      }
      if (!r.grass && !r.parent) {
        r.touch = 1;
        r.cv = bc.v;
        if (r.hitT === null) {
          r.hitT = tnow;
          nHit++;
        }
        if (first === null) first = tnow;
        last = tnow;
        break;
      }
      if (!r.grass && sp > 0.1) bn = nrm(ma(bn, bc.v, (C.catch ?? 0.5) / sp));
      let den = 1e-9;
      const J = r.md.map((m) => {
        const x = dot(m.D[bj], bn);
        den += (x * x) / m.K;
        return x;
      });
      const lam = Math.min(best, 0.05) / den;
      const vr = sub(bc.v, r.V[bj]),
        vt = ma(vr, bn, -dot(vr, bn)),
        vtl = len(vt);
      r.md.forEach((m, k) => {
        let dq = cl((lam * J[k]) / m.K, -0.08, 0.08);
        if (vtl > 1e-3) dq += cl((C.mu * lam * dot(m.D[bj], vt)) / vtl / m.K, -0.03, 0.03);
        r.q[k] = cl(r.q[k] + dq, m.lim[0], m.lim[1]);
        const target = dot(m.D[bj], bc.v) / Math.max(1e-4, dot(m.D[bj], m.D[bj]));
        r.qd[k] += (cl(target, -4, 4) - r.qd[k]) * 0.3 * sat(Math.abs(J[k]) / (m.lev[bj] + 1e-6));
      });
      r.apply();
      r.pose();
      if (r.parent && it === 0 && !r.parent.parent) {
        r.parent.touch = 1;
        r.parent.cv = bc.v;
        r.parent.via = true;
        if (r.parent.hitT === null) {
          r.parent.hitT = tnow;
          nHit++;
        }
      } else if (r.parent && it === 0) {
        const P_ = r.parent,
          j = r.at;
        let dn = 1e-9;
        const Jp = P_.md.map((m) => {
          const x = dot(m.D[j], bn);
          dn += (x * x) / m.K;
          return x;
        });
        const share = dn / (dn + den),
          lp = (Math.min(best, 0.05) * Math.max(share, 0.5)) / dn;
        P_.md.forEach((m, k) => {
          let dq = cl((lp * Jp[k]) / m.K, -0.05, 0.05);
          if (vtl > 1e-3) dq += cl((C.mu * lp * dot(m.D[j], vt)) / vtl / m.K, -0.02, 0.02);
          P_.q[k] = cl(P_.q[k] + dq, m.lim[0], m.lim[1]);
          const tg = dot(m.D[j], bc.v) / Math.max(1e-4, dot(m.D[j], m.D[j]));
          P_.qd[k] += (cl(tg, -4, 4) - P_.qd[k]) * 0.25 * sat(Math.abs(Jp[k]) / (m.lev[j] + 1e-6));
        });
        P_.touch = 1;
        P_.cv = bc.v;
        P_.via = true;
        P_.lastT = tnow;
        if (P_.hitT === null) {
          P_.hitT = tnow;
          nHit++;
        }
      }
      r.touch = 1;
      r.cv = bc.v;
      r.lastT = tnow;
      if (r.hitT === null) {
        r.hitT = tnow;
        nHit++;
      }
      if (first === null) first = tnow;
      last = tnow;
    }
  };
  const hz = 240,
    dt = 1 / hz,
    every = 8,
    wind3 = [wd[0] * C.wind, 0, wd[2] * C.wind];
  const record = (f) => {
    keyRods(tree, bake, f);
    sprays.key(bake, f);
    for (const b of groups)
      if (b.state === 0) {
        b.p = bodyPos(b);
        b.q = bodyRot(b);
      }
    fall.record(bake, f);
  };
  record(0);
  const nSteps = Math.round((tEnd - tStart) * hz);
  let changed = false;
  const struck = (r) => {
    while (r.parent) r = r.parent;
    return r.hitT !== null || (r.wake != null && tnow >= r.wake);
  };
  for (let s = 1; s <= nSteps; s++) {
    const t = (tnow = tStart + s * dt);
    caps = body.at(t);
    const late = ss(tEnd - 1.0, tEnd - 0.1, t) * 0.8;
    for (const r of tree.rods) r.zAdd = late;
    tree.step(dt, null, hook);
    if (g && g.main.hitT !== null && g.main.cv) {
      const M = g.main,
        held = t - M.hitT;
      if (!M.vh) {
        M.vh = flat(M.cv);
        if (C.view) {
          const vw = flat(C.view),
            x = ma(M.vh, vw, -dot(M.vh, vw));
          if (len(x) > 0.3) M.vh = nrm(x);
          if (off) {
            const o = ma(side, vw, -dot(side, vw));
            if (len(o) > 0.2) M.vh = nrm(add(mul(M.vh, 0.45), nrm(o)));
          }
        }
      }
      if (held < (C.snag ?? 0.36)) {
        const j = M.n,
          sp = (C.pull ?? 2.6) * M.L;
        M.md.forEach((m, k) => {
          if (k === 1) return;
          const l2 = dot(m.D[j], m.D[j]) || 1e-4,
            tg = (dot(m.D[j], M.vh) * sp) / l2;
          M.qd[k] += (tg - M.qd[k]) * 0.3;
        });
      } else M.free = true;
    }
    for (const r of culms) {
      let t0 = r.hitT,
        g = 1;
      if (t0 === null) {
        if (r.wake == null) continue;
        t0 = r.wake;
        g = 0.5;
      } else if (!r.woke) {
        r.woke = true;
        r.vh = r.cv;
        for (const o of culms)
          if (o !== r && o.hitT === null && o.wake == null) {
            const d = len(sub(o.P0[0], r.P0[0]));
            if (d < 0.3 * th) {
              o.wake = t + 0.06 + d * 0.4;
              o.vh = r.cv;
            }
          }
      }
      const held = t - t0;
      if (held < 0 || held > 0.16) continue;
      const m = r.md[0],
        j = r.n,
        vh = off ? nrm(add(flat(r.vh), mul(r.side, 0.8))) : flat(r.vh),
        l2 = dot(m.D[j], m.D[j]) || 1e-4,
        tg = cl((dot(m.D[j], vh) * (C.grassPull ?? 2.2) * g * r.L) / l2, -8, 8);
      r.qd[0] += (tg - r.qd[0]) * 0.15;
    }
    sprays.step(dt);
    for (const r of tree.rods) {
      if (!struck(r)) continue;
      let v = r.V[r.n];
      const sp = len(v);
      if (sp > 2.5) v = mul(v, 2.5 / sp);
      const dsp = len(sub(r.P[r.n], r.P_rest[r.n]));
      peak = Math.max(peak, dsp);
      r.pk = Math.max(r.pk || 0, dsp);
      const a = len(r.Acc[r.n]);
      if (r.rime > 0 && r.touch && a > 25 / th && sp > 0.5 && R() < dt * 8) {
        r.rime -= 0.5;
        if (r.grass || R() < 0.4)
          fall.puff(0, t, r.P[r.n - (R() < 0.5 ? 0 : 1)], mul(v, 0.3), 0.0002 * C.load, 1.0, 0.12, { r: 0.02 });
      }
    }
    for (const b of groups) {
      if (b.state !== 0) continue;
      const r = b.rod;
      if (!struck(r)) continue;
      const a = len(r.Acc[b.j]),
        stress = SNOW.rho * b.pc.h * a;
      if (b.str > (r.grass ? 1.8 : 1.6) && !r.touch) continue;
      if (
        (stress > SNOW.coh * (r.grass ? 0.3 : 0.5) * b.str && R() < dt * 8) ||
        (r.touch && len(r.cv) > 0.4 && R() < dt * 10) ||
        (!r.grass && (r.pk || 0) > 0.1 * b.str && R() < dt * 4) ||
        (r.grass && (r.pk || 0) > 0.12 * b.str && R() < dt * 6)
      ) {
        const p = bodyPos(b);
        b.p = p;
        b.q = bodyRot(b);
        let v = r.V[b.j];
        const sp = len(v);
        if (sp > 0.9) v = mul(v, 0.9 / sp);
        fall.release(b, t, add(v, R.v(0.1)), R.v(6));
        fall.puff(2, t, p, v, b.m * 0.3, 2, 0.12, { r: b.rad });
        b.m *= 0.7;
        b.m0 = b.m;
        b.s0 = 0.9;
        b.load.on = 0;
        changed = true;
        if (r.grass) r.md[0].q0 = 0;
      }
    }
    if (changed && s % 4 === 0) {
      tree.refreshLoads();
      changed = false;
    }
    fall.step(t, dt, wind3);
    if (s % every === 0) record(s / every);
  }
  const air = runAir(fall, { H, wd, C, sc: (C.airScale ?? 0.5) * sc, gust: () => 1, tStart, tEnd, seed: C.seed ?? 2 });
  const stats = {
    form: 'brush',
    rods: tree.rods.length,
    touched: nHit,
    first: first === null ? null : +first.toFixed(2),
    last: last === null ? null : +last.toFixed(2),
    peakM: +peak.toFixed(2),
    fGrass: +culms
      .map((r) => r.md[0].w / 6.283)
      .sort((a, b) => a - b)
      .at(culms.length >> 1)
      .toFixed(2),
    fWhip: g ? +g.main.f0.toFixed(2) : 0,
    whipHit: g ? g.main.hitT !== null || g.limbs.some((l) => l.hitT !== null) : false,
    whipM: g ? +(g.main.pk || 0).toFixed(2) : 0,
    pieces: groups.length,
    ...fall.stats,
    mass: +fall.stats.mass.toFixed(3),
    air: +fall.stats.air.toFixed(3),
    parcels: air.parts.length,
    tris: (wood.ni + snow.ni) / 3,
    at: pos.map((v) => +v.toFixed(2)),
  };
  const c0 = at(0, C.reach);
  return finishEvent(
    'brush',
    {
      ...C,
      airScale: C.airScale ?? 0.5,
      veil: C.veil ?? 0.04,
      streak: 1,
      scatter: 0.4,
      grainGain: 1.4,
      shutter: 1.0,
      soft: 1,
      glint: 0.5,
      snowForm: 0.6,
      minPx: 0.45 + 0.2 * (th - 1),
      grassGain: C.grassGain ?? 1.1,
    },
    bake.finish(),
    wood,
    snow,
    fall,
    air,
    stats,
    { focus: [c0[0], c0[1] + 0.56 * C.height * sc, c0[2]], tStart, tEnd },
  );
}
