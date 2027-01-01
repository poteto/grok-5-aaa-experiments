import { FORM } from './xtr-forms.js';

export const BHZ = 8,
  CH = 8;
const TAU = Math.PI * 2;
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrapA = (a) => a - TAU * Math.round(a / TAU);
export function rng(seed) {
  let s = Math.imul(seed + 11, 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f();
  return f;
}
const gauss = (r) => cl((r() + r() + r() + r() - 2) * 1.73, -2.3, 2.3);
const pick = (forms, r) => {
  let s = 0;
  for (const f of forms) s += f[1];
  let p = r() * s;
  for (const f of forms) {
    p -= f[1];
    if (p <= 0) return FORM[f[0]] ?? 0;
  }
  return FORM[forms[0][0]] ?? 0;
};

export function loop(pts) {
  const n = pts.length,
    raw = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n],
      b = pts[i],
      c = pts[(i + 1) % n],
      d = pts[(i + 2) % n];
    for (let j = 0; j < 16; j++) {
      const t = j / 16,
        t2 = t * t,
        t3 = t2 * t;
      raw.push(
        [0, 1, 2].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3),
        ),
      );
    }
  }
  raw.push(raw[0]);
  const acc = [0];
  for (let i = 1; i < raw.length; i++)
    acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]));
  const len = acc[acc.length - 1],
    m = Math.max(32, Math.ceil(len / 0.2)),
    st = len / m;
  const A = [0, 1, 2].map(() => new Float64Array(m + 1));
  for (let i = 0, j = 0; i <= m; i++) {
    const s = i * st;
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const u = cl((s - acc[j]) / Math.max(acc[j + 1] - acc[j], 1e-9), 0, 1);
    for (let c = 0; c < 3; c++) A[c][i] = mix(raw[j][c], raw[j + 1][c], u);
  }
  const Y = new Float64Array(m + 1),
    P = new Float64Array(m + 1),
    K = new Float64Array(m + 1),
    w = 5;
  const g = (c, i) => A[c][((i % m) + m) % m];
  for (let i = 0; i < m; i++) {
    const dx = g(0, i + w) - g(0, i - w),
      dy = g(1, i + w) - g(1, i - w),
      dz = g(2, i + w) - g(2, i - w);
    const h = Math.atan2(dx, dz);
    Y[i] = i ? Y[i - 1] + wrapA(h - Y[i - 1]) : h;
    P[i] = Math.atan2(dy, Math.hypot(dx, dz));
  }
  const turn = TAU * Math.round((Y[m - 1] + wrapA(Y[0] - Y[m - 1]) - Y[0]) / TAU);
  Y[m] = Y[0] + turn;
  P[m] = P[0];
  const yy = (i) => Y[((i % m) + m) % m] + turn * Math.floor(i / m);
  for (let i = 0; i <= m; i++) K[i] = (yy(i + 8) - yy(i - 8)) / (16 * st);
  const idx = (s) => {
    const q = s / len,
      lap = Math.floor(q),
      f = Math.min((q - lap) * m, m - 1e-6);
    return [f | 0, f - (f | 0), lap];
  };
  const tab = (X, s) => {
    const [i, u] = idx(s);
    return X[i] + (X[i + 1] - X[i]) * u;
  };
  return {
    len,
    at(s, o) {
      const [i, u] = idx(s);
      for (let c = 0; c < 3; c++) o[c] = A[c][i] + (A[c][i + 1] - A[c][i]) * u;
      return o;
    },
    yaw(s) {
      const [i, u, lap] = idx(s);
      return Y[i] + (Y[i + 1] - Y[i]) * u + lap * turn;
    },
    pitch: (s) => tab(P, s),
    curv: (s) => tab(K, s),
    nearest(p) {
      let bi = 0,
        bd = 1e9;
      for (let i = 0; i < m; i++) {
        const d = Math.hypot(A[0][i] - p[0], A[1][i] - p[1], A[2][i] - p[2]);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      return bi * st;
    },
  };
}

export function route(keys) {
  const K0 = keys.map((k) => k.slice());
  const ext = (a, b, s) => [a[0] + s * 12, a[1].map((v, c) => v + ((a[1][c] - b[1][c]) / Math.abs(a[0] - b[0])) * 12)];
  K0.unshift(ext(keys[0], keys[1], -1));
  K0.push(ext(keys[keys.length - 1], keys[keys.length - 2], 1));
  const n = K0.length,
    raw = [],
    mark = [];
  const tan = (i, c) => {
    const a = K0[Math.max(0, i - 1)],
      b = K0[Math.min(n - 1, i + 1)];
    return (b[1][c] - a[1][c]) / (b[0] - a[0]);
  };
  for (let i = 0; i < n - 1; i++) {
    mark.push(raw.length);
    const dt = K0[i + 1][0] - K0[i][0],
      m = Math.ceil(dt * 6);
    for (let j = 0; j < m; j++) {
      const u = j / m,
        u2 = u * u,
        u3 = u2 * u;
      raw.push(
        [0, 1, 2].map(
          (c) =>
            (2 * u3 - 3 * u2 + 1) * K0[i][1][c] +
            (u3 - 2 * u2 + u) * dt * tan(i, c) +
            (3 * u2 - 2 * u3) * K0[i + 1][1][c] +
            (u3 - u2) * dt * tan(i + 1, c),
        ),
      );
    }
  }
  mark.push(raw.length);
  raw.push(K0[n - 1][1]);
  const acc = [0];
  for (let i = 1; i < raw.length; i++)
    acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]));
  const len = acc[acc.length - 1],
    m = Math.max(32, Math.ceil(len / 0.2)),
    st = len / m;
  const A = [0, 1, 2].map(() => new Float64Array(m + 1));
  for (let i = 0, j = 0; i <= m; i++) {
    const s = i * st;
    while (j < acc.length - 2 && acc[j + 1] < s) j++;
    const u = cl((s - acc[j]) / Math.max(acc[j + 1] - acc[j], 1e-9), 0, 1);
    for (let c = 0; c < 3; c++) A[c][i] = mix(raw[j][c], raw[j + 1][c], u);
  }
  let Y = new Float64Array(m + 1);
  const w = 8,
    g = (c, i) => A[c][cl(i, 0, m)];
  for (let i = 0; i <= m; i++) {
    const h = Math.atan2(g(0, i + w) - g(0, i - w), g(2, i + w) - g(2, i - w));
    Y[i] = i ? Y[i - 1] + wrapA(h - Y[i - 1]) : h;
  }
  for (let p = 0; p < 2; p++) {
    const B = new Float64Array(m + 1);
    for (let i = 0; i <= m; i++) {
      let a = 0;
      for (let j = -6; j <= 6; j++) a += Y[cl(i + j, 0, m)];
      B[i] = a / 13;
    }
    Y = B;
  }
  const Q = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) Q[i] = ss(0.25, 0.7, Math.abs(Y[cl(i + 10, 0, m)] - Y[cl(i - 10, 0, m)]) / (20 * st));
  const Q2 = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) {
    let a = 0;
    for (let j = -12; j <= 12; j++) a = Math.max(a, Q[cl(i + j, 0, m)] * (1 - Math.abs(j) / 13));
    Q2[i] = a;
  }
  const tab = (X, s) => {
    const f = cl(s / st, 0, m - 1e-6),
      i = f | 0;
    return X[i] + (X[i + 1] - X[i]) * (f - i);
  };
  const T0 = K0[0][0],
    T1 = K0[n - 1][0],
    NT = Math.ceil((T1 - T0) * 4) + 1;
  let S = new Float64Array(NT);
  for (let q = 0, i = 0; q < NT; q++) {
    const t = T0 + q / 4;
    while (i < n - 2 && K0[i + 1][0] < t) i++;
    S[q] = mix(acc[mark[i]], acc[mark[i + 1]], cl((t - K0[i][0]) / (K0[i + 1][0] - K0[i][0]), 0, 1));
  }
  for (let p = 0; p < 2; p++) {
    const B = new Float64Array(NT);
    for (let q = 0; q < NT; q++) {
      const w2 = Math.min(8, q, NT - 1 - q);
      let s = 0;
      for (let j = -w2; j <= w2; j++) s += S[q + j];
      B[q] = s / (2 * w2 + 1);
    }
    S = B;
  }
  return {
    len,
    at(s, o) {
      for (let c = 0; c < 3; c++) o[c] = tab(A[c], s);
      return o;
    },
    yaw: (s) => tab(Y, s),
    sharp: (s) => tab(Q2, s),
    sAt(t) {
      const f = cl((t - T0) * 4, 0, NT - 1.001),
        i = f | 0;
      return S[i] + (S[i + 1] - S[i]) * (f - i);
    },
  };
}

const CDF = (() => {
  const c = [0];
  for (let i = 1; i <= 160; i++) {
    const r = i / 100;
    c.push(c[i - 1] + (r * r) / (1 + Math.exp(6.1 * (r - 1))));
  }
  return c.map((v) => v / c[160]);
})();
function radius(r) {
  const p = r() * 0.985;
  let lo = 0,
    hi = 160;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (CDF[m] < p) lo = m;
    else hi = m;
  }
  return (lo + r()) / 100;
}

function loosen(F, S, r, V) {
  const [A, B, C] = S.ext;
  let ca = 0,
    cb = 0,
    cc = 0;
  for (const f of F) {
    ca += f.a;
    cb += f.b;
    cc += f.c;
  }
  ca /= F.length;
  cb /= F.length;
  cc /= F.length;
  ca += 0.12 * A;
  for (const f of F) {
    const u = Math.hypot((f.a - ca) / A, (f.b - cb) / B, (f.c - cc) / C);
    const k = mix(1, 0.74 + 0.4 * Math.pow(Math.min(u, 1.4), 1.2), V);
    f.a = ca + (f.a - ca) * k;
    f.b = cb + (f.b - cb) * k;
    f.c = cc + (f.c - cc) * k;
    f.e = Math.min(1.6, mix(f.e, u * 1.15, V));
  }
  const K = Math.max(5, Math.round(F.length / 16)),
    seeds = [];
  for (let i = 0; i < K; i++) {
    const f = F[Math.floor(r() * F.length)];
    seeds.push({ a: f.a, b: f.b, c: f.c, pull: (0.15 + 0.3 * r()) * V, w: 0.8 + 0.5 * r() });
  }
  for (const f of F) {
    let best = null,
      bd = 1e9;
    for (const s of seeds) {
      const q = Math.hypot((f.a - s.a) * 0.7, (f.b - s.b) * 1.2, f.c - s.c) / s.w;
      if (q < bd) {
        bd = q;
        best = s;
      }
    }
    const p = best.pull * (1 - 0.6 * ss(0.8, 1.4, f.e));
    f.a += (best.a - f.a) * p;
    f.b += (best.b - f.b) * p;
    f.c += (best.c - f.c) * p;
  }
}

function body(S, r, V = 0) {
  const [A, B, C] = S.ext,
    F = [],
    shape = S.shape || 'lens';
  const ph = [r() * TAU, r() * TAU, r() * TAU, r() * TAU];
  const stray = (S.stray ?? 0.035) + 0.02 * V,
    taper = S.taper ?? 0.45;
  for (let i = 0; i < S.n; i++) {
    let rad = radius(r);
    const out = r() < stray;
    if (out) rad = 1.35 + 0.6 * r();
    let a, b, c;
    if (shape === 'ribbon') {
      a = r() * 2 - 1;
      const prof = (q) => {
        const u = cl(q * 0.5 + 0.5, 0, 1);
        return (
          Math.pow(Math.sin(Math.PI * Math.pow(u, 1 + taper * 1.4)), 0.55) *
          (1 + 0.22 * Math.sin(q * 4.1 + ph[0]) + 0.12 * Math.sin(q * 7.3 + ph[1]))
        );
      };
      for (let k = 0; k < 6 && r() > prof(a) * prof(a) * 0.9; k++) a = r() * 2 - 1;
      const th = r() * TAU,
        p = Math.max(prof(a), 0.22),
        rr = Math.min(1.7, Math.pow(rad, 1.5) * 1.08) * (1 + 0.15 * Math.sin(th * 2 + a * 5 + ph[2]));
      b = Math.sin(th) * rr * p + 0.3 * Math.sin(a * 2.6 + ph[3]) + (S.arch || 0) * (1 - a * a);
      c = Math.cos(th) * rr * p + 0.25 * Math.sin(a * 2.1 + ph[1]);
    } else {
      const th = r() * TAU,
        z = r() * 2 - 1,
        q = Math.sqrt(1 - z * z);
      const wob = 1 + 0.16 * Math.sin(th * 2 + ph[0]) + 0.1 * Math.sin(th * 3 + z * 2 + ph[1]);
      a = q * Math.cos(th) * rad * wob;
      b = z * rad * wob;
      c = q * Math.sin(th) * rad * wob;
      const tp = a < 0 ? 1 + taper * 0.9 * Math.max(a, -1) : 1 + 0.12 * a;
      b *= tp;
      c *= tp;
      if (a < 0) a *= 1 + taper * 0.5;
      b += (S.arch || 0) * (1 - a * a) + (S.tilt || 0) * a;
    }
    if (S.lobes) {
      const LB = S.lobes;
      let tot = 0;
      for (const l of LB) tot += l[4];
      let pk = r() * tot,
        l = LB[0];
      for (const q of LB) {
        pk -= q[4];
        if (pk <= 0) {
          l = q;
          break;
        }
      }
      a = l[0] + a * l[3];
      b = l[1] + b * l[3] * 1.25;
      c = l[2] + c * l[3];
      if (S.gapAt) {
        const [ga, gb, gr] = S.gapAt,
          da = a - ga,
          db = (b - gb) * 0.6,
          dd = Math.hypot(da, db);
        if (dd < gr) {
          const k = (gr + (gr - dd) * 0.3) / Math.max(dd, 0.05);
          a = ga + da * k;
          b = gb + (db * k) / 0.6;
        }
      }
    }
    F.push({ a: a * A, b: b * B, c: c * C, e: rad });
  }
  if (V > 0) loosen(F, S, r, V);
  const gap = (S.gap ?? 1.0) * S.L * (1 - 0.2 * V),
    cell = gap,
    G = new Map(),
    key = (i, j, k) => ((i + 500) * 1000 + j + 500) * 1000 + k + 500;
  for (let pass = 0; pass < 2; pass++) {
    G.clear();
    for (const f of F) {
      const k = key(Math.floor(f.a / cell), Math.floor(f.b / cell), Math.floor(f.c / cell));
      let l = G.get(k);
      if (!l) G.set(k, (l = []));
      l.push(f);
    }
    for (const f of F) {
      const ci = Math.floor(f.a / cell),
        cj = Math.floor(f.b / cell),
        ck = Math.floor(f.c / cell);
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++)
          for (let w = -1; w <= 1; w++) {
            const l = G.get(key(ci + u, cj + v, ck + w));
            if (!l) continue;
            for (const o of l) {
              if (o === f) continue;
              const da = (f.a - o.a) * 0.7,
                db = (f.b - o.b) * 1.3,
                dc = f.c - o.c,
                d = Math.hypot(da, db, dc);
              if (d < gap && d > 1e-4) {
                const s = ((gap - d) / d) * 0.25;
                f.a += da * s;
                f.b += db * s;
                f.c += dc * s;
              }
            }
          }
    }
  }
  F.sort((p, q) => q.a - p.a);
  return F;
}

function shadeOf(F, L, B = 1) {
  const col = Math.max(0.4, L * 1.4),
    G = new Map(),
    key = (i, j) => (i + 2000) * 4000 + j + 2000;
  for (const f of F) {
    const k = key(Math.floor(f.a / col), Math.floor(f.c / col));
    let l = G.get(k);
    if (!l) G.set(k, (l = []));
    l.push(f.b);
  }
  for (const f of F) {
    let m = 0;
    const ci = Math.floor(f.a / col),
      cj = Math.floor(f.c / col);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const l = G.get(key(ci + u, cj + v));
        if (l) for (const b of l) if (b > f.b) m++;
      }
    f.shade = cl(
      0.55 * (1 - Math.exp((-(m * 0.25 * L * L) / (col * col * 9)) * 3)) + 0.5 * ss(0.9, -1.0, f.b / Math.max(B, 0.3)),
      0,
      1,
    );
  }
}

function store(n, K) {
  return {
    n,
    K,
    D: new Float32Array(n * K * CH),
    L: new Float32Array(n),
    form: new Int16Array(n),
    seed: new Float32Array(n),
    shade: new Float32Array(n),
    hz: new Float32Array(n),
  };
}

function makeGive(W, K, R0) {
  const M = Math.ceil(K / 4) + 1,
    O = [0, 1, 2].map(() => new Float64Array(M)),
    hot = new Float64Array(M);
  return (sample, clear, give) => {
    let any = false;
    for (const o of O) o.fill(0);
    hot.fill(0);
    const P = [0, 0, 0];
    for (let m = 0; m < M; m++) {
      const t = Math.min(W.T, (m * 4) / BHZ);
      sample(t, P);
      const f = W.free(P[0], P[1], P[2]);
      if (f < clear) {
        const e = 0.7,
          gx = W.free(P[0] + e, P[1], P[2]) - W.free(P[0] - e, P[1], P[2]),
          gy = W.free(P[0], P[1] + e, P[2]) - W.free(P[0], P[1] - e, P[2]),
          gz = W.free(P[0], P[1], P[2] + e) - W.free(P[0], P[1], P[2] - e);
        const l = Math.hypot(gx, gy, gz) || 1,
          s = Math.min(3, clear - f);
        O[0][m] += (gx / l) * s;
        O[1][m] += (gy / l) * s * 0.8;
        O[2][m] += (gz / l) * s;
        any = true;
      }
    }
    if (!any) return null;
    const mag = Float64Array.from(O[0], (_, m) => Math.hypot(O[0][m], O[1][m], O[2][m]));
    const out = [0, 1, 2].map(() => new Float64Array(M));
    for (let m = 0; m < M; m++) {
      let b = m;
      for (let j = Math.max(0, m - 3); j <= Math.min(M - 1, m + 3); j++) if (mag[j] > mag[b]) b = j;
      for (let c = 0; c < 3; c++) out[c][m] = O[c][b];
    }
    const sm = (X) => {
      let A = X;
      for (let p = 0; p < 2; p++) {
        const B = new Float64Array(M);
        for (let m = 0; m < M; m++) {
          let s = 0;
          for (let j = -3; j <= 3; j++) s += A[cl(m + j, 0, M - 1)];
          B[m] = s / 7;
        }
        A = B;
      }
      return A;
    };
    return { O: out.map(sm), hot: sm(hot), M };
  };
}

function makePart(W, K) {
  const B = W.bodies,
    M = B.map(() => new Float64Array(K * 5));
  B.forEach((b, bi) => {
    for (let q = 0; q < K; q++) {
      const fk = Math.min(W.NB - 1.001, (q / BHZ) * W.BH),
        k0 = (fk | 0) * 3,
        u = fk - (fk | 0);
      for (let c = 0; c < 3; c++) M[bi][q * 5 + c] = b.P[k0 + c] + (b.P[k0 + 3 + c] - b.P[k0 + c]) * u;
      let fx = 0,
        fz = 0;
      for (let j = -10; j <= 10; j += 5) {
        const k = cl(k0 / 3 + j, 0, W.NB - 1) * 3;
        fx += b.V[k] + 0.3 * b.F[k];
        fz += b.V[k + 2] + 0.3 * b.F[k + 2];
      }
      const n = Math.hypot(fx, fz) || 1;
      M[bi][q * 5 + 3] = fx / n;
      M[bi][q * 5 + 4] = fz / n;
    }
  });
  return (X, Y, Z, E, give, seed) => {
    B.forEach((b, bi) => {
      const T = M[bi],
        R = b.span * 0.5 + give,
        RR = R * 1.35;
      let bq = -1,
        bd = 1e9;
      for (let q = 0; q < K; q += 2) {
        const dx = X[q] - T[q * 5],
          dy = (Y[q] - T[q * 5 + 1]) * 1.5,
          dz = Z[q] - T[q * 5 + 2],
          d = dx * dx + dy * dy + dz * dz;
        if (d < bd) {
          bd = d;
          bq = q;
        }
      }
      if (bd > RR * RR) return;
      const fx = T[bq * 5 + 3],
        fz = T[bq * 5 + 4],
        dx0 = X[bq] - T[bq * 5],
        dz0 = Z[bq] - T[bq * 5 + 2];
      let ux = dx0 * fz - dz0 * fx,
        uy = (Y[bq] - T[bq * 5 + 1]) * 1.5;
      uy += (uy >= 0.3 ? 0.6 : -0.6) + (seed - 0.5) * 0.3;
      const ul = Math.hypot(ux, uy) || 1;
      ux /= ul;
      uy /= ul;
      const wx = fz * ux,
        wz = -fx * ux;
      for (let q = Math.max(0, bq - 64); q < Math.min(K, bq + 80); q++) {
        const dx = X[q] - T[q * 5],
          dy = Y[q] - T[q * 5 + 1],
          dz = Z[q] - T[q * 5 + 2];
        const along = dx * fx + dz * fz,
          lat = dx * fz - dz * fx;
        const wa = along > 0 ? ss(R + 3, R * 0.3, along) : ss(R + 5, R * 0.3, -along);
        if (wa <= 0) continue;
        const d = Math.hypot(lat, dy * 1.5);
        if (d >= RR) continue;
        const o = 0.32 * wa,
          nd = RR * Math.sqrt(o + (1 - o) * (d / RR) * (d / RR)),
          push = (nd - d) * ss(0, 1.5, Math.min(q - (bq - 64), bq + 80 - q) / BHZ);
        X[q] += wx * push;
        Z[q] += wz * push;
        Y[q] += uy * push * 0.75;
        E[q] = Math.max(E[q], Math.min(1, push / 1.5));
      }
    });
  };
}

function write(g, i, X, Y, Z, H, E, Rl, o) {
  const K = g.K,
    D = g.D;
  let yaw = 0,
    roll = 0,
    pit = 0;
  for (let q = 0; q < K; q++) {
    const a = Math.max(0, q - 3),
      b = Math.min(K - 1, q + 3),
      dx = X[b] - X[a],
      dy = Y[b] - Y[a],
      dz = Z[b] - Z[a],
      hl = Math.hypot(dx, dz),
      t = q / BHZ;
    const sp = hl / ((b - a) / BHZ);
    const dev = cl(wrapA(Math.atan2(dx, dz) - H[q]), -0.7, 0.7) * o.follow * ss(0.08, 0.3, sp);
    const y0 = H[q] + dev + o.jy + o.wy * Math.sin(t * o.w1 + o.p1);
    const prev = yaw;
    yaw = q ? yaw + cl(wrapA(y0 - yaw) * 0.6, -0.16, 0.16) : y0;
    const turn = q ? (yaw - prev) * BHZ : 0;
    const p0 =
      o.pmax * Math.tanh((Math.atan2(dy, Math.max(hl, 0.25)) * 0.7 * o.follow) / o.pmax) +
      o.jp +
      0.04 * Math.sin(t * o.w2 + o.p1);
    pit = q ? pit + (p0 - pit) * 0.25 : p0;
    const r0 = cl(-0.45 * turn, -0.4, 0.4) + o.jr + Rl[q] + o.wr * Math.sin(t * o.w2 + o.p2);
    roll = q ? roll + (r0 - roll) * 0.3 : r0;
    const k = (i * K + q) * CH;
    D[k] = X[q];
    D[k + 1] = Y[q];
    D[k + 2] = Z[q];
    D[k + 3] = yaw;
    D[k + 4] = pit;
    D[k + 5] = roll;
    D[k + 6] = o.amp * (0.8 + 0.25 * Math.sin(t * o.w2 + o.p1)) + 0.3 * E[q];
    D[k + 7] = Math.min(1, Math.abs(turn) * 1.2 + Math.abs(Rl[q]) * 1.5 + E[q]);
  }
}

export function buildSchool(W, S, O = {}) {
  const r = rng(S.seed || 1),
    K = Math.round(W.T * BHZ) + 1,
    n = S.n,
    g = store(n, K);
  g.id = S.id;
  const X = new Float64Array(K),
    Y = new Float64Array(K),
    Z = new Float64Array(K),
    H = new Float64Array(K),
    E = new Float64Array(K),
    Rl = new Float64Array(K);
  const give = makeGive(W, K),
    part = makePart(W, K),
    V = O.vary || 0,
    spread = (S.spread ?? 0.11) * (1 + 0.6 * V),
    rollK = O.roll ?? 1,
    rollV = (S.roll ?? 0.1) * rollK * (1 + 0.5 * V);
  const hz0 = S.hz ?? cl(1.3 / Math.sqrt(S.L), 1.4, 4.5);
  let F, place;
  if (S.shape === 'wheel' || S.shape === 'column') {
    const [R, Hh, th] = S.ext,
      c00 = S.at,
      RT = S.keys && route(S.keys),
      c0 = [0, 0, 0],
      lean = S.lean || [0, 0],
      dir = S.dir || 1,
      ph = r() * TAU;
    const ax = S.axis ?? Math.PI / 2,
      fl = S.flat ?? 1,
      ux = Math.sin(ax),
      uz = Math.cos(ax);
    F = [];
    for (let i = 0; i < n; i++) {
      let v = r() * 2 - 1;
      const prof = (q) =>
        S.shape === 'column'
          ? Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.abs(q), 2.6))) *
            (1 + 0.12 * Math.sin(q * 3.2 + ph)) *
            (1 - (S.taper ?? 0.2) * q)
          : Math.sqrt(Math.max(0.1, 1 - q * q * 0.8));
      for (let k = 0; k < 5 && r() > prof(v) * prof(v); k++) v = r() * 2 - 1;
      const q = cl(gauss(r) * (0.55 + 0.25 * V), -1.3 - 0.4 * V, 1.3 + 0.5 * V),
        ang = r() * TAU,
        a2 = ang + (0.3 + 0.15 * V) * Math.sin(ang * 2 + ph) + 0.12 * V * Math.sin(ang * 5 + v * 3 + ph);
      const rad = Math.max(0.3, R * prof(v) * (1 - 0.2 * V) + q * th);
      F.push({
        ang: a2,
        rad,
        b: v * Hh,
        e: Math.min(1.4, Math.abs(q) * 0.8 + Math.abs(v) * 0.4),
        a: Math.cos(a2) * rad,
        c: Math.sin(a2) * rad,
      });
    }
    const sp = S.speed || 0.9;
    place = (f, t, o) => {
      const w = (sp / Math.max(R, 1)) * (0.95 + 0.1 * f.s);
      const an = f.ang + dir * w * t,
        rad = f.rad * (1 + 0.05 * Math.sin(t * 0.5 + an * 2 + f.b));
      const hgt = f.b + 0.1 * Math.sin(t * 0.6 + an + f.s * 6);
      if (RT) RT.at(RT.sAt(t), c0);
      else {
        c0[0] = c00[0];
        c0[1] = c00[1];
        c0[2] = c00[2];
      }
      const la = Math.cos(an) * rad,
        lc = Math.sin(an) * rad * fl;
      o[0] = c0[0] + lean[0] * hgt + ux * la + uz * lc;
      o[1] = c0[1] + hgt;
      o[2] = c0[2] + lean[1] * hgt + uz * la - ux * lc;
      const ta = -Math.sin(an) * dir,
        tc = Math.cos(an) * dir * fl;
      return Math.atan2(ux * ta + uz * tc, uz * ta - ux * tc);
    };
    g.at = (t) => (RT ? RT.at(RT.sAt(t), [0, 0, 0]) : c00);
    g.r = R + th;
  } else if (S.shape === 'cloud') {
    const [A, B, C] = S.ext,
      c0 = S.at,
      face = S.face ?? W.face,
      fx = Math.sin(face),
      fz = Math.cos(face);
    F = [];
    for (let i = 0; i < n; i++) {
      const rad = Math.min(1.4, radius(r)),
        th = r() * TAU,
        z = r() * 2 - 1,
        q = Math.sqrt(1 - z * z);
      const up = z * rad,
        wid = 0.7 + 0.4 * (up + 1) * 0.5;
      F.push({
        a: q * Math.cos(th) * rad * A * wid - up * 0.35 * A,
        b: up * B,
        c: q * Math.sin(th) * rad * C * wid,
        e: rad,
      });
    }
    const dr = S.drift ?? 0.2,
      ph = r() * TAU;
    place = (f, t, o) => {
      const sw = Math.sin(t * 0.95 - f.a * 0.6 + ph) * 0.22;
      const a = f.a + sw + dr * Math.sin(t * f.w + f.p),
        c = f.c + dr * Math.sin(t * f.w * 0.8 + f.p * 2) + 0.15 * Math.sin(t * 0.3 + f.b);
      o[0] = c0[0] + fx * a + fz * c;
      o[1] = c0[1] + f.b + dr * 0.5 * Math.sin(t * f.w * 1.1 + f.p * 3);
      o[2] = c0[2] + fz * a - fx * c;
      return face + 0.2 * Math.sin(t * 0.35 + f.a * 0.7 + f.c);
    };
    g.at = () => c0;
    g.r = Math.max(A, C);
  } else {
    const C = S.keys ? route(S.keys) : loop(S.pts),
      sp = S.speed || 0.9,
      s0 = S.keys ? 0 : C.nearest(S.at) - sp * (S.t || 0);
    const sAt = S.keys ? C.sAt : (t) => s0 + sp * t;
    F = body(S, r, V);
    const o3 = [0, 0, 0],
      flex = S.flex ?? 1,
      [A, B] = S.ext;
    const bend = S.bend ?? (S.shape === 'ribbon' ? 1 : 0.5);
    const ax = S.axis ?? C.yaw(sAt(S.t || 0)),
      ux = Math.sin(ax),
      uz = Math.cos(ax),
      wave = S.wave ?? 5;
    for (const f of F) f.lag = (1 - bend) * cl(-(f.a * 0.8 + f.c * 0.5) / wave, -0.5, 0.5);
    place = (f, t, o) => {
      const s = sAt(t - f.lag) + f.a * bend + 0.12 * Math.sin(t * f.w + f.p);
      C.at(s, o3);
      const h = C.yaw(s),
        tight = C.sharp ? 1 - 0.6 * C.sharp(s) : 1;
      const br = 1 + 0.06 * flex * Math.sin(t * 0.6 - f.a * 0.5);
      const wv = 0.1 * flex * B * Math.sin(t * 0.8 + f.a * 0.6);
      const cc = f.c * br + 0.07 * Math.sin(t * f.w * 0.7 + f.p * 2),
        bb = f.b * br + wv;
      const ch = Math.cos(h),
        sh = Math.sin(h),
        ra = f.a * (1 - bend);
      o[0] = o3[0] + ch * cc * bend * tight + (ux * ra + uz * cc) * (1 - bend);
      o[1] = o3[1] + bb;
      o[2] = o3[2] - sh * cc * bend * tight + (uz * ra - ux * cc) * (1 - bend);
      return h;
    };
    g.at = (t) => C.at(sAt(t), [0, 0, 0]);
    g.r = Math.max(A, B);
  }
  for (const f of F) {
    f.s = r();
    f.w = 0.4 + 0.6 * r();
    f.p = r() * TAU;
  }
  shadeOf(F, S.L, S.ext[1]);
  const per = Math.max(1, Math.round(S.knot || 8));
  const order = F.map((f, i) => i);
  if (S.shape === 'wheel' || S.shape === 'column')
    order.sort((i, j) => Math.floor(F[i].ang / 0.8) - Math.floor(F[j].ang / 0.8) || F[i].b - F[j].b);
  else
    order.sort(
      (i, j) =>
        Math.floor(F[i].a / 1.2) - Math.floor(F[j].a / 1.2) ||
        Math.floor(F[i].c / 1.2) - Math.floor(F[j].c / 1.2) ||
        F[i].b - F[j].b,
    );
  for (let i = 0; i < n; i += per) {
    const mem = order.slice(i, i + per).map((j) => F[j]),
      f0 = mem[mem.length >> 1];
    const k = {
      form: pick(S.forms, r),
      yaw: gauss(r) * spread * 0.7,
      pit: gauss(r) * (0.05 + 0.04 * V),
      roll: gauss(r) * rollV,
      g: give((t, o) => place(f0, t, o), S.clear ?? 0.7, S.give ?? 0.8),
    };
    for (const f of mem) f.k = k;
  }
  const P = [0, 0, 0],
    hover = S.shape === 'cloud';
  const pa = (S.patch ?? (hover ? 0.1 : 0.3)) * rollK * (1 + 0.3 * V),
    p1 = r() * TAU,
    p2 = r() * TAU,
    bias = (S.lean0 || 0) * rollK;
  for (let i = 0; i < n; i++) {
    const f = F[i],
      k = f.k;
    g.L[i] = S.L * (1 + (S.sizeV ?? 0.14) * (1 + 0.35 * V) * cl(gauss(r), -2, 1.6));
    g.form[i] = r() < 0.75 ? k.form : pick(S.forms, r);
    g.seed[i] = r();
    g.shade[i] = f.shade * (S.shade ?? 1);
    g.hz[i] = hz0 * (0.85 + 0.3 * r());
    const gk = 0.9 + 0.2 * r();
    for (let q = 0; q < K; q++) {
      const t = q / BHZ;
      H[q] = place(f, t, P);
      let x = P[0],
        y = P[1],
        z = P[2];
      E[q] = 0;
      if (k.g) {
        const u0 = q / 4,
          m = Math.min(k.g.M - 2, u0 | 0),
          u = u0 - m,
          G = k.g.O;
        x += (G[0][m] + (G[0][m + 1] - G[0][m]) * u) * gk;
        y += (G[1][m] + (G[1][m + 1] - G[1][m]) * u) * gk;
        z += (G[2][m] + (G[2][m + 1] - G[2][m]) * u) * gk;
        E[q] = k.g.hot[m];
      }
      X[q] = x;
      Y[q] = y;
      Z[q] = z;
      Rl[q] =
        bias +
        pa *
          Math.tanh(
            1.8 *
              (Math.sin(f.a * 0.9 + f.b * 1.1 + t * 0.7 + p1) * 0.7 +
                Math.sin(f.c * 1.3 - f.a * 0.5 - t * 0.45 + p2) * 0.6),
          );
    }
    if ((O.part ?? 1) && S.give !== 0) part(X, Y, Z, E, S.give ?? 0.3, f.s);
    const edge = 0.7 + (0.6 + 0.3 * V) * Math.min(1.2 + 0.3 * V, f.e);
    write(g, i, X, Y, Z, H, E, Rl, {
      jy: k.yaw + gauss(r) * spread * 0.75 * edge,
      jp: k.pit + gauss(r) * (0.05 + 0.04 * V) + (S.pitch || 0),
      jr: k.roll + gauss(r) * rollV * 0.7,
      wy: hover ? 0.22 : 0.05,
      wr: 0.07 * rollK,
      w1: 0.5 + 0.8 * r(),
      w2: 0.4 + 0.7 * r(),
      p1: r() * TAU,
      p2: r() * TAU,
      follow: hover ? 0.15 : 1,
      pmax: S.pmax ?? 0.22,
      amp: S.amp ?? (hover ? 0.6 : 0.9),
    });
  }
  return g;
}

export function emit(g, t, out, start, st) {
  const x = cl(t * BHZ, 0, g.K - 1.0001),
    k = x | 0,
    u = x - k,
    D = g.D,
    L = g.L,
    S = g.seed,
    H = g.hz,
    step = g.K * CH;
  for (let i = 0, a = k * CH, o = start * st; i < g.n; i++, a += step, o += st) {
    const b = a + CH;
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
    out[o + 8] = ph % TAU;
    out[o + 9] = D[a + 6] + (D[b + 6] - D[a + 6]) * u;
    out[o + 10] = cl(dy * BHZ * 0.8, -1.5, 1.5);
    out[o + 11] = (ph * 0.5) % TAU;
    out[o + 12] = 0.8;
    out[o + 13] = 0.5;
    out[o + 20] = ((t * 1.7 + S[i]) * TAU) % TAU;
    out[o + 21] = D[a + 7] + (D[b + 7] - D[a + 7]) * u;
    out[o + 22] = g.shade[i];
  }
}
