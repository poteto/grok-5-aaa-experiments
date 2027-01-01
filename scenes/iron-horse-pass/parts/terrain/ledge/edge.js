//
//
//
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
//
export const EDGE_BAND = 10;

//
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
