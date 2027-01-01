import * as __L1 from '../../lib/l1snap.js';
//
//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qfromto,
  qbasis,
  xf,
  xinv,
  D2R,
} from './math.js';
import { DIM, ik2, boneQ, twistOf, wristAngles, WRIST, GRIP, gripQ } from './rig.js';

const R2D = 180 / Math.PI;
const rotv = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
const over = (v, m) => (v > m ? v - m : 0);
const sq = (v) => v * v;

//
//
export const SEATS = {
  rail: { at: [0, -0.04, 0.093], tilt: 12, roll: 6, pitch: 0 },
  tool: { at: [0.004, -0.048, 0.082], tilt: 20, roll: -6, pitch: 0 },
  strap: { at: [0.001, -0.033, 0.098], tilt: 8, roll: -20, pitch: 0 },
  push: { at: [0, -0.022, 0.07], tilt: 0, roll: -6, pitch: 0 },
};
let seatSource = null;
const seatCache = new Map();
/*                                                                                                                 */
export function useSeats(fn, bases) {
  seatSource = fn;
  if (bases) for (const k in bases) SEATS[k] = { ...SEATS[k], ...bases[k] };
  seatCache.clear();
}

/*                                                                                                             */
export function seatFor(kind, s, tilt, pitch = 0, fit = false) {
  const B = SEATS[kind] || SEATS.rail;
  tilt ??= B.tilt;
  if (kind === 'fixed') {
    const key = 'fixed' + s;
    if (seatCache.has(key)) return seatCache.get(key);
    const axis = [s ? 1 : -1, 0, 0],
      up = [0, 0, 1],
      Z = [0, -1, 0],
      q = qbasis([1, 0, 0], up, Z);
    const r = { kind, tilt: 0, pitch: 0, name: 'tool', at: GRIP, axis, up, forward: Z, q, inv: qinv(q) };
    seatCache.set(key, r);
    return r;
  }
  fit = (fit || !!seatSource?.cheap) && !!seatSource;
  const key = `${kind}|${s}|${tilt}|${pitch}|${fit}`;
  let r = seatCache.get(key);
  if (r) return r;
  let c = fit && seatSource(kind, tilt, pitch);
  if (!c) {
    const t = tilt * D2R,
      p = pitch * D2R,
      X = norm([Math.cos(t) * Math.cos(p), Math.sin(p), Math.sin(t) * Math.cos(p)]);
    c = { at: B.at, axis: X, up: rotv(norm(reject([0, 1, 0], X)), X, B.roll * D2R) };
  }
  const m = s ? 1 : -1,
    cv = (v) => [v[0] * m, -v[2], v[1]];
  const at = cv(c.at),
    axis = norm(cv(c.axis)),
    up = norm(reject(cv(c.up), axis));
  const X = s ? axis : mul(axis, -1),
    Z = cross(X, up);
  const q = qbasis(X, up, Z);
  r = { kind, tilt, pitch, name: c.name || kind, at, axis, up, forward: Z, q, inv: qinv(q) };
  seatCache.set(key, r);
  return r;
}
/*                                                                                                         */
export function handOn(seat, s, axis, up) {
  const X = s ? axis : mul(axis, -1);
  return qmul(qbasis(X, up, cross(X, up)), seat.inv);
}

//
export const basePole = (s, y) => {
  const sg = s ? -1 : 1,
    up = smooth(0.3, 0.8, y);
  return [sg * lerp(0.75, 1, up), lerp(-0.6, -0.2, up), lerp(-0.45, 0.1, up)];
};
const shoulder = (s) => [DIM.shoulder[0] * (s ? -1 : 1), DIM.shoulder[1], DIM.shoulder[2]];
const REACH = DIM.upper + DIM.fore;

/*                                                                         */
export function inBody(p, r) {
  let d = 0;
  //
  const y = clamp(p[1], -0.1, 0.5),
    ex = p[0] / (0.21 + r),
    ez = (p[2] - 0.0) / (0.17 + r),
    e = Math.hypot(ex, ez);
  if (e < 1 && p[1] > -0.15 && p[1] < 0.56) d = Math.max(d, (1 - e) * 0.2);
  //
  const bx = Math.abs(p[0]) - 0.16,
    by = Math.abs(p[1] - 0.38) - 0.12,
    bz = Math.abs(p[2] - 0.22) - 0.07;
  const o = Math.max(bx, by, bz);
  if (o < r) d = Math.max(d, r - o);
  const h = Math.hypot(p[0] - DIM.head[0], p[1] - DIM.head[1], p[2] - DIM.head[2]);
  if (h < 0.17 + r) d = Math.max(d, 0.17 + r - h);
  return d;
}

/*                                                                                    */
function evalArm(F, s, seat, roll, swiv, pole0, o) {
  const sh = F.sh,
    up = rotv(F.ref, F.ax, roll * D2R);
  const hq = handOn(seat, s, F.ax, up),
    w = sub(F.p, qrot(hq, seat.at));
  const d = sub(w, sh),
    L = len(d),
    dn = mul(d, 1 / L);
  const pole = rotv(pole0 || basePole(s, w[1]), dn, swiv * D2R);
  const k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12);
  const d1 = norm(sub(k.mid, sh)),
    d2 = norm(sub(k.end, k.mid));
  const q1 = boneQ(d1, mul(k.pole, -1)),
    q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
  const A = wristAngles(q2, hq, s);
  const load = A.load,
    tw = Math.abs(A.pron - WRIST.mid);
  const conf = 0.35 + 0.65 * smooth(0.15, 0.6, k.bend);
  let c = 4 * load * load + 60 * sq(over(load, 0.65)) + 400 * sq(over(load, 0.95));
  c += conf * (sq((A.pron - 40) / 60) + 2 * sq(over(tw, 70) / 10) + 6 * sq(over(tw, 82) / 5));
  c +=
    2000 * sq(over(L / REACH, 0.97)) + (o.tidy ? 600 * sq(over(0.6, L / REACH)) : 300 * sq(over(0.45, L / REACH) * 3));
  //
  let pen = 0;
  for (const u of [0.55, 1]) pen = Math.max(pen, inBody(mix(sh, k.mid, u), 0.07));
  for (const u of [0.4, 0.75]) pen = Math.max(pen, inBody(mix(k.mid, k.end, u), 0.06));
  c += (o.tidy ? 12000 : 4000) * pen * pen + (o.tidy ? 80 : 20) * pen;
  if (o.room) {
    //
    let q = 0;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const p = mix(k.mid, k.end, u);
      if (p[1] > -0.14 && p[1] < 0.6) q = Math.max(q, over(1.3, Math.hypot(p[0] / 0.23, (p[2] - 0.01) / 0.19)));
    }
    c += o.room * (400 * q * q + 20 * q);
  }
  if (o.tidy) c += 3000 * sq(over(0.27, k.mid[0] * (s ? -1 : 1)));
  //
  const sg = s ? -1 : 1;
  c += 200 * sq(over(d1[0] * -sg, 0.25)) + 200 * sq(over(-d1[2], 0.6)) + 100 * sq(over(d1[1], 0.85));
  if (o.lim) {
    //
    c += o.lim * (600 * sq(over(d1[1], 0.62)) + 600 * sq(over(-d1[2], 0.33)) + 600 * sq(over(d1[0] * -sg, 0.33)));
  }
  if (o.hullR) {
    const e = xf(F.T, k.mid),
      he = Math.hypot(e[1], e[2]) - o.hullR,
      ww = xf(F.T, w),
      hw = Math.hypot(ww[1], ww[2]) - o.hullR;
    const m = xf(F.T, mix(k.mid, k.end, 0.5)),
      hm = Math.hypot(m[1], m[2]) - o.hullR;
    const g = o.tidy ? over(0.18, he) + over(0.13, hm) + over(0.1, hw) : over(0.13, he) + over(0.1, hm) + over(0.1, hw);
    c += 4000 * g * g + 20 * g;
  }
  if (F.out) {
    //
    const g = over(-0.03, dot(sub(w, F.p), F.out)) + over(0.02, dot(sub(k.mid, F.p), F.out)) * 0.5;
    c += 4000 * g * g + 20 * g;
  }
  //
  if (o.bend && F.eye) {
    const a1 = reject(d1, F.eye),
      a2 = reject(d2, F.eye),
      l1 = len(a1),
      l2 = len(a2);
    if (l1 > 0.05 && l2 > 0.05) c += o.bend * sq(over(1.1, Math.acos(clamp(dot(a1, a2) / (l1 * l2), -1, 1))));
  }
  //
  if (o.show && F.eye) {
    const back = dot(up, F.eye),
      fwd = dot(cross(F.ax, up), F.eye) * (s ? 1 : -1);
    c += o.show * (sq(over(back, 0.1)) * 2 + 0.5 * over(0.2, fwd - 0.5 * back));
  }
  return { c, load, pron: A.pron, tw: tw * (conf > 0.5 ? 1 : 0.5), hq, w, pole, up };
}

//
function blur(a, r) {
  if (r < 0.3) return a.slice();
  const n = Math.ceil(2 * r),
    o = new Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let s = 0,
      w = 0;
    for (let k = -n; k <= n; k++) {
      const j = clamp(i + k, 0, a.length - 1),
        g = Math.exp(-(k * k) / (r * r));
      s += a[j] * g;
      w += g;
    }
    o[i] = s / w;
  }
  return o;
}
function holdPeak(a, n) {
  return a.map((_, i) => {
    let m = 0;
    for (let k = -n; k <= n; k++) {
      const v = a[clamp(i + k, 0, a.length - 1)];
      if (Math.abs(v) > Math.abs(m)) m = v;
    }
    return m;
  });
}

const val = (v, t) => (typeof v === 'function' ? v(t) : v);

/* 
                                                                                                
                                                                                                   
 */
export function solveHold(k, s, Ts, hz, o = {}) {
  //
  const given = !!(k.q || (k.press >= 10 && k.out));
  const kind = given ? 'fixed' : o.kind || 'rail',
    N = Ts.length,
    sh = shoulder(s),
    lock = kind === 'fixed' && (!given || o.kind === 'tool' || k.fixed);
  const W = Ts.map((T) => {
    const p = val(k.p, T.t),
      f = { T, inv: xinv(T), p, out: null };
    if (given) {
      let q = val(k.q, T.t);
      if (!q) {
        const ax = mul(norm(val(k.axis, T.t)), k.thumb || 1);
        q = gripQ(s ? -1 : 1, ax, mul(val(k.out, T.t), -1));
      }
      f.ax = qrot(q, [s ? 1 : -1, 0, 0]);
      f.given = qrot(q, [0, 0, 1]);
    } else {
      f.ax = norm(val(k.axis, T.t));
      f.out = val(k.out || k.up, T.t);
    }
    return f;
  });
  if (given) k = { ...Object.fromEntries(Object.entries(k).filter(([n]) => n !== 'out')), thumb: 1 };
  //
  let ref0;
  const mid = W[N >> 1];
  if (given) ref0 = W[0].given;
  else if (k.up || k.out) ref0 = norm(reject(W[0].out, W[0].ax));
  else if (lock) {
    //
    const th = k.thumb || 1,
      ap = norm(reject(sub(W[0].p, xf(W[0].T, sh)), W[0].ax)),
      X = mul(W[0].ax, s ? th : -th);
    ref0 = norm(cross(ap, X));
  } else {
    let m = [0, 0, 0];
    for (let i = 0; i < N; i += Math.max(1, N >> 3)) {
      const f = W[i],
        ap = norm(sub(f.p, xf(f.T, sh)));
      m = add(m, qrot(qfromto(f.ax, W[0].ax), reject(ap, f.ax)));
    }
    if (len(m) < 1e-3) m = reject(qrot(mid.T.q, [0, 0, 1]), W[0].ax);
    ref0 = norm(reject(add(norm(m), mul(qrot(W[0].T.q, [0, 1, 0]), 0.5)), W[0].ax));
  }
  let ref = ref0,
    pax = W[0].ax;
  for (const f of W) {
    ref = given
      ? f.given
      : k.up || k.out
        ? norm(reject(f.out, f.ax))
        : norm(reject(qrot(qfromto(pax, f.ax), ref), f.ax));
    pax = f.ax;
    f.ref = ref;
    f.lp = xf(f.inv, f.p);
    f.lax = qrot(f.inv.q, f.ax);
    f.lref = qrot(f.inv.q, ref);
    f.lout = f.out ? qrot(f.inv.q, f.out) : null;
    if (k.eye) f.leye = qrot(f.inv.q, norm(sub(k.eye, f.p)));
  }
  const frame = (i, th) => {
    const f = W[i];
    return { T: f.T, sh, p: f.lp, ax: mul(f.lax, th), ref: f.lref, out: f.lout, eye: f.leye };
  };
  const fixed = !!(k.out || k.up || given);
  const span = lock ? 0 : (k.rollSpan ?? (given ? 40 : k.up ? 30 : fixed ? 50 : 180));
  const pull = k.rollPull ?? (given ? 1.5 : k.up ? 2 : fixed ? 0.6 : 0.15);
  const pole0 = k.pole || o.pole || null;
  //
  let i0 = 0;
  while (i0 < N - 2 && W[i0].T.t < -0.05) i0++;
  const cnt = clamp(Math.round(((N - i0) / hz) * 8), 3, 12);
  const idx = Array.from({ length: cnt }, (_, j) => Math.round(i0 + ((N - 1 - i0) * j) / (cnt - 1)));
  const merit = (Fs, seat, roll, sw) => {
    let sum = 0,
      mx = 0,
      pk = 0;
    for (const F of Fs) {
      const e = evalArm(F, s, seat, roll, sw, pole0, o);
      sum += e.c;
      if (e.c > mx) mx = e.c;
      if (e.load > pk) pk = e.load;
    }
    return (
      sum / Fs.length +
      0.6 * mx +
      (k.swivel != null ? 2 : 0.5) * sq(sw / 40) +
      pull * sq(roll / 30) +
      400 * sq(over(pk, 0.8)) +
      0.4 * sq((seat.tilt - (SEATS[kind] || SEATS.rail).tilt) / 10) +
      0.3 * sq(seat.pitch / 6)
    );
  };
  const B = SEATS[kind] || SEATS.rail;
  const rolls = [];
  const step = fixed ? 10 : 20;
  if (lock) rolls.push(0);
  else for (let r = -span; r <= span - (fixed ? 0 : 1); r += step) rolls.push(r);
  const sws =
    k.swivel != null
      ? [-1, -0.5, 0, 0.5, 1].map((v) => v * k.swivel)
      : o.tidy
        ? [-80, -60, -40, -20, 0, 20, 40, 60, 80]
        : [-60, -40, -20, 0, 20, 40, 60];
  const MK = __L1.sig([s, hz, N, W[0].lp, W[N - 1].lp, W[N >> 1].lp, W[0].lax, W[0].T.q, o, k.thumb, k.t0, k.t1, kind]);
  const MB = __L1.once('hold', MK, () => {
    let best = null;
    for (const th of k.thumb ? [k.thumb] : [1, -1]) {
      const Fs = idx.map((i) => frame(i, th));
      for (const tilt of kind === 'fixed' ? [0] : kind === 'push' ? [B.tilt] : [B.tilt, B.tilt + 18]) {
        const seat = seatFor(kind, s, tilt, 0);
        for (const r of rolls)
          for (const sw of sws) {
            const c = merit(Fs, seat, r, sw);
            if (!best || c < best.c) best = { c, th, seat, r, sw, Fs };
          }
      }
    }
    //
    const tryIt = (seat, r, sw) => {
      if (lock && r) return;
      if (fixed && Math.abs(r) > span + 5) return;
      const c = merit(best.Fs, seat, r, sw);
      if (c < best.c) best = { ...best, c, seat, r, sw };
    };
    if (kind !== 'push' && kind !== 'fixed')
      for (const dt of [-10, 0, 10, 20])
        for (const p of [-6, 0, 6]) {
          const seat = seatFor(kind, s, B.tilt + dt, p);
          for (const dr of [-10, 0, 10]) tryIt(seat, best.r + dr, best.sw);
        }
    for (const st of [5, 2.5]) {
      const { r, sw, seat } = best;
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) tryIt(seat, r + a * st, sw + b * st);
    }
    return { c: best.c, th: best.th, seat: best.seat, r: best.r, sw: best.sw };
  });
  const best = MB;
  if (kind === 'fixed') best.seat = seatFor(kind, s, 0, 0);
  //
  const th = best.th,
    seat = kind === 'fixed' ? best.seat : seatFor(kind, s, best.seat.tilt, best.seat.pitch, true),
    stride = Math.max(1, Math.round(hz / 30)),
    g = [];
  for (let i = 0; i < N; i += stride) g.push(i);
  if (g[g.length - 1] !== N - 1) g.push(N - 1);
  const rate = hz / stride,
    Fs = g.map((i) => frame(i, th));
  const ev = (j, dr, ds) => evalArm(Fs[j], s, seat, best.r + dr, best.sw + ds, pole0, o);
  const ok = (e) => e.load <= 0.66 && e.tw <= 78;
  const least = (j, dr, ds, max, st, axis) => {
    const e0 = ev(j, dr, ds);
    if (ok(e0)) return 0;
    let b = 0,
      bc = e0.c;
    for (let a = st; a <= max; a += st)
      for (const sg of [1, -1]) {
        const e = axis ? ev(j, dr, ds + sg * a) : ev(j, dr + sg * a, ds);
        if (ok(e)) return sg * a;
        if (e.c < bc) {
          bc = e.c;
          b = sg * a;
        }
      }
    return b;
  };
  const slipMax = lock ? 0 : (k.slip ?? (fixed ? 24 : 30));
  const [slip, sway] = __L1.once('hold2', MK, () => {
    let slip = Fs.map((_, j) => least(j, 0, 0, slipMax, 4, 0));
    slip = blur(holdPeak(slip, Math.round(0.12 * rate)), 0.1 * rate);
    let sway = Fs.map((_, j) => {
      let b = 0,
        bc = 1e18;
      for (let d = -30; d <= 30; d += 6) {
        const c = ev(j, slip[j], d).c + 0.3 * sq(d / 25);
        if (c < bc) {
          bc = c;
          b = d;
        }
      }
      return b;
    });
    sway = blur(sway, 0.12 * rate);
    for (let pass = lock ? 1 : 0; pass < (lock ? 2 : 3); pass++) {
      const fix = Fs.map((_, j) =>
        ev(j, slip[j], sway[j]).load > 0.8 ? least(j, slip[j], sway[j], 36, 6, pass === 1 ? 1 : 0) : 0,
      );
      if (!fix.some((v) => v)) break;
      const f = blur(holdPeak(fix, Math.round(0.1 * rate)), 0.08 * rate);
      if (pass === 1) sway = sway.map((v, j) => v + f[j]);
      else slip = slip.map((v, j) => clamp(v + f[j], -60, 60));
    }
    //
    if (k.steady) {
      const r = k.steady * rate;
      slip = blur(blur(holdPeak(slip, Math.round(r)), r), r * 0.5);
      sway = blur(blur(sway, r), r * 0.5);
    }
    return [slip, sway];
  });
  const at = (a, i) => {
    const x = i / stride,
      j = Math.min(a.length - 2, Math.floor(x));
    return a.length < 2 ? a[0] : lerp(a[j], a[j + 1], clamp((i - g[j]) / (g[j + 1] - g[j])));
  };
  let peak = 0;
  const G = W.map((f, i) => {
    const e = evalArm(frame(i, th), s, seat, best.r + at(slip, i), best.sw + at(sway, i), pole0, o);
    if (f.T.t >= 0 && e.load > peak) peak = e.load;
    return { p: f.p, q: qmul(f.T.q, e.hq), pole: e.pole, w: e.w, lq: e.hq, ap: qrot(qmul(f.T.q, e.hq), [0, -1, 0]) };
  });
  return { rigid: lock, given, thumb: th, seat, roll: best.r, swivel: best.sw, G, peak, cost: best.c };
}

/*                                                                                 */
export function swivelFor(s, w, hq, pole0, prev = 0) {
  const sh = shoulder(s),
    dn = norm(sub(w, sh)),
    p0 = pole0 || basePole(s, w[1]);
  let best = prev,
    bc = 1e18,
    bp = p0;
  for (let a = -75; a <= 75; a += 7.5) {
    const pole = rotv(p0, dn, a * D2R),
      k = ik2(sh, w, DIM.upper, DIM.fore, pole, 0.12);
    const d1 = norm(sub(k.mid, sh)),
      d2 = norm(sub(k.end, k.mid)),
      q1 = boneQ(d1, mul(k.pole, -1)),
      q2 = boneQ(d2, qrot(qfromto(d1, d2), qrot(q1, [0, 0, 1])));
    const A = wristAngles(q2, hq, s),
      pen = inBody(k.mid, 0.07);
    const c =
      4 * A.load * A.load +
      60 * sq(over(A.load, 0.65)) +
      2 * sq(over(Math.abs(A.pron - WRIST.mid), 70) / 10) +
      0.5 * sq(a / 40) +
      2000 * pen * pen +
      sq((a - prev) / 15);
    if (c < bc) {
      bc = c;
      best = a;
      bp = pole;
    }
  }
  return { a: best, pole: bp };
}
export const swivelPole = (s, w, pole0, a) => rotv(pole0 || basePole(s, w[1]), norm(sub(w, shoulder(s))), a * D2R);
