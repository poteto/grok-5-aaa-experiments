//
export const SHELF_CAMS = {
  'Opened up': {
    replace: true,
    name: 'Opened up',
    mm: 29,
    exposure: 1.18,
    aperture: 8,
    shutter: 1 / 60,
    move: [0.8, 0.9, 0.3, 0.3],
    eye: {
      ref: 'track',
      at: [
        [0, [-101, 16, 7]],
        [1, [-93, 16, 7]],
      ],
    },
    aim: {
      ref: 'train',
      at: [-6, 0, 2.5],
      follow: 0.75,
      soft: true,
      frame: [
        [0, [0.645, 0.735]],
        [1, [0.675, 0.735]],
      ],
    },
    focus: { ref: 'train', at: [-6, 1, 2] },
    grade: { contrast: 1.08, warmth: 0.1, lift: 0.4, shade: [1.12, 1.1, 1.08] },
  },
  'Gathering speed': {
    replace: true,
    name: 'Gathering speed',
    mm: 28,
    exposure: 1.0,
    aperture: 2.8,
    shutter: 1 / 60,
    move: [1, 1, 0, 0],
    eye: {
      ref: 'train',
      at: [
        [0, [11, 12.6, 0.9]],
        [1, [7.5, 10.8, 0.45]],
      ],
    },
    aim: {
      ref: 'train',
      at: [-6, 0.5, 2.4],
      frame: [
        [0, [0.53, 0.64]],
        [1, [0.52, 0.64]],
      ],
    },
    focus: { ref: 'train', at: [-4, 1, 2.2] },
    grade: { lift: 0.16, contrast: 1.05, light: 0.2 },
  },
};
