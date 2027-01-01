//
//
//
//

const DECL =
  /@group\(\s*(\d+)u?\s*\)\s*@binding\(\s*(\d+)u?\s*\)\s*var(?:<\s*(\w+)(?:\s*,\s*(\w+))?\s*>)?\s+(\w+)\s*:\s*([^;]+);/g;

//
function guess(codes) {
  const groups = [];
  for (const raw of new Set(codes)) {
    if (typeof raw !== 'string') return null;
    const code = raw.replace(/\/\/[^\n]*/g, '');
    for (const m of code.matchAll(DECL)) {
      const g = +m[1],
        binding = +m[2],
        space = m[3],
        name = m[5],
        type = m[6].replace(/\s+/g, '');
      if (code.split(new RegExp(`\\b${name}\\b`)).length < 3) continue;
      let e;
      if (space === 'uniform') e = { buffer: { type: 'uniform' } };
      else if (space === 'storage') e = { buffer: { type: m[4] === 'read_write' ? 'storage' : 'read-only-storage' } };
      else if (type === 'sampler') e = { sampler: {} };
      else if (type === 'sampler_comparison') e = { sampler: { type: 'comparison' } };
      else {
        const t = /^texture_(depth_)?(2d|2d_array|3d|cube)(?:<(f32|u32|i32)>)?$/.exec(type);
        if (!t) return null;
        e = {
          texture: {
            viewDimension: t[2].replace('_', '-'),
            sampleType: t[1] ? 'depth' : t[3] === 'u32' ? 'uint' : t[3] === 'i32' ? 'sint' : 'float',
          },
        };
      }
      const l = (groups[g] ||= []);
      if (!l.some((x) => x.binding === binding)) l.push({ binding, ...e });
    }
  }
  for (let i = 0; i < groups.length; i++) groups[i] ||= [];
  return groups;
}

const live = new WeakMap();
/* 
                                                                                                               
                                                                                                            
 */
export function primeCompute(device, pipe, real) {
  try {
    live.get(device)?.(pipe, real);
  } catch {}
}

/*                                                                                       */
export function primePipelines(device) {
  const N = [
    'createShaderModule',
    'createBindGroupLayout',
    'createPipelineLayout',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
  ];
  const orig = {},
    own = {},
    info = new WeakMap(),
    pool = new Map(),
    made = [];
  const hook = (n, f) => {
    if (Object.hasOwn(device, n)) own[n] = device[n];
    orig[n] = device[n].bind(device);
    device[n] = f;
  };
  let on = true;
  const keep = (k, make) => {
    let v = pool.get(k);
    if (!v) {
      v = make();
      pool.set(k, v);
      if (v.destroy) made.push(v);
    }
    return v;
  };
  const buffer = (k, usage, size = 65536) => keep(k, () => device.createBuffer({ size, usage }));
  const tex = (k, format, usage, dim = '2d', samples = 1) =>
    keep(k + format + dim + samples, () => {
      const layers = dim === 'cube' || dim === '2d-array' ? 6 : 1;
      const t = device.createTexture({
        size: [4, 4, layers],
        dimension: dim === '3d' || dim === '1d' ? dim : '2d',
        format,
        usage,
        sampleCount: samples,
      });
      made.push(t);
      return t.createView({ dimension: dim });
    });
  function res(e) {
    const TU = GPUTextureUsage,
      BU = GPUBufferUsage;
    if (e.buffer) {
      const t = e.buffer.type || 'uniform',
        size = Math.max(65536, e.buffer.minBindingSize || 0);
      return {
        buffer:
          t === 'uniform'
            ? buffer('u' + size, BU.UNIFORM, size)
            : buffer((t === 'storage' ? 'w' : 's') + size, BU.STORAGE, size),
      };
    }
    if (e.sampler)
      return e.sampler.type === 'comparison'
        ? keep('sc', () => device.createSampler({ compare: 'less' }))
        : keep('sf', () => device.createSampler());
    if (e.texture) {
      if (e.texture.multisampled) throw 0;
      const st = e.texture.sampleType || 'float';
      return tex(
        't',
        st === 'depth' ? 'depth32float' : st === 'uint' ? 'rgba8uint' : st === 'sint' ? 'rgba8sint' : 'rgba8unorm',
        TU.TEXTURE_BINDING,
        e.texture.viewDimension || '2d',
      );
    }
    if (e.storageTexture)
      return tex('o' + e.binding, e.storageTexture.format, TU.STORAGE_BINDING, e.storageTexture.viewDimension || '2d');
    throw 0;
  }
  const layoutOf = new WeakMap();
  live.set(device, (pipe, real) => {
    const ls = layoutOf.get(pipe),
      groups = ls?.map((l) => info.get(l));
    if (!on || !groups || groups.some((g) => !g)) return;
    device.pushErrorScope('validation');
    try {
      const gs = groups.map(
        (g, i) =>
          real[i] ||
          device.createBindGroup({ layout: ls[i], entries: g.map((e) => ({ binding: e.binding, resource: res(e) })) }),
      );
      const enc = device.createCommandEncoder(),
        c = enc.beginComputePass();
      c.setPipeline(pipe);
      gs.forEach((g, i) =>
        c.setBindGroup(
          i,
          g,
          groups[i].filter((e) => e.buffer?.hasDynamicOffset).map(() => 0),
        ),
      );
      c.dispatchWorkgroups(1);
      c.end();
      device.queue.submit([enc.finish()]);
    } catch {}
    device.popErrorScope().catch(() => {});
  });
  function prime(pipe, d) {
    if (!on) return;
    const auto = d.layout === 'auto';
    const groups = auto
      ? guess([info.get(d.vertex?.module), ...(d.fragment ? [info.get(d.fragment.module)] : [])])
      : info.get(d.layout)?.map((l) => info.get(l));
    if (!groups || groups.some((g) => !g)) return;
    device.pushErrorScope('validation');
    try {
      const samples = d.multisample?.count || 1,
        TU = GPUTextureUsage.RENDER_ATTACHMENT;
      const gs = groups.map((g, i) =>
        device.createBindGroup({
          layout: auto ? pipe.getBindGroupLayout(i) : info.get(d.layout)[i],
          entries: g.map((e) => ({ binding: e.binding, resource: res(e) })),
        }),
      );
      const colorAttachments = Array.from(
        d.fragment?.targets || [],
        (t, i) => t && { view: tex('c' + i, t.format, TU, '2d', samples), loadOp: 'clear', storeOp: 'store' },
      );
      const z = d.depthStencil?.format;
      if (z && /stencil/.test(z)) throw 0;
      const enc = device.createCommandEncoder();
      const p = enc.beginRenderPass({
        colorAttachments,
        ...(z
          ? {
              depthStencilAttachment: {
                view: tex('z', z, TU, '2d', samples),
                depthLoadOp: 'clear',
                depthStoreOp: 'discard',
                depthClearValue: 0,
              },
            }
          : {}),
      });
      p.setPipeline(pipe);
      gs.forEach((g, i) =>
        p.setBindGroup(
          i,
          g,
          groups[i].filter((e) => e.buffer?.hasDynamicOffset).map(() => 0),
        ),
      );
      Array.from(d.vertex.buffers || []).forEach((b, i) => {
        if (b) p.setVertexBuffer(i, buffer('v', GPUBufferUsage.VERTEX, 4096));
      });
      p.draw(3);
      p.end();
      device.queue.submit([enc.finish()]);
    } catch {}
    device.popErrorScope().catch(() => {});
  }
  hook('createShaderModule', (d) => {
    const m = orig.createShaderModule(d);
    info.set(m, d.code);
    return m;
  });
  hook('createBindGroupLayout', (d) => {
    const l = orig.createBindGroupLayout(d);
    try {
      info.set(l, Array.from(d.entries));
    } catch {}
    return l;
  });
  hook('createPipelineLayout', (d) => {
    const l = orig.createPipelineLayout(d);
    try {
      info.set(l, Array.from(d.bindGroupLayouts));
    } catch {}
    return l;
  });
  hook('createRenderPipelineAsync', (d) =>
    orig.createRenderPipelineAsync(d).then((p) => {
      try {
        prime(p, d);
      } catch {}
      return p;
    }),
  );
  hook('createComputePipelineAsync', (d) =>
    orig.createComputePipelineAsync(d).then((p) => {
      const ls = d.layout !== 'auto' && info.get(d.layout);
      if (ls) layoutOf.set(p, ls);
      return p;
    }),
  );
  return () => {
    on = false;
    live.delete(device);
    for (const n of N)
      if (own[n]) device[n] = own[n];
      else delete device[n];
    for (const r of made) r.destroy();
    made.length = 0;
    pool.clear();
  };
}

/*save*/ import './save_hook.js';
/*/save*/
