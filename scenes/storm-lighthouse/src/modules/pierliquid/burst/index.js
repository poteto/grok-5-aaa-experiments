import { unpackAB } from '../../../engine/zstd.js';

import { makeKit, OVER, ADD } from '../../../legacy/kit.js';
import { KNOBS, EVAL, WEIGHT, TONE, METER, ACCUM, DOWN, BLUR, MIST, COMP, DROPS, HAZE } from './shaders.js';

export const LOOK = {
  body: 1.8,
  clumpA: 2.2,
  grainA: 1.5,
  fineA: 0.6,
  mid: 0.5,
  con: 1.3,
  bias: 0.0,
  floor: 0.27,
  knee: 0.82,
  key: 0.4,
  fwd: 0.2,
  under: 0.7,
  size: 1.0,
  stretch: 1.0,
  streak: 0.6,
  spread: 1.2,
  children: 5,
  schild: 8,
  clump: 1.0,
  mist: 0.6,
  erode: 1.0,
  msize: 1.3,
  csize: 1.4,
  soft: 0.3,
  debug: 0,
  tear: 1.0,
  fill: 1.0,
  fillA: 0.75,
  fallK: 0.9,
  grain: 1.0,
  root: 0.3,
  tint: 1.0,
  grow: 1.8,
  strand: 0.6,
  gsize: 1.0,
  res: 0.5,
  minpx: 0.7,
  depthK: 1.5,
  lift: 0.3,
  curve: 1.0,
  gopen: 1.5,
  gdrop: 1.5,
  fsize: 1.0,
  self: 0.7,
  cut: 0.75,
  froth: 1.0,
  formR: 1.3,
  fray: 0.5,
  tilt: 0.6,
  gather: 1.0,
  tail: 0.8,
  hue: 0.3,
  lone: 0.7,
  stray: 0.45,
  sheen: 0.35,
  form: 2.6,
  veil: 0.35,
  glint: 0.5,
  crisp: 0.7,
  fallA: 1.1,
  split: 1.4,
  side: 1.0,
  swing: 0.15,
  lean: 0.3,
  adapt: 1.0,
  near: 1.0,
  thick: 0.9,
  halo: 0.05,
  gloss: 0.4,
  rip: 1.0,
  late: 0.8,
  dense: 0.5,
  thin: 1.0,
  thin0: 0.7,
  swell: 2.6,
  relief: 0.4,
  vary: 1.0,
  core: 0.85,
  bump: 0.6,
  coreS: 3.0,
  ending: 1.0,
  eStrand: 0.8,
  eDrop: 0.4,
  eMist: 2.0,
  eGlow: 0.5,
  eWisp: 1.25,
  eSize: 1.4,
  eLit: -0.35,
  eOpen: 1.1,
  flare: 0.8,
  flareH: 8,
  eFront: 0,
  fallS: 0.6,
  eCap: 0.4,
  eCut: 0.04,
  eCon: 0.8,
  eTake: 0.8,
  eGap: 0.8,
  eLow: 0.7,
  eDLit: 0.3,
  elong: 1.0,
  lobeV: 1.0,
  rip2: 1.8,
  fing: 1.3,
  spillK: 0.9,
  eLong: 1.0,
  eSoft: 1.5,
  eWide: 1.0,
  ripS: 0.05,
  ripD: 6,
  eWarp: 0.5,
  eTall: 1.2,
  broad: 1.1,
  lobeL: 0.4,
  keep: 0.25,
  shadeK: 1.1,
};

const MIST_OFF = ['pierliquidMist', ['liq', 'uidMist'].join('')];
const NOSEAM =
  'fn seamPlace(p: vec3f) -> vec3f { return p; }\nfn seamSolvedHeight(xz: vec2f) -> f32 { return -100.0; }\n';

async function load(file) {
  const res = await __pierFetch(new URL('../../../../assets/' + file, import.meta.url));
  if (!res.ok) throw new Error('missing ' + file);
  let raw = await res.arrayBuffer();
  const h = new Uint8Array(raw, 0, 2);
  raw = await unpackAB(raw);
  const n = new Uint32Array(raw, 0, 1)[0],
    M = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  const H = new Uint32Array(raw, 4 + n, M.nT * 8),
    B = new Uint8Array(raw, 4 + n + M.nT * 32),
    K = M.nK;
  const out = new Uint32Array(K * 4);
  const lo = new Int32Array(M.nKeys).fill(M.nB + M.nS),
    hi = new Int32Array(M.nKeys).fill(M.nB);
  const nEM = M.nEM || 0,
    nE = M.nE || 0,
    e0 = M.nT - nEM - nE,
    e1 = M.nT - nEM,
    ext = M.e8 || 0;
  const blo = new Int32Array(M.nKeys).fill(M.nB),
    bhi = new Int32Array(M.nKeys);
  const elo = new Int32Array(M.nKeys).fill(e1),
    ehi = new Int32Array(M.nKeys).fill(e0),
    mlo = new Int32Array(M.nKeys).fill(M.nT),
    mhi = new Int32Array(M.nKeys).fill(e1);
  for (let t = 0; t < M.nT; t++) {
    const off = H[t * 8],
      len = (H[t * 8 + 1] >> 12) & 4095,
      k0 = H[t * 8 + 1] & 4095;
    if (t < M.nB)
      for (let j = 0; j < len && k0 + j < M.nKeys; j++) {
        blo[k0 + j] = Math.min(blo[k0 + j], t);
        bhi[k0 + j] = Math.max(bhi[k0 + j], t + 1);
      }
    if (t >= e0) {
      const L2 = t < e1 ? elo : mlo,
        H2 = t < e1 ? ehi : mhi;
      for (let j = 0; j < len && k0 + j < M.nKeys; j++) {
        L2[k0 + j] = Math.min(L2[k0 + j], t);
        H2[k0 + j] = Math.max(H2[k0 + j], t + 1);
      }
    }
    let hh = 0,
      oo = 0;
    if (t >= M.nB && t < M.nB + M.nS)
      for (let j = 0; j < len && k0 + j < M.nKeys; j++) {
        lo[k0 + j] = Math.min(lo[k0 + j], t);
        hi[k0 + j] = Math.max(hi[k0 + j], t + 1);
      }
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
      f = 0,
      g = 0;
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
      e = (e + B[10 * K + i]) & 255;
      f = (f + B[11 * K + i]) & 255;
      g = (g + B[12 * K + i]) & 255;
      out[i * 4] = (x | (y << 12) | ((z & 255) << 24)) >>> 0;
      if (ext) hh = (hh + B[13 * K + i]) & 255;
      out[i * 4 + 1] = ((z >> 8) | (a << 4) | (b << 9) | (c << 14) | (d << 20) | (hh << 26)) >>> 0;
      if (ext > 1) oo = (oo + B[14 * K + i]) & 255;
      out[i * 4 + 2] = (e | (f << 8) | (g << 16) | (oo << 24)) >>> 0;
    }
  }
  return { M, H, keys: out, lo, hi, blo, bhi, elo, ehi, mlo, mhi, e0 };
}

export class PierBurst {
  static id = 'pier.burst';
  static needs = ['pier.seam', 'volume'];
  order = 22.2;
  isParticles = true;
  enabled = true;
  async init(ctx) {
    this.ctx = ctx;
    this.look = { ...LOOK };
    const kit = (this.kit = makeKit(ctx));
    const seam = (this.seam = ctx.services?.pierSeam?.present ? ctx.services.pierSeam : null);
    const F = 'rgba16float',
      add = { format: F, blend: ADD },
      st = { topology: 'triangle-strip' };
    const Le = kit.layout(['u', 'r', 'r', 'w', 't3', 'r', 'w']),
      Lw = kit.layout(['u', 'w', 'w']),
      Lt = kit.layout(['u', 'w', 'r', 't3']);
    this.pt = await kit.compute('lbT', kit.fogWGSL(1, 3) + TONE, Lt, true);
    this.La = kit.layout(['u', 'r']);
    this.Lc = kit.layout(['u', 't2', 't2', 't2', 't2', 'r', 't3', 't2', 't2']);
    [this.pdrop, this.phaze] = await Promise.all([
      kit.render('lbDrop', DROPS, this.La, [add, add], st),
      kit.render('lbHaze', HAZE, this.La, [add, add], st),
    ]);
    this.Lm = kit.layout(['u', 't2', 't2', 'w']);
    this.met = kit.buffer(16);
    this.pmet = await kit.compute('lbMet', METER, this.Lm);
    this.Ld = kit.layout(['u', 't2', 't2']);
    this.Lb = kit.layout(['u', 't2']);
    const [pw, pd, bx, by] = await Promise.all([
      kit.compute('lbW', WEIGHT, Lw),
      kit.render('lbDown', DOWN, this.Ld, [{ format: F }]),
      kit.render('lbBx', BLUR(1, 0), this.Lb, [{ format: F }]),
      kit.render('lbBy', BLUR(0, 1), this.Lb, [{ format: F }]),
    ]);
    Object.assign(this, { pw, pd, bx, by });
    const [pe, pa, pm, pc, d] = await Promise.all([
      kit.compute('lbEval', (seam ? seam.wgsl(1, 5) + '\n' : NOSEAM) + kit.fogWGSL(1, 4) + EVAL, Le, true),
      kit.render('lbAcc', ACCUM, this.La, [add, add], st),
      kit.render('lbMist', MIST, this.La, [add], st),
      kit.render('lbComp', kit.fogWGSL(2, 6) + COMP, this.Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
      load(ctx.options.burstFile || 'pierliquid-burst.bin'),
    ]);
    Object.assign(this, {
      pe,
      pa,
      pm,
      pc,
      m: d.M,
      slo: d.lo,
      shi: d.hi,
      ed: { blo: d.blo, bhi: d.bhi, elo: d.elo, ehi: d.ehi, mlo: d.mlo, mhi: d.mhi, e0: d.e0 },
    });
    const nv = 10 + KNOBS.length / 4;
    this.ub = kit.uniform(nv * 16);
    this.uf = new Float32Array(nv * 4);
    this.uu = new Uint32Array(this.uf.buffer);
    const hb = kit.buffer(d.H),
      kb = kit.buffer(d.keys);
    this.nodes = kit.buffer(d.M.nT * 112);
    this.front = kit.buffer((240 * 135 * 2 + 4) * 4);
    this.gw = kit.group(Lw, [this.ub, this.nodes, this.front]);
    this.gt = kit.group(Lt, [this.ub, this.nodes, this.front, kit.fogView]);
    this.ge = kit.group(Le, [this.ub, hb, kb, this.nodes, kit.fogView, seam ? seam.buffer : hb, this.front]);
    this.ga = kit.group(this.La, [this.ub, this.nodes]);
    (ctx.services.pierliquid ||= {}).burst = this;
    if (ctx.engine.width) this.resize(ctx.engine.width, ctx.engine.height);
  }
  resize(w, h) {
    const res = this.look?.res || 0.5;
    if (!this.nodes || (this.w === w && this.h === h && this.res === res)) return;
    this.w = w;
    this.h = h;
    this.res = res;
    this.tex?.forEach((t) => t.destroy());
    const hw = [Math.ceil(w * res), Math.ceil(h * res)],
      qw = [Math.ceil(w / 4), Math.ceil(h / 4)];
    const ew = [Math.ceil(w / 8), Math.ceil(h / 8)];
    this.tex = [hw, hw, qw, ew, ew, qw, qw].map((size) =>
      this.kit.dev.createTexture({
        size,
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const v = (this.v = this.tex.map((t) => t.createView()));
    const k = this.kit;
    this.gc = k.group(this.Lc, [this.ub, v[0], v[1], v[2], v[3], this.met, k.fogView, v[5], v[6]]);
    this.gm = k.group(this.Lm, [this.ub, v[0], v[1], this.met]);
    this.gd = k.group(this.Ld, [this.ub, v[0], v[1]]);
    this.gx = k.group(this.Lb, [this.ub, v[3]]);
    this.gy = k.group(this.Lb, [this.ub, v[4]]);
  }
  drawVolume(enc, fr, engine) {
    if (!this.v || !this.enabled || engine.off?.has('pierliquid') || engine.off?.has('pierliquidBurst')) return;
    const m = this.m,
      K = this.look;
    if (K.res !== this.res) this.resize(this.w, this.h);
    const v = this.v;
    const sid = fr.shot?.id;
    if (m.shot && sid !== undefined) {
      if (sid !== m.shot) return;
    } else if (__pierOffset(fr) !== undefined && Math.abs(__pierOffset(fr) - m.simOffset) > 0.05) return;
    let t = fr.t - m.simOffset - m.film0;
    const len = (m.nKeys - 1) * m.kdt;
    t -= 24 * Math.round((t - len / 2) / 24);
    if (t < 0 || t > len) return;
    const V = fr.frame.views,
      c = m.ctr || [-8, 16, -8];
    const zc =
      (c[0] - V.camPos[0]) * V.camFwd[0] + (c[1] - V.camPos[1]) * V.camFwd[1] + (c[2] - V.camPos[2]) * V.camFwd[2];
    const ch = Math.max(3, Math.round(K.children)),
      sc = Math.max(5, Math.round(K.schild * (zc < 90 && K.near > 0 ? 1.5 : 1))),
      rc = 0;
    const kk = Math.min(m.nKeys - 1, Math.floor(t / m.kdt)),
      s0 = this.slo[kk],
      sn = Math.max(0, this.shi[kk] - s0),
      nR = m.nR || 0;
    this.uf.set([
      ...m.lo,
      m.qs,
      Math.min(t / m.kdt, m.nKeys - 1.001),
      m.kdt,
      m.hs,
      t,
      this.w / this.tex[0].width,
      m.mass,
      this.seam ? 1 : 0,
      Math.max(zc, 10),
    ]);
    const E = this.ed,
      endOn = K.ending > 0 && E.e0 < m.nT && !(engine.off && MIST_OFF.some((k) => engine.off.has(k))),
      dc = 10;
    const b0 = E.blo[kk],
      bn = Math.max(0, E.bhi[kk] - b0);
    const d0 = E.elo[kk],
      dn = endOn ? Math.max(0, E.ehi[kk] - d0) : 0,
      h0 = E.mlo[kk],
      hn = endOn ? Math.max(0, E.mhi[kk] - h0) : 0;
    this.uu.set([m.nT, m.nB, m.nS, (ch & 255) | (sc << 8) | (rc << 16), s0, sn, E.e0 - nR, b0], 12);
    this.uu.set([E.e0, d0, h0, dc], 28);
    const wd = m.wind || [0.94, 0.34];
    this.uf.set([wd[0], wd[1], 10.0, this.w / this.tex[5].width], 32);
    this.uf.set([m.mGain || 300, bn, 0, 0], 36);
    const kd = fr.frame.views.keyDir || [-0.19, 0.13, -0.97];
    let hx = kd[0],
      hz = kd[2],
      hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    let fx = V.camFwd[0],
      fz = V.camFwd[2],
      fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;
    const al = hx * fx + hz * fz;
    let sx = hx - fx * al,
      sz = hz - fz * al,
      sl = Math.hypot(sx, sz);
    if (sl < 0.3) {
      sx = fz * 0.3;
      sz = -fx * 0.3;
      sl = 0.3;
    }
    sx /= sl;
    sz /= sl;
    const lx = sx * K.side - fx * K.swing,
      lz = sz * K.side - fz * K.swing,
      ll = Math.hypot(lx, 1, lz);
    this.uf.set([lx / ll, 1 / ll, lz / ll, m.crest ?? 10], 20);
    const P = m.path,
      x = Math.min(t / m.kdt, m.nKeys - 1.001),
      i0 = Math.floor(x) * 4,
      w = x - Math.floor(x);
    for (let c = 0; c < 4; c++) this.uf[24 + c] = P[i0 + c] + (P[i0 + 4 + c] - P[i0 + c]) * w;
    KNOBS.forEach((k, i) => (this.uf[40 + i] = K[k] ?? 0));
    if (!endOn) this.uf[40 + KNOBS.indexOf('ending')] = 0;
    this.kit.dev.queue.writeBuffer(this.ub, 0, this.uf);
    enc.clearBuffer(this.front);
    let p = this.kit.computePass(enc);
    p.setPipeline(this.pe);
    p.setBindGroup(1, this.ge);
    p.dispatchWorkgroups(Math.ceil(m.nT / 64));
    p.setPipeline(this.pw);
    p.setBindGroup(1, this.gw);
    p.dispatchWorkgroups(Math.ceil(m.nT / 64));
    p.setPipeline(this.pt);
    p.setBindGroup(1, this.gt);
    p.dispatchWorkgroups(Math.ceil(m.nT / 64));
    p.end();
    const pass = (views, pipe, grp, a, b = 1, clear = true) => {
      const q = this.kit.renderPass(enc, views, clear);
      q.setPipeline(pipe);
      q.setBindGroup(2, grp);
      q.draw(a, b);
      q.end();
    };
    {
      const q = this.kit.renderPass(enc, [v[0], v[1]], true);
      q.setBindGroup(2, this.ga);
      q.setPipeline(this.pa);
      q.draw(4, bn * ch + sn * sc);
      if (dn > 0) {
        q.setPipeline(this.pdrop);
        q.draw(4, dn * dc);
      }
      q.end();
    }
    if (endOn) pass([v[5], v[6]], this.phaze, this.ga, 4, hn * 2);
    pass([v[3]], this.pd, this.gd, 3);
    pass([v[4]], this.bx, this.gx, 3);
    pass([v[3]], this.by, this.gy, 3);
    const nm = E.e0 - m.nB - m.nS - nR;
    pass([v[2]], this.pm, this.ga, 4, Math.max(nm, 1));
    p = this.kit.computePass(enc);
    p.setPipeline(this.pmet);
    p.setBindGroup(1, this.gm);
    p.dispatchWorkgroups(1);
    p.end();
    pass([engine.views.color], this.pc, this.gc, 3, 1, false);
  }
  dispose() {
    this.tex?.forEach((t) => t.destroy());
    this.kit?.dispose();
  }
}

import { gate as __pierGate } from '../pier.js';
import { pierAfter as __pierAfter, pierSurgeLoad as __pierSurgeLoad } from '../hooks.js';
export const __pierMod0 = __pierGate(
  PierBurst,
  { part: 'burst', off: 'pierliquidBurst', alias: 'pierliquidWhite', own: true, n: 0 },
  (m, ctx) => __pierAfter(m, ctx, 'burst'),
  __pierSurgeLoad,
);

import { pierFetch as __pierFetch, pierOffset as __pierOffset } from '../pier.js';

Object.assign(LOOK, {
  eMist: 2,
  eCut: 0.08,
  eGap: 1,
  eWarp: 0.8,
  eWide: 2.2,
  eSize: 1.8,
  eSoft: 2.2,
  eLong: 1.25,
  eLow: 0.5,
});

import { install as __speedBurst, keepOwn as __speedBurstKeep } from './liq-splat.js';
__speedBurst(PierBurst);

import { install as __liqSeam2 } from '../liq-seam2.js';
__liqSeam2(PierBurst, { part: 'haze', pipe: 'phaze', group: 'ga', at: 5, count: 'nEM' }, HAZE);
