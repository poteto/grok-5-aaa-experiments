import { openAfter } from '../../heir/plant/afterrun.js';
import { encode, decode } from '../../focus/foliage/skin/occl-shade.js';
import { survey } from '../../anim/survey.js';
import { knobOf, tuned, codec, off, eventPlants, plantOf, shared, runSlot, narrow } from './core.js';
import { CH, concat, extract } from './lib.js';
import { MANIFEST } from './manifest.js';
import { SHOTS } from './config.js';
import { SLOTS } from './slots.js';
import { skinOf as figSkin } from './fig/index.js';
import { deliver, liveGroup } from './deliver.js';
import { start, tagOf } from './live.js';
import { HOOKS } from './hooks.js';
import { applyEvents, evMesh, refPose } from './events.js';
import { bindMap } from './bindmap.js';
import { startSlots, takeSlot, dropSlots } from '../../../fast/cpu/botanist.js';

const bare = (g) => {
  const o = { index: g.index };
  for (const c in CH) o[c] = g[c];
  return o;
};

function spraysOf(q) {
  const L = [];
  for (const g of q.p?.s.groups || [])
    for (let i = 0; i < g.sprays.length; i += 2) {
      const rec = g.sprays[i].rec,
        k = g.sprays[i + 1];
      if (rec.sprays[k * 16 + 9] > 0 && !rec.hidden?.[k]) L.push({ rec, k });
    }
  const out = [];
  for (const rec of new Set(L.map((s) => s.rec))) {
    const K = L.filter((s) => s.rec === rec)
      .map((s) => s.k)
      .sort((a, b) => a - b);
    let nl = 0;
    for (const k of K) nl += rec.sprays[k * 16 + 9];
    const a = new Float32Array(nl * 16),
      B = new Float32Array(K.length * 16),
      map = new Map(K.map((k, i) => [k, i]));
    let w = 0;
    K.forEach((k, i) => {
      const b = k * 16,
        f = rec.sprays[b + 8],
        m = rec.sprays[b + 9],
        par = rec.sprays[b + 10];
      B.set(rec.sprays.subarray(b, b + 16), i * 16);
      B[i * 16 + 8] = w;
      B[i * 16 + 10] = map.has(par) ? map.get(par) : -1;
      a.set(rec.leaves.subarray(f * 16, (f + m) * 16), w * 16);
      w += m;
    });
    out.push({ leaves: a, sprays: B, pals: rec.pals });
  }
  return out;
}

const TABS = new WeakMap();
function tabOf(E) {
  const resp = E.occl?.resp?.get('leaf'),
    N = 1024,
    coded = !!resp?.wrap;
  if (coded && TABS.has(resp)) return TABS.get(resp);
  const tab = coded
    ? {
        toL: resp.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => c.fromU(decode(i / N)))),
        toU: resp.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU((i / N) * 5 - 2.5)))),
        enc: resp.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU(c.log(i / N))))),
      }
    : (() => {
        const L = Float32Array.from({ length: N + 1 }, (_, i) => (i / N - 0.85) * 1.5);
        return {
          toL: [L, L],
          toU: [L, L],
          enc: [0, 1].map(() => Float32Array.from({ length: N + 1 }, (_, i) => i / N)),
        };
      })();
  if (coded) TABS.set(resp, tab);
  return tab;
}
function codecOf(E) {
  const coded = !!E.occl?.resp?.get('leaf')?.wrap;
  return { C: codec(tabOf(E)), coded };
}

export function ahead(E, slots) {
  try {
    startSlots(E, slots, tabOf(E), tuned(E.options?.tune || {}), refPose);
  } catch {}
}
function addActs(E, C, index) {
  const acts = (E.acts || [])
    .filter((a) => a?.parts)
    .map((a) => ({ id: a.id, parts: a.parts, struck: a.data?.frondTint?.map((f) => [f[0], f[1]]) }));
  for (const p of eventPlants(acts, C)) {
    p.isEv = true;
    index.set(p.id, { meta: p, load: () => p });
  }
  return acts;
}
const envOf = (parts) => parts.filter((p) => p?.geometry?.index && !p.far && !p.instances && p.mat !== 'leaf');
const lookup = (H, m) => {
  let e = H.get(m.id);
  if (!e || Math.hypot(e.root[0] - m.root[0], e.root[2] - m.root[2]) > 0.3)
    e = m.cover
      ? H.list({ cover: true, kind: m.kind, near: m.root, r: 0.15, where: (q) => q.cover })[0]
      : H.find({ id: m.id, root: m.root, kind: m.kind });
  return e && !e.locked ? e : null;
};
const encoder = (C, coded) => (g) => {
  const o = bare({ ...g, color: g.color.slice() });
  if (g.gain) {
    if (coded) C.code({ ...o, gain: g.gain });
    else C.plain({ ...o, gain: g.gain }, 0);
  }
  return o;
};

function evEdits(evEdit, acts, r, C, E) {
  const evOf = (ev) => {
    const k = ev.act + '|' + ev.part;
    let e = evEdit.get(k);
    if (!e) {
      const src = acts.find((a) => a.id === ev.act).parts.find((p) => p.name === ev.part);
      evEdit.set(k, (e = { act: ev.act, part: ev.part, src, items: [] }));
    }
    return e;
  };
  const used = new Set(r.jobs.flatMap((j) => j.from));
  for (const p of r.gone)
    if (p.ev && !used.has(p))
      evOf(p.ev).items.push({ slot: r.slot, name: p.id, o: { drop: true }, drop: p.ev.T, add: [] });
  for (const j of r.jobs) {
    if (!j.ev) continue;
    const it = { slot: j.slot, name: j.name, o: j.o, drop: j.from.flatMap((p) => p.ev.T), add: [] };
    const g = E && HOOKS.event ? liveGroup(E, j, tuned(E.options?.tune || {})) : null;
    if (j.ahead) it.ahead = j.ahead;
    if (g)
      g.keep.forEach((k, i) => {
        for (const p of j.levels[k].parts) it.add.push({ ...(p.made || evMesh(p, j, C)), tag: tagOf(g, i) });
      });
    else for (const p of j.levels[j.level].parts) it.add.push(p.made || evMesh(p, j, C));
    evOf(j.ev).items.push(it);
  }
}
export { evMesh };

function maker(j, st, { C, coded, tune, serial, legacy, from }) {
  const encodeLeaf = encoder(C, coded);
  return (p, lv) => {
    let g = p.mat === 'leaf' && !p.material ? encodeLeaf(p.geometry) : bare(p.geometry);
    if (j.o.rawWind || p.rawWind) {
      g = { ...g, wind: g.wind.slice() };
      survey([{ mat: p.mat === 'bark' ? 'bark' : 'leaf', geometry: g }]);
    }
    const gs = p.mat === 'leaf' && !p.material ? narrow(g, st) : [g];
    return gs.map((q) => {
      const { geometry, rawWind, ...rest } = p;
      const own = p.air || j.o.air,
        air = own || (legacy && from ? { from } : undefined);
      return {
        ...rest,
        name: `b8-${j.slot}-${serial.n++}`,
        mat: p.mat,
        gen: p.mat === 'bark' ? 'canopy' : p.mat === 'leaf' ? 'understory' : 'extra',
        geometry: q,
        doubleSided: p.doubleSided ?? p.mat !== 'bark',
        ...(p.mat === 'leaf' && !p.material && coded ? { occlCoded: 1 } : {}),
        settle: 'fixed',
        botTag: 1,
        lod: p.lod ?? j.o.lod ?? (tune.b8_enginelod ? true : false),
        ...(air ? { air } : {}),
        b8: { slot: j.slot, id: j.name, level: lv },
      };
    });
  };
}

function sprayRecs(L) {
  const out = [];
  for (const rec of new Set(L.map((s) => s.rec))) {
    const K = L.filter((s) => s.rec === rec)
      .map((s) => s.k)
      .sort((a, b) => a - b);
    let nl = 0;
    for (const k of K) nl += rec.sprays[k * 16 + 9];
    const a = new Float32Array(nl * 16),
      B = new Float32Array(K.length * 16),
      map = new Map(K.map((k, i) => [k, i]));
    let w = 0;
    K.forEach((k, i) => {
      const b = k * 16,
        f = rec.sprays[b + 8],
        m = rec.sprays[b + 9],
        par = rec.sprays[b + 10];
      B.set(rec.sprays.subarray(b, b + 16), i * 16);
      B[i * 16 + 8] = w;
      B[i * 16 + 10] = map.has(par) ? map.get(par) : -1;
      a.set(rec.leaves.subarray(f * 16, (f + m) * 16), w * 16);
      w += m;
    });
    out.push({ leaves: a, sprays: B, pals: rec.pals });
  }
  return out;
}
function openHook(K) {
  const E = K.engine,
    tune = tuned(E.options?.tune || {}),
    { C, coded } = codecOf(E),
    index = new Map();
  for (const m of MANIFEST) {
    const e = lookup(K, m);
    if (!e) continue;
    index.set(m.id, {
      meta: m,
      load: () => {
        const G = K.geometry(e),
          src = K.source(e),
          L = [];
        for (const c of src?.pieces || [])
          if (c.rec)
            for (const k of c.ks) if (c.rec.sprays[k * 16 + 9] > 0 && !c.rec.hidden?.[k]) L.push({ rec: c.rec, k });
        const p = plantOf(
          m,
          G.filter((q) => !q.j8sprays).map(({ j8from, j8inst, ...q }) => q),
          sprayRecs(L),
          C,
        );
        Object.defineProperty(p, '_e', { value: e });
        return p;
      },
    });
  }
  const acts = addActs(E, C, index),
    tests = new Map(),
    env = envOf(K.parts());
  const B = {
    index,
    C,
    tune,
    engine: E,
    H: K,
    bindsWind: true,
    ground: (x, z) => K.ground(x, z),
    blocked(x, y, z, L) {
      const k = L.map((p) => p.id).join();
      let f = tests.get(k);
      if (!f) {
        const rep = L.map((p) => p._e);
        tests.set(k, (f = (a, b, c) => K.blocked(a, b, c, rep)));
      }
      return f(x, y, z);
    },
    env: () => env,
  };
  return { S: shared(B), C, coded, tune, acts, evEdit: new Map(), serial: { n: 0 } };
}

const skinOfSlot = (slot, tune) => (slot === 'fig' ? figSkin(knobOf(tuned(tune || {}), slot)) : null);
export async function runHook(K, slot) {
  const E = K.engine;
  if (!E || E.genOpts?.draft || !SLOTS[slot]) return;
  const X = (E.b8x ||= openHook(K));
  const r =
    (await takeSlot(
      E,
      slot,
      X.S,
      X.acts,
      () => tabOf(E),
      X.tune,
      () => skinOfSlot(slot, X.tune),
    )) || (await runSlot(X.S, slot, SLOTS[slot]));
  const st = Object.assign(K.stats, r.st);
  const used = new Set(r.jobs.flatMap((j) => j.from));
  for (const p of r.gone) if (!p.ev && !used.has(p)) K.hide(p._e, { keepWood: !!p._e.wood, drop: true });
  for (const j of r.jobs) {
    if (j.ev) continue;
    const targets = j.from.map((p) => p._e),
      keepWood = targets.some((e) => e.wood),
      from = j.src ? [{ mat: 'leaf', geometry: bare(j.src) }] : null;
    const make = maker(j, st, { ...X, legacy: false, from });
    let from8 = targets;
    if (targets.length && !X.tune.b8_exactbind) {
      const s8 = K.source(targets, { keepWood });
      if (s8?.pieces && 'find' in s8) {
        s8.find ||= bindMap(s8.geometry.position);
        from8 = s8;
      }
    }
    const put = (parts, o = {}) => {
      const opt = {
        name: j.name,
        cut: false,
        dlod: false,
        ...(j.o.cast ? { cast: true } : {}),
        ...(j.o.rawWind ? { wind: 'surveyed' } : {}),
        ...o,
      };
      return targets.length
        ? K.add(parts, { from: from8, src: { keepWood }, ...opt })
        : K.add(parts, { wind: 'surveyed', ...opt });
    };
    if (targets.length) K.hide(targets, { keepWood, drop: !!j.o.drop });
    await deliver(j, make, { E, ctx: K.ctx, tune: X.tune, from, K, put, st });
  }
  evEdits(X.evEdit, X.acts, r, X.C, E);
  E.b8ev = [...X.evEdit.values()];
  for (const j of r.jobs) {
    j.levels = null;
    j.src = null;
    j.from = null;
  }
  if (
    Object.keys(SLOTS)
      .filter((n) => !off(X.tune['j8_botanist_' + n] ?? (SLOTS[n].off ? 0 : 1)))
      .pop() === slot
  ) {
    E.b8x = null;
    dropSlots(E);
  }
}
export async function eventHook(E, slot) {
  const L = E.engine?.b8ev;
  if (L?.length) {
    applyEvents(E, L, slot);
    for (const e of L) e.items = e.items.filter((i) => i.slot !== slot);
    if (L.every((e) => !e.items.length)) E.b8ev = null;
  }
  if (E.engine) {
    E.engine.b8x = null;
    dropSlots(E.engine);
  }
  arm(E.engine);
}

function arm(E) {
  const r = E?.renderer;
  if (!E?.b8live || !r?.frameHooks || E.b8live.armed) return;
  E.b8live.armed = true;
  const vs = r.visibleSet;
  let on = false;
  r.visibleSet = function (planes) {
    if (!on && this._gsMain) {
      on = true;
      try {
        start(E);
        if (E.b8live.cam) r.b8lod?.step(E.b8live.cam, E.b8live.t);
      } catch (e) {
        console.warn('botanist8 live selection skipped: ' + (e?.stack || e));
      }
    }
    return vs.call(this, planes);
  };
  r.frameHooks.push((c, t) => {
    if (!on) {
      E.b8live.cam = c;
      E.b8live.t = t;
    }
  });
}

export async function run(parts, ctx) {
  const E = ctx.engine,
    tune = E?.options?.tune || {};
  if (!E || off(tune.j8) || off(tune.j8_botanist) || E.genOpts?.draft) return parts;
  const list = Object.entries(SLOTS).filter(([n, s]) => !off(tune['j8_botanist_' + n] ?? (s.off ? 0 : 1)));
  if (!list.length) return parts;
  const t0 = performance.now(),
    R = (E.j8 ||= {});
  const { C, coded } = codecOf(E);
  const A = await openAfter(parts, ctx);
  await A.guards();
  const u = [];
  u.parts = [];
  u.recs = [];
  const H = A.make(
    { name: 'botanist8' },
    { removed: 0, removedTris: 0, added: 0, addedTris: 0, cut: { well: 0, sight: 0, event: 0 }, refused: 0, why: [] },
    u,
  );
  const index = new Map();
  for (const m of MANIFEST) {
    const e = lookup(H, m);
    if (!e) continue;
    const q = A.byId.get(e.id);
    index.set(m.id, {
      meta: m,
      load: () => {
        const p = plantOf(m, H.geometry(e), spraysOf(q), C);
        Object.defineProperty(p, '_q', { value: q });
        return p;
      },
    });
  }
  const acts = addActs(E, C, index);
  const tests = new Map();
  const B = {
    index,
    C,
    tune,
    engine: E,
    H,
    ground: (x, z) => H.ground(x, z),
    blocked(x, y, z, L) {
      const k = L.map((p) => p.id).join();
      let f = tests.get(k);
      if (!f)
        tests.set(
          k,
          (f = A.tester(
            null,
            L.map((p) => p._q),
          )),
        );
      return f(x, y, z);
    },
    env: () => envOf(parts),
  };
  const S = shared(B),
    done = [];
  for (const [n, s] of list) {
    try {
      const r = await runSlot(S, n, s);
      done.push(r);
      R['botanist_' + n] = { removed: r.st.was, added: r.st.drawn, ...r.st };
    } catch (e) {
      R['botanist_' + n] = { removed: 0, added: 0, error: String(e?.stack || e).slice(0, 800) };
      console.warn(`botanist8 ${n} skipped: ` + (e?.stack || e));
      if (tune.hstrict) throw e;
    }
  }
  const evEdit = new Map(),
    serial = { n: 0 };
  for (const r of done) {
    for (const p of r.gone)
      if (!p.ev) {
        p._q.dead = true;
        if (p._q.e.wood) p._q.keepWood = true;
      }
    evEdits(evEdit, acts, r, C);
    for (const j of r.jobs) {
      if (j.ev) continue;
      const st = R['botanist_' + j.slot],
        from = j.src ? [{ mat: 'leaf', geometry: bare(j.src) }] : null;
      const make = maker(j, st, { C, coded, tune, serial, legacy: true, from });
      A.fresh.push(...(await deliver(j, make, { E, ctx, tune, from, st })));
    }
  }
  if (HOOKS.event) E.b8ev = [...evEdit.values()];
  else
    for (const e of evEdit.values()) {
      const act = E.acts.find((a) => a.id === e.act);
      act.parts = act.parts.map((p) => {
        if (p.name !== e.part) return p;
        const g = p.geometry,
          I = g.index,
          drop = new Uint8Array(I.length / 3);
        for (const it of e.items) for (const t of it.drop) drop[t / 3] = 1;
        const keep = [];
        for (let t = 0; t < I.length; t += 3) if (!drop[t / 3]) keep.push(t);
        const L = [];
        if (keep.length) {
          const k = extract({ ...bare(g), bind: p.bind, ...(p.skin ? { skin: p.skin } : {}) }, keep);
          L.push(k);
        }
        for (const it of e.items)
          for (const { geometry: a } of it.add) {
            const n = a.position.length / 3;
            L.push({
              ...a,
              wind: new Float32Array(n * 4),
              ...(p.skin ? { skin: new Float32Array(n * 2).fill(-1) } : {}),
            });
          }
        const m = L.length ? concat(L) : { ...g, index: new Uint32Array(3), bind: p.bind, skin: p.skin };
        const { bind, skin, ...geo } = m;
        return { ...p, geometry: geo, bind, ...(p.skin ? { skin } : {}) };
      });
    }
  let out = A.commit();
  if (out !== parts) {
    const was = new Set(parts),
      byName = new Map();
    for (const p of parts) byName.set(p.name, byName.has(p.name) ? null : p);
    out = out.map((p) => {
      if (was.has(p) || p.botTag || p.atNew || p.bkWas || p.atWas) return p;
      const w = byName.get(p.name);
      return w && (w.geometry?.position === p.geometry?.position || w.geometry === p.geometry)
        ? { ...p, bkWas: w.bkWas || w }
        : p;
    });
  }
  R.botanist_ms = Math.round(performance.now() - t0);
  E.loadLog?.push('botanist8: ' + JSON.stringify(R).slice(0, 4000));
  return out;
}

export async function around(last, parts, ctx) {
  const E = ctx.engine,
    go = async (ps, c) => {
      try {
        return (await run(ps, c)) || ps;
      } catch (e) {
        if (E.options?.tune?.hstrict) throw e;
        console.warn('botanist8 skipped: ' + (e.stack || e));
        E.loadLog?.push('botanist8 skipped: ' + e);
        (E.j8 ||= {}).botanist_error = String(e?.stack || e).slice(0, 800);
        return ps;
      }
    };
  const air = E.draftLast;
  let ran = false;
  if (air)
    E.draftLast = async (ps, c) => {
      ran = true;
      return air(await go(ps, c), c);
    };
  try {
    parts = await last(parts, ctx);
  } finally {
    if (air) E.draftLast = air;
  }
  return ran ? parts : go(parts, { ...ctx, garden: E.hrGarden });
}
