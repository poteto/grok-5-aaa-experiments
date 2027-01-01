import { bakeSchool, schoolOptions } from '../physics/core/schools.js';

const cl = (x, a, b) => (x < a ? a : x > b ? b : x);

const SIM = {
  flowCell: 3,
  floorCell: 0.75,
  cavityHeight: 0.12,
  lookahead: 1.3,
  irregularity: 1.8,
  densityContrast: 1.8,
  clumps: 1.8,
  closeBehind: 1.4,
  rimPack: 1.0,
  clearance: 0.45,
  mantaRadii: [0.54, 0.21, 0.36],
};

export const CROSS_CASTS = [
  {
    name: 'fusilier',
    cast: [0, 0.26, 0.02, 0.78],
    n: 130,
    dy: -0.1,
    cross: 70,
    shape: [1.3, 0.95, 0.95],
    opt: { sideways: 0.2, looseness: 0.6, flowGain: 0.5, cavityHeight: 0.22, clearance: 0.5 },
  },
  {
    name: 'yellowback',
    cast: [0, 0.26, 0.82, 0.99],
    n: 100,
    dy: 0,
    cross: 60,
    shape: [1.3, 0.95, 0.95],
    opt: { sideways: 0.2, looseness: 0.6, cavityWidth: 0.8, flash: 0.3, flowGain: 0.5, cavityHeight: 0.25 },
  },
  {
    name: 'fusilier',
    cast: [0, 0.25, 0.02, 0.78],
    n: 100,
    dy: -0.1,
    cross: 75,
    shape: [1.3, 0.95, 0.95],
    opt: { sideways: 0.2, looseness: 0.6, flowGain: 0.5, cavityHeight: 0.22, clearance: 0.5 },
  },
];
export const SHOAL_CASTS = [
  {
    name: 'fusilier',
    cast: [0, 0.26, 0.02, 0.78],
    n: 100,
    speed: 0.65,
    shape: [1.4, 0.85, 1.0],
    opt: { sideways: 0.3, looseness: 0.7 },
  },
  {
    name: 'yellowback',
    cast: [0, 0.26, 0.82, 0.99],
    n: 70,
    speed: 0.65,
    shape: [1.35, 0.85, 1.0],
    opt: { sideways: 0.3, looseness: 0.7 },
  },
  {
    name: 'jack',
    cast: [4, 0.38, 0.05, 0.95],
    n: 16,
    speed: 0.8,
    shape: [1.3, 0.8, 0.9],
    opt: { sideways: 0.3, looseness: 0.7, cavityHeight: 0.3 },
  },
];

export function simBodies(W, first = 0) {
  const order = W.bodies.map((o) => o.b);
  order.splice(order.indexOf(first), 1);
  order.unshift(first);
  const tab = [];
  for (let k = 0; k < W.NB; k++)
    tab.push(
      order.map((b) => {
        const m = W.at(b, k / W.BH);
        return { pos: m.p, fwd: m.f, up: m.u, vel: m.v, span: m.span };
      }),
    );
  return (t) => {
    const x = t * W.BH;
    if (x >= 0 && x <= W.NB - 1) return tab[Math.round(x)];
    const e = x < 0 ? t : t - (W.NB - 1) / W.BH,
      row = tab[x < 0 ? 0 : W.NB - 1];
    return row.map((b) => ({ ...b, pos: [b.pos[0] + b.vel[0] * e, b.pos[1] + b.vel[1] * e, b.pos[2] + b.vel[2] * e] }));
  };
}

export function oval(at, h, s, L, R, speed, t0, rise = 0) {
  const nx = -h[2] * s,
    nz = h[0] * s,
    arc = Math.PI * R,
    P = 4 * L + 2 * arc;
  const f = (t) => {
    let u = ((((t - t0) * speed + L) % P) + P) % P,
      a,
      b;
    if (u < 2 * L) {
      a = u - L;
      b = 0;
    } else if ((u -= 2 * L) < arc) {
      const th = u / R;
      a = L + R * Math.sin(th);
      b = R - R * Math.cos(th);
    } else if ((u -= arc) < 2 * L) {
      a = L - u;
      b = 2 * R;
    } else {
      u -= 2 * L;
      const th = u / R;
      a = -L - R * Math.sin(th);
      b = R + R * Math.cos(th);
    }
    return [at[0] + h[0] * a + nx * b, at[1] + rise * (b / (2 * R)), at[2] + h[2] * a + nz * b];
  };
  f.period = P / speed;
  return f;
}

export function settle(W, path, t0, most = 1.6, keep = 3.2) {
  let drop = most;
  for (let t = 0; t <= W.T; t += 1) {
    if (Math.abs(t - t0) < 5) continue;
    const p = path(t);
    drop = Math.min(drop, Math.max(0, p[1] - W.top(p[0], p[2]) - keep));
  }
  const f = (t) => {
    const p = path(t),
      u = Math.min(1, Math.max(0, (Math.abs(t - t0) - 2.5) / 6));
    p[1] -= drop * u * u * (3 - 2 * u);
    return p;
  };
  f.period = path.period;
  f.lift = path.lift;
  return f;
}

export function overReef(W, path, clear) {
  const M = 48,
    per = path.period,
    Y = new Float64Array(M),
    Q = [];
  for (let i = 0; i < M; i++) {
    const p = path((i / M) * per);
    Q.push(p);
    let top = W.top(p[0], p[2]);
    for (let k = 0; k < 6; k++)
      top = Math.max(top, W.top(p[0] + 1.2 * Math.cos(k * 1.047), p[2] + 1.2 * Math.sin(k * 1.047)));
    Y[i] = Math.max(0, top + clear - p[1]);
  }
  for (let i = 0; i < M; i++) Y[i] = Math.min(Y[i], 3);
  const step = Math.hypot(Q[1][0] - Q[0][0], Q[1][2] - Q[0][2]) * 0.25;
  for (let r = 0; r < 2 * M; r++) {
    const i = r % M,
      j = (i + 1) % M;
    Y[j] = Math.max(Y[j], Y[i] - step);
  }
  for (let r = 2 * M; r > 0; r--) {
    const i = r % M,
      j = (i + M - 1) % M;
    Y[j] = Math.max(Y[j], Y[i] - step);
  }
  const S = Y.map((_, i) => {
    let s = 0;
    for (let j = -3; j <= 3; j++) s += Y[(i + j + M) % M];
    return s / 7;
  });
  const f = (t) => {
    const p = path(t),
      x = ((((t / per) % 1) + 1) % 1) * M,
      i = Math.floor(x) % M,
      u = x - Math.floor(x);
    p[1] += S[i] + (S[(i + 1) % M] - S[i]) * u;
    return p;
  };
  f.period = per;
  f.lift = Math.max(...S);
  return f;
}

export function extentOf(C, n, L) {
  return schoolOptions({ count: n, length: L, looseness: C.opt.looseness }).extent.map((e, i) => e * C.shape[i]);
}

export function bakeShoal(W, C, { n, L, path, speed, seed, bias = 0, first = 0, hz = 8, focus }) {
  const body = simBodies(W, first);
  const flow = W.surge && W.surge.velAt ? (x, y, z, t, o) => W.surge.velAt(x, y, z, cl(t, 0, W.T), o) : undefined;
  let low = 1e9;
  for (let t = 0; t <= W.T; t += 1) low = Math.min(low, path(t)[1]);
  const cap = low - 1.0;
  return bakeSchool(
    {
      ...SIM,
      extent: extentOf(C, n, L),
      ...C.opt,
      sideBias: bias,
      count: n,
      length: L,
      path,
      speed,
      duration: W.T,
      loop: false,
      hz,
      seed,
      preroll: 4,
      ...(focus ? { focus } : {}),
      maxPitch: 0.26,
      maxPitchEscape: 0.42,
    },
    { body, floor: (x, z) => Math.min(cap, W.soft(x, z)), ceiling: W.sea - 1, flow },
  );
}
