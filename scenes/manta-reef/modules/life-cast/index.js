import { SPECIES } from './species.js';
import { adaptGroup } from '../gi/adapt.js';
import { buildMesh, bodyShape, texWindow } from './mesh.js';
import { C, NC, STRIDE, writeSpine, writeFrame } from './rig.js';
import { lightWGSL, shadeWGSL, SHADOW_WGSL, TUNE } from './shade.wgsl.js';
import { cast } from './cast.js';
import { GAIT } from './sim.js';
import { escorts } from './escorts.js';
import { makeEnv } from './sim.js';

const MAXF = 128;
const off = (ctx) =>
  ctx.options?.lifeCast === false || (ctx.options?.lifeResidents !== true && ctx.options?.lifeEscorts === false);

export function preload(ctx) {
  if (off(ctx)) return null;
  const get = (n) =>
    fetch(new URL('../../assets/life-cast/' + n + '.' + 'webp', import.meta.url))
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const meshes = SPECIES.map((S) => [buildMesh(S, 0.6), buildMesh(S, 0.3)]);
  const can = fetch(new URL('../../assets/life-cast/canopy.bin', import.meta.url))
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  return Promise.all([...['albedo', 'normal', 'mask'].map(get), can]).then((tex) => ({ tex, meshes }));
}

export function prepare(ctx) {
  if (off(ctx)) return null;
  const { engine, device } = ctx;
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const ro = (b, vis = VF) => ({ binding: b, visibility: vis, buffer: { type: 'read-only-storage' } });
  const tx = (b) => ({ binding: b, visibility: GPUShaderStage.FRAGMENT, texture: {} });
  const bgl = device.createBindGroupLayout({
    entries: [
      ro(0),
      ro(1),
      ro(2),
      tx(3),
      tx(4),
      tx(5),
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    ],
  });
  const lbgl = device.createBindGroupLayout({
    entries: [
      ro(0, GPUShaderStage.COMPUTE),
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const lit = adaptGroup(engine.sharedWGSL(), {
    'lifecast.light': lightWGSL(engine.lightingWGSL),
    'lifecast.body': shadeWGSL(engine.lightingWGSL, { ...TUNE, ...(ctx.options?.lifeLook || {}) }),
  });
  const wgsl = lit['lifecast.body'];
  return {
    bgl,
    lbgl,
    light: device.createComputePipeline({
      label: 'lifecast.light',
      layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, lbgl] }),
      compute: {
        module: device.createShaderModule({
          label: 'lifecast.light',
          code: engine.sharedWGSL() + '\n' + lit['lifecast.light'],
        }),
        entryPoint: 'csLight',
      },
    }),
    body: engine.createPipeline({
      label: 'lifecast.body',
      wgsl,
      vertex: 'vs',
      fragment: 'fs',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
    }),
    fin: engine.createPipeline({
      label: 'lifecast.fin',
      wgsl,
      vertex: 'vsFin',
      fragment: 'fsFin',
      bindGroupLayouts: [bgl],
      cullMode: 'none',
      transparent: true,
    }),
    shadow: engine.createShadowPipeline({ label: 'lifecast.shadow', wgsl: SHADOW_WGSL, bindGroupLayouts: [bgl] }),
  };
}

function mipTexture(device, bmp, format) {
  const levels = 7;
  const tex = device.createTexture({
    size: [bmp.width, bmp.height],
    format,
    mipLevelCount: levels,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
  const mod = device.createShaderModule({
    code: `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSample(t, s, i.uv); }`,
  });
  const pipe = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format }] },
  });
  const smp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const enc = device.createCommandEncoder();
  for (let l = 1; l < levels; l++) {
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: tex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 }) },
        { binding: 1, resource: smp },
      ],
    });
    const p = enc.beginRenderPass({
      colorAttachments: [
        { view: tex.createView({ baseMipLevel: l, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' },
      ],
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
  }
  device.queue.submit([enc.finish()]);
  return tex.createView();
}

export default async function create(ctx) {
  const { engine, device, shared } = ctx;
  const mod = { name: 'life-cast', fish: [] };
  if (off(ctx)) return mod;
  const t0 = performance.now();
  const P = ctx.prepared || prepare(ctx),
    pre = ctx.preloaded || (await preload(ctx));
  const up = (arr, usage) => {
    const b = device.createBuffer({
      size: arr.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST,
      mappedAtCreation: true,
    });
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    b.unmap();
    return b;
  };
  const sdata = new Float32Array(SPECIES.length * 24);
  const meshes = SPECIES.map((S, i) => {
    const [hi, lo] = pre.meshes[i],
      sh = bodyShape(S),
      [X, Y] = texWindow(S);
    let hd = 0;
    for (let s = 0; s < S.end; s += 0.02) hd = Math.max(hd, (sh.top(s) - sh.bot(s)) / 2);
    sdata.set(
      [
        ...hi.info.eye,
        ...hi.info.pect,
        ...hi.info.pelvic,
        X,
        Y,
        S.end,
        hd,
        ...S.iris,
        1,
        S.swim.k,
        S.pect.open,
        GAIT[S.name]?.flap || 0,
        0,
      ],
      i * 24,
    );
    return [hi, lo].map((m) => ({
      vb: up(m.vertices, GPUBufferUsage.VERTEX),
      ib: up(m.indices, GPUBufferUsage.INDEX),
      count: m.count,
      opaque: m.opaque,
    }));
  });
  const views = [
    mipTexture(device, pre.tex[0], 'rgba8unorm-srgb'),
    mipTexture(device, pre.tex[1], 'rgba8unorm'),
    mipTexture(device, pre.tex[2], 'rgba8unorm'),
  ];
  const smp = device.createSampler({
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 2,
  });
  const mk = (size) => device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const ib = mk(MAXF * STRIDE * 4),
    lb = mk(MAXF * 64),
    sbuf = up(sdata, GPUBufferUsage.STORAGE);
  const g = device.createBindGroup({
    layout: P.bgl,
    entries: [
      ...[ib, sbuf, lb].map((buffer, binding) => ({ binding, resource: { buffer } })),
      ...views.map((resource, k) => ({ binding: 3 + k, resource })),
      { binding: 6, resource: smp },
    ],
  });
  const lg = device.createBindGroup({
    layout: P.lbgl,
    entries: [ib, lb].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  let residents;
  if (ctx.options?.lifeResidents !== true) {
    residents = [];
    residents.env = await makeEnv(ctx, null);
  } else residents = await cast(ctx, pre.tex[3]);
  const esc = ctx.options?.lifeEscorts === false ? [] : await escorts(ctx, residents.env);
  mod.fish = [...residents, ...esc].slice(0, MAXF);
  mod.env = residents.env;
  mod.loadMs = performance.now() - t0;
  const data = new Float32Array(MAXF * STRIDE),
    pose = new Float32Array(NC);
  const draws = [],
    vis = [];
  let count = 0;
  function update(enc, st) {
    const t = st.time,
      cam = engine.camera,
      cp = cam.position,
      vp = engine.viewProj;
    const focal = 540 / Math.tan((cam.fovY * Math.PI) / 360);
    vis.length = 0;
    draws.length = 0;
    for (let i = 0; i < mod.fish.length; i++) {
      const f = mod.fish[i];
      f.sample(t, pose);
      const x = pose[0],
        y = pose[1],
        z = pose[2];
      const d = Math.max(0.1, Math.hypot(x - cp[0], y - cp[1], z - cp[2]));
      const px = (f.size * focal) / d;
      if (px < 4) continue;
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15],
        cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12],
        cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
      const r = f.size * 2.5;
      const on = cw > -f.size && Math.abs(cx) < cw + r && Math.abs(cy) < cw + r;
      if (!on && d > 12) continue;
      vis.push({ f, d, px, on, lod: px > 50 ? 0 : 1 });
    }
    vis.sort((a, b) => (a.on === b.on ? a.f.sp - b.f.sp || a.lod - b.lod || b.d - a.d : a.on ? -1 : 1));
    count = vis.length;
    vis.forEach((v, k) => {
      const f = v.f,
        o = k * STRIDE;
      f.sample(t, pose);
      writeFrame(data, o, pose, f.size);
      const ex = 1.1 + 0.3 * Math.min(1, Math.max(0, (200 - v.px) / 120));
      pose[C.amp] *= ex;
      pose[C.bend0] *= ex;
      pose[C.bend1] *= ex;
      pose[C.bend2] *= ex;
      pose[C.peff] *= ex;
      data[o + 7] = f.sp;
      data[o + 11] = f.seed;
      data[o + 15] = v.px;
      data[o + 16] = pose[C.phase] % (Math.PI * 200);
      data[o + 17] = pose[C.amp];
      data[o + 18] = pose[C.pphase] % (Math.PI * 200);
      data[o + 19] = pose[C.peff];
      data[o + 20] = pose[C.brakeL];
      data[o + 21] = pose[C.brakeR];
      data[o + 22] = pose[C.spread];
      data[o + 23] = t + f.seed * 10;
      data[o + 24] = pose[C.lag];
      data[o + 25] = pose[C.lagV];
      data[o + 26] = 0.5 + 0.5 * Math.sin(t * 5 + f.seed * 20);
      data[o + 27] = f.variant;
      data[o + 28] = (f.build || 1) * (1 - 0.07 * pose[C.squash]);
      data[o + 29] = pose[C.feed];
      data[o + 30] = f.fade ?? 1;
      data[o + 31] = pose[C.alt];
      writeSpine(data, o, f.swim || SPECIES[f.sp].swim, pose, f.wave || 1);
      const mesh = meshes[f.sp][v.lod],
        last = draws[draws.length - 1];
      if (last && last.mesh === mesh && last.on === v.on) last.n++;
      else draws.push({ mesh, first: k, n: 1, on: v.on });
    });
    if (count) device.queue.writeBuffer(ib, 0, data, 0, count * STRIDE);
  }
  const draw = (pass, d, a, n) => {
    pass.setVertexBuffer(0, d.mesh.vb);
    pass.setIndexBuffer(d.mesh.ib, 'uint32');
    pass.drawIndexed(n, d.n, a, 0, d.first);
  };
  Object.assign(mod, {
    update,
    afterShadow(enc) {
      if (!count) return;
      const p = enc.beginComputePass({ label: 'lifecast.light' });
      p.setPipeline(P.light);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, engine.lightBG);
      p.setBindGroup(2, lg);
      p.dispatchWorkgroups(Math.ceil(count / 16));
      p.end();
    },
    drawShadow(pass, c) {
      if (!count || c > 0) return;
      pass.setPipeline(P.shadow);
      pass.setBindGroup(1, g);
      for (const d of draws) draw(pass, d, 0, d.mesh.count);
    },
    drawOpaque(pass) {
      if (!count) return;
      pass.setPipeline(P.body);
      pass.setBindGroup(2, g);
      for (const d of draws) if (d.on) draw(pass, d, 0, d.mesh.opaque);
    },
    drawTransparent(pass) {
      if (!count) return;
      pass.setPipeline(P.fin);
      pass.setBindGroup(2, g);
      for (let k = draws.length - 1; k >= 0; k--) {
        const d = draws[k];
        if (d.on) draw(pass, d, d.mesh.opaque, d.mesh.count - d.mesh.opaque);
      }
    },
    stats: () => ({ count: mod.fish.length, drawn: count, loadMs: Math.round(mod.loadMs) }),
  });
  shared.lifeCast = mod;
  return mod;
}
