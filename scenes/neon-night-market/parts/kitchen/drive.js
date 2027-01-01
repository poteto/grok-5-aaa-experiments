import { DUR, WOK_AT, LADLE_AT, BURNER, FWD } from './layout.js';

export const WOK = { R: 0.21, D: 0.115, K: 0.115 / (0.21 * 0.21), wall: 0.004 };
export const CUP = [0, -0.012, 0.36];
export const xf = (M, x, y, z, o = 0) => [
  M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3],
  M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7],
  M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11],
];

const FIXED = new WeakMap();

export function makeDrive() {
  const wok = () => WOK_AT.slice(),
    ladle = () => LADLE_AT.slice();
  const drive = { dur: DUR, wok, ladle, burner: { ...BURNER }, fwd: FWD.slice(), shape: WOK, cup: CUP };
  FIXED.set(drive, { wok, ladle });
  return drive;
}

export const fixedOf = (drive) => FIXED.get(drive) || null;
