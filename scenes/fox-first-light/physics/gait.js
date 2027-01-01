import { G, clamp, lerp, smooth } from './util.js';

export const GAITS = {
  walk: { phases: [0, 0.25, 0.5, 0.75], duty: 0.7 },
  stalk: { phases: [0, 0.25, 0.5, 0.75], duty: 0.8 },
  trot: { phases: [0, 0.5, 0.5, 0], duty: 0.5 },
  pace: { phases: [0, 0, 0.5, 0.5], duty: 0.5 },
  gallop: { phases: [0, 0.6, 0.1, 0.5], duty: 0.35 },
  bound: { phases: [0, 0.5, 0, 0.55], duty: 0.4 },
  biped: { phases: [0, 0.5], duty: 0.6 },
};
const SETTLE = 0.6;
const mj = (t) => {
  t = clamp(t, 0, 1);
  return t * t * t * (10 + t * (6 * t - 15));
};
const hermite = (x0, v0, x1, v1, T, u) => {
  const u2 = u * u,
    u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * x0 + (u3 - 2 * u2 + u) * T * v0 + (3 * u2 - 2 * u3) * x1 + (u3 - u2) * T * v1;
};

function makePath(path) {
  if (typeof path === 'function')
    return (s, o) => {
      const r = path(s, o);
      const q = r || o;
      o[0] = q[0];
      o[1] = q.length > 2 ? q[2] : q[1];
      return o;
    };
  const P = (
    path || [
      [0, 0],
      [100, 0],
    ]
  ).map((p) => (p.length > 2 ? [p[0], p[2]] : [p[0], p[1]]));
  if (P.length === 1) P.push([P[0][0] + 1e-6, P[0][1]]);
  if (P.length > 2) {
    const n = 400,
      raw = [[P[0][0], P[0][1]]],
      cum = [0];
    const cr = (i, u, k) => {
      const g = (j) =>
          j < 0 ? 2 * P[0][k] - P[1][k] : j >= P.length ? 2 * P[P.length - 1][k] - P[P.length - 2][k] : P[j][k],
        a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2);
      return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
    };
    const seg = P.length - 1,
      N = Math.max(n, 50 * seg);
    for (let q = 1; q <= N; q++) {
      const f = (q * seg) / N,
        i = Math.min(seg - 1, Math.floor(f)),
        pt = [cr(i, f - i, 0), cr(i, f - i, 1)],
        l = raw[q - 1];
      raw.push(pt);
      cum.push(cum[q - 1] + Math.hypot(pt[0] - l[0], pt[1] - l[1]));
    }
    const tot = cum[N];
    return (s, o) => {
      let lo = 0,
        hi = N;
      const sc = clamp(s, 0, tot);
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (cum[m] <= sc) lo = m;
        else hi = m;
      }
      const f = ((lo + clamp((sc - cum[lo]) / Math.max(1e-12, cum[hi] - cum[lo]), 0, 1)) * seg) / N,
        i = Math.min(seg - 1, Math.floor(f));
      o[0] = cr(i, f - i, 0);
      o[1] = cr(i, f - i, 1);
      if (s !== sc) {
        const e = 1e-3,
          j = s < 0 ? 0 : seg - 1,
          u0 = s < 0 ? 0 : 1 - e,
          dx = cr(j, u0 + e, 0) - cr(j, u0, 0),
          dz = cr(j, u0 + e, 1) - cr(j, u0, 1),
          L = Math.hypot(dx, dz) || 1;
        o[0] += ((s - sc) * dx) / L;
        o[1] += ((s - sc) * dz) / L;
      }
      return o;
    };
  }
  const dx = P[1][0] - P[0][0],
    dz = P[1][1] - P[0][1],
    L = Math.hypot(dx, dz) || 1;
  return (s, o) => {
    o[0] = P[0][0] + (dx * s) / L;
    o[1] = P[0][1] + (dz * s) / L;
    return o;
  };
}

export function makeGait(o = {}) {
  const legs = o.legs || foxSpec().legs;
  const hips = legs.map((l) => l.hip || l);
  const n = hips.length,
    g = o.gravity ?? G;
  const v = o.speed ?? 0.8,
    H = o.height ?? 0.25,
    sink = o.sink ?? 0;
  const lift = o.stepHeight ?? o.lift ?? 0.2 * H;
  const ground = typeof o.ground === 'function' ? o.ground : o.ground?.height || (() => 0);
  const Fr = (v * v) / (g * H);
  const style =
    typeof o.phases === 'string'
      ? o.phases
      : o.gait || (n === 2 ? 'biped' : Fr < 0.1 ? 'stalk' : Fr < 0.5 ? 'walk' : Fr < 2.5 ? 'trot' : 'gallop');
  const pre = GAITS[style] || GAITS.walk;
  const duty = o.duty ?? pre.duty;
  let phases = Array.isArray(o.phases) ? o.phases : null;
  if (!phases) {
    const mx = hips.reduce((s, h) => s + h[0], 0) / n;
    if (n === 4) phases = hips.map((h) => pre.phases[(h[0] > mx ? 1 : 0) + (h[2] > 0 ? 2 : 0)]);
    else if (n === 2) phases = [0, 0.5];
    else phases = hips.map((_, i) => (i * 0.618034) % 1);
  }
  const stride =
    o.stride ?? (n === 2 ? 0.5 + 0.3 * Math.sqrt(Fr) : Math.max(0.9, 2.3 * Math.pow(Math.max(Fr, 0.02), 0.3))) * H;
  const T = o.period ?? (v > 0 ? stride / v : 1);
  const start = o.start ?? (duty < 0.45 && n > 2 ? -10 : 0.3),
    ramp = o.ramp ?? 0.6,
    stop = o.stop ?? Infinity;
  const path = makePath(o.path);
  const A = [0, 0],
    B = [0, 0];
  const vel = (t) => v * mj((t - start) / ramp) * (1 - mj((t - stop) / ramp));
  const I = (u) => (u <= 0 ? 0 : u >= 1 ? 0.5 + u - 1 : u ** 6 - 3 * u ** 5 + 2.5 * u ** 4);
  const d0 = v * ramp * I(-start / ramp);
  const walkDist = (t) => v * ramp * (I((t - start) / ramp) - (stop === Infinity ? 0 : I((t - stop) / ramp))) - d0;
  const J = [];
  const sorted = (o.jumps || []).slice().sort((p, q) => p.t - q.t);
  const deficit = (j, t) => {
    if (j.ve > 0) {
      const u = Math.min(t - j.t1, SETTLE);
      return -(j.ve - j.vw) * (u - (0.5 * u * u) / SETTLE);
    }
    if (j.vw <= 0) return 0;
    const u = clamp((t - j.t1) / ramp, 0, 1);
    return Math.min(walkDist(t) - j.w1, j.vw * ramp * (u - I(u)));
  };
  const advanced = (t) => {
    let j = null;
    for (const q of J) {
      if (t > q.t0) j = q;
      else break;
    }
    if (!j) return walkDist(t);
    if (t < j.t1) return j.s0;
    return j.se + walkDist(t) - j.w1 - deficit(j, t);
  };
  const speedAt = (t) => {
    let j = null;
    for (const q of J) if (t >= q.t1) j = q;
    return vel(t) * (j && j.ve === 0 && j.vw > 0 ? mj((t - j.t1) / ramp) : 1);
  };
  for (const q of sorted) {
    const h0 = q.takeoffHeight ?? H * 1.08,
      h1 = q.landHeight ?? H;
    const rise = q.rise ?? q.height ?? (q.dur ? 0.5 * g * (q.dur / 2) ** 2 : 0.3);
    const vy = Math.sqrt(2 * g * rise);
    const j = { ...q, vy, rise, h0, h1, hold: q.hold ?? 1, exit: q.exit ?? 0.6, bury: q.bury ?? 0.5 * H };
    const fly0 = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * (h0 - h1)))) / g;
    j.running = !q.dive && speedAt(q.t - 0.3) > 0.1 && (q.dist ?? q.distance ?? q.length ?? 0.6) > 0;
    const dist = q.dist ?? q.distance ?? q.length ?? (j.running ? Math.max(0.6, speedAt(q.t) * fly0) : 0.6);
    let vf = dist / fly0;
    const stroke = Math.max(0.1, q.stroke ?? 0.7 * H);
    j.push = q.push ?? (j.running ? clamp((1.3 * stroke) / Math.max(vf, 0.1), 0.1, 0.22) : 0.22);
    j.prep = q.prep ?? (j.running ? 0.16 : vel(q.t) > 0.05 ? 0.6 : 0.35);
    j.crouch = q.crouch ?? (j.running ? 0.15 : 0.3) * H;
    j.t0 = q.t - j.push - j.prep;
    j.tp = q.t - j.push;
    j.s0 = advanced(j.t0);
    j.v0 = speedAt(j.t0);
    path(j.s0, A);
    j.gs = ground(A[0], A[1]);
    j.vp = j.running ? 0.5 * (j.v0 + vf) : 0;
    j.sp = j.s0 + 0.5 * (j.v0 + j.vp) * j.prep;
    j.st = j.sp + 0.5 * (j.vp + vf) * j.push;
    path(j.st, A);
    path(j.st + dist, B);
    j.g0 = ground(A[0], A[1]);
    j.g1 = ground(B[0], B[1]);
    j.y0 = j.g0 + h0 - sink;
    j.y1 = j.g1 + h1 - sink;
    j.vl = Math.sqrt(2 * g * Math.max(0, j.y0 + rise - j.y1));
    j.fly = (vy + j.vl) / g;
    j.vf = vf = dist / j.fly;
    if (j.running) j.vp = 0.5 * (j.v0 + vf);
    j.sp = j.s0 + 0.5 * (j.v0 + j.vp) * j.prep;
    j.st = j.sp + 0.5 * (j.vp + vf) * j.push;
    j.fs = j.running ? j.sp + 0.5 * vf * j.push : Math.min(j.st, j.sp + 0.25 * H);
    j.tl = q.t + j.fly;
    j.sl = j.st + dist;
    [j.p0, j.p1] = q.pitch || (q.dive ? [0.5, -1.0] : j.running ? [0.2, -0.15] : [0.35, -0.25]);
    const sag = Math.min(0.25 * H, 0.03 + 0.02 * j.vl);
    if (q.dive) {
      j.t2 = j.tl + 0.15;
      j.t3 = j.tl + Math.max(0.2, j.hold);
      j.t1 = j.t3 + j.exit;
      j.se = j.sl + 0.5 * vf * 0.12;
      j.ve = 0;
      j.fl = j.se;
    } else {
      const vw = vel(j.tl + 0.2);
      j.ve = j.running && vw > 0.05 ? Math.max(vw, 0.5 * (vf + vw)) : 0;
      j.land = q.land ?? (j.ve > 0 ? clamp(stroke / Math.max(vf, 0.1), 0.1, 0.25) : 0.4);
      j.t1 = j.tl + j.land;
      j.brake = j.ve > 0 ? j.land : Math.min(j.land, stroke / Math.max(vf, 0.1));
      j.se = j.sl + 0.5 * (vf + j.ve) * j.brake;
      j.fl = lerp(j.sl, j.se, 0.6);
      j.tb = Math.min(0.5 * j.land, (2 * sag) / Math.max(j.vl, 1e-3));
      path(j.se, B);
      j.y2 = ground(B[0], B[1]) + H - sink;
    }
    j.w1 = walkDist(j.t1);
    j.vw = vel(j.t1);
    j.dist = dist;
    J.push(j);
  }
  const frame = (s, out) => {
    path(s, A);
    out.x = A[0];
    out.z = A[1];
    path(s - 0.1, A);
    path(s + 0.1, B);
    out.h = o.heading ?? Math.atan2(B[1] - A[1], B[0] - A[0]);
    return out;
  };
  const fr = { x: 0, z: 0, h: 0 },
    fr2 = { x: 0, z: 0, h: 0 };
  const track = o.trackWidth ?? (n === 2 ? 0.5 : 1);
  const foot = (i, s, out) => {
    frame(s, fr2);
    const c = Math.cos(fr2.h),
      sn = Math.sin(fr2.h),
      hx = hips[i][0],
      hz = hips[i][hips[i].length - 1] * track;
    out[0] = fr2.x + c * hx - sn * hz;
    out[2] = fr2.z + sn * hx + c * hz;
    out[1] = ground(out[0], out[2]) - sink;
    return fr2.h;
  };
  const f0 = [0, 0, 0],
    f1 = [0, 0, 0];
  const bob = o.bob ?? 0;
  const grpOf = (i) => (n === 4 ? (hips[i][0] > 0 === hips[i][hips[i].length - 1] > 0 ? 0 : 1) : i % 2);
  const swingTo = (L, w, h) => {
    const e = mj(w);
    L.target[0] = lerp(f0[0], f1[0], e);
    L.target[2] = lerp(f0[2], f1[2], e);
    L.target[1] = lerp(f0[1], f1[1], e) + h * Math.sin(Math.PI * Math.pow(w, 0.85)) ** 2;
    L.planted = 0;
  };
  const drive = (t, ref) => {
    let next = Infinity,
      P = null;
    for (const j of J) {
      if (t >= j.t0 && t < j.t1) return jumpPose(j, t, ref);
      if (t >= j.t1) P = j;
      else {
        next = j.t0;
        break;
      }
    }
    ref.authority = 1;
    ref.dig = 0;
    ref.roll = 0;
    const prev = P ? P.t1 : -Infinity;
    const s = advanced(t);
    frame(s, fr);
    ref.com[0] = fr.x;
    ref.com[2] = fr.z;
    ref.heading = fr.h;
    if (o.heading === undefined) {
      const h1 = frame(s + 0.15, fr2).h,
        h0 = frame(s - 0.15, fr2).h,
        turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)) / 0.3,
        sp = vel(t);
      ref.roll = clamp(Math.atan((sp * sp * turn) / g), -0.3, 0.3);
    }
    const span = 0.5 * Math.max(0.1, H);
    const c = Math.cos(fr.h),
      sn = Math.sin(fr.h),
      gf = ground(fr.x + c * span, fr.z + sn * span),
      gb = ground(fr.x - c * span, fr.z - sn * span);
    ref.pitch = Math.atan2(gf - gb, 2 * span) * 0.8;
    ref.com[1] = 0.5 * (gf + gb) + H - sink + bob * clamp(vel(t) / (v || 1), 0, 1) * Math.sin((4 * Math.PI * t) / T);
    for (let i = 0; i < n; i++) {
      const L = ref.legs[i],
        ph = t / T - phases[i],
        k = Math.floor(ph),
        u = ph - k;
      const td = (kk) => (kk + phases[i]) * T;
      const hold = (kk, out) => {
        if (P && td(kk) <= prev) return foot(i, P.fl, out);
        const a = td(kk),
          b = Math.min(a + duty * T, next);
        return foot(i, advanced(0.5 * (a + Math.max(a, b))), out);
      };
      if (v === 0) {
        L.heading = foot(i, P ? P.fl : s, L.target);
        L.planted = 1;
        continue;
      }
      if (P && P.ve > 0 && k < P.join[i]) {
        const a = P.t1 + P.leave[i],
          b = a + sw,
          mid = advanced(0.5 * (b + td(P.join[i])));
        if (t <= a) {
          L.heading = foot(i, P.fl, L.target);
          L.planted = 1;
        } else if (t < b) {
          foot(i, P.fl, f0);
          L.heading = foot(i, mid, f1);
          swingTo(L, (t - a) / sw, lift);
        } else if (t < td(P.join[i] - 1) + duty * T || t < b + 0.03) {
          L.heading = foot(i, mid, L.target);
          L.planted = 1;
        } else {
          const a3 = Math.max(b + 0.03, td(P.join[i] - 1) + duty * T);
          foot(i, mid, f0);
          L.heading = hold(P.join[i], f1);
          swingTo(L, (t - a3) / (td(P.join[i]) - a3), lift);
        }
        continue;
      }
      if (u < duty) {
        L.heading = hold(k, L.target);
        L.planted = 1;
        continue;
      }
      const a = td(k) + duty * T,
        b = td(k + 1);
      if (b > next) {
        L.heading = hold(k, L.target);
        L.planted = 1;
        continue;
      }
      const ha = hold(k, f0),
        hb = hold(k + 1, f1);
      const d = Math.hypot(f1[0] - f0[0], f1[2] - f0[2]);
      if (d < 0.01 * H) {
        L.target[0] = f1[0];
        L.target[1] = f1[1];
        L.target[2] = f1[2];
        L.planted = 1;
        L.heading = ha;
        continue;
      }
      const a2 = Math.max(a, prev);
      swingTo(L, (t - a2) / (b - a2), lift * clamp(d / (0.25 * stride + 1e-9), 0.3, 1));
      L.heading = hb;
    }
    return ref;
  };
  function jumpPose(j, t, ref) {
    const stand = H - sink,
      rate = (j.p1 - j.p0) / j.fly;
    let s,
      y,
      p = 0,
      down = 1,
      auth = 1;
    const fs = t < j.t ? j.fs : j.fl;
    const yc = j.g0 + stand - j.crouch;
    ref.dig = 0;
    ref.roll = 0;
    if (t < j.tp) {
      const u = (t - j.t0) / j.prep;
      s = hermite(j.s0, j.v0, j.sp, j.vp, j.prep, u);
      y = lerp(j.gs + stand, yc, mj(u));
    } else if (t < j.t) {
      const u = (t - j.tp) / j.push;
      s = hermite(j.sp, j.vp, j.st, j.vf, j.push, u);
      y = hermite(yc, 0, j.y0, j.vy, j.push, u);
      p = hermite(0, 0, j.p0, rate, j.push, u);
    } else if (t < j.tl) {
      const tt = t - j.t;
      s = j.st + j.vf * tt;
      y = j.y0 + j.vy * tt - 0.5 * g * tt * tt;
      p = j.p0 + rate * tt;
      down = 0;
      if (j.dive) auth = 1 - smooth(0.1, 0.5, tt / j.fly);
    } else if (!j.dive) {
      const tt = t - j.tl,
        u = tt / j.land,
        yb = j.y1 - 0.5 * j.vl * j.tb;
      const ub = Math.min(tt, j.brake);
      s = j.sl + j.vf * ub + ((0.5 * (j.ve - j.vf)) / j.brake) * ub * ub;
      y =
        tt < j.tb
          ? j.y1 - j.vl * tt + ((0.5 * j.vl) / j.tb) * tt * tt
          : lerp(yb, j.y2, mj((tt - j.tb) / (j.land - j.tb)));
      p = hermite(j.p1, rate, 0, 0, j.land, u);
    } else {
      const yb = j.g1 + j.bury;
      if (t < j.t2) {
        const u = (t - j.tl) / 0.15;
        s = hermite(j.sl, j.vf, j.se, 0, 0.15, u);
        y = hermite(j.y1, -Math.min(j.vl, (2.5 * Math.max(0, j.y1 - yb)) / 0.15), yb, 0, 0.15, u);
        p = j.p1;
        auth = 0;
        down = 0;
      } else if (t < j.t3) {
        s = j.se;
        y = yb;
        p = j.p1;
        auth = 0;
        down = 0;
        ref.dig = +j.dig || 0;
      } else {
        const u = (t - j.t3) / j.exit;
        s = j.se;
        y = lerp(yb, j.g1 + stand, mj(u));
        p = lerp(j.p1, 0, mj(clamp(1.5 * u, 0, 1)));
        auth = smooth(0, 0.3, u);
      }
    }
    frame(s, fr);
    ref.com[0] = fr.x;
    ref.com[1] = y;
    ref.com[2] = fr.z;
    ref.heading = fr.h;
    ref.pitch = p;
    ref.authority = auth;
    for (let i = 0; i < n; i++) {
      const L = ref.legs[i];
      if (t < j.tp) {
        f0[0] = j.from[3 * i];
        f0[1] = j.from[3 * i + 1];
        f0[2] = j.from[3 * i + 2];
        const hb = foot(i, fs, f1);
        const far = Math.hypot(f1[0] - f0[0], f1[2] - f0[2]) > 0.02;
        const u = !far
          ? 1
          : clamp(((t - j.t0) / j.prep - (j.running ? 0.5 : 0.42) * grpOf(i)) / (j.running ? 0.5 : 0.42), 0, 1);
        if (u > 0 && u < 1) swingTo(L, u, lift);
        else {
          const f = u < 0.5 ? f0 : f1;
          L.target[0] = f[0];
          L.target[1] = f[1];
          L.target[2] = f[2];
          L.planted = 1;
        }
        L.heading = u < 0.5 ? j.ha[i] : hb;
        continue;
      }
      L.heading = foot(i, fs, L.target);
      L.planted = down;
      if (!down) {
        const u = clamp((t - j.t) / j.fly, 0, 1);
        foot(i, j.fs, f0);
        foot(i, j.fl, f1);
        L.target[0] = lerp(f0[0], f1[0], u);
        L.target[2] = lerp(f0[2], f1[2], u);
        L.target[1] =
          lerp(f0[1], f1[1], u) +
          Math.max(0, (j.carry ?? 0.8) * (y - lerp(j.y0, j.y1, u)) + 0.1 * H * Math.sin(Math.PI * u)) *
            Math.min(1, 6 * Math.sin(Math.PI * u));
      }
    }
    return ref;
  }
  const scratch = { com: [0, 0, 0], legs: hips.map(() => ({ target: [0, 0, 0] })) };
  const sw = Math.min(0.1, (1 - duty) * T * 0.7);
  for (const j of J) {
    j.leave = hips.map((_, i) => grpOf(i) * sw);
    j.join = hips.map((_, i) => Math.ceil((j.t1 + j.leave[i] + sw) / T - phases[i]));
  }
  for (const j of J) {
    drive(j.t0 - 1e-6, scratch);
    j.from = scratch.legs.flatMap((l) => l.target);
    j.ha = scratch.legs.map((l) => l.heading);
  }
  drive.jumps = J;
  drive.period = T;
  drive.duty = duty;
  drive.phases = phases;
  return drive;
}

export function foxSpec(o = {}) {
  const leg = (name, x, z, length) => ({ name, hip: [x, 0, z], length, area: 0.0026, aspect: 1.25, maxForce: 120 });
  return {
    name: 'fox',
    mass: 5.5,
    inertia: [0.02, 0.13, 0.13],
    legs: [
      leg('LH', -0.19, -0.04, 0.36),
      leg('LF', 0.15, -0.04, 0.35),
      leg('RH', -0.19, 0.04, 0.36),
      leg('RF', 0.15, 0.04, 0.35),
    ],
    hull: [
      { name: 'torso', kind: 'body', a: [-0.17, 0, 0], b: [0.15, 0, 0], r: 0.075, coat: 0.03 },
      { name: 'head', kind: 'head', a: [0.27, 0.04, 0], b: [0.36, 0.02, 0], ra: 0.05, rb: 0.025, coat: 0.015 },
    ],
    ...o,
  };
}
