import { writePair } from '../../../engine/columns.js';
import { scratchBuffer } from '../../../engine/scratch.js';
import * as __speedSurface from './speed-surface.js';
import { asmGround } from '../../../asm/ground.js';

import { CONFIG } from './config.js';
import { loadStream } from './format.js';
import { KNOBS, NOSEAM, SPLAT, BLUR, BLURZ, MARK, FINECOL, GATHER, LIGHT, COLS } from './shaders.js';
import { DRAW, UP } from './draw.js';
import { Sheets } from './sheets.js';
import { WET } from './wet.js';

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
  flood: 1,
  lip: 1,
  face: 0.75,
  faceChop: 1.4,
  dirX: 1,
  dirZ: 0,
  deckY: 0,
  seaY: 0,
  lumps: 1,
  froth: 1,
  gaps: 1,
  floodW: 0.95,
  glass: 1,
  boil: 1,
  lace: 1,
  patS: 1,
  swell: 1,
  rampK: 1,
  cover: 0,
  haze: 1,
  bare: 1,
  ebb: 0,
  clearRun: 1,
  wetK: 1.5,
  wetG: 1.7,
  runG: 1.5,
  runF: 0.7,
  runD: 0.85,
  wetShare: 0.25,
  crisp: 1,
  split: 1.3,
  pourG: 0.75,
  runoff: 1,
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

export class PierSurface {
  static id = 'pier.surface';
  static needs = ['pier.seam', 'ocean', 'stack'];
  order = 19;
  look = { ...LOOK };
  async init(ctx) {
    this.ctx = ctx;
    const dev = (this.dev = ctx.device);
    this.owned = [];
    const cfg = (this.cfg = { ...CONFIG, ...(ctx.options?.pierliquidSurface || {}) });
    globalThis.__pierliquidSurfaceOn = false;
    globalThis.__pierliquidSurfaceMute = null;
    const seam = (this.seam = ctx.services?.pierSeam?.present ? ctx.services.pierSeam : null);
    const idle = () => seam?.configure?.({ handoff: 'none' });
    if (!cfg.on || ctx.engine?.off?.has('pierliquidSurface') || ctx.engine?.off?.has('pierliquid')) return idle();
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
    let wm;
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
      ((L.wet = this.layout('urf')),
      __speedSurface.pipeline(dev, {
        label: 'lsWet',
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, L.wet, true),
        vertex: {
          module: (wm = __speedSurface.shader(ctx, PRE + '// #include sceneinputs\n' + WET(''), 'lsWet')),
          entryPoint: 'vs',
        },
        fragment: {
          module: wm,
          entryPoint: 'fs',
          targets: [{ format: ctx.HDR_FORMAT, blend: { color: over, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }],
        },
        primitive: { topology: 'triangle-strip' },
      })),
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
      this.pWet,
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
    this.coreIn = this.buf(this.coreN * 52);
    this.coreB = this.buf(this.coreN * 48);
    {
      const W4 = new Float32Array(this.coreN * 4),
        span = (h.frames - 1) / h.fps,
        cn0 = this.coreN;
      for (let i = 0; i < cn0; i++) {
        const on = S.wet && S.wet[i] < 255;
        W4[i * 4] = on ? (S.wet[i] / 254) * span : 1e4;
        W4[i * 4 + 1] = on ? (h.sea ?? 0) - 4 + S.wet[cn0 + i] * 0.2 : 0;
        W4[i * 4 + 2] = on ? S.wet[cn0 * 2 + i] / 255 : 0;
        W4[i * 4 + 3] = on ? S.wet[cn0 * 3 + i] / 255 : 0;
      }
      dev.queue.writeBuffer(this.coreB, cn0 * 32, W4);
      this.wet = S.wet ? W4 : null;
      const c = h.core,
        wb = [1e9, (h.sea ?? 0) - 1.5, 1e9, -1e9, -1e9, -1e9];
      this.wet0 = 1e9;
      for (let i = 0; i < cn0; i++) {
        if (!(W4[i * 4 + 2] > 0.01)) continue;
        const x = c.x0 + ((i % c.nx) + 0.5) * c.cell,
          z = c.z0 + (Math.floor(i / c.nx) + 0.5) * c.cell;
        this.wet0 = Math.min(this.wet0, W4[i * 4]);
        wb[0] = Math.min(wb[0], x - 3);
        wb[2] = Math.min(wb[2], z - 3);
        wb[3] = Math.max(wb[3], x + 3);
        wb[4] = Math.max(wb[4], W4[i * 4 + 1] + 4);
        wb[5] = Math.max(wb[5], z + 3);
      }
      this.wetBox = wb;
    }
    this.after = Float32Array.from({ length: h.frames }, (_, f) => {
      const sp = h.span || [h.film0, h.film0 + (h.frames - 1) / h.fps];
      const x = h.ebb
        ? (h.ebb[f] - 0.1) / 0.7
        : ((h.film0 + f / h.fps - sp[0]) / Math.max(sp[1] - sp[0], 0.1) - 0.45) / 0.2;
      const y = Math.min(1, Math.max(0, x));
      return y * y * (3 - 2 * y);
    });
    const gh = asmGround(ctx.services?.world?.height || ctx.services?.stack?.groundHeight),
      cm = h.core;
    const ext2 = new Float32Array(this.coreN * 2);
    for (let k = 0; k < cm.nz; k++)
      for (let i = 0; i < cm.nx; i++) {
        const q = k * cm.nx + i;
        let g =
          S.bed && S.bed[q] > -900
            ? S.bed[q]
            : gh
              ? gh(cm.x0 + (i + 0.5) * cm.cell, cm.z0 + (k + 0.5) * cm.cell)
              : -1000;
        this.coreF[q] = g > -15 ? g : -1000;
        if (S.deck) {
          ext2[q] = S.deck[q] / 255;
          ext2[this.coreN + q] = S.fresh[q] / 255;
        }
      }
    dev.queue.writeBuffer(this.coreIn, this.coreN * 40, this.coreF);
    dev.queue.writeBuffer(this.coreIn, this.coreN * 44, ext2);
    this.site = { dirX: h.dir?.[0] ?? 1, dirZ: h.dir?.[1] ?? 0, deckY: h.deck ?? -1000, seaY: h.sea ?? 0 };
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
      wet: this.group(L.wet, [this.u, this.coreB, host.web]),
      draw: dev.createBindGroup({ layout: L.draw, entries: de }),
    };
    this.loaded = -1;
    if (S.sheets && cfg.sheets !== false) {
      this.sheets = new Sheets(this, S.sheets, sw(1, 7));
      await this.sheets.init(cA, cB, cC, gb);
    }
    (ctx.services.pierliquid ||= {}).surface = {
      module: this,
      fine,
      coarse: cA,
      velocity: cB,
      state: (this.state = { active: false }),
      wetness: this.wet
        ? { x0: cm.x0, z0: cm.z0, cell: cm.cell, nx: cm.nx, nz: cm.nz, film0: h.film0, data: this.wet }
        : null,
    };
    this.ready = true;
    this.handoff = 'auto';
    seam?.configure?.({ handoff: 'auto' });
    if (h.deck != null && cfg.bareDeck !== false) seam?.configure?.({ underlay: false });
    globalThis.__pierliquidSurfaceMute = h.mute || null;
    globalThis.__pierliquidSurfaceOn = true;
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
    if (!this.ready || !this.sheets || !this.seam || this.cfg.sheetsAfter === false) return;
    const w = Object.prototype.hasOwnProperty.call(this, 'drawVolume') ? this.drawVolume : null;
    if (!w || w === this.outer || w.pierliquidOuter) return;
    const self = this;
    this.outer = this.drawVolume = function (enc, fr, engine) {
      self.defer = true;
      self.pending = null;
      try {
        return w.call(this, enc, fr, engine);
      } finally {
        self.defer = false;
        self.flush(enc, fr, engine || self.ctx.engine);
      }
    };
    this.outer.pierliquidOuter = true;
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
  drawVolume(enc, fr, engine) {
    if (!this.ready) return;
    this.state.active = false;
    const off = !this.look.on || !!engine.off?.has('pierliquidSurface') || !!engine.off?.has('pierliquid');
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
    // idle outside this shot, known by its id; the sea clock alone places the water, so a longer shot plays on.
    // Without an id, the film clock and the sea clock must agree with the stream's
    // (a host that gates parts itself may hand over filmT already on the cache clock)
    const sid = fr.shot?.id ?? engine.frameInfo?.shot?.id;
    if (typeof h.shot === 'string' && sid !== undefined) {
      if (sid !== h.shot) return;
    } else if (h.filmShift != null && Number.isFinite(__pierFilm(fr))) {
      const d = h.film0 + lt - __pierFilm(fr);
      if (Math.abs(d - h.filmShift) > 0.25 && Math.abs(d) > 0.25) return;
    }
    const ff = lt * h.fps,
      f = Math.min(h.frames - 2, Math.floor(ff)),
      a = ff - f;
    let b = this.boundsAt(f);
    if (!b) return;
    const sa = this.seam && this.look.seam ? +this.seam.active(fr) || 0 : 0;
    // with a seam installed the liquid shows only while the seam is live, unless the seam itself is switched off
    const seamOff = !!engine.off?.has('pierliquidSeam') || this.seam?.module?.enabled === false;
    if (this.seam && this.look.seam && sa <= 0 && !seamOff) return;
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
      this.loaded = f;
    }
    const cn = this.coreN;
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
      const p = [c & 1 ? ghi[0] : glo[0], c & 2 ? ghi[1] : glo[1], c & 4 ? ghi[2] : glo[2]];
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
    // strength of the runoff drawn after the surge
    const rs = engine.off?.has('pierliquidRunoff') ? 0 : Math.max(0, +(this.look.runoff ?? LOOK.runoff) || 0);
    const aft = this.after[f] + (this.after[f + 1] - this.after[f]) * a;
    this.runNow = rs === 1 || aft <= 0 ? 1 : 1 + (rs - 1) * aft;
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
    // nothing fades inside the shot
    const tfade = 1;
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
    KNOBS.forEach((k, i) => (uf[HEAD + i] = this.site[k] ?? this.look[k] ?? LOOK[k]));
    uf[HEAD + KNOBS.indexOf('runoff')] = this.runNow;
    // crown's wet rock already wets the headland; leave most of that to it
    const shared = !!(globalThis.crownWet || this.ctx.services?.crownWet) && !engine.off?.has('crownwet');
    uf[HEAD + KNOBS.indexOf('wetShare')] = shared ? Math.max(0, +(this.look.wetShare ?? LOOK.wetShare) || 0) : 1;
    if (h.ebb) uf[HEAD + KNOBS.indexOf('ebb')] = h.ebb[f] + ((h.ebb[f + 1] ?? h.ebb[f]) - h.ebb[f]) * a;
    // scale of the event, read from the cache by the packer
    uf[HEAD + KNOBS.indexOf('wave')] = this.look.wave || Math.min(1.15, Math.max(0.55, (h.wave || 22) / 22));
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
      const cp = enc.beginComputePass({ label: 'pierliquidSurface' });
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
    const sh = this.sheets && this.look.sheets > 0;
    const wr =
      this.wet &&
      !unseen &&
      lt > this.wet0 &&
      this.look.clearRun > 0 &&
      this.look.wetK > 0 &&
      this.look.sheets < 1.5 &&
      !sk.wet
        ? this.screenBox(this.wetBox, M, engine, [x0, y0, x1, y1])
        : null;
    if (wr) {
      const wp = enc.beginRenderPass({
        label: 'lsWet',
        colorAttachments: [{ view: engine.views.color, loadOp: 'load', storeOp: 'store' }],
      });
      wp.setScissorRect(...wr);
      wp.setPipeline(this.pWet);
      wp.setBindGroup(0, engine.globalBG);
      wp.setBindGroup(1, engine.sceneInputBG);
      wp.setBindGroup(2, this.g.wet);
      wp.setBindGroup(3, this.ctx.sharedSvc.bindGroup);
      wp.draw(4);
      wp.end();
      // water running over it shows the wet ground beneath
      enc.copyTextureToTexture(
        { texture: engine.targets.color, origin: [wr[0], wr[1]] },
        { texture: engine.targets.colorCopy, origin: [wr[0], wr[1]] },
        [wr[2], wr[3]],
      );
    }
    if (!(sh && this.look.sheets > 1.5) && !unseen) {
      if (low) {
        const lp = enc.beginRenderPass({
          label: 'pierliquidSurfaceLow',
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
        label: 'pierliquidSurface',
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
    // the atmosphere and later passes read the copies; inside the seam's crossfade the seam makes them itself
    const fm = this.defer && sa > 0 && !unseen ? this.seam.module : null;
    if (fm && fm.hooked === this && fm.fader && fm.curMode === 3 && fm.on > 0) return;
    enc.copyTextureToTexture({ texture: engine.targets.color }, { texture: engine.targets.colorCopy }, [
      engine.width,
      engine.height,
    ]);
    enc.copyTextureToTexture({ texture: engine.targets.depth }, { texture: engine.targets.depthCopy }, [
      engine.width,
      engine.height,
    ]);
  }
  screenBox(b, M, engine, clip) {
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1;
    for (let c = 0; c < 8; c++) {
      const x = b[c & 1 ? 3 : 0],
        y = b[c & 2 ? 4 : 1],
        z = b[c & 4 ? 5 : 2];
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < 0.5) {
        x0 = y0 = -1;
        x1 = y1 = 1;
        break;
      }
      const u = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w,
        v = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
    if (clip) {
      x0 = Math.max(x0, clip[0]);
      y0 = Math.max(y0, clip[1]);
      x1 = Math.min(x1, clip[2]);
      y1 = Math.min(y1, clip[3]);
    }
    const W = engine.width,
      H = engine.height,
      cl = (v, m) => Math.min(m, Math.max(0, v));
    const l = cl(Math.floor((x0 * 0.5 + 0.5) * W) - 2, W),
      t = cl(Math.floor((0.5 - y1 * 0.5) * H) - 2, H);
    const r = cl(Math.ceil((x1 * 0.5 + 0.5) * W) + 2, W),
      d = cl(Math.ceil((0.5 - y0 * 0.5) * H) + 2, H);
    return r > l && d > t ? [l, t, r - l, d - t] : null;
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
    this.sheets?.dispose();
    this.lowT?.forEach((t) => t.destroy());
    this.owned?.forEach((o) => o.destroy());
    this.ready = false;
  }
}
export default PierSurface;

import { gate as __pierGate } from '../pier.js';
import { pierAfter as __pierAfter, pierSurgeLoad as __pierSurgeLoad } from '../hooks.js';
export const __pierMod0 = __pierGate(
  PierSurface,
  { part: 'surface', off: 'pierliquidSurface', own: true, n: 0 },
  (m, ctx) => __pierAfter(m, ctx, 'surface'),
  __pierSurgeLoad,
);

import { pierFilm as __pierFilm } from '../pier.js';

import { install as __liqMore } from '../liq-more.js';
__liqMore(PierSurface, { part: 'surface' });
