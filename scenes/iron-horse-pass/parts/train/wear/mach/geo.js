import { Geo } from '../../model/geo.js';
import { cullSmall } from '../../model/cull.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { readSections } from '../../hero/kit.js';
import { K } from '../../hero/locoMap.js';
import { reseed } from './kit.js';
import { MACH, machOn, SEED, MK } from './map.js';
import * as plant from './plant.js';
import * as ch from './chassis.js';
import { drivers } from './drivers.js';
const S = globalThis.MACH_BAKE || !MACH ? null : await readSections('train-wear-mach-ao.bin');
export function build(l) {
  const f = new Geo(l);
  f.setBone(0);
  reseed(7);
  if (l) cullSmall(f, l === 1 ? { size: 0.09, thin: 0.022 } : { size: 0.3, thin: 0.06 });
  plant.heater(f);
  plant.feedPump(f);
  plant.reverse(f);
  ch.stack(f);
  ch.front(f);
  ch.top(f);
  f.sides((sd) => {
    plant.delivery(f, sd);
    plant.steamPipe(f);
    plant.lines(f, sd);
    ch.bracket(f);
    if (l < 2) ch.suspension(f);
    ch.cab(f);
  });
  return f;
}
function displaced(m, t, s, y, z) {
  if (z < 0.6) return false;
  if (s > 3.2 && s < 3.85 && y > 2.8 && y < 3.2 && (t === 92 || t === K.nut)) return true;
  if (s > 3.6 && s < 4.15 && y > 2.2 && y < 2.75 && (t === K.flange || t === K.clamp)) return true;
  if (s > 3.3 && s < 4.7 && y > 2.05 && y < 2.4 && (m === 16 || t === 90)) return true;
  if (s > 5.55 && s < 5.95 && y > L.runY + 0.25 && y < L.runY + 0.35 && z > 1.28 && m === 5) return true;
  return s > 8.9 && s < 9.2 && y > L.runY + 0.2 && y < L.runY + 0.6 && z > 1.1;
}
export function clear(g, v0) {
  if (!machOn()) return;
  const gone = new Uint8Array(g.nv),
    G = g.machGone || [];
  for (let k = 0; k < G.length; k += 2) gone.fill(1, G[k], G[k + 1]);
  for (let i = v0; i < g.nv; i++)
    if (displaced(g.M[i * 4], g.M[i * 4 + 2], -g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2])) gone[i] = 1;
  const I = g.idx.a;
  let n = 0;
  for (let t = 0; t < g.idx.n; t += 3) {
    const i = I[t];
    if (gone[i]) continue;
    I[n] = i;
    I[n + 1] = I[t + 1];
    I[n + 2] = I[t + 2];
    n += 3;
  }
  g.idx.n = n;
}
export function finish(g, v, l) {
  if (!machOn() || v !== 0 || globalThis.MACH_BAKE) return;
  if (l <= 1) drivers(g);
  const f = build(l);
  let a = null;
  try {
    if (S && l < 2) a = S(l, Uint8Array);
  } catch {
    a = null;
  }
  const ok = a && a.length === f.nv;
  for (let i = 0; i < f.nv; i++) {
    const c = (f.M[i * 4 + 3] - SEED) >> 2;
    if (c === MK.frame || c === MK.web) continue;
    f.C[i * 4 + 3] = ok ? a[i] : f.P[i * 3 + 1] < 2.15 ? 190 : 230;
  }
  g.append(f);
}
