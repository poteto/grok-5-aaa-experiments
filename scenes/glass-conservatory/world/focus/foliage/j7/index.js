import { SLOTS } from './slots.js';
import { aheadTextures, loadTextures, makeKnobs, bind, layer, plainAll } from './kit.js';

const NAMES = Object.keys(SLOTS);
const active = (e) => e?.fol7?.list || [];

export const early = {
  ahead(engine) {
    const tune = { ...(engine.options?.tune || {}) };
    const list =
      tune.fol7 === 0
        ? []
        : NAMES.filter((n) => (tune['fol_' + n] ?? (SLOTS[n].off ? 0 : 1)) !== 0).map((n) => [n, SLOTS[n]]);
    aheadTextures(
      list.flatMap(([n, s]) =>
        (typeof s.textures === 'function' ? s.textures(tune) : s.textures || []).map((t) => ({ ...t, slot: n })),
      ),
    );
    for (const [, s] of list) s.ahead?.(engine);
  },
  async env(engine, r) {
    const tune = engine.options?.tune || {};
    const list =
      tune.fol7 === 0
        ? []
        : NAMES.filter((n) => (tune['fol_' + n] ?? (SLOTS[n].off ? 0 : 1)) !== 0).map((n) => [n, SLOTS[n]]);
    const S = (engine.fol7 = { list, layers: [], made: new Map(), stats: {} });
    if (!list.length) return;
    const K = (S.knobs = makeKnobs(engine.device, r));
    NAMES.forEach((n, j) => {
      K.base[n] = j * 4;
      for (let i = 0; i < 16; i++) K.v[j * 16 + i] = tune[`fk_${n}_${i}`] ?? SLOTS[n].knobs?.[i] ?? 0;
    });
    K.flush();
    S.tex = await loadTextures(
      engine.device,
      r,
      list.flatMap(([n, s]) =>
        (typeof s.textures === 'function' ? s.textures(tune) : s.textures || []).map((t) => ({ ...t, slot: n })),
      ),
    );
    S.k = { engine, device: engine.device, r, tune, tex: S.tex };
  },
  async materials(M, engine) {
    const S = engine.fol7;
    if (!S?.k) return;
    for (const [n, s] of active(engine)) {
      if (s.materials) await s.materials(M, S.k);
      if (!s.layer) continue;
      for (const l of [].concat((await s.layer(S.k)) || []))
        S.layers.push({
          ...l,
          slot: n,
          kbase: S.knobs.base[n],
          claim: bind(l.claim, n, S.knobs, S.tex),
          surface: bind(l.surface, n, S.knobs, S.tex),
          shade: l.shade && bind(l.shade, n, S.knobs, S.tex),
        });
    }
    S.layers.sort((a, b) => (b.prio || 0) - (a.prio || 0));
  },
  async prepare(parts, ctx) {
    for (const [n, s] of active(ctx.engine))
      if (s.early) {
        const t = performance.now();
        parts = (await s.early(parts, { ...ctx, fol: ctx.engine.fol7.k })) || parts;
        ctx.engine.fol7.stats[n + '.early'] = Math.round(performance.now() - t);
      }
    return parts;
  },
};

const lates = {};
export const late = {
  async prepare(parts, ctx) {
    const S = ctx.engine?.fol7;
    if (!S) return parts;
    for (const [n, s] of active(ctx.engine))
      if (s.late) {
        const t = performance.now();
        parts = (await (lates[n] ||= plainAll(s.late))(parts, { ...ctx, fol: S.k })) || parts;
        S.stats[n + '.late'] = Math.round(performance.now() - t);
      }
    const A = S.layers.filter((l) => l.acts),
      base = ctx.engine.mats?.leaf;
    if (A.length && base) {
      let m = null;
      for (const a of ctx.engine.acts || []) {
        if (a.data?.meta?.owned || !a.parts) continue;
        a.parts = a.parts.map((p) =>
          p.mat === 'leaf' && !p.material
            ? { ...p, material: (m ||= { ...layer(base, A), name: 'fol7act', doubleSided: true }) }
            : p,
        );
      }
    }
    return parts;
  },
  object(p, o, engine) {
    const S = engine?.fol7;
    if (!S) return o;
    for (const [, s] of S.list) if (o && s.object) o = s.object(p, o, engine);
    if (o && S.layers.length && p.mat === 'leaf' && !p.material && !p.far && o.material?.wgsl) {
      let m = S.made.get(o.material);
      if (!m) S.made.set(o.material, (m = layer(o.material, S.layers)));
      o.material = m;
    }
    return o;
  },
  async afterLoad(engine, r) {
    for (const [, s] of active(engine)) if (s.afterLoad) await s.afterLoad(engine, r);
  },
  async build(ctx) {
    const R = [];
    for (const [, s] of active(ctx.engine))
      if (s.build) {
        const x = await s.build({ ...ctx, fol: ctx.engine.fol7.k });
        if (x) R.push(x);
      }
    if (!R.length) return null;
    const out = { objects: R.flatMap((x) => x.objects || []) };
    if (R.some((x) => x.update)) out.update = (...a) => R.forEach((x) => x.update?.(...a));
    if (R.some((x) => x.finalize)) {
      out.finalize = async (...a) => {
        for (const x of R) await x.finalize?.(...a);
      };
      if (R.every((x) => !x.finalize || x.noMaterialDraw)) out.noMaterialDraw = true;
    }
    if (R.some((x) => x.dispose)) out.dispose = () => R.forEach((x) => x.dispose?.());
    return out;
  },
};
