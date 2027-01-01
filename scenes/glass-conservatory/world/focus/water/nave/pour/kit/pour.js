import { loadLiquid } from './src/player.js';
import { createWater, DEFAULTS, PRESETS, sampleSolid } from './src/index.js';
import { makeGpu, MIP2, norm } from './src/gpu.js';
import { bakeEnv } from './src/env.js';
import { makeSave } from './src/save.js';
import { placement, mat4, mul4, viewProj, decompose, localCamera, depthTerms, poolTerms, track } from './src/host.js';

const fail = (m) => {
  throw new Error('pour: ' + m);
};

export const REQUIREMENTS = Object.freeze({
  requiredFeatures: [],
  optionalFeatures: ['timestamp-query'],
  requiredLimits: Object.freeze({
    maxSampledTexturesPerShaderStage: 16,
    maxStorageBuffersPerShaderStage: 6,
    maxStorageTexturesPerShaderStage: 3,
    maxStorageBufferBindingSize: 128 * 1024 * 1024,
    maxBufferSize: 256 * 1024 * 1024,
    maxColorAttachmentBytesPerSample: 24,
  }),
});

export const QUALITY = ['high', 'medium', 'low'];
export const PACKS = {
  full: new URL('./data/full/manifest.json', import.meta.url).href,
  small: new URL('./data/small/manifest.json', import.meta.url).href,
};

export const CONTROLS = {
  froth: ['fillW', 'share of white froth in the falling column (0..1)'],
  clear: ['clearL', 'how far clear water reaches below the lip'],
  bulges: ['lumpS', 'size of the bulges travelling down the column'],
  width: ['bulk', 'outward spread of the column'],
  crest: ['crest', 'heave of the water over the lip'],
  detail: ['tsc', 'fineness of the froth pattern'],
  brightness: ['white', 'brightness of froth and foam'],
  wet: ['wetW', 'wet highlights on the column'],
  fringe: ['grainMix', 'fine spray shed at the edges'],
  boil: ['puff', 'height of the boil around the landing'],
  heave: ['heave', 'surging of the boil'],
  churnWidth: ['churnW', 'radius of the boil (keep below 1.4)'],
  spray: ['splash', 'strength of the spray thrown up at the landing'],
  sprayOpacity: ['splashA', 'opacity of that spray'],
  foam: ['foam', 'amount of foam on the pool'],
  halo: ['halo', 'pale bubble haze around the landing'],
  ripples: ['ripple', 'strength of the ripples'],
  murk: ['murk', 'how quickly the pool hides its bed'],
  reflection: ['poolRefl', 'strength of reflections on the pool'],
  inletShade: ['mouth', 'darkening where the water leaves the inlet'],
};
export const CONTROL_DEFAULTS = Object.fromEntries(Object.entries(CONTROLS).map(([k, [o]]) => [k, DEFAULTS[o]]));

function missing(limits) {
  return Object.entries(REQUIREMENTS.requiredLimits)
    .filter(([k, v]) => !(limits[k] >= v))
    .map(([k, v]) => `${k} >= ${v} (has ${limits[k]})`);
}

function resolve(url, pack) {
  if (url == null) return PACKS[pack] || fail(`unknown pack "${pack}" (use 'full' or 'small')`);
  if (PACKS[url]) return PACKS[url];
  let s = String(url);
  if (!/\.json($|\?)/.test(s) && !s.endsWith('/')) s += '/';
  return new URL(s, import.meta.url).href;
}
const isTex = (t) => typeof GPUTexture !== 'undefined' && t instanceof GPUTexture;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export async function createPour(device, opts = {}) {
  const t0 = performance.now();
  if (!device || !device.limits || !device.createBuffer) fail('createPour(device, options) needs a GPUDevice');
  const miss = missing(device.limits);
  if (miss.length)
    fail(
      'the GPUDevice lacks ' +
        miss.join(', ') +
        '. Create it with adapter.requestDevice(pourDeviceDescriptor(adapter)) or add REQUIREMENTS.requiredLimits.',
    );
  let width = Math.round(opts.width),
    height = Math.round(opts.height);
  if (!(width > 0 && height > 0)) fail('width and height (pixels of the scene and target) are required');
  const quality = opts.quality || 'high';
  if (!QUALITY.includes(quality)) fail(`unknown quality "${quality}" (use ${QUALITY.join(', ')})`);
  const depthType = opts.depthType || 'depth';
  if (!['depth', 'float', 'linear', 'msaa'].includes(depthType))
    fail(`unknown depthType "${depthType}" (use 'depth', 'float', 'linear' or 'msaa')`);
  let X = placement(opts.transform);
  const E = opts.env || {};
  const sun0 = E.sunColor || [3.2, 2.95, 2.55],
    sky0 = E.skyColor || [0.5, 0.56, 0.66];
  const gain =
    E.exposure === 'auto'
      ? Math.max(1e-6, (lum(sun0) * 0.65 + lum(sky0)) / (lum([3.2, 2.95, 2.55]) * 0.65 + lum([0.5, 0.56, 0.66])))
      : E.exposure || 1;
  const sc = (c) => (c && gain !== 1 ? c.map((v) => v / gain) : c);
  const sunColor = sc(sun0),
    skyColor = sc(sky0);
  let sunW = norm(Array.from(E.sunDir || [0.75, 0.85, -0.55]));
  const sunL = X.dirIn(sunW);
  if (Math.abs(sunL[2]) > 0.999) sunL[1] += 0.05;
  const views = new WeakMap();
  const view = (t, cube) => {
    if (!isTex(t)) return t;
    let v = views.get(t);
    if (!v) views.set(t, (v = t.createView(cube ? { dimension: 'cube' } : {})));
    return v;
  };
  const T = track(device),
    dev = T.dev;
  try {
    const O = { ...PRESETS[quality] };
    const mirror0 = E.mirror || E.mirrorView || null;
    if (!mirror0) O.ssr = E.screenReflections ?? (quality === 'low' ? 0 : 1);
    const apply = (dst, c) => {
      for (const k in c || {}) {
        const key = CONTROLS[k] ? CONTROLS[k][0] : k;
        if (!(key in DEFAULTS)) fail(`unknown control "${k}"`);
        dst[key] = +c[k];
      }
    };
    apply(O, opts.controls);
    apply(O, opts.options);
    const SV = opts.save
      ? makeSave(opts.save, {
          opts,
          quality,
          depthType,
          url: resolve(opts.url, opts.pack || 'full'),
          ...(opts.saveCtx || {}),
        })
      : null;
    if (SV) {
      const D = { ...DEFAULTS, ...O };
      SV.O = D;
      SV.call('options', D);
      for (const k in D) if (k in O || D[k] !== DEFAULTS[k]) O[k] = D[k];
    }
    const g = makeGpu(dev);
    if (opts.known) {
      g.known = opts.known;
      g.knownRefused = opts.knownRefused;
    }
    if (opts.hook) {
      const mod = g.mod;
      g.mod = (code, label) => mod(opts.hook(code, label), label);
    }
    if (SV) {
      const mod = g.mod;
      g.mod = (code, label) => mod(SV.code(code, label), label);
      g.save = SV;
      SV.g = g;
      SV.dev = dev;
    }
    const cube = E.cube || E.envView || null;
    const [liquid, baked] = await Promise.all([
      loadLiquid(dev, resolve(opts.url, opts.pack || 'full'), {
        seamless: true,
        keep: O.keep,
        keepOfSource: true,
        volEvery: O.volEvery,
        halfVel: !!O.halfVel,
        lendSeam: true,
      }),
      cube ? null : bakeEnv(g, { sunDir: sunW, sunColor, skyColor, ground: sc(E.groundColor), canopy: E.canopy ?? 1 }),
    ]);
    const t1 = performance.now();
    if (!liquid.liquidMax) fail('this data pack holds no liquid particles');
    const m = liquid.manifest,
      meta = m.pour || {},
      cfg = (m.scene && m.scene.cfg) || {};
    const rel = lum(skyColor) / lum([0.5, 0.56, 0.66]);
    const tint = (c) => (E.skyColor && Math.abs(rel - 1) > 1e-6 ? c.map((v) => v * rel) : c);
    const cubeSize = E.cubeSize || (isTex(cube) ? cube.width : baked ? baked.size : 512);
    const env = {
      sunDir: sunL,
      sunColor,
      skyColor,
      envView: cube ? view(cube, true) : baked.view,
      mirrorView: mirror0 ? view(mirror0) : null,
      floorY: E.poolDepth !== undefined ? -E.poolDepth / X.s : (meta.floor ?? cfg.floor),
      poolColor: sc(E.poolColor) || meta.poolColor || [0.05, 0.058, 0.036],
      gain,
      backdrop: tint([0.06, 0.06, 0.055]),
      ground: tint([0.075, 0.068, 0.058]),
    };
    const water = await createWater(dev, {
      liquid,
      width,
      height,
      env,
      options: O,
      format: opts.format || 'rgba16float',
      depthType,
      gpu: g,
    });
    await device.queue.onSubmittedWorkDone();
    const t2 = performance.now();
    const solid = liquid.solidData
      ? {
          data: liquid.solidData,
          origin: liquid.solidGrid.origin,
          dx: liquid.solidGrid.dx,
          dims: liquid.solidGrid.dims,
        }
      : null;
    const period = liquid.seamless ? liquid.seamless.period : liquid.duration;
    let speed = opts.speed ?? 1,
      rate = 1 / Math.sqrt(X.s),
      poolOpt = opts.pool,
      P;
    const u = new Float32Array(24);
    let mips = null,
      mp = null;
    if (opts.sceneMips)
      mp = await Promise.all([
        g.compute(
          'copy',
          '@group(0) @binding(0) var s: texture_2d<f32>; @group(0) @binding(1) var d: texture_storage_2d<rgba16float, write>;\n@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { if (any(g.xy >= textureDimensions(d))) { return; } textureStore(d, g.xy, textureLoad(s, g.xy, 0)); }',
          'tW',
        ),
        g.compute('mip', MIP2('rgba16float'), 'tW'),
      ]);
    const makeMips = () => {
      if (mips) mips.tex.destroy();
      if (!mp) return;
      const n = Math.min(7, Math.floor(Math.log2(Math.min(width, height))) + 1);
      const tex = dev.createTexture({
        size: [width, height],
        format: 'rgba16float',
        mipLevelCount: n,
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
      const lv = (l) => tex.createView({ baseMipLevel: l, mipLevelCount: 1 }),
        steps = [];
      for (let l = 1; l < n; l++)
        steps.push([mp[1].bind([lv(l - 1), lv(l)]), Math.max(1, width >> l) / 8, Math.max(1, height >> l) / 8]);
      mips = {
        tex,
        copy: mp[0],
        chain: (p) => {
          for (const [b, x, y] of steps) g.dispatch(p, mp[1], b, x, y);
        },
        view: tex.createView(),
        l0: lv(0),
        src: null,
      };
    };
    makeMips();
    const api = {
      quality,
      manifest: m,
      savings: SV ? SV.state : {},
      get transform() {
        return { position: [...X.pos], rotation: X.rot, scale: X.s };
      },
      get rate() {
        return rate * speed;
      },
      set speed(v) {
        speed = v;
      },
      get speed() {
        return speed;
      },
      get duration() {
        return period / (rate * speed);
      },
      get gpuBytes() {
        return T.bytes;
      },
      loadMs: { data: Math.round(t1 - t0), setup: Math.round(t2 - t1), total: Math.round(t2 - t0) },
      options: water.options,
      ripples: { texture: water.textures.ripple, origin: water.poolRect.origin, size: water.poolRect.size },
      toWorld: (p) => X.toWorld(p),
      toLocal: (p) => X.toLocal(p),
      collider: (p) => (solid ? sampleSolid(solid, ...X.toLocal(p)) * X.s : Infinity),
      set(c) {
        apply(water.options, c);
        return api;
      },
      setPool(p) {
        P = poolTerms(p, X, water.churn, 0.5 * water.options.churnW);
        poolOpt = p;
        return api;
      },
      setTransform(t) {
        X = placement(t);
        rate = 1 / Math.sqrt(X.s);
        place();
        return api;
      },
      update(encoder, t) {
        water.update(encoder, (m.t0 || 0) + Math.max(0, t) * rate * speed);
      },
      render(encoder, a) {
        let scene = view(a.scene || a.sceneView);
        const depth = view(a.depth || a.depthView),
          target = view(a.target || a.targetView);
        if (!scene || !depth || !target) fail('render() needs scene, depth and target');
        if (scene === target) fail('target must be a different texture from scene');
        const D = decompose(viewProj(a.camera, width / height), (a.camera && a.camera.clipDepth) === 'gl');
        const cam = localCamera(D, X);
        const dc = a.depthRange || opts.depthRange;
        if (depthType === 'linear') u.set([1 / X.s, 0, 1, 1], 0);
        else {
          const [A, B] = dc ? depthTerms(dc) : [D.A, D.B];
          if (!(Math.abs(B) > 1e-12))
            fail('cannot read depth from this projection; pass depthRange: {near, far, reversed}');
          u.set([Math.abs(B) / X.s, A, B > 0 ? 1 : -1, 0], 0);
        }
        u.set([X.c, X.n, Math.log2(cubeSize / 512), 1], 4);
        u.set(P.u, 8);
        u[18] = Math.abs(D.ox) > 1e-6 ? -D.ox : 0;
        u[19] = Math.abs(D.oy) > 1e-6 ? D.oy : 0;
        let cull = null;
        if (P.extent) {
          const b = water.box,
            e = P.extent;
          cull = [Math.min(b[0], e[0]), b[1], Math.min(b[2], e[1]), Math.max(b[3], e[2]), b[4], Math.max(b[5], e[3])];
        }
        if (mips) {
          if (mips.src !== scene) {
            mips.src = scene;
            mips.bind = mips.copy.bind([scene, mips.l0]);
          }
          const p = encoder.beginComputePass();
          g.dispatch(p, mips.copy, mips.bind, width / 8, height / 8);
          mips.chain(p);
          p.end();
          scene = mips.view;
        }
        const mv = a.mirrorViewProj || a.mirrorVP;
        const mirrorVP = mv
          ? new Float32Array(mul4(mat4(mv, 'mirrorViewProj', a.camera && a.camera.rowMajor), X.model))
          : undefined;
        water.render(encoder, {
          camera: cam,
          sceneView: scene,
          depthView: depth,
          targetView: target,
          mirrorVP,
          mirrorView: a.mirror ? view(a.mirror) : undefined,
          host: { u, cull, extra: a.extra },
        });
      },
      resize(w, h) {
        w = Math.max(1, Math.round(w));
        h = Math.max(1, Math.round(h));
        if (w === width && h === height) return;
        width = w;
        height = h;
        water.resize(w, h);
        makeMips();
      },
      dispose() {
        if (api.disposed) return;
        api.disposed = true;
        water.dispose();
        liquid.destroy();
        T.free();
      },
      internal: water,
    };
    function place() {
      const b = water.box,
        lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 8; i++) {
        const p = X.toWorld([b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]]);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k]);
          hi[k] = Math.max(hi[k], p[k]);
        }
      }
      api.bounds = { min: lo, max: hi };
      api.lip = X.toWorld(water.lip);
      api.landing = X.toWorld(water.churn);
      api.direction = X.dirOut([1, 0, 0]);
      api.poolY = X.pos[1];
      api.matrix = new Float32Array(X.model);
      P = poolTerms(poolOpt, X, water.churn, 0.5 * water.options.churnW);
    }
    place();
    return api;
  } catch (e) {
    T.free();
    throw e;
  }
}
