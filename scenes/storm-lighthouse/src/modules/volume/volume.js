import { renderInto, computeInto } from '../../engine/loader.js';
import { SCENE } from '../../sceneDesc.js';
import { installLook } from '../look/look.js';
import { OCEAN_SAMPLE_DEFAULT, STACK_SAMPLE_DEFAULT } from '../../engine/shared.js';
import { VOL_COMMON } from './common.wgsl.js';
import { VOL_BEAM } from './beam.wgsl.js';
import { VOL_FROXEL_INJECT, VOL_FROXEL_INTEGRATE } from './froxel.wgsl.js';
import { VOL_BEAM_MARCH } from './march.wgsl.js';
import { VOL_PROBE, VOL_BEAM_BLUR, VOL_COMPOSITE } from './composite.wgsl.js';

const GRID = [160, 90, 64];
const SLICE_K = 5.0;
const FAR = 2600;

const VOLUME_LOOK_V0 = {
  fogScale: 0.12,
  bankDensity: 0.003,
  rainVeil: 0.0002,
  spindrift: 0.003,
  stackMist: 0.005,
  ambient: 1.0,
  key: 2.0,
  flash: 0.7,
  beamIntensity: 60000,
  aperture: 0.8,
  coreAngle: 0.03,
  skirtAngle: 0.075,
  skirtWeight: 0.05,
  halo: 0.5,
  lanternGlow: 0.6,
  beamExtinction: 1.0,
  beamSamples: 10,
  beamMS: 0.3,
  beamSide: 0.5,
  beamDetail: 0.35,
  temporalAlpha: 0.12,
  cloudDeck: 900,
};

export const VOLUME_LOOK = {
  ...VOLUME_LOOK_V0,
  fogScale: 1.0,
  bankDensity: 0.0008,
  rainVeil: 0.0,
  spindrift: 0.0012,
  stackMist: 0.0012,
  ambient: 0.7,
  key: 0.14,
  flash: 0.4,
  beamIntensity: 200000,
  lanternGlow: 0.8,
  coreAngle: 0.03,
  skirtAngle: 0.09,
  skirtWeight: 0.08,
  halo: 0.4,
  squall: 0.0006,
  air: 1.0,
  beamMedium: 0.00025,
};

const U_FLOATS = 4 * 13;

export class VolumeModule {
  static id = 'volume';
  static needs = [];
  order = 20;
  async init(ctx) {
    this.ctx = ctx;
    const d = ctx.device;
    this._defOceanChunk = OCEAN_SAMPLE_DEFAULT;
    this._defStackChunk = STACK_SAMPLE_DEFAULT;
    this.device = d;
    this.fx = await installLook(ctx);
    this.lookOn = { ...VOLUME_LOOK, ...(ctx.options.volumeLook || {}) };
    this.lookOff = { ...VOLUME_LOOK_V0, squall: 0, air: 0, beamMedium: 0, ...(ctx.options.volumeLook || {}) };
    this.u = new Float32Array(U_FLOATS);
    this.ubuf = d.createBuffer({ size: U_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.probeBuf = d.createBuffer({ size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const C = GPUShaderStage.COMPUTE,
      F = GPUShaderStage.FRAGMENT;
    const L = (entries) => d.createBindGroupLayout({ entries });
    const ub = (vis) => ({ binding: 0, visibility: vis, buffer: {} });
    const t3 = (b, vis) => ({ binding: b, visibility: vis, texture: { viewDimension: '3d' } });
    const t2 = (b, vis) => ({ binding: b, visibility: vis, texture: {} });
    const st3 = (b) => ({
      binding: b,
      visibility: C,
      storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
    });
    const st2 = (b) => ({
      binding: b,
      visibility: C,
      storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '2d' },
    });
    const dep = (b, vis) => ({ binding: b, visibility: vis, texture: { sampleType: 'depth' } });
    const probeR = (vis) => ({ binding: 5, visibility: vis, buffer: { type: 'read-only-storage' } });
    this.lProbe = L([{ binding: 0, visibility: C, buffer: { type: 'storage' } }]);
    this.lInject = L([ub(C), t3(1, C), st3(2)]);
    this.lInteg = this.lInject;
    this.lMarch = L([ub(C), t3(1, C), t3(2, C), st2(3), dep(4, C), probeR(C)]);
    this.lBlur = L([ub(C), t2(1, C), st2(2)]);
    this.lComp = L([ub(F), t3(1, F), t2(2, F), t2(3, F), dep(4, F)]);
    const head = '// #include common\n// #include oceansample\n// #include stacksample\n' + VOL_COMMON;
    const comp = (key, label, code, layout, shared) =>
      computeInto(d, this, key, {
        label,
        layout: ctx.pipelineLayout(null, layout, shared),
        compute: { module: ctx.shader(code, label), entryPoint: 'main' },
      });
    comp('pProbe', 'volProbe', '// #include common\n' + VOL_PROBE, this.lProbe, false);
    comp('pInject', 'volInject', head + VOL_FROXEL_INJECT, this.lInject, true);
    comp('pInteg', 'volIntegrate', head + VOL_BEAM + VOL_FROXEL_INTEGRATE, this.lInteg, true);
    comp('pMarch', 'volBeamMarch', head + VOL_BEAM + VOL_BEAM_MARCH, this.lMarch, true);
    comp('pBlur', 'volBeamBlur', head + VOL_BEAM_BLUR, this.lBlur, true);
    const vs = /* wgsl */ `
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;
    const cm = ctx.shader(head + vs + VOL_COMPOSITE, 'volComposite');
    renderInto(d, this, 'pComp', {
      label: 'volComposite',
      layout: ctx.pipelineLayout(null, this.lComp, true),
      vertex: { module: cm, entryPoint: 'vsFull' },
      fragment: { module: cm, entryPoint: 'fs', targets: [{ format: ctx.HDR_FORMAT }] },
      primitive: { topology: 'triangle-list' },
    });
    const mk3 = (label) =>
      d.createTexture({
        label,
        size: GRID,
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.frox = [mk3('volFrox0'), mk3('volFrox1')];
    this.froxV = this.frox.map((t) => t.createView());
    this.integ = mk3('volInteg');
    this.integV = this.integ.createView();
    this.ping = 0;
    const bg = (layout, entries) =>
      d.createBindGroup({ layout, entries: entries.map(([binding, resource]) => ({ binding, resource })) });
    this.bg = bg;
    this.bgProbe = bg(this.lProbe, [[0, { buffer: this.probeBuf }]]);
    this.bgInject = [0, 1].map((i) =>
      bg(this.lInject, [
        [0, { buffer: this.ubuf }],
        [1, this.froxV[i ^ 1]],
        [2, this.froxV[i]],
      ]),
    );
    this.bgInteg = [0, 1].map((i) =>
      bg(this.lInteg, [
        [0, { buffer: this.ubuf }],
        [1, this.froxV[i]],
        [2, this.integV],
      ]),
    );
    ctx.services.volume = {
      farSea: new Float32Array(4),
      integrated: this.integV,
      grid: GRID,
      sliceK: SLICE_K,
      far: FAR,
      look: this.lookOn,
    };
  }
  get look() {
    return this.fx?.enabled ? this.lookOn : this.lookOff;
  }
  resize(w, h) {
    const d = this.device;
    this.w = w;
    this.h = h;
    this.hw = Math.ceil(w / 2);
    this.hh = Math.ceil(h / 2);
    for (const t of [this.beamA, this.beamB]) t?.destroy();
    const mk = (label) =>
      d.createTexture({
        label,
        size: [this.hw, this.hh],
        format: 'rgba16float',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.beamA = mk('volBeamA');
    this.beamB = mk('volBeamB');
    const e = this.ctx.engine;
    const bg = this.bg;
    this.bgMarch = [0, 1].map((i) =>
      bg(this.lMarch, [
        [0, { buffer: this.ubuf }],
        [1, this.froxV[i]],
        [2, this.integV],
        [3, this.beamA.createView()],
        [4, e.views.depthCopy],
        [5, { buffer: this.probeBuf }],
      ]),
    );
    this.bgBlur = bg(this.lBlur, [
      [0, { buffer: this.ubuf }],
      [1, this.beamA.createView()],
      [2, this.beamB.createView()],
    ]);
    this.bgComp = bg(this.lComp, [
      [0, { buffer: this.ubuf }],
      [1, this.integV],
      [2, this.beamB.createView()],
      [3, e.views.colorCopy],
      [4, e.views.depthCopy],
    ]);
  }
  writeUniforms(fr) {
    const u = this.u,
      L = this.look,
      f = fr.frame.views;
    const set = (i, a, b, c, d) => {
      u[i * 4] = a;
      u[i * 4 + 1] = b;
      u[i * 4 + 2] = c;
      u[i * 4 + 3] = d;
    };
    set(0, GRID[0], GRID[1], GRID[2], SLICE_K);
    set(1, FAR, Math.exp(SLICE_K) - 1, L.temporalAlpha, 4);
    const tl = ((fr.t % 24) + 24) % 24;
    const n = Math.floor(tl * 60 + 0.5) % 1440;
    const r3 = (k) => (0.5 + n * k) % 1;
    set(2, r3(0.8191725134), r3(0.6710436067), r3(0.5497004779), n);
    set(3, L.fogScale, L.bankDensity, L.rainVeil, L.spindrift);
    set(4, L.stackMist, L.ambient, this.ctx.engine.off.has('shafts') ? 0 : L.key * (fr.cam.shaftGain ?? 1), L.flash);
    set(5, L.beamIntensity * f.beamOrigin[3], L.aperture, L.coreAngle, L.skirtAngle);
    set(6, L.skirtWeight, L.halo, (L.lanternGlow * f.beamOrigin[3]) / 60, L.beamExtinction);
    set(7, L.beamSamples, L.beamMS, L.beamDetail, L.beamSide);
    const hasStack = this.stackLive();
    set(8, 28, 28, SCENE.stack.topY, hasStack ? 0 : 1);
    const wl = Math.hypot(f.wind[0], f.wind[1]) || 1;
    const wx = f.wind[0] / wl,
      wz = f.wind[1] / wl;
    set(9, wx, wz, -wz, wx);
    const oceanLive = this.oceanLive();
    set(10, oceanLive ? 0 : 1, this.hw, this.hh, tl);
    set(11, this.ctx.services.sky?.deckBase ?? L.cloudDeck, L.squall, L.air, L.beamMedium);
    if (this.ctx.services.volume?.farSea) u.set(this.ctx.services.volume.farSea, 48);
    this.device.queue.writeBuffer(this.ubuf, 0, u);
  }
  oceanLive() {
    return this.ctx.lib.chunks.get('oceansample') !== this._defOceanChunk;
  }
  stackLive() {
    return !!this.ctx.services.stack || this.ctx.lib.chunks.get('stacksample') !== this._defStackChunk;
  }
  drawVolume(enc, fr, engine) {
    if (!this.bgComp) return;
    this.writeUniforms(fr);
    const i = this.ping;
    let cp = enc.beginComputePass({ label: 'volume' });
    cp.setBindGroup(0, engine.globalBG);
    cp.setBindGroup(1, engine.emptyBG);
    const lean = !engine.off.has('speedIdle'),
      beam = !lean || fr.frame.views.beamOrigin[3] > 0;
    if (beam) {
      cp.setPipeline(this.pProbe);
      cp.setBindGroup(2, this.bgProbe);
      cp.dispatchWorkgroups(1);
    }
    cp.setBindGroup(3, engine.sharedSvc.bindGroup);
    cp.setPipeline(this.pInject);
    cp.setBindGroup(2, this.bgInject[i]);
    cp.dispatchWorkgroups(Math.ceil(GRID[0] / 8), Math.ceil(GRID[1] / 8), GRID[2]);
    cp.setPipeline(this.pInteg);
    cp.setBindGroup(2, this.bgInteg[i]);
    cp.dispatchWorkgroups(Math.ceil(GRID[0] / 8), Math.ceil(GRID[1] / 8), 1);
    if (beam) {
      cp.setPipeline(this.pMarch);
      cp.setBindGroup(2, this.bgMarch[i]);
      cp.dispatchWorkgroups(Math.ceil(this.hw / 8), Math.ceil(this.hh / 8), 1);
      cp.setPipeline(this.pBlur);
      cp.setBindGroup(2, this.bgBlur);
      cp.dispatchWorkgroups(Math.ceil(this.hw / 8), Math.ceil(this.hh / 8), 1);
    }
    cp.end();
    const rp = enc.beginRenderPass({
      label: 'volumeComposite',
      colorAttachments: [
        { view: engine.views.color, loadOp: lean ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
    });
    rp.setBindGroup(0, engine.globalBG);
    rp.setBindGroup(1, engine.emptyBG);
    rp.setBindGroup(3, engine.sharedSvc.bindGroup);
    rp.setPipeline(this.pComp);
    rp.setBindGroup(2, this.bgComp);
    rp.draw(3);
    rp.end();
    this.ping ^= 1;
  }
  dispose() {
    for (const t of [...this.frox, this.integ, this.beamA, this.beamB]) t?.destroy();
    this.ubuf.destroy();
    this.probeBuf.destroy();
  }
}
