import { shader, uniformBuffer, texture } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT, HDR_FORMAT, VEL_FORMAT } from '../../engine/renderer.js';
import { lensInfo } from '../forest/lens.js';
import { lazy, shelf } from '../../engine/compile.js';
import { group, kernel, lazyKernel, rwBuf } from './util.js';
import * as S from './core-wgsl.js';

export function createCore(ctx) {
  {
    const pre = shelf.take(ctx.renderer, 'core', true);
    if (pre) return pre;
  }
  const r = ctx.renderer,
    dev = r.device,
    C = r.commonWGSL;
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const P = {
    mode: 2,
    filter: 0.62,
    slab: 1.4,
    debug: 0,
    lod: 1,
    threshold: 0.5,
    dec: 4,
    dec2: 0.4,
    prior: 0.5,
    measure: 0,
    seed: 0,
    puffs: true,
    ...(ctx.options.splats || {}),
  };
  const ubo = uniformBuffer(dev, 80, 'splatU'),
    U = new Float32Array(20);
  const counter = rwBuf(dev, 64, 'splatCount');
  const list = rwBuf(dev, S.MAX_SPLATS * 48, 'splatList');
  const puffs = rwBuf(dev, S.MAX_PUFFS * 32, 'puffs');
  const args = rwBuf(dev, 64, 'splatArgs', GPUBufferUsage.INDIRECT);
  const gens = [];
  const emitG = group(dev, 'uwwwd');
  const rastG = group(dev, 'urrwwd');
  const resG = group(dev, 'uwrwwwsssS');
  const tiles = rwBuf(dev, S.MAX_TILES * 4, 'tiles');
  const argG = group(dev, 'rw', [counter, args]);
  const kArgs = kernel(dev, [argG.layout], S.ARGS_WGSL, 'args0'),
    kArgs1 = kernel(dev, [argG.layout], S.ARGS_WGSL, 'args1');
  const rm = shader(dev, C + S.RASTER_WGSL, 'splatRaster');
  const kDepth = kernel(dev, [r.frameLayout, rastG.layout], rm, 'depthPass');
  const kAcc = kernel(dev, [r.frameLayout, rastG.layout], rm, 'accumPass');
  const [kR2, kR3] = ['refPass2', 'refPass3'].map((k) =>
    (P.mode > 2.5 ? kernel : lazyKernel)(dev, [r.frameLayout, rastG.layout], rm, k),
  );
  const kRes = kernel(dev, [r.frameLayout, resG.layout], C + S.RESOLVE_WGSL, 'resolve');
  const compG = group(dev, 'uttttr', null, VF);
  const dual = dev.features.has('dual-source-blending') && !ctx.options.noDual;
  const cm = shader(dev, dual ? S.COMP_WGSL(true).replace('\n', '\n' + C) : C + S.COMP_WGSL(false), 'splatComp'),
    cl = r.pipelineLayout([compG.layout]);
  const over = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  };
  const two = { srcFactor: 'one', dstFactor: 'one-minus-src1-alpha' };
  const rp = (fs, targets, ds) =>
    dev.createRenderPipeline({
      label: fs,
      layout: cl,
      vertex: { module: cm, entryPoint: 'vs' },
      fragment: { module: cm, entryPoint: fs, targets },
      depthStencil: ds,
    });
  const pCol = rp('fsCol', [{ format: HDR_FORMAT, blend: dual ? { color: two, alpha: two } : over }]);
  const pZ = rp('fsZ', [OPAQUE_TARGETS[1], OPAQUE_TARGETS[2]], { ...DEPTH_STATE, depthCompare: 'always' });
  const add1 = { srcFactor: 'one', dstFactor: 'one' };
  const addT = { format: HDR_FORMAT, blend: { color: add1, alpha: add1 } };
  const puffG = group(dev, 'urd', null, VF);
  const pm = shader(dev, C + S.PUFF_WGSL, 'puff');
  const puffPipe = (d) => (P.warmPuffs ? dev.createRenderPipeline(d) : lazy(dev, d));
  const pPuff = puffPipe({
    layout: dev.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, puffG.layout] }),
    vertex: { module: pm, entryPoint: 'vsP' },
    fragment: { module: pm, entryPoint: 'fsP', targets: [addT, addT] },
  });
  const pcG = group(dev, 'f@1,f', null, VF),
    pcm = shader(dev, C + S.PUFFC_WGSL, 'puffC');
  const pPC = puffPipe({
    layout: r.pipelineLayout([pcG.layout]),
    vertex: { module: pcm, entryPoint: 'vs' },
    fragment: {
      module: pcm,
      entryPoint: 'fs',
      targets: [
        { format: HDR_FORMAT, blend: over },
        { format: VEL_FORMAT, writeMask: 0 },
      ],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
  });
  let T = null;
  const targets = () => {
    if (T && T.w === r.width && T.h === r.height) return T;
    T?.all.forEach((x) => x.destroy());
    const w = r.width,
      h = r.height,
      pw = Math.ceil(w / 4),
      ph = Math.ceil(h / 4);
    const anchor = rwBuf(dev, w * h * 4, 'anchor'),
      acc = rwBuf(dev, (w * h * 10 + Math.ceil(w / 8) * Math.ceil(h / 8)) * 4, 'acc');
    const outs = [0, 1, 2, 3].map((i) =>
      texture(
        dev,
        w,
        h,
        i < 3 ? HDR_FORMAT : 'r32float',
        GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      ),
    );
    const pf = [0, 1].map(() =>
      texture(dev, pw, ph, HDR_FORMAT, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING),
    );
    const ov = outs.map((t) => t.createView()),
      pv = pf.map((t) => t.createView()),
      z = r.views.depth;
    T = {
      w,
      h,
      pw,
      ph,
      anchor,
      acc,
      pv,
      all: [anchor, acc, ...outs, ...pf],
      emit: emitG.bind([ubo, counter, list, puffs, z]),
      rast: rastG.bind([ubo, counter, list, anchor, acc, z]),
      res: resG.bind([ubo, counter, list, anchor, acc, tiles, ...ov]),
      comp: compG.bind([ubo, ...ov, tiles]),
      puff: puffG.bind([ubo, puffs, z]),
      pc: pcG.bind(pv),
    };
    return T;
  };
  const core = {
    params: P,
    gens,
    emitLayout: emitG.layout,
    EMIT: C + S.EMIT_WGSL,
    add(g) {
      g.on = g.on ?? true;
      gens.push(g);
      return g;
    },
    emitter(g2, code, entry) {
      return kernel(dev, [r.frameLayout, emitG.layout, g2.layout], C + S.EMIT_WGSL + code, entry);
    },
    async counts() {
      const b = dev.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const e = dev.createCommandEncoder();
      e.copyBufferToBuffer(counter, 0, b, 0, 16);
      dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const a = [...new Uint32Array(b.getMappedRange())];
      b.destroy();
      return { splats: a[0], puffs: a[1] };
    },
  };
  let anyPuff = false;
  const mod = {
    name: 'splats',
    order: 50,
    core,
    shadowCascades: null,
    update(f) {
      for (const g of gens) if (g.on) g.update?.(f);
    },
    encodePre(enc, f) {
      for (const g of gens) if (g.on) g.encodePre?.(enc, f);
    },
    drawShadow(pass, c, f) {
      for (const g of gens) if (g.on) g.drawShadow?.(pass, c, f);
    },
    drawOpaque(p, f) {
      for (const g of gens) if (g.on) g.drawOpaque?.(p, f);
    },
    encodeSplats(enc, f) {
      const t = targets();
      const L = lensInfo(f, r, ctx.world);
      let focus = L?.focus ?? f.cam.focusDist;
      if (!(focus > 0)) {
        const g = ctx.world.fox?.evaluate?.(f.time)?.com || f.cam.target,
          d = f.fwd,
          o = f.cam.position;
        focus = Math.max(0.5, (g[0] - o[0]) * d[0] + (g[1] - o[1]) * d[1] + (g[2] - o[2]) * d[2]);
      }
      U.set([
        t.w,
        t.h,
        t.h / (2 * Math.tan(f.cam.fovY / 2)),
        S.MAX_SPLATS,
        focus,
        L?.cocInf ?? 0,
        L?.maxCoc ?? 0,
        P.lod,
        P.mode,
        P.filter,
        P.slab,
        P.debug,
        t.pw,
        t.ph,
        (r.frameIndex + 4096 + P.seed) % 8192,
        P.threshold,
        P.dec,
        P.dec2,
        P.prior,
        P.measure,
      ]);
      dev.queue.writeBuffer(ubo, 0, U);
      for (const g of gens) if (g.on) g.encodeLit?.(enc, f);
      enc.clearBuffer(counter);
      const cp = enc.beginComputePass();
      cp.setBindGroup(0, r.frameBG);
      cp.setBindGroup(1, t.emit);
      anyPuff = false;
      for (const g of gens)
        if (g.on && !g.hide) {
          g.emit(cp, f);
          if (g.puffy) anyPuff = true;
        }
      cp.setPipeline(kArgs);
      cp.setBindGroup(0, argG.bg);
      cp.dispatchWorkgroups(1);
      cp.setBindGroup(0, r.frameBG);
      cp.setBindGroup(1, t.rast);
      if (P.mode < 2.5 || P.measure) {
        cp.setPipeline(kDepth);
        cp.dispatchWorkgroupsIndirect(args, 0);
      }
      cp.setPipeline(kAcc);
      cp.dispatchWorkgroupsIndirect(args, 0);
      if (P.mode > 2.5)
        for (const k of [kR2, kR3]) {
          cp.setPipeline(k);
          cp.dispatchWorkgroupsIndirect(args, 0);
        }
      cp.setBindGroup(1, t.res);
      cp.setPipeline(kRes);
      cp.dispatchWorkgroups(Math.ceil(t.w / 8), Math.ceil(t.h / 8));
      cp.setPipeline(kArgs1);
      cp.setBindGroup(0, argG.bg);
      cp.dispatchWorkgroups(1);
      cp.end();
      anyPuff = anyPuff && P.puffs;
      if (anyPuff) {
        const p = enc.beginRenderPass({
          colorAttachments: t.pv.map((view) => ({ view, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' })),
        });
        p.setPipeline(pPuff);
        p.setBindGroup(0, r.frameBG);
        p.setBindGroup(1, t.puff);
        p.drawIndirect(args, 16);
        p.end();
      }
      const ld = (view) => ({ view, loadOp: 'load', storeOp: 'store' });
      const run = (desc, pipe) => {
        const p = enc.beginRenderPass(desc);
        p.setPipeline(pipe);
        p.setBindGroup(0, r.frameBG);
        p.setBindGroup(1, r.emptyBG);
        p.setBindGroup(2, t.comp);
        p.drawIndirect(args, 32);
        p.end();
      };
      run({ colorAttachments: [ld(r.views.hdr)] }, pCol);
      run(
        {
          colorAttachments: [ld(r.views.vel), ld(r.views.normal)],
          depthStencilAttachment: { view: r.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
        },
        pZ,
      );
    },
    drawTransparent(pass) {
      if (!anyPuff || !T) return;
      pass.setPipeline(pPC);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, T.pc);
      pass.draw(3);
    },
    dispose() {
      [counter, list, puffs, args, tiles, ...(T?.all || [])].forEach((x) => x.destroy());
      T = null;
    },
  };
  core.module = mod;
  return core;
}
