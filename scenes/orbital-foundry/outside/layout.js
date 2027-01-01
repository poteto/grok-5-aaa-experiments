//
//
//
const S = 6;
export const L = {
  version: 2,
  shift: S,
  ship: { x0: -26, x1: 26, r: 4.5, noseX: 12.4, noseArc: 24.8, tipR: 0.8, ring: 1.83, tileFrom: 85, tileTo: 275 },
  hatch: { x: 6.5 + S, th: 50, w: 1.2, len: 1.5, depth: 2.6 },
  bay: { x: 0.5 + S, th: 55, w: 1.4, len: 1.8, depth: 0.5 },
  //
  foot: { x: 8.2, th: 57, h: 0.35, pitch: 60, yaw: -8 },
  //
  rails: [
    { id: 'fwd', from: [7.6 + S, 63], to: [4.6 + S, 63], h: 0.12 },
    //
    { id: 'aft', from: [9.2, 67], to: [-1.0 + S, 67], h: 0.12 },
    { id: 'sill', from: [5.6 + S, 41], to: [7.4 + S, 41], h: 0.12 },
    //
    { id: 'push', from: [4.6 + S, 59], to: [4.6 + S, 67], h: 0.12 },
  ],
  panel: { x: 3.7 + S, th: 65, len: 1.2, w: 1.0 },
  windows: { x: 17.5, count: 10, th0: -45, th1: 45 },
  bag: { size: [0.7, 0.5, 0.42], mass: 90 },
  //
  stow: { size: [0.74, 0.54, 0.4], mass: 15 },
  //
  shots: { wide: 5, lock: 6, work: 7, close: 5, 'work-2': 7 },
  //
  energy: 1,
  energies: { slower: 0.5, main: 1, calm: 0.5, bold: 1.6 },
};
//
const R0 = 4.5,
  RHO = 24.8,
  TIP = 0.8,
  CY = R0 - RHO,
  DC = Math.sqrt((RHO - TIP) ** 2 - CY ** 2);
const X0 = 26 - (DC + TIP),
  XJ = X0 + (DC * RHO) / (RHO - TIP);
export function radius(x) {
  if (x <= X0) return R0;
  if (x <= XJ) {
    const d = x - X0;
    return Math.sqrt(RHO * RHO - d * d) + CY;
  }
  const d = Math.min(TIP, x - (X0 + DC));
  return Math.sqrt(Math.max(0, TIP * TIP - d * d));
}
export function normal(th) {
  const a = (th * Math.PI) / 180;
  return [0, Math.cos(a), Math.sin(a)];
}
export function hull(x, th, h = 0) {
  const n = normal(th),
    r = radius(x) + h;
  return [x, n[1] * r, n[2] * r];
}
export default L;
