import { makeRng } from './kit.js';
import { LEGACY_ON, gust, poolField, DUR, WATER } from './phys-env.js';
import { Drops } from './phys-drop.js';
import { FALLS, emitFalls } from './phys-fall.js';
import { buildHero } from './phys-hero.js';
import { buildFloat, GATHER } from './phys-float.js';
import { simCache } from '../../engine/spd/load/cache-sim.js';
export { gust, FALLS };

const CT = (t) => (t > 0 ? (t < DUR ? t : DUR) : 0);

const SHORE_ROCKS = [
  [-2.33, -2.49, 0.17],
  [0.36, -2.52, 0.2],
];

const emptySim = () => ({
  bodies: [],
  pose(i, t, out) {
    out.fill(0, 0, 16);
    out[0] = out[5] = out[10] = 1;
    return out;
  },
  deform(i, t, outPos) {
    return outPos;
  },
  drops: { max: 0 },
  droplets() {
    return 0;
  },
  impacts: () => [],
  focus: [],
  info: { bytes: 0, spills: [], fallers: [], dropPeak: 0, dropTotal: 0 },
});

export function createSim(rng = makeRng(1), opts = {}) {
  if (!LEGACY_ON) return emptySim();
  const seed = typeof rng === 'number' ? rng : typeof rng === 'function' ? Math.floor(rng() * 4294967296) : 1;
  const R = (k) => makeRng((seed ^ Math.imul(k, 0x85ebca6b)) >>> 0);
  const rocks = [...(opts.footRocks === false ? [] : SHORE_ROCKS), ...(opts.rocks || [])];
  const D = new Drops(),
    field = poolField(rocks),
    memo = simCache(seed, [rocks, DUR, WATER, FALLS]);
  const hero = buildHero(R(1), D, field, memo?.('hero', D, 0));
  if (opts.falls !== false) emitFalls(D, R(2), field);
  const ov = FALLS[1],
    src = [];
  for (const e of D.imp) if (e[2] === WATER && e[4] > 0.3) src.push([e[0], e[1], e[3], e[4]]);
  if (opts.fallImpacts) src.push(...opts.fallImpacts);
  const fl = buildFloat(R(4), D, field, ov.to, src, memo?.('float', D, src));
  opts.rain?.(D);
  D.finish();
  const bodies = [{ name: 'hero-leaf', mat: 'leaf', geometry: hero.geometry, count: 1, soft: true }];
  const softs = [hero.deform];
  const still = (t, out) => {
    out.fill(0, 0, 16);
    out[0] = out[5] = out[10] = 1;
    out[14] = 1;
    out[15] = hero.fill(t);
  };
  const posers = [still];
  for (const b of fl.bodies) {
    bodies.push({ name: b.name, mat: b.mat, geometry: b.geometry, count: b.count });
    posers.push((t, out) => fl.pose(b, t, out));
  }
  softs[bodies.length] = hero.crown.deform;
  bodies.push({ name: 'hero-companions', mat: 'leaf', geometry: hero.crown.geometry, count: 1, soft: true });
  posers.push((t, out) => {
    out.fill(0, 0, 16);
    out[0] = out[5] = out[10] = 1;
    out[14] = 0.25;
  });
  const I = D.I,
    nI = I.length / 5,
    LIFE = 2.5;
  function impacts(t) {
    t = CT(t);
    let lo = 0,
      hi = nI;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (I[m * 5] <= t) lo = m + 1;
      else hi = m;
    }
    const res = [];
    for (let i = lo - 1; i >= 0; i--) {
      const age = t - I[i * 5];
      if (age > LIFE) break;
      res.push({ x: I[i * 5 + 1], z: I[i * 5 + 3], age, strength: I[i * 5 + 4], y: I[i * 5 + 2] });
    }
    if (res.length > 16) {
      const sc = (e) => e.strength * (1 - (e.age / LIFE) * 0.8);
      res.sort((a, b) => sc(b) - sc(a));
      res.length = 16;
      res.sort((a, b) => a.age - b.age);
    }
    return res;
  }
  return {
    bodies,
    pose(i, t, out) {
      posers[i](CT(t), out);
      return out;
    },
    deform(i, t, outPos, outNrm) {
      if (softs[i]) softs[i](CT(t), outPos, outNrm);
      else {
        outPos.set(bodies[i].geometry.position);
        if (outNrm) outNrm.set(bodies[i].geometry.normal);
      }
      return outPos;
    },
    drops: { max: D.max },
    droplets(t, out) {
      t = CT(t);
      return hero.rider(t, out, D.sample(t, out), Math.min(D.max, out.length >> 3));
    },
    impacts,
    focus: [
      { name: 'hero-leaf', center: hero.center, radius: 0.55 },
      { name: 'fountain-fall', center: [ov.from[0], 0.5, ov.from[2]], radius: 0.9 },
      { name: 'leaf-raft', center: [GATHER[0] + 0.25, WATER, GATHER[1] + 0.1], radius: 0.6 },
    ],
    info: {
      bytes: D.bytes + hero.bytes + fl.bytes,
      spills: hero.spills,
      fallers: fl.fallers,
      dropPeak: D.peak,
      dropTotal: D.n,
    },
  };
}
