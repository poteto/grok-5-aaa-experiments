import { writePair, colAt } from '../../../engine/columns.js';
import { scratchBuffer } from '../../../engine/scratch.js';
import * as __speedSurface from './speed-surface.js';
import { asmGround } from '../../../asm/ground.js';

import { CONFIG } from './config.js';
import { loadStream } from './format.js';
import { KNOBS, NOSEAM, SPLAT, BLUR, BLURZ, MARK, FINECOL, GATHER, LIGHT, COLS } from './shaders.js';
import { DRAW, UP } from './draw.js';
import { Sheets } from './sheets.js';
import { WetRock } from './wet.js';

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
  hostFoam: 0.5,
  apron: 0.55,
  aer: 1.25,
  aerPow: 1.0,
  foam: 1.5,
  bubbles: 14,
  clearAir: 0.03,
  bubGain: 0.3,
  churn: 0.8,
  absorb: 1,
  body: 1.4,
  deep: 0.8,
  tint: 0.7,
  refract: 0.5,
  murk: 1.5,
  thru: 2,
  thruD: 0.8,
  skyThru: 1.0,
  refl: 0.9,
  rough: 0.12,
  roughAir: 0.15,
  spec: 0.6,
  wet: 0.5,
  chop: 1.0,
  white: 1.65,
  key: 1,
  amb: 1,
  shadow: 1,
  ao: 0.8,
  relief: 0.8,
  form: 1,
  detailScale: 30,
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
  res: 0,
  scale: 1,
  settle: 1,
  wave: 0,
  mass: 1,
  spent: 1,
  lip: 1,
  face: 1,
  root: 1,
  gaps: 1,
  knee: 2.2,
  lean: 1,
  rootDark: 1,
  sea: 0,
  hw: 20,
  dirx: 1,
  dirz: 0,
  runWhite: 1.0,
  runSize: 2.0,
  runLift: 0.3,
  crest: 1,
  surge: 1,
  surgeWhite: 1,
  surgeForm: 1,
  runFlow: 1,
  runDark: 1,
  runLong: 1,
  solvedBed: 0,
  runSoft: 1.8,
  runClear: 1,
  runGloss: 1.8,
  runThread: 1.4,
  onRock: 0,
  runoff: 1,
  runOnRock: 1,
  runRipple: 1.3,
  runDepth: 1.6,
  rockWet: 1,
  rockDark: 0.25,
  rockSheen: 1.8,
  turfDamp: 0.1,
  wetDebug: 0,
  wetBeside: 0,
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

export class LiquidSurface {
  static id = 'liquid.surface';
  static needs = ['liquid.seam', 'ocean', 'stack'];
  order = 19;
  look = { ...LOOK };
  async init(ctx) {
    this.ctx = ctx;
    const dev = (this.dev = ctx.device);
    this.owned = [];
    const cfg = (this.cfg = { ...CONFIG, ...(ctx.options?.liquidSurface || {}) });
    globalThis.__liquidSurfaceOn = false;
    const seam = (this.seam = ctx.services?.seam?.present ? ctx.services.seam : null);
    const idle = () => seam?.configure?.({ handoff: 'none' });
    if (!cfg.on || ctx.engine?.off?.has('liquidSurface') || ctx.engine?.off?.has('liquid')) return idle();
    const load = loadStream(cfg.file).catch((e) => {
      console.warn(String(e));
      return null;
    });
    const sw = (g, b) => (seam ? seam.wgsl(g, b) + '\n' : NOSEAM);
    const L = (this.L = {
      cols: this.layout('urw', 3),
      splat: this.layout('urww_r', 4),
      blur: this.layout('urwr'),
      blur2: this.layout('ursrrwrs'),
      mark: this.layout('urw'),
      gather: this.layout('urrw'),
      light: this.layout('urrssrst'),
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
    const lowPipe = () => {
      const mod = __speedSurface.shader(
        ctx,
        PRE + '// #include sceneinputs\n' + DRAW(sw(2, 25), host.s8, true),
        'lsDrawLow',
      );
      return __speedSurface.pipeline(dev, {
        label: 'lsDrawLow',
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, L.draw, true),
        vertex: { module: mod, entryPoint: 'lqVs' },
        fragment: { module: mod, entryPoint: 'lqFs', targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
        primitive: { topology: 'triangle-strip' },
      });
    };
    const pipes = Promise.all([
      this.compute('lsSplat', SPLAT(sw(1, 4)), L.splat),
      this.compute('lsBlurX', BLUR(0), L.blur),
      this.compute('lsBlurY', BLUR(1), L.blur),
      this.compute('lsBlurZ', BLURZ, L.blur2),
      this.compute('lsMark', MARK, L.mark),
      this.compute('lsLight', LIGHT, L.light),
      buildDraw(),
      this.compute('lsCols', COLS(sw(1, 3)), L.cols),
      lowPipe(),
      drawPipe(UP, (L.up = this.layout('uff'))),
      this.compute('lsFineCol', FINECOL, L.mark),
      this.compute('lsGatherX', GATHER(0), L.gather),
      this.compute('lsGatherY', GATHER(1), L.gather),
    ]);
    pipes.catch(() => {});
    const S = await load;
    if (!S) return idle();
    [
      this.pSplat,
      this.pBX,
      this.pBY,
      this.pBZ,
      this.pMark,
      this.pLight,
      this.pDraw,
      this.pCols,
      this.pLow,
      this.pUp,
      this.pFC,
      this.pGX,
      this.pGY,
    ] = await pipes;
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
    const room = seam?.meta?.room || seam?.module?.meta?.room;
    this.room = [Math.min(14, Math.max(SEAM_DOWN, +room?.[0] || 0)), Math.min(6, Math.max(SEAM_UP, +room?.[1] || 0))];
    if (seam) ext[1] += this.room[0] + this.room[1];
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
    const cf = this.buf(nc * 16),
      mk = this.buf(nc * 4),
      g1 = this.buf(nc * 32),
      g2 = this.buf(nc * 32),
      fcol = this.buf(this.dim[0] * this.dim[2] * 16);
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
      cC = tex(this.cdim),
      cD = tex(this.cdim);
    const gb = this.buf(h.count);
    {
      const g4 = new Uint8Array(Math.ceil(h.count / 4) * 4);
      g4.set(S.grain);
      dev.queue.writeBuffer(gb, 0, g4);
    }
    this.coreN = h.core.nx * h.core.nz;
    this.coreF = new Float32Array(this.coreN);
    this.coreIn = this.buf(this.coreN * 100 + 32);
    this.stOff = Math.ceil((this.coreN * 11) / 4) * 16;
    this.coreB = this.buf(this.coreN * 64);
    this.bedOff = this.stOff + this.coreN * 32;
    this.sgOff = this.bedOff + this.coreN * 16;
    this.surge = S.surge || null;
    {
      const d = new Float32Array(this.coreN * 4);
      for (let i = 0; i < this.coreN; i++) {
        d[i * 4] = S.bed ? S.bed[i * 4 + 1] : -1;
        d[i * 4 + 1] = S.bed ? S.bed[i * 4 + 2] : -1;
        d[i * 4 + 2] = S.bed ? S.bed[i * 4 + 3] : 0;
      }
      dev.queue.writeBuffer(this.coreIn, this.bedOff, d);
    }
    this.cstate = S.state || null;
    if (!this.cstate) {
      const d = new Float32Array(this.coreN * 8);
      for (let i = 1; i < d.length; i += 4) d[i] = 1;
      this.dev.queue.writeBuffer(this.coreIn, this.stOff, d);
    }
    const live = asmGround(ctx.services?.world?.height || ctx.services?.stack?.groundHeight),
      gh = seam?.ground ? seam.ground(live) : live,
      cm = h.core;
    for (let k = 0; k < cm.nz; k++)
      for (let i = 0; i < cm.nx; i++) {
        let g = S.bed
          ? S.bed[(k * cm.nx + i) * 4]
          : gh
            ? gh(cm.x0 + (i + 0.5) * cm.cell, cm.z0 + (k + 0.5) * cm.cell)
            : -1000;
        this.coreF[k * cm.nx + i] = g > -15 ? g : -1000;
      }
    dev.queue.writeBuffer(this.coreIn, this.coreN * 40, this.coreF);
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
      bx: this.group(L.blur, [this.u, this.acc, t1, mk]),
      by: this.group(L.blur, [this.u, t1, t2, mk]),
      bz: this.group(L.blur2, [this.u, t2, fine, fcol, mk, cf, this.cacc, cD]),
      mark: this.group(L.mark, [this.u, this.cacc, mk]),
      fc: this.group(L.mark, [this.u, this.coreB, fcol]),
      gx: this.group(L.gather, [this.u, this.cacc, cf, g1]),
      gy: this.group(L.gather, [this.u, g1, cf, g2]),
      light: this.group(L.light, [this.u, cf, g2, cA, cB, this.coreB, cC, cD]),
      draw: dev.createBindGroup({ layout: L.draw, entries: de }),
    };
    this.loaded = -1;
    if (S.wet && cfg.crownWet !== false && cfg.wet !== false) {
      const wd = S.wet.data.packed ? S.wet.data.all() : S.wet.data;
      const c = h.core,
        n = c.nx * c.nz,
        data = new Float32Array(n),
        arrive = new Float32Array(n).fill(h.film0 + h.simOffset + 12),
        top = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        top[i] = S.wet.stat[i * 8 + 3] + 1.5;
        let got = false;
        for (let f = 0; f < h.frames; f++) {
          const o = (f * n + i) * 4,
            v = wd[o] * (0.5 + 0.5 * wd[o + 1]);
          if (v > data[i]) data[i] = v;
          if (!got && v > 0.3) {
            got = true;
            arrive[i] = h.film0 + h.simOffset + f / h.fps;
          }
        }
        if (!got) data[i] = 0;
      }
      this.crownGrid = {
        x0: c.x0,
        z0: c.z0,
        cell: c.cell,
        nx: c.nx,
        nz: c.nz,
        data,
        arrive,
        top,
        hold: 4,
        decay: 8,
        loop: false,
        gain: 1,
      };
      this.feedCrown(true, ctx.engine?.off);
    }
    if (S.wet && WetRock.available(ctx)) {
      try {
        const w = new WetRock(this, S.wet, S);
        await w.init();
        this.wetRock = w;
      } catch (e) {
        console.warn('liquid wet rock: ' + e.message);
      }
    }
    if (S.sheets && cfg.sheets !== false) {
      this.sheets = new Sheets(this, S.sheets, sw(1, 7));
      await this.sheets.init(cA, cB, cC, gb);
    }
    (ctx.services.liquid ||= {}).surface = {
      module: this,
      fine,
      coarse: cA,
      velocity: cB,
      state: (this.state = { active: false }),
      wetness: S.wet
        ? {
            ...h.core,
            at: (x, z) => {
              const c = h.core,
                i = Math.floor((x - c.x0) / c.cell),
                k = Math.floor((z - c.z0) / c.cell);
              if (i < 0 || k < 0 || i >= c.nx || k >= c.nz || !this.state.active) return [0, 0, 0, 0];
              const o = (Math.max(this.loaded, 0) * c.nx * c.nz + k * c.nx + i) * 4;
              return [0, 1, 2, 3].map((j) => colAt(S.wet.data, o + j));
            },
          }
        : null,
    };
    this.ready = true;
    this.handoff = 'auto';
    seam?.configure?.({ handoff: 'auto' });
    globalThis.__liquidSurfaceOn = true;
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
  prepare() {
    if (
      !this.ready ||
      !(this.sheets || this.wetRock) ||
      !this.seam ||
      (this.cfg.sheetsAfter === false && !this.wetRock)
    )
      return;
    const w = Object.prototype.hasOwnProperty.call(this, 'drawVolume') ? this.drawVolume : null;
    if (!w || w === this.outer || w.liquidOuter) return;
    const self = this;
    this.outer = this.drawVolume = function (enc, fr, engine) {
      self.defer = self.cfg.sheetsAfter !== false;
      self.pending = null;
      self.preWet(enc, fr, engine || self.ctx.engine);
      self.wetted = true;
      try {
        return w.call(this, enc, fr, engine);
      } finally {
        self.wetted = false;
        self.defer = false;
        self.flush(enc, fr, engine || self.ctx.engine);
      }
    };
    this.outer.liquidOuter = true;
  }
  flush(enc, fr, engine) {
    const q = this.pending;
    if (!q) return;
    this.pending = null;
    this.sheets.draw(enc, fr, engine, q[0], q[1]);
    enc.copyTextureToTexture({ texture: engine.targets.color }, { texture: engine.targets.colorCopy }, [
      engine.width,
      engine.height,
    ]);
    enc.copyTextureToTexture({ texture: engine.targets.depth }, { texture: engine.targets.depthCopy }, [
      engine.width,
      engine.height,
    ]);
  }
  clock(fr, engine) {
    if (!this.ready) return null;
    if (!this.look.on || engine.off?.has('liquidSurface') || engine.off?.has('liquid')) return null;
    const h = this.h,
      cfg = this.cfg,
      loop = cfg.loop;
    const t0 = h.film0 + h.simOffset,
      dur = (h.frames - 1) / h.fps;
    let lt = fr.t - t0 - dur / 2;
    lt -= loop * Math.round(lt / loop);
    lt += dur / 2;
    if (lt < 0 || lt > dur) return null;
    const ff = lt * h.fps,
      f = Math.min(h.frames - 2, Math.floor(ff)),
      a = ff - f;
    // the shot playing now, on the sea clock, so that moved cuts keep working
    const shot = fr.shot,
      sid = h.shot === undefined ? cfg.shotId : h.shot;
    let s0 = cfg.shot[0] - h.film0,
      s1 = cfg.shot[1] - h.film0;
    if (shot && shot.id !== undefined && Number.isFinite(shot.t0) && Number.isFinite(shot.t1)) {
      let start = Number.isFinite(shot.simOffset) ? shot.t0 + shot.simOffset : shot.staging?.simStart;
      if (Number.isFinite(fr.filmT)) start = shot.t0 + (fr.t - fr.filmT);
      if (sid && shot.id !== sid) {
        // a renamed shot still plays when it runs on this liquid's own sea clock
        const same =
          Number.isFinite(shot.simOffset) && Math.abs(shot.simOffset - h.simOffset) < 0.05 && !cfg.shotStrict;
        if (!same) return null;
      }
      if (Number.isFinite(start)) {
        s0 = start - t0;
        s0 -= loop * Math.round((s0 + (shot.t1 - shot.t0) / 2 - dur / 2) / loop);
        s1 = s0 + shot.t1 - shot.t0;
      }
    }
    const sa = this.seam && this.look.seam ? +this.seam.active(fr) || 0 : 0;
    // with a seam installed the liquid shows only while the seam is live, unless the seam itself is switched off
    const seamOff =
      !!(engine.off?.has('liquidSeam') || engine.off?.has('liquid')) || this.seam?.module?.enabled === false;
    if (this.seam && this.look.seam && sa <= 0 && !seamOff) return null;
    const ss = (x) => {
      x = Math.min(1, Math.max(0, x));
      return x * x * (3 - 2 * x);
    };
    // no fade where the clip runs past the cuts of the shot
    const fin = s0 >= -0.05 ? 1 : ss(lt / Math.max(cfg.fadeIn, 1e-3)),
      fout = s1 <= dur + 0.05 ? 1 : ss((dur - lt) / Math.max(cfg.fadeOut, 1e-3));
    return { lt, f, a, sa, tfade: sa > 0 ? sa : fin * fout };
  }
  knobs() {
    const uf = this.uf,
      h = this.h;
    KNOBS.forEach((k, i) => (uf[HEAD + i] = this.look[k] ?? LOOK[k]));
    const ki = (this.ki ||= Object.fromEntries(
      ['sea', 'hw', 'dirx', 'dirz', 'wave', 'solvedBed', 'onRock', 'runoff', 'settles'].map((k) => [
        k,
        HEAD + KNOBS.indexOf(k),
      ]),
    ));
    uf[ki.wave] = this.look.wave || Math.min(1.15, Math.max(0.55, (h.wave || 22) / 22));
    uf[ki.runoff] = this.runK ?? 1;
    uf[ki.settles] = h.core.settle ? 1 : 0;
    uf[ki.solvedBed] = this.surge ? 1 : 0;
    uf[ki.onRock] = this.wetRock && this.wetRock.ok !== false ? Math.min(1, Math.max(0, this.look.runOnRock)) : 0;
    uf[ki.sea] = h.sea || 0;
    uf[ki.hw] = h.wave || 20;
    uf[ki.dirx] = h.dir ? h.dir[0] : 1;
    uf[ki.dirz] = h.dir ? h.dir[1] : 0;
  }
  preWet(enc, fr, engine) {
    const off = engine.off;
    this.runK =
      this.cfg.runoff === false || off?.has('liquidRunoff')
        ? 0
        : Math.max(0, (this.look.runoff ?? 1) * (globalThis.keysLiquidGain ||= { mist: 1, runoff: 1 }).runoff);
    const wetOn =
      this.cfg.wet !== false &&
      !off?.has('liquidWet') &&
      !!this.look.on &&
      !off?.has('liquidSurface') &&
      !off?.has('liquid');
    const k = this.clock(fr, engine);
    this.feedCrown(wetOn && !!k, off);
    if (!this.wetRock || !k) return;
    this.knobs();
    this.uf[23] = k.lt;
    this.dev.queue.writeBuffer(this.u, 0, this.ub);
    this.wetRock.draw(
      enc,
      fr,
      engine,
      k.f,
      k.a,
      k.tfade,
      wetOn,
      this.crownOn ? Math.max(0, this.look.wetBeside ?? 0) : 1,
    );
  }
  feedCrown(on, off) {
    const g = this.crownGrid;
    if (!g) return;
    const svc = this.ctx.services?.crownWet || globalThis.crownWet;
    const live = !!svc && !off?.has('crownwet') && (this.ctx.services?.station?.look?.stWet ?? 1) > 0;
    const gain = on ? Math.max(0, this.look.rockWet) : 0;
    this.crownOn = live && gain > 0;
    if (gain === this.crownGain) return;
    this.crownGain = gain;
    try {
      const inp = (globalThis.crownWetInput ||= {});
      if (gain > 0) {
        g.gain = gain;
        inp.keys = g;
        svc?.set?.(g, 'keys');
      } else {
        delete inp.keys;
        svc?.remove?.('keys');
      }
    } catch (e) {
      console.warn('liquid wet grid: ' + e.message);
      this.crownGrid = null;
    }
  }
  drawVolume(enc, fr, engine) {
    if (!this.ready) return;
    this.state.active = false;
    const off =
      !this.look.on || !!(engine.off?.has('liquidSurface') || engine.off?.has('liquid')) || !!engine.off?.has('liquid');
    // the host sea must fill the domain again while this surface is switched off
    const want = off ? 'none' : 'auto';
    if (this.seam && want !== this.handoff) {
      this.seam.configure({ handoff: want });
      this.handoff = want;
    }
    if (!this.wetted) this.preWet(enc, fr, engine);
    if (off) return;
    const h = this.h,
      cfg = this.cfg;
    const ck = this.clock(fr, engine);
    if (!ck) return;
    const { lt, f, a, sa, tfade } = ck;
    let b = this.boundsAt(f);
    if (!b) return;
    if (sa > 0) {
      b = b.slice();
      b[1] -= this.room[0];
      b[4] += this.room[1];
    }
    const q = this.dev.queue,
      n4 = h.count * 4;
    if (this.loaded !== f) {
      for (let k = 0; k < 4; k++) {
        const g = Math.min(h.frames - 1, Math.max(0, f - 1 + k));
        q.writeBuffer(this.parts, k * n4 * 2, this.data, g * n4, n4);
      }
      writePair(q, this.coreIn, 0, this.core, f, this.coreN * 4);
      writePair(q, this.coreIn, this.coreN * 32, this.sunk, f, this.coreN);
      if (this.cstate) writePair(q, this.coreIn, this.stOff, this.cstate, f, this.coreN * 4);
      if (this.surge) writePair(q, this.coreIn, this.sgOff, this.surge, f, this.coreN);
      this.loaded = f;
    }
    const cn = this.coreN;
    // place the grid on a fixed lattice around the current extent
    const vox = this.vox,
      glo = [0, 1, 2].map((i) => Math.floor(((b[i] + b[i + 3]) / 2 - (this.dim[i] * vox) / 2) / vox) * vox);
    const ghi = glo.map((v, i) => v + this.dim[i] * vox);
    // screen rectangle around the water of this moment
    const M = fr.frame.views.viewProj;
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1,
      behind = false;
    const mg = vox * 4,
      rlo = glo.map((v, i) => Math.max(v, b[i] - mg)),
      rhi = ghi.map((v, i) => Math.min(v, b[i + 3] + mg));
    for (let c = 0; c < 8; c++) {
      const p = [c & 1 ? rhi[0] : rlo[0], c & 2 ? rhi[1] : rlo[1], c & 4 ? rhi[2] : rlo[2]];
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
    // free water may be in view when the body's grid is not
    const unseen = x1 <= x0 || y1 <= y0;
    if (unseen) {
      if (!(this.sheets && h.reach && this.sheets.any(f))) return;
      x0 = y0 = 0;
      x1 = y1 = 0.001;
    }
    const ss = (x) => {
      x = Math.min(1, Math.max(0, x));
      return x * x * (3 - 2 * x);
    };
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
    this.knobs();
    // shade the body a little below full resolution, lower still when it fills the frame
    let res = this.look.res;
    if (!(res > 0)) {
      const cover = ((x1 - x0) * (y1 - y0)) / 4,
        [r0, r1] = cfg.res || [1, 1];
      res = Math.round((r0 + (r1 - r0) * ss((cover - 0.4) / 0.5)) * 20) / 20;
    }
    const low = res < 0.95;
    if (low) this.lowTargets(Math.ceil(engine.width * res), Math.ceil(engine.height * res));
    uf[HEAD + KNOBS.indexOf('scale')] = low ? engine.height / this.lowH : 1;
    q.writeBuffer(this.u, 0, this.ub);
    Object.assign(this.state, { active: true, glo, ghi, vox, dim: this.dim, time: lt, fade: tfade });
    const sk = this.skip || {};
    if (!sk.build) {
      enc.clearBuffer(this.acc, 0, this.accN);
      enc.clearBuffer(this.cacc);
      const cp = enc.beginComputePass({ label: 'liquidSurface' });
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
      run(this.pFC, this.g.fc, Math.ceil(this.dim[0] / 8), Math.ceil(this.dim[2] / 8));
      run(this.pMark, this.g.mark, ...cd);
      run(this.pBX, this.g.bx, ...fd);
      run(this.pBY, this.g.by, ...fd);
      run(this.pBZ, this.g.bz, ...this.cdim);
      run(this.pGX, this.g.gx, ...cd);
      run(this.pGY, this.g.gy, ...cd);
      run(this.pLight, this.g.light, ...cd);
      cp.end();
    }
    if (sk.draw) return;
    const sh = this.sheets && this.look.sheets > 0 && !(this.runK <= 0 && h.core.bed);
    if (!(sh && this.look.sheets > 1.5) && !unseen) {
      if (low) {
        const lp = enc.beginRenderPass({
          label: 'liquidSurfaceLow',
          colorAttachments: this.lowV.map((view) => ({
            view,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          })),
        });
        lp.setPipeline(this.pLow);
        lp.setBindGroup(0, engine.globalBG);
        lp.setBindGroup(1, engine.sceneInputBG);
        lp.setBindGroup(2, this.g.draw);
        lp.setBindGroup(3, this.ctx.sharedSvc.bindGroup);
        lp.draw(4);
        lp.end();
      }
      const rp = enc.beginRenderPass({
        label: 'liquidSurface',
        colorAttachments: [engine.views.color, engine.views.velocity].map((view) => ({
          view,
          loadOp: 'load',
          storeOp: 'store',
        })),
        depthStencilAttachment: { view: engine.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      rp.setPipeline(low ? this.pUp : this.pDraw);
      rp.setBindGroup(0, engine.globalBG);
      rp.setBindGroup(1, engine.sceneInputBG);
      rp.setBindGroup(2, low ? this.gUp : this.g.draw);
      rp.setBindGroup(3, this.ctx.sharedSvc.bindGroup);
      rp.draw(4);
      rp.end();
    }
    if (sh && this.defer && this.look.sheets < 1.5) {
      if (this.sheets.any(f)) this.pending = [f, a];
    } else if (sh) {
      if (this.look.sheets < 1.5 && this.sheets.any(f)) {
        enc.copyTextureToTexture({ texture: engine.targets.color }, { texture: engine.targets.colorCopy }, [
          engine.width,
          engine.height,
        ]);
        enc.copyTextureToTexture({ texture: engine.targets.depth }, { texture: engine.targets.depthCopy }, [
          engine.width,
          engine.height,
        ]);
      }
      this.sheets.draw(enc, fr, engine, f, a);
    }
    // the atmosphere and later passes read the copies
    enc.copyTextureToTexture({ texture: engine.targets.color }, { texture: engine.targets.colorCopy }, [
      engine.width,
      engine.height,
    ]);
    enc.copyTextureToTexture({ texture: engine.targets.depth }, { texture: engine.targets.depthCopy }, [
      engine.width,
      engine.height,
    ]);
  }
  lowTargets(w, h) {
    if (this.lowW === w && this.lowH === h) return;
    this.lowT?.forEach((t) => t.destroy());
    this.lowW = w;
    this.lowH = h;
    this.lowT = [0, 1].map(() =>
      this.dev.createTexture({
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    this.lowV = this.lowT.map((t) => t.createView());
    this.gUp = this.group(this.L.up, [this.u, ...this.lowV]);
  }
  dispose() {
    if (this.crownGrid) this.feedCrown(false);
    this.sheets?.dispose();
    this.lowT?.forEach((t) => t.destroy());
    this.owned?.forEach((o) => o.destroy());
    this.ready = false;
  }
}
export default LiquidSurface;

import { install as __liqMore } from '../liq-more.js';
__liqMore(LiquidSurface, { part: 'surface' });
