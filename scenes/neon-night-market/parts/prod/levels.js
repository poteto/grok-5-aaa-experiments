export const LEVELS = {
  default: 'full',
  full: {},
  live: { stream: 1, parity: 1, shortShutter: 0, oneSample: 1, dof: 1, coc: 24, blur: 1, parts: {}, extra: {} },
};

export const FALLBACK = {
  kitchen: (info, P) => ({
    sub: 1,
    sides: 4,
    fireOpts:
      info.fire !== undefined
        ? { quality: info.fire, ...(P.stream && info.fireStream ? { stream: 1 } : {}) }
        : { stepScale: 2.5 },
  }),
};
