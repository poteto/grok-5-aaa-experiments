import { scratchBuffer, scratchTexture } from '../../engine/scratch.js';
// speed-ocean:field-cull
// speed-ocean:mesh-cull
// speed-ocean:surface-skips
// speed-ocean:field-groups
// speed-ocean:lean-fft
// speed-ocean:drift-lod

import { hookSea as __hookSea } from '../reachliquid/hooks.js';

import { seamTap as liquidSeamTap, seamGroup as liquidSeamGroup } from '../liquid/seam/hook.js';
import { SCENE } from '../../sceneDesc.js';
import { surfaceHook } from '../speed-ocean/surface-hook.js';
import { fieldHook } from '../speed-ocean/field-hook.js';
import { WAVES as HOOK_WAVES } from './field.js';
import { fftPlan } from '../speed-ocean/fft-hook.js';
import { LOOP as CHOP_LOOP } from './seastate.js';
import { driftHook } from '../speed-ocean/drift-hook.js';
import * as lensfx from '../lensfx/index.js';
import {
  createBuffer,
  storageBuffer,
  uniformBuffer,
  computePipeline,
  bindGroup,
  fullscreenPipeline,
} from '../../engine/gpu.js';
import { keep, whenReady, isLoading, renderAsync, computePipe, yieldLoad } from '../../engine/loader.js';
import { buildSpectrum, BANDS, GRID, WIND } from './seastate.js';
import { ROWS, COLS, PACK, DOWN } from './transform.js';
import { buildRings, placeRings } from './rings.js';
import { SHORE_GEN, SHORE_N } from './shore.js';
import { TRANSPORT_OFF } from './transport.js';
import { LEVELS, CLIP, SNAP, AHEAD, CLIP_CODE, SAMPLE_INCLUDE, stageWaves } from './field.js';
import { stagedSites } from './swell.js';
import { SURFACE } from './surface.js';
import { WEB_BAKE, WEB_N, SEA_LOOK } from './webtex.js';
import { focusUniform, setWaveScale } from '../focus/group.js';
import { emitCode, DRAW, RESOLVE, EGRID, ERINGS, ECAP } from './drift.js';

const FOG = (v) => /* wgsl */ `
@group(2) @binding(10) var fogTex: texture_3d<f32>;
fn sceneFog(p: vec3f) -> vec4f {
  ${
    v?.fogBody
      ? v.fogBody
      : v
        ? `let c = frame.viewProjNJ * vec4f(p, 1.0);
  let uv = clamp(c.xy / max(c.w, 1e-3) * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0));
  let s = log(1.0 + min(max(c.w, 0.0), ${v.far}.0) / ${v.far}.0 * ${(Math.exp(v.sliceK) - 1).toFixed(4)}) / ${v.sliceK.toFixed(2)} * ${v.grid[2]}.0;
  return mix(vec4f(0, 0, 0, 1), textureSampleLevel(fogTex, sampClamp, vec3f(uv, max(s - 0.5, 0.5) / ${v.grid[2]}.0), 0.0), saturate(s));`
        : 'return vec4f(0, 0, 0, 1);'
  }
}`;

import { decodedAsset as __slDecodeAsset } from '../../engine/speed-load-cache.js';
import { decodeFoam } from '../../engine/webp-worker.js';

async function loadFoam() {
  return __slDecodeAsset(
    'engine/webp-worker.js',
    'decodeFoam',
    new URL('../../../assets/foam.webp', import.meta.url),
    decodeFoam,
  );
}

export class ParcelSea {
  static id = 'ocean';
  static includes = { oceansample: SAMPLE_INCLUDE };
  static needs = ['stack'];
  order = 10;
  async init(ctx) {
    ctx = liquidSeamTap(ctx, this); // liquid-seam
    this.ctx = ctx;
    const dev = (this.dev = ctx.device);
    this.owned = [];
    const own = (this.own = (r) => (this.owned.push(r), r));
    const U = GPUTextureUsage,
      RW = U.STORAGE_BINDING | U.TEXTURE_BINDING;
    const C = GPUShaderStage.COMPUTE,
      VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      F = GPUShaderStage.FRAGMENT,
      V = GPUShaderStage.VERTEX;
    const tex = (label, size, mips = 1, format = 'rgba16float', usage = RW) =>
      own(dev.createTexture({ label, size, format, usage, mipLevelCount: mips }));
    const av = (t, m = 0, c = t.mipLevelCount) =>
      t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: c });
    const K = {
      u: { buffer: {} },
      s: { sampler: {} },
      2: { texture: {} },
      a: { texture: { viewDimension: '2d-array' } },
      3: { texture: { viewDimension: '3d' } },
      r: { buffer: { type: 'read-only-storage' } },
      w: { buffer: { type: 'storage' } },
      A: { storageTexture: { format: 'rgba16float', viewDimension: '2d-array' } },
    };
    const lay = (this.lay = (str, vis) =>
      dev.createBindGroupLayout({
        entries: [...str].map((k, binding) => ({
          binding,
          visibility: typeof vis === 'function' ? vis(k) : vis,
          ...K[k],
        })),
      }));
    this.look = this.tune = {
      chop: 0.88,
      torn: 0.25,
      surf: 0.9,
      foam: 0.9,
      glow: 0.6,
      glowDepth: 1.25,
      rows: 0.04,
      white: 0.95,
      gate: -0.12,
      gateAmp: 1.3,
      refl: 1.08,
      reflContrast: 0.8,
      deep: 1.05,
      glint: 1.4,
      glintWidth: 1.15,
      plume: 0.8,
      sun: 1.0,
      parcels: 0.6,
      lace: 1.0,
      mat: 0.0,
      zone: 0,
      fill: 0,
      green: 0,
      cross: 0,
      surge: 0.7,
      apron: 0.85,
      crestK: 1,
      ...SEA_LOOK,
      thruK: 1.0,
      thruD: 1.0,
      sheenK: 1.0,
      sheenW: 1.0,
    };
    this.seaKeys = Object.keys(SEA_LOOK);
    this.off = new Set();
    lensfx.fxInit(this);
    const drawLay = lay('ussaaaa222u2s22ua', VF);
    const fftP = fftPlan(dev, lensfx.fxSurface(SURFACE), emitCode(''), GRID, BANDS.length, ctx.options);
    const sm = ((code, l) => ctx.shader(fftP.readers?.slope8 ? fftP.decode(code) : code, l))(
      surfaceHook(lensfx.fxSurface(SURFACE), ctx.options),
      'parcelSurface',
    );
    keep(
      dev,
      this,
      'pipe',
      renderAsync(dev, {
        label: 'parcelSurface',
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, drawLay, true),
        vertex: {
          module: sm,
          entryPoint: 'vs',
          buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
        },
        fragment: { module: sm, entryPoint: 'fs', targets: ctx.sceneTargets() },
        depthStencil: ctx.sceneDepth(),
        primitive: { topology: 'triangle-list', cullMode: 'none' },
      }),
    );
    const clipLay = lay('u2sAAAAuu', C);
    const clipP = computePipeline(dev, null, {
      label: 'parcelField',
      code: (speedSeen.field = lensfx.fxField(CLIP_CODE)),
      bindGroupLayouts: [clipLay],
      later: true,
    });
    keep(dev, this, 'clipP', clipP);
    this.fastField = fieldHook(dev, own, clipLay, lensfx.fxField(CLIP_CODE), HOOK_WAVES, LEVELS, CLIP, ctx);
    this.emitLay = lay('ussaaa22ww3u', C);
    const pLay = lay('r2s', (k) => (k === 'r' ? V : F));
    const dm = ctx.shader(driftHook(DRAW, ctx.options), 'parcelDraw');
    const add = { srcFactor: 'one', dstFactor: 'one' },
      over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const addT = { format: 'rgba16float', blend: { color: add, alpha: add } };
    keep(
      dev,
      this,
      'pPipe',
      renderAsync(dev, {
        label: 'parcelDraw',
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, pLay),
        vertex: { module: dm, entryPoint: 'vs' },
        fragment: { module: dm, entryPoint: 'fs', targets: [addT, addT] },
        primitive: { topology: 'triangle-strip' },
      }),
    );
    this.resLay = lay('22', F);
    keep(
      dev,
      this,
      'resP',
      fullscreenPipeline(dev, null, {
        label: 'parcelResolve',
        code: RESOLVE,
        bindGroupLayouts: [this.resLay],
        targets: [ctx.HDR_FORMAT],
        blend: { color: over, alpha: over },
        later: true,
      }),
    );
    const comp = (label, code, l, lib = null) =>
      computePipeline(dev, lib, { label, code, bindGroupLayouts: l, later: true });
    const rowLay = lay('rwu', C);
    const shoreLay = dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, storageTexture: { format: 'rgba16float' } },
        { binding: 1, visibility: C, buffer: {} },
      ],
    });
    const shoreP = comp(
      'parcelShore',
      SHORE_GEN,
      [ctx.globalLayout, shoreLay, ctx.emptyLayout, ctx.sharedLayout],
      ctx.lib,
    );
    const wav = [comp('rows', ROWS, [rowLay]), comp('cols', COLS), comp('pack', PACK), comp('down', DOWN)];
    const webP = fullscreenPipeline(dev, null, {
      label: 'parcelWeb',
      code: WEB_BAKE,
      bindGroupLayouts: [],
      targets: ['rgba8unorm'],
      later: true,
    });
    const mipP = ctx.engine.mipGen.prepare('rgba8unorm');
    const foamP = loadFoam();
    foamP.catch(() => {});
    await yieldLoad(dev);
    const spec = buildSpectrum(ctx.seed, undefined, []);
    const cells = GRID * GRID * 3 * BANDS.length;
    this.clock = own(uniformBuffer(dev, 16));
    const disp = tex('chopD', [GRID, GRID, 4], 9),
      slope = tex('chopS', [GRID, GRID, 4], 9, fftP.slopeFormat);
    this.leanFFT = fftP.create(own, { spec, BANDS, GRID, LOOP: CHOP_LOOP, WIND, disp, slope });
    let mid = null,
      waves = null,
      vel = null;
    if (!this.leanFFT) {
      const modes = own(createBuffer(dev, spec.data, GPUBufferUsage.STORAGE));
      mid = own(storageBuffer(dev, cells * 16));
      waves = own(storageBuffer(dev, cells * 16));
      this.rowBG = bindGroup(dev, rowLay, [modes, mid, this.clock]);
      vel = tex('chopV', [GRID, GRID, 4]);
    }
    spec.data = spec.bands = null;
    const shore = tex('shore', [SHORE_N * 2, SHORE_N]);
    const foam = tex('foam', [1024, 1024], 11, 'rgba8unorm', U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    const web = tex('web', [WEB_N, WEB_N], 11, 'rgba8unorm', U.TEXTURE_BINDING | U.RENDER_ATTACHMENT);
    const A = (this.fieldA = tex('fieldA', [CLIP, CLIP, 8], 1, 'rgba16float', RW | U.COPY_SRC)),
      B = (this.fieldB = tex('fieldB', [CLIP, CLIP, 8], 1, 'rgba16float', RW | U.COPY_SRC));
    this.cbuf = own(uniformBuffer(dev, 48));
    this.fg = focusUniform(setWaveScale(ctx.options.waveScale));
    this.sites = await stagedSites(ctx.services.world);
    const staged = stageWaves(this.sites);
    const wv = own(createBuffer(dev, staged, GPUBufferUsage.UNIFORM));
    this.clipBG = bindGroup(dev, clipLay, [
      this.cbuf,
      shore.createView(),
      ctx.samplers.clamp,
      ...[
        [A, 0],
        [B, 0],
        [A, 4],
        [B, 4],
      ].map(([t, b]) => t.createView({ dimension: '2d-array', baseArrayLayer: b, arrayLayerCount: 4 })),
      wv,
      ...this.fx.clip,
    ]);
    this.fastField?.bind(staged, [
      this.cbuf,
      shore.createView(),
      ctx.samplers.clamp,
      ...[
        [A, 0],
        [B, 0],
        [A, 4],
        [B, 4],
      ].map(([t, b]) => t.createView({ dimension: '2d-array', baseArrayLayer: b, arrayLayerCount: 4 })),
      ...this.fx.clip,
    ]);
    ctx.lib.add('oceansample', SAMPLE_INCLUDE);
    ctx.sharedSvc.set({ oceanDisp: av(A), oceanDeriv: av(B) });
    this.params = new Float32Array([...LEVELS, 4, 0, 11, 1.2, 0, 0, 0, 0]);
    dev.queue.writeBuffer(ctx.sharedSvc.oceanParams, 0, this.params);
    const hasStack = ctx.hasModule ? ctx.hasModule('stack') : !!ctx.services.stack;
    const cfg = own(
      createBuffer(dev, new Float32Array([WIND[0], WIND[1], 0, hasStack ? 1 : 0]), GPUBufferUsage.UNIFORM),
    );
    let shoreJob;
    const jobs = [
      ...(this.fastField ? [this.fastField.job] : []),
      ...(this.leanFFT ? [this.leanFFT.job] : []),
      (shoreJob = whenReady(dev, [...wav, shoreP, ctx.whenPublished?.('stack')], (r, c, p, d, s) => {
        Object.assign(this, { rP: r, cP: c, kP: p, dP: d });
        if (!this.leanFFT) this.cBG = bindGroup(dev, c.getBindGroupLayout(0), [mid, waves]);
        if (!this.leanFFT)
          this.kBG = bindGroup(dev, p.getBindGroupLayout(0), [waves, av(disp, 0, 1), av(slope, 0, 1), av(vel)]);
        this.dBG = [];
        for (let m = 1; m < 9 && !this.leanFFT; m++)
          this.dBG.push(
            bindGroup(dev, d.getBindGroupLayout(0), [
              av(disp, m - 1, 1),
              av(disp, m, 1),
              av(slope, m - 1, 1),
              av(slope, m, 1),
            ]),
          );
        const enc = dev.createCommandEncoder(),
          pass = enc.beginComputePass();
        pass.setPipeline(s);
        pass.setBindGroup(0, ctx.engine.globalBG);
        pass.setBindGroup(1, bindGroup(dev, shoreLay, [shore.createView(), cfg]));
        pass.setBindGroup(2, ctx.engine.emptyBG);
        pass.setBindGroup(3, ctx.sharedSvc.bindGroup);
        pass.dispatchWorkgroups(SHORE_N / 4, SHORE_N / 8);
        pass.end();
        dev.queue.submit([enc.finish()]);
      })),
      whenReady(dev, [webP, mipP], (wp) => {
        const enc = dev.createCommandEncoder(),
          pass = enc.beginRenderPass({
            colorAttachments: [
              { view: web.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' },
            ],
          });
        pass.setPipeline(wp);
        pass.draw(3);
        pass.end();
        ctx.engine.mipGen.generate(enc, web, 1);
        dev.queue.submit([enc.finish()]);
      }),
      whenReady(dev, [foamP, mipP], (data) => {
        dev.queue.writeTexture({ texture: foam }, data, { bytesPerRow: 4096 }, [1024, 1024]);
        const enc = dev.createCommandEncoder();
        ctx.engine.mipGen.generate(enc, foam, 1);
        dev.queue.submit([enc.finish()]);
      }),
    ];
    const mesh = buildRings();
    this.vb = own(createBuffer(dev, mesh.verts, GPUBufferUsage.VERTEX));
    this.ib = own(createBuffer(dev, mesh.indices, GPUBufferUsage.INDEX));
    this.sets = mesh.sets;
    this.u = new Float32Array(144);
    this.ubuf = own(uniformBuffer(dev, 576));
    const { repeat, clamp } = ctx.samplers;
    const fv = foam.createView(),
      sv = shore.createView();
    this.drawBG = liquidSeamGroup(bindGroup)(dev, drawLay, [
      this.ubuf,
      repeat,
      clamp,
      av(A),
      av(B),
      av(disp),
      av(slope),
      sv,
      fv,
      web.createView(),
      ...this.fx.draw,
    ]);
    const [pbuf, destroy] = scratchBuffer(dev, 'drift', ECAP * 64);
    own({ destroy });
    this.pbuf = pbuf;
    this.args = own(storageBuffer(dev, 16));
    this.ind = own(dev.createBuffer({ size: 16, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST }));
    this.emitRes = [this.ubuf, repeat, clamp, av(A), av(B), av(disp), sv, fv, this.pbuf, this.args];
    this.wv = wv;
    this.pBG = bindGroup(dev, pLay, [this.pbuf, fv, repeat]);
    jobs.push(this.fx.job, lensfx.fxBindShore(this, sv));
    this.fieldReady = Promise.all([clipP, shoreJob]);
    this.fieldReady.catch(() => {});
    if (!isLoading(dev)) await Promise.all(jobs);
  }
  fOn(fr) {
    return fr.shot?.id === 'crag';
  }
  prepare(enc, fr) {
    const q = this.dev.queue,
      D = SCENE.duration,
      t = ((fr.t % D) + D) % D,
      cam = fr.cam.position,
      T = this.look;
    const fx = fr.cam.target[0] - cam[0],
      fz = fr.cam.target[2] - cam[2],
      fl = Math.hypot(fx, fz) || 1;
    const cx = Math.round((cam[0] + (fx / fl) * AHEAD) / SNAP) * SNAP,
      cz = Math.round((cam[2] + (fz / fl) * AHEAD) / SNAP) * SNAP;
    q.writeBuffer(this.clock, 0, new Float32Array([t, 0, 0, 0]));
    q.writeBuffer(
      this.cbuf,
      0,
      new Float32Array([
        cx,
        cz,
        t,
        fr === this.ctx.engine.currentFrame ? (this.fOn(fr) ? 10 : (T.crestK ?? 1)) : 1,
        T.gate,
        T.gateAmp,
        fr === this.ctx.engine.currentFrame ? T.surge : 0,
        fr === this.ctx.engine.currentFrame ? T.apron : 0,
        ...this.fg,
      ]),
    );
    lensfx.fxFrame(this, fr, t);
    this.params[5] = t;
    this.params[8] = cx;
    this.params[9] = cz;
    q.writeBuffer(this.ctx.sharedSvc.oceanParams, 0, this.params);
    const eng = this.ctx.engine,
      live = fr === eng.currentFrame;
    let mask = 0;
    if (live && eng.off?.has('sea')) {
      this.pick = [];
      this.hidden = true;
    } else this.hidden = false;
    TRANSPORT_OFF.forEach((n, i) => {
      if (eng.off?.has('sea-transport') || eng.off?.has(n)) mask |= 1 << i;
    });
    const pass = enc.beginComputePass({ label: 'parcelSea' });
    if (!(live && this.fastField?.use(pass, t))) {
      pass.setPipeline(this.clipP);
      pass.setBindGroup(0, this.clipBG);
    }
    pass.dispatchWorkgroups(CLIP / 8, CLIP / 8, 4);
    if (live && !this.off.has('chop') && !this.hidden && this.leanFFT) this.leanFFT.run(pass, t);
    else if (live && !this.off.has('chop') && !this.hidden) {
      pass.setPipeline(this.rP);
      pass.setBindGroup(0, this.rowBG);
      pass.dispatchWorkgroups(GRID, 12);
      pass.setPipeline(this.cP);
      pass.setBindGroup(0, this.cBG);
      pass.dispatchWorkgroups(GRID, 12);
      pass.setPipeline(this.kP);
      pass.setBindGroup(0, this.kBG);
      pass.dispatchWorkgroups(GRID / 8, GRID / 8, 4);
      pass.setPipeline(this.dP);
      this.dBG.forEach((bg, m) => {
        const n = Math.ceil((GRID >> (m + 1)) / 8);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(n, n, 4);
      });
    }
    pass.end();
    if (live) lensfx.fxStep(this, enc);
    let dt = this.lastT === undefined ? 0 : t - this.lastT;
    if (dt < -D / 2) dt += D;
    if (!fr.historyValid || dt < 0 || dt > 0.25) dt = 0;
    this.lastT = t;
    const pick = placeRings(cam[0], cam[2], this.u);
    if (!this.hidden) this.pick = pick;
    this.u.set(
      [
        cam[0],
        cam[1],
        cam[2],
        t,
        cx,
        cz,
        dt,
        mask,
        T.chop,
        T.foam,
        T.glow,
        T.rows,
        T.seaWhite,
        (T.parcels * T.seaParcels) / 0.6,
        T.gate,
        T.gateAmp,
        T.thruK,
        T.thruD,
        T.sheenK,
        T.sheenW,
        T.reflContrast,
        T.plume,
        T.glowDepth,
        T.sun,
        T.torn,
        T.surf,
        T.lace ?? 1,
        T.mat ?? 0,
        T.zone ?? 0,
        T.fill ?? 0,
        T.green ?? 0,
        T.cross ?? 0,
      ],
      64,
    );
    this.seaKeys.forEach((k, j) => {
      this.u[96 + j] = T[k] ?? SEA_LOOK[k];
    });
    this.u.set(live && this.fOn(fr) ? this.fg : [0, 50, 0, 50], 60);
    q.writeBuffer(this.ubuf, 0, this.u);
  }
  drawWater(pass) {
    if (this.off.has('draw')) return;
    pass.setPipeline(this.pipe);
    pass.setBindGroup(2, this.drawBG);
    pass.setVertexBuffer(0, this.vb);
    pass.setIndexBuffer(this.ib, 'uint32');
    this.pick.forEach((s, l) => pass.drawIndexed(this.sets[s][1], 1, this.sets[s][0], 0, l));
  }
  drawVolume(enc, fr, engine) {
    lensfx.fxDraw(this, enc, fr, engine);
  }
  dispose() {
    this.fx?.rl.acc?.forEach((t) => t.destroy());
    for (const r of this.owned) r.destroy();
    this.owned = [];
  }
}

export class ParcelDrift {
  static id = 'drift';
  isParticles = true;
  static needs = ['ocean', 'volume'];
  order = 21;
  async init(ctx) {
    const sea = (this.sea = ctx.engine.modules.find((m) => m instanceof ParcelSea));
    if (!sea) return;
    this.look = sea.look;
    const vol = ctx.services.volume;
    keep(
      ctx.device,
      sea,
      'emitP',
      computePipe(ctx.device, {
        label: 'parcelEmit',
        layout: ctx.pipelineLayout(null, sea.emitLay),
        compute: { module: ctx.shader(emitCode(FOG(vol?.integrated ? vol : null)), 'parcelEmit'), entryPoint: 'main' },
      }),
    );
    let fog = vol?.integrated;
    if (!fog) {
      const t = sea.own(
        ctx.device.createTexture({
          size: [1, 1, 1],
          dimension: '3d',
          format: 'rgba16float',
          usage: GPUTextureUsage.TEXTURE_BINDING,
        }),
      );
      fog = t.createView();
    }
    this.ebg = bindGroup(ctx.device, sea.emitLay, [...sea.emitRes, fog, sea.wv]);
  }
  resize(w, h) {
    if (!this.sea) return;
    this.acc?.forEach((t) => t.destroy());
    this.acc = [0, 1].map((i) =>
      scratchTexture(this.sea.dev, i, {
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    this.accV = this.acc.map((t) => t.createView());
    this.rbg = bindGroup(this.sea.dev, this.sea.resLay, this.accV);
  }
  drawVolume(enc, fr, engine) {
    const s = this.sea;
    if (!s || s.hidden || s.off.has('parcels') || engine.off?.has('sea-parcels')) return;
    this.look = s.look;
    s.dev.queue.writeBuffer(s.args, 0, new Uint32Array([4, 0, 0, 0]));
    const cp = enc.beginComputePass({ label: 'parcelEmit' });
    cp.setPipeline(s.emitP);
    cp.setBindGroup(0, engine.globalBG);
    cp.setBindGroup(1, engine.emptyBG);
    cp.setBindGroup(2, this.ebg);
    cp.dispatchWorkgroups((EGRID * EGRID * ERINGS) / 64);
    cp.end();
    enc.copyBufferToBuffer(s.args, 0, s.ind, 0, 16);
    const rp = enc.beginRenderPass({
      label: 'parcelDraw',
      colorAttachments: this.accV.map((view) => ({
        view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
    });
    rp.setPipeline(s.pPipe);
    rp.setBindGroup(0, engine.globalBG);
    rp.setBindGroup(1, engine.sceneInputBG);
    rp.setBindGroup(2, s.pBG);
    rp.drawIndirect(s.ind, 0);
    rp.end();
    const cpz = enc.beginRenderPass({
      label: 'parcelResolve',
      colorAttachments: [{ view: engine.views.color, loadOp: 'load', storeOp: 'store' }],
    });
    cpz.setPipeline(s.resP);
    cpz.setBindGroup(0, this.rbg);
    cpz.draw(3);
    cpz.end();
  }
  dispose() {
    this.acc?.forEach((t) => t.destroy());
  }
}

__hookSea(ParcelSea);
import { pierHookSea as __pierHookSea } from '../pierliquid/hooks.js';
__pierHookSea(ParcelSea);

import { install as install_cull } from '../speed-ocean/cull-hook.js';
install_cull(ParcelSea);

import { install as install_fieldcull } from '../speed-ocean/fieldcull-hook.js';
install_fieldcull(ParcelSea);

import { speedSeen } from '../speed-ocean/fieldcull-hook.js';

import { install as installSpeedSea } from '../speed-sea/index.js';
installSpeedSea(ParcelSea);
