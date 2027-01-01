//
//
import * as L from '../../layout.js';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

export function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x8da6b343) ^ Math.imul(b | 0, 0xd8163841) ^ Math.imul(c | 0, 0xcb1ab31f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function vn(x, y, seed = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  const p = hash(i, j, seed),
    q = hash(i + 1, j, seed),
    r = hash(i, j + 1, seed),
    s = hash(i + 1, j + 1, seed);
  return (p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b) * 2 - 1;
}
export const fbm = (x, y, seed = 0, o = 3) => {
  let s = 0,
    a = 0.6;
  for (let i = 0; i < o; i++) {
    s += a * vn(x, y, seed + i);
    a *= 0.5;
    const t = 1.7 * x - 1.1 * y + 3.1;
    y = 1.1 * x + 1.7 * y - 1.7;
    x = t;
  }
  return s;
};

//
const S0 = -1500,
  S1 = 60,
  TN = S1 - S0 + 1;
const TX = new Float64Array(TN),
  TY = new Float64Array(TN),
  TZ = new Float64Array(TN),
  DX = new Float64Array(TN),
  DZ = new Float64Array(TN);
for (let i = 0; i < TN; i++) {
  const s = S0 + i,
    p = L.trackPos(s),
    a = L.trackPos(s - 6),
    b = L.trackPos(s + 6),
    l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  TX[i] = p[0];
  TY[i] = p[1];
  TZ[i] = p[2];
  DX[i] = (b[0] - a[0]) / l;
  DZ[i] = (b[2] - a[2]) / l;
}
const F = { s: 0, lat: 0, rail: 0 };
/*                                                           */
export function frame(x, z) {
  let bi = 0,
    bd = 1e18;
  for (let i = 0; i < TN; i += 16) {
    const d = (x - TX[i]) ** 2 + (z - TZ[i]) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  let s = S0 + bi;
  for (let it = 0; it < 8; it++) {
    const i = Math.min(TN - 1, Math.max(0, Math.round(s - S0)));
    const st = (x - TX[i]) * DX[i] + (z - TZ[i]) * DZ[i];
    s = S0 + i + st;
    if (Math.abs(st) < 0.5) break;
  }
  const f = Math.min(TN - 1.001, Math.max(0, s - S0)),
    i = f | 0,
    u = f - i;
  const px = TX[i] + (TX[i + 1] - TX[i]) * u,
    pz = TZ[i] + (TZ[i + 1] - TZ[i]) * u;
  F.s = s;
  F.lat = -(x - px) * DZ[i] + (z - pz) * DX[i];
  F.rail = TY[i] + (TY[i + 1] - TY[i]) * u;
  return F;
}
export const railAt = (s) => {
  const f = Math.min(TN - 1.001, Math.max(0, s - S0)),
    i = f | 0;
  return TY[i] + (TY[i + 1] - TY[i]) * (f - i);
};

//
const tab = (K, smooth) => {
  const T = new Float32Array(TN);
  for (let i = 0; i < TN; i++) {
    const s = S0 + i;
    let v = K[K.length - 1][1];
    if (s <= K[0][0]) v = K[0][1];
    else
      for (let j = 1; j < K.length; j++)
        if (s <= K[j][0]) {
          const a = K[j - 1],
            b = K[j],
            u = (s - a[0]) / (b[0] - a[0]);
          v = a[1] + (b[1] - a[1]) * (smooth ? u * u * (3 - 2 * u) : u);
          break;
        }
    T[i] = v;
  }
  return (s) => {
    const f = s - S0;
    if (f <= 0) return T[0];
    if (f >= TN - 1) return T[TN - 1];
    const i = f | 0;
    return T[i] + (T[i + 1] - T[i]) * (f - i);
  };
};
const lin = (K) => tab(K, false),
  smo = (K) => tab(K, true);

//
export const PLAN = {
  s0: -340,
  s1: -80, //
  bed: -0.6, //
  //
  shed: { s0: -252, s1: -210, halfWidth: 3.3, height: 6.6 },
  chute: { s: -230, width: 18 },
  //
  yard: { s0: -178, s1: -132, depth: 20 },
  tank: { s: -160, lat: -8.5 },
  hut: { s: -143, lat: -11 },
  //
  crib: [],
  //
  hero: { s0: -270, s1: -84 },
  //
  //
  band: { up: 22, down: 34 },
};

//
const footK = lin([
  [-1500, 80],
  [-900, 60],
  [-700, 36],
  [-560, 20],
  [-420, 16],
  [-340, 13],
  [-290, 10],
  [-256, 6.5],
  [-208, 6.5],
  [-204, 6],
  [-186, 6],
  [-179, 12],
  [-172, 20],
  [-140, 20],
  [-131, 10],
  [-120, 9],
  [-112, 14],
  [-100, 24],
]);
export const footAt = (s) => footK(s) + 0.4 * vn(s / 7, 3.3, 11);

//
const lipK = lin([
  [-1500, 12],
  [-700, 12],
  [-500, 9],
  [-380, 8],
  [-300, 7],
  [-256, 5.5],
  [-210, 5.5],
  [-206, 4.4],
  [-196, 6.2],
  [-188, 5.6],
  [-183, 3.9],
  [-174, 4.2],
  [-168, 6.4],
  [-158, 5.8],
  [-153, 4.0],
  [-141, 4.3],
  [-136, 5.8],
  [-127, 5.2],
  [-123, 4.0],
  [-112, 4.6],
  [-102, 5.4],
  [-97, 6.5],
  [-92, 12],
  [-86, 40],
]);
export const lipAt = (s) => lipK(s) + 0.45 * vn(s / 5, 8.1, 12);

//
export const CREST = [
  [-1500, 8],
  [-700, 10],
  [-500, 9],
  [-400, 10],
  [-320, 11],
  [-280, 13],
  [-262, 13],
  [-250, 10],
  [-230, 9],
  [-214, 11],
  [-207, 16],
  [-198, 17],
  [-190, 14],
  [-182, 10],
  [-172, 8],
  [-150, 7.5],
  [-138, 8],
  [-130, 9],
  [-122, 8],
  [-114, 4],
  [-108, 0],
];
const crestK = lin(CREST);
/*                                                     */
export const cutAt = (s) => Math.max(0, crestK(s) * (1 + 0.14 * vn(s / 19, 1.7, 21)));
export const MASSES = [
  { name: 'west hillside', s0: -600, s1: -340, top: 10 },
  { name: 'west nose', s0: -330, s1: -258, top: 12 },
  { name: 'great nose', s0: -208, s1: -180, top: 16 },
  { name: 'yard cut', s0: -176, s1: -136, top: 7 },
  { name: 'east cut', s0: -134, s1: -112, top: 8 },
];
//
export const CLEFTS = [[-230, 14, 0.55, -0.15]];

export const info = { w: 0, rock: 0, scree: 0, bed: 0, wall: 0, drop: 0, chute: 0, yard: 0 };

//
const hillK = smo([
  [-1500, 70],
  [-1000, 70],
  [-700, 60],
  [-500, 50],
  [-400, 44],
  [-320, 36],
  [-260, 32],
  [-210, 30],
  [-170, 25],
  [-140, 20],
  [-115, 14],
  [-95, 0],
]);
const hillD = smo([
  [-1500, 340],
  [-700, 260],
  [-400, 190],
  [-260, 140],
  [-180, 120],
  [-110, 110],
]);

//
function wallH(s, d) {
  const foot = footAt(s),
    e = d - foot;
  if (e < -1) return -50;
  const cut = cutAt(s);
  //
  const fac = (2.2 * vn(s / 17, 0.5, 61) + 0.8 * vn(s / 6, 1.5, 62) + 1.5) * ss(4, 12, cut);
  const q = e - 0.5 - fac - 0.5 * vn(s / 11, 5.5, 27);
  const lean = 3.0 + 0.7 * vn(s / 30, 4.2, 67);
  const run = cut / lean;
  let h = q * lean - 0.5;
  const h0 = hillK(s),
    hk = ss(0, 30, h0);
  const hill = h0 + 8 * vn(s / 80, 3.3, 24) * hk;
  const hd = hillD(s);
  if (q > run) {
    const t = q - run,
      span = Math.max(40, hd - foot - run);
    const rise = Math.max(3, hill - cut);
    const u = t / span;
    const prof = u < 1 ? u * (1.5 - 0.5 * u) : 1 - (u - 1) * (u - 1) * 0.7;
    h = cut - 0.5 + rise * Math.max(-1.5, prof) + 1.2 * (1 - Math.exp(-t / 4));
    h += (6 * fbm(s / 60, d / 60, 70) + 1.5 * vn(s / 16, d / 16, 71)) * ss(3, 35, t) * hk;
    //
    const g = vn(s / 50 + d / 160, d / 200, 73);
    h += 7 * g * ss(8, 50, t) * hk;
  }
  let ch = 0;
  for (let i = 0; i < CLEFTS.length; i++) {
    const [c, w, sl, ln] = CLEFTS[i];
    const cc = c + e * ln + 2 * vn(d / 15, c, 25);
    const ww = w * (1 + Math.min(e, 80) / 70);
    const r = Math.abs(s - cc);
    if (r > ww * 1.5) continue;
    const k = (1 - ss(ww * 0.4, ww * 1.5, r)) * (1 - ss(80, 150, e));
    const floorH = 7.5 + Math.max(0, e) * sl + Math.max(0, r - ww * 0.4) * 1.2;
    h = mix(h, Math.max(Math.min(h, floorH), Math.min(floorH, e * 2.5)), k);
    ch = k;
  }
  info.chute = ch;
  info.rock = cut > 2 ? (1 - ss(run + 0.5, run + 3.5, q)) * (1 - 0.8 * ch) : 0;
  return h;
}

//
//
const fallK = smo([
  [-700, 28],
  [-400, 30],
  [-300, 30],
  [-240, 26],
  [-205, 20],
  [-170, 16],
  [-135, 13],
  [-100, 10],
]);
//
export const GULLIES = [
  [-184, 5, 7],
  [-154, 3.5, 5],
  [-124, 6, 6],
  [-262, 8, 10],
];
const gullyAt = (s) => {
  let g = 0;
  for (let i = 0; i < GULLIES.length; i++) {
    const G = GULLIES[i],
      r = Math.abs(s - G[0]) / G[1];
    if (r < 1.6) g = Math.max(g, ((1 - ss(0.3, 1.6, r)) * G[2]) / 7);
  }
  return Math.min(1, g);
};
/*                                                                     */
export const cliffAt = (s) => fallK(s) * (0.7 + 0.6 * clamp(0.5 + 0.8 * vn(s / 31, 4.4, 33))) * (1 - 0.55 * gullyAt(s));
function dropH(s, o) {
  const wob = 3 * vn(s / 25, o / 25, 31) + 0.8 * vn(s / 7, o / 7, 32);
  const gu = gullyAt(s + 0.2 * o);
  const facet = 3.5 * vn((s + 0.3 * o) / 23, 2.5, 34) + 1.5 * vn(s / 9, 6.5, 35) + 2;
  const q = Math.max(0, o + (wob + facet - 1.5) * ss(0, 8, o) + 2.5 * gu * ss(-1, 3, o));
  const west = 1 - ss(-250, -160, s);
  const first = cliffAt(s),
    slope1 = (3.2 + 0.8 * west + 0.8 * vn(s / 20, 7.7, 36)) * (1 - 0.6 * gu);
  const r1 = first / slope1;
  let y = -q * slope1;
  if (q > r1) {
    const t = q - r1;
    //
    const k0 = 1.1 + 0.5 * west;
    y = -first - t * k0 + 0.0018 * t * t;
    y += 6 * fbm(s / 45, o / 45, 39) * ss(4, 30, t);
  }
  const fan = 1 - ss(8, 30, Math.abs(s - PLAN.chute.s));
  if (fan > 0) y = mix(y, Math.max(y, -3 - o * 1.3), fan * 0.5);
  info.scree = Math.max(
    fan * 0.6,
    gu * 0.6 * (1 - ss(20, 40, o)),
    0.6 * ss(r1 - 1, r1 + 2, q) * (1 - ss(r1 + 5, r1 + 14, q)),
  );
  info.rock = (1 - ss(r1, r1 + 3, q)) * (1 - 0.7 * fan) * (1 - 0.8 * gu);
  return y;
}

//
export const SPURS = [
  [-503, 416, -537, 205, -20, -90, 80],
  [-846, 67, -692, 350, 60, -65, 110],
  [-863, 791, -1033, 294, 120, -45, 150],
  [-1536, 41, -1231, 756, 210, 7, 200],
];
function spurH(x, z) {
  let h = -1e9;
  for (let i = 0; i < SPURS.length; i++) {
    const [x0, z0, x1, z1, a, b, w] = SPURS[i],
      ex = x1 - x0,
      ez = z1 - z0,
      l2 = ex * ex + ez * ez;
    const u = clamp(((x - x0) * ex + (z - z0) * ez) / l2);
    const px = x0 + ex * u,
      pz = z0 + ez * u,
      r = Math.hypot(x - px, z - pz) + 12 * vn(x / 60, z / 60, 90 + i);
    if (r > w * 2.2) continue;
    const c = mix(a, b, u) + 10 * vn(u * 5, i * 3.1, 95);
    h = Math.max(h, c - Math.max(0, r) * 0.6 - 0.001 * r * r + 14 * fbm(x / 90, z / 90, 96));
  }
  return h;
}

/*                                                   */
export function keepOut(x, z) {
  const dx = Math.max(-80 - x, x + 44, 0),
    dz = Math.max(20 - z, 0);
  return ss(1, 8, Math.hypot(dx, dz));
}

export const BOX = [-1900, -700, -60, 1700];

//
const axisZ = (x) => 330 + (-300 - x) * 0.28 + 60 * Math.sin(x / 260);

//
export const HORN = [-6572, 2175, -1628];
const SKY = [
  [-225, 5],
  [-215, 8.5],
  [-205, 9.8],
  [-190, 8.8],
  [-185, 13],
  [-175, 13.5],
  [-170, 16.5],
  [-165, 18],
  [-160, 16.2],
  [-155, 13.5],
  [-150, 13.5],
  [-145, 12],
  [-140, 10],
  [-130, 8],
];
const skyAt = (a) => {
  if (a <= SKY[0][0]) return SKY[0][1];
  for (let i = 1; i < SKY.length; i++)
    if (a <= SKY[i][0]) {
      const p = SKY[i - 1],
        q = SKY[i];
      return p[1] + ((q[1] - p[1]) * (a - p[0])) / (q[0] - p[0]);
    }
  return SKY[SKY.length - 1][1];
};
//
const EYES = [
  [-101, 16, 7, 6.5, -195, -152],
  [-93, 16, 7, 6.5, -195, -152],
  [-88, 12.6, 0.9, 7.5, -195, -135],
  [-77, 11.8, 0.7, 7.5, -195, -132],
  [-64, 10.8, 0.5, 7.5, -190, -130],
].map(([s, l, u, c, a0, a1]) => [...L.trackAt(s, l, u), c, a0, a1]);
/*                                                                                                              */
export function skyCeil(x, z) {
  let cap = 1e9;
  for (let i = 0; i < EYES.length; i++) {
    const c = EYES[i],
      px = x - c[0],
      pz = z - c[2];
    if (px > -8) continue;
    let a = Math.atan2(pz, px) * 57.2958;
    if (a > 0) a -= 360;
    if (a > -120 || a < -225) continue;
    const r = Math.hypot(px, pz);
    //
    const el =
      Math.max(7, Math.min(11.5, skyAt(a) - c[3])) + Math.max(0, c[4] - a, a - c[5]) * 0.7 + 8 * (1 - ss(45, 120, r));
    const y = c[1] + r * Math.tan(el / 57.2958);
    if (y < cap) cap = y;
  }
  return cap;
}

/*                                                                    */
export function shelfAt(x, z, h0) {
  info.w = info.rock = info.scree = info.bed = info.wall = info.drop = info.chute = info.yard = 0;
  if (x < BOX[0] || x > BOX[2] || z < BOX[1] || z > BOX[3]) return h0;
  if (z < -450 && x > -450) return h0;
  const { s, lat, rail } = frame(x, z);
  if (s > -70) return h0;
  const bed = PLAN.bed;
  const edge = ss(0, 250, Math.min(x - BOX[0], z - BOX[1], BOX[3] - z));
  if (lat < 0) {
    if (s > -96 || lat < -640) return h0;
    const foot = footAt(s),
      d = -lat;
    let w = wallH(s, d);
    let rk = info.rock;
    if (w > -15) w += (fbm(x / 22, z / 22, 41) * 1.2 + vn(x / 6, z / 6, 45) * 0.3) * ss(2, 10, w);
    //
    const lim = -110 - 0.15 * Math.max(0, d - 15) + 8 * vn(d / 40, 2.2, 46);
    const cap = 4 + (lim - s) * mix(1.0, 0.6, ss(12, 50, d)) + 3 * fbm(s / 25, d / 25, 48);
    w = smin(w, cap, 6);
    w = Math.min(w, (-100 - s) * 2);
    w = smin(w, (600 - d) * 0.5 - 20, 10);
    w -= (1 - edge) * 250 + 250 * ss(-330, -440, z) * ss(-560, -460, x);
    if (w > -5) {
      const hc = skyCeil(x, z) - rail - 12 - 6 * ss(-300, -500, s);
      if (hc < w + 8) {
        const w2 = smin(
          w,
          Math.max(
            hc,
            Math.min(w, Math.min(cutAt(s), mix(17, 9, ss(-260, -340, s))) + 1 + Math.max(0, d - foot - 8) * 0.06),
          ),
          6,
        );
        if (w2 < w - 3) rk *= 1 - ss(3, 8, w - w2) * 0.7;
        w = w2;
      }
    }
    const nearK = (1 - ss(foot + 2, foot + 10, d)) * ss(-360, -300, s) * (1 - ss(-118, -106, s)) * ss(2.2, 3.0, d);
    const g = mix(h0, rail + bed, nearK);
    let h = w > -15 ? Math.max(g, smax(g, rail + w, 2)) : g;
    if (s < -600) {
      const sp = spurH(x, z) - (1 - edge) * 300 - 200 * ss(-700, -600, s);
      if (sp > h - 20) h = Math.max(h, smax(h, sp, 15));
    }
    const up = h - rail;
    info.wall = ss(1, 6, h - g);
    info.bed = nearK * (1 - ss(0.5, 3, up));
    info.yard = info.bed * ss(PLAN.yard.s0 - 4, PLAN.yard.s0 + 2, s) * (1 - ss(PLAN.yard.s1 - 2, PLAN.yard.s1 + 4, s));
    info.rock = info.wall * rk;
    info.scree = info.wall * info.chute;
    info.w = Math.max(ss(0.3, 4, Math.abs(h - h0)), info.bed);
    return h;
  }
  const ko = keepOut(x, z);
  const sE = -93 - 0.35 * Math.max(0, lat - 8) + 3 * vn(lat / 15, 4.1, 54);
  const k = (1 - ss(sE, sE + 8, s)) * ko;
  if (k <= 0) return h0;
  const lip = lipAt(s),
    o = lat - lip;
  const nearK = (1 - ss(-1, 1, o)) * ss(2.4, 3.2, lat) * k * ss(-620, -580, s) * (1 - ss(10, 16, lat));
  let g = mix(h0, rail + bed - 0.04 * Math.max(0, lat - 3), nearK);
  if (o > -1 || s < -620) {
    let y = dropH(s, Math.max(0, o) + 200 * (1 - ss(-760, -620, s))) + bed;
    if (o < 200) y += fbm(x / 16, z / 16, 51) * 2 * ss(1, 8, o);
    //
    const west = Math.max(0, -250 - x),
      az = Math.abs(z - axisZ(x));
    const floorY =
      -118 +
      west * 0.045 +
      Math.max(0, az - 80) * 0.35 * ss(0, 300, west) +
      6 * fbm(x / 120, z / 120, 52) +
      14 * ss(90, 300, o) * ss(-200, -320, s) +
      5 * fbm(x / 40, z / 40, 53) * ss(60, 120, o);
    let t = Math.max(rail + y, floorY);
    //
    t = Math.max(t, rail - 2 - Math.max(0, sE - s) * 1.3 - 60 * ss(40, 60, lat));
    t += (1 - k) * 70 + (1 - edge) * 150;
    g = mix(g, Math.min(g, smin(g, t, 5)), ss(0, 0.2, k));
    if (x < -330) {
      const clearK = Math.max(ss(15, 90, lat), 1 - ss(-700, -600, s));
      const sp = spurH(x, z) - 250 * ss(-450, -330, x) - (1 - edge) * 300 - 200 * (1 - clearK);
      if (sp > g - 20) {
        const g2 = smax(g, sp, 15);
        info.wall = ss(2, 15, g2 - g);
        info.rock *= 1 - info.wall;
        g = Math.max(g, g2);
      }
    }
  }
  info.drop = ss(1, 6, h0 - g);
  info.bed = nearK;
  info.rock = info.drop * info.rock * (1 - info.scree) * (1 - ss(30, 50, o));
  info.scree *= info.drop * (1 - ss(80, 160, o));
  info.w = Math.max(ss(0.3, 4, Math.abs(g - h0)), info.bed);
  return g;
}

//
const GROVES = [
  [-158, -42, 13],
  [-195, -72, 16],
  [-208, -28, 11],
  [-130, -36, 10],
  [-255, -95, 22],
  [-295, -45, 18],
  [-265, 40, 20],
  [-350, 60, 28],
  [-480, 110, 45],
  [-200, 35, 14],
  [-340, -160, 36],
  [-165, -115, 16],
  [-600, 150, 60],
];
/*                                                 */
export function groveAt(x, z, s, lat) {
  const n = vn(x / 14, z / 14, 85) * 0.35 + vn(x / 5, z / 5, 86) * 0.12;
  let g = 0.7 * ss(0.3, 0.6, vn(x / 45 + 7, z / 45, 83) + n * 0.6);
  if (s === undefined) {
    const f = frame(x, z);
    s = f.s;
    lat = f.lat;
  }
  for (let i = 0; i < GROVES.length; i++) {
    const G = GROVES[i],
      r = Math.hypot((s - G[0]) / 1.3, lat - G[1]) / G[2];
    if (r < 1.6) g = Math.max(g, 0.75 * (1 - ss(0.5, 1.1, r + n * 1.3)));
  }
  return g;
}
