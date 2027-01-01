//
//
//
import { clamp, ih, vn, ss } from '../snoise.js';

//
export const CASTS = {
  gold: [0.0, 0.04, 1.04, 0.4, 0.0],
  green: [-0.5, 0.06, 1.02, 0.08, -0.5],
  straw: [-0.35, 0.2, 1.1, 0.16, -0.4],
  ochre: [0.4, 0.06, 0.92, 0.22, 0.5],
  rust: [0.75, 0.0, 0.96, 0.14, 0.8],
};
//
//
export const CAST = { own: 0.35, stray: 0.18, cell: 0.08, hold: -0.8, far: -0.2 };

//
//
const NEAR = 'ogcrso' + 'sgc' + 'orso' + 'cgosr' + 'sogorc' + 'oco';
const RIBS = 'or' + 'sg' + 'co' + 'rc' + 'og' + 'cs' + 'go' + 'oc';
const KEY = { o: 'gold', g: 'green', s: 'straw', c: 'ochre', r: 'rust' };
const NAMES = Object.keys(CASTS);

function draw(u) {
  let tot = 0;
  for (const n of NAMES) tot += CASTS[n][3];
  let x = u * tot;
  for (const n of NAMES) {
    x -= CASTS[n][3];
    if (x <= 0) return n;
  }
  return 'gold';
}

//
const even = (i, j) => {
  const x = i * 0.7548776662 + j * 0.569840291 + 0.12 * ih(i, j, 1504);
  return x - Math.floor(x);
};

//
//
export function standCast(c, eye) {
  if (c.cast) return c.cast;
  let n;
  if (c.stand >= 1 && c.stand <= NEAR.length) n = KEY[NEAR[c.stand - 1]];
  else if (c.stand >= 40 && c.stand < 40 + RIBS.length) n = KEY[RIBS[c.stand - 40]];
  else if (c.stand) n = draw(even(c.stand, 0));
  else {
    const dx = c.x - eye[0],
      dz = c.z - eye[2],
      r = Math.max(80, Math.hypot(dx, dz));
    const u = Math.atan2(dz, dx) / CAST.cell + 0.35 * vn(c.x / 30, c.z / 30, 1502),
      v = Math.log(r) / 0.2 + 0.3 * vn(c.x / 40, c.z / 40, 1503);
    n = draw(even(Math.floor(u), Math.floor(v)));
  }
  return (c.cast = n);
}

//
export function treeCast(t, eye, hue = 0.5, k = 1) {
  const c = t.c,
    name = standCast(c, eye);
  let C = CASTS[name];
  const a = ih(t.key, 1, 1505),
    b = ih(t.key, 2, 1505),
    d = ih(t.key, 3, 1505),
    e = ih(c.id, 4, 1505);
  //
  if (a < CAST.stray) {
    const o = t.h < 8 && b < 0.3 ? 'green' : NAMES[1 + (((b * 4) | 0) % 4)];
    C = CASTS[o === name ? 'gold' : o];
  }
  const own = CAST.own * ((d - 0.5) * 1.4 + (e - 0.5) * 0.8);
  //
  const far = ss(300, 600, Math.hypot(t.x - eye[0], t.z - eye[2]));
  const s = clamp((C[0] + own) * (1 - 0.4 * far) - CAST.hold * (hue - 0.5) + CAST.far * far, -1, 1);
  return [
    s * k,
    Math.max(0, C[1] + 0.03 * (ih(t.key, 5, 1505) - 0.5)) * k,
    1 + (C[2] - 1 + 0.16 * (ih(t.key, 6, 1505) - 0.5)) * k,
  ];
}

//
const MEAN = NAMES.reduce((s, n) => s + CASTS[n][4] * CASTS[n][3], 0) / NAMES.reduce((s, n) => s + CASTS[n][3], 0);
export const farCast = (c, eye, k = 1) => (CASTS[standCast(c, eye)][4] - MEAN + 0.2 * (ih(c.id, 4, 1505) - 0.5)) * k;
