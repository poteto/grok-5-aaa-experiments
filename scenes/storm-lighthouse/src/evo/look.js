import { SPACE, SLOTS, neutral, RIGS } from './params.js';
import { tuneTarget } from '../lookdev.js';

export const FRAME_SLOTS = SLOTS.map((_, i) => ['ev' + i, 4]);

const MAP = [
  ['look', 'keyIntensity', (b, P) => b * P.hard * RIGS[P.rig][2]],
  ['look', 'ambient', (b, P) => b * P.fill],
  ['look', 'exposure', (b, P) => b * 2 ** P.ev],
  ['look', 'tint', (b, P) => [b[0] * (1 + P.keyWarm), b[1], b[2] * (1 - P.keyWarm)]],
  ['look', 'viewMeter', (b, P) => (P.rig ? b * 0.5 : b)],
  ['mods.volume', 'fogScale', (b, P) => b * P.haze],
  ['mods.volume', 'spindrift', (b, P) => b * P.haze],
  ['mods.volume', 'squall', (b, P) => b * P.haze],
  ['mods.volume', 'bankDensity', (b, P) => b * P.haze],
  ['mods.volume', 'stackMist', (b, P) => b * P.haze],
  ['mods.volume', 'key', (b, P) => b * P.skyGlow],
  ['mods.volume', 'ambient', (b, P) => b * P.hazeGain],
  ['mods.weather', 'gain', (b, P) => b * P.weather],
  ['mods.ocean', 'macroAo', (b, P) => b * P.swell],
  ['mods.ocean', 'macroTilt', (b, P) => b * P.swell],
  ['mods.ocean', 'bodyGain', (b, P) => b * P.body],
  ['mods.ocean', 'bubGain', (b, P) => b * Math.sqrt(P.body)],
  ['mods.ocean', 'reflGain', (b, P) => b * P.refl],
  ['mods.ocean', 'roughness', (b, P) => Math.max(0.05, b + P.rough)],
  ['mods.ocean', 'reflBlur', (b, P) => Math.max(0, b + P.rough * 0.6)],
  ['mods.ocean', 'crestGlow', (b, P) => b * P.thru],
  ['mods.ocean', 'surge', (b, P) => b * P.waveScale],
  ['mods.ocean', 'crestK', (b, P) => b * P.waveScale],
  ['mods.ocean', 'apron', (b, P) => b * P.waveScale],
  ['mods.spray', 'density', (b, P) => b * P.sprayDens],
  ['mods.spray', 'shade', (b, P) => b * P.sprayShade],
  ['mods.surge', 'bright', (b, P) => b * Math.sqrt(P.sprayGain * P.foamWhite)],
  ['mods.surge', 'dens', (b, P) => b * P.waveScale],
  ['mods.surf', 'bright', (b, P) => b * P.foamWhite],
  ['mods.surf', 'sprayBright', (b, P) => b * P.sprayGain],
  ['station', 'crevice', (b, P) => b * P.rockCon],
  ['station', 'rockForm', (b, P) => b * P.rockCon],
  ['station', 'rockDetail', (b, P) => b * P.rockCon],
  ['station', 'sunSoft', (b, P) => b / Math.max(0.4, P.hard)],
  ['mods.ocean', 'chopSharp', (b, P) => b / Math.sqrt(P.chop)],
  ['mods.ocean', 'chopFine', (b, P) => b * Math.sqrt(P.chop)],
  ['mods.ocean', 'filmAmt', (b, P) => b * (1 - 0.7 * P.gather)],
  ['mods.ocean', 'veilAmt', (b, P) => b * (1 - 0.6 * P.gather)],
  ['mods.ocean', 'rowsAmt', (b, P) => b * (1 - 0.5 * P.gather)],
  ['mods.ocean', 'capGain', (b, P) => b * (1 + 0.5 * P.gather)],
  ['mods.spray', 'drift', (b, P) => b * (1 + 1.5 * P.shear)],
  ['mods.surf', 'spray', (b, P) => b * P.puffs],
  ['mods.surf', 'churn', (b, P) => b * (0.4 + 0.6 * P.puffs)],
  ['station', 'blockVar', (b, P) => b * (1 - 0.7 * P.calm)],
  ['station', 'worksVar', (b, P) => b * (1 - 0.6 * P.calm)],
  ['station', 'worksGrit', (b, P) => b * (1 - 0.4 * P.calm)],
  ['station', 'streak', (b, P) => b * (1 + 0.8 * P.calm)],
  ['post', 'vignette', (b, P) => b * P.vig],
  ['post', 'bloomStrength', (b, P) => b * P.bloom],
];

export function installEvo(engine, fitted, opts = {}) {
  const base = MAP.map(([t, k]) => {
    const o = tuneTarget(engine, t);
    return o && k in o ? [o, k, Array.isArray(o[k]) ? o[k].slice() : o[k]] : null;
  });
  const ws = Number.isFinite(+opts.waveScale) && +opts.waveScale > 0 ? Math.min(2, Math.max(0.3, +opts.waveScale)) : 1;
  const evo = { P: neutral(), slots: new Float32Array(SLOTS.length * 4), yaw: 0, elev: 0, sig: '', version: 0 };
  evo.set = (vals) => {
    const P = { ...neutral(), ...(vals && Object.keys(vals).length ? { on: 1, ...vals } : {}), waveScale: ws };
    for (const k in SPACE) if (SPACE[k].length === 2) P[k] = Math.max(0, Math.min(SPACE[k][1] - 1, Math.round(P[k])));
    evo.P = P;
    MAP.forEach(([, , f], i) => {
      if (base[i]) base[i][0][base[i][1]] = f(base[i][2], P);
    });
    SLOTS.forEach((s, i) =>
      s.forEach((n, j) => {
        evo.slots[i * 4 + j] = P[n];
      }),
    );
    const R = RIGS[P.rig];
    evo.yaw = R[0] + P.yaw;
    evo.elev = R[1] + P.elev;
    const sig = [
      P.skyMode,
      P.skyMix,
      P.skyGain,
      P.skyCon,
      P.skyGrad,
      P.skyCool,
      P.skyGlow,
      P.skyEnv,
      evo.yaw,
      evo.elev,
    ].join();
    if (sig !== evo.sig) {
      evo.sig = sig;
      engine.envDirty = true;
    }
    evo.version++;
    engine.invalidateHistory();
  };
  evo.write = (f) => {
    for (let i = 0; i < SLOTS.length; i++) f.views['ev' + i].set(evo.slots.subarray(i * 4, i * 4 + 4));
  };
  evo.set({});
  evo.fitted = fitted;
  engine.evo = evo;
  return evo;
}
