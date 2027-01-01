import { BEND } from './bend.js';
import { leadingZ, trailingZ } from './shape.js';

const TAU = Math.PI * 2,
  DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const WING = {
  travel: 0.452,
  trail: 1.55,
  trailFall: 0.8,
  droop: 0.15,
  fall: 0.43,
  ride: 0.1,
  twist: 0.48,
  twistMax: 0.56,
  lag: 0.09,
  wave: 0.12,
  follow: 0.6,
  cup: 0.28,
  swing: 0.16,
  reach: 0.1,
  open: 0.5,
  banked: 1,
  shift: 0.18,
  high: 0.4,
  low: 0.38,
  calm: 0.25,
  firm: 0.5,
  lead: 0.12,
  inc: 0.36,
  late: 0.09,
  harm: 2,
  ...(globalThis.__WING || {}),
};

const RISE = [
  [0.0, [3, -7, -31, -56]],
  [0.3, [5, 5, -11, -52]],
  [0.6, [8, 14, 7, -25]],
  [0.9, [10, 20, 20, -11]],
  [1.2, [11, 23, 28, 10]],
  [1.9, [6, 22, 40, 46]],
];

const FALL = [
  [0.3, [-23, -21, 10, 35]],
  [0.5, [-22, -26, 4, 41]],
  [0.75, [-12, -30, -41, -4]],
];
const VIEW = [-9, -4, -3, 8];

const N = BEND.n,
  LEN = BEND.x1 - BEND.x0,
  DS = LEN / (N - 1);

const LIFT = new Float64Array(N),
  TRAIL = new Float64Array(N);
{
  const A = new Float64Array(N),
    B = new Float64Array(N);
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 1; i < N; i++) {
    const s = (i - 0.5) / (N - 1),
      f = 0.25 * TAU * Math.pow(s, 0.9),
      k = sm(0, 0.18, s) * (1 - 0.95 * sm(0.3, 0.92, s));
    LIFT[i] = LIFT[i - 1] + sm(0, 0.24, s) * (1 - 0.8 * sm(0.3, 1, s));
    A[i] = A[i - 1] + k * Math.cos(f);
    B[i] = B[i - 1] - k * Math.sin(f);
    a += A[i] * A[i];
    b += A[i] * B[i];
    c += B[i] * B[i];
  }
  const r = 0.5 * Math.atan2(2 * b, a - c),
    cr = Math.cos(r),
    sr = Math.sin(r);
  a = 0;
  b = 0;
  for (let i = 0; i < N; i++) {
    TRAIL[i] = cr * B[i] - sr * A[i];
    a += LIFT[i] * LIFT[i];
    b += LIFT[i] * TRAIL[i];
  }
  let mt = 0;
  for (let i = 0; i < N; i++) {
    TRAIL[i] -= (b / a) * LIFT[i];
    mt = Math.max(mt, Math.abs(TRAIL[i]));
  }
  const gl = 1 / LIFT[N - 1],
    gt = (0.5 * Math.sign(TRAIL[8])) / mt;
  for (let i = 0; i < N; i++) {
    LIFT[i] *= gl;
    TRAIL[i] *= gt;
  }
}

const TH = new Float64Array(N),
  PX = new Float64Array(N),
  PY = new Float64Array(N);
function line(w1, w2, th = TH, px = PX, py = PY) {
  px[0] = BEND.x0;
  py[0] = 0;
  th[0] = 0;
  for (let i = 1; i < N; i++) {
    th[i] = w1 * LIFT[i] + w2 * TRAIL[i];
    const m = 0.5 * (th[i] + th[i - 1]);
    px[i] = px[i - 1] + Math.cos(m) * DS;
    py[i] = py[i - 1] + Math.sin(m) * DS;
  }
}
const idx = (x) => clamp(Math.round((x - BEND.x0) / DS), 0, N - 1);
const Q = [0.45, 0.9, 1.35, 1.8].map(idx);
const quarters = (w1, w2) => {
  line(w1, w2);
  return [1, 2, 3].map((k) => Math.atan2(PY[Q[k]] - PY[Q[k - 1]], PX[Q[k]] - PX[Q[k - 1]]));
};

function fit(deg) {
  const r = deg.slice(1).map((v) => v * DEG);
  let a = r[1] * 1.4,
    b = 0;
  for (let it = 0; it < 12; it++) {
    const e = 0.01,
      f0 = quarters(a, b),
      fa = quarters(a + e, b),
      fb = quarters(a, b + e);
    let aa = 1e-4,
      ab = 0,
      bb = 1e-4,
      ga = 0,
      gb = 0;
    for (let k = 0; k < 3; k++) {
      const u = (fa[k] - f0[k]) / e,
        v = (fb[k] - f0[k]) / e,
        d = r[k] - f0[k];
      aa += u * u;
      ab += u * v;
      bb += v * v;
      ga += u * d;
      gb += v * d;
    }
    const det = aa * bb - ab * ab;
    a += (bb * ga - ab * gb) / det;
    b += (aa * gb - ab * ga) / det;
  }
  return [a, b];
}

const rise = RISE.map(([t, d]) => [t / 1.9, ...fit(d)]);
const top = rise[rise.length - 1],
  bot = rise[0];
const mid1 = 0.5 * (top[1] + bot[1]),
  mid2 = 0.5 * (top[2] + bot[2]);
export const KEYS = [];
{
  const F = WING.fall;
  KEYS.push([0, top[1], top[2]]);
  const seen = FALL.map(([u, d]) => [u, ...fit(d.map((v, k) => v - VIEW[k]))]);
  for (let k = 1; k < rise.length - 1; k++) {
    const [u, a, b] = rise[k];
    let A = 2 * mid1 - a,
      B = 2 * mid2 - b;
    for (const [v, sa, sb] of seen) {
      const w = 0.35 * Math.max(0, 1 - Math.abs(v - u) / 0.2);
      A += w * (sa - A);
      B += w * (sb - B);
    }
    KEYS.push([u * F, A, mid2 + 0.7 * (B - mid2)]);
  }
  for (let k = 0; k < rise.length - 1; k++) KEYS.push([F + rise[k][0] * (1 - F), rise[k][1], rise[k][2]]);
}

function loop(c) {
  const K = KEYS.length,
    H = WING.harm,
    S = 128,
    smp = new Float64Array(S);
  const key = (i) => {
    const j = ((i % K) + K) % K;
    return [KEYS[j][0] + Math.floor(i / K), KEYS[j][c]];
  };
  const tan = (i) => {
    const a = key(i - 1),
      b = key(i + 1);
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  for (let s = 0, i = 0; s < S; s++) {
    const p = s / S;
    while (key(i + 1)[0] <= p) i++;
    const [t0, v0] = key(i),
      [t1, v1] = key(i + 1),
      h = t1 - t0,
      u = (p - t0) / h,
      u2 = u * u,
      u3 = u2 * u;
    smp[s] =
      (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * tan(i) + (3 * u2 - 2 * u3) * v1 + (u3 - u2) * h * tan(i + 1);
  }
  const co = new Float64Array(2 * H + 1);
  for (let s = 0; s < S; s++) {
    co[0] += smp[s] / S;
    for (let k = 1; k <= H; k++) {
      co[2 * k - 1] += (2 * smp[s] * Math.cos((TAU * k * s) / S)) / S;
      co[2 * k] += (2 * smp[s] * Math.sin((TAU * k * s) / S)) / S;
    }
  }
  return co;
}
const ev = (co, p) => {
  let v = 0;
  for (let k = 1; 2 * k < co.length; k++)
    v += co[2 * k - 1] * Math.cos(TAU * k * p) + co[2 * k] * Math.sin(TAU * k * p);
  return v;
};
const C1 = loop(1),
  C2 = loop(2);

const tab = (f) => Float64Array.from({ length: N }, (_, i) => f(i / (N - 1), BEND.x0 + DS * i));
const smoothTab = (a, it) => {
  for (let k = 0; k < it; k++) {
    const c = a.slice();
    for (let i = 1; i < N - 1; i++) a[i] = 0.25 * c[i - 1] + 0.5 * c[i] + 0.25 * c[i + 1];
  }
  return a;
};
const chordAt = (x) => {
  const xx = Math.min(x, 1.7),
    a = leadingZ(xx),
    b = trailingZ(xx);
  return [a, a - b];
};

const SPAR = smoothTab(
  tab((s, x) => {
    const [a, c] = chordAt(x);
    return a - (0.45 - 0.15 * sm(0.2, 0.7, s)) * c;
  }),
  20,
);

const I75 = idx(1.35);
const pitchAt = (s) => sm(0, 0.7, s) * (1 - 0.3 * sm(0.6, 1.05, s));
const PITCH = tab((s) => pitchAt(s) / pitchAt(I75 / (N - 1)));
const incAt = (s) => sm(-0.1, 0.55, s) * (1 - 0.3 * sm(0.6, 1.05, s));
const INC = tab((s) => incAt(s) / incAt(I75 / (N - 1)));

const FLEX = smoothTab(
  tab(
    (s, x) =>
      (-0.5 / Math.max(0.16, SPAR[Math.round(s * (N - 1))] - trailingZ(Math.min(x, 1.7)))) *
      sm(0.05, 0.5, s) *
      (1 - 0.5 * sm(0.75, 1, s)),
  ),
  10,
);

const SWING = tab((s) => sm(0, 0.8, s));
const OPEN = tab((s, x) => WING.open * sm(1.2, 1.85, x));
const keep = (g) => 1 - 0.7 * (1 - Math.cos(g));
const KEEP = 1 - (1.6 * OPEN.reduce((a, g, i) => a + (i ? 1 - keep(g) : 0), 0)) / (N - 1);

let G1 = 1,
  P0 = 0,
  PH = 0;
const LOC = new Float64Array(N);
const w1 = (p) => G1 * ev(C1, p);

const falling = (e) => 0.5 * (e - Math.sqrt(e * e + 0.09)) + 0.15;
const w2 = (p) => {
  const e = WING.trail * (ev(C2, p) + WING.droop * C2[0]);
  return e - (1 - WING.trailFall) * falling(e);
};
{
  const S = 192;
  const scan = () => {
    let hi = -9,
      lo = 9,
      at = 0;
    for (let s = 0; s < S; s++) {
      line(WING.ride + w1(s / S), w2(s / S));
      const y = PY[N - 1];
      if (y > hi) {
        hi = y;
        at = s / S;
      }
      lo = Math.min(lo, y);
    }
    return [hi - lo, at];
  };
  for (let it = 0; it < 4; it++) {
    const [r] = scan();
    G1 *= (WING.travel * 3.6) / (r * KEEP);
  }
  P0 = scan()[1];
  let c = 0,
    q = 0;
  const cs = new Float64Array(N),
    qs = new Float64Array(N);
  for (let s = 0; s < S; s++) {
    line(w1(s / S + P0), w2(s / S + P0));
    const co = Math.cos((TAU * s) / S),
      si = Math.sin((TAU * s) / S);
    c += PY[I75] * co;
    q += PY[I75] * si;
    for (let i = 0; i < N; i++) {
      cs[i] += TH[i] * co;
      qs[i] += TH[i] * si;
    }
  }
  PH = Math.atan2(q, c) / TAU;
  const loc = (i) => Math.atan2(qs[Math.max(i, 6)], cs[Math.max(i, 6)]) / TAU;
  for (let i = 0; i < N; i++) LOC[i] = loc(i) - loc(I75) + (0.06 * (i - I75)) / (N - 1);
}

const warp = (u) => u + (0.5 - WING.fall) * 0.5 * (1 - Math.cos(TAU * u));
const pitchW = (u) => {
  const v = -Math.sin(TAU * warp(u)),
    q = v + 0.3 * (v - v * v * v);
  return (q < 0 ? 0.95 : 0.85) * q;
};

export function pose(p, depth = 1, inner = 0, set = 0, out = [0, 0]) {
  let b = inner * WING.banked;
  const v = depth * w1(p + P0);
  const up = 0.5 * (v + Math.sqrt(v * v + 0.25)) - 0.25,
    dn = v - up;
  let e = w2(p + P0);
  if (b < 0) {
    b = -1.22 * Math.tanh(-1.36 * b);
    e += WING.firm * b * falling(e);
  }
  const lo = b > 0 ? WING.low : 0.2 * WING.low;
  out[0] = WING.ride + set + v + b * (WING.shift + WING.high * up - lo * dn);
  out[1] = depth * (1 - WING.calm * Math.abs(b)) * e;
  return out;
}
const TMP = [0, 0];

export function sparAt(p, depth, inner, set, x) {
  const o = pose(p, depth, inner, set, TMP);
  line(o[0], o[1]);
  const i = idx(x);
  return [PY[i], (TH[Math.min(N - 1, i + 3)] - TH[Math.max(0, i - 3)]) / (6 * DS)];
}

const bound = (a, m = WING.twistMax) => {
  const r = a / m;
  return a / Math.sqrt(Math.sqrt(1 + r * r * r * r));
};

export function writeWing(out, off, p, depth, inner, set, tw, sw) {
  const o = pose(p, depth, inner, set, TMP);
  line(o[0], o[1]);
  const bi = inner * WING.banked,
    b = Math.max(0, bi),
    u0 = p - PH - WING.lag - WING.late * (bi > 0 ? bi : bi / 3),
    k1 = tw * Math.min(1.08, depth);
  const inc = WING.inc * b * tw * (0.5 + 0.5 * Math.cos(TAU * (p - PH - 0.12))) ** 2;
  const sw0 = WING.reach + sw + WING.lead * Math.max(0, -bi),
    swA = WING.swing * depth;
  let x = BEND.x0,
    y = 0,
    z = 0,
    k = off;
  for (let i = 0; i < N; i++) {
    const th = TH[i],
      c = Math.cos(th),
      s = Math.sin(th);
    if (i) {
      const swing = sw0 + swA * Math.cos(TAU * (p + 0.04 - (0.15 * (i - 0.5)) / (N - 1)));
      const m = 0.5 * (th + TH[i - 1]),
        g = swing * 0.5 * (SWING[i] + SWING[i - 1]) + 0.5 * (OPEN[i] + OPEN[i - 1]),
        cg = keep(g) * DS;
      x += Math.cos(m) * cg;
      y += Math.sin(m) * cg;
      z += Math.sin(g) * DS;
    }
    const u = u0 - LOC[i],
      q = k1 * pitchW(u),
      qf = 0.8 * q;
    const pw = bound(WING.twist * qf * PITCH[i] + inc * INC[i]);
    let rear =
      WING.twist * ((1 + WING.follow) * k1 * pitchW(u - WING.wave) - qf) +
      WING.cup * k1 * Math.cos(TAU * warp(u - 0.13));
    const all = pw + 0.5 * rear;
    rear -= 2 * (all - bound(all, 1.07 * WING.twistMax));
    out[k++] = x;
    out[k++] = y;
    out[k++] = c;
    out[k++] = s;
    out[k++] = Math.tan(pw);
    out[k++] = z;
    out[k++] = SPAR[i];
    out[k++] = rear * FLEX[i];
  }
}
