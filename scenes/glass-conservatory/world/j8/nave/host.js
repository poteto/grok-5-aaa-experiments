import perf from '../../perf/module.js';
import { knobsFor } from '../../focus/surfaces/bkit.js';
import { wrap } from '../../focus/surfaces/kit.js';
import { OWNER } from './gens.js';
import { attach, select, lodState } from './lod.js';
import { liveShade } from './live.js';
import * as paver from '../../focus/surfaces/nave/lead/paver/mesh.js';
import flags from './flags/index.js';
import curb from './curb/index.js';
import litter from './litter/index.js';
import rocks from './rocks/index.js';
import spare from './spare/index.js';

const PARTS = [
  ['flags', flags, 13],
  ['curb', curb, 17],
  ['rocks', rocks, 22],
  ['litter', litter, 21],
  ['spare', spare, 23],
];
const ALIAS = { rocks: 'path' };
const tuneOf = (e) => e?.options?.tune || {};
const val = (v, d) => (v == null || v === '' ? d : +v);
const cache = new WeakMap();
function active(e) {
  if (!e) return [];
  if (cache.has(e)) return cache.get(e);
  const t = tuneOf(e),
    L =
      val(t.j8, 1) === 0 || val(t.j8_nave, 1) === 0
        ? []
        : PARTS.filter(
            ([n, p]) =>
              Object.keys(p).length &&
              val(t['j8_nave_' + n], 1) !== 0 &&
              (!ALIAS[n] || val(t['j8_nave_' + ALIAS[n]], 1) !== 0),
          );
  cache.set(e, L);
  return L;
}
const live = (e) => e?.j8nLive || [];
const fail = (e, n, err) => {
  console.error(`j8 nave ${n}: ${err?.stack || err}`);
  e.loadLog?.push(`j8 nave ${n} failed: ${err}`);
  ((e.j8 ||= {})['nave_' + (ALIAS[n] || n)] ||= {}).error = String(err?.message || err);
  if (tuneOf(e).strict || tuneOf(e).hstrict) throw err;
};
const ctxOf = (e, x, c = {}) => ({ ...c, ...e.srf, device: e.device, K: x.K, part: x.n });
export const j8Textures = (e) =>
  active(e).flatMap(([n, p]) =>
    (p.textures || []).map((x) => ({ ...x, h: `../../j8/nave/${n}/${x.h}`, m: x.m && `../../j8/nave/${n}/${x.m}` })),
  );

async function late(parts, ctx) {
  const e = ctx.engine,
    S = (e.j8nSwap = { orig: new Map(), done: false, before: parts });
  parts = parts.filter((p) => !OWNER[p.gen] || live(e).some((x) => x.n === OWNER[p.gen]));
  for (const x of live(e)) {
    const t0 = performance.now();
    try {
      const out = x.p.late ? (await x.p.late(parts, { ...ctxOf(e, x, ctx), orig: S.before })) || parts : parts;
      const had = new Set(parts);
      let added = 0,
        removed = 0,
        n = 0,
        casts = false;
      const tris = (p) => ((p.geometry?.index?.length || 0) / 3) * (p.instances ? p.instances.length / 16 : 1);
      parts = out.filter(Boolean).map((p) => {
        if (had.has(p)) return p;
        if (p.j8nFrom) S.orig.set(p.geometry, p.j8nFrom);
        if (!p.j8n || p.j8nOwner) return p;
        const q = { ...p, j8nOwner: x.n };
        if (q.geometry?.index && !(q.geometry.index instanceof Uint32Array))
          q.geometry = { ...q.geometry, index: Uint32Array.from(q.geometry.index) };
        if (p.j8n === 'new') {
          q.noLod = true;
          delete q.perf;
          q.j8nCast = p.castShadow === true && !p.j8nFrom;
          q.castShadow = q.j8nCast && !p.j8nLod;
          if (q.j8nCast) casts = true;
          n++;
          if (!(p.j8nLod?.i > 0)) added += tris(p);
        } else removed += tris(p);
        if (/^arch-wing-(pave|soil)$/.test(q.name || '') && q.j8n === 'new') q.name += '-j8';
        return q;
      });
      if (casts) (S.casts ||= new Set()).add(x.n);
      for (const nm of ['arch-wing-pave', 'arch-wing-soil']) {
        const L = parts.filter((p) => p.name === nm);
        if (L.length > 1) {
          const keep = L.find((p) => !p.j8n) || L.reduce((a, b) => (tris(b) > tris(a) ? b : a));
          parts = parts.map((p) => (p.name === nm && p !== keep ? { ...p, name: nm + '-j8' } : p));
        }
      }
      const ms = Math.round(performance.now() - t0);
      e.loadLog?.push(`j8 nave ${x.n} late ${ms} ms`);
      if (tuneOf(e).strict) console.log(`j8 nave ${x.n} late ${ms} ms`);
      (e.j8 ||= {})['nave_' + (ALIAS[x.n] || x.n)] = { removed, added, parts: n, ms };
    } catch (err) {
      fail(e, x.n, err);
    }
  }
  return val(tuneOf(e).j8_nave_hold, 1) ? hold(S.before, parts) : parts;
}

function hold(before, parts) {
  const now = new Set(parts),
    was = new Set(before),
    out = [];
  let any = false;
  for (const p of before) {
    if (now.has(p)) out.push(p);
    else {
      out.push({ ...p, j8nGhost: true });
      any = true;
    }
  }
  if (!any) return parts;
  for (const p of parts) {
    if (was.has(p)) continue;
    const q = { ...p, castShadow: false, j8nCast: false, j8nSeen: true };
    if (/^arch-wing-(pave|soil)$/.test(q.name || '')) {
      q.j8nName = q.name;
      q.name += '-j8';
    }
    out.push(q);
  }
  return out;
}
if (!perf.j8nWrapped) {
  perf.j8nWrapped = true;
  const finish = perf.finish;
  perf.finish = async function (parts, ctx) {
    const e = ctx?.engine;
    if (ctx?.hrPlantReplay) return finish.call(this, parts, ctx);
    if (e?.j8nLive?.length && !ctx.opts?.draft && !e.j8nSwap) {
      const out = await finish.call(this, await late(parts, ctx), ctx),
        S = e.j8nSwap;
      if (S && out !== S.before && Object.isExtensible(e)) {
        delete e.parts;
        Object.defineProperty(e, 'parts', {
          configurable: true,
          enumerable: true,
          get: () => undefined,
          set(v) {
            Object.defineProperty(e, 'parts', {
              configurable: true,
              enumerable: true,
              writable: true,
              value: v === out ? S.before : v,
            });
            S.done = v === out;
          },
        });
      }
      return out;
    } else if (Object.keys(OWNER).length) parts = parts.filter((p) => !OWNER[p.gen]);
    return finish.call(this, parts, ctx);
  };
}

const CLAY = [
  's.albedo = vec3f(0.3); s.roughness = 0.75; s.metalness = 0.0; s.clearcoat = 0.0; s.sheen = 0.0; s.emissive = vec3f(0.0); s.transmission = vec3f(0.0);',
  's.n = si.n; s.ao = 1.0; s.aux = vec4f(0.0);',
];
export default {
  async env(e, r) {
    e.j8n = {};
    e.j8nLive = [];
    e.j8nStats = {};
    e.j8nSwap = null;
    e.j8nGround = undefined;
    e.j8nLod = null;
    if (!r.srfSet) return;
    const t = tuneOf(e);
    for (const [n, p, slot] of active(e)) {
      const K = (e.j8n[n] = knobsFor(r, slot, 'j8' + n[0].toUpperCase() + n.slice(1)));
      if (ALIAS[n]) Object.defineProperty(e.j8n, ALIAS[n], { value: K, enumerable: false, configurable: true });
      K.strength = () => 1 + K.get(-1);
      K.asset = (f) => new URL(`../../../assets/j8/nave/${n}/${f}`, import.meta.url).href;
      K.set(-1, val(t[`j8_nave_${n}_k`] ?? t[`j8_nave_${ALIAS[n]}_k`], 1) - 1);
      for (let i = 0; i < 7; i++) K.set(i, val(t[`j8_nave_${n}_${i}`], 0));
      const x = { n, p, K };
      e.j8nStats[n] = {};
      e.j8nLive.push(x);
      try {
        await p.env?.(ctxOf(e, x));
      } catch (err) {
        fail(e, n, err);
      }
    }
  },
  async materials(M, e) {
    for (const x of live(e))
      if (x.p.materials) {
        const keep = { ...M };
        try {
          await x.p.materials(M, ctxOf(e, x));
        } catch (err) {
          for (const k in M) delete M[k];
          Object.assign(M, keep);
          fail(e, x.n, err);
        }
      }
    const c = val(tuneOf(e).j8_nave_clay, 0);
    if (c) {
      const names = new Set(
        String(tuneOf(e).j8_nave_claymats || '')
          .split(',')
          .filter(Boolean),
      );
      for (const x of live(e)) for (const m of x.p.clay || []) names.add(m);
      for (const m of names) if (M[m]) M[m] = wrap(M[m], CLAY[0] + (c === 1 ? CLAY[1] : ''), '', 'j8nClay');
    }
  },
  object(p, o, e) {
    const L = live(e);
    if (!L.length) return o;
    const S = e.j8nSwap;
    if (S && !S.done && e.parts) {
      S.done = true;
      e.parts = S.before;
    }
    if (p.j8nGhost) {
      o.j8nOff = true;
      o.j8nGhost = true;
    }
    if (p.j8nSeen) {
      o.noGI = true;
      o.castShadow = false;
      o.j8nSeen = true;
      const pv = e.naveBrickPaver;
      if (p.j8nName === 'arch-wing-pave' && pv?.done && pv.objs.length)
        try {
          const V = paver.survey(o.geometry);
          if (V.cells.size) {
            o.geometry = paver.subset(o.geometry, (t) => !V.mine[t]);
            delete o.perf;
          }
        } catch (err) {
          console.warn('j8 nave pavers: ' + err);
        }
    }
    if (p.j8nOwner) {
      o.j8n = p.j8n === 'new' ? 1 : -1;
      o.j8nOwner = p.j8nOwner;
      if (o.j8n > 0) {
        o.noGI = true;
        o.castShadow = !!p.castShadow;
        if (p.j8nLod) {
          o.j8nLod = p.j8nLod;
          o.noLod = true;
          o.j8nCast = p.j8nCast;
        }
      } else o.j8nKeep = !p.j8nSeen && !S?.casts?.has(p.j8nOwner);
    }
    for (const x of L) if (o && x.p.object) o = x.p.object(p, o, e, x.K);
    return o;
  },
  async build(ctx) {
    const e = ctx.engine,
      L = live(e);
    if (!L.length) return null;
    const r = e.srf.r,
      R = [],
      objs = (r.objects || []).filter((o) => o.j8n);
    if (!r.j8nVis) {
      const vis = r._visible;
      r.j8nVis = true;
      r._visible = function (o, planes) {
        return (this.j8nAlt ? !o.j8nSeen : !o.j8nOff) && vis.call(this, o, planes);
      };
    }
    if (r.renderView && !r.j8nView && val(tuneOf(e).j8_nave_hold, 1)) {
      const view = r.renderView;
      r.j8nView = true;
      r.renderView = function (a) {
        this.j8nAlt = true;
        try {
          return view.call(this, a);
        } finally {
          this.j8nAlt = false;
        }
      };
    }
    const S = lodState(e),
      casters = [];
    for (const o of objs)
      if (o.j8nLod)
        try {
          const c = attach(e, r, o);
          if (c) casters.push(c);
        } catch (err) {
          fail(e, o.j8nOwner, err);
        }
    const apply = () => {
      for (const o of objs) {
        const on = e.j8n[o.j8nOwner].strength() > 0.01 === o.j8n > 0;
        o.j8nOff = !on || !!o.j8nHide;
        if (!o.j8nKeep) o.visible = !o.j8nOff;
      }
      if (casters.length)
        for (const o of (S.casters ||= r.objects.filter((q) => q.j8nCaster)))
          o.visible = e.j8n[o.j8nCaster].strength() > 0.01;
    };
    const n0 = r.objects.length;
    for (const x of L)
      if (x.p.build) {
        try {
          const b = await x.p.build(ctxOf(e, x, ctx));
          if (b) R.push(b);
        } catch (err) {
          fail(e, x.n, err);
        }
      }
    for (let i = n0; i < r.objects.length; i++) r.objects[i].j8nSeen = true;
    try {
      liveShade(e, r, L);
    } catch (err) {
      fail(e, 'live', err);
    }
    let on = false;
    const hook = (cam, t) => {
      if (!on) return;
      for (const b of R) b.frame?.(cam, t);
      if (S.items.length) select(e, r, cam);
      apply();
    };
    r.frameHooks?.push(hook);
    return {
      objects: [...casters, ...R.flatMap((b) => b.objects || [])],
      update: (t) => {
        on = true;
        apply();
        R.forEach((b) => b.update?.(t));
      },
      ...(R.some((b) => b.finalize)
        ? {
            finalize: async (c) => {
              for (const b of R) await b.finalize?.(c);
            },
          }
        : {}),
      dispose: () => {
        const i = r.frameHooks?.indexOf(hook) ?? -1;
        if (i >= 0) r.frameHooks.splice(i, 1);
        R.forEach((b) => b.dispose?.());
      },
    };
  },
  async afterLoad(e, r) {
    if (e.j8nSwap) {
      e.j8nSwap.orig.clear();
      e.j8nSwap.before = null;
    }
    for (const x of live(e)) {
      const rep = e.j8?.['nave_' + (ALIAS[x.n] || x.n)];
      if (rep) rep.stats = e.j8nStats[x.n];
      try {
        await x.p.afterLoad?.(e, r, x.K);
      } catch (err) {
        fail(e, x.n, err);
      }
    }
  },
};
