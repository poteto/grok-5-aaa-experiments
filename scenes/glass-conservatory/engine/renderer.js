import { tex } from './gpu.js';
import { lookAt, perspectiveRevInf, mul, invert, sub, norm } from './math.js';
import { PostChain } from './frame.js';
import { SceneCopy } from './scene-copy.js';
import { PipelineLoader } from './pipeline-loader.js';
import { SunShadows } from './shadows/index.js';
import { lightHost } from './light/host.js';
import { pipelinesHost } from './pipelines.js';
import { sceneHost, drawOne } from './perf/scene.js';
import { PERF } from './perf/config.js';
import { TARGETS } from './targets.js';
import { EXT } from './ext.js';
import { makeRenderView } from './altview.js';
export { HDR, TARGETS } from './targets.js';
export { toHalf } from './half.js';
export { isTranslucentMaterial } from './pipelines.js';

export class Renderer {
  constructor(device, canvas, opts = {}) {
    this.device = device;
    this.canvas = canvas;
    this.ctx = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device, format: this.format, alphaMode: 'opaque' });
    this.opts = opts;
    this.samples = 1;
    this.scale = opts.scale ?? PERF.scale;
    this.staticShadows = opts.staticShadows ?? true;
    this.shadowSize = opts.shadowSize ?? (this.staticShadows ? 3072 : 2048);
    this.shadowDirty = true;
    this.fineCull = opts.fineCull ?? PERF.fineCull;
    this.cascades = 4;
    this.pipeLoader = new PipelineLoader(device);
    this.waiting = new Map();
    this.mergeGroups = 0;
    this.objects = [];
    this.materials = new Map();
    this.pipelines = new Map();
    this.frameData = new Float32Array(512);
    this.frameBuf = device.createBuffer({ size: 2048, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.env = {
      sunDir: norm([0.8, 0.45, 0.3]),
      sunIntensity: 1,
      sunColor: [1, 1, 1],
      shadowStrength: 1,
      fog: { density: 0.02, falloff: 0.15, base: 0, anisotropy: 0.6, color: [1, 1, 1], noise: 0.5 },
      wind: { dir: [1, 0.3], strength: 0.05 },
      exposure: 1,
      giStrength: 1,
      skyIntensity: 1,
      mie: 1.5,
      cascadeFar: 60,
      cascadeNear: 0.3,
      cascadeLambda: 0.75,
      shadowSoftness: 1,
    };
    this.hooks = { preShadow: [], postMain: [], preTransparent: [] };
    this.features = [];
    this.frameHooks = [];
    this.time = 0;
    this.frameIndex = 0;
    this.temporal = {
      reset: true,
      reason: 'init',
      frames: 0,
      dt: 0,
      still: false,
      prevViewProj: null,
      prevCam: null,
      prevTime: 0,
      resets: 0,
      capture: false,
      warming: false,
      accumulating: false,
    };
    this.stats = { drawCalls: 0, triangles: 0 };
    this._initShared();
  }
  _initShared() {
    const d = this.device;
    this.linSamp = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
    });
    this.repSamp = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    });
    this.shadowSamp = d.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.noiseTex = this._makeNoiseTex();
    this.shadows = new SunShadows(this);
    this.probeTex = tex(d, 2, 2, 'rgba16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
      depth: 1,
      dimension: '3d',
    });
    this.envTex = tex(
      d,
      64,
      64,
      'rgba16float',
      GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      { depth: 6, mips: 7 },
    );
    this.skyTex = tex(d, 256, 128, 'rgba16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
    const VF_ = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    this.ext = EXT.flatMap((e) => e.bindings(d));
    this.frameLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VF_ | GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        ...this.shadows.layoutEntries,
        ...this.ext.map((e) => ({ binding: e.binding, visibility: VF_ | GPUShaderStage.COMPUTE, ...e.layout })),
        { binding: 16, visibility: VF_ | GPUShaderStage.COMPUTE, texture: { sampleType: 'depth' } },
        { binding: 15, visibility: VF_ | GPUShaderStage.COMPUTE, texture: { viewDimension: '3d' } },
        { binding: 14, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, sampler: {} },
        { binding: 2, visibility: VF_ | GPUShaderStage.COMPUTE, sampler: { type: 'comparison' } },
        { binding: 3, visibility: VF_ | GPUShaderStage.COMPUTE, sampler: {} },
        { binding: 4, visibility: VF_ | GPUShaderStage.COMPUTE, sampler: {} },
        { binding: 5, visibility: VF_ | GPUShaderStage.COMPUTE, texture: {} },
        { binding: 6, visibility: VF_ | GPUShaderStage.COMPUTE, texture: { viewDimension: '3d' } },
        { binding: 7, visibility: VF_ | GPUShaderStage.COMPUTE, texture: { viewDimension: 'cube' } },
        { binding: 8, visibility: VF_ | GPUShaderStage.COMPUTE, texture: {} },
      ],
    });
    const VFC_ = VF_ | GPUShaderStage.COMPUTE;
    this.matLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VFC_, buffer: { type: 'uniform' } },
        { binding: 1, visibility: VFC_, texture: {} },
        { binding: 2, visibility: VFC_, texture: {} },
      ],
    });
    this.instLayout = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: VFC_, buffer: { type: 'read-only-storage' } }],
    });
    this.whiteTex = tex(d, 1, 1, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
    d.queue.writeTexture({ texture: this.whiteTex }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]);
    this._rebuildFrameBG();
    this.post = new PostChain(this);
    this.skyPipe = null;
    this.sceneCopy = new SceneCopy(this);
    this.hasSceneCopy = true;
  }
  _makeNoiseTex() {
    const N = 256,
      data = new Uint8Array(N * N * 4);
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const layers = [
      [4, 0.5],
      [8, 0.25],
      [16, 0.15],
      [32, 0.1],
    ];
    for (let c = 0; c < 4; c++) {
      const acc = new Float32Array(N * N);
      for (const [cells, amp] of layers) {
        const lat = new Float32Array(cells * cells).map(() => rnd());
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const fx = (x / N) * cells,
              fy = (y / N) * cells,
              ix = Math.floor(fx),
              iy = Math.floor(fy);
            let tx = fx - ix,
              ty = fy - iy;
            tx = tx * tx * (3 - 2 * tx);
            ty = ty * ty * (3 - 2 * ty);
            const a = lat[(iy % cells) * cells + (ix % cells)],
              b = lat[(iy % cells) * cells + ((ix + 1) % cells)];
            const cc = lat[((iy + 1) % cells) * cells + (ix % cells)],
              dd = lat[((iy + 1) % cells) * cells + ((ix + 1) % cells)];
            acc[y * N + x] += amp * ((a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + dd * tx) * ty);
          }
      }
      let mn = 1e9,
        mx = -1e9;
      for (const v of acc) {
        mn = Math.min(mn, v);
        mx = Math.max(mx, v);
      }
      for (let i = 0; i < N * N; i++) data[i * 4 + c] = Math.round(((acc[i] - mn) / (mx - mn)) * 255);
    }
    const t = tex(this.device, N, N, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
      label: 'noise',
    });
    this.device.queue.writeTexture({ texture: t }, data, { bytesPerRow: N * 4 }, [N, N]);
    return t;
  }
  _rebuildFrameBG() {
    const d = this.device;
    const entries = (live) => [
      { binding: 0, resource: { buffer: this.frameBuf } },
      { binding: 2, resource: this.shadowSamp },
      { binding: 3, resource: this.linSamp },
      { binding: 4, resource: this.repSamp },
      { binding: 5, resource: this.noiseTex.createView() },
      { binding: 6, resource: this.probeTex.createView() },
      { binding: 7, resource: this.envTex.createView({ dimension: 'cube' }) },
      { binding: 8, resource: this.skyTex.createView() },
      {
        binding: 14,
        resource: (this.anisoSamp ||= d.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
          addressModeU: 'repeat',
          addressModeV: 'repeat',
          maxAnisotropy: 8,
        })),
      },
      { binding: 15, resource: (this.cache?.tex || this.probeTex).createView() },
      { binding: 16, resource: live && this.dyn ? this.dyn.view : this.shadows.noDepth },
      ...this.shadows.entries(live),
      ...this.ext.map((e) => ({ binding: e.binding, resource: (!live && e.idle) || e.resource })),
    ];
    this.frameBG = d.createBindGroup({ layout: this.frameLayout, entries: entries(true) });
    this.frameBGNoShadow = d.createBindGroup({ layout: this.frameLayout, entries: entries(false) });
    this._frameEntries = entries;
  }
  setExt(binding, resource, idle) {
    const e = this.ext.find((x) => x.binding === binding);
    e.resource = resource;
    if (idle) e.idle = idle;
    this._rebuildFrameBG();
  }
  makeFrameBindGroup(frameBuf) {
    const e = this._frameEntries(true);
    e[0] = { binding: 0, resource: { buffer: frameBuf } };
    return this.device.createBindGroup({ layout: this.frameLayout, entries: e });
  }
  resize(ow, oh) {
    ow = Math.max(16, Math.floor(ow));
    oh = Math.max(16, Math.floor(oh));
    const sc = ow * oh * this.scale * this.scale > PERF.maxPixels ? Math.sqrt(PERF.maxPixels / (ow * oh)) : this.scale;
    const w = Math.max(8, Math.round(ow * sc)),
      h = Math.max(8, Math.round(oh * sc));
    if (ow === this.ow && oh === this.oh && w === this.w) return;
    this.ow = ow;
    this.oh = oh;
    this.w = w;
    this.h = h;
    this.canvas.width = ow;
    this.canvas.height = oh;
    const d = this.device;
    for (const t of [...(this.gbuf || []), this.depthMS]) t?.destroy();
    this.gbuf = TARGETS.map((f) =>
      tex(d, w, h, f, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING),
    );
    [this.hdrTex, this.nrmTex, this.indTex, this.albTex, this.mvTex] = this.gbuf;
    this.gview = this.gbuf.map((t) => t.createView());
    this.depthMS = tex(d, w, h, 'depth32float', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING);
    this.dview = this.depthMS.createView();
    this.sceneCopy.resize(w, h);
    for (const o of this.objects) if (o.material.sceneCopy) o.matBG = this.sceneCopy.bindGroup(o.mbuf);
    this.post.resize(w, h, ow, oh);
    for (const f of this.features) f.resize?.(w, h, this);
  }
  _writeFrame(cam, t) {
    const F = this.frameData;
    F.fill(0);
    const aspect = this.w / this.h;
    const view = lookAt(cam.position, cam.target, cam.up || [0, 1, 0]);
    const k = (this.temporal.frames % 32) + 1,
      hal = (i, b) => {
        let f = 1,
          r = 0;
        while (i > 0) {
          f /= b;
          r += f * (i % b);
          i = Math.floor(i / b);
        }
        return r;
      };
    const jt =
      this.opts.jitter === false ? [0, 0] : [((hal(k, 2) - 0.5) * 2) / this.w, ((hal(k, 3) - 0.5) * 2) / this.h];
    const near = cam.near || 0.05;
    this.near = near;
    this.jit = jt;
    const proj = perspectiveRevInf(cam.fovY, aspect, near, jt[0], jt[1]);
    const vp = mul(proj, view),
      ivp = invert(vp);
    const uvp = mul(perspectiveRevInf(cam.fovY, aspect, near, 0, 0), view);
    let o = 0;
    const put = (arr) => {
      F.set(arr, o);
      o += arr.length;
    };
    put(view);
    put(proj);
    put(vp);
    put(ivp);
    const T = this.temporal,
      fresh = T.reset || !this.uvp;
    this.prevUvp = fresh ? uvp : this.uvp.slice();
    this.uvp = uvp;
    put(this.prevUvp);
    put(uvp);
    const g = this.env.gust || [5.5, 1.5, 4, 4];
    put(g);
    put([fresh ? t : t - T.dt, this.env.gustGain ?? 1, this.env.idleGain ?? 0.12, 0]);
    const C = this.cache;
    if (C) {
      put([...C.min, C.vs]);
      put([...C.size.map((v) => 1 / v), 1]);
    } else {
      put([0, 0, 0, 1, 1, 1, 1, 0]);
    }
    put([this.env.giSat ?? 1.2, this.env.farDim ?? 0.6, 0, 0]);
    put(this.dyn?.rect || [0, 0, 0, 0]);
    o += 8;
    put([...jt, 0, 0]);
    put([this.env.debugView || 0, 0, 0, 0]);
    this.folShadowOn = (this.env.shadow?.foliage ?? 1) > 0 && this.objects.some((o) => o.pl.translucent);
    const fwd = norm(sub(cam.target, cam.position));
    put([...cam.position, t]);
    put([...fwd, this.temporal.frames % 64]);
    put([...this.env.sunDir, 0.00465]);
    put([...(this.sunE || [100, 100, 100]), this.env.shadowStrength]);
    put([0, 0, 0, this.env.skyIntensity]);
    put(this.env.glassSun || [0, 0, 0, 0]);
    put([0.1, 0.1, 0.08, 1]);
    const fg = this.env.fog;
    put([fg.density, fg.falloff, fg.base, fg.anisotropy]);
    put([...fg.color, fg.noise]);
    const wd = norm([this.env.wind.dir[0], 0, this.env.wind.dir[1]]);
    put([wd[0], wd[2], this.env.wind.strength, 1]);
    put([this.w, this.h, 1 / this.w, 1 / this.h]);
    put([this.env.exposure, this.env.giStrength * (cam.fill || 1), this.env.debug || 0, 0]);
    for (let k = 0; k < 9; k++) put([this.sh[k * 3], this.sh[k * 3 + 1], this.sh[k * 3 + 2], 0]);
    const pr = this.probeInfo || { min: [0, 0, 0], invSize: [1, 1, 1], dims: [1, 1, 1], enabled: 0 };
    put([...pr.min, pr.enabled]);
    put([...pr.invSize, 0]);
    put([...pr.dims, this.env.debugView || 0]);
    o += 4;
    const sp = this.env.shadow || {};
    put([sp.softness ?? 1.0, sp.pcss ?? 1, sp.maxRadius ?? 12, this.folShadowOn ? 1 : 0]);
    put([sp.normalOffset ?? 1.0, sp.planeBias ?? 1.0, sp.searchRadius ?? 0.25, sp.rotate ?? 1]);
    this.shadows.offset = o;
    o = this.shadows.write(F, o);
    EXT.forEach((e, i) => e.write((k, v) => F.set(v, o + i * 32 + k * 4), this, cam, t));
    o += 192;
    this.device.queue.writeBuffer(this.frameBuf, 0, F, 0, o);
    this.viewProj = vp;
    this.invViewProj = ivp;
    this.view = view;
    this.camFwd = fwd;
  }
  _cachedShadows() {
    this.shadows.update();
  }
  render(cam, t) {
    const d = this.device;
    if (this.pipeLoader.on) this.pipeLoader.finish();
    if (!this.skyData) this._bakeSky();
    this.time = t;
    for (const h of this.frameHooks) h(cam, t);
    this._writeFrame(cam, t);
    this._cachedShadows();
    this.post.begin(cam, t);
    let enc = d.createCommandEncoder();
    const mark = (name) => {
      if (!this.prof) return;
      const e = enc;
      d.queue.submit([e.finish()]);
      enc = d.createCommandEncoder();
      this.prof.push([name, performance.now()]);
    };
    this.stats.drawCalls = 0;
    this.stats.triangles = 0;
    const planes = frustumPlanes(this.viewProj, true);
    const S = this.skip || {};
    for (const f of this.features) f.prepare?.(enc, this);
    const vis = this.visibleSet(planes);
    const trans = vis.filter((o) => o.pl.transparent),
      opq = vis.filter((o) => !o.pl.transparent && !(S.leaf && o.pl.translucent));
    const att = (view, cv) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: cv });
    this._drawDynShadows(enc);
    if (this.opts.prepass !== false) {
      const p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: this.dview, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, this.frameBG);
      for (const o of opq)
        if (o.pl.pre) {
          p.setPipeline(o.pl.pre.prePipe);
          p.setBindGroup(1, o.matBG);
          drawOne(p, o);
        }
      for (const f of this.features) f.drawPrepass?.(p, this);
      p.end();
    }
    mark('prepass');
    for (const f of this.features) f.postPrepass?.(enc, this);
    for (const f of this.features) f.drawVis?.(enc, this);
    this.gs?.engCover?.(enc);
    let p = enc.beginRenderPass({
      colorAttachments: this.gview.map((v, i) => att(v, i === 1 ? [0.5, 0.5, 0.5, 1] : [0, 0, 0, 0])),
      depthStencilAttachment: {
        view: this.dview,
        depthClearValue: 0,
        depthLoadOp: this.opts.prepass !== false ? 'load' : 'clear',
        depthStoreOp: 'store',
      },
    });
    p.setBindGroup(0, this.frameBG);
    opq.sort((a, b) => (a.pl.translucent ? 1 : 0) - (b.pl.translucent ? 1 : 0));
    for (const o of opq) {
      if (!o.pl.pipe) continue;
      p.setPipeline(o.pl.pipe);
      p.setBindGroup(1, o.matBG);
      this.stats.triangles += drawOne(p, o);
      this.stats.drawCalls++;
    }
    for (const f of this.features) f.drawOpaque?.(p, this);
    this._drawSky(p);
    p.end();
    mark('main');
    for (const f of this.features) f.postMain?.(enc, this);
    this.post.lighting(enc);
    mark('gi');
    for (const f of this.features) f.preTransparent?.(enc, this);
    if (trans.some((o) => o.material.sceneCopy) && !S.water) this.sceneCopy.run(enc);
    for (const f of this.features) f.postSceneCopy?.(enc, this);
    p = enc.beginRenderPass({
      colorAttachments: [{ view: this.post.lit.v, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: this.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, this.frameBG);
    trans.sort((a, b) => (a.sortKey ?? 0) - (b.sortKey ?? 0));
    for (const o of trans) {
      if ((S.water && o.material.sceneCopy) || !o.pl.pipe) continue;
      p.setPipeline(o.pl.pipe);
      p.setBindGroup(1, o.matBG);
      drawOne(p, o);
      this.stats.drawCalls++;
    }
    for (const f of this.features) f.drawTransparent?.(p, this);
    p.end();
    if (!S.water) for (const f of this.features) f.drawLiquid?.(enc, this);
    mark('transparent');
    this.post.run(enc, () => enc, mark);
    for (const f of this.features) f.postFrame?.(enc, this);
    d.queue.submit([enc.finish()]);
    this.frameIndex++;
  }
}
Object.assign(Renderer.prototype, lightHost, pipelinesHost, sceneHost);

export function frustumPlanes(m, reverseZ) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = r(0),
    r1 = r(1),
    r2 = r(2),
    r3 = r(3);
  const add = (a, b) => a.map((v, i) => v + b[i]),
    sb = (a, b) => a.map((v, i) => v - b[i]);
  const pl = [add(r3, r0), sb(r3, r0), add(r3, r1), sb(r3, r1), r2, sb(r3, r2)];
  if (reverseZ) {
    pl[4] = sb(r3, r2);
    pl[5] = r2;
  }
  return pl
    .map((p) => {
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      return p.map((v) => v / l);
    })
    .filter((p, i) => !(reverseZ && i === 5) || true);
}

Renderer.prototype.renderView = makeRenderView(frustumPlanes);
