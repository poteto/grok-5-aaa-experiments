import { H, STRIDE } from '../corals/site.js';
import { SPECIES } from '../corals/species.js';
import { hash, noise } from '../corals/util.js';
import { isThicket } from './habitat-stands.js';

export function fuseCanopy(D, count, CD, out, CW, { reach = 1.1, share = 0.45 } = {}) {
  const g = (i, k) => D[i * STRIDE + H[k]],
    S = 1.5,
    bins = new Map(),
    key = (i, j) => (i + 512) * 1024 + j + 512;
  const on = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (!g(i, 'clone') || !isThicket(SPECIES[g(i, 'sp')].form)) continue;
    on[i] = 1;
    const k = key(Math.floor(g(i, 'x') / S), Math.floor(g(i, 'z') / S));
    let l = bins.get(k);
    if (!l) bins.set(k, (l = []));
    l.push(i);
  }
  const aoS = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    if (!on[i]) continue;
    const o = i * 24,
      h = i * CW,
      x = CD[o],
      y = CD[o + 1],
      z = CD[o + 2],
      cl = g(i, 'clone');
    const bi = Math.floor(g(i, 'x') / S),
      bj = Math.floor(g(i, 'z') / S);
    let w = 0,
      nx = 0,
      ny = 0,
      nz = 0,
      mx = 0,
      my = 0,
      mz = 0,
      ao = 0,
      n = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const j of bins.get(key(bi + a, bj + b)) || []) {
          if (D[j * STRIDE + H.clone] !== cl) continue;
          const q = j * 24,
            dx = CD[q] - x,
            dy = CD[q + 1] - y,
            dz = CD[q + 2] - z,
            d2 = (dx * dx + dy * dy + dz * dz) / (reach * reach);
          if (d2 >= 1) continue;
          const f = (1 - d2) * (CD[q + 3] ** 2 + 0.02);
          w += f;
          mx += f * dx;
          my += f * dy;
          mz += f * dz;
          nx += f * CD[q + 16];
          ny += f * CD[q + 17];
          nz += f * CD[q + 18];
          ao += f * out[j * CW + 7];
          n++;
        }
    aoS[i] = ao / w;
    if (n < 3) continue;
    mx /= w;
    my /= w;
    mz /= w;
    let l = Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    const along = mx * nx + my * ny + mz * nz;
    nx -= (mx - along * nx) * 1.1;
    ny -= (my - along * ny) * 1.1;
    nz -= (mz - along * nz) * 1.1;
    ny += 0.25;
    l = Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    const own = CD[o + 3],
      R2 = own + (Math.max(own, 1.5) - own) * share;
    out[h] = x + mx * 0.3;
    out[h + 1] = y + my * 0.3;
    out[h + 2] = z + mz * 0.3;
    out[h + 3] = R2;
    let ax = out[h + 4] + (nx - out[h + 4]) * share,
      ay = out[h + 5] + (ny - out[h + 5]) * share,
      az = out[h + 6] + (nz - out[h + 6]) * share;
    l = Math.hypot(ax, ay, az);
    out[h + 4] = ax / l;
    out[h + 5] = ay / l;
    out[h + 6] = az / l;
  }
  for (let i = 0; i < count; i++) if (on[i]) out[i * CW + 7] += (aoS[i] - out[i * CW + 7]) * 0.4;
  for (let i = 0; i < count; i++)
    if (SPECIES[g(i, 'sp')].form !== 'crust')
      out[i * CW + 7] *= 1 + 0.28 * noise(g(i, 'x') * 0.5, g(i, 'y') * 0.5, g(i, 'z') * 0.5);
}

export function liftUnderside(M, s, v0, floor = 0.55) {
  const F = M.F,
    S = M.S,
    U = M.U;
  for (let i = v0; i < M.nv; i++) {
    if (S[i * 32 + 13] > 40 || F[i * 8 + 1] > s.y + 0.15) continue;
    const a = U[i * 32 + 20] / 255;
    U[i * 32 + 20] = 255 * (floor + (1 - floor) * a * 0.8);
  }
}

export const legacyTissue = (TM) => TM.HUE !== undefined;
export const legacyTune = {
  grow: 0.85,
  tip: 1.3,
  sat: 1.05,
  trans: 1.05,
  trK: 0.3,
  wet: 0.6,
  fuzz: 0.5,
  fluor: 0.3,
  crown: 1.2,
  model: 0.45,
  acc: 0.6,
  gain: 0.84,
  farG: 0.74,
  mid0: 7.0,
  mid1: 15.0,
  even: 0.6,
  broad: 0.35,
  brk: 0.7,
  hpig: 0.5,
};
export const legacyOpt = { hue: 0.08, fluor: 0.1, spread: 0.5 };

export function sharedDraw(TM, D, count, CD, opt) {
  const CW = TM.CW || 32;
  if (TM.colonyRecord && CW === 32 && !legacyTissue(TM)) {
    const out = new Float32Array(Math.max(1, count) * CW);
    const first = new Map(),
      o2 = { ...opt, stray: 0, jit: 0.025, ljit: 0.04, gain: 0.9, spread: 1.6, du: 0.02, dv: 0.04, tipC: 0.5, ...{} };
    for (let i = 0; i < count; i++) {
      const o = i * STRIDE,
        cl = D[o + H.clone];
      if (!cl) {
        TM.colonyRecord(out, i, (k) => D[o + H[k]], CD, opt);
        continue;
      }
      let a = first.get(cl);
      if (a === undefined) first.set(cl, (a = o));
      const hj = hash(cl, 77, 5),
        jx = ((hj & 255) / 255 - 0.5) * 8,
        jz = (((hj >>> 8) & 255) / 255 - 0.5) * 8;
      TM.colonyRecord(
        out,
        i,
        (k) => (k === 'x' ? D[a] + jx : k === 'z' ? D[a + 2] + jz : D[(k === 'expo' ? a : o) + H[k]]),
        CD,
        o2,
      );
    }
    return out;
  }
  const out = TM.colonyRecords(D, count, CD, opt);
  if (!TM.colonyRecord || CW !== 32) return out;
  const tmp = new Float32Array(out);
  for (let i = 0; i < count; i++) {
    const o = i * STRIDE,
      cl = D[o + H.clone];
    if (!cl) continue;
    const seed = hash(cl, 55, 1) & 0xffffff;
    TM.colonyRecord(tmp, i, (k) => (k === 'seed' ? seed : D[o + H[k]]), CD, opt);
    out.set(tmp.subarray(i * CW + 7, i * CW + 28), i * CW + 7);
  }
  return out;
}

export function canopyTune(K) {
  if (!K || K.farG === undefined || K.capFar === undefined) return undefined;
  return {
    gain: K.gain * 0.95,
    farG: K.farG * 0.8,
    midK: K.midK * 0.7,
    dens: K.dens * 1.08,
    trK: K.trK * 0.9,
    trans: K.trans,
    crown: K.crown * 1.1,
    capFar: K.capFar * 1.2,
    model: Math.max(K.model, 0.55),
    relief: K.relief * 1.2,
    cav: K.cav * 1.25,
    broad: K.broad * 1.6,
    bias: K.bias,
    wet: K.wet * 0.8,
    ltD: K.ltD * 1.2,
    ...{ brNear: K.brNear * 1.4 },
  };
}
