export const FORM = {
  torso: 0.18,
  root: 0.1,
  wide: 0.45,
  aft: 0.25,
  nose: 0.6,
  under: 0.6,
  chamber: 0.14,
  abdomen: 0.2,
  flank: 0.1,
  mouth: 0.023,
  mouthW: 1.02,
  arch: 0.006,
  mouthY: -0.022,
  mouthDepth: 0.06,
  jaw: 0.004,
  jawBack: 0.022,
  face: 0.6,
  tail: 0.58,
  tailGain: 0.8,
  droop: 0.3,
  wave: 0.16,
  low: 0.5,
  level: 1.7,
  hue: 0.3,
  sun: 0.8,
};

export const MASS = {
  on: 1,
  round: 0.3,
  nose: 0.3,
  spar: 0.014,
  basket: 0.05,
  abdomen: 0.06,
  hollow: 0.012,
  groove: 0.006,
  cheek: 0.008,
  orbit: 0.005,
  back: 0.35,
};

export const WRAP = 0.07;
const sat = (v) => Math.min(1, Math.max(0, v));
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gs = (v, m, w) => {
  const e = (v - m) / w;
  return Math.exp(-e * e);
};
const mx = (a, b, t) => a + (b - a) * t;
const segd = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax,
    dy = by - ay,
    h = sat(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - dx * h, y - ay - dy * h);
};
const add = (b, h) => (h < 0 ? b * Math.exp(h / Math.max(b, 0.05)) : b + h * ss(0, 0.04, b));

const trunkHalf = (d) => mx(0.64, 0.36, ss(0.55, 1.5, d));
const OUT = [0, 0];

export function sculpt(ax, d, e, eb, C, top, bot) {
  const M = MASS;
  if (!M.on) {
    OUT[0] = top;
    OUT[1] = bot;
    return OUT;
  }
  const c = sat(e / C),
    on = ss(0.08, 0.4, d),
    q = ax / trunkHalf(d);
  const turn = Math.pow(sat(q / 1.1), 1.6) * (1 - ss(1.0, 1.8, q));
  const cut = M.round * turn * on;
  const nose = 1 + M.nose * ss(0.3, 0.6, ax) * (1 - 0.5 * ss(1.2, 1.75, ax)) * (1 - ss(0.03, 0.32, c));
  bot *= (1 - cut) * nose;
  top *= (1 - cut * M.back) * nose;
  const env = ss(0.0, 0.1, e) * ss(0.0, 0.18, eb);
  const sp =
    M.spar * Math.min(1.2, C / 0.8) * ss(0.35, 0.7, ax) * (1 - ss(1.2, 1.7, ax)) * gs(c, 0.2, 0.14) * ss(0, 0.05, c);
  top += sp * 0.7;
  bot += sp;
  if (ax < 1.2) {
    const ck = M.cheek * gs(ax, 0.38, 0.13) * gs(e, 0.16, 0.2) * ss(0, 0.1, e);
    const ob = M.orbit * gs(ax, 0.45, 0.08) * gs(e, 0.07, 0.09) * ss(0, 0.04, e);
    top += ck * 0.7 + ob;
    bot += ck + ob * 0.7;
    const gc = mx(0.27, 0.0, ss(0.45, 1.05, d));
    let v = M.basket * gs(ax, gc, 0.17) * gs(d, 0.55, 0.3);
    v += M.abdomen * gs(ax, 0, 0.21) * gs(d, 1.05, 0.26);
    v -= M.groove * gs(ax, 0, 0.06) * ss(0.2, 0.35, d) * (1 - ss(0.6, 0.8, d));
    v -= M.hollow * gs(segd(ax, d, 0.66, 0.68, 0.38, 1.22), 0, 0.13);
    v *= env * (1 - ss(0.9, 1.2, ax));
    bot = add(bot, v);
  }
  OUT[0] = top;
  OUT[1] = bot;
  return OUT;
}

const TAU = Math.PI * 2,
  A = new Float64Array(64),
  B = new Float64Array(64);

export function trailTail(U, o, n, len, phase, flapW, loopA, pitch, seed) {
  if (U[o + 3] === 1) return;
  const ds = len / (n - 1),
    ca = Math.cos(pitch),
    sa = Math.sin(pitch);
  for (let m = 0; m < n - 1; m++) {
    const i = o + m * 4,
      dx = U[i + 4] - U[i],
      y1 = U[i + 5] - U[i + 1],
      z1 = U[i + 6] - U[i + 2] - ds;
    const dy = ca * y1 + sa * z1,
      dz = -sa * y1 + ca * z1,
      back = Math.max(-dz, 0.3 * ds);
    A[m] = dx / back;
    B[m] = dy / back;
  }
  const sc = Math.hypot(U[0], U[1], U[2]) || 1,
    gx = -U[1] / sc,
    gy = -U[5] / sc;
  const lim = (v) => 0.9 * Math.tanh(v / 0.9);
  let x = 0,
    y = 0,
    z = 0;
  for (let m = 0; m < n; m++) {
    const i = o + m * 4;
    U[i] = x;
    U[i + 1] = ca * y - sa * z;
    U[i + 2] = sa * y + ca * z + m * ds;
    U[i + 3] = 0;
    const u = Math.min(1.15, (m + 0.5) / (n - 1) / FORM.tail);
    const q = Math.min(n - 2.001, (0.15 + 0.8 * u) * (n - 2)),
      k = Math.floor(q),
      w = q - k;
    const give = u * u * (1.9 - 0.6 * u),
      hold = Math.min(1, u * 2.5) * FORM.tailGain;
    const ph = TAU * (phase - 0.3 - 0.45 * u),
      slow = 5 * loopA + seed - 1.6 * u;
    const ax = lim(
      (A[k] + (A[k + 1] - A[k]) * w) * hold +
        give * (gx * FORM.droop * 2 + 0.3 * Math.sin(slow) + 0.12 + 0.5 * FORM.wave * flapW * Math.sin(ph + 1.2)),
    );
    const ay = lim(
      (B[k] + (B[k + 1] - B[k]) * w) * hold + give * (gy * FORM.droop * 2 + FORM.wave * flapW * Math.sin(ph)),
    );
    const l = ds / Math.hypot(ax, ay, 1);
    x += ax * l;
    y += ay * l;
    z -= l;
  }
}
