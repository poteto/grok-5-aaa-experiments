import { fullscreenPipeline, tex, mipGenerator } from '../engine/gpu.js';
export const SURFACES = ['stone', 'rock', 'pave', 'soil'];
const PACK = `
@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var m: texture_2d<f32>;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); return vec4f(textureLoad(a, p, 0).rgb, textureLoad(m, p, 0).r);
}`;

export function fetchSurfaces() {
  const one = async (f) => {
    const r = await fetch(new URL(`../assets/${f}`, import.meta.url));
    if (!r.ok) throw new Error('missing ' + f);
    return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };
  const job = Promise.all(
    SURFACES.map((s) => Promise.all(['n.png', 'c.jpg', 'k.jpg', 'r.jpg'].map((k) => one(`${s}_${k}`)))),
  );
  job.catch(() => {});
  return job;
}
export async function uploadSurfaces(d, job) {
  const all = await job,
    U = GPUTextureUsage,
    F = 'rgba8unorm',
    mip = mipGenerator(d),
    out = {};
  const pipe = fullscreenPipeline(d, PACK, F, { label: 'surfacePack' });
  const tmp = [];
  const up = (b) => {
    const t = tex(d, b.width, b.height, F, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    d.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [b.width, b.height]);
    tmp.push(t);
    return t;
  };
  all.forEach(([n, c, k, g], i) => {
    const N = n.width,
      e = d.createCommandEncoder();
    const pack = (src, mt) => {
      const s = up(src),
        t = tex(d, N, N, F, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, { mips: Math.log2(N) + 1, label: SURFACES[i] });
      const bg = d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [s, mt].map((x, binding) => ({ binding, resource: x.createView() })),
      });
      const p = e.beginRenderPass({
        colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
      });
      p.setPipeline(pipe);
      p.setBindGroup(0, bg);
      p.draw(3);
      p.end();
      return t;
    };
    const r = { n: pack(n, up(k)), c: pack(c, up(g)) };
    d.queue.submit([e.finish()]);
    mip(r.n, F);
    mip(r.c, F);
    out[SURFACES[i]] = r;
  });
  d.queue.onSubmittedWorkDone().then(() => {
    tmp.forEach((t) => t.destroy());
    all.flat().forEach((b) => b.close());
  });
  return out;
}
