//
import { Geo } from '../../model/geo.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { Q } from './map.js';
import { buildTender } from './tender.js';
import { buildFront } from './front.js';

export const on = () =>
  !(
    globalThis.HERO_BAKE ||
    globalThis.WEAR_BAKE ||
    globalThis.WEAR_GEAR_BAKE ||
    globalThis.MACH_BAKE ||
    globalThis.HQ_OFF
  );

function drop(g, gone) {
  const I = g.idx.a;
  let n = 0;
  for (let t = 0; t < g.idx.n; t += 3) {
    if (gone(I[t])) continue;
    I[n] = I[t];
    I[n + 1] = I[t + 1];
    I[n + 2] = I[t + 2];
    n += 3;
  }
  g.idx.n = n;
}

export function finish(g, v, l, decals) {
  if (!on() || v > 1) return;
  const f = new Geo(l);
  if (v === 1) {
    drop(g, (i) => g.B[i * 2] === 0);
    if (decals) decals.idx.n = 0;
    buildTender(f);
  } else {
    //
    for (let i = 0; i < g.nv; i++) {
      if (g.B[i * 2] || g.M[i * 4] !== 2 || g.M[i * 4 + 3] >= 192) continue;
      const x = g.P[i * 3],
        y = g.P[i * 3 + 1],
        z = Math.abs(g.P[i * 3 + 2]);
      if (x > -6.01 && x < -5.49 && y > L.runY && y < L.runY + 0.26 && z > 1.11 && z < 1.37) g.M[i * 4 + 2] = Q.lube;
    }
    //
    drop(g, (i) => g.B[i * 2] === 0 && g.M[i * 4] === 12 && (g.M[i * 4 + 1] === 0 || g.M[i * 4 + 1] === 2));
    //
    if (decals) drop(decals, (i) => decals.P[i * 3] < -12);
    buildFront(f);
  }
  g.append(f);
}
