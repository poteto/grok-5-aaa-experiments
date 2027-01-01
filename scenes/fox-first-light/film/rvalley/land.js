import { vnoise, fbm, clamp, sat, lerp, sstep } from '../trees/util.js';

export const LAND = { on: 1, k: 1, rough: 1, lip: 1 };
const D = Math.PI / 180;

export const EYE = [-1.5, 1.6, 6];
export const polar = (x, z) => [Math.hypot(x - EYE[0], z - EYE[2]), Math.atan2(x - EYE[0], -(z - EYE[2])) / D];
export const at = (b, d) => [EYE[0] + Math.sin(b * D) * d, EYE[2] - Math.cos(b * D) * d];

export const SPURS = [
  {
    id: 0,
    pts: [
      [-80, 150, -1.2],
      [-64, 165, -1.8],
      [-52, 185, -2.6],
      [-42, 215, -3.6],
      [-34, 250, -5.2],
      [-29, 275, -8],
    ],
    front: 0.5,
    back: 0.3,
    wood: 1.0,
    size: 0.75,
  },
  {
    id: 1,
    pts: [
      [-4, 300, -3.6],
      [-10, 320, -4.2],
      [-16, 350, -4.9],
      [-22, 380, -6.0],
      [-26, 400, -8.5],
    ],
    front: 0.5,
    back: 0.3,
    wood: 1.0,
    size: 0.85,
  },
  {
    id: 2,
    pts: [
      [-82, 380, 1.8],
      [-66, 400, 1.2],
      [-52, 430, 0.3],
      [-42, 470, -0.9],
      [-33, 520, -2.6],
      [-26, 560, -5.5],
    ],
    front: 0.55,
    back: 0.32,
    wood: 1.0,
    size: 1.0,
  },
  {
    id: 3,
    pts: [
      [4, 560, -0.2],
      [-4, 600, -0.9],
      [-11, 650, -1.9],
      [-18, 700, -3.0],
      [-23, 740, -5.5],
    ],
    front: 0.55,
    back: 0.32,
    wood: 0.95,
    size: 1.05,
  },
  {
    id: 4,
    pts: [
      [-64, 720, 2.8],
      [-50, 740, 2.2],
      [-40, 780, 1.3],
      [-31, 840, 0.2],
      [-24, 900, -1.6],
      [-19, 940, -4.0],
    ],
    front: 0.55,
    back: 0.3,
    wood: 0.9,
    size: 1.1,
  },
];
for (const S of SPURS) {
  S.P = S.pts.map(([b, d, e]) => {
    const [x, z] = at(b, d);
    return [x, z, EYE[1] + Math.tan(e * D) * d, d];
  });
  S.len = [0];
  for (let i = 1; i < S.P.length; i++)
    S.len.push(S.len[i - 1] + Math.hypot(S.P[i][0] - S.P[i - 1][0], S.P[i][1] - S.P[i - 1][1]));
  const m = S.P[S.P.length - 1][3] * 0.6;
  S.box = [
    Math.min(...S.P.map((p) => p[0])) - m,
    Math.max(...S.P.map((p) => p[0])) + m,
    Math.min(...S.P.map((p) => p[1])) - m,
    Math.max(...S.P.map((p) => p[1])) + m,
  ];
}

const Q = { s: 0, c: 0, u: 0, y: 0, d: 0, w: 0 };

export function onSpur(S, x, z) {
  if (x < S.box[0] || x > S.box[1] || z < S.box[2] || z > S.box[3]) return null;
  let best = 1e18,
    bi = 0,
    bt = 0;
  for (let i = 0; i < S.P.length - 1; i++) {
    const a = S.P[i],
      b = S.P[i + 1],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l2 = dx * dx + dz * dz;
    const t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / l2),
      ex = x - a[0] - dx * t,
      ez = z - a[1] - dz * t,
      e = ex * ex + ez * ez;
    if (e < best) {
      best = e;
      bi = i;
      bt = t;
    }
  }
  const a = S.P[bi],
    b = S.P[bi + 1],
    px = lerp(a[0], b[0], bt),
    pz = lerp(a[1], b[1], bt),
    d = lerp(a[3], b[3], bt);
  const dist = Math.sqrt(best),
    front = Math.hypot(x - EYE[0], z - EYE[2]) < d;
  const tot = S.len[S.len.length - 1],
    s = lerp(S.len[bi], S.len[bi + 1], bt),
    u = s / tot;
  const w = d * (front ? S.front : S.back) * lerp(1, 0.55, sstep(0.6, 1, u));
  if (dist > w * 1.25) return null;
  Q.s = s;
  Q.u = u;
  Q.y = lerp(a[2], b[2], bt);
  Q.d = d;
  Q.w = w;
  Q.c = ((front ? -1 : 1) * dist) / w;
  return Q;
}

const smax = (a, b, k) => {
  const h = sat(0.5 + (0.5 * (a - b)) / k);
  return lerp(b, a, h) + k * h * (1 - h);
};

export function sector(x, z) {
  const [d, b] = polar(x, z);
  if (d < 60 || d > 2680) return 0;
  const right = lerp(-12, 4, sstep(150, 600, d)) + 4 * sstep(800, 1300, d);
  return (
    sstep(60, 120, d) *
    (1 - sstep(850, 1200, Math.hypot(x, z))) *
    (1 - sstep(right - 8, right + 6, b)) *
    sstep(-100, -80, b)
  );
}

const ROUTE = [
  [-12, -2.7],
  [-8.3, -1.83],
  [-4.2, -0.8],
  [-1.6, 0],
  [-0.1, 0.16],
  [-0.4, 0.43],
  [-1.3, -0.05],
  [-2.55, -1.54],
  [-4.43, -3.05],
  [-7.5, -5.19],
];
export function routeDist(x, z) {
  let m = 1e9;
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const a = ROUTE[i],
      b = ROUTE[i + 1],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
    m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return m;
}

export const KNUCKLES = [
  [-20.2, -6.6, 4.2, 0.45],
  [-22.4, -17.4, 4.5, 0.9],
];
function lip(x, z) {
  if (x > 2 || z > 4 || x < -90 || z < -90) return 0;
  const rd = routeDist(x, z);
  if (rd < 5) return 0;
  const [d, b] = polar(x, z);
  const w = sstep(5, 8, rd) * (1 - sstep(45, 85, d)) * (1 - sstep(-10, -3, b)) * sstep(-95, -75, b);
  if (w <= 0) return 0;
  let h = 0;
  for (const [kx, kz, r, a] of KNUCKLES) {
    const q = ((x - kx) ** 2 + (z - kz) ** 2) / (r * r);
    if (q < 6) h += a * Math.exp(-q);
  }
  const n = fbm(x / 9, z / 9, 3, 410) - 0.5,
    n2 = 1 - Math.abs(2 * vnoise(x / 4 + z / 9, z / 4, 420) - 1);
  return w * LAND.lip * (h + n * 1.6 * sstep(10, 22, rd) + (n2 - 0.5) * 0.35);
}

export const FORM = { w: 0, rib: 0.5, rock: 0, up: 0 };

export function shape(x, z, h) {
  FORM.w = 0;
  FORM.rock = 0;
  FORM.rib = 0.5;
  FORM.up = 0;
  if (!LAND.on) return h;
  let out = h + lip(x, z);
  const W = sector(x, z);
  if (W <= 0) return out;
  const [d, b] = polar(x, z);
  const sink = (4 + d * 0.025) * sstep(90, 220, d) * (1 - sstep(800, 1200, d));
  let y = out - sink * LAND.k;
  let top = -1e9;
  for (const S of SPURS) {
    const q = onSpur(S, x, z);
    if (!q) continue;
    const sc = q.d;
    const wob = fbm(q.s / (sc * 0.22) + S.id * 7, S.id * 3.1, 3, 300) - 0.5;
    const rib = fbm(q.s / (sc * 0.13) + S.id * 11 + q.c * 1.2 + wob * 2, q.c * 2.2 + S.id, 4, 320);
    if (S.far) {
      const f1 = q.s / (sc * 0.09) + S.id * 17 + q.c * 0.9 + wob * 3;
      const r1 = 1 - Math.abs(2 * fbm(f1, q.c * 1.6 + S.id * 3, 3, 340) - 1) * 2.2;
      const r2 = 1 - Math.abs(2 * vnoise(f1 * 3.1, q.c * 5, 350 + S.id) - 1);
      const rb = sat(0.5 + 0.5 * r1) * 0.75 + r2 * 0.25;
      const crest = q.y + wob * sc * 0.08 * LAND.rough + (rb - 0.5) * sc * 0.02;
      const c = Math.abs(q.c) + (0.5 - rb) * 0.25;
      if (c >= 1.15) continue;
      const drop = sc * 0.26,
        end = sstep(0.8, 1.0, q.u);
      const yy =
        crest -
        drop * Math.pow(sat(c / 1.1), 0.85) -
        drop * 0.6 * end * end +
        (rb - 0.5) * sc * 0.07 * LAND.rough * sstep(0, 0.25, c);
      if (yy > top) {
        FORM.rib = rb;
        FORM.up = sat(1 - c);
        const patch = fbm(q.s / (sc * 0.2) + S.id * 5, q.c * 2.5, 2, 360);
        FORM.rock =
          sstep(0.52, 0.72, rb + (patch - 0.5) * 0.9) * (1 - sstep(0.25, 0.7, c)) * sstep(0.0, 0.08, c + 0.04);
      }
      top = top < -1e8 ? yy : smax(top, yy, 4 + sc * 0.01);
      continue;
    }
    const crest = q.y + wob * sc * 0.035 * LAND.rough;
    const c = Math.abs(q.c) + (rib - 0.5) * 0.4 * LAND.rough;
    if (c >= 1.2) continue;
    const drop = sc * 0.32;
    const prof = Math.pow(sat(c / 1.15), 1.25);
    const end = sstep(0.82, 1.0, q.u);
    const yy = crest - drop * prof - drop * 0.5 * end * end + (rib - 0.5) * sc * 0.03 * LAND.rough * sstep(0, 0.3, c);
    top = top < -1e8 ? yy : smax(top, yy, 4 + sc * 0.02);
  }
  FORM.w = top > -1e8 ? W * sstep(-d * 0.01, d * 0.03, top - y) : 0;
  if (top > -1e8) y = smax(y, lerp(y, top, sat(LAND.k)), 3 + d * 0.02);
  return lerp(out, y, W);
}

export function spurAt(x, z) {
  let best = null,
    bc = 9;
  for (const S of SPURS) {
    const q = onSpur(S, x, z);
    if (q && Math.abs(q.c) < bc && Math.abs(q.c) < 1) {
      bc = Math.abs(q.c);
      best = { id: S.id, u: q.u, c: q.c, s: q.s, d: q.d, S };
    }
  }
  return best;
}

export const ROCKS = [
  [-20.2, -6.4, 4.6, 'outcrop', 0.24],
  [-17.6, -8.3, 2.0, 'outcrop', 0.3],
  [-18.3, -5.2, 1.1, 'boulder', 0.4],
  [-21.0, -4.6, 0.8, 'boulder', 0.4],
  [-22.4, -17.2, 5.0, 'outcrop', 0.26],
  [-20.4, -15.6, 1.3, 'boulder', 0.4],
];
