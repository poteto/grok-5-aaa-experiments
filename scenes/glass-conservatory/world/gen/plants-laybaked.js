import { asset } from './plants-shared.js';
let D;
export async function load() {
  if (!D) D = JSON.parse(new TextDecoder().decode(await asset('layout.bin')));
}
export function layout() {
  const {
    keys,
    rows,
    g: [gx, gz, nx, ny, nz],
    S,
  } = D;
  const plants = rows.map((r) => {
    const p = {};
    for (let i = 0; i < keys.length; i++)
      if (r[i] !== null) p[keys[i]] = typeof r[i] === 'object' ? structuredClone(r[i]) : r[i];
    return p;
  });
  const L = nx * nz,
    cl = (v, n) => Math.min(n - 1.001, Math.max(0, v)),
    bil = (o, i, j, u, v) => {
      const k = o + j * nx + i;
      return (S[k] * (1 - u) + S[k + 1] * u) * (1 - v) + (S[k + nx] * (1 - u) + S[k + nx + 1] * u) * v;
    };
  return {
    plants,
    shade: (x, y, z, s) => {
      const fx = cl((x - gx) * 2, nx),
        fy = cl((y - 0.2) / 0.75, ny),
        fz = cl((z - gz) * 2, nz),
        i = fx | 0,
        k = fy | 0,
        j = fz | 0,
        t = fy - k;
      return (
        ((bil(k * L, i, j, fx - i, fz - j) * (1 - t) + bil(k * L + L, i, j, fx - i, fz - j) * t) / 99) *
        (D.mul && s !== undefined ? s : 1)
      );
    },
  };
}
