import { RAD, FEATURES } from '../l2/feat-suit.js';
const TAU = 6.2831853,
  TEXEL = 3e-4,
  DTEXEL = 16e-5,
  TILE = 0.048,
  FINE = TEXEL / 14e-5,
  WEBS = [
    [0, 0, 0],
    [0.0345, 0.012, 1],
    [0.1, 0.0068, 0],
    [0.0225, 0.0055, 0],
  ],
  PRINTS = [
    [0, 0.02, 1.3],
    [1, 0.007, 2.6],
  ],
  DIGR = [0.0116, 0.0118, 0.0113, 0.0103, 0.0131],
  mk =
    (list) =>
    (kind, arg, u0, v0, w, h, sx = 1, sy = 1, wu = 0, wv = 0) =>
      list.push({ kind, arg, u0, v0, w, h, sx, sy, wu, wv }) - 1;
function pack(list, AW, G) {
  let x = G,
    y = G,
    row = 0;
  for (const c of [...list].sort((a, b) => b.h * b.sy - a.h * a.sy)) {
    const w = c.w * c.sx,
      h = c.h * c.sy;
    (x + w + G > AW && ((x = G), (y += row + 2 * G), (row = 0)),
      Object.assign(c, { x, y, W: w, H: h }),
      (x += w + 2 * G),
      (row = Math.max(row, h)));
  }
  return { cells: list, size: [AW, +(y + row + G).toFixed(4)], gut: G };
}
const L = [],
  cell = mk(L),
  BS = 0.6;
for (let r = 0; r < 5; r++) {
  const C = RAD[r] * TAU,
    [a, b] = r === 0 ? [0.86, 1.62] : r < 3 ? [-0.08, 0.585] : [0.045, 0.65];
  cell(0, r, -C / 2, a, C, b - a, (r === 0 ? 1.45 : 1) * BS, BS, 1);
}
const GLOVE0 = L.length,
  GS = 1.5;
(DIGR.forEach((R, i) => cell(1, 10, -R * Math.PI, i * 0.37 - 0.025, R * TAU, 0.135, GS, GS, 1)),
  cell(1, 11, 0, -0.005, 0.036 * TAU, 0.13, GS, GS, 1),
  cell(1, 12, -0.08, 0.004, 0.135, 0.1, GS, GS),
  cell(1, 13, 0, -0.048, 0.2827, 0.066, GS, GS, 1));
const WEB0 = L.length;
WEBS.forEach(([c, hw], i) => {
  const e = hw + 0.012;
  cell(2, i, hw ? c - e : -0.048, 0, hw ? 2 * e : 0.096, i === 1 ? 0.32 : 0.16, 1.5, 1.5, hw ? 0 : 1, 1);
});
const COVER = cell(3, 0, 0, 0, 0.096, 0.096, 1, 1, 1, 1),
  RING = cell(4, 0, 0, 0, 0.04, 0.12, 1.5, 1.5, 0, 1),
  FINE0 = L.length;
for (let i = 0; i < 5; i++) cell(7, i, 0, 0, TILE, TILE, FINE, FINE, 1, 1);
const BODY = pack(L, 1.5, 0.012),
  D = [],
  dcell = mk(D),
  M = 0.006;
for (let r = 0; r < 5; r++) {
  const side = r === 2 || r === 4 ? 2 : 1,
    sx = r === 0 ? 1.45 : 1,
    C = RAD[r] * TAU;
  for (const q of FEATURES[(r + 1) >> 1]) {
    const k = q[4] & 15,
      sd = q[4] >> 4;
    if (sd && sd !== side) continue;
    if (k === 7) {
      dcell(0, r + 8, -C / 2, q[1] - q[3] - M, C, 2 * (q[3] + M), 0.4, 0.5, 1);
      continue;
    }
    if (!(k === 8 || k === 6 || (k === 5 && q[5] > 0))) continue;
    const hx = (q[2] + M + (k === 8 ? 0.004 : 0)) / sx,
      hy = q[3] + M + (k === 8 ? 0.004 : 0),
      s = k === 8 ? 1.15 : 0.6;
    dcell(0, r, q[0] - hx, q[1] - hy, 2 * hx, 2 * hy, sx * s, s);
  }
}
const NDEC = D.length,
  PRINT0 = D.length;
PRINTS.forEach(([, hh, asp], i) => dcell(5, i, -1, -1, 2, 2, hh * asp, hh));
const DECAL = pack(D, 0.5, 0.006),
  MASK = [1024, 1024];
export {
  BODY,
  COVER,
  DECAL,
  DTEXEL,
  FINE,
  FINE0,
  GLOVE0,
  GS,
  MASK,
  NDEC,
  PRINT0,
  PRINTS,
  RING,
  TEXEL,
  TILE,
  WEB0,
  WEBS,
};
