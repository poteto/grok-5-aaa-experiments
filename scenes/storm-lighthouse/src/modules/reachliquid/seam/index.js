import { unpackAB } from '../../../engine/zstd.js';
import { asmGround } from '../../../asm/ground.js';
import { cragOffset as __cragOffset, cragFilm as __cragFilm } from '../crag.js';
import { clearSeaFx as __clearSeaFx, holdCove as __holdCove } from '../hooks.js';

import { HEAD, STRIDE, seamWGSL, layoutEntry } from './api.js';
import { PASS1, PASSC1, PASSC2, PASSC3, PASSC4, PASS2, PASS3, PASS4, COARSE } from './passes.js';
import { tap, seamSurface } from './hook.js';
import { makeSplit, farPass } from './split.js';
import { makeFade } from './fade.js';
import { decodePlane, planeBytes } from './codec.js';
import { findStrike, muteSpray, muteSurge } from './mute.js';

const OFF = 'reachliquidSeam';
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
  const CH = { h: 0, vx: 1, vz: 2, foam: 3, dx: 4, dz: 5, churn: 6, fresh: 7 },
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
    return { ...P, c, data, ax, fx, az, fz, bias, n: P.w * P.h, tmp: new Float32Array(P.w * P.h) };
  });
  return { meta, stat, planes: planes.filter((P) => P.c >= 0) };
}

export class ReachSeam {
  static id = 'reach.seam';
  static needs = ['ocean'];
  order = 10.52;
  async init(ctx) {
    this.ctx = ctx;
    try {
      await this.load(ctx);
    } catch (e) {
      console.warn('[seam] disabled:', e);
      this.ready = false;
      delete ctx.services.reachSeam;
    }
  }
  async load(ctx) {
    const dev = (this.dev = ctx.device);
    const sea = (this.sea = ctx.module?.('ocean') || ctx.engine.modules.find((m) => m.constructor.id === 'ocean'));
    if (!sea?.fieldA || !sea.fieldB || !sea.params) throw new Error('no parcel sea');
    const { meta, stat, planes } = await load(new URL('../../../../assets/reachliquid-seam-surf.bin', import.meta.url));
    this.meta = meta;
    this.planes = planes;
    const G = meta.grid,
      N = (this.N = G.nx * G.nz);
    const size = Math.min(meta.rect[2] - meta.rect[0], meta.rect[3] - meta.rect[1]);
    const sc = Math.min(1, size / 48);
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
      afterShare: 0.45,
      afterRough: 1,
      afterFoam: 0.7,
      afterChop: 0.7,
      root: 0.75,
      afterSpan: [-0.3, 1.8],
      afterHost: 0.5,
      mats: 0.9,
      matLight: 1.0,
      afterChurn: 1.1,
      afterContrast: 1,
      shoreLevel: 0.25,
      band: [2.5 * sc, 13 * sc],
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
      direct: 0.9,
      spray: { r: 45, span: 2.5, big: 0.05, small: true, pad: 6, collar: true },
      surge: { r: 30, pad: 6, grid: 1, wet: 0.5, back: 0.7, backH: 0.4, falls: 0.35 },
      fxJoin: 1,
      fxFeather: 20,
      fxCrest: 1,
      fxFoam: 1,
      holdCove: true,
    };
    this.enabled = true;
    this.seaKeep = [
      [G.x0 + (G.nx * G.cell) / 2, G.z0 + (G.nz * G.cell) / 2, (Math.hypot(G.nx, G.nz) * G.cell) / 2 + 30],
    ];
    this.on = 0;
    this.ft = meta.film0;
    this.owned = [];
    const own = (r) => (this.owned.push(r), r);
    const B = GPUBufferUsage;
    const buf = (label, bytes, usage = B.STORAGE) =>
      own(dev.createBuffer({ label, size: Math.ceil(bytes / 16) * 16, usage: usage | B.COPY_DST | B.COPY_SRC }));
    this.ub = new ArrayBuffer((HEAD + 8) * 16);
    this.uf = new Float32Array(this.ub);
    this.ui = new Int32Array(this.ub);
    this.u = buf('seamU', this.ub.byteLength, B.UNIFORM);
    this.cur = new Float32Array(N * 4);
    this.cur2 = new Float32Array(N * 4);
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
    this.pub = buf('seamPub', (HEAD + N * (STRIDE + 1)) * 16);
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
      pass('seamC2', PASSC2(levels), 'rw', [c0, c1]),
      pass('seamC3', PASSC3(levels), 'rrw', [tmp, c1, c2]),
      pass('seamC4', PASSC4(levels), 'rw', [c2, c3]),
      pass('seam2', PASS2(levels), 'rwrwrrr', [tmp, mid, c1, mid2, c3, tr, this.sol2]),
      pass('seam3', PASS3(levels), 'rrrwrr', [this.sol, tmp, mid, this.pub, mid2, this.sol2]),
      pass('seam4', PASS4(levels, clip), 'rrAA', [this.pub, mid, arr(sea.fieldA), arr(sea.fieldB)]),
    ]);
    this.writeHeader(0);
    dev.queue.writeBuffer(this.pub, 0, this.uf, 0, HEAD * 4);
    const self = this;
    this.api = ctx.services.reachSeam = {
      present: true,
      meta,
      buffer: this.pub,
      module: this,
      active: (fr) => (fr ? this.envelope(fr) : this.on),
      filmTime: (fr) => (fr ? this.filmTime(fr) : this.ft),
      wgsl: seamWGSL,
      layoutEntry,
      bindEntry: (binding) => ({ binding, resource: { buffer: self.pub } }),
      configure: (o) => {
        Object.assign(self.cfg, o);
      },
      setEnabled: (v) => {
        self.enabled = !!v;
      },
      sample: (x, z) => self.sample(x, z),
    };
    this.passes = await passes;
    await this.buildSurface();
    try {
      this.unFx = __clearSeaFx(sea, this);
    } catch (e) {
      console.warn('[seam] sea clearing skipped', e);
    }
    try {
      this.unHold = __holdCove(sea, this);
    } catch (e) {
      console.warn('[seam] cove hold skipped', e);
    }
    this.ready = true;
  }
  async buildSurface() {
    const { ctx, dev, sea } = this;
    let code = tap.code,
      res = tap.res;
    if (!code || !res) {
      const q = await this.recover();
      code = code || q.code;
      res = res || q.res;
    }
    if (!code || !res) {
      console.warn('[seam] host surface not reachable; the host sea will follow the solved height without a cut');
      return;
    }
    const built = seamSurface(code, res.length);
    if (!built) {
      console.warn('[seam] host surface anchors missing; no cut');
      return;
    }
    const src = built.code;
    this.built = { patch: built.patch, foam: built.foam };
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    let entries = [];
    const re = /@group\(2\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s*\w+\s*:\s*([\w<>, ]+?)\s*;/g;
    const seen =
      res === tap.res && tap.entries?.length === res.length && tap.entries.every((e, i) => e.binding === i)
        ? tap.entries
        : null;
    if (seen) entries = seen.map((e) => ({ ...e }));
    else
      for (const m of code.matchAll(re)) {
        const binding = +m[1],
          ty = m[3],
          sp_ = (m[2] || '').replace(/\s/g, '');
        const e =
          sp_ === '<uniform>'
            ? { buffer: {} }
            : sp_ === '<storage>' || sp_ === '<storage,read>'
              ? { buffer: { type: 'read-only-storage' } }
              : sp_ === '<storage,read_write>'
                ? { buffer: { type: 'storage' } }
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
    const module = ctx.shader(src, 'seamSurface');
    const pl = ctx.pipelineLayout(ctx.sceneInputLayout, layout, true);
    const make = (entryPoint) =>
      dev.createRenderPipelineAsync({
        label: 'seamSurface',
        layout: pl,
        vertex: {
          module,
          entryPoint,
          buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
        },
        fragment: { module, entryPoint: 'fs', targets: ctx.sceneTargets() },
        depthStencil: ctx.sceneDepth(),
        primitive: { topology: 'triangle-list', cullMode: 'none' },
      });
    const fader = built.back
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
          .then((bp) => makeFade(this, bp))
          .catch((e) => {
            console.warn('[seam] crossfade unavailable', e);
            return null;
          })
      : null;
    try {
      [this.pipe, this.finePipe] = await Promise.all([make('vs'), built.patch ? make('vsSeam') : null]);
    } catch (e) {
      console.warn('[seam] surface variant failed; no cut', e);
      this.pipe = null;
      return;
    }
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
    const G = this.meta.grid;
    const split = (this.split = await makeSplit(dev, sea, [G.x0, G.z0, G.x0 + G.nx * G.cell, G.z0 + G.nz * G.cell]));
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
          p.drawIndexed(self.pn);
        }
      };
      const culled = this.speedWrap?.handles?.cull && !self.ctx.engine.off?.has('speed-ocean-cull');
      if (split && self.cfg.split && !self.noSplit && !culled && this.pick?.length) {
        split.update(this.pick);
        fp.target = p;
        fp.done.length = 0;
        fp.orig = false;
        orig.call(this, fp, fr);
        fp.target = null;
        if (split.near.some((q, l) => q && q[1] && !fp.done[l])) self.noSplit = true;
        p.setPipeline(self.pipe);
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
      this.pipe = self.pipe;
      this.drawBG = self.group;
      try {
        orig.call(this, p, fr);
        fine();
      } finally {
        this.pipe = a;
        this.drawBG = b;
      }
    };
    sea.drawWater.__reach = this;
  }
  buildPatch() {
    const r = this.meta.rect,
      pad = (this.pad = Math.min(this.cfg.pad, this.meta.margin - 8));
    const W = r[2] - r[0] + 2 * pad,
      D = r[3] - r[1] + 2 * pad;
    const s = (this.step = Math.max(1, Math.sqrt((W * D) / 16000)));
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
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const a = k * (nx + 1) + i,
          b = a + 1,
          c = a + nx + 1,
          d = c + 1;
        idx.set((i + k) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b], n);
        n += 6;
      }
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
  readGround() {
    const S = this.ctx.services,
      gh = asmGround(S?.world?.height || S?.stack?.groundHeight);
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
      this.mSpray = muteSpray(ctx, meta, this.strike, cfg.spray, isOn, () => !!this.unHold?.held);
    } catch (e) {
      console.warn('[seam] spray mute failed', e);
    }
    try {
      this.mSurge = await muteSurge(
        ctx,
        meta,
        this.strike,
        cfg.surge,
        isOn,
        cfg.after > 0 ? [(meta.peak ?? 14.5) - 0.8, (meta.peak ?? 14.5) + 1.2] : null,
      );
    } catch (e) {
      console.warn('[seam] surge mute failed', e);
    }
  }
  filmTime(fr) {
    const m = this.meta;
    let t = fr.t - m.simOffset;
    const mid = 0.5 * (m.film0 + m.film1);
    return t + 24 * Math.round((mid - t) / 24);
  }
  envelope(fr) {
    if (!this.ready || !this.enabled || this.ctx.engine.off?.has(OFF) || this.ctx.engine.off?.has('reachliquid'))
      return 0;
    const m = this.meta,
      f = this.cfg.fade;
    if (m.shot && __cragOffset(fr) !== undefined && Math.abs(__cragOffset(fr) - m.simOffset) > 0.05) return 0;
    const t = this.filmTime(fr);
    if (t < m.film0 - 0.05 || t > m.film1 + 0.1) return 0;
    let k = 1;
    if (!m.shot || m.film0 > m.shot[0] + 0.02) k *= ss(m.film0, m.film0 + f, t);
    if (!m.shot || m.film1 < m.shot[1] - 0.1) k *= 1 - ss(m.film1 - f, m.film1, t);
    return k;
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
    return this.ctx.engine.modules.find((m) => {
      if (m === this || m instanceof ReachSeamMute) return false;
      const id = String(m.constructor.id || '') + ' ' + (m.constructor.name || '');
      return /^reach\./i.test(id) && (/surf|mesh|body/i.test(id) || !/white|burst|spray|foam|mist|drop/i.test(id));
    });
  }
  surface() {
    const E = this.ctx.engine,
      m = this.findSurface();
    if (
      !m ||
      E.hidden?.has(m.modId || m.constructor.id) ||
      E.off?.has('reachliquidSurface') ||
      E.off?.has('reachliquid') ||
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
      return self.fader.run(
        () => {
          this.__inFade = !!self.fader.refreshes;
          try {
            return orig.call(this, enc, fr, e);
          } finally {
            this.__inFade = false;
          }
        },
        enc,
        fr,
        e || self.ctx.engine,
      );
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
    const pk = m.peak ?? 14.5,
      af = (this.after = ss(pk + c.afterSpan[0], pk + c.afterSpan[1], this.ft) * c.after);
    const share = c.share * (1 + (c.afterShare - 1) * af);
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
        ...(m.cover || [-1e4, -1e4, 1e4, 1e4]),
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
        c.afterChop * af,
        c.root,
        c.mats,
        c.matLight,
        c.airSpan,
        c.afterChurn * af,
        ...(m.drift || [0, 0]),
        c.afterContrast * af,
        ss(pk + c.afterSpan[0] - 1, pk + c.afterSpan[0] + 0.8, this.ft) * c.after,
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
      const out = P.c < 4 ? this.cur : this.cur2;
      const D = P.data,
        T = P.tmp,
        a = i * P.n,
        b = j * P.n,
        W = P.w;
      for (let k = 0; k < P.n; k++) {
        const p = D[a + k];
        T[k] = (p + (D[b + k] - p) * w) * P.q + P.bias;
      }
      for (let k = 0, o = P.c & 3; k < G.nz; k++) {
        const r = P.az[k] * W,
          v = P.fz[k];
        for (let q = 0; q < G.nx; q++, o += 4) {
          const e = r + P.ax[q],
            u = P.fx[q];
          out[o] = (T[e] * (1 - u) + T[e + 1] * u) * (1 - v) + (T[e + W] * (1 - u) + T[e + W + 1] * u) * v;
        }
      }
    }
  }
  prepare(enc, fr) {
    if (!this.ready) return;
    if (!this.attached) this.attach();
    if (!this.hooked) this.hookSurface();
    const q = this.dev.queue;
    this.on = this.sea.hidden ? 0 : this.envelope(fr);
    this.ft = this.filmTime(fr);
    this.writeHeader(this.on);
    if (this.on <= 0) {
      if (this.was) q.writeBuffer(this.pub, 0, this.uf, 0, HEAD * 4);
      this.was = false;
      return;
    }
    this.was = true;
    this.interpolate(this.ft);
    q.writeBuffer(this.sol, 0, this.cur);
    q.writeBuffer(this.sol2, 0, this.cur2);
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
      const x0 = cl(Math.floor((G.x0 - grow - cx + hf) / sp)),
        z0 = cl(Math.floor((G.z0 - grow - cz + hf) / sp));
      const x1 = cl(Math.ceil((G.x0 + G.nx * G.cell + grow - cx + hf) / sp)),
        z1 = cl(Math.ceil((G.z0 + G.nz * G.cell + grow - cz + hf) / sp));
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
    this.uf.set(
      [
        c.afterHost * this.after,
        c.shoreLevel,
        0,
        Math.min(c.outerMax, this.meta.margin - 3),
        dir[0],
        dir[1],
        c.align,
        c.slope,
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
    if (this.origDraw) {
      if (this.sea.drawWater.__reach === this) this.sea.drawWater = this.origDraw;
      else this.on = 0;
    }
    if (this.hooked) this.hooked.drawVolume = this.origVol;
    this.unHold?.();
    this.unHold = null;
    this.unFx?.();
    this.unFx = null;
    this.fader?.dispose();
    this.mSpray?.undo();
    this.mSurge?.undo();
    this.owned?.forEach((r) => r.destroy());
    if (this.ctx.services.reachSeam === this.api) delete this.ctx.services.reachSeam;
  }
}
export default ReachSeam;

export class ReachSeamMute {
  static id = 'reach.seam.mute';
  static needs = ['reach.seam', 'core.sea', 'surge', 'spray'];
  order = 10.6;
  async init(ctx) {
    const s = ctx.services.reachSeam?.module;
    if (s?.ready && !s.attached) await s.attach();
  }
}

import { gate as __gate } from '../crag.js';
import { TUNE as __T } from '../tune.js';

__gate(ReachSeam, 'reachliquidSeam', async (m, ctx) => {
  const T = __T.seam || {};
  for (const [k, v] of Object.entries(T.cfg || {})) {
    const o = m.cfg || m.look;
    if (o && k in o) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...o[k], ...v } : v;
  }
  for (const [k, v] of Object.entries(T.look || {})) if (m.look && k in m.look) m.look[k] = v;
  for (const [k, v] of Object.entries(T.sheets || {})) if (m.sheets?.look && k in m.sheets.look) m.sheets.look[k] = v;
});
__gate(ReachSeamMute, 'reachliquidSeam');

import { install as __liqMore } from '../liq-more.js';
__liqMore(ReachSeam, { part: 'seam', head: 16 });

import { install as __liqSeam2 } from '../liq-seam2.js';
__liqSeam2(ReachSeam, { part: 'seam', back: 0.5, mesh: true, bounds: true, copies: true, body: true });
