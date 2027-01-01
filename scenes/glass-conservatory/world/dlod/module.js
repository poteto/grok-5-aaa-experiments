import { J8 } from '../j8/list.js';
import { entries, report, keyOf } from '../j8/registry.js';
import { cameraAt, DURATION } from '../camera.js';
import { encode, classOf, wrap } from '../focus/foliage/skin/occl-shade.js';
import { createSystem, jobsFor } from '../../engine/lod/index.js';
import { CACHE } from './cache.js';
import * as shots from './shots.js';
import { follow } from './follow.js';
const { SHOT_PX, CONFIG, FOLLOW } = shots;
import { outside, ownLevels } from './outside.js';
import { rigOf } from '../../engine/lod/deform-rig.js';
import * as api from './index.js';
import perf from '../perf/module.js';

const MIN_TRIS = 1500;
const SIDE = ['ao', 'sun', 'rough'];
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const tuneOf = (e) => e?.options?.tune || {};
const zero = (v) => v != null && v !== '' && +v === 0;
const off = (e) => zero(tuneOf(e).dlod) || zero(tuneOf(e).j8);
const teamOff = (e, rec) => {
  const t = tuneOf(e);
  return zero(t['dlod_' + rec.team]) || zero(t[`dlod_${rec.team}_${rec.part}`]);
};
const state = (e) => (e.dlod ||= { parts: new Map(), perch: new Map(), event: new Map(), skel: new Map() });

function optsFor(e, ...own) {
  let o = e.dlod === false ? null : { ...(e.dlod || {}) },
    asked = !!e.dlod;
  for (const x of own) {
    if (x === undefined) continue;
    if (x === false) o = null;
    else {
      o = { ...(o || {}), ...(x === true ? {} : x) };
      asked = true;
    }
  }
  return o && { ...o, asked };
}
const sideOf = (g) => {
  const s = {};
  let any = false;
  for (const k of SIDE)
    if (g?.[k]) {
      s[k] = g[k];
      any = true;
    }
  return any ? s : null;
};

function wrapRun(e, run) {
  return async function (K) {
    const E = K.engine || K.ctx?.engine;
    if (!E || off(E) || !K.add) return run.call(this, K);
    const st = state(E);
    const track = (src, o) => {
      const ins = [];
      const one = (p0) => {
        const p = p0?.position && !p0.geometry ? { geometry: p0 } : p0;
        if (!p?.geometry?.position) return p0;
        const rec = {
          team: e.team,
          part: e.part,
          opt: optsFor(e, p.dlod, o.dlod),
          side: sideOf(p.geometry),
          nv: p.geometry.position.length / 3,
          partial: !!(o.where || o.in),
          placed: !!(o.at || o.yaw || o.scale),
        };
        ins.push(rec);
        const q = { ...p, dlod: rec };
        if (p.geometry.src || p.geometry.edge) {
          q.geometry = { ...p.geometry };
          delete q.geometry.src;
          delete q.geometry.edge;
        }
        return q;
      };
      const out = Array.isArray(src)
        ? src.map(one)
        : src?.parts
          ? { ...src, parts: [].concat(src.parts).map(one) }
          : one(src);
      return {
        out,
        done: (res) => {
          for (const q of list(res?.parts)) {
            if (!q?.name) continue;
            const n = q.geometry.position.length / 3;
            st.parts.set(
              q.name,
              q.dlod?.nv != null
                ? q.dlod
                : ins.find((r) => r.nv === n) ||
                    (ins.length === 1
                      ? ins[0]
                      : { team: e.team, part: e.part, opt: optsFor(e, o.dlod), partial: !!(o.where || o.in) }),
            );
          }
          return res;
        },
      };
    };
    const W = { ...K };
    W.add = async (src, o = {}) => {
      const T = track(src, o);
      return T.done(await K.add(T.out, o));
    };
    if (K.replace)
      W.replace = async (x, src, o = {}) => {
        let T = null;
        const res = await K.replace(
          x,
          (a, b) =>
            (async () => {
              const made = typeof src === 'function' ? await src(a, b) : src;
              if (!made) return made;
              T = track(made, o);
              return T.out;
            })(),
          o,
        );
        return T ? T.done(res) : res;
      };
    return run.call(this, W);
  };
}
function wrapPerch(e, perch) {
  return async function (P) {
    const r = await perch.call(this, P),
      E = P.engine;
    if (!r || !E || off(E)) return r;
    const st = state(E);
    st.perch.clear();
    list(r.meshes || [r])
      .filter((m) => m?.geometry?.index?.length)
      .forEach((m, i) => {
        const opt = optsFor(e, r.meshes ? r.dlod : undefined, m.dlod);
        if (!opt) return;
        const name = 'crt-' + (m.name || `${P.plant.name}-${keyOf(e)}-${i}`);
        st.perch.set(name, {
          team: e.team,
          part: e.part,
          opt: { hero: true, ...opt },
          side: sideOf(m.geometry),
          nv: m.geometry.position.length / 3,
        });
      });
    return r;
  };
}
function wrapEvent(e, event) {
  return async function (X) {
    const E = X.engine;
    if (!E || off(E)) return event.call(this, X);
    const st = state(E);
    const note = (mesh, o = {}) => {
      for (const m of list(mesh)) {
        if (!m) continue;
        const from = o.from ?? m.from ?? o.piece?.group,
          g = typeof from === 'string' ? X.get(from) : from;
        if (!g) continue;
        const key = `phys-${g.act}-${g.kind === 'still' ? 'still' : g.kind === 'free' ? 'free' : 'rooted'}-${m.mat || g.mat}-j8-${keyOf(e)}-${o.name || m.name || g.role}`;
        const raw = m.geometry || m,
          rec = st.event.get(key);
        if (rec) {
          rec.nv += raw.position.length / 3;
          rec.sides.push([raw.position.length / 3, sideOf(raw)]);
          continue;
        }
        st.event.set(key, {
          team: e.team,
          part: e.part,
          opt: optsFor(e, m.dlod, o.dlod),
          sides: [[raw.position.length / 3, sideOf(raw)]],
          nv: raw.position.length / 3,
        });
      }
    };
    const W = {
      ...X,
      add: (mesh, o) => {
        const r = X.add(mesh, o);
        note(mesh, o);
        return r;
      },
      replace: (x, mesh, o = {}) => {
        const r = X.replace(x, mesh, o),
          g = X.get(x);
        note(mesh, { ...o, from: o.from || g, piece: o.piece ?? o.pieces });
        return r;
      },
    };
    return event.call(this, W);
  };
}
for (const e of J8) {
  if (!e || e.dlodWrapped) continue;
  e.dlodWrapped = true;
  if (e.run) e.run = wrapRun(e, e.run);
  if (e.perch) e.perch = wrapPerch(e, e.perch);
  if (e.event) e.event = wrapEvent(e, e.event);
}

const own = (rec, p) => ownLevels(J8.find((e) => e && e.team === rec.team && e.part === rec.part) || rec, p);
const wanted = (rec, g, inst, p, e) =>
  rec?.opt &&
  g?.position &&
  !teamOff(e, rec) &&
  (rec.opt.asked || ((g.index.length / 3) * Math.max(1, inst ? inst.length / 16 : 1) >= MIN_TRIS && !own(rec, p)));

const carried = (r, d) => ({
  team: r.team,
  part: r.part,
  nv: r.nv,
  partial: !!r.partial,
  placed: !!r.placed,
  plant: r.plant,
  hook: r.hook,
  side: sideOf(r.side),
  opt: r.opt && {
    ...(r.hook === 'perch' ? { hero: true } : {}),
    ...(d?.opt || {}),
    ...r.opt,
    asked: !!(r.asked || d?.opt?.asked),
  },
});

async function air(E) {
  if (!E.draftLast) return null;
  try {
    return await import(new URL('../draft/bind.js', import.meta.url).href);
  } catch {
    return null;
  }
}

export async function beforeCull(parts, ctx) {
  const E = ctx?.engine;
  if (!E || off(E)) return parts;
  const st = state(E);
  if (!st.declared) {
    st.declared = true;
    for (const e of entries(tuneOf(E)))
      if (e.skeletons) {
        const B = await air(E);
        if (!B?.declare) break;
        try {
          for (const s of list(await (typeof e.skeletons === 'function' ? e.skeletons() : e.skeletons)))
            B.declare(s.skeleton || s, s.skeleton ? s : {});
        } catch (err) {
          console.warn(`dlod ${e.team}/${e.part} skeletons: ` + err);
        }
      }
  }
  for (const p of parts) {
    if (!p?.geometry?.index) continue;
    let rec = (p.j8 && st.parts.get(p.name)) || (p.dlod?.nv != null ? p.dlod : null);
    if (p.j8dlod) rec = carried(p.j8dlod, rec);
    if (p.j8proxy) continue;
    if (!rec && p.j8) {
      const e = J8.find((x) => keyOf(x) === p.j8);
      if (e) rec = { team: e.team, part: e.part, opt: optsFor(e, p.dlod) };
    }
    if (!rec && p.dlod) rec = { team: p.dlod.team || 'other', part: p.dlod.part || '', opt: optsFor({}, p.dlod) };
    if (!rec) continue;
    if (!wanted(rec, p.geometry, p.instances, p, E)) {
      delete p.dlod;
      continue;
    }
    p.dlod = rec;
    delete p.perf;
  }
  return parts;
}
export function markObject(p, o, E) {
  if (o && p.j8dlod && !off(E)) {
    const rec = carried(p.j8dlod, p.dlod?.nv != null ? p.dlod : null);
    if (wanted(rec, p.geometry, p.instances, p, E)) p = { ...p, dlod: rec };
    else {
      if (o.dlod?.nv != null) delete o.dlod;
      return o;
    }
  }
  if (o && p.dlod?.opt) {
    o.dlodRec = p.dlod;
    o.dlodCoded = !!p.occlCoded;
    o.dlodPlant = !!p.air || p.gen === 'understory' || p.gen === 'canopy';
  }
  return o;
}

function withSide(g, rec) {
  const n = g.position.length / 3;
  if (rec.side && rec.nv === n) return { ...g, ...rec.side };
  if (rec.sides && rec.nv === n && rec.sides.some((s) => s[1])) {
    const out = { ...g };
    for (const k of SIDE)
      if (rec.sides.some((s) => s[1]?.[k])) {
        const A = (out[k] = new Float32Array(n).fill(k === 'rough' ? 0 : 1));
        let o = 0;
        for (const [m, s] of rec.sides) {
          if (s?.[k]) A.set(s[k], o);
          o += m;
        }
      }
    return out;
  }
  return g;
}
function codedSet(E) {
  const r = E.occl?.resp?.get('leaf');
  return new Set(r?.made ? r.made.values() : []);
}
function coder(E) {
  const resp = E.occl?.resp?.get('leaf');
  if (!resp?.wrap) return null;
  const enc = (resp.hrEnc ||= resp.R.cls.map((c) =>
    Float32Array.from({ length: 1025 }, (_, i) => encode(c.toU(c.log(i / 1024)))),
  ));
  return (g, m) => {
    if (!g.color) return null;
    const C = g.color.slice();
    for (let i = 0, n = C.length >> 2; i < n; i++)
      C[i * 4 + 3] = enc[classOf(g.extra, i)][(Math.min(1, Math.max(0, C[i * 4 + 3])) * 1024 + 0.5) | 0];
    resp.made ||= new Map();
    let w = resp.made.get(m);
    if (!w) resp.made.set(m, (w = wrap(m, resp.R, E.occl.shade)));
    return { geometry: { ...g, color: C }, material: w };
  };
}

async function start(E, r) {
  const t0 = performance.now(),
    t = tuneOf(E),
    st = state(E);
  const extra = entries(t)
    .filter((e) => e.dense)
    .map((e) => ({ team: e.team, part: e.part, run: e.dense, e }));
  const jobs = jobsFor(E, extra);
  const found = [];
  for (const o of r.objects) {
    if (o.j8proxy || o.dlod === false) continue;
    let rec = o.dlodRec || st.perch.get(o.name);
    if (!rec && o.j8) rec = st.event.get(o.name);
    if (o.j8dlod && !o.dlodRec) rec = carried(o.j8dlod, rec);
    if (rec && wanted(rec, o.geometry, o.skin ? null : o.instData, o, E)) found.push([o, rec]);
  }
  E.dlodReport = () =>
    r.lod?.report
      ? r.lod.report()
      : {
          source: 0,
          drawn: 0,
          assets: [],
          shots: [],
          errors: [],
          outside: [...(E.dlodOutside || []), ...(r.dlodOutside || []), ...outside(E, r)].map((x) => {
            let n = 0;
            try {
              n = +(typeof x.drawn === 'function' ? x.drawn() : x.drawn) || 0;
            } catch {}
            return {
              name: x.name,
              team: x.team || '',
              source: x.source || 0,
              drawn: n,
              draw: x.draw || 'own selector',
            };
          }),
        };
  if (!jobs.length && !found.length) return;
  const coded = codedSet(E);
  if (jobs.length && !E.dlodAir) {
    const B = await air(E);
    if (B?.binder)
      E.dlodAir = {
        bind(g, o) {
          const { from, skeleton, instanced, ...rest } = o;
          const src = skeleton || from;
          return B.binder(src).bind(
            g,
            Object.fromEntries(Object.entries({ ...rest, instanced }).filter(([, v]) => v !== undefined)),
          );
        },
      };
  }
  const S = createSystem(E, r, {
    cameraAt,
    duration: DURATION,
    views: api
      .views()
      .filter((v) => v.set !== 'film')
      .map((v) => ({ eye: v.eye, at: v.eye.map((x, i) => x + v.fwd[i]), fov: v.fovY, shot: v.shot, t: v.t })),
    cache: CACHE,
    base: new URL('../../assets/dlod/', import.meta.url).href,
    codeAo: coder(E),
    isCoded: (m) => coded.has(m),
    later: true,
    freeStops: Object.values(api.closePaths())
      .filter((p) => p.fStop)
      .map((p) => ({ f: p.fStop, t0: p.t - 0.05, t1: p.t + (p.dur || 3) * (p.rate || 0) + 0.05 })),
    outside: () => outside(E, r),
    config: { ...CONFIG, shotPx: SHOT_PX },
    rigOf: (eng, o, g) => {
      if (g.position === o.geometry.position && g.index === o.geometry.index) return rigOf(eng, o);
      const keep = o.geometry;
      o.geometry = g;
      try {
        return rigOf(eng, o);
      } finally {
        o.geometry = keep;
      }
    },
    atOf: (o, sp) => (/^creature/.test(o.name || '') && E.crt ? [...E.crt.position(r.time || 0), 0.08] : null),
  });
  for (const [o, rec] of found) {
    const { asked, team, part, ...opt } = rec.opt;
    const d = {};
    if (o.dlodCoded) d.coded = true;
    if (o.j8new) {
      if ((o.dlodPlant || rec.plant) && !/bark/.test(o.material.name || '')) d.kind = 'foliage';
      if (rec.partial && !o.dlodPlant) d.lockBorder = true;
    }
    S.add({ ...d, ...opt, adopt: o, geometry: withSide(o.geometry, rec) }, rec);
  }
  for (const j of jobs) {
    const a = performance.now(),
      n0 = S.assets.length;
    try {
      await j.run(S.context(j));
    } catch (err) {
      S.errors.push(`${j.team}/${j.part}: ${err?.message || err}`);
      console.warn(`dlod ${j.team}/${j.part} skipped: ` + (err?.stack || err));
      if (j.e) report(E, j.e).error = String(err?.message || err);
      if (t.hstrict) throw err;
    }
    if (j.e) {
      const R = report(E, j.e);
      R.dense = { assets: S.assets.length - n0, ms: Math.round(performance.now() - a) };
    }
  }
  await S.finish();
  st.parts.clear();
  st.perch.clear();
  st.event.clear();
  for (const [o] of found) {
    o.dlodRec = null;
    const q = o.j8dlod;
    if (o.dlod && q?.opt && !Object.isFrozen(q)) {
      const { levels, poses, shadow, pin, pieces, ...rest } = q.opt;
      q.opt = rest;
      q.side = null;
    }
  }
  S.stats.loadMs = Math.round(performance.now() - t0);
}

if (!perf.dlodWrapped) {
  perf.dlodWrapped = true;
  const finish = perf.finish;
  perf.finish = async function (parts, ctx) {
    return beforeCull(await finish.call(this, parts, ctx), ctx);
  };
}

export default {
  object: markObject,
  async afterLoad(engine, r) {
    r.lod?.solve?.();
    await r.lod?.fast?.();
    if (!off(engine))
      try {
        follow(engine, r, cameraAt, FOLLOW);
      } catch (err) {
        console.warn('dlod follow: ' + err);
      }
  },
  build({ engine, renderer }) {
    if (off(engine)) return null;
    return {
      objects: [],
      finalizeOrder: 120,
      noMaterialDraw: true,
      async finalize() {
        try {
          await start(engine, renderer);
        } catch (err) {
          if (tuneOf(engine).hstrict) throw err;
          console.warn('dlod skipped: ' + (err?.stack || err));
          engine.loadLog?.push('dlod skipped: ' + err);
        }
      },
    };
  },
};
