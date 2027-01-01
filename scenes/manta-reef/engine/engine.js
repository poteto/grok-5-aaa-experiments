import {
  createDevice,
  uniformBuffer,
  shaderModule,
  VERTEX_LAYOUT,
  VERTEX_STRUCT_WGSL,
  FULLSCREEN_VS,
  createBuffer,
  storageBuffer,
} from './gpu.js';
import { FRAME_WGSL, NOISE_WGSL, SHADOW_WGSL, DEFAULT_LIGHTING_WGSL, BRDF_WGSL } from './shaders.js';
import { PostChain } from './post.js';
import { ShadowCache, CACHE_Z, notePipeline, exclude } from './shadowcache.js';
import { createProfiler } from './profiler.js';
import { installVertexShade } from './xtr-vertexshade.js';
import { setXtrfx, fxOn } from './xtr-switches.js';
import * as M from './math.js';
import { makeRng, makeNoise, hashString } from './rng.js';

export const HDR_FORMAT = 'rgba16float';
export const DEPTH_FORMAT = 'depth32float';
export const SHADOW_FORMAT = 'depth32float';

export const SHADOW_VIEW_WGSL = `
struct ShadowView { viewProj: mat4x4f, cascade: vec4f }; //
@group(0) @binding(0) var<uniform> shadowView: ShadowView;
`;

export class Engine {
  static async create(canvas, options = {}) {
    const e = new Engine();
    await e.init(canvas, options);
    return e;
  }
  async init(canvas, options) {
    this.canvas = canvas;
    this.options = options;
    this.seed = (options.seed ?? 1) >>> 0;
    const { device, adapter, features } = await createDevice();
    this.device = device;
    this.adapter = adapter;
    this.features = features;
    this.context = canvas.getContext('webgpu');
    this.outFormat = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device, format: this.outFormat, alphaMode: 'opaque' });
    this.sampleCount = options.msaa ?? 4;
    this.modules = [];
    this.updaters = [];
    this.splitOpaque = options.splitOpaque ?? true;
    this.afterShadowHooks = [];
    this.time = 0;
    this.duration = 30;
    this.frameIndex = 0;
    this.width = canvas.width;
    this.height = canvas.height;
    this.cameraOverride = null;
    this.camera = { position: [0, -8, 10], target: [0, -8, 0], fovY: 50 };
    this.sun = { dirAir: M.norm([0.3, 0.9, 0.2]), color: [1.0, 0.96, 0.9], intensity: 6.0 };
    this.waterParams = new Float32Array(32);
    this.surge = [0, 0, 0, 0];
    this.shadow = { size: 2048, split: 14, far: 60, enabled: true, center: null, cache: options.shadowCache ?? true };
    this.lightingWGSL = DEFAULT_LIGHTING_WGSL;
    this.lightBGL = device.createBindGroupLayout({ entries: [], label: 'emptyLight' });
    this.lightBG = device.createBindGroup({ layout: this.lightBGL, entries: [] });
    this.frameUB = uniformBuffer(device, 1024, 'frame');
    this.frameData = new Float32Array(256);
    this.lookData = this.frameData.subarray(200, 256);
    this.sharedChunks = new Map();
    this.slotLook = [];
    this.look = null;
    this.history = { prev: null, index: 0, dirty: true };
    this.samplers = {
      linearClamp: device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'clamp-to-edge',
        addressModeV: 'clamp-to-edge',
        addressModeW: 'clamp-to-edge',
      }),
      linearRepeat: device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        addressModeW: 'repeat',
        maxAnisotropy: 8,
      }),
      shadow: device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }),
    };
    this.frameBGL = device.createBindGroupLayout({
      label: 'frameBGL',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform' },
        },
        {
          binding: 1,
          visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX,
          texture: { sampleType: 'depth', viewDimension: '2d-array' },
        },
        {
          binding: 2,
          visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX,
          sampler: { type: 'comparison' },
        },
        {
          binding: 3,
          visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX,
          sampler: { type: 'filtering' },
        },
        {
          binding: 4,
          visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX,
          sampler: { type: 'filtering' },
        },
      ],
    });
    this.shadowViewBGL = device.createBindGroupLayout({
      label: 'shadowViewBGL',
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      ],
    });
    this.shadowViewUBs = [0, 1].map((i) => uniformBuffer(device, 80, 'shadowView' + i));
    this.shadowViewBGs = this.shadowViewUBs.map((b) =>
      device.createBindGroup({ layout: this.shadowViewBGL, entries: [{ binding: 0, resource: { buffer: b } }] }),
    );
    this.post = new PostChain(device, this.outFormat, HDR_FORMAT);
    this.stats = { fps: 0, frameMs: 0, loadMs: 0, cpuMs: 0 };
    this.errors = [];
    this.profiler = createProfiler(device, !!options.profile);
    this.createShadowTargets();
    this.xtrfx = setXtrfx(
      options.xtrfx ?? (globalThis.location?.search ? new URLSearchParams(location.search).get('xtrfx') : null),
    );
    this.depthResolve = this.createDepthResolve();
    this.vshade = installVertexShade(this, { on: fxOn('vertexShade'), ...(options.vertexShade || {}) });
  }
  rng(name) {
    return makeRng(hashString(name) ^ Math.imul(this.seed, 0x9e3779b1));
  }
  noise(name) {
    return makeNoise(hashString(name) ^ Math.imul(this.seed, 0x85ebca6b));
  }
  setSun(dirAir, color, intensity) {
    this.sun.dirAir = M.norm(dirAir);
    if (color) this.sun.color = color;
    if (intensity !== undefined) this.sun.intensity = intensity;
  }
  sunDirWater() {
    const d = this.sun.dirAir;
    const eta = 1 / 1.333;
    const cosi = d[1];
    const k = 1 - eta * eta * (1 - cosi * cosi);
    const x = d[0] * eta,
      z = d[2] * eta;
    const y = Math.sqrt(Math.max(k, 0));
    return M.norm([x, y, z]);
  }
  setLighting({ wgsl, bindGroupLayout, bindGroup }) {
    if (wgsl) this.lightingWGSL = wgsl;
    if (bindGroupLayout) this.lightBGL = bindGroupLayout;
    if (bindGroup) this.lightBG = bindGroup;
  }
  addSharedWGSL(name, code) {
    if (code) this.sharedChunks.set(name, '\n// ' + name + '\n' + code + '\n');
    else this.sharedChunks.delete(name);
  }
  lookSlot({ name, about = '', min, max, default: def, log = false, owner }) {
    const i = this.slotLook.length;
    if (i >= 56) throw new Error('out of look slots');
    if (!/^[A-Za-z_]\w*$/.test(name)) throw new Error(`look slot name ${name} is not a WGSL identifier`);
    this.lookData[i] = def;
    this.slotLook.push({
      name,
      about,
      min,
      max,
      default: def,
      log,
      owner,
      set: (v) => {
        this.lookData[i] = v;
      },
    });
    this.addSharedWGSL('slot.' + name, `fn ${name}() -> f32 { return frame.look[${i >> 2}].${'xyzw'[i & 3]}; }`);
  }
  resetHistory() {
    this.history.dirty = true;
  }
  trackHistory(state) {
    const h = this.history,
      p = h.prev,
      cam = this.camera,
      shot = this.shotIndex?.(this.time, !!this.cameraIsOverride) ?? 0;
    let reset = h.dirty || !p;
    if (!reset) {
      let d = this.time - p.time;
      if (d < 0 && this.time + this.duration - p.time < 0.25 && this.loops !== false) d += this.duration;
      const move = Math.hypot(cam.position[0] - p.pos[0], cam.position[1] - p.pos[1], cam.position[2] - p.pos[2]);
      reset = d < 0 || d > 0.25 || shot !== p.shot || move > 3 || p.w !== this.width || p.h !== this.height;
    }
    h.index = reset ? 0 : h.index + 1;
    h.dirty = false;
    h.prev = { time: this.time, pos: [...cam.position], shot, w: this.width, h: this.height };
    state.reset = reset;
    state.historyIndex = h.index;
    state.shot = shot;
    state.prevViewProj = reset ? null : this.viewProj;
  }
  sharedWGSL() {
    return (
      FRAME_WGSL +
      NOISE_WGSL +
      SHADOW_WGSL +
      this.lightingWGSL +
      BRDF_WGSL +
      VERTEX_STRUCT_WGSL +
      (this.sharedChunks.size ? [...this.sharedChunks.values()].join('') : '')
    );
  }
  createPipeline(desc) {
    const {
      label = 'pipe',
      wgsl,
      vertex = 'vs',
      fragment = 'fs',
      buffers = [VERTEX_LAYOUT],
      bindGroupLayouts = [],
      cullMode = 'back',
      transparent = false,
      blend = null,
      depthWrite,
      depthCompare,
      topology = 'triangle-list',
      constants,
      unclippedDepth = false,
      extraTargets = [],
    } = desc;
    const module = shaderModule(this.device, this.sharedWGSL() + '\n' + wgsl, label);
    const layout = this.device.createPipelineLayout({
      bindGroupLayouts: [this.frameBGL, this.lightBGL, ...bindGroupLayouts],
    });
    const premul = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    };
    const target = { format: HDR_FORMAT };
    if (transparent) target.blend = blend || premul;
    else if (blend) target.blend = blend;
    const p = {
      label,
      layout,
      vertex: { module, entryPoint: vertex, buffers, constants },
      fragment: fragment ? { module, entryPoint: fragment, targets: [target, ...extraTargets], constants } : undefined,
      primitive: {
        topology,
        cullMode,
        frontFace: 'ccw',
        unclippedDepth: unclippedDepth && this.features.has('depth-clip-control'),
      },
      depthStencil: {
        format: DEPTH_FORMAT,
        depthWriteEnabled: depthWrite ?? !transparent,
        depthCompare: depthCompare || 'greater-equal',
      },
      multisample: { count: transparent ? 1 : this.sampleCount },
    };
    if (!fragment) delete p.fragment;
    const pipe = this.device.createRenderPipeline(p);
    if (this.vshade && fragment && !desc.perVertex)
      this.vshade.note(pipe, desc, (q) => this.createPipeline({ ...q, perVertex: true }));
    return pipe;
  }
  createShadowPipeline(desc) {
    const {
      label = 'shadow',
      wgsl,
      vertex = 'vsShadow',
      fragment,
      buffers = [VERTEX_LAYOUT],
      bindGroupLayouts = [],
      cullMode = 'none',
      constants,
    } = desc;
    const module = shaderModule(this.device, SHADOW_VIEW_WGSL + NOISE_WGSL + VERTEX_STRUCT_WGSL + '\n' + wgsl, label);
    const layout = this.device.createPipelineLayout({ bindGroupLayouts: [this.shadowViewBGL, ...bindGroupLayouts] });
    const p = {
      label,
      layout,
      vertex: { module, entryPoint: vertex, buffers, constants },
      primitive: { topology: 'triangle-list', cullMode, frontFace: 'ccw' },
      depthStencil: {
        format: SHADOW_FORMAT,
        depthWriteEnabled: true,
        depthCompare: 'less-equal',
        depthBias: 2,
        depthBiasSlopeScale: 1.5,
      },
    };
    if (fragment) p.fragment = { module, entryPoint: fragment, targets: [], constants };
    return notePipeline(this.device.createRenderPipeline(p), desc);
  }
  defaultShadowPipeline() {
    if (!this._defShadow) {
      this._defShadow = this.createShadowPipeline({
        label: 'shadow.static',
        wgsl: `@vertex fn vsShadow(v: VIn) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(v.pos, 1.0); }`,
      });
    }
    return this._defShadow;
  }
  invalidateStaticShadows() {
    this.shadowCache?.refresh();
  }
  cachesShadow(part) {
    return !!this.shadowCache?.active && this.shadowCache.holds(part);
  }
  excludeStaticShadow(x) {
    exclude(x);
  }
  add(module) {
    this.modules.push(module);
    if (this.vshade && module.parts?.corals) this.vshade.wrap(module.parts.corals);
    return module;
  }
  createShadowTargets() {
    const s = this.shadow.size;
    this.shadowTex?.destroy();
    this.shadowCache?.dispose();
    this.shadowCache = this.shadow.cache ? new ShadowCache(this, s, SHADOW_FORMAT) : null;
    this.shadowTex = this.device.createTexture({
      size: [s, s, 2],
      format: SHADOW_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      label: 'shadowMap',
    });
    this.shadowLayerViews = [0, 1].map((i) =>
      this.shadowTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
    );
    this.frameBG = this.device.createBindGroup({
      layout: this.frameBGL,
      entries: [
        { binding: 0, resource: { buffer: this.frameUB } },
        { binding: 1, resource: this.shadowTex.createView({ dimension: '2d-array' }) },
        { binding: 2, resource: this.samplers.shadow },
        { binding: 3, resource: this.samplers.linearClamp },
        { binding: 4, resource: this.samplers.linearRepeat },
      ],
    });
  }
  createDepthResolve() {
    const ms = this.sampleCount > 1;
    const code =
      FULLSCREEN_VS +
      (ms && !(fxOn('edgeBlend') && this.sampleCount === 4)
        ? `@group(0) @binding(0) var d: texture_depth_multisampled_2d;
      @fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 { return textureLoad(d, vec2i(i.pos.xy), 0); }`
        : ms
          ? `@group(0) @binding(0) var d: texture_depth_multisampled_2d;
      @fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 {
        let p = vec2i(i.pos.xy); let a = textureLoad(d, p, 0);
        //
        if (a > 0.0) { return a; }
        return max(max(textureLoad(d, p, 1), textureLoad(d, p, 2)), textureLoad(d, p, 3));
      }`
          : `@group(0) @binding(0) var d: texture_depth_2d;
      @fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 { return textureLoad(d, vec2i(i.pos.xy), 0); }`);
    const mod = shaderModule(this.device, code, 'depthResolve');
    return this.device.createRenderPipeline({
      label: 'depthResolve',
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vsFull' },
      fragment: { module: mod, entryPoint: 'fs', targets: [] },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'always' },
    });
  }
  resize(width, height) {
    width = Math.max(1, Math.floor(width));
    height = Math.max(1, Math.floor(height));
    if (this.targets && width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;
    if (this.targets) for (const t of Object.values(this.targets)) t.tex?.destroy?.();
    const d = this.device;
    const mk = (format, usage, sampleCount = 1, label) => {
      const tex = d.createTexture({ size: [width, height], format, usage, sampleCount, label });
      return { tex, view: tex.createView() };
    };
    const T = {};
    T.hdr = mk(
      HDR_FORMAT,
      GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_SRC |
        GPUTextureUsage.COPY_DST,
      1,
      'hdr',
    );
    T.hdr2 = mk(
      HDR_FORMAT,
      GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_SRC |
        GPUTextureUsage.COPY_DST,
      1,
      'hdr2',
    );
    T.depth = mk(
      DEPTH_FORMAT,
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      1,
      'depth',
    );
    if (this.sampleCount > 1) {
      T.hdrMS = mk(HDR_FORMAT, GPUTextureUsage.RENDER_ATTACHMENT, this.sampleCount, 'hdrMS');
      T.depthMS = mk(
        DEPTH_FORMAT,
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        this.sampleCount,
        'depthMS',
      );
    }
    this.targets = T;
    this.depthResolveBG = d.createBindGroup({
      layout: this.depthResolve.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: (T.depthMS || T.depth).view }],
    });
    if (this.sampleCount === 1) {
      T.depthCopy = mk(
        DEPTH_FORMAT,
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
        1,
        'depthCopy',
      );
    }
    this.post.resize(width, height, T.hdr.view);
    for (const m of this.modules) m.resize?.(width, height, T);
  }
  setCamera(cam) {
    this.camera = cam;
  }
  computeShadowMatrices() {
    const L = this.sunDirWater();
    const cam = this.camera;
    const fwd = M.norm(M.sub(cam.target, cam.position));
    const aspect = this.width / this.height;
    const tanH = Math.tan((M.clamp(cam.fovY, 10, 120) * Math.PI) / 360);
    const out = [];
    const ranges = [
      [0.1, this.shadow.split],
      [this.shadow.split * 0.8, this.shadow.far],
    ];
    for (let c = 0; c < 2; c++) {
      const [n, f] = ranges[c];
      const k = Math.sqrt(1 + tanH * tanH * (1 + aspect * aspect));
      let center, radius;
      if (this.shadow.center && c === 1) {
        center = this.shadow.center;
        radius = this.shadow.radius || f;
      } else {
        const mid = (n + f) / 2;
        center = M.madd(cam.position, fwd, mid);
        radius = Math.max(
          Math.hypot(f - mid, f * tanH * Math.sqrt(1 + aspect * aspect)),
          Math.hypot(mid - n, n * tanH * Math.sqrt(1 + aspect * aspect)),
        );
        radius = Math.min(radius, f * k);
      }
      radius = Math.ceil(radius * 4) / 4;
      const up = Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
      const view = M.lookAt(M.scale(L, 200), [0, 0, 0], up);
      const texel = (2 * radius) / this.shadow.size;
      const vc = M.transformPoint(view, center);
      const gx = Math.round(vc[0] / texel),
        gy = Math.round(vc[1] / texel);
      const cx = gx * texel,
        cy = gy * texel;
      const zs = this.shadowCache?.active ? CACHE_Z : 0;
      const cz = zs ? Math.round(vc[2] / (2 * zs)) * 2 * zs : Math.round(vc[2]);
      const near = -cz - radius - 40 - zs,
        far = -cz + radius + 40 + zs;
      const proj = M.ortho(cx - radius, cx + radius, cy - radius, cy + radius, near, far);
      out.push({
        mat: M.mul(proj, view),
        texel,
        depthRange: far - near,
        grid: { x: gx, y: gy, radius, z: cz, near, far, view, key: L.join() },
      });
    }
    return out;
  }
  packFrame(dt) {
    const cam = this.camera;
    const aspect = this.width / this.height;
    const near = 0.05;
    const view = M.lookAt(cam.position, cam.target, cam.up || [0, 1, 0]);
    const proj = M.perspectiveReversedZ((cam.fovY * Math.PI) / 180, aspect, near);
    const viewProj = M.mul(proj, view);
    const invViewProj = M.invert(viewProj);
    const shadows = this.computeShadowMatrices();
    this.shadowMats = shadows;
    const f = this.frameData;
    let o = 0;
    const put = (arr) => {
      f.set(arr, o);
      o += arr.length;
    };
    put(view);
    put(proj);
    put(viewProj);
    put(invViewProj);
    put(M.invert(view));
    put(M.invert(proj));
    put(shadows[0].mat);
    put(shadows[1].mat);
    const fwd = M.norm(M.sub(cam.target, cam.position));
    put([cam.position[0], cam.position[1], cam.position[2], this.time]);
    put([fwd[0], fwd[1], fwd[2], (this.time / this.duration) % 1]);
    const sw = this.sunDirWater();
    put([sw[0], sw[1], sw[2], this.sun.intensity]);
    put([this.sun.dirAir[0], this.sun.dirAir[1], this.sun.dirAir[2], this.post.settings.exposure]);
    put([this.sun.color[0], this.sun.color[1], this.sun.color[2], this.frameIndex]);
    put([this.width, this.height, 1 / this.width, 1 / this.height]);
    put([this.duration, dt, near, this.seed % 1000]);
    put(this.surge);
    put([this.shadow.split, shadows[0].texel, shadows[1].texel, this.shadow.enabled ? 1 : 0]);
    put(this.waterParams);
    put([0, 0, 0, 0]);
    this.device.queue.writeBuffer(this.frameUB, 0, f, 0, this.slotLook.length ? 256 : o);
    for (let c = 0; c < 2; c++) {
      const d = new Float32Array(20);
      d.set(shadows[c].mat, 0);
      d[16] = c;
      d[17] = shadows[c].texel;
      d[18] = this.time;
      d[19] = (this.time / this.duration) % 1;
      this.device.queue.writeBuffer(this.shadowViewUBs[c], 0, d);
    }
    this.viewProj = viewProj;
    this.invViewProj = invViewProj;
    this.view = view;
    this.proj = proj;
  }
  renderFrame(dt = 1 / 60) {
    const t0 = performance.now();
    if (!this.targets) this.resize(this.width, this.height);
    const enc = this.device.createCommandEncoder({ label: 'frame' });
    const state = { time: this.time, dt, camera: this.camera, engine: this, frameIndex: this.frameIndex };
    const P = this.profiler,
      timed = P ? P.begin(enc) : false;
    this.trackHistory(state);
    for (const u of this.updaters) u(state);
    if (P) {
      for (const m of this.modules)
        if (m.preUpdate) {
          P.cpuBegin(m.name);
          m.preUpdate(state);
          P.cpuEnd();
        }
    } else for (const m of this.modules) m.preUpdate?.(state);
    const each = (hook, arg, label) => {
      for (const m of this.modules)
        if (m[hook]) {
          P.scope(m.name + '.' + label);
          m[hook](enc, arg, state);
        }
    };
    this.shadowCache?.begin(this.modules);
    this.packFrame(dt);
    if (P) {
      for (const m of this.modules)
        if (m.update) {
          P.scope(m.name + '.update');
          m.update(enc, state);
        }
      P.scope('shadows');
    } else for (const m of this.modules) m.update?.(enc, state);
    if (this.shadow.enabled) {
      const cache = this.shadowCache?.active ? this.shadowCache : null;
      cache?.update(enc, this.shadowMats, state);
      for (let c = 0; c < 2; c++) {
        const pass = enc.beginRenderPass({
          label: 'shadow' + c,
          colorAttachments: [],
          depthStencilAttachment: {
            view: this.shadowLayerViews[c],
            depthClearValue: 1,
            depthLoadOp: 'clear',
            depthStoreOp: 'store',
          },
        });
        if (cache?.live.length) cache.copy(pass, c);
        pass.setBindGroup(0, this.shadowViewBGs[c]);
        for (const m of this.modules)
          if (m.drawStaticShadow && !cache?.holds(cache.legacy.get(m))) m.drawStaticShadow(pass, c, state);
        for (const m of this.modules) if (!(cache && m.staticCaster && cache.holds(m))) m.drawShadow?.(pass, c, state);
        pass.end();
      }
    }
    if (P) P.scope('afterShadow');
    for (const h of this.afterShadowHooks) h(enc, state);
    const lead = this.modules.findIndex((m) => m.drawOpaque),
      cut = this.modules.findIndex((m) => m.afterShadow);
    const split = this.splitOpaque && lead >= 0 && cut > lead ? cut : 0;
    const afterShadow = () => {
      if (P) {
        for (const m of this.modules)
          if (m.afterShadow) {
            P.scope(m.name + '.afterShadow');
            m.afterShadow(enc, state);
          }
        P.scope('opaque');
      } else for (const m of this.modules) m.afterShadow?.(enc, state);
    };
    if (!split) afterShadow();
    const T = this.targets;
    const ms = this.sampleCount > 1;
    const clear = this.coverageResolve && ms ? [0, 0, 0, 0] : this.clearColor || [0, 0, 0, 1];
    const first = this.oddSwaps ? T.hdr2 : T.hdr;
    const colorAtt = ms
      ? { view: T.hdrMS.view, resolveTarget: first.view, clearValue: clear, loadOp: 'clear', storeOp: 'discard' }
      : { view: first.view, clearValue: clear, loadOp: 'clear', storeOp: 'store' };
    const depthAtt = {
      view: (ms ? T.depthMS : T.depth).view,
      depthClearValue: 0,
      depthLoadOp: 'clear',
      depthStoreOp: 'store',
    };
    const opaques = (att, depth, from, to) => {
      const p = enc.beginRenderPass({ label: 'opaque', colorAttachments: [att], depthStencilAttachment: depth });
      p.setBindGroup(0, this.frameBG);
      p.setBindGroup(1, this.lightBG);
      for (let i = from; i < to; i++) this.modules[i].drawOpaque?.(p, state);
      p.end();
    };
    if (split) {
      if (P) P.scope('opaque');
      opaques({ view: colorAtt.view, clearValue: clear, loadOp: 'clear', storeOp: 'store' }, depthAtt, 0, split);
      afterShadow();
      opaques({ ...colorAtt, loadOp: 'load' }, { ...depthAtt, depthLoadOp: 'load' }, split, this.modules.length);
    } else opaques(colorAtt, depthAtt, 0, this.modules.length);
    let pass;
    if (P) P.scope('depth');
    let depthView = T.depth.view;
    if (ms) {
      pass = enc.beginRenderPass({
        label: 'depthResolve',
        colorAttachments: [],
        depthStencilAttachment: { view: T.depth.view, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.depthResolve);
      pass.setBindGroup(0, this.depthResolveBG);
      pass.draw(3);
      pass.end();
    } else {
      pass = enc.beginRenderPass({
        label: 'depthCopy',
        colorAttachments: [],
        depthStencilAttachment: {
          view: T.depthCopy.view,
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setPipeline(this.depthResolve);
      pass.setBindGroup(0, this.depthResolveBG);
      pass.draw(3);
      pass.end();
      depthView = T.depthCopy.view;
    }
    const io = {
      hdr: first,
      hdr2: first === T.hdr ? T.hdr2 : T.hdr,
      depth: ms ? T.depth : T.depthCopy,
      depthView,
      width: this.width,
      height: this.height,
      swap: () => {
        const t = io.hdr;
        io.hdr = io.hdr2;
        io.hdr2 = t;
      },
    };
    if (P) {
      each('composite', io, 'composite');
      P.scope('transparent');
    } else for (const m of this.modules) m.composite?.(enc, io, state);
    const tpass = enc.beginRenderPass({
      label: 'transparent',
      colorAttachments: [{ view: io.hdr.view, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: io.depthView, depthReadOnly: true },
    });
    tpass.setBindGroup(0, this.frameBG);
    tpass.setBindGroup(1, this.lightBG);
    for (const m of this.modules) m.drawTransparent?.(tpass, state);
    tpass.end();
    if (P) each('afterTransparent', io, 'afterTransparent');
    else for (const m of this.modules) m.afterTransparent?.(enc, io, state);
    if (io.hdr !== T.hdr) {
      if (io.hdr === T.hdr2) this.oddSwaps = !this.oddSwaps;
      enc.copyTextureToTexture({ texture: io.hdr.tex }, { texture: T.hdr.tex }, [this.width, this.height]);
    }
    if (P) P.scope('post');
    this.post.render(enc, (this.offscreen || this.context.getCurrentTexture()).createView(), this.time);
    const done = timed ? P.end(enc) : null;
    this.device.queue.submit([enc.finish()]);
    if (done) done();
    this.frameIndex++;
    this.stats.cpuMs = performance.now() - t0;
  }
  async readDepth() {
    const T = this.targets;
    const src = this.sampleCount > 1 ? T.depth : T.depthCopy;
    const w = this.width,
      h = this.height;
    const bpr = Math.ceil((w * 4) / 256) * 256;
    const buf = this.device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: src.tex, aspect: 'depth-only' }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
    this.device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const raw = new Float32Array(buf.getMappedRange());
    const out = new Float32Array(w * h);
    const near = 0.05;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = raw[y * (bpr / 4) + x];
        out[y * w + x] = d > 0 ? near / d : 0;
      }
    buf.unmap();
    buf.destroy();
    return { width: w, height: h, data: out };
  }
  dispose() {
    for (const m of this.modules) m.dispose?.();
    this.device.destroy();
  }
}

export {
  M,
  createBuffer,
  storageBuffer,
  uniformBuffer,
  shaderModule,
  VERTEX_LAYOUT,
  VERTEX_STRUCT_WGSL,
  FULLSCREEN_VS,
  makeRng,
  makeNoise,
};
