import * as L from '../core/layout.js';
import { FAR, GRIDS } from '../core/grids.js';
import { LAND, FORM, shape, sector, polar, ROCKS } from './land.js';
import { groveCover } from './groves.js';
import { rebakeVale } from './land-apply.js';
import { VALE } from './land-gen.js';
const BV = {};

const st = { on: false, rocks: false, ms: 0 };

export function reshape(S) {
  const t0 = performance.now();
  const lin = (G) => {
    if (!G?.h) return;
    const g = G.G;
    for (let j = 0; j < G.n; j++) {
      const z = g.at(j);
      if (z > 10) continue;
      for (let i = 0; i < G.w; i++) {
        const x = g.at(i);
        if (x > 200) continue;
        const o = j * G.w + i;
        G.h[o] = shape(x, z, G.h[o]);
      }
    }
  };
  lin(S.near);
  lin(S.mid);
  const cover = (x, z, y) => {
    const [d, b] = polar(x, z);
    return Math.min(1, Math.max(0, groveCover((b * Math.PI) / 180, (y - 2.6) / Math.max(d, 60), d, 0.5, 0) * 1.5));
  };
  const F = S.far;
  if (F?.h)
    for (let j = 0; j < FAR.n; j++) {
      if (FAR.rad[j] > 1300) break;
      for (let i = 0; i < FAR.w; i++) {
        const x = FAR.x(i, j),
          z = FAR.z(i, j);
        if (z > 200) continue;
        const w = sector(x, z);
        if (w <= 0) continue;
        const o = j * FAR.w + i;
        F.h[o] = shape(x, z, F.h[o]);
        if (F.m) {
          const k = 0.7 * w;
          F.m[o * 4] += (FORM.rock * 0.8 - F.m[o * 4]) * k;
          F.m[o * 4 + 1] *= 1 - w;
          F.m[o * 4 + 2] += (cover(x, z, F.h[o]) - F.m[o * 4 + 2]) * w;
        }
      }
    }
  const T = S.tile,
    g = GRIDS.tile,
    E = L.eroded;
  if (T?.h && g)
    for (let j = 0; j < T.n; j++) {
      const z = g.az(j);
      if (z < -2750 || z > 200) continue;
      for (let i = 0; i < T.n; i++) {
        const x = g.ax(i);
        if (x < -2750 || x > 800) continue;
        const w = sector(x, z);
        if (w <= 0) continue;
        const o = j * T.n + i;
        T.h[o] = shape(x, z, T.h[o]);
        const far = false;
        if (E?.M && o > 8) {
          const M = E.M,
            q = o * 4;
          if (far) {
            const k = FORM.w;
            if (k > 0) {
              M[q] += (FORM.rock * 230 - M[q]) * k;
              M[q + 1] += (Math.max(0, 0.5 - FORM.rib) * 400 - M[q + 1]) * k;
              M[q + 2] += (Math.min(255, 40 + FORM.rib * 200 + FORM.up * 30) - M[q + 2]) * k;
              M[q + 3] += (Math.max(M[q + 3], 60 + FORM.rock * 120) - M[q + 3]) * k;
            }
          } else {
            M[q] *= 1 - 0.75 * w;
            M[q + 1] *= 1 - 0.6 * w;
          }
        }
        if (T.m && !(i & 3) && !(j & 3)) {
          T.m[o * 4 + 1] *= 1 - w;
          T.m[o * 4 + 2] += (cover(x, z, T.h[o]) - T.m[o * 4 + 2]) * w;
        }
      }
    }
  st.ms = Math.round(performance.now() - t0);
  return S;
}

export async function early(ctx) {
  const o = ctx.options?.bvalley;
  st.on = !(o === false || o === 0 || o?.on === 0);
  BV.on = st.on ? 1 : 0;
  ctx.world.bvalley = st;
  if (!st.on) return;
  if (o && typeof o === 'object') {
    Object.assign(LAND, o.land || {});
    BV.groves = o.groves || null;
    st.rocks = o.rocks !== 0;
  }
  const F = ctx.film;
  if (LAND.on && F._sampling)
    F._sampling = Promise.resolve(F._sampling).then((S) => {
      try {
        reshape(S);
      } catch (e) {
        console.error('[bvalley] ' + (e.stack || e));
      }
      return S;
    });
}

export const ROCK_LOOK = {
  snow: 0.3,
  snowX: { cover: 1.25, minNy: 0.55, drift: 1.5, capK: 1.7 },
  quality: 0.8,
  params: { snow: 1.35, albedo: 1.5, fill: 1.5, ambient: 1.3, sunGain: 0.9, warm: 0.6 },
};
export function rockHeroes() {
  if (!st.on || !st.rocks) return [];
  return ROCKS.map(([x, z, size, kind, h], i) => ({
    kind,
    owner: 'rock',
    x,
    z,
    size,
    seed: 310 + i * 17,
    fixed: true,
    hunt: false,
    opt: { open: 0.8, ...(kind === 'outcrop' ? { low: true } : {}), ...(h ? { height: h } : {}) },
  }));
}

export async function create(ctx) {
  try {
    if (VALE.on) {
      st.vale = { ms: VALE.ms, trees: rebakeVale(ctx.world) };
      st.vale.bakeMs = VALE.bakeMs;
    }
  } catch (e) {
    console.error('[vale] ' + (e.stack || e));
  }
  return null;
}
