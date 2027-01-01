import { Kit } from './core/kit.js';
import { createRuntime, prepareRuntime } from './core/runtime.js';
import { makePlacement, auditMantaClearance } from './core/place.js';
import { SWELL_DIR } from './core/surge.js';
import * as hero from './hero/index.js';
import { startKit } from './surgekit/index.js';

const PARTS = [
  ['anemones', () => import('./anemones/index.js')],
  ['corals', () => import('./corals/index.js')],
];

const wanted = (ctx) => PARTS.filter(([name]) => !ctx.options.softParts || ctx.options.softParts.includes(name));

export function preload(ctx) {
  const out = {};
  for (const [name, load] of wanted(ctx)) {
    out[name] = (async () => {
      const mod = await load();
      return mod.preload ? mod.preload(ctx) : undefined;
    })();
    out[name].catch(() => {});
  }
  return out;
}

export async function prepare(ctx) {
  const mods = await Promise.all(wanted(ctx).map(async ([name, load]) => [name, await load()]));
  const g = mods.find(([, mod]) => mod.guest);
  const out = { gpu: prepareRuntime(ctx, g ? g[1].guest : null, mods.map(([, mod]) => mod.shaders).filter(Boolean)) };
  out.heroPipes = hero.prepare(ctx);
  await Promise.all(
    mods.map(async ([name, mod]) => {
      if (mod.prepare) out[name] = await mod.prepare(ctx);
    }),
  );
  return out;
}

export default async function create(ctx) {
  const kit = new Kit(ctx);
  const place = makePlacement(ctx);
  const sp = ctx.shared.water && ctx.shared.water.surgeParams;
  kit.surgeAxis = sp && Number.isFinite(sp.heading) ? [Math.cos(sp.heading), Math.sin(sp.heading)] : SWELL_DIR.slice();
  place.surgeAxis = kit.surgeAxis;
  const only = ctx.options.softParts || null;
  const extras = [];
  let guest = null;
  const hooks = [];
  const partMs = {};
  const t0 = performance.now();
  const sk = await startKit(ctx, kit, place);
  for (const [name, load] of PARTS) {
    if (only && !only.includes(name)) continue;
    let mod;
    try {
      mod = await load();
    } catch (e) {
      if (String(e).includes('Failed to fetch') || String(e).includes('404') || String(e).includes('Importing')) {
        console.warn('soft: part missing', name);
        continue;
      }
      throw e;
    }
    const tp = performance.now();
    if (mod.guest && !guest) guest = mod.guest;
    if (mod.shaders) hooks.push(mod.shaders);
    const pre = ctx.preloaded ? await ctx.preloaded[name] : undefined;
    const r = await mod.build(ctx, kit, place, pre, ctx.prepared ? ctx.prepared[name] : undefined);
    partMs[name] = performance.now() - tp;
    if (r) extras.push(r);
  }
  const ta = performance.now();
  const violations = auditMantaClearance(kit, place);
  partMs.audit = performance.now() - ta;
  for (const v of violations) {
    const org = kit.orgs[v.org];
    if (org.onRoute) continue;
    if (org.kind === 'anemone') {
      console.warn('soft: anemone', v.org, 'within', v.dist.toFixed(2), 'm of manta envelope');
      continue;
    }
    org.disabled = true;
  }
  if (violations.length)
    console.warn(
      'soft: manta clearance removed',
      violations.filter((v) => kit.orgs[v.org].disabled).length,
      'organisms',
      JSON.stringify(violations.map((v) => [v.kind, +v.dist.toFixed(2)])),
    );
  const crowns = ctx.shared?.coverStations;
  if (crowns)
    for (const org of kit.orgs)
      if (org.pos && org.kind !== 'anemone' && crowns.inside(org.pos, 0.2)) org.disabled = true;
  const th = performance.now();
  const detail =
    ctx.options.herolife !== false && !only
      ? await hero.default(sk.heroCtx(ctx), kit, ctx.prepared?.heroPipes || hero.prepare(ctx))
      : null;
  if (detail) extras.push(detail);
  partMs.hero = performance.now() - th;
  const t1 = performance.now();
  const rt = await createRuntime(ctx, kit, ctx.prepared ? ctx.prepared.gpu : prepareRuntime(ctx, guest, hooks));
  rt.timings.buildMs = t1 - t0;
  Object.assign(rt.timings, partMs);
  sk.attach(rt, detail);
  for (const e of extras) await e.attach?.(rt);
  const inner = { update: rt.update, drawOpaque: rt.drawOpaque, drawShadow: rt.drawShadow };
  rt.update = (enc, state) => {
    for (const e of extras) e.update?.(enc, state, rt);
    inner.update(enc, state);
  };
  rt.drawOpaque = (pass, state) => {
    inner.drawOpaque(pass, state);
    for (const e of extras) e.drawOpaque?.(pass, state, rt);
  };
  rt.drawShadow = (pass, c, state) => {
    inner.drawShadow(pass, c, state);
    for (const e of extras) e.drawShadow?.(pass, c, state, rt);
  };
  rt.preUpdate = (state) => {
    for (const e of extras) e.preUpdate?.(state, rt);
  };
  if (detail) {
    const rest = {};
    for (const e of extras)
      if (e !== detail) for (const k of ['drawOpaque', 'drawShadow']) if (e[k]) (rest[k] ||= []).push(e);
    rt.afterShadow = (enc) => detail.afterShadow?.(enc);
    const glass = rt.drawTransparent;
    rt.drawTransparent = (p, st) => {
      detail.drawTransparent(p, st);
      glass(p, st);
    };
    rt.dispose = () => detail.dispose();
    rt.look = detail.look;
    rt.parts = {
      growth: {
        update: rt.update,
        drawTransparent: glass,
        drawOpaque: (p, st) => {
          inner.drawOpaque(p, st);
          rest.drawOpaque?.forEach((e) => e.drawOpaque(p, st, rt));
        },
        drawShadow: (p, c, st) => {
          inner.drawShadow(p, c, st);
          rest.drawShadow?.forEach((e) => e.drawShadow(p, c, st, rt));
        },
      },
      detail: {
        afterShadow: detail.afterShadow,
        drawTransparent: detail.drawTransparent,
        drawShadow: detail.drawShadow,
      },
    };
  }
  if (ctx.options.softDebug || ctx.options.capture)
    console.log(
      'soft:',
      kit.orgs.length,
      'orgs',
      kit.strands.length,
      'strands',
      kit.skel.nodes.length,
      'nodes',
      kit.meshes.length,
      'meshes',
      JSON.stringify(rt.timings),
      'surge',
      rt.surge.source,
    );
  ctx.shared.soft = {
    kit,
    stats: rt.stats,
    mantaViolations: violations,
    mantaGap: (i) => kit.orgs[i]?.mantaGap,
    surgeSource: rt.surge.source,
    timings: rt.timings,
  };
  sk.finish(rt, detail);
  return rt;
}
