//
export const CARS = [3, 4, 5, 8];
export const K = 128; //
export const X0 = -13.2,
  Y1 = 4.8,
  Z0 = -1.7;
export const SW = 1696,
  SH = 512,
  RH = 436,
  EW = 436;
export const AW = SW,
  AH = SH * 3 + RH; //
//
export const FACES = [
  [0, 0, SW, SH],
  [0, SH, SW, SH],
  [0, 2 * SH, SW, RH],
  [0, 2 * SH + RH, EW, SH],
  [EW + 16, 2 * SH + RH, EW, SH],
];
//
export const project = [
  (x, y, z) => [x - X0, Y1 - y, z],
  (x, y, z) => [x - X0, Y1 - y, -z],
  (x, y, z) => [x - X0, z - Z0, y],
  (x, y, z) => [z - Z0, Y1 - y, x],
  (x, y, z) => [z - Z0, Y1 - y, -x],
];
//
export const AXES = [
  [
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, 1],
  ],
  [
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
  ],
  [
    [1, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, 1],
    [0, -1, 0],
    [1, 0, 0],
  ],
  [
    [0, 0, 1],
    [0, -1, 0],
    [-1, 0, 0],
  ],
];
