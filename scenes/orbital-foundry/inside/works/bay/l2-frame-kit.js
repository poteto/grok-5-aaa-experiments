import {
  TAU,
  PI,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp,
  clamp,
  perp,
  RX,
  basis,
  rrect,
  ccw,
  inset,
  triangulate,
} from './geo.js';
const hi = (h) => h.lv > 1,
  N = (h, a, b, c) =>
    h.lv > 2
      ? (c ?? (b < a ? b * 0.7 : Math.max(1, Math.round(b * Math.max(b > 6 ? 0.8 : 1, 2.5 / Math.sqrt(h.k || 1))))))
      : a,
  lean = (h) => (h.k || 1) > 2.5,
  top = (h) => h.lv > 2,
  on = (p, n, t) => {
    const z = norm(n),
      q = t || perp(z);
    let x = madd(q, z, -dot(q, z));
    return ((x = len(x) < 1e-4 ? perp(z) : norm(x)), basis(x, cross(z, x), z, p));
  },
  plane = (o, a, b) => {
    const x = norm(a),
      z = norm(cross(x, b));
    return basis(x, cross(z, x), z, o);
  },
  use = (h, mat, ew = 0, eh = 0) => h.use(mat, ew, eh, h.sd ?? 0.5),
  CIRC = [],
  circ = (n) =>
    CIRC[n] ||
    (CIRC[n] = Float64Array.from({ length: (n + 1) * 2 }, (_, i) => {
      const a = ((i >> 1) / n) * TAU;
      return i & 1 ? Math.sin(a) : Math.cos(a);
    }));
function rev(h, prof, n, x = 0, y = 0, z = 0, rot = 0, crease = 0.75) {
  const C = circ(n),
    cr = Math.cos(rot),
    sr = Math.sin(rot),
    k = prof.length - 1,
    E = [];
  for (let i = 0; i < k; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dz = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dz) || 1e-9;
    E.push([dz / l, -dr / l, l]);
  }
  const vn = (i, j) => {
    const a = E[i],
      b = E[j];
    if (!b || a[0] * b[0] + a[1] * b[1] < crease) return a;
    const u = a[0] + b[0],
      v = a[1] + b[1],
      l = Math.hypot(u, v) || 1;
    return [u / l, v / l];
  };
  let acc = 0;
  const ao0 = h.ao;
  for (let i = 0; i < k; i++) {
    const e = E[i];
    if (e[2] < 1e-8) continue;
    const n0 = vn(i, i - 1),
      n1 = vn(i, i + 1),
      A = prof[i],
      B = prof[i + 1],
      b = h.nv,
      R = Math.max(A[0], B[0]);
    for (let s = 0; s <= n; s++) {
      const c = C[s * 2] * cr - C[s * 2 + 1] * sr,
        d = C[s * 2] * sr + C[s * 2 + 1] * cr,
        u = (s / n) * TAU * R;
      ((h.ao = ao0 * (A[2] ?? 1)),
        h.v(x + c * A[0], y + d * A[0], z + A[1], c * n0[0], d * n0[0], n0[1], u, acc, -d, c, 0),
        (h.ao = ao0 * (B[2] ?? 1)),
        h.v(x + c * B[0], y + d * B[0], z + B[1], c * n1[0], d * n1[0], n1[1], u, acc + e[2], -d, c, 0));
    }
    for (let s = 0; s < n; s++) {
      const q = b + s * 2;
      A[0] < 1e-7 ? h.tri(q, q + 3, q + 1) : B[0] < 1e-7 ? h.tri(q, q + 2, q + 1) : h.quad(q, q + 2, q + 3, q + 1);
    }
    acc += e[2];
  }
  h.ao = ao0;
}
function turn(h, mat, prof, n, crease) {
  h.at(RX(-PI / 2), () => {
    (use(h, mat), rev(h, prof, n, 0, 0, 0, 0, crease));
  });
}
function hex(h, r, z0, z1, x = 0, y = 0, rot = 0, bore = 0, both = !0) {
  const a = r * 0.866,
    H = z1 - z0,
    c = Math.min(r * 0.2, H * 0.35),
    m = h.lv > 2 && !lean(h) ? 8 : hi(h) && r > 0.012 ? 4 : 2,
    top2 = a * 0.97,
    zt = (q) => z1 - (Math.max(0, q - top2) / (r - top2)) * c,
    zb = (q) => (both ? z0 + (Math.max(0, q - top2) / (r - top2)) * c * 0.7 : z0);
  for (let f = 0; f < 6; f++) {
    const t = rot + ((f + 0.5) / 6) * TAU,
      nx = Math.cos(t),
      ny = Math.sin(t),
      tx = -ny,
      ty = nx,
      b = h.nv;
    for (let i = 0; i <= m; i++) {
      const w = (i / m - 0.5) * r,
        q = Math.hypot(a, w),
        px = x + nx * a + tx * w,
        py = y + ny * a + ty * w,
        dx = (px - x) / q,
        dy = (py - y) / q,
        ix = x + dx * top2,
        iy = y + dy * top2;
      (h.v(px, py, zb(q), nx, ny, 0, w, 0, tx, ty, 0),
        h.v(px, py, zt(q), nx, ny, 0, w, H, tx, ty, 0),
        h.v(px, py, zt(q), dx * 0.6, dy * 0.6, 0.8, w, 0, tx, ty, 0),
        h.v(ix, iy, z1, dx * 0.6, dy * 0.6, 0.8, w, c, tx, ty, 0),
        h.v(ix, iy, z1, 0, 0, 1, dx * top2, dy * top2, 1, 0, 0),
        h.v(x + dx * bore, y + dy * bore, z1, 0, 0, 1, dx * bore, dy * bore, 1, 0, 0),
        both &&
          (h.v(ix, iy, z0, dx * 0.6, dy * 0.6, -0.8, w, 0, tx, ty, 0),
          h.v(px, py, zb(q), dx * 0.6, dy * 0.6, -0.8, w, c, tx, ty, 0)));
    }
    const W = both ? 8 : 6;
    for (let i = 0; i < m; i++) {
      const q = b + i * W;
      for (let j = 0; j < W; j += 2) h.quad(q + j, q + j + W, q + j + W + 1, q + j + 1);
    }
  }
}
function hexY(h, mat, r, y0, y1, rot = 0, bore = 0) {
  h.at(RX(-PI / 2), () => {
    (use(h, mat),
      hex(h, r, y0, y1, 0, 0, rot, bore),
      bore ||
        rev(
          h,
          [
            [0, y0],
            [r * 0.85, y0],
          ],
          12,
        ));
  });
}
const spin = (h, x, y) =>
  ((((Math.sin(x * 127.1 + y * 311.7 + h.m[12] * 74.7 + h.m[13] * 13.1 + h.m[14] * 5.3) * 43758.5) % 1) + 1) % 1) *
  1.05;
function bolt(h, x, y, z, r = 0.008, mat = 'mach', wash = 'steelD') {
  if (!top(h)) {
    (use(h, wash),
      rev(
        h,
        [
          [r * 1.42, 8e-4, 0.6],
          [r * 0.8, 8e-4, 0.6],
        ],
        8,
        x,
        y,
        z,
      ),
      use(h, mat),
      rev(
        h,
        [
          [r, 0],
          [r * 0.85, r * 0.85],
          [0, r * 0.85],
        ],
        6,
        x,
        y,
        z,
        spin(h, x, y),
      ));
    return;
  }
  const n = lean(h) ? 16 : 40,
    w = r * 0.16;
  if (
    (use(h, wash),
    rev(
      h,
      top(h) && !lean(h)
        ? [
            [r * 1.42, 0, 0.6],
            [r * 1.42, w * 0.6],
            [r * 1.4, w * 0.85],
            [r * 1.35, w],
            [r * 1.1, w, 0.8],
            [r * 0.8, w, 0.6],
          ]
        : [
            [r * 1.42, 0, 0.6],
            [r * 1.42, w * 0.7],
            [r * 1.34, w],
            [r * 0.8, w, 0.7],
          ],
      n,
      x,
      y,
      z,
    ),
    use(h, mat),
    top(h) && !lean(h))
  ) {
    (rev(
      h,
      [
        [r * 1.08, w, 0.7],
        [r * 1.08, w * 1.5],
        [r * 1.04, w * 1.7],
        [r * 0.8, w * 1.7],
      ],
      n,
      x,
      y,
      z,
    ),
      hex(h, r, z + w * 1.6, z + r * 0.85, x, y, spin(h, x, y), r * 0.5, !1),
      rev(
        h,
        [
          [r * 0.52, r * 0.85],
          [r * 0.45, r * 0.78, 0.7],
          [0, r * 0.78, 0.75],
        ],
        24,
        x,
        y,
        z,
      ));
    return;
  }
  hex(h, r, z + w, z + r * 0.85, x, y, spin(h, x, y), 0, !1);
}
function nut(h, x, y, z, r = 0.01, mat = 'machD', stud = 'chrome', wash = 'steelD', tall = 0.8) {
  const n = N(h, 8, 14, lean(h) ? 18 : 40),
    w = r * 0.14,
    s = r * 0.52,
    t = r * tall;
  (use(h, wash),
    rev(
      h,
      [
        [r * 1.4, 0, 0.6],
        [r * 1.4, w * 0.7],
        [r * 1.32, w],
        [r * 0.8, w, 0.7],
      ],
      n,
      x,
      y,
      z,
    ),
    use(h, mat),
    hex(h, r, z + w, z + t, x, y, spin(h, x, y), s * 0.95, !1),
    use(h, stud));
  const e = t + r * 0.4;
  if (hi(h)) {
    const P = [[s, t - 5e-4, 0.5]],
      K = top(h) && !lean(h) ? 6 : 3;
    for (let i = 0; i < K; i++) {
      const q = t + ((e - t) * 0.8 * i) / K,
        d = ((e - t) * 0.8) / K;
      P.push([s * 0.9, q, 0.6], [s, q + d / 2, 1]);
    }
    (P.push([s * 0.9, t + (e - t) * 0.8, 0.7], [s * 0.75, e], [0, e]),
      rev(h, P, top(h) && !lean(h) ? 32 : 12, x, y, z, 0, 0.3));
  } else
    rev(
      h,
      [
        [s, t, 0.6],
        [s, e - r * 0.08],
        [s * 0.8, e],
        [0, e],
      ],
      8,
      x,
      y,
      z,
    );
}
function screw(h, x, y, z, r = 0.007, mat = 'mach', tall = 0.5) {
  if (!top(h)) {
    (use(h, mat),
      rev(
        h,
        [
          [r, 0, 0.7],
          [r * 0.9, r * tall],
          [r * 0.45, r * tall],
        ],
        8,
        x,
        y,
        z,
      ),
      use(h, 'dark'),
      rev(
        h,
        [
          [r * 0.5, r * tall + 3e-4],
          [0, r * tall + 3e-4],
        ],
        6,
        x,
        y,
        z,
      ));
    return;
  }
  const n = lean(h) ? 12 : 36,
    t = r * tall,
    s = r * 0.5,
    rot = spin(h, x, y);
  (use(h, 'machD'),
    rev(
      h,
      [
        [r * 1.28, 4e-4, 0.6],
        [r * 1.02, 4e-4, 0.4],
      ],
      n,
      x,
      y,
      z,
    ),
    use(h, mat),
    rev(
      h,
      top(h) && !lean(h)
        ? [
            [r, 0, 0.7],
            [r, t * 0.3, 0.9],
            [r * 0.97, t * 0.36, 0.7],
            [r, t * 0.42],
            [r, t * 0.8],
            [r * 0.97, t * 0.92],
            [r * 0.88, t],
          ]
        : [
            [r, 0, 0.7],
            [r, t * 0.82],
            [r * 0.88, t],
          ],
      n,
      x,
      y,
      z,
    ));
  const b = h.nv,
    k = n / 6;
  for (let i = 0; i <= n; i++) {
    const a = rot + (i / n) * TAU,
      c = Math.cos(a),
      d = Math.sin(a),
      f = (((i % k) / k - 0.5) * PI) / 3,
      q = (s * 0.866) / Math.cos(f);
    (h.v(x + c * r * 0.88, y + d * r * 0.88, z + t, 0, 0, 1, c * r, d * r, 1, 0, 0),
      h.v(x + c * q, y + d * q, z + t, 0, 0, 1, c * q, d * q, 1, 0, 0));
  }
  for (let i = 0; i < n; i++) {
    const q = b + i * 2;
    h.quad(q, q + 2, q + 3, q + 1);
  }
  (use(h, 'dark'),
    rev(
      h,
      [
        [s, t, 0.8],
        [s, Math.max(6e-4, t * 0.3), 0.4],
        [0, Math.max(6e-4, t * 0.3), 0.4],
      ],
      6,
      x,
      y,
      z,
      rot,
    ));
}
function rivet(h, x, y, z, r = 0.006, mat = 'alu') {
  (use(h, mat),
    rev(
      h,
      hi(h)
        ? [
            [r, 0, 0.6],
            [r * 0.97, r * 0.15],
            [r * 0.8, r * 0.33],
            [r * 0.5, r * 0.43],
            [0, r * 0.46],
          ]
        : [
            [r, 0, 0.6],
            [r * 0.7, r * 0.38],
            [0, r * 0.46],
          ],
      N(h, 8, 14, 24),
      x,
      y,
      z,
      0,
      0.3,
    ));
}
function thread(h, mat, r, y0, y1, pitch, o = {}) {
  const L = y1 - y0;
  if (L < pitch * 0.5) return;
  const n = top(h) ? (lean(h) ? 20 : Math.max(48, (o.n || 20) * 2)) : o.n || N(h, 10, 20),
    d = o.d ?? pitch * 0.45,
    turns = L / pitch,
    steps = Math.ceil(turns * n),
    prof =
      o.prof ||
      (top(h) && !lean(h)
        ? [
            [0, 0],
            [0.1, 0.02],
            [0.2, 0.15],
            [0.42, 0.9],
            [0.5, 1],
            [0.62, 1],
            [0.7, 0.9],
            [0.92, 0.15],
            [1, 0],
          ]
        : [
            [0, 0],
            [0.5, 1],
            [1, 0],
          ]);
  use(h, mat, o.ew || 0, o.eh || 0);
  const run = Math.min(pitch, L * 0.25);
  for (let e = 0; e < prof.length - 1; e++) {
    const [pa, ha] = prof[e],
      [pb, hb] = prof[e + 1],
      dy = (pb - pa) * pitch,
      dr = (hb - ha) * d,
      l = Math.hypot(dy, dr),
      nr = dy / l,
      ny = -dr / l,
      b = h.nv;
    for (let i = -n; i <= steps; i++) {
      const a = (i / n) * TAU,
        c = Math.cos(a),
        s = Math.sin(a);
      for (let k = 0; k < 2; k++) {
        const yy = clamp((i / n + (k ? pb : pa)) * pitch, 0, L),
          fade = o.flat ? 1 : clamp(Math.min(yy, L - yy) / run),
          hh = k ? hb : ha,
          q = r - d + d * hh * fade;
        ((h.ao = 0.45 + 0.55 * hh), h.v(c * q, y0 + yy, s * q, c * nr, ny, s * nr, (i / n) * TAU * r, yy, -s, 0, c));
      }
    }
    for (let i = 0; i < steps + n; i++) {
      const q = b + i * 2;
      h.quad(q, q + 1, q + 3, q + 2);
    }
  }
  h.ao = 1;
}
function round(pts, r, n = 4) {
  const k = pts.length,
    o = [];
  for (let i = 0; i < k; i++) {
    const a = pts[(i + k - 1) % k],
      p = pts[i],
      b = pts[(i + 1) % k];
    let ux = a[0] - p[0],
      uy = a[1] - p[1],
      vx = b[0] - p[0],
      vy = b[1] - p[1];
    const lu = Math.hypot(ux, uy) || 1e-9,
      lv = Math.hypot(vx, vy) || 1e-9;
    ((ux /= lu), (uy /= lu), (vx /= lv), (vy /= lv));
    const cs = ux * vx + uy * vy;
    if (cs < -0.9) {
      o.push(p);
      continue;
    }
    const half = Math.acos(clamp(cs, -1, 1)) / 2,
      d = Math.min(r / Math.tan(half), lu * 0.45, lv * 0.45),
      A = [p[0] + ux * d, p[1] + uy * d],
      B = [p[0] + vx * d, p[1] + vy * d];
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        s = 1 - t;
      o.push([s * s * A[0] + 2 * s * t * p[0] + t * t * B[0], s * s * A[1] + 2 * s * t * p[1] + t * t * B[1]]);
    }
  }
  return o;
}
const norms2 = (P) => {
  const k = P.length;
  return P.map((p, i) => {
    const a = P[(i + k - 1) % k],
      b = P[(i + 1) % k],
      x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y) || 1;
    return [y / l, -x / l];
  });
};
function strip(h, A, za, B, zb, aa = 1, ab = aa, uv) {
  const k = A.length,
    NA = norms2(A),
    b = h.nv,
    dz = zb - za;
  let acc = 0;
  for (let i = 0; i <= k; i++) {
    const j = i % k,
      a = A[j],
      c = B[j],
      [nx, ny] = NA[j],
      out = (c[0] - a[0]) * nx + (c[1] - a[1]) * ny;
    i && (acc += Math.hypot(a[0] - A[i - 1][0], a[1] - A[i - 1][1]));
    const w = Math.hypot(out, dz);
    uv
      ? ((h.ao = aa),
        h.v(a[0], a[1], za, nx * dz, ny * dz, -out, a[0] - uv[0], a[1] - uv[1], 1, 0, 0),
        (h.ao = ab),
        h.v(c[0], c[1], zb, nx * dz, ny * dz, -out, c[0] - uv[0], c[1] - uv[1], 1, 0, 0))
      : ((h.ao = aa),
        h.v(a[0], a[1], za, nx * dz, ny * dz, -out, acc, 0, -ny, nx, 0),
        (h.ao = ab),
        h.v(c[0], c[1], zb, nx * dz, ny * dz, -out, acc, w, -ny, nx, 0));
  }
  for (let i = 0; i < k; i++) {
    const q = b + i * 2;
    h.quad(q, q + 2, q + 3, q + 1);
  }
  h.ao = 1;
}
function cap(h, P, z, ao = 1, uv = [0, 0], down) {
  const b = h.nv;
  h.ao = ao;
  for (const p of P) h.v(p[0], p[1], z, 0, 0, down ? -1 : 1, p[0] - uv[0], p[1] - uv[1], 1, 0, 0);
  const t = triangulate(P),
    s = area(P) < 0 != !!down;
  for (let i = 0; i < t.length; i += 3)
    s ? h.tri(b + t[i], b + t[i + 2], b + t[i + 1]) : h.tri(b + t[i], b + t[i + 1], b + t[i + 2]);
  h.ao = 1;
}
const area = (p) => {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      a += p[i][0] * q[1] - q[0] * p[i][1];
    }
    return a / 2;
  },
  box2 = (P) => {
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9;
    for (const [x, y] of P) ((a = Math.min(a, x)), (b = Math.min(b, y)), (c = Math.max(c, x)), (d = Math.max(d, y)));
    return [a, b, c, d];
  };
function mill(h, mat, P, z, d, o = {}) {
  P = ccw(P);
  const bb = box2(P),
    mn = Math.min(bb[2] - bb[0], bb[3] - bb[1]),
    c = Math.min(o.c ?? 0.0018, d * 0.3, mn * 0.1),
    f = Math.min(o.f ?? d * 0.45, mn * 0.15),
    uv = o.uv || bb;
  use(h, mat, o.ew || 0, o.eh || 0);
  const A = inset(P, c);
  strip(h, P, z, A, z - c, 1, 1, uv);
  const lo = o.ao ?? 0.55;
  strip(h, A, z - c, A, z - d + f, 0.9, lo * 0.85, uv);
  let prev = A,
    pz = z - d + f,
    pa = lo * 0.85;
  const n = N(h, 1, 2, lean(h) ? 3 : 6);
  for (let i = 1; i <= n; i++) {
    const t = ((i / n) * PI) / 2,
      Q = inset(P, c + f * (1 - Math.cos(t))),
      qz = z - d + f * (1 - Math.sin(t)),
      qa = lerp(lo * 0.85, lo, i / n);
    (strip(h, prev, pz, Q, qz, pa, qa, uv), (prev = Q), (pz = qz), (pa = qa));
  }
  if ((o.floor && o.floor !== mat && use(h, o.floor, o.ew || 0, o.eh || 0), o.hole)) {
    const C = inset(P, c + f + o.hole);
    (strip(h, prev, z - d, C, z - d, lo, lo + 0.1, uv),
      strip(h, C, z - d, C, z - d - 0.004, 0.5, 0.3, uv),
      use(h, 'dark'),
      cap(h, C, z - d - 0.004, 0.5, uv));
  } else cap(h, prev, z - d, lo + 0.08, uv);
}
function annulus(h, O, I, c, z, uv = [0, 0], n = 64) {
  const ray = (P, dx, dy) => {
      let best = 1e9;
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b2 = P[(i + 1) % P.length],
          ex = b2[0] - a[0],
          ey = b2[1] - a[1],
          den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const ax = a[0] - c[0],
          ay = a[1] - c[1],
          t = (ax * ey - ay * ex) / den,
          s = (ax * dy - ay * dx) / den;
        t > 0 && s >= -1e-6 && s <= 1.000001 && t < best && (best = t);
      }
      return best;
    },
    ang = [];
  for (const p of [...O, ...I]) ang.push(Math.atan2(p[1] - c[1], p[0] - c[0]));
  ang.sort((a, b2) => a - b2);
  const A = ang.filter((a, i) => !i || a - ang[i - 1] > 1e-4),
    b = h.nv;
  for (let i = 0; i <= A.length; i++) {
    const a = A[i % A.length],
      dx = Math.cos(a),
      dy = Math.sin(a),
      ro = ray(O, dx, dy),
      ri = ray(I, dx, dy);
    for (const r of [ro, ri]) {
      const x = c[0] + dx * r,
        y = c[1] + dy * r;
      h.v(x, y, z, 0, 0, 1, x - uv[0], y - uv[1], 1, 0, 0);
    }
  }
  for (let i = 0; i < A.length; i++) {
    const q = b + i * 2;
    h.quad(q, q + 2, q + 3, q + 1);
  }
}
function slab(h, mat, pts, z0, z1, o = {}) {
  let P = ccw(pts);
  o.r && (P = round(P, o.r, N(h, 1, 4, 10)));
  const th = z1 - z0,
    bev = Math.min(o.bev ?? 0.002, th * 0.4),
    n = N(h, 1, 2, lean(h) ? 3 : 6);
  let T0 = bev > 0 ? inset(P, bev) : P;
  const bb = o.uv || box2(T0),
    ew = o.ew ?? bb[2] - bb[0],
    eh = o.eh ?? bb[3] - bb[1];
  use(h, mat);
  const zb = o.back && bev > 0 ? z0 + bev : z0;
  if ((strip(h, P, zb, P, z1 - bev, o.back ? 1 : 0.8, 1), bev > 0)) {
    let prev = P,
      pz = z1 - bev;
    for (let i = 1; i <= n; i++) {
      const t = ((i / n) * PI) / 2,
        Q = inset(P, bev * (1 - Math.cos(t))),
        qz = z1 - bev + bev * Math.sin(t);
      (strip(h, prev, pz, Q, qz), (prev = Q), (pz = qz));
    }
    o.back && strip(h, inset(P, bev), z0, P, zb);
  }
  (o.back && (use(h, mat, ew, eh), cap(h, T0, z0, 1, bb, !0)), use(h, mat, ew, eh));
  const K = o.pocket ? ccw(o.pocket) : o.rim ? inset(T0, o.rim) : null;
  if (K) {
    const kb = box2(K),
      c = o.c || [(kb[0] + kb[2]) / 2, (kb[1] + kb[3]) / 2];
    (annulus(h, T0, K, c, z1, bb),
      mill(h, mat, K, z1, Math.min(o.depth ?? th * 0.5, th * 0.8), {
        uv: bb,
        ew,
        eh,
        floor: o.floor,
        ao: o.ao,
        hole: o.hole,
      }));
  } else cap(h, T0, z1, 1, bb);
  return T0;
}
function cell(h, R, A, n, z, uv = [0, 0]) {
  const [x0, y0, x1, y1] = R,
    K = [
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ],
    V = (p) => h.v(p[0], p[1], z, 0, 0, 1, p[0] - uv[0], p[1] - uv[1], 1, 0, 0),
    C = K.map(V),
    b = h.nv;
  A.forEach(V);
  for (let c = 0; c < 4; c++) {
    const s = b + c * (n + 1);
    for (let i = 0; i < n; i++) h.tri(C[c], s + i + 1, s + i);
    const d = (c + 1) % 4;
    h.quad(C[c], C[d], b + d * (n + 1), s + n);
  }
}
function quadF(h, x0, y0, x1, y1, z, uv = [0, 0]) {
  if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) return;
  const V = (x, y) => h.v(x, y, z, 0, 0, 1, x - uv[0], y - uv[1], 1, 0, 0);
  h.quad(V(x0, y0), V(x1, y0), V(x1, y1), V(x0, y1));
}
function field(h, mat, w, hh, z, R, nx, ny, d, o = {}) {
  const n = N(h, 1, 3, lean(h) ? 5 : 10),
    web = o.web ?? 0.012,
    [x0, y0, x1, y1] = R,
    cw = (x1 - x0) / nx,
    ch = (y1 - y0) / ny,
    pw = cw - web,
    ph = ch - web,
    rad = Math.min(o.rad ?? 0.015, pw * 0.49, ph * 0.49),
    uv = o.uv || [0, 0],
    ew = o.ew ?? w,
    eh = o.eh ?? hh;
  (use(h, mat, ew, eh),
    quadF(h, 0, 0, w, y0, z, uv),
    quadF(h, 0, y1, w, hh, z, uv),
    quadF(h, 0, y0, x0, y1, z, uv),
    quadF(h, x1, y0, w, y1, z, uv));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const cx = x0 + (i + 0.5) * cw,
        cy = y0 + (j + 0.5) * ch,
        A = rrect(pw, ph, rad, n, cx, cy);
      (use(h, mat, ew, eh),
        cell(h, [x0 + i * cw, y0 + j * ch, x0 + (i + 1) * cw, y0 + (j + 1) * ch], A, n, z, uv),
        mill(h, mat, A, z, d, { uv, ew, eh, floor: o.floor, ao: o.ao ?? 0.6, hole: o.hole, c: o.c }));
    }
}
function rbox(h, mat, sx, sy, sz, cx = 0, cy = 0, cz = 0, ch, cut, o = {}) {
  const H = [sx / 2, sy / 2, sz / 2],
    mn = Math.min(sx, sy, sz),
    C = [cx, cy, cz];
  let c0 = ch ?? Math.min(0.006, mn * 0.15);
  (mn < 0.012 && (c0 = 0), (c0 = Math.min(c0, mn * 0.45)));
  const c = o.c ?? (c0 || Math.min(0.0015, mn * 0.2)),
    seed = h.sd;
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      let i = (a + 1) % 3,
        j = (a + 2) % 3;
      H[j] > H[i] && ([i, j] = [j, i]);
      const n = [0, 0, 0],
        du = [0, 0, 0];
      ((n[a] = s), (du[i] = 1));
      const dv = cross(n, du),
        w = 2 * (H[i] - c),
        hh = 2 * (H[j] - c),
        e = c - c0,
        org = [0, 1, 2].map((k) => C[k] + n[k] * H[k] - (du[k] * w) / 2 - (dv[k] * hh) / 2),
        F = basis(du, dv, n, org),
        q = cut && cut({ a, s, n, w, h: hh, o: org, du, dv, F });
      q !== 'skip' &&
        h.at(F, () => {
          const uv = [e, e],
            ew = w + 2 * e,
            eh = hh + 2 * e;
          typeof q == 'function'
            ? q({ w, h: hh, uv, ew, eh })
            : q
              ? field(h, mat, w, hh, 0, q.R, q.nx || 1, q.ny || 1, q.d, { ...q, uv, ew, eh })
              : (h.use(mat, ew, eh, seed), quadF(h, 0, 0, w, hh, 0, uv));
        });
    }
  if (c <= 0) return;
  (h.use(mat, 1, 1, seed), (h.aux = 1));
  const m = o.m || (top(h) ? (lean(h) ? 3 : 6) : mn > 0.03 ? 2 : 1),
    I = H.map((v) => v - c),
    V = (p, n, t) =>
      h.v(
        C[0] + p[0] + n[0] * c,
        C[1] + p[1] + n[1] * c,
        C[2] + p[2] + n[2] * c,
        n[0],
        n[1],
        n[2],
        0,
        0.5,
        t[0],
        t[1],
        t[2],
      );
  for (let a = 0; a < 3; a++) {
    const i = (a + 1) % 3,
      j = (a + 2) % 3,
      t = [0, 0, 0];
    t[a] = 1;
    for (const si of [-1, 1])
      for (const sj of [-1, 1]) {
        const b = h.nv;
        for (let k = 0; k <= m; k++) {
          const th = ((k / m) * PI) / 2,
            n = [0, 0, 0];
          ((n[i] = si * Math.cos(th)), (n[j] = sj * Math.sin(th)));
          for (const e of [-1, 1]) {
            const p = [0, 0, 0];
            ((p[a] = e * I[a]), (p[i] = si * I[i]), (p[j] = sj * I[j]), V(p, n, t));
          }
        }
        for (let k = 0; k < m; k++) {
          const q = b + k * 2;
          si * sj > 0 ? h.quad(q, q + 2, q + 3, q + 1) : h.quad(q, q + 1, q + 3, q + 2);
        }
      }
  }
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      for (const d of [-1, 1]) {
        const p = [a * I[0], b * I[1], d * I[2]],
          t = [1, 0, 0],
          fl = a * b * d < 0,
          rows = [];
        for (let u = 0; u <= m; u++) {
          const r = [];
          for (let v = 0; v <= m - u; v++) {
            const w = m - u - v,
              n = norm([
                a * (u + 1e-6 * 0) + (m === 1 ? a * 0.3 : 0),
                b * v + (m === 1 ? b * 0.3 : 0),
                d * w + (m === 1 ? d * 0.3 : 0),
              ]);
            r.push(
              h.v(
                C[0] + p[0] + (a * c * u) / m,
                C[1] + p[1] + (b * c * v) / m,
                C[2] + p[2] + (d * c * w) / m,
                ...n,
                0,
                0.5,
                ...t,
              ),
            );
          }
          rows.push(r);
        }
        const tri = (x, y, z) => (fl ? h.tri(x, z, y) : h.tri(x, y, z));
        for (let u = 0; u < m; u++)
          for (let v = 0; v < m - u; v++)
            (tri(rows[u + 1][v], rows[u][v + 1], rows[u][v]),
              v < m - u - 1 && tri(rows[u + 1][v], rows[u + 1][v + 1], rows[u][v + 1]));
      }
  h.aux = 0;
}
function lathe(h, mat, prof, n, o = {}) {
  h.lathe(mat, prof, n, { ...o, exact: !0, seed: o.seed ?? h.sd });
}
function cyl(h, mat, r, y0, y1, n, o = {}) {
  const r1 = o.r1 ?? r,
    c0 = o.ch ?? (r < 0.01 ? 0 : Math.min(0.004, r * 0.12, (y1 - y0) * 0.2)),
    c = o.c ?? (c0 || Math.min(0.0012, r * 0.15, (y1 - y0) * 0.25)),
    m = N(h, 1, 2, lean(h) ? 3 : 6),
    P = [];
  if ((o.caps !== !1 && P.push([0, y0]), c > 0 && o.caps !== !1)) {
    for (let i = 0; i <= m; i++) {
      const t = ((i / m) * PI) / 2;
      P.push([r - c + c * Math.sin(t), y0 + c - c * Math.cos(t)]);
    }
    for (let i = 0; i <= m; i++) {
      const t = ((i / m) * PI) / 2;
      P.push([r1 - c + c * Math.cos(t), y1 - c + c * Math.sin(t)]);
    }
  } else c0 > 0 ? P.push([r - c0, y0], [r, y0 + c0], [r1, y1 - c0], [r1 - c0, y1]) : P.push([r, y0], [r1, y1]);
  (o.caps !== !1 && P.push([0, y1]), lathe(h, mat, P, n, { ...o, crease: m > 1 ? 0.9 : 0.6 }));
}
const segs = (h, r, n0 = 12) =>
  top(h)
    ? Math.round(clamp((TAU * r) / (0.0025 * (h.k || 1)), 20, 128))
    : Math.max(n0, Math.round(clamp(12 + r * 300, 8, 32)));
function knurl(h, mat, r, y0, y1, pitch = 0.004, ri = r * 0.8, depth) {
  const n = Math.max(12, Math.round((TAU * r) / (pitch * (top(h) ? 0.6 : hi(h) ? 1 : 1.5)))),
    d = depth ?? Math.min(pitch * 0.35, r * 0.1),
    c = Math.min((y1 - y0) * 0.2, d * 2 + 8e-4);
  use(h, mat);
  const P = (i) => {
    const a = (i / (n * 2)) * TAU,
      q = i % 2 ? r - d : r;
    return [Math.cos(a) * q, Math.sin(a) * q];
  };
  for (let i = 0; i < n * 2; i++) {
    const a = P(i),
      b = P(i + 1),
      nn = norm([b[1] - a[1], 0, -(b[0] - a[0])]),
      v = (p, y, k) => (
        (h.ao = k % 2 ? 0.6 : 1),
        h.v(p[0], y, p[1], nn[0], 0, nn[2], (i * pitch) / 2, y - y0, 0, 1, 0)
      );
    h.quad(v(a, y0 + c, i), v(a, y1 - c, i), v(b, y1 - c, i + 1), v(b, y0 + c, i + 1));
  }
  h.ao = 1;
  const e = r - d,
    s = Math.min(top(h) ? 128 : 64, n);
  (turn(
    h,
    mat,
    [
      [ri, y0],
      [e - c * 0.5, y0],
      [r - d * 0.3, y0 + c],
      [e, y0 + c],
    ],
    s,
  ),
    turn(
      h,
      mat,
      [
        [e, y1 - c],
        [r - d * 0.3, y1 - c],
        [e - c * 0.5, y1],
        [ri, y1],
      ],
      s,
    ));
}
export {
  N,
  annulus,
  area,
  bolt,
  box2,
  cap,
  cell,
  cyl,
  field,
  hex,
  hexY,
  hi,
  knurl,
  lathe,
  mill,
  nut,
  on,
  plane,
  quadF,
  rbox,
  rev,
  rivet,
  round,
  screw,
  segs,
  slab,
  strip,
  thread,
  top,
  turn,
  use,
};
