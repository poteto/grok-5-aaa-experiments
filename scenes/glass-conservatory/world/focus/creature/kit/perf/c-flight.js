import { TRACE, BEAT } from './c-trace.js';
import { clamp, TAU } from '../motion/util.js';

export const G = 9.81;
const D2R = Math.PI / 180;

function cr(a, i) {
  const n = a.length - 1;
  i = clamp(i, 0, n);
  const k = Math.min(Math.floor(i), n - 1),
    u = i - k;
  const p0 = a[Math.max(k - 1, 0)],
    p1 = a[k],
    p2 = a[k + 1],
    p3 = a[Math.min(k + 2, n)];
  return (
    0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u)
  );
}

export function clip(name) {
  const c = TRACE[name],
    at = (a, s) => (t) => cr(a, t * c.fps) * s;
  return {
    fps: c.fps,
    dur: (c.x.length - 1) / c.fps,
    contact: c.c / c.fps,
    x: at(c.x, 0.01),
    y: at(c.y, 0.01),
    pitch: at(c.p, D2R),
    head: at(c.h, D2R),
    open: at(c.o, 0.01),
    raw: c,
  };
}

export function carry(x0, v0, half) {
  const y = (2 * Math.LN2) / half,
    j1 = v0 + x0 * y;
  return (t) => (t <= 0 ? x0 : (x0 + j1 * t) * Math.exp(-y * t));
}

const NB = BEAT.el.length,
  EL0 = BEAT.el[0],
  EL1 = Math.min(...BEAT.el);
function cyc(a, u) {
  const x = (((u % 1) + 1) % 1) * NB,
    k = Math.floor(x),
    t = x - k,
    g = (i) => a[(i + NB) % NB];
  const p0 = g(k - 1),
    p1 = g(k),
    p2 = g(k + 1),
    p3 = g(k + 2);
  return (
    0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
  );
}

export const warp = (u, d) => (u < d ? (0.5 * u) / d : 0.5 + (0.5 * (u - d)) / (1 - d));
export function stroke(u, d) {
  const w = u < d ? (BEAT.down * u) / d : BEAT.down + ((1 - BEAT.down) * (u - d)) / (1 - d);
  return clamp((EL0 - cyc(BEAT.el, w)) / (EL0 - EL1), 0, 1);
}

export function pulse(u, d, upShare = 0.25) {
  if (u < d) return (((1 - upShare) * 2) / d) * Math.sin((Math.PI * u) / d) ** 2;
  return ((upShare * 2) / (1 - d)) * Math.sin((Math.PI * (u - d)) / (1 - d)) ** 2;
}

export function layBeats(
  dur,
  hz,
  r,
  { phase0 = 0, jitter = 0.07, rate = () => 1, sync = null, glide = null, upShare = () => 0.25 } = {},
) {
  const beats = [];
  let t = -phase0 / hz;
  while (t < dur - 1e-6) {
    const T0 = 1 / (hz * rate(Math.max(t, 0)));
    let T = T0 * (1 + r.sym(jitter));
    if (sync) {
      let best = -1e9;
      for (let i = -4; i <= 4; i++) {
        const Ti = T0 * (1 + i * 0.03),
          lo = sync(t + 0.53 * Ti),
          hi = sync(t + Ti);
        if (lo === null || hi === null) continue;
        const sc = lo - hi - 0.02 * Math.abs(i);
        if (sc > best) {
          best = sc;
          T = Ti;
        }
      }
    }
    const g = glide ? glide(t + T / 2) : 0;
    beats.push({
      t0: t,
      T,
      d: 0.53 + r.sym(0.04),
      amp: 1 + r.sym(0.08),
      mid: r.sym(0.1),
      glide: g,
      up: upShare(Math.max(t, 0)),
    });
    t += T;
  }
  return beats;
}

export function blur(a, sigma) {
  const n = a.length,
    R = Math.ceil(sigma * 3),
    out = new Float64Array(n);
  if (R < 1) return Float64Array.from(a);
  const w = [];
  for (let i = -R; i <= R; i++) w.push(Math.exp(-0.5 * (i / sigma) ** 2));
  for (let i = 0; i < n; i++) {
    let s = 0,
      ws = 0;
    for (let j = -R; j <= R; j++) {
      const k = clamp(i + j, 0, n - 1);
      s += a[k] * w[j + R];
      ws += w[j + R];
    }
    out[i] = s / ws;
  }
  return out;
}

function solve(A, b, n) {
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j * n + i]) > Math.abs(A[p * n + i])) p = j;
    if (p !== i) {
      for (let k = 0; k < n; k++) {
        const t = A[i * n + k];
        A[i * n + k] = A[p * n + k];
        A[p * n + k] = t;
      }
      const t = b[i];
      b[i] = b[p];
      b[p] = t;
    }
    const iv = 1 / (A[i * n + i] || 1e-30);
    for (let j = i + 1; j < n; j++) {
      const f = A[j * n + i] * iv;
      if (!f) continue;
      for (let k = i; k < n; k++) A[j * n + k] -= f * A[i * n + k];
      b[j] -= f * b[i];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= A[i * n + k] * x[k];
    x[i] = s / (A[i * n + i] || 1e-30);
  }
  return x;
}

export function fitFlight({
  target,
  dur,
  beats,
  mass,
  p0,
  v0,
  vEnd = null,
  endW = 400,
  vW = 4,
  drag = 2.2,
  reg = 2e-6,
  smoothW = 4e-6,
  maxG = 2.6,
  fps = 120,
  weight = null,
  extra = null,
}) {
  const sub = 2,
    h = 1 / fps / sub,
    nf = Math.round(dur * fps) + 1,
    ns = (nf - 1) * sub,
    nb = beats.length;
  const bi = new Int32Array(ns),
    w = new Float64Array(ns);
  let k = 0;
  for (let s = 0; s < ns; s++) {
    const t = (s + 0.5) * h;
    while (k < nb - 1 && t >= beats[k + 1].t0) k++;
    const B = beats[k];
    bi[s] = k;
    const u = clamp((t - B.t0) / B.T, 0, 0.9999);
    w[s] = pulse(u, B.d, B.up) * (1 - B.glide) + B.glide;
  }
  const dec = 1 / (1 + drag * h);
  const X = [],
    Vv = [];
  const run = (acc, x, v, ox, ov) => {
    ox[0] = x;
    ov[0] = v;
    for (let s = 0; s < ns; s++) {
      v = (v + acc(s) * h) * dec;
      x += v * h;
      if ((s + 1) % sub === 0) {
        ox[(s + 1) / sub] = x;
        ov[(s + 1) / sub] = v;
      }
    }
  };
  for (let j = 0; j < nb; j++) {
    const ox = new Float64Array(nf),
      ov = new Float64Array(nf);
    run((s) => (bi[s] === j ? w[s] : 0), 0, 0, ox, ov);
    X.push(ox);
    Vv.push(ov);
  }
  const tg = Array.from({ length: nf }, (_, f) => target(f / fps));
  const pos = Array.from({ length: nf }, () => [0, 0, 0]),
    vel = pos.map(() => [0, 0, 0]),
    thr = pos.map(() => [0, 0, 0]);
  const sol = [[], [], []];
  for (let ax = 0; ax < 3; ax++) {
    const g = ax === 1 ? -G : 0,
      bx = new Float64Array(nf),
      bv = new Float64Array(nf);
    run((s) => g + (extra ? extra[s * 3 + ax] : 0), p0[ax], v0[ax], bx, bv);
    const A = new Float64Array(nb * nb),
      b = new Float64Array(nb);
    const row = (M, f, y, wt) => {
      for (let i = 0; i < nb; i++) {
        const mi = M[i][f];
        if (!mi) continue;
        b[i] += wt * mi * y;
        for (let j = 0; j < nb; j++) A[i * nb + j] += wt * mi * M[j][f];
      }
    };
    for (let f = 2; f < nf; f += 2) row(X, f, tg[f][ax] - bx[f], weight ? weight(f / fps) : 1);
    row(X, nf - 1, tg[nf - 1][ax] - bx[nf - 1], endW);
    if (vEnd) row(Vv, nf - 1, vEnd[ax] - bv[nf - 1], vW);
    for (let i = 0; i < nb; i++) {
      const gl = beats[i].glide,
        prior = ax === 1 ? G * (1 - 0.5 * gl) : 0,
        rg = reg * (1 + 20 * gl);
      A[i * nb + i] += rg;
      b[i] += rg * prior;
      if (i) {
        A[i * nb + i] += smoothW;
        A[(i - 1) * nb + i - 1] += smoothW;
        A[i * nb + i - 1] -= smoothW;
        A[(i - 1) * nb + i] -= smoothW;
      }
    }
    const lo = ax === 1 ? 0.2 * G : -1.8 * G,
      hi = ax === 1 ? maxG * G : 1.8 * G;
    let x = solve(A.slice(), b.slice(), nb);
    for (let it = 0; it < 4; it++) {
      let hit = false;
      for (let i = 0; i < nb; i++) {
        const v = x[i];
        if (v < lo - 1e-6 || v > hi + 1e-6) {
          const c = clamp(v, lo, hi),
            pen = 1e-2;
          A[i * nb + i] += pen;
          b[i] += pen * c;
          hit = true;
        }
      }
      if (!hit) break;
      x = solve(A.slice(), b.slice(), nb);
    }
    sol[ax] = x;
    const ox = new Float64Array(nf),
      ov = new Float64Array(nf);
    run((s) => g + x[bi[s]] * w[s] + (extra ? extra[s * 3 + ax] : 0), p0[ax], v0[ax], ox, ov);
    for (let f = 0; f < nf; f++) {
      pos[f][ax] = ox[f];
      vel[f][ax] = ov[f];
      const s = Math.min(f * sub, ns - 1);
      thr[f][ax] = (x[bi[s]] * w[s] + (extra ? extra[s * 3 + ax] : 0)) * mass;
    }
  }
  beats.forEach((B, j) => {
    B.F = [sol[0][j] * mass, sol[1][j] * mass, sol[2][j] * mass];
    B.g = Math.hypot(sol[0][j], sol[1][j], sol[2][j]) / G;
  });
  let err = 0,
    mx = 0;
  for (let f = 0; f < nf; f++) {
    const e = Math.hypot(pos[f][0] - tg[f][0], pos[f][1] - tg[f][1], pos[f][2] - tg[f][2]);
    err += e * e;
    mx = Math.max(mx, e);
  }
  return { pos, vel, thr, beats, nf, rms: Math.sqrt(err / nf), maxErr: mx, target: tg };
}

export function flyStrokes(o, head, { share = 0.6, pitchOf = null } = {}) {
  const D2R = Math.PI / 180,
    XD = 68 * D2R,
    XU = -43 * D2R,
    fps = o.fps || 120,
    sub = 2,
    h = 1 / fps / sub;
  let FL = fitFlight(o);
  const { beats, nf } = FL,
    ns = (nf - 1) * sub;
  const aim = () => {
    for (const B of beats) {
      const tm = clamp(B.t0 + B.T / 2, 0, (nf - 1) / fps),
        hd = head(tm),
        v = FL.vel[Math.round(tm * fps)];
      const F = B.F.map((x) => x / o.mass),
        fh = F[0] * hd[0] + F[2] * hd[2],
        fv = F[1],
        vf = v[0] * hd[0] + v[2] * hd[2];
      const delta = (8 + 42 * clamp((vf + 0.3) / 1.3, 0, 1)) * D2R;
      let chi = clamp(Math.atan2(fv, fh) - delta, 8 * D2R, 65 * D2R);
      if (pitchOf) chi = pitchOf(tm, chi);
      const c1 = Math.cos(chi + XD),
        s1 = Math.sin(chi + XD),
        c2 = Math.cos(chi + XU),
        s2 = Math.sin(chi + XU),
        det = c1 * s2 - s1 * c2;
      let a = Math.max(0, (fh * s2 - fv * c2) / det),
        b = Math.max(0, (c1 * fv - s1 * fh) / det);
      const tot = a + b || 1;
      b = clamp(b / tot, 0.15, 0.5) * tot;
      a = tot - b;
      const lim = 0.5 * G,
        k = share * (1 - B.glide);
      const dh = clamp(k * (a * c1 - (1 - B.up) * fh), -lim, lim),
        dv = clamp(k * (a * s1 - (1 - B.up) * fv), -lim, lim);
      B.chi = chi;
      B.upFit = b / tot;
      B.dip = [dh * hd[0], dv, dh * hd[2]];
    }
  };
  aim();
  const extra = new Float64Array(ns * 3);
  let k = 0;
  for (let s = 0; s < ns; s++) {
    const t = (s + 0.5) * h;
    while (k < beats.length - 1 && t >= beats[k + 1].t0) k++;
    const B = beats[k],
      u = clamp((t - B.t0) / B.T, 0, 0.9999);
    const q =
      u < B.d
        ? (2 / B.d) * Math.sin((Math.PI * u) / B.d) ** 2
        : (-2 / (1 - B.d)) * Math.sin((Math.PI * (u - B.d)) / (1 - B.d)) ** 2;
    for (let i = 0; i < 3; i++) extra[s * 3 + i] = B.dip[i] * q;
  }
  FL = fitFlight({ ...o, extra });
  aim();
  return FL;
}

export function pinBeats(beats, pins, dur, { anchor = false } = {}) {
  const T0 = beats.reduce((s, b) => s + b.T, 0) / beats.length;
  const K = [];
  if (anchor) K.push([beats[0].t0, 0]);
  for (const [t, u] of pins) {
    if (!K.length) {
      K.push([t, Math.max(0, Math.round(t / T0 - u)) + u + 1]);
      continue;
    }
    const [tp, cp] = K[K.length - 1];
    let c = Math.round(cp + (t - tp) / T0 - u) + u;
    if (c < cp + 0.5) c += 1;
    K.push([t, c]);
  }
  const clock = [0];
  for (let i = 0; i < beats.length * 3 + 8; i++) clock.push(clock[i] + beats[i % beats.length].T);
  const C = (c) => {
    const x = c + 4,
      i = Math.max(0, Math.min(clock.length - 2, Math.floor(x)));
    return clock[i] + (clock[i + 1] - clock[i]) * (x - i);
  };
  const timeAt = (c) => {
    let i = 0;
    while (i < K.length - 2 && c > K[i + 1][1]) i++;
    if (K.length === 1 || c < K[0][1]) return K[0][0] + C(c) - C(K[0][1]);
    const [ta, ca] = K[i],
      [tb, cb] = K[i + 1];
    if (c > cb) return tb + C(c) - C(cb);
    return ta + ((C(c) - C(ca)) / (C(cb) - C(ca))) * (tb - ta);
  };
  let c0 = Math.floor(K[0][1]);
  while (timeAt(c0) > 0) c0--;
  while (timeAt(c0 + 1) <= 0) c0++;
  const out = [];
  for (let c = c0, i = 0; timeAt(c) < dur - 1e-6; c++, i++) {
    const src = beats[i % beats.length];
    out.push({ ...src, t0: timeAt(c), T: timeAt(c + 1) - timeAt(c) });
  }
  return out;
}

export function wingLift(omega, R, area, active = 0, C = 2.2) {
  const v = omega * 0.6 * R,
    F = 0.5 * 1.2 * C * area * v * Math.abs(v);
  return F >= 0 ? F : F * (0.3 - 0.6 * active);
}
