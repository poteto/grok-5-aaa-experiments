//
//
export const TEXEL0 = 0.0005;
export const NL = 6; //
export const SLOT = 128,
  GUT = 8,
  INNER = SLOT - 2 * GUT,
  MIPS = 3;
export const COLS = 16,
  ROWS = 13;
export const AW = COLS * SLOT,
  AH = ROWS * SLOT;
export const APRON = 8;
export const SC = SLOT + 2 * APRON;
export const BATCH = 8;
export const S0 = -200,
  SLEN = 152;
export const L0 = -3.584,
  LLEN = 8.064;
export const RK = 0.5,
  RSTRIP = 0.224; //
export const TK = 0.5,
  TSTRIP = 0.448,
  TLEN = 1.568; //
export const NTIE = 272;
export const NPAGE = COLS * ROWS;
//
export const GRAIN = 0.112,
  IRON0 = 0.168,
  NIRON = 4,
  IK = 0.75;

export const CHARTS = [
  { name: 'bed', w: SLEN, h: LLEN },
  { name: 'rail', w: SLEN * RK, h: RSTRIP * 4 },
  { name: 'tie', w: TLEN, h: TSTRIP * NTIE },
  { name: 'grain', w: 0.448, h: 0.224 },
];
export const pageM = (l) => TEXEL0 * INNER * (1 << l);
{
  let off = 0;
  for (const c of CHARTS) {
    c.lv = [];
    for (let l = 0; l < NL; l++) {
      const m = pageM(l),
        nx = Math.ceil(c.w / m - 1e-6),
        ny = Math.ceil(c.h / m - 1e-6);
      c.lv.push({ nx, ny, off });
      off += nx * ny;
    }
  }
  CHARTS.total = off;
}
export const ICOL = 0.07;
