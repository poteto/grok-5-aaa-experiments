import { createBeams, createBeamVolume, beamGrid, withBeams, BEAM_DEFAULTS, beamLook } from '../water/beams.js';
import { withBodyCeiling, tagBody, isShared, withSharedWater } from '../water/bodyceiling.js';
import { tagFish, withFishWater } from '../water/fishwater.js';
import { follow } from '../water/shared-medium.js';
import { createCastShadow, castSlices, castKernels, CAST_DEFAULTS, CAST_WGSL } from '../water/castshadow.js';
import { GI_LAYOUT, GI_API_WGSL, GI_RANGE } from './api.js';
import { LIVE_LAYOUT, LIVE_WGSL, createLive } from './live.js';
import { adaptReef } from './reef.js';
import { adaptOther } from './adapt.js';
import { loadCache } from './cache.js';
import { GI_LOOK, GI_PLAN, GI_TONE } from './look.js';

export { beamGrid, withBeams };

export const FIELD_LAYOUT = () => {
  const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  return [
    { binding: 12, visibility: V, buffer: { type: 'uniform' } },
    { binding: 14, visibility: V, texture: { sampleType: 'float', viewDimension: '3d' } },
    ...GI_LAYOUT(),
    ...LIVE_LAYOUT(),
  ];
};

const SLOTS = ['ga', 'gb', 'gc', 'gd', 'ge', 'gw'];
const U = Object.fromEntries(SLOTS.map((s, i) => [s, 16 + i * 4]));
const USIZE = 64 + SLOTS.length * 16;
const DECL = `struct LightU { castM: mat4x4f, ${SLOTS.map((s) => `${s}: vec4f`).join(', ')}};\n@group(1) @binding(12) var<uniform> LU: LightU;\n@group(1) @binding(14) var luCast: texture_3d<f32>;\n`;

const FIELD_WGSL =
  DECL +
  CAST_WGSL +
  LIVE_WGSL +
  GI_API_WGSL +
  `
fn sunIrradiance(worldPos: vec3f) -> vec3f { return wSunBase(worldPos) * (LU.gb.y * (1.0 - castShade(worldPos).x)) * giLiveSun(worldPos); }
fn ambientIrradiance(worldPos: vec3f, N: vec3f) -> vec3f { return giLight(worldPos, N, N); }
fn fillLegacy(p: vec3f) -> f32 { return 0.0; }
fn fillIrradiance(p: vec3f, N: vec3f, Ng: vec3f, legacy: vec3f, sun: vec3f) -> vec3f { return vec3f(0.0); }
`;

export const wrapLighting = (src) =>
  src.replace('fn sunIrradiance(', 'fn wSunBase(').replace('fn ambientIrradiance(', 'fn wAmbUnused(') + FIELD_WGSL;
export const adaptFill = (src) => adaptReef('', src);

function installHooks(engine, state) {
  const base = engine.sharedWGSL,
    make = engine.createPipeline;
  const body = (s) =>
    withBodyCeiling(s.replace(/return wSunBase\(worldPos\) \* [^;]*;/, 'return wSunBase(worldPos) * LU.gb.y;'));
  const shared = (s) =>
    withSharedWater(s.replace(/return wSunBase\(worldPos\) \* [^;]*;/, 'return wSunBase(worldPos) * LU.gb.y;'));
  let mode = null;
  engine.sharedWGSL = function () {
    const s = base.call(this);
    return mode ? mode(s) : s;
  };
  engine.createPipeline = function (desc) {
    const label = String(desc?.label || '');
    if (desc && typeof desc.wgsl === 'string' && !desc.perVertex) {
      let w = adaptReef(label, desc.wgsl);
      if (w === desc.wgsl) w = adaptOther(label, desc.wgsl, desc);
      if (w !== desc.wgsl) {
        desc = { ...desc, wgsl: w };
        state.adapted.add(label);
      }
    } else if (desc && desc.perVertex && typeof desc.wgsl === 'string' && /var<private> (ftA|rdK)/.test(desc.wgsl)) {
      const w = adaptReef(label, desc.wgsl);
      if (w !== desc.wgsl) {
        desc = { ...desc, wgsl: w };
        state.adapted.add(label);
      }
    }
    if (/manta/i.test(label)) {
      mode = body;
      if (isShared(desc.wgsl)) {
        mode = shared;
        state.sharedBody = true;
      }
      if (!desc.transparent && !desc.blend && typeof desc.wgsl === 'string') {
        const wgsl = tagBody(desc.wgsl);
        if (wgsl !== desc.wgsl) {
          desc = { ...desc, wgsl };
          state.tagged = true;
        }
      }
    } else if (desc && /^fish\./.test(label) && typeof desc.wgsl === 'string') {
      if (desc.transparent) mode = withFishWater;
      else desc = { ...desc, wgsl: tagFish(desc.wgsl) };
    }
    try {
      return make.call(this, desc);
    } finally {
      mode = null;
    }
  };
  return () => {
    engine.sharedWGSL = base;
    engine.createPipeline = make;
  };
}

export async function createFieldLighting(ctx, { S, water, waterUB, shafts, repeat, clamp, medium, shaftGain }) {
  const { engine, device: d } = ctx;
  const o = (S.gi = { ...GI_LOOK, ...(ctx.options?.gi || {}), ...(S.gi || {}) });
  const k = (S.cast = { ...CAST_DEFAULTS, ...(S.cast || {}) });
  S.field = { on: true, sun: o.sun };
  if (S.vista) {
    const V = S.vista;
    V.by = { ...V.by };
    for (const k in GI_TONE) {
      if (V.by[k]) V.by[k] = [GI_TONE[k], V.by[k][1]];
      else V[k] = GI_TONE[k];
    }
  }
  const Ua = new Float32Array(USIZE / 4);
  const put = (n, a) => Ua.set(a, U[n]);
  const ubuf = d.createBuffer({ size: USIZE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: 'gi.u' });
  const cast = createCastShadow(engine);
  const cache = await loadCache(ctx, o);
  const built = engine.afterBuild;
  engine.afterBuild = async (scene) => {
    await cache.ready;
    return built?.(scene);
  };
  const live = createLive(ctx, {
    S,
    water,
    waterUB,
    sun: engine.sunDirWater(),
    wgsl: () => engine.sharedWGSL(),
    coarse: cache.coarse || null,
  });
  let kkey = '',
    skey = '',
    K = null;
  const qs = globalThis.location?.search ? new URLSearchParams(location.search).get('q') : null;
  const pinned = ctx.options?.q ?? (qs !== null && qs !== '' ? +qs : null);
  let q = -1,
    driven = false;
  const setQ = (v) => {
    v = Math.min(1, Math.max(0, +v || 0));
    if (v !== q && live.consumer) {
      q = v;
      live.consumer.apply(v);
    }
  };
  const consumer = live.consumer
    ? {
        ...live.consumer,
        apply: (v) => {
          driven = true;
          setQ(v);
        },
      }
    : null;
  setQ(pinned ?? GI_PLAN[0]);
  const field = {
    entries: [
      { binding: 12, resource: { buffer: ubuf } },
      { binding: 13, resource: null },
      { binding: 14, resource: cast.view },
    ],
    decl: DECL,
    o,
    cast: k,
    adapted: new Set(),
    cache,
    live,
    stats: cache.stats,
    get active() {
      return !!(k.on && engine.shadow.enabled);
    },
    update(state) {
      const key = [k.spread, k.scatter].join(),
        sk = [k.soft, k.gain, k.depth, k.ambient].join();
      if (key !== kkey) {
        kkey = key;
        skey = '';
        K = castKernels(water.b[2], k);
      }
      if (sk !== skey) {
        skey = sk;
        cast.setSlices(castSlices(K, { ...k, depth: Math.min(k.depth, 0.93) }));
      }
      cast.prepare(state, field.active, Ua.subarray(0, 16));
      put('ga', [...cache.dims.map((v) => 1 / v), 0]);
      put('gw', [...(cache.tint || o.tint), GI_RANGE * o.gain]);
      put('gb', [o.offset, o.sun, o.view || 0, o.wallSun]);
      put('gc', [o.micro, o.fine, o.through, o.coralSun]);
      put('gd', [o.rockMicro, o.rockTex, o.rockSun, o.relief]);
      put('ge', [0, o.limb, 0, 0]);
      d.queue.writeBuffer(ubuf, 0, Ua);
      if (!driven && pinned == null) {
        const i = engine.shotIndex ? engine.shotIndex(state.time, !!engine.cameraIsOverride) : 0;
        setQ(i >= 0 ? (GI_PLAN[i] ?? 0) : 0);
      }
      cache.update?.(o);
      live.update(state);
    },
  };
  const B = (S.beams = field.vol = { ...BEAM_DEFAULTS, ...(S.beams || {}) });
  const BF = {};
  const beams = createBeams(engine, shafts, repeat, BF);
  field.liveAir = live.air ? { wgsl: LIVE_WGSL, layout: LIVE_LAYOUT(), entries: live.entries } : null;
  const vol = createBeamVolume(
    engine,
    waterUB,
    beams.view,
    repeat,
    clamp,
    medium.o,
    medium.view,
    field,
    BF,
    () => S.shaftGain / shaftGain,
  );
  field.entries = [field.entries[0], field.entries[2], ...cache.entries, ...live.entries];
  const unhook = installHooks(engine, field);
  engine.gi = {
    field,
    cache,
    live,
    consumer,
    look: o,
    get q() {
      return q;
    },
    setQ,
  };
  if (consumer && globalThis.frameBudget?.add) globalThis.frameBudget.add(consumer);
  const knob = (name, about, min, max, obj, key, log = true) => {
    const b = obj[key];
    return {
      owner: 'lighting',
      name,
      about,
      min,
      max,
      default: 1,
      log,
      set: (v) => {
        obj[key] = b * v;
      },
      reset: () => {
        obj[key] = b;
      },
    };
  };
  return Object.assign(field, {
    beams,
    step(enc, state) {
      field.update(state);
      Object.assign(BF, S.vista ? follow(S.vista, B) : B);
      beams.run(enc, state.time);
    },
    march(enc, state) {
      cast.run(enc, state);
      live.run(enc, state);
      Object.assign(BF, S.vista ? follow(S.vista, B) : B);
      vol.run(enc);
    },
    look: [
      knob('keyFill', 'indirect light on every surface (multiplier)', 0.5, 1.6, o, 'gain'),
      knob('sunContrast', 'direct sun (multiplier)', 0.8, 1.3, o, 'sun'),
      {
        owner: 'lighting',
        name: 'shaftSpacing',
        about: 'how few clusters the light shafts gather into',
        min: 0.1,
        max: 0.9,
        default: B.sparse,
        log: false,
        set: (v) => {
          B.sparse = v;
        },
      },
      knob('shaftFade', 'how fast shafts lose contrast with depth (multiplier; higher is shorter)', 0.4, 2, B, 'deep'),
      ...beamLook(B),
    ],
    destroy() {
      unhook();
      live.dispose();
      cache.dispose();
      cast.dispose();
      ubuf.destroy();
      beams.dispose();
      vol.dispose();
      delete engine.gi;
    },
  });
}
