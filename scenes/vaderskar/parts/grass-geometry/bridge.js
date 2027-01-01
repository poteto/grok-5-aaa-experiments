import { buildGround, groundLayout, yieldToPlan, clearFlooded, stageGround, fitPlan, COVER_KEYS } from './ground.js';

function isolate(prelude, shim) {
  const ids = new Set(
    [
      ...prelude.matchAll(
        /(?:\bfn|\bstruct|\bconst|\balias|\boverride|@binding\(\d+\)\s*var(?:<[^>]*>)?|\bvar<private>)\s+(\w+)/g,
      ),
    ]
      .map((m) => m[1])
      .filter((i) => !i.startsWith('vk_')),
  );
  const re = new RegExp(`(?<![\\w.])(${[...ids].join('|')})\\b`, 'g'),
    f = (s) => s.replace(re, 'vkx_$1');
  const own = new Set([...shim.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]));
  return f(prelude) + '\n' + shim.replace(re, (m) => (own.has(m) ? m : 'vkx_' + m));
}

const has = (src, fn) => new RegExp(`\\bfn\\s+${fn}\\s*\\(`).test(src);

function commonShim(shared) {
  const vis = has(shared, 'vk_shadow')
    ? 'vk_shadow(p + frame.sunDir * 0.03, vec3f(0.0), 4)'
    : 'sunShadow(p + frame.sunDir * 0.03, vec3f(0.0))';
  return /*wgsl*/ `
fn gViewProj() -> mat4x4f { return frame.viewProj; }
fn gCam() -> vec3f { return frame.mainCamPos; }
fn gPullClip(p: vec3f, pull: f32) -> vec4f {
  let e = gCam() - p; let d = max(length(e), 1e-3);
  return gViewProj() * vec4f(p + e / d * clamp(pull, 0.0, min(1.0, d * 0.5)), 1.0);
}
fn gTime() -> f32 { return frame.time; }
fn gPrevTime() -> f32 { return frame.prevTime; }
fn gSunDir() -> vec3f { return frame.sunDir; }
fn gSunE() -> vec3f { return frame.sunColor; }
fn gAmbient(p: vec3f, n: vec3f) -> vec3f { return ambientLight(p, n); }
fn gCanopy(p: vec3f, n: vec3f) -> vec3f { return vk_cvGrass(p, n); }
fn gSunVis(p: vec3f) -> f32 { return ${vis}; }
fn gSunVis1(p: vec3f) -> f32 { return sunShadowFast(p + frame.sunDir * 0.03); }
fn gWind() -> vec3f { return vec3f(frame.windDir.x, 0.0, frame.windDir.y) * frame.windSpeed; }
fn gRes() -> vec2f { return frame.resolution; }
fn gDither(px: vec2f) -> f32 { return frameNoise(px); }
fn gHeight(xz: vec2f) -> f32 { return terrainHeight(xz); }
fn gShadowClip(p: vec3f) -> vec4f { return toClip(p); }
fn gGust(xz: vec2f, t: f32) -> f32 { return windGust(xz, t); }
fn gNormal(xz: vec2f) -> vec3f { return terrainNormal(xz); }
fn gSurface(xz: vec2f) -> vec4f { return groundSurface(xz); }
fn gPixel(p: vec3f) -> f32 { return pixelSize(p); }
fn gSkyE() -> vec3f { return frame.skyColor; }
fn gSky(d: vec3f, rough: f32) -> vec3f { return envRadiance(d, rough); }
fn gSkyVis(p: vec3f, n: vec3f) -> f32 { return skyVisibility(p, n); }
fn gSpec(n: vec3f, v: vec3f, rough: f32, f0: f32) -> vec3f { return ggxSpecular(n, v, frame.sunDir, rough, vec3f(f0)); }
fn gEnvSpec(p: vec3f, r: vec3f, rough: f32) -> vec3f { return envSpecular(p, r, rough); }
`;
}

function vertOutShim(ctx) {
  const o = ctx.wgsl.output ? ctx.wgsl.output({}) : '';
  if (
    !has(ctx.wgsl.shared, 'vk_objMotion') ||
    !has(ctx.wgsl.shared, 'worldFromDepth') ||
    !has(o, 'vk_out') ||
    !has(o, 'vk_finite') ||
    !/vk_DEBUG/.test(o) ||
    !/vk_aux/.test(o) ||
    !/vk_CLIP/.test(o) ||
    !/vk_MODE/.test(o) ||
    !/vk_DEPTH_ONLY/.test(o)
  )
    return '';
  return (
    /*wgsl*/ `
fn gVertColor(color: vec3f, p: vec3f) -> vec3f { return vk_finite(aerialPerspective(gLook_(color), p)); }
fn gVertMotion(p: vec3f, prevP: vec3f) -> vec2f { return clamp(vk_objMotion(p, prevP), vec2f(-2.0), vec2f(2.0)); }
fn gOutV(color: vec3f, m: vec2f, share: f32, px: vec4f) -> GOut {
  if (vk_CLIP || vk_MODE != 0 || vk_DEPTH_ONLY) {
    let p = worldFromDepth(px.xy * frame.invResolution, px.z);
    if (vk_DEPTH_ONLY) { return makeOutputEx(vec3f(0.0), 1.0, p, p, 0.0); }
    var o = makeOutputLit(color, 1.0, p, p, 0.0, share); o.vk_aux = vec4f(m, o.vk_aux.zw); return o;
  }
  if (vk_DEBUG) {
    let p = worldFromDepth(px.xy * frame.invResolution, px.z); var o = makeOutputLit(color, 1.0, p, p, 0.0, share);
    o.vk_aux = vec4f(m, o.vk_aux.zw); return o;
  }
  return vk_out(color, 1.0, m, share, 0.0);
}
` +
    (has(ctx.wgsl.shared, 'airLight') &&
    /struct\s+AirLight\s*\{\s*transmittance:\s*vec3f,?\s*inscatter:\s*vec3f/.test(ctx.wgsl.shared) &&
    has(o, 'vk_cover')
      ? /*wgsl*/ `
fn gLookC(c: vec3f) -> vec3f { return gLook_(c); }
fn gAirT(p: vec3f) -> vec3f { return airLight(p).transmittance; }
fn gAirIn(p: vec3f) -> vec3f { return airLight(p).inscatter; }
fn gOutAV(color: vec3f, alpha: f32, m: vec2f, share: f32, px: vec4f) -> GOut {
  if (vk_CLIP || vk_DEPTH_ONLY || vk_DEBUG) {
    let p = worldFromDepth(px.xy * frame.invResolution, px.z);
    if (vk_DEPTH_ONLY) { return makeOutputEx(vec3f(0.0), alpha, p, p, 0.0); }
    var o = makeOutputLit(color, alpha, p, p, 0.0, saturate(share)); o.vk_aux = vec4f(m, o.vk_aux.zw); return o;
  }
  return vk_out(color, vk_cover(alpha, vec3f(0.0)), m, saturate(share), 0.0);
}
`
      : '')
  );
}

function outShim(k, hostShare) {
  return /*wgsl*/ `
alias GOut = SurfaceOut;
fn gLook_(c: vec3f) -> vec3f {
  let l = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  return max(mix(vec3f(l), c, param_${k}saturation()), vec3f(0.0)) * param_${k}tint() * param_${k}brightness();
}
fn gLit_(color: vec3f, alpha: f32, p: vec3f, prevP: vec3f, share: f32) -> GOut {
  if (vk_DEPTH_ONLY) { return makeOutputEx(vec3f(0.0), alpha, p, prevP, 0.0); }
  return makeOutputLit(aerialPerspective(gLook_(color), p), alpha, p, prevP, 0.0, share);
}
fn gOutL(color: vec3f, p: vec3f, prevP: vec3f, share: f32) -> GOut {
  if (vk_DEPTH_ONLY) { return makeOutputEx(vec3f(0.0), 1.0, p, prevP, 0.0); }
  return makeOutputLit(aerialPerspective(gLook_(color), p), 1.0, p, prevP, 0.0, saturate(share));
}
fn gOutAL(color: vec3f, alpha: f32, p: vec3f, prevP: vec3f, share: f32) -> GOut { return gLit_(color, alpha, p, prevP, saturate(share)); }
fn gOutA(color: vec3f, alpha: f32, p: vec3f, prevP: vec3f) -> GOut {
  ${
    hostShare
      ? 'return gLit_(color, alpha, p, prevP, -1.0); // the host estimates the direct share'
      : `// estimate the direct share from brightness, which saves a shadow lookup per pixel
  let share = saturate(dot(color, vec3f(0.2126, 0.7152, 0.0722)) / max(dot(frame.skyColor, vec3f(0.2126, 0.7152, 0.0722)) * 0.6, 1e-3) - 0.3);
  return gLit_(color, alpha, p, prevP, share * 0.8);`
  }
}
fn gOut(color: vec3f, p: vec3f, prevP: vec3f) -> GOut { return gOutA(color, 1.0, p, prevP); }
`;
}

const look = (k) => ({
  [k + 'brightness']: { value: 1, min: 0.4, max: 2, step: 0.01 },
  [k + 'tint']: [1, 1, 1],
  [k + 'saturation']: { value: 1, min: 0, max: 2, step: 0.01 },
});

export function bridgeParams(layers = [''], over = {}) {
  const o = {};
  for (const k of layers) Object.assign(o, look(k));
  for (const [k, v] of Object.entries(over)) if (k in o) o[k] = Array.isArray(o[k]) ? v : { ...o[k], value: v };
  return o;
}

export function bridgePreload(list) {
  const o = {};
  for (const [dir, d] of list) {
    if (!d || typeof d !== 'object') continue;
    const r = (s) => (typeof s === 'string' && !/^([a-z]+:|\/)/i.test(s) ? dir + '/' + s.replace(/^\.\//, '') : s);
    const t = d.textures;
    if (t && !o.textures) {
      if (typeof t === 'string') o.textures = r(t);
      else if (Array.isArray(t)) {
        if (t.every((s) => typeof s === 'string')) o.textures = t.map(r);
      } else if (Object.values(t).every((v) => typeof v === 'string' || (Array.isArray(v) && typeof v[0] === 'string')))
        o.textures = Object.fromEntries(
          Object.entries(t).map(([k, v]) => [k, Array.isArray(v) ? [r(v[0]), v[1]] : r(v)]),
        );
    }
    if (typeof d.set === 'string' && !o.set) {
      o.set = r(d.set);
      if (d.setOptions) o.setOptions = d.setOptions;
    }
  }
  const f = list.flatMap(([dir, d, more]) =>
    [...[].concat(d?.fetch || []), ...(more || [])]
      .filter((s) => typeof s === 'string')
      .map((s) => dir + '/' + s.replace(/^\.\//, '')),
  );
  if (f.length) o.fetch = [...new Set(f)];
  return o;
}

async function textureLoader(ctx, mods) {
  return ctx.textures?.at ? ctx.textures : null;
}

function hostGround(ctx, n) {
  const T = ctx.terrain,
    L = ctx.layout,
    base = L.baseLayout || L;
  const src = {
    heightAt: (x, z) => T.height(x, z),
    baseHeight: (x, z) => (T.baseHeight ? T.baseHeight(x, z) : base.height(x, z)),
  };
  if (T.heights && T.width && T.width === T.rows && Math.abs(T.sizeX - T.sizeZ) < 1e-3) {
    const c = T.sizeX / T.width;
    src.grid = { n: T.width, x0: T.bounds.minX + c / 2, z0: T.bounds.minZ + c / 2, cell: c, data: T.heights };
    if (T.details && T.details.length) {
      const g = src.grid,
        D = Float32Array.from(g.data),
        m = g.n;
      for (const { bounds: B } of T.details) {
        const i0 = Math.max(0, Math.ceil((B.minX - g.x0) / c)),
          i1 = Math.min(m - 1, Math.floor((B.maxX - g.x0) / c));
        const j0 = Math.max(0, Math.ceil((B.minZ - g.z0) / c)),
          j1 = Math.min(m - 1, Math.floor((B.maxZ - g.z0) / c));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const h = T.height(g.x0 + i * c, g.z0 + j * c);
            if (Number.isFinite(h)) D[j * m + i] = h;
          }
      }
      g.data = D;
    }
  } else src.fine = 2048;
  if (T.coverPublished) {
    const sum = new Float64Array(8),
      c = {},
      b = L.bounds;
    let over = 0,
      onPath = 0;
    for (let i = 0; i < 4000; i++) {
      const x = b.minX + ((i * 0.618034) % 1) * (b.maxX - b.minX),
        z = b.minZ + ((i * 0.754878) % 1) * (b.maxZ - b.minZ);
      T.cover(x, z, c);
      for (let k = 0; k < 7; k++) sum[k] += c[COVER_KEYS[k]] || 0;
      if (c.path > 0.2) {
        onPath++;
        if (c.rock + c.grass + c.shrub + c.path > 1.2) over++;
      }
    }
    const miss = COVER_KEYS.slice(0, 7).filter((k, i) => sum[i] === 0),
      tmp = {};
    src.coverAt = (x, z, out) => {
      T.cover(x, z, out);
      if (miss.length) {
        base.cover(x, z, tmp);
        for (const k of miss) out[k] = tmp[k];
      }
      return out;
    };
    src.fixPaths = onPath > 0 && over > onPath * 0.4;
    const b0 = L.bounds,
      size = Math.max(b0.maxX - b0.minX, b0.maxZ - b0.minZ);
    const aligned =
      Math.abs(T.sizeX - size) < 1e-3 &&
      Math.abs(T.sizeZ - size) < 1e-3 &&
      Math.abs(T.bounds.minX - b0.minX) < 1e-3 &&
      Math.abs(T.bounds.minZ - b0.minZ) < 1e-3;
    if (
      aligned &&
      !miss.length &&
      !src.fixPaths &&
      T.coverData &&
      T.coverWidth === T.coverHeight &&
      T.coverWidth >= n &&
      T.coverWidth % n === 0
    ) {
      const m = T.coverWidth,
        C = T.coverData,
        N4 = m * m * 4,
        f = new Uint8Array(m * m * 8);
      for (let k = 0; k < m * m; k++) {
        const a = k * 4,
          o = k * 8;
        f[o] = C[a];
        f[o + 1] = C[a + 1];
        f[o + 2] = C[a + 2];
        f[o + 3] = C[a + 3];
        f[o + 4] = C[N4 + a];
        f[o + 5] = C[N4 + a + 1];
        f[o + 6] = C[N4 + a + 2];
      }
      src.fineCover = { n: m, data: f };
    }
  }
  src.shots = ctx.shots;
  const cr = ctx.get?.('trees.crowns') || ctx.get?.('trees')?.crowns;
  src.crowns = Array.isArray(cr) ? cr : [];
  if (ctx.calm) src.timed = ctx.calm.resume;
  const G = buildGround(L, n, src);
  G.terrain = T;
  return G;
}

function overrides(ctx) {
  const o = { ...(ctx.savedParams || {}), ...(ctx.options?.params || {}) },
    out = {},
    pre = (ctx.paramPrefix || 'grass') + '.';
  for (const [k, v] of Object.entries(o)) {
    if (k.startsWith(pre)) out[k.slice(pre.length)] = v;
    else if (!k.includes('.')) out[k] ??= v;
  }
  if (out.fast !== undefined && !+out.fast)
    Object.assign(out, { vout: 0, edgeorder: 11, viscull: -1, scrub_split: 0, fibsort: -1, scrub_prelit: 0 });
  return out;
}

const isKnob = (v) =>
  typeof v === 'number' || typeof v === 'boolean' || (Array.isArray(v) && v.every((x) => typeof x === 'number'));

export async function mountGrass(ctx, mods) {
  const over = overrides(ctx);
  const t0 = performance.now();
  let calmed = null;
  if (ctx.calm) {
    try {
      await ctx.calm.pause();
      calmed = hostGround(ctx, +(over.gn || 1024));
    } finally {
      ctx.calm.resume();
    }
  }
  const early = new Map();
  if (ctx.load)
    for (const m of mods)
      for (const f of m.files || []) {
        const k = (m.dir || m.name) + '/' + f,
          p = ctx.load(k);
        p.catch(() => {});
        early.set(k, p);
      }
  const loadEarly = (k) => {
    const p = early.get(k);
    if (!p) return ctx.load(k);
    early.delete(k);
    return p;
  };
  const TEX = ctx.url ? await textureLoader(ctx, mods) : null;
  if (TEX)
    for (const m of mods) {
      const d =
        m.mod.preload &&
        typeof m.mod.preload === 'object' &&
        !Array.isArray(m.mod.preload) &&
        typeof m.mod.preload.then !== 'function'
          ? m.mod.preload
          : {};
      try {
        const A = TEX.at(ctx.url((m.dir || m.name) + '/index.js')),
          q = (x) => x?.catch?.(() => {});
        if (d.textures) q(A.loadAll(d.textures));
        if (d.set) q(A.loadSet(d.set, d.setOptions));
        if (A.prefetch) for (const f of [...[].concat(d.fetch || []), ...(m.packs || [])]) q(A.prefetch(f));
      } catch {}
    }
  const G = calmed || hostGround(ctx, +(over.gn || 1024));
  const flooded = clearFlooded(G);
  let yielded = 0,
    fitted = null;
  const served = new Map();
  const sm = mods.find((m) => m.plan);
  if (sm && (!ctx.layers || (ctx.layers.scrub ?? ctx.layers.shrubs))) {
    try {
      const dir = (sm.dir || sm.name) + '/' + sm.plan.replace(/^\.\//, '');
      const [j, b] = await Promise.all([ctx.loadJSON(dir + 'plan.json'), ctx.load(dir + 'plan.bin')]);
      fitted = fitPlan(G, j, new Uint8Array(b));
      served.set(dir + 'plan.bin', b);
      served.set(dir + 'plan.json', j);
      if (+(over[(sm.prefix || '') + 'cover'] ?? 1)) yielded = yieldToPlan(G, j, new Uint8Array(b));
    } catch (e) {
      ctx.warn?.('planting plan: ' + e.message);
    }
  }
  stageGround(G);
  const L = groundLayout(ctx.layout, G);
  const groundMs = Math.round(performance.now() - t0);
  const shared = ctx.wgsl.shared,
    shim = commonShim(shared),
    common = isolate(shared, shim),
    vertOut = vertOutShim(ctx);
  let cur = null,
    curSrc = null;
  const fr = (f) => {
    if (curSrc !== f) {
      curSrc = f;
      cur = {
        ...f,
        camFwd: f.cam?.fwd || f.camFwd,
        viewProj: f.viewProjStable || f.viewProj,
        cut: !!(f.reset || f.cut),
        lodEye: f.lodEye || f.main?.lodEye || f.camPos,
        shot: f.shot || null,
        shotIndex: f.shotIndex ?? -1,
        lodScale: f.main?.biased?.['grass']?.lodScale ?? f.lodScale,
      };
    }
    return cur;
  };
  const insts = [],
    knobs = {};
  const norm = (d) => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / l, d[1] / l, d[2] / l];
  };
  let sunDir = norm(ctx.sun.dir);
  let sunPrev = null,
    canopyOwner = null;
  const hostShare = !!ctx.suns && !+over.share;
  const sunNow = () => ({
    ...ctx.sun,
    dir: sunDir.slice(),
    E: ctx.sun.color,
    ...(sunPrev != null && { previous: sunPrev }),
  });
  const moveSun = (o) => {
    const n = sunNow(),
      d = o.dir;
    d[0] = n.dir[0];
    d[1] = n.dir[1];
    d[2] = n.dir[2];
    Object.assign(o, n, { dir: d });
    return o;
  };
  const suns = ctx.suns || [{ name: 'default', dir: sunDir.slice(), views: Object.keys(L.views || {}) }];
  const setLayoutSun = () => {
    const s = { ...(ctx.layout.sun || {}), dir: sunDir.slice() };
    L.sun = s;
    if (L.default) L.default.sun = s;
    if (L.layout) L.layout.sun = s;
  };
  setLayoutSun();
  const taken = new Set(),
    team = {};
  const swardAt = (x, z) => {
    for (const I of insts)
      if (I.api?.swardAt) {
        const s = I.api.swardAt(x, z);
        if (s) return s;
      }
    const c = G.coverAt(x, z);
    return { h: Math.min(G.capAt(x, z), 0.18 * c.grass), dry: c.dry, cover: c.grass, guess: true };
  };
  async function build(I) {
    const { m, prefix, layers } = I;
    const fixed = m.params || {};
    const pick = (k) =>
      k in I.live ? I.live[k] : prefix + k in over ? over[prefix + k] : k in fixed ? fixed[k] : undefined;
    const out = shim + outShim(ctx.params[prefix + 'brightness'] !== undefined ? prefix : '', hostShare) + vertOut;
    const ready = [],
      draws = [],
      passes = [];
    let casts = false,
      reflects = false;
    const cls =
      (layers.ground || layers.herbs) && !layers.shrubs
        ? 'turf'
        : (layers.shrubs || layers.scrub) && !layers.ground
          ? 'shrub'
          : undefined;
    const mctx = Object.create(ctx);
    mctx.sun = { ...ctx.sun, dir: sunDir.slice() };
    mctx.addPass = (o) => {
      const h = ctx.addPass(o);
      passes.push(h);
      return h;
    };
    mctx.addDraw = (o) => {
      const h = ctx.addDraw(o);
      draws.push(h);
      ready.push(h.ready);
      return h;
    };
    mctx.addMesh = (o) => {
      const h = ctx.addMesh(o);
      draws.push(h);
      return h;
    };
    const hooks = [];
    mctx.onSun = (fn) => {
      hooks.push(fn);
    };
    const dir = (m.dir || m.name) + '/',
      rel = (f) => dir + String(f).replace(/^\.\//, '');
    for (const k of ['url', 'loadText', 'loadJSON', 'loadTexture'])
      if (ctx[k]) mctx[k] = (f, ...a) => ctx[k](rel(f), ...a);
    if (ctx.load) mctx.load = (f) => loadEarly(rel(f));
    if (served.size && m === sm) {
      const hit = (f) => served.get(rel(f).replace(/\/\.\//g, '/'));
      const text = (v) => (v instanceof ArrayBuffer ? new TextDecoder().decode(v) : JSON.stringify(v));
      mctx.load = (f) => {
        const v = hit(f);
        return v === undefined
          ? loadEarly(rel(f))
          : Promise.resolve(v instanceof ArrayBuffer ? v.slice(0) : new TextEncoder().encode(JSON.stringify(v)).buffer);
      };
      mctx.loadText = (f) => {
        const v = hit(f);
        return v === undefined ? ctx.loadText(rel(f)) : Promise.resolve(text(v));
      };
      mctx.loadJSON = (f) => {
        const v = hit(f);
        return v === undefined ? ctx.loadJSON(rel(f)) : Promise.resolve(JSON.parse(text(v)));
      };
    }
    if (TEX) mctx.textures = TEX.at(ctx.url(dir + 'index.js'));
    const env = {
      device: ctx.device,
      layout: L,
      seed: ctx.seed || 1,
      layers,
      ground: G,
      sun: sunNow(),
      suns,
      skyE: ctx.sky.color,
      wind: ctx.wind,
      hasLit: true,
      hasVertOut: !!vertOut,
      hasCoverOut: has(vertOut, 'gOutAV'),
      makePipeline:
        ctx.pipeline &&
        ((o) => ctx.pipeline({ ...(cls !== undefined && { contactClass: cls }), ...o, shim: out, shadow: false })),
      shots: ctx.shots || [],
      commonWGSL: common,
      frameBGL: ctx.sharedLayout,
      get frameBG() {
        return ctx.sharedBindGroup();
      },
      ctx: mctx,
      param: (k, d) => {
        const v = pick(k);
        return v === undefined ? d : +v;
      },
      textures: mctx.textures || null,
      materials: ctx.materials || null,
      url: mctx.url,
      load: mctx.load,
      loadText: mctx.loadText,
      loadJSON: mctx.loadJSON,
      loadTexture: mctx.loadTexture,
      taken,
      swardAt,
      team,
      share: (k, v) => (team[k] = v),
      claims: I.claims,
      addDrawable(d) {
        const cover = /\bgOutA[LV]?\s*\(/.test(d.code);
        if (d.castShadow || d.shadowOnly) casts = true;
        const extra = {};
        for (const k of ['constants', 'depthWrite', 'depthCompare', 'depthBias', 'visible'])
          if (d[k] !== undefined) extra[k] = d[k];
        if (d.beforeView) extra.beforeView = (e, v, f) => d.beforeView(e, v, fr(f));
        const h = ctx.addDraw({
          ...extra,
          label: d.label,
          code: d.code,
          shim: out,
          layouts: d.layouts || [d.bindGroupLayout || null],
          bindGroups: d.bindGroups || [d.bindGroup || null],
          buffers: d.vertexBuffers || [],
          topology: d.topology,
          cull: d.cullMode,
          order: (d.order || 0) - 100,
          alpha: d.alpha || (cover ? 'coverage' : 'opaque'),
          cutoff: d.cutoff,
          shadow: d.castShadow ? 'static' : false,
          maxCascade: d.maxCascade ?? (layers.scrub ? 9 : layers.shrubs ? 2 : 1),
          reflect: !!d.reflect,
          shadowOnly: !!d.shadowOnly,
          ...(d.bake !== undefined && { bake: d.bake }),
          ...((d.contactClass ?? cls) !== undefined && { contactClass: d.contactClass ?? cls }),
          draw: (p, v, f) => d.draw(p, fr(f)),
          drawShadow: (p, v, f) =>
            (d.drawShadow || d.draw)(p, {
              ...fr(f),
              shadow: { center: v.center, radius: v.radius, cascade: v.index, fixed: !!v.fixed },
            }),
        });
        Object.defineProperty(h, 'hidden', {
          get: () => !h.enabled,
          set: (x) => {
            h.enabled = !x;
          },
        });
        ready.push(h.ready);
        draws.push(h);
        if (d.reflect) reflects = true;
        return h;
      },
    };
    const s = performance.now();
    const api = (await (m.mod.createGrass || m.mod.default)(env)) || {};
    I.ready = Promise.all(ready);
    I.ready.catch(() => {});
    if (!I.defer) await I.ready;
    Object.assign(I, {
      api,
      env,
      hooks,
      draws,
      passes,
      ms: Math.round(performance.now() - s),
      stage: api.prepareStage || (casts || reflects ? 'pre' : 'afterCull'),
    });
    if (api.canopy && (canopyOwner === I || !ctx.terrain.layers?.canopy)) {
      canopyOwner = I;
      ctx.terrain.setLayer?.('canopy', api.canopy);
    }
    if (api.occluders?.length && !I.built) ctx.addOccluders?.(api.occluders);
    if (api.setParams && api.params) {
      const defs = {},
        init = {};
      for (const [k, d] of Object.entries(api.params)) {
        const val = d && typeof d === 'object' && !Array.isArray(d) && 'value' in d ? d.value : d;
        if (!isKnob(val)) continue;
        const v = pick(k);
        if (v !== undefined) init[k] = typeof val === 'number' ? +v : v;
        if (I.built || (m.knobs ? !m.knobs.includes(k) : /^(no|debug)/.test(k))) continue;
        const key = prefix + k in ctx.params ? prefix + 'm_' + k : prefix + k;
        defs[key] = v === undefined ? d : d === val ? init[k] : { ...d, value: init[k] };
        knobs[key] = (x) => {
          I.live[k] = x;
          I.api.setParams({ [k]: x });
        };
      }
      if (!I.built) ctx.defineParams(defs);
      if (Object.keys(init).length) api.setParams(init);
    }
    I.built = true;
  }
  const todo = [];
  for (const [idx, m] of mods.entries()) {
    const prefix = m.prefix ?? (idx ? 'shrub_' : '');
    let layers =
      typeof m.layers === 'string'
        ? {
            ground: m.layers.includes('ground'),
            shrubs: m.layers.includes('shrubs'),
            herbs: m.layers.includes('herbs'),
            scrub: m.layers.includes('scrub'),
          }
        : { ...(m.layers || m.mod.layers || { ground: true, shrubs: true }) };
    const own = !layers.ground && !!layers.herbs;
    const scrub = !layers.ground && !!layers.scrub;
    if (ctx.layers)
      layers = {
        ground: !!(layers.ground && ctx.layers.ground),
        shrubs: !!(layers.shrubs && ctx.layers.shrubs),
        herbs: !!(layers.herbs && (ctx.layers.herbs ?? ctx.layers.ground)),
        scrub: !!(layers.scrub && (ctx.layers.scrub ?? ctx.layers.shrubs)),
      };
    if (!layers.ground && !layers.shrubs && !layers.herbs && !layers.scrub) continue;
    let claims = m.claims ?? m.mod.claims;
    if (typeof claims === 'function') claims = claims(G.heroes || [], L);
    todo.push({
      name: m.name,
      m,
      prefix,
      layers,
      live: {},
      own,
      scrub,
      defer: !+over.serial,
      claims: claims ? new Set(claims) : null,
    });
  }
  const herbsApart = todo.some((I) => I.own);
  const scrubApart = todo.some((I) => I.scrub);
  for (const I of todo) {
    if (!I.own) I.layers.herbs = !!I.layers.ground && !herbsApart;
    I.layers.scrub = !!I.scrub;
    I.layers.scrubApart = scrubApart && !I.scrub;
    if (I.claims && I.layers.shrubs) for (const id of I.claims) taken.add(id);
  }
  if (scrubApart) taken.add('scrub');
  const rank = (I) => (I.layers.ground ? 0 : I.scrub ? 2 : 1);
  for (const I of [...todo].sort((a, b) => rank(a) - rank(b))) {
    await build(I);
    insts.push(I);
    I.defer = false;
  }
  await Promise.all(insts.map((I) => I.ready));
  for (const stage of ['pre', 'afterCull']) {
    if (insts.some((i) => i.api.prepare))
      ctx.addPass({
        stage,
        label: 'prepare',
        run: (enc, f) => {
          const F = fr(f);
          for (const i of insts) if (i.stage === stage) i.api.prepare?.(enc, F);
        },
      });
  }
  const dirOf = (s) => {
    const d = s && (s.dir || s.direction || s);
    return d && d.length >= 3 && Number.isFinite(+d[0]) && Number.isFinite(+d[1]) && Number.isFinite(+d[2])
      ? norm([+d[0], +d[1], +d[2]])
      : null;
  };
  const moved = (d) => d && d[0] * sunDir[0] + d[1] * sunDir[1] + d[2] * sunDir[2] < 0.99996;
  let pending = null,
    sunMs = 0;
  function setSun(s) {
    const d = dirOf(s);
    if (pending) return pending.then(() => setSun(s));
    if (!moved(d)) return;
    sunDir = d;
    sunPrev = s?.previous ?? null;
    setLayoutSun();
    const t1 = performance.now();
    pending = (async () => {
      for (const I of insts) {
        const live = I.api.liveSun || I.m.mod.liveSun;
        if (I.api.setSun || I.hooks.length || live) {
          const S = moveSun(I.env.sun);
          moveSun(I.env.ctx.sun);
          I.env.skyE = ctx.sky.color;
          const arg = () => Object.assign(d.slice(), S, { dir: d.slice() });
          if (I.api.setSun) await I.api.setSun(arg(), S);
          for (const h of I.hooks) await h(arg(), S);
          if (I.api.canopy && canopyOwner === I) ctx.terrain.setLayer?.('canopy', I.api.canopy);
          continue;
        }
        for (const h of I.draws) h.remove?.();
        for (const h of I.passes) h.enabled = false;
        I.api.dispose?.();
        I.api = {};
        await build(I);
      }
      ctx.invalidateShadows?.();
      sunMs = Math.round(performance.now() - t1);
    })().finally(() => {
      pending = null;
    });
    return pending;
  }
  const hostSun = (c) => dirOf(c?.sunDir || c?.sun) || dirOf(ctx.sun);
  let seen = hostSun(null);
  let tested = false;
  return {
    ground: G,
    ...(+over.dev && {
      dev: () => insts.find((i) => i.api.dev)?.api.dev,
      async rebuild(mod) {
        const I = insts.find((i) => i.api.dev);
        for (const h of I.draws) h.remove?.();
        for (const h of I.passes) h.enabled = false;
        I.api.dispose?.();
        I.m = { ...I.m, mod };
        await build(I);
      },
    }),
    setSun,
    onSun: setSun,
    sunChanged: setSun,
    prepare(cam) {
      if (+over.resun) {
        if (!tested) {
          tested = true;
          return setSun([0.5, 0.7, 0.5]);
        }
        return pending || undefined;
      }
      const d = hostSun(cam);
      if (d && seen && d[0] * seen[0] + d[1] * seen[1] + d[2] * seen[2] < 0.99996) {
        seen = d;
        return setSun(d);
      }
      return pending || undefined;
    },
    update(f) {
      const F = fr(f);
      for (const i of insts) i.api.update?.(f.t, F);
    },
    onParam(k, v) {
      knobs[k]?.(v);
    },
    stats() {
      const o = {
        groundMs,
        crowns: G.crowns.length,
        yielded,
        ...(G.flooded && { flooded }),
        ...(fitted && { fitted }),
        refinedCover: G.refined,
        coverRes: G.fineCover.n,
        sun: sunDir.map((v) => +v.toFixed(3)),
        sunMs,
      };
      for (const i of insts) o[i.name] = { initMs: i.ms, ...(i.api.stats?.() || {}) };
      return o;
    },
    dispose() {
      for (const i of insts) i.api.dispose?.();
    },
  };
}
