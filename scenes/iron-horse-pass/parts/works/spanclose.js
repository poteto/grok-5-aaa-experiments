import { MAT, SHAPE, CL, nrm, cross, mad, rng } from './kit.js';
export function closeView(K) {
  const D = K.D;
  if (D.lowView === 0) return null;
  return { s0: D.low0 ?? K.X0 - 5, s1: D.low1 ?? K.T0 + 14 };
}
const isStick = (p) => p.mat === MAT.WOOD && p.role && !p.of && (p.shape === SHAPE.BOX || p.shape === SHAPE.TIE);
const inView = (K, p, down = -20) => p.s > K.cv.s0 && p.s < K.cv.s1 && p.c[1] - K.Y(p.s) > down;
export function dressClose(K) {
  if (!K.cv) return;
  const R = rng(7713);
  for (const p of K.W.parts) {
    if (!isStick(p) || !inView(K, p)) continue;
    if (p.role === 'decktie') {
      const e = R.s(0.07) + (R() < 0.08 ? 0.1 : 0);
      p.L += e;
      p.c = mad(p.o, p.ax, p.L / 2);
      p.hz *= R.r(0.93, 1.08);
      p.shape = SHAPE.BOX;
    } else if (p.shape === SHAPE.TIE && p.cl === CL.MAIN && p.L > 1.2 && p.env && (p.env.truss || p.env.tower))
      p.shape = SHAPE.BOX;
  }
}
export function loosenClose(K) {
  const k = K.D.loosen ?? 1;
  if (!K.cv || !k) return;
  const LOOSE = {
    brace: 1,
    sway: 1,
    girt: 0.8,
    sash: 0.8,
    batter: 0.6,
    post: 0.6,
    sill: 0.7,
    cap: 0.6,
    knee: 0.8,
    strut: 0.8,
    diagonal: 0.6,
    stringer: 0.5,
    corbel: 0.5,
  };
  for (const p of K.W.parts) {
    const w = LOOSE[p.role] * k;
    if (!w || !isStick(p) || p.onto || p.ply || p.L < 1.2 || !inView(K, p)) continue;
    const R = rng(Math.floor(p.seed * 1e7) + Math.round(p.L * 100));
    p.low = 1;
    const g = 1 + R.s(0.07) * w;
    if (p.flat) p.hz *= g;
    else {
      p.hy *= g;
      p.hz *= 1 + R.s(0.06) * w;
    }
    if (p.flat && !p.twin && !p.spliced) {
      const ax = nrm(mad(p.ax, p.az, R.s(0.012) * w));
      p.ax = ax;
      p.az = cross(ax, p.ay);
      p.o = mad(p.c, ax, -p.L / 2);
    }
    if (p.L > 2.5) {
      const b = w,
        down = Math.abs(p.ax[1]) < 0.3 ? -0.6 * b : 0;
      p.sagBow = [R.s(b) + p.ay[1] * down, (R() < 0.5 ? -1 : 1) * R.r(0.5, 1) * b + p.az[1] * down];
    }
  }
}
