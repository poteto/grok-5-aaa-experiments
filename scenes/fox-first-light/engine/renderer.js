import { installKey } from './keylight.js';
import { installWGSLShaker } from './wgsl_shake.js';
import { exInstall, exRun } from '../ext/core.js';
import { COMMON_WGSL, CASCADES, SHADOW_SIZE, FRAME_FLOATS } from './common.js';
import { lookAt, perspectiveRevInf, orthoRev, mul, invert, sub, norm, cross, dot, halton, clamp } from './math.js';
import { uniformBuffer, texture } from './gpu.js';

export const HDR_FORMAT = 'rgba16float';
export const VEL_FORMAT = 'rg16float';
export const NORMAL_FORMAT = 'rgba16float';
export const DEPTH_FORMAT = 'depth32float';

export const OPAQUE_TARGETS = [{ format: HDR_FORMAT }, { format: VEL_FORMAT }, { format: NORMAL_FORMAT }];
export const DEPTH_STATE = { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'greater' };

export const RAISED_LIMITS = {};

export const RENDER_SCALE = 1;

export class Renderer {
  static async create(canvas, opts = {}) {
    if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
    const adapter = await (Renderer.adapterP || navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }));
    Renderer.adapterP = null;
    if (!adapter) throw new Error('No WebGPU adapter.');
    const want = [
      'float32-filterable',
      'rg11b10ufloat-renderable',
      'timestamp-query',
      'shader-f16',
      'dual-source-blending',
    ];
    const limits = { ...RAISED_LIMITS, ...(opts.gpuLimits || {}) };
    for (const k in limits) limits[k] = Math.min(adapter.limits[k], limits[k]);
    const device = await adapter.requestDevice({
      requiredFeatures: want.filter((f) => adapter.features.has(f)),
      requiredLimits: limits,
    });
    device.lost.then((e) => {
      console.error('WebGPU device lost', e.message);
      globalThis.__foxErrors?.push('device lost: ' + e.message);
    });
    device.addEventListener('uncapturederror', (e) => {
      console.error('WebGPU error', e.error.message);
      globalThis.__foxErrors?.push(e.error.message);
    });
    const r = new Renderer(canvas, device, adapter, opts);
    r.raisedLimits = limits;
    return r;
  }
  constructor(canvas, device, adapter, opts) {
    this.canvas = canvas;
    this.device = device;
    this.adapter = adapter;
    this.opts = opts;
    this.context = canvas.getContext('webgpu');
    this.swapFormat = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device,
      format: this.swapFormat,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    });
    this.modules = [];
    this.frameIndex = 0;
    this.width = canvas.width;
    this.height = canvas.height;
    this.outW = this.width;
    this.outH = this.height;
    this.scale = clamp(opts.renderScale ?? RENDER_SCALE, 0.5, 1);
    this.frameData = new Float32Array(FRAME_FLOATS + 8192);
    this.frameBuf = uniformBuffer(device, (FRAME_FLOATS + 8192) * 4, 'frame');
    this.commonWGSL = COMMON_WGSL;
    installWGSLShaker(this);
    this.keyBinding = installKey(this);
    exInstall(this);
    this.linearSmp = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
    });
    this.repeatSmp = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
      maxAnisotropy: 8,
    });
    this.shadowSmp = device.createSampler({ compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' });
    this.shadowSize = opts.shadowSize || SHADOW_SIZE;
    this.shadowTex = device.createTexture({
      size: [this.shadowSize, this.shadowSize, CASCADES],
      format: DEPTH_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      label: 'shadowCascades',
    });
    this.shadowView = this.shadowTex.createView({ dimension: '2d-array' });
    this.shadowLayerViews = [...Array(CASCADES)].map((_, i) =>
      this.shadowTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
    );
    this.dummyShadow = device.createTexture({
      size: [1, 1, CASCADES],
      format: DEPTH_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.shadowPassBufs = [...Array(CASCADES)].map(() => uniformBuffer(device, 80, 'shadowPass'));
    this.skyCubeSize = 128;
    this.skyCube = device.createTexture({
      size: [this.skyCubeSize, this.skyCubeSize, 6],
      format: HDR_FORMAT,
      mipLevelCount: 8,
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.COPY_SRC,
      label: 'skyCube',
    });
    this.skyCubeView = this.skyCube.createView({ dimension: 'cube' });
    this.noiseTex = this.makeNoiseTexture();
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    this.frameLayout = device.createBindGroupLayout({
      label: 'frameLayout',
      entries: [
        { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
        { binding: 1, visibility: VF, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
        { binding: 2, visibility: VF, sampler: { type: 'comparison' } },
        { binding: 3, visibility: VF, sampler: { type: 'filtering' } },
        { binding: 4, visibility: VF, sampler: { type: 'filtering' } },
        { binding: 5, visibility: VF, texture: { sampleType: 'float', viewDimension: 'cube' } },
        { binding: 6, visibility: VF, texture: { sampleType: 'float', viewDimension: '2d' } },
        ...(this.exStore ? [{ binding: 8, visibility: VF, buffer: { type: 'read-only-storage' } }] : []),
        ...(this.keyBinding
          ? [
              {
                binding: this.keyBinding.binding,
                visibility: VF,
                texture: { sampleType: 'float', viewDimension: '2d' },
              },
            ]
          : []),
      ],
    });
    this.shadowPassLayout = device.createBindGroupLayout({
      label: 'shadowPassLayout',
      entries: [{ binding: 0, visibility: VF, buffer: { type: 'uniform' } }],
    });
    this.frameBG = this.makeFrameBG(this.shadowView, this.skyCubeView);
    this.frameBGNoShadow = this.makeFrameBG(this.dummyShadow.createView({ dimension: '2d-array' }), this.skyCubeView);
    this.dummyCube = device.createTexture({
      size: [1, 1, 6],
      format: HDR_FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    this.frameBGNoSky = this.makeFrameBG(
      this.dummyShadow.createView({ dimension: '2d-array' }),
      this.dummyCube.createView({ dimension: 'cube' }),
    );
    this.shadowPassBGs = this.shadowPassBufs.map((b) =>
      device.createBindGroup({ layout: this.shadowPassLayout, entries: [{ binding: 0, resource: { buffer: b } }] }),
    );
    this.settings = {
      near: 0.05,
      shadowDistance: 90,
      shadowSoftness: 1.6,
      cascadeLambda: 0.82,
      exposure: 1.0,
      fogDensity: 0.012,
      fogFalloff: 0.18,
      fogBase: 0.0,
      fogG: 0.72,
      fogAlbedo: [0.92, 0.95, 1.0],
      mist: 1.0,
      wind: [0.8, 0.6, 0.6],
      taa: true,
      jitter: true,
    };
    this.sun = { dir: norm([0.3, 0.12, -1]), color: [4.0, 2.6, 1.6], angularRadius: 0.0047 };
    this.sh = new Float32Array(36);
    this.prevViewProjNJ = null;
    this.historyValid = false;
    this.stages = {};
    this.gpuTimings = {};
  }
  makeFrameBG(shadowView, cubeView) {
    return this.device.createBindGroup({
      layout: this.frameLayout,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuf } },
        { binding: 1, resource: shadowView },
        { binding: 2, resource: this.shadowSmp },
        { binding: 3, resource: this.linearSmp },
        { binding: 4, resource: this.repeatSmp },
        { binding: 5, resource: cubeView },
        { binding: 6, resource: this.noiseTex.createView() },
        ...(this.exStore ? [{ binding: 8, resource: { buffer: this.exStore } }] : []),
        ...(this.keyBinding ? [{ binding: this.keyBinding.binding, resource: this.keyBinding.view }] : []),
      ],
    });
  }
  makeNoiseTexture() {
    const N = 256;
    const data = new Uint8Array(N * N * 4);
    let s = 1234567;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const lattice = (period) => {
      const g = new Float32Array(period * period);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      return g;
    };
    const octaves = [4, 8, 16, 32, 64].map((p) => ({ p, g: lattice(p) }));
    const octaves2 = [4, 8, 16, 32, 64].map((p) => ({ p, g: lattice(p) }));
    const vn = (o, x, y) => {
      const fx = (x / N) * o.p,
        fy = (y / N) * o.p;
      const ix = Math.floor(fx),
        iy = Math.floor(fy);
      let tx = fx - ix,
        ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const g = (a, b) => o.g[(((b % o.p) + o.p) % o.p) * o.p + (((a % o.p) + o.p) % o.p)];
      return (
        (g(ix, iy) * (1 - tx) + g(ix + 1, iy) * tx) * (1 - ty) +
        (g(ix, iy + 1) * (1 - tx) + g(ix + 1, iy + 1) * tx) * ty
      );
    };
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let a = 0,
          b = 0,
          amp = 0.5,
          tot = 0;
        for (let k = 0; k < 5; k++) {
          a += vn(octaves[k], x, y) * amp;
          b += vn(octaves2[k], x, y) * amp;
          tot += amp;
          amp *= 0.5;
        }
        const i = (y * N + x) * 4;
        data[i] = clamp(a / tot, 0, 1) * 255;
        data[i + 1] = clamp(b / tot, 0, 1) * 255;
        data[i + 2] = rnd() * 255;
        data[i + 3] = rnd() * 255;
      }
    const tex = this.device.createTexture({
      size: [N, N],
      format: 'rgba8unorm',
      mipLevelCount: 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture({ texture: tex }, data, { bytesPerRow: N * 4 }, [N, N]);
    return tex;
  }
  pipelineLayout(moduleLayouts, forShadow = false) {
    const layouts = [this.frameLayout];
    if (forShadow) layouts.push(this.shadowPassLayout);
    else if (moduleLayouts.length) layouts.push(this.emptyLayout());
    return this.device.createPipelineLayout({ bindGroupLayouts: [...layouts, ...moduleLayouts] });
  }
  emptyLayout() {
    if (!this._emptyLayout) {
      this._emptyLayout = this.device.createBindGroupLayout({ entries: [] });
      this._emptyBG = this.device.createBindGroup({ layout: this._emptyLayout, entries: [] });
    }
    return this._emptyLayout;
  }
  get emptyBG() {
    this.emptyLayout();
    return this._emptyBG;
  }
  get transparentHooks() {
    return true;
  }
  addModule(m) {
    this.modules.push(m);
    this.modules.sort((a, b) => (a.order || 0) - (b.order || 0));
    return m;
  }
  resize(w, h) {
    w = Math.max(1, Math.floor(w));
    h = Math.max(1, Math.floor(h));
    if (w === this.outW && h === this.outH && this.hdr) return;
    this.outW = w;
    this.outH = h;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.scale < 1) {
      w = Math.max(2, Math.round(w * this.scale));
      h = Math.max(2, Math.round(h * this.scale));
    }
    this.width = w;
    this.height = h;
    for (const k of ['hdr', 'vel', 'normal', 'depth', 'hdr2']) this[k]?.destroy();
    const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const C = GPUTextureUsage.COPY_SRC;
    this.hdr = texture(this.device, w, h, HDR_FORMAT, U | GPUTextureUsage.STORAGE_BINDING | C, { label: 'hdr' });
    this.hdr2 = texture(this.device, w, h, HDR_FORMAT, U | GPUTextureUsage.STORAGE_BINDING | C, { label: 'hdr2' });
    this.vel = texture(this.device, w, h, VEL_FORMAT, U | C, { label: 'vel' });
    this.normal = texture(this.device, w, h, NORMAL_FORMAT, U | C, { label: 'normal' });
    this.depth = texture(this.device, w, h, DEPTH_FORMAT, U | C, { label: 'depth' });
    this.accum?.destroy();
    this.accum = null;
    this.views = {
      hdr: this.hdr.createView(),
      hdr2: this.hdr2.createView(),
      vel: this.vel.createView(),
      normal: this.normal.createView(),
      depth: this.depth.createView(),
    };
    this.historyValid = false;
    for (const s of Object.values(this.stages)) s.resize?.(w, h, this.outW, this.outH);
    for (const m of this.modules) m.resize?.(w, h);
  }
  resetHistory() {
    this.historyValid = false;
    this.prevViewProjNJ = null;
    for (const s of Object.values(this.stages)) s.resetHistory?.();
  }
  computeCascades(cam, aspect) {
    const S = this.settings;
    const n = 0.5,
      f = S.shadowDistance;
    const splits = [];
    for (let i = 1; i <= CASCADES; i++) {
      const p = i / CASCADES;
      const lg = n * Math.pow(f / n, p),
        un = n + (f - n) * p;
      splits.push(S.cascadeLambda * lg + (1 - S.cascadeLambda) * un);
    }
    const fwd = norm(sub(cam.target, cam.position));
    let right = cross(fwd, [0, 1, 0]);
    right = norm(right);
    const up = cross(right, fwd);
    const tanY = Math.tan(cam.fovY / 2),
      tanX = tanY * aspect;
    const L = this.sun.dir;
    let lz = L;
    let lx = cross([0, 1, 0], lz);
    if (Math.hypot(...lx) < 1e-3) lx = [1, 0, 0];
    lx = norm(lx);
    const ly = cross(lz, lx);
    const lightView = lookAt([0, 0, 0], [-L[0], -L[1], -L[2]], Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
    const mats = [],
      texels = [],
      depths = [];
    let prev = n;
    for (let c = 0; c < CASCADES; c++) {
      const far = splits[c];
      const pts = [];
      for (const d of [prev, far])
        for (const sx of [-1, 1])
          for (const sy of [-1, 1]) {
            pts.push(
              [0, 1, 2].map((k) => cam.position[k] + fwd[k] * d + right[k] * sx * tanX * d + up[k] * sy * tanY * d),
            );
          }
      const center = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / 8);
      let radius = 0;
      for (const p of pts) radius = Math.max(radius, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]));
      radius = Math.ceil(radius * 4) / 4;
      const texel = (2 * radius) / this.shadowSize;
      let cx = dot(center, [lightView[0], lightView[4], lightView[8]]);
      let cy = dot(center, [lightView[1], lightView[5], lightView[9]]);
      const cz = dot(center, [lightView[2], lightView[6], lightView[10]]);
      cx = Math.floor(cx / texel) * texel;
      cy = Math.floor(cy / texel) * texel;
      const back = 120;
      const zNear = -cz - radius - back,
        zFar = -cz + radius;
      const proj = orthoRev(cx - radius, cx + radius, cy - radius, cy + radius, zNear, zFar);
      mats.push(mul(proj, lightView));
      texels.push(texel);
      depths.push(zFar - zNear);
      prev = far;
    }
    return { mats, splits, texels, depths };
  }
  setupFrame(cam, time, dt, jitterIdx) {
    const W = this.width,
      H = this.height,
      aspect = W / H;
    const S = this.settings;
    let jx = 0,
      jy = 0;
    if (this.refSample) {
      const k = this.refSample.k;
      jx = halton(k, 2) - 0.5;
      jy = halton(k, 3) - 0.5;
      const u1 = Math.max(halton(k, 5), 1e-6),
        u2 = halton(k, 7);
      const rr = Math.sqrt(-2 * Math.log(u1)) * 0.5;
      jx = rr * Math.cos(2 * Math.PI * u2) * 0.85;
      jy = rr * Math.sin(2 * Math.PI * u2) * 0.85;
    } else if (S.jitter && S.taa) {
      const k = (jitterIdx % (this.scale < 1 ? Math.round(8 / (this.scale * this.scale)) + 8 : 16)) + 1;
      jx = halton(k, 2) - 0.5;
      jy = halton(k, 3) - 0.5;
    }
    const view = lookAt(cam.position, cam.target, cam.up || [0, 1, 0]);
    const projNJ = perspectiveRevInf(cam.fovY, aspect, S.near);
    const proj = perspectiveRevInf(cam.fovY, aspect, S.near, (-2 * jx) / W, (2 * jy) / H);
    const viewProj = mul(proj, view);
    const viewProjNJ = mul(projNJ, view);
    const prevVP = this.prevViewProjNJ || viewProjNJ;
    const inv = invert(viewProj);
    const cas = this.computeCascades(cam, aspect);
    this.cascades = cas;
    const F = this.frameData;
    let o = 0;
    const put = (a) => {
      F.set(a, o);
      o += a.length;
    };
    put(view);
    put(proj);
    put(viewProj);
    put(inv);
    put(viewProjNJ);
    put(prevVP);
    for (const m of cas.mats) put(m);
    put([cam.position[0], cam.position[1], cam.position[2], time]);
    put([...this.sun.dir, this.sun.angularRadius]);
    put([...this.sun.color, S.exposure]);
    put([W, H, 1 / W, 1 / H]);
    put([(2 * jx) / W, (-2 * jy) / H, jx, jy]);
    put(cas.splits);
    put(cas.texels);
    put(cas.depths);
    put([S.fogDensity, S.fogFalloff, S.fogBase, S.fogG]);
    put([...S.fogAlbedo, S.mist]);
    put([S.wind[0], S.wind[1], S.wind[2], time * 0.7]);
    put([this.frameIndex, dt, time - dt, this.seed || 0]);
    const fwd = norm(sub(cam.target, cam.position));
    put([...fwd, S.near]);
    put([S.shadowSoftness, S.aoStrength ?? 1, S.debugView || 0, 0]);
    put(S.params2 || [0, 0, 0, 0]);
    put(S.params3 || [0, 0, 0, 0]);
    put(this.sh);
    put(S.lk || [0, 5, 10, 0, 1, 1, 1, 1, 1, 0.5, 1, 1, 1, 1, 0, 0.5, 0, 0, 1, 1, 1, 0, 0, 0]);
    if (this.formHook) {
      this.formHook();
      put(this.fm);
    }
    if (this.ex) {
      this.exSync?.();
      F.set(this.ex, 344);
    }
    this.device.queue.writeBuffer(this.frameBuf, 0, F);
    cas.mats.forEach((m, i) => {
      const d = new Float32Array(20);
      d.set(m);
      d[16] = i;
      d[17] = cas.texels[i];
      d[18] = cas.depths[i];
      this.device.queue.writeBuffer(this.shadowPassBufs[i], 0, d);
    });
    this.cur = {
      cam,
      view,
      proj,
      projNJ,
      viewProj,
      viewProjNJ,
      invViewProj: inv,
      prevViewProjNJ: prevVP,
      time,
      dt,
      fwd,
      aspect,
      jitter: [jx, jy],
    };
    return this.cur;
  }
  get lens() {
    const p = this.stages.post;
    if (!p?.lens) return undefined;
    return (f) => {
      const c = this._lens;
      if (c && c.f === f && c.cam === f.cam) return c.v;
      return (this._lens = { f, cam: f.cam, v: p.lens(f) || null }).v;
    };
  }
  render(cam, time, dt, extra = {}) {
    const device = this.device;
    if (!this.hdr) this.resize(this.width, this.height);
    const f = this.setupFrame(cam, time, dt, extra.jitterIdx ?? this.frameIndex);
    f.renderer = this;
    f.historyValid = this.historyValid;
    Object.assign(f, extra);
    for (const m of this.modules) m.update?.(f);
    const enc = device.createCommandEncoder();
    for (const m of this.modules) m.encodePre?.(enc, f);
    for (let c = 0; c < CASCADES; c++) {
      const pass = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.shadowLayerViews[c],
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setBindGroup(0, this.frameBGNoShadow);
      pass.setBindGroup(1, this.shadowPassBGs[c]);
      for (const m of this.modules)
        if (m.drawShadow && (!m.shadowCascades || m.shadowCascades.includes(c))) m.drawShadow(pass, c, f);
      pass.end();
    }
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [
          { view: this.views.hdr, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' },
          { view: this.views.vel, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
          { view: this.views.normal, clearValue: [0, 0, 1, 0], loadOp: 'clear', storeOp: 'store' },
        ],
        depthStencilAttachment: {
          view: this.views.depth,
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setBindGroup(0, this.frameBG);
      for (const m of opaqueOrder(this.modules, this.subjectFirst)) m.drawOpaque?.(pass, f);
      for (const m of this.modules) m.drawSky?.(pass, f);
      pass.end();
    }
    for (const m of this.modules) m.encodeAfterOpaque?.(enc, f);
    for (const m of this.modules) m.encodeSplats?.(enc, f);
    let color = 'hdr';
    const io = {
      color: () => color,
      src: () => this.views[color],
      dst: () => this.views[color === 'hdr' ? 'hdr2' : 'hdr'],
      swap: () => {
        color = color === 'hdr' ? 'hdr2' : 'hdr';
      },
      tex: () => this[color],
    };
    exRun(this, 'preAo', enc, f, io);
    this.stages.ao?.encode(enc, f, io);
    exRun(this, 'postAo', enc, f, io);
    this.stages.volumetric?.encode(enc, f, io);
    exRun(this, 'postVol', enc, f, io);
    for (const m of this.modules) m.encodeTransparent?.(enc, f);
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [
          { view: io.src(), loadOp: 'load', storeOp: 'store' },
          { view: this.views.vel, loadOp: 'load', storeOp: 'store' },
        ],
        depthStencilAttachment: { view: this.views.depth, depthReadOnly: true },
      });
      pass.setBindGroup(0, this.frameBG);
      for (const m of this.modules) m.drawTransparent?.(pass, f);
      pass.end();
    }
    if (this.modules.some((m) => m.drawTransparentDepth)) {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: this.views.vel, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: this.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      pass.setBindGroup(0, this.frameBG);
      for (const m of this.modules) m.drawTransparentDepth?.(pass, f);
      pass.end();
    }
    exRun(this, 'prePost', enc, f, io);
    this.lastColor = io.color();
    if (extra.skipPost) {
      extra.skipPost(enc, io, f);
    } else {
      const outView = extra.outView || this.context.getCurrentTexture().createView();
      this.stages.post.encode(enc, f, io, outView);
    }
    device.queue.submit([enc.finish()]);
    this.prevViewProjNJ = f.viewProjNJ;
    this.historyValid = true;
    this.frameIndex++;
  }
  ensureRefPipes() {
    if (this.refPipes) return;
    const device = this.device;
    const mod = device.createShaderModule({
      code: `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(2) var<uniform> P: vec4f;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn add(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(src); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = g.y * d.x + g.x;
  var c = textureLoad(src, g.xy, 0);
  c = select(c, vec4f(0.0), c != c);
  if (P.y > 0.5) { acc[i] = c; } else { acc[i] += c; }
}
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  textureStore(dst, g.xy, acc[g.y * d.x + g.x] * P.x);
}`,
    });
    const L = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        {
          binding: 3,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: { access: 'write-only', format: HDR_FORMAT },
        },
      ],
    });
    const pl = device.createPipelineLayout({ bindGroupLayouts: [L] });
    this.refPipes = {
      L,
      add: device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: 'add' } }),
      resolve: device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: 'resolve' } }),
      ubo: uniformBuffer(device, 16),
    };
  }
  renderReference(cam, time, n, extra = {}) {
    this.ensureRefPipes();
    const device = this.device,
      W = this.width,
      H = this.height;
    if (!this.accum || this.accumW !== W || this.accumH !== H) {
      this.accum?.destroy();
      this.accum = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      this.accumW = W;
      this.accumH = H;
    }
    const P = this.refPipes;
    const taaWas = this.settings.taa;
    const shutter = extra.shutter || 0;
    for (let k = 1; k <= n; k++) {
      this.refSample = { k };
      this.resetHistory();
      const tj = shutter ? (((k * 0.618034) % 1) - 0.5) * shutter : 0;
      const t = extra.timeAt ? extra.timeAt(tj) : time + tj;
      const c = extra.camAt ? extra.camAt(tj) : cam;
      this.frameIndex = 1000 + k;
      this.render(c, t, 1 / 60, {
        skipPost: (enc, io) => {
          device.queue.writeBuffer(P.ubo, 0, new Float32Array([1 / n, k === 1 ? 1 : 0, 0, 0]));
          const other = io.color() === 'hdr' ? 'hdr2' : 'hdr';
          const bg = device.createBindGroup({
            layout: P.L,
            entries: [
              { binding: 0, resource: io.src() },
              { binding: 1, resource: { buffer: this.accum } },
              { binding: 2, resource: { buffer: P.ubo } },
              { binding: 3, resource: this.views[other] },
            ],
          });
          const cp = enc.beginComputePass();
          cp.setPipeline(P.add);
          cp.setBindGroup(0, bg);
          cp.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
          cp.end();
        },
      });
    }
    this.refSample = null;
    this.settings.taa = false;
    this.resetHistory();
    const f = this.setupFrame(cam, time, 1 / 60, 0);
    f.renderer = this;
    f.historyValid = false;
    f.reference = true;
    const enc = device.createCommandEncoder();
    device.queue.writeBuffer(P.ubo, 0, new Float32Array([1 / n, 0, 0, 0]));
    const bg = device.createBindGroup({
      layout: P.L,
      entries: [
        { binding: 0, resource: this.views.hdr2 },
        { binding: 1, resource: { buffer: this.accum } },
        { binding: 2, resource: { buffer: P.ubo } },
        { binding: 3, resource: this.views.hdr },
      ],
    });
    const cp = enc.beginComputePass();
    cp.setPipeline(P.resolve);
    cp.setBindGroup(0, bg);
    cp.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
    cp.end();
    let color = 'hdr';
    const io = {
      color: () => color,
      src: () => this.views[color],
      dst: () => this.views[color === 'hdr' ? 'hdr2' : 'hdr'],
      swap: () => {
        color = color === 'hdr' ? 'hdr2' : 'hdr';
      },
      tex: () => this[color],
    };
    const outView = extra.outView || this.context.getCurrentTexture().createView();
    this.stages.post.encode(enc, f, io, outView);
    this.lastColor = 'hdr';
    device.queue.submit([enc.finish()]);
    this.settings.taa = taaWas;
    this.resetHistory();
  }
  async readTarget(which) {
    const W = this.width,
      H = this.height,
      device = this.device;
    if (which === 'accum') {
      const buf = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc = device.createCommandEncoder();
      enc.copyBufferToBuffer(this.accum, 0, buf, 0, W * H * 16);
      device.queue.submit([enc.finish()]);
      await buf.mapAsync(GPUMapMode.READ);
      const out = new Float32Array(buf.getMappedRange().slice(0));
      buf.unmap();
      buf.destroy();
      return out;
    }
    const tex = which === 'hdr' ? this[this.lastColor || 'hdr'] : this[which];
    const bpp = { hdr: 8, vel: 4, normal: 8, depth: 4 }[which];
    const bpr = Math.ceil((W * bpp) / 256) * 256;
    const buf = device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer(
      { texture: tex, aspect: which === 'depth' ? 'depth-only' : 'all' },
      { buffer: buf, bytesPerRow: bpr },
      [W, H],
    );
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const out = new Uint8Array(W * H * bpp);
    for (let y = 0; y < H; y++) out.set(src.subarray(y * bpr, y * bpr + W * bpp), y * W * bpp);
    buf.unmap();
    buf.destroy();
    return out;
  }
  dispose() {
    for (const m of this.modules) m.dispose?.();
    for (const s of Object.values(this.stages)) s.dispose?.();
    this.device.destroy();
  }
}

import { opaqueOrder } from '../modules/performance/snowtrim.js';
