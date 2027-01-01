export const EDGE = [
  [-250, 114],
  [-197, 85],
  [-147, 54],
  [-113, 37],
  [-85, 28],
  [-60, 23],
  [-57, 8],
  [-46, 8],
  [-40, 12],
  [-37, 16],
  [-37, 20],
  [-26, 19],
  [-21, 26],
  [-21, 40],
  [-24, 55],
  [-30, 72],
  [-40, 94],
  [-55, 114],
  [-85, 136],
  [-115, 168],
  [-145, 205],
  [-180, 260],
];
const REGION = [...EDGE, [-400, 400], [-400, 180], EDGE[0]];
export const EDGE_BAND = 10;
export function edgeDist(x, z) {
  let best = 1e18,
    inside = false;
  for (let i = 0; i < REGION.length - 1; i++) {
    const a = REGION[i],
      b = REGION[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    if (a[1] > z !== b[1] > z && x < a[0] + (ex * (z - a[1])) / ez) inside = !inside;
    if (i >= EDGE.length - 1) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)));
    const dx = x - a[0] - ex * t,
      dz = z - a[1] - ez * t,
      d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}
export function clipToEdge(P) {
  const p = P.pos,
    I = P.idx,
    n = p.length / 3,
    bad = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++)
    if (edgeDist(p[i * 3], p[i * 3 + 2]) <= 0.05) {
      bad[i] = 1;
      any = true;
    }
  if (!any) return P;
  let m = 0;
  for (let t = 0; t < I.length; t += 3)
    if (!(bad[I[t]] | bad[I[t + 1]] | bad[I[t + 2]])) {
      I[m++] = I[t];
      I[m++] = I[t + 1];
      I[m++] = I[t + 2];
    }
  P.idx = I.slice(0, m);
  let g = 0;
  while (g < n && bad[g]) g++;
  if (g < n) for (let i = 0; i < n; i++) if (bad[i]) p.copyWithin(i * 3, g * 3, g * 3 + 3);
  return P;
}
