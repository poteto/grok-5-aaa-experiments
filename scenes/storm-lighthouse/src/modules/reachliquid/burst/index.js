import { unpackAB } from '../../../engine/zstd.js';
import { cragOffset as __cragOffset, cragFilm as __cragFilm } from '../crag.js';

import { makeKit, OVER, ADD } from '../../../legacy/kit.js';
import { KNOBS, EVAL, FRONT, ACCUM, MIST, BLUR, COMP } from './shaders.js';
import { MLOOK, loadMist, MistEnd } from './mist.js';

export const LOOK = {
  body: 1.9,
  spray: 1.15,
  mist: 0.5,
  bright: 1.0,
  amb: 3.2,
  key: 3.0,
  skyPow: 1.4,
  floor: 0.42,
  thru: 0.0,
  fwd: 0.4,
  relief: 1.1,
  gloss: 0.35,
  size: 1.0,
  stretch: 1.0,
  streak: 0.6,
  spread: 1.1,
  children: 8,
  schild: 5,
  clump: 1.3,
  depthK: 2.0,
  knee: 1.4,
  sat: 0.4,
  tint: 0.5,
  erode: 1.0,
  msize: 1.2,
  ssize: 1.0,
  sheet: 0.8,
  ao: 1.1,
  debug: 0,
  soft: 1.0,
  tear: 1.0,
  top: 70,
  puff: 1.0,
  puffA: 0.5,
  range: 0.8,
  fallK: 1.3,
  grain: 1.1,
  soft2: 1.3,
  dark: 0.7,
  fillK: 0.7,
  form: 1.5,
  coreK: 0.88,
  rim: 0.0,
  crisp: 0.45,
  expand: 1.15,
  finger: 1.0,
  sbody: 0.3,
  shade: 0.62,
  fallS: 0.06,
  rootY: 10,
  sfall: 0.08,
  x1: 0,
};
const MAXB = {
  color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
  alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
};
const NOSEAM =
  'fn seamPlace(p: vec3f) -> vec3f { return p; }\nfn seamSolvedHeight(xz: vec2f) -> f32 { return -100.0; }\n';

async function load(file) {
  const res = await fetch(new URL('../../../../assets/' + file, import.meta.url));
  if (!res.ok) throw new Error('missing ' + file);
  let raw = await res.arrayBuffer();
  const h = new Uint8Array(raw, 0, 2);
  raw = await unpackAB(raw);
  const n = new Uint32Array(raw, 0, 1)[0],
    M = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const H = new Uint32Array(raw, 4 + n, M.nT * 8),
    B = new Uint8Array(raw, 4 + n + M.nT * 32),
    K = M.nK;
  const out = new Uint32Array(K * 2);
  for (let t = 0; t < M.nT; t++) {
    const off = H[t * 8],
      len = (H[t * 8 + 1] >> 12) & 4095;
    let x1 = 0,
      y1 = 0,
      z1 = 0,
      x2 = 0,
      y2 = 0,
      z2 = 0,
      a = 0,
      b = 0,
      c = 0,
      d = 0;
    for (let j = 0; j < len; j++) {
      const i = off + j;
      let zx = B[i] | (B[K + i] << 8),
        zy = B[2 * K + i] | (B[3 * K + i] << 8),
        zz = B[4 * K + i] | (B[5 * K + i] << 8);
      zx = (zx >>> 1) ^ -(zx & 1);
      zy = (zy >>> 1) ^ -(zy & 1);
      zz = (zz >>> 1) ^ -(zz & 1);
      const x = (j === 0 ? 0 : j === 1 ? x1 : 2 * x1 - x2) + zx,
        y = (j === 0 ? 0 : j === 1 ? y1 : 2 * y1 - y2) + zy,
        z = (j === 0 ? 0 : j === 1 ? z1 : 2 * z1 - z2) + zz;
      x2 = x1;
      y2 = y1;
      z2 = z1;
      x1 = x;
      y1 = y;
      z1 = z;
      a = (a + B[6 * K + i]) & 255;
      b = (b + B[7 * K + i]) & 255;
      c = (c + B[8 * K + i]) & 255;
      d = (d + B[9 * K + i]) & 255;
      out[i * 2] = (x | (y << 12) | ((z & 255) << 24)) >>> 0;
      out[i * 2 + 1] = ((z >> 8) | (a << 4) | (b << 9) | (c << 14) | (d << 20)) >>> 0;
    }
  }
  return { M, H, keys: out };
}

export class ReachBurst {
  static id = 'reach.burst';
  static needs = ['reach.seam', 'volume'];
  order = 22.22;
  isParticles = true;
  enabled = true;
  async init(ctx) {
    this.ctx = ctx;
    this.look = { ...LOOK, ...MLOOK };
    const kit = (this.kit = makeKit(ctx));
    const seam = (this.seam = ctx.services?.reachSeam?.present ? ctx.services.reachSeam : null);
    const F = 'rgba16float',
      add = { format: F, blend: ADD },
      st = { topology: 'triangle-strip' };
    const Le = kit.layout(['u', 'r', 'r', 'w', 't3', 'r', 'r']);
    this.Lf = kit.layout(['u', 'r']);
    this.La = kit.layout(['u', 'r', 't2']);
    this.Lb = kit.layout(['u', 't2']);
    this.Lc = kit.layout(['u', 't2', 't2', 't2', 't2', 't2', 't2', 't2']);
    const [pe, pf, pa, pm, bx, by, pc, d, md] = await Promise.all([
      kit.compute('lbEval', (seam ? seam.wgsl(1, 5) + '\n' : NOSEAM) + kit.fogWGSL(1, 4) + EVAL, Le, true),
      kit.render('lbFront', FRONT, this.Lf, [{ format: F, blend: MAXB }], st),
      kit.render('lbAcc', ACCUM, this.La, [add, add, add], st),
      kit.render('lbMist', MIST, this.La, [add], st),
      kit.render('lbBx', BLUR(1, 0), this.Lb, [{ format: F }]),
      kit.render('lbBy', BLUR(0, 1), this.Lb, [{ format: F }]),
      kit.render('lbComp', COMP, this.Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
      load(ctx.options.burstFile || 'reachliquid-burst.bin'),
      loadMist((ctx.options.burstFile || 'reachliquid-burst.bin').replace(/\.bin$/, '-mist.bin')).catch(() => null),
    ]);
    Object.assign(this, { pe, pf, pa, pm, bx, by, pc, m: d.M });
    if (md && md.M.nT === d.M.nT) {
      this.end = new MistEnd(this, md);
      await this.end.init(ADD);
      this.warmTimes = [d.M.film0 - 10 + md.M.tPeak + 1.5];
    }
    const nv = 4 + KNOBS.length / 4;
    this.ub = kit.uniform(nv * 16);
    this.uf = new Float32Array(nv * 4);
    this.uu = new Uint32Array(this.uf.buffer);
    const hb = kit.buffer(d.H),
      kb = kit.buffer(d.keys);
    this.nodes = kit.buffer(d.M.nT * 96);
    this.ge = kit.group(Le, [
      this.ub,
      hb,
      kb,
      this.nodes,
      kit.fogView,
      seam ? seam.buffer : hb,
      this.end ? this.end.sched : hb,
    ]);
    this.gf = kit.group(this.Lf, [this.ub, this.nodes]);
    (ctx.services.reachliquid ||= {}).burst = this;
    if (ctx.engine.width) this.resize(ctx.engine.width, ctx.engine.height);
  }
  resize(w, h) {
    if (!this.nodes || (this.w === w && this.h === h)) return;
    this.w = w;
    this.h = h;
    this.tex?.forEach((t) => t.destroy());
    const hw = [Math.ceil(w / 2), Math.ceil(h / 2)];
    this.tex = [[w, h], [w, h], [w, h], hw, hw, hw].map((size) =>
      this.kit.dev.createTexture({
        size,
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const v = (this.v = this.tex.map((t) => t.createView())),
      k = this.kit;
    this.ga = k.group(this.La, [this.ub, this.nodes, v[3]]);
    this.gx = k.group(this.Lb, [this.ub, v[3]]);
    this.gy = k.group(this.Lb, [this.ub, v[4]]);
    const ev = this.end ? this.end.resize(w, h) : [v[5], v[5]];
    this.gc = k.group(this.Lc, [this.ub, v[0], v[1], v[2], v[3], v[5], ev[0], ev[1]]);
  }
  drawVolume(enc, fr, engine) {
    if (!this.v || !this.enabled || engine.off?.has('reachliquid') || engine.off?.has('reachliquidBurst')) return;
    const m = this.m,
      K = this.look,
      v = this.v;
    if (__cragOffset(fr) !== undefined && Math.abs(__cragOffset(fr) - m.simOffset) > 0.05) return;
    let t = fr.t - m.simOffset - m.film0;
    const len = (m.nKeys - 1) * m.kdt;
    t -= 24 * Math.round((t - len / 2) / 24);
    const end = this.end && !engine.off?.has('reachliquidMist') ? this.end : null;
    if (t < 0 || t > (end ? end.M.tStop : len)) return;
    const V = fr.frame.views,
      c = [-20, 22, -8];
    const zc =
      (c[0] - V.camPos[0]) * V.camFwd[0] + (c[1] - V.camPos[1]) * V.camFwd[1] + (c[2] - V.camPos[2]) * V.camFwd[2];
    const ch = Math.max(1, Math.round(K.children)),
      sc = Math.max(1, Math.round(K.schild));
    this.uf.set([
      ...m.lo,
      m.qs,
      Math.min(t / m.kdt, m.nKeys - 1.001),
      m.kdt,
      end ? end.M.tPeak : m.hs,
      t,
      Math.max(zc, 0) + 60,
      m.mass,
      this.seam ? 1 : 0,
      Math.min(1, (len - t) / 0.4 + (m.film0 + len > 16.1 ? 1 : 0)),
    ]);
    this.uu.set([m.nT, m.nB, m.nS, (ch & 255) | (sc << 8)], 12);
    KNOBS.forEach((k, i) => (this.uf[16 + i] = K[k]));
    if (end) {
      end.noVol = !!engine.off?.has('reachliquidMistVol');
      end.noDrops = !!engine.off?.has('reachliquidMistDrops');
      end.update(t, K);
      this.uf[16 + KNOBS.indexOf('x1')] = end.live ? Math.max(K.endHand, 1e-3) : 0;
    }
    this.kit.dev.queue.writeBuffer(this.ub, 0, this.uf);
    let p = this.kit.computePass(enc);
    p.setPipeline(this.pe);
    p.setBindGroup(1, this.ge);
    p.dispatchWorkgroups(Math.ceil(m.nT / 64));
    p.end();
    const bx_ = __T.box,
      sb = bx_ ? __screenBox(V.viewProj, [bx_[0], -12, bx_[1]], [bx_[2] + 30, 62, bx_[3] + 12], 12) : null;
    let eb = null;
    if (end && end.live) {
      eb = __screenBox(V.viewProj, end.M.vlo, end.M.vhi, 4);
      end.draw(enc, K, eb ? (w, h) => __scissor(eb, w, h, 8) : null);
    }
    if (sb && (sb[2] <= sb[0] || sb[3] <= sb[1])) {
      if (!(end && end.live)) return;
    }
    const pass = (views, pipe, grp, a, b = 1, clear = true) => {
      const q = this.kit.renderPass(enc, views, clear);
      if (sb) {
        const tx = this.tex[v.indexOf(views[0])];
        q.setScissorRect(...__scissor(sb, tx ? tx.width : this.w, tx ? tx.height : this.h, 12));
      }
      q.setPipeline(pipe);
      q.setBindGroup(2, grp);
      q.draw(a, b);
      q.end();
    };
    pass([v[3]], this.pf, this.gf, 4, m.nB + m.nS);
    pass([v[4]], this.bx, this.gx, 3);
    pass([v[3]], this.by, this.gy, 3);
    pass([v[0], v[1], v[2]], this.pa, this.ga, 4, m.nB * ch + m.nS * sc);
    const nm = m.nT - m.nB - m.nS;
    pass([v[5]], this.pm, this.ga, 4, Math.max(nm, 1));
    if (end && end.live) {
      const q = this.kit.renderPass(enc, [engine.views.color], false);
      if (sb && eb)
        q.setScissorRect(
          ...__scissor(
            [Math.min(sb[0], eb[0]), Math.min(sb[1], eb[1]), Math.max(sb[2], eb[2]), Math.max(sb[3], eb[3])],
            this.w,
            this.h,
            12,
          ),
        );
      q.setPipeline(this.pc);
      q.setBindGroup(2, this.gc);
      q.draw(3, 1);
      q.end();
    } else pass([engine.views.color], this.pc, this.gc, 3, 1, false);
  }
  dispose() {
    this.end?.dispose();
    this.tex?.forEach((t) => t.destroy());
    this.kit?.dispose();
  }
}

import { screenBox as __screenBox, scissor as __scissor } from '../crag.js';

import { gate as __gate } from '../crag.js';
import { TUNE as __T } from '../tune.js';

__gate(
  ReachBurst,
  'reachliquidBurst',
  async (m, ctx) => {
    const T = __T.burst || {};
    for (const [k, v] of Object.entries(T.cfg || {})) {
      const o = m.cfg || m.look;
      if (o && k in o) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...o[k], ...v } : v;
    }
    for (const [k, v] of Object.entries(T.look || {})) if (m.look && k in m.look) m.look[k] = v;
    for (const [k, v] of Object.entries(T.sheets || {})) if (m.sheets?.look && k in m.sheets.look) m.sheets.look[k] = v;
  },
  'reachliquidWhite',
);

import { install as __speedBurst, keepOwn as __speedBurstKeep } from './liq-splat.js';
__speedBurst(ReachBurst);
