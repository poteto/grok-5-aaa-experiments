import { LOCO as L } from '../model/locoSpec.js';
export const K = {
  shell: 40,
  band: 41,
  clamp: 42,
  fire: 43,
  stay: 44,
  lag: 45,
  cover: 46,
  nut: 47,
  lagged: 48,
  cast: 49,
  cool: 50,
  pump: 51,
  letter: 52,
  red: 53,
  trim: 54,
  roof: 55,
  awning: 56,
  dome: 57,
  door: 58,
  dog: 59,
  ring: 60,
  lining: 61,
  sash: 62,
  flange: 63,
  edge: 64,
  web: 65,
  key: 66,
  slide: 67,
  tank: 68,
  seam: 69,
  coal: 70,
  board: 71,
  deck: 72,
  inside: 73,
  machined: 74,
  plate: 75,
  sashwood: 76,
  bright: 77,
  lube: 78,
};
export const BANDS = [L.sbBack + 0.05, 5.7, L.cone0 - 0.03, L.cone1 + 0.03, 8.8, L.barrelBack - 0.05];
export const LAPS = [[1.42], [1.18], [1.62], [1.3], [1.5]];
export const SHEETS = [
  [0.82, 0.03, 0.4, 1.0],
  [0.97, -0.04, 2.1, 1.2],
  [1.15, 0.04, 4.0, 0.8],
  [0.98, -0.03, 1.2, 1.3],
  [0.84, 0.035, 5.3, 1.1],
];
export const WASHOUTS = [
  [5.3, 1.9],
  [8.9, 1.05],
  [9.7, 1.35],
  [5.25, 1.0],
  [7.85, 1.12],
];
export const FIRE = { w: 1.02, top: 2.88, bare: 2.72, pitch: 0.14 };
export const PUMP = { s: 10.55, y: 1.62, z: 1.3, h: 1.36 };
export const COOL = { s0: 7.45, s1: 9.95, y0: 1.62, y1: 2.1, z: 1.44, n: 7 };
export const DOME = { r: 0.47, h: 0.62, y0: 0.1, y1: 0.42 };
export const barrelR = (s) =>
  s < L.sbBack ? L.smokeboxR : L.boilerR + 0.06 * Math.min(1, Math.max(0, (s - L.cone0) / (L.cone1 - L.cone0)));
export const SH = { s0: 2.1, s1: 13.3, a1: 2.9 };
export function shellArc(y, z) {
  const dy = y - L.boilerY,
    az = Math.abs(z);
  return dy >= 0 ? Math.atan2(az, dy) : Math.PI / 2 - dy;
}
export function shellAt(s, a) {
  const fire = s > L.barrelBack;
  if (a >= Math.PI / 2) {
    const d = a - Math.PI / 2;
    if (fire) return { p: [-s, L.boilerY - d, FIRE.w + 0.012], n: [0, 0, 1] };
    const r = barrelR(s),
      t = Math.PI / 2 + Math.asin(Math.min(0.999, d / r));
    return { p: [-s, L.boilerY + Math.cos(t) * r, Math.sin(t) * r], n: [0, Math.cos(t), Math.sin(t)] };
  }
  const c = Math.cos(a),
    n = Math.sin(a);
  if (!fire) {
    const r = barrelR(s);
    return { p: [-s, L.boilerY + c * r, n * r], n: [0, c, n] };
  }
  const ry = L.boilerR + 0.16,
    o = L.boilerY - FIRE.top;
  const A = (c / ry) ** 2 + (n / FIRE.w) ** 2,
    B = (2 * o * c) / ry ** 2,
    C = (o / ry) ** 2 - 1,
    t = (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
  const ny = (o + c * t) / ry ** 2,
    nz = (n * t) / FIRE.w ** 2,
    l = Math.hypot(ny, nz);
  return { p: [-s, L.boilerY + c * t, n * t], n: [0, ny / l, nz / l] };
}
export const AW = 2048,
  AH = 2048;
export const CH = {
  shell: { r: [0, 0, 2048, 600], e: [SH.s0, 0, SH.s1, SH.a1] },
  side: { r: [0, 600, 1536, 480], e: [-0.2, 4.8, 15.0, 0.05] },
  wheel: { r: [1536, 600, 512, 512], e: [-0.78, -0.78, 0.78, 0.78] },
  wheel2: { r: [1536, 1112, 512, 512], e: [-0.78, -0.78, 0.78, 0.78] },
  rods: { r: [0, 1080, 1024, 640], e: [-0.35, -0.3, 3.5, 0.3] },
  door: { r: [1024, 1080, 512, 512], e: [-1.02, 1.02, 1.02, -1.02] },
  cyl: { r: [0, 1720, 400, 328], e: [-0.7, -2.6, 0.7, 2.6] },
  chest: { r: [400, 1720, 400, 328], e: [-0.7, -2.6, 0.7, 2.6] },
  cab: { r: [800, 1720, 328, 328], e: [12.15, 4.0, 14.45, 1.7] },
  xhead: { r: [1128, 1720, 400, 328], e: [-0.5, 0.3, 0.5, -0.52] },
  detail: { r: [1536, 1624, 512, 424], e: [0, 0, 1.2, 1.0] },
};
export const TW = 2048,
  TH = 1024;
export const TC = {
  tank: { r: [0, 0, 2048, 480], e: [0.3, 3.3, 9.1, 1.24] },
  end: { r: [0, 480, 768, 480], e: [-1.65, 3.3, 1.65, 1.24] },
  deck: { r: [768, 480, 1280, 544], e: [5.6, -1.6, 9.1, 1.6] },
};
export const TANK = {
  s0: 0.4,
  s1: 9.0,
  w: 1.5,
  y0: 1.32,
  y1: 2.7,
  seams: [0.62, 1.75, 2.95, 6.85, 7.9, 8.78],
  lap: 1.86,
  coalEnd: 5.8,
  hatch: 7.65,
};
export const aoKey = (b, x, y, z, nx, ny, nz) => {
  const d =
    Math.abs(nx) > Math.abs(ny) && Math.abs(nx) > Math.abs(nz)
      ? nx > 0
        ? 0
        : 1
      : Math.abs(ny) > Math.abs(nz)
        ? ny > 0
          ? 2
          : 3
        : nz > 0
          ? 4
          : 5;
  return (
    (((b * 256 + ((Math.floor(x * 8) + 200) & 255)) * 64 + ((Math.floor(y * 8) + 16) & 63)) * 64 +
      ((Math.floor(z * 8) + 32) & 63)) *
      8 +
    d
  );
};
