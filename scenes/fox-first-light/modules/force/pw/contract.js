export const PW = {
  t0: 0.6,
  t1: 19.0,
  lift: 0.07,
  wind: [-0.55, 0, 0.35],
  impact: 10.75,
  launch: 10.19,
  push: 10.023,
  apex: 10.45,
  clear: 11.8,
  shake: [12.47, 13.44],
  leave: 13.84,
  check: 4.42,
  stop: 7.02,
  gather: 8.97,
  land: [-0.09, 0.02, 0.15],
  coil: [-1.63, 0.16, 0.0],
  leapDir: [0.995, 0, 0.104],
};

export const pwTop = (T, x, z) => T.height(x, z) + (T.pwLift ? 0 : PW.lift);
