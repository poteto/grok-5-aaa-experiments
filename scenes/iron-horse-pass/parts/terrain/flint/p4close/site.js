//
import { trainCap, CLOSE_FOOT, SEAM4, SEAM_TOL, SEAM_OUT } from '../p4/plan.js';
export { trainCap, CLOSE_FOOT, SEAM4, SEAM_TOL, SEAM_OUT };

//
export const FA = { o: [-68, 0, 37], az: 76 },
  FE = { o: [-56.5, 0, 30.5], az: 40 };
const D = Math.PI / 180;
export function at(s, y, w = 0, F = FA) {
  const nx = Math.cos(F.az * D),
    nz = Math.sin(F.az * D);
  return [+(F.o[0] + nz * s + nx * w).toFixed(2), y, +(F.o[2] - nx * s + nz * w).toFixed(2)];
}
export const xz = (s, w = 0, F = FA) => {
  const p = at(s, 0, w, F);
  return [p[0], p[2]];
};

//
export const RIM = [
  [-93, 42.6],
  [-84, 41.2],
  [-76, 39.4],
  [-68, 37.6],
  [-62, 36.2],
  [-58, 33.2],
  [-54.5, 28.4],
  [-51, 23.5],
  [-48.5, 18.5],
];

function line(P) {
  const acc = [0];
  for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = acc[acc.length - 1];
  const so = (x, z, out = [0, 0]) => {
    let best = 1e18;
    for (let q = 0; q < P.length - 1; q++) {
      const [ax, az] = P[q],
        [bx, bz] = P[q + 1],
        dx = bx - ax,
        dz = bz - az,
        l = acc[q + 1] - acc[q];
      const t = Math.max(
        q === 0 ? -1e9 : 0,
        Math.min(q === P.length - 2 ? 1e9 : 1, ((x - ax) * dx + (z - az) * dz) / (l * l)),
      );
      const px = ax + dx * t - x,
        pz = az + dz * t - z,
        d = px * px + pz * pz;
      if (d < best) {
        best = d;
        out[0] = acc[q] + t * l;
        out[1] = (dx * (z - az) - dz * (x - ax) >= 0 ? 1 : -1) * Math.sqrt(d);
      }
    }
    return out;
  };
  //
  const pt = (s) => {
    let q = 0;
    while (q < P.length - 2 && acc[q + 1] < s) q++;
    const a = P[q],
      b = P[q + 1],
      l = acc[q + 1] - acc[q],
      t = (s - acc[q]) / l,
      dx = (b[0] - a[0]) / l,
      dz = (b[1] - a[1]) / l;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -dz, dx];
  };
  return { acc, len, so, pt };
}
const rimL = line(RIM);
export const LEN = rimL.len,
  rimSO = rimL.so,
  rimAt = rimL.pt;

//
export const SEAMLINE = SEAM4.map((p) => [p[0], p[2]]);
export const SEAML = line(SEAMLINE);
export const FOOT = SEAM4.map((p, i) => [+SEAML.acc[i].toFixed(2), p[1]]);
export const footAt = (s) => {
  if (s <= 0) return FOOT[0][1];
  for (let i = 1; i < FOOT.length; i++)
    if (s <= FOOT[i][0])
      return FOOT[i - 1][1] + ((FOOT[i][1] - FOOT[i - 1][1]) * (s - FOOT[i - 1][0])) / (FOOT[i][0] - FOOT[i - 1][0]);
  return FOOT[FOOT.length - 1][1];
};
const tmp = [0, 0];
export const footXZ = (x, z) => footAt(SEAML.so(x, z, tmp)[0]);

//
export const capAt = (x, z, slack = 0) => trainCap(x, z) + slack;
//
export const BACK = (x) => (x < -60 ? 22.6 - (x + 86) * 0.18 : Math.max(16.5, 17.9 - (x + 60) * 0.15));
