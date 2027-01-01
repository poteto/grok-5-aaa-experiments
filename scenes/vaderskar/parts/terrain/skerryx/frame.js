export const ON = true;
export const LOOK = {
  gain: 1.2,
  tint: [1.02, 1, 0.95],
  glRough: 0.28,
  glSpec: 0.04,
  spec: 0.006,
  wetSpec: 0.01,
  wetRough: 0.75,
  aoPow: 2.1,
  host: 1,
  shadow: 1,
  off: 0,
  cavP: 1.6,
  dRough: 0.4,
  glVar: 0.01,
};
export function reframe(A, meta) {
  if (!ON || !Number.isFinite(meta.yaw)) return null;
  return { ...A, c: Math.cos(meta.yaw), s: Math.sin(meta.yaw) };
}
