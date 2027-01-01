export const OPENINGS = [
  [0, null],
  [2.75, 24.6],
  [4.1, 28.3],
  [0.75, 29.45],
  [5.2, 29.45],
  [1.9, 37.0, 1],
  [3.4, 40.3, 1],
  [4.9, 45.0, 1],
  [1.35, 45.0, 1],
  [0.0, 40.3, 1],
  [2.6, 48.3, 1],
];

export function opening([da, y, up], door, sill) {
  const isDoor = y === null;
  const o = isDoor
    ? { door: true, W: 4.4, H: 5.6, w: 2.3, h: 4.0, sill: 0, rise: 1.15, ring: 0.55, y0: sill }
    : {
        door: false,
        W: up ? 2.2 : 2.5,
        H: up ? 2.7 : 3.0,
        w: up ? 1.1 : 1.25,
        h: up ? 2.0 : 2.25,
        sill: 0.25,
        rise: 0.25,
        ring: up ? 0.3 : 0.34,
        y0: y,
      };
  o.a = door + da;
  o.hw = o.w / 2;
  o.ys = o.sill + o.h - o.rise;
  o.rr = (o.hw * o.hw + o.rise * o.rise) / (2 * o.rise);
  o.cy = o.sill + o.h - o.rr;
  o.spread = Math.asin(Math.min(1, o.hw / o.rr));
  return o;
}

export function surround(o, k, B) {
  const s = k * (1 + 0.7 * B),
    w = 1 + 0.45 * B;
  if (o.door)
    return {
      jamb: 0.8 * w,
      tooth: 0.5 * w,
      out: 0.3 * s,
      ring: 0.8 * w,
      hood: 0.34 * w,
      hoodOut: 0.55 * s,
      key: 0.42 * s,
      sillOut: 0,
      sillH: 0,
      sillW: 0,
    };
  return {
    jamb: (o.ring + 0.24) * w,
    tooth: 0.4 * w,
    out: 0.18 * s,
    ring: (o.ring + 0.3) * w,
    hood: 0.26 * w,
    hoodOut: 0.38 * s,
    key: 0.3 * s,
    sillOut: 0.42 * s,
    sillH: 0.42 * (1 + 0.35 * B),
    sillW: o.hw + (o.ring + 0.24) * w + 0.35 + 0.15 * B,
  };
}
