export const PAGE = 128;
export const BORDER = 6;
export const PITCH = PAGE + 2 * BORDER;
export const GRID = 28;
export const ATLAS = 3920;

export const LEVELS = 5;
export const SUB = 1;
export const NL = LEVELS + SUB;
export const CHARTS = 2;
export const WIN = 40;
export const FINEST = 1 / 64;
export const ANISO = 2.5;
export const UNIT = 31;
export const BINDING = 7;

export const ROW_CFG = 0,
  ROW_CFG2 = 1,
  ROW_CHART = 2,
  ROW_Q = 4,
  ROW_WIN = 5,
  ROW_TAB = ROW_WIN + CHARTS * NL;
export const TAB_ROWS = 1000;
export const ROWS = ROW_TAB + TAB_ROWS;
export const BLEND0 = 0.4;
export const BIAS = 0.25;
export const TONE = 5.0;

export const KEPT = [
  { c: 0, tx: 0.625, x: -1100, z: -650, w: 2880, h: 1360, ax: 0, ay: 0 },
  { c: 0, tx: 1.25, x: -1100, z: -650, w: 1440, h: 680, ax: 0, ay: 1360 },
  { c: 0, tx: 2.5, x: -1100, z: -650, w: 720, h: 340, ax: 2880, ay: 0 },
  { c: 1, tx: 0.5, x: -96, z: -96, w: 384, h: 352, ax: 2880, ay: 340 },
  { c: 1, tx: 1.0, x: -96, z: -96, w: 192, h: 176, ax: 3264, ay: 340 },
].map((k) => ({ ...k, nx: Math.ceil(k.w / PAGE), ny: Math.ceil(k.h / PAGE) }));

export const BLOCKS = [
  [0, 3600, 0, 2],
  [4, 3456, 340, 3],
  [10, 2880, 692, 7],
  [38, 1440, 1360, 17],
  [123, 0, 2060, GRID],
];
export const SLOTS = 123 + 18 * GRID;
export const ATLAS_H = 2060 + 18 * PITCH;
export const slotAt = (s) => {
  let b = BLOCKS[0];
  for (const q of BLOCKS) if (s >= q[0]) b = q;
  const i = s - b[0];
  return [b[1] + (i % b[3]) * PITCH, b[2] + ((i / b[3]) | 0) * PITCH];
};
