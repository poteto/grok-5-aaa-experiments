import { densePrint as lodPrint } from '../lib/lod_core_print.js';
import * as A from '../lib/api.js';
import { addShotFx } from '../fx/adopted-fx.js';
import * as LIGHT from './light.js';
import * as MAT from './materials.js';
import * as G from './geo.js';
import * as X from './math.js';
import { cameraKeys, cameraAt } from './camera.js';
import * as CH from '../lib/chars_stage.js';
import { skyFor } from './sky.js';
import { extendContext, adapt, runModule, useKits } from './parts.js';
const { toMatrix, I4 } = X;
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);
const merge = (a, b) => {
  if (!obj(a) || !obj(b)) return b === undefined ? a : b;
  const o = { ...a };
  for (const k in b) o[k] = merge(a[k], b[k]);
  return o;
};
const fnOf = (x) => (typeof x === 'function' ? x : null);

const NAMES = new Map(),
  KEYS = new WeakMap(),
  MADE = new Map(),
  GEN = new WeakMap();

import { seen as lodSeen } from '../lib/lod_shared.js';
function printOf(m) {
  const P = m.mesh.positions,
    I = m.mesh.indices;
  let h = 2166136261;
  const mixh = (v) => {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
  };
  const st = Math.max(1, Math.floor(P.length / 997));
  for (let i = 0; i < P.length; i += st) mixh(P[i]);
  let tags = '';
  for (const p of m.parts) {
    if (p.fxSurface !== undefined || p.skin !== undefined) tags += p.id + JSON.stringify([p.fxSurface, p.skin]);
    mixh(p.finishId * 7 + (p.tint?.[0] ?? 1) + (p.emit?.[0] ?? 0));
  }
  return `${m.name}|${P.length}|${I.length}|${m.parts.length}|${h >>> 0}|${tags}|${JSON.stringify([m.meta, m.lights, m.joints, m.parts.filter((_, i) => i % Math.max(1, m.parts.length >> 6) === 0)], (k, v) => (k === 'dense' ? 1 : v))}${m.dense ? '|d' : ''}`;
}
const PRINTS = new Map();
function keyOf(m, hint) {
  if (KEYS.has(m)) return KEYS.get(m);
  const pr = printOf(m) + lodPrint(m);
  if (PRINTS.has(pr)) {
    KEYS.set(m, PRINTS.get(pr));
    return PRINTS.get(pr);
  }
  let k = String(hint || m.name || 'model'),
    n = 1;
  while (NAMES.has(k)) k = `${hint || m.name || 'model'}~${++n}`;
  NAMES.set(k, m);
  KEYS.set(m, k);
  PRINTS.set(pr, k);
  return k;
}
/*                                                                                        */
export function shared(name, make) {
  if (!MADE.has(name)) MADE.set(name, make());
  return MADE.get(name);
}
let setupDone = null;
async function setup(ctx) {
  setupDone ||= (async () => {
    await MAT.setupMaterials?.(ctx);
    await LIGHT.setupLight?.(ctx);
  })();
  return setupDone;
}

const isSink = (q) => q.user && q.user[0] >>> 24 === 3;
let sinkOn = false;

export async function sinkSurfaces() {
  if (sinkOn) return;
  sinkOn = true;
  if (!globalThis.__forgeSurf?.fresh) (await import('../adopted/fresh/geo-surf.js')).installSurfaces();
  const F = globalThis.__forgeSurf;
  if (!F?.fresh || F.transit || F.prev) return;
  const ids = F.ids || [F.id];
  F.transit = true;
  F.ids = {
    includes(id) {
      ids.includes(id);
      return true;
    },
  };
}

function lightOf(l, id) {
  const { at, pos, aim, target, attach, on, parent, joint, distance, raw, ...o } = l;
  o.position = o.position || at || pos || [0, 0, 0];
  const aimAt = aim || target;
  if (aimAt && !o.direction) o.direction = A.norm(A.sub(aimAt, o.position));
  if (distance > 0) {
    o.range ??= distance * 4;
    o.intensity = ((o.intensity ?? 1) * distance * distance) / (0.06 * o.range * o.range);
  }
  const rec = LIGHT.lightRecord(raw ? { ...o, intensity: undefined } : o);
  if (raw) rec.color = Array.from(o.color);
  if (['work', 'worklight', 'flood', 'spot', 'hot', 'heat'].includes(o.kind)) rec.hotlight ??= true;
  return { ...rec, id: l.id || id, ...(attach && !parent && !on && typeof attach !== 'string' ? { attach } : {}) };
}

const TAGGED = new WeakMap();

const OWN = new Set(
  'id model build matrix position at rotation quat scale parent joint joints move pose state visible deform groups worldGroups fxSurface material size ao bounds moving shots lod'.split(
    ' ',
  ),
);
const KIT = { ...X, ...G, material: G.material, MATERIALS: MAT.MATERIALS };
class Content {
  constructor(info) {
    Object.assign(this, info);
    this.items = [];
    this.lamps = [];
    this.fxs = [];
    this.passes = {};
    this.raw = [];
    this.sources = [];
    this.kit = KIT;
    this.byId = new Map();
    this.xf = null;
    this.prefix = '';
    extendContext(this, info.W);
    CH.stageHook(this);
  }
  _model(m, id, o) {
    if (typeof m === 'string') return m;
    if (typeof m === 'function') {
      const k = `${o.lod ?? this.lod}|${o.size}|${JSON.stringify([o.material, o.fxSurface, o.seed])}`;
      let c = GEN.get(m);
      if (!c) GEN.set(m, (c = new Map()));
      if (!c.has(k)) {
        const b = new G.Builder(id, {
          size: 40,
          lod: o.lod ?? this.lod,
          ...(o.size ? { size: o.size } : {}),
          ...(o.seed != null ? { seed: o.seed } : {}),
          material: o.material,
          fxSurface: o.fxSurface,
        });
        const r = m(b);
        let out = r && r !== b && r.mesh?.positions ? r : b.build();
        if (o.ao && out.triangles) G.bakeAO(out, typeof o.ao === 'number' ? o.ao : 96);
        c.set(k, G.ready(out, id));
      }
      return c.get(k);
    }
    const one = (q) => {
      const r = G.ready(q, id);
      if (o.fxSurface === undefined || r.meta.fxSurface === o.fxSurface) return r;
      let c = TAGGED.get(r);
      if (!c) TAGGED.set(r, (c = new Map()));
      const t = JSON.stringify(o.fxSurface);
      if (!c.has(t)) c.set(t, { ...r, meta: { ...r.meta, fxSurface: o.fxSurface } });
      return c.get(t);
    };
    return Array.isArray(m) ? m.map(one) : one(m);
  }
  _item(id, m, o, moving) {
    if (obj(id) && !id.mesh && !id.positions && m === undefined) {
      o = id;
      m = o.model ?? o.build;
      id = o.id;
    } else if (
      (obj(id) || typeof id === 'function') &&
      (m === undefined || (obj(m) && !m.mesh && !m.positions && m.build === undefined))
    ) {
      o = m || {};
      m = id;
      id = o.id || m.name;
    }
    o = o == null ? {} : o.length === 16 || o.length === 3 ? { matrix: toMatrix(o) } : o;
    id = this.prefix + (id ?? `item${this.items.length}`);
    if (this.byId.has(id)) {
      let n = 2;
      while (this.byId.has(`${id}~${n}`)) n++;
      id = `${id}~${n}`;
    }
    const it = {
      id,
      model: this._model(m, id, o),
      o,
      xf: this.xf,
      prefix: this.prefix,
      moving: !!(
        moving ||
        (o.at && fnOf(o.at)) ||
        fnOf(o.pose) ||
        o.worldGroups ||
        fnOf(o.move) ||
        fnOf(o.joints) ||
        fnOf(o.state) ||
        fnOf(o.visible) ||
        o.deform ||
        o.groups
      ),
    };
    it.pose = fnOf(moving) || fnOf(o.move) || fnOf(o.at) || fnOf(o.pose);
    it.rest = toMatrix(fnOf(o.at) ? { ...o, at: undefined } : o);
    this.items.push(it);
    this.byId.set(id, it);
    return id;
  }
  /*                                                                                                                          */
  add(id, m, where) {
    return this._item(id, m, where);
  }
  /*                                                                                                   */
  move(id, m, pose, o = {}) {
    if (obj(pose) && pose.length !== 16) {
      o = pose;
      pose = o.at || o.move || o.pose;
    }
    return this._item(id, m, o, pose || true);
  }
  /*                                                      */
  poseOf(id, t = 0) {
    const it = this._find(id);
    return it ? this._world(it, t) || it.rest : I4();
  }
  _find(id, prefix = this.prefix) {
    return this.byId.get(prefix + id) || this.byId.get(id);
  }
  _world(it, t) {
    let m = it.rest;
    if (it.pose) {
      const p = it.pose(t, t / this.duration);
      if (p == null || p === false) return null;
      m = toMatrix(p);
    }
    if (it.o.visible && !it.o.visible(t, t / this.duration)) return null;
    if (it.o.parent != null) {
      const P = this._find(it.o.parent, it.prefix);
      if (!P) {
        const K = CH.stageFind(this, it.o.parent, it.prefix);
        if (K) {
          const km = CH.stageWorld(K, t, it.o.joint);
          return km && A.m4mul(km, m);
        }
        throw new Error(`stage: ${it.id} has unknown parent ${it.o.parent}`);
      }
      let pm = this._world(P, t);
      if (!pm) return null;
      if (it.o.joint) {
        const J = this._joints(P, t)[it.o.joint];
        if (J) pm = A.m4mul(pm, J);
      }
      return A.m4mul(pm, m);
    }
    return it.xf ? A.m4mul(it.xf, m) : m;
  }
  _joints(it, t) {
    const m = Array.isArray(it.model) ? it.model[0] : it.model;
    return G.poseModel(m, (fnOf(it.o.joints) ? it.o.joints(t, t / this.duration) : it.o.joints) || {});
  }
  /*                                                                                  */
  within(where, fn, prefix = '') {
    const f = this.xf,
      p = this.prefix;
    this.xf = f ? A.m4mul(f, toMatrix(where)) : toMatrix(where);
    this.prefix = p + prefix;
    const r = fn(this);
    const back = () => {
      this.xf = f;
      this.prefix = p;
    };
    if (r?.then) return r.finally(back);
    back();
    return r;
  }
  /*                                                                                                                               */
  light(l, o) {
    if (fnOf(l?.at)) {
      const { at, ...base } = l;
      l = (t) => {
        const v = at(t);
        return v ? { ...base, ...v } : null;
      };
    }
    if (typeof l === 'function') this.lamps.push({ fn: l, xf: this.xf, prefix: this.prefix, o: o || {} });
    else this.lamps.push({ l, xf: this.xf, prefix: this.prefix });
    return this;
  }
  /*                                                                                                                                                               */
  effect(e) {
    this.fxs.push({ e, xf: this.xf, prefix: this.prefix });
    return this;
  }
  /*                                                                          */
  weld(a, b, o = {}) {
    if (obj(b)) {
      o = b;
      b = null;
    }
    const { t0 = -1, t1 = this.duration + 1, ...r } = o,
      pts = b ? [a, b] : a;
    return this.effect({
      type: 'weld',
      position: pts[0],
      normal: [0, 1, 0],
      scale: 0.3,
      light: 1,
      spatter: 0.4,
      intensity: 1,
      ...r,
      seam: { ...(b ? { a, b } : { points: pts }), t0, t1 },
    });
  }
  /*                                                                                                          */
  plume(position, direction, o = {}) {
    return this.effect({ type: 'plume', position, direction, radius: 0.3, intensity: 1, ...o });
  }
  /*                                                                                                                 */
  pass(key, factory) {
    this.passes[key] = factory;
    return this;
  }
  /*                                                                  */
  source(s) {
    this.sources.push({ s, xf: this.xf, prefix: this.prefix });
    return this;
  }
  /*                                                                                */
  character(a, b, c) {
    return CH.stageAdd(this, a, b, c);
  }
  _charAdd(I) {
    return CH.stageAdd(this, I);
  }
  /*                                                                   */
  movers(fn) {
    this.raw.push(fn);
    return this;
  }
  /*                                                                  */
  take(r) {
    if (!r || r === this) return this;
    if (Array.isArray(r)) {
      for (const x of r) this.take(x);
      return this;
    }
    if (r.mesh || r.positions) {
      this.add(r.name, r);
      return this;
    }
    r = adapt(this, r) || r;
    if (obj(r.camera) && ['focus', 'sun', 'sky', 'look'].some((k) => r.camera[k] !== undefined)) {
      const { focus, sun, sky, look, ...camera } = r.camera;
      r = {
        focus,
        sun,
        sky,
        look,
        ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)),
        camera,
      };
    }
    for (const s of list(r.statics)) this.add(s);
    for (const s of list(r.instances)) this.add(s);
    for (const s of list(r.movers)) this._item(s, undefined, undefined, true);
    if (typeof r.lights === 'function') this.light(r.lights);
    else for (const l of list(r.lights)) this.light(l);
    if (typeof r.effects === 'function') this.effect(r.effects);
    else for (const e of list(r.effects)) this.effect(e);
    for (const s of [...list(r.sources), ...list(r.fxKit?.sources)]) this.source(s);
    for (const [k, f] of Object.entries(r.passes || {})) this.pass(k, f);
    if (r.createMovers) this.movers(r.createMovers);
    if (r.characters) CH.stageTake(this, r.characters);
    if (r.fxKit === false) this.fxKit = false;
    else if (r.fxKit) {
      const { sources, ...f } = r.fxKit;
      this.fxKit = merge(this.fxKit || {}, f);
    }
    for (const k of [
      'camera',
      'sun',
      'sky',
      'exposure',
      'look',
      'focus',
      'bounds',
      'duration',
      'shadow',
      'moverShadow',
      'grade',
    ])
      if (r[k] !== undefined) (this.over ||= {})[k] = r[k];
    return this;
  }
}
async function run(C, part, name) {
  if (!part) return;
  if (Array.isArray(part)) {
    for (const p of part) await run(C, p);
    return;
  }
  if (part.then) return run(C, await part);
  if (part.shared) {
    const W = await part.shared(C);
    absorb(C, W);
    return;
  }
  if (typeof part === 'function') {
    C.take(await part(C));
    return;
  }
  if (part.module || (part.build && (part.where || part.prefix))) {
    const b = C._base;
    if (part.base) C._base = part.base;
    const mod = part.base ? await part.module() : part.module;
    await C.within(part.where, () => run(C, mod || part.build, part.name || name), part.prefix || '');
    C._base = b;
    return;
  }
  if (part.mesh) {
    C.take(part);
    return;
  }
  if (await runModule(C, part, name, sinkSurfaces)) return;
  const f = part.build || part.default;
  if (typeof f === 'function') C.take(await f(C));
  else if (obj(f)) C.take(f);
  else if (CONTENT.some((k) => k in part) || part.mesh) C.take(part);
  else for (const [k, p] of Object.entries(part)) await run(C, p, k);
}
const CONTENT = [
  'models',
  'raw',
  'statics',
  'instances',
  'movers',
  'lights',
  'effects',
  'sources',
  'passes',
  'createMovers',
  'fxKit',
  'camera',
  'characters',
];
function absorb(C, W) {
  for (const it of W.items) {
    const c = { ...it };
    C.items.push(c);
    C.byId.set(c.id, c);
  }
  C.lamps.push(...W.lamps);
  C.fxs.push(...W.fxs);
  C.sources.push(...W.sources);
  C.raw.push(...W.raw);
  CH.stageAbsorb(C, W);
  Object.assign(C.passes, W.passes);
  if (W.fxKit !== undefined) C.fxKit = merge(C.fxKit || {}, W.fxKit);
  if (W.later) (C.later ||= []).push(...W.later);
  if (W.fx) C.fx = { ...C.fx, ...W.fx };
}

export const part = (url, o = {}) => {
  const base = new URL(url, import.meta.url);
  return { ...o, base, module: () => import(base.href) };
};
/*                                                                                                                 */
export function world(build, info = {}) {
  let p = null;
  return {
    shared: (C) =>
      (p ||= (async () => {
        const W = new Content({
          shot: null,
          id: null,
          duration: C.duration,
          lod: 0,
          layout: C.layout,
          ctx: C.ctx,
          loadBin: C.loadBin,
          W: C.W,
          ...info,
        });
        await run(W, build);
        return W;
      })()),
  };
}

function grow(B, b, m) {
  for (let i = 0; i < 8; i++) {
    const p = A.m4p(m, [b[i & 1 ? 'max' : 'min'][0], b[i & 2 ? 'max' : 'min'][1], b[i & 4 ? 'max' : 'min'][2]]);
    for (let k = 0; k < 3; k++) {
      if (p[k] < B.min[k]) B.min[k] = p[k];
      if (p[k] > B.max[k]) B.max[k] = p[k];
    }
  }
}
const sphere = (B) =>
  B.min[0] > B.max[0]
    ? { center: [0, 0, 0], radius: 50, min: [-30, -30, -30], max: [30, 30, 30], empty: true }
    : {
        center: A.mix(B.min, B.max, 0.5),
        radius: Math.max(0.5, A.len(A.sub(B.max, B.min)) / 2),
        min: B.min,
        max: B.max,
      };
function boundsOf(C, given) {
  if (given)
    return given.min
      ? sphere(given)
      : {
          center: given.center || given.at || [0, 0, 0],
          radius: given.radius,
          min: A.sub(
            given.center || given.at || [0, 0, 0],
            [1, 1, 1].map(() => given.radius * 0.6),
          ),
          max: A.add(
            given.center || given.at || [0, 0, 0],
            [1, 1, 1].map(() => given.radius * 0.6),
          ),
        };
  const B = { min: [1e30, 1e30, 1e30], max: [-1e30, -1e30, -1e30] };
  for (const it of C.items) {
    if (it.o.bounds === false) continue;
    const m = Array.isArray(it.model) ? it.model[0] : it.model,
      b = typeof m === 'string' ? { min: [-5, -5, -5], max: [5, 5, 5] } : m.bounds;
    for (const u of it.moving ? [0, 0.25, 0.5, 0.75, 1] : [0]) {
      const w = C._world(it, u * C.duration);
      if (w) grow(B, b, w);
    }
  }
  CH.stageGrow(C, B, grow);
  return sphere(B);
}
const PTS = ['position', 'center', 'centre', 'end', 'a', 'b', 'from', 'to', 'origin', 'target'],
  DIRS = ['direction', 'dir', 'normal', 'axis', 'up', 'forward'];
const isV = (v) => v && typeof v !== 'string' && v.length === 3 && typeof v[0] === 'number';
function xform(o, m) {
  if (!m) return o;
  o = { ...o };
  for (const k of PTS) if (isV(o[k])) o[k] = A.m4p(m, o[k]);
  for (const k of DIRS) if (isV(o[k])) o[k] = A.norm(A.m4d(m, o[k]));
  if (Array.isArray(o.points)) o.points = o.points.map((p) => A.m4p(m, p));
  if (o.seam) o.seam = Array.isArray(o.seam) ? o.seam.map((p) => A.m4p(m, p)) : xform(o.seam, m);
  return o;
}
function sourceIn(s, m) {
  if (s.world) {
    const { world, ...o } = s;
    return o;
  }
  if (!m) return s;
  const o = xform(s, m);
  const P = (v) => (typeof v === 'function' ? (t) => A.m4p(m, v(t)) : isV(v) ? A.m4p(m, v) : v),
    D = (v) => (typeof v === 'function' ? (t) => A.norm(A.m4d(m, v(t))) : v);
  for (const k of ['at', ...PTS]) if (s[k] != null) o[k] = P(s[k]);
  for (const k of DIRS) if (typeof s[k] === 'function') o[k] = D(s[k]);
  return o;
}

const USED = new Map();
function claim(id, shot, sig) {
  const u = USED.get(id);
  if (!u) {
    USED.set(id, { sig, shot });
    return id;
  }
  if (sig && u.sig === sig) return id;
  const k = `${shot}/${id}`;
  USED.set(k, { sig: null, shot });
  return k;
}
/* 
                                                                          
                                                                                                      
                                                                                    
 */
export function shot(id, def0 = {}) {
  if (obj(id)) {
    def0 = id;
    id = def0.id;
  }
  const { fxKit: wholeFx, ...whole0 } = def0.whole || {};
  const whole = {
    off: 'all',
    keep: ['owner'],
    camera: 'own',
    cut: false,
    ...(def0.skin !== undefined ? { skin: def0.skin } : {}),
    ...whole0,
  };
  const off = [...new Set([...list(whole.off), ...list(def0.off)])];
  whole.off = off.length > 1 ? ['all', ...off.filter((n) => n !== 'all')] : 'all';
  let state = null;
  return {
    id,
    share: [],
    arcs: false,
    whole,
    stage: def0,
    ...(def0.pack || {}),
    async prepare(ctx, p) {
      await setup(ctx);
      if (def0._after) await CH.stageHost();
      const sid = p?.id || id,
        Y = ctx.yard,
        ident = Array.from(Y.matrix).every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9),
        W = ident ? null : Y.matrix;
      const T0 = { ...(ctx.config?.stageConfig || {}), ...(globalThis.__cfg?.stageConfig || {}) },
        tune = merge(merge(T0['*'] || {}, T0[sid] || {}), ctx.tune || {});
      let def = merge(def0, tune);
      const C = new Content({
        id: sid,
        shot: sid,
        duration: def.duration ?? 5,
        lod: def.lod ?? 0,
        layout: def.layout?.LAYOUT ?? def.layout,
        def,
        tune,
        ctx,
        loadBin: ctx.loadBin,
        baseUrl: ctx.baseUrl,
        W,
      });
      C._sunFor = (cam) =>
        LIGHT.lightFor({ id: sid, duration: C.duration, camera: cam, sun: def.sun ?? C.over?.sun, skyKit: true }).sun
          .dir;
      C._claim = (i) => {
        const k = C._find(i)?.id ?? C.prefix + i;
        return ((C.claimed ||= {})[k] ||= claim(k, sid, null));
      };
      if (def.kits) {
        await sinkSurfaces();
        await useKits(C, def.kits);
      }
      await run(C, def.world);
      await run(C, def.parts);
      await run(C, def.build);
      C.take({
        models: def.models,
        instances: def.instances,
        update: def.update,
        lightsAt: def.lightsAt,
        deformers: def.deformers,
        statics: def.statics,
        movers: def.movers,
        lights: def.lights,
        effects: def.effects,
        passes: def.passes,
        sources: def.sources,
      });
      if (def.characters) CH.stageTake(C, def.characters);
      if (C.over) {
        const own = Object.fromEntries(Object.entries(def0).filter(([, v]) => v !== undefined));
        def = merge(merge(C.over, own), tune);
        C.duration = def.duration ?? 5;
      }
      const duration = C.duration;
      const moves = (it, n = 0) =>
        it.moving ||
        (it.o.parent != null && !!CH.stageFind(C, it.o.parent, it.prefix)) ||
        (it.o.parent != null &&
          n < 32 &&
          !!C._find(it.o.parent, it.prefix) &&
          moves(C._find(it.o.parent, it.prefix), n + 1));
      for (const it of C.items) it.moving = moves(it);
      CH.stageAdopt(C);
      const models = {},
        instances = [];
      let sink = false;
      for (const it of C.items) {
        const o = it.o,
          ms = typeof it.model === 'string' ? [] : list(it.model);
        if (ms.length && !ms[0].mesh.indices.length && !lodPrint(ms[0], true)) {
          console.warn(`stage: ${it.id} has no triangles`);
          it.skip = true;
          continue;
        }
        if (!sink && ms.some((m) => m.parts.some(isSink))) sink = true;
        const key = ms.length ? keyOf(ms[0], ms[0].name || it.id) : it.model;
        if (ms.length) models[key] = Array.isArray(it.model) ? it.model : NAMES.get(key);
        for (const q of [].concat(models[key] || [])) lodSeen(q, it);
        let rest = C._world(it, 0);
        for (let k = 1; !rest && k <= 8; k++) rest = C._world(it, (duration * k) / 8);
        rest ||= it.rest;
        const extra = {};
        for (const k in o) if (!OWN.has(k) && o[k] !== undefined && !fnOf(o[k])) extra[k] = o[k];
        if (o.joints && !fnOf(o.joints)) extra.joints = o.joints;
        if (ms.length > 1 && o.lod != null) extra.lod = o.lod;
        else if (!ms.length) extra.lod = o.lod ?? C.lod;
        const matrix = W ? A.m4mul(W, rest) : rest;
        it.eid =
          C.claimed?.[it.id] ||
          claim(
            it.id,
            sid,
            it.moving ? null : key + '|' + Array.from(matrix, (v) => v.toFixed(4)).join() + JSON.stringify(extra),
          );
        instances.push({
          id: it.eid,
          model: key,
          matrix,
          ...extra,
          ...(it.moving ? { moving: true } : { stageStatic: true }),
        });
      }
      if (sink) await sinkSurfaces();
      const live = C.items.filter((i) => !i.skip);
      const bounds = boundsOf(C, def.bounds);
      C.bounds = bounds;
      const cam = cameraKeys(def.camera, duration, bounds, C);
      cam.fovY = cam.keys[Math.floor(cam.keys.length / 2)].fovY;
      C.camera = (t) => cameraAt(cam, t / duration);
      const sky = skyFor(def.sky, def.skyStage ?? def.whole?.skyStage);
      let look = def.look;
      if (obj(look?.over)) {
        const { over, ...l } = look;
        look = { ...over, ...l };
      }
      if (def.grade)
        look = { ...(typeof look === 'string' ? { style: look } : look), grade: { ...look?.grade, ...def.grade } };
      const lit =
        (await LIGHT.lightFor({
          id: sid,
          duration,
          bounds: bounds.empty ? undefined : bounds,
          camera: cam,
          sun: def.sun,
          exposure: def.exposure,
          look,
          sky: sky.stock,
          skyKit: sky.kit !== false,
          focus: def.focus,
          shadow: def.shadow,
          moverShadow: def.moverShadow,
          yard: Y,
          plan: ctx.plan,
          config: ctx.config,
        })) || {};
      const toW = (m) => (W ? A.m4mul(W, m) : m),
        P = (v) => (W ? A.m4p(W, v) : v),
        D = (v) => (W ? A.norm(A.m4d(W, v)) : v);
      let s = {
        name: def.name || sid,
        duration,
        hero: def.hero ?? 0.5,
        animation: { off: true },
        ...(MAT.MATERIAL_SHOT || {}),
        ...lit,
        camera: {
          ...cam,
          keys: cam.keys.map((k) => ({ ...k, position: P(k.position), target: P(k.target), up: D(k.up) })),
        },
      };
      if (MAT.MATERIAL_SHOT?.look) s.look = merge(MAT.MATERIAL_SHOT.look, lit.look || {});
      if (sky.kit !== undefined && s.look?.skyStage === undefined) s.look = { ...s.look, skyStage: sky.kit };
      if (def.subject) s.subject = def.subject;
      if (def.beats) s.beats = def.beats;
      if (def.shot) s = merge(s, def.shot);
      const host = (r, prefix) => {
        const h = r.parent ?? r.on ?? (typeof r.attach === 'string' ? r.attach : null);
        if (h == null) return null;
        const it = C._find(h, prefix);
        if (!it) throw new Error(`stage: unknown parent ${h}`);
        return it;
      };
      const attach = (r, it) => {
        const { parent, on, ...o } = r;
        return { ...o, attach: { id: it.eid, ...(r.joint ? { group: r.joint } : {}) } };
      };
      const lights = [],
        liveL = [],
        effects = [],
        liveE = [];
      C.lamps.forEach((L, i) => {
        const lid = `${sid}:l${i}`;
        if (L.fn) {
          liveL.push((t) =>
            list(L.fn(t, t / duration)).map((l, j) => {
              const it = host(l, L.prefix),
                r = lightOf(l, `${lid}.${j}`);
              return it ? attach(r, it) : xform(r, L.xf ? toW(L.xf) : W);
            }),
          );
          return;
        }
        const it = host(L.l, L.prefix),
          r = lightOf(L.l, lid);
        if (it) lights.push(attach(r, it));
        else lights.push(xform(r, L.xf ? toW(L.xf) : W));
      });
      C.fxs.forEach((E, i) => {
        const eid = `${sid}:f${i}`;
        if (typeof E.e === 'function') {
          liveE.push((t, t0) =>
            list(E.e(t, t / duration)).map((e, j) => {
              const it = host(e, E.prefix),
                r = { id: `${eid}.${j}`, intensity: 1, ...e };
              return it ? attach(r, it) : xform(r, E.xf ? toW(E.xf) : W);
            }),
          );
          return;
        }
        const it = host(E.e, E.prefix),
          r = { id: eid, intensity: 1, ...E.e };
        effects.push(it ? attach(r, it) : xform(r, E.xf ? toW(E.xf) : W));
      });
      for (const [k, f] of Object.entries(C.passes)) addShotFx(sid, 'stage-' + k, f);
      let fxKit = C.fxKit ?? {},
        srcIn = [];
      for (const f of [def0.fxKit, wholeFx, p?.whole?.fxKit, tune.fxKit]) {
        if (f === undefined) continue;
        if (!obj(f)) {
          fxKit = f;
          continue;
        }
        const { sources, ...rest } = f;
        fxKit = merge(fxKit || {}, rest);
        if ((sources && f !== tune.fxKit) || (sources && !srcIn.length)) srcIn.push(...list(sources));
      }
      if (tune.fxKit?.sources) srcIn = list(tune.fxKit.sources);
      const src = [...C.sources, ...srcIn.map((s) => ({ s, xf: null, prefix: '' }))].map(({ s, xf, prefix }) => {
        const h = s.attach ?? s.parent;
        if (h == null) return sourceIn(s, xf ? toW(xf) : W);
        const { parent, ...o } = s,
          it = C._find(typeof h === 'string' ? h : h.id, prefix);
        if (!it) return o;
        return { ...o, attach: typeof h === 'string' ? it.eid : { ...h, id: it.eid } };
      });
      if (obj(fxKit)) {
        fxKit = { ...fxKit };
        if (src.length) fxKit.sources = src;
        else delete fxKit.sources;
        if (!Object.keys(fxKit).length) fxKit = undefined;
      }
      if (p?.whole && p.whole !== whole) delete p.whole.fxKit;
      const movers = live.filter((i) => i.moving);
      const deformers = [],
        dmap = new Map();
      for (const it of movers)
        for (const [k, d0] of list(it.charAdopted ? null : it.o.deform).entries()) {
          const { fn, apply, ...r } = typeof d0 === 'function' ? { fn: d0 } : d0,
            did = `${it.eid}:d${k}`;
          deformers.push({
            kind: 'part',
            ...(r.parts || r.soft ? {} : { group: 'root' }),
            castShadow: true,
            ...r,
            ...CH.stageRequest(it, d0),
            id: did,
            host: it.eid,
          });
          dmap.set(did, fn || apply);
          (globalThis.__l1dfn ||= new Map()).set(did, fn || apply);
        }
      state = { C, movers, liveL, liveE, deformers, dmap, toW, duration };
      const config = merge(merge(LIGHT.LIGHT_CONFIG || {}, MAT.MATERIAL_CONFIG || {}), def.config || {});
      const out = {
        shot: s,
        models,
        instances,
        lights,
        effects,
        ...(fxKit !== undefined ? { fxKit } : {}),
        ...(Object.keys(config).length ? { config } : {}),
        ...(def.fx || C.fx ? { fx: { ...C.fx, ...def.fx } } : {}),
        ...(def.events ? { events: def.events } : {}),
        stageContent: C,
        ...CH.stageOut(C, W, duration),
        ...(def.extra || {}),
      };
      if (LIGHT.attachLight) await LIGHT.attachLight(out, { ...ctx, id: sid, content: C, bounds, camera: cam });
      if (MAT.attachMaterials) await MAT.attachMaterials(out, { ...ctx, id: sid, content: C });
      out.id = sid;
      for (const f of [
        ...(C.later || []),
        ...(C.later?.__lastHook ? [C.later.__lastHook] : []),
        ...(C.later?.__afterHook ? [C.later.__afterHook] : []),
        ...list(def.extend),
      ]) {
        const r = await f(out, ctx, C);
        if (obj(r)) Object.assign(out, r);
      }
      return out;
    },
    async createMovers(x) {
      const { C, movers, liveL, liveE, deformers, dmap, toW, duration } = state;
      const more = (await Promise.all(C.raw.map((f) => f({ ...x, content: C })))).filter(Boolean);
      if (!movers.length && !liveL.length && !liveE.length && !more.length) return null;
      const own = {
        drives: movers.map((i) => i.eid),
        deformers,
        update(f, out) {
          const t = f.local,
            u = t / duration;
          for (const it of movers) {
            const m = C._world(it, t);
            if (!m) {
              out.hide(it.eid);
              continue;
            }
            out.setMatrix(it.eid, null, toW(m));
            const o = it.o;
            if (fnOf(o.joints)) {
              const J = o.joints(t, u);
              if (it.rig) {
                const Q = G.poseModel(it.rig, J);
                for (const g in Q) if (g !== 'root') out.setMatrix(it.eid, g, A.m4mul(toW(m), Q[g]));
              } else out.setJoints(it.eid, J);
            }
            if (o.worldGroups) {
              const Q = o.worldGroups(t);
              for (const g in Q) out.setMatrix(it.eid, g, toW(it.xf ? A.m4mul(it.xf, Q[g]) : Q[g]));
            }
            if (o.groups) {
              const Q = o.groups(t, u);
              for (const g in Q) out.setMatrix(it.eid, g, A.m4mul(toW(m), toMatrix(Q[g])));
            }
            if (fnOf(o.state)) out.setState(it.eid, o.state(t, u));
          }
        },
        deform(did, f, pts, fr, info) {
          if (!info) return { rest: true };
          const d = dmap.get(did);
          if (!d) return { rest: true };
          const r = d(f.local, pts, info.rest, info);
          return r === undefined ? true : typeof r === 'number' ? { squeeze: r } : r;
        },
      };
      for (const it of movers) {
        const m = Array.isArray(it.model) ? it.model[0] : it.model;
        if (fnOf(it.o.joints) && m.joints?.length) it.rig = m;
      }
      if (liveL.length) own.lights = (f) => liveL.flatMap((l) => l(f.local));
      if (liveE.length) own.effects = (f) => liveE.flatMap((e) => e(f.local));
      return more.length ? joinMovers([own, ...more]) : own;
    },
  };
}
function joinMovers(M) {
  const own = new Map();
  for (const m of M) for (const d of list(m.deformers)) own.set(d.id, m);
  const all = (k) => M.flatMap((m) => list(m[k]));
  const o = {
    ...Object.assign({}, ...M.slice().reverse()),
    models: Object.assign({}, ...M.map((m) => m.models || {})),
    instances: all('instances'),
    drives: all('drives'),
    deformers: all('deformers'),
    events: all('events'),
    passes: all('passes'),
    emitters: all('emitters'),
    takes: all('takes'),
    replaces: all('replaces'),
    characters: all('characters'),
    update(f, out) {
      for (const m of M) m.update?.(f, out);
    },
    deform: (id, ...a) => own.get(id)?.deform?.(id, ...a) ?? false,
  };
  for (const k of ['lights', 'effects']) if (M.some((m) => m[k])) o[k] = (f) => M.flatMap((m) => m[k]?.(f) || []);
  return o;
}
/*                                                                                            */
export async function lightPlain(q, ctx) {
  await setup(ctx);
  if (
    Object.values(q.models || {})
      .flat()
      .some((m) => m?.parts?.some?.(isSink))
  )
    await sinkSurfaces();
  if (q.stageLight !== false && q.shot?.stageLight !== false && q.shot?.camera?.keys?.length)
    await LIGHT.attachLight?.(q, ctx);
  if (q.shot?.stageLight === false) delete q.shot.stageLight;
}
/*                                                                                                                           */
export function shareStatics(asm, film) {
  const seen = new Map(),
    out = [];
  for (const i of asm.instances) {
    if (!i.stageStatic) {
      out.push(i);
      continue;
    }
    const s = seen.get(i.id);
    if (s && s.model === i.model) {
      s.shots = [...new Set([...s.shots, ...i.shots])];
      continue;
    }
    const c = { ...i };
    delete c.stageStatic;
    seen.set(i.id, c);
    out.push(c);
  }
  const ids = film.shots.map((s) => s.id);
  asm.instances = out.map((i) =>
    i.shots && seen.get(i.id) === i && ids.every((k) => i.shots.includes(k)) ? (({ shots, ...r }) => r)(i) : i,
  );
  const marks = [];
  for (const i of asm.instances) {
    const m = Array.isArray(asm.models[i.model]) ? asm.models[i.model][0] : asm.models[i.model];
    if (!m?.bounds || !i.matrix || i.moving) continue;
    const B = { min: [1e30, 1e30, 1e30], max: [-1e30, -1e30, -1e30] };
    grow(B, m.bounds, i.matrix);
    const s = sphere(B);
    marks.push({ name: i.id, position: s.center, radius: s.radius });
  }
  if (marks.length && !asm.landmarks) asm.landmarks = marks.sort((a, b) => b.radius - a.radius).slice(0, 6);
  return asm;
}
