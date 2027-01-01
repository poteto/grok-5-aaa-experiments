//
//
import * as L from '../../layout.js';
import * as V from '../../world/geo/vast.js';
import { noise, clamp, sat, mix, rand, hash } from './range/rutil.js';
import { F32, ss } from './range/grid.js';
import { shapeLand, coverLand } from './chasm-land-form.js';

const N1 = noise(611),
  N2 = noise(612),
  N3 = noise(613);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

const X = V.CROSS.land || V.CROSS,
  C = V.CROSSING,
  G = X.form.gorge,
  OLD = V.OLD;
const [AX, AZ] = L.STRAIGHT.dir;
const alongS = (x, z) => x * AX + z * AZ,
  alongL = (x, z) => -x * AZ + z * AX;

//
const Q0 = -160,
  QN = 520,
  QX = new Float64Array(QN),
  QZ = new Float64Array(QN),
  QY = new Float64Array(QN),
  TX = new Float64Array(QN),
  TZ = new Float64Array(QN);
for (let i = 0; i < QN; i++) {
  const s = Q0 + i,
    p = L.trackPos(s),
    a = L.trackPos(s - 5),
    b = L.trackPos(s + 5),
    l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  QX[i] = p[0];
  QZ[i] = p[2];
  QY[i] = p[1];
  TX[i] = (b[0] - a[0]) / l;
  TZ[i] = (b[2] - a[2]) / l;
}
const railY = (s) => QY[clamp(Math.round(s - Q0), 0, QN - 1)];
const tp = [0, 0];
function proj(x, z) {
  let s = alongS(x, z),
    lat = 0;
  for (let it = 0; it < 6; it++) {
    const f = clamp(s - Q0, 0, QN - 1.001),
      i = f | 0,
      u = f - i,
      tx = TX[i] + (TX[i + 1] - TX[i]) * u,
      tz = TZ[i] + (TZ[i + 1] - TZ[i]) * u;
    const rx = x - (QX[i] + (QX[i + 1] - QX[i]) * u + tx * (s - Q0 - f)),
      rz = z - (QZ[i] + (QZ[i + 1] - QZ[i]) * u + tz * (s - Q0 - f));
    lat = -rx * tz + rz * tx;
    const st = (rx * tx + rz * tz) / Math.max(0.4, 1 + (lat / 250) * (s > 60 ? 1 : 0));
    s += clamp(st, -50, 50);
    if (Math.abs(st) < 0.02) break;
  }
  tp[0] = s;
  tp[1] = lat;
  return tp;
}

//
const TS0 = new Float32Array(QN),
  TL0 = new Float32Array(QN);
for (let i = 0; i < QN; i++) {
  TS0[i] = alongS(QX[i], QZ[i]);
  TL0[i] = alongL(QX[i], QZ[i]);
}
const fp = [0, 0];
function frame(x, z) {
  const S0 = alongS(x, z),
    L0 = alongL(x, z);
  let i = clamp(Math.round(S0 - Q0), 0, QN - 2);
  while (i < QN - 2 && TS0[i + 1] < S0) i++;
  while (i > 0 && TS0[i] > S0) i--;
  const u = (S0 - TS0[i]) / Math.max(1e-3, TS0[i + 1] - TS0[i]);
  const s = Q0 + i + u,
    l = L0 - (TL0[i] + (TL0[i + 1] - TL0[i]) * clamp(u, 0, 1));
  const t = 1 - ss(40, 110, Math.abs(l));
  if (t <= 0) {
    fp[0] = s;
    fp[1] = l;
    return fp;
  }
  proj(x, z);
  fp[0] = mix(s, tp[0], t);
  fp[1] = mix(l, tp[1], t);
  return fp;
}

const PN = 1040,
  PY = new Float32Array(PN),
  PS = new Float32Array(PN);
for (let i = 0; i < PN; i++) {
  const s = i / 2 + Q0;
  PY[i] = railY(s) + V.profileAt(s);
}
for (let i = 0; i < PN; i++) {
  let a = 0;
  for (let q = -14; q <= 14; q++) a += PY[clamp(i + q, 0, PN - 1)];
  PS[i] = a / 29;
}
const look = (A, s) => {
  const f = clamp((s - Q0) * 2, 0, PN - 1.01),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};

//
const RZ0 = X.reach[0] - 40,
  RZ1 = X.reach[1] + 40,
  RD = 1,
  RN = Math.ceil((RZ1 - RZ0) / RD) + 2;
const RX = new Float32Array(RN),
  RY = new Float32Array(RN),
  RH = new Float32Array(RN),
  RL = new Float32Array(RN),
  RC = new Float32Array(RN),
  RO = new Float32Array(RN),
  RA = new Float32Array(RN),
  RW = new Float32Array(RN);
for (let i = 0; i < RN; i++) {
  const z = RZ0 + i * RD;
  RX[i] = V.riverX(z);
  RY[i] = X.riverY(z);
  RH[i] = X.riverHalf(z);
  RL[i] = X.lift(z);
  RO[i] = OLD.riverY(z);
  RA[i] = OLD.axis(z, 1);
  RW[i] = OLD.axis(z, 3);
  RC[i] = 1 / Math.hypot(1, (V.riverX(z + 6) - V.riverX(z - 6)) / 12);
}
//
const RUNS = X.runs || [],
  RB = new Float32Array(RN),
  RP = new Float32Array(RN),
  RLn = new Float32Array(RN);
for (let i = 0; i < RN; i++) {
  const z = RZ0 + i * RD;
  for (const r of RUNS) {
    const d = z - r.z;
    if (d < -20 || z > r.end + 10) continue;
    const b = ss(-8, 2, d) * (1 - ss(r.len - 2, r.len + 10, d));
    if (b > RB[i]) {
      RB[i] = b;
      RLn[i] = r.lane;
    }
    RP[i] = Math.max(RP[i], ss(r.len, r.len + 10, d) * (1 - ss(r.end - 16, r.end - 2, z)));
  }
}
const RX0 = new Float32Array(RN),
  RY0 = new Float32Array(RN),
  RH0 = new Float32Array(RN),
  RC0 = new Float32Array(RN);
if (X.was)
  for (let i = 0; i < RN; i++) {
    const z = RZ0 + i * RD,
      W = X.was;
    RX0[i] = W.riverX(z);
    RY0[i] = W.riverY(z);
    RH0[i] = W.riverHalf(z);
    RC0[i] = 1 / Math.hypot(1, (W.riverX(z + 6) - W.riverX(z - 6)) / 12);
  }
const NW = new Float32Array(RN),
  NE = new Float32Array(RN);
if (RUNS.length)
  for (let i = 0; i < RN; i++) {
    const z = RZ0 + i * RD,
      q = Math.abs(z - X.at[1]),
      k = ss(18, 45, q) * (1 - ss(250, 310, q));
    if (k <= 0) continue;
    for (const [A, sd] of [
      [NW, -1],
      [NE, 1],
    ]) {
      const opp = sat(-sd * RLn[i] * 2.5);
      A[i] =
        k * (RB[i] * (0.3 + 1.8 * opp) + 1.8 * N3.n2(z / 17, sd * 7.7) + 0.8 * N2.n2(z / 6, sd * 3.3) - 1.5 * RP[i]);
    }
  }
const rt = (A, z) => {
  const f = clamp((z - RZ0) / RD, 0, RN - 1.001),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};

//
//
const JA = [0.857, -0.516],
  JB = [0.776, 0.631];
const blk = { h: 0, edge: 0, cut: 0 };
function blocks(x, z, size, seed) {
  const a = (x * JA[0] + z * JA[1]) / size,
    b = (x * JB[0] + z * JB[1]) / (size * 1.3);
  //
  const wa = a + 0.35 * Math.sin(a * 1.7 + seed),
    ia = Math.floor(wa),
    fa = wa - ia;
  const wb = b + hash(ia, seed, 3) * 3 + 0.3 * Math.sin(b * 1.3 + ia),
    ib = Math.floor(wb),
    fb = wb - ib;
  const r = hash(ia, ib, seed),
    r2 = hash(ia, ib, seed + 9);
  blk.edge = Math.min(fa, 1 - fa, fb, 1 - fb);
  //
  blk.h = (r - 0.5) * 2 + (fa - 0.5) * (r2 - 0.5) * 1.5;
  //
  const lane = hash(ia, 7, seed);
  blk.cut = lane < 0.22 ? 1 - ss(0.08, 0.3, Math.abs(fa - 0.5)) : 0;
  return blk;
}
//
function ledges(y, x, z, pitch, amt) {
  const w = y - 0.3 * x * 0.5 + 0.1 * z + 9 * N2.n2(x / 70, z / 70),
    u = w / pitch + 0.4 * Math.sin((w / pitch) * 1.9),
    f = u - Math.floor(u);
  const g = f < 0.4 ? f * 0.5 : 0.2 + (f - 0.4) * (0.8 / 0.6);
  return y + (g - f) * pitch * amt * ss(-0.2, 0.3, N1.n2(x / 50 + 20, z / 50));
}
function ridged(x, z) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < 3; i++) {
    const r = 1 - Math.min(1, Math.abs(N3.n2(x, z) * 1.5));
    s += r * r * a;
    n += a;
    a *= 0.5;
    const t = 1.7 * x - 1.1 * z + 3.1;
    z = 1.1 * x + 1.7 * z;
    x = t;
  }
  return s / n;
}

export const cinfo = { k: 0, rock: 0, scree: 0, bed: 0, lock: 0, open: 0, cut: 0 };
const HOLD = 15;
//
const SEAT = V.SEATS.filter((t) => t.kind === 'tower').map((t) => ({
  west: true,
  a: t.s0 - 4,
  b: t.s1 - 0.5,
  w: t.halfWidth,
  y: railY(t.s0) + t.up - 3.2,
}));

//
export function crossAt(x, z, h, fine = true) {
  const I = cinfo;
  I.k = I.rock = I.scree = I.bed = I.lock = I.open = I.cut = 0;
  if (z < RZ0 + 2 || z > RZ1 - 2) return h;
  const rx = rt(RX, z),
    rh = rt(RH, z),
    lift = rt(RL, z),
    oy = rt(RO, z),
    cs = rt(RC, z);
  const d = (x - rx) * cs,
    side = d < 0 ? -1 : 1;
  //
  const e =
    Math.abs(d) -
    rh +
    (RUNS.length && Math.abs(d) < rh + 80 ? rt(side < 0 ? NW : NE, z) * (1 - ss(rh + 20, rh + 80, Math.abs(d))) : 0);
  const wy = e < 14 ? rt(RY, mix(X.warp(z, d), z, ss(4, 14, e))) : rt(RY, z);
  let g = h;
  //
  const guard = (1 - ss(-44, -28, x)) * ss(12, 20, z);
  //
  if (lift > 0.01) {
    const off = Math.max(0, Math.abs(x - rt(RA, z)) - rt(RW, z));
    const reach = 1 - ss(250, 700, off);
    if (reach > 0) {
      const a = h - oy,
        span = 30 + 2.2 * lift;
      const w = (1 - ss(4, span, a)) * reach * (1 - guard);
      g = h + lift * w;
      //
      let eh = e,
        wh = wy;
      if (RUNS.length && e < 260) {
        const e0 = Math.abs((x - rt(RX0, z)) * rt(RC0, z)) - rt(RH0, z),
          kb = ss(6, 30, Math.min(e, e0));
        eh = mix(e, e0, kb);
        wh = mix(wy, rt(RY0, z), kb);
      }
      if (eh > -2 && eh < 200)
        g = Math.max(
          g,
          wh + 0.6 + 0.04 * Math.max(eh, 0) + 0.5 * ss(0, 20, eh) - Math.max(0, eh - 120) * 0.5 - 100 * guard,
        );
    }
  } else if (lift < -0.01 && e < 160) {
    const w = (1 - ss(10, 150, e)) * (1 - ss(10, 50, h - oy));
    g = h + lift * w;
  }
  const g0 = g;
  //
  const q = z - X.at[1];
  const S0 = alongS(x, z),
    L0 = alongL(x, z);
  let k = 0,
    sh = -1e9,
    near = 0,
    s = S0,
    lat = L0;
  if (Math.abs(L0) < 520 && S0 > -200 && S0 < 480) {
    [s, lat] = frame(x, z);
    const al = Math.abs(lat),
      west = s < C.riverS,
      down = lat > 0;
    //
    const hold = clamp(4 + 0.2 * (railY(s) - look(PS, s)), 5, HOLD);
    const away = Math.max(0, al - hold);
    near = 1 - ss(hold, hold + 12, al);
    const free = ss(hold, hold + 25, al);
    //
    const root = west ? sat((C.span[0] - s) / (C.span[0] - C.s0)) : sat((s - C.span[1]) / (C.s1 - C.span[1]));
    const len =
      (down ? (west ? (G.wdown ?? 40) : G.down) : G.up * (west ? 0.6 : 1)) *
      (0.5 + 1.0 * root) *
      (1 + (west ? 0.6 : 0.35) * N1.n2(s / (west ? 22 : 45), down ? 3 : 9));
    const out = Math.max(C.s0 - s, s - C.s1, 0),
      u = sat(away / len);
    const inS = ss(C.s0 - 60, C.s0 - 8, s) * (1 - ss(C.s1 + 10, C.s1 + 110, s));
    k = inS * (1 - ss(0.8, 1.0, u)) * (1 - guard);
    if (k > 0) {
      const spread = 1 + (away * (down ? G.flare * (west ? 1.4 : 1) : G.open)) / 100;
      //
      const butt = free > 0 ? N1.fbm(lat / 55 + (west ? 0 : 40), 2.3, 3) * 2.2 * (6 + away * 0.15) * free : 0;
      const sc = C.riverS + (s - C.riverS) / spread + butt * (west ? -1 : 1);
      //
      const inner = ss(C.span[0] + 1.5, C.span[0] + 4, s) * (1 - ss(C.span[1] - 2, C.span[1] + 2, s));
      const jog =
        inner > 0
          ? inner * ss(2, 14, al) * (2.2 * N2.n2(lat / 11, s < C.riverS ? 4.4 : 8.8) + 1.2 * N3.n2(lat / 4, s / 9))
          : 0;
      //
      let wallJ = ss(hold - 4, hold + 6, al) * (1 - ss(25, 60, Math.abs(s - C.riverS)));
      if (wallJ > 0) {
        const J = blocks(x, z, 11, 31);
        wallJ *= 5 * (J.h * ss(0, 0.12, J.edge) - J.cut * 1.5) * (west ? -1 : 1);
      }
      let py = mix(look(PY, s + jog + wallJ), look(PS, sc + jog + wallJ), 0.6 * ss(hold, hold + 16, al));
      //
      if (out > 0)
        py = west
          ? Math.min(py, g0)
          : Math.max(look(PY, C.s1 + 5) - out * 0.1, Math.min(g0, look(PY, C.s1 + 5) + out * 0.3));
      //
      const floor = Math.min(py, Math.max(g0, (RUNS.length ? rt(RY0, z) : wy) + 2));
      //
      const fall = down
        ? west
          ? 0.6 * ss(0, 0.35, u) + 0.4 * (1 - Math.pow(1 - u, 1.5))
          : 1 - Math.pow(1 - u, 1.25)
        : Math.pow(u, 1.4);
      //
      const rocky = west ? 1 : mix(1, 0.5, ss(C.span[1] + 5, C.span[1] + 60, s));
      let y = mix(py, floor, fall);
      const rel = free * (1 - u * (west ? 0.3 : 0.6)) * ss(0, 20, y - floor + 6);
      if (rel > 0) {
        const rb = ridged(x / 80 + 3, z / 65),
          n1 = N1.fbm(x / 80, z / 80, 3) * 1.8,
          n2 = N2.fbm(x / 22, z / 22, 3) * 1.8;
        y += rel * ((rb - 0.42) * 12 + n1 * 5 + n2 * 1.2) * (0.5 + 0.5 * rocky);
        const B = blocks(x, z, 17, 5),
          bh = B.h,
          bc = B.cut,
          be = ss(0, 0.22, B.edge);
        y += rel * rocky * (bh * 4 * be - bc * 6);
        if (fine) {
          const b2 = blocks(x + 31, z - 17, 7, 8);
          y += rel * rocky * b2.h * 1.0 * ss(0, 0.3, b2.edge);
        }
        y = ledges(y, x, z, 16, 0.7 * rel * G.rock * rocky);
        I.cut = bc * rel * rocky;
        //
        y = mix(y, smin(y, Math.min(railY(s) - 3 - 0.2 * away, py + 3), 6), 1 - ss(20, 80, out));
      }
      sh = y;
      if (z > 12 && x < -10) sh = Math.min(sh, -30 + 200 * ss(-40, -12, x) ** 2 + (1 - ss(12, 20, z)) * 60);
      {
        //
        const add = smax(g0, sh, 6 * (1 - near) + 0.01);
        g = mix(g0, mix(add, sh, near * (1 - ss(0, 12, out))), k);
      }
    }
    //
    if (s > C.s1 - 4 && s < OLD.CROSSING.s1 + 20) {
      const ry = railY(s) - 0.6,
        e2 = Math.max(0, al - 4);
      const fill = ry - e2 * 0.75 - 0.004 * e2 * e2,
        cut = ry + e2 * 0.8 + 0.004 * e2 * e2;
      const kk = ss(C.s1 - 4, C.s1 + 3, s) * (1 - ss(OLD.CROSSING.s1, OLD.CROSSING.s1 + 20, s)) * (1 - ss(80, 160, al));
      const r = e2 <= 0 ? ry : smax(smin(g, cut, 5), fill, 5);
      g = mix(g, r, kk);
      k = Math.max(k, kk * ss(0.5, 4, Math.abs(r - g0)));
      I.lock = (1 - ss(5, 12, al)) * kk;
    }
    I.lock = Math.max(I.lock, near * inS * (1 - ss(0, 10, out)));
  }
  //
  const act = ss(RZ0 + 10, RZ0 + 40, z) * (1 - ss(RZ1 - 40, RZ1 - 10, z));
  const core = 1 - ss(q < 0 ? 440 : 260, q < 0 ? 560 : 380, Math.abs(q));
  if (e < 260 && (core > 0 || Math.abs(lift) > 0.01)) {
    const depth = 1.3 + 0.06 * rh;
    if (e < 0) {
      let bedY = wy - 0.25 - depth * Math.sqrt(sat(-e / rh)) * (1 - 0.35 * core);
      if (RUNS.length) {
        const b = rt(RB, z),
          p = rt(RP, z);
        //
        bedY -= 1.4 * p * Math.sqrt(sat(-e / rh));
        if (b > 0) {
          const c = (d / rh - rt(RLn, z)) / 0.3,
            sill = wy - 0.8 - 0.5 * ss(0, 20, q) - 1.2 * Math.exp(-c * c) - 0.25 * N2.n2(x / 5, z / 5);
          bedY = mix(bedY, Math.max(bedY, Math.min(sill, wy - 0.5)), b * ss(0, 4, -e));
        }
      }
      g = mix(g, bedY, act);
      I.bed = act;
      I.lock = Math.max(I.lock, act);
    } else {
      //
      const al = Math.abs(L0),
        open = ss(10, q < 0 ? 55 : 45, al);
      //
      const pin =
        RUNS.length && S0 > C.span[1] - 10 && S0 < C.span[1] + 20 && al < 24
          ? ss(C.span[1] - 8, C.span[1] - 1.5, S0) *
            (1 - ss(C.span[1] + 10, C.span[1] + 18, S0)) *
            (1 - ss(14, 22, al)) *
            ss(0, 3, e)
          : 0;
      const bar =
        (0.8 + (q < 0 ? 14 : 16) * open * sat(0.5 + 1.3 * N3.n2(z / 40, side * 5.5))) *
        (RUNS.length ? 1 - 0.5 * rt(RB, z) * (1 - pin) : 1);
      const steep = mix(G.wall * 2.0, q < 0 ? 0.55 : 0.55, open);
      //
      //
      const e0 = RUNS.length ? Math.abs((x - rt(RX0, z)) * rt(RC0, z)) - rt(RH0, z) : e,
        wy0 = RUNS.length ? rt(RY0, z) : wy,
        kb = RUNS.length ? Math.max(ss(4, 30, Math.min(e, e0)), pin) : 0;
      const eb = mix(e, Math.max(e0, 0), kb),
        wb = mix(wy, wy0, kb),
        ob = Math.max(0, eb - bar);
      const cutK =
        core *
        (1 - near * 0.85) *
        mix(1, 1 - ss(q < 0 ? 12 : 40, q < 0 ? 45 : 90, h - oy), ss(6, 30, eb)) *
        (1 - guard) *
        (1 - ss(180, 260, e));
      let lim = wb + 0.3 + 0.1 * Math.min(eb, bar) + ob * steep + 0.004 * ob * ob;
      //
      if (cutK > 0 && lim - 40 < g + 3) {
        //
        const calm = RUNS.length ? (1 - ss(-30, -10, q)) * (1 - ss(260, 340, -q)) * (1 - ss(10, 40, e)) : 0;
        if (ob > 2 && open > 0) lim += N2.fbm(x / 30, z / 30, 3) * 1.8 * ss(2, 20, ob) * 6 * open * (1 - 0.7 * calm);
        if (ob > 0 && ob < 150) {
          const B = blocks(x, z, 12, 21);
          lim +=
            (B.h * 5 * ss(0, 0.12, B.edge) - B.cut * 6) *
            Math.max(open, 0.6 * ss(6, 16, al)) *
            ss(1, 8, ob) *
            (1 - 0.8 * calm);
          lim = ledges(lim, x, z, 11, 0.8 * ss(2, 10, ob) * ss(6, 16, al) * (1 - 0.7 * calm));
        }
        g = mix(g, smin(g, lim, 3), cutK);
      }
      g = Math.max(g, mix(g, wy + 0.3 + 0.1 * Math.min(e, 10) - Math.max(0, e - 10), act));
      I.bed =
        e > bar + 9 || g - wy > 5
          ? 0
          : (1 - ss(bar, bar + 5, e + 2 * N2.n2(x / 10, z / 10))) *
            (1 - ss(2, 5, g - wy)) *
            Math.max(core, act * sat(Math.abs(lift)));
      I.lock = Math.max(I.lock, (1 - ss(2, 10, e)) * act);
      I.open =
        e > 90
          ? 0
          : (1 - ss(q < 0 ? 380 : 200, q < 0 ? 500 : 300, Math.abs(q))) *
            (1 - ss(q > 0 ? 18 : 30, q > 0 ? 45 : 60, e + 14 * N1.n2(x / 30, z / 30)));
    }
  }
  //
  if (RUNS.length && Math.abs(L0) < 40 && S0 > C.span[0] - 30 && S0 < C.span[1] + 22)
    for (const T of SEAT) {
      const ds = Math.max(T.a - S0, S0 - T.b, 0),
        dl = Math.max(0, Math.abs(L0) - T.w);
      if (ds > 30 || dl > 25) continue;
      const out = Math.hypot(ds, dl),
        inward = S0 > T.a && S0 < T.b ? 0 : (T.west ? S0 > T.b : S0 < T.a) ? 1 : 0;
      const y =
        T.y - (inward ? 9 : 2.2) * ds - 2.5 * dl - (out > 0 ? 2 * Math.abs(N2.n2(x / 6, z / 6)) * ss(0, 4, out) : 0);
      if (y > g) {
        g = y;
        I.bed = 0;
        I.lock = Math.max(I.lock, 1 - ss(0, 6, out));
      }
    }
  I.k = Math.max(k * ss(0.3, 4, Math.abs(g - g0)), 0);
  if (I.k > 0 || (core > 0 && Math.abs(g - g0) > 1)) {
    I.k = Math.max(I.k, core * ss(1, 6, Math.abs(g - g0)));
    //
    const under = 1 - ss(8, 26, Math.abs(lat) + 10 * N1.n2(x / 25, z / 25)) + (s < C.riverS && lat > 0 ? 0.6 : 0);
    const wallK = 1 - ss(10, 45, e + 15 * N2.n2(x / 40, z / 40));
    const patch = sat(0.5 + 1.8 * N3.fbm(x / 35, z / 35, 3));
    const east = ss(C.span[1] + 5, C.span[1] + 60, s);
    I.rock =
      sat(Math.max(under * (0.8 - 0.3 * east), wallK * (0.4 + 0.6 * patch), (patch * 0.9 - 0.3) * (1 - 0.5 * east))) *
      G.rock *
      (1 - ss(C.s1 - 10, C.s1 + 15, s));
    I.scree = sat(0.2 + 1.2 * N1.n2(x / 18 + 7, z / 18) + I.cut) * (1 - I.rock * 0.6);
  }
  return g;
}

export function shapeCross(gi, H, F, n, half) {
  if (!X || gi > 1) return;
  const H0 = H.slice();
  const cell = (2 * half) / n,
    Xc = (i) => -half + (i + 0.5) * cell,
    N = n * n;
  const K = (F.xk = F32(N)),
    R = (F.xrock = F32(N)),
    Sc = (F.xscree = F32(N)),
    O = (F.xopen = F32(N));
  const j0 = Math.max(0, Math.floor((RZ0 + half) / cell)),
    j1 = Math.min(n, Math.ceil((RZ1 + half) / cell));
  for (let j = j0; j < j1; j++) {
    const z = Xc(j),
      ax = rt(RA, z),
      w = rt(RW, z) + 720;
    const i0 = Math.max(0, Math.floor((Math.min(ax - w, -300) + half) / cell)),
      i1 = Math.min(n, Math.ceil((Math.max(ax + w, 560) + half) / cell));
    for (let i = i0; i < i1; i++) {
      const k = j * n + i,
        h = H[k],
        g = crossAt(Xc(i), z, h, gi === 0),
        I = cinfo;
      H[k] = g;
      if (I.k > 0) {
        K[k] = I.k;
        R[k] = I.rock;
        Sc[k] = I.scree;
        F.w[k] = Math.max(F.w[k], I.k);
        F.floor[k] *= 1 - I.k;
        F.wall[k] = Math.max(F.wall[k], I.k * 0.6);
        F.rock[k] = mix(F.rock[k], I.rock, I.k);
        F.bed[k] *= 1 - I.k;
      }
      if (I.bed > 0) F.bed[k] = Math.max(F.bed[k], I.bed);
      if (I.lock > 0) F.lock[k] = Math.max(F.lock[k], I.lock);
      O[k] = I.open;
    }
  }
  shapeLand(gi, H, H0, F, n, half);
}

//
export function coverCross(gi, H, F, I, n, half) {
  if (!F.xk) return;
  const cell = (2 * half) / n,
    st = Math.max(1, Math.round(3 / cell));
  for (let j = st; j < n - st; j++)
    for (let i = st; i < n - st; i++) {
      const k = j * n + i,
        w = F.xk[k],
        o = F.xopen[k];
      if (w <= 0 && o <= 0) continue;
      if (w > 0) {
        const sl = Math.hypot(H[k + st] - H[k - st], H[k + st * n] - H[k - st * n]) / (2 * st * cell);
        const r = sat(Math.max(F.xrock[k] * ss(0.2, 0.7, sl + 0.3 * F.xrock[k]), ss(1.05, 1.6, sl)));
        const sc = F.xscree[k] * (1 - r) * 0.6 * (1 - F.bed[k]);
        I.vrock[k] = mix(I.vrock[k], r * (1 - F.bed[k]), w);
        I.vscree[k] = mix(I.vscree[k], sc, w);
        const x = -half + (i + 0.5) * cell,
          z = -half + (j + 0.5) * cell;
        //
        const clump = ss(-0.4, 0.05, N2.n2(x / 24 + 3, z / 24) + 0.5 * N1.n2(x / 60, z / 60 + 8));
        const [ax, az] = frame(x, z),
          inX = ss(C.s0 - 20, C.s0, ax) * (1 - ss(C.s1, C.s1 + 60, ax));
        const clear = 1 - inX * (1 - ss(HOLD - 5, HOLD + 6, Math.abs(az)));
        const f = G.wood * 1.6 * clump * clear * (1 - sat(r * 1.3 + sc)) * (1 - F.bed[k]);
        I.vfor[k] = mix(I.vfor[k], Math.min(1, Math.max(f, I.vfor[k] * (1 - sat(r + sc)) * clear)), w);
        I.vstat[k] = mix(I.vstat[k], Math.min(I.vstat[k], 0.8), w);
        I.vlarch[k] *= 1 - 0.7 * w;
        I.vgrav[k] = Math.max(I.vgrav[k] * (1 - w), F.bed[k]);
      }
      if (o > 0) I.vfor[k] *= 1 - 0.95 * o;
    }
  coverLand(gi, H, F, I, n, half);
}

//
export function crossBoulders(H, n, half, cell, boulders) {
  const Rn = rand(5151),
    Xc = (i) => -half + (i + 0.5) * cell;
  const put = (z, f, r, up) => {
    const hw = rt(RH, z),
      x = rt(RX, z) + (f * hw) / rt(RC, z),
      y = rt(RY, X.warp(z, f * hw)) + up,
      an = Rn() * 3;
    if (Math.abs(x) > half - 8 || Math.abs(z) > half - 8) return;
    boulders.push({ pos: [x, y - r * 0.7, z], r });
    const i0 = Math.floor((x + half) / cell),
      j0 = Math.floor((z + half) / cell),
      E = Math.ceil((r * 1.5) / cell),
      ca = Math.cos(an),
      sa = Math.sin(an);
    for (let j = Math.max(0, j0 - E); j <= Math.min(n - 1, j0 + E); j++)
      for (let i = Math.max(0, i0 - E); i <= Math.min(n - 1, i0 + E); i++) {
        const a = Xc(i) - x,
          b = Xc(j) - z,
          u = (a * ca + b * sa) / (r * 1.35),
          v = (b * ca - a * sa) / (r * 0.9);
        const qq = Math.max(Math.abs(u), Math.abs(v) * 0.95, (Math.abs(u) + Math.abs(v)) * 0.75),
          top = y - 0.3 * r * (u + 0.4) - Math.max(0, qq - 0.65) * r * 2.6,
          k = j * n + i;
        if (top > H[k]) H[k] = top;
      }
  };
  const [za, zb] = C.rapids;
  if (C.blocks) return; //
  if (RUNS.length) {
    //
    const at = (r, dz, f, rad, up) => {
      const z0 = r.z + dz,
        hw = rt(RH, z0);
      put(z0 - (X.warp(z0, f * hw) - z0), f, rad, up);
    };
    for (const r of RUNS) {
      if (r.z < -235 || r.z > 225) continue;
      const hw = rt(RH, r.z),
        m = 1 / hw,
        opp = r.lane > 0 ? -1 : 1,
        big = clamp(hw / 10, 0.8, 1.2);
      //
      const g1 = 3.6 * big + 1.2 * Rn(),
        f1 = r.lane + opp * (4 + g1) * m;
      at(r, 1, f1, g1, 1.8 + 1.0 * Rn());
      at(r, 3 + 3 * Rn(), f1 + opp * (g1 + 1.8) * m, 2.2 + 1.0 * Rn(), 1.2 + 0.8 * Rn());
      at(r, -3, f1 + opp * (g1 + 1.2) * m, 1.6 + 0.8 * Rn(), 0.8 + 0.5 * Rn());
      if (r.len > 20)
        at(r, r.len * 0.45, clamp(f1 + opp * (1 + 3 * Rn()) * m, -0.9, 0.9), 2.0 + 1.0 * Rn(), 0.8 + 0.6 * Rn());
      //
      if (r.i % 3 !== 1) {
        const g2 = 2.6 * big + 1.0 * Rn();
        at(r, 3 + 4 * Rn(), -opp * Math.max(0.55, 1 - 1.5 * m), g2, 1.4 + 0.8 * Rn());
      }
      //
      if (r.len > 20) {
        const f3 = clamp(r.lane - opp * (0.25 + 0.2 * Rn()), -0.75, 0.75),
          d3 = r.len * (0.65 + 0.15 * Rn()),
          g3 = 2.6 * big + 1.0 * Rn();
        at(r, d3, f3, g3, 1.2 + 0.8 * Rn());
        at(r, d3 + g3 + 1.2, f3 - opp * 2.5 * m, 1.7 + 0.7 * Rn(), 0.8 + 0.5 * Rn());
      }
      //
      const pl = r.end - r.z - r.len;
      if (pl > 20 && r.i % 2 === 1) {
        const sd = r.shift > 0 ? -1 : 1,
          dz = r.len + pl * (0.35 + 0.3 * Rn()),
          g4 = 4 + 1.5 * Rn();
        put(r.z + dz, sd * 0.95, g4, 2.2 + 1.0 * Rn());
        put(r.z + dz + g4 + 2, sd * 0.85, 2.0 + 0.8 * Rn(), 1.0 + 0.5 * Rn());
      }
    }
    return;
  }
  for (let z = Math.max(za - 20, -245); z < Math.min(zb, 240); z += 9 + Rn() * 12) {
    if (X.FALLS.some((f) => z > f.lip[2] - 12 && z < f.foot[2] + 10)) continue;
    const side = Rn() < 0.5 ? -1 : 1,
      cnt = 2 + ((Rn() * 3) | 0),
      f0 = side * (0.15 + 0.6 * Rn());
    for (let c = 0; c < cnt; c++)
      put(
        z + c * 1.5 + Rn() * 3,
        clamp(f0 + (Rn() - 0.5) * 0.7, -1.05, 1.05),
        c ? 1.1 + Rn() * 1.1 : 2.2 + Rn() * 1.4,
        c ? 0.5 + 0.8 * Rn() : 1.0 + 1.0 * Rn(),
      );
    if (Rn() < 0.7) put(z + 5 + Rn() * 5, -side * (0.3 + 0.7 * Rn()), 1.0 + 1.3 * Rn(), 0.4 + 0.7 * Rn());
  }
  //
  for (const [z, f, r] of [
    [-150, -0.35, 4.2],
    [-112, 0.4, 4.5],
    [-96, 0.15, 2.6],
    [-70, -0.2, 4.0],
    [-48, 0.45, 3.4],
    [-8, -0.45, 3.0],
    [22, 0.3, 3.6],
  ]) {
    put(z, f, r, 1.2 + r * 0.35);
    put(z + r, f + 0.25, r * 0.55, 1.0);
  }
  for (const f of X.FALLS)
    for (let c = 0; c < 5; c++) put(f.foot[2] + 14 + Rn() * 14, (Rn() - 0.5) * 2, 1.4 + 1.4 * Rn(), 0.6 + Rn());
}
