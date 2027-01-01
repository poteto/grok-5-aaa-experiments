//
//
//
//
import { rand, mix, noise } from './range/rutil.js';
import { ss } from './range/grid.js';

const D2R = Math.PI / 180,
  SUN = 132 * D2R,
  SX = Math.cos(SUN),
  SZ = Math.sin(SUN);
const WEST = [-64, 36],
  GAP = [28, 76],
  NORTH = [0, 150];
//
//
const CRESTS = [
  //
  [
    WEST,
    [
      [-146, 1450, 9.3],
      [-154, 1400, 9.6],
      [-162, 1380, 8.4],
      [-170, 1400, 6.6],
      [-178, 1450, 3.5],
    ],
  ],
  [
    WEST,
    [
      [-170, 3200, 9],
      [-176, 3000, 8.4],
      [-182, 2900, 7],
      [-188, 2900, 4.5],
    ],
  ],
  [
    WEST,
    [
      [-186, 2600, 6.5],
      [-181, 2400, 5],
      [-177, 2300, 2],
    ],
  ],
  //
  [
    GAP,
    [
      [-112, 3000, 7.5],
      [-118, 2900, 6.5],
      [-124, 2850, 4],
    ],
  ],
  [
    GAP,
    [
      [-140, 2200, 7],
      [-135, 2000, 5.6],
      [-130, 1900, 2.5],
    ],
  ],
  //
  [
    NORTH,
    [
      [-58, 2500, 12],
      [-68, 2300, 10.6],
      [-78, 2150, 8.8],
      [-88, 2080, 6.5],
      [-96, 2060, 3],
    ],
  ],
  [
    NORTH,
    [
      [-101, 3400, 9],
      [-96, 3300, 8],
      [-91, 3250, 5.5],
    ],
  ],
  [
    NORTH,
    [
      [-102, 1500, 8.5],
      [-97, 1400, 6.8],
      [-92, 1350, 3],
    ],
  ],
];
const NZ = noise(911);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function build() {
  const R = rand(4242),
    segs = [];
  //
  const put = (a, b, k = 1) => {
    const ex = b[0] - a[0],
      ez = b[2] - a[2],
      L = Math.hypot(ex, ez),
      ux = ex / L,
      uz = ez / L;
    const f = -uz * SX + ux * SZ,
      lit = mix(0.6, 0.5, ss(0, 0.8, Math.abs(f))) * k,
      sh = 0.72 * k;
    const [sl, sr] = f > 0 ? [lit, sh] : [sh, lit];
    const E = ((Math.max(a[1], b[1]) + 150) / Math.min(sl, sr)) * 1.3;
    segs.push({
      x: a[0],
      z: a[2],
      y: a[1],
      g: (b[1] - a[1]) / L,
      ux,
      uz,
      L,
      sl,
      sr,
      bb: [Math.min(a[0], b[0]) - E, Math.min(a[2], b[2]) - E, Math.max(a[0], b[0]) + E, Math.max(a[2], b[2]) + E],
    });
  };
  for (const [[ox, oz], C] of CRESTS) {
    const P3 = (az, r, el) => [ox + Math.cos(az * D2R) * r, r * Math.tan(el * 0.85 * D2R), oz + Math.sin(az * D2R) * r];
    const K = C.map((c) => P3(...c));
    const [a0, r0, e0] = C[0],
      dirS = Math.sign(C[1][0] - C[0][0]);
    //
    K.unshift(P3(a0 - dirS * 9, r0 * 1.25, e0 * 0.7));
    const P = [];
    for (let i = 0; i < K.length - 1; i++) {
      const a = K[i],
        b = K[i + 1];
      P.push(a);
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l > 350) {
        const u = 0.35 + 0.3 * R(),
          j = (R() - 0.5) * l * 0.25,
          p = a.map((v, q) => mix(v, b[q], u));
        P.push([p[0] - ((b[2] - a[2]) / l) * j, p[1] + (R() - 0.5) * l * 0.04, p[2] + ((b[0] - a[0]) / l) * j]);
      }
    }
    const t = K[K.length - 1];
    P.push([t[0] + (t[0] - K[K.length - 2][0]) * 0.4, -20, t[2] + (t[2] - K[K.length - 2][2]) * 0.4]);
    for (let i = 0; i < P.length - 1; i++) put(P[i], P[i + 1]);
    //
    for (let i = 1; i < P.length - 1; i++) {
      const p = P[i],
        q = P[i + 1];
      if (p[1] < 60) continue;
      const along = Math.atan2(q[2] - p[2], q[0] - p[0]),
        toC = Math.atan2(oz - p[2], ox - p[0]),
        side = Math.sign(wrap(toC - along)) || 1;
      for (let n = 0; n < 2; n++) {
        if (R() < 0.4) continue;
        const u = n * 0.5 + 0.3 * R(),
          o = p.map((v, c) => mix(v, q[c], u));
        let ang = along + side * (0.95 + 0.4 * R());
        const term = SUN + (Math.abs(wrap(SUN + 1.5708 - ang)) < 1.5708 ? 1.5708 : -1.5708);
        const d = wrap(term - ang);
        if (Math.abs(d) < 1.1) ang += d * 0.6;
        const len = o[1] * (1.0 + 1.0 * R());
        let c = o;
        for (let s = 0; s < 3; s++) {
          ang += (R() - 0.5) * 0.5;
          const l = len / 3;
          const nx = [
            c[0] + Math.cos(ang) * l,
            c[1] - l * [0.35, 0.5, 0.65][s] * (0.7 + 0.6 * R()),
            c[2] + Math.sin(ang) * l,
          ];
          put(c, nx, 1.05);
          c = nx;
        }
      }
    }
  }
  return segs;
}

//
const SEGS = build(),
  BK = 256,
  BN = 56,
  B0 = -7168,
  buckets = Array.from({ length: BN * BN }, () => []);
for (const s of SEGS)
  for (let j = Math.max(0, ((s.bb[1] - B0) / BK) | 0); j <= Math.min(BN - 1, ((s.bb[3] - B0) / BK) | 0); j++)
    for (let i = Math.max(0, ((s.bb[0] - B0) / BK) | 0); i <= Math.min(BN - 1, ((s.bb[2] - B0) / BK) | 0); i++)
      buckets[j * BN + i].push(s);

//
export function spurHeight(x0, z0) {
  const x = x0 + 45 * NZ.n2(x0 / 600, z0 / 600),
    z = z0 + 45 * NZ.n2(z0 / 600 + 17, x0 / 600);
  const bi = Math.floor((x - B0) / BK),
    bj = Math.floor((z - B0) / BK);
  if (bi < 0 || bj < 0 || bi >= BN || bj >= BN) return -1e9;
  const L = buckets[bj * BN + bi];
  let best = -1e9;
  for (let i = 0; i < L.length; i++) {
    const s = L[i],
      px = x - s.x,
      pz = z - s.z,
      u = px * s.ux + pz * s.uz,
      e = u < 0 ? -u : u > s.L ? u - s.L : 0,
      top = s.y + s.g * (u < 0 ? 0 : u > s.L ? s.L : u);
    if (top <= best) continue;
    const c = pz * s.ux - px * s.uz;
    let d = Math.abs(c) * mix(s.sr, s.sl, ss(-15, 15, c));
    if (e > 0) {
      const q = e * 0.75;
      d = Math.max(d, q, 0.72 * (d + q));
    }
    d -= 0.0006 * Math.min(d, 400) * d; //
    const v = top - d;
    if (v > best) best = v;
  }
  return best;
}
