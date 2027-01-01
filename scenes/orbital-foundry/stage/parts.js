//
//
//
//
import * as A from '../lib/api.js';
import { toMatrix, I4 } from './math.js';
import { cameraKeys, cameraAt } from './camera.js';
import { basis } from '../layers/blocking/rig.js';

const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const fn = (x) => typeof x === 'function';

/*                                               */
export function extendContext(C, W) {
  const M = W || I4(),
    inv = A.m4inv(M);
  const F = {
    origin: A.m4p(M, [0, 0, 0]),
    matrix: M,
    point: (p) => A.m4p(M, p),
    dir: (d) => A.norm(A.m4d(M, d)),
    quat: (q) => q,
    xf: (m) => A.m4mul(M, toMatrix(m)),
    toWorld: (m) => A.m4mul(M, toMatrix(m)),
    rotation: [0, 0, 0, 1],
    position: A.m4p(M, [0, 0, 0]),
    turn: (q) => q || [0, 0, 0, 1],
    place: (o = {}) => ({ ...o, position: A.m4p(M, o.position || [0, 0, 0]), quat: o.quat || [0, 0, 0, 1] }),
    local: (p) => A.m4p(inv, p),
    localDir: (d) => A.norm(A.m4d(inv, d)),
  };
  Object.assign(C, {
    frame: F,
    world: F,
    engine: C.ctx,
    api: A,
    dur: C.duration,
    cfg: C.tune?.parts || {},
    anchors: {},
    built: {},
    addFx: (a, b, c) => C.pass(c ? b : a, c || b),
    addShotFx: (a, b, c) => C.pass(c ? b : a, c || b),
    instanceId: (id) => C._claim(id),
  });
  C.parts = C.built;
  C.has = (n) => n in C.built;
  C.get = (path, d) => {
    let v = C.anchors[path];
    if (v !== undefined) return v;
    v = C.layout;
    for (const k of String(path).split('.')) v = v?.[k] ?? v?.[k.toUpperCase()];
    return v ?? d;
  };
  C.at = (path, d) => {
    const v = C.get(path, d);
    if (v == null) return v;
    const r = obj(v)
      ? v
      : { position: v.length === 16 ? A.m4p(v, [0, 0, 0]) : Array.from(v), ...(v.length === 16 ? { matrix: v } : {}) };
    const position = r.position || r.at || r.center || [0, 0, 0],
      quat = r.quat || A.eulerQuat(r.rotation || [0, 0, 0]);
    return { ...r, position, quat, matrix: toMatrix({ ...r, position, quat }) };
  };
  let view = null;
  Object.defineProperty(C, 'view', { configurable: true, get: () => (view ||= viewOf(C)) });
  Object.defineProperty(C, 'sun', { configurable: true, get: () => C.view.sun });
  C._review = () => {
    view = null;
  };
}

/*                                                                       */
function viewOf(C) {
  const spec = C.def?.camera ?? C.over?.camera,
    b = { center: [0, 0, 0], radius: (C.layout?.length || C.layout?.ship?.length || 200) / 2 };
  const cam = cameraKeys(spec, C.duration, b, C),
    k = cameraAt(cam, 0.5),
    B = basis(A.sub(k.target, k.position), k.up),
    ty = Math.tan((k.fovY * Math.PI) / 360),
    z0 = A.len(A.sub(k.target, k.position)),
    asp = 16 / 9;
  const sun = C._sunFor?.(cam) || [0.5, 0.5, 0.7];
  const v = {
    cam: spec,
    sun,
    sunEnd: sun,
    camera: (t) => cameraAt(cam, t / C.duration),
    see: (p) => {
      const d = A.sub(p, k.position),
        z = A.dot(d, B.f);
      return [A.dot(d, B.r) / z / ty / asp, A.dot(d, B.u) / z / ty, z - z0];
    },
    at: (x, y, d = 0) => {
      const z = z0 + d;
      return [0, 1, 2].map((i) => k.position[i] + B.f[i] * z + B.r[i] * x * ty * asp * z + B.u[i] * y * ty * z);
    },
    mpp: (d = 0) => (2 * (z0 + d) * ty) / 1080,
  };
  return v;
}

/*                                                      */
export function fromView(v) {
  if (!obj(v)) return {};
  const rel = (s) => (Array.isArray(s) && s.length === 2 ? { az: 180 - s[0], el: s[1] } : s ? { dir: s } : {});
  const o = {};
  if (v.cam || v.camera) o.camera = v.cam || v.camera;
  if (v.sun || v.strength != null) {
    o.sun = {
      ...rel(v.sun),
      ...(v.strength != null ? { strength: v.strength } : {}),
      ...(v.strengthEnd != null ? { strengthEnd: v.strengthEnd } : {}),
    };
    if (v.sunEnd) {
      const e = rel(v.sunEnd);
      if (e.dir) o.sun.dirEnd = e.dir;
      else Object.assign(o.sun, { azEnd: e.az, elEnd: e.el });
    }
  }
  for (const k of ['exposure', 'focus', 'shadow', 'moverShadow', 'look', 'grade']) if (v[k] !== undefined) o[k] = v[k];
  return o;
}

/*                                                                               */
export async function fillKit(kit) {
  if (kit.Sink) return;
  const [K, S, G, TR, P] = await Promise.all(
    [
      '../adopted/fresh/geo-kit.js',
      '../adopted/fresh/geo-surf.js',
      '../models/yard-geo.js',
      '../models/yard-truss.js',
      '../models/yard-parts.js',
    ].map((f) => import(f)),
  );
  Object.assign(kit, {
    G: K.G || G,
    Sink: K.Sink,
    MATS: K.MATS,
    geo: K,
    surf: S,
    F: S.F,
    truss: TR,
    parts: P,
    api: A,
    kits: {},
  });
}

const BOOTED = new Set();
/** Shared kits in transit's form, reachable as ctx.kit.<name>: `kits: { hardware: await import('../../kit/hardware/index.js') }`. */
export async function useKits(C, kits) {
  if (!kits) return;
  await fillKit(C.kit);
  for (const [name, m0] of Object.entries(kits)) {
    const m1 = await (fn(m0) ? m0() : m0),
      k = obj(m1.default) ? { ...m1, ...m1.default } : m1;
    C.kit[name] = C.kit.kits[name] = k;
    if (!BOOTED.has(name)) {
      BOOTED.add(name);
      if (k.finishes) Object.assign(C.kit.MATS, fn(k.finishes) ? await k.finishes(C.kit) : k.finishes);
      if (k.setup) await k.setup({ kit: C.kit, layout: C.layout, cfg: C.tune?.[name] || {} });
    }
    if (k.extend) (C.later ||= []).push((q, ctx) => k.extend(q, ctx, C));
    if (k.createMovers) C.movers((x) => k.createMovers({ ...x, transit: C }));
  }
}

const frameOf = (C, t) => ({ t, local: t, u: t / C.duration, shot: C.shot, duration: C.duration });

/*                                                         */
function driver(C, r, rest) {
  const arg = String(r.update)
    .replace(/^[^(=]*?\(|^\s*(async\s+)?/, '')
    .trim();
  const byTime = !r._byFrame && !/^(\{|f\b|fr|frame|ctx|state)/.test(arg);
  let last = NaN,
    rec = null;
  const at = (t) => {
    if (t === last) return rec;
    const R = new Map(),
      g = (id) => {
        let e = R.get(id);
        if (!e) R.set(id, (e = {}));
        return e;
      };
    const out = {
      set: (id, p, q, s) => {
        const i = rest.get(id) || {};
        g(id).m = A.m4(p || i.position || [0, 0, 0], q || i.quat || A.QI, s ?? i.scale ?? 1);
      },
      setMatrix: (id, a, b) => {
        if (b === undefined) g(id).m = Float32Array.from(a);
        else if (a == null) g(id).m = Float32Array.from(b);
        else (g(id).g ||= {})[a] = Float32Array.from(b);
      },
      setGroup: (id, n, p, q) => {
        (g(id).g ||= {})[n] = A.m4(p, q || A.QI);
      },
      setJoints: (id, v) => {
        g(id).j = { ...g(id).j, ...v };
      },
      hide: (id) => {
        g(id).hide = true;
      },
      setState: (id, s) => {
        g(id).s = { ...g(id).s, ...s };
      },
    };
    r.update(byTime ? t : frameOf(C, t), out);
    last = t;
    rec = R;
    return R;
  };
  const seen = new Map();
  for (let i = 0; i <= 10; i++)
    for (const [id, e] of at((C.duration * i) / 10))
      seen.set(id, { ...seen.get(id), ...Object.fromEntries(Object.keys(e).map((k) => [k, true])) });
  return { at, seen };
}

/*                                                                                                            */
export function adapt(C, r) {
  if (!(
    r.models ||
    r.update ||
    r.lightsAt ||
    r.raw ||
    r.fx ||
    r.view ||
    r.deformers ||
    r.anchors ||
    r._byFrame ||
    list(r.lights).some?.((l) => fn(l?.at))
  ))
    return null;
  const o = { ...r, statics: [...list(r.statics)], movers: [...list(r.movers)], instances: [] };
  const mods = r.models || {},
    made = {};
  const model = (m, lod) => {
    if (typeof m !== 'string' || !(m in mods)) return m;
    const k = m + '|' + lod;
    return (made[k] ||= fn(mods[m]) ? mods[m](lod) : mods[m]);
  };
  const inst = (r.instances ? list(r.instances) : Object.keys(mods).map((id) => ({ id, model: id }))).map((i) =>
    i.id == null && typeof i.model === 'string' ? { ...i, id: i.model } : i,
  );
  const D = fn(r.update) ? driver(C, r, new Map(inst.map((i) => [i.id, i]))) : null;
  for (const i0 of inst) {
    if (i0.shots && C.shot && !list(i0.shots).includes(C.shot)) continue;
    const { moving, shots, group, ...i } = i0;
    i.model = model(i.model, i.lod ?? C.lod);
    if (group != null) i.parent ??= group;
    if (typeof i.at === 'string') {
      const a = C.at(i.at);
      delete i.at;
      if (a) {
        i.matrix = A.m4mul(a.matrix, toMatrix(i));
      }
    }
    const e = D?.seen.get(i.id);
    if (e) {
      const rest = toMatrix(i),
        get = (t) => D.at(t).get(i.id) || {};
      i.at = (t) => {
        const s = get(t);
        return s.hide ? null : s.m || rest;
      };
      if (e.j) i.joints = (t) => get(t).j || {};
      if (e.s) i.state = (t) => get(t).s || {};
      if (e.g) i.worldGroups = (t) => get(t).g || {};
      o.movers.push(i);
    } else (moving || fn(i.pose) ? o.movers : o.statics).push(i);
  }
  //
  const works = !r._byFrame && r.models && (fn(r.update) || fn(r.lightsAt) || fn(r.fx));
  const raw = (l) =>
    works && l && Array.isArray(l.color || [1])
      ? (({ intensity = 1, ...x }) => ({
          range: 20,
          radius: 0.5,
          ...x,
          color: Array.from(l.color || [1, 1, 1], (v) => v * intensity),
          raw: true,
        }))(l)
      : l;
  const timed = (f) => (r._byFrame ? (t) => f(frameOf(C, t)) : f);
  if (fn(r.lights)) o.lights = timed(r.lights);
  else
    o.lights = list(r.lights).map((l) => {
      if (!fn(l?.at)) return raw(l);
      const { at, ...base } = l;
      return (t) => {
        const v = at(t);
        return v ? { ...base, ...v } : null;
      };
    });
  if (fn(r.lightsAt)) o.lights = [...list(o.lights), (t) => list(r.lightsAt(t)).map(raw)];
  if (fn(r.effects)) o.effects = timed(r.effects);
  for (const [k, v] of Object.entries(r.anchors || {})) {
    C.anchors[k] = v;
    if (C.part) C.anchors[`${C.part}.${k}`] = v;
  }
  for (const x of list(r.raw)) C.movers(fn(x) ? (c) => x({ ...c, transit: C }) : () => x);
  if (fn(r.fx)) (C.later ||= []).push((q, ctx) => r.fx(q, ctx, C.frame));
  else if (obj(r.fx)) {
    C.fx = C.fx || {};
    for (const k in r.fx) C.fx[k] = [...list(C.fx[k]), ...list(r.fx[k])];
  }
  if (r.deformers) {
    const own = new Map(),
      ds = list(r.deformers).map(({ update, ...d }, n) => {
        const id = `${C.shot || 'w'}:${C.prefix}${d.id ?? n}`;
        own.set(id, { update, id: d.id });
        if (d.host) d.host = C._find(d.host)?.id ?? d.host;
        if (d.material) {
          const { fxSurface, ...m } = C.kit.material(d.material);
          Object.assign(d, { ...m, ...d });
          delete d.material;
        }
        return { kind: 'tube', ...d, id };
      });
    C.movers(() => ({
      deformers: ds.map((d) => (d.host && C.byId.get(d.host)?.eid ? { ...d, host: C.byId.get(d.host).eid } : d)),
      deform: (id, f, pts, fr, info) => {
        const d = own.get(id),
          g = { ...f, t: f.local, u: f.local / C.duration, shot: C.shot, duration: C.duration };
        const v = d.update ? d.update(g, pts, fr, info) : r.deform?.(d.id, g, pts, fr, info);
        return v === undefined ? true : v;
      },
    }));
  }
  if (r.view) Object.assign(o, fromView(r.view));
  return o;
}

/*                                                            */
export async function runModule(C, part, name, surfaces) {
  const isNs = part[Symbol.toStringTag] === 'Module';
  const m =
    obj(part.default) &&
    (part.default.build || part.default.movers || part.default.prepare || part.default.createMovers)
      ? { ...part, ...part.default }
      : part;
  const build = m.build || m.prepare,
    movers = fn(m.movers) ? m.movers : !m.instances && !m.statics && fn(m.createMovers) ? m.createMovers : null;
  if (!fn(build) && !movers) return false;
  if (!isNs && !movers && !m.view && !name) return false;
  await fillKit(C.kit);
  await surfaces?.();
  const prev = C.part,
    lb = C.loadBin;
  C.part = name ?? C.part;
  if (C._base) C.loadBin = (f) => A.loadBin(new URL(f, C._base));
  if (m.view) {
    const v = fn(m.view)
      ? await m.view({ layout: C.layout, shot: C.shot, dur: C.duration, base: C.def || {} })
      : m.view[C.shot];
    if (v) {
      C.over = { ...C.over, ...fromView(v) };
      C._review();
    }
  }
  const r = build ? await build(C) : null;
  if (C.part) C.built[C.part] = r;
  C.take(r);
  if (movers) {
    const v = await movers(
      Object.assign(Object.create(C), { built: r, focus: C.def?.focus, camera: C.view.camera(C.duration / 2) }),
    );
    if (v) C.take({ ...v, _byFrame: true });
  }
  if (fn(m.extend))
    (C.later ||= []).push((q, ctx) => m.extend(q, Object.assign(Object.create(ctx), { addFx: C.addFx }), C));
  C.part = prev;
  C.loadBin = lb;
  return true;
}
