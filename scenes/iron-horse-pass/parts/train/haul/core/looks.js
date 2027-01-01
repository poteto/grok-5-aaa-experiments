//
//
//
//
//
//
export const LOOKS = {
  2: {
    gain: 1.38,
    sat: 1.1,
    soot: 1.0,
    wIn: 1.0,
    wA: 1.0,
    tint: [0.97, 1.02, 1.06],
    wx: 1.0,
    inkF: 1.4,
    stainK: 0.7,
    stain: [0.11, 0.065, 0.04],
    wR: 0.55,
    wG: 0.6,
    wS: 0.75,
    wL: 0.8,
    con: 1.4,
    hue: [0.95, 1.0, 1.07],
  },
  3: {
    gain: 0.92,
    sat: 0.74,
    ink: 0.25,
    soot: 1.0,
    tint: [1.0, 1.02, 1.08],
    wA: 0.1,
    wx: 0.82,
    wR: 1.1,
    inkC: [0.4, 0.24, 0.08],
    inkF: 0.0,
    wF: 0.75,
    wT: 0.7,
    inkS: 0.95,
    wN: 0.15,
    wG: 0.85,
    hue: [1.04, 1.0, 0.99],
  },
  4: { gain: 1.22, sat: 1.2, soot: 0.5, grime: 0.7, wIn: 1.0, wx: 0.78 },
  5: {
    gain: 1.4,
    sat: 1.3,
    grime: 0.9,
    soot: 0.8,
    stainK: 0.9,
    ink: 1.0,
    tint: [0.93, 1.0, 1.06],
    wIn: 1.0,
    wA: 1.0,
    inkC: [0.04, 0.07, 0.07],
    inkF: 0.6,
    wx: 0.85,
    wR: 0.6,
    wG: 0.75,
    inkS: 0.75,
    hue: [0.85, 1.1, 1.14],
  },
  6: { gain: 1.3, sat: 1.38, grime: 0.8, soot: 0.6, tint: [1.0, 1.08, 1.0], stain: [0.16, 0.07, 0.03], wx: 1.0 },
  7: { gain: 1.18, sat: 1.32, soot: 0.7, wIn: 1.0, wx: 1.0, hue: [1.15, 1.02, 0.84], cv: [0.74, 0.95, 1.55] },
  8: {
    gain: 1.32,
    sat: 1.2,
    tint: [1.0, 1.18, 1.08],
    ink: 0.9,
    soot: 0.8,
    wx: 0.95,
    inkC: [0.17, 0.05, 0.03],
    inkF: 0.6,
    wG: 0.9,
  },
};
//
export const RIDE = { gain: 1, track: 1, slack: 0.15, swing: 1, cloth: 1, lag: 0.18, cars: {}, pulls: [] };
//
//
export const RETAG = { 4: (k, w, r, g, b, y) => (k === 1 && w < 0.08 && y > 1.5 ? 24 : undefined) };
