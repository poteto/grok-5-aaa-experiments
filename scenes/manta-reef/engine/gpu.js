import { recordLayouts } from './warmup.js';

export async function createDevice() {
  if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('No WebGPU adapter found.');
  const want = [
    'float32-filterable',
    'rg11b10ufloat-renderable',
    'timestamp-query',
    'shader-f16',
    'indirect-first-instance',
  ];
  const requiredFeatures = want.filter((f) => adapter.features.has(f));
  const requiredLimits = {};
  for (const k of [
    'maxStorageBufferBindingSize',
    'maxBufferSize',
    'maxSampledTexturesPerShaderStage',
    'maxStorageTexturesPerShaderStage',
  ]) {
    if (adapter.limits[k] !== undefined)
      requiredLimits[k] = Math.min(adapter.limits[k], k.includes('Size') ? 1 << 30 : 32);
  }
  const device = await adapter.requestDevice({ requiredFeatures, requiredLimits });
  device.lost.then((info) => {
    if (info.reason !== 'destroyed') console.error('WebGPU device lost:', info.message);
  });
  device.addEventListener?.('uncapturederror', (e) => console.error('WebGPU error:', e.error?.message));
  recordLayouts(device);
  return { adapter, device, features: new Set(requiredFeatures) };
}

export function createBuffer(device, data, usage, label = '') {
  const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const buf = device.createBuffer({ label, size, usage, mappedAtCreation: true });
  new Uint8Array(buf.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  buf.unmap();
  return buf;
}

export function uniformBuffer(device, size, label = '') {
  return device.createBuffer({
    label,
    size: Math.ceil(size / 16) * 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
}

export function storageBuffer(device, sizeOrData, label = '', extraUsage = 0) {
  if (typeof sizeOrData === 'number') {
    return device.createBuffer({
      label,
      size: Math.max(16, Math.ceil(sizeOrData / 16) * 16),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extraUsage,
    });
  }
  return createBuffer(device, sizeOrData, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extraUsage, label);
}

export function shaderModule(device, code, label = '') {
  const mod = device.createShaderModule({ code, label });
  mod.getCompilationInfo?.().then((info) => {
    for (const m of info.messages) {
      if (m.type === 'error') {
        const lines = code.split('\n');
        const ctx = lines
          .slice(Math.max(0, m.lineNum - 3), m.lineNum + 2)
          .map((l, i) => `${Math.max(0, m.lineNum - 3) + i + 1}: ${l}`)
          .join('\n');
        console.error(`WGSL error in ${label}: ${m.message}\n${ctx}`);
      }
    }
  });
  return mod;
}

export const VERTEX_FLOATS = 16;
export const VERTEX_LAYOUT = {
  arrayStride: VERTEX_FLOATS * 4,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' },
    { shaderLocation: 3, offset: 32, format: 'float32x4' },
    { shaderLocation: 4, offset: 48, format: 'float32x4' },
  ],
};
export const VERTEX_STRUCT_WGSL = `
struct VIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) color: vec4f,
  @location(4) extra: vec4f,
};
`;

export const FULLSCREEN_VS = `
struct FSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> FSOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: FSOut; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
`;
