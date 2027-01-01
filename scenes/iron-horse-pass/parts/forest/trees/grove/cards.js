import { NS } from './sprays.js';
import { BAKE, HALF, TW, TH, MIPS, SPLIT } from './spraywgsl.js';

export const BIG = 65536;
export const colsFor = (n) => Math.min(24, Math.max(2, Math.ceil(Math.sqrt(Math.max(1, n) * 2) / 2) * 2));
export function layout(big, cols) {
  const at = new Array(big.length);
  let nb = 0;
  for (const b of big) if (b) nb++;
  const perRow = cols / 2;
  let i = 0;
  big.forEach((b, k) => {
    if (b) {
      at[k] = ((i / perRow) | 0) * 2 * cols + (i % perRow) * 2;
      i++;
    }
  });
  const rowsB = Math.ceil(nb / perRow) * 2,
    free = [];
  for (let q = nb; q < (rowsB / 2) * perRow; q++) {
    const c = ((q / perRow) | 0) * 2 * cols + (q % perRow) * 2;
    free.push(c, c + 1, c + cols, c + cols + 1);
  }
  let next = rowsB * cols,
    f = 0;
  big.forEach((b, k) => {
    if (!b) at[k] = f < free.length ? free[f++] : next++;
  });
  return { at, rows: Math.max(2, Math.ceil(next / cols / 2) * 2) };
}
export async function cardPipes(ctx, body) {
  const dev = ctx.device,
    mk = async (code, label) => ctx.shader(code, label);
  const [mb, m1, m2] = await Promise.all([
    mk(ctx.commonWGSL + BAKE(body), 'forest-bake'),
    mk(HALF(true), 'forest-half'),
    mk(HALF(false), 'forest-mip'),
  ]);
  const V = GPUShaderStage.VERTEX;
  const lb = dev.createBindGroupLayout({
    entries: [
      [1, 'read-only-storage'],
      [2, 'read-only-storage'],
      [4, 'uniform'],
    ].map(([binding, type]) => ({ binding, visibility: V, buffer: { type } })),
  });
  const two = (format) => [{ format }, { format }];
  const lh = dev.createBindGroupLayout({
    entries: [0, 1].map((binding) => ({
      binding,
      visibility: GPUShaderStage.FRAGMENT,
      texture: { sampleType: 'unfilterable-float' },
    })),
  });
  const layH = dev.createPipelineLayout({ bindGroupLayouts: [lh] });
  const half = (m) =>
    dev.createRenderPipelineAsync({
      layout: layH,
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: two('rgba8unorm') },
    });
  const [pb, p1, p2] = await Promise.all([
    dev.createRenderPipelineAsync({
      label: 'forest-bake',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, lb] }),
      vertex: { module: mb, entryPoint: 'vs' },
      fragment: { module: mb, entryPoint: 'fs', targets: two('rgba8unorm') },
      depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true },
    }),
    half(m1),
    half(m2),
  ]);
  return { lb, lh, pb, p1, p2 };
}
export async function makeCards(ctx, bufE, bufK, list, body, lay, pipes) {
  const dev = ctx.device,
    n = Math.max(1, list.length);
  lay ||= {
    cols: colsFor(n),
    big: list.map(() => 0),
    ...layout(
      list.map(() => 0),
      colsFor(n),
    ),
  };
  const { cols, rows, at, big } = lay;
  const W = cols * TW,
    H = rows * TH,
    TU = GPUTextureUsage;
  const atlas = () =>
    dev.createTexture({
      size: [W, H],
      format: 'rgba8unorm',
      mipLevelCount: MIPS,
      usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_DST,
    });
  const A = atlas(),
    B = atlas();
  const { lb, lh, pb, p1, p2 } = await (pipes || cardPipes(ctx, body));
  const data = new Float32Array(n * 16);
  list.forEach((c, i) => {
    data.set(c.slice(0, 16), i * 16);
    data[i * 16 + 12] = big[i] ? 2 : 1;
  });
  const bufB = ctx.buffer(data, GPUBufferUsage.STORAGE);
  const gb = dev.createBindGroup({
    layout: lb,
    entries: [
      [1, bufE],
      [2, bufB],
      [4, bufK],
    ].map(([binding, buffer]) => ({ binding, resource: { buffer } })),
  });
  const att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
  const mip = (t, m) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const grp = (a, b) =>
    dev.createBindGroup({
      layout: lh,
      entries: [
        { binding: 0, resource: a },
        { binding: 1, resource: b },
      ],
    });
  const per = 2,
    strips = [];
  list.forEach((c, i) => {
    (strips[((at[i] / cols) | 0) >> 1] ||= []).push(i);
  });
  const bake = (e) => {
    const stg = () =>
      dev.createTexture({ size: [W, per * TH], format: 'rgba8unorm', usage: TU.RENDER_ATTACHMENT | TU.COPY_SRC });
    const q0 = stg(),
      q1 = stg(),
      q0v = q0.createView(),
      q1v = q1.createView();
    const sw = W * 2,
      sh = per * TH * 2;
    const scr = (f) =>
      dev.createTexture({ size: [sw, sh], format: f, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    const s0 = scr('rgba8unorm'),
      s1 = scr('rgba8unorm'),
      sd = scr('depth32float'),
      v0 = s0.createView(),
      v1 = s1.createView(),
      vd = sd.createView(),
      g0 = grp(v0, v1);
    for (let r = 0; r < rows; r += per) {
      let p = e.beginRenderPass({
        colorAttachments: [att(v0), att(v1)],
        depthStencilAttachment: { view: vd, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      p.setPipeline(pb);
      p.setBindGroup(0, ctx.engine.mainView.bg);
      p.setBindGroup(1, gb);
      for (const i of strips[r >> 1] || []) {
        const k = big[i] ? 4 : 2,
          x = (at[i] % cols) * TW * 2,
          y = (((at[i] / cols) | 0) - r) * TH * 2;
        const cnt = Math.min(NS, Math.ceil(list[i][10]));
        p.setViewport(x, y, TW * k, TH * k, 0, 1);
        p.setScissorRect(x, y, TW * k, TH * k);
        p.draw(cnt * 3 * SPLIT, 1, 0, i);
      }
      p.end();
      p = e.beginRenderPass({ colorAttachments: [att(q0v), att(q1v)] });
      p.setPipeline(p1);
      p.setBindGroup(0, g0);
      p.draw(3);
      p.end();
      for (const [s, d] of [
        [q0, A],
        [q1, B],
      ])
        e.copyTextureToTexture({ texture: s }, { texture: d, origin: [0, r * TH] }, [W, per * TH]);
    }
    for (let m = 1; m < MIPS; m++) {
      const p = e.beginRenderPass({ colorAttachments: [att(mip(A, m)), att(mip(B, m))] });
      p.setPipeline(p2);
      p.setBindGroup(0, grp(mip(A, m - 1), mip(B, m - 1)));
      p.draw(3);
      p.end();
    }
    return [s0, s1, sd, q0, q1];
  };
  return {
    A,
    B,
    cols,
    MB: (W * H * 8 * 1.34) / 1e6,
    bake(e) {
      const tmp = bake(e);
      return () => {
        for (const t of tmp) t.destroy();
      };
    },
  };
}
