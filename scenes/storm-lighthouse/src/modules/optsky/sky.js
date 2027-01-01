import { CUBE_DIR } from '../../engine/envlight.js';
import { uniformBuffer, FULLSCREEN_VS } from '../../engine/gpu.js';
import { computePipe, renderPipe, detach } from '../../engine/loader.js';
import { decompress } from '../../engine/zstd.js';
import { SCENE } from '../../sceneDesc.js';
import { SKY_FS, envCS } from './draw.wgsl.js';
import TUNE from '../../teams/lighting/tune.js';

export const SKY_LOOK = {
  exposure: 1,
  contrast: 1.15,
  sunDisc: 5,
  flash: 0.8,
  bolt: 1,
  drift: 8,
  diffuse: 2.0,
  rift: 0.16,
  direct: 0.55,
  atmos: 1.4,
  warmth: 0.45,
  haze: 4e-5,
  rain: 1,
  density: 0.045,
  banks: 1,
  sat: 1,
  soft: 0,
  calm: 0,
  lo: [1, 1, 1, 0.25],
  hi: [1, 1, 1, 0],
  even: 0,
  relief: 1,
  leeLift: 0,
  leeRelief: 0,
};
const BAKED = ['diffuse', 'rift', 'direct', 'atmos', 'warmth', 'haze', 'rain', 'density', 'banks', 'calm'];
const PANO = [8192, 1280];
const ORIGIN = [0, 25, 60];
const urlOf = (f) => new URL('../../../assets/prebake/' + f, import.meta.url).href;

const SKY_UNPACK_WGSL =
  FULLSCREEN_VS +
  /* wgsl */ `
@group(0) @binding(0) var rgbT: texture_2d<f32>;
@group(0) @binding(1) var aT: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  let u = textureLoad(rgbT, q, 0).rgb;
  let r = u * u;
  let c = select(r / max(vec3f(1.0) - r, vec3f(1e-5)), vec3f(255.0), u >= vec3f(0.999));
  let a = textureLoad(aT, q, 0).r;
  return vec4f(c, a);
}`;

function unplaneDelta(src, stride) {
  const n = src.length / stride;
  const out = new Uint8Array(src.length);
  for (let c = 0; c < stride; c++) {
    const off = c * n;
    let acc = 0;
    for (let i = 0; i < n; i++) {
      acc = (acc + src[off + i]) & 255;
      out[i * stride + c] = acc;
    }
  }
  return out;
}

const fetchBmp = (file) =>
  fetch(urlOf(file))
    .then((r) => {
      if (!r.ok) throw new Error('missing ' + file);
      return r.blob();
    })
    .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));

export class SkyModule {
  static id = 'sky';
  static needs = [];
  order = 0;
  async init(ctx) {
    this.ctx = ctx;
    this.d = ctx.device;
    this.eng = ctx.engine;
    this.look = { ...SKY_LOOK, ...TUNE.mods?.sky };
    ctx.services.sky = { deckBase: 720, deckBaseRange: [550, 950] };
    const d = this.d;
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    const tx = (binding, viewDimension = '2d') => ({ binding, visibility: V, texture: { viewDimension } });
    this.layout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: V, buffer: {} },
        tx(1),
        tx(2),
        tx(3, '2d-array'),
        { binding: 4, visibility: V, sampler: {} },
      ],
    });
    this.envLayout = d.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '2d-array' },
        },
      ],
    });
    this.sp = d.createSampler({
      addressModeU: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    this.ub = uniformBuffer(d, 192, 'skyU');
    this.u = new Float32Array(48);
    const fs = ctx.shader(FULLSCREEN_VS + SKY_FS, 'skyDraw');
    const em = ctx.shader(envCS(CUBE_DIR), 'skyEnv');
    const um = d.createShaderModule({ label: 'skyUnpack', code: SKY_UNPACK_WGSL });
    const pipes = Promise.all([
      renderPipe(d, {
        label: 'skyDraw',
        layout: ctx.pipelineLayout(this.layout),
        vertex: { module: fs, entryPoint: 'vsFull' },
        fragment: { module: fs, entryPoint: 'fs', targets: ctx.sceneTargets() },
        depthStencil: ctx.sceneDepth({ write: false }),
      }),
      computePipe(d, {
        label: 'skyEnv',
        layout: ctx.pipelineLayout(this.layout, this.envLayout),
        compute: { module: em, entryPoint: 'main' },
      }),
      renderPipe(d, {
        label: 'skyUnpack',
        layout: 'auto',
        vertex: { module: um, entryPoint: 'vsFull' },
        fragment: { module: um, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      }),
    ]);
    await detach(d, async () => {
      const t0 = performance.now();
      const [W, H] = PANO;
      const [meta, rgbBmp, aBmp, pdZst, _mip, [pDraw, pEnv, pUnpack]] = await Promise.all([
        fetch(urlOf('sky-meta.json')).then((r) => r.json()),
        fetchBmp('sky-pano-rgb.webp'),
        fetchBmp('sky-pano-a.webp'),
        fetch(urlOf('sky-panod.zst')).then((r) => {
          if (!r.ok) throw new Error('missing sky-panod.zst');
          return r.arrayBuffer();
        }),
        ctx.engine.mipGen.prepare('rgba16float'),
        pipes,
      ]);
      const U = GPUTextureUsage;
      const tmpUsage = U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT;
      const rgbT = d.createTexture({ label: 'skyRgb8', size: [W, H], format: 'rgba8unorm', usage: tmpUsage });
      const aT = d.createTexture({ label: 'skyA8', size: [W, H], format: 'rgba8unorm', usage: tmpUsage });
      d.queue.copyExternalImageToTexture({ source: rgbBmp }, { texture: rgbT }, [W, H]);
      d.queue.copyExternalImageToTexture({ source: aBmp }, { texture: aT }, [W, H]);
      rgbBmp.close();
      aBmp.close();
      const pano = d.createTexture({
        label: 'skyPano',
        size: [W, H],
        format: 'rgba16float',
        mipLevelCount: 6,
        usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT,
      });
      const pdW = W / 4,
        pdH = H / 4;
      const pdBytes = unplaneDelta(decompress(new Uint8Array(pdZst)), 4);
      const pdIn = new Uint16Array(pdBytes.buffer, pdBytes.byteOffset, pdBytes.byteLength >> 1);
      const pdF16 = new Uint16Array(pdW * pdH * 4);
      for (let i = 0, j = 0; i < pdIn.length; i += 2, j += 4) {
        pdF16[j] = pdIn[i];
        pdF16[j + 1] = pdIn[i + 1];
      }
      const panoD = d.createTexture({
        label: 'skyPanoD',
        size: [pdW, pdH],
        format: 'rgba16float',
        usage: U.TEXTURE_BINDING | U.COPY_DST,
      });
      d.queue.writeTexture({ texture: panoD }, pdF16, { bytesPerRow: pdW * 8 }, [pdW, pdH]);
      const flash = d.createTexture({
        label: 'skyFlashDummy',
        size: [1, 1, 1],
        format: 'rgba16float',
        usage: U.TEXTURE_BINDING,
      });
      const fview = flash.createView({ dimension: '2d-array' });
      const e = d.createCommandEncoder();
      const rp = e.beginRenderPass({
        colorAttachments: [
          { view: pano.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' },
        ],
      });
      rp.setPipeline(pUnpack);
      rp.setBindGroup(
        0,
        d.createBindGroup({
          layout: pUnpack.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: rgbT.createView() },
            { binding: 1, resource: aT.createView() },
          ],
        }),
      );
      rp.draw(3);
      rp.end();
      ctx.engine.mipGen.generate(e, pano, 1);
      d.queue.submit([e.finish()]);
      d.queue.onSubmittedWorkDone().then(() => {
        rgbT.destroy();
        aT.destroy();
      });
      this.pipe = pDraw;
      this.envPipe = pEnv;
      this.owned = [pano, panoD, flash];
      this.events = [];
      const res = [{ buffer: this.ub }, pano.createView(), panoD.createView(), fview, this.sp];
      this.bg = d.createBindGroup({
        layout: this.layout,
        entries: res.map((resource, binding) => ({ binding, resource })),
      });
      this.baked = { ...meta.baked, sig: this.signature(this.eng.timeline?.lightning || []) };
      this.compileMs = 0;
      this.bakeMs = performance.now() - t0;
    });
  }
  off(n) {
    return this.eng.off?.has(n);
  }
  signature(events) {
    return (
      BAKED.map((k) => this.look[k]).join() +
      ['skyRain', 'skyMS', 'skyScud', 'skyBanks'].map((n) => (this.off(n) ? 1 : 0)).join('') +
      events.map((e) => e.kind + e.pos + (e.ground || '') + e.seed).join()
    );
  }
  rebake() {
    return Promise.resolve();
  }
  prepare(enc, fr) {
    if (!this.baked) return;
    const f = fr.frame.views,
      B = this.baked,
      u = this.u,
      cam = fr.cam.position,
      K = this.look;
    const ky = this.eng.keyYaw || 0;
    const g =
      [K.lo, K.hi, K.even, K.relief, K.leeLift, K.leeRelief] +
      ',' +
      K.exposure +
      ',' +
      K.contrast +
      ',' +
      K.sat +
      ',' +
      f.keyColor[1] +
      ',' +
      ky;
    if (g !== this.graded) {
      this.graded = g;
      this.ctx.markEnvDirty();
    }
    u.set(B.fwd, 0);
    if (ky) {
      const c = Math.cos(ky),
        s = Math.sin(ky),
        w = B.fwd;
      u.set([w[0] * c - w[1] * s, w[0] * s + w[1] * c, w[2] * c - w[3] * s, w[2] * s + w[3] * c], 0);
    }
    for (let k = 0; k < 3; k++) u[4 + k] = f.keyColor[k] / Math.max(B.key[k], 1e-3);
    u[7] = K.exposure;
    const tm = this.off('skyDrift') ? 0 : f.camPos[3] - 13,
      w = SCENE.wind.dir,
      dr = tm * K.drift;
    if (this.off('skyParallax')) u.set([0, 0, 0], 8);
    else {
      const o = [cam[0] - ORIGIN[0] - w[0] * dr, (cam[1] - ORIGIN[1]) * 0.5, cam[2] - ORIGIN[2] - w[1] * dr];
      const k = 1 / Math.sqrt(1 + (o[0] ** 2 + o[1] ** 2 + o[2] ** 2) / (350 * 350));
      u.set(
        o.map((x) => x * k),
        8,
      );
    }
    const px = (2 * f.camRight[3]) / fr.height,
      lod = Math.log2(px / (6.2832 / PANO[0]));
    u[11] = lod < -0.3 && !this.off('skySharp') ? -1 : Math.max(0, lod - 0.5);
    this.active = null;
    u[15] = 0;
    u.set([K.contrast, K.sunDisc, K.sat ?? 1, K.soft ?? 0], 28);
    u.set(K.lo, 36);
    u.set(K.hi, 40);
    u.set([K.even, K.relief, K.leeLift, K.leeRelief], 44);
    this.d.queue.writeBuffer(this.ub, 0, u);
  }
  renderEnv(enc, fr, env) {
    if (!this.bg) return;
    this.envBG ||= this.d.createBindGroup({
      layout: this.envLayout,
      entries: [{ binding: 0, resource: env.src.createView({ dimension: '2d-array', mipLevelCount: 1 }) }],
    });
    const p = enc.beginComputePass();
    p.setPipeline(this.envPipe);
    p.setBindGroup(0, this.eng.globalBG);
    p.setBindGroup(1, this.bg);
    p.setBindGroup(2, this.envBG);
    p.dispatchWorkgroups(32, 32, 6);
    p.end();
  }
  drawSky(pass) {
    if (!this.bg || this.off('sky')) return;
    pass.setPipeline(this.pipe);
    pass.setBindGroup(1, this.bg);
    pass.draw(3);
  }
  idleTransparent() {
    return true;
  }
  drawTransparent() {}
  dispose() {
    this.dead = true;
    this.owned?.forEach((t) => t.destroy());
  }
}
