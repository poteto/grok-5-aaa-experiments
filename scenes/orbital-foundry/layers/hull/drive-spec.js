//
export const VARIANT = 'regen';

//
const C = -3;
const ring = (n, ry, rz, a0, R, x, L, rt) =>
  Array.from({ length: n }, (_, k) => {
    const a = a0 + (k / n) * Math.PI * 2;
    return [C + Math.sin(a) * ry, Math.cos(a) * rz, R, x, L, rt];
  });
export const ENGINES =
  VARIANT === 'regen'
    ? //
      [[C, 0, 7.4, -482, 19, 2.0], ...ring(4, 14.0, 16.6, Math.PI / 4, 5.9, -481, 15.5, 1.7)]
    : //
      [
        [C + 9.5, 0, 9.2, -481, 23, 1.5],
        [C - 7.5, 11.6, 9.2, -481, 23, 1.5],
        [C - 7.5, -11.6, 9.2, -481, 23, 1.5],
        [C + 9, 17.5, 3.4, -479, 9, 0.9],
        [C + 9, -17.5, 3.4, -479, 9, 0.9],
      ];
