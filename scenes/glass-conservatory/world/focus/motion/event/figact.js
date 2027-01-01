import { nursery } from '../../../physics/cast.js';
import { place, playAct } from '../../../physics/act.js';
import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  makeRng,
  resample,
} from '../../../gen/plants-flora.js';
import * as World from '../../../layout.js';
import {
  clamp,
  mix,
  ss,
  ap,
  ad,
  mul,
  inv,
  rot,
  move,
  basis,
  ID,
  Spine,
  Pack,
} from '../../../physics/acts/brush-rig.js';
import { stir, findLeaflets, findRachis } from '../../../physics/acts/drop-rig.js';
import { Hinge, figBody } from '../../../physics/acts/drop-sim.js';
import { TreeFrond } from './frond.js';
import { Tree } from './tree.js';
import { Foliage } from './contact.js';
import { makeGround } from './ground.js';
import { build, run, measure, constants } from './look-sim.js';
import { LAYOUT } from './layout.js';
import { catchLeaves, squash, flick, twigFlare } from './extras.js';
import { heroShape } from './figshape.js';
import { drawFig, FIGSKIN } from './look-figs.js';
import { softFig, m9 } from './figbody.js';
import { beginLook, Bin, wood, fig, figShape, figEnd, leaf, TONES, rachis, TWIG_LEAVES } from './look-geo.js';

const UP = [0, 1, 0],
  O = [0, 0, 0];

const PHYS = { density: 950, twigD0: 0.0105, twigD1: 0.006, petZeta: 0.3, petGain: 0.7, leafMass: 0.3 };
const r3 = (x) => Math.round(x * 1000) / 1000;

const upright = (d, spin = 0) => {
  const y = norm(d),
    x0 = Math.abs(y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0],
    x = norm(cross(y, x0));
  return mul(basis(x, y, cross(x, y), O), rot(UP, spin));
};
const yAxis = (M) => [M[1], M[5], M[9]];

const along = (P, u) => {
  const f = clamp(u) * (P.length - 1),
    i = Math.min(P.length - 2, f | 0);
  return mix3(P[i], P[i + 1], f - i);
};

export async function makeAct({
  seed = 1,
  start = 0,
  duration = 4.5,
  event,
  at = [0, 0, 0],
  yaw = 0,
  center,
  view,
  frameWidth,
  dir,
  built,
  fps = 60,
  tone = 'bronze',
  skinMat = 'skin',
  floorY = 0,
  tune = {},
  ...insp
} = {}) {
  if (built) return null;
  beginLook(arguments[0]);
  const site = center || [at[0], at[1] + 0.42, at[2]],
    G0 = [site[0], at[1], site[2]],
    D = duration;
  const cam = view?.eye ? sub(view.eye, G0) : null;
  const FW = frameWidth || 3.4,
    k = tune.k ?? 1;
  const F = place(G0, cam && Math.hypot(cam[0], cam[2]) > 1e-3 ? Math.atan2(cam[2], cam[0]) - Math.PI / 2 : yaw),
    Fi = inv(F.M);
  const r = makeRng((seed ^ 0x51f16) >>> 0),
    sd = () => 1000 + ((r() * 1e6) | 0);
  const dx = dir ? ad(Fi, dir)[0] : 1,
    s = dx < -0.2 ? -1 : 1;
  const X = (x, y, z) => [s * x * k, y * k, z * k],
    Xd = (x, y, z) => norm([s * x, y, z]);
  const ask = (fn, x, z, d, pad) => {
    try {
      const p = F.p([x, 0, z]);
      return World[fn]?.(p[0], p[2], pad) ?? d;
    } catch {
      return d;
    }
  };
  const inHouse = !!center && Math.abs(ask('groundH', 0, 0, 99) - G0[1]) < 0.05;
  const gy = (x, z) => (inHouse ? clamp(ask('groundH', x, z, G0[1]) - G0[1], -0.2, 0.45) : 0);
  const bed = (x, z, pad = 0.05) => !inHouse || ask('plantable', x, z, true, pad);
  const pathD = (x, z) => (inHouse ? ask('pathSD', x, z, 1) : -s * x);
  const floor = floorY;
  const eyeL = cam ? ap(Fi, view.eye) : [0, 1.1, 3.2];
  const T = TONES[tone] || TONES.bronze;
  const E = clamp(
    event == null ? Math.min(1.5, D * 0.33) : event > D ? event - start : event,
    0.6,
    Math.max(0.6, D - 2.2),
  );
  const R = (tune.R ?? LAYOUT.R ?? 0.026) * k,
    nS = 10;
  const pack = new Pack(),
    B = new Bin(),
    still = [0, 0, 1];
  let nb = 2;
  const bone = (c = 1) => (nb += c) - c;
  const grow = async (o) => {
    const N = await nursery({ id: 'drop' });
    const b = N.grow({ species: 'fern', x: 0, y: 0, z: 0, seed: sd(), q: 0.9, age: 0.8, care: 0.6, stress: 0.1, ...o });
    return { B: b, built: N.done() };
  };
  const fernA = await grow({
      taxon: tune.taxon || 'athyrium',
      h: 0.6 * k,
      r: 0.75 * k,
      age: 1,
      care: 0.55,
      stress: 0.6,
      I: 0.3,
      cap: 22000,
      seed: tune.fseed ?? 777,
    }),
    fernB = await grow({ taxon: 'athyrium', h: 0.6 * k, cap: 16000, seed: 3131 });
  const used = new Set();
  function actor(gs, seat, head, { t: ts, reach, roll = 0.3, slope: want0 = -0.3, only, ...o }) {
    let best = null;
    for (const g of gs)
      g.B.nodes.forEach((nd, i) => {
        if (nd.kind !== 'frond' || nd.pts.length < 6 || used.has(g.B.nodes[i]) || (only != null && only !== i)) return;
        for (const t of [].concat(ts)) {
          const P = nd.pts,
            base = P[0],
            q = along(P, t),
            q2 = along(P, t + 0.15),
            q1 = along(P, t - 0.08),
            hgt = q[1] - base[1],
            out_ = Math.hypot(q[0] - base[0], q[2] - base[2]);
          if (hgt < 0.1) continue;
          const sc = (seat[1] - 0.05) / hgt,
            slope = (q2[1] - q1[1]) / len(sub(q2, q1));
          for (let c = 0; c < (inHouse ? 5 : 1); c++) {
            const w = (c & 1 ? 1 : -1) * Math.ceil(c / 2) * 0.1,
              d = rotateAxis(norm(head), UP, w),
              o_ = madd(seat, d, -out_ * sc);
            let Lf = 0;
            for (let j = 1; j < P.length; j++) Lf += len(sub(P[j], P[j - 1]));
            const cost =
              4 * Math.max(0, Lf * sc - 0.9 * k) +
              2.5 * Math.abs(Math.log(sc)) +
              (4 * Math.abs(out_ * sc - reach)) / k +
              4 * Math.abs(slope - want0) +
              1.5 * Math.abs(w) +
              (bed(o_[0], o_[2], 0.02) ? 0 : 3 + 10 * Math.max(0, 0.1 - pathD(o_[0], o_[2])));
            if (!best || cost < best.cost) best = { cost, i, d, q, g, slope, t };
          }
        }
      });
    const { i: pick, d: hz, q, g, slope, t } = best;
    used.add(g.B.nodes[pick]);
    const nd = g.B.nodes[pick],
      base = nd.pts[0];
    const Ry = rot(UP, Math.atan2(q[2] - base[2], q[0] - base[0]) - Math.atan2(hz[2], hz[0]));
    const lean = clamp(Math.asin(clamp(want0, -1, 1)) - Math.asin(clamp(slope, -1, 1)), -0.35, 0.35);
    let Rp = mul(rot(norm(cross(hz, UP)), lean), Ry);
    const own = norm(cross(hz, ad(Ry, nd.up || UP)));
    const src = new Spine(
      nd.pts.map((p) => ad(Rp, sub(p, base))),
      nS,
      own,
    ).fit(g.built, pick, move(Rp, base, O));
    const Fm = src.F[Math.min(nS - 1, (t * nS) | 0)],
      up0 = [Fm[2], Fm[6], Fm[10]],
      axis = norm(ad(Rp, sub(q, base)));
    const want = norm(cross(hz, norm([0, 1, roll])));
    const ang = clamp(Math.atan2(dot(cross(up0, want), axis), dot(up0, want)), -0.7, 0.7);
    Rp = mul(rot(axis, ang), Rp);
    const rel = ad(Rp, sub(q, base));
    let sc = (seat[1] - 0.05) / rel[1],
      R0;
    for (let it = 0; it < 4; it++) {
      R0 = madd(seat, rel, -sc);
      R0[1] = gy(R0[0], R0[2]) + base[1] - 0.01;
      sc = (seat[1] - R0[1]) / rel[1];
    }
    R0 = madd(seat, rel, -sc);
    const Ts = move(
      Rp.map((v) => v * sc),
      base,
      R0,
    );
    const up = rotateAxis(up0, axis, ang),
      sp = new Spine(
        nd.pts.map((p) => ap(Ts, p)),
        nS,
        up,
      );
    const leaves = findLeaflets(g.built, pick, sp, () => Ts);
    const stemK = findRachis(g.built, pick, Ts);
    const S = new TreeFrond(sp.P, nS, makeRng(900 + used.size), { up, seat: t, leaves, area: stemK?.area, ...o });
    S.stemK = stemK;
    S.near = up[2] > 0 ? 1 : -1;
    S.m = { g, pick, T: move(Ry, base, R0), Ts, R0, sc };
    return S;
  }
  const seat = X(-0.1, 0.3, 0.0);
  const A0 = actor([fernA], seat, Xd(1, 0, -0.3), { t: [0.6, 0.65, 0.7], reach: 0.32 * k, roll: 0.25, slope: -0.35 });
  used.clear();
  const ferns = [fernA, fernB];
  for (const [tx, sd2, hh] of LAYOUT.more || []) {
    const N = await nursery({ id: 'drop' });
    const b = N.grow({
      species: 'fern',
      x: 0,
      y: 0,
      z: 0,
      seed: sd2,
      q: 0.9,
      age: 0.8,
      care: 0.6,
      stress: 0.1,
      taxon: tx,
      h: hh,
      r: hh * 1.2,
      cap: 16000,
    });
    ferns.push({ B: b, built: N.done() });
  }
  const hero = heroShape(R, 4711);
  const hangR = upright(Xd(-0.5, 1, 0.05), tune.spin ?? 2.0),
    heroR = upright(Xd(-(LAYOUT.lean ?? 0.5), 1, 0.05), LAYOUT.spin ?? 2.0);
  const nearDir = norm([A0.up[0] * A0.near, 0, A0.up[2] * A0.near]);
  const aim = madd(A0.at(A0.seat), nearDir, 0.047 * k),
    fallH = 0.14 * k;
  const R0 = 0.0285 * k,
    lay = add(add(aim, [0, fallH + 0.8 * R0, 0]), LAYOUT.move || O),
    hero0 = figShape(R0, tune.hseed ?? 4711),
    m0 = figBody(hero0, PHYS.density).m;
  const hangEnd = add(lay, ad(hangR, figEnd(hero0))),
    hangP = sub(hangEnd, ad(heroR, figEnd(hero)));
  const sunAt = (el, az) => {
    const e = (el * Math.PI) / 180,
      a = (az * Math.PI) / 180;
    return norm(ad(Fi, [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)]));
  };
  const sunL = sunAt(34, 60),
    sunM = sunAt(50, 118);
  const [tx0, tz0] = tune.trunk || [-1.15, -0.6];
  let root = X(tx0, 0, tz0);
  for (let c = 0; c < 40 && !bed(root[0], root[2], 0.15); c++) root = X(tx0 - 0.03 * c, 0, tz0 - 0.04 * c);
  root[1] = gy(root[0], root[2]) - 0.05;
  const knot = add(hangEnd, [0, 0.003 * k, 0]);
  const twigRoot = add(knot, X(-0.34, 0.06, -0.1)),
    uT = 0.75;
  const twigIn = resample(
    [
      twigRoot,
      add(mix3(twigRoot, knot, 0.35), X(0, 0.018, 0.005)),
      add(mix3(twigRoot, knot, 0.7), X(0, 0.012, -0.004)),
      knot,
    ],
    24,
  );
  const twigOut = resample([knot, add(knot, X(0.05, -0.008, 0.012)), add(knot, X(0.105, -0.004, 0.02))], 8);
  const twigAt = (u) => (u < uT ? along(twigIn, u / uT) : along(twigOut, (u - uT) / (1 - uT)));
  const nT = 8,
    twigP = Array.from({ length: nT + 1 }, (_, i) => twigAt(i / nT));
  const twigD = (u) => mix(LAYOUT.twigD0 ?? PHYS.twigD0, LAYOUT.twigD1 ?? PHYS.twigD1, u) * k;
  const twig = new Spine(twigP, nT, norm(cross(norm([knot[0] - twigRoot[0], 0, knot[2] - twigRoot[2]]), UP)));
  twig.b0 = bone(nT);
  const fork = [root[0] + s * 0.2 * k, twigRoot[1] + 0.03 * k, root[2] + 0.12 * k];
  const base0 = add(fork, X(-0.08, -0.25, -0.05));
  const uK = 0.55;
  const ctrl = [
    base0,
    add(fork, X(-0.02, -0.06, -0.01)),
    add(mix3(fork, twigRoot, 0.4), X(0, 0.02, 0.03)),
    add(mix3(fork, twigRoot, 0.72), X(0, 0.01, -0.01)),
    twigRoot,
    add(twigRoot, X(0.12, 0.035, -0.07)),
    add(twigRoot, X(0.25, 0.085, -0.1)),
    add(twigRoot, X(0.36, 0.1, -0.09)),
    add(twigRoot, X(0.47, 0.15, -0.12)),
  ];
  const inner = resample(ctrl.slice(0, 5), 30),
    outer = resample(ctrl.slice(4), 36);
  const limbAt = (u) => (u < uK ? along(inner, u / uK) : along(outer, (u - uK) / (1 - uK)));
  const limbT = (u) => norm(sub(limbAt(u + 0.02), limbAt(u - 0.02)));
  const FORKS = [
    [0.25, [0.45, 0.7, -0.5], 0.46, 0.65],
    [0.34, [0.8, 0.15, -0.6], 0.34, 0.55],
    [0.43, [0.6, 0.65, -0.4], 0.32, 0.6],
    [0.63, [0.4, 0.7, -0.6], 0.22, 0.6],
    [0.8, [0.5, 0.75, -0.5], 0.2, 0.65],
    [0.9, [0.8, 0.3, -0.6], 0.16, 0.75],
  ];
  const NODES = [0.47, 0.49, 0.7, 0.86, 0.3, 0.6, 0.75, 0.95];
  const limbR = (u) => {
    let q = k * (0.004 + 0.024 * (1 - u) ** 1.1);
    for (const [f, , , sh] of FORKS) q *= 1 - 0.14 * sh * ss(f - 0.01, f + 0.02, u);
    return q;
  };
  const riders = [];
  const rider = (pivot, d, { on = -1, mass, arm, f, zeta = 0.2, area, gain = 1, fig = false }) => {
    const ax = norm(cross(d, UP)),
      I = mass * arm * arm;
    const q = {
      on,
      pivot,
      ax,
      d: norm(d),
      arm,
      area,
      gain,
      mass,
      fig,
      o: Hinge.hz(I, f, zeta, 1),
      b: bone(),
      idle: stir(r, 0.018),
      ph: r() * 90,
    };
    riders.push(q);
    return [q.b, q.b, 1];
  };
  const bark = { col: [0.07, 0.06, 0.05], style: tune.bark ?? 2, seed: 3, grain: 1.5 },
    young = [0.07, 0.068, 0.036];
  const trunkTop = add(fork, X(-0.3, 1.3, -0.4));
  const trunk = resample(
    [
      root,
      add(mix3(root, base0, 0.5), [0.01, 0, 0.03]),
      base0,
      add(fork, X(-0.14, 0.05, -0.09)),
      add(fork, X(-0.22, 0.5, -0.15)),
      add(fork, X(-0.26, 0.95, -0.3)),
      trunkTop,
    ],
    36,
  );
  B.bind = still;
  const trunkR = (t) => k * mix(0.052, 0.014, t ** 0.8) * (1 - 0.2 * ss(0.36, 0.48, t)) * (1 + 0.6 * ss(0.1, 0, t));
  wood(
    B,
    trunk,
    (t, a) =>
      trunkR(t) *
      (1 + 0.1 * Math.sin(3 * a + t * 7) * (1 - t) + 0.05 * Math.sin(5 * a - t * 13) + 0.05 * Math.sin(t * 60)),
    { ...bark, seg: 14, moss: 0.2 },
  );
  const guards = [
    [lay, 0.07],
    [mix3(lay, aim, 0.5), 0.08],
    [aim, 0.13],
    [A0.at(0.85), 0.14],
    [A0.at(0.45), 0.12],
    [twigAt(0.5), 0.035],
    [twigAt(0.9), 0.03],
  ];
  const blocked = (q, pad) => {
    for (const [c, g] of guards) {
      const d = sub(c, eyeL),
        L = len(d),
        dn = scale(d, 1 / L),
        a = dot(sub(q, eyeL), dn);
      if (a < L + 0.02 && len(sub(q, madd(eyeL, dn, a))) < g * k + pad) return true;
      const e = sub(q, c);
      for (const S_ of [sunL, sunM]) {
        const b = dot(e, S_);
        if (b > 0.03 && len(madd(e, S_, -b)) < g * 0.8 * k + pad * 0.6) return true;
      }
    }
    return false;
  };
  const leafUp = () => norm([r.gauss() * 0.4, 1, 1.0 + r.gauss() * 0.35]);
  const clear = (q, L) => !blocked(q, L * 0.4) && q[1] > aim[1] + 0.08 * k;
  const putLeaf = (p, d, L, fine, guard = true) => {
    let e = norm(d);
    if (guard) {
      const bad = (v) =>
        blocked(madd(p, v, L * 0.8), L * 0.4) ||
        blocked(madd(p, v, L * 0.45), L * 0.25) ||
        madd(p, v, L)[1] < aim[1] + 0.08 * k;
      if (bad(e)) {
        const tries = [
          norm([e[0], Math.abs(e[1]) + 0.4, -Math.abs(e[2]) - 0.4]),
          norm([e[0], 0.8, -0.6]),
          norm([-e[0], 0.5, -0.7]),
          norm([e[0] * 0.5, 0.2, -1]),
        ];
        e = tries.find((v) => !bad(v));
        if (!e) return false;
      }
    }
    leaf(B, r, p, e, leafUp(), L, { age: r.range(0.25, 0.6), fine, ok: guard ? clear : null });
    return true;
  };
  const shoot = (p, d, L, r0, { n = 4, size = 0.14, fine = 1, guard = true, sub: kids = 0, rise = 0.25 } = {}) => {
    d = norm(d);
    const wob = [r.gauss() * 0.08, r.gauss() * 0.06, r.gauss() * 0.08];
    const P = resample(
      [
        p,
        add(madd(p, d, L * 0.35), scale(wob, L * 1.6)),
        add(madd(p, d, L * 0.7), [-wob[2] * L, L * rise * 0.3, wob[0] * L]),
        add(madd(p, d, L), [0, L * rise, 0]),
      ],
      16,
    );
    wood(
      B,
      P,
      (t) =>
        mix(r0, Math.max(0.0028 * k, r0 * 0.25), t ** 0.8) *
        (1 + 0.35 * ss(0.15, 0, t) + 0.2 * Math.sin(t * 23 + r0 * 900) ** 6),
      { ...bark, col1: young, seg: r0 > 0.01 * k ? 8 : 6, seed: 1 + r() * 20, rough: 1 },
    );
    const ph = r() * 6;
    for (let i = 0; i < n; i++) {
      const u = 0.4 + (0.6 * (i + 0.5)) / n,
        q = along(P, u),
        T_ = norm(sub(along(P, u + 0.05), along(P, u - 0.05))),
        a = ph + i * 2.4;
      const side = rotateAxis(norm(cross(T_, Math.abs(T_[1]) > 0.95 ? [1, 0, 0] : UP)), T_, a);
      putLeaf(
        q,
        add(add(scale(T_, 0.6 + 0.5 * u), scale(side, 0.9)), [0, 0.35, 0]),
        size * k * r.range(0.8, 1.15) * (1.1 - 0.25 * u),
        fine,
        guard,
      );
    }
    for (let i = 0; i < kids; i++) {
      const u = 0.3 + 0.3 * i + r() * 0.1,
        q = along(P, u),
        e = norm(add(rotateAxis(d, UP, (i % 2 ? -1 : 1) * r.range(0.6, 1.0)), [0, r.range(0.1, 0.5), 0]));
      shoot(q, e, L * r.range(0.4, 0.55), r0 * 0.55, { n: Math.max(3, n - 1), size: size * 0.95, fine, guard });
    }
    return P;
  };
  for (const [u, d, l, sh] of [
    [0.58, [-0.8, 0.5, 0.2], 0.7, 0.7],
    [0.66, [0.6, 0.6, -0.6], 0.7, 0.7],
    [0.78, [-0.4, 0.7, 0.6], 0.6, 0.7],
    [0.88, [0.7, 0.5, 0.2], 0.6, 0.8],
    [1, [0.0, 1, -0.2], 0.4, 0.9],
  ])
    shoot(along(trunk, u), Xd(...d), l * k, trunkR(u) * sh, { n: 6, size: 0.16, fine: 0, sub: 2 });
  shoot(add(root, [0, 0.02, 0]), Xd(-0.5, 1, -0.35), 1.3 * k, 0.028 * k, {
    n: 5,
    size: 0.15,
    fine: 0,
    sub: 2,
    rise: 0.05,
  });
  const NL = 110,
    limbPts = Array.from({ length: NL + 1 }, (_, i) => limbAt(i / NL));
  B.bind = still;
  const swell = (u) => {
    let w = 0;
    for (const [f] of FORKS) w += 0.4 * Math.exp(-(((u - f) / 0.014) ** 2));
    for (const f of NODES) w += 0.28 * Math.exp(-(((u - f) / 0.006) ** 2));
    return w + 0.35 * Math.exp(-(((u - uK) / 0.012) ** 2));
  };
  wood(
    B,
    limbPts,
    (t, a) =>
      limbR(t) * (1 + swell(t) + 0.09 * Math.sin(3 * a + t * 25) + 0.06 * Math.sin(t * 90 + a) + 0.15 * ss(0.1, 0, t)),
    { ...bark, col1: young, seg: 14, seed: 5, moss: 0.15, rough: 1 },
  );
  for (const [u, d, l] of [
    [0.36, [0.3, 0.8, 0.5], 0.035],
    [0.52, [0.5, -0.6, 0.6], 0.03],
    [0.66, [0.6, 0.7, 0.4], 0.028],
    [0.77, [0.4, -0.5, -0.7], 0.022],
    [0.2, [0.2, 0.6, 0.8], 0.05],
  ]) {
    const q = limbAt(u),
      e = Xd(...d),
      r_ = limbR(u) * 0.45;
    wood(
      B,
      [q, madd(q, e, limbR(u) + l * 0.5 * k), add(madd(q, e, limbR(u) + l * k), [0, 0.006 * k, 0])],
      (t) => r_ * mix(1.3, 0.6, t),
      { ...bark, seg: 6, seed: u * 50 },
    );
  }
  const twigPts = Array.from({ length: 33 }, (_, i) => twigAt(i / 32));
  const uOf = (p) => {
    let b = 0,
      d = 1e9;
    twigPts.forEach((q, i) => {
      const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
      if (e < d) {
        d = e;
        b = i;
      }
    });
    return b / 32;
  };
  B.bind = (p) => twig.bind(uOf(p), twig.b0);
  const rebind = catchLeaves(B, TWIG_LEAVES, twigAt, bone);
  {
    const fine = Array.from({ length: 65 }, (_, i) => twigAt(i / 64)),
      nodes = [0.1, 0.2, 0.3, 0.38, 0.47, 0.55, 0.66, 0.75, 0.9];
    wood(
      B,
      fine,
      (t) => {
        let w = twigFlare(t);
        for (const n of nodes) w += 0.32 * Math.exp(-(((t - n) / 0.014) ** 2));
        return 0.5 * twigD(t) * w;
      },
      { ...bark, col: [0.07, 0.058, 0.044], col1: [0.062, 0.06, 0.032], seg: 10, seed: 8, rough: 0.8 },
    );
    var smallB = rebind();
    for (const [u, d] of [
      [0.3, [0.5, 0.8, 0.3]],
      [0.47, [0.6, 0.5, -0.6]],
    ]) {
      B.bind = twig.bind(u, twig.b0);
      const q = twigAt(u),
        e = Xd(...d);
      wood(B, [q, madd(q, e, 0.012 * k), madd(q, e, 0.022 * k)], (t) => 0.0032 * k * mix(1.2, 0.6, t), {
        ...bark,
        seg: 5,
        seed: u * 40,
      });
    }
  }
  B.bind = twig.bind(uT, twig.b0);
  wood(B, [knot, add(hangEnd, [0, 0.001, 0])], () => 0.0025 * k, { ...bark, seg: 5 });
  const carried = new Float64Array(nT),
    sail = new Float64Array(nT),
    segOf = (u) => Math.min(nT - 1, (u * nT) | 0);
  let nf = 0;
  const BUILDS = [
    [
      { k: 1.08, lg: 1.35, base: 0.9, sq: 0.93, full: 0.6, lop: 0.1, lean: 0.25 },
      { skin: 1, split: 1, worn: 0.3, bloom: 0.6 },
    ],
    [
      { k: 0.95, lg: 1.9, base: 1.0, sq: 0.9, full: -0.2, lop: 0.08, lean: 0.3, la: 3 },
      { skin: 2, bloom: 0.8 },
    ],
    [
      { k: 1.05, lg: 1.5, base: 0.95, sq: 0.88, full: 0.3, lop: 0.12, lean: 0.1, la: 4.5 },
      { skin: 3, bloom: 0.9, worn: 0.2 },
    ],
    [
      { k: 1.0, lg: 1.7, base: 1.0, sq: 0.95, full: 0.0, lop: 0.06, lean: 0.2, la: 2 },
      { skin: 2, bloom: 0.3 },
    ],
    [
      { k: 1.05, lg: 1.45, base: 1.0, sq: 0.9, full: 0.4, lop: 0.1, lean: 0.2, la: 5 },
      { skin: 1, bloom: 0.7, split: 0.6 },
    ],
  ];
  const hangFig = (q, T_, tx, tz, sz, ripe, rad, on = -1) => {
    const S = figShape(R0 * sz, sd()),
      M = upright(Xd(-tx, 1, -tz), r() * 6);
    const out_ = norm(madd(scale(yAxis(M), -1), T_, dot(yAxis(M), T_))),
      piv = madd(q, out_, rad * 0.8);
    const c = sub(madd(piv, out_, 0.002 * k), ad(M, figEnd(S)));
    guards.push([c, 0.065]);
    const mass = m0 * sz ** 3;
    B.bind = rider(piv, out_, {
      on,
      mass,
      arm: len(sub(c, piv)),
      f: r.range(3.5, 4.5),
      zeta: 0.25,
      area: Math.PI * S.R ** 2,
      gain: 0.5,
      fig: true,
    });
    if (on >= 0) carried[segOf(on)] += mass;
    const i = nf++,
      [o2, lk] = BUILDS[i % BUILDS.length],
      S2 = heroShape(S.R * (o2.k || 1), 100 + i, o2),
      c2 = sub(add(c, ad(M, figEnd(S))), ad(M, figEnd(S2)));
    riders.at(-1).shape = S2;
    const end = drawFig(B, S2, move(M, O, c2), { ripe, nu: 56, nv: 36, seed: i + 1, gain: insp.gain ?? 1, ...lk });
    wood(B, [q, end], () => 0.003 * k, { ...bark, seg: 4, cap: false });
  };
  const hang = [
    [0.47, -0.5, 0.5, 0.95, 0.85],
    [0.49, 0.5, 0.9, 0.82, 0.6],
    [0.7, 0.4, 0.8, 0.88, 0.55],
    [0.86, 0.8, 0.8, 0.72, 0.1],
  ];
  for (const [u, tx, tz, sz, ripe] of hang) hangFig(limbAt(u), limbT(u), tx, tz, sz, ripe, limbR(u));
  hangFig(twigAt(0.55), norm(sub(twigAt(0.57), twigAt(0.53))), -0.3, 0.9, 0.75, 0.55, 0.5 * twigD(0.55), 0.55);
  const leafOn = (q, d, L, on = -1, force = false) => {
    const area = 0.7 * L * L;
    B.bind = rider(q, d, {
      on,
      mass: area * PHYS.leafMass,
      arm: L * 0.8,
      f: r.range(3.4, 4.6),
      zeta: r.range(0.8, 1.2) * PHYS.petZeta,
      area,
      gain: PHYS.petGain,
    });
    const ok = force
      ? (leaf(B, r, q, d, leafUp(), L, { age: r.range(0.25, 0.55), fine: 1, ok: (c, l) => !blocked(c, l * 0.3) }), true)
      : putLeaf(q, d, L, 1);
    if (ok && on >= 0) {
      carried[segOf(on)] += area * PHYS.leafMass;
      sail[segOf(on)] += area;
    }
  };
  for (const [u, d, L] of [
    [0.2, [0.5, 0.3, -1], 0.13],
    [0.38, [0.3, 0.8, -0.7], 0.13],
    [0.55, [0.5, 0.2, -1], 0.13],
    [0.75, [-0.3, 0.5, -0.9], 0.13],
    [0.9, [0.6, 0.8, -0.5], 0.12],
    [1, [1, 0.3, -0.3], 0.11],
  ])
    leafOn(twigAt(u), Xd(...d), L * k, u, true);
  for (let i = 0; i < 20; i++) {
    const u = 0.28 + (0.72 * (i + r() * 0.6)) / 20,
      q = limbAt(Math.min(1, u)),
      ph = i * 2.4 + r() * 0.5;
    const d = Xd(0.45 + 0.4 * u, 0.35 + 0.6 * Math.sin(ph), -0.45 + 0.6 * Math.cos(ph));
    leafOn(q, d, 0.16 * k * r.range(0.85, 1.15) * (1.1 - 0.25 * u));
  }
  for (const [u, d] of [
    [0.34, [0.4, 0.5, 0.7]],
    [0.4, [0.2, 0.9, 0.3]],
    [0.44, [-0.2, 0.6, -0.8]],
    [0.6, [0.1, 1, 0.3]],
  ])
    leafOn(limbAt(u), Xd(...d), 0.14 * k, -1, true);
  leafOn(limbAt(1), Xd(1, 0.5, -0.2), 0.12 * k, -1, true);
  for (const [u, d, l, sh] of FORKS) {
    const q = limbAt(u),
      e = Xd(...d);
    B.bind = rider(q, e, { mass: 0.03, arm: l * 0.6, f: r.range(2.5, 3.5), zeta: 0.2, area: 0.04, gain: 0.5 });
    shoot(q, e, l * k, limbR(u) * sh, {
      n: l > 0.3 ? 5 : 4,
      size: 0.14,
      fine: l > 0.3 ? 0.6 : 1,
      sub: l > 0.33 ? 1 : 0,
    });
  }
  for (const [u, d, l] of [[0.39, [0.5, 0.7, 0.3], 0.05]]) {
    const q = limbAt(u);
    B.bind = still;
    wood(
      B,
      resample([q, madd(q, Xd(...d), l * k * 0.5), add(madd(q, Xd(...d), l * k), [0, 0.01, 0])], 4),
      (t) => mix(0.006, 0.003, t) * k,
      { ...bark, seg: 5 },
    );
  }
  for (const [u, , , , L] of TWIG_LEAVES) {
    const area = 0.7 * L * L;
    carried[segOf(u)] += area * PHYS.leafMass;
    sail[segOf(u)] += area;
  }
  const ph = constants(insp.phys);
  let soilH = null;
  if (inHouse)
    try {
      soilH = (await import('../../../gen/arch-wing-floor.js')).soilH;
    } catch (e) {}
  const cache = new Map(),
    soil = soilH
      ? (x, z) => {
          const i = Math.round(x / 0.02),
            j = Math.round(z / 0.02),
            key = i * 4096 + j;
          let v = cache.get(key);
          if (v === undefined) {
            const p = F.p([i * 0.02, 0, j * 0.02]);
            v = soilH(p[0], p[2]);
            cache.set(key, v);
          }
          return v;
        }
      : null;
  const ground = inHouse
    ? makeGround((p) => ap(Fi, p), soil)
    : (x, y, z, m = 0) => (y < floor + m ? [floor - y, 0, 1, 0] : null);
  const extra = TWIG_LEAVES.map(([u, x, y, z, L]) => ({
    u,
    d: [s * x, y, z],
    L,
    mass: 0.7 * L * L * PHYS.leafMass,
    area: 0.7 * L * L,
  }));
  const scene = (list) => {
    used.clear();
    const T = new Tree(),
      fol = new Foliage(T, ph.contact);
    const fronds = list.map((f, i) => {
      const S = actor([ferns[f.g || 0]], f.seat, norm([f.head[0], 0, f.head[1]]), {
        t: f.t,
        reach: f.reach ?? 0.3,
        roll: f.roll ?? 0.25,
        slope: f.slope ?? -0.3,
        only: f.only,
      });
      return S.rig(T, fol, 'f' + i, ph.fern, insp.stiffness ?? 1, insp.leafStiffness ?? 1);
    });
    if (fronds.length) T.build({ h: 1 / 480 });
    return build(
      { hero, hangR: heroR, hangP, hangEnd, knot, twigP, twigD, uT, riders, extra, fronds, T, fol, ground },
      insp,
      ph,
    );
  };
  if (insp.probe) return insp.probe({ scene, run, ferns, A0, hangP, eyeL, ground, measure, limbAt, limbR, riders });
  const W = scene(insp.layout || LAYOUT.fronds),
    fronds = W.fronds,
    A = fronds[0];
  for (const S of fronds) S.b0 = bone(S.bones);
  const simOpt = { fps, dur: 4.4, releaseAt: insp.releaseAt, mass: insp.mass, record: !insp.headless };
  const res = run(W, simOpt);
  if (insp.headless) return { W, R: res };
  const tm = { ...res.tm },
    end = res.m.end,
    hitP = res.hitP || aim,
    sim = res.rec;
  const impacts = Object.values(res.touch).map((c) => ({
    t: c.t0,
    p: c.p,
    type: 'brush',
    on: 'leaf',
    raw: c.peak,
    strength: 0.8,
  }));
  if (tm.land != null)
    impacts.push({
      t: tm.land,
      p: res.landP,
      type: 'bodyHit',
      on: 'ground',
      raw: res.m.vLand,
      strength: Math.min(1, res.m.vLand / 3),
    });
  impacts.sort((a, b) => a.t - b.t);
  const shift = E - (tm.hit ?? tm.release + 0.2),
    n = Math.round(D * fps) + 1;
  const rec = Array.from({ length: n }, (_, f) => sim[clamp(f - Math.round(shift * fps), 0, sim.length - 1)]);
  const riderIx = new Map(W.riders.map((o, i) => [o.ref, i]));
  for (const S of fronds) {
    const { g, pick, Ts } = S.m,
      Wm = mul(F.M, Ts);
    for (const part of g.built.parts) {
      const own = new Array(part.skin.length / 2).fill(null);
      for (const G of S.G) for (const l of G.list) if (l.part === part) own.fill(G, l.v0, l.v1);
      let v = -1;
      const K = S.stemK && S.stemK.part === part ? S.stemK : null;
      pack.add({ parts: [part] }, (id, t, pt) => {
        v++;
        if (id !== pick || (K && v >= K.v0 && v < K.v1)) return null;
        return [Wm, S.skin(t, own[v], ap(Ts, pt))];
      });
    }
    if (S.stemK) rachis(B, S, S.stemK);
  }
  const kept = insp.keep,
    kHit = kept?.hit || hitP,
    kEnd = kept?.end || end;
  const trail =
    kept?.trail || res.trace.filter((q, i) => q.state === 2 && i % 6 === 0 && q.t <= (tm.land ?? 9)).map((q) => q.x);
  const hides = (q) => {
    for (const c of trail) {
      const d = sub(c, eyeL),
        L = len(d),
        dn = scale(d, 1 / L),
        a = dot(sub(q, eyeL), dn);
      if (a < L + 0.02 && len(sub(q, madd(eyeL, dn, a))) < 0.1) return true;
    }
    for (const c of [
      lay,
      kHit,
      mix3(kHit, kEnd, 0.5),
      kEnd,
      add(kEnd, [0.15 * s * k, 0, 0]),
      twigRoot,
      add(lay, [0.3 * s * k, 0.1, -0.1]),
    ]) {
      const d = sub(c, eyeL),
        L = len(d),
        dn = scale(d, 1 / L),
        a = dot(sub(q, eyeL), dn);
      if (a > L + 0.02) continue;
      if (len(sub(q, madd(eyeL, dn, a))) < 0.16 * k) return true;
    }
    return false;
  };
  const idlers = [];
  const dress = (g, Tm, skip, stirK, maxY = 9) => {
    const map = g.B.nodes.map((nd, i) => {
      if (skip.includes(i)) return null;
      if (nd.kind !== 'frond') return [mul(F.M, Tm), still];
      const P = nd.pts.map((q) => ap(Tm, q));
      if (
        P.some(
          (q, j) =>
            j > 1 &&
            (hides(q) ||
              q[1] > maxY ||
              (pathD(q[0], q[2]) < -0.25 && q[1] < 0.3) ||
              (s * (q[0] - A0.at(0.3)[0]) > 0 && q[2] > A0.at(0.5)[2] - 0.5 * k && q[1] > 0.12 * k)),
        )
      )
        return null;
      const W = mul(F.M, Tm);
      if (r() < stirK) {
        const b = bone();
        idlers.push({
          b,
          base: P[0],
          ax: norm(cross(sub(P.at(-1), P[0]), UP)),
          f: stir(r, 0.006 * k),
          d: Math.max(0.2, len(sub(P.at(-1), P[0]))),
        });
        return Array.from({ length: 9 }, (_, j) => [W, [b, 0, (j / 8) ** 1.4]]);
      }
      return [W, still];
    });
    pack.add(g.built, (id, t) => {
      const m = map[id];
      return m && m.length === 9 ? m[Math.round(t * 8)] : m;
    });
  };
  dress(
    A0.m.g,
    A0.m.T,
    A0.m.g.B.nodes.map((nd, i) => (used.has(nd) ? i : -1)),
    0.3,
    seat[1] + 0.05 * k,
  );
  {
    const keep = [...used];
    used.add(A0.m.g.B.nodes[A0.m.pick]);
    for (const [x, y, z, hx, hz, t] of LAYOUT.back || [
      [0.14, 0.26, -0.2, -1, 0.15, 0.65],
      [0.3, 0.2, -0.05, -0.8, 0.6, 0.6],
    ]) {
      const S = actor([fernA, fernB], [x, y, z], norm([hx, 0, hz]), { t, reach: 0.3, roll: 0.2, slope: -0.3 });
      if (S.P.some((q, j) => j > 2 && trail.some((c) => len(sub(c, q)) < 0.12))) continue;
      const m = [mul(F.M, S.m.Ts), still];
      pack.add(S.m.g.built, (id) => (id === S.m.pick ? m : null));
    }
    used.clear();
    for (const u of keep) used.add(u);
  }
  const spots = [A0.m.R0, root];
  const company = tune.company ?? [
    ['athyrium', -1.15, -0.5, 0.4, 8],
    ['dryopteris', -0.55, -1.0, 0.4, 7],
  ];
  for (const [tx, x, z, hh, c] of company) {
    let q = null;
    for (let j = 0; j < 40; j++) {
      const d = 0.08 * Math.sqrt(j) * k,
        cand = X(x, 0, z);
      cand[0] += d * Math.cos(j * 2.4);
      cand[2] += d * Math.sin(j * 2.4);
      if (bed(cand[0], cand[2], 0.1) && spots.every((o) => Math.hypot(o[0] - cand[0], o[2] - cand[2]) > 0.3 * k)) {
        q = cand;
        break;
      }
    }
    if (!q) continue;
    q[1] = gy(q[0], q[2]) - 0.01;
    spots.push(q);
    dress(
      await grow({ taxon: tx, h: hh * k, cap: c * 1000, q: 0.8, age: r.range(0.5, 0.9) }),
      move(rot(UP, r() * 6.28), O, q),
      [],
      0.12,
    );
  }
  for (const [tx, x, z, hh, c] of tune.fore || []) {
    let q = null;
    for (let j = 0; j < 60; j++) {
      const d = 0.07 * Math.sqrt(j) * k,
        cand = X(x, 0, z);
      cand[0] += d * Math.cos(j * 2.4);
      cand[2] += d * Math.sin(j * 2.4);
      if (bed(cand[0], cand[2], 0.08) && Math.hypot(cand[0] - eyeL[0], cand[2] - eyeL[2]) > 0.9) {
        q = cand;
        break;
      }
    }
    if (!q) continue;
    q[1] = gy(q[0], q[2]) - 0.01;
    const g = await grow({ taxon: tx, h: hh * k, cap: c * 1000, q: 0.8, age: r.range(0.6, 0.9) }),
      Tm = move(rot(UP, r() * 6.28), O, q),
      W = mul(F.M, Tm);
    const map = g.B.nodes.map((nd) =>
      nd.kind === 'frond' && nd.pts.some((pt, j) => j > 1 && hides(ap(Tm, pt))) ? null : [W, still],
    );
    pack.add(g.built, (id) => map[id]);
  }
  for (const [x, z] of tune.cover || [
    [-0.9, -0.3],
    [-0.55, -0.75],
    [-0.7, -0.05],
    [-0.5, 0.05],
    [-0.4, -0.3],
    [-0.75, 0.3],
  ]) {
    const q = X(x, 0, z);
    if (!bed(q[0], q[2], 0.12)) continue;
    q[1] = gy(q[0], q[2]);
    const g = await grow({ species: 'cover', h: 0.07, r: 0.3 * k, cap: 3000, q: 0.7 }),
      Tm = move(rot(UP, r() * 6.28), O, q),
      m = [mul(F.M, Tm), still];
    const map = g.B.nodes.map((nd) =>
      nd.pts &&
      nd.pts.some((pt) => len(sub(ap(Tm, pt), A0.at(0.65))) < 0.22 * k || pathD(ap(Tm, pt)[0], ap(Tm, pt)[2]) < 0.02)
        ? null
        : m,
    );
    pack.add(g.built, (id) => (map[id] === undefined ? m : map[id]));
  }
  B.bind = still;
  (LAYOUT.fallen || [[-0.2, -0.06, 2.9, 0.5]]).forEach(([x, z, hd, worn], i) => {
    const q = [x, 0, z];
    for (
      let j = 0;
      j < 12 &&
      (Math.hypot(q[0] - end[0], q[2] - end[2]) < 0.16 ||
        trail.some((c) => c[1] < 0.1 && Math.hypot(q[0] - c[0], q[2] - c[2]) < 0.14));
      j++
    ) {
      q[0] -= 0.015;
      q[2] += i ? 0.005 : -0.015;
    }
    const S = heroShape(
        R0 * (i ? 0.95 : 0.9),
        300 + i,
        i
          ? { lg: 1.5, base: 1.0, sq: 0.85, full: 0.5, lop: 0.1 }
          : { lg: 1.8, base: 1.05, sq: 0.88, full: 0.1, lop: 0.08, la: 3 },
      ),
      fb = softFig(S, 950, 200);
    fb.set(m9(mul(rot(UP, hd), upright([1, -0.2, 0], 1.57))), [q[0], 0.035, q[2]]);
    for (let j = 0; j < 600; j++) {
      fb.begin(1 / 480);
      fb.ground(1 / 480, ground, ph.flesh);
      fb.finish(1 / 480);
    }
    drawFig(B, S, fb.matrix(), {
      ripe: 1,
      worn,
      skin: i ? 1 : 0,
      nu: 48,
      nv: 32,
      seed: 20 + i,
      split: i ? 0.8 : 0,
      bloom: 0.5,
      gain: insp.gain ?? 1,
    });
  });
  const Fb = W.F,
    com = Fb.com,
    NP = 12,
    pb0 = bone(NP),
    patches = [];
  for (let i = 0; i < NP; i++) {
    const y = 1 - (2 * (i + 0.5)) / NP,
      rr = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    patches.push([rr * Math.cos(a), y, rr * Math.sin(a)]);
  }
  const near2 = (d) => {
    let b = 0,
      m = -2,
      m2 = -2;
    patches.forEach((q, i) => {
      const v = dot(q, d);
      if (v > m) {
        m2 = m;
        m = v;
        b = i;
      } else if (v > m2) m2 = v;
    });
    return [b, m - m2];
  };
  const owner = Fb.hull.map((p) => near2(norm(p))[0]);
  B.bind = (p) => {
    const [b, gap] = near2(norm(sub(p, com)));
    return [pb0 + b, 1, clamp(0.55 + 6 * gap, 0.55, 1)];
  };
  drawFig(B, hero, ID, {
    ripe: 1,
    worn: 0.25,
    skin: 4,
    hero: true,
    nu: 80,
    nv: 52,
    look: 0.6,
    seed: 7,
    bloom: 0.8,
    split: 0,
    gain: insp.gain ?? 1,
  });
  const parts = [
    ...pack.parts().map((q) => ({ ...q, name: q.name.replace('brush', 'drop-fern') })),
    ...B.parts(F.M).map((q) => (q.name === 'drop-skin' ? { ...q, material: FIGSKIN } : q)),
  ];
  const frondTint = [];
  {
    const g = parts.find((q) => q.mat === 'leaf'),
      C = g.geometry.color,
      f_ = tune.fresh ?? [0.95, 1.05, 0.85];
    const Z = fronds.at(-1),
      g_ = [0.75, 0.92, 0.65];
    for (const S of fronds)
      frondTint.push([S.b0, S.bones, ...(S === A ? [...f_, 1, 1] : S === Z ? [...g_, 0.8, 0.75] : [1, 1, 1, 1, 1])]);
    for (let v = 0; v < C.length / 4; v++) {
      const b = g.bind[v * 3];
      if (b >= A.b0 && b < A.b0 + A.bones) for (let c = 0; c < 3; c++) C[v * 4 + c] *= f_[c];
      else if (Z !== A && b >= Z.b0 && b < Z.b0 + Z.bones) {
        for (let c = 0; c < 3; c++) C[v * 4 + c] *= g_[c];
        C[v * 4 + 3] *= 0.8;
        g.geometry.extra[v * 4 + 3] *= 0.75;
      }
    }
  }
  flick(fronds, sim, res.struck, fps, ground.height || (() => floor));
  const dent = new Float64Array(NP),
    keep = new Float64Array(NP);
  const sq = squash(sim, tm, res.m.vLand, fps, com, Fb.hull);
  for (const [fi, Q] of sim.entries()) {
    const st = Q.strain,
      Em = [st[0], st[3], st[4], st[3], st[1], st[5], st[4], st[5], st[2]],
      cur = new Float64Array(NP);
    let tot = 0;
    for (let i = 0; i < Q.dent.length; i++) if (Q.dent[i] > cur[owner[i]]) cur[owner[i]] = Q.dent[i];
    for (let i = 0; i < NP; i++) {
      keep[i] = Math.max(keep[i], cur[i] * 0.25);
      dent[i] = Math.max(cur[i], dent[i] * Math.exp(-1 / fps / 0.015), keep[i]);
      tot += dent[i];
    }
    Q.P = patches.map((d, i) => {
      const push = -dent[i] + 0.04 * (tot - dent[i]),
        M = [1 + Em[0], Em[1], Em[2], 0, Em[3], 1 + Em[4], Em[5], 0, Em[6], Em[7], 1 + Em[8], 0];
      for (let j = 0; j < 3; j++)
        M[4 * j + 3] = -(Em[3 * j] * com[0] + Em[3 * j + 1] * com[1] + Em[3 * j + 2] * com[2]) + d[j] * push;
      return mul(Q.M, M);
    });
    const S_ = sq(fi);
    if (S_) {
      Q.P = Q.P.map(S_);
      Q.M = S_(Q.M);
    }
  }
  const pose = new Float32Array(n * nb * 12),
    put = (f, b, Mx) => pose.set(mul(mul(F.M, Mx), Fi), (f * nb + b) * 12);
  for (let f = 0; f < n; f++) {
    const Q = rec[f],
      t = f / fps;
    pose.set(ID, f * nb * 12);
    put(f, 1, Q.M);
    Q.P.forEach((Mx, j) => put(f, pb0 + j, Mx));
    fronds.forEach((S, c) => Q.F[c].forEach((Mx, j) => put(f, S.b0 + j, Mx)));
    Q.L.forEach((Mx, j) => put(f, twig.b0 + j, Mx));
    riders.forEach((q) => {
      const [a, b] = q.idle(t),
        j = riderIx.get(q),
        Mx = j == null ? ID : Q.Rd[j],
        pv = ap(Mx, q.pivot);
      put(f, q.b, mul(move(rot(q.ax, a + 0.5 * b), pv, pv), Mx));
    });
    W.riders.forEach((o, j) => {
      if (o.small != null) put(f, smallB[o.small], Q.Rd[j]);
    });
    for (const I of idlers) {
      const [a, b] = I.f(t);
      put(f, I.b, move(mul(rot(I.ax, -a / I.d), rot(UP, (0.7 * b) / I.d)), I.base, I.base));
    }
  }
  for (const k in res.touch) tm['touch_' + k] = res.touch[k].t0;
  const timing = {};
  for (const q of Object.keys(tm).sort((a, b) => tm[a] - tm[b])) timing[q] = r3(tm[q] + shift + start);
  let tris = 0;
  for (const q of parts) tris += q.geometry.index.length / 3;
  const W3 = (q) => F.p(q).map(r3),
    M_ = measure(W, res);
  return playAct(
    {
      name: 'fig falls from a branch through fern fronds',
      kind: 'drop',
      start,
      end: start + D,
      fps,
      n,
      bones: nb,
      pose,
      free: [1, ...patches.map((_, i) => pb0 + i)],
      drops: new Float32Array(0),
      dIdx: new Int32Array(n + 1),
      peak: 0,
      spray: new Float32Array(0),
      impacts: impacts.map((e) => ({ ...e, t: r3(e.t + shift + start), p: W3(e.p) })),
      leaves: [],
      anchors: [],
      focus: { center: site.slice(), radius: r3(0.8 * k) },
      view: cam ? view : { eye: F.p([0, 1.1, 3.2]), at: site, fov: r3(2 * Math.atan((FW * 9) / 32 / 3.27)) },
      timing,
      metrics: {
        contactTime: M_.contactTime,
        dip: M_.fronds.map((f) => f.dip),
        figWidth: r3(2 * R),
        recoil: M_.branch.recoil,
        leaflets: fronds.reduce((a, f) => a + f.G.length, 0),
        hang: W3(hangP),
        hit: W3(hitP),
        rest: W3(end),
        trunk: W3(root),
        tris,
        bones: nb,
        phys: M_,
      },
      nodes: [],
      frondTint,
    },
    parts,
  );
}
