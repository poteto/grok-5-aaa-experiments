import { BONES, BI } from './rig.js';
import {
  add,
  sub,
  mul,
  mad,
  norm,
  len,
  dot,
  cross,
  mix3,
  lerp,
  clamp,
  ss,
  smoother,
  bump,
  reject,
  TAU,
  qAxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qAlign,
  qFrame,
  qn,
  qBetween,
  qLook,
  rotAbout,
  noise1,
  fbm1,
} from './m.js';
import { Pose, ik2, NB, NX, LEN, DIR, pre, writeScale } from './skel.js';
import { BD } from './wing.js';
import { strokeShape, standShape, handFrom, travel, anglesTo } from './wingwork.js';
import { firstStroke } from './stroke-first.js';
import { G, osc, O1 } from './bodysim.js';
import { STOW_STAGED, CRUISE } from './fold.js';
import { WRAP, wrapDir } from './wrap.js';
import { HZ, boxSmooth, resolveFlight } from './flight.js';
import { fly, stance, wingForce } from './flightsim.js';
import { ROW, BEAT, reschedule, rowHeave, firstLift } from './rowing.js';
import { SPAN, ROAR, COIL, STEPS, ROOT, TRUNK, NECK, TAIL, LANDW, FOLD, UNFOLD } from './perform.js';
export { NX };

const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  FWD = [0, 0, -1];
export const CONTACTS = [
  ['hindL', -3.1, -1.9],
  ['hindR', -2.4, 1.9],
  ['foreL', 3.2, -3.9],
  ['foreR', 3.6, 3.7],
];
export const NCH = 16 + 19;
const WRIST_H = 0.42;
export const MASS = 5000;
const BACK = [0.57, 0.57, 0.64, 0.64];
const soft = (x, m) => m * Math.tanh(x / m);

const OPEN = {
  via: [-0.4, 0.9, 1.2],
  elbow: [-0.8, 1, 0.8],
  even: true,
  carry: { lead: [-0.95, 0.4, 0.6], top: [-0.15, -0.85, 0.25], at: 0.5, fan: [0, 1], flex: -0.08, seq: 0.08 },
};

const BD_INV = [0, 1].map((si) => {
  const k = si ? 1 : -1;
  return BD.map((d) => qinv(qFrame([d[0] * k, d[1], d[2]], Y)));
});
const F_LEN_W = [1, 1, 0.9, 0.7],
  F_RAD_W = [0.3, 0.3, 0.15];

export function createAnim(opts) {
  const duration = opts.duration || 30;
  const groundW = opts.ground || (() => -1e4);
  const R = resolveFlight(opts.flight, duration, groundW);
  const { TD, TO, lands, N, t0, fl } = R;
  const O = R.origin.slice();
  const dt = 1 / HZ,
    T = (i) => t0 + i / HZ,
    I = (t) => clamp(Math.round((t - t0) * HZ), 0, N - 1);
  const gW = (x, z) => groundW(x + O[0], z + O[2]) - O[1];
  const F = R.head || [0, 0, -1],
    RT = cross(F, Y);
  const loc = (f, r, u) => [F[0] * f + RT[0] * r, u, F[2] * f + RT[2] * r];
  const A = () => new Float64Array(N);
  const gN = (x, z) => {
    if (opts.groundNormal) {
      const n = opts.groundNormal(x + O[0], z + O[2]);
      if (n) return norm(n);
    }
    const e = 0.8;
    return norm([gW(x - e, z) - gW(x + e, z), 2 * e, gW(x, z - e) - gW(x, z + e)]);
  };
  const cF = [rotAbout(F, Y, 0.18), rotAbout(F, Y, -0.18), rotAbout(F, Y, 0.3), rotAbout(F, Y, -0.3)];
  const seat = CONTACTS.map(([, f, r], j) => loc(f + (j > 1 ? 0.3 : 0), r - Math.sign(r) * (j > 1 ? 0.2 : 0), 0));
  const cnrm = seat.map((p) => {
    if (!lands) return Y;
    let n = gN(p[0], p[2]);
    if (n[1] < 0.1) n = Y;
    return norm(mix3(Y, n, 0.8));
  });
  const cpos = seat.map((q, j) => {
    const p = mad(q, cF[j], -BACK[j]),
      n = cnrm[j];
    if (lands) {
      let h = gW(q[0], q[2]);
      for (const [a, b] of [
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
      ])
        h += gW(q[0] + a, q[2] + b);
      h = lerp(gW(q[0], q[2]), h / 5, 0.5);
      p[1] = clamp(h - (n[0] * (p[0] - q[0]) + n[2] * (p[2] - q[2])) / n[1], -1.3, 1.3);
    }
    return p;
  });
  const gMean = (cpos[0][1] + cpos[1][1] + cpos[2][1] + cpos[3][1]) / 4;
  const slope = lands ? Math.atan2((cpos[2][1] + cpos[3][1] - cpos[0][1] - cpos[1][1]) / 2, 6.2) : 0;
  const limbB = [BI.toesL, BI.toesR, BI.wristL, BI.wristR];
  const span = TO - TD,
    squeeze = clamp(span / 7, 0.4, 1);
  const q = clamp(span / SPAN, 0.5, 1.5),
    S2T = (s) => TD + s * q,
    T2S = (t) => (t - TD) / q;
  const steps = STEPS.map((L, j) =>
    L.map(([on, off, df, skid]) => {
      const seatAt = (d) => {
        const p = mad(cpos[j], F, d);
        if (d && lands) p[1] = cpos[j][1] + clamp(gW(p[0], p[2]) - gW(cpos[j][0], cpos[j][2]), -1.5, 1.5);
        return p;
      };
      return { on: S2T(on), off: S2T(off), a: seatAt(df), b: seatAt(df + skid), skid };
    }),
  );
  const tc = steps.map((L) => L[0].on),
    tr = steps.map((L) => L[L.length - 1].off);
  const TF = TO;
  const skidK = (x) => 1 - (1 - clamp(x / 0.45)) ** 2.5;
  const footAt = (st, t) => (st.skid ? mix3(st.a, st.b, skidK(t - st.on)) : st.a);
  const stepOf = (j, t) => {
    const L = steps[j];
    let k = 0;
    while (k < L.length - 1 && t > L[k].off + 0.5 * (L[k + 1].on - L[k].off)) k++;
    return k;
  };
  let P = R.raw.map((a, k) => {
    const o = new Float64Array(N);
    for (let i = 0; i < N; i++) o[i] = a[i] - O[k];
    return o;
  });
  P = P.map((a) => {
    if (!lands) return boxSmooth(a, 6, 2);
    const iA = I(TD),
      iB = I(TO),
      o = Float64Array.from(a);
    o.set(boxSmooth(a.subarray(0, iA), 6, 2), 0);
    o.set(boxSmooth(a.subarray(iB + 1), 6, 2), iB + 1);
    return o;
  });
  const at = (C, t) => {
    const x = clamp((t - t0) * HZ, 0, N - 1.001),
      i = x | 0;
    return lerp(C[i], C[i + 1], x - i);
  };
  const pAt = (t, C = P) => [at(C[0], t), at(C[1], t), at(C[2], t)];
  const BREATH = 1.9;
  const breathPh = (t) => {
    const x = (t - TD) / BREATH;
    return x - Math.floor(x);
  };
  function inhale(t) {
    const p = breathPh(t);
    return p < 0.4 ? smoother(0, 0.4, p) : 1 - smoother(0.4, 0.9, p);
  }
  const gRoot = (t) => {
    const s = T2S(t);
    return loc(ROOT.f(s), ROOT.r(s), gMean + ROOT.u(s));
  };
  let strokes;
  if (fl.strokes) strokes = fl.strokes.map((s) => ({ ...s }));
  else {
    strokes = [];
    const end = lands ? TD - 0.26 : T(N - 1);
    for (let t = end; t > t0 + 0.5; t -= 1.3)
      strokes.unshift({ t0: t - 1.3, T: 1.3, amp: 1.1, kind: t > end - 2.7 && lands ? 1 : 0 });
    if (lands)
      for (let t = TO - 0.14; t < T(N - 1); t += 1.2)
        strokes.push({ t0: t, T: 1.2, amp: 1.2, kind: t < TO + 6 ? 2 : 0 });
  }
  const mark = () =>
    strokes.forEach((s, i) => {
      const p = strokes[i - 1],
        nx = strokes[i + 1];
      s.open = !p || Math.abs(p.t0 + p.T - s.t0) > 0.01;
      s.close = !nx || Math.abs(s.t0 + s.T - nx.t0) > 0.01;
      s.last = lands && s.t0 < TD && (!nx || nx.t0 > TD);
      s.first = lands && s.t0 > TD && (!p || p.t0 < TD);
    });
  mark();
  const DOWN = 0.54;
  const wave = (ph) => {
    ph -= Math.floor(ph);
    if (ph < DOWN) {
      const x = ph / DOWN,
        y = x - 0.035 * Math.sin(TAU * x);
      return Math.cos(Math.PI * y);
    }
    const x = (ph - DOWN) / (1 - DOWN);
    return -Math.cos(Math.PI * (x + 0.025 * Math.sin(TAU * x)));
  };
  const warp = (s, x) => {
    const d = s.dn || DOWN;
    return x < d ? (x / d) * DOWN : DOWN + ((x - d) / (1 - d)) * (1 - DOWN);
  };
  function findStroke(t) {
    let lo = 0,
      hi = strokes.length - 1,
      idx = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (strokes[m].t0 <= t) {
        idx = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return idx;
  }
  const WU = 0.7;
  let heavy = false;
  function heavyBeat(s, ph, kind, amp) {
    const up = clamp((ph - DOWN) / (1 - DOWN)),
      closing = s.close && !s.last;
    let w,
      env = 1;
    const ev = (x) => Math.cos(Math.PI * (x + 0.1 * ROW.even * Math.sin(TAU * x)));
    if (ph < DOWN) w = ev(ph / DOWN);
    else if (closing) {
      w = -1;
      env = 1 - lerp(up, ss(0, 1, up), 0.5);
    } else w = -ev(up);
    const lagR = 0.06 * clamp(kind),
      rq = clamp((ph - DOWN + 0.07 - lagR) / (1.06 - DOWN - lagR));
    const retr = Math.sin(Math.PI * (rq + 0.06 * Math.sin(Math.PI * rq))) ** 2 * (closing ? 0.45 : 1);
    const down =
      ph < DOWN ? Math.sin((Math.PI * ph) / DOWN) ** 2 : -(closing ? 0.3 : 0.7) * Math.sin(Math.PI * up) ** 2;
    const push = Math.cos(TAU * (ph < DOWN ? (0.5 * ph) / DOWN : 0.5 + 0.5 * up));
    return {
      w,
      amp: amp * env,
      kind,
      retr,
      q: ph,
      down: closing ? down * (0.5 + 0.5 * env) : down,
      push: push * env,
      T: s.T,
    };
  }
  function beatAt(t) {
    const idx = findStroke(t),
      s = idx >= 0 ? strokes[idx] : null,
      nx = strokes[idx + 1];
    if (s && (t < s.t0 + s.T || !s.close || (s.last && t < (TD + TO) / 2))) {
      const ph = warp(s, Math.min((t - s.t0) / s.T, 0.9999));
      let kind = s.kind,
        amp = s.amp;
      if (!s.open) {
        const p = strokes[idx - 1],
          k = ss(0, 0.4, ph);
        kind = lerp(p.kind, kind, k);
        amp = lerp(p.amp, amp, k);
      }
      if (heavy && lands && s.t0 < TD && s.kind <= 1)
        kind = Math.max(kind * ss(TD - 2.9, TD - 2.3, t), smoother(TD - 5.0, TD - 2.6, t));
      if (s.heavy) return heavyBeat(s, ph, kind, amp);
      const env = s.close && !s.last ? 1 - ss(0.45, 1.0, ph) : 1;
      const lagR = 0.08 * clamp(kind) + 0.03 * clamp(kind - 1),
        rq = clamp((ph - DOWN + 0.06 - lagR) / (1.08 - DOWN - lagR)),
        retr = Math.sin(Math.PI * (rq + 0.08 * Math.sin(Math.PI * rq))) ** 2;
      const down =
        ph < DOWN ? Math.sin((Math.PI * ph) / DOWN) ** 2 : -0.8 * Math.sin((Math.PI * (ph - DOWN)) / (1 - DOWN)) ** 2;
      return {
        w: wave(ph),
        amp: amp * env,
        kind,
        retr: retr * env,
        q: ph,
        down: down * env,
        push: Math.cos(TAU * (ph < DOWN ? (0.5 * ph) / DOWN : 0.5 + (0.5 * (ph - DOWN)) / (1 - DOWN))) * env,
        T: s.T,
      };
    }
    if (nx && nx.open) {
      const wu = nx.first ? 1.6 : nx.heavy ? Math.min(BEAT.windup, s ? nx.t0 - s.t0 - s.T : 9) : WU;
      if (nx.t0 - t < wu) {
        const u = 1 - (nx.t0 - t) / wu,
          h = smoother(0, 1, u);
        if (nx.heavy) {
          const kd =
            lands && nx.t0 < TD
              ? Math.max(nx.kind * ss(TD - 2.9, TD - 2.3, t), smoother(TD - 5.0, TD - 2.6, t))
              : nx.kind;
          const r = Math.sin(Math.PI * u) ** 2;
          return { w: 1, amp: nx.amp * h, kind: kd, retr: 0.5 * r, q: 0, down: 0, push: h, T: nx.T };
        }
        return {
          w: 1,
          amp: nx.amp * h,
          kind: nx.kind,
          retr: nx.first ? 0 : 0.6 * Math.sin(Math.PI * u) ** 2,
          q: 0,
          down: 0,
          push: h,
          T: nx.T,
        };
      }
    }
    return { w: 0, amp: 0, kind: 0, retr: 0, q: 0, down: 0, push: 0, T: 1.4 };
  }
  const waveS = A(),
    downS = A();
  for (let i = 0; i < N; i++) {
    const b = beatAt(T(i));
    waveS[i] = b.w * b.amp;
    downS[i] = b.down * b.amp;
  }
  let waveB = boxSmooth(waveS, 2, 2),
    downB = boxSmooth(downS, 3, 2);
  const root = [A(), A(), A()],
    aero = [A(), A(), A()];
  const gV = (t, k) => (at(P[k], t + 0.1) - at(P[k], t - 0.1)) / 0.2;
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) root[k][i] = P[k][i];
  const shape = A(),
    share = A().fill(0.5);
  {
    const raw = A();
    for (let i = 1; i < N - 1; i++) {
      const t = T(i),
        b = beatAt(t),
        v = Math.hypot(gV(t, 0), gV(t, 2));
      const rate = (-(waveS[i + 1] - waveS[i - 1]) / (2 * dt)) * 0.7;
      raw[i] = wingForce(rate, v, 1 - 0.35 * clamp(b.retr));
      share[i] = 0.4 + 0.3 * clamp(b.kind);
    }
    const lagN = 7;
    for (let i = 0; i < N; i++) shape[i] = Math.max(0, raw[Math.max(0, i - lagN)]);
  }
  const cuts = strokes.map((st) => I(st.t0 + 0.6 * st.T));
  const guide = root.map((a) => Float64Array.from(a));
  const vel0 = (i) => [0, 1, 2].map((k) => (guide[k][i + 6] - guide[k][i]) / (6 * dt));
  let iFly = N - 1;
  if (lands) {
    const gA = gRoot(TD),
      gB = gRoot(TO),
      vA = loc(...ROOT.v0).map((v) => v / q),
      vB = loc(...ROOT.v1).map((v) => v / q);
    const join = (tE, g, v, D, dir) => {
      const off = sub(g, pAt(tE)),
        dv = [0, 1, 2].map((k) => v[k] - gV(tE - dir * 0.12, k));
      for (let i = 0; i < N; i++) {
        const r = (tE - T(i)) * dir;
        if (r < 0 || r > D) continue;
        const u = r / D,
          w = 1 - u * u * (3 - 2 * u),
          wv = -dir * r * (1 - u) ** 2;
        for (let k = 0; k < 3; k++) root[k][i] = P[k][i] + off[k] * w + dv[k] * wv;
      }
    };
    join(TD, gA, vA, 4.5, 1);
    join(TO, gB, vB, 2.6, -1);
    for (let k = 0; k < 3; k++) guide[k].set(root[k]);
    iFly = I(TD - 3.4);
    fly({
      i0: 0,
      i1: iFly,
      dt,
      cuts,
      guide,
      shape,
      share,
      x0: [guide[0][0], guide[1][0], guide[2][0]],
      v0: vel0(0),
      out: root,
      force: aero,
      land: true,
    });
    {
      const D = 3.4,
        iE = I(TD),
        i0 = I(TD - D),
        n = iE - i0,
        acc = new Float64Array(n);
      const lastTop = TD - 0.44 * q;
      for (let j = 0; j < n; j++) {
        const t = T(i0 + j),
          idx = findStroke(t),
          st = strokes[idx];
        let x = st ? (warp(st, (t - st.t0) / st.T) - 0.03) / (DOWN + 0.06) : -1;
        if (t >= lastTop) x = (t - lastTop) / (0.62 * q);
        acc[j] = x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 1.6;
      }
      const solve = (xE, vE, x0, v0, g, gp, w1, w2) => {
        const run = (c1, c2) => {
          const X_ = new Float64Array(n + 1);
          let v = vE;
          X_[n] = xE;
          for (let j = n - 1; j >= 0; j--) {
            X_[j] = X_[j + 1] - v * dt;
            v -= (g + gp * acc[j] + c1 * w1(j) + c2 * w2(j)) * dt;
          }
          return [X_, v];
        };
        const [A0, va] = run(0, 0),
          [A1, vb] = run(1, 0),
          [A2, vc] = run(0, 1);
        const p1 = A1[0] - A0[0],
          p2 = A2[0] - A0[0],
          q1 = vb - va,
          q2 = vc - va,
          rp = x0 - A0[0],
          rv = v0 - va,
          det = p1 * q2 - p2 * q1;
        return run((rp * q2 - p2 * rv) / det, (p1 * rv - rp * q1) / det)[0];
      };
      const w1 = (j) => 1,
        w2 = (j) => 1 - (2 * j) / n;
      const Y_ = solve(gA[1], vA[1], root[1][i0], (root[1][i0 + 3] - root[1][i0 - 3]) / (6 * dt), -G, 3.0 * G, w1, w2);
      const along = (i) => (root[0][i] - gA[0]) * F[0] + (root[2][i] - gA[2]) * F[2];
      const X_ = solve(
        0,
        vA[0] * F[0] + vA[2] * F[2],
        along(i0),
        (along(i0 + 3) - along(i0 - 3)) / (6 * dt),
        0,
        -11,
        w1,
        w2,
      );
      for (let j = 0; j <= n; j++) {
        const i = i0 + j,
          d = X_[j] - along(i);
        root[0][i] += F[0] * d;
        root[2][i] += F[2] * d;
        root[1][i] = Y_[j];
      }
    }
    const iA = I(TD),
      iB = I(TO),
      n = iB - iA + 1,
      tgt = [];
    for (let i = 0; i < n; i++) {
      const s = T2S(T(iA + i));
      tgt.push([ROOT.f(s), ROOT.r(s), ROOT.u(s)]);
    }
    const ST = stance({ n, dt, target: tgt, x0: tgt[0], v0: ROOT.v0.map((v) => v / q) });
    for (let i = 0; i < n; i++) {
      const w = ss(n - 1 - 50, n - 1 - 10, i),
        l = [0, 1, 2].map((k) => lerp(ST.X[k][i], tgt[i][k], w));
      const p = loc(l[0], l[1], gMean + l[2]);
      for (let k = 0; k < 3; k++) root[k][iA + i] = p[k];
    }
    if (iB < N - 20)
      fly({
        i0: iB,
        i1: N - 1,
        dt,
        cuts,
        guide,
        shape,
        share,
        x0: gB,
        v0: vB,
        out: root,
        force: aero,
        base: 0.18,
        maxG: 3,
        surge: 0.6,
      });
    if (iB < N - 20) {
      const Y1 = firstLift(N, iB, dt, shape);
      for (let i = 0; i < N; i++) root[1][i] += Y1[i];
    }
  } else
    fly({
      i0: 0,
      i1: N - 1,
      dt,
      cuts,
      guide,
      shape,
      share,
      x0: [guide[0][0], guide[1][0], guide[2][0]],
      v0: vel0(0),
      out: root,
      force: aero,
    });
  if (lands) {
    strokes = reschedule(strokes, TD, TO);
    mark();
    heavy = true;
    for (let i = 0; i < N; i++) {
      const b = beatAt(T(i));
      waveS[i] = b.w * b.amp;
      downS[i] = b.down * b.amp;
    }
    waveB = boxSmooth(waveS, 2, 2);
    downB = boxSmooth(downS, 3, 2);
  }
  const firstS = strokes.find((st) => st.first);
  const rowK = (t) =>
    !lands ? 1 : t < (TD + TO) / 2 ? 1 - smoother(TD - 3.4, TD - 2.2, t) : smoother(TO + 2.6, TO + 4.0, t);
  const react = A(),
    glideK = A();
  {
    const lagW = boxSmooth(waveS, 6, 2),
      cyc = A(),
      cyc0 = (st, x) => rowHeave(x + ROW.lead, st.T);
    const XP = 0.8 - ROW.lead;
    const sink = (st, nx, t) => {
      const a = st.t0 + st.T * (st.dn + ((XP - DOWN) / (1 - DOWN)) * (1 - st.dn)),
        u = clamp((t - a) / (nx.t0 - a));
      return lerp(cyc0(st, XP), cyc0(nx, 0), ss(0, 1, u));
    };
    for (let i = 0; i < N; i++) {
      const t = T(i),
        w = rowK(t);
      const idx = findStroke(t),
        st = strokes[idx],
        nx = strokes[idx + 1];
      if (st && t < st.t0 + st.T) {
        const pv = strokes[idx - 1],
          x = (t - st.t0) / st.T,
          xw = warp(st, x);
        const Tn = lerp(
          lerp(st.open ? st.T : pv.T, st.T, 0.5 + 0.5 * ss(0, 0.5, x)),
          st.close ? st.T : nx.T,
          0.5 * ss(0.5, 1, x),
        );
        cyc[i] = rowHeave(xw + ROW.lead, Tn);
        if (st.close && !st.last && nx && !nx.first) {
          if (xw > XP) cyc[i] = sink(st, nx, t);
          glideK[i] = smoother(0.55, 1, xw);
        }
      } else if (st && nx && !nx.first) {
        cyc[i] = sink(st, nx, t);
        glideK[i] = 1 - smoother(nx.t0 - BEAT.windup, nx.t0, t);
      }
      react[i] = -ROW.react * lagW[clamp(i - 12, 0, N - 1)] * w;
    }
    const cycS = boxSmooth(cyc, 8, 2),
      wide0 = boxSmooth(root[1], 60, 2);
    for (let i = 0; i < N; i++) {
      const t = T(i),
        w = lands && t > TO ? smoother(TO + 3.0, TO + 4.6, t) : rowK(t);
      if (w > 0) root[1][i] = lerp(root[1][i], wide0[i] + cycS[i], w);
    }
  }
  const mean = root.map((a) => boxSmooth(a, 30, 2));
  const mVel = (t, h = 0.3) => mul(sub(pAt(t + h, mean), pAt(t - h, mean)), 0.5 / h);
  const heave = A();
  {
    const wide = boxSmooth(root[1], 45, 2),
      wide2 = boxSmooth(root[1], 65, 2);
    for (let i = 0; i < N; i++) {
      const t = T(i);
      heave[i] =
        (root[1][i] - lerp(wide[i], wide2[i], rowK(t))) *
          (!lands ? 1 : t < (TD + TO) / 2 ? 1 - ss(TD - 1, TD, t) : ss(TO + 0.3, TO + 1.2, t)) +
        react[i];
    }
  }
  const airK = A();
  for (let i = 0; i < N; i++) {
    const t = T(i);
    airK[i] = lands ? 1 - ss(TD - 0.05, TD + 0.1, t) * (1 - ss(TF - 0.05, TF + 0.1, t)) : 1;
  }
  const rAt = (t) => pAt(t, root);
  const rVel = (t, h = 0.1) => mul(sub(rAt(t + h), rAt(t - h)), 0.5 / h);
  let yaw = A(),
    pth = A(),
    spd = A(),
    turnR = A();
  let lastYaw = Math.atan2(F[0], F[2]);
  const stanceYaw = lastYaw;
  {
    const v0 = mVel(t0 + 1);
    if (Math.hypot(v0[0], v0[2]) > 1) lastYaw = Math.atan2(v0[0], v0[2]);
  }
  const unwrap = (a, ref) => {
    while (a - ref > Math.PI) a -= TAU;
    while (a - ref < -Math.PI) a += TAU;
    return a;
  };
  for (let i = 0; i < N; i++) {
    const t = T(i),
      v = mVel(t, 0.3),
      h = Math.hypot(v[0], v[2]);
    spd[i] = len(v);
    if (h > 1.5 && !(t > TD - 0.8 && t < TO + 0.4)) lastYaw = unwrap(Math.atan2(v[0], v[2]), lastYaw);
    yaw[i] = lastYaw;
    pth[i] = Math.atan2(v[1], Math.max(h, 8));
  }
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 15),
      b = Math.min(N - 1, i + 15);
    turnR[i] = (yaw[b] - yaw[a]) / ((b - a) * dt);
  }
  let bank = A();
  for (let i = 0; i < N; i++) {
    const t = T(i);
    let b = -Math.atan((turnR[i] * Math.min(spd[i], 45)) / 9.81);
    if (fl.bank) {
      const v = fl.bank(clamp(t, 0, duration));
      if (Number.isFinite(v)) b = v;
    }
    b = clamp(b * lerp(1.15, t > TO ? ROW.bankOut : ROW.bank, rowK(t)), -0.65, 0.65);
    bank[i] = b * Math.min(1, 1 - ss(TD - 3.0, TD - 1.2, t) + ss(TO + 0.8, TO + 2.5, t));
  }
  bank = boxSmooth(bank, 15, 2);
  turnR = boxSmooth(turnR, 20, 2);
  pth = boxSmooth(pth, 15, 2);
  if (lands)
    for (let i = 0; i < N; i++) {
      const t = T(i),
        k = smoother(TD - 2.8, TD - 0.6, t) * (1 - smoother(TO + 0.4, TO + 2.0, t));
      yaw[i] = lerp(yaw[i], unwrap(stanceYaw, yaw[i]), k);
    }
  yaw = boxSmooth(yaw, 8, 2);
  const bodyAcc = [A(), A(), A()],
    grf = A(),
    grfF = A(),
    grfR = A();
  for (let i = 3; i < N - 3; i++)
    for (let k = 0; k < 3; k++)
      bodyAcc[k][i] = clamp((root[k][i + 3] - 2 * root[k][i] + root[k][i - 3]) / (9 * dt * dt), -40, 40);
  for (let k = 0; k < 3; k++) bodyAcc[k] = boxSmooth(bodyAcc[k], 3, 2);
  for (let i = 0; i < N; i++) {
    const a = [bodyAcc[0][i], bodyAcc[1][i], bodyAcc[2][i]];
    if (airK[i] < 0.5) {
      grf[i] = clamp(1 + a[1] / G, 0.2, 5);
      grfF[i] = dot(a, F) / G;
      grfR[i] = dot(a, RT) / G;
    }
  }
  const grfS = boxSmooth(grf, 3, 2),
    grfFS = boxSmooth(grfF, 4, 2),
    grfRS = boxSmooth(grfR, 4, 2);
  const flesh = [A(), A(), A()],
    load = [A(), A()];
  for (let k = 0; k < 3; k++) {
    const o = O1();
    for (let i = 0; i < N; i++) flesh[k][i] = soft(osc(o, 0, -bodyAcc[k][i] * 1.6, TAU * 2.4, 0.25, dt), 0.4);
  }
  const RQ = new Float32Array(N * NB * 8),
    SQ = new Float32Array(N * NB * 12),
    CH = new Float32Array(N * NCH),
    meta = new Array(N),
    pose = new Pose();
  const side = [
    ['L', -1],
    ['R', 1],
  ].map(([s, k], si) => ({
    s,
    k,
    si,
    ids: [
      `humerus${s}`,
      `forearm${s}`,
      ...[1, 2, 3, 4].flatMap((f) => ['a', 'b', 'c'].map((c) => `f${f}${c}${s}`)),
      `claw${s}`,
    ].map((n) => BI[n]),
    wrist: BI['wrist' + s],
    thigh: BI['thigh' + s],
    shin: BI['shin' + s],
    foot: BI['foot' + s],
    toes: BI['toes' + s],
  }));
  const neck = Array.from({ length: 7 }, (_, i) => BI['neck' + (i + 1)]);
  const tail = Array.from({ length: 14 }, (_, i) => BI['tail' + (i + 1)]);
  const restPitch = slope * 0.8;
  const authK = (t) => (lands ? smoother(-3.6, -2.4, T2S(t)) * (1 - smoother(SPAN + 0.3, SPAN + 1.6, T2S(t))) : 0);
  const flareAt = (t) => (lands ? smoother(-2.4, -0.3, T2S(t)) * (1 - smoother(0, 0.6, T2S(t))) : 0);
  const pitchC = A(),
    rollC = A(),
    flexC = A(),
    bendC = A(),
    twistC = A();
  {
    const look = (c, i, sec) => c[clamp(i + Math.round(sec * HZ), 0, N - 1)];
    const fo = O1(),
      po = O1(),
      ro = O1(),
      so = O1();
    const lift = A();
    for (let i = 0; i < N; i++) lift[i] = clamp(bodyAcc[1][i] / G, -1.2, 3);
    const liftM = boxSmooth(lift, 45, 2),
      torque = A(),
      spineT = A();
    for (let i = 0; i < N; i++) {
      const d = (lift[i] - liftM[i]) * airK[i];
      torque[i] = soft(osc(ro, 0, 9 * d, TAU * 1.3, 0.55, dt), 0.3);
      spineT[i] = soft(osc(so, 0, 16 * d, TAU * 1.5, 0.5, dt), 0.4);
    }
    for (let i = 0; i < N; i++) {
      const t = T(i),
        s = T2S(t),
        k = authK(t),
        onG = 1 - airK[i];
      const sl = clamp(look(pth, i, 0.15), -0.6, 0.6);
      const pw = at(waveB, t + 0.05),
        pd = at(downB, t + 0.08);
      const rw = rowK(t),
        calm = lands && t < TD ? 1 - 0.3 * bump(TD - 3.4, 0.6, t) * (1 - ss(TD - 2.8, TD - 2.3, t)) : 1;
      const pk = lerp(1, ROW.pitch, rw) * calm,
        fk = lerp(1, ROW.flex, rw) * calm;
      const air =
        sl * 0.85 +
        0.04 +
        pk * (0.5 * torque[i] - 0.12 * pw + 0.05 * pd) +
        0.12 * clamp(beatAt(t).kind - 1) * (1 - ss(TO + 3, TO + 7, t));
      const airF = 0.02 + fk * (0.6 * spineT[i] + 0.2 * at(downB, t + 0.02) - 0.06 * at(waveB, t - 0.1));
      const g = lands
        ? TRUNK.pitch(s) +
          restPitch * ss(0, 1.5, s) * (1 - ss(SPAN - 1, SPAN, s)) +
          (0.4 * torque[i] - 0.1 * pw + 0.05 * pd) *
            (s < SPAN / 2
              ? ss(-3.4, -2.4, s) * lerp(0.6, 1, ss(-3.0, -2.2, s)) * (1 - ss(-0.9, -0.3, s))
              : ss(SPAN, SPAN + 0.8, s))
        : 0;
      const wob = osc(po, 0, 0.25 * bodyAcc[1][i] * (1 - airK[i]), TAU * 2.2, 0.35, dt);
      pitchC[i] = lerp(air, g, k) + soft(wob, 0.06);
      const fw = osc(fo, 0, 0.5 * bodyAcc[1][i], TAU * 2.6, 0.3, dt);
      flexC[i] =
        lerp(
          airF,
          lands
            ? TRUNK.flex(s) +
                0.06 * (inhale(t) - 0.5) * onG +
                (0.4 * spineT[i] + 0.1 * at(downB, t)) *
                  (s < SPAN / 2 ? (1 - ss(-1.0, -0.4, s)) * lerp(0.5, 1, ss(-3.0, -2.2, s)) : ss(SPAN, SPAN + 0.8, s))
            : 0,
          k,
        ) + soft(fw, 0.1);
      rollC[i] = look(bank, i, 0.15) + (lands ? TRUNK.roll(s) * k : 0);
      bendC[i] = clamp(look(turnR, i, 0.3) * 1.3, -0.3, 0.3) * (1 - onG) + (lands ? TRUNK.bend(s) * k : 0);
      twistC[i] = clamp((look(bank, i, 0.4) - rollC[i]) * 0.8, -0.2, 0.2) * (1 - onG);
    }
  }
  const pitchM = boxSmooth(pitchC, 40, 2),
    flexM = boxSmooth(flexC, 40, 2);
  const rock = A();
  for (let i = 0; i < N; i++) rock[i] = pitchC[i] - pitchM[i] + 0.6 * (flexC[i] - flexM[i]);
  const nkO = O1(),
    hdO = O1(),
    hyO = O1(0),
    tlO = O1(),
    legO = [0, 1].map(() => [O1(), O1(), O1()]);
  const nkLag = A(),
    tlLag = A(),
    tlSide = A();
  {
    const so = O1();
    for (let i = 0; i < N; i++) {
      const ay = bodyAcc[1][i] + 0,
        rt0 = [-Math.cos(yaw[i]), 0, Math.sin(yaw[i])],
        lat = dot([bodyAcc[0][i], 0, bodyAcc[2][i]], rt0);
      nkLag[i] = soft(osc(nkO, 0, -ay * 0.9, TAU * 1.8, 0.3, dt), 0.3);
      tlLag[i] = soft(osc(tlO, 0, -ay * 0.45, TAU * 0.9, 0.5, dt), 0.28);
      tlSide[i] = soft(osc(so, 0, -lat * 1.2, TAU * 1.1, 0.3, dt), 0.4);
    }
  }
  const foldO = [O1(), O1()],
    follow = [[], []];
  const mem = [
    { x: 0, v: 0 },
    { x: 0, v: 0 },
  ];
  const exhales = [];
  const tailR = tail.map((bi, n) => opts.tailR?.[n] ?? BONES[bi].r[1] * 0.85);
  const rt_ = [X];
  const floorC = [-1, 1].map((k) => {
    const c = A().fill(60);
    if (!lands) return c;
    for (let i = 0; i < N; i++) {
      if (T(i) < TD - 8 || T(i) > TO + 10) continue;
      const x = root[0][i],
        z = root[2][i],
        rx = -Math.cos(yaw[i]) * k,
        rz = Math.sin(yaw[i]) * k;
      c[i] = clamp(root[1][i] - Math.max(gW(x, z), gW(x + rx * 10, z + rz * 10), gW(x + rx * 5, z + rz * 5)), 0, 30);
    }
    return boxSmooth(c, 12, 2);
  });
  const liftS = new Float64Array(8);
  function keepClear(shp, si, cR, cRi, k, wgt, sc) {
    const mir = (v) => (k > 0 ? v : [-v[0], v[1], v[2]]);
    const S = side[si],
      sh = pose.attach(S.ids[0]);
    const toW = (n) => qrot(cR, mir(shp.d[n]));
    const w0 = mad(mad(sh, toW(0), LEN[S.ids[0]]), toW(1), LEN[S.ids[1]]);
    if (sh[1] - gW(sh[0], sh[2]) > 28) {
      liftS.fill(0, si * 4, si * 4 + 4);
      return;
    }
    for (let f = 0; f < 4; f++) {
      let p = [0, 0, 0],
        along = 0,
        sf = -9;
      for (let j = 0; j < 3; j++) {
        const n = 2 + f * 3 + j,
          Ln = LEN[S.ids[n]] * sc;
        p = mad(p, toW(n), Ln);
        along += Ln;
        const x = w0[0] + p[0],
          z = w0[2] + p[2],
          g = Math.max(gW(x, z), gW(x + 1.2, z), gW(x - 1.2, z), gW(x, z + 1.2), gW(x, z - 1.2));
        const R_ = Math.max(along * 0.9, 3),
          now = Math.asin(clamp(p[1] / R_, -1, 1)),
          need = Math.asin(clamp((g + 0.6 + 0.15 * j - w0[1]) / R_, -1, 0.6));
        sf = Math.max(sf, need - now);
      }
      const c = 0.08,
        want = Math.min(0.9, c * Math.log1p(Math.exp(clamp(sf / c, -30, 30)))) * wgt,
        qq = si * 4 + f;
      liftS[qq] += (want - liftS[qq]) * (want > liftS[qq] ? 0.3 : 0.08);
      const a = liftS[qq];
      if (a < 1e-3) continue;
      for (let j = 0; j < 3; j++) {
        const n = 2 + f * 3 + j,
          d = toW(n),
          ax = norm(cross(d, Y), norm(cross(mul(rt_[0], k), Y)));
        shp.d[n] = mir(qrot(cRi, rotAbout(d, ax, a)));
        shp.u[n] = mir(qrot(cRi, rotAbout(qrot(cR, mir(shp.u[n])), ax, a)));
      }
    }
  }
  const dirYP = (y, e) => [Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)];
  let headInit = false;
  const SC = [0.36, 0.28, 0.14, 0.0, -0.12, -0.2, -0.22];
  for (let i = 0; i < N; i++) {
    const t = T(i),
      s = lands ? T2S(t) : -100,
      aT = t - TD,
      dT = t - TO;
    const k = authK(t),
      flare = flareAt(t),
      after = s > SPAN / 2;
    const grounded = lands ? ss(0.0, 0.4, s) * (1 - ss(SPAN - 0.3, SPAN + 0.1, s)) : 0;
    const onG = 1 - airK[i];
    const coil = lands ? smoother(SPAN - 1.5, COIL, s) * (1 - smoother(COIL, SPAN, s)) : 0;
    const drive = lands ? smoother(COIL, SPAN + 0.1, s) : 0;
    const roar = lands ? ss(ROAR, ROAR + 0.25, s) * (1 - ss(ROAR + 1.0, ROAR + 1.35, s)) : 0;
    const b = beatAt(t);
    const bw = firstS && t < firstS.t0 && t > firstS.t0 - 2.4 ? beatAt(firstS.t0) : b;
    const idleK = lands ? ss(1.8, 2.6, s) * (1 - ss(SPAN - 1.8, SPAN - 1.2, s)) : 0;
    const acc = [bodyAcc[0][i], bodyAcc[1][i], bodyAcc[2][i]];
    pose.reset();
    const yw = yaw[i],
      fh = [Math.sin(yw), 0, Math.cos(yw)];
    const pitch = pitchC[i],
      roll = rollC[i];
    const Rq = qmul(qmul(qLook(fh), qAxis(X, pitch)), qAxis(Z, -roll));
    const pos = rAt(t),
      rw = rowK(t);
    pos[1] += react[i];
    const up = qrot(Rq, Y),
      fw = qrot(Rq, FWD),
      rt = qrot(Rq, X);
    rt_[0] = rt;
    const bendY = bendC[i],
      arch = flexC[i],
      tw_ = twistC[i];
    const pd = at(downB, t),
      pw = at(waveB, t);
    const bph = breathPh(t),
      inh = inhale(t);
    const breath = inh * lerp(0.6, 1.7, grounded) + 0.4 * roar;
    const sl = lerp(1.02 + 0.08 * pd, lands ? TRUNK.len(s) : 1, k);
    const stl = lerp(1 - 0.04 * pd + 0.03 * pw, lands ? TRUNK.tall(s) : 1, k);
    const swd = lerp(1 + 0.04 * pd, lands ? TRUNK.wide(s) : 1, k) + 0.03 * (breath - 0.6);
    pose.scale3(BI.spine, swd, stl, sl);
    pose.scale3(BI.chest, lerp(1, swd, 0.6) * (1 + 0.03 * roar), lerp(1, stl, 0.7), sl);
    pose.scale3(BI.pelvis, lerp(1, swd, 0.7), lerp(1, stl, 0.8), lerp(1, sl, 0.8));
    const sq = qmul(Rq, qAxis(X, arch * 0.2));
    pose.set(BI.spine, sq, add(pos, qrot(sq, BONES[BI.spine].head)));
    pose.fk(BI.chest, qmul(qmul(qAxis(Y, bendY), qAxis(X, arch)), qAxis(Z, -tw_)));
    pose.set(
      BI.pelvis,
      qmul(
        pose.R[BI.spine],
        qmul(qAxis(Y, -bendY * 0.8), qAxis(X, -arch * 1.3 + 0.08 * grounded + (k > 0 ? TRUNK.lag(s) * k : 0))),
      ),
      pose.H[BI.spine],
    );
    const fl3 = [flesh[0][i], flesh[1][i], flesh[2][i]];
    pose.scale3(BI.belly, swd, stl, sl);
    pose.set(BI.belly, pose.R[BI.spine], add(mad(pose.attach(BI.belly), up, -0.12 * breath), mul(fl3, 0.8)));
    const lead = clamp(turnR[Math.min(N - 1, i + 30)] * 2.2, -0.6, 0.6) * (1 - onG);
    const cdir = qrot(pose.R[BI.chest], FWD),
      chestUp = Math.asin(clamp(cdir[1], -1, 1)),
      cyaw = Math.atan2(cdir[0], cdir[2]);
    const pump = at(waveB, t - 0.12),
      drift = (1 - onG) * fbm1(t * 0.6, 92);
    const ia = Math.min(N - 1, i + 4),
      baseOff = heave[ia] + 3.0 * Math.sin(pitchC[ia] - pitchM[ia]) + 2.4 * Math.sin(flexC[ia] - flexM[ia]);
    const hold = soft(-baseOff * lerp(0.7, ROW.stab, rw), 2.5);
    const carryE = rw * ROW.follow * at(rock, t - 0.1);
    let elev = pitchM[i] * 0.95 - 0.02 + 0.1 * drift + hold / 2.6 + carryE + ROW.neckUp * rw,
      gather = 0.9 + lerp(0.8, 0.5, rw) * pump + 0.3 * hold;
    let headPitch = pitchM[i] * 0.7 - 0.01 + 0.08 * drift + rw * (0.3 * at(rock, t - 0.2) + 0.07),
      nLen = 1.04 - 0.03 * pump,
      nYaw = 0,
      jaw = 0;
    const preK = lands && s < 1 ? ss(-3.4, -2.4, s) * (1 - ss(-0.8, -0.2, s)) : 0,
      nAdd = -0.14 * at(downB, t - 0.18) * preK + 0.1 * pump * preK;
    if (k > 0) {
      elev = lerp(elev, NECK.elev(s) + nAdd, k);
      gather = lerp(gather, NECK.gather(s) + 0.25 * (inh - 0.5) * idleK + 0.6 * pump * preK, k);
      headPitch = lerp(headPitch, NECK.head(s), k);
      nLen = lerp(nLen, NECK.len(s), k);
      nYaw = NECK.yaw(s) * k;
      jaw = NECK.jaw(s);
    }
    elev += nkLag[i] * lerp(0.15, 0.6, k);
    const shake = roar * (0.03 * Math.sin(t * 17) + 0.015 * Math.sin(t * 29));
    const nyaw = lead + nYaw * 0.8;
    const baseYaw = unwrap(yw, cyaw);
    for (let n = 0; n < 7; n++) {
      const u = n / 6;
      const lagE = k > 0 ? lerp(elev, NECK.elev(s - 0.025 * n) + nAdd + nkLag[i] * 0.6, 0.6 * k) : elev;
      const lagY = k > 0 ? lead + NECK.yaw(s - 0.02 * (6 - n)) * 0.8 * k : nyaw;
      const e = clamp(
        lerp(
          chestUp + 0.05,
          lagE + rw * ROW.follow * (at(rock, t - 0.04 - 0.025 * n) - at(rock, t - 0.1)) + SC[n] * gather,
          ss(-0.4, 0.6, u),
        ) +
          (n === 0 ? 0.1 * gather : 0) +
          nkLag[i] * u * lerp(0.1, 0.5, k),
        -1.3,
        1.45,
      );
      const yy = lerp(cyaw, baseYaw + lagY * (0.3 + 0.9 * u), ss(-0.2, 0.5, u));
      pose.stretch(neck[n], nLen, Math.pow(nLen, -0.6) * (n < 2 ? lerp(1, swd, 0.5) : 1));
      const d = dirYP(yy, e);
      pose.aim(neck[n], d);
      pose.R[neck[n]] = qmul(qAxis(d, roll * 0.07), pose.R[neck[n]]);
    }
    pose.stretch(BI.throat, nLen, 1 + 0.25 * roar);
    pose.set(
      BI.throat,
      pose.R[BI.neck2],
      add(mad(pose.attach(BI.throat), up, -0.07 * breath - 0.1 * roar), mul(fl3, 0.8)),
    );
    const hyaw = lead * 1.4 + (k > 0 ? NECK.yaw(s + 0.08) * 1.15 * k : 0);
    if (!headInit) {
      hdO.x = headPitch;
      hyO.x = hyaw;
      headInit = true;
    }
    const hp = osc(hdO, headPitch, -0.3 * acc[1] * (0.3 + 0.7 * onG), TAU * 2.2, 0.6, dt),
      hy = osc(hyO, hyaw, 0, TAU * 2.0, 0.7, dt);
    const hq = qmul(
      qmul(qmul(qLook(fh), qAxis(Y, hy + shake)), qAxis(X, hp + 0.08 + shake * 0.5)),
      qAxis(Z, -roll * 0.3 + 0.15 * nYaw),
    );
    pose.set(BI.head, qslerp(pose.R[neck[6]], hq, 0.8), pose.attach(BI.head));
    const pant = lands ? ss(1.2, 2.0, s) * (1 - ss(3.2, 3.8, s)) : 0;
    pose.fk(BI.jaw, qAxis(X, -(-0.01 + 0.12 * (1 - inh) * pant + jaw + 0.5 * shake)));
    const sx_ = t * 1.4,
      si_ = Math.floor(sx_),
      sac = 0.12 * lerp(noise1(si_ * 3, 40), noise1(si_ * 3 + 3, 40), ss(0, 0.2, sx_ - si_));
    pose.fk(BI.eyeL, qAxis(Y, sac));
    pose.fk(BI.eyeR, qAxis(Y, sac));
    {
      let p = pose.attach(tail[0]);
      const back = qrot(pose.R[BI.pelvis], Z);
      const byaw = Math.atan2(back[0], back[2]),
        bel = Math.asin(clamp(back[1], -1, 1));
      const steer = clamp(-turnR[i] * 3, -0.7, 0.7) * (1 - onG);
      const wander = fbm1(t * 0.5, 51);
      const tLen = lerp(1.02 + 0.03 * pd + 0.06 * rw, lands ? TAIL.len(s) : 1, k);
      const gK = lands ? smoother(0.0, 0.7, s) * (1 - smoother(SPAN - 0.6, SPAN + 0.6, s)) : 0;
      const keepUp = lands ? 1.0 * (1 - smoother(0.05, 1.0, s)) * ss(-6, -4, aT) : 0;
      const hang = lands ? ss(SPAN - 0.1, SPAN + 0.4, s) * (1 - ss(SPAN + 0.5, SPAN + 2.2, s)) : 0;
      for (let n = 0; n < 14; n++) {
        const u = n / 13,
          lagT = 0.06 * n,
          w = ss(-0.2, 0.75, u);
        const il = Math.max(0, i - Math.round(n * 5));
        let ty = unwrap(yaw[il] + Math.PI, byaw),
          te = -clamp(pth[il], -0.6, 0.6) - 0.05;
        const lw =
          at(waveB, t - 0.2 - 0.08 * n) * (lands ? (after ? ss(SPAN, SPAN + 1, s - lagT) : 1 - ss(-1.2, -0.2, s)) : 1);
        const tw8 = rw > 0 ? soft(ROW.tail * (at(heave, t - ROW.tailLag - 0.06 * n) - heave[i]), 0.42) : 0;
        te +=
          lerp(
            -lerp(0.32, 0.21, after ? 1 - ss(SPAN + 2, SPAN + 4, s) : 0) * lw * (0.2 + u),
            (tw8 * (0.4 + 0.8 * u) - 0.06 * lw * (0.2 + u)) * (after ? 0.75 : 1),
            rw,
          ) +
          0.1 * Math.sin(t * 1.5 - n * 0.4) * u -
          0.12 * (1 - u) +
          0.1 * ss(0.5, 1, u);
        ty += (0.5 * steer + 0.12 * wander + 0.28 * Math.sin(t * 1.2 - n * 0.35)) * (0.2 + u);
        if (k > 0) {
          const lift = TAIL.lift(s - lagT),
            sw = TAIL.swing(s - lagT * 1.5);
          const ge =
            lerp(lerp(-0.55, 0.0, ss(0, 0.5, u)), lerp(-0.75, -0.12, ss(0, 0.6, u)), 1 - gK) +
            lift * (0.5 + 0.6 * u) -
            0.05 * hang * (1 - u);
          const gy =
            unwrap(stanceYaw + Math.PI, byaw) +
            sw * (0.3 + 1.3 * u) +
            gK * (0.5 * u * u + 0.25 * Math.sin(t * 2.3 - n * 0.4) * u);
          te = lerp(te, ge, k);
          ty = lerp(ty, unwrap(gy, ty), k);
        }
        te += at(tlLag, t - lagT) * (0.2 + 0.5 * u);
        ty += at(tlSide, t - lagT) * u;
        let d = dirYP(lerp(byaw, ty, w), clamp(lerp(bel, te, w), -1.3, 1.2));
        pose.stretch(tail[n], tLen);
        const L = LEN[tail[n]] * tLen;
        if (lands && aT > -6 && dT < 8) {
          const e = mad(p, d, L),
            g0 = gW(e[0], e[2]),
            fl_ = Math.max(g0, lerp(g0, gMean, ss(0, 0.5, keepUp))) + tailR[n] + keepUp * ss(0, 0.5, u);
          const need = clamp((fl_ - p[1]) / L, -1.5, 0.5),
            gapc = (d[1] - need) / 0.15;
          if (gapc < 12) {
            const hz = norm([d[0], 0, d[2]], mul(F, -1)),
              dy = clamp(need + 0.15 * Math.log1p(Math.exp(Math.max(gapc, -30))), -0.95, 0.95);
            d = add(mul(hz, Math.sqrt(1 - dy * dy)), [0, dy, 0]);
          }
        }
        pose.aim(tail[n], d, p);
        p = mad(p, d, L);
      }
    }
    for (const S of side) {
      const kk = S.k,
        si = S.si,
        pv = pose.R[BI.pelvis];
      const reach = lands
        ? smoother(-2.3 + si * 0.12, -1.1 + si * 0.1, s) *
          (1 - smoother(SPAN + 0.25 + si * 0.1, SPAN + 1.1 + si * 0.12, s))
        : 0;
      const hip = pose.attach(S.thigh);
      const toW = (v) => qrot(pv, [v[0] * kk, v[1], v[2]]);
      const tq_ = qLook(sub(pose.H[tail[0]], pose.H[tail[4]]), up),
        toC = (v) => qrot(tq_, [v[0] * kk, v[1], v[2]]);
      const LO = legO[si],
        lw = TAU * (1.8 + 0.15 * si);
      const sw = [0, 1, 2].map((c) => soft(osc(LO[c], 0, -acc[c] * 2.0, lw, 0.4, dt), 0.1 + 0.55 * reach));
      const tuckA = toC([
        0.1 + 0.01 * si,
        0.02 - 0.02 * si + lerp(0.03, 0.06, rw) * at(waveB, t - 0.25) - 0.03 * rw,
        1,
      ]);
      const trail = lands ? ss(SPAN - 0.4, SPAN + 0.1, s) : 0;
      const thrust = ss(-0.9, -0.1, s),
        paddle = 0.25 * at(waveB, t - 0.1 - 0.1 * si) * (1 - thrust);
      const reachA = mix3(
        norm(add(add(mul(fh, lerp(-0.15, 0.75, thrust) + paddle + si * 0.25), [0, -1, 0]), mul(rt, 0.25 * kk))),
        toC([0.15, -0.35, 1.0 + si * 0.1]),
        trail,
      );
      const sw0 = Math.sin(Math.PI * reach) * (1 - trail);
      let ank = mad(
        hip,
        norm(mad(mix3(norm(tuckA), norm(reachA), reach), toW([0, -1, 0]), 0.6 * sw0)),
        lerp(CRUISE.reach, lerp(2.8 + 1.3 * thrust - si * 0.3, 4.4, trail), reach) - 1.0 * sw0,
      );
      ank = add(ank, sw);
      const down = toW([0, -1, 0]);
      let footD = norm(
        mad(
          mix3(toC([0, 0.02, 1]), mix3(norm(add(mul(fh, 0.7), [0, -1, 0])), toW([0.05, -0.3, 1]), trail), reach),
          down,
          sw0 * 0.8,
        ),
      );
      let pole = norm(mix3(toC([1, -0.35, -0.2]), toW([0.3, lerp(-0.2, -0.7, trail), -1]), reach));
      let toeD = norm(
        mad(
          mix3(
            toC([-0.03, 0.06, 1]),
            mix3(norm(add(add(fh, [0, -0.5 + 0.5 * thrust, 0]), mul(rt, 0.12 * kk))), toW([0.05, -0.3, 1]), trail),
            reach,
          ),
          down,
          sw0 * 1.2,
        ),
      );
      let plant = 0,
        pin = null,
        toeSwing = null,
        swingK = 0,
        clearK = 0;
      if (lands) {
        const L = steps[si],
          first = L[0],
          last = L[L.length - 1];
        const gone = t - last.off;
        plant = ss(first.on - 0.3, first.on, t) * (1 - smoother(0.0, 0.3, gone));
        const n = cnrm[si],
          fh2 = norm(reject(rotAbout(F, Y, -kk * 0.18), n));
        let cp = footAt(first, t),
          lift = 0;
        for (let j = 0; j < L.length - 1; j++)
          if (t > L[j].off) {
            const u = clamp((t - L[j].off) / (L[j + 1].on - L[j].off));
            cp = mix3(L[j].b, L[j + 1].a, ss(0, 1, u));
            lift = Math.sin(Math.PI * u) ** 1.2;
          }
        const ball = mad(mad(cp, n, 0.22), Y, 0.9 * lift);
        const push = ss(last.off - 0.35, last.off, t) + 0.6 * (1 - ss(first.on, first.on + 0.2, t));
        const press = clamp(grfS[i] - 0.8, -0.5, 1.2);
        const low = clamp((ROOT.u(s) - 4) / 1.2, -1, 0.6);
        const fd = norm(mad(fh2, n, -1.4 + 0.3 * press * (1 - clamp(push)) - 0.4 * low - 1.6 * push - 0.6 * lift));
        const heel = mad(ball, fd, -LEN[S.foot]);
        ank = mix3(ank, heel, plant);
        footD = norm(mix3(footD, fd, plant));
        pole = norm(mix3(pole, norm(mad(F, RT, kk * (0.4 + 0.3 * clamp(-low)))), plant));
        toeD = norm(mix3(toeD, norm(mad(fh2, n, -0.1)), plant));
        pin = qAlign(DIR[S.toes], Y, norm(mad(fh2, n, -0.0927 - 0.8 * lift)), n);
        if (gone > 0) {
          const pick = ss(0.1, 0.5, gone) * (1 - ss(0.8, 1.6, gone));
          ank = mad(ank, Y, 0.4 * pick);
          const s_ = clamp((gone - 0.04) / 0.5),
            arc = ss(0, 1, s_) * 0.6 * Math.PI;
          toeSwing = qmul(qAxis(norm(cross(fh2, [0, -1, 0])), arc), pin);
          swingK = 1 - ss(0.15, 0.6, gone);
          toeD = norm(mix3(toeD, qrot(toeSwing, DIR[S.toes]), swingK), toeD);
          clearK = ss(0, 0.5, gone) * (1 - ss(5, 7, gone));
        }
      }
      const Lm = LEN[S.thigh] + LEN[S.shin];
      let ext = 1;
      {
        const d = len(sub(ank, hip)) / Lm;
        if (d > 0.85)
          ext = 1 + (0.25 - 0.17 * (lands ? ss(0, 0.2, t - tr[si]) : 0)) * Math.tanh(((d - 0.85) / 0.25) * 0.85);
      }
      if (lands && t > tr[si] - 0.2 && t < tr[si] + 2) {
        const dv = sub(ank, hip),
          d = len(dv) / (Lm * ext),
          e = 0.85,
          m = 0.98;
        if (d > e) {
          const dd = e + (m - e) * Math.tanh((d - e) / (m - e));
          ank = mad(hip, dv, lerp(1, dd / d, ss(-0.2, 0, t - tr[si]) * (1 - ss(1.5, 2, t - tr[si]))));
        }
      }
      const l1 = LEN[S.thigh] * ext,
        l2 = LEN[S.shin] * ext;
      let [kn, an] = ik2(hip, ank, l1, l2, pole);
      if (clearK > 0)
        for (let it = 0; it < 3; it++) {
          const bl = mad(an, footD, LEN[S.foot]),
            tp = mad(bl, toeD, 1.5),
            need = lerp(-0.3, 0.9, clearK);
          const gap = Math.max(
            need - (bl[1] - gW(bl[0], bl[2]) - 0.25),
            need - (tp[1] - gW(tp[0], tp[2]) - 0.1),
            need - (kn[1] - gW(kn[0], kn[2]) - 0.4),
          );
          if (gap <= 0.001) break;
          ank = [an[0], an[1] + gap, an[2]];
          [kn, an] = ik2(hip, ank, l1, l2, pole);
        }
      const d1 = norm(sub(kn, hip)),
        d2 = norm(sub(an, kn));
      const lat = norm(cross(norm(sub(an, hip)), pole), rt);
      const latB = norm(cross(DIR[S.shin], DIR[S.thigh]));
      const bulge =
        1 +
        0.1 * clamp((grfS[i] - 1) / 2) * plant +
        0.06 * clamp(-((Lm * ext - len(sub(an, hip))) / Lm - 0.35) * -3) * plant;
      pose.stretch(S.thigh, ext, bulge / Math.sqrt(ext));
      pose.stretch(S.shin, ext, lerp(1, bulge, 0.6) / Math.sqrt(ext));
      pose.set(S.thigh, qAlign(DIR[S.thigh], latB, d1, lat), hip);
      pose.set(S.shin, qAlign(DIR[S.shin], latB, d2, lat), kn);
      pose.set(S.foot, qAlign(DIR[S.foot], latB, footD, lat), an);
      const tq = qAlign(DIR[S.toes], latB, toeD, lat);
      pose.set(
        S.toes,
        toeSwing ? qslerp(tq, toeSwing, swingK) : plant > 0 ? qslerp(tq, pin, plant) : tq,
        pose.tailOf(S.foot),
      );
    }
    let foldOut = 0,
      retrOut = 0;
    const tips = [];
    const chestP = chestUp;
    const levelK = lands ? lerp(0.65, 0.5, ss(3, 4, s)) * ss(-2.6, -1.2, s) * (1 - ss(SPAN + 0.5, SPAN + 2.5, s)) : 0;
    const rockC = pitchC[i] - pitchM[i] + 1.2 * (flexC[i] - flexM[i]);
    let cR = qmul(pose.R[BI.chest], qAxis(X, -lerp(lerp(0.6, ROW.hold, rw) * rockC, chestP, levelK)));
    if (rw > 0) cR = qmul(cR, qAxis(Z, (after ? ROW.levelOut : ROW.level) * rw * roll));
    const cRi = qinv(cR);
    for (const S of side) {
      const kk = S.k,
        si = S.si,
        mir = (v) => (kk > 0 ? v : [-v[0], v[1], v[2]]);
      const gk = lands ? 1 - ss(-0.8, -0.2, s) * (1 - ss(SPAN, SPAN + 0.8, s)) : 1,
        shW = mad(mad(pose.attach(S.ids[0]), up, 0.25 * pw * gk), fw, -0.12 * b.push * gk);
      const toLoc = (p) => add(mir(BONES[S.ids[0]].head), mir(qrot(cRi, sub(p, shW))));
      const L = (f, r, u) => mir(qrot(cRi, loc(f, r * kk, u)));
      const asym = 0.4 * fbm1(t * 0.5 + si * 3.3, 70 + si) * lerp(1, ROW.asym, rw);
      const brake = after ? 0 : clamp(bw.kind) * clamp(bw.amp),
        lnch = after ? (bw.kind / 2) * clamp(bw.amp) : 0;
      const big = Math.max(brake, lnch),
        A0 = bw.amp,
        a1 = clamp(A0);
      const top = lerp(lerp(0.72, 0.85, big) - 0.06 * lnch, ROW.top, rw),
        bot = lerp(lerp(0.6, 0.7, brake) + 0.08 * lnch, ROW.bot - 0.1 * brake, rw),
        mean_ = (top + bot) / 2;
      const el = (w) => w * lerp(bot, top, 0.5 + 0.5 * w);
      const free = 1 - a1;
      const glideE = 0.14 + 0.08 * asym + 0.06 * free * Math.sin(t * 2.2);
      const spdK = ss(24, 40, spd[i]);
      const gull = 0.5 * free;
      const lagT = 0.06,
        w0 = at(waveB, t);
      const dl = [1, 2, 3, 4].map((m) => (at(waveB, t - lagT * m) - w0) * mean_);
      const rec = clamp(bw.retr * clamp(A0 * 1.15));
      const b2 = { down: at(downB, t - 0.1), w: at(waveB, t - 0.1) };
      const ctl = {
        e0: 0.2 * gull + glideE + el(bw.w) * A0 + 0.05 * rec,
        e1:
          0.08 * gull +
          0.04 +
          (0.22 + 0.08 * lnch) * rec -
          (0.06 + 0.05 * lnch) * Math.max(bw.down, 0) * a1 -
          0.04 * lnch * clamp(-bw.w),
        e2: -0.16 * gull - 0.06 - (0.28 - 0.08 * lnch) * rec,
        lag: [0.4 * dl[0], 0.6 * dl[1], 0.4 * (dl[2] - dl[1]), 0.5 * (dl[3] - dl[1])].map((v) => v * (1 - 0.3 * lnch)),
        sw: 0.1 * gull - 0.06 * spdK * free + 0.2 * brake - (0.14 + 0.16 * brake + 0.08 * lnch) * bw.push * a1,
        handSw: -0.05 * spdK * free - 0.1 * bw.push * a1 + 0.06 * asym,
        tw: 0.22 * gull + 0.14 + 0.5 * brake + 0.1 * lnch + 0.12 * a1 * (1 - brake) * (0.5 - 0.5 * bw.w),
        twist: 0.05 + 0.25 * bw.down * a1 * (1 - 0.7 * brake) + 0.06 * asym,
        gather: 0,
        retract: clamp(rec * (lerp(0.92, 0.6, brake) - 0.1 * lnch), 0, 1.0),
        spread: 1.24 + 0.06 * bw.down * a1 - (0.18 + 0.15 * lnch) * rec + 0.05 * big,
        bend: [
          0.05 * b2.down,
          0.14 * b2.down + 0.06 * b2.w - 0.02 + 0.06 * free,
          0.18 * b2.down + 0.1 * b2.w - 0.04 + 0.05 * asym + 0.08 * free,
        ],
        cup: 0.06 + 0.04 * gull + 0.1 * brake + 0.06 * bw.down * a1,
        droop: 0,
        hang: null,
        yaw: 0,
      };
      if (rw > 0) {
        const hi = (0.5 + 0.5 * bw.w) ** 2 * a1,
          lo = (0.5 - 0.5 * bw.w) ** 2 * a1,
          g = glideK[i];
        const d2 = [1, 2, 3, 4].map((m) => (at(waveB, t - ROW.lagT * m) - w0) * mean_);
        const l2 = at(downB, t - 0.14),
          lw2 = at(waveB, t - 0.14);
        const ap = lands && !after ? bump(TD - 3.8, 1.0, t) : 0;
        const sway = fbm1(t * 0.6, 75) * g,
          trimG = fbm1(t * 0.8 + si * 2, 77) * g;
        const R_ = {
          e0: lerp(0.1, ROW.glideE + 0.05 * sway, g) + el(bw.w) * A0 + 0.04 * rec + 0.05 * asym + ap * ROW.apE,
          e1: lerp(0.03, ROW.glideE1, g) + 0.22 * rec - 0.04 * Math.max(bw.down, 0) * a1,
          e2: lerp(-0.05, ROW.glideE2 + 0.1 * trimG, g) - 0.26 * rec + 0.04 * hi,
          sw: ROW.glideSw * g + 0.12 * brake - ROW.sweep * bw.push * a1 + ROW.lean * hi - ROW.low * lo,
          handSw: -0.08 * bw.push * a1 - 0.6 * ROW.low * lo + 0.05 * asym - 0.03 * spdK * g,
          tw: lerp(ROW.tw, ROW.glideTw, g) + ROW.twLow * lo + 0.25 * brake + ap * ROW.apTw,
          twist: 0.04 + ROW.twist * bw.down * a1 + 0.05 * asym,
          retract: clamp(rec * ROW.retr * (1 - 0.3 * ap) + 0.03 * g * (0.5 + 0.5 * sway)),
          spread: ROW.spread + 0.05 * bw.down * a1 - 0.16 * rec,
          cup: 0.05 + 0.03 * g + 0.06 * brake + 0.05 * Math.max(0, bw.down) * a1,
        };
        for (const key in R_) ctl[key] = lerp(ctl[key], R_[key], rw);
        const L2 = [0.45 * d2[0], 0.65 * d2[1], 0.3 * (d2[2] - d2[1]), 0.35 * (d2[3] - d2[1])];
        ctl.lag = ctl.lag.map((v, j) => lerp(v, L2[j], rw));
        const B2 = [
          0.02 * l2,
          0.12 * l2 + 0.06 * lw2 + 0.04 * g,
          0.15 * l2 + 0.09 * lw2 - 0.02 + 0.06 * g + 0.04 * trimG,
        ];
        ctl.bend = ctl.bend.map((v, j) => lerp(v, B2[j] * ROW.bend, rw));
        ctl.crook = rw * ROW.crook * (0.5 + 0.5 * hi) * (1 - rec);
        ctl.cohere = rw;
      }
      const ease1 = lands && !after ? ss(TD - 3.6, TD - 3.1, t) * (1 - ss(TD - 2.6, TD - 2.05, t)) : 0;
      if (ease1 > 0) {
        ctl.sw -= ROW.e1sw * ease1;
        ctl.handSw -= 0.5 * ROW.e1sw * ease1;
        ctl.tw -= ROW.e1tw * ease1;
        ctl.twist *= 1 - 0.5 * ease1;
      }
      let wLoad = lerp(0.5, 0.35, spdK) + 0.8 * bw.down * A0;
      let ta = 0,
        th = 0,
        mode = 0,
        fanK = -1;
      const ci = 2 + si;
      if (lands) {
        const st0 = steps[ci][0],
          o = si * 0.07;
        const lk = ss(-1.45, -0.95, s) * (after ? 0 : 1);
        if (lk > 0) {
          const ss_ = s - o * ss(0.2, 0.6, s),
            m = (key, v) => {
              ctl[key] = lerp(ctl[key], v, lk);
            };
          const side_ = si ? 1 : 0.55;
          const bal = ss(0.5, 0.9, ss_);
          m('e0', lerp(LANDW.e0(ss_), LANDW.e0(ss_) * side_, bal));
          m('e1', 0.05 + 0.2 * LANDW.retr(ss_));
          m('e2', LANDW.e2(ss_));
          m('sw', LANDW.sw(ss_));
          m('handSw', 0.3 * LANDW.sw(ss_ - 0.06));
          m('tw', LANDW.tw(ss_));
          m('twist', 0.0);
          m('retract', LANDW.retr(ss_));
          m('spread', LANDW.spread(ss_));
          m('cup', 0.08);
          if (!si) {
            const c_ = ss(-0.6, 0.1, ss_);
            ctl.yaw = lerp(ctl.yaw, -0.5 * c_, lk);
            ctl.sw -= 0.2 * c_ * lk;
          }
          const bd = LANDW.bend(ss_);
          ctl.bend = [0.3 * bd, bd, 1.3 * LANDW.bend(ss_ - 0.07)].map((v, j) => lerp(ctl.bend[j], v, lk));
          ctl.lag = ctl.lag.map((v) => v * (1 - lk));
          wLoad = lerp(wLoad, 6 * bd, lk);
        }
        if (!after) {
          const x = clamp((t - (st0.on - FOLD.reach * q)) / (FOLD.reach * q));
          ta = lerp(x, ss(0, 1, x), 0.6);
          th = FOLD.turn(s - o * 1.5);
          fanK = FOLD.fan(s - o * 1.5 + (si ? 0 : 0.3));
          mode = 0;
        } else {
          const u_ = s - SPAN - si * UNFOLD.lag;
          ta = 1 - UNFOLD.arm((t - st0.off) / q);
          th = 1 - UNFOLD.turn(u_);
          fanK = 1 - UNFOLD.fan(u_);
          mode = 1;
        }
      }
      if (lands && aT > -6 && dT < 8) {
        const lim =
          -Math.asin(clamp((Math.min(floorC[0][i], floorC[1][i]) - 1.0) / 14, -0.5, 1)) -
          0.3 * ss(-0.8, -0.3, s) * (1 - ss(0.4, 0.9, s)) -
          0.1 * ss(SPAN - 0.2, SPAN + 0.3, s);
        const sf = 0.15,
          dd = (ctl.e0 - lim) / sf,
          e = lim + sf * (dd > 20 ? dd : Math.log1p(Math.exp(dd)));
        ctl.e0 = lerp(ctl.e0, e, ss(-6, -5, aT) * (1 - ss(7, 8, dT)));
      }
      if (firstS && t > firstS.t0 && t < firstS.t0 + firstS.T) firstStroke(ctl, bw.q);
      let shp = strokeShape(ctl);
      const fold = th;
      if (ta > 0 || th > 0 || fanK > 0) {
        const wt = toLoc(mad(cpos[ci], cnrm[ci], WRIST_H));
        const jostle = 0.6 * Math.tanh(osc(foldO[si], 0, -acc[1] * 4, TAU * (1.4 + 0.15 * si), 0.3, dt) / 0.5);
        const ruff =
          (after ? 0.8 * UNFOLD.loose(s - SPAN - si * UNFOLD.lag) : FOLD.loose(s - si * 0.1)) +
          0.6 * smoother(ROAR - 0.3, ROAR + 0.3, s - si * 0.06) * (1 - smoother(ROAR + 1.0, ROAR + 1.9, s - si * 0.06));
        const lift_ = 0.2 * idleK + 0.12 * (breath - 0.8) + 0.25 * jostle + 0.3 * ruff;
        const M = mode ? OPEN : STOW_STAGED;
        const hand = { d: [], u: [] },
          out = norm(L(...WRAP.out));
        WRAP.rest.forEach((d0, n) => {
          hand.d.push(norm(L(...wrapDir(d0, { f: (n / 3) | 0, j: n % 3, si, s, ruff, lift: lift_, breath }))));
          hand.u.push(out);
        });
        const g = standShape(wt, L(...WRAP.elbow), hand, {
          d: mir(qrot(cRi, norm(reject(cF[ci], cnrm[ci])))),
          u: mir(qrot(cRi, cnrm[ci])),
        });
        const sch = (r) => {
            const x = clamp((th - r[0]) / (r[1] - r[0]));
            return 0.4 * x + 0.6 * ss(0, 1, x);
          },
          Ck = !si && M.far ? M.far : M.carry;
        if (ta < 1 || th < 1 || (fanK >= 0 && fanK < 1))
          shp = travel(shp, g, {
            arm: ta,
            hand: Math.min(th, fanK >= 0 && fanK < 1 ? 0.9999 : 1) || (fanK > 0 ? 1e-4 : 0),
            even: M.even,
            via: L(...M.via),
            elbow: L(...M.elbow),
            carry: Ck
              ? {
                  h: th,
                  at: Ck.at,
                  key: anglesTo(L(...Ck.lead), L(...Ck.top)),
                  fan: fanK >= 0 ? fanK : sch(Ck.fan),
                  flex: Ck.flex,
                  seq: Ck.seq,
                }
              : null,
            mid: Ck ? null : handFrom(L(...M.lead), L(...M.top), M.spread, M.curl),
            midAt: M.at,
            stagger: M.stagger ?? 0.08,
          });
        else shp = g;
      }
      {
        const FT = follow[si],
          wgt = lands ? ss(-0.6, -0.1, s) * (1 - ss(SPAN - 0.3, SPAN + 0.3, s)) : 0;
        if (wgt > 0) {
          const toW = (v) => qrot(cR, mir(v)),
            toL = (v) => mir(qrot(cRi, v));
          for (let f = 0; f < 4; f++)
            for (let j = 0; j < 3; j++) {
              const n = 2 + f * 3 + j,
                qq = f * 3 + j,
                tgt = toW(shp.d[n]);
              let st = FT[qq];
              if (!st) st = FT[qq] = { x: tgt.slice(), v: [0, 0, 0] };
              const w = TAU * (3.6 - 0.6 * j - 0.1 * f),
                z = 0.45;
              for (let c = 0; c < 3; c++) {
                st.v[c] = (st.v[c] + dt * w * w * (tgt[c] - st.x[c])) / (1 + 2 * z * w * dt + w * w * dt * dt);
                st.x[c] += st.v[c] * dt;
              }
              st.x = norm(st.x, tgt);
              let d = sub(st.x, tgt);
              const dd = len(d),
                mx = 0.15 + 0.12 * j;
              if (dd > 1e-6) d = mul(d, (mx * Math.tanh(dd / mx)) / dd);
              const nd = norm(mad(tgt, d, wgt * 0.5 * (0.4 + 0.3 * j)));
              shp.u[n] = toL(qrot(qBetween(tgt, nd), toW(shp.u[n])));
              shp.d[n] = toL(nd);
            }
        } else FT.length = 0;
      }
      const open = 1 - ss(0.1, 0.8, th);
      const fsc =
        1.14 + (WRAP.scale - 1.14) * (1 - open) + open * (0.07 * clamp(wLoad - 0.4, -1, 1) - 0.06 * ctl.retract);
      if (lands && aT > -5 && dT < 6) keepClear(shp, si, cR, cRi, kk, ss(-5, -4, aT) * (1 - ss(5, 6, dT)), fsc);
      foldOut += fold / 2;
      retrOut += (ctl.retract * (1 - fold)) / 2;
      const bdInv = BD_INV[si];
      for (let n = 0; n < 15; n++) {
        const bi = S.ids[n];
        const qq = qmul(cR, qn(qmul(qFrame(mir(shp.d[n]), mir(shp.u[n])), bdInv[n])));
        if (n >= 2 && n < 14) {
          const f = ((n - 2) / 3) | 0;
          pose.stretch(bi, 1 + (fsc - 1) * F_LEN_W[f], 1 + F_RAD_W[(n - 2) % 3] * (1 - open));
        }
        if (n === 2) pose.set(S.wrist, qq, pose.tailOf(S.ids[1]));
        pose.set(
          bi,
          qq,
          n === 0
            ? shW
            : n === 14
              ? add(pose.H[S.wrist], qrot(qq, sub(BONES[bi].head, BONES[S.wrist].head)))
              : pose.attach(bi),
        );
      }
      tips.push(pose.tailOf(S.ids[4]));
      const m = mem[si],
        goalL = (1 - fold) * wLoad;
      m.v += (110 * (goalL - m.x) - 11 * m.v) * dt;
      m.x += m.v * dt;
      load[si][i] = m.x;
    }
    const o = i * NB * 8;
    for (let n = 0; n < NB; n++) {
      const qq = pose.R[n],
        Hn = pose.H[n],
        bh = BONES[n].head,
        j = o + n * 8;
      let qx = qq[0],
        qy = qq[1],
        qz = qq[2],
        qw = qq[3];
      const bx = bh[0],
        by = bh[1],
        bz = bh[2];
      const tx = 2 * (qy * bz - qz * by),
        ty = 2 * (qz * bx - qx * bz),
        tz = 2 * (qx * by - qy * bx);
      const rx = bx + qw * tx + qy * tz - qz * ty,
        ry = by + qw * ty + qz * tx - qx * tz,
        rz = bz + qw * tz + qx * ty - qy * tx;
      if (i > 0) {
        const pj = j - NB * 8;
        if (qx * RQ[pj] + qy * RQ[pj + 1] + qz * RQ[pj + 2] + qw * RQ[pj + 3] < 0) {
          qx = -qx;
          qy = -qy;
          qz = -qz;
          qw = -qw;
        }
      }
      RQ[j] = qx;
      RQ[j + 1] = qy;
      RQ[j + 2] = qz;
      RQ[j + 3] = qw;
      RQ[j + 4] = Hn[0] - rx;
      RQ[j + 5] = Hn[1] - ry;
      RQ[j + 6] = Hn[2] - rz;
      writeScale(SQ, (i * NB + n) * 12, n, pose.S[n]);
    }
    const c = i * NCH;
    const flutter =
      (1 - foldOut) * (0.3 + 0.6 * flare + 0.5 * b.retr * clamp(b.amp) + 0.4 * ss(25, 40, spd[i]) + 0.5 * roar);
    CH.set(
      [
        load[0][i],
        load[1][i],
        flutter,
        foldOut,
        breath * 1.15,
        fl3[0],
        fl3[1],
        fl3[2],
        clamp(retrOut),
        grounded,
        foldOut,
        foldOut,
        up[0],
        up[1],
        up[2],
        t,
      ],
      c,
    );
    CH[c + 26] = CH[c + 27] = flutter;
    CH[c + 34] = lands ? smoother(-1.6, -0.5, s) * (1 - smoother(SPAN + 0.4, SPAN + 1.5, s)) : 0;
    const phase = !lands
      ? 'flight'
      : aT < -4.5
        ? 'flight'
        : aT < -2.4
          ? 'approach'
          : aT < 0
            ? 'flare'
            : s < 2.4
              ? 'land'
              : s < SPAN - 1.6
                ? 'perched'
                : dT < 0
                  ? 'crouch'
                  : dT < 2.5
                    ? 'launch'
                    : 'climb';
    meta[i] = {
      pos,
      fw,
      up,
      rt,
      phase,
      grounded,
      q: b.q,
      flap: clamp(b.amp) * (1 - foldOut),
      fold: foldOut,
      breath: bph < 0.42 ? -Math.sin((Math.PI * bph) / 0.42) : Math.sin(Math.PI * clamp((bph - 0.42) / 0.53)),
      head: pose.xf(BI.head, [0, 1.0, -8.8]),
      hf: pose.dir(BI.head, DIR[BI.head]),
      mouth: pose.xf(BI.head, [0, 0.6, -10.2]),
      eL: pose.H[BI.eyeL],
      eR: pose.H[BI.eyeR],
      tips,
      down: Math.max(0, b.down) * clamp(b.amp, 0, 1.2) * (1 - foldOut),
      flare,
    };
    const exhaleT = S2T(ROAR + 0.15);
    if (
      lands &&
      (Math.abs(t - exhaleT) < dt / 2 ||
        (Math.abs(bph - 0.4) < (dt / BREATH) * 0.5 && grounded > 0.9 && Math.abs(t - exhaleT) > 1.5))
    )
      exhales.push({ t, p: meta[i].mouth, d: meta[i].hf, s: Math.abs(t - exhaleT) < 0.5 ? 1 : 0.35 });
  }
  const drivePanels = (src) => {
    for (let k = 0; k < 10; k++) {
      const si = k < 5 ? 0 : 1,
        pid = k % 5,
        f = [3.0, 2.7, 3.1, 2.1, 3.8][pid] * (si ? 1.04 : 0.97),
        w = TAU * f,
        z = 0.45;
      let x = 0,
        v = 0;
      const lagN = [4, 3, 2, 1, 0][pid];
      for (let i = 0; i < N; i++) {
        const g0 = src(Math.max(0, i - lagN), si) * [0.9, 1.0, 1.1, 1.25, 0.6][pid];
        v += (w * w * (g0 - x) - 2 * z * w * v) * dt;
        x += v * dt;
        CH[i * NCH + 16 + k] = x;
      }
    }
  };
  drivePanels((i, si) => CH[i * NCH + si]);
  const setMembraneLoad = () => false;
  const W3 = (p) => [p[0] + O[0], p[1] + O[1], p[2] + O[2]];
  const fr = (t) => clamp((t - t0) * HZ, 0, N - 1.001);
  const washDir = (m) => norm(add(add(mul(m.up, -1), mul(m.fw, 0.5 * m.flare - 0.3 * (1 - m.flare))), [0, -0.3, 0]));
  const events = [];
  if (lands) {
    const cap = (v, m) => (len(v) > m ? mul(v, m / len(v)) : v);
    CONTACTS.forEach(([id], j) =>
      steps[j].forEach((st, n) => {
        const share = 0.3,
          firstC = n === 0,
          lastR = n === steps[j].length - 1;
        const hard = j < 2 ? firstC : false,
          vin = hard ? cap(rVel(st.on - 0.1), 6.5) : loc(1.5, 0, -3);
        const g1 = hard ? 1 : j < 2 ? 0.3 : firstC ? 0.35 : 0.3;
        events.push({
          kind: 'contact',
          t: st.on,
          id,
          position: W3(st.a),
          normal: cnrm[j],
          strength: hard ? 1 : 0.4,
          velocity: vin,
          impulse: mul(vin, MASS * share * g1),
        });
        const push = j < 2 && lastR,
          vl = push ? cap(rVel(st.off + 0.05), 7) : loc(0.6, 0, 2);
        events.push({
          kind: 'release',
          t: st.off,
          id,
          position: W3(st.b),
          normal: cnrm[j],
          strength: push ? 1 : 0.1,
          velocity: vl,
          impulse: mul(add(vl, [0, 2, 0]), -MASS * (push ? 0.4 : 0.04)),
        });
      }),
    );
  }
  for (const s of strokes) {
    const t = s.t0 + s.T * (s.first ? 0.05 : 0.3);
    if (t < 0 || t > duration) continue;
    const m = meta[I(t)];
    let p = mad(m.pos, m.up, -2),
      wd = washDir(m);
    if (lands && s.first) {
      p = loc(0.5, -3.0, gMean + 3.5);
      wd = norm(loc(-0.5, -0.35, -1));
    }
    events.push({
      kind: 'stroke',
      t,
      position: W3(p),
      direction: wd,
      speed: 15 * s.amp * (s.kind > 0 ? 1.25 : 0.8),
      radius: 12,
      duration: s.T * 0.5,
      strength: clamp(s.amp * (s.kind > 0 ? 1 : 0.75)),
      clearance: Math.max(0, Math.min(999, p[1] - gW(p[0], p[2]))),
    });
  }
  if (lands)
    events.push({
      kind: 'stroke',
      t: TO - 0.05,
      position: W3(loc(1.0, -2.5, gMean + 2.5)),
      direction: norm(loc(-0.6, -0.3, -1)),
      speed: 24,
      radius: 12,
      duration: 0.8,
      strength: 1,
      clearance: 2.5,
    });
  if (lands)
    for (const [s, f, str] of [
      [-0.1, -9, 1.0],
      [1.3, -5, 0.7],
    ])
      events.push({
        kind: 'stroke',
        t: S2T(s),
        position: W3(loc(f, -4, gMean + 5.5)),
        direction: norm(loc(0.2, -0.5, -1)),
        speed: 19 * str,
        radius: 12,
        duration: 0.5,
        strength: str,
        clearance: 5.5,
      });
  for (const e of exhales)
    events.push({
      kind: 'exhale',
      t: e.t,
      position: W3(e.p),
      direction: norm(add(e.d, [0, -0.15, 0])),
      duration: e.s > 0.5 ? 1.4 : 1.0,
      strength: e.s,
    });
  events.sort((a, b) => a.t - b.t);
  const loadOf = (j, t) => {
    if (!lands) return [0, cpos[j]];
    const st = steps[j][stepOf(j, t)];
    return [ss(st.on, st.on + 0.1, t) * (1 - ss(st.off - 0.1, st.off, t)), footAt(st, t)];
  };
  function state(t) {
    const x = fr(t),
      i = x | 0,
      u = x - i,
      a = meta[i],
      b = meta[i + 1];
    const L3 = (k) => W3(mix3(a[k], b[k], u));
    const contacts = [];
    if (lands)
      CONTACTS.forEach(([id], j) => {
        const [l, p] = loadOf(j, t);
        if (l > 0) contacts.push({ id, position: W3(add(p, cOff[j])), load: l });
      });
    const ws = lerp(a.down, b.down, u);
    return {
      position: L3('pos'),
      velocity: mul(sub(pAt(t + 0.05, root), pAt(t - 0.05, root)), 10),
      forward: norm(mix3(a.fw, b.fw, u)),
      up: norm(mix3(a.up, b.up, u)),
      right: norm(mix3(a.rt, b.rt, u)),
      radius: lerp(19, 12, a.fold),
      phase: a.phase,
      grounded: lerp(a.grounded, b.grounded, u),
      wingbeat: a.q,
      flap: a.flap,
      fold: lerp(a.fold, b.fold, u),
      breath: a.breath,
      head: {
        position: L3('head'),
        forward: norm(mix3(a.hf, b.hf, u)),
        mouth: L3('mouth'),
        eyeL: L3('eL'),
        eyeR: L3('eR'),
      },
      contacts,
      downwash: {
        position: W3(mad(a.pos, a.up, -2)),
        direction: washDir(a),
        speed: 15 * ws,
        radius: 12,
        strength: clamp(ws),
      },
      wingtips: [W3(mix3(a.tips[0], b.tips[0], u)), W3(mix3(a.tips[1], b.tips[1], u))],
    };
  }
  function sample(t, out, ch) {
    const x = fr(t);
    let i = x | 0,
      u = x - i;
    if (u < 1e-6 || u > 1 - 1e-6) {
      if (u > 0.5) i++;
      const o = i * NB * 8;
      out.set(RQ.subarray(o, o + NB * 8), 0);
      if (out.length >= NX) {
        const e = i * NB * 12;
        out.set(SQ.subarray(e, e + NB * 12), NB * 8);
      }
      if (ch) {
        const c0 = i * NCH,
          lenC = Math.min(NCH, ch.length);
        for (let n = 0; n < lenC; n++) ch[n] = CH[c0 + n];
      }
      return out;
    }
    const o = i * NB * 8,
      o2 = o + NB * 8;
    for (let n = 0; n < NB * 8; n += 8) {
      const j = o + n,
        k = o2 + n;
      const a = RQ[j] + (RQ[k] - RQ[j]) * u,
        b = RQ[j + 1] + (RQ[k + 1] - RQ[j + 1]) * u,
        c = RQ[j + 2] + (RQ[k + 2] - RQ[j + 2]) * u,
        d = RQ[j + 3] + (RQ[k + 3] - RQ[j + 3]) * u;
      const l = 1 / Math.sqrt(a * a + b * b + c * c + d * d);
      out[n] = a * l;
      out[n + 1] = b * l;
      out[n + 2] = c * l;
      out[n + 3] = d * l;
      out[n + 4] = RQ[j + 4] + (RQ[k + 4] - RQ[j + 4]) * u;
      out[n + 5] = RQ[j + 5] + (RQ[k + 5] - RQ[j + 5]) * u;
      out[n + 6] = RQ[j + 6] + (RQ[k + 6] - RQ[j + 6]) * u;
    }
    if (out.length >= NX) {
      const e = i * NB * 12,
        e2 = e + NB * 12;
      for (let n = 0; n < NB * 12; n++) out[NB * 8 + n] = SQ[e + n] + (SQ[e2 + n] - SQ[e + n]) * u;
    }
    if (ch) {
      const c0 = i * NCH,
        c1 = c0 + NCH;
      for (let n = 0, e = Math.min(NCH, ch.length); n < e; n++) ch[n] = CH[c0 + n] + (CH[c1 + n] - CH[c0 + n]) * u;
    }
    return out;
  }
  const flapAt = (t) => meta[fr(t) | 0].flap;
  function padForces(t, out4) {
    const i = I(t);
    const l0 = loadOf(0, t)[0],
      l1 = loadOf(1, t)[0],
      l2 = loadOf(2, t)[0],
      l3 = loadOf(3, t)[0];
    const shift = lands
      ? lerp(0.12, 0.45, ss(tc[2], tc[3] + 0.6, t)) * (1 - 0.85 * ss(tr[2] - 0.6, tr[2] - 0.1, t)) * Math.max(l2, l3)
      : 0.5;
    const side_ = lands ? clamp(ROOT.r(T2S(t)) * 0.5, -0.4, 0.4) : 0;
    const w0 = l0 * (1 - shift) * (1 - side_),
      w1 = l1 * (1 - shift) * (1 + side_),
      w2 = l2 * shift * (1 - side_),
      w3 = l3 * shift * (1 + side_);
    const sup = clamp(l0 + l1 + l2 + l3, 0, 1),
      tot2 = w0 + w1 + w2 + w3 || 1;
    const gh = loc(grfFS[i], grfRS[i], 0),
      Wt = MASS * 9.81 * sup;
    const gx = -gh[0] * Wt,
      gy = -Math.max(0.2, grfS[i]) * Wt,
      gz = -gh[2] * Wt;
    const gLen = Math.sqrt(gx * gx + gy * gy + gz * gz);
    out4[0] = l0 > 0 ? gLen * (w0 / tot2) : -1;
    out4[1] = l1 > 0 ? gLen * (w1 / tot2) : -1;
    out4[2] = l2 > 0 ? gLen * (w2 / tot2) : -1;
    out4[3] = l3 > 0 ? gLen * (w3 / tot2) : -1;
  }
  const tmp = new Float32Array(NX);
  const localXf = (xf, bi, p) => {
    const j = bi * 8,
      r = qrot([xf[j], xf[j + 1], xf[j + 2], xf[j + 3]], pre(xf, bi, p));
    return [r[0] + xf[j + 4], r[1] + xf[j + 5], r[2] + xf[j + 6]];
  };
  function occluders(t) {
    sample(t, tmp);
    const H = (n) => W3(localXf(tmp, BI[n], BONES[BI[n]].head)),
      Tl = (n) => W3(localXf(tmp, BI[n], BONES[BI[n]].tail));
    const cap = (a, b, ra, rb) => ({ a, b, ra, rb });
    const capsules = [
      cap(H('pelvis'), H('chest'), 1.1, 1.5),
      cap(H('chest'), Tl('chest'), 1.5, 1.3),
      cap(H('neck1'), H('neck4'), 1.0, 0.75),
      cap(H('neck4'), H('head'), 0.75, 0.6),
      cap(H('head'), Tl('head'), 0.65, 0.3),
      cap(H('tail1'), H('tail5'), 0.95, 0.6),
      cap(H('tail5'), H('tail10'), 0.6, 0.3),
      cap(H('tail10'), Tl('tail14'), 0.3, 0.08),
    ];
    const sheets = [];
    const fold = meta[I(t)].fold;
    for (const { s } of side) {
      capsules.push(
        cap(H('thigh' + s), Tl('thigh' + s), 0.7, 0.4),
        cap(H('shin' + s), Tl('shin' + s), 0.4, 0.25),
        cap(H('humerus' + s), Tl('humerus' + s), 0.55, 0.38),
        cap(H('forearm' + s), Tl('forearm' + s), 0.38, 0.28),
      );
      sheets.push({
        points: [
          H('humerus' + s),
          H('forearm' + s),
          H('f1a' + s),
          H('f1c' + s),
          Tl('f1c' + s),
          Tl('f2c' + s),
          Tl('f3c' + s),
          Tl('f4c' + s),
          H('shin' + s),
          H('thigh' + s),
        ],
        opacity: lerp(0.6, 0.9, fold),
      });
    }
    return Object.assign(capsules, { capsules, sheets });
  }
  const planes = cpos.map((p, j) => ({ p, n: cnrm[j] }));
  const cOff = [0, 1, 2, 3].map(() => [0, 0, 0]);
  const footB = [0, 1].map((j) => {
    sample(S2T(3.0), tmp);
    const b = limbB[j] * 8;
    return qrot(qinv([tmp[b], tmp[b + 1], tmp[b + 2], tmp[b + 3]]), sub(cpos[j], [tmp[b + 4], tmp[b + 5], tmp[b + 6]]));
  });
  const tmp2 = new Float32Array(NX);
  let last2 = NaN;
  const tailPrev = (t, bi) => {
    if (last2 !== t) {
      sample(t - 0.05, tmp2);
      last2 = t;
    }
    return W3(localXf(tmp2, bi, BONES[bi].tail));
  };
  function contacts(t) {
    const i = I(t);
    sample(t, tmp);
    const out = [];
    const LD = CONTACTS.map((_, j) => loadOf(j, t)),
      load = LD.map((l) => l[0]);
    const shift = lands
      ? lerp(0.12, 0.45, ss(tc[2], tc[3] + 0.6, t)) *
        (1 - 0.85 * ss(tr[2] - 0.6, tr[2] - 0.1, t)) *
        Math.max(load[2], load[3])
      : 0.5;
    const wts = load.map((l, j) => l * (j < 2 ? 1 - shift : shift));
    const sup = clamp(load[0] + load[1] + load[2] + load[3], 0, 1);
    const side_ = lands ? clamp(ROOT.r(T2S(t)) * 0.5, -0.4, 0.4) : 0;
    for (let j = 0; j < 4; j++) wts[j] *= 1 + (j % 2 ? side_ : -side_);
    const tot2 = wts.reduce((a, b) => a + b, 0) || 1;
    const gh = loc(grfFS[i], grfRS[i], 0),
      Wt = MASS * 9.81 * sup;
    const G = [-gh[0] * Wt, -Math.max(0.2, grfS[i]) * Wt, -gh[2] * Wt];
    const foot = (Q, j) =>
      j < 2 ? localXf(Q, limbB[j], footB[j]) : mad(localXf(Q, limbB[j], BONES[limbB[j]].head), Y, -WRIST_H);
    if (last2 !== t) {
      sample(t - 0.05, tmp2);
      last2 = t;
    }
    CONTACTS.forEach(([id], j) => {
      const k = wts[j] / tot2,
        planted = load[j] > 0;
      const pos = add(planted ? LD[j][1] : foot(tmp, j), cOff[j]),
        v = planted ? [0, 0, 0] : mul(sub(foot(tmp, j), foot(tmp2, j)), 20);
      out.push({
        id,
        position: W3(pos),
        normal: cnrm[j],
        forward: cF[j],
        force: mul(G, k),
        load: clamp(load[j] * (0.35 + 1.6 * k * (-G[1] / (MASS * 9.81)))),
        planted,
        velocity: v,
      });
    });
    for (const bi of tail) {
      const c = localXf(tmp, bi, BONES[bi].tail),
        r = Math.max(BONES[bi].r[1], tailR[bi - tail[0]] / 0.85),
        g = gW(c[0], c[2]);
      if (c[1] - g < r + 0.25) {
        const vel = mul(sub(W3(c), tailPrev(t, bi)), 20);
        out.push({
          id: BONES[bi].name,
          position: W3([c[0], g, c[2]]),
          normal: Y,
          forward: F,
          force: [0, -3000 * r * r * 9.81 * 0.3 - 200, 0],
          load: 0.3,
          planted: true,
          radius: r,
          velocity: vel,
        });
      }
    }
    return out;
  }
  function poseAt(t) {
    const q = new Float32Array(NB * 4),
      tr_ = new Float32Array(NB * 3),
      joints = new Float32Array(NB * 6);
    sample(t, tmp);
    for (let n = 0; n < NB; n++) {
      q.set(tmp.subarray(n * 8, n * 8 + 4), n * 4);
      for (let k = 0; k < 3; k++) tr_[n * 3 + k] = tmp[n * 8 + 4 + k] + O[k];
      joints.set(W3(localXf(tmp, n, BONES[n].head)), n * 6);
      joints.set(W3(localXf(tmp, n, BONES[n].tail)), n * 6 + 3);
    }
    return { q, t: tr_, joints };
  }
  const contactShapes = CONTACTS.map(([id], j) => ({
    id,
    bone: BONES[limbB[j]].name,
    kind: j < 2 ? 'pad' : 'knuckle',
    halfLength: j < 2 ? 1.0 : 0.6,
    halfWidth: j < 2 ? 0.8 : 0.5,
    height: 0.5,
  }));
  const GN = lands ? 161 : 0,
    GS = 1.0,
    grid = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) grid[j * GN + i] = gW((i - 80) * GS, (j - 80) * GS);
  const gridG = (x, z) => {
    const fx = x / GS + 80,
      fz = z / GS + 80;
    if (!(fx >= 0 && fz >= 0 && fx < GN - 1 && fz < GN - 1)) return -1e5;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * GN + i;
    return lerp(lerp(grid[k], grid[k + 1], u), lerp(grid[k + GN], grid[k + GN + 1], u), v);
  };
  const forces = (t) => {
    const i = I(t),
      w = rowK(t),
      ay = w > 0 ? lerp(bodyAcc[1][i], Math.max(bodyAcc[1][i], -0.92 * G), w) : bodyAcc[1][i];
    return {
      com: W3(rAt(t)),
      force: [bodyAcc[0][i] * MASS, (ay + G) * MASS, bodyAcc[2][i] * MASS],
      source: airK[i] > 0.5 ? 'wings' : 'legs',
      wingLoad: [load[0][i], load[1][i]],
    };
  };
  return {
    forces,
    flapAt,
    padForces,
    restT: lands ? S2T(3.0) : 0,
    debug: { N, T, I, pitchC, flexC, bendC, rollC, heave, grfS, grfFS, bodyAcc },
    tailR,
    setMembraneLoad,
    planes,
    cOff,
    gridG,
    mass: MASS,
    contacts,
    pose: poseAt,
    contactShapes,
    state,
    events,
    occluders,
    sample,
    origin: O,
    TD,
    TO,
    lands,
    strokes,
    subject: (t) => {
      const x = fr(t),
        i = x | 0;
      return { position: W3(mix3(meta[i].pos, meta[i + 1].pos, x - i)), radius: lerp(19, 12, meta[i].fold) };
    },
    ground: gW,
  };
}
