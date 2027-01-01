import * as vkLB from './dspeed-load/boot.js';

import * as VKLOAD from './load/index.js';
import { mountHost } from './shell/host.js';
import { budgetBegin, attachBudget, budgetReady } from './budget/index.js';
import { createInspectPacker, readBuffer, readTexture, runInChunks } from './shell/gpu.js';
import { rng } from './shell/params.js';
import { makeView, normalizeCamera } from './shell/math.js';
import { GPU } from './gpu.js';
import { slim } from './defer/wgslkit.js';
import * as M from './math.js';
import { FO, FRAME_FLOATS, VIEW_KIND } from './frame.js';
import { CORE_WGSL, NOISE_WGSL, outWGSL, SHARED_BINDINGS, sharedLayoutEntries, DEBUG_VIEWS } from './wgsl.js';
import { LIGHT_WGSL, SHADE_OUT_WGSL } from './light/shade.js';
import { createLight, LIGHT_PARAMS } from './light/light.js';
import { createShadows } from './light/shadows.js';
import { createCapture } from './light/capture.js';
import { createPost, POST_PARAMS } from './post/post.js';
import * as POST from './post/post.js';
import { SLICES } from './light/shade.js';
import * as RES from './post/resolve/index.js';
import { createTextures } from './tex/index.js';
import { createCuller } from './cull.js';
import { createMeshes, packInstance } from './draws.js';
import { sampleLayout, createTerrain } from './terrain.js';
import {
  loadAsset,
  loadText,
  loadJSON,
  loadImage,
  hashString,
  fromRows,
  invert,
  frustumPlanes,
  FULLSCREEN,
} from './util.js';
import { MeshBuilder } from './mesh.js';
import { createHelpers } from './helpers.js';
import { normalizeLayout, surfaceLayout } from './layout.js';
/*vk-interior import*/ import { interiorLayout, installInterior, watchInterior, watchPost } from './interior/index.js';
/*/vk-interior*/ import { addBackdrop, terrainShadow } from './backdrop.js';
import { createProfiler } from './profile.js';
import { installExtensions, EXTENSION_PARAMS } from './extensions.js';
import { adapt, isolate } from './adapters.js';
import { sunDir, sunAngles } from './suns.js';

export const HOST_VERSION = 8;
export const SLOTS = ['terrain', 'buildings', 'trees', 'grass', 'water'];
const ORDER = { terrain: 10, buildings: 20, trees: 30, grass: 40, water: 50 };
const PASSES = ['opaque', 'water', 'transparent'];
const STAGES = ['pre', 'afterCull', 'afterOpaque', 'afterWater', 'afterTransparent'];
const NEAR = 0.1;

const list = (v) =>
  v == null || v === ''
    ? null
    : Array.isArray(v)
      ? v
      : String(v)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
const slotOf = (name, mod) =>
  mod.slot ||
  (SLOTS.includes(name) ? name : SLOTS.find((s) => name.startsWith(s + '-') || name.startsWith(s + '_')) || name);

async function selectParts(registry, standins, o, defaults = {}) {
  const only = list(o.parts),
    without = new Set(list(o.without) || []),
    use = list(o.use) || [];
  const names = Object.keys(registry);
  const load = async (n, loader, standin) => {
    const ns = await loader();
    let mod =
      ns.default && (ns.default.init || ns.default.create || ns.default.createGrass || ns.default.createWater)
        ? { ...ns, ...ns.default }
        : { ...ns };
    if (typeof ns.default === 'function' && !mod.init) mod.init = ns.default;
    mod = adapt(mod);
    if (!mod.init && mod.create) mod.init = mod.create;
    if (typeof mod.init !== 'function') throw new Error(`part '${n}' must export init(ctx)`);
    return { name: n, mod, standin, slot: slotOf(n, mod) };
  };
  const wanted = (n, slot) => {
    if (without.has(n) || without.has(slot)) return false;
    if (!only) return true;
    return only.includes('all') || only.includes(n) || only.includes(slot);
  };
  const bySlot = {};
  for (const n of names) {
    const s = registry[n].slot || slotOf(n, {});
    (bySlot[s] ||= []).push(n);
  }
  let out = [];
  const forced = new Set();
  const layerOf = {};
  const picks = use.map((u) => {
    const [n, l] = u.split(':');
    if (l && l !== 'standin') {
      layerOf[n] = Object.fromEntries(l.split('+').map((x) => [x, true]));
      return n;
    }
    return u;
  });
  const def = (s) =>
    [defaults[s] || []].flat().map((u) => {
      const [n, l] = u.split(':');
      if (l) layerOf[n] ??= Object.fromEntries(l.split('+').map((x) => [x, true]));
      return n;
    });
  for (const s of new Set([...Object.keys(bySlot).filter((k) => !SLOTS.includes(k)), ...SLOTS])) {
    const cands = (bySlot[s] || []).sort();
    let chosen = cands.filter((n) => picks.includes(n));
    if (!chosen.length) chosen = cands.filter((n) => only?.includes(n) && n !== s);
    if (!chosen.length) chosen = def(s).filter((n) => cands.includes(n));
    if (!chosen.length && cands.length) chosen = [cands.includes(s) ? s : cands[0]];
    if (use.includes(s + ':standin')) {
      chosen = [];
      forced.add(s);
    }
    if (out.some((p) => p.slot === s)) continue;
    if (chosen.length) {
      for (const n of chosen) {
        if (!wanted(n, s)) continue;
        const p = await load(n, registry[n], false);
        if (layerOf[n]) p.layers = { ground: false, shrubs: false, ...layerOf[n] };
        if (wanted(n, p.slot)) out.push(p);
      }
    } else if (wanted(s, s) && standins[s] && o.standins !== false && o.standins !== '0' && o.standins !== 'false')
      out.push(await load(s, standins[s], true));
  }
  out = out.filter((p) => !(p.standin && !forced.has(p.slot) && out.some((q) => !q.standin && q.slot === p.slot)));
  const seen = new Set();
  for (const p of out) {
    p.prefix = seen.has(p.slot) ? p.name : p.slot;
    seen.add(p.slot);
  }
  return out.sort((a, b) => (a.mod.order ?? ORDER[a.slot] ?? 45) - (b.mod.order ?? ORDER[b.slot] ?? 45));
}

export async function mountEngine(
  canvas,
  options = {},
  { registry = {}, standins = {}, loadLayout, defaults = {}, look = {}, library = null },
) {
  const t0 = performance.now();
  options = { ...(look.options || {}), ...(options || {}) };
  for (const k in look.options || {})
    if (look.options[k] && typeof look.options[k] === 'object' && !Array.isArray(look.options[k]))
      options[k] = { ...look.options[k], ...(options[k] || {}) };
  vkLB.bootPerf(options);
  const vkLoad = VKLOAD.beginLoad(options, look);
  const [rawLayout, parts] = await Promise.all([
    options.layoutModule || loadLayout(),
    selectParts(registry, standins, options, defaults),
  ]);
  const L = await interiorLayout(normalizeLayout, rawLayout, options, look, parts); /*/vk-interior*/
  const params = { ...LIGHT_PARAMS, ...POST_PARAMS, ...(RES.RESOLVE_PARAMS || {}), ...EXTENSION_PARAMS };
  for (const k in look.params || {})
    if (k in params)
      params[k] = typeof params[k] === 'object' ? { ...params[k], value: look.params[k] } : look.params[k];
  for (const p of parts)
    for (const [k, v] of Object.entries(p.mod.params || {})) {
      const key = `${p.prefix}.${k}`,
        saved = look.params?.[key];
      params[key] =
        saved === undefined ? v : v && typeof v === 'object' && 'value' in v ? { ...v, value: saved } : saved;
    }
  const b = L.bounds,
    box = { min: [b.minX, -50, b.minZ], max: [b.maxX, 200, b.maxZ] };
  VKLOAD.loadParts(vkLoad, parts, L);
  const ctl = await mountHost(canvas, options, {
    title: 'Väderskär',
    startedAt: t0,
    duration: L.duration,
    fovUnit: 'deg',
    temporal: true,
    jitter: RES.JITTER_PHASES || 16,
    projection: { near: NEAR },
    params,
    gpu: {
      native: true,
      optionalFeatures: [
        'float32-filterable',
        'rg11b10ufloat-renderable',
        'texture-formats-tier1',
        'shader-f16',
        'subgroups',
        'texture-compression-bc',
        'texture-compression-astc',
        'float32-blendable',
        'indirect-first-instance',
        'dual-source-blending',
        'depth-clip-control',
        'clip-distances',
        'bgra8unorm-storage',
        'texture-compression-unaligned',
        'texture-compression-bc-sliced-3d',
        'texture-component-swizzle',
        'texture-formats-tier2',
      ],
    },
    describe: {
      renderer: 'raster',
      timeOfDay: 'day',
      world: { unitsPerMeter: 1, bounds: box, stage: box },
      loop: 'cut',
      cuts: L.cuts,
      beats: L.edited
        ? L.shots.map((s) => ({ kind: s.kind, name: s.name, start: s.t0, end: s.t1 }))
        : [{ kind: 'flight', start: 0, end: L.duration }],
      buffers: ['depth', 'motion', 'hdr', 'normal'],
      objects: parts.map((p, i) => ({ id: i + 1, name: p.name, kind: 'static' })),
    },
    camera: (t) => L.flight(t),
    subject: (t) => ({ position: Array.from(L.flight(t).target), radius: 20 }),
    create: (ctx) => (VKLOAD.loadDevice(vkLoad, ctx), create)(ctx, L, parts, look, options.library || library),
  });
  const E = ctl.host.engine.E;
  VKLOAD.endLoad(vkLoad, ctl);
  ctl.views = L.views;
  ctl.shots = L.shots || [];
  ctl.parts = parts.map((p) => ({ name: p.name, slot: p.slot, standin: p.standin }));
  ctl.profile = (o) => E.profiler.run(ctl, o);
  ctl.setPartEnabled = (n, on) => {
    E.disabled[on ? 'delete' : 'add'](n);
    E.invalidateShadows();
    ctl.resetHistory();
  };
  ctl.params = () => ctl.host.params.toJSON();
  ctl.setParams = (o) => ctl.host.params.load(o);
  ctl.engine = E;
  E.exteriorDetail = E.shared['buildings.exteriorDetail'] || {
    name: 'exteriors',
    kind: 'texture',
    min: -1,
    max: 1,
    cost: [
      [0, 0],
      [1, 0],
    ],
    baked: true,
    apply() {},
    mask: () => false,
    stats: () => ({ state: 'off' }),
  };
  E.exteriorDetail.bind?.(E, () => ctl.resetHistory());
  ctl.suns = L.suns.map(({ name, dir, azimuth, elevation, views }) => ({ name, dir, azimuth, elevation, views }));
  ctl.setSun = async (s) => {
    E.pinnedSun = s == null ? null : E.resolveSun(s);
    ctl.resetHistory();
    if (E.pinnedSun) await E.useSun(E.pinnedSun);
    return E.sunName;
  };
  await budgetReady(ctl);
  ctl.sunInfo = () => ({
    active: E.sunName,
    start: L.startSun,
    pinned: !!E.pinnedSun,
    baked: E.bakedParts(),
    switchMs: E.sunSwitchMs ?? null,
  });
  ctl.sunFor = (cam) => {
    const v = cam && E.makeView(cam, 16, 16);
    return v ? E.sunOfCam(v, true).name : E.sunOfCam(null, false).name;
  };
  return ctl;
}

function shadowAreas(L, T) {
  const grow = (b, x, z, m = 0) => {
    b.minX = Math.min(b.minX, x - m);
    b.maxX = Math.max(b.maxX, x + m);
    b.minZ = Math.min(b.minZ, z - m);
    b.maxZ = Math.max(b.maxZ, z + m);
    return b;
  };
  const empty = () => ({ minX: 1e9, minZ: 1e9, maxX: -1e9, maxZ: -1e9 });
  const land = empty(),
    core = empty();
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 128; i++) {
      const x = T.bounds.minX + ((i + 0.5) / 128) * T.sizeX,
        z = T.bounds.minZ + ((j + 0.5) / 128) * T.sizeZ;
      if (T.height(x, z) > 0) grow(land, x, z, 12);
    }
  const B = L.buildings || [],
    marks = B.map((b) => [b.x, (b.y ?? T.height(b.x, b.z)) + (b.h || 4) * 0.5, b.z]);
  if (B.length) {
    const med = (k) => B.map((b) => b[k]).sort((a, b) => a - b)[B.length >> 1],
      mx = med('x'),
      mz = med('z');
    for (const b of B) {
      grow(land, b.x, b.z, 15);
      if (Math.hypot(b.x - mx, b.z - mz) < 220) grow(core, b.x, b.z, 30);
    }
  }
  return { land: land.minX < land.maxX ? land : null, core: core.minX < core.maxX ? core : null, marks };
}

function persp(eye, r, u, f, tx, ty, jx = 0, jy = 0, ref = [0, 0, 0]) {
  const o = M.sub(ref, eye),
    row = (a) => [a[0], a[1], a[2], M.dot(a, o)];
  const R = M.mul(r, 1 / tx),
    U = M.mul(u, 1 / ty);
  return fromRows(row(R.map((v, i) => v + f[i] * jx)), row(U.map((v, i) => v + f[i] * jy)), [0, 0, 0, NEAR], row(f));
}

async function create(host, L, parts, look, library = null) {
  vkLB.deviceReady(host);
  const device = host.device,
    g = new GPU(device, []),
    opts = host.options,
    P = host.params.values;
  const budgetCtx = budgetBegin(host);
  const sun = M.norm(L.sun.dir);
  const E = {
    device,
    g,
    host,
    layout: L,
    sun,
    look,
    parts,
    draws: [],
    hooks: [],
    disabled: new Set(),
    shared: {},
    profiling: false,
    T: null,
    scale: +(opts.scale || look.scale || RES.DEFAULT_SCALE || 1),
    library,
    quality: +(opts.quality ?? 1),
    modules: [],
    suns: L.suns,
    sunName: L.startSun,
    pinnedSun: null,
  };
  for (const w of L.sunWarnings || []) host.warn(w);
  if (L.pinSun) E.pinnedSun = L.suns.find((s) => s.name === L.startSun) || L.suns[0];
  E.terrain = await host.phase('terrain.sample', () =>
    createTerrain(device, sampleLayout(L, +(opts.terrainRes || L.terrainRes || 1024))),
  );
  const helpers = await createHelpers(E);
  E.helpers = helpers;
  E.tex = await createTextures(E);
  let bcChain = Promise.resolve();
  device.vkBC7 = (tex, quality = 1, into = null) => {
    if (
      !tex ||
      !E.tex?.bc ||
      !/^rgba8unorm(-srgb)?$/.test(tex.format) ||
      tex.width & 3 ||
      tex.height & 3 ||
      tex.dimension !== '2d'
    )
      return Promise.resolve(into || tex);
    const hadView = !!tex.view,
      isArr = tex.depthOrArrayLayers > 1;
    const run = async () => {
      const r = await E.tex.compress(tex, { format: 'bc7', quality, ...(into ? { into } : {}) });
      if (r.compressed && r.texture !== tex) {
        if (hadView && !r.texture.view) r.texture.view = r.texture.createView(isArr ? { dimension: '2d-array' } : {});
        tex.destroy();
        return r.texture;
      }
      return into || tex;
    };
    const p = bcChain.then(run, run);
    bcChain = p.catch(() => {});
    return p;
  };
  const [light, post, culler] = await host.phase('engine.init', () =>
    Promise.all([
      createLight(E),
      watchPost(E, createPost, g, look, host.format) /*/vk-interior*/,
      createCuller(device),
    ]),
  );
  Object.assign(E, { light, post, culler });
  const T0 = E.terrain;
  E.shadows = createShadows({
    E,
    layout: L,
    device,
    sun,
    bounds: T0.bounds,
    minY: T0.minHeight,
    maxY: T0.maxHeight,
    ...shadowAreas(L, T0),
    height: (x, z) => E.terrain.height(x, z),
    ...(look.shadows || {}),
  });
  E.invalidateShadows = () => E.shadows.invalidate();
  E.terrain.onLayer = () => E.rebind();
  E.terrain.onChange = () => {
    light.bakeGround();
    E.rebind();
    E.prime?.();
    E.invalidateShadows();
    E.modules.forEach((m) => m.terrainChanged?.());
  };
  const bgl = device.createBindGroupLayout({ label: 'shared', entries: sharedLayoutEntries() });
  const emptyBGL = device.createBindGroupLayout({ entries: [] }),
    emptyBG = device.createBindGroup({ layout: emptyBGL, entries: [] });
  const dummy = (dim, format = 'rgba8unorm', layers = 1) =>
    device
      .createTexture({
        size: [1, 1, layers],
        format,
        dimension: dim === '3d' ? '3d' : '2d',
        usage: GPUTextureUsage.TEXTURE_BINDING | (format.startsWith('depth') ? GPUTextureUsage.RENDER_ATTACHMENT : 0),
      })
      .createView({ dimension: dim });
  const D = {
    tex: dummy('2d'),
    utex: dummy('2d', 'r32float'),
    utexArray: dummy('2d-array', 'r32float', 2),
    texArray: dummy('2d-array', 'rgba8unorm', 2),
    tex3: dummy('3d'),
    depth: dummy('2d', 'depth32float'),
    depthArray: dummy('2d-array', 'depth32float', 2),
  };
  const fixed = {
    vk_L: { buffer: light.ubo },
    vk_P: { buffer: g.ubo(4096) },
    sLinear: g.lin,
    sRepeat: g.rep,
    sAniso: device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 16,
    }),
    vk_sCmp: device.createSampler({ compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' }),
    vk_sSky: light.sSky,
    vk_tNoise: helpers.noise.view,
  };
  const groups = new Map();
  E.rebind = () => groups.clear();
  const views = new Map();
  E.viewSlot = (key) => {
    let v = views.get(key);
    if (!v) {
      v = { key, ubo: g.ubo(FRAME_FLOATS * 4), data: new Float32Array(FRAME_FLOATS) };
      views.set(key, v);
    }
    return v;
  };
  E.bindGroup = (key = 'main', kind = 'lit') => {
    const id = key + '|' + kind;
    let bg = groups.get(id);
    if (bg) return bg;
    const T = E.T,
      res = {
        ...fixed,
        ...light.textures,
        frame: { buffer: E.viewSlot(key).ubo },
        vk_tHeight: E.terrain.heightView,
        vk_tCover: E.terrain.coverView,
      };
    if (E.terrain.detail) res.vk_tHeightD = E.terrain.detailView;
    if (E.terrain.layerView) res.vk_tLayer = E.terrain.layerView;
    res.vk_tCoast = E.terrain.coastView;
    if (E.terrain.far) res.vk_tFar = E.terrain.far.view;
    if (kind !== 'depth') res.vk_tShadow = E.shadows.view;
    if (kind === 'scene' && T) {
      res.vk_tScene = T.scene.view;
      res.vk_tDepth = T.sceneDepth.view;
      if (T.refl) res.vk_tReflect = T.refl.view;
    }
    if (kind === 'lit' && key === 'main' && T?.screen) res.vk_tScreen = T.screen.view;
    if (kind === 'lit' && key === 'main' && T?.screen2) res.vk_tScreen2 = T.screen2.view;
    if (kind === 'depth') {
      delete res.vk_tSh1;
      delete res.vk_tSh0;
    }
    bg = device.createBindGroup({
      layout: bgl,
      entries: SHARED_BINDINGS.map(([n, k], binding) => ({ binding, resource: res[n] || D[k] })),
    });
    groups.set(id, bg);
    return bg;
  };
  E.sharedLayout = bgl;
  const pvals = new Float32Array(1024),
    pslot = {};
  let pn = 0;
  const writeParam = (key) => {
    const i = pslot[key];
    if (i === undefined) return;
    const v = P[key];
    const a = Array.isArray(v) ? v : [+v];
    for (let k = 0; k < 4; k++) pvals[i * 4 + k] = +(a[k] ?? 0);
  };
  for (const p of parts) {
    p.wgsl = '';
    p.pkeys = Object.keys(p.mod.params || {});
    for (const k of p.pkeys) {
      const key = `${p.prefix}.${k}`,
        v = P[key];
      if (pn >= 256) continue;
      pslot[key] = pn;
      if (!(typeof v === 'number' || typeof v === 'boolean' || Array.isArray(v))) {
        pn++;
        continue;
      }
      pslot[key] = pn;
      writeParam(key);
      const id = 'param_' + k.replace(/\W/g, '_');
      p.wgsl += Array.isArray(v)
        ? `fn ${id}() -> vec${Math.min(4, Math.max(2, v.length))}f { return vk_P[${pn}].${'xyzw'.slice(0, Math.min(4, Math.max(2, v.length)))}; }\n`
        : `fn ${id}() -> f32 { return vk_P[${pn}].x; }\n`;
      pn++;
    }
  }
  device.queue.writeBuffer(fixed.vk_P.buffer, 0, pvals);
  const mods = new Map(),
    pending = [];
  E.failedPipelines = [];
  const parseTopFns = (code) => {
    const n = code.length,
      fns = [];
    let i = 0,
      braceDepth = 0,
      attrStart = -1;
    const isId = (c) => (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '_';
    const skip = () => {
      while (i < n) {
        const c = code[i];
        if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
          i++;
          continue;
        }
        if (c === '/' && code[i + 1] === '/') {
          i += 2;
          while (i < n && code[i] !== '\n') i++;
          continue;
        }
        if (c === '/' && code[i + 1] === '*') {
          i += 2;
          while (i < n - 1 && !(code[i] === '*' && code[i + 1] === '/')) i++;
          i += 2;
          continue;
        }
        break;
      }
    };
    while (i < n) {
      skip();
      if (i >= n) break;
      const c = code[i];
      if (c === '{') {
        braceDepth++;
        i++;
        attrStart = -1;
        continue;
      }
      if (c === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        i++;
        attrStart = -1;
        continue;
      }
      if (braceDepth === 0 && c === '@') {
        if (attrStart < 0) attrStart = i;
        i++;
        while (i < n && isId(code[i])) i++;
        skip();
        if (code[i] === '(') {
          let pd = 1;
          i++;
          while (i < n && pd > 0) {
            if (code[i] === '/' && code[i + 1] === '/') {
              while (i < n && code[i] !== '\n') i++;
              continue;
            }
            if (code[i] === '/' && code[i + 1] === '*') {
              i += 2;
              while (i < n - 1 && !(code[i] === '*' && code[i + 1] === '/')) i++;
              i += 2;
              continue;
            }
            if (code[i] === '(') pd++;
            else if (code[i] === ')') pd--;
            i++;
          }
        }
        continue;
      }
      if (
        braceDepth === 0 &&
        c === 'f' &&
        code[i + 1] === 'n' &&
        (i === 0 || !isId(code[i - 1])) &&
        (i + 2 >= n || !isId(code[i + 2]))
      ) {
        const start = attrStart >= 0 ? attrStart : i;
        attrStart = -1;
        i += 2;
        skip();
        const nameStart = i;
        while (i < n && isId(code[i])) i++;
        const name = code.slice(nameStart, i);
        let pd = 0;
        while (i < n) {
          if (code[i] === '/' && code[i + 1] === '/') {
            while (i < n && code[i] !== '\n') i++;
            continue;
          }
          if (code[i] === '/' && code[i + 1] === '*') {
            i += 2;
            while (i < n - 1 && !(code[i] === '*' && code[i + 1] === '/')) i++;
            i += 2;
            continue;
          }
          if (code[i] === '(') pd++;
          else if (code[i] === ')') pd--;
          else if (code[i] === '{' && pd === 0) break;
          i++;
        }
        const bodyStart = i;
        if (i < n && code[i] === '{') {
          let bd = 1;
          i++;
          while (i < n && bd > 0) {
            if (code[i] === '/' && code[i + 1] === '/') {
              while (i < n && code[i] !== '\n') i++;
              continue;
            }
            if (code[i] === '/' && code[i + 1] === '*') {
              i += 2;
              while (i < n - 1 && !(code[i] === '*' && code[i + 1] === '/')) i++;
              i += 2;
              continue;
            }
            if (code[i] === '{') bd++;
            else if (code[i] === '}') bd--;
            i++;
          }
        }
        if (name) fns.push({ name, start, bodyStart, end: i });
        continue;
      }
      attrStart = -1;
      if (isId(c)) {
        while (i < n && isId(code[i])) i++;
      } else i++;
    }
    return fns;
  };
  const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const pruneWGSL = (code, eps) => {
    try {
      const fns = parseTopFns(code);
      if (fns.length < 4) return code;
      const byName = new Map();
      for (const f of fns) {
        let a = byName.get(f.name);
        if (!a) byName.set(f.name, (a = []));
        a.push(f);
      }
      const roots = [];
      for (const ep of eps) {
        if (!ep) continue;
        const list = byName.get(ep);
        if (!list) return code;
        roots.push(...list);
      }
      if (!roots.length) return code;
      const seen = new Set(),
        stack = [...roots];
      let cur = 0,
        topNonFn = '';
      for (const f of fns) {
        if (f.start > cur) topNonFn += code.slice(cur, f.start) + '\n';
        cur = f.end;
      }
      if (cur < code.length) topNonFn += code.slice(cur);
      for (const m of stripComments(topNonFn).matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) {
        const list = byName.get(m[1]);
        if (list) for (const f of list) if (!seen.has(f)) stack.push(f);
      }
      while (stack.length) {
        const f = stack.pop();
        if (seen.has(f)) continue;
        seen.add(f);
        const body = stripComments(code.slice(f.bodyStart, f.end));
        for (const m of body.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) {
          const list = byName.get(m[1]);
          if (list) for (const cf of list) if (!seen.has(cf)) stack.push(cf);
        }
      }
      if (seen.size === fns.length) return stripComments(code).replace(/\n[ \t]*\n+/g, '\n');
      let out = '',
        pos = 0;
      for (const f of fns) {
        if (!seen.has(f)) {
          out += code.slice(pos, f.start);
          pos = f.end;
        }
      }
      out += code.slice(pos);
      return stripComments(out).replace(/\n[ \t]*\n+/g, '\n');
    } catch {
      return code;
    }
  };
  const synthFallback = (code, fsName, shim) => {
    const fns = parseTopFns(code);
    const f = fns.find((x) => x.name === fsName);
    if (!f) return null;
    const sig = code.slice(f.start, f.bodyStart);
    const ret = /->\s*([A-Za-z_]\w*)/.exec(sig)?.[1] || 'SurfaceOut';
    const fr = shim ? 'vkx_frame' : 'frame';
    const outFn = shim ? 'vkx_makeOutputLit' : 'makeOutputLit';
    const body =
      ret === 'vec4f'
        ? `{ return vec4f(vec3f(0.18, 0.17, 0.16) * (${fr}.sunColor * 0.45 + ${fr}.skyColor * 0.55), 1.0); }`
        : `{ let fb_c = vec3f(0.18, 0.17, 0.16) * (${fr}.sunColor * 0.45 + ${fr}.skyColor * 0.55); return ${outFn}(fb_c, 1.0, ${fr}.camPos, ${fr}.camPos, 0.0, 0.3); }`;
    return code.slice(0, f.bodyStart) + body + code.slice(f.end);
  };
  const shader = (code, label, prefixLines) => {
    let m = mods.get(code);
    if (m) return m;
    m = (async () => {
      const mod = device.createShaderModule({ label, code });
      const info = await mod.getCompilationInfo();
      const errs = info.messages.filter((x) => x.type === 'error');
      if (errs.length) {
        const lines = code.split('\n');
        throw new Error(
          `shader ${label}:\n` +
            errs
              .slice(0, 5)
              .map(
                (x) =>
                  `  line ${x.lineNum - prefixLines}${x.lineNum <= prefixLines ? ' (host prelude)' : ''}: ${x.message}\n    > ${(lines[x.lineNum - 1] || '').trim().slice(0, 200)}`,
              )
              .join('\n'),
        );
      }
      return mod;
    })();
    m.catch(() => {});
    mods.set(code, m);
    return m;
  };
  const HEAD = 'diagnostic(off, derivative_uniformity);\n';
  const base = CORE_WGSL + LIGHT_WGSL;
  const giBases = new Map();
  const giBase = (b, k) => {
    if (!k) return b;
    let m = giBases.get(b);
    if (!m) giBases.set(b, (m = [b]));
    if (k === 4)
      return (m[k] ||= b
        .replace('const vk_GIK = 0;', 'const vk_GIK = 2;')
        .replace('const vk_EASE = false;', 'const vk_EASE = true;'));
    return (m[k] ||= b.replace('const vk_GIK = 0;', `const vk_GIK = ${k};`));
  };
  const assemble = (prefix, code, eps) => {
    const dirs = [];
    code = code.replace(/^[ \t]*(enable|requires|diagnostic)\b[^;]*;/gm, (s) => {
      dirs.push(s.trim());
      return '';
    });
    const pre = HEAD + dirs.join('\n') + '\n' + prefix + '\n';
    const raw = pre + code;
    const src = eps ? pruneWGSL(slim(raw, eps), eps) : raw;
    return { src, lines: pre.split('\n').length - 1 };
  };
  const pipeLayout = (layouts = []) =>
    device.createPipelineLayout({ bindGroupLayouts: [bgl, ...layouts.map((l) => l || emptyBGL)] });
  const MODE = { opaque: 0, cutout: 1, coverage: 2 };
  const BLEND = {
    alpha: {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    },
    premultiplied: {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    },
    add: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
    multiply: { color: { srcFactor: 'dst', dstFactor: 'zero' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
  };
  const hasFn = (code, fn) => new RegExp(`\\bfn\\s+${fn}\\s*\\(`).test(code);
  E.pipeline = async (o, extra = '') => {
    const pass = o.pass || 'opaque';
    if (!PASSES.includes(pass)) throw new Error(`unknown pass '${pass}'`);
    const tr = pass === 'transparent',
      mode = tr ? 3 : MODE[o.alpha || 'opaque'];
    if (mode === undefined) throw new Error(`unknown alpha mode '${o.alpha}'`);
    const gik = E.giKind ? E.giKind(o) : 0;
    const pre = (n, v = {}) => {
      const s =
        giBase(o.dspeedLean && !n && E.dspeedLean ? E.dspeedLean(base, o.dspeedLean) : base, n ? 0 : gik) +
        (o.noise ? NOISE_WGSL : '') +
        outWGSL({
          mode,
          cutoff: o.cutoff ?? 0.5,
          depthOnly: n,
          debug: !!v.debug,
          clip: !!v.clip || mode === 1 || mode === 2,
        }) +
        SHADE_OUT_WGSL +
        extra;
      return o.shim ? isolate(s, o.shim) : s;
    };
    const label = o.label || 'draw',
      layout = pipeLayout(o.layouts || (o.bindGroupLayout ? [o.bindGroupLayout] : [])),
      buffers = o.buffers || o.vertexBuffers || [];
    const primitive = {
      topology: o.topology || 'triangle-list',
      cullMode: o.cull || o.cullMode || 'none',
      frontFace: o.frontFace || 'ccw',
      ...(o.stripIndexFormat && { stripIndexFormat: o.stripIndexFormat }),
    };
    const constants = o.constants ? { constants: o.constants } : {};
    const vsEntry = o.vs || 'vs',
      fsEntry = o.fs || 'fs';
    const targets = tr
      ? [
          { format: 'rgba16float', blend: typeof o.blend === 'object' ? o.blend : BLEND[o.blend || 'alpha'] },
          { format: 'rgba16float', writeMask: 0 },
        ]
      : [{ format: 'rgba16float' }, { format: 'rgba16float' }];
    const buildRaw = (mod, lbl = label) =>
      device.createRenderPipelineAsync({
        label: lbl,
        layout,
        vertex: { module: mod, entryPoint: vsEntry, buffers, ...constants },
        fragment: { module: mod, entryPoint: fsEntry, targets, ...constants },
        primitive,
        depthStencil: {
          format: 'depth32float',
          depthWriteEnabled: o.depthWrite ?? !tr,
          depthCompare: o.depthCompare || 'greater-equal',
          depthBias: o.depthBias || 0,
          depthBiasSlopeScale: o.depthBiasSlopeScale || 0,
        },
      });
    const compileFallback = async (reason) => {
      const rec = { label, stage: 'main', error: String(reason?.message || reason), fallback: 'pending' };
      E.failedPipelines.push(rec);
      const msg = `pipeline ${label} failed (${rec.error}); compiling fallback`;
      console.warn('[vk-fallback]', msg);
      host.warn?.(msg);
      try {
        const fbSrc = o.fallbackCode || synthFallback(o.code, fsEntry, o.shim);
        if (!fbSrc) {
          rec.fallback = 'null';
          return null;
        }
        const F = assemble(pre(false), fbSrc, [vsEntry, fsEntry]);
        const fm = await shader(F.src, label + '.fallback', F.lines);
        const fp = await buildRaw(fm, label + '.fallback');
        rec.fallback = 'ok';
        return fp;
      } catch (fe) {
        rec.fallback = 'null';
        const fmsg = `fallback pipeline ${label} also failed (${fe?.message || fe}); skipping draw`;
        console.warn('[vk-fallback]', fmsg);
        host.warn?.(fmsg);
        return null;
      }
    };
    let main = null;
    if (!o.shadowOnly) {
      const A = assemble(pre(false), o.code, [vsEntry, fsEntry]);
      main = shader(A.src, label, A.lines)
        .then((m) => buildRaw(m, label))
        .catch((e) => compileFallback(e));
    }
    const variants = {};
    const variant = (k) =>
      (variants[k] ||= (() => {
        const B = assemble(pre(false, { [k]: true }), o.code, [vsEntry, fsEntry]);
        return shader(B.src, label + '.' + k, B.lines)
          .then((m) => buildRaw(m, label + '.' + k))
          .catch((e) => {
            console.warn(`[vk-fallback] variant ${label}.${k} failed (${e?.message || e}); using main`);
            return main;
          });
      })());
    let shadow = null;
    if (o.shadow && pass === 'opaque') {
      const vsS = o.vsShadow || (hasFn(o.code, 'vsShadow') ? 'vsShadow' : vsEntry);
      const fsS = o.fsShadow || (hasFn(o.code, 'fsShadow') ? 'fsShadow' : mode ? fsEntry : null);
      const B = assemble(pre(true), o.code, fsS ? [vsS, fsS] : [vsS]);
      shadow = shader(B.src, label + '.shadow', B.lines)
        .then((sm) =>
          device.createRenderPipelineAsync({
            label: label + '.shadow',
            layout,
            vertex: { module: sm, entryPoint: vsS, buffers, ...constants },
            ...(fsS && { fragment: { module: sm, entryPoint: fsS, targets: [], ...constants } }),
            primitive: { ...primitive, cullMode: o.shadowCull || 'none' },
            depthStencil: {
              format: 'depth32float',
              depthWriteEnabled: true,
              depthCompare: 'greater-equal',
              depthBias: E.shadows.bias ?? -2,
              depthBiasSlopeScale: E.shadows.slopeBias ?? -1.5,
            },
          }),
        )
        .catch((e) => {
          const msg = `shadow pipeline ${label} failed (${e?.message || e}); skipping shadow`;
          E.failedPipelines.push({ label, stage: 'shadow', error: String(e?.message || e), fallback: 'null' });
          console.warn('[vk-fallback]', msg);
          host.warn?.(msg);
          return null;
        });
    }
    const [pipeline, shadowPipeline] = await Promise.all([main, shadow]);
    return { pipeline, shadowPipeline, layout, variant };
  };
  E.compute = async (o, extra = '') => {
    const entry = o.entry || 'main';
    const A = assemble((o.shared === false ? '' : base) + (o.noise ? NOISE_WGSL : '') + extra, o.code, [entry]),
      mod = await shader(A.src, o.label || 'compute', A.lines);
    const layout =
      o.shared === false
        ? o.layouts
          ? device.createPipelineLayout({ bindGroupLayouts: o.layouts })
          : 'auto'
        : pipeLayout(o.layouts);
    return device
      .createComputePipelineAsync({
        label: o.label,
        layout,
        compute: { module: mod, entryPoint: entry, ...(o.constants && { constants: o.constants }) },
      })
      .catch((e) => {
        throw new Error(`compute ${o.label}: ${e.message}`);
      });
  };
  E.wgsl = {
    core: CORE_WGSL,
    light: LIGHT_WGSL,
    shared: base,
    noise: NOISE_WGSL,
    output: (o) => outWGSL(o) + SHADE_OUT_WGSL,
  };
  const skyMod = await shader(
    HEAD +
      base +
      outWGSL({}) +
      `
  @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
  }
  @fragment fn fs(@builtin(position) fc: vec4f) -> SurfaceOut {
    let d = viewRay(fc.xy * frame.invResolution); var c = vk_skyBack(d);
    let a = acos(clamp(dot(d, frame.sunDir), -1.0, 1.0)); let r = frame.sunRadius;
    c += frame.sunColor * 300.0 * (1.0 - smoothstep(r * 0.8, r * 1.3, a)) * step(0.0, d.y);
    if (vk_L.misc.x > 0.5 && vk_L.misc.x != 3.0 && vk_L.misc.x != 5.0 && vk_L.misc.x != 6.0) { c = vec3f(0.05) / frame.exposure; }
    return SurfaceOut(vec4f(c, 1.0), vec4f(0.0)); }`,
    'sky',
    0,
  );
  E.skyPipe = await device.createRenderPipelineAsync({
    label: 'sky',
    layout: pipeLayout(),
    vertex: { module: skyMod },
    fragment: { module: skyMod, targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
  });
  const flip = await g.render(
    'flip',
    FULLSCREEN +
      `@in tex src; @fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { let w = i32(textureDimensions(src).x); return textureLoad(src, vec2i(w - 1 - i32(fc.x), i32(fc.y)), 0); }`,
    { depth: false },
  );
  const flipDM = device.createShaderModule({
    code:
      FULLSCREEN +
      `@group(0) @binding(0) var src: texture_depth_2d; @group(0) @binding(1) var<uniform> K: array<vec4f, 2>;
  @fragment fn fs(@builtin(position) fc: vec4f) -> @builtin(frag_depth) f32 { let sz = vec2f(textureDimensions(src)); let d = textureLoad(src, vec2i(i32(sz.x) - 1 - i32(fc.x), i32(fc.y)), 0); if (d <= 0.0) { return 0.0; }
    let n = vec2f(1.0 - 2.0 * fc.x / sz.x, 1.0 - 2.0 * fc.y / sz.y); let dy = K[0].x + K[0].y * n.x + K[0].z * n.y;
    return clamp(${NEAR} * (1.0 - K[0].w * dy - d) / K[1].x, 0.0, 1.0); }`,
  });
  const flipK = g.ubo(32);
  const flipD = {
    pipe: await (vkLB.later ? vkLB.later(device) : (d) => device.createRenderPipelineAsync(d))({
      layout: 'auto',
      vertex: { module: flipDM },
      fragment: { module: flipDM, targets: [] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
    }),
  };
  const addMesh = createMeshes(E);
  let reflection = null;
  const presetInfo = (s) => ({ ...s, dir: s.dir.slice(), views: (s.views || []).slice(), radius: 0.00465 });
  const colorsOf = (dir) => {
    const c = light.colorsFor(dir, P),
      pi = (v) => v.map((x) => x * Math.PI);
    return { color: c.sun, irradiance: pi(c.sun), sky: { color: c.sky, irradiance: pi(c.sky), ground: c.ground } };
  };
  const sunState = (name) => {
    const s = L.suns.find((q) => q.name === name) || { name, dir: sun, ...sunAngles(sun) };
    return { ...presetInfo(s), ...colorsOf(s.dir) };
  };
  const sunList = () =>
    L.suns.map((s) => {
      const o = presetInfo(s);
      let c = null;
      for (const k of ['color', 'irradiance', 'sky'])
        Object.defineProperty(o, k, { enumerable: true, get: () => (c ||= colorsOf(s.dir))[k] });
      return o;
    });
  const tracked = (p, o, d) => {
    Object.defineProperty(o, 'dir', {
      enumerable: true,
      configurable: true,
      get() {
        if (!E.loaded) p.readSun = true;
        return d;
      },
      set(v) {
        Object.defineProperty(o, 'dir', { value: v, enumerable: true, configurable: true, writable: true });
      },
    });
    return d;
  };
  const sunCtx = (p) => {
    const o = sunState(E.sunName);
    p.sunCtx = o;
    p.sunDir = tracked(p, o, o.dir);
    return o;
  };
  const trackSun = (p, lay) => {
    const o = {};
    Object.defineProperties(o, Object.getOwnPropertyDescriptors(lay));
    const s = { ...lay.sun };
    p.laySun = s;
    p.layDir = tracked(p, s, sun.slice());
    o.sun = s;
    if (lay.default === lay) o.default = o;
    return o;
  };
  const sunHooks = (p) => {
    const find = (a) => a && (a.setSun || a.onSun || a.sunChanged || a.onSunChange || a.updateSun),
      own = find(p.api),
      inner = p.api.inner,
      alt = find(inner);
    return [...(own ? [(s) => own.call(p.api, s)] : alt ? [(s) => alt.call(inner, s)] : []), ...(p.onSun || [])];
  };
  const isLive = (p) => !!(p.standin || p.mod.liveSun || p.api.liveSun || p.api.inner?.liveSun || sunHooks(p).length);
  E.bakedParts = () => parts.filter((p) => p.readSun && !isLive(p)).map((p) => p.name);
  E.resolveSun = (s) => {
    if (s && L.suns.includes(s)) return s;
    const name = typeof s === 'string' ? s : s?.name;
    const q = name && L.suns.find((x) => x.name === name);
    if (q) return q;
    if (typeof s === 'string' && L.views[s]) return E.resolveSun(L.views[s].sun || 'default');
    const d = sunDir(s);
    if (!d) return L.suns[0];
    return (
      L.suns.find((x) => M.dot(x.dir, d) > 0.99999) || {
        name: 'custom:' + d.map((v) => v.toFixed(3)).join(','),
        dir: d,
      }
    );
  };
  const sunOfCam = (cam, override) => {
    if (E.pinnedSun) return E.pinnedSun;
    if (!override) return L.suns[0];
    if (cam.sun) return E.resolveSun(cam.sun);
    if (!cam.viewName && L.suns.length > 1)
      for (const k in L.views) {
        const v = L.views[k];
        if (
          v.sun &&
          M.len(M.sub(v.position, cam.position)) < 0.05 &&
          M.dot(M.norm(M.sub(v.target, v.position)), cam.fwd) > 0.9999
        )
          return E.resolveSun(v.sun);
      }
    return L.suns[0];
  };
  E.sunOfCam = sunOfCam;
  let switching = null;
  E.useSun = (s) => {
    if (switching) return switching.then(() => E.useSun(s));
    if (s.name === E.sunName) return null;
    switching = (async () => {
      const t0 = performance.now(),
        from = E.sunName;
      sun[0] = s.dir[0];
      sun[1] = s.dir[1];
      sun[2] = s.dir[2];
      E.sunName = s.name;
      light.setSun(sun);
      E.shadows.setSun(sun);
      light.update(P, E.shadows, 0);
      E.rebind();
      E.prime();
      const st = sunState(s.name);
      for (const p of parts) {
        const { dir, ...rest } = st;
        p.sunDir[0] = dir[0];
        p.sunDir[1] = dir[1];
        p.sunDir[2] = dir[2];
        Object.assign(p.sunCtx, rest);
        Object.assign(p.ctx.sky, st.sky);
        if (p.laySun) {
          p.layDir[0] = dir[0];
          p.layDir[1] = dir[1];
          p.layDir[2] = dir[2];
          p.laySun.azimuth = st.azimuth;
          p.laySun.elevation = st.elevation;
        }
        for (const h of sunHooks(p))
          try {
            await h(Object.assign(dir.slice(), st, { dir: dir.slice(), previous: from }));
          } catch (e) {
            throw new Error(`[${p.name}.setSun] ${e?.stack || e}`);
          }
      }
      await E.flush();
      const mods = E.modules.filter((m) => m.setSun);
      if (mods.length) {
        await E.primeShadows();
        for (const m of mods) await m.setSun(sun.slice(), s.name);
      }
      E.invalidateShadows();
      E.rebind();
      E.prime();
      await device.queue.onSubmittedWorkDone();
      E.sunSwitchMs = Math.round(performance.now() - t0);
    })().finally(() => {
      switching = null;
    });
    return switching;
  };
  const windGain = (slot) => +(look.wind?.[slot] ?? 1);
  const makeCtx = (p) => {
    const tag = (s) => `${p.name}/${s || 'draw'}`;
    const baseUrl =
      p.mod.url || new URL(p.standin ? `../standin/${p.slot}.js` : `../parts/${p.name}/index.js`, import.meta.url).href;
    const pparams = {};
    const expose = (k) =>
      Object.defineProperty(pparams, k, { enumerable: true, configurable: true, get: () => P[`${p.prefix}.${k}`] });
    p.pkeys.forEach(expose);
    const wg = windGain(p.slot),
      pw = wg === 1 ? p.wgsl : p.wgsl + `const vk_windGain = ${wg.toFixed(4)};\n`;
    const own = (code) =>
      wg === 1 ? code : code.replace(/(?<![\w.])((?:vkx_)?frame)\.windSpeed\b/g, '($1.windSpeed * vk_windGain)');
    const wl0 = Math.hypot(L.wind.dir[0], L.wind.dir[1]) || 1;
    const ctx = {
      name: p.name,
      slot: p.slot,
      version: HOST_VERSION,
      device,
      adapter: host.adapter,
      features: host.features,
      limits: device.limits,
      layout: L,
      terrain: E.terrain,
      seed: host.seed,
      duration: L.duration,
      quality: E.quality,
      capture: host.capture,
      debug: host.debug,
      options: opts,
      width: Math.round(host.width * E.scale),
      height: Math.round(host.height * E.scale),
      params: pparams,
      paramPrefix: p.prefix,
      savedParams: look.params || {},
      layers: p.layers,
      exposure: P['post.exposure'],
      defineParams(defs) {
        const saved = { ...(look.params || {}), ...(opts.params || {}) };
        for (const [k, v] of Object.entries(defs)) {
          const key = `${p.prefix}.${k}`;
          if (key in host.params.defs || pn >= 256) continue;
          host.params.add(key, v, saved);
          pslot[key] = pn++;
          p.pkeys.push(k);
          expose(k);
        }
      },
      budgetMs: { terrain: 2.5, water: 2.5, grass: 3, trees: 3, buildings: 1.5 }[p.slot] ?? 1,
      sun: sunCtx(p),
      suns: sunList(),
      onSun(fn) {
        (p.onSun ||= []).push(fn);
      },
      sky: {
        color: light.skyColor.slice(),
        irradiance: light.skyColor.map((v) => v * Math.PI),
        ground: light.sky.groundColor.slice(),
      },
      wind: { ...L.wind, dir: [L.wind.dir[0] / wl0, L.wind.dir[1] / wl0], speed: L.wind.speed * windGain(p.slot) },
      formats: {
        color: 'rgba16float',
        aux: 'rgba16float',
        depth: 'depth32float',
        depthCompare: 'greater-equal',
        samples: 1,
      },
      wgsl: { ...E.wgsl, params: pw, shared: base + pw },
      sharedLayout: bgl,
      sharedBindGroup: (kind = 'lit', view = 'main') => E.bindGroup(view, kind),
      pipelineLayout: pipeLayout,
      has: (slot) => parts.some((q) => q.slot === slot || q.name === slot),
      isStandin: (slot) => !!parts.find((q) => q.slot === slot)?.standin,
      share: (k, v) => {
        E.shared[k] = v;
        return v;
      },
      get: (k) => E.shared[k],
      rng: (salt = 0) => rng(host.seed, hashString(p.slot) ^ (typeof salt === 'string' ? hashString(salt) : salt)),
      url: (rel) => new URL(rel, baseUrl).href,
      load: (rel) => loadAsset(new URL(rel, baseUrl)),
      loadText: (rel) => loadText(new URL(rel, baseUrl)),
      loadJSON: (rel) => loadJSON(new URL(rel, baseUrl)),
      loadTexture: async (rel, o) => helpers.textureFromImage(await loadImage(new URL(rel, baseUrl)), o),
      camera: (t) => L.flight(t),
      shots: L.shotAt ? L.shots : [],
      warn: (m) => {
        host.warn(`[${p.name}] ${m}`);
        console.warn(`[${p.name}] ${m}`);
      },
      ...helpers.api,
      math: M,
      MeshBuilder,
      packInstance,
      readBuffer: (b, n, T) => readBuffer(device, b, n, T),
      readTexture: (t, bpp, o) => readTexture(device, t, bpp, o),
      bake: (total, encode, o) => runInChunks(device, total, encode, { label: p.name, ...o }),
      pipeline: (o) =>
        E.pipeline(
          {
            ...o,
            code: own(o.code),
            ...(o.fallbackCode && { fallbackCode: own(o.fallbackCode) }),
            shim: o.shim && own(o.shim),
            label: tag(o.label),
          },
          pw,
        ),
      compute: (o) =>
        E.compute(
          { ...o, ...(o.shared !== false && { code: own(o.code) }), label: tag(o.label) },
          o.shared === false ? '' : pw,
        ),
      addDraw(o) {
        const sh = o.shadow ?? o.castShadow;
        const shadow =
          sh === true ? 'static' : sh === undefined ? ((o.pass || 'opaque') === 'opaque' ? 'static' : false) : sh;
        const d = {
          enabled: true,
          ...o,
          slot: p.slot,
          pass: o.pass || 'opaque',
          order: o.order ?? 0,
          reflect: o.reflect ?? true,
          shadow,
          owner: p.name,
          name: tag(o.label),
          stage: o.pass || 'opaque',
        };
        if (!d.bindGroups && o.bindGroup) d.bindGroups = [o.bindGroup];
        d.ready = (
          o.pipelines
            ? Promise.resolve(o.pipelines)
            : E.pipeline(
                {
                  ...o,
                  code: own(o.code),
                  ...(o.fallbackCode && { fallbackCode: own(o.fallbackCode) }),
                  shim: o.shim && own(o.shim),
                  shadow,
                  label: d.name,
                },
                pw,
              )
        ).then((r) => {
          Object.assign(d, r);
          return d;
        });
        d.ready.catch(() => {});
        pending.push(d.ready);
        E.draws.push(d);
        d.remove = () => {
          const i = E.draws.indexOf(d);
          if (i >= 0) E.draws.splice(i, 1);
          if (d.cullSet) d.cullSet.dispose();
          E.invalidateShadows();
        };
        return d;
      },
      addMesh: (o) => addMesh(ctx, o),
      addPass(o) {
        const stage = o.stage || 'pre';
        if (!STAGES.includes(stage)) throw new Error(`unknown stage '${stage}'`);
        const h = { order: 0, enabled: true, ...o, stage, owner: p.name, name: tag(o.label || stage) };
        E.hooks.push(h);
        return h;
      },
      createCuller: (o) => E.culler.create({ ...o, owner: p.name, external: true }),
      requestSceneMips(n = 5) {
        E.sceneMips = Math.max(E.sceneMips || 1, n);
      },
      requestReflection(o = {}) {
        reflection = { scale: 0.5, ...reflection, ...o };
        return reflection;
      },
      invalidateShadows: () => E.invalidateShadows(),
      ownBackdrop() {
        E.ownBackdrop = true;
      },
      castTerrainShadow: () => terrainShadow(ctx),
      addOccluders(list) {
        (E.occluders ||= []).push({ owner: p.name, list });
      },
    };
    VKLOAD.loadCtx(E, p, ctx);
    Object.assign(
      ctx,
      E.tex.ctx?.({ name: p.name, slot: p.slot, standin: p.standin, mod: p.mod, url: baseUrl }, ctx) || {},
    );
    return ctx;
  };
  const wl = Math.hypot(L.wind.dir[0], L.wind.dir[1]) || 1,
    windDir = [L.wind.dir[0] / wl, L.wind.dir[1] / wl];
  E.writeView = (v, F) => {
    const s = E.viewSlot(v.key),
      a = s.data,
      set = (k, ...x) => a.set(x.flat(), FO[k]),
      T = E.terrain;
    a.set(v.viewProj, FO.viewProj);
    a.set(v.stable || v.viewProj, FO.viewProjStable);
    a.set(v.prev || v.stable || v.viewProj, FO.prevViewProj);
    a.set(v.inv || invert(v.viewProj), FO.invViewProj);
    set('camPos', v.camPos, F.t);
    set('camFwd', v.fwd, F.prevT);
    set('camRight', v.right, F.dt);
    set('camUp', v.up, L.duration);
    set('sunDir', sun, 0.00465);
    set('sunColor', light.sunColor, F.exposure);
    set('skyColor', light.skyColor, F.accum % 4096);
    set('windDir', windDir, L.wind.speed, v.pixelAngle || 0);
    set('resolution', v.width, v.height, 1 / v.width, 1 / v.height);
    set('jitter', v.jitter || [0, 0], NEAR, v.tanY || 0);
    set('mainCamPos', F.cam.position, VIEW_KIND[v.kind]);
    set('mainCamFwd', F.cam.fwd, F.pixelAngle);
    set('viewIndex', v.index || 0, v.texel || 0, E.quality, host.seed % 65536);
    set('terrainMin', T.bounds.minX, T.bounds.minZ, 1 / T.sizeX, 1 / T.sizeZ);
    set('terrainSize', T.sizeX, T.sizeZ, T.texel, 0);
    set('groundColor', light.sky.groundColor, 1);
    T.details.forEach((Dt, i) => {
      a.set([Dt.bounds.minX, Dt.bounds.minZ, 1 / Dt.sizeX, 1 / Dt.sizeZ], FO.reserved + i * 4);
      a[FO.reserved + 16 + i] = Dt.texel;
    });
    if (T.far) a.set([T.far.bounds.minX, T.far.bounds.minZ, 1 / T.far.size, T.far.size / T.far.n], FO.reserved + 20);
    if (v.kind === 'shadow' && !v.bake) {
      const e = v.lodEye || F.cam.position;
      a.set(
        v.fixed
          ? [0, 0, 0, 3]
          : [e[0], e[2], 0.025 * Math.min(1, Math.max(0.4, (F.pixelAngle || 0.001) / 0.0008)), 0.15],
        FO.reserved + 24,
      );
    } else a.fill(0, FO.reserved + 24, FO.reserved + 28);
    device.queue.writeBuffer(s.ubo, 0, a);
  };
  {
    const c = host.camera(0),
      m = persp(c.position, c.right, c.up, c.fwd, 0.8, 0.47);
    light.update(P, E.shadows, 0);
    E.prime = () =>
      E.writeView(
        {
          key: 'main',
          kind: 'main',
          viewProj: m,
          camPos: c.position,
          fwd: c.fwd,
          right: c.right,
          up: c.up,
          width: host.width,
          height: host.height,
          pixelAngle: 0.001,
          tanY: 0.47,
        },
        { t: 0, prevT: 0, dt: 0, exposure: P['post.exposure'], accum: 0, cam: c, pixelAngle: 0.001 },
      );
    E.prime();
  }
  E.capture = createCapture(E);
  E.lateInit = [];
  await vkLB.setupDone?.();
  await host.phase('light.extensions', () => watchInterior(E, installExtensions) /*/vk-interior*/);
  /*vk-interior install*/ await installInterior(E); /*/vk-interior*/
  await VKLOAD.loadReady(E);
  let SL = L;
  for (const p of parts) {
    p.ctx = makeCtx(p);
    p.ctx.layout = trackSun(p, p.slot !== 'terrain' ? SL : L);
    try {
      p.api = (await host.phase(p.name, () => p.mod.init(p.ctx))) || {};
    } catch (e) {
      throw new Error(`[${p.name}.init] ${e?.stack || e}`);
    }
    if (p.slot === 'terrain') {
      const T = E.terrain,
        a = p.api.inner || p.api,
        fn = a.heightAt || a.height;
      let surf = a.surface || a.heightField || a.heightGrid;
      if (surf && !(surf.heights || surf.data || surf.texture)) surf = null;
      if (!T.published && (surf || typeof fn === 'function')) {
        const g = { ...(surf || {}), heightAt: typeof fn === 'function' ? (x, z) => fn.call(a, x, z) : surf.heightAt };
        if (!surf) {
          const t = performance.now();
          for (let i = 0; i < 500; i++)
            g.heightAt(T.bounds.minX + ((i * 0.618) % 1) * T.sizeX, T.bounds.minZ + ((i * 0.377) % 1) * T.sizeZ);
          g.width = g.height = ((performance.now() - t) / 500) * 2048 * 2048 < 2500 ? 2048 : 1024;
          g.bounds = T.bounds;
        }
        try {
          await host.phase('terrain.publish', () => T.set(g));
        } catch (e) {
          throw new Error(`[${p.name}] publishing terrain height: ${e.message}`);
        }
      }
      if (T.published) L.settleFlight?.((x, z) => T.height(x, z));
      if (L.stage) L.stage.setGround((x, z) => T.height(x, z));
      SL = surfaceLayout(L, T);
    }
    E.shared[p.slot] ??= p.api;
    E.shared[p.name] ??= p.api;
  }
  vkLB.partsLoaded();
  for (const p of parts) {
    const r = p.api.ready || p.mod.ready;
    if (r && r.then) {
      await r;
      continue;
    }
    if (typeof r === 'function')
      try {
        await host.phase(p.name + '.ready', () => (p.api.ready ? p.api.ready(p.ctx) : p.mod.ready(p.ctx, p.api)));
      } catch (e) {
        throw new Error(`[${p.name}.ready] ${e?.stack || e}`);
      }
  }
  if (!E.ownBackdrop && parts.some((p) => p.slot === 'terrain')) await addBackdrop(E);
  await host.phase('compile', async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  });
  await E.tex?.releaseBC?.();
  E.draws.sort((a, b) => a.order - b.order);
  E.hooks.sort((a, b) => a.order - b.order);
  function resize(outW, outH) {
    E.T?.all.forEach((t) => t.destroy());
    const [w, h] = (
        RES.internalSize && !(opts.scale || look.scale)
          ? RES.internalSize(outW, outH, E.scale)
          : [outW * E.scale, outH * E.scale]
      ).map((v) => Math.max(16, Math.round(v))),
      all = [];
    const tex = (a, b, format, o = {}) => {
      const t = g.tex(a, b, format, { render: 1, nostore: (o.mips || 1) === 1, ...o });
      all.push(t);
      return t;
    };
    const T = { w, h, outW, outH, all, tex };
    const st = {
      nostore: !E.hooks.some((h) => h.stage !== 'pre' && h.stage !== 'afterCull') || !!E.dspeedNoStore?.(E.hooks),
    };
    T.color = tex(w, h, 'rgba16float', st);
    T.aux = tex(w, h, 'rgba16float', st);
    T.depth = tex(w, h, 'depth32float');
    T.sceneMips = E.sceneMips || 1;
    T.scene = tex(w, h, 'rgba16float', { mips: T.sceneMips });
    T.sceneDepth = tex(w, h, 'depth32float');
    if (reflection) {
      const rs = (look.reflectionScale || 1) * reflection.scale,
        rw = Math.max(16, Math.round(w * rs)),
        rh = Math.max(16, Math.round(h * rs));
      T.reflRaw = tex(rw, rh, 'rgba16float');
      T.reflAux = tex(rw, rh, 'rgba16float');
      T.reflDepth = tex(rw, rh, 'depth32float');
      T.refl = tex(rw, rh, 'rgba16float', { mips: reflection.mips || 1 });
      T.flipBG = flip.bind({ src: T.reflRaw });
      if (reflection.depth && flipD) {
        T.reflD = tex(rw, rh, 'depth32float');
        T.flipDBG = device.createBindGroup({
          layout: flipD.pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: T.reflDepth.view },
            { binding: 1, resource: { buffer: flipK } },
          ],
        });
      }
    }
    E.T = T;
    E.rebind();
    post.resize(T);
    for (const m of E.modules) m.resize?.(T);
    for (const p of parts) {
      p.ctx.width = w;
      p.ctx.height = h;
      p.api.resize?.(w, h);
    }
  }
  E.skip = new Set();
  const on = (d) => d.enabled !== false && !E.disabled.has(d.owner) && !E.skip.has(d.owner);
  E.drawList = (rp, v, items, kind) => {
    rp.setBindGroup(0, E.bindGroup(v.key, kind));
    for (const d of items) {
      let pipe = kind === 'depth' ? d.shadowPipeline : d.pipeline;
      if (!pipe) continue;
      if (kind !== 'depth') {
        if (E.dbg && v.kind === 'main' && d.debugPipe) pipe = d.debugPipe;
      }
      if (d.visible && !d.visible(v)) continue;
      rp.setPipeline(pipe);
      if (d.bindGroups)
        d.bindGroups.forEach((bg, i) => rp.setBindGroup(i + 1, (typeof bg === 'function' ? bg(v) : bg) || emptyBG));
      try {
        (kind === 'depth' && d.drawShadow ? d.drawShadow : d.draw)(rp, v.biased?.[d.slot] || v, E.F);
      } catch (e) {
        throw new Error(`[${d.name}] ${e.message}`);
      }
    }
  };
  const cullJobs = (enc, jobs) => {
    let cp = null;
    const open = () => (cp ||= enc.beginComputePass({ label: 'cull' }));
    for (const [v, filter] of jobs)
      for (const s of culler.sets) {
        if (!s.enabled || !s.count || !filter(s) || E.disabled.has(s.owner)) continue;
        culler.encode(open, s, v);
      }
    cp?.end();
  };
  E.cullFor = (enc, vs, filter = () => true) =>
    cullJobs(
      enc,
      vs.map((v) => [v, filter]),
    );
  const depthPass = (enc, view, clear) =>
    enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view,
        depthLoadOp: clear ? 'clear' : 'load',
        depthClearValue: 0,
        depthStoreOp: 'store',
      },
    });
  E.depthPass = depthPass;
  const colorPass = (enc, c, a, z, clear, readOnly = false) =>
    enc.beginRenderPass({
      colorAttachments: [c, a].map((t) => ({
        view: t.view,
        loadOp: clear ? 'clear' : 'load',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: readOnly
        ? { view: z.view, depthReadOnly: true }
        : { view: z.view, depthLoadOp: clear ? 'clear' : 'load', depthClearValue: 0, depthStoreOp: 'store' },
    });
  E.colorPass = colorPass;
  const runDraws = (f, items, open, v, kind, tail) => {
    const rp = open(f.encoder, true);
    E.drawList(rp, v, items, kind);
    tail?.(rp);
    rp.end();
  };
  const beforeView = (enc, v, items) => {
    for (const d of items)
      if (d.beforeView) {
        try {
          d.beforeView(enc, v.biased?.[d.slot] || v, E.F);
        } catch (e) {
          throw new Error(`[${d.name}.beforeView] ${e.message}`);
        }
      }
  };
  E.beforeView = beforeView;
  const runHooks = (f, stage) => {
    for (const h of E.hooks)
      if (h.stage === stage && on(h)) {
        try {
          h.run(f.encoder, E.F);
        } catch (e) {
          throw new Error(`[${h.name}] ${e.message}`);
        }
      }
  };
  let shadowState = '';
  function renderShadows(f, F, casters, fixedOnly = false) {
    const S = E.shadows,
      cam = F.cam;
    const state = [...E.disabled].join() + (E.skip.size ? '' : casters.length);
    if (!E.skip.size && state !== shadowState) {
      shadowState = state;
      S.invalidate();
    }
    const sc = F.shadowCam || cam;
    const moved = S.update(
      sc,
      Math.max(0, E.terrain.height(sc.position[0], sc.position[2])),
      sc === cam ? F.focus : sc.focusDistance,
    );
    const dynMax = Math.min(S.nDyn, look.shadows?.dynamicCascades ?? 1);
    for (const c of S.cascades) {
      if (fixedOnly && !c.fixed) {
        c.enabled = false;
        continue;
      }
      if (!c.enabled) continue;
      const v = Object.assign(c.view, {
        key: 'shadow' + c.i,
        lodEye: F.lodEye || cam.position,
        lodScale: F.lodScale,
        frame: F,
      });
      const mine = casters.filter((d) => d.maxCascade === undefined || c.i <= d.maxCascade);
      const live = c.i < dynMax ? mine.filter((d) => d.shadow === 'dynamic') : [];
      const stat = live.length ? mine.filter((d) => d.shadow !== 'dynamic') : mine;
      const redraw = moved.includes(c) || c.hadDynamic !== live.length > 0;
      if (redraw || live.length) {
        E.writeView(v, F);
        const sets = new Set((redraw ? mine : live).map((d) => d.cullSet).filter(Boolean));
        E.cullFor(f.encoder, [v], (s) => sets.has(s) || s.external);
        beforeView(f.encoder, v, redraw ? mine : live);
      }
      if (redraw) {
        const rp = depthPass(f.encoder, live.length ? c.stat : c.live, true);
        E.drawList(rp, v, stat, 'depth');
        rp.end();
        c.dirty = false;
        c.hadDynamic = live.length > 0;
      }
      if (live.length) {
        f.encoder.copyTextureToTexture(
          { texture: S.cache, origin: [0, 0, c.i] },
          { texture: S.tex, origin: [0, 0, c.i] },
          [S.size, S.size],
        );
        runDraws(f, live, (enc) => depthPass(enc, c.live, false), v, 'depth');
      }
    }
  }
  const NEUTRAL = { exposure: 1, warmth: 0, tint: 0 },
    LIMIT = { exposure: [0.2, 5], warmth: [-2, 2], tint: [-1.5, 1.5] };
  for (const m of [POST, ...SLICES.map((s) => s[0])])
    for (const [k, [n, lo, hi]] of Object.entries(m.VIEW_LOOK || {})) {
      NEUTRAL[k] = n;
      LIMIT[k] = [lo, hi];
    }
  const cameraOnly = (o) => {
    const r = {};
    for (const k in NEUTRAL) if (Number.isFinite(o?.[k])) r[k] = Math.min(LIMIT[k][1], Math.max(LIMIT[k][0], o[k]));
    return r;
  };
  const lookViews = Object.entries(look.views || {})
    .filter(([k]) => L.views[k])
    .map(([k, o]) => ({ o: cameraOnly(o), c: normalizeCamera(L.views[k], 'deg') }));
  E.lookAt = (cam) => {
    let out = cam.viewName ? look.views?.[cam.viewName] : undefined;
    if (!out && !cam.viewName && cam.shotIndex === undefined && look.blend !== false)
      for (const { o, c } of lookViews) {
        const R = Math.max(15, c.focusDistance * 0.25),
          d = M.len(M.sub(cam.position, c.position));
        const w = (1 - M.sstep(R * 0.3, R, d)) * M.sstep(0.8, 0.97, M.dot(cam.fwd, c.fwd));
        if (w <= 0) continue;
        out = {};
        for (const k in o) out[k] = M.mix(NEUTRAL[k], o[k], w);
        break;
      }
    const sl = cam.shot && look.shotLook?.[cam.shot];
    if (sl) out = { ...out, ...sl };
    return cameraOnly(cam.look ? { ...out, ...cam.look } : out);
  };
  function focusOf(cam) {
    if (cam.hasFocus) return cam.focusDistance;
    if (cam.tanY > 0.33) return cam.dist;
    for (let d = 5; d < 3000; d *= 1.08) {
      const x = cam.position[0] + cam.fwd[0] * d,
        y = cam.position[1] + cam.fwd[1] * d,
        z = cam.position[2] + cam.fwd[2] * d;
      if (y < Math.max(0, E.terrain.height(x, z)) + (cam.fwd[1] > -0.02 ? 6 : 0) && E.terrain.height(x, z) > 0)
        return d;
      if (y < 0) return d;
    }
    return cam.dist;
  }
  function render(f) {
    const want = sunOfCam(f.view, f.override);
    if (E.holdSun) E.holdSun = false;
    else if (switching || want.name !== E.sunName)
      return Promise.resolve(E.useSun(want)).then(() => {
        f.historyValid = false;
        f.continuous = false;
        f.reset = 'sun';
        return render(f);
      });
    let wait = null;
    let pv = f.view;
    if (pv.sun || L.suns.length > 1) pv = { ...pv, sun: { name: E.sunName, dir: sun.slice() }, sunDir: sun.slice() };
    for (const p of parts)
      if (p.api.prepare && !E.disabled.has(p.name)) {
        const r = p.api.prepare(pv, f.t, f);
        if (r && r.then) (wait ||= []).push(r);
      }
    if (f.debugView)
      for (const d of E.draws)
        if (d.variant && d.pipeline && !d.debugPipe)
          (wait ||= []).push(
            d.variant('debug').then((p) => {
              d.debugPipe = p;
            }),
          );
    return wait ? Promise.all(wait).then(() => draw(f)) : draw(f);
  }
  function draw(f) {
    const T = E.T,
      cam = f.view,
      pc = f.continuous ? f.prevView : cam;
    const taa = P['post.taa'] !== false;
    const J = taa && RES.OWN_JITTER ? post.resolver.jitter(f.accum, T.w, T.h, T.outW, T.outH, f) : f.jitter;
    const jx = taa ? (J[0] * 2) / T.w : 0,
      jy = taa ? (-J[1] * 2) / T.h : 0;
    const camLook = E.lookAt(cam);
    light.camLook = camLook;
    const exposure = P['post.exposure'] * (camLook.exposure ?? 1) * light.meter(P);
    const stable = persp(cam.position, cam.right, cam.up, cam.fwd, cam.tanX, cam.tanY);
    const vp = persp(cam.position, cam.right, cam.up, cam.fwd, cam.tanX, cam.tanY, jx, jy);
    const prev = persp(pc.position, pc.right, pc.up, pc.fwd, pc.tanX, pc.tanY);
    const shot = !f.override && L.shotAt ? L.shotAt(f.t) : null,
      hold = shot && look.holdLod !== false;
    const lodEye = hold ? shot.lodEye : cam.position,
      lodTan = hold ? Math.tan((shot.mid.fovY * Math.PI) / 360) : cam.tanY;
    const pixelAngle = (2 * cam.tanY) / T.h,
      lodScale = Math.min(2, Math.max(0.1, lodTan / 0.4663));
    const main = {
      key: 'main',
      kind: 'main',
      index: 0,
      viewProj: vp,
      stable,
      prev,
      inv: invert(vp),
      planes: frustumPlanes(stable),
      camPos: cam.position,
      fwd: cam.fwd,
      right: cam.right,
      up: cam.up,
      width: T.w,
      height: T.h,
      pixelAngle,
      tanY: cam.tanY,
      jitter: [jx, jy],
      lodEye,
      lodScale,
    };
    const mv = makeView(cam, T.w, T.h, { near: NEAR });
    mv.proj[8] = -jx;
    mv.proj[9] = -jy;
    const F = (E.F = {
      t: f.t,
      time: f.t,
      prevT: f.prevT,
      prevTime: f.prevT,
      dt: f.dt,
      index: f.index,
      accum: f.accum,
      reset: !f.continuous,
      continuous: f.continuous,
      still: f.still,
      width: T.w,
      height: T.h,
      look: camLook,
      cam,
      camera: cam,
      camPos: cam.position,
      camFwd: cam.fwd,
      fovY: cam.fovY,
      near: NEAR,
      view: mv.view,
      proj: mv.proj,
      viewProj: vp,
      viewProjStable: stable,
      invViewProj: main.inv,
      prevViewProj: prev,
      main,
      pixelAngle,
      lodScale,
      lodEye,
      shot,
      shotIndex: shot ? shot.index : -1,
      cut: !!f.cut,
      exposure,
      sunDir: sun,
      sunName: E.sunName,
      viewName: cam.viewName || null,
      focus: focusOf(cam),
      params: P,
      override: f.override,
      colorView: T.color.view,
      auxView: T.aux.view,
      depthView: T.depth.view,
      sceneColorView: T.scene.view,
      sceneDepthView: T.sceneDepth.view,
      colorTexture: T.color.t,
      depthTexture: T.depth.t,
      sceneColorTexture: T.scene.t,
      sceneDepthTexture: T.sceneDepth.t,
      reflectionView: T.refl?.view || null,
      reflectionDepthView: T.reflD?.view || null,
      reflectionViewProj: null,
      shared: (kind = 'lit') => E.bindGroup('main', kind),
    });
    main.frame = F;
    if (hold && cam.tanY < 0.33) F.shadowCam = E.makeView(shot.mid, T.w, T.h);
    const lodHere = look.lodAt?.[(shot ? shot.name : cam.viewName) || ''],
      lod = lodHere ? { ...look.lod, ...lodHere } : look.lod;
    if (lod) {
      main.biased = {};
      for (const k in lod) main.biased[k] = { ...main, biased: null, lodScale: lodScale / lod[k] };
    }
    /*vk-interior frame*/ if (E.interior) E.interior.frame(f, F);
    /*/vk-interior*/ E.budgetView?.(F);
    for (const p of parts)
      if (p.api.update && !E.disabled.has(p.name)) {
        try {
          p.api.update(F, f.encoder);
        } catch (e) {
          throw new Error(`[${p.name}.update] ${e.message}`);
        }
      }
    E.writeView(main, F);
    const dry = !!(shot && look.dry?.includes(shot.name));
    const draws = E.interior ? E.interior.draws(E.draws.filter(on)) : E.draws.filter(on) /*/vk-interior*/,
      opaque = draws.filter((d) => d.pass === 'opaque'),
      water = draws.filter((d) => d.pass === 'water'),
      trans = draws.filter((d) => d.pass === 'transparent');
    runHooks(f, 'pre');
    const casters = opaque.filter((d) => d.shadowPipeline);
    if (!E.skip.has('host.shadows')) renderShadows(f, F, casters);
    const dbg = (E.dbg = f.debugView ? DEBUG_VIEWS.indexOf(f.debugView.name) + 1 : 0);
    light.reflection =
      T.refl &&
      /*vk-interior dry*/ !E.interior?.dry &&
      /*/vk-interior*/ !dry &&
      cam.position[1] > 0.05 &&
      reflection.enabled !== false
        ? 1
        : 0;
    light.update(P, E.shadows, dbg);
    E.writeView(main, F);
    let refl = null;
    if (
      T.refl &&
      /*vk-interior dry*/ !E.interior?.dry &&
      /*/vk-interior*/ !dry &&
      cam.position[1] > 0.05 &&
      reflection.enabled !== false &&
      !E.skip.has('host.reflection') &&
      !E.dspeedHold?.(F)
    ) {
      const mir = (v) => [v[0], -v[1], v[2]],
        eye = mir(cam.position),
        r = M.mul(mir(cam.right), -1),
        u = mir(cam.up),
        fw = mir(cam.fwd);
      const m = persp(eye, r, u, fw, cam.tanX, cam.tanY);
      {
        let k = 100;
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            const dy = fw[1] + r[1] * sx * cam.tanX + u[1] * sy * cam.tanY;
            if (dy > 0.01) k = Math.min(k, 1 / dy);
          }
        k *= 0.98;
        for (let c = 0; c < 4; c++) m[c * 4 + 2] = m[c * 4 + 3];
        m[6] -= k;
        m[14] -= k * 0.05;
        if (T.reflD)
          device.queue.writeBuffer(
            flipK,
            0,
            new Float32Array([fw[1], r[1] * cam.tanX, u[1] * cam.tanY, k, k * (eye[1] + 0.05), 0, 0, 0]),
          );
      }
      refl = {
        key: 'reflection',
        kind: 'reflection',
        index: 0,
        viewProj: m,
        planes: frustumPlanes(m),
        camPos: eye,
        fwd: fw,
        right: r,
        up: u,
        width: T.refl.w,
        height: T.refl.h,
        pixelAngle: (2 * cam.tanY) / T.refl.h,
        tanY: cam.tanY,
        lodEye,
        lodScale,
        frame: F,
      };
      E.writeView(refl, F);
      F.reflectionViewProj = persp(eye, mir(cam.right), u, fw, cam.tanX, cam.tanY);
    }
    const reflItems = refl ? opaque.filter((d) => d.reflect !== false && d.pipeline) : [];
    {
      const enc = f.encoder;
      const jobs = [[main, () => true]];
      if (refl) {
        const s = new Set(reflItems.map((d) => d.cullSet));
        jobs.push([refl, (q) => s.has(q) || q.external]);
      }
      cullJobs(enc, jobs);
      beforeView(enc, main, draws);
      if (refl) beforeView(enc, refl, reflItems);
    }
    if (refl) {
      const enc = f.encoder;
      const rp = colorPass(enc, T.reflRaw, T.reflAux, T.reflDepth, true);
      E.drawList(rp, refl, reflItems, 'lit');
      rp.end();
      const fp = enc.beginRenderPass({
        colorAttachments: [{ view: T.refl.mips > 1 ? T.refl.mip(0) : T.refl.view, loadOp: 'clear', storeOp: 'store' }],
      });
      fp.setPipeline(flip.pipe);
      fp.setBindGroup(0, T.flipBG);
      fp.draw(3);
      fp.end();
      if (T.reflD) {
        const dp = depthPass(enc, T.reflD.view, true);
        dp.setPipeline(flipD.pipe);
        dp.setBindGroup(0, T.flipDBG);
        dp.draw(3);
        dp.end();
      }
      if (T.refl.mips > 1) helpers.genMipsFast(T.refl, enc);
    }
    runHooks(f, 'afterCull');
    for (const m of E.modules) if (!E.skip.has(m.name)) m.beforeOpaque?.(f, F, opaque, main);
    runDraws(
      f,
      opaque.filter((d) => d.pipeline),
      (enc, c) => colorPass(enc, T.color, T.aux, T.depth, c),
      main,
      'lit',
      (rp) => {
        rp.setBindGroup(0, E.bindGroup('main', 'lit'));
        rp.setPipeline(E.skyPipe);
        rp.draw(3);
      },
    );
    for (const m of E.modules) if (!E.skip.has(m.name)) m.afterOpaque?.(f, F);
    const needScene =
      water.length ||
      trans.length ||
      E.hooks.some((h) => h.stage.startsWith('after') && h.stage !== 'afterCull' && on(h));
    const copy = (enc) => {
      enc.copyTextureToTexture({ texture: T.color.t }, { texture: T.scene.t }, [T.w, T.h]);
      enc.copyTextureToTexture({ texture: T.depth.t }, { texture: T.sceneDepth.t }, [T.w, T.h]);
      if (T.sceneMips > 1) helpers.genMipsFast(T.scene, enc);
    };
    if (needScene) copy(f.encoder);
    runHooks(f, 'afterOpaque');
    if (water.length && E.hooks.some((h) => h.stage === 'afterOpaque' && on(h))) copy(f.encoder);
    if (water.length) runDraws(f, water, (enc) => colorPass(enc, T.color, T.aux, T.depth, false), main, 'scene');
    if (E.hooks.some((h) => h.stage === 'afterWater') && water.length) copy(f.encoder);
    runHooks(f, 'afterWater');
    /*vk-interior dim*/ if (E.interior?.active) E.interior.beforeTransparent(f, F);
    /*/vk-interior*/ if (trans.length) {
      if (water.length || E.hooks.some((h) => h.stage === 'afterWater' || h.stage === 'afterOpaque')) copy(f.encoder);
      runDraws(f, trans, (enc) => colorPass(enc, T.color, T.aux, T.depth, false, true), main, 'scene');
    }
    runHooks(f, 'afterTransparent');
    for (const m of E.modules) if (!E.skip.has(m.name)) m.beforePost?.(f, F);
    const raw = [1, 2, 4, 7, 8, 9].includes(dbg);
    if (!E.skip.has('host.post'))
      ((enc) =>
        post.render(
          f,
          enc,
          {
            cur: persp(cam.position, cam.right, cam.up, cam.fwd, cam.tanX, cam.tanY, 0, 0, cam.position),
            prev: persp(pc.position, pc.right, pc.up, pc.fwd, pc.tanX, pc.tanY, 0, 0, cam.position),
            dt: f.dt,
            jx,
            jy,
            reset: !f.historyValid,
            exposure,
            look: camLook,
            raw,
            F,
            E,
          },
          P,
        ))(f.encoder);
  }
  let packer = null;
  const INSPECT = `struct IC { pvp: mat4x4f, vp: mat4x4f, inv: mat4x4f, res: vec4f };
  @group(0) @binding(0) var<uniform> C: IC; @group(0) @binding(1) var iD: texture_depth_2d; @group(0) @binding(2) var iV: texture_2d<f32>; @group(0) @binding(3) var iC: texture_2d<f32>;
  fn wp(px: vec2i) -> vec3f { let q = clamp(px, vec2i(0), vec2i(C.res.xy) - 1); let uv = (vec2f(q) + 0.5) / C.res.xy; let d = max(textureLoad(iD, q, 0), 1e-7); let w = C.inv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); return w.xyz / w.w; }
  fn hostInspect(px: vec2i) -> HostInspect { var o: HostInspect; let d = textureLoad(iD, px, 0); o.hdr = textureLoad(iC, px, 0).rgb;
    let w = wp(px); let a = C.vp * vec4f(w, 1.0); let b = C.pvp * vec4f(w, 1.0);
    o.motion = ((a.xy / a.w - b.xy / max(b.w, 1e-4)) * vec2f(0.5, -0.5) - textureLoad(iV, px, 0).xy) * C.res.xy;
    if (d > 0.0) { o.depth = C.res.z / d; let n = cross(wp(px + vec2i(1, 0)) - w, wp(px + vec2i(0, -1)) - w); o.normal = n / max(length(n), 1e-12); }
    return o; }`;
  const iu = g.ubo(208);
  async function readInspect(names) {
    packer ||= await createInspectPacker(host, { code: INSPECT, buffers: ['depth', 'motion', 'hdr', 'normal'] });
    const T = E.T,
      v = E.F.main,
      a = new Float32Array(52);
    a.set(v.prev, 0);
    a.set(v.stable, 16);
    a.set(v.inv, 32);
    a.set([T.w, T.h, NEAR, 0], 48);
    device.queue.writeBuffer(iu, 0, a);
    return packer.read(
      names,
      packer.bind(
        [{ buffer: iu }, T.depth.view, T.aux.view, T.color.view].map((resource, binding) => ({ binding, resource })),
      ),
      T.w,
      T.h,
    );
  }
  E.profileNames = () => [
    ...parts.map((p) => p.name),
    ...(reflection ? ['host.reflection'] : []),
    ...E.modules.filter((m) => m.name).map((m) => m.name),
    'host.post',
  ];
  E.profiler = createProfiler(E);
  E.flush = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  E.persp = persp;
  E.makeView = (c, w, h) => makeView(normalizeCamera(c, 'deg'), w, h, { near: NEAR });
  E.primeShadows = async () => {
    const S = E.shadows,
      c = host.camera(0),
      casters = E.draws.filter((d) => d.pass === 'opaque' && d.shadowPipeline && d.enabled !== false);
    const F = {
      t: 0,
      time: 0,
      prevT: 0,
      dt: 0,
      index: 0,
      accum: 0,
      exposure: P['post.exposure'],
      cam: c,
      camPos: c.position,
      pixelAngle: 0.001,
      lodScale: 1,
      focus: 0,
      params: P,
      width: host.width,
      height: host.height,
    };
    E.F = F;
    const enc = device.createCommandEncoder();
    renderShadows({ encoder: enc }, F, casters, true);
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    light.update(P, S, 0);
    E.F = null;
  };
  E.loaded = true;
  E.holdSun = L.startSun !== 'default';
  for (const ext of E.lateInit) await host.phase(ext.label || 'light.bake', () => ext(E));
  E.prime();
  return attachBudget(
    {
      E,
      resize,
      render,
      readInspect,
      views: L.views,
      debugViews: DEBUG_VIEWS,
      warmTimes:
        L.edited && !E.holdSun && (opts.warmShots ?? look.warmShots ?? true) ? L.shots.slice(1).map((s) => s.t0) : [],
      debug: { profile: (ctl, progress) => E.profiler.run(ctl, { progress }) },
      onParam(k, v) {
        if (k in pslot) {
          writeParam(k);
          device.queue.writeBuffer(fixed.vk_P.buffer, 0, pvals);
          const [slot, ...rest] = k.split('.');
          const p = parts.find((q) => q.prefix === slot);
          p?.api.onParam?.(rest.join('.'), v, p.ctx.params);
          if (host.params.defs[k].shadows) E.invalidateShadows();
        }
        for (const m of E.modules) m.onParam?.(k, v);
      },
      stats: () => ({
        load: VKLOAD.loadStats(E),
        /*vkload*/ dspeedLoad: E.lb?.stats(),
        dspeedLoad2: E.lb2?.stats(),
        failedPipelines: E.failedPipelines.slice(),
        failedPipelineCount: E.failedPipelines.length,
        parts: Object.fromEntries(
          parts.map((p) => [
            p.name,
            { standin: p.standin, draws: E.draws.filter((d) => d.owner === p.name).length, ...(p.api.stats?.() || {}) },
          ]),
        ),
        internal: E.T && [E.T.w, E.T.h],
        dspeedCuts: E.dspeedCuts?.stats(),
        dspeedLight: E.dspeedLight?.stats(),
        dspeed: E.dspeed?.stats(),
        sun: E.sunName,
        textures: E.tex.stats?.(),
        gi: E.giStats && {
          regions: E.giStats.regions?.length || 0,
          bricks: E.giStats.bricks || 0,
          mb: E.giStats.mb || 0,
          ms: E.giStats.total || 0,
          error: E.giStats.error ? 1 : 0,
          canopy: E.canopy?.stats?.bodies || 0,
          canopyError: E.canopy?.stats?.error ? 1 : 0,
        },
      }),
      dispose() {
        for (const p of parts)
          try {
            p.api.dispose?.();
          } catch {}
        for (const m of E.modules) m.dispose?.();
        post.dispose();
        E.tex.dispose?.();
      },
    },
    budgetCtx,
  );
}
