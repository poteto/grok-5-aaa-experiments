export const CAST = {
  morpho: {
    id: 'morpho',
    R: 0.068,
    mass: 0.00045,
    hz: 6.5,
    stand: 0.017,
    legs: 4,
    reach: 0.034,
    prob: 0.022,
    body: 0.03,
    top: 1.3,
    bot: -0.55,
    speed: 1.2,
  },
  swallowtail: {
    id: 'swallowtail',
    R: 0.07,
    mass: 0.00073,
    hz: 8.0,
    stand: 0.011,
    legs: 6,
    reach: 0.026,
    prob: 0.034,
    body: 0.038,
    top: 1.45,
    bot: -0.65,
    speed: 1.4,
  },
  julia: {
    id: 'julia',
    R: 0.05,
    mass: 0.00022,
    hz: 8.5,
    stand: 0.013,
    legs: 4,
    reach: 0.028,
    prob: 0.02,
    body: 0.028,
    top: 1.25,
    bot: -0.55,
    speed: 1.1,
  },
};

export const STANCE = [
  [0.22, -0.13],
  [0.22, 0.13],
  [0.05, -0.2],
  [0.05, 0.2],
  [-0.16, -0.18],
  [-0.16, 0.18],
];

const s34 = Math.sin((34 * Math.PI) / 180),
  c34 = Math.cos((34 * Math.PI) / 180);
const sunAt = (deg) => {
  const a = (deg * Math.PI) / 180;
  return [c34 * Math.sin(a), s34, c34 * Math.cos(a)];
};
export const ACTS = [
  {
    id: 'bask',
    plant: 'leafbed',
    species: 'morpho',
    t0: 5,
    t1: 12,
    height: 0.85,
    sun: sunAt(55),
    eye: [0, 0.42, 0.95],
    width: 0.46,
    event: 1.6,
  },
  {
    id: 'feed',
    plant: 'pentas',
    species: 'swallowtail',
    t0: 12,
    t1: 19,
    height: 0.85,
    sun: sunAt(-115),
    eye: [0, 0.16, 1.05],
    width: 0.46,
    event: 3.2,
  },
  {
    id: 'rise',
    plant: 'lantana',
    species: 'julia',
    t0: 19,
    t1: 25,
    height: 0.85,
    sun: sunAt(140),
    eye: [0, 0.1, 1.25],
    width: 0.62,
    event: 3.0,
  },
];

export const P = {
  pos: 0,
  fwd: 3,
  up: 6,
  flap: 9,
  load: 11,
  twist: 13,
  sweep: 15,
  abd: 16,
  head: 18,
  ant: 20,
  prob: 24,
  probe: 25,
  feet: 28,
  grip: 46,
  plane: 52,
  scale: 53,
  visible: 54,
  seed: 55,
  stretch: 56,
  drag: 57,
  curl: 59,
  antLag: 61,
  wstretch: 63,
  camber: 64,
  spare: 66,
};
export const POSE_N = 72;
export function makePose() {
  const p = new Float32Array(POSE_N);
  p[3] = 1;
  p[7] = 1;
  p[P.scale] = 1;
  p[P.visible] = 1;
  return p;
}

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

export function patchAt(perch, a, c) {
  const { n, size, h, b } = perch.patch,
    f = perch.fwd,
    r = V.cross(f, perch.normal),
    N = perch.normal;
  const fi = (a / size + 0.5) * (n - 1),
    fj = (c / size + 0.5) * (n - 1);
  if (fi < 0 || fj < 0 || fi > n - 1 || fj > n - 1) return null;
  const i = Math.min(n - 2, Math.floor(fi)),
    j = Math.min(n - 2, Math.floor(fj)),
    u = fi - i,
    v = fj - j,
    k = i * n + j;
  const h00 = h[k],
    h01 = h[k + 1],
    h10 = h[k + n],
    h11 = h[k + n + 1];
  const near = (u < 0.5 ? 0 : n) + (v < 0.5 ? 0 : 1) + k;
  if (h[near] <= -0.99) return null;
  const g = (x) => (x <= -0.99 ? h[near] : x);
  const A = g(h00),
    B = g(h01),
    C = g(h10),
    D = g(h11),
    st = size / (n - 1);
  const hh = (A * (1 - v) + B * v) * (1 - u) + (C * (1 - v) + D * v) * u;
  const da = Math.max(-2, Math.min(2, (C + D - (A + B)) / (2 * st))),
    dc = Math.max(-2, Math.min(2, (B + D - (A + C)) / (2 * st)));
  return {
    pos: V.mad(V.mad(V.mad(perch.pos, f, a), r, c), N, hh),
    normal: V.norm(V.mad(V.mad(N, f, -da), r, -dc)),
    bone: b[near],
  };
}

export function makePatch(geometry, skin, perch, { n = 33, size = 0.1, depth = 0.05, keep = null } = {}) {
  const f = perch.fwd,
    N = perch.normal,
    r = V.cross(f, N),
    o = perch.pos,
    G = geometry.position,
    I = geometry.index;
  const h = new Float32Array(n * n).fill(-1),
    b = new Int16Array(n * n).fill(perch.bone),
    nv = G.length / 3;
  const L = new Float32Array(nv * 3),
    sc = (n - 1) / size;
  for (let v = 0; v < nv; v++) {
    const x = G[v * 3] - o[0],
      y = G[v * 3 + 1] - o[1],
      z = G[v * 3 + 2] - o[2];
    L[v * 3] = (x * f[0] + y * f[1] + z * f[2]) * sc + (n - 1) / 2;
    L[v * 3 + 1] = (x * r[0] + y * r[1] + z * r[2]) * sc + (n - 1) / 2;
    L[v * 3 + 2] = x * N[0] + y * N[1] + z * N[2];
  }
  for (let t = 0; t < I.length; t += 3) {
    const p = I[t] * 3,
      q = I[t + 1] * 3,
      s = I[t + 2] * 3;
    if (Math.abs(L[p + 2]) > depth) continue;
    const x0 = L[p],
      y0 = L[p + 1],
      x1 = L[q],
      y1 = L[q + 1],
      x2 = L[s],
      y2 = L[s + 1];
    const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2))),
      i1 = Math.min(n - 1, Math.floor(Math.max(x0, x1, x2)));
    const j0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2))),
      j1 = Math.min(n - 1, Math.floor(Math.max(y0, y1, y2)));
    if (i0 > i1 || j0 > j1) continue;
    const sk = I[t] * 4,
      bone = skin[sk + 2] >= 0.5 ? skin[sk] : skin[sk + 1];
    if (keep && !keep(bone)) continue;
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(det) < 1e-12) continue;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const w0 = ((y1 - y2) * (i - x2) + (x2 - x1) * (j - y2)) / det,
          w1 = ((y2 - y0) * (i - x2) + (x0 - x2) * (j - y2)) / det,
          w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const z = w0 * L[p + 2] + w1 * L[q + 2] + w2 * L[s + 2],
          k = i * n + j;
        if (z > h[k] && z < depth) {
          h[k] = z;
          b[k] = bone;
        }
      }
  }
  return { n, size, h, b };
}

export function solveBones(bones, rot, out, ro = 0, oo = 0) {
  for (let i = 0; i < bones.length; i++) {
    const B = bones[i],
      x = rot[ro + i * 3],
      y = rot[ro + i * 3 + 1],
      z = rot[ro + i * 3 + 2],
      th = Math.hypot(x, y, z);
    let a = 1,
      b = 0,
      c = 0,
      d = 0,
      e = 1,
      f = 0,
      g = 0,
      h = 0,
      k = 1;
    if (th > 1e-9) {
      const X = x / th,
        Y = y / th,
        Z = z / th,
        C = Math.cos(th),
        S = Math.sin(th),
        T = 1 - C;
      a = T * X * X + C;
      b = T * X * Y - S * Z;
      c = T * X * Z + S * Y;
      d = T * X * Y + S * Z;
      e = T * Y * Y + C;
      f = T * Y * Z - S * X;
      g = T * X * Z - S * Y;
      h = T * Y * Z + S * X;
      k = T * Z * Z + C;
    }
    const [px, py, pz] = B.head,
      tx = px - (a * px + b * py + c * pz),
      ty = py - (d * px + e * py + f * pz),
      tz = pz - (g * px + h * py + k * pz),
      o = oo + i * 12;
    if (B.parent < 0) {
      out[o] = a;
      out[o + 1] = b;
      out[o + 2] = c;
      out[o + 3] = tx;
      out[o + 4] = d;
      out[o + 5] = e;
      out[o + 6] = f;
      out[o + 7] = ty;
      out[o + 8] = g;
      out[o + 9] = h;
      out[o + 10] = k;
      out[o + 11] = tz;
      continue;
    }
    const q = oo + B.parent * 12;
    for (let r = 0; r < 12; r += 4) {
      const m0 = out[q + r],
        m1 = out[q + r + 1],
        m2 = out[q + r + 2];
      out[o + r] = m0 * a + m1 * d + m2 * g;
      out[o + r + 1] = m0 * b + m1 * e + m2 * h;
      out[o + r + 2] = m0 * c + m1 * f + m2 * k;
      out[o + r + 3] = m0 * tx + m1 * ty + m2 * tz + out[q + r + 3];
    }
  }
  return out;
}
export const xfP = (M, i, p) => {
  const o = i * 12;
  return [
    M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3],
    M[o + 4] * p[0] + M[o + 5] * p[1] + M[o + 6] * p[2] + M[o + 7],
    M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2] + M[o + 11],
  ];
};
export const xfD = (M, i, p) => {
  const o = i * 12;
  return [
    M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2],
    M[o + 4] * p[0] + M[o + 5] * p[1] + M[o + 6] * p[2],
    M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2],
  ];
};

export const DENTS = 6;

export const HERO = {
  id: 'hero',
  plant: 'hero',
  species: 'swallowtail',
  t0: 0,
  t1: 4.0,
  height: 0.75,
  sun: [0.616, 0.559, -0.555],
  eye: [0, 0.55, 1.5],
  aim: [0, 0.02, 0],
  width: 1.0,
  event: 1.1,
  land: 1.1,
  leave: 3.0,
};
