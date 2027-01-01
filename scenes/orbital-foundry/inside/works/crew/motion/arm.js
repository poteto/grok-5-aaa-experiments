import * as __fm from '../../../join-fast/motion/setup.js';

import { BIND, MARKS } from '../skel.js';
import {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  clamp,
  perp,
  qmul,
  qrot,
  qinv,
  qaxis,
  qmap,
  wrap,
  Z,
  D2R,
} from './math.js';
const S2 = Math.SQRT1_2;
export const ARM = {};
for (const [s, k] of [
  ['L', 1],
  ['R', -1],
])
  ARM[s] = {
    k,
    a0: [k * S2, -S2, 0],
    n0: [-k * S2, -S2, 0],
    t0: Z,
    la: dist(BIND['arm' + s], BIND['fore' + s]),
    lb: dist(BIND['fore' + s], BIND['hand' + s]),
    grip: sub(MARKS['grip' + s][1], BIND['hand' + s]),
    sh: sub(BIND['arm' + s], BIND['chest']),
  };
/*                                                             */
export const handQ = (side, d, t) => qmap(ARM[side].a0, Z, d, t);
/*                                 */
export function basisOf(ax, hint) {
  let u = perp(hint || [0.3, 0.5, 0.8], ax);
  if (len(u) < 1e-3) u = perp([1, 0.2, 0.1], ax);
  u = norm(u);
  return [u, cross(ax, u)];
}
function ik(A, S, W, pole) {
  const d = sub(W, S),
    L = len(d) || 1e-6,
    dir = mul(d, 1 / L),
    max = A.la + A.lb;
  const Lc = clamp(L, 0.29, max * 0.998);
  let p = perp(pole, dir);
  p = len(p) < 1e-5 ? basisOf(dir)[0] : norm(p);
  const x = (A.la * A.la - A.lb * A.lb + Lc * Lc) / (2 * Lc),
    h = Math.sqrt(Math.max(0, A.la * A.la - x * x));
  return { E: add(madd(S, dir, x), mul(p, h)), W: madd(S, dir, Lc), reach: L / max, L, p };
}
/*                                                                                                              */
export function wrist(side, S, E, W, d, t, n) {
  const A = ARM[side],
    f = norm(sub(W, E));
  const fd = dot(f, d),
    fn = dot(f, n),
    ft = dot(f, t);
  const ext = Math.atan2(fn, fd) / D2R,
    uln = Math.atan2(ft, fd) / D2R;
  let inside = perp(sub(S, E), f);
  inside = len(inside) < 1e-4 ? t : norm(inside);
  const out = A.k < 0 ? cross(f, inside) : cross(inside, f);
  const dors = norm(perp(mul(n, -1), f));
  const pron = Math.atan2(dot(dors, inside), dot(dors, out)) / D2R;
  return { ext, uln, pron, load: wristLoad(ext, uln) };
}

export const wristLoad = (ext, uln) => Math.hypot((ext - 8) / 45, (uln - 8) / 26);
/*                                            */
export const POLE = [0.6, -0.75, -0.25];

export function tryArm(side, fr, d, t, sw, pref) {
  const A = ARM[side],
    n = mul(cross(d, t), A.k);
  const S = fr.S || add(fr.ch.pos, qrot(fr.ch.quat, A.sh));
  const W = madd(fr.at, d, -0.09);
  const dir = norm(sub(W, S));
  const PL = fr.pole || POLE;
  let p0 = perp(pref || qrot(fr.ch.quat, [PL[0] * A.k, PL[1], PL[2]]), dir);
  p0 = len(p0) < 1e-3 ? basisOf(dir)[0] : norm(p0);
  const pole = sw ? qrot(qaxis(dir, sw * A.k), p0) : p0;
  const r = ik(A, S, W, pole);
  const st = wrist(side, S, r.E, r.W, d, t, n);
  if (fr.flat) st.load = Math.hypot((st.ext - 22) / 50, (st.uln - 8) / 30);
  let c = 3 * st.load * st.load + 40 * Math.max(0, st.load - 0.75) ** 2;
  const ap = Math.abs(st.pron - 15);
  c += (ap / 70) ** 2 * 0.4 + (Math.max(0, ap - 75) / 10) ** 2 * 1.5;
  if (fr.strict) c += (Math.max(0, Math.abs(st.pron) - 82) / 6) ** 2 * 2 + 0.5 * (Math.abs(st.pron) / 90) ** 2;
  c += 2000 * Math.max(0, r.reach - 0.97) ** 2 + 400 * Math.max(0, 0.3 - r.L) ** 2;
  c += (sw / 0.9) ** 2 * 0.5;
  const iq = fr.iq || qinv(fr.ch.quat);
  for (const P of [r.E, mix(r.E, r.W, 0.5)]) {
    const l = qrot(iq, sub(P, fr.ch.pos));
    const y = clamp(l[1], -0.35, 0.15),
      e = Math.hypot(l[0] / 0.25, (l[1] - y) / 0.2, l[2] / 0.21);
    if (e < 1) c += 60 * (1 - e) ** 2 + 4 * (1 - e);
    const hl = dist(l, [0, 0.42, 0.02]);
    if (hl < 0.23) c += 200 * (0.23 - hl) ** 2 + 20 * (0.23 - hl);
  }
  const u = qrot(iq, norm(sub(r.E, S)));
  c +=
    8 * Math.max(0, -u[2] - 0.45) ** 2 +
    8 * Math.max(0, -u[0] * A.k - 0.2) ** 2 +
    12 * Math.max(0, u[1] - 0.1) ** 2 +
    2 * Math.max(0, u[1] - 0.1);
  if (fr.strict) {
    const ex = qrot(iq, sub(r.E, fr.ch.pos))[0] * A.k;
    c +=
      300 * Math.max(0, 0.13 - ex) ** 2 +
      20 * Math.max(0, 0.13 - ex) +
      40 * Math.max(0, u[1] + 0.15) ** 2 +
      20 * Math.max(0, -u[2] - 0.2) ** 2;
  }
  if (fr.clear)
    for (const [P, rad] of [
      [r.E, 0.06],
      [mix(r.E, r.W, 0.5), 0.055],
      [r.W, fr.flat ? 0.02 : 0.04],
    ]) {
      const g = fr.clear(P) - rad;
      if (g < 0) c += 800 * g * g + 30 * -g;
    }
  return { c, st, E: r.E, W: r.W, pole, reach: r.reach, d, t, n };
}
const SW = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2];
export function bestSwivel(side, fr, d, t, list = SW) {
  let b = null;
  for (const sw of list) {
    const r = tryArm(side, fr, d, t, sw);
    if (!b || r.c < b.c) {
      b = r;
      b.sw = sw;
    }
  }
  return b;
}
/*                                                                                                          */
export function quickFitC(side, fr, ax, ref, rolls, list) {
  return __fm.memo(
    'fit|' + [side, fr.ch.pos, fr.ch.quat, fr.at, ax, ref, rolls].join('|'),
    () => quickFit(side, fr, ax, ref, rolls, list).c,
  );
}
export function quickFit(side, fr, ax, ref, rolls = 12, list = [-0.8, 0, 0.8]) {
  prep(side, fr);
  const [u, v] = basisOf(ax, ref);
  let b = null;
  for (const sg of [1, -1])
    for (let i = 0; i < rolls; i++) {
      const a = (i / rolls) * 2 * Math.PI,
        d = add(mul(u, Math.cos(a)), mul(v, Math.sin(a)));
      const r = bestSwivel(side, fr, d, mul(ax, sg), list);
      if (!b || r.c < b.c) {
        b = r;
        b.sign = sg;
      }
    }
  return b;
}
/*                                                                                                                                  */
export function flatAxes(side, f, n, p) {
  const d = add(mul(f, Math.cos(p)), mul(n, Math.sin(p)));
  return [d, mul(cross(n, f), ARM[side].k)];
}
function prep(side, fr) {
  fr.S ||= add(fr.ch.pos, qrot(fr.ch.quat, ARM[side].sh));
  fr.iq ||= qinv(fr.ch.quat);
  return fr;
}
/* 
                                                                                                                 
                                                   
                                                                   
 */
export function solveHold(side, t0, t1, sample, o = {}) {
  const A = ARM[side],
    span = Math.max(0.05, t1 - t0),
    N = clamp(Math.ceil(span * (o.hz || 8)), 4, 60);
  const __k = __fm.on() ? 'grip|' + [side, t0, t1, N, JSON.stringify(o)].join('|') : '',
    __s = __k ? __fm.get(__k) : undefined;
  const F = [];
  if (!__s)
    for (let i = 0; i <= N; i++) {
      const t = t0 + (span * i) / N,
        f = prep(side, { ...sample(t), time: t, flat: o.flat, pole: o.pole, strict: o.strict });
      f.ax = norm(f.ax);
      [f.u, f.v] = basisOf(f.ax, f.ref);
      F.push(f);
    }
  const NR = o.rolls || 24,
    dt = span / N;
  const dirAt = (f, a) => add(mul(f.u, Math.cos(a)), mul(f.v, Math.sin(a)));
  const frame = (f, a, sg, tilt = 0) => {
    let d = dirAt(f, a),
      t;
    if (o.flat) return flatAxes(side, d, f.ax, tilt || 0.5);
    t = mul(f.ax, sg);
    if (tilt) {
      const n = mul(cross(d, t), A.k),
        q = qaxis(n, tilt);
      d = qrot(q, d);
      t = qrot(q, t);
    }
    return [d, t];
  };
  const signs = o.flat ? [1] : o.sign ? [o.sign] : [1, -1];
  //
  let best = __s ? { sg: __s.sg } : null;
  const stride = N > 24 ? 2 : 1,
    idx = [];
  for (let i = 0; i <= N; i += stride) idx.push(i);
  if (idx[idx.length - 1] !== N) idx.push(N);
  const move = o.move ?? 1.2,
    swK = (o.sw ?? 1.4) / 1.4;
  if (!__s)
    for (const sg of signs) {
      const C = idx.map((i) =>
        Array.from({ length: NR }, (_, j) => {
          const [d, t] = frame(F[i], (j / NR) * 2 * Math.PI, sg);
          return Math.min(
            60,
            bestSwivel(
              side,
              F[i],
              d,
              t,
              [-1, -0.5, 0, 0.5, 1].map((v) => v * swK),
            ).c,
          );
        }),
      );
      let acc = C[0].slice();
      const back = [null];
      const reachK = Math.max(1, Math.round(NR / 12));
      for (let i = 1; i < idx.length; i++) {
        const nx = [],
          bk = [];
        for (let j = 0; j < NR; j++) {
          let m = 1e18,
            from = j;
          for (let k = -reachK; k <= reachK; k++) {
            const jj = (j + k + NR) % NR,
              v = acc[jj] + move * k * k;
            if (v < m) {
              m = v;
              from = jj;
            }
          }
          nx.push(m + C[i][j]);
          bk.push(from);
        }
        acc = nx;
        back.push(bk);
      }
      let j = 0;
      for (let q = 1; q < NR; q++) if (acc[q] < acc[j]) j = q;
      const cost = acc[j] / idx.length;
      if (!best || cost < best.cost) {
        const path = [j];
        for (let i = idx.length - 1; i > 0; i--) {
          j = back[i][j];
          path.unshift(j);
        }
        best = { cost, sg, path };
      }
    }
  //
  const un = __s ? [] : [(best.path[0] / NR) * 2 * Math.PI];
  if (!__s)
    for (let i = 1; i < idx.length; i++) un.push(un[i - 1] + wrap((best.path[i] / NR) * 2 * Math.PI - un[i - 1]));
  let roll = __s
    ? __s.roll
    : F.map((_, i) => {
        let k = 0;
        while (k < idx.length - 2 && idx[k + 1] < i) k++;
        const u = (i - idx[k]) / (idx[k + 1] - idx[k]);
        return un[k] + (un[k + 1] - un[k]) * u;
      });
  const blur = (a, w = 2, passes = 2) => {
    for (let p = 0; p < passes; p++)
      a = a.map((_, i) => {
        let s = 0;
        for (let k = -w; k <= w; k++) s += a[clamp(i + k, 0, a.length - 1)];
        return s / (2 * w + 1);
      });
    return a;
  };
  if (!__s) roll = blur(roll);
  //
  const maxT = (o.tilt ?? 14) * D2R;
  //
  const tilts = o.flat ? [0.25, 0.35, 0.45, 0.55, 0.65, 0.7] : maxT ? [-maxT, -maxT / 2, 0, maxT / 2, maxT] : [0];
  let sw = __s ? __s.sw : [],
    tilt = __s ? __s.tilt : [],
    prevSw = null,
    prevT = 0;
  if (!__s)
    for (let i = 0; i <= N; i++) {
      let b = null;
      for (const dr of [-0.2, -0.1, 0, 0.1, 0.2])
        for (const tl of tilts) {
          const [d, t] = frame(F[i], roll[i] + dr, best.sg, tl);
          for (const s0 of [-1.4, -1.1, -0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8, 1.1, 1.4]) {
            const s = s0 * swK;
            if (prevSw !== null && Math.abs(s - prevSw) > 0.6) continue;
            const r = tryArm(side, F[i], d, t, s);
            const c =
              r.c +
              (o.flat ? (tl - 0.4) ** 2 * 4 : (tl / (maxT || 1)) ** 2 * 0.5) +
              dr * dr * 4 +
              (prevSw === null ? 0 : (s - prevSw) ** 2 * 2 + (tl - prevT) ** 2 * 6);
            if (!b || c < b.c) b = { c, s, tl, dr };
          }
        }
      sw.push(b.s);
      tilt.push(b.tl);
      roll[i] += b.dr * 0.7;
      prevSw = b.s;
      prevT = b.tl;
    }
  if (!__s) {
    sw = blur(sw, 2, 2);
    tilt = blur(tilt, 2, 2);
    roll = blur(roll, 1, 2);
  }
  const get = (a, t) => {
    const u = clamp((t - t0) / dt, 0, N - 1e-6),
      i = Math.floor(u);
    return a[i] + (a[i + 1] - a[i]) * (u - i);
  };
  let peak = __s ? __s.peak : 0,
    sum = __s ? __s.sum : 0,
    pron = __s ? __s.pron : 0;
  if (!__s)
    for (let i = 0; i <= N; i++) {
      const [d, t] = frame(F[i], roll[i], best.sg, tilt[i]);
      const r = tryArm(side, F[i], d, t, sw[i]);
      peak = Math.max(peak, r.st.load);
      sum += r.c;
      if (Math.abs(r.st.pron) > Math.abs(pron)) pron = r.st.pron;
    }
  if (__k && __fm.recording()) __fm.put(__k, { sg: best.sg, roll, sw, tilt, peak, sum, pron }, 5);
  return {
    sign: best.sg,
    cost: sum / (N + 1),
    peak,
    pron,
    /*                           */
    at(t, f) {
      f.ax = norm(f.ax);
      [f.u, f.v] = basisOf(f.ax, f.ref);
      const [d, th] = frame(f, get(roll, t), best.sg, get(tilt, t));
      return { q: handQ(side, d, th), sw: get(sw, t) };
    },
  };
}
