export const PRE = '// #include common\n';
export const SCENE_IN = '// #include sceneinputs\n';
export const WORLD_IN = '// #include oceansample\n// #include stacksample\n';

const KINDS = {
  u: { buffer: {} },
  r: { buffer: { type: 'read-only-storage' } },
  w: { buffer: { type: 'storage' } },
  t2: { texture: {} },
  t3: { texture: { viewDimension: '3d' } },
  s2: { storageTexture: { format: 'rgba16float' } },
};
const blendOf = (src, dst) => ({
  color: { srcFactor: src, dstFactor: dst },
  alpha: { srcFactor: src, dstFactor: dst },
});
export const OVER = blendOf('one', 'one-minus-src-alpha');
export const ADD = blendOf('one', 'one');

export function makeKit(ctx) {
  const dev = ctx.device,
    eng = ctx.engine,
    owned = [];
  const own = (x) => (owned.push(x), x);
  const B = GPUBufferUsage,
    T = GPUTextureUsage;
  const vol = ctx.services.volume?.integrated ? ctx.services.volume : null;
  let fogView = vol?.integrated;
  if (!fogView) {
    const t = own(
      dev.createTexture({
        size: [1, 1, 1],
        dimension: '3d',
        format: 'rgba16float',
        usage: T.TEXTURE_BINDING | T.COPY_DST,
      }),
    );
    dev.queue.writeTexture({ texture: t }, new Uint16Array([0, 0, 0, 0x3c00]), { bytesPerRow: 8 }, [1, 1, 1]);
    fogView = t.createView();
  }
  const nz = vol ? vol.grid[2] : 1,
    k = vol ? vol.sliceK : 5,
    far = vol ? vol.far : 1400;
  const kit = {
    dev,
    eng,
    own,
    fogView,
    fogWGSL: (group, binding) => /* wgsl */ `
@group(${group}) @binding(${binding}) var fogTex: texture_3d<f32>;
fn sceneFog(p: vec3f) -> vec4f {
  let c = frame.viewProjNJ * vec4f(p, 1.0);
  let uv = clamp(c.xy / max(c.w, 1e-3) * vec2f(0.5, -0.5) + 0.5, vec2f(0.0), vec2f(1.0));
  let s = log(1.0 + min(max(c.w, 0.0), ${far}.0) / ${far}.0 * ${(Math.exp(k) - 1).toFixed(4)}) / ${k.toFixed(2)} * ${nz}.0;
  let a = textureSampleLevel(fogTex, sampClamp, vec3f(uv, max(s - 0.5, 0.5) / ${nz}.0), 0.0);
  return mix(vec4f(0.0, 0.0, 0.0, 1.0), a, saturate(s));
}`,
    layout(kinds, vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE) {
      return dev.createBindGroupLayout({
        entries: kinds.map((q, binding) => ({
          binding,
          visibility: q === 'w' || q[0] === 's' ? vis & ~GPUShaderStage.VERTEX : vis,
          ...KINDS[q],
        })),
      });
    },
    group: (layout, list) =>
      dev.createBindGroup({
        layout,
        entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      }),
    buffer(dataOrSize, usage = B.STORAGE) {
      const size = typeof dataOrSize === 'number' ? dataOrSize : dataOrSize.byteLength;
      const b = own(
        dev.createBuffer({ size: Math.max(16, Math.ceil(size / 16) * 16), usage: usage | B.COPY_DST | B.COPY_SRC }),
      );
      if (typeof dataOrSize !== 'number' && size) dev.queue.writeBuffer(b, 0, dataOrSize);
      return b;
    },
    uniform: (d) => kit.buffer(d, B.UNIFORM),
    texture: (size, format = 'rgba16float', usage = T.RENDER_ATTACHMENT | T.TEXTURE_BINDING, extra = {}) =>
      own(dev.createTexture({ size, format, usage, ...extra })),
    compute: (label, code, g1, world = false, entryPoint = 'main') =>
      dev.createComputePipelineAsync({
        label,
        layout: ctx.pipelineLayout(g1, null, world),
        compute: { module: ctx.shader(PRE + (world ? WORLD_IN : '') + code, label), entryPoint },
      }),
    render: (
      label,
      code,
      g2,
      targets,
      { world = false, vs = 'vs', fs = 'fs', topology = 'triangle-list', depthStencil } = {},
    ) => {
      const module = ctx.shader(PRE + SCENE_IN + (world ? WORLD_IN : '') + code, label);
      return dev.createRenderPipelineAsync({
        label,
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, g2, world),
        vertex: { module, entryPoint: vs },
        fragment: { module, entryPoint: fs, targets },
        primitive: { topology },
        depthStencil,
      });
    },
    computePass(enc) {
      const p = enc.beginComputePass();
      p.setBindGroup(0, eng.globalBG);
      p.setBindGroup(2, eng.emptyBG);
      p.setBindGroup(3, ctx.sharedSvc.bindGroup);
      return p;
    },
    renderPass(enc, views, clear = true) {
      const p = enc.beginRenderPass({
        colorAttachments: views.map((view) => ({
          view,
          loadOp: clear ? 'clear' : 'load',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        })),
      });
      p.setBindGroup(0, eng.globalBG);
      p.setBindGroup(1, eng.sceneInputBG);
      p.setBindGroup(3, ctx.sharedSvc.bindGroup);
      return p;
    },
    async read(buf) {
      const dst = dev.createBuffer({ size: buf.size, usage: B.COPY_DST | B.MAP_READ });
      const e = dev.createCommandEncoder();
      e.copyBufferToBuffer(buf, 0, dst, 0, buf.size);
      dev.queue.submit([e.finish()]);
      await dst.mapAsync(GPUMapMode.READ);
      const a = new Float32Array(dst.getMappedRange().slice(0));
      dst.destroy();
      return a;
    },
    dispose() {
      owned.forEach((o) => o.destroy());
    },
  };
  return kit;
}
