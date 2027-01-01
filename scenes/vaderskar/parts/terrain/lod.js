import { gridH } from './world.js';

export const PG = 32;
export function gridIndices() {
  const idx = new Uint16Array(PG * PG * 6);
  let k = 0;
  for (let j = 0; j < PG; j++)
    for (let i = 0; i < PG; i++) {
      const a = j * (PG + 1) + i,
        b = a + 1,
        c = a + PG + 1,
        d = c + 1;
      idx.set((i + j) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b], k);
      k += 6;
    }
  return idx;
}

export function makeLod(g0, { minQuad = 1 / 64, factor = 6, max = 4096 } = {}) {
  const MM = 128,
    lo = new Float32Array(MM * MM).fill(1e9),
    hi = new Float32Array(MM * MM).fill(-1e9),
    cs = g0.size / MM;
  for (let j = 0; j < g0.n; j++)
    for (let i = 0; i < g0.n; i++) {
      const k = (((j * MM) / g0.n) | 0) * MM + (((i * MM) / g0.n) | 0),
        h = g0.H[j * g0.n + i];
      if (h < lo[k]) lo[k] = h;
      if (h > hi[k]) hi[k] = h;
    }
  const data = new Float32Array(max * 4);
  const list = [];
  const root = 2 ** Math.ceil(Math.log2(g0.size));
  let count = 0;
  function select(cam, vp, pixAngle) {
    const F = Math.min(factor * 5, factor * Math.max(1, 0.0008 / pixAngle));
    const planes = [];
    for (let k = 0; k < 4; k++) {
      const r = k >> 1,
        s = k & 1 ? -1 : 1;
      const p = [vp[3] + s * vp[r], vp[7] + s * vp[4 + r], vp[11] + s * vp[8 + r], vp[15] + s * vp[12 + r]];
      const l = Math.hypot(p[0], p[1], p[2]);
      planes.push(p.map((v) => v / l));
    }
    list.length = 0;
    const minS = minQuad * PG;
    const rec = (x, z, s) => {
      if (x >= g0.x0 + g0.size || z >= g0.z0 + g0.size) return;
      const i0 = Math.max(0, ((x - g0.x0) / cs) | 0),
        i1 = Math.min(MM - 1, ((x + s - g0.x0) / cs) | 0),
        j0 = Math.max(0, ((z - g0.z0) / cs) | 0),
        j1 = Math.min(MM - 1, ((z + s - g0.z0) / cs) | 0);
      let a = 1e9,
        b = -1e9;
      if (s > cs * 16) {
        a = -20;
        b = 40;
      } else
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const k = j * MM + i;
            if (lo[k] < a) a = lo[k];
            if (hi[k] > b) b = hi[k];
          }
      if (b < -4) return;
      a -= 1;
      b += 2;
      for (const p of planes) {
        const px = p[0] > 0 ? x + s : x,
          py = p[1] > 0 ? b : a,
          pz = p[2] > 0 ? z + s : z;
        if (p[0] * px + p[1] * py + p[2] * pz + p[3] < -s * 0.05) return;
      }
      const dx = Math.max(x - cam[0], 0, cam[0] - x - s),
        dz = Math.max(z - cam[2], 0, cam[2] - z - s),
        dy = Math.max(a - cam[1], 0, cam[1] - b);
      const d = Math.hypot(dx, dy, dz);
      if (s > minS && d < s * 0.5 * F) {
        const h = s / 2;
        rec(x, z, h);
        rec(x + h, z, h);
        rec(x, z + h, h);
        rec(x + h, z + h, h);
        return;
      }
      list.push([d, x, z, s / PG, s * F]);
    };
    rec(g0.x0, g0.z0, root);
    list.sort((p, q) => p[0] - q[0]);
    count = Math.min(max, list.length);
    for (let i = 0; i < count; i++) {
      const e = list[i];
      data[i * 4] = e[1];
      data[i * 4 + 1] = e[2];
      data[i * 4 + 2] = e[3];
      data[i * 4 + 3] = e[4];
    }
    return count;
  }
  return {
    data,
    select,
    get count() {
      return count;
    },
  };
}
