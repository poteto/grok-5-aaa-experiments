import { WING2D as D } from './rig.js';

const lerp = (a, b, t) => a + (b - a) * t,
  cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = cl((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const L2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const rng = (s) => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
function rail(p) {
  const c = [0];
  for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const T = c.at(-1);
  return (x) => {
    const d = cl(x) * T;
    let i = 0;
    while (i < c.length - 2 && c[i + 1] < d) i++;
    return L2(p[i], p[i + 1], (d - c[i]) / (c[i + 1] - c[i] || 1));
  };
}
function inward(a, b, c) {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    l = Math.hypot(ex, ey);
  let n = [-ey / l, ex / l];
  const m = L2(a, b, 0.5);
  if ((c[0] - m[0]) * n[0] + (c[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]];
  return [n, l];
}

export function panels() {
  const F = D.F.map((f) => [D.W, ...f]),
    out = [];
  for (let i = 0; i < 3; i++) {
    const A = rail(F[i]),
      B = rail(F[i + 1]),
      [e, l] = inward(F[i][3], F[i + 1][3], D.W);
    out.push({
      kind: 0,
      at: (u, v) => {
        const s = Math.pow(Math.sin(Math.PI * u), 0.85) * (D.scallop[i] - 0.02) * l * v * v,
          p = L2(A(v), B(v), u);
        return [p[0] + e[0] * s, p[1] + e[1] * s];
      },
    });
  }
  const inner = [D.S, [lerp(D.S[0], D.flank[0], 0.5), -0.9], D.flank, D.hip, L2(D.hip, D.knee, 0.5), D.knee, D.ankle],
    arm = [D.S, D.E, D.W];
  const A = rail(inner),
    B = rail(F[3]),
    T = rail(arm),
    [e, l] = inward(D.ankle, F[3][3], L2(D.E, D.hip, 0.5));
  out.push({
    kind: 1,
    at: (u, v) => {
      const s = Math.pow(Math.sin(Math.PI * u), 0.85) * (D.scallop[3] - 0.02) * l,
        a = A(v),
        b = B(v),
        t = T(u),
        m = L2(D.ankle, F[3][3], u);
      return [0, 1].map(
        (k) =>
          (1 - v) * t[k] +
          v * (m[k] + e[k] * s) +
          (1 - u) * a[k] +
          u * b[k] -
          ((1 - u) * (1 - v) * inner[0][k] + u * (1 - v) * F[3][0][k] + (1 - u) * v * D.ankle[k] + u * v * F[3][3][k]),
      );
    },
  });
  return out;
}

let LAYOUT = null;
function layout(W, H) {
  if (LAYOUT) return LAYOUT;
  const w = W >> 2,
    h = H >> 2,
    U = new Float32Array(w * h),
    V = new Float32Array(w * h),
    K = new Int8Array(w * h).fill(-1),
    S = new Float32Array(w * h).fill(0),
    E = new Float32Array(w * h);
  const bx = D.box,
    px = (p) => [((p[0] - bx[0]) / bx[2]) * w, ((p[1] - bx[1]) / bx[3]) * h];
  panels().forEach((P, id) => {
    const nu = 24,
      nv = 28,
      G = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          p = P.at(u, v),
          a = P.at(0, v),
          b = P.at(1, v),
          t = P.at(u, 0),
          e = P.at(u, 1);
        const wd = Math.hypot(b[0] - a[0], b[1] - a[1]),
          ln = Math.hypot(e[0] - t[0], e[1] - t[1]);
        let s = Math.min(u, 1 - u) * wd;
        if (P.kind === 1) s = Math.min(s, v * ln);
        G.push([...px(p), u, v, s, (1 - v) * ln]);
      }
    const tri = (A, B, C) => {
      const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))),
        x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], C[0]))),
        y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))),
        y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (!det) return;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const qx = x + 0.5 - A[0],
            qy = y + 0.5 - A[1],
            b = (qx * (C[1] - A[1]) - (C[0] - A[0]) * qy) / det,
            c = ((B[0] - A[0]) * qy - qx * (B[1] - A[1])) / det,
            a = 1 - b - c;
          if (a < -0.01 || b < -0.01 || c < -0.01) continue;
          const o = y * w + x,
            f = (k) => a * A[k] + b * B[k] + c * C[k];
          U[o] = f(2);
          V[o] = f(3);
          S[o] = f(4);
          E[o] = f(5);
          K[o] = id;
        }
    };
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        tri(G[a], G[a + 1], G[a + nu + 1]);
        tri(G[a + 1], G[a + nu + 2], G[a + nu + 1]);
      }
  });
  return (LAYOUT = { w, h, U, V, K, S, E });
}

function grow(P, R) {
  const att = [],
    nA = P.kind ? 320 : 190;
  for (let i = 0; i < nA; i++) {
    const u = 0.06 + 0.88 * R(),
      v = 0.12 + 0.84 * Math.sqrt(R());
    att.push(P.at(u, v));
  }
  const X = [],
    Y = [],
    par = [],
    dx = [],
    dy = [];
  const node = (p, q, d) => {
    X.push(p[0]);
    Y.push(p[1]);
    par.push(q);
    dx.push(d[0]);
    dy.push(d[1]);
    return X.length - 1;
  };
  const dirTo = (a, b) => {
    const x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const seeds = P.kind
    ? [
        [0.25, 0.02],
        [0.6, 0.02],
        [0.9, 0.05],
        [0.02, 0.45],
        [0.98, 0.4],
      ]
    : [
        [0.5, 0.1],
        [0.03, 0.4],
        [0.97, 0.55],
      ];
  for (const [u, v] of seeds) {
    const a = P.at(u, v),
      b = P.at(lerp(u, 0.5, 0.5), v + 0.2);
    node(a, -1, dirTo(a, b));
  }
  const step = 0.16,
    infl = 2.6,
    kill = 0.42;
  let live = att;
  for (let it = 0; it < 90 && live.length; it++) {
    const acc = new Map(),
      keep = [];
    for (const a of live) {
      let best = -1,
        bd = infl * infl;
      for (let i = 0; i < X.length; i++) {
        const d = (X[i] - a[0]) ** 2 + (Y[i] - a[1]) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (bd < kill * kill) continue;
      keep.push(a);
      if (best < 0) continue;
      const l = Math.sqrt(bd);
      let s = acc.get(best);
      if (!s) acc.set(best, (s = [0, 0]));
      s[0] += (a[0] - X[best]) / l;
      s[1] += (a[1] - Y[best]) / l;
    }
    live = keep;
    if (!acc.size) break;
    for (const [i, s] of acc) {
      let x = s[0],
        y = s[1];
      const l = Math.hypot(x, y) || 1;
      x = x / l + dx[i] * 0.9 + (R() - 0.5) * 0.35;
      y = y / l + dy[i] * 0.9 + (R() - 0.5) * 0.35;
      const m = Math.hypot(x, y) || 1;
      node([X[i] + (x / m) * step, Y[i] + (y / m) * step], i, [x / m, y / m]);
    }
    if (X.length > 1500) break;
  }
  const g = 2.7,
    n = X.length,
    r = new Float32Array(n),
    kids = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) {
    if (!kids[i]) r[i] = 1;
    if (par[i] >= 0) {
      r[par[i]] += r[i];
      kids[par[i]]++;
    }
  }
  for (let i = 0; i < n; i++) r[i] = Math.pow(r[i], 1 / g);
  for (let k = 0; k < 3; k++) {
    const sx = Float32Array.from(X),
      sy = Float32Array.from(Y),
      c = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++)
      if (par[i] >= 0) {
        const p = par[i];
        sx[i] += X[p];
        sy[i] += Y[p];
        c[i]++;
        sx[p] += X[i];
        sy[p] += Y[i];
        c[p]++;
      }
    for (let i = 0; i < n; i++)
      if (par[i] >= 0) {
        X[i] = sx[i] / c[i];
        Y[i] = sy[i] / c[i];
      }
  }
  const loops = [];
  for (let i = 0; i < n; i++)
    if (!kids[i] && R() < 0.18) {
      let best = -1,
        bd = 1.0;
      for (let j = 0; j < n; j += 2) {
        if (Math.abs(j - i) < 25) continue;
        const d = Math.hypot(X[i] - X[j], Y[i] - Y[j]);
        if (d < bd && d > 0.3) {
          bd = d;
          best = j;
        }
      }
      if (best >= 0) loops.push([i, best]);
    }
  return { X, Y, par, r, loops };
}

const h2 = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function n2(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return lerp(lerp(h2(i, j, s), h2(i + 1, j, s), u), lerp(h2(i, j + 1, s), h2(i + 1, j + 1, s), u), v);
}

export function enrich(S, W, H, stroke, seed) {
  const [TH, PG, GL, , , , , , VE] = S,
    R = rng(seed),
    bx = D.box;
  const tx = (x) => ((x - bx[0]) / bx[2]) * W,
    ty = (y) => ((y - bx[1]) / bx[3]) * H;
  const NV = new Float32Array(W * H),
    HALO = new Float32Array(W * H);
  const xs = new Float32Array(2),
    ys = new Float32Array(2),
    rs = new Float32Array(2),
    as = new Float32Array(2);
  for (const P of panels()) {
    const T = grow(P, R),
      k = P.kind ? 0.75 : 0.7;
    for (let i = 0; i < T.X.length; i++) {
      const p = T.par[i];
      if (p < 0) continue;
      xs[0] = tx(T.X[p]);
      ys[0] = ty(T.Y[p]);
      xs[1] = tx(T.X[i]);
      ys[1] = ty(T.Y[i]);
      const a = T.r[i] * k,
        b = Math.min(T.r[p], T.r[i] * 1.3) * k;
      rs[0] = Math.max(0.7, Math.min(4, b));
      rs[1] = Math.max(0.7, Math.min(4, a));
      as[0] = as[1] = cl(0.25 + a * 0.35);
      stroke(NV, 2, xs, ys, rs, as, 0);
      if (a > 1.2) {
        rs[0] = b * 5;
        rs[1] = a * 5;
        as[0] = as[1] = cl(a * 0.25);
        stroke(HALO, 2, xs, ys, rs, as, 1);
      }
    }
    for (const [i, j] of T.loops) {
      xs[0] = tx(T.X[i]);
      ys[0] = ty(T.Y[i]);
      xs[1] = tx(T.X[j]);
      ys[1] = ty(T.Y[j]);
      rs[0] = rs[1] = 0.7;
      as[0] = as[1] = 0.35;
      stroke(NV, 2, xs, ys, rs, as, 0);
    }
  }
  const Ly = layout(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x,
        q = (y >> 2) * Ly.w + (x >> 2),
        id = Ly.K[q];
      VE[o] = Math.max(VE[o] * 0.8, NV[o] * 0.9);
      if (id < 0) continue;
      const fx = Math.min(Ly.w - 1.001, Math.max(0, (x + 0.5) / 4 - 0.5)),
        fy = Math.min(Ly.h - 1.001, Math.max(0, (y + 0.5) / 4 - 0.5));
      const i0 = fx | 0,
        j0 = fy | 0,
        u0 = fx - i0,
        v0 = fy - j0,
        b0 = j0 * Ly.w + i0;
      const f = (A) => {
        if (Ly.K[b0] !== id || Ly.K[b0 + 1] !== id || Ly.K[b0 + Ly.w] !== id || Ly.K[b0 + Ly.w + 1] !== id) return A[q];
        return lerp(lerp(A[b0], A[b0 + 1], u0), lerp(A[b0 + Ly.w], A[b0 + Ly.w + 1], u0), v0);
      };
      const u = f(Ly.U),
        v = f(Ly.V),
        s = f(Ly.S),
        e = f(Ly.E);
      const mx = bx[0] + (x / W) * bx[2],
        my = bx[1] + (y / H) * bx[3];
      const nz = n2(mx * 0.7, my * 0.7, seed) * 0.6 + n2(mx * 2.3, my * 2.3, seed + 1) * 0.4 - 0.5;
      const reach = (id === 3 ? 1.2 : 0.45) * (1.25 - 0.6 * v);
      let th =
        (id === 3 ? 0.6 : 0.4) * Math.exp(-Math.max(0, s + 0.5 * nz) / reach) +
        0.35 * (1 - ss(0.1, 0.55, v + 0.2 * nz)) +
        0.22 * (1 - ss(0, 0.7, e + 0.4 * nz));
      if (id === 3) th += 0.35 * (1 - ss(0.05, 0.4, u + 0.15 * nz));
      th += 0.12 + 0.12 * nz + 0.12 * HALO[o];
      TH[o] = cl(lerp(TH[o] * (id === 3 ? 0.9 : 0.75), th, 0.6));
      const band = ss(0.55, 0.8, v + 0.25 * nz) * (1 - ss(0.9, 1.0, v)) * (0.5 + n2(mx * 1.3, my * 1.3, seed + 5));
      const fleck = ss(0.72, 0.85, n2(mx * 4, my * 4, seed + 9)) * ss(0.3, 0.7, n2(mx * 0.8, my * 0.8, seed + 3));
      PG[o] = cl(
        lerp(PG[o] * 0.8, 0.3 * Math.exp(-s / 0.4) + 0.4 * band + 0.4 * fleck + 0.2 * HALO[o] + 0.15 * nz, 0.6),
      );
      GL[o] = cl(GL[o] * 0.6 + 0.4 * (1 - TH[o]) + 0.2 * nz);
    }
}
