import {
  G,
  qfrom,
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
  QI,
  qmul,
  qconj,
  qrot,
  qax,
  qnorm,
  qvec,
  UP,
} from './util.js';
import { Tree, Rod, MAT } from './rod.js';
import { walk, taper, twigs, bowShape } from './grow.js';
import { SNOW, emitPiece } from './snow.js';
import { clod } from './cushion.js';
import { Mesh, K, tube, blade } from './mesh.js';
import { Bake } from './bake.js';
import { AirSim } from './air.js';
import { FALL } from './fall.js';
import { rigRods, keyRods, meshRod, meshTwig, Sprays, bind } from './wood.js';
import { track } from './brush.js';
import { buildShrub } from './shrub.js';

export const ARCH = {
  cause: 'touch',
  pre: 0.3,
  dur: 3.0,
  length: 2.1,
  depth: 0.088,
  width: 0.075,
  clumps: 4,
  sag: 0.55,
  keep: 0.2,
  zeta: 0.11,
  crack: 3.6,
  delay: 0.06,
  wind: 0.5,
  life: 0.6,
  drift: 1.0,
  gust: 6,
  quality: 1,
};

const STRAW = [
  [0.42, 0.33, 0.21],
  [0.5, 0.41, 0.27],
  [0.36, 0.29, 0.2],
];

function archLine(R, root, dir, L, n, a0, a1) {
  const P = [root.slice()],
    side = [-dir[2], 0, dir[0]];
  let p = root,
    w = 0;
  const kinks = [
    [R.r(0.22, 0.32), R.r(0.1, 0.18)],
    [R.r(0.5, 0.62), R.r(0.08, 0.16)],
    [R.r(0.78, 0.88), R.r(-0.06, 0.08)],
  ];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    let f = 0.3 * u + 0.42 * ss(0.15, 0.9, u);
    for (const [c, a] of kinks) f += a * ss(c - 0.04, c + 0.04, u);
    const a = a0 + (a1 - a0) * f + R.g(0.035);
    w = w * 0.7 + R.g(0.06);
    const d = nrm(add(add(mul(dir, Math.sin(a)), [0, Math.cos(a), 0]), mul(side, w)));
    p = ma(p, d, L / n);
    P.push(p);
  }
  return P;
}

export function buildArch(cfg, env) {
  if (cfg.plant !== 'arch' && cfg.cause !== 'gust' && !cfg.reach && (env.body || cfg.tip || cfg.pos))
    return buildShrub(cfg, env);
  const C = { ...ARCH, ...cfg },
    sc = C.scale || 1,
    seed = C.seed ?? 1,
    H = env.ground,
    Q = cl(C.quality, 0.3, 1.5);
  const touch = C.cause !== 'gust';
  const tStart = -(touch ? C.pre : Math.max(C.pre, 1.0)),
    tEnd = C.dur;
  const dir = flat(C.dir || [1, 0, 0]),
    side = [-dir[2], 0, dir[0]];
  const away = flat(C.away || side);
  const wd = C.windDir ? flat(C.windDir) : flat(env.wind || [0.8, 0, 0.6]);
  let L = C.length * sc;
  const n = 14;
  const body = touch && env.body ? track(env, tStart, Math.min(tEnd, 1.6)) : null;
  let K0 = C.tip ? C.tip.slice() : null,
    travel = C.travel ? flat(C.travel) : dir,
    pad = 0.025 * sc,
    gate = -1;
  if (touch && body && !K0) {
    const caps = body.at(0),
      ch = caps.find((c) => c.name === 'chest') || caps.find((c) => c.kind === 'body') || caps[0];
    if (ch) {
      let back = 0;
      if (C.view) {
        const vw = flat(C.view),
          al = dot(vw, travel),
          ac = Math.max(0.3, Math.abs(dot(vw, away)));
        back = cl(((al * Math.sign(dot(vw, away))) / ac) * ch.ra * 1.2, -0.03, 0.12);
      }
      const m = ma(mix(ch.a, ch.b, 0.1), travel, -back - (C.grip || 0)),
        rc = lerp(ch.ra, ch.rb, 0.1);
      let head = 0;
      for (let t = -0.5; t <= 0.1; t += 0.05)
        for (const c of env.body(t) || []) {
          if (c.kind !== 'head' && c.name !== 'neck') continue;
          for (const q of [c.a, c.b]) {
            const d = sub(q, m);
            if (Math.abs(dot(d, travel)) < 0.12) head = Math.max(head, dot(d, away) + c.ra + (c.coat || 0));
          }
        }
      const out = cl(head + 0.01, rc * 0.7, rc);
      pad = 0.04;
      K0 = add(ma(m, away, out), [0, rc * 0.4, 0]);
      gate = 0;
    }
  }
  const jc = n;
  let root = C.pos ? [C.pos[0], H(C.pos[0], C.pos[2]), C.pos[2]] : ma(K0, dir, -(C.reach ?? 0.62 * L));
  root[1] = H(root[0], root[2]);
  let tipH = K0 ? K0[1] - root[1] : 0.3 * sc;
  const sprung = !!(C.reach && K0);
  let bow = null;
  if (sprung) {
    bow = bowShape(C.reach, cl(tipH, -0.3, 1.2), n, { lean: C.lean, base: C.base });
    L = bow.L;
  }
  const u1 = C.u1 ?? (sprung ? cl(1 - 0.55 / L, 0.55, 0.8) : touch ? 0.72 : 0.88),
    u0 = C.u0 ?? (sprung ? Math.max(0.18, u1 - (1.0 * sc) / L) : 0.32),
    lumps = [];
  {
    const Rl = rng(seed * 7 + 11),
      span = (u1 - u0) * L,
      w = Array.from({ length: C.clumps }, (_, i) => Rl.r(0.55, 1.7) * (1.2 - (0.5 * i) / C.clumps)),
      g = w.map(() => Rl.r(0.3, 0.5));
    const tot = w.reduce((a, b) => a + b) + g.slice(1).reduce((a, b) => a + b);
    let x = 0;
    for (let i = 0; i < w.length; i++) {
      if (i) x += g[i];
      const a = u0 + (x / tot) * (u1 - u0);
      x += w[i];
      const b = u0 + (x / tot) * (u1 - u0);
      const k =
        (C.load ?? 1) *
        Rl.r(0.75, 1.25) *
        (1 - 0.3 * ss(0.6, 1, i / w.length)) *
        cl(((b - a) * L) / (0.2 * sc), 0.6, 1.1);
      lumps.push({
        a,
        b,
        k,
        h: C.depth * sc * k * Rl.r(0.85, 1.15),
        w: C.width * sc * k * Rl.r(0.85, 1.2),
        peak: Rl.r(0.3, 0.7),
      });
    }
  }
  const lumpMass = (q) => SNOW.rho * 1.3 * q.w * q.h * (q.b - q.a) * L;
  const grow = (root, r0, a1) => {
    const R = rng(seed * 31 + 7),
      tree = new Tree();
    let P;
    if (sprung) {
      P = [root.slice()];
      let p = root,
        w = 0;
      const kn = [0, 0, 0.12, -0.08, 0, 0.1, 0, -0.1, 0.06, 0, -0.12, 0.08, 0, 0];
      for (let i = 0; i < n; i++) {
        w = w * 0.7 + R.g(0.07);
        const a = bow.ang[i] + kn[i];
        p = ma(p, nrm(add(add(mul(dir, Math.sin(a)), [0, Math.cos(a), 0]), mul(side, w))), L / n);
        P.push(p);
      }
    } else P = archLine(R, root, dir, L, n, 0.15, a1);
    const main = tree.add(
      new Rod(P, taper(n, r0, r0 * 0.22, 0.9), MAT.birch, {
        massK: 1.15,
        areaK: 2,
        axis: nrm(cross(dir, [0, -1, 0])),
        zeta: sprung ? (cfg.zeta ?? 0.4) : C.zeta,
        keep: C.keep,
        maxBend: 2.0,
        drag: sprung ? 0.45 : 0.12,
        bend: sprung ? bow.bend : null,
        gain: sprung ? (C.gain ?? 1.8) : 1,
      }),
    );
    main.level = 0;
    main.seed = R();
    const limbs = [],
      tw = [];
    const nl = 8,
      outS = dot(side, away) >= 0 ? 1 : -1;
    const outward = (T) => {
      let o = nrm(cross(side, T));
      return dot(o, add(UP, mul(dir, 0.8))) < 0 ? mul(o, -1) : o;
    };
    if (sprung) {
      const plan = lumps.map((q, i) => ({ u: lerp(q.a, q.b, 0.35), fork: i }));
      plan.push(
        { u: Math.max(0.3, u0 - 0.08 - R() * 0.05), fork: -1 },
        { u: Math.min(0.88, u1 + 0.07), fork: -1 },
        { u: lerp(u0, u1, 0.55), fork: -1, small: 1 },
      );
      const longS = R() < 0.5 ? 1 : -1;
      plan.forEach((pl, i) => {
        const u = pl.u,
          j = cl(Math.floor(u * n), 1, n - 2),
          T = nrm(sub(P[j + 1], P[j - 1])),
          O = nrm(cross(side, T));
        const az = i * 2.4 + R.g(0.4),
          rad_ = nrm(add(mul(O, Math.cos(az) * (C.spread ?? 0.8)), mul(side, Math.sin(az) + 0.3 * outS)));
        const ang = R.r(0.55, 0.85),
          d = nrm(add(mul(T, Math.cos(ang)), mul(rad_, Math.sin(ang))));
        const Lb =
            R.r(0.3, 0.46) * sc * (1.25 - 0.6 * u) * (pl.small ? 0.6 : 1) * (Math.sin(az) * longS > 0 ? 1.2 : 0.85),
          m = 6;
        const Qp = walk(R, spline(P, u * n), d, Lb, m, {
          kink: 0.3,
          every: 2,
          wander: 0.03,
          up: 0.9,
          droop: 0.9,
          pull: T,
          pullK: 0.7,
        });
        const c = tree.add(
          new Rod(Qp, taper(m, Math.max(0.0026 * sc, main.rad[j] * 0.55), 0.0014 * sc, 0.9), MAT.birch, {
            massK: 1.2,
            areaK: 3,
            nA: 1,
            maxBend: 1.0,
            zeta: 0.16,
            keep: 0,
          }),
          main,
          j,
        );
        c.level = 1;
        c.seed = R();
        c.low = false;
        c.fork = pl.fork;
        c.fu = u;
        limbs.push(c);
        const nt = Math.max(2, Math.round((pl.small ? 2 : 3 + (i % 2)) * Q)),
          curtain = i % 3 === 1;
        for (let k = 0; k < nt; k++) {
          const jj = cl(2 + Math.floor(((k + R()) / nt) * (m - 2)), 1, m - 1),
            TT = nrm(sub(Qp[jj + 1], Qp[jj - 1]));
          twigs(
            R,
            tw,
            c,
            jj,
            Qp[jj],
            nrm(add(add(TT, R.v(0.55)), [0, curtain ? -0.3 : 0.15, 0])),
            cl(Lb * R.r(0.4, 0.7), 0.1, 0.3),
            0.0026 * sc,
            0,
            { droop: curtain ? 2.2 : 1.1, up: curtain ? 0 : 0.4, zig: 1, max: Q > 0.6 ? 1 : 0 },
          );
        }
        twigs(R, tw, c, m, Qp[m], nrm(sub(Qp[m], Qp[m - 1])), R.r(0.14, 0.24) * sc, 0.0021 * sc, 0, {
          droop: 1.6,
          zig: 1,
          max: 1,
        });
      });
      for (let j = 4; j < n - 1; j++) {
        if (R() < 0.45) continue;
        const T = nrm(sub(P[j + 1], P[j - 1])),
          s = (j % 2 ? 1 : -0.7) * outS,
          spur = R() < 0.4;
        twigs(
          R,
          tw,
          main,
          j,
          P[j],
          nrm(add(add(T, mul(side, s * 0.8)), R.v(0.4))),
          (spur ? R.r(0.04, 0.07) : R.r(0.12, 0.24)) * sc,
          0.0025 * sc,
          spur ? 1 : 0,
          { droop: 1.0, up: 0.4, zig: 1, max: 1 },
        );
      }
    }
    for (let i = 0; i < (sprung ? 0 : nl); i++) {
      const low = i < 3;
      const lq = !low && lumps[i - 3],
        u = low
          ? [0.16, 0.27, 0.4][i] + R.r(-0.03, 0.03)
          : lq
            ? lerp(lq.a, lq.b, 0.35)
            : Math.max(0.8, 0.45 + (0.4 * (i - 3 + R.r(0.15, 0.85))) / 5),
        j = cl(lq ? Math.floor(u * n) : Math.round(u * n), 2, n - 2),
        T = nrm(sub(P[j + 1], P[j - 1])),
        O = outward(T);
      const s = (i % 3 === 1 ? -0.5 : 1) * outS;
      let d, Lb;
      if (low) {
        d = nrm(
          add(
            add(mul(T, 0.6), mul(O, i === 1 ? -0.5 : 1)),
            add(mul(side, s * R.r(0.4, 0.8)), [0, i === 1 ? 0.6 : 0.2, 0]),
          ),
        );
        Lb = L * R.r(0.17, 0.25);
      } else if (lq) {
        d = nrm(add(add(mul(T, 0.9), mul(side, s * R.r(0.6, 0.9))), [0, -T[1] * 0.7 - R.r(0.1, 0.3), 0]));
        Lb = L * R.r(0.2, 0.3) * (1.25 - 0.8 * u);
      } else {
        d = nrm(
          add(add(mul(T, 0.8), mul(side, s * R.r(0.4, 0.8))), [0, -Math.max(0, T[1]) * 0.8 + R.r(-0.35, -0.05), 0]),
        );
        Lb = L * R.r(0.2, 0.3) * (1.25 - 0.8 * u);
      }
      if (s * outS < 0) Lb *= 0.7;
      const m = 5;
      const Qp = walk(
        R,
        lq ? spline(P, u * n) : P[j],
        d,
        Lb,
        m,
        low
          ? { kink: 0.24, every: 2, wander: 0.03, up: 0.8, droop: 0.9, pull: T, pullK: 0.3 }
          : { kink: 0.22, every: 2, wander: 0.03, up: 0, droop: 1.4, pull: T, pullK: 0.7 },
      );
      const c = tree.add(
        new Rod(Qp, taper(m, main.rad[j] * (low ? 0.62 : 0.6), 0.0018 * sc, 0.9), MAT.birch, {
          massK: 1.3,
          areaK: 3,
          nA: 1,
          maxBend: 1.0,
          zeta: C.zeta + 0.03,
          keep: C.keep,
        }),
        main,
        j,
      );
      c.level = 1;
      c.seed = R();
      c.low = low;
      c.fork = lq ? i - 3 : -1;
      c.fu = u;
      limbs.push(c);
      const nt = Math.max(2, Math.round((low ? 3 : 3) * Q));
      for (let k = 0; k < nt; k++) {
        const jj = cl(1 + Math.floor(((k + R()) / nt) * (m - 0.5)), 1, m - 1),
          TT = nrm(sub(Qp[jj + 1], Qp[jj - 1]));
        twigs(
          R,
          tw,
          c,
          jj,
          Qp[jj],
          nrm(add(add(TT, R.v(0.55)), [0, low ? -0.1 : -0.5, 0])),
          cl(Lb * R.r(0.35, 0.55), 0.12, 0.4),
          0.003 * sc,
          0,
          { droop: low ? 1.8 : 1.6, zig: 1, max: Q > 0.6 ? (!low && k % 3 === 1 ? 2 : 1) : 0 },
        );
      }
      twigs(R, tw, c, m, Qp[m], nrm(sub(Qp[m], Qp[m - 1])), 0.2 * sc, 0.0024 * sc, 0, { droop: 1.8, zig: 1, max: 1 });
    }
    for (let j = 4; j < (sprung ? 0 : n - 2); j += 1) {
      if (j % 2 && R() < 0.5) continue;
      const T = nrm(sub(P[j + 1], P[j - 1])),
        s = (R() < 0.7 ? 1 : -0.4) * outS;
      twigs(
        R,
        tw,
        main,
        j,
        P[j],
        nrm(add(add(T, mul(side, s * 0.8)), [0, R.r(-0.4, 0.2), 0])),
        R.r(0.14, 0.28) * sc,
        0.0028 * sc,
        0,
        { droop: 1.8, zig: 1, max: 1 },
      );
    }
    const Tt = nrm(sub(P[n], P[n - 1]));
    for (let k = 0; k < 3; k++)
      twigs(
        R,
        tw,
        main,
        n - 1,
        P[n - 1],
        nrm(add(add(mul(Tt, 0.5), mul(away, 0.8)), R.v(0.25))),
        R.r(0.08, 0.13) * sc,
        0.0024 * sc,
        1,
        { droop: 1.2, max: 1 },
      );
    for (const t of tw) t.rod.m[t.j] += MAT.birch.rho * Math.PI * ((t.r0 + t.r1) / 2) ** 2 * t.L;
    lumps.forEach((q, i) =>
      main.loads.push({ j: cl(Math.round(((q.a + q.b) / 2) * n), 1, n), m: lumpMass(q), on: 1, i }),
    );
    return { tree, main, limbs, tw };
  };
  let r0 = 0.0055 * L,
    a1 = 2.0,
    B;
  const solve = (root, r0, a1) => {
    const b = grow(root, r0, a1);
    b.tree.gather();
    b.main.prestress();
    b.s = b.main.settle(40, 2.0);
    b.h = b.main.P[jc][1] - root[1];
    return b;
  };
  if (sprung) {
    r0 = 0.003 * L;
    for (let it = 0; it < 3; it++) {
      B = grow(root, r0, a1);
      B.tree.settle({ keep: C.keep });
      const e = sub(K0, B.main.P[jc]);
      if (it === 2) break;
      root = [root[0] + e[0], 0, root[2] + e[2]];
      root[1] = H(root[0], root[2]);
      tipH = K0[1] - root[1];
      bow = bowShape(C.reach, cl(tipH, -0.3, 1.2), n, { lean: C.lean, base: C.base });
      L = bow.L;
    }
  } else {
    for (let it = 0; it < 12; it++) {
      B = solve(root, r0, a1);
      const es = B.s / C.sag,
        eh = (B.h - tipH) / L;
      if (Math.abs(es - 1) < 0.12 && Math.abs(eh) < 0.02) break;
      r0 *= cl(Math.pow(Math.max(es, 0.1), 0.25), 0.75, 1.3);
      a1 = cl(a1 + eh * 2.2, 1.2, 3.8);
    }
    const full = (root) => {
      const b = grow(root, r0, a1);
      b.tree.settle({ keep: C.keep });
      return b;
    };
    B = full(root);
    if (K0)
      for (let it = 0; it < 3; it++) {
        const e = sub(K0, B.main.P[jc]);
        root = [root[0] + e[0], 0, root[2] + e[2]];
        root[1] = H(root[0], root[2]);
        if (Math.abs(e[1]) > 0.03 && it < 2) a1 = cl(a1 - (e[1] / L) * 2.0, 1.2, 3.9);
        B = full(root);
      }
  }
  const { tree, main, limbs, tw } = B,
    R = rng(seed * 17 + 3);
  const loaded = tree.rods.map((r) => r.P.map((p) => p.slice())),
    loadedQ = tree.rods.map((r) => r.Q.slice());
  const P = loaded[0];
  const culms = [];
  if (!touch) {
    const across = [-wd[2], 0, wd[0]],
      nc = Math.round(18 * Q);
    for (let i = 0; i < nc; i++) {
      const c = ma(ma(ma(root, wd, -R.r(-0.3, 0.5) * sc), across, R.g(0.15) * sc), away, -0.3),
        p0 = [c[0], H(c[0], c[2]) - 0.02, c[2]];
      const Lc = R.r(0.3, 0.55) * Math.max(0.8, sc),
        od = nrm([R.g(), 0, R.g() + 1e-3]);
      const Pc = walk(R, p0, nrm([od[0] * 0.25, 1, od[2] * 0.25]), Lc, 5, {
        kink: 0.04,
        wander: 0.02,
        droop: R.r(0.3, 1.2),
        pull: od,
        pullK: 0.3,
      });
      const rc = R.r(0.0016, 0.0022) * Math.max(1, sc);
      const r = tree.add(
        new Rod(Pc, taper(5, rc, rc * 0.5), MAT.grass, {
          massK: 1.2,
          nA: 1,
          width: 0.012,
          axis: nrm(cross(wd, [0, -1, 0])),
          zeta: 0.12,
        }),
      );
      r.level = 0;
      r.grass = true;
      r.col = R.pick(STRAW);
      r.od = od;
      culms.push(r);
    }
    for (const r of culms) {
      r.own = Float64Array.from(r.m);
      r.prestress();
      r.reduce({ zeta: 0.12, nA: 1 });
      r.prev = r.P.map((p) => p.slice());
      r.V = r.P.map(() => [0, 0, 0]);
      r.Acc = r.P.map(() => [0, 0, 0]);
    }
  }
  const bake = new Bake(tStart, tEnd, 30),
    wood = new Mesh(),
    snow = new Mesh();
  rigRods(tree, bake);
  const sprays = new Sprays(tw, bake, R);
  const bodies = [];
  const mk = (pc, rod, j, state = 0) => {
    const b = {
      pc,
      rod,
      j,
      bone: bake.bone([0, 0, 0]),
      state,
      p: pc.c.slice(),
      q: QI,
      v: [0, 0, 0],
      w: [0, 0, 0],
      s: 1,
      m: pc.m,
      m0: pc.m,
      qi: qconj(loadedQ[rod.id][j]),
      loads: [],
    };
    b.rel = qrot(b.qi, sub(pc.c, loaded[rod.id][j]));
    b.rad = Math.cbrt(pc.vol * 0.24);
    emitPiece(snow, pc, b.bone.i);
    bodies.push(b);
    return b;
  };
  const view_ = C.view ? flat(C.view) : side;
  const cush = lumps.map((q, i) => {
    const fk = limbs.find((c) => c.fork === i),
      fu = fk ? sat((fk.fu - q.a) / (q.b - q.a)) : q.peak;
    const Lc = (q.b - q.a) * L,
      j0 = cl(Math.round(((q.a + q.b) / 2) * n), 1, n);
    const frameAt = (u) => {
      const s = lerp(q.a, q.b, u) * n,
        p = spline(P, s),
        T = nrm(sub(spline(P, Math.min(n, s + 0.5)), spline(P, Math.max(0, s - 0.5))));
      const X = nrm(ma(side, T, -dot(side, T)));
      let U = nrm(cross(X, T));
      if (dot(U, add(UP, mul(dir, 0.8))) < 0) U = mul(U, -1);
      return { p, T, X, U: nrm(mix(U, UP, 0.4 * sat(1 - Math.abs(T[1]) * 1.1))) };
    };
    const F0 = frameAt(0.5),
      c0 = ma(F0.p, F0.U, q.h * 0.4);
    const b = {
      pc: { c: c0, T: F0.T, X: F0.X, U: F0.U, idx: i, h: q.h, w: q.w, len: Lc, vol: 0 },
      rod: main,
      j: j0,
      state: 0,
      p: c0.slice(),
      q: QI,
      v: [0, 0, 0],
      w: [0, 0, 0],
      s: 1,
      m: lumpMass(q),
      m0: lumpMass(q),
      qi: qconj(loadedQ[0][j0]),
      loads: [main.loads[i]],
      kids: [],
      group: true,
    };
    b.rel = qrot(b.qi, sub(c0, P[j0]));
    b.rad = Math.cbrt((b.m / SNOW.rho) * 0.24);
    bodies.push(b);
    const part = (c, ax, size, o, host, big = false) => {
      const ch = clod(R, c, ax, size, {
        nu: Math.round((big ? 18 : 10) * (0.6 + 0.4 * Math.min(1, Q))),
        nv: big ? 12 : 7,
        lobes: big ? 5 : 2,
        ...o,
      });
      const k = mk(ch, main, j0, -1);
      k.off = sub(c, host ? host.pc.c : c0);
      k.host = host || b;
      k.big = big;
      k.share = ch.vol;
      if (host) (host.sats ||= []).push(k);
      else b.kids.push(k);
      return k;
    };
    const nh = Lc > 0.13 * sc ? 2 : 1;
    for (let k = 0; k < nh; k++) {
      const u = nh === 1 ? 0.5 : (k + 0.5 + R.g(0.1)) / nh,
        f = frameAt(u),
        sw = 0.8 + 0.35 * Math.exp(-(((u - fu) / 0.35) ** 2)) * (k ? 0.8 : 1.1);
      const hh = q.h * 0.66 * sw * R.r(0.92, 1.1),
        hl = cl((Lc / nh) * R.r(0.58, 0.7), hh * 1.2, hh * 1.65),
        hw = cl(q.w * 0.85 * sw * R.r(0.9, 1.1), hh * 1.0, hh * 1.35);
      const c = ma(ma(f.p, f.U, hh * 0.6), f.X, R.g(0.1) * hw);
      const heavy = part(
        c,
        add(f.T, R.v(0.12)),
        [hl, hh, hw],
        { U: f.U, flat: 0.6, cuts: 2, occ: 0.12, torn: 0.15 },
        null,
        true,
      );
      const ns = Math.round(R.r(2, 3.4) * Math.min(1.2, Q));
      for (let m = 0; m < ns; m++) {
        const z = hh * R.r(0.3, 0.5),
          a = (m / Math.max(1, ns - 1) - 0.5) * 1.8 + R.g(0.2),
          sd = m % 2 ? -1 : 1;
        const o = add(add(mul(f.T, a * hl * 0.85), mul(f.X, sd * hw * R.r(0.35, 0.6))), mul(f.U, -hh * R.r(0.05, 0.3)));
        part(add(c, o), R.dir(), [z * R.r(1.2, 1.6), z * R.r(0.8, 1), z], { cuts: 2, torn: 0.6, occ: 0.1 }, heavy);
      }
    }
    if (fk) {
      const Qf = loaded[fk.id],
        Tf = nrm(sub(Qf[2], Qf[0]));
      if (Math.abs(Tf[1]) < 0.6) {
        const s = cl(((0.06 * sc) / fk.L) * fk.n, 0.5, 3),
          z = 0.55 * q.h;
        part(add(spline(Qf, s), [0, z * 0.5, 0]), nrm([Tf[0], Tf[1] * 0.5, Tf[2]]), [z * 1.5, z * 0.8, z * 1.05], {
          flat: 0.6,
          cuts: 1,
          occ: 0.12,
        });
      }
    }
    {
      const e = R() < 0.5 ? -0.1 : 1.1,
        f = frameAt(e),
        z = q.h * 0.34;
      if (Math.abs(f.T[1]) < 0.5 && R() < 0.6)
        part(ma(f.p, f.U, z * 0.5), f.T, [z * 1.6, z * 0.8, z * 1.1], { U: f.U, flat: 0.6, cuts: 1 });
    }
    let tot = 0;
    for (const k of b.kids) {
      for (const m of k.sats || []) k.share += m.share;
      tot += k.share;
    }
    for (const k of b.kids) {
      for (const m of k.sats || []) m.share /= k.share;
      k.share /= tot;
    }
    return b;
  });
  const rot = (b) => qmul(b.rod.Q[b.j], b.qi),
    at = (b) => add(b.rod.P[b.j], qrot(b.rod.Q[b.j], b.rel));
  for (const r of [main, ...limbs])
    meshRod(wood, R, r, {
      sc,
      bury: !r.parent,
      white: r.parent ? 0.4 : 0.85,
      wk: 0.6,
      girth: r.parent ? 1.5 : 1.7,
      detail: 1,
      snowy: (u) => (!r.parent && u > u0 * n - 0.5 && u < u1 * n + 1 ? 0.7 : 0.2),
    });
  for (const t of tw) meshTwig(wood, R, t, t.spray.bone.i, { buds: 0.3, beads: Q > 0.6 ? 1 : 0, catkins: 0.08 });
  for (const r of culms) {
    const rings = [];
    for (let i = 0; i <= 10; i++) {
      const f = i / 10;
      rings.push({
        p: spline(r.P0, i / 2),
        r: lerp(r.rad[0], r.rad[5], f),
        ...bind(r, i / 2),
        s: f,
        c: r.col,
        e: 0.5 + 0.5 * f,
      });
    }
    tube(wood, rings, 3, K.SEED);
    for (let k = 0; k < 3; k++) {
      const az = R() * 6.283,
        o = [Math.cos(az), 0, Math.sin(az)],
        Lb = r.L * R.r(0.5, 0.85),
        w = R.r(0.004, 0.006);
      const Qb = walk(R, r.P0[0], nrm([o[0] * 0.4, 1, o[2] * 0.4]), Lb, 6, {
        kink: 0.05,
        wander: 0.03,
        droop: R.r(1, 2.6),
        pull: o,
        pullK: 0.8,
      });
      blade(
        wood,
        Qb.map((p, i) => {
          const f = i / 6;
          return {
            p,
            r: w * (1 - f * f * 0.9),
            ...bind(r, Math.min(5, (f * Lb) / r.h[0])),
            s: f,
            c: r.col,
            e: 0.5 + 0.5 * f,
          };
        }),
        nrm(add(cross(o, UP), [0, R.g(0.5), 0])),
      );
    }
  }
  const emits = [],
    stirs = [],
    marks = [];
  const emit = (kind, t, p, v, d, mass, life) => emits.push({ kind, t, p, v, d, mass, life });
  const amt = C.drift * Q;
  const cnt = (x) => Math.floor(x * amt + R());
  const stream = (t, p, v, mass, nG, nF, spread = 0.08) => {
    const g = cnt(nG),
      f = cnt(nF);
    for (let i = 0; i < g; i++)
      emit(
        0,
        t + R() * 0.03,
        add(p, R.v(0.012)),
        add(mul(v, R.r(0.75, 1)), R.v(spread)),
        cl(R.logn(0.0038, 0.25), 0.0026, 0.0049),
        (mass * 0.9) / Math.max(1, g),
        1.2,
      );
    for (let i = 0; i < f; i++)
      emit(
        1,
        t + R() * 0.05,
        add(p, R.v(0.02)),
        add(mul(v, R.r(0.4, 0.8)), R.v(spread)),
        cl(R.logn(0.00035, 0.3), 0.00018, 0.0007),
        (mass * 0.3) / Math.max(1, f),
        C.life * R.r(0.6, 1.1),
      );
  };
  const puff = (t, p, v, mass, nF, r, spread = 0.35, life = 1) => {
    const f = cnt(nF);
    for (let i = 0; i < f; i++)
      emit(
        1,
        t + R() * 0.04,
        add(p, R.v(r * 0.6)),
        add(v, R.v(spread)),
        cl(R.logn(0.0004, 0.3), 0.00022, 0.0008),
        mass / Math.max(1, f),
        C.life * life * R.r(0.7, 1.15),
      );
  };
  const crumbs = (t, p, v, mass, nC, r, spread = 0.25, size = 1) => {
    const g = cnt(nC);
    for (let i = 0; i < g; i++) {
      let w = add(mul(v, R.r(0.8, 1.05)), R.v(spread));
      w[1] = Math.min(w[1], 0.4);
      if (touch) {
        const f = dot(w, travel);
        if (f > 0) w = ma(w, travel, -f);
      }
      emit(
        0,
        t + R() * 0.04,
        add(p, R.v(r * 0.6)),
        w,
        cl(R.logn(0.011, 0.4) * size, 0.0065, 0.024),
        mass / Math.max(1, g),
        1.2,
      );
    }
  };
  const front = (t, p) => {
    const x = dot(sub(p, root), wd) / (C.gust * 0.5);
    const s = t - x;
    return ss(-0.8, -0.3, s) * (1 - ss(0.1, 0.9, s));
  };
  if (!touch) {
    const across = [-wd[2], 0, wd[0]];
    const lanes = Math.round(10 * Q);
    for (let i = 0; i < lanes; i++) {
      const o = ma(ma(ma(root, wd, -R.r(0.1, 0.6) * sc), across, (i / lanes - 0.5) * 0.6 * sc + R.g(0.05)), away, -0.3),
        t0 = -0.9 + R() * 0.5,
        sp = C.gust * R.r(0.4, 0.6),
        hh = R.r(0.1, 0.45);
      for (let k = 0; k < 18; k++) {
        const p = ma(o, wd, k * 0.04);
        p[1] = H(p[0], p[2]) + hh + R.g(0.03);
        const fine = k % 3 === 0;
        emit(
          fine ? 1 : 0,
          t0 + k * 0.03,
          p,
          add(mul(wd, sp), [0, R.r(0.3, 0.9), 0]),
          fine ? 0.0003 : k % 3 === 1 ? R.r(0.006, 0.009) : R.r(0.003, 0.0045),
          fine ? 6e-4 : 3e-5,
          fine ? 0.7 : 0.45,
        );
      }
    }
  }
  const hz = 240,
    dt = 1 / hz,
    every = 8;
  const q00 = Array.from(main.q);
  main.md.forEach((m, k) => {
    m.lim = k === 0 ? [Math.min(0, q00[0]) - 0.8, q00[0] + 0.5] : [q00[k] - 0.5, q00[k] + 0.5];
  });
  for (const r of culms) {
    r.md.forEach((m, k) => {
      m.lim = [-1.5, 1.5];
    });
    const m = r.md[0],
      q = 0.5 * 1.34 * 1.1 * C.gust * C.gust;
    let f = 0;
    for (let j = 1; j <= r.n; j++) f += dot(m.D[j], wd) * q * r.area[j];
    r.gk = cl((R.r(1.0, 1.5) * m.Ke) / Math.max(Math.abs(f), 1e-9), 0.2, 30);
  }
  let caps = [],
    tnow = 0,
    tHit = touch ? null : 0,
    hitJ = jc,
    hitV = [0, 0, 0],
    hitBy = touch ? null : 'gust';
  const hook = (r, dt) => {
    if (r !== main || !caps.length) return;
    for (let it = 0; it < 3; it++) {
      let best = 0,
        bj = 0,
        bn = null,
        bc = null;
      for (const c of caps) {
        if ((c.kind !== 'body' && c.kind !== 'tail') || c.name === 'neck') continue;
        if (tnow < Math.max(gate, C.earliest ?? -1) || (tHit !== null && tnow > tHit + 0.12)) continue;
        for (let j = n - 3; j <= n; j++) {
          const p = r.P[j],
            dx = p[0] - c.a[0],
            dy = p[1] - c.a[1],
            dz = p[2] - c.a[2],
            u = sat((dx * c.d[0] + dy * c.d[1] + dz * c.d[2]) / c.dd);
          const ex = dx - c.d[0] * u,
            ey = dy - c.d[1] * u,
            ez = dz - c.d[2] * u,
            rad = lerp(c.ra, c.rb, u) + pad;
          const d2 = ex * ex + ey * ey + ez * ez;
          if (d2 >= rad * rad) continue;
          const d = Math.sqrt(d2) || 1e-6;
          if (rad - d > best) {
            best = rad - d;
            bj = j;
            bn = [ex / d, ey / d, ez / d];
            bc = c;
          }
        }
      }
      if (!bc) break;
      const sp = len(bc.v);
      if (sp > 0.2) bn = nrm(ma(ma(bn, away, 0.6), bc.v, 0.4 / sp));
      let den = 1e-9;
      const J = r.md.map((m) => {
        const x = dot(m.D[bj], bn);
        den += (x * x) / m.K;
        return x;
      });
      const lam = Math.min(best, 0.03) / den;
      r.md.forEach((m, k) => {
        r.q[k] = cl(r.q[k] + cl((lam * J[k]) / m.K, -0.03, 0.03), m.lim[0], m.lim[1]);
        const tg = dot(m.D[bj], bc.v) / Math.max(1e-4, dot(m.D[bj], m.D[bj]));
        r.qd[k] += (cl(tg, -6, 6) - r.qd[k]) * 0.25 * sat(Math.abs(J[k]) / (m.lev[bj] + 1e-6));
      });
      r.apply();
      r.pose();
      if (tHit === null) {
        tHit = tnow;
        hitJ = bj;
        hitV = bc.v.slice();
        hitBy = bc.name || bc.kind;
      }
    }
  };
  let gk = 1;
  if (!touch) {
    const m = main.md[0],
      q = 0.5 * 1.34 * 1.1 * C.gust * C.gust;
    let f = 0;
    for (let j = 1; j <= n; j++) f += dot(m.D[j], wd) * q * (main.area[j] + main.ms[j] * 0.05);
    gk = Math.min(4, (0.25 * m.Ke) / Math.max(Math.abs(f), 1e-6));
  }
  const ext = touch
    ? null
    : (r, j, f) => {
        const g = front(tnow, r.P[0]);
        if (g <= 0) return;
        const U = C.gust * g * (1 + 0.2 * Math.sin(tnow * 9 + r.id)),
          q = 0.5 * 1.34 * 1.1 * U * U;
        const a = r.grass ? r.area[j] * (r.gk || 1) : gk * (r.area[j] + r.ms[j] * 0.05);
        f[0] += wd[0] * q * a;
        f[2] += wd[2] * q * a;
      };
  const offSide = (b) => {
    const X = b.pc.X;
    return dot(X, away) >= 0 ? X : mul(X, -1);
  };
  const plan = () => {
    const o = P[hitJ];
    let d0 = 1e9;
    for (const b of cush) d0 = Math.min(d0, len(sub(b.pc.c, o)));
    for (const b of cush) {
      const d = (len(sub(b.pc.c, o)) - d0) / sc;
      b.tGo =
        tHit +
        C.delay +
        d / C.crack +
        (d > 0 ? R.r(0, 0.04) : 0) +
        (touch && !sprung ? [0.22, 0.08, 0, 0][b.pc.idx] || 0 : 0);
      b.first = d <= 1e-6;
      b.str = cl(R.logn(1, 0.3), 0.6, 1.6);
    }
  };
  let planned = false;
  const keepOff = (v, lim = -0.2) => {
    if (!touch) return v;
    const vin = dot(v, away);
    if (vin < 0.05) v = ma(v, away, 0.05 - vin);
    const vt = dot(v, travel);
    if (vt > lim) v = ma(v, travel, lim - vt);
    return v;
  };
  const spin = (k, base = [0, 0, 0]) =>
    add(mul(base, 0.5), add(mul(view_, (R() < 0.5 ? -1 : 1) * R.r(4, 8) * k), R.v(2.2 * k)));
  const go = (b, t) => {
    b.state = 1;
    b.t = t;
    b.d = [0, 0, 0];
    b.sv = [0, 0, 0];
    b.roll = 0;
    b.p = at(b);
    b.q = rot(b);
    b.X = offSide(b);
    const near = touch && b.pc.idx >= cush.length - 2;
    b.hold = b.first ? 0.03 : near ? R.r(0.04, 0.07) : R.r(0.05, 0.1);
    b.base = b.p;
    b.q0 = b.q;
    b.sv = touch
      ? ma(ma(mul(travel, near ? -0.8 : ([-0.1, 0.1][b.pc.idx] ?? -0.35)), away, 0.4), UP, -0.3)
      : mul(b.X, 0.3);
    b.axis = nrm(cross(UP, b.X));
    b.acc = 0;
    b.tBreak = b.first ? R.r(0.02, 0.05) : R.r(0.04, 0.1);
    crumbs(t, b.p, b.sv, b.m * 0.03, 4, b.rad, 0.25);
    puff(t, b.p, mul(b.sv, 0.5), b.m * 0.01, 3, b.rad, 0.2);
  };
  const loose = (k, t, from, v, w, m) => {
    const off = mul(qrot(from.q, k.off), from.s);
    k.p = add(from.p, off);
    k.q = from.q;
    k.m = k.m0 = m;
    k.s = 1;
    k.state = 2;
    k.t = k.tf = t;
    k.acc = 0;
    k.v = v;
    k.w = w;
    k.s0 = from.s;
    return off;
  };
  let fanI = 0;
  const split = (b, t) => {
    const lost = R.r(0.08, 0.14);
    crumbs(t, b.p, b.v, b.m * lost, 5, b.rad, 0.35);
    stream(t, b.p, b.v, b.m * 0.02, 3, 0, 0.25);
    puff(t, b.p, mul(b.v, 0.4), b.m * 0.02, 5, b.rad, 0.25);
    b.kids.forEach((k, i) => {
      const off = qrot(b.q, k.off);
      const late = touch && b.pc.idx < cush.length - 2,
        lim = late ? 0.6 : -0.2,
        fanv = late ? mul(travel, (fanI++ % 2 ? 0.55 : -0.45) * R.r(0.7, 1.2)) : [0, 0, 0];
      k.lim = lim;
      const v = keepOff(
        add(
          fanv,
          add(
            add(ma(b.v, cross(b.w, off), 0.6), mul(nrm(add(off, [0, 1e-4, 0])), R.r(0.35, 0.7))),
            add(R.v(0.15), [0, k.big ? (i % 2 ? R.r(-0.1, 0.15) : R.r(-0.8, -0.5)) : R.r(-0.3, 0.3), 0]),
          ),
        ),
        lim,
      );
      loose(k, t, b, v, spin(k.big ? 1 : 1.3, b.w), b.m * (1 - lost) * k.share);
      k.weak = k.big ? R.r(0.08, 0.2) : R.r(0.3, 0.9);
      k.trail = k.big ? R.r(0.5, 1.2) : 0;
      (k.sats || []).forEach((m, j) => {
        m.tOff = t + 0.04 + j * R.r(0.05, 0.08) + R() * 0.04;
      });
      if (!k.big && R() < 0.5) k.tDust = t + R.r(0.1, 0.28);
    });
    b.state = 4;
    b.s = 0;
  };
  const crumble = (k, m, t) => {
    const off = qrot(k.q, m.off),
      share = m.share * k.m0;
    const v = keepOff(
      add(add(mul(k.v, R.r(0.7, 0.85)), mul(nrm(add(off, [0, 1e-4, 0])), R.r(0.2, 0.45))), R.v(0.15)),
      k.lim,
    );
    loose(m, t, k, v, spin(1.5, k.w), share);
    m.weak = R.r(0.5, 1.2);
    m.trail = 0;
    if (R() < 0.55) m.tDust = t + R.r(0.08, 0.25);
    k.m -= share;
    k.m0 -= share;
    k.shrink = (k.shrink || 1) * Math.cbrt(1 - m.share * 0.8);
    crumbs(t, m.p, m.v, share * 0.2, 3, m.rad, 0.25, 0.9);
    puff(t, m.p, mul(m.v, 0.5), share * 0.1, 1.5, m.rad * 1.2, 0.15);
  };
  const dust = (b, t) => {
    crumbs(t, b.p, b.v, b.m * 0.7, 4, b.rad, 0.3);
    puff(t, b.p, mul(b.v, 0.55), b.m * 0.3, 2.5, b.rad * 1.2, 0.15);
    b.state = 4;
  };
  const land = (b, t, gy) => {
    const sp = len(b.v),
      E = 0.5 * b.m * sp * sp,
      r = b.rad * b.s;
    b.state = 3;
    b.tl = t;
    for (const m of b.sats || [])
      if (m.state === -1) {
        const a = R() * 6.283,
          d = r * R.r(1.2, 2.6),
          x = b.p[0] + Math.cos(a) * d,
          z = b.p[2] + Math.sin(a) * d;
        m.state = 3;
        m.p = [x, H(x, z) + m.rad * 0.1, z];
        m.q = qax(R.dir(), R() * 6);
        m.s = 1;
      }
    const keep = b.big ? R.r(0.65, 0.85) : R() < 0.6 ? R.r(0.7, 1) : 0;
    b.p = [b.p[0], gy + r * 0.05, b.p[2]];
    b.q = qnorm(qmul(qax(UP, R() * 6.28), qfrom(b.pc.U, nrm([R.g(0.35), 1, R.g(0.35)]))));
    b.s *= keep;
    if (!keep) b.state = 4;
    const pen = cl(E / (Math.PI * r * r * 700 * 2.5 + 1e-6), 0.005, 0.07);
    marks.push({ x: b.p[0], z: b.p[2], t, r: r * 1.7 + 0.02, depth: pen, heap: (b.m * 0.6) / SNOW.rho, E, seed: R() });
    const ve = cl(1.3 * Math.pow(Math.max(E, 1e-3), 0.18), 0.5, 2.2),
      ne = Math.round(cl(2 + 40 * Math.pow(E, 0.7), 2, 14) * amt);
    for (let i = 0; i < ne; i++) {
      const az = R() * 6.283,
        el = FALL.eject + R.g(0.15),
        s = ve * R.r(0.3, 1.1),
        d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
      const big = i % 3 !== 0;
      emit(
        0,
        t + R() * 0.04,
        [b.p[0] + d[0] * r, gy + 0.02, b.p[2] + d[2] * r],
        mul(d, s * (big ? 0.85 : 1)),
        big ? cl(R.logn(0.01, 0.35), 0.006, 0.018) : cl(R.logn(0.0038, 0.25), 0.0026, 0.0049),
        (b.m * FALL.ejectShare) / ne,
        1.0,
      );
    }
    if (b.big)
      puff(t, [b.p[0], gy + 0.07, b.p[2]], [0, 0.5, 0], b.m * 0.02, cl(2 + 20 * Math.pow(E, 0.7), 2, 5), r * 1.5, 0.4);
  };
  const follow = (b) => {
    const h = b.host;
    b.p = add(h.p, mul(qrot(h.q, b.off), h.s));
    b.q = h.q;
    b.s = h.s;
  };
  const record = (f) => {
    keyRods(tree, bake, f);
    sprays.key(bake, f);
    for (const b of bodies) {
      if (b.gone) continue;
      if (b.state === 0) {
        b.p = at(b);
        b.q = rot(b);
      }
      if (b.group) continue;
      if (b.state === -1) follow(b);
      if (b.state === 4) {
        bake.key(b.bone, f, b.p, b.q, 0.0001);
        b.gone = true;
        continue;
      }
      bake.key(b.bone, f, b.p, b.q, b.s);
      if (b.state === 3) b.gone = true;
    }
  };
  record(0);
  const nSteps = Math.round((tEnd - tStart) * hz),
    tip0 = main.P[n].slice();
  let tipMax = 0,
    changed = false,
    released = 0,
    mass = 0;
  const wind3 = mul(wd, C.wind);
  for (let s = 1; s <= nSteps; s++) {
    const t = (tnow = tStart + s * dt);
    caps = body && t < 1.5 ? body.at(t) : [];
    const late = ss(tEnd - 1.2, tEnd - 0.1, t) * 0.8;
    for (const r of tree.rods) r.zAdd = late;
    tree.step(dt, ext && t < 2 ? ext : null, hook);
    sprays.step(dt);
    if (tHit === null && t > (gate >= 0 ? 0.06 : 0.3)) {
      tHit = t;
      hitBy = gate >= 0 ? 'flank' : 'none';
    }
    if (tHit !== null && !planned) {
      plan();
      planned = true;
      if (touch) {
        const hv = ma(ma([0, 0.2, 0], away, 0.5), travel, -0.8);
        crumbs(t, main.P[hitJ], hv, 0.004, 4, 0.04, 0.3);
      }
    }
    for (const b of bodies) {
      if (b.state === 0) {
        if (!planned) continue;
        const a = len(b.rod.Acc[b.j]),
          stress = SNOW.rho * b.pc.h * a;
        if (t >= b.tGo || (t > b.tGo - 0.08 && t > tHit + C.delay && stress > SNOW.coh * 4 * b.str)) go(b, t);
        continue;
      }
      if (b.state === 1) {
        const age = t - b.t,
          k = sat(age / b.hold),
          q = b.q0,
          base = mix(b.base, at(b), (sprung ? 0.25 : 0.5) * (1 - k));
        const T = qrot(q, b.pc.T);
        const slope = Math.max(0, -T[1]),
          drive = Math.max(0, slope - SNOW.mu * 0.6 * Math.sqrt(1 - slope * slope) * (1 - k));
        const acc = add(
          mul(T, G * drive * (touch ? 0 : 0.6)),
          add(mul(b.X, G * 0.3 * (0.5 + k)), [0, -G * 0.45 * k * k, 0]),
        );
        b.sv = ma(b.sv, acc, dt);
        b.d = ma(b.d, b.sv, dt);
        b.roll += dt * (1 + 3 * k);
        b.p = add(base, b.d);
        b.q = qnorm(qmul(qax(b.axis, b.roll), q));
        for (const l of b.loads) l.on = (1 - k) * 0.6;
        if (b.loads.length) changed = true;
        if (age >= b.hold) {
          b.state = 2;
          b.tf = t;
          b.v = add(mul(b.rod.V[b.j], sprung ? 0.12 : 0.3), b.sv);
          const sp = len(b.v);
          if (sp > 1.6) b.v = mul(b.v, 1.6 / sp);
          b.v[1] = Math.min(b.v[1], 0.2);
          {
            const vb = dot(b.v, dir),
              lo_ = touch && b.pc.idx < cush.length - 2 ? -0.5 : -0.2;
            if (vb < lo_) b.v = ma(b.v, dir, lo_ - vb);
          }
          const vin = dot(b.v, away);
          if (touch && vin < 0.35) b.v = ma(b.v, away, 0.35 - vin);
          if (touch) {
            const vt = dot(b.v, travel),
              lim = b.pc.idx >= cush.length - 2 ? -0.8 : 0.1;
            if (vt > lim) b.v = ma(b.v, travel, lim - vt);
          }
          b.w = add(mul(b.axis, R.r(2, 4)), add(mul(view_, R.r(-4, 4)), R.v(1)));
          for (const l of b.loads) l.on = 0;
          changed = true;
          released++;
          mass += b.m;
        }
        continue;
      }
      if (b.state === 2) {
        const rel = sub(b.v, wind3),
          sp = len(rel),
          kd =
            (0.5 * SNOW.rhoAir * SNOW.cd * Math.PI * b.rad * b.rad * (b.big || b.group ? 1.2 : 2.2)) /
            Math.max(b.m, 2e-4),
          f = 1 / (1 + kd * sp * dt);
        b.v = [wind3[0] + rel[0] * f, rel[1] * f - G * dt, wind3[2] + rel[2] * f];
        const d = mul(b.v, dt);
        b.p = add(b.p, d);
        b.q = qnorm(qmul(qvec(mul(b.w, dt)), b.q));
        if (b.group) {
          if (t - b.tf > b.tBreak) split(b, t);
          continue;
        }
        if (b.sats) for (const m of b.sats) if (m.state === -1 && t > m.tOff) crumble(b, m, t);
        if (b.tDust && t > b.tDust) {
          dust(b, t);
          continue;
        }
        b.acc += len(d);
        if (b.acc > 0.05) {
          b.acc = 0;
          const wk = b.weak ?? 0.3,
            lost = Math.min(b.m * 0.5, b.m0 * FALL.erode * 2 * wk * 0.05);
          b.m -= lost;
          b.s = Math.cbrt(b.m / b.m0) * (b.shrink || 1);
          const back = ma(b.p, b.v, -0.012);
          crumbs(t, back, b.v, lost, 0.15 + 0.5 * wk, b.rad * b.s, 0.12, 0.85);
          puff(t, back, mul(b.v, 0.7), b.m0 * 0.01, 1.0 * b.trail, b.rad * 0.7, 0.08, 0.6);
          if (b.s < 0.5) {
            dust(b, t);
            continue;
          }
        }
        if (s % 4 === 0 && b.big) stirs.push({ t, p: b.p, v: b.v, r: b.rad * 2 });
        const gy = H(b.p[0], b.p[2]);
        if (b.p[1] - b.rad * b.s * 0.4 < gy) land(b, t, gy);
      }
    }
    if (changed && s % 4 === 0) {
      tree.refreshLoads();
      changed = false;
    }
    tipMax = Math.max(tipMax, len(sub(main.P[n], tip0)));
    if (s % every === 0) record(s / every);
  }
  let air = { parts: [], hz: 15 };
  if (emits.length) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const e of emits)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], e.p[k]);
        hi[k] = Math.max(hi[k], e.p[k]);
      }
    const dr = C.wind * 2;
    for (const k of [0, 2]) {
      lo[k] -= 0.3 + Math.max(0, -wd[k]) * dr;
      hi[k] += 0.3 + Math.max(0, wd[k]) * dr;
    }
    lo[1] -= 0.2;
    hi[1] += 0.4;
    air = new AirSim({
      wind: [wd[0] * C.wind, wd[2] * C.wind],
      gust: touch ? () => 1 : (t) => 1 + ((C.gust * 0.4) / C.wind - 1) * front(t + 0.1, root),
      ground: H,
      lo,
      hi,
      cell: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 16,
      seed,
      scale: 0.6 * sc,
      churn: 0.05,
    });
    for (const e of emits) {
      const life = Math.min(e.life, tEnd - e.t - 0.05);
      if (life > 0.1) air.emit(e.kind, e.t, e.p, e.v, e.d, e.mass, life);
    }
    for (const q of stirs) air.stir(q.t, q.p, q.v, q.r, 2.5);
    air.run(Math.max(tStart, Math.min(...emits.map((e) => e.t)) - 0.02), tEnd);
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const growB = (p) => {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  };
  for (let i = 0; i < wood.nv; i += 5) growB(wood.pos(i));
  for (const p of P) growB(p);
  for (const p of main.P) growB(p);
  for (const q of air.parts) for (let i = 0; i < q.tr.length; i += 9) growB([q.tr[i], q.tr[i + 1], q.tr[i + 2]]);
  let top = 0;
  for (const p of P) top = Math.max(top, p[1] - root[1]);
  const snowKg = cush.reduce((a, b) => a + b.m0, 0);
  const stats = {
    form: 'arch',
    cause: C.cause,
    hitBy,
    hitT: +(tHit ?? 0).toFixed(2),
    L: +L.toFixed(2),
    topM: +top.toFixed(2),
    spanM: +Math.hypot(P[n][0] - root[0], P[n][2] - root[2]).toFixed(2),
    r0mm: +(r0 * 1000).toFixed(1),
    woodKg: +(main.total() - main.ms.reduce((a, b) => a + b, 0)).toFixed(2),
    snowKg: +snowKg.toFixed(2),
    fLoaded: +main.f0.toFixed(2),
    fBare: +(main.md[0].w / 6.283).toFixed(2),
    sagM: +len(sub(tip0, main.P0[n])).toFixed(2),
    reboundM: +tipMax.toFixed(2),
    riseM: +(main.P[n][1] - tip0[1]).toFixed(2),
    clumps: cush.length,
    fragments: bodies.length - cush.length,
    heavy: bodies.filter((b) => b.big).length,
    released,
    mass: +mass.toFixed(2),
    parcels: air.parts.length,
    tris: (wood.ni + snow.ni) / 3,
    root: root.map((v) => +v.toFixed(2)),
    miss: K0 ? +len(sub(K0, P[jc])).toFixed(2) : 0,
  };
  return {
    kind: 'bough',
    cfg: {
      ...C,
      airScale: C.airScale ?? 0.9,
      minPx: 0.6,
      veil: C.veil ?? (touch ? 0.4 : 0.4),
      streak: 0.1,
      scatter: touch ? 0.5 : 0.8,
      grainGain: 1.6,
      shutter: 0.7,
      form: 1,
    },
    bake: bake.finish(),
    wood: wood.done(),
    snow: snow.done(),
    air,
    marks,
    stats,
    lo,
    hi,
    focus: sprung ? mix(P[Math.round(n * 0.3)], P[n >> 1], 0.3) : mix(P[n >> 1], P[n], 0.4),
    tStart,
    tEnd,
    rest: main.P.map((p) => p.slice()),
    laden: P,
  };
}
