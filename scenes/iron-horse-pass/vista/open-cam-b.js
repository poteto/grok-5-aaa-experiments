//
//
//
//
//
const D = Math.PI / 180,
  ASP = 16 / 9;

export const SHOTS = {
  16: {
    t1: 18.5,
    a: { c: [-50, 0, 9], az: 33, dist: 150, h: 44, H: 108, sx: -0.1, sy: -0.2 },
    b: { c: [-42, 0, 7], az: 36, dist: 156, h: 48 },
  },
  18.5: {
    t1: 22.3,
    a: { c: [2, -15, -1], az: -30, dist: 270, h: 110, H: 170, sx: 0.12, sy: -0.25 },
    b: { c: [10, -15, -2], az: -26, dist: 285, h: 118, H: 172, sx: -0.06 },
  },
  22.3: { t1: 24.7, rel: { back: 1.35, orbit: -20, up: 7, yaw: 6, tilt: 1, size: 0.82 } },
  24.7: {
    t1: 26.8,
    a: { c: [10, -15, -2], az: 39, dist: 255, h: 100, H: 184, sx: -0.05, sy: -0.3 },
    b: { az: 42, dist: 270, h: 106, H: 190 },
  },
  26.8: {
    t1: 35,
    keys: [
      [26.8, { c: [30, -15, -5], az: -12, dist: 230, h: 60, H: 190, sx: -0.04, sy: -0.36 }],
      [30.5, { c: [40, -12, -7], az: -17, dist: 285, h: 88, H: 238, sx: 0.02, sy: -0.44 }],
      [35, { c: [50, -10, -9], az: -22, dist: 345, h: 118, H: 285, sx: -0.04, sy: -0.45 }],
    ],
  },
};

const lerp = (a, b, u) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * u) : a + (b - a) * u);
const blend = (a, b, u) => {
  const o = {};
  for (const k in a) o[k] = lerp(a[k], b[k] ?? a[k], u);
  return o;
};

function place(K) {
  const r = K.az * D,
    c = K.c;
  const P = [c[0] + Math.sin(r) * K.dist, K.h, c[2] + Math.cos(r) * K.dist];
  const f = [c[0] - P[0], c[1] - P[1], c[2] - P[2]],
    L = Math.hypot(...f),
    tn = K.H / 2 / L;
  const az = Math.atan2(f[2], f[0]) - Math.atan(K.sx * tn * ASP),
    el = Math.asin(f[1] / L) - Math.atan(K.sy * tn);
  return {
    position: P,
    target: [P[0] + Math.cos(el) * Math.cos(az) * L, P[1] + Math.sin(el) * L, P[2] + Math.cos(el) * Math.sin(az) * L],
    fovY: (2 * Math.atan(tn)) / D,
    focusDistance: L,
  };
}
function relative(cam, R) {
  const p = cam.position,
    q = cam.target,
    o = (R.orbit || 0) * D,
    co = Math.cos(o),
    so = Math.sin(o),
    s = R.back || 1;
  const x = p[0] - q[0],
    y = p[1] - q[1],
    z = p[2] - q[2],
    L0 = Math.hypot(x, y, z);
  const P = [q[0] + (x * co - z * so) * s, q[1] + y * s + (R.up || 0), q[2] + (x * so + z * co) * s];
  const f = [q[0] - P[0], q[1] - P[1], q[2] - P[2]],
    L = Math.hypot(...f);
  const az = Math.atan2(f[2], f[0]) + (R.yaw || 0) * D,
    el = Math.asin(f[1] / L) + (R.tilt || 0) * D;
  const tn = (Math.tan((cam.fovY * D) / 2) * L0) / L / (R.size || 1);
  return {
    position: P,
    target: [P[0] + Math.cos(el) * Math.cos(az) * L, P[1] + Math.sin(el) * L, P[2] + Math.cos(el) * Math.sin(az) * L],
    fovY: (2 * Math.atan(tn)) / D,
    focusDistance: ((cam.focusDistance || L0) * L) / L0,
  };
}
//
function along(K, t) {
  const n = K.length,
    flat = (k) => [...k.c, k.az, k.dist, k.h, k.H, k.sx, k.sy];
  const F = K.map((k) => flat(k[1]));
  let i = 0;
  while (i < n - 2 && t > K[i + 1][0]) i++;
  const t0 = K[i][0],
    t1 = K[i + 1][0],
    T = t1 - t0,
    u = Math.min(1, Math.max(0, (t - t0) / T));
  const m = (j, c) =>
    j <= 0
      ? (F[1][c] - F[0][c]) / (K[1][0] - K[0][0])
      : j >= n - 1
        ? (0.3 * (F[n - 1][c] - F[n - 2][c])) / (K[n - 1][0] - K[n - 2][0])
        : (F[j + 1][c] - F[j - 1][c]) / (K[j + 1][0] - K[j - 1][0]);
  const u2 = u * u,
    u3 = u2 * u;
  const v = F[i].map(
    (a, c) =>
      (2 * u3 - 3 * u2 + 1) * a +
      (u3 - 2 * u2 + u) * T * m(i, c) +
      (3 * u2 - 2 * u3) * F[i + 1][c] +
      (u3 - u2) * T * m(i + 1, c),
  );
  return { c: v.slice(0, 3), az: v[3], dist: v[4], h: v[5], H: v[6], sx: v[7], sy: v[8] };
}

export function make(S = SHOTS) {
  const out = {};
  for (const k in S) {
    const s = S[k],
      t0 = +k;
    out[k] = {
      t1: s.t1,
      rig: (t, cam) => {
        if (s.rel) return relative(cam, s.rel);
        if (s.keys) return place(along(s.keys, t));
        const u = Math.min(1, Math.max(0, (t - t0) / (s.t1 - t0)));
        return place(blend(s.a, s.b || {}, u));
      },
    };
  }
  return out;
}
export const CAMS = make();
