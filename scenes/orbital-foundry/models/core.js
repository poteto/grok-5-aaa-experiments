//
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a, b) => len(sub(a, b));
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * t) : a + (b - a) * t);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;

export const FINISHES = [
  'paint-white',
  'paint-grey',
  'paint-safety',
  'paint-black',
  'mli-cloth',
  'mli-gold',
  'mli-silver',
  'anodised',
  'anodised-gold',
  'brushed',
  'steel',
  'furnace-alloy',
  'slag',
  'carbon',
  'radiator',
  'solar',
];
//
const AREAL = [25, 25, 40, 20, 6, 4, 4, 30, 30, 25, 120, 60, 400, 15, 8, 4];
export const SCALE = {
  deck: 3.0,
  hatch: [1.0, 2.0],
  window: [0.6, 0.9],
  rail: 0.04,
  railOffset: 0.12,
  railLen: 0.6,
  dockPort: 0.8,
  human: 1.8,
};

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

//
//
export function keys(K, mode = 'smooth') {
  const val = (i) => K[clamp(i, 0, K.length - 1)][1];
  const one = (k0, k1, k2, k3, t) => {
    if (mode === 'linear') return k1 + (k2 - k1) * t;
    if (mode === 'ease') return k1 + (k2 - k1) * t * t * (3 - 2 * t);
    //
    let m1 = (k2 - k0) * 0.5,
      m2 = (k3 - k1) * 0.5;
    const d = k2 - k1;
    if (d === 0) return k1;
    if (m1 * d < 0) m1 = 0;
    if (m2 * d < 0) m2 = 0;
    const lim = 3 * Math.abs(d);
    m1 = clamp(m1, -lim, lim);
    m2 = clamp(m2, -lim, lim);
    const t2 = t * t,
      t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * k2 + (t3 - t2) * m2;
  };
  return (t) => {
    if (t <= K[0][0]) return K[0][1];
    if (t >= K[K.length - 1][0]) return K[K.length - 1][1];
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1][0]) i++;
    const u = (t - K[i][0]) / (K[i + 1][0] - K[i][0]),
      a = val(i - 1),
      b = val(i),
      c = val(i + 1),
      d = val(i + 2);
    return Array.isArray(b) ? b.map((_, j) => one(a[j], b[j], c[j], d[j], u)) : one(a, b, c, d, u);
  };
}
//
export function spline(P, n = 8, closed = false) {
  const N = P.length,
    g = (i) => (closed ? P[(i + N) % N] : P[clamp(i, 0, N - 1)]),
    out = [];
  for (let i = 0; i < (closed ? N : N - 1); i++)
    for (let k = 0; k < n; k++) {
      const t = k / n,
        a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2);
      out.push(
        b.map(
          (_, j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3),
        ),
      );
    }
  if (!closed) out.push(P[N - 1].slice());
  return out;
}
//
export function fillet(P, r, n = 4, closed = false) {
  const N = P.length,
    out = [];
  for (let i = 0; i < N; i++) {
    if (!closed && (i === 0 || i === N - 1)) {
      out.push(P[i].slice());
      continue;
    }
    const a = P[(i + N - 1) % N],
      b = P[i],
      c = P[(i + 1) % N];
    const da = a.map((x, j) => x - b[j]),
      dc = c.map((x, j) => x - b[j]);
    const la = Math.hypot(...da),
      lc = Math.hypot(...dc);
    if (la < 1e-9 || lc < 1e-9) {
      out.push(b.slice());
      continue;
    }
    const cs = da.reduce((s, x, j) => s + x * dc[j], 0) / la / lc;
    const f = Math.min(typeof r === 'function' ? r(i) : r, la * 0.45, lc * 0.45);
    if (f <= 0 || cs < -0.995) {
      out.push(b.slice());
      continue;
    }
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      out.push(b.map((x, j) => x + (((1 - t) ** 2 * da[j]) / la) * f + ((t * t * dc[j]) / lc) * f));
    }
  }
  return out;
}
//
export function circle(r, n = 32, ry = r) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    o.push([r * Math.cos(a), ry * Math.sin(a)]);
  }
  return o;
}
//
export function superellipse(w, h, e = 3, n = 48, off = 0) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    o.push([(w / 2) * Math.sign(c) * Math.abs(c) ** (2 / e), (h / 2) * Math.sign(s) * Math.abs(s) ** (2 / e)]);
  }
  return o;
}
//
export function rrect(w, h, r, n = 4) {
  const R = Array.isArray(r) ? r : [r, r, r, r],
    o = [],
    C = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
  C.forEach(([sx, sy], k) => {
    const q = clamp(R[k], 1e-4, Math.min(w, h) / 2 - 1e-5),
      cx = sx * (w / 2 - q),
      cy = sy * (h / 2 - q);
    for (let i = 0; i <= n; i++) {
      const a = ((k + i / n) * Math.PI) / 2;
      o.push([cx + q * Math.cos(a), cy + q * Math.sin(a)]);
    }
  });
  return o;
}
//
export function resample(P, n, closed = true) {
  const Q = closed ? [...P, P[0]] : P,
    L = [0];
  for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(...Q[i].map((x, j) => x - Q[i - 1][j])));
  const T = L[L.length - 1],
    o = [];
  let k = 0;
  const m = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    const s = (T * i) / m;
    while (k < Q.length - 2 && L[k + 1] < s) k++;
    o.push(mix(Q[k], Q[k + 1], clamp((s - L[k]) / (L[k + 1] - L[k] || 1))));
  }
  return o;
}
export const area2 = (P) => {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
//
export function offset2(P, d) {
  const n = P.length,
    sg = area2(P) < 0 ? -1 : 1;
  const en = P.map((a, i) => {
    const b = P[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(sg * (b[1] - a[1])) / l, (-sg * (b[0] - a[0])) / l];
  });
  return P.map((p, i) => {
    const a = en[(i + n - 1) % n],
      b = en[i];
    let m = [a[0] + b[0], a[1] + b[1]];
    const l = Math.hypot(...m) || 1;
    m = [m[0] / l, m[1] / l];
    const k = d / Math.max(0.5, m[0] * a[0] + m[1] * a[1]);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });
}
export const xf2 = (P, sx = 1, sy = sx, tx = 0, ty = 0, rot = 0) => {
  const c = Math.cos(rot),
    s = Math.sin(rot);
  return P.map(([x, y]) => [tx + c * x * sx - s * y * sy, ty + s * x * sx + c * y * sy]);
};
//
export const PROFILE = {
  I: (w, h, t) => {
    const a = w / 2,
      b = h / 2,
      c = t / 2;
    return [
      [a, -b],
      [a, -b + t],
      [c, -b + t],
      [c, b - t],
      [a, b - t],
      [a, b],
      [-a, b],
      [-a, b - t],
      [-c, b - t],
      [-c, -b + t],
      [-a, -b + t],
      [-a, -b],
    ];
  },
  T: (w, h, t) => {
    const a = w / 2,
      b = h / 2,
      c = t / 2;
    return [
      [a, b - t],
      [a, b],
      [-a, b],
      [-a, b - t],
      [-c, b - t],
      [-c, -b],
      [c, -b],
      [c, b - t],
    ];
  },
  C: (w, h, t) => {
    const a = w / 2,
      b = h / 2;
    return [
      [a, -b],
      [a, -b + t],
      [-a + t, -b + t],
      [-a + t, b - t],
      [a, b - t],
      [a, b],
      [-a, b],
      [-a, -b],
    ];
  },
  chamfer: (w, h, c) => {
    const a = w / 2,
      b = h / 2;
    return [
      [a, -b + c],
      [a, b - c],
      [a - c, b],
      [-a + c, b],
      [-a, b - c],
      [-a, -b + c],
      [-a + c, -b],
      [a - c, -b],
    ];
  },
};
export function triangulate(P) {
  const idx = P.map((_, i) => i),
    out = [];
  if (area2(P) < 0) idx.reverse();
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 50000) {
    let cut = false;
    const n = idx.length;
    for (let i = 0; i < n; i++) {
      const a = idx[(i + n - 1) % n],
        b = idx[i],
        c = idx[(i + 1) % n];
      if (cr(P[a], P[b], P[c]) <= 1e-12) continue;
      if (
        idx.some(
          (j) =>
            j !== a &&
            j !== b &&
            j !== c &&
            cr(P[a], P[b], P[j]) >= 0 &&
            cr(P[b], P[c], P[j]) >= 0 &&
            cr(P[c], P[a], P[j]) >= 0,
        )
      )
        continue;
      out.push(a, b, c);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) {
      for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);
      return out;
    }
  }
  out.push(...idx);
  return out;
}

//
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const xd = (m, v) => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];
const xp = (m, v) => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2] + m[9],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2] + m[10],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2] + m[11],
];
const xmul = (a, b) => [
  ...xd(a, b.slice(0, 3)),
  ...xd(a, b.slice(3, 6)),
  ...xd(a, b.slice(6, 9)),
  ...xp(a, b.slice(9, 12)),
];
const det = (m) => dot(m.slice(0, 3), cross(m.slice(3, 6), m.slice(6, 9)));
function rotM(axis, a) {
  const [x, y, z] = norm(axis),
    c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c;
  return [
    t * x * x + c,
    t * x * y + s * z,
    t * x * z - s * y,
    t * x * y - s * z,
    t * y * y + c,
    t * y * z + s * x,
    t * x * z + s * y,
    t * y * z - s * x,
    t * z * z + c,
    0,
    0,
    0,
  ];
}
export function perp(d, hint = [0, 1, 0]) {
  let h = madd(hint, d, -dot(hint, d));
  if (len(h) < 1e-4) {
    const o = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    h = madd(o, d, -dot(o, d));
  }
  return norm(h);
}
function quat(m) {
  const x = norm(m.slice(0, 3)),
    y = norm(m.slice(3, 6)),
    z = cross(x, y);
  const tr = x[0] + y[1] + z[2];
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  } else if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  } else if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  } else {
    const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
    q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
  }
  return q;
}

//
const smin = (a, b, k) => {
  if (k <= 0) return Math.min(a, b);
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};
const F = (f, min, max) => ({ f, min, max });
export const sdf = {
  sphere: (c, r) =>
    F(
      (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r,
      c.map((v) => v - r),
      c.map((v) => v + r),
    ),
  //
  limb: (a, b, ra, rb = ra) => {
    const d = sub(b, a),
      L2 = dot(d, d) || 1e-9;
    return F(
      (x, y, z) => {
        const px = x - a[0],
          py = y - a[1],
          pz = z - a[2];
        const t = clamp((px * d[0] + py * d[1] + pz * d[2]) / L2);
        return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (ra + (rb - ra) * t);
      },
      [0, 1, 2].map((i) => Math.min(a[i] - ra, b[i] - rb)),
      [0, 1, 2].map((i) => Math.max(a[i] + ra, b[i] + rb)),
    );
  },
  //
  box: (c, s, r = 0) => {
    const h = s.map((v) => v / 2 - r);
    return F(
      (x, y, z) => {
        const qx = Math.abs(x - c[0]) - h[0],
          qy = Math.abs(y - c[1]) - h[1],
          qz = Math.abs(z - c[2]) - h[2];
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
      },
      c.map((v, i) => v - s[i] / 2),
      c.map((v, i) => v + s[i] / 2),
    );
  },
  //
  cyl: (a, b, r, round = 0) => {
    const d = sub(b, a),
      L = len(d),
      n = mul(d, 1 / L),
      c = mix(a, b, 0.5);
    return F(
      (x, y, z) => {
        const px = x - c[0],
          py = y - c[1],
          pz = z - c[2],
          t = px * n[0] + py * n[1] + pz * n[2];
        const q = Math.hypot(px - n[0] * t, py - n[1] * t, pz - n[2] * t) - r + round,
          w = Math.abs(t) - L / 2 + round;
        return Math.min(Math.max(q, w), 0) + Math.hypot(Math.max(q, 0), Math.max(w, 0)) - round;
      },
      [0, 1, 2].map((i) => Math.min(a[i], b[i]) - r),
      [0, 1, 2].map((i) => Math.max(a[i], b[i]) + r),
    );
  },
  torus: (c, axis, R, r) => {
    const n = norm(axis);
    return F(
      (x, y, z) => {
        const px = x - c[0],
          py = y - c[1],
          pz = z - c[2],
          t = px * n[0] + py * n[1] + pz * n[2];
        return Math.hypot(Math.hypot(px - n[0] * t, py - n[1] * t, pz - n[2] * t) - R, t) - r;
      },
      c.map((v) => v - R - r),
      c.map((v) => v + R + r),
    );
  },
  ellipsoid: (c, r) => {
    const m = Math.min(...r);
    return F(
      (x, y, z) => (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * m,
      c.map((v, i) => v - r[i]),
      c.map((v, i) => v + r[i]),
    );
  },
  //
  plane: (p, n) => {
    n = norm(n);
    return F(
      (x, y, z) => (x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2],
      [-1e9, -1e9, -1e9],
      [1e9, 1e9, 1e9],
    );
  },
  union: (k, ...S) => {
    S = S.flat();
    return F(
      (x, y, z) => {
        let d = 1e9;
        for (const s of S) d = smin(d, s.f(x, y, z), k);
        return d;
      },
      [0, 1, 2].map((i) => Math.min(...S.map((s) => s.min[i])) - k * 0.3),
      [0, 1, 2].map((i) => Math.max(...S.map((s) => s.max[i])) + k * 0.3),
    );
  },
  cut: (k, A, ...S) => {
    S = S.flat();
    return F(
      (x, y, z) => {
        let d = A.f(x, y, z);
        for (const s of S) d = -smin(-d, s.f(x, y, z), k);
        return d;
      },
      A.min,
      A.max,
    );
  },
  inter: (k, A, B) =>
    F(
      (x, y, z) => -smin(-A.f(x, y, z), -B.f(x, y, z), k),
      [0, 1, 2].map((i) => Math.max(A.min[i], B.min[i])),
      [0, 1, 2].map((i) => Math.min(A.max[i], B.max[i])),
    ),
  shell: (A, t) =>
    F(
      (x, y, z) => Math.abs(A.f(x, y, z)) - t,
      A.min.map((v) => v - t),
      A.max.map((v) => v + t),
    ),
  chain: (P, r0, r1 = r0) =>
    sdf.union(
      0,
      P.slice(1).map((p, i) =>
        sdf.limb(P[i], p, mix(r0, r1, i / (P.length - 1)), mix(r0, r1, (i + 1) / (P.length - 1))),
      ),
    ),
  mirror: (A, ax = 2) => {
    const lo = Math.min(A.min[ax], -A.max[ax]),
      mn = A.min.slice(),
      mx = A.max.slice();
    mn[ax] = lo;
    mx[ax] = -lo;
    return F(
      (x, y, z) => {
        const v = [x, y, z];
        v[ax] = Math.abs(v[ax]);
        return A.f(v[0], v[1], v[2]);
      },
      mn,
      mx,
    );
  },
};
const castCache = new Map();
function meshSdf(S, cell) {
  const pad = cell * 2,
    o = S.min.map((v) => v - pad),
    N = [0, 1, 2].map((i) => Math.ceil((S.max[i] + pad - o[i]) / cell) + 1);
  const [nx, ny, nz] = N,
    V = new Float32Array(nx * ny * nz).fill(NaN),
    f = S.f;
  //
  const B = 4;
  for (let bz = 0; bz < nz; bz += B)
    for (let by = 0; by < ny; by += B)
      for (let bx = 0; bx < nx; bx += B) {
        const d = f(o[0] + (bx + 1.5) * cell, o[1] + (by + 1.5) * cell, o[2] + (bz + 1.5) * cell),
          far = Math.abs(d) > cell * 6;
        for (let z = bz; z < Math.min(nz, bz + B); z++)
          for (let y = by; y < Math.min(ny, by + B); y++)
            for (let x = bx; x < Math.min(nx, bx + B); x++)
              V[x + nx * (y + ny * z)] = far ? d : f(o[0] + x * cell, o[1] + y * cell, o[2] + z * cell) || 1e-9;
      }
  const id = new Int32Array(nx * ny * nz).fill(-1),
    P = [],
    Nn = [],
    T = [],
    st = [1, nx, nx * ny];
  const E = [];
  for (let i = 0; i < 8; i++) for (let a = 0; a < 3; a++) if (!(i & (1 << a))) E.push([i, i | (1 << a)]);
  const off = [...Array(8)].map((_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]),
    cv = new Float64Array(8);
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const g = x + nx * (y + ny * z);
        let mask = 0;
        for (let i = 0; i < 8; i++) {
          cv[i] = V[g + off[i][0] + nx * (off[i][1] + ny * off[i][2])];
          if (cv[i] < 0) mask |= 1 << i;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0,
          sy = 0,
          sz = 0,
          c = 0;
        for (const [a, b] of E)
          if (cv[a] < 0 !== cv[b] < 0) {
            const t = cv[a] / (cv[a] - cv[b]);
            sx += off[a][0] + (off[b][0] - off[a][0]) * t;
            sy += off[a][1] + (off[b][1] - off[a][1]) * t;
            sz += off[a][2] + (off[b][2] - off[a][2]) * t;
            c++;
          }
        let p = [o[0] + (x + sx / c) * cell, o[1] + (y + sy / c) * cell, o[2] + (z + sz / c) * cell];
        const e = cell * 0.35,
          gr = () =>
            norm([
              f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]),
              f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]),
              f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e),
            ]);
        let n = gr();
        for (let it = 0; it < 2; it++) {
          p = madd(p, n, -clamp(f(...p), -cell * 0.5, cell * 0.5));
          n = gr();
        }
        const me = (id[g] = P.length / 3);
        P.push(...p);
        Nn.push(...n);
        const cc = [x, y, z];
        for (let a = 0; a < 3; a++) {
          if (cv[0] < 0 === cv[1 << a] < 0) continue;
          const u = (a + 1) % 3,
            v = (a + 2) % 3;
          if (!cc[u] || !cc[v]) continue;
          const q = [me, id[g - st[u]], id[g - st[u] - st[v]], id[g - st[v]]];
          if (q.some((w) => w < 0)) continue;
          if (cv[0] < 0) T.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else T.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
      }
  return { P, N: Nn, T };
}

//
const LODF = [1, 0.55, 0.3];
export class Builder {
  //
  constructor(name, { lod = 0, seed = 1, size = 10, minFeature } = {}) {
    this.name = name;
    this.lod = lod;
    this.q = LODF[lod] ?? 0.3;
    this.r = rng(seed * 7919 + 13);
    this.size = size;
    this.minF = minFeature ?? (lod === 0 ? 0 : size * [0, 0.004, 0.015][Math.min(lod, 2)]);
    this.P = [];
    this.N = [];
    this.U = [];
    this.E = [];
    this.ID = [];
    this.T = [];
    this.parts = [];
    this.joints = [];
    this.sockets = [];
    this.zones = [];
    this.lights = [];
    this.views = [];
    this.shapes = {};
    this.meta = {};
    this.bodyDef = {};
    this.m = I3;
    this.stack = [];
    this.group = 'root';
    this.keep = false;
    this.tagged = false;
    this.cache = new Map();
    this.mat('paint-grey');
  }
  seg(n, min = 4) {
    return Math.max(min, Math.round(n * this.q));
  }
  //
  push() {
    this.stack.push(this.m);
    return this;
  }
  pop() {
    this.m = this.stack.pop();
    return this;
  }
  move(x, y, z) {
    if (Array.isArray(x)) [x, y, z] = x;
    this.m = xmul(this.m, [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z]);
    return this;
  }
  turn(axis, a) {
    this.m = xmul(this.m, rotM(axis, a));
    return this;
  }
  scale(x, y = x, z = x) {
    this.m = xmul(this.m, [x, 0, 0, 0, y, 0, 0, 0, z, 0, 0, 0]);
    return this;
  }
  with(fn) {
    this.push();
    const d = this.def,
      g = this.group;
    fn(this);
    this.def = d;
    this.group = g;
    return this.pop();
  }
  at(p, fn) {
    return this.with(() => {
      this.move(p);
      fn(this);
    });
  }
  //
  frame(o, yDir, zHint = [0, 0, 1]) {
    const y = norm(yDir),
      z = perp(y, zHint),
      x = cross(y, z);
    this.m = xmul(this.m, [...x, ...y, ...z, ...o]);
    return this;
  }
  on(o, yDir, fn, zHint) {
    return this.with(() => {
      this.frame(o, yDir, zHint);
      fn(this);
    });
  }
  along(a, b, fn, zHint) {
    return this.on(a, sub(b, a), () => fn(dist(a, b)), zHint);
  } //
  //
  both(ax, fn) {
    fn(1);
    this.with(() => {
      const s = [1, 1, 1];
      s[ax] = -1;
      this.scale(...s);
      fn(-1);
    });
    return this;
  }
  radial(n, fn, a0 = 0) {
    for (let i = 0; i < n; i++)
      this.with(() => {
        this.turn([0, 1, 0], a0 + (i / n) * TAU);
        fn(i);
      });
    return this;
  } //
  W(p) {
    return xp(this.m, p);
  }
  D(d) {
    return norm(xd(this.m, d));
  }
  //
  mat(finish, o = {}) {
    const id = typeof finish === 'number' ? finish : FINISHES.indexOf(finish);
    if (id < 0) throw new Error('unknown finish ' + finish);
    this.def = {
      id,
      age: o.age ?? this.baseAge ?? 0.3,
      contact: o.contact ?? 0.05,
      tint: o.tint ?? [1, 1, 1],
      emit: o.emit ?? [0, 0, 0],
      role: o.role ?? null,
      flags: o.flags ?? 8,
      name: o.name ?? '',
      keep: !!o.keep,
      areal: o.areal,
    };
    return this;
  }
  use(finish, o, fn) {
    if (!fn) {
      fn = o;
      o = {};
    }
    const d = this.def;
    this.mat(finish, o);
    fn(this);
    this.def = d;
    return this;
  }
  glass(glow = 0, col = [1, 0.8, 0.55]) {
    return this.mat('paint-black', { role: glow > 0 ? 'window' : 'glass', emit: mul(col, glow), name: 'glazing' });
  }
  lamp(col = [1, 0.95, 0.9], k = 8) {
    return this.mat('paint-white', { role: 'lamp', emit: mul(col, k), name: 'lamp' });
  }
  _part(flags = 0, ext = [0, 0]) {
    const d = this.def;
    const p = {
      id: this.parts.length,
      name: d.name || `${this.group}.${FINISHES[d.id]}`,
      group: this.group,
      finish: FINISHES[d.id],
      finishId: d.id,
      emit: d.emit,
      role: d.role,
      tint: d.tint,
      age: d.age,
      contact: d.contact,
      seed: this.r(),
      flags: d.flags | flags,
      extent: ext,
      start: this.T.length,
      count: 0,
      v0: this.ID.length,
      areal: d.areal ?? AREAL[d.id],
      keep: d.keep,
    };
    this.parts.push(p);
    this.cur = p;
    this.flip = det(this.m) < 0;
    return p;
  }
  _v(p, n, u = 0, v = 0, e = 100) {
    const m = this.m;
    this.P.push(
      m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9],
      m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10],
      m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11],
    );
    const a = m[0] * n[0] + m[3] * n[1] + m[6] * n[2],
      b = m[1] * n[0] + m[4] * n[1] + m[7] * n[2],
      c = m[2] * n[0] + m[5] * n[1] + m[8] * n[2],
      l = Math.hypot(a, b, c) || 1;
    this.N.push(a / l, b / l, c / l);
    this.U.push(u, v);
    this.E.push(e);
    return this.ID.push(this.cur.id) - 1;
  }
  _t(a, b, c) {
    if (this.flip) this.T.push(a, c, b);
    else this.T.push(a, b, c);
    this.cur.count += 3;
  }
  //
  //
  //
  // cut(i,j,center)->true removes cell. closedSolid caps? handled by callers.
  skin(G, o = {}) {
    const nj = G.length,
      ni = G[0].length,
      wi = !!o.wrapI,
      wj = !!o.wrapJ,
      ci = wi ? ni : ni - 1,
      cj = wj ? nj : nj - 1;
    const crease = Math.cos(o.crease ?? 0.7);
    const pt = (i, j) => G[(j + nj) % nj][(i + ni) % ni];
    const fn = new Array(ci * cj);
    let sg = o.flip ? -1 : 1;
    for (let j = 0; j < cj; j++)
      for (let i = 0; i < ci; i++)
        fn[j * ci + i] = cross(sub(pt(i + 1, j + 1), pt(i, j)), sub(pt(i, j + 1), pt(i + 1, j)));
    if (o.solid) {
      //
      let c = [0, 0, 0],
        k = 0;
      for (const r of G)
        for (const p of r) {
          c = add(c, p);
          k++;
        }
      c = mul(c, 1 / k);
      let vol = 0;
      for (let j = 0; j < cj; j++) for (let i = 0; i < ci; i++) vol += dot(fn[j * ci + i], sub(pt(i, j), c));
      if (vol < 0) sg = -sg;
    } else if (o.away) {
      let vol = 0;
      for (let j = 0; j < cj; j++) for (let i = 0; i < ci; i++) vol += dot(fn[j * ci + i], sub(pt(i, j), o.away));
      if (vol < 0) sg = -sg;
    }
    const tot = new Array(ci * cj);
    for (let k = 0; k < fn.length; k++) tot[k] = len(fn[k]) > 1e-14 ? mul(norm(fn[k]), sg) : null;
    const U = [0],
      V = [0];
    const mj = nj >> 1,
      mi = ni >> 1;
    for (let i = 0; i < ci; i++)
      U.push(
        U[i] +
          (o.uAt
            ? o.uAt(i)
            : Math.max(
                dist(pt(i, mj), pt(i + 1, mj)),
                dist(pt(i, 0), pt(i + 1, 0)),
                dist(pt(i, nj - 1), pt(i + 1, nj - 1)),
              )),
      );
    for (let j = 0; j < cj; j++)
      V.push(V[j] + (o.vAt ? o.vAt(j) : 0.5 * (dist(pt(mi, j), pt(mi, j + 1)) + dist(pt(0, j), pt(0, j + 1)))));
    if (!o.merge) this._part(o.flags ?? 2, [U[ci], V[cj]]);
    //
    const folds = (cnt, wrap, get, arc) => {
      const L = [];
      if (!wrap) L.push(0, arc[cnt]);
      for (let k = wrap ? 0 : 1; k < cnt; k++) if (get(k)) L.push(arc[k]);
      return wrap ? [...L, ...L.map((x) => x + arc[cnt]), ...L.map((x) => x - arc[cnt])] : L;
    };
    const fj = folds(
      cj,
      wj,
      (k) => {
        const A = tot[((k + cj - 1) % cj) * ci + (ci >> 1)],
          B = tot[k * ci + (ci >> 1)];
        return A && B && dot(A, B) < 0.93;
      },
      V,
    );
    const fi = folds(
      ci,
      wi,
      (k) => {
        const r = (cj >> 1) * ci,
          A = tot[r + ((k + ci - 1) % ci)],
          B = tot[r + k];
        return A && B && dot(A, B) < 0.93;
      },
      U,
    );
    const near = (L, s) => {
      let m = 100;
      for (const x of L) m = Math.min(m, Math.abs(x - s));
      return m;
    };
    const EU = o.noEdge ? U.map(() => 100) : U.map((s) => near(fi, s)),
      EV = o.noEdge ? V.map(() => 100) : V.map((s) => near(fj, s));
    const cell = (i, j) => {
      if (wi) i = (i + ci) % ci;
      else if (i < 0 || i >= ci) return null;
      if (wj) j = (j + cj) % cj;
      else if (j < 0 || j >= cj) return null;
      return tot[j * ci + i];
    };
    const made = new Map();
    const corner = (i, j, ref) => {
      let i0 = i,
        j0 = j;
      const key = j0 * (ci + 1) + i0;
      let lst = made.get(key);
      if (!lst) made.set(key, (lst = []));
      for (const [n, id, acc] of lst) if (acc.includes(ref)) return id;
      let n = [0, 0, 0];
      const acc = [ref];
      for (const [a, b] of [
        [-1, -1],
        [0, -1],
        [-1, 0],
        [0, 0],
      ]) {
        const c = cell(i0 + a, j0 + b);
        if (c && dot(c, ref) >= crease) {
          n = add(n, c);
          acc.push(c);
        }
      }
      n = norm(n);
      const q = lst.find((e) => dot(e[0], n) > 0.9995);
      if (q) {
        q[2].push(ref);
        return q[1];
      }
      const id = this._v(pt(i0, j0), n, U[i0], V[j0], o.noEdge ? 100 : Math.min(EU[i0], EV[j0]));
      lst.push([n, id, acc]);
      return id;
    };
    for (let j = 0; j < cj; j++)
      for (let i = 0; i < ci; i++) {
        const f = tot[j * ci + i];
        if (!f) continue;
        if (o.cut && o.cut(i, j, mix(pt(i, j), pt(i + 1, j + 1), 0.5))) continue;
        const a = corner(i, j, f),
          b = corner(i + 1, j, f),
          c = corner(i + 1, j + 1, f),
          d = corner(i, j + 1, f);
        if (sg > 0) {
          this._t(a, b, c);
          this._t(a, c, d);
        } else {
          this._t(a, c, b);
          this._t(a, d, c);
        }
      }
    this.lastSign = sg;
    return this;
  }
  //
  surface(f, nu, nv, o = {}) {
    nu = this.seg(nu, 1);
    nv = this.seg(nv, 1);
    const G = [];
    const cu = o.wrapI ? nu : nu + 1;
    for (let j = 0; j <= (o.wrapJ ? nv - 1 : nv); j++) {
      const r = [];
      for (let i = 0; i < cu; i++) r.push(f(i / nu, j / nv));
      G.push(r);
    }
    return o.thick ? this.shell(G, o.thick, o) : this.skin(G, o);
  }
  //
  shell(G, t, o = {}) {
    const nj = G.length,
      ni = G[0].length,
      wi = !!o.wrapI,
      ci = wi ? ni : ni - 1,
      cj = nj - 1;
    const pt = (i, j) => G[clamp(j, 0, nj - 1)][wi ? (i + ni) % ni : clamp(i, 0, ni - 1)];
    const VN = G.map((r, j) =>
      r.map((_, i) => norm(cross(sub(pt(i + 1, j), pt(i - 1, j)), sub(pt(i, j + 1), pt(i, j - 1))))),
    );
    let sg = o.flip ? -1 : 1;
    if (o.away) {
      let s = 0;
      G.forEach((r, j) => r.forEach((p, i) => (s += dot(VN[j][i], sub(p, o.away)))));
      if (s < 0) sg = -sg;
    } else if (wi) {
      let s = 0;
      G.forEach((r, j) => {
        const c = mul(r.reduce(add), 1 / ni);
        r.forEach((p, i) => (s += dot(VN[j][i], sub(p, c))));
      });
      if (s < 0) sg = -sg;
    }
    const keep = [];
    for (let j = 0; j < cj; j++) {
      keep.push([]);
      for (let i = 0; i < ci; i++) keep[j].push(!(o.cut && o.cut(i, j, mix(pt(i, j), pt(i + 1, j + 1), 0.5))));
    }
    const has = (i, j) => j >= 0 && j < cj && (wi || (i >= 0 && i < ci)) && keep[j][(i + ci) % ci];
    const H = G.map((r, j) => r.map((p, i) => madd(p, VN[j][i], -t * sg)));
    const cut = (i, j) => !keep[j][i];
    this.skin(G, { wrapI: wi, crease: o.crease, flip: sg < 0, cut, flags: o.flags });
    if (o.inner) {
      const d = this.def;
      this.mat(o.inner, o.innerOpts || {});
      this.skin(H, { wrapI: wi, crease: o.crease, flip: sg > 0, cut, noEdge: true });
      this.def = d;
    } else this.skin(H, { wrapI: wi, crease: o.crease, flip: sg > 0, cut, merge: true, noEdge: true });
    if (o.inner) {
      /*                    */ this._part(0);
    }
    const GI = (i, j) => G[j][i % ni],
      HI = (i, j) => H[j][i % ni];
    const rim = (i0, j0, i1, j1, inside) => {
      const a = GI(i0, j0),
        b = GI(i1, j1),
        c = HI(i1, j1),
        d = HI(i0, j0);
      let n = norm(cross(sub(b, a), sub(d, a)));
      const L = dist(a, b);
      if (L < 1e-9) return;
      let fl = false;
      if (dot(n, sub(a, inside)) < 0) {
        fl = true;
        n = mul(n, -1);
      }
      const A = this._v(a, n, 0, 0, 0),
        B = this._v(b, n, L, 0, 0),
        C = this._v(c, n, L, t, 0),
        D = this._v(d, n, 0, t, 0);
      if (fl) {
        this._t(A, C, B);
        this._t(A, D, C);
      } else {
        this._t(A, B, C);
        this._t(A, C, D);
      }
    };
    for (let j = 0; j < cj; j++)
      for (let i = 0; i < ci; i++)
        if (keep[j][i]) {
          const c = mix(GI(i, j), GI(i + 1, j + 1), 0.5);
          if (!has(i, j - 1)) rim(i, j, i + 1, j, c);
          if (!has(i, j + 1)) rim(i, j + 1, i + 1, j + 1, c);
          if (!has(i - 1, j)) rim(i, j, i, j + 1, c);
          if (!has(i + 1, j)) rim(i + 1, j, i + 1, j + 1, c);
        }
    return this;
  }
  //
  cap(L, out, merge = true, o = {}) {
    if (!merge) this._part();
    const c = mul(L.reduce(add), 1 / L.length);
    const u = perp(out, [1, 0, 0]),
      v = cross(out, u);
    const P2 = L.map((p) => [dot(p, u), dot(p, v)]);
    let n = [0, 0, 0];
    for (let i = 0; i < L.length; i++) n = add(n, cross(sub(L[i], c), sub(L[(i + 1) % L.length], c)));
    if (len(n) < 1e-12) return this;
    n = dot(n, out) < 0 ? mul(norm(n), -1) : norm(n);
    const base = this.ID.length;
    L.forEach((p, i) => this._v(p, n, P2[i][0], P2[i][1], o.edge ?? 0));
    const T = triangulate(P2);
    for (let i = 0; i < T.length; i += 3) this._t(base + T[i], base + T[i + 1], base + T[i + 2]); //
    return this;
  }
  //
  loft(R, o = {}) {
    if (o.thick) return this.shell(R, o.thick, { ...o, wrapI: true });
    const cen = (r) => mul(r.reduce(add), 1 / r.length);
    let c0 = cen(R[0]),
      c1 = cen(R[R.length - 1]);
    //
    const C = R.map(cen);
    let s = 0;
    const nj = R.length;
    for (let j = 0; j < (o.wrapJ ? nj : nj - 1); j++) {
      const n = R[j].length,
        d = sub(C[(j + 1) % nj], C[j]);
      for (let i = 0; i < n; i++) s += dot(cross(sub(R[j][i], C[j]), sub(R[j][(i + 1) % n], C[j])), d);
    }
    this.skin(R, {
      wrapI: true,
      wrapJ: !!o.wrapJ,
      crease: o.crease,
      flip: s < 0 !== !!o.flip,
      flags: o.flags,
      cut: o.cut,
      noEdge: o.noEdge,
    });
    if (!o.wrapJ && o.caps !== false) {
      this.cap(R[0], norm(sub(c0, cen(R[Math.min(1, R.length - 1)]))));
      this.cap(R[R.length - 1], norm(sub(c1, cen(R[R.length - 2]))));
    }
    return this;
  }
  //
  hull(x0, x1, n, sec, o = {}) {
    n = this.seg(n, 2);
    const R = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        x = x0 + (x1 - x0) * t;
      R.push(sec(x, t).map(([a, b]) => [x, b, a]));
    }
    return this.loft(R, o);
  }
  //
  sampler(x0, x1, sec) {
    const P = (x, s) => {
      const S = sec(x, (x - x0) / (x1 - x0));
      const n = S.length,
        f = (((s % 1) + 1) % 1) * n,
        i = Math.floor(f),
        q = mix(S[i], S[(i + 1) % n], f - i);
      return [x, q[1], q[0]];
    };
    const e = (x1 - x0) * 0.002;
    return {
      P,
      at: (x, s) => {
        const p = P(x, s),
          a = sub(P(Math.min(x + e, x1), s), P(Math.max(x - e, x0), s)),
          b = sub(P(x, s + 0.004), P(x, s - 0.004));
        let n = norm(cross(a, b));
        const S = sec(x, (x - x0) / (x1 - x0));
        const c = S.reduce((m, q) => [m[0] + q[0] / S.length, m[1] + q[1] / S.length], [0, 0]);
        if (dot(n, [0, p[1] - c[1], p[2] - c[0]]) < 0) n = mul(n, -1);
        return { p, n };
      },
    };
  }
  //
  sweep(path, prof, o = {}) {
    if (o.smooth) path = spline(path, this.seg(o.smooth === true ? 6 : o.smooth, 2), !!o.closed);
    const n = path.length,
      L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + dist(path[i], path[i - 1]));
    const T = (i) =>
      o.closed
        ? norm(sub(path[(i + 1) % n], path[(i + n - 1) % n]))
        : norm(sub(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]));
    let up = o.up || [0, 1, 0];
    if (typeof up !== 'function' && Math.abs(dot(norm(up), T(0))) > 0.95)
      up = Math.abs(T(0)[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const R = [];
    let u = typeof up === 'function' ? up(path[0], 0) : up;
    for (let i = 0; i < n; i++) {
      const t = T(i),
        s = L[i] / (L[n - 1] || 1);
      u = perp(t, typeof up === 'function' ? up(path[i], i) : u);
      let x = cross(t, u),
        y = u;
      if (o.twist) {
        const a = o.twist(s),
          c = Math.cos(a),
          d = Math.sin(a);
        [x, y] = [add(mul(x, c), mul(y, d)), add(mul(y, c), mul(x, -d))];
      }
      let k = o.scale ? o.scale(s, i) : 1;
      let kx = Array.isArray(k) ? k[0] : k,
        ky = Array.isArray(k) ? k[1] : k,
        mit = 1,
        md = null;
      if (!o.smooth && (o.closed || (i > 0 && i < n - 1))) {
        const a = norm(sub(path[i], path[(i + n - 1) % n])),
          b = norm(sub(path[(i + 1) % n], path[i]));
        const cs = Math.max(0.5, dot(a, t));
        md = madd(a, b, -1);
        if (len(md) > 1e-5 && cs < 0.9999) {
          md = norm(md);
          mit = 1 / cs - 1;
        }
      }
      const pr = typeof prof === 'function' ? prof(s, i) : prof;
      R.push(
        pr.map(([a, b]) => {
          let q = add(mul(x, a * kx), mul(y, b * ky));
          if (md && mit) q = madd(q, md, dot(q, md) * mit);
          return add(path[i], q);
        }),
      );
    }
    return this.loft(R, { ...o, wrapJ: !!o.closed });
  }
  tube(path, r, o = {}) {
    const n = o.n ?? this.seg(12, 5);
    const f = typeof r === 'function' ? r : null;
    return this.sweep(path, circle(f ? 1 : r, n), {
      smooth: o.smooth ?? path.length > 2,
      scale: f ? (t) => f(t) : undefined,
      crease: 1.3,
      ...o,
      ...(f ? { scale: (t) => f(t) } : {}),
    });
  }
  //
  lathe(prof, o = {}) {
    let P = prof;
    if (o.round && this.lod < 2) P = fillet(P, o.round, this.lod ? 2 : (o.rn ?? 3));
    if (o.smooth) P = spline(P, this.seg(o.smooth, 2));
    P = P.map((p) => [Math.max(0, p[0]), p[1]]);
    const rmax = Math.max(...P.map((p) => p[0]));
    const a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      full = a1 - a0 > TAU - 1e-6;
    const auto = clamp(Math.round(24 + 40 * Math.sqrt((rmax / this.size) * 4)), 12, 72);
    const n = Math.max(6, Math.round((o.n ? this.seg(o.n, Math.min(o.n, 6)) : this.seg(auto, 8)) * ((a1 - a0) / TAU))),
      sx = o.sx ?? 1,
      sz = o.sz ?? 1;
    const warp = (r, y, a) => (o.warp ? o.warp(r, y, a) : [r * Math.cos(a) * sx, y, -r * Math.sin(a) * sz]);
    if (o.thick) {
      const G = P.map(([r, y]) => [...Array(full ? n : n + 1)].map((_, i) => warp(r, y, a0 + ((a1 - a0) * i) / n)));
      return this.shell(G, o.thick, { ...o, wrapI: full });
    }
    //
    const D = [],
      A = [0];
    for (let i = 0; i < P.length - 1; i++) {
      const dx = P[i + 1][0] - P[i][0],
        dy = P[i + 1][1] - P[i][1],
        l = Math.hypot(dx, dy);
      D.push(l > 1e-10 ? [dx / l, dy / l, l] : null);
      A.push(A[i] + l);
    }
    const cr = o.crease ?? 0.7,
      turn = (i) =>
        i <= 0 || i >= P.length - 1 || !D[i - 1] || !D[i] ? 9 : D[i - 1][0] * D[i][1] - D[i - 1][1] * D[i][0];
    const ang = (i) => Math.acos(clamp(D[i - 1][0] * D[i][0] + D[i - 1][1] * D[i][1], -1, 1));
    const folds = [];
    for (let i = 1; i < P.length - 1; i++) if (D[i - 1] && D[i] && turn(i) > 0 && ang(i) > 0.25) folds.push(A[i]);
    this._part(2, [rmax * (a1 - a0), A[A.length - 1]]);
    const ed = (s) => {
      let m = 100;
      for (const f of folds) m = Math.min(m, Math.abs(f - s));
      return m;
    };
    let st = 0;
    for (let i = 1; i < P.length; i++) {
      if (i < P.length - 1 && D[i - 1] && D[i] && ang(i) <= cr) continue;
      if (!D[st] && i === st + 1) {
        st = i;
        continue;
      }
      const base = this.ID.length;
      for (let k = st; k <= i; k++) {
        let dx = 0,
          dy = 0;
        for (const q of [k - 1, k])
          if (q >= st && q < i && D[q]) {
            dx += D[q][0];
            dy += D[q][1];
          }
        for (let s = 0; s <= n; s++) {
          const a = a0 + ((a1 - a0) * s) / n,
            c = Math.cos(a),
            sn = Math.sin(a),
            [r, y] = P[k];
          let p = warp(r, y, a),
            nn;
          if (o.warp) {
            const e = 0.01,
              da = sub(warp(r, y, a + e), warp(r, y, a - e)),
              l = Math.hypot(dx, dy),
              h = rmax * 0.01,
              db = sub(warp(r + (dx / l) * h, y + (dy / l) * h, a), warp(r - (dx / l) * h, y - (dy / l) * h, a));
            nn = norm(r < 1e-6 ? [0, -dx, 0] : cross(da, db));
          } else nn = [(c * dy) / sx, -dx, (-sn * dy) / sz];
          this._v(p, nn, (a - a0) * rmax, A[k] - A[st], ed(A[k]));
        }
      }
      for (let k = 0; k < i - st; k++)
        for (let s = 0; s < n; s++) {
          const a = base + k * (n + 1) + s,
            b = a + 1,
            c = a + n + 1,
            d = c + 1;
          this._t(a, b, d);
          this._t(a, d, c);
        }
      st = i;
    }
    if (!full && o.caps !== false)
      for (const [a, sgn] of [
        [a0, -1],
        [a1, 1],
      ]) {
        const L = P.map(([r, y]) => warp(r, y, a));
        this.cap(L, mul([-Math.sin(a), 0, -Math.cos(a)], sgn));
      }
    return this;
  }
  cyl(r, y0, y1, o = {}) {
    const b = this.lod > 1 ? 0 : (o.b ?? Math.min(r * 0.1, (y1 - y0) * 0.2));
    return this.lathe(
      [
        [0, y0],
        [r, y0],
        [r, y1],
        [0, y1],
      ],
      { round: b, rn: 2, ...o },
    );
  }
  ring(ri, ro, y0, y1, o = {}) {
    const b = this.lod > 1 ? 0 : (o.b ?? Math.min(ro - ri, y1 - y0) * 0.15);
    return this.lathe(
      [
        [ri + b, y0],
        [ro, y0],
        [ro, y1],
        [ri, y1],
        [ri, y0],
        [ri + b, y0],
      ],
      { round: b, rn: 2, ...o },
    );
  }
  sphere(c, r, o = {}) {
    const n = this.seg(o.n ?? 32, 8),
      P = [];
    const sy = o.sy ?? 1;
    const h = Math.max(4, n >> 1);
    for (let i = 0; i <= h; i++) {
      const t = -Math.PI / 2 + (Math.PI * i) / h;
      P.push([r * Math.cos(t), r * Math.sin(t) * sy]);
    }
    return this.at(c, () => this.lathe(P, { crease: 1.3, ...o }));
  }
  torus(R, r, o = {}) {
    const k = this.seg(o.k ?? 14, 6),
      P = [];
    for (let i = 0; i <= k; i++) {
      const t = -Math.PI / 2 + (TAU * i) / k;
      P.push([R + r * Math.cos(t), (o.y ?? 0) + r * Math.sin(t) * (o.sy ?? 1)]);
    }
    return this.lathe(P, { crease: 1.3, ...o });
  }
  //
  rod(a, b, r0, r1 = r0, o = {}) {
    return this.along(a, b, (L) =>
      this.lathe(
        [
          [0, 0],
          [r0, 0],
          [r1, L],
          [0, L],
        ],
        { n: o.n ?? 12, ...o },
      ),
    );
  }
  //
  girder(a, b, w, h, o = {}) {
    const L = dist(a, b);
    if (L < 1e-6) return this;
    const d = mul(sub(b, a), 1 / L),
      kind = o.kind ?? (this.lod > 0 || Math.max(w, h) < this.size * 0.004 ? 'box' : 'I');
    const t = o.t ?? Math.min(w, h) * 0.18;
    const pr =
      kind === 'I'
        ? PROFILE.I(w, h, t)
        : kind === 'T'
          ? PROFILE.T(w, h, t)
          : kind === 'C'
            ? PROFILE.C(w, h, t)
            : this.lod > 1
              ? [
                  [w / 2, -h / 2],
                  [w / 2, h / 2],
                  [-w / 2, h / 2],
                  [-w / 2, -h / 2],
                ]
              : PROFILE.chamfer(w, h, Math.min(w, h) * 0.12);
    const fl = o.flare ?? 0,
      k1 = o.taper ?? 1;
    if (!fl)
      return this.sweep([a, b], pr, { up: o.up, crease: 0.5, scale: k1 === 1 ? undefined : (s) => [1, mix(1, k1, s)] });
    const e = Math.min(0.3, (o.flareLen ?? h * 1.5) / L),
      S = [0, e * 0.4, e, 1 - e, 1 - e * 0.4, 1];
    return this.sweep(
      S.map((s) => madd(a, d, s * L)),
      pr,
      {
        up: o.up,
        crease: 0.5,
        scale: (s) => {
          const q = 1 + fl * (1 - smooth(0, e, Math.min(s, 1 - s)));
          return [1 + (q - 1) * 0.5, q * mix(1, k1, s)];
        },
      },
    );
  }
  //
  box(c, s, r, o = {}) {
    if (Array.isArray(s) === false) throw new Error('box(c,[sx,sy,sz],r)');
    const h = s.map((v) => v / 2),
      mn = Math.min(...s);
    if (r === undefined) r = mn * 0.08;
    r = Math.min(r, mn * 0.49);
    const nb = r <= 1e-6 || this.lod > 1 || o.cheap ? 0 : this.lod ? 1 : (o.nb ?? (r < this.size * 0.0015 ? 1 : 2));
    if (!nb) r = 0;
    this._part(0, [
      Math.max(...s),
      Math.min(
        ...s
          .slice()
          .sort((a, b) => b - a)
          .slice(0, 2),
      ),
    ]);
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        let ia = (ax + 1) % 3,
          ib = (ax + 2) % 3;
        if (sg < 0) [ia, ib] = [ib, ia];
        const smp = (H) => {
          const e = [];
          for (let k = 1; k <= nb; k++) e.push(H + r * Math.tan(((k / nb) * Math.PI) / 4));
          return [...e.map((x) => -x).reverse(), -H, H, ...e];
        };
        const A = smp(h[ia] - r),
          B = smp(h[ib] - r),
          base = this.ID.length;
        for (const t of B)
          for (const u of A) {
            const q = [0, 0, 0];
            q[ax] = sg * h[ax];
            q[ia] = u;
            q[ib] = t;
            let n = [0, 0, 0],
              p = q;
            if (r) {
              const k = q.map((v, j) => clamp(v, -(h[j] - r), h[j] - r));
              n = norm(sub(q, k));
              p = madd(k, n, r);
            } else n[ax] = sg;
            this._v(
              add(p, c),
              n,
              u + h[ia],
              t + h[ib],
              Math.max(0, Math.min(h[ia] - Math.abs(u), h[ib] - Math.abs(t))),
            );
          }
        const w = A.length;
        for (let j = 0; j < B.length - 1; j++)
          for (let i = 0; i < w - 1; i++) {
            const a = base + j * w + i;
            this._t(a, a + 1, a + w + 1);
            this._t(a, a + w + 1, a + w);
          }
      }
    return this;
  }
  //
  wedge(x0, x1, w0, h0, w1, h1, o = {}) {
    const c = o.c ?? Math.min(w0, h0, w1, h1) * 0.15,
      y0 = o.y0 ?? 0,
      y1 = o.y1 ?? y0,
      z0 = o.z0 ?? 0,
      z1 = o.z1 ?? z0;
    const S = (k) => {
      const t = k,
        w = mix(w0, w1, t),
        h = mix(h0, h1, t);
      return PROFILE.chamfer(w, h, c).map(([a, b]) => [mix(x0, x1, t), mix(y0, y1, t) + b, mix(z0, z1, t) + a]);
    };
    return this.loft([S(0), S(1)], { crease: 0.5, flags: 0 });
  }
  //
  extrude(O, z0, z1, o = {}) {
    if (area2(O) < 0) O = O.slice().reverse();
    let b = this.lod > 1 ? 0 : Math.min(o.b ?? 0, (z1 - z0) * 0.45);
    const R = [];
    const ring = (P, z) => P.map(([x, y]) => [x, y, z]);
    if (o.draft) {
      const Q = offset2(O, -o.draft);
      return this.loft([ring(O, z0), ring(Q, z1)], { crease: o.crease ?? 0.6, flags: 0 });
    }
    if (b > 0) {
      const nb = o.nb ?? (o.round ? 3 : 1),
        prof = [];
      for (let k = 0; k <= nb; k++) {
        const a = ((k / nb) * Math.PI) / 2;
        prof.push(
          o.round || nb > 1 ? [b * (1 - Math.sin(a)), b * (1 - Math.cos(a))] : [b * (1 - k / nb), (b * k) / nb],
        );
      }
      for (const [i, z] of prof) R.push(ring(i > 1e-9 ? offset2(O, -i) : O, z0 + z));
      for (const [i, z] of prof.slice().reverse()) R.push(ring(i > 1e-9 ? offset2(O, -i) : O, z1 - z));
    } else R.push(ring(O, z0), ring(O, z1));
    return this.loft(R, { crease: o.crease ?? (o.round ? 0.9 : 0.6), flags: 0 });
  }
  //
  hoop(O, In, z0, z1, o = {}) {
    this._part();
    const L = (P, z) => P.map(([x, y]) => [x, y, z]);
    const A = L(O, z0),
      B = L(O, z1),
      C = L(In, z1),
      D = L(In, z0);
    return this._closedLoop([A, B, C, D], o);
  }
  _closedLoop(R, o) {
    //
    const n = R.length,
      m = R[0].length;
    let vol = 0,
      c = [0, 0, 0],
      k = 0;
    for (const r of R)
      for (const p of r) {
        c = add(c, p);
        k++;
      }
    c = mul(c, 1 / k);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < m; i++) {
        const a = sub(R[j][i], c),
          b = sub(R[j][(i + 1) % m], c),
          d = sub(R[(j + 1) % n][i], c),
          e = sub(R[(j + 1) % n][(i + 1) % m], c);
        vol += dot(a, cross(b, e)) + dot(a, cross(e, d));
      }
    return this.skin(R, { wrapI: true, wrapJ: true, flip: vol < 0, merge: true, crease: o.crease ?? 0.6 });
  }
  //
  casting(S, res = 48, key) {
    res = Math.max(10, Math.round(res * (this.lod === 0 ? 1 : this.lod === 1 ? 0.6 : 0.4)));
    const ext = Math.max(...sub(S.max, S.min)),
      ck = key && key + ':' + res;
    let M = ck && this.cache.get(ck);
    if (!M) {
      M = meshSdf(S, ext / res);
      if (ck) this.cache.set(ck, M);
    }
    return this.raw(M.P, M.N, M.T);
  }
  raw(P, N, T, U) {
    this._part(U ? 0 : 3);
    const b = this.ID.length;
    for (let i = 0; i < P.length / 3; i++)
      this._v(
        [P[3 * i], P[3 * i + 1], P[3 * i + 2]],
        [N[3 * i], N[3 * i + 1], N[3 * i + 2]],
        U ? U[2 * i] : P[3 * i] + P[3 * i + 2] * 0.5,
        U ? U[2 * i + 1] : P[3 * i + 1] + P[3 * i + 2] * 0.5,
      );
    for (let i = 0; i < T.length; i += 3) this._t(b + T[i], b + T[i + 1], b + T[i + 2]);
    return this;
  }
  //
  stamp(fn) {
    const B = new Builder('s', { lod: this.lod, size: this.size, seed: 5 });
    B.def = this.def;
    B.cache = this.cache;
    fn(B);
    return B;
  }
  place(B, o = {}) {
    const fl = det(this.m) < 0;
    for (const p of B.parts) {
      const q = {
        ...p,
        ...o,
        id: this.parts.length,
        group: this.group,
        start: this.T.length,
        v0: this.ID.length,
        count: 0,
        seed: (p.seed + this.r()) % 1,
      };
      if (o.finish) {
        q.finishId = FINISHES.indexOf(o.finish);
      }
      this.parts.push(q);
      this.cur = q;
      this.flip = fl;
      const v1 = B.parts[p.id + 1]?.v0 ?? B.ID.length;
      for (let i = p.v0; i < v1; i++)
        this._v(
          [B.P[3 * i], B.P[3 * i + 1], B.P[3 * i + 2]],
          [B.N[3 * i], B.N[3 * i + 1], B.N[3 * i + 2]],
          B.U[2 * i],
          B.U[2 * i + 1],
          B.E[i],
        );
      for (let i = p.start; i < p.start + p.count; i += 3)
        this._t(q.v0 + B.T[i] - p.v0, q.v0 + B.T[i + 1] - p.v0, q.v0 + B.T[i + 2] - p.v0);
    }
    return this;
  }
  //
  rail(a, b, o = {}) {
    //
    if (this.lod > (o.maxLod ?? 0)) return this;
    const up = o.up ?? [0, 1, 0],
      h = o.h ?? SCALE.railOffset,
      r = o.r ?? 0.025,
      L = dist(a, b);
    return this.use(o.finish ?? 'anodised-gold', { contact: 1, keep: true, name: 'handrail' }, () => {
      this.tube([a, madd(a, up, h), madd(b, up, h), b], r, { smooth: false, n: 6 });
      const k = Math.floor(L / 1.5);
      for (let i = 1; i <= k; i++) {
        const p = mix(a, b, i / (k + 1));
        this.rod(p, madd(p, up, h), r, r, { n: 6 });
      }
    });
  }
  window(w = 0.6, h = 0.9, glow = 0, o = {}) {
    //
    if (this.lod > (o.maxLod ?? 1)) return this;
    const f = o.frame ?? 0.09,
      d = o.depth ?? 0.12,
      n = this.lod ? 1 : 3,
      r = Math.min(w, h) * 0.3;
    const O = rrect(w + 2 * f, h + 2 * f, r + f, n),
      In = rrect(w, h, r, n);
    return this.with(() => {
      this.turn([1, 0, 0], -Math.PI / 2);
      if (this.lod === 0)
        this.use(o.finish ?? 'anodised', { name: 'window-frame', keep: true }, () => this.hoop(O, In, -d, d));
      this.glass(glow, o.col);
      this.def.keep = glow > 0;
      this.extrude(In, -d, d * 0.45);
    });
  }
  hatch(w = 1.0, h = 2.0, o = {}) {
    if (this.lod > 1) return this;
    const n = this.lod ? 1 : 4;
    return this.with(() => {
      this.turn([1, 0, 0], -Math.PI / 2);
      const O = rrect(w + 0.3, h + 0.3, 0.35, n),
        In = rrect(w, h, 0.22, n);
      this.use(o.finish ?? 'anodised', { name: 'hatch-coaming', contact: 0.6, keep: true }, () =>
        this.hoop(O, In, -0.15, 0.14),
      );
      this.use(o.door ?? 'paint-grey', { name: 'hatch', contact: 0.7, keep: true }, () =>
        this.extrude(In, -0.15, 0.06, { b: 0.03 }),
      );
      if (!this.lod) {
        this.turn([1, 0, 0], Math.PI / 2);
        this.rail([w / 2 + 0.35, 0, -0.4], [w / 2 + 0.35, 0, 0.4]);
        this.rail([-w / 2 - 0.35, 0, -0.4], [-w / 2 - 0.35, 0, 0.4]);
        this.at([0, 0.05, h * 0.22], () => this.window(0.3, 0.3, 0));
      }
    });
  }
  //
  //
  joint(name, pivot, axis, o, fn) {
    if (typeof o === 'function') {
      fn = o;
      o = {};
    }
    const J = {
      name,
      parent: o.parent ?? this.group,
      type: o.type ?? 'hinge',
      pivot: this.W(pivot),
      axis: this.D(axis),
      limits: o.limits ?? (o.type === 'slider' ? [0, 1] : [-Math.PI, Math.PI]),
    };
    if (det(this.m) < 0 && J.type === 'hinge') {
      J.axis = mul(J.axis, -1);
    }
    if (o.follow) J.follow = o.follow;
    this.joints.push(J);
    const g = this.group;
    this.group = name;
    fn && fn(this);
    this.group = g;
    return this;
  }
  //
  piston(name, ga, a, gb, b, r, o = {}) {
    const A = this.W(a),
      B = this.W(b),
      L = dist(A, B),
      ax = this.D(o.axis ?? perp(norm(sub(b, a)), [0, 0, 1]));
    const half = (suf, g, P, other, Q, f) => {
      this.joints.push({
        name: name + suf,
        parent: g,
        type: 'look',
        pivot: P,
        axis: ax,
        dir: norm(sub(Q, P)),
        target: { group: other, point: Q },
        limits: [0, 0],
      });
      const gm = this.group,
        m = this.m,
        d = this.def;
      this.group = name + suf;
      this.m = I3;
      this.frame(P, sub(Q, P), ax);
      f();
      this.group = gm;
      this.m = m;
      this.def = d;
    };
    const k = o.split ?? 0.6;
    half('.barrel', ga, A, gb, B, () => {
      this.use(o.finish ?? 'paint-grey', () => {
        this.lathe(
          [
            [0, -r * 0.6],
            [r * 0.7, -r * 0.5],
            [r, r],
            [r, L * k - r * 0.5],
            [r * 1.15, L * k - r * 0.5],
            [r * 1.15, L * k],
            [0, L * k],
          ],
          { n: 16 },
        );
        this.rod([0, 0, -r * 1.1], [0, 0, r * 1.1], r * 0.6, r * 0.6);
      });
    });
    half('.rod', gb, B, ga, A, () =>
      this.use('brushed', { contact: 0.5 }, () => {
        this.rod([0, 0, 0], [0, L * 0.75, 0], r * 0.55, r * 0.55);
        this.rod([0, 0, -r], [0, 0, r], r * 0.55, r * 0.55);
      }),
    );
    return this;
  }
  socket(name, kind, p, forward = [1, 0, 0], up = [0, 1, 0], size = 1) {
    const f = this.D(forward);
    this.sockets.push({
      name,
      kind,
      group: this.group,
      position: this.W(p),
      forward: f,
      up: perp(f, this.D(up)),
      size,
    });
    return this;
  }
  zone(kind, c, radius, strength = 1, dir = null, cone = 3.2) {
    this.zones.push({ kind, group: this.group, center: this.W(c), radius, strength, dir: dir && this.D(dir), cone });
    return this;
  }
  light(p, color, range, radius = 0.5) {
    this.lights.push({ group: this.group, position: this.W(p), color, range, radius });
    return this;
  }
  view(name, position, target, fovY = 35) {
    this.views.push({ name, position, target, fovY });
    return this;
  }
  _sh(s) {
    (this.shapes[this.group] ||= []).push(s);
    return this;
  }
  colBox(c, s) {
    const k = [0, 3, 6].map((i) => len(this.m.slice(i, i + 3)));
    return this._sh({ type: 'box', half: s.map((v, i) => (v * k[i]) / 2), offset: this.W(c), rotation: quat(this.m) });
  }
  colSphere(c, r) {
    return this._sh({ type: 'sphere', radius: r, offset: this.W(c) });
  }
  colCapsule(a, b, r) {
    const A = this.W(a),
      B = this.W(b),
      y = norm(sub(B, A)),
      z = perp(y, [0, 0, 1]),
      x = cross(y, z);
    return this._sh({
      type: 'capsule',
      radius: r,
      halfLength: dist(A, B) / 2,
      offset: mix(A, B, 0.5),
      rotation: quat([...x, ...y, ...z]),
    });
  }
  colHull(P) {
    return this._sh({ type: 'hull', points: P.map((p) => this.W(p)) });
  }
  body(group, o) {
    this.bodyDef[group] = o;
    return this;
  } //
  //
  detail(maxLod, fn) {
    if (this.lod <= maxLod) fn(this);
    return this;
  }
  build(o = {}) {
    const nvAll = this.ID.length,
      P = this.P,
      T = this.T;
    let mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    const remap = new Int32Array(this.parts.length).fill(-1),
      parts = [];
    for (const p of this.parts) {
      if (!p.count) continue;
      const a = [1e9, 1e9, 1e9],
        b = [-1e9, -1e9, -1e9];
      let area = 0;
      for (let i = p.start; i < p.start + p.count; i += 3) {
        const i0 = T[i] * 3,
          i1 = T[i + 1] * 3,
          i2 = T[i + 2] * 3;
        const ux = P[i1] - P[i0],
          uy = P[i1 + 1] - P[i0 + 1],
          uz = P[i1 + 2] - P[i0 + 2],
          vx = P[i2] - P[i0],
          vy = P[i2 + 1] - P[i0 + 1],
          vz = P[i2 + 2] - P[i0 + 2];
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      }
      const v1 = this.parts[p.id + 1]?.v0 ?? nvAll;
      for (let i = p.v0 * 3; i < v1 * 3; i += 3)
        for (let c = 0; c < 3; c++) {
          const x = P[i + c];
          if (x < a[c]) a[c] = x;
          if (x > b[c]) b[c] = x;
        }
      if (!p.keep && dist(a, b) < this.minF) continue;
      p.end = v1;
      p.bounds = { min: a, max: b };
      p.mass = Math.max(0.01, area * p.areal * 0.5);
      for (let c = 0; c < 3; c++) {
        mn[c] = Math.min(mn[c], a[c]);
        mx[c] = Math.max(mx[c], b[c]);
      }
      remap[p.id] = parts.length;
      parts.push(p);
    }
    const nv = parts.reduce((s, p) => s + p.end - p.v0, 0),
      ni = parts.reduce((s, p) => s + p.count, 0);
    const M = {
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: new Float32Array(nv * 2),
      edges: new Float32Array(nv),
      ao: new Float32Array(nv).fill(1),
      partIds: new Uint32Array(nv),
      indices: new Uint32Array(ni),
    };
    let vo = 0,
      io = 0;
    const out = parts.map((p, k) => {
      const n = p.end - p.v0;
      for (let i = 0; i < n; i++) {
        const s = p.v0 + i,
          d = vo + i;
        M.positions[d * 3] = P[s * 3];
        M.positions[d * 3 + 1] = P[s * 3 + 1];
        M.positions[d * 3 + 2] = P[s * 3 + 2];
        M.normals[d * 3] = this.N[s * 3];
        M.normals[d * 3 + 1] = this.N[s * 3 + 1];
        M.normals[d * 3 + 2] = this.N[s * 3 + 2];
        M.uvs[d * 2] = this.U[s * 2];
        M.uvs[d * 2 + 1] = this.U[s * 2 + 1];
        M.edges[d] = this.E[s];
        M.partIds[d] = k;
      }
      const st = io;
      for (let i = 0; i < p.count; i++) M.indices[io++] = T[p.start + i] - p.v0 + vo;
      vo += n;
      const { v0, end, areal, keep, ...rest } = p;
      return { ...rest, id: k, start: st };
    });
    const groups = ['root', ...this.joints.map((j) => j.name)],
      bodies = [];
    for (const g of groups) {
      const gp = out.filter((p) => p.group === g);
      if (!gp.length && !this.shapes[g]) continue;
      let shapes = this.shapes[g];
      if (!shapes) {
        const a = [1e9, 1e9, 1e9],
          b = [-1e9, -1e9, -1e9];
        for (const p of gp)
          for (let c = 0; c < 3; c++) {
            a[c] = Math.min(a[c], p.bounds.min[c]);
            b[c] = Math.max(b[c], p.bounds.max[c]);
          }
        shapes = [
          {
            type: 'box',
            half: sub(b, a).map((v) => Math.max(0.01, v / 2)),
            offset: mix(a, b, 0.5),
            rotation: [0, 0, 0, 1],
          },
        ];
      }
      const d = this.bodyDef[g] || {};
      let mass = gp.reduce((s, p) => s + p.mass, 0);
      if (d.mass && mass > 0) {
        for (const p of gp) p.mass *= d.mass / mass;
        mass = d.mass;
      }
      bodies.push({ group: g, mass: d.mass ?? mass, material: d.material ?? 'assembly', shapes });
    }
    return {
      name: this.name,
      lod: this.lod,
      bounds: { min: mn, max: mx },
      triangles: ni / 3,
      mass: bodies.reduce((s, b) => s + b.mass, 0),
      mesh: M,
      parts: out,
      joints: this.joints,
      sockets: this.sockets,
      zones: this.zones,
      lights: this.lights,
      bodies,
      views: this.views,
      meta: this.meta,
      ...o,
    };
  }
}

//
const mm4 = (A, B) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = A[r] * B[c * 4] + A[4 + r] * B[c * 4 + 1] + A[8 + r] * B[c * 4 + 2] + A[12 + r] * B[c * 4 + 3];
  return o;
};
export const applyPoint = (M, p) => [0, 1, 2].map((r) => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]);
export const applyDir = (M, p) => [0, 1, 2].map((r) => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2]);
function about(R, p) {
  const t = sub(p, xd(R, p));
  return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, t[0], t[1], t[2], 1]);
}
export function poseModel(model, values = {}) {
  const out = { root: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) },
    val = {};
  const get = (j) => {
    if (val[j.name] !== undefined) return val[j.name];
    let v = values[j.name];
    if (v === undefined && j.follow) {
      const o = model.joints.find((k) => k.name === j.follow.joint);
      v = get(o) * (j.follow.scale ?? 1) + (j.follow.offset ?? 0);
    }
    return (val[j.name] = clamp(v ?? 0, j.limits[0], j.limits[1]));
  };
  const todo = model.joints.slice();
  for (let pass = 0; pass < 8 && todo.length; pass++)
    for (let i = 0; i < todo.length; i++) {
      const j = todo[i];
      if (!out[j.parent] || (j.type === 'look' && !out[j.target.group])) continue;
      const Pm = out[j.parent];
      let L;
      if (j.type === 'slider') {
        const t = mul(j.axis, get(j));
        L = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...t, 1]);
        out[j.name] = mm4(Pm, L);
      } else if (j.type === 'look') {
        const a = applyPoint(Pm, j.pivot),
          b = applyPoint(out[j.target.group], j.target.point),
          d0 = norm(applyDir(Pm, j.dir)),
          d1 = norm(sub(b, a)),
          c = cross(d0, d1),
          s = len(c);
        out[j.name] = s < 1e-7 ? Pm : mm4(about(rotM(c, Math.atan2(s, dot(d0, d1))), a), Pm);
      } else out[j.name] = mm4(Pm, about(rotM(j.axis, get(j)), j.pivot));
      todo.splice(i--, 1);
    }
  return out;
}
