//
//
//
import * as A from './api.js';
import { LAYERS } from '../layers/index.js';
import * as WS from './whole.js';
import * as CH from './chars_gpu.js';

const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const GATED = ['groups', 'masses', 'lights', 'sparks', 'links', 'instances'];
const FX = ['melts', 'welds', 'plumes', 'bursts', 'fields'];
const INHERIT = ['sun', 'planet', 'sky', 'look', 'exposure', 'phase'];

export function merge(a, b) {
  if (!obj(a) || !obj(b)) return b;
  const o = { ...a };
  for (const k in b) o[k] = merge(a[k], b[k]);
  return o;
}

/*                                                                             */
export function frameOf(F) {
  const m = F.length === 16 ? Float32Array.from(F) : A.m4(F.position, F.quat || A.eulerQuat(F.rotation), F.scale ?? 1),
    inv = A.m4inv(m),
    z = A.m4split(m);
  return {
    matrix: m,
    position: z.position,
    quat: z.quat,
    point: (p) => A.m4p(m, p),
    dir: (d) => A.norm(A.m4d(m, d)),
    turn: (q) => A.qmul(z.quat, q || A.QI),
    local: (p) => A.m4p(inv, p),
    localDir: (d) => A.norm(A.m4d(inv, d)),
    place: (o = {}) => ({ ...o, position: A.m4p(m, o.position || [0, 0, 0]), quat: A.qmul(z.quat, o.quat || A.QI) }),
  };
}

/*                                                                                                                        */
export async function loadShots(table, pick) {
  if (pick === false || pick === 'off') return [];
  const names = Object.keys(table),
    want = typeof pick === 'string' && pick !== 'on' ? pick.split(/[+;| ]+/) : names;
  const out = [];
  for (const name of want) {
    if (!table[name]) {
      console.warn(`shots: no package ${name}`);
      continue;
    }
    const o = obj(pick) ? pick[name] : true;
    if (o === false) continue;
    const mod = await table[name](),
      raw = mod.default || mod.SHOT || mod;
    out.push({ ...raw, ...(obj(o) ? o : {}), name, base: new URL(`../adopted/${name}/`, import.meta.url) });
  }
  return out;
}

//
function ownDriven(mv, i, x, s) {
  if (!mv.update || i.moving !== undefined) return false;
  if (!mv._own) {
    const seen = new Map(),
      hit = new Set();
    let k = 0;
    const rec = (id, ...a) => {
      const key = id + '|' + (typeof a[0] === 'string' ? a[0] : ''),
        v = JSON.stringify(a.map((z) => (z?.length === 16 ? Array.from(z) : z)));
      const p = seen.get(key);
      if (p === undefined) seen.set(key, [v, k]);
      else if (p[0] !== v) hit.add(id);
    };
    try {
      for (const u of [0.02, 0.3, 0.5, 0.7, 0.98]) {
        mv.update(x.scene.frameAt(s.start + u * s.duration, s.index), {
          set: rec,
          setGroup: rec,
          setMatrix: rec,
          setJoints: rec,
          hide: (id) => hit.add(id),
          setState: () => {},
        });
        k++;
      }
    } catch {}
    mv._own = hit;
  }
  return mv._own.has(i.id);
}
const TIMES = ['t', 't0', 't1', 'impact'];
/*                                                                                               */
export function shiftFx(x, dt) {
  if (!dt || x == null || typeof x !== 'object') return x;
  if (ArrayBuffer.isView(x)) return x;
  if (Array.isArray(x)) return x.some(obj) ? x.map((q) => shiftFx(q, dt)) : x;
  const o = {};
  for (const k in x) {
    const v = x[k];
    o[k] =
      typeof v === 'function'
        ? (t) => v(t - dt)
        : TIMES.includes(k) && typeof v === 'number'
          ? v + dt
          : k === 'window' && Array.isArray(v)
            ? v.map((q) => q + dt)
            : shiftFx(v, dt);
  }
  return o;
}

/*                                                           */
export function playable(plan, cut, cutShots) {
  if (cut === 'stage' || (plan.version === 'host-2' && !cut)) {
    const ids = plan.shots.map((s) => s.id).filter((i) => i !== '_stage');
    if (ids.length) return ids;
  }
  cut = WS.widen(cut);
  const off = new Set(plan.retired || []);
  if (!off.size) return cutShots(plan, cut);
  const c = cutShots(plan, cut);
  if (c) {
    const k = c.filter((i) => !off.has(i));
    if (k.length) return k;
    if (cut !== 'checkpoint' && cut !== true) return c;
  }
  return plan.shots.map((s) => s.id).filter((i) => !off.has(i));
}

/*                                                                                                                 */
async function loadLayers(pick) {
  if (pick === false || pick === 'off') return [];
  const names = typeof pick === 'string' && pick !== 'on' ? pick.split(/[+;| ]+/) : [];
  const only = names.filter((n) => !n.startsWith('-')),
    out = [];
  for (const [name, load] of Object.entries(LAYERS)) {
    if (names.includes('-' + name) || (only.length && !only.includes(name))) continue;
    const L = (await load()).default || {};
    if (Object.keys(L).length) out.push({ ...L, name, base: new URL(`../layers/${name}/`, import.meta.url) });
  }
  return out;
}

export async function adoption(packs, { plan, kit, config, host }) {
  if (!packs.length) return null;
  const layers = await loadLayers(config?.layers);
  CH.layersLoaded(layers);
  if (config?.stage)
    for (const p of packs)
      if (p.stage && p.whole)
        p.whole = {
          ...p.whole,
          keep: [
            ...list(p.whole.keep),
            ...layers
              .map((L) => L.name)
              .filter((n) => !['hull', 'work', 'motion', 'blocking', ...list(p.whole.off)].includes(n)),
          ],
        };
  globalThis.__surfFinish = null;
  const tune = {};
  for (const L of layers) for (const id in L.tune || {}) tune[id] = merge(tune[id] || {}, L.tune[id]);
  for (const [id, v] of Object.entries(globalThis.__cfg?.tune || {})) tune[id] = merge(tune[id] || {}, v);
  const cutOf = layers.find((L) => L.window)?.window;
  const Y = frameOf(host || { position: [0, 0, 0], quat: plan.frame?.quat });
  const ctx0 = {
    plan,
    kit,
    config,
    api: A,
    yard: Y,
    frame: frameOf,
    view: (v) => (kit?.yardShot ? kit.yardShot(plan, kit.YARD || {}, v, Array.from(Y.matrix)) : null),
  };
  for (const L of layers)
    if (L.setup) await L.setup({ ...ctx0, baseUrl: L.base, loadBin: (f) => A.loadBin(new URL(f, L.base)) });
  const P = [];
  packs = WS.settle(packs);
  await WS.begin(ctx0);
  for (const p of packs) {
    const pid = p.id || p.name;
    const c = {
      ...ctx0,
      tune: p.whole ? WS.tuneFor(pid, layers) : tune[pid],
      window: WS.windowOf(pid, cutOf?.(pid)) || null,
      baseUrl: p.base,
      loadBin: (f) => A.loadBin(new URL(f, p.base)),
    };
    const q = { ...p, ...((await p.prepare?.(c, p)) || {}) };
    q.id = q.id || q.shot?.id || p.name;
    CH.prepared(q);
    q.id = q.id || q.shot?.id || p.name;
    if (p.whole) {
      q.whole = p.whole;
      await WS.early(q, c);
    }
    if (config?.stage && !p.stage) await (await import('../stage/shot.js')).lightPlain(q, c);
    for (const L0 of layers) {
      if (p.whole && L0.name === 'blocking') await WS.late(q, c);
      const L = p.whole ? await WS.layerFor(L0, q.id, q) : L0;
      if (!L) continue;
      if (!L.extend || (L.shots && !L.shots.includes(q.id))) continue;
      const lc = { ...c, window: q.cut || c.window, baseUrl: L.base, loadBin: (f) => A.loadBin(new URL(f, L.base)) };
      const r = await L.extend(q, lc);
      if (r) Object.assign(q, r);
    }
    if (p.whole && !layers.some((L) => L.name === 'blocking')) await WS.late(q, c);
    const s = q.shot || {};
    if (!(s.duration > 0) || !s.camera?.keys?.length)
      throw new Error(`shot ${q.id}: needs shot.duration and shot.camera.keys`);
    P.push(q);
  }
  WS.unsort(P);
  //
  const stock = [];
  let t = 0;
  plan.shots.forEach((s, i) => {
    stock.push({ ...s, start: t, clock: s.clock ?? t, seedIndex: s.seedIndex ?? i });
    t += s.duration;
  });
  const stockIds = stock.map((s) => s.id),
    off = new Set(plan.retired || []),
    byStock = (id) => stock.find((s) => s.id === id);
  let shots = stock.slice(),
    first = list(
      plan.buildFirst?.length ? plan.buildFirst : plan.shots.filter((s) => s.buildFirst).map((s) => s.id),
    ).slice();
  //
  const under = (ids) => {
    for (let k = 0; k < 4; k++) for (const g of plan.groups || []) if (ids.has(g.parent)) ids.add(g.id);
    return ids;
  };
  const bodies = (ev) => {
    const e = (plan.events || []).find((x) => x.id === ev);
    return under(new Set([...(e?.bodies || []).map((b) => b.id), ...(e?.replaces || [])]));
  };
  const reaches = (q, id, l) =>
    q.share
      ? q.share.includes(id)
      : q.like
        ? l.includes(q.like)
        : stockIds.every((i) => l.includes(i)) || q.covers.some((e) => bodies(e).has(id));
  const regate = (l, id) => {
    const o = l.filter((i) => !P.some((q) => q.id === i));
    for (const q of P) if (reaches(q, id, l)) o.push(q.id);
    return o;
  };
  const lone = (L, i) => i.variantOf == null && !(L || []).some((v) => v.variantOf === i.id);
  //
  const gate = (L, used) =>
    L?.map((x) => {
      if (!Array.isArray(x?.shots)) return x;
      if (used && !used(x)) {
        const all = L.filter((v) => v === x || v.variantOf === x.id).flatMap((v) => v.shots || []),
          o = x.shots.filter((i) => !P.some((q) => q.id === i));
        return {
          ...x,
          shots: x.variantOf != null ? o : [...o, ...P.filter((q) => reaches(q, x.id, all)).map((q) => q.id)],
        };
      }
      return { ...x, shots: regate(x.shots, x.id ?? x.group) };
    });
  //
  const held = stock.find((s) => s.reserved?.for === 'event')?.id,
    taker =
      held &&
      !P.some((q) => q.replace === held || q.id === held) &&
      P.find((q) => q.after == null && q.before == null && q.replace === undefined);
  if (taker) taker.replace = held;
  for (const q of P) if (held && q.id === held) q.replace ??= held;
  for (const q of P) {
    q.covers = list(q.shot.coverage).map((c) => c.of);
    const here = shots.some((s) => s.id === q.id);
    if (here && q.id !== q.replace && (!off.has(q.id) || P.some((o) => o !== q && o.id === q.id)))
      throw new Error(`shot id ${q.id} is taken; set replace: '${q.id}' or choose another id`);
    if (q.replace && !byStock(q.replace) && !shots.some((s) => s.id === q.replace))
      console.warn(`shot ${q.id}: nothing called ${q.replace} to replace`);
    q.events = list(q.events || q.event).map((e, i) => ({
      tContact: q.shot.duration * (q.shot.hero ?? 0.5),
      bodies: [],
      ...e,
      id: e.id ?? (i ? `${q.id}-e${i}` : `${q.id}-e`),
      shot: q.id,
    }));
    for (const e of q.events)
      if ((plan.events || []).some((v) => v.id === e.id)) throw new Error(`shot ${q.id}: event id ${e.id} is taken`);
  }
  for (const [n, q] of P.entries()) {
    const like = byStock(q.like),
      slot = shots.findIndex((s) => s.id === (q.replace ?? (byStock(q.id) ? q.id : null)));
    const find = (id) => shots.findIndex((x) => x.id === id),
      b4 = q.before != null && find(q.before) >= 0;
    const anchor =
      slot >= 0
        ? slot
        : b4
          ? find(q.before)
          : (q.after == null && P[n - 1]
              ? find(P[n - 1].id)
              : find(q.after ?? config.adoptAfter ?? first.filter((i) => !off.has(i)).at(-1))) + 1 || shots.length;
    const near = shots[Math.max(0, slot >= 0 ? slot : anchor - 1)];
    const src = { ...q.shot };
    for (const k of INHERIT) if (src[k] === undefined && like?.[k] !== undefined) src[k] = like[k];
    const s = (q.out = {
      name: q.id,
      hero: 0.5,
      phase: 'day',
      exposure: 1,
      tracks: {},
      effects: {},
      seedIndex: Math.max(stock.length, ...stock.map((x) => x.seedIndex + 1)) + n,
      ...(q.replace === held && held ? { dress: true } : {}),
      ...(q.events[0] ? { event: q.events[0].id } : {}),
      ...src,
      id: q.id,
      adopted: q.name,
      start: -1,
    });
    s.clock = src.clock ?? (slot >= 0 ? near.clock : near.clock + near.duration);
    delete s.beats;
    if (!s.sun) {
      s.sun = near.sun;
      s.planet ??= near.planet;
    }
    if (slot >= 0) {
      const old = shots[slot].id;
      shots[slot] = s;
      first = first.map((i) => (i === old ? q.id : i));
    } else if (b4) {
      shots.splice(anchor, 0, s);
      const k = first.indexOf(q.before);
      if (k >= 0) first.splice(k, 0, q.id);
    } else {
      shots.splice(anchor, 0, s);
      const prev = shots
        .slice(0, anchor)
        .reverse()
        .find((x) => first.includes(x.id));
      first.splice(prev ? first.indexOf(prev.id) + 1 : 0, 0, q.id);
    }
    off.delete(q.id);
    if (!first.includes(q.id)) first.push(q.id);
  }
  WS.arrange(shots, first);
  const dt = {};
  t = 0;
  shots = shots.map((s) => {
    const o = { ...s, start: t },
      q = s.adopted && P.find((x) => x.id === s.id),
      B = q ? q.shot.beats : s.beats,
      d = q ? t : t - s.start;
    dt[s.id] = d;
    if (obj(B) && (d || q))
      o.beats = Object.fromEntries(
        Object.entries(B).map(([k, v]) => [k, typeof v === 'number' ? +(v + d).toFixed(4) : v]),
      );
    t += s.duration;
    return o;
  });
  const at = (id) => shots.find((s) => s.id === id);
  //
  const lost = (e) => P.some((q) => q.id === e.shot || q.replace === e.shot),
    heir = (e) => P.find((q) => q.covers.includes(e.id));
  const events0 = (plan.events || [])
      .filter((e) => !lost(e) || heir(e))
      .map((e) => {
        if (!lost(e))
          return e.filmTime != null && dt[e.shot] ? { ...e, filmTime: +(e.filmTime + dt[e.shot]).toFixed(4) } : e;
        const q = heir(e),
          c = list(q.shot.coverage).find((c) => c.of === e.id);
        return { ...e, shot: q.id, tContact: c.contact, filmTime: +(at(q.id).start + c.contact).toFixed(4) };
      }),
    kept = events0;
  const events = [
    ...events0,
    ...P.flatMap((q) => q.events.map((e) => ({ ...e, filmTime: +(at(q.id).start + e.tContact).toFixed(4) }))),
  ];
  const wide = {
    ...plan,
    shots,
    events,
    duration: t,
    cuts: shots.slice(1).map((s) => s.start),
    buildFirst: first,
    retired: [...off],
  };
  for (const k of GATED) {
    const more = P.flatMap((q) => list(q.plan?.[k]));
    if (plan[k] || more.length) wide[k] = [...(gate(plan[k]) || []), ...more];
  }
  for (const q of P)
    for (const k in q.plan || {})
      if (!GATED.includes(k))
        wide[k] = Array.isArray(q.plan[k]) ? [...list(wide[k]), ...q.plan[k]] : merge(wide[k], q.plan[k]);
  /*                                                                                                             */
  const fitSide = (asm) => {
    const sh = (asm.shifts || []).map((s) =>
      s.shots
        ? {
            ...s,
            shots: [...s.shots.filter((i) => !P.some((q) => q.id === i)), ...P.map((q) => q.id)].filter(
              (v, i, a) => a.indexOf(v) === i,
            ),
          }
        : s,
    );
    return {
      ...asm,
      instances: gate(asm.instances, (i) => lone(asm.instances, i)) || [],
      shifts: sh,
      effects: gate(asm.effects || []),
    };
  };
  /*                                                                                               */
  const yardSide = {
    ...wide,
    shots: wide.shots.map((s) => {
      const q = P.find((q) => q.id === s.id);
      if (!q || q.arcs == null) return s;
      return q.arcs
        ? {
            ...s,
            event: undefined,
            coverage: undefined,
            animation: {
              ...s.animation,
              focus: { ...s.animation?.focus, radius: Math.max(150, s.animation?.focus?.radius || 0) },
            },
          }
        : { ...s, event: s.event || '-' };
    }),
  };
  const live = (film) => P.filter((q) => film.shots.some((s) => s.id === q.id));
  const only = (q, x) => ({ ...x, shots: x.shots ?? [q.id] });
  const url = (q, f) => (typeof f === 'string' && f.startsWith('./') ? new URL(f, q.base).href : f);
  const fileModel = (q, m) => (typeof m === 'string' && m.startsWith('file:') ? 'file:' + url(q, m.slice(5)) : m);
  const inst = (q, i, models) => ({
    ...(models?.[i.model] && !Array.isArray(models[i.model]) && i.lods == null ? { lod: 0 } : {}),
    ...only(q, i),
    model: fileModel(q, i.model),
    adopted: q.id,
  });
  const build = async (models, levels) =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(models || {}).map(async ([n, m]) => [
          n,
          typeof m === 'function' ? await Promise.all(levels.map((l) => m(l))) : m,
        ]),
      ),
    );
  return {
    plan: wide,
    yardPlan: yardSide,
    fitSide,
    /*                                                                                                      */
    yardRecord(R = {}) {
      const Q = P.filter((q) => q.yard);
      if (!Q.length) return R;
      const quiet = Q.filter((q) => q.yard.quiet).map((q) => q.id),
        hot = Q.filter((q) => q.yard.castHotOff).map((q) => q.id),
        lights = Object.fromEntries(Q.filter((q) => q.yard.lights).map((q) => [q.id, q.yard.lights]));
      return {
        ...R,
        ...(quiet.length
          ? {
              quietIn: [
                ...(R.quietIn || kit?.YARD?.quietIn || wide.events.filter((e) => e.kind === 'melt').map((e) => e.shot)),
                ...quiet,
              ],
            }
          : {}),
        ...(hot.length ? { castHotOff: [...list(R.castHotOff || kit?.YARD?.castHotOff), ...hot] } : {}),
        ...(Object.keys(lights).length
          ? { lightOverrides: { ...(R.lightOverrides || kit?.YARD?.lightOverrides), ...lights } }
          : {}),
      };
    },
    ids: P.map((q) => q.id),
    /*                                                                                                    */
    cut(cp) {
      if (!cp.cut) return cp;
      const c = cp.cut,
        gone = (id) => (P.some((q) => q.id === id) ? id + '~' : id);
      const keys = (a, f) => [...new Set([...(c[a] || []), ...stock.flatMap((s) => Object.keys(s[f] || {}))])];
      return {
        ...cp,
        cut: {
          ...c,
          gated: keys('gated', 'effects'),
          tracked: keys('tracked', 'tracks'),
          source: {
            shots: [...stock.map((s) => ({ id: gone(s.id), start: s.clock, duration: s.duration }))],
            events: [
              ...(plan.events || []).map((e) =>
                lost(e) && heir(e)
                  ? kept.find((v) => v.id === e.id)
                  : gone(e.shot) !== e.shot
                    ? { ...e, shot: gone(e.shot) }
                    : e,
              ),
              ...wide.events.slice(kept.length),
            ],
            duration: stock.reduce((a, s) => a + s.duration, 0),
          },
        },
      };
    },
    /*                                                                                                   */
    config(cfg, film) {
      let c = cfg;
      for (const q of live(film)) {
        if (q.config) c = merge(c, q.config);
        if (!q.fx) continue;
        const s = film.shots.find((x) => x.id === q.id),
          lazy = typeof q.fx === 'function';
        const F = lazy ? q.fx({ shot: s, t0: s.start, t1: s.end }) || {} : q.fx,
          X = { ...(c.fxConfig?.extra || {}) };
        for (const k of FX)
          if (F[k])
            X[k] = [
              ...(X[k] || []),
              ...F[k].map((x, i) => ({
                shots: [q.id],
                make: (info) => {
                  const r = { id: `${q.id}:${k}${i}`, ...(lazy ? x : shiftFx(x, info.t0 - (q.fxFrom || 0))) };
                  if (k === 'welds' && !r.window && r.seam?.t0 == null) r.window = [info.t0, info.t1];
                  return r;
                },
              })),
            ];
        c = { ...c, fxConfig: { ...c.fxConfig, extra: X } };
      }
      return c;
    },
    /*                                                                      */
    async assemble(asm, film) {
      const L = live(film);
      if (!L.length) return asm;
      const o = {
        ...asm,
        models: { ...asm.models },
        instances: [...(asm.instances || [])],
        lights: [...(asm.lights || [])],
        effects: [...(asm.effects || [])],
        sites: [...(asm.sites || [])],
      };
      //
      const noLeg = L.filter((q) => q.yard?.legOff).map((q) => q.id),
        yk = o.instances.findIndex((i) => i.id === asm.yard?.id);
      if (noLeg.length && yk >= 0) {
        const h = o.instances[yk],
          rest = (film.shots || shots).map((s) => s.id).filter((i) => !noLeg.includes(i));
        o.instances[yk] = { ...h, params: { ...h.params, leg: false } };
        if (rest.length)
          o.instances.push({
            id: h.id + '.leg',
            model: h.model,
            group: h.id,
            position: [0, 0, 0],
            quat: [0, 0, 0, 1],
            scale: 1,
            params: { leg: 'only' },
            shots: rest,
            lod: 0,
          });
      }
      for (const q of L) {
        Object.assign(o.models, await build(q.models, config.lods || [0, 1, 2]));
        o.instances.push(...list(q.instances).map((i) => inst(q, i, q.models)));
        o.lights.push(
          ...list(q.lights).map((l, i) => ({
            id: `${q.id}:l${i}`,
            kind: 'lamp',
            range: 80,
            radius: 2,
            static: false,
            ...only(q, l),
          })),
        );
        const t0 = film.shots.find((x) => x.id === q.id).start; //
        o.effects.push(
          ...list(q.effects).map((e, i) => ({
            id: `${q.id}:f${i}`,
            ...only(q, {
              ...Object.fromEntries(
                Object.entries(e).map(([k, v]) => [
                  k,
                  TIMES.includes(k) && typeof v === 'number'
                    ? v + t0
                    : (k === 'seam' || k === 'burn') && obj(v)
                      ? shiftFx(v, t0)
                      : v,
                ]),
              ),
            }),
          })),
        );
        o.sites.push(...list(q.sites).map((s) => only(q, { source: 'event', applied: true, ...s })));
        if (q.characters) o.charList = CH.declared(q, [...(o.charList || [])]);
        const hide = list(q.hide);
        if (!hide.length) continue;
        const hit = (id) =>
          id != null && hide.some((p) => (p.endsWith('*') ? String(id).startsWith(p.slice(0, -1)) : id === p));
        const rest = shots.map((s) => s.id);
        const away = (x) => (hit(x.id) ? { ...x, shots: (x.shots || rest).filter((i) => i !== q.id) } : x);
        o.lights = o.lights.map(away);
        o.effects = o.effects.map(away);
        o.hideIn = [...(o.hideIn || []), [q.id, hit, hide.filter((h) => !h.endsWith('*'))]];
      }
      if (config.stage) return (await import('../stage/shot.js')).shareStatics(o, film);
      return o;
    },
    /*                                                                                          */
    takes(stockTakes, film, skip = []) {
      const L = live(film),
        mine = [],
        evs = new Set(L.flatMap((q) => q.events.map((e) => e.id))),
        offT = [...skip];
      for (const q of L) {
        offT.push(...list(q.skipTakes));
        for (const [i, k] of list(q.takes).entries()) {
          const o = { id: i ? `${q.id}-${i}` : q.id, shots: [q.id], ...k, shot: q.id, file: url(q, k.file) };
          if (k.partsFile) o.partsFile = url(q, k.partsFile);
          if (o.file == null) delete o.file;
          o.event ??= q.events.find((e) => !o.stage?.kind || e.kind === o.stage.kind)?.id;
          if (o.stage && !o.stage.group && !evs.has(o.event))
            o.stage = { ...o.stage, free: true, at: o.stage.at || { position: k.position || [0, 0, 0], quat: k.quat } };
          if (o.stage) o.stage = { ...o.stage, own: true };
          if (o.event == null) delete o.event;
          mine.push(o);
        }
      }
      //
      const pinned = stockTakes.map((k) =>
        L.some((q) =>
          q.covers.includes((plan.events || []).find((e) => e.kind === k.stage?.kind && e.shot === k.shot)?.id),
        ) ||
        !k.stage ||
        k.stage.free ||
        k.stage.own ||
        ((plan.events || []).some((e) => e.kind === k.stage.kind && e.shot === k.shot) &&
          !P.some((q) => q.id === k.shot) &&
          kept.some((e) => e.kind === k.stage.kind && e.shot === k.shot)) ||
        !L.some((q) => q.events.some((e) => e.kind === k.stage.kind))
          ? k
          : { ...k, off: true, stage: { ...k.stage, kind: '~' } },
      );
      return { takes: [...mine, ...pinned], skip: offT };
    },
    /*                                                               */
    movers(film, ctxFor) {
      const more = live(film).flatMap((q) =>
        layers
          .filter((L) => L.createMovers && (!L.shots || L.shots.includes(q.id)))
          .map((L0) => ({
            id: q.id,
            name: q.name,
            order: L0.order,
            createMovers: async (x) => {
              const L = q.whole ? await WS.layerFor(L0, q.id) : L0;
              if (!L?.createMovers) return null;
              if (!q.trimFrom) return L.createMovers({ ...x, pack: q, baseUrl: L.base });
              const { wrap } = await import('./edit.js');
              const mv = await L.createMovers({
                ...x,
                shot: { ...x.shot, start: x.shot.start - q.trimFrom, duration: q.shot.trim.of },
                pack: q,
                baseUrl: L.base,
              });
              return mv && wrap(mv, q.trimFrom, ['update', 'effects', 'lights', 'deform']);
            },
          })),
      );
      return [...live(film).filter((q) => q.createMovers || q.build), ...more].map((q) => {
        const ctx = ctxFor('adopted/' + q.name),
          s = film.shots.find((x) => x.id === q.id);
        const inside = (f) =>
          (typeof f === 'object' && f.shotIndex != null
            ? f.shotIndex
            : film.shotIndexAt(typeof f === 'number' ? f : f.t)) === s.index;
        return {
          ctx,
          order: q.order ?? 3,
          create: async (x) => {
            CH.creating(q);
            const mv = CH.created(
              q,
              await (q.createMovers || q.build)({
                ...x,
                ctxFor,
                shot: s,
                yard: x.scene.yard?.matrix ? frameOf(x.scene.yard.matrix) : Y,
                frame: frameOf,
              }),
            );
            if (!mv) return null;
            const g = (fn, none) => fn && ((f, ...a) => (inside(f) ? fn.call(mv, f, ...a) : none));
            const drives = new Set(mv.drives || []);
            //
            if (mv.update)
              try {
                const own = new Set(list(mv.instances).map((i) => i.id)),
                  rec = (id) => {
                    if (!own.has(id) && x.scene.get(id)?.model) drives.add(id);
                  };
                for (const u of [0.05, 0.5, 0.95])
                  mv.update(x.scene.frameAt(s.start + u * s.duration, s.index), {
                    set: rec,
                    setGroup: rec,
                    setMatrix: rec,
                    setJoints: rec,
                    hide: rec,
                    setState: rec,
                  });
              } catch {
                /*                                  */
              }
            return {
              ...mv,
              drives: [...drives],
              models: await build(mv.models, config.lods || [0, 1, 2]),
              instances: list(mv.instances).map((i) =>
                inst(q, config?.stage && ownDriven(mv, i, x, s) ? { ...i, moving: true } : i, mv.models),
              ),
              replaces: Array.isArray(mv.replaces) ? { [q.id]: mv.replaces } : mv.replaces,
              deformers: list(mv.deformers).map((d) => ({ ...only(q, d), adopted: q.id })),
              passes: list(mv.passes).map((d) => only(q, d)),
              emitters: list(mv.emitters).map((d) => only(q, d)),
              takes: list(mv.takes).map((d) => ({ shot: q.id, ...only(q, d) })),
              update: q.everywhere ? mv.update?.bind(mv) : g(mv.update),
              inert: q.everywhere ? null : (f) => !inside(f),
              effects: g(mv.effects, []),
              lights: g(mv.lights, []),
            };
          },
        };
      });
    },
  };
}
