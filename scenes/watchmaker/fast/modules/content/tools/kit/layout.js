export const BENCH = { width: 1000, depth: 560, front: 130, back: -430, thickness: 42, edgeRadius: 9, top: 0 };
export const KEY_LIGHT = { position: [-120, 165, -95], target: [0, 4, 0], kelvin: 2900 };
export const SLOTS = {
  loupe: {
    x: -18,
    z: -94,
    yaw: 0,
    r: 24,
    note: 'resting on its side behind the mat, between the screwdriver stand and the oiler stand (moved from 30, -55)',
  },
  partsTray: { x: -98, z: -38, yaw: 0.2, r: 48, note: 'compartmented tray, left of mat' },
  screwdrivers: { x: -62, z: -128, yaw: 0.35, r: 34, note: 'rotating screwdriver stand, back-left' },
  oilers: { x: 28, z: -125, yaw: -0.15, r: 30, note: 'oiler stand with oil cups, behind mat' },
  pithWood: { x: 72, z: -138, yaw: 0.5, r: 16, note: 'pith wood block, right of the oilers' },
  rodico: { x: -30, z: -58, yaw: 0, r: 9, note: 'rodico putty lump just behind mat, left of oilers' },
  dustDome: {
    x: 150,
    z: -215,
    yaw: 0,
    r: 70,
    note: 'glass dome on wooden base, mid background right (moved from 150, -190 to make room for the pocket watch)',
  },
  pocketWatch: { x: 128, z: -40, yaw: -0.6, r: 42, note: 'open pocket-watch case, right' },
  cabinet: { x: -250, z: -360, yaw: 0.12, r: 150, note: 'closed cabinet with small drawers at the back of the bench' },
  lampBase: { x: -250, z: -210, yaw: 0, r: 85, note: 'desk lamp base, back-left; head reaches over toward KEY_LIGHT' },
  looseScrews: { x: 0, z: 0, yaw: 0, r: 45, note: 'scattered on the mat outside the holder radius' },
};
export const CAMERA_ZONE = {
  elevMin: 15,
  elevMax: 46,
  distMin: 160,
  distMax: 310,
  azMin: -30,
  azMax: 22,
  fovY: 9.03,
  target: [3, 11, -2.5],
  corridor: { from: 40, radius: 12 },
};
export function orbit(target, dist, elevDeg, azDeg, fovY = CAMERA_ZONE.fovY) {
  const e = (elevDeg * Math.PI) / 180,
    a = (azDeg * Math.PI) / 180;
  return {
    position: [
      target[0] + dist * Math.cos(e) * Math.sin(a),
      target[1] + dist * Math.sin(e),
      target[2] + dist * Math.cos(e) * Math.cos(a),
    ],
    target: target.slice(),
    fovY,
  };
}
export const CHECK_CAMERAS = {
  main: orbit([3, 11, -2.5], 278, 22, 12),
  left: orbit([3.5, 12, -2.5], 294, 18, 6),
  right: orbit([2, 9.5, -2.5], 264, 26, 18),
  low: orbit([3, 11, -2.5], 278, 18, 12),
  high: orbit([3, 11, -2.5], 278, 26, 12),
  far: orbit([3, 11, -2.5], 294, 22, 12),
  wide: orbit([0, 10, -40], 520, 28, 18, 40),
  top: orbit([0, 0, -60], 700, 89, 0, 40),
};
