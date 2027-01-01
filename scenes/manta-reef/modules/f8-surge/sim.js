export const PUSHES = [
  [1.7, 1.1, 0.3, 0.55, 0, 0],
  [1.5, 1.0, 0.2, -0.5, 20, 0.1],
  [1.9, 1.2, 0.4, 0.6, -10, 0],
  [1.6, 1.0, 0.3, -0.55, 25, 0.1],
  [1.8, 1.1, 0.4, 0.6, 0, 0],
  [1.4, 0.9, 0.3, -0.5, 15, 0],
  [1.7, 1.05, 0.4, 1.0, 0, -0.08],
  [1.4, 1.0, 0.3, -1.15, 30, 0.3],
  [1.6, 1.0, 0.3, 0.9, -15, 0.05],
  [1.4, 0.9, 0.3, -0.8, 20, 0.1],
];
const span = (q) => q[0] + q[1] + q[2];
const LEAD = PUSHES.slice(0, 6).reduce((a, q) => a + span(q), 0) + 0.85;
export const PREROLL = LEAD;

export const preroll = (P, first, into) => P.slice(0, first).reduce((a, q) => a + span(q), 0) + into;
export function swell(t, P = PUSHES, lead = LEAD) {
  let u = t + lead,
    i = 0;
  while (i < P.length - 1 && u > span(P[i])) {
    u -= span(P[i]);
    i++;
  }
  const [rise, fall, , pk, deg, lift] = P[i];
  let s = 0;
  if (u < rise) s = Math.sin((Math.PI / 2) * Math.max(0, u / rise));
  else if (u < rise + fall) s = Math.cos((Math.PI / 2) * ((u - rise) / fall));
  const th = ((deg + 12 * (Math.min(1, u / (rise + fall)) - 0.5)) * Math.PI) / 180,
    a = pk * s;
  const c = 0.07 * Math.sin(t * 1.3 + 1.0);
  return [a * Math.cos(th) + c * 0.6, a * Math.sin(th) + c * 0.8, Math.abs(a) * lift];
}

export function keyed(K) {
  const n = K.length,
    M = [1, 2, 3].map((c) => {
      const d = [],
        m = new Array(n).fill(0);
      for (let i = 0; i < n - 1; i++) d.push(((K[i + 1][c] || 0) - (K[i][c] || 0)) / (K[i + 1][0] - K[i][0]));
      for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) m[i] = (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
      return m;
    });
  return (t) => {
    if (t <= K[0][0]) return [K[0][1] || 0, K[0][2] || 0, K[0][3] || 0];
    if (t >= K[n - 1][0]) return [K[n - 1][1] || 0, K[n - 1][2] || 0, K[n - 1][3] || 0];
    let i = 0;
    while (K[i + 1][0] < t) i++;
    const h = K[i + 1][0] - K[i][0],
      x = (t - K[i][0]) / h,
      x2 = x * x,
      x3 = x2 * x;
    return [0, 1, 2].map(
      (c) =>
        (2 * x3 - 3 * x2 + 1) * (K[i][c + 1] || 0) +
        (x3 - 2 * x2 + x) * h * M[c][i] +
        (3 * x2 - 2 * x3) * (K[i + 1][c + 1] || 0) +
        (x3 - x2) * h * M[c][i + 1],
    );
  };
}

export function findCrests(S, nx, ny, nz, h, o = {}) {
  const H = new Float32Array(nx * nz),
    out = [];
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      let j = ny - 2;
      while (j > 0 && !S[i + nx * (j + ny * k)]) j--;
      H[i + nx * k] = j;
    }
  const R = Math.round((o.reach ?? 1.6) / h),
    cand = [];
  for (let k = 3; k < nz - 3; k++)
    for (let i = 3; i < nx - 3; i++) {
      const c = H[i + nx * k];
      let top = true,
        sum = 0,
        n = 0;
      for (let b = -R; b <= R; b++)
        for (let a = -R; a <= R; a++) {
          const x = i + a,
            z = k + b;
          if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
          const v = H[x + nx * z];
          if (
            (!o.top || (Math.abs(a) <= o.top && Math.abs(b) <= o.top)) &&
            (v > c || (v === c && (b < 0 || (b === 0 && a < 0)) && Math.abs(a) + Math.abs(b) < 3))
          )
            top = false;
          sum += v;
          n++;
        }
      const rise = (c - sum / n) * h;
      if (top && rise > (o.min ?? 0.12)) cand.push({ i, j: c, k, rise, w: rise * (o.weight ? o.weight(i, c, k) : 1) });
    }
  cand.sort((p, q) => q.w - p.w);
  for (const c of cand)
    if (out.length < (o.most ?? 24) && !out.some((e) => Math.hypot(e.i - c.i, e.k - c.k) * h < (o.gap ?? 2.0)))
      out.push({ ...c, r: Math.min(1.6, 0.8 + c.rise) });
  return out;
}

export function solve(cfg) {
  const drive = cfg.keys ? keyed(cfg.keys) : null;
  const lead = drive ? -cfg.keys[0][0] : cfg.pushes ? preroll(cfg.pushes, cfg.first ?? 4, cfg.lead ?? 0.8) : LEAD;
  const {
    o,
    h,
    n: [nx, ny, nz],
    solid,
    drag,
    axis,
    current = 0.1,
    t0 = -lead,
    t1 = 8.6,
    dt = 0.1,
    every = 2,
    vort = 1.0,
    gain = 1,
    iters = 24,
  } = cfg;
  const N = nx * ny * nz,
    sx = 1,
    sy = nx,
    sz = nx * ny;
  let u = new Float32Array(N),
    v = new Float32Array(N),
    w = new Float32Array(N);
  let u2 = new Float32Array(N),
    v2 = new Float32Array(N),
    w2 = new Float32Array(N);
  const p = new Float32Array(N),
    div = new Float32Array(N);
  const cx = new Float32Array(N),
    cy = new Float32Array(N),
    cz = new Float32Array(N);
  const wx = new Float32Array(N),
    wy = new Float32Array(N),
    wz = new Float32Array(N),
    wm = new Float32Array(N);
  const id = (i, j, k) => i + sy * j + sz * k;
  const S = new Uint8Array(solid);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) S[id(i, 0, k)] = 1;
  const fluid = [],
    inv = new Float32Array(N),
    nb = [-sx, sx, -sy, sy, -sz, sz];
  for (let c = 0; c < 2; c++)
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const q = id(i, j, k);
          if (S[q] || ((i + j + k) & 1) !== c) continue;
          let m = 0;
          for (const d of nb) if (!S[q + d] && !(d === sy && j === ny - 2)) m++;
          inv[q] = m ? 1 / m : 0;
          fluid.push(q);
        }
  const F = Int32Array.from(fluid);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) S[id(i, ny - 1, k)] = 1;
  const ax = axis[0],
    az = axis[1];
  const NB = 8,
    band = new Uint8Array(N),
    sweep = cfg.sweep ?? 1.4;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const s = ((i / nx - 0.5) * ax + (k / nz - 0.5) * az) * 1.0 + ((i / nx - 0.5) * az - (k / nz - 0.5) * ax) * 0.5;
        band[id(i, j, k)] = Math.min(NB - 1, Math.max(0, Math.floor(((s + 0.6) / 1.2) * NB)));
      }
  const bfx = new Float32Array(NB),
    bfz = new Float32Array(NB),
    blf = new Float32Array(NB);
  const target = (t) => {
    const [a, b] = drive ? drive(t) : swell(t, cfg.pushes, lead);
    const A = (a + current) * gain,
      B = b * gain;
    return [ax * A - az * B, az * A + ax * B];
  };
  const liftAt = drive
    ? (t) => drive(t)[2] * gain
    : cfg.loop
      ? (t) => cfg.loop * swell(t + 1.2, cfg.pushes, lead)[0] * gain
      : (t) => (swell(t, cfg.pushes, lead)[2] || 0) * gain;
  const samp = (A, x, y, z) => {
    x = x < 0 ? 0 : x > nx - 1.001 ? nx - 1.001 : x;
    y = y < 0 ? 0 : y > ny - 1.001 ? ny - 1.001 : y;
    z = z < 0 ? 0 : z > nz - 1.001 ? nz - 1.001 : z;
    const i = x | 0,
      j = y | 0,
      k = z | 0,
      fx = x - i,
      fy = y - j,
      fz = z - k,
      q = i + sy * j + sz * k;
    const a = A[q] + (A[q + 1] - A[q]) * fx,
      b = A[q + sy] + (A[q + sy + 1] - A[q + sy]) * fx;
    const c = A[q + sz] + (A[q + sz + 1] - A[q + sz]) * fx,
      d = A[q + sz + sy] + (A[q + sz + sy + 1] - A[q + sz + sy]) * fx;
    const e = a + (b - a) * fy,
      f = c + (d - c) * fy;
    return e + (f - e) * fz;
  };
  const centre = () => {
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const q = id(i, j, k);
          cx[q] = 0.5 * (u[q] + u[q + 1]);
          cy[q] = 0.5 * (v[q] + v[q + sy]);
          cz[q] = 0.5 * (w[q] + w[q + sz]);
        }
  };
  const walls = () => {
    for (let k = 1; k < nz; k++)
      for (let j = 1; j < ny; j++)
        for (let i = 1; i < nx; i++) {
          const q = id(i, j, k),
            s = S[q];
          if (s || S[q - 1]) u[q] = 0;
          if (s || S[q - sy]) v[q] = 0;
          if (s || S[q - sz]) w[q] = 0;
        }
  };
  const project = (its = iters) => {
    walls();
    for (let m = 0; m < F.length; m++) {
      const q = F[m];
      div[q] = u[q + 1] - u[q] + v[q + sy] - v[q] + w[q + sz] - w[q];
    }
    for (let it = 0; it < its; it++)
      for (let m = 0; m < F.length; m++) {
        const q = F[m];
        const s = p[q - 1] + p[q + 1] + p[q - sy] + p[q + sy] + p[q - sz] + p[q + sz];
        p[q] += 1.7 * ((s - div[q]) * inv[q] - p[q]);
      }
    for (let k = 1; k < nz; k++)
      for (let j = 1; j < ny; j++)
        for (let i = 1; i < nx; i++) {
          const q = id(i, j, k);
          if (S[q]) continue;
          if (!S[q - 1]) u[q] -= p[q] - p[q - 1];
          if (!S[q - sy]) v[q] -= p[q] - p[q - sy];
          if (!S[q - sz]) w[q] -= p[q] - p[q - sz];
        }
  };
  const near = new Float32Array(N);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      let d = 9;
      for (let j = 1; j < ny - 1; j++) {
        const q = id(i, j, k);
        d = S[q] ? 0 : d + h;
        near[q] = Math.max(0, 1 - d / 2.5);
      }
    }
  const focus = (cfg.focus || []).map((q) => [
    (q[0] - o[0]) / h - 0.5,
    (q[1] - o[1]) / h - 0.5,
    (q[2] - o[2]) / h - 0.5,
  ]);
  const fc = focus.length
    ? [0, 1, 2].map((a) => focus.reduce((m, q) => m + q[a], 0) / focus.length)
    : [nx / 2, ny / 3, nz / 2];
  const toFocus = (i, k) => {
    let d = 1e9;
    for (const q of focus) d = Math.min(d, Math.hypot(q[0] - i, q[2] - k));
    return d * h;
  };
  const HS = new Uint8Array(S);
  if (cfg.shape) for (let q = 0; q < N; q++) if (drag[q] >= 1) HS[q] = 1;
  const crests = cfg.shape
    ? findCrests(HS, nx, ny, nz, h, {
        reach: 1.4,
        top: 1,
        min: 0.08,
        gap: 1.6,
        most: cfg.crests ?? 14,
        weight: (i, j, k) => (focus.length ? 1 / (1 + (toFocus(i, k) / 2.5) ** 2) : 1),
      })
    : findCrests(S, nx, ny, nz, h);
  const spare = (cfg.spare || []).map(([x, y, z, r]) => [
    (x - o[0]) / h - 0.5,
    (y - o[1]) / h - 0.5,
    (z - o[2]) / h - 0.5,
    r,
  ]);
  const spared = (i, j, k) => {
    let m = 1;
    for (const q of spare) {
      const d = (Math.hypot(i - q[0], j - q[1], k - q[2]) * h) / q[3];
      if (d < 1.6) m = Math.min(m, d < 0.8 ? 0.15 : 0.15 + 0.85 * ((d - 0.8) / 0.8));
    }
    return m;
  };
  for (const [x, y, z, r] of cfg.heads || [])
    crests.push({ i: (x - o[0]) / h - 0.5, j: (y - o[1]) / h - 0.5, k: (z - o[2]) / h - 0.5, r, rise: r });
  let seed = cfg.seed || 7;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const c of crests) {
    c.ph = rnd() * 6.28;
    c.side = rnd() < 0.5 ? -1 : 1;
    c.k2 = 0.7 + 0.6 * rnd();
    c.e = 0;
    c.dx = ax;
    c.dz = az;
    c.off = 0;
  }
  let shapeF = null;
  if (cfg.shape) {
    const S0 = new Uint8Array(S),
      inv0 = new Float32Array(inv);
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const q = id(i, j, k);
          if (HS[q]) S[q] = 1;
        }
    const F0 = Int32Array.from(F);
    let nf = 0;
    for (let m = 0; m < F0.length; m++) {
      const q = F0[m];
      if (S[q]) continue;
      let c = 0;
      for (const d of nb) if (!S[q + d]) c++;
      inv[q] = c ? 1 / c : 0;
      F[nf++] = q;
    }
    const keepF = F.subarray(nf);
    keepF.fill(F[0]);
    const pot = (dx, dz) => {
      u.fill(dx);
      v.fill(0);
      w.fill(dz);
      p.fill(0);
      for (let r = 0; r < 6; r++) {
        p.fill(0);
        project(60);
      }
      centre();
      const G = new Float32Array(N * 3);
      for (let q = 0; q < N; q++)
        if (!S[q]) {
          G[q * 3] = cx[q] - dx;
          G[q * 3 + 1] = cy[q];
          G[q * 3 + 2] = cz[q] - dz;
        }
      return G;
    };
    const GA = pot(ax, az),
      GB = pot(-az, ax);
    S.set(S0);
    inv.set(inv0);
    F.set(F0);
    p.fill(0);
    u.fill(0);
    v.fill(0);
    w.fill(0);
    for (const G of [GA, GB]) {
      const T = new Float32Array(G);
      for (let m = 0; m < F.length; m++) {
        const q = F[m];
        for (let e = 0; e < 3; e++) {
          let a = T[q * 3 + e] * 2;
          for (const d of nb) a += T[(q + d) * 3 + e];
          G[q * 3 + e] = a / 8;
        }
      }
      for (let q = 0; q < N; q++) {
        const l = Math.hypot(G[q * 3], G[q * 3 + 1], G[q * 3 + 2]) * cfg.shape,
          cap = cfg.cap ?? 0.7,
          k = cfg.shape * (l > cap ? cap / l : 1);
        for (let e = 0; e < 3; e++) G[q * 3 + e] *= k;
      }
    }
    const part = cfg.part ?? 0.5;
    if (part > 0)
      for (const [G, dx, dz] of [
        [GA, ax, az],
        [GB, -az, ax],
      ])
        for (const c of crests) {
          const a = 0.7 * c.r,
            R = 2.6 * a,
            rc = R / h,
            Y = c.j - (0.3 * a) / h;
          for (let k = Math.max(1, Math.floor(c.k - rc)); k <= Math.min(nz - 2, c.k + rc); k++)
            for (let j = Math.max(1, Math.floor(Y - rc)); j <= Math.min(ny - 2, Y + rc); j++)
              for (let i = Math.max(1, Math.floor(c.i - rc)); i <= Math.min(nx - 2, c.i + rc); i++) {
                const q = id(i, j, k);
                if (S[q]) continue;
                const ex = (i - c.i) * h,
                  ey = (j - Y) * h,
                  ez = (k - c.k) * h;
                let r = Math.hypot(ex, ey, ez);
                if (r > R || r < 1e-3) continue;
                const nx_ = ex / r,
                  ny_ = ey / r,
                  nz_ = ez / r,
                  rr = Math.max(r, a * 1.05),
                  m = part * (a / rr) ** 3 * (1 - (r / R) ** 4);
                const d = nx_ * dx + nz_ * dz;
                G[q * 3] += m * (dx - 3 * d * nx_);
                G[q * 3 + 1] += m * (-3 * d * ny_);
                G[q * 3 + 2] += m * (dz - 3 * d * nz_);
              }
        }
    if (part > 0)
      for (const G of [GA, GB])
        for (let q = 0; q < N; q++) {
          const l = Math.hypot(G[q * 3], G[q * 3 + 1], G[q * 3 + 2]);
          if (l > 0.8) for (let e = 0; e < 3; e++) G[q * 3 + e] *= 0.8 / l;
        }
    if (cfg.rise !== undefined) for (const G of [GA, GB]) for (let q = 0; q < N; q++) G[q * 3 + 1] *= cfg.rise;
    if (cfg.aside !== undefined)
      for (const [G, dx, dz] of [
        [GA, ax, az],
        [GB, -az, ax],
      ])
        for (let q = 0; q < N; q++) {
          const a = G[q * 3] * dx + G[q * 3 + 2] * dz,
            c = (-G[q * 3] * dz + G[q * 3 + 2] * dx) * cfg.aside;
          G[q * 3] = a * dx - c * dz;
          G[q * 3 + 2] = a * dz + c * dx;
        }
    if (spare.length)
      for (let k = 0; k < nz; k++)
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const m = spared(i, j, k);
            if (m >= 1) continue;
            const q = id(i, j, k);
            for (const G of [GA, GB]) for (let e = 0; e < 3; e++) G[q * 3 + e] *= m;
            const b = ((cfg.spareGain ?? 0) * (1 - m)) / 0.85;
            GA[q * 3] += ax * b;
            GA[q * 3 + 2] += az * b;
          }
    shapeF = [GA, GB];
  }
  const bed = (i, k) => {
    let j = ny - 2;
    while (j > 0 && !S[id(i, j, k)]) j--;
    return j;
  };
  const eddies = Array.from({ length: cfg.eddies ?? 16 }, (_, e) => {
    let x = 4 + rnd() * (nx - 8),
      z = 4 + rnd() * (nz - 8),
      r = 1.1 + 1.3 * rnd(),
      up = (0.8 + 1.8 * rnd()) / h;
    if (focus.length && e % 2 === 0) {
      const q = focus[Math.floor(rnd() * focus.length)];
      x = q[0] + ((rnd() - 0.5) * 4) / h;
      z = q[2] + ((rnd() - 0.5) * 4) / h;
      r = 0.9 + 0.8 * rnd();
      up = (0.7 + 1.0 * rnd()) / h;
    }
    return {
      x,
      z,
      up,
      r,
      s: (rnd() < 0.5 ? -1 : 1) * (0.5 + 0.6 * rnd()),
      up2: rnd() < 0.4,
      ang: rnd() * 6.28,
      ph: rnd() * 6.28,
    };
  });
  const cell = new Float32Array(nx * nz);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++)
      cell[i + nx * k] =
        Math.sin(k * h * 0.75 + 1.3 * Math.sin(i * h * 0.5)) * 0.8 + 0.4 * Math.sin(i * h * 0.9 + k * h * 0.4);
  if (drive && focus.length)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const d = Math.hypot(i - fc[0], k - fc[2]) * h;
        cell[i + nx * k] = 1.3 * Math.cos(Math.min(Math.PI, (d / (cfg.liftR ?? 9)) * Math.PI)) + 0.3 * cell[i + nx * k];
      }
  const spin = (X, Y, Z, rad, dx, dz, om, upright, rate = 3, keep0) => {
    const r = rad / h,
      bl = Math.min(1, rate * dt) * (spare.length ? spared(X, Y, Z) : 1),
      keep = keep0 ?? (rate < 3 ? 1 : 0.6);
    for (let k = Math.max(1, Math.floor(Z - r)); k <= Math.min(nz - 2, Z + r); k++)
      for (let j = Math.max(1, Math.floor(Y - r)); j <= Math.min(ny - 2, Y + r); j++)
        for (let i = Math.max(1, Math.floor(X - r)); i <= Math.min(nx - 2, X + r); i++) {
          const q = id(i, j, k);
          if (S[q]) continue;
          const ex = (i - X) * h,
            ey = (j - Y) * h,
            ez = (k - Z) * h,
            d2 = (ex * ex + ey * ey + ez * ez) / (rad * rad);
          if (d2 > 1) continue;
          const f = bl * (1 - d2 * d2),
            al = ex * dx + ez * dz;
          let tx, ty, tz;
          if (upright) {
            tx = -ez * om;
            ty = 0;
            tz = ex * om;
          } else {
            tx = dx * ey * om;
            tz = dz * ey * om;
            ty = -al * om;
          }
          u[q] += (tg0[0] * keep + tx - u[q]) * f;
          v[q] += (ty - v[q]) * f;
          w[q] += (tg0[1] * keep + tz - w[q]) * f;
        }
  };
  let tg0 = [0, 0];
  const frames = [],
    steps = Math.round((t1 - t0) / dt),
    rec0 = cfg.rec0 ?? -4;
  let [mx, mz] = target(t0);
  u.fill(mx);
  w.fill(mz);
  project();
  let meanX = mx,
    meanZ = mz;
  const st = dt / h;
  for (let s = 0; s < steps; s++) {
    const t = t0 + s * dt;
    centre();
    u2.set(u);
    v2.set(v);
    w2.set(w);
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const q = id(i, j, k);
          if (S[q]) continue;
          let a = samp(cx, i - 0.5, j, k),
            b = samp(cy, i - 0.5, j, k),
            c = samp(cz, i - 0.5, j, k);
          u2[q] = samp(u, i - a * st, j - b * st, k - c * st);
          a = samp(cx, i, j - 0.5, k);
          b = samp(cy, i, j - 0.5, k);
          c = samp(cz, i, j - 0.5, k);
          v2[q] = samp(v, i - a * st, j - b * st, k - c * st);
          a = samp(cx, i, j, k - 0.5);
          b = samp(cy, i, j, k - 0.5);
          c = samp(cz, i, j, k - 0.5);
          w2[q] = samp(w, i - a * st, j - b * st, k - c * st);
        }
    [u, u2] = [u2, u];
    [v, v2] = [v2, v];
    [w, w2] = [w2, w];
    for (let m = 0; m < F.length; m++) {
      const q = F[m],
        g = 0.5 / h;
      wx[q] = (cz[q + sy] - cz[q - sy] - (cy[q + sz] - cy[q - sz])) * g;
      wy[q] = (cx[q + sz] - cx[q - sz] - (cz[q + 1] - cz[q - 1])) * g;
      wz[q] = (cy[q + 1] - cy[q - 1] - (cx[q + sy] - cx[q - sy])) * g;
      wm[q] = Math.sqrt(wx[q] * wx[q] + wy[q] * wy[q] + wz[q] * wz[q]);
    }
    const tg = target(t + dt);
    for (let b = 0; b < NB; b++) {
      const dl = (b / (NB - 1) - 0.5) * sweep,
        A = target(t - dl),
        B = target(t + dt - dl);
      bfx[b] = B[0] - A[0] + (tg[0] - meanX) * dt;
      bfz[b] = B[1] - A[1] + (tg[1] - meanZ) * dt;
      blf[b] = liftAt(t + dt - dl) - liftAt(t - dl);
    }
    const tp = target(t),
      dA = (tg[0] - tp[0]) * ax + (tg[1] - tp[1]) * az,
      dB = -(tg[0] - tp[0]) * az + (tg[1] - tp[1]) * ax;
    for (let m = 0; m < F.length; m++) {
      const q = F[m];
      let gx = wm[q + 1] - wm[q - 1],
        gy = wm[q + sy] - wm[q - sy],
        gz = wm[q + sz] - wm[q - sz];
      const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-5,
        e = (vort * h * dt * near[q] * Math.max(0, 1 - wm[q] / 1.5)) / gl;
      gx *= e;
      gy *= e;
      gz *= e;
      let ex = gy * wz[q] - gz * wy[q],
        ey = gz * wx[q] - gx * wz[q],
        ez = gx * wy[q] - gy * wx[q];
      const el = Math.sqrt(ex * ex + ey * ey + ez * ez),
        lim = 0.08;
      if (el > lim) {
        ex *= lim / el;
        ey *= lim / el;
        ez *= lim / el;
      }
      const dr = 1 / (1 + drag[q] * dt * (0.5 + Math.sqrt(cx[q] * cx[q] + cz[q] * cz[q])));
      if (shapeF) {
        const A = shapeF[0],
          B = shapeF[1],
          g = q * 3;
        ex += A[g] * dA + B[g] * dB;
        ey += A[g + 1] * dA + B[g + 1] * dB;
        ez += A[g + 2] * dA + B[g + 2] * dB;
      }
      u[q] = (u[q] + bfx[band[q]] + ex + (tg[0] - u[q]) * 0.08 * dt) * dr;
      v[q] = (v[q] + ey + blf[band[q]] * cell[(q % nx) + nx * ((q / sz) | 0)] * 1.6) * dr;
      w[q] = (w[q] + bfz[band[q]] + ez + (tg[1] - w[q]) * 0.08 * dt) * dr;
    }
    const sp = Math.hypot(tg[0], tg[1]);
    tg0 = tg;
    if (cfg.shape) {
      for (const c of crests) {
        const rad = Math.max(0.6, 0.65 * c.r),
          along = tg[0] * c.dx + tg[1] * c.dz;
        if (along > c.e) {
          c.e += (along - c.e) * Math.min(1, 2.2 * dt);
          if (sp > 0.1) {
            c.dx += (tg[0] / sp - c.dx) * 0.2;
            c.dz += (tg[1] / sp - c.dz) * 0.2;
            const l = Math.hypot(c.dx, c.dz) || 1;
            c.dx /= l;
            c.dz /= l;
          }
          c.off *= 0.9;
        } else {
          c.e *= Math.exp(-dt / (along < -0.1 ? 0.5 : (cfg.linger ?? 2.2)));
          c.off = Math.min(1.5, c.off + dt * 0.5);
        }
        if (c.e < 0.12 && sp > 0.15 && along <= 0.12) {
          c.dx = tg[0] / sp;
          c.dz = tg[1] / sp;
          c.e = 0;
          c.off = 0;
        }
        if (c.e < 0.06) continue;
        const dx = c.dx,
          dz = c.dz,
          om = Math.min(2.6, (2.2 * c.e) / rad) * c.k2 * (cfg.spin ?? 1) * (0.8 + 0.2 * Math.sin(t * 1.1 + c.ph));
        const X = c.i + (dx * (0.9 * c.r + c.off)) / h,
          Z = c.k + (dz * (0.9 * c.r + c.off)) / h,
          Y = c.j + (0.5 * rad + 0.3 * c.off) / h;
        spin(X, Y, Z, rad, dx, dz, om, false, 2.5, 0.45);
        spin(
          X - (dz * c.side * c.r) / h,
          Y + 0.5,
          Z + (dx * c.side * c.r) / h,
          rad * 1.2,
          dx,
          dz,
          om * 0.7 * c.side,
          true,
          2.5,
          0.6,
        );
      }
    } else if (sp > 0.05)
      for (const c of crests) {
        const dx = tg[0] / sp,
          dz = tg[1] / sp,
          rad = Math.max(0.5, 0.6 * c.r),
          om = Math.min(3, (2.5 * sp) / rad) * c.k2 * (cfg.spin ?? 1) * (0.7 + 0.3 * Math.sin(t * 1.3 + c.ph));
        const X = c.i + (dx * 0.8 * c.r) / h,
          Z = c.k + (dz * 0.8 * c.r) / h,
          Y = c.j + (0.3 * rad) / h;
        spin(X, Y, Z, rad, dx, dz, om, false);
        spin(
          X - (dz * c.side * c.r) / h,
          Y + 0.5,
          Z + (dx * c.side * c.r) / h,
          rad * 1.2,
          dx,
          dz,
          om * 0.7 * c.side,
          true,
        );
      }
    for (const E of eddies) {
      E.x += meanX * st * 0.7;
      E.z += meanZ * st * 0.7;
      E.ang += 0.25 * dt * E.s;
      if (E.x < 3) E.x = nx - 4;
      if (E.x > nx - 4) E.x = 3;
      if (E.z < 3) E.z = nz - 4;
      if (E.z > nz - 4) E.z = 3;
      const y = Math.min(ny - 4, bed(E.x | 0, E.z | 0) + E.up),
        om = (E.s * (cfg.stir ?? 0.4) * (0.75 + 0.25 * Math.sin(t * 0.9 + E.ph)) * (1 + 0.4 * sp)) / E.r;
      spin(E.x, y, E.z, E.r, Math.cos(E.ang), Math.sin(E.ang), om * 1.5, E.up2, 1.6);
    }
    for (let j = 1; j < ny - 1; j++) {
      for (let k = 1; k < nz - 1; k++) {
        const a = id(1, j, k),
          b = id(nx - 1, j, k);
        if (u[a] > 0) u[a] += (tg[0] - u[a]) * 0.3;
        if (u[b] < 0) u[b] += (tg[0] - u[b]) * 0.3;
      }
      for (let i = 1; i < nx - 1; i++) {
        const a = id(i, j, 1),
          b = id(i, j, nz - 1);
        if (w[a] > 0) w[a] += (tg[1] - w[a]) * 0.3;
        if (w[b] < 0) w[b] += (tg[1] - w[b]) * 0.3;
      }
    }
    project();
    if (cfg.hold) {
      const g = Math.min(1, cfg.hold * dt);
      for (let m = 0; m < F.length; m++) {
        const q = F[m],
          w8 = g * (1 - 0.4 * near[q]);
        if (!S[q - 1]) u[q] += (tg[0] - u[q]) * w8;
        if (!S[q - sz]) w[q] += (tg[1] - w[q]) * w8;
      }
    }
    centre();
    let ax_ = 0,
      az_ = 0,
      c = 0;
    for (let k = 2; k < nz - 2; k += 3)
      for (let i = 2; i < nx - 2; i += 3) {
        const q = id(i, ny - 4, k);
        if (!S[q]) {
          ax_ += cx[q];
          az_ += cz[q];
          c++;
        }
      }
    meanX = ax_ / Math.max(1, c);
    meanZ = az_ / Math.max(1, c);
    if (t + dt >= rec0 - 1e-6 && s % every === 0) {
      const fr = new Float32Array(N * 3);
      for (let q = 0; q < N; q++) {
        fr[q * 3] = cx[q];
        fr[q * 3 + 1] = cy[q];
        fr[q * 3 + 2] = cz[q];
      }
      if (cfg.heave !== undefined) {
        const L = liftAt(t + dt);
        for (let q = 0; q < N; q++)
          if (!S[q]) fr[q * 3 + 1] = L * (1 - 0.5 * near[q]) + cfg.heave * Math.max(-0.8, Math.min(0.8, cy[q]));
      }
      for (let m = 0; m < F.length; m++) {
        const q = F[m];
        for (const d of nb)
          if (S[q + d]) {
            fr[(q + d) * 3] = cx[q];
            fr[(q + d) * 3 + 1] = cy[q];
            fr[(q + d) * 3 + 2] = cz[q];
          }
      }
      frames.push({ t: t + dt, fr });
    }
  }
  const data = new Float32Array(frames.length * N * 3);
  frames.forEach((f, i) => data.set(f.fr, i * N * 3));
  const mean = new Float32Array(frames.length * 3);
  frames.forEach((f, m) => {
    let c = 0;
    for (let k = 3; k < nz - 3; k += 2)
      for (let j = ny - 8; j < ny - 3; j += 2)
        for (let i = 3; i < nx - 3; i += 2) {
          const q = id(i, j, k);
          if (S[q]) continue;
          for (let e = 0; e < 3; e++) mean[m * 3 + e] += f.fr[q * 3 + e];
          c++;
        }
    for (let e = 0; e < 3; e++) mean[m * 3 + e] /= Math.max(1, c);
  });
  return {
    o,
    h,
    n: [nx, ny, nz],
    t0: frames[0].t,
    dt: dt * every,
    nf: frames.length,
    data,
    mean,
    solid: S,
    crests: crests.length,
  };
}

export function sampler(R, H = null) {
  const {
      o,
      h,
      n: [nx, ny, nz],
      nf,
    } = R,
    N = nx * ny * nz,
    sz = nx * ny,
    all = H ? null : R.data;
  return (x, y, z, t, out = [0, 0, 0]) => {
    const data = H ? H.data : all;
    let gx = (x - o[0]) / h - 0.5,
      gy = (y - o[1]) / h - 0.5,
      gz = (z - o[2]) / h - 0.5;
    const out_ = Math.max(1 - gx, gx - (nx - 2), gy - (ny - 2), 1 - gz, gz - (nz - 2)) * h,
      far = R.mean ? Math.min(1, Math.max(0, (out_ + 0.5) / 2.5)) : 0;
    gx = Math.min(Math.max(gx, 1), nx - 2.01);
    gy = Math.min(Math.max(gy, 1), ny - 2.01);
    gz = Math.min(Math.max(gz, 1), nz - 2.01);
    const i = gx | 0,
      j = gy | 0,
      k = gz | 0,
      fx = gx - i,
      fy = gy - j,
      fz = gz - k;
    const ft = Math.min(Math.max((t - R.t0) / R.dt, 0), nf - 1.001),
      f0 = ft | 0,
      a = ft - f0;
    out[0] = out[1] = out[2] = 0;
    for (let c = 0; c < 8; c++) {
      const di = c & 1,
        dj = (c >> 1) & 1,
        dk = c >> 2,
        wt = (di ? fx : 1 - fx) * (dj ? fy : 1 - fy) * (dk ? fz : 1 - fz);
      const q = i + di + nx * (j + dj) + sz * (k + dk),
        A = (f0 * N + q) * 3,
        B = A + N * 3;
      if (!data) {
        const L = H.at(f0, q);
        for (let e = 0; e < 3; e++) out[e] += wt * (L[e] + (L[3 + e] - L[e]) * a);
        continue;
      }
      for (let e = 0; e < 3; e++) out[e] += wt * (data[A + e] + (data[B + e] - data[A + e]) * a);
    }
    if (far > 0)
      for (let e = 0; e < 3; e++) {
        const m = R.mean[f0 * 3 + e] + (R.mean[f0 * 3 + 3 + e] - R.mean[f0 * 3 + e]) * a;
        out[e] += (m - out[e]) * far;
      }
    return out;
  };
}
