//
//
//
import { launchTimes, expandLaunch } from './melt_launch.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a, fb = [0, 1, 0]) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fb;
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
//
const frame = (a, ref) => {
  const u = norm(add(ref, a, -dot(ref, a)), norm(cross(a, [0, 0, 1]), [1, 0, 0]));
  return [u, cross(a, u)];
};
const hsh = (s, i) => {
  let x = Math.imul(s ^ Math.imul(i, 0x9e3779b1), 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1;
};
const noise1 = (s, x) => {
  const i = Math.floor(x),
    f = x - i;
  return mix(hsh(s, i), hsh(s, i + 1), f * f * (3 - 2 * f));
};

const WIDTH = 0.47; //
const SPEED = 1.6; //
//
const LOOK = { iron: 0, flow: 0.7, bright: 0.7 };
const BRIGHT = { bright: 1 };
const styleKey = (o) => String(o.style?.melt ?? o.style).toLowerCase();
export const IRON_STYLES = Object.fromEntries(
  Object.entries(LOOK).map(([k, live]) => [
    k,
    {
      K: 1990,
      cool: 200,
      crustS: 0.2,
      crustC: 0.22,
      inst: 1.0,
      wob: 1.0,
      light: 1.05,
      hot: { heavy: 1, splash: 1, lobe: 0, spill: 1, reach: 40, jet: true, live, bright: BRIGHT[k] || 0 },
    },
  ]),
);
export const isIron = (s) => Object.hasOwn(LOOK, s);
const fl = (v) => (+v).toFixed(3);

//
const CLOSE = 0.7; //
const HOLD = 4; //
//
//
//
export function expandJet(d, opts) {
  const T = launchTimes(d),
    tc = T.contact;
  const flight = (tc - T.t0) / SPEED,
    t0 = tc - flight;
  const start = typeof opts.t0 === 'number' && isFinite(opts.t0) ? opts.t0 : null,
    stop = start != null && opts.duration > 0 ? start + +opts.duration : null;
  let end = T.end,
    close = Math.min(CLOSE, (end - tc) * 0.4),
    through = false;
  if (typeof d.jetEnd === 'number' && d.jetEnd > tc + 0.3) {
    end = d.jetEnd;
    close = Math.min(CLOSE, (end - tc) * 0.4);
  } else if (stop != null && stop > tc && stop - T.end < HOLD) {
    end = stop + flight + close;
    through = true;
  }
  //
  const seen = through ? Math.max(stop - tc, 0.5) : end - tc;
  const k = (T.end - tc) / seen,
    back = (t) => tc + (t - tc) * k;
  const flow = typeof d.flow === 'function' ? (t) => d.flow(back(t)) : undefined,
    fed = typeof d.fed === 'function' ? (t) => d.fed(back(t)) : undefined;
  //
  const own = expandLaunch(d)[1];
  const out = expandLaunch({
    ...d,
    t0,
    impact: tc,
    speed: T.speed * SPEED,
    feed: end - tc,
    flow,
    fed,
    slug: 0,
    pool: own ? { ...(typeof d.pool === 'object' ? d.pool : {}), radius: own.radius } : false,
  });
  if (out[1] && through) {
    out[1].pooled.fill = (t) => {
      const x = t - tc;
      if (x <= 0) return 0;
      const u = Math.pow(clamp(x / seen, 0, 1), 0.9);
      return (
        0.3 * ss(0, Math.min(0.35, seen), x) +
        0.7 * (fed ? 0.5 * u + 0.5 * Math.pow(clamp(fed(t), 0, 1), 0.8) : u) * ss(0, 0.2, x)
      );
    };
  }
  //
  const lead = start != null && start < t0 ? t0 - start : start != null ? 0.3 : 1.2;
  out[0].launch.jet = {
    bright: BRIGHT[styleKey(opts)] || 0,
    forge: !!d.forge,
    live: LOOK[String(opts.style?.melt ?? opts.style).toLowerCase()] || 0,
    tc,
    t0,
    end,
    flight,
    lead,
    close,
    R: T.R,
    seen,
    cut: through ? stop : end,
    basin: own ? makeBasin(d, T.R) : null,
  };
  if (out[0].launch.jet.bright && out[0].launch.jet.basin && !out[0].launch.jet.basin.open)
    drape(out[0].launch.jet.basin, d.basin, T.R);
  if (d.mouth != null && out[0].mouth == null) out[0].mouth = d.mouth;
  return out;
}

//
const warmed = (J, t) => {
  const u = clamp((t - (J.t0 - J.lead)) / J.lead, 0, 1);
  return 0.4 + 0.6 * u * u * (2 - u);
};

//
const valve = (J, e) => 1 - ss(J.end - J.flight - J.close, J.end - J.flight, e);

//
const setback = (M, t) => {
  const m = M.d.mouth;
  if (m == null) return 0;
  const v = +(typeof m === 'function' ? m(t) : m);
  return isFinite(v) ? clamp(v, -2 * M.R, 12 * M.R) : 0;
};

//
const ROOT = 0.9; //
//
function swellAt(sd, m) {
  const P = 3.4,
    k0 = Math.floor(m / P);
  let f = 0;
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const size = 0.75 + 0.25 * hsh(sd, k * 3),
      half = P * (0.55 + 0.12 * hsh(sd, k * 3 + 1));
    let x = m - (k + 0.5 + 0.18 * hsh(sd, k * 3 + 2)) * P;
    x /= x > 0 ? half * 0.9 : half * 1.15;
    const q = Math.max(1 - x * x, 0);
    f += size * q * q;
  }
  return Math.min(f, 1);
}
//
export function jet(M, S, t, full) {
  const J = M.d.launch.jet,
    R = M.R,
    a = M.a(t),
    b = M.b(t),
    dv = sub(b, a),
    Lm = Math.max(Math.hypot(...dv), 0.5 * R);
  const L = Lm / R,
    W = WIDTH;
  S.ax = norm(dv, [1, 0, 0]);
  [S.ux, S.uy] = frame(S.ax, M.ref);
  S.o = a;
  S.L = L;
  S.throat = 1;
  S.tempAt = () => S.T;
  const U = L / J.flight; //
  const back = setback(M, t) / R,
    root = -back - (J.live ? 1.6 : Math.max(ROOT, M.back));
  const E = L + (J.basin ? surfaceSink(J, t) + SINK : 0);
  //
  const from = Math.max(setback(M, J.t0) / R + 0.1, 0);
  const head = mix(-from, E, clamp((t - J.t0) / J.flight, 0, 1)) + Math.max(t - J.tc, 0) * U;
  const shut =
    (t - (J.end - J.flight)) * U -
    from * clamp(1 - (t - J.end + J.flight) / J.flight, 0, 1) -
    (J.end - J.flight > t ? 1e3 : 0);
  S.root = -back;
  const B9 = J.bright || 0;
  //
  S.xa = S.xLit = Math.max(root, shut);
  S.xb = Math.min(E, head);
  S.vis = t > J.t0 && S.xb - S.xa > 0.05 && shut < E ? 1 : 0;
  if (!full || S.vis <= 0) return S;
  const NS = S.prof.length / 12,
    pad = 0.15,
    x0 = S.xa - pad,
    x1 = S.xb + pad,
    dx = (x1 - x0) / (NS - 1);
  S.x0 = x0;
  S.x1 = x1;
  const P = S.prof,
    A = M._s || (M._s = new Float64Array(NS));
  const sd = M.sd & 0xffffff,
    n1 = (k, x) => noise1(sd + k * 7919, x);
  const since = t - J.tc,
    on = ss(0, 0.25, since),
    slam = since > 0 ? Math.exp(-since * 4) : 0;
  const flowAt = M.d.launch.flow,
    landed = 2 * ss(0, 0.1, head - E),
    arrivals = 0.5 * ss(-0.03, 0.06, since) + 8 * Math.max(since, 0) ** 1.5,
    amp = Math.min(S.inst, 1.5);
  let bnd = 0.1;
  const live = M.st.hot.live || 0;
  for (let i = 0; i < NS; i++) {
    const x = x0 + i * dx,
      xm = x + back,
      f = clamp(xm / (L + back), 0, 1),
      m = x - U * t,
      arrive = t + (L - x) / U;
    const v = valve(J, arrive - J.flight);
    //
    let r = W * (1.3 - 0.12 * ss(-0.6, 1.2, xm) - 0.38 * Math.pow(f, 0.7));
    if (live) r += 0.75 * Math.pow(1 - ss(-1.1, 1.0, xm), 2.2);
    const sw = swellAt(sd, m) * ss(0.3, Math.max(0.4 * L, 0.6), xm);
    if (live)
      r *= 0.97 + live * amp * (0.1 * (sw - 0.35) + (0.05 + 0.06 * f) * (n1(11, m / 1.4) + 0.5 * n1(12, m / 0.6)));
    else r *= 1 + amp * (0.08 + 0.22 * f) * (sw - 0.35);
    if (flowAt)
      r *= clamp(
        Math.pow(Math.max(flowAt(clamp(arrive, J.tc + 0.3 * flowAt.span, J.tc + 0.8 * flowAt.span)), 0.3), 0.2),
        0.92,
        1.1,
      );
    r *= Math.pow(v, 0.9) * mix(clamp(0.6 + 0.6 * n1(9, m / 0.35), 0.25, 1.1), 1, ss(0.1, 0.6, v));
    //
    const ahead = Math.max(head - x + (B9 ? arrivals : landed * (live ? 3 : 1)), 0),
      cap = (B9 ? 1.2 : live ? 1.3 : 1.1) * r;
    let tip = 0;
    if (B9) {
      tip = 1 - ss(0, 6.5, ahead);
      r *= 0.93 + 0.07 * n1(21, m / 2.2) * ss(0.05, 0.4, f);
      const bead = Math.sin(ahead * 3.1 + 0.6 * n1(22, m / 1.3));
      const draw = 1 - ss(0, 4.5, ahead);
      r *= (1 - 0.22 * draw * draw) * (1 + 0.16 * draw * bead + 0.12 * tip * n1(13, m / 0.8));
    } else if (live) {
      if (ahead < 6) {
        const u = 1 - ss(0, 6, ahead);
        r *= 1 + u * (0.1 - 0.1 * ss(0.3, 1, u)) + u * 0.06 * n1(13, m / 0.7);
      }
    } else if (ahead < 4) r *= 1 - 0.15 * (1 - ss(0, 4, ahead));
    if (ahead < cap) r *= Math.sqrt(1 - Math.pow(1 - ahead / cap, 2));
    //
    const y = Math.max(E - x - SINK + 0.03, 0);
    if (on > 0) r += on * v * (0.8 + 0.4 * slam) * Math.exp(-y / ((live ? 0.4 : 0.3) + 0.1 * slam));
    if (B9) r += on * v * (1.1 + 0.4 * slam) * Math.exp(-y / (0.55 + 0.15 * slam)) * (0.9 + 0.2 * n1(23, t * 2.5));
    r *= S.size;
    const s2 = x < S.xa || x > S.xb || r < 0.005 ? -0.02 - 0.5 * r * r : r * r;
    A[i] = s2;
    const k = i * 12,
      L2 = live ? live * (1 + 1 * (1 - ss(0, 5, ahead))) : 0,
      wl = live ? 1.6 : 2.5;
    const g = (0.03 + 0.04 * L2) * amp * ss(0.1, 0.8, f) + 0.12 * tip * amp,
      q = Math.min((0.03 + 0.1 * Math.min(L2, 1.6)) * amp * ss(0.05, 0.6, f) + 0.1 * tip, 0.4);
    P[k] = g * n1(3, m / wl);
    P[k + 1] = g * n1(4, m / wl);
    P[k + 4] = q * n1(5, m / (wl * 0.8));
    P[k + 5] = q * n1(6, m / (wl * 0.8));
    P[k + 8] = live ? q * n1(14, m / 1.2) : 0;
    P[k + 9] = live ? q * n1(15, m / 1.2) : 0;
    P[k + 6] = m;
    P[k + 7] = S.T;
    P[k + 10] = sw;
    P[k + 11] = v; //
    if (s2 > 0) bnd = Math.max(bnd, r * (live ? 1.3 : 1.1) + 0.1 + 0.2 * live);
  }
  for (let i = 0; i < NS; i++) {
    const i0 = Math.max(0, i - 1),
      i1 = Math.min(NS - 1, i + 1);
    P[i * 12 + 2] = A[i];
    P[i * 12 + 3] = (A[i1] - A[i0]) / ((i1 - i0) * dx);
  }
  S.bound = bnd;
  S.agit = S.inst;
  S.crust = 0;
  S.split = -1e9;
  S.E = E;
  return S;
}

//
//
//
//
//
const FILM = 0.1,
  SINK = 0.12;
function makeBasin(d, R) {
  const B = d.basin;
  if (B && B.depth > 0 && B.radius > 0 && isFinite(B.depth + B.radius))
    return {
      open: false,
      depth: B.depth / R,
      radius: B.radius / R,
      power: B.power > 0.5 && isFinite(B.power) ? +B.power : 2,
      lip: 1,
    };
  return { open: true, depth: -0.1, radius: 2.7, power: 2, lip: 0.5 };
}
//
const NP = 32;
function drape(W, B, R) {
  const src =
    Array.isArray(B.rise) && B.rise.length === NP && B.rise.every((v) => isFinite(v))
      ? B.rise.map((v) => clamp(v / R, 0, 1.5 * W.depth))
      : null;
  const raw = Array.from({ length: NP }, (_, j) =>
    src ? src[j] : rise(W, (j / (NP - 1)) * 1.1 * W.radius) + 0.1 * W.depth * ss(0, 6, j),
  );
  //
  W.env = Float32Array.from(raw, (v, j) =>
    Math.max(
      v,
      0.5 * (raw[Math.max(j - 1, 0)] + raw[Math.min(j + 1, NP - 1)]),
      (raw[Math.max(j - 2, 0)] + raw[Math.min(j + 2, NP - 1)]) / 2,
    ),
  );
}
function envAt(W, r) {
  const f = clamp(r / (1.1 * W.radius), 0, 1) * (NP - 1.001),
    i = f | 0;
  return mix(W.env[i], W.env[i + 1], f - i);
}
//
const rise = (W, r) => (W.open ? W.lip : W.depth) * Math.pow(Math.min(r / W.radius, 1), W.power);
//
function levelOf(J, x) {
  const W = J.basin,
    g = 0.4 * (1 - Math.exp(-x / 0.35)) + 0.6 * Math.pow(clamp(x / Math.max(J.seen, 0.3), 0, 1), 0.85);
  if (J.live && !W.open) {
    const q2 = 0.55 * (1 - Math.exp(-x / 0.3)) + 0.45 * Math.pow(clamp(x / Math.max(J.seen, 0.3), 0, 1), 0.85);
    return W.depth * (0.12 + 0.26 * q2 + 0.04 * Math.sin((Math.min(x, 1.2) / 1.2) * Math.PI));
  }
  return W.open ? 0.08 + 0.2 * g : W.depth * (0.12 + 0.33 * g);
}
//
const surfaceSink = (J, t) => J.basin.depth - levelOf(J, Math.max(t - J.tc, 0));
//
function edgeOf(J, x) {
  const W = J.basin,
    h = levelOf(J, x);
  if (W.open) return W.radius * (0.2 + 0.65 * (1 - Math.exp(-x / 0.25)) + 0.15 * ss(0.3, 2, x));
  if (W.env) {
    let r = 0.1;
    while (r < W.radius * 0.9 && envAt(W, r) < h - 0.06) r += W.radius / 200;
    return Math.max(r, 0.3);
  }
  return W.radius * Math.pow(h / W.depth, 1 / W.power);
}

//
function swayTable(M, J, D) {
  const dt = 1 / 60,
    N = Math.ceil(Math.min(J.cut - J.tc + 8, 30) / dt),
    T = new Float32Array(N * 3);
  const Z = [0, 0, 0],
    V = [0, 0, 0],
    w = 4.5,
    sd = M.sd & 0xffffff;
  let p0 = M.c(J.tc - dt),
    p1 = M.c(J.tc);
  const acc = [0, 0, 0],
    lo = [0, 0, 0];
  const side = M.ph[0];
  for (let i = 0; i < N; i++) {
    const x = i * dt,
      t = J.tc + x,
      p2 = M.c(t + dt),
      e = [0, 1, 2].map((c) => (p2[c] - 2 * p1[c] + p0[c]) / (dt * dt) / M.R);
    p0 = p1;
    p1 = p2;
    const j = [0, 1, 2].map((c) => {
      acc[c] += (clamp(dot(e, D[c]), -3, 3) - acc[c]) * 0.1;
      lo[c] += (acc[c] - lo[c]) * dt * 1.5;
      return clamp((acc[c] - 0.7 * lo[c]) * 4, -1.5, 1.5);
    });
    const hit = 2 * Math.exp(-x * 4),
      live = (0.25 + 0.75 * (1 - ss(J.cut, J.cut + 3, t))) * ss(0, 0.5, x);
    for (let c = 0; c < 3; c++) {
      const dir = c === 0 ? 1 : c === 1 ? Math.cos(side) : Math.sin(side);
      const F = hit * dir + (c ? j[0] * dir - j[c] * 1.5 : j[0]) + live * 2.2 * noise1(sd + 20 + c * 7919, x * 1.8);
      const wc = w * (1 - 0.15 * c);
      V[c] += (wc * wc * (F - Z[c]) - 2 * (J.bright ? 0.16 : J.live ? 0.22 : 0.35) * wc * V[c]) * dt;
      Z[c] += V[c] * dt;
      T[i * 3 + c] = Math.tanh(Z[c]);
    }
  }
  return { T, N, dt };
}

//
export function bath(M, S, t) {
  const J = M.d.launch.jet,
    W = J.basin,
    x = t - J.tc,
    k = J.R / M.R; //
  S.ax = norm(M.axis(t), [1, 0, 0]);
  [S.ux, S.uy] = frame(S.ax, M.ref);
  if (!M._sl) M._sl = swayTable(M, J, [S.ax, S.ux, S.uy]);
  const X = Math.max(x, 0),
    fill = clamp(M.pool.fill(t), 0, 1);
  const Z = M._sl,
    f = clamp(X / Z.dt, 0, Z.N - 1.001),
    i = f | 0,
    u = f - i;
  const sw = (q) => mix(Z.T[i * 3 + q], Z.T[i * 3 + 3 + q], u);
  const level = levelOf(J, X),
    edge = edgeOf(J, X);
  const feeding = 1 - ss(J.end - J.close, J.end + 0.2, t);
  const slam = ss(0, 0.1, X) * Math.exp(-X * 2.2);
  //
  const reach = W.open
    ? 0
    : W.radius * (M.st.hot.live ? 0.0 : 0.72) * (1 - Math.exp(-X / 0.22)) * (1 - ss(0.4, 1.2, X));
  const sheet = W.open ? 0 : FILM * (M.st.hot.live ? 0 : 1.4) * ss(0, 0.1, X) * (1 - ss(0.6, 1.3, X));
  //
  const front = 0.4 + 4.5 * (1 - Math.exp(-X / 0.8));
  const ringA = 0.3 * ss(0.02, 0.15, X) * (1 - ss(0.3, 0.9, X));
  const tilt = (J.live ? 0.07 : 0.05) * ss(0.2, 1, X) * Math.min(S.inst * M.pool.kick, 1.3);
  const seenR = W.open ? edge : Math.min(W.radius * 0.97, Math.max(edge, reach));
  //
  const outer = W.open ? edge : Math.min(W.radius, seenR * (J.live ? 1.45 : 1.3));
  //
  S.bath = {
    rad: seenR * k,
    depth: level * k,
    level,
    seen: seenR,
    outer,
    sheet,
    front,
    ringA,
    feeding,
    slam,
    sy:
      tilt * sw(1) +
      0.02 * slam +
      (J.live ? 0.06 * ss(0, 0.15, X) * Math.exp(-X * (J.bright ? 0.5 : 0.8)) * Math.sin(7 * X) : 0),
    /*                                                     */ sz:
      tilt * sw(2) +
      (J.live ? 0.04 * ss(0, 0.15, X) * Math.exp(-X * (J.bright ? 0.5 : 0.8)) * Math.sin(5.6 * X + 1) : 0),
    x: X,
    skin: ss(0.4, 1.5, X),
    k,
  };
  M.Q = { fill, ring: slam + 0.4 * feeding, size: 1 };
  let lay = 0;
  if (W.env) {
    //
    const B = S.bath,
      g = 1 - ss(0.2, 1.1, X);
    B.seen = Math.min(W.radius * 0.9, (seenR + 0.05 + 0.45 * g * ss(0, 0.3, X)) * mix(0.4, 1, ss(0, 0.2, X)));
    B.seen = mix(Math.min(B.seen, 0.15), B.seen, ss(0, 0.1, X));
    B.outer = B.seen * 1.15 + 0.4;
    lay = Math.max(level, envAt(W, B.outer)) + 1.1;
    B.rad = B.seen * k;
    B.skin = ss(J.end, J.end + 25, t);
  }
  S.vis = x > 0 ? ss(0, 0.04, x) : 0;
  S.A = level * k;
  S.B = seenR * k;
  S.stretch = S.A / S.B;
  S.size = Math.max(0.05, Math.cbrt(fill));
  S.bendY = S.bendZ = 0;
  S.lobe = 0;
  S.lobeT = 0;
  S.o = add(M.c(t), S.ax, W.depth * J.R);
  const lim = W.open ? outer * 1.12 : S.bath.outer;
  S.x0 =
    -(
      Math.max(level + (W.open ? rise(W, lim) : 0), sheet > 0.001 ? rise(W, seenR * 1.25) + sheet : 0) +
      ringA +
      4 * tilt +
      0.3 +
      0.35 * (M.st.hot.live || 0)
    ) * k;
  S.x1 = (W.open ? 0.4 : 0.6) * k;
  S.bound = (lim + 0.1) * k;
  if (lay) {
    S.x0 = Math.min(S.x0, -lay * k);
    S.x1 = 0.8 * k;
  }
  S.Tb = S.T;
  S.crust = 0;
  S.strain = 1;
  S.agit = 1;
  S.rot = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  return S;
}

//
export const jetted = (M) => !!(M.st.hot?.jet && M.d.launch?.jet);

//
export function packJet(M, S, data, o) {
  if (!jetted(M)) {
    if (M.kind === 'stream') data.fill(0, o + 28, o + 36);
    return;
  }
  const J = M.d.launch.jet;
  if (M.kind === 'stream') {
    data.set(
      [
        WIDTH,
        J.basin ? S.E + 2 * (1 - ss(0, 0.15, S.t - J.tc)) : 1e4,
        ((S.L / J.flight) * S.t) % 20,
        S.root,
        0,
        0,
        0,
        1,
      ],
      o + 28,
    );
    return;
  }
  const B = S.bath,
    W = J.basin;
  data.set([B.seen, B.level, B.front, B.ringA], o + 28);
  data.set([W.open ? W.lip : W.depth, B.outer, B.skin], o + 32);
  data.set([B.sy, B.sz, B.feeding, B.slam], o + 36);
  data.set([B.x, B.k, M.ph[1], W.radius], o + 40);
  data.set([W.power, B.sheet, W.open ? 1 : 0, -1], o + 44);
  if (W.env) data.set(W.env, o + 64);
}

//
//
//
export function jetLights(models, t, mk, KS, evaluate) {
  const out = [];
  for (const M of models) {
    if (!jetted(M) || M.kind !== 'stream') continue;
    const J = M.d.launch.jet,
      R = M.R,
      S = evaluate(M, t, false);
    if (!(S.I > 0.002) || !(M.lightGain > 0) || t < J.t0 - J.lead) continue;
    const a = M.a(t),
      b = M.b(t),
      dv = sub(b, a),
      L = Math.hypot(...dv),
      ax = norm(dv);
    const area = 2 * R * L; //
    const U = L / J.flight,
      ex = Math.min(S.I, 4) * M.lightGain;
    const warm = warmed(J, t);
    const grown = ss(J.tc - 0.1, J.tc + 0.7, t),
      after = 1 - 0.35 * ss(J.cut - 2.0, J.cut + 0.5, t);
    const run = clamp((t - J.t0) / J.flight, 0, 1);
    const pre = 0.22 * Math.pow(warm, 1.3),
      level = (pre + (M.st.hot.live ? 0.6 : 0.2) * run) * (1 - grown) + 2.7 * grown * after;
    //
    const near = -0.7 * setback(M, t);
    const s1 = Math.min(Math.max((t - J.t0) * U, 0.8 * R + near), L - 0.6 * R);
    const s0 = mix(near + 0.2 * R, Math.max(0.2 * R, L - 3 * R), ss(J.tc + 0.2, Math.max(J.cut - 0.3, J.tc + 0.5), t));
    const p0 = add(a, ax, Math.min(s0, s1 - 0.3 * R)),
      p1 = add(a, ax, s1);
    //
    const rad = mix(2.2 * R, 2.6 * R, grown);
    const l = mk(`${M.id}:l0`, p0, p1, S.T - 80, area * level * (J.bright ? 1 - 0.5 * grown : 1), KS, rad, ex);
    if (l && J.bright) l.color = [l.color[0] * 1.2, l.color[1], l.color[2] * 0.4];
    if (l) out.push(l);
  }
  return out;
}

//
export const jetAlive = (sp, t) => {
  const J = sp.S.d.launch.jet;
  return t >= J.t0 - J.lead && t < J.end + 1.2;
};
export function packJetImpact(sp, F, out, o, evaluate) {
  const { S, P } = sp,
    t = F.t,
    E = S.d.launch.jet,
    R = S.R;
  const st = evaluate(S, t, false);
  const hp = P ? -surfaceSink(E, t) : 0; //
  const mouth = warmed(E, t) * (1 - ss(E.end - E.flight - 0.6, E.end - E.flight, t));
  out.set(
    [
      ...sub(P ? P.c(t) : S.b(t), F.cam),
      R,
      ...sp.N,
      clamp(t - E.tc, -10, 1e4),
      ...sp.u,
      E.end - E.tc,
      ...sp.v,
      sp.seed,
      0,
      hp,
      0,
      Math.min(st.I, 3),
      st.T,
      sp.amt * st.pres,
      0,
      0,
      0,
      1,
      1,
      0,
      -st.root,
      E.close,
      E.flight,
      WIDTH,
      ...sub(st.o, F.cam),
      st.L + Math.max(-hp, 0),
      ...st.ax,
      st.L / E.flight,
      ...st.ux,
      clamp(t - E.t0, -10, 1e4),
      ...st.uy,
      mouth,
    ],
    o,
  );
  return st.pres > 0.01;
}

//
//
//
const GLOW = /* wgsl */ `
fn iron(h: f32) -> vec3f {
  let k = clamp(h, -1.0, 2.0);
  let e = 0.5 * exp2(min(k, 1.0) * select(6.0, 4.6, k > 0.0) + max(k - 1.0, 0.0) * 2.0);
  let w = saturate((k + 0.4) / 1.5);
  if (BRIGHT > 0.0) {
    //                                                                   
    let v = saturate((k + 0.3) / 1.7); let v2 = v * v;
    return 1.25 * e * vec3f(1.0, 0.12 + 0.28 * v + 0.1 * v2, (0.004 + 0.13 * v2 * v2) * (0.3 + 0.7 * v));
  }
  return e * vec3f(1.0, 0.08 + 0.14 * w + 0.2 * w * w * w, 0.002 + 0.03 * pow(w, 6.0));
}
//                                            
fn held() -> f32 { return g.sun.w * select(1.0, g.up.w, g.up.w > 0.0); }
fn done(e: vec3f, n: vec3f) -> Shaded {
  var o: Shaded; o.emit = e; o.refl = vec3f(0.0); o.n = n; o.rough = 0.8; o.alb = vec3f(0.02); o.metal = 1.0; return o;
}
const CORE = 1.4;
`;

const glowOf = (name) => `const BRIGHT = ${fl(BRIGHT[name] || 0)};\n` + GLOW;
export const ironLook = (name) =>
  glowOf(name) +
  `const LIVE = ${fl(LOOK[name])};
` +
  /* wgsl */ `
fn bodyFlow(c: vec3f, m: vec3f, o: vec3f) {}
//                         
var<private> j_kind: f32;      //                         
var<private> j_p: vec3f;
var<private> j_f: vec3f;       // facing of the carrier surface, join to the other body, swell
var<private> j_b: vec4f; var<private> j_c: vec4f; var<private> j_d: vec4f;

//                                                    
fn skin(q: vec2f, z: f32, l: f32) -> vec2f {
  let a = sn(vec3f(q * 0.9, z), l);
  let w = vec3f(q + a.xy * 0.02, z + 0.37);
  let c1 = sn(w * 2.2, l + 1.1);
  let f = sn(w * 4.3 + 0.2, l + 2.1);
  return vec2f(c1.y * 0.6 + c1.a * 0.8 + f.a * 0.7 + f.x * 0.5, a.x);
}
//                                                                                                        
fn shadeBright(s: SurfIn) -> f32 {
  if (j_kind == 1.0) {
    let q = vec3f(s.q.x * 0.2, s.q.yz * 0.7); let l = lodOf(s.fp, 0.5);
    let turb = sn(q, l).x * 0.7 + sn(q * vec3f(2.0, 2.4, 2.4) + 0.37, l + 1.2).y * 0.4;
    let tex = 0.22;
    let h = mix(1.0, 1.6 + 0.15 * (s.crust - 0.4) + tex * turb, smoothstep(0.0, 0.6, j_f.x + 0.08 * turb)) - 0.3 * (1.0 - s.strain);
    return mix(h, mix(1.3, 1.5, smoothstep(0.4, 0.95, j_f.z)) + 0.5 * tex * turb, j_f.y);
  }
  let feeding = j_b.z; let x = j_c.x; let fp = s.fp / j_c.y;
  let r = length(j_p.yz); let dir = j_p.yz / max(r, 1e-3);
  let u = r / max(j_d.y, 0.2); let swell = clamp(j_f.z, -1.0, 1.0);
  //                                                                                            
  let sc = 0.2; let l = lodOf(fp, sc); let ck = x * 0.5;
  let p0 = fract(ck); let w0 = 1.0 - abs(2.0 * p0 - 1.0); let w1 = 1.0 - w0;
  let adv = j_p.yz * (0.08 + 0.3 * feeding) * sc;
  let a = sn(vec3f(j_p.yz * sc - adv * p0, fract(floor(ck) * 0.371)), l) * w0 + sn(vec3f(j_p.yz * sc - adv * fract(ck + 0.5), fract(floor(ck + 0.5) * 0.613) + 0.5), l) * w1;
  let n = a * inverseSqrt(w0 * w0 + w1 * w1);
  let drift = sn(vec3f(j_p.yz * 0.3 + vec2f(x * 0.03, 0.0), x * 0.02), lodOf(fp, 0.3));
  var h: f32;
  h = mix(1.75, 1.3, smoothstep(0.25, 0.95, u + 0.1 * drift.x)) + 0.12 * n.x * smoothstep(0.2, 0.7, u);
  h += 0.12 * swell - 0.25 * saturate(-swell);
  h = mix(h, 1.1, smoothstep(0.88, 1.04, u + 0.03 * drift.y));
  h -= 0.3 * exp(-(r - 1.9) * (r - 1.9) / 0.5) * (0.6 + 0.4 * feeding);
  h = mix(h, mix(1.3, 1.5, 1.0 - smoothstep(0.9, 1.5, r)), j_f.y);
  //                                            
  return h - (1.0 - feeding) * (0.15 + 0.2 * saturate(u)) - j_d.z * (1.3 + 0.5 * saturate(u));
}
fn shadeMelt(s: SurfIn) -> Shaded {
  var h = 0.0;
  let bias = clamp((s.T - 1980.0) / 500.0, -1.2, 0.4);
  if (BRIGHT > 0.0 && j_kind > 0.0) { return done(iron(shadeBright(s) + bias) * s.gain * held(), s.n); }
  if (j_kind == 1.0) {
    //                                                                               
    let core = smoothstep(0.1 - 0.05 * s.crust, 0.58 - 0.05 * s.crust, j_f.x);
    h = mix(mix(0.68, CORE + 0.3 * (s.crust - 0.4), core) - 0.3 * (1.0 - s.strain), CORE, j_f.y);
    if (LIVE > 0.0) {
      //                                                              
      let q = vec3f(s.q.x * 0.22, s.q.yz * 0.6); let l = lodOf(s.fp, 0.45);
      let n = sn(q, l); let n2 = sn(q * vec3f(2.0, 2.2, 2.2) + 0.37, l + 1.1);
      let turb = (n.x * 0.7 + n2.y * 0.4) * LIVE;
      h = mix(0.62, CORE + 0.25 * (s.crust - 0.4) + 0.35 * turb, smoothstep(0.08, 0.62, j_f.x + 0.1 * turb)) - 0.3 * (1.0 - s.strain);
      //                                                                                                             
      h = mix(h, mix(1.1, 1.3, smoothstep(0.0, 0.8, j_f.z)), j_f.y);
    }
  } else if (j_kind == 2.0) {
    let feeding = j_b.z; let x = j_c.x; let fp = s.fp / j_c.y;
    let r = length(j_p.yz); let dir = j_p.yz / max(r, 1e-3);
    let u = r / max(j_d.y, 0.2);
    let swell = clamp(j_f.z, -1.0, 1.0);
    h = CORE - 0.15 * saturate(LIVE) + 0.2 * swell - 0.4 * saturate(-swell) - 0.25 * LIVE * smoothstep(0.3, 0.9, u);
    var near = 0.55; if (LIVE > 0.0) { near = 0.15; }
    if (u > near) {
      //                                                                                 
      let sc = 0.16; let l = lodOf(fp, sc); let ck = x * 0.45;
      let p0 = fract(ck); let w0 = 1.0 - abs(2.0 * p0 - 1.0); let w1 = 1.0 - w0;
      let q = j_p.yz * sc; let adv = dir * sc * (0.25 + 0.6 * feeding);
      let con = inverseSqrt(w0 * w0 + w1 * w1) * smoothstep(near, near + 0.2, u);
      let sk = (skin(q - adv * p0, fract(floor(ck) * 0.371), l) * w0 + skin(q - adv * fract(ck + 0.5), fract(floor(ck + 0.5) * 0.613) + 0.5, l) * w1) * con;
      if (LIVE > 0.0) { h -= LIVE * 0.2 * saturate(sk.x * 0.5) * smoothstep(0.2, 0.7, u); }
      let e = u + 0.02 * sk.y + 0.005 * sk.x + LIVE * (0.04 * sk.y - 0.1);
      let g = clamp(fp * sc * 40.0, 0.15, 1.0);
      let th = mix(2.8, 1.3 - 0.25 * (1.0 - feeding), smoothstep(0.8, 1.0, e));
      h = mix(h, 0.85, smoothstep(th - g, th + g, sk.x) * j_d.z * 0.7);
      //                                                                              
      let fall = mix(smoothstep(0.94, 1.08, e), smoothstep(0.83, 1.0, e), j_d.w);
      h = mix(h, 0.55 + 0.4 * saturate(LIVE), smoothstep(0.0, 0.7, fall)) - mix(0.0, 0.4, j_d.z) * smoothstep(0.6, 1.0, fall) * (1.0 - 0.7 * saturate(LIVE));
      h = mix(h, mix(-0.2, 0.95, saturate(LIVE * 1.5)), j_d.x); //                                                       
    }
    h = mix(h, mix(CORE, 1.25, saturate(LIVE * 1.5)), j_f.y * (1.0 - saturate(LIVE * 1.5)));
  } else {
    let n = sn(s.q * 0.4, lodOf(s.fp, 0.4));
    h = 0.4 + 0.8 * pow(saturate(s.limb), 0.8) + 0.08 * n.x;
  }
  return done(iron(h + bias) * s.gain * held(), s.n);
}
`;

export function ironRay(src, name) {
  const B = !!BRIGHT[name];
  let s = src;
  const rep = (a, b) => {
    if (!s.includes(a)) throw new Error('melt_iron: missing ' + a);
    s = s.replace(a, () => b);
  };
  rep(
    'fn field(p: vec3f) -> f32 {',
    `const LIVE_R = ${fl(LOOK[name])};
//                                                                                                                       
//                                                                                                       
//                                                 
fn floorRise(r: f32) -> f32 { return H8.x * pow(clamp(r / H10.w, 1e-3, 1.2), H11.x); }
fn lining(r: f32) -> f32 {
  let f = saturate(r / (1.1 * H10.w)) * ${(NP - 1.001).toFixed(3)}; let i = u32(f); let k = B0 + 16u;
  return mix(D[k + i / 4u][i % 4u], D[k + (i + 1u) / 4u][(i + 1u) % 4u], f - f32(i));
}
fn wobble(p: vec2f) -> vec2f {
  let an = atan2(p.y, p.x + 1e-6) + H10.z; let x = H10.x;
  let w1 = sin(an + x * 0.6 + 1.0) * 0.4 + sin(an * 2.0 + x * 0.8) * 0.6 + sin(an * 3.0 - x * 1.1 + 1.7) * 0.35;
  return vec2f(w1, sin(an * 4.0 + x * 1.3 + 0.4 + w1) * 0.55 + sin(an * 6.0 - x * 1.7 + w1) * 0.3 + sin(an * 9.0 + x * 2.3 + w1) * 0.15);
}
fn smax(a: f32, b: f32, k: f32) -> f32 { let hh = saturate(0.5 + 0.5 * (a - b) / k); return mix(b, a, hh) + k * hh * (1.0 - hh); }
//                                                           
fn bathTop(p: vec2f) -> vec3f {
  let r = length(p); let x = H10.x; let slam = H9.w; let base = floorRise(r);
  let w = wobble(p);
  let broad = sin(p.x * 1.7 + x * 1.3 + p.y * 0.9) * sin(p.y * 1.9 - x * 1.1 + p.x * 0.6);
  let q = (r - H7.z * (1.0 + 0.1 * w.x)) / 0.35;
  let ring = H7.w * exp(-q * q) * (0.85 + 0.3 * w.x);
  let dip = 0.3 * H7.w * exp(-(q + 1.6) * (q + 1.6));
  let collar = (0.08 + 0.1 * LIVE_R * (1.0 + 0.8 * w.y)) * H9.z * exp(-(r - 0.8) * (r - 0.8) / 0.12);
  let rip = (0.008 + (0.014 + 0.01 * LIVE_R) * H9.z + 0.04 * slam) * sin(r * 4.2 - x * 8.0 + broad * 1.5);
  let level = H7.y + dot(p, H9.xy) + (0.03 + 0.015 * LIVE_R) * broad;
  let swell = ring + collar + rip;
  let rel = ring * 0.12 + rip - dip * 0.5;
  let irr = 0.05 * w.x + 0.02 * w.y;
  if (H11.z > 0.5) {
    //                                                 
    let outer = H8.y * (1.0 + irr);
    let men = saturate((r / outer - 0.86) / 0.14);
    let top = level + base + swell * (1.0 - men);
    return vec3f(mix(top, base - 0.15, men * men), rel, outer);
  }
  //                                                                                                  
  ${
    B
      ? `let tide = dot(p / max(r, 0.5), H9.xy);
  let lift = lining(r);
  //                                                                             
  let mode = 0.07 * (0.3 + 1.5 * slam) * cos(2.0 * (atan2(p.y, p.x + 1e-6) + H10.z) ) * sin(x * 7.0);
  let edge = H7.x * (1.0 + clamp(0.03 * w.x + 0.012 * w.y + 0.8 * tide + mode, -0.15, 0.15));
  let top = smax(level, lift + 0.16 + 0.5 * (level - H7.y), 0.25) + swell;
  let dive = max(r - edge, 0.0);
  return vec3f(top - 2.5 * dive * (0.6 + dive), rel, max(edge, H7.x));
`
      : `  let reach = H7.x * (1.0 + irr);
  let on = (1.0 - smoothstep(0.9, 1.2, r / reach)) * step(0.001, H11.y);
  let sheet = base + mix(-0.5, H11.y, on);
  let wet = 0.05 * smoothstep(0.9, 1.15, r / H7.x) * (1.0 + 0.6 * w.x);
  return vec3f(smax(level + wet, sheet, 0.15) + swell, rel, H8.y);
`
  }}
fn field(p: vec3f) -> f32 {
  if (X.w > 0.5 || H11.w >= 0.0) {
    let d0 = field0(p);
    if (LIVE_R > 0.0 && X.w > 0.5 && H8.w > 0.5 && d0 < 0.25) {
      let n = sn(vec3f((p.x - H7.z) * 0.25, p.yz * 0.6), 2.0);
      return (d0 - 0.045 * LIVE_R * n.x * smoothstep(0.5, 4.0, p.x - H7.w) * (1.0 - smoothstep(H7.y - 2.5, H7.y - 1.0, p.x))) * 0.8;
    }
    return d0;
  }
  let k = H10.y; let g = vec3f(-p.x, p.yz) / k;
  let r = length(g.yz);
  let open = H11.z > 0.5;
  //                                         
  let hi = g.x - (max(H7.y, select(${B ? 'lining(min(r, H7.x * 1.2)) + 0.3' : 'select(-1.0, floorRise(min(r, H7.x * 1.25)) + H11.y, H11.y > 0.001)'}, H7.y + floorRise(r), open)) + H7.w + 0.2 + 0.35 * LIVE_R + 0.1 * r);
  if (hi > 0.3) { return hi * 0.8 * k - X.z; }
  let T = bathTop(g.yz);
  ${
    B
      ? `let f = select(max(max(g.x - T.x, r - H8.y), floorRise(r) - 0.75 - g.x), max(max(g.x - T.x, r - T.z), floorRise(r) - 0.35 - g.x), open);
  return min(f * 0.55, 1.5) * k - X.z;`
      : `let f = max(max(g.x - T.x, r - T.z), floorRise(r) - select(0.55, 0.35, open) - g.x);
  return min(f * select(0.8, 0.6, open), 1.5) * k - X.z;`
  }
}
fn field0(p: vec3f) -> f32 {`,
  );
  rep(
    'setFrame(s);',
    `setFrame(s);
  j_kind = 0.0;
  if (X.w > 0.5 && H8.w > 0.5) {
    j_kind = 1.0; let st = station(p.x); let k = id + 16u + u32(st.x) * 3u;
    let a = mix(D[k], D[k + 3u], st.y);
    //                                                                    
    let rl = nsafe(vec3f(0.0, rd.yz), vec3f(0, 1, 0)).yz; let off = p.yz - a.xy;
    let side = abs(off.x * rl.y - off.y * rl.x) / max(sqrt(max(a.z, 0.0)), 0.6 * H7.x);
    j_f = vec3f(max(sqrt(saturate(1.0 - side * side)), smoothstep(0.75, 0.97, abs(rd.x))), smoothstep(H7.y - 2.2 - LIVE_R - ${B ? '1.0' : '0.0'}, H7.y - 0.6, p.x), saturate(dot(nl, -rd)));
  }
  if (X.w < 0.5 && H11.w < 0.0) {
    j_kind = 2.0; j_p = p / H10.y; j_b = H9; j_c = H10; j_d = H8;
    let T = bathTop(j_p.yz); let r = length(j_p.yz);
    j_d = vec4f((1.0 - H11.z) * smoothstep(0.0, 0.08, floorRise(r) + j_p.x), select(H7.x * (1.0 + 0.03 * wobble(j_p.yz).x), T.z, H11.z > 0.5), H8.z, H11.z);
    j_f = vec3f(saturate(dot(nl, -rd)), 1.0 - smoothstep(0.6, 1.3, r), T.y * 8.0 * smoothstep(0.9, 1.5, r));
  }`,
  );
  if (B) {
    //
    rep(
      'var nl = nsafe(fnorm(p, eps),',
      'var nl = vec3f(-1, 0, 0); if (!(X.w < 0.5 && H11.w < 0.0)) { nl = nsafe(fnorm(p, eps),',
    );
    rep('nsafe(vec3f(0.0, p.yz), -rd));', 'nsafe(vec3f(0.0, p.yz), -rd)); }');
  }
  return s;
}

//
const SV = 3 * 5 * 6; //
const BIG = 48 * 6 * 6; //
const TAIL = 100,
  FIRST = 160,
  LAST = 220;
export const IRON_VERTS = BIG + LAST * SV;
export const ironSplash = (name, base, rows) =>
  glowOf(name) +
  /* wgsl */ `
struct SV { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) k: vec4f, @location(3) q: vec4f };
fn h3f(x: f32) -> vec3f { var p = fract(vec3f(x) * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.xxy + p.yzz) * p.zyx); }
fn grid(i: u32, nu: u32, nv: u32) -> vec2f {
  let c = i / 6u; let k = i % 6u;
  var o = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  return (vec2f(f32(c % nu), f32(c / nu)) + o[k]) / vec2f(f32(nu), f32(nv));
}

@vertex fn svs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  let b = ${base}u + ii * ${rows}u;
  let A0 = D[b]; let A1 = D[b + 1u]; let A2 = D[b + 2u]; let A3 = D[b + 3u]; let A4 = D[b + 4u]; let A5 = D[b + 5u]; let A6 = D[b + 6u]; let A7 = D[b + 7u];
  let C0 = D[b + 8u]; let C1 = D[b + 9u]; let C2 = D[b + 10u]; let C3 = D[b + 11u];
  var o: SV; o.pos = vec4f(2, 2, 0.5, 1);
  let R = A0.w; let x = A1.w; let age0 = C2.w; let U = C1.w; let L = C0.w;
  let J = mat3x3f(C1.xyz, C2.xyz, C3.xyz);
  let jw = A7.w; let close = A7.y; let amt = A5.y;
  var p: vec3f; var n: vec3f; var heat = 1.0; var slot = A6.y; var q = vec4f(0.0);
  if (vi < ${BIG}u) {
    //                                                   
    let m = C3.w;
    if (m < 0.02) { return o; }
    let g2 = grid(vi, 48u, 6u); let an = g2.x * 6.2831853; let run = smoothstep(0.0, 0.5, age0); let rr = g2.y * mix(1.52, 1.3, run) * smoothstep(0.0, 0.3, m);
    let l = vec3f(-A7.x - 0.3 - ${LOOK[name] ? '1.0' : '0.4'} * run - 0.09 * rr * rr - 0.3 * (1.0 - m), cos(an) * rr, sin(an) * rr);
    p = C0.xyz + J * l * R; n = C1.xyz;
    heat = mix(0.35, CORE + ${BRIGHT[name] ? '0.3' : '0.0'}, m * m) - (${LOOK[name] ? '0.0' : '0.35'}) * run; q = vec4f(l.yz, g2.y, 1.0);
  } else {
    let idx = (vi - ${BIG}u) / ${SV}u; let id = f32(idx);
    if (idx >= ${LAST}u) { return o; }
    var c: vec3f; var dir: vec3f; var size = 0.0; var len = 0.0;
    var H = h3f(id * 1.618 + A3.w + 0.5);
    if (BRIGHT > 0.0 && idx < 10u && age0 < A7.z + 0.3) {
      //                                             
      let born = 0.1 + (A7.z - 0.1) * H.x; let age = age0 - born;
      let head = mix(-A7.x, L, born / A7.z); let life = 0.25 + 0.2 * H.y;
      if (age < 0.0 || age > life || H.z > amt) { return o; }
      let K = h3f(id * 3.3 + A3.w + 1.7);
      let a = K.x * 6.2831853; let rd = C2.xyz * cos(a) + C3.xyz * sin(a);
      let vel = C1.xyz * (L + A7.x) / A7.z * (1.1 + 0.3 * K.y) + rd * (0.8 + 1.8 * K.z);
      c = C0.xyz + (C1.xyz * (head - 0.4) + vel * age) * R; dir = normalize(vel);
      size = (0.04 + 0.05 * K.z * K.y) * smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(life * 0.5, life, age)) * (1.0 - smoothstep(L - 2.5, L - 0.5, head + age * U));
      len = 1.6; heat = 1.5 - 0.5 * age / life; slot = A6.z;
    } else if (idx < ${TAIL}u) {
      //                                                                        
      let shut = A2.w;   //                                                         
      let born = shut - close * 0.8 * H.x;
      let age = age0 - born;
      let pos = U * age * (0.85 + 0.15 * H.y) - A7.x;
      if (age < 0.0 || pos > L || fract(H.z * 7.7) > amt) { return o; }
      let a = H.y * 40.0; let rd = C2.xyz * cos(a) + C3.xyz * sin(a);
      let trav = saturate(age * U / L);
      c = C0.xyz + (C1.xyz * pos + rd * (jw * 0.5 * H.z + trav * trav * H.z)) * R; dir = C1.xyz;
      size = (0.03 + 0.06 * H.z * H.z) * smoothstep(-close, -close * 0.3, born - shut); len = 1.5; heat = 1.2 - 0.4 * trav; slot = A6.z;
    } else {
      //                       
      var born = 0.02 + 0.4 * H.x * H.x; let life = 0.35 + 0.55 * H.z; var pw = 1.0;
      if (idx < ${FIRST}u) {
        if (fract(H.y * 9.3) >= amt) { return o; }
      } else {
        let per = life + 0.2 + 0.5 * H.y; let ph = x - 0.2 - H.x * per;
        if (ph < 0.0) { return o; }
        let cyc = floor(ph / per); born = 0.2 + H.x * per + cyc * per;
        H = h3f(id * 5.71 + cyc * 17.3 + A3.w); pw = 0.8;
        if (H.y > ${fl(BRIGHT[name] ? 0.25 : LOOK[name] ? 0.85 : 0.35)} * amt * (1.0 - smoothstep(A2.w - close, A2.w, born))) { return o; }
      }
      let age = x - born; if (age < 0.0 || age > life) { return o; }
      let K = h3f(H.x * 37.7 + H.z * 13.1 + 3.0);
      let sector = floor(H.x * 5.0);
      let a = (sector + 0.8 * fract(sector * 0.618 + A3.w) + (K.x - 0.5) * 1.2) / 5.0 * 6.2831853;
      let spd = (5.0 + 7.0 * K.z) * pw;
      let W = mat3x3f(A1.xyz, A2.xyz, A3.xyz);
      let d = normalize(vec3f(0.45 + 0.6 * K.x * K.x, cos(a), sin(a)));
      let l = vec3f(A4.y + 0.15, vec2f(cos(a), sin(a)) * jw * 1.5) + d * spd * (1.0 - exp(-age * 1.5)) / 1.5;
      c = A0.xyz + W * l * R; dir = W * d;
      size = (0.025 + 0.035 * K.y * K.y) * smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(life * 0.6, life, age));
      len = ${LOOK[name] ? '0.25' : '0.35'} * spd * exp(-age * 1.5); heat = ${BRIGHT[name] ? '1.9' : LOOK[name] ? '1.0' : '1.3'} - 0.6 * age / life;
    }
    if (size <= 0.001) { return o; }
    let g2 = grid((vi - ${BIG}u) % ${SV}u, 5u, 3u) * vec2f(6.2831853, 3.14159265);
    let bl = vec3f(cos(g2.y), sin(g2.y) * cos(g2.x), sin(g2.y) * sin(g2.x));
    let sd = nsafe(cross(dir, vec3f(0.31, 0.52, 0.8)), vec3f(1, 0, 0)); let su = cross(dir, sd);
    //                                                 
    let want = size * R; let rr = max(want, length(c) * g.fwd.w * 0.8);
    heat -= 0.3 * saturate(1.0 - want / rr);
    n = dir * bl.x + sd * bl.y + su * bl.z;
    p = c + n * rr - dir * (1.0 - bl.x) * rr * len;
  }
  o.p = p; o.n = n; o.k = vec4f(heat, A4.w, slot, age0); o.q = q;
  o.pos = g.vp * vec4f(p, 1.0);
  return o;
}
fn shadeS(in: SV) -> Shaded {
  let n = nsafe(in.n, normalize(-in.p));
  var h = in.k.x;
  if (in.q.w > 0.5) { let z = sn(vec3f(in.q.xy * 0.25, in.k.w * 0.2), 1.0); h += 0.05 * z.x - 1.0 * smoothstep(0.6, 1.0, in.q.z + 0.04 * z.y); }
  return done(iron(h) * in.k.y * held(), n);
}
@fragment fn sfs(in: SV) -> @location(0) vec4f {
  if (dot(in.p, g.fwd.xyz) > sceneZ(in.pos.xy)) { discard; }
  return vec4f(safe(shadeS(in).emit), 1.0);
}
@fragment fn sgs(in: SV) -> GOut { var r = gbuf(shadeS(in)); r.c.a = in.k.z; return r; }
`;
