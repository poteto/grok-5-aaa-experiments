import { Rng, hash, noise, fbm, sat, sstep, clamp } from '../corals/util.js';

const unit = (a) => {
  const l = Math.hypot(...a);
  return a.map((v) => v / l);
};
export const KEY = unit([0.78, 0.58, -0.22]);
export const KEY_E = unit([-0.7, 0.62, 0.35]);
export const MID = 4;
export const keyAt = (x) => (x > MID ? KEY_E : KEY);

import { SHADES, ACCENTS } from '../material/coral/stand.js';
const shade = (k) => {
  const [, u, v, l] = SHADES[k];
  return [u, v, l, u * 0.5, v * 0.5];
};
const accent = (k) => {
  const [u, v, t] = ACCENTS[k];
  return [0.68 + (u - 0.68) * 0.8, -0.73 + (v + 0.73) * 0.8, 0.2, t[0], t[1]];
};
export const PIG = [
  shade(0),
  shade(3),
  shade(4),
  shade(3),
  shade(2),
  shade(1),
  shade(1),
  shade(4),
  shade(0),
  accent(0),
];

export const LEADS = [
  ['stag', 1.6, [0, 8, 1, 6, 7, 1]],
  ['corymb', 1.3, [6, 0, 7, 1, 5, 6, 9, 8]],
  ['heads', 1.3, [4, 0, 5, 3, 1, 2]],
  ['bush', 0.9, [7, 1, 8, 6, 2]],
  ['plates', 0.8, [7, 1, 2, 0, 5]],
  ['sponge', 0.6, [1, 2, 7]],
];

const CELL = 3.6;
const cache = new Map();
function stand(i, j, k) {
  const id = hash(i, j, k + 911);
  let s = cache.get(id);
  if (s) return s;
  const r = new Rng(id);
  let w = 0;
  for (const L of LEADS) w += L[1];
  let q = r.next() * w,
    lead = LEADS[0];
  for (const L of LEADS) {
    q -= L[1];
    if (q <= 0) {
      lead = L;
      break;
    }
  }
  s = {
    id,
    lead: lead[0],
    pig: r.pick(lead[2]),
    alt: r.pick([0, 1, 2, 8, 4, 5, 6, 7, 9]),
    clone: 100000 + (id % 4000000),
    habit: r.next(),
    size: r.range(0.8, 1.25),
    x: (i + 0.15 + 0.7 * r.next()) * CELL,
    y: (j + 0.15 + 0.7 * r.next()) * CELL,
    z: (k + 0.15 + 0.7 * r.next()) * CELL,
  };
  cache.set(id, s);
  return s;
}

const NB = new Array(27).fill(null);
let ni = NaN,
  nj = NaN,
  nk = NaN;

export function standAt(x, y, z) {
  const wx = x + 0.9 * noise(x * 0.4 + 3, y * 0.4, z * 0.4),
    wy = y + 0.7 * noise(x * 0.4, y * 0.4 + 7, z * 0.4),
    wz = z + 0.9 * noise(x * 0.4, y * 0.4, z * 0.4 + 5);
  const i = Math.floor(wx / CELL),
    j = Math.floor(wy / CELL),
    k = Math.floor(wz / CELL);
  let d1 = 1e9,
    d2 = 1e9,
    best = null;
  if (i !== ni || j !== nj || k !== nk) {
    let q = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) NB[q++] = stand(i + a, j + b, k + c);
    ni = i;
    nj = j;
    nk = k;
  }
  let lim = Infinity;
  for (let q = 0; q < 27; q++) {
    const s = NB[q],
      dx = s.x - wx,
      dy = (s.y - wy) * 1.15,
      dz = s.z - wz;
    if (dx * dx + dy * dy + dz * dz > lim) continue;
    const d = Math.hypot(dx, dy, dz);
    if (d < d1) {
      d2 = d1;
      d1 = d;
      best = s;
    } else if (d < d2) d2 = d;
    lim = d2 * d2 * (1 + 1e-9) + 1e-9;
  }
  return { s: best, edge: sat((d2 - d1) / 1.2) };
}

export function lush(x, y, z, ny, form, open) {
  const n = fbm(x * 0.2 + 17, y * 0.26, z * 0.2, 2) * 2.6;
  return sstep(-1.3, -0.45, n + 0.3 * form + 0.3 * (ny - 0.1) + 1.0 * (open - 0.42));
}

export function paintRecords(recs, morph, D, from, count, STRIDE, CW, formOf) {
  if (CW !== 32) return;
  for (let i = from; i < count; i++) {
    const o = i * STRIDE,
      code = D[o + 31];
    if (code < 1) continue;
    const g = clamp(D[o + 34] || 1, 0.7, 1.15),
      b = i * CW;
    if (Math.abs(g - 1) < 1e-3) continue;
    const t = -Math.log(g);
    for (const q of [8, 12]) for (let a = 0; a < 3; a++) recs[b + q + a] = Math.max(0.05, recs[b + q + a] + t);
    if (recs[b + 21] > 0) for (let a = 0; a < 3; a++) recs[b + 20 + a] = Math.max(0.05, recs[b + 20 + a] + t * 0.5);
    for (let a = 0; a < 3; a++) recs[b + 16 + a] *= Math.sqrt(g);
  }
}

export function openness(rock, x, y, z, nx, ny, nz) {
  const a = sat(rock(x + nx * 1.5, y + ny * 1.5, z + nz * 1.5) / 1.5);
  const b = sat(rock(x + nx * 3, y + ny * 3 + 0.8, z + nz * 3) / 2.8);
  const up = sat(rock(x + nx * 1.2, y + ny * 1.2 + 3, z + nz * 1.2) / 2.2);
  return 0.3 * a + 0.4 * b + 0.3 * up;
}

export function keyVis(rock, x, y, z, nx, ny, nz) {
  const KEY = keyAt(x);
  let t = 0.6,
    v = 1;
  const sx = x + nx * 0.4,
    sy = y + ny * 0.4,
    sz = z + nz * 0.4;
  for (let s = 0; s < 6; s++) {
    const d = rock(sx + KEY[0] * t, sy + KEY[1] * t, sz + KEY[2] * t);
    v = Math.min(v, (d * 2.5) / t + 0.2);
    if (v <= 0) return 0;
    t += clamp(d, 0.5, 2);
  }
  return sat(v);
}
