import { PATCHES, GIANTS } from './patches.js';

export function inPatch(P, x, y, z, R) {
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p[5] && R > p[5]) continue;
    const g = Math.min(R, 0.6) * 0.6,
      r = p[3] + g,
      ry = p[4] + g;
    const dx = (x - p[0]) / r,
      dy = (y - p[1]) / ry,
      dz = (z - p[2]) / r;
    if (dx * dx + dy * dy + dz * dz < 1) return true;
  }
  return false;
}

export function giantGone(G, x, y, z, part) {
  return G.some((g) => Math.hypot(g[0] - x, g[1] - y, g[2] - z) < 0.3 && (!g[3] || g[3].includes(part)));
}

export function clearForGrowth(jobs, res, D, n, STRIDE, ctx) {
  if (ctx?.options?.lifeGrowth === false) return;
  const P = ctx?.options?.growthPatches || PATCHES,
    G = ctx?.options?.growthGiants || GIANTS;
  const gone = new Uint8Array(65536);
  let g0 = n;
  for (let i = n; i < D.length / STRIDE; i++) {
    const o = i * STRIDE,
      q = g0 * STRIDE;
    if (D[o] !== D[q] || D[o + 1] !== D[q + 1] || D[o + 2] !== D[q + 2]) g0 = i;
    if (giantGone(G, D[o], D[o + 1], D[o + 2], i - g0)) gone[i] = 1;
  }
  res.forEach((r, q) => {
    const L = jobs[q].list;
    let any = !L.length && G.length > 0;
    for (let m = 0; m < L.length; m++) {
      const i = L[m],
        o = i * STRIDE,
        f = r.info;
      if (inPatch(P, f[m * 6 + 1], f[m * 6 + 2], f[m * 6 + 3], D[o + 15])) {
        gone[i] = 1;
        any = true;
      }
    }
    if (!any || !r.i.length) return;
    const W = new Uint32Array(r.v),
      I = r.i;
    let k = 0;
    for (let e = 0; e < I.length; e += 3) {
      if (gone[W[I[e] * 8 + 7] & 0xffff]) continue;
      I[k++] = I[e];
      I[k++] = I[e + 1];
      I[k++] = I[e + 2];
    }
    r.i = I.subarray(0, k);
  });
}
