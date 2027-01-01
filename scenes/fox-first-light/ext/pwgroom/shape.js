import { rng } from './assets.js';

const G = 9.81,
  D2R = Math.PI / 180;
export const KG = 3;

export const SPLASH = [
  [0.3, 0.23, -0.2, 1.3, 0.0, 1.0],
  [0.5, 0.19, -0.06, 1.2, 0.0, 0.9],
  [0.14, 0.23, -0.34, 1.0, 0.0, 1.0],
  [0.4, 0.24, -0.32, 0.9, 0.02, 0.9],
  [0.52, 0.13, 0.14, 0.9, 0.0, 0.9],
  [0.42, 0.11, 0.38, 0.7, 0.02, 0.8],
  [0.04, 0.21, -0.4, 0.6, 0.01, 1.0],
  [-0.52, 0.18, -0.36, 0.8, 0.02, 0.8],
];

export const FAN = [
  { f: 0, az: -6, h: 0.15, out: 0.5, w: 1.2, at: -0.06, dur: 0.1 },
  { f: 0, az: -24, h: 0.17, out: 0.44, w: 1.0, at: -0.04, dur: 0.1 },
  { f: 1, az: 14, h: 0.13, out: 0.46, w: 0.9, at: -0.05, dur: 0.1 },
  { f: 0, az: 0, h: 0.18, out: 0.36, w: 0.7, at: -0.01, dur: 0.09 },
  { f: 1, az: 32, h: 0.12, out: 0.38, w: 0.7, at: -0.02, dur: 0.09 },
  { f: 0, az: -45, h: 0.13, out: 0.36, w: 0.6, at: -0.03, dur: 0.09 },
];

export const HEAVE = [
  [-80, 0.16, 0.28, 1.0, 0.0],
  [80, 0.16, 0.28, 1.0, 0.03],
  [-130, 0.13, 0.26, 0.7, 0.05],
  [130, 0.13, 0.26, 0.7, 0.06],
];

export const AMOUNT = {
  reach: 1.0,
  tall: 1.0,
  spray: 1100,
  crumbs: 14,
  crumb: 0.8,
  cloud: 0.2,
  flakes: 6,
  fanSpray: 380,
  fanCrumbs: 5,
  fanCloud: 0.07,
  fanFlakes: 4,
  heaveSpray: 30,
  stepCloud: 0.044,
  stepSpray: 10,
  steps: 1,
};

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const plaw = (R, r0, r1, a = 2) => r0 * Math.pow(1 - R() * (1 - Math.pow(r1 / r0, -a)), -1 / a);
const mix = (a, b, t) => a + (b - a) * t;

function upFor(h, k) {
  let lo = 0,
    hi = 30;
  for (let i = 0; i < 22; i++) {
    const v = (lo + hi) / 2,
      y = v / k - (G / (k * k)) * Math.log(1 + (k * v) / G);
    if (y < h) lo = v;
    else hi = v;
  }
  return (lo + hi) / 2;
}
const tApex = (v, k) => Math.log(1 + (k * v) / G) / k;
function throwV(az, h, out, k) {
  const vy = upFor(Math.max(h, 0.02), k),
    ta = tApex(vy, k),
    vh = (out * k) / (1 - Math.exp(-k * ta));
  return [Math.cos(az) * vh, vy, Math.sin(az) * vh];
}

function makeCurl(R) {
  const M = [];
  for (const [len, amp] of [
    [0.9, 1.0],
    [0.55, 0.8],
    [0.32, 0.6],
    [0.2, 0.4],
  ])
    for (let i = 0; i < 3; i++) {
      const k = R.dir();
      let a = R.dir();
      const d = a[0] * k[0] + a[1] * k[1] + a[2] * k[2];
      a = [a[0] - d * k[0], a[1] - d * k[1], a[2] - d * k[2]];
      const l = Math.hypot(...a) || 1,
        f = 6.2832 / len;
      M.push([
        k[0] * f,
        k[1] * f,
        k[2] * f,
        (a[0] / l) * amp * 0.6,
        (a[1] / l) * amp * 0.6,
        (a[2] / l) * amp * 0.6,
        R() * 6.28,
        R.r(0.6, 1.6) * (0.6 / len) ** 0.6,
      ]);
    }
  return (x, y, z, t, o) => {
    let u = 0,
      v = 0,
      w = 0;
    for (let i = 0; i < M.length; i++) {
      const m = M[i],
        s = Math.sin(m[0] * x + m[1] * y + m[2] * z + m[6] + m[7] * t);
      u += m[3] * s;
      v += m[4] * s;
      w += m[5] * s;
    }
    o[0] = u;
    o[1] = v;
    o[2] = w;
    return o;
  };
}

export function author(S, opt = {}) {
  let R = rng(opt.seed || 7);
  const T = [],
    sc = opt.scale || 1,
    cnt = opt.count || 1,
    A = { ...AMOUNT, ...(opt.amount || {}) };
  const ground = S.ground,
    wind = S.wind,
    side = S.side || 1,
    curl = makeCurl(R),
    e3 = [0, 0, 0];
  const AZ = (a) => a * D2R * side;
  let own = 0;
  const add = (cls, ev, t, P, hz, a, b = [0, 0, 0, 0], kind = 0) => {
    if (P.length >= 9) T.push({ cls, ev, t, P, hz, a, b, kind, seed: R() * 1000, own });
  };
  const aside = (s, fn) => {
    const keep = R;
    R = rng((opt.seed || 7) + s);
    fn();
    R = keep;
  };
  const HZ = 40,
    DT = 1 / HZ;
  function fly(p, v, k, maxT = 1.4, wk = 0.25) {
    const P = [p[0], p[1], p[2]],
      tv = -G / k;
    for (let i = 1; i * DT <= maxT; i++) {
      const t = i * DT,
        e = (1 - Math.exp(-k * t)) / k;
      const x = p[0] + wind[0] * wk * (t - e) + v[0] * e,
        y = p[1] + tv * t + (v[1] - tv) * e,
        z = p[2] + wind[2] * wk * (t - e) + v[2] * e;
      const g = ground(x, z);
      if (y < g && t > 0.05) {
        while (P.length < 6) P.push(x, g, z);
        P.push(x, g - 0.01, z);
        break;
      }
      P.push(x, y, z);
    }
    return P;
  }
  const velAt = (v, k, t) => {
    const e = Math.exp(-k * t),
      tv = -G / k;
    return [v[0] * e, tv + (v[1] - tv) * e, v[2] * e];
  };
  const flakeR = () => plaw(R, 0.0022, 0.0065, 1.6);
  const knot = (ev, t, P, r, lag, spread, cover = 1, kind = 0, hz = HZ) =>
    add(0, ev, t, P, hz, [r, lag, spread, cover], [0, 0, 0, 0], kind);
  let FL = [0, 0];
  const puff = (ev, t, P, hz, area, r0, grow, decay, kind = 0, b = [0, 0, 0, 0.5]) =>
    add(
      1,
      ev,
      t,
      P,
      hz,
      [area, r0, grow, decay],
      [b[0], FL[0] > 0 ? FL[0] * (0.1 + 2.7 * R() * R()) : 0, FL[1], b[3]],
      kind,
    );
  const spray = (ev, t, p, v, k, life, share, spread, lag = 0.04, sv = 0.3, kind = 0) => {
    const g = ground(p[0] + v[0] * 0.1, p[2] + v[2] * 0.1);
    add(
      3,
      ev,
      t,
      [p[0], p[1], p[2], p[0], p[1], p[2], p[0], Math.min(g, p[1]) - 0.03, p[2]],
      2 / life,
      [v[0], v[1], v[2], k],
      [share, spread, lag, sv],
      kind,
    );
  };
  const jit = (v, s, j) => [v[0] * s + R.g(j), v[1] * s + R.g(j), v[2] * s + R.g(j)];
  const flakes = (ev, t, p, a, wid, h, out, n, o = {}) => {
    for (let i = 0, N = Math.floor(n * cnt + R()); i < N; i++) {
      const k = ev === 1 ? R.r(3.0, 5.0) : R.r(2.2, 3.6),
        aa = a + R.g(wid * D2R * 0.7),
        f = ev === 1 ? R.r(0.6, 1.0) : R.r(0.45, 1.1);
      knot(
        ev,
        t + R() * (o.dur ?? 0.06),
        fly(
          [p[0] + R.g(0.02), p[1] + 0.01, p[2] + R.g(0.02)],
          throwV(aa, h * f, out * R.r(0.6, 1.25), k),
          k,
          o.maxT || 0.9,
        ),
        flakeR() * (o.size ?? 1),
        0.05,
        o.spread ?? 0.06,
        o.cover ?? 1,
      );
    }
  };
  function cloud(ev, t, root, az, wid, h, out, area, o = {}) {
    if (area <= 0) return;
    const n = o.n || Math.max(8, Math.round(area * 260)),
      life = o.life || 1.0,
      k = o.k || 11,
      r0 = o.r0 || 0.045,
      grow = o.grow || 0.075;
    const knots = Array.from({ length: o.knots || 4 }, (_, i) => ({
      a: i === 0 ? R.r(-0.3, 0.3) : R.r(-1.1, 1.1),
      f: i === 0 ? (o.hold ?? 0.75) : R.r(0.8, 1.3),
      w: i === 0 ? (o.lead ?? 2.5) : R.r(0.3, 0.9),
      l: i === 0 ? 1.2 : R.r(0.65, 1.05),
      g: i === 0 ? 1.0 : 1.25,
    }));
    const bil = o.billow
      ? knots.map(() =>
          Array.from({ length: 3 }, (_, j) => ({
            st: [R.r(0.9, 1.05), R.r(0.6, 0.8), R.r(0.3, 0.5)][j],
            h: R.r(0.72, 1.08),
            w: R.r(0.7, 1.3),
          })),
        )
      : null;
    const spin = R.r(4, 6),
      vc = [out * 0.6, h * 0.6],
      vr = Math.max(0.06, h * 0.5);
    let tot = 0;
    const W = [];
    for (let i = 0; i < n; i++) {
      const K = knots[i % knots.length];
      const w = K.w * Math.exp(R.g(0.35));
      W.push(w);
      tot += w;
    }
    for (let i = 0; i < n; i++) {
      const K = knots[i % knots.length],
        a = az + (K.a + R.g(0.45)) * wid * D2R,
        f = Math.max(0.2, K.f + R.g(0.18));
      const ca = Math.cos(a),
        sa = Math.sin(a),
        p = root(a, R());
      let st = mix(0.25, 1.1, Math.pow(R(), 0.8)),
        hj = R.r(0.6, 1.1),
        bw = 1;
      if (bil) {
        const Q = bil[i % knots.length][((i / knots.length) | 0) % 3];
        st = Math.max(0.2, Q.st + R.g(0.13));
        hj = Q.h * 0.95 + R.g(0.08);
        bw = Q.w;
      }
      const D = out * f * st,
        H = h * (0.75 + 0.25 * Math.min(f, 1.05)) * (0.4 + 0.6 * st) * Math.min(1.12, hj);
      const lf = life * Math.min(K.l, ev === 4 ? 1.05 : 1.2) * R.r(0.85, 1.15),
        hz = ev === 4 ? 24 : 20,
        m = Math.ceil(lf * hz),
        P = [p[0], p[1], p[2]];
      const roll = (o.roll ?? 1) * R.r(0.6, 1.4),
        ph = R() * 6.28,
        rr = R.r(0.02, 0.05),
        kk = k * R.r(0.85, 1.15),
        sink = (o.sink ?? 0.1) * R.r(0.5, 1.5);
      let x = 0,
        y = 0,
        z = 0;
      const dt = 1 / hz;
      for (let j = 1; j <= m; j++) {
        const s = j * dt,
          e = 1 - Math.exp(-kk * s),
          on = ss(0.05, 0.5, s);
        curl(p[0] + ca * D * e, H * e, p[2] + sa * D * e, t + s, e3);
        const amp = (o.amp ?? 0.22) * on * (0.4 + 0.6 * Math.exp(-s));
        const creep = 0.1 * Math.exp(-s * 1.2) * f;
        x += (wind[0] * 0.25 + e3[0] * amp + ca * creep) * on * dt;
        y += (e3[1] * amp * 0.4 - sink) * on * dt;
        z += (wind[2] * 0.25 + e3[2] * amp + sa * creep) * on * dt;
        const an = ph + s * 5 * roll * Math.exp(-s * 1.5),
          q = rr * e;
        let along = D * e + Math.cos(an) * q,
          up = H * (1 - Math.exp(-kk * 1.3 * s)) + Math.sin(an) * q * 0.6;
        if (bil) {
          const turn = ((spin * (1 - Math.exp(-s * 2.2))) / 2.2) * ss(0, 0.12, s);
          const cx = vc[0] * e,
            cy = vc[1] * e,
            dx = along - cx,
            dy = up - cy,
            fall = Math.exp(-(dx * dx + dy * dy) / (vr * vr));
          const tn = -turn * fall,
            c_ = Math.cos(tn),
            s_ = Math.sin(tn);
          along = cx + dx * c_ - dy * s_;
          up = cy + dx * s_ + dy * c_;
        }
        const X = p[0] + ca * along + x,
          Z = p[2] + sa * along + z;
        P.push(X, Math.max(p[1] + up + y, ground(X, Z) + 0.03), Z);
      }
      puff(
        ev,
        t + R() * (o.dur ?? 0.05),
        P,
        hz,
        ((area * W[i]) / tot) * mix(1.25, 0.85, st) * bw,
        r0 * R.r(0.85, 1.25),
        grow * K.g * R.r(0.85, 1.2),
        (o.decay ?? 1.5) * (i % knots.length === 0 ? R.r(0.85, 1.0) : R.r(1.0, 1.3)),
        o.kind || 0,
      );
    }
  }
  const grains = (ev, t, p, az, wid, h, out, n, o = {}) => {
    const B = o.bead ? [0.15, 0.4, 0.65, 0.9].map((b) => b + R.g(0.07)) : null;
    for (let i = 0, N = Math.floor(n * cnt + R()); i < N; i++) {
      const u3 = R(),
        k = (u3 < 0.25 ? R.r(2.0, 2.8) : u3 < 0.65 ? R.r(3.2, 4.4) : R.r(5, 7)) * (o.k ?? 1);
      let f = Math.pow(R(), 0.9);
      if (o.bead && R() < 0.75) f = Math.min(1, Math.max(0, B[Math.floor(Math.pow(R(), 0.7) * B.length)] + R.g(0.06)));
      const aa = az + R.g(wid * D2R * 0.6);
      let hh = h * mix(o.lo ?? 0.4, 1.08, o.bead ? f * 0.9 + R() * 0.1 : f * 0.75 + R() * 0.25);
      if (o.stray && R() < o.stray) hh = h * R.r(1.3, 1.9);
      const oo =
        out *
        Math.min(0.95, 0.55 + 0.04 * k) *
        mix(o.near ?? 0.4, 1.05, o.bead ? f * 0.92 + R() * 0.08 : f * 0.8 + R() * 0.2);
      const v = throwV(aa, hh, oo, k),
        sp = Math.hypot(...v);
      const q = [p[0] + R.g(0.015), p[1] + 0.01, p[2] + R.g(0.015)],
        tt = t + Math.pow(R(), 1.3) * (o.dur ?? 0.1);
      const life = Math.min((o.life ?? 0.55) * R.r(0.8, 1.1), (o.until ?? 1e9) - tt);
      if (life < 0.12) continue;
      const share = (o.share ?? 0.8) * 0.55 * R.r(0.5, 1.4);
      if (R() < (o.pack ?? 0.4))
        spray(
          ev,
          tt,
          q,
          [v[0] * 0.82, v[1] * 0.9, v[2] * 0.82],
          k,
          life,
          share,
          sp * R.r(0.05, 0.11) * (o.wide ?? 1),
          R.r(0.02, 0.16),
          R.r(0.1, 0.25),
          4,
        );
      else
        spray(ev, tt, q, v, k, life, share, sp * R.r(0.03, 0.07) * (o.wide ?? 1), R.r(0.02, 0.06), R.r(0.15, 0.35), 0);
    }
  };
  const reachV = (az, h, out, k, T, vmax) => {
    const e = (1 - Math.exp(-k * T)) / k,
      tv = -G / k;
    let vh = out / e,
      vy = tv + (h - tv * T) / e;
    const s = Math.hypot(vh, vy);
    if (s > vmax) {
      const q = (vmax + (s - vmax) * 0.3) / s;
      vh *= q;
      vy = Math.max(vy * q, Math.min(vy, 1.2));
    }
    return [Math.cos(az) * vh, vy, Math.sin(az) * vh];
  };
  const strand = (t, p, az, h, out, n, o) => {
    const nb = 3 + Math.floor(R() * 2),
      B = Array.from({ length: nb }, (_, i) => ({
        f: mix(o.near, 1, (i + R.r(0.3, 0.9)) / nb),
        w: R.r(0.3, 1.5) * (0.5 + (1.2 * i) / nb),
        h: R.r(0.88, 1.1),
        a: R.g(0.04 * o.wide),
        d: R() * 0.03,
      }));
    const bw = B.reduce((s, b) => s + b.w, 0);
    for (let i = 0, N = Math.floor(n * cnt + R()); i < N; i++) {
      const u3 = R(),
        kk = (u3 < 0.3 ? R.r(1.4, 2.0) : u3 < 0.7 ? R.r(2.2, 3.0) : R.r(3.2, 4.2)) * o.k;
      let b = B[nb - 1],
        pick = R() * bw;
      for (const c of B) {
        pick -= c.w;
        if (pick <= 0) {
          b = c;
          break;
        }
      }
      const loose = R() < o.loose;
      const f = Math.max(0.15, loose ? mix(o.near * 0.7, 1.1, R()) : b.f + R.g(0.04));
      const aa = az + b.a + R.g((loose ? 0.16 : 0.05) * o.wide),
        hh = h * (o.flat + (1 - o.flat) * f) * b.h * (loose ? R.r(0.7, 1.15) : R.r(0.94, 1.06));
      const v = reachV(aa, hh, out * f, kk, o.T, o.vmax),
        sp = Math.hypot(...v);
      const q = [p[0] + R.g(0.015), p[1] + 0.01, p[2] + R.g(0.015)],
        tt = t + b.d * 0.5 + Math.pow(R(), 1.6) * o.dur;
      const life = Math.min(o.life * R.r(0.8, 1.1), o.until - tt);
      if (life < 0.12) continue;
      const share = 0.4 * R.r(0.5, 1.4);
      if (!loose && R() < 0.5)
        spray(1, tt, q, v, kk, life, share, sp * R.r(0.05, 0.1) * o.wide, R.r(0.03, 0.14), R.r(0.08, 0.2), 4);
      else
        spray(
          1,
          tt,
          q,
          v,
          kk,
          life,
          share,
          sp * R.r(0.03, 0.06) * o.wide * (loose ? 1.6 : 1),
          R.r(0.02, 0.06),
          R.r(0.12, 0.28),
          0,
        );
    }
  };
  const crumb = (ev, t, p, az, h, out, r, tb, until = 1e9) => {
    const k = R.r(2.4, 3.2),
      v = throwV(az, h, out * 0.7, k),
      P = fly(p, v, k, 0.8, 0.05),
      n = P.length / 3;
    if (n < 6) return;
    const stop = Math.max(3, Math.min(n - 2, Math.round(tb * HZ)));
    add(
      2,
      ev,
      t,
      P.slice(0, 3 * Math.min(n, stop + 3)),
      HZ,
      [r, 1.15, R.r(4, 10) * (R() < 0.5 ? -1 : 1), 8],
      [R.r(1.0, 1.6), 1, R(), 0],
    );
    const at = (m) => [P[3 * m], P[3 * m + 1], P[3 * m + 2]];
    const shed = (m, share, sp, lag) => {
      const tt = t + m * DT,
        life = Math.min(0.4, until - tt);
      if (life > 0.1)
        spray(ev, tt, at(m), jit(velAt(v, k, m * DT), 0.85, 0.1), 3.0, life, share * 0.7, sp, lag, 0.3, 1);
    };
    shed(Math.max(1, stop >> 1), 0.3, 0.25, 0.05);
    if (stop < n - 2) shed(Math.max(1, stop - 1), 0.9, 0.45, 0.05);
  };
  const back = Math.PI;
  const order = (S.feet[0][2] - S.feet[1][2]) * side <= 0 ? [0, 1] : [1, 0];
  const fanW = FAN.reduce((s, F) => s + F.w, 0),
    fanEnd = S.launch + 0.38;
  aside(100, () =>
    FAN.forEach((F) => {
      const f = S.feet[order[F.f]],
        a = back - AZ(F.az),
        t = S.launch + F.at - 0.04,
        w = F.w / fanW;
      const root = () => {
        const x = f[0] - R.r(0.0, 0.05),
          z = f[2] + R.g(0.02);
        return [x, ground(x, z) + 0.02, z];
      };
      cloud(0, t, root, a, 26, F.h * sc * 0.8, F.out * sc, A.fanCloud * w, {
        life: 0.33,
        k: 11,
        grow: 0.065,
        r0: 0.03,
        dur: F.dur,
        knots: 3,
        lead: 1.6,
        hold: 0.8,
        n: 8,
        decay: 1.4,
      });
      grains(0, t, root(), a, 18, F.h * sc, F.out * sc, A.fanSpray * w, {
        dur: F.dur + 0.02,
        life: 0.4,
        wide: 1.6,
        share: 1.0,
        until: fanEnd,
        k: 1.0,
        stray: 0.05,
        pack: 0.2,
      });
      flakes(0, t, root(), a, 14, F.h * sc, F.out * sc * 0.8, A.fanFlakes * w, { dur: F.dur, maxT: 0.35, size: 0.5 });
      for (let i = 0, N = Math.floor(A.fanCrumbs * w * cnt + R()); i < N; i++)
        crumb(
          0,
          t + R() * F.dur,
          root(),
          a + R.g(0.2),
          F.h * R.r(0.6, 1),
          F.out * R.r(0.6, 1),
          plaw(R, 0.004, 0.008),
          R.r(0.1, 0.2),
          fanEnd,
        );
    }),
  );
  const t0i = S.impact - Math.min(S.early ?? 0.02, 0.02),
    bs = sc * A.reach,
    end = S.impact + 0.56 * (opt.hang || 1);
  const CK = opt.cores ? [1.5, 1.5, 1.3, 0.35, 1.1, 0.5, 0.4, 0.8] : null;
  const SPL = CK ? SPLASH.map((q, i) => [q[0], q[1], q[2], q[3] * (CK[i] ?? 1), q[4], q[5] * 0.7]) : SPLASH;
  const sw = SPL.reduce((s, q) => s + q[3], 0);
  SPL.forEach(([x, y, z, w0, at, wide], i) =>
    aside(500 + i, () => {
      const H = [x * bs, y * sc * A.tall, z * bs * side],
        w = w0 / sw,
        t = t0i + at,
        left = x < -0.3;
      const a0 = Math.atan2(H[2], H[0]);
      const root = (aa = a0, u = 0.5) => {
        const r = mix(0.1, 0.18, u),
          X = 0.03 + Math.cos(aa) * r,
          Z = Math.sin(aa) * r - (left ? 0.12 * side : 0);
        return [X, ground(X, Z) + 0.03, Z];
      };
      const r0 = root(),
        a = Math.atan2(H[2] - r0[2], H[0] - r0[0]),
        out = Math.max(0.1, Math.hypot(H[0] - r0[0], H[2] - r0[2]));
      const o = {
        dur: 0.1,
        life: 0.46,
        until: end,
        wide,
        near: CK ? 0.55 : 0.45,
        flat: 0.6,
        loose: CK ? 0.15 : 0.3,
        vmax: left ? 3.8 : 3.3,
        T: 0.2,
        k: 1.2,
      };
      strand(t, r0, a, H[1], out, A.spray * w * 0.65, o);
      strand(t + 0.02, root(a, R()), a + 0.25 * side, H[1] * 0.85, out * 0.82, A.spray * w * 0.35, {
        ...o,
        wide: wide * 1.2,
      });
      cloud(1, t + 0.01, root, a, 12, H[1] * 0.85, out * 1.2, A.cloud * w, {
        life: 0.42,
        k: 11,
        grow: 0.075,
        r0: 0.03,
        dur: 0.08,
        knots: 3,
        lead: 1.4,
        hold: 0.9,
        n: 10,
        decay: 1.3,
        kind: 3,
      });
      for (let j = 0, N = Math.floor(A.crumbs * w * cnt + R()); j < N; j++)
        crumb(
          1,
          t + R() * 0.08,
          root(a, R()),
          a + R.g(0.15),
          H[1] * R.r(0.6, 1.0),
          Math.min(out, 0.45) * R.r(0.7, 1.2),
          plaw(R, 0.005, 0.012) * A.crumb,
          R.r(0.12, 0.26),
          end,
        );
      flakes(1, t, root(), a, 12, H[1] * 0.9, Math.min(out, 0.45) * 0.8, A.flakes * w, {
        dur: 0.1,
        maxT: 0.4,
        size: 0.6,
        spread: 0.03,
      });
    }),
  );
  const hd = S.skullAt || S.headAt;
  if (hd)
    aside(300, () => {
      let te = S.clear;
      for (let t = S.clear - 0.4; t < S.clear + 0.5; t += 0.01) {
        const h = hd(t);
        if (h[1] > ground(h[0], h[2])) {
          te = t;
          break;
        }
      }
      const toEye = (t, b) => {
        const e = S.eyeAt ? S.eyeAt(t) : [0, 0, 5],
          ex = e[0] - b[0],
          ez = e[2] - b[2],
          l = Math.hypot(ex, ez) || 1;
        return [ex / l, ez / l];
      };
      const hw = HEAVE.reduce((s, q) => s + q[3], 0);
      for (const [az, h0, out, w0, at] of HEAVE) {
        const t = te + at,
          c = hd(t),
          b = S.bodyAt(t),
          a = Math.atan2(c[2] - b[2], c[0] - b[0]) + az * D2R;
        const E = toEye(t + 0.15, b),
          near = ss(0.1, 0.8, Math.cos(a) * E[0] + Math.sin(a) * E[1]);
        const X = c[0] + Math.cos(a) * 0.12,
          Z = c[2] + Math.sin(a) * 0.12;
        grains(
          3,
          t,
          [X, ground(X, Z) + 0.03, Z],
          a,
          24,
          h0 * sc * (1 - 0.4 * near),
          out * sc,
          (A.heaveSpray * w0 * (1 - 0.6 * near)) / hw,
          { dur: 0.12, life: 0.45, share: 0.6, wide: 1.4 },
        );
      }
    });
  const ks = A.steps * (opt.steps ?? 1);
  if (ks > 0)
    aside(700, () => {
      for (const st of S.steps || []) {
        const { a, b, p0, p1, hind, speed } = st;
        own = st.s0 ?? a;
        let fx = p1[0] - p0[0],
          fz = p1[2] - p0[2];
        const len = Math.hypot(fx, fz);
        if (len < 0.1) continue;
        fx /= len;
        fz /= len;
        const sx = -fz * st.out,
          sz = fx * st.out;
        const dirA = (f, s) => Math.atan2(fz * f + sz * s, fx * f + sx * s);
        const at = (t, f = 0, s = 0) => {
          const u = Math.min(1, Math.max(0, (t - a) / (b - a))),
            e = u * u * (3 - 2 * u);
          const x = mix(p0[0], p1[0], e) + fx * f + sx * s + R.g(0.015),
            z = mix(p0[2], p1[2], e) + fz * f + sz * s + R.g(0.015);
          return [x, ground(x, z) + 0.02, z];
        };
        const e = Math.min(1.2, Math.max(0.7, speed / 1.7));
        const amp = Math.min(1.5, Math.max(0.7, Math.exp(R.g(0.25))));
        let far = 1;
        if (S.frameAt) far = Math.min(1.7, Math.max(0.85, Math.pow(S.frameAt(a) / 4, 0.4)));
        let rear = 0;
        if (S.eyeAt) {
          const E = S.eyeAt(a),
            ex = E[0] - p0[0],
            ez = E[2] - p0[2],
            l = Math.hypot(ex, ez) || 1;
          rear = ss(0.5, 0.9, -(ex * fx + ez * fz) / l);
        }
        const stalk = a < S.launch,
          add_ = stalk ? 0.5 : 1,
          low = stalk ? 0.75 : 1;
        const m =
            A.stepCloud *
            ks *
            add_ *
            amp *
            (0.45 + 0.55 * e) *
            far *
            far *
            far *
            (st.exit ? 1.2 : 1) *
            (1 - 0.3 * rear),
          z = (0.6 + 0.4 * e) * far * (0.85 + 0.15 * amp);
        const o = {
          life: 0.36 * R.r(0.9, 1.05),
          n: 8,
          k: 10,
          r0: 0.03 * Math.max(1, far),
          grow: 0.085 * far,
          knots: 2,
          lead: 1.5,
          hold: 0.8,
          decay: 1.4,
          dur: 0.05,
          sink: 0.15,
          amp: 0.25,
        };
        const fo = { size: 0.3, maxT: 0.4, spread: 0.04 * far };
        const go = { dur: 0.06, life: 0.4, lo: 0.4, wide: 1.2, share: 1.0, pack: 0.3, stray: 0.06 };
        const ns_ = A.stepSpray * ks * e * add_,
          sd = 0.04 + 0.03 * rear;
        if (hind) {
          const d = dirA(-1 + 0.7 * rear, R.r(0.4, 0.8) + 1.2 * rear),
            h = Math.min(0.11, R.r(0.08, 0.11) * z) * low,
            out = R.r(0.15, 0.21) * z;
          cloud(4, a + 0.01, () => at(a, -0.03, sd), d, 28, h * 0.85, out, m, o);
          flakes(4, a + 0.01, at(a, -0.03, sd), d, 25, h, out, 0.8 * e * add_, fo);
          grains(4, a + 0.01, at(a, -0.03, sd), d, 24, h * 1.0, out * 0.9, ns_, go);
        } else {
          const t = mix(a, b, 0.15),
            d = dirA(0.8, R.r(0.7, 1.1)),
            h = Math.min(0.1, R.r(0.07, 0.1) * z) * low,
            out = R.r(0.14, 0.2) * z;
          cloud(4, t, () => at(t, 0.02, 0.04), d, 30, h * 0.85, out, m * 0.5, { ...o, n: 6 });
          flakes(4, t, at(t, 0.03, 0.02), d, 25, h, out, 0.4 * e * add_, fo);
          grains(4, t, at(t, 0.03, 0.04), d, 24, h * 1.0, out * 0.9, ns_ * 0.6, go);
          const d2 = dirA(0.5, 1);
          own = b;
          cloud(4, b - 0.02, () => at(b, 0.02, 0.04), d2, 50, 0.06 * z, 0.13 * z, m * 0.3, { ...o, n: 4, life: 0.32 });
        }
      }
    });
  const out = pack(T, S.t0);
  out.own = T.own;
  return out;
}

export const HS = 20;
export function pack(T, t0) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let total = 0;
  for (const q of T) total += q.P.length / 3;
  const N = T.length,
    hd = new Float32Array(Math.max(1, N) * HS),
    sm = new Uint32Array(Math.max(4, total)),
    start = new Float32Array(N);
  const ranges = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    maxLen = [0, 0, 0, 0];
  let n = 0,
    o = 0,
    end = 0;
  T.own = new Float32Array(N);
  for (const c of [1, 0, 2, 3]) {
    const L = T.filter((q) => q.cls === c).sort((a, b) => a.t - b.t);
    ranges[c] = [n, L.length];
    for (const q of L) {
      const P = q.P,
        m = P.length / 3,
        st = q.t - t0,
        len = (m - 1) / q.hz;
      const l = [1e9, 1e9, 1e9],
        h = [-1e9, -1e9, -1e9];
      for (let i = 0; i < P.length; i++) {
        const a = i % 3,
          v = P[i];
        if (v < l[a]) l[a] = v;
        if (v > h[a]) h[a] = v;
      }
      if (q.ev < 4)
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], l[a]);
          hi[a] = Math.max(hi[a], h[a]);
        }
      const ext = Math.max(h[0] - l[0], h[1] - l[1], h[2] - l[2], 0.05);
      hd.set([o, st, m, q.hz, ...q.a, c, q.ev, q.kind, q.seed, ...q.b, l[0], l[1], l[2], ext], HS * n);
      T.own[n] = q.own || 0;
      start[n++] = st;
      maxLen[c] = Math.max(maxLen[c], len);
      end = Math.max(end, st + len);
      for (let i = 0; i < m; i++, o++) {
        const x = Math.round(((P[3 * i] - l[0]) / ext) * 2047),
          y = Math.round(((P[3 * i + 1] - l[1]) / ext) * 1023),
          z = Math.round(((P[3 * i + 2] - l[2]) / ext) * 2047);
        sm[o] = (x | (y << 11) | (z << 21)) >>> 0;
      }
    }
  }
  if (lo[0] > hi[0]) {
    lo.fill(0);
    hi.fill(1);
  }
  return { N, total, hd, sm, start, ranges, maxLen, lo, ext: hi.map((v, i) => Math.max(v - lo[i], 0.1)), t0, end };
}
