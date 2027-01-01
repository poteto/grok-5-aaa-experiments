import {
  add,
  sub,
  scale,
  len,
  norm,
  dot,
  mix3,
  lerp,
  smoothstep,
  smootherstep,
  clamp,
  qRot,
} from '../../engine/math.js';
import { standAt, defaultControls, fwdOf } from './pose.js';
import { SINK, offsetXZ } from './motion.js';
import { bump } from './pounce_curves.js';

export function legInfo(skel, l) {
  const g = skel.legs[l],
    ch = g.chain,
    o = g.fore ? 1 : 0,
    B = skel.bones;
  const l1 = B[ch[o]].len,
    l2 = B[ch[o + 1]].len,
    l3 = B[ch[o + 2]].len;
  const root = B[ch[o]].head,
    ball = g.joints.ball;
  return {
    name: l,
    fore: g.fore,
    side: g.side,
    root,
    ball,
    bone: skel.index[g.fore ? 'chest' : 'pelvis'],
    l1,
    l2,
    l3,
    L: l1 + l2 + l3,
    stand: len(sub(ball, root)),
    chain: ch.slice(o),
  };
}

export function calibrateHock(skel, solver, g) {
  const c = defaultControls(skel);
  const [, , k, t] = g.chain;
  const probe = (dx, flex) => {
    Object.assign(c.legs[g.name], { target: [g.root[0] + dx, g.root[1] - 0.6 * g.L, g.root[2]], flex, planted: 0 });
    const T = solver.solve(c),
      d = sub(T[t].p, T[k].p);
    return Math.atan2(d[0], -d[1]);
  };
  const off0 = g.ball[0] - g.root[0],
    a0 = probe(off0, 0);
  g.hock = { off0, a0, perFlex: (probe(off0, 0.2) - a0) / 0.2 || -1, perOff: (probe(off0 + 0.05, 0) - a0) / 0.05 };
}

export function hockFlex(solver, T, c, g, target, toeFree, ang) {
  const { off0, a0, perFlex, perOff } = g.hock,
    q = T[g.bone].q;
  const rel = sub(target, solver.carry(T, g.bone, g.root));
  const up = norm(mix3([0, 1, 0], qRot(q, [0, 1, 0]), clamp(toeFree, 0, 1)));
  const F = fwdOf(c.heading),
    f0 = norm(sub(F, scale(up, dot(F, up))));
  return (ang - a0 - g.hock.perOff * clamp(dot(rel, f0) - off0, -0.25, 0.25)) / perFlex;
}

export function freePose(solver, T, c, g, [ang, reach, out, flex, toe, free = 1, up = 0]) {
  const R = solver.carry(T, g.bone, g.root);
  const q = T[g.bone].q,
    r = reach * g.L;
  let d = qRot(q, [Math.sin(ang) * r, -Math.cos(ang) * r, g.side * out]);
  if (up > 0) {
    const ch = Math.cos(c.heading),
      sh = Math.sin(c.heading),
      fx = Math.sin(ang) * r,
      fz = g.side * out;
    const w = [ch * fx - sh * fz, -Math.cos(ang) * r, sh * fx + ch * fz];
    d = mix3(d, w, up);
    const l = len(d) || 1,
      want = Math.hypot(r, out);
    d = scale(d, want / l);
  }
  const target = add(R, d);
  if (g.hock) {
    const U = norm(mix3([0, 1, 0], qRot(q, [0, 1, 0]), clamp(free, 0, 1)));
    const F = fwdOf(c.heading),
      f0 = norm(sub(F, scale(U, dot(F, U))));
    flex = hockFlex(solver, T, c, g, target, free, Math.atan2(dot(d, f0), -dot(d, U)) + flex);
  }
  return {
    target,
    heading: c.heading,
    flex,
    toe,
    toeFree: free,
    splay: 0.08,
    scap: 0,
    upright: 0,
    steady: 0,
    planted: 0,
  };
}

export function mixLeg(a, b, w) {
  if (w <= 0) return { ...a, target: a.target.slice() };
  if (w >= 1) return { ...b, target: b.target.slice() };
  return {
    target: mix3(a.target, b.target, w),
    heading: lerp(a.heading, b.heading, w),
    flex: lerp(a.flex, b.flex, w),
    toe: lerp(a.toe, b.toe, w),
    toeFree: lerp(a.toeFree, b.toeFree, w),
    splay: lerp(a.splay, b.splay, w),
    scap: lerp(a.scap, b.scap, w),
    upright: lerp(a.upright || 0, b.upright || 0, w),
    steady: lerp(a.steady || 0, b.steady || 0, w),
    planted: 0,
  };
}

export function limitReach(R, p, lo, hi) {
  const v = sub(p, R),
    d = len(v);
  if (d < 1e-6) return p;
  const k = 0.03;
  let e = d;
  if (d > hi - k) e = hi - k + k * Math.tanh((d - (hi - k)) / k);
  else if (d < lo + k) e = lo + k - k * Math.tanh((lo + k - d) / k);
  return e === d ? p : add(R, scale(v, e / d));
}

export function legTrack(env, g, segs, freeFn, trunkAt) {
  const { H } = env;
  for (const s of segs) {
    s.sink ??= SINK;
    s.strength ??= 0.4;
    s.p = standAt(H, s.x, s.z, s.sink);
    if (s.stroke) s.p1 = standAt(H, s.x1, s.z1, s.sink1 ?? s.sink);
  }
  const events = [];
  for (const s of segs) {
    const [x, z] = offsetXZ(s.x, s.z, s.h, 0.014, 0);
    const e = {
      kind: 'paw',
      leg: g.name,
      t0: s.t0,
      t1: s.t1,
      x,
      y: H(s.x, s.z),
      z,
      radius: s.radius ?? (g.fore ? 0.03 : 0.028),
      depth: s.depth ?? s.sink,
      dir: [Math.cos(s.h), Math.sin(s.h)],
      strength: s.strength,
    };
    if (s.reg) e.reg = true;
    if (s.stroke) {
      e.path = [];
      for (let i = 0; i <= 8; i++) {
        const t = lerp(s.t0, s.t1, i / 8),
          p = contactPos(s, t),
          [px, pz] = offsetXZ(p[0], p[2], s.h, 0.014, 0);
        e.path.push([t, px, pz]);
      }
    }
    events.push(e);
  }
  function contactPos(s, t) {
    if (!s.stroke) return s.p;
    const u = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1),
      w = smoothstep(0, 1, u);
    const p = mix3(s.p, s.p1, w);
    p[1] -= (s.dip ?? 0.015) * Math.sin(Math.PI * u) ** 2;
    return p;
  }
  function contact(s, t) {
    const u = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
    const k = {
      target: contactPos(s, t).slice(),
      heading: s.h,
      flex: 0,
      toe: 0,
      toeFree: 0,
      splay: 0.05,
      scap: 0,
      upright: 0,
      steady: 0,
      planted: s.stroke ? 0 : 1,
    };
    if (s.style) Object.assign(k, s.style(u, t, s));
    if (s.cannon) {
      const [c, T] = trunkAt(t);
      k.flex = hockFlex(env.solver, T, c, g, k.target, k.toeFree, s.cannon(u, t));
    }
    return k;
  }
  function at(t, c, T) {
    let i = 0;
    while (i < segs.length - 1 && t >= segs[i + 1].t0) i++;
    const a = segs[i],
      b = segs[i + 1];
    if (t < a.t1 || !b) return contact(a, t);
    const D = b.t0 - a.t1,
      s = t - a.t1,
      u = s / D,
      gap = a.gap || {};
    const A = contact(a, a.t1),
      Bk = contact(b, b.t0);
    A.planted = 0;
    Bk.planted = 0;
    if (gap.free) {
      const F = freeFn(t, c, T, g);
      const wo = smootherstep(0, gap.out ?? 0.15, s),
        wi = smootherstep(D - (gap.inn ?? 0.15), D, s);
      if (gap.r0 && wo < 1) {
        const R0 = rootNow(T),
          cw = smoothstep(0, (gap.out ?? 0.15) * (gap.cw ?? 0.8), s);
        A.target = add(A.target, scale(sub(R0, gap.r0), cw));
      }
      let k = mixLeg(mixLeg(A, F, wo), Bk, wi);
      const R = rootNow(T);
      const w = Math.min(wo, 1 - wi);
      k.target = mix3(
        k.target,
        limitReach(R, k.target, g.L * 0.4, g.L * (gap.hi ?? 0.95)),
        smoothstep(0, gap.lim ?? 0.6, w),
      );
      return k;
    }
    const dist = Math.hypot(Bk.target[0] - A.target[0], Bk.target[2] - A.target[2]);
    const amt = gap.amt ?? clamp(dist / 0.12, 0.35, 1);
    const early = gap.early ?? 0.85;
    const ue = Math.pow(u, early);
    const bl =
      1.05 *
      (Math.sin(Math.PI * ue) ** 2 * 0.5 +
        Math.sin(Math.PI * ue) * 0.5 * smoothstep(0, 0.25, u) * (1 - smoothstep(0.75, 1, u)));
    let move = smootherstep(gap.m0 ?? 0.04, gap.m1 ?? 0.96, u);
    if (gap.carry) move = lerp(move, smoothstep(0, 1, u) * 0.5 + u * 0.5, gap.carry);
    const k = mixLeg(A, Bk, move);
    k.planted = 0;
    const lift = gap.lift ?? 0.05 + 0.03 * amt;
    k.target[1] += lift * bl;
    const fl = gap.flex ?? (g.fore ? 0.8 : 0.3);
    k.flex += fl * amt * bump(0, gap.fEnd ?? 0.85, u);
    k.toe += (gap.toe ?? 0.35) * amt * bl;
    k.toeFree = clamp(k.toeFree + (gap.free_ ?? 0.6) * amt * bl, 0, 1);
    if (gap.over) {
      const o = gap.over * bump(0.5, 1, u);
      k.target[0] += Math.cos(b.h) * o;
      k.target[2] += Math.sin(b.h) * o;
    }
    if (gap.carry)
      k.target = mix3(
        k.target,
        limitReach(rootNow(T), k.target, g.L * 0.4, g.L * 0.97),
        smoothstep(0, 0.15, u) * (1 - smoothstep(0.85, 1, u)),
      );
    return k;
  }
  const rootNow = (T) => env.solver.carry(T, g.bone, g.root);
  return { at, events, segs };
}
