import { colPair } from '../../../engine/columns.js';
import { scratchBuffer } from '../../../engine/scratch.js';
import * as __speedSurface from './speed-surface.js';
import { asmGround } from '../../../asm/ground.js';

import { CONFIG } from './config.js';
import { loadStream } from './format.js';
import { KNOBS, NOSEAM, SPLAT, BLUR, COARSE, LIGHT, COLS } from './shaders.js';
import { DRAW } from './draw.js';
import { Sheets } from './sheets.js';

export const LOOK = {
  on: 1,
  iso: 0.3,
  smooth: 1.15,
  nsmooth: 1.0,
  soft: 0.6,
  edge: 6,
  fade: 0.4,
  sink: 0,
  opacity: 1,
  seam: 1,
  hostFoam: 1,
  apron: 0.9,
  aer: 1,
  aerPow: 1.0,
  foam: 1.1,
  bubbles: 14,
  clearAir: 0.05,
  bubGain: 0.4,
  churn: 1,
  absorb: 1,
  body: 1.3,
  deep: 0.7,
  tint: 0.5,
  refract: 0.5,
  murk: 1.5,
  thru: 2,
  thruD: 0.8,
  skyThru: 1.0,
  refl: 1.15,
  rough: 0.12,
  roughAir: 0.15,
  spec: 0.6,
  wet: 0.5,
  chop: 1,
  white: 1.7,
  key: 1,
  amb: 1,
  shadow: 1,
  ao: 0.8,
  relief: 1,
  form: 1,
  detailScale: 24,
  carry: 1,
  period: 0.8,
  frag: 0.9,
  ragged: 0.8,
  lift: 0.5,
  fthru: 1,
  open: 1,
  clear: 0.8,
  bias: 0,
  sheets: 1,
  motion: 1,
  debug: 0,
  x1: 1,
  x2: 3.4,
  x3: 1,
  x4: 1,
};

const PRE = '// #include common\n';
const KINDS = {
  u: { buffer: {} },
  r: { buffer: { type: 'read-only-storage' } },
  w: { buffer: { type: 'storage' } },
  t: { texture: { viewDimension: '3d' } },
  a: { texture: { viewDimension: '2d-array' } },
  f: { texture: {} },
  m: { sampler: {} },
  s: { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
};
const HEAD = 40,
  CF = 4,
  SEAM_DOWN = 5,
  SEAM_UP = 2;

export class ReachSurface {
  static id = 'reach.surface';
  static needs = ['reach.seam', 'ocean', 'stack'];
  order = 19;
  look = { ...LOOK };
  async init(ctx) {
    this.ctx = ctx;
    const dev = (this.dev = ctx.device);
    this.owned = [];
    const cfg = (this.cfg = { ...CONFIG, ...(ctx.options?.reachliquidSurface || {}) });
    globalThis.__reachliquidSurfaceOn = false;
    const seam = (this.seam = ctx.services?.reachSeam?.present ? ctx.services.reachSeam : null);
    const idle = () => seam?.configure?.({ handoff: 'none' });
    if (!cfg.on || ctx.engine?.off?.has('reachliquidSurface') || ctx.engine?.off?.has('reachliquid')) return idle();
    const load = loadStream(cfg.file).catch((e) => {
      console.warn(String(e));
      return null;
    });
    const sw = (g, b) => (seam ? seam.wgsl(g, b) + '\n' : NOSEAM);
    const L = (this.L = {
      cols: this.layout('urw', 3),
      splat: this.layout('urww_r', 4),
      blur: this.layout('urw'),
      blur2: this.layout('ursr'),
      coarse: this.layout('utw'),
      light: this.layout('urrssrs'),
    });
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const drawPipe = (code, layout) => {
      const mod = __speedSurface.shader(ctx, PRE + '// #include sceneinputs\n' + code, 'lsDraw');
      return __speedSurface.pipeline(dev, {
        label: 'lsDraw',
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, layout, true),
        vertex: { module: mod, entryPoint: 'lqVs' },
        fragment: {
          module: mod,
          entryPoint: 'lqFs',
          targets: [
            { format: ctx.HDR_FORMAT, blend: { color: over, alpha: { srcFactor: 'zero', dstFactor: 'one' } } },
            { format: ctx.VELOCITY_FORMAT },
          ],
        },
        depthStencil: { format: ctx.DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'always' },
        primitive: { topology: 'triangle-strip' },
      });
    };
    const host = await this.hostSea();
    const buildDraw = () => {
      L.draw = this.drawLayout({ 6: 'a', 8: 'f' });
      this.drawRes = { 6: host.slope, 8: host.web };
      return drawPipe(DRAW(sw(2, 25), host.s8), L.draw);
    };
    const pipes = Promise.all([
      this.compute('lsSplat', SPLAT(sw(1, 4)), L.splat),
      this.compute('lsBlurX', BLUR(0), L.blur),
      this.compute('lsBlurY', BLUR(1), L.blur),
      this.compute('lsBlurZ', BLUR(2), L.blur2),
      this.compute('lsCoarse', COARSE, L.coarse),
      this.compute('lsLight', LIGHT, L.light),
      buildDraw(),
      this.compute('lsCols', COLS(sw(1, 3)), L.cols),
    ]);
    pipes.catch(() => {});
    const S = await load;
    if (!S) return idle();
    [this.pSplat, this.pBX, this.pBY, this.pBZ, this.pCoarse, this.pLight, this.pDraw, this.pCols] = await pipes;
    const h = (this.h = S.head);
    this.data = S.data;
    this.core = S.core;
    this.sunk = S.sunk;
    this.land = S.land;
    const ext = [1, 1, 1];
    for (let f = 0; f < h.frames; f++) {
      const b = this.boundsAt(f);
      if (b) for (let a = 0; a < 3; a++) ext[a] = Math.max(ext[a], b[a + 3] - b[a]);
    }
    let vox = h.spacing * cfg.voxel;
    if (seam) ext[1] += SEAM_DOWN + SEAM_UP;
    const vol = (v) => ext.reduce((s, e) => s * (e / v + 8), 1);
    while (vol(vox) > cfg.voxels) vox *= 1.04;
    this.vox = vox;
    this.cdim = ext.map((e) => Math.ceil((e / vox + 8) / CF));
    this.dim = this.cdim.map((c) => c * CF);
    const nv = this.dim[0] * this.dim[1] * this.dim[2],
      nc = this.cdim[0] * this.cdim[1] * this.cdim[2];
    const B = GPUBufferUsage,
      T = GPUTextureUsage;
    this.ub = new ArrayBuffer((HEAD + KNOBS.length) * 4);
    this.uf = new Float32Array(this.ub);
    this.uu = new Uint32Array(this.ub);
    this.u = this.buf(this.ub.byteLength, B.UNIFORM);
    this.parts = this.buf(h.count * 8 * 4);
    const scratch = (k, n) => {
      const [b, destroy] = scratchBuffer(dev, 'grid' + k, nv * n, B.STORAGE | B.COPY_DST | B.COPY_SRC, 1.6e6 * n);
      this.own({ destroy });
      return b;
    };
    this.acc = scratch(0, 8);
    this.accN = Math.ceil((nv * 8) / 16) * 16;
    const t1 = scratch(1, 4),
      t2 = this.acc;
    this.cacc = this.buf(nc * 24);
    const cf = this.buf(nc * 16);
    const tex = (d) =>
      this.own(
        dev.createTexture({
          size: d,
          dimension: '3d',
          format: 'rgba16float',
          usage: T.STORAGE_BINDING | T.TEXTURE_BINDING,
        }),
      ).createView();
    const fine = tex(this.dim),
      cA = tex(this.cdim),
      cB = tex(this.cdim),
      cC = tex(this.cdim);
    const gb = this.buf(h.count);
    {
      const g4 = new Uint8Array(Math.ceil(h.count / 4) * 4);
      g4.set(S.grain);
      dev.queue.writeBuffer(gb, 0, g4);
    }
    this.coreN = h.core.nx * h.core.nz;
    this.coreF = new Float32Array(this.coreN * 8);
    this.coreIn = this.buf(this.coreN * 32);
    this.coreB = this.buf(this.coreN * 32);
    const gh = asmGround(ctx.services?.world?.height || ctx.services?.stack?.groundHeight),
      cm = h.core;
    for (let k = 0; k < cm.nz; k++)
      for (let i = 0; i < cm.nx; i++) {
        let g = gh ? gh(cm.x0 + (i + 0.5) * cm.cell, cm.z0 + (k + 0.5) * cm.cell) : -1000;
        this.coreF[(k * cm.nx + i) * 8 + 4] = g > -15 ? g : -1000;
      }
    this.seaKeep = [
      [
        (h.dom[0][0] + h.dom[1][0]) / 2,
        (h.dom[0][2] + h.dom[1][2]) / 2,
        Math.hypot(h.dom[1][0] - h.dom[0][0], h.dom[1][2] - h.dom[0][2]) / 2,
      ],
    ];
    const ent = (r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r });
    const de = [
      ...Object.entries(this.drawRes).map(([b, r]) => ent(r, +b)),
      ...[this.u, fine, cA, cB, this.coreB].map((r, i) => ent(r, 20 + i)),
      ent(cC, 26),
    ];
    if (seam) de.push(seam.bindEntry(25));
    this.g = {
      cols: this.group(L.cols, [this.u, this.coreIn, this.coreB], 3),
      splat: this.group(L.splat, [this.u, this.parts, this.acc, this.cacc, null, gb], 4),
      bx: this.group(L.blur, [this.u, this.acc, t1]),
      by: this.group(L.blur, [this.u, t1, t2]),
      bz: this.group(L.blur2, [this.u, t2, fine, this.coreB]),
      coarse: this.group(L.coarse, [this.u, fine, cf]),
      light: this.group(L.light, [this.u, cf, this.cacc, cA, cB, this.coreB, cC]),
      draw: dev.createBindGroup({ layout: L.draw, entries: de }),
    };
    this.loaded = -1;
    if (S.sheets && cfg.sheets !== false) {
      this.sheets = new Sheets(this, S.sheets, sw(1, 7));
      await this.sheets.init(cA, cB, cC, gb);
    }
    (ctx.services.reachliquid ||= {}).surface = {
      module: this,
      fine,
      coarse: cA,
      velocity: cB,
      state: (this.state = { active: false }),
    };
    this.ready = true;
    this.handoff = 'auto';
    seam?.configure?.({ handoff: 'auto' });
    globalThis.__reachliquidSurfaceOn = true;
  }
  boundsAt(f) {
    let o = null;
    for (let k = f - 1; k <= f + 2; k++) {
      const b = this.h.bounds[Math.min(this.h.frames - 1, Math.max(0, k))];
      if (!b) continue;
      o = o ? o.map((v, i) => (i < 3 ? Math.min(v, b[i]) : Math.max(v, b[i]))) : b.slice();
    }
    return o;
  }
  async hostSea() {
    const ctx = this.ctx,
      sea = ctx.module?.('ocean'),
      own = sea?.owned || [];
    const find = (l) => own.find((o) => o instanceof GPUTexture && o.label === l);
    let s = find('chopS'),
      w = find('web');
    const U = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    const s8 = s?.format === 'rgba8unorm';
    if (!s) s = this.own(this.dev.createTexture({ size: [1, 1, 4], format: 'rgba16float', usage: U }));
    if (!w) {
      w = this.own(this.dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: U }));
      this.dev.queue.writeTexture({ texture: w }, new Uint8Array([128, 128, 128, 128]), { bytesPerRow: 4 }, [1, 1]);
    }
    return { s8, slope: s.createView({ dimension: '2d-array' }), web: w.createView() };
  }
  drawLayout(kinds) {
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const entries = [...Object.entries(kinds), ...[...'utttr'].map((q, i) => [20 + i, q]), [26, 't']].map(([b, q]) => ({
      binding: +b,
      visibility: V,
      ...KINDS[q],
    }));
    if (this.seam) entries.push(this.seam.layoutEntry(25));
    return this.dev.createBindGroupLayout({ entries });
  }
  own(x) {
    this.owned.push(x);
    return x;
  }
  layout(k, sb) {
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    const entries = [...k]
      .map((q, binding) => ({ binding, visibility: q === 'w' || q === 's' ? GPUShaderStage.COMPUTE : V, ...KINDS[q] }))
      .filter((e, i) => k[i] !== '_');
    if (sb !== undefined && this.seam) entries.push(this.seam.layoutEntry(sb));
    return this.dev.createBindGroupLayout({ entries });
  }
  group(layout, list, sb) {
    const entries = list
      .map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r }))
      .filter((e) => e.resource);
    if (sb !== undefined && this.seam) entries.push(this.seam.bindEntry(sb));
    return this.dev.createBindGroup({ layout, entries });
  }
  buf(size, usage = GPUBufferUsage.STORAGE) {
    return this.own(
      this.dev.createBuffer({
        size: Math.max(16, Math.ceil(size / 16) * 16),
        usage: usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      }),
    );
  }
  compute(label, code, g1) {
    return this.dev.createComputePipelineAsync({
      label,
      layout: this.ctx.pipelineLayout(g1),
      compute: { module: __speedSurface.shader(this.ctx, PRE + code, label), entryPoint: 'main' },
    });
  }
  drawVolume(enc, fr, engine) {
    if (!this.ready) return;
    this.state.active = false;
    const off = !this.look.on || !!engine.off?.has('reachliquidSurface') || !!engine.off?.has('reachliquid');
    // the host sea must fill the domain again while this surface is switched off
    const want = off ? 'none' : 'auto';
    if (this.seam && want !== this.handoff) {
      this.seam.configure({ handoff: want });
      this.handoff = want;
    }
    if (off) return;
    const h = this.h,
      cfg = this.cfg,
      loop = cfg.loop;
    const t0 = h.film0 + h.simOffset,
      dur = (h.frames - 1) / h.fps;
    let lt = fr.t - t0 - dur / 2;
    lt -= loop * Math.round(lt / loop);
    lt += dur / 2;
    if (lt < 0 || lt > dur) return;
    const ff = lt * h.fps,
      f = Math.min(h.frames - 2, Math.floor(ff)),
      a = ff - f;
    let b = this.boundsAt(f);
    if (!b) return;
    const sa = this.seam && this.look.seam ? +this.seam.active(fr) || 0 : 0;
    // with a seam installed the liquid shows only while the seam is live, unless the seam itself is switched off
    const seamOff = !!engine.off?.has('reachliquidSeam') || this.seam?.module?.enabled === false;
    if (this.seam && this.look.seam && sa <= 0 && !seamOff) return;
    if (sa > 0) {
      b = b.slice();
      b[1] -= SEAM_DOWN;
      b[4] += SEAM_UP;
    }
    const q = this.dev.queue,
      n4 = h.count * 4;
    if (this.loaded === f - 1 && f > 0 && f + 2 < h.frames) {
      this.stage ||= this.buf(n4 * 6);
      const nb_ = n4 * 2;
      enc.copyBufferToBuffer(this.parts, nb_, this.stage, 0, nb_ * 3);
      enc.copyBufferToBuffer(this.stage, 0, this.parts, 0, nb_ * 3);
      q.writeBuffer(this.parts, nb_ * 3, this.data, (f + 2) * n4, n4);
      this.loaded = f;
    }
    if (this.loaded !== f) {
      for (let k = 0; k < 4; k++) {
        const g = Math.min(h.frames - 1, Math.max(0, f - 1 + k));
        q.writeBuffer(this.parts, k * n4 * 2, this.data, g * n4, n4);
      }
      this.loaded = f;
    }
    const cn = this.coreN,
      [K, k0] = colPair(this.core, f, cn * 4),
      [Sk, c0] = colPair(this.sunk, f, cn),
      O = this.coreF;
    for (let i = 0; i < cn; i++) {
      const j = k0 + i * 4,
        j2 = j + cn * 4,
        x = K[j],
        y = K[j2];
      const w = x < -900 || y < -900 || Math.abs(x - y) > 6 ? (a < 0.5 ? 0 : 1) : a;
      for (let c = 0; c < 4; c++) O[i * 8 + c] = K[j + c] + (K[j2 + c] - K[j + c]) * w;
      O[i * 8 + 5] = Sk[c0 + i] + (Sk[c0 + cn + i] - Sk[c0 + i]) * w;
    }
    q.writeBuffer(this.coreIn, 0, this.coreF);
    // place the grid on a fixed lattice around the current extent
    const vox = this.vox,
      glo = [0, 1, 2].map((i) => Math.floor(((b[i] + b[i + 3]) / 2 - (this.dim[i] * vox) / 2) / vox) * vox);
    const ghi = glo.map((v, i) => v + this.dim[i] * vox);
    // screen rectangle
    const M = fr.frame.views.viewProj;
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1,
      behind = false;
    for (let c = 0; c < 8; c++) {
      const p = [0, 1, 2].map((i) =>
        c & (1 << i) ? Math.min(ghi[i], b[i + 3] + 4 * vox) : Math.max(glo[i], b[i] - 4 * vox),
      );
      const w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
      if (w < 0.5) {
        behind = true;
        break;
      }
      const x = (M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]) / w,
        y = (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]) / w;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (behind) {
      x0 = y0 = -1;
      x1 = y1 = 1;
    }
    x0 = Math.max(-1, x0);
    y0 = Math.max(-1, y0);
    x1 = Math.min(1, x1);
    y1 = Math.min(1, y1);
    if (x1 <= x0 || y1 <= y0) return;
    const ss = (x) => {
      x = Math.min(1, Math.max(0, x));
      return x * x * (3 - 2 * x);
    };
    // no fade where the clip runs past the cuts of the shot
    const fin = h.film0 <= cfg.shot[0] + 0.05 ? 1 : ss(lt / Math.max(cfg.fadeIn, 1e-3)),
      fout = h.film0 + dur >= cfg.shot[1] - 0.05 ? 1 : ss((dur - lt) / Math.max(cfg.fadeOut, 1e-3));
    const tfade = sa > 0 ? sa : fin * fout;
    const uf = this.uf,
      uu = this.uu;
    // lower the field so that the isosurface lies on the true surface
    const iso = Math.min(0.9, Math.max(0.1, this.look.iso)),
      bias = ((vox * Math.sqrt(this.look.smooth ** 2 + 0.25) * Math.log((1 - iso) / iso)) / 1.7) * this.look.bias;
    uf.set([...glo, vox], 0);
    uu.set([...this.dim, h.count], 4);
    uu.set([...this.cdim, CF], 8);
    uf.set(
      [
        ...h.lo,
        h.qs,
        a,
        1 / h.fps,
        (h.spacing / vox) ** 3,
        tfade,
        ...h.dom[0],
        lt,
        ...h.dom[1],
        h.spacing,
        x0,
        y0,
        x1,
        y1,
        h.core.x0,
        h.core.z0,
        h.core.cell,
        bias,
      ],
      12,
    );
    uu.set([h.core.nx, h.core.nz, sa > 0 ? 1 : 0, h.core.surf ? 1 : 0], 36);
    KNOBS.forEach((k, i) => (uf[HEAD + i] = this.look[k] ?? LOOK[k]));
    if (engine.off?.has('reachClear')) uf[HEAD + KNOBS.indexOf('x1')] = 0;
    q.writeBuffer(this.u, 0, this.ub);
    Object.assign(this.state, { active: true, glo, ghi, vox, dim: this.dim, time: lt, fade: tfade });
    const sk = this.skip || {};
    const EW = engine.width,
      EH = engine.height,
      rx_ = Math.min(EW - 1, Math.max(0, Math.floor((x0 * 0.5 + 0.5) * EW) - 32)),
      ry_ = Math.min(EH - 1, Math.max(0, Math.floor((0.5 - y1) * EH) - 32));
    const ro_ = [rx_, ry_],
      re_ = [
        Math.max(1, Math.min(EW, Math.ceil((x1 * 0.5 + 0.5) * EW) + 32) - rx_),
        Math.max(1, Math.min(EH, Math.ceil((0.5 - y0) * EH) + 32) - ry_),
      ];
    if (!sk.build) {
      enc.clearBuffer(this.acc, 0, this.accN);
      enc.clearBuffer(this.cacc);
      const cp = enc.beginComputePass({ label: 'reachliquidSurface' });
      cp.setBindGroup(0, engine.globalBG);
      const run = (p, g, x, y = 1, z = 1) => {
        cp.setPipeline(p);
        cp.setBindGroup(1, g);
        cp.dispatchWorkgroups(x, y, z);
      };
      run(this.pCols, this.g.cols, Math.ceil(cn / 64));
      const ng = Math.ceil(h.count / 64);
      run(this.pSplat, this.g.splat, Math.min(ng, 65535), Math.ceil(ng / 65535));
      const fd = this.dim.map((d, i) => Math.ceil(d / [8, 8, 4][i])),
        cd = this.cdim.map((d) => Math.ceil(d / 4));
      run(this.pBX, this.g.bx, ...fd);
      run(this.pBY, this.g.by, ...fd);
      run(this.pBZ, this.g.bz, ...fd);
      run(this.pCoarse, this.g.coarse, ...cd);
      run(this.pLight, this.g.light, ...cd);
      cp.end();
    }
    if (sk.draw) return;
    const sh = this.sheets && this.look.sheets > 0;
    if (!(sh && this.look.sheets > 1.5)) {
      const rp = enc.beginRenderPass({
        label: 'reachliquidSurface',
        colorAttachments: [engine.views.color, engine.views.velocity].map((view) => ({
          view,
          loadOp: 'load',
          storeOp: 'store',
        })),
        depthStencilAttachment: { view: engine.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      rp.setPipeline(this.pDraw);
      rp.setBindGroup(0, engine.globalBG);
      rp.setBindGroup(1, engine.sceneInputBG);
      rp.setBindGroup(2, this.g.draw);
      rp.setBindGroup(3, this.ctx.sharedSvc.bindGroup);
      rp.draw(4);
      rp.end();
    }
    if (sh) {
      if (this.look.sheets < 1.5 && this.sheets.any(f)) {
        enc.copyTextureToTexture(
          { texture: engine.targets.color, origin: ro_ },
          { texture: engine.targets.colorCopy, origin: ro_ },
          re_,
        );
        enc.copyTextureToTexture({ texture: engine.targets.depth }, { texture: engine.targets.depthCopy }, [
          engine.width,
          engine.height,
        ]);
      }
      this.sheets.draw(enc, fr, engine, f, a);
    }
    // the atmosphere and later passes read the copies; inside the crossfade the seam refreshes them
    if (this.__inFade) return;
    enc.copyTextureToTexture({ texture: engine.targets.color }, { texture: engine.targets.colorCopy }, [
      engine.width,
      engine.height,
    ]);
    enc.copyTextureToTexture({ texture: engine.targets.depth }, { texture: engine.targets.depthCopy }, [
      engine.width,
      engine.height,
    ]);
  }
  dispose() {
    this.sheets?.dispose();
    this.owned?.forEach((o) => o.destroy());
    this.ready = false;
  }
}
export default ReachSurface;

import { gate as __gate } from '../crag.js';
import { TUNE as __T } from '../tune.js';

__gate(ReachSurface, 'reachliquidSurface', async (m, ctx) => {
  const T = __T.surface || {};
  for (const [k, v] of Object.entries(T.cfg || {})) {
    const o = m.cfg || m.look;
    if (o && k in o) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...o[k], ...v } : v;
  }
  for (const [k, v] of Object.entries(T.look || {})) if (m.look && k in m.look) m.look[k] = v;
  for (const [k, v] of Object.entries(T.sheets || {})) if (m.sheets?.look && k in m.sheets.look) m.sheets.look[k] = v;
});

/*stormRunoff*/ import { stormRunoffHook as __stormRunoffHook } from './stormrunoff/runoff.js';
__stormRunoffHook(ReachSurface); /*/stormRunoff*/

import { install as __liqMore } from '../liq-more.js';
__liqMore(ReachSurface, { part: 'surface' });
