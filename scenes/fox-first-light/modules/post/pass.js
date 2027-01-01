import { COMMON_WGSL } from '../../engine/common.js';
import { FULLSCREEN_VS, shader } from '../../engine/gpu.js';

const VIS = GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
export const B = {
  tex: (b) => ({ binding: b, visibility: VIS, texture: { sampleType: 'float' } }),
  utex: (b) => ({ binding: b, visibility: VIS, texture: { sampleType: 'unfilterable-float' } }),
  depth: (b) => ({ binding: b, visibility: VIS, texture: { sampleType: 'depth' } }),
  nsmp: (b) => ({ binding: b, visibility: VIS, sampler: { type: 'non-filtering' } }),
  ubo: (b) => ({ binding: b, visibility: VIS, buffer: { type: 'uniform' } }),
};

export function makePass(r, label, code, entries, targets) {
  return globalThis.__perfTiles
    ? globalThis.__perfTiles(r, makePass0, label, code, entries, targets)
    : makePass0(r, label, code, entries, targets);
}
function makePass0(r, label, code, entries, targets) {
  const device = r.device;
  const mod = shader(device, COMMON_WGSL + FULLSCREEN_VS + code, label);
  const layout1 = device.createBindGroupLayout({ label, entries });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, layout1] });
  const pipe = device.createRenderPipeline({
    label,
    layout,
    vertex: { module: mod, entryPoint: 'vsFull' },
    fragment: {
      module: mod,
      entryPoint: 'fsMain',
      targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)),
    },
    primitive: { topology: 'triangle-list' },
  });
  return {
    pipe,
    bind(res) {
      return device.createBindGroup({
        layout: layout1,
        entries: Object.entries(res).map(([b, v]) => ({
          binding: +b,
          resource: v instanceof GPUBuffer ? { buffer: v } : v,
        })),
      });
    },
    run(enc, bg, views, load = false) {
      const pass = enc.beginRenderPass({
        colorAttachments: views.map((v) => ({
          view: v,
          loadOp: load ? 'load' : 'clear',
          clearValue: [0, 0, 0, 0],
          storeOp: 'store',
        })),
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, r.frameBG);
      pass.setBindGroup(1, bg);
      pass.draw(3);
      pass.end();
    },
  };
}
