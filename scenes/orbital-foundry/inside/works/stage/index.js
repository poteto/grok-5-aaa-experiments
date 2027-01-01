import './defaults.js';
import * as A from '../../lib/api.js';
import { frameOf } from '../../lib/adopt.js';
import { wideView } from '../../models/yard-stage.js';
import { addShotFx } from '../../fx/adopted-fx.js';
import { PARTS } from './parts.js';
import { STAGE } from './look.js';
import * as LAYOUT from './layout.js';
import * as DF from './deform.js';
import { adoptWorks } from '../../lib/chars.js';
import { track } from './track.js';
import { PINNED, PINNED_CREW } from './pinned.js';

const pinned = (id, V, extra) =>
  !!PINNED[id] && !extra && !cfg().stage && !cfg().crew?.energy && !cfg().crew?.studio && V.rig === STAGE[id].rig;
const rigOf = (id, V, T, ctx, extra) => (pinned(id, V, extra) ? structuredClone(PINNED[id]) : V.rig(T, V, ctx));
export const SHOTS = { wide: 4, work: 5, work2: 5, ...(LAYOUT.L?.shots || {}) };
export const DUR = 5;
export const ORDER = ['hull', 'bay', 'crew'];
const D2R = Math.PI / 180;
const FXK = ['melts', 'welds', 'plumes', 'bursts', 'fields'];
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const merge = (a, b) => {
  if (!obj(a) || !obj(b)) return b === undefined ? a : b;
  const o = { ...a };
  for (const k in b) o[k] = merge(a[k], b[k]);
  return o;
};
const cfg = () => globalThis.__cfg || {};
const SRC = ['sources', 'welds', 'beams', 'zones', 'lights', 'emitters'];
/*                                                                                                             */
function addKit(K, add, F) {
  if (add == null || add === true) return K;
  if (add === false) return false;
  if (Array.isArray(add)) add = { sources: add };
  if (!obj(add) || K === false) return K;
  const { frame, space, ...rest } = add,
    fr = frame?.matrix || frame;
  const own = fr?.length === 16 ? Array.from(A.m4mul(F.matrix, Float32Array.from(fr))) : null;
  const tag = (x) => (obj(x) && own && !x.frame ? { ...x, frame: own } : x);
  const out = { ...K };
  for (const k in rest) {
    const v = rest[k];
    if (SRC.includes(k)) out[k] = [...list(out[k]), ...list(v).filter(Boolean).map(tag)];
    else if (k === 'hotlight' && obj(v)) {
      const { sources, ...h } = v;
      if (sources) out.sources = [...list(out.sources), ...list(sources).filter(Boolean).map(tag)];
      out[k] = merge(typeof out[k] === 'number' ? { strength: out[k] } : (out[k] ?? {}), h);
    } else if (k === 'hotlight' && typeof v === 'number' && obj(out[k])) out[k] = { ...out[k], strength: v };
    else out[k] = merge(out[k], v);
  }
  return out;
}
const settings = () => merge(STAGE, cfg().stage || {});
/*                                        */
export function makeFrame(place = STAGE.place) {
  const F = frameOf({ position: place.origin, quat: place.quat || A.QI });
  return {
    ...F,
    origin: [...F.position],
    quat: (q) => F.turn(q || A.QI),
    rotation: F.quat,
    matrix: Float32Array.from(F.matrix),
    toWorld: (m) => A.m4mul(F.matrix, m),
  };
}
const lightOut = (F, l, id) => {
  const o = {
    kind: 'lamp',
    range: 20,
    radius: 0.5,
    ...l,
    id: l.id ?? id,
    position: F.point(l.position || l.pos || l.at || [0, 0, 0]),
  };
  delete o.pos;
  delete o.at;
  if (l.target && !l.direction) {
    o.direction = A.norm(A.sub(F.point(l.target), o.position));
    o.cone ??= 0.6;
  }
  delete o.target;
  delete o.day;
  if (l.end) o.end = F.point(l.end);
  if (l.direction) o.direction = F.dir(l.direction);
  if (l.intensity != null) {
    o.color = Array.from(l.color || [1, 1, 1], (v) => v * l.intensity);
    delete o.intensity;
  }
  return o;
};
const names = (x) =>
  list(x)
    .flatMap((s) => String(s).split(/[+,]/))
    .filter(Boolean);
async function loadPart(name, ctx) {
  if (names(cfg().skip).includes(name)) return null;
  const load = PARTS[name];
  if (load) {
    try {
      const mod = await load(),
        build = mod.build || mod.default?.build || mod.default;
      if (mod.STANDIN && (cfg().placeholders === false || STAGE.standins === false)) return null;
      const r = await build(ctx);
      if (r) return { ...r, name, real: !mod.STANDIN };
      return null;
    } catch (e) {
      console.error(`works: part ${name} failed in ${ctx.shot}: ${e?.stack || e}`);
      if (cfg().strict) throw e;
    }
  }
  return null;
}
/*                                                                    */
function usable(p) {
  const any =
    list(p.deformers).length ||
    Object.keys(p.models || {}).length ||
    list(p.statics).length ||
    list(p.movers).length ||
    obj(p.movers) ||
    p.raw ||
    p.createMovers ||
    p.contacts ||
    p.characters ||
    list(p.instances).length;
  if (!any) return false;
  if (p.update) {
    const nop = () => {},
      probe = new Proxy({}, { get: () => nop });
    try {
      for (const t of [0, 2, 4]) p.update(t, probe);
    } catch (e) {
      console.error(`works: ${p.name}.update failed: ${e?.stack || e}`);
      return false;
    }
  }
  return true;
}
const boundsOf = (m, M) => {
  const b = m?.bounds || { min: [-1, -1, -1], max: [1, 1, 1] },
    lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < 8; i++) {
    const p = A.m4p(M, [b[i & 1 ? 'max' : 'min'][0], b[i & 2 ? 'max' : 'min'][1], b[i & 4 ? 'max' : 'min'][2]]);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  }
  return { min: lo, max: hi };
};
/*                                                         */
function partKeys(cam, DUR = 5) {
  let K = list(cam.keys || (cam.position ? [cam] : []));
  if (K.length === 1)
    K = [
      { ...K[0], t: 0 },
      { ...K[0], t: DUR },
    ];
  const deg = (f) => (f < 3 ? f / D2R : f);
  return K.map((k, i) => ({
    u: A.clamp(k.t != null ? k.t / DUR : (k.u ?? i / (K.length - 1)), 0, 1),
    position: Array.from(k.position || k.pos || k.eye),
    target: Array.from(k.target || k.look || k.at),
    up: k.up || cam.up || [0, 1, 0],
    fovY: deg(k.fov ?? k.fovY ?? cam.fov ?? cam.fovY ?? 35),
  })).sort((a, b) => a.u - b.u);
}
const orbitDir = (az, el) => [
  Math.sin(az * D2R) * Math.cos(el * D2R),
  Math.sin(el * D2R),
  Math.cos(az * D2R) * Math.cos(el * D2R),
];
/*                                                                */
function basisOf(v) {
  const d = orbitDir(v.az, v.el);
  const r0 = A.norm(A.cross([0, 1, 0], d)),
    u0 = A.cross(d, r0),
    rl = (v.roll || 0) * D2R;
  return {
    d,
    r: A.add(A.mul(r0, Math.cos(rl)), A.mul(u0, -Math.sin(rl))),
    u: A.add(A.mul(u0, Math.cos(rl)), A.mul(r0, Math.sin(rl))),
  };
}
/*                                                                                                           */
function orbitKeys(m, n = 12) {
  if (m.from.position) {
    const a = m.from,
      b = { ...m.from, ...m.to },
      out = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        e = m.ease ? u + (A.smooth(0, 1, u) - u) * m.ease : u;
      out.push({
        u,
        position: A.mix(a.position, b.position, e),
        target: A.mix(a.target, b.target, e),
        up: A.norm(A.mix(a.up || [0, 1, 0], b.up || [0, 1, 0], e)),
        fovY: (a.fov ?? 45) + ((b.fov ?? 45) - (a.fov ?? 45)) * e,
      });
    }
    return out;
  }
  const fit = (v) => v;
  const a = fit(m.from),
    b = fit({ ...m.from, ...m.to }),
    out = [];
  if (m.zoom) b.dist *= m.zoom;
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      e = m.ease ? A.mix([u, 0, 0], [A.smooth(0, 1, u), 0, 0], m.ease)[0] : u,
      g = (k) => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * e;
    const at = A.mix(a.at, b.at, e),
      w = { ...a };
    for (const k of ['az', 'el', 'roll', 'around', 'along', 'tilt']) if (a[k] != null) w[k] = g(k);
    const B = basisOf(w),
      up = a.roll || a.tilt != null || b.roll ? B.u : [0, 1, 0];
    out.push({ u, target: at, position: A.add(at, A.mul(B.d, g('dist'))), up, fovY: g('fov') });
  }
  return out;
}
const keyAt = (K, u) => {
  let i = 0;
  while (i < K.length - 2 && K[i + 1].u < u) i++;
  const a = K[i],
    b = K[i + 1] || a,
    w = b.u > a.u ? A.clamp((u - a.u) / (b.u - a.u), 0, 1) : 0;
  return {
    position: A.mix(a.position, b.position, w),
    target: A.mix(a.target, b.target, w),
    up: A.norm(A.mix(a.up, b.up, w)),
    fovY: a.fovY + (b.fovY - a.fovY) * w,
  };
};
const sunVec = (s) =>
  s.length === 3
    ? A.norm(s)
    : [Math.sin(s[0] * D2R) * Math.cos(s[1] * D2R), Math.sin(s[1] * D2R), Math.cos(s[0] * D2R) * Math.cos(s[1] * D2R)];

const SEEN = new Map();
function msig(m) {
  if (!m?.mesh) return '';
  const P = m.mesh.positions,
    n = P.length;
  let h = 0;
  for (let i = 0, s = Math.max(1, Math.floor(n / 97)); i < n; i += s) h = (h * 31 + Math.round(P[i] * 1000)) % 1e9;
  return [
    n,
    m.mesh.indices.length,
    m.parts?.length,
    h,
    (m.parts || [])
      .slice(0, 40)
      .map((p) => p.finish + (p.tint || '') + (p.emit || ''))
      .join(),
  ].join(':');
}
const PREFIT = new Map();
/*                                                                                                                       */
function prefit(S, extra) {
  const key = JSON.stringify([cfg().stage || 0, extra || 0, cfg().crew || 0]);
  if (!PREFIT.has(key))
    PREFIT.set(
      key,
      (async () => {
        const out = { rig: {}, keys: {}, cams: {} };
        for (const id in SHOTS) {
          const V = S[id];
          if (!V) continue;
          const dur = extra?.[id]?.duration || V.duration || V.dur || SHOTS[id];
          const keep = { ...(cfg().stage?.[id] || {}), ...(extra?.[id] || {}) };
          let move = V.move;
          if (typeof V.rig === 'function' && !cfg().crew?.studio)
            try {
              const T = pinned(id, V, extra) ? true : await track(id, dur, null, true),
                R = T && rigOf(id, V, T, { id, dur, parts: [] }, extra);
              if (R) {
                out.rig[id] = R;
                if (R.move && !keep.move) {
                  move = R.move;
                  if (!extra && !cfg().stage) STAGE[id].move = R.move;
                }
              }
            } catch (e) {
              console.warn(`works: camera of ${id} not fitted ahead: ${e?.message || e}`);
            }
          if (!move) continue;
          try {
            const K = (move.keys ? partKeys(move, dur) : orbitKeys(move)).map((k) => ({
              t: k.u * dur,
              position: Array.from(k.position),
              target: Array.from(k.target),
              up: Array.from(k.up),
              fov: k.fovY,
            }));
            out.keys[id] = K;
            const { t, ...c } = K[0];
            out.cams[id] = c;
          } catch {}
        }
        return out;
      })(),
    );
  return PREFIT.get(key);
}
export function makeShot(id, as = id, extra) {
  const DUR = extra?.[id]?.duration || settings()[id]?.duration || settings()[id]?.dur || SHOTS[id] || 5;
  return {
    id: as,
    like: 'seat',
    share: [],
    arcs: false,
    whole: { off: 'all', cut: false, camera: 'own' },
    async prepare(host) {
      if (!SEEN.has('#') || SEEN.get('#') !== host.plan) {
        SEEN.clear();
        SEEN.set('#', host.plan);
      }
      const S0 = settings(),
        S = extra ? merge(S0, extra) : S0;
      let V = S[id];
      const F = makeFrame(S.place);
      if (extra?.[id]?.earth !== undefined) V.earth = extra[id].earth;
      if (extra?.[id]?.move?.from || extra?.[id]?.move?.keys) V.move = extra[id].move;
      const engine = { ...host, yard: F, shot: id };
      const parts = [];
      let farTrack = null;
      if (V.farEarth && V.earth?.dir && cfg().farEarth !== false) {
        globalThis.__farAhead = true;
        import('./far/earth.js').then((m) => m.fetchAhead()).catch(() => {});
      }
      if (V.farEarth && V.earth?.dir && cfg().farEarth !== false)
        addShotFx(as, 'stage-earth', async (d, c, s, i) =>
          (await import('./far/index.js')).farEarth(d, c, s, i, {
            dir: F.dir(V.earth.dir),
            L: LAYOUT.L,
            track: farTrack,
            fixed: pinned(id, V, extra) ? PINNED_CREW : null,
            set: V.farEarth,
          }),
        );
      const PRE = await prefit(S, extra);
      const camKeys = PRE.keys[id] || null,
        cam0 = camKeys ? camKeys[Math.floor(camKeys.length / 2)] : V.move?.from || V.move?.keys?.[0] || null;
      const load = async (name) => {
        const base = new URL(`../${name}/`, import.meta.url);
        const pc = V.partCfg?.[name],
          held = globalThis.__cfg;
        if (pc) globalThis.__cfg = { ...(held || {}), [name]: merge(pc, held?.[name] || {}) };
        const p = await loadPart(name, {
          shot: id,
          world: F,
          duration: DUR,
          engine,
          frame: F,
          layout: LAYOUT,
          L: LAYOUT.L,
          api: A,
          addShotFx: (k, f) => addShotFx(as, `${name}-${k}`, f),
          loadBin: (f) => A.loadBin(new URL(f, base)),
          sun: sunVec(V.sun || S.sun),
          deform: DF,
          start: startOf(id),
          cam: (typeof S.camFor === 'function' && S.camFor(name, id, cam0, PRE)) || cam0,
          camKeys,
          cams: PRE.cams,
          camPaths: PRE.keys,
          earth: V.earth?.dir || null,
        });
        if (pc) globalThis.__cfg = held;
        return p;
      };
      const skip = new Set(names(V.skip)),
        stand = new Map();
      for (const [name, gone] of Object.entries(V.replace || {})) {
        if (!gone || skip.has(name) || !PARTS[name] || cfg().blockout) continue;
        let p = await load(name);
        if (p && !usable(p)) {
          console.error(`works: part ${name} failed in ${id}: nothing usable`);
          p = null;
        }
        if (!p) continue;
        const g = names(gone);
        stand.set(g[0] ?? name, p);
        for (const n of g) skip.add(n);
      }
      const order = [...new Set([...ORDER, ...Object.keys(PARTS)])];
      if (V.alone && !skip.has(V.alone.by)) {
        const p = await load(V.alone.by);
        if (p) {
          stand.set(V.alone.by, p);
          skip.add(V.alone.by);
          let far = false;
          try {
            far = p.real && !!p.camera && A.len(partKeys(p.camera)[0].position) > (V.alone.beyond ?? 100);
          } catch {}
          if (far || V.alone.always) for (const n of names(V.alone.drop)) skip.add(n);
        }
      }
      for (const name of [...order, ...[...stand.keys()].filter((n) => !order.includes(n))]) {
        if (stand.has(name)) parts.push(stand.get(name));
        if (skip.has(name) || (stand.has(name) && !order.includes(name))) continue;
        const p = await load(name);
        if (p) parts.push(p);
      }
      const models = {},
        fixed = [],
        movers = [],
        lights = [],
        ids = new Map(),
        lent = [],
        native = [];
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        defs = [],
        swept = [];
      for (const p of parts) {
        const M = {},
          map = (p.map = new Map());
        const given = {
          ...(Array.isArray(p.models) ? Object.fromEntries(p.models.map((m) => [m.name, m])) : p.models || {}),
        };
        let insts = p.instances ? list(p.instances).slice() : null;
        const raw = [
          ...list(p.raw),
          ...list(p.createMovers),
          ...list(p.contacts).map((c) => (c.movers ? (e) => c.movers(Array.from(F.matrix), { prefix: as + ':' }) : c)),
        ];
        if (obj(p.movers)) {
          raw.push(p.movers);
          p.movers = [];
        }
        if (p.characters)
          raw.push({
            characters: list(p.characters).map((c) =>
              c.__inst ? Object.assign(c, { frame: c.frame || F.matrix }) : { ...c, frame: c.frame || F.matrix },
            ),
          });
        for (const r of raw) {
          const g = typeof r === 'function' ? r : () => r;
          native.push(as === id ? g : async (x) => renamed(await g(x), as + ':'));
        }
        if (p.statics) insts = [...(insts || Object.keys(given).map((n) => ({ id: n, model: n }))), ...list(p.statics)];
        const kitMv = [...list(p.movers), ...(insts || []).filter((i) => typeof i.at === 'function')];
        if (kitMv.length) {
          insts = (insts || Object.keys(given).map((n) => ({ id: n, model: n }))).filter(
            (i) => typeof i.at !== 'function',
          );
          const tracks = [];
          for (const mv of kitMv) {
            const nm = typeof mv.model === 'string' ? mv.model : mv.model?.name || mv.id;
            if (typeof mv.model !== 'string') given[nm] = mv.model;
            const { at, ...rest } = mv,
              m0 = at(0);
            insts.push({ ...rest, model: nm, moving: true, matrix: m0 || rest.matrix || A.m4id() });
            tracks.push([mv.id ?? nm, at]);
          }
          const up = p.update;
          p.update = (t, out) => {
            up?.(t, out);
            for (const [i, at] of tracks) {
              const m = at(t);
              if (m) out.setMatrix(i, m);
              else out.hide(i);
            }
          };
        }
        for (const [n, m0] of Object.entries(given)) {
          let m = typeof m0 === 'function' ? await Promise.all([0, 1, 2].map((l) => m0(l))) : m0;
          const one = Array.isArray(m) ? m.find(Boolean) : m;
          if (!one?.mesh) {
            console.warn(`works: ${p.name} model ${n} has no mesh`);
            continue;
          }
          if (!one.mesh.indices?.length) {
            console.warn(`works: ${p.name} model ${n} is empty`);
            continue;
          }
          if (!one.bounds) A.normalizeModel(one);
          M[n] = m;
        }
        const touched = new Set();
        if (p.update) {
          const rec = (i) => touched.add(i),
            probe = { set: rec, setMatrix: rec, setGroup: rec, setJoints: rec, hide: rec, setState: rec };
          try {
            for (const t of [0, 0.26, 0.5, 0.74, 1]) p.update(t * DUR, probe);
          } catch (e) {
            console.error(`works: ${p.name}.update failed: ${e?.stack || e}`);
            p.update = null;
          }
        }
        const dlist = [...list(p.deformers), ...list(p.skinned), ...list(p.meshes)];
        const dmodels = new Set(dlist.map((d) => d.model).filter((x) => typeof x === 'string'));
        insts ||= Object.keys(M)
          .map((n) => ({ id: n, model: n }))
          .filter((i) => !dmodels.has(i.model));
        dlist.forEach((d0, k) => {
          if (!d0) return;
          try {
            const did = `${as}:${p.name}:${d0.id ?? k}`;
            const ident = !S.place?.origin?.some(Boolean) && !S.place?.quat?.slice(0, 3).some(Boolean);
            const D = DF.prepare({ ...d0, id: d0.id ?? 'd' + k, owner: p.name }, M, ident ? null : (m) => F.toWorld(m));
            let c0 = null;
            for (const u of [0, 0.25, 0.5, 0.75, 1]) {
              const r = D.drive(u * DUR, 1);
              if (!r) continue;
              const P = r.P,
                st = Math.max(1, Math.floor(P.length / 3 / 400)) * 3,
                a = [1e9, 1e9, 1e9],
                b = [-1e9, -1e9, -1e9];
              for (let i = 0; i < P.length; i += st) {
                const q = r.M ? A.m4p(r.M, [P[i], P[i + 1], P[i + 2]]) : [P[i], P[i + 1], P[i + 2]];
                for (let j = 0; j < 3; j++) {
                  if (q[j] < a[j]) a[j] = q[j];
                  if (q[j] > b[j]) b[j] = q[j];
                }
              }
              if (!(a[0] <= b[0])) continue;
              c0 ||= A.mix(a, b, 0.5);
              if (d0.castShadow !== false) swept.push({ min: a, max: b });
            }
            if (!c0) return;
            models[did] = D.model;
            const host = {
              id: did,
              model: did,
              moving: true,
              shots: [as],
              position: c0,
              lod: 0,
              ...(d0.castShadow === false ? { castShadow: false } : {}),
            };
            movers.push(host);
            if (adoptWorks(D.d, D.model, did, ident ? null : F.matrix, DUR)) return;
            defs.push({
              id: did,
              kind: 'part',
              host: did,
              group: 'root',
              ...(d0.bake !== undefined || d0.gpu !== undefined ? { bake: d0.bake, gpu: d0.gpu } : {}),
              ...(d0.castShadow === false ? { castShadow: false } : {}),
              direct: (f, slot) => {
                const r = D.drive(f.local ?? 0, slot);
                return r && (r.M ? r : { ...r, M: IDENT });
              },
            });
          } catch (e) {
            console.error(`works: part ${p.name} failed in ${id}: deformer ${d0.id ?? k}: ${e?.stack || e}`);
            if (cfg().strict) throw e;
          }
        });
        for (let i of insts) {
          if (obj(i.model) && i.model.mesh) {
            const nm = i.model.name || i.id;
            M[nm] ||= i.model;
            i = { ...i, model: nm };
          }
          if (!i.quat && i.rotation) i = { ...i, quat: A.eulerQuat(i.rotation) };
          const iid = i.id ?? i.model,
            m = M[i.model],
            one = Array.isArray(m) ? m.find(Boolean) : m;
          if (!m && i.model in given) continue;
          const hide = V.hide?.[p.name];
          if (
            hide &&
            (hide === true ||
              list(hide).some((h) => new RegExp(h).test(String(iid)) || new RegExp(h).test(String(i.model))))
          )
            continue;
          const moving = !!(i.moving || touched.has(iid) || i.group);
          const local = i.matrix
            ? Float32Array.from(i.matrix)
            : A.m4(i.position || [0, 0, 0], i.quat || A.QI, i.scale ?? 1);
          if (one && i.bounds !== false) {
            const b = boundsOf(one, local);
            for (let k = 0; k < 3; k++) {
              lo[k] = Math.min(lo[k], b.min[k]);
              hi[k] = Math.max(hi[k], b.max[k]);
            }
          }
          const ms = msig(one),
            sig = [
              i.model,
              ms,
              Array.from(local, (v) => v.toFixed(3)).join(),
              JSON.stringify(i.params || 0),
              String(i.hide || ''),
              i.castShadow,
              i.lod,
            ].join('|');
          const prev = SEEN.get(iid);
          const same = !moving && prev && [prev, ...(prev.more || [])].find((q) => q.sig === sig && q.shot !== as);
          if (same) {
            same.spec.shots.push(as);
            lent.push(same);
            map.set(iid, iid);
            ids.set(iid, iid);
            continue;
          }
          let mk = i.model;
          if (m) {
            const held = SEEN.get('m:' + mk);
            if (!held) {
              SEEN.set('m:' + mk, { m, ms });
              models[mk] = m;
            } else if (held.m === m || held.ms === ms) models[mk] = held.m;
            else {
              mk = `${mk}@${as}`;
              models[mk] = m;
            }
          }
          const wid = iid;
          const { bounds: _b, matrix: _m, ...rest } = i;
          const spec = {
            ...rest,
            id: wid,
            model: mk,
            moving,
            shots: [as],
            owner: p.name,
            ...(prev && prev.shot !== as ? { variantOf: iid, twin: true } : {}),
          };
          if (i.group) {
            spec.group = map.get(i.group) || i.group;
          } else if (i.matrix) spec.matrix = F.toWorld(i.matrix);
          else {
            spec.position = F.point(i.position || [0, 0, 0]);
            spec.quat = F.quat(i.quat);
          }
          const sp = i.matrix ? A.m4split(local) : null;
          (p.rest ||= new Map()).set(iid, {
            p: sp ? sp.position : i.position || [0, 0, 0],
            q: sp ? sp.quat : i.quat || A.QI,
            s: sp ? sp.scale : (i.scale ?? 1),
            child: !!i.group,
          });
          map.set(iid, wid);
          ids.set(iid, wid);
          if (!prev) SEEN.set(iid, { sig: moving ? null : sig, spec, shot: as, m: models[mk] });
          else if (!moving && prev.shot !== as) (prev.more ||= []).push({ sig, spec, shot: as, m: models[mk] });
          (moving ? movers : fixed).push(spec);
        }
        list(p.lights)
          .filter(Boolean)
          .forEach((l, k) => lights.push({ ...lightOut(F, l, `${id}:${p.name}${k}`), static: l.static ?? false }));
      }
      for (const p of parts)
        if (p.update && p.rest) {
          const M = Array.isArray(p.models) ? Object.fromEntries(p.models.map((m) => [m.name, m])) : p.models || {},
            of = new Map();
          for (const s of movers)
            if (p.map.has(s.id) && s.castShadow !== false) {
              const m = models[s.model] || M[s.model];
              of.set(s.id, Array.isArray(m) ? m.find(Boolean) : m);
            }
          if (!of.size) continue;
          const put = (i, X) => {
            const m = of.get(i);
            if (m && !p.rest.get(i)?.child) swept.push(boundsOf(m, F.toWorld(X)));
          };
          const rec = {
            set: (i, pos, qt, s) => {
              const r = p.rest.get(i);
              if (r) put(i, A.m4(pos || r.p, qt || r.q, s ?? r.s));
            },
            setMatrix: (i, g2, m) => put(i, m || g2),
            setGroup() {},
            setJoints() {},
            hide() {},
            setState() {},
          };
          try {
            for (const u of [0, 0.5, 1]) p.update(u * DUR, rec);
          } catch {}
        }
      if (lo[0] > hi[0]) {
        lo.fill(-5);
        hi.fill(5);
      }
      const setC = A.mix(lo, hi, 0.5),
        setR = Math.max(3, A.len(A.sub(hi, lo)) / 2);
      const crewP = parts.find((p) => p.name === 'crew'),
        TR = crewP
          ? pinned(id, V, extra)
            ? await track(id, DUR, crewP).catch((e) => {
                console.warn('works: crew track unavailable: ' + (e?.message || e));
                return null;
              })
            : await track(id, DUR, crewP)
          : null;
      farTrack = TR;
      if (typeof V.rig === 'function' && (TR || PRE.rig[id]))
        try {
          const R = PRE.rig[id] || rigOf(id, V, TR, { id, dur: DUR, parts }, extra);
          if (R) {
            const keep = { ...(cfg().stage?.[id] || {}), ...(extra?.[id] || {}) };
            V = merge(merge(V, R), keep);
            if (keep.move?.from || keep.move?.keys) V.move = keep.move;
            else if (R.move && !keep.move) V.move = R.move;
          }
        } catch (e) {
          console.error(`works: rig of ${id} failed: ${e?.stack || e}`);
          if (cfg().strict) throw e;
        }
      const given =
        (V.cameraFrom && parts.find((p) => p.name === V.cameraFrom && p.camera)) ||
        (V.force === false && parts.find((p) => p.camera)) ||
        null;
      let cam = V.force || !given ? null : given.camera,
        K = null;
      if (cam)
        try {
          K = partKeys(cam, DUR);
          if (K.length < 2 || K.some((k) => ![...k.position, ...k.target, k.fovY].every(Number.isFinite)))
            throw new Error('bad camera keys');
        } catch (err) {
          console.error(`works: ${given.name} camera ignored: ${err.message}`);
          cam = K = null;
        }
      K ||= V.move.keys ? partKeys(V.move, DUR) : orbitKeys(V.move);
      const k0 = keyAt(K, 0),
        km = keyAt(K, 0.5),
        k1 = keyAt(K, 1);
      const sky = { horizon: -0.3, heading: 245, ...V.sky, ...(cam?.sky || {}) };
      let sunL = sunVec(cam?.sun || V.sun || S.sun);
      if (V.sunView && !cam?.sun) {
        const f = A.norm(A.sub(km.target, km.position)),
          r = A.norm(A.cross(f, km.up)),
          u = A.cross(r, f),
          [a, b, c] = V.sunView;
        sunL = A.norm(A.add(A.add(A.mul(r, a), A.mul(u, b)), A.mul(f, -c)));
      }
      const g = wideView(host.plan, Array.from(F.matrix), {
        position: k0.position,
        target: k0.target,
        to: k1.position,
        targetTo: k1.target,
        up: km.up,
        fovY: km.fovY,
        ...sky,
        sun: sky.sunAz != null && !cam?.sun ? undefined : sunL,
        strength: V.strength ?? 1.3,
      });
      const roll = (sky.roll || 0) * D2R;
      const keys = K.map((k) => {
        let u = F.dir(k.up);
        if (roll) u = A.qrot(A.qaxis(A.sub(F.point(k.target), F.point(k.position)), -roll), u);
        return { u: k.u, position: F.point(k.position), target: F.point(k.target), up: u, fovY: k.fovY };
      });
      let cf = cam?.focus;
      if (cf && !cf.center)
        cf = { center: cf.center || cf.at || (cf.length === 3 ? cf : km.target), radius: cf.radius || cf.r || 3 };
      if (cf && !(cf.radius > 0)) cf = { ...cf, radius: 3 };
      const focusL =
        cf ||
        (cam || !V.focus
          ? {
              center: km.target,
              radius: Math.max(1.5, A.len(A.sub(km.position, km.target)) * Math.tan((km.fovY * D2R) / 2) * 1.5),
            }
          : V.focus);
      const fc = F.point(focusL.center),
        fr = focusL.radius,
        sc = F.point(setC);
      const win = (s) => ({ center: F.point(s.center), half: s.half });
      const shadow = V.shadow
        ? V.shadow.map(win)
        : [
            { center: sc, half: Math.max(setR * 1.05, fr * 4) },
            { center: fc, half: Math.max(fr * 2.2, 5) },
            { center: fc, half: Math.max(fr, 1.5) },
          ];
      let moverShadow = V.moverShadow ? win(V.moverShadow) : null;
      if (!moverShadow) {
        const near = swept.filter((b) => A.len(A.sub(A.mix(b.min, b.max, 0.5), fc)) < Math.max(fr * 3, 8));
        if (near.length) {
          const a = [0, 1, 2].map((k) => Math.min(...near.map((b) => b.min[k]))),
            b = [0, 1, 2].map((k) => Math.max(...near.map((b) => b.max[k])));
          moverShadow = {
            center: A.mix(a, b, 0.5),
            half: A.clamp((A.len(A.sub(b, a)) / 2) * 1.15 + 0.3, 1.5, Math.max(fr * 3, 8)),
          };
        } else moverShadow = { center: fc, half: Math.max(fr * 1.5, 3) };
      }
      const look = {
        exposure: V.meter ?? 1,
        ...(V.look || {}),
        over: { ...S.over, ...(V.over || {}), ...(cam?.look?.over || cam?.look || {}) },
        freshGrade: { ...S.grade, ...(V.grade || {}), ...(cam?.grade || cam?.look?.grade || {}) },
      };
      delete look.over.grade;
      if (V.finish !== undefined) look.finish = V.finish;
      const ks = cam?.skyStage ?? V.skyStage;
      if (ks !== undefined) look.skyStage = ks;
      let earth = cam?.earth ?? V.earth;
      if (earth) {
        earth = { ...earth };
        if (earth.up) earth.up = F.dir(earth.up);
        if (earth.aim) earth.aim = F.point(earth.aim);
        if (earth.light) earth.light = F.dir(earth.light);
      }
      await (await import('../../adopted/fresh/view-grade.js')).ownGrade();
      const shot = {
        name: V.name || id,
        duration: DUR,
        hero: V.hero ?? 0.6,
        dress: true,
        phase: 'day',
        animation: { off: true },
        camera: { ease: cam?.ease || V.move?.easeName || 'linear', fovY: km.fovY, keys, owned: true },
        sun: { dir: g.sun.dir, strength: cam?.strength ?? g.sun.strength },
        planet: g.planet,
        exposure: cam?.exposure ?? V.exposure ?? 1,
        look,
        focus: { center: fc, radius: fr },
        shadow,
        moverShadow,
        near: V.near ?? (fr < 10 ? 0.05 : 0.2),
        ...(earth ? { earth } : {}),
        ...(V.shot || {}),
      };
      if (V.lamps?.length) {
        const lk = V.fill ?? 1,
          LL = lk === 1 ? V.lamps : V.lamps.map((l) => ({ ...l, color: l.color.map((c) => c * lk) }));
        if (lk > 0) parts.push({ name: 'stage', real: true, map: new Map(), lightsAt: () => LL });
      }
      const live = parts.filter((p) => p.update || p.lightsAt);
      const kit0 =
        V.fxKit === false || S.fxKit === false
          ? false
          : addKit(addKit({ frame: Array.from(F.matrix), sources: [] }, S.fxKit, F), V.fxKit, F);
      const q = {
        id: as,
        models,
        instances: fixed,
        lights,
        shot,
        effects: [],
        fx: {},
        fxKit: kit0,
        works: {
          id,
          duration: DUR,
          frame: F,
          parts: Object.fromEntries(parts.map((p) => [p.name, p])),
          ids,
          bounds: { min: lo, max: hi },
          sun: F.localDir(g.sun.dir),
          camera: K,
          track: TR,
          view: V,
        },
        assemble(o, film) {
          for (const l of lent)
            if (!film.shots.some((s) => s.id === l.shot)) {
              o.models[l.spec.model] ||= l.m;
              o.instances.push({
                ...(l.m && !Array.isArray(l.m) && l.spec.lods == null ? { lod: 0 } : {}),
                ...l.spec,
                shots: [as],
                adopted: as,
              });
            }
        },
        createMovers: async (x) =>
          joinNative(
            await Promise.all(
              native.map(async (r) => {
                try {
                  return await r(x);
                } catch (err) {
                  console.error(`works: native movers failed: ${err?.stack || err}`);
                  return null;
                }
              }),
            ),
            {
              instances: movers,
              deformers: defs,
              update(f, out) {
                const t = f.local ?? 0;
                for (const p of live)
                  if (p.update)
                    try {
                      const W = (i) => p.map.get(i) ?? i,
                        R = (i) => p.rest?.get(i) || { p: [0, 0, 0], q: A.QI, s: 1 };
                      p.update(t, {
                        set: (i, pos, qt, s) => {
                          const r = R(i);
                          pos ||= r.p;
                          qt ||= r.q;
                          s ??= r.s;
                          if (r.child) out.set(W(i), pos, qt, s);
                          else out.set(W(i), F.point(pos), F.quat(qt), s);
                        },
                        setMatrix: (i, g2, m) => {
                          if (m === undefined) {
                            m = g2;
                            g2 = null;
                          }
                          out.setMatrix(W(i), g2, F.toWorld(m));
                        },
                        setGroup: (i, g2, pos, qt) => out.setGroup(W(i), g2, F.point(pos), F.quat(qt)),
                        setJoints: (i, v) => out.setJoints(W(i), v),
                        hide: (i) => out.hide(W(i)),
                        setState: (i, s) => out.setState(W(i), s),
                      });
                    } catch (err) {
                      if (!p.err) console.error(`works: ${p.name}.update failed at ${t}: ${err?.stack || err}`);
                      p.err = true;
                    }
              },
              lights(f) {
                const o = [];
                for (const p of live)
                  if (p.lightsAt)
                    try {
                      list(p.lightsAt(f.local ?? 0)).forEach(
                        (l, k) => l && o.push(lightOut(F, l, `${id}:${p.name}m${k}`)),
                      );
                    } catch (err) {
                      if (!p.lerr) console.error(`works: ${p.name}.lightsAt failed: ${err?.stack || err}`);
                      p.lerr = true;
                    }
                return o;
              },
            },
          ),
      };
      const takeFx = (r) => {
        for (const k in r) {
          if (FXK.includes(k)) q.fx[k] = [...(q.fx[k] || []), ...list(r[k])];
          else if (k === 'fxKit') q.fxKit = addKit(q.fxKit, r[k], F);
          else if (k === 'sources') q.fxKit = addKit(q.fxKit, { sources: r[k] }, F);
          else if (k === 'effects') q.effects = [...list(q.effects), ...list(r[k])];
          else q[k] = r[k];
        }
      };
      for (const p of parts) {
        if (p.fxKit !== undefined) q.fxKit = addKit(q.fxKit, p.fxKit, F);
        if (p.sources) q.fxKit = addKit(q.fxKit, { sources: p.sources }, F);
        if (p.effects) q.effects = [...list(q.effects), ...list(p.effects)];
        if (typeof p.fx === 'function') {
          try {
            const held = q.fxKit,
              heldSrc = held && [...list(held.sources)];
            const r = await p.fx(q, engine, F);
            if (held && q.fxKit !== held) q.fxKit = addKit({ ...held, sources: heldSrc }, q.fxKit, F);
            if (r && obj(r) && r !== q) takeFx(r);
          } catch (e) {
            console.error(`works: ${p.name}.fx failed: ${e?.stack || e}`);
            if (cfg().strict) throw e;
          }
        } else if (obj(p.fx)) takeFx(p.fx);
      }
      if (V.fxOver && q.fxKit) q.fxKit = addKit(q.fxKit, V.fxOver, F);
      if (S.fxfit) {
        try {
          await (await import(new URL('../fxfit/preset.js', import.meta.url).href)).fit(q, engine, F);
        } catch (err) {
          console.error(`works: fxfit failed: ${err?.stack || err}`);
        }
        if (V.fxOver && q.fxKit) q.fxKit = addKit(q.fxKit, V.fxOver, F);
      }
      if (S.after) await S.after(q, engine, F);
      (globalThis.__works ||= {})[as] = q;
      globalThis.__aboard = globalThis.__works;
      return q;
    },
  };
}
function joinNative(more, own) {
  more = more.filter(Boolean);
  if (!more.length) return own;
  const all = (k) => more.flatMap((m) => list(m[k])),
    by = new Map();
  for (const m of more) for (const d of list(m.deformers)) by.set(d.id, m);
  return {
    models: Object.assign({}, ...more.map((m) => m.models || {})),
    instances: [...own.instances, ...all('instances')],
    deformers: [...own.deformers, ...all('deformers')],
    drives: all('drives'),
    passes: all('passes'),
    emitters: all('emitters'),
    characters: all('characters'),
    update(f, out) {
      own.update(f, out);
      for (const m of more) m.update?.(f, out);
    },
    deform: (id, ...a) => by.get(id)?.deform?.(id, ...a) ?? false,
    lights: (f) => [...own.lights(f), ...more.flatMap((m) => m.lights?.(f) || [])],
    ...(more.some((m) => m.effects) ? { effects: (f) => more.flatMap((m) => m.effects?.(f) || []) } : {}),
  };
}
const IDENT = A.m4id();
/*                                                */
export const startOf = (id) => {
  let t = 0;
  for (const k in SHOTS) {
    if (k === id) return t;
    t += SHOTS[k];
  }
  return 0;
};
/*                                                                              */
function renamed(m, pre) {
  if (!m) return m;
  const P = (i) => pre + i;
  return {
    ...m,
    instances: list(m.instances).map((i) => ({ ...i, id: P(i.id), ...(i.group ? { group: P(i.group) } : {}) })),
    deformers: list(m.deformers).map((d) => ({ ...d, id: P(d.id), ...(d.host ? { host: P(d.host) } : {}) })),
    update:
      m.update &&
      ((f, out) =>
        m.update(
          f,
          new Proxy(out, { get: (o, k) => (typeof o[k] === 'function' ? (i, ...a) => o[k](P(i), ...a) : o[k]) }),
        )),
    deform: m.deform && ((id, ...a) => m.deform(String(id).slice(pre.length), ...a)),
  };
}
