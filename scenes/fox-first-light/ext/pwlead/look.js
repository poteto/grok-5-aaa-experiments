export const LOOK = {
  options: {
    pwcrumb: { rules: { every: 0.15, debris: 32, side: [0.9, 0.4], near: 0.6 } },
    pwgroom: {
      launch: 0.95,
      hostLaunch: 0.85,
      burst: 1.1,
      burstGrain: 0.95,
      amount: { reach: 1.12, tall: 0.85, spray: 1200, cloud: 0.14, fanCloud: 0.05 },
    },
    pwtrench: {
      shape: {
        W: 0.045,
        front: 0.066,
        tail: 0.21,
        ramp: 2.1,
        tailW: 0.85,
        depth: 0.1,
        dMin: 0.09,
        dMax: 0.12,
        drag: 0.026,
        dragW: 0.023,
        breaks: 0.45,
      },
      sink: { taper: 0.4 },
    },
    pwsoft: { o: { midV: 0.4, lump: 0.35, brk: 0.75, depth: 0.9, far: 1.15, near: 1.35, lift: 0.6 } },
  },
  tune: { 'pwtrench.drag': 0.75, 'pwcake.fling': 0.75 },
};

LOOK.metered = [
  [-0.54, 1.18, -1.84, 3.28],
  [-0.46, 1.15, -2.02, 3.43],
  [-0.53, 1.1, -1.92, 3.74],
  [-0.58, 1.2, -1.7, 3.16],
  [-0.48, 1.09, -1.95, 3.87],
  [-0.57, 1.2, -1.66, 2.92],
];
