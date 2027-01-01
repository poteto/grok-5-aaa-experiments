//
export const MOVES = {
  open1: {
    from: { at: [-400, -20, 0], az: -33, el: 12, dist: 863.832, fov: 37, roll: 4, off: [0.039, 0.145] },
    to: { at: [-400, -20, 0], az: -55, el: 7, dist: 617.974, fov: 37, roll: 4, off: [0.177, 0.27] },
    pace: [0.7, 0.9],
    sky: { at: 1, yaw: 0.329, pitch: -1.48 },
  },
  melt: {
    from: { at: [-653, -21, 4], az: -42, el: 28, dist: 195, fov: 50, roll: 0.5, off: [-0.3943, -0.38] },
    to: { at: [-653, -21, 4], az: -34.5, el: 18.5, dist: 164.3043, fov: 50, roll: 0.5, off: [-0.3825, -0.31] },
    pace: [0.9, 0.7],
    span: [0.1636, 0.9818],
    hidePulpit: true,
  },
};
