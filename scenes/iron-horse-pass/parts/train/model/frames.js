//
//
//
//
import { MAT } from './mats.js';

const PLANES = [
  [0, 1],
  [1, 2],
  [2, 0],
];
/*                                              */
export function grainCode(d) {
  const a = d.map(Math.abs),
    k = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2;
  if (a[k] > 0.985) return k + 1;
  const n = a[0] <= a[1] && a[0] <= a[2] ? 0 : a[1] <= a[2] ? 1 : 2,
    p = (n + 2) % 3,
    [i, j] = PLANES[p];
  let ang = Math.atan2(d[j], d[i]);
  if (ang < 0) ang += Math.PI;
  return 4 + p * 80 + (Math.round((ang / Math.PI) * 80) % 80);
}

export function fillFrames(g, loco) {
  const { P, N, UV, M, idx } = g,
    I = idx.a;
  //
  const endOf = new Int32Array(g.nv);
  for (let t = 0; t < idx.n; t += 3)
    if (M[I[t] * 4] === MAT.BARE) {
      const a = Math.min(I[t], I[t + 1], I[t + 2]),
        b = Math.max(I[t], I[t + 1], I[t + 2]);
      if (b > endOf[a]) endOf[a] = b;
    }
  for (let a = 0; a < g.nv; a++) {
    if (M[a * 4] !== MAT.BARE) continue;
    let b = Math.max(a, endOf[a]),
      v0 = 1e9,
      v1 = -1e9;
    for (let i = a; i <= b; i++) {
      if (endOf[i] > b) b = endOf[i];
      v0 = Math.min(v0, UV[i * 2 + 1]);
      v1 = Math.max(v1, UV[i * 2 + 1]);
    }
    const mid = (v0 + v1) / 2,
      half = (v1 - v0) / 2;
    const ph = ((a * 2654435761) >>> 0) / 4294967296 - 0.5;
    for (let i = a; i <= b; i++) {
      const ax = Math.abs(N[i * 3]),
        ay = Math.abs(N[i * 3 + 1]),
        az = Math.abs(N[i * 3 + 2]);
      const w = UV[i * 2 + 1] - mid + (half > 0.4 ? ph * 0.5 : ph * 0.08);
      g.A2[i * 2] = w;
      g.A2[i * 2 + 1] = 0.1 + 0.05 * (ax > ay && ax > az ? 1 : 0);
    }
    a = b;
  }
  const woody = (m) => m === MAT.WOOD || m === MAT.BARE || m === MAT.ROOF;
  for (let t = 0; t < idx.n; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (!woody(M[a * 4])) continue;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]),
      e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    const s1 = UV[b * 2] - UV[a * 2],
      s2 = UV[c * 2] - UV[a * 2],
      t1 = UV[b * 2 + 1] - UV[a * 2 + 1],
      t2 = UV[c * 2 + 1] - UV[a * 2 + 1];
    const r = s1 * t2 - s2 * t1;
    if (Math.abs(r) < 1e-10) continue;
    const d = [0, 1, 2].map((k) => (e1[k] * t2 - e2[k] * t1) / r),
      l = Math.hypot(...d);
    if (l < 1e-9) continue;
    const code = grainCode(d.map((x) => x / l));
    for (const v of [a, b, c]) if (!M[v * 4 + 2]) M[v * 4 + 2] = code;
  }
  if (!loco) return;
  const ext = new Map();
  for (let i = 0; i < g.nv; i++)
    if (M[i * 4] === MAT.STEEL) {
      const b = g.B[i * 2];
      if (b < 7 || b > 34) continue;
      const e = ext.get(b) || { x: 0, y: 0 };
      e.x = Math.max(e.x, P[i * 3]);
      e.y = Math.min(e.y, P[i * 3 + 1]);
      ext.set(b, e);
    }
  for (let i = 0; i < g.nv; i++) {
    if (M[i * 4] !== MAT.STEEL) continue;
    const b = g.B[i * 2],
      e = ext.get(b);
    if (!e) continue;
    const k = (b - 7) % 14; //
    if (k === 9) {
      g.A2[i * 2 + 1] = e.y + 0.05;
      g.M[i * 4 + 2] = 2;
    } //
    else if (k !== 4 && k !== 7 && k !== 11) g.A2[i * 2] = Math.max(0, e.x - 0.07);
  }
}
