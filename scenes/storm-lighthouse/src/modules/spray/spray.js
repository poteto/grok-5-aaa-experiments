import { scratchTexture } from '../../engine/scratch.js';

import { makeKit, OVER, ADD } from './kit.js';
import { readRockMap, traceShores, logSea } from './shoreline.js';
import { buildFronts, shapeFronts, agitation, sampleLog, wrap } from './fronts.js';
import { buildGuides, chunkTime, CLS } from './guides.js';
import { speedSpray } from '../speed/spray.js';
import { getSharedGrain } from '../../legacy/grain.js';
import { NODES, SNAP, LIVE, GEN, DRAW_UBER, COMP, DROPS } from './shaders.js';

const HI = 1,
  LO = 4;
import { cueSites } from './cues.js';
import { loadFlow } from '../gale/flow.js';

export class SprayModule {
  static id = 'spray';
  order = 22;
  isParticles = true;
  async init(ctx) {
    await ctx.services.surf?.attach();
    this.surf = ctx.services.surf;
    const ocean = ctx.engine.modules.find((m) => m.constructor.id === 'ocean');
    if (!ocean?.prepare || !ctx.services.stack) return;
    const kit = (this.kit = makeKit(ctx));
    this.speed = speedSpray(ctx, kit, GEN, CLS.GRAIN);
    const Lsnap = kit.layout(['w']),
      Llive = kit.layout(['r', 'r', 'w']),
      Lg = kit.layout(['u', 'r', 'r', 'r', 'w', 't3']),
      Ld = kit.layout(['u', 'r', 't2']);
    this.Lc = kit.layout(['u', 't2', 't2', 't2', 't2', 't3', 't2']);
    const tg = [
      { format: 'rgba16float', blend: ADD },
      { format: 'rgba16float', blend: ADD },
    ];
    const grainP = getSharedGrain(ctx, kit);
    const pipes = Promise.all([
      kit.compute('spraySnap', SNAP, Lsnap, true),
      kit.compute('sprayLive', LIVE, Llive, true),
      kit.compute('sprayGen', GEN, Lg, true),
      kit.render('sprayDraw', DRAW_UBER(HI.toFixed(4), LO.toFixed(4)), Ld, tg, { topology: 'triangle-strip' }),
      kit.render('sprayComp', COMP(kit.fogWGSL(2, 5)), this.Lc, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
    ]);
    const shores = traceShores(await readRockMap(kit));
    if (!shores.count) return;
    const sea = await logSea(ctx, kit, ocean, shores);
    const { fronts, log } = buildFronts(shores, sea);
    this.plan = shapeFronts(fronts, ctx.seed, cueSites(ctx));
    if (this.surf?.all) {
      this.surf.all = this.surf.all.filter((b) => b.far);
      this.surf.look.boil = 0;
    }
    this.agit = agitation(shores, log, fronts);
    for (const g of this.plan.greats) g.seaY = sampleLog(log.near, g.F.loop.base + g.i, g.t + 0.2);
    const G = (this.G = buildGuides(fronts, log, ctx.seed, shores));
    this.speed?.attach(G);
    if (!G.chunks.length) return;
    let pSnap;
    [pSnap, this.pl, this.pg, this.pDraw, this.pc] = await pipes;
    let cap = 0;
    for (let t = 0; t < 24; t += 0.25) {
      let n = 0;
      for (const c of G.chunks) if (chunkTime(c, t) !== null) n += c.n;
      cap = Math.max(cap, n);
    }
    cap = Math.min(Math.ceil(cap * 1.1) + 512, 80000);
    this.active = new Uint32Array(cap);
    this.clock = new Float32Array(G.count * 2);
    this.ub = new ArrayBuffer(176);
    this.uf = new Float32Array(this.ub);
    this.uu = new Uint32Array(this.ub);
    this.u = kit.uniform(176);
    const gb = kit.buffer(G.data),
      lb = kit.buffer(G.count * 16),
      nb = kit.buffer(cap * NODES * 48);
    this.cb = kit.buffer(G.count * 8);
    this.ab = kit.buffer(cap * 4);
    const enc = kit.dev.createCommandEncoder();
    const cp = kit.computePass(enc);
    cp.setPipeline(pSnap);
    cp.setBindGroup(1, kit.group(Lsnap, [gb]));
    cp.dispatchWorkgroups(Math.ceil(G.count / 64));
    cp.end();
    kit.dev.queue.submit([enc.finish()]);
    this.bl = kit.group(Llive, [gb, this.cb, lb]);
    this.bg = kit.group(Lg, [this.u, gb, lb, this.ab, nb, await loadFlow(kit)]);
    this.gv = await grainP;
    this.bd = kit.group(Ld, [this.u, nb, this.gv]);
    const m = shores.loops[0];
    const rx = (Math.max(...m.x) - Math.min(...m.x)) / 2,
      rz = (Math.max(...m.z) - Math.min(...m.z)) / 2;
    this.uf.set([m.cx, m.cz, rx, rz, Math.max(...m.wall) * 0.85, 0, 0, 0], 16);
    this.look = {
      bright: 5.6,
      shade: 0.7,
      keep: 0.2,
      density: 1.5,
      flash: 1.3,
      drift: 1.0,
      key: 2.6,
      foot: 0.8,
      footH: 6.0,
      footLift: 0.95,
      knee: 0.6,
      churn: 0.8,
      fall: 1.0,
      fill: 1.0,
      gale: [0.85, 1.25, 0.6, 0.62, 19, 1, 0.8, 0],
    };
    ctx.services.spray = {
      impacts: this.plan.greats.map((g) => ({ t: g.t, pos: [g.F.loop.x[g.i], 0, g.F.loop.z[g.i]], strength: 1 })),
    };
    this.ready = true;
  }
  resize(w, h) {
    if (!this.ready) return;
    this.tex?.forEach((t) => t.destroy());
    const mk = (s, i) =>
      scratchTexture(this.kit.dev, i % 2, {
        size: [Math.ceil(w / s), Math.ceil(h / s)],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.tex = [HI, HI, LO, LO].map(mk);
    this.v = this.tex.map((t) => t.createView());
    this.bc = this.kit.group(this.Lc, [this.u, ...this.v, this.kit.fogView, this.gv]);
  }
  drawVolume(enc, fr, engine) {
    this.surf?.drawSpray?.(enc, engine);
    if (!this.ready || !this.v) return;
    const G = this.G,
      A = this.active,
      cap = A.length;
    this.clock.fill(-1000);
    let n = 0;
    const on = [];
    for (const c of G.chunks) {
      const a = chunkTime(c, fr.t);
      if (a === null || n + c.n > cap) continue;
      this.clock.fill(a, c.g0 * 2, c.g1 * 2);
      if (c.always) for (let g = c.g0; g < c.g1; g++) this.clock[g * 2 + 1] = sampleLog(this.agit, g - c.g0, fr.t);
      A.set(G.list.subarray(c.h0, c.h1), n);
      n += c.h1 - c.h0;
      on.push(c);
    }
    const nHi = n;
    if (this.speed) n = this.speed.fill(G, A, on, n);
    else
      for (const c of on) {
        A.set(G.list.subarray(c.m0, c.m1), n);
        n += c.m1 - c.m0;
      }
    const nMid = n - nHi;
    for (const c of on) {
      A.set(G.list.subarray(c.l0, c.l1), n);
      n += c.l1 - c.l0;
    }
    if (!n) return;
    const V = fr.frame.views;
    const cz =
      (this.uf[16] - V.camPos[0]) * V.camFwd[0] +
      (15 - V.camPos[1]) * V.camFwd[1] +
      (this.uf[17] - V.camPos[2]) * V.camFwd[2];
    const K = this.look;
    let zc = Math.max(cz - 8, 30),
      zs = 16,
      best = 0;
    this.uf.set([0, 0, 0, 0, 0, 0, 0, 0], 22);
    for (const g of this.plan.greats) {
      const age = wrap(fr.t - g.t + 0.5) - 0.5;
      const span = g.outer
        ? Math.min(6, ...this.plan.greats.filter((o) => o !== g).map((o) => wrap(o.t - 0.5 - g.t)))
        : 6;
      if (age > span) continue;
      const wgt = Math.min(1, (age + 0.5) / 0.8, (span - age) / 1.5);
      const l = g.F.loop,
        px = l.x[g.i] + l.nx[g.i] * 8,
        pz = l.z[g.i] + l.nz[g.i] * 8;
      const gz = (px - V.camPos[0]) * V.camFwd[0] + (20 - V.camPos[1]) * V.camFwd[1] + (pz - V.camPos[2]) * V.camFwd[2];
      if (wgt > best) {
        best = wgt;
        this.uf.set([g.seaY, Math.max(age, 0), px, pz, Math.max(gz, 20), wgt], 22);
      }
      zc += (Math.max(gz, 20) - zc) * wgt;
      zs += (6 - zs) * wgt;
    }
    this.uf.set([zc, zs, K.foot, K.footH], 0);
    this.uf[21] = K.footLift;
    this.uf.set([K.knee, K.churn, K.fall, K.fill], 32);
    this.uf.set(K.gale, 36);
    {
      const z = this.uf[25],
        [a0, len, k] = z > 30 ? [1.6, 1.8, 0.75] : z > -14 ? [2.3, 2.0, 0.75] : [2.2, 2.2, 0.9];
      const x = Math.min(1, Math.max(0, (this.uf[23] - a0) / len));
      this.uf[43] = k * x * x * (3 - 2 * x);
    }
    this.uu.set([nHi, n - nHi, 0, 0], 4);
    this.uf.set(
      [K.bright, K.key, K.shade, K.keep, K.density, engine.off.has('spraylight') ? 0 : 1, K.flash, K.drift],
      8,
    );
    const q = this.kit.dev.queue;
    q.writeBuffer(this.u, 0, this.ub);
    q.writeBuffer(this.cb, 0, this.clock);
    q.writeBuffer(this.ab, 0, A, 0, n);
    let p = this.kit.computePass(enc);
    p.setPipeline(this.pl);
    p.setBindGroup(1, this.bl);
    p.dispatchWorkgroups(Math.ceil(G.count / 64));
    p.setPipeline(this.pg);
    p.setBindGroup(1, this.bg);
    p.dispatchWorkgroups(Math.ceil(n / 64));
    p.end();
    p = this.kit.renderPass(enc, [this.v[0], this.v[1]]);
    p.setPipeline(this.pDraw);
    p.setBindGroup(2, this.bd);
    if (nHi) p.draw(NODES * 2, nHi, 0, 0);
    if (this.speed) this.speed.draw(p, this.pDraw, nMid, nHi);
    else if (nMid) p.draw(4, nMid, 16, nHi);
    if (nMid) p.draw(4, nMid * DROPS, 40, nHi * DROPS);
    p.end();
    p = this.kit.renderPass(enc, [this.v[2], this.v[3]]);
    p.setPipeline(this.pDraw);
    p.setBindGroup(2, this.bd);
    if (n - nHi - nMid > 0) p.draw(4, n - nHi - nMid, 32, nHi + nMid);
    p.end();
    p = this.kit.renderPass(enc, [engine.views.color], false);
    p.setPipeline(this.pc);
    p.setBindGroup(2, this.bc);
    p.draw(3);
    p.end();
  }
  dispose() {
    this.tex?.forEach((t) => t.destroy());
    this.kit?.dispose();
  }
}
