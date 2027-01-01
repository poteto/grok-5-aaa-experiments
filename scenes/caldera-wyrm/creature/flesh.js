import { BONES, BI } from './rig.js';
import { DIR } from './skel.js';
import { clamp, ss } from './m.js';
import { tissue } from './phys-tissue.js';
import { bindAnim, aero } from './phys-aero.js';
import { bodyFollow } from './body-follow.js';

export const NFLESH = 32;
const HZ = 30;
export function createFlesh(A, duration, NCH) {
  const t0 = -1,
    N = Math.ceil((duration + 2) * HZ),
    dt = 1 / HZ;
  const X = new Float32Array(BONES.length * 8),
    ch = new Float32Array(NCH);
  const drive = new Float32Array(N * 12);
  const ang = (a, b) => {
    const ja = a * 8,
      da = DIR[a],
      qax = X[ja],
      qay = X[ja + 1],
      qaz = X[ja + 2],
      qaw = X[ja + 3];
    const tax = 2 * (qay * da[2] - qaz * da[1]),
      tay = 2 * (qaz * da[0] - qax * da[2]),
      taz = 2 * (qax * da[1] - qay * da[0]);
    const ax = da[0] + qaw * tax + qay * taz - qaz * tay,
      ay = da[1] + qaw * tay + qaz * tax - qax * taz,
      az = da[2] + qaw * taz + qax * tay - qay * tax;
    const jb = b * 8,
      db = DIR[b],
      qbx = X[jb],
      qby = X[jb + 1],
      qbz = X[jb + 2],
      qbw = X[jb + 3];
    const tbx = 2 * (qby * db[2] - qbz * db[1]),
      tby = 2 * (qbz * db[0] - qbx * db[2]),
      tbz = 2 * (qbx * db[1] - qby * db[0]);
    const bx = db[0] + qbw * tbx + qby * tbz - qbz * tby,
      by = db[1] + qbw * tby + qbz * tbx - qbx * tbz,
      bz = db[2] + qbw * tbz + qbx * tby - qby * tbx;
    return Math.acos(clamp(ax * bx + ay * by + az * bz, -1, 1));
  };
  const hL = BI.humerusL,
    fL = BI.forearmL,
    tL = BI.thighL,
    sL = BI.shinL;
  const hR = BI.humerusR,
    fR = BI.forearmR,
    tR = BI.thighR,
    sR = BI.shinR;
  const n2 = BI.neck2,
    n6 = BI.neck6;
  for (let i = 0; i < N; i++) {
    const t = t0 + i * dt;
    A.sample(t, X, ch);
    const g = clamp(ch[9]),
      o = i * 12,
      open = 1 - ch[3];
    let load = clamp(ch[0], 0, 1.4) * open,
      elbow = ss(0.6, 1.8, ang(hL, fL)),
      knee = ss(0.9, 2.0, ang(tL, sL));
    drive[o] = load + 0.35 * g;
    drive[o + 1] = 0.7 * load + 0.5 * elbow + 0.3 * g;
    drive[o + 2] = 0.6 * load + 0.6 * g;
    drive[o + 3] = g * (0.5 + 0.7 * knee) + 0.2 * knee;
    load = clamp(ch[1], 0, 1.4) * open;
    elbow = ss(0.6, 1.8, ang(hR, fR));
    knee = ss(0.9, 2.0, ang(tR, sR));
    drive[o + 4] = load + 0.35 * g;
    drive[o + 5] = 0.7 * load + 0.5 * elbow + 0.3 * g;
    drive[o + 6] = 0.6 * load + 0.6 * g;
    drive[o + 7] = g * (0.5 + 0.7 * knee) + 0.2 * knee;
    drive[o + 8] = ss(0.05, 0.4, ang(n2, n6));
    drive[o + 9] = g;
  }
  const out = new Float32Array(N * NFLESH),
    TS = tissue(A, duration);
  bindAnim(A, duration);
  const BF = bodyFollow(A, duration);
  BF.shapeAero(aero());
  for (let i = 0; i < N; i++) {
    const T = TS.at(t0 + i * dt),
      o = i * NFLESH;
    out.set(T.subarray(0, 12), o);
    out.set(T.subarray(12, 16), o + 24);
    BF.writeFlesh(t0 + i * dt, out.subarray(o, o + NFLESH));
    for (let j = 0; j < 4; j++) out[o + 28 + j] = T[17 + j * 2];
    for (let s = 0; s < 2; s++) {
      const hind = T[17 + s * 2],
        fore = T[21 + s * 2];
      drive[i * 12 + s * 4 + 3] = Math.max(
        drive[i * 12 + s * 4 + 3] * 0.6,
        Math.min(1.3, 0.4 * drive[i * 12 + 9] + 0.7 * hind),
      );
      drive[i * 12 + s * 4 + 1] += 0.6 * fore;
    }
  }
  const sm = new Float32Array(12);
  for (let i = 0; i < N; i++) {
    for (let c = 0; c < 12; c++) sm[c] += (drive[i * 12 + c] - sm[c]) * (i ? 0.25 : 1);
    out.set(sm.subarray(0, 8), i * NFLESH + 12);
    out[i * NFLESH + 20] = sm[8];
    out[i * NFLESH + 21] = sm[9];
  }
  return (t, o) => {
    const x = clamp((t - t0) * HZ, 0, N - 1.001),
      i = x | 0,
      u = x - i;
    for (let c = 0; c < NFLESH; c++) o[c] = out[i * NFLESH + c] + (out[(i + 1) * NFLESH + c] - out[i * NFLESH + c]) * u;
    return o;
  };
}
