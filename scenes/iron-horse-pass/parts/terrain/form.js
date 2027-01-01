//
//
import * as L from '../../world/layout0.js';
import * as site from '../../world/geo/site0.js';
import { lipZ, troughZ, troughY, basinX, basinY, basinW } from '../../world/geo/country.js';
import { noiseTile, tileAt, ss } from './range/grid.js';
import { spurHeight } from './spurs.js';
import { crestSpec, crestBack } from './crests.js';
import { makeRills } from './rills.js';
import { mix, clamp, sat, rand } from './range/rutil.js';

export const TA = noiseTile(301, 512, 4, 6, 0.55),
  TB = noiseTile(302, 512, 8, 5, 0.6);
const n1 = (x, z, m) => tileAt(TA, x / m + 100, z / m + 37); //
const n2 = (x, z, m) => tileAt(TB, x / m + 300, z / m + 211);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

//
const Z0 = -3400,
  ZN = 6800,
  RT = new Float32Array(ZN * 5); //
for (let i = 0; i < ZN; i++) {
  const z = Z0 + i;
  RT[i * 5] = L.riverGuideX(z);
  RT[i * 5 + 1] = L.riverGuideY(z);
  RT[i * 5 + 2] = L.riverGuideHalfWidth(z);
  RT[i * 5 + 4] = lipZ(z);
}
for (let i = 0; i < ZN; i++) {
  const z = Z0 + i;
  let s = 0,
    w = 0;
  for (let q = -40; q <= 40; q += 4) {
    const k = 41 - Math.abs(q);
    s += k * RT[clamp(i + Math.round(q * (1 + ss(60, 400, Math.abs(z)))), 0, ZN - 1) * 5 + 1];
    w += k;
  }
  RT[i * 5 + 3] = s / w;
}
export function riv(z, c) {
  const f = clamp(z - Z0, 0, ZN - 1.01),
    i = f | 0,
    a = RT[i * 5 + c];
  return a + (RT[i * 5 + 5 + c] - a) * (f - i);
}
//
const SM = new Float32Array(ZN * 3);
for (let i = 0; i < ZN; i++) {
  const z = Z0 + i,
    R = 8 + 40 * ss(150, 700, Math.abs(z));
  let a = 0,
    b = 0;
  for (let q = -6; q <= 6; q++) {
    const o = clamp(Math.round(i + (q * R) / 6), 0, ZN - 1) * 5;
    a += RT[o];
    b += RT[o + 2];
  }
  SM[i * 3] = a / 13;
  SM[i * 3 + 1] = b / 13;
  const W = z > -240 && z < 150 ? 10 : 40,
    sl = (RT[clamp(i + W, 0, ZN - 1) * 5] - RT[clamp(i - W, 0, ZN - 1) * 5]) / (2 * W);
  SM[i * 3 + 2] = 1 / Math.sqrt(1 + sl * sl);
}
for (let p = 0; p < 2; p++) {
  const c = Float32Array.from({ length: ZN }, (_, i) => SM[i * 3 + 2]);
  for (let i = 8; i < ZN - 8; i++) {
    let s = 0;
    for (let q = -8; q <= 8; q += 2) s += c[i + q];
    SM[i * 3 + 2] = s / 9;
  }
}
//
const BM = new Float32Array(ZN);
for (let i = 0; i < ZN; i++) {
  let s = 0,
    w = 0;
  const R = Math.round(20 + 200 * ss(100, 600, Math.abs(Z0 + i)));
  for (let q = -10; q <= 10; q++) {
    const k = 11 - Math.abs(q);
    s += k * RT[clamp(i + Math.round((q * R) / 10), 0, ZN - 1) * 5 + 1];
    w += k;
  }
  BM[i] = s / w;
}
const broadY = (z) => {
  const f = clamp(z - Z0, 0, ZN - 1.01),
    i = f | 0;
  return BM[i] + (BM[i + 1] - BM[i]) * (f - i);
};
//
const rsm = (z, c) => {
  const f = clamp(z - Z0, 0, ZN - 1.01),
    i = f | 0,
    a = SM[i * 3 + c];
  return a + (SM[i * 3 + 3 + c] - a) * (f - i);
};
export const across = (z, dx) => dx * rsm(z, 2);

const S0 = L.TRACK_S_MIN - 400,
  SN = L.TRACK_S_MAX - S0 + 600,
  TY = new Float32Array(SN);
for (let i = 0; i < SN; i++) TY[i] = L.trackPos(S0 + i)[1];
const [dx0, dz0] = L.STRAIGHT.dir;
const TUN = site.PORTALS.find((p) => p.kind === 'tunnel'),
  SHED = site.PORTALS.find((p) => p.kind === 'snowshed');
const SD = L.SIDING;
const SDA = SD[0][0],
  SDB = SD[SD.length - 1][0];
function sidingLat(s) {
  //
  if (s > SDB || s < SDA - 20) return 0;
  return -4.5 * ss(SDB, SDB - 70, s) * ss(SDA - 20, SDA, s);
}
const HUT = L.BUILDINGS[0];

//
function ridge(pts, slope, skew = 0) {
  const P = smoothLine(pts, 30);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    top = 0;
  for (const p of P) {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    z0 = Math.min(z0, p[1]);
    z1 = Math.max(z1, p[1]);
    top = Math.max(top, p[2]);
  }
  const E = (top / slope) * 2.6 + 60;
  const seg = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez) || 1;
    seg.push([a[0], a[1], ex / l, ez / l, l, a[2], b[2] - a[2]]);
  }
  //
  const grp = [];
  for (let i = 0; i < P.length - 1; i += 8) {
    const i1 = Math.min(i + 8, P.length - 1);
    let a0 = 1e9,
      a1 = -1e9,
      b0 = 1e9,
      b1 = -1e9,
      c = 0;
    for (let q = i; q <= i1; q++) {
      const p = P[q];
      a0 = Math.min(a0, p[0]);
      a1 = Math.max(a1, p[0]);
      b0 = Math.min(b0, p[1]);
      b1 = Math.max(b1, p[1]);
      c = Math.max(c, p[2]);
    }
    const W = (c / slope) * 1.5 + 2;
    grp.push({ i0: i, i1, c, x0: a0 - W, x1: a1 + W, z0: b0 - W, z1: b1 + W });
  }
  return { seg, grp, slope, skew, bb: [x0 - E, z0 - E, x1 + E, z1 + E], E };
}
function smoothLine(P, step) {
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let s = 0; s < n; s++) {
      const t = s / n,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        b.map(
          (_, q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ),
      );
    }
  }
  o.push(P[P.length - 1]);
  return o;
}
function spurAt(G, x, z) {
  const b = G.bb;
  if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) return 0;
  let best = 0;
  for (let g = 0; g < G.grp.length; g++) {
    const B = G.grp[g];
    if (B.c <= best || x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue;
    for (let i = B.i0; i < B.i1; i++) {
      const s = G.seg[i],
        px = x - s[0],
        pz = z - s[1];
      let u = px * s[2] + pz * s[3];
      u = u < 0 ? 0 : u > s[4] ? s[4] : u;
      const c = s[5] + (s[6] * u) / s[4];
      if (c <= best) continue;
      const qx = px - s[2] * u,
        qz = pz - s[3] * u,
        d2 = qx * qx + qz * qz;
      const W = (c / G.slope) * 1.5 + 1;
      if (d2 >= W * W) continue;
      const d = Math.sqrt(d2);
      if (d >= W) continue;
      const t = 1 - d / W; //
      const v = c * t * t * (2.2 - 1.2 * t);
      if (v > best) best = v;
    }
  }
  return best;
}
//
const MORAINES = [
  ridge(
    [
      [-230, -150, 0],
      [-300, -230, 9],
      [-380, -300, 7],
      [-470, -420, 0],
    ],
    0.35,
  ),
  ridge(
    [
      [60, -420, 0],
      [120, -560, 10],
      [130, -760, 12],
      [90, -950, 0],
    ],
    0.35,
  ),
  ridge(
    [
      [-420, -60, 0],
      [-560, -90, 10],
      [-700, -80, 0],
    ],
    0.35,
  ),
  ridge(
    [
      [-250, 230, 0],
      [-420, 290, 9],
      [-600, 370, 0],
    ],
    0.35,
  ),
];
//
const SHOULDER = ridge(
  [
    [-470, -100, 0],
    [-430, -140, 12],
    [-385, -185, 20],
    [-340, -215, 18],
    [-300, -260, 10],
    [-280, -320, 0],
  ],
  0.4,
);
export const shoulderAt = (x, z) => sat(spurAt(SHOULDER, x, z) / 6);
//
const ARCS = [
  [-300, -1250, 380, 8, 50, 0.6, 2.3],
  [-560, -1900, 520, 12, 60, 1.1, 2.8],
];
//
const FANS = [[-700, -1100, 260, 14]];

//
const rimAt = (x) =>
  -9 * ss(-100, -1000, x) + 0.01 * Math.max(0, -x - 900) + 26 * ss(120, 700, x) + 40 * ss(900, 2600, x);

//
const tp = (s, lat, r) => {
  const p = L.trackAt(s, lat);
  return [p[0], p[2], r];
};
const NOSES = [
  //
  ridge(
    [
      tp(205, 170, 0),
      tp(240, 110, 14),
      tp(232, 55, 22),
      tp(258, 5, 30),
      tp(285, -30, 27),
      tp(380, -70, 40),
      tp(560, -150, 48),
      tp(800, -250, 55),
      tp(1100, -350, 0),
    ],
    0.5,
  ),
  //
  ridge(
    [
      tp(-640, 230, 0),
      tp(-720, 150, 16),
      tp(-770, 40, 30),
      tp(-790, -80, 40),
      tp(-870, -220, 48),
      tp(-1050, -380, 50),
      tp(-1300, -480, 0),
    ],
    0.45,
  ),
  ridge([tp(-575, 0, 0), tp(-590, -70, 18), tp(-660, -150, 30), tp(-870, -220, 40)], 0.5),
];

//
const FINGERS = [
  [0.45, 5, 6],
  [0.8, 4, 4.5],
  [1.25, 5, 5],
];
//
const CHUTES = [];
{
  const R = rand(515);
  let x = -3300;
  while (x < 3300) {
    CHUTES.push([x, (R() - 0.5) * 500, 50 + 110 * R(), 10 + 22 * R(), 0.05 + 0.25 * R() * R(), 0.6 + 0.4 * R()]);
    x += 160 + 520 * R() * R() + 60;
  }
}

//
//
export const early = (r) => ss(650, 950, r);
export function macro(x, z, base, late = true) {
  const r = Math.hypot(x, z);
  if (r > 5600 || (late && r > 950)) return base;
  const lip = Math.abs(x) < 3390 ? riv(x, 4) : lipZ(x);
  const tz = troughZ(x),
    fl = troughY(x);
  const wob = n1(x, z, 9);
  //
  const dw = ss(-300, 500, z - lip);
  const inner = late ? 1 : 1 - mix(ss(700, 1800, r + 200 * wob), ss(2400, 4600, r + 400 * wob), dw);
  const keep = late ? 1 - early(r) : 1;
  let h = base;
  if (inner > 0) {
    const rimY = rimAt(x);
    const farL = ss(300, 1200, Math.abs(x + 250)),
      wl = Math.max(600, tz - lip),
      q0 = (z - lip - (150 * farL + 40) * n1(x, 77, 8) * ss(-300, 0, z - lip)) / wl;
    //
    const zc = Math.min(z, 200);
    const bx = x - basinX(zc),
      bw = basinW(Math.min(z, 0)),
      by = basinY(Math.min(z, 0));
    const abx = Math.abs(bx);
    let floor =
      by +
      4 +
      0.00002 * Math.min(abx, 1800) ** 2 * ss(0, 600, -z + 200) * 0.6 +
      5 * wob * ss(0, 250, Math.hypot(bx, Math.max(0, z + 250))) +
      1.6 * n2(x, z, 3);
    const east = ss(-100, 300, x);
    const e = Math.max(0, x - 30 - 0.15 * Math.max(0, -z - 200) + 60 * wob * ss(0, 300, x));
    floor += (e * 0.05 + 22 * ss(200, 700, e)) * (1 - ss(700, 2000, -z + 200 * wob));
    const wd = smax(0, abx - bw * 0.8, 300);
    floor += wd * mix(0.03, 0.08, east);
    const dl = lip - z;
    const nearLine = 1 - ss(100, 600, dl + 60 * wob);
    floor = mix(
      floor,
      rimY +
        1.5 +
        smax(0, dl - 20, 40) * mix(-0.015, 0.08, east) +
        2 * wob * ss(20, 150, dl) +
        14 * ss(150, 600, x) * ss(-50, 200, dl),
      nearLine,
    );
    if (z < -150 && z > L.RIVER_Z[0] - 400) {
      const ed = Math.abs(across(z, x - rsm(z, 0)));
      const rf = broadY(z) + 2 + 0.04 * ed + ed * ed * 0.0001;
      if (ed < 450)
        floor = mix(
          floor,
          smin(floor, rf, 6),
          (1 - ss(150, 450, ed)) * ss(-150, -350, z) * ss(L.RIVER_Z[0] - 400, L.RIVER_Z[0], z),
        );
    }
    let g = floor;
    if (q0 > -0.3) {
      const q = Math.max(0, q0);
      const fall = 1 - Math.pow(Math.max(0, 1 - q * 1.2), 1.8);
      let wall = rimY + (fl - rimY) * fall * ss(-0.02, 0.14, q) * 0.7 + 0.3 * ss(0, 0.3, q);
      const env = ss(0.05, 0.35, q) * (1 - ss(0.65, 1.0, q));
      if (env > 0) {
        //
        let rel = 16 * n1(x + 900, z * 0.7, 7);
        for (const C of CHUTES) {
          const cx = C[0] + C[1] * q + 30 * wob,
            o = (x - cx) / (C[2] * (0.6 + 0.8 * q));
          if (o > 3 || o < -3) continue;
          rel -= C[3] * Math.exp(-o * o * 1.5) * ss(C[4], C[4] + 0.2, q) * (1 - ss(C[5] - 0.25, C[5], q));
        }
        wall += rel * env;
      }
      if (z > tz - 300) wall = mix(wall, Math.max(wall, base), ss(-100, 1200, z - tz + 150 * wob));
      g = mix(g, wall, ss(-0.1 - 0.2 * farL, 0.04 + 0.06 * farL, q0));
    }
    //
    const outk = ss(bw + 200, bw + 2200, abx + 300 * wob) * (1 - nearLine) * (1 - ss(-0.4, 0, q0));
    g = mix(g, mix(g, Math.min(base, g + 0.06 * r), 0.7), outk);
    h = mix(base, g, inner * keep);
  }
  if (!late && r > 700) {
    let top = spurHeight(x, z);
    if (top > h - 150) {
      //
      if (z > L.RIVER_Z[0] - 500) {
        const ed = Math.abs(across(z, x - riv(z, 0))) + 1.5 * Math.max(0, L.RIVER_Z[0] - z);
        top = smin(top, riv(z, 1) + Math.max(0, ed - 40) * 0.6, 20);
      }
      top = Math.min(top, (r - 700) * 0.8 - 20);
      h = smax(h, top, 25);
    }
  }
  if (keep < 1) {
    const h1 = h;
    h = relief(x, z, h, wob);
    return mix(h1, h, keep);
  }
  return relief(x, z, h, wob);
}
function relief(x, z, h, wob) {
  for (const G of MORAINES) h += spurAt(G, x + 15 * wob, z);
  h += spurAt(SHOULDER, x + 20 * wob, z) * ss(350, 450, Math.hypot(x, z));
  for (const [cx, cz, R, A, W, a0, a1] of ARCS) {
    if (Math.abs(x - cx) > R + 200 || Math.abs(z - cz) > R + 200) continue;
    const d = (Math.hypot(x - cx, (z - cz) * 1.3) - R + 25 * wob) / W;
    if (Math.abs(d) < 2.6) {
      const an = Math.atan2(z - cz, x - cx);
      h +=
        A *
        Math.exp(-d * d) *
        (1 - ss(2, 2.6, Math.abs(d))) *
        ss(a0, a0 + 0.4, an) *
        (1 - ss(a1 - 0.4, a1, an)) *
        ss(40, 160, Math.abs(x - riv(z, 0)));
    }
  }
  for (const [ax, az, len, A] of FANS) {
    const d = Math.hypot(x - ax, (z - az) * 1.3) / len;
    if (d < 1) h += A * (1 - d) ** 2 * (1 + 2 * d);
  }
  return h;
}
//
const out = { rock: 0, scree: 0, gully: 0, cut: 0, fill: 0, road: 0, lock: 0, turf: 0 };
export const info = out;
//
function runs(seed, a, b) {
  const R = rand(seed),
    T = [];
  let z = -1200;
  while (z < 1800) {
    T.push([z, R(), R()]);
    z += a + (b - a) * R();
  }
  return (z) => {
    let lo = 0,
      hi = T.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (T[m][0] <= z) lo = m;
      else hi = m;
    }
    return [T[lo][1], T[hi][1], (z - T[lo][0]) / (T[hi][0] - T[lo][0]), T[lo][2]];
  };
}
const runE = runs(11, 9, 30),
  runW = runs(12, 14, 45);

//
function blocks(x, z, s) {
  const a = (x * 0.94 + z * 0.34) / s,
    b = (z * 0.96 - x * 0.28) / (s * 1.6);
  const row = Math.floor(b),
    c = a + row * 0.37,
    col = Math.floor(c);
  let hsh = Math.imul((row * 73856093) ^ (col * 19349663), 0x27d4eb2d);
  hsh ^= hsh >>> 15;
  return (hsh & 1023) / 1023 - 0.5 + 0.25 * (c - col - 0.5) * ((hsh >> 12) & 1 ? 1 : -1);
}

const runE2 = (z) => sat(0.5 + 0.35 * n1(17, z * 6, 1.5) + 0.15 * n2(40, z * 5, 2)),
  runW2 = (z) => sat(0.5 + 0.4 * n1(700, z * 5, 1.5));
//
//
export const LEDGE_RUNS = [];
for (let i = 1; i < L.RIVER.length; i++) {
  const a = L.RIVER[i - 1],
    b = L.RIVER[i];
  if (a[2] < -225 || b[2] > 60 || (a[2] > -14 && b[2] < 15)) continue;
  if ((a[1] - b[1]) / (b[2] - a[2]) > 0.2 && a[1] - b[1] > 0.25)
    LEDGE_RUNS.push({ z: a[2], z1: b[2], drop: a[1] - b[1], hw: a[3] });
}
{
  const R = rand(808);
  let sgn = 1,
    nf = 0;
  LEDGE_RUNS.forEach((g, i) => {
    const gap = Math.min(
      i ? g.z - LEDGE_RUNS[i - 1].z1 : 12,
      i < LEDGE_RUNS.length - 1 ? LEDGE_RUNS[i + 1].z - g.z1 : 12,
    );
    g.fall = g.drop > 2.5;
    if (R() < 0.7) sgn = -sgn;
    g.amp = Math.min(g.fall ? 3.2 : 2.6, gap * 0.3);
    g.skew = sgn * (g.fall ? 0.25 : 0.2 + 0.25 * R());
    g.nx = (R() * 1.1 - 0.55) * g.hw;
    g.nw = 1.3 + R();
    g.curve = R() * 6;
    if (g.fall) {
      g.crest = crestSpec(nf++);
      g.top = riv(g.z, 1);
    }
  });
}
const crestOff = (g, dx) => (g.crest ? crestBack(g, dx) : oldOff(g, dx));
const oldOff = (g, dx) => {
  const c = clamp(dx, -g.hw - 3, g.hw + 3),
    q = (c - g.nx) / g.nw;
  const v =
    g.skew * c +
    g.amp * 0.6 * Math.exp(-q * q) +
    (g.fall ? 1.3 * Math.cos((c / g.hw) * 2.2 + g.curve) - 1.2 * (c / g.hw) ** 2 : 0.4 * Math.sin(c * 0.9 + g.curve));
  return g.amp * Math.tanh(v / g.amp);
};
const LW0 = -226,
  LW1 = 64,
  LWT = new Int16Array(LW1 - LW0 + 1),
  LMID = LEDGE_RUNS.map((g) => (g.z + g.z1) / 2);
for (let i = 0; i < LWT.length; i++) {
  let k = 0;
  while (k < LMID.length && LMID[k] < LW0 + i) k++;
  LWT[i] = k;
}
//
//
let RILLS = null;
export function warpZ(z, dx) {
  return RILLS && z > RILLS.z0 && z < RILLS.z1 ? RILLS.at(z, dx) : oldWarp(z, dx);
}
function oldWarp(z, dx) {
  if (z <= LW0 || z >= LW1 || !LMID.length) return z;
  let k = LWT[(z - LW0) | 0];
  while (k < LMID.length && LMID[k] < z) k++;
  const za = k ? LMID[k - 1] : LW0,
    zb = k < LMID.length ? LMID[k] : LW1;
  const a = k ? crestOff(LEDGE_RUNS[k - 1], dx) : 0,
    b = k < LMID.length ? crestOff(LEDGE_RUNS[k], dx) : 0;
  return z + a + (b - a) * ((z - za) / (zb - za));
}
RILLS = makeRills(LEDGE_RUNS, riv, rand, -195, L.trackAt((site.TRUSS.s0 + site.TRUSS.s1) / 2, 0)[2] - 18, oldWarp);
const notchAt = (z, dx) => {
  if (RILLS && z > RILLS.z0 && z < RILLS.z1) return 0;
  if (z <= LW0 || z >= LW1 || !LMID.length) return 0;
  let k = LWT[(z - LW0) | 0];
  while (k < LMID.length && LMID[k] < z) k++;
  let v = 0;
  for (let j = Math.max(0, k - 1); j <= k && j < LMID.length; j++) {
    const g = LEDGE_RUNS[j],
      a = (dx - g.nx) / g.nw,
      b = (z - g.z + 1) / 3;
    v = Math.max(v, Math.exp(-a * a - b * b));
  }
  return v;
};
//
let coarseG = 0;
function gorge(x, z, g) {
  if (z < L.RIVER_Z[0] - 250 || z > L.RIVER_Z[1] + 150) return g;
  const endK = ss(L.RIVER_Z[0] - 250, L.RIVER_Z[0], z) * (1 - ss(L.RIVER_Z[1] - 120, L.RIVER_Z[1] + 100, z));
  const rx = riv(z, 0),
    hw = riv(z, 2),
    sy = riv(z, 3),
    dx = across(z, x - rx),
    side = dx < 0 ? -1 : 1,
    d = Math.abs(dx);
  const zw = d < hw + 12 ? mix(warpZ(z, dx), z, ss(4, 10, d - hw)) : z,
    ry = riv(zw, 1);
  const e = d - hw;
  if (e > 420) return g;
  const along = 1 - ss(-330, -222, z); //
  const bn = n2(x, z, 0.5);
  if (e < 0) {
    const dep =
      coarseG + mix(mix(1.6, 1.2, along), 1.15, ss(-200, -192, z) * (1 - ss(60, 100, z))) + 0.3 * notchAt(zw, dx);
    let pool = 0;
    for (const f of site.FALLS) {
      const q = (zw - (f.foot[2] + 3.5)) / 4.5,
        p = dx / f.poolRadius;
      pool += 2.0 * Math.exp(-(q * q) - p * p);
    }
    const lipT = 0.6 * ss(4, 1, Math.abs(zw + 219)) + 0.45 * ss(3, 1, Math.abs(zw + 202));
    const q = d / hw;
    return mix(
      g,
      ry - (dep - lipT) * Math.sqrt(1 - q * q * q * 0.97) * (1 - 0.1 * q) - 0.1 - pool + 0.06 * bn * (1 - q),
      endK,
    );
  }
  //
  const ew = Math.max(0, mix(e, Math.abs(across(z, x - rsm(z, 0))) - rsm(z, 1), ss(2, 25, e)));
  const syw = e > 4 ? mix(sy, broadY(z), ss(4, 40, e)) : sy;
  const D = smax(0, g - syw, 6);
  const bank =
    ry + coarseG * 0.3 * ss(0, 4, e) + (syw - ry) * ss(2, 20, e) + e * mix(0.9, 0.28, along) + 0.2 * bn * ss(0, 2, e);
  const rel = Math.max(0, ew - 110);
  const lift = rel * rel * 0.02 + rel * 0.3;
  const vary = ss(10, 70, Math.abs(z));
  //
  let flat = g;
  const gz = z + (22 * n1(x, 300, 1.5) - 0.5 * e) * ss(3, 25, e);
  const gorgeK = ss(-226 - Math.min(120, e), -214, gz) * mix(1, ss(1, 9, D), ss(120, 300, z));
  const wz = z + Math.min(14, 5 + 0.15 * ew) * n1(x * 0.7, z, 2.5) * 0.6 + 4 * n1(x, z, 1.2);
  if (gorgeK < 1) {
    const fy0 = ry + (syw - ry) * ss(2, 20, e);
    const base = smax(g, fy0 + 0.6 - 0.12 * Math.max(0, e - 30), 4);
    const fp =
      fy0 +
      0.15 +
      e * mix(0.06, 0.1, along) +
      0.5 * ss(0.5, 4, e) +
      2.0 * ss(8, 40, ew + 10 * n1(x, z, 1.5)) +
      smax(0, ew - 40, 30) ** 2 * 0.008 +
      0.3 * bn * ss(0, 3, e);
    flat = mix(smin(base, fp, 3 + 10 * ss(30, 100, ew)), g, ss(100, 260, ew));
  }
  if (gorgeK <= 0) return mix(g, flat, endK);
  const far2 = ss(110, 380, z);
  let h;
  if (side > 0) {
    const [a, b, t, c] = runE(wz);
    const cn = runE2(wz);
    const step = mix(a, b, ss(0.55, 1, t)),
      cc = cn;
    const down = ss(150, 600, z);
    const bay = ss(12, 40, z) * (1 - ss(70, 140, z));
    const tal = 1.0 + 5 * step * vary + 14 * down + 8 * bay;
    const bat = mix(4.0, 1.8 + 2.4 * cc, vary) * (1 - 0.65 * down);
    const toe = tal * 0.65;
    const o = ew - tal + blocks(x, z + syw * 0.2, 5) * (0.5 + vary) * 1.8;
    let w = o < 0 ? syw + 0.65 * Math.min(ew, tal + 2) : syw + toe + o * bat;
    const mv = D * (0.35 + 0.3 * step),
      lk = ss(0.4, 0.65, cc) * vary;
    if (lk > 0 && o > 0 && w - syw > mv) w = syw + mv + Math.max(0, o - mv / bat - 3.5 * lk) * bat;
    h = smin(g, w + lift + rel * 0.5, 1.5 + 2 * vary + 20 * down);
    if (ew < tal && tal > 3) out.scree = Math.max(out.scree, 0.8 * (1 - down));
  } else {
    const [a, b, t] = runW(wz);
    const c = runW2(wz);
    const down = ss(150, 650, z);
    const run = mix(1.35, 1.0 + 1.0 * c + 0.4 * n1(0, z, 4), vary) + 3 * down;
    const toe = 1.5 + 3 * vary;
    const o = ew - toe,
      slope = 1 / Math.max(0.6, run);
    let w;
    if (o < 0) w = syw + ew * 0.7;
    else {
      //
      const v = o * slope;
      const P = 7 + 6 * mix(a, b, ss(0.4, 1, t));
      const off = 3 * n1(x, z, 1.2) - 0.1 * x;
      const ph = (v + off) / P,
        k = Math.floor(ph),
        f = ph - k;
      const steep = 0.3 + 0.15 * c;
      const st = (k + (f < steep ? (0.8 * f) / steep : 0.8 + (0.2 * (f - steep)) / (1 - steep))) * P;
      w = syw + toe * 0.7 + mix(v, st - off, 0.75 * (1 - down)) + blocks(x, z, 7) * 1.6 * ss(0, 3, o) * (1 - down);
      out.scree = Math.max(out.scree, f >= steep ? (0.35 * vary + 0.2) * (1 - down) : 0);
    }
    w += Math.max(0, ew - 90) ** 2 * 0.01;
    const gl = Math.abs(Math.sin(z / 31 + 1.3 * n1(0, z, 2)));
    const gk = (1 - ss(0.05, 0.4, gl)) * vary * ss(0, 15, ew) * (1 - ss(60, 120, ew)) * (1 - down);
    w = Math.max(syw, w - gk * Math.min(8, D * 0.3));
    out.gully = Math.max(out.gully, gk);
    h = smin(g, w + lift, 4 + 25 * down);
  }
  if (far2 > 0) {
    //
    const wobv = 30 * n1(x, z, 5) * ss(10, 80, ew);
    const o = Math.max(0, ew - 4) + Math.max(-Math.max(0, ew - 4), wobv);
    const v = syw + 1 * ss(0, 5, e) + o * mix(0.4, 0.7, ss(-60, 60, dx)) + o * o * 0.004 + lift;
    h = mix(h, Math.max(smin(g, v + coarseG * 0.4, 30), Math.min(v, syw + 1 - Math.max(0, e - 15))), far2);
    out.scree *= 1 - far2;
  }
  h = mix(Math.min(h, bank + e * e * 0.5), h, ss(0, 4, e));
  if (gorgeK < 1) h = mix(flat, h, gorgeK);
  return mix(g, h, endK * (1 - ss(250, 330, ew)));
}

//
const SSv = smoothLine(site.SIDE_STREAM, 12);
const SSseg = SSv.slice(0, -1).map((a, i) => {
  const b = SSv[i + 1];
  return {
    x0: Math.min(a[0], b[0]) - 91,
    x1: Math.max(a[0], b[0]) + 91,
    z0: Math.min(a[2], b[2]) - 91,
    z1: Math.max(a[2], b[2]) + 91,
  };
});
function stream(x, z, g) {
  if (x < -560 || x > 90 || z < -760 || z > -50) return g;
  let best = 1e9,
    y = 0,
    t = 0;
  const wx = x + 5 * n2(x, z, 2),
    wz = z + 5 * n2(z, x, 2),
    M = SSv.length - 1;
  for (let i = 0; i < M; i++) {
    const B = SSseg[i];
    if (wx < B.x0 || wx > B.x1 || wz < B.z0 || wz > B.z1) continue;
    const a = SSv[i],
      b = SSv[i + 1],
      ex = b[0] - a[0],
      ez = b[2] - a[2];
    const u = clamp(((wx - a[0]) * ex + (wz - a[2]) * ez) / (ex * ex + ez * ez), 0, 1),
      qx = wx - a[0] - ex * u,
      qz = wz - a[2] - ez * u;
    if (qx * qx + qz * qz > Math.min(best * best * 1.0001, 8300)) continue;
    const d = Math.hypot(qx, qz);
    if (d < best) {
      best = d;
      y = mix(a[1], b[1], u);
      t = ((i + u) / M) * (site.SIDE_STREAM.length - 1);
    }
  }
  if (best > 90) return g;
  const fade = ss(0, 1.2, t);
  const bed = mix(g - 2.5, y, ss(1.5, 4.2, t));
  const q = Math.max(0, best - 1.5);
  const v = bed + q * 0.5 + q * q * 0.02;
  out.gully = Math.max(out.gully, (1 - ss(1, 10, best)) * fade);
  return mix(g, smin(g, v, 3), fade * (1 - ss(60, 90, best)));
}
export const stands = site.STANDS.map((S) => ({ ...S, p: L.trackAt(S.s, S.lat, S.up) }));
const ST5 = stands.find((s) => s.shot === 5),
  ST1 = stands.find((s) => s.shot === 1);
const A0 = L.TRESTLE.sStart,
  A1 = L.TRESTLE.sEnd,
  RB = site.ROADBED;
//
const earth = (s) => 3.2 * Math.sin(s / 41 + 1) + 2.5 * Math.sin(s / 97 + 0.3);
const VIEWS = L.VIEW_AREAS.map((V) => ({ c: V.region.center, r: V.region.radius }));
//
const FX0 = -1320,
  FZ0 = -720,
  FC = 12,
  FNX = 190,
  FNZ = 130;
let FS = null;
function softS(x, z) {
  if (!FS) {
    FS = new Float32Array(FNX * FNZ);
    const T = [];
    for (let s = L.TRACK_S_MIN - 400; s < L.TRACK_S_MAX + 600; s += 15) {
      const p = L.trackPos(s);
      T.push([s, p[0], p[2]]);
    }
    for (let j = 0; j < FNZ; j++)
      for (let i = 0; i < FNX; i++) {
        const px = FX0 + i * FC,
          pz = FZ0 + j * FC;
        let m = 1e18;
        const D = T.map((t) => {
          const d = (t[1] - px) ** 2 + (t[2] - pz) ** 2;
          if (d < m) m = d;
          return d;
        });
        m = Math.sqrt(m);
        const sig = 10 + 0.35 * m;
        let a = 0,
          w = 0;
        for (let q = 0; q < T.length; q++) {
          const e = (Math.sqrt(D[q]) - m) / sig;
          if (e > 6) continue;
          const k = Math.exp(-e);
          a += k * T[q][0];
          w += k;
        }
        FS[j * FNX + i] = a / w;
      }
  }
  const fx = clamp((x - FX0) / FC, 0, FNX - 1.01),
    fz = clamp((z - FZ0) / FC, 0, FNZ - 1.01),
    i = fx | 0,
    j = fz | 0,
    k = j * FNX + i,
    u = fx - i;
  return mix(FS[k] + (FS[k + 1] - FS[k]) * u, FS[k + FNX] + (FS[k + FNX + 1] - FS[k + FNX]) * u, fz - j);
}
//
export const softTable = (t) => {
  if (t) FS = t;
  else softS(0, 0);
  return FS;
};
const railYf = (s) => {
  const f = clamp(s - S0, 0, SN - 1.01),
    i = f | 0;
  return TY[i] + (TY[i + 1] - TY[i]) * (f - i);
};
//
export function shape(x, z, g0, fine = true) {
  out.rock = out.scree = out.gully = out.cut = out.fill = out.road = out.lock = out.turf = 0;
  let g = g0;
  //
  let nose = 0;
  if (Math.abs(x) < 1800 && Math.abs(z) < 1500) {
    const wx = x + 18 * n1(x, z, 3),
      wz = z + 18 * n1(z, x, 3);
    for (const G of NOSES) nose = Math.max(nose, spurAt(G, wx, wz));
    g += nose;
  }
  const far = x < -1300 || x > 900 || z < -700 || z > 800;
  let s = 1e5,
    lat = 1e5,
    ty = 0;
  if (!far) {
    [s, lat] = L.trackProject(x, z);
    const a0 = Math.abs(lat);
    if (a0 > 50) s = mix(s, softS(x, z), ss(50, 110, a0));
    ty = railYf(s);
  }
  const al = Math.abs(lat);
  const sEnd = far ? 0 : ss(SHED.s - 120, SHED.s - 30, s) * (1 - ss(TUN.s + 20, TUN.s + 140, s));
  //
  if (al < 260 && sEnd > 0) {
    const jn = n2(x, z, 1);
    const w = (1 - ss(40, 240, al)) * ss(A0 - 90, A0 - 10, s) * (1 - ss(A1 + 10, A1 + 100, s));
    const k = (1 - ss(50, 250, al)) * (1 - w * (1 - ss(30, 80, al)));
    let nat =
      ty -
      1.2 +
      earth(s) * ss(40, 110, Math.abs(s + 10)) -
      lat * mix(0.08, 0.1, ss(-20, 20, lat)) +
      1.0 * n2(x, z, 1.2) +
      2.5 * n1(x, z, 3) * ss(10, 60, al);
    nat = mix(nat, ty - 0.6 - 0.04 * lat + 1.2 * jn, w);
    const sd = ss(SDA - 60, SDA, s) * (1 - ss(SDB - 20, SDB + 40, s));
    if (sd > 0) nat = mix(nat, ty - 1 - lat * 0.05 + 0.8 * jn, sd * (1 - ss(20, 60, al)) * 0.9);
    for (const c of site.CULVERTS) {
      const q = (s - c.s + lat * 0.3 + 5 * jn) / (14 + al * 0.3);
      const kk = Math.exp(-q * q);
      nat -= (c.drop + 2) * kk;
      out.gully = Math.max(out.gully, kk * (1 - ss(30, 150, al)));
    }
    const near = k * sEnd * (1 - mix(0.6, 0.9, ss(-10, 10, lat)) * ss(20, 200, al));
    const keepHigh = ss(TUN.s - 110, TUN.s - 20, s);
    g = mix(g, mix(nat, smax(nat, g, 10), keepHigh) + nose * (1 - keepHigh), near);
    if (SHED && s < SHED.s + 80) {
      const b = SHED.s - s;
      g +=
        smax(0, -lat - 4, 8) *
        0.3 *
        ss(-15, 0, -lat) *
        ss(-70, 0, b) *
        (1 - ss(50, 50 + 60, b)) *
        (1 - ss(40, 160, -lat));
    }
    //
    if (s > A1 - 10) {
      const wq =
        ss(A1 - 10, A1 + 10, s) * (1 - ss(TUN.s - 5, TUN.s + 40, s + Math.max(0, -lat) * 0.6)) * (1 - ss(120, 240, al));
      const up = mix(0.16, 0.45, ss(60, 190, s)) + 0.12 * n1(x, z, 1.5);
      const lim =
        ty -
        1 -
        lat * mix(up, 0.22, ss(-6, 6, lat)) +
        (2.5 * jn + 4 * n1(x + 50, z, 1.4)) * ss(4, 25, al) * (1 - 0.6 * ss(0, 10, lat)) +
        Math.max(0, s - TUN.s + 30) ** 2 * 0.04;
      g +=
        (9 + 6 * n1(x, z, 1.6)) *
        ss(TUN.s - 15, TUN.s + 14, s + 6 * n2(z, x, 2)) *
        (1 - ss(10, 80, Math.abs(lat + 25))) *
        (1 - ss(TUN.s + 20, TUN.s + 110, s));
      g = mix(g, smin(g, lim, 4), wq);
    }
  }
  if (fine) g += 0.25 * n2(x, z, 0.35) * (1 - ss(180, 210, Math.max(Math.abs(x), Math.abs(z))));
  //
  if (ST1) {
    const d0 = Math.hypot(x - ST1.p[0], (z - ST1.p[2]) * 1.2);
    if (d0 < 120) {
      const d = Math.max(0, d0 + 4 * n2(x, z, 0.8) * ss(3, 10, d0));
      const top = ST1.p[1] - 0.008 * Math.max(0, d - 2) ** 2 - Math.max(0, d - 70) * 3;
      g = mix(top, smax(g, top, 2.5), ss(6, 25, d0) * 1);
    }
  }
  g = stream(x, z, g);
  coarseG = fine ? 0 : 2.5;
  let h = gorge(x, z, g);
  //
  const cs = x * dx0 + z * dz0,
    cl = -x * dz0 + z * dx0,
    cy = cs * L.STRAIGHT.grade;
  const ac = Math.abs(cl);
  if (cs > A0 - 50 && cs < A1 + 50 && ac < 110) {
    const envl = Math.min(1 - ss(A1 + 10, A1 + 45, cs), ss(A0 - 45, A0 - 10, cs));
    const h0c = h;
    if (ac > 9) {
      const rel = ac - 9,
        rmin = riv(z, 0) - riv(0, 0),
        drop = riv(z, 3) - riv(0, 3);
      const wsc = cs < 0 && cl > 0 ? 1 + rel / 140 : 1;
      const sh = cl > 0 ? 16 * ss(0, 18, rel) * ss(0, 14, cs) : 0;
      const jit = (n2(x, z, 1) * 4 + blocks(x, z, 6) * 3) * ss(0, 15, rel) + sh;
      let q = site.crossingProfile(4 + (cs - 4 - rmin * ss(0, 15, rel)) / wsc + jit);
      q = mix(q + drop, q + drop * 0.15, ss(-20, -2, q));
      const pf = cy + q + 0.6 * n2(x, z, 0.4) * ss(0, 8, rel);
      const wobble = 10 * n1(x, z, 1.6) * ss(0, 15, rel);
      const len = cl < 0 ? 55 : mix(60, 30, ss(-5, 20, cs));
      h = mix(h, pf, (1 - ss(0, len, rel + wobble * 0.6)) * envl * (1 - ss(80, 100, rel)));
    } else {
      const pf =
        cy + site.crossingProfile(cs) + 0.18 * n2(x, z, 0.5) * ss(A0 + 3, A0 + 8, cs) * (1 - ss(A1 - 6, A1 - 2, cs));
      h = mix(h, pf, envl);
      out.lock = (1 - ss(7.5, 9, ac)) * envl;
    }
    for (const G of site.LEDGES) {
      const o = Math.max(G.s0 - 0.7 - cs, cs - G.s1 - 0.7, ac - G.halfWidth - 0.6);
      if (o < 3) {
        const top = cy + G.up;
        if (o <= 0) {
          h = top;
          out.lock = 1;
          out.rock = 1;
        } else if (ac > 7) h = mix(top, h, ss(0, 3, o));
      }
    }
    if (h < cy - 4)
      out.rock = Math.max(out.rock, 0.5 * (1 - ss(15, 50, ac)) * ss(A0, A0 + 10, cs) * (1 - ss(A1 - 8, A1, cs)));
    //
    const ec = Math.abs(across(z, x - riv(z, 0))) - riv(z, 2);
    if (ec < 8) h = mix(h0c, h, ss(0, mix(1.5, 5, ss(9, 25, ac)), ec));
    if (ec > 0 && ec < 8 && ac < 100 && !(out.rock >= 1)) {
      const wc = riv(warpZ(z, across(z, x - riv(z, 0))), 1);
      h = Math.max(h, wc + Math.min(ec, 2) * 0.6 - Math.max(0, ec - 4) * 1.5);
    }
  }
  //
  if (!far && s > A1 - 16 && lat > 0 && s < 280 && lat < 310) {
    out.turf = ss(A1 - 14, A1 - 6, s) * (1 - ss(100, 160, s)) * ss(8, 12, lat) * ss(-1.0, 0.2, n2(x, z, 1.6) + 0.8);
    const w =
      ss(A1 - 14, A1 + 2, s) *
      (1 - ss(120, 240, s + 25 * n1(x, z, 3))) *
      ss(mix(6, 8, ss(30, 50, s)), 24, lat) *
      (1 - ss(150, 250, lat));
    const qq = Math.max(0, lat - 6),
      lo =
        ty -
        2 -
        55 * (1 - Math.exp(-qq * (0.014 + 0.002 * n1(x, z, 2)))) * (1 - 0.7 * ss(70, 170, s)) -
        6 * ss(6, 30, lat) * (1 - ss(80, 150, s)) +
        4 * n1(x, z, 2.2) * ss(30, 80, lat) -
        smax(0, 45 - s, 10) * 0.5 * ss(8, 20, lat);
    if (w > 0) h = mix(h, smin(h, lo, 8), w);
  }
  //
  if (!far && z > 25 && z < 330 && x > -10 && x < 220) {
    const e = across(z, x - riv(z, 0)) - riv(z, 2);
    if (e > -2) {
      const o = Math.max(0, e + 5 * n1(x, z, 1.2) * ss(2, 15, e));
      const c = broadY(z) + 4 + o * 0.28 + o * o * 0.004 + 2.5 * n1(x, z, 1.5) * ss(3, 20, e);
      h = mix(h, smin(h, c, 5), ss(28, 55, z) * (1 - ss(220, 320, z)) * (1 - ss(130, 210, x)));
    }
  }
  //
  //
  if (!far && cs > 8 && cs < 150 && cl > 5.5 && cl < 150) {
    const u = cs - 20,
      v = cl - 5.5;
    const nb = n1(x, z, 1.1),
      nf = n2(x, z, 0.7);
    //
    let fing = 0;
    for (const [ang, len, w] of FINGERS) {
      const dx = Math.cos(ang),
        dz = Math.sin(ang),
        al = u * dx + (v + 30) * dz,
        ac = Math.abs(-u * dz + (v + 30) * dx) + 1.5 * nf;
      if (al > 0) fing = Math.max(fing, (1 - ss(0, w, ac)) * len);
    }
    const hold = ss(0.7, 6, v + 1.5 * nf - 1 * ss(30, 60, cs)) * ss(1.3, 3, v);
    //
    const fromRim = Math.max(0, v + 4 * nb * ss(2, 12, v) - 0.5 * Math.max(0, u - 60));
    const fromG = Math.max(0, (u + 4) * 1.3 + 0.5 * Math.max(0, v) + 5 * nb);
    const by = broadY(z);
    let c1 = cy - 2 - fromRim * (0.95 - 0.3 * ss(10, 80, u)),
      c2 = by + 2 + fromG * 0.5;
    //
    const cone =
      cy -
      12 -
      ss(30, 60, u) * 100 -
      1.25 * Math.max(0, Math.hypot(Math.max(0, 4 - u), Math.max(0, v - 1)) + 3 * nb + 1.2 * nf);
    let c = smax(smin(c1, c2 - 4 * (1 - ss(0, 30, u)) * ss(2, 14, v), 6), cone, 4) + fing * 1.0 + 4 * nb * ss(3, 15, v);
    //
    const P = 9,
      tilt = 0.15 * u + 5 * n1(x + 300, z, 0.9),
      q = (c + tilt) / P,
      kq = Math.floor(q),
      f = q - kq;
    const tread = (kq + 0.3 * f + 0.7 * ss(0.5, 0.85, f)) * P - tilt + 1.2;
    const tw = ss(-0.4, 0.5, n1(z, x + 900, 0.8)) * ss(6, 16, v);
    c = mix(c, tread, 0.7 * tw) + blocks(x, z, 4) * 1.4 * ss(2, 8, v) * (0.4 + 0.6 * tw);
    c = Math.max(c, by + 1.5 + 0.05 * Math.max(0, u));
    const w = hold * ss(8, 16, cs) * (1 - ss(80, 135, cs + 12 * nb)) * (1 - ss(90, 145, cl + 5 * nb));
    const e = across(z, x - riv(z, 0)) - riv(z, 2);
    const ww = w * ss(5, 12, e);
    if (ww > 0) {
      const riser = tw * ss(0.55, 0.65, f) * (1 - ss(0.75, 0.85, f));
      h = Math.min(h, mix(h, smin(h, c, 3), ww));
      out.turf = mix(out.turf, 1 - 0.8 * Math.max(riser, ss(2, 5, fing)), ww);
      out.rock = mix(out.rock, Math.max(riser, ss(2, 5, fing)), ww);
      out.scree *= 1 - ww;
    }
  }
  //
  if (ST5 && Math.abs(cs - ST5.s) < 60 && Math.abs(cl - ST5.lat) < 60) {
    const ps = cs - ST5.s + 1.5 * n2(x, z, 0.6),
      pl = cl - ST5.lat;
    const top = ST5.p[1];
    const back = -6 - 0.25 * Math.max(0, -pl) + 3 * n1(x, z, 1);
    const front = 6 - 0.1 * Math.abs(pl);
    const along5 = (1 - ss(12, 26, Math.abs(pl) + 3 * n2(x, z, 1))) * ss(9, 14, cl);
    const tilt = -0.06 * Math.max(0, Math.abs(pl) - 4) * Math.sign(pl);
    let b = top + tilt + 0.25 * n2(x, z, 0.4) * ss(1.5, 4, Math.hypot(ps, pl));
    if (ps < back) b += (back - ps) * 1.1 + blocks(x, z, 4) * Math.min(1.5, back - ps);
    if (ps > front) b -= (ps - front) * 1.8;
    const wcut = along5 * (1 - ss(25, 45, Math.abs(ps)));
    const onT = ps > back && ps <= front;
    h = mix(h, onT ? b : ps <= back ? Math.min(h, b) : Math.max(Math.min(h, top - 1 - (ps - front)), b), wcut);
  }
  //
  {
    const dxc = across(z, x - riv(z, 0)),
      e = Math.abs(dxc) - riv(z, 2);
    if (e < 6 && fine) {
      out.lock = Math.max(out.lock, 1 - ss(1, 5, e));
      if (ac < 130) {
        const ry = riv(warpZ(z, dxc), 1);
        h = Math.min(h, ry + (e < 0 ? Math.max(-0.6, e * 0.4) : e * 3 * (1 + e)) + Math.max(0, ac - 110) * 3);
        if (e > 0) h = Math.max(h, ry + Math.min(e, 2) * 0.5 - Math.max(0, e - 3.5) * 2);
      }
    }
  }
  //
  if (s > -160 && s < -35 && lat > 2 && lat < 40) {
    const w = ss(-160, -130, s) * (1 - ss(-58, -45, s)) * (1 - ss(14, 35, lat));
    const lim = ty - 1.25 - 0.06 * (lat - 4) + 0.35 * n2(x, z, 0.6);
    h = mix(h, smin(h, lim, 0.8), w);
  }
  //
  if (al < 120) {
    const behind = (s - TUN.s) * TUN.dir,
      fy = ty - RB.drop;
    //
    const bw = Math.abs(lat),
      rough = n2(x, z, 0.6) * 1.6 + blocks(x, z, 4) * 2.5;
    if (behind > -40) {
      const face = behind - Math.max(0, bw - 5) * (lat > 0 ? 0.7 : -0.35) - rough * 1.8 * ss(4.5, 9, bw); //
      const cov =
        ty +
        11 +
        Math.min(Math.max(behind, 0), 200) * 0.25 +
        3 * n2(x, z, 1.2) * ss(2, 15, behind) -
        Math.max(0, bw - 8) * 0.5;
      const head =
        Math.min(
          cov,
          fy -
            1 +
            Math.max(0, face) * mix(6, 1.6 + ss(-1, 1, n1(x, z, 0.8)), ss(5, 12, bw)) +
            (face < 0 ? face * 3 : 0),
        ) -
        Math.max(0, behind - 200) * 0.8;
      const h2 = smax(h, head, 0.5 + 4 * ss(8, 25, bw));
      if (h2 > h + 1 || (behind < 10 && behind > -2 && bw < 18))
        out.rock = Math.max(out.rock, ss(0, 3, h2 - h) * (1 - ss(10, 30, behind)) + (behind < 8 && bw < 16 ? 1 : 0));
      h = mix(Math.max(h, head), h2, ss(6, 12, bw));
    }
    const wEnd = ss(A0 - 3, A0 - 5, s) + ss(A1 + 3, A1 + 5, s);
    const fadeW = ss(SHED.s - SHED.length - 150, SHED.s - SHED.length - 50, s),
      fadeX = behind < 40 && fadeW > 0;
    if (wEnd > 0 && fadeX) {
      const left = -RB.halfWidth + sidingLat(s),
        right = RB.halfWidth;
      const o = lat > right ? lat - right : lat < left ? left - lat : 0;
      let v;
      if (o === 0) {
        v = fy;
        out.road = sat(wEnd);
        out.lock = Math.max(out.lock, out.road);
      } else {
        const dif = h - fy;
        const ex = ss(0, 60, s),
          nearT = ss(-70, -10, behind);
        const steepC =
          mix(0.7 + 0.9 * ss(0.2, 1.2, n1(s, 0, 2.5)), 0.9 + 1.3 * ss(-0.6, 0.9, n1(s * 1.5, 300, 2)), ex) +
          0.6 * nearT;
        const ditchC = lat < 0 ? 1.7 : 0;
        const jag = (n2(x, z, 0.5) * 0.9 + blocks(x, z, 3.5) * 2.5 * ex) * ss(1.5, 6, o);
        const c0 = Math.max(0, o - ditchC + jag * 0.6);
        let cutL = fy + c0 * steepC + jag * 0.5 + Math.max(0, o - 25) ** 2 * 0.03;
        if (ex > 0) {
          //
          const P = 3.5 + 1.5 * n1(s, 900, 3),
            v0 = cutL - fy,
            ph = (v0 + 2) / P,
            fk = ph - Math.floor(ph);
          cutL = fy + mix(v0, (Math.floor(ph) + ss(0, 0.5, fk)) * P - 2, 0.55 * ex * ss(1, 4, v0));
        }
        cutL = Math.max(fy, cutL);
        const steepF = lat > 0 && s > 0 ? 1 - ss(70, 140, s) : 0;
        const fillL =
          fy -
          o * (0.55 + 0.1 * n1(s, 500, 2) * ss(0, 6, o) + steepF * 0.9 * ss(0, 8, o)) -
          Math.max(0, o - 18) ** 2 * 0.02;
        v = dif > 0 ? smin(h, cutL, 0.01 + Math.min(1.5, o * 0.3)) : smax(h, fillL, 0.01 + Math.min(1.2, o * 0.2));
        if (o > 30) v = mix(v, h, ss(40, 110, al));
        if (dif > 0 && cutL < h) {
          out.cut = sat((h - cutL) / 2);
          out.rock = Math.max(out.rock, ss(1.1, 1.7, steepC + 0.3 * n2(x, z, 1)) * out.cut);
        }
        if (dif < 0 && fillL > h) {
          out.fill = sat((fillL - h) / 2) * (1 - steepF);
          out.rock = Math.max(out.rock, steepF * sat((fillL - h) / 3));
        }
        if (lat < 0 && o < 2 && dif > -0.2) {
          const dd = RB.ditch.depth * Math.exp(-(((o - (Math.abs(RB.ditch.lat) - RB.halfWidth)) / 0.45) ** 2));
          v = Math.min(v, fy - dd);
        }
        out.road = 1 - ss(0, 1.5, o);
        if (o < 1) out.lock = Math.max(out.lock, 0.8);
      }
      const wk = sat(wEnd) * fadeW * (1 - ss(0, 0.8 + o * 0.5, behind - o * 0.3));
      h = mix(h, v, wk);
      if (wk < 0.5) {
        out.road *= wk;
        if (o < 1 && wk < 0.5 && behind > -1) out.lock = 0;
      }
      out.scree *= 1 - out.road;
    }
  }
  {
    //
    const d = Math.max(
      Math.abs(x - HUT.base[0]) - HUT.size_xz[0] / 2 - 1.5,
      Math.abs(z - HUT.base[2]) - HUT.size_xz[1] / 2 - 1.5,
    );
    if (d < 14) {
      h = mix(HUT.base[1], h, ss(0, 14, d));
      if (d < 0) out.road = 0.6;
    }
  }
  //
  if (out.lock < 1)
    for (const V of VIEWS) {
      const c = V.c,
        dx = x - c[0],
        dz = z - c[2],
        R = V.r;
      if (Math.abs(dx) > R + 90 || Math.abs(dz) > R + 90) continue;
      const d = Math.hypot(dx, dz);
      if (d < R + 90) {
        const o = Math.max(0, d - R * 0.6);
        h = Math.min(h, smin(h, c[1] - R - 1.5 + o * 1.1 + o * o * 0.05, 3));
      }
    }
  return h;
}
