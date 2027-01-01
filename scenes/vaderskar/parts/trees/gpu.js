export function makeGpu(dev, group = 0) {
  const own = [];
  const keep = (r) => (own.push(r), r);
  const U = GPUBufferUsage;
  const g = {
    dev,
    keep,
    own,
    buf(size, usage, data) {
      const b = dev.createBuffer({
        size: Math.max(16, Math.ceil(size / 16) * 16),
        usage: usage | U.COPY_DST,
        mappedAtCreation: !!data,
      });
      if (data) {
        new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        b.unmap();
      }
      return b;
    },
    sbo(data, extra = 0) {
      return typeof data === 'number'
        ? keep(g.buf(data, U.STORAGE | U.COPY_SRC | extra))
        : keep(g.buf(data.byteLength, U.STORAGE | U.COPY_SRC | extra, data));
    },
    ubo(size) {
      return keep(g.buf(size, U.UNIFORM));
    },
    tex(w, h, format, o = {}) {
      const T = GPUTextureUsage;
      let usage = T.TEXTURE_BINDING | T.COPY_DST | T.COPY_SRC;
      if (o.render || format.startsWith('depth')) usage |= T.RENDER_ATTACHMENT;
      if (o.store) usage |= T.STORAGE_BINDING;
      const layers = o.layers || 1;
      const t = keep(
        dev.createTexture({
          size: [w, h, layers],
          format,
          usage,
          mipLevelCount: o.mips || 1,
          sampleCount: o.samples || 1,
        }),
      );
      t.view = t.createView(o.layers ? { dimension: '2d-array' } : {});
      t.mip = (m) => t.createView({ baseMipLevel: m, mipLevelCount: 1, dimension: o.layers ? '2d-array' : '2d' });
      return t;
    },
    parse(code, grp = group) {
      const binds = [];
      const src = code.replace(/@in\s+(\w+)\s+(\w+)\s*(?::\s*([^;]+))?;/g, (_, kind, name, type) => {
        const b = binds.length;
        binds.push({ kind, name, b, type });
        const at = `@group(${grp}) @binding(${b}) `;
        switch (kind) {
          case 'uniform':
            return `${at}var<uniform> ${name}: ${type};`;
          case 'ro':
            return `${at}var<storage, read> ${name}: ${type};`;
          case 'rw':
            return `${at}var<storage, read_write> ${name}: ${type};`;
          case 'tex':
            return `${at}var ${name}: texture_2d<f32>;`;
          case 'arr':
            return `${at}var ${name}: texture_2d_array<f32>;`;
          case 'utex':
            return `${at}var ${name}: texture_2d<u32>;`;
          case 'depth':
            return `${at}var ${name}: texture_depth_2d;`;
          case 'samp':
            return `${at}var ${name}: sampler;`;
          case 'csamp':
            return `${at}var ${name}: sampler_comparison;`;
          case 'out':
            return `${at}var ${name}: texture_storage_2d<${type}, write>;`;
          case 'outa':
            return `${at}var ${name}: texture_storage_2d_array<${type}, write>;`;
        }
        throw new Error('bad binding ' + kind);
      });
      return { src, binds };
    },
    layout(binds, vis) {
      return dev.createBindGroupLayout({
        entries: binds.map(({ kind, b, type }) => {
          const e = { binding: b, visibility: vis };
          if (kind === 'uniform') e.buffer = {};
          else if (kind === 'ro') e.buffer = { type: 'read-only-storage' };
          else if (kind === 'rw') e.buffer = { type: 'storage' };
          else if (kind === 'tex') e.texture = {};
          else if (kind === 'arr') e.texture = { viewDimension: '2d-array' };
          else if (kind === 'utex') e.texture = { sampleType: 'uint' };
          else if (kind === 'depth') e.texture = { sampleType: 'depth' };
          else if (kind === 'samp') e.sampler = {};
          else if (kind === 'csamp') e.sampler = { type: 'comparison' };
          else if (kind === 'out') e.storageTexture = { format: type.trim() };
          else if (kind === 'outa') e.storageTexture = { format: type.trim(), viewDimension: '2d-array' };
          return e;
        }),
      });
    },
    binder(bgl, binds) {
      return (map) =>
        dev.createBindGroup({
          layout: bgl,
          entries: binds.map(({ name, b }) => {
            const r = map[name];
            if (!r) throw new Error('missing binding ' + name);
            return {
              binding: b,
              resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.view : r,
            };
          }),
        });
    },
    async module(label, src) {
      const m = dev.createShaderModule({ label, code: src });
      const info = await m.getCompilationInfo();
      const errs = info.messages.filter((x) => x.type === 'error');
      if (errs.length) {
        const lines = src.split('\n');
        throw new Error(
          label +
            ': ' +
            errs
              .slice(0, 6)
              .map((e) => `${e.lineNum}: ${e.message}\n   ${lines[e.lineNum - 1]}`)
              .join('\n'),
        );
      }
      return m;
    },
    decl(code, grp = 1, vis = 3) {
      const { src, binds } = g.parse(code, grp),
        bgl = g.layout(binds, vis);
      return { src, bgl, bind: g.binder(bgl, binds) };
    },
    async compute(label, code, entry = 'main') {
      const { src, binds } = g.parse(code, 0),
        bgl = g.layout(binds, 4),
        module = await g.module(label, src);
      const pipe = await dev.createComputePipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        compute: { module, entryPoint: entry },
      });
      return { pipe, bind: g.binder(bgl, binds) };
    },
    async render(label, code, o) {
      const grp = o.group || 0,
        { src, binds } = g.parse(code, grp),
        bgl = g.layout(binds, 3),
        module = await g.module(label, src);
      const layouts = [...(o.pre || []), bgl];
      const desc = {
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }),
        vertex: { module, entryPoint: o.vs || 'vs' },
        primitive: { topology: 'triangle-list', cullMode: o.cull || 'none' },
        multisample: { count: o.samples || 1, alphaToCoverageEnabled: !!o.a2c },
      };
      if (o.fs !== null)
        desc.fragment = {
          module,
          entryPoint: o.fs || 'fs',
          targets: (o.targets || []).map((t) => (typeof t === 'string' ? { format: t } : t)),
        };
      if (o.depth !== null)
        desc.depthStencil = o.depth || { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
      const pipe = await dev.createRenderPipelineAsync(desc);
      return { pipe, bind: g.binder(bgl, binds) };
    },
    run(f) {
      const e = dev.createCommandEncoder();
      f(e);
      dev.queue.submit([e.finish()]);
    },
    dispose() {
      for (const r of own) r.destroy?.();
      own.length = 0;
    },
  };
  g.lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  g.rep = dev.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 4,
  });
  g.cmp = dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
  return g;
}

export const MIP = (arr) => `
@in ${arr ? 'arr' : 'tex'} src; @in ${arr ? 'outa' : 'out'} dst: rgba8unorm;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(dst); if (id.x >= d.x || id.y >= d.y) { return; }
  let p = vec2i(id.xy) * 2; var a = vec4f(0);
  for (var k = 0; k < 4; k++) { a += textureLoad(src, p + vec2i(k & 1, k >> 1)${arr ? ', i32(id.z)' : ''}, 0); }
  textureStore(dst, vec2i(id.xy)${arr ? ', i32(id.z)' : ''}, a * 0.25);
}`;
export function genMips(g, pm, t) {
  g.run((e) => {
    const c = e.beginComputePass();
    c.setPipeline(pm.pipe);
    for (let m = 1; m < t.mipLevelCount; m++) {
      c.setBindGroup(0, pm.bind({ src: t.mip(m - 1), dst: t.mip(m) }));
      c.dispatchWorkgroups(
        Math.ceil(Math.max(1, t.width >> m) / 8),
        Math.ceil(Math.max(1, t.height >> m) / 8),
        t.depthOrArrayLayers,
      );
    }
    c.end();
  });
}
