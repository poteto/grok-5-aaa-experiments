import { knobsFor } from '../../bkit.js';
import wall from './wall/index.js';
import paver from './paver/index.js';
const SUBS = [
  ['wall', wall, 21, 'naveBrickWall', 0],
  ['paver', paver, 22, 'naveBrickPaver', 1],
];
const tuneOf = (e) => e?.options?.tune || {};
const live = (e) => e?.naveBrick || [];
const fail = (e, n, err) => {
  console.error(`nave brick ${n}: ${err?.stack || err}`);
  if (tuneOf(e).strict) throw err;
};
const run = (h) => async (parts, ctx) => {
  for (const { n, p, K } of live(ctx.engine))
    if (p[h]) {
      try {
        parts = (await p[h](parts, { ...ctx, K })) || parts;
      } catch (err) {
        fail(ctx.engine, n, err);
      }
    }
  return parts;
};
export default {
  textures: SUBS.flatMap(([n, p]) =>
    (p.textures || []).map((x) => ({ ...x, h: `${n}/${x.h}`, m: x.m && `${n}/${x.m}` })),
  ),
  async env(ctx) {
    const { engine: e, r, K } = ctx,
      t = tuneOf(e);
    if (t.nave_brick_k != null && t.nave_lead_k == null) K.set(-1, +t.nave_brick_k - 1);
    e.naveBrick = [];
    for (const [n, p, slot, name, j] of SUBS) {
      if (!Object.keys(p).length || +(t['nave_brick_' + n] ?? 1) === 0) continue;
      const N = 'srf' + name[0].toUpperCase() + name.slice(1);
      let S;
      if (+t.nave_brick_live) {
        S = knobsFor(r, slot, name);
        S.k = `(${K.k} * ${S.k})`;
        S.wgsl = `\nfn ${N}K() -> f32 { return ${S.k}; }\nfn ${N}D(i: i32) -> f32 { return srfBGet(${S.base + 1} + i); }\n`;
        S.strength = () => (1 + K.get(-1)) * (1 + S.get(-1));
        for (let i = 0; i < 7; i++) if (t[`nave_brick_${n}_${i}`] != null) S.set(i, +t[`nave_brick_${n}_${i}`]);
      } else {
        const v = Array.from({ length: 7 }, (_, i) => +(t[`nave_brick_${n}_${i}`] ?? 0) || 0),
          f = (x) => `(${x.toFixed(4)})`;
        S = {
          slot: 15,
          name,
          base: K.base,
          k: `(${K.k} * (1.0 + ${K.d(j)}))`,
          d: (i) => f(v[i] ?? 0),
          get: (i) => (i < 0 ? K.get(j) : (v[i] ?? 0)),
          set: (i, x) => {
            if (i < 0) K.set(j, x);
          },
        };
        S.wgsl = `\nfn ${N}K() -> f32 { return ${S.k}; }\nfn ${N}D(i: i32) -> f32 { var a = array<f32, 7>(${v.map(f).join(', ')}); return a[clamp(i, 0, 6)]; }\n`;
        S.strength = () => (1 + K.get(-1)) * (1 + K.get(j));
      }
      if (t[`nave_brick_${n}_k`] != null) S.set(-1, +t[`nave_brick_${n}_k`] - 1);
      e.naveK[n] = S;
      e.naveBrick.push({ n, p, K: S });
      try {
        await p.env?.({ ...ctx, K: S });
      } catch (err) {
        fail(e, n, err);
      }
    }
  },
  async materials(M, ctx) {
    for (const { n, p, K } of live(ctx.engine))
      if (p.materials) {
        const keep = { ...M };
        try {
          await p.materials(M, { ...ctx, K });
        } catch (err) {
          for (const k in M) delete M[k];
          Object.assign(M, keep);
          fail(ctx.engine, n, err);
        }
      }
  },
  prepare: run('prepare'),
  late: run('late'),
  object(part, o, e) {
    for (const { p, K } of live(e)) if (o && p.object) o = p.object(part, o, e, K);
    return o;
  },
  async build(ctx) {
    const R = [];
    for (const { n, p, K } of live(ctx.engine))
      if (p.build) {
        try {
          const x = await p.build({ ...ctx, K });
          if (x) R.push(x);
        } catch (err) {
          fail(ctx.engine, n, err);
        }
      }
    if (!R.length) return null;
    return {
      objects: R.flatMap((b) => b.objects || []),
      update: (t) => R.forEach((b) => b.update?.(t)),
      ...(R.some((b) => b.finalize)
        ? {
            finalize: async (c) => {
              for (const b of R) await b.finalize?.(c);
            },
          }
        : {}),
      dispose: () => R.forEach((b) => b.dispose?.()),
    };
  },
  async afterLoad(e, r) {
    for (const { n, p, K } of live(e)) {
      try {
        await p.afterLoad?.(e, r, K);
      } catch (err) {
        fail(e, n, err);
      }
    }
  },
};
