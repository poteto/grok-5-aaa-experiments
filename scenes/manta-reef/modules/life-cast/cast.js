import { SPECIES, SP } from './species.js';
import { GAIT, makeEnv, simulate } from './sim.js';
import { HOMES } from './homes.js';

export async function cast(ctx, canopy) {
  const env = await makeEnv(ctx, canopy),
    fish = [];
  fish.env = env;
  for (const h of HOMES) {
    const G = GAIT[h.name],
      sp = SP[h.name];
    if (!G || sp === undefined) continue;
    const min = G.ground ? 0.08 : 0.3;
    const free = (p) => {
      const q = p.slice();
      for (let i = 0; i < 8 && env.sdf(...q) < min; i++) q[1] += 0.15;
      return env.sdf(...q) >= min ? q : null;
    };
    const spots = h.spots.map(free).filter(Boolean),
      start = free(h.start);
    if (!start || spots.length < 2) continue;
    const events = h.events.map((e) =>
      e.spots
        ? {
            ...e,
            spots: e.spots
              .map(free)
              .filter(Boolean)
              .concat(e.spots.some(free) ? [] : spots),
          }
        : e.to
          ? { ...e, to: free(e.to) || spots[0], via: e.via && { ...e.via, to: free(e.via.to) || spots[0] } }
          : e,
    );
    fish.push(simulate(env, { ...h, start, spots, events, sp, size: SPECIES[sp].len * (h.scale || 1), gait: G }));
  }
  return fish;
}
