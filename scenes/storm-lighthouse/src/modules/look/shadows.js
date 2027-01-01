import * as M from '../../lib/math.js';
import { fullscreenPipeline } from '../../engine/gpu.js';
import { keep } from '../../engine/loader.js';
import { CEIL_EXTENT, CEIL_LO, CEIL_HI, FLASH_R, FLASH_C } from './params.js';

const HN = 512;
const SN = 384;
const LIT = 2;

const BAKE = /* wgsl */ `
@group(0) @binding(0) var hTex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> u: array<vec4f, 2>; //
fn H(xz: vec2f) -> f32 {
  let uv = xz / (2.0 * u[1].x) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return -50.0; }
  return textureSampleLevel(hTex, smp, uv, 0.0).r;
}
@fragment fn fs(i: FsOut) -> @builtin(frag_depth) f32 {
  let xz = (i.uv * 2.0 - 1.0) * ${CEIL_EXTENT}.0;
  let here = H(xz);
  var dir: vec2f; var reach: f32;
  if (u[0].w < 0.5) { dir = normalize(u[0].xz); reach = 1600.0; }
  else { let d = u[0].xz - xz; reach = max(length(d), 1.0); dir = d / reach; reach = min(reach - 20.0, 1800.0); }
  let span = length(u[0].xz - xz);
  let texel = 2.0 * u[1].x / ${SN}.0;
  var best = -1000.0;
  for (var k = 0; k < 72; k++) {
    let f = f32(k) / 71.0;
    let s = texel * 0.75 + f * f * 0.6 * reach + f * 0.4 * reach;
    if (s > reach) { break; }
    let h = H(xz + dir * s);
    var c: f32;
    if (u[0].w < 0.5) { c = h - s * u[0].y / max(length(u[0].xz), 1e-3); }
    else { c = (h * span - u[0].y * s) / max(span - s, 1.0); }
    best = max(best, c);
  }
  //
  if (best < here - 0.5 && best < 0.0) { best = -64.0; }
  return clamp((best - ${CEIL_LO}.0) / ${CEIL_HI - CEIL_LO}.0, 0.0, 1.0);
}`;

export function flashShadowMat(L) {
  const eye = M.mad(FLASH_C, L, FLASH_R * 2);
  const up = Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
  return M.mul(M.orthoRev(-FLASH_R, FLASH_R, -FLASH_R, FLASH_R, 0.1, FLASH_R * 4), M.lookAt(eye, FLASH_C, up));
}

export class LookShadows {
  constructor(engine) {
    this.engine = engine;
    const d = (this.device = engine.device);
    const S = engine.beamShadowSize;
    const old = engine.beamShadow;
    this.tex = d.createTexture({
      label: 'beamShadow+look',
      size: [S, S, 5],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    engine.beamShadow = this.tex;
    engine.globalBG = engine.makeGlobalBG(
      engine.keyShadow.createView(),
      this.tex.createView({ dimension: '2d-array' }),
    );
    old.destroy();
    this.size = HN;
    this.views = [2, 3, 4].map((l) => this.tex.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 }));
    keep(
      d,
      this,
      'pipe',
      fullscreenPipeline(d, null, {
        label: 'lookCeiling',
        code: BAKE,
        targets: [],
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
        later: true,
      }),
    );
    this.ub = [0, 1].map(() => d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.vb = d.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.vbg = d.createBindGroup({
      layout: engine.viewLayout,
      entries: [{ binding: 0, resource: { buffer: this.vb, size: 256 } }],
    });
    this.keyDone = false;
    this.flashEv = null;
  }
  buildHeights() {
    this.tried = true;
    const w = this.engine.services.world,
      st = this.engine.services.stack;
    let fn, ext;
    if (w && typeof w.height === 'function') {
      fn = (x, z) => w.height(x, z);
      ext = Math.min(w.extent || 1536, CEIL_EXTENT);
    } else if (st && st.groundHeight) {
      fn = (x, z) => st.groundHeight(x, z);
      ext = 128;
    } else return;
    this.ext = ext;
    const data = new Float32Array(SN * SN);
    for (let j = 0; j < SN; j++)
      for (let i = 0; i < SN; i++) {
        const h = fn((((i + 0.5) / SN) * 2 - 1) * ext, (((j + 0.5) / SN) * 2 - 1) * ext);
        data[j * SN + i] = Number.isFinite(h) ? Math.max(h, -50) : -50;
      }
    const d = this.device;
    const f32 = this.engine.features?.has('float32-filterable');
    this.hTex = d.createTexture({
      size: [SN, SN],
      format: f32 ? 'r32float' : 'r16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    if (f32) d.queue.writeTexture({ texture: this.hTex }, data, { bytesPerRow: SN * 4 }, [SN, SN]);
    else
      d.queue.writeTexture({ texture: this.hTex }, Uint16Array.from(data, toHalf), { bytesPerRow: SN * 2 }, [SN, SN]);
    this.bgs = this.ub.map((b) =>
      d.createBindGroup({
        layout: this.pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: this.hTex.createView() },
          { binding: 1, resource: this.engine.samplers.clamp },
          { binding: 2, resource: { buffer: b } },
        ],
      }),
    );
  }
  bake(enc, slot, v, mode) {
    this.device.queue.writeBuffer(this.ub[slot], 0, new Float32Array([v[0], v[1], v[2], mode, this.ext, 0, 0, 0]));
    const p = enc.beginRenderPass({
      label: 'lookCeiling',
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.views[slot],
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
        depthClearValue: 0,
      },
    });
    p.setViewport(0, 0, HN, HN, 0, 1);
    p.setPipeline(this.pipe);
    p.setBindGroup(0, this.bgs[slot]);
    p.draw(3);
    p.end();
  }
  update(enc, fr, lightPos) {
    if (!this.tried) this.buildHeights();
    const f = fr.frame.views;
    if (this.hTex && !this.keyDone) {
      this.bake(enc, 0, f.keyDir, 0);
      this.keyDone = true;
    }
    const tl = this.engine.timeline;
    if (!tl) return;
    let ev = this.engine.tlState?.flashEvent;
    if (!ev)
      for (const e of tl.lightning) {
        const dt = e.t0 - fr.t;
        if (dt > 0 && dt < 0.3) {
          ev = e;
          break;
        }
      }
    if (!ev || ev === this.flashEv) return;
    this.flashEv = ev;
    const lp = lightPos(ev);
    const L = M.norm(M.sub(lp, [0, 30, 0]));
    if (this.hTex) this.bake(enc, 1, lp, 1);
    const vb = new Float32Array(64);
    vb.set(flashShadowMat(L));
    vb.set([...L, 0], 16);
    this.device.queue.writeBuffer(this.vb, 0, vb);
    const p = enc.beginRenderPass({
      label: 'lookFlashShadow',
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.views[LIT],
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
        depthClearValue: 0,
      },
    });
    p.setBindGroup(0, this.engine.globalBGShadowPass);
    p.setBindGroup(1, this.vbg, [0]);
    for (const m of this.engine.modules) m.drawShadow?.(p, fr, 0);
    p.end();
  }
}

const fb = new Float32Array(1),
  ib = new Uint32Array(fb.buffer);
function toHalf(v) {
  fb[0] = v;
  const x = ib[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 1023);
}
