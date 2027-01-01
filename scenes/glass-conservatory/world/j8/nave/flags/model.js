import { bil, inv, sample } from './layout.js';
import { clamp, mix, ss, hash, rng, vn, ln, gn, fbm, jag, cell } from './noise.js';
import { FLAGS, HOLD, OPEN } from './design.js';

const segD = (x, z, a, b) => {
  const ex = b[0] - a[0],
    ez = b[1] - a[1];
  let t = ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
};
export function holdD(x, z) {
  if (Math.abs(x + 2.977) > 0.5 || Math.abs(z + 19.32) > 0.5) return 1;
  let d = 9;
  for (let i = 0; i < HOLD.length - 1; i++) d = Math.min(d, segD(x, z, HOLD[i], HOLD[i + 1]));
  return d;
}
export const free = (x, z) => ss(0.082, 0.14, holdD(x, z));
export function openAt(x, z) {
  let d = 0;
  for (const o of OPEN) {
    if (Math.abs(x - o[0]) > 0.5 || Math.abs(z - o[1]) > 0.5) continue;
    const ex = o[2] - o[0],
      ez = o[3] - o[1],
      L = Math.hypot(ex, ez),
      t = ((x - o[0]) * ex + (z - o[1]) * ez) / L,
      w = Math.abs(((x - o[0]) * ez - (z - o[1]) * ex) / L);
    if (w > 0.08 || t < -0.1 || t > L + 0.1) continue;
    const k = ss(-0.06, 0.04, Math.min(t, L - t) + (vn(x * 30, z * 30) - 0.5) * 0.05) * ss(0.08, 0.05, w);
    d = Math.max(d, o[4] * k);
  }
  return d;
}

export function quadIn(f, x, z) {
  const [a, b] = inv(f.q, x, z),
    da = Math.min(a, 1 - a) * f.la,
    db = Math.min(b, 1 - b) * f.lb;
  return da < 0 && db < 0 ? -Math.hypot(da, db) : Math.min(da, db);
}

export function plan(flags, pathX, K = 1, method = 0, others = []) {
  const pieces = [];
  const LT = new Float32Array(512);
  for (let i = 0; i < 512; i++) {
    const z = -21 + i * 0.01;
    LT[i] = pathX(z) - 0.04 * Math.sin(z * 1.7);
  }
  const lane = (x, z) => {
    let i = ((z + 21) * 100) | 0;
    i = i < 0 ? 0 : i > 511 ? 511 : i;
    const d = (x - LT[i]) / 0.36;
    return Math.exp(-d * d);
  };
  flags.forEach((f, fi) => {
    const R = rng(f.id * 31 + fi),
      D = FLAGS[f.id] || { res: R.r(12, 24), cleft: R.r(0.6, 1) };
    f.D = D;
    f.R = R;
    f.soft = 16 / D.res;
    f.seed = R() * 200;
    f.ang = R() * 3.14;
    f.ca = Math.cos(f.ang);
    f.sa = Math.sin(f.ang);
    const xs = f.q.map((p) => p[0]),
      zs = f.q.map((p) => p[1]);
    f.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    f.hero = !!D.hero;
    f.step = f.hero ? 0.0026 : 0.004;
    f.tol = f.hero ? 0.00015 : 0.0003;
  });
  for (const f of others) {
    const xs = f.q.map((p) => p[0]),
      zs = f.q.map((p) => p[1]);
    f.box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    f.other = true;
  }
  const all = flags.concat(others);
  for (const f of flags) {
    const D = f.D,
      R = f.R,
      L = (x, z) => {
        const [a, b] = inv(f.q, x, z);
        return [a * f.la, b * f.lb];
      };
    const cut = [f.cut[2], f.cut[1], f.cut[3], f.cut[0]];
    const base = { f, D, K, method, lane };
    if (D.split) {
      const [x0, z0, x1, z1, g0, g1, st] = D.split,
        A = L(x0, z0),
        B = L(x1, z1),
        N = 256,
        C = new Float32Array(N + 1),
        G = new Float32Array(N + 1);
      const KN = [
        [0, 0],
        [0.24, 0.02],
        [0.4, 0.012],
        [0.7, 0.035],
        [1, 0.0],
      ];
      const GW = [
        [0, 1.25],
        [0.13, 0.7],
        [0.27, 1.0],
        [0.38, 1.6],
        [0.52, 0.95],
        [0.62, 0.62],
        [0.76, 1.5],
        [0.88, 1.05],
        [1, 1.3],
      ];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const o = knots(KN, t) + (ln(t * 30, 7.7) - 0.5) * 0.001;
        C[i] = mix(A[0], B[0], t) + o;
        G[i] = mix(g0, g1, t) * knots(GW, t) * Math.min(K, 1.3);
      }
      const at = (A_, t) => {
        const x = clamp(t) * N,
          i = Math.min(N - 1, x | 0);
        return A_[i] + (A_[i + 1] - A_[i]) * (x - i);
      };
      const mid = (A[0] + B[0]) / 2;
      pieces.push({
        ...base,
        W: mid,
        H: f.lb,
        cut: [cut[0], 1, cut[2], cut[3]],
        map: (x, y) => [(x / mid) * (at(C, y / f.lb) - at(G, y / f.lb) / 2), y],
        half: 0,
        st: -st,
        C: (t) => at(C, t),
        gap: (t) => at(G, t),
      });
      pieces.push({
        ...base,
        W: f.la - mid,
        H: f.lb,
        cut: [cut[0], cut[1], cut[2], 1],
        map: (x, y) => {
          const c = at(C, y / f.lb) + at(G, y / f.lb) / 2;
          return [c + (x / (f.la - mid)) * (f.la - c), y];
        },
        half: 1,
        st: 0.005,
        C: (t) => at(C, t),
        gap: (t) => at(G, t),
      });
    } else pieces.push({ ...base, W: f.la, H: f.lb, cut, map: (x, y) => [x, y], half: -1, st: 0 });
  }
  pieces.forEach((p, i) => {
    p.i = i;
    prepare(p, all);
  });
  return { pieces, flags, all, others, lane, K };
}

const knots = (K, t) => {
  let q = 0;
  while (q < K.length - 2 && K[q + 1][0] < t) q++;
  return mix(K[q][1], K[q + 1][1], clamp((t - K[q][0]) / (K[q + 1][0] - K[q][0])));
};

const VW = [
  [0, 1.1],
  [0.1, 0.8],
  [0.22, 1.35],
  [0.33, 1.0],
  [0.45, 0.7],
  [0.58, 1.15],
  [0.7, 1.45],
  [0.82, 0.85],
  [0.92, 1.2],
  [1, 1.0],
];
export const sidePt = (p, s, t) => (s === 0 ? [t, 0] : s === 1 ? [p.W, t] : s === 2 ? [t, p.H] : [0, t]);
export const toW = (p, x, y) => {
  const [a, b] = p.map(x, y);
  return bil(p.f.q, a / p.f.la, b / p.f.lb);
};

function prepare(p, flags) {
  const { f, D, K } = p,
    R = rng(f.id * 7 + p.half + 3);
  p.R = R;
  const soft = f.soft;
  const find = (x, z) => {
    let best = null,
      bd = 0.03;
    for (let s = 0; s < 4; s++) {
      const L = s & 1 ? p.H : p.W;
      for (let k = 0; k <= 100; k++) {
        const t = (L * k) / 100,
          w = toW(p, ...sidePt(p, s, t)),
          d = Math.hypot(w[0] - x, w[1] - z);
        if (d < bd) {
          bd = d;
          best = [s, t];
        }
      }
    }
    return best;
  };
  p.sides = [0, 1, 2, 3].map((s) => {
    const L = s & 1 ? p.H : p.W,
      n = Math.ceil(L / 0.002) + 1,
      S = {
        s,
        L,
        n,
        inset: new Float32Array(n),
        roll: new Float32Array(n),
        gap: new Float32Array(n),
        nb: new Int16Array(n).fill(-1),
        chips: [],
        cut: p.cut[s],
      };
    const m = Math.max(2, Math.ceil(L / 0.03)),
      G = [],
      NB = [];
    for (let k = 0; k <= m; k++) {
      const t = clamp((L * k) / m, 0.01, L - 0.01),
        [x, y] = sidePt(p, s, t),
        a = toW(p, x, y),
        c = toW(p, p.W / 2, p.H / 2);
      const o =
        s === 0 ? toW(p, x, 0.02) : s === 1 ? toW(p, p.W - 0.02, y) : s === 2 ? toW(p, x, p.H - 0.02) : toW(p, 0.02, y);
      let ox = a[0] - o[0],
        oz = a[1] - o[1];
      const l = Math.hypot(ox, oz);
      ox /= l;
      oz /= l;
      let g = 0.03,
        nb = -1;
      for (let q = 0; q < flags.length; q++) {
        const F = flags[q];
        if (
          F === f ||
          a[0] < F.box[0] - 0.06 ||
          a[0] > F.box[2] + 0.06 ||
          a[1] < F.box[1] - 0.06 ||
          a[1] > F.box[3] + 0.06
        )
          continue;
        const d = -quadIn(F, a[0] + ox * 0.03, a[1] + oz * 0.03) + 0.03;
        if (d < g) {
          g = Math.max(d, 0);
          nb = q;
        }
      }
      G.push(g);
      NB.push(nb);
    }
    S.outer = NB.filter((v) => v >= 0).length < m * 0.4 && !S.cut;
    S.edge = NB.some((v) => v >= 0 && flags[v].other);
    const sd = R() * 100,
      lean = R.r(-1, 1);
    for (let k = 0; k < n; k++) {
      const t = Math.min(L, k * 0.002),
        u = (t / L) * m,
        i = Math.min(m - 1, u | 0),
        g = mix(G[i], G[i + 1], u - i);
      S.nb[k] = NB[Math.round(u)];
      const [x, z] = toW(p, ...sidePt(p, s, t)),
        fr = free(x, z),
        tr = p.lane(x, z),
        op = openAt(x, z);
      S.gap[k] = g;
      if (S.cut) {
        S.inset[k] = 0;
        S.roll[k] =
          p.half === 1
            ? 0.012 * knots(VW, t / L) * (0.9 + 0.2 * ln(t * 45, 2.3))
            : p.half === 0
              ? 0.005 * knots(VW, 1 - t / L)
              : 0.006;
        continue;
      }
      const slow = vn(x * 5 + 11, z * 5),
        own = vn(t * 9 + sd, sd),
        fine = (ln(t * 50, sd) - 0.5) * 0.0008 + (ln(t * 16, sd + 4) - 0.5) * 0.003;
      let want = mix(0.012, 0.02, ss(0.25, 0.8, slow * 0.7 + own * 0.3)) * (1.1 - 0.2 * tr);
      want *= 0.6 + 0.4 * K;
      let ins = S.outer
        ? 0.001 + 0.004 * own
        : clamp((want - g) / 2 + lean * (t / L - 0.5) * 0.003, -Math.min(0.003, g * 0.3), 0.012);
      S.inset[k] = (ins + fine) * fr;
      const worn = clamp(tr * soft * 0.9 + (D.dy > 0 ? 0.35 : 0) + (vn(t * 6, sd + 9) - 0.5) * 0.6);
      S.roll[k] = mix(0.006, mix(0.006, 0.011, worn) * (0.7 + 0.3 * K), fr);
    }
    return S;
  });
  const addChip = (s, t, d, hl, fr) => {
    const S = p.sides[s];
    const [x, z] = toW(p, ...sidePt(p, s, t));
    if (holdD(x, z) < 0.16) return;
    S.chips.push({
      t,
      d: d * K,
      hl: hl * (0.8 + 0.2 * K),
      reach: hl * R.r(0.6, 0.8),
      fr,
      sk: R.r(-0.35, 0.35),
      sd: R() * 50,
    });
  };
  for (const [x, z, d, hl, fr] of D.chips || []) {
    const h = find(x, z);
    if (h && !p.sides[h[0]].cut) addChip(h[0], h[1], d, hl, fr);
  }
  p.cor = [0, 1, 2, 3].map((c) => {
    const s0 = p.sides[c],
      s1 = p.sides[(c + 3) & 3],
      [x, z] = toW(p, c === 1 || c === 2 ? p.W : 0, c >= 2 ? p.H : 0);
    let brk = 0;
    for (const [cx, cz, sz, hf] of D.corners || [])
      if ((hf === undefined || hf === p.half) && Math.hypot(cx - x, cz - z) < 0.08) brk = sz * K;
    if ((s0.cut || s1.cut) && !brk) return { r: 0.004, brk: 0 };
    return { r: mix(0.004, R.r(0.008, 0.016), free(x, z)), brk, a: R.r(0.85, 1.2) };
  });
  for (const S of p.sides)
    for (let k = 0; k < S.n; k++) {
      const t = Math.min(S.L, k * 0.002);
      let b = 0;
      for (const c of S.chips) {
        const q = (t - c.t) / c.hl;
        if (Math.abs(q) < 1)
          b = Math.max(
            b,
            c.d * 1.2 * Math.pow(1 - Math.abs(q + c.sk * (1 - Math.abs(q))), 0.8) * (0.8 + 0.4 * ln(t * 90, c.sd)),
          );
      }
      S.inset[k] += S.cut ? b * 0.5 : b;
    }
  for (let c = 0; c < 4; c++) {
    const C = p.cor[c];
    if (!C.brk) continue;
    for (const s of [c, (c + 3) & 3]) {
      const S = p.sides[s],
        end = s & 1 ? c >= 2 : c === 1 || c === 2,
        r1 = C.brk * (s & 1 ? C.a : 1 / C.a),
        r2 = C.brk * (s & 1 ? 1 / C.a : C.a);
      for (let k = 0; k < S.n; k++) {
        const t = Math.min(S.L, k * 0.002),
          e = end ? S.L - t : t;
        if (e < r1 * 0.8) S.inset[k] += r2 * 0.4 * (1 - e / (r1 * 0.8)) * (0.94 + 0.12 * ln(e * 40, c));
      }
    }
  }
  for (const S of p.sides) {
    const B = S.inset,
      k1 = 0.002 * 1.2;
    for (let k = 1; k < S.n; k++) B[k] = Math.max(B[k], B[k - 1] - k1);
    for (let k = S.n - 2; k >= 0; k--) B[k] = Math.max(B[k], B[k + 1] - k1);
  }
  if (D.scar) {
    const [x, z, a, b, d, an] = D.scar,
      [u, v] = inv(f.q, x, z);
    p.scar = { x: u * f.la, y: v * f.lb, a, b, d: d * K, c: Math.cos(an), s: Math.sin(an) };
  }
}
export const prof = (S, A, t) => {
  const x = clamp(t, 0, S.L) / 0.002,
    i = Math.min(S.n - 2, x | 0);
  return A[i] + (A[i + 1] - A[i]) * (x - i);
};

export function broad(p, lx, ly, x, z) {
  const f = p.f,
    D = p.D,
    K = p.K,
    a = lx / f.la,
    b = ly / f.lb,
    y0 = sample(f, a, b, 0);
  let d = 0;
  if (D.lift) {
    const L = D.lift,
      ex = L[2] - L[0],
      ez = L[3] - L[1];
    d += mix(L[4], L[5], clamp(((x - L[0]) * ex + (z - L[1]) * ez) / (ex * ex + ez * ez)));
  }
  if (p.half === 0) {
    const c = p.C(b);
    d += p.st * mix(0.25, 1, clamp(lx / c)) * mix(0.6, 1, b);
  }
  if (p.half === 1) {
    const c = p.C(b);
    d += p.st * (1 - ss(0.02, 0.16, lx - c));
  }
  const tr = p.lane(x, z),
    u = a * 2 - 1,
    v = b * 2 - 1;
  const dish = (0.001 + 0.003 * tr) * f.soft * (0.55 + 0.45 * Math.exp(-(u * u + v * v) * 1.2));
  d += 0.003 - dish;
  return y0 + clamp(d * K, -0.016, 0.018) * free(x, z);
}

function relief(p, lx, ly, w, e) {
  const f = p.f,
    D = p.D,
    X = lx * f.ca - ly * f.sa + f.seed,
    Y = lx * f.sa + ly * f.ca + f.seed * 0.7;
  const amp = (D.cleft ?? 0.8) * p.K;
  const zone = (1 - ss(0.04, 0.2, e)) * ss(0.35, 0.6, vn(X * 5 + 40, Y * 5));
  let h = gn(X * 6, Y * 6) * 0.0012 * amp;
  if (zone > 0.01) {
    const n1 = fbm(X * 4, Y * 8, 2) + 0.25 * jag(X * 10, Y * 16, 2);
    const lay = n1 * 2.2,
      fl = Math.floor(lay),
      fr = lay - fl;
    const terr = (fl + ss(0.85, 1, fr)) / 2.2 - n1;
    h += terr * 0.006 * zone * amp * (1 - 0.5 * w) + (ln(X * 90, Y * 90) - 0.5) * 0.0006 * zone;
  }
  return h;
}

export function sculpt(p) {
  const f = p.f,
    B = 32,
    st = f.step;
  const nx = Math.max(B, Math.round(p.W / st / B) * B),
    ny = Math.max(B, Math.round(p.H / st / B) * B),
    W1 = nx + 1,
    N = W1 * (ny + 1);
  const axis = (L, n) => {
    const A = new Float64Array(n + 1),
      k = 0.55,
      r = Math.min(0.05, L / 4);
    const dens = (t) => 1 + 1.6 * (1 - ss(0, r, Math.min(t, L - t)));
    let acc = 0;
    const M = 2000,
      C = new Float64Array(M + 1);
    for (let i = 0; i < M; i++) {
      acc += dens(((i + 0.5) / M) * L);
      C[i + 1] = acc;
    }
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const c = (acc * i) / n;
      while (j < M - 1 && C[j + 1] < c) j++;
      A[i] = ((j + (c - C[j]) / (C[j + 1] - C[j])) / M) * L;
    }
    A[n] = L;
    return A;
  };
  const AX = axis(p.W, nx),
    AY = axis(p.H, ny);
  const P = new Float32Array(N * 3),
    LX = new Float32Array(N),
    LY = new Float32Array(N),
    E = new Float32Array(N),
    FR = new Float32Array(N),
    WR = new Float32Array(N),
    TOP = new Float32Array(N);
  const [S0, S1, S2, S3] = p.sides,
    q = f.q;
  const lipAt = (A, n, S) => {
    let m = 0;
    for (let k = 0; k < S.n; k++) m += S.roll[k];
    m /= S.n;
    let i = 4;
    while (i + 4 < n / 4 && Math.abs(A[i + 4] - m) < Math.abs(A[i] - m)) i += 4;
    return A[i];
  };
  const c3 = lipAt(AX, nx, S3),
    c1 = p.W - AX[nx - AX.indexOf(lipAt(AX, nx, S1))],
    c0 = lipAt(AY, ny, S0),
    c2 = p.H - AY[ny - AY.indexOf(lipAt(AY, ny, S2))];
  const lay = (t, R, b, c, r) => (t <= c ? b + (t / c) * r : b + r + ((t - c) / (R - c)) * (R - b - r));
  const remap = (t, L, b0, b1, r0, r1, k0, k1) => {
    const R = Math.min(L / 2, 0.12);
    if (t < R) return lay(t, R, b0, k0, r0);
    if (L - t < R) return L - lay(L - t, R, b1, k1, r1);
    return t;
  };
  const sc = p.scar;
  for (let j = 0; j <= ny; j++) {
    const ty = AY[j],
      i3 = prof(S3, S3.inset, ty),
      i1 = prof(S1, S1.inset, ty),
      r3 = prof(S3, S3.roll, ty),
      r1 = prof(S1, S1.roll, ty);
    for (let i = 0; i <= nx; i++) {
      const tx = AX[i],
        k = j * W1 + i,
        i0 = prof(S0, S0.inset, tx),
        i2 = prof(S2, S2.inset, tx);
      const r0 = prof(S0, S0.roll, tx),
        r2 = prof(S2, S2.roll, tx);
      let x = remap(tx, p.W, i3, i1, r3, r1, c3, c1),
        y = remap(ty, p.H, i0, i2, r0, r2, c0, c2);
      const cx = tx < p.W / 2 ? 0 : 1,
        cy = ty < p.H / 2 ? 0 : 1,
        C = p.cor[cy ? (cx ? 2 : 3) : cx],
        cr = C.brk ? 0.012 : C.r;
      let ex = cx ? p.W - i1 - x : x - i3,
        ey = cy ? p.H - i2 - y : y - i0;
      if (ex < cr && ey < cr) {
        const u = (cr - ex) / cr,
          v = (cr - ey) / cr,
          u2 = u * Math.sqrt(1 - (v * v) / 2),
          v2 = v * Math.sqrt(1 - (u * u) / 2);
        const nx_ = cr - u2 * cr,
          ny_ = cr - v2 * cr;
        x += cx ? ex - nx_ : nx_ - ex;
        y += cy ? ey - ny_ : ny_ - ey;
        ex = nx_;
        ey = ny_;
      }
      let e = Math.min(ex, ey);
      if (ex < cr && ey < cr) e = cr - Math.hypot(cr - ex, cr - ey);
      const rx = cx ? r1 : r3,
        ry = cy ? r2 : r0;
      let lx = x,
        ly = y;
      if (p.half >= 0) {
        const m = p.map(x, y);
        lx = m[0];
        ly = m[1];
      }
      const a = lx / f.la,
        b = ly / f.lb;
      const wx = (q[0][0] + (q[1][0] - q[0][0]) * a) * (1 - b) + (q[3][0] + (q[2][0] - q[3][0]) * a) * b,
        wz = (q[0][1] + (q[1][1] - q[0][1]) * a) * (1 - b) + (q[3][1] + (q[2][1] - q[3][1]) * a) * b;
      const fr = free(wx, wz),
        top = broad(p, lx, ly, wx, wz);
      const w = clamp(p.lane(wx, wz) * (0.6 + 0.5 * f.soft) + 0.25 * gn(lx * 5 + f.seed, ly * 5) + 0.1);
      let h = relief(p, lx, ly, w, e) * fr,
        fresh = 0;
      const sh = (d, r) => {
        if (d >= r - 1e-6) return 0;
        return Math.min(r * 0.7, 0.006) * (1 - Math.max(d, 0) / r);
      };
      const onCut = p.half >= 0 && (p.half ? !cx : cx);
      let roll = Math.max(onCut ? 0 : sh(ex, rx), sh(ey, ry));
      if (ex < cr && ey < cr) roll = Math.max(roll, sh(e, onCut ? ry : (rx + ry) / 2));
      if (onCut && ex < rx + 1e-6) {
        const t = clamp(1 - ex / rx),
          v = rx / (p.half ? 0.012 : 0.005);
        roll = Math.max(
          roll,
          (p.half ? 0.011 : 0.0045) * (0.6 + 0.4 * v) * p.K * t +
            (p.half ? jag(ly * 60, ex * 120, 2) * 0.003 * 4 * t * (1 - t) : 0),
        );
        if (p.half) fresh = 1;
      }
      let cutd = 0;
      if (e < 0.07)
        for (let s = 0; s < 4; s++) {
          const S = p.sides[s];
          if (!S.chips.length) continue;
          const d = s === 0 ? y - i0 : s === 1 ? p.W - i1 - x : s === 2 ? p.H - i2 - y : x - i3;
          if (d > 0.065) continue;
          const t = s & 1 ? ty : tx;
          for (const c of S.chips) {
            let u = (t - c.t) / c.hl;
            if (u < -1.2 || u > 1.2) continue;
            u += c.sk * (1 - Math.min(1, Math.abs(u)));
            const jg = 0.2 * (ln(t * 40, c.sd) - 0.5) + 0.08 * (ln(t * 120 + d * 80, c.sd) - 0.5),
              rr = Math.sqrt(u * u + (d / c.reach) ** 2) + jg;
            if (rr < 1) {
              const dep = c.d * (0.3 + 0.7 * (1 - rr)) * ss(1, 0.9, rr);
              if (dep > cutd) {
                cutd = dep;
                fresh = Math.max(fresh, c.fr * ss(1, 0.85, rr));
              }
            }
          }
        }
      if (C.brk && ex < C.brk * 1.3 && ey < C.brk * 1.3) {
        const ox_ = cx ? p.W - x : x,
          oy_ = cy ? p.H - y : y,
          rr = (ox_ * C.a + oy_ / C.a) / (C.brk * 1.2) + 0.1 * jag(lx * 25, ly * 25, 2);
        if (rr < 1) {
          const dep = 0.016 * p.K * (0.3 + 0.7 * clamp((1 - rr) / 0.6)) * ss(1, 0.93, rr);
          if (dep > cutd) {
            cutd = dep;
            fresh = ss(1, 0.93, rr);
          }
        }
      }
      if (sc) {
        const dx = lx - sc.x,
          dy = ly - sc.y,
          u = (dx * sc.c + dy * sc.s) / sc.a,
          v = (-dx * sc.s + dy * sc.c) / sc.b;
        if (u * u + v * v < 2.2) {
          const n = jag(lx * 12 + 3, ly * 12, 3) * 0.35,
            ends = ss(1.05, 0.6, Math.abs(u) + n * 0.5);
          const vv = v + n,
            lip = ss(1.0, 0.85, vv),
            ramp = ss(-1.1, 0.7, vv),
            dep = sc.d * lip * ramp * ends;
          if (dep > 0) {
            h = h * (1 - 0.7 * lip * ramp) - dep;
            fresh = Math.max(fresh, clamp((dep / sc.d) * 1.4));
          }
        }
      }
      const drop = Math.max(roll, cutd + roll * 0.35);
      P[k * 3] = wx;
      P[k * 3 + 1] = top + h - drop;
      P[k * 3 + 2] = wz;
      LX[k] = lx;
      LY[k] = ly;
      E[k] = e;
      FR[k] = fresh;
      WR[k] = w;
      TOP[k] = top;
    }
  }
  Object.assign(p, { nx, ny, P, LX, LY, E, FR, WR, TOP, AX, AY });
  return p;
}
