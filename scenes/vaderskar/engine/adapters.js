import { COVER } from './terrain.js';

export function isolate(prelude, shim) {
  const ids = new Set(
    [...prelude.matchAll(/(?:\bfn|\bstruct|\bconst|\balias|@binding\(\d+\)\s*var(?:<[^>]*>)?)\s+(\w+)/g)]
      .map((m) => m[1])
      .filter((i) => !i.startsWith('vk_')),
  );
  const re = new RegExp(`(?<![\\w.])(${[...ids].join('|')})\\b`, 'g'),
    f = (s) => s.replace(re, 'vkx_$1');
  const own = new Set([...shim.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]));
  return f(prelude) + '\n' + shim.replace(re, (m) => (own.has(m) ? m : 'vkx_' + m));
}

const overrides = (ctx) => {
  const o = { ...(ctx.savedParams || {}), ...(ctx.options.params || {}) },
    out = {};
  for (const [k, v] of Object.entries(o)) {
    if (k.startsWith(ctx.paramPrefix + '.')) out[k.slice(ctx.paramPrefix.length + 1)] = v;
    else if (!k.includes('.')) out[k] ??= v;
  }
  return out;
};
function liveParams(ctx, api, over) {
  const defs = {};
  for (const [k, v] of Object.entries(api.params || {})) {
    const d = v && typeof v === 'object' && !Array.isArray(v) && 'value' in v ? v : v;
    const val = d && typeof d === 'object' && 'value' in d ? d.value : d;
    if (
      typeof val === 'number' ||
      typeof val === 'boolean' ||
      (Array.isArray(val) && val.every((x) => typeof x === 'number'))
    )
      defs[k] = d;
  }
  if (api.setParams) {
    ctx.defineParams(defs);
    const init = {};
    for (const k in over) if (k in defs || !Object.keys(defs).length) init[k] = over[k];
    if (Object.keys(init).length) api.setParams(init);
  }
  return api.setParams ? (k, v) => api.setParams({ [k]: v }) : undefined;
}

const GRASS = /* wgsl */ `
fn gViewProj() -> mat4x4f { return frame.viewProj; }
fn gCam() -> vec3f { return frame.mainCamPos; }
fn gTime() -> f32 { return frame.time; }
fn gPrevTime() -> f32 { return frame.prevTime; }
fn gSunDir() -> vec3f { return frame.sunDir; }
fn gSunE() -> vec3f { return frame.sunColor; }
fn gAmbient(p: vec3f, n: vec3f) -> vec3f { return ambientLight(p, n); }
var<private> vk_gsun: f32 = -1.0;
fn gSunVis(p: vec3f) -> f32 { vk_gsun = vk_shadow(p + frame.sunDir * 0.03, vec3f(0.0), 4); return vk_gsun; }
fn gWind() -> vec3f { return vec3f(frame.windDir.x, 0.0, frame.windDir.y) * frame.windSpeed; }
fn gRes() -> vec2f { return frame.resolution; }
fn gDither(px: vec2f) -> f32 { return frameNoise(px); }
fn gHeight(xz: vec2f) -> f32 { return terrainHeight(xz); }
fn gShadowClip(p: vec3f) -> vec4f { return toClip(p); }
`;
const GRASS_OUT = /* wgsl */ `
alias GOut = SurfaceOut;
fn gOut(color: vec3f, p: vec3f, prevP: vec3f) -> GOut {
  if (vk_DEPTH_ONLY) { return SurfaceOut(vec4f(0.0), vec4f(0.0)); }
  return makeOutputLit(aerialPerspective(color, p), 1.0, p, prevP, 0.0, select(-1.0, 0.6 * vk_gsun, vk_gsun >= 0.0));
}
`;

export function grassGround(T, n = 1024) {
  const size = Math.max(T.sizeX, T.sizeZ),
    cell = size / n;
  const minX = (T.bounds.minX + T.bounds.maxX) / 2 - size / 2,
    minZ = (T.bounds.minZ + T.bounds.maxZ) / 2 - size / 2;
  const height = new Float32Array(n * n),
    cover = new Uint8Array(n * n * 8),
    c = {};
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = minX + (i + 0.5) * cell,
        z = minZ + (j + 0.5) * cell,
        q = j * n + i;
      height[q] = T.height(x, z);
      T.cover(x, z, c);
      for (let k = 0; k < 8; k++) cover[q * 8 + k] = Math.round(c[COVER[k]] * 255);
    }
  const coverAt = (x, z, out = {}) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x - minX) / cell - 0.5)),
      fz = Math.min(n - 1.001, Math.max(0, (z - minZ) / cell - 0.5));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * 8,
      k2 = k + n * 8;
    for (let q = 0; q < 8; q++)
      out[COVER[q]] =
        ((cover[k + q] * (1 - u) + cover[k + 8 + q] * u) * (1 - v) +
          (cover[k2 + q] * (1 - u) + cover[k2 + 8 + q] * u) * v) /
        255;
    return out;
  };
  return { n, minX, minZ, size, cell, height, cover, heightAt: (x, z) => T.height(x, z), coverAt };
}

async function grass(ctx, mod) {
  const over = overrides(ctx);
  const param = (k, d) => (k in ctx.params ? ctx.params[k] : k in over ? +over[k] : d);
  const layers = ctx.layers || mod.layers || { ground: true, shrubs: true };
  const G = (f) => ({ ...f, camFwd: f.cam.fwd, viewProj: f.viewProjStable });
  let cur = null,
    curSrc = null;
  const fr = (f) => {
    if (curSrc !== f) {
      curSrc = f;
      cur = G(f);
    }
    return cur;
  };
  const env = {
    device: ctx.device,
    layout: ctx.layout,
    seed: ctx.seed,
    layers,
    ground: grassGround(ctx.terrain, param('gn', 1024)),
    sun: { ...ctx.sun, E: ctx.sun.color },
    skyE: ctx.sky.color,
    wind: ctx.wind,
    commonWGSL: isolate(ctx.wgsl.shared, GRASS),
    frameBGL: ctx.sharedLayout,
    get frameBG() {
      return ctx.sharedBindGroup();
    },
    ctx,
    param,
    addDrawable(d) {
      const h = ctx.addDraw({
        label: d.label,
        code: d.code,
        shim: GRASS + GRASS_OUT,
        layouts: [d.bindGroupLayout || null],
        bindGroups: [d.bindGroup || null],
        buffers: d.vertexBuffers || [],
        topology: d.topology,
        cull: d.cullMode,
        order: (d.order || 0) - 100,
        shadow: d.castShadow ? 'static' : false,
        maxCascade: d.maxCascade ?? 1,
        reflect: false,
        draw: (p, v, f) => d.draw(p, fr(f)),
        drawShadow: (p, v, f) =>
          (d.drawShadow || d.draw)(p, { ...fr(f), shadow: { center: v.center, radius: v.radius, cascade: v.index } }),
      });
      Object.defineProperty(h, 'hidden', {
        get: () => !h.enabled,
        set: (x) => {
          h.enabled = !x;
        },
      });
      return h;
    },
  };
  const api = (await mod.createGrass(env)) || {};
  const onParam = liveParams(ctx, api, over);
  if (api.prepare) ctx.addPass({ stage: 'pre', label: 'prepare', run: (enc, f) => api.prepare(enc, fr(f)) });
  return {
    setSun:
      api.setSun &&
      ((s) => api.setSun(Object.assign(s.dir.slice(), s, { E: s.color }), { ...s, dir: s.dir, E: s.color })),
    update: api.update && ((f) => api.update(f.t, fr(f))),
    stats: api.stats && (() => api.stats()),
    onParam,
    dispose: () => api.dispose?.(),
    inner: api,
  };
}

const WATER = /* wgsl */ `
fn envSky(dir: vec3f, rough: f32) -> vec3f { let d = normalize(dir); return envRadiance(normalize(vec3f(d.x, max(d.y, 0.0), d.z) + vec3f(0.0, 1e-4, 0.0)), rough); }
fn envShadow(p: vec3f) -> f32 { return vk_shadow(p, vec3f(0.0, 1.0, 0.0), 4); }
fn envFog(col: vec3f, p: vec3f) -> vec3f { return aerialPerspective(col, p); }
fn envHeight(xz: vec2f) -> f32 { if (!insideTerrain(xz) && frame.reserved[5].z <= 0.0) { return min(-20.0, terrainHeight(xz)); } return terrainHeight(xz); }
`;
async function water(ctx, mod) {
  const mirror = mod.mirror !== false;
  if (mirror) ctx.requestReflection({ scale: 0.5, depth: true });
  const env = {
    device: ctx.device,
    layout: ctx.layout,
    seed: ctx.seed,
    colorFormat: 'rgba16float',
    depthFormat: 'depth32float',
    ctx,
    sun: { dir: ctx.sun.dir, color: ctx.sun.irradiance },
    skyIrradiance: ctx.sky.irradiance,
    exposure: ctx.exposure,
    width: ctx.width,
    height: ctx.height,
    envWGSL: isolate(ctx.wgsl.shared, WATER),
    envBGL: ctx.sharedLayout,
    get envBG() {
      return ctx.sharedBindGroup();
    },
    hasMirror: mirror,
  };
  const api = await mod.createWater(env);
  const onParam = liveParams(ctx, api, overrides(ctx));
  ctx.addPass({
    stage: 'afterWater',
    label: 'water',
    run: (enc, f) => {
      const m = !!f.reflectionViewProj;
      api.render({
        ...f,
        encoder: enc,
        mirrorView: m ? f.reflectionView : null,
        mirrorViewProj: f.reflectionViewProj,
        mirrorDepthView: m ? f.reflectionDepthView : null,
      });
    },
  });
  return {
    setSun: api.setSun && ((s) => api.setSun(Object.assign(s.dir.slice(), s, { color: s.irradiance }))),
    resize: api.resize && ((w, h) => api.resize(w, h)),
    stats: api.stats && (() => api.stats()),
    onParam,
    dispose: () => api.dispose?.(),
    inner: api,
  };
}

const TERRAIN = /* wgsl */ `
struct F_ { viewProj: mat4x4f, invViewProj: mat4x4f, camPos: vec4f, sunDir: vec4f, sunCol: vec4f, skyCol: vec4f, gndCol: vec4f, screen: vec4f, bounds: vec4f, misc: vec4f };
var<private> F: F_;
fn vk_fillF() {
  F.viewProj = frame.viewProj; F.invViewProj = frame.invViewProj; F.camPos = vec4f(frame.camPos, frame.time); F.sunDir = vec4f(frame.sunDir, 0.0);
  F.sunCol = vec4f(frame.sunColor, 0.0); F.skyCol = vec4f(frame.skyColor, 0.0); F.gndCol = vec4f(frame.groundColor, 0.0);
  F.screen = vec4f(frame.resolution, frame.invResolution); F.bounds = vec4f(frame.terrainMin, frame.terrainInvSize); F.misc = vec4f(frame.pixelAngle, 0.0, 0.0, 0.0);
}
fn skyColor(d: vec3f) -> vec3f { return skyRadiance(d); }
fn terrainLight(p: vec3f) -> vec2f { return vec2f(sunShadow(p, vec3f(0.0, 1.0, 0.0)), skyVisibility(p, vec3f(0.0, 1.0, 0.0))); }
fn applyFog(c: vec3f, p: vec3f) -> vec3f { return aerialPerspective(c, p); }
var<private> vk_ts: Surface;
var<private> vk_thas: bool;
fn shade(albedo: vec3f, n: vec3f, rough: f32, ao: f32, shadow: f32, p: vec3f) -> vec3f {
  var s = makeSurface(p, n); s.albedo = albedo; s.roughness = rough; s.ao = ao; s.sunOcclusion = shadow; s.geoNormal = terrainNormal(p.xz);
  vk_ts = s; vk_thas = true; return vec3f(0.0);
}
fn vk_tout(c: vec4f) -> SurfaceOut { if (vk_thas) { return vkx_shade(vk_ts); } return SurfaceOut(vec4f(c.rgb, 1.0), vec4f(0.0, 0.0, -1.0, 0.0)); }
`;

function wrapEntries(code) {
  const re = /@(vertex|fragment)\s+fn\s+(\w+)\s*\(/g;
  let out = '',
    at = 0,
    m,
    tail = '';
  const names = {};
  while ((m = re.exec(code))) {
    let i = re.lastIndex,
      d = 1;
    while (d && i < code.length) {
      const c = code[i++];
      if (c === '(') d++;
      else if (c === ')') d--;
    }
    const args = code.slice(re.lastIndex, i - 1),
      open = code.indexOf('{', i),
      ret = code.slice(i, open);
    const parts = [];
    let depth = 0,
      cur = '';
    for (const c of args) {
      if (c === '(' || c === '<') depth++;
      if (c === ')' || c === '>') depth--;
      if (c === ',' && !depth) {
        parts.push(cur);
        cur = '';
      } else cur += c;
    }
    if (cur.trim()) parts.push(cur);
    const strip = (a) => a.replace(/@\w+(\s*\([^)]*\))?/g, '').trim(),
      ids = parts.map((a) => strip(a).split(':')[0].trim());
    const rtype = strip(ret.replace('->', '')),
      inner = 'vk_in_' + m[2];
    out += code.slice(at, m.index) + `fn ${inner}(${parts.map(strip).join(', ')}) -> ${rtype} `;
    at = open;
    if (m[1] === 'vertex') {
      names.vs ||= m[2];
      tail += `@vertex fn ${m[2]}(${args}) ${ret} { vk_fillF(); return ${inner}(${ids.join(', ')}); }\n`;
    } else {
      names.fs ||= m[2];
      tail += `@fragment fn ${m[2]}(${args}) -> vkx_SurfaceOut { vk_fillF(); let c = ${inner}(${ids.join(', ')}); return vk_tout(c); }\n`;
    }
  }
  return { code: out + code.slice(at) + '\n' + tail, ...names };
}
async function terrain(ctx, mod) {
  const dev = ctx.device,
    mods = new Map(),
    pipes = new Map(),
    layouts = new Map(),
    MARK = '/*vk-terrain*/\n',
    fake = {};
  const mk = (d) => {
    if (!d.code.startsWith(MARK)) return dev.createShaderModule(d);
    const m = {
      code: d.code
        .slice(MARK.length)
        .replace(/\bsClamp\b/g, 'vkx_sLinear')
        .replace(/\bsWrap\b/g, 'vkx_sAniso'),
      getCompilationInfo: async () => ({ messages: [] }),
    };
    mods.set(m, m.code);
    return m;
  };
  const pipe = (d) => {
    const code = mods.get(d.vertex.module);
    if (!code) return null;
    const p = { d, code };
    pipes.set(p, p);
    return p;
  };
  const proxy = new Proxy(dev, {
    get(t, k) {
      if (k === 'createShaderModule') return mk;
      if (k === 'createPipelineLayout')
        return (d) => {
          if (d.bindGroupLayouts[0] !== fake) return t.createPipelineLayout(d);
          const l = { layouts: d.bindGroupLayouts.slice(1) };
          layouts.set(l, l);
          return l;
        };
      if (k === 'createRenderPipeline') return (d) => pipe(d) || t.createRenderPipeline(d);
      if (k === 'createRenderPipelineAsync')
        return (d) => {
          const p = pipe(d);
          return p ? Promise.resolve(p) : t.createRenderPipelineAsync(d);
        };
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  const api = await mod.create({
    ...ctx,
    device: proxy,
    colorFormat: 'rgba16float',
    depthFormat: 'depth32float',
    sampleCount: 1,
    depthCompare: 'greater-equal',
    frameLayout: fake,
    frameGroup: fake,
    commonWGSL: MARK,
    sunDir: ctx.sun.dir,
    shader: async (code, label) => mk({ code, label }),
  });
  const fr = (f) => ({
    cam: f.cam,
    position: f.cam.position,
    target: f.cam.target,
    fovY: f.cam.fov,
    viewProj: f.viewProj,
    time: f.t,
    width: f.width,
    height: f.height,
    pixelAngle: f.pixelAngle,
    index: f.index,
    cut: f.reset,
  });
  for (const p of pipes.values()) {
    const w = wrapEntries(p.code),
      d = p.d;
    ctx.addDraw({
      label: d.label || 'terrain',
      code: w.code,
      shim: TERRAIN,
      vs: d.vertex.entryPoint || w.vs,
      fs: d.fragment.entryPoint || w.fs,
      layouts: d.layout.layouts || [],
      buffers: d.vertex.buffers || [],
      cull: d.primitive?.cullMode,
      shadow: false,
      reflect: false,
      draw(rp, v, f) {
        let on = false;
        api.draw(
          new Proxy(rp, {
            get(t, k) {
              if (k === 'setPipeline')
                return (q) => {
                  on = q === p;
                };
              if (k === 'setBindGroup')
                return (i, ...a) => {
                  if (i > 0 && on) t.setBindGroup(i, ...a);
                };
              const x = t[k];
              return typeof x === 'function' ? (...a) => (on ? x.apply(t, a) : undefined) : x;
            },
          }),
          fr(f),
        );
      },
    });
  }
  return {
    inner: api,
    setSun: api.setSun && ((s) => api.setSun(s)),
    ready() {
      ctx.castTerrainShadow();
    },
    prepare: api.prepare && ((cam) => api.prepare(cam)),
    update(f, enc) {
      api.update?.(fr(f), enc);
    },
    resize: api.resize && ((w, h) => api.resize(w, h)),
    stats: api.stats && (() => api.stats()),
    dispose: () => api.dispose?.(),
  };
}

export function adapt(mod) {
  if (mod.init) return mod;
  if (mod.createGrass) return { ...mod, slot: mod.slot || 'grass', init: (ctx) => grass(ctx, mod) };
  if (mod.createWater) return { ...mod, slot: mod.slot || 'water', init: (ctx) => water(ctx, mod) };
  if (mod.create && /commonWGSL|frameLayout/.test(String(mod.create)))
    return { ...mod, slot: mod.slot || 'terrain', init: (ctx) => terrain(ctx, mod) };
  return mod;
}
