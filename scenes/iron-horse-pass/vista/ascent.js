//
export const ASCENT_EDIT = [
  //
  //
  {
    name: 'Opened up',
    slot: 'Opened up',
    t0: 0,
    t1: 4.5,
    mm: 24,
    exposure: 1.15,
    aperture: 8,
    shutter: 1 / 60,
    move: [1, 0.6, 0, 0.4],
    eye: {
      ref: 'track',
      at: [
        [0, [-92, 54, 9]],
        [0.65, [-87, 30, 7]],
        [1, [-85, 23, 6]],
      ],
    },
    aim: {
      ref: 'train',
      at: [-6, 0, 2.5],
      follow: 0.8,
      soft: true,
      frame: [
        [0, [0.56, 0.56]],
        [0.65, [0.56, 0.61]],
        [1, [0.56, 0.63]],
      ],
    },
    focus: { ref: 'train', at: [-6, 1, 2] },
    grade: { contrast: 1.08, warmth: 0.1, lift: 0.4, shade: [1.12, 1.1, 1.08] },
    tags: { subjects: ['train', 'trestle', 'mountains', 'rock'], distance: 'medium', angle: 'level', light: 'low-sun' },
  },
  { keep: 'Slip and bite', name: 'Slip and bite', t0: 4.5, t1: 7.5 },
  //
  {
    name: 'Gathering speed',
    slot: 'Gathering speed',
    t0: 7.5,
    t1: 12.5,
    mm: 29,
    exposure: 1.05,
    aperture: 5.6,
    shutter: 1 / 60,
    move: [1, 1, 0, 0],
    eye: {
      ref: 'train',
      at: [
        [0, [15, 10.8, 4.6]],
        [0.5, [13.6, 10, 5.2]],
        [1, [11.5, 9.4, 5.8]],
      ],
    },
    aim: {
      ref: 'train',
      at: [-6, 0.5, 2.5],
      frame: [
        [0, [0.38, 0.7]],
        [1, [0.375, 0.715]],
      ],
    },
    focus: { ref: 'train', at: [-4, 1, 2.2] },
    grade: { lift: 0.3, contrast: 1.06, warmth: 0.06, light: 0.2 },
    tags: {
      subjects: ['locomotive', 'mountains', 'forest', 'steam'],
      distance: 'medium',
      angle: 'level',
      light: 'low-sun',
    },
  },
  //
  {
    name: 'Under way',
    slot: 'Under way',
    t0: 12.5,
    t1: 16,
    mm: 27,
    exposure: 1.1,
    aperture: 8,
    shutter: 1 / 60,
    move: [1, 1, 0, 0],
    eye: {
      ref: 'train',
      at: [
        [0, [32, 58, 15]],
        [1, [24, 44, 11.5]],
      ],
      follow: 0.7,
    },
    aim: {
      ref: 'train',
      at: [
        [0, [-16, 0, 0]],
        [1, [-12, 0, 0.5]],
      ],
      follow: 0.8,
      soft: true,
      frame: [
        [0, [0.62, 0.765]],
        [1, [0.61, 0.765]],
      ],
    },
    focus: { ref: 'train', at: [-6, 1, 2] },
    grade: { contrast: 1.08, lift: 0.35, warmth: 0.08, shade: [1.1, 1.08, 1.06] },
    tags: { subjects: ['train', 'trestle', 'forest', 'mountains'], distance: 'wide', angle: 'high', light: 'low-sun' },
  },
];
