//
import { rand } from './rutil.js';
import { F32 } from './grid.js';

//
//
export function tin(n, size, ang, st, seed, val, active = null, out = F32(n * n)) {
  const R = rand(seed),
    ca = Math.cos(ang),
    sa = Math.sin(ang);
  const ext = n * 0.75,
    G = Math.ceil((2 * ext) / size) + 2,
    H = Math.ceil((2 * ext) / (size * st)) + 2;
  const X = F32(G * H),
    Z = F32(G * H),
    V = F32(G * H),
    D = new Uint8Array(G * H),
    c = n / 2;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < G; i++) {
      const k = j * G + i,
        u = (i + 0.8 * (R() - 0.5)) * size - ext,
        v = (j + 0.8 * (R() - 0.5)) * size * st - ext;
      X[k] = c + u * ca - v * sa;
      Z[k] = c + u * sa + v * ca;
      V[k] = val(X[k], Z[k], R);
      D[k] = R() < 0.5 ? 1 : 0;
    }
  const tri = (a, b, d) => {
    const ax = X[a],
      az = Z[a],
      bx = X[b] - ax,
      bz = Z[b] - az,
      cx = X[d] - ax,
      cz = Z[d] - az;
    const i0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))),
      i1 = Math.min(n - 1, Math.floor(ax + Math.max(0, bx, cx)));
    const j0 = Math.max(0, Math.ceil(az + Math.min(0, bz, cz))),
      j1 = Math.min(n - 1, Math.floor(az + Math.max(0, bz, cz)));
    if (i0 > i1 || j0 > j1) return;
    if (active && !active(ax, az) && !active(X[b], Z[b]) && !active(X[d], Z[d])) return;
    const inv = 1 / (bx * cz - bz * cx),
      va = V[a],
      vb = V[b] - va,
      vc = V[d] - va;
    const du = cz * inv,
      dv = -bz * inv;
    for (let j = j0; j <= j1; j++) {
      const px = i0 - ax,
        pz = j - az;
      let u = (px * cz - pz * cx) * inv,
        v = (bx * pz - bz * px) * inv;
      for (let i = i0, k = j * n + i0; i <= i1; i++, k++, u += du, v += dv)
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) out[k] = va + vb * u + vc * v;
    }
  };
  for (let j = 0; j < H - 1; j++)
    for (let i = 0; i < G - 1; i++) {
      const a = j * G + i,
        b = a + 1,
        d = a + G,
        e = d + 1;
      if (D[a]) {
        tri(a, b, e);
        tri(a, e, d);
      } else {
        tri(a, b, d);
        tri(b, e, d);
      }
    }
  return out;
}

//
export function trimSpikes(h, n, cell, lim, minH) {
  const t = lim * cell,
    t2 = 1.7 * t;
  for (let it = 0; it < 2; it++)
    for (let j = 2; j < n - 2; j++)
      for (let i = 2; i < n - 2; i++) {
        const k = j * n + i,
          y = h[k];
        if (y < minH) continue;
        const m = 0.25 * (h[k - 1] + h[k + 1] + h[k - n] + h[k + n]);
        if (y - m > t) h[k] = m + t;
        const m2 = 0.25 * (h[k - 2] + h[k + 2] + h[k - 2 * n] + h[k + 2 * n]);
        if (h[k] - m2 > t2) h[k] = m2 + t2;
      }
}
