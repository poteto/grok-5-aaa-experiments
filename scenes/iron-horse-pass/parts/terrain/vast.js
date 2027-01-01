//
//
import * as L from '../../layout.js';
import {
  AXIS,
  SPURS,
  axis,
  RIVER_SPAN,
  OLD,
  CROSS,
  riverX as nX,
  riverHalf as nH,
  riverY as nY,
} from '../../world/geo/vast.js';
const { CROSSING, PROFILE, SEATS, profileAt, riverX, riverHalf, riverY } = OLD;
import { noise, clamp, sat, mix, rand } from './range/rutil.js';
import { F32, boxBlur, upsample, downsample, ss, sortByHeight } from './range/grid.js';
import { incise, carve, makeNet, dissect } from './range/erode.js';
import { vcut } from './range/gully.js';
import { ridgeHeight, cliffShape, cliffInfo, heroAt, heroSection } from './vastridge.js';

const N1 = noise(811),
  N2 = noise(812),
  N3 = noise(813);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

//
const Z0 = -6800,
  Z1 = 2400,
  DZ = 4,
  NZ = (Z1 - Z0) / DZ + 1,
  NC = 12;
const TAB = new Float32Array(NZ * NC);
for (let i = 0; i < NZ; i++) {
  const z = Z0 + i * DZ,
    o = i * NC;
  TAB[o] = axis(z, 1);
  TAB[o + 1] = axis(z, 2);
  TAB[o + 2] = axis(z, 3);
  TAB[o + 3] = axis(z, 4);
  TAB[o + 4] = axis(z, 5);
  TAB[o + 5] = riverX(z);
  TAB[o + 6] = riverHalf(z);
  TAB[o + 7] = nX(z);
  TAB[o + 8] = nH(z);
  const sl = (axis(z + 40, 1) - axis(z - 40, 1)) / 80;
  TAB[o + 11] = 1 / Math.hypot(1, sl);
  const nr = ss(100, 700, Math.abs(z));
  TAB[o + 9] = mix(Math.max(70, TAB[o + 3] * 0.8), Math.max(90, TAB[o + 3] * 1.6), nr);
  TAB[o + 10] = mix(Math.max(200, TAB[o + 4] * 1.6), Math.max(160, TAB[o + 4] * 1.4), nr);
}
const tab = (z, c) => {
  const f = clamp((z - Z0) / DZ, 0, NZ - 1.001),
    i = f | 0,
    a = TAB[i * NC + c];
  return a + (TAB[i * NC + NC + c] - a) * (f - i);
};
const inX = (z) => z > CROSS.reach[0] && z < CROSS.reach[1];
export const vRiverX = (z) => tab(z, 7),
  vRiverY = (z) => (inX(z) ? nY(z) : tab(z, 1)),
  vRiverHalf = (z) => tab(z, 8),
  vAxisX = (z) => tab(z, 0),
  vHalf = (z) => tab(z, 2);
export const inRiver = (z) => z > RIVER_SPAN[0] && z < RIVER_SPAN[1];

//
const [AX, AZ] = L.STRAIGHT.dir;
const alongS = (x, z) => x * AX + z * AZ,
  alongL = (x, z) => -x * AZ + z * AX;
//
const Q0 = -420,
  QN = 721,
  QX = new Float64Array(QN),
  QZ = new Float64Array(QN),
  QTX = new Float64Array(QN),
  QTZ = new Float64Array(QN);
for (let i = 0; i < QN; i++) {
  const s = Q0 + i,
    p = L.trackPos(s),
    a = L.trackPos(s - 6),
    b = L.trackPos(s + 6),
    l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  QX[i] = p[0];
  QZ[i] = p[2];
  QTX[i] = (b[0] - a[0]) / l;
  QTZ[i] = (b[2] - a[2]) / l;
}
function smoothProj(x, z, guess, out) {
  let s = guess;
  for (let it = 0; it < 4; it++) {
    const f = clamp(s - Q0, 0, QN - 1.001),
      i = f | 0,
      u = f - i;
    const px = QX[i] + (QX[i + 1] - QX[i]) * u + QTX[i] * (s - Q0 - f),
      pz = QZ[i] + (QZ[i + 1] - QZ[i]) * u + QTZ[i] * (s - Q0 - f);
    let tx = QTX[i] + (QTX[i + 1] - QTX[i]) * u,
      tz = QTZ[i] + (QTZ[i + 1] - QTZ[i]) * u;
    const l = Math.hypot(tx, tz);
    tx /= l;
    tz /= l;
    const rx = x - px,
      rz = z - pz,
      lat = -rx * tz + rz * tx;
    const curv = QTX[i] * QTZ[i + 1] - QTZ[i] * QTX[i + 1];
    const step = (rx * tx + rz * tz) / Math.max(0.3, 1 - curv * lat);
    s += clamp(step, -40, 40);
    out[0] = s;
    out[1] = lat;
    if (Math.abs(step) < 0.01) break;
  }
  return out;
}
const TM = 200,
  TH = 800,
  TS = new Float32Array((TM + 1) ** 2),
  TL = new Float32Array((TM + 1) ** 2);
{
  const o = [0, 0];
  for (let j = 0; j <= TM; j++)
    for (let i = 0; i <= TM; i++) {
      const x = -TH + (i * 2 * TH) / TM,
        z = -TH + (j * 2 * TH) / TM;
      let [s, l] = L.trackProject(x, z);
      if (s > Q0 + 20 && s < 290 && Math.abs(l) < 400) {
        smoothProj(x, z, s, o);
        s = o[0];
        l = o[1];
      }
      TS[j * (TM + 1) + i] = s;
      TL[j * (TM + 1) + i] = l;
    }
}
const tp = [0, 0];
function proj(x, z, exact) {
  const fx = clamp(((x + TH) / (2 * TH)) * TM, 0, TM - 0.001),
    fz = clamp(((z + TH) / (2 * TH)) * TM, 0, TM - 0.001),
    i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * (TM + 1) + i,
    W = TM + 1;
  tp[0] = (TS[k] * (1 - u) + TS[k + 1] * u) * (1 - v) + (TS[k + W] * (1 - u) + TS[k + W + 1] * u) * v;
  tp[1] = (TL[k] * (1 - u) + TL[k + 1] * u) * (1 - v) + (TL[k + W] * (1 - u) + TL[k + W + 1] * u) * v;
  if (exact && Math.abs(tp[1]) < 120 && tp[0] > Q0 + 20 && tp[0] < 290) smoothProj(x, z, tp[0], tp);
  return tp;
}
const RY = new Float32Array(1300);
for (let i = 0; i < 1300; i++) RY[i] = L.trackPos(i - 800)[1];
const railY = (s) => {
  const f = clamp(s + 800, 0, 1298.99),
    i = f | 0;
  return RY[i] + (RY[i + 1] - RY[i]) * (f - i);
};
const PN = 1000,
  PY = new Float32Array(PN);
for (let i = 0; i < PN; i++) {
  const s = i / 2 - 150;
  PY[i] = L.trackPos(s)[1] + profileAt(s);
}
const profY = (s) => {
  const f = clamp((s + 150) * 2, 0, PN - 1.01),
    i = f | 0;
  return PY[i] + (PY[i + 1] - PY[i]) * (f - i);
};
//
const PS = new Float32Array(PN);
for (let i = 0; i < PN; i++) {
  let a = 0;
  for (let q = -16; q <= 16; q++) a += PY[clamp(i + q, 0, PN - 1)];
  PS[i] = a / 33;
}
const profS = (s) => {
  const f = clamp((s + 150) * 2, 0, PN - 1.01),
    i = f | 0;
  return PS[i] + (PS[i + 1] - PS[i]) * (f - i);
};
//
const MID = (CROSSING.s0 + CROSSING.s1) / 2,
  HALF = (CROSSING.s1 - CROSSING.s0) / 2,
  PORTAL = CROSSING.portal || 200;
const TP = L.trackPos(PORTAL),
  TD = (() => {
    const a = L.trackPos(PORTAL - 10),
      b = L.trackPos(PORTAL + 10),
      l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
  })();

function ridged(x, z, oct) {
  let s = 0,
    a = 0.5,
    w = 1,
    n = 0;
  for (let i = 0; i < oct; i++) {
    let r = Math.max(0, 1 - Math.abs(N2.n2(x, z) * 1.4));
    r *= r;
    s += r * a * w;
    n += a;
    w = sat(r * 1.6 + 0.2);
    a *= 0.5;
    const t = 1.7 * x - 1.1 * z + 3.1;
    z = 1.1 * x + 1.7 * z - 1.3;
    x = t;
  }
  return s / n;
}

//
function wall(u, cliff) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const soft = 0.55 * (u * u * (3 - 2 * u)) + 0.45 * Math.pow(u, 1.25);
  const st =
    0.2 * Math.pow(sat(u / 0.32), 1.4) +
    0.4 * ss(0.28, 0.44, u) +
    0.1 * sat((u - 0.42) / 0.26) +
    0.3 * ss(0.66, 0.86, u);
  return mix(soft, st, cliff);
}

export const vinfo = { w: 0, floor: 0, wall: 0, lock: 0, bed: 0, u: 0, side: 0, above: 0, rock: 0 };

//
const SX = L.SUN_DIR[0],
  SZ = L.SUN_DIR[2],
  SH_ = Math.hypot(SX, SZ),
  STAN = L.SUN_DIR[1] / SH_;

//
export function vastAt(x, z, old, fine = false) {
  const I = vinfo;
  I.w = 0;
  I.floor = 0;
  I.wall = 0;
  I.lock = 0;
  I.bed = 0;
  I.u = 0;
  I.above = 0;
  I.rock = 0;
  if (z < Z0 || z > Z1 || x < -4600 || x > 3400) return old;
  const cx = tab(z, 0),
    fy = tab(z, 1),
    hw = tab(z, 2),
    cs = tab(z, 11);
  const dx = (x - cx) * cs,
    side = dx < 0 ? -1 : 1,
    ad = Math.abs(dx);
  const top = tab(z, side < 0 ? 3 : 4),
    run = tab(z, side < 0 ? 9 : 10);
  I.side = side;
  const d0 = ad - hw;
  if (d0 > run + 2200) return old;
  const big = N1.fbm(x / 1100, z / 1100, 3),
    mid = N1.fbm(x / 300 + 7, z / 300, 3);
  const far = ss(80, 500, Math.abs(z));
  const wob = (0.12 * hw + 8) * N3.fbm(z / 350, side * 3.3, 3) * ss(40, 250, Math.abs(z));
  const d = d0 + wob,
    u = d / run;
  const cliff =
    sat(0.25 + 1.2 * N3.fbm(z / 500 + side * 9, 1.7, 2)) * (side > 0 ? 0.85 : 0.5) * ss(200, 900, Math.abs(z));
  const crest = top * (1 + 0.25 * N3.fbm(z / 800, side * 5.1 + 4, 3));
  let rise = crest * wall(u, cliff);
  //
  let spw = 0;
  const rx0 = tab(z, 5),
    e0 = Math.abs(x - rx0) * cs - tab(z, 6);
  if (z < -300) {
    const rh0 = ridgeHeight(x, z) - fy - 4;
    if (rh0 > -20) {
      const sp = Math.min(rh0, Math.max(0, e0 - 25) * 0.75 - 5);
      if (sp > 0) {
        spw = sat(sp / 60);
        rise = smax(rise, sp, Math.min(40, sp + 1));
      }
    }
  }
  const rx = tab(z, 5),
    rh = tab(z, 6),
    e = Math.abs(x - rx) * cs - rh;
  let h = fy + 0.8 + (1.5 + 0.035 * Math.min(Math.max(e, 0), 400)) * ss(0, 60, e) * (0.4 + 0.6 * far) + rise;
  const sc = clamp(top / 450, 0.6, 1.5);
  //
  if (u > 0.7) {
    const beyond = Math.max(0, d - run);
    h += beyond * 0.1 + 220 * sc * (ridged(x / 1500 + 3, z / 1500, 4) - 0.15) * ss(0.7, 1.8, u);
  }
  //
  const env = Math.max(ss(0.03, 0.35, u), spw) * (1 - 0.4 * ss(1.3, 2.5, u));
  if (env > 0) {
    const r1 = ridged(x / (520 * sc) + 11, z / (340 * sc), 5),
      r2 = N2.fbm(x / 160, z / 160, 3);
    h += env * sc * (90 * (r1 - 0.3) + 20 * r2) * sat(0.25 + rise / (top * 0.5));
  }
  const fl = (1 - ss(-30, 20, d)) * (1 - spw);
  h += fl * far * (3 * mid + 2.5 + 8 * sat(e / 250) * sat(0.5 + big)) * ss(10, 120, e);
  I.floor = fl;
  I.u = u;
  I.wall = Math.max(ss(0.05, 0.3, u) * (1 - ss(0.95, 1.4, u)), spw * 0.8);
  I.rock = cliff * I.wall;
  //
  const outer = mix(1, 0.4, ss(-1200, -2400, z));
  let keepNew =
    (1 - ss(run + 250 * outer, run + 1300 * outer, d0 + 250 * big)) *
    ss(-6600, -5200, z) *
    (1 - ss(1200, 2200, z)) *
    ss(-4500, -3600, x);
  let g = h;
  const farUp = ss(-2400, -3600, z);
  g = mix(g, smin(g, old + 60 * (1 - ss(-3600, -4400, z)), 100), farUp);
  g = mix(g, smax(g, old, 60), ss(1.3, 2.6, u));
  const S0 = alongS(x, z),
    L0 = alongL(x, z);
  if (side < 0) {
    //
    const back = -z + 0.15 * Math.max(0, -x - 200) * 0 - 100 * sat(-x / 600);
    const open = 1 - ss(500, 1500, back + 250 * big);
    const ceil = 10 + Math.max(0, back - 200 + 120 * big) * 0.22 + 40 * mid * ss(200, 800, back);
    g = mix(g, smin(g, ceil + 0.25 * Math.max(0, g - ceil) * ss(300, 1200, back), 40), open * ss(-10, 80, d0));
    //
    const down = ss(40, 300, L0);
    const lay = fy + 6 + Math.max(0, d0 + 40 + 30 * mid) * 0.35;
    g = mix(g, smin(g, smin(lay, Math.max(old, fy + 20), 20), 20), down);
    keepNew *= 1 - open * ss(1.2, 2.4, u) * (1 - down);
  } else {
    const down = ss(300, 1200, z);
    g = mix(g, Math.min(g, old + 80), down * ss(0.6, 1.6, u));
    //
    const fore = ss(40, 300, L0 + 60 * mid) * (1 - ss(700, 1400, S0));
    g = mix(g, smin(g, fy + 8 + Math.max(0, S0 - 220 - 0.5 * Math.max(0, L0)) * 0.45 + 25 * mid, 30), fore);
    //
    const sh = 1 - ss(250, 900, Math.hypot(S0 - 250, L0 + 60) + 120 * mid);
    if (sh > 0) g = mix(g, smin(g, 22 + Math.max(0, S0 - 280) * 0.22 + 25 * mid, 40), sh);
    //
    const bay = 1 - ss(150, 450, Math.hypot((x - 450) * 1.2, z + 620));
    if (bay > 0) g = mix(g, smin(g, fy + 10 + Math.max(0, x - 470) * 0.45 + 15 * mid, 30), bay);
  }
  //
  if (spw > 0 && side < 0) g = Math.max(g, Math.min(h, ridgeHeight(x, z)));
  g = cliffShape(x, z, g);
  const cw = cliffInfo.w;
  if (cw > 0) {
    I.rock = Math.max(I.rock * (1 - cw), cliffInfo.rock);
    I.lock = Math.max(I.lock, cliffInfo.lock);
    I.floor *= 1 - cw * ss(10, 40, g - fy);
    I.wall = Math.max(I.wall, cw * 0.5);
    keepNew = Math.max(keepNew, cw);
  }
  g = mix(old, g, keepNew);
  let w = keepNew;
  //
  const edge = 1 - ss(550, 780, Math.max(Math.abs(x), Math.abs(z)));
  if (edge > 0) {
    const [s, lat] = proj(x, z, fine),
      al = Math.abs(lat);
    const tw = (1 - ss(120, 320, al)) * ss(-300, -150, s) * (1 - ss(280, 300, s));
    const cs0 = mix(S0, s, tw),
      cl0 = mix(L0, lat, tw),
      a0 = Math.abs(cl0);
    //
    const inX = ss(CROSSING.s0 - 120, CROSSING.s0 - 10, cs0) * (1 - ss(CROSSING.s1 + 20, CROSSING.s1 + 160, cs0));
    if (inX > 0 && a0 < 600) {
      const away = Math.max(0, a0 - 16);
      const spread = 1 + away / (cl0 > 0 ? 130 : 220) + (away * away) / 70000;
      const nz = N3.fbm(x / 70, z / 70, 3) * ss(14, 70, a0),
        nz2 = N2.fbm(x / 20, z / 20, 2) * ss(14, 45, a0);
      const sc2 = MID + (cs0 - MID) / spread + (10 + away * 0.12) * nz;
      let py = mix(profY(cs0), profS(sc2), ss(14, 45, a0));
      const onWall = ss(-104, -88, py) * (1 - ss(-15, -4, py));
      //
      py = mix(
        py,
        Math.min(py, CROSSING.waterY + 3 + 0.08 * Math.abs(sc2 - CROSSING.riverS)),
        (1 - onWall) * ss(-80, -95, py) * ss(16, 90, a0),
      );
      //
      const west = cs0 < MID;
      const rib = ridged(x / 140 + 5, z / 110, 3),
        butt = N1.fbm(cl0 / 60 + (west ? 0 : 30), 7.7, 3) * 1.8;
      if (a0 > 16) {
        const sh = (14 + away * 0.12) * butt * ss(16, 50, a0);
        py = mix(py, profS(sc2 + sh) + (py - profS(sc2)), onWall);
        //
        if (!west) {
          const q = sat((sc2 + sh - 95) / 150);
          py = mix(py, mix(-98, 2, q * q * (3 - 2 * q) * 0.7 + 0.3 * q), ss(16, 70, a0) * ss(80, 110, sc2));
        }
      }
      py += onWall * ((1.2 + away * 0.02) * nz2 + (4 + away * 0.08) * (rib - 0.3) * ss(16, 60, a0)) + 1.0 * nz2;
      py += (fy - CROSSING.waterY) * (1 - ss(-80, -20, py));
      //
      const outside = Math.max(CROSSING.s0 - 4 - sc2, sc2 - CROSSING.s1 - 4, 0);
      if (outside > 0)
        py =
          cs0 < 0
            ? cl0 > 0
              ? py - outside * 0.1
              : Math.max(py, Math.min(g, py + outside * 0.8))
            : Math.max(py, Math.min(g, py + outside * 0.4)) + 12 * (rib - 0.3) * ss(5, 60, outside);
      const east = ss(MID, CROSSING.s1, cs0);
      const hold = 1 - ss(cl0 > 0 ? 30 : mix(60, 25, east), cl0 > 0 ? 220 : mix(420, 260, east), a0 + 40 * nz);
      const k = hold * inX * (1 - ss(MID - 10, MID + 30, cs0) * ss(14, 40, a0));
      g = mix(g, py, k);
      w = Math.max(w, k);
      I.lock = Math.max(I.lock, (1 - ss(14, 24, a0)) * inX * (1 - ss(0, 20, outside)));
      I.wall = mix(I.wall, onWall, k);
      I.floor = mix(I.floor, 1 - ss(-104, -92, py), k);
      I.rock = mix(I.rock, onWall * (west ? sat(0.6 + butt) : 0.3 * (1 - ss(16, 60, a0))), k);
    }
    //
    const ek =
      ss(40, 80, S0) *
      (1 - ss(420, 700, S0 + 60 * mid)) *
      ss(-520, -300, L0 + 60 * mid) *
      (1 - ss(350, 550, L0)) *
      edge;
    if (ek > 0) {
      const q = L0 + 30; //
      const foot = 70 + (q > 0 ? 0.45 * q : 0.1 * -q) + 20 * N1.fbm(q / 120, 3.1, 2) * ss(20, 80, Math.abs(q));
      const run = 190 + 0.7 * Math.max(0, q) + 0.6 * Math.max(0, -q);
      const u2 = sat((S0 - foot) / run);
      const topE =
        16 +
        0.12 * Math.max(0, S0 - foot - run) +
        (14 * mid + 6 * N3.fbm(x / 90, z / 90, 3)) * ss(20, 100, al) -
        0.25 * Math.max(0, -q - 200) -
        14 * ss(60, 160, -q);
      const base = fy + 6;
      let eh = mix(base, topE, u2 * u2 * (3 - 2 * u2) * 0.3 + 0.7 * u2);
      eh += 12 * N2.fbm(x / 110, z / 90, 3) * Math.sin(u2 * 3.14) * ss(20, 70, al);
      //
      const into = s - PORTAL;
      {
        const tx = x - TP[0],
          tz = z - TP[2],
          al2 = tx * TD[0] + tz * TD[1],
          la2 = Math.abs(-tx * TD[1] + tz * TD[0]);
        eh = smax(
          eh,
          TP[1] +
            11 +
            Math.min(14, Math.max(0, al2) * 0.3) -
            Math.max(0, la2 - 10) * 0.5 -
            Math.max(0, -al2) * 1.5 -
            Math.max(0, al2 - 80) * 0.5,
          8,
        );
      }
      const lockE = (1 - ss(8, 50, al)) * (1 - ss(CROSSING.s1 - 10, CROSSING.s1 + 25, s));
      const kk = ek * (1 - lockE);
      g = mix(g, eh, kk);
      w = Math.max(w, kk);
      I.rock *= 1 - kk;
      I.floor = mix(I.floor, 1 - ss(0, 0.15, u2), kk);
      I.wall = mix(I.wall, 0.3 * Math.sin(u2 * 3.14), kk);
    }
    if (s < CROSSING.s0 + 5) {
      const out = CROSSING.s0 - s;
      const band = lat > 0 ? 1 - ss(45, 160, lat + 20 * mid) : 1 - ss(60 + out * 0.5, 200 + out * 1.2, -lat + 30 * mid);
      const k = band * ss(2.5, 7 + 0.3 * Math.max(0, al - 8), out) * edge;
      //
      g = mix(g, lat > 0 ? Math.max(old, Math.min(g, old)) : old, k);
      w *= 1 - k;
      I.lock = Math.max(I.lock, k * (1 - ss(20, 40, al)));
    }
    //
    if (cs0 < 60 && x > -700 && z > -60) {
      const H = heroAt(
        x + 4 * N2.n2(x / 40, z / 40) + 1.5 * N2.n2(x / 11, z / 11),
        z + 4 * N3.n2(x / 40 + 9, z / 40) + 1.5 * N3.n2(x / 11, z / 11),
      );
      const d = H.d,
        gate = ss(8, 26, L0) * (1 - ss(20, 60, cs0)) * edge;
      if (gate > 0) {
        const v0 = heroSection(d, H.run, H.bench, H.along),
          q0 = sat(d / H.run),
          v = mix(v0, (1 - q0) * (1 - q0) * (1 + q0), ss(110, 170, H.run));
        const floor =
          fy + 5 + 0.05 * Math.max(0, -S0 - 20) * 0.5 + 3 * N1.fbm(x / 60, z / 60, 2) + 0.02 * Math.max(0, 200 - d);
        const top = Math.min(H.top + 3 * N1.n2(H.along / 25, 3.3) * ss(20, 60, L0), Math.max(old + 2, H.top - 8));
        let hw2 = mix(floor, top, v) + (v > 0.01 && v < 0.99 ? 1.2 * N2.fbm(x / 14, z / 14, 2) : 0);
        if (d < 0) hw2 = mix(top, old, Math.max(ss(0, 14 + 30 * ss(80, 160, H.run), -d), 1 - ss(12, 24, lat)));
        //
        const k =
          gate * (d < 0 ? 1 - ss(10 + 30 * ss(80, 160, H.run), 30 + 30 * ss(80, 160, H.run), -d) : 1 - ss(450, 700, d));
        g = mix(g, d < 0 ? hw2 : Math.min(hw2, Math.max(g, floor)), k);
        w = Math.max(w, k);
        const face = ss(0.2, 0.3, v) * (1 - ss(0.97, 1, v));
        I.rock = mix(I.rock, face, k);
        I.wall = mix(I.wall, face, k);
        I.floor = mix(I.floor, 1 - ss(0.02, 0.1, v), k);
        if (d > -4) I.lock *= 1 - k;
        else w *= 1 - k * ss(4, 12, -d);
      }
    }
    //
    if (s < CROSSING.s0 - 2 && al < 30) w *= 1 - ss(2, 6, CROSSING.s0 - s) * (1 - ss(16, 30, al)) * edge;
    if (s > CROSSING.s1 - 6) {
      const ry = railY(s) - 0.6,
        out = s - CROSSING.s1,
        portal = PORTAL;
      const e2 = Math.max(0, al - 4);
      const fade = edge * (1 - ss(285, 300, s));
      if (s < portal + 4) {
        const cut = ry + e2 * 0.7 + 0.004 * e2 * e2;
        const fill = ry - e2 * 0.7 - 0.006 * e2 * e2;
        const r = smax(smin(g, cut, 6), fill, 6);
        const k = (1 - ss(60, 160, al)) * ss(-6, 3, out) * (1 - ss(portal, portal + 4, s)) * fade;
        g = mix(g, e2 <= 0 ? ry : r, k);
        w = Math.max(w, k);
        I.lock = Math.max(I.lock, (1 - ss(5, 12, al)) * k);
      }
      if (s > portal - 8) {
        const into = s - portal;
        const mound = ry + 11 + Math.min(14, Math.max(0, into) * 0.3) - Math.max(0, al - 10) * 0.5;
        const k = ss(-8, 2, into) * edge * (1 - ss(40, 100, al));
        I.rock *= 1 - k * ss(12, 30, into);
        g = mix(g, smax(g, mound, 12), k);
      }
    }
  }
  //
  if (inRiver(z) && e < 120) {
    const depth = 1.5 + 0.07 * rh;
    const k = ss(RIVER_SPAN[0], RIVER_SPAN[0] + 400, z) * (1 - ss(RIVER_SPAN[1] - 400, RIVER_SPAN[1], z));
    if (e < 0) {
      g = mix(g, fy - 0.2 - depth * Math.sqrt(sat(-e / rh)), k);
      I.lock = Math.max(I.lock, k);
    } else {
      const bank = fy + 0.3 + e * 0.05;
      const bar = 6 + 45 * far * sat(0.5 + 1.2 * N3.n2(z / 180, x < rx ? 3 : 8));
      const lim = bank + Math.max(0, e - bar) * 0.7 + 0.01 * Math.max(0, e - bar) ** 2;
      const free = 1 - I.lock * (1 - ss(20, 40, Math.abs(L0)));
      let t = Math.max(g, Math.min(bank, fy + 0.3 + e * 0.5));
      t = mix(t, Math.min(t, lim), (1 - ss(60, 120, e)) * free * (0.3 + 0.7 * far));
      g = mix(g, t, k * (1 - ss(90, 120, e)));
      I.lock = Math.max(I.lock, (1 - ss(2, 12, e)) * k);
    }
    const bar2 = 4 + 40 * far * sat(0.5 + 1.2 * N3.n2(z / 180, x < rx ? 3 : 8));
    I.bed = (1 - ss(bar2 * 0.5, bar2 + 6, e + 5 * mid)) * k * (1 - ss(3, 8, g - fy));
    w = Math.max(w, k * (1 - ss(60, 120, e)) * (1 - ss(15, 40, g - fy)));
  }
  I.w = w;
  I.above = g - fy;
  return g;
}

//
export function vastWater(x, z) {
  if (!inRiver(z)) return -1e9;
  const d = (x - tab(z, 7)) * tab(z, 11),
    e = Math.abs(d) - tab(z, 8);
  return e < 6 ? (inX(z) ? nY(CROSS.warp(z, d)) : tab(z, 1)) : -1e9;
}

//
export function shapeVast(gi, H, n, half) {
  const N = n * n,
    cell = (2 * half) / n,
    X = (i) => -half + (i + 0.5) * cell;
  const F = { w: F32(N), floor: F32(N), wall: F32(N), lock: F32(N), bed: F32(N), rock: F32(N) };
  const i0 = Math.max(0, Math.floor((-4600 + half) / cell)),
    i1 = Math.min(n, Math.ceil((3400 + half) / cell));
  const j0 = Math.max(0, Math.floor((Z0 + half) / cell)),
    j1 = Math.min(n, Math.ceil((Z1 + half) / cell));
  //
  const st = gi === 0 ? 2 : 1;
  for (let j = j0; j < j1; j += st)
    for (let i = i0; i < i1; i += st) {
      const k = j * n + i,
        x = X(i),
        z = X(j),
        o = H[k];
      const h = vastAt(x, z, o, gi === 0);
      const exact = st > 1 && (Math.abs(alongL(x, z)) < 110 || vinfo.lock > 0.01 || vinfo.bed > 0.01);
      for (let b = 0; b < st; b++)
        for (let a = 0; a < st; a++) {
          const q = k + b * n + a;
          if (exact && (a || b)) H[q] = vastAt(X(i + a), X(j + b), H[q], true);
          else H[q] = st > 1 ? H[q] + (h - o) : h;
          F.w[q] = vinfo.w;
          F.floor[q] = vinfo.floor;
          F.wall[q] = vinfo.wall;
          F.lock[q] = vinfo.lock;
          F.bed[q] = vinfo.bed;
          F.rock[q] = vinfo.rock;
        }
      if (exact) (vastAt(x, z, o, true), (F.w[k] = vinfo.w));
    }
  if (st > 1) {
    //
    for (let j = 0; j < n - 2; j += 2)
      for (let i = 0; i < n - 2; i += 2) {
        const k = j * n + i;
        if (F.lock[k] > 0.01 || F.bed[k] > 0.01 || Math.abs(alongL(X(i), X(j))) < 90 || F.w[k] <= 0) continue;
        const a = H[k],
          b = H[k + 2],
          c = H[k + 2 * n],
          d = H[k + 2 * n + 2];
        H[k + 1] = (a + b) / 2;
        H[k + n] = (a + c) / 2;
        H[k + n + 1] = (a + b + c + d) / 4;
      }
  }
  erode(gi, H, F, n, cell, half);
  if (gi < 2) easeBanks(H, F, n, cell, half);
  return F;
}

//
//
function easeBanks(H, F, n, cell, half) {
  const X = (i) => -half + (i + 0.5) * cell,
    R = 60;
  const j0 = Math.max(0, Math.floor((-480 + half) / cell)),
    j1 = Math.min(n, Math.ceil((480 + half) / cell));
  for (let j = j0; j < j1; j++) {
    const z = X(j),
      rx = tab(z, 5),
      rh = tab(z, 6),
      fy = tab(z, 1),
      cs = tab(z, 11),
      reach = (rh + R) / cs;
    const kz = 1 - ss(300, 480, Math.abs(z));
    const barL = 1.5 + 9 * sat(0.5 + 1.6 * N3.n2(z / 45, 11.3)),
      barR = 1.5 + 9 * sat(0.5 + 1.6 * N3.n2(z / 45, 17.9));
    const i0 = Math.max(0, Math.floor((rx - reach + half) / cell)),
      i1 = Math.min(n, Math.ceil((rx + reach + half) / cell));
    for (let i = i0; i < i1; i++) {
      const x = X(i),
        e = Math.abs(x - rx) * cs - rh;
      if (e <= 0 || e >= R) continue;
      const k = j * n + i,
        a = H[k] - fy;
      if (a <= 0.3 || a > 26) continue;
      const w = kz * ss(22, 40, Math.abs(alongL(x, z))) * (1 - ss(12, 26, a)) * (1 - ss(R - 20, R, e));
      if (w <= 0) continue;
      const bar = x < rx ? barL : barR,
        o = Math.max(0, e - bar);
      const lim = 0.3 + 0.08 * e + 0.32 * o + 0.012 * o * o + 0.5 * N2.n2(x / 9, z / 9) * ss(2, 10, e);
      const cut = Math.min(5, Math.max(0, a - lim)) * w;
      if (cut <= 0) continue;
      H[k] -= cut;
      F.bed[k] = Math.max(
        F.bed[k],
        (1 - ss(bar * 0.6, bar + 5, e + 2 * N2.n2(x / 12, z / 12))) * (1 - ss(1.5, 4, a - cut)) * w,
      );
    }
  }
}

function erode(gi, H, F, n, cell, half) {
  const f = gi === 2 ? 1 : 2,
    m = n / f,
    M = m * m,
    c = cell * f;
  let sub, W, LK;
  if (gi === 2) {
    //
    return erodeWindow(H, F, n, cell, half);
  }
  sub = downsample(H, n, f);
  W = downsample(F.w, n, f);
  LK = downsample(F.lock, n, f);
  const FL = downsample(F.floor, n, f),
    s0 = sub.slice(),
    mask = F32(M),
    hard = F32(M),
    stiff = F32(M),
    Smax = F32(M);
  for (let k = 0; k < M; k++) {
    const x = -half + ((k % m) + 0.5) * c,
      z = -half + (((k / m) | 0) + 0.5) * c;
    mask[k] =
      sat(W[k] * 1.2) * (1 - sat(LK[k] * 2)) * (1 - 0.85 * FL[k]) * (0.3 + 0.7 * ss(250, 600, Math.hypot(x - 150, z)));
    hard[k] = sat(0.5 + 0.8 * N2.n2(x / (c * 40), z / (c * 40)));
    stiff[k] = mask[k] * (1.3 - hard[k]);
    Smax[k] = gi ? 1.1 + 1.2 * hard[k] : 1.6 + 1.5 * hard[k];
  }
  if (gi === 1) {
    carve(sub, m, c, 77, 8, 0.04, 10, stiff, Smax);
    incise(sub, m, c, 4, 0.02, hard, 400, 78, mask);
  } else {
    F.cut = F32(n * n);
    return;
  }
  const D = F32(M),
    lim = gi ? 45 : 4;
  for (let k = 0; k < M; k++) D[k] = clamp(sub[k] - s0[k], -lim, lim * 0.3) * mask[k];
  const d1 = boxBlur(D, m, 1, 1),
    db = boxBlur(D, m, gi ? 10 : 12, 2);
  for (let k = 0; k < M; k++) D[k] = (d1[k] - 0.85 * db[k]) * mask[k] * (gi ? 1.2 : 1.3);
  const U = upsample(D, m, f, true);
  F.cut = U;
  for (let k = 0; k < n * n; k++) H[k] += U[k] * (1 - F.lock[k]);
}
function erodeWindow(H, F, n, cell, half) {
  const m = 512,
    oi = Math.round((-5120 + half) / cell),
    oj = Math.round((-7400 + half) / cell),
    M = m * m;
  const sub = F32(M),
    mask = F32(M),
    hard = F32(M),
    stiff = F32(M),
    Smax = F32(M);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * m + i,
        q = (j + oj) * n + i + oi;
      sub[k] = H[q];
      mask[k] = sat(F.w[q] * 1.2) * (1 - 0.85 * F.floor[q]) * (1 - F.lock[q]);
      hard[k] = sat(0.5 + 0.8 * N2.n2(i / 20, j / 20));
      stiff[k] = mask[k] * (1.3 - hard[k]);
      Smax[k] = 1.0 + 1.0 * hard[k];
    }
  const s0 = sub.slice();
  carve(sub, m, cell, 71, 10, 0.05, 4, stiff, Smax);
  const D = F32(M);
  for (let k = 0; k < M; k++) D[k] = clamp(sub[k] - s0[k], -90, 20) * mask[k];
  const db = boxBlur(D, m, 8, 2);
  F.cut = F32(n * n);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * m + i,
        q = (j + oj) * n + i + oi,
        v = (D[k] - 0.85 * db[k]) * mask[k] * 1.4;
      H[q] += v;
      F.cut[q] = v;
    }
}

//
//
export function valleyAt(z, heightAt) {
  if (z < Z0 || z > Z1) return null;
  const x = tab(z, 7),
    y = vRiverY(z),
    half = tab(z, 8),
    cx = tab(z, 0),
    hw = tab(z, 2);
  const one = (side) => {
    const top = tab(z, side < 0 ? 3 : 4),
      run = tab(z, side < 0 ? 9 : 10),
      lim = Math.abs(cx + side * (hw + run * 1.3) - x);
    let foot = -1,
      rim = lim,
      hi = -1e9;
    for (let a = half; a <= lim; a += 2) {
      const h = heightAt(x + side * a, z);
      if (foot < 0 && h > y + 8 && heightAt(x + side * (a + 10), z) - h > 4) foot = a;
      if (foot >= 0) {
        if (h > hi + 0.5) {
          hi = h;
          rim = a;
        } else if (a - rim > 40) break;
        if (h > y + top * 0.95) {
          rim = a;
          break;
        }
      }
    }
    if (foot < 0) foot = Math.max(half, Math.abs(cx + side * hw - x));
    return {
      waterX: x + side * half,
      footX: x + side * foot,
      footY: heightAt(x + side * foot, z),
      rimX: x + side * rim,
      rimY: heightAt(x + side * rim, z),
    };
  };
  return {
    z,
    x,
    y,
    half,
    axisX: cx,
    floorHalf: hw,
    dir: [(tab(z + 8, 7) - tab(z - 8, 7)) / 16, 1],
    left: one(-1),
    right: one(1),
  };
}
