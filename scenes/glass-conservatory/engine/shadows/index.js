import { tex } from '../gpu.js';
import { buildLive } from './live.js';
import { setFit } from '../spd/load/shadow.js';
import { fitSun } from './fit.js';
import { makeBaker } from './bake.js';
import { SSV } from './params.js';
import { autoPenumbra } from './penumbra.js';
import { makeGaps, gated } from './gaps.js';

export const SSV_DEPTH = 'depth16unorm';
export const IB_OFFSET = true;
const U = GPUTextureUsage;
const NU = 56;
const MIPS = 5;

export class SunShadows {
  constructor(r) {
    this.r = r;
    const d = (this.d = r.device);
    this.P = { ...SSV };
    this.near = d.createSampler({});
    this.samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
    this.baker = makeBaker(d, r.linSamp, r.pipeLoader, SSV.ss, SSV.reach);
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    this.layoutEntries = [
      { binding: 1, visibility: V, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
      { binding: 9, visibility: V, texture: {} },
      { binding: 10, visibility: V, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
      { binding: 12, visibility: V, sampler: { type: 'non-filtering' } },
      { binding: 13, visibility: V, sampler: {} },
    ];
    this.passLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      ],
    });
    this.noDepth = tex(d, 1, 1, SSV_DEPTH, U.TEXTURE_BINDING).createView();
    this.empty = [
      tex(d, 1, 1, SSV_DEPTH, U.TEXTURE_BINDING, { depth: 2 }).createView({ dimension: '2d-array' }),
      tex(d, 1, 1, 'rgba8unorm', U.TEXTURE_BINDING).createView(),
      tex(d, 1, 1, SSV_DEPTH, U.TEXTURE_BINDING, { depth: 3 }).createView({ dimension: '2d-array' }),
    ];
    this.views = this.empty;
    this.uni = new Float32Array(NU);
    this.uni.set([0, 0, 0, -1, 0, 0, 0, -1]);
    this.uni.set([1, 1, 1, 1, 0.01, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 24);
    this.tune = { bias: [0.8, 1.2, 1.0], fp: 0.6, grad: 0.6, glass: 0.02, slices: 1 };
    this.textures = [];
    r.pipeLoader?._track?.(autoPenumbra(r, this));
  }
  entries(live) {
    const v = live ? this.views : this.empty;
    return [
      { binding: 1, resource: v[0] },
      { binding: 9, resource: v[1] },
      { binding: 10, resource: v[2] },
      { binding: 12, resource: this.near },
      { binding: 13, resource: this.samp },
    ];
  }
  write(F, o) {
    const u = this.uni,
      t = this.tune,
      P = this.P,
      f = this.fit;
    if (f) {
      const k = 1 / f.texel,
        e = 1 / Math.max(f.elev, 0.25);
      u[23] = f.elev > 0.25 ? t.slices : 0;
      u[31] = P.guard * e + (P.floor - P.cuts[3]) * e;
      u.set(
        [
          P.guard * e,
          1 / (P.fade * e),
          t.grad,
          t.glass * k,
          ...t.bias,
          P.rmin * k,
          (P.rmax - P.rmin) * k,
          P.dhalf,
          P.highMin * k,
          t.fp,
        ],
        36,
      );
      u.set(
        [
          P.leafR[0] * k,
          P.leafR[1] * k,
          P.leafNear[0],
          P.leafNear[1] - P.leafNear[0],
          P.leafThrough,
          P.leafFrom[0],
          P.leafFrom[1],
          P.leafMid,
        ],
        48,
      );
    }
    F.set(u, o);
    return o + NU;
  }
  casters() {
    return this.r.objects.filter(
      (o) => o.castShadow && o.visible && !o.dynamic && !o.pl.transparent && o.instCount > 0,
    );
  }
  update() {
    const r = this.r,
      L = r.env.sunDir;
    let sig = r.objects.length;
    for (let i = 0; i < r.objects.length; i++) {
      const o = r.objects[i];
      if (o.castShadow && o.visible && !o.dynamic) sig = (sig * 31 + i + 1) % 2147483647;
    }
    const key = `${L[0]},${L[1]},${L[2]},${sig}`;
    if (!r.shadowDirty && key === r._shadowKey) return;
    r.shadowDirty = false;
    r._shadowKey = key;
    const t = r.frameData[139],
      wind = r.frameData[174];
    r.frameData[139] = 0;
    r.frameData[174] = 0;
    this.d.queue.writeBuffer(r.frameBuf, 0, r.frameData);
    this.build();
    r.frameData[139] = t;
    r.frameData[174] = wind;
    this.write(r.frameData, this.offset);
    this.d.queue.writeBuffer(r.frameBuf, 0, r.frameData);
  }
  build() {
    const r = this.r,
      d = this.d,
      P = this.P,
      t0 = performance.now();
    for (const t of this.textures) t.destroy();
    const objs = this.casters();
    const cut = new Set(objs.filter(gated));
    const solid = objs.filter((o) => !o.pl.translucent && !cut.has(o)),
      stems = objs.filter((o) => !o.pl.translucent && cut.has(o));
    const peel = (o) => (cut.has(o) ? o.pl.folPipe : o.pl.shadowPipe);
    const fit = setFit(this, objs, () =>
      fitSun(r.env.sunDir, objs, {
        texels: P.texels,
        align: 128,
        maxDim: Math.min(8192, d.limits.maxTextureDimension2D),
      }),
    );
    const { W, H } = fit,
      cw = W / 2,
      ch = H / 2;
    const G = makeGaps(this);
    const RT = U.RENDER_ATTACHMENT | U.TEXTURE_BINDING;
    const dmap = tex(d, W, H, SSV_DEPTH, RT, { label: 'sun-depth' });
    const omap = tex(d, cw, ch, SSV_DEPTH, RT, { label: 'sun-half', depth: 3 });
    const half = (l) => omap.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 });
    const bufs = [];
    const passBG = (M = fit.M, gap = 0, first = this.noDepth) => {
      const a = new Float32Array(20);
      a.set(M);
      a[16] = gap;
      const b = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(b, 0, a);
      bufs.push(b);
      return d.createBindGroup({
        layout: this.passLayout,
        entries: [
          { binding: 0, resource: { buffer: b } },
          { binding: 1, resource: first },
        ],
      });
    };
    const enc = d.createCommandEncoder();
    const drawAll = (p, list, pick, g, extra) => {
      p.setBindGroup(0, r.frameBGNoShadow);
      p.setBindGroup(3, g);
      for (const o of list) {
        const pipe = pick(o);
        if (!pipe) continue;
        p.setPipeline(pipe);
        p.setBindGroup(1, o.matBG);
        p.setBindGroup(2, o.instBG);
        p.setVertexBuffer(0, o.vb);
        if (o.dlodVb2) p.setVertexBuffer(1, o.dlodVb2);
        p.setIndexBuffer(o.ib, 'uint32', o.ibOff || 0);
        p.drawIndexed(o.indexCount, o.instCount);
      }
      if (extra) r.canopyShadow?.(p, extra);
      p.end();
    };
    const depthPass = (e, view, op = 'clear') =>
      e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: op, depthStoreOp: 'store' },
      });
    const dv = dmap.createView(),
      g0 = passBG();
    const leaves = objs.filter((o) => o.pl.translucent);
    const first = half(1),
      stop = half(2);
    const gHalf = passBG(fit.M, 0, (G.half = G.gate(enc, cw, ch))),
      gFull = passBG(fit.M, 0, G.gate(enc, W, H, undefined, G.target(W, H)));
    drawAll(depthPass(enc, half(0)), solid, (o) => o.pl.shadowPipe, g0);
    drawAll(depthPass(enc, half(0), 'load'), stems, peel, gHalf);
    drawAll(depthPass(enc, dv), solid, (o) => o.pl.shadowPipe, g0);
    drawAll(depthPass(enc, dv, 'load'), stems, peel, gFull);
    this.baker.half(enc, dv, stop, 0, true, bufs);
    G.screen(enc, dv);
    drawAll(depthPass(enc, dv, 'load'), leaves, peel, gFull, 'peel');
    this.baker.half(enc, dv, first, 0, true, bufs);
    this.baker.half(enc, dv, stop, P.leafReach / fit.range, false, bufs);
    drawAll(
      depthPass(enc, stop, 'load'),
      leaves,
      (o) => o.pl.folPipe,
      passBG(fit.M, P.leafGap / fit.range, first),
      'peel',
    );
    G.screen(enc, stop, undefined, 0.3 / fit.range);
    d.queue.submit([enc.finish()]);
    const rowZ = fit.rowZ.map((v) => v * fit.range);
    const tilted = fit.elev > 0.25,
      e = 1 / Math.max(fit.elev, 0.25);
    const rowS = [0, -e, 0, 0];
    const cuts = P.cuts.map((h) => -h * e);
    const band = cuts.map((c, i) =>
      i === 3 ? 0 : i === 2 ? (P.cuts[2] - P.floor + P.fade) * e : cuts[i + 1] - c + (P.guard + P.fade) * e,
    );
    const evalOff = cuts.map((c, i) => (i === 3 ? -c : (P.guard * e + band[i]) / 2));
    const vol = tilted
      ? tex(d, W, H, 'rgba8unorm', RT, { mips: MIPS, label: 'sun-slices' })
      : tex(d, 1, 1, 'rgba8unorm', RT);
    if (tilted) {
      const proj = (row, p) => row[0] * p[0] + row[1] * p[1] + row[2] * p[2] + row[3];
      const spots = objs.map((o) => {
        const { center, radius } = o.worldBounds;
        return {
          o,
          x: proj(fit.rowU, center) * W,
          y: proj(fit.rowV, center) * H,
          r: o.noCull ? 1e9 : radius / fit.texel,
        };
      });
      let tileGate = null;
      this.baker.slices({
        fit,
        P,
        cuts,
        evalOff,
        sOff: fit.y0.map((v) => -v * e),
        out: vol,
        depthFormat: SSV_DEPTH,
        drawTile: (e2, [x, y, w, h], view) => {
          const M = fit.M.slice(),
            sx = W / w,
            sy = H / h,
            ox = (W - 2 * x - w) / w,
            oy = (2 * y + h - H) / h;
          for (let i = 0; i < 4; i++) {
            const q = i === 3 ? 1 : 0;
            M[i * 4] = fit.M[i * 4] * sx + ox * q;
            M[i * 4 + 1] = fit.M[i * 4 + 1] * sy + oy * q;
          }
          const list = spots
            .filter((s) => s.x + s.r > x && s.x - s.r < x + w && s.y + s.r > y && s.y - s.r < y + h)
            .map((s) => s.o);
          const rect = [x / W, y / H, w / W, h / H];
          tileGate ||= G.target(w * P.ss, h * P.ss);
          G.gate(e2, 0, 0, rect, tileGate);
          drawAll(depthPass(e2, view), list, peel, passBG(M, 0, tileGate), 'peel');
          G.screen(e2, view, rect);
        },
      });
    }
    for (const b of bufs) b.destroy();
    G.trim();
    this.textures = [dmap, vol, omap];
    this.views = [
      dmap.createView({ dimension: '2d-array' }),
      vol.createView(),
      omap.createView({ dimension: '2d-array' }),
    ];
    this.uni.set([
      ...fit.rowU,
      ...fit.rowV,
      ...rowZ,
      ...rowS,
      ...fit.X,
      2 / fit.texel,
      ...fit.Y.map((v) => -v),
      0,
      W,
      H,
      1 / W,
      1 / H,
      fit.texel,
      fit.range,
      1 / fit.range,
      0,
      ...cuts,
    ]);
    this.stats = {
      W,
      H,
      texelMM: +(fit.texel * 1000).toFixed(2),
      range: +fit.range.toFixed(1),
      MB: Math.round((W * H * 2 + W * H * 4 * 1.33 + cw * ch * 6) / 1e6),
      cpuMs: Math.round(performance.now() - t0),
      gapsMs: G.ms,
    };
    buildLive(this);
    if (this.live.ready || this.liveBound) {
      this.liveBound = this.live.ready;
      [20, 21].forEach((k, i) => {
        const e = r.ext.find((x) => x.binding === k);
        e.resource = this.live.ready ? this.live.views[i] : e.idle;
      });
      this.stats.MB += this.live.MB;
      this.stats.liveMB = this.live.MB;
    }
    r._rebuildFrameBG();
  }
}
