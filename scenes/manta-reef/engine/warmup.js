const recorders = new WeakMap();

export function recordLayouts(device) {
  if (recorders.has(device)) return recorders.get(device);
  const groups = new WeakMap(),
    layouts = new WeakMap();
  const makeGroup = device.createBindGroupLayout.bind(device),
    makeLayout = device.createPipelineLayout.bind(device);
  device.createBindGroupLayout = (d) => {
    const l = makeGroup(d);
    try {
      groups.set(
        l,
        Array.from(d.entries, (e) => ({ ...e })),
      );
    } catch {}
    return l;
  };
  device.createPipelineLayout = (d) => {
    const l = makeLayout(d);
    try {
      layouts.set(l, Array.from(d.bindGroupLayouts));
    } catch {}
    return l;
  };
  const rec = { groups, layouts };
  recorders.set(device, rec);
  return rec;
}

const SAMPLE_FORMAT = {
  float: 'rgba8unorm',
  'unfilterable-float': 'r32float',
  depth: 'depth32float',
  sint: 'r32sint',
  uint: 'r32uint',
};

export function createWarmer(device) {
  const rec = recorders.get(device);
  if (!rec) return null;
  const owned = [],
    cache = new Map(),
    bound = new Map();
  const once = (k, make) => {
    let v = cache.get(k);
    if (!v) cache.set(k, (v = make()));
    return v;
  };
  const keep = (r) => {
    owned.push(r);
    return r;
  };
  const buffer = (kind) =>
    once('b' + kind, () => keep(device.createBuffer({ label: 'warmup', size: 65536, usage: kind })));
  const texture = (e) => {
    const type = e.sampleType || 'float',
      dim = e.viewDimension || '2d',
      ms = !!e.multisampled;
    const format = SAMPLE_FORMAT[type];
    if (!format) throw new Error('unsupported texture');
    return once(`t${format}${dim}${ms}`, () =>
      keep(
        device.createTexture({
          label: 'warmup',
          format,
          size: [1, 1, dim.startsWith('cube') ? 6 : 1],
          sampleCount: ms ? 4 : 1,
          dimension: dim === '3d' || dim === '1d' ? dim : '2d',
          usage: GPUTextureUsage.TEXTURE_BINDING | (ms ? GPUTextureUsage.RENDER_ATTACHMENT : 0),
        }),
      ).createView({ dimension: dim }),
    );
  };
  const group = (layout) => {
    let g = bound.get(layout);
    if (g) return g;
    const list = rec.groups.get(layout);
    if (!list) throw new Error('unknown layout');
    const offsets = [];
    const entries = list.map((e) => {
      let resource;
      if (e.buffer) {
        const t = e.buffer.type || 'uniform';
        if (t === 'storage' || (e.buffer.minBindingSize || 0) > 65536) throw new Error('unsupported buffer');
        if (e.buffer.hasDynamicOffset) offsets.push(0);
        resource = { buffer: buffer(t === 'uniform' ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE) };
      } else if (e.sampler) {
        const t = e.sampler.type || 'filtering';
        resource = once('s' + t, () => device.createSampler(t === 'comparison' ? { compare: 'less' } : {}));
      } else if (e.texture) resource = texture(e.texture);
      else throw new Error('unsupported binding');
      return { binding: e.binding, resource };
    });
    bound.set(layout, (g = { bg: device.createBindGroup({ layout, entries }), offsets }));
    return g;
  };
  const target = (format, count, i) =>
    once(`a${format}${count}${i}`, () =>
      keep(
        device.createTexture({
          label: 'warmup',
          format,
          size: [4, 4],
          sampleCount: count,
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        }),
      ).createView(),
    );
  return {
    warm(pipe, desc) {
      const layouts = rec.layouts.get(desc.layout),
        ds = desc.depthStencil;
      if (!layouts || (ds && /stencil/.test(ds.format))) return;
      device.pushErrorScope('validation');
      try {
        const groups = layouts.map((l) => (l ? group(l) : null));
        const count = desc.multisample?.count || 1;
        const pass = {
          label: 'warmup',
          colorAttachments: Array.from(
            desc.fragment?.targets || [],
            (t, i) => t && { view: target(t.format, count, i), loadOp: 'clear', storeOp: 'discard' },
          ),
        };
        if (ds)
          pass.depthStencilAttachment = {
            view: target(ds.format, count, 0),
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
            depthClearValue: 0,
          };
        const enc = device.createCommandEncoder({ label: 'warmup' });
        const p = enc.beginRenderPass(pass);
        p.setPipeline(pipe);
        groups.forEach((g, i) => g && p.setBindGroup(i, g.bg, g.offsets));
        Array.from(desc.vertex.buffers || []).forEach(
          (b, i) => b && p.setVertexBuffer(i, buffer(GPUBufferUsage.VERTEX)),
        );
        p.draw(3);
        p.end();
        device.queue.submit([enc.finish()]);
      } catch {
      } finally {
        device.popErrorScope().catch(() => {});
      }
    },
    dispose() {
      for (const r of owned) r.destroy();
      owned.length = 0;
    },
  };
}
