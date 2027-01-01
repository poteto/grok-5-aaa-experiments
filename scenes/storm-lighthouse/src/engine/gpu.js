import { renderPipe, computePipe, whenReady } from './loader.js';
export const HDR_FORMAT = 'rgba16float';
export const VELOCITY_FORMAT = 'rg16float';
export const DEPTH_FORMAT = 'depth32float';

export async function createDevice() {
  if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('No WebGPU adapter found.');
  const want = ['float32-filterable', 'rg11b10ufloat-renderable', 'shader-f16', 'float32-blendable'];
  const requiredFeatures = want.filter((f) => adapter.features.has(f));
  const L = adapter.limits;
  const requiredLimits = {
    maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 1 << 30),
    maxBufferSize: Math.min(L.maxBufferSize, 1 << 30),
    maxColorAttachmentBytesPerSample: Math.min(L.maxColorAttachmentBytesPerSample, 64),
    maxComputeWorkgroupStorageSize: Math.min(L.maxComputeWorkgroupStorageSize, 32768),
    maxStorageTexturesPerShaderStage: Math.min(L.maxStorageTexturesPerShaderStage, 8),
    maxSampledTexturesPerShaderStage: Math.min(L.maxSampledTexturesPerShaderStage, 32),
  };
  const device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
  const errors = [];
  device.addEventListener('uncapturederror', (e) => {
    const msg = e.error?.message || String(e.error);
    if (errors.length < 50) errors.push(msg);
    console.error('[webgpu]', msg);
  });
  device.lost.then((info) => {
    if (info.reason !== 'destroyed') console.error('[webgpu] device lost:', info.message);
  });
  return { adapter, device, errors, features: new Set(requiredFeatures) };
}

export class ShaderLib {
  constructor() {
    this.chunks = new Map();
  }
  add(name, code) {
    this.chunks.set(name, code);
    return this;
  }
  has(name) {
    return this.chunks.has(name);
  }
  resolve(code, seen = new Set()) {
    return code.replace(/^[ \t]*\/\/[ \t]*#include[ \t]+([\w\-./]+)[ \t]*$/gm, (_, name) => {
      if (seen.has(name)) return '';
      seen.add(name);
      const c = this.chunks.get(name);
      if (c === undefined) throw new Error('Unknown shader include: ' + name);
      return `\n// ---- begin ${name}\n${this.resolve(c, seen)}\n// ---- end ${name}\n`;
    });
  }
}

export function makeShaderModule(device, lib, code, label) {
  const src = lib ? lib.resolve(code) : code;
  const mod = device.createShaderModule({ code: src, label });
  mod.getCompilationInfo().then((info) => {
    for (const m of info.messages) {
      if (m.type === 'error') {
        const lines = src.split('\n');
        const ctx = lines
          .slice(Math.max(0, m.lineNum - 3), m.lineNum + 2)
          .map((l, i) => `${Math.max(0, m.lineNum - 3) + i + 1}: ${l}`)
          .join('\n');
        console.error(`[wgsl] ${label}: ${m.message}\n${ctx}`);
      }
    }
  });
  mod.__src = src;
  return mod;
}

export function createBuffer(device, data, usage, label) {
  const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const buf = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST, label, mappedAtCreation: true });
  new Uint8Array(buf.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  buf.unmap();
  return buf;
}

export function uniformBuffer(device, size, label) {
  return device.createBuffer({
    size: Math.ceil(size / 16) * 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label,
  });
}

export function storageBuffer(device, size, label, extra = 0) {
  return device.createBuffer({
    size: Math.max(16, Math.ceil(size / 16) * 16),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra,
    label,
  });
}

export const FULLSCREEN_VS = /* wgsl */ `
struct FsOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FsOut {
  var o: FsOut;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}`;

export function fullscreenPipeline(
  device,
  lib,
  { label, code, targets, bindGroupLayouts, blend, depthStencil, fsEntry = 'fs', constants, later },
) {
  const mod = makeShaderModule(device, lib, FULLSCREEN_VS + '\n' + code, label);
  const layout = bindGroupLayouts ? device.createPipelineLayout({ bindGroupLayouts }) : 'auto';
  const desc = {
    label,
    layout,
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: {
      module: mod,
      entryPoint: fsEntry,
      targets: targets.map((t) => (typeof t === 'string' ? { format: t, blend } : t)),
      constants,
    },
    primitive: { topology: 'triangle-list' },
    depthStencil,
  };
  return later ? renderPipe(device, desc) : device.createRenderPipeline(desc);
}

export function computePipeline(device, lib, { label, code, entry = 'main', bindGroupLayouts, constants, later }) {
  const mod = makeShaderModule(device, lib, code, label);
  const layout = bindGroupLayouts ? device.createPipelineLayout({ bindGroupLayouts }) : 'auto';
  const desc = { label, layout, compute: { module: mod, entryPoint: entry, constants } };
  return later ? computePipe(device, desc) : device.createComputePipeline(desc);
}

export function bindGroup(device, layout, entries, label) {
  return device.createBindGroup({
    label,
    layout,
    entries: entries
      .map((e, i) => {
        if (e === null || e === undefined) return null;
        if (e.binding !== undefined && e.resource !== undefined) return e;
        const resource = e instanceof GPUBuffer ? { buffer: e } : e;
        return { binding: i, resource };
      })
      .filter(Boolean),
  });
}

const MIP_CODE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(i: FsOut) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`;

export class MipGenerator {
  constructor(device) {
    this.device = device;
    this.pipes = new Map();
    this.coming = new Map();
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    this.cache = new WeakMap();
  }
  pipe(format) {
    if (!this.pipes.has(format))
      this.pipes.set(
        format,
        fullscreenPipeline(this.device, null, { label: 'mipgen-' + format, code: MIP_CODE, targets: [format] }),
      );
    return this.pipes.get(format);
  }
  prepare(format) {
    if (this.pipes.has(format)) return undefined;
    if (!this.coming.has(format))
      this.coming.set(
        format,
        whenReady(
          this.device,
          [
            fullscreenPipeline(this.device, null, {
              label: 'mipgen-' + format,
              code: MIP_CODE,
              targets: [format],
              later: true,
            }),
          ],
          (p) => {
            if (!this.pipes.has(format)) this.pipes.set(format, p);
          },
        ),
      );
    return this.coming.get(format);
  }
  generate(enc, tex, layers = tex.depthOrArrayLayers) {
    const pipe = this.pipe(tex.format);
    let entry = this.cache.get(tex);
    if (!entry) {
      entry = [];
      for (let l = 0; l < layers; l++)
        for (let m = 1; m < tex.mipLevelCount; m++) {
          const src = tex.createView({
            dimension: '2d',
            baseMipLevel: m - 1,
            mipLevelCount: 1,
            baseArrayLayer: l,
            arrayLayerCount: 1,
          });
          const dst = tex.createView({
            dimension: '2d',
            baseMipLevel: m,
            mipLevelCount: 1,
            baseArrayLayer: l,
            arrayLayerCount: 1,
          });
          const bg = this.device.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: src },
              { binding: 1, resource: this.sampler },
            ],
          });
          entry.push({ dst, bg });
        }
      this.cache.set(tex, entry);
    }
    for (const { dst, bg } of entry) {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
    }
  }
}
