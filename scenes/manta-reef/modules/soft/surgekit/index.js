import { SURGE_KIT, SWAY, FAN_BEND, CLASS } from './config.js';
import { makeWake } from './wake.js';
import { crestField } from './crests.js';
import { addFans } from './fans.js';
import { growWhips } from './whips.js';
import { curvesFrom, driver } from '../hero/drive.js';

const NONE = { heroCtx: (c) => c, attach() {}, finish() {} };

export async function startKit(ctx, kit, place) {
  const ph = ctx.shared.physics,
    soft = ph?.soft,
    F = ph?.flow,
    o = F?.part ? F.part('soft', ctx.options?.surgeKit) : ctx.options?.surgeKit;
  if (o === false || !soft?.attach || !F?.bodyFrame || ctx.options.softParts) return NONE;
  const cfg = { ...SURGE_KIT, ...(typeof o === 'object' ? o : {}) };
  try {
    await F.load();
  } catch (e) {
    console.warn('surge kit: no flow', e);
    return NONE;
  }
  const wakeOn = cfg.wakeGain > 0 && ctx.options.physicsWake !== false,
    wake = makeWake(F, wakeOn ? cfg.wakeGain : 0);
  const grow = ctx.options.physicsGrowth !== false;
  let C = null;
  const crests = () => {
    if (C === null)
      try {
        C = crestField(ctx, F, cfg, place) || false;
        if (C)
          for (const g of kit.orgs)
            if (!g.disabled && (g.kind === 'anemone' || g.kind === 'fan' || g.radius * g.scale > 0.4))
              C.taken.push(g.pos);
      } catch (e) {
        console.warn('surge kit: no crests', e);
        C = false;
      }
    return C;
  };
  if (grow && cfg.whipRounds > 0 && soft.garden) {
    const g = soft.garden,
      own = g.grow;
    g.grow = async function (c, env, tools) {
      await own.call(this, c, env, tools);
      try {
        if (crests()) await growWhips(C, cfg, c, env, tools, F);
      } catch (e) {
        console.warn('surge kit: whips skipped', e);
      }
    };
  }
  const attach0 = soft.attach;
  soft.attach = async (k, nT, span, names, SEG) => {
    const info = ph.info || {},
      was = info.noWake,
      N = k.skel.nodes,
      amp = N.map((n) => n.autoAmp);
    if (wakeOn) info.noWake = true;
    let b;
    try {
      b = await attach0.call(soft, k, nT, span, names, SEG);
    } finally {
      if (was === undefined) delete info.noWake;
      else info.noWake = was;
    }
    try {
      const { table, slot, nC } = b,
        size = nT * SEG * 4,
        done = new Set();
      for (let i = 0; i < slot.length; i++) {
        const s = slot[i];
        if (done.has(s)) continue;
        done.add(s);
        const g = (SWAY[CLASS[names[i % nC]]] ?? SWAY.other) * cfg.swayGain;
        for (let j = s * size; j < (s + 1) * size; j++) table[j] *= g;
      }
      for (const org of k.orgs)
        for (let i = org.nodeStart; i < org.nodeStart + org.nodeCount; i++)
          if (N[i].autoAmp < amp[i]) N[i].autoAmp = amp[i] * (org.kind === 'anemone' ? 0.8 : 0.6);
      if (!wakeOn || Math.abs(span - F.duration) > 1e-3) return b;
      const w = wake.bake(k, b, nT, SEG, names);
      info.wake = wake.events.map((e) => [
        e.of,
        ...e.pos.map((v) => +v.toFixed(1)),
        +e.t.toFixed(1),
        +e.strength.toFixed(2),
      ]);
      return { ...b, ...w };
    } catch (e) {
      console.warn('surge kit: sway skipped', e);
      return b;
    }
  };
  const mine = [];
  return {
    heroCtx(c) {
      const h = c.options.herolife;
      if (h === false || h?.sites || h?.fan === false || h?.extra === 0 || !(cfg.fanGroups > 0) || !c.shared.softSites)
        return c;
      if (!crests()) return c;
      const plan = (list) => {
        const n = list.length;
        try {
          return addFans(list, C, cfg, kit, place);
        } catch (e) {
          console.warn('surge kit: fans skipped', e);
          list.length = n;
          return list;
        }
      };
      return { ...c, options: { ...c.options, herolife: { ...(h || {}), plan } } };
    },
    attach(rt, detail) {
      if (!detail?.items) return;
      const inner = detail.attach;
      detail.attach = async (r) => {
        await inner.call(detail, r);
        try {
          const curve = await curvesFrom(ctx.shared, r, F.duration);
          detail.items.forEach((d, i) => {
            const { kind, site } = d,
              rig = d.org.rig,
              [x, , z] = site.origin,
              own = 1 + 0.15 * Math.max(-1, Math.min(1, 1 - site.H)) + 0.08 * Math.sin(i * 7.1);
            for (const s of rig.strands)
              if (s.par < 0) s.s1 = 0.45;
              else s.s0 = 0.45;
            const src = wake.wrap(
              kind,
              rig,
              driver(rig, [curve.fan], [FAN_BEND * cfg.swayGain * own], curve.travel(x, z) + 0.1 * Math.sin(i * 12.99)),
            );
            src.surgeKit = true;
            d.src = src;
            mine.push([d, src]);
          });
        } catch (e) {
          console.warn('surge kit: fan motion skipped', e);
        }
      };
    },
    finish(rt, detail) {
      const grown = kit.orgs
        .filter((g) => g.surgeKit && !g.disabled)
        .map((g) => ({
          pos: Array.from(g.pos),
          height: 2 * g.center[1] * g.scale,
          radius: g.radius * g.scale * 0.6,
          kind: g.kind,
        }));
      for (const q of detail?.taken || [])
        if (q.replaces < 0) grown.push({ pos: Array.from(q.pos), height: q.height, radius: q.r, kind: 'fan' });
      const prev = ctx.shared.surgeGrowth;
      ctx.shared.surgeGrowth = {
        ...prev,
        sites: [...(prev?.sites || []), ...grown],
        events: [...(prev?.events || []), ...wake.events],
      };
      ctx.shared.surgeKit = { cfg, crests: C || null, events: wake.events };
      const link0 = rt.link;
      rt.link = async (...a) => {
        await link0?.apply(rt, a);
        for (const [d, src] of mine) {
          d.src = src;
          d.last = NaN;
        }
      };
    },
  };
}
