import { startBaker, createBaker } from './bake.js';
import { crownBody, standLight, SSTRIDE } from './stand.js';
import { VIEWS, NVW, GRID } from './views.js';
import * as D from './drawwgsl.js';
import { createGroundShadow } from './ground.js';

export const FOREST_DEFAULTS = { ...D.KNOBS, nearMatch: 0.7, bake: null };
const TIERS = [8, 4, 1];

export function declareForest(g, SHD) {
  const pre = SHD.FRAME + SHD.LIGHT;
  return {
    pipes: startBaker(g),
    SPLIT: g.decl(SHD.FRAME + SHD.SHARED_LIGHT + D.FSPLIT, 1, 4),
    FAR: g.decl(pre + D.crownShader(), 1, 3),
    CAST: g.decl(SHD.COMMON + D.FCAST, 1, 3),
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export const STAND_LOOK = { level: 0.1, hue: [1.02, 1.04, 0.4], keepLevel: 0.45, keepHue: 0.5 };
export function crownGain(o, tu = {}) {
  const R = o.R || [0.08, 0.1, 0.04],
    T = o.T || [0, 0, 0],
    Y = o.young || R,
    B = o.Rback || R;
  const e = [0, 1, 2].map((i) => Math.max(1e-3, R[i] * 0.7 + Y[i] * 0.15 + B[i] * 0.15 + T[i] * 0.3));
  const l = luma(e),
    K = STAND_LOOK,
    hl = luma(K.hue);
  const lt = K.level * Math.pow(l / K.level, K.keepLevel);
  const g = tu.crown ?? 1;
  return e.map((v, i) => {
    const h = (v / l) * K.keepHue + (K.hue[i] / hl) * (1 - K.keepHue);
    return Math.min(2.5, Math.max(0.3, (h * lt) / v)) * (Array.isArray(g) ? g[i] : g);
  });
}

const NEAR_TRIM = [0.95, 0.93, 0.8];

export function nearGain(L, tu, cfg) {
  const g = crownGain(L.optics, tu),
    k = cfg.nearMatch ?? 0.7,
    c = L.needle ? [cfg.fCR, cfg.fCG, cfg.fCB] : [cfg.fLR, cfg.fLG, cfg.fLB];
  return g.map(
    (v, i) =>
      (1 + (v * [cfg.fR, cfg.fG, cfg.fB][i] * cfg.fGain * c[i] - 1) * k) *
      (1 + (NEAR_TRIM[i] - 1) * Math.min(1, k / 0.7)),
  );
}

export async function createForest(ctx, g, decl, o) {
  const { libs, models, bT, sun, cfg, CAP, TD, pMip, tune } = o,
    dev = g.dev;
  const pSplit = ctx.compute({ label: 'fx.split', code: decl.SPLIT.src, entry: 'main', layouts: [decl.SPLIT.bgl] });
  pSplit.catch(() => {});
  const pGS = createGroundShadow(ctx, g, cfg);
  let weight = null;
  if (o.N > 50 && !cfg.capacity) {
    const use = new Float32Array(models.length),
      seen = new Float32Array(models.length);
    const eyes = (ctx.shots || [])
      .filter((s) => s.mid && s.lodEye && s.mid.target)
      .map((s) => {
        const e = s.lodEye,
          f = [0, 1, 2].map((k) => s.mid.target[k] - e[k]),
          l = Math.hypot(...f) || 1,
          ty = Math.tan(((s.mid.fovY || 45) * Math.PI) / 360);
        return { e, f: f.map((v) => v / l), ppu: 540 / ty, cos: Math.cos(Math.min(1.5, Math.atan(ty * 1.9))) };
      });
    for (let i = 0; i < o.N; i++) {
      const q = i * 16,
        mi = TD[q + 7] | 0,
        m = models[mi],
        sz = Math.max(m.H, m.cr * 2) * TD[q + 3];
      use[mi] += TD[q + 3];
      for (const E of eyes) {
        const x = TD[q] - E.e[0],
          y = TD[q + 1] + (m.H * TD[q + 3]) / 2 - E.e[1],
          z = TD[q + 2] - E.e[2],
          d = Math.hypot(x, y, z) || 1;
        if ((x * E.f[0] + y * E.f[1] + z * E.f[2]) / d < E.cos) continue;
        const px = (sz / d) * E.ppu;
        if (px < cfg.farPx * 1.1 && px > seen[mi]) seen[mi] = px;
      }
    }
    weight = Array.from(use, (u, i) =>
      u <= 0
        ? 0.3
        : models[i].v?.set
          ? (models[i].v.tex ?? 1.6)
          : models[i].v?.hero
            ? 1.6
            : clamp(0.8 + 0.06 * Math.log2(1 + u), 0.85, 1.15) *
              (eyes.length ? clamp(0.75 + seen[i] / 300, 0.85, 1.5) : 1),
    );
  }
  g.vkLater = ctx.vkTrees?.later;
  const B = await createBaker(g, decl.pipes, { libs, models, bT, sun, tune, pMip, opt: cfg.bake || {}, weight });
  const bodies = models.map((m) => crownBody(m));
  const nm = Math.max(1, models.length),
    nGrid = (GRID + 1) ** 2,
    gq = Math.ceil((nm * NVW * nGrid) / 4);
  const v0 = 1 + nm * 3,
    g0 = v0 + nm * NVW * 4,
    m0 = g0 + gq;
  const FD = new Float32Array((m0 + nm * 2) * 4);
  FD.set([v0, g0, m0, 0]);
  B.models.forEach((S, i) => {
    const b = bodies[i];
    FD.set(
      [...S.Lm.c, S.Lm.bound, S.kT, b.y, b.hy, Math.max(0.5, b.r), ...crownGain(S.L.optics, S.tu), S.m.count ? 1 : 0],
      (1 + i * 3) * 4,
    );
    S.Lm.vs.forEach((v, k) =>
      FD.set(
        [
          v.x / B.lay.W,
          v.y / B.lay.H,
          v.w / B.lay.W,
          v.h / B.lay.H,
          v.cx,
          v.cy,
          v.hx,
          v.hy,
          v.cz,
          v.hz,
          1 / v.mpp,
          0,
          ...VIEWS[k].d,
          VIEWS[k].e,
        ],
        (v0 + (i * NVW + k) * 4) * 4,
      ),
    );
  });
  const bFD = g.sbo(FD);
  const copy = () =>
    g.run((e) => {
      if (!models.length) return;
      e.copyBufferToBuffer(B.bGrid, 0, bFD, g0 * 16, models.length * NVW * nGrid * 4);
      e.copyBufferToBuffer(B.bMean, 0, bFD, m0 * 16, models.length * 32);
    });
  copy();
  const SD = new Uint32Array((1 + CAP * 4) * 4);
  SD[0] = 1 + CAP * 4;
  const bSD = g.sbo(SD.byteLength);
  let cur = sun,
    N = o.N,
    fixed = o.fixed;
  const relight = () => {
    const t = performance.now();
    const S = standLight(TD, N, CAP, models, bodies, cur),
      su = new Uint32Array(S.out.buffer);
    for (let i = 0; i < N; i++) su[i * SSTRIDE + 15] = (fixed && +fixed[i]) || 0;
    SD.set(su, 4);
    dev.queue.writeBuffer(bSD, 0, SD);
    stats.standMs = Math.round(performance.now() - t);
  };
  const stats = { ...B.stats };
  relight();
  const GS = await pGS;
  GS?.update(TD, N, models, cur);
  const nk = Math.ceil(D.KKEYS.length / 4) * 4,
    lcap = CAP * 2;
  const shared = { fd: bFD, fstand: bSD, fa: B.atlas[0], fb: B.atlas[1], fc: B.atlas[2] };
  const split = await pSplit;
  const A0 = new Uint32Array(TIERS.length * 8),
    idx = [],
    uT = [];
  TIERS.forEach((G, t) => {
    A0.set([G * G * 6, 0, idx.length, 0, 0], t * 5);
    for (let y = 0; y < G; y++)
      for (let x = 0; x < G; x++) {
        const a = y * (G + 1) + x,
          b = a + G + 1;
        idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    uT.push(g.keep(g.buf(16, GPUBufferUsage.UNIFORM, new Uint32Array([lcap * t, G, 0, 0]))));
  });
  const bA0 = g.keep(g.buf(A0.byteLength, GPUBufferUsage.COPY_SRC, A0));
  const bIdx = g.keep(g.buf(idx.length * 2, GPUBufferUsage.INDEX, new Uint16Array(idx)));
  return {
    stats,
    baker: B,
    shared,
    inv: [1 / B.lay.W, 1 / B.lay.H],
    view(bind) {
      const V = { U: new Float32Array(nk + 8), bU: g.ubo((nk + 8) * 4), bA: g.sbo(A0, GPUBufferUsage.INDIRECT) };
      const b = {
        ...bind,
        ...shared,
        FX: V.bU,
        fargs: V.bA,
        flist: g.sbo(lcap * TIERS.length * 16),
        flight: g.sbo(CAP * 128),
      };
      V.list = b.flist;
      V.split = decl.SPLIT.bind(b);
      V.bg = uT.map((FL) => decl.FAR.bind({ ...b, FL }));
      return V;
    },
    prepare(enc, V) {
      D.KKEYS.forEach((k, i) => (V.U[i] = cfg[k] ?? D.KNOBS[k]));
      V.U.set([1 / B.lay.W, 1 / B.lay.H, lcap, 0], nk);
      dev.queue.writeBuffer(V.bU, 0, V.U);
      enc.copyBufferToBuffer(bA0, 0, V.bA, 0, A0.byteLength);
    },
    async choices(V, rd) {
      const a = new Uint32Array(await rd(V.bA, A0.byteLength)),
        out = new Map();
      const l = new Uint32Array(await rd(V.list, (lcap * (TIERS.length - 1) + a[(TIERS.length - 1) * 5 + 1]) * 16));
      TIERS.forEach((_, t) => {
        for (let i = lcap * t; i < lcap * t + a[t * 5 + 1]; i++)
          if (!l[i * 4 + 2]) out.set(l[i * 4], l[i * 4 + 1] * 4 + t);
      });
      return out;
    },
    draw(rp, V, main) {
      rp.setIndexBuffer(bIdx, 'uint16');
      for (let t = main ? 0 : TIERS.length - 1; t < TIERS.length; t++) {
        rp.setBindGroup(1, V.bg[t]);
        rp.drawIndexedIndirect(V.bA, t * 20);
      }
    },
    split(c, V) {
      c.setPipeline(split);
      c.setBindGroup(1, V.split);
      c.dispatchWorkgroups(Math.max(1, Math.ceil(N / 64)));
    },
    setTrees(n, fx) {
      N = n;
      fixed = fx;
      relight();
      GS?.update(TD, N, models, cur);
    },
    dispose() {
      GS?.dispose();
    },
    async setSun(d) {
      cur = d;
      relight();
      GS?.update(TD, N, models, cur);
      await B.bake(d);
      copy();
    },
  };
}
