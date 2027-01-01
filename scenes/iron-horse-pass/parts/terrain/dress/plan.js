//
//
//
//
import * as V from '../../../world/geo/vast.js';
import * as S from '../../../world/geo/site.js';
import * as L from '../../../layout.js';
import { noise, clamp, sat, mix, hash } from '../range/rutil.js';
import { ss } from '../range/grid.js';
import { braidAt as braidOf, BRAID } from './braid.js';

export { V };
const N = noise(7711);

export const DRESS = {
  treeline: 0, //
  climb: 0.8, //
  bars: 0.85, //
  chutes: 1.0, //
};

const A = V.AXIS,
  span = V.RIVER_SPAN || [A[0][0], A[A.length - 1][0]];
const rx = V.riverX || ((z) => V.axis(z, 1)),
  rh = V.riverHalf || (() => V.CROSSING?.riverHalf ?? 9),
  ry = V.riverY || ((z) => V.axis(z, 2));
const crestW = (z) => V.axis(z, 4),
  crestE = (z) => (A[0].length > 5 ? V.axis(z, 5) : V.axis(z, 4));

export const Z0 = Math.min(A[0][0], span[0]) - 400,
  Z1 = Math.max(A[A.length - 1][0], span[1]) + 400,
  DZ = 8;
export const NZ = Math.ceil((Z1 - Z0) / DZ) + 1;
export const SPAN = span;
//
//
const NC = 14,
  T = new Float32Array(NZ * NC);
for (let i = 0; i < NZ; i++) {
  const z = Z0 + i * DZ,
    o = i * NC;
  T[o] = V.axis(z, 1);
  T[o + 1] = V.axis(z, 2);
  T[o + 2] = V.axis(z, 3);
  T[o + 3] = crestW(z);
  T[o + 4] = crestE(z);
  T[o + 5] = rx(z);
  T[o + 6] = rh(z);
  T[o + 7] = ry(z);
}
const col = (i, c) => T[clamp(i, 0, NZ - 1) * NC + c];
const midZ = 0;
for (let i = 0; i < NZ; i++) {
  const z = Z0 + i * DZ,
    o = i * NC,
    w = 16;
  const x0 = col(i - w, 5),
    x1 = col(i, 5),
    x2 = col(i + w, 5);
  const bend = clamp(((x0 + x2) / 2 - x1) / 22, -1, 1); //
  const grade = Math.max(0, (col(i - 12, 7) - col(i + 12, 7)) / (24 * DZ));
  const ends = ss(span[0], span[0] + 350, z) * ss(span[1], span[1] - 350, z);
  const open = ss(120, 520, Math.abs(z - midZ)) * ss(60, 260, T[o + 2]);
  const gentle = mix(1, 0.6, ss(0.08, 0.2, grade));
  const reach = sat(0.55 + 1.3 * N.n2(z / 520, 3.7));
  const base = (6 + 30 * reach) * open * gentle * DRESS.bars;
  //
  const plain = ss(-60, -160, z) * (1 - ss(-640, -820, z));
  const side = (s) => {
    const inner = sat(0.5 + 1.6 * bend * s),
      own = sat(0.5 + 1.4 * N.n2(z / 170, s * 5.1 + 20));
    const wide = plain * (s < 0 ? 22 + 34 * ss(-250, -400, z) : 10 + 22 * ss(-280, -420, z)) * (0.35 + 1.1 * own);
    return ends * (3 + 3 * own + Math.max(base * (0.25 + 1.5 * inner * inner + 0.5 * own), wide));
  };
  T[o + 8] = side(-1);
  T[o + 9] = side(1);
  T[o + 10] = grade;
  T[o + 11] = ends;
  T[o + 12] = bend;
  T[o + 13] = 1 / Math.hypot(1, (col(i + 2, 5) - col(i - 2, 5)) / (4 * DZ));
}
//
{
  const a = Float32Array.from({ length: NZ }, (_, i) => T[i * NC + 8]),
    b = Float32Array.from({ length: NZ }, (_, i) => T[i * NC + 9]);
  for (let i = 0; i < NZ; i++) {
    let p = 0,
      q = 0;
    for (let d = -5; d <= 2; d++) {
      const k = clamp(i + d, 0, NZ - 1);
      p += a[k];
      q += b[k];
    }
    T[i * NC + 8] = p / 8;
    T[i * NC + 9] = q / 8;
  }
}
export const tab = (z, c) => {
  const f = clamp((z - Z0) / DZ, 0, NZ - 1.001),
    i = f | 0,
    a = T[i * NC + c];
  return a + (T[i * NC + NC + c] - a) * (f - i);
};
export const axisX = (z) => tab(z, 0),
  floorY = (z) => tab(z, 1),
  floorHalf = (z) => tab(z, 2),
  crest = (z, side) => tab(z, side < 0 ? 3 : 4);
export const riverX = (z) => tab(z, 5),
  riverHalf = (z) => tab(z, 6),
  riverY = (z) => tab(z, 7),
  barW = (z, side) => tab(z, side < 0 ? 8 : 9);
export const grade = (z) => tab(z, 10),
  riverK = (z) => tab(z, 11),
  bend = (z) => tab(z, 12),
  riverCos = (z) => tab(z, 13);
//
export const waterEdge = (x, z) => Math.abs(x - tab(z, 5)) * tab(z, 13) - tab(z, 6);
export const gravelEdge = (x, z) => {
  const d = x - tab(z, 5);
  return Math.abs(d) * tab(z, 13) - tab(z, 6) - tab(z, d < 0 ? 8 : 9);
};
export const table = T,
  COLS = NC;

//
const TL = V.VAST?.treeline ?? S.GEOLOGY?.treeline ?? 560;
export const SNOWLINE = V.VAST?.snowline ?? S.GEOLOGY?.snowline ?? 950;
export function treeline(x, z) {
  const side = x < tab(z, 0) ? -1 : 1,
    fy = tab(z, 1),
    cr = tab(z, side < 0 ? 3 : 4);
  //
  const fing = N.fbm(z / 200 + side * 31, x / 320, 3) * 2;
  return (
    Math.min(TL, fy + Math.max(360, cr * DRESS.climb)) + DRESS.treeline + 80 * fing + 50 * N.n2(x / 700 + 9, z / 700)
  );
}

//
const X = V.CROSSING || {};
export const CROSS = {
  s0: X.s0 ?? L.TRESTLE?.sStart ?? -50,
  s1: X.s1 ?? L.TRESTLE?.sEnd ?? 50,
  river: X.riverS ?? 0,
  portal: X.portal ?? (X.s1 ?? 50) + 40,
};
const [AX, AZ] = L.STRAIGHT?.dir || [1, 0];
export const alongS = (x, z) => x * AX + z * AZ,
  alongL = (x, z) => -x * AZ + z * AX;
//
const HILL0 = CROSS.river + 0.25 * (CROSS.s1 - CROSS.river);
export function hillAt(x, z) {
  if (Math.abs(x) > 900 || Math.abs(z) > 900) return 0;
  const s = alongS(x, z),
    l = alongL(x, z),
    w = 50 * N.n2(x / 160 + 3, z / 160);
  return (
    ss(HILL0 - 25, HILL0 + 15, s + 0.3 * w) *
    (1 - ss(CROSS.s1 + 260, CROSS.s1 + 480, s + w)) *
    (1 - ss(230, 420, Math.abs(l) + w))
  );
}
export function faceAt(x, z) {
  if (Math.abs(x) > 700 || Math.abs(z) > 700) return 0;
  const s = alongS(x, z),
    l = alongL(x, z);
  const f =
    (1 - ss(CROSS.river - 30, CROSS.river - 10, s)) *
    ss(CROSS.s0 - 220, CROSS.s0 - 80, s) *
    (1 - ss(l > 0 ? 150 : 250, l > 0 ? 300 : 450, Math.abs(l)));
  if (!HERO) return f;
  const h = HERO.at(x, z);
  return Math.max(f, h.k * ss(-15, 0, h.d) * (1 - ss(h.run, h.run + 30, h.d)));
}
//
export function foreAt(x, z) {
  if (Math.abs(x) > 600 || Math.abs(z) > 600) return 0;
  const s = alongS(x, z),
    l = alongL(x, z),
    w = 30 * N.n2(x / 70 + 11, z / 70);
  let f =
    ss(10, 35, l + w * 0.5) *
    (1 - ss(200, 300, l + w)) *
    ss(CROSS.s0 - 120, CROSS.s0 - 60, s + w) *
    (1 - ss(CROSS.s1 - 60, CROSS.s1 - 10, s + w));
  if (HERO) {
    const h = HERO.at(x, z);
    f = Math.max(f, h.k * ss(h.run * 0.3, h.run * 0.6, h.d) * (1 - ss(h.run + 50, h.run + 120, h.d + w)));
  }
  return f;
}

//
export const FALLS = (V.CUES?.falls || [])
  .map((f) => {
    const lip = Array.isArray(f.lip) ? f.lip : [f.x, NaN, f.z];
    let d = Array.isArray(f.dir) ? f.dir : [lip[0] < tab(lip[2], 0) ? 1 : -1, 0];
    const l = Math.hypot(d[0], d[1]) || 1;
    d = [d[0] / l, d[1] / l];
    const drop = f.drop || 150,
      cl = (V.CLIFFS || []).find((c) => c.name === f.name);
    const foot = Array.isArray(f.foot)
      ? f.foot
      : [lip[0] + d[0] * drop * 0.25, lip[1] - drop, lip[2] + d[1] * drop * 0.25];
    return { lip, foot, d, drop, half: f.halfWidth || 12, width: cl?.width || 80 };
  })
  .filter((f) => Number.isFinite(f.lip[0] + f.lip[2]));
//
export const fall = [0, 0];
export function fallAt(x, z) {
  fall[0] = fall[1] = 0;
  for (const f of FALLS) {
    const px = x - f.lip[0],
      pz = z - f.lip[2];
    if (Math.abs(px) > 500 || Math.abs(pz) > 500) continue;
    const a = px * f.d[0] + pz * f.d[1],
      b = Math.abs(-px * f.d[1] + pz * f.d[0] + 5 * N.n2(a / 60, 77));
    const run = f.drop * 0.2,
      w = a < 0 ? f.half * 0.8 : f.half * (1.6 + 1.8 * ss(run, run + 80, a));
    const k = ss(-260, -120, a) * (1 - ss(run + 110, run + 200, a));
    fall[0] = Math.max(fall[0], ss(w * 1.25, w * 0.8, b) * k);
    fall[1] = Math.max(fall[1], ss(w * 2.4, w, b) * k);
  }
  return fall;
}

//
export const RIDGES = (V.RIDGES || []).filter((r) => Array.isArray(r.crest) && r.crest.length > 1);

//
//
export const chute = [0, 0];
const GAP = 300 / Math.max(0.25, DRESS.chutes);
export function chuteAt(x, z, above) {
  chute[0] = chute[1] = 0;
  const cx = tab(z, 0),
    side = x < cx ? -1 : 1,
    cr = tab(z, side < 0 ? 3 : 4);
  if (DRESS.chutes <= 0 || cr < 220) return chute;
  const rel = above / cr,
    gate = ss(300, 450, Math.abs(z)) * ss(220, 320, cr);
  if (gate <= 0 || rel > 1.1) return chute;
  const c0 = Math.floor(z / GAP);
  for (let c = c0 - 1; c <= c0 + 1; c++) {
    const q = hash(c, side + 5, 91);
    if (q < 0.3) continue;
    const zc = (c + 0.2 + 0.6 * hash(c, side + 5, 92)) * GAP,
      lean = (hash(c, side + 5, 93) - 0.5) * 0.9;
    const w = 10 + 18 * hash(c, side + 5, 94) ** 1.5;
    const zz = zc + lean * above + 40 * N.n2(above / 200 + ((x - cx) * side) / 400, c * 3.3 + side);
    const run = ss(0.22, 0.02, rel),
      top = 0.75 + 0.3 * hash(c, side + 5, 95);
    const ww = w * (0.7 + 0.5 * ss(0.8, 0.3, rel) + 1.1 * run) * (0.9 + 0.6 * N.n2(above / 70, c + 40));
    const d = Math.abs(z - zz) / ww;
    if (d > 2.2) continue;
    const k =
      gate *
      ss(top, top - 0.15, rel) *
      ss(0.03 + 0.12 * hash(c, 1, 96), 0.1 + 0.14 * hash(c, 1, 96), rel + 0.02 * N.n2(z / 30, c));
    chute[0] = Math.max(chute[0], ss(1.1, 0.75, d) * k);
    chute[1] = Math.max(chute[1], ss(2.2, 1.0, d) * k);
  }
  return chute;
}

//
export const BED = (() => {
  const b = S.GEOLOGY?.beddingUp || [0, 1, 0],
    v = [b[0] * 0.35, 1, b[2] * 0.35 + 0.06],
    l = Math.hypot(...v);
  return v.map((a) => a / l);
})();
export const LEDGE = 34; //
export const ledgeAt = (x, y, z) => {
  const u = (x * BED[0] + y * BED[1] + z * BED[2]) / LEDGE,
    f = u - Math.floor(u);
  return ss(0.0, 0.12, f) * ss(0.42, 0.25, f);
};
export const TRACK_DIR = [AX, AZ],
  HILL_FROM = HILL0;

//
//
export const hero = { d: 1e9, along: 0, top: 0, run: 60, bench: 0.5, nx: 0, nz: 1, k: 0 };
export const HERO = (() => {
  const R = V.HERO?.rim;
  if (!Array.isArray(R) || R.length < 2) return null;
  const seg = [];
  let acc = 0;
  for (let i = 0; i < R.length - 1; i++) {
    const a = R[i],
      b = R[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      L = Math.hypot(ex, ez);
    if (L < 1e-3) continue;
    seg.push({ x: a[0], z: a[1], ux: ex / L, uz: ez / L, L, acc, a, b });
    acc += L;
  }
  const near = (x, z) => {
    let best = 1e18,
      S = seg[0],
      U = 0,
      sg = 1;
    for (const s of seg) {
      const px = x - s.x,
        pz = z - s.z,
        u = clamp(px * s.ux + pz * s.uz, 0, s.L),
        dx = px - s.ux * u,
        dz = pz - s.uz * u,
        d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        S = s;
        U = u;
        sg = s.uz * dx - s.ux * dz >= 0 ? 1 : -1;
      }
    }
    return [S, U, Math.sqrt(best) * sg];
  };
  const alongOf = (p) => {
    const [S, U] = near(p[0], p[1]);
    return S.acc + U;
  };
  const a0 = V.HERO.from ? alongOf(V.HERO.from) : 0,
    a1 = V.HERO.to ? alongOf(V.HERO.to) : acc;
  //
  const point = (t) => {
    t = clamp(t, 0, acc);
    let S = seg[0];
    for (const s of seg) {
      S = s;
      if (t <= s.acc + s.L) break;
    }
    const f = (t - S.acc) / S.L;
    return {
      x: S.x + S.ux * f * S.L,
      z: S.z + S.uz * f * S.L,
      top: mix(S.a[2], S.b[2], f),
      run: mix(S.a[3] ?? 60, S.b[3] ?? 60, f),
      bench: mix(S.a[4] ?? 0.5, S.b[4] ?? 0.5, f),
      nx: S.uz,
      nz: -S.ux,
    };
  };
  const box = [1e9, 1e9, -1e9, -1e9];
  for (let t = a0 - 60; t <= a1 + 80; t += 10) {
    const p = point(t);
    box[0] = Math.min(box[0], p.x);
    box[1] = Math.min(box[1], p.z);
    box[2] = Math.max(box[2], p.x);
    box[3] = Math.max(box[3], p.z);
  }
  const at = (x, z) => {
    if (x < box[0] - 300 || z < box[1] - 300 || x > box[2] + 300 || z > box[3] + 300) {
      hero.d = 1e9;
      hero.k = 0;
      return hero;
    }
    const [S, U, d] = near(x, z),
      f = U / S.L;
    hero.d = d;
    hero.along = S.acc + U;
    hero.top = mix(S.a[2], S.b[2], f);
    hero.run = mix(S.a[3] ?? 60, S.b[3] ?? 60, f);
    hero.bench = mix(S.a[4] ?? 0.5, S.b[4] ?? 0.5, f);
    hero.nx = S.uz;
    hero.nz = -S.ux;
    hero.k = ss(a0 - 50, a0 - 10, hero.along) * (1 - ss(a1, a1 + 60, hero.along));
    return hero;
  };
  return { a0, a1, len: acc, point, at, facing: ((V.HERO.facing ?? 70) * Math.PI) / 180 };
})();

//
//
//
export const patch = { open: 0, lane: 0, larch: 0, age: 1, young: 0 };
const LANES = [
  [105, 15, -105, 135, 12],
  [30, -120, -110, -30, 9],
];
const GROVES = [
  [125, 75, 34, 26],
  [60, 200, 30, 24],
  [-45, -165, 22, 16],
  [260, 30, 40, 30],
];
export function hillPatch(x, z) {
  const P = patch;
  P.open = P.lane = P.larch = 0;
  P.age = 1;
  if (Math.abs(x) > 900 || Math.abs(z) > 900) return P;
  const w1 = 14 * N.n2(x / 45 + 7, z / 45),
    w2 = 14 * N.n2(x / 45, z / 45 + 19),
    w3 = 5 * N.n2(x / 13 + 3, z / 13);
  const s = alongS(x, z) - CROSS.s1 + w1 + w3,
    l = alongL(x, z) + w2 - w3;
  for (const [s0, l0, ds, dl, w] of LANES) {
    const L2 = ds * ds + dl * dl,
      t = ((s - s0) * ds + (l - l0) * dl) / L2;
    if (t < -0.1 || t > 1.2) continue;
    const e = Math.abs((s - s0) * dl - (l - l0) * ds) / Math.sqrt(L2),
      ww = w * (0.55 + 0.9 * ss(0, 1, t) + 0.8 * ss(0.75, 1, t));
    P.lane = Math.max(P.lane, ss(ww * 1.3, ww * 0.7, e) * ss(-0.05, 0.12, t) * (1 - ss(0.95, 1.15, t)));
  }
  P.open = ss(1.15, 0.75, Math.hypot((s - 40) / 34, (l - 60) / 14));
  for (const [cs, cl, a, b] of GROVES)
    P.larch = Math.max(P.larch, ss(1.2, 0.6, Math.hypot((s - cs) / a, (l - cl) / b)));
  P.age = 0.96 + 0.06 * N.n2(x / 60, z / 60 + 8);
  //
  P.larch *= Math.max(ss(-45, 0, s + 0.5 * l - 20), ss(110, 150, -l));
  return P;
}

//
export const GORGE = { z0: -40, z1: -130, z2: -560, z3: -700 };
export function gorgeAt(x, z) {
  if (z > GORGE.z0 || z < GORGE.z3) return 0;
  const d = x - tab(z, 5),
    w = 40 * N.n2(x / 120 + 5, z / 120);
  return (
    ss(GORGE.z0, GORGE.z1, z) *
    (1 - ss(GORGE.z2, GORGE.z3, z + w)) *
    (d < 0 ? 1 - ss(260, 360, -d + w) : 1 - ss(90, 170, d + w))
  );
}
//
export const plainAt = (z) => ss(BRAID.z1, BRAID.z1 - 80, z) * ss(BRAID.z0, BRAID.z0 + 160, z);
export const inPlain = (x, z) => {
  if (z < BRAID.z0 || z > BRAID.z1) return false;
  const d = x - tab(z, 5);
  return d > BRAID.d0 && d < BRAID.d1;
};
export const braidAt = (x, z, e, w) => {
  const b = braidOf(x - tab(z, 5), z, tab(z, 6));
  return e === undefined ? b : ss(2, -2, b.d);
}; //
