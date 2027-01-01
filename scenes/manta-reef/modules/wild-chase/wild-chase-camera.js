import { createTimeline } from '../../engine/timeline.js';
import { SHOTS, FILM } from './wild-chase-track.js';

function baked(S) {
  const A = S.k,
    n = A.length / 6 - 1,
    rate = n / (S.t1 - S.t0);
  return (l) => {
    const q = l * rate,
      o = new Array(6);
    if (q < 0 || q > n) {
      const i = q < 0 ? 0 : n,
        j = q < 0 ? 1 : n - 1,
        e = q < 0 ? -q : q - n;
      for (let c = 0; c < 6; c++) o[c] = A[6 * i + c] + (A[6 * i + c] - A[6 * j + c]) * e;
      o[5] = Math.max(1, o[5]);
    } else {
      const i = Math.min(n - 1, Math.floor(q)),
        u = q - i;
      for (let c = 0; c < 6; c++) {
        const g = (j) => (j < 0 ? 2 * A[c] - A[6 + c] : j > n ? 2 * A[6 * n + c] - A[6 * n - 6 + c] : A[6 * j + c]);
        const p = g(i - 1),
          a = g(i),
          b = g(i + 1),
          d = g(i + 2);
        o[c] = a + 0.5 * u * (b - p + u * (2 * p - 5 * a + 4 * b - d + u * (3 * (a - b) + d - p)));
      }
    }
    const cp = Math.cos(o[4]),
      position = [o[0], o[1], o[2]];
    return {
      position,
      target: [o[0] + Math.sin(o[3]) * cp * o[5], o[1] + Math.sin(o[4]) * o[5], o[2] - Math.cos(o[3]) * cp * o[5]],
      fovY: S.fov,
      focusDistance: o[5],
    };
  };
}
export const chaseShots = () => ({
  duration: 36,
  loop: false,
  shots: SHOTS.map((S) => ({ id: S.id, start: S.t0, end: S.t1, at: baked(S) })),
  stills: SHOTS.map((S) => ({ name: S.id, t: S.still ?? (S.t0 + S.t1) / 2 })),
  info: { ...FILM },
});
let TL = null;
export function chaseTimeline(home) {
  return (TL ||= createTimeline(chaseShots()));
}
