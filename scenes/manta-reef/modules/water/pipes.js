import { shaderModule } from '../../engine/gpu.js';

function entry(binding, decl, visibility) {
  const e = { binding, visibility };
  let m;
  if (/var<uniform>/.test(decl)) e.buffer = { type: 'uniform' };
  else if (/var<storage,\s*read_write>/.test(decl)) e.buffer = { type: 'storage' };
  else if (/var<storage/.test(decl)) e.buffer = { type: 'read-only-storage' };
  else if ((m = /texture_storage_2d<(\w+)/.exec(decl))) e.storageTexture = { access: 'write-only', format: m[1] };
  else if (/texture_depth_2d/.test(decl)) e.texture = { sampleType: 'depth' };
  else if (/texture_2d/.test(decl)) e.texture = { sampleType: 'float' };
  else if (/sampler/.test(decl)) e.sampler = { type: 'filtering' };
  else throw new Error('water: unknown binding ' + decl);
  return e;
}

function make(device, code, label, visibility) {
  const entries = [...code.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*([^;]+);/g)].map((m) =>
    entry(+m[1], m[2], visibility),
  );
  const bgl = device.createBindGroupLayout({ label, entries });
  return {
    module: shaderModule(device, code, label),
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    group: (res) =>
      device.createBindGroup({
        layout: bgl,
        entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      }),
  };
}

export function computePipe(device, code, label) {
  const { module, layout, group } = make(device, code, label, GPUShaderStage.COMPUTE);
  return { pipe: device.createComputePipeline({ label, layout, compute: { module, entryPoint: 'main' } }), group };
}

export function screenPipe(device, code, label, format, vs = 'vsFull') {
  const { module, layout, group } = make(device, code, label, GPUShaderStage.FRAGMENT);
  return {
    pipe: device.createRenderPipeline({
      label,
      layout,
      vertex: { module, entryPoint: vs },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    }),
    group,
  };
}
