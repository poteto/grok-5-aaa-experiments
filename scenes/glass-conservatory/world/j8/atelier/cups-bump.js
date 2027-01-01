import { clamp, ss } from '../../focus/foliage/j7/atelier-flowers/lib.js';

const LAYERS = [
  [4, 0.5],
  [8, 0.25],
  [16, 0.15],
  [32, 0.1],
];

const RANGE = [
  [0.21259, 0.73064],
  [0.17592, 0.90039],
  [0.15585, 0.91732],
];

export function noiseField(range = RANGE) {
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const lat = [0, 1, 2].map(() => LAYERS.map(([c]) => Float32Array.from({ length: c * c }, rnd)));
  const raw = (ch, x, y) => {
    let s = 0;
    for (let l = 0; l < 4; l++) {
      const c = LAYERS[l][0],
        A = lat[ch][l],
        fx = x * c,
        fy = y * c,
        ix = Math.floor(fx),
        iy = Math.floor(fy);
      let tx = fx - ix,
        ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const x0 = ix % c,
        x1 = (ix + 1) % c,
        y0 = (iy % c) * c,
        y1 = ((iy + 1) % c) * c;
      const a = A[y0 + x0] + (A[y0 + x1] - A[y0 + x0]) * tx,
        b = A[y1 + x0] + (A[y1 + x1] - A[y1 + x0]) * tx;
      s += LAYERS[l][1] * (a + (b - a) * ty);
    }
    return s;
  };
  const f = (ch, x, y) => {
    x -= Math.floor(x);
    y -= Math.floor(y);
    return (raw(ch, x, y) - range[ch][0]) / (range[ch][1] - range[ch][0]);
  };
  f.raw = raw;
  return f;
}

const fract = (x) => x - Math.floor(x);

export function bumpOf(field, rnd) {
  const hx = fract(rnd * 13.73 + 0.37),
    hy = fract(rnd * 29.31 + 0.37);
  return (qx, qy, pleatK, out) => {
    const px = qx * 0.5 + hx,
      py = qy * 0.8 + hy,
      nr = field(0, px, py) - 0.5,
      ng = field(1, px, py) - 0.5,
      nb = field(2, px, py) - 0.5,
      a = clamp(Math.abs(qx));
    const f = qx * 9 * (1.2 - 0.35 * qy) + hx * 5 + nr * 1.2,
      pleat = Math.sin(f * 2.6 + ng * 3) * ss(0.1, 0.5, qy);
    out[0] = pleat * 0.4 * pleatK + ng * 0.8;
    out[1] = nb * 0.8 + Math.sin(qy * 11 + hx * 30 + qx * 2.5) * ss(0.45, 1, a) * 0.2;
    return out;
  };
}

export function calm(B, v0, nv, nu, bump, share, pleatK) {
  const d = B.d,
    w = nu + 1,
    g = [0, 0];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const o = (v0 + j * w + i) * 20,
        l = (v0 + j * w + Math.max(0, i - 1)) * 20,
        r = (v0 + j * w + Math.min(nu, i + 1)) * 20,
        b = (v0 + Math.max(0, j - 1) * w + i) * 20,
        t = (v0 + Math.min(nv, j + 1) * w + i) * 20;
      const nx = d[o + 3],
        ny = d[o + 4],
        nz = d[o + 5];
      let tx = d[r] - d[l],
        ty = d[r + 1] - d[l + 1],
        tz = d[r + 2] - d[l + 2],
        k = tx * nx + ty * ny + tz * nz;
      tx -= nx * k;
      ty -= ny * k;
      tz -= nz * k;
      k = Math.hypot(tx, ty, tz) || 1;
      tx /= k;
      ty /= k;
      tz /= k;
      let bx = d[t] - d[b],
        by = d[t + 1] - d[b + 1],
        bz = d[t + 2] - d[b + 2];
      k = bx * nx + by * ny + bz * nz;
      bx -= nx * k;
      by -= ny * k;
      bz -= nz * k;
      k = Math.hypot(bx, by, bz) || 1;
      bx /= k;
      by /= k;
      bz /= k;
      bump(d[o + 6] * 2 - 1, d[o + 7], pleatK, g);
      const gx = g[0] * share,
        gy = g[1] * share;
      const x = nx + tx * gx + bx * gy,
        y = ny + ty * gx + by * gy,
        z = nz + tz * gx + bz * gy;
      k = Math.hypot(x, y, z);
      d[o + 3] = x / k;
      d[o + 4] = y / k;
      d[o + 5] = z / k;
    }
}
