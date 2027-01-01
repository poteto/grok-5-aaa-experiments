import { knobsFor } from '../bkit.js';
import floor from './floor/index.js';
import stone from './stone/index.js';
import iron from './iron/index.js';
import glass from './glass/index.js';
import bark from './bark/index.js';
import wood from './wood/index.js';
import lead from './lead/index.js';
export const NAVE_PARTS = {
  floor: [floor, 3],
  stone: [stone, 4],
  iron: [iron, 5],
  glass: [glass, 7],
  bark: [bark, 9],
  wood: [wood, 10],
  lead: [lead, 15],
};
const cap = (n) => 'nave' + n[0].toUpperCase() + n.slice(1);
const cache = new WeakMap();
const tuneOf = (e) => e?.options?.tune || {};
export function naveActive(engine) {
  if (engine && cache.has(engine)) return cache.get(engine);
  const t = tuneOf(engine),
    L = [];
  if (+(t.nave ?? 1) !== 0)
    for (const [n, [p, slot]] of Object.entries(NAVE_PARTS))
      if (Object.keys(p).length && +(t['nave_' + n] ?? 1) !== 0) L.push({ n, p, slot });
  if (engine) cache.set(engine, L);
  return L;
}
export const naveTextures = (engine) =>
  naveActive(engine).flatMap(({ n, p }) =>
    (p.textures || []).map((x) => ({ ...x, name: x.name, h: `b/nave/${n}/${x.h}`, m: x.m && `b/nave/${n}/${x.m}` })),
  );
export const naveReplaces = (engine) => naveActive(engine).flatMap(({ p }) => p.replaces || []);
export const naveOff = (engine) => new Set(naveActive(engine).flatMap(({ p }) => p.off || []));
const fail = (n, t, e) => {
  console.error(`nave ${n}: ${e?.stack || e}`);
  if (t.strict) throw e;
};
const ctxOf = (engine, c = {}) => ({ ...c, ...engine.srf, device: engine.device });
const Kof = (engine, n) => engine.naveK?.[n];
export const naveSurfaces = {
  async env(engine, r) {
    const t = tuneOf(engine);
    engine.naveK = {};
    for (const { n, p, slot } of naveActive(engine)) {
      const K = (engine.naveK[n] = knobsFor(r, slot, cap(n)));
      if (t[`nave_${n}_k`] != null) K.set(-1, +t[`nave_${n}_k`] - 1);
      for (let i = 0; i < 7; i++) if (t[`nave_${n}_${i}`] != null) K.set(i, +t[`nave_${n}_${i}`]);
      try {
        await p.env?.({ ...ctxOf(engine), K });
      } catch (e) {
        fail(n, t, e);
      }
    }
  },
  async materials(M, engine) {
    for (const { n, p } of naveActive(engine))
      if (p.materials) {
        const keep = { ...M };
        try {
          await p.materials(M, { ...ctxOf(engine), K: Kof(engine, n) });
        } catch (e) {
          for (const k in M) delete M[k];
          Object.assign(M, keep);
          fail(n, tuneOf(engine), e);
        }
      }
  },
  async run(h, parts, ctx) {
    const e = ctx.engine;
    if (!e?.naveK) return parts;
    for (const { n, p } of naveActive(e))
      if (p[h]) {
        const t0 = performance.now();
        try {
          parts = (await p[h](parts, { ...ctxOf(e, ctx), K: Kof(e, n) })) || parts;
          if (tuneOf(e).strict) console.log(`nave ${n} ${h} ${Math.round(performance.now() - t0)} ms`);
        } catch (err) {
          fail(n, tuneOf(e), err);
        }
      }
    return parts;
  },
  object(part, o, e) {
    if (!e?.naveK) return o;
    for (const { n, p } of naveActive(e)) if (o && p.object) o = p.object(part, o, e, Kof(e, n));
    return o;
  },
  async build(ctx) {
    const e = ctx.engine,
      R = [];
    if (!e?.naveK) return R;
    for (const { n, p } of naveActive(e))
      if (p.build) {
        try {
          const x = await p.build({ ...ctxOf(e, ctx), K: Kof(e, n) });
          if (x) R.push(x);
        } catch (err) {
          fail(n, tuneOf(e), err);
        }
      }
    return R;
  },
  async afterLoad(e, r) {
    if (!e?.naveK) return;
    for (const { n, p } of naveActive(e))
      if (p.afterLoad) {
        try {
          await p.afterLoad(e, r, Kof(e, n));
        } catch (err) {
          fail(n, tuneOf(e), err);
        }
      }
  },
};
