export const MAPS = 'works-wear-track.bin';
const DOWN = `@group(0) @binding(0) var s: texture_2d_array<f32>; @group(0) @binding(1) var d: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { if (any(i.xy >= textureDimensions(d))) { return; } let p = vec2i(i.xy) * 2;
textureStore(d, i.xy, i.z, 0.25 * (textureLoad(s, p, i.z, 0) + textureLoad(s, p + vec2i(1, 0), i.z, 0) + textureLoad(s, p + vec2i(0, 1), i.z, 0) + textureLoad(s, p + vec2i(1, 1), i.z, 0))); }`;
export function loadMaps(ctx) {
  const dev = ctx.device,
    S = 1024,
    n = 8,
    mips = 11,
    U = GPUTextureUsage;
  const tex = dev.createTexture({
    label: 'wear.track.maps',
    size: [S, S, n],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: U.STORAGE_BINDING | U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT,
  });
  const pipe = dev.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: dev.createShaderModule({ code: DOWN }), entryPoint: 'main' },
  });
  const ready = (async () => {
    const buf = await ctx.loadAsset(MAPS),
      dv = new DataView(buf);
    let o = 4 + 4 * n;
    const ims = await Promise.all(
      Array.from({ length: n }, (_, i) => {
        const l = dv.getUint32(4 + 4 * i, true),
          b = new Blob([new Uint8Array(buf, o, l)], {
            type: new Uint8Array(buf, o, 8)[4] === 0x66 ? 'image/avif' : 'image/webp',
          });
        o += l;
        return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      }),
    );
    ims.forEach((im, i) => {
      dev.queue.copyExternalImageToTexture({ source: im }, { texture: tex, origin: [0, 0, i] }, [S, S]);
      im.close();
    });
    const p = await pipe,
      e = dev.createCommandEncoder(),
      mv = (m) => ({ resource: tex.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 }) });
    for (let m = 1; m < mips; m++) {
      const c = e.beginComputePass();
      c.setPipeline(p);
      c.setBindGroup(
        0,
        dev.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [
            { binding: 0, ...mv(m - 1) },
            { binding: 1, ...mv(m) },
          ],
        }),
      );
      const g = Math.ceil((S >> m) / 8);
      c.dispatchWorkgroups(g, g, n);
      c.end();
    }
    dev.queue.submit([e.finish()]);
  })();
  return { tex, view: tex.createView({ dimension: '2d-array' }), ready };
}
