export const SHOW = {
  views: ['wide', 'wok', 'produce', 'steamers', 'counter'],
  shots: [
    { name: 'wide', t0: 0, t1: 3, from: 0, rate: 1 },
    { name: 'wok', t0: 3, t1: 6, from: 0, rate: 1 },
    { name: 'produce', t0: 6, t1: 9, from: 0, rate: 1 },
    { name: 'steamers', t0: 9, t1: 12, from: 0, rate: 1 },
    { name: 'counter', t0: 12, t1: 15, from: 0, rate: 1 },
  ],
  maxPixels: 2073600,
  flare: { shot: 1, t: 1.47, span: 1.03, x: 0.527, y: 0.546, size: 0.6, at: [-1.05, 0.859, -3.6], kind: 'steam' },
};
