//
//
//
//
export const FANS = [
  [-38, 30, 0.86, 0.51, 34, 6, 14, 7.5, 1.3, -82], //
  [-38, 52, 0.97, 0.24, 40, 8, 18, 6.5, 4.1, -88], //
  [-46, 72, 0.92, 0.39, 48, 7, 19, 6.5, 2.6, -90], //
  [-76, 82, 0.8, 0.6, 60, 11, 23, 5.0, 5.7, -80], //
];
//
export const HEROES = [
  [[-20, 43, 3.0]],
  [
    [-11, 60, 5.4],
    [-27, 59, 2.8],
  ],
  [
    [-27, 70, 4.4],
    [-18, 84, 2.7],
  ],
  [
    [-52, 96, 4.6],
    [-61, 86, 2.8],
  ],
];
export const BOX = [-100, 22, 24, 140];
const CLEARED = 3; //
for (const f of FANS) {
  const l = Math.hypot(f[2], f[3]);
  f[2] /= l;
  f[3] /= l;
}

const wob = (x, z, p) =>
  Math.sin(x * 0.21 + p + Math.sin(z * 0.17 + p) * 1.7) * 0.5 +
  Math.sin(z * 0.37 - x * 0.13 + p * 2.1) * 0.3 +
  Math.sin((x + z) * 0.83 + p * 3.3) * 0.2;
const out = [0, 0, 0];
//
export function fanAt(f, x, z, o = out) {
  const rx = x - f[0],
    rz = z - f[1],
    al = rx * f[2] + rz * f[3],
    sd = -rx * f[3] + rz * f[2],
    u = al / f[4];
  const t = Math.max(0, Math.min(1.3, u)),
    hw = f[5] + (f[6] - f[5]) * Math.pow(t, 0.75);
  const v = sd / hw,
    ang = Math.atan2(sd, Math.max(al, 1) + 6);
  //
  const lobe = 0.13 * Math.sin(ang * 7 + f[8]) + 0.07 * Math.sin(ang * 13 + f[8] * 2) + 0.12 * wob(x, z, f[8]);
  const toe = Math.hypot(Math.max(0, u), v * 0.55);
  const d = Math.max(Math.abs(v), toe * 1.05, -u * 3) + lobe * Math.min(1, 0.3 + t);
  o[0] = d;
  o[1] = u;
  o[2] = v;
  return o;
}
export function fansD(x, z) {
  if (x < BOX[0] - 20 || z < BOX[1] - 10 || x > BOX[2] + 20 || z > BOX[3] + 20) return 9;
  let d = 9;
  for (let i = 0; i < FANS.length; i++) d = Math.min(d, fanAt(FANS[i], x, z)[0]);
  return d;
}
const hsh = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

//
export function clearFanTrees(ctx, trees) {
  if (!Array.isArray(trees) || +(ctx?.param?.('talus', 1) ?? 1) === 0) return 0;
  let n = 0,
    cut = 0;
  for (const t of trees) {
    let hit = false;
    if (t.y < -70 && t.x > -60 && t.x < 10 && t.z > 25 && t.z < 100)
      for (let i = 0; i < CLEARED; i++) {
        const o = fanAt(FANS[i], t.x, t.z);
        if (o[0] < 0.6 && o[1] < 0.6) {
          hit = true;
          break;
        }
      }
    if (!hit && t.y < -50 && t.x > -90 && t.x < 0 && t.z > 25 && t.z < 110)
      for (const H of HEROES) for (const h of H) if (Math.hypot(t.x - h[0], t.z - h[1]) < h[2] + 1) hit = true;
    if (hit) {
      cut++;
      continue;
    }
    trees[n++] = t;
  }
  trees.length = n;
  try {
    ctx.talusCleared = cut;
  } catch (e) {}
  console.log(`talus: cleared ${cut} trees from the fans`);
  return cut;
}
//
export function clearFanCover(ctx, P, ST) {
  try {
    if (!P?.data || +(ctx?.param?.('talus', 1) ?? 1) === 0) return 0;
    const D = P.data;
    let n = 0;
    for (let i = 0; i < P.n; i++) {
      const o = i * ST,
        x = D[o],
        z = D[o + 2];
      if (x < BOX[0] + 4 || x > BOX[2] || z < BOX[1] || z > BOX[3] || D[o + 3] <= 0 || D[o + 1] > -70) continue;
      const d = fansD(x, z);
      if (d < 0.7 || (d < 1.0 && hsh(x, z) > (d - 0.7) / 0.3)) {
        D[o + 1] -= 2000;
        D[o + 3] = 0;
        D[o + 5] = 0;
        n++;
      }
    }
    ctx.talusCover = n;
    return n;
  } catch (e) {
    console.warn('talus cover:', e);
    return 0;
  }
}
//
export function passFans(s, guard) {
  const { pieces: L } = s || {};
  if (!L || !L.some((p) => p && p.runout)) return guard(s);
  const g = guard({ ...s, pieces: L.filter((p) => !(p && p.runout)) }),
    { pieces: kept } = g;
  return { ...g, pieces: [...(kept || []), ...L.filter((p) => p && p.runout)] };
}
