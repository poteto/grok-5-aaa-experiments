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
  vn3,
  flat,
  spline,
  QI,
  qmul,
  qconj,
  qrot,
  qax,
  qnorm,
  UP,
} from './util.js';
import { Tree, Rod, MAT } from './rod.js';
import { growBirch, walk, taper, twigs } from './grow.js';
import { SNOW, holdDepth, stations, cutSheath, lump } from './snow.js';
import { Mesh, K, tube } from './mesh.js';
import { Bake } from './bake.js';
import { Fall } from './fall.js';
import { AirSim } from './air.js';
import { rigRods, keyRods, meshRod, meshTwig, Sprays } from './wood.js';

export const BOUGH = {
  form: 'sapling',
  pre: 0.8,
  dur: 5.0,
  load: 1,
  depth: 0.065,
  sag: 1.2,
  keep: 0.3,
  shed: 1.0,
  crack: 2.6,
  gust: 5.0,
  wind: 0.9,
  zeta: 0.13,
  powder: 1,
  trunk: true,
};

function expect(r, H0, bridge, k) {
  const out = new Float64Array(r.n + 1);
  for (let j = 1; j <= r.n; j++) {
    const T = nrm(r.seg[j - 1]),
      h = holdDepth(r.rad[j], Math.min(Math.abs(T[1]), 0.6), H0, bridge),
      w = r.rad[j] + 0.5 * h + bridge * 0.6;
    out[j] = SNOW.rho * 1.55 * w * h * r.h[j - 1] * k * ss(r.level ? 0.05 : 0.3, r.level ? 0.3 : 0.5, j / r.n);
  }
  return out;
}

export function buildBough(cfg, env) {
  const C = { ...BOUGH, ...cfg },
    sc = C.scale || 1,
    R = rng((C.seed ?? 1) * 17 + 3),
    H = env.ground;
  const dir = flat(C.dir || [1, 0, 0]),
    side = [-dir[2], 0, dir[0]];
  const wd = C.windDir ? flat(C.windDir) : flat(env.wind || [0.8, 0, 0.6]);
  const pos = C.pos.slice();
  const limb = C.form === 'limb';
  const L = (C.length || (limb ? 2.4 : 3.0)) * sc;
  const H0 = C.depth * sc * C.load;
  const tStart = -C.pre,
    tEnd = C.dur;
  const grow = (r0) => {
    const Rg = rng((C.seed ?? 1) * 31 + 7),
      tree = new Tree();
    let g;
    if (limb) {
      const el = C.rise ?? 0.35,
        d0 = nrm([dir[0] * Math.cos(el), Math.sin(el), dir[2] * Math.cos(el)]);
      g = growBirch(tree, Rg, {
        root: pos,
        dir: d0,
        L,
        r0,
        n: 12,
        sc,
        limbs: 10,
        from: 0.18,
        limbLen: 0.45,
        up: 0.1,
        droop: 0.35,
        kink: 0.08,
        forkAt: 3,
        limbUp: 0.3,
        limbDroop: 0.9,
        shape: (d, b) => nrm([d[0], d[1] * 0.45 + 0.05, d[2]]),
        shape2: (d) => nrm([d[0], d[1] * 0.6, d[2]]),
        tw: { droop: 1.6 },
        rod: { zeta: C.zeta, keep: C.keep, maxBend: 1.6, drag: C.drag ?? 0.12 },
        limbRod: { zeta: C.zeta + 0.03, keep: C.keep },
      });
    } else {
      const root = [pos[0], H(pos[0], pos[2]), pos[2]],
        lean = C.lean ?? 0.35;
      const d0 = nrm([dir[0] * Math.sin(lean), Math.cos(lean), dir[2] * Math.sin(lean)]);
      g = growBirch(tree, Rg, {
        root,
        dir: d0,
        lean: dir,
        axis: nrm(cross(dir, [0, -1, 0])),
        L,
        r0,
        n: 14,
        sc,
        limbs: 12,
        from: 0.3,
        limbLen: 0.38,
        up: 0.0,
        droop: 0.0,
        kink: 0.06,
        forkAt: 4,
        density: 1.15,
        bend: (d, u, h) => qrot(qax(nrm(cross(dir, [0, -1, 0])), (((C.arch ?? 0.95) * h) / L) * (0.4 + 1.2 * u)), d),
        limbUp: 0.25,
        limbDroop: 1.0,
        tw: { droop: 1.5 },
        shape: (d, b, T) => {
          const s = dot(d, side);
          return nrm(
            add(add(mul(dir, 0.55), mul(side, (s < 0 ? -1 : 1) * (0.35 + Math.abs(s)))), [
              0,
              cl(d[1], -0.3, 0.45) * 0.8,
              0,
            ]),
          );
        },
        rod: { zeta: C.zeta, keep: C.keep, maxBend: 2.3, drag: C.drag ?? 0.12 },
        limbRod: { zeta: C.zeta + 0.03, keep: C.keep },
      });
    }
    for (const r of tree.rods) {
      const br = (r.level === 0 ? 0.026 : r.level === 1 ? 0.02 : 0.014) * sc * C.load;
      r.bridge = br;
      r.exp = expect(r, H0, br, C.massK ?? 1.25);
      for (let j = 1; j <= r.n; j++) if (r.exp[j] > 0) r.loads.push({ j, m: r.exp[j], on: 1 });
    }
    return { tree, g, Rg };
  };
  let r0 = (limb ? 0.0085 : 0.006) * L,
    B;
  const target = C.sag * (limb ? 0.7 : 1);
  for (let it = 0; it < 5; it++) {
    B = grow(r0);
    B.tree.gather();
    const m = B.g.main;
    m.prestress();
    m.th[0].fill(0.3 / m.n);
    let s = m.settle(40, 2.6);
    if (s < 0) s = 3;
    const soft = m.softness(),
      over = Math.max(s / target, soft / (C.soft ?? 0.75));
    if (Math.abs(over - 1) < 0.1 || it === 4) break;
    r0 *= cl(Math.pow(Math.max(over, 0.05), 0.28), 0.75, 1.4);
  }
  for (let it = 0; ; it++) {
    B = grow(r0);
    B.g.main.th[0].fill(0.3 / B.g.main.n);
    B.tree.settle({ keep: C.keep });
    const m = B.g.main;
    let s = 0;
    for (let i = 0; i < m.n; i++) s += m.th[0][i] + m.set[0][i];
    if (s > 0 || it > 3) break;
    r0 *= 1.12;
  }
  const { tree, g } = B,
    main = g.main;
  const loaded = tree.rods.map((r) => r.P.map((p) => p.slice())),
    loadedQ = tree.rods.map((r) => r.Q.slice());
  const bake = new Bake(tStart, tEnd, 30),
    wood = new Mesh(),
    snow = new Mesh();
  rigRods(tree, bake);
  const sprays = new Sprays(g.twigs, bake, R);
  const fall = new Fall({ seed: (C.seed ?? 1) + 5, ground: H, sc, amount: C.powder, budget: C.budget ?? 2600 });
  const groups = [];
  const twigAt = new Map();
  for (const t of g.twigs) {
    const k = t.rod.id * 100 + t.j;
    twigAt.set(k, (twigAt.get(k) || 0) + t.L);
  }
  for (const r of tree.rods) {
    r.loads0 = r.loads;
    r.loads = [];
    const P = loaded[r.id],
      sd = R() * 50;
    const s0 = r.level === 0 ? r.n * (limb ? 0.08 : 0.36) : 0.3,
      s1 = r.n;
    const gaps = r.level === 0 ? [[R.r(0.3, 0.7), R.r(0.03, 0.06)]] : [];
    const sh = stations(P, s0, s1, (r.level === 0 ? 0.032 : 0.036) * sc, (u, p, T, x) => {
      const s = s0 + (s1 - s0) * u,
        j = cl(Math.round(s), 0, r.n),
        rad = r.rad[j];
      const tw = Math.min(1.5, (twigAt.get(r.id * 100 + j) || 0) / sc);
      const steep = ss(0.55, 0.9, Math.abs(T[1]));
      let h = holdDepth(rad, T[1] * 0.6, H0, r.bridge * (0.8 + 0.5 * tw));
      h *= 0.7 + 0.6 * vn1((x * 3.2) / sc, sd);
      h *= 0.88 + 0.24 * vn1((x * 11) / sc, sd + 3);
      let env_ = ss(0, r.level ? 0.1 : 0.18, u) * (1 - 0.6 * ss(0.88, 1, u)) * (1 - 0.8 * steep);
      for (const [c, w] of gaps) env_ *= 0.45 + 0.55 * ss(w * 0.5, w * 1.5, Math.abs(u - c));
      h = Math.max(0.004 * sc, h * (0.12 + 0.88 * env_));
      const w =
        (rad * 1.1 + h * 0.85 + r.bridge * 0.6 * tw) * (0.8 + 0.45 * vn1((x * 4) / sc, sd + 7)) * (0.35 + 0.65 * env_);
      return {
        h,
        w: Math.max(w, rad * 1.2),
        r: rad,
        off: (vn1((x * 2.5) / sc, sd + 1) - 0.5) * h * 0.7,
        under: h * 0.25 * (0.4 + tw),
        lift: -h * 0.1,
      };
    });
    const pcs = cutSheath(R, sh, { piece: (r.level === 0 ? 0.13 : 0.11) * sc, sides: r.level === 0 ? 10 : 8 });
    r.cover = [s0, s1];
    let prev = null;
    for (const pc of pcs) {
      const j = cl(Math.round(pc.s), 1, r.n);
      const b = attachBody(fall, bake, snow, pc, r, j, loaded, loadedQ);
      if (prev) {
        b.prev = prev;
        prev.next = b;
      }
      prev = b;
      groups.push(b);
    }
  }
  for (const t of g.twigs) {
    if (t.depth > 1 || t.L < 0.14 * sc) continue;
    if (R() > (t.depth ? 0.2 : 0.7)) continue;
    const r = t.rod,
      q = loadedQ[r.id][t.j],
      o = r.P0[t.j],
      P = t.pts.map((p) => add(loaded[r.id][t.j], qrot(q, sub(p, o))));
    const sd = R() * 50,
      n = P.length - 1,
      hh = (t.depth ? 0.014 : 0.024) * sc * C.load * R.r(0.7, 1.3);
    if (Math.abs(nrm(sub(P[n], P[0]))[1]) > 0.8) continue;
    const sh = stations(P, 0.1, n * R.r(0.55, 0.9), 0.03 * sc, (u, p, T, x) => {
      const e = (1 - 0.75 * ss(0.5, 1, u)) * (0.6 + 0.4 * ss(0, 0.15, u)),
        h = Math.max(0.003, hh * e * (0.7 + 0.6 * vn1((x * 9) / sc, sd)) * (1 - 0.6 * ss(0.6, 1, Math.abs(T[1]))));
      return { h, w: h * 1.15 + 0.004, r: t.r0, lift: -h * 0.3, under: h * 0.35 };
    });
    for (const pc of cutSheath(R, sh, { piece: 0.11 * sc, sides: 6 })) {
      const b = attachBody(fall, bake, snow, pc, r, Math.max(1, t.j), loaded, loadedQ);
      b.twig = true;
      b.spray = t.spray;
      groups.push(b);
    }
  }
  let drawn = 0,
    planned = 0;
  for (const b of groups) drawn += b.m;
  for (const r of tree.rods) for (const e of r.exp) planned += e;
  const mk = planned / Math.max(drawn, 1e-6);
  for (const b of groups) {
    b.m = b.m0 = b.m * mk;
  }
  for (const b of groups) {
    b.load = { j: b.j, m: b.m * mk, w: b.m + 1e-6, on: 1 };
    b.rod.loads.push(b.load);
  }
  for (const r of tree.rods) {
    const mine = r.loads;
    r.loads = [];
    if (!mine.length) {
      r.loads = r.loads0;
      continue;
    }
    for (const l of mine) l.m = 0;
    for (const l0 of r.loads0) {
      let best = 1e9;
      for (const l of mine) best = Math.min(best, Math.abs(l.j - l0.j));
      const near = mine.filter((l) => Math.abs(l.j - l0.j) <= best + 0.5),
        w = near.reduce((a, l) => a + l.w, 0);
      for (const l of near) r.loads.push({ j: l0.j, m: (l0.m * l.w) / w, on: 1, src: l });
    }
    for (const l of r.loads) (l.src.parts ||= []).push(l);
  }
  tree.refreshLoads();
  for (const r of tree.rods) r.refresh();
  for (const b of groups) if (b.rad > 0.016 * sc) fall.fracture(b, bake, snow, b.pc.len > 0.14 * sc ? 3 : 2);
  for (const r of tree.rods)
    meshRod(wood, R, r, {
      sc,
      bury: !limb && !r.parent,
      white: limb ? 0.9 : 1,
      wk: limb ? 1.3 : 0.8 * Math.min(1, sc),
      snowy: (u) => (r.cover && u > r.cover[0] ? 0.8 : 0.2),
    });
  for (const t of g.twigs) meshTwig(wood, R, t, t.spray.bone.i);
  if (limb && C.trunk) growTrunk(wood, snow, fall, bake, R, pos, dir, H, sc, C);
  for (const b of groups) {
    const T = b.pc.T,
      slope = Math.asin(cl(Math.abs(T[1]), 0, 1));
    b.area = Math.max(1e-4, b.pc.len * Math.max(0.01, b.pc.w * 0.8));
    b.drive = Math.max(0.15, Math.sin(slope) - SNOW.mu * Math.cos(slope) + 0.35);
    b.str = cl(R.logn(1, 0.35), 0.5, 2.2);
    b.util = (SNOW.rho * G * b.pc.h * b.drive) / b.str;
    b.stay =
      C.shed < 1 &&
      !b.twig &&
      b.rod.level < 2 &&
      vn1(b.j * 0.35 + b.rod.id * 7.1, 3.3) > 1.02 - (1 - C.shed) * 3.5 - (b.j < b.rod.n * 0.55 ? 0.1 : -0.15);
    b.dmg = 0;
    b.tFail = Infinity;
  }
  const cand = groups.filter((b) => !b.twig && !b.stay && b.rod === main && b.j > main.n * 0.55);
  const pool = cand.length ? cand : groups.filter((b) => !b.stay);
  const first = pool.reduce((a, b) => (b.util * b.m > a.util * a.m ? b : a), pool[0]);
  if (first && !C.nofail) first.tFail = 0;
  if (C.nofail) for (const b of groups) b.stay = true;
  const uref = first ? SNOW.rho * first.pc.h : 5;
  const hz = 240,
    dt = 1 / hz,
    every = hz / 30;
  const gw = Math.min(0.45, C.pre * 0.6),
    pace = C.pace || 1;
  const gust = (t) =>
    1 +
    (C.gust / Math.max(C.wind, 0.1) - 1) * Math.exp(-(((t + 0.05) / gw) ** 2)) * (t < 0.6 ? 1 : 0) +
    0.15 * Math.sin(t * 1.7);
  const wind3 = [wd[0] * C.wind, 0, wd[2] * C.wind];
  let gnow = 1,
    tnow = 0;
  for (const r of tree.rods) r.sail = new Float64Array(r.n + 1);
  for (const t of g.twigs) t.rod.sail[t.j] += t.L * (t.r0 + t.r1);
  for (let i = tree.rods.length - 1; i > 0; i--) {
    const r = tree.rods[i];
    if (r.parent) for (let j = 0; j <= r.n; j++) r.parent.sail[r.at] += r.sail[j] + r.area[j];
  }
  let gk = 1;
  {
    const m = main.md[0],
      q = 0.5 * 1.34 * 1.1 * Math.max(0, C.gust * C.gust - C.wind * C.wind);
    let f = 0;
    for (let j = 1; j <= main.n; j++) f += dot(m.D[j], wd) * q * (main.area[j] + main.sail[j] + main.ms[j] * 0.04);
    gk = Math.min(1, (0.12 * m.Ke) / Math.max(Math.abs(f), 1e-6));
  }
  const ext = (r, j, f) => {
    const U = C.wind * gnow * (1 + 0.25 * Math.sin(tnow * 5 + r.id)),
      q = gk * 0.5 * 1.34 * 1.1 * (r.area[j] + r.sail[j] + r.ms[j] * 0.04) * Math.max(0, U * U - C.wind * C.wind);
    f[0] += wd[0] * q;
    f[2] += wd[2] * q;
  };
  if (first)
    for (let i = 0; i < 6; i++)
      fall.puff(
        0,
        (-0.55 + i * 0.09 + R() * 0.05) * Math.min(1, C.pre / 0.6),
        add(first.p, [0, -0.02, 0]),
        [0, -0.2, 0],
        0.0005,
        1 + i * 0.5,
        0.08,
        { r: 0.02 },
      );
  const fail = (b, t) => {
    if (b.state !== 0) return;
    const r = b.rod,
      v = r.V[b.j];
    const sgn = R() < 0.5 ? -1 : 1,
      X = qrot(b.q, b.pc.X),
      Tn = qrot(b.q, b.pc.T);
    const down = Tn[1] < 0 ? Tn : mul(Tn, -1);
    const sdir = nrm(add(mul(X, sgn), mul(flat(down), 0.8 * Math.abs(Tn[1]) + 0.1)));
    const T = b.twig ? 0.03 : R.r(0.06, 0.16);
    fall.release(b, t, v, [0, 0, 0], {
      T,
      dir: nrm([sdir[0], -0.3, sdir[2]]),
      push: 0.5,
      axis: nrm(cross(UP, sdir)),
      v: [0, 0, 0],
      d: [0, 0, 0],
      at: () => ({ p: bodyPos(b), q: bodyRot(b), n: qrot(bodyRot(b), b.pc.U), v: r.V[b.j] }),
    });
    b.tRel = t;
    b.hold = T;
    fall.puff(0, t, b.p, v, b.m * 0.03, 2, 0.2, { r: b.rad });
    for (const nb of [b.prev, b.next])
      if (nb && nb.state === 0 && !nb.stay)
        nb.tFail = Math.min(
          nb.tFail,
          t + (((b.pc.len + nb.pc.len) / 2 / (C.crack * sc)) * R.r(0.6, 1.8)) / 1 + (R() < 0.15 ? R.r(0.1, 0.3) : 0),
        );
  };
  if (first)
    for (const b of groups) {
      if (b === first || b.stay) continue;
      const d = len(sub(b.p, first.p)) / sc;
      b.tLate = 0.15 / pace + d / C.crack + (R.r(0, 0.3) * b.str + (R() < 0.1 ? R.r(0.4, 1.2) / pace : 0)) / pace;
    }
  const nSteps = Math.round((tEnd - tStart) * hz);
  let tipMax = 0;
  const tip0 = main.P[main.n].slice();
  let peakA = 0;
  for (const r of tree.rods) {
    const m = r.md[0];
    const q0 = r.q[0];
    m.lim = [Math.min(q0, 0) - Math.max(0.7, Math.abs(q0) * 0.8) - 0.1, Math.max(q0, 0) + 0.5];
    for (let k = 1; k < r.md.length; k++) r.md[k].lim = [-0.6, 0.6];
  }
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
  for (let s = 1; s <= nSteps; s++) {
    const t = tStart + s * dt;
    tnow = t;
    gnow = gust(t);
    const late = ss(tEnd - 1.5, tEnd - 0.2, t) * 0.8;
    for (const r of tree.rods) r.zAdd = late;
    tree.step(dt, t < 1.5 ? ext : null);
    sprays.step(dt);
    let changed = false;
    for (const b of groups) {
      if (b.state === 0) {
        if (t >= b.tFail) {
          fail(b, t);
          continue;
        }
        if (t > 0 && !b.stay) {
          const a = len(b.rod.Acc[b.j]);
          peakA = Math.max(peakA, a);
          const stress = SNOW.rho * Math.max(b.pc.h, 0.02) * a,
            cap = SNOW.coh * b.str * (b.twig ? 0.5 : 0.8);
          if (stress > cap * 0.5) b.dmg += (stress / cap - 0.5) * dt * 12;
          if (b.dmg > 1 || t > b.tLate) fail(b, t);
        }
      } else if (b.load.on > 0) {
        b.load.on = Math.max(0, 1 - (t - b.tRel) / (b.hold + 0.03));
        for (const l of b.load.parts || []) l.on = b.load.on;
        changed = true;
      }
    }
    if (changed && s % 4 === 0) {
      tree.refreshLoads();
    } else if (changed) tree.pending = true;
    if (!changed && tree.pending) {
      tree.refreshLoads();
      tree.pending = false;
    }
    fall.step(t, dt, wind3);
    tipMax = Math.max(tipMax, len(sub(main.P[main.n], tip0)));
    if (s % every === 0) record(s / every);
  }
  void uref;
  const air = runAir(fall, { H, wd, C, sc, gust, tStart, tEnd, seed: C.seed ?? 1 });
  const B2 = bake.finish();
  const stats = {
    form: C.form,
    L: +L.toFixed(2),
    r0mm: +(r0 * 1000).toFixed(1),
    woodKg: +main.total().toFixed(2),
    snowKg: +planned.toFixed(2),
    drawnKg: +drawn.toFixed(2),
    fLoaded: +main.f0.toFixed(2),
    fBare: +(main.md[0].w / 6.283).toFixed(2),
    sagM: +len(sub(tip0, main.P0[main.n])).toFixed(2),
    reboundM: +tipMax.toFixed(2),
    riseM: +len(sub(main.P[main.n], tip0)).toFixed(2),
    pieces: groups.length,
    ...fall.stats,
    mass: +fall.stats.mass.toFixed(2),
    air: +fall.stats.air.toFixed(3),
    peakA: Math.round(peakA),
    parcels: air.parts.length,
    tris: (wood.ni + snow.ni) / 3,
    rods: tree.rods.length,
    twigs: g.twigs.length,
  };
  return finishEvent('bough', C, B2, wood, snow, fall, air, stats, {
    focus: mix(tip0, main.P[main.n >> 1], 0.5),
    tStart,
    tEnd,
  });
}

export function attachBody(fall, bake, mesh, pc, r, j, loaded, loadedQ) {
  const b = fall.add(pc, bake, mesh, { rod: r, j });
  b.qi = qconj(loadedQ[r.id][j]);
  b.rel = qrot(b.qi, sub(pc.c, loaded[r.id][j]));
  return b;
}
export const bodyRot = (b) => qmul(b.rod.Q[b.j], b.qi);
export const bodyPos = (b) => add(b.rod.P[b.j], qrot(b.rod.Q[b.j], b.rel));

export function runAir(fall, { H, wd, C, sc, gust, tStart, tEnd, seed }) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const e of fall.emits)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], e.p[k]);
      hi[k] = Math.max(hi[k], e.p[k]);
    }
  if (!fall.emits.length) return { parts: [], hz: 15 };
  const drift = C.wind * 2.5,
    pad = 0.5 * sc;
  for (const k of [0, 2]) {
    lo[k] -= pad + Math.max(0, -wd[k]) * drift;
    hi[k] += pad + Math.max(0, wd[k]) * drift;
  }
  lo[1] -= 0.3;
  hi[1] += 0.6 * sc;
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const air = new AirSim({
    wind: [wd[0] * C.wind, wd[2] * C.wind],
    gust: (t) => 1 + 0.5 * (gust(t) - 1),
    ground: H,
    lo,
    hi,
    cell: ext / 22,
    seed,
    scale: sc,
  });
  fall.fill(air, { life: C.life ?? 2.4 });
  for (const q of air.parts) q.life = Math.min(q.life, tEnd - q.t - 0.05);
  air.parts = air.parts.filter((q) => q.life > 0.1);
  air.run(Math.max(tStart, Math.min(...air.parts.map((q) => q.t), 0) - 0.02), tEnd);
  return air;
}

export function finishEvent(kind, C, bake, wood, snow, fall, air, stats, x) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const grow = (p) => {
    for (let k = 0; k < 3; k++) {
      if (p[k] < lo[k]) lo[k] = p[k];
      if (p[k] > hi[k]) hi[k] = p[k];
    }
  };
  for (let i = 0; i < wood.nv; i += 7) grow(wood.pos(i));
  for (const q of air.parts) for (let i = 0; i < q.tr.length; i += 9) grow([q.tr[i], q.tr[i + 1], q.tr[i + 2]]);
  for (const b of fall.bodies) grow(b.p);
  return { kind, cfg: C, bake, wood: wood.done(), snow: snow.done(), air, marks: fall.marks, stats, lo, hi, ...x };
}

function growTrunk(wood, snow, fall, bake, R, pos, dir, H, sc, C) {
  const rt = (C.trunkR || 0.09) * sc,
    base = ma(pos, dir, -rt * 0.8),
    gy = H(base[0], base[2]);
  const top = Math.max(pos[1] + 6 * sc, gy + 8 * sc),
    n = 16,
    Ht = top - gy + 0.3;
  const P = walk(R, [base[0], gy - 0.3, base[2]], nrm([dir[0] * 0.04, 1, dir[2] * 0.04]), Ht, n, {
    kink: 0.03,
    every: 3,
    wander: 0.01,
    up: 0.2,
  });
  const k = ((pos[1] - P[0][1]) / Ht) * n,
    at = spline(P, k),
    off = [base[0] - at[0], 0, base[2] - at[2]];
  const Q = P.map((p) => add(p, off));
  const r = new Rod(Q, taper(n, rt * 1.15, rt * 0.6), MAT.birch);
  r.level = 0;
  r.seed = R();
  r.kids = [{ at: Math.round(k), seg: [dir], rad: [rt * 0.4] }];
  const b = bake.bone([0, 0, 0]);
  bake.key(b, 0, [0, 0, 0]);
  r.bones = Q.map(() => b);
  meshRod(wood, R, r, { sc: sc * 2, white: 1.2 });
}
