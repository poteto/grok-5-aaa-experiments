//
export const LOOK = {
  canvas: [0.175, 0.158, 0.132],
  woodSat: 0.6,
  woodGain: 1.12,
  logEnd: [0.3, 0.215, 0.145],
  endGain: 0.72,
};
export const woodTone = (c) => {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((x) => (l + (x - l) * LOOK.woodSat) * LOOK.woodGain + 0.004);
};
