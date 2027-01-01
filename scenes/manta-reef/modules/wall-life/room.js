import { cl, ss, blur } from './world.js';

export const LENS = 5.5;

function lensAt(W, t) {
  const s = W.shotAt(t),
    out = [[W.view(Math.max(t, s.t0 + 0.25)), 1]];
  const nx = W.shots[s.i + 1],
    pv = W.shots[s.i - 1];
  if (nx && nx.t0 - t < 3) out.push([W.view(nx.t0 + 0.25), ss(3, 0, nx.t0 - t)]);
  if (pv && t - pv.t1 < 3) out.push([W.view(pv.t1 - 0.25), ss(3, 0, t - pv.t1)]);
  return out;
}

export function keepOff(W, each, centre = 7.5, each1 = LENS - 0.3) {
  const HZ = 4,
    M = Math.round(W.T * HZ) + 1,
    O = [0, 1, 2].map(() => new Float64Array(M));
  let any = false;
  for (let m = 0; m < M; m++) {
    const t = Math.min(m / HZ, W.T - 0.02),
      P = [];
    let cx = 0,
      cy = 0,
      cz = 0;
    each(t, (x, y, z, L) => {
      P.push(x, y, z, L);
      cx += x;
      cy += y;
      cz += z;
    });
    const n = P.length / 4;
    if (!n) continue;
    cx /= n;
    cy /= n;
    cz /= n;
    let ox = 0,
      oy = 0,
      oz = 0;
    for (const [v, w] of lensAt(W, t)) {
      const c = v.p,
        dc = Math.hypot(cx - c[0], cy - c[1], cz - c[2]);
      if (dc > 25) continue;
      let ux = cx - c[0],
        uy = (cy - c[1]) * 0.5,
        uz = cz - c[2];
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      let need = 0;
      const clear = (x, y, z, R) => {
        const dx = x + ox - c[0],
          dy = y + oy - c[1],
          dz = z + oz - c[2],
          d = Math.hypot(dx, dy, dz);
        if (d < R) {
          const b = dx * ux + dy * uy + dz * uz;
          need = Math.max(need, -b + Math.sqrt(Math.max(0, b * b - d * d + R * R)));
        }
      };
      clear(cx, cy, cz, centre);
      for (let i = 0; i < P.length; i += 4) clear(P[i], P[i + 1], P[i + 2], each1);
      need = Math.min(need, 8) * w;
      ox += ux * need;
      oy += uy * need;
      oz += uz * need;
    }
    if (ox || oy || oz) {
      any = true;
      O[0][m] = ox;
      O[1][m] = oy;
      O[2][m] = oz;
    }
  }
  if (!any) return null;
  const mag = Float64Array.from(O[0], (_, m) => Math.hypot(O[0][m], O[1][m], O[2][m])),
    pick = new Int32Array(M);
  for (let m = 0; m < M; m++) {
    let b = m;
    for (let j = Math.max(0, m - 6); j <= Math.min(M - 1, m + 6); j++) if (mag[j] > mag[b]) b = j;
    pick[m] = b;
  }
  const S = O.map((A) =>
    blur(
      Float64Array.from(pick, (j) => A[j]),
      5,
      2,
    ),
  );
  return (t, o) => {
    const f = cl(t * HZ, 0, M - 1.001),
      i = f | 0,
      u = f - i;
    for (let c = 0; c < 3; c++) o[c] = S[c][i] + (S[c][i + 1] - S[c][i]) * u;
    return o;
  };
}
