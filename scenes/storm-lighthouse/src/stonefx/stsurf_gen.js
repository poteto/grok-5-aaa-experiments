function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  return f;
}
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function lattice(R, nx, ny = nx) {
  const g = new Float32Array(nx * ny);
  for (let i = 0; i < g.length; i++) g[i] = R();
  return (x, y) => {
    x *= nx;
    y *= ny;
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = ((i % nx) + nx) % nx,
      b = (a + 1) % nx,
      c = ((j % ny) + ny) % ny,
      d = (c + 1) % ny;
    const p = g[c * nx + a] + (g[c * nx + b] - g[c * nx + a]) * u,
      q = g[d * nx + a] + (g[d * nx + b] - g[d * nx + a]) * u;
    return p + (q - p) * v;
  };
}
function fbm(R, nx, ny, o) {
  const L = [];
  for (let k = 0; k < o; k++) L.push(lattice(R, nx << k, ny << k));
  return (x, y) => {
    let t = 0,
      w = 0.5,
      s = 0;
    for (const l of L) {
      t += l(x, y) * w;
      s += w;
      w *= 0.5;
    }
    return t / s;
  };
}

function field(n, f, norm = true) {
  const A = new Float32Array(n * n);
  let lo = 1e9,
    hi = -1e9;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const v = f(i / n, j / n);
      A[j * n + i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  if (norm) {
    const k = 1 / (hi - lo || 1);
    for (let i = 0; i < A.length; i++) A[i] = (A[i] - lo) * k;
  }
  return A;
}

function equalise(A) {
  const H = new Uint32Array(1024);
  for (const v of A) H[Math.min(1023, (v * 1024) | 0)]++;
  const C = new Float32Array(1024);
  let s = 0;
  for (let i = 0; i < 1024; i++) {
    C[i] = (s + H[i] / 2) / A.length;
    s += H[i];
  }
  for (let i = 0; i < A.length; i++) A[i] = C[Math.min(1023, (A[i] * 1024) | 0)];
  return A;
}
function pack(n, N, ch) {
  const a = new Uint8Array(N * N * 4),
    b = new Uint8Array(N * N * 4),
    k = n / N;
  for (let c = 0; c < 8; c++) {
    const A = ch[c],
      O = c < 4 ? a : b,
      o = c & 3;
    for (let j = 0; j < N; j++) {
      const y = j * k,
        j0 = y | 0,
        fy = y - j0,
        r0 = (j0 % n) * n,
        r1 = ((j0 + 1) % n) * n;
      for (let i = 0; i < N; i++) {
        const x = i * k,
          i0 = x | 0,
          fx = x - i0,
          i1 = (i0 + 1) % n;
        const p = A[r0 + i0] + (A[r0 + i1] - A[r0 + i0]) * fx,
          q = A[r1 + i0] + (A[r1 + i1] - A[r1 + i0]) * fx;
        O[(j * N + i) * 4 + o] = (cl(p + (q - p) * fy) * 255 + 0.5) | 0;
      }
    }
  }
  return { a, b };
}

const mixf = (a, b, t) => a + (b - a) * t;
function wrapBlur(A, n, r) {
  const T = new Float32Array(n * n),
    O = new Float32Array(n * n),
    k = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += A[j * n + ((i + n) % n)];
    for (let i = 0; i < n; i++) {
      T[j * n + i] = s * k;
      s += A[j * n + ((i + r + 1) % n)] - A[j * n + ((i - r + n) % n)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += T[((j + n) % n) * n + i];
    for (let j = 0; j < n; j++) {
      O[j * n + i] = s * k;
      s += T[((j + r + 1) % n) * n + i] - T[((j - r + n) % n) * n + i];
    }
  }
  return O;
}
const norm = (A) => {
  let lo = 1e9,
    hi = -1e9;
  for (const v of A) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const k = 1 / (hi - lo || 1);
  for (let i = 0; i < A.length; i++) A[i] = (A[i] - lo) * k;
  return A;
};

export function genRelief(N, seed = 31) {
  const n = Math.min(N, 1024),
    S = n * n,
    R = rng(seed),
    px = n / 1024;
  const W = (i) => ((i % n) + n) % n;
  const H = new Float32Array(S),
    tone = new Float32Array(S).fill(0.5),
    pit = new Float32Array(S),
    crack = new Float32Array(S);
  const dens = equalise(field(128, fbm(R, 4, 4, 3))),
    dens2 = equalise(field(128, fbm(R, 5, 5, 3)));
  const at = (A, x, y) => A[(((W(y | 0) * 128) / n) | 0) * 128 + (((W(x | 0) * 128) / n) | 0)];
  const jag = field(512, fbm(R, 48, 48, 3));
  const J = (x, y) => jag[(((W(y | 0) * 512) / n) | 0) * 512 + (((W(x | 0) * 512) / n) | 0)] - 0.5;
  const r1 = fbm(R, 6, 6, 4),
    r2 = fbm(R, 12, 12, 3),
    wx = fbm(R, 5, 5, 2),
    wy = fbm(R, 5, 5, 2);
  const g0 = field(512, (x, y) => {
    const u = x + (wx(x, y) - 0.5) * 0.12,
      v = y + (wy(x, y) - 0.5) * 0.12;
    return (1 - Math.abs(r1(u, v) - 0.5) * 4) * 0.5 + r2(u, v);
  });
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i * 512) / n,
        y = (j * 512) / n,
        a = x | 0,
        b = y | 0,
        c = (a + 1) & 511,
        d = (b + 1) & 511,
        fx = x - a,
        fy = y - b;
      H[j * n + i] =
        (mixf(mixf(g0[b * 512 + a], g0[b * 512 + c], fx), mixf(g0[d * 512 + a], g0[d * 512 + c], fx), fy) - 0.5) *
        14 *
        px;
    }
  const chip = (cx, cy, r, amp) => {
    const m = 4 + ((R() * 3) | 0),
      E = [],
      a0 = R() * 6.2832,
      asp = R.r(1, 1.7),
      ca = Math.cos(a0),
      sa = Math.sin(a0);
    for (let k = 0; k < m; k++) {
      const a = ((k + R.r(-0.35, 0.35)) / m) * 6.2832;
      E.push([Math.cos(a), Math.sin(a), R.r(0.55, 1.0)]);
    }
    const ta = R() * 6.2832,
      dx = Math.cos(ta),
      dy = Math.sin(ta),
      tn = R.r(-0.22, 0.22),
      dish = R.r(-0.5, 0.3);
    const ext = Math.ceil(r * asp * 1.15),
      edge = Math.max(1.2, r * 0.12);
    const base = H[W(cy | 0) * n + W(cx | 0)];
    for (let j = -ext; j <= ext; j++)
      for (let i = -ext; i <= ext; i++) {
        const u = (i * ca + j * sa) / (r * asp),
          v = (-i * sa + j * ca) / r;
        let d = -9;
        for (let k = 0; k < m; k++) {
          const e = E[k][0] * u + E[k][1] * v - E[k][2];
          if (e > d) d = e;
        }
        if (d > 0.25) continue;
        const X = W((cx | 0) + i),
          Y = W((cy | 0) + j);
        d += J(X, Y) * 0.35;
        const inside = cl((-d * r) / edge);
        if (inside <= 0) continue;
        const s = (i * dx + j * dy) / r;
        const w = inside * ss(-0.9, 0.1, s);
        const o = Y * n + X;
        const target = base + (s * 0.8 + dish * (u * u + v * v)) * r * amp;
        H[o] += (target - H[o]) * w * 0.85;
        tone[o] += (0.5 + tn - tone[o]) * w * 0.7;
      }
  };
  const pick = (A, lo) => {
    for (let t = 0; t < 6; t++) {
      const x = R() * n,
        y = R() * n;
      if (R() < lo + (1 - lo) * at(A, x, y)) return [x, y];
    }
    return [R() * n, R() * n];
  };
  for (let k = 0; k < 90; k++) {
    const [x, y] = pick(dens, 0.4);
    chip(x, y, R.r(40, 80) * px, R.r(0.3, 0.55));
  }
  for (let k = 0; k < 420; k++) {
    const [x, y] = pick(dens, 0.35);
    chip(x, y, (16 + 28 * R() * R()) * px, R.r(0.45, 0.8));
  }
  for (let k = 0; k < 200; k++) {
    const [x, y] = pick(dens, 0.2);
    chip(x, y, (12 + 8 * R() * R()) * px, R.r(0.35, 0.6));
  }
  const hole = (cx, cy, r, dep) => {
    const asp = R.r(1, 1.8),
      a0 = R() * 6.28,
      ca = Math.cos(a0),
      sa = Math.sin(a0),
      ext = Math.ceil(r * asp * 1.4),
      ph = R() * 6,
      lob = R.r(0.1, 0.3);
    for (let j = -ext; j <= ext; j++)
      for (let i = -ext; i <= ext; i++) {
        const u = (i * ca + j * sa) / (r * asp),
          v = (-i * sa + j * ca) / r;
        let d = Math.sqrt(u * u + v * v);
        if (d > 1.5) continue;
        const X = W((cx | 0) + i),
          Y = W((cy | 0) + j);
        d += J(X * 2, Y * 2) * 0.6 + lob * Math.sin(3 * Math.atan2(v, u) + ph);
        if (d >= 1) continue;
        const p = ss(1, 0.45, d),
          o = Y * n + X,
          val = p * dep;
        if (val > pit[o]) pit[o] = val;
      }
  };
  for (let k = 0; k < 70; k++) {
    const [x, y] = pick(dens2, 0.1);
    hole(x, y, R.r(11, 20) * px, R.r(0.6, 1));
  }
  for (let k = 0; k < 300; k++) {
    const [x, y] = pick(dens2, 0.1);
    hole(x, y, R.r(6, 11) * px, R.r(0.45, 0.9));
  }
  for (let k = 0; k < 200; k++) {
    const [x, y] = pick(dens2, 0.1);
    hole(x, y, R.r(4, 6) * px, R.r(0.3, 0.6));
  }
  const dirF = fbm(R, 3, 3, 2);
  const stroke = (x, y, ang, len, wid, root) => {
    const steps = Math.ceil(len / 1.5);
    let a = ang;
    const ph = R() * 10,
      turn = R.r(-0.003, 0.003);
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      a += (R() - 0.5) * 0.1 + (ang - a) * 0.05 + turn + Math.sin(t * 6 + ph) * 0.012;
      if (R() < 0.012) a += (R() - 0.5) * 0.7;
      x += Math.cos(a) * 1.5;
      y += Math.sin(a) * 1.5;
      const prof = root ? Math.pow(1 - t, 0.8) : Math.pow(Math.min(1, Math.min(t, 1 - t) * 2.6), 0.8);
      const w = wid * prof * (0.85 + 0.25 * Math.sin(t * 9 + ph));
      if (w < 0.3) continue;
      const e = Math.ceil(w + 1.5);
      for (let j = -e; j <= e; j++)
        for (let i = -e; i <= e; i++) {
          const c = cl((w - Math.sqrt(i * i + j * j)) / 1.5 + 0.5) * Math.min(1, w);
          if (c <= 0) continue;
          const o = W(Math.round(y + j)) * n + W(Math.round(x + i));
          if (c > crack[o]) crack[o] = c;
        }
      if (!root && R() < 0.005)
        stroke(x, y, a + (R() < 0.5 ? 1 : -1) * R.r(0.6, 1.3), len * R.r(0.25, 0.5), wid * 0.65, true);
    }
  };
  for (let k = 0; k < 75; k++) {
    const [x, y] = pick(dens, 0.2);
    const L = (70 + 130 * R() * R()) * px;
    const base = dirF(x / n, y / n) * 12;
    const ang = R() < 0.6 ? base + (R() < 0.5 ? 0 : 1.9) + R.r(-0.4, 0.4) : R() * 6.28;
    stroke(x, y, ang, L, (2.2 + 2.4 * (L / (200 * px))) * px * R.r(0.8, 1.3), false);
  }
  const cb = wrapBlur(crack, n, Math.max(1, Math.round(3 * px)));
  for (let o = 0; o < S; o++) H[o] -= pit[o] * 9 * px + crack[o] * 6 * px + cb[o] * 10 * px;
  const Hb = wrapBlur(wrapBlur(H, n, Math.round(14 * px)), n, Math.round(10 * px));
  const cav = new Float32Array(S),
    ht = new Float32Array(S),
    sx = new Float32Array(S),
    sy = new Float32Array(S);
  const mot = equalise(field(n, fbm(R, 12, 12, 3)));
  let mean = 0;
  for (let o = 0; o < S; o++) mean += H[o];
  mean /= S;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const o = j * n + i;
      const gx = (H[j * n + W(i + 2)] - H[j * n + W(i - 2)]) / 4,
        gy = (H[W(j + 2) * n + i] - H[W(j - 2) * n + i]) / 4;
      cav[o] = cl((Hb[o] - H[o]) / (14 * px));
      ht[o] = cl(0.5 + (H[o] - mean) / (60 * px));
      sx[o] = 0.5 + 0.5 * cl(gx * 0.6, -1, 1);
      sy[o] = 0.5 + 0.5 * cl(gy * 0.6, -1, 1);
      tone[o] = cl(tone[o] + (H[o] - Hb[o]) / (60 * px));
    }
  return pack(n, N, [tone, pit, mot, cav, sx, sy, ht, crack]);
}

function grow(n, R, cost, seeds, aniso) {
  const S = n * n,
    D = new Float32Array(S).fill(1e9),
    id = new Uint16Array(S);
  const NB = 4096,
    B = Array.from({ length: NB }, () => []);
  let maxd = 0;
  const scale = 3;
  seeds.forEach(([x, y, t0], k) => {
    const o = (y % n) * n + (x % n);
    D[o] = t0;
    id[o] = k;
    B[Math.min(NB - 1, (t0 * scale) | 0)].push(o);
  });
  const nb = [
    [1, 0, 1 / aniso],
    [-1, 0, 1 / aniso],
    [0, 1, aniso],
    [0, -1, aniso],
    [1, 1, 1.41],
    [-1, 1, 1.41],
    [1, -1, 1.41],
    [-1, -1, 1.41],
  ];
  for (let b = 0; b < NB; b++) {
    const L = B[b];
    for (let q = 0; q < L.length; q++) {
      const o = L[q],
        d = D[o];
      if (((d * scale) | 0) < b && b < NB - 1) continue;
      const x = o % n,
        y = (o / n) | 0;
      if (d > maxd) maxd = d;
      for (let k = 0; k < 8; k++) {
        const p = ((y + nb[k][1] + n) % n) * n + ((x + nb[k][0] + n) % n),
          nd = d + cost[p] * nb[k][2];
        if (nd < D[p]) {
          D[p] = nd;
          id[p] = id[o];
          B[Math.min(NB - 1, Math.max(b, (nd * scale) | 0))].push(p);
        }
      }
    }
    B[b] = null;
  }
  for (let i = 0; i < S; i++) D[i] = Math.min(1, D[i] / (maxd || 1));
  return { D: equalise(D), id };
}

export function genGrowth(N, seed = 11) {
  const n = 256,
    S = n * n,
    R = rng(seed);
  const sub = field(n, fbm(R, 6, 6, 5)),
    fine = field(n, fbm(R, 48, 48, 2)),
    broad = field(n, fbm(R, 3, 3, 4));
  const seams = new Float32Array(S);
  for (let k = 0; k < 16; k++) {
    let x = R() * n,
      y = R() * n,
      a = R() * 6.28;
    const L = R.r(30, 110);
    for (let s = 0; s < L; s++) {
      a += (R() - 0.5) * 0.3;
      x += Math.cos(a);
      y += Math.sin(a);
      for (let d = -2; d <= 2; d++)
        for (let e = -2; e <= 2; e++) {
          const X = (((Math.round(x) + d) % n) + n) % n,
            Y = (((Math.round(y) + e) % n) + n) % n;
          seams[Y * n + X] = Math.max(seams[Y * n + X], 1 - Math.hypot(d, e) / 3);
        }
    }
  }
  const cost = new Float32Array(S),
    cost2 = new Float32Array(S);
  for (let i = 0; i < S; i++) {
    cost[i] =
      0.2 + 9 * Math.pow(sub[i], 2.5) * (0.2 + 2.2 * fine[i] * fine[i]) * (1 - 0.8 * seams[i]) + (R() < 0.08 ? 6 : R());
    cost2[i] =
      0.3 +
      7 * Math.pow(1 - sub[i], 2.2) * (0.2 + 2.4 * fine[i] * fine[i]) * (1 - 0.8 * seams[i]) +
      (R() < 0.1 ? 5 : R());
  }
  const seeds = [],
    sp = [];
  for (let c = 0; c < 22; c++) {
    const cx = R() * n,
      cy = R() * n,
      s = R(),
      L = R.r(25, 60),
      t0 = R() * 40;
    for (let k = 0; k < 7; k++) {
      seeds.push([Math.floor(cx + (R() - 0.5) * L + n), Math.floor(cy + (R() - 0.5) * L + n), t0 + R() * 20 + k * 3]);
      sp.push(cl(s + (R() - 0.5) * 0.3));
    }
  }
  for (let k = 0; k < 120; k++) {
    seeds.push([(R() * n) | 0, (R() * n) | 0, R.r(40, 80)]);
    sp.push(R());
  }
  const G1 = grow(n, R, cost, seeds, 1.0);
  const seeds2 = [];
  for (let k = 0; k < 90; k++) seeds2.push([(R() * n) | 0, (R() * n) | 0, R() * 60]);
  const G2 = grow(n, R, cost2, seeds2, 1.0);
  const l1 = G1.D.map((v) => 1 - v),
    l2 = G2.D.map((v) => 1 - v),
    spec = new Float32Array(S);
  for (let i = 0; i < S; i++) spec[i] = sp[G1.id[i]];
  const m = 512;
  const up = (A) => {
    const O = new Float32Array(m * m);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const x = i / 2,
          y = j / 2,
          i0 = x | 0,
          j0 = y | 0,
          i1 = (i0 + 1) % n,
          j1 = (j0 + 1) % n,
          fx = x - i0,
          fy = y - j0;
        O[j * m + i] = mixf(mixf(A[j0 * n + i0], A[j0 * n + i1], fx), mixf(A[j1 * n + i0], A[j1 * n + i1], fx), fy);
      }
    return O;
  };
  const mot = equalise(field(m, fbm(R, 10, 10, 5))),
    fn = equalise(field(m, fbm(R, 64, 64, 3)));
  const wx = fbm(R, 4, 4, 3),
    wy = fbm(R, 4, 4, 3),
    ir = fbm(R, 6, 6, 5);
  const iron = equalise(field(m, (x, y) => ir(x + (wx(x, y) - 0.5) * 0.3, y + (wy(x, y) - 0.5) * 0.3)));
  const tus = new Float32Array(m * m);
  for (let k = 0; k < 900; k++) {
    const cx = R() * m,
      cy = R() * m,
      r = R.r(6, 18),
      h = R.r(0.5, 1);
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const d = Math.hypot(i, j) / r;
        if (d < 1) {
          const o = ((((cy + j) | 0) + m) % m) * m + ((((cx + i) | 0) + m) % m);
          tus[o] = Math.max(tus[o], h * Math.sqrt(1 - d * d));
        }
      }
  }
  const L1 = up(l1),
    L2 = up(l2);
  for (let i = 0; i < m * m; i++) {
    L1[i] = cl(L1[i] + (fn[i] - 0.5) * 0.14);
    L2[i] = cl(L2[i] + (fn[i] - 0.5) * 0.14);
    tus[i] = cl(tus[i] * (0.7 + 0.5 * fn[i]));
  }
  return pack(m, N, [equalise(L1), equalise(L2), mot, up(spec), iron, equalise(up(broad)), tus, fn]);
}

export function genTurf(N, seed = 5) {
  const n = 512,
    S = n * n,
    R = rng(seed),
    W = (i) => ((i % n) + n) % n;
  const wx = fbm(R, 5, 5, 3),
    wy = fbm(R, 5, 5, 3);
  const warp = (f, k) => (x, y) => f(x + (wx(x, y) - 0.5) * k, y + (wy(x, y) - 0.5) * k);
  const drift = equalise(field(n, warp(fbm(R, 4, 4, 4), 0.2)));
  const mid = equalise(field(n, warp(fbm(R, 10, 10, 4), 0.12)));
  const fine = equalise(field(n, fbm(R, 64, 64, 3)));
  const at = (A, x, y) => A[W(y | 0) * n + W(x | 0)];
  const rf = fbm(R, 7, 7, 3);
  const hollow = field(
    n,
    warp((x, y) => 1 - Math.min(1, Math.abs(rf(x, y) - 0.5) * 7), 0.25),
  );
  const H = new Float32Array(S),
    tone = new Float32Array(S);
  for (let o = 0; o < S; o++) {
    H[o] = mid[o] * 5 - hollow[o] * hollow[o] * 5 * ss(0.3, 0.7, drift[o] * 0.5 + mid[(o + 9000) % S] * 0.5);
    tone[o] = 0.5;
  }
  const tus = (cx, cy, r, h, tn) => {
    const asp = R.r(0.75, 1.35),
      a0 = R() * 6.28,
      ca = Math.cos(a0),
      sa = Math.sin(a0),
      e = Math.ceil(r * 1.5),
      ph = R() * 6,
      lob = R.r(0.1, 0.25);
    for (let j = -e; j <= e; j++)
      for (let i = -e; i <= e; i++) {
        const u = (i * ca + j * sa) / (r * asp),
          v = (-i * sa + j * ca) / r;
        let d = Math.sqrt(u * u + v * v);
        if (d > 1.4) continue;
        const o = W((cy | 0) + j) * n + W((cx | 0) + i);
        d += lob * Math.sin(3 * Math.atan2(v, u) + ph) + (fine[o] - 0.5) * 0.35;
        if (d >= 1) continue;
        const k = 1 - d * d;
        H[o] += h * k * k * (0.75 + 0.5 * fine[o]);
        tone[o] += (tn - tone[o]) * k * 0.8;
      }
  };
  for (let k = 0; k < 1500; k++) {
    const x = R() * n,
      y = R() * n,
      dd = at(drift, x, y);
    if (R() > 0.25 + dd) continue;
    const r = 7 + 20 * R() * R() * (0.6 + 0.6 * dd);
    tus(x, y, r, r * R.r(0.25, 0.5), R.r(0.2, 0.85));
  }
  for (let o = 0; o < S; o++) H[o] += (fine[o] - 0.5) * 1.0;
  const Hb = wrapBlur(wrapBlur(H, n, 18), n, 12);
  const open = new Float32Array(S),
    sx = new Float32Array(S),
    sy = new Float32Array(S),
    tn = new Float32Array(S);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const o = j * n + i,
        rel = H[o] - Hb[o];
      open[o] = cl(0.55 + rel / 9 + (mid[o] - 0.5) * 0.35);
      tn[o] = cl(0.5 + (tone[o] - 0.5) * 0.8 + rel / 20 + (drift[o] - 0.5) * 0.35 + (fine[o] - 0.5) * 0.18);
      const gx = (H[j * n + W(i + 1)] - H[j * n + W(i - 1)]) / 2,
        gy = (H[W(j + 1) * n + i] - H[W(j - 1) * n + i]) / 2;
      sx[o] = 0.5 + 0.5 * cl(gx * 0.9, -1, 1);
      sy[o] = 0.5 + 0.5 * cl(gy * 0.9, -1, 1);
    }
  const crop = new Float32Array(S);
  const slab = (cx, cy, r, a0, rank) => {
    const m = 5 + ((R() * 3) | 0),
      E = [],
      asp = R.r(1.1, 2.0),
      ca = Math.cos(a0),
      sa = Math.sin(a0);
    for (let k = 0; k < m; k++) {
      const a = ((k + R.r(-0.3, 0.3)) / m) * 6.2832;
      E.push([Math.cos(a), Math.sin(a), R.r(0.6, 1.0)]);
    }
    const e = Math.ceil(r * asp * 1.6);
    for (let j = -e; j <= e; j++)
      for (let i = -e; i <= e; i++) {
        const u = (i * ca + j * sa) / (r * asp),
          v = (-i * sa + j * ca) / r;
        let d = -9;
        for (let k = 0; k < m; k++) {
          const q = E[k][0] * u + E[k][1] * v - E[k][2];
          if (q > d) d = q;
        }
        const o = W((cy | 0) + j) * n + W((cx | 0) + i);
        d += (fine[o] - 0.5) * 0.3 + (mid[o] - 0.5) * 0.3;
        const val = cl(rank * 0.5 + 0.3 - d * 0.9);
        if (d < 0.6 && val > crop[o]) crop[o] = val;
      }
  };
  for (let g = 0; g < 16; g++) {
    const gx = R() * n,
      gy = R() * n,
      a0 = R() * 6.28,
      rank = R.r(0.6, 1),
      k = 1 + ((R() * 4) | 0);
    for (let i = 0; i < k; i++) {
      const t = (i - k / 2) * R.r(18, 36);
      slab(
        gx + Math.cos(a0) * t + R.r(-12, 12),
        gy + Math.sin(a0) * t + R.r(-12, 12),
        i === 0 ? R.r(18, 32) : R.r(9, 20),
        a0 + R.r(-0.4, 0.4),
        rank * R.r(0.85, 1),
      );
    }
  }
  const t1 = fbm(R, 5, 5, 3),
    t2 = fbm(R, 14, 14, 3);
  const rag = equalise(
    field(
      n,
      warp((x, y) => t1(x, y) + (1 - Math.abs(t2(x, y) - 0.5) * 3) * 0.22, 0.2),
    ),
  );
  for (let o = 0; o < S; o++) rag[o] = cl(rag[o] * 0.8 + 0.1 + (0.55 - open[o]) * 0.22 + (fine[o] - 0.5) * 0.06);
  equalise(rag);
  const wash = equalise(field(n, fbm(R, 10, 5, 4))),
    brk = field(n, fbm(R, 32, 24, 3)),
    rill = new Float32Array(S);
  for (let g = 0; g < 40; g++) {
    const gx = R() * n,
      gy = R() * n,
      k = 1 + ((R() * 5) | 0),
      sp = R.r(10, 50);
    for (let q = 0; q < k; q++) {
      let x = gx + (R() - 0.5) * sp;
      const y = gy + (R() - 0.5) * 16,
        L = 50 + 150 * R() * R(),
        w = R.r(2, 5),
        amp = R.r(0.5, 1),
        ph = R() * 9,
        dr = R.r(-0.15, 0.15);
      for (let s = 0; s < L; s++) {
        const t = s / L;
        x += (R() - 0.5) * 0.6 + dr + Math.sin(s * 0.06 + ph) * 0.2;
        const ww = w * (1 - 0.6 * t) * (0.8 + 0.3 * Math.sin(s * 0.11 + ph)),
          a = amp * Math.pow(1 - t, 0.9) * ss(0, 0.12, t),
          e = Math.ceil(ww + 1);
        for (let i = -e; i <= e; i++) {
          const o = W(Math.round(y - s)) * n + W(Math.round(x + i));
          const v = a * (1 - ss(ww * 0.3, ww + 0.8, Math.abs(i))) * cl(0.4 + brk[o] * 1.2);
          if (v > rill[o]) rill[o] = v;
        }
      }
    }
  }
  return pack(n, N, [tn, crop, wash, rag, sx, sy, open, rill]);
}

export function maskRanges(g) {
  const H = {};
  for (const k of ['flow', 'expo', 'fresh', 'wear', 'dmg', 'cav']) H[k] = new Uint32Array(256);
  const Y = new Uint32Array(400);
  let n = 0;
  const step = Math.max(1, Math.floor(g.nv / 60000));
  for (let i = 0; i < g.nv; i += step) {
    const y = g.f[i * 8 + 1];
    if (y < 0.3) continue;
    const q = i * 32;
    n++;
    H.flow[(cl(g.f[i * 8 + 4] - 1000) * 255) | 0]++;
    H.expo[(cl(g.f[i * 8 + 5]) * 255) | 0]++;
    H.fresh[g.b[q + 25]]++;
    H.wear[g.b[q + 26]]++;
    H.cav[g.b[q + 27]]++;
    H.dmg[102]++;
    Y[Math.min(399, (y * 10) | 0)]++;
  }
  const pc = (h, p) => {
    let s = 0;
    for (let i = 0; i < h.length; i++) {
      s += h[i];
      if (s >= p * n) return i;
    }
    return h.length - 1;
  };
  const r = {};
  for (const k in H) r[k] = [0.1, 0.25, 0.5, 0.75, 0.9, 0.97].map((p) => pc(H[k], p) / 255);
  r.top = pc(Y, 0.97) / 10;
  r.n = n;
  const E = [];
  for (let t = 0; t + 2 < g.ni; t += 3 * Math.max(1, Math.floor(g.ni / 30000))) {
    const a = g.idx[t] * 8,
      b = g.idx[t + 1] * 8;
    if (g.f[a + 1] > 2) E.push(Math.hypot(g.f[a] - g.f[b], g.f[a + 1] - g.f[b + 1], g.f[a + 2] - g.f[b + 2]));
  }
  E.sort((a, b) => a - b);
  r.edge = E.length ? E[E.length >> 1] : 0.5;
  let fu = 0,
    fn = 0;
  for (let i = 0; i < g.nv; i += step)
    if (g.f[i * 8 + 1] > 8) {
      fn++;
      if (g.b[i * 32 + 25] > 150) fu++;
    }
  r.freshShare = fn ? fu / fn : 0;
  return r;
}
