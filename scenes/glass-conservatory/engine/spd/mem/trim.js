import { buffer } from '../../gpu.js';
import { packVertices, VF } from '../../perf/vertex.js';
import { PERF } from '../../perf/config.js';
import { valid } from '../../perf/prepare.js';

export const trimOn = (r) => !!(r?.opts?.tune?.spd_trim ?? 1) && !!(r?.opts?.tune?.j8 ?? 1);
const MIN_SAVE = 64 << 10;
const WIDTH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };
const state = new WeakMap();

const texBytes = (t) => {
  const bpp = /32float|32uint|32sint/.test(t.format)
    ? /^rgba/.test(t.format)
      ? 16
      : /^rg/.test(t.format)
        ? 8
        : 4
    : /16float/.test(t.format)
      ? /^rgba/.test(t.format)
        ? 8
        : /^rg/.test(t.format)
          ? 4
          : 2
      : 4;
  return t.width * t.height * t.depthOrArrayLayers * bpp * (t.mipLevelCount > 1 ? 4 / 3 : 1);
};
const texsOf = (m, out) => {
  if (m) for (const t of [m.tex0, m.tex1]) if (t && t.destroy && t.width) out.add(t);
  return out;
};

export function usedVertices(o) {
  const g = o.geometry,
    m = o.material,
    I = g?.index;
  if (!I || !g.position || !g.normal || !m || o.vtail || o.gs || o.dlod || o.j8new) return 0;
  if (
    o.dynamic ||
    o.dynamicShadow ||
    o.dynShadow ||
    o.soft ||
    o.skin ||
    g.skin ||
    o.ownPipeline ||
    o.vertexWgsl ||
    m.vertexWgsl ||
    o.liveLod
  )
    return 0;
  const n = o.instances ? o.instances.length / 16 : 1;
  if (n > 1 || o.instCount > 1 || I.length >= 3 * PERF.minTris || o.indexCount !== I.length) return 0;
  if (o.perf && valid(o.perf, g, o.instCount)) return 0;
  const nv = g.position.length / 3;
  if (o.vb.size !== Math.max(16, nv * VF * 4)) return 0;
  let top = 0;
  for (let i = 0; i < I.length; i++) if (I[i] > top) top = I[i];
  const keep = top + 1;
  return (nv - keep) * VF * 4 >= MIN_SAVE ? keep : 0;
}

function cut(r, o, S) {
  const keep = usedVertices(o);
  if (!keep) return;
  const g = o.geometry,
    head = {};
  for (const k in WIDTH)
    if (g[k]) head[k] = g[k].subarray ? g[k].subarray(0, keep * WIDTH[k]) : g[k].slice(0, keep * WIDTH[k]);
  const vb = buffer(r.device, packVertices(head), o.vb.usage, o.name);
  S.verts += o.vb.size - vb.size;
  S.meshes++;
  o.vb.destroy();
  o.vb = vb;
}

export function watchTrim(engine, r) {
  if (!trimOn(r) || state.has(r) || !r?.addObject) return;
  const S = { stock: new Set(), bound: new Set(), verts: 0, meshes: 0, tex: 0, views: 0, freed: [] };
  state.set(r, S);
  r.spdTrim = S;
  for (const k in engine.mats || {}) texsOf(engine.mats[k], S.stock);
  const add = r.addObject;
  r.addObject = function (o) {
    const obj = add.call(this, o);
    if (obj && this === r) {
      texsOf(obj.material, S.bound);
      try {
        cut(r, obj, S);
      } catch (e) {
        console.warn('spd trim:', e?.message || e);
      }
    }
    return obj;
  };
}

const mb = (b) => (b / 1048576).toFixed(1);

function dropViews(engine, r, S) {
  const drop = (t) => {
    if (t?.destroy) {
      S.views += texBytes(t);
      t.destroy();
    }
  };
  const C = r._alt?.cache;
  if (C) {
    for (const G of C.values()) {
      for (const t of G.g || []) drop(t);
      drop(G.z);
    }
    C.clear();
  }
  const K = engine.canopy,
    main = r.w + 'x' + r.h;
  if (K?.vis instanceof Map)
    for (const [k, v] of K.vis)
      if (k !== main && v?.t) {
        drop(v.t);
        K.vis.delete(k);
        if (K.cur === v) K.cur = null;
      }
}

export function finishTrim(engine, r) {
  const S = state.get(r);
  if (!S) return;
  try {
    const live = new Set(S.bound);
    for (const k in engine.mats || {}) texsOf(engine.mats[k], live);
    for (const o of r.objects) texsOf(o.material, live);
    for (const L of Object.values(engine.objectsByGen || {})) for (const o of L) texsOf(o?.material, live);
    for (const m of engine.modules || []) for (const o of m.res?.objects || []) texsOf(o?.material, live);
    for (const p of engine.parts || []) texsOf(p?.material, live);
    for (const t of S.stock)
      if (!live.has(t)) {
        S.tex += texBytes(t);
        S.freed.push(t.label || 'texture');
        t.destroy();
      }
    S.stock.clear();
    S.bound.clear();
    const render = r.render;
    let done = false;
    r.render = function (...a) {
      r.render = render;
      const out = render.apply(this, a);
      if (done) return out;
      done = true;
      try {
        dropViews(engine, r, S);
        engine.loadLog?.push(`spd.trim: ${mb(S.views)} MB capture targets`);
      } catch (e) {
        console.warn('spd trim:', e?.message || e);
      }
      return out;
    };
  } catch (e) {
    console.warn('spd trim:', e?.message || e);
  }
  engine.loadLog?.push(`spd.trim: ${mb(S.verts)} MB vertices in ${S.meshes} meshes, ${mb(S.tex)} MB replaced textures`);
}
