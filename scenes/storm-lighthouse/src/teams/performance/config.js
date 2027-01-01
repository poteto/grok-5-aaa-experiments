export default {
  default: 'live',
  profiles: {
    live: {
      scale: 0.7,
      lod: 0.4,
      surfaceQuality: 'live',
      budget: { caps: { weather: { steps: 28, farSteps: 20 } } },
      geometry: { enabled: true, pixelError: 0.6 },
      options: { soft: { flag: false } },
      off: [],
      disable: ['rain'],
    },
    full: {
      scale: 0.8,
      lod: 1,
      surfaceQuality: 'full',
      budget: {},
      geometry: { enabled: false },
      options: {},
      off: [],
      disable: [],
    },
  },
};
