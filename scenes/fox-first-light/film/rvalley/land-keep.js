import { FAR, INNER } from '../core/grids.js';

export const VHELD = { on: false };

function bilin(A, n, fx, fz) {
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * n + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
}

export function keepGround({ S, E, H, h0, mid, mn, msize }) {
  const F = S.far,
    TL = S.tile,
    fw = FAR.w,
    fr = FAR.n;
  const F0 = F.h.slice(),
    T0 = TL?.h ? TL.h.slice() : null,
    mid0 = mid.slice();
  const pol = (A, x, z, s = 1, c = 0) => {
    const fa = Math.min(fw - 1.001, FAR.ia(x, z)),
      fb = Math.min(fr - 1.001, FAR.ir(x, z)),
      i = fa | 0,
      j = fb | 0,
      u = fa - i,
      v = fb - j,
      k = (j * fw + i) * s + c,
      r = fw * s;
    return (A[k] * (1 - u) + A[k + s] * u) * (1 - v) + (A[k + r] * (1 - u) + A[k + r + s] * u) * v;
  };
  const farAt =
    T0 && E
      ? (x, z) =>
          x > E.x0 + 8 &&
          z > E.z0 + 8 &&
          x < E.x0 + E.S - 8 &&
          z < E.z0 + E.S - 8 &&
          Math.max(Math.abs(x), Math.abs(z)) > 180
            ? bilin(T0, TL.n, ((x - E.x0) / E.S) * TL.n - 0.5, ((z - E.z0) / E.S) * TL.n - 0.5)
            : pol(F0, x, z)
      : (x, z) => pol(F0, x, z);
  Object.assign(VHELD, { on: true, far: F0, tile: T0, farAt, height: H });
  VHELD.bind = (hf, now) => {
    VHELD.now = now;
    VHELD.height = (x, z) => {
      const e = Math.max(Math.abs(x), Math.abs(z));
      return e < 0.995 * h0 ? now(x, z) : e < INNER + 20 ? hf.sampleGrid(mid0, mn, msize, 0, 0, x, z) : farAt(x, z);
    };
    return VHELD.height;
  };
  return VHELD;
}

let spans = null,
  asked = -1e9;
export function closeShot(F, f) {
  if (!F || !Number.isFinite(f.time)) return false;
  const now = performance.now();
  if (!spans || now - asked > 2000) {
    asked = now;
    spans = (F.shots || []).map((s) => [
      s.t0,
      s.t1,
      /stalk|listen|catch/i.test(s.id || '') || (!s.establish && s.cam.fovY < 16),
    ]);
  }
  for (const [a, b, close] of spans) if (f.time >= a && f.time < b) return close;
  return false;
}
