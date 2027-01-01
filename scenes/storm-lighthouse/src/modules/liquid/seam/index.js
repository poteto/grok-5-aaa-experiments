import { unpackAB } from '../../../engine/zstd.js';
import { asmGround } from '../../../asm/ground.js';

import { HEAD, STRIDE, XN, XMAX, XLEN, seamWGSL, layoutEntry } from './api.js';
import { PASS1, PASSC1, PASSC2, PASSC3, PASSC4, PASS2, PASS3, PASS4, COARSE } from './passes.js';
import { tap, seamSurface } from './hook.js';
import { makeSplit, farPass } from './split.js';
import { makeFade } from './fade.js';
import { decodePlane, planeBytes } from './codec.js';
import { findStrike, muteSpray, muteSurge, muteSurf } from './mute.js';
import { clearSeaFx, foreignLiquid } from './join.js';
import { makeGround } from './ground.js';

export const CFG = {};

const OFF = 'liquidSeam';
const MODES = { none: 0, overlap: 1, dither: 2, fade: 3 };
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

async function load(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('seam data missing');
  let raw = await res.arrayBuffer();
  const b = new Uint8Array(raw, 0, 2);
  raw = await unpackAB(raw);
  const n = new DataView(raw).getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, n)));
  if (meta.v !== 2) throw new Error('seam data is from another version; repack it');
  const G = meta.grid,
    N = G.nx * G.nz,
    bytes = new Uint8Array(raw);
  const stat = new Float32Array(N * 2);
  for (let o = 0; o < N; o++) {
    stat[o * 2] = bytes[8 + n + o] / 255;
    stat[o * 2 + 1] = (bytes[8 + n + N + o] - (meta.shore0 || 0)) / 2;
  }
  let off = 8 + n + N * 2;
  const CH = { h: 0, vx: 1, vz: 2, foam: 3, dx: 4, dz: 5, churn: 6, fresh: 7, fall: 8 },
    BIAS = { vx: -32, vz: -32, dx: -12.8, dz: -12.8 };
  const planes = meta.planes.map((P) => {
    const c = CH[P.name] ?? -1;
    const data = decodePlane(P, bytes, off, meta.frames);
    off += planeBytes(P, meta.frames);
    const map = (len, i0, w) => {
      const a = new Int32Array(len),
        f = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const x = Math.min(w - 1.001, Math.max(0, (i - i0) / P.s));
        a[i] = Math.floor(x);
        f[i] = x - a[i];
      }
      return [a, f];
    };
    const [ax, fx] = map(G.nx, P.i0, P.w),
      [az, fz] = map(G.nz, P.k0, P.h);
    const bias = BIAS[P.name] || 0;
    const a0 = Math.min(G.nx - 1, Math.max(0, P.i0)),
      a1 = Math.min(G.nx - 1, P.i0 + (P.w - 1) * P.s),
      b0 = Math.min(G.nz - 1, Math.max(0, P.k0)),
      b1 = Math.min(G.nz - 1, P.k0 + (P.h - 1) * P.s);
    return { ...P, c, data, ax, fx, az, fz, bias, a0, a1, b0, b1, n: P.w * P.h, tmp: new Float32Array(P.w * P.h) };
  });
  let ground = null;
  const Q = meta.ground;
  if (Q?.nx > 1 && Q.nz > 1 && bytes.length >= off + Q.nx * Q.nz * 2) {
    const D = decodePlane({ w: Q.nx, h: Q.nz, bits: 16 }, bytes, off, 1);
    ground = makeGround(
      { x0: Q.x0, z0: Q.z0, cell: Q.cell, nx: Q.nx, nz: Q.nz },
      Float32Array.from(D, (v) => v * Q.q),
    );
  }
  return {
    meta,
    stat,
    ground,
    planes: planes.filter((P) => P.c >= 0),
    shift: planes.find((P) => P.name === 'shift') || null,
  };
}

export class LiquidSeam {
  static id = 'liquid.seam';
  static needs = ['ocean'];
  order = 10.5;
  async init(ctx) {
    this.ctx = ctx;
    try {
      await this.load(ctx);
    } catch (e) {
      console.warn('[seam] disabled:', e);
      this.ready = false;
      delete ctx.services.seam;
    }
  }
  async load(ctx) {
    const dev = (this.dev = ctx.device);
    const sea = (this.sea = ctx.module?.('ocean') || ctx.engine.modules.find((m) => m.constructor.id === 'ocean'));
    if (!sea?.fieldA || !sea.fieldB || !sea.params) throw new Error('no parcel sea');
    const { meta, stat, planes, shift, ground } = await load(
      new URL('../../../../assets/liquid-seam-surf.bin', import.meta.url),
    );
    this.meta = meta;
    this.planes = planes;
    this.baked = shift;
    this.solvedGround = ground;
    const G = meta.grid,
      N = (this.N = G.nx * G.nz);
    const size = Math.min(meta.rect[2] - meta.rect[0], meta.rect[3] - meta.rect[1]);
    const sc = Math.min(1, size / 48);
    const bs = Math.min(sc, Math.max(0.6, (meta.seaRun || 40) / 40));
    this.cfg = this.look = {
      outer: 24,
      inner: 9 * sc,
      cut: [2 * sc, 7 * sc],
      handoff: 'auto',
      tuck: 0.6,
      foam: 1,
      round: 10 * sc,
      ragged: 1.5 * sc,
      maxShift: 6,
      soft: 6 * sc,
      calm: 10,
      calmK: 1,
      keepHost: 0.6,
      fresh: 0.5,
      churn: 0.6,
      air: 1.5,
      airSpan: 4,
      level: 0.9,
      levelR: 14,
      maxLevel: 10,
      detail: 0,
      smooth: 4,
      headroom: 2.5,
      slide: 0.9,
      slideReach: 36,
      slideAcross: 60,
      layout: 1,
      outerMax: 36,
      slope: 0.35,
      align: 1,
      after: 1,
      afterShare: 0.15,
      afterRough: 1,
      afterFoam: 0.8,
      afterChop: 0.7,
      root: 1,
      afterSpan: [-0.2, 1.6],
      hostClear: 14.2,
      afterHost: 0.6,
      mats: 1,
      matLight: 0.7,
      afterChurn: 1.4,
      afterContrast: 1,
      shoreLevel: 0.25,
      steady: 1,
      settle: 0.8,
      settleSpan: [-0.6, 1.4],
      clear: 0.6,
      fall: 1,
      dark: 1,
      crisp: 1,
      band: [2.5 * bs * bs, 13 * bs],
      under: 3,
      share: 1,
      lift: 2.5,
      breakup: 0.6,
      fill: 1,
      underlay: true,
      debug: 0,
      fade: 0.5,
      mute: true,
      core: null,
      coreRound: 12 * sc,
      patch: true,
      split: true,
      pad: 14,
      rim: 6,
      fine: 1,
      mesh: 1.6,
      open: true,
      direct: 0.9,
      spray: { r: 45, span: 2.5, big: 0.05, small: true, pad: 6, collar: true },
      surge: { r: 30, pad: 6, grid: 1, wet: 0.5, back: 0, backH: 0.7, falls: 0, edge: 2, film: 1 },
      crest: 1,
      crestIn: 0.18,
      crestOut: 1,
      crestDetail: 0.25,
      crestBack: 1.8,
      crestDark: 0.6,
      crestLip: 0.8,
      crestRough: 1.2,
      crestTrough: 1,
      crestFoam: 0.6,
      crestFill: 0.8,
      crestChop: 0.5,
      crestHold: 0,
      quiet: 0.6,
      quietAfter: 0.8,
      guard: 1,
      deep: 0.5,
      wide: 1,
      footClear: 0.6,
      fxJoin: 1,
      fxLane: 1,
      fxView: 1,
      fxViewBack: 0.5,
    };
    for (const k in CFG)
      this.cfg[k] = (k === 'spray' || k === 'surge') && CFG[k] ? { ...this.cfg[k], ...CFG[k] } : CFG[k];
    this.enabled = true;
    this.seaKeep = [
      [G.x0 + (G.nx * G.cell) / 2, G.z0 + (G.nz * G.cell) / 2, (Math.hypot(G.nx, G.nz) * G.cell) / 2 + 30],
    ];
    this.region = [G.x0, G.z0, G.x0 + G.nx * G.cell, G.z0 + G.nz * G.cell];
    this.near = [...this.region];
    this.loadCrest();
    this.on = 0;
    this.ft = meta.film0;
    this.owned = [];
    const own = (r) => (this.owned.push(r), r);
    const B = GPUBufferUsage;
    const buf = (label, bytes, usage = B.STORAGE) =>
      own(dev.createBuffer({ label, size: Math.ceil(bytes / 16) * 16, usage: usage | B.COPY_DST | B.COPY_SRC }));
    this.ub = new ArrayBuffer((HEAD + 9 + XLEN) * 16);
    this.uf = new Float32Array(this.ub);
    this.ui = new Int32Array(this.ub);
    this.u = buf('seamU', this.ub.byteLength, B.UNIFORM);
    this.cur = new Float32Array(N * 4);
    this.cur2 = new Float32Array(N * 4);
    this.cur3 = new Float32Array(N * 4);
    this.sol = buf('seamSol', N * 16);
    this.sol2 = buf('seamSol2', N * 16);
    const tr = (this.statB = buf('seamTrust', N * 16));
    this.stat = new Float32Array(N * 4);
    for (let o = 0; o < N; o++) {
      this.stat[o * 4] = stat[o * 2];
      this.stat[o * 4 + 1] = Math.max(0, stat[o * 2 + 1]);
      this.stat[o * 4 + 2] = -100;
      this.stat[o * 4 + 3] = stat[o * 2 + 1];
    }
    this.readGround();
    dev.queue.writeBuffer(tr, 0, this.stat);
    const tmp = buf('seamTmp', N * 16),
      mid = buf('seamMid', N * 16),
      mid2 = buf('seamMid2', N * 16);
    this.cn = [Math.ceil(G.nx / COARSE), Math.ceil(G.nz / COARSE)];
    const c0 = buf('seamC0', this.cn[0] * this.cn[1] * 16),
      c1 = buf('seamC1', this.cn[0] * this.cn[1] * 16),
      c2 = buf('seamC2', this.cn[0] * this.cn[1] * 16),
      c3 = buf('seamC3', this.cn[0] * this.cn[1] * 16);
    this.bk = new Float32Array(this.cn[0] * this.cn[1]);
    this.bkB = buf('seamBaked', this.bk.length * 4);
    this.xOff = (HEAD + N * (STRIDE + 2)) * 16;
    this.xo = (HEAD + 9) * 4;
    const shoreOf = ground || this.sceneGround();
    const F = shoreOf?.field,
      fl = F ? Math.ceil(F.D.length / 4) : 0;
    this.pub = buf('seamPub', this.xOff + (XLEN + 2 + fl) * 16);
    if (F) {
      const T = new Float32Array((2 + fl) * 4);
      T.set([F.x0, F.z0, F.cell, 1, F.nx, F.nz, 0, 0]);
      T.set(F.D, 8);
      dev.queue.writeBuffer(this.pub, this.xOff + XLEN * 16, T);
    }
    const clip = (this.clip = sea.fieldA.width),
      levels = (this.levels = [sea.params[0], sea.params[1]]);
    const T = GPUTextureUsage;
    const mk = (label) =>
      own(
        dev.createTexture({
          label,
          size: [clip, clip, 4],
          format: 'rgba16float',
          usage: T.TEXTURE_BINDING | T.COPY_DST,
        }),
      );
    this.sA = mk('seamA');
    this.sB = mk('seamB');
    const arr = (t) => t.createView({ dimension: '2d-array' });
    const K = {
      u: { buffer: {} },
      a: { texture: { viewDimension: '2d-array' } },
      s: { sampler: {} },
      r: { buffer: { type: 'read-only-storage' } },
      w: { buffer: { type: 'storage' } },
      A: { storageTexture: { format: 'rgba16float', viewDimension: '2d-array' } },
    };
    const common = [this.u, arr(this.sA), arr(this.sB), ctx.samplers.clamp];
    const pass = async (label, code, kinds, res) => {
      const layout = dev.createBindGroupLayout({
        entries: [...('uaas' + kinds)].map((k, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...K[k] })),
      });
      const module = dev.createShaderModule({ label, code });
      const pipe = await dev.createComputePipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module, entryPoint: 'main' },
      });
      const group = dev.createBindGroup({
        layout,
        entries: [...common, ...res].map((r, binding) => ({
          binding,
          resource: r instanceof GPUBuffer ? { buffer: r } : r,
        })),
      });
      return { pipe, group };
    };
    const passes = Promise.all([
      pass('seam1', PASS1(levels), 'rrw', [this.sol, tr, tmp]),
      pass('seamC1', PASSC1(levels), 'rw', [tmp, c0]),
      pass('seamC2', PASSC2(levels), 'rwr', [c0, c1, this.bkB]),
      pass('seamC3', PASSC3(levels), 'rrw', [tmp, c1, c2]),
      pass('seamC4', PASSC4(levels), 'rw', [c2, c3]),
      pass('seam2', PASS2(levels), 'rwrwrrr', [tmp, mid, c1, mid2, c3, tr, this.sol2]),
      pass('seam3', PASS3(levels), 'rrrwrr', [this.sol, tmp, mid, this.pub, mid2, this.sol2]),
      pass('seam4', PASS4(levels, clip), 'rrAA', [this.pub, mid, arr(sea.fieldA), arr(sea.fieldB)]),
    ]);
    this.writeHeader(0);
    dev.queue.writeBuffer(this.pub, 0, this.uf, 0, HEAD * 4);
    const self = this;
    this.api = ctx.services.seam = {
      present: true,
      meta,
      buffer: this.pub,
      module: this,
      active: (fr) => (fr ? this.envelope(fr) : this.on),
      filmTime: (fr) => (fr ? this.filmTime(fr) : this.ft),
      wgsl: (g, b) => seamWGSL(g, b, true),
      layoutEntry,
      ground: ground ? (live) => (x, z) => (ground.inside(x, z) ? ground.at(x, z) : live ? live(x, z) : -1000) : null,
      groundShore: ground ? ground.shore : null,
      bindEntry: (binding) => ({ binding, resource: { buffer: self.pub } }),
      configure: (o) => {
        for (const k in o) self.cfg[k] = (k === 'spray' || k === 'surge') && o[k] ? { ...self.cfg[k], ...o[k] } : o[k];
      },
      setEnabled: (v) => {
        self.enabled = !!v;
      },
      sample: (x, z) => self.sample(x, z),
    };
    passes.catch(() => {});
    await this.buildSurface();
    this.passes = await passes;
    this.ready = true;
  }
  async buildSurface() {
    const { ctx, dev, sea } = this;
    let code = tap.code,
      res = tap.res;
    if (!code || !res) ({ code, res } = await this.recover());
    if (!code || !res) {
      console.warn('[seam] host surface not reachable; the host sea will follow the solved height without a cut');
      return;
    }
    const built = seamSurface(code, res.length);
    if (!built) {
      console.warn('[seam] host surface anchors missing; no cut');
      return;
    }
    this.built = { patch: built.patch, foam: built.foam, own: built.own };
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const entries = [];
    const re = /@group\(2\)\s*@binding\((\d+)\)\s*var(<uniform>)?\s*\w+\s*:\s*([\w<>, ]+?)\s*;/g;
    for (const m of code.matchAll(re)) {
      const binding = +m[1],
        ty = m[3];
      const e = m[2]
        ? { buffer: {} }
        : ty.startsWith('sampler')
          ? { sampler: {} }
          : ty.startsWith('texture_2d_array')
            ? { texture: { viewDimension: '2d-array' } }
            : ty.startsWith('texture_3d')
              ? { texture: { viewDimension: '3d' } }
              : ty.startsWith('texture_2d')
                ? { texture: {} }
                : null;
      if (!e) {
        console.warn('[seam] unknown host binding ' + ty);
        return;
      }
      entries.push({ binding, visibility: VF, ...e });
    }
    if (entries.length !== res.length) {
      console.warn('[seam] host bindings changed; no cut');
      return;
    }
    entries.push(layoutEntry(res.length, VF));
    const layout = dev.createBindGroupLayout({ entries });
    const pl = ctx.pipelineLayout(ctx.sceneInputLayout, layout, true);
    const compile = (B) => {
      const module = ctx.shader(B.code, 'seamSurface');
      const make = (entryPoint, fsp = 'fs') =>
        dev.createRenderPipelineAsync({
          label: 'seamSurface',
          layout: pl,
          vertex: {
            module,
            entryPoint,
            buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
          },
          fragment: { module, entryPoint: fsp, targets: ctx.sceneTargets() },
          depthStencil: ctx.sceneDepth(),
          primitive: { topology: 'triangle-list', cullMode: 'none' },
        });
      const fader = B.back
        ? dev
            .createRenderPipelineAsync({
              label: 'seamBack',
              layout: pl,
              vertex: {
                module,
                entryPoint: 'vsSeam',
                buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
              },
              fragment: { module, entryPoint: 'fsSeamBack', targets: [{ format: ctx.HDR_FORMAT }] },
              depthStencil: ctx.sceneDepth(),
              primitive: { topology: 'triangle-list', cullMode: 'none' },
            })
            .then(
              (bp) => ({ bp }),
              (e) => ({ e }),
            )
        : Promise.resolve(null);
      return Promise.all([
        make('vs'),
        B.patch ? make('vsSeam') : null,
        fader,
        B.patch ? make('vsRing', 'fsRing').catch(() => null) : null,
      ]);
    };
    let got;
    try {
      got = await compile(built);
    } catch (e) {
      console.warn('[seam] surface variant failed; no cut', e);
      this.pipe = null;
      return;
    }
    [this.pipe, this.finePipe, , this.ringPipe] = got;
    const fader = got[2]
      ? (got[2].bp ? makeFade(this, got[2].bp) : Promise.reject(got[2].e)).catch((e) => {
          console.warn('[seam] crossfade unavailable', e);
          return null;
        })
      : null;
    if (this.finePipe) this.buildPatch();
    this.fader = await fader;
    this.group = dev.createBindGroup({
      layout,
      entries: [...res, this.pub].map((r, binding) => ({
        binding,
        resource: r instanceof GPUBuffer ? { buffer: r } : r,
      })),
    });
    let orig = (this.origDraw = sea.drawWater);
    const self = this;
    const r = this.meta.rect,
      he = (this.pad || 0) - this.cfg.rim;
    const split = (this.split = await makeSplit(dev, sea, this.near || this.region, [
      r[0] - he,
      r[1] - he,
      r[2] + he,
      r[3] + he,
    ]));
    const fp = split && farPass(sea, split);
    if (split) this.owned.push(split.ib);
    orig = this.origDraw = sea.drawWater;
    /*chain*/ sea.drawWater = function (p, fr) {
      if (!(self.on > 0) || !self.pipe || this.off?.has('draw')) return orig.call(this, p, fr);
      const fine = () => {
        if (self.patchOn) {
          p.setPipeline(self.finePipe);
          p.setBindGroup(2, self.group);
          p.setVertexBuffer(0, self.pvb);
          p.setIndexBuffer(self.pib, 'uint32');
          p.drawIndexed(self.curMode === 3 ? self.pnOut : self.pn);
        }
      };
      const culled = this.speedWrap?.handles?.cull && !self.ctx.engine.off?.has('speed-ocean-cull');
      const open = !!(self.ringPipe && self.patchOn && self.curMode === 3 && self.cfg.open && !self.cfg.core && he > 4);
      if (split && self.cfg.split && !self.noSplit && !culled && this.pick?.length) {
        split.update(this.pick, open);
        fp.target = p;
        fp.done.length = 0;
        fp.orig = false;
        orig.call(this, fp, fr);
        fp.target = null;
        if (split.near.some((q, l) => q && q[1] && !fp.done[l])) self.noSplit = true;
        p.setPipeline(open ? self.ringPipe : self.pipe);
        p.setBindGroup(2, self.group);
        p.setVertexBuffer(0, this.vb);
        p.setIndexBuffer(split.ib, 'uint32');
        split.near.forEach((q, l) => {
          if (q && q[1] && fp.done[l]) p.drawIndexed(q[1], 1, q[0], 0, l);
        });
        fine();
        return;
      }
      const a = this.pipe,
        b = this.drawBG;
      const u = this.u,
        far =
          u && u.length > 66
            ? Math.max(Math.abs(u[64] - r[0]), Math.abs(u[64] - r[2]), Math.abs(u[66] - r[1]), Math.abs(u[66] - r[3]))
            : 1e9;
      this.pipe = open && far / 28 < 0.3 * (Math.min(r[2] - r[0], r[3] - r[1]) + 2 * he) ? self.ringPipe : self.pipe;
      this.drawBG = self.group;
      try {
        orig.call(this, p, fr);
        fine();
      } finally {
        this.pipe = a;
        this.drawBG = b;
      }
    };
  }
  buildPatch() {
    const r = this.meta.rect,
      pad = (this.pad = Math.min(this.cfg.pad, this.meta.margin - 8));
    const W = r[2] - r[0] + 2 * pad,
      D = r[3] - r[1] + 2 * pad;
    const s = (this.step = Math.max(this.cfg.mesh || 1, Math.sqrt((W * D) / 16000)));
    const nx = Math.ceil(W / s),
      nz = Math.ceil(D / s);
    const v = new Float32Array((nx + 1) * (nz + 1) * 2),
      idx = new Uint32Array(nx * nz * 6);
    for (let k = 0; k <= nz; k++)
      for (let i = 0; i <= nx; i++) {
        const o = (k * (nx + 1) + i) * 2;
        v[o] = r[0] - pad + (i / nx) * W;
        v[o + 1] = r[1] - pad + (k / nz) * D;
      }
    let n = 0;
    const c = this.cfg,
      mg = 6 + s,
      deep = c.coreRound + c.band[0] + c.ragged + mg;
    const sd = (x, z) => Math.min(x - r[0], r[2] - x, z - r[1], r[3] - z);
    const runs = [[], [], []];
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const a = k * (nx + 1) + i,
          b = a + 1,
          cc = a + nx + 1,
          d = cc + 1;
        const q = sd(v[a * 2] + W / nx / 2, v[a * 2 + 1] + D / nz / 2);
        const run = c.core ? 1 : q < -mg ? 0 : q > deep ? 2 : 1;
        runs[run].push(...((i + k) & 1 ? [a, cc, b, b, cc, d] : [a, cc, d, a, d, b]));
      }
    for (const R of runs) {
      idx.set(R, n);
      n += R.length;
    }
    this.pnOut = runs[0].length + runs[1].length;
    this.pIn0 = runs[0].length;
    const mk = (data, usage) => {
      const b = this.dev.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST });
      this.dev.queue.writeBuffer(b, 0, data);
      this.owned.push(b);
      return b;
    };
    this.pvb = mk(v, GPUBufferUsage.VERTEX);
    this.pib = mk(idx, GPUBufferUsage.INDEX);
    this.pn = n;
  }
  async recover() {
    const sea = this.sea,
      find = (l) => sea.owned?.find((r) => r.label === l);
    const slope = find('chopS'),
      web = find('web'),
      R = sea.emitRes;
    if (!slope || !web || !R || slope.format !== 'rgba16float') return {};
    try {
      const { SURFACE } = await import('../../parcel/surface.js');
      return {
        code: SURFACE,
        res: [
          R[0],
          R[1],
          R[2],
          R[3],
          R[4],
          R[5],
          slope.createView({ dimension: '2d-array' }),
          R[6],
          R[7],
          web.createView(),
        ],
      };
    } catch {
      return {};
    }
  }
  sceneGround() {
    const S = this.ctx.services,
      gh = S?.stack?.groundHeight || S?.world?.height;
    if (!gh) return null;
    const G = this.meta.grid,
      nx = Math.ceil(G.nx * G.cell),
      nz = Math.ceil(G.nz * G.cell),
      H = new Float32Array(nx * nz);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const g = gh(G.x0 + i + 0.5, G.z0 + k + 0.5);
        H[i + nx * k] = Number.isFinite(g) ? g : -20;
      }
    return makeGround({ x0: G.x0, z0: G.z0, cell: 1, nx, nz }, H);
  }
  readGround() {
    const S = this.ctx.services,
      live = asmGround(S?.world?.height || S?.stack?.groundHeight),
      B = this.solvedGround;
    const gh = B ? (x, z) => (B.inside(x, z) ? B.at(x, z) : live ? live(x, z) : -100) : live;
    if (!gh || this.ground) return false;
    const G = this.meta.grid,
      r = this.meta.rect;
    for (let k = 0; k < G.nz; k++)
      for (let i = 0; i < G.nx; i++) {
        const x = G.x0 + (i + 0.5) * G.cell,
          z = G.z0 + (k + 0.5) * G.cell;
        if (x < r[0] - 10 || x > r[2] + 10 || z < r[1] - 10 || z > r[3] + 10) continue;
        const g = gh(x, z);
        if (Number.isFinite(g)) this.stat[(i + G.nx * k) * 4 + 2] = Math.max(-40, Math.min(40, g));
      }
    const A = this.stat,
      T = new Float32Array(this.N),
      R = Math.max(1, Math.round(2 / G.cell));
    for (const [sx, sz] of [
      [1, 0],
      [0, 1],
    ]) {
      for (let k = 0; k < G.nz; k++)
        for (let i = 0; i < G.nx; i++) {
          let s = 0;
          for (let j = -R; j <= R; j++)
            s +=
              A[
                (Math.min(G.nx - 1, Math.max(0, i + j * sx)) + G.nx * Math.min(G.nz - 1, Math.max(0, k + j * sz))) * 4 +
                  2
              ];
          T[i + G.nx * k] = s / (2 * R + 1);
        }
      for (let o = 0; o < this.N; o++) A[o * 4 + 2] = T[o];
    }
    return (this.ground = true);
  }
  async attach() {
    this.attached = true;
    if (this.readGround()) this.dev.queue.writeBuffer(this.statB, 0, this.stat);
    const { ctx, meta, cfg } = this;
    this.strike = findStrike(ctx, meta);
    const isOn = () => this.on > 0 && this.cfg.mute;
    try {
      this.mSpray = muteSpray(ctx, meta, this.strike, cfg.spray, isOn);
    } catch (e) {
      console.warn('[seam] spray mute failed', e);
    }
    try {
      this.mSurf = muteSurf(ctx, meta, cfg.surge, isOn);
    } catch (e) {
      console.warn('[seam] surf mute failed', e);
    }
    try {
      this.mSurge = await muteSurge(
        ctx,
        meta,
        this.strike,
        cfg.surge,
        isOn,
        cfg.after > 0 ? [(meta.peak ?? 13.5) - 0.8, (meta.peak ?? 13.5) + 1.2] : null,
      );
    } catch (e) {
      console.warn('[seam] surge mute failed', e);
    }
  }
  loadCrest() {
    const C = this.meta.crest;
    if (!C?.data || !(C.n > 1) || C.nf < 1 || C.data.length < C.n * C.nf * 6) return;
    this.crest = C;
    const d = C.d,
      a = [-d[1], d[0]],
      wb = 2 * C.H;
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    this.crestMax = new Float32Array(C.nf);
    for (let f = 0; f < C.nf; f++)
      for (let s = 0; s < C.n; s++) {
        const o = (f * C.n + s) * 6,
          w = C.data[o + 3];
        if (w > this.crestMax[f]) this.crestMax[f] = w;
        if (w < 0.02) continue;
        const v = C.v0 + s * C.dv;
        if (C.side && C.edge && (v - C.edge[0]) * C.side < -8) continue;
        u0 = Math.min(u0, C.data[o] - 60);
        u1 = Math.max(u1, C.data[o] + C.data[o + 4] * 3);
        v0 = Math.min(v0, v - C.dv);
        v1 = Math.max(v1, v + C.dv);
      }
    if (u1 < u0) return;
    const W = (u, v) => [C.c[0] + d[0] * u + a[0] * v, C.c[1] + d[1] * u + a[1] * v];
    for (const [u, v] of [
      [u0 - wb * 0.5, v0],
      [u1, v0],
      [u0 - wb * 0.5, v1],
      [u1, v1],
    ]) {
      const [x, z] = W(u, v),
        R = this.region;
      R[0] = Math.min(R[0], x);
      R[1] = Math.min(R[1], z);
      R[2] = Math.max(R[2], x);
      R[3] = Math.max(R[3], z);
    }
    const mid = W((u0 + u1) / 2, (v0 + v1) / 2);
    this.crestBox = {
      x: mid[0],
      z: mid[1],
      hx: (u1 - u0) / 2 - 10,
      hz: (v1 - v0) / 2 - 10,
      angle: Math.atan2(d[1], d[0]),
    };
    this.seaKeep.push([mid[0], mid[1], Math.hypot(u1 - u0, v1 - v0) / 2 + 20]);
  }
  crestLife(t) {
    const C = this.crest;
    if (!C || !(this.cfg.crest > 0)) return 0;
    const x = (t - C.t0) * C.fps;
    if (x > C.nf - 1) return 0;
    const i = Math.max(0, Math.floor(x)),
      j = Math.min(C.nf - 1, i + 1);
    return this.crestMax[i] + (this.crestMax[j] - this.crestMax[i]) * Math.max(0, x - i);
  }
  afterAt(t) {
    const m = this.meta,
      c = this.cfg,
      land = m.landed ?? (m.peak ?? 13.5) + 0.3;
    const pk = m.shot ? Math.max(land, Math.min(c.hostClear, land + 1)) : land;
    return ss(pk + c.afterSpan[0], pk + c.afterSpan[1], t) * c.after;
  }
  writeTable(on) {
    const m = this.meta,
      c = this.cfg,
      C = this.crest,
      X = this.uf,
      o = this.xo,
      t = this.ft;
    const since = t - (m.contact ?? (m.peak ?? 13.5) - 2);
    const live = this.crestLife(t) > 0 ? c.crest * on : 0;
    const af = this.after || 0,
      land = m.landed ?? (m.peak ?? 13.5) + 0.3;
    X.set(C ? [C.c[0], C.c[1], C.d[0], C.d[1], C.v0, C.dv, Math.min(C.n, XMAX), live] : [0, 0, 1, 0, 0, 1, 0, 0], o);
    X.set(
      [
        ...(m.guard || [0, 0, 0, 0]),
        m.guard ? c.guard : 0,
        m.tiltR || 40,
        c.quiet * (1 + (c.quietAfter - 1) * af),
        C ? C.H : 0,
        c.crestIn,
        c.crestOut,
        c.crestDetail,
        Math.max(12, (C?.H || 16) * c.crestBack),
        c.crestDark,
        c.crestLip,
        c.crestRough,
        c.crestTrough,
        c.crestFill,
        Math.min(1, Math.max(0, c.footClear)) * ss(land - 0.4, land + 1.2, t) * Math.min(1, c.after),
        c.deep,
        c.crestFoam,
        C?.speed || 12,
        m.mean || 0,
        c.wide,
        since,
        ...(m.guardCap ? m.guardCap.slice(0, 4) : [0, 0, 0, 0]),
        m.guardCap ? m.guardCap[4] : 0,
        0,
        0,
        0,
        ...(C?.side && C.span && C.edge
          ? [
              C.side < 0 ? C.span[0] : C.span[1],
              C.side < 0 ? C.span[1] : C.span[0],
              C.side,
              0,
              C.edge[0],
              C.edge[1],
              0,
              0,
            ]
          : [0, 0, 0, 0, 0, 0, 0, 0]),
      ],
      o + 8,
    );
    if (live > 0) {
      const x = Math.min(C.nf - 1, Math.max(0, (t - C.t0) * C.fps)),
        i = Math.floor(x),
        j = Math.min(C.nf - 1, i + 1),
        w = x - i,
        D = C.data;
      for (let s = 0; s < Math.min(C.n, XMAX); s++) {
        const a = (i * C.n + s) * 6,
          b = (j * C.n + s) * 6,
          q = o + (XN + s * 2) * 4;
        for (let k = 0; k < 6; k++) X[q + k] = D[a + k] + (D[b + k] - D[a + k]) * w;
      }
    }
    return live;
  }
  filmTime(fr) {
    const m = this.meta;
    let t = fr.t - m.simOffset;
    const mid = 0.5 * (m.film0 + m.film1);
    return t + 24 * Math.round((mid - t) / 24);
  }
  shotId() {
    return this.asmShot || this.meta.shotId || (this.meta.shot ? 'cove' : null);
  }
  inShot(fr) {
    const m = this.meta,
      S = fr.shot,
      id = this.shotId();
    if (!id || !S) return true;
    if (S.id !== undefined) return S.id === id;
    return S.simOffset === undefined || Math.abs(S.simOffset - m.simOffset) <= 0.05;
  }
  shotSpan(fr, t = this.filmTime(fr)) {
    const S = fr.shot,
      m = this.meta;
    if (S && Number.isFinite(S.t0) && Number.isFinite(S.t1) && S.t1 > S.t0) {
      const d = Number.isFinite(fr.filmT)
        ? t - fr.filmT
        : Number.isFinite(S.simOffset)
          ? S.simOffset - m.simOffset
          : NaN;
      if (Number.isFinite(d)) return [S.t0 + d, S.t1 + d];
    }
    return m.shot || null;
  }
  envelope(fr) {
    if (!this.ready || !this.enabled || this.ctx.engine.off?.has(OFF) || this.ctx.engine.off?.has('liquid')) return 0;
    const m = this.meta,
      f = this.cfg.fade;
    if (!this.inShot(fr)) return 0;
    const t = this.filmTime(fr);
    const h = this.hooked?.h,
      end =
        h?.frames > 1 && h.fps > 0 && Number.isFinite(h.film0)
          ? Math.min(m.film1, h.film0 + (h.simOffset ?? m.simOffset) - m.simOffset + (h.frames - 1) / h.fps)
          : m.film1;
    const e1 = end > m.film0 + 1 && end < m.film1 - 0.25 ? end : m.film1;
    if (t < m.film0 - 0.05 || t > e1 + 0.1) return 0;
    let k = 1;
    const span = this.shotSpan(fr, t);
    if (!span || m.film0 > span[0] + 0.02) k *= ss(m.film0, m.film0 + f, t);
    if (!span || e1 < span[1] - 0.1) k *= 1 - ss(e1 - f, e1, t);
    return k;
  }
  bridgeClock() {
    this.bridged = [];
    if (!this.shotId()) return;
    const self = this;
    for (const m of this.ctx.engine.modules) {
      if (m === this || m.asmShot !== this.asmShot || foreignLiquid(m)) continue;
      if (!this.asmShot && !/^liquid\./.test(String(m.constructor?.id || ''))) continue;
      const off = (m.m || m.h || m.meta)?.simOffset;
      if (!Number.isFinite(off) || Math.abs(off - this.meta.simOffset) > 0.05) continue;
      for (const k of ['prepare', 'drawVolume', 'drawWater', 'drawTransparent']) {
        const f = m[k];
        if (typeof f !== 'function') continue;
        const gated = /shot\??\.simOffset\s*-\s*\w+\.simOffset/;
        if (!gated.test(String(f) + String(Object.getPrototypeOf(m)?.[k] || ''))) {
          const body = String(m.constructor),
            at = body.search(new RegExp('\\n\\s*(?:async\\s+)?' + k + '\\s*\\('));
          if (at < 0 || !gated.test(body.slice(at, at + 1500).split(/\n  (?:async\s+)?\w+\s*\([^)]*\)\s*\{/)[1] ?? ''))
            continue;
        }
        const memo = new WeakMap();
        m[k] = function (enc, fr, ...rest) {
          const S = fr?.shot;
          if (S?.id === undefined || S.simOffset === undefined) return f.call(this, enc, fr, ...rest);
          const want = self.inShot(fr) ? off : 1e6;
          if (Math.abs(S.simOffset - want) < 1e-3) return f.call(this, enc, fr, ...rest);
          let s = memo.get(S);
          if (!s) memo.set(S, (s = { ...S, simOffset: want }));
          return f.call(this, enc, { ...fr, shot: s }, ...rest);
        };
        this.bridged.push([m, k, f]);
      }
    }
  }
  mode() {
    if (!this.pipe) return 0;
    let h = this.cfg.handoff;
    if (h === 'auto') {
      const m = this.surface();
      h = !m ? 'none' : m.drawVolume && !m.drawWater ? 'fade' : 'overlap';
    }
    if (h === 'fade') {
      if (!(this.fader && this.cfg.patch && this.hooked)) h = 'overlap';
      else if (!this.surface()) h = 'none';
    }
    return MODES[h] ?? 0;
  }
  findSurface() {
    let other;
    for (const m of this.ctx.engine.modules) if (m.constructor?.id === 'liquid.surface') return m;
    for (const m of this.ctx.engine.modules) {
      if (m === this || m instanceof LiquidSeamMute || foreignLiquid(m)) continue;
      const id = String(m.constructor.id || '') + ' ' + (m.constructor.name || '');
      if (!/liquid/i.test(id)) continue;
      if (/surf|mesh|body/i.test(id)) return m;
      if (!other && !m.isParticles && !/white|spray|foam|mist|drop|burst|plume/i.test(id)) other = m;
    }
    return other;
  }
  surface() {
    const E = this.ctx.engine,
      m = this.findSurface();
    if (
      !m ||
      E.hidden?.has(m.modId || m.constructor.id) ||
      E.off?.has('liquidSurface') ||
      E.off?.has('liquid') ||
      E.particlesHidden?.(m)
    )
      return null;
    if (m.ready === false || m.enabled === false || m.look?.on === 0 || m.look?.on === false || m.cfg?.on === false)
      return null;
    if (m.cfg?.file && !m.ready) return null;
    return m;
  }
  hasSurface() {
    return !!this.surface();
  }
  hookSurface() {
    const m = this.findSurface();
    if (!m || !this.fader || !m.drawVolume || m.drawWater || this.hooked === m) return;
    const orig = (this.origVol = m.drawVolume),
      self = this;
    this.hooked = m;
    m.drawVolume = function (enc, fr, e) {
      if (!(self.on > 0) || self.curMode !== 3) return orig.call(this, enc, fr, e);
      return self.fader.run(() => orig.call(this, enc, fr, e), enc, fr, e || self.ctx.engine);
    };
  }
  writeHeader(on) {
    const m = this.meta,
      G = m.grid,
      c = this.cfg,
      mode = (this.curMode = this.mode());
    const cut = mode === 3 ? c.band : c.cut;
    const outer = Math.min(c.outer, m.margin - 4);
    this.patchOn = !!(this.finePipe && c.patch && on > 0);
    const core = c.core || [-1e4, -1e4, 1e4, 1e4];
    const land = m.landed ?? (m.peak ?? 13.5) + 0.3;
    const pk = m.shot ? Math.max(land, Math.min(c.hostClear, land + 1)) : land;
    const af = (this.after = ss(pk + c.afterSpan[0], pk + c.afterSpan[1], this.ft) * c.after);
    const share = c.share * (1 + (c.afterShare - 1) * af);
    this.settle = ss(land + c.settleSpan[0], land + c.settleSpan[1], this.ft) * c.after;
    const lead = ss(pk + c.afterSpan[0] - 0.8, pk + c.afterSpan[0] + 0.6, this.ft) * c.after;
    const whole = this.hooked?.h?.core?.surf;
    const hs = Math.min(1.1, Math.max(0.7, Math.sqrt((m.waveH || 22) / 22)));
    const direct = this.built?.foam ? c.direct * c.foam : 0;
    this.uf.set(
      [
        ...m.rect,
        G.x0,
        G.z0,
        G.cell,
        on,
        G.nx,
        G.nz,
        outer,
        c.inner,
        cut[0],
        cut[1],
        c.tuck,
        mode,
        this.ft,
        c.round,
        c.ragged,
        (this.ctx.engine.frameIndex || 0) % 64,
        m.inset,
        c.foam,
        c.air,
        direct,
        c.calm,
        mode ? c.calmK : 0,
        0.08,
        mode === 3 ? Math.min(c.under, cut[0] + 1.5) : 0,
        this.patchOn ? this.pad : 0,
        c.rim,
        this.step || 1,
        c.fine,
        ...core,
        c.coreRound,
        share,
        c.lift,
        c.layout * on,
        ...((!whole && m.cover) || [-1e4, -1e4, 1e4, 1e4]),
      ],
      0,
    );
    const dir = m.dir || [0.975, 0.222],
      S = m.slide,
      k = c.slide * on;
    const a = S ? this.slideAt(S.a || S, this.ft) * k : 0,
      b = S?.b ? this.slideAt(S.b, this.ft) * k : 0;
    this.slide = a;
    const ctr = S?.c || [(m.rect[0] + m.rect[2]) / 2, (m.rect[1] + m.rect[3]) / 2];
    this.uf.set(
      [
        a,
        b,
        Math.max(c.slideReach, 1),
        Math.max(c.slideAcross, 1),
        ctr[0],
        ctr[1],
        dir[0],
        dir[1],
        af,
        c.afterFoam * af * c.foam,
        Math.max(c.afterChop * af, c.crestChop * Math.min(1, this.crestLife(this.ft) * (c.crest > 0 ? 1 : 0))),
        c.root,
        c.mats,
        c.matLight,
        c.airSpan,
        c.afterChurn * af * hs,
        c.clear * lead,
        c.dark,
        c.afterContrast * af,
        lead,
      ],
      44,
    );
  }
  slideAt(s, t) {
    const m = this.meta;
    if (!s?.length) return 0;
    const x = Math.min(s.length - 1, Math.max(0, (t - m.film0) * (m.slideFps || m.fps))),
      i = Math.floor(x),
      j = Math.min(s.length - 1, i + 1);
    return s[i] + (s[j] - s[i]) * (x - i);
  }
  interpolate(t) {
    const m = this.meta,
      G = m.grid,
      x = Math.min(m.frames - 1, Math.max(0, (t - m.film0) * m.fps));
    const i = Math.min(m.frames - 1, Math.floor(x)),
      j = Math.min(m.frames - 1, i + 1),
      w = x - i;
    for (const P of this.planes) {
      const out = P.c < 4 ? this.cur : P.c < 8 ? this.cur2 : this.cur3;
      const D = P.data,
        T = P.tmp,
        a = i * P.n,
        b = j * P.n,
        W = P.w,
        n = P.n,
        sc = P.q,
        bias = P.bias,
        AX = P.ax,
        FX = P.fx,
        nx = G.nx,
        ch = P.c & 3;
      for (let k = 0; k < n; k++) {
        const p = D[a + k];
        T[k] = (p + (D[b + k] - p) * w) * sc + bias;
      }
      for (let k = P.b0; k <= P.b1; k++) {
        const r = P.az[k] * W,
          v = P.fz[k],
          row = k * nx * 4 + ch;
        let o = row + P.a0 * 4;
        for (let q = P.a0; q <= P.a1; q++, o += 4) {
          const e = r + AX[q],
            u = FX[q],
            t0 = T[e],
            t1 = T[e + W];
          out[o] = (t0 + (T[e + 1] - t0) * u) * (1 - v) + (t1 + (T[e + W + 1] - t1) * u) * v;
        }
        const l = out[row + P.a0 * 4],
          h = out[row + P.a1 * 4];
        for (let q = 0; q < P.a0; q++) out[row + q * 4] = l;
        for (let q = P.a1 + 1; q < nx; q++) out[row + q * 4] = h;
      }
      const r0 = P.b0 * nx * 4 + ch,
        r1 = P.b1 * nx * 4 + ch;
      for (let k = 0; k < P.b0; k++) for (let q = 0, o = k * nx * 4 + ch; q < nx * 4; q += 4) out[o + q] = out[r0 + q];
      for (let k = P.b1 + 1; k < G.nz; k++)
        for (let q = 0, o = k * nx * 4 + ch; q < nx * 4; q += 4) out[o + q] = out[r1 + q];
    }
    const g = this.cfg.fall;
    if (g > 0)
      for (let o = 0; o < this.N; o++) {
        const f = Math.round(Math.min(1, this.cur3[o * 4] * g) * 15);
        if (f > 0) this.cur2[o * 4 + 2] = Math.min(this.cur2[o * 4 + 2], 1.5) + 2 * f;
      }
  }
  interpolateShift(t) {
    const m = this.meta,
      P = this.baked,
      x = Math.min(m.frames - 1, Math.max(0, (t - m.film0) * m.fps));
    const i = Math.min(m.frames - 1, Math.floor(x)),
      j = Math.min(m.frames - 1, i + 1),
      w = x - i,
      D = P.data,
      W = P.w;
    const a = i * P.n,
      b = j * P.n,
      [cx, cz] = this.cn;
    const at = (e) => D[a + e] + (D[b + e] - D[a + e]) * w;
    for (let k = 0; k < cz; k++)
      for (let q = 0; q < cx; q++) {
        const fx = Math.min(W - 1.001, Math.max(0, ((q + 0.5) * COARSE - 0.5 - P.i0) / P.s)),
          fz = Math.min(P.h - 1.001, Math.max(0, ((k + 0.5) * COARSE - 0.5 - P.k0) / P.s));
        const ii = fx | 0,
          kk = fz | 0,
          u = fx - ii,
          v = fz - kk,
          e = ii + W * kk;
        this.bk[q + cx * k] =
          ((at(e) * (1 - u) + at(e + 1) * u) * (1 - v) + (at(e + W) * (1 - u) + at(e + W + 1) * u) * v) * P.q;
      }
  }
  prepare(enc, fr) {
    if (!this.ready) return;
    if (!this.attached) this.attach();
    if (!this.bridged) this.bridgeClock();
    if (!this.hooked) this.hookSurface();
    if (this.fxOff === undefined) {
      try {
        this.fxOff = clearSeaFx(this);
      } catch (e) {
        this.fxOff = null;
        console.warn('[seam] sea effects not cleared', e);
      }
    }
    const q = this.dev.queue;
    this.on = this.sea.hidden ? 0 : this.envelope(fr);
    this.ft = this.filmTime(fr);
    this.writeHeader(this.on);
    const live = this.writeTable(this.on);
    if (this.on <= 0) {
      if (this.was) {
        q.writeBuffer(this.pub, 0, this.uf, 0, HEAD * 4);
        q.writeBuffer(this.pub, this.xOff, this.uf, this.xo, XN * 4);
      }
      this.was = false;
      return;
    }
    q.writeBuffer(this.pub, this.xOff, this.uf, this.xo, (live > 0 ? XN + 2 * Math.min(this.crest.n, XMAX) : XN) * 4);
    this.was = true;
    this.interpolate(this.ft);
    q.writeBuffer(this.sol, 0, this.cur);
    q.writeBuffer(this.sol2, 0, this.cur2);
    if (this.baked) {
      this.interpolateShift(this.ft);
      q.writeBuffer(this.bkB, 0, this.bk);
    }
    const G = this.meta.grid,
      cx = this.sea.params[8],
      cz = this.sea.params[9],
      C = this.clip,
      o = HEAD * 4,
      c = this.cfg;
    this.uf.set([cx, cz, C, 2], o);
    let mw = 0,
      mh = 0;
    const grow =
      this.uf[44] || this.uf[45] ? Math.max(0, Math.max(c.slideReach, c.slideAcross) - this.meta.margin + 2) : 0;
    for (let l = 0; l < 2; l++) {
      const hf = this.levels[l],
        sp = (2 * hf) / C;
      const cl = (v) => Math.min(C, Math.max(0, v));
      let R = [G.x0 - grow, G.z0 - grow, G.x0 + G.nx * G.cell + grow, G.z0 + G.nz * G.cell + grow];
      if (live > 0)
        R = [
          Math.min(R[0], this.region[0]),
          Math.min(R[1], this.region[1]),
          Math.max(R[2], this.region[2]),
          Math.max(R[3], this.region[3]),
        ];
      const x0 = cl(Math.floor((R[0] - cx + hf) / sp)),
        z0 = cl(Math.floor((R[1] - cz + hf) / sp));
      const x1 = cl(Math.ceil((R[2] - cx + hf) / sp)),
        z1 = cl(Math.ceil((R[3] - cz + hf) / sp));
      this.ui.set([x0, z0, x1 - x0, z1 - z0], o + 4 + l * 4);
      mw = Math.max(mw, x1 - x0);
      mh = Math.max(mh, z1 - z0);
      const pad = l === 0 ? 20 : 10,
        a0 = cl(x0 - pad),
        b0 = cl(z0 - pad),
        a1 = cl(x1 + pad),
        b1 = cl(z1 + pad);
      if (a1 > a0 && b1 > b0)
        for (const [s, d] of [
          [this.sea.fieldA, this.sA],
          [this.sea.fieldB, this.sB],
        ])
          for (const k of [0, 1])
            enc.copyTextureToTexture(
              { texture: s, origin: [a0, b0, l + 4 * k] },
              { texture: d, origin: [a0, b0, l + 2 * k] },
              [a1 - a0, b1 - b0, 1],
            );
    }
    this.uf.set(
      [
        c.maxShift,
        c.soft,
        c.calm,
        c.keepHost,
        c.fresh,
        c.churn,
        c.level,
        c.levelR,
        c.maxLevel,
        Math.max(c.detail, c.afterRough * this.after),
        c.headroom,
        c.smooth,
      ],
      o + 12,
    );
    const dir = this.meta.dir || [0.975, 0.222];
    const steady = this.baked && Math.abs(c.slide - 0.9) < 0.01 ? c.steady : 0;
    this.uf.set(
      [
        c.afterHost * this.after,
        c.shoreLevel,
        steady,
        Math.min(c.outerMax, this.meta.margin - 3),
        dir[0],
        dir[1],
        c.align,
        c.slope,
        c.settle * this.settle,
        1 - 0.6 * this.after,
        this.built?.own ? 0.8 * this.uf[63] * Math.min(1, c.mats) : 0,
        this.crest ? c.crestHold * Math.min(1, c.crest) * (1 - ss(0, 2, this.ft - (this.meta.contact ?? 11))) : 0,
      ],
      o + 24,
    );
    q.writeBuffer(this.u, 0, this.ub);
    const p = enc.beginComputePass({ label: 'seam' });
    const gx = Math.ceil(G.nx / 8),
      gz = Math.ceil(G.nz / 8);
    for (let i = 0; i < 7; i++) {
      p.setPipeline(this.passes[i].pipe);
      p.setBindGroup(0, this.passes[i].group);
      if (i >= 1 && i <= 4) p.dispatchWorkgroups(Math.ceil(this.cn[0] / 8), Math.ceil(this.cn[1] / 8));
      else p.dispatchWorkgroups(gx, gz);
    }
    if (mw > 0 && mh > 0) {
      p.setPipeline(this.passes[7].pipe);
      p.setBindGroup(0, this.passes[7].group);
      p.dispatchWorkgroups(Math.ceil(mw / 8), Math.ceil(mh / 8), 2);
    }
    p.end();
  }
  sample(x, z) {
    const G = this.meta.grid,
      r = this.meta.rect,
      c = this.cfg;
    const i = Math.min(G.nx - 1, Math.max(0, Math.floor((x - G.x0) / G.cell))),
      k = Math.min(G.nz - 1, Math.max(0, Math.floor((z - G.z0) / G.cell)));
    const o = (i + G.nx * k) * 4;
    const dx = Math.max(r[0] - x, x - r[2]),
      dz = Math.max(r[1] - z, z - r[3]),
      d = -(Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0));
    const w = Math.min(1, Math.max(0, (d + c.outer) / (c.outer + c.inner))),
      cb = this.curMode === 3 ? c.band : c.cut;
    return {
      weight: w * w * w * (w * (w * 6 - 15) + 10) * this.on,
      cover: this.curMode ? Math.min(1, Math.max(0, (d - cb[0]) / (cb[1] - cb[0]))) : 0,
      solved: this.cur[o],
      vx: this.cur[o + 1],
      vz: this.cur[o + 2],
      foam: this.cur[o + 3],
    };
  }
  dispose() {
    if (this.origDraw) this.sea.drawWater = this.origDraw;
    if (this.hooked) this.hooked.drawVolume = this.origVol;
    for (const [m, k, f] of this.bridged || []) m[k] = f;
    this.fader?.dispose();
    this.mSpray?.undo();
    this.mSurge?.undo();
    this.mSurf?.undo();
    this.fxOff?.();
    this.owned?.forEach((r) => r.destroy());
    if (this.ctx.services.seam === this.api) delete this.ctx.services.seam;
  }
}
export default LiquidSeam;

export class LiquidSeamMute {
  static id = 'liquid.seam.mute';
  static needs = ['liquid.seam', 'core.sea', 'surge', 'spray'];
  order = 10.6;
  async init(ctx) {
    const s = ctx.services.seam?.module;
    if (s?.ready && !s.attached) await s.attach();
  }
}

import { install as __liqMore } from '../liq-more.js';
__liqMore(LiquidSeam, { part: 'seam', head: 16 });

import { install as __liqSeam2 } from '../liq-seam2.js';
__liqSeam2(LiquidSeam, { part: 'seam', back: 0.5, mesh: true, bounds: true, copies: true, body: true });
