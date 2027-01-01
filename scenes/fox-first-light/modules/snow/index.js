import * as TXS_ from '../../film/rfx/host.js';
import { FIELD as PWFIELD } from '../force/pw/field.js';

import { COMMON_WGSL, SHADOW_PASS_WGSL } from '../../engine/common.js';
import { shader, uniformBuffer, indexBuffer, storageBuffer } from '../../engine/gpu.js';
import { exSnow } from '../../ext/reg.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT } from '../../engine/renderer.js';
import { DURATION, FOX_TRACK } from '../../world/layout.js';
import { Heightfield, NEAR, FAR as FAR0 } from '../terrain/heightfield.js';
import { CDLOD, GRID, NODE_FLOATS, MORPH_A, MORPH_E, finestLevel } from '../terrain/cdlod.js';
import { buildDetailTextures, bakeHorizon } from '../terrain/detail.js';
import { simulate, CLUMP_FLOATS, makeCache } from './sim.js';
import { createField } from './field.js';
import { lodField } from './lod.js';
import { SURFACE_WGSL, SHARED_WGSL } from './surface.js';
import { OPTICS_WGSL } from './optics.js';
import { createClods } from './clods.js';
import { offerCoat } from './coatload.js';
import { trackLayers, applyLayers } from './tracks.js';
import { wildSnow } from '../wood/gx/wild-snow.js';
import { FLOATS, powderZones, powderGround, powderShade } from '../powder/index.js';

export const SINK = 0.04;

function gridIndices(G) {
  const idx = new Uint32Array(G * G * 6);
  let o = 0;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const a = j * (G + 1) + i,
        b = a + 1,
        c = a + G + 1,
        d = c + 1;
      idx.set([a, c, d, a, d, b], o);
      o += 6;
    }
  return idx;
}

export async function createLate(ctx) {
  const r = ctx.renderer,
    device = r.device,
    W = ctx.world,
    T = W.terrain,
    hf = T.hf,
    PH = W.physics.for('snow'),
    fox = PH.fox(W.fox),
    O = ctx.options,
    seed = ctx.seed || 1;
  const t0 = performance.now();
  const FAR = hf.FAR || FAR0;
  const up = (n, fmt, data, bpp) => {
    const t = device.createTexture({
      size: [n, n],
      format: fmt,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: t }, data, { bytesPerRow: n * bpp }, [n, n]);
    return t;
  };
  const nearTex = up(NEAR.n, 'r32float', hf.near, 4),
    farTex = up(FAR.n, 'r32float', hf.far, 4),
    auxTex = up(NEAR.n, 'rgba8unorm', hf.nearAux, 4);
  const detail = await buildDetailTextures(device, seed * 31 + 7, r.sun.dir);
  const horizon = bakeHorizon(device, nearTex, NEAR, r.sun.dir);
  // not awaited: work submitted later is ordered after these bakes
  const t1 = performance.now();
  const pre = (fox.contactEvents || [])
    .filter((e) => e.kind === 'paw' && e.t1 < -0.4)
    .map((e) => ({ ...e, extra: T.sink }));
  const layers = trackLayers(O),
    lp = Object.assign({}, ...layers.map((l) => l.params || {})),
    layerOf = (L) => (c, a) => applyLayers(c, L, { W, fox, seed, sink: T.sink, knobs: O.trackKnobs, args: a });
  let cache = W.physics.solveSnow(
    simulate,
    {
      body: fox.rest,
      matrices: fox.boneMatrices,
      height: PH.ground(T).height,
      t0: -0.5,
      t1: DURATION,
      seed,
      impact: fox.impact,
      preEvents: pre,
      params: PH.adjust('simParams', {
        legPlan: 0.78,
        reach: 0.6,
        infill: 0.3,
        hingeDeep: 0.5,
        collar: 0.03,
        lumps: 16,
        closeOut: 0.45,
        ...lp,
        ...O.snowParams,
      }),
    },
    layers.length ? layerOf(layers) : undefined,
  );
  const more = PH.adjust('layers', []);
  if (more?.length)
    cache = layerOf(more)(cache, {
      height: PH.ground(T).height,
      t0: -0.5,
      t1: DURATION,
      impact: fox.impact,
      params: {},
    });
  cache = powderGround(cache, {
    W,
    fox,
    height: PH.ground(T).height,
    t1: DURATION,
    seed,
    route: FOX_TRACK,
    O,
    makeCache,
  });
  // hollow slot
  console.log('snow sim', JSON.stringify(cache.stats));
  const t2 = performance.now();
  cache = exSnow(cache, {
    W,
    fox,
    height: PH.ground(T).height,
    t1: DURATION,
    seed,
    route: FOX_TRACK,
    O,
    makeCache,
    apply: (L) =>
      (cache = layerOf([].concat(L))(cache, {
        height: PH.ground(T).height,
        t0: -0.5,
        t1: DURATION,
        impact: fox.impact,
        params: {},
      })),
  });
  const F = createField(device, cache, r.sun.dir, detail.rubble, 0.5, O.snowSlump, powderZones(O, fox.impact));
  T.surfaceHeight = (x, z, t) => T.height(x, z) + cache.offset(x, z, t);
  // ejecta for other systems
  const ej = [];
  for (let i = 0; i < cache.count; i++) {
    const c = cache.clumps.subarray(i * CLUMP_FLOATS);
    if (c[11] > 2 || c[1] - c[0] < 0.05) continue;
    ej.push(c[0], c[2], c[3], c[4], c[6], c[7], c[8], c[5], c[12], c[11]);
  }
  W.snow = {
    field: F,
    ejecta: Float32Array.from(ej),
    count: ej.length / 10,
    offset: cache.offset,
    sample: cache.sample,
    cache,
    drawsClumps: true,
    opticsWGSL: OPTICS_WGSL,
  };
  offerCoat(W, O);
  const tp = new Float32Array(FLOATS);
  tp.set([
    NEAR.cx,
    NEAR.cz,
    NEAR.size,
    1 / NEAR.size,
    FAR.cx,
    FAR.cz,
    FAR.size,
    1 / FAR.size,
    NEAR.n,
    1 / NEAR.n,
    NEAR.size / NEAR.n,
    1,
    hf.wx,
    hf.wz,
    O.snowRipple ?? 0,
    O.snowRubbleVar ?? 1,
    cache.x0,
    cache.z0,
    1 / (cache.nx * cache.cell),
    1 / (cache.nz * cache.cell),
    cache.cell,
    1,
    O.snowDebug || 0,
    0,
    1,
    1,
    1,
    1,
    ...(O.snowTune || [1, 1, 1.6, 1]),
    ...(O.snowTune2 || [1, 1.0, 1.15, 1.5]),
  ]);
  if (O.snowFeat) tp.set(O.snowFeat, 24);
  const tpBuf = uniformBuffer(device, FLOATS * 4),
    PW = powderShade({ device, shader, W, T, O, seed, sun: r.sun.dir, impact: fox.impact, tp });
  const HS = T.filmSnow
    ? T.filmSnow()
    : wildSnow({ device, shader, W, T, O, sun: r.sun.dir, cache, impact: fox.impact, lodField });
  if (HS?.tex)
    device.queue.writeTexture({ texture: auxTex }, hf.nearAux, { bytesPerRow: NEAR.n * 4 }, [NEAR.n, NEAR.n]);
  const lod = new CDLOD(hf);
  if (T.filmInner) lod.root = T.filmInner;
  lod.field = HS?.lod ? HS.lod() : lodField(cache, fox.impact);
  const SG = snowGrid(ctx, { lod, hf, near: NEAR, cache, impact: fox.impact });
  const LF = SG ? SG.field : lod.field,
    lfTex = device.createTexture({
      size: [LF.n, LF.m],
      format: 'rg32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  device.queue.writeTexture({ texture: lfTex }, LF.data, { bytesPerRow: LF.n * 8 }, [LF.n, LF.m]);
  const repSmp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 8,
  });
  const VF = 3,
    FR = 2,
    VX = 1;
  const CODE0 =
    COMMON_WGSL +
    SHADOW_PASS_WGSL +
    `\nconst GRIDN: u32 = ${GRID}u;\nconst MORPH_A: f32 = ${MORPH_A.toFixed(3)};\nconst MORPH_E: f32 = ${MORPH_E.toFixed(3)};\n` +
    (SG ? SG.code(SURFACE_WGSL) : SURFACE_WGSL);
  const res = [
    { buffer: tpBuf },
    nearTex,
    farTex,
    auxTex,
    detail.settled,
    detail.grain,
    repSmp,
    F.A,
    F.B,
    F.C,
    horizon,
    detail.rubble,
    detail.ripple,
    lfTex,
    0,
    0,
  ];
  const visib = [VF, VF, VF, FR, FR, FR, VF, VF, FR, FR, FR, VF, FR, VX];
  const layout = device.createBindGroupLayout({
    entries: TXS_.snowLayout(
      res.map((_, i) => ({
        binding: i,
        visibility: i === 13 ? VX : r.keyBinding && (i === 4 || i === 5) ? FR : VF,
        ...(i === 0 || i === 14
          ? { buffer: { type: 'uniform' } }
          : i === 6
            ? { sampler: { type: 'filtering' } }
            : i === 12 && PWFIELD.view
              ? { texture: { sampleType: 'float', viewDimension: '2d-array' } }
              : { texture: { sampleType: i === 13 ? 'unfilterable-float' : 'float' } }),
      })),
    ),
  });
  const vol = null;
  res[14] = { buffer: HS?.ub || (vol ? vol.ub : uniformBuffer(device, 80)) };
  if (PWFIELD.view) res[12] = PWFIELD.view;
  res[15] = HS?.tex || (vol ? vol.col : PW.tex || auxTex);
  const bg = device.createBindGroup({
    layout,
    entries: TXS_.snowBind(res.map((x, i) => ({ binding: i, resource: x.createView ? x.createView() : x }))),
  });
  const MAXN = lod.maxNodes,
    NB = NODE_FLOATS * 4;
  const nodeBuf = device.createBuffer({ size: MAXN * NB * 5, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const nodeLayout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: VX, buffer: { type: 'read-only-storage' } }],
  });
  const nodeBGs = [0, 1, 2, 3, 4].map((k) =>
    device.createBindGroup({
      layout: nodeLayout,
      entries: [{ binding: 0, resource: { buffer: nodeBuf, offset: k * MAXN * NB, size: MAXN * NB } }],
    }),
  );
  const ib = indexBuffer(device, gridIndices(GRID));
  // the discard for the volume cut-out exists only in builds that use it
  let code1 = PW.code(vol ? CODE0 : CODE0.replace('if (vmask(i.gp) > VCUT) { discard; }', ''));
  if (HS) code1 = HS.code(code1);
  const mod = shader(device, code1, 'snowSurface');
  const pdesc = {
    layout: r.pipelineLayout([layout, nodeLayout]),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'back', frontFace: 'ccw' },
  };
  const split =
    O.snowSplit !== false && !vol && !O.snowDebug
      ? snowSplit(device, mod, pdesc, cache, GRID * GRID * 6, NODE_FLOATS, MAXN, O.snowSplit === 'ab')
      : null;
  T.snowSplit = split;
  SG?.bind(device, mod, pdesc, split);
  const pipe = split ? null : device.createRenderPipeline(pdesc);
  const spipe = device.createRenderPipeline({
    layout: r.pipelineLayout([layout, nodeLayout], true),
    vertex: { module: mod, entryPoint: 'vsShadow' },
    depthStencil: {
      format: DEPTH_FORMAT,
      depthWriteEnabled: true,
      depthCompare: 'greater',
      depthBias: -2,
      depthBiasSlopeScale: -2.0,
    },
    primitive: { cullMode: 'none' },
  });
  const sel = new Float32Array(MAXN * NODE_FLOATS),
    cnt = [0, 0, 0, 0, 0];
  const put = (v, n) => {
    cnt[v] = n;
    if (n) device.queue.writeBuffer(nodeBuf, v * MAXN * NB, sel, 0, n * NODE_FLOATS);
  };
  const fi = finestLevel(0.0075),
    fc = finestLevel(0.004),
    fsh = finestLevel(0.015);
  T.heightTex = { near: nearTex, far: farTex, nearInfo: NEAR, farInfo: FAR };
  const clods = createClods(r, cache, layout, SHARED_WGSL, seed, O);
  const featIdx = { snowSSS: 24, snowGlints: 25, snowDetail: 26, snowRubble: 27, snowDeform: 21, snowOverhang: 11 };
  W.features = Object.assign(
    W.features || {},
    Object.fromEntries(
      Object.entries(featIdx).map(([k, i]) => [
        k,
        (on) => {
          tp[i] = on ? 1 : 0;
        },
      ]),
    ),
    {
      snowClods: (on) => {
        clods.on = on;
      },
      snowFieldLight: (on) => {
        F.frozen = !on;
      },
    },
  );
  if (vol) W.features.snowVolume = (on) => vol.set(on);
  if (O.snowClods === false) clods.on = false;
  W.snow.tp = tp;
  W.snow.tune = (i, v) => {
    tp[i] = v;
  };
  console.log('snow load', T.hfMs | 0, (t1 - t0) | 0, (t2 - t1) | 0, (performance.now() - t2) | 0);
  return {
    name: 'terrain',
    order: 0,
    stats: cache.stats,
    update(f) {
      PW.update(f.time);
      HS?.update?.();
      device.queue.writeBuffer(tpBuf, 0, tp);
      clods.update(f);
      vol?.update(f.time);
      const cam = f.cam.position,
        tanY = Math.tan(f.cam.fovY / 2),
        lens = Math.min(8, Math.max(1, 0.364 / tanY)),
        pxA = (2 * tanY) / detailHeight(r, 'ground');
      const pk = 14 * Math.min(1, Math.max(0.35, 0.00018 / pxA)),
        sc = Math.pow(lens, 0.3);
      const pick = (count) => {
        lod.setFrustum(f.viewProj);
        {
          const n0 = lod.select(cam, lod.view(sc, pxA * pk, pxA * Math.min(pk, 7), pxA > 0.0003 ? fc : fi, 0.3), sel);
          if (count) return n0;
          split?.order(sel, n0);
          put(0, n0);
        }
        const near = lod.view(sc * 0.5, pxA * 42, pxA * 42, fsh, 0.3),
          far = lod.view(sc * 0.5);
        for (let c = 0; c < 4; c++) {
          lod.setFrustum(r.cascades.mats[c]);
          put(c + 1, lod.select(cam, c === 0 ? near : far, sel));
        }
      };
      if (!SG) pick();
      else {
        let was = false;
        SG.update(f, sel, put, (c) => {
          if (c) return pick(true);
          was = true;
          pick();
        });
        if (was) SG.seen(cnt[0], cnt[1] + cnt[2] + cnt[3] + cnt[4]);
      }
    },
    encodePre(enc, f) {
      if (!F.frozen) F.update(enc, f.time);
      vol?.encode(enc, F.last > 0);
    },
    drawShadow(pass, c) {
      if (!cnt[c + 1]) return;
      pass.setPipeline(spipe);
      pass.setBindGroup(2, bg);
      pass.setBindGroup(3, nodeBGs[c + 1]);
      pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(GRID * GRID * 6, cnt[c + 1]);
      if (c < 2) clods.draw(pass, bg, true);
    },
    drawOpaque(pass) {
      if (!cnt[0]) return;
      if (!split) pass.setPipeline(pipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, bg);
      pass.setBindGroup(3, nodeBGs[0]);
      pass.setIndexBuffer(ib, 'uint32');
      if (SG?.draw(pass, cnt[0])) {
      } else if (split) split.draw(pass, cnt[0]);
      else pass.drawIndexed(GRID * GRID * 6, cnt[0]);
      vol?.draw(pass, bg);
      clods.draw(pass, bg, false);
    },
  };
}

import { detailHeight } from '../performance/detail.js';

import { snowSplit } from '../performance/snowsplit.js';

import { snowGrid } from './snowgridlive.js';
