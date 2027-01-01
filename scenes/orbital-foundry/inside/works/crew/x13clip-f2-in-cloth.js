import { BI } from './rig.js';
import { BIND } from './skel.js';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const GAP = 0.25,
  MAX = 0.024;
const at = (M, b, p) => {
  const o = b * 12;
  return [
    M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3],
    M[o + 4] * p[0] + M[o + 5] * p[1] + M[o + 6] * p[2] + M[o + 7],
    M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2] + M[o + 11],
  ];
};
const bone = (s) => BI['thigh' + s + '2'] ?? BI['thigh' + s];
export function clothFix(fig) {
  if (!fig.extras.some((e) => /gear-b-/.test(e.mesh.name || ''))) return fig;
  const sk = fig.skinned,
    P = sk.P,
    isF = new Uint8Array(sk.m);
  if (sk.F) for (const v of sk.F.v) isF[v / 3] = 1;
  const V = [],
    W = [],
    S = [];
  for (let k = 0; k < sk.m; k++) {
    if (isF[k]) continue;
    const x = P[k * 3],
      y = P[k * 3 + 1];
    const w = ss(0.9, 0.8, y) * ss(0.5, 0.62, y) * ss(0.0, 0.03, Math.abs(x));
    if (w > 0.01) {
      V.push(k * 3);
      W.push(w);
      S.push(x > 0 ? 0 : 1);
    }
  }
  const prev = sk.post,
    bL = bone('L'),
    bR = bone('R');
  sk.post = (O, st) => {
    if (prev) prev(O, st);
    const kL = at(st.M, bL, BIND.shinL),
      kR = at(st.M, bR, BIND.shinR);
    const g = ss(0.06, -0.06, kL[0]);
    if (g <= 0) return;
    const H = [at(st.M, bL, BIND.thighL), at(st.M, bR, BIND.thighR)],
      K = [kL, kR];
    const A = H.map((h, i) => {
      const d = [K[i][0] - h[0], K[i][1] - h[1], K[i][2] - h[2]],
        l = Math.hypot(...d);
      return d.map((v) => v / l);
    });
    for (let j = 0; j < V.length; j++) {
      const o = V[j],
        s = S[j],
        q = 1 - s,
        x = O[o],
        y = O[o + 1],
        z = O[o + 2];
      const c = (i) => {
        const h = H[i],
          a = A[i],
          t = Math.max(0, Math.min(0.45, (x - h[0]) * a[0] + (y - h[1]) * a[1] + (z - h[2]) * a[2]));
        return [h[0] + a[0] * t, h[1] + a[1] * t, h[2] + a[2] * t];
      };
      const c0 = c(s),
        c1 = c(q);
      let nx = c1[0] - c0[0],
        ny = c1[1] - c0[1],
        nz = c1[2] - c0[2];
      const d = Math.hypot(nx, ny, nz);
      if (d >= GAP || d < 1e-4) continue;
      nx /= d;
      ny /= d;
      nz /= d;
      const r = (x - c0[0]) * nx + (y - c0[1]) * ny + (z - c0[2]) * nz;
      const over = r - d / 2 + 0.01;
      if (over <= 0) continue;
      const m = MAX * (1 - Math.exp(-over / (MAX * 1.5))) * W[j] * g * ss(GAP, GAP - 0.05, d);
      O[o] -= nx * m;
      O[o + 1] -= ny * m;
      O[o + 2] -= nz * m;
    }
  };
  return fig;
}
