import { unpackAB } from '../../../engine/zstd.js';

import { makeKit, OVER, ADD } from '../../../legacy/kit.js';
import { KNOBS, EVAL, FRONT, ACCUM, MIST, BLUR, COMP } from './shaders.js';
import * as LEAN from './lean.js';

export const LOOK = {
  body: 2.6,
  spray: 1.1,
  mist: 1.0,
  bright: 0.94,
  amb: 3.2,
  key: 3.0,
  skyPow: 1.6,
  floor: 0.5,
  thru: 0.0,
  fwd: 0.4,
  relief: 1.1,
  gloss: 0.35,
  size: 1.0,
  stretch: 1.5,
  streak: 0.6,
  spread: 1.0,
  children: 6,
  schild: 5,
  clump: 1.3,
  depthK: 1.5,
  knee: 1.3,
  sat: 0.4,
  tint: 0.5,
  erode: 1.0,
  msize: 1.0,
  ssize: 1.0,
  sheet: 0.8,
  ao: 1.1,
  debug: 0,
  runClear: 1.0,
  tear: 1.0,
  spill: 1.3,
  puff: 1.0,
  puffA: 0.55,
  range: 0.8,
  fallK: 0.8,
  grain: 1.1,
  soft2: 1.3,
  dark: 0.85,
  fillK: 0.9,
  form: 2.1,
  coreK: 0.88,
  rim: 0.0,
  crisp: 0.6,
  expand: 2.0,
  finger: 0.9,
  sbody: 0.35,
  shade: 0.66,
  fallS: 0.03,
  rootY: 10,
  sfall: 0.05,
  x1: 0.5,
  lone: 0.15,
  fray: 0.25,
  tilt: 0.4,
  coh: 1.2,
  mcap: 0.75,
  mtex: 1.0,
  mbright: 1.05,
  fallA: 1.5,
  xgain: 1.2,
  stray: 0.45,
  mwind: 4.5,
  wide: 1.8,
  pour: 0.8,
  pourS: 1.2,
  pourL: 1.0,
  fallG: 1.8,
  thin: 1.0,
  rag: 0.9,
  bristle: 0.5,
  hold: 0.6,
  merge: 0.4,
  tumble: 0.6,
  fuse: 0.7,
  edge: 1.0,
  even: 0.5,
  churn: 2.0,
  late: 0.5,
  mottle: 0.2,
  disperse: 1.0,
  dispT: 0.6,
  mstretch: 1.0,
  mglow: 1.0,
  driz: 1.2,
  drizS: 1.0,
  join: 1.0,
  mistOff: 0.12,
  lump: 0.6,
  lumpS: 40,
  billow: 1.5,
  bloom: 0.55,
  part: 1.0,
  flat: 0.85,
  tall: 1.0,
  veil: 1.0,
  apart: 0.7,
  apartL: 0.9,
  runOn: 1.0,
  lowLift: 0.5,
  halo: 0.45,
  tieDown: 1.0,
  torn2: 1.2,
  under: 1.3,
  lean: 1.0,
  leanS: 1.0,
  wisp: 1.0,
  armK: 1.0,
};
Object.assign(LOOK, { mist: 0.9 });
const DISP = KNOBS.indexOf('disperse'),
  RUNON = KNOBS.indexOf('runOn');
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
  const out = new Uint32Array(K * 4),
    ext = (M.planes || 10) >= 13,
    dsp = (M.planes || 10) >= 15,
    run = (M.planes || 10) >= 17;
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
      d = 0,
      e = 0,
      g = 0,
      q = 0,
      w = 0,
      ho = 0,
      cl = 0,
      sp = 0;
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
      out[i * 4] = (x | (y << 12) | ((z & 255) << 24)) >>> 0;
      out[i * 4 + 1] = ((z >> 8) | (a << 4) | (b << 9) | (c << 14) | (d << 20)) >>> 0;
      if (ext) {
        e = (e + B[10 * K + i]) & 255;
        g = (g + B[11 * K + i]) & 255;
        q = (q + B[12 * K + i]) & 255;
        if (dsp) {
          w = (w + B[13 * K + i]) & 255;
          ho = (ho + B[14 * K + i]) & 255;
          if (run) {
            cl = (cl + B[15 * K + i]) & 255;
            sp = (sp + B[16 * K + i]) & 255;
          }
          out[i * 4 + 3] = ho | (cl << 8) | (sp << 16);
        }
        out[i * 4 + 2] = (e | (g << 8) | (q << 16) | (w << 24)) >>> 0;
      } else out[i * 4 + 2] = 40 << 8;
    }
  }
  return { M, H, keys: out };
}

export class LiquidBurst {
  static id = 'liquid.burst';
  static needs = ['liquid.seam', 'volume'];
  order = 22.2;
  isParticles = true;
  enabled = true;
  async init(ctx) {
    this.ctx = ctx;
    this.look = { ...LOOK };
    const kit = (this.kit = makeKit(ctx));
    const seam = (this.seam = ctx.services?.seam?.present ? ctx.services.seam : null);
    const F = 'rgba16float',
      add = { format: F, blend: ADD },
      st = { topology: 'triangle-strip' };
    const Le = kit.layout(['u', 'r', 'r', 'w', 't3', 'r']);
    this.Lf = kit.layout(['u', 'r']);
    this.La = kit.layout(['u', 'r', 't2']);
    this.Lb = kit.layout(['u', 't2']);
    this.Lc = kit.layout(['u', 't2', 't2', 't2', 't2', 't2']);
    const sc0 = seam ? seam.wgsl(1, 5) + '\n' : NOSEAM;
    let X = null;
    if (!ctx.engine.off?.has('speedBurst') && __speedBurstKeep()) {
      try {
        X = LEAN.start(this, ctx, kit, sc0, MAXB, ADD, OVER);
      } catch (e) {
        console.warn('[liquid.burst] lean path unavailable:', e);
      }
    }
    const all = (X) => {
      const FB = X ? X.F1 : F,
        no = (f) => (X ? null : f());
      return Promise.all([
        no(() => kit.compute('lbEval', sc0 + kit.fogWGSL(1, 4) + EVAL, Le, true)),
        no(() => kit.render('lbFront', FRONT, this.Lf, [{ format: F, blend: MAXB }], st)),
        no(() => kit.render('lbAcc', ACCUM, this.La, [add, add, add], st)),
        no(() => kit.render('lbMist', MIST, this.La, [add], st)),
        kit.render('lbBx', BLUR(1, 0), this.Lb, [{ format: FB }]),
        kit.render('lbBy', BLUR(0, 1), this.Lb, [{ format: FB }]),
        no(() => kit.render('lbComp', COMP, this.Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }])),
        X ? X.p : null,
      ]);
    };
    const data = load(ctx.options.burstFile || 'liquid-burst.bin');
    data.catch(() => {});
    let got;
    if (X) {
      try {
        got = await all(X);
      } catch (e) {
        console.warn('[liquid.burst] lean path unavailable:', e);
        X = null;
      }
    }
    const [pe, pf, pa, pm, bx, by, pc] = got || (await all(null)),
      d = await data;
    Object.assign(this, { pe, pf, pa, pm, bx, by, pc, m: d.M });
    const G = d.M.gains || {},
      L = this.look;
    L.body *= G.dens ?? 1;
    L.spray *= G.dens ?? 1;
    L.mist *= G.mistK ?? 1;
    L.pour *= G.pourG ?? 1;
    L.spread *= G.spreadK ?? 1;
    L.mist *= (d.M.budget?.mistExt ?? 60) / 60;
    for (const k of ['xgain', 'disperse', 'runClear']) if (G[k] !== undefined) L[k] = G[k];
    const nv = 4 + KNOBS.length / 4;
    this.ub = kit.uniform(nv * 16);
    this.uf = new Float32Array(nv * 4);
    this.uu = new Uint32Array(this.uf.buffer);
    const hb = kit.buffer(d.H),
      kb = kit.buffer(d.keys);
    this.nodes = kit.buffer(d.M.nT * 96);
    this.ge = kit.group(Le, [this.ub, hb, kb, this.nodes, kit.fogView, seam ? seam.buffer : hb]);
    this.gf = kit.group(this.Lf, [this.ub, this.nodes]);
    (ctx.services.liquid ||= {}).burst = this;
    ctx.services.liquid.gain = globalThis.keysLiquidGain ||= { mist: 1, runoff: 1 };
    if (X) {
      await LEAN.finish(this, X, hb, kb);
      this.lean = X;
    }
    if (ctx.engine.width) this.resize(ctx.engine.width, ctx.engine.height);
  }
  resize(w, h) {
    if (!this.nodes || (this.w === w && this.h === h)) return;
    this.w = w;
    this.h = h;
    this.tex?.forEach((t) => t.destroy());
    const hw = [Math.ceil(w / 2), Math.ceil(h / 2)];
    const X = this.lean,
      fm = X ? ['rgba16float', X.F2, 'rgba16float', X.F1, X.F1, 'rgba16float'] : [];
    this.tex = [[w, h], [w, h], X ? [1, 1] : [w, h], hw, hw, hw].map((size, i) =>
      this.kit.dev.createTexture({
        size,
        format: fm[i] || 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const v = (this.v = this.tex.map((t) => t.createView())),
      k = this.kit;
    this.ga = k.group(this.La, [this.ub, this.nodes, v[3]]);
    this.gx = k.group(this.Lb, [this.ub, v[3]]);
    this.gy = k.group(this.Lb, [this.ub, v[4]]);
    this.gc = k.group(this.Lc, [this.ub, v[0], v[1], v[2], v[3], v[5]]);
    X?.resize(w, h);
  }
  drawVolume(enc, fr, engine) {
    if (!this.v || !this.enabled || engine.off?.has('liquid') || engine.off?.has('liquidBurst')) return;
    const m = this.m,
      K = this.look,
      v = this.v;
    if (fr.shot?.id && fr.shot.id !== 'cove') return;
    let t = fr.t - m.simOffset - m.film0;
    const len = (m.nKeys - 1) * m.kdt;
    t -= 24 * Math.round((t - len / 2) / 24);
    if (t > len && t < len + 2) t = len;
    if (t < 0 || t > len) return;
    const V = fr.frame.views,
      c = [-8, 22, -12];
    const zc =
      (c[0] - V.camPos[0]) * V.camFwd[0] + (c[1] - V.camPos[1]) * V.camFwd[1] + (c[2] - V.camPos[2]) * V.camFwd[2];
    const ch = Math.min(16, Math.max(3, Math.round(K.children))),
      sc = Math.min(12, Math.max(2, Math.round(K.schild)));
    this.uf.set([
      ...m.lo,
      m.qs,
      Math.min(t / m.kdt, m.nKeys - 1.001),
      m.kdt,
      m.hs,
      t,
      Math.max(zc, 0) + 60,
      m.mass,
      this.seam ? 1 : 0,
      1,
    ]);
    this.uu.set([m.nT, m.nB, m.nS, (ch & 255) | (sc << 8)], 12);
    KNOBS.forEach((k, i) => (this.uf[16 + i] = K[k]));
    {
      const g = (globalThis.keysLiquidGain ||= { mist: 1, runoff: 1 });
      this.uf[16 + DISP] *= g.mist;
      this.uf[16 + RUNON] *= g.runoff;
    }
    if (engine.off?.has('liquidMist') || engine.off?.has('liquid')) this.uf[16 + DISP] = 0;
    if (engine.off?.has('liquidRunoff')) this.uf[16 + RUNON] = 0;
    this.kit.dev.queue.writeBuffer(this.ub, 0, this.uf);
    if (this.lean) return this.lean.draw(enc, engine);
    let p = this.kit.computePass(enc);
    p.setPipeline(this.pe);
    p.setBindGroup(1, this.ge);
    p.dispatchWorkgroups(Math.ceil(m.nT / 64));
    p.end();
    const bx_ = m.box,
      sb = bx_ ? screenBox(V.viewProj, [bx_[0], -12, bx_[1]], [bx_[2] + 80, 62, bx_[3] + 40], 16) : null;
    if (sb && (sb[2] <= sb[0] || sb[3] <= sb[1])) return;
    const pass = (views, pipe, grp, a, b = 1, clear = true) => {
      const q = this.kit.renderPass(enc, views, clear);
      if (sb) {
        const tx = this.tex[v.indexOf(views[0])];
        q.setScissorRect(...scissor(sb, tx ? tx.width : this.w, tx ? tx.height : this.h, 12));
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
    pass([engine.views.color], this.pc, this.gc, 3, 1, false);
  }
  dispose() {
    this.lean?.free();
    this.tex?.forEach((t) => t.destroy());
    this.kit?.dispose();
  }
}

function screenBox(M, lo, hi, pad = 0) {
  if (!M) return null;
  let x0 = 1,
    y0 = 1,
    x1 = 0,
    y1 = 0;
  for (let c = 0; c < 8; c++) {
    const x = c & 1 ? hi[0] + pad : lo[0] - pad,
      y = c & 2 ? hi[1] + pad : lo[1] - pad,
      z = c & 4 ? hi[2] + pad : lo[2] - pad;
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

function scissor(b, w, h, grow = 0) {
  if (!b) return [0, 0, w, h];
  const x = Math.max(0, Math.min(w - 1, Math.floor(b[0] * w) - grow)),
    y = Math.max(0, Math.min(h - 1, Math.floor(b[1] * h) - grow));
  return [
    x,
    y,
    Math.max(1, Math.min(w, Math.ceil(b[2] * w) + grow) - x),
    Math.max(1, Math.min(h, Math.ceil(b[3] * h) + grow) - y),
  ];
}

import { install as __speedBurst, keepOwn as __speedBurstKeep } from './liq-splat.js';
__speedBurst(LiquidBurst);
