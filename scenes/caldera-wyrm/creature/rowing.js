export const BEAT = {
  keepIn: 1,
  keepOut: 2,
  inbound: [
    [1.55, 1.1, 1, 0.45],
    [1.85, 1.1, 0.25, 0.5],
    [1.95, 1.08, 0, 0.52],
    [1.9, 1.12, 0, 0.52],
    [2.0, 1.06, 0, 0.52],
    1.2,
    [2.0, 1.05, 0, 0.52],
    [2.0, 1.05, 0, 0.52],
  ],
  outbound: [
    [1.62, 1.1, 2, 0.46],
    [1.75, 1.1, 2, 0.5],
    [1.85, 1.1, 1.5, 0.52],
    [1.9, 1.1, 1, 0.52],
    1.2,
    [2.0, 1.05, 0, 0.52],
    [2.0, 1.05, 0, 0.52],
  ],
  windup: 0.7,
};
export function reschedule(strokes, TD, TO) {
  const inn = strokes.filter((s) => s.t0 < TD),
    out = strokes.filter((s) => s.t0 > TD);
  if (inn.length < 3 || out.length < 3) return strokes;
  const mk = (t0, [T, amp, kind, dn]) => ({ t0, T, amp, kind, dn, heavy: 1 });
  const keepI = inn.slice(-BEAT.keepIn),
    keepO = out.slice(0, BEAT.keepOut),
    A = [],
    B = [];
  let t = keepI[0].t0;
  for (const e of BEAT.inbound) {
    if (typeof e === 'number') t -= e;
    else {
      t -= e[0];
      A.unshift(mk(t, e));
    }
  }
  t = keepO[keepO.length - 1].t0 + keepO[keepO.length - 1].T;
  for (const e of BEAT.outbound) {
    if (typeof e === 'number') t += e;
    else {
      B.push(mk(t, e));
      t += e[0];
    }
  }
  return [...A, ...keepI, ...keepO, ...B];
}

export const ROW = {
  pulse: [0.0, 0.56],
  sharp: 1.4,
  lead: 0.12,
  gain: 0.9,
  refT: 1.6,
  react: 0.45,
  pitch: 1.05,
  flex: 1.0,
  follow: 0.45,
  stab: 0.25,
  neckUp: 0.06,
  tail: 0.06,
  tailLag: 0.12,
  bank: 0.85,
  bankOut: 1.0,
  top: 0.72,
  bot: 0.71,
  level: 0.3,
  levelOut: 0.25,
  hold: 0.6,
  retr: 0.8,
  crook: 0.1,
  lagT: 0.07,
  asym: 0.3,
  spread: 1.2,
  twist: 0.16,
  tw: 0.16,
  twLow: 0.14,
  sweep: 0.15,
  lean: -0.05,
  low: 0.03,
  bend: 0.9,
  glideE: 0.12,
  glideE1: 0.05,
  glideE2: -0.12,
  glideTw: 0.2,
  glideSw: 0.04,
  even: 0.55,
  apTw: 0.2,
  apE: 0.1,
  e1sw: 0.1,
  e1tw: 0.15,
};

const M = 128;

const CYCLE = (() => {
  const [a, b] = ROW.pulse,
    W = new Float64Array(M);
  let m = 0;
  for (let i = 0; i < M; i++) {
    const x = ((i + 0.5) / M - a) / (b - a);
    W[i] = x > 0 && x < 1 ? Math.sin(Math.PI * x) ** ROW.sharp : 0;
    m += W[i] / M;
  }
  const Y = new Float64Array(M);
  let v = 0,
    y = 0;
  for (let i = 0; i < M; i++) {
    Y[i] = y;
    v += (9.81 * (W[i] / m - 1)) / M;
    y += v / M;
  }
  let c = 0;
  for (let i = 0; i < M; i++) {
    Y[i] -= (y * i) / M;
    c += Y[i] / M;
  }
  return Y.map((q) => q - c);
})();

export function rowHeave(x, T) {
  const f = (x - Math.floor(x)) * M,
    i = f | 0,
    u = f - i;
  return (CYCLE[i % M] * (1 - u) + CYCLE[(i + 1) % M] * u) * ROW.refT * T * ROW.gain;
}

export const FIRST = { take: 2.3, pre: 0.25, at: 0.06, dur: 0.4, dv: 3.8, back: [1.2, 5.5], keep: 0.3 };
export function firstLift(n, i0, dt, load) {
  const { take, pre, at, dur, dv, back, keep } = FIRST;
  const pulse = (t, a, d, m) => {
    const x = (t - a) / d;
    return x > 0 && x < 1 ? ((2 * m) / d) * Math.sin(Math.PI * x) ** 2 : 0;
  };
  const Y = new Float64Array(n),
    W = new Float64Array(n);
  const b0 = back[0],
    h = (back[1] - b0) / 2,
    net = dv - take;
  const gain = -take * (b0 + h / 2 + pre / 2) + dv * (b0 + h / 2 - at - dur / 2),
    m = ((1 - keep) * gain) / h;
  const j0 = Math.max(0, i0 - Math.round(pre / dt));
  const spread = (a, d, amt) => {
    let s = 0;
    const w = (i) => {
      const x = ((i - i0) * dt - a) / d;
      return x > 0 && x < 1 ? Math.sin(Math.PI * x) * (0.05 + load[i]) : 0;
    };
    for (let i = i0; i < n; i++) s += w(i) * dt;
    if (s > 0) for (let i = i0; i < n; i++) W[i] += (amt * w(i)) / s;
  };
  spread(b0, h, -(net + m));
  spread(b0 + h, h, m);
  let v = 0,
    y = 0;
  for (let i = j0; i < n; i++) {
    const t = (i - i0 + 0.5) * dt,
      a = -pulse(t, -pre, pre, take) + pulse(t, at, dur, dv) + W[i];
    Y[i] = y;
    y += (v + 0.5 * a * dt) * dt;
    v += a * dt;
  }
  return Y;
}
