import { buffer, shader, tex } from '../../engine/gpu.js';
import { TARGETS } from '../../engine/targets.js';
import { frustumPlanes } from '../../engine/renderer.js';
import { SSV_DEPTH } from '../../engine/shadows/index.js';
import { pack, withTails } from './pack.js';
import { LEAF_F } from './kit.js';
import { density, meshDensity } from './density.js';
import * as W from './wgsl.js';
import { leafLight } from '../lighting/traced.js';

const BU = GPUBufferUsage,
  SS = GPUShaderStage,
  VF = SS.VERTEX | SS.FRAGMENT;

function template([rows, cols]) {
  const v = [],
    ix = [];
  for (let b = 0; b < W.BATCH; b++) {
    const o = v.length / 2;
    if (cols === 2) {
      v.push(0, 0, 1, 0.42, 0, 1, -1, 0.42);
      ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
      continue;
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) v.push((c / (cols - 1)) * 2 - 1, r / (rows - 1));
    for (let r = 0; r < rows - 1; r++)
      for (let c = 0; c < cols - 1; c++) {
        const a = o + r * cols + c;
        ix.push(a, a + 1, a + cols + 1, a, a + cols + 1, a + cols);
      }
  }
  return { v: new Float32Array(v), i: new Uint16Array(ix), nv: v.length / 2 / W.BATCH };
}

export class Canopy {
  constructor(engine, recs, parts, made = null) {
    const r = (this.r = engine.renderer),
      d = (this.d = engine.device),
      T = engine.options.tune || {};
    this.name = 'canopy';
    this.owner = 'plants';
    const K = (this.K = made ? made.K : pack(recs));
    this.dens = made ? made.dens : density(withTails(recs), meshDensity(parts));
    const st = (a, l) => buffer(d, a, BU.STORAGE, l);
    this.leaves = st(K.L);
    this.sprays = st(K.S);
    this.pals = st(K.P);
    this.lit = d.createBuffer({ size: K.nl * 8, usage: BU.STORAGE });
    this.poses = d.createBuffer({ size: K.ns * 80, usage: BU.STORAGE });
    const total = Math.ceil(K.nl / W.BATCH) + K.ns;
    this.cap = [total, Math.min(total, 60000), Math.min(total, 20000), 0];
    this.off = [0, this.cap[0], this.cap[0] + this.cap[1]];
    this.list = d.createBuffer({ size: (this.off[2] + this.cap[2]) * 8, usage: BU.STORAGE });
    this.args = d.createBuffer({ size: 96, usage: BU.STORAGE | BU.INDIRECT | BU.COPY_DST | BU.COPY_SRC });
    this.cu = d.createBuffer({ size: 192, usage: BU.UNIFORM | BU.COPY_DST });
    this.cud = new ArrayBuffer(192);
    this.actB = st(new Float32Array(4));
    this.tune = { thin: T.cthin ?? 2.2, keep: T.ckeep ?? 0.12, l1: T.cl1 ?? 9, l2: T.cl2 ?? 40, wind: T.cwind ?? 1 };
    this.tu = d.createBuffer({ size: 48, usage: BU.UNIFORM | BU.COPY_DST });
    this.setTune([
      T.clo ?? 1.4,
      T.chi ?? 0.85,
      T.cthru ?? 0.4,
      T.cgi ?? 1.0,
      T.clean ?? 0.55,
      T.cspec ?? 0.7,
      T.cnear ?? 10,
      T.cgrad ?? 0.8,
      T.cdbg ?? 0,
      T.cvar ?? 0.7,
      T.calb ?? 0.85,
      T.ctra ?? 0.9,
    ]);
    this.tpl = W.LODS.map((l, k) => {
      const t = template(l);
      const u = new ArrayBuffer(32);
      new Uint32Array(u).set([this.off[k], t.nv, k, 0]);
      new Float32Array(u).set([k === 1 ? 1.12 : 1.0, 1.25, 0, 0], 4);
      return {
        ...t,
        vb: buffer(d, t.v, BU.VERTEX),
        ib: buffer(d, t.i, BU.INDEX),
        ub: buffer(d, new Uint8Array(u), BU.UNIFORM),
      };
    });
    this.argInit = new Uint32Array(24);
    this.tpl.forEach((t, k) => (this.argInit[k * 8] = t.i.length));
    this.vis = new Map();
    const leaf = engine.mats.leaf;
    this.leafSrc = leaf.folSrc || leaf.wgsl;
    this.matBG = d.createBindGroup({
      layout: r.matLayout,
      entries: [
        { binding: 0, resource: { buffer: buffer(d, new Float32Array(36), BU.UNIFORM) } },
        { binding: 1, resource: leaf.tex0.createView() },
        { binding: 2, resource: leaf.tex1.createView() },
      ],
    });
    this.ready = this.compile();
    this.ready.catch((e) => console.error('canopy compile', e.message));
  }
  setTune(a) {
    this.tuneA = a;
    this.d.queue.writeBuffer(this.tu, 0, new Float32Array(a));
  }
  async compile() {
    const d = this.d,
      r = this.r;
    const ro = (b, v = VF) => ({ binding: b, visibility: v, buffer: { type: 'read-only-storage' } });
    const L = (e) => d.createBindGroupLayout({ entries: e });
    const bg = (layout, res) =>
      d.createBindGroup({
        layout,
        entries: res
          .map((x, i) => x && { binding: i, resource: x instanceof GPUBuffer ? { buffer: x } : x })
          .filter(Boolean),
      });
    const vbl = [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }];
    const base = [this.leaves, this.sprays, this.pals];
    this.spdVis = W.sprayVis(this, W.CULL);
    const cm = shader(d, W.CULL, 'canopy.cull');
    const cl = L([
      { binding: 0, visibility: SS.COMPUTE, buffer: {} },
      ro(1, SS.COMPUTE),
      ...[2, 3, 4].map((b) => ({ binding: b, visibility: SS.COMPUTE, buffer: { type: 'storage' } })),
      ro(5, SS.COMPUTE),
    ]);
    this.cl = cl;
    this.cbg = bg(cl, [this.cu, this.sprays, this.poses, this.args, this.list, this.actB]);
    const cpl = d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, cl] });
    const rl = L([0, 1, 2, 3, 4].map((b) => ro(b, SS.VERTEX)));
    this.rbg = bg(rl, [...base, this.poses, this.list]);
    const ol = L([{ binding: 0, visibility: SS.VERTEX, buffer: {} }]);
    for (const t of this.tpl) t.bg = bg(ol, [t.ub]);
    const rm = shader(d, W.RASTER, 'canopy.raster');
    const sl = L([0, 1, 2].map((b) => ro(b, SS.VERTEX)));
    this.sbg = bg(sl, base);
    const sm = shader(d, W.SHADOW, 'canopy.shadow');
    const empty = L([]);
    const spl = d.createPipelineLayout({ bindGroupLayouts: [empty, sl, empty, r.shadows.passLayout] });
    const sds = {
      format: SSV_DEPTH,
      depthWriteEnabled: true,
      depthCompare: 'less-equal',
      depthBias: 1,
      depthBiasSlopeScale: 1.0,
    };
    this.vl = L([
      ...[0, 1, 2, 3, 4].map((b) => ro(b, SS.FRAGMENT)),
      { binding: 5, visibility: SS.FRAGMENT, texture: { sampleType: 'uint' } },
      { binding: 7, visibility: SS.FRAGMENT, buffer: {} },
    ]);
    this.mkVbg = (v) => bg(this.vl, [...base, this.poses, this.lit, v, null, this.tu]);
    const vm = shader(d, W.resolve(this.leafSrc), 'canopy.resolve');
    const cp = (layout, module, entryPoint) =>
      d.createComputePipelineAsync({ layout, compute: { module, entryPoint } });
    const C = SS.COMPUTE;
    this.bl = L([
      ro(0, C),
      ro(1, C),
      ro(2, C),
      { binding: 3, visibility: C, buffer: {} },
      { binding: 4, visibility: C, texture: { viewDimension: '3d' } },
      { binding: 5, visibility: C, buffer: { type: 'storage' } },
      ro(6, C),
    ]);
    this.mkBbg = (u, t, f) => bg(this.bl, [...base, u, t, this.lit, f]);
    const fl = L([
      ro(0, C),
      ro(1, C),
      ro(2, C),
      { binding: 3, visibility: C, buffer: { type: 'storage' } },
      { binding: 4, visibility: C, buffer: {} },
    ]);
    this.mkFbg = (f, u) => bg(fl, [...base, f, u]);
    const nl = L([
      ro(0, C),
      ro(1, C),
      ro(2, C),
      { binding: 3, visibility: C, buffer: { type: 'storage' } },
      { binding: 4, visibility: C, buffer: { type: 'storage' } },
      { binding: 5, visibility: C, buffer: {} },
    ]);
    this.mkNbg = (a, u) => bg(nl, [...base, a, this.lit, u]);
    const nm = shader(d, W.NORM, 'canopy.norm'),
      npl = d.createPipelineLayout({ bindGroupLayouts: [empty, nl] });
    [this.pSum, this.pApply] = await Promise.all([cp(npl, nm, 'sum'), cp(npl, nm, 'apply')]);
    this.pCut = await d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, rl, ol] }),
      vertex: { module: rm, entryPoint: 'vs', buffers: vbl },
      fragment: { module: rm, entryPoint: 'fsCut', targets: [{ format: 'rgba32uint' }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    });
    this.pSplat = await cp(
      d.createPipelineLayout({ bindGroupLayouts: [empty, fl] }),
      shader(d, W.SPLAT, 'canopy.splat'),
      'main',
    );
    const bm = shader(d, W.BAKE, 'canopy.bake');
    [this.pCull, this.pClamp, this.pRas, this.pSh, this.pPeel, this.pRes, this.pBake] = await Promise.all([
      cp(cpl, cm, 'main'),
      cp(cpl, cm, 'clampArgs'),
      d.createRenderPipelineAsync({
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, rl, ol] }),
        vertex: { module: rm, entryPoint: 'vs', buffers: vbl },
        fragment: { module: rm, entryPoint: 'fs', targets: [{ format: 'rgba32uint' }] },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
      }),
      d.createRenderPipelineAsync({
        layout: spl,
        vertex: { module: sm, entryPoint: 'vs', buffers: vbl },
        depthStencil: sds,
      }),
      d.createRenderPipelineAsync({
        layout: spl,
        vertex: { module: sm, entryPoint: 'vs', buffers: vbl },
        fragment: { module: sm, entryPoint: 'peel', targets: [] },
        depthStencil: sds,
      }),
      d.createRenderPipelineAsync({
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, this.vl, r.matLayout] }),
        vertex: { module: vm, entryPoint: 'vs' },
        fragment: { module: vm, entryPoint: 'fs', targets: TARGETS.map((format) => ({ format })) },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
      }),
      cp(d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, this.bl] }), bm, 'main'),
    ]);
  }
  async start() {
    await this.ready;
    await this.spdVis?.ready;
    const r = this.r,
      d = this.d;
    r.canopyShadow = (p, kind) => {
      const t = this.tpl[0];
      p.setPipeline(kind === 'peel' ? this.pPeel : this.pSh);
      p.setBindGroup(1, this.sbg);
      p.setVertexBuffer(0, t.vb);
      p.setIndexBuffer(t.ib, 'uint16');
      p.drawIndexed(t.i.length, Math.ceil(this.K.nl / W.BATCH));
    };
    r._writeFrame({ position: [0, 1.6, 10], target: [0, 2, 0], fovY: 1 }, 0);
    r.shadowDirty = true;
    r._cachedShadows();
    const G = this.dens,
      t = tex(d, G.dim[0], G.dim[1], 'r8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
        depth: G.dim[2],
        dimension: '3d',
      });
    d.queue.writeTexture({ texture: t }, G.out, { bytesPerRow: G.dim[0], rowsPerImage: G.dim[1] }, G.dim);
    const T = r.opts.tune || {};
    const u = buffer(
      d,
      new Float32Array([...G.lo, G.vs, ...G.dim, G.max, this.K.nl, T.cao ?? 0.5, T.ctr ?? 0.5, T.cfine ?? 0.6]),
      BU.UNIFORM,
    );
    const fine = d.createBuffer({ size: 4 << 22, usage: BU.STORAGE }),
      nu = buffer(d, new Uint32Array([this.K.nl, 0, 0, 0]), BU.UNIFORM);
    const e = d.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(this.pSplat);
    p.setBindGroup(1, this.mkFbg(fine, nu));
    p.dispatchWorkgroups(4096, Math.ceil(this.K.nl / 262144));
    p.setPipeline(this.pBake);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.mkBbg(u, t.createView(), fine));
    p.dispatchWorkgroups(4096, Math.ceil(this.K.nl / 262144));
    const acc = d.createBuffer({ size: 65536 * 8, usage: BU.STORAGE });
    p.setBindGroup(
      1,
      this.mkNbg(acc, buffer(d, new Float32Array([this.K.nl, T.cnorm ?? 0.7, T.cref ?? 0.45, 0]), BU.UNIFORM)),
    );
    p.setPipeline(this.pSum);
    p.dispatchWorkgroups(4096, Math.ceil(this.K.nl / 262144));
    p.setPipeline(this.pApply);
    p.dispatchWorkgroups(4096, Math.ceil(this.K.nl / 262144));
    p.end();
    d.queue.submit([e.finish()]);
    await d.queue.onSubmittedWorkDone();
    await leafLight(r, this.lit, this.K.nl);
    t.destroy();
    fine.destroy();
    acc.destroy();
    this.dens = null;
    this.K.L = null;
    this.on = true;
  }
  target() {
    const r = this.r,
      k = r.w + 'x' + r.h;
    let v = this.vis.get(k);
    if (!v) {
      const t = tex(
        this.d,
        r.w,
        r.h,
        'rgba32uint',
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      );
      const view = t.createView();
      v = { t, view, bg: this.mkVbg(view) };
      this.vis.set(k, v);
    }
    return v;
  }
  prepare(enc, r) {
    this.cur = null;
    if (!this.on || r.skip?.canopy || r.skip?.leaf) return;
    const F = r.frameData,
      f = new Float32Array(this.cud),
      u = new Uint32Array(this.cud);
    frustumPlanes(r.viewProj, true).forEach((p, i) => f.set(p, i * 4));
    const t = F[139],
      tp = F[100],
      k = this.tune;
    f.set([F[136], F[137], F[138], F[21] * r.h * 0.5, t, tp, k.wind, 0, k.thin, k.keep, k.l1, k.l2], 24);
    u.set([this.K.ns, ...this.off, ...this.cap], 36);
    this.spdVis?.begin(enc, r, f, u);
    this.d.queue.writeBuffer(this.cu, 0, this.cud);
    this.d.queue.writeBuffer(this.args, 0, this.argInit);
    const p = enc.beginComputePass();
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.cbg);
    p.setPipeline(this.pCull);
    p.dispatchWorkgroups(Math.ceil(this.K.ns / 64));
    p.setPipeline(this.pClamp);
    p.dispatchWorkgroups(1);
    p.end();
    this.cur = this.target();
  }
  drawVis(enc, r) {
    if (!this.cur) return;
    const p = enc.beginRenderPass({
      colorAttachments: [{ view: this.cur.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      depthStencilAttachment: { view: r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setPipeline(this.pRas);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.rbg);
    this.tpl.forEach((t, k) => {
      if (k === 2) p.setPipeline(this.pCut);
      p.setBindGroup(2, t.bg);
      p.setVertexBuffer(0, t.vb);
      p.setIndexBuffer(t.ib, 'uint16');
      p.drawIndexedIndirect(this.args, k * 32);
    });
    p.end();
    this.spdVis?.mark(enc, r, this.cur.view);
  }
  drawOpaque(p, r) {
    if (!this.cur) return;
    p.setPipeline(this.pRes);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.cur.bg);
    p.setBindGroup(2, this.matBG);
    p.draw(3);
  }
  async counts() {
    const b = this.d.createBuffer({ size: 96, usage: BU.MAP_READ | BU.COPY_DST });
    const e = this.d.createCommandEncoder();
    e.copyBufferToBuffer(this.args, 0, b, 0, 96);
    this.d.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const a = new Uint32Array(b.getMappedRange());
    return [0, 1, 2].map((k) => a[k * 8 + 1] * W.BATCH);
  }
}
