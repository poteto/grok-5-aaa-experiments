const G_ACC = 9.81;

export const SOFT_MATERIALS = {
  sponge: { youngs: 20000, damping: 0.5, density: 1045, drag: 1.1, poisson: 0.35, addedMass: 0.6, friction: 0.6 },
  leather: { youngs: 2000, damping: 0.6, density: 1050, drag: 1.2, poisson: 0.45, addedMass: 0.8, friction: 0.4 },
  flesh: { youngs: 10000, damping: 0.4, density: 1060, drag: 0.8, poisson: 0.47, addedMass: 0.5, friction: 0.3 },
  column: { youngs: 20000, damping: 0.15, density: 1040, drag: 1.2, poisson: 0.47, addedMass: 1.0, friction: 0.4 },
  columnTall: { youngs: 12000, damping: 0.17, density: 1040, drag: 1.2, poisson: 0.47, addedMass: 1.0, friction: 0.4 },
  columnSquat: { youngs: 50000, damping: 0.11, density: 1040, drag: 1.2, poisson: 0.47, addedMass: 1.0, friction: 0.4 },
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const vnorm = (v, fb) => {
  if (!v) return fb.slice();
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : fb.slice();
};
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dR = (x, y, z, A) => x * A[0] + y * A[1] + z * A[2];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function material(m, water) {
  let base = SOFT_MATERIALS.flesh,
    o = {};
  if (typeof m === 'string') base = SOFT_MATERIALS[m] || base;
  else if (m && typeof m === 'object') {
    base = SOFT_MATERIALS[m.preset || m.type] || base;
    o = m;
  }
  const r = Object.assign({}, base);
  for (const k in r) if (Number.isFinite(o[k])) r[k] = o[k];
  if (!Number.isFinite(o.density) && water !== 1025) r.density = water + (base.density - 1025);
  r.youngs = Math.max(r.youngs, 1);
  r.damping = clamp(r.damping, 0, 5);
  r.poisson = clamp(r.poisson, 0, 0.49);
  return r;
}
const SOFT_COMP = 0.5;

function factor(K, n) {
  const first = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let j = 0;
    const r = i * n;
    while (j < i && K[r + j] === 0) j++;
    first[i] = j;
  }
  for (let i = 0; i < n; i++) {
    const ri = i * n,
      fi = first[i];
    for (let j = fi; j <= i; j++) {
      const rj = j * n;
      let s = K[ri + j];
      for (let k = Math.max(fi, first[j]); k < j; k++) s -= K[ri + k] * K[rj + k];
      if (j < i) K[ri + j] = s / K[rj + j];
      else K[ri + i] = Math.sqrt(Math.max(s, 1e-30));
    }
  }
  return { L: K, n, first };
}
function solve(F, x) {
  const { L, n, first } = F;
  for (let i = 0; i < n; i++) {
    let s = x[i];
    const r = i * n;
    for (let k = first[i]; k < i; k++) s -= L[r + k] * x[k];
    x[i] = s / L[r + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    const r = i * n,
      xi = (x[i] /= L[r + i]);
    if (xi !== 0) for (let k = first[i]; k < i; k++) x[k] -= L[r + k] * xi;
  }
  return x;
}

function jacobiEig(Ain, n) {
  const A = Float64Array.from(Ain),
    V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;
  let scale = 0;
  for (let i = 0; i < n * n; i++) scale += A[i] * A[i];
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p * n + q] * A[p * n + q];
    if (off <= 1e-26 * scale + 1e-300) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        if (Math.abs(apq) < 1e-300) continue;
        const app = A[p * n + p],
          aqq = A[q * n + q];
        const th = (aqq - app) / (2 * apq);
        const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1),
          s = t * c;
        for (let k = 0; k < n; k++) {
          const a = A[k * n + p],
            b = A[k * n + q];
          A[k * n + p] = c * a - s * b;
          A[k * n + q] = s * a + c * b;
        }
        for (let k = 0; k < n; k++) {
          const a = A[p * n + k],
            b = A[q * n + k];
          A[p * n + k] = c * a - s * b;
          A[q * n + k] = s * a + c * b;
        }
        for (let k = 0; k < n; k++) {
          const a = V[k * n + p],
            b = V[k * n + q];
          V[k * n + p] = c * a - s * b;
          V[k * n + q] = s * a + c * b;
        }
      }
  }
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = A[i * n + i];
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => w[a] - w[b] || a - b);
  return { w, V, order };
}

function inv3(m, o) {
  const a = m[o],
    b = m[o + 1],
    c = m[o + 2],
    d = m[o + 3],
    e = m[o + 4],
    f = m[o + 5],
    g = m[o + 6],
    h = m[o + 7],
    i = m[o + 8];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-300) return null;
  const s = 1 / det;
  return [
    A * s,
    (c * h - b * i) * s,
    (b * f - c * e) * s,
    B * s,
    (a * i - c * g) * s,
    (c * d - a * f) * s,
    C * s,
    (b * g - a * h) * s,
    (a * e - b * d) * s,
  ];
}

function gridDims(rad, resolution, shape) {
  if (resolution && resolution.length === 3) return Array.from(resolution, (v) => clamp(Math.round(v), 2, 10));
  let target = 60;
  if (Number.isFinite(resolution) && resolution > 0) {
    if (resolution < 1) target = 30 + 120 * resolution;
    else if (resolution < 16) target = resolution ** 3;
    else target = resolution;
  }
  target = clamp(target, 8, 216);
  const gm = Math.cbrt(rad[0] * rad[1] * rad[2]),
    side = Math.cbrt(target);
  const want = rad.map((r) => side * Math.pow(r / gm, 0.8));
  let d = [3, 3, 3],
    best = Infinity;
  const c = want.map((v) => Math.round(clamp(v, 2, 14)));
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        const t = [c[0] + i, c[1] + j, c[2] + k].map((v) => clamp(v, target >= 27 ? 3 : 2, 16));
        let e = 3 * Math.abs(Math.log((t[0] * t[1] * t[2]) / target));
        for (let a = 0; a < 3; a++)
          e +=
            Math.abs(Math.log(t[a] / want[a])) +
            (t[a] % 2 === 0 && (shape === 'ellipsoid' || (shape === 'cylinder' && a !== 1)) ? 0.35 : 0);
        if (e < best - 1e-9) {
          best = e;
          d = t;
        }
      }
  return d;
}

function buildGrid(shape, rad, d) {
  const [nx, ny, nz] = d;
  const P = new Float64Array(nx * ny * nz * 3),
    layer = new Int32Array(nx * ny * nz);
  const id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = (2 * i) / (nx - 1) - 1,
          b = (2 * j) / (ny - 1) - 1,
          c = (2 * k) / (nz - 1) - 1;
        let x = a,
          y = b,
          z = c;
        if (shape === 'ellipsoid') {
          x = a * Math.sqrt(Math.max(0, 1 - (b * b) / 2 - (c * c) / 2 + (b * b * c * c) / 3));
          y = b * Math.sqrt(Math.max(0, 1 - (c * c) / 2 - (a * a) / 2 + (a * a * c * c) / 3));
          z = c * Math.sqrt(Math.max(0, 1 - (a * a) / 2 - (b * b) / 2 + (a * a * b * b) / 3));
        } else if (shape === 'cylinder') {
          x = a * Math.sqrt(1 - (c * c) / 2);
          z = c * Math.sqrt(1 - (a * a) / 2);
        }
        const n = id(i, j, k);
        P[3 * n] = x * rad[0];
        P[3 * n + 1] = y * rad[1];
        P[3 * n + 2] = z * rad[2];
        layer[n] = j;
      }
  const tets = [],
    cells = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const v = [
          id(i, j, k),
          id(i + 1, j, k),
          id(i + 1, j + 1, k),
          id(i, j + 1, k),
          id(i, j, k + 1),
          id(i + 1, j, k + 1),
          id(i + 1, j + 1, k + 1),
          id(i, j + 1, k + 1),
        ];
        cells.push(v);
        const T =
          (i + j + k) & 1
            ? [
                [1, 0, 2, 5],
                [3, 0, 2, 7],
                [4, 0, 5, 7],
                [6, 2, 5, 7],
                [0, 2, 5, 7],
              ]
            : [
                [0, 1, 3, 4],
                [2, 1, 3, 6],
                [5, 1, 4, 6],
                [7, 3, 4, 6],
                [1, 3, 4, 6],
              ];
        for (const t of T) tets.push(v[t[0]], v[t[1]], v[t[2]], v[t[3]]);
      }
  return { P, layer, tets: Int32Array.from(tets), cells };
}

function delaunay(P, n) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], P[3 * i + a]);
      hi[a] = Math.max(hi[a], P[3 * i + a]);
    }
  const S = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6);
  const X = new Float64Array((n + 4) * 3);
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296 - 0.5;
  for (let i = 0; i < n * 3; i++) X[i] = (P[i] - (lo[i % 3] + hi[i % 3]) / 2) / S + rnd() * 1e-5;
  X.set([20, 20, 20, 20, -20, -20, -20, 20, -20, -20, -20, 20], n * 3);
  const mk = (a, b, c, d) => {
    const ax = X[3 * a],
      ay = X[3 * a + 1],
      az = X[3 * a + 2];
    const m = [
      X[3 * b] - ax,
      X[3 * b + 1] - ay,
      X[3 * b + 2] - az,
      X[3 * c] - ax,
      X[3 * c + 1] - ay,
      X[3 * c + 2] - az,
      X[3 * d] - ax,
      X[3 * d + 1] - ay,
      X[3 * d + 2] - az,
    ];
    const I = inv3(m, 0);
    if (!I) return null;
    const r = [0, 1, 2].map((q) => 0.5 * (m[3 * q] ** 2 + m[3 * q + 1] ** 2 + m[3 * q + 2] ** 2));
    const o = [0, 1, 2].map((q) => I[3 * q] * r[0] + I[3 * q + 1] * r[1] + I[3 * q + 2] * r[2]);
    return { v: [a, b, c, d], x: ax + o[0], y: ay + o[1], z: az + o[2], r2: o[0] ** 2 + o[1] ** 2 + o[2] ** 2 };
  };
  let tets = [mk(n, n + 1, n + 2, n + 3)];
  const key = (a, b, c) => {
    const s = [a, b, c].sort((p, q) => p - q);
    return (s[0] * 4096 + s[1]) * 4096 + s[2];
  };
  for (let i = 0; i < n; i++) {
    const faces = new Map(),
      keep = [];
    const px = X[3 * i],
      py = X[3 * i + 1],
      pz = X[3 * i + 2];
    for (const t of tets) {
      if ((px - t.x) ** 2 + (py - t.y) ** 2 + (pz - t.z) ** 2 < t.r2) {
        const [a, b, c, d] = t.v;
        for (const f of [
          [a, b, c],
          [a, b, d],
          [a, c, d],
          [b, c, d],
        ]) {
          const k = key(f[0], f[1], f[2]);
          if (faces.has(k)) faces.delete(k);
          else faces.set(k, f);
        }
      } else keep.push(t);
    }
    for (const f of faces.values()) {
      const t = mk(f[0], f[1], f[2], i);
      if (t) keep.push(t);
    }
    tets = keep;
  }
  tets = tets.filter((t) => t.v.every((v) => v < n));
  const elen = (t) => {
    let m = 0;
    for (let a = 0; a < 4; a++)
      for (let b = a + 1; b < 4; b++) {
        const p = 3 * t.v[a],
          q = 3 * t.v[b];
        m = Math.max(m, Math.hypot(X[p] - X[q], X[p + 1] - X[q + 1], X[p + 2] - X[q + 2]));
      }
    return m;
  };
  const nn = [];
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let j = 0; j < n; j++)
      if (i !== j) {
        const dd = Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]);
        if (dd < m && dd > 1e-4) m = dd;
      }
    nn.push(m);
  }
  nn.sort((a, b) => a - b);
  const sp = nn[Math.floor(n * 0.75)] || 0.2;
  let kept = tets.filter((t) => elen(t) < 3.2 * sp);
  const used = new Uint8Array(n);
  for (const t of kept) for (const v of t.v) used[v] = 1;
  if (used.includes(0)) {
    const rest = tets
      .filter((t) => elen(t) >= 3.2 * sp)
      .map((t) => [elen(t), t])
      .sort((a, b) => a[0] - b[0]);
    for (const [, t] of rest)
      if (t.v.some((v) => !used[v])) {
        kept.push(t);
        for (const v of t.v) used[v] = 1;
      }
  }
  const out = [];
  for (const t of kept) out.push(...t.v);
  return Int32Array.from(out);
}

function assemble(X, n, tets, cells, E, nu) {
  const doK = !cells;
  const mu = E / (2 * (1 + nu)),
    Kb = E / (3 * (1 - 2 * nu));
  const N = 3 * n,
    nt = tets.length / 4;
  const K = new Float64Array(N * N);
  const vol = new Float64Array(nt),
    grad = new Float64Array(nt * 12),
    nvol = new Float64Array(n);
  let V = 0;
  for (let t = 0; t < nt; t++) {
    const i0 = tets[4 * t],
      i1 = tets[4 * t + 1],
      i2 = tets[4 * t + 2],
      i3 = tets[4 * t + 3];
    const e = (i, a) => X[3 * i + a] - X[3 * i0 + a];
    let ax = e(i1, 0),
      ay = e(i1, 1),
      az = e(i1, 2),
      bx = e(i2, 0),
      by = e(i2, 1),
      bz = e(i2, 2);
    const cx = e(i3, 0),
      cy = e(i3, 1),
      cz = e(i3, 2);
    let det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    if (det < 0) {
      tets[4 * t + 1] = i2;
      tets[4 * t + 2] = i1;
      [ax, bx] = [bx, ax];
      [ay, by] = [by, ay];
      [az, bz] = [bz, az];
      det = -det;
    }
    vol[t] = det / 6;
    V += vol[t];
    const inv = det > 1e-18 ? 1 / det : 0,
      g = grad.subarray(12 * t, 12 * t + 12);
    g[3] = (by * cz - bz * cy) * inv;
    g[4] = (bz * cx - bx * cz) * inv;
    g[5] = (bx * cy - by * cx) * inv;
    g[6] = (cy * az - cz * ay) * inv;
    g[7] = (cz * ax - cx * az) * inv;
    g[8] = (cx * ay - cy * ax) * inv;
    g[9] = (ay * bz - az * by) * inv;
    g[10] = (az * bx - ax * bz) * inv;
    g[11] = (ax * by - ay * bx) * inv;
    for (let a = 0; a < 3; a++) g[a] = -(g[3 + a] + g[6 + a] + g[9 + a]);
    for (let a = 0; a < 4; a++) nvol[tets[4 * t + a]] += vol[t] / 4;
  }
  const share = 0.1;
  const cL = -(2 / 3) * mu + share * Kb;
  if (doK)
    for (let t = 0; t < nt; t++) {
      const v = vol[t],
        o = 12 * t;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) {
          const ia = 3 * tets[4 * t + a],
            ib = 3 * tets[4 * t + b],
            ga = o + 3 * a,
            gb = o + 3 * b;
          const dd = grad[ga] * grad[gb] + grad[ga + 1] * grad[gb + 1] + grad[ga + 2] * grad[gb + 2];
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 3; j++)
              K[(ia + i) * N + ib + j] +=
                v * (cL * grad[ga + i] * grad[gb + j] + mu * grad[ga + j] * grad[gb + i] + (i === j ? mu * dd : 0));
        }
    }
  const groups = [];
  if (doK) {
    const ms = Array.from({ length: n }, () => new Map());
    for (let t = 0; t < nt; t++)
      for (let a = 0; a < 4; a++) {
        const m = ms[tets[4 * t + a]];
        for (let q = 0; q < 12; q++) {
          const d = 3 * tets[4 * t + ((q / 3) | 0)] + (q % 3);
          m.set(d, (m.get(d) || 0) + 0.25 * vol[t] * grad[12 * t + q]);
        }
      }
    for (let i = 0; i < n; i++) groups.push([nvol[i], ms[i]]);
  }
  for (const [gv, m] of groups) {
    if (gv <= 0) continue;
    const s = ((1 - share) * Kb) / gv,
      ent = [...m];
    for (const [d, gi] of ent) for (const [e, gj] of ent) K[d * N + e] += s * gi * gj;
  }
  if (cells) assembleHex(X, n, cells, E, nu, K);
  return { K, V, vol, nvol, grad };
}

function assembleHex(X, n, cells, E, nu, K) {
  K.fill(0);
  const mu = E / (2 * (1 + nu)),
    lam = (E * nu) / (1 - 2 * nu) / (1 + nu);
  const sg = [
    [-1, -1, -1],
    [1, -1, -1],
    [1, 1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
    [1, -1, 1],
    [1, 1, 1],
    [-1, 1, 1],
  ];
  const gp = 1 / Math.sqrt(3);
  const jac = (c, r, s, t, dN) => {
    const J = new Float64Array(9);
    for (let a = 0; a < 8; a++) {
      const [i, j, k] = sg[a];
      dN[3 * a] = 0.125 * i * (1 + j * s) * (1 + k * t);
      dN[3 * a + 1] = 0.125 * j * (1 + i * r) * (1 + k * t);
      dN[3 * a + 2] = 0.125 * k * (1 + i * r) * (1 + j * s);
      for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) J[3 * p + q] += dN[3 * a + p] * X[3 * c[a] + q];
    }
    return J;
  };
  const det3 = (J) =>
    J[0] * (J[4] * J[8] - J[5] * J[7]) - J[1] * (J[3] * J[8] - J[5] * J[6]) + J[2] * (J[3] * J[7] - J[4] * J[6]);
  const M = 33,
    ke = new Float64Array(M * M),
    g = new Float64Array(33),
    dN = new Float64Array(24);
  for (let c of cells) {
    let J0 = jac(c, 0, 0, 0, dN);
    if (det3(J0) < 0) {
      c = [c[4], c[5], c[6], c[7], c[0], c[1], c[2], c[3]];
      J0 = jac(c, 0, 0, 0, dN);
    }
    const I0 = inv3(J0, 0),
      d0 = det3(J0);
    ke.fill(0);
    for (let gi = 0; gi < 8; gi++) {
      const r = sg[gi][0] * gp,
        s = sg[gi][1] * gp,
        t = sg[gi][2] * gp;
      const J = jac(c, r, s, t, dN),
        d = det3(J),
        I = inv3(J, 0);
      for (let a = 0; a < 8; a++)
        for (let p = 0; p < 3; p++)
          g[3 * a + p] = I[3 * p] * dN[3 * a] + I[3 * p + 1] * dN[3 * a + 1] + I[3 * p + 2] * dN[3 * a + 2];
      const rr = [r, s, t],
        sc = d0 / d;
      for (let a = 0; a < 3; a++) for (let p = 0; p < 3; p++) g[24 + 3 * a + p] = -2 * rr[a] * I0[3 * p + a] * sc;
      for (let a = 0; a < 11; a++)
        for (let b = 0; b < 11; b++) {
          const dd = g[3 * a] * g[3 * b] + g[3 * a + 1] * g[3 * b + 1] + g[3 * a + 2] * g[3 * b + 2];
          for (let i = 0; i < 3; i++) {
            const gai = g[3 * a + i],
              gbi = g[3 * b + i],
              row = (3 * a + i) * M + 3 * b;
            for (let j = 0; j < 3; j++)
              ke[row + j] += d * (lam * gai * g[3 * b + j] + mu * g[3 * a + j] * gbi + (i === j ? mu * dd : 0));
          }
        }
    }
    const A = new Float64Array(24 * 9),
      W = new Float64Array(81);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) W[i * 9 + j] = ke[(24 + i) * M + 24 + j] || 1e-300;
    const F = factor(W, 9),
      col = new Float64Array(9);
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 9; j++) col[j] = ke[i * M + 24 + j];
      solve(F, col);
      A.set(col, i * 9);
    }
    for (let i = 0; i < 24; i++) {
      const di = 3 * c[(i / 3) | 0] + (i % 3);
      for (let j = 0; j <= i; j++) {
        let v = ke[i * M + j];
        for (let q = 0; q < 9; q++) v -= ke[i * M + 24 + q] * A[j * 9 + q];
        const dj = 3 * c[(j / 3) | 0] + (j % 3);
        K[di * 3 * n + dj] += v;
        if (i !== j) K[dj * 3 * n + di] += v;
      }
    }
  }
}

function osc(s, i, j, w2, c, f, dt) {
  const xe = f / w2,
    x0 = s[i] - xe,
    v0 = s[j];
  const disc = c * c - w2;
  if (disc < -1e-6 * w2) {
    const wd = Math.sqrt(-disc),
      e = Math.exp(-c * dt),
      co = Math.cos(wd * dt),
      si = Math.sin(wd * dt) / wd;
    s[i] = xe + e * (x0 * co + (v0 + c * x0) * si);
    s[j] = e * (v0 * co - (c * v0 + w2 * x0) * si);
  } else if (disc > 1e-6 * w2) {
    const r = Math.sqrt(disc),
      l1 = -w2 / (c + r),
      l2 = -(c + r);
    const a = (v0 - l2 * x0) / (2 * r),
      b = x0 - a,
      e1 = a * Math.exp(l1 * dt),
      e2 = b * Math.exp(l2 * dt);
    s[i] = xe + e1 + e2;
    s[j] = l1 * e1 + l2 * e2;
  } else {
    const e = Math.exp(-c * dt),
      b = v0 + c * x0;
    s[i] = xe + e * (x0 + b * dt);
    s[j] = e * (v0 - c * b * dt);
  }
}

function buildBody(o, env, id, first) {
  const water = env.waterDensity ?? 1025;
  const mat = material(o.material, water);
  const up = vnorm(o.up, [0, 1, 0]);
  let fw = vnorm(o.forward, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [0, -1, 0]);
  const rt = vnorm(vcross(fw, up), vnorm(vcross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [0, -1, 0], up), [1, 0, 0]));
  fw = vcross(up, rt);
  let X,
    tets,
    cells = null,
    layer = null,
    n,
    trueVol = 0,
    shape = o.shape || 'ellipsoid';
  if (o.points) {
    X = Float64Array.from(Array.isArray(o.points) ? o.points.flat() : o.points);
    n = (X.length / 3) | 0;
    shape = 'points';
    tets = n >= 4 ? delaunay(X, n) : new Int32Array(0);
  } else {
    let rad = o.radii;
    if (rad == null) {
      const r = o.radius ?? 0.15;
      rad = [r, o.height != null ? o.height / 2 : o.length != null ? o.length / 2 : r, r];
    } else if (typeof rad === 'number') rad = [rad, o.height != null ? o.height / 2 : rad, rad];
    rad = [0, 1, 2].map((a) => Math.max(1e-3, rad[a] ?? rad[0]));
    const g = buildGrid(
      shape === 'cylinder' || shape === 'box' ? shape : 'ellipsoid',
      rad,
      gridDims(rad, o.resolution, shape === 'cylinder' || shape === 'box' ? shape : 'ellipsoid'),
    );
    trueVol = (shape === 'cylinder' ? 2 * Math.PI : shape === 'box' ? 8 : (4 / 3) * Math.PI) * rad[0] * rad[1] * rad[2];
    n = g.P.length / 3;
    tets = g.tets;
    cells = g.cells;
    layer = g.layer;
    const c = o.center || [0, 0, 0];
    X = new Float64Array(3 * n);
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++)
        X[3 * i + a] = c[a] + rt[a] * g.P[3 * i] + up[a] * g.P[3 * i + 1] + fw[a] * g.P[3 * i + 2];
  }
  const N = 3 * n,
    nt = tets.length / 4;
  const fixed = new Uint8Array(n);
  let anchor = o.anchor ?? (o.anchored ? 'array' : 'base');
  if (o.anchored) for (let i = 0; i < n; i++) fixed[i] = o.anchored[i] ? 1 : 0;
  const hgt = (i) => X[3 * i] * up[0] + X[3 * i + 1] * up[1] + X[3 * i + 2] * up[2];
  if (anchor === 'base' && n > 0) {
    if (layer) {
      const ny = Math.max(...layer) + 1;
      if (shape === 'cylinder' || shape === 'box') {
        for (let i = 0; i < n; i++) if (layer[i] === 0) fixed[i] = 1;
      } else {
        let lo = Infinity,
          hi = -Infinity;
        for (let i = 0; i < n; i++) {
          lo = Math.min(lo, hgt(i));
          hi = Math.max(hi, hgt(i));
        }
        const cut = lo + Math.max(0.16, 0.6 / (ny - 1)) * (hi - lo);
        for (let i = 0; i < n; i++) if (hgt(i) <= cut) fixed[i] = 1;
      }
    } else {
      let lo = Infinity,
        hi = -Infinity;
      for (let i = 0; i < n; i++) {
        lo = Math.min(lo, hgt(i));
        hi = Math.max(hi, hgt(i));
      }
      for (let i = 0; i < n; i++) if (hgt(i) <= lo + 0.15 * (hi - lo) + 1e-9) fixed[i] = 1;
    }
  } else if (anchor && typeof anchor === 'object') {
    const pts = anchor.points || (Array.isArray(anchor) || ArrayBuffer.isView(anchor) ? anchor : []);
    if (
      pts.length &&
      typeof pts[0] === 'number' &&
      anchor.indices == null &&
      (anchor.points === undefined || pts.length % 3)
    )
      anchor = { indices: pts };
    if (anchor.indices)
      for (const i of anchor.indices) {
        if (i >= 0 && i < n) fixed[i] = 1;
      }
    else {
      const flat = Array.isArray(pts) ? pts.flat() : Array.from(pts);
      for (let p = 0; p + 2 < flat.length; p += 3) {
        let best = -1,
          bd = Infinity;
        for (let i = 0; i < n; i++) {
          const d = Math.hypot(X[3 * i] - flat[p], X[3 * i + 1] - flat[p + 1], X[3 * i + 2] - flat[p + 2]);
          if (d < bd) {
            bd = d;
            best = i;
          }
          if (anchor.radius && d <= anchor.radius) fixed[i] = 1;
        }
        if (best >= 0) fixed[best] = 1;
      }
    }
  }
  return finishBody({ o, id, first, mat, water, X, n, N, nt, tets, cells, fixed, trueVol });
}

function finishBody({ o, id, first, mat, water, X, n, N, nt, tets, cells, fixed, trueVol }) {
  const A = assemble(X, n, tets, nt ? cells : null, mat.youngs, mat.poisson);
  if (trueVol > 0 && A.V > 0) {
    const k = Math.pow(clamp(trueVol / A.V, 0.9, 1.25), 1.5);
    for (let i = 0; i < A.K.length; i++) A.K[i] *= k;
  }
  const degenerate = !(A.V > 1e-12);
  let nfix = 0;
  for (let i = 0; i < n; i++) nfix += fixed[i];
  if (nfix > 0 && nfix < n - 3 && !degenerate) {
    const L0 = [];
    for (let i = 0; i < n; i++) if (fixed[i]) L0.push(i);
    const rel = (i, j) => [X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]];
    const nearest = (ok) => {
      let best = -1,
        bd = Infinity;
      for (let i = 0; i < n; i++) {
        if (fixed[i] || !ok(i)) continue;
        const d = Math.hypot(...rel(i, L0[0]));
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best >= 0) {
        fixed[best] = 1;
        L0.push(best);
        nfix++;
      }
    };
    if (L0.length === 1) nearest(() => true);
    let e = [0, 0, 0];
    for (const i of L0) {
      const v = rel(i, L0[0]);
      if (Math.hypot(...v) > Math.hypot(...e)) e = v;
    }
    const off = (i) => Math.hypot(...vcross(e, rel(i, L0[0]))) > 0.1 * vdot(e, e);
    if (!L0.some(off)) nearest(off);
  }
  if (degenerate || nfix === n) {
    fixed.fill(1);
    nfix = n;
  }
  const free = nfix === 0;
  const V = degenerate ? 1e-6 : A.V;
  const vs = trueVol > 0 && !degenerate ? clamp(trueVol / V, 0.8, 1.4) : 1;
  const rhoEff = mat.density + mat.addedMass * water;
  const m = new Float64Array(n);
  const vmin = (V / Math.max(n, 1)) * 0.25;
  for (let i = 0; i < n; i++) m[i] = Math.max(A.nvol[i], vmin) * vs;
  let ms = 0;
  for (let i = 0; i < n; i++) ms += m[i];
  const c0 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    m[i] *= (V * vs * rhoEff) / (ms || 1);
    for (let a = 0; a < 3; a++) c0[a] += m[i] * X[3 * i + a];
  }
  const M = V * vs * rhoEff;
  for (let a = 0; a < 3; a++) c0[a] /= M;
  const L = new Float64Array(N);
  for (let i = 0; i < N; i++) L[i] = X[i] - c0[i % 3];
  const fm = new Map();
  const faces = [
    [1, 2, 3],
    [0, 3, 2],
    [0, 1, 3],
    [0, 2, 1],
  ];
  for (let t = 0; t < nt; t++)
    for (const f of faces) {
      const a = tets[4 * t + f[0]],
        b = tets[4 * t + f[1]],
        c = tets[4 * t + f[2]];
      const s = [a, b, c].sort((p, q) => p - q),
        k = (s[0] * 65536 + s[1]) * 65536 + s[2];
      if (fm.has(k)) fm.delete(k);
      else fm.set(k, [a, b, c]);
    }
  const tris = [],
    nrm = new Float64Array(N),
    vg = new Float64Array(N);
  for (const f of fm.values()) {
    const [a, b, c] = f;
    const P = (i) => [L[3 * i], L[3 * i + 1], L[3 * i + 2]];
    const pa = P(a),
      pb = P(b),
      pc = P(c);
    const cr = vcross([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]);
    tris.push(a, b, c);
    for (const i of [a, b, c])
      for (let q = 0; q < 3; q++) {
        nrm[3 * i + q] += cr[q];
        vg[3 * i + q] += cr[q] / 6;
      }
  }
  const emap = new Set(),
    edges = [];
  let esum = 0;
  for (let t = 0; t < nt; t++)
    for (let a = 0; a < 4; a++)
      for (let b = a + 1; b < 4; b++) {
        const i = Math.min(tets[4 * t + a], tets[4 * t + b]),
          j = Math.max(tets[4 * t + a], tets[4 * t + b]);
        if (emap.has(i * n + j)) continue;
        emap.add(i * n + j);
        if (fixed[i] && fixed[j]) continue;
        edges.push(i, j);
        esum += Math.hypot(L[3 * i] - L[3 * j], L[3 * i + 1] - L[3 * j + 1], L[3 * i + 2] - L[3 * j + 2]);
      }
  const ne = edges.length / 2,
    elen = new Float64Array(ne),
    deg = new Float64Array(n);
  for (let e = 0; e < ne; e++) {
    const i = edges[2 * e],
      j = edges[2 * e + 1];
    elen[e] =
      1 / Math.max(1e-9, Math.hypot(L[3 * i] - L[3 * j], L[3 * i + 1] - L[3 * j + 1], L[3 * i + 2] - L[3 * j + 2]));
    deg[i]++;
    deg[j]++;
  }
  const spacing = ne ? esum / ne : 0.05;
  let bound = 0;
  const proj = [0, 0, 0],
    areaSum = [1e-12, 1e-12, 1e-12];
  const ext = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    bound = Math.max(bound, Math.hypot(L[3 * i], L[3 * i + 1], L[3 * i + 2]));
    for (let a = 0; a < 3; a++) {
      proj[a] += Math.abs(nrm[3 * i + a]) / 12;
      areaSum[a] += Math.abs(nrm[3 * i + a]);
      ext[a] = Math.max(ext[a], Math.abs(L[3 * i + a]));
    }
  }
  const rEq = Math.cbrt((3 * V) / (4 * Math.PI));
  let axis = 0;
  for (let a = 1; a < 3; a++) if (ext[a] > ext[axis] + 1e-9) axis = a;
  let ax = [0, 0, 0];
  ax[axis] = 1;
  if (!free && n > nfix) {
    let d = [0, 0, 0],
      fx = [0, 0, 0];
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) (fixed[i] ? fx : d)[a] += L[3 * i + a] / (fixed[i] ? nfix : n - nfix);
    const v = [d[0] - fx[0], d[1] - fx[1], d[2] - fx[2]];
    if (Math.hypot(...v) > 0.1 * rEq) ax = vnorm(v, ax);
  }
  const hs = new Float64Array(n);
  let h0 = Infinity,
    h1 = -Infinity;
  for (let i = 0; i < n; i++) {
    hs[i] = vdot(ax, [L[3 * i], L[3 * i + 1], L[3 * i + 2]]);
    h0 = Math.min(h0, hs[i]);
    h1 = Math.max(h1, hs[i]);
  }
  const H = Math.max(h1 - h0, 1e-6);
  const nst = 2,
    stW = new Float64Array(n * nst),
    stP = new Float64Array(3 * nst),
    stM = new Float64Array(nst);
  const drag = new Float64Array(N);
  const halfDrag = 0.5 * water * mat.drag;
  for (let i = 0; i < n; i++) {
    const s = clamp(((hs[i] - h0) / H - 0.25) * 2, 0, 1);
    stW[2 * i] = 1 - s;
    stW[2 * i + 1] = s;
    for (let k = 0; k < 2; k++) {
      stM[k] += stW[2 * i + k] * m[i];
      for (let a = 0; a < 3; a++) stP[3 * k + a] += stW[2 * i + k] * m[i] * L[3 * i + a];
    }
    for (let a = 0; a < 3; a++)
      drag[3 * i + a] =
        halfDrag * proj[a] * Math.cbrt(vs * vs) * ((0.7 * Math.abs(nrm[3 * i + a])) / areaSum[a] + (0.3 * m[i]) / M);
  }
  for (let k = 0; k < 2; k++) for (let a = 0; a < 3; a++) stP[3 * k + a] /= stM[k] || 1;
  const b = {
    id,
    first,
    n,
    N,
    mat,
    X,
    L,
    c0,
    m,
    M,
    V,
    vs,
    free,
    fixed,
    tris: Int32Array.from(tris),
    vg,
    edges: Int32Array.from(edges),
    elen,
    deg,
    spacing,
    bound,
    rEq,
    stP,
    stM,
    H,
    collide: o.collide !== false,
  };
  const It = new Float64Array(9);
  for (let i = 0; i < n; i++) {
    const x = L[3 * i],
      y = L[3 * i + 1],
      z = L[3 * i + 2],
      w = m[i];
    It[0] += w * (y * y + z * z);
    It[4] += w * (x * x + z * z);
    It[8] += w * (x * x + y * y);
    It[1] -= w * x * y;
    It[2] -= w * x * z;
    It[5] -= w * y * z;
  }
  It[3] = It[1];
  It[6] = It[2];
  It[7] = It[5];
  const iavg = (It[0] + It[4] + It[8]) / 3;
  b.Iavg = Math.max(iavg, 1e-9);
  const order = Array.from({ length: n }, (_, i) => i)
    .filter((i) => !fixed[i])
    .sort((p, q) => hs[p] - hs[q] || p - q);
  const D = 3 * order.length;
  b.dof = new Int32Array(D);
  order.forEach((i, k) => {
    b.dof[3 * k] = 3 * i;
    b.dof[3 * k + 1] = 3 * i + 1;
    b.dof[3 * k + 2] = 3 * i + 2;
  });
  b.r = 0;
  if (D === 0) return b;
  const mdof = (d) => m[(b.dof[d] / 3) | 0];
  const md = Float64Array.from({ length: D }, (_, d) => mdof(d));
  const mdot = (x, y) => {
    let s = 0;
    for (let d = 0; d < D; d++) s += md[d] * x[d] * y[d];
    return s;
  };
  const orth = (x, basis) => {
    const n0 = mdot(x, x);
    if (!(n0 > 0)) return false;
    for (let pass = 0; pass < 2; pass++)
      for (const y of basis) {
        const c = mdot(x, y);
        for (let d = 0; d < D; d++) x[d] -= c * y[d];
      }
    const n1 = mdot(x, x);
    if (n1 < 1e-10 * n0) return false;
    const s = 1 / Math.sqrt(n1);
    for (let d = 0; d < D; d++) x[d] *= s;
    return true;
  };
  const rigid = [];
  if (free)
    for (let k = 0; k < 6; k++) {
      const v = new Float64Array(D);
      for (let d = 0; d < D; d += 3) {
        const p = [L[b.dof[d]], L[b.dof[d + 1]], L[b.dof[d + 2]]];
        const e = [0, 0, 0];
        e[k % 3] = 1;
        v.set(k < 3 ? e : vcross(e, p), d);
      }
      if (orth(v, rigid)) rigid.push(v);
    }
  const strip = (x) => {
    for (const y of rigid) {
      const c = mdot(x, y);
      for (let d = 0; d < D; d++) x[d] -= c * y[d];
    }
    return x;
  };
  const K = new Float64Array(D * D);
  for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) K[i * D + j] = A.K[b.dof[i] * N + b.dof[j]];
  let davg = 0;
  for (let i = 0; i < D; i++) davg += K[i * D + i];
  davg /= D;
  const Kr = Float64Array.from(K);
  for (let i = 0; i < D; i++) {
    const reg = ((free ? 1e-5 : 1e-9) * davg * (md[i] * n)) / M + (K[i * D + i] > 1e-6 * davg ? 0 : 1e-2 * davg);
    Kr[i * D + i] += reg;
    K[i * D + i] += free ? 0 : reg;
    if (free && !(K[i * D + i] > 1e-6 * davg)) K[i * D + i] += reg;
  }
  b.F = factor(Kr, D);
  b.strip = strip;
  b.md = md;
  b.D = D;
  b.gdiag = Float32Array.from({ length: D }, (_, d) => 1 / Math.max(K[d * D + d], 1e-9 * davg));
  const g2d = (f) => Float64Array.from(b.dof, (q) => f[q]);
  const cand = [];
  const addLoad = (f) => {
    const x = strip(solve(b.F, g2d(f)));
    if (orth(x, cand)) cand.push(x);
  };
  for (let a = 0; a < 3; a++) {
    const f = new Float64Array(N);
    for (let i = 0; i < n; i++) f[3 * i + a] = free ? m[i] * L[3 * i + a] : m[i];
    addLoad(f);
  }
  for (let a = 0; a < 3; a++)
    for (let k = 0; k < nst; k++) {
      const f = new Float64Array(N),
        g = new Float64Array(N);
      for (let i = 0; i < n; i++) {
        f[3 * i + a] = stW[2 * i + k] * drag[3 * i + a];
        g[3 * i + a] = stW[2 * i + k] * m[i];
      }
      addLoad(f);
      addLoad(g);
    }
  for (let it = 0, lo = 0, hi = Math.min(3, cand.length); it < 2; it++) {
    const start = cand.length;
    for (let c = lo; c < hi; c++) {
      const x = Float64Array.from(cand[c], (v, d) => v * md[d]);
      strip(solve(b.F, x));
      if (orth(x, cand)) cand.push(x);
    }
    lo = start;
    hi = cand.length;
  }
  for (let a = 0; a < 3; a++) {
    const f = new Float64Array(N),
      e = [0, 0, 0];
    e[a] = 1;
    for (let i = 0; i < n; i++) {
      const v = vcross(e, [L[3 * i], L[3 * i + 1], L[3 * i + 2]]);
      for (let q = 0; q < 3; q++) f[3 * i + q] = m[i] * v[q] * (free ? L[3 * i + a] : 1);
    }
    addLoad(f);
  }
  for (let a = 0; a < 3; a++)
    for (const sg of [-1, 1]) {
      const f = new Float64Array(N);
      let mx = 1e-9;
      for (let i = 0; i < n; i++) mx = Math.max(mx, sg * L[3 * i + a]);
      for (let i = 0; i < n; i++) {
        const w = Math.max(0, (sg * L[3 * i + a]) / mx - 0.5);
        const lat =
          1 -
          Math.min(
            1,
            Math.sqrt(Math.max(0, L[3 * i] ** 2 + L[3 * i + 1] ** 2 + L[3 * i + 2] ** 2 - L[3 * i + a] ** 2)) / rEq,
          ) *
            0.5;
        f[3 * i + a] = -sg * w * lat * (Math.abs(vg[3 * i + a]) + 1e-3 * spacing * spacing);
      }
      addLoad(f);
    }
  const ids = cand.length;
  const kk = new Float64Array(ids * ids);
  const KC = cand.map((x) => {
    const y = new Float64Array(D);
    for (let i = 0; i < D; i++) {
      let s = 0;
      const r = i * D;
      for (let j = 0; j < D; j++) s += K[r + j] * x[j];
      y[i] = s;
    }
    return y;
  });
  for (let i = 0; i < ids; i++)
    for (let j = 0; j <= i; j++) {
      let s = 0;
      for (let d = 0; d < D; d++) s += cand[i][d] * KC[j][d];
      kk[i * ids + j] = kk[j * ids + i] = s;
    }
  const E = jacobiEig(kk, ids);
  const r = Math.min(ids, o.modes ?? 12);
  b.r = r;
  b.lam = new Float64Array(r);
  b.B = new Float64Array(N * r);
  for (let k = 0; k < r; k++) {
    const col = E.order[k];
    b.lam[k] = Math.max(E.w[col], 1e-4);
    for (let d = 0; d < D; d++) {
      let s = 0;
      for (let c = 0; c < ids; c++) s += cand[c][d] * E.V[c * ids + col];
      b.B[b.dof[d] * r + k] = s;
    }
  }
  b.Gd = new Float64Array(6 * r);
  b.Gm = new Float64Array(6 * r);
  b.Gc = new Float64Array(6 * r);
  b.dst = new Float64Array(6);
  for (let i = 0; i < n; i++)
    for (let s = 0; s < 2; s++)
      for (let a = 0; a < 3; a++) {
        const row = 3 * s + a,
          w = stW[2 * i + s];
        b.dst[row] += w * drag[3 * i + a];
        for (let k = 0; k < r; k++) {
          const Bv = b.B[(3 * i + a) * r + k];
          b.Gd[row * r + k] += w * drag[3 * i + a] * Bv;
          b.Gm[row * r + k] += w * m[i] * Bv;
          b.Gc[row * r + k] += w * drag[3 * i + a] * Bv * Bv;
        }
      }
  b.Sd = [];
  for (let row = 0; row < 6; row++) {
    const s = (row / 3) | 0,
      a = row % 3;
    const fd = new Float64Array(N);
    for (let i = 0; i < n; i++) fd[3 * i + a] = stW[2 * i + s] * drag[3 * i + a];
    b.Sd.push(remainder(b, fd).rest);
  }
  b.w0 = Math.sqrt(b.lam[0]);
  b.maxDef = o.maxDeform ?? (free ? 0.6 * rEq : Math.max(0.55 * rEq, 0.8 * H));
  b.lim = new Float64Array(n);
  const fixes = [];
  for (let i = 0; i < n; i++) if (fixed[i]) fixes.push(i);
  for (let i = 0; i < n; i++) {
    if (free) {
      b.lim[i] = 0.55 * rEq;
      continue;
    }
    let dm = Infinity;
    for (const j of fixes)
      dm = Math.min(dm, Math.hypot(L[3 * i] - L[3 * j], L[3 * i + 1] - L[3 * j + 1], L[3 * i + 2] - L[3 * j + 2]));
    b.lim[i] = o.maxDeform ?? Math.min(0.75 * dm, 0.45 * H + 0.3 * rEq) + 0.25 * spacing;
  }
  let vgs = 0;
  const allow = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (fixed[i]) continue;
    allow[i] = free ? 1 : Math.min(1, b.lim[i] / (0.6 * rEq));
    vgs += allow[i] * (vg[3 * i] ** 2 + vg[3 * i + 1] ** 2 + vg[3 * i + 2] ** 2);
  }
  b.allow = allow;
  b.vgs = vgs || 1;
  b.bend = null;
  if (!free && fixes.length && H > 1.4 * 2 * Math.sqrt(V / H / Math.PI) * 0.9) {
    let hf = 0;
    for (const i of fixes) hf += hs[i] / fixes.length;
    const dir = hf <= h0 + 0.5 * H ? 1 : -1,
      root = dir > 0 ? h0 : -h1;
    const A1 = ax.map((v) => v * dir);
    const T1 = vnorm(vcross(A1, Math.abs(A1[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1]), [1, 0, 0]),
      T2 = vcross(A1, T1);
    const nb = 6,
      co = new Float64Array(N),
      bin = new Float64Array(n),
      wt = new Float64Array(nb + 1);
    for (let i = 0; i < n; i++) {
      const p = [L[3 * i], L[3 * i + 1], L[3 * i + 2]];
      co[3 * i] = dir * hs[i] - root;
      co[3 * i + 1] = vdot(p, T1);
      co[3 * i + 2] = vdot(p, T2);
      bin[i] = clamp((co[3 * i] / H) * nb, 0, nb);
      const k = Math.min(nb - 1, bin[i] | 0),
        f = bin[i] - k;
      wt[k] += 1 - f;
      wt[k + 1] += f;
    }
    let tip = 0;
    for (let i = 0; i < n; i++) if (!fixed[i] && co[3 * i] > co[3 * tip]) tip = i;
    b.tipN = 3 * tip;
    const cen = new Float64Array(2 * (nb + 1));
    for (let i = 0; i < n; i++) {
      const k = Math.min(nb - 1, bin[i] | 0),
        f = bin[i] - k;
      for (let a = 0; a < 2; a++) {
        cen[2 * k + a] += (1 - f) * co[3 * i + 1 + a];
        cen[2 * k + 2 + a] += f * co[3 * i + 1 + a];
      }
    }
    for (let k = 0; k < cen.length; k++) cen[k] /= wt[k >> 1] || 1;
    for (let i = 0; i < n; i++) {
      const k = Math.min(nb - 1, bin[i] | 0),
        f = bin[i] - k;
      if (wt[k] > 0.5 && wt[k + 1] > 0.5)
        for (let a = 0; a < 2; a++) co[3 * i + 1 + a] -= (1 - f) * cen[2 * k + a] + f * cen[2 * k + 2 + a];
    }
    b.bend = { A1, T1, T2, nb, co, bin, wt, acc: new Float64Array(5 * (nb + 1)), ds: H / nb };
  }
  b.sn = new Float64Array(N);
  for (let i = 0; i < n; i++) {
    let v = [vg[3 * i], vg[3 * i + 1], vg[3 * i + 2]];
    if (Math.hypot(...v) < 1e-12) {
      const p = [L[3 * i], L[3 * i + 1], L[3 * i + 2]];
      v = free ? p : p.map((q, a) => q - ax[a] * Math.min(0, hs[i]));
    }
    b.sn.set(vnorm(v, ax), 3 * i);
  }
  b.bodyMass = V * vs * mat.density;
  b.gAcc = (G_ACC * (water - mat.density)) / rhoEff;
  b.compensate = !free && o.compensate !== false;
  b.fk = ((1 + mat.addedMass) * water) / rhoEff;
  return b;
}

function remainder(b, f) {
  const { r, B, N, D } = b,
    fm = new Float64Array(r),
    rest = new Float64Array(N);
  for (let d = 0; d < N; d++) if (f[d] !== 0) for (let k = 0; k < r; k++) fm[k] += B[d * r + k] * f[d];
  const x = b.strip(
    solve(
      b.F,
      Float64Array.from(b.dof, (q) => f[q]),
    ),
  );
  for (let d = 0; d < D; d++) {
    const q = b.dof[d];
    let s = x[d];
    for (let k = 0; k < r; k++) s -= (B[q * r + k] * fm[k]) / b.lam[k];
    rest[q] = s;
  }
  return { fm, rest };
}

function partDist(p, x, y, z, out) {
  const dx = x - p.c[0],
    dy = y - p.c[1],
    dz = z - p.c[2],
    h = p.half;
  const l0 = dx * p.r[0] + dy * p.r[1] + dz * p.r[2],
    l1 = dx * p.u[0] + dy * p.u[1] + dz * p.u[2],
    l2 = dx * p.f[0] + dy * p.f[1] + dz * p.f[2];
  let d, a, b, c;
  if (p.shape === 'capsule' || p.shape === 'sphere') {
    const hz = p.shape === 'sphere' ? 0 : h[2];
    a = l0;
    b = l1;
    c = l2 - clamp(l2, -hz, hz);
    const l = Math.sqrt(a * a + b * b + c * c);
    d = l - h[0];
    if (l > 1e-9) {
      a /= l;
      b /= l;
      c /= l;
    } else {
      a = 0;
      b = 1;
      c = 0;
    }
  } else {
    const h0 = Math.max(h[0], 1e-4),
      h1 = Math.max(h[1], 1e-4),
      h2 = Math.max(h[2], 1e-4);
    const k0 = Math.sqrt((l0 / h0) ** 2 + (l1 / h1) ** 2 + (l2 / h2) ** 2);
    a = l0 / (h0 * h0);
    b = l1 / (h1 * h1);
    c = l2 / (h2 * h2);
    const k1 = Math.sqrt(a * a + b * b + c * c);
    if (k1 > 1e-9) {
      d = (k0 * (k0 - 1)) / k1;
      a /= k1;
      b /= k1;
      c /= k1;
    } else {
      d = -h1;
      a = 0;
      b = 1;
      c = 0;
    }
  }
  out[0] = a * p.r[0] + b * p.u[0] + c * p.f[0];
  out[1] = a * p.r[1] + b * p.u[1] + c * p.f[1];
  out[2] = a * p.r[2] + b * p.u[2] + c * p.f[2];
  return d;
}
const partVolume = (p) => {
  const h = p.half || [0.1, 0.1, 0.1];
  if (p.shape === 'capsule') return Math.PI * h[0] * h[0] * (2 * h[2] + (4 / 3) * h[0]);
  if (p.shape === 'wing') return 0.65 * 8 * h[0] * h[1] * h[2];
  return (4 / 3) * Math.PI * h[0] * h[1] * h[2];
};
const partRadius = (p) =>
  p.half
    ? Math.max(1e-3, Math.min(p.half[0], p.half[1] || p.half[0], p.shape === 'capsule' ? p.half[0] : p.half[2]))
    : p.bound || 0.1;

const partBound = (p) =>
  p.bound > 0
    ? p.bound
    : p.solid > 0
      ? p.solid
      : p.half
        ? Math.hypot(p.half[0], p.half[1], p.half[2]) + p.half[0]
        : 0.1;
const canTouch = (p) => !(p.user && p.user.contact === false) && p.contact !== false;

const KB = 4;
function embed(b, pos) {
  const nv = (pos.length / 3) | 0,
    n = b.n,
    X = b.X,
    NC = Math.min(10, n),
    K = Math.min(KB, n);
  const idx = new Int32Array(nv * KB),
    wt = new Float32Array(nv * KB);
  const bi = new Int32Array(NC),
    bd = new Float64Array(NC),
    sel = [0, 1, 2, 3];
  const C = new Float64Array(9),
    g = new Float64Array(4),
    ox = new Float64Array(12);
  const sub = (i, j) => [X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]];
  for (let v = 0; v < nv; v++) {
    const px = pos[3 * v],
      py = pos[3 * v + 1],
      pz = pos[3 * v + 2];
    bd.fill(Infinity);
    for (let i = 0; i < n; i++) {
      const dx = X[3 * i] - px,
        dy = X[3 * i + 1] - py,
        dz = X[3 * i + 2] - pz,
        d = dx * dx + dy * dy + dz * dz;
      if (d >= bd[NC - 1]) continue;
      let k = NC - 1;
      while (k > 0 && bd[k - 1] > d) {
        bd[k] = bd[k - 1];
        bi[k] = bi[k - 1];
        k--;
      }
      bd[k] = d;
      bi[k] = i;
    }
    for (let k = 0; k < 4; k++) sel[k] = Math.min(k, NC - 1);
    if (NC > 4) {
      const e1 = sub(bi[1], bi[0]);
      if (Math.hypot(...vcross(e1, sub(bi[2], bi[0]))) < 0.2 * Math.hypot(...e1) ** 2)
        for (let k = 3; k < NC; k++)
          if (Math.hypot(...vcross(e1, sub(bi[k], bi[0]))) >= 0.2 * Math.hypot(...e1) ** 2) {
            sel[2] = k;
            if (k === 3) sel[3] = 2;
            break;
          }
      const nrm = vcross(e1, sub(bi[sel[2]], bi[0])),
        sc = Math.hypot(...e1) ** 3;
      if (Math.abs(vdot(nrm, sub(bi[sel[3]], bi[0]))) < 0.1 * sc) {
        for (let k = 3; k < NC; k++)
          if (k !== sel[2] && Math.abs(vdot(nrm, sub(bi[k], bi[0]))) >= 0.1 * sc) {
            sel[3] = k;
            break;
          }
      }
    }
    let cx = 0,
      cy = 0,
      cz = 0,
      gs = 0;
    const eps = (0.5 * b.spacing) ** 2 + 0.25 * bd[0] + 1e-10;
    for (let k = 0; k < K; k++) {
      const i = 3 * bi[sel[k]];
      g[k] = 1 / (bd[sel[k]] + eps);
      gs += g[k];
      ox[3 * k] = X[i] - px;
      ox[3 * k + 1] = X[i + 1] - py;
      ox[3 * k + 2] = X[i + 2] - pz;
      cx += g[k] * ox[3 * k];
      cy += g[k] * ox[3 * k + 1];
      cz += g[k] * ox[3 * k + 2];
    }
    cx /= gs;
    cy /= gs;
    cz /= gs;
    C.fill(0);
    for (let k = 0; k < K; k++) {
      g[k] /= gs;
      ox[3 * k] -= cx;
      ox[3 * k + 1] -= cy;
      ox[3 * k + 2] -= cz;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] += g[k] * ox[3 * k + i] * ox[3 * k + j];
    }
    const tr = C[0] + C[4] + C[8] + 1e-14,
      far = Math.max(0, Math.sqrt((cx * cx + cy * cy + cz * cz) / tr) - 1);
    const reg = tr * (0.002 + 0.1 * far);
    C[0] += reg;
    C[4] += reg;
    C[8] += reg;
    const I = inv3(C, 0);
    const s0 = I[0] * cx + I[1] * cy + I[2] * cz,
      s1 = I[3] * cx + I[4] * cy + I[5] * cz,
      s2 = I[6] * cx + I[7] * cy + I[8] * cz;
    for (let k = 0; k < 4; k++) {
      const kk = Math.min(k, K - 1);
      idx[v * 4 + k] = 4 * (b.first + bi[sel[kk]]);
      wt[v * 4 + k] = k < K ? g[k] * (1 - (ox[3 * k] * s0 + ox[3 * k + 1] * s1 + ox[3 * k + 2] * s2)) : 0;
    }
  }
  return { idx, wt, nv };
}

function skinMesh(MO, I, W, P, D, nVerts) {
  for (let v = 0; v < nVerts; v++) {
    const k = v << 2,
      p = 3 * v;
    const i0 = I[k],
      i1 = I[k + 1],
      i2 = I[k + 2],
      i3 = I[k + 3],
      w0 = W[k],
      w1 = W[k + 1],
      w2 = W[k + 2],
      w3 = W[k + 3];
    MO[k] = P[p] + w0 * D[i0] + w1 * D[i1] + w2 * D[i2] + w3 * D[i3];
    MO[k + 1] = P[p + 1] + w0 * D[i0 + 1] + w1 * D[i1 + 1] + w2 * D[i2 + 1] + w3 * D[i3 + 1];
    MO[k + 2] = P[p + 2] + w0 * D[i0 + 2] + w1 * D[i1 + 2] + w2 * D[i2 + 2] + w3 * D[i3 + 2];
    const f = w0 * D[i0 + 3] + w1 * D[i1 + 3] + w2 * D[i2 + 3] + w3 * D[i3 + 3];
    MO[k + 3] = f < 0 ? 0 : f > 1 ? 1 : f;
  }
}

function initState(b) {
  const { n, N, r } = b;
  b.q = new Float64Array(2 * r);
  b.fq = new Float64Array(r);
  b.fc = new Float64Array(r);
  b.cq = new Float64Array(r);
  b.u = new Float64Array(N);
  b.base = new Float64Array(N);
  b.res = new Float64Array(N);
  b.held = new Float64Array(N);
  b.tmp = new Float64Array(N);
  b.x = Float64Array.from(b.X);
  b.comp = new Float64Array(n);
  b.slip = new Float64Array(n);
  b.touch = new Float64Array(n);
  b.hv = new Float64Array(N);
  b.tgt = new Float64Array(N);
  b.dir = new Float64Array(N);
  b.dirOn = new Uint8Array(n);
  b.fill = new Float64Array(N);
  b.acc = new Float64Array(N);
  b.cS = new Float64Array(n);
  b.fric = new Float64Array(N);
  b.frd = new Float64Array(N);
  b.fricOn = new Uint8Array(n);
  b.mark = new Uint8Array(n);
  b.fl = new Float64Array(r);
  b.sload = new Float64Array(N);
  b.st = new Float64Array(34);
  b.st[S_SAT] = 1;
  b.rig = new Float64Array(22);
  b.rig[0] = b.c0[0];
  b.rig[1] = b.c0[1];
  b.rig[2] = b.c0[2];
  b.rig[9] = b.rig[13] = b.rig[17] = 1;
  b.gstat = new Float64Array(n);
  b.cfree = new Float64Array(n).fill(-1);
  if (b.D) {
    b.wd = new Float64Array(b.D);
    b.fd = new Float64Array(b.D);
    b.inv = new Int32Array(n).fill(-1);
    for (let d = 0; d < b.D; d += 3) b.inv[b.dof[d] / 3] = d;
  }
  b.cn = new Int32Array(n);
  b.cN = new Float64Array(N);
  b.cD = new Float64Array(n);
  b.cF = new Float64Array(n);
  b.cG = new Float64Array(n);
  b.cV = new Float64Array(N);
  b.cM = new Int32Array(n);
}

const S_FLOW = 0,
  S_INIT = 6,
  S_HELD = 7,
  S_RES = 8,
  S_LOAD = 9,
  S_REM = 10,
  S_CLEAR = 16,
  S_CP = 17,
  S_TICK = 20,
  S_SAT = 21,
  S_FA = 25,
  S_REB = 31,
  S_VMAX = 32;

function warpBend(b, gain) {
  const { A1, T1, T2, nb, co, bin, wt, acc, ds } = b.bend,
    u = b.base,
    n = b.n;
  acc.fill(0);
  for (let i = 0; i < n; i++) {
    const o = 3 * i,
      k = Math.min(nb - 1, bin[i] | 0),
      f = bin[i] - k;
    const p = u[o] * T1[0] + u[o + 1] * T1[1] + u[o + 2] * T1[2],
      q = u[o] * T2[0] + u[o + 1] * T2[1] + u[o + 2] * T2[2];
    acc[5 * k] += (1 - f) * p;
    acc[5 * k + 1] += (1 - f) * q;
    acc[5 * k + 5] += f * p;
    acc[5 * k + 6] += f * q;
  }
  for (let k = 0; k <= nb; k++) {
    const o = 5 * k,
      w = wt[k];
    if (w > 0.3) {
      acc[o] /= w;
      acc[o + 1] /= w;
    } else if (k > 0) {
      acc[o] = acc[o - 5];
      acc[o + 1] = acc[o - 4];
    }
  }
  let drop = 0,
    c1 = 0,
    c2 = 0;
  for (let k = 1; k <= nb; k++) {
    const o = 5 * k,
      d1 = acc[o] - acc[o - 5],
      d2 = acc[o + 1] - acc[o - 4],
      l = Math.sqrt(d1 * d1 + d2 * d2);
    const th = Math.min(l / ds, 1.6),
      sinc = th > 1e-6 ? Math.sin(th) / (l / ds) : 1;
    drop -= ds * (1 - Math.cos(th));
    c1 += d1 * (sinc - 1);
    c2 += d2 * (sinc - 1);
    acc[o + 2] = drop;
    acc[o + 3] = c1;
    acc[o + 4] = c2;
  }
  for (let i = 0; i < n; i++) {
    if (b.fixed[i]) continue;
    const o = 3 * i,
      k = Math.min(nb - 1, bin[i] | 0),
      f = bin[i] - k,
      a = 5 * k;
    const s1 = (acc[a + 5] - acc[a]) / ds,
      s2 = (acc[a + 6] - acc[a + 1]) / ds,
      sl = Math.sqrt(s1 * s1 + s2 * s2) + 1e-12;
    const sh = ((1 - Math.cos(Math.min(sl, 1.6))) / sl) * ((s1 * co[o + 1] + s2 * co[o + 2]) / sl);
    const ca = (1 - f) * acc[a + 2] + f * acc[a + 7];
    const cb = (1 - f) * acc[a + 3] + f * acc[a + 8] - sh * s1,
      cc = (1 - f) * acc[a + 4] + f * acc[a + 9] - sh * s2;
    for (let j = 0; j < 3; j++) u[o + j] += gain * (ca * A1[j] + cb * T1[j] + cc * T2[j]);
  }
}

function volumeOf(b, x) {
  const t = b.tris;
  let v = 0;
  const ox = x[0],
    oy = x[1],
    oz = x[2];
  for (let k = 0; k < t.length; k += 3) {
    const i = 3 * t[k],
      j = 3 * t[k + 1],
      l = 3 * t[k + 2];
    const ax = x[i] - ox,
      ay = x[i + 1] - oy,
      az = x[i + 2] - oz,
      bx = x[j] - ox,
      by = x[j + 1] - oy,
      bz = x[j + 2] - oz,
      cx = x[l] - ox,
      cy = x[l + 1] - oy,
      cz = x[l + 2] - oz;
    v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

export function createSoft(env = {}) {
  const bodies = [],
    meshes = [],
    skins = [];
  const DT = env.dt || 1 / 60,
    water = env.waterDensity ?? 1025;
  let nNodes = 0,
    nVerts = 0,
    disp = new Float32Array(0),
    meshIdx,
    meshW,
    meshRest;
  let curDt = DT;
  const tr = new Float64Array(3);
  const ZERO = [0, 0, 0];
  const tmp3 = new Float64Array(3),
    tmpB = new Float64Array(3),
    near = [];
  const movers = () => env.movers || [];
  const hasSdf = typeof env.sdf === 'function' || typeof env.ground === 'function';
  const sdf = typeof env.sdf === 'function' ? (x, y, z) => env.sdf(x, y, z) : (x, y, z) => y - env.ground(x, z);
  const sdfN =
    typeof env.sdfNormal === 'function'
      ? (x, y, z, o) => {
          const d = env.sdfNormal(x, y, z, o);
          return Number.isFinite(d) ? d : sdf(x, y, z);
        }
      : (x, y, z, o) => {
          const e = 0.005,
            d = sdf(x, y, z);
          let a = sdf(x + e, y, z) - d,
            c = sdf(x, y + e, z) - d,
            f = sdf(x, y, z + e) - d;
          const l = Math.hypot(a, c, f) || 1;
          o[0] = a / l;
          o[1] = c / l;
          o[2] = f / l;
          return d;
        };
  const contactFn =
    typeof env.moverContact === 'function' ? (p, x, y, z, o) => env.moverContact(p, x, y, z, o) : partDist;
  const flowFn =
    typeof env.flow === 'function'
      ? (x, y, z, o) => env.flow(x, y, z, o)
      : (x, y, z, o) => {
          o[0] = o[1] = o[2] = 0;
        };
  const R3 = new Float64Array(3);
  const flowEvery = Math.max(1, Math.round(env.softFlowEvery ?? 2));
  function toLocal(b, x, y, z, o) {
    if (!b.free) {
      o[0] = x;
      o[1] = y;
      o[2] = z;
      return o;
    }
    const g = b.rig;
    o[0] = g[9] * x + g[12] * y + g[15] * z;
    o[1] = g[10] * x + g[13] * y + g[16] * z;
    o[2] = g[11] * x + g[14] * y + g[17] * z;
    return o;
  }
  function toWorld(b) {
    const { x, u, X, L, N, rig: g, free } = b;
    if (!free) {
      for (let d = 0; d < N; d++) x[d] = X[d] + u[d];
      return;
    }
    for (let d = 0; d < N; d += 3) {
      const a = L[d] + u[d],
        c = L[d + 1] + u[d + 1],
        e = L[d + 2] + u[d + 2];
      x[d] = g[0] + g[9] * a + g[10] * c + g[11] * e;
      x[d + 1] = g[1] + g[12] * a + g[13] * c + g[14] * e;
      x[d + 2] = g[2] + g[15] * a + g[16] * c + g[17] * e;
    }
  }
  function addSoftBody(o) {
    const b = buildBody(o, env, bodies.length, nNodes);
    initState(b);
    b.smooth0 = o.smooth ?? 0.4;
    bodies.push(b);
    nNodes += b.n;
    if (b.r) {
      b.V0 = volumeOf(b, b.X);
      const rows = [];
      let big = 0;
      for (let row = 0; row < 6; row++) {
        let e = 0;
        for (let d = 0; d < b.N; d++) {
          let v = 0;
          for (let k = 0; k < b.r; k++) v += (b.B[d * b.r + k] * b.Gd[row * b.r + k]) / b.lam[k];
          big = Math.max(big, Math.abs(v));
          e = Math.max(e, Math.abs(b.Sd[row][d]));
        }
        rows.push(e);
      }
      b.remRows = Int32Array.from([0, 1, 2, 3, 4, 5].filter((i) => rows[i] > 0.02 * big));
      const nr = b.remRows.length;
      b.Sr = new Float64Array(b.N * nr);
      for (let d = 0; d < b.N; d++) for (let j = 0; j < nr; j++) b.Sr[d * nr + j] = b.Sd[b.remRows[j]][d];
      b.rc = new Float64Array(nr);
      b.qmax = new Float64Array(b.r);
      for (let k = 0; k < b.r; k++) {
        let mxb = 1e-12;
        for (let d = 0; d < b.N; d++) mxb = Math.max(mxb, Math.abs(b.B[d * b.r + k]));
        b.qmax[k] = b.maxDef / mxb;
      }
      b.Sd = null;
      b.tau = clamp(1.5 / b.w0, 0.06, 0.4);
      b.wUp = 22;
      b.aRel = Math.max(3, 25 * b.rEq);
      b.wDown = clamp(1.3 * b.w0, 7, 13);
      b.vRel = Math.max(0.25, 3 * b.rEq);
      if (!b.compensate && !b.free) {
        const f = new Float64Array(b.N);
        for (let i = 0; i < b.n; i++) f[3 * i + 1] = b.m[i] * b.gAcc;
        setLoad(b, f);
      }
    }
    return { first: b.first, count: b.n, id: b.id, rest: Float32Array.from(b.X) };
  }
  const getB = (h) => bodies[typeof h === 'number' ? h : (h.id ?? bodies.findIndex((b) => b.first === h.first))];
  function setLoad(b, f) {
    if (!b.r) return;
    if (!f) {
      b.fl.fill(0);
      b.sload.fill(0);
      b.st[S_LOAD] = 0;
      return;
    }
    const { fm, rest } = remainder(b, f);
    b.fl.set(fm);
    b.sload.set(rest);
    b.st[S_LOAD] = 1;
  }
  let sdisp = null,
    anySmooth = false;
  function relax(D, od, S, os, base, n, nb, nw, k) {
    for (let i = 0; i < n; i++) {
      let x = 0,
        y = 0,
        z = 0;
      for (let j = 6 * i, e = j + 6; j < e; j++) {
        const q = nb[j] - base + os,
          w = k * nw[j];
        x += w * S[q];
        y += w * S[q + 1];
        z += w * S[q + 2];
      }
      const q = os + 4 * i,
        d = od + 4 * i;
      D[d] = (1 - k) * S[q] + x;
      D[d + 1] = (1 - k) * S[q + 1] + y;
      D[d + 2] = (1 - k) * S[q + 2] + z;
    }
  }
  function skinDisp() {
    if (!anySmooth) return disp;
    if (!sdisp || sdisp.length !== disp.length) sdisp = new Float32Array(disp.length);
    sdisp.set(disp);
    for (let bi = 0; bi < bodies.length; bi++) {
      const b = bodies[bi];
      if (!b.nb || !b.meshed) continue;
      const o = 4 * b.first,
        { n, nb, nw, smooth: k } = b;
      if (k <= 0.5) relax(sdisp, o, disp, o, o, n, nb, nw, k);
      else {
        relax(b.stmp, 0, disp, o, o, n, nb, nw, k);
        relax(b.stmp2, 0, b.stmp, 0, o, n, nb, nw, k);
        relax(sdisp, o, b.stmp2, 0, o, n, nb, nw, k);
      }
    }
    return sdisp;
  }
  function setSmooth(h, k) {
    const b = getB(h);
    if (!b || b.n < 8) return;
    k = Number.isFinite(k) ? clamp(k, 0, 1) : k ? 0.5 : 0;
    if (!k) {
      b.nb = null;
      b.smooth = 0;
      anySmooth = bodies.some((q) => q.nb);
      return;
    }
    b.smooth = k;
    anySmooth = true;
    if (b.nb) return;
    const { X, n } = b;
    b.nb = new Int32Array(n * 6);
    b.nw = new Float32Array(n * 6);
    b.stmp = new Float32Array(n * 4);
    b.stmp2 = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const L = [];
      for (let j = 0; j < n; j++)
        if (j !== i)
          L.push([Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]), j]);
      L.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const P = L.slice(0, 6).map(([, j]) => [
        X[3 * j] - X[3 * i],
        X[3 * j + 1] - X[3 * i + 1],
        X[3 * j + 2] - X[3 * i + 2],
      ]);
      const c = [0, 1, 2].map((a) => P.reduce((s, p) => s + p[a], 0) / 6),
        C = new Float64Array(9);
      for (const p of P)
        for (let a = 0; a < 9; a++) C[a] += ((p[(a / 3) | 0] - c[(a / 3) | 0]) * (p[a % 3] - c[a % 3])) / 6;
      const reg = 0.003 * (C[0] + C[4] + C[8]) + 1e-14;
      C[0] += reg;
      C[4] += reg;
      C[8] += reg;
      const I = inv3(C, 0),
        s = [0, 1, 2].map((a) => I[3 * a] * c[0] + I[3 * a + 1] * c[1] + I[3 * a + 2] * c[2]);
      P.forEach((p, j) => {
        b.nb[6 * i + j] = 4 * (b.first + L[j][1]);
        b.nw[6 * i + j] = (1 - ((p[0] - c[0]) * s[0] + (p[1] - c[1]) * s[1] + (p[2] - c[2]) * s[2])) / 6;
      });
    }
  }
  function bindMesh(h, positions) {
    const b = getB(h);
    const pos = Float32Array.from(Array.isArray(positions) ? positions.flat() : positions);
    if (!b || !b.n) return { first: nVerts, count: 0 };
    b.meshed = true;
    if (b.smooth === undefined) {
      b.smooth = 0;
      setSmooth(b.id, b.smooth0);
    }
    const e = embed(b, pos);
    const mesh = { b, first: nVerts, count: e.nv, pos, idx: e.idx, wt: e.wt };
    meshes.push(mesh);
    nVerts += e.nv;
    return { first: mesh.first, count: mesh.count, id: b.id };
  }
  function reconstruct(b) {
    const { r, B, N, q, base, Sr, rc, remRows, st } = b;
    for (let d = 0, o = 0; d < N; d++, o += r) {
      let v = 0;
      for (let k = 0; k < r; k++) v += B[o + k] * q[k];
      base[d] = v;
    }
    const nr = remRows.length;
    if (nr) {
      for (let j = 0; j < nr; j++) rc[j] = st[S_SAT] * st[S_REM + remRows[j]];
      for (let d = 0, o = 0; d < N; d++, o += nr) {
        let v = base[d];
        for (let j = 0; j < nr; j++) v += Sr[o + j] * rc[j];
        base[d] = v;
      }
    }
    if (st[S_LOAD]) for (let d = 0; d < N; d++) base[d] += b.sload[d];
    if (b.bend) {
      const t = b.tipN,
        m = (Math.abs(base[t]) + Math.abs(base[t + 1]) + Math.abs(base[t + 2])) / b.H;
      if (m > 0.05) warpBend(b, Math.min(1, (m - 0.05) / 0.1));
    }
    if (st[S_RES]) for (let d = 0; d < N; d++) base[d] += b.res[d];
  }
  function stepBody(b, dt) {
    const { r, q, fq, cq, st, rig: g, free } = b;
    if (!r) return;
    fq.fill(0);
    cq.fill(0);
    if (st[S_LOAD]) fq.set(b.fl);
    if (free) for (let k = 0; k < r; k++) fq[k] += b.fc[k];
    const zeta = b.mat.damping;
    const remA = 1 - Math.exp(-dt * clamp(2 * b.w0, 4, 60));
    let ax0 = 0,
      ay0 = 0,
      az0 = 0,
      cd = 0;
    const init = st[S_INIT];
    const tick = (st[S_TICK] = st[S_TICK] + 1),
      every = flowEvery;
    for (let s = 0; s < 2; s++) {
      const px = b.stP[3 * s],
        py = b.stP[3 * s + 1],
        pz = b.stP[3 * s + 2];
      const o = S_FLOW + 3 * s,
        ao = S_FA + 3 * s;
      if (!init || (tick + s + b.id) % every === 0) {
        if (free)
          flowFn(
            g[0] + g[9] * px + g[10] * py + g[11] * pz,
            g[1] + g[12] * px + g[13] * py + g[14] * pz,
            g[2] + g[15] * px + g[16] * py + g[17] * pz,
            tmp3,
          );
        else flowFn(g[0] + px, g[1] + py, g[2] + pz, tmp3);
        let ux = tmp3[0],
          uy = tmp3[1],
          uz = tmp3[2];
        if (!(ux * ux + uy * uy + uz * uz < 400)) {
          const l = Math.sqrt(ux * ux + uy * uy + uz * uz);
          const k = l > 0 && l < Infinity ? 20 / l : 0;
          if (k) {
            ux *= k;
            uy *= k;
            uz *= k;
          } else ux = uy = uz = 0;
        }
        if (init) {
          const h = dt * every;
          let fx = (ux - st[o]) / h,
            fy = (uy - st[o + 1]) / h,
            fz = (uz - st[o + 2]) / h;
          const l = Math.sqrt(fx * fx + fy * fy + fz * fz);
          if (l > 30) {
            fx *= 30 / l;
            fy *= 30 / l;
            fz *= 30 / l;
          }
          st[ao] = fx;
          st[ao + 1] = fy;
          st[ao + 2] = fz;
        }
        st[o] = ux;
        st[o + 1] = uy;
        st[o + 2] = uz;
      }
      let ux = st[o],
        uy = st[o + 1],
        uz = st[o + 2];
      const fx = st[ao],
        fy = st[ao + 1],
        fz = st[ao + 2];
      if (free) {
        const w = b.stM[s] / b.M;
        ax0 += w * fx * b.fk;
        ay0 += w * fy * b.fk;
        az0 += w * fz * b.fk;
        ux -= g[3];
        uy -= g[4];
        uz -= g[5];
      }
      const sm = Math.max(b.stM[s], 1e-12);
      toLocal(b, fx, fy, fz, tmpB);
      toLocal(b, ux, uy, uz, tmp3);
      let vx = 0,
        vy = 0,
        vz = 0;
      for (let k = 0; k < r; k++) {
        const v = q[r + k];
        vx += b.Gm[3 * s * r + k] * v;
        vy += b.Gm[(3 * s + 1) * r + k] * v;
        vz += b.Gm[(3 * s + 2) * r + k] * v;
      }
      vx /= sm;
      vy /= sm;
      vz /= sm;
      R3[0] = vx;
      R3[1] = vy;
      R3[2] = vz;
      const sp = Math.sqrt((tmp3[0] - vx) ** 2 + (tmp3[1] - vy) ** 2 + (tmp3[2] - vz) ** 2) + 0.01;
      for (let a = 0; a < 3; a++) {
        const row = 3 * s + a,
          oo = row * r,
          ds = b.dst[row],
          ua = tmp3[a],
          fa = b.fk * tmpB[a];
        if (free) cd += (ds * Math.sqrt(ux * ux + uy * uy + uz * uz + 1e-4)) / 3;
        st[S_REM + row] += remA * (sp * (ua - R3[a]) - st[S_REM + row]);
        if (ds <= 0 && fa === 0) continue;
        for (let k = 0; k < r; k++) {
          fq[k] += sp * b.Gd[oo + k] * ua + b.Gm[oo + k] * fa;
          cq[k] += sp * b.Gc[oo + k];
        }
      }
    }
    st[S_INIT] = 1;
    if (st[S_REB] > 0) st[S_REB] = Math.max(0, st[S_REB] - dt * clamp(b.w0 / 12, 0.2, 1));
    let amp = 0;
    for (let k = 0; k < r; k++) amp += (fq[k] / b.lam[k] / b.qmax[k]) ** 2;
    amp = Math.sqrt(amp);
    let stiff = 1;
    if (amp > 0.1) {
      let y = Math.min(amp, Math.pow(amp, 0.2));
      for (let it = 0; it < 5; it++) {
        const y4 = y * y * y * y;
        y -= (y * (1 + y4) - amp) / (1 + 5 * y4);
      }
      stiff = amp / y;
    }
    st[S_SAT] = 1 / stiff;
    for (let k = 0; k < r; k++) {
      const l = b.lam[k] * stiff,
        w = Math.sqrt(l);
      osc(
        q,
        k,
        r + k,
        l,
        (st[S_REB] > 0 && zeta < 1 ? zeta + (1 - zeta) * Math.min(1, st[S_REB] * 2) : zeta) * w + 0.5 * cq[k],
        fq[k],
        dt,
      );
      const lim = 1.5 * b.qmax[k];
      if (q[k] > lim) {
        q[k] = lim;
        if (q[r + k] > 0) q[r + k] = 0;
      } else if (q[k] < -lim) {
        q[k] = -lim;
        if (q[r + k] < 0) q[r + k] = 0;
      }
    }
    if (st[S_RES]) {
      const e = Math.exp(-dt / b.tau);
      let mx = 0;
      for (let d = 0; d < b.N; d++) {
        b.res[d] *= e;
        const a = Math.abs(b.res[d]);
        if (a > mx) mx = a;
      }
      if (mx < 1e-5 * b.rEq) {
        b.res.fill(0);
        st[S_RES] = 0;
      }
    }
    if (free) {
      ay0 += b.gAcc;
      const Ux = 0.5 * (st[0] + st[3]),
        Uy = 0.5 * (st[1] + st[4]),
        Uz = 0.5 * (st[2] + st[5]);
      const kk = (dt * cd) / b.M;
      g[3] = Ux + (g[3] + dt * ax0 - Ux) / (1 + kk);
      g[4] = Uy + (g[4] + dt * ay0 - Uy) / (1 + kk);
      g[5] = Uz + (g[5] + dt * az0 - Uz) / (1 + kk);
      const wdmp = 1 / (1 + 2 * kk + dt * 0.2);
      g[6] *= wdmp;
      g[7] *= wdmp;
      g[8] *= wdmp;
      g[0] += g[3] * dt;
      g[1] += g[4] * dt;
      g[2] += g[5] * dt;
      rotate(g, g[6] * dt, g[7] * dt, g[8] * dt);
    }
    reconstruct(b);
    b.u.set(b.base);
    toWorld(b);
    if (b.collide) collide(b, dt);
    else if (st[S_HELD]) release(b, dt);
    b.dirty = true;
  }
  function pursue(b, target, wUp, wDown, vmax, dt) {
    const amax = b.aRel * dt;
    const { held, hv, n } = b;
    let mx = 0;
    const eU = Math.exp(-wUp * dt),
      eD = Math.exp(-wDown * dt);
    for (let i = 0; i < n; i++) {
      const o = 3 * i;
      const t0 = target ? target[o] : 0,
        t1 = target ? target[o + 1] : 0,
        t2 = target ? target[o + 2] : 0;
      const h0 = held[o],
        h1 = held[o + 1],
        h2 = held[o + 2];
      const load = t0 * t0 + t1 * t1 + t2 * t2 > h0 * h0 + h1 * h1 + h2 * h2;
      const w = load ? wUp : wDown,
        e = load ? eU : eD,
        lim = load ? vmax : vmax * 0.5;
      for (let a = 0; a < 3; a++) {
        const d = o + a,
          tg = a === 0 ? t0 : a === 1 ? t1 : t2;
        let x0 = held[d] - tg,
          v0 = hv[d];
        const xmax = (lim * Math.E) / w;
        const xc = x0 > xmax ? xmax : x0 < -xmax ? -xmax : x0;
        const c = v0 + w * xc;
        let nx = (xc + c * dt) * e + (x0 - xc),
          v1 = (v0 - w * c * dt) * e;
        const am = load ? 2.5 * amax : amax;
        if (v1 - v0 > am || v0 - v1 > am) {
          v1 = v0 + (v1 > v0 ? am : -am);
          nx = x0 + 0.5 * (v0 + v1) * dt;
        }
        hv[d] = v1;
        held[d] = tg + nx;
        const m = held[d] < 0 ? -held[d] : held[d];
        if (m > mx) mx = m;
      }
    }
    return mx;
  }
  function handover(b) {
    const { r, B, N, m, q, held, hv, fq, cq } = b,
      K = Math.min(r, 4),
      share = 0.35;
    for (let k = 0; k < K; k++) {
      fq[k] = 0;
      cq[k] = 0;
    }
    for (let i = 0; i < b.n; i++)
      for (let a = 0; a < 3; a++) {
        const d = 3 * i + a,
          w = m[i] * share,
          o = d * r;
        for (let k = 0; k < K; k++) {
          fq[k] += B[o + k] * w * held[d];
          cq[k] += B[o + k] * w * hv[d];
        }
      }
    for (let k = 0; k < K; k++) {
      q[k] += fq[k];
      q[r + k] += cq[k];
    }
    for (let d = 0; d < N; d++) {
      let v = 0,
        dv = 0;
      const o = d * r;
      for (let k = 0; k < K; k++) {
        v += B[o + k] * fq[k];
        dv += B[o + k] * cq[k];
      }
      held[d] -= v;
      hv[d] -= dv;
    }
    reconstruct(b);
  }
  function release(b, dt) {
    b.fricOn.fill(0);
    if (b.st[S_HELD] === 1) {
      handover(b);
      b.st[S_HELD] = 2;
      b.st[S_REB] = 1;
    }
    const mx = pursue(b, null, b.wUp, b.wDown, b.vRel, dt);
    if (mx < 1e-5 * b.rEq) {
      b.held.fill(0);
      b.hv.fill(0);
      b.fric.fill(0);
      b.st[S_HELD] = 0;
    }
    for (let d = 0; d < b.N; d++) b.u[d] = b.base[d] + b.held[d];
    toWorld(b);
  }
  function staticNear(b) {
    if (!hasSdf) return false;
    const { st, rig: g } = b;
    const moved = Math.abs(g[0] - st[S_CP]) + Math.abs(g[1] - st[S_CP + 1]) + Math.abs(g[2] - st[S_CP + 2]);
    if (!b.free) return st[S_CLEAR] < b.bound + b.maxDef;
    if (moved > 0.5 * Math.max(0, st[S_CLEAR] - b.bound) || st[S_CLEAR + 7] === 0) {
      st[S_CLEAR] = sdf(g[0], g[1], g[2]);
      st[S_CP] = g[0];
      st[S_CP + 1] = g[1];
      st[S_CP + 2] = g[2];
      st[S_CLEAR + 7] = 1;
      return st[S_CLEAR] < b.bound * 1.3;
    }
    return st[S_CLEAR] - moved < b.bound * 1.3 || (moved > 0.2 * b.bound && refreshClear(b));
  }
  function refreshClear(b) {
    b.st[S_CLEAR + 7] = 0;
    return staticNear(b);
  }
  function exitDist(p, px, py, pz, ex, ey, ez, pen, pr) {
    let t = pen,
      dd = -pen;
    for (let it = 0; it < 10 && dd < 0; it++) {
      dd = contactFn(p, px + ex * t, py + ey * t, pz + ez * t, R3);
      if (dd < 0) t += Math.max(-dd, 0.2 * pr);
    }
    return dd >= 0 ? Math.max(0, t - dd) : -1;
  }
  const lightness = (b, p) => clamp((partVolume(p) * water) / (1.2 * b.bodyMass), 0.12, 1);
  function gather(b, withStatic, first) {
    const { x, n, fixed } = b;
    let c = 0;
    const mv = movers();
    for (let i = 0; i < n; i++) {
      if (fixed[i]) continue;
      const o = 3 * i,
        px = x[o],
        py = x[o + 1],
        pz = x[o + 2];
      let depth = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        who = -1,
        share = 1;
      if (
        withStatic &&
        (b.cfree[i] < 0 || b.u[o] * b.u[o] + b.u[o + 1] * b.u[o + 1] + b.u[o + 2] * b.u[o + 2] > b.cfree[i])
      ) {
        const d = sdf(px, py, pz) - b.gstat[i];
        if (d < 0) {
          sdfN(px, py, pz, tmp3);
          depth = -d;
          nx = tmp3[0];
          ny = tmp3[1];
          nz = tmp3[2];
          who = -2;
        }
      }
      let inside = false;
      for (let j = 0; j < near.length; j++) {
        const mi = near[j],
          p = mv[mi];
        const rr = partBound(p);
        const dx = px - p.c[0],
          dy = py - p.c[1],
          dz = pz - p.c[2];
        if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
        const d = contactFn(p, px, py, pz, tmpB);
        if (d >= 0) continue;
        inside = true;
        if (b.slip[i] > 0) continue;
        let pen = -d,
          ax = tmpB[0],
          ay = tmpB[1],
          az = tmpB[2],
          sh = 1;
        if (!b.free) {
          const pr = partRadius(p),
            pv = p.v || ZERO;
          sh = lightness(b, p);
          const sp = Math.sqrt(pv[0] * pv[0] + pv[1] * pv[1] + pv[2] * pv[2]);
          const light = 1 - sh;
          if (sp > 0.005) {
            const vx = pv[0] / sp,
              vy = pv[1] / sp,
              vz = pv[2] / sp,
              g1 = Math.min(1, sp / 0.08);
            const sx = b.sn[o],
              sy = b.sn[o + 1],
              sz = b.sn[o + 2],
              vn = vx * sx + vy * sy + vz * sz;
            const graze = g1 * clamp(1 - 1.5 * Math.abs(vn), 0, 1);
            const inward = (0.3 * graze * light + 0.5 * light) * g1;
            let qx0 = -inward * sx,
              qy0 = -inward * sy,
              qz0 = -inward * sz;
            const a0 = qx0 * vx + qy0 * vy + qz0 * vz;
            qx0 -= a0 * vx;
            qy0 -= a0 * vy;
            qz0 -= a0 * vz;
            let ex = ax + qx0,
              ey = ay + qy0,
              ez = az + qz0;
            const al = ex * vx + ey * vy + ez * vz;
            const cut = al < 0 ? g1 : Math.min(0.9, 1.6 * light * (0.5 + 0.5 * graze) * g1);
            ex -= cut * al * vx;
            ey -= cut * al * vy;
            ez -= cut * al * vz;
            let el = Math.sqrt(ex * ex + ey * ey + ez * ez);
            if (el < 0.35) {
              let qx = -sx + 0.5 * ax,
                qy = -sy + 0.5 * ay,
                qz = -sz + 0.5 * az;
              const a2 = qx * vx + qy * vy + qz * vz;
              qx -= a2 * vx;
              qy -= a2 * vy;
              qz -= a2 * vz;
              const ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
              if (ql > 0.1) {
                ex += (0.5 * qx) / ql;
                ey += (0.5 * qy) / ql;
                ez += (0.5 * qz) / ql;
              } else {
                ex += ax;
                ey += ay;
                ez += az;
              }
              el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
            }
            ex /= el;
            ey /= el;
            ez /= el;
            if (b.dirOn[i]) {
              const k = Math.exp(-curDt / 0.08);
              ex += k * (b.dir[o] - ex);
              ey += k * (b.dir[o + 1] - ey);
              ez += k * (b.dir[o + 2] - ez);
              el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
              ex /= el;
              ey /= el;
              ez /= el;
            }
            const cs = ex * ax + ey * ay + ez * az;
            if (cs < 0.999 && cs > -0.2) {
              const t = cs > 0.9 && pen < 0.3 * pr ? pen / cs : exitDist(p, px, py, pz, ex, ey, ez, pen, pr);
              if (t >= 0) {
                const over = t / (pen + 0.25 * pr);
                pen = Math.min(t, 2 * pen + 0.25 * pr) * clamp(2.5 - over, 0, 1);
                ax = ex;
                ay = ey;
                az = ez;
              } else pen = 0;
            }
            const along = ax * vx + ay * vy + az * vz;
            if (along < 0) pen *= clamp(1 + 1.5 * along * g1, 0, 1);
            sh *= 1 - (sh < 1 ? Math.min(1, 0.5 * graze * (0.4 + light)) : 0);
          } else if (pen > 0.4 * pr && b.dirOn[i] && b.dir[o] * ax + b.dir[o + 1] * ay + b.dir[o + 2] * az < 0.5) {
            const t = exitDist(p, px, py, pz, b.dir[o], b.dir[o + 1], b.dir[o + 2], pen, pr);
            if (t >= 0) {
              pen = t;
              ax = b.dir[o];
              ay = b.dir[o + 1];
              az = b.dir[o + 2];
            }
          }
          const lim = b.lim[i] * (0.5 + 0.5 * sh);
          const tx = b.u[o] + ax * pen,
            ty = b.u[o + 1] + ay * pen,
            tz = b.u[o + 2] + az * pen;
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
          if (tl > 1.5 * lim + 0.3 * b.spacing) {
            b.slip[i] = 0.3;
            continue;
          }
          if (tl > lim) pen *= Math.max(0, 1 - (tl - lim) / (pen + 1e-9));
          if (!(pen > 0)) continue;
        }
        if (pen > depth) {
          depth = pen;
          nx = ax;
          ny = ay;
          nz = az;
          who = mi;
          share = sh;
        }
      }
      if (first && b.slip[i] > 0 && !inside) b.slip[i] = Math.max(0, b.slip[i] - curDt);
      if (depth > 0) {
        b.cn[c] = i;
        b.cD[c] = depth;
        b.cM[c] = who;
        b.cS[c] = share;
        toLocal(b, nx, ny, nz, R3);
        b.cN[3 * c] = R3[0];
        b.cN[3 * c + 1] = R3[1];
        b.cN[3 * c + 2] = R3[2];
        const v = who >= 0 && mv[who].v ? mv[who].v : ZERO;
        b.cV[3 * c] = v[0];
        b.cV[3 * c + 1] = v[1];
        b.cV[3 * c + 2] = v[2];
        c++;
      }
    }
    return c;
  }
  function collide(b, dt) {
    const { st, N, u, x, held, tmp, cn, cN, cD, cS, fd, inv, dof, free } = b;
    curDt = dt;
    b.touch.fill(0);
    const mv = movers(),
      g = b.rig,
      reach = b.bound + b.maxDef * 0.6;
    near.length = 0;
    for (let i = 0; i < mv.length; i++) {
      const p = mv[i];
      if (!p || !canTouch(p)) continue;
      const rr = reach + partBound(p),
        dx = p.c[0] - g[0],
        dy = p.c[1] - g[1],
        dz = p.c[2] - g[2];
      if (dx * dx + dy * dy + dz * dz < rr * rr) near.push(i);
    }
    const ws = staticNear(b);
    if (!ws && near.length === 0) {
      if (!free) {
        b.slip.fill(0);
        b.dirOn.fill(0);
      }
      if (st[S_HELD]) release(b, dt);
      if (free) b.fc.fill(0);
      return;
    }
    let c = gather(b, ws, true);
    if (free) {
      collideFree(b, c, ws, dt);
      return;
    }
    if (c === 0) {
      if (st[S_HELD]) {
        b.dirOn.fill(0);
        release(b, dt);
      }
      return;
    }
    let share = 0,
      wsum = 0,
      rad = 0,
      vs = 0;
    for (let j = 0; j < c; j++) {
      share += cS[j] * cD[j];
      wsum += cD[j];
      const mi = b.cM[j];
      rad += (mi >= 0 ? partRadius(mv[mi]) : b.rEq) * cD[j];
      vs = Math.max(vs, Math.sqrt(b.cV[3 * j] ** 2 + b.cV[3 * j + 1] ** 2 + b.cV[3 * j + 2] ** 2));
    }
    share /= wsum;
    rad /= wsum;
    for (let j = 0; j < c; j++) {
      const i = cn[j],
        o = 3 * i;
      if (st[S_HELD] === 1 && b.fricOn[i]) {
        for (let a = 0; a < 3; a++) b.fric[o + a] = b.tgt[o + a] + b.cV[3 * j + a] * dt;
      } else {
        b.fric[o] = b.fric[o + 1] = b.fric[o + 2] = 0;
      }
    }
    solveContacts(b, c, tmp);
    fd.fill(0);
    let anyF = false;
    const muF = b.mat.friction * (share < 1 ? share * share : 1),
      fr = b.frd;
    for (let j = 0; j < c; j++) {
      const i = cn[j],
        o = 3 * i,
        q3 = 3 * j;
      fr[q3] = fr[q3 + 1] = fr[q3 + 2] = 0;
      if (st[S_HELD] !== 1 || !b.fricOn[i] || muF <= 1e-3) continue;
      const nx = cN[q3],
        ny = cN[q3 + 1],
        nz = cN[q3 + 2];
      let tx = b.fric[o] - tmp[o],
        ty = b.fric[o + 1] - tmp[o + 1],
        tz = b.fric[o + 2] - tmp[o + 2];
      const dn = tx * nx + ty * ny + tz * nz;
      tx -= dn * nx;
      ty -= dn * ny;
      tz -= dn * nz;
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tl < 1e-7) continue;
      const sc = Math.min(1, (muF * cD[j]) / tl),
        kf = sc / b.gdiag[inv[i]];
      fr[q3] = tx * sc;
      fr[q3 + 1] = ty * sc;
      fr[q3 + 2] = tz * sc;
      const d0 = inv[i];
      fd[d0] = tx * kf;
      fd[d0 + 1] = ty * kf;
      fd[d0 + 2] = tz * kf;
      anyF = true;
    }
    if (anyF) {
      solve(b.F, fd);
      let num = 0,
        den = 0;
      for (let j = 0; j < c; j++) {
        const d0 = inv[cn[j]],
          q3 = 3 * j,
          dn = fd[d0] * cN[q3] + fd[d0 + 1] * cN[q3 + 1] + fd[d0 + 2] * cN[q3 + 2];
        for (let a = 0; a < 3; a++) {
          const w = fd[d0 + a] - dn * cN[q3 + a];
          num += w * fr[q3 + a];
          den += w * w;
        }
      }
      if (den > 1e-30 && num > 0) {
        const al = num / den;
        for (let d = 0; d < b.D; d++) tmp[dof[d]] += al * fd[d];
      }
    }
    if (share < 0.999) {
      tr.fill(0);
      for (let j = 0; j < c; j++) for (let q = 0; q < 3; q++) tr[q] += b.cV[3 * j + q] * cD[j];
      {
        const l = Math.sqrt(tr[0] ** 2 + tr[1] ** 2 + tr[2] ** 2) || 1,
          gg = Math.min(1, l / wsum / 0.08) / l;
        tr[0] *= gg;
        tr[1] *= gg;
        tr[2] *= gg;
      }
      const Rc = clamp(1.2 * rad, 1.3 * b.spacing, Math.max(1.3 * b.spacing, 1.2 * b.rEq)),
        step = Math.ceil(c / 12);
      for (let j = 0; j < c; j++) b.mark[cn[j]] = 1;
      for (let i = 0; i < b.n; i++) {
        if (b.fixed[i]) continue;
        const o = 3 * i;
        let dm = b.mark[i] ? 0 : Infinity;
        for (let j = 0; j < c; j += step) {
          const q = 3 * cn[j];
          const d2 = (b.L[o] - b.L[q]) ** 2 + (b.L[o + 1] - b.L[q + 1]) ** 2 + (b.L[o + 2] - b.L[q + 2]) ** 2;
          if (d2 < dm) dm = d2;
        }
        const far = share * share,
          k = far + (1 - far) * Math.exp(-dm / (Rc * Rc));
        tmp[o] *= k;
        tmp[o + 1] *= k;
        tmp[o + 2] *= k;
        const al = (tmp[o] * tr[0] + tmp[o + 1] * tr[1] + tmp[o + 2] * tr[2]) * (1 - far) * 0.8;
        tmp[o] -= al * tr[0];
        tmp[o + 1] -= al * tr[1];
        tmp[o + 2] -= al * tr[2];
      }
    }
    const fill = b.fill;
    fill.fill(0);
    for (let j = 0; j < c; j++) {
      const o = 3 * cn[j],
        gap = Math.min(
          cD[j] - (tmp[o] * cN[3 * j] + tmp[o + 1] * cN[3 * j + 1] + tmp[o + 2] * cN[3 * j + 2]),
          0.5 * b.rEq,
        );
      if (gap > 0) {
        for (let a = 0; a < 3; a++) fill[o + a] = gap * cN[3 * j + a];
      }
    }
    for (let j = 0; j < c; j++) b.mark[cn[j]] = 1;
    spread(b, fill);
    for (let j = 0; j < c; j++) b.mark[cn[j]] = 0;
    for (let d = 0; d < N; d++) tmp[d] += fill[d];
    limitHeld(b);
    restoreVolume(b, c, share < 0.999 ? share : 1);
    b.fricOn.fill(0);
    b.dirOn.fill(0);
    b.tgt.set(tmp);
    for (let j = 0; j < c; j++) {
      const i = cn[j],
        o = 3 * i;
      b.fricOn[i] = 1;
      b.touch[i] = cD[j];
      if (b.cM[j] >= 0) {
        b.dirOn[i] = 1;
        b.dir[o] = cN[3 * j];
        b.dir[o + 1] = cN[3 * j + 1];
        b.dir[o + 2] = cN[3 * j + 2];
      }
    }
    st[S_VMAX] = Math.max(vs, st[S_VMAX] * Math.exp(-dt / 0.3));
    pursue(b, tmp, b.wUp, b.wDown, Math.max(b.vRel, 1.6 * Math.min(st[S_VMAX], 3)), dt);
    for (let d = 0; d < N; d++) {
      u[d] = b.base[d] + held[d];
      x[d] = b.X[d] + u[d];
    }
    st[S_HELD] = 1;
    st[S_REB] = 1;
  }
  function spread(b, f) {
    const { edges, n, mark, fixed, acc, deg } = b,
      E = edges.length >> 1;
    for (let it = 0; it < 3; it++) {
      acc.fill(0);
      for (let e = 0; e < E; e++) {
        const i = 3 * edges[2 * e],
          j = 3 * edges[2 * e + 1];
        for (let a = 0; a < 3; a++) {
          acc[i + a] += f[j + a];
          acc[j + a] += f[i + a];
        }
      }
      for (let i = 0; i < n; i++)
        if (!mark[i] && !fixed[i] && deg[i] > 0)
          for (let a = 0; a < 3; a++) f[3 * i + a] = (1.6 * acc[3 * i + a]) / (deg[i] + 1);
    }
  }
  function solveContacts(b, c, out) {
    const { cn, cN, cD, cF, cG, wd, inv, dof, gdiag, F, D } = b;
    out.fill(0);
    for (let j = 0; j < c; j++) cF[j] = 0;
    let alphaLast = 0;
    for (let pass = 0; pass < 3; pass++) {
      wd.fill(0);
      let worst = 0,
        deepest = 0;
      for (let j = 0; j < c; j++) {
        const i = cn[j],
          o = 3 * i,
          d0 = inv[i];
        const gap = cD[j] - (out[o] * cN[3 * j] + out[o + 1] * cN[3 * j + 1] + out[o + 2] * cN[3 * j + 2]);
        if (Math.abs(gap) > worst) worst = Math.abs(gap);
        if (cD[j] > deepest) deepest = cD[j];
        let df = gap / gdiag[d0];
        if (alphaLast > 0 && df < 0) df = Math.max(df, -cF[j] / alphaLast);
        cG[j] = df;
        wd[d0] = df * cN[3 * j];
        wd[d0 + 1] = df * cN[3 * j + 1];
        wd[d0 + 2] = df * cN[3 * j + 2];
      }
      if (pass > 0 && worst < 0.08 * deepest + 1e-4) break;
      solve(F, wd);
      if (b.free) b.strip(wd);
      let num = 0,
        den = 0;
      for (let j = 0; j < c; j++) {
        const i = cn[j],
          o = 3 * i,
          d0 = inv[i],
          nx = cN[3 * j],
          ny = cN[3 * j + 1],
          nz = cN[3 * j + 2];
        const w = wd[d0] * nx + wd[d0 + 1] * ny + wd[d0 + 2] * nz;
        num += w * (cD[j] - (out[o] * nx + out[o + 1] * ny + out[o + 2] * nz));
        den += w * w;
      }
      if (den < 1e-30 || num <= 0) break;
      let al = Math.min(num / den, 2);
      for (let j = 0; j < c; j++) {
        const i = cn[j],
          o = 3 * i,
          d0 = inv[i],
          nx = cN[3 * j],
          ny = cN[3 * j + 1],
          nz = cN[3 * j + 2];
        const w = wd[d0] * nx + wd[d0 + 1] * ny + wd[d0 + 2] * nz;
        if (w > 0 && !b.free) {
          const room = 1.25 * cD[j] + 1e-4 - (out[o] * nx + out[o + 1] * ny + out[o + 2] * nz);
          if (al * w > room) al = Math.max(0, room / w);
        }
      }
      if (al <= 0) break;
      if (pass === 0) alphaLast = al;
      for (let j = 0; j < c; j++) cF[j] = Math.max(0, cF[j] + al * cG[j]);
      for (let d = 0; d < D; d++) out[dof[d]] += al * wd[d];
    }
  }
  function limitHeld(b) {
    const { tmp, base, lim, n } = b;
    let worst = 1;
    for (let i = 0; i < n; i++) {
      if (b.fixed[i]) continue;
      const o = 3 * i,
        l =
          Math.sqrt((base[o] + tmp[o]) ** 2 + (base[o + 1] + tmp[o + 1]) ** 2 + (base[o + 2] + tmp[o + 2]) ** 2) /
          (1.15 * lim[i]);
      if (l > worst) worst = l;
    }
    if (worst > 1) for (let d = 0; d < b.N; d++) tmp[d] /= worst;
  }
  function restoreVolume(b, c, share = 1) {
    const { vg, tmp, n, allow, N } = b;
    const keep = clamp((b.mat.poisson - 0.2) / 0.27, 0.3, 1) * 0.95 * share;
    let dv = 0;
    for (let d = 0; d < N; d++) dv += vg[d] * tmp[d];
    for (let j = 0; j < c; j++) b.mark[b.cn[j]] = 1;
    for (let j = 0; j < c; j++) {
      const o = 3 * b.cn[j];
      const gap = b.cD[j] - (tmp[o] * b.cN[3 * j] + tmp[o + 1] * b.cN[3 * j + 1] + tmp[o + 2] * b.cN[3 * j + 2]);
      if (gap > 0) dv += gap * (vg[o] * b.cN[3 * j] + vg[o + 1] * b.cN[3 * j + 1] + vg[o + 2] * b.cN[3 * j + 2]);
    }
    if (dv < -1e-6 * b.V) {
      let den = 0;
      for (let i = 0; i < n; i++)
        if (!b.mark[i]) den += allow[i] * (vg[3 * i] ** 2 + vg[3 * i + 1] ** 2 + vg[3 * i + 2] ** 2);
      if (den > 1e-3 * b.vgs) {
        const s = (-keep * Math.max(dv, -0.5 * b.V)) / den;
        for (let i = 0; i < n; i++)
          if (!b.mark[i] && allow[i] > 0) for (let a = 0; a < 3; a++) tmp[3 * i + a] += s * allow[i] * vg[3 * i + a];
      }
    }
    for (let j = 0; j < c; j++) b.mark[b.cn[j]] = 0;
  }
  function collideFree(b, c, ws, dt) {
    const { st, N, u, x, tmp, cn, cN, cD, rig: g } = b;
    const blend = 1 - Math.exp(-dt / 0.05);
    if (c === 0) {
      for (let k = 0; k < b.r; k++) b.fc[k] *= 1 - blend;
      return;
    }
    let nx = 0,
      ny = 0,
      nz = 0,
      px = 0,
      py = 0,
      pz = 0,
      vx = 0,
      vy = 0,
      vz = 0,
      wsum = 0,
      dmax = 0;
    for (let j = 0; j < c; j++) {
      const o = 3 * cn[j],
        lx = cN[3 * j],
        ly = cN[3 * j + 1],
        lz = cN[3 * j + 2],
        w = cD[j] + 1e-6;
      nx += w * (g[9] * lx + g[10] * ly + g[11] * lz);
      ny += w * (g[12] * lx + g[13] * ly + g[14] * lz);
      nz += w * (g[15] * lx + g[16] * ly + g[17] * lz);
      px += w * (x[o] - g[0]);
      py += w * (x[o + 1] - g[1]);
      pz += w * (x[o + 2] - g[2]);
      vx += w * b.cV[3 * j];
      vy += w * b.cV[3 * j + 1];
      vz += w * b.cV[3 * j + 2];
      wsum += w;
      if (cD[j] > dmax) dmax = cD[j];
    }
    px /= wsum;
    py /= wsum;
    pz /= wsum;
    vx /= wsum;
    vy /= wsum;
    vz /= wsum;
    let nl = Math.hypot(nx, ny, nz);
    const squeeze = nl / wsum < 0.3;
    if (nl < 1e-9) {
      nx = 0;
      ny = 1;
      nz = 0;
    } else {
      nx /= nl;
      ny /= nl;
      nz /= nl;
    }
    let rx = g[3] + g[7] * pz - g[8] * py - vx,
      ry = g[4] + g[8] * px - g[6] * pz - vy,
      rz = g[5] + g[6] * py - g[7] * px - vz;
    const vn = rx * nx + ry * ny + rz * nz;
    let J = 0,
      tx = 0,
      ty = 0,
      tz = 0;
    if (vn < 0) {
      const cx = py * nz - pz * ny,
        cy = pz * nx - px * nz,
        cz = px * ny - py * nx;
      const kinv = 1 / b.M + (cx * cx + cy * cy + cz * cz) / b.Iavg;
      J = -vn / kinv;
      g[3] += (J * nx) / b.M;
      g[4] += (J * ny) / b.M;
      g[5] += (J * nz) / b.M;
      g[6] += (J * cx) / b.Iavg;
      g[7] += (J * cy) / b.Iavg;
      g[8] += (J * cz) / b.Iavg;
      rx -= vn * nx;
      ry -= vn * ny;
      rz -= vn * nz;
      const vt = Math.hypot(rx, ry, rz);
      if (vt > 1e-9) {
        const ex = rx / vt,
          ey = ry / vt,
          ez = rz / vt;
        const qx = py * ez - pz * ey,
          qy = pz * ex - px * ez,
          qz = px * ey - py * ex;
        const Jt = Math.min(vt / (1 / b.M + (qx * qx + qy * qy + qz * qz) / b.Iavg), b.mat.friction * J);
        tx = -Jt * ex;
        ty = -Jt * ey;
        tz = -Jt * ez;
        g[3] += tx / b.M;
        g[4] += ty / b.M;
        g[5] += tz / b.M;
        g[6] -= (Jt * qx) / b.Iavg;
        g[7] -= (Jt * qy) / b.Iavg;
        g[8] -= (Jt * qz) / b.Iavg;
      }
    }
    toLocal(b, tx, ty, tz, R3);
    const { r, B } = b,
      scale = squeeze ? 0 : 1 / Math.max(wsum, 1e-12);
    b.fq.fill(0);
    for (let j = 0; j < c; j++) {
      const i = cn[j],
        o = 3 * i,
        w = (cD[j] + 1e-6) * scale * Math.max(nl / wsum, 0.3);
      for (let a = 0; a < 3; a++) {
        const f = (J * cN[3 * j + a] + R3[a]) * w;
        if (f !== 0) for (let k = 0; k < r; k++) b.fq[k] += B[(o + a) * r + k] * f;
      }
    }
    for (let k = 0; k < r; k++) b.fc[k] += blend * (b.fq[k] / dt - b.fc[k]);
    toWorld(b);
    c = gather(b, ws, false);
    dmax = 0;
    for (let j = 0; j < c; j++) dmax = Math.max(dmax, cD[j]);
    let used = 0;
    toLocal(b, nx, ny, nz, R3);
    for (let j = 0; j < c; j++) {
      const o = 3 * cn[j];
      used = Math.max(used, b.res[o] * R3[0] + b.res[o + 1] * R3[1] + b.res[o + 2] * R3[2]);
    }
    const soft = Math.min(dmax, Math.max(0.03 * b.rEq, 0.15 * b.rEq - used));
    const push = squeeze ? 0 : dmax - soft;
    g[0] += nx * push;
    g[1] += ny * push;
    g[2] += nz * push;
    toWorld(b);
    c = gather(b, ws, false);
    if (c) {
      solveContacts(b, c, tmp);
      for (let d = 0; d < N; d++) tmp[d] = clamp(tmp[d], -0.3 * b.rEq, 0.3 * b.rEq);
      restoreVolume(b, c);
      const cap = (squeeze ? 0.5 : 0.25) * b.rEq;
      for (let d = 0; d < N; d++) {
        u[d] += tmp[d];
        b.res[d] = clamp(b.res[d] + tmp[d], -cap, cap);
      }
      st[S_RES] = 1;
      toWorld(b);
      c = gather(b, ws, false);
      for (let j = 0; j < c; j++) {
        const i = cn[j],
          o = 3 * i,
          dd = Math.min(cD[j], 0.5 * b.rEq);
        for (let a = 0; a < 3; a++) u[o + a] += cN[3 * j + a] * dd;
        b.touch[i] = dd;
      }
      toWorld(b);
    }
  }
  function compress(b) {
    const { u, L, edges, elen, comp, n, deg, touch } = b;
    comp.fill(0);
    let any = false;
    for (let d = 0; d < b.N; d += 7)
      if (u[d] > 1e-6 || u[d] < -1e-6) {
        any = true;
        break;
      }
    if (!any) return;
    const E = edges.length >> 1;
    for (let e = 0; e < E; e++) {
      const i = edges[2 * e],
        j = edges[2 * e + 1],
        a = 3 * i,
        c = 3 * j;
      const dx = L[a] - L[c] + u[a] - u[c],
        dy = L[a + 1] - L[c + 1] + u[a + 1] - u[c + 1],
        dz = L[a + 2] - L[c + 2] + u[a + 2] - u[c + 2];
      const s = 1 - Math.sqrt(dx * dx + dy * dy + dz * dz) * elen[e];
      if (s > 0) {
        comp[i] += s;
        comp[j] += s;
      }
    }
    const k = 2.5 / SOFT_COMP;
    for (let i = 0; i < n; i++)
      if (deg[i] > 0)
        comp[i] = Math.min(
          1,
          Math.max((k * comp[i]) / deg[i], touch[i] > 0 ? Math.min(1, touch[i] / (SOFT_COMP * b.rEq)) * 0.8 : 0),
        );
  }
  const SL = 16;
  function addSkin(o) {
    const msrc = o.material && typeof o.material === 'object' ? o.material : { preset: o.material || 'flesh' };
    const mat = material(msrc, water);
    const host = o.mover;
    const s = {
      id: skins.length,
      host,
      part: o.part ?? 0,
      E: Number.isFinite(msrc.youngs) ? mat.youngs : 20000,
      nu: mat.poisson,
      zeta: Number.isFinite(msrc.damping) ? Math.max(mat.damping, 0.7) : 1,
      reach: o.reach ?? 0.03,
      radius: o.radius,
      gain: o.gain ?? 1,
      reaction: o.reaction ?? 1,
      indenter: o.indenterRadius ?? msrc.indenterRadius,
      push: o.push,
      mass: o.mass,
      thick: o.thickness,
      contacts: (o.contacts || []).map((c) => ({
        t: c.t ?? 0,
        local: Array.from(c.local || [0, 0, 0]),
        force: c.force ?? 0.2,
        dur: c.duration ?? c.dur ?? 0.3,
        R: c.indenterRadius,
        rad: c.radius,
        dir: c.dir || (c.normal && [-c.normal[0], -c.normal[1], -c.normal[2]]),
      })),
      sl: new Float64Array(4 * SL),
      re: new Float64Array(12),
      pi: -1,
      others: [],
      hostMass: 150,
      size: 1,
      maxDepth: 0.02,
    };
    s.Es = s.E / (1 - s.nu * s.nu);
    s.freq = o.frequency ?? msrc.frequency;
    for (let k = 0; k < 4; k++) s.sl[k * SL + 14] = 1e6 - k;
    skins.push(s);
    return s.id;
  }
  const sameMover = (p, h) =>
    p.mover === h ||
    (h && typeof h === 'object' && (p.mover === h.id || p.mover === h.index)) ||
    (p.mover && typeof p.mover === 'object' && p.mover.id === h);
  function resolveSkin(s) {
    const mv = movers();
    let k = 0,
      vol = 0;
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    s.pi = -1;
    for (let i = 0; i < mv.length; i++) {
      const p = mv[i];
      if (!p) continue;
      let mine = sameMover(p, s.host);
      if (s.part && typeof s.part === 'object' && (p === s.part || p.user === s.part)) {
        s.pi = i;
        s.host = p.mover;
        mine = true;
      }
      if (!mine) continue;
      if (typeof s.part === 'number' && (p.part ?? k) === s.part) s.pi = i;
      k++;
      vol += partVolume(p);
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], p.c[a] - partBound(p) * 0.7);
        hi[a] = Math.max(hi[a], p.c[a] + partBound(p) * 0.7);
      }
    }
    s.hp = s.pi >= 0 ? mv[s.pi] : null;
    s.ncnt = mv.length;
    const map = new Map();
    s.others = [];
    mv.forEach((p, i) => {
      if (!p || sameMover(p, s.host) || !canTouch(p)) return;
      let gq = map.get(p.mover ?? -1 - i);
      if (!gq) {
        gq = { key: s.others.length, parts: [], vol: 0, mass: null };
        map.set(p.mover ?? -1 - i, gq);
        s.others.push(gq);
      }
      gq.parts.push(i);
      gq.vol += partVolume(p);
      if (p.user && p.user.mass) gq.mass = (gq.mass || 0) + p.user.mass;
    });
    for (const gq of s.others) gq.mass = gq.mass || gq.vol * water;
    if (s.hp) {
      s.size = Math.max(0.05, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / Math.SQRT2);
      s.hostMass = s.mass || vol * water;
      const th = s.thick || 2 * partRadius(s.hp);
      s.maxDepth = Math.max(0.002, 0.4 * th);
    }
    const cs = Math.sqrt(s.E / (2 * (1 + s.nu)) / (water * 1.05));
    const trec = clamp(0.4 * Math.pow(2.5 / cs, 0.15), 0.3, 0.5);
    s.w = s.freq ? 2 * Math.PI * s.freq : (s.zeta >= 1 ? 4.7 * s.zeta : 3 / s.zeta) / trec;
    s.rw = 2 * Math.PI * clamp(1.4 / Math.sqrt(Math.max(s.size, 0.1)), 0.6, 2.5);
  }
  function findSlot(s, owner) {
    const sl = s.sl;
    for (let k = 0; k < 4; k++) if (sl[k * SL + 9] && sl[k * SL + 10] === owner) return k;
    let best = -1,
      bd = -1;
    for (let k = 0; k < 4; k++)
      if (!sl[k * SL + 9]) {
        const idle = sl[k * SL + 14];
        if (idle >= 0.12 && idle > bd) {
          bd = idle;
          best = k;
        }
      }
    return best;
  }
  const dentRadius = (s, R, depth, rad) =>
    rad ?? s.radius ?? clamp(4 * Math.sqrt(R * Math.max(depth, 0.15 * R)), 0.012, Math.max(0.012, 4 * R));
  function applyContact(s, owner, x, y, z, dx, dy, dz, F, R, rad, impulse) {
    const sl = s.sl;
    for (let k = 0; k < 4; k++) {
      const o = k * SL;
      if (!sl[o + 9] || sl[o + 10] !== owner) continue;
      if (sl[o + 15] > 0 && dx * sl[o + 3] + dy * sl[o + 4] + dz * sl[o + 5] < 0) break;
      const gap = Math.hypot(x - sl[o], y - sl[o + 1], z - sl[o + 2]);
      if (gap > Math.max(1.5 * sl[o + 8], 2 * R, 0.02)) {
        sl[o + 10] = -1;
      }
      break;
    }
    const k = findSlot(s, owner);
    if (k < 0) {
      s.re[6] = 0.3;
      return;
    }
    const o = k * SL;
    const fresh = !sl[o + 9];
    if (fresh) {
      sl.fill(0, o, o + SL);
      sl[o + 9] = 2;
      sl[o + 10] = owner;
      sl[o] = x;
      sl[o + 1] = y;
      sl[o + 2] = z;
      sl[o + 3] = dx;
      sl[o + 4] = dy;
      sl[o + 5] = dz;
    }
    const onset = !(sl[o + 15] > 0);
    sl[o + 11] = 1;
    sl[o + 12] = F;
    sl[o + 13] = R;
    const depth = hertz(s, F, R);
    sl[o + 8] = Math.max(sl[o + 8], dentRadius(s, R, depth, rad));
    const dF = Math.max(0, F - sl[o + 15]);
    let imp = dF * 0.1 + (onset ? impulse : 0);
    if (!onset && owner < 100000) imp *= 0.3;
    if (imp > 0) {
      let wx = dx,
        wy = dy,
        wz = dz;
      const p = s.hp;
      if (p) {
        wx = dx * p.r[0] + dy * p.u[0] + dz * p.f[0];
        wy = dx * p.r[1] + dy * p.u[1] + dz * p.f[1];
        wz = dx * p.r[2] + dy * p.u[2] + dz * p.f[2];
      }
      const passive = imp / s.hostMass;
      const ref = 1e-4 * s.hostMass + 0.003;
      const act = 0.0012 * s.size * s.rw * 2.7 * Math.min(1, 1.5 * Math.sqrt(imp / (imp + ref)));
      imp = Math.min(passive, 0.004 * s.size * s.rw) + act;
      s.re[3] += wx * imp;
      s.re[4] += wy * imp;
      s.re[5] += wz * imp;
    }
    sl[o + 15] = Math.max(F, sl[o + 15], 1e-9);
  }
  const hertz = (s, F, R) => {
    const d = Math.pow((3 * Math.max(F, 0)) / (4 * s.Es * Math.sqrt(R)), 2 / 3);
    const lim = s.hp ? s.maxDepth : s.thick ? 0.4 * s.thick : 0.1;
    return d < 0.7 * lim ? d : 0.7 * lim + 0.3 * lim * Math.tanh((d - 0.7 * lim) / (0.3 * lim));
  };
  const cp = new Float64Array(4);
  function gapAt(h, p, x, y, z) {
    let d = contactFn(h, x, y, z, tmp3);
    const nx = tmp3[0],
      ny = tmp3[1],
      nz = tmp3[2];
    let t;
    if (p.shape === 'capsule' || p.shape === 'sphere') t = p.half ? p.half[0] : 0.05;
    else {
      const hh = p.half || [0.05, 0.05, 0.05];
      const a = nx * p.r[0] + ny * p.r[1] + nz * p.r[2],
        b = nx * p.u[0] + ny * p.u[1] + nz * p.u[2],
        c = nx * p.f[0] + ny * p.f[1] + nz * p.f[2];
      const sup = Math.sqrt((a * hh[0]) ** 2 + (b * hh[1]) ** 2 + (c * hh[2]) ** 2);
      const sa = (a * hh[0] * hh[0]) / sup,
        sb = (b * hh[1] * hh[1]) / sup,
        sc = (c * hh[2] * hh[2]) / sup;
      cp[0] = x - (sa * p.r[0] + sb * p.u[0] + sc * p.f[0]);
      cp[1] = y - (sa * p.r[1] + sb * p.u[1] + sc * p.f[1]);
      cp[2] = z - (sa * p.r[2] + sb * p.u[2] + sc * p.f[2]);
      d = contactFn(h, cp[0], cp[1], cp[2], tmp3);
      if (tmp3[0] * nx + tmp3[1] * ny + tmp3[2] * nz < 0) {
        tmp3[0] = nx;
        tmp3[1] = ny;
        tmp3[2] = nz;
      }
      return d;
    }
    cp[0] = x - nx * t;
    cp[1] = y - ny * t;
    cp[2] = z - nz * t;
    return d - t;
  }
  function stepSkin(s, t, dt) {
    const mv = movers();
    if (mv.length !== s.ncnt || (s.pi >= 0 && mv[s.pi] !== s.hp)) resolveSkin(s);
    const sl = s.sl,
      h = s.hp;
    for (let k = 0; k < 4; k++) {
      sl[k * SL + 11] = 0;
    }
    if (h) {
      const hb = partBound(h) + s.reach,
        hv = h.v || ZERO;
      for (let gi = 0; gi < s.others.length; gi++) {
        const grp = s.others[gi];
        let best = Infinity,
          bx = 0,
          by = 0,
          bz = 0,
          nx = 0,
          ny = 0,
          nz = 0,
          bp = null;
        for (let pi = 0; pi < grp.parts.length; pi++) {
          const p = mv[grp.parts[pi]],
            rr = hb + partBound(p);
          const ddx = p.c[0] - h.c[0],
            ddy = p.c[1] - h.c[1],
            ddz = p.c[2] - h.c[2];
          if (ddx * ddx + ddy * ddy + ddz * ddz > rr * rr) continue;
          const cap = p.shape === 'capsule' && p.half && p.half[2] > 0;
          const ns = cap ? 5 : 1,
            hl = cap ? p.half[2] : 0;
          let bs = 0,
            bdist = Infinity;
          for (let q = 0; q < ns; q++) {
            const f = ns > 1 ? -hl + (2 * hl * q) / (ns - 1) : 0;
            const d = gapAt(h, p, p.c[0] + p.f[0] * f, p.c[1] + p.f[1] * f, p.c[2] + p.f[2] * f);
            if (d < bdist) {
              bdist = d;
              bs = f;
            }
            if (d < best) {
              best = d;
              bx = cp[0];
              by = cp[1];
              bz = cp[2];
              nx = tmp3[0];
              ny = tmp3[1];
              nz = tmp3[2];
              bp = p;
            }
          }
          if (cap && bdist < s.reach + hl) {
            let stp = hl / 2;
            for (let it = 0; it < 4; it++, stp *= 0.5)
              for (let sg = -1; sg <= 1; sg += 2) {
                const f = clamp(bs + sg * stp, -hl, hl);
                const d = gapAt(h, p, p.c[0] + p.f[0] * f, p.c[1] + p.f[1] * f, p.c[2] + p.f[2] * f);
                if (d < bdist - 1e-7) {
                  bdist = d;
                  bs = f;
                  if (d < best) {
                    best = d;
                    bx = cp[0];
                    by = cp[1];
                    bz = cp[2];
                    nx = tmp3[0];
                    ny = tmp3[1];
                    nz = tmp3[2];
                    bp = p;
                  }
                }
              }
          }
        }
        if (!(best < s.reach) || !bp) continue;
        const sx = bx - nx * best - h.c[0],
          sy = by - ny * best - h.c[1],
          sz = bz - nz * best - h.c[2];
        const R = s.indenter || clamp(0.6 * partRadius(bp), 0.004, 0.5);
        const pv = bp.v || ZERO;
        const close = Math.max(0, -((pv[0] - hv[0]) * nx + (pv[1] - hv[1]) * ny + (pv[2] - hv[2]) * nz));
        const eng = (s.reach - best) / Math.max(s.reach, 0.25 * R, 0.005);
        const Fcap = s.push ?? 0.5 * grp.mass * G_ACC;
        const F = Fcap * (eng / (1 + 0.6 * eng));
        const lx = dR(sx, sy, sz, h.r),
          ly = dR(sx, sy, sz, h.u),
          lz = dR(sx, sy, sz, h.f);
        let dup = false;
        for (let i = 0; i < s.contacts.length && !dup; i++) {
          const c = s.contacts[i];
          if (t > c.t - 0.3 && t < c.t + c.dur + 0.4)
            dup =
              Math.hypot(lx - c.local[0], ly - c.local[1], lz - c.local[2]) <
              Math.max(0.15, 2 * s.reach + (s.radius || 0.03), 4 * R);
        }
        if (dup) continue;
        applyContact(
          s,
          grp.key,
          dR(sx, sy, sz, h.r),
          dR(sx, sy, sz, h.u),
          dR(sx, sy, sz, h.f),
          -dR(nx, ny, nz, h.r),
          -dR(nx, ny, nz, h.u),
          -dR(nx, ny, nz, h.f),
          F,
          R,
          undefined,
          grp.mass * Math.min(close, 3) + F * 1.5,
        );
      }
    }
    for (let i = 0; i < s.contacts.length; i++) {
      const c = s.contacts[i],
        age = t - c.t;
      if (age < 0 || age >= c.dur) continue;
      const ramp = Math.min(1, age / 0.04, (c.dur - age) / 0.04);
      let dx, dy, dz;
      const [x, y, z] = c.local;
      if (c.dir) {
        const l = Math.hypot(c.dir[0], c.dir[1], c.dir[2]) || 1;
        dx = c.dir[0] / l;
        dy = c.dir[1] / l;
        dz = c.dir[2] / l;
      } else if (h) {
        const wx = h.c[0] + x * h.r[0] + y * h.u[0] + z * h.f[0],
          wy = h.c[1] + x * h.r[1] + y * h.u[1] + z * h.f[1],
          wz = h.c[2] + x * h.r[2] + y * h.u[2] + z * h.f[2];
        contactFn(h, wx, wy, wz, tmp3);
        dx = -(tmp3[0] * h.r[0] + tmp3[1] * h.r[1] + tmp3[2] * h.r[2]);
        dy = -(tmp3[0] * h.u[0] + tmp3[1] * h.u[1] + tmp3[2] * h.u[2]);
        dz = -(tmp3[0] * h.f[0] + tmp3[1] * h.f[1] + tmp3[2] * h.f[2]);
      } else {
        dx = 0;
        dy = y >= 0 ? -1 : 1;
        dz = 0;
      }
      applyContact(
        s,
        100000 + i,
        x,
        y,
        z,
        dx,
        dy,
        dz,
        c.force * Math.max(ramp, 0.05),
        c.R || s.indenter || 0.01,
        c.rad,
        age < 0.04 + dt && age <= dt ? c.force * 0.1 : 0,
      );
    }
    for (let k = 0; k < 4; k++) {
      const o = k * SL;
      if (!sl[o + 9]) {
        if (sl[o + 14] < 1e5) sl[o + 14] += dt;
        continue;
      }
      if (sl[o + 9] === 2) {
        sl[o + 9] = 1;
        continue;
      }
      const target = sl[o + 11] ? hertz(s, sl[o + 12], sl[o + 13]) : 0;
      if (!sl[o + 11]) {
        sl[o + 12] = 0;
        sl[o + 15] = 0;
      }
      const w = !sl[o + 11] && s.re[6] > 0 ? 3 * s.w : s.w;
      if (sl[o + 6] > target && sl[o + 7] > 0 && target < 0.5 * sl[o + 6]) sl[o + 7] *= 0.5;
      osc(sl, o + 6, o + 7, w * w, Math.max(0.05, s.zeta) * w, target * w * w, dt);
      if (sl[o + 6] < 0) {
        sl[o + 6] = 0;
        sl[o + 7] = Math.max(0, sl[o + 7]);
      }
      if (!sl[o + 11] && sl[o + 6] < 1e-5) {
        sl[o + 6] = sl[o + 7] = sl[o + 9] = sl[o + 14] = 0;
      }
    }
    const re = s.re,
      w2 = s.rw * s.rw;
    if (re[6] > 0) re[6] -= dt;
    for (let a = 0; a < 3; a++) osc(re, a, a + 3, w2, s.rw, 0, dt);
    const mag = Math.hypot(re[0], re[1], re[2]),
      lim = 0.003 * s.size;
    if (mag > lim) for (let a = 0; a < 6; a++) re[a] *= lim / mag;
  }
  function writeSkin(s, out, rest) {
    const o = out.skins,
      re = out.reactions,
      base = s.id * 32;
    for (let k = 0; k < 4; k++) {
      const q = k * SL,
        w = base + 8 * k,
        sl = s.sl;
      if (rest || !o) {
        if (o) o.fill(0, w, w + 8);
        continue;
      }
      const d = sl[q + 6] * s.gain,
        on = sl[q + 9] > 0;
      o[w] = sl[q];
      o[w + 1] = sl[q + 1];
      o[w + 2] = sl[q + 2];
      o[w + 3] = sl[q + 8];
      o[w + 4] = on ? d * sl[q + 3] : 0;
      o[w + 5] = on ? d * sl[q + 4] : 0;
      o[w + 6] = on ? d * sl[q + 5] : 0;
      o[w + 7] = on ? 1 - Math.exp(-d / (0.08 * Math.max(sl[q + 8], 1e-3))) : 0;
    }
    if (re) {
      const w = s.id * 4,
        g = rest ? 0 : s.reaction;
      re[w] = s.re[0] * g;
      re[w + 1] = s.re[1] * g;
      re[w + 2] = s.re[2] * g;
      re[w + 3] = Math.hypot(re[w], re[w + 1], re[w + 2]);
    }
  }
  function rotate(g, ax, ay, az) {
    const th = Math.sqrt(ax * ax + ay * ay + az * az);
    if (th < 1e-12) return;
    const x = ax / th,
      y = ay / th,
      z = az / th,
      c = Math.cos(th),
      s = Math.sin(th),
      t = 1 - c;
    const Q = rotQ;
    Q[0] = t * x * x + c;
    Q[1] = t * x * y - s * z;
    Q[2] = t * x * z + s * y;
    Q[3] = t * x * y + s * z;
    Q[4] = t * y * y + c;
    Q[5] = t * y * z - s * x;
    Q[6] = t * x * z - s * y;
    Q[7] = t * y * z + s * x;
    Q[8] = t * z * z + c;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        rotT[3 * i + j] = Q[3 * i] * g[9 + j] + Q[3 * i + 1] * g[12 + j] + Q[3 * i + 2] * g[15 + j];
    let l = Math.hypot(rotT[0], rotT[3], rotT[6]);
    rotT[0] /= l;
    rotT[3] /= l;
    rotT[6] /= l;
    const d = rotT[0] * rotT[1] + rotT[3] * rotT[4] + rotT[6] * rotT[7];
    rotT[1] -= d * rotT[0];
    rotT[4] -= d * rotT[3];
    rotT[7] -= d * rotT[6];
    l = Math.hypot(rotT[1], rotT[4], rotT[7]);
    rotT[1] /= l;
    rotT[4] /= l;
    rotT[7] /= l;
    rotT[2] = rotT[3] * rotT[7] - rotT[6] * rotT[4];
    rotT[5] = rotT[6] * rotT[1] - rotT[0] * rotT[7];
    rotT[8] = rotT[0] * rotT[4] - rotT[3] * rotT[1];
    for (let i = 0; i < 9; i++) g[9 + i] = rotT[i];
  }
  const rotQ = new Float64Array(9),
    rotT = new Float64Array(9);
  function write(out) {
    const O = out.soft;
    for (let bi = 0; bi < bodies.length; bi++) {
      const b = bodies[bi],
        { x, X, comp } = b;
      if (b.dirty) {
        compress(b);
        b.dirty = false;
      }
      for (let i = 0, w = 4 * b.first, d = 0; i < b.n; i++, w += 4, d += 3) {
        O[w] = x[d];
        O[w + 1] = x[d + 1];
        O[w + 2] = x[d + 2];
        O[w + 3] = comp[i];
        disp[w] = x[d] - X[d];
        disp[w + 1] = x[d + 1] - X[d + 1];
        disp[w + 2] = x[d + 2] - X[d + 2];
        disp[w + 3] = comp[i];
      }
    }
    if (nVerts) skinMesh(out.mesh, meshIdx, meshW, meshRest, skinDisp(), nVerts);
    for (let i = 0; i < skins.length; i++) writeSkin(skins[i], out, false);
  }
  function writeRest(out) {
    for (const b of bodies)
      for (let i = 0; i < b.n; i++) {
        const w = 4 * (b.first + i);
        out.soft[w] = b.X[3 * i];
        out.soft[w + 1] = b.X[3 * i + 1];
        out.soft[w + 2] = b.X[3 * i + 2];
        out.soft[w + 3] = 0;
      }
    for (let v = 0; v < nVerts; v++) {
      out.mesh[4 * v] = meshRest[3 * v];
      out.mesh[4 * v + 1] = meshRest[3 * v + 1];
      out.mesh[4 * v + 2] = meshRest[3 * v + 2];
      out.mesh[4 * v + 3] = 0;
    }
    for (const s of skins) writeSkin(s, out, true);
  }
  const SAVED = [
    'q',
    'u',
    'res',
    'held',
    'hv',
    'tgt',
    'dir',
    'dirOn',
    'slip',
    'touch',
    'fric',
    'fricOn',
    'fl',
    'fc',
    'sload',
    'st',
    'rig',
  ];
  return {
    addSoftBody,
    bindMesh,
    addSkin,
    setSmooth,
    finalize(out = {}) {
      out.soft = new Float32Array(4 * nNodes);
      out.mesh = new Float32Array(4 * nVerts);
      out.skins = new Float32Array(32 * skins.length);
      out.reactions = new Float32Array(4 * skins.length);
      disp = new Float32Array(4 * nNodes);
      meshIdx = new Int32Array(KB * nVerts);
      meshW = new Float32Array(KB * nVerts);
      meshRest = new Float32Array(3 * nVerts);
      for (const m of meshes) {
        meshIdx.set(m.idx, KB * m.first);
        meshW.set(m.wt, KB * m.first);
        meshRest.set(m.pos, 3 * m.first);
      }
      for (const b of bodies)
        if (b.r && !b.free && hasSdf) {
          b.st[S_CLEAR] = sdf(b.c0[0], b.c0[1], b.c0[2]);
          for (let i = 0; i < b.n; i++) {
            const d = sdf(b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2]);
            b.gstat[i] = Math.min(0, d - 1e-6);
            b.cfree[i] = d > 0.01 ? (0.8 * d) ** 2 : -1;
            b.st[S_CLEAR] = Math.min(b.st[S_CLEAR], d);
          }
        }
      for (const s of skins) resolveSkin(s);
      write(out);
      return out;
    },
    step(t, dt) {
      dt = dt || DT;
      for (let i = 0; i < bodies.length; i++) stepBody(bodies[i], dt);
      for (let i = 0; i < skins.length; i++) stepSkin(skins[i], t, dt);
    },
    write,
    writeRest,
    save() {
      return {
        b: bodies.map((b) => SAVED.map((k) => (b[k].some((v) => v !== 0) ? b[k].slice() : null))),
        s: skins.map((s) => [s.sl.slice(), s.re.slice()]),
      };
    },
    load(snap) {
      bodies.forEach((b, i) => {
        SAVED.forEach((k, j) => {
          const v = snap.b[i][j];
          if (v) b[k].set(v);
          else b[k].fill(0);
        });
        toWorld(b);
        b.dirty = b.r > 0;
      });
      skins.forEach((s, i) => {
        s.sl.set(snap.s[i][0]);
        s.re.set(snap.s[i][1]);
      });
    },
    channels() {
      return [
        { name: 'soft', stride: 4, mode: 'lerp', quant: 0.0005 },
        { name: 'mesh', stride: 4, mode: 'lerp', quant: 0.001 },
        { name: 'skins', stride: 8, mode: 'lerp', quant: 0.00002 },
        { name: 'reactions', stride: 4, mode: 'lerp', quant: 0.0001 },
      ];
    },
    get count() {
      return bodies.length;
    },
    skinDepths(i) {
      const s = skins[i];
      return s ? [0, 1, 2, 3].map((k) => s.sl[k * SL + 6]) : [0, 0, 0, 0];
    },
    skinDepth(i, slot) {
      const s = skins[typeof i === 'object' ? (i.id ?? i.index) : i];
      if (!s) return 0;
      if (slot != null) return s.sl[slot * SL + 6];
      let d = 0;
      for (let k = 0; k < 4; k++) d = Math.max(d, s.sl[k * SL + 6]);
      return d;
    },
    reskin(out) {
      if (!nVerts) return;
      const O = out.soft;
      for (const b of bodies) {
        const X = b.X;
        for (let i = 0, w = 4 * b.first, d = 0; i < b.n; i++, w += 4, d += 3) {
          disp[w] = O[w] - X[d];
          disp[w + 1] = O[w + 1] - X[d + 1];
          disp[w + 2] = O[w + 2] - X[d + 2];
          disp[w + 3] = O[w + 3];
        }
      }
      skinMesh(out.mesh, meshIdx, meshW, meshRest, skinDisp(), nVerts);
    },
    anchorFn(h, p) {
      const b = getB(h);
      if (!b || !b.n)
        return (o) => {
          o[0] = o[1] = o[2] = 0;
        };
      const e = embed(b, p),
        id = Array.from(e.idx, (v) => 3 * (v / 4 - b.first)),
        w = Array.from(e.wt);
      return (o) => {
        for (let a = 0; a < 3; a++) {
          let v = 0;
          for (let k = 0; k < 4; k++) v += w[k] * (b.x[id[k] + a] - b.X[id[k] + a]);
          o[a] = v;
        }
      };
    },
    setLoad(h, forces) {
      const b = getB(h);
      setLoad(b, forces);
    },
    kick(h, v) {
      const b = getB(h);
      if (!b.r) return;
      for (let i = 0; i < b.n; i++) {
        if (b.fixed[i]) continue;
        const w = v(b.X[3 * i], b.X[3 * i + 1], b.X[3 * i + 2], i);
        for (let a = 0; a < 3; a++)
          for (let k = 0; k < b.r; k++) b.q[b.r + k] += b.B[(3 * i + a) * b.r + k] * b.m[i] * w[a];
      }
    },
    info(h) {
      const b = getB(h);
      return {
        nodes: b.n,
        volume: b.r ? volumeOf(b, b.x) : 0,
        restVolume: b.V0 || 0,
        mass: (b.M * b.mat.density) / (b.mat.density + b.mat.addedMass * water),
        effectiveMass: b.M,
        frequencies: b.r ? Array.from(b.lam, (l) => Math.sqrt(l) / (2 * Math.PI)) : [],
        fixed: b.fixed,
        slipping: b.slip.reduce((a, v) => a + (v > 0), 0),
      };
    },
  };
}
