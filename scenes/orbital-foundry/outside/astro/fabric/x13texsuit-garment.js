const TAU = Math.PI * 2;
const { abs, min, max, sin, cos, floor, ceil, sqrt, atan2, hypot } = Math;
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const OUT = 1024;

export const CHARTS = [
  ['arm', 0, 0.56, -0.1, 0.6, 1, 1.8],
  ['arm', 1, 0.56, -0.1, 0.6, 1, 1.8],
  ['leg', 0, 0.75, -0.12, 1.0, 1.4, 1.9],
  ['leg', 1, 0.75, -0.12, 1.0, 1.4, 1.9],
  ['brief', 0, 1.2, -0.04, 0.4, 1.4, 1.0],
  ['torso', 0, 1.2, 0.11, 0.48, 1.25, 1.0],
  ['scye', 0, 0.82, 0.05, 0.08, 1, 1.3],
];
export const LAYER = [0, 1, 2, 3, 4, 5, 7];
function chart(C, v0, Hh, S, seed, W, Ht) {
  const n = W * Ht,
    sx = C / W,
    sy = Hh / Ht;
  const Hf = new Float32Array(n),
    Tf = new Float32Array(n),
    Hs = new Float32Array(n),
    Ts = new Float32Array(n),
    Hold = new Float32Array(n);
  const R = rng(seed),
    r = (a = 0, b = 1) => a + (b - a) * R();
  const e = max(0.0018 * S, max(sx, sy) * 1.3);
  const box = (x0, y0, x1, y1, fn) => {
    const i0 = floor(x0 / sx),
      i1 = min(i0 + W - 1, ceil(x1 / sx)),
      j0 = max(0, floor((y0 - v0) / sy)),
      j1 = min(Ht - 1, ceil((y1 - v0) / sy));
    const s0 = ((i0 % W) + W) % W;
    for (let j = j0; j <= j1; j++) {
      const y = v0 + (j + 0.5) * sy,
        o = j * W;
      for (let i = i0, ii = s0; i <= i1; i++) {
        fn((i + 0.5) * sx, y, o + ii);
        if (++ii === W) ii = 0;
      }
    }
  };
  let Z = 0,
    Q = 0;
  const prof = (q, A, B, Cc) => {
    if (q < 0) {
      const x = 1 + q / A;
      if (x <= 0) {
        Z = Q = 0;
        return;
      }
      Z = x * x * (2.2 - 1.2 * x);
      Q = 0.16 * x * x;
    } else if (q < B) {
      const x = q / B,
        y = x * x * (3 - 2 * x) * 0.6 + x * 0.4;
      Z = 1 - 1.5 * y;
      Q = 0.16 - 0.76 * y;
    } else {
      const x = 1 - (q - B) / Cc;
      if (x <= 0) {
        Z = Q = 0;
        return;
      }
      Z = -0.5 * x * x * (1.6 - 0.6 * x);
      Q = -0.6 * x * x;
    }
  };
  const FL = new Float32Array(1024),
    FE = new Float32Array(130),
    FO = new Float32Array(130);
  for (let i = 0; i < 512; i++) {
    prof(-2.6 + ((i + 0.5) / 512) * 5.5, 2.6, 1.1, 1.8);
    FL[i * 2] = Z;
    FL[i * 2 + 1] = Q;
  }
  const FC = new Float32Array(1024);
  for (let i = 0; i < 512; i++) {
    const q = -2.6 + ((i + 0.5) / 512) * 5.5;
    let z, c;
    if (q < 0) {
      const x = 1 + q / 2.6;
      z = x * x * (2.4 - 1.4 * x);
      c = 0.1 * x * x * x - 0.12 * x * (1 - x) * 2;
    } else if (q < 0.7) {
      const x = q / 0.7,
        y = x * x * (3 - 2 * x) * 0.5 + x * 0.5;
      z = 1 - 1.6 * y;
      c = 0.1 - 0.7 * y;
    } else {
      const x = 1 - (q - 0.7) / 2.2;
      z = -0.6 * x * x * (1.5 - 0.5 * x);
      c = -0.6 * (0.4 * x ** 5 + 0.6 * x * x);
    }
    FC[i * 2] = z;
    FC[i * 2 + 1] = c;
  }
  function fold(x, y, a, len, w, h, o = {}) {
    const ca = cos(a),
      sa = sin(a),
      bend = (o.bend ?? r(-0.07, 0.07)) * len,
      flip = o.flip ?? (R() < 0.5 ? -1 : 1);
    const root = o.root ?? 0,
      tk = (o.tone ?? 1) * min(1.2, h / (w * 0.4)),
      A = 2.6,
      B = 1.1,
      Cc = 1.8;
    const wob = r(0, TAU),
      wa = w * 0.25,
      X = o.crisp ? FC : FL,
      E = FE,
      kd = 512 / (A + B + Cc);
    for (let i = 0; i <= 128; i++) {
      const t = i / 128,
        up = root ? (root + (1 - root) * sm(0, 0.3, t)) * sm(0, 0.14, t) : sm(0, 0.4, t);
      E[i] = up * (1 - sm(root ? 0.25 : 0.45, 1, t));
      FO[i] = bend * 4 * t * (1 - t) + wa * sin(t * 5 + wob);
    }
    const reach = w * 3.0 + abs(bend),
      ex = x + ca * len,
      ey = y + sa * len;
    const j0 = max(0, floor((min(y, ey) - reach - v0) / sy)),
      j1 = min(Ht - 1, ceil((max(y, ey) + reach - v0) / sy));
    const lo = min(x, ex) - reach,
      hi = max(x, ex) + reach;
    for (let j = j0; j <= j1; j++) {
      const py = v0 + (j + 0.5) * sy,
        qy = py - y;
      let xa = lo,
        xb = hi;
      if (abs(sa) > 0.2) {
        const xc = x + (qy * ca) / sa,
          hw = reach / abs(sa);
        xa = max(lo, xc - hw);
        xb = min(hi, xc + hw);
      }
      if (abs(ca) > 0.2) {
        const x0 = x + (-qy * sa) / ca,
          x1 = x + (len - qy * sa) / ca;
        xa = max(xa, min(x0, x1));
        xb = min(xb, max(x0, x1));
      }
      if (xb <= xa) continue;
      const i0 = floor(xa / sx),
        i1 = min(i0 + W - 1, ceil(xb / sx)),
        row = j * W;
      for (let i = i0, ii = ((i0 % W) + W) % W; i <= i1; i++, ii = ii + 1 === W ? 0 : ii + 1) {
        const qx = (i + 0.5) * sx - x,
          t = (qx * ca + qy * sa) / len;
        if (t <= 0 || t >= 1) continue;
        const ft = t * 128,
          ti = ft | 0,
          u = ft - ti,
          env = E[ti] + (E[ti + 1] - E[ti]) * u,
          c = (-qx * sa + qy * ca - FO[ti] - (FO[ti + 1] - FO[ti]) * u) * flip;
        const fi = (c / (w * (0.4 + 0.6 * env)) + A) * kd - 0.5;
        if (fi <= 0 || fi >= 511) continue;
        const xi = (fi | 0) * 2,
          g = fi - (fi | 0);
        Hf[row + ii] += h * env * (X[xi] + (X[xi + 2] - X[xi]) * g);
        Tf[row + ii] += tk * env * (X[xi + 1] + (X[xi + 3] - X[xi + 1]) * g);
      }
    }
  }
  function path(pts, closed = false) {
    const P = [],
      g = (i) => pts[cl(i, 0, pts.length - 1)];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2),
        m = max(1, ceil(hypot(c[0] - b[0], c[1] - b[1]) / 0.008));
      for (let s = 0; s < m; s++) {
        const t = s / m,
          f = (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
        P.push([f(0), f(1)]);
      }
    }
    P.push(pts[pts.length - 1]);
    const T = [0];
    for (let i = 1; i < P.length; i++) T.push(T[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const L = T[T.length - 1];
    const at = (t) => {
      t = closed ? ((t % L) + L) % L : cl(t, 0, L);
      let lo = 0,
        hi = T.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (T[m] <= t) lo = m;
        else hi = m;
      }
      const l = T[hi] - T[lo] || 1e-6,
        f = (t - T[lo]) / l,
        ux = (P[hi][0] - P[lo][0]) / l,
        uy = (P[hi][1] - P[lo][1]) / l;
      return [P[lo][0] + (P[hi][0] - P[lo][0]) * f, P[lo][1] + (P[hi][1] - P[lo][1]) * f, ux, uy];
    };
    return { P, T, L, at, closed };
  }
  const ring = (v, wav = 0.003, k = 3) => {
    const p1 = r(0, TAU),
      p2 = r(0, TAU),
      f = (u) => v + wav * (sin(((k * u) / C) * TAU + p1) + 0.4 * sin((((k + 2) * u) / C) * TAU + p2));
    const p = path(
      Array.from({ length: 41 }, (_, i) => [(i / 40) * C, f((i / 40) * C)]),
      true,
    );
    p.f = f;
    return p;
  };
  let D = null,
    TT = null,
    hit = null,
    CD = null;
  function along(p, s, d0, d1, fn) {
    if (p.f) {
      const cs = new Float32Array(W);
      let lo = 1e9,
        hi = -1e9;
      for (let i = 0; i < W; i++) {
        const c = (cs[i] = p.f((i + 0.5) * sx));
        if (c < lo) lo = c;
        if (c > hi) hi = c;
      }
      const a = s > 0 ? d0 : -d1,
        b = s > 0 ? d1 : -d0;
      const j0 = max(0, floor((lo + a - v0) / sy)),
        j1 = min(Ht - 1, ceil((hi + b - v0) / sy));
      for (let j = j0; j <= j1; j++) {
        const v = v0 + (j + 0.5) * sy;
        for (let i = 0; i < W; i++) {
          const d = (v - cs[i]) * s;
          if (d > d0 && d < d1) fn(d, ((i + 0.5) / W) * p.L, j * W + i);
        }
      }
      return;
    }
    if (!D) {
      D = new Float32Array(n).fill(Infinity);
      TT = new Float32Array(n);
      hit = new Int32Array(n);
      CD = new Float32Array(n);
    }
    const { P, T } = p;
    let nh = 0;
    for (let q = 0; q < P.length - 1; q++) {
      const ax = P[q][0],
        ay = P[q][1],
        bx = P[q + 1][0],
        by = P[q + 1][1],
        l = T[q + 1] - T[q] || 1e-6,
        ux = (bx - ax) / l,
        uy = (by - ay) / l;
      const nx = -uy * s,
        ny = ux * s;
      const A0 = -min(0.01, T[q]),
        A1 = l + min(0.01, p.L - T[q + 1]);
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (let c = 0; c < 4; c++) {
        const aa = c & 1 ? A1 : A0,
          dd = c & 2 ? d1 : d0,
          X = ax + ux * aa + nx * dd,
          Y = ay + uy * aa + ny * dd;
        if (X < x0) x0 = X;
        if (X > x1) x1 = X;
        if (Y < y0) y0 = Y;
        if (Y > y1) y1 = Y;
      }
      const i0 = floor(x0 / sx),
        i1 = min(i0 + W - 1, ceil(x1 / sx)),
        j0 = max(0, floor((y0 - v0) / sy)),
        j1 = min(Ht - 1, ceil((y1 - v0) / sy));
      const s0 = ((i0 % W) + W) % W;
      for (let j = j0; j <= j1; j++) {
        const qy = v0 + (j + 0.5) * sy - ay,
          row = j * W;
        for (let i = i0, ii = s0; i <= i1; i++, ii = ii + 1 === W ? 0 : ii + 1) {
          const qx = (i + 0.5) * sx - ax,
            a = qx * ux + qy * uy;
          if (a < A0 || a > A1) continue;
          const c = qx * nx + qy * ny;
          if (c <= d0 || c >= d1) continue;
          const ac = a < 0 ? 0 : a > l ? l : a,
            d2 = (a - ac) * (a - ac) + c * c,
            k = row + ii;
          if (D[k] === Infinity) hit[nh++] = k;
          else if (d2 >= D[k]) continue;
          D[k] = d2;
          TT[k] = T[q] + ac;
          CD[k] = a === ac ? c : c < 0 ? -sqrt(d2) : sqrt(d2);
        }
      }
    }
    for (let i = 0; i < nh; i++) {
      const k = hit[i];
      D[k] = Infinity;
      fn(CD[k], TT[k], k);
    }
  }
  const vary = (p, per) => {
    const m = max(2, Math.round(p.L / per)),
      tab = Array.from({ length: m + 1 }, () => R());
    if (p.closed) tab[m] = tab[0];
    return (t) => {
      const f = cl(t / p.L) * m,
        i = min(m - 1, f | 0),
        u = f - i,
        s = u * u * (3 - 2 * u);
      return tab[i] + (tab[i + 1] - tab[i]) * s;
    };
  };
  const M1 = 256;
  const lutT = (p, fn) => {
    const o = new Float32Array(M1 + 2);
    for (let i = 0; i <= M1; i++) o[i] = fn((i / M1) * p.L);
    o[M1 + 1] = o[M1];
    return o;
  };
  const M2 = 512;
  const lutD = (d0, d1, fn) => {
    const o = new Float32Array(M2 * 3);
    for (let i = 0; i < M2; i++) {
      const v = fn(d0 + ((i + 0.5) / M2) * (d1 - d0));
      o[i * 3] = v[0];
      o[i * 3 + 1] = v[1];
      o[i * 3 + 2] = v[2] || 0;
    }
    return o;
  };
  const ends = (p, t, f) => (p.closed ? 1 : sm(0, f, t) * sm(0, f, p.L - t));
  const tri = (x, w) => {
    const v = 1 - abs(x) / w;
    return v > 0 ? v : 0;
  };
  function lay(p, s, d0, d1, sec, env, H, T, kt = 1) {
    const X = lutD(d0, d1, sec),
      E = lutT(p, (t) => env(t)[0]),
      E2 = lutT(p, (t) => env(t)[1]),
      E3 = lutT(p, (t) => env(t)[2]);
    const kd = M2 / (d1 - d0),
      kl = M1 / p.L;
    along(p, s, d0, d1, (d, t, k) => {
      const fd = cl((d - d0) * kd - 0.5, 0, M2 - 1.001),
        i0 = fd | 0,
        fr = fd - i0,
        i = i0 * 3,
        ft = cl(t * kl, 0, M1 - 0.001),
        j = ft | 0,
        u = ft - j;
      const m = E[j] + (E[j + 1] - E[j]) * u,
        e2 = E2[j] + (E2[j + 1] - E2[j]) * u,
        e3 = E3[j] + (E3[j + 1] - E3[j]) * u;
      const x0 = X[i] + (X[i + 3] - X[i]) * fr,
        x1 = X[i + 1] + (X[i + 4] - X[i + 1]) * fr;
      const over = 1 - min(1, X[i + 2] * 4) * m;
      H[k] = H[k] * over + x0 * m * e2;
      T[k] = T[k] * over + x1 * m * e3 * kt;
      const hd = X[i + 2] * m;
      if (hd > Hold[k]) Hold[k] = hd;
    });
  }
  function sweep(p, w, h, o = {}) {
    w *= S;
    h *= S;
    const s = o.s ?? 1,
      A = 2.6,
      B = 1.1,
      Cc = 1.8,
      tk = (o.tone ?? 1) * min(1.2, h / (w * 0.4));
    const i0 = o.in ?? 0.35,
      o1 = o.out ?? 0.45,
      firm = vary(p, 0.1 * S),
      X = o.crisp ? FC : FL,
      tp = o.crisp ? 0.3 : 0.5;
    const E = lutT(p, (t) => {
      const u = t / p.L;
      return sm(0, i0, u) * (1 - sm(1 - o1, 1, u)) * (0.85 + 0.25 * firm(t));
    });
    const kl = M1 / p.L,
      kd = 512 / (A + B + Cc);
    along(p, s, -A * w, (B + Cc) * w, (d, t, k) => {
      const ft = cl(t * kl, 0, M1 - 0.001),
        j = ft | 0,
        env = E[j] + (E[j + 1] - E[j]) * (ft - j);
      if (env <= 0) return;
      const fi = (d / (w * (tp + (1 - tp) * min(1, env))) + A) * kd - 0.5;
      if (fi <= 0 || fi >= 511) return;
      const i = fi | 0,
        g = fi - i;
      Hf[k] += h * env * (X[i * 2] + (X[i * 2 + 2] - X[i * 2]) * g);
      Tf[k] += tk * env * (X[i * 2 + 1] + (X[i * 2 + 3] - X[i * 2 + 1]) * g);
    });
  }
  function seam(p, o = {}) {
    const w = (o.w ?? 0.02) * S,
      s = o.s ?? 1,
      h = (o.h ?? 0.0045) * S,
      k0 = o.k ?? 1;
    const firm = vary(p, 0.07 * S),
      sh = 0.014 * S,
      fl = w * 0.35,
      tw = max(0.001 * S, e * 0.9),
      hold = o.hold ?? 0.12;
    lay(
      p,
      s,
      -sh,
      w * 1.6,
      (d) => {
        const a = sm(-e, fl, d),
          body = a * (1 - sm(w * 0.5, w * 1.6, d)),
          lip = tri(d - fl * 1.2, fl * 1.3);
        const row = tri(d - w * 0.6, tw * 1.5),
          g = cl(1 - max(0, -d) / sh);
        return [
          h * (body + 0.2 * lip * a - 0.06 * row),
          0.12 * lip * a - 0.08 * row - (1 - a) * (0.3 * g * g + 0.08 * g),
          hold * body,
        ];
      },
      (t) => {
        const f = sm(0.15, 0.6, firm(t)) * 0.75 + 0.25;
        return [ends(p, t, o.fade ?? 0.04) * k0, f, f];
      },
      Hs,
      Ts,
    );
    return { p, w, s };
  }
  function lap(p, o = {}) {
    const w = (o.w ?? 0.036) * S,
      s = o.s ?? 1,
      h = (o.h ?? 0.005) * S,
      k0 = o.k ?? 1;
    const firm = vary(p, 0.12 * S),
      sh = (o.sh ?? 0.016) * S * 1.8,
      hold = o.hold ?? 0.2;
    lay(
      p,
      s,
      -sh,
      w * 1.4,
      (d) => {
        const up = sm(-e, e * 3, d),
          body = up * (1 - sm(w * 0.4, w * 1.4, d)),
          lip = tri(d - 0.008 * S, 0.01 * S);
        const g = cl(1 - max(0, -d) / sh);
        return [
          h * (body + 0.25 * lip * up),
          0.03 * body + 0.14 * lip * up - (1 - up) * (0.36 * g * g + 0.12 * g),
          hold * body,
        ];
      },
      (t) => {
        const f = 0.6 + 0.7 * firm(t);
        if (o.brk) {
          const g = 0.15 + 0.85 * sm(0.3, 0.65, firm(t));
          return [ends(p, t, o.fade ?? 0.06) * k0, g, g];
        }
        return [ends(p, t, o.fade ?? 0.06) * k0, 0.85 + 0.2 * f, 0.6 + 0.45 * f];
      },
      Hs,
      Ts,
    );
    return { p, w, s };
  }
  function fan(x, y, a, spread, cnt, len, w, o = {}) {
    len *= S;
    w *= S;
    const gap = (o.gap ?? 0.035) * S,
      flip = o.flip ?? (R() < 0.5 ? -1 : 1),
      bow = o.bend ?? r(-0.08, 0.08);
    let off = (-(cnt - 1) / 2) * gap;
    for (let i = 0; i < cnt; i++) {
      const f = cnt > 1 ? i / (cnt - 1) - 0.5 : 0,
        aa = a + f * spread + r(-0.08, 0.08),
        st = r(0, 0.25) * len * (i ? 1 : 0.2);
      const px = x - sin(a) * off + cos(a) * st,
        py = y + cos(a) * off + sin(a) * st;
      const L = len * (i === cnt >> 1 ? r(1, 1.15) : r(0.55, 0.85)),
        ww = w * r(0.8, 1.2),
        h = ww * r(0.38, 0.5) * (o.k ?? 1);
      fold(px, py, aa, L, ww, h, { root: o.root ?? 0.4, flip, bend: bow + r(-0.04, 0.04) });
      if (L > 0.12 * S && i === cnt >> 1 && R() < 0.7) {
        const u = r(0.4, 0.6),
          bb = bow * 4 * u * (1 - u) * L;
        fold(
          px + cos(aa) * L * u - sin(aa) * bb,
          py + sin(aa) * L * u + cos(aa) * bb,
          aa + r(0.25, 0.4) * (R() < 0.5 ? -1 : 1),
          L * 0.45,
          ww * 0.7,
          h * 0.6,
          { root: 0.2, flip },
        );
      }
      off += gap * r(0.8, 1.5);
    }
  }
  function pull(b, side, u, len, w, slant, cnt = 2) {
    const { p, w: bw, s } = b,
      dir = side * s,
      off = side > 0 ? bw * 0.5 : 0,
      [x, y, ux, uy] = p.at(u * p.L);
    fan(x - uy * s * off, y + ux * s * off, atan2(ux * dir, -uy * dir) + slant * s, 0.3, cnt, len, w, {
      gap: w * 3.2,
      root: 0.4,
    });
  }
  const R2 = rng(seed * 7 + 13),
    r2 = (a, b) => a + (b - a) * R2();
  function pucker(b, side, u, cnt, len, slant = 0, o = {}) {
    const { p, w: bw, s } = b,
      dir = side * s,
      off = side > 0 ? bw * 0.35 : 0.002 * S,
      k = o.k ?? 1,
      w = (o.w ?? 0.0075) * S;
    len *= S;
    const flip = o.flip ?? (R2() < 0.5 ? -1 : 1),
      lead = (R2() * cnt) | 0,
      bow = r2(-0.04, 0.04);
    let t = u * p.L - (cnt - 1) * 0.011 * S;
    for (let i = 0; i < cnt; i++) {
      const [x, y, ux, uy] = p.at(t),
        f = cnt > 1 ? i / (cnt - 1) - 0.5 : 0;
      const lean = slant * s + f * 0.7 * -dir + r2(-0.18, 0.18);
      const a = atan2(ux * dir, -uy * dir) + lean;
      const L = len * (i === lead ? r2(1.0, 1.2) : r2(0.5, 0.85)),
        ww = w * r2(0.8, 1.25) * (i === lead ? 1.15 : 1);
      fold(x - uy * s * off, y + ux * s * off, a, L, ww, ww * r2(0.3, 0.38) * k, {
        root: 0.5,
        flip,
        bend: bow + r2(-0.04, 0.04),
        crisp: true,
        tone: 1.2 * k,
      });
      t += r2(0.014, 0.032) * S;
    }
  }
  function calm(y0, y1, k, f = 0.012) {
    for (let j = 0; j < Ht; j++) {
      const v = v0 + (j + 0.5) * sy,
        m = 1 - k * sm(y0 - f, y0, v) * (1 - sm(y1, y1 + f, v));
      if (m < 1)
        for (let i = 0; i < W; i++) {
          Hf[j * W + i] *= m;
          Tf[j * W + i] *= m;
        }
    }
  }
  function keep(cx, cy, hx, hy, round) {
    box(cx - hx - 0.01, cy - hy - 0.01, cx + hx + 0.01, cy + hy + 0.01, (x, y, k) => {
      const q = round ? (hypot((x - cx) / hx, (y - cy) / hy) - 1) * hx : max(abs(x - cx) - hx, abs(y - cy) - hy),
        m = sm(-0.006, 0.002, q);
      Hf[k] *= m;
      Tf[k] *= m;
      Hs[k] *= m;
      Ts[k] *= m;
      Hold[k] *= m;
    });
  }
  return {
    W,
    Ht,
    n,
    sx,
    sy,
    C,
    v0,
    S,
    Hf,
    Tf,
    Hs,
    Ts,
    Hold,
    r,
    fold,
    path,
    ring,
    sweep,
    seam,
    lap,
    fan,
    pull,
    pucker,
    calm,
    keep,
  };
}
function arm(G, side) {
  const { path, ring, sweep, seam, lap, pucker, calm, keep } = G;
  const sg = side ? -1 : 1,
    M = (a) => path(a.map(([u, v]) => [sg * u, v]));
  const hx = side ? 0.042 : 0.048,
    hy = side ? 0.05 : 0.036;
  const g2 = seam(
    M([
      [0.03, -0.06],
      [0.049, -0.01],
      [0.066, 0.04],
      [0.078, 0.08],
      [0.084, 0.118],
    ]),
    { s: sg, w: 0.018, h: 0.005, fade: 0.03 },
  );
  pucker(g2, 1, 0.2, 3, 0.08, 0.8, { k: 0.8 });
  pucker(g2, -1, 0.62, 3, 0.07, -0.3, { k: 0.8 });
  if (side) {
    sweep(
      M([
        [0.06, 0.012],
        [0.1, -0.004],
        [0.15, -0.01],
        [0.21, -0.005],
      ]),
      0.013,
      0.006,
      { s: sg, in: 0.2, out: 0.55 },
    );
    sweep(
      M([
        [0.045, -0.02],
        [0.01, -0.005],
        [-0.03, 0.02],
        [-0.06, 0.05],
      ]),
      0.012,
      0.0055,
      { s: -sg, in: 0.2 },
    );
    sweep(
      M([
        [0.07, -0.03],
        [0.13, -0.045],
        [0.2, -0.058],
        [0.27, -0.07],
      ]),
      0.013,
      0.0065,
      { s: sg, in: 0.3, out: 0.4 },
    );
    sweep(
      M([
        [0.36, -0.02],
        [0.29, 0.0],
        [0.24, 0.025],
        [0.205, 0.06],
      ]),
      0.014,
      0.007,
      { s: sg, in: 0.25, out: 0.4 },
    );
    sweep(
      M([
        [0.36, 0.05],
        [0.3, 0.06],
        [0.25, 0.085],
        [0.225, 0.115],
      ]),
      0.012,
      0.006,
      { s: sg, in: 0.25, out: 0.4 },
    );
    sweep(
      M([
        [0.27, 0.008],
        [0.24, -0.01],
        [0.22, -0.035],
      ]),
      0.009,
      0.004,
      { s: -sg, in: 0.3 },
    );
  } else {
    sweep(
      M([
        [0.06, 0.012],
        [0.1, -0.004],
        [0.15, -0.01],
        [0.21, -0.005],
      ]),
      0.013,
      0.0055,
      { s: sg, in: 0.2, out: 0.55 },
    );
    sweep(
      M([
        [0.045, -0.02],
        [0.01, -0.005],
        [-0.03, 0.02],
        [-0.06, 0.05],
      ]),
      0.012,
      0.005,
      { s: -sg, in: 0.2 },
    );
    sweep(
      M([
        [0.07, -0.03],
        [0.13, -0.045],
        [0.2, -0.058],
        [0.27, -0.07],
      ]),
      0.013,
      0.006,
      { s: sg, in: 0.3, out: 0.4 },
    );
    sweep(
      M([
        [0.2, 0.004],
        [0.21, 0.026],
        [0.226, 0.05],
      ]),
      0.012,
      0.0026,
      { s: sg, in: 0.3, out: 0.6, tone: 0.55 },
    );
    sweep(
      M([
        [0.086, 0.02],
        [0.08, 0.04],
        [0.07, 0.058],
      ]),
      0.01,
      0.0034,
      { s: -sg, in: 0.25, out: 0.6, tone: 0.7 },
    );
  }
  sweep(
    M([
      [0.3, -0.08],
      [0.37, -0.06],
      [0.43, -0.03],
    ]),
    0.012,
    0.0055,
    { s: sg },
  );
  sweep(
    M([
      [0.5, 0.02],
      [0.45, 0.04],
      [0.41, 0.07],
      [0.39, 0.1],
    ]),
    0.012,
    0.0055,
    { s: sg },
  );
  sweep(
    M([
      [-0.1, 0.07],
      [-0.05, 0.085],
      [0.0, 0.108],
    ]),
    0.011,
    0.005,
    { s: sg },
  );
  lap(ring(0.2, 0.003, 2), { s: -1, w: 0.032, h: 0.005, sh: 0.013, k: 0.45, brk: true });
  calm(0.245, 0.5, 1, 0.012);
  keep(sg * 0.14, 0.06, hx, hy, !!side);
}
function leg(G, side) {
  const { path, ring, sweep, seam, lap, pull, pucker } = G;
  const M = (a) => path(a),
    K = 0.375;
  const t0 = seam(
    M([
      [0.17, 0.0],
      [0.178, 0.08],
      [0.182, 0.16],
      [0.18, 0.25],
    ]),
    { w: 0.018, h: 0.005 },
  );
  pull(t0, 1, 0.3, 0.16, 0.013, 0.35, 2);
  pull(t0, -1, 0.6, 0.15, 0.013, -0.3, 2);
  sweep(
    M([
      [-0.18, 0.13],
      [-0.08, 0.105],
      [0.02, 0.075],
      [0.1, 0.06],
    ]),
    0.013,
    0.006,
  );
  sweep(
    M([
      [-0.06, 0.1],
      [0.0, 0.11],
      [0.06, 0.135],
    ]),
    0.009,
    0.004,
    { in: 0.2 },
  );
  sweep(
    M([
      [-0.08, 0.215],
      [0.02, 0.205],
      [0.12, 0.185],
    ]),
    0.012,
    0.0055,
  );
  sweep(
    M([
      [0.24, 0.2],
      [0.33, 0.19],
      [0.42, 0.2],
    ]),
    0.012,
    0.0055,
    { s: -1 },
  );
  sweep(
    M([
      [-0.2, 0.2],
      [-0.28, 0.19],
      [-0.36, 0.21],
    ]),
    0.012,
    0.0055,
    { s: -1 },
  );
  sweep(
    M([
      [-0.22, 0.06],
      [-0.3, 0.08],
      [-0.36, 0.12],
    ]),
    0.012,
    0.0055,
  );
  const l2 = lap(ring(0.332, 0.004, 3), { s: -1, w: 0.028, sh: 0.013, k: 0.7 });
  pull(l2, -1, 0.12, 0.13, 0.012, 1.15, 1);
  pull(l2, -1, 0.62, 0.13, 0.012, -1.15, 1);
  sweep(
    M([
      [-0.1, 0.43],
      [0.0, 0.41],
      [0.12, 0.42],
    ]),
    0.012,
    0.005,
    { s: -1 },
  );
  sweep(
    M([
      [K - 0.03, 0.47],
      [K - 0.12, 0.48],
      [K - 0.2, 0.51],
    ]),
    0.012,
    0.005,
    { in: 0.2 },
  );
  const s0 = seam(
    M([
      [0.18, 0.6],
      [0.183, 0.68],
      [0.18, 0.75],
    ]),
    { w: 0.018, h: 0.0045 },
  );
  pull(s0, 1, 0.35, 0.13, 0.012, 0.4, 2);
  pull(s0, -1, 0.6, 0.12, 0.012, -0.3, 1);
  sweep(
    M([
      [K - 0.05, 0.66],
      [K + 0.05, 0.65],
      [K + 0.15, 0.67],
    ]),
    0.012,
    0.0055,
  );
  pucker(t0, -1, 0.2, 3, 0.085, 0.3);
  pucker(t0, 1, 0.75, 3, 0.085, -0.25);
  pucker(s0, -1, 0.22, 2, 0.075, 0.35);
  pucker(s0, 1, 0.78, 3, 0.07, 0.2);
  if (side) {
    const o = {
      p: M([
        [0.57, 0.07],
        [0.57, 0.24],
      ]),
      w: 0.02,
      s: -1,
    };
    pucker(o, 1, 0.3, 3, 0.07, 0.3);
    pucker(o, -1, 0.8, 2, 0.07, -0.3);
  }
}
function brief(G) {
  const { C, path, ring, seam, lap, sweep, pucker } = G;
  lap(ring(0.132, 0.004, 4), { s: -1, w: 0.028, sh: 0.013, k: 0.7 });
  for (const x of [0, C / 2]) {
    const b = seam(
      path([
        [x, 0.14],
        [x + 0.004, 0.2],
        [x, 0.27],
      ]),
      { w: 0.018 },
    );
    pucker(b, 1, 0.3, 3, 0.06, 0.3);
    pucker(b, -1, 0.5, 2, 0.06, -0.2);
    for (const k of [-1, 1])
      sweep(
        path([
          [x, 0.24],
          [x + k * 0.1, 0.21],
          [x + k * 0.22, 0.19],
        ]),
        0.014,
        0.006,
        { s: k, in: 0.2 },
      );
  }
}
function torso(G) {
  const { C, path, seam, sweep, pucker } = G;
  const o = C / 2,
    M = (k, a) => path(a.map(([x, v]) => [o + k * x, v]));
  for (const k of [-1, 1]) {
    const b = seam(
      M(k, [
        [0.07, 0.53],
        [0.105, 0.47],
        [0.125, 0.4],
        [0.15, 0.33],
        [0.2, 0.285],
        [0.27, 0.262],
      ]),
      { s: k, w: 0.02, h: 0.005 },
    );
    pucker(b, -1, 0.2, 3, 0.06, 0.3);
    pucker(b, 1, 0.55, 2, 0.065, -0.3);
    pucker(b, -1, 0.85, 3, 0.06, 0.2);
    sweep(
      M(k, [
        [0.11, 0.44],
        [0.2, 0.4],
        [0.3, 0.38],
      ]),
      0.014,
      0.006,
      { s: k, in: 0.2 },
    );
    sweep(
      M(k, [
        [0.14, 0.34],
        [0.08, 0.3],
        [0.02, 0.28],
      ]),
      0.013,
      0.0055,
      { s: -k, in: 0.2 },
    );
    sweep(
      M(k, [
        [0.3, 0.27],
        [0.4, 0.29],
        [0.5, 0.33],
      ]),
      0.014,
      0.006,
      { s: k },
    );
    sweep(
      M(k, [
        [0.0, 0.2],
        [0.08, 0.21],
        [0.16, 0.23],
      ]),
      0.012,
      0.005,
      { s: k },
    );
    sweep(
      M(k, [
        [0.2, 0.17],
        [0.3, 0.19],
        [0.4, 0.18],
      ]),
      0.012,
      0.005,
      { s: -k },
    );
  }
}
function scye(G) {
  const { path, ring, lap, sweep } = G;
  lap(ring(0.108, 0.001, 4), { s: -1, w: 0.018, h: 0.004, sh: 0.01 });
  for (let i = 0; i < 5; i++) {
    const x = i * 0.164 + 0.03 * (i % 2);
    sweep(
      path([
        [x, 0.06],
        [x + 0.06, 0.075],
        [x + 0.12, 0.08],
      ]),
      0.008,
      0.004,
    );
  }
}
/*                                                                                               */
const RES = { arm: [1024, 1024], leg: [1024, 1024], brief: [1024, 1024], torso: [1024, 1024], scye: [1024, 256] };
export function build(i, mid = 1, raw = false) {
  const [role, side, C, v0, Hh, S, gain] = CHARTS[i],
    [W, Ht] = RES[role];
  const G = chart(C, v0, Hh, S, 977 + i * 131, W, Ht);
  if (role === 'arm') arm(G, side);
  else if (role === 'leg') leg(G, i - 2);
  else if (role === 'brief') brief(G);
  else if (role === 'scye') scye(G);
  else torso(G);
  const { n, sx, sy, Hf, Tf, Hs, Ts, Hold } = G,
    g = mid * gain;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const f = 1 - min(1, Hold[k] * 2.5);
    Hs[k] += Hf[k] * f;
    let t = (Ts[k] * 1.15 + Tf[k] * 1.1 * f) * g;
    if (t !== 0) {
      t = t / sqrt(1 + t * t * 1.1);
      sum += t;
    }
    Ts[k] = t;
  }
  if (raw) return Hs;
  const mean = sum / n,
    out = new Uint8Array(n * 4),
    hk = min(1, mid) * 255;
  const q8 = (v) => (v <= -127 ? 1 : v >= 127 ? 255 : (128.5 + v) | 0);
  const kx = ((g / 1.2) * 127) / (2 * sx),
    ky = ((g / 1.2) * 127) / (2 * sy);
  for (let j = 0; j < Ht; j++) {
    const a = max(j - 1, 0) * W,
      b = min(j + 1, Ht - 1) * W,
      o = j * W,
      edge = sm(0, (6 * Ht) / OUT, min(j, Ht - 1 - j));
    for (let x = 0; x < W; x++) {
      const k = o + x,
        l = x ? k - 1 : o + W - 1,
        rr = x < W - 1 ? k + 1 : o,
        p = k * 4;
      out[p] = q8((Hs[rr] - Hs[l]) * kx * edge);
      out[p + 1] = q8((Hs[b + x] - Hs[a + x]) * ky * edge);
      out[p + 2] = q8((Ts[k] - mean) * 127 * edge);
      out[p + 3] = (min(1, Hold[k] * 4) * hk * edge) | 0;
    }
  }
  if (W === OUT && Ht === OUT) return out;
  const big = new Uint8Array(OUT * OUT * 4),
    row = new Float32Array(W * 4);
  for (let j = 0; j < OUT; j++) {
    const fy = cl(((j + 0.5) * Ht) / OUT - 0.5, 0, Ht - 1),
      y0 = fy | 0,
      y1 = min(Ht - 1, y0 + 1),
      ty = fy - y0;
    for (let q = 0; q < W * 4; q++) row[q] = out[y0 * W * 4 + q] * (1 - ty) + out[y1 * W * 4 + q] * ty;
    const o = j * OUT * 4;
    if (W === OUT) {
      for (let q = 0; q < W * 4; q++) big[o + q] = (row[q] + 0.5) | 0;
      continue;
    }
    for (let x = 0; x < OUT; x++) {
      const fx = ((x + 0.5) * W) / OUT - 0.5 + W,
        x0 = fx | 0,
        tx = fx - x0,
        a = (x0 % W) * 4,
        b = ((x0 + 1) % W) * 4;
      for (let c = 0; c < 4; c++) big[o + x * 4 + c] = (row[a + c] * (1 - tx) + row[b + c] * tx + 0.5) | 0;
    }
  }
  return big;
}
/*                                                                                                         */
export function height(i) {
  const [role, side, C, v0, H] = CHARTS[i],
    [w, h] = RES[role];
  return { role, side, layer: LAYER[i], w, h, C, v0, H, data: build(i, 1, true) };
}

const OLD = { arm: [0.55, 0.5], leg: [0.9, 1.25], brief: [0.9, 1.25], torso: [0.8, 0.7], scye: [0.5, 0.45] };
/*                                                                                      */
export function merge(i, m, o, tone) {
  const [gs, ts] = OLD[CHARTS[i][0]],
    kt = ts / tone,
    kg = gs;
  const G = new Int16Array(256),
    T = new Int16Array(256);
  for (let v = 0; v < 256; v++) {
    G[v] = Math.round((v - 128) * kg);
    T[v] = Math.round((v - 128) * kt);
  }
  const kw = (0.11 / tone) * 0.5;
  const row = new Float32Array(OUT).fill(1);
  if (CHARTS[i][0] === 'arm')
    for (let j = 0; j < OUT; j++) {
      const v = -0.1 + ((j + 0.5) / OUT) * 0.6;
      row[j] = (1 - (i ? 0 : 0.2) * (1 - sm(0.1, 0.115, v))) * (1 - 0.6 * sm(0.17, 0.185, v) * (1 - sm(0.25, 0.27, v)));
    }
  for (let p = 0; p < o.length; p += 4) {
    const q = row[p >> 12];
    const x = m[p] + G[o[p]] * q,
      y = m[p + 1] + G[o[p + 1]] * q,
      t = (m[p + 2] + (T[o[p + 2]] - o[p + 3] * kw) * q) | 0;
    o[p] = x < 1 ? 1 : x > 255 ? 255 : x;
    o[p + 1] = y < 1 ? 1 : y > 255 ? 255 : y;
    o[p + 2] = t < 1 ? 1 : t > 255 ? 255 : t;
    o[p + 3] = m[p + 3];
  }
  return o;
}
