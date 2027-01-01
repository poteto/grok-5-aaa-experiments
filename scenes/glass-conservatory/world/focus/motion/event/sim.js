import { add, sub, scale, madd, dot, cross, len, norm, mix3 } from '../../../gen/plants-flora.js';
import { Tree, G } from './tree.js';

import { organ, tune, attach, along } from './plant.js';
import { softFig, m9 } from './figbody.js';
import { FERN } from './frond.js';
import { Surround } from './collide.js';
import { GUST, Air } from './gust.js';
import { twigFlare } from './extras.js';

const UP = [0, 1, 0];

export const PHYS = {
  density: 950,
  twig: { E: 3.0e9, rho: 900, gamma: 7, zeta: 0.14, kappa: 0.5, qref: 0.15 },
  twigLeaf: { zeta: 0.14, d: 0.003, len: 0.045, E: 1.0e8, vary: 0.4, stalkD: 0.0035, stalkL: 0.015, stalkZeta: 0.08 },
  fern: FERN,
  contact: { k: 700, zeta: 0.8, mu: 0.5 },
  flesh: { kf: 1.2e7, loss: 0.6, damp: 0.3, v0: 0.02, mu: 0.75, roll: 0.0009, rollV: 0.0002 },
  soft: { E: 1.2e5, zeta: 0.3 },
  around: { k: 60, kg: 200, zeta: 0.7, mu: 0.5 },
  gust: GUST,
  release: 0.9,
};
export function constants(o = {}) {
  const ph = JSON.parse(JSON.stringify(PHYS));
  for (const k in o) ph[k] = typeof ph[k] === 'object' ? { ...ph[k], ...o[k] } : o[k];
  return ph;
}

export function build(S, opt = {}, ph = constants(opt.phys)) {
  const h = 1 / (opt.rate || 480),
    km = opt.mass ?? 1,
    kb = opt.branchStiffness ?? 1;
  const F = softFig(S.hero, ph.density);
  F.scaleMass(km);
  F.set(m9(S.hangR), S.hangP);
  const B = new Tree();
  const nT = S.twigP.length - 1,
    flare = ph.twig.flare === false ? () => 1 : twigFlare;
  const eiT = (t) => (ph.twig.E * Math.PI * (0.5 * S.twigD(t) * flare(t)) ** 4) / 4;
  const eiJ = (u) => {
    const i = Math.floor(u * nT),
      a = Math.max(0, (i - 0.5) / nT),
      b = (i + 0.5) / nT;
    let c = 0;
    for (let j = 0; j < 16; j++) c += 1 / eiT(a + ((b - a) * (j + 0.5)) / 16);
    return 16 / c;
  };
  const twig = organ(B, null, S.twigP, nT, {
    ...ph.twig,
    radius: (u) => 0.5 * S.twigD(u) * flare(u),
    ei: eiJ,
    kScale: kb,
    up: UP,
    hard: 0.5,
  });
  const riders = [],
    TL = ph.twigLeaf,
    kPet = (TL.E * Math.PI * TL.d ** 4) / 64 / TL.len,
    kFig = (TL.E * Math.PI * TL.stalkD ** 4) / 64 / TL.stalkL,
    vr = (x) => 1 + TL.vary * (2 * ((x * 0.618034) % 1) - 1);
  const carry = (u, pivot, d, arm, mass, area, k, zeta, ref) => {
    const dir = norm(d),
      up = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : UP;
    const O = organ(B, null, [pivot, madd(pivot, dir, 2 * arm)], 1, {
      parent: twig.id(u),
      up,
      radius: () => 0,
      ei: () => 1,
      rho: 0,
      gamma: 3,
      zeta,
      base: 1,
      hard: 1.5,
      alpha: 0.1,
    });
    const l = O.links[0],
      I = (mass * arm * arm) / 3;
    l.mass = mass;
    l.com = madd(pivot, dir, arm);
    l.inertia = [I * 0.3 + 1e-8, I, I];
    l.k = [k / 3, k * 1.5, k];
    l.area = area;
    O.mass = mass;
    O.sail = area;
    attach(twig, u, O);
    O.ref = ref;
    riders.push(O);
    return O;
  };
  for (const q of S.riders)
    if (q.on >= 0) {
      const arm = q.fig ? q.arm : q.arm * 0.6,
        mass = q.shape ? softFig(q.shape, ph.density, 240).m : q.mass;
      const O = carry(
        q.on,
        q.pivot,
        q.d,
        arm,
        mass,
        q.fig ? 0 : q.area,
        q.fig ? kFig : kPet * (arm / 0.06) ** 2 * kb * vr(riders.length + 1.3),
        q.fig ? TL.stalkZeta : TL.zeta * vr(riders.length + 7.1),
        q,
      );
      if (q.fig) O.sail = q.area;
    }
  S.extra.forEach((e, i) => {
    carry(
      e.u,
      along(S.twigP, e.u),
      e.d,
      e.L * 0.6,
      e.mass,
      e.area,
      kPet * (e.L / 0.1) ** 2 * kb * vr(i + 3.7),
      TL.zeta * vr(i + 5.9),
      null,
    ).small = i;
  });
  tune(twig);
  const lastId = twig.id(S.uT - 1e-3),
    arm = sub(F.x, S.hangEnd),
    armL = len(arm),
    kS = 0.2;
  const held = B.add({
    parent: lastId,
    o: S.hangEnd,
    x: scale(arm, 1 / armL),
    y: Math.abs(arm[1] / armL) > 0.95 ? [1, 0, 0] : UP,
    len: armL,
    mass: F.m,
    com: F.x.slice(),
    inertia: [F.I[1], F.I[0], F.I[2]],
    k: [kS / 4, kS, kS],
    zeta: 0.3,
    w: Math.sqrt(kS / (F.m * armL * armL)),
    hard: 0,
  });
  B.build({ h });
  const around =
    S.fronds.length && opt.around !== false ? new Surround(S.T, S.fol, S.fronds, S.ground, ph.around) : null;
  const sh = ph.gust.leaf ?? 1,
    airB = new Air(
      B,
      [
        ...riders.flatMap((o) => {
          const l = o.links[0];
          if (o.ref?.fig || sh >= 1) return [{ i: o.ids[0], A: o.sail, p: l.com }];
          return [
            { i: o.ids[0], A: o.sail * sh, p: l.com },
            { i: l.parent, A: o.sail * (1 - sh), p: l.o },
          ];
        }),
        { i: held, A: Math.PI * F.Rm ** 2, p: F.x.slice(), held: true },
      ],
      ph.gust,
    );
  return { S, ph, F, B, twig, riders, lastId, held, h, T: S.T, fol: S.fol, fronds: S.fronds, around, airB };
}

export function run(W, opt = {}) {
  const { ph, F, B, T, fol, twig, fronds, lastId, held, h, S } = W,
    ground = S.ground;
  const fps = opt.fps || 60,
    per = Math.round(1 / fps / h),
    dur = opt.dur || 3.6,
    steps = Math.round(dur / h);
  const knot = S.hangEnd;
  let state = 0;
  const tm = {},
    rec = [],
    trace = [],
    touch = {};
  let rolled = 0,
    vSide = 0,
    armSum = 0,
    armJ = 0,
    upLand = 0,
    turned = 0,
    contact = 0,
    peakF = 0,
    vHit = 0,
    vLand = 0,
    maxDepth = 0,
    maxStrain = 0,
    hop = 0,
    yLand = 0,
    hitP = null,
    landP = null;
  const nf = fronds.length,
    dip = fronds.map(() => 0),
    tipDip = fronds.map(() => 0),
    twist = fronds.map(() => 0),
    side = fronds.map(() => 0),
    rise = fronds.map(() => 0),
    low = fronds.map(() => 9);
  let recoil = 0,
    flap = 0,
    awake = false,
    shake = 0,
    leafSwing = 0,
    figSwing = 0;
  const tR = opt.releaseAt ?? ph.release,
    windy = ph.gust.speed > 0,
    M0 = Array.from(F.M),
    x0 = F.x.slice();
  const struck = new Map();
  const dmax = new Float32Array(F.dent.length);
  const snap = () => ({
    F: fronds.map((f) => f.pose()),
    L: twig.ids.map((i) => B.matrix(i)),
    Rd: W.riders.map((o) => B.matrix(o.ids[0])),
    M: F.matrix(),
    strain: Array.from(F.strain),
    dent: dmax.slice(),
  });
  for (let s = 0; s <= steps; s++) {
    const t = s * h;
    if (s % per === 0) {
      if (opt.record !== false) {
        rec.push(snap());
        if (!F.asleep) dmax.fill(0);
      }
      trace.push({
        t,
        x: F.x.slice(),
        v: F.v.slice(),
        f: fol.force,
        by: { ...fol.by },
        g: F.gload,
        b: B.at(lastId, knot),
        mids: fronds.map((o) => o.now(o.seat)),
        tips: fronds.map((o) => o.now(1)),
        state,
      });
    }
    if (windy) W.airB.push(t - tR);
    if (state === 0) {
      if (t >= tR) {
        state = 2;
        tm.release = t;
        if (windy) {
          B.velocities();
          F.v = B.velAt(held, F.x);
          F.w = [B.vel[6 * held], B.vel[6 * held + 1], B.vel[6 * held + 2]];
          W.airB.L = W.airB.L.filter((q) => !q.held);
        }
        B.ms[held] = 1e-4;
        B.ks[held] = 1e-3;
        B.ps[held] = 0;
        B.v.fill(0, 3 * held, 3 * held + 3);
      } else if (windy) {
        B.step(h);
        const D = B.D,
          q = 9 * held;
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++)
            F.M[3 * i + j] = D[q + 3 * i] * M0[j] + D[q + 3 * i + 1] * M0[3 + j] + D[q + 3 * i + 2] * M0[6 + j];
        F.x = B.at(held, x0);
        shake = Math.max(shake, len(sub(B.at(lastId, knot), knot)));
      }
      continue;
    }
    B.step(h);
    F.begin(h);
    if (!awake && state === 2 && nf) awake = true;
    if (awake && !F.asleep) {
      T.begin(h);
      T.open();
      W.around?.solve(h);
      const sp = len(F.v),
        f = fol.solve(F, h);
      if (f > 0 && tm.land == null) {
        if (tm.hit == null) {
          tm.hit = t;
          vHit = sp;
          hitP = F.x.slice();
        }
        contact += h;
        peakF = Math.max(peakF, f);
        for (const k in fol.by) {
          const c = (touch[k] ||= {
            t0: t,
            t1: t,
            dur: 0,
            peak: 0,
            p: F.x.slice(),
            u: fronds[+k.slice(1)].nearest(F.x),
          });
          c.t1 = t;
          c.dur += h;
          c.peak = Math.max(c.peak, fol.by[k]);
          const i = +k.slice(1);
          low[i] = Math.min(low[i], F.x[1]);
          rise[i] = Math.max(rise[i], F.x[1] - low[i]);
        }
        for (const c of fol.last) if (c.jn > 0 && !struck.has(c.i)) struck.set(c.i, t);
      }
      T.finish();
    } else if (awake) {
      fol.force = 0;
      fol.by = {};
      T.begin(h);
      T.open();
      W.around?.solve(h);
      T.finish();
    }
    const vy = -F.v[1],
      vh = Math.hypot(F.v[0], F.v[2]),
      wh = Math.hypot(F.w[0], F.w[2]),
      d = F.ground(h, ground, ph.flesh);
    if (d > 0) {
      if (tm.land == null) {
        tm.land = t;
        vLand = vy;
        yLand = F.x[1];
        landP = F.x.slice();
        upLand = Math.abs(F.M[4]);
        vSide = vh;
      }
      maxDepth = Math.max(maxDepth, d);
      armSum += (ph.flesh.roll + ph.flesh.rollV * wh) * F.gload;
      armJ += F.gload;
      for (let i = 0; i < dmax.length; i++) if (F.dent[i] > dmax[i]) dmax[i] = F.dent[i];
      if (len(F.v) < 0.015 && len(F.w) < 0.5) {
        F.calm += h;
        if (F.calm > 0.2) {
          F.asleep = true;
          F.v = [0, 0, 0];
          F.w = [0, 0, 0];
          tm.rest = t - 0.2;
        }
      } else F.calm = 0;
    } else if (tm.land != null && !F.asleep) hop = Math.max(hop, F.x[1] - yLand);
    if (tm.land != null && !F.asleep) {
      turned += len(F.w) * h;
      rolled += Math.hypot(F.v[0], F.v[2]) * h;
    }
    F.finish(h, ph.soft);
    for (let j = 0; j < 6; j++) maxStrain = Math.max(maxStrain, Math.abs(F.strain[j]));
    if (s % 4 === 0) {
      recoil = Math.max(recoil, B.at(lastId, knot)[1] - knot[1]);
      for (const o of W.riders) {
        const a = 3 * o.ids[0],
          q = Math.hypot(B.th[a], B.th[a + 1], B.th[a + 2]);
        if (o.ref?.fig) figSwing = Math.max(figSwing, q);
        else leafSwing = Math.max(leafSwing, q);
      }
      if (awake)
        fronds.forEach((o, i) => {
          const u = touch[o.tag]?.u ?? o.seat,
            m = o.now(u),
            m0 = o.at(u);
          dip[i] = Math.max(dip[i], m0[1] - m[1]);
          tipDip[i] = Math.max(tipDip[i], o.at(1)[1] - o.now(1)[1]);
          side[i] = Math.max(side[i], Math.hypot(m[0] - m0[0], m[2] - m0[2]));
          let tw = 0;
          for (const k of o.O.ids) tw += T.angles(k)[0];
          twist[i] = Math.max(twist[i], Math.abs(tw));
          if (s % 16 === 0)
            for (const p of o.G) {
              let a = 0;
              for (const k of p.ids) a += T.angles(k)[2];
              flap = Math.max(flap, Math.abs(a));
            }
        });
    }
    if (opt.until && (tm.rest != null || (opt.until === 2 && tm.land != null))) break;
  }
  return {
    tm,
    rec,
    trace,
    touch,
    struck,
    fps,
    hitP,
    landP,
    m: {
      contact,
      peakF,
      vHit,
      vLand,
      maxDepth,
      maxStrain,
      hop,
      dip,
      tipDip,
      twist,
      side,
      rise,
      recoil,
      flap,
      upLand,
      turned,
      rolled,
      vSide,
      shake,
      leafSwing,
      figSwing,
      arm: armJ ? armSum / armJ : 0,
      end: F.x.slice(),
      around: W.around ? { ...W.around.stats } : null,
    },
  };
}

export function ringFreq(tr, get, t0 = 0, floor = 0.001, most = 6) {
  const z = [];
  let prev = null,
    amp = 0;
  for (const q of tr) {
    if (q.t < t0) continue;
    const v = get(q);
    amp = Math.max(amp, Math.abs(v));
    if (prev && prev[1] * v < 0) {
      if (amp < floor) break;
      z.push(prev[0] + ((q.t - prev[0]) * prev[1]) / (prev[1] - v));
      amp = 0;
    }
    prev = [q.t, v];
  }
  const n = Math.min(z.length - 1, most);
  return n >= 2 ? n / 2 / (z[n] - z[0]) : 0;
}
const lowest = (tr, get, t0) => {
  let b = Infinity,
    t = t0;
  for (const q of tr)
    if (q.t >= t0 && q.t < t0 + 0.6 && get(q) < b) {
      b = get(q);
      t = q.t;
    }
  return t;
};
const r3 = (x) => Math.round(x * 1000) / 1000,
  sig = (x) => +(+x).toPrecision(3);
export function measure(W, R) {
  const { F, B, T, twig, fronds, ph, S } = W,
    m = R.m,
    last = R.trace.at(-1),
    fig2 = W.riders.find((o) => o.ref?.fig);
  const tail = R.trace.filter((q) => q.t > last.t - 1),
    yT = tail.reduce((a, q) => a + q.b[1], 0) / tail.length;
  const fT = R.tm.release != null ? ringFreq(R.trace, (q) => q.b[1] - yT, R.tm.release, 0.0015) : 0;
  return {
    fruit: { mass: sig(F.m), width: r3(2 * S.hero.R), length: r3(S.hero.y1 - S.hero.y0) },
    branch: {
      L: r3(twig.L),
      mass: sig(twig.total),
      diam: [sig(S.twigD(0)), sig(S.twigD(1))],
      flare: sig(S.twigD(0) * twigFlare(0)),
      EI: sig(twig.links[1].ei),
      k: sig(B.stiffness(W.lastId, S.hangEnd, UP)),
      f: sig(fT),
      fEst: sig(twig.w / 6.2832),
      fig2: fig2 ? sig(fig2.mass) : 0,
      zeta: ph.twig.zeta,
      recoil: r3(m.recoil),
      leaves: W.riders.length,
      leafF: sig(W.riders.at(-1).w / 6.2832),
    },
    fronds: fronds.map((o, i) => {
      const c = R.touch[o.tag],
        lf = o.G[o.G.length >> 1],
        u = c ? c.u : o.seat;
      return {
        L: r3(o.L),
        mass: sig(o.mass),
        diam: [sig(o.diam), sig(2 * o.radius(u))],
        EI: sig(o.EI),
        at: r3(u),
        k: sig(T.stiffness(o.O.id(u), o.at(u), UP)),
        f: sig(
          c
            ? ringFreq(
                R.trace,
                (q) => q.tips[i][1] - o.at(1)[1],
                lowest(R.trace, (q) => q.tips[i][1], c.t0),
                0.006,
                4,
              )
            : 0,
        ),
        fEst: sig(o.O.w / 6.2832),
        zeta: ph.fern.zeta,
        pinnae: o.G.length,
        pinna: { L: r3(lf.L), mass: sig(lf.mass), EI: sig(lf.links[0].ei), f: sig(lf.w / 6.2832) },
        contact: c ? r3(c.dur) : 0,
        from: c ? r3(c.t0) : null,
        to: c ? r3(c.t1) : null,
        peak: c ? sig(c.peak) : 0,
        dip: r3(m.dip[i]),
        tipDip: r3(m.tipDip[i]),
        side: r3(m.side[i]),
        twistDeg: r3(m.twist[i] * 57.3),
        rise: r3(m.rise[i]),
      };
    }),
    contactTime: r3(m.contact),
    hitSpeed: sig(m.vHit),
    landSpeed: sig(m.vLand),
    peakForce: sig(m.peakF),
    squash: +m.maxDepth.toFixed(4),
    strain: r3(m.maxStrain),
    bounce: r3(m.hop),
    pinnaDeg: r3(m.flap * 57.3),
    turnedDeg: r3(m.turned * 57.3),
    rolled: r3(m.rolled),
    net: R.landP ? r3(Math.hypot(m.end[0] - R.landP[0], m.end[2] - R.landP[2])) : 0,
    landSide: sig(m.vSide),
    shake: r3(m.shake),
    leafDeg: r3(m.leafSwing * 57.3),
    fig2Deg: r3(m.figSwing * 57.3),
    rollArm: sig(m.arm),
    landTilt: r3(Math.asin(Math.min(1, m.upLand)) * 57.3),
    around: m.around && {
      ground: r3(m.around.ground),
      between: r3(m.around.between),
      peakG: sig(m.around.peakG),
      peakB: sig(m.around.peakB),
      skipped: m.around.skipped,
    },
    times: Object.fromEntries(Object.entries(R.tm).map(([k, v]) => [k, r3(v)])),
    end: m.end.map(r3),
  };
}
