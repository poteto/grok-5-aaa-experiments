import { liveOn, group, tagOf } from './live.js';

export function liveGroup(E, job, tune) {
  if (!liveOn(tune) || job.levels.length < 2 || job.o.live === false) return null;
  return group(E, job, tune);
}

export async function deliver(job, make, env) {
  const g = env.put ? liveGroup(env.E, job, env.tune) : null;
  if (g) {
    const parts = g.keep.flatMap((k, i) =>
      job.levels[k].parts.flatMap((p) => make(p, k)).map((q) => ({ ...q, name: `${q.name}-${tagOf(g, i)}` })),
    );
    await env.put(parts);
    return [];
  }
  const parts = job.levels[job.level].parts.flatMap((p) => make(p, job.level));
  if (env.put) {
    await env.put(parts);
    return [];
  }
  return parts;
}
