import { vkc, vkcFetch } from './vkc.js';

//   params?   -> { name: {value, min, max} }   exposed as set-lod.<site>_<name>
import SITES, * as CFG from './sites.js';
import * as CH from './charts.js';
import { unpackSource } from './source.js';
import { decodeSource } from './decode.js';
import { createRuntime } from './runtime.js';

export const order = 16;
export const liveSun = true;
export const params = {
  on: { value: 1, min: 0, max: 1 },
  strength: { value: 1, min: 0, max: 3 },
  error: { value: 1, min: 0.05, max: 16 },
  debug: { value: 0, min: 0, max: 4 },
};

for (const n of Object.keys(SITES)) params[n] ??= { value: 1, min: 0, max: 3 };
for (const [k, v] of Object.entries(CFG.DEFAULTS || {})) if (params[k] && Number.isFinite(v)) params[k].value = v;
for (const [n, m] of Object.entries(SITES))
  for (const [k, v] of Object.entries(m.params || {})) params[`${n}_${k}`] = v;

const cap = { E: null, parts: {}, groups: new WeakMap(), bufs: new WeakMap() };
const WATCH = /^(terrain|set-ground|set-rock|set-harbour|set-skerry)/;
function watch(E, p, ctx) {
  cap.E = E;
  cap.parts[p.name] = { p, ctx };
  if (!WATCH.test(p.name)) return;
  const bg0 = ctx.bindGroup,
    bf0 = ctx.buffer;
  ctx.bindGroup = (entries, o) => {
    const r = bg0(entries, o);
    try {
      cap.groups.set(r.group, entries);
    } catch {}
    return r;
  };
  ctx.buffer = (data, usage, label) => {
    const b = bf0(data, usage, label);
    if (data && typeof data !== 'number' && /vertex|index/.test(String(usage))) cap.bufs.set(b, data);
    return b;
  };
}
{
  const L = globalThis.__vkLoad;
  if (L && L.watchable && !L.rec)
    L.watch = (E, p, ctx) => {
      try {
        watch(E, p, ctx);
      } catch (e) {
        console.warn('set-lod capture: ' + e);
      }
    };
  else if (L) {
    const prev = L.rec;
    L.rec = {
      ...(prev || {}),
      part(E, p, ctx) {
        try {
          watch(E, p, ctx);
        } catch (e) {
          console.warn('set-lod capture: ' + e);
        }
        prev?.part?.(E, p, ctx);
      },
    };
  }
  globalThis.__vkLodWatch = watch;
}

const inflate = (b) =>
  new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();

export async function init(ctx) {
  const E = cap.E;
  if (!E) {
    ctx.warn('set-lod: engine not reachable; left off');
    return {};
  }
  if (ctx.options?.lod === false || ctx.options?.lod === 'false' || ctx.options?.lod === 0) return {};
  const root = new URL('../../', ctx.url('index.js')).href;
  const state = { on: true };
  const swaps = [],
    extra = [],
    sites = {},
    errors = [];
  const isMain = (v) => v.kind === 'main' && !v.bake && !v.fixed;
  const find = (owner, label) => E.draws.find((d) => d.owner === owner && d.label === label) || null;
  const draws = (owner) => E.draws.filter((d) => !owner || d.owner === owner);
  async function mesh(d) {
    const rec = { vb: null, ib: null, fmt: 'uint32', count: 0, first: 0, indexed: false };
    const pass = new Proxy(
      {},
      {
        get: (_, k) =>
          ({
            setVertexBuffer: (s, b) => {
              if (s === 0) rec.vb = b;
            },
            setIndexBuffer: (b, f) => {
              rec.ib = b;
              rec.fmt = f;
            },
            drawIndexed: (n, _i, f) => {
              rec.count = n;
              rec.first = f || 0;
              rec.indexed = true;
            },
            draw: (n) => {
              rec.count = n;
            },
          })[k] || (() => {}),
      },
    );
    const c = ctx.camera(0).position;
    (d.__orig || d.draw)(pass, { kind: 'main', key: 'main', camPos: c, lodEye: c, lodScale: 1, planes: [] }, E.F);
    const get = async (b) => {
      if (!b) return null;
      const a = cap.bufs.get(b);
      if (a && a.buffer) return a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength);
      return (await ctx.readBuffer(b, b.size, Uint8Array)).buffer;
    };
    const vertices = await get(rec.vb),
      ib = await get(rec.ib);
    let indices = ib ? (rec.fmt === 'uint16' ? Uint32Array.from(new Uint16Array(ib)) : new Uint32Array(ib)) : null;
    if (indices) indices = indices.subarray(rec.first, rec.first + rec.count);
    return { vertices, indices, count: rec.count, stride: d.buffers?.[0]?.arrayStride, layout: d.buffers?.[0] };
  }
  const entries = (d, i = 0) => cap.groups.get(d.bindGroups?.[i]) || null;
  async function replace(d, o = {}) {
    const owner = cap.parts[d.owner]?.p,
      { keepOriginal, vkFail, ...rest } = o;
    const desc = {
      code: d.code,
      vs: d.vs,
      fs: d.fs,
      layouts: d.layouts,
      bindGroups: d.bindGroups,
      buffers: d.buffers,
      order: d.order,
      contactClass: d.contactClass ?? 'ground',
      alpha: d.alpha,
      cutoff: d.cutoff,
      constants: d.constants,
      noise: d.noise,
      shim: d.shim,
      cull: 'none',
      ...rest,
      shadow: false,
      reflect: false,
      bake: false,
    };
    desc.vsShadow = undefined;
    desc.fsShadow = undefined;
    desc.drawShadow = undefined;
    const vkL = globalThis.__vkL2?.lod,
      vkP = E.pipeline({ ...desc, label: `${d.owner}/${d.label}` }, owner?.wgsl || '');
    const pipes = vkL
      ? vkL.hold(vkP, (e) => {
          d.visible = vis0;
          nd.remove();
          const i = swaps.findIndex((s) => s.nd === nd);
          if (i >= 0) swaps.splice(i, 1);
          if (o.vkFail) o.vkFail(e);
          else ctx.warn(`lod ${d.label}: ${e?.message || e}`);
        })
      : await vkP;
    const active = (v) =>
      state.on &&
      isMain(v) &&
      !E.disabled?.has(ctx.name) &&
      !E.skip?.has(ctx.name) &&
      !(keepOriginal && keepOriginal(v));
    const vis0 = d.visible,
      vis1 = o.visible;
    const nd = ctx.addDraw({
      ...desc,
      label: rest.label || `${d.label}-lod`,
      pipelines: pipes,
      visible: (v) => active(v) && (!vis0 || vis0(v)) && (!vis1 || vis1(v)),
    });
    d.__orig ||= d.draw;
    d.visible = (v) => !active(v) && (!vis0 || vis0(v));
    swaps.push({ d, nd, vis0 });
    if (!vkL) await nd.ready;
    return nd;
  }
  function add(o) {
    const vis1 = o.visible;
    const nd = ctx.addDraw({
      shadow: false,
      reflect: false,
      bake: false,
      contactClass: 'ground',
      ...o,
      visible: (v) => state.on && !v.bake && (!vis1 || vis1(v)),
    });
    if (globalThis.__vkL2?.lod && o.pipelines?.then) nd.vkHeld = true;
    extra.push(nd);
    return nd;
  }
  let chartsP = null;
  const charts = () =>
    (chartsP ||= (async () => {
      const out = [];
      try {
        if (find('terrain', 'shore-formation'))
          out.push(CH.parseFormation(await inflate(await ctx.load(root + CH.FORM_DIR + 'form.bin'))));
      } catch (e) {
        ctx.warn('set-lod formation: ' + e.message);
      }
      try {
        if (ctx.has('set-ground'))
          for (const m of await ctx.loadJSON(root + CH.GROUND_DIR + 'ground.json'))
            out.push(CH.parsePatch(m, await ctx.load(root + CH.GROUND_DIR + m.name + '.bin')));
      } catch (e) {
        ctx.warn('set-lod ground: ' + e.message);
      }
      return out;
    })());
  const bitmap = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('missing ' + url);
    return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  };
  const makeEnv = (name, mod = {}) => {
    const rel = (r) => `${name}/${r}`,
      P = {};
    for (const k of Object.keys(mod.params || {}))
      Object.defineProperty(P, k, { enumerable: true, get: () => ctx.params[`${name}_${k}`] });
    const env = {
      name,
      ctx,
      E,
      device: ctx.device,
      stage: ctx.layout.stage || globalThis.__vkStage,
      sun: Array.from(E.sun),
      knobs: ctx.params,
      params: P,
      state,
      url: (r) => ctx.url(rel(r)),
      load: (r) => ctx.load(rel(r)),
      loadJSON: (r) => ctx.loadJSON(rel(r)),
      loadText: (r) => ctx.loadText(rel(r)),
      bitmap: (r) => bitmap(ctx.url(rel(r))),
      rootUrl: (r) => root + r,
      rootBitmap: (r) => bitmap(root + r),
      find,
      draws,
      mesh,
      entries,
      replace,
      add,
      charts,
      sampleGrid: CH.sampleGrid,
      partCtx: (n) => cap.parts[n]?.ctx,
    };
    return env;
  };
  const only = ctx.options?.lodSites ? String(ctx.options.lodSites).split(',') : null;
  const t0 = performance.now(),
    times = {},
    sources = [];
  const guard = async (name, fn) => {
    const n0 = swaps.length,
      e0 = extra.length,
      t = performance.now();
    try {
      const api = await fn();
      if (api) sites[name] = api;
    } catch (e) {
      errors.push(`${name}: ${e?.message || e}`);
      ctx.warn(`set-lod ${name} off: ${e?.stack || e}`);
      for (const s of swaps.splice(n0)) {
        s.d.visible = s.vis0;
        s.nd.remove();
      }
      for (const d of extra.splice(e0)) d.remove();
    }
    times[name] = Math.round(performance.now() - t);
  };
  const ahead = {};
  if (ctx.options?.lodWorkers !== false)
    for (const [name, mod] of Object.entries(SITES)) {
      if ((only && !only.includes(name)) || mod.source || mod.init) continue;
      const rel = (r) => `${name}/${r}`;
      ahead[name] = (async () =>
        Promise.all(
          (await ctx.loadJSON(rel('data/index.json'))).map((f) => decodeSource(ctx.load(rel('data/' + f)))),
        ))();
      ahead[name].catch(() => {});
    }
  for (const [name, mod] of Object.entries(SITES)) {
    if (only && !only.includes(name)) continue;
    const env = makeEnv(name, mod);
    await guard(name, async () => {
      let list = [];
      if (mod.source) list = (await mod.source(env)) || [];
      else if (!mod.init && ahead[name]) list = await ahead[name];
      else if (!mod.init) {
        const idx = await env.loadJSON('data/index.json');
        list = await Promise.all(idx.map(async (f) => unpackSource(await vkc(await env.load('data/' + f)))));
      }
      for (const s of list) sources.push({ ...s, site: name });
      return mod.init ? mod.init(env) : null;
    });
  }
  if (sources.length)
    await guard('runtime', async () => {
      const rt = await createRuntime(makeEnv('runtime'), sources);
      for (const r of rt?.charts || []) {
        const site = sources.find((q) => q.chart === r.name)?.site;
        if (!site || typeof r.update !== 'function') continue;
        const up = r.update.bind(r);
        r.update = (V) => {
          const m = (ctx.params[site] ?? 1) * (CFG.TRIM?.[site] ?? 1);
          return up(m === 1 ? V : { ...V, k: V.k * Math.max(0, m) });
        };
      }
      return rt;
    });
  cap.bufs = new WeakMap();
  sources.length = 0;
  await Promise.all(extra.filter((d) => !d.vkHeld).map((d) => d.ready));
  const total = Math.round(performance.now() - t0);
  const setOn = (on) => {
    if (state.on !== on) {
      state.on = on;
      if (extra.some((d) => d.shadow)) ctx.invalidateShadows();
    }
  };
  const api = {
    update(F, enc) {
      if (!F.main || F.bake) return;
      setOn(ctx.params.on > 0.5);
      if (!state.on) return;
      for (const n in sites) sites[n].update?.(F, enc);
    },
    onParam(k, v) {
      for (const n in sites) if (k.startsWith(n + '_')) sites[n].onParam?.(k.slice(n.length + 1), v);
    },
    stats: () => ({
      ms: total,
      times,
      errors,
      replaced: swaps.map((s) => s.d.name),
      ...Object.fromEntries(Object.entries(sites).map(([n, s]) => [n, s.stats?.() || {}])),
    }),
    dispose() {
      for (const n in sites) sites[n].dispose?.();
    },
    sites,
    setOn,
  };
  globalThis.__vkLod = api;
  return api;
}
