import { unpackAB } from '../../../engine/zstd.js';

import { makeKit, OVER } from '../../../legacy/kit.js';
import { KNOBS, LIGHT, MARCH, COMP, DROPS } from './shaders.js';

const OFF = 'liquidMist';

export const LOOK = {
  strength: 1.0,
  bright: 0.85,
  amb: 1.9,
  key: 2.3,
  fwd: 0.6,
  g: 0.8,
  shade: 2.2,
  floor: 0.4,
  wisp: 1.3,
  erode: 0.16,
  stretch: 2.4,
  scale: 26,
  warp: 1.3,
  fine: 0.7,
  drops: 0.9,
  dropA: 0.35,
  dropS: 1.0,
  cap: 0.95,
  sat: 0.45,
  knee: 1.5,
  young: 0.7,
  steps: 32,
  lean: 0.4,
  glow: 1.0,
  front: 0.55,
  soft: 3.5,
  depthS: 2.5,
  rem: 0.8,
  res: 2,
  child: 10,
};
Object.assign(LOOK, { strength: 0.5, drops: 0.4, dropA: 0.25, erode: 0.25, wisp: 1.5 });
Object.assign(LOOK, { strength: 0.5, drops: 0.4, dropA: 0.25, erode: 0.25, wisp: 1.5 });

async function load(file) {
  const res = await fetch(new URL('../../../../assets/' + file, import.meta.url));
  if (!res.ok) return null;
  let raw = await res.arrayBuffer();
  const h = new Uint8Array(raw, 0, 2);
  raw = await unpackAB(raw);
  const n = new Uint32Array(raw, 0, 1)[0],
    M = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const D = new Float32Array(raw, 4 + n, M.nD * 12),
    B = new Uint8Array(raw, 4 + n + M.nD * 48);
  const nv = M.dim[0] * M.dim[1] * M.dim[2],
    G = new Uint32Array(nv * M.nK);
  for (let k = 0; k < M.nK; k++) {
    const o = k * nv * 3;
    for (let i = 0; i < nv; i++) {
      const a = B[o + i],
        g = B[o + nv + i],
        d = B[o + 2 * nv + i];
      if (a | g | d) G[k * nv + i] = a | (Math.min(255, g * 4) << 8) | (d << 16);
    }
  }
  return { M, D, G, nv };
}

export class LiquidMist {
  static id = 'liquid.mist';
  static needs = ['volume'];
  order = 22.3;
  isParticles = true;
  enabled = true;
  async init(ctx) {
    this.ctx = ctx;
    this.look = { ...LOOK };
    (ctx.services.liquid ||= {}).mist = this;
    ctx.services.liquid.gain = globalThis.keysLiquidGain ||= { mist: 1, runoff: 1 };
    const kit = (this.kit = makeKit(ctx));
    const d = await load('liquid-mist.bin');
    if (!d) return;
    const C = GPUShaderStage.COMPUTE,
      s3 = { storageTexture: { format: 'rgba16float', access: 'write-only', viewDimension: '3d' } };
    const Ll = kit.dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: C, buffer: {} },
        { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: C, ...s3 },
        { binding: 3, visibility: C, ...s3 },
        { binding: 4, visibility: C, texture: { viewDimension: '3d' } },
      ],
    });
    const Lm = kit.layout(['u', 't3', 't3']),
      Lc = (this.Lc = kit.layout(['u', 't2'])),
      Ld = kit.layout(['u', 'r', 't3']);
    const [pl, pm, pc, pb, pd] = await Promise.all([
      kit.compute('lmLight', kit.fogWGSL(1, 4) + LIGHT, Ll),
      kit.render('lmMarch', MARCH, Lm, [{ format: 'rgba16float' }]),
      kit.render('lmComp', COMP(false), Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
      kit.render('lmCompBack', COMP(true), Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
      kit.render('lmDrops', DROPS, Ld, [{ format: ctx.HDR_FORMAT, blend: OVER }], { topology: 'triangle-strip' }),
    ]);
    Object.assign(this, { pl, pm, pc, pb, pd, m: d.M, nv: d.nv });
    const nvec = 8 + KNOBS.length / 4;
    this.ub = kit.uniform(nvec * 16);
    this.uf = new Float32Array(nvec * 4);
    this.uu = new Uint32Array(this.uf.buffer);
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    const [va, vb] = [0, 1].map(() => kit.texture(d.M.dim, 'rgba16float', usage, { dimension: '3d' }).createView());
    this.gl = kit.group(Ll, [this.ub, kit.buffer(d.G), va, vb, kit.fogView]);
    this.gm = kit.group(Lm, [this.ub, va, vb]);
    this.gd = kit.group(Ld, [this.ub, kit.buffer(d.D), va]);
    const m = d.M,
      ws = Math.hypot(m.wind[0], m.wind[1]) || 1;
    this.uf.set([
      ...m.lo,
      m.vox,
      ...m.dim,
      1 / m.vox,
      0,
      0,
      0,
      0,
      m.sMax,
      m.dMax,
      m.ageMax,
      1,
      m.wind[0],
      m.wind[1],
      m.wind[0] / ws,
      m.wind[1] / ws,
    ]);
    this.uu[28] = d.nv;
    if (ctx.engine.width) this.resize(ctx.engine.width, ctx.engine.height);
  }
  resize(w, h) {
    if (!this.m) return;
    const r = Math.min(4, Math.max(1, Math.round(this.look.res)));
    if (this.w === w && this.h === h && this.r === r) return;
    this.w = w;
    this.h = h;
    this.r = r;
    this.tex?.destroy();
    this.tex = this.kit.dev.createTexture({
      size: [Math.ceil(w / r), Math.ceil(h / r)],
      format: 'rgba16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.view = this.tex.createView();
    this.gc = this.kit.group(this.Lc, [this.ub, this.view]);
  }
  clock(fr) {
    const m = this.m,
      s = fr.shot;
    if (s?.id !== undefined && s.id !== m.shot) return -1;
    const len = (m.nK - 1) * m.kdt;
    let t = fr.t - m.simOffset - m.t0;
    t -= 24 * Math.round((t - len / 2) / 24);
    return t < 0 || t > len ? -1 : t;
  }
  march(enc, fr, engine) {
    if (
      !this.m ||
      !this.enabled ||
      engine.off?.has(OFF) ||
      engine.off?.has('liquid') ||
      engine.off?.has('liquidBurst') ||
      engine.off?.has('liquid')
    )
      return false;
    const K = this.look,
      m = this.m;
    const gk = (globalThis.keysLiquidGain ||= { mist: 1, runoff: 1 }).mist;
    if (!(K.strength * gk > 0)) return false;
    const t = this.clock(fr);
    if (t < 0) return false;
    if (engine.width && (engine.width !== this.w || engine.height !== this.h || Math.round(K.res) !== this.r))
      this.resize(engine.width, engine.height);
    if (!this.view) return false;
    const f = Math.min(t / m.kdt, m.nK - 1.001),
      k0 = Math.floor(f),
      k1 = k0 + 1;
    const b0 = m.boxes[k0],
      b1 = m.boxes[k1];
    if (!b0 && !b1) return false;
    const A = b0 || b1,
      B = b1 || b0,
      pad = m.vox * 1.5;
    const lo = [0, 1, 2].map((i) => Math.min(A[i], B[i]) - pad),
      hi = [0, 1, 2].map((i) => Math.max(A[i + 3], B[i + 3]) + pad);
    const sb = screenBox(fr.frame.views.viewProj, lo, hi) || [0, 0, 1, 1];
    if (sb[2] <= sb[0] || sb[3] <= sb[1]) return false;
    const len = (m.nK - 1) * m.kdt;
    this.uf[8] = f - k0;
    this.uf[9] = t;
    this.uf[10] = m.show?.[0] ?? -10;
    this.uf[11] = m.show?.[1] ?? 1;
    this.uf[15] = Math.min(1, (len - t) / 0.5);
    this.uf.set([...lo, this.r, ...hi, m.ref || 0.075], 20);
    this.uu[29] = k0;
    this.uu[30] = k1;
    this.uu[31] = Math.min(32, Math.max(1, Math.round(K.child)));
    for (let i = 0; i < KNOBS.length; i++) this.uf[32 + i] = K[KNOBS[i]] * (KNOBS[i] === 'strength' ? gk : 1);
    this.kit.dev.queue.writeBuffer(this.ub, 0, this.uf);
    let p = this.kit.computePass(enc);
    p.setPipeline(this.pl);
    p.setBindGroup(1, this.gl);
    p.dispatchWorkgroups(Math.ceil(m.dim[0] / 4), Math.ceil(m.dim[1] / 4), Math.ceil(m.dim[2] / 4));
    p.end();
    p = this.kit.renderPass(enc, [this.view], true);
    p.setScissorRect(...scissor(sb, this.tex.width, this.tex.height, 3));
    p.setPipeline(this.pm);
    p.setBindGroup(2, this.gm);
    p.draw(3);
    p.end();
    this.sc = scissor(sb, this.w, this.h, 4);
    return true;
  }
  drawBack(enc, fr, engine) {
    this.done = fr;
    this.live = this.march(enc, fr, engine);
    if (!this.live || this.look.front >= 1) return;
    const p = this.kit.renderPass(enc, [engine.views.color], false);
    p.setScissorRect(...this.sc);
    p.setPipeline(this.pb);
    p.setBindGroup(2, this.gc);
    p.draw(3);
    p.end();
  }
  drawVolume(enc, fr, engine) {
    if (!this.m) return;
    const live = this.done === fr ? this.live : this.march(enc, fr, engine);
    this.done = null;
    if (!live) return;
    const K = this.look,
      m = this.m;
    const p = this.kit.renderPass(enc, [engine.views.color], false);
    p.setScissorRect(...this.sc);
    p.setPipeline(this.pc);
    p.setBindGroup(2, this.gc);
    p.draw(3);
    if (K.dropA > 0 && m.nD) {
      p.setPipeline(this.pd);
      p.setBindGroup(2, this.gd);
      p.draw(4, m.nD * this.uu[31]);
    }
    p.end();
  }
  dispose() {
    this.tex?.destroy();
    this.kit?.dispose();
  }
}

export class LiquidMistBack {
  static id = 'liquid.mistback';
  static needs = ['liquid.mist'];
  order = 22.1;
  isParticles = true;
  init(ctx) {
    this.mist = ctx.services.liquid?.mist;
  }
  drawVolume(enc, fr, engine) {
    this.mist?.drawBack?.(enc, fr, engine);
  }
}

function screenBox(M, lo, hi) {
  if (!M) return null;
  let x0 = 1,
    y0 = 1,
    x1 = 0,
    y1 = 0;
  for (let c = 0; c < 8; c++) {
    const x = c & 1 ? hi[0] : lo[0],
      y = c & 2 ? hi[1] : lo[1],
      z = c & 4 ? hi[2] : lo[2];
    const w = M[3] * x + M[7] * y + M[11] * z + M[15];
    if (w < 0.5) return null;
    const u = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / w) * 0.5 + 0.5,
      v = 0.5 - ((M[1] * x + M[5] * y + M[9] * z + M[13]) / w) * 0.5;
    x0 = Math.min(x0, u);
    x1 = Math.max(x1, u);
    y0 = Math.min(y0, v);
    y1 = Math.max(y1, v);
  }
  const cl = (v) => Math.min(1, Math.max(0, v));
  return [cl(x0), cl(y0), cl(x1), cl(y1)];
}
function scissor(b, w, h, g) {
  const x = Math.max(0, Math.min(w - 1, Math.floor(b[0] * w) - g)),
    y = Math.max(0, Math.min(h - 1, Math.floor(b[1] * h) - g));
  return [
    x,
    y,
    Math.max(1, Math.min(w, Math.ceil(b[2] * w) + g) - x),
    Math.max(1, Math.min(h, Math.ceil(b[3] * h) + g) - y),
  ];
}
