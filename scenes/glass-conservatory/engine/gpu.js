import { hookDevice as fineHook } from '../world/fine/hook.js';

export async function createDevice(quiet) {
  if (!navigator.gpu) throw new Error('WebGPU not available');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('No WebGPU adapter');
  const want = [
    'float32-filterable',
    'rg11b10ufloat-renderable',
    'depth-clip-control',
    'dual-source-blending',
    'shader-f16',
    'float32-blendable',
  ];
  const requiredFeatures = want.filter((f) => adapter.features.has(f));
  const device = await adapter.requestDevice({
    requiredFeatures,
    requiredLimits: {
      maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 1 << 30),
      maxBufferSize: Math.min(adapter.limits.maxBufferSize, 1 << 30),
      maxColorAttachmentBytesPerSample: Math.min(adapter.limits.maxColorAttachmentBytesPerSample, 64),
      maxSampledTexturesPerShaderStage: Math.min(adapter.limits.maxSampledTexturesPerShaderStage, 32),
      maxStorageBuffersPerShaderStage: Math.min(adapter.limits.maxStorageBuffersPerShaderStage, 10),
    },
  });
  fineHook(device, quiet);
  if (quiet) return { adapter, device, features: new Set(requiredFeatures) };
  device.lost.then((i) => {
    if (i.reason !== 'destroyed') console.error('WebGPU device lost:', i.message);
  });
  device.addEventListener?.('uncapturederror', (e) => console.error('WebGPU error:', e.error.message));
  return { adapter, device, features: new Set(requiredFeatures) };
}

export function buffer(device, data, usage, label) {
  const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const b = device.createBuffer({ size, usage, mappedAtCreation: true, label });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
}

export function shader(device, code, label) {
  const m = device.createShaderModule({ code, label });
  m.getCompilationInfo().then((info) => {
    for (const msg of info.messages)
      if (msg.type === 'error') {
        const lines = code.split('\n');
        console.error(
          `[${label}] ${msg.lineNum}:${msg.linePos} ${msg.message}\n` +
            lines
              .slice(Math.max(0, msg.lineNum - 3), msg.lineNum + 2)
              .map((l, i) => `${Math.max(0, msg.lineNum - 3) + i + 1}: ${l}`)
              .join('\n'),
        );
      }
  });
  return m;
}

export const FULLSCREEN_VS = /* wgsl */ `
struct FSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FSOut {
  var o: FSOut; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}`;

export function fullscreenPipeline(device, code, format, opts = {}) {
  const module = shader(device, FULLSCREEN_VS + code, opts.label || 'fullscreen');
  return device.createRenderPipeline({
    label: opts.label,
    layout: opts.layout || 'auto',
    vertex: { module, entryPoint: 'vsFull' },
    fragment: {
      module,
      entryPoint: opts.entry || 'fs',
      targets: (Array.isArray(format) ? format : [format]).map((f) => ({ format: f, blend: opts.blend })),
    },
    primitive: { topology: 'triangle-list' },
    ...(opts.depthStencil ? { depthStencil: opts.depthStencil } : {}),
    ...(opts.multisample ? { multisample: opts.multisample } : {}),
  });
}

export function tex(device, w, h, format, usage, opts = {}) {
  return device.createTexture({
    size: [Math.max(1, w), Math.max(1, h), opts.depth || 1],
    format,
    usage,
    mipLevelCount: opts.mips || 1,
    sampleCount: opts.samples || 1,
    dimension: opts.dimension || '2d',
    label: opts.label,
    viewFormats: opts.viewFormats,
  });
}

export function mipGenerator(device) {
  const pipes = {};
  const samp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  return (texture, format, layers = 1) => {
    if (!pipes[format])
      pipes[format] = fullscreenPipeline(
        device,
        `
      @group(0) @binding(0) var s: sampler; @group(0) @binding(1) var t: texture_2d<f32>;
      @fragment fn fs(i: FSOut) -> @location(0) vec4f { return textureSampleLevel(t, s, i.uv, 0.0); }`,
        format,
        { label: 'mipgen' },
      );
    const pipe = pipes[format];
    const enc = device.createCommandEncoder();
    for (let l = 0; l < layers; l++)
      for (let m = 1; m < texture.mipLevelCount; m++) {
        const src = texture.createView({ baseMipLevel: m - 1, mipLevelCount: 1, baseArrayLayer: l, dimension: '2d' });
        const dst = texture.createView({ baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, dimension: '2d' });
        const bg = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: samp },
            { binding: 1, resource: src },
          ],
        });
        const p = enc.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(pipe);
        p.setBindGroup(0, bg);
        p.draw(3);
        p.end();
      }
    device.queue.submit([enc.finish()]);
  };
}
