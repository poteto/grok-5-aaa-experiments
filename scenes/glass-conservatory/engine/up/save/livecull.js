import { lookAt, perspectiveRevInf, mul } from '../../math.js';

const MARGIN = 0.6;

export function liveCuller(fit) {
  const Z = fit.Z,
    rz = fit.rowZ,
    P = new Float64Array(20),
    along = new Float64Array(5);
  return {
    set(cam, aspect) {
      const m = mul(
        perspectiveRevInf(cam.fovY, aspect, cam.near || 0.05, 0, 0),
        lookAt(cam.position, cam.target, cam.up || [0, 1, 0]),
      );
      for (let k = 0; k < 5; k++) {
        const r = k < 4 ? k >> 1 : 2,
          s = k < 4 ? (k & 1 ? -1 : 1) : 1;
        let a = m[3] + s * m[r],
          b = m[7] + s * m[4 + r],
          c = m[11] + s * m[8 + r],
          d = m[15] + s * m[12 + r];
        if (k === 4) {
          a = m[3] - m[2];
          b = m[7] - m[6];
          c = m[11] - m[10];
          d = m[15] - m[14];
        }
        const l = Math.hypot(a, b, c) || 1;
        P[k * 4] = a / l;
        P[k * 4 + 1] = b / l;
        P[k * 4 + 2] = c / l;
        P[k * 4 + 3] = d / l;
        along[k] = P[k * 4] * Z[0] + P[k * 4 + 1] * Z[1] + P[k * 4 + 2] * Z[2];
      }
    },
    keeps(B, o) {
      const x = B[o],
        y = B[o + 1],
        z = B[o + 2],
        ex = B[o + 3] + MARGIN,
        ey = B[o + 4] + MARGIN,
        ez = B[o + 5] + MARGIN;
      const len = Math.max(0, 1 - (rz[0] * x + rz[1] * y + rz[2] * z + rz[3])) * fit.range;
      for (let k = 0; k < 5; k++) {
        const a = P[k * 4],
          b = P[k * 4 + 1],
          c = P[k * 4 + 2];
        const d = a * x + b * y + c * z + P[k * 4 + 3] + Math.abs(a) * ex + Math.abs(b) * ey + Math.abs(c) * ez;
        if (d < 0 && d + along[k] * len < 0) return false;
      }
      return true;
    },
  };
}
