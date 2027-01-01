import { lazy } from '../../engine/compile.js';
import { shader } from '../../engine/gpu.js';

const ent = (c, binding, visibility) => {
  const e = { binding, visibility };
  if (c === 'u') e.buffer = { type: 'uniform' };
  else if (c === 'r') e.buffer = { type: 'read-only-storage' };
  else if (c === 'w') e.buffer = { type: 'storage' };
  else if (c === 'd') e.texture = { sampleType: 'depth' };
  else if (c === 'D') e.texture = { sampleType: 'depth', viewDimension: '2d-array' };
  else if (c === 't') e.texture = { sampleType: 'unfilterable-float' };
  else if (c === 'f') e.texture = { sampleType: 'float' };
  else if (c === 'v') e.texture = { sampleType: 'float', viewDimension: '3d' };
  else if (c === 's') e.storageTexture = { access: 'write-only', format: 'rgba16float' };
  else if (c === 'S') e.storageTexture = { access: 'write-only', format: 'r32float' };
  else if (c === 'm') e.sampler = { type: 'comparison' };
  return e;
};
export function group(dev, spec, res, vis = GPUShaderStage.COMPUTE) {
  const entries = [];
  let b = 0;
  for (const tok of spec.includes(',') ? spec.split(',') : [...spec]) {
    const [c, at] = tok.split('@');
    if (at) b = +at;
    entries.push(ent(c, b++, vis));
  }
  const layout = dev.createBindGroupLayout({ entries });
  const bind = (rs) =>
    dev.createBindGroup({
      layout,
      entries: rs.map((x, i) => ({
        binding: entries[i].binding,
        resource: x instanceof GPUBuffer ? { buffer: x } : x,
      })),
    });
  return { layout, bind, bg: res && bind(res), ent };
}
export function kernel(dev, layouts, code, entry, label) {
  const module = typeof code === 'string' ? shader(dev, code, label || entry) : code;
  return dev.createComputePipeline({
    label: label || entry,
    layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }),
    compute: { module, entryPoint: entry },
  });
}
export const rwBuf = (dev, size, label, extra = 0) =>
  dev.createBuffer({
    size: Math.max(64, Math.ceil(size / 16) * 16),
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra,
    label,
  });
export const pack = (n) => {
  const a = new Float32Array(n);
  return { f: a, u: new Uint32Array(a.buffer) };
};
export const un8 = (x, y, z, w) => {
  const c = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return (c(x) | (c(y) << 8) | (c(z) << 16) | (c(w) << 24)) >>> 0;
};
export const sn8 = (x, y, z, w = 0) => {
  const c = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
  return (c(x) | (c(y) << 8) | (c(z) << 16) | (c(w) << 24)) >>> 0;
};

export const lazyKernel = (dev, layouts, module, entry) =>
  lazy(
    dev,
    {
      label: entry,
      layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }),
      compute: { module, entryPoint: entry },
    },
    true,
  );
