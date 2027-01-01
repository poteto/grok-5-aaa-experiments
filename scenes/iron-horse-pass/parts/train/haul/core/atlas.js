//
//
//
export const AW = 1296,
  AH = 976,
  PX = 72; //
export const X0 = -13.4,
  XL = 13.8,
  Y1 = 5.0,
  YL = 4.6,
  Z0 = -1.9,
  ZL = 3.8;
const w = (m) => Math.round(m * PX);
//
export const FACES = [
  [4, 4, w(XL), w(YL)],
  [4, 12 + w(YL), w(XL), w(YL)],
  [4, 20 + 2 * w(YL), w(XL), w(ZL)],
  [12 + w(XL), 4, w(ZL), w(YL)],
  [12 + w(XL), 12 + w(YL), w(ZL), w(YL)],
];
//
export const DEPTH = [
  [-1.9, 3.8],
  [-1.9, 3.8],
  [0.4, 4.6],
  [-13.4, 13.8],
  [-0.4, 13.8],
];
export const ATLAS_CARS = [2, 3, 4, 5, 6, 7, 8];

/*                                                                           */
export function proj(f, x, y, z) {
  switch (f) {
    case 0:
      return [x - X0, Y1 - y, z];
    case 1:
      return [x - X0, Y1 - y, -z];
    case 2:
      return [x - X0, z - Z0, y];
    case 3:
      return [z - Z0, Y1 - y, x];
    default:
      return [z - Z0, Y1 - y, -x];
  }
}
export function unproj(f, u, v, d) {
  switch (f) {
    case 0:
      return [u + X0, Y1 - v, d];
    case 1:
      return [u + X0, Y1 - v, -d];
    case 2:
      return [u + X0, d, v + Z0];
    case 3:
      return [d, Y1 - v, u + Z0];
    default:
      return [-d, Y1 - v, u + Z0];
  }
}
export const FN = [
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
];
//
//
//
export const WX0 = ATLAS_CARS.length * 2,
  WX_LAYERS = Math.ceil(ATLAS_CARS.length / 2);
export const wxSlot = (k) => [WX0 + (k >> 2), (k & 1) * 0.5, ((k >> 1) & 1) * 0.5];
