import { MATS } from '../materials/names.js';
import { Mesh, tube, box } from './kit.js';
import { shapeData } from './arch-surf.js';
export function cutNorth(parts, zCut, keep = () => false) {
  const out = [];
  for (const p of parts) {
    if (keep(p)) {
      out.push(p);
      continue;
    }
    if (p.instances) {
      const I = p.instances,
        o = [];
      for (let i = 0; i < I.length; i += 16) if (I[i + 11] >= zCut) o.push(...I.subarray(i, i + 16));
      if (o.length) out.push({ ...p, instances: new Float32Array(o) });
      continue;
    }
    const g = p.geometry,
      P = g.position,
      I = g.index,
      keepI = new Uint32Array(I.length);
    let n = 0;
    for (let t = 0; t < I.length; t += 3) {
      if ((P[I[t] * 3 + 2] + P[I[t + 1] * 3 + 2] + P[I[t + 2] * 3 + 2]) / 3 < zCut) continue;
      keepI[n++] = I[t];
      keepI[n++] = I[t + 1];
      keepI[n++] = I[t + 2];
    }
    if (n === I.length) {
      out.push(p);
      continue;
    }
    if (!n) continue;
    const nv = P.length / 3,
      map = new Int32Array(nv).fill(-1);
    let m = 0;
    const idx = keepI.slice(0, n);
    for (let i = 0; i < n; i++) {
      let j = map[idx[i]];
      if (j < 0) j = map[idx[i]] = m++;
      idx[i] = j;
    }
    const G = { ...g, index: idx };
    for (const k in g) {
      const a = g[k];
      if (k === 'index' || !a?.BYTES_PER_ELEMENT) continue;
      const s = a.length / nv,
        b = new a.constructor(m * s);
      for (let i = 0; i < nv; i++) if (map[i] >= 0) for (let c = 0; c < s; c++) b[map[i] * s + c] = a[i * s + c];
      G[k] = b;
    }
    out.push({ ...p, geometry: G });
  }
  return out;
}
export const FALLBACK = { brass: 'metal', rope: 'matte', paint: 'wood', scale: 'stone' };
const KNOWN = new Set(Object.keys(FALLBACK).filter((k) => MATS[k]));
for (const [k, v] of Object.entries({
  brass: [0.55, 0.4, 0.18],
  rope: [0.25, 0.19, 0.12],
  paint: [0.55, 0.5, 0.4],
  scale: [0.38, 0.36, 0.31],
}))
  MATS[k] ??= v;
export const settle = (parts) =>
  parts.map((p) => (FALLBACK[p.mat] && !KNOWN.has(p.mat) ? { ...p, mat: FALLBACK[p.mat] } : p));
export function repaint(parts, paint) {
  if (!paint) return parts;
  for (const p of parts) {
    if (p.name !== 'arch-wing-iron') continue;
    const C = p.geometry.color;
    let m = 0;
    for (let i = 0; i < C.length; i += 4) m += C[i] + C[i + 1] + C[i + 2];
    m = Math.max(1e-3, m / (C.length / 4));
    for (let i = 0; i < C.length; i += 4) {
      const q = Math.min(1.15, Math.max(0.7, 0.55 + (0.45 * (C[i] + C[i + 1] + C[i + 2])) / m));
      for (let k = 0; k < 3; k++) C[i + k] = paint[k] * q;
    }
  }
  return parts;
}
export function vineRod(parts) {
  const p = parts.find((q) => q.name === 'arch-iron' && !q.instances);
  if (!p) return shapeData(parts);
  shapeData(parts);
  const g = p.geometry,
    P = g.position,
    [x, y, z0, z1] = [-1.4937, 3.4566, -9.4, -12.125];
  let best = 0,
    bd = 1e9;
  for (let i = 0; i < P.length; i += 3) {
    const d = Math.abs(P[i] - x) + Math.abs(P[i + 1] - y) + Math.abs(P[i + 2] + 10.8);
    if (d < bd) {
      bd = d;
      best = i / 3;
    }
  }
  const m = new Mesh(512);
  m.col = Array.from(g.color.subarray(best * 4, best * 4 + 3));
  m.ao = g.color[best * 4 + 3];
  m.ex = Array.from(g.extra.subarray(best * 4, best * 4 + 4));
  m.wind = [0, 0.35, 0, g.wind[best * 4 + 3]];
  tube(
    m,
    [
      [x, y, z0],
      [x, y, z1],
    ],
    0.0135,
    10,
    { cap: true },
  );
  tube(
    m,
    [
      [x, y, z0],
      [x, y, -9.6],
      [x, y, -9.63],
    ],
    (t) => (t < 0.9 ? 0.024 : 0.0135),
    10,
  );
  tube(
    m,
    [
      [x, y, -12.1],
      [x + 0.05, y + 0.1, -12.1],
    ],
    0.011,
    6,
  );
  box(m, [x, y, z1], [0.045, 0.045, 0.09]);
  const h = m.build(),
    G = { ...g },
    n = P.length / 3;
  for (const k in g) {
    const a = g[k],
      b = new a.constructor(a.length + h[k].length);
    b.set(a);
    b.set(k === 'index' ? h[k].map((i) => i + n) : h[k], a.length);
    G[k] = b;
  }
  p.geometry = G;
  return parts;
}
