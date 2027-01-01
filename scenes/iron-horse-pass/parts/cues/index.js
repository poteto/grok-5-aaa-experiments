//
import { makeSite, V } from './site.js';
import { group as swGroup, resOf as swRes } from './gpu.js';
import { joinDrawables } from './swift-merge.js';
import { trace } from './fallpath.js';
import { makeFalls } from './falls.js';
import { makeBirds } from './birds.js';
import { ascentFalls, stockFalls, makeTorrent } from './ascentwater.js';
import { placeHamlet, buildHamlet, makeHamlet } from './hamlet.js';
import { FALLS, HAMLET, stageBirds } from './stage.js';

const DEF = {
  on: 1,
  falls: 1,
  spray: 1,
  fallsSun: 0.36,
  fallsAmb: 1.0,
  fallsWarm: 0.5,
  fallsHaze: 0.8,
  fallsWet: 1,
  birds: 1,
  birdSize: 1,
  hamlet: 1,
  smoke: 1,
};

export default {
  name: 'cues',
  async init(ctx) {
    const J = joinDrawables(ctx, swGroup, swRes, 'cqFog');
    try {
      const r = await init(J.ctx);
      J.finish();
      return r;
    } catch (e) {
      J.finish(false);
      console.warn('cues:', e);
      return {};
    }
  },
};
async function init(ctx) {
  if (ctx.baking || !ctx.terrain || V.VAST?.on === false) return {};
  const S = makeSite(ctx),
    K = {},
    mods = [],
    info = [],
    O = ctx.cuesOverride || {};
  for (const [k, v] of Object.entries(DEF))
    ctx.watch('cues.' + k, v, (x) => {
      K[k] = x;
      for (const m of mods) m.write?.();
    });
  const cues = V.CUES,
    r = (a) => a.map(Math.round).join(',');
  const add = (m) => {
    if (m) mods.push(m);
  };
  const t0 = performance.now();
  const falls = (cues.falls || [])
    .map((c, i) => {
      const o = { ...(FALLS[i] || {}), ...(O.falls?.[i] || {}) };
      if (o.off) return null;
      const F =
        c.lip && c.dir
          ? trace(S, c.lip, c.dir, c.drop, { width: Math.min(Math.max(c.halfWidth || 10, 8), 14), ...o })
          : null;
      if (F) {
        F.name = c.name;
        F.weight = o.weight ?? 1;
        info.push(
          `fall ${c.name}: lip ${r(F.lip)} foot ${r(F.foot)} run ${F.run | 0} at ${S.close[1].proj(F.P[32].p).map((v) => v.toFixed(2))} sun ${F.P[8].sun.toFixed(1)}/${F.P[32].sun.toFixed(1)}/${F.P[60].sun.toFixed(1)}`,
        );
      } else info.push(`fall ${c.name}: none`);
      return F;
    })
    .filter(Boolean);
  ascentFalls(S, falls);
  add(await makeTorrent(ctx, S, K));
  add(makeFalls(ctx, falls, K));
  const birds = stageBirds(
    S,
    O.flights,
    stockFalls(falls).flatMap((F) => [F.P[16].p, F.P[48].p]),
  );
  add(makeBirds(ctx, birds, K));
  info.push('birds ' + birds.map((b) => `${b.shot}@${r(b.c)}`).join(' '));
  let hamlet = null;
  if (cues.hamlet) {
    const o = { ...HAMLET, ...(O.hamlet || {}) };
    const site =
      o.x !== undefined
        ? { x: o.x, z: o.z, y: S.H(o.x, o.z), side: Math.sign(o.x - (S.T.valley?.riverX(o.z) ?? V.valleyX(o.z))) || 1 }
        : placeHamlet(S, cues.hamlet, { span: (cues.hamlet.r || 100) * 0.6, pull: 40, ...o });
    if (site) {
      hamlet = buildHamlet(S, site, o);
      add(makeHamlet(ctx, hamlet, K));
      info.push(
        `hamlet ${r([site.x, site.y, site.z])} at ${S.close[1].proj([site.x, site.y, site.z]).map((v) => v.toFixed(2))} lit ${hamlet.lit.toFixed(2)} crowd ${site.crowd}`,
      );
    }
  }
  info.push(`${(performance.now() - t0) | 0} ms`);
  ctx.cues = { S, K, falls, mods, birds, hamlet, info: info.join('\n') };
  return {
    update(t, fr) {
      for (const m of mods) m.update?.(t, fr);
    },
    dispose() {
      for (const m of mods) m.dispose?.();
    },
  };
}
