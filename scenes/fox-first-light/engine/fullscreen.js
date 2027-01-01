import { COMMON_WGSL } from './common.js';
import { FULLSCREEN_VS, shader } from './gpu.js';

export function screenPass(renderer, label, code, targets, opts = {}) {
  const device = renderer.device;
  const mod = shader(device, COMMON_WGSL + FULLSCREEN_VS + code, label);
  const layout1 = device.createBindGroupLayout({ entries: opts.entries || [] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [renderer.frameLayout, layout1] });
  const pipe = device.createRenderPipeline({
    label,
    layout,
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: {
      module: mod,
      entryPoint: opts.entry || 'fsMain',
      targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)),
    },
    primitive: { topology: 'triangle-list' },
    depthStencil: opts.depthStencil,
  });
  return {
    pipe,
    layout1,
    bind(resources) {
      return device.createBindGroup({
        layout: layout1,
        entries: resources.map((r, i) => ({ binding: i, resource: r })),
      });
    },
    run(enc, bg, views, clear) {
      const pass = enc.beginRenderPass({
        colorAttachments: views.map((v) => ({
          view: v,
          loadOp: clear ? 'clear' : 'load',
          clearValue: clear || [0, 0, 0, 0],
          storeOp: 'store',
        })),
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, opts.frameBG || renderer.frameBG);
      pass.setBindGroup(1, bg);
      pass.draw(3);
      pass.end();
    },
  };
}

export const E = {
  tex: (b, sampleType = 'float', viewDimension = '2d') => ({
    binding: b,
    visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
    texture: { sampleType, viewDimension },
  }),
  depth: (b) => ({
    binding: b,
    visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
    texture: { sampleType: 'depth' },
  }),
  smp: (b) => ({
    binding: b,
    visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
    sampler: { type: 'filtering' },
  }),
  ubo: (b) => ({
    binding: b,
    visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE | GPUShaderStage.VERTEX,
    buffer: { type: 'uniform' },
  }),
  sbuf: (b) => ({
    binding: b,
    visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
    buffer: { type: 'read-only-storage' },
  }),
};
