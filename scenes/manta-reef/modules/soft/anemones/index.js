import { ensureClasses } from './util.js';
import { buildMagnifica } from './magnifica.js';
import { magnificaDims, genCrown, crownKey } from './crown-gen.js';
import { findSeat, crownSamples, mantaGapEstimate, makeGround, fitGround } from './seat.js';
import { makeViews, pickHeroes } from './views.js';
import { buildEntacmaea, entacmaeaDiscR } from './entacmaea.js';
import { buildCarpet } from './carpet.js';
import { createClownfish, CLOWN_GUEST } from './clownfish.js';
import { runWorker } from '../core/worker.js';
import { ANEM_SHADERS } from './shade.js';
export const guest = CLOWN_GUEST;
export const shaders = ANEM_SHADERS;

const MAG_PALETTES = ['rose', 'lime', 'amber'];

const MAX_NUDGE = 0.55;

const GIANT = 0.86;
const magSize = (a) => Math.round(Math.min(0.58, Math.max(0.42, 0.7 * a.size)) * 100) / 100;
const giantOf = (anchors, proms, heroes) =>
  anchors
    .map((_, i) => i)
    .filter((i) => anchors[i].species === 'magnifica' && heroes.has(i))
    .sort((a, b) => proms[b] - proms[a] || a - b)[0] ?? -1;

const magEnvelope = (D) => ({ Rd: D.Rd, H: D.H + D.Rd * 0.15, crownR: D.Rd + D.L0 * 0.88, crownH: D.L0 * 0.9 });

function nominalEnvelope(a) {
  if (a.species === 'magnifica') return magEnvelope(magnificaDims(magSize(a)));
  if (a.species === 'entacmaea') {
    const k = entacmaeaDiscR(a.size) / 0.075;
    return { Rd: 0.12 * k, H: 0.03, crownR: 0.15 * k, crownH: 0.07 * k };
  }
  return { Rd: 0.4 * a.size, H: 0.02, crownR: 0.48 * a.size, crownH: 0.03 };
}

const magSeed = (ctx, a) => ctx.engine.rng(`magnifica.${a.x}.${a.z}`).int(0, 2 ** 31);

function magTier(view, hero) {
  let near = 1e9;
  for (const e of view.per) if (e.vis > 0.5) near = Math.min(near, e.dist);
  if (hero) return near < 7 ? 0 : 1;
  return near < 9 && view.visF > 0.4 ? 1 : 2;
}

export function preload(ctx) {
  if (ctx.options.anemonePreload === false) return null;
  const L = ctx.layout,
    anchors = L.ANEMONE_ANCHORS || [];
  const V = makeViews({ layout: L, shared: {} });
  const surveys = anchors.map((a) => {
    const o = nominalEnvelope(a),
      y = L.macroHeight(a.x, a.z);
    return V.survey([a.x, y + o.H + o.crownH * 0.5, a.z], o.crownR, crownSamples(a.x, y, a.z, o, 4), { step: 2 });
  });
  const proms = surveys.map((s) => s.prom),
    heroes = pickHeroes(proms),
    giant = giantOf(anchors, proms, heroes);
  const first = [],
    rest = [],
    alt = [];
  anchors.forEach((a, i) => {
    if (a.species !== 'magnifica') return;
    const hero = heroes.has(i),
      seed = magSeed(ctx, a),
      tier = magTier(surveys[i], hero),
      size = magSize(a);
    (i === giant ? first : rest).push({ seed, size: i === giant ? GIANT : size, tier });
    if (hero) alt.push({ seed, size, tier: 1 }, { seed, size, tier: 2 });
    else if (tier === 1) alt.push({ seed, size, tier: 2 });
  });
  const pre = { crowns: new Map(), clown: null };
  const url = new URL('./gen.worker.js', import.meta.url);
  const start = (specs, clown = false) => {
    if (!specs.length && !clown) return;
    runWorker(url, { specs, clown }).then((r) => {
      if (!r) return;
      for (const c of r.crowns) pre.crowns.set(c.key, c);
      if (r.clown) pre.clown = r.clown;
    });
  };
  start(first);
  start(rest, ctx.options.clownfish !== false);
  start(alt);
  return pre;
}

export async function build(ctx, kit, place, pre) {
  ensureClasses();
  const { layout } = ctx;
  const phys = ctx.shared.physics?.soft?.anemones,
    extra = phys?.extra || [];
  const anchors = [...layout.ANEMONE_ANCHORS, ...extra];
  const only = ctx.options.anemones || null;
  const V = makeViews(ctx);
  const crowns = pre ? pre.crowns : new Map();
  const built = [];
  const surveys = anchors.map((a) => {
    const o = nominalEnvelope(a);
    const y = place.heightAt(a.x, a.z);
    return V.survey([a.x, y + o.H + o.crownH * 0.5, a.z], o.crownR, crownSamples(a.x, y, a.z, o, 8), { step: 2 });
  });
  const proms = surveys.slice(0, layout.ANEMONE_ANCHORS.length).map((s) => s.prom),
    heroes = pickHeroes(proms),
    giant = giantOf(anchors, proms, heroes);
  const byProm = anchors.map((_, i) => i).sort((a, b) => surveys[b].prom - surveys[a].prom || a - b);
  const hostIdx = anchors.findIndex((a, i) => a.species === 'magnifica' && (i === 0 || (a.x === 3.6 && a.z === 7.9)));
  const palette = new Map();
  let mi = 0;
  for (const i of byProm)
    if (anchors[i].species === 'magnifica') palette.set(i, MAG_PALETTES[mi++ % MAG_PALETTES.length]);
  const taken = anchors.map((a) => ({ x: a.x, z: a.z, r: a.big ? 0 : nominalEnvelope(a).crownR * 0.8 }));
  const results = new Array(anchors.length).fill(null);
  const filled = new Set();
  const seatOn = ctx.options.anemoneSeat !== false;
  for (const i of [
    ...byProm.filter((j) => !anchors[j].big),
    ...byProm.filter((j) => anchors[j].big).sort((p, q) => p - q),
  ]) {
    if (anchors[i].big && filled.has(anchors[i].slot)) continue;
    const a = anchors[i];
    if (only && !only.includes(i)) continue;
    const hero = heroes.has(i);
    const S = surveys[i];
    const seen = S.prom > 0;
    const shadow = !ctx.options.noShadow && (hero || (seen && S.dist < 12) || i === hostIdx);
    const others = taken.filter((t, j) => j !== i && t.r > 0);
    const unseen = S.framedT < 1.5;
    const face = seen || !unseen ? S.dir : null;
    let r = null;
    if (a.species === 'magnifica') {
      const big = a.big || (phys && seen ? phys.grown(i) : 0);
      const span = a.big ? 0.25 : Math.min(MAX_NUDGE, 0.6 * Math.max(a.size, 0.8));
      const G = makeGround(
        ctx,
        place,
        a.x,
        a.z,
        span + magnificaDims(big || (i === giant ? GIANT : magSize(a))).Rd * 2.4,
      );
      const sizes = big
        ? a.big
          ? [big, 0.7]
          : [big, GIANT, 0.72, magSize(a)]
        : i === giant
          ? [GIANT, 0.72, magSize(a)]
          : [magSize(a)];
      let seat = null,
        size = a.size,
        env = null;
      for (const sz of sizes) {
        size = sz;
        env = magEnvelope(magnificaDims(sz));
        seat =
          seatOn && G.hasReef
            ? findSeat(ctx, place, V, G, a, {
                ...env,
                span,
                others,
                unseen,
                face,
                viewStep: hero ? 3 : 4,
                visCands: hero ? 8 : 5,
              })
            : { x: a.x, z: a.z, moved: 0, fit: fitGround(G, a.x, a.z, env.Rd * 0.95) };
        if (
          seat.manta === undefined ||
          (seat.manta >= 1.1 && seat.overlap < (a.big ? 3.5 : 2.5) && seat.pen < (a.big ? 5 : 3))
        )
          break;
      }
      if (
        a.big &&
        seat.manta !== undefined &&
        (seat.manta < 0.8 || seat.overlap > 4.5 || seat.pen > 8 || filled.has(a.slot))
      ) {
        taken[i].r = 0;
        continue;
      }
      if (a.big) filled.add(a.slot);
      taken[i] = { x: seat.x, z: seat.z, r: env.crownR };
      const y = seat.fit.y0;
      const pts = crownSamples(seat.x, y, seat.z, env, 8).map((p) => [
        p[0],
        p[1] + seat.fit.gx * (p[0] - seat.x) + seat.fit.gz * (p[2] - seat.z),
        p[2],
      ]);
      const view = V.survey([seat.x, y + env.H + env.crownH * 0.5, seat.z], env.crownR, pts, {
        step: i === hostIdx ? 1 : 2,
      });
      const tier = ctx.options.magTier ?? (big && i !== hostIdx ? 2 : magTier(view, hero));
      const spec = { seed: magSeed(ctx, a), size, tier };
      const ready = crowns.get(crownKey(spec));
      r = buildMagnifica(
        ctx,
        kit,
        place,
        { ...a, size },
        {
          palette: ctx.options.magPalette || a.pal || palette.get(i),
          ...(a.big ? { lean: 0.15 } : {}),
          shadow: shadow || (view.prom > 0 && view.dist < 12 && !ctx.options.noShadow),
          x: seat.x,
          z: seat.z,
          ground: G,
          fit: seat.fit,
          seed: spec.seed,
          tier,
          crown: ready || genCrown(spec),
          face: view.dir,
          repulse: i === hostIdx ? 1 : 0,
        },
      );
      r.seat = seat;
      r.view = view;
      r.pre = !!ready;
      phys?.placed(i, seat.x, y, seat.z, size);
    } else if (a.species === 'entacmaea') {
      const grow = hero ? Math.max(1, 0.7 / a.size) : 1;
      let size = a.size * grow,
        env = nominalEnvelope({ ...a, size });
      if (mantaGapEstimate(place, a.x, place.heightAt(a.x, a.z), a.z, env) < 1.1) {
        size = a.size;
        env = nominalEnvelope(a);
      }
      const span = 0.33;
      const G = makeGround(ctx, place, a.x, a.z, span + 0.6);
      const seat =
        seatOn && G.hasReef
          ? findSeat(ctx, place, V, G, a, { ...env, span, others, unseen, face, viewStep: 4, visCands: 4 })
          : { x: a.x, z: a.z, moved: 0 };
      taken[i] = { x: seat.x, z: seat.z, r: env.crownR };
      r = buildEntacmaea(ctx, kit, place, { ...a, size }, { shadow, x: seat.x, z: seat.z, ground: G });
      r.seat = seat;
      r.view = S;
    } else if (a.species === 'stichodactyla') {
      const grow = hero ? Math.max(1, 0.95 / a.size) : 1;
      const env = nominalEnvelope({ ...a, size: a.size * grow });
      const ok = mantaGapEstimate(place, a.x, place.heightAt(a.x, a.z), a.z, env) >= 1.1;
      r = buildCarpet(
        ctx,
        kit,
        place,
        { ...a, size: a.size * (ok ? grow : 1) },
        seen && S.dist < 12
          ? hero
            ? { shadow, lod: [8, 18] }
            : {}
          : { shadow: hero && shadow, maxCount: seen ? 1200 : 400, coarse: !seen },
      );
      r.view = S;
    }
    if (r) {
      r.hero = hero;
      r.anchor = i;
      r.prom = S.prom;
      results[i] = r;
    }
  }
  for (const r of results) if (r) built.push(r);
  const host = results[hostIdx];
  if (!host || ctx.options.clownfish === false) return null;
  const cl = host.F.dirLocal([host.view.dir[0], 0, host.view.dir[2]]);
  host.camAngle = Math.atan2(cl[2], cl[0]);
  let rise = 0,
    wsum = 0;
  for (const e of host.view.per) {
    const l = host.F.toLocal(e.v.p);
    rise += (e.w * (l[1] - host.H)) / (Math.hypot(l[0], l[2]) || 1);
    wsum += e.w;
  }
  host.camRise = wsum > 0 ? rise / wsum : 0.3;
  host.clownMesh = pre && pre.clown;
  return clownExtras(ctx, host, kit);
}

function clownExtras(ctx, hero, kit) {
  const host = {
    F: hero.F,
    H: hero.H,
    Rd: hero.Rd,
    L0: hero.L0,
    camAngle: hero.camAngle,
    camRise: hero.camRise,
    crownY: (r) => hero.crownY(r),
    crownAt: hero.crownAt,
    tents: hero.tents,
    mesh: hero.clownMesh,
  };
  const cf = createClownfish(ctx, host);
  kit.guest = cf.guest;
  let lastT = NaN;
  const sync = (state, rt) => {
    if (state.time === lastT) return;
    rt.setRepulsors(cf.update(state.time));
    lastT = state.time;
  };
  const extras = { clownfish: cf, preUpdate: sync, update: (enc, state, rt) => sync(state, rt) };
  return extras;
}
