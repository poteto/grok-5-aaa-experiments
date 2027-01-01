import { clamp } from '../../lib/math.js';
import { solve } from './solve.js';

function hydrateDomain(D) {
  const { nx, nz, c, x0, z0, bed } = D;
  D.cx = (i) => x0 + (i + 0.5) * c;
  D.cz = (j) => z0 + (j + 0.5) * c;
  D.idx = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  D.at = (x, z) => {
    const i = clamp(Math.floor((x - x0) / c), 0, nx - 1),
      j = clamp(Math.floor((z - z0) / c), 0, nz - 1);
    return bed[j * nx + i];
  };
  D.lin = (x, z, A = bed) => {
    const fx = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      fz = clamp((z - z0) / c - 0.5, 0, nz - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      o = j * nx + i;
    return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + nx] * (1 - u) + A[o + nx + 1] * u) * v;
  };
  return D;
}

self.onmessage = (e) => {
  try {
    const { D, sites, spouts, opts } = e.data;
    hydrateDomain(D);
    const R = solve(D, sites, spouts, opts);
    const move = new Set();
    const seen = new Set();
    const walk = (v) => {
      if (!v || typeof v !== 'object' || seen.has(v)) return;
      seen.add(v);
      if (ArrayBuffer.isView(v)) {
        move.add(v.buffer);
        return;
      }
      if (v instanceof ArrayBuffer) {
        move.add(v);
        return;
      }
      if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) walk(v[i]);
        return;
      }
      for (const k in v) walk(v[k]);
    };
    walk(R);
    self.postMessage({ R }, [...move]);
  } catch (err) {
    self.postMessage({ error: String(err?.stack || err?.message || err) });
  }
};
