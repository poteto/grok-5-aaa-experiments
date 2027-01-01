import { SPOTS4 } from '../p4close/spots.js';
//
export const CROWN = {
  //
  texels: {
    far: 1.6, //
    ground: 3.5, //
    hidden: 4, //
  },
  //
  wear: {
    lo: 0.7,
    hi: 1.0,
    fresh: 0.03, //
    //
    zones: SPOTS4.zones, //
    ragged: 0.35, //
    more: 1.25, //
    dens: 0.15, //
    scale: 0.18, //
    warp: 0.08, //
    round: 0.02, //
    grit: 0.6, //
    crisp: 1.0, //
  },
  //
  light: {
    on: 1, //
    ao: 0.8, //
    form: 0.4, //
    edge: 0.6, //
    key: [-0.36, 0.6, 0.71], //
    dir: 0.85, //
    tone: 0.05, //
    near: 0.9, //
    far: 1.0, //
    lo: 0.6,
    hi: 1.22,
    gain: 1.0, //
    gainShade: 1.08, //
  },
  //
  look: { v: 12, form: 0.3, crisp: 0.45, clarity: 0.38, relief: 0.24, rake: 0.2, contact: 0.32, cleft: 0.45 },
  sky: { occl: 0.8, resp: 0.65 },
  //
  debris: {
    on: 1,
    clusters: 16, //
    per: 34, //
    min: 0.05,
    max: 0.9, //
    mid: 0.3, //
    skew: 0.55, //
    spill: 12, //
    far: 1.35, //
    spread: 1.0,
    tone: 0.84, //
    vary: 0.25, //
    mottle: 0.3, //
    sink: 0.2, //
    sharp: 14, //
    seed: 5,
  },
  //
  rubble: {
    on: 1,
    repose: 33, //
    depth: 1, //
    toe: 0.8, //
    bed: 0.35, //
    hold: 1.4, //
    size: 1, //
    min: 0.12,
    max: 1.0, //
    skew: 0.7, //
    cover: 2.8, //
    crisp: 1, //
    tone: 1.1,
    toneShade: 1.15,
    vary: 0.25,
    model: 1.0, //
    gap: 0.3, //
    sky: 0.75, //
    seed: 21,
  },
};
