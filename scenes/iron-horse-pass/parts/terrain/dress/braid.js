//
//
//
import { noise, clamp, sat, mix, hash } from '../range/rutil.js';
import { ss } from '../range/grid.js';

const N = noise(6262);
export const BRAID = { d0: -300, d1: 140, z0: -880, z1: 60, range: 16 };
//
const CH = [
  [-1, -860, -380, 95, 11, 0.1],
  [-1, -560, -200, 62, 9, 0.25],
  [-1, -300, -60, 40, 6, 0.4],
  [-1, -820, -260, 165, 9, 1],
  [-1, -480, -120, 115, 8, 1],
  [1, -800, -420, 40, 8, 0.15],
  [1, -700, -300, 75, 7, 1],
].map(([s, za, zb, sw, hw, age], i) => ({ s, za, zb, sw, hw, age, i, sk: 0.8 + 0.45 * hash(i, 3, 61) }));
const centre = (c, z) => {
  const u = sat((z - c.za) / (c.zb - c.za)),
    bow = Math.sin(Math.PI * Math.pow(u, c.sk));
  return -6 + (c.sw + 6) * bow + 9 * N.n2(z / 110, c.i * 7.3) * bow;
};
const margin = (z, s) =>
  3 +
  ss(40, -90, z) *
    (1 - 0.5 * ss(-700, -860, z)) *
    (4 + (s < 0 ? 20 : 10) * sat(0.5 + 1.6 * N.n2(z / 130, s * 9.7)) * (0.5 + 0.5 * ss(-150, -350, z)));

let rowZ = NaN,
  mW = 0,
  mE = 0;
const on = [];
function row(z) {
  if (z === rowZ) return;
  rowZ = z;
  on.length = 0;
  mW = margin(z, -1);
  mE = margin(z, 1);
  for (const c of CH) {
    if (z < c.za || z > c.zb) continue;
    c.c = centre(c, z);
    c.k = 1 / Math.hypot(1, (centre(c, z + 4) - centre(c, z - 4)) / 8);
    c.w = c.hw * (0.6 + 0.9 * sat(0.5 + 1.4 * N.n2(z / 90, c.i * 3.1 + 40)));
    c.b = 0.3 + 0.4 * N.n2(z / 60, c.i + 80);
    on.push(c);
  }
}
const smin = (a, b, k) => {
  const h = sat(0.5 + (0.5 * (b - a)) / k);
  return mix(b, a, h) - k * h * (1 - h);
};
const B = { d: 50, dry: 0.5, scrub: 0, swale: 0, wood: 1 };

//
export function braidAt(rd, z, half) {
  row(z);
  const s = rd < 0 ? -1 : 1,
    e = Math.abs(rd) - half;
  let d = e - (s < 0 ? mW : mE),
    bed = 1 - ss(0, 9, e),
    swale = 0,
    old = 0;
  const rag = 3 * N.n2(e / 18 + s * 50, z / 60);
  for (const c of on) {
    if (c.s !== s) continue;
    const o = (e - c.c) * c.k,
      dc = Math.abs(o) - c.w;
    if (dc > 40) {
      if (c.age < 1) d = Math.min(d, dc);
      continue;
    }
    if (c.age >= 1) {
      swale = Math.max(swale, 1 - ss(-c.w * 0.5, c.w, dc + rag));
      continue;
    }
    bed = Math.max(bed, (1 - ss(0.05, 0.5, Math.abs(o / c.w - c.b))) * (1 - c.age));
    const dd = dc + c.age * 12 * sat(0.3 + 1.6 * N.n2(e / 12, z / 40 + c.i));
    old = Math.max(old, c.age * 2 * (1 - ss(-4, 6, dd)));
    d = smin(d, dd, 8);
  }
  //
  const isl = N.n2(e / 20 + s * 70, z / 90);
  d = Math.max(d, (isl - 0.25) * 30 * ss(8, 16, e) - 4 * (1 - ss(8, 16, e))) + rag * ss(0, 6, e);
  //
  const scroll = sat(0.5 + 1.3 * N.n2((e + 0.1 * z * s) / 14 + s * 30, z / 80 + 13));
  B.d = d;
  B.swale = swale;
  B.dry = sat((1 - 0.7 * bed) * (0.5 + 0.6 * scroll) * mix(0.8, 1, ss(0, -5, d)) - 0.15 * old);
  const drift = N.n2(e / 30 + 90 + s * 9, z / 130);
  B.scrub =
    sat(
      Math.max(
        (1 - ss(3, 14, d)) * ss(-0.5, 0.2, drift + 0.1),
        0.9 * swale * ss(-0.5, 0.1, drift),
        0.6 * ss(0.25, 0.55, drift),
      ),
    ) * ss(-1, 3, d);
  //
  const mass = N.n2(e / 60 + 20 + s * 9, z / 220);
  B.wood =
    ss(4, 10, d + 6 * drift) *
    ss(20, 30, e + 20 * mass + 6 * drift - (s < 0 ? 20 : 0)) *
    (1 - 0.9 * ss(0.5, 0.8, swale));
  return B;
}

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export function braidMap(n, halfAt) {
  const o = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    const z = mix(BRAID.z0, BRAID.z1, (j + 0.5) / n),
      half = halfAt(z);
    for (let i = 0; i < n; i++) {
      const b = braidAt(mix(BRAID.d0, BRAID.d1, (i + 0.5) / n), z, half),
        k = (j * n + i) * 4;
      o[k] = u8(0.5 + 0.5 * clamp(b.d / BRAID.range, -1, 1));
      o[k + 1] = u8(b.dry);
      o[k + 2] = u8(b.scrub);
      o[k + 3] = u8(b.swale);
    }
  }
  return o;
}
