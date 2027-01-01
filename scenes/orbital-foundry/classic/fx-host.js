//
import * as core from './fx-core.js';
import { createFx as standin } from './fx.js';
export const createCore = (d, o) => core.createFx(d, { seed: o.seed, melts: o.melts, welds: o.welds, vents: o.vents });
export const adapt = (f) => ({ ...f, t: f.local, frame: f.frameIndex, sunColor: f.sun.irradiance.map((c) => c * 6) });
export const createFx = (d, o) => standin(d, { ...o, classic: { createCore, adapt } });
export { precompile } from './fx.js';
