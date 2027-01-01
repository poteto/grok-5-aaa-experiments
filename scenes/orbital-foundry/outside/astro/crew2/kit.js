//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  qaxis,
  qexp,
  qlog,
  qmul,
  qinv,
  qrot,
  qslerp,
  qfromto,
  qlook,
  qaim,
  qbasis,
  xf,
  xinv,
  xmul,
  mat,
  D2R,
} from '../math.js';
import { DIM, fromCom, gripQ, GRIP, ik2, boneQ, wristFor, twistOf } from '../rig.js';
import * as RIG from '../rig.js';
/*                                                             */
export const SOLVES = typeof RIG.wristAngles === 'function';
import { HZ, track } from '../motion.js';
import * as ACTS from '../acts.js';

//
const opt = async (p) => {
  try {
    return await import(new URL(p, import.meta.url).href);
  } catch {
    return null;
  }
};
export const SOFT = await opt('../../soft/index.js');
export const GEAR = await opt('../../gear/index.js');
export const SHIP = await opt('../../ship/index.js');

export const Z3 = [0, 0, 0];
export const sgn = (s) => (s ? -1 : 1);
export const turn = (v, k, a) => qrot(qaxis(norm(k), a), v);
export const comFor = (q, bp, w) => (ACTS.comFor ? ACTS.comFor(q, bp, w) : add(w, qrot(q, sub(DIM.com, bp))));
export const frameOf = (tr) => (t) => {
  const s = tr.at(t);
  return fromCom(s.q, s.c);
};
export const shoulder = (s) => [DIM.shoulder[0] * sgn(s), DIM.shoulder[1], DIM.shoulder[2]];
export const height = (G, p) => Math.hypot(p[1], p[2]) - G.R;

const frameOwn = (G, o, th, f = [-1, 0, 0]) => {
  const n = G.normal(th),
    d = G.normal(th + 90);
  const dir = (a, b, c) => [
    f[0] * a + n[0] * b + d[0] * c,
    f[1] * a + n[1] * b + d[1] * c,
    f[2] * a + n[2] * b + d[2] * c,
  ];
  return {
    o,
    f,
    n,
    d,
    dir,
    P: (a, b, c) => add(o, dir(a, b, c)),
    loc: (p) => {
      const v = sub(p, o);
      return [dot(v, f), dot(v, n), dot(v, d)];
    },
  };
};
export const frameAt = (...a) => (ACTS.frameAt || frameOwn)(...a);

/*                            */
const keysOwn = (K, t) => {
  if (t <= K[0][0]) return K[0][1];
  for (let i = 0; i < K.length - 1; i++)
    if (t <= K[i + 1][0]) {
      const u = smoother(K[i][0], K[i + 1][0], t),
        a = K[i][1],
        b = K[i + 1][1];
      return typeof a === 'number' ? lerp(a, b, u) : a.map((x, j) => lerp(x, b[j], u));
    }
  return K[K.length - 1][1];
};
export const keys = (K, t) => (ACTS.keys || keysOwn)(K, t);
/*                                                                                                 */
export function flow(K) {
  const vec = Array.isArray(K[0][1]),
    n = K.length,
    dim = vec ? K[0][1].length : 1,
    g = (i, c) => (vec ? K[i][1][c] : K[i][1]);
  const M = K.map((k, i) =>
    Array.from({ length: dim }, (_, c) => {
      if (i === 0 || i === n - 1) return 0;
      const a = (g(i, c) - g(i - 1, c)) / (K[i][0] - K[i - 1][0]),
        b = (g(i + 1, c) - g(i, c)) / (K[i + 1][0] - K[i][0]);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    }),
  );
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    if (t >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (K[i + 1][0] < t) i++;
    const h = K[i + 1][0] - K[i][0],
      u = (t - K[i][0]) / h,
      u2 = u * u,
      u3 = u2 * u;
    const f = (c) =>
      (2 * u3 - 3 * u2 + 1) * g(i, c) +
      (u3 - 2 * u2 + u) * h * M[i][c] +
      (-2 * u3 + 3 * u2) * g(i + 1, c) +
      (u3 - u2) * h * M[i + 1][c];
    return vec ? Array.from({ length: dim }, (_, c) => f(c)) : f(0);
  };
}
/*                                                                            */
export const kick = (t, t0, rise = 0.1) => {
  if (t <= t0) return 0;
  const w = (t - t0) / rise;
  return w * Math.exp(1 - w);
};

/*                                                                                            */
export function keyed(f, t0 = -0.5, t1 = 5.2, spin = false) {
  const dt = 1 / HZ,
    n = Math.ceil((t1 - t0) * HZ) + 1,
    S = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt,
      a = f(t),
      b = f(t + dt),
      o = f(t - dt);
    S.push({
      t,
      c: a.c,
      q: a.q,
      v: mul(sub(b.c, o.c), HZ / 2),
      w: spin ? mul(qlog(qmul(b.q, qinv(o.q))), HZ / 2) : Z3,
      a: mul(add(sub(b.c, a.c), sub(o.c, a.c)), HZ * HZ),
      held: 1,
    });
  }
  return track(S, t0);
}

/*                                                          */
export function leg(s, hip, knee, out = 8) {
  const sg = sgn(s),
    h = hip * D2R,
    k = (hip - knee) * D2R,
    o = out * D2R;
  const y = DIM.hip[1] - DIM.thigh * Math.cos(h) - DIM.shin * Math.cos(k),
    z = DIM.thigh * Math.sin(h) + DIM.shin * Math.sin(k);
  return [sg * (DIM.hip[0] + 0.8 * Math.sin(o)), y, z];
}

//
const stanceOwn = (G) => {
  const f = G.L.foot,
    bay = G.L.bay;
  const n = G.normal(f.th),
    base = G.hull(f.x, f.th, f.h);
  const toBay = norm(reject(sub(G.hull(bay.x, bay.th, f.h), base), n));
  return { n, base, toBay };
};
export const stance = (G) => (ACTS.stance || stanceOwn)(G);
/* 
                                                                                                            
                                                                                          
 */
export function standAt(S, face, { yaw = 0, lean = 0.3, crouch = 0.4, side = 0, shift = 0, bend = 0 } = {}) {
  const fw = turn(face, S.n, yaw),
    X = cross(S.n, fw);
  const up = norm(add(add(mul(S.n, Math.cos(lean)), mul(fw, Math.sin(lean))), mul(X, Math.sin(side))));
  const q = qlook(fw, norm(mad(up, fw, bend)));
  const reach = 0.9 - 0.2 * crouch;
  const hip = mad(
    mad(mad(S.base, S.n, reach * Math.cos(lean * 0.8)), fw, lean * 0.55 - 0.12 * crouch + shift),
    X,
    side * 0.5,
  );
  return { q, c: add(hip, qrot(q, DIM.com)) };
}
export function boots(S, face) {
  const X = cross(S.n, face);
  //
  return (s) => {
    const sg = sgn(s),
      q = qmul(qlook(face, S.n), qaxis([0, 1, 0], sg * 0.15));
    return { ankle: mad(mad(S.base, X, sg * 0.15), S.n, 0.12), q, pole: add(face, mul(X, sg * 0.3)) };
  };
}

/*                                                                                                        */
export const footYawOf = (S, d) => {
  const f0 = [-1, 0, 0],
    f90 = cross(S.n, f0);
  return Math.atan2(dot(d, f90), dot(d, f0)) / D2R;
};

/* 
                                                                                           
                                                                                                     
                                                                             
 */
export function poised(S, face, { fwd = 0, up = 0.75, lat = 0, pitch = 0.3, yaw = 0, roll = 0, pel = 0 } = {}) {
  const X = cross(S.n, face),
    ank = mad(S.base, S.n, 0.12);
  const hip = mad(mad(mad(ank, face, fwd), S.n, up), X, lat);
  const fw = turn(face, S.n, yaw),
    L = cross(S.n, fw);
  const spine = norm(add(add(mul(S.n, Math.cos(pitch)), mul(fw, Math.sin(pitch))), mul(L, Math.sin(roll))));
  const q = qlook(fw, spine);
  //
  const at = pel ? add(DIM.waist, qrot(qaxis([1, 0, 0], pel), sub([0, DIM.hip[1], 0], DIM.waist))) : [0, -0.06, 0];
  return { q, c: comFor(q, at, hip) };
}

//
/*                                                                                                               */
export function gripUp(s, axis, up, roll = 0) {
  const a = norm(axis),
    X = s ? a : mul(a, -1);
  let Z = norm(reject(up, a));
  if (roll) Z = turn(Z, a, roll);
  return qbasis(X, cross(Z, X), Z);
}
/* 
                                                                                                     
                                                                                                                
 */
export function seat(s, t0, t1, get, o = {}) {
  const g0 = get(Math.max(t0, 0));
  return {
    hand: s,
    t0,
    t1,
    thumb: 1,
    press: 60,
    p: (t) => get(t).p,
    axis: (t) => mul(qrot(get(t).q, [1, 0, 0]), s ? 1 : -1),
    out: mul(qrot(g0.q, [0, 1, 0]), 1),
    ...o,
  };
}
/*                                                                                 */
export function liveSeat(s, t0, t1, get, o = {}) {
  let now = Math.max(t0, -0.5);
  const k = {
    hand: s,
    t0,
    t1,
    thumb: 1,
    press: 60,
    ...o,
    p: (t) => {
      now = t;
      return get(t).p;
    },
    axis: (t) => mul(qrot(get(t).q, [1, 0, 0]), s ? 1 : -1),
  };
  Object.defineProperty(k, 'out', { enumerable: true, get: () => qrot(get(now).q, [0, 1, 0]) });
  return k;
}

/*                                                              */
const RG = DIM.ring || [0.18, 0.11, 0.16];
export const RINGS = { L: RG, R: [-RG[0], RG[1], RG[2]] };
export function publish(perf, extra = {}) {
  perf.joints = (t) => {
    const { T } = perf.sample(t);
    return { tetherL: xf(T, RINGS.L), tetherR: xf(T, RINGS.R), frame: mat(T.q, T.p), ...extra };
  };
  perf.tetherL = (t) => perf.joints(t).tetherL;
  perf.tetherR = (t) => perf.joints(t).tetherR;
  return perf;
}
export const handAt = (perf, s, t) => {
  const { T, P } = perf.sample(t);
  return xmul(T, P.B[s ? 'handR' : 'handL']);
};
export const gripAt = (perf, s, t) => {
  const { T, P } = perf.sample(t);
  return xf(xmul(T, P.B[s ? 'handR' : 'handL']), P.arm[s].at || GRIP);
};

/* 
                                                                                 
                                                                                                               
                                                       
 */
export function leanAt(S, face, { yaw = 0, lean = 0.3, side = 0, crouch = 0.3, bend = 0.1, shift = 0 } = {}) {
  const X = cross(S.n, face);
  const ank = mad(S.base, S.n, 0.13);
  const axis = norm(
    add(add(mul(S.n, Math.cos(lean) * Math.cos(side)), mul(face, Math.sin(lean) + shift)), mul(X, Math.sin(side))),
  );
  const L = 0.8 - 0.22 * crouch;
  const hip = mad(mad(ank, axis, L), face, -0.1 * crouch);
  const fw = turn(norm(reject(face, axis)), axis, yaw);
  const up = norm(mad(axis, fw, bend));
  const q = qlook(fw, up);
  //
  return { q, c: comFor(q, [0, -0.06, 0], hip) };
}

/* 
                                                                                             
                                                                                           
                                                                                                       
 */
export function fitHold(s, t0, t1, at, Tb, o = {}) {
  if (SOLVES) {
    const g0 = at(Math.max(t0, 0)),
      live = !o.still,
      v = (f) => (live ? (t) => f(at(t)) : f(g0));
    const contact = {
      hand: s,
      t0,
      t1,
      hold: o.hold,
      on: o.on,
      p: v((g) => g.p),
      axis: v((g) => g.axis),
      ...(o.extra || {}),
      ...(o.solve || {}),
    };
    if (o.fixed) {
      contact.fixed = true;
      contact.thumb = 1;
      contact.up = v((g) => qrot(gripQ(sgn(s), g.axis, g.ap), [0, 0, 1]));
    } else if (g0.up && o.useUp) contact.up = v((g) => g.up);
    else if (g0.out) contact.out = v((g) => g.out);
    return { contact, pole: undefined, cost: 0 };
  }
  const sg = sgn(s),
    sh = shoulder(s),
    pref = norm(o.pole || [sg * 0.6, -1, -0.2]);
  const a0 = Math.max(t0, 0),
    a1 = Math.min(t1, 5),
    n = o.n || 8;
  const S = Array.from({ length: n }, (_, i) => {
    const t = lerp(a0, a1, (i + 0.5) / n),
      inv = xinv(Tb(t)),
      g = at(t);
    return { p: xf(inv, g.p), ax: norm(qrot(inv.q, g.axis)), up: g.up && qrot(inv.q, g.up) };
  });
  const mid = S[n >> 1],
    ref = norm(reject(sub(mid.p, sh), mid.ax));
  //
  const slipTo = (ap, ax, p, pole) => {
    if (!o.slip) return ap;
    const k = ik2(sh, p, DIM.upper, DIM.fore, pole, 0.12),
      f = reject(sub(k.end, k.mid), ax);
    return len(f) < 1e-3 ? ap : norm(reject(mix(ap, norm(f), o.slip), ax));
  };
  const evalAt = (g, th, roll, pole, fixed) => {
    const ax = mul(g.ax, th),
      ap = fixed ? g.ap : slipTo(turn(norm(reject(ref, ax)), ax, roll), ax, g.p, pole);
    const q = gripQ(sg, ax, ap),
      w = wristFor(g.p, q),
      k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12);
    const f = norm(sub(k.end, k.mid)),
      fl = qrot(qinv(q), f);
    const ext = Math.atan2(fl[2], -fl[1]) / D2R,
      dev = Math.asin(clamp(fl[0], -1, 1)) / D2R;
    const load = Math.hypot(ext / 40, dev / 20);
    const q2 = boneQ(f, mul(k.pole, -1));
    let tw = (twistOf(qmul(qinv(q2), q), [0, 1, 0]) * sg) / D2R - 90;
    tw = ((tw + 540) % 360) - 180;
    const conf = smooth(0.1, 0.5, k.bend);
    let c =
      2 * load * load +
      40 * Math.max(0, load - 0.9) ** 2 +
      conf * ((tw / 60) ** 2 + 6 * (Math.max(0, Math.abs(tw) - 85) / 15) ** 2) +
      4000 * k.over * k.over +
      20 * k.over;
    //
    const el = k.mid;
    if (el[0] * sg < 0.2 && el[2] < 0.3) c += 400 * (0.2 - el[0] * sg) ** 2 + 1;
    if (el[1] > sh[1] + 0.05) c += 60 * (el[1] - sh[1]) ** 2;
    if (g.up && o.upK) c += o.upK * (1 - dot(qrot(q, [0, 0, 1]), g.up));
    return c;
  };
  const arm = norm(sub(mid.p, sh));
  const poles = [-60, -40, -20, 0, 20, 40, 60].map((d) => ({ d, v: turn(norm(reject(pref, arm)), arm, d * D2R) }));
  let best = null;
  const rolls = o.fixed ? [0] : Array.from({ length: 13 }, (_, i) => (i - 6) * 15 * D2R);
  if (o.fixed)
    S.forEach((g, i) => {
      g.ap = qrot(qinv(Tb(lerp(a0, a1, (i + 0.5) / n)).q), at(lerp(a0, a1, (i + 0.5) / n)).ap);
    });
  for (const th of o.fixed ? [1] : o.thumbs || [1, -1])
    for (const roll of rolls)
      for (const P of poles) {
        let sum = 0,
          mx = 0;
        for (const g of S) {
          const c = evalAt(g, th, roll, P.v, o.fixed);
          sum += c;
          mx = Math.max(mx, c);
        }
        const c = sum / n + 0.6 * mx + 0.5 * (P.d / 40) ** 2;
        if (!best || c < best.c) best = { c, th, roll, pole: P.v };
      }
  //
  const apB = o.fixed ? null : turn(norm(reject(ref, mul(mid.ax, best.th))), mul(mid.ax, best.th), best.roll);
  const tm = lerp(a0, a1, ((n >> 1) + 0.5) / n),
    gm = at(tm);
  const apW = apB && qrot(Tb(tm).q, apB),
    apL = apW && gm.q ? qrot(qinv(gm.q), apW) : null;
  const get = (t) => {
    const g = at(t),
      ax = mul(g.axis, best.th);
    let ap = o.fixed ? g.ap : apL ? qrot(g.q, apL) : qrot(Tb(t).q, apB);
    if (o.slip && !o.fixed) {
      const T = Tb(t),
        inv = xinv(T),
        a = norm(qrot(inv.q, ax));
      ap = qrot(T.q, slipTo(norm(reject(qrot(inv.q, ap), a)), a, xf(inv, g.p), best.pole));
    }
    return { p: g.p, q: gripQ(sg, ax, ap) };
  };
  const contact = liveSeat(s, t0, t1, get, { hold: o.hold, on: o.on, ...(o.extra || {}) });
  return { contact, pole: best.pole, cost: best.c, get };
}

/* 
                                                                                       
                                                                                                                   
 */
export function easedBoots(S, face, Tb, pole, max = 0.6, cap = 0.3, share = 0.8) {
  const base = boots(S, face);
  return (s, t) => {
    const f = base(s),
      T = Tb(t),
      sg = sgn(s),
      pl = pole ? pole(s, t) : f.pole;
    const hip = xf(T, [sg * DIM.hip[0], DIM.hip[1], 0]);
    const k = ik2(hip, f.ankle, DIM.thigh, DIM.shin, pl, 0.15),
      sh = norm(sub(k.mid, k.end));
    const a = Math.acos(clamp(dot(sh, S.n), -1, 1));
    const give = Math.min(cap, Math.max(0, a - max) * share);
    if (give <= 0) return { ...f, pole: pl };
    const ax = norm(cross(S.n, sh));
    return { ankle: f.ankle, q: qmul(qaxis(ax, give), f.q), pole: pl };
  };
}

/*                                                                                              */
export function loose(s, wrist, { grip = 0.35, pron = 35, flex = 5, pole } = {}) {
  const sg = sgn(s),
    sh = shoulder(s),
    pl = pole || [sg * 0.75, -0.6, -0.45];
  const k = ik2(sh, wrist, DIM.upper, DIM.fore, pl, 0.2),
    d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  const q2 = boneQ(d2, qrot(qfromto(d1, d2), mul(k.pole, -1)));
  if (RIG.handFrom) {
    const q = RIG.handFrom(q2, s, flex, 3, pron);
    return { wrist, dir: qrot(q, [0, -1, 0]), back: qrot(q, [0, 0, 1]), grip, pole: pl };
  }
  return { wrist, dir: d2, back: [sg, 0.4, 0], grip, pole: pl };
}

//
/*                                                                                */
export const FOOT = { x: 8.2, th: 57, h: 0.35, pitch: 60, yaw: -8 };
const SLOT = [7.04, 2.593, 3.703];
const v3of = (v) =>
  v && v.length >= 3 && typeof v[0] === 'number'
    ? [v[0], v[1], v[2]]
    : v && typeof v === 'object'
      ? v3of(v.position || v.center || v.centre || v.p || v.at || v.o)
      : null;
const footOf = (G) => (typeof G.L.foot?.pitch === 'number' ? { ...FOOT, ...G.L.foot } : FOOT);

/* 
                                                                                           
                                                                                                                          
 */
export function plate(G, yaw) {
  const F = footOf(G);
  yaw = yaw ?? F.yaw;
  const hull = G.normal(F.th),
    f0 = [-1, 0, 0],
    f90 = cross(hull, f0);
  const flat = add(mul(f0, Math.cos(yaw * D2R)), mul(f90, Math.sin(yaw * D2R))),
    a = F.pitch * D2R;
  let base = G.hull(F.x, F.th, F.h),
    n = add(mul(hull, Math.cos(a)), mul(flat, Math.sin(a))),
    f = sub(mul(flat, Math.cos(a)), mul(hull, Math.sin(a)));
  const fn = G.mods?.ship?.footFrame || SHIP?.footFrame;
  if (typeof fn === 'function')
    try {
      const r = fn(G.L, yaw),
        m = r?.matrix || (r?.length === 16 ? r : null);
      const up = v3of(r?.up) || v3of(r?.y) || (m && [m[4], m[5], m[6]]),
        fw = v3of(r?.forward) || v3of(r?.z) || (m && [m[8], m[9], m[10]]);
      const c = (r?.length === 16 ? null : v3of(r)) || (m && [m[12], m[13], m[14]]);
      //
      if (up && fw && c && dot(norm(up), n) > 0.98 && dot(norm(fw), f) > 0.98 && dist(c, base) < 0.2) {
        n = norm(up);
        f = norm(reject(fw, n));
        base = c;
      }
    } catch {}
  return { n, f, X: cross(n, f), base, hull, flat, yaw, pitch: F.pitch, ank: mad(base, n, 0.12) };
}
/*                                                              */
export function plateYawTo(G, p) {
  const S = plate(G, 0),
    d = norm(reject(sub(p, S.base), S.hull));
  return Math.atan2(dot(d, cross(S.hull, [-1, 0, 0])), -d[0]) / D2R;
}

/*                                                                         */
export function slot(G) {
  let s = G.built?.ship?.anchors?.baySlot;
  if (!s)
    try {
      s = (G.mods?.ship?.baySlot || SHIP?.baySlot)?.(G.L);
    } catch {
      s = null;
    }
  const out = norm(v3of(s?.up) || v3of(s?.y) || G.normal(G.L.bay.th)),
    fw = v3of(s?.forward) || v3of(s?.z) || [-1, 0, 0];
  let p = s ? v3of(s.position || s.center || s.at) : null;
  //
  if (!p) p = SLOT;
  else if (height(G, p) < -0.15) p = mad(p, out, 0.3);
  const q = qaim(fw, out),
    ex = v3of(s?.exit);
  return {
    q,
    p,
    out,
    left: qrot(q, [1, 0, 0]),
    fwd: qrot(q, [0, 0, 1]),
    exit: ex && dist(ex, p) > 0.05 ? ex : mad(p, out, 0.3),
  };
}

/* 
                                                                                                                                    
                                                                                              
 */
export function braced(S, { leg = 0.72, lean = -0.1, side = 0, pitch = 0.6, yaw = 0, roll = 0 } = {}) {
  const hip = mad(
    S.ank,
    norm(add(add(mul(S.n, Math.cos(lean)), mul(S.f, Math.sin(lean))), mul(S.X, Math.sin(side)))),
    leg,
  );
  const fw = turn(S.f, S.n, yaw),
    L = cross(S.n, fw);
  const spine = norm(add(add(mul(S.n, Math.cos(pitch)), mul(fw, Math.sin(pitch))), mul(L, Math.sin(roll))));
  const q = qlook(fw, spine);
  //
  const pel = [clamp(-0.5 * (pitch - lean), -0.5, 0.2), clamp(-0.7 * yaw, -0.55, 0.55), 0],
    pq = qexp(pel);
  const at = add(DIM.waist, qrot(pq, sub([0, DIM.hip[1], 0], DIM.waist)));
  return { q, c: comFor(q, at, hip), pel, pq, hip, yaw, pitch };
}
/*                                   */
export function plateBoots(S, splay = 0.25) {
  const B = [0, 1].map((s) => {
    const sg = sgn(s);
    return {
      ankle: mad(S.ank, S.X, sg * 0.15),
      q: qmul(qlook(S.f, S.n), qaxis([0, 1, 0], sg * 0.15)),
      pole: norm(add(S.f, mul(S.X, sg * splay))),
    };
  });
  return (s) => B[s];
}

//
/*                                                                          */
export const TOP_HANDLES = [1, -1].map((s) => ({
  face: '+y',
  point: [s * 0.25, 0.33, -0.07],
  axis: [0, 0, 1],
  up: [0, 1, 0],
  side: s,
  hold: true,
}));
/*                                                                                  */
export const CATCH_HANDLE = {
  face: '+x',
  point: [0.4, 0.094, 0.098],
  axis: [0, 1, 0],
  up: [1, 0, 0],
  side: 1,
  hold: true,
};
/*                                         */
export const DRIVE_BOLT = [0.1, 0.265, -0.055];
/*                                                                                                      */
export function unitSpec(g = CATCH_HANDLE) {
  const h = [0.35, 0.25, 0.21];
  const top = TOP_HANDLES.map(({ point: at }) => ({
    face: '+y',
    at: [...at],
    axis: [0, 0, 1],
    rise: 0.08,
    w: 0.026,
    side: 0,
    hold: true,
    who: 'B',
    a: [at[0] / h[0], 1, (at[2] - 0.056) / h[2]],
    b: [at[0] / h[0], 1, (at[2] + 0.056) / h[2]],
  }));
  //
  if (TOP_HANDLES.some((t) => dist(t.point, g.point) < 0.05))
    return {
      handles: [
        ...top.map((t) => (dist(t.at, g.point) < 0.05 ? { ...t, who: undefined } : t)),
        {
          face: CATCH_HANDLE.face,
          at: CATCH_HANDLE.point,
          axis: CATCH_HANDLE.axis,
          rise: 0.05,
          w: 0.026,
          side: 1,
          hold: true,
          role: 'catch',
        },
      ],
    };
  return {
    handles: [
      ...top,
      {
        face: g.face,
        at: g.point,
        axis: g.axis,
        rise: 0.05,
        w: 0.026,
        side: g.side,
        hold: true,
        who: 'A',
        role: 'catch',
      },
    ],
  };
}

//
/*                                                                               */
export const slower = (E) => clamp((1 - (E ?? 1)) / 0.5);
/*                                                             */
export const pace = (E, main, slow) => lerp(main, slow, slower(E));

/*                                                                                                                         */
export const glide = (t0, t1, t) => {
  const u = clamp((t - t0) / (t1 - t0));
  return u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
};
/*                                                                                    */
export const glideOut = (t0, t1, t, k = 0.8) => {
  const u = clamp((t - t0) / (t1 - t0)),
    w = u + (1 - k) * u * (1 - u) * 1.6;
  return w - Math.sin(2 * Math.PI * w) / (2 * Math.PI);
};

/* 
                                                                                                                     
                                                                    
 */
export function course(K) {
  const S = [0];
  for (let i = 1; i < K.length; i++) S.push(S[i - 1] + ((K[i][0] - K[i - 1][0]) * (K[i][1] + K[i - 1][1])) / 2);
  const at = (t) => {
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1][0]) i++;
    return i;
  };
  return {
    v: (t) => {
      if (t <= K[0][0]) return K[0][1];
      if (t >= K[K.length - 1][0]) return K[K.length - 1][1];
      const i = at(t),
        u = (t - K[i][0]) / (K[i + 1][0] - K[i][0]);
      return lerp(K[i][1], K[i + 1][1], 0.5 - 0.5 * Math.cos(Math.PI * u));
    },
    s: (t) => {
      if (t <= K[0][0]) return K[0][1] * (t - K[0][0]);
      const n = K.length - 1;
      if (t >= K[n][0]) return S[n] + K[n][1] * (t - K[n][0]);
      const i = at(t),
        h = K[i + 1][0] - K[i][0],
        u = (t - K[i][0]) / h;
      return S[i] + h * (K[i][1] * u + (K[i + 1][1] - K[i][1]) * (u / 2 - Math.sin(Math.PI * u) / (2 * Math.PI)));
    },
  };
}
/*                                                              */
export const wander = (t, seed = 0, f = 0.9) =>
  0.65 * Math.sin(t * f + seed * 2.4) + 0.35 * Math.sin(t * f * 1.73 + seed * 5.1 + 1);

/* 
                                                                                                                                          
                                                                                                                                  
 */
export function freeLegs(tr, { pose, pelvis, E = 1, hullR, clear = 0.3, k = 5, gain = 1.6, max = 0.25, toe = 0.3 }) {
  const S = tr.S,
    dt = 1 / HZ,
    out = [],
    st2 = [0, 1].map(() => ({ p: null, v: Z3, lift: null }));
  let pel = pelvis(S[0].t),
    pelV = Z3;
  const up = (x, m = 0.06) => (x > m ? x : x < -m ? 0 : (x + m) ** 2 / (4 * m));
  for (let i = 0; i < S.length; i++) {
    const st = S[i],
      T = fromCom(st.q, st.c),
      inv = xinv(T);
    //
    const aL = qrot(inv.q, st.a),
      wL = qrot(inv.q, st.w);
    const goal = add(add(pelvis(st.t), mul([aL[2] * 0.02, 0, -aL[0] * 0.02], E)), mul(wL, -0.12 * E));
    pelV = add(pelV, mul(sub(mul(sub(goal, pel), 90), mul(pelV, 11)), dt));
    pel = mad(pel, pelV, dt);
    const pq = qexp([clamp(pel[0], -0.55, 0.2), clamp(pel[1], -0.6, 0.6), clamp(pel[2], -0.25, 0.25)]);
    const onP = (p) => add(DIM.waist, qrot(pq, sub(p, DIM.waist)));
    out.push(
      [0, 1].map((s) => {
        const sg = sgn(s),
          [hf, kb, sp, tw] = pose(s, st.t).map((v) => v * D2R),
          L = st2[s];
        const h0 = [sg * DIM.hip[0], DIM.hip[1], 0],
          hp = onP(h0);
        const th = norm([sg * Math.sin(sp), -Math.cos(hf) * Math.cos(sp), Math.sin(hf) * Math.cos(sp)]);
        let fr = norm(reject(qrot(qfromto([0, -1, 0], th), [0, 0, 1]), th));
        fr = qrot(qaxis(th, -sg * tw), fr);
        const sh = add(mul(th, Math.cos(kb)), mul(fr, -Math.sin(kb)));
        const rest = onP(add(add(h0, mul(th, DIM.thigh)), mul(sh, DIM.shin)));
        const pole = qrot(pq, fr);
        const gw = xf(T, rest),
          gv = add(st.v, cross(st.w, sub(gw, st.c)));
        //
        if (!L.p) {
          L.p = Z3;
          L.gv = gv;
        }
        const kk = k * (s ? 0.8 : 1.15),
          d = 2 * Math.sqrt(kk),
          acc = mul(sub(gv, L.gv), 1 / dt);
        L.gv = gv;
        L.v = mad(L.v, sub(mul(acc, -1), add(mul(L.p, kk), mul(L.v, d))), dt);
        L.p = mad(L.p, L.v, dt);
        let off = mul(L.p, gain);
        const l = len(off);
        if (l > 1e-6) off = mul(off, (max * Math.tanh(l / max)) / l);
        let v = sub(xf(inv, add(gw, off)), hp);
        const ll0 = len(sub(rest, hp)),
          ll = clamp(lerp(ll0, len(v), 0.5), 0.55, 0.81);
        v = mul(norm(v), ll);
        const vl = qrot(qinv(pq), v);
        v = qrot(
          pq,
          mul(norm([sg * (up(vl[0] * sg + 0.02) - 0.02), -0.3 - up(-vl[1] - 0.3), -0.35 + up(vl[2] + 0.35)]), ll),
        );
        let an = add(hp, v);
        if (hullR) {
          const w = xf(T, an),
            r = Math.hypot(w[1], w[2]),
            n = [0, w[1] / r, w[2] / r];
          const kw = xf(T, ik2(hp, an, DIM.thigh, DIM.shin, pole, 0.15).mid);
          const a1 = up(hullR + clear - r, 0.12),
            a2 = up((hullR + clear * 0.85 - Math.hypot(kw[1], kw[2])) * 1.8, 0.12);
          const want = Math.hypot(a1, a2);
          L.lift = L.lift == null ? want : lerp(L.lift, want, 0.04);
          if (L.lift > 1e-4) an = mad(hp, norm(sub(xf(inv, mad(w, n, L.lift)), hp)), ll);
        }
        const m = ik2(hp, an, DIM.thigh, DIM.shin, pole, 0.15),
          e1 = norm(sub(m.mid, hp)),
          e2 = norm(sub(m.end, m.mid));
        const t1 = boneQ(e1, m.pole),
          t2 = boneQ(e2, qrot(qfromto(e1, e2), qrot(t1, [0, 0, 1])));
        const fq = qmul(t2, qmul(qaxis([1, 0, 0], toe + 0.08 * s), qaxis([0, 1, 0], sg * 0.1)));
        return { ankle: xf(T, an), q: qmul(T.q, fq), pole: qrot(T.q, pole) };
      }),
    );
  }
  return { feet: (s, t) => out[clamp(Math.round((t - tr.t0) * HZ), 0, out.length - 1)][s] };
}

/*                                                                                                     */
export function forearm(s, wrist, pole) {
  const sh = shoulder(s),
    k = ik2(sh, wrist, DIM.upper, DIM.fore, pole, 0.12),
    d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1));
  return { k, q2: boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1]))) };
}
/*                                                                            */
export function placed(s, wrist, pole, { grip = 0.35, pron = 25, flex = 5, dev = 3 } = {}) {
  const { q2 } = forearm(s, wrist, pole);
  if (!RIG.handFrom) return loose(s, wrist, { grip, pron, flex, pole });
  const q = RIG.handFrom(q2, s, flex, dev, pron);
  return { wrist, q, exact: true, dir: qrot(q, [0, -1, 0]), back: qrot(q, [0, 0, 1]), grip, pole };
}
export const wristOf = (s, wrist, pole, q) =>
  RIG.wristAngles ? RIG.wristAngles(forearm(s, wrist, pole).q2, q, s) : { flex: 5, dev: 3, pron: 25 };
/*                                              */
export function swingArm(s, a, b, e) {
  const sh = shoulder(s),
    A = sub(a, sh),
    B = sub(b, sh),
    la = len(A),
    lb = len(B),
    na = mul(A, 1 / la);
  return mad(sh, qrot(qslerp([0, 0, 0, 1], qfromto(na, mul(B, 1 / lb)), e), na), lerp(la, lb, e));
}
/*                                                    */
export function turnPole(s, w, a, b, e) {
  const d = norm(sub(w, shoulder(s)));
  let A = reject(a, d),
    B = reject(b, d);
  if (len(A) < 1e-3 || len(B) < 1e-3) return e < 0.5 ? a : b;
  A = norm(A);
  B = norm(B);
  return qrot(qaxis(d, Math.atan2(dot(cross(A, B), d), dot(A, B)) * e), A);
}
