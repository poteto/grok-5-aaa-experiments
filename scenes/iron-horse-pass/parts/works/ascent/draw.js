//
import { VW, IW } from './geo.js';
import { shadeWGSL } from './shade.js';

export const MAPS = 'works-ascent-maps.bin';
const DOWN = `@group(0) @binding(0) var s: texture_2d_array<f32>; @group(0) @binding(1) var d: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) { if (any(i.xy >= textureDimensions(d))) { return; } let p = vec2i(i.xy) * 2;
textureStore(d, i.xy, i.z, 0.25 * (textureLoad(s, p, i.z, 0) + textureLoad(s, p + vec2i(1, 0), i.z, 0) + textureLoad(s, p + vec2i(0, 1), i.z, 0) + textureLoad(s, p + vec2i(1, 1), i.z, 0))); }`;

function loadMaps(ctx) {
  const dev = ctx.device,
    S = 1024,
    n = 10,
    mips = 11,
    U = GPUTextureUsage;
  const tex = dev.createTexture({
    label: 'ascent.works.maps',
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
          b = new Blob([new Uint8Array(buf, o, l)], { type: 'image/webp' });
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

//
const REACH = {
  stone: [14, 55, 1e9],
  grass: [22, 90],
  fern: [22, 80],
  shrub: [35, 260],
  creep: [30, 160],
  rock: [30, 110, 400],
  chip: [50],
};

export const LOOK = {
  gain: 1.0,
  fill: 0.55,
  wrap: 0.2,
  bounce: 0.03,
  tint: [0.33, 0.31, 0.285],
  soot: 1.15,
  lime: 1.0,
  moss: 0.8,
  bump: 0.8,
  plume: 1.0,
  wet: 1.0,
  green: 1.0,
  chalk: 1.0,
};

export function drawWorks(ctx, A, lib) {
  const dev = ctx.device,
    g = A.g,
    maps = loadMaps(ctx);
  //
  const chunks = [...g.inst.values()].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.lo[0] - b.lo[0]));
  const I = new Float32Array((g.count + 1) * IW);
  let n = 1;
  for (const c of chunks) {
    I.set(c.b.a.subarray(0, c.b.n), n * IW);
    c.first = n;
    c.n = c.b.n / IW;
    n += c.n;
    c.c = c.lo.map((v, k) => (v + c.hi[k]) / 2);
    c.r = Math.hypot(...c.lo.map((v, k) => c.hi[k] - v)) / 2;
    c.lods = g.tpl[c.t];
    c.reach = REACH[c.t.replace(/\d/, '')];
    c.cast = c.t === 'stone' || c.t.startsWith('rock');
  }
  const F = A.field,
    Tb = A.table;
  const U = new Float32Array([
    LOOK.gain,
    LOOK.fill,
    LOOK.wrap,
    LOOK.bounce,
    Tb.s0,
    Tb.step,
    F.y0,
    0,
    ...LOOK.tint,
    LOOK.soot,
    LOOK.lime,
    LOOK.moss,
    LOOK.bump,
    1,
    Tb.n,
    Tb.nb,
    F.w,
    F.h,
    LOOK.plume,
    LOOK.wet,
    LOOK.green,
    LOOK.chalk,
  ]);
  const ub = dev.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(ub, 0, U);
  const ft = dev.createTexture({
    size: [F.nx, F.ny, 2],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  dev.queue.writeTexture({ texture: ft }, F.data, { bytesPerRow: F.nx * 4, rowsPerImage: F.ny }, [F.nx, F.ny, 2]);
  const ibuf = ctx.buffer(I, GPUBufferUsage.STORAGE),
    tbuf = ctx.buffer(Tb.data, GPUBufferUsage.STORAGE);
  const vb = ctx.buffer(g.V.out(), GPUBufferUsage.VERTEX),
    ib = ctx.buffer(g.I.out(), GPUBufferUsage.INDEX);
  const smp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    FR = GPUShaderStage.FRAGMENT;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: {} },
      { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: FR, texture: { viewDimension: '2d-array' } },
      { binding: 4, visibility: FR, sampler: {} },
      { binding: 5, visibility: FR, texture: { viewDimension: '2d-array' } },
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { buffer: ub },
      { buffer: ibuf },
      { buffer: tbuf },
      maps.view,
      smp,
      ft.createView({ dimension: '2d-array' }),
    ].map((resource, binding) => ({ binding, resource })),
  });
  const layout = [
    {
      arrayStride: VW * 4,
      attributes: [0, 1, 2, 3, 4].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
    },
  ];
  const stats = { tris: 0, draws: 0, inst: g.count, static: A.ranges.reduce((a, r) => a + r.n / 3, 0) };
  const vis = (pl, c, r) => {
    if (pl) for (const p of pl) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -r) return false;
    return true;
  };
  const ref = ctx.quality === 'ref';
  const d = ctx.addDrawable({
    label: 'ascent.works',
    code: shadeWGSL(lib),
    vertexBuffers: layout,
    bindGroupLayout: bgl,
    bindGroup: bg,
    cullMode: 'none',
    order: -2,
    castsStaticShadow: true,
    shadowCull: 'none',
    cacheCost: 1.0,
    draw(p, view) {
      const sh = view.kind !== 'main';
      if (sh && view.kind !== 'shadow') return;
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      let tris = 0,
        dr = 0;
      const D = (r0, cnt, inst = 1, first = 0) => {
        if (cnt > 0) {
          p.drawIndexed(cnt, inst, r0, 0, first);
          tris += (cnt / 3) * inst;
          dr++;
        }
      };
      for (const r of A.ranges) if (vis(view.planes, r.c, r.r) && (!sh || r.cast !== false)) D(r.i, r.n);
      if (sh && view.level > 0) return;
      const k = ref ? 0.3 : (1300 / (view.pxScale || 1300)) * U[15],
        cam = view.camPos;
      let cur = null,
        st = 0,
        cnt = 0;
      for (const c of chunks) {
        let r = null;
        if (vis(view.planes, c.c, c.r) && (!sh || c.cast)) {
          if (sh) r = c.lods[c.lods.length - 1];
          else {
            let e = 0;
            for (let a = 0; a < 3; a++) {
              const q = Math.max(c.lo[a] - cam[a], 0, cam[a] - c.hi[a]);
              e += q * q;
            }
            const dist = Math.sqrt(e) * k;
            for (let l = 0; l < c.lods.length; l++)
              if (dist < c.reach[l]) {
                r = c.lods[l];
                break;
              }
          }
        }
        if (r && r === cur && c.first === st + cnt) {
          cnt += c.n;
          continue;
        }
        if (cur) D(cur[0], cur[1], cnt, st);
        cur = r;
        st = c.first;
        cnt = c.n;
      }
      if (cur) D(cur[0], cur[1], cnt, st);
      if (!sh) {
        stats.tris = tris;
        stats.draws = dr;
      }
    },
  });
  return {
    d,
    stats,
    U,
    set(i, v) {
      U[i] = v;
      dev.queue.writeBuffer(ub, 0, U);
    },
    ready: Promise.all([maps.ready, ctx.engine?.joined ? null : d.job]),
  };
}
