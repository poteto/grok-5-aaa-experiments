export const CH = 18;

const G = 28;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function blur(A, T, n, r, it = 2) {
  const st = [1, n, n * n],
    inv = 1 / (2 * r + 1);
  for (let k = 0; k < it; k++)
    for (let ax = 0; ax < 3; ax++) {
      const s = st[ax],
        s1 = st[(ax + 1) % 3],
        s2 = st[(ax + 2) % 3];
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          const o = a * s1 + b * s2;
          let acc = 0;
          for (let i = 0; i <= r; i++) acc += A[o + i * s];
          for (let i = 0; i < n; i++) {
            T[o + i * s] = acc * inv;
            if (i + r + 1 < n) acc += A[o + (i + r + 1) * s];
            if (i - r >= 0) acc -= A[o + (i - r) * s];
          }
        }
      A.set(T);
    }
}

function samp(A, x, y, z) {
  if (x < 0 || y < 0 || z < 0 || x >= G - 1 || y >= G - 1 || z >= G - 1) return 0;
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    fx = x - i,
    fy = y - j,
    fz = z - k,
    o = i + G * (j + G * k),
    G2 = G * G;
  const a = A[o] + (A[o + 1] - A[o]) * fx,
    b = A[o + G] + (A[o + G + 1] - A[o + G]) * fx;
  const c = A[o + G2] + (A[o + G2 + 1] - A[o + G2]) * fx,
    d = A[o + G2 + G] + (A[o + G2 + G + 1] - A[o + G2 + G]) * fx;
  const e = a + (b - a) * fy,
    f = c + (d - c) * fy;
  return e + (f - e) * fz;
}

const DIRS = (() => {
  const D = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) D.push([x / 1.732, y / 1.732, z / 1.732]);
  return D;
})();

export function nodeWeights(food) {
  const w = new Float32Array(food.N);
  for (const b of food.bodies) {
    const seg = b.len / Math.max(1, b.n / b.rails - 1);
    const area = b.rails === 2 ? seg * b.wid * 0.5 : seg * 2 * b.rad;
    w.fill(Math.min(6, area / 0.00005), b.i0, b.i0 + b.n);
  }
  return w;
}

export function massBox(P, o, N) {
  const step = Math.max(1, Math.floor(N / 600)),
    c = [0, 0, 0],
    e = [0, 0, 0],
    lo = [0, 0, 0],
    hi = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const v = [];
    for (let i = 0; i < N; i += step) v.push(P[o + i * 3 + a]);
    v.sort((p, q) => p - q);
    const q = (f) => v[Math.floor(f * (v.length - 1))];
    c[a] = q(0.5);
    e[a] = Math.max(0.015, (q(0.9) - q(0.1)) / 2);
    lo[a] = Math.max(q(0.002), c[a] - 0.45);
    hi[a] = Math.min(q(0.998), c[a] + 0.45);
  }
  return { c, e, lo, hi };
}

export function solveFrame(food, drive, f, W, light, out, opt = {}) {
  const { N, P } = food,
    o = f * N * 3,
    t = f / food.fps,
    box = massBox(P, o, N);
  const ext = Math.max(box.hi[0] - box.lo[0], box.hi[1] - box.lo[1], box.hi[2] - box.lo[2]);
  const size = Math.min(0.95, Math.max(0.42, ext + 0.16)),
    cell = size / G;
  const org = [0, 1, 2].map((a) => (box.lo[a] + box.hi[a]) / 2 - size / 2);
  const D = new Float32Array(G * G * G),
    T = new Float32Array(G * G * G);
  const norm = Math.pow(0.015 / cell, 3) * 0.35;
  for (let i = 0; i < N; i++) {
    const x = (P[o + i * 3] - org[0]) / cell - 0.5,
      y = (P[o + i * 3 + 1] - org[1]) / cell - 0.5,
      z = (P[o + i * 3 + 2] - org[2]) / cell - 0.5;
    if (x < 0 || y < 0 || z < 0 || x >= G - 1 || y >= G - 1 || z >= G - 1) continue;
    const ix = x | 0,
      iy = y | 0,
      iz = z | 0,
      fx = x - ix,
      fy = y - iy,
      fz = z - iz,
      w = W[i] * norm;
    for (let k = 0; k < 8; k++) {
      const a = k & 1,
        b = (k >> 1) & 1,
        c = k >> 2;
      D[ix + a + G * (iy + b + G * (iz + c))] += w * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz);
    }
  }
  const S = Float32Array.from(D);
  if (drive) {
    const M = drive.wok(t);
    for (let k = 0; k < G; k++)
      for (let j = 0; j < G; j++)
        for (let i = 0; i < G; i++) {
          const x = org[0] + (i + 0.5) * cell - M[3],
            y = org[1] + (j + 0.5) * cell - M[7],
            z = org[2] + (k + 0.5) * cell - M[11];
          const lx = M[0] * x + M[4] * y + M[8] * z,
            ly = M[1] * x + M[5] * y + M[9] * z,
            lz = M[2] * x + M[6] * y + M[10] * z,
            r2 = lx * lx + lz * lz;
          if (r2 < 0.03 && ly < 2.6077 * r2 + 0.004 && ly > -0.08) S[i + G * (j + G * k)] += 1.2 * ss(0.03, 0.012, r2);
        }
  }
  const fine = Float32Array.from(D);
  blur(fine, T, G, 1, 1);
  const clump = Float32Array.from(S);
  blur(clump, T, G, 1, 2);
  const body = Float32Array.from(S);
  blur(body, T, G, Math.max(2, Math.round(0.045 / cell)), 2);
  const dens = Float32Array.from(D);
  blur(dens, T, G, 1, 1);
  const kOcc = opt.occ ?? 22,
    kLit = opt.lit ?? 16;
  const march = (x, y, z, d, len, n = 6) => {
    let s = 0;
    const st = len / n;
    for (let i = 1; i <= n; i++) {
      const r = ((i - 0.3) * st) / cell;
      s += samp(dens, x + d[0] * r, y + d[1] * r, z + d[2] * r);
    }
    return s * st;
  };
  const B = drive ? drive.burner : null;
  const reach = 0.07;
  for (let i = 0; i < N; i++) {
    const px = P[o + i * 3],
      py = P[o + i * 3 + 1],
      pz = P[o + i * 3 + 2];
    const x = (px - org[0]) / cell - 0.5,
      y = (py - org[1]) / cell - 0.5,
      z = (pz - org[2]) / cell - 0.5;
    let open = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    for (let k = 0; k < 14; k++) {
      const d = DIRS[k];
      let v = Math.exp(-march(x, y, z, d, reach, 5) * kOcc);
      if (d[1] < 0) v *= 1 - Math.min(1, -d[1] * 1.4) * 0.9;
      open += v;
      nx += d[0] * v;
      ny += d[1] * v;
      nz += d[2] * v;
    }
    open /= 14;
    const g = (A, e) => [
      samp(A, x - e, y, z) - samp(A, x + e, y, z),
      samp(A, x, y - e, z) - samp(A, x, y + e, z),
      samp(A, x, y, z - e) - samp(A, x, y, z + e),
    ];
    const un = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const gc = un(g(clump, 1.2)),
      gb = un(g(body, 1.5)),
      go = un([nx, ny, nz]);
    const rad = un([(px - box.c[0]) / box.e[0], (py - box.c[1]) / box.e[1] + 1.0, (pz - box.c[2]) / box.e[2]]);
    const n = un([0, 1, 2].map((a) => gc[a] * 0.8 + gb[a] * 0.7 + go[a] * 0.6 + rad[a] * 0.35));
    const lit = Math.exp(-march(x, y, z, light, 0.1, 7) * kLit);
    let dn = [0, -1, 0];
    if (B) dn = un([B.x - px, B.top + 0.05 - py, B.z - pz]);
    const under = Math.exp(-march(x, y, z, dn, 0.2, 6) * kLit);
    const local = samp(fine, x, y, z);
    const q = i * CH;
    out[q] = n[0] * 0.5 + 0.5;
    out[q + 1] = n[1] * 0.5 + 0.5;
    out[q + 2] = n[2] * 0.5 + 0.5;
    out[q + 3] = open;
    out[q + 4] = lit;
    out[q + 5] = local;
    out[q + 6] = under;
    out[q + 7] = clamp(0.5 + (0.5 * (py - box.c[1])) / (box.e[1] * 1.3));
    out[q + 15] = clamp(local * 0.5);
    out[q + 16] = samp(body, x, y, z);
  }
  const pct = (c, a, b) => {
    const v = [];
    for (let i = 0; i < N; i += 7) v.push(out[i * CH + c]);
    v.sort((p, q) => p - q);
    return [v[Math.floor(a * v.length)], v[Math.floor(b * v.length)]];
  };
  const [o0, o1] = pct(3, 0.15, 0.97),
    [l0, l1] = pct(4, 0.2, 0.95),
    [d0, d1] = pct(5, 0.05, 0.6),
    [u0, u1] = pct(6, 0.2, 0.95),
    [b0, b1] = pct(16, 0.08, 0.7);
  for (let i = 0; i < N; i++) {
    const q = i * CH;
    out[q + 3] = 1 - clamp((out[q + 3] - o0) / Math.max(1e-4, o1 - o0));
    out[q + 4] = clamp((out[q + 4] - l0) / Math.max(1e-4, l1 - l0));
    out[q + 5] = 1 - clamp((out[q + 5] - d0) / Math.max(1e-4, d1 - d0));
    out[q + 6] = clamp((out[q + 6] - u0) / Math.max(1e-4, u1 - u0));
    out[q + 16] = 1 - clamp((out[q + 16] - b0) / Math.max(1e-4, b1 - b0));
  }
  return box;
}

export function smoothAlong(food, A, chans, it = 2) {
  const tmp = new Float32Array(512);
  for (const b of food.bodies) {
    const st = b.rails,
      m = b.n / st;
    if (m < 3 || m > 512) continue;
    for (const c of chans)
      for (let r = 0; r < st; r++)
        for (let k = 0; k < it; k++) {
          for (let i = 0; i < m; i++) tmp[i] = A[(b.i0 + i * st + r) * CH + c];
          for (let i = 0; i < m; i++)
            A[(b.i0 + i * st + r) * CH + c] =
              0.5 * tmp[i] + 0.25 * (tmp[Math.max(0, i - 1)] + tmp[Math.min(m - 1, i + 1)]);
        }
  }
}
