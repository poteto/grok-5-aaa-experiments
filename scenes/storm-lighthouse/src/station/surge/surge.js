import { scratchTexture } from '../../engine/scratch.js';
import { cached as __slCached } from '../../engine/speed-load-cache.js';
import { hookSurge as __hookSurge } from '../../modules/reachliquid/hooks.js';

import { makeKit, OVER, ADD } from '../../legacy/kit.js';
import { getSharedGrain } from '../../legacy/grain.js';
import { half } from '../../modules/world/util.js';
import {
  readSea,
  logEarly,
  impactsOf,
  reinforce,
  washOf,
  landingsOf,
  CLOCK,
  gateReach,
  cycleImpacts,
  cycleLandings,
} from './seain.js';
import { buildCollars, createCollar } from './collar.js';
import { apron, drainTrail } from './outfalls.js';
import { shareFlood } from './share.js';
import { buildDomain, findSites, assignSites, driveSites, blur, builtMask } from './coast.js';
import { solve, FPS, NF } from './solve.js';
import { buildParcels, STRIDE } from './parcels.js';
import * as S from './shaders.js';
import { buildSheets, SFPS, NS } from './sheets.js';
import * as VW from './volume.wgsl.js';
import { seamSurge as liquidSeamSurge } from '../../modules/liquid/seam/hook.js';
import * as ST from './strands.wgsl.js';
import { speedSurge } from '../../modules/speed/surge.js';

const K = 12;
const toHalf = (a) => (typeof Float16Array !== 'undefined' ? new Float16Array(a) : Uint16Array.from(a, half));

function solveInWorker(D, sites, spouts, opts) {
  if (typeof Worker !== 'function') return Promise.resolve(solve(D, sites, spouts, opts));
  return new Promise((res) => {
    let w,
      done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      try {
        w?.terminate();
      } catch {}
      res(v);
    };
    try {
      w = new Worker(new URL('./solve-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => finish(e.data?.R || solve(D, sites, spouts, opts));
      w.onerror = () => finish(solve(D, sites, spouts, opts));
      const plainD = {};
      for (const k in D) if (typeof D[k] !== 'function') plainD[k] = D[k];
      w.postMessage({ D: plainD, sites, spouts, opts });
    } catch {
      finish(solve(D, sites, spouts, opts));
    }
  });
}

const prestarted = new WeakMap();
const inputsOf = (imps, land) => JSON.stringify([imps, land]);
export function prestartSurgeSolve(ctx) {
  if (!ctx?.engine || prestarted.has(ctx.engine)) return;
  const st = ctx.services?.station;
  const ocean = ctx.engine.modules?.find((m) => m.constructor?.id === 'ocean');
  if (
    !st?.ground?.data ||
    !ocean?.prepare ||
    !ocean.clipP ||
    ctx.services.sea ||
    ctx.services.impacts ||
    ctx.services.effects?.landings
  )
    return;
  const kit = makeKit(ctx);
  logEarly(ctx, kit, ocean);
  const wsc =
    Number.isFinite(+ctx.options?.waveScale) && +ctx.options.waveScale > 0
      ? Math.min(2, Math.max(0.3, +ctx.options.waveScale))
      : 1;
  const seaP = readSea(ctx, kit, true);
  const job = seaP
    .then((sea) => {
      if (!sea?.at) return null;
      const D = buildDomain(st.ground, st.top);
      builtMask(D, st.world);
      const sites = findSites(D, st.world?.emitters || [], ctx.seed);
      if (!sites.length) return null;
      const imps = impactsOf(ctx);
      assignSites(D, sites);
      driveSites(sites, sea);
      gateReach(sites);
      reinforce(sites, cycleImpacts(imps), wsc);
      D.wash = washOf(imps).map((e) => ({ ...e, s: e.s * wsc }));
      const opts = { landings: landingsOf(ctx), falls: cycleLandings().map((e) => ({ ...e, dose: e.dose * wsc })) };
      return solveInWorker(D, sites, [], opts).then((R) => ({
        D,
        sites,
        sea,
        R,
        wsc,
        key: inputsOf(imps, opts.landings),
      }));
    })
    .catch(() => null);
  prestarted.set(ctx.engine, job);
}

export class SurgeModule {
  static id = 'surge';
  static needs = ['stack', 'core.sea', 'physics', 'volume'];
  order = 20.5;
  isParticles = true;
  enabled = true;
  async init(ctx) {
    try {
      await this.load(ctx);
    } catch (e) {
      console.warn('[surge] landed water disabled:', e);
      this.ready = false;
    }
  }
  async load(ctx) {
    this.ctx = ctx;
    const st = (this.station = ctx.services.station);
    if (!st?.ground?.data) return;
    ctx.services.surge = this;
    const t0 = performance.now(),
      lod = ctx.options.lod ?? 1;
    const kit = (this.kit = makeKit(ctx)),
      dev = kit.dev;
    this.speed = speedSurge(ctx, kit);
    this.keep = Math.min(1, Math.max(0.3, lod));
    this.look = { bright: 1.15, dens: 1.0, film: 1.0, mist: 1.0, green: 0.5, relief: 1.0, falls: 1.0, throws: 1 };
    const preJob = prestarted.get(ctx.engine);
    if (preJob) prestarted.delete(ctx.engine);
    const sea = await readSea(ctx, kit);
    if (!sea) return;
    const D = (this.D = buildDomain(st.ground, st.top));
    builtMask(D, st.world);
    const em = st.world?.emitters || [];
    const sites = (this.sites = findSites(D, em, ctx.seed));
    if (!sites.length) return;
    const wsc =
      Number.isFinite(+ctx.options.waveScale) && +ctx.options.waveScale > 0
        ? Math.min(2, Math.max(0.3, +ctx.options.waveScale))
        : 1;
    assignSites(D, sites);
    driveSites(sites, sea);
    gateReach(sites);
    reinforce(sites, cycleImpacts(impactsOf(ctx)), wsc);
    D.wash = washOf(impactsOf(ctx)).map((e) => ({ ...e, s: e.s * wsc }));
    const spouts = (this.spouts = []);
    const t1 = performance.now();
    let bx0 = 1e9,
      bx1 = -1e9,
      bz0 = 1e9,
      bz1 = -1e9;
    for (const s of sites)
      if (s.shelves.some((h) => h.lip > 4 && h.lip < s.maxReach)) {
        bx0 = Math.min(bx0, s.x);
        bx1 = Math.max(bx1, s.x);
        bz0 = Math.min(bz0, s.z);
        bz1 = Math.max(bz1, s.z);
      }
    if (bx0 > bx1) {
      bx0 = bz0 = 0;
      bx1 = bz1 = 10;
    }
    bx0 -= 6;
    bz0 -= 6;
    bx1 += 6;
    bz1 += 6;
    const on = (v) => 4 * Math.ceil(v / 4);
    const vs = Math.max(0.55, Math.cbrt(((bx1 - bx0) * (bz1 - bz0) * 30) / (1.6e6 * Math.max(0.35, lod))));
    const V = (this.V = { s: vs, o: [bx0, -8, bz0], n: [on((bx1 - bx0) / vs), on(32 / vs), on((bz1 - bz0) / vs)] });
    const W = S.UBI(D, V),
      C_ = GPUShaderStage.COMPUTE,
      VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const lay = (kinds, vis = C_) =>
      dev.createBindGroupLayout({
        entries: kinds.map((q, binding) => ({
          binding,
          visibility: vis,
          ...{
            u: { buffer: {} },
            r: { buffer: { type: 'read-only-storage' } },
            w: { buffer: { type: 'storage' } },
            t2: { texture: {} },
            t3: { texture: { viewDimension: '3d' } },
            s2: { storageTexture: { format: 'rgba16float' } },
            s3: { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
          }[q],
        })),
      });
    const G5 = ['u', 't2', 't2', 't2', 't2'];
    const Lst = lay(['u', 'r', 'r', 's2', 's2']),
      Lsc = lay(['u', 'r', 'r', 'r', 'r', 'w']),
      Lrv = lay(['r', 's3']),
      Ln = lay(['s3']),
      Lex = lay([...G5, 'r', 'r', 'w', 't3', 'r']);
    const Lde = lay(G5, VF),
      Lsu = lay([...G5, 'r', 't2', 't2'], VF),
      Lsm = lay(['t2', 't2', 's2', 's2']),
      Lsp = lay(['u', 'r', 't2'], VF),
      Lsa = lay(['u', 'r', 't2', 't2'], VF),
      Lco = (this.Lco = lay(['u', 't2', 't2', 't2', 't3'], VF)),
      Lb = kit.layout(['s2']);
    this.Lsa = Lsa;
    const add = { format: 'rgba16float', blend: ADD },
      mn = {
        color: { operation: 'min', srcFactor: 'one', dstFactor: 'one' },
        alpha: { operation: 'min', srcFactor: 'one', dstFactor: 'one' },
      };
    const bl = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'zero', dstFactor: 'one' },
    };
    const TS = { topology: 'triangle-strip' };
    let pL;
    const grainP = getSharedGrain(ctx, kit);
    const pre = [
      kit.compute('surgeSmooth', W + S.SMOOTH, Lsm),
      kit.compute('surgeNoise', VW.VNOISE, Ln),
      kit.compute('surgeStrandTex', ST.STEX, Lb),
    ];
    const pipes = Promise.all(
      await ((x) =>
        ctx.engine?.speedLoadSurge
          ? x
          : Promise.all(x).then(
              (r) => ([this.pSc, this.pRv, this.pEx, this.pDe, this.pSu, this.pFr, this.pSp, this.pMi, this.pCo] = r),
            ))([
        kit.compute('surgeLace', VW.FLOWTEX, Lb),
        kit.compute('surgeState', W + S.STATE, Lst),
        kit.compute('surgeScatter', W + VW.VSCATTER, Lsc),
        kit.compute('surgeVol', W + VW.VRESOLVE, Lrv),
        kit.compute('surgeExpand', W + S.EXPAND(K), Lex),
        kit.render('surgeDecal', W + S.DECAL, Lde, ctx.sceneTargets({ blend: OVER, writeVelocity: false }), {
          world: true,
          depthStencil: ctx.sceneDepth({ write: false, compare: 'always' }),
        }),
        kit.render('surgeSurface', W + S.SURFACE, Lsu, ctx.sceneTargets({ blend: bl }), {
          depthStencil: ctx.sceneDepth(),
        }),
        kit.render('surgeFront', W + S.FRONT, Lsp, [{ format: 'r16float', blend: mn }], TS),
        kit.render('surgeSplat', W + S.SPLAT, Lsa, [add, add], TS),
        kit.render('surgeMist', W + S.MISTS, Lsp, [add], TS),
        kit.render('surgeComp', W + S.COMP(kit.fogWGSL(2, 4)), Lco, [{ format: ctx.HDR_FORMAT, blend: OVER }]),
      ]),
    );
    const Lg = lay(['u', 'r', 'r', 'r', 'r', 'w', 't3', 't3']),
      Lr = (this.Lr = lay(['u', 'r', 't2', 't2', 't2'], VF)),
      Lf = lay(['u', 'r', 't2', 't2'], VF);
    const spipes = Promise.all([
      kit.render('surgeStrandFront', W + ST.SFRONT, Lf, [{ format: 'r16float', blend: mn }], TS),
      kit.compute('surgeStrands', W + ST.SGEN, Lg, true),
      kit.render('surgeStrandDraw', W + ST.SDRAW, Lr, [add, add], TS),
    ]);
    const ready = Promise.all([pipes, spipes, ...pre]);
    ready.catch(() => {});
    ctx.engine?.speedLoadFill?.();
    await new Promise((r) => setTimeout(r, 0));
    const curImp = impactsOf(ctx),
      curLand = landingsOf(ctx);
    const preRes = !spouts.length && preJob ? await preJob : null;
    const R = spouts.length
      ? solve(D, sites, spouts, {
          landings: curLand,
          falls: cycleLandings().map((e) => ({ ...e, dose: e.dose * wsc })),
        })
      : preRes && preRes.R && preRes.wsc === wsc && preRes.key === inputsOf(curImp, curLand)
        ? preRes.R
        : await solveInWorker(D, sites, spouts, {
            landings: curLand,
            falls: cycleLandings().map((e) => ({ ...e, dose: e.dose * wsc })),
          });
    R.opts =
      typeof ctx.options.outfalls === 'object'
        ? ctx.options.outfalls
        : { count: 18, rocks: 0, area: 240, age: 0.25, hold: 0.45 };
    const SH = (this.SH = buildSheets(D, sites, R, sea));
    const tiles = buildCollars(D, R.outfalls, NS);
    apron(D, R, R.outfalls, NS);
    const P = buildParcels(D, sites, R, spouts, sea, lod, SH);
    const t2 = performance.now();
    const { nx, nz, N } = D;
    const keep = [];
    R.list.forEach((o, k) => {
      if (R.hmax[o] > 0.004) keep.push(k);
    });
    const nc = Math.max(1, keep.length),
      cache = new Uint32Array(nc * NF * 2);
    for (let f = 0; f < NF; f++) {
      const e = R.frames[f];
      for (let i = 0; i < keep.length; i++) {
        cache[(f * nc + i) * 2] = e[keep[i] * 2];
        cache[(f * nc + i) * 2 + 1] = e[keep[i] * 2 + 1];
      }
    }
    this.nc = nc;
    const cmap = new Int32Array(N * 4).fill(-1),
      stat = new Float32Array(N * 4);
    for (let o = 0; o < N; o++) {
      stat[o * 4] = D.bed[o];
      stat[o * 4 + 1] = D.bed[o];
    }
    const Q = [];
    keep.forEach((k, i) => {
      const o = R.list[k];
      cmap[o * 4] = cmap[o * 4 + 1] = i;
      Q.push([o, 0]);
    });
    for (let h = 0; h < Q.length; h++) {
      const [o, d] = Q[h];
      if (d > 10) continue;
      for (const p of [o + 1, o - 1, o + nx, o - nx])
        if (
          p > 0 &&
          p < N &&
          cmap[p * 4 + 1] < 0 &&
          D.bed[p] < stat[o * 4 + 1] + 1.0 &&
          (D.bed[p] < stat[o * 4 + 1] - 0.3 || d < 2)
        ) {
          cmap[p * 4 + 1] = cmap[o * 4 + 1];
          stat[p * 4 + 1] = stat[o * 4 + 1];
          Q.push([p, d + 1]);
        }
    }
    const sm = blur(
      blur(
        D.bed.map((v) => Math.max(-6, Math.min(20, v))),
        nx,
        nz,
        3,
      ),
      nx,
      nz,
      3,
    );
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = j * nx + i;
        let gx = sm[o - 1] - sm[o + 1],
          gz = sm[o - nx] - sm[o + nx];
        const l = Math.hypot(gx, gz) || 1;
        stat[o * 4 + 2] = gx / l;
        stat[o * 4 + 3] = gz / l;
      }
    const quads = [],
      skim = [];
    keep.forEach((k) => {
      const o = R.list[k];
      if (R.hmax[o] < (D.built[o] > 0.3 ? 0.02 : 0.8)) return;
      for (let a = -2; a <= 1; a++) for (let b = -2; b <= 1; b++) quads.push(o + a + b * nx);
      if (R.hmax[o] > 0.2 && D.built[o] > 0.5) skim.push(o);
    });
    {
      const fx = new Float32Array(N),
        fz = new Float32Array(N),
        wt = new Float32Array(N);
      for (let f = 0; f < NF; f += 3)
        for (let i = 0; i < keep.length; i++) {
          const e = cache[(f * nc + i) * 2];
          if (!(e & 65535)) continue;
          const q = cache[(f * nc + i) * 2 + 1],
            o = R.list[keep[i]],
            w = ((e & 65535) / 20000) ** 2;
          fx[o] += ((q & 255) - 128) * w;
          fz[o] += (((q >> 8) & 255) - 128) * w;
          wt[o] += w;
        }
      let X = blur(blur(fx, nx, nz, 4), nx, nz, 4),
        Z = blur(blur(fz, nx, nz, 4), nx, nz, 4);
      for (let o = nx; o < N - nx; o++) {
        if (cmap[o * 4] < 0) continue;
        const l = Math.hypot(X[o], Z[o]);
        if (l > 1e-4) {
          stat[o * 4 + 2] = X[o] / l;
          stat[o * 4 + 3] = Z[o] / l;
        }
      }
    }
    drainTrail(D, R, cache, keep, nc);
    for (let o = 0; o < N; o++) cmap[o * 4 + 2] = Math.round(D.built[o] * 255);
    {
      const near = blur(
        Float32Array.from({ length: N }, (_, o) => (cmap[o * 4] >= 0 ? 1 : 0)),
        nx,
        nz,
        6,
      );
      for (let o = 0; o < N; o++) cmap[o * 4 + 3] = near[o] > 1e-5 ? 1 : 0;
    }
    const uq = Uint32Array.from(new Set(quads.length ? quads : [0]));
    const step = Math.max(1, Math.ceil(skim.length / (6000 * Math.max(lod, 0.25))));
    const sk2 = Uint32Array.from(skim.filter((_, i) => i % step === 0));
    this.info = {
      sites: sites.length,
      live: R.live.length,
      cells: nc,
      outlets: R.outlets.length,
      spouts: spouts.length,
      guides: P.count,
      peak: P.peak,
      cacheMB: (cache.byteLength + P.data.byteLength) / 1e6,
      seaMs: t1 - t0,
      simMs: t2 - t1,
      R: undefined,
    };
    [pL, this.pSt, this.pSc, this.pRv, this.pEx, this.pDe, this.pSu, this.pFr, this.pSp, this.pMi, this.pCo] =
      await pipes;
    [this.pF, this.pG, this.pR] = await spipes;
    let pN, pT;
    [this.pSm, pN, pT] = await Promise.all(pre);
    const T = GPUTextureUsage;
    const bake = (pipe, n) => {
      const tx = kit.texture([n, n], 'rgba16float', T.STORAGE_BINDING | T.TEXTURE_BINDING | T.RENDER_ATTACHMENT, {
        mipLevelCount: n > 512 ? 10 : 9,
      });
      const enc = dev.createCommandEncoder(),
        cp = kit.computePass(enc);
      cp.setPipeline(pipe);
      cp.setBindGroup(1, kit.group(Lb, [tx.createView({ baseMipLevel: 0, mipLevelCount: 1 })]));
      cp.dispatchWorkgroups(n / 8, n / 8);
      cp.end();
      ctx.engine.mipGen.generate(enc, tx);
      dev.queue.submit([enc.finish()]);
      return tx.createView();
    };
    const grain = await grainP,
      lace = bake(pL, 1024);
    const rw = (fmt = 'rgba16float') => kit.texture([nx, nz], fmt, T.STORAGE_BINDING | T.TEXTURE_BINDING).createView();
    const A = rw(),
      B = rw();
    const stT = kit.texture([nx, nz], 'rgba16float', T.TEXTURE_BINDING | T.COPY_DST);
    dev.queue.writeTexture({ texture: stT }, toHalf(stat), { bytesPerRow: nx * 8 }, [nx, nz]);
    const St = stT.createView();
    this.vol = kit.texture(V.n, 'rgba16float', T.STORAGE_BINDING | T.TEXTURE_BINDING, { dimension: '3d' }).createView();
    const nz3 = kit
      .texture([VW.NN, VW.NN, VW.NN], 'rgba16float', T.STORAGE_BINDING | T.TEXTURE_BINDING, { dimension: '3d' })
      .createView();
    {
      const e = dev.createCommandEncoder(),
        cp = kit.computePass(e);
      cp.setPipeline(pN);
      cp.setBindGroup(1, kit.group(Ln, [nz3]));
      cp.dispatchWorkgroups(VW.NN / 4, VW.NN / 4, VW.NN / 4);
      cp.end();
      dev.queue.submit([e.finish()]);
    }
    this.acc = kit.buffer(V.n[0] * V.n[1] * V.n[2] * 4);
    this.ub = new ArrayBuffer(64);
    this.uf = new Float32Array(this.ub);
    this.uu = new Uint32Array(this.ub);
    const U = (this.U = kit.buffer(64, GPUBufferUsage.UNIFORM));
    this.cap = Math.min(P.peak + 8, Math.floor(400000 / K));
    this.liveA = new Uint32Array(this.cap);
    this.liveB = kit.buffer(this.cap * 4);
    this.nSkim = sk2.length * 4;
    this.nQ = uq.length;
    const ch = kit.buffer((this.cap * K + this.nSkim) * 64),
      gb = kit.buffer(P.data);
    const g5 = [U, A, B, St, lace];
    this.gSt = liquidSeamSurge(this, cmap, W + S.STATE)(Lst, [U, kit.buffer(cache), kit.buffer(cmap), A, B]);
    this.gEx = kit.group(Lex, [...g5, gb, this.liveB, ch, this.vol, kit.buffer(sk2.length ? sk2 : new Uint32Array(4))]);
    this.gDe = kit.group(Lde, g5);
    const Cs = rw(),
      Es = rw();
    this.gSm = kit.group(Lsm, [B, St, Cs, Es]);
    this.gSu = kit.group(Lsu, [...g5, kit.buffer(uq), Cs, Es]);
    this.gFr = kit.group(Lsp, [U, ch, grain]);
    this.spRes = [U, ch, grain];
    this.segB = kit.buffer(Math.max(16, ...SH.act.map((a) => a.length)) * 4);
    const nb = kit.buffer(SH.data),
      ib = kit.buffer(SH.index),
      cb = kit.buffer(SH.cdata),
      rb = kit.buffer((this.segB.size / 4) * ST.LANES * ST.RSTR * 16);
    this.gG = kit.group(Lg, [U, nb, ib, cb, this.segB, rb, this.vol, nz3]);
    this.rRes = [U, rb, grain, bake(pT, 1024)];
    this.gF = kit.group(Lf, this.rRes);
    const speeding = this.speed?.attach({
      strands: this.rRes,
      sprites: this.spRes,
      nStrands: (this.segB.size / 4) * ST.LANES,
      nSprites: this.cap * K + this.nSkim,
      PTS: ST.PTS,
      RSTR: ST.RSTR,
      LANES: ST.LANES,
    });
    this.gSc = kit.group(Lsc, [U, nb, ib, cb, this.segB, this.acc]);
    this.gRv = kit.group(Lrv, [this.acc, this.vol]);
    this.thrown = SH.act.map((a) => a.some((w) => SH.cdata[(w >> 8) * 8 + 3] < 0.5));
    this.info.sheetCols = SH.ncol;
    this.info.chains = SH.chains.length;
    SH.chains = null;
    [this.collar, this.share] = await Promise.all([
      createCollar(ctx, kit, W, U, lace, tiles, toHalf, kit.fogWGSL),
      shareFlood(ctx, kit, W, D, A, B, { outfalls: R.outfalls, NS }),
    ]);
    for (const F of R.outfalls) F.table = F.cols = null;
    {
      const cd = SH.cdata;
      this.calm = { b: P.buckets.map(() => []), a: SH.act.map((a) => a.filter((w) => cd[(w >> 8) * 8 + 3] > 0.5)) };
    }
    this.buckets = P.buckets;
    this.P = P;
    this.R = R;
    R.frames = null;
    await speeding;
    this.info.loadMs = performance.now() - t0;
    this.ready = true;
  }
  resize(w, h) {
    if (!this.ready) return;
    this.tex?.forEach((t) => t.destroy());
    const mk = (format, s = 1) =>
      this.kit.dev.createTexture({
        size: [Math.ceil(w / s), Math.ceil(h / s)],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.misted = true;
    const sh = (i) =>
      scratchTexture(this.kit.dev, i, {
        size: [w, h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.tex = [mk('r16float'), sh(0), sh(1), mk('rgba16float', 4)];
    this.v = this.tex.map((t) => t.createView());
    this.speed?.resize(w, h, this.v[0]);
    this.gSa = this.kit.group(this.Lsa, [...this.spRes, this.v[0]]);
    this.gR = this.kit.group(this.Lr, [...this.rRes, this.v[0]]);
    this.gCo = this.kit.group(this.Lco, [this.U, this.v[1], this.v[2], this.v[3], this.kit.fogView]);
  }
  prepare(enc, fr) {
    if (!this.ready || !this.enabled) return;
    const t = (((fr.t * CLOCK) % 24) + 24) % 24,
      ff = t * FPS,
      f0 = Math.floor(ff) % NF,
      L = this.look,
      q = this.kit.dev.queue;
    const off = L.throws < 0.5;
    const b = (off ? this.calm.b : this.buckets)[Math.min(47, Math.floor(t * 2))],
      n = Math.min(b.length, this.cap);
    if (!this.lastB || this.lastB !== b) {
      for (let i = 0; i < n; i++) this.liveA[i] = b[i];
      if (n) q.writeBuffer(this.liveB, 0, this.liveA, 0, n);
      this.lastB = b;
    }
    const sa = (off ? this.calm.a : this.SH.act)[Math.floor((ff / FPS) * SFPS + 0.999) % NS];
    if (sa !== this.lastS) {
      if (sa.length) q.writeBuffer(this.segB, 0, sa);
      this.lastS = sa;
    }
    this.nSeg = sa.length;
    this.nCh = n * K + this.nSkim;
    this.uf.set([
      t,
      ff - Math.floor(ff),
      this.hide?.c ? 0 : this.nSeg,
      Math.floor(t),
      L.bright,
      L.dens,
      L.film * L.dens,
      L.mist * L.dens,
      L.green,
      L.relief,
      this.keep,
      L.falls,
    ]);
    this.uu.set([f0 * this.nc, ((f0 + 1) % NF) * this.nc, n, this.nSkim], 12);
    q.writeBuffer(this.U, 0, this.ub);
    const st = this.nSeg && !this.hide?.c && !off && this.thrown[Math.floor((ff / FPS) * SFPS + 0.999) % NS],
      thrown = !off && (st || n > 0);
    const vd = thrown || !this.vInit;
    if (thrown) enc.clearBuffer(this.acc);
    const p = this.kit.computePass(enc),
      { nx, nz } = this.D,
      run = (pipe, g, x, y = 1, z = 1) => {
        p.setPipeline(pipe);
        p.setBindGroup(1, g);
        p.dispatchWorkgroups(x, y, z);
      };
    run(this.pSt, this.gSt, Math.ceil(nx / 8), Math.ceil(nz / 8));
    run(this.pSm, this.gSm, Math.ceil(nx / 8), Math.ceil(nz / 8));
    this.share.run(p);
    if (st) run(this.pSc, this.gSc, Math.ceil((this.nSeg * 4) / 64));
    if (vd) this.vInit = true;
    if (vd) run(this.pRv, this.gRv, ...this.V.n.map((v) => Math.ceil(v / 4)));
    if (this.nSeg && !this.hide?.c) run(this.pG, this.gG, Math.ceil((this.nSeg * ST.LANES) / 64));
    if (this.nCh) run(this.pEx, this.gEx, Math.ceil(this.nCh / 64));
    p.end();
  }
  drawWater(p) {
    if (!this.ready || !this.enabled) return;
    if (!this.hide?.d) {
      p.setPipeline(this.speed ? this.speed.decal(this.pDe) : this.pDe);
      p.setBindGroup(2, this.gDe);
      p.draw(3);
    }
    if (this.hide?.s) return;
    p.setPipeline(this.pSu);
    p.setBindGroup(2, this.gSu);
    p.draw(24, this.nQ);
  }
  drawVolume(enc, fr, engine) {
    if (!this.ready || !this.enabled || !this.v) return;
    if (this.collar && this.look.falls > 0) {
      const c = this.kit.renderPass(enc, [engine.views.color], false);
      this.collar.draw(c);
      c.end();
    }
    const parts = !this.hide?.p;
    const k = this.kit,
      v = this.v,
      st = this.nSeg && !this.hide?.c;
    if (this.speed?.draw(this, enc, engine, st, parts)) return;
    let p = enc.beginRenderPass({
      colorAttachments: [{ view: v[0], loadOp: 'clear', storeOp: 'store', clearValue: [60000, 0, 0, 0] }],
    });
    p.setBindGroup(0, engine.globalBG);
    p.setBindGroup(1, engine.sceneInputBG);
    p.setPipeline(this.pFr);
    const nc = parts ? this.nCh : 0;
    p.setBindGroup(2, this.gFr);
    p.draw(4, nc);
    if (st) {
      p.setPipeline(this.pF);
      p.setBindGroup(2, this.gF);
      p.draw(ST.PTS * 2, this.nSeg * ST.LANES);
    }
    p.end();
    p = k.renderPass(enc, [v[1], v[2]]);
    p.setPipeline(this.pSp);
    p.setBindGroup(2, this.gSa);
    p.draw(4, nc);
    if (st) {
      p.setPipeline(this.pR);
      p.setBindGroup(2, this.gR);
      p.draw(ST.PTS * 2, this.nSeg * ST.LANES);
    }
    p.end();
    const nm = parts ? this.nCh - this.nSkim : 0;
    if (nm || this.misted !== false) {
      p = k.renderPass(enc, [v[3]]);
      if (nm) {
        p.setPipeline(this.pMi);
        p.setBindGroup(2, this.gFr);
        p.draw(4, nm);
      }
      p.end();
      this.misted = nm > 0;
    }
    p = k.renderPass(enc, [engine.views.color], false);
    p.setPipeline(this.pCo);
    p.setBindGroup(2, this.gCo);
    p.draw(3);
    p.end();
  }
  dispose() {
    this.tex?.forEach((t) => t.destroy());
    this.speed?.dispose();
    this.kit?.dispose();
  }
}

import { surgeRate as __surgeRate } from '../../modules/speed-trim/surgerate.js';
__surgeRate(SurgeModule);
__hookSurge(SurgeModule);
