import { makeGpu, MIP, genMips } from './gpu.js';
import { dsArgs, dsInstall } from './dspeed.js'; /*/dspeed-trees*/
import * as SHD from './shaders.js';
import { NV, TS, SH } from './tufts.js';
import { TSTRIDE, WSTRIDE, relight } from './model.js';
import { SPECIES, BSTRIDE, TUNE, loadGen, loadBark, buildSpecies, buildBarkTile, barkNames } from './library.js';
import { buildPrims } from './forest/prims.js';
import { EXTRA } from './extra.js';
import { planShot, shotCams } from './plan.js';
import { declareForest, createForest, FOREST_DEFAULTS, nearGain } from './forest/index.js';

export const DEFAULTS = {
  farPx: 300,
  heroPx: 105,
  fullPx: 340,
  blade: 0.006,
  woodDist: 28,
  maxChunks: 2400,
  cardBudget: 75000,
  maxBladeChunks: 7000,
  bladeScale: 1,
  sprig: 0.014,
  maxSprigChunks: 12000,
  heroReach: 2.8,
  off: 0,
  agg: 0.2,
  dapple: 0.85,
  leafVar: 0.2,
  hold: 1,
  holdCut: 0.9,
  holdCards: 75000,
  holdSprigs: 8000,
  sun: 1.0,
  amb: 1.0,
  trans: 1.0,
  spec: 1.0,
  wind: 1.0,
  occlusion: 1.0,
  scatter: 1.0,
  fullness: 1.0,
  contrast: 1.0,
  tint: [1, 1, 1],
  bark: 1.0,
  conifer: 1.0,
  broadleaf: 1.0,
  variation: 1.0,
  bundles: 0,
  bundleKeep: 1,
  close: 0,
  closeKeep: 0.5,
  closeTufts: 1,
  closeGain: 1,
  closeWarm: 1,
  closeSheen: 1,
  closeAgg: 0,
  closeUnder: 1,
  closeRear: 1,
  closeRearGain: 1,
  ...FOREST_DEFAULTS,
};

export async function buildLibrary(sun, opt = {}) {
  const list = opt.species || SPECIES,
    extra = { ...EXTRA, ...(opt.extra || {}) };
  const size = opt.barkSize || 512,
    nb = barkNames(await loadBark(extra)).length;
  const jobs = [
    ...list.map((sp) => ({
      sp,
      sun,
      opt: { seed: opt.seed || 1, maxTufts: opt.maxTufts, only: opt.only, ext: opt.ext, tune: opt.tune },
      extra,
    })),
    ...Array.from({ length: nb }, (_, tile) => ({ bark: 1, size, tile, extra })),
  ];
  const COST = { birch: 1.3, alder: 0.95, rowan: 0.85, pine: 0.6, aspen: 0.3, willow: 0.25, spruce: 0.2 };
  const order = jobs
    .map((_, i) => i)
    .sort(
      (a, b) => (jobs[b].bark ? 0 : (COST[jobs[b].sp] ?? 1)) - (jobs[a].bark ? 0 : (COST[jobs[a].sp] ?? 1)) || a - b,
    );
  const res = new Array(jobs.length);
  const direct = async (j) => {
    if (j.bark) return buildBarkTile(await loadBark(j.extra), j.size, j.tile);
    const r = buildSpecies(await loadGen(j.sp, j.extra), j.sun, j.opt);
    r.prims = buildPrims([r]);
    return r;
  };
  let next = 0;
  const run = async () => {
    const nw = Math.max(
      1,
      Math.min(opt.workers || 4, Math.floor((navigator.hardwareConcurrency || 4) / 2) + 1, jobs.length),
    );
    const ws = [];
    try {
      await Promise.all(
        Array.from(
          { length: nw },
          () =>
            new Promise((ok, bad) => {
              const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
              ws.push(w);
              const go = () => {
                if (next >= jobs.length) {
                  w.terminate();
                  ok();
                  return;
                }
                const id = order[next++];
                w.postMessage({ ...jobs[id], id });
              };
              w.onmessage = (e) => {
                if (e.data.err) {
                  bad(new Error(e.data.err));
                  return;
                }
                res[e.data.id] = e.data.r;
                go();
              };
              w.onerror = (e) => {
                e.preventDefault?.();
                bad(Object.assign(new Error('worker: ' + e.message), { spawn: true }));
              };
              go();
            }),
        ),
      );
    } finally {
      ws.forEach((w) => w.terminate());
    }
  };
  let done = false;
  if (typeof Worker !== 'undefined' && !opt.noWorkers) {
    try {
      await run();
      done = true;
    } catch (e) {
      if (!e.spawn) throw e;
      console.warn('trees: workers unavailable, building inline');
    }
  }
  if (!done) for (let i = 0; i < jobs.length; i++) res[i] ||= await direct(jobs[i]);
  const libs = res.slice(0, list.length),
    bt = res.slice(list.length),
    models = [];
  const bark = { tiles: bt.map((b) => b.tile), map: bt[0].map, size };
  libs.forEach((L, li) =>
    L.models.forEach((m) => {
      m.lib = li;
      m.index = models.length;
      models.push(m);
    }),
  );
  return { bark, libs, models, sun: [...sun] };
}

export async function createRenderer(ctx, lib, trees, cfgIn = {}) {
  const cfg = { ...DEFAULTS, ...cfgIn };
  const dev = ctx.device,
    g = makeGpu(dev),
    t0 = performance.now();
  let sun = [...(lib.sun || ctx.sun.dir)];
  const { libs, models, bark } = lib;
  const D = {};
  for (const k of ['CARD', 'BLADE', 'SPRIG', 'WOOD']) D[k] = g.decl(SHD[k], 1, 3);
  const FDc = declareForest(g, SHD);
  D.FAR = FDc.FAR;
  D.CAST = FDc.CAST;
  for (const k of ['CULL', 'FINISH', 'EXPAND']) D[k] = g.decl(SHD[k], 1, 4);
  const hc = (k, entry) => ctx.compute({ label: k + entry, code: D[k].src, entry, layouts: [D[k].bgl] });
  const pipes = Promise.all([
    g.compute('mip', MIP(false)),
    g.compute('mipa', MIP(true)),
    hc('CULL', 'demand'),
    hc('CULL', 'main'),
    hc('FINISH', 'main'),
    hc('FINISH', 'fin2'),
    hc('EXPAND', 'main'),
    g.compute('castcull', SHD.CASTCULL),
  ]);
  pipes.catch(() => {});
  let nT = 0,
    nB = 0,
    nI = 0,
    nV = 0,
    nX = 0,
    nS = 0;
  for (const L of libs) {
    L.t0 = nT;
    L.b0 = nB;
    L.s0 = nS;
    nT += L.tufts.length;
    nB += L.blades.length / BSTRIDE;
    nS += L.nshape;
  }
  for (const m of models) {
    m.first = nI;
    nI += m.count;
    m.sfirst = nI;
    nI += m.nseg;
    for (const l of m.wood.lods) {
      l.v0 = nV;
      l.i0 = nX;
      nV += l.nv;
      nX += l.i.length;
    }
  }
  const tcols = 64,
    trows = Math.max(1, Math.ceil((nT * NV) / tcols));
  const AW = tcols * TS,
    AH = trows * TS;
  let atlas = [new Uint8Array(AW * AH * 4), new Uint8Array(AW * AH * 4)];
  const PR = new Float32Array(Math.max(1, nT) * 12),
    PRu = new Uint32Array(PR.buffer);
  let BL = new Float32Array(Math.max(1, nB) * BSTRIDE),
    BLu = new Uint32Array(BL.buffer);
  const SP = new Float32Array(Math.max(1, libs.length) * 48);
  const barkIdx = (n) =>
    Math.max(
      0,
      bark.tiles.findIndex((t) => t.name === n),
    );
  libs.forEach((L, li) => {
    const per = TS * TS * 4;
    L.tufts.forEach((t, i) => {
      const id = L.t0 + i;
      PR.set([t.R, t.cover, t.tone, t.sil], id * 12);
      PRu.set([L.b0 + t.first, t.n, li, L.needle ? 1 : 0, L.b0 + t.cfirst, t.cn, 0, 0], id * 12 + 4);
      for (let v = 0; v < NV; v++) {
        const k = id * NV + v,
          x = (k % tcols) * TS,
          y = Math.floor(k / tcols) * TS,
          src = (i * NV + v) * per;
        for (let r = 0; r < TS; r++) {
          const d = ((y + r) * AW + x) * 4;
          atlas[0].set(L.A.subarray(src + r * TS * 4, src + (r + 1) * TS * 4), d);
          atlas[1].set(L.B.subarray(src + r * TS * 4, src + (r + 1) * TS * 4), d);
        }
      }
    });
    BLu.set(new Uint32Array(L.blades.buffer, L.blades.byteOffset, L.blades.length), L.b0 * BSTRIDE);
    const o = L.optics,
      bk = { ...(bark.map[L.species] || bark.map.dead), ...(L.bark || {}) },
      tu = { ...(TUNE[L.species] || {}), ...(L.tune || {}) },
      w = { ...L.wind, ...(tu.wind || {}) };
    const lo = barkIdx(bk.low),
      hi = barkIdx(bk.high),
      tl = bark.tiles[lo],
      th = bark.tiles[hi];
    SP.set(
      [
        ...o.R,
        o.rough ?? 0.5,
        ...o.T,
        L.needle ? 1 : 0,
        ...(o.Rback || o.R),
        L.s0,
        ...(o.young || o.R),
        tu.wood ?? 0.08,
        ...L.twigColor,
        tu.thin ?? 0.6,
        ...L.fruit,
        tu.flat ?? 0.3,
        w.trunkHz || 0.5,
        w.limbHz || 1.1,
        w.flutterHz || 5,
        w.flutter ?? 0.5,
        lo,
        hi,
        bk.split ?? 0.5,
        bk.blend || 0.1,
        ...tl.mean,
        w.stiff ?? 0.5,
        ...th.mean,
        tu.under ?? 0,
        ...tl.meters,
        ...th.meters,
        tu.swing ?? 0.03,
        tu.swingUp ?? 0.3,
        0,
        0,
      ],
      li * 48,
    );
  });
  const IN = new Float32Array(Math.max(1, nI) * TSTRIDE),
    INu = new Uint32Array(IN.buffer);
  const WV = new Float32Array(Math.max(1, nV) * WSTRIDE),
    WVu = new Uint32Array(WV.buffer);
  let WI = new Uint32Array(Math.max(3, nX));
  const MS = 36,
    MD = new Float32Array(Math.max(1, models.length) * MS),
    MDu = new Uint32Array(MD.buffer);
  models.forEach((m, i) => {
    const L = libs[m.lib];
    INu.set(new Uint32Array(m.data.buffer, m.data.byteOffset, m.data.length), m.first * TSTRIDE);
    INu.set(new Uint32Array(m.segs.buffer, m.segs.byteOffset, m.segs.length), m.sfirst * TSTRIDE);
    for (let k = 0; k < m.count; k++) INu[(m.first + k) * TSTRIDE + 11] += L.t0;
    m.wood.lods.forEach((l, q) => {
      WVu.set(new Uint32Array(l.v.buffer, l.v.byteOffset, l.v.length), l.v0 * WSTRIDE);
      for (let k = 0; k < l.nv; k++) WV[(l.v0 + k) * WSTRIDE + 4] += (i * 2 + q) * 64;
      for (let k = 0; k < l.i.length; k++) WI[l.i0 + k] = l.i[k] + l.v0;
    });
    const [a, b] = m.wood.lods,
      o = i * MS;
    MDu.set([m.first, m.count, m.sfirst, m.nseg], o);
    MD.set([m.H, m.R, m.cb, m.cy, m.cx, m.H / 2, m.cz, Math.max(m.H / 2, m.R)], o + 4);
    MDu.set([a.i0, a.i.length, b.i0, b.i.length, m.lib, a.v0, b.v0, 0], o + 12);
    MD[o + 19] = m.elems || 0;
    MD.set(
      [
        m.R,
        m.dead ? 1 : 0,
        m.msun,
        m.mao,
        ...nearGain(L, { ...(TUNE[L.species] || {}), ...(L.tune || {}) }, cfg),
        m.v.fine ? 1 : 0,
        m.cx,
        m.cz,
        m.cr,
        m.H,
        ...[].concat(m.v.gain ?? 1, m.v.gain ?? 1, m.v.gain ?? 1).slice(0, 3),
        m.v.dapple ?? 1,
      ],
      o + 20,
    );
  });
  const CAP = Math.max(1, trees.length, cfg.capacity || 0),
    TD = new Float32Array(CAP * 16),
    tier = new Uint8Array(CAP),
    close = [];
  let N = trees.length;
  const pack = (list) => {
    N = Math.min(list.length, CAP);
    for (let i = 0; i < N; i++) {
      const t = list[i];
      tier[i] = t.baked ? 1 : 0;
      close[i] = t.close ? (t.rear ? t.close + '+' : t.close) : '';
      const k = t.turn & 3,
        a = (k * Math.PI) / 2 + (t.jit || 0);
      TD.set(
        [
          t.x,
          t.y,
          t.z,
          t.s,
          Math.cos(a),
          Math.sin(a),
          t.w || 1,
          t.m,
          k + (t.prio ? 4 : 0),
          t.tint ?? 0.5,
          t.hue ?? 0.5,
          t.seed ?? (i * 0.618034) % 1,
          t.lean?.[0] || 0,
          t.lean?.[1] || 0,
          t.open ?? 1,
          t.expo ?? 1,
        ],
        i * 16,
      );
    }
  };
  pack(trees);
  const bT = g.sbo(IN),
    bP = g.sbo(PR),
    bB = g.sbo(BL),
    bS = g.sbo(SP),
    bM = g.sbo(MD),
    bW = g.sbo(WV),
    bI = g.sbo(TD);
  const bX = g.keep(g.buf(WI.byteLength, GPUBufferUsage.INDEX, WI));
  WI = null;
  const mkTex = (w, h, data, mips) => {
    const t = g.tex(w, h, 'rgba8unorm', { mips, store: true });
    dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: w * 4 }, [w, h]);
    return t;
  };
  let ta = mkTex(AW, AH, atlas[0], 5),
    tb = mkTex(AW, AH, atlas[1], 5);
  atlas = BL = BLu = null;
  const shapes = g.tex(SH, SH, 'rgba8unorm', { layers: Math.max(1, nS), mips: 7, store: true });
  for (const L of libs)
    if (L.nshape)
      dev.queue.writeTexture(
        { texture: shapes, origin: [0, 0, L.s0] },
        L.shape,
        { bytesPerRow: SH * 4, rowsPerImage: SH },
        [SH, SH, L.nshape],
      );
  const BS = bark.size,
    bmips = Math.log2(BS) + 1;
  const barkA = g.tex(BS, BS, 'rgba8unorm-srgb', { layers: bark.tiles.length, mips: bmips }),
    barkN = g.tex(BS, BS, 'rgba8unorm', { layers: bark.tiles.length, mips: bmips, store: true });
  bark.tiles.forEach((t, i) => {
    dev.queue.writeTexture({ texture: barkN, origin: [0, 0, i] }, t.normal, { bytesPerRow: BS * 4 }, [BS, BS, 1]);
    let d = t.albedo,
      s = BS;
    for (let m = 0; m < bmips; m++) {
      dev.queue.writeTexture({ texture: barkA, mipLevel: m, origin: [0, 0, i] }, d, { bytesPerRow: s * 4 }, [s, s, 1]);
      if (s === 1) break;
      const h = s >> 1,
        e = new Uint8Array(h * h * 4);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < h; x++)
          for (let c = 0; c < 4; c++) {
            const q = (y * 2 * s + x * 2) * 4 + c;
            e[(y * h + x) * 4 + c] = (d[q] + d[q + 4] + d[q + s * 4] + d[q + s * 4 + 4] + 2) >> 2;
          }
      d = e;
      s = h;
    }
  });
  const views = {},
    casts = {};
  const draws = [];
  const addDraw = (k, o) => {
    const d = ctx.addDraw({
      label: k.toLowerCase(),
      code: D[k].src,
      layouts: [D[k].bgl],
      shadow: false,
      reflect: false,
      alpha: 'opaque',
      ...o,
    });
    draws.push(d);
    return d;
  };
  const nW = models.length * 2,
    A0 = new Uint32Array(24 + nW * 8 + dsArgs(nW)); /*/dspeed-trees*/
  A0.set([6, 0, 0, 0, 6, 0, 0, 0, SHD.BCHUNK * SHD.BV, 0, 0, 0, SHD.BCHUNK * 6, 0, 0, 0]);
  models.forEach((m, i) => m.wood.lods.forEach((l, k) => A0.set([l.i.length, 0, l.i0, 0, 0], 24 + (i * 2 + k) * 8)));
  const isMain = (v) => v.kind === 'main' && !!views[v.key];
  const bgOf = (k) => (v) => views[v.key]?.bg[k];
  const any = N > 0 || cfg.capacity > 0;
  if (any) {
    addDraw('WOOD', {
      cull: 'back',
      order: 10,
      visible: isMain,
      bindGroups: [bgOf('WOOD')],
      draw(rp, v) {
        rp.setIndexBuffer(bX, 'uint32');
        for (let w = 0; w < nW; w++) if (A0[24 + w * 8]) rp.drawIndexedIndirect(views[v.key].bA, (24 + w * 8) * 4);
      },
    });
    addDraw('BLADE', {
      order: 11,
      visible: isMain,
      bindGroups: [bgOf('BLADE')],
      draw(rp, v) {
        rp.drawIndirect(views[v.key].bA, 32);
      },
    });
    addDraw('SPRIG', {
      order: 11,
      visible: isMain,
      bindGroups: [bgOf('SPRIG')],
      draw(rp, v) {
        rp.drawIndirect(views[v.key].bA, 48);
      },
    });
    addDraw('CARD', {
      order: 12,
      visible: isMain,
      bindGroups: [bgOf('CARD')],
      draw(rp, v) {
        rp.drawIndirect(views[v.key].bA, 16);
      },
    });
    addDraw('FAR', {
      order: 13,
      reflect: true,
      bake: false,
      visible: (v) => !!views[v.key],
      bindGroups: [(v) => views[v.key]?.F.bg[2]],
      beforeView: (enc, v, F) => prepare(enc, v, F),
      draw(rp, v) {
        forest.draw(rp, views[v.key].F, views[v.key].main);
      },
    });
    addDraw('CAST', {
      shadow: 'static',
      shadowOnly: true,
      fsShadow: 'fs',
      bindGroups: [(v) => casts[v.key]?.bg],
      visible: (v) => !!casts[v.key],
      beforeView: (enc, v) => castPrep(enc, v),
      draw(rp, v) {
        rp.drawIndirect(casts[v.key].bA, 0);
      },
    });
  }
  const [pMip, pMipA, pDem, pCull, pFin, pFin2, pExp, pCC] = await pipes;
  const tPipes = performance.now() - t0;
  genMips(g, pMip, ta);
  genMips(g, pMip, tb);
  genMips(g, pMipA, shapes);
  genMips(g, pMipA, barkN);
  if (dev.vkBC7) {
    ta = await dev.vkBC7(ta, 1);
    tb = await dev.vkBC7(tb, 1);
  }
  const fixedOf = (list) => list.map((t) => (t.hero || t.prio ? 1 : t.tag === 'line' ? 2 : 0));
  const forest = await createForest(ctx, g, FDc, {
    libs,
    models,
    bT,
    sun,
    cfg,
    CAP,
    TD,
    N,
    fixed: fixedOf(trees),
    pMip,
    tune: (L) => ({ ...(TUNE[L.species] || {}), ...(L.tune || {}) }),
  });
  const sunKey = (d) => d.map((v) => v.toFixed(3)).join();
  const baked = new Map();
  const keepSun = () => {
    if (baked.size < 6)
      baked.set(
        sunKey(sun),
        models.map((m) => ({
          t: Uint32Array.from({ length: m.count + m.nseg }, (_, k) => INu[(m.first + k) * TSTRIDE + 8]),
          w: m.wood.lods.map((l) => Uint32Array.from({ length: l.nv }, (_, k) => WVu[(l.v0 + k) * WSTRIDE + 6])),
          ms: m.msun,
        })),
      );
  };
  async function setSun(dir) {
    const l = Math.hypot(dir[0], dir[1], dir[2]) || 1,
      d = [dir[0] / l, dir[1] / l, dir[2] / l];
    if (d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2] > 0.99995) return false;
    keepSun();
    sun = d;
    lib.sun = d;
    const hit = baked.get(sunKey(d));
    if (hit)
      models.forEach((m, i) => {
        const h = hit[i];
        m.msun = h.ms;
        MD[i * MS + 22] = h.ms;
        for (let k = 0; k < h.t.length; k++) INu[(m.first + k) * TSTRIDE + 8] = h.t[k];
        m.wood.lods.forEach((w, q) => {
          for (let k = 0; k < w.nv; k++) WVu[(w.v0 + k) * WSTRIDE + 6] = h.w[q][k];
        });
      });
    else
      for (const m of models) {
        relight(m, d);
        const du = new Uint32Array(m.data.buffer, m.data.byteOffset, m.data.length),
          su = new Uint32Array(m.segs.buffer, m.segs.byteOffset, m.segs.length);
        for (let k = 0; k < m.count; k++) INu[(m.first + k) * TSTRIDE + 8] = du[k * TSTRIDE + 8];
        for (let k = 0; k < m.nseg; k++) INu[(m.sfirst + k) * TSTRIDE + 8] = su[k * TSTRIDE + 8];
        for (const w of m.wood.lods) {
          const wu = new Uint32Array(w.v.buffer, w.v.byteOffset, w.v.length);
          for (let k = 0; k < w.nv; k++) WVu[(w.v0 + k) * WSTRIDE + 6] = wu[k * WSTRIDE + 6];
        }
        MD[m.index * MS + 22] = m.msun;
      }
    dev.queue.writeBuffer(bT, 0, IN);
    dev.queue.writeBuffer(bW, 0, WV);
    dev.queue.writeBuffer(bM, 0, MD);
    await forest.setSun(d);
    if (!ctx.suns) ctx.invalidateShadows?.();
    return true;
  }
  const bA0 = g.keep(g.buf(A0.byteLength, GPUBufferUsage.COPY_SRC, A0));
  const shared = {
    models: bM,
    specs: bS,
    trees: bI,
    tufts: bT,
    protos: bP,
    blades: bB,
    wv: bW,
    ta,
    tb,
    shapes,
    barkA,
    barkN,
    fd: forest.shared.fd,
    fa: forest.shared.fa,
  };
  const makeView = (main) => {
    const mc = main ? cfg.maxChunks : 1,
      mb = main ? cfg.maxBladeChunks : 1,
      ms = main ? cfg.maxSprigChunks : 1;
    const V = { main, U: new Float32Array(76), bg: {}, bPlan: g.sbo(main ? CAP * 16 : 16) };
    V.bU = g.ubo(V.U.byteLength);
    V.bA = g.sbo(A0, GPUBufferUsage.INDIRECT);
    V.bD = g.sbo(16, GPUBufferUsage.INDIRECT);
    const bind = (V.bind = {
      ...shared,
      U: V.bU,
      plan: V.bPlan,
      vis: g.sbo(CAP * 128),
      args: V.bA,
      disp: V.bD,
      chunks: g.sbo(mc * 8),
      wlist: g.sbo(main ? nW * 512 * 4 : 16),
      cards: g.sbo(mc * SHD.CHUNK * 16),
      bch: g.sbo((mb + ms) * 8),
      gts: g.sbo((mb + ms) * 144),
    });
    for (const k of main ? ['CULL', 'FINISH', 'EXPAND', 'CARD', 'BLADE', 'SPRIG', 'WOOD'] : ['CULL'])
      V.bg[k] = D[k].bind(bind);
    V.F = forest.view(bind);
    return V;
  };
  if (any) views.main = makeView(true);
  const plans = new Map();
  const planFor = (sh, aspect, bias) => {
    const key = [
      sh.index,
      sh.name,
      ...sh.lodEye,
      sh.mid.fovY,
      aspect.toFixed(3),
      bias.toFixed(3),
      cfg.farPx,
      cfg.heroPx,
      cfg.fullPx,
      cfg.holdCut,
      cfg.cardBudget,
      cfg.holdCards,
      cfg.holdSprigs,
      cfg.blade,
      cfg.sprig,
      cfg.heroReach,
      cfg.woodDist,
      cfg.bladeScale,
      cfg.bundles,
      cfg.bundleKeep,
      cfg.close,
      cfg.closeKeep,
      cfg.closeTufts,
      cfg.closeRear,
    ].join();
    let P = plans.get(key);
    if (!P) {
      if (plans.size > 24) plans.clear();
      P = planShot(
        { TD, tier, close, N, cap: CAP, models, libs, IN, INu, PR, PRu, stride: TSTRIDE },
        cfg,
        sh,
        shotCams(sh, ctx.camera),
        aspect,
        bias,
      );
      plans.set(key, P);
    }
    return P;
  };
  if (any && cfg.hold && N) for (const sh of ctx.shots || []) if (sh.mid && sh.lodEye) planFor(sh, 16 / 9, 1);
  const wd = ctx.wind?.dir || [1, 0],
    wl = Math.hypot(wd[0], wd[1]) || 1,
    ws = ctx.wind?.speed ?? 5;
  function prepare(enc, v, F) {
    if (v.kind !== 'main' && v.kind !== 'reflection') return;
    const V = (views[v.key] ||= makeView(false));
    const ty = v.tanY || Math.tan(((F.fovY || 50) * Math.PI) / 360),
      tx = (ty * v.width) / v.height;
    const ppu = v.height / (2 * ty),
      k = v.height / 1080;
    const t = F.t,
      pt = F.reset ? t : (F.prevT ?? t);
    const A = (a) => [a[0], a[1], a[2]];
    const sh = F.shot,
      e0 = v.lodEye || F.lodEye || v.camPos;
    const hold = !!(
      cfg.hold &&
      sh &&
      sh.mid &&
      sh.lodEye &&
      Math.hypot(e0[0] - sh.lodEye[0], e0[1] - sh.lodEye[1], e0[2] - sh.lodEye[2]) < 1e-3
    );
    const le = !cfg.hold ? v.camPos : V.main ? e0 : [e0[0], -e0[1], e0[2]];
    const bias = v.lodScale && F.lodScale ? F.lodScale / v.lodScale : 1;
    const lty = (hold && sh.mid.fovY ? Math.tan((sh.mid.fovY * Math.PI) / 360) : ty) / bias;
    let P = null;
    if (hold && V.main) {
      P = planFor(sh, v.width / v.height, bias);
      if (V.plan !== P) {
        dev.queue.writeBuffer(V.bPlan, 0, P.data);
        V.plan = P;
      }
    }
    V.held = hold ? sh.name : '';
    V.U.set([
      ...A(v.camPos),
      t,
      ...A(v.fwd),
      pt,
      ...A(v.right).map((x) => x * tx),
      ppu,
      ...A(v.up).map((x) => x * ty),
      (F.accum || 0) % 64,
      ...sun,
      N,
      cfg.farPx * k,
      cfg.fullPx * k,
      cfg.blade,
      cfg.woodDist,
      cfg.maxChunks,
      cfg.maxBladeChunks,
      V.main ? 0 : 1,
      tcols,
      trows,
      Math.min(cfg.heroPx, cfg.farPx) * k,
      cfg.bundles || 0,
      cfg.bladeScale,
      wd[0] / wl,
      wd[1] / wl,
      cfg.wind * Math.min(2, ws / 5.5),
      cfg.off,
      cfg.sun,
      cfg.amb,
      cfg.trans,
      cfg.spec,
      cfg.occlusion,
      cfg.scatter,
      cfg.fullness,
      cfg.contrast,
      ...cfg.tint,
      cfg.bark,
      cfg.conifer,
      cfg.broadleaf,
      cfg.variation,
      Math.min(cfg.cardBudget, cfg.maxChunks * 51.2),
      cfg.sprig,
      cfg.maxSprigChunks,
      cfg.heroReach,
      k,
      cfg.agg,
      cfg.dapple,
      cfg.leafVar,
      cfg.bundleKeep ?? 1,
      ...A(le),
      v.height / (2 * lty),
      hold ? 1 : 0,
      P ? P.over : 1,
      P ? P.fineOver : 1,
      cfg.crisp ?? 0,
      cfg.close || 0,
      cfg.closeKeep ?? 0.5,
      cfg.closeGain ?? 1,
      cfg.closeSheen ?? 1,
      cfg.closeAgg ?? 0,
      cfg.closeUnder ?? 1,
      cfg.closeRearGain ?? 1,
      cfg.closeWarm ?? 1,
    ]);
    dev.queue.writeBuffer(V.bU, 0, V.U);
    enc.copyBufferToBuffer(bA0, 0, V.bA, 0, A0.byteLength);
    forest.prepare(enc, V.F);
    const c = enc.beginComputePass({ label: 'trees.cull' });
    c.setBindGroup(0, ctx.sharedBindGroup('lit', v.key));
    c.setBindGroup(1, V.bg.CULL);
    const ng = Math.max(1, Math.ceil(N / 64));
    if (V.main && !P) {
      c.setPipeline(pDem);
      c.dispatchWorkgroups(ng);
    }
    c.setPipeline(pCull);
    c.dispatchWorkgroups(ng);
    if (V.main) {
      c.setPipeline(pFin);
      c.setBindGroup(1, V.bg.FINISH);
      c.dispatchWorkgroups(1);
    }
    forest.split(c, V.F);
    c.end();
    if (!V.main) return;
    const e = enc.beginComputePass({ label: 'trees.expand' });
    e.setBindGroup(0, ctx.sharedBindGroup('lit', v.key));
    e.setPipeline(pExp);
    e.setBindGroup(1, V.bg.EXPAND);
    e.dispatchWorkgroupsIndirect(V.bD, 0);
    e.setPipeline(pFin2);
    e.setBindGroup(1, V.bg.FINISH);
    e.dispatchWorkgroups(1);
    e.end();
  }
  const maxT = Math.max(1, ...models.map((m) => m.count)),
    maxS = Math.max(0, ...models.map((m) => m.nseg));
  function castPrep(enc, v) {
    if (v.kind !== 'shadow') return;
    let C = casts[v.key];
    if (!C) {
      C = casts[v.key] = {
        U: new Float32Array(24),
        bU: g.ubo(96),
        bA: g.sbo(16, GPUBufferUsage.INDIRECT),
        bL: g.sbo(CAP * 4),
      };
      const bind = { ...shared, cu: C.bU, cargs: C.bA, clist: C.bL };
      C.cb = pCC.bind(bind);
      C.bg = D.CAST.bind(bind);
    }
    const texel = v.texel || 0.1,
      far = texel > 0.05 || (v.fixed && texel > 0.04);
    const stride = texel < 0.02 ? 1 : texel < 0.06 ? 2 : 6;
    C.U.set(v.viewProj, 0);
    C.U.set([N, stride, far ? 1 : 0, cfg.fullness, tcols, trows, ...forest.inv], 16);
    dev.queue.writeBuffer(C.bU, 0, C.U);
    dev.queue.writeBuffer(C.bA, 0, new Uint32Array([far ? 6 : (Math.ceil(maxT / stride) + maxS) * 6, 0, 0, 0]));
    const c = enc.beginComputePass({ label: 'trees.cast' });
    c.setPipeline(pCC.pipe);
    c.setBindGroup(0, C.cb);
    c.dispatchWorkgroups(Math.max(1, Math.ceil(N / 64)));
    c.end();
  }
  const dsLive = dsInstall({ ctx, g, SHD, draws, views, A0, nW });
  return {
    cfg,
    draws,
    /*/dspeed-trees*/ setSun,
    forest,
    plans: () => [...plans.values()].map((p) => p.stats),
    setTrees(list) {
      pack(list);
      forest.setTrees(N, fixedOf(list));
      plans.clear();
      dev.queue.writeBuffer(bI, 0, TD);
      ctx.invalidateShadows?.();
    },
    /*dspeed-trees c3RhdHM6IHsgdHJlZXM6IE4s*/ stats: {
      dspeed: dsLive,
      trees: N,
      /*/dspeed-trees*/ models: models.length,
      tufts: nT,
      blades: nB,
      inst: nI,
      woodVerts: nV,
      pipesMs: Math.round(tPipes),
      ms: Math.round(performance.now() - t0),
      atlasMB: Math.round((AW * AH * 8 * 1.33) / 1e6) + forest.stats.MB,
      forest: forest.stats,
    },
    async counts() {
      if (!views.main) return {};
      const b = dev.createBuffer({ size: 160, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      g.run((e) => {
        e.copyBufferToBuffer(views.main.bA, 0, b, 0, 96);
        e.copyBufferToBuffer(views.main.F.bA, 0, b, 96, 64);
      });
      await b.mapAsync(1);
      const a = new Uint32Array(b.getMappedRange().slice(0));
      b.destroy();
      return {
        visible: a[1],
        crownsGrid: a[25] + a[30],
        crownsQuad: a[35],
        cards: a[5],
        blades: a[9] * SHD.BCHUNK,
        demand: a[16],
        chunks: a[17],
        bladeReq: a[18] * SHD.BCHUNK,
        sprigs: a[13] * SHD.BCHUNK,
        sprigDem: a[19],
        sprigReq: a[20] * SHD.BCHUNK,
        held: views.main.held,
        ...(views.main.held && views.main.plan ? { plan: views.main.plan.stats } : {}),
      };
    },
    async choices() {
      const V = views.main;
      if (!V) return null;
      const rd = async (src, n) => {
        n = Math.max(16, Math.ceil(n / 16) * 16);
        n = Math.min(n, src.size);
        const b = dev.createBuffer({ size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        g.run((e) => e.copyBufferToBuffer(src, 0, b, 0, n));
        await b.mapAsync(1);
        const r = b.getMappedRange().slice(0);
        b.destroy();
        return r;
      };
      const a = new Uint32Array(await rd(V.bA, A0.byteLength)),
        vis = new Float32Array(await rd(V.bind.vis, a[1] * 128));
      const trees = {};
      for (let i = 0; i < a[1]; i++) trees[vis[i * 32 + 27]] = [vis[i * 32 + 24], vis[i * 32 + 25], 0];
      const fc = await forest.choices(V.F, rd);
      for (let i = 0; i < a[1]; i++) trees[vis[i * 32 + 27]].push(fc.get(i) ?? -1);
      const wl = new Uint32Array(await rd(V.bind.wlist, nW * 512 * 4));
      for (let w = 0; w < nW; w++)
        for (let k = 0; k < a[25 + w * 8]; k++) trees[vis[wl[w * 512 + k] * 32 + 27]][2] = 1 + (w & 1);
      const cards = new Uint32Array(await rd(V.bind.cards, a[5] * 8)),
        tufts = [];
      for (let i = 0; i < a[5]; i++) tufts.push([vis[cards[i * 2] * 32 + 27], cards[i * 2 + 1], 0]);
      const gb = await rd(V.bind.gts, a[21] * 144),
        gf = new Float32Array(gb),
        gu = new Uint32Array(gb);
      for (let i = 0; i < a[21]; i++)
        tufts.push([
          gf[i * 36],
          gf[i * 36 + 1],
          gf[i * 36 + 2],
          gu[i * 36 + 31],
          gu[i * 36 + 28] + ':' + gu[i * 36 + 29],
        ]);
      return {
        trees,
        tufts,
        over: { chunks: a[17] > cfg.maxChunks, blades: a[18] > cfg.maxBladeChunks, sprigs: a[20] > cfg.maxSprigChunks },
      };
    },
    dispose() {
      draws.forEach((d) => d.remove());
      forest.dispose();
      g.dispose();
    },
  };
}
