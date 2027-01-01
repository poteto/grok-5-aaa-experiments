export const gpuTap = { buffer: null, shader: null };
export function createBuffer(device, data, usage, label) {
  const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const buf = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST, label, mappedAtCreation: true });
  new Uint8Array(buf.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  buf.unmap();
  return gpuTap.buffer ? gpuTap.buffer(buf, label) : buf;
}
export const vertexBuffer = (d, data, label) =>
  createBuffer(d, data, GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE, label);
export const indexBuffer = (d, data, label) =>
  createBuffer(d, data, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, label);
export const storageBuffer = (d, data, label) => createBuffer(d, data, GPUBufferUsage.STORAGE, label);
export function uniformBuffer(d, size, label) {
  return d.createBuffer({
    size: Math.ceil(size / 16) * 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label,
  });
}

export function shader(device, code, label) {
  if (gpuTap.shader) code = gpuTap.shader(code, label);
  const mod = device.createShaderModule({ code, label });
  mod.getCompilationInfo().then((info) => {
    for (const m of info.messages)
      if (m.type === 'error') {
        const lines = code.split('\n');
        const ctx = lines
          .slice(Math.max(0, m.lineNum - 3), m.lineNum + 2)
          .map((l, i) => `${Math.max(0, m.lineNum - 3) + i + 1}: ${l}`)
          .join('\n');
        console.error(`[shader ${label}] ${m.message}\n${ctx}`);
        globalThis.__foxErrors?.push(`[shader ${label}] ${m.lineNum}:${m.linePos} ${m.message}`);
      }
  });
  return mod;
}

export function texture(device, w, h, format, usage, extra = {}) {
  return device.createTexture({
    size: [Math.max(1, w), Math.max(1, h), extra.layers || 1],
    format,
    usage,
    mipLevelCount: extra.mips || 1,
    label: extra.label,
    dimension: extra.dimension || '2d',
    sampleCount: extra.samples || 1,
  });
}

export const FULLSCREEN_VS = /* wgsl */ `
struct FSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FSOut {
  var o: FSOut;
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}`;

export function fullscreenPipeline(device, code, targets, opts = {}) {
  const mod = shader(device, FULLSCREEN_VS + code, opts.label);
  return device.createRenderPipeline({
    label: opts.label,
    layout: opts.layout || 'auto',
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: {
      module: mod,
      entryPoint: opts.entry || 'fsMain',
      targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)),
    },
    primitive: { topology: 'triangle-list' },
    depthStencil: opts.depthStencil,
  });
}

export function bindGroup(device, pipeline, index, entries) {
  return device.createBindGroup({
    layout: pipeline.getBindGroupLayout(index),
    entries: entries.map((e, i) => ({
      binding: e.binding ?? i,
      resource: e.resource ?? (e.buffer ? { buffer: e.buffer } : e),
    })),
  });
}

const mipPipes = new Map();
export function generateMips(device, tex, encoder) {
  const format = tex.format;
  if (!mipPipes.has(format)) {
    mipPipes.set(
      format,
      fullscreenPipeline(
        device,
        /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fsMain(i: FSOut) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`,
        [format],
        { label: 'mips' },
      ),
    );
  }
  const pipe = mipPipes.get(format);
  const smp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const enc = encoder || device.createCommandEncoder();
  const layers = tex.depthOrArrayLayers;
  for (let l = 0; l < layers; l++) {
    for (let m = 1; m < tex.mipLevelCount; m++) {
      const srcV = tex.createView({
        dimension: '2d',
        baseMipLevel: m - 1,
        mipLevelCount: 1,
        baseArrayLayer: l,
        arrayLayerCount: 1,
      });
      const dstV = tex.createView({
        dimension: '2d',
        baseMipLevel: m,
        mipLevelCount: 1,
        baseArrayLayer: l,
        arrayLayerCount: 1,
      });
      const bg = device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: srcV },
          { binding: 1, resource: smp },
        ],
      });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: dstV, loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
    }
  }
  if (!encoder) device.queue.submit([enc.finish()]);
}
