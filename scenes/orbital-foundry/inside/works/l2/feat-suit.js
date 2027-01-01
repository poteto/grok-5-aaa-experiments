const SPLIT = 0.006,
  RAD = [0.16, 0.066, 0.066, 0.09, 0.09],
  RANGE = { body: [-0.006, 0.006], glove: [0, 0.002] },
  KIND = { seam: 0, flap: 1, pocket: 2, quilt: 3, tape: 4, tab: 5, label: 6, stripe: 7, patch: 8 },
  PI = Math.PI,
  TAU = 6.2831853,
  K = KIND,
  TX = 1.45,
  ALL = 9,
  RAMP = 0.005,
  REACH = 0.07;
function table() {
  const L = [[], [], []],
    mk = (g, side = 0) => {
      const R = RAD[[0, 1, 3][g]],
        put = (k, th, s, hx, hy, a = 0, b = 0) => L[g].push([th * R, s, hx, hy, K[k] + side * 16, a, b, 0]);
      return {
        put,
        ring: (s, w) => put('seam', 0, s + w / 2, ALL, w / 2),
        line: (th, s0, s1, w) => put('seam', th, (s0 + s1) / 2, w / 2, (s1 - s0) / 2),
        tabs: (th, s, hx, hy, nx, ny) => put('tab', th, s, hx, hy, 0, nx + ny * 8),
        wrap: (s, w) => put('tape', 0, s, ALL, w, 1),
      };
    };
  {
    const { put, line, tabs } = mk(0);
    (put('flap', 0, 1.15, 0.085, 0.05),
      put('label', 0, 1.165, 0.035, 0.012, 1),
      put('label', 0.18, 1.228, 0.04, 0.011, 0),
      put('tab', -0.22, 1.228, 0.03, 0.011, 1),
      put('tab', -0.2, 1.372, 0.03, 0.01, 2),
      put('tab', 0.2, 1.372, 0.03, 0.01, 0));
    for (const k of [-1, 1])
      (tabs(k * 0.84, 1.19, 0.035, 0.06, 1, 3),
        put('tape', k * 0.82 + PI, 1.29, 0.012, 0.06),
        line(k * 0.95, 1.36, 1.47, 0.012),
        tabs(k * 1.62, 1.24, 0.028, 0.04, 1, 2),
        tabs(PI + k * 0.78, 1.38, 0.025, 0.02, 1, 1));
    (put('flap', PI, 1.3, 0.08, 0.075),
      put('label', PI, 1.345, 0.05, 0.016, 2),
      tabs(PI, 1.275, 0.06, 0.03, 2, 2),
      put('tape', PI, 1.455, 0.07, 0.011));
  }
  {
    const { put, ring, line } = mk(1),
      l = mk(1, 1).put,
      r = mk(1, 2).put;
    (l('patch', PI / 2 - 0.15, 0.085, 0.033, 0.033, 0),
      r('patch', 1.5, 0.085, 0.033, 0.0205, 1),
      ring(0.2, 0.014),
      line(2.95, 0.215, 0.445, 0.012),
      put('quilt', 2.35, 0.3, 0.035, 0.06, 0.04),
      r('label', 2.4, 0.405, 0.024, 0.012, 2),
      r('tab', 1.2, 0.405, 0.018, 0.012, 0),
      l('tab', 2.35, 0.23, 0.016, 0.01, 0),
      put('tab', -0.2, 0.06, 0.02, 0.012, 0));
  }
  {
    const { put, line, wrap: wrap2 } = mk(2),
      l = mk(2, 1),
      r = mk(2, 2);
    (put('stripe', 0, 0.31, ALL, 0.016),
      wrap2(0.345, 0.013),
      wrap2(0.515, 0.013),
      put('quilt', 0.1, 0.43, 0.055, 0.06, 0.04),
      put('tape', 1.1, 0.43, 0.012, 0.07),
      put('tape', -1.4, 0.43, 0.012, 0.075),
      line(-0.9, 0.13, 0.29, 0.014),
      l.put('pocket', 0, 0.205, 0.045, 0.055),
      l.put('label', 0, 0.22, 0.026, 0.011, 2),
      l.tabs(1.65, 0.18, 0.025, 0.04, 1, 2),
      l.tabs(-2.2, 0.2, 0.03, 0.04, 1, 2),
      r.put('tape', -0.3, 0.2, 0.012, 0.055),
      r.tabs(0.35, 0.22, 0.02, 0.04, 1, 2),
      r.put('label', -2.3, 0.2, 0.03, 0.012, 1));
  }
  {
    const { line } = mk(0);
    for (const k of [-1, 1]) line(k * 1.3, 1.05, 1.33, 0.012);
  }
  {
    const { ring, line } = mk(2);
    (ring(0.272, 0.012), line(1.75, 0.365, 0.5, 0.012));
  }
  return L;
}
const FEATURES = table(),
  TRIM = [
    [
      [4, -1, 0.969, 1.505, 0.822, 0.792, 0.77, 0.743, 0.704, 0.685, 0.678, 0.685, 0.724, 0.841, 1.044, 1.269],
      [4, 1, 0.969, 1.502, 2.47, 2.446, 2.419, 2.416, 2.441, 2.469, 2.471, 2.444, 2.394, 2.328, 2.217, 2.071],
      [
        4, 1, 0.969, 1.505, -0.822, -0.792, -0.77, -0.739, -0.712, -0.683, -0.677, -0.685, -0.724, -0.841, -1.044,
        -1.269,
      ],
      [
        4, -1, 0.969, 1.502, -2.47, -2.446, -2.42, -2.417, -2.44, -2.469, -2.472, -2.444, -2.394, -2.328, -2.217,
        -2.071,
      ],
      [5, -1, -3.991, -2.292, 1.43, 1.422, 1.415, 1.408, 1.404, 1.401, 1.401, 1.404, 1.408, 1.415, 1.422, 1.43],
      [7, -1, 0, 6.283, 1.042, 1.043, 1.044, 1.044, 1.043, 1.043, 1.043, 1.043, 1.044, 1.044, 1.043, 1.042],
      [0, -1, 0.893, 0.959, 1.012, 1.012, 1.011, 1.009, 1.007, 1.003, 0.999, 0.993, 0.986, 0.978, 0.969, 0.959],
      [0, 1, 0.891, 0.959, 2.337, 2.343, 2.35, 2.355, 2.361, 2.365, 2.369, 2.372, 2.374, 2.375, 2.373, 2.372],
      [
        0, -1, 0.893, 0.959, -1.012, -1.012, -1.011, -1.009, -1.007, -1.003, -0.999, -0.993, -0.986, -0.978, -0.969,
        -0.959,
      ],
      [
        0, 1, 0.891, 0.959, -2.337, -2.343, -2.35, -2.355, -2.361, -2.365, -2.369, -2.372, -2.374, -2.375, -2.373,
        -2.372,
      ],
    ],
    [
      [4, -1, 0.17, 0.456, 1.749, 1.75, 1.755, 1.765, 1.782, 1.803, 1.826, 1.851, 1.877, 1.903, 1.925, 1.945],
      [7, 1, -0.001, 6.282, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452],
    ],
    [
      [4, -1, 0.17, 0.456, 1.749, 1.751, 1.755, 1.766, 1.782, 1.802, 1.826, 1.852, 1.878, 1.903, 1.924, 1.945],
      [7, 1, -0.001, 6.282, 0.452, 0.452, 0.452, 0.452, 0.453, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452, 0.452],
    ],
    [
      [4, -1, 0.076, 0.56, 0.302, 0.329, 0.409, 0.515, 0.59, 0.639, 0.696, 0.763, 0.823, 0.813, 0.796, 0.782],
      [4, 1, 0.078, 0.56, 2.989, 2.954, 2.929, 2.885, 2.811, 2.728, 2.648, 2.598, 2.59, 2.554, 2.508, 2.46],
      [7, 1, 0, 6.283, 0.556, 0.556, 0.556, 0.556, 0.555, 0.555, 0.555, 0.555, 0.556, 0.556, 0.556, 0.556],
    ],
    [
      [4, -1, 0.076, 0.56, 0.302, 0.332, 0.409, 0.514, 0.591, 0.639, 0.694, 0.764, 0.822, 0.812, 0.795, 0.782],
      [4, 1, 0.078, 0.56, 2.989, 2.954, 2.929, 2.886, 2.811, 2.728, 2.649, 2.598, 2.591, 2.554, 2.508, 2.46],
      [7, 1, 0, 6.283, 0.556, 0.556, 0.556, 0.556, 0.555, 0.555, 0.555, 0.555, 0.556, 0.556, 0.556, 0.556],
    ],
  ];
function wrinkles() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    j = (a) => (rnd() - 0.5) * 2 * a,
    out = RAD.map(() => []),
    add = (r, th, s, ang, len, w, amp, bow = 0) =>
      out[r].push([th * RAD[r], s, Math.cos(ang), Math.sin(ang), len, w, amp, bow]),
    group = (r, th, s, n, pitch, len, amp, ang = 0, fan2 = 0.25) => {
      for (let i = 0; i < n; i++) {
        const span = pitch * (n - 1),
          m = Math.max(2, Math.round(n * 0.45));
        if (i >= m) break;
        const c = (i / (m - 1)) * 2 - 1,
          k = 1 - 0.4 * c * c;
        add(
          r,
          th + j(0.5),
          s + (c * span) / 2 + j(pitch * 0.4),
          ang + c * fan2 + j(0.2),
          len * 1.35 * k * (0.8 + 0.4 * rnd()),
          0.011 + 0.004 * rnd(),
          amp * 1.25 * k * (0.7 + 0.4 * rnd()),
          c * 0.14 + j(0.1),
        );
      }
    },
    fan = (r, th, s, dir, spread, n, len, amp) => {
      n = Math.min(n, 2);
      for (let i = 0; i < n; i++) {
        const a = dir + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0) + j(0.15),
          l = len * (0.9 + 0.6 * rnd()),
          o = 0.02 + l + 0.02 * rnd();
        add(
          r,
          th + (Math.cos(a) * o) / RAD[r],
          s + Math.sin(a) * o,
          a,
          l,
          0.011 + 0.003 * rnd(),
          amp * 1.2 * (0.7 + 0.5 * rnd()),
          j(0.1),
        );
      }
    };
  for (const k of [1, -1]) {
    const m = (a) => (k > 0 ? a : PI - a);
    (fan(0, k * 1.15, 1.36, m(PI + 0.65), 0.8, 4, 0.06, 0.0032),
      fan(0, k * 2, 1.36, m(-0.65), 0.8, 4, 0.06, 0.0032),
      group(0, k * 1.6, 1.17, 4, 0.035, 0.07, 0.0026, 0.1 * k),
      group(0, PI + k * 0.4, 1.14, 3, 0.03, 0.07, 0.0028, -0.3 * k));
  }
  for (const o of [0, 1]) {
    const A = 1 + o,
      G = 3 + o;
    (group(A, 0.6, 0.3, 6, 0.022, 0.065, 0.0034, 0.05, 0.3),
      group(A, 1.7, 0.3, 4, 0.026, 0.045, 0.003, 0.2, 0.45),
      group(A, -1.4, 0.29, 5, 0.024, 0.06, 0.003, -0.1),
      group(A, 0.3, 0.1, 3, 0.026, 0.05, 0.0026, 0.6),
      group(A, 2.6, 0.11, 3, 0.026, 0.05, 0.0026, -0.6),
      group(A, 1.2, 0.425, 2, 0.02, 0.06, 0.0024, 0.15, 0.1),
      fan(G, -1.3, 0.24, 0 - 0.55, 0.7, 5, 0.07, 0.0034),
      group(G, PI, 0.43, 6, 0.024, 0.08, 0.0036, 0, 0.3),
      group(G, 1.9, 0.43, 4, 0.026, 0.05, 0.003, 0.1, 0.5),
      group(G, -0.9, 0.43, 4, 0.026, 0.05, 0.003, -0.1, -0.5),
      group(G, 0.5, 0.54, 2, 0.016, 0.07, 0.002, 0.05, 0.1));
  }
  return out.map((L) => L.map((w) => w.map((x) => +x.toFixed(5))).sort((a, b) => a[1] - b[1]));
}
const WRINKLES = wrinkles(),
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  wrap = (t) => t - TAU * Math.round(t / TAU),
  bell = (x, w) => Math.exp(-(x / w) * (x / w)),
  param = (q) => {
    const k = q[4] & 15;
    return k === 3 ? Math.round(q[5] * 1e3) : k === 5 ? q[6] || q[5] + 64 * (q[5] > 0) : q[5];
  },
  r4 = (x) => +(+x).toFixed(4);
function free(r, s, th) {
  if (r === 0) return ss(1.06, 1.1, s) * ss(1.47, 1.42, s);
  if (r <= 2) return ss(0.03, 0.07, s) * ss(0.45, 0.425, s) * ss(0.012, 0.035, Math.abs(s - 0.156));
  let m = ss(0.08, 0.13, s) * ss(0.555, 0.53, s);
  return (r === 4 && (m *= ss(0.8, 1.3, Math.hypot(Math.abs(wrap(th - 1.3)) / 0.75, (s - 0.1) / 0.1))), m);
}
const hsh = (i, s) => {
  let h = Math.imul((i + 4096) | 0, 668265261) ^ Math.imul(s | 0, 374761393);
  return ((h = Math.imul(h ^ (h >>> 15), 739982445)), (h ^= h >>> 12), (h >>> 8) / 16777216);
};
function gather(al, o, seed, n = 0) {
  if (o <= 0 || o >= REACH) return 0;
  const G = 0.045,
    k0 = Math.floor(al / G);
  let v = 0;
  for (let j = -1; j <= 1; j++) {
    const k = k0 + j,
      kk = n ? ((k % n) + n) % n : k,
      a = hsh(kk, seed),
      b = hsh(kk, seed + 1e3),
      c = hsh(kk, seed + 2e3);
    if (c < 0.5) continue;
    const len = 0.045 + 0.025 * b,
      u = o / len;
    if (u >= 1) continue;
    const x = al - (k + 0.25 + 0.5 * a) * G - (c - 0.75) * 0.8 * o,
      w = 0.007 + 0.003 * b + 0.05 * o,
      z = x / w,
      env = ss(0.002, 0.014, o) * (1 - ss(0.35, 1, u)) * (0.55 + (c - 0.5) * 1.1) * (1 - ss(0.026, 0.04, Math.abs(x)));
    v += (0.4 * Math.exp(-(z - 1.8) * (z - 1.8)) + 0.25 * Math.exp(-(z + 1.8) * (z + 1.8)) - Math.exp(-z * z)) * env;
  }
  return v;
}
const cells = (C) => Math.round(C / 0.045),
  BIN = 0.02,
  V0 = [0.8, -0.2, -0.2, -0.1, -0.1],
  NB = 48,
  REG = RAD.map((R, r) => {
    const side = r === 2 || r === 4 ? 2 : 1,
      mx = r === 0 ? TX : side === 2 ? -1 : 1,
      my = r === 0 ? 1 : -1,
      F = FEATURES[(r + 1) >> 1]
        .filter((q) => !(q[4] >> 4) || q[4] >> 4 === side)
        .map((q, n) => ({ n, x: r4(q[0]), y: r4(q[1]), hx: r4(q[2]), hy: r4(q[3]), k: q[4] & 15, p: param(q) })),
      bins = Array.from({ length: NB }, () => ({ f: [], w: [] })),
      put = (key, o, y, e) => {
        for (
          let b = Math.max(0, Math.floor((y - e - V0[r]) / BIN));
          b <= Math.min(NB - 1, Math.floor((y + e - V0[r]) / BIN));
          b++
        )
          bins[b][key].push(o);
      };
    for (const f of F) put('f', f, f.y, f.hy + REACH);
    for (const w of WRINKLES[r]) put('w', w, w[1], Math.abs(w[3]) * w[4] + Math.abs(w[7]) * w[4] + 5 * w[5]);
    return { R, C: R * TAU, mx, my, bins };
  });
let H = 0,
  CV = 0;
function body(u, v, lead, part) {
  ((H = 0), (CV = 0));
  const r = Math.floor((v + 4) / 8) - 1;
  if (r < 0 || r > 4) return;
  const G = REG[r],
    s = v - 8 * (r + 1),
    th = wrap(u / G.R),
    x = th * G.R,
    b = G.bins[Math.floor((s - V0[r]) / BIN)];
  if (!b) return;
  let h = 0,
    stiff = 0,
    cv = 0;
  if (part !== 2)
    for (const f of b.f) {
      const dy = s - f.y,
        k = f.k,
        p = f.p,
        rc = k === 0 ? REACH : 0.03;
      if (Math.abs(dy) > f.hy + rc || (k === 7 && !lead)) continue;
      let dx = x - f.x;
      dx -= G.C * Math.round(dx / G.C);
      let qx = dx * G.mx,
        qy = dy * G.my,
        hx = f.hx,
        hy = f.hy;
      if (Math.abs(qx) > hx + rc) continue;
      let rad = Math.min(0.008, Math.min(hx, hy) * 0.5);
      if ((k === 8 && p < 0.5 && (rad = hx), k === 5 && p > 7 && p < 64)) {
        const nx = p % 8,
          ny = Math.floor(p / 8),
          cx = (hx * 2) / nx,
          cy = (hy * 2) / ny;
        ((qx = qx + hx - (Math.min(nx - 1, Math.max(0, Math.floor((qx + hx) / cx))) + 0.5) * cx),
          (qy = qy + hy - (Math.min(ny - 1, Math.max(0, Math.floor((qy + hy) / cy))) + 0.5) * cy),
          (hx = cx / 2 - 0.005),
          (hy = cy / 2 - 0.006),
          (rad = 0.003));
      }
      const ex = Math.abs(qx) - hx + rad,
        ey = Math.abs(qy) - hy + rad;
      let d = Math.hypot(Math.max(ex, 0), Math.max(ey, 0)) + Math.min(Math.max(ex, ey), 0) - rad;
      if (k === 0) {
        const vert = hy > hx,
          w = 2 * Math.min(hx, hy),
          fd = (vert ? qx : qy) + w / 2,
          al = vert ? s : x,
          fk = vert ? 1 - ss(hy - 0.03, hy, Math.abs(dy)) : 1,
          lap = ss(-RAMP / 2, RAMP / 2, fd) * (1 - ss(w - RAMP / 2, w + RAMP / 2, fd)),
          g = bell(fd + 0.002, 0.0035),
          g2 = bell(fd - w - 0.002, 0.0035),
          o2 = Math.max(-fd, fd - w, 0),
          nc = vert ? 0 : cells(G.C),
          pk = gather(vert ? al : (al * nc * 0.045) / G.C, o2, f.n * 2 + (fd > 0 ? 1 : 0), nc);
        ((h += (0.0016 * lap - 0.0012 * g - 6e-4 * g2 + 0.0026 * pk) * fk),
          (cv = Math.max(cv, Math.max(g, 0.6 * g2, -pk * 0.3) * fk)),
          (stiff = Math.max(stiff, (1 - ss(w / 2, w / 2 + 0.015, Math.abs(fd - w / 2))) * fk)));
        continue;
      }
      let A = 0.0024;
      k === 1
        ? (A = 0.0034 * (0.45 + 0.55 * sat(0.5 - qy / (2 * hy))))
        : k === 2 || k === 3
          ? (A = 0.0034)
          : k === 4
            ? (A = p > 0.5 ? 0.0032 : 0.0026)
            : k === 7
              ? (A = 0.0015)
              : k === 5
                ? (A = 0.002)
                : (k === 6 || (d -= 0.003), (A = 0.0012));
      const m = sat(0.5 - d / RAMP),
        e = m * m * (3 - 2 * m);
      let t = A * e;
      if (((k === 1 || k === 4) && (t += 8e-4 * ss(0.002, 0.012, -d)), (k === 2 || k === 3) && d < 0)) {
        const P = k === 2 ? 1 : p * 0.001,
          c = k === 2 ? qy - hy * 0.3 + 0.5 : (qy + hy) / P - Math.floor((qy + hy) / P) - 0.5,
          cd = (0.5 - Math.abs(c)) * P,
          inn = ss(0.004, 0.014, -d),
          ch = bell(cd, 0.005) * inn;
        ((t += (k === 2 ? 0.0012 * sat(-d / 0.03) : 0.0016 * Math.cos(c * TAU)) * inn - 0.0014 * ch),
          (cv = Math.max(cv, ch * 0.8)));
      }
      const o = Math.max(d, 0),
        dip = bell(o - 0.004, 0.005) * (1 - e) * (1 - ss(0.015, 0.03, o));
      ((h += t - (8e-4 * dip * A) / 0.003),
        (cv = Math.max(cv, (dip * A) / 0.003)),
        (stiff = Math.max(stiff, 1 - ss(0, k === 8 ? 0.025 : 0.012, d))));
    }
  if (part !== 2)
    for (let qi = 0; qi < TRIM[r].length; qi++) {
      const q = TRIM[r][qi],
        rnd = q[0] & 1,
        a0 = q[2],
        a1 = q[3];
      let a = s;
      rnd && ((a = a0 + (((((th - a0) / TAU) % 1) + 1) % 1) * TAU), a > a1 && a - TAU > a0 - (a - a1) && (a -= TAU));
      const ov = Math.max(a0 - a, a - a1, 0) * (rnd ? (q[0] & 2 ? 0 : G.R) : 1);
      if (ov > 0.015) continue;
      const t = sat((a - a0) / (a1 - a0)) * 11,
        i = Math.min(t | 0, 10),
        c0 = q[4 + i],
        c1 = q[5 + i],
        c = c0 + (c1 - c0) * (t - i),
        st = (a1 - a0) / 11;
      let d, al;
      if (rnd) {
        const sl = (c1 - c0) / (st * G.R);
        ((d = (s - c) / Math.sqrt(1 + sl * sl)), (al = (a - a0) * G.R));
      } else {
        const sl = ((c1 - c0) * G.R) / st;
        ((d = (wrap(th - c) * G.R) / Math.sqrt(1 + sl * sl)), (al = a - a0));
      }
      q[1] < 0 && (d = -d);
      const o = Math.max(-d, d - 0.012, 0);
      if (o > REACH + 0.002) continue;
      const k = (1 - ss(0, 0.015, ov)) * (r === 0 ? ss(1.03, 1.07, s) : 1),
        nc = rnd ? cells(G.C) : 0,
        pk = gather(rnd ? (al * nc * 0.045) / G.C : al, o - 0.002, 200 + qi * 2 + (d > 0 ? 1 : 0), nc) * k;
      ((h += 0.0026 * pk), (cv = Math.max(cv, -pk * 0.3)), (stiff = Math.max(stiff, (1 - ss(0.004, 0.02, o)) * k)));
    }
  if (part !== 1) {
    const fr = free(r, s, th) * (1 - stiff);
    if (fr > 0)
      for (const w of b.w) {
        let dx = x - w[0];
        dx -= G.C * Math.round(dx / G.C);
        const dy = s - w[1],
          a = (dx * w[2] + dy * w[3]) / w[4];
        if (a <= -1 || a >= 1) continue;
        const e = 1 - a * a,
          z = (-dx * w[3] + dy * w[2] - w[7] * w[4] * (a * a - 0.3)) / (w[5] * (0.6 + 0.4 * e));
        if (z > 5 || z < -5) continue;
        const val = Math.exp(-z * z * (z < 0 ? 1.1 : 0.8)),
          roll = Math.exp(-(z - 1.8) * (z - 1.8) * 0.6) + 0.6 * Math.exp(-(z + 1.6) * (z + 1.6) * 0.7),
          k = e * Math.sqrt(e) * fr * (1 - ss(3.5, 5, Math.abs(z)));
        ((h += (0.6 * roll - val) * w[6] * k), (cv = Math.max(cv, (val * k * w[6]) / 0.0035)));
      }
  }
  ((H = 0.006 * Math.tanh(h / 0.006)), (CV = sat(cv)));
}
const DIG = [
  [0.097, 0.045, 0.072, 0.0116],
  [0.106, 0.049, 0.08, 0.0118],
  [0.101, 0.046, 0.076, 0.0113],
  [0.083, 0.037, 0.06, 0.0103],
  [0.101, 0.044, 0.075, 0.0131],
];
function glovePart(n) {
  return (
    (n = String(n || '')),
    /finger/i.test(n) ? 1 : /grip|palm/i.test(n) ? 2 : /back/i.test(n) ? 3 : /cuff/i.test(n) ? 4 : 0
  );
}
function glove(g, u, v, edge) {
  if (((H = 0), (CV = 0), g === 1)) {
    const i = Math.min(4, Math.max(0, Math.floor((v + 0.1) / 0.37))),
      D = DIG[i],
      s = v - i * 0.37,
      aa = Math.abs(wrap(u / D[3])),
      m = 1 - ss(0.9, 1.5, aa),
      jd = Math.min(Math.abs(s - D[1]), Math.abs(s - D[2])),
      pad = ss(0.004, 0.012, jd) * ss(0, 0.012, s) * (1 - ss(D[0] - 0.03, D[0] - 0.015, s)),
      cr = Math.sin(s * 700 + aa * 1.5) * (1 - ss(0.004, 0.01, jd));
    ((H = m * (0.0012 * pad + 4e-4 * (cr + (1 - ss(0.004, 0.01, jd))))), (CV = m * (1 - ss(0.002, 0.01, jd)) * 0.7));
  } else if (g === 3) {
    const fan = 0.7 + 0.3 * sat((v - 0.02) / 0.07),
      c = (u / fan + 0.0105) / 0.024,
      f = c - Math.floor(c) - 0.5,
      inn = ss(0.004, 0.012, edge) * ss(0.04, 0.055, v),
      pad = Math.cos(f * TAU) * 0.5 + 0.5,
      st = sat(0.5 - (Math.abs(v - 0.034) - 0.008) / 0.004);
    ((H = Math.max(0.0016 * pad * inn, 0.0014 * st)),
      (CV = Math.max((1 - pad) * inn * 0.7, bell(Math.abs(v - 0.034) - 0.011, 0.003) * 0.7)));
  } else if (g === 4) {
    const d = Math.abs(v + 0.012) - 0.011,
      st = sat(0.5 - d / 0.004);
    ((H = Math.max(0.0015 * st, 5e-4 * (1 + Math.sin(u * 523.6)) * ss(0, 0.004, d))),
      (CV = bell(d - 0.003, 0.003) * 0.7));
  }
}
function evalAt(u, v, at) {
  const n = (at && (at.part || at.mat)) || '';
  at && (at.kind === 'glove' || (!at.kind && /glove/i.test(n)))
    ? glove(at.g || glovePart(n), u, v, at.mask ?? at.edge ?? 0.05)
    : body(u, v, at?.lead ? 1 : 0, at?.layer === 'sewn' ? 1 : at?.layer === 'wrinkle' ? 2 : 0);
}
function height(u, v, at) {
  return (evalAt(u, v, at), H);
}
function cavity(u, v, at) {
  return (evalAt(u, v, at), CV);
}
function heights(uv, at, out = new Float32Array(uv.length / 2), cav, edge) {
  const a = { ...at };
  a.kind === 'glove' && (a.g = glovePart(a.part || a.mat));
  for (let i = 0; i < out.length; i++)
    (edge && (a.mask = edge[i]), evalAt(uv[2 * i], uv[2 * i + 1], a), (out[i] = H), cav && (cav[i] = CV));
  return out;
}
const rows = [],
  head = [],
  head2 = [];
{
  let n = 10;
  (RAD.forEach((R, r) => {
    const side = r === 2 || r === 4 ? 2 : 1,
      L = FEATURES[(r + 1) >> 1].filter((q) => !(q[4] >> 4) || q[4] >> 4 === side),
      f0 = n;
    for (const q of L) (rows.push([r4(q[0]), r4(q[1]), r4(q[2]), r4(q[3])], [q[4] & 15, param(q), 0, 0]), (n += 2));
    const w0 = n;
    for (const w of WRINKLES[r]) (rows.push(w.slice(0, 4), w.slice(4)), (n += 2));
    const t0 = n;
    for (let qi = 0; qi < TRIM[r].length; qi++) {
      const q = TRIM[r][qi];
      for (let i = 0; i < 16; i += 4) rows.push(q.slice(i, i + 4));
      n += 4;
    }
    (head.push([f0, L.length, w0, WRINKLES[r].length]), head2.push([t0, TRIM[r].length, R, 0]));
  }),
    rows.unshift(...head, ...head2));
}
const layout = () => rows.flat(),
  f5 = (v) => {
    const s = String(+(+v).toFixed(5));
    return /[.e]/.test(s) ? s : s + '.';
  };
function wgsl(offset = -1) {
  return (
    (offset < 0
      ? `const fsu_T = array<vec4f, ${rows.length}>(${rows.map((r) => `vec4f(${r.map(f5).join(',')})`).join(',')});
fn fsu_t(i: u32) -> vec4f { return fsu_T[i]; }`
      : `fn fsu_t(i: u32) -> vec4f { return tx_layout(i + ${offset}u); }`) +
    `
fn fsu_s(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn fsu_w(t: f32) -> f32 { return t - 6.2831853 * round(t / 6.2831853); }
fn fsu_b(x: f32, w: f32) -> f32 { let t = x / w; return exp(-t * t); }
fn fsu_free(r: u32, s: f32, th: f32) -> f32 {
  if (r == 0u) { return fsu_s(1.06, 1.1, s) * fsu_s(1.47, 1.42, s); }
  if (r <= 2u) { return fsu_s(0.03, 0.07, s) * fsu_s(0.45, 0.425, s) * fsu_s(0.012, 0.035, abs(s - 0.156)); }
  var m = fsu_s(0.08, 0.13, s) * fsu_s(0.555, 0.53, s);
  if (r == 4u) { m *= fsu_s(0.8, 1.3, length(vec2f(abs(fsu_w(th - 1.3)) / 0.75, (s - 0.1) / 0.1))); }
  return m;
}
fn fsu_h(i: f32, s: u32) -> f32 { var h = (u32(i + 4096.0) * 0x27d4eb2du) ^ (s * 0x165667b1u); h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h ^= h >> 12u; return f32(h >> 8u) / 16777216.0; }
fn fsu_g(al: f32, o: f32, seed: u32, n: f32) -> f32 {
  if (o <= 0.0 || o >= 0.07) { return 0.0; }
  let k0 = floor(al / 0.045); var v = 0.0;
  for (var j = -1; j <= 1; j++) {
    let k = k0 + f32(j); let kk = select(k, k - n * floor((k + 0.5) / max(n, 1.0)), n > 0.0);
    let c = fsu_h(kk, seed + 2000u);
    if (c < 0.5) { continue; }
    let a = fsu_h(kk, seed); let b = fsu_h(kk, seed + 1000u);
    let u = o / (0.045 + 0.025 * b);
    if (u >= 1.0) { continue; }
    let x = al - (k + 0.25 + 0.5 * a) * 0.045 - (c - 0.75) * 0.8 * o; let z = x / (0.007 + 0.003 * b + 0.05 * o);
    let env = fsu_s(0.002, 0.014, o) * (1.0 - fsu_s(0.35, 1.0, u)) * (0.55 + (c - 0.5) * 1.1) * (1.0 - fsu_s(0.026, 0.04, abs(x)));
    v += (0.4 * exp(-(z - 1.8) * (z - 1.8)) + 0.25 * exp(-(z + 1.8) * (z + 1.8)) - exp(-z * z)) * env;
  }
  return v;
}
// (height, cavity, stiffness) of the body at raw uv. lead 1 adds the leg stripe.
fn feat_suit3(uv: vec2f, lead: f32) -> vec3f {
  let ri = floor((uv.y + 4.0) / 8.0) - 1.0;
  if (ri < 0.0 || ri > 4.0) { return vec3f(0); }
  let r = u32(ri); let I = vec4u(fsu_t(r)); let J = fsu_t(r + 5u); let R = J.z; let C = R * 6.2831853;
  let s = uv.y - 8.0 * (ri + 1.0); let th = fsu_w(uv.x / R); let x = th * R;
  let M = select(vec2f(select(1.0, -1.0, r == 2u || r == 4u), -1.0), vec2f(1.45, 1.0), r == 0u);
  var h = 0.0; var stiff = 0.0; var cv = 0.0;
  for (var i = 0u; i < I.y; i++) {
    let A = fsu_t(I.x + i * 2u); let dy = s - A.y;
    if (abs(dy) > A.w + 0.07) { continue; }
    let B = fsu_t(I.x + i * 2u + 1u); let k = u32(B.x); let p = B.y; let rc = select(0.03, 0.07, k == 0u);
    if (abs(dy) > A.w + rc) { continue; }
    if (k == 7u && lead < 0.5) { continue; }
    var dx = x - A.x; dx -= C * round(dx / C);
    var q = vec2f(dx, dy) * M; var hh = A.zw;
    if (abs(q.x) > hh.x + rc) { continue; }
    var rad = min(0.008, min(hh.x, hh.y) * 0.5);
    if (k == 8u && p < 0.5) { rad = hh.x; }
    if (k == 5u && p > 7.0 && p < 64.0) {
      let n = vec2f(p % 8.0, floor(p / 8.0)); let c = hh * 2.0 / n;
      q = q + hh - (clamp(floor((q + hh) / c), vec2f(0), n - 1.0) + 0.5) * c; hh = c * 0.5 - vec2f(0.005, 0.006); rad = 0.003;
    }
    let e2 = abs(q) - hh + rad;
    var d = length(max(e2, vec2f(0))) + min(max(e2.x, e2.y), 0.0) - rad;
    if (k == 0u) {
      let vert = hh.y > hh.x; let w = 2.0 * min(hh.x, hh.y); let fd = select(q.y, q.x, vert) + w * 0.5; let al = select(x, s, vert);
      let fk = select(1.0, 1.0 - fsu_s(hh.y - 0.03, hh.y, abs(dy)), vert);
      let lap = fsu_s(-0.0025, 0.0025, fd) * (1.0 - fsu_s(w - 0.0025, w + 0.0025, fd));
      let g = fsu_b(fd + 0.002, 0.0035); let g2 = fsu_b(fd - w - 0.002, 0.0035);
      let o = max(max(-fd, fd - w), 0.0);
      let nc = select(floor(C / 0.045 + 0.5), 0.0, vert); let pk = fsu_g(select(al * nc * 0.045 / C, al, vert), o, i * 2u + select(0u, 1u, fd > 0.0), nc);
      h += (0.0016 * lap - 0.0012 * g - 0.0006 * g2 + 0.0026 * pk) * fk;
      cv = max(cv, max(max(g, 0.6 * g2), -pk * 0.3) * fk);
      stiff = max(stiff, (1.0 - fsu_s(w * 0.5, w * 0.5 + 0.015, abs(fd - w * 0.5))) * fk);
      continue;
    }
    var a = 0.0024;
    if (k == 1u) { a = 0.0034 * (0.45 + 0.55 * saturate(0.5 - q.y / (2.0 * hh.y))); }
    else if (k <= 3u) { a = 0.0034; } else if (k == 4u) { a = select(0.0026, 0.0032, p > 0.5); }
    else if (k == 7u) { a = 0.0015; } else if (k == 5u) { a = 0.002; } else if (k == 6u) { a = 0.0012; } else { d -= 0.003; a = 0.0012; }
    let m = saturate(0.5 - d / 0.005); let e = m * m * (3.0 - 2.0 * m);
    var t = a * e;
    if (k == 1u || k == 4u) { t += 0.0008 * fsu_s(0.002, 0.012, -d); }
    if ((k == 2u || k == 3u) && d < 0.0) {
      let P = select(p * 0.001, 1.0, k == 2u); let c = select(fract((q.y + hh.y) / P) - 0.5, q.y - hh.y * 0.3 + 0.5, k == 2u);
      let inn = fsu_s(0.004, 0.014, -d); let ch = fsu_b((0.5 - abs(c)) * P, 0.005) * inn;
      t += select(0.0016 * cos(c * 6.2831853), 0.0012 * saturate(-d / 0.03), k == 2u) * inn - 0.0014 * ch;
      cv = max(cv, ch * 0.8);
    }
    let o = max(d, 0.0); let dip = fsu_b(o - 0.004, 0.005) * (1.0 - e) * (1.0 - fsu_s(0.015, 0.03, o)) * a / 0.003;
    h += t - 0.0008 * dip; cv = max(cv, dip);
    stiff = max(stiff, 1.0 - fsu_s(0.0, select(0.012, 0.025, k == 8u), d));
  }
  for (var i = 0u; i < u32(J.y); i++) {
    let o4 = u32(J.x) + i * 4u; let S = fsu_t(o4); let fl = u32(S.x); let rnd = (fl & 1u) != 0u;
    var a = s;
    if (rnd) { a = S.z + fract((th - S.z) / 6.2831853) * 6.2831853; if (a > S.w && a - 6.2831853 > S.z - (a - S.w)) { a -= 6.2831853; } }
    let ov = max(max(S.z - a, a - S.w), 0.0) * select(1.0, select(R, 0.0, (fl & 2u) != 0u), rnd);
    if (ov > 0.015) { continue; }
    let t = saturate((a - S.z) / (S.w - S.z)) * 11.0; let j = min(u32(t), 10u);
    let c0 = fsu_t(o4 + 1u + j / 4u)[j % 4u]; let c1 = fsu_t(o4 + 1u + (j + 1u) / 4u)[(j + 1u) % 4u];
    let c = mix(c0, c1, t - f32(j)); let st = (S.w - S.z) / 11.0;
    var d: f32; var al: f32;
    if (rnd) { let sl = (c1 - c0) / (st * R); d = (s - c) / sqrt(1.0 + sl * sl); al = (a - S.z) * R; }
    else { let sl = (c1 - c0) * R / st; d = fsu_w(th - c) * R / sqrt(1.0 + sl * sl); al = a - S.z; }
    if (S.y < 0.0) { d = -d; }
    let o = max(max(-d, d - 0.012), 0.0);
    if (o > 0.072) { continue; }
    let k = (1.0 - fsu_s(0.0, 0.015, ov)) * select(1.0, fsu_s(1.03, 1.07, s), r == 0u);
    let nc = select(0.0, floor(C / 0.045 + 0.5), rnd); let pk = fsu_g(select(al, al * nc * 0.045 / C, rnd), o - 0.002, 200u + i * 2u + select(0u, 1u, d > 0.0), nc) * k;
    h += 0.0026 * pk; cv = max(cv, -pk * 0.3);
    stiff = max(stiff, (1.0 - fsu_s(0.004, 0.02, o)) * k);
  }
  let fr = fsu_free(r, s, th) * (1.0 - stiff);
  if (fr > 0.0) {
    for (var i = 0u; i < I.w; i++) {
      let W = fsu_t(I.z + i * 2u); let dy = s - W.y;
      if (abs(dy) > 0.2) { continue; }
      let Q = fsu_t(I.z + i * 2u + 1u);
      var dx = x - W.x; dx -= C * round(dx / C);
      let a = (dx * W.z + dy * W.w) / Q.x;
      if (abs(a) >= 1.0) { continue; }
      let e = 1.0 - a * a; let z = (-dx * W.w + dy * W.z - Q.w * Q.x * (a * a - 0.3)) / (Q.y * (0.6 + 0.4 * e));
      if (abs(z) > 5.0) { continue; }
      let val = exp(-z * z * select(0.8, 1.1, z < 0.0));
      let roll = exp(-(z - 1.8) * (z - 1.8) * 0.6) + 0.6 * exp(-(z + 1.6) * (z + 1.6) * 0.7);
      let k = e * sqrt(e) * fr * (1.0 - fsu_s(3.5, 5.0, abs(z)));
      h += (0.6 * roll - val) * Q.z * k; cv = max(cv, val * k * Q.z / 0.0035);
    }
  }
  return vec3f(0.006 * tanh(clamp(h / 0.006, -8.0, 8.0)), saturate(cv), stiff);
}
fn feat_suit(uv: vec2f) -> f32 { return feat_suit3(uv, 0.0).x; }
const fsu_D = array<vec4f, 5>(${DIG.map((r) => `vec4f(${r.map(f5).join(',')})`).join(',')});
//                                                                                                    
fn feat_suit_glove(uv: vec2f, g: u32, edge: f32) -> vec2f {
  if (g == 1u) {
    let i = clamp(i32(floor((uv.y + 0.1) / 0.37)), 0, 4); let D = fsu_D[i]; let s = uv.y - f32(i) * 0.37; let aa = abs(fsu_w(uv.x / D.w));
    let m = 1.0 - fsu_s(0.9, 1.5, aa); let jd = min(abs(s - D.y), abs(s - D.z));
    let pad = fsu_s(0.004, 0.012, jd) * fsu_s(0.0, 0.012, s) * (1.0 - fsu_s(D.x - 0.03, D.x - 0.015, s));
    let jn = 1.0 - fsu_s(0.004, 0.01, jd);
    return vec2f(m * (0.0012 * pad + 0.0004 * (sin(s * 700.0 + aa * 1.5) * jn + jn)), m * (1.0 - fsu_s(0.002, 0.01, jd)) * 0.7);
  }
  if (g == 3u) {
    let fan = 0.7 + 0.3 * saturate((uv.y - 0.02) / 0.07); let f = fract((uv.x / fan + 0.0105) / 0.024) - 0.5;
    let inn = fsu_s(0.004, 0.012, edge) * fsu_s(0.04, 0.055, uv.y); let pad = cos(f * 6.2831853) * 0.5 + 0.5;
    let sd = abs(uv.y - 0.034);
    return vec2f(max(0.0016 * pad * inn, 0.0014 * saturate(0.5 - (sd - 0.008) / 0.004)), max((1.0 - pad) * inn, fsu_b(sd - 0.011, 0.003)) * 0.7);
  }
  if (g == 4u) {
    let d = abs(uv.y + 0.012) - 0.011;
    return vec2f(max(0.0015 * saturate(0.5 - d / 0.004), 0.0005 * (1.0 + sin(uv.x * 523.6)) * fsu_s(0.0, 0.004, d)), fsu_b(d - 0.003, 0.003) * 0.7);
  }
  return vec2f(0);
}
`
  );
}
const WGSL = wgsl(-1);
export { FEATURES, KIND, RAD, RANGE, SPLIT, TRIM, WGSL, WRINKLES, cavity, gather, height, heights, layout, wgsl };
