import * as PLAN from '../layout.js';
import { LEGACY_ON, GRAV, WATER, DUR, wx, wz, lf, ls, dx, dz, arc, flowRate, inBowl } from './phys-env.js';
import { fallTime } from './phys-drop.js';

const F = PLAN.FONT_PTS;

const rim = (ang, y, r) => [
  wx(F.face + r * Math.cos(ang), r * Math.sin(ang)),
  y,
  wz(F.face + r * Math.cos(ang), r * Math.sin(ang)),
];
const LIP_A = LEGACY_ON ? Math.atan2(ls(F.lip[0], F.lip[2]), lf(F.lip[0], F.lip[2]) - F.face) : 0;

export const FLANK = !LEGACY_ON
  ? null
  : arc('overflow-edge', rim(LIP_A + 0.08, 0.948, 0.79), [wx(1.37, 0.25), 0.4, wz(1.37, 0.25)], 0, 0.016, 0.5);
const MAIN = !LEGACY_ON
  ? null
  : arc(
      'overflow',
      rim(LIP_A - 0.025, 0.95, 0.79),
      [F.poolHit[0] + dx(0.02, -0.065), WATER, F.poolHit[2] + dz(0.02, -0.065)],
      0,
      0.115,
      0.4,
    );

const cut = (A, y) => {
  const T = Math.sqrt((2 * (A.from[1] - y)) / GRAV);
  return { ...A, to: [A.from[0] + A.v0[0] * T, y, A.from[2] + A.v0[2] * T], time: T };
};
export const FALLS = !LEGACY_ON ? [] : [arc('spout', F.spout, F.bowlHit, 0.05, 0.028, 0.2), MAIN, cut(FLANK, 0.47)];
export const FLANK_CUT = LEGACY_ON ? FALLS[2].time : 0;

function crown(D, rng, t, x, y, z, n, pw, put) {
  const a0 = rng() * 6.2832;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + rng() * 0.8) / n) * 6.2832,
      c = Math.cos(a),
      s = Math.sin(a),
      r0 = (0.015 + 0.04 * rng()) * pw;
    const up = pw * (0.7 + 1.5 * rng()),
      out = pw * (0.25 + 0.75 * rng());
    put(t + rng() * 0.03, x + c * r0, y + 0.004, z + s * r0, c * out, up, s * out, 0.0011 + 0.0028 * rng() ** 2.2);
  }
}

export function emitFalls(D, rng, field) {
  if (!LEGACY_ON) return;
  const [sp] = FALLS,
    bowlY = F.bowl[1];
  const poolPut = (t, x, y, z, vx, vy, vz, r) =>
    D.add(t, fallTime(y, vy, WATER), x, y, z, vx, vy, vz, r, 0.6 + 0.4 * rng());
  const bowlPut = (t, x, y, z, vx, vy, vz, r) => {
    let T = fallTime(y, vy, bowlY);
    if (
      !inBowl(x + vx * T, z + vz * T, 0.07) &&
      lf(x + vx * T, z + vz * T) > F.face &&
      field(x + vx * 0.75, z + vz * 0.75).d < -0.15
    )
      T = fallTime(y, vy, WATER);
    D.add(t, T, x, y, z, vx, vy, vz, r, 0.6 + 0.4 * rng());
  };
  for (const [S, seed, peel, u0, burst, n, pw, put, gap] of [
    [sp, 0, 200, 0.4, 36, 6, 0.7, bowlPut, 0.7],
    [MAIN, 2, 520, 0.25, 52, 7, 1.0, poolPut, 0.8],
  ]) {
    const hl = Math.hypot(S.v0[0], S.v0[2]),
      sx = -S.v0[2] / hl,
      sz = S.v0[0] / hl,
      y1 = S.to[1];
    const wait = (rate) => -Math.log(1 - rng() * 0.999) / rate;
    for (let t = -0.6; t < DUR;) {
      const fl = flowRate(t, seed);
      t += wait(peel * fl);
      const u = u0 + (0.85 - u0) * rng() ** 0.8,
        tt = u * S.time,
        o = (rng() + rng() - 1) * S.width * 0.6,
        k = 0.88 + 0.2 * rng(),
        lat = (rng() - 0.5) * 0.22 + o;
      const y = S.from[1] + S.v0[1] * tt - 0.5 * GRAV * tt * tt,
        vy = (S.v0[1] - GRAV * tt) * (0.95 + 0.1 * rng());
      D.add(
        t + tt,
        fallTime(y, vy, y1),
        S.from[0] + S.v0[0] * tt + sx * o,
        y,
        S.from[2] + S.v0[2] * tt + sz * o,
        S.v0[0] * k + sx * lat,
        vy,
        S.v0[2] * k + sz * lat,
        0.0013 + 0.0032 * rng() ** 2,
        0.7 + 0.3 * rng(),
      );
    }
    for (let t = -0.6, last = -9; t < DUR;) {
      const fl = flowRate(t - S.time, seed);
      t += wait(burst * fl);
      const o = (rng() + rng() - 1) * S.width * 0.7,
        e = (rng() - 0.5) * 0.04,
        x = S.to[0] + sx * o + sz * e,
        z = S.to[2] + sz * o - sx * e;
      const p = pw * (0.6 + 0.7 * rng() ** 1.5) * fl;
      crown(D, rng, t, x, y1, z, Math.round(n * fl * (0.5 + rng())), p, put);
      if (rng() < 0.3)
        for (let j = 0; j < 4; j++)
          put(
            t + 0.06 + j * 0.012,
            x,
            y1 + 0.005,
            z,
            (rng() - 0.5) * 0.25 + S.v0[0] * 0.4,
            p * (1.7 + 0.2 * j + 0.3 * rng()),
            (rng() - 0.5) * 0.25 + S.v0[2] * 0.4,
            0.0025 + 0.002 * rng(),
          );
      if (t - last > gap) {
        last = t + rng() * 0.3;
        D.hit(t, x, y1, z, 0.25 + 0.2 * rng());
      }
    }
  }
  for (let t = -1; t < DUR; t += 1 / 70) {
    const a = rng() * 6.2832,
      v = 1 + 1.5 * rng(),
      up = 1.5 + 2.5 * rng();
    let L = 0.02;
    while (L < 0.9 && ((up + GRAV / 7) * (1 - Math.exp(-7 * L))) / 7 - (GRAV / 7) * L > -0.01) L += 0.02;
    D.add(
      t + rng() / 70,
      L,
      MAIN.to[0],
      WATER + 0.01,
      MAIN.to[2],
      Math.cos(a) * v + MAIN.v0[0] * 2,
      up,
      Math.sin(a) * v + MAIN.v0[2] * 2,
      0.001 + 0.0006 * rng(),
      0.35,
      7,
    );
  }
  for (const [da, per] of [
    [-0.1, 0.55],
    [-0.07, 0.31],
    [0.095, 1.3],
  ]) {
    const p = rim(LIP_A + da, 0.905, 0.79);
    for (let t = -2 + rng() * per; t < DUR; t += per * (0.7 + 0.6 * rng())) {
      const T = fallTime(p[1], 0, WATER),
        o = 0.08 * rng();
      const vx = (p[0] - F.bowl[0]) * o,
        vz = (p[2] - F.bowl[2]) * o;
      D.add(t, T, p[0], p[1], p[2], vx, 0, vz, 0.0033, 1);
      const x = p[0] + vx * T,
        z = p[2] + vz * T;
      crown(D, rng, t + T, x, WATER, z, 6, 0.5, poolPut);
      if (per > 0.5) D.hit(t + T, x, WATER, z, 0.25);
    }
  }
}
