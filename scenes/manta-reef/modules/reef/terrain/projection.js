import { TILE } from './splats.js';

export const AX = [
  [1.0, 0.0, 0.0],
  [0.0, 1.0, 0.0],
  [0.0, 0.0, 1.0],
  [0.57735, 0.57735, 0.57735],
  [0.57735, 0.57735, -0.57735],
  [0.57735, -0.57735, 0.57735],
  [-0.57735, 0.57735, 0.57735],
];
export const TU = [
  [-0.0, 0.94674, 0.32199],
  [-0.97257, 0.0, -0.23263],
  [-0.5697, -0.82185, 0.0],
  [-0.55036, -0.24715, 0.79751],
  [0.18998, -0.78269, -0.59271],
  [-0.55753, -0.79536, -0.23783],
  [-0.20807, 0.57973, -0.7878],
];
export const TV = [
  [0.0, -0.32199, 0.94674],
  [-0.23263, 0.0, 0.97257],
  [0.82185, -0.5697, 0.0],
  [0.60313, -0.77819, 0.17506],
  [-0.79409, 0.23252, -0.56157],
  [0.59651, -0.18458, -0.78109],
  [-0.78954, -0.57496, -0.21458],
];
export const WARP = 0.6;

const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function colonyMap(colonies, macro) {
  const G = 128,
    map = new Int16Array(G * G).fill(-1);
  colonies.forEach((c, i) => {
    const r = (c.rad * 0.95) / TILE,
      n = Math.ceil(r * G);
    const cx = Math.floor(c.x * G),
      cy = Math.floor(c.y * G);
    for (let j = -n; j <= n; j++)
      for (let k = -n; k <= n; k++) {
        const dx = (cx + k + 0.5) / G - c.x,
          dy = (cy + j + 0.5) / G - c.y;
        if (dx * dx + dy * dy < r * r) map[((cy + j) & (G - 1)) * G + ((cx + k) & (G - 1))] = i;
      }
  });
  const m = new Float64Array(4);
  const macroN = (x, y, z) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z);
    let u = x - ix,
      v = y - iy,
      w = z - iz;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const x0 = (ix & 31) * 4,
      x1 = ((ix + 1) & 31) * 4,
      y0 = (iy & 31) * 128,
      y1 = ((iy + 1) & 31) * 128,
      z0 = (iz & 31) * 4096,
      z1 = ((iz + 1) & 31) * 4096;
    for (let j = 0; j < 4; j++) {
      const a = macro[z0 + y0 + x0 + j],
        b = macro[z0 + y1 + x0 + j],
        c = macro[z1 + y0 + x0 + j],
        d = macro[z1 + y1 + x0 + j];
      const p = a + (macro[z0 + y0 + x1 + j] - a) * u,
        q = b + (macro[z0 + y1 + x1 + j] - b) * u;
      const r = c + (macro[z1 + y0 + x1 + j] - c) * u,
        s = d + (macro[z1 + y1 + x1 + j] - d) * u;
      const e = p + (q - p) * v,
        f = r + (s - r) * v;
      m[j] = (e + (f - e) * w) / 255;
    }
    return m;
  };
  const rot = (x, y, z, s, o) =>
    macroN(
      (0.36 * x - 0.8 * y + 0.48 * z) * s + o,
      (0.48 * x + 0.6 * y + 0.64 * z) * s + o,
      (-0.8 * x + 0.6 * z) * s + o,
    );
  const res = { col: null, shade: 0, cx: 0, cy: 0, cz: 0, pure: true };
  return (x, y, z, nx, ny, nz, sky, cav) => {
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    rot(x, y, z, 0.23, 0);
    const qx = (x + (m[0] - 0.5) * WARP) / TILE,
      qy = (y + (m[1] - 0.5) * WARP) / TILE,
      qz = (z + (m[2] - 0.5) * WARP) / TILE;
    let a = 0,
      bd = -1,
      sd = -1;
    for (let k = 0; k < 7; k++) {
      const d = Math.abs(dot(AX[k], nx, ny, nz));
      if (d > bd) {
        sd = bd;
        bd = d;
        a = k;
      } else if (d > sd) sd = d;
    }
    res.pure = bd - sd > 0.02;
    const u = dot(TU[a], qx, qy, qz) + a * 0.371,
      v = dot(TV[a], qx, qy, qz) + a * 0.613;
    const i =
      map[(Math.floor((v - Math.floor(v)) * G) & (G - 1)) * G + (Math.floor((u - Math.floor(u)) * G) & (G - 1))];
    res.col = i < 0 ? null : colonies[i];
    if (i >= 0) {
      const m0 = m[0],
        m3 = rot(x, y, z, 0.07, 5)[1];
      res.shade = clamp01((0.62 - sky - ny * 0.15 + cav * 0.25 + (m0 - 0.5) * 0.5 + (m3 - 0.5) * 0.4) * 2.5);
      const c = colonies[i];
      let du = c.x - u,
        dv = c.y - v;
      du = (du - Math.round(du)) * TILE;
      dv = (dv - Math.round(dv)) * TILE;
      const ox = TU[a][0] * du + TV[a][0] * dv,
        oy = TU[a][1] * du + TV[a][1] * dv,
        oz = TU[a][2] * du + TV[a][2] * dv;
      const A = AX[a],
        dn = dot(A, nx, ny, nz),
        t = -(ox * nx + oy * ny + oz * nz) / dn;
      res.cx = x + ox + A[0] * t;
      res.cy = y + oy + A[1] * t;
      res.cz = z + oz + A[2] * t;
    }
    return res;
  };
}
