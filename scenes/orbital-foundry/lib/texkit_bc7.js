//
//
//
//
//
//
//
import CODE from './texkit_bc7w.js';
const FMT = {
  rgba8unorm: 'bc7-rgba-unorm',
  'rgba8unorm-srgb': 'bc7-rgba-unorm-srgb',
  bgra8unorm: 'bc7-rgba-unorm',
  'bgra8unorm-srgb': 'bc7-rgba-unorm-srgb',
};

export const bc7Target = (dev, W, H, L, M, format, label = '', usage = 0, viewFormats = []) =>
  dev.createTexture({
    label: 'bc7 ' + label,
    size: [W, H, L],
    mipLevelCount: M,
    format: FMT[format],
    usage: 6 | usage,
    viewFormats: viewFormats.map((v) => FMT[v] || v),
  });

export async function bc7Encoder(dev) {
  if (!dev.features.has('texture-compression-bc')) return null;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: 4, buffer: { type: 'storage' } },
      { binding: 2, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } },
      { binding: 3, visibility: 4, buffer: { type: 'storage' } },
    ],
  });
  const pipe = await dev.createComputePipelineAsync({
    layout: dev.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    compute: { module: dev.createShaderModule({ code: CODE }), entryPoint: 'main' },
  });
  const CAP = 32 << 20;
  const target = (...a) => bc7Target(dev, ...a);
  async function compress(
    tex,
    { measure = false, flags = 3, skip = 200, viewFormats = [], usage = 0, into = null } = {},
  ) {
    const W = tex.width,
      H = tex.height,
      L = tex.depthOrArrayLayers,
      M = tex.mipLevelCount;
    if (!FMT[tex.format] || W & 3 || H & 3 || tex.dimension !== '2d')
      throw new Error(`bc7: cannot compress ${tex.format} ${W}x${H}`);
    const out = into || target(W, H, L, M, tex.format, tex.label, usage, viewFormats);
    const jobs = [];
    for (let m = 0; m < M; m++) {
      const w = Math.max(1, W >> m),
        h = Math.max(1, H >> m),
        bw = Math.ceil(w / 4),
        bh = Math.ceil(h / 4),
        stride = Math.ceil(bw / 16) * 16;
      const per = stride * bh * 16,
        n = Math.max(1, Math.min(L, Math.floor(CAP / per)));
      for (let z = 0; z < L; z += n) jobs.push({ m, w, h, bw, bh, stride, z, n: Math.min(n, L - z), per });
    }
    const buf = dev.createBuffer({ size: Math.max(256, ...jobs.map((j) => j.per * j.n)), usage: 128 | 4 });
    const ub = dev.createBuffer({ size: jobs.length * 256, usage: 64, mappedAtCreation: true });
    const A = ub.getMappedRange();
    jobs.forEach((j, i) => {
      new Uint32Array(A, i * 256, 10).set([j.bw, j.bh, j.stride, j.z, j.w, j.h, 0, flags, 1, 0]);
      new Float32Array(A, i * 256 + 40, 2).set([6400, skip]);
    });
    ub.unmap();
    const st = dev.createBuffer({ size: 64, usage: 128 | 4 });
    let e = dev.createCommandEncoder(),
      used = 0;
    jobs.forEach((j, i) => {
      const v = tex.createView({
        format: tex.format.replace('-srgb', ''),
        dimension: '2d-array',
        baseMipLevel: j.m,
        mipLevelCount: 1,
        baseArrayLayer: j.z,
        arrayLayerCount: j.n,
      });
      const g = dev.createBindGroup({
        layout: bgl,
        entries: [v, { buffer: buf }, { buffer: ub, size: 48 }, { buffer: st }].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
      const p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, g, [i * 256]);
      p.dispatchWorkgroups(Math.ceil(j.bw / 8), Math.ceil(j.bh / 8), j.n);
      p.end();
      e.copyBufferToTexture(
        { buffer: buf, bytesPerRow: j.stride * 16, rowsPerImage: j.bh },
        { texture: out, mipLevel: j.m, origin: [0, 0, j.z] },
        [j.bw * 4, j.bh * 4, j.n],
      );
      used += j.per * j.n;
      if (used > 4 * CAP) {
        dev.queue.submit([e.finish()]);
        e = dev.createCommandEncoder();
        used = 0;
      }
    });
    const rb = measure ? dev.createBuffer({ size: 64, usage: 9 }) : null;
    if (rb) e.copyBufferToBuffer(st, 0, rb, 0, 64);
    dev.queue.submit([e.finish()]);
    buf.destroy();
    ub.destroy();
    st.destroy();
    if (!rb) return { texture: out };
    await rb.mapAsync(1);
    const a = new Uint32Array(rb.getMappedRange());
    const se = [0, 2, 4, 6].reduce((s, i) => s + a[i] + a[i + 1] * 65536, 0),
      mse = se / (a[13] * 64);
    const r = {
      texture: out,
      psnr: mse ? 10 * Math.log10(65025 / mse) : Infinity,
      maxError: a[12],
      badBlocks: a[11],
      blocks: a[13],
    };
    rb.destroy();
    return r;
  }
  return { compress, target };
}
