import * as W from './bakewgsl.js';
import { joinPrims } from './prims.js';
import { VIEWS, NVW, layoutViews, basis, MIPS, GRID } from './views.js';
import { genMips } from '../gpu.js';

export const BAKE = {
  texels: 24e6,
  maxSide: 448,
  prims: 100000,
  depth: [3.0, 4.6],
  sunK: 1.0,
  skyK: 1.0,
  sharp: 0.8,
  wrap: 0.15,
  form: 0.3,
  clump: 0.7,
  local: 0.7,
  fill: 1.0,
  fillN: 1.0,
  topFill: 1.4,
  spread: 0.3,
  woodPush: 0.0,
  coh: 0.0,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const turn = (k) =>
  [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][k];
export const localSun = (sun, k) => {
  const [c, s] = turn(k);
  return [c * sun[0] + s * sun[2], sun[1], -s * sun[0] + c * sun[2]];
};

export function startBaker(g) {
  const p = Promise.all([
    g.compute('fx.expand', W.EXPAND),
    g.compute('fx.splatS', W.SPLAT(W.SUN_N, W.SUN_Z, 4, 0)),
    g.compute('fx.preS', W.PREFIX(W.SUN_N, W.SUN_Z, 4)),
    g.compute('fx.splatK', W.SPLAT(W.SKY_N, W.SKY_Z, W.NSKY, 4)),
    g.compute('fx.preK', W.PREFIX(W.SKY_N, W.SKY_Z, W.NSKY)),
    g.compute('fx.light', W.LIGHT),
    g.render('fx.draw', W.DRAW, { targets: ['rgba8unorm', 'rgba8unorm', 'rgba8unorm'] }),
    g.compute('fx.resolve', W.RESOLVE),
    g.compute('fx.depths', W.DEPTHS(GRID)),
    g.compute('fx.means', W.MEANS),
  ]);
  p.catch(() => {});
  return p;
}

function extentOf(Q, r, u, d) {
  let a0 = 1e9,
    b0 = 1e9,
    e0 = 1e9,
    a1 = -1e9,
    b1 = -1e9,
    e1 = -1e9;
  const rx = r[0],
    ry = r[1],
    rz = r[2],
    ux = u[0],
    uy = u[1],
    uz = u[2],
    dx = d[0],
    dy = d[1],
    dz = d[2];
  for (let i = 0; i < Q.length; i += 4) {
    const x = Q[i],
      y = Q[i + 1],
      z = Q[i + 2],
      q = Q[i + 3];
    const a = x * rx + y * ry + z * rz,
      b = x * ux + y * uy + z * uz,
      e = x * dx + y * dy + z * dz;
    a0 = Math.min(a0, a - q);
    a1 = Math.max(a1, a + q);
    b0 = Math.min(b0, b - q);
    b1 = Math.max(b1, b + q);
    e0 = Math.min(e0, e - q);
    e1 = Math.max(e1, e + q);
  }
  return [
    [a0, b0, e0],
    [a1, b1, e1],
  ];
}

export async function createBaker(g, pipes, { libs, models, bT, sun, tune, pMip, opt = {}, weight = null }) {
  const O = { ...BAKE, ...opt },
    dev = g.dev,
    t0 = performance.now();
  const PR = joinPrims(libs);
  const lay = layoutViews(models, { texels: O.texels, maxSide: O.maxSide, weight });
  const table = new Uint32Array(Math.max(1, PR.table.length) * 4);
  PR.table.forEach((t, i) => table.set([t.first, t.n, t.n, t.tn], i * 4));
  let wood = new Float32Array(1 << 20),
    nWood = 0,
    maxP = 1,
    maxW = 16,
    maxH = 16;
  const M = models.map((m, mi) => {
    const L = libs[m.lib],
      Lm = lay.per[mi],
      du = new Uint32Array(m.data.buffer, m.data.byteOffset, m.data.length);
    let area = 0,
      cnt = 0,
      tw = 0;
    for (let i = 0; i < m.count; i++) {
      const t = PR.table[L.t0 + du[i * 16 + 11]],
        s = m.data[i * 16 + 3];
      area += t.area * s * s;
      cnt += t.n;
      tw = Math.max(tw, t.tn);
    }
    const K = m.count
        ? clamp(
            Math.round(
              (O.prims * clamp((m.cr * (m.H - m.cb)) / 14, 0.6, 1.6) * (weight ? clamp(weight[mi], 0.3, 1.3) : 1)) /
                m.count,
            ),
            6,
            110,
          )
        : 0,
      KT = m.count ? Math.min(tw, L.needle ? 1 : 3) : 0;
    const Kc = Math.min(K, Math.max(1, Math.ceil((cnt / Math.max(1, m.count)) * 1.3)));
    const w0 = nWood;
    let F = m.fine;
    if (!F) {
      F = new Float32Array(m.nseg * 12);
      const su = new Uint32Array(m.segs.buffer, m.segs.byteOffset, m.segs.length);
      for (let i = 0; i < m.nseg; i++) {
        for (let k = 0; k < 8; k++) F[i * 12 + k] = m.segs[i * 16 + k];
        const q = su[i * 16 + 9];
        F[i * 12 + 8] = (q & 255) / 255;
        F[i * 12 + 9] = ((q >> 8) & 255) / 255;
        F[i * 12 + 10] = ((q >> 16) & 255) / 255;
      }
    }
    const tu = tune(L),
      thinK = tu.thin ?? 0.6;
    const nseg = F.length / 12,
      cap = 6000;
    let segs = [];
    for (let i = 0; i < nseg; i++) segs.push(i);
    if (nseg > cap) {
      const key = new Float64Array(nseg);
      for (let i = 0; i < nseg; i++) {
        const o = i * 12;
        key[i] = Math.hypot(F[o + 4] - F[o], F[o + 5] - F[o + 1], F[o + 6] - F[o + 2]) * (F[o + 3] + F[o + 7]);
      }
      segs.sort((a, b) => key[b] - key[a]);
      segs = segs.slice(0, cap);
    }
    for (const i of segs) {
      const o = i * 12;
      let ax = F[o],
        ay = F[o + 1],
        az = F[o + 2];
      const bx = F[o + 4],
        by = F[o + 5],
        bz = F[o + 6];
      if (ay < -0.1 && by < -0.1) continue;
      if (ay < -0.1) {
        const t = (-0.1 - ay) / (by - ay);
        ax += (bx - ax) * t;
        az += (bz - az) * t;
        ay = -0.1;
      }
      const hx = (bx - ax) / 2,
        hy = (by - ay) / 2,
        hz = (bz - az) / 2,
        len = 2 * Math.hypot(hx, hy, hz),
        r = (F[o + 3] + F[o + 7]) / 2;
      if (len < 1e-4) continue;
      const parts = clamp(Math.ceil(len / 0.6), 1, 8);
      for (let k = 0; k < parts; k++) {
        const t = ((k + 0.5) / parts) * 2 - 1,
          rr = F[o + 3] + ((F[o + 7] - F[o + 3]) * (k + 0.5)) / parts;
        const w = nWood * 16;
        if (w + 16 > wood.length) {
          const g2 = new Float32Array(wood.length * 2);
          g2.set(wood);
          wood = g2;
        }
        wood[w] = ax + hx * (1 + t);
        wood[w + 1] = ay + hy * (1 + t);
        wood[w + 2] = az + hz * (1 + t);
        wood[w + 3] = Math.max(rr, 0.002);
        wood[w + 4] = (hx / parts) * 1.04;
        wood[w + 5] = (hy / parts) * 1.04;
        wood[w + 6] = (hz / parts) * 1.04;
        wood[w + 7] = (len / parts) * 2 * rr;
        wood[w + 9] = 1;
        wood[w + 11] = F[o + 8];
        wood[w + 12] = 4;
        wood[w + 13] = 1;
        wood[w + 14] = (i * 0.618034 + k * 0.31) % 1;
        wood[w + 15] = F[o + 9] > 0.5 || m.dead ? 1 : Math.max(F[o + 10] * thinK, m.count && ay > m.cb ? 0.8 : 0) * 0.5;
        nWood++;
      }
    }
    const total = m.count * (Kc + KT) + (nWood - w0);
    maxP = Math.max(maxP, total);
    for (const v of Lm.vs) {
      maxW = Math.max(maxW, v.w);
      maxH = Math.max(maxH, v.h);
    }
    const ch = Math.max(0.5, m.H - m.cb),
      cross = Math.max(0.3, 0.75 * 2 * m.cr * ch * 0.6 + Math.PI * m.cr * m.cr * 0.4);
    const fill = L.needle ? O.fillN : O.fill;
    const G = L.needle ? 0.75 : 0.5,
      tau = (G * area * fill * fill) / cross;
    const ext = m.ext ?? m.v?.ext ?? tu.ext ?? 1;
    const k = area > 0 ? clamp(clamp(tau, O.depth[0], O.depth[1]) / tau, 0.15, 4) * ext : 1;
    const o = L.optics,
      kT = clamp(luma(o.T || [0, 0, 0]) / Math.max(luma(o.R), 1e-3), 0, 1.5);
    return { m, mi, L, Lm, K: Kc, KT, w0, nw: nWood - w0, total, k, kT, fill, tau, tu };
  });
  const bPrim = g.sbo(PR.data),
    bTab = g.sbo(table),
    bWood = g.sbo(wood.subarray(0, Math.max(1, nWood) * 16));
  wood = null;
  const U = GPUBufferUsage.STORAGE;
  let bEP,
    bEL,
    bVS,
    bVK,
    bIdx,
    scrV,
    dep,
    gPS,
    gPK,
    tmpAtlas,
    scratch = [];
  const tmp = (r) => (scratch.push(r), r);
  const bcAtlas = !!dev.vkBC7 && !(lay.W & 7) && !(lay.H & 7);
  const atlas = [0, 1, 2].map((i) => {
    const w = i < 2 ? lay.W : lay.W / 2,
      h = i < 2 ? lay.H : lay.H / 2,
      mips = i < 2 ? MIPS : MIPS - 1;
    return bcAtlas ? g.tex(w, h, 'bc7-rgba-unorm', { mips }) : g.tex(w, h, 'rgba8unorm', { mips, store: true });
  });
  const makeScratch = () => {
    bEP = tmp(g.buf(maxP * 64, U));
    bEL = tmp(g.buf(maxP * 48, U));
    bVS = tmp(g.buf(4 * W.SUN_N * W.SUN_N * W.SUN_Z * 4, U));
    bVK = tmp(g.buf(W.NSKY * W.SKY_N * W.SKY_N * W.SKY_Z * 4, U));
    const idx = new Uint32Array(maxP * 6);
    for (let i = 0; i < maxP; i++) {
      const v = i * 4,
        o = i * 6;
      idx[o] = v;
      idx[o + 1] = v + 1;
      idx[o + 2] = v + 2;
      idx[o + 3] = v;
      idx[o + 4] = v + 2;
      idx[o + 5] = v + 3;
    }
    bIdx = tmp(g.buf(idx.byteLength, GPUBufferUsage.INDEX, idx));
    scrV = [0, 1, 2].map(() =>
      tmp(dev.createTexture({ size: [SW, SH], format: 'rgba8unorm', usage: 20 })).createView(),
    );
    dep = tmp(dev.createTexture({ size: [SW, SH], format: 'depth32float', usage: 16 })).createView();
    tmpAtlas = bcAtlas
      ? [0, 1, 2].map((i) => {
          const w = i < 2 ? lay.W : lay.W / 2,
            h = i < 2 ? lay.H : lay.H / 2,
            mips = i < 2 ? MIPS : MIPS - 1;
          const t = tmp(
            dev.createTexture({
              size: [w, h],
              format: 'rgba8unorm',
              mipLevelCount: mips,
              usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.STORAGE_BINDING |
                GPUTextureUsage.COPY_SRC |
                GPUTextureUsage.COPY_DST,
            }),
          );
          t.view = t.createView();
          t.mip = (m) => t.createView({ baseMipLevel: m, mipLevelCount: 1, dimension: '2d' });
          return t;
        })
      : atlas;
  };
  const cols = Math.max(1, Math.min(NVW, Math.floor(4096 / (maxW * 2)))),
    rows = Math.max(
      1,
      Math.min(Math.ceil(NVW / cols), Math.floor(2048 / (maxH * 2)) || 1, Math.floor(3e6 / (cols * maxW * maxH * 4))),
    );
  const per = cols * rows,
    SW = cols * maxW * 2,
    SH = rows * maxH * 2;
  const nGrid = (GRID + 1) * (GRID + 1),
    bGrid = g.sbo(Math.max(1, models.length) * NVW * nGrid * 4);
  const BV = new Float32Array(Math.max(1, models.length) * NVW * 28);
  M.forEach((S) =>
    S.Lm.vs.forEach((v, i) => {
      const V = VIEWS[i],
        s = i % per,
        id = S.mi * NVW + i;
      const nf = S.m.count * S.K,
        want = v.w * v.h * 2.0;
      const share = nf ? clamp(want / nf, 0.3, 1) : 1;
      BV.set(
        [
          ...V.d,
          v.cz,
          ...V.r,
          v.cx,
          ...V.u,
          v.cy,
          v.hx,
          v.hy,
          v.hz,
          v.mpp / 2,
          (s % cols) * maxW * 2,
          Math.floor(s / cols) * maxH * 2,
          v.w * 2,
          v.h * 2,
          SW,
          SH,
          share,
          1 / Math.sqrt(share),
          v.x,
          v.y,
          id,
          0,
        ],
        id * 28,
      );
      v.share = share;
    }),
  );
  const bBV = g.sbo(BV);
  const [pExp, pSS, pPS, pSK, pPK, pL, pD, pR, pZ, pMean] = await pipes;
  const bStat = g.sbo(Math.max(1, models.length) * 32),
    bMean = g.sbo(Math.max(1, models.length) * 32),
    gMean = pMean.bind({ stat: bStat, means: bMean });
  const ND = 4 + W.NSKY;
  const fitDir = (S, d) => {
    const { r, u } = basis(d),
      P = S.m.pts,
      n = P.length / 4,
      c = S.Lm.c,
      st = Math.max(1, Math.floor(n / 600));
    if (!S.Q) {
      const Q = (S.Q = new Float64Array(Math.ceil(n / st) * 4));
      for (let i = 0, o = 0; i < n; i += st, o += 4) {
        Q[o] = P[i * 4] - c[0];
        Q[o + 1] = P[i * 4 + 1] - c[1];
        Q[o + 2] = P[i * 4 + 2] - c[2];
        Q[o + 3] = P[i * 4 + 3] + 0.1;
      }
    }
    const [lo, hi] = extentOf(S.Q, r, u, d);
    if (!n) {
      lo.fill(-1);
      hi.fill(1);
    }
    const ce = lo.map((v, k) => (v + hi[k]) / 2),
      he = lo.map((v, k) => Math.max(0.3, (hi[k] - v) / 2));
    return [...d, ce[2], ...r, ce[0], ...u, ce[1], ...he, 0];
  };
  for (const S of M) {
    S.P = new Float32Array(48);
    S.Pu = new Uint32Array(S.P.buffer);
    S.D = new Float32Array(ND * 16);
    const m = S.m,
      ch = Math.max(0.5, (m.H - m.cb) / 2);
    S.Pu.set([m.first, m.count, S.K, S.KT, S.w0, S.nw, S.total, S.mi + 1]);
    const Q = m.v?.bake ? { ...O, ...m.v.bake } : O;
    S.P.set(
      [
        ...S.Lm.c,
        S.Lm.bound,
        S.k * Q.sunK,
        S.k * Q.skyK,
        Q.sharp * (m.v?.dapple ?? 1),
        S.kT,
        S.fill * (m.v?.bake?.fill ?? 1),
        S.L.needle ? 1 : 0,
        Q.wrap,
        Q.form,
        m.cx,
        m.cb + ch,
        m.cz,
        Math.max(0.4, m.cr),
        ch,
        O.topFill,
        Q.under ?? S.tu.under ?? 0,
        Q.spread,
        Q.clump,
        Q.local,
        Q.coh,
        Q.woodPush,
      ],
      8,
    );
    W.SKYDIRS.forEach((d, i) => S.D.set(fitDir(S, d), (4 + i) * 16));
    S.bP = g.ubo(192);
    S.bD = g.sbo(S.D);
    S.batches = [];
    for (let f = 0; f < NVW; f += per) {
      const n = Math.min(per, NVW - f),
        bu = g.keep(g.buf(16, GPUBufferUsage.UNIFORM, new Uint32Array([S.mi * NVW + f, S.mi, 0, 0])));
      let share = 0;
      for (let i = f; i < f + n; i++) share = Math.max(share, S.Lm.vs[i].share);
      const nf = m.count * S.K,
        quads = Math.min(nf, Math.floor(nf * share) + 1) + (S.total - nf) + 1;
      S.batches.push({ n, quads: Math.min(maxP, quads), bu });
    }
  }
  const bindScratch = () => {
    makeScratch();
    for (const S of M) {
      const b = {
        P: S.bP,
        prims: bPrim,
        table: bTab,
        tufts: bT,
        wood: bWood,
        eps: bEP,
        dirs: S.bD,
        els: bEL,
        vsun: bVS,
        vsky: bVK,
        bvs: bBV,
      };
      S.g = { exp: pExp.bind(b), ss: pSS.bind({ ...b, vol: bVS }), sk: pSK.bind({ ...b, vol: bVK }), l: pL.bind(b) };
      for (const B of S.batches) {
        const bu = B.bu;
        B.d = pD.bind({ ...b, bu });
        B.r = pR.bind({
          bvs: bBV,
          bu,
          sa: scrV[0],
          sb: scrV[1],
          sc: scrV[2],
          da: tmpAtlas[0].mip(0),
          db: tmpAtlas[1].mip(0),
          dc: tmpAtlas[2].mip(0),
          stat: bStat,
        });
        B.z = pZ.bind({ bvs: bBV, bu, sc: scrV[2], grid: bGrid });
      }
    }
    gPS = pPS.bind({ vol: bVS });
    gPK = pPK.bind({ vol: bVK });
  };
  const freeScratch = () => {
    for (const r of scratch)
      try {
        r.destroy();
      } catch {}
    scratch = [];
    bEP = bEL = bVS = bVK = bIdx = scrV = dep = gPS = gPK = tmpAtlas = null;
    for (const S of M) {
      S.g = null;
      for (const B of S.batches) B.d = B.r = B.z = null;
    }
  };
  async function bake(sun, first) {
    bindScratch();
    try {
      await bakeNow(sun, first);
    } finally {
      freeScratch();
    }
  }
  async function bakeNow(sun, first) {
    let e = dev.createCommandEncoder(),
      work = 0;
    e.clearBuffer(bStat);
    const run = (c, p, bg, x, y = 1, z = 1) => {
      c.setPipeline(p.pipe);
      c.setBindGroup(0, bg);
      c.dispatchWorkgroups(x, y, z);
    };
    for (const S of M) {
      for (let k = 0; k < 4; k++) {
        const d = localSun(sun, k);
        S.P.set([...d, 0], 32 + k * 4);
        S.D.set(fitDir(S, d), k * 16);
      }
      dev.queue.writeBuffer(S.bP, 0, S.P);
      dev.queue.writeBuffer(S.bD, 0, S.D);
      if (!S.total) continue;
      e.clearBuffer(bVS);
      e.clearBuffer(bVK);
      const c = e.beginComputePass(),
        ng = Math.ceil(S.total / 64);
      run(c, pExp, S.g.exp, ng);
      run(c, pSS, S.g.ss, ng, 4);
      run(c, pPS, gPS, Math.ceil((4 * W.SUN_N * W.SUN_N) / 64));
      run(c, pSK, S.g.sk, ng, W.NSKY);
      run(c, pPK, gPK, Math.ceil((W.NSKY * W.SKY_N * W.SKY_N) / 64));
      run(c, pL, S.g.l, ng);
      c.end();
      for (const B of S.batches) {
        const rp = e.beginRenderPass({
          colorAttachments: scrV.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
          depthStencilAttachment: { view: dep, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'discard' },
        });
        rp.setPipeline(pD.pipe);
        rp.setBindGroup(0, B.d);
        rp.setIndexBuffer(bIdx, 'uint32');
        rp.drawIndexed(B.quads * 6, B.n);
        rp.end();
        const c2 = e.beginComputePass();
        run(c2, pR, B.r, Math.ceil(maxW / 8), Math.ceil(maxH / 8), B.n);
        if (first) run(c2, pZ, B.z, Math.ceil(nGrid / 64), B.n);
        c2.end();
        work += B.quads * B.n;
      }
      if (work > 4e6) {
        dev.queue.submit([e.finish()]);
        e = dev.createCommandEncoder();
        work = 0;
      }
    }
    {
      const c = e.beginComputePass();
      run(c, pMean, gMean, Math.ceil(Math.max(1, models.length) / 64));
      c.end();
    }
    dev.queue.submit([e.finish()]);
    tmpAtlas.forEach((t) => genMips(g, pMip, t));
    if (bcAtlas) {
      for (let i = 0; i < 3; i++) await dev.vkBC7(tmpAtlas[i], 1, atlas[i]);
    }
    await (first && g.vkLater ? g.vkLater(dev.queue) : dev.queue.onSubmittedWorkDone());
  }
  const tSetup = performance.now() - t0;
  await bake(sun, true);
  for (const S of M) S.Q = null;
  return {
    lay,
    atlas,
    bGrid,
    bMean,
    bake: (s) => bake(s, false),
    models: M,
    stats: {
      bakeMs: Math.round(performance.now() - t0),
      setupMs: Math.round(tSetup),
      atlas: [lay.W, lay.H],
      MB: Math.round((lay.W * lay.H * 9 * 1.33) / 1e6),
      prims: maxP,
      scale: +lay.scale.toFixed(2),
    },
  };
}
