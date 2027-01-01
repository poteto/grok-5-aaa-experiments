import '../boot/relay.js';
import { codec, eventPlants, shared, runSlot } from '../../world/j8/botanist/core.js';
import { evMesh, poseMesh, centroids } from '../../world/j8/botanist/events.js';
import { buffers } from './job.js';
const SLOTS = {
  cover: () => import('../../world/j8/botanist/cover/index.js'),
  fern: () => import('../../world/j8/botanist/fern/index.js'),
  fig: () => import('../../world/j8/botanist/fig/index.js'),
};
const stop = () => {
  throw new Error('needs the page');
};

self.onmessage = async ({ data: { slot, acts, tab, tune, M, nb } }) => {
  try {
    const mod = (await SLOTS[slot]()).default,
      C = codec(tab),
      index = new Map();
    for (const p of eventPlants(acts, C)) {
      p.isEv = true;
      index.set(p.id, { meta: p, load: () => p });
    }
    const floor = [],
      asked = [];
    const S = shared({
      index,
      C,
      tune,
      engine: {},
      H: {},
      bindsWind: true,
      ground: stop,
      env: stop,
      probe: (x, z, y) => {
        floor.push(x, z, y);
      },
      blocked(x, y, z, L) {
        if (L.length) stop();
        asked.push(x, y, z);
        return '';
      },
    });
    const get = S.get;
    S.get = (id) => (index.has(id) ? get(id) : stop());
    const r = await runSlot(S, slot, mod);
    const jobs = r.jobs.map((j) => {
      if (!j.ev || j.from.length !== 1) stop();
      const o = { ...j.o },
        skin = typeof o.skin === 'function';
      if (skin) o.skin = null;
      for (const k in o) if (typeof o[k] === 'function') stop();
      const src = acts.find((a) => a.id === j.ev.act).parts.find((p) => p.name === j.ev.part);
      const levels = j.levels.map((l) => ({
        err: l.err,
        parts: l.parts.map((p) => {
          if (p.material) stop();
          const made = evMesh(p, j, C);
          made.ahead = poseMesh(M, nb, made);
          return { mat: p.mat, made };
        }),
      }));
      return {
        slot: j.slot,
        name: j.name,
        from: j.from.map((p) => p.id),
        levels,
        box: j.box,
        o,
        skin,
        film: j.film,
        plan: j.plan,
        level: j.level,
        ahead: {
          M,
          C: centroids(
            M,
            src,
            j.from.flatMap((p) => p.ev.T),
          ),
        },
      };
    });
    const out = {
      jobs,
      gone: r.gone.map((p) => p.id),
      st: r.st,
      floor: Float64Array.from(floor),
      asked: Float64Array.from(asked),
    };
    self.postMessage(out, buffers(out));
  } catch {
    self.postMessage(null);
  }
};
