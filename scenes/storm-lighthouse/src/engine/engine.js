import './speed-load-under.js';

import {
  createDevice,
  ShaderLib,
  MipGenerator,
  HDR_FORMAT,
  VELOCITY_FORMAT,
  DEPTH_FORMAT,
  uniformBuffer,
  makeShaderModule,
} from './gpu.js';
import { beginLoad, settleLoad, endLoad } from './loader.js';
import { FrameData, FRAME_BYTES } from './frame.js';
import {
  GLOBALS_WGSL,
  MATH_WGSL,
  NOISE_WGSL,
  VIEW_WGSL,
  BRDF_WGSL,
  LIGHTING_WGSL,
  OUTPUT_WGSL,
} from './common.wgsl.js';
import { generateNoiseTextures } from './noisegen.js';
import { EnvLighting } from './envlight.js';
import { PostChain } from './post.js';
import { SharedServices, SHARED_WGSL, OCEAN_SAMPLE_DEFAULT, STACK_SAMPLE_DEFAULT } from './shared.js';
import * as M from '../lib/math.js';
import { gilCreate, gilEntries, gilResources, gilFrame } from '../gil/field.js'; /*gil*/
import { Budget } from '../modules/look/budget.js';
import { DynamicMeshes } from '../core/dynamic.js';
import { WORLD } from '../core/world.js';
import { openSim } from '../core/sim.js';
import { idleTransparent, idlePostTAA } from '../modules/speed/idle.js';
import { gateFrame as __speedGate } from '../modules/speed-gate/gate.js';
export const modId = (m) => m.modId || m.constructor.id;

export const NEAR = 0.5;

export class Engine {
  static async create(canvas, options = {}, overlapping = false) {
    const e = new Engine();
    e.overlapping = overlapping;
    await e.init(canvas, options);
    return e;
  }
  async init(canvas, options) {
    this.canvas = canvas;
    this.options = options;
    const { device, adapter, errors, features } = await createDevice();
    this.device = device;
    this.adapter = adapter;
    this.errors = errors;
    this.features = features;
    if (this.overlapping) (await import('./speed-load.js')).speedLoad(this, device, options);
    if (this.overlapping) beginLoad(device);
    this.capture = !!options.capture;
    this.context = canvas.getContext('webgpu');
    this.canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device,
      format: this.canvasFormat,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    this.lib = new ShaderLib();
    this.lib
      .add('globals', GLOBALS_WGSL)
      .add('math', MATH_WGSL)
      .add('noise', NOISE_WGSL)
      .add('view', VIEW_WGSL)
      .add('brdf', BRDF_WGSL)
      .add('lighting', LIGHTING_WGSL)
      .add('output', OUTPUT_WGSL)
      .add(
        'common',
        '// #include globals\n// #include math\n// #include noise\n// #include view\n// #include brdf\n// #include lighting\n// #include output\n',
      );
    this.samplers = {
      clamp: device.createSampler({
        minFilter: 'linear',
        magFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'clamp-to-edge',
        addressModeV: 'clamp-to-edge',
        addressModeW: 'clamp-to-edge',
      }),
      repeat: device.createSampler({
        minFilter: 'linear',
        magFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
        maxAnisotropy: 8,
      }),
      shadow: device.createSampler({ compare: 'greater-equal', minFilter: 'linear', magFilter: 'linear' }),
      env: device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' }),
    };
    this.mipGen = new MipGenerator(device);
    const noise = generateNoiseTextures(device, (options.seed ?? 1) >>> 0);
    this.noiseTex = noise.tex2d;
    this.noiseVol = noise.tex3d;
    this.mipGen.prepare('rgba16float');
    this.envLight = new EnvLighting(device, this.mipGen);
    this.frame = new FrameData();
    this.frameBuffer = uniformBuffer(device, FRAME_BYTES, 'frame');
    this.keyShadowSize = 4096;
    this.keyShadow = device.createTexture({
      label: 'keyShadow',
      size: [this.keyShadowSize, this.keyShadowSize],
      format: DEPTH_FORMAT,
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_SRC |
        GPUTextureUsage.COPY_DST,
    });
    this.beamShadowSize = 1024;
    this.beamShadow = device.createTexture({
      label: 'beamShadow',
      size: [this.beamShadowSize, this.beamShadowSize, 2],
      format: DEPTH_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    this.services = {};
    this.off = new Set(
      String(options.off || '')
        .split(',')
        .filter(Boolean),
    );
    gilCreate(this);
    this.globalLayout = device.createBindGroupLayout({
      label: 'globals',
      entries: [
        { binding: 0, visibility: V, buffer: {} },
        { binding: 1, visibility: V, sampler: {} },
        { binding: 2, visibility: V, sampler: {} },
        { binding: 3, visibility: V, texture: { viewDimension: 'cube' } },
        { binding: 4, visibility: V, texture: { sampleType: 'depth' } },
        { binding: 5, visibility: V, sampler: { type: 'comparison' } },
        { binding: 6, visibility: V, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
        { binding: 7, visibility: V, texture: {} },
        { binding: 8, visibility: V, texture: { viewDimension: '3d' } },
        { binding: 9, visibility: V, buffer: { type: 'read-only-storage' } },
        { binding: 10, visibility: V, sampler: {} },
        ...gilEntries(V),
      ],
    });
    this.globalBG = this.makeGlobalBG(
      this.keyShadow.createView(),
      this.beamShadow.createView({ dimension: '2d-array' }),
    );
    this.shadowDummy = device.createTexture({
      size: [1, 1],
      format: DEPTH_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.shadowDummyArr = device.createTexture({
      size: [1, 1, 2],
      format: DEPTH_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.globalBGShadowPass = this.makeGlobalBG(
      this.shadowDummy.createView(),
      this.shadowDummyArr.createView({ dimension: '2d-array' }),
    );
    this.viewLayout = device.createBindGroupLayout({
      label: 'shadowView',
      entries: [{ binding: 0, visibility: V, buffer: { hasDynamicOffset: true } }],
    });
    this.viewBuffer = device.createBuffer({ size: 256 * 8, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.viewBG = device.createBindGroup({
      layout: this.viewLayout,
      entries: [{ binding: 0, resource: { buffer: this.viewBuffer, size: 256 } }],
    });
    this.lib.add(
      'shadowview',
      /* wgsl */ `
struct ShadowView { viewProj: mat4x4f, lightDir: vec4f };
@group(1) @binding(0) var<uniform> shadowView: ShadowView;`,
    );
    this.sceneInputLayout = device.createBindGroupLayout({
      label: 'sceneInputs',
      entries: [
        { binding: 0, visibility: V, texture: {} },
        { binding: 1, visibility: V, texture: { sampleType: 'depth' } },
      ],
    });
    this.lib.add(
      'sceneinputs',
      /* wgsl */ `
@group(1) @binding(0) var sceneColorCopy: texture_2d<f32>;
@group(1) @binding(1) var sceneDepthCopy: texture_depth_2d;`,
    );
    this.sharedSvc = new SharedServices(device);
    this.emptyLayout = device.createBindGroupLayout({ label: 'empty', entries: [] });
    this.emptyBG = device.createBindGroup({ layout: this.emptyLayout, entries: [] });
    this.lib
      .add('shared', SHARED_WGSL)
      .add('oceansample', OCEAN_SAMPLE_DEFAULT)
      .add('stacksample', STACK_SAMPLE_DEFAULT);
    this.modules = [];
    this.off = new Set(
      String(options.off || '')
        .split(',')
        .filter(Boolean),
    );
    this.hidden = new Set();
    this.dynamic = new DynamicMeshes(this);
    this.gbufDrawers = [];
    this.sims = new Map();
    this.frameInfo = {};
    this.loadTimes = {};
    this.shared = {};
    this.time = 0;
    this.frameIndex = 0;
    this.historyValid = false;
    this.prevViewProjNJ = M.mat4();
    this.renderScale = options.renderScale ?? 1;
    this.budget = new Budget(this, options);
    this.post = new PostChain(this);
    this.envDirty = true;
    this.stats = { fps: 0, frameMs: 0, loadMs: 0, gpuMs: 0 };
    this.width = 0;
    this.height = 0;
    this.copyDepthPipe = null;
    this.debugViews = {};
  }
  makeGlobalBG(keyShadowView, beamShadowView) {
    return this.device.createBindGroup({
      layout: this.globalLayout,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuffer } },
        { binding: 1, resource: this.samplers.clamp },
        { binding: 2, resource: this.samplers.repeat },
        { binding: 3, resource: this.envLight.envView },
        { binding: 4, resource: keyShadowView },
        { binding: 5, resource: this.samplers.shadow },
        { binding: 6, resource: beamShadowView },
        { binding: 7, resource: this.noiseTex.createView() },
        { binding: 8, resource: this.noiseVol.createView() },
        { binding: 9, resource: { buffer: this.envLight.sh } },
        { binding: 10, resource: this.samplers.env },
        ...gilResources(this),
      ],
    });
  }
  resetGroups(pass, sceneInputs) {
    pass.setBindGroup(0, this.globalBG);
    pass.setBindGroup(1, sceneInputs ? this.sceneInputBG : this.emptyBG);
    pass.setBindGroup(2, this.emptyBG);
    pass.setBindGroup(3, this.sharedSvc.bindGroup);
  }
  pipelineLayout(g1, g2, shared = false) {
    const l = [this.globalLayout];
    if (shared) l.push(g1 || this.emptyLayout, g2 || this.emptyLayout, this.sharedSvc.layout);
    else {
      if (g1 || g2) l.push(g1 || this.emptyLayout);
      if (g2) l.push(g2);
    }
    return this.device.createPipelineLayout({ bindGroupLayouts: l });
  }
  shader(code, label) {
    return makeShaderModule(this.device, this.lib, code, label);
  }
  sceneTargets({ blend, writeVelocity = true } = {}) {
    return [
      { format: HDR_FORMAT, blend, writeMask: GPUColorWrite.ALL },
      { format: VELOCITY_FORMAT, writeMask: writeVelocity ? GPUColorWrite.ALL : 0 },
    ];
  }
  sceneDepth({ write = true, compare = 'greater-equal' } = {}) {
    return { format: DEPTH_FORMAT, depthWriteEnabled: write, depthCompare: compare };
  }
  async addModule(mod) {
    mod.engine = this;
    const t0 = performance.now();
    await mod.init?.(this.moduleContext());
    this.loadTimes[modId(mod)] = Math.round(performance.now() - t0);
    this.modules.push(mod);
    this.modules.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (this.width) this.resizeModule(mod, this.width, this.height);
    return mod;
  }
  async loadModules(mods) {
    const ctx = this.moduleContext();
    const done = new Map();
    const known = (m) => Array.isArray(m.constructor.needs);
    const order = () =>
      this.modules.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || mods.indexOf(a) - mods.indexOf(b));
    ctx.hasModule = (id) => done.has(id);
    ctx.whenPublished = (id) => done.get(id);
    for (let i = 0; i < mods.length;) {
      if (!known(mods[i])) {
        const m = mods[i++];
        if (m.init) {
          await Promise.all(done.values());
          await settleLoad(this.device);
          order();
        }
        await this.addModule(m);
        done.set(m.constructor.id, Promise.resolve());
        continue;
      }
      let end = i;
      while (end < mods.length && known(mods[end])) end++;
      const group = mods.slice(i, end);
      i = end;
      const before = Object.fromEntries(this.lib.chunks);
      for (const m of group)
        for (const [k, code] of Object.entries(m.constructor.includes || {})) this.lib.add(k, code);
      for (const m of group) {
        const deps = m.constructor.needs.map((id) => done.get(id)).filter(Boolean);
        m.engine = this;
        const c = Object.create(ctx, { includesBefore: { value: before } });
        let t0 = 0;
        const start = () => {
          t0 = performance.now();
          return m.init?.(c);
        };
        const p = (deps.length ? Promise.all(deps).then(start) : Promise.resolve(start())).then(() => {
          this.loadTimes[modId(m)] = Math.round(performance.now() - t0);
          this.modules.push(m);
        });
        p.catch(() => {});
        done.set(m.constructor.id, p);
        this.device.queue.submit([]);
      }
    }
    await Promise.all(done.values());
    await endLoad(this.device);
    order();
    delete ctx.hasModule;
    delete ctx.whenPublished;
  }
  moduleContext() {
    if (!this._mctx) {
      const e = this;
      this._mctx = {
        engine: e,
        device: e.device,
        lib: e.lib,
        services: e.services,
        shared: e.shared,
        globalLayout: e.globalLayout,
        viewLayout: e.viewLayout,
        sceneInputLayout: e.sceneInputLayout,
        sharedLayout: e.sharedSvc.layout,
        sharedSvc: e.sharedSvc,
        emptyLayout: e.emptyLayout,
        pipelineLayout: (g1, g2, shared = false) => e.pipelineLayout(g1, g2, shared),
        samplers: e.samplers,
        options: e.options,
        seed: (e.options.seed ?? 1) >>> 0,
        shader: (code, label) => e.shader(code, label),
        sceneTargets: (o) => e.sceneTargets(o),
        sceneDepth: (o) => e.sceneDepth(o),
        HDR_FORMAT,
        VELOCITY_FORMAT,
        DEPTH_FORMAT,
        get width() {
          return e.width;
        },
        get height() {
          return e.height;
        },
        markEnvDirty: () => {
          e.envDirty = true;
        },
        world: WORLD,
        dynamic: e.dynamic,
        sims: e.sims,
        openSim: (desc) => openSim(e._mctx, desc),
        timeline: e.timeline,
        profile: e.profile,
        addGBufferDraw: (id, draw) => e.gbufDrawers.push({ id, draw }),
        module: (id) => e.modules.find((m) => modId(m) === id),
      };
    }
    return this._mctx;
  }
  resize(width, height, dpr = 1) {
    const W = Math.max(1, Math.floor(width * dpr)),
      H = Math.max(1, Math.floor(height * dpr));
    if (W === this.outW && H === this.outH && this.targets) return;
    if (this.outW === 0 && this.targets && !this.budget.toggling) this.budget.fixed = true;
    this.outW = W;
    this.outH = H;
    this.canvas.width = W;
    this.canvas.height = H;
    const sc = this.budget.scaleFor(W, H, this.renderScale);
    if (!this.budget.fixed && this.budget.enabled) this.renderScale = sc;
    const w = Math.max(1, Math.floor(W * sc)),
      h = Math.max(1, Math.floor(H * sc));
    this.width = w;
    this.height = h;
    if (this.targets) Object.values(this.targets).forEach((t) => t.destroy?.());
    const d = this.device;
    const T = GPUTextureUsage;
    const color = d.createTexture({
      label: 'sceneColor',
      size: [w, h],
      format: HDR_FORMAT,
      usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC | T.STORAGE_BINDING,
    });
    const colorCopy = d.createTexture({
      label: 'sceneColorCopy',
      size: [w, h],
      format: HDR_FORMAT,
      usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT,
    });
    const velocity = d.createTexture({
      label: 'velocity',
      size: [w, h],
      format: VELOCITY_FORMAT,
      usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC,
    });
    const depth = d.createTexture({
      label: 'depth',
      size: [w, h],
      format: DEPTH_FORMAT,
      usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC,
    });
    const depthCopy = d.createTexture({
      label: 'depthCopy',
      size: [w, h],
      format: DEPTH_FORMAT,
      usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT,
    });
    this.targets = { color, colorCopy, velocity, depth, depthCopy };
    this.views = {};
    for (const k in this.targets) this.views[k] = this.targets[k].createView();
    this.sceneInputBG = d.createBindGroup({
      layout: this.sceneInputLayout,
      entries: [
        { binding: 0, resource: this.views.colorCopy },
        { binding: 1, resource: this.views.depthCopy },
      ],
    });
    const upscale = this.budget.enabled && sc < 0.98;
    this.post.resize(w, h, upscale ? W : w, upscale ? H : h);
    for (const m of this.modules) this.resizeModule(m, w, h);
    this.historyValid = false;
    this.resolvedView = null;
  }
  render(cam, t, dt, writeState) {
    const d = this.device;
    const f = this.frame;
    const aspect = this.width / this.height;
    const jitterOn = this.post.settings.taaBlend < 1 && !this.options.noJitter;
    const ji = (this.frameIndex % (this.post.up.on ? 24 : 16)) + 1;
    const jx = jitterOn ? M.halton(ji, 2) - 0.5 : 0,
      jy = jitterOn ? M.halton(ji, 3) - 0.5 : 0;
    const jnx = (jx * 2) / this.width,
      jny = (jy * 2) / this.height;
    const view = M.lookAt(cam.position, cam.target, cam.up || [0, 1, 0]);
    const proj = M.perspectiveRevInf(cam.fovY, aspect, NEAR, jnx, jny);
    const projNJ = M.perspectiveRevInf(cam.fovY, aspect, NEAR, 0, 0);
    const viewProj = M.mul(proj, view);
    const viewProjNJ = M.mul(projNJ, view);
    if (!this.historyValid) this.prevViewProjNJ = viewProjNJ;
    f.set('view', view);
    f.set('proj', proj);
    f.set('viewProj', viewProj);
    f.set('invViewProj', M.invert(viewProj));
    f.set('invView', M.invert(view));
    f.set('invProj', M.invert(proj));
    f.set('viewProjNJ', viewProjNJ);
    f.set('prevViewProjNJ', this.prevViewProjNJ);
    f.set('invViewProjNJ', M.invert(viewProjNJ));
    const fwd = M.norm(M.sub(cam.target, cam.position));
    f.set4('camPos', cam.position[0], cam.position[1], cam.position[2], t);
    f.set4('camFwd', fwd[0], fwd[1], fwd[2], dt);
    f.set4('camRight', view[0], view[4], view[8], Math.tan(cam.fovY / 2));
    f.set4('camUp', view[1], view[5], view[9], aspect);
    f.set4('resolution', this.width, this.height, 1 / this.width, 1 / this.height);
    f.set4('jitter', jnx, jny, jx, jy);
    f.set4('params', this.frameIndex, this.duration || 24, NEAR, this.historyValid ? 1 : 0);
    this.cam = cam;
    this.viewProjNJ = viewProjNJ;
    writeState?.(f, this);
    this.evo?.write(f);
    this.updateShadowMatrices(f);
    let live = (this.live = this.hidden.size ? this.modules.filter((m) => !this.hidden.has(modId(m))) : this.modules);
    if (this.geofxControl)
      this.geofxControl.before({
        t,
        dt,
        cam,
        frame: f,
        index: this.frameIndex,
        historyValid: this.historyValid,
        width: this.width,
        height: this.height,
        ...this.frameInfo,
      }); /*geofx-control*/
    gilFrame(this, f);
    d.queue.writeBuffer(this.frameBuffer, 0, f.f32);
    const enc = d.createCommandEncoder({ label: 'frame' });
    const fr = {
      t,
      dt,
      cam,
      frame: f,
      index: this.frameIndex,
      historyValid: this.historyValid,
      width: this.width,
      height: this.height,
      ...this.frameInfo,
    };
    this.currentFrame = fr;
    live = this.live = __speedGate(this, live, enc, fr);
    for (const m of live) {
      if (m.constructor.id === 'sky' && this.look) {
        const K = f.views.keyColor,
          keep = K.slice(0, 3),
          base = this.look.skyKey;
        if (base) {
          K[0] = base[0] * this.look.skyGain;
          K[1] = base[1] * this.look.skyGain;
          K[2] = base[2] * this.look.skyGain;
          this.envDirty ||= this._skyG !== this.look.skyGain;
          this._skyG = this.look.skyGain;
        }
        m.prepare?.(enc, fr);
        K.set(keep);
      } else m.prepare?.(enc, fr);
    }
    if (this.dynamic.list.length) this.dynamic.prepare(enc, fr);
    if (this.envDirty || live.some((m) => m.envEveryFrame)) {
      for (const m of live)
        if (m.renderEnv) {
          m.renderEnv(enc, fr, this.envLight);
        }
      this.envLight.update(enc);
      this.envDirty = false;
    }
    this.renderShadows(enc, fr);
    let pass = enc.beginRenderPass({
      label: 'opaque',
      colorAttachments: [
        { view: this.views.color, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        { view: this.views.velocity, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
      depthStencilAttachment: {
        view: this.views.depth,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
        depthClearValue: 0,
      },
    });
    pass.setBindGroup(0, this.globalBG);
    pass.setBindGroup(1, this.emptyBG);
    pass.setBindGroup(2, this.emptyBG);
    pass.setBindGroup(3, this.sharedSvc.bindGroup);
    for (const m of live)
      if (m.drawOpaque) {
        this.resetGroups(pass, false);
        m.drawOpaque(pass, fr);
      }
    for (const m of live)
      if (m.drawSky) {
        this.resetGroups(pass, false);
        m.drawSky(pass, fr);
      }
    pass.end();
    enc.copyTextureToTexture({ texture: this.targets.color }, { texture: this.targets.colorCopy }, [
      this.width,
      this.height,
    ]);
    enc.copyTextureToTexture({ texture: this.targets.depth }, { texture: this.targets.depthCopy }, [
      this.width,
      this.height,
    ]);
    if (live.some((m) => m.drawWater)) {
      pass = enc.beginRenderPass({
        label: 'water',
        colorAttachments: [
          { view: this.views.color, loadOp: 'load', storeOp: 'store' },
          { view: this.views.velocity, loadOp: 'load', storeOp: 'store' },
        ],
        depthStencilAttachment: { view: this.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      pass.setBindGroup(0, this.globalBG);
      pass.setBindGroup(1, this.sceneInputBG);
      pass.setBindGroup(2, this.emptyBG);
      pass.setBindGroup(3, this.sharedSvc.bindGroup);
      for (const m of live)
        if (m.drawWater) {
          this.resetGroups(pass, true);
          m.drawWater(pass, fr);
        }
      pass.end();
      enc.copyTextureToTexture({ texture: this.targets.depth }, { texture: this.targets.depthCopy }, [
        this.width,
        this.height,
      ]);
      enc.copyTextureToTexture({ texture: this.targets.color }, { texture: this.targets.colorCopy }, [
        this.width,
        this.height,
      ]);
    }
    for (const m of live) if (!this.particlesHidden(m)) m.drawVolume?.(enc, fr, this);
    const drawsT = (m) => m.drawTransparent && !this.particlesHidden(m) && !idleTransparent(this, m, fr);
    if (live.some(drawsT)) {
      pass = enc.beginRenderPass({
        label: 'transparent',
        colorAttachments: [
          { view: this.views.color, loadOp: 'load', storeOp: 'store' },
          { view: this.views.velocity, loadOp: 'load', storeOp: 'store' },
        ],
        depthStencilAttachment: { view: this.views.depth, depthReadOnly: true },
      });
      pass.setBindGroup(0, this.globalBG);
      pass.setBindGroup(1, this.sceneInputBG);
      pass.setBindGroup(2, this.emptyBG);
      pass.setBindGroup(3, this.sharedSvc.bindGroup);
      for (const m of live)
        if (drawsT(m)) {
          this.resetGroups(pass, true);
          m.drawTransparent(pass, fr);
        }
      pass.end();
    }
    for (const m of live) if (!this.particlesHidden(m)) m.drawPostTransparent?.(enc, fr, this);
    let resolved = this.post.runTAA(enc, this.views.color, this.views.velocity, this.views.depth, fr);
    this.resolvedTex = null;
    const up = this.post.up.on ? this.post.up : null;
    let meter = resolved;
    if (up) {
      const mods = this.skipPostTAA
        ? []
        : live.filter((m) => m.drawPostTAA && !this.particlesHidden(m) && !idlePostTAA(this, m, fr));
      let lo = null;
      if (mods.length) {
        lo = meter = up.down(enc);
        for (const m of mods) {
          const r = m.drawPostTAA(enc, lo, fr, this);
          if (r) lo = meter = r;
        }
      }
      resolved = up.transfer(enc, lo);
    } else
      for (const m of live)
        if (m.drawPostTAA && !this.skipPostTAA && !this.particlesHidden(m)) {
          const r = m.drawPostTAA(enc, resolved, fr, this);
          if (r && r !== resolved) {
            resolved = meter = r;
            this.resolvedTex = m.postTAATexture || null;
          }
        }
    const lensed = this.post.lens.run(enc, resolved, fr);
    if (lensed !== resolved) {
      resolved = lensed;
      if (!up) {
        this.resolvedTex = this.post.lens.tex.out;
        meter = lensed;
      }
    }
    this.resolvedView = resolved;
    this.post.runExposure(
      enc,
      meter,
      this.exposureDtOverride ?? Math.max(dt, 1 / 60),
      !this.historyValid && this.resetExposure,
    );
    this.resetExposure = false;
    const bloom = this.post.runBloom(enc, meter);
    this.post.evo.run(enc, resolved);
    const outView = this.captureTarget
      ? this.captureTarget.createView()
      : this.context.getCurrentTexture().createView();
    const outFormat = this.captureTarget ? this.captureTarget.format : this.canvasFormat;
    this.post.runFinal(enc, resolved, bloom, outView, outFormat, this.outW, this.outH, this.frameIndex, this.fade ?? 1);
    d.queue.submit([enc.finish()]);
    this.prevViewProjNJ = viewProjNJ;
    this.historyValid = true;
    this.frameIndex++;
    if (this.geofxControl) this.geofxControl.after(); /*geofx-control*/
  }
  updateShadowMatrices(f) {
    const focus = this.shadowFocus || { center: [0, 20, 0], radius: 90 };
    const L = Array.from(f.views.keyDir.slice(0, 3));
    const c = focus.center,
      r = focus.radius;
    const eye = M.mad(c, L, r * 2);
    const up = Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    const v = M.lookAt(eye, c, up);
    const p = M.orthoRev(-r, r, -r, r, 0.1, r * 4);
    const mat = M.mul(p, v);
    f.set('keyShadowMat', mat);
    f.views.shadowParams[0] = (2 * r) / this.keyShadowSize;
    const o = Array.from(f.views.beamOrigin.slice(0, 3));
    const outer = Math.acos(M.clamp(f.views.beamDir0[3], -1, 1));
    const fov = Math.min(2.6, outer * 2 * 3.0 + 0.1);
    for (let i = 0; i < 2; i++) {
      const dir = Array.from(f.views['beamDir' + i].slice(0, 3));
      const up2 = Math.abs(dir[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
      const bv = M.lookAt(o, M.add(o, dir), up2);
      const bp = M.perspectiveRev(fov, 1, 0.5, f.views.beamColor[3] || 500);
      f.set('beamShadowMat' + i, M.mul(bp, bv));
    }
    f.views.shadowParams[1] = 0.5;
    f.views.shadowParams[2] = f.views.beamColor[3] || 500;
  }
  renderShadows(enc, fr) {
    let casters = (this.hidden.size ? this.modules.filter((m) => !this.hidden.has(modId(m))) : this.modules).filter(
      (m) => m.drawShadow,
    );
    const dyn = this.modules.filter((m) => m.dynamicShadow && m.drawShadow && !this.hidden.has(modId(m)));
    const moving = dyn.length > 0 || (this.dynamic.list.length > 0 && this.dynamic.anyCaster());
    if (dyn.length) casters = casters.filter((m) => !dyn.includes(m));
    if (!casters.length && !moving) return;
    if (this._hadMoving && !moving) this.budget.cache.mat = null;
    const f = this.frame,
      N = this.keyShadowSize,
      keyOn = f.views.keyDir[3] > 0.5;
    const views = [];
    const drawStatic = keyOn && !this.budget.reuseKeyShadow(fr, casters);
    if (moving && keyOn && !this.keyStatic)
      this.keyStatic = this.device.createTexture({
        label: 'keyShadowStatic',
        size: [N, N],
        format: DEPTH_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
      });
    if (moving && !this._hadMoving && keyOn && !drawStatic)
      enc.copyTextureToTexture({ texture: this.keyShadow }, { texture: this.keyStatic }, [N, N]);
    this._hadMoving = moving && keyOn;
    if (drawStatic)
      views.push({
        mat: f.views.keyShadowMat,
        view: (moving ? this.keyStatic : this.keyShadow).createView(),
        idx: 0,
        stat: true,
        mov: false,
      });
    if (moving && keyOn)
      views.push({
        mat: f.views.keyShadowMat,
        view: this.keyShadow.createView(),
        idx: 0,
        stat: false,
        mov: true,
        copy: true,
      });
    if (f.views.beamOrigin[3] > 0) {
      for (let i = 0; i < 2; i++)
        views.push({
          mat: f.views['beamShadowMat' + i],
          view: this.beamShadow.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
          idx: 1 + i,
          stat: true,
          mov: moving,
        });
    }
    const vb = new Float32Array(64 * views.length);
    views.forEach((v, i) => {
      vb.set(v.mat, i * 64);
      v.offset = i * 256;
    });
    if (views.length) this.device.queue.writeBuffer(this.viewBuffer, 0, vb);
    for (const v of views) {
      if (v.copy) enc.copyTextureToTexture({ texture: this.keyStatic }, { texture: this.keyShadow }, [N, N]);
      const pass = enc.beginRenderPass({
        label: 'shadow' + v.idx,
        colorAttachments: [],
        depthStencilAttachment: {
          view: v.view,
          depthLoadOp: v.copy ? 'load' : 'clear',
          depthStoreOp: 'store',
          depthClearValue: 0,
        },
      });
      pass.setBindGroup(0, this.globalBGShadowPass);
      pass.setBindGroup(1, this.viewBG, [v.offset]);
      if (v.stat) for (const m of casters) m.drawShadow(pass, fr, v.idx);
      if (v.mov) {
        pass.setBindGroup(1, this.viewBG, [v.offset]);
        this.dynamic.drawShadow(pass);
        for (const m of dyn) {
          pass.setBindGroup(1, this.viewBG, [v.offset]);
          m.drawShadow(pass, fr, v.idx);
        }
      }
      pass.end();
    }
  }
  resizeModule(m, w, h) {
    this.budget.tune(m);
    m.resize?.(w, h);
  }
  invalidateHistory() {
    this.historyValid = false;
    this.post.resetHistory = true;
  }
  particlesHidden(m) {
    return !!this.skipParticles && m.constructor.id === 'spray';
  }
  dispose() {
    for (const s of this.sims.values()) s.dispose?.();
    for (const m of this.modules) m.dispose?.();
    this.device.destroy();
  }
}

Engine.prototype.captureRGBA = async function () {
  const d = this.device;
  const w = this.outW,
    h = this.outH;
  if (!this.readTex || this.readTex.width !== w || this.readTex.height !== h) {
    this.readTex?.destroy();
    this.readTex = d.createTexture({
      size: [w, h],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const bpr = Math.ceil((w * 4) / 256) * 256;
    this.readBuf?.destroy();
    this.readBuf = d.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    this.readBpr = bpr;
  }
  const enc = d.createCommandEncoder();
  const resolved = this.resolvedView || this.post.histViews[this.post.histIdx];
  this.post.runFinal(
    enc,
    resolved,
    this.post.bloom[0].view,
    this.readTex.createView(),
    'rgba8unorm',
    w,
    h,
    this.frameIndex - 1,
    this.fade ?? 1,
  );
  enc.copyTextureToBuffer({ texture: this.readTex }, { buffer: this.readBuf, bytesPerRow: this.readBpr }, [w, h]);
  d.queue.submit([enc.finish()]);
  await this.readBuf.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(this.readBuf.getMappedRange());
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(src.subarray(y * this.readBpr, y * this.readBpr + w * 4), y * w * 4);
  this.readBuf.unmap();
  return out;
};
