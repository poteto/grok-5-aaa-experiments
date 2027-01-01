//
//
import { DEFAULTS, ALTS } from './settings.js';
import { hullOf } from './fit.js';
import { noteDense } from './claim.js';
import { isObj, merge, mad, sub, len } from './util.js';
export { DEFAULTS };
export const alts = ALTS;

const ST = (globalThis.__mirror ||= { shots: {}, tune: null, conf: {} });
/*                                            */
export function configure(o) {
  if (isObj(o)) ST.conf = merge(ST.conf, o);
  return ST.conf;
}

let SET = {};
try {
  SET = (await import('../../host/registry.js')).SETTINGS || {};
} catch {}

function settingsFor(ctx, extra, env) {
  const G = globalThis.__cfg || {},
    c = isObj(ctx.cfg) ? ctx.cfg : {},
    id = ctx.shot || ctx.id;
  let S = merge(DEFAULTS, {});
  //
  const old = ctx.mods?.skin?.LOOK?.steelRough;
  if (!env && typeof old === 'number' && ctx.mods.skin.GATE !== undefined) S.roughBase = old;
  S = merge(S, ST.conf);
  const wear = [
    env?.wear,
    c.wear,
    c.skin?.wear,
    G.skin?.wear,
    G.outside?.skin?.wear,
    G.outside?.parts?.skin?.wear,
    G.wear,
    SET.wear,
    SET.skin?.wear,
  ].find((v) => typeof v === 'number');
  if (wear !== undefined) S.wear = wear;
  const layers = [
    extra,
    env?.cfg,
    SET.mirror,
    SET.skin?.mirror,
    G.outside?.skin?.mirror,
    G.outside?.parts?.skin?.mirror,
    G.outside?.mirror,
    G.skin?.mirror,
    c.mirror,
    G.mirror,
    ctx.def?.look?.mirror,
  ];
  //
  const asked = [
    G.alt,
    G.outside?.alt,
    G.skinAlt,
    c.alt,
    c.skin?.alt,
    G.skin?.alt,
    env?.alt,
    env?.all?.alt,
    ...layers.map((l) => l?.alt),
  ].flatMap((a) => (Array.isArray(a) ? a : typeof a === 'string' ? a.split(',') : []));
  if (env?.duller || [G.duller, c.duller].includes(true) || asked.some((a) => /^\s*(alt-)?duller\s*$/i.test(String(a))))
    S = merge(S, ALTS.duller);
  const top = [G.satin, c.satin, G.skin?.satin].find((v) => typeof v === 'number');
  if (top !== undefined) S.satin = top;
  for (const l of layers) {
    if (l === false) S.off = true;
    else if (isObj(l)) S = merge(S, l);
  }
  if (isObj(S.shots?.[id])) S = merge(S, S.shots[id]);
  return S;
}

function railsOf(ctx, L) {
  let list = [];
  try {
    const hr = ctx.built?.ship?.handrails;
    if (Array.isArray(hr)) list = hr.filter((r) => r.a?.length === 3 && r.b?.length === 3);
    else if (ctx.hull && L.rails)
      list = L.rails
        .filter((r) => r.from && r.to)
        .map((r) => ({ a: ctx.hull(r.from[0], r.from[1], r.h ?? 0.12), b: ctx.hull(r.to[0], r.to[1], r.h ?? 0.12) }));
  } catch {
    list = [];
  }
  return list.map((r) => {
    const d = sub(r.b, r.a);
    return { a: Array.from(r.a), b: Array.from(r.b), m: mad(r.a, d, 0.5), half: len(d) / 2, r: r.r || 0.016 };
  });
}

/*                                                             */
export async function build(ctx, extra) {
  if (!ctx) return {};
  const env = isObj(extra) && (extra.tileEdge || extra.profile) ? extra : ctx.env?.tileEdge ? ctx.env : null;
  let more = !env && isObj(extra) ? extra : {};
  if (!env)
    for (const k of ['steel', 'weather']) {
      const m = ctx.mods?.[k]?.mirror;
      if (isObj(m)) more = merge(more, m);
    }
  //
  const dm = env?.mods?.['dense-steel']?.mirror;
  if (dm && env.dense !== false) {
    try {
      const o = typeof dm === 'function' ? await dm(env) : dm;
      if (isObj(o)) more = merge(more, o);
    } catch (e) {
      console.warn('mirror:', e);
    }
  }
  const S = settingsFor(ctx, more, env);
  if (S.off) return {};
  const L = ctx.layout?.L || ctx.layout?.default || ctx.layout || {};
  let P = ctx.live?.('ship') === false ? null : ctx.mods?.ship?.profile;
  if (!P && !ctx.mods) {
    try {
      P = await import('../../ship/profile.js');
    } catch {}
  }
  const hull = hullOf(P, L, ctx.radius || ctx.layout?.radius);
  if (env) {
    if (typeof env.tileEdge === 'function') {
      const e0 = hull.edge;
      hull.edge = (x) => {
        const v = env.tileEdge(x);
        return Number.isFinite(v) ? v : e0(x);
      };
    }
    const pr = env.profile || {};
    if (Number.isFinite(pr.weld0)) hull.weld0 = pr.weld0;
    if (pr.ring > 0) hull.ring = pr.ring;
  }
  const host = env?.ctx || ctx;
  const rec = { id: ctx.shot || ctx.id || 'shot', S, ctx: host, dur: ctx.duration || 5, hull, rails: railsOf(ctx, L) };
  //
  try {
    noteDense(host.items);
  } catch {}
  const before = [];
  (host.later ||= []).push((out) => {
    try {
      noteDense(host.items);
    } catch {}
    const R = globalThis.__forgeFxReg;
    if (!R?.entries || !out?.id) return;
    for (const [k, f] of [...R]) {
      if (!k.startsWith(out.id + '#')) continue;
      if (f === pass || k.endsWith('steel-mirror')) break;
      if (!/earth|sky|look|light/i.test(k)) continue;
      let done;
      before.push(new Promise((r) => (done = r)));
      R.set(k, async (...a) => {
        try {
          return await f(...a);
        } finally {
          done();
        }
      });
    }
  });
  rec.before = before;
  const pass = async (device, c, shot, i) => {
    if (!c?.wgsl) return null;
    try {
      return await (await import('./pass.js')).createPass(device, c, shot, i, rec, ST);
    } catch (e) {
      console.error('mirror:', e);
      globalThis.__outside?.errors?.push('mirror: ' + (e.stack || e));
      return null;
    }
  };
  return { passes: { 'steel-mirror': pass } };
}
export default { build, configure };
