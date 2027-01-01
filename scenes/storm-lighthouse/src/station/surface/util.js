import { FULLSCREEN_VS } from '../../engine/gpu.js';

export const pipeR = (d, desc) =>
  d.createRenderPipelineAsync(desc).catch((e) => {
    console.error('[surface]', desc.label, e.message);
    return d.createRenderPipeline(desc);
  });
export const pipeC = (ctx, code, label, layouts, entry = 'main') => {
  const desc = {
    label,
    layout: layouts ? ctx.device.createPipelineLayout({ bindGroupLayouts: layouts }) : 'auto',
    compute: { module: ctx.shader(code, label), entryPoint: entry },
  };
  return ctx.device.createComputePipelineAsync(desc).catch((e) => {
    console.error('[surface]', label, e.message);
    return ctx.device.createComputePipeline(desc);
  });
};
export const pipeF = (ctx, code, label, targets, layouts, extra = {}) => {
  const mod = ctx.shader(FULLSCREEN_VS + '\n' + code, label);
  return pipeR(ctx.device, {
    label,
    layout: layouts ? ctx.device.createPipelineLayout({ bindGroupLayouts: layouts }) : 'auto',
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: {
      module: mod,
      entryPoint: 'fs',
      targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)),
    },
    ...extra,
  });
};

export function layout(d, spec) {
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
  return d.createBindGroupLayout({
    entries: spec.map((s, binding) => {
      const e = { binding, visibility: vis };
      const [k, f] = s.split(':');
      if (k === 'u') e.buffer = {};
      else if (k === 's') e.buffer = { type: 'read-only-storage' };
      else if (k === 'w') {
        e.buffer = { type: 'storage' };
        e.visibility = GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT;
      } else if (k === 't') e.texture = {};
      else if (k === 'n') e.texture = { sampleType: 'unfilterable-float' };
      else if (k === '3') e.texture = { viewDimension: '3d' };
      else if (k === 'a') e.texture = { viewDimension: '2d-array' };
      else if (k === 'd') e.texture = { sampleType: 'depth' };
      else if (k === 'D') e.texture = { sampleType: 'depth', viewDimension: '2d-array' };
      else if (k === 'f') e.sampler = {};
      else if (k[0] === 'W') {
        e.visibility = GPUShaderStage.COMPUTE;
        e.storageTexture = {
          format: f,
          viewDimension: k === 'W3' ? '3d' : k === 'Wa' ? '2d-array' : '2d',
          access: 'write-only',
        };
      }
      return e;
    }),
  });
}
export const bg = (d, lay, res) =>
  d.createBindGroup({
    layout: lay,
    entries: res.map((r, binding) => ({
      binding,
      resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
    })),
  });
export async function submitWait(d, fn) {
  const e = d.createCommandEncoder();
  fn(e);
  d.queue.submit([e.finish()]);
  await d.queue.onSubmittedWorkDone();
}
export function fsPass(enc, views, pipe, groups, clear = [0, 0, 0, 0], firstV = 0) {
  const p = enc.beginRenderPass({
    colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: clear })),
  });
  p.setPipeline(pipe);
  groups.forEach((g, i) => p.setBindGroup(i, g));
  p.draw(3, 1, firstV);
  p.end();
}
export function toHalf(v) {
  _f[0] = v;
  const x = _i[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 1023);
}
const _f = new Float32Array(1),
  _i = new Uint32Array(_f.buffer);
