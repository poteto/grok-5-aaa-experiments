//
//
//
//
import * as V from '../../../world/geo/vast.js';
import { clamp, sat, mix, sstep as ss } from '../range/rutil.js';

const X = V.CROSS,
  P = X.chasm,
  ON = !!(P && P.was && X.land),
  F = ON ? P.falls[1] : null;
export const kept = ON;

//
const FT = [
  'qnkgfefhgedggghhkkv.',
  '.plifeggigffgilkkkk.',
  '.qmjfdfefeeggijhklmt',
  '.qnkgfeffedffiihikkk',
  '..plgeffeffgfihiijll',
  '..plhffgfffffikiiikl',
  '..plheedggffhkkiihlm',
  '..pmifffgeeefhjijilt',
  '..pmjggfgfdefggijkl.',
  '..pmiegeeeffgihjkjs.',
  '..olhfefdffggiiiiq..',
  '..nkghggggegfijjqy..',
  '.rnkgfgihfehhhjqy...',
  '.qnjeeefeffhhksxzz..',
  '.lfeffeeeefhlpwyzz..',
  '..deefeedeglruxyy...',
  '..ffefegeimquwxxy...',
  '...geffehlosvwxx....',
  '...eeffejoruvww.....',
  '...de.ffkpstu.......',
  '....................',
  '....................',
];
const FX = 54,
  FZ = 14,
  FS = 4,
  FW = 20,
  FH = FT.length;
const FY = new Float32Array(FW * FH),
  FM = new Float32Array(FW * FH);
for (let j = 0; j < FH; j++)
  for (let i = 0; i < FW; i++) {
    const c = FT[j].charCodeAt(i) - 97;
    if (c >= 0 && c < 26) {
      FY[j * FW + i] = c / 1.5 - 113;
      FM[j * FW + i] = 1;
    }
  }
const fl = { y: 0, w: 0 };
/*                                                                  */
export function floorOf(x, z) {
  fl.w = 0;
  fl.y = 1e9;
  const fx = (x - FX) / FS,
    fz = (z - FZ) / FS;
  if (fx < 0 || fz < 0 || fx >= FW - 1 || fz >= FH - 1) return fl;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j;
  let s = 0,
    w = 0;
  for (let b = 0; b < 2; b++)
    for (let a = 0; a < 2; a++) {
      const k = (j + b) * FW + i + a;
      if (!FM[k]) continue;
      const q = (a ? u : 1 - u) * (b ? v : 1 - v);
      s += FY[k] * q;
      w += q;
    }
  if (w > 0.01) {
    fl.y = s / w;
    fl.w = w;
  }
  return fl;
}

//
const Z0 = -10,
  ZN = 760,
  RX = new Float32Array(ZN),
  RY = new Float32Array(ZN),
  RH = new Float32Array(ZN),
  OY = new Float32Array(ZN),
  OH = new Float32Array(ZN),
  CS = new Float32Array(ZN);
if (ON)
  for (let i = 0; i < ZN; i++) {
    const z = Z0 + i;
    RX[i] = V.riverX(z);
    RY[i] = V.riverY(z);
    RH[i] = V.riverHalf(z);
    OY[i] = X.land.riverY(z);
    OH[i] = X.land.riverHalf(z);
    CS[i] = 1 / Math.hypot(1, (V.axis(z + 40, 1) - V.axis(z - 40, 1)) / 80);
  }
const zt = (A, z) => {
  const f = clamp(z - Z0, 0, ZN - 1.01),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};
export const riverEnd = Z0 + ZN - 2;
const R = { d: 0, e: 0, rh: 0, zw: 0, wy: 0, oy: 0, oe: 0 };
/*                                                                                                            */
export function riverAt(x, z) {
  const rx = zt(RX, z),
    rh = zt(RH, z),
    d = (x - rx) * zt(CS, z),
    e = Math.abs(d) - rh;
  R.d = d;
  R.e = e;
  R.rh = rh;
  R.zw = e < 30 ? X.warp(z, clamp(d, -40, 40)) : z;
  R.wy = zt(RY, R.zw);
  R.oy = zt(OY, z);
  R.oe = Math.abs(d) - zt(OH, z);
  return R;
}

/*                                                                         */
export function bedAt(r) {
  const u = sat(-r.e / r.rh),
    sq = Math.sqrt(u),
    drop = F.y0 - F.y1,
    len = F.z1 - F.z0,
    q = r.zw - F.z0;
  let dep = 0.3 + (1.4 + 0.07 * r.rh) * sq;
  if (q > -30 && q < 0) {
    const c1 = (r.d / F.half - 0.25) / 0.3,
      c2 = (r.d / F.half + 0.55) / 0.14;
    dep = mix(dep, 0.35 + 0.35 * sq + 1.3 * Math.exp(-c1 * c1) + 0.7 * Math.exp(-c2 * c2), ss(-30, -6, q));
  }
  if (q >= 0 && q < len) {
    const t = q / len,
      fall = drop * t,
      rockDrop = (drop + 1) * ss(0.15, 0.6, t);
    dep = 0.4 + 0.9 * sq + Math.max(0, rockDrop - fall) + 1.5 * sq * ss(0.4, 1, t);
  }
  const b = r.zw - F.z1;
  if (b >= 0 && b < 60) dep += Math.min(6, drop * 0.2) * sq * (1 - ss(5, 20 + drop, b));
  for (const n of X.runs) {
    const m = r.zw - n.z;
    if (m > -8 && m < n.len + 10) {
      const k = ss(-8, 2, m) * (1 - ss(n.len - 2, n.len + 10, m)),
        c = (r.d / r.rh - n.lane) / 0.3;
      dep = mix(dep, Math.min(dep, 0.4 + 0.5 * sq + 1.1 * Math.exp(-c * c)), k);
    }
  }
  return r.wy - dep;
}

/*                                                                                          */
export function trench(h0, r, n) {
  const gap = r.oy - r.wy;
  if (gap < 0.05) return h0;
  if (r.e < 0) return Math.min(h0, bedAt(r));
  const o = r.e + 2 * n * ss(2, 10, r.e);
  const cut = r.wy + 0.5 + 0.25 * Math.max(0, o) + 1.1 * Math.max(0, o - 8);
  return Math.min(h0, cut);
}

//
//
const SEATS = [
  388.8004491131697, 596.32306542033, 27.069397993311043, 438.49298452977905, 375.74366206680315, 689.5630022665807,
  642.5937659289846, 216.4599872756016,
];
export function pinRelief(T) {
  if (!ON || T.length !== SEATS.length) return;
  for (let i = 0; i < T.length; i++) {
    T[i][0] = SEATS[i];
    T[i][1] = 122.5;
  }
}

/*                                                                                                           */
export function lowerWet(f, h, dz, side) {
  const drop = f.y0 - f.y1,
    t = sat((f.y0 - h) / drop),
    reach = (0.2 + 0.5 * t) * drop + 3;
  const along = dz < 0 ? ss(-8, -2, dz) : 1 - ss(drop * 0.5, drop * 1.3 + 8, dz);
  return 0.8 * along * (1 - ss(reach * 0.4, reach, side)) * (1 - ss(f.y0 - 6, f.y0 - 1, h));
}

//
const SLABS = [
  [70, 52, 9, 5, 20, 3.2],
  [80, 60, 6, 4, 35, 2.2],
  [64, 64, 5, 3.5, 10, 1.6],
  [72, 96, 8, 4.5, 60, 2.6],
  [0, 60, 6, 4, 70, 2.0],
  [-2, 86, 7, 4, 80, 2.4],
].map(([x, z, a, b, az, h]) => [x, z, a, b, Math.cos((az * Math.PI) / 180), Math.sin((az * Math.PI) / 180), h]);
/*                                                   */
export function slabAt(x, z, n) {
  let h = 0;
  for (const [cx, cz, a, b, c, s, t] of SLABS) {
    const dx = x - cx,
      dz = z - cz;
    if (dx * dx + dz * dz > 200) continue;
    const u = (dx * c + dz * s) / a,
      v = (dz * c - dx * s) / b;
    const r = Math.max(Math.abs(u) * 0.9 + Math.abs(v) * 0.35, Math.abs(v) * 0.9 + Math.abs(u) * 0.3) + 0.25 * n;
    if (r < 1.3) h = Math.max(h, t * (1 + 0.35 * u - 0.2 * v) * (1 - ss(0.85, 1.15, r)));
  }
  return h;
}
