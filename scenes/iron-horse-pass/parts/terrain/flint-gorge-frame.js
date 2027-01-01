//
//
//

//
//
export const WALLS = [
  //
  {
    name: 'east',
    path: [
      [60, -16],
      [59, -7],
      [61, -1.5],
      [68, -3],
      [80, -6],
      [94, -9],
      [106, -13],
      [116, -17],
      [126, -18],
    ],
    off: 14,
    y0: -116,
    h: 80,
    u0: 4,
    v0: 4,
    reach: 44,
    far: 64,
  },
  {
    name: 'west',
    path: [
      [-24, 10],
      [-16, 11],
      [-9, 10],
      [-6, 5],
      [-7, -4],
      [-9, -16],
    ],
    off: 12,
    y0: -106,
    h: 60,
    u0: 118,
    v0: 4,
    reach: 28,
  },
  //
  {
    name: 'bank',
    path: [
      [124, -10],
      [130, 2],
      [134, 14],
      [138, 28],
      [140, 40],
      [135, 52],
    ],
    off: 10,
    y0: -114,
    h: 56,
    u0: 206,
    v0: 4,
    reach: 30,
    far: 40,
  },
];
//
export const CRAG = 9,
  TALUS = 10,
  PANEL = 124,
  SHEET = [272, 96];

export function frameOf(Wl, step = 0.5) {
  const P = Wl.path,
    pts = [];
  const g = (i) => P[Math.max(0, Math.min(P.length - 1, i))];
  for (let i = 0; i < P.length - 1; i++) {
    const a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2);
    for (let k = 0; k < 60; k++) {
      const t = k / 60,
        t2 = t * t,
        t3 = t2 * t;
      pts.push(
        [0, 1].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ),
      );
    }
  }
  pts.push(P[P.length - 1]);
  const m = pts.length;
  let N = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 3)],
      b = pts[Math.min(m - 1, i + 3)],
      tx = b[0] - a[0],
      tz = b[1] - a[1],
      l = Math.hypot(tx, tz) || 1;
    return [-tz / l, tx / l];
  });
  for (let it = 0; it < 4; it++)
    N = N.map((_, i) => {
      let x = 0,
        z = 0;
      for (let k = -40; k <= 40; k += 2) {
        const q = N[Math.max(0, Math.min(m - 1, i + k))];
        x += q[0];
        z += q[1];
      }
      const l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    });
  const Q = pts.map((p, i) => [p[0] + N[i][0] * Wl.off, p[1] + N[i][1] * Wl.off]),
    L = [0];
  for (let i = 1; i < m; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
  const len = Math.min(L[m - 1], PANEL),
    n = Math.floor(len / step) + 1,
    X = new Float32Array(n),
    Z = new Float32Array(n),
    NX = new Float32Array(n),
    NZ = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * step;
    while (j < m - 2 && L[j + 1] < s) j++;
    const f = (s - L[j]) / Math.max(1e-6, L[j + 1] - L[j]);
    X[i] = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f;
    Z[i] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
    const x = N[j][0] + (N[j + 1][0] - N[j][0]) * f,
      z = N[j][1] + (N[j + 1][1] - N[j][1]) * f,
      l = Math.hypot(x, z);
    NX[i] = x / l;
    NZ[i] = z / l;
  }
  return { n, step, len: (n - 1) * step, X, Z, NX, NZ };
}

//
//
export const KEY = [-0.8, 0.4, 0.45],
  KEY_MIX = 0.75,
  KEY_TURN = 0.3;
export function keyOf(sun, nx, nz) {
  const lu = sun[0] * nz - sun[2] * nx,
    ln = sun[0] * nx + sun[2] * nz,
    lv = sun[1];
  const ku = lu + (KEY[0] - lu) * KEY_MIX,
    kn = Math.max(ln, 0.2) + (KEY[2] - Math.max(ln, 0.2)) * KEY_MIX;
  let a = Math.atan2(ku, kn) - Math.atan2(lu, ln);
  a = Math.atan2(Math.sin(a), Math.cos(a));
  a = Math.max(-KEY_TURN, Math.min(KEY_TURN, a));
  const c = Math.cos(a),
    s = Math.sin(a);
  return [lu * c + ln * s, lv, ln * c - lu * s];
}
