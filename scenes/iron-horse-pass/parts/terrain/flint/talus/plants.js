import { clamp, mix, norm, cross, dot, mix3, mul3, add, perp } from './util.js';
export const LIGHT = { gain: 2.0, sun: 0.95, amb: 0.9, tint: [1.0, 0.95, 0.95] };
export const LOOK = {
  tussock: [0.165, 0.142, 0.09],
  green: [0.1, 0.108, 0.055],
  olive: [0.07, 0.08, 0.04],
  red: [0.135, 0.07, 0.044],
  soil: [0.12, 0.102, 0.08],
  worn: [0.15, 0.132, 0.112],
  duff: [0.08, 0.062, 0.045],
  gold: [0.15, 0.11, 0.05],
};
export async function loadLook() {
  const L = { ...LOOK };
  try {
    const F = await import('../../floorshade.js');
    if (F.LOOK) for (const k in LOOK) if (Array.isArray(F.LOOK[k])) L[k] = F.LOOK[k];
  } catch (e) {}
  return L;
}
export class Foliage {
  constructor(G, L) {
    this.G = G;
    this.L = L;
    G.gain = 1;
    G.rough = 1;
    G.cav = 1;
    this.u = perp(L);
    this.c = [0, 0, 0];
    this.shade = 1;
    this.open = 1;
  }
  put(x, y, z, nx, ny, nz, col, k, R, A) {
    const G = this.G,
      L = this.L,
      g = LIGHT.gain * k,
      T = LIGHT.tint;
    const nl = clamp((R * LIGHT.sun * this.shade) / LIGHT.gain, 0.03, 0.98);
    const d = nx * L[0] + ny * L[1] + nz * L[2];
    let tx = nx - L[0] * d,
      ty = ny - L[1] * d,
      tz = nz - L[2] * d,
      tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl < 1e-3) {
      tx = this.u[0];
      ty = this.u[1];
      tz = this.u[2];
      tl = 1;
    }
    const s = Math.sqrt(1 - nl * nl) / tl,
      c = this.c;
    c[0] = col[0] * T[0] * g;
    c[1] = col[1] * T[1] * g;
    c[2] = col[2] * T[2] * g;
    const bn = G.bn;
    bn[0] = nx * 0.5;
    bn[1] = 0.6 + ny * 0.4;
    bn[2] = nz * 0.5;
    const bl = 1 / Math.sqrt(bn[0] * bn[0] + bn[1] * bn[1] + bn[2] * bn[2]);
    bn[0] *= bl;
    bn[1] *= bl;
    bn[2] *= bl;
    return G.v(
      x,
      y,
      z,
      L[0] * nl + tx * s,
      L[1] * nl + ty * s,
      L[2] * nl + tz * s,
      c,
      1,
      clamp((A * this.open) / 1.3),
      1,
    );
  }
  R(n, e) {
    const L = this.L,
      ndl = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
    return (0.75 * clamp(ndl * 0.9 + 0.3) + 0.22) * mix(0.35, 1.25, e);
  }
  spray(b, d, pn, len, w, n, col, k, e) {
    let s = cross(d, pn);
    const sl = Math.sqrt(dot(s, s));
    s = sl < 1e-3 ? perp(d) : mul3(s, 1 / sl);
    const R = this.R(n, e),
      A = mix(0.5, 1.25, e),
      G = this.G;
    const mx = b[0] + d[0] * len * 0.4,
      my = b[1] + d[1] * len * 0.4,
      mz = b[2] + d[2] * len * 0.4;
    const a = this.put(b[0], b[1], b[2], n[0], n[1], n[2], col, k * 0.8, R * 0.8, A * 0.9);
    this.put(mx + s[0] * w, my + s[1] * w, mz + s[2] * w, n[0], n[1], n[2], col, k, R, A);
    this.put(b[0] + d[0] * len, b[1] + d[1] * len, b[2] + d[2] * len, n[0], n[1], n[2], col, k * 1.15, R * 1.1, A);
    this.put(mx - s[0] * w, my - s[1] * w, mz - s[2] * w, n[0], n[1], n[2], col, k, R, A);
    G.t(a, a + 1, a + 2);
    G.t(a, a + 2, a + 3);
  }
}
export const foliageAmb = () => (1.3 * LIGHT.amb) / LIGHT.gain;
const BARK = [0.09, 0.08, 0.07];
export function conifer(F, r, p, S, away = [0, 0]) {
  const col = [0.035, 0.052, 0.028],
    tiers = Math.round(5 + S),
    R0 = S * 0.2;
  F.G.tube(
    [
      [p[0], p[1] - 0.5, p[2]],
      [p[0] + away[0] * S * 0.06, p[1] + S, p[2] + away[1] * S * 0.06],
    ],
    [S * 0.025, 0.03],
    mul3(BARK, 1.5),
    4,
    0.7,
  );
  for (let i = 0; i < tiers; i++) {
    const f = 0.15 + (0.85 * i) / tiers,
      y = p[1] + S * f,
      rad = R0 * (1 - f * 0.9) * r.range(0.8, 1.15),
      cx = p[0] + away[0] * S * 0.06 * f,
      cz = p[2] + away[1] * S * 0.06 * f;
    const nb = 7,
      a0 = r() * 6.28;
    for (let k = 0; k < nb; k++) {
      const a = a0 + (k / nb) * 6.283,
        ca = Math.cos(a),
        sa = Math.sin(a),
        l = rad * r.range(0.8, 1.2) + 0.2;
      F.spray(
        [cx, y + 0.3, cz],
        norm([ca, -0.35, sa]),
        [0, 1, 0],
        l,
        l * 0.45,
        norm([ca, 0.7, sa]),
        col,
        r.range(0.85, 1.2),
        0.5 + 0.5 * f,
      );
      F.spray(
        [cx, y + 0.3, cz],
        norm([ca, -0.5, sa]),
        [-sa, 0, ca],
        l * 0.9,
        l * 0.3,
        norm([ca, 0.5, sa]),
        col,
        0.9,
        0.4 + 0.5 * f,
      );
    }
  }
}
