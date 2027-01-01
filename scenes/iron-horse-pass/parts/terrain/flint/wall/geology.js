import { GEO, PAL } from '../kit.js';
const rad = (d) => (d * Math.PI) / 180;
const J = { a: { A: -13, B: 16 }, e: { A: 10, B: -14 } };
const setsOf = (j) => [
  [rad(90 - j.A), 1.0],
  [rad(j.B) + 0.35, 0.45],
  [rad(j.B) - 0.55, 0.2],
];
export const JOINTS = {
  a: { ...J.a, sets: setsOf(J.a), lean: Math.tan(rad(J.a.A)), cross: rad(J.a.B) },
  e: { ...(J.e || J.a), sets: setsOf(J.e || J.a), lean: Math.tan(rad((J.e || J.a).A)), cross: rad((J.e || J.a).B) },
  top: [
    [0.4, 1],
    [1.9, 0.8],
  ],
  spacing: GEO.spacing,
};
export const jointsAt = (shade) => (shade > 0.5 ? JOINTS.e : JOINTS.a);
export const ROCK = {
  fresh: [0.29, 0.283, 0.268],
  rind: [0.93, 0.9, 0.85],
  iron: [0.9, 0.76, 0.6],
  coat: [0.45 * 0.96, 0.45, 0.45 * 1.06],
  coatK: 0.55,
  streak: [0.4, 0.4 * 0.98, 0.4 * 0.95],
  lichenPale: [0.3, 0.31, 0.28],
  lichen: [0.19, 0.205, 0.11],
  lichenDark: [0.05, 0.05, 0.047],
  veg: [
    [0.045, 0.06, 0.025],
    [0.09, 0.085, 0.025],
  ],
  soil: PAL.soil,
  moss: PAL.moss,
  dike: [0.33, 0.315, 0.3],
  rough: [0.78, 0.92],
  mean: PAL.mean,
};
const ss = (a, b, v) => {
  let t = (v - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export function rockColour(age, tone, iron, out) {
  const r = ss(0.05, 0.4, age),
    c = ss(0.3, 0.85, age) * ROCK.coatK;
  for (let e = 0; e < 3; e++)
    out[e] =
      ROCK.fresh[e] *
      tone *
      (1 + (ROCK.rind[e] - 1) * r) *
      (1 + (ROCK.iron[e] - 1) * iron) *
      (1 + (ROCK.coat[e] - 1) * c);
  return out;
}
