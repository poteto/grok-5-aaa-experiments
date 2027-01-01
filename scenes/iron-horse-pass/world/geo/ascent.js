//
//
import * as L from '../../layout.js';
import { hash, keepOut } from './shelf.js';
import { seamDist, seamBand, westW } from './forge-seam.js';
import { clamp, ss, mix, vn, fbm, fbm2, frame, nearest, hook } from '../../parts/terrain/ascentland/fast.js';
export { westW };
export { clamp, ss, mix, hash, vn, fbm, frame, railAt, keepOut, HORN } from './shelf.js';

export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

//
export const PLAN = {
  s0: -340,
  s1: -80, //
  bed: -0.6, //
  clear: { halfWidth: 3.0, height: 7 }, //
  //
  buttress: { s0: -340, s1: -204, top: 44 },
  //
  //
  gallery: { s0: -262, s1: -212, halfWidth: 3.0, height: 6.6, roof: 8.2, back: 5.5, front: 4.2 },
  //
  chute: { s: -240, width: 16 },
  //
  viaduct: { s0: -204, s1: -102, spans: 6, deckHalf: 2.7, height: 44 },
  //
  crossing: { s: -153 },
  //
  landing: { s0: -102, s1: -80 },
  //
  yard: { s0: -100, s1: -86, lat0: -4, lat1: -11 },
  westYard: { s0: -211, s1: -205, lat0: -4, lat1: -8 },
  //
  outcrop: { s: -93, lat: -17, r: 7, top: 5 },
  //
  walls: [
    { s0: -214, s1: -204, lat: 3.6 },
    { s0: -102, s1: -94, lat: 3.8 },
  ],
  //
  hero: { s0: -330, s1: -82 },
};

//
const tab = (K, smooth = true) =>
  Object.assign(
    (x) => {
      if (x <= K[0][0]) return K[0][1];
      for (let i = 1; i < K.length; i++)
        if (x <= K[i][0]) {
          const a = K[i - 1],
            b = K[i];
          let u = (x - a[0]) / (b[0] - a[0]);
          if (smooth) u = u * u * (3 - 2 * u);
          return a[1] + (b[1] - a[1]) * u;
        }
      return K[K.length - 1][1];
    },
    { lo: Math.min(...K.map((k) => k[1])), hi: Math.max(...K.map((k) => k[1])) },
  );

//
//
//
const M0 = L.trackPos(PLAN.crossing.s);
//
export const EYE = [-74, 4, 30];
const D2R = Math.PI / 180;
/*                                                                */
export const polar = (az, r) => [EYE[0] + Math.cos(az * D2R) * r, EYE[2] + Math.sin(az * D2R) * r];
/*                                                                       */
export const elevY = (r, el) => EYE[1] + r * Math.tan(el * D2R);
const far = (az, r, el, w, ne, sw) => [...polar(az, r), elevY(r, el), w, ne, sw];
export const AXIS = [
  [M0[0] + 30, M0[2] + 200, -130, 40, 0, 0],
  [M0[0] + 22, M0[2] + 125, -114, 28, 20, 20],
  [M0[0] + 14, M0[2] + 72, -86, 20, 40, 40],
  [M0[0] + 7, M0[2] + 32, -58, 16, 50, 50],
  [M0[0], M0[2], -46, 16, 50, 50],
  [-156, 4, -34, 28, 40, 40],
  [-170, -36, -20, 45, 30, 30],
  far(-146, 190, -3.8, 60, 30, 12),
  far(-143, 280, -2.0, 80, 60, 12),
  far(-142, 400, 0.0, 100, 100, 15),
  far(-143, 560, 1.8, 130, 140, 20),
  far(-147, 780, 3.2, 170, 190, 15),
  far(-152, 1060, 4.4, 220, 240, 20),
  far(-157, 1420, 5.4, 280, 290, 40),
  far(-161, 1850, 6.2, 340, 330, 80),
  far(-163, 2500, 7.0, 400, 360, 200),
];
export const MOUTH = 4;
//
const AX = (() => {
  const out = [],
    K = AXIS,
    n = K.length,
    g = (i, c) => K[Math.max(0, Math.min(n - 1, i))][c];
  let u = 0,
    u0 = 0;
  for (let i = 0; i < n - 1; i++) {
    if (i === MOUTH) u0 = u;
    const seg = Math.hypot(K[i + 1][0] - K[i][0], K[i + 1][1] - K[i][1]),
      m = Math.max(4, Math.ceil(seg / 12));
    for (let j = 0; j < m; j++) {
      const t = j / m,
        r = [];
      for (let c = 0; c < 6; c++) {
        const p0 = g(i - 1, c),
          p1 = g(i, c),
          p2 = g(i + 1, c),
          p3 = g(i + 2, c);
        r.push(
          0.5 *
            (2 * p1 +
              (p2 - p0) * t +
              (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
              (3 * p1 - p0 - 3 * p2 + p3) * t * t * t),
        );
      }
      if (out.length) {
        const q = out[out.length - 1];
        u += Math.hypot(r[0] - q[0], r[1] - q[1]);
      }
      r.push(u);
      out.push(r);
    }
  }
  const e = [...K[n - 1]],
    q = out[out.length - 1];
  e.push(u + Math.hypot(e[0] - q[0], e[1] - q[1]));
  out.push(e);
  for (const r of out) r[6] -= u0;
  return out;
})();
const NA = AX.length,
  AXX = new Float64Array(NA),
  AXZ = new Float64Array(NA);
AX.forEach((r, i) => {
  AXX[i] = r[0];
  AXZ[i] = r[1];
});

/*                                                                                                                                  */
export function axisAt(u) {
  let lo = 0,
    hi = NA - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (AX[m][6] <= u) lo = m;
    else hi = m;
  }
  const a = AX[lo],
    b = AX[hi],
    t = clamp((u - a[6]) / (b[6] - a[6])),
    l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {
    x: mix(a[0], b[0], t),
    z: mix(a[1], b[1], t),
    y: mix(a[2], b[2], t),
    w: mix(a[3], b[3], t),
    ne: mix(a[4], b[4], t),
    sw: mix(a[5], b[5], t),
    dx: (b[0] - a[0]) / l,
    dz: (b[1] - a[1]) / l,
  };
}
/*                                                                                                */
export function valleyXZ(u, v) {
  const a = axisAt(u);
  return [a.x - a.dz * v, a.z + a.dx * v];
}

const VF = { u: 0, v: 0, y: 0, w: 0, ne: 0, sw: 0 };
const nearA = nearest(AXX, AXZ, NA, 6),
  AF = Float64Array.from(AX.flat());
/*                                                                                                           */
export function valley(x, z) {
  let bi = nearA(x, z),
    dx = x - AXX[bi],
    dz = z - AXZ[bi],
    bd = dx ** 2 + dz ** 2;
  if (!(bd < 1e18)) bd = 1e18;
  for (let i = Math.max(0, bi - 6), e = Math.min(NA - 1, bi + 6); i <= e; i++) {
    dx = x - AXX[i];
    dz = z - AXZ[i];
    const d = dx ** 2 + dz ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  let i = Math.min(NA - 2, bi);
  if (i > 0 && (x - AXX[i]) * (AXX[i + 1] - AXX[i]) + (z - AXZ[i]) * (AXZ[i + 1] - AXZ[i]) < 0) i--;
  const ex = AXX[i + 1] - AXX[i],
    ez = AXZ[i + 1] - AXZ[i],
    l2 = ex * ex + ez * ez,
    px = x - AXX[i],
    pz = z - AXZ[i];
  const t = clamp((px * ex + pz * ez) / l2),
    a = i * 7,
    b = a + 7;
  const qx = px - ex * t,
    qz = pz - ez * t,
    side = -ez * px + ex * pz < 0 ? -1 : 1;
  VF.u = mix(AF[a + 6], AF[b + 6], t);
  VF.v = side * Math.sqrt(qx * qx + qz * qz);
  VF.y = mix(AF[a + 2], AF[b + 2], t);
  VF.w = mix(AF[a + 3], AF[b + 3], t);
  VF.ne = mix(AF[a + 4], AF[b + 4], t);
  VF.sw = mix(AF[a + 5], AF[b + 5], t);
  return VF;
}

//
//
export const STEPS = [
  [-62, 16],
  [-26, 10],
  [45, 12],
  [190, 5],
  [300, 6],
  [390, 7],
];
//
const ROUTE = tab([
  [-200, 0],
  [-100, 6],
  [-40, -3],
  [0, 0],
  [50, 4],
  [100, -2],
  [140, -14],
  [175, 6],
  [205, 14],
  [240, -12],
  [275, -34],
  [310, -30],
  [345, -8],
  [380, -14],
  [420, -40],
  [480, -60],
  [560, -70],
]);
/*                                            */
export const torrentV = (u) => ROUTE(u) + 2.5 * vn(u / 18, 4.2, 621) * ss(10, 60, Math.abs(u));
//
const TV0 = ROUTE.lo - 2.6,
  TV1 = ROUTE.hi + 2.6;
const torrentD = (u, v, lim) => {
  if (v > TV1 + lim || v < TV0 - lim) return 1e9;
  const r = ROUTE(u);
  if (Math.abs(v - r) > lim + 2.6) return 1e9;
  const k = ss(10, 60, Math.abs(u));
  return Math.abs(v - (r + (k > 0 ? 2.5 * vn(u / 18, 4.2, 621) * k : 0)));
};
/*                                  */
export function torrentY(u) {
  let off = 0;
  for (let i = 0; i < STEPS.length; i++) {
    const c = STEPS[i][0],
      d = STEPS[i][1],
      r = u - c,
      span = 20 + d * 3;
    if (Math.abs(r) < span) off += (u > 100 ? 0.5 : 1) * d * (ss(-1.5, 1.5, r) - 0.5 - (0.5 * r) / span);
  }
  let lo = 0,
    hi = NA - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (AF[m * 7 + 6] <= u) lo = m;
    else hi = m;
  }
  const a = lo * 7,
    b = hi * 7;
  return mix(AF[a + 2], AF[b + 2], clamp((u - AF[a + 6]) / (AF[b + 6] - AF[a + 6]))) + off - 1.2;
}
export const torrentHalf = (u) => 2.4 + 0.008 * Math.max(0, u) + 1.5 * ss(0, -80, u);
/*                               */
export const TORRENT_END = 500;
/*                                                                               */
export function torrentPath(u0 = TORRENT_END - 60, u1 = -150, step = 4) {
  const out = [];
  for (let u = u0; u >= u1; u -= step) {
    const [x, z] = valleyXZ(u, torrentV(u));
    out.push([x, torrentY(u), z, torrentHalf(u)]);
  }
  return out;
}

//
/*                                                                                 */
const gapK = tab([
  [-206, 0],
  [-200, 5],
  [-192, 16],
  [-182, 27],
  [-170, 36],
  [-160, 42],
  [-153, 44.5],
  [-146, 43],
  [-136, 38],
  [-126, 30],
  [-117, 20],
  [-110, 10],
  [-105, 3],
  [-101, 0],
]);
export const gapAt = (s) => gapK(s);
/*                                           */
export const onViaduct = (s) => s > PLAN.viaduct.s0 && s < PLAN.viaduct.s1;

//
const footK = tab(
  [
    [-1500, 60],
    [-700, 30],
    [-500, 16],
    [-380, 10],
    [-300, 7],
    [-268, 6],
    [-262, 5.5],
    [-212, 5.5],
    [-209, 9],
    [-204, 9],
    [-200, 6],
  ],
  false,
);
export const footAt = (s) => (s > -100 ? 12 : footK(s) + (s > -264 && s < -210 ? 0 : 0.6 * vn(s / 8, 3.3, 11)));
const crestK = tab([
  [-1500, 8],
  [-900, 8],
  [-600, 8],
  [-480, 9],
  [-420, 11],
  [-370, 18],
  [-335, 26],
  [-310, 38],
  [-292, 44],
  [-276, 38],
  [-262, 42],
  [-250, 34],
  [-238, 30],
  [-228, 36],
  [-220, 34],
  [-214, 22],
  [-209, 10],
  [-205, 4],
  [-200, 0],
]);
/*                                                                */
export const crestAt = (s) => (s > -200 ? 0 : crestK(s) * (1 + 0.1 * vn(s / 23, 1.7, 21)));
const lipK = tab(
  [
    [-1500, 12],
    [-700, 10],
    [-450, 8],
    [-320, 6],
    [-266, 5.2],
    [-212, 5.2],
    [-210, 3.8],
    [-204, 3.8],
    [-102, 3.8],
    [-94, 4.2],
    [-90, 7],
    [-84, 14],
  ],
  false,
);
export const lipAt = (s) => lipK(s) + (s > -214 && s < -94 ? 0 : 0.5 * vn(s / 6, 8.1, 12));

//
//
//
const CRESTS = [
  {
    k: 1.0,
    side: 1,
    c: [
      [-122, 300, 6.5],
      [-129, 305, 5.6],
      [-135, 318, 4.0],
      [-141, 338, 2.2],
      [-146, 360, 0.2],
    ],
  },
  {
    k: 1.05,
    side: -1,
    c: [
      [-180, 470, 4.6],
      [-171, 455, 4.4],
      [-163, 448, 3.6],
      [-156, 452, 2.5],
      [-151, 465, 1.2],
    ],
  },
  {
    k: 1.0,
    side: 1,
    c: [
      [-121, 600, 11],
      [-130, 610, 10.2],
      [-137, 625, 8.0],
      [-144, 650, 4.4],
      [-153, 700, 3.4],
      [-159, 745, 2.8],
    ],
  },
  {
    k: 1.05,
    side: -1,
    c: [
      [-186, 980, 8.6],
      [-177, 950, 8.4],
      [-169, 935, 7.4],
      [-161, 940, 6.2],
      [-155, 965, 4.8],
    ],
  },
  {
    k: 1.0,
    side: 1,
    c: [
      [-124, 1250, 13.5],
      [-135, 1270, 12.8],
      [-146, 1310, 11.2],
      [-156, 1370, 9.6],
      [-165, 1440, 8.2],
      [-172, 1500, 7],
    ],
  },
];
const SX = Math.cos(132 * D2R),
  SZ = Math.sin(132 * D2R);
/*                                                                                                      */
export const SPURS = CRESTS.map((C) => {
  const crest = C.c.map(([az, r, el]) => {
    const [x, z] = polar(az, r);
    return [x, elevY(r, el), z];
  });
  const A = crest[0],
    B = crest[crest.length - 1];
  return {
    x0: A[0],
    z0: A[2],
    x1: B[0],
    z1: B[2],
    a: A[1],
    b: B[1],
    w: C.c[0][1] * 0.12,
    side: C.side,
    u: valley(B[0], B[2]).u,
    crest,
  };
});
const SEGS = [];
{
  let sd = 7;
  const R = () => hash(sd++, 17, 911);
  const put = (a, b, k, fl) => {
    const ex = b[0] - a[0],
      ez = b[2] - a[2],
      l = Math.hypot(ex, ez) || 1,
      ux = ex / l,
      uz = ez / l;
    const f = -uz * SX + ux * SZ,
      lit = 0.7 * k,
      sh = 1.0 * k,
      E = ((Math.max(a[1], b[1]) - fl + 20) / lit) * 1.2;
    SEGS.push({
      x: a[0],
      z: a[2],
      y: a[1],
      g: (b[1] - a[1]) / l,
      ux,
      uz,
      L: l,
      sl: f > 0 ? lit : sh,
      sr: f > 0 ? sh : lit,
      bb: [Math.min(a[0], b[0]) - E, Math.min(a[2], b[2]) - E, Math.max(a[0], b[0]) + E, Math.max(a[2], b[2]) + E],
    });
  };
  SPURS.forEach(({ crest: K0 }, ci) => {
    const k = CRESTS[ci].k,
      r0 = CRESTS[ci].c[0][1],
      fl = -30;
    const K = K0.map((p) => [...p]);
    const a = K[0],
      b = K[1];
    K.unshift([a[0] + (a[0] - b[0]) * 1.0, a[1] - r0 * 0.04, a[2] + (a[2] - b[2]) * 1.0]);
    const t = K[K.length - 1],
      q = K[K.length - 2];
    K.push([t[0] + (t[0] - q[0]) * 0.5, t[1] - r0 * 0.08, t[2] + (t[2] - q[2]) * 0.5]);
    const P = [];
    for (let i = 0; i < K.length - 1; i++) {
      const A = K[i],
        B = K[i + 1],
        l = Math.hypot(B[0] - A[0], B[2] - A[2]);
      P.push(A);
      const u = 0.35 + 0.3 * R(),
        j = (R() - 0.5) * l * 0.3,
        m = A.map((v, c) => mix(v, B[c], u));
      P.push([m[0] - ((B[2] - A[2]) / l) * j, m[1] + (R() - 0.4) * l * 0.08, m[2] + ((B[0] - A[0]) / l) * j]);
    }
    P.push(K[K.length - 1]);
    for (let i = 0; i < P.length - 1; i++) put(P[i], P[i + 1], k, fl);
    //
    for (let i = 1; i < P.length - 2; i++) {
      if (R() < 0.35) continue;
      const o = P[i],
        n = P[i + 1],
        along = Math.atan2(n[2] - o[2], n[0] - o[0]),
        toC = Math.atan2(EYE[2] - o[2], EYE[0] - o[0]);
      const wr = (v) => Math.atan2(Math.sin(v), Math.cos(v)),
        side = Math.sign(wr(toC - along)) || 1;
      let ang = along + side * (0.9 + 0.5 * R());
      const len = r0 * (0.1 + 0.1 * R());
      let c = o;
      for (let s = 0; s < 3; s++) {
        ang += (R() - 0.5) * 0.5;
        const l = len / 3,
          nx = [c[0] + Math.cos(ang) * l, c[1] - l * (0.3 + 0.15 * s) * (0.7 + 0.6 * R()), c[2] + Math.sin(ang) * l];
        put(c, nx, k * 1.1, fl);
        c = nx;
      }
    }
  });
}
const BK = 128,
  BN = 32,
  B0 = -3072,
  buckets = Array.from({ length: BN * BN }, () => []);
const SG = new Float64Array(SEGS.length * 12);
SEGS.forEach((s, q) => {
  SG.set(
    [
      s.x,
      s.z,
      s.y,
      s.g,
      s.ux,
      s.uz,
      s.L,
      s.sl,
      s.sr,
      Math.max(s.y, s.y + s.g * s.L) + 1e-6,
      Math.min(s.sl, s.sr),
      Math.abs(s.ux) + Math.abs(s.uz),
    ],
    q * 12,
  );
  for (let j = Math.max(0, ((s.bb[1] - B0) / BK) | 0); j <= Math.min(BN - 1, ((s.bb[3] - B0) / BK) | 0); j++)
    for (let i = Math.max(0, ((s.bb[0] - B0) / BK) | 0); i <= Math.min(BN - 1, ((s.bb[2] - B0) / BK) | 0); i++)
      buckets[j * BN + i].push(q * 12);
});
//
const SK = 32,
  SN = BN * 4,
  sub = new Array(SN * SN).fill(null);
function subCell(i, j) {
  const Ls = buckets[(j >> 2) * BN + (i >> 2)],
    cx = B0 + (i + 0.5) * SK,
    cz = B0 + (j + 0.5) * SK,
    h = SK / 2 + 14.01,
    C = new Float64Array(Ls.length * 2 + 2);
  for (let n = 0; n < Ls.length; n++) {
    const o = Ls[n],
      px = cx - SG[o],
      pz = cz - SG[o + 1],
      u = px * SG[o + 4] + pz * SG[o + 5],
      c = Math.abs(pz * SG[o + 4] - px * SG[o + 5]),
      r = h * SG[o + 11];
    const d = Math.max(Math.max(0, c - r) * SG[o + 10], 0.75 * Math.max(0, -u - r, u - SG[o + 6] - r)),
      b = SG[o + 9] - 0.7599 * d;
    let m = n * 2;
    while (m > 0 && C[m - 2] < b) {
      C[m] = C[m - 2];
      C[m + 1] = C[m - 1];
      m -= 2;
    }
    C[m] = b;
    C[m + 1] = o;
  }
  C[Ls.length * 2] = -Infinity;
  return (sub[j * SN + i] = C);
}
//
function spurH(x0, z0, lo) {
  const bi = Math.floor((x0 - B0) / SK),
    bj = Math.floor((z0 - B0) / SK);
  if (bi < 0 || bj < 0 || bi >= SN || bj >= SN) return lo;
  const C = sub[bj * SN + bi] || subCell(bi, bj);
  if (C[0] <= lo) return lo;
  const x = x0 + 14 * vn(x0 / 160, z0 / 160, 501),
    z = z0 + 14 * vn(z0 / 160 + 17, x0 / 160, 502);
  let best = lo;
  for (let i = 0; C[i] > best; i += 2) {
    const o = C[i + 1] | 0,
      px = x - SG[o],
      pz = z - SG[o + 1],
      ux = SG[o + 4],
      uz = SG[o + 5],
      Ln = SG[o + 6],
      u = px * ux + pz * uz,
      e = u < 0 ? -u : u > Ln ? u - Ln : 0,
      top = SG[o + 2] + SG[o + 3] * (u < 0 ? 0 : u > Ln ? Ln : u);
    if (top <= best) continue;
    const c = pz * ux - px * uz,
      ac = Math.abs(c);
    let d = ac * mix(SG[o + 8], SG[o + 7], ss(-10, 10, c));
    if (e > 0) {
      const q = e * 0.75;
      d = Math.max(d, q, 0.72 * (d + q));
    }
    d -= 0.0008 * Math.min(d, 300) * d;
    const v = top - d;
    if (v > best) best = v;
  }
  return best;
}

//
/*                                                                                        */
export const westOf = (x, z) => -seamDist(x, z);
export const BOX = [-2040, -1700, -60, 900];

//
const SKY = tab(
  [
    [-215, 30],
    [-200, 14],
    [-190, 13],
    [-180, 12.5],
    [-172, 11.5],
    [-166, 11],
    [-158, 11.5],
    [-150, 12.5],
    [-140, 14.5],
    [-125, 16],
    [-110, 16],
  ],
  false,
);
/*                                                                        */
export function skyCeil(x, z, slack = 0) {
  const px = x - EYE[0],
    pz = z - EYE[2];
  if (px > 0) return 1e9;
  let a = Math.atan2(pz, px) * 57.2958;
  if (a > 0) a -= 360;
  return EYE[1] + Math.hypot(px, pz) * Math.tan((SKY(a) + slack) / 57.2958);
}

const SKYMIN = Math.tan((SKY.lo + 1) / 57.2958) - 0.0005;

//
export const WINDOW = { az0: -162, az1: -128, mid: -144 };
const CROWN = tab(
  [
    [-200, 14],
    [-185, 9],
    [-172, 6],
    [-162, 1],
    [-154, -2.5],
    [-138, -2.5],
    [-131, 0.5],
    [-126, 6],
    [-120, 16],
    [-112, 40],
  ],
  false,
);
const CEYES = [EYE, [-60, 3, 22], [-84, 6, 40]];
/*                                                                                                          */
export function crownCeil(x, z) {
  return crown(x, z, -Infinity);
}
const CB = [
  Math.min(...CEYES.map((c) => c[0])) - 701,
  Math.min(...CEYES.map((c) => c[2])) - 651,
  Math.max(...CEYES.map((c) => c[0])) - 4,
  Math.max(...CEYES.map((c) => c[2])) + 300,
];
//
function crown(x, z, lo) {
  if (x > CB[2] || x < CB[0] || z > CB[3] || z < CB[1]) return 1e9;
  let cap = 1e9,
    nz = 9;
  for (let i = 0; i < 3; i++) {
    const c = CEYES[i],
      px = x - c[0],
      pz = z - c[2];
    if (px > -4 || pz > -0.47 * px + 0.01 || -pz > -2.48 * px + 0.01) continue;
    const r2 = px * px + pz * pz;
    if (r2 > 490100 || r2 < 143) continue;
    const r = Math.hypot(px, pz);
    if (r > 700 || r < 12) continue;
    let a = Math.atan2(pz, px) * 57.2958;
    if (a > 90) a -= 360;
    if (a > -112 || a < -205) continue;
    if (nz === 9) nz = 1.2 * vn(x / 30, z / 30, 391);
    const el = CROWN(a) + nz + 30 * ss(380, 700, r) + Math.max(0, r - 250) * 0.012;
    const y = c[1] + r * Math.tan(Math.min(el, 80) * D2R);
    if (y < cap) {
      cap = y;
      if (cap < lo) return cap;
    }
  }
  return cap;
}

//
//
export const FALL = (() => {
  const [x, z] = polar(-146, 1170),
    a = 62 * D2R;
  return {
    name: 'headwall fall',
    lip: [x, 232, z],
    dir: [Math.cos(a), Math.sin(a)],
    foot: 112,
    drop: 120,
    halfWidth: 12,
    width: 140,
  };
})();
/*                                                                                    */
const FO = [0, 0];
function fallForm(x, z, g) {
  const px = x - FALL.lip[0],
    pz = z - FALL.lip[2];
  FO[0] = g;
  FO[1] = 0;
  if (px * px + pz * pz > 420 * 420) return FO;
  const s = px * FALL.dir[0] + pz * FALL.dir[1],
    c = -px * FALL.dir[1] + pz * FALL.dir[0],
    ac = Math.abs(c);
  const top = FALL.lip[1],
    foot = FALL.foot,
    W = FALL.width;
  //
  const k = (1 - ss(W * 0.55, W * 1.5, ac + 30 * vn(s / 80, 5, 607))) * (1 - ss(120, 300, -s)) * (1 - ss(200, 380, s));
  if (k === 0 && g !== 0 && Math.abs(g) < 1e6) return FO;
  //
  const q = s - 0.003 * c * c - 22 * vn(c / 55, 3.1, 601) * ss(15, 70, ac) - 7 * vn(c / 16, 1.3, 602) * ss(10, 40, ac);
  const notch = 1 - ss(8, 40, ac);
  const rim = top + 10 * ss(10, 60, ac) + 18 * vn(c / 50, 7.7, 603) * ss(25, 80, ac) - 50 * ss(70, 200, ac);
  let h;
  if (q < 0) {
    const b = -q;
    h =
      rim +
      Math.min(b, 120) * 0.15 -
      Math.max(0, b - 120) * 0.5 +
      10 * fbm(x / 70, z / 70, 604) * ss(0, 40, b) * (1 - notch);
    h = mix(h, top + Math.min(b, 120) * 0.1 - Math.max(0, b - 120) * 0.5 + Math.max(0, ac - 8) * 0.8, notch);
  } else {
    const talus = 30 + 12 * vn(c / 50, 2.2, 605);
    const wall = rim - q * mix(5.5, 2.2, ss(30, 120, ac));
    const apron =
      foot +
      talus * (1 - ss(10, 110, q)) * (1 - 0.7 * notch) -
      Math.max(0, q - 60) * 0.12 +
      5 * fbm(x / 40, z / 40, 606) * ss(20, 60, q);
    h = smax(wall, apron, 12);
  }
  const out = q < 0 ? mix(g, Math.max(h, mix(g, h, notch)), k) : mix(g, h, k * (1 - ss(60, 260, q) * ss(0, 60, h - g)));
  FO[0] = out;
  FO[1] = k * (1 - ss(-10, 10, -q)) * (1 - ss(30, 70, q));
  return FO;
}

//
export const info = {
  w: 0,
  rock: 0,
  scree: 0,
  bed: 0,
  wall: 0,
  drop: 0,
  chute: 0,
  yard: 0,
  floor: 0,
  wet: 0,
  open: 0,
  forest: 1,
};
const ridge = (x, y, seed) => 1 - Math.abs(vn(x, y, seed)) * 1.6;

//
function ridgeH(s, d, x, z) {
  const foot = footAt(s),
    q = d - foot,
    cr = crestAt(s);
  info.chute = 0;
  info.rock = 0;
  if (q < -1 || cr <= 0.5) return -60 + Math.min(0, q) * 0;
  const saw = (((s / 22) % 1) + 1) % 1,
    tooth = 5 * (saw < 0.75 ? saw / 0.75 : (1 - saw) / 0.25);
  const fac = Math.max(0, 3.5 * vn(s / 26, 0.5, 321) + 1.5 * vn(s / 9, 1.5, 322) + 1.5 + tooth) * (s < -266 ? 1 : 0.4);
  const qq = q - fac,
    lean = 3.0 + 1.0 * vn(s / 30, 4.2, 327);
  const t1 = cr * (0.5 + 0.12 * vn(s / 40, 2, 323)),
    r1 = t1 / lean,
    bench = 4 + 3 * vn(s / 35, 7, 324);
  let y;
  if (qq < r1) y = qq * lean;
  else if (qq < r1 + bench) y = t1 + (qq - r1) * 0.35;
  else y = t1 + bench * 0.35 + (qq - r1 - bench) * lean * 0.8;
  const back = Math.max(0, qq - r1 - bench - (cr - t1) / (lean * 0.8));
  //
  const hold = 6 + 6 * vn(s / 50, 3, 330) + Math.max(0, -320 - s) * 0.1;
  const crown =
    cr + 5 * vn(s / 30, d / 30, 325) + 8 * fbm(x / 70, z / 70, 326) * ss(0, 40, back) - Math.max(0, back - hold) * 1.3;
  y = smin(y, crown, 5);
  const cc = PLAN.chute.s - q * 0.25 + 3 * vn(d / 20, 1, 328),
    cw = PLAN.chute.width * (0.6 + Math.min(Math.max(q, 0), 100) / 90),
    c2 = Math.abs(s - cc);
  if (c2 < cw * 1.6 && q > -2) {
    const ch = (1 - ss(cw * 0.4, cw * 1.5, c2)) * (1 - ss(60, 120, q));
    const fl = PLAN.gallery.roof + 1 + Math.max(0, q) * 0.8 + Math.max(0, c2 - cw * 0.4) * 1.3;
    y = mix(y, Math.min(y, fl), ch);
    info.chute = ch;
  }
  info.rock = (1 - ss(0, 10, back)) * ss(-1, 2, qq) * (1 - 0.8 * info.chute);
  return y;
}

//
const FT0 = footK.lo - 0.7,
  FT1 = footK.hi + 1,
  CRMAX = 1.1 * crestK.hi + 0.01,
  CHW = PLAN.chute.width * (0.6 + 100 / 90) * 1.6 + 6;
function ridgeCap(s, d) {
  if (d < FT1 + 121) {
    const c = s - PLAN.chute.s + Math.max(d - FT0, 0) * 0.25;
    if (c > -CHW && c < CHW + 0.25 * (FT1 - FT0) + 5) return Infinity;
  }
  const cr = s > -200 ? 0 : d > 400 ? CRMAX : 1.1 * crestK(s) + 0.01;
  return Math.max(-59, cr + 14 - 1.3 * Math.max(0, d - FT1 - 32 - 0.7 * cr - 0.1 * Math.max(0, -320 - s)));
}
const seamAllow = (x, z, west, kl) => Math.max(0, west - (6 + 16 * (0.5 + fbm(x / 50, z / 50, 351))) * kl - 1);
const plain = (h0) => Math.abs(h0) < 1e6 && !Object.is(h0, -0);

function riseAt(x, z, u, v, e, fw, flank, near, tv, th) {
  const U = Math.max(u, 0),
    q = Math.max(0, e);
  let rise = 3 * ss(-fw, 0, e);
  if (u > 0) rise += (1.5 + 0.006 * U) * fbm2(x / 60, z / 60, 303) * ss(0, 80, u);
  if (u > 90 && u < 600 && tv > th)
    rise +=
      (5 + 0.012 * U) *
      ss(-0.1, 0.6, fbm(x / 45, z / 45, 304)) *
      ss(th, th * 6, tv) *
      ss(90, 150, u) *
      (1 - ss(450, 600, u));
  if (q > 0) {
    const k0 = mix(v > 0 ? 0.6 : 0.4, 1.25, near);
    let r = k0 * q * mix(0.25 + 0.75 * ss(0, 40 + 0.2 * U, q), 1, near);
    r = smin(r, flank * mix(0.75, 1, near) + mix(v > 0 ? 0.1 : 0.03, 0.1, near) * q, 15 + 0.15 * flank);
    const sc = 45 + 0.15 * U,
      amp = (1.5 + 0.025 * U) * ss(0, 40, q);
    r +=
      amp *
      (fbm(x / 160, z / 160, 312) * 1.6 + (ridge(u / 90 + q / 250, q / 200, 311) - 0.5) * 1.2 * Math.min(1, sc / 60));
    rise += r;
  }
  return rise;
}

//
function trackFill(s, d, g, h0, bed) {
  const gp = bed - gapAt(s);
  if (s > -206 && s < -100) {
    const k = 1 - ss(3, 24, d);
    g = mix(g, gp, k * k * (3 - 2 * k));
    g = Math.max(g, gp - Math.max(0, d - 3) * 1.3);
  }
  if (s >= -112) {
    //
    g = mix(g, Math.min(g, h0), ss(-112, -106, s) * (1 - ss(60, 90, d)));
    if (s >= -100 && d < 8) g = bed;
    else if (!(gp - Math.max(0, d - 14.01) * 0.7 < g - 0.01))
      g = Math.max(g, gp - Math.max(0, d - 11 + 3 * vn(s / 9, 2, 342)) * 0.7);
  }
  if (s < -196) {
    const foot = footAt(s),
      fill = gp - Math.max(0, d - foot - 6) * 1.2 - 200 * ss(-700, -900, s);
    g = d < foot && s <= -206 && s > -700 ? bed : Math.max(g, fill);
  }
  return g;
}

function finish(h, h0, w, rock, scree, bedK, chute, u, fw, av) {
  info.w = w;
  info.rock = clamp(rock) * w;
  info.scree = clamp(scree) * w;
  info.bed = bedK * w;
  info.wall = ss(1, 8, h - h0);
  info.drop = ss(1, 8, h0 - h);
  info.chute = chute * w;
  info.wet *= w;
  info.floor *= w;
  info.open = (1 - ss(fw * 0.5, fw * 1.1 + 10, av)) * ss(-10, 40, u) * w;
  return h;
}

function northAt(x, z, h0, west, s, d, rail) {
  const V = valley(x, z),
    u = V.u,
    v = V.v,
    fy = V.y,
    fw = V.w,
    av = Math.abs(v);
  const edge = ss(0, 300, Math.min(x - BOX[0], z - BOX[1], BOX[3] - z));
  const band = seamBand(z);
  const kN = v > 0 ? 1 - ss(fw + 350 + u * 0.35, fw + 700 + u * 0.45, v) : 1;
  const kS = (v < 0 ? 1 - ss(700, 1300, -v) : 1) * mix(1, ss(0, 350, d), ss(-450, -750, s));
  const kk = edge * kN * kS * ss(0, Math.min(band, 10 + d), west);
  const idle = (s <= PLAN.yard.s0 - 2 || s >= PLAN.yard.s1 + 2) && plain(h0);
  if (kk === 0 && idle) return h0;
  //
  const kl = ss(15, 70, d);
  let allow = kl > 0 ? west - 32 * kl - 1 : Math.max(0, west - 1),
    exact = kl === 0;
  if (!exact && allow < 12) {
    allow = seamAllow(x, z, west, kl);
    exact = true;
  }
  if (allow <= 0 && idle) return h0;
  const bed = rail + PLAN.bed,
    near = 1 - ss(40, 260, u);
  const e = av - fw + ((4 + 0.06 * Math.max(u, 0)) * fbm(x / 150, z / 150, 301) + 2 * vn(x / 16, z / 16, 302));
  const th = torrentHalf(u),
    tv = u < 600 ? torrentD(u, v, th * 6) : 1e9;
  const rise = riseAt(x, z, u, v, e, fw, v > 0 ? V.ne : V.sw, near, tv, th),
    vh = fy + rise;
  let g = vh,
    rock = 0,
    chute = 0,
    bedK = 0,
    fallRock = 0,
    rh = -1e9;
  if (u > 100) {
    const sp = spurH(x, z, Math.max(-1e9, g - 20));
    if (sp > g - 20) g = mix(g, smax(g, sp + 3 * fbm2(x / 50, z / 50, 313), 10), ss(100, 180, u));
  }
  if (u > 200) {
    const px = x - EYE[0],
      pz = z - EYE[2];
    if (!(px > 0) && EYE[1] + SKYMIN * Math.max(-px, Math.abs(pz)) < g + 25.01) {
      const hc = skyCeil(x, z, 1);
      if (hc < g + 25) g = mix(g, smin(g, Math.max(hc, fy + 15), 25), ss(200, 400, u));
    }
  }
  if (u > 700) {
    const fo = fallForm(x, z, g);
    g = fo[0];
    fallRock = fo[1];
  }
  if (s < -198) {
    const sink = 200 * ss(-450, -650, s),
      cap = rail + ridgeCap(s, d) - sink;
    if (!(cap < g - 11 && (cap - vh < 1.9 || g - vh > 15.1 || e > 15.1 + fw * 0.3))) {
      const y = ridgeH(s, d, x, z) - sink;
      chute = info.chute;
      rock = info.rock;
      rh = rail + y;
      if (rh > g - 10) g = smax(g, rh, 6);
      else rock = 0;
    }
  }
  if (s >= -196 || !(d > FT1 && bed - Math.max(0, d - FT1 - 6) * 1.2 < g - 0.01)) g = trackFill(s, d, g, h0, bed);
  if (tv < th * 4 && u < TORRENT_END && d > 4) {
    const ty = torrentY(u),
      tk = (1 - ss(TORRENT_END - 150, TORRENT_END, u)) * (1 - ss(6, 16, g - vh));
    g = mix(g, Math.min(g, ty + Math.max(0, tv - th) * 0.5), (1 - ss(th, th * 4, tv)) * tk);
    info.wet = (1 - ss(th * 0.8, th * 2.5, tv)) * tk;
  }
  //
  if (v > 0 && u > 60) g = mix(g, Math.max(g, h0), ss(fw * 0.6, fw * 1.6 + 20, v) * ss(60, 140, u));
  let dg = g - h0;
  if (!exact && !(dg < 0 ? -dg + 7 < 0.29 * allow : dg + 7 < (allow - 15 - band * 0.5) * 0.7))
    allow = seamAllow(x, z, west, kl);
  if (dg < 0) {
    if (-dg + 7 < 0.29 * allow) dg = -(-dg - 0);
    else {
      const dn = allow * mix(1.8, 0.6 + 0.3 * vn(x / 40, z / 40, 352), ss(8, 70, d));
      dg = -smin(-dg, dn, Math.min(6, dn + 0.01));
    }
  } else {
    const upA = Math.max(0, allow - 15 - band * 0.5) * 0.7;
    dg = smin(dg, upA, Math.min(6, upA + 0.01));
  }
  if (allow <= 0) dg = 0;
  const w = kk * ss(0, 10, allow),
    h = h0 + dg * kk;
  if ((s >= -100 || s <= -206) && s > -700 && Math.abs(h - bed) < 2.5) {
    const bw = s > -101 ? 11 : footAt(s);
    bedK = (1 - ss(0.5, 2.5, Math.abs(h - bed))) * (1 - ss(bw, bw + 2, d)) * ss(-700, -600, s);
  }
  info.yard = bedK * ss(PLAN.yard.s0 - 2, PLAN.yard.s0 + 1, s) * (1 - ss(PLAN.yard.s1 - 1, PLAN.yard.s1 + 2, s));
  info.floor = (1 - ss(-5, 15 + fw * 0.3, e)) * (1 - ss(2, 8, rh - vh)) * (1 - ss(4, 15, g - vh));
  const scr = 0.7 * ss(-10, 4, e) * (1 - ss(10, 30 + fw * 0.3, e));
  const scree = Math.max(chute, scr > 0 ? scr * ss(-0.2, 0.4, vn(u / 40, v / 40, 361)) : 0);
  rock = Math.max(
    rock,
    near > 0 ? near * ss(2, 10, rise) * 0.9 * (1 - ss(-112, -104, s) * (1 - ss(60, 90, d))) : 0,
    fallRock,
  );
  return finish(h, h0, w, rock, scree, bedK, chute, u, fw, av);
}

function southAt(x, z, h0, s, o, rail) {
  if (s < -700 || o > 260) return h0;
  const sE = -90 - 0.3 * Math.max(0, o - 8);
  const kE = s >= sE + 4 ? 0 : (1 - ss(sE - 6, sE + 4, s)) * keepOut(x, z) * westW(x, z);
  const w = kE * ss(-700, -560, s) * (1 - ss(160, 260, o));
  if (w === 0 && plain(h0)) return h0;
  const V = valley(x, z),
    u = V.u,
    v = V.v,
    fw = V.w,
    av = Math.abs(v),
    bed = rail + PLAN.bed;
  const lip = lipAt(s),
    ql = o - lip,
    inGap = s > -206 && s < -100;
  const qq = ql > 0 ? Math.max(0, ql + (3 * vn(s / 25, o / 25, 371) + 1 * vn(s / 7, o / 7, 372)) * ss(0, 8, ql)) : 0;
  const first = 26 + 12 * vn(s / 45, 4.4, 373),
    sl1 = 3.4,
    r1 = first / sl1;
  let y = -qq * sl1;
  if (qq > r1) {
    const t = qq - r1;
    y = -first - t * 1.25 + 0.002 * t * t + (t > 4 ? 6 * fbm(s / 45, o / 45, 374) * ss(4, 30, t) : 0);
  }
  let dg = ql < 0 ? bed - 0.03 * Math.max(0, o - 3) : Math.min(bed + y, s < -330 ? h0 : 1e9);
  if (s > -260 && s < -90) {
    const spread = gapAt(clamp(PLAN.crossing.s + (s - PLAN.crossing.s) / (1 + Math.max(0, o - 4) / 50), -206, -101));
    const under = bed - spread - Math.max(0, o - 4) * 0.6 * ss(0, 10, spread);
    dg = Math.min(dg, o < 4 ? bed - gapAt(s) : under);
  }
  if (dg < -105) dg = Math.max(dg, Math.min(h0, -112 + 6 * fbm(x / 100, z / 100, 375)));
  if (o > 4) {
    const th = torrentHalf(u),
      tv = torrentD(u, v, th * 5);
    if (tv < th * 5) {
      const ty = torrentY(u);
      dg = mix(dg, Math.min(dg, ty + Math.max(0, tv - th) * 0.6), 1 - ss(th, th * 5, tv));
      info.wet = 1 - ss(th * 0.8, th * 2.5, tv);
    }
  }
  dg = Math.max(dg, h0 - Math.max(0, sE + 4 - s) * 2.5);
  const h = mix(h0, dg, w);
  const rock = inGap ? 0.8 : (1 - ss(r1, r1 + 4, qq)) * ss(-0.5, 1, ql);
  const scree = 0.6 * ss(r1 - 1, r1 + 2, qq) * (1 - ss(r1 + 6, r1 + 20, qq));
  if (inGap) {
    const e = av - fw + ((4 + 0.06 * Math.max(u, 0)) * fbm(x / 150, z / 150, 301) + 2 * vn(x / 16, z / 16, 302));
    info.floor = 1 - ss(-5, 10, e);
  }
  return finish(h, h0, w, rock, scree, inGap ? 0 : 1 - ss(-0.5, 1, ql), 0, u, fw, av);
}

/*                                                                                                       */
export function ascentAt(x, z, h0) {
  clear();
  if (x < BOX[0] || x > BOX[2] || z < BOX[1] || z > BOX[3]) return h0;
  const west = westOf(x, z);
  if (west <= 0) return h0;
  const h = cell(x, z, h0, west);
  if (info.w === 0) valley(x, z); //
  return h;
}
function clear() {
  info.w =
    info.rock =
    info.scree =
    info.bed =
    info.wall =
    info.drop =
    info.chute =
    info.yard =
    info.floor =
    info.wet =
    info.open =
      0;
  info.forest = 1;
}
function cell(x, z, h0, west) {
  const F = frame(x, z);
  return F.lat < 0 ? northAt(x, z, h0, west, F.s, -F.lat, F.rail) : southAt(x, z, h0, F.s, F.lat, F.rail);
}

function grove(x, z, sunny) {
  const m = vn(x / 60 + 7, z / 60, 383);
  if (m > 0.84) return clamp(0.15 + sunny + 0.75 * 1);
  if (m < -0.34) return clamp(0.15 + sunny + 0.75 * 0);
  const n = vn(x / 16, z / 16, 85) * 0.35 + vn(x / 6, z / 6, 86) * 0.12;
  return clamp(0.15 + sunny + 0.75 * ss(0.0, 0.5, m + n * 0.7));
}
/*                                                 */
export function groveAt(x, z) {
  return grove(x, z, valley(x, z).v > 0 ? 0.25 : 0);
}

//
Object.assign(hook, { VF, crown, grove, cell, clear });
