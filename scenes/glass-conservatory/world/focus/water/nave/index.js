import { knobsFor } from '../../surfaces/bkit.js';
import fall from './fall/index.js';
import pond from './pond/index.js';
import pour, { pourOn } from './pour/index.js';
export const NAVE_WATER = { pond: [pond, 16], fall: [fall, 19] };
NAVE_WATER.pour = [pour, 19];
const tuneOf = (e) => e?.options?.tune || {};
const fail = (n, t, e) => {
  console.error(`nave ${n}: ${e?.stack || e}`);
  if (t.strict) throw e;
};
const live = (e) => e?.naveW || [];
const ctxOf = (e, x, c = {}) => ({
  ...c,
  engine: e,
  r: e.naveR,
  renderer: e.naveR,
  device: e.device,
  tune: tuneOf(e),
  K: x.K,
});
export function navePool(m, info, e) {
  for (const x of live(e))
    if (x.p.pool) {
      try {
        m = x.p.pool(m, info, ctxOf(e, x)) || m;
      } catch (err) {
        fail(x.n, tuneOf(e), err);
      }
    }
  return m;
}
async function run(h, parts, ctx) {
  const e = ctx.engine;
  for (const x of live(e))
    if (x.p[h]) {
      try {
        parts = (await x.p[h](parts, ctxOf(e, x, ctx))) || parts;
      } catch (err) {
        fail(x.n, tuneOf(e), err);
      }
    }
  return parts;
}
export const naveWater = {
  async env(e, r) {
    const t = tuneOf(e);
    e.naveW = [];
    e.naveR = r;
    if (+(t.nave ?? 1) === 0) return;
    for (const [n, [p, slot]] of Object.entries(NAVE_WATER)) {
      if (n === (pourOn(t) ? 'fall' : 'pour')) continue;
      if (!Object.keys(p).length || +(t['nave_' + n] ?? 1) === 0) continue;
      const K = knobsFor(r, slot, 'nave' + n[0].toUpperCase() + n.slice(1));
      if (t[`nave_${n}_k`] != null) K.set(-1, +t[`nave_${n}_k`] - 1);
      for (let i = 0; i < 7; i++) if (t[`nave_${n}_${i}`] != null) K.set(i, +t[`nave_${n}_${i}`]);
      const x = { n, p, K };
      e.naveW.push(x);
      try {
        await p.env?.(ctxOf(e, x));
      } catch (err) {
        fail(n, t, err);
      }
    }
  },
  async materials(M, e) {
    for (const x of live(e))
      if (x.p.materials) {
        try {
          await x.p.materials(M, ctxOf(e, x));
        } catch (err) {
          fail(x.n, tuneOf(e), err);
        }
      }
  },
  prepare: (parts, ctx) => run('prepare', parts, ctx),
  object(part, o, e) {
    for (const x of live(e)) if (o && x.p.object) o = x.p.object(part, o, e, x.K);
    return o;
  },
};
export const naveWaterLate = {
  prepare: (parts, ctx) => run('late', parts, ctx),
  async build(ctx) {
    const e = ctx.engine,
      R = [];
    for (const x of live(e))
      if (x.p.build) {
        try {
          const y = await x.p.build(ctxOf(e, x, ctx));
          if (y) R.push(y);
        } catch (err) {
          fail(x.n, tuneOf(e), err);
        }
      }
    if (!R.length) return null;
    return {
      objects: R.flatMap((y) => y.objects || []),
      update: (t) => R.forEach((y) => y.update?.(t)),
      ...(R.some((y) => y.finalize)
        ? {
            finalize: async (c) => {
              for (const y of R) await y.finalize?.(c);
            },
          }
        : {}),
      dispose: () => R.forEach((y) => y.dispose?.()),
    };
  },
  async afterLoad(e, r) {
    for (const x of live(e))
      if (x.p.afterLoad) {
        try {
          await x.p.afterLoad(e, r, x.K);
        } catch (err) {
          fail(x.n, tuneOf(e), err);
        }
      }
  },
};
