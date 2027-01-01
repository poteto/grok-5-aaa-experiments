import { FIELD, RAD, UV_STEP, CUFF } from './folds.js';
import * as F from '../l2/feat-suit.js';
import { SPAN, CLEAR } from './l2-suitgeo-clear.js';
const TAU = Math.PI * 2,
  PI = Math.PI,
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  bell = (x, w) => Math.exp(-(x / w) * (x / w)),
  wrap = (t) => t - TAU * Math.round(t / TAU),
  lim = (x, m) => (m > 1e-5 ? m * Math.tanh(x / m) : 0),
  knee = (x, m) => {
    if (m <= 1e-5) return 0;
    const a = Math.abs(x),
      k = m * 0.6;
    return a <= k ? x : Math.sign(x) * (k + (m - k) * Math.tanh((a - k) / (m - k)));
  },
  TEX = 0.005,
  GAIN = 0.016 * (globalThis.__cfg?.midStrength ?? 1),
  BEND = { a: [0.8, 0.6, 0.9, 0.85, 0.7, 0.6, 0.45, 0.4, 0.2], b: [0.7, 0.62, 0.9, 1, 0.3, 0.3, 0.76, 0.5, 0.45] },
  A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function grid(a, nu, nv, x, y) {
  const fx = x * nu - 0.5,
    fy = Math.min(nv - 1, Math.max(0, y * nv - 0.5)),
    ix = Math.floor(fx),
    iy = Math.min(nv - 2, Math.floor(fy)),
    tx = fx - ix,
    ty = fy - iy,
    i0 = ((ix % nu) + nu) % nu,
    i1 = (i0 + 1) % nu,
    o = iy * nu;
  return (a[o + i0] * (1 - tx) + a[o + i1] * tx) * (1 - ty) + (a[o + nu + i0] * (1 - tx) + a[o + nu + i1] * tx) * ty;
}
function blur(a, nu, nv, k) {
  const t = new Float32Array(a.length),
    o = new Float32Array(a.length),
    s = 1 / (2 * k + 1);
  for (let j = 0; j < nv; j++) {
    const r = j * nu;
    let acc = 0;
    for (let i = -k; i <= k; i++) acc += a[r + ((i + nu) % nu)];
    for (let i = 0; i < nu; i++)
      ((t[r + i] = acc * s), (acc += a[r + ((i + k + 1) % nu)] - a[r + ((i - k + nu) % nu)]));
  }
  const row = (j) => (j < 0 ? 0 : j >= nv ? nv - 1 : j) * nu;
  for (let i = 0; i < nu; i++) {
    let acc = 0;
    for (let j = -k; j <= k; j++) acc += t[row(j) + i];
    for (let j = 0; j < nv; j++) ((o[j * nu + i] = acc * s), (acc += t[row(j + k + 1) + i] - t[row(j - k) + i]));
  }
  return o;
}
const soft2 = (a, nu, nv, k) => blur(blur(a, nu, nv, k), nu, nv, k);
function free(r, s, th) {
  if (r === 0) {
    const dx = Math.max(Math.abs(Math.abs(wrap(th)) * RAD[0] - 0.258) - 0.075, 0),
      dy = Math.max(1.355 - s, 0);
    return ss(1.05, 1.1, s) * ss(1.46, 1.4, s) * ss(0.026, 0.065, Math.hypot(dx, dy));
  }
  if (r <= 2)
    return ss(0.075, 0.11, s) * ss(CUFF.arm[0] + 0.004, CUFF.arm[0] - 0.03, s) * ss(0.014, 0.05, Math.abs(s - 0.156));
  let m = ss(0.1, 0.17, s) * ss(CUFF.leg[0] + 0.004, CUFF.leg[0] - 0.03, s);
  return (r === 4 && (m *= ss(0.8, 1.4, Math.hypot(Math.abs(wrap(th - 1.3)) / 0.75, (s - 0.1) / 0.1))), m);
}
const crook = (r, s, th) =>
    r === 0
      ? 1
      : 1 -
        0.5 *
          (r <= 2
            ? bell(s - 0.3, 0.05) * ss(0.2, 0.9, Math.cos(th - 0.2))
            : bell(s - 0.43, 0.05) * ss(0.3, 0.9, -Math.cos(th))),
  prof = (q) => (bell(q - 1.5, 1.25) + 0.4 * bell(q + 1.4, 1) - 0.75 * bell(q, 0.85)) * ss(4.5, 3.2, Math.abs(q));
function joint(r, s, th) {
  if (r === 0) {
    const a = Math.abs(wrap(th));
    return s < 1.2 || (s > 1.26 && s < 1.4 && a > 0.85 && a < 2.3);
  }
  return r <= 2
    ? (s > 0.07 && s < 0.13) || (s > 0.23 && s < 0.37) || s > 0.41
    : (s > 0.35 && s < 0.51) || s > 0.51 || (s < 0.26 && wrap(th) < 0.1 && wrap(th) > -1.8);
}
const COUNT = [10, 7, 7, 9, 9];
function strokes(r, bend = BEND.a) {
  const R = RAD[r],
    C = R * TAU,
    cand = [];
  for (const k of FIELD[r]) {
    if (k.fine || !joint(r, k.s, k.th)) continue;
    const a =
      k.amp *
      (k.rest + Math.max(0, k.gain) * Math.max(bend[k.ch], 0.45) * 0.9 + Math.min(0, k.gain) * bend[k.ch] * 0.4);
    cand.push({
      x: k.th * R,
      y: k.s,
      c: k.c,
      n: k.n,
      len: k.len * 1.3,
      a,
      bow: k.bow,
      flip: k.flip,
      skew: k.skew * 0.5,
    });
  }
  for (const w2 of F.WRINKLES?.[r] || [])
    joint(r, w2[1], w2[0] / R) &&
      cand.push({
        x: w2[0],
        y: w2[1],
        c: w2[2],
        n: w2[3],
        len: w2[4] * 1.3,
        a: w2[6] * 2.2,
        bow: w2[7],
        flip: 1,
        skew: 0.2,
      });
  cand.sort((p, q) => q.a - p.a);
  const gap = r === 0 ? 0.09 : r <= 2 ? 0.055 : 0.07,
    w = r === 0 ? 0.019 : r <= 2 ? 0.014 : 0.017,
    L = [];
  for (const k of cand) {
    if (L.length >= COUNT[r]) break;
    L.some((o) => {
      let dx = k.x - o.x;
      return ((dx -= C * Math.round(dx / C)), Math.hypot(dx * 0.7, k.y - o.y) < gap);
    }) || L.push({ ...k, w, a: 0.8 + 0.3 * sat((k.a - 0.005) / 0.005) });
  }
  return L;
}
const THICK = [2.5, 5.5, 8, 6.5, 3, 2, 0, 2.2, 0],
  STIFF = [0.6, 0.8, 0.9, 0.85, 0.6, 0.6, 1, 0.7, 1],
  ZIPS = [
    [
      [0.29, 1.198],
      [0.39, 1.16],
      [0.52, 1.131],
      [0.69, 1.08],
    ],
    [
      [0.022, 0.362],
      [0.026, 0.45],
    ],
    [
      [0.022, 0.362],
      [0.026, 0.45],
    ],
  ];
function sheet(r, tex) {
  const R = RAD[r],
    C = R * TAU,
    [s0, s1] = SPAN[r],
    nu = Math.round(C / tex),
    nv = Math.round((s1 - s0) / tex),
    X = (i) => (i + 0.5) / nu,
    Y = (j) => (j + 0.5) / nv,
    sOf = (j) => s0 + Y(j) * (s1 - s0),
    uOf = (i) => (X(i) - 0.5) * C,
    each = (cx, cs, eu, es, f) => {
      const j0 = Math.max(0, Math.floor((cs - es - s0) / tex)),
        j1 = Math.min(nv - 1, Math.ceil((cs + es - s0) / tex)),
        w = Math.min(nu, Math.ceil(((2 * eu) / C) * nu) + 1),
        i0 = Math.floor(((cx - eu) / C + 0.5) * nu);
      for (let j = j0; j <= j1; j++)
        for (let q = 0; q < w; q++) {
          const i = (((i0 + q) % nu) + nu) % nu;
          let dx = uOf(i) - cx;
          ((dx -= C * Math.round(dx / C)), f(j * nu + i, dx, sOf(j) - cs, i, j));
        }
    };
  return { R, C, s0, s1, nu, nv, n: nu * nv, X, Y, sOf, uOf, each, Z: () => new Float32Array(nu * nv) };
}
function features(r, lead, g, e, es, seam, shape) {
  const side = r === 2 || r === 4 ? 2 : 1,
    mx = r === 0 ? 1.45 : side === 2 ? -1 : 1,
    my = r === 0 ? 1 : -1,
    nc = Math.round(g.C / 0.045);
  (F.FEATURES?.[(r + 1) >> 1] || [])
    .filter((q) => !(q[4] >> 4) || q[4] >> 4 === side)
    .forEach((q, n) => {
      const k = q[4] & 15;
      if (k === 7 && !lead) return;
      const p = k === 3 ? q[5] : k === 5 ? q[6] || q[5] + 64 * (q[5] > 0) : q[5],
        m = k === 0 ? es : e;
      g.each(q[0], q[1], q[2] / Math.abs(mx) + m, q[3] + m, (id, dx, dy, i, j) => {
        let qx = dx * mx,
          qy = dy * my,
          hx = q[2],
          hy = q[3],
          rad = Math.min(0.008, Math.min(hx, hy) * 0.5);
        if (k === 0) {
          const vert = hy > hx,
            w = 2 * Math.min(hx, hy),
            d = (vert ? qx : qy) + w / 2;
          seam(
            id,
            d,
            w,
            vert ? g.sOf(j) : (g.uOf(i) * nc * 0.045) / g.C,
            vert ? 1 - ss(hy - 0.03, hy, Math.abs(dy)) : 1,
            n * 2 + (d > 0 ? 1 : 0),
            vert ? 0 : nc,
          );
          return;
        }
        if ((k === 8 && p < 0.5 && (rad = hx), k === 5 && p > 7 && p < 64)) {
          const nx = p % 8,
            ny = Math.floor(p / 8),
            cx = (hx * 2) / nx,
            cy = (hy * 2) / ny;
          ((qx = qx + hx - (Math.min(nx - 1, Math.max(0, Math.floor((qx + hx) / cx))) + 0.5) * cx),
            (qy = qy + hy - (Math.min(ny - 1, Math.max(0, Math.floor((qy + hy) / cy))) + 0.5) * cy),
            (hx = cx / 2 - 0.005),
            (hy = cy / 2 - 0.006),
            (rad = 0.004));
        }
        const ex = Math.abs(qx) - hx + rad,
          ey = Math.abs(qy) - hy + rad;
        shape(
          id,
          Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) + Math.min(Math.max(ex, ey), 0) - rad - (k === 8 ? 0.003 : 0),
          k,
          qx,
          qy,
          hx,
          hy,
          p,
        );
      });
    });
}
function trims(r, g, e, f) {
  const { R, C, each, sOf, uOf } = g;
  (F.TRIM?.[r] || []).forEach((q, qi) => {
    if (q[0] & 2) return;
    const rnd = q[0] & 1,
      a0 = q[2],
      a1 = q[3],
      sg = q[1] < 0 ? -1 : 1,
      sp = (a1 - a0) / 11,
      nc = rnd ? Math.round(C / 0.045) : 0;
    for (let b = 0; b < 11; b++) {
      const c0 = q[4 + b],
        c1 = q[5 + b],
        am = a0 + (b + 0.5) * sp,
        cm = (c0 + c1) / 2,
        end = b % 10 ? 0 : e,
        [cx, cs, eu, es] = rnd
          ? [am * R, cm, (sp * R) / 2 + end, Math.abs(c1 - c0) / 2 + e + 0.02]
          : [cm * R, am, (Math.abs(c1 - c0) * R) / 2 + e + 0.02, sp / 2 + end];
      each(cx, cs, eu, es, (id, dx, dy, i, j) => {
        const a = am + (rnd ? dx / R : dy),
          t = (a - a0) / sp - b;
        if ((t < 0 && b) || (t >= 1 && b < 10)) return;
        const ov = Math.max(a0 - a, a - a1, 0) * (rnd ? R : 1);
        if (ov > e) return;
        const c = c0 + (c1 - c0) * sat(t),
          d =
            sg *
            (rnd
              ? (sOf(j) - c) / Math.hypot(1, (c1 - c0) / (sp * R))
              : (wrap(uOf(i) / R - c) * R) / Math.hypot(1, ((c1 - c0) * R) / sp));
        f(id, d, rnd ? ((a - a0) * R * nc * 0.045) / C : a - a0, ov, 200 + qi * 2 + (d > 0 ? 1 : 0), nc);
      });
    }
  });
}
const gather = (al, o, seed, nc) => (o > 0 && o < 0.07 && F.gather ? F.gather(al, o, seed, nc) : 0);
function pack(H, V) {
  const Q = new Float32Array(H.length * 2);
  for (let i = 0; i < H.length; i++) ((Q[i * 2] = H[i]), (Q[i * 2 + 1] = V[i]));
  return Q;
}
function sample(Q, nu, nv, x, y, ch) {
  const fx = x * nu - 0.5,
    fy = Math.min(nv - 1, Math.max(0, y * nv - 0.5)),
    ix = Math.floor(fx),
    iy = Math.min(nv - 2, Math.floor(fy)),
    tx = fx - ix,
    ty = fy - iy,
    i0 = ((ix % nu) + nu) % nu,
    a = (iy * nu + i0) * 2 + ch,
    b = (iy * nu + ((i0 + 1) % nu)) * 2 + ch,
    c = nu * 2;
  return (Q[a] * (1 - tx) + Q[b] * tx) * (1 - ty) + (Q[a + c] * (1 - tx) + Q[b + c] * tx) * ty;
}
const cache = new Map();
function bake(r, who, lead) {
  const key = r + who + lead;
  if (cache.has(key)) return cache.get(key);
  const g = sheet(r, TEX),
    { R, C, s0, s1, nu, nv, n, X, Y, sOf, uOf, each, Z } = g,
    [cu, cv, code] = CLEAR[r],
    bits = Uint8Array.from(code, (c) => {
      const b = A64.indexOf(c);
      return who === 'b' ? b & 7 : b >> 3;
    }),
    fr = Float32Array.from(bits, (b) => (b === 0 ? 0 : b === 1 ? 0.45 : 1)),
    up = Float32Array.from(bits, (b) => Math.max(0, b - 2) / 5),
    H = Z(),
    S = Z(),
    V = Z(),
    M = Z(),
    U = Z(),
    st = Z(),
    flat = Z(),
    held = Z();
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const id = j * nu + i;
      ((M[id] = free(r, sOf(j), uOf(i) / R) * ss(0.15, 0.9, grid(fr, cu, cv, X(i), Y(j)))),
        (U[id] = grid(up, cu, cv, X(i), Y(j))));
    }
  const E = 0.005;
  (features(
    r,
    lead,
    g,
    0.05,
    0.07,
    (id, d, w, al, k, seed, nc) => {
      const t = ss(-E, E, d) * (1 - ss(w - E, w + E * 1.5, d)),
        gr = bell(d + 0.008, 0.006),
        o = Math.max(-d, d - w, 0);
      ((S[id] += (THICK[0] * 0.001 * t - 0.0012 * gr) * k),
        (V[id] = Math.max(V[id], gr * k)),
        (st[id] = Math.max(st[id], STIFF[0] * k * (1 - ss(0.004, 0.04, o)))),
        (H[id] += 0.25 * k * gather(al, o, seed, nc)));
    },
    (id, d, k, qx, qy, hx, hy, p) => {
      const A = THICK[k] * 0.001,
        hard = !A,
        m = ss(E, -E, d),
        inn = ss(0.004, 0.018, -d);
      if (hard) {
        ((flat[id] = Math.max(flat[id], 1 - ss(k === 8 ? 0.015 : 0.008, 0.05, d))),
          (st[id] = Math.max(st[id], flat[id])));
        return;
      }
      let t = A;
      if (k === 1) t = A * (0.55 + 0.45 * sat(0.5 - qy / (2 * hy))) + 0.0015 * inn;
      else if (k === 2) {
        const c = hy * 0.3 - qy;
        t =
          A * 0.75 +
          0.004 * ss(0, 0.035, -d) * ss(0, 0.01, c) +
          0.003 * ss(0.005, -0.005, c) -
          0.003 * bell(c - 0.008, 0.006);
      } else if (k === 3) {
        const c = (qy + hy) / p - Math.floor((qy + hy) / p);
        t = A * 0.7 + 0.004 * Math.sin(PI * c) ** 0.7 * inn;
      } else (k === 4 || k === 5) && (t = A + 0.001 * inn);
      const dip = bell(d - 0.009, 0.007) * (1 - m) * (k === 5 ? 0.4 : 1);
      ((S[id] += t * m - 0.0012 * dip * Math.min(1, A / 0.005)),
        (V[id] = Math.max(V[id], dip * 0.7)),
        (st[id] = Math.max(st[id], STIFF[k] * (1 - ss(0, 0.04, d)))));
    },
  ),
    trims(r, g, 0.075, (id, d, al, ov, seed, nc) => {
      const o = Math.hypot(Math.max(-d - 0.004, d - 0.014, 0), ov);
      ((held[id] = Math.max(held[id], 1 - ss(0.004, 0.05, o))),
        (flat[id] = Math.max(flat[id], 1 - ss(0.003, 0.02, o))),
        (H[id] += 0.25 * (1 - ss(0, 0.02, ov)) * gather(al, Math.max(-d, d - 0.012, 0) - 0.002, seed, nc)));
    }));
  const zp = ZIPS[r] || [];
  for (let z = 0; z + 1 < zp.length; z++) {
    const [ax, ay] = zp[z],
      bx = zp[z + 1][0] - ax,
      by = zp[z + 1][1] - ay,
      l2 = bx * bx + by * by;
    each(ax + bx / 2, ay + by / 2, Math.abs(bx) / 2 + 0.07, Math.abs(by) / 2 + 0.07, (id, dx, dy) => {
      const px = dx + bx / 2,
        py = dy + by / 2,
        t = sat((px * bx + py * by) / l2),
        d = Math.hypot(px - bx * t, py - by * t);
      ((held[id] = Math.max(held[id], 1 - ss(0.02, 0.065, d))),
        (flat[id] = Math.max(flat[id], 1 - ss(0.018, 0.04, d))));
    });
  }
  const P = Z();
  for (const k of strokes(r, BEND[who]))
    each(
      k.x,
      k.y,
      Math.abs(k.c) * k.len + Math.abs(k.bow) * k.len + 4.5 * k.w,
      Math.abs(k.n) * k.len + Math.abs(k.bow) * k.len + 4.5 * k.w,
      (id, x, y) => {
        const u = (x * k.c + y * k.n) / k.len;
        if (u >= 1 || u <= -1) return;
        const e = 1 - u * u,
          q = (k.flip * (-x * k.n + y * k.c - k.bow * k.len * (u * u - 0.3))) / (k.w * (0.7 + 0.3 * e));
        q > 4.5 || q < -4.5 || (P[id] += prof(q) * e * e * (3 - 2 * e) * (1 + k.skew * u) * k.a);
      },
    );
  const max = 0.012,
    sb = soft2(st, nu, nv, 2),
    Sb = blur(S, nu, nv, 1),
    Ub = soft2(U, nu, nv, 4),
    open = Z();
  for (let i = 0; i < n; i++) open[i] = M[i] * (1 - Math.max(held[i], flat[i], st[i] * 0.7));
  const swell = soft2(open, nu, nv, r ? 4 : 6),
    T = Z();
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const id = j * nu + i;
      if (M[id] <= 0) continue;
      const c = crook(r, sOf(j), uOf(i) / R) * (1 - sb[id]),
        f = lim((P[id] * (1 - held[id]) + H[id] * (1 - flat[id])) * GAIN * c, max * 1.3);
      T[id] = f + 0.004 * ss(0.3, 1, swell[id]) * (1 - held[id]);
    }
  const Ts = blur(T, nu, nv, 1),
    avg = soft2(Ts, nu, nv, 10),
    cov = soft2(M, nu, nv, 10),
    O = Z();
  for (let i = 0; i < n; i++) {
    const m = M[i];
    if (m <= 0) continue;
    const cap = Math.min(U[i] + 0.15, Ub[i]) * max;
    let h =
      Ts[i] -
      (0.8 * avg[i]) / Math.max(cov[i], 0.3) -
      (1 - Ub[i]) * 0.002 * swell[i] +
      knee(Sb[i], max) * (0.4 + 0.6 * Ub[i]);
    ((h = h > 0 ? knee(h, cap) : knee(h, max * 0.8)), (O[i] = h * m * (1 - flat[i])));
  }
  const near = blur(O, nu, nv, 3),
    K = Z();
  for (let i = 0; i < n; i++)
    ((K[i] = M[i] * (1 - flat[i])), (V[i] = sat(Math.max(V[i] * 0.5 * K[i], (near[i] - O[i]) * 110))));
  const B = { Q: pack(O, V), K, nu, nv, s0, s1, C, r, lead };
  return (cache.set(key, B), B);
}
function fine(B) {
  if (B.fine) return B.fine;
  const g = sheet(B.r, 0.0016),
    { nu, nv, n, X, Y } = g,
    H = g.Z(),
    V = g.Z(),
    stitch = (d) => (d > 0.006 || d < -0.006 ? 0 : -6e-4 * bell(d, 0.0022));
  features(
    B.r,
    B.lead,
    g,
    0.012,
    0.012,
    (id, d, w, al, k) => {
      const gr = bell(d + 0.003, 0.003);
      ((H[id] +=
        k * (8e-4 * ss(-0.003, 0.003, d) * (1 - ss(w - 0.003, w + 0.003, d)) - 0.001 * gr + stitch(d - w + 0.004))),
        (V[id] = Math.max(V[id], gr * k)));
    },
    (id, d, k, qx, qy, hx, hy, p) => {
      if (!THICK[k] || d > 0.012) return;
      const w = k === 4 || k === 5 || k === 7 ? 0.6 : 1,
        gr = bell(d - 0.004, 0.003);
      let h = w * (8e-4 * bell(d + 0.003, 0.003) - 8e-4 * gr + stitch(d + 0.008));
      if (d < -0.008)
        if (k === 3) {
          const c = (qy + hy) / p - Math.floor((qy + hy) / p);
          h -= 0.0015 * bell(Math.min(c, 1 - c) * p, 0.004);
        } else if (k === 2) {
          const c = hy * 0.3 - qy;
          h += -0.0018 * bell(c - 0.004, 0.0035) + stitch(c + 0.006);
        } else k === 1 && (h += stitch(d + 0.014));
      ((H[id] += h), (V[id] = Math.max(V[id], gr * 0.8 * w)));
    },
  );
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const id = j * nu + i;
      if (!H[id] && !V[id]) continue;
      const m = grid(B.K, B.nu, B.nv, X(i), Y(j));
      ((H[id] = lim(H[id], 0.003) * m), (V[id] *= m * 0.6));
    }
  return ((B.K = null), (B.fine = { Q: pack(H, V), nu, nv }));
}
function bodyField(who, lead = who === 'a') {
  const B = [],
    at = (u, v, edge, ch) => {
      const r = Math.floor((v + 4) / UV_STEP) - 1;
      if (r < 0 || r > 4) return 0;
      const b = (B[r] ||= bake(r, who, lead)),
        x = u / b.C + 0.5,
        y = (v - (r + 1) * UV_STEP - b.s0) / (b.s1 - b.s0),
        h = sample(b.Q, b.nu, b.nv, x, y, ch);
      if (!(edge < 0.0035)) return h;
      const q = b.fine || fine(b),
        g = sample(q.Q, q.nu, q.nv, x, y, ch) * sat((0.0035 - edge) / 0.0015);
      return ch ? Math.max(h, g) : h + g;
    };
  return { h: (u, v, edge) => at(u, v, edge, 0), cav: (u, v, edge) => at(u, v, edge, 1) };
}
export { bodyField };
