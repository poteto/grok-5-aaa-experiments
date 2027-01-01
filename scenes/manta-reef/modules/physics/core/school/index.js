import {
  num,
  vec3,
  hashSeed,
  makeRng,
  cleanKeys,
  resample,
  resampleHermite,
  smoothChannel,
  newManta,
  readManta,
  pushOut,
} from './util.js';
import { simulateStream, STREAM_DEFAULTS } from './stream.js';
import { simulateHover, HOVER_DEFAULTS } from './hover.js';

import { simulateCruise, cruiseFish, CRUISE_DEFAULTS } from './cruise.js';

export const defaults = {
  stream: { ...STREAM_DEFAULTS },
  hover: { ...HOVER_DEFAULTS },
  cruise: { ...CRUISE_DEFAULTS },
};
const KINDS = { stream: STREAM_DEFAULTS, hover: HOVER_DEFAULTS, cruise: CRUISE_DEFAULTS };

function gridAt({ data, nx, nz = nx, x0 = 0, z0 = 0, cell }) {
  const cx = Array.isArray(cell) ? cell[0] : cell,
    cz = Array.isArray(cell) ? cell[1] : cell;
  return (x, z) => {
    const fx = Math.min(Math.max((x - x0) / cx, 0), nx - 1.000001),
      fz = Math.min(Math.max((z - z0) / cz, 0), nz - 1.000001);
    const i = fx | 0,
      j = fz | 0,
      k = j * nx + i,
      u = fx - i,
      v = fz - j;
    return (data[k] * (1 - u) + data[k + 1] * u) * (1 - v) + (data[k + nx] * (1 - u) + data[k + nx + 1] * u) * v;
  };
}

export function simulateSchool(spec, env) {
  spec = spec || {};
  env = env || {};
  const tf = env.floor !== undefined ? env.floor : env.terrain;
  if (tf && typeof tf === 'object' && tf.data) env = { ...env, floor: gridAt(tf) };
  else if (env.floor === undefined && env.terrain != null) env = { ...env, floor: env.terrain };
  const kind = spec.kind === 'hover' || spec.kind === 'cruise' ? spec.kind : 'stream';
  const cruise = kind === 'cruise';
  const D = KINDS[kind];
  const O = { ...D };
  for (const src of [spec.options, spec]) {
    if (!src) continue;
    for (const k of Object.keys(D)) if (typeof D[k] === 'number') O[k] = num(src[k], O[k]);
    if (src.mantaRadii) O.mantaRadii = vec3(src.mantaRadii, O.mantaRadii);
    if (src.facing && src.facing.length >= 2) O.facing = src.facing;
  }
  O.preroll = Math.max(0, Math.min(30, O.preroll));
  const n = Math.max(0, Math.floor(num(spec.count, kind === 'hover' ? 200 : cruise ? 5 : 2000)));
  const t0 = num(spec.t0, 0),
    t1 = Math.max(t0, num(spec.t1, t0 + 8)),
    fps = Math.max(1, num(spec.fps, 20));
  const L =
    num(spec.length, 0) > 0
      ? spec.length
      : kind === 'hover'
        ? 0.08
        : cruise
          ? spec.lengthRange
            ? 0.5 * (spec.lengthRange[0] + spec.lengthRange[1])
            : 0.55
          : 0.25;
  const speed = num(spec.speed, 0) > 0 ? spec.speed : kind === 'hover' ? 3 * L : cruise ? 1.6 * L : 1.0;
  const keys = cleanKeys(spec.path);
  const hasCenter = !!(spec.center && spec.center.length >= 3);
  const center = vec3(spec.center, keys.length ? [keys[0][1], keys[0][2], keys[0][3]] : [0, -8, 0]);
  const sc = Math.cbrt((Math.max(n, 10) * (1.45 * L) ** 3) / 4.19);
  let ext = vec3(
    spec.extent,
    kind === 'hover' ? [0.8, 0.5, 0.8] : cruise ? [3 + 0.3 * n, 0.8, 2.5 + 0.2 * n] : [1.9 * sc, 0.5 * sc, 1.05 * sc],
  ).map((v) => Math.max(Math.abs(v), L));
  if (spec.extentIsFull) ext = ext.map((v) => v * 0.5);
  const current =
    spec.current && spec.current.length === 2
      ? [+spec.current[0] || 0, 0, +spec.current[1] || 0]
      : vec3(spec.current, [0, 0, 0]);
  const seed = hashSeed(spec.seed);
  const C = { spec, n, t0, t1, L, speed, center, hasCenter, ext, current, seed };
  const frames = Math.round((t1 - t0) * fps) + 1;
  const data = new Float32Array(frames * n * 8);
  const hz = Math.max(5, Math.min(120, O.stepHz));
  let dt,
    direct = false;
  if (Math.abs(fps - hz) / hz < 0.26) {
    dt = 1 / fps;
    direct = true;
  } else if (fps > hz) dt = Math.max(1, Math.round(fps / hz)) / fps;
  else dt = 1 / (Math.round(hz / fps) * fps);
  const span = (frames - 1) / fps;
  const nS = direct ? frames : Math.ceil(span / dt - 1e-9) + 1;
  const S = direct ? data : new Float32Array(nS * n * 8);
  const rec = {
    dt,
    nS,
    put(k, P, V, Y, A) {
      let o = k * n * 8;
      for (let i = 0, j = 0; i < n; i++, j += 3, o += 8) {
        S[o] = P[j];
        S[o + 1] = P[j + 1];
        S[o + 2] = P[j + 2];
        S[o + 3] = V[j];
        S[o + 4] = V[j + 1];
        S[o + 5] = V[j + 2];
        S[o + 6] = Y[i];
        S[o + 7] = A[i];
      }
    },
  };
  const cf = cruise ? cruiseFish(n, L, O, seed, spec) : null;
  if (n > 0) {
    if (kind === 'hover') simulateHover(C, env, O, rec);
    else if (cruise) simulateCruise(C, env, O, rec, cf);
    else simulateStream(C, env, O, rec);
    if (!direct) {
      (kind !== 'hover' ? resampleHermite : resample)(S, nS, n, dt, data, frames, fps);
      const M = newManta();
      for (let f = 0; f < frames; f++) {
        readManta(env, t0 + f / fps, M, O);
        if (M.on) for (let i = 0; i < n; i++) pushOut(M, data, (f * n + i) * 8, 0.25 * L);
      }
    }
    smoothChannel(data, n, frames, 6, Math.round(fps / 10));
    smoothChannel(data, n, frames, 7, 1);
  }
  if (cf) return { count: n, frames, fps, t0, data, fish: cf };
  const rng = makeRng(hashSeed(seed + ':fish'));
  const fish = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const z = Math.max(-2.2, Math.min(2.2, rng.gauss()));
    fish[i * 4] = L * Math.max(0.5, 1 + O.lengthVar * z);
    fish[i * 4 + 1] = Math.min(0.999999, rng());
    fish[i * 4 + 2] = Math.min(0.999999, rng());
    fish[i * 4 + 3] = Math.min(0.999999, rng());
  }
  return { count: n, frames, fps, t0, data, fish };
}
