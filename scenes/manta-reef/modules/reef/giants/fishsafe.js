import { SPECIES } from '../corals/species.js';
import { H, STRIDE } from '../corals/site.js';
import { getPool } from '../lib/pool.js';

import { preloadEnvelope, envelope } from '../grown/load.js';

const GROW_URL = new URL('../corals/grow.worker.js', import.meta.url).href,
  IW = 6;

export async function fishSafe(D, count, keep) {
  const stays = new Uint8Array(count);
  for (const i of keep) stays[i] = 1;
  const gone = [];
  for (let i = 0; i < count; i++)
    if (!stays[i] && D[i * STRIDE + H.dist] < 26 && D[i * STRIDE + H.R] > 0.12) gone.push(i);
  const pool = getPool(),
    out = [],
    jobs = [],
    env = await preloadEnvelope();
  for (let s = 0; s < gone.length; s += 16) {
    const L = gone.slice(s, s + 16),
      sub = new Float32Array(L.length * STRIDE);
    L.forEach((i, m) => sub.set(D.subarray(i * STRIDE, (i + 1) * STRIDE), m * STRIDE));
    const known = L.map((i) => envelope(env, D, i * STRIDE));
    if (known.every(Boolean)) {
      const inf = new Float32Array(L.length * IW);
      known.forEach((e, m) => inf.set(e, m * IW));
      jobs.push([L, inf]);
      continue;
    }
    jobs.push(pool.run(GROW_URL, sub, [sub.buffer]).then((r) => [L, r.info]));
  }
  for (const [L, info] of await Promise.all(jobs))
    L.forEach((i, m) => {
      const g = (k) => D[i * STRIDE + H[k]],
        F = SPECIES[g('sp')],
        R = g('R');
      const [h, cx, cy, cz, , foot] = info.subarray(m * IW, m * IW + IW);
      const base = [g('x'), g('y'), g('z')],
        axis = [g('ax'), g('ay'), g('az')];
      if (F.form === 'table') {
        const lift = g('lift');
        out.push({
          base: [base[0], base[1] - lift, base[2]],
          axis,
          slabs: [
            [0, lift - 0.06, foot * 1.1],
            [lift - 0.06, lift + 0.12, R * 0.8],
          ],
          solid: F.solid,
        });
      } else if (F.form === 'shelf')
        out.push({ base: [cx, cy - 0.05, cz], axis, slabs: [[0, 0.1, R * 0.7]], solid: F.solid });
      else if (F.form === 'massive')
        out.push({
          base,
          axis,
          slabs: [
            [-0.05, h * 0.55, R * 0.85],
            [h * 0.55, h, R * 0.6],
          ],
          solid: 1,
        });
      else
        out.push({
          base,
          axis,
          slabs: [[-0.05, Math.max(0.04, h), R * (F.form === 'crust' ? 0.9 : 0.75)]],
          solid: F.solid,
        });
    });
  return out;
}
