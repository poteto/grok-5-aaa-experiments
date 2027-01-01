//
//
import { gunzip, unpack } from '../../../core/util.js';
import { holdCrowns, storedCrown } from './crownpack.js';
import { ascLive } from './cap.js';

const LOAD =
  typeof window !== 'undefined' && typeof fetch === 'function' && !/[?&]ascf(_stored)?=0(&|$)/.test(location.search)
    ? fetch(new URL('../../../assets/forest-ascent-crowns.bin', import.meta.url))
        .then(async (r) => (r.ok ? unpack(await gunzip(await r.arrayBuffer())) : null))
        .catch((e) => {
          console.warn('ascent forest:', e);
          return null;
        })
    : Promise.resolve(null);

//
export async function ascReady(ctx) {
  ascLive.stored = !ctx.baking && ctx.device && +(ctx.param?.('ascf_stored', 1) ?? 1) > 0 ? await LOAD : null;
  holdCrowns(ascLive.stored);
}

//
//
//
export function ascStored(plans, pool) {
  const st = (globalThis.__ascCrowns = { stored: 0, live: 0 }),
    apart = [];
  for (const p of plans) {
    for (const j of p.jobs) {
      const m = p.M.MODELS[j.i];
      if (!m?.asc) continue;
      const b = storedCrown(m, j.sunEl);
      if (b) {
        j.asc = b.slice();
        st.stored++;
      } else st.live++;
    }
    if (!pool) continue;
    const mine = p.jobs.filter((j) => j.asc);
    if (!mine.length) continue;
    apart.push([p, p.jobs, pool.start(mine, true)]);
    p.jobs = p.jobs.filter((j) => !j.asc);
  }
  return () => {
    for (const [p, jobs, a] of apart) {
      const b = p.wait;
      p.jobs = jobs;
      p.wait = async () => {
        const [A, B] = await Promise.all([a(), b ? b() : []]);
        let i = 0,
          k = 0;
        return jobs.map((j) => (j.asc ? A[i++] : B[k++]));
      };
    }
  };
}
