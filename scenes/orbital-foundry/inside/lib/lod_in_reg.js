import { OPTS } from './lod_in_cfg.js';
const G = globalThis;
export const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
function readCfg() {
  const T = G.__cfg || {};
  let c = T.lod ?? T.config?.lod;
  if (c == null || c === true) c = {};
  if (c === false || c === 0 || c === 'off') c = { on: false };
  c = { ...OPTS, ...c };
  c.on = !(c.on === false || c.dense === false || c.off === true || c.enabled === false || T.dense === false);
  c.error = c.error > 0 ? +c.error : 1;
  c.force = c.force ?? T.lodForce ?? null;
  return c;
}
export const R = (G[Symbol.for('of.lodin')] ||= {
  cfg: readCfg(),
  recs: new WeakMap(),
  bays: new Map(),
  warnings: [],
  sys: null,
  capture: null,
  q: null,
});
export function warn(m, e) {
  const s = `lod-in: ${m}${e ? ': ' + (e.message || e) : ''}`;
  if (R.warnings.length < 40 && !R.warnings.includes(s)) {
    R.warnings.push(s);
    console.warn(s);
  }
}
const isObj = (o) => o && typeof o === 'object';
/*                                      */
export function recOf(o, make) {
  if (!isObj(o)) return null;
  let r = R.recs.get(o);
  if (!r && make) R.recs.set(o, (r = { src: [], parts: [], names: new Set(), mats: null }));
  return r || null;
}
export const srcs = (d) =>
  !d
    ? []
    : Array.isArray(d) &&
        !(
          d[0] &&
          (d[0].positions ||
            d[0].idx ||
            (d[0].v && d[0].i) ||
            (d[0].mesh?.positions && d[0].parts) ||
            (d[0].error != null && d[0].build))
        )
      ? d.filter(Boolean)
      : [d];
const own = (o) => {
  const s = srcs(o?.dense).slice();
  if (o?.l2 && isObj(o.l2)) s.push(fromL2(o.l2));
  return s;
};
/*                                                                                */
export function fromL2(l2) {
  if (!l2.levels) return l2;
  const L = list(l2.levels)
    .filter(Boolean)
    .map((l, i, a) => ({
      ...(typeof l === 'function' ? { build: l } : l),
      e: +(l?.error ?? 0.004 / (i + 1)) || 0.004,
    }));
  const { levels, tris, ...o } = l2,
    T = [].concat(tris ?? []);
  return {
    ...o,
    l2: true,
    farError: l2.farError ?? L[0]?.e,
    levels: L.map((l, i) => ({
      ...l,
      tris: l.tris ?? l.triangles ?? (T.length === L.length ? T[i] : i === L.length - 1 ? T[T.length - 1] : undefined),
      error: i + 1 < L.length ? L[i + 1].e : 0,
    })).reverse(),
  };
}
const hasOwn = (o) =>
  isObj(o) &&
  (o.dense ||
    (o.l2 && isObj(o.l2)) ||
    R.recs.has(o) ||
    (Array.isArray(o.parts) && o.parts.some((p) => p && (p.dense || (p.l2 && isObj(p.l2))))));

function attach(target, rec, pick) {
  if (!isObj(target)) return;
  const r = recOf(target, true);
  if (rec.name) r.names.add(String(rec.name));
  const cache = (rec.__c ||= []);
  const get = (k) => (cache[k] ??= rec.levels[k].build ? rec.levels[k].build() : rec.levels[k]);
  const { coarse, levels, name, ...o } = rec;
  r.src.push(
    fromL2({
      ...o,
      name,
      levels: list(levels).map((l, k) => ({
        error: l?.error,
        top: l?.top,
        tris: l?.tris ?? l?.triangles,
        build: () => {
          const v = get(k);
          return v && pick ? pick(v) : v;
        },
      })),
    }),
  );
}
const modelsOf = (S) =>
  Array.isArray(S.models) ? Object.fromEntries(S.models.map((m) => [m.name, m])) : S.models || {};
const isSet = (S) =>
  isObj(S) && !S.positions && !S.mesh?.positions && (S.models || S.movers || S.meshes || S.deformers);
function attachAny(c, rec, pick) {
  if (Array.isArray(c))
    return c.forEach((x, i) =>
      attachAny(x, rec, (v) => {
        v = pick(v);
        return Array.isArray(v) ? (x?.name && v.find((y) => y?.name === x.name)) || v[i] : v;
      }),
    );
  if (!isObj(c)) return;
  if (isSet(c)) {
    const M = modelsOf(c),
      keys = Object.keys(M);
    keys.forEach((k, i) =>
      attachAny(M[k], rec, (v) => {
        v = pick(v);
        if (!v) return null;
        if (!isSet(v)) return keys.length === 1 ? v : null;
        const N = modelsOf(v);
        return N[k] ?? Object.values(N)[i];
      }),
    );
    for (const f of ['meshes', 'deformers'])
      list(c[f]).forEach((x, i) =>
        attachAny(x, rec, (v) => {
          v = pick(v);
          const L = list(v?.[f]);
          return (x?.name && L.find((y) => y?.name === x.name)) || L[i];
        }),
      );
    return;
  }
  if (c.model && !c.positions && !c.mesh)
    return attachAny(c.model, rec, (v) => {
      v = pick(v);
      return v?.model && !v.positions ? v.model : v;
    });
  attach(c, rec, pick);
}
const direct = (r) =>
  r.dense || r.src || r.source || (r.displace || r.refine || r.chunks || r.build || r.instances ? r : null);
export function directOf(r) {
  const d = direct(r);
  if (!d) return null;
  const { coarse, levels, range, center, radius, first, dense, src, source, ...o } = r;
  if (d === r) {
    if (!levels?.length) return o;
    return r;
  }
  return typeof d === 'object' && !Array.isArray(d) ? { ...o, ...d } : d;
}
function modelHook(rec) {
  if (!R.cfg.on) return rec.coarse;
  const d = directOf(rec);
  if (d) {
    const put = (c) => {
      if (Array.isArray(c)) return c.forEach(put);
      if (!isObj(c)) return;
      if (isSet(c)) return [...Object.values(modelsOf(c)), ...list(c.meshes)].forEach(put);
      if (c.model && !c.positions && !c.mesh) return put(c.model);
      const r = recOf(c, true);
      r.src.push(...srcs(d));
      if (rec.name) r.names.add(String(rec.name));
    };
    put(rec.coarse);
    return rec.coarse;
  }
  attachAny(rec.coarse, rec, (v) => v);
  return rec.coarse;
}

const matName = (m) => (typeof m === 'string' ? m : m?.base || m?.mat || m?.name || m?.kind || '');
let cur = null;
export const prepping = (m) => {
    cur = m;
  },
  src = () => cur;
export let inner = false;
export function wrap(model, f) {
  inner = true;
  let o;
  try {
    o = f();
  } finally {
    inner = false;
  }
  return carriedModel(Array.isArray(model) ? model.find(Boolean) : model, o);
}
/*                                                                                   */
export function carried(model, ms) {
  ms = list(ms);
  let k = 0,
    vo = 0,
    r = null;
  for (const pm of ms) {
    const s = pm.__src;
    if (s && hasOwn(s)) {
      r ||= recOf(model, true);
      const from = k,
        to = k + pm.parts.length,
        whole = ms.length === 1;
      const wrap = (x) => (whole ? x : { __wrap: x, __range: [from, to], __v0: vo });
      const o = recOf(s);
      r.src.push(...own(s).map(wrap), ...(o?.src || []).map(wrap));
      if (o) for (const n of o.names) r.names.add(n);
      pm.parts.forEach((p, i) => {
        for (const x of own(p)) r.parts.push([from + i, x]);
      });
      if (o) for (const [i, x] of o.parts) r.parts.push([from + i, x]);
    }
    if (s?.name && ms.length === 1) (r ||= recOf(model, true)).names.add(String(s.name));
    k += pm.parts.length;
    vo += pm.n;
  }
  if (r || ms.some((pm) => pm.__src)) {
    r ||= recOf(model, true);
    r.mats = ms.flatMap((pm) => pm.parts.map((p) => matName(p.mat)));
  }
  return model;
}
export function carriedModel(src, out) {
  if (!isObj(src) || !isObj(out) || src === out || !src.mesh) return out;
  const o = recOf(src);
  if (o) R.recs.set(out, o);
  if (src.parts?.some((p) => p?.mat)) recOf(out, true).mats = src.parts.map((p) => matName(p.mat));
  return out;
}
export function swept(spec, out) {
  if (hasOwn(spec)) {
    const o = recOf(spec),
      r = recOf(out, true);
    r.src.push(...own(spec), ...(o?.src || []));
    if (o) for (const n of o.names) r.names.add(n);
  }
  return out;
}
export function emitted(S) {
  for (const it of S.items) {
    const m = S.models[it.key];
    if (!isObj(m)) continue;
    const r = recOf(m, true);
    r.names.add(it.name);
    r.names.add(
      String(it.key)
        .replace(/^[^:]*:/, '')
        .replace(/\d+$/, ''),
    );
  }
}
/*                                                           */
export function sourcesOf(m) {
  const out = [],
    r = recOf(m);
  for (const s of [...own(m), ...(r?.src || [])]) out.push({ part: -1, src: s });
  (m.parts || []).forEach((p, i) => {
    for (const s of own(p)) out.push({ part: i, src: s });
  });
  for (const [i, s] of r?.parts || []) out.push({ part: i, src: s });
  return out;
}

export function bayModel(model, D, name) {
  const recs = [...(D.__lod || []), ...(D.l2 || [])];
  if (D.dense) recs.push({ name: 'bay', whole: true, src: D.dense });
  R.bays.set(name || model.name, { D, recs });
  return model;
}
const api = (G.__lod = Object.assign(G.__lod || {}, {
  version: 6,
  inside: true,
  cfg: R.cfg,
  gpu: true,
  model: modelHook,
  bay: (device, D, W) => (R.cfg.on && R.bayGpu ? R.bayGpu(device, D, W) : null),
  attach(target, src) {
    recOf(target, true).src.push(...srcs(src));
    return target;
  },
  stats: (full) => (R.sys ? R.sys.stats(full) : { on: R.cfg.on, units: 0, warnings: R.warnings }),
  list: () => R.sys?.list() || [],
  set(o) {
    Object.assign(R.cfg, o);
    R.sys?.dirty();
    return R.cfg;
  },
  lift: (enc, on = true) => !!(on ? R.sys?.lift?.on(enc) : R.sys?.lift?.off(enc)),
  hold: (on) => R.sys?.hold?.(on),
  settle: () => (R.sys?.settle ? R.sys.settle() : Promise.resolve(0)),
}));
Object.defineProperty(api, 'pending', { configurable: true, enumerable: true, get: () => R.sys?.pending?.() || 0 });

if (R.cfg.on && R.cfg.gpu !== false) {
  const S = (G.__l2gpu ||= { use: null, used: 0, kept: 0 });
  S.use ||= (D, cpu) => {
    const d = cpu.displace || {};
    if (
      !D.expr ||
      d.layers ||
      d.height ||
      d.map ||
      d.cpu === true ||
      (D.needs || []).some((n) => !/^(p|n|uv|edge|mask|ao|extra|ext|seed|kind|ex|aux|k)$/.test(n))
    )
      return null;
    const depth = D.depth || cpu.reach || cpu.farError || 0.005,
      cv = typeof D.cavity === 'number' ? D.cavity : typeof d.cavity === 'number' ? d.cavity : d.ao ? 0.3 : undefined;
    return {
      ...cpu,
      displace: {
        ...d,
        lib: D.lib || '',
        wgsl: String(D.expr),
        depth,
        edge: D.edge ?? d.edge,
        smooth: D.smooth ?? d.smooth,
        gcav: cv,
        params: D.params ?? d.params,
        gpu: true,
      },
    };
  };
}
export { api };
