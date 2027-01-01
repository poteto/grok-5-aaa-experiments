export const G = 9.81,
  RHO = 1.2,
  WING_AREA = 180;

export function osc(s, goal, acc, w, z, dt) {
  s.v = (s.v + dt * (w * w * (goal - s.x) + acc)) / (1 + 2 * z * w * dt + w * w * dt * dt);
  s.x += s.v * dt;
  return s.x;
}
export const O1 = (x = 0) => ({ x, v: 0 });
