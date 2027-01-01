import { TAU, cl, mix, ss, wrapA, rng, gauss, blur } from './world.js';
import { FORM } from '../fish/xtr-forms.js';
import { turn, byKey, fishKeys } from '../fish/playback.js';

export const BHZ = 8,
  CH = 8;
const STEP = 0.25;

export function makeCourse(pts, smooth = 2) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++)
    acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const len = acc[acc.length - 1],
    n = Math.max(4, Math.ceil(len / STEP) + 1),
    st = len / (n - 1);
  let A = [0, 1, 2].map(() => new Float64Array(n));
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * st;
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const u = cl((s - acc[j]) / Math.max(acc[j + 1] - acc[j], 1e-9), 0, 1);
    for (let c = 0; c < 3; c++) A[c][i] = mix(pts[j][c], pts[j + 1][c], u);
  }
  const ext = (X, w) => {
    const m = Math.min(n - 1, 8),
      E = new Float64Array(n + 4 * w);
    const a = (X[m] - X[0]) / m,
      b = (X[n - 1] - X[n - 1 - m]) / m;
    for (let i = 0; i < E.length; i++) {
      const k = i - 2 * w;
      E[i] = k < 0 ? X[0] + a * k : k >= n ? X[n - 1] + b * (k - n + 1) : X[k];
    }
    return blur(E, w, 2).slice(2 * w, 2 * w + n);
  };
  if (smooth > 0) A = A.map((X) => ext(X, Math.max(1, Math.round(smooth / st / 1.4))));
  const Y = new Float64Array(n),
    P = new Float64Array(n),
    K = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 4),
      b = Math.min(n - 1, i + 4),
      dx = A[0][b] - A[0][a],
      dy = A[1][b] - A[1][a],
      dz = A[2][b] - A[2][a];
    const h = Math.atan2(dx, dz);
    Y[i] = i ? Y[i - 1] + wrapA(h - Y[i - 1]) : h;
    P[i] = Math.atan2(dy, Math.hypot(dx, dz));
  }
  const Ys = blur(Y, 6, 2),
    Ps = blur(P, 8, 2);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 6),
      b = Math.min(n - 1, i + 6);
    K[i] = (Ys[b] - Ys[a]) / ((b - a) * st);
  }
  const tab = (X, s) => {
    const f = cl(s / st, 0, n - 1.001),
      i = f | 0;
    return X[i] + (X[i + 1] - X[i]) * (f - i);
  };
  const at = (s, o = [0, 0, 0]) => {
    const c = cl(s, 0, len),
      e = s - c;
    o[0] = tab(A[0], c);
    o[1] = tab(A[1], c);
    o[2] = tab(A[2], c);
    if (e) {
      const h = tab(Ys, c);
      o[0] += Math.sin(h) * e;
      o[2] += Math.cos(h) * e;
    }
    return o;
  };
  const nearest = (p) => {
    let bi = 0,
      bd = 1e9;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(A[0][i] - p[0], A[1][i] - p[1], A[2][i] - p[2]);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return bi * st;
  };
  return { len, at, nearest, yaw: (s) => tab(Ys, s), pitch: (s) => tab(Ps, s), curv: (s) => tab(K, s) };
}

function pickForm(forms, r) {
  let s = 0;
  for (const f of forms) s += f[1];
  let p = r() * s;
  for (const f of forms) {
    p -= f[1];
    if (p <= 0) return FORM[f[0]] ?? 0;
  }
  return FORM[forms[0][0]] ?? 0;
}

function packBody(S, r) {
  const [A, B, C] = S.ext,
    n = S.n,
    nl = S.lobes || 6,
    lobes = [],
    ph = r() * TAU;
  const spine = (u) => (S.warp ?? 0.35) * Math.sin(u * 2.4 + ph) + (S.slant || 0) * u;
  for (let i = 0; i < nl; i++) {
    const u = i === 0 ? 0.3 : 0.75 - (1.6 * (i - 0.5)) / (nl - 1) + gauss(r) * 0.08,
      an = i * 2.4 + r(),
      rr = i === 0 ? 0.1 : 0.35 + 0.3 * r();
    const ev = S.even || 0,
      k = mix(i === 0 ? 1.35 : 0.7 + 0.5 * r(), 1, ev);
    lobes.push({
      a: u * A,
      b: (spine(u) + Math.sin(an) * rr) * B,
      c: Math.cos(an) * rr * C,
      ra: A * (0.5 * k),
      rb: B * 0.7 * k,
      rc: C * 0.7 * k,
      w: Math.pow(k, 3 - 2 * ev),
    });
  }
  const ws = lobes.reduce((s, l) => s + l.w, 0),
    out = [];
  for (let i = 0; i < n; i++) {
    let p = r() * ws,
      L = lobes[0];
    for (const l of lobes) {
      p -= l.w;
      if (p <= 0) {
        L = l;
        break;
      }
    }
    let x, y, z, d;
    do {
      x = r() * 2 - 1;
      y = r() * 2 - 1;
      z = r() * 2 - 1;
      d = x * x + y * y + z * z;
    } while (d > 1 || d < 1e-4);
    const rr = Math.sqrt(d),
      edge = r() < (S.edge ?? 0.07),
      g = edge ? (1.0 + 0.3 * r()) / rr : Math.pow(rr, S.core ?? 0.3);
    out.push({
      a: L.a + x * g * L.ra - (edge ? 0.15 * A * r() : 0),
      b: L.b + y * g * L.rb,
      c: L.c + z * g * L.rc,
      edge,
    });
  }
  for (const [k, E] of [
    ['a', A],
    ['b', B],
    ['c', C],
  ]) {
    const v = out.map((o) => o[k]).sort((p, q) => p - q),
      lo = v[Math.floor(0.04 * (n - 1))],
      hi = v[Math.floor(0.96 * (n - 1))],
      m = (lo + hi) / 2,
      s = (2 * E) / Math.max(0.1, hi - lo);
    for (const o of out) o[k] = (o[k] - m) * s;
  }
  relax(out, (S.sep ?? 0.68) * S.L, r);
  return out;
}

function packStream(S, r) {
  const [A, B, C] = S.ext,
    n = S.n,
    sw = [],
    ph = r() * TAU;
  for (let a = -A; a < A;) {
    const l = 3 + 3.5 * r(),
      k = mix(0.65 + 0.7 * r(), 1, S.even || 0);
    sw.push({ a: a + l / 2, l: l / 2, k, b: gauss(r) * 0.25 * B, c: gauss(r) * 0.25 * C, w: l * k * k });
    a += l * (0.75 + 0.35 * r());
  }
  const ws = sw.reduce((s, q) => s + q.w, 0),
    out = [];
  for (let i = 0; i < n; i++) {
    let p = r() * ws,
      L = sw[0];
    for (const q of sw) {
      p -= q.w;
      if (p <= 0) {
        L = q;
        break;
      }
    }
    const neck = r() < 0.15 + 0.3 * (S.even || 0),
      u = neck ? (r() * 2 - 1) * 1.5 : cl(gauss(r) * 0.55, -1.4, 1.4),
      a = L.a + u * L.l;
    const end = ss(A * 1.08, A * 0.7, Math.abs(a)),
      prof = Math.sqrt(Math.max(0.12, 1 - (u / 1.6) ** 2)) * L.k * (0.35 + 0.65 * end);
    const an = r() * TAU,
      edge = r() < (S.edge ?? 0.12),
      rr = edge ? 1.0 + 0.35 * r() : Math.pow(r(), 0.6 - 0.2 * (S.even || 0));
    out.push({
      a,
      b: L.b + 0.4 * B * Math.sin(a * 0.45 + ph) + Math.sin(an) * rr * B * prof,
      c: L.c + 0.5 * C * Math.sin(a * 0.3 + ph * 2) + Math.cos(an) * rr * C * prof,
      edge,
    });
  }
  relax(out, (S.sep ?? 0.75) * S.L, r);
  return out;
}

function relax(out, sp, r) {
  out.sort((p, q) => p.a - q.a);
  const m = out.map(() => sp * (0.75 + 0.5 * r()));
  for (let it = 0; it < 4; it++)
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const p = out[i],
          q = out[j],
          da = (q.a - p.a) * 0.75;
        if (da > sp * 1.3) break;
        if (da < -sp * 1.3) continue;
        const db = (q.b - p.b) * 1.2,
          dc = q.c - p.c,
          g = 0.5 * (m[i] + m[j]);
        if (da * da + db * db + dc * dc > g * g * 1.0001) continue;
        const d = Math.hypot(da, db, dc) + 1e-5;
        if (d < g) {
          const k = ((g - d) / d) * 0.45;
          p.a -= da * k;
          q.a += da * k;
          p.b -= db * k;
          q.b += db * k;
          p.c -= dc * k;
          q.c += dc * k;
        }
      }
}

const env3 = (u, rise, hold, fall) =>
  u <= 0 ? 0 : u < rise ? ss(0, rise, u) : 1 - ss(rise + hold, rise + hold + fall, u);

function knotSway(k, K, drift) {
  const M = new Float64Array(K * 4),
    da = drift * k.amp * 1.3,
    dc = drift * k.amp,
    db = drift * 0.6 * k.amp;
  for (let q = 0; q < K; q++) {
    const t = q / BHZ,
      o = q * 4;
    M[o] = da * Math.sin(t * k.w[0] + k.p[0]);
    M[o + 1] = dc * Math.sin(t * k.w[2] + k.p[2]);
    M[o + 2] = db * Math.sin(t * k.w[1] + k.p[1]);
    M[o + 3] = 0.08 * Math.sin(t * k.w[1] * 1.3 + k.p[0]);
  }
  return M;
}

function swimTrack(G, f, k, own, w1, w2, p1, p2, g, lag) {
  const { K, C, SA, X, Y, Z, H, YW, hot, o, brK, wvK } = G,
    M = k.sway,
    ev = k.ev,
    push = k.push,
    dir = k.dir;
  const fa = f.a,
    fb = f.b,
    fc = f.c,
    oa = own * 1.5,
    ob = own * 0.6;
  for (let q = 0; q < K; q++) {
    const t = q / BHZ,
      m = q * 4,
      a = fa + oa * Math.sin(t * w1 + p1),
      b = fb + ob * Math.sin(t * w2 + p2),
      c = fc + own * Math.sin(t * w2 * 0.8 + p1);
    const s = SA[q] + a + M[m];
    C.at(s, o);
    const h = C.yaw(s);
    const br = 1 + brK * Math.sin(t * 0.5 + a * 0.6),
      wave = wvK * Math.sin(t * 0.9 + a * 0.7);
    const cc = c * br + M[m + 1],
      bb = b * br + wave + M[m + 2];
    let x = o[0] + Math.cos(h) * cc,
      y = o[1] + bb,
      z = o[2] - Math.sin(h) * cc,
      e = 0;
    for (let j = 0; j < ev.length; j++) {
      const E = ev[j],
        u = t - E.t - lag;
      if (u <= 0) continue;
      const v = env3(u, E.rise, E.hold, E.fall);
      if (v > 0) {
        x += E.x * v * g;
        y += E.y * v * g;
        z += E.z * v * g;
        if (u < E.rise + 0.3) e = Math.max(e, v);
      }
    }
    if (push) {
      x += dir[0] * push[q];
      y += dir[1] * push[q];
      z += dir[2] * push[q];
    }
    X[q] = x;
    Y[q] = y;
    Z[q] = z;
    H[q] = s;
    YW[q] = h;
    hot[q] = e;
  }
}
function writeTrack(G, k, D, base, jy, jp, jr, w1, w2, p1, p2, tone, sheen) {
  const { K, C, X, Y, Z, H, YW, hot, pmax, flash } = G,
    M = k.sway;
  let yaw = 0,
    prev = 0;
  for (let q = 0; q < K; q++) {
    const a = Math.max(0, q - 3),
      b = Math.min(K - 1, q + 3),
      dx = X[b] - X[a],
      dy = Y[b] - Y[a],
      dz = Z[b] - Z[a],
      hl = Math.hypot(dx, dz),
      t = q / BHZ;
    const ch = YW[q],
      dev = hl > 1e-3 ? cl(wrapA(Math.atan2(dx, dz) - ch), -0.7, 0.7) : 0;
    const y0 = ch + dev * 0.8 + jy + 0.07 * Math.sin(t * w1 + p2) + M[q * 4 + 3];
    yaw = q ? yaw + cl(wrapA(y0 - yaw), -0.25, 0.25) : y0;
    const turn = q ? (yaw - prev) * BHZ : 0;
    prev = yaw;
    const pit = pmax * Math.tanh((Math.atan2(dy, Math.max(hl, 0.05)) * 0.8) / pmax) + jp;
    const cv = C.curv(H[q]),
      roll = cl(-0.5 * turn - 2.5 * cv, -0.5, 0.5) + jr;
    const o8 = base + q * CH;
    D[o8] = X[q];
    D[o8 + 1] = Y[q];
    D[o8 + 2] = Z[q];
    D[o8 + 3] = yaw;
    D[o8 + 4] = pit;
    D[o8 + 5] = roll;
    D[o8 + 6] = 0.75 + 0.2 * Math.sin(t * w2 + p1) + 0.5 * hot[q];
    D[o8 + 7] = tone + flash * (hot[q] * 0.6 + Math.min(1, Math.abs(cv) * 5) * 0.5) * sheen;
  }
  for (let q = 1; q < K; q++) {
    const o8 = base + q * CH + 5;
    D[o8] = D[o8 - CH] + (D[o8] - D[o8 - CH]) * 0.3;
  }
}

export function buildSchool(W, S0) {
  const GR = S0.stream ? S0.river : S0.grow;
  const S = GR
    ? {
        ...S0,
        ext: S0.ext.map((e, i) => e * GR[i]),
        sep: (S0.sep ?? 0.7) * (S0.open || 1),
        r0: Math.max(S0.ext[1], S0.ext[2]),
      }
    : S0;
  const r = rng(S.seed || 1),
    T = W.T,
    K = Math.round(T * BHZ) + 1,
    C = S.course,
    n = S.n;
  const F = S.stream ? packStream(S, r) : packBody(S, r);
  const [A, B, Wd] = S.ext;
  const nk = Math.max(3, Math.round(n / (S.knot || 15))),
    knots = [];
  for (let i = 0; i < nk; i++) {
    const f = F[Math.floor(((i + r()) / nk) * n)];
    knots.push({ a: f.a, b: f.b, c: f.c });
  }
  for (let it = 0; it < 3; it++) {
    const acc = knots.map(() => [0, 0, 0, 0]);
    for (const f of F) {
      let bi = 0,
        bd = 1e9;
      for (let i = 0; i < nk; i++) {
        const k = knots[i],
          d = ((k.a - f.a) * 0.8) ** 2 + ((k.b - f.b) * 1.3) ** 2 + (k.c - f.c) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      f.k = bi;
      const q = acc[bi];
      q[0] += f.a;
      q[1] += f.b;
      q[2] += f.c;
      q[3]++;
    }
    acc.forEach((q, i) => {
      if (q[3]) {
        knots[i].a = q[0] / q[3];
        knots[i].b = q[1] / q[3];
        knots[i].c = q[2] / q[3];
      }
    });
  }
  const spread = S.spread ?? 0.26;
  for (const k of knots)
    Object.assign(k, {
      yaw: gauss(r) * spread * 0.7,
      pit: gauss(r) * 0.05,
      p: [r() * TAU, r() * TAU, r() * TAU],
      w: [0.35 + 0.4 * r(), 0.3 + 0.35 * r(), 0.3 + 0.4 * r()],
      amp: 0.6 + 0.8 * r(),
      tone: gauss(r) * 0.18,
      form: pickForm(S.forms, r),
      ev: [],
      roll: gauss(r) * 0.12,
    });
  const col = 0.45,
    G = new Map(),
    key = (i, j) => (i + 2000) * 4000 + j + 2000;
  for (const f of F) {
    const k = key(Math.floor(f.a / col), Math.floor(f.c / col));
    (G.get(k) || G.set(k, []).get(k)).push(f.b);
  }
  for (const f of F) {
    let m = 0;
    const ci = Math.floor(f.a / col),
      cj = Math.floor(f.c / col);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const c = G.get(key(ci + u, cj + v));
        if (c) for (const b of c) if (b > f.b + 0.05) m++;
      }
    f.shade = 1 - Math.exp(-m / 7);
  }
  const drift = S.drift ?? 0.16,
    flex = S.flex ?? 1,
    o = [0, 0, 0];
  const slot = (a, b, c, k, t, out) => {
    const s = S.sAt(t) + a + drift * k.amp * 1.3 * Math.sin(t * k.w[0] + k.p[0]);
    C.at(s, o);
    const h = C.yaw(s);
    const br = 1 + 0.08 * flex * Math.sin(t * 0.5 + a * 0.6),
      wave = 0.16 * flex * B * Math.sin(t * 0.9 + a * 0.7);
    const cc = c * br + drift * k.amp * Math.sin(t * k.w[2] + k.p[2]),
      bb = b * br + wave + drift * 0.6 * k.amp * Math.sin(t * k.w[1] + k.p[1]);
    out[0] = o[0] + Math.cos(h) * cc;
    out[1] = o[1] + bb;
    out[2] = o[2] - Math.sin(h) * cc;
    return s;
  };
  const P = [0, 0, 0];
  let reacts = 0;
  for (const M of W.bodies) {
    const R = M.span * 0.5 + (S.give ?? 1.2);
    let close = false;
    for (let t = 0; t <= T && !close; t += 1) {
      const m = W.body(M.b, t);
      C.at(S.sAt(t), o);
      if (Math.hypot(m[0] - o[0], m[1] - o[1], m[2] - o[2]) < A + R + 3) close = true;
    }
    if (!close) continue;
    for (const k of knots) {
      let best = 1e9,
        bt = -1,
        t0 = -1,
        t1 = -1;
      for (let t = 0; t <= T; t += 0.25) {
        slot(k.a, k.b, k.c, k, t, P);
        const m = W.body(M.b, t),
          d = Math.hypot(P[0] - m[0], (P[1] - m[1]) * 1.6, P[2] - m[2]);
        if (d < R) {
          if (t0 < 0) t0 = t;
          t1 = t;
        }
        if (d < best) {
          best = d;
          bt = t;
        }
      }
      if (t0 < 0) continue;
      const s = slot(k.a, k.b, k.c, k, bt, P),
        m = W.body(M.b, bt),
        h = C.yaw(s),
        lx = Math.cos(h),
        lz = -Math.sin(h);
      const lat = (P[0] - m[0]) * lx + (P[2] - m[2]) * lz,
        dy = P[1] - m[1],
        need = (R - best) * (0.7 + 0.5 * r()) + 0.3;
      const up = dy > 0.5 ? 1 : -1,
        side = Math.abs(lat) > 0.3 ? Math.sign(lat) : r() < 0.5 ? 1 : -1,
        sh = 0.25 + 0.4 * r();
      const amt = Math.min(need, 1.5);
      k.ev.push({
        t: t0 - 0.4 - 0.5 * r(),
        rise: 0.8 + 0.4 * r(),
        hold: Math.min(4, t1 - t0) + 0.4,
        fall: 2 + 1.5 * r(),
        x: lx * side * amt * sh,
        y: up * amt * (up > 0 ? 0.6 : 0.8),
        z: lz * side * amt * sh,
      });
      reacts++;
    }
  }
  for (const E of S.moves || [])
    for (const k of knots) {
      if (E.pick && !E.pick(k, r)) continue;
      const g = 0.6 + 0.8 * r();
      k.ev.push({
        t: E.t - (k.a / A) * 0.6 + 0.3 * r(),
        rise: E.rise || 1,
        hold: E.hold || 0.6,
        fall: (E.fall || 2.6) * (0.8 + 0.4 * r()),
        x: E.x * g,
        y: E.y * g,
        z: E.z * g,
      });
    }
  const D = new Float32Array(n * K * CH),
    L = new Float32Array(n),
    form = new Int16Array(n),
    seed = new Float32Array(n),
    shade = new Float32Array(n),
    hz = new Float32Array(n);
  const X = new Float64Array(K),
    Y = new Float64Array(K),
    Z = new Float64Array(K),
    H = new Float64Array(K),
    hot = new Float64Array(K);
  const gain = S.gain ?? 0,
    bright = S.bright ?? 0.12,
    pmax = S.pmax ?? 0.2;
  for (const k of knots) {
    const push = new Float64Array(K);
    let any = false;
    const dir = [0, 0, 0];
    for (let i = 0; i < K; i += 4) {
      slot(k.a, k.b, k.c, k, i / BHZ, P);
      const d = W.rock(P[0], P[1] - 0.3, P[2]),
        fl = W.floor(P[0], P[2]) + 0.9 - P[1];
      if (d < 1.2 || fl > 0) {
        any = true;
        if (d < 1.2) {
          const e = 0.8;
          dir[0] += W.rock(P[0] + e, P[1], P[2]) - W.rock(P[0] - e, P[1], P[2]);
          dir[1] += W.rock(P[0], P[1] + e, P[2]) - W.rock(P[0], P[1] - e, P[2]);
          dir[2] += W.rock(P[0], P[1], P[2] + e) - W.rock(P[0], P[1], P[2] - e);
        }
        if (fl > 0) dir[1] += 1;
        for (let j = i; j < Math.min(K, i + 4); j++) push[j] = Math.min(3, Math.max(1.2 - d, fl));
      }
    }
    if (any) {
      const l = Math.hypot(...dir) || 1,
        mx = push.map((_, i) => {
          let m = 0;
          for (let j = Math.max(0, i - 12); j < Math.min(K, i + 12); j++) m = Math.max(m, push[j]);
          return m;
        });
      k.push = blur(mx, 10, 2);
      k.dir = dir.map((v) => v / l);
    }
  }
  const SA = Float64Array.from({ length: K }, (_, q) => S.sAt(q / BHZ));
  const G2 = {
    K,
    C,
    SA,
    X,
    Y,
    Z,
    H,
    YW: new Float64Array(K),
    hot,
    o,
    brK: 0.08 * flex,
    wvK: 0.16 * flex * B,
    pmax,
    flash: S.flash ?? 0.5,
  };
  for (const k of knots) k.sway = knotSway(k, K, drift);
  for (let i = 0; i < n; i++) {
    const f = F[i],
      k = knots[f.k];
    L[i] = S.L * (1 + (S.sizeV ?? 0.13) * cl(gauss(r), -2, 2.2));
    form[i] = r() < 0.7 ? k.form : pickForm(S.forms, r);
    seed[i] = r();
    shade[i] = f.shade;
    hz[i] = 2.6 + 1.2 * r();
    const jy = k.yaw + gauss(r) * spread * (f.edge ? 1.0 : 0.6),
      jp = k.pit + gauss(r) * 0.05,
      jr = k.roll + gauss(r) * 0.1;
    const p1 = r() * TAU,
      p2 = r() * TAU,
      w1 = 0.5 + 0.7 * r(),
      w2 = 0.4 + 0.6 * r(),
      g = 0.85 + 0.3 * r(),
      lag = 0.2 * r();
    const silver = r() < bright;
    const tone =
      gain + k.tone + gauss(r) * 0.3 + (silver ? 1.0 + 0.5 * r() : -0.1) - 0.6 * f.shade + 0.25 + (f.edge ? 0.15 : 0);
    const own = 0.07 + 0.06 * r();
    swimTrack(G2, f, k, own, w1, w2, p1, p2, g, lag);
    writeTrack(G2, k, D, i * K * CH, jy, jp, jr, w1, w2, p1, p2, tone, seed[i] > 0.55 ? 1 : 0.3);
  }
  return { id: S.id, n, K, D, L, form, seed, shade, hz, reacts, at: (t) => C.at(S.sAt(t)), r: S.r0 ?? Math.max(B, Wd) };
}

export function layKeys(g) {
  if (g.byKey) return;
  const was = g.D;
  g.D = byKey(was, g.n, g.K, CH);
  g.byKey = true;
  if (g.keysHeld) fishKeys(g, CH).hold(g, was.subarray(0, g.n * g.K * CH));
}

export function emit(g, t, out, start, st, flat = false) {
  const x = cl(t * BHZ, 0, g.K - 1.0001),
    k = x | 0,
    u = x - k,
    D = g.D,
    L = g.L,
    S = g.seed,
    H = g.hz,
    Sh = g.shade,
    next = g.n * CH;
  for (let i = 0, a = k * next, o = start * st; i < g.n; i++, a += CH, o += st) {
    const b = a + next;
    out[o] = D[a] + (D[b] - D[a]) * u;
    out[o + 1] = D[a + 1] + (D[b + 1] - D[a + 1]) * u;
    out[o + 2] = D[a + 2] + (D[b + 2] - D[a + 2]) * u;
    out[o + 3] = L[i];
    const dy = D[b + 3] - D[a + 3],
      y = D[a + 3] + dy * u,
      p = D[a + 4] + (D[b + 4] - D[a + 4]) * u,
      cp = 1 - 0.5 * p * p;
    out[o + 4] = Math.sin(y) * cp;
    out[o + 5] = p - (p * p * p) / 6;
    out[o + 6] = Math.cos(y) * cp;
    out[o + 7] = D[a + 5] + (D[b + 5] - D[a + 5]) * u;
    const ph = (t * H[i] + S[i] * 10) * TAU;
    out[o + 8] = turn(ph);
    out[o + 9] = D[a + 6] + (D[b + 6] - D[a + 6]) * u;
    out[o + 10] = cl(dy * BHZ * 0.8, -1.5, 1.5);
    out[o + 11] = turn(ph * 0.5);
    out[o + 12] = 0.8;
    out[o + 13] = 0.5;
    out[o + 20] = turn((t * 1.7 + S[i]) * TAU);
    out[o + 21] = D[a + 7] + (D[b + 7] - D[a + 7]) * u;
    if (flat) out[o + 21] += 0;
    out[o + 22] = Sh[i];
  }
}
