import * as __L1 from '../../../../lib/l1snap.js';

import {
  add,
  sub,
  mul,
  mad,
  cross,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  smoother,
  qaxis,
  qmul,
  qrot,
  qlook,
  qbasis,
  qfromto,
  qinv,
  xf,
  xinv,
  xmul,
  dot,
  reject,
  len,
  mat,
  D2R,
  qslerp,
} from '../../math.js';
import { DIM, ik2, boneQ, handFrom, limitWrist, wristAngles, fromCom, WRIST, wristLoad } from '../../rig.js';
import { swivelPole, seatFor, handOn, inBody, SEATS } from '../../grip.js';
import { perform as pose, track, HZ } from '../../motion.js';
import * as LP from '../../../soft/lockplan.js';
const sgn = (s) => (s ? -1 : 1);
const shoulder = (s) => [DIM.shoulder[0] * sgn(s), DIM.shoulder[1], DIM.shoulder[2]];
/*                                                                         */
function armOn(s, w, pole) {
  const sh = shoulder(s),
    k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12),
    d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  return boneQ(d2, qrot(qfromto(d1, d2), mul(k.pole, -1)));
}
const over = (v, m) => (v > m ? v - m : 0),
  sq = (v) => v * v;
function blur1(a, r) {
  const n = Math.ceil(2 * r);
  return a.map((_, i) => {
    let s = 0,
      w = 0;
    for (let k = -n; k <= n; k++) {
      const g = Math.exp(-(k * k) / (r * r));
      s += a[clamp(i + k, 0, a.length - 1)] * g;
      w += g;
    }
    return s / w;
  });
}
/* 
                                                                                                                         
                                                                                                                   
                                                                                      
 */
function holdAbove(s, frames, pole0, o = {}) {
  const sh = shoulder(s),
    sg = sgn(s),
    lift = o.lift ?? 1,
    B0 = SEATS.strap;
  const F = frames.map((f) => {
    const inv = xinv(f.T),
      toB = xmul(xinv(f.B), f.T),
      fromB = xinv(toB);
    return { ...f, inv, toB, p: xf(fromB, f.g), ax: qrot(fromB.q, f.ax), ref: qrot(fromB.q, norm(reject(f.up, f.ax))) };
  });
  const ev = (f, seat, th, roll, sw) => {
    const ax = mul(f.ax, th),
      up = qrot(qaxis(f.ax, roll * D2R), f.ref),
      hq = handOn(seat, s, ax, up),
      w = sub(f.p, qrot(hq, seat.at));
    const pole = swivelPole(s, w, pole0, sw),
      k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12);
    const d1 = norm(sub(k.mid, sh)),
      d2 = norm(sub(k.end, k.mid));
    const A = wristAngles(boneQ(d2, qrot(qfromto(d1, d2), mul(k.pole, -1))), hq, s),
      tw = Math.abs(A.pron - WRIST.mid);
    let c = 4 * sq(A.load) + 80 * sq(over(A.load, 0.6)) + 600 * sq(over(A.load, 0.85));
    c += 0.5 * sq((A.pron - 40) / 60) + 2 * sq(over(tw, 70) / 10) + 8 * sq(over(tw, 82) / 5);
    c += 2000 * sq(over(len(sub(w, sh)) / (DIM.upper + DIM.fore), 0.95));
    c +=
      3000 * sq(over(d1[1], 0.6)) +
      60 * sq(over(d1[1], 0.45)) +
      400 * sq(over(-d1[2], 0.3)) +
      400 * sq(over(-d1[0] * sg, 0.15));
    let pen = 0;
    for (const u of [0.55, 1]) pen = Math.max(pen, inBody(mix(sh, k.mid, u), 0.07));
    for (const u of [0.4, 0.75]) pen = Math.max(pen, inBody(mix(k.mid, k.end, u), 0.06));
    c += 4000 * pen * pen + 20 * pen;
    c += 6 * sq(over(dot(up, f.ref) * -1, -0.5));
    const wb = xf(f.toB, w),
      eb = xf(f.toB, k.mid);
    let need = 0;
    for (const u of [0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
      const p = mix(wb, eb, u),
        r = lerp(0.07, 0.1, u),
        d = over(f.top(p[0], p[1]) + r, p[2]);
      need = Math.max(need, d);
      c += lift * (400 * d * d + 8 * d);
    }
    c += lift * (1 + 2 * f.e) * 3000 * sq(over(need, 0.05));
    return { c, load: A.load, hq, w, pole };
  };
  const idx = F.map((_, i) => i).filter((i) => F[i].t >= -0.05),
    pick = Array.from({ length: 10 }, (_, j) => F[idx[Math.round(((idx.length - 1) * j) / 9)]]);
  const span = o.span ?? 60,
    drift = o.drift ?? 45;
  const merit = (seat, th, q, cap = 1e18) => {
    let sum = 0,
      mx = 0,
      pk = 0;
    for (const f of pick) {
      const e = ev(f, seat, th, lerp(q[0], q[2], f.e), lerp(q[1], q[3], f.e));
      sum += e.c;
      mx = Math.max(mx, e.c);
      pk = Math.max(pk, e.load);
      if (sum / pick.length > cap) return 1e18;
    }
    return (
      sum / pick.length +
      0.6 * mx +
      400 * sq(over(pk, 0.8)) +
      0.25 * (sq(q[0] / 40) + sq(q[2] / 40)) +
      0.8 * sq((q[2] - q[0]) / 30) +
      0.8 * sq((q[3] - q[1]) / 30) +
      0.3 * sq((seat.tilt - B0.tilt) / 10) +
      0.3 * sq(seat.pitch / 6)
    );
  };
  const part = (seat, th, r, sw, late) => {
    let c = 0;
    for (const f of pick) {
      const w = late ? f.e : 1 - f.e;
      if (w > 0.3) c += w * ev(f, seat, th, r, sw).c;
    }
    return c;
  };
  const HK = __L1.sig([s, frames.length, frames[0].g, pole0, o]);
  const best = __L1.once('holdAbove', HK, () => {
    let best = { c: 1e18 };
    const tryIt = (seat, th, q) => {
      if (
        Math.abs(q[0]) > span ||
        Math.abs(q[2]) > span ||
        Math.abs(q[2] - q[0]) > drift ||
        Math.abs(q[3] - q[1]) > drift
      )
        return;
      const c = merit(seat, th, q, best.c);
      if (c < best.c) best = { c, seat, th, q };
    };
    for (const th of o.thumb ? [o.thumb] : [1, -1])
      for (const dt of [0, 10, 18]) {
        const seat = seatFor('strap', s, B0.tilt + dt, 0),
          C2 = [[], []];
        for (let r = -span; r <= span; r += 10)
          for (let sw = -100; sw <= 100; sw += 10)
            for (const l of [0, 1]) C2[l].push([part(seat, th, r, sw, l), r, sw]);
        for (const L of C2) L.sort((a, b) => a[0] - b[0]);
        for (const a of C2[0].slice(0, 14))
          for (const b of C2[1].slice(0, 14)) tryIt(seat, th, [a[1], a[2], b[1], b[2]]);
        for (const a of [...C2[0].slice(0, 4), ...C2[1].slice(0, 4)]) tryIt(seat, th, [a[1], a[2], a[1], a[2]]);
      }
    const refine = (st) => {
      for (let it = 0; it < 3; it++) {
        const c0 = best.c;
        for (const d of [
          [1, 0, 0, 0],
          [0, 1, 0, 0],
          [0, 0, 1, 0],
          [0, 0, 0, 1],
          [1, 0, 1, 0],
          [0, 1, 0, 1],
          [1, 1, 0, 0],
          [1, -1, 0, 0],
          [0, 0, 1, 1],
          [0, 0, 1, -1],
        ])
          for (const g of [1, -1])
            tryIt(
              best.seat,
              best.th,
              best.q.map((v, i) => v + g * st * d[i]),
            );
        if (best.c >= c0) break;
      }
    };
    refine(6);
    for (const dt of [-10, 0, 10, 20])
      for (const p of [-6, 0, 6]) {
        const seat = seatFor('strap', s, B0.tilt + dt, p),
          q = best.q;
        for (const d of [-8, 0, 8]) tryIt(seat, best.th, [q[0] + d, q[1], q[2] + d, q[3]]);
      }
    refine(6);
    refine(3);
    return { c: best.c, seat: { tilt: best.seat.tilt, pitch: best.seat.pitch }, th: best.th, q: best.q };
  });
  const seat = seatFor('strap', s, best.seat.tilt, best.seat.pitch, true);
  const rate = 1 / (F[1].t - F[0].t),
    R0 = (f) => lerp(best.q[0], best.q[2], f.e),
    S0 = (f) => lerp(best.q[1], best.q[3], f.e);
  const [dr, ds] = __L1.once('holdAbove2', HK, () => {
    const R = [],
      S = [];
    for (const f of F) {
      let bc = 1e18,
        br = 0,
        bs = 0;
      for (let a = -12; a <= 12; a += 4)
        for (let b = -12; b <= 12; b += 4) {
          const c = ev(f, seat, best.th, R0(f) + a, S0(f) + b).c + sq(a / 10) + sq(b / 10);
          if (c < bc) {
            bc = c;
            br = a;
            bs = b;
          }
        }
      R.push(br);
      S.push(bs);
    }
    return [blur1(R, 0.4 * rate), blur1(S, 0.4 * rate)];
  });
  return {
    seat,
    thumb: best.th,
    roll: best.q[2],
    swivel: best.q[3],
    at: (f) => {
      const x = clamp((f.t - F[0].t) * rate, 0, F.length - 1),
        j = Math.min(F.length - 2, Math.floor(x));
      const inv = xinv(f.T),
        toB = xmul(xinv(f.B), f.T),
        fromB = xinv(toB);
      const g = {
        ...f,
        inv,
        toB,
        p: xf(fromB, f.g),
        ax: qrot(fromB.q, f.ax),
        ref: qrot(fromB.q, norm(reject(f.up, f.ax))),
      };
      const e = ev(g, seat, best.th, R0(f) + lerp(dr[j], dr[j + 1], x - j), S0(f) + lerp(ds[j], ds[j + 1], x - j));
      const q = qmul(f.T.q, e.hq);
      return { p: xf(f.B, f.g), q, pole: e.pole, w: e.w, lq: e.hq, ap: qrot(q, [0, -1, 0]) };
    },
  };
}
function keyed(f, t0 = -0.5, t1 = LP.DUR + 0.2) {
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
      w: [0, 0, 0],
      a: mul(add(sub(b.c, a.c), sub(o.c, a.c)), HZ * HZ),
      held: 1,
    });
  }
  return track(S, t0);
}
/* 
                                                                                                      
                                                                                                          
 */
function shiftArm(P, s, d) {
  const A = P.arm[s],
    N = s ? 'R' : 'L',
    sg = sgn(s),
    sh = A.sh;
  const pole = norm(reject(sub(A.el, sh), norm(sub(A.wr, sh))));
  const k = ik2(sh, add(A.wr, d), DIM.upper, DIM.fore, pole, 0.12),
    d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1)),
    q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
  const a0 = A.wrist,
    a1 = wristAngles(q2, A.hq, s),
    keep = 0.6;
  let fl = lerp(a0.flex, a1.flex, keep),
    dv = lerp(a0.dev, a1.dev, keep);
  const cap = Math.max(0.95, a0.load),
    l = wristLoad(fl, dv);
  if (l > cap) {
    fl = WRIST.c0 + ((fl - WRIST.c0) * cap) / l;
    dv = WRIST.d0 + ((dv - WRIST.d0) * cap) / l;
  }
  let dp = a1.pron - a0.pron;
  dp -= 360 * Math.round(dp / 360);
  const hq = handFrom(q2, s, fl, dv, a0.pron + dp * keep),
    wa = wristAngles(q2, hq, s);
  const tw = clamp(-sg * (wa.pron - 60) * D2R, -2.2, 2.2),
    qf = qmul(q2, qaxis([0, 1, 0], tw * 0.7));
  const ax = norm([sg, -0.25, 0.1]),
    swing = Math.atan2(d1[2], -d1[1]);
  P.B['scye' + N] = { q: qaxis(ax, -sg * swing * 0.8), p: sh };
  P.B['uarm' + N] = { q: q1, p: sh };
  P.B['farm' + N] = { q: q2, p: k.mid };
  P.B['cuff' + N] = { q: qf, p: k.mid };
  P.B['hand' + N] = { q: hq, p: k.end };
  P.arm[s] = { ...A, el: k.mid, wr: k.end, bend: k.bend, twist: tw, q1, q2, qf, hq, over: k.over, wrist: wa };
}
export function perform(G, E = 1, cfg = {}) {
  const o = cfg.lock || {};
  const plan = LP.lockPlan(E, o),
    { T, D: depth, pace } = plan;
  const W = LP.hatchFrame(G.L, G.hull),
    D = (v) => [0, 1, 2].map((i) => W.x[i] * v[0] + W.y[i] * v[1] + W.z[i] * v[2]),
    P = (v) => add(W.p, D(v));
  const toT = (F) => ({ q: qbasis(D(F.x), D(F.y), D(F.z)), p: P(F.p) });
  const bagT = (t) => toT(plan.at(t));
  const { a0, a1 } = plan,
    seat = LP.SEAT.p,
    jam = plan.at(T.hit - 0.26).p;
  const rel = (c, a, r, f, u) => {
    const fw = [Math.cos(a), 0, Math.sin(a)],
      rt = cross(fw, [0, 1, 0]);
    return add(mad(mad(c, rt, r), fw, f), [0, u, 0]);
  };
  const c0 = o.c0 || [-0.01, -0.54, 0.22],
    c1 = o.c1 || [-0.01, -0.53, 0.24],
    c2 = o.c2 || [-0.02, -0.51, 0.3];
  const [tl, tw] = o.tilt || [8, 0.1];
  const [l0, l1, l2] = o.lean || [30, 33, 35];
  const share = o.share ?? 0.7;
  const across = sub(plan.S0, jam);
  across[1] *= 0.15;
  const follow = LP.glide(-0.2, T.land + 0.7, 1.1, 1.6),
    down = LP.glide(T.hit - 0.2, T.off + 0.6, 1.1, 1.5);
  const lean = LP.glide(T.hit - 0.5, T.off + 0.3, 1.2, 1.4),
    back = LP.glide(T.off + 0.1, T.end + 1.2, 1.2, 1.4);
  const up = D([0, 1, 0]);
  const poseAt = (t) => {
    const u = follow(t),
      d = down(t),
      l = lean(t),
      b = back(t);
    const c = mad(mix(jam, seat, d), across, share * (1 - u));
    let r = mix(mix(c0, c1, u), c2, d);
    r = add(r, [0.02 * l, 0.03 * l * (1 - 0.3 * b), 0]);
    r = add(r, mul([0.0, 0.02, 0.0], b * pace));
    const a = lerp(lerp(a1, a0, 0.7), a1, u) + tw * (0.7 + 0.4 * l) - 0.03 * b * pace;
    const ln = (lerp(lerp(l0, l1, u), l2, l) + 2 * l - 2 * b * pace) * D2R,
      side = tl * (0.5 + 0.6 * l) * (1 - 0.2 * b) * D2R;
    const f = D([Math.cos(a), 0, Math.sin(a)]),
      L = cross(up, f);
    const spine = norm(add(add(mul(up, Math.cos(ln)), mul(f, Math.sin(ln))), mul(L, Math.sin(side))));
    const q = qlook(f, spine);
    return { q, c: add(P(rel(c, a1, ...r)), qrot(q, sub(DIM.com, DIM.chest))), a, lean: ln };
  };
  const tr = keyed(poseAt);
  const ab = LP.footHeading(),
    fa = LP.footAxes(),
    fb = D(fa.forward),
    nb = D(fa.normal),
    Lb = cross(nb, fb),
    base = P(o.foot || LP.FOOT.center);
  const feet = (s, t) => {
    const sg = sgn(s),
      q = qmul(qlook(fb, nb), qaxis([0, 1, 0], sg * (o.toe ?? 0.12)));
    const dr = Math.sin(t * 0.9 + s * 2.1) * 0.05;
    return {
      ankle: mad(mad(mad(base, Lb, sg * (o.stance ?? 0.125)), nb, 0.12), fb, o.fa ?? 0),
      q,
      pole: norm(add(add(fb, mul(Lb, sg * ((o.splay ?? 0.25) + dr + 0.06 * s))), mul(nb, o.kup ?? 0))),
    };
  };
  const contacts = [{ hand: 2, t0: -9, t1: 99, p: base }];
  const pl = o.pole || [1, -0.8, -0.1],
    gu = o.gup || [0, -0.55, 1];
  const ease2 = LP.glide(0.8, T.hit + 1.6, 1.2, 1.4);
  const REL = o.rel ?? 1.5;
  for (const s of [0, 1]) {
    const m = s ? 1 : -1,
      t1 = T.free[s];
    contacts.push({
      hand: s,
      t0: -9,
      t1,
      hold: 'strap',
      on: 'stow',
      size: [0.03, 0.014],
      surface: false,
      p: (t) => xf(bagT(t), plan.grip(s, t)),
      axis: (t) => qrot(bagT(t).q, LP.GRIPS[s].axis),
      up: (t) => (t > t1 + 0.5 / HZ ? [0, 0, 0] : qrot(bagT(t).q, [gu[0] * m, gu[1], gu[2]])),
      rollSpan: 0,
      thumb: s ? -1 : 1,
      pole: [sgn(s) * pl[0] * (s ? 1.2 : 0.85), pl[1] * (s ? 0.8 : 1), pl[2]],
      reach: 1.0,
      release: REL,
      lim: 1,
      strain: (t) => (0.5 + (0.8 * plan.loadOf(s, t)) / depth) * (1 - smoother(T.off - 0.2, t1, t)),
    });
    const k = contacts[s + 1];
    let G;
    Object.defineProperty(k, 'G', {
      configurable: true,
      enumerable: true,
      get: () => G,
      set: (g) => {
        const ax = LP.GRIPS[s].axis,
          up = [gu[0] * m, gu[1], gu[2]];
        const frame = (i) => {
          const st = tr.S[k.i0 + i],
            t = st.t,
            d = plan.dent(s, t),
            gp = plan.grip(s, t),
            hx = LP.H[0] * (1 - 0.24 * plan.sink(t)),
            hy = LP.H[1];
          const top = (x, y) => {
            const out = Math.max(Math.abs(x) - hx, -y - hy, 0),
              near = 1 - smooth(0.05, 0.25, Math.hypot(x - gp[0], y - gp[1]));
            return (
              LP.H[2] -
              d * (0.2 + 0.8 * near) -
              0.03 * smooth(-0.08, 0.02, Math.max(Math.abs(x) - hx, -y - hy)) -
              2 * out
            );
          };
          return { t, T: fromCom(st.q, st.c), B: bagT(t), g: gp, ax, up, top, e: ease2(t) };
        };
        const fr = [];
        for (let i = 0; i < g.length; i += 12) fr.push(frame(i));
        const h = holdAbove(s, fr, k.pole, { lift: o.lift, span: o.span, thumb: o.thumb?.[s] });
        G = g.map((_, i) => h.at(frame(i)));
        Object.assign(k.sol, { G, seat: h.seat, thumb: h.thumb, roll: h.roll, swivel: h.swivel });
      },
    });
  }
  const pulls = (
    o.pulls || [
      [-0.07, -0.21, 0.1],
      [0.04, -0.12, 0.08],
    ]
  ).map((v) => mul(v, pace));
  const draw = [0, 1].map((s) => LP.glide(T.free[s], T.free[s] + REL, 0.6, 1.0));
  const ends = [];
  const endOf = (s) => {
    if (ends[s]) return ends[s];
    const k = contacts[s + 1],
      g = k.G[k.G.length - 1],
      q2 = armOn(s, g.w, g.pole);
    const v = mul(sub(g.w, k.G[k.G.length - 7].w), HZ / 6);
    const dn = norm(sub(g.w, shoulder(s))),
      p0 = norm(reject(k.pole, dn)),
      p1 = norm(reject(g.pole, dn)),
      sw = Math.atan2(dot(cross(p0, p1), dn), dot(p0, p1)) / D2R;
    const st = tr.at(k.t1 + 1),
      toB = xmul(xinv(bagT(k.t1)), fromCom(st.q, st.c)),
      fromB = xinv(toB);
    let goal = xf(fromB, add(xf(toB, g.w), pulls[s]));
    const sh = shoulder(s);
    for (let i = 0; i < 40 && len(sub(goal, sh)) < 0.29; i++) goal = add(goal, [sgn(s) * 0.005, -0.002, 0.002]);
    let settle = 0,
      bc = 1e18;
    for (let a = -24; a <= 24; a += 3) {
      const el = ik2(shoulder(s), goal, DIM.upper, DIM.fore, swivelPole(s, goal, k.pole, sw + a), 0.12).mid,
        eb = xf(toB, el),
        wb = xf(toB, goal);
      const c =
        400 * sq(eb[2] - wb[2] + 0.02) +
        0.5 * sq(a / 30) +
        400 * sq(over(norm(sub(el, shoulder(s)))[1], 0.5)) +
        2000 * sq(inBody(el, 0.07));
      if (c < bc) {
        bc = c;
        settle = a;
      }
    }
    return (ends[s] = { g, k, v, sw, settle, goal, a: wristAngles(q2, limitWrist(q2, g.lq, s, 1.05), s) });
  };
  const C = pose(tr, {
    contacts,
    energy: 0,
    feet,
    pelvis: (t) => {
      const b = poseAt(t - 0.25);
      return [-clamp(b.lean * (o.pel ?? 0.6), -0.1, 0.5), clamp((b.a - ab) * 0.6, -0.5, 0.6), 0];
    },
    free: (s, t) => {
      const { g, k, a, v, sw, settle, goal: goal0 } = endOf(s),
        u = t - k.t1;
      const e = draw[s](t),
        rise = Math.sin(Math.PI * clamp(u / REL)) ** 2,
        dr = Math.sin(t * 1.3 + s * 2) * 0.008 * e;
      const st = tr.at(t),
        inv = qinv(st.q),
        body = fromCom(st.q, st.c);
      const a0 = sub(xf({ q: inv, p: [0, 0, 0] }, sub(g.p, body.p)), qrot(qmul(inv, g.q), k.sol.seat.at));
      const goal = add(goal0, [0, dr, 0]);
      const off = add(
        qrot(inv, qrot(bagT(k.t1).q, [0, 0, 0.05 * pace * rise])),
        mul(v, Math.max(0, u) * Math.exp(-Math.max(0, u) / 0.25)),
      );
      const lift = smoother(0.05, 0.9, u / REL),
        upB = qrot(inv, qrot(bagT(k.t1).q, [0, 0, 1])),
        way = sub(goal, a0),
        hgt = dot(way, upB);
      const want = add(mad(mad(a0, mad(way, upB, -hgt), e), upB, hgt * Math.max(e, hgt > 0 ? lift : 0)), off);
      const pole = swivelPole(s, want, k.pole, sw + settle * e);
      const ang = [lerp(a.flex, 0, 0.6), lerp(a.dev, 3, 0.5), lerp(a.pron, 40, 0.5)];
      const q = handFrom(armOn(s, want, pole), s, ...ang);
      const b = smoother(0, 1, u / REL);
      const wrist = u < 0 ? g.w : u >= REL ? want : b > 1e-5 ? mad(a0, sub(want, a0), 1 / b) : a0;
      return { wrist, ang, dir: qrot(q, [0, -1, 0]), back: qrot(q, [0, 0, 1]), grip: 0.3, pole };
    },
  });
  const loose = [0, 0];
  C.gloves = {
    hold: 'strap',
    act: { fist: true, carry: 'strap', duration: LP.DUR },
    duration: LP.DUR,
    drive: (t, side, inp) => {
      const s = side === 'R' ? 1 : 0,
        u = t - T.free[s];
      if (u > -0.15 && inp.hold) inp.grip = 1 - smooth(-0.15, 0.45, u);
      if (u > 0)
        inp.curl = 0.35 - 0.2 * smooth(0, 0.5, u) * (1 - smooth(0.6, 1.6, u)) + (s ? -0.06 : 0.1) * smooth(0.4, 1.3, u);
      const th = smooth(-0.03, 0.22, u) * (1 - smooth(0.35, 1.0, u)) * (o.letGo ?? 1);
      const lo = loose[s] * (1 - smooth(0, 0.4, u));
      if (th > 0 || lo > 0) {
        const F = { ...(inp.fingers || {}) },
          k = (v) => (typeof v === 'number' ? v : 0);
        if (th > 0)
          F.thumb = { lift: 20 * th + k(F.thumb) * 10, flex: -30 * th + k(F.thumb) * 25, tip: k(F.thumb) * 35 };
        for (const d of ['index', 'middle', 'ring', 'little'])
          F[d] = { mcp: -30 * th - 3 * lo + k(F[d]) * 35, pip: -9 * lo + k(F[d]) * 40, dip: -6 * lo + k(F[d]) * 25 };
        inp.fingers = F;
      }
      return inp;
    },
  };
  const solved = C.sample,
    layers = [null, null];
  C.sample = (t) => {
    const r = solved(t),
      up = [layers[0] ? layers[0](t) : 0, layers[1] ? layers[1](t) : 0];
    if (!(up[0] > 1e-6) && !(up[1] > 1e-6)) return r;
    const Q = { ...r.P, B: { ...r.P.B }, arm: r.P.arm.slice() },
      z = qrot(qinv(r.T.q), qrot(bagT(t).q, [0, 0, 1]));
    for (const s of [0, 1]) if (up[s] > 1e-6) shiftArm(Q, s, mul(z, up[s]));
    return { ...r, P: Q };
  };
  C.joints = (t) => {
    const { T: F } = C.sample(t);
    return { tetherL: xf(F, DIM.ring), tetherR: xf(F, [-DIM.ring[0], DIM.ring[1], DIM.ring[2]]), frame: mat(F.q, F.p) };
  };
  const contactsOut = [
    ...[0, 1].flatMap((s) => {
      const limb = s ? 'handR' : 'handL';
      return [
        { who: 'C', limb, on: 'stow', kind: 'strap', t0: 0, t1: T.land },
        { who: 'C', limb, on: 'stow', kind: 'press', t0: T.land, t1: T.free[s] },
      ];
    }),
    { who: 'C', limb: 'feet', on: 'foot', kind: 'foot', t0: 0, t1: T.end, at: base },
  ];
  const events = [
    { t: 0, dur: T.land, who: 'C', what: 'guides the stowage bag across to the slot by both handles' },
    { t: T.land, dur: T.hit - T.land, who: 'C', what: 'bag comes to rest on the lips of the slot' },
    { t: T.hit, dur: T.off - T.hit, who: 'C', what: 'presses the bag into the slot in one long push' },
    { t: T.off, dur: T.end - T.off, who: 'C', what: 'eases off, lets go and draws the hands back' },
  ];
  const c = o.cam || LP.CAM,
    k0 = LP.camAt(0, c),
    cp = P(k0.position),
    ct = P(k0.target);
  return {
    cast: { C },
    ...LP.stowage(plan),
    events,
    contacts: contactsOut,
    props: [],
    softContact: { t0: T.land, t1: T.off, at: (t) => P(plan.at(t).p) },
    proposedCamera: c.follow
      ? {
          position: cp,
          target: ct,
          up: D(c.up),
          fov: c.fov,
          ease: 'linear',
          keys: Array.from({ length: 31 }, (_, i) => {
            const q = LP.camAt((i / 30) * LP.DUR, c);
            return {
              t: (i / 30) * LP.DUR,
              u: i / 30,
              position: P(q.position),
              target: P(q.target),
              up: D(q.up),
              fov: q.fov,
            };
          }),
        }
      : { position: mad(cp, sub(cp, ct), 0.02), to: mad(cp, sub(cp, ct), -0.03), target: ct, up: D(c.up), fov: c.fov },
    proposedSun: norm(D(o.sun || LP.SUN)),
    lock: {
      energy: E,
      o,
      beats: T,
      depth,
      recess: LP.RECESS,
      frame: (t) => LP.frameW(W, plan.at(t)),
      load: plan.load,
      arms: (t) => {
        const { T: F, P: Q } = solved(t);
        return Q.arm.map((A) => [xf(F, A.wr), xf(F, A.el)]);
      },
      layer: {
        loosen: (s, k) => {
          loose[s] = k || 0;
        },
        set: (s, f) => {
          layers[s] = f;
        },
        at: (s, t) => (layers[s] ? layers[s](t) : 0),
        now: (t) => {
          const { T: F, P: Q } = C.sample(t);
          return Q.arm.map((A) => [xf(F, A.wr), xf(F, A.el)]);
        },
      },
    },
  };
}
export default { perform };
