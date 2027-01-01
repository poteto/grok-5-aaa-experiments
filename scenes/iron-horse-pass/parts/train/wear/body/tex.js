const MIP = `
@group(0) @binding(0) var a: texture_2d_array<f32>;
@group(0) @binding(1) var b: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
if (any(g.xy >= textureDimensions(b))) { return; } let p = g.xy * 2u;
textureStore(b, g.xy, g.z, 0.25 * (textureLoad(a, p, g.z, 0) + textureLoad(a, p + vec2u(1, 0), g.z, 0) + textureLoad(a, p + vec2u(0, 1), g.z, 0) + textureLoad(a, p + vec2u(1, 1), g.z, 0)));
}`;
let pipe = null,
  owner = null;
export function warmTex(dev) {
  if (pipe && owner === dev) return pipe;
  owner = dev;
  pipe = dev.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: dev.createShaderModule({ code: MIP }), entryPoint: 'main' },
  });
  pipe.catch(() => {});
  return pipe;
}
export function makeTex(dev, w, h, n) {
  return dev.createTexture({
    size: [w, h, n],
    format: 'rgba8unorm',
    mipLevelCount: Math.floor(Math.log2(Math.max(w, h))) + 1,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT |
      GPUTextureUsage.STORAGE_BINDING,
  });
}
export async function fillTex(dev, tex, imgs) {
  const mp = await warmTex(dev),
    lay = mp.getBindGroupLayout(0);
  const [w, h] = [tex.width, tex.height];
  imgs.forEach((im, k) =>
    dev.queue.copyExternalImageToTexture({ source: im }, { texture: tex, origin: [0, 0, k] }, [w, h]),
  );
  const view = (m) => tex.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
  const e = dev.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(mp);
  for (let m = 1; m < tex.mipLevelCount; m++) {
    c.setBindGroup(
      0,
      dev.createBindGroup({
        layout: lay,
        entries: [
          { binding: 0, resource: view(m - 1) },
          { binding: 1, resource: view(m) },
        ],
      }),
    );
    c.dispatchWorkgroups(Math.ceil(Math.max(1, w >> m) / 8), Math.ceil(Math.max(1, h >> m) / 8), imgs.length);
  }
  c.end();
  dev.queue.submit([e.finish()]);
}
