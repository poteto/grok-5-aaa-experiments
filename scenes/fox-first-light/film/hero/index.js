import * as TXS_ from '../../film/rfx/host.js';

import { shader, vertexBuffer, indexBuffer, storageBuffer, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE } from '../../engine/renderer.js';
import * as COMPILE from '../../engine/compile.js';
import { withLight } from '../core/fl.js';
import { crownHooks, HEAD, SOLID, GEO, TWIG, TWIG_D, TWIG_SH, slim } from './wgsl.js';
import { startLoad } from './load.js';
import { dressKnob } from './dressknob.js';
import * as FINE_ from './fine/index.js';
import {
  viewsOf,
  vistaOf,
  vistaGrid,
  mine,
  routeOf,
  plan,
  fill,
  huntPiece,
  chooseLods,
  keepOut,
  seat,
  shapeGround,
  driftJob,
  toWorld,
} from './place.js';
import { VSTRIDE, TSTRIDE, XSTRIDE } from './pack.js';
import { KINDS, kindOf } from './gen/gen.js';
import { lodOf } from '../lod/core.js';
import { any as anyDense } from './dense/hook.js';
import { lowPoints } from '../light/trace/proxy.js';
import { heroLive } from './dense/live.js';
import * as TXM_ from '../rfx/mesh.js';

export const LOOK = {
  quality: 1,
  wind: 1,
  amb: 1.0,
  bark: 1.0,
  twig: 1.0,
  trans: 0.35,
  fmin: 1.3,
  cover: 1.0,
  relief: 1.0,
  selfShadow: 0.9,
  snow: 1.0,
  twigShadow: 0.8,
  sun: 1.0,
  rime: 0.12,
  dust: 1.0,
  crust: 1.2,
  peel: 0.5,
  snowTrans: 0.5,
  depthCut: 0.4,
  ao: 1.0,
  lod: 1.0,
  budget: 220000,
  twigBudget: 16000,
  on: 1,
  twigs: 1,
  twigDepth: 1,
  crownSun: 0.95,
  crownAmb: 1.1,
  warm: 0,
  dens: 0.9,
  fill: 0.6,
  flank: 0.3,
  sprayShadow: 0.4,
  detail: 1.0,
  crownGold: 0.4,
  bounce: 0.9,
  grown: 1,
  gRelief: 1,
  gLichen: 1,
  gFrost: 1,
  gThrough: 0.55,
  gCrust: 1.0,
  gWood: 1,
  gDust: 1,
  gShade: 1.2,
  gForm: 0.6,
  gLog: 1.4,
  gDamp: 1,
  gPale: 0.8,
  gPaleFill: 1.3,
  gPaleBase: 0.4,
  gPaleMark: 1,
  lx0: 0,
  lx1: 0,
  lx2: 0,
  lx3: 0,
  lx4: 0,
  lx5: 0,
  lx6: 0,
};

function makePipes(r, F) {
  const dev = r.device;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: { type: 'uniform' } },
      { binding: 1, visibility: 2, texture: { viewDimension: '2d-array' } },
      { binding: 2, visibility: 2, texture: { viewDimension: '2d-array' } },
      { binding: 3, visibility: 1, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: 2, texture: {} },
      { binding: 5, visibility: 2, texture: { viewDimension: '2d-array' } },
    ].concat(TXS_.barkLayout([])),
  });
  const pl = r.pipelineLayout([bgl]),
    spl = r.pipelineLayout([bgl], true);
  const base = (F.wgsl ? F.wgsl() : withLight(r.commonWGSL)) + HEAD,
    lite = (slim(r.commonWGSL) || r.commonWGSL) + HEAD;
  const m = shader(dev, base + TXS_.barkCode(SOLID), 'heroWood'),
    tm = shader(dev, base + crownHooks(base) + GEO + TWIG, 'heroTwig');
  const dm = shader(dev, lite + GEO + TWIG_D, 'heroTwigDepth'),
    sm = shader(dev, lite + TWIG_SH, 'heroShadow');
  const A = (l, offset, format) => ({ shaderLocation: l, offset, format });
  const vbl = [
    {
      arrayStride: VSTRIDE,
      attributes: [
        A(0, 0, 'float32x3'),
        A(1, 12, 'snorm8x4'),
        A(2, 16, 'float32x2'),
        A(3, 24, 'unorm8x4'),
        A(4, 28, 'unorm8x4'),
        A(5, 32, 'snorm8x4'),
        A(6, 36, 'unorm8x4'),
      ],
    },
    {
      arrayStride: XSTRIDE,
      attributes: [
        A(7, 0, 'float32x3'),
        A(8, 12, 'snorm8x4'),
        A(9, 16, 'unorm8x4'),
        A(10, 20, 'unorm8x4'),
        A(11, 24, 'float32x2'),
      ],
    },
  ];
  const off = (t) => ({ format: t.format, writeMask: 0 }),
    bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const blendT = [
    { format: OPAQUE_TARGETS[0].format, blend: { color: bl, alpha: { srcFactor: 'zero', dstFactor: 'one' } } },
    off(OPAQUE_TARGETS[1]),
  ];
  const roD = { format: DEPTH_STATE.format, depthWriteEnabled: false, depthCompare: 'greater' };
  const quad = (label, mod, vs, fs, targets, depthStencil, layout = pl) =>
    dev.createRenderPipeline({
      label,
      layout,
      vertex: { module: mod, entryPoint: vs },
      fragment: { module: mod, entryPoint: fs, targets },
      depthStencil,
    });
  return {
    bgl,
    pipes: {
      solid: dev.createRenderPipeline({
        label: 'heroWood',
        layout: pl,
        vertex: { module: m, entryPoint: 'hwVs', buffers: vbl },
        fragment: { module: m, entryPoint: 'hwFs', targets: OPAQUE_TARGETS },
        depthStencil: DEPTH_STATE,
        primitive: { cullMode: 'none' },
      }),
      twig: quad('heroTwig', tm, 'hwVsT', 'hwFsT', blendT, roD),
      twigD: quad('heroTwigD', dm, 'hwVsD', 'hwFsD', [OPAQUE_TARGETS[1]], DEPTH_STATE),
      sh: dev.createRenderPipeline({
        label: 'heroShadow',
        layout: spl,
        vertex: {
          module: sm,
          entryPoint: 'hwVsS',
          buffers: [
            { arrayStride: VSTRIDE, attributes: [A(0, 0, 'float32x3')] },
            { arrayStride: XSTRIDE, attributes: [A(7, 0, 'float32x3'), A(8, 12, 'snorm8x4')] },
          ],
        },
        depthStencil: DEPTH_STATE,
      }),
      tsh: quad('heroTwigShadow', sm, 'hwVsTS', 'hwFsTS', [], DEPTH_STATE, spl),
    },
  };
}

const conf = (ctx) => ({ ...(ctx.film?.layout?.heroWood || {}), ...(ctx.options?.heroWood || {}) });
let ST = null;
const state = (ctx) => (ST ||= { o: conf(ctx) });

export function early(ctx) {
  ST = { o: conf(ctx) };
  const src = ST.o.heroes || ctx.film.heroes || [];
  if (src.some((h) => mine(h)) || (ST.o.fill !== 0 && ST.o.fill !== false)) {
    let drifts = [];
    try {
      const w = ctx.world?.physics?.wind?.(0) || [0.8, 0.6],
        l = Math.hypot(w[0], w[1]) || 1;
      if (ST.o.drift !== 0)
        drifts = plan(ctx.film, ST.o)
          .map((it) => driftJob(it, [w[0] / l, w[1] / l]))
          .filter(Boolean);
    } catch {}
    ST.load = startLoad(ST.o.tex || 1024, {
      noWorkers: ctx.options.noWorkers || ST.o.noWorkers,
      drifts,
      grown: ST.o.grown !== 0,
    });
  }
}

export async function ground(g, ctx) {
  const S = state(ctx),
    F = ctx.film;
  const before = g.A.slice(),
    n = g.n,
    ts = g.ts,
    h0 = g.h0;
  S.before = (x, z) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x + h0) / ts - 0.5)),
      fz = Math.min(n - 1.001, Math.max(0, (z + h0) / ts - 0.5)),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      q = j * n + i;
    return (before[q] * (1 - u) + before[q + 1] * u) * (1 - v) + (before[q + n] * (1 - u) + before[q + n + 1] * u) * v;
  };
  S.h0 = h0;
  S.rd = routeOf(F);
  S.o = { ...S.o, rd: S.rd };
  S.items = plan(F, S.o);
  try {
    const E = Object.create(F, {
      height: { value: S.before },
      sunVisible: { value: () => 1 },
      slope: {
        value: (x, z, e = 0.5) =>
          Math.hypot(S.before(x + e, z) - S.before(x - e, z), S.before(x, z + e) - S.before(x, z - e)) / (2 * e),
      },
    });
    S.items.push(...fill(E, S.items, S.o));
  } catch (e) {
    console.warn('[herowood] fill skipped: ' + e);
  }
  if (S.o.drift !== 0) {
    const wind = g.hf ? [g.hf.wx ?? 0.8, g.hf.wz ?? 0.6] : null,
      pre = S.load ? await S.load.drifts() : null,
      t0 = performance.now();
    shapeGround(g, S.items, wind, S.o.drift ?? 1, S.rd, pre);
    if (S.load) S.load.stats.groundMs = Math.round(performance.now() - t0);
  }
}

export async function create(ctx) {
  const t0 = performance.now(),
    r = ctx.renderer,
    dev = r.device,
    F = ctx.film,
    W = ctx.world,
    S = state(ctx),
    O = S.o;
  ST = null;
  const items =
    S.items ||
    (() => {
      const a = plan(F, O);
      return a.concat(fill(F, a, O));
    })();
  try {
    items.push(...huntPiece(F, items, O));
  } catch (e) {
    console.warn('[herowood] hunt piece skipped: ' + e);
  }
  if (!items.length) {
    S.load?.end();
    return null;
  }
  const load =
    S.load || startLoad(O.tex || 1024, { noWorkers: ctx.options.noWorkers || O.noWorkers, grown: O.grown !== 0 });
  chooseLods(F, items, O);
  const K = O.clear === false ? [] : keepOut(F),
    vista = O.clear === false ? null : vistaOf(F);
  const H = (x, z) => (S.before && Math.max(Math.abs(x), Math.abs(z)) < S.h0 - 0.5 ? S.before(x, z) : F.height(x, z));
  const sun = F.sunDir || F.layout?.sun?.dir || r.sun?.dir || [0.8, 0.12, -0.5];
  const LX = lodOf(ctx),
    lxViews = LX.loaded && anyDense() ? LX.views(3) : null;
  const jobs = items.map((it) => {
    const st = (it.seat = seat(it, H));
    const reach = (it.form === 'elder' ? 13 : 9) * it.s + 2,
      near = [];
    for (let i = 0; i < K.length; i += 7) {
      const dx = K[i + 3] - K[i],
        dz = K[i + 5] - K[i + 2],
        u = Math.min(1, Math.max(0, ((it.x - K[i]) * dx + (it.z - K[i + 2]) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(K[i] + dx * u - it.x, K[i + 2] + dz * u - it.z) < reach) near.push(...K.slice(i, i + 7));
    }
    if (near.length && !it.src.hunt) st.keep = near;
    const vg = vistaGrid(vista, it);
    if (vg) st.vista = vg;
    return {
      kind: it.kind,
      seed: it.seed,
      form: it.form,
      lods: it.lods,
      hero: it.hero || 0,
      top: it.top || 0,
      face: it.face || null,
      maxSprays: it.maxSprays || 0,
      sun: [sun[0] * it.c + sun[2] * it.sn, sun[1], -sun[0] * it.sn + sun[2] * it.c],
      detail: it.detail,
      px: it.px,
      maxSegs: it.maxSegs,
      seat: st,
      ground: !it.shaped && O.drift !== 0 && it.best < 2,
      snow: it.snow,
      twigs: O.twigKeep ?? 1,
      grown: O.grown !== 0,
      lodx: lxViews ? { views: lxViews, mpp: it.mpp } : null,
      cost: (3 - it.best) * (it.kind === 'snag' || it.kind === 'tangle' ? 1 : 3),
    };
  });
  const { bgl, pipes } = makePipes(r, F);
  const work = Promise.all([load.ready, load.run(jobs)]);
  if (lxViews) TXM_.begin(ctx);
  const real = r.commonWGSL.includes('fn flShade('),
    vol = r.stages?.volumetric?.params,
    fog = real || !vol ? -1 : (vol.fogDensity || 0) * 0.6;
  const P = {
    ...LOOK,
    ...(real ? { fill: 0.35, flank: 0.5, sun: 1.2, warm: 0 } : { amb: 1.8, crownAmb: 1.7 }),
    quality: O.quality ?? 1,
    ...(O.look || {}),
  };
  const stats = {
    items: [],
    perShot: {},
    levels: {},
    totalTris: 0,
    totalTwigs: 0,
    mb: 0,
    load: load.stats,
    waitMs: 0,
    tris: 0,
    twigs: 0,
    sprays: 0,
  };
  const live = [];
  let vb,
    xb,
    ib,
    qb,
    ub,
    bg,
    ready = false,
    hasG = false;
  const U = new Float32Array(60);
  let DL = null;
  if (lxViews) FINE_.begin(ctx);
  const capsOf = (it, info) => {
    const wp = (a) => {
      const [x, z] = toWorld(it, a[0], a[2]);
      return [x, it.seat.y + a[1] * it.s, z];
    };
    return info.colliders.map((c) => ({ a: wp(c.a), b: wp(c.b), r: c.r * it.s }));
  };
  const tell = (it, info, top) => {
    if (it.src.hunt) it.shaped = true;
    else if (it.lying)
      for (const c of capsOf(it, info))
        F.addOccluder({
          x: (c.a[0] + c.b[0]) / 2,
          z: (c.a[2] + c.b[2]) / 2,
          r: Math.max(c.r, 0.5),
          h: Math.max(0.3, c.a[1] - it.seat.y + c.r),
        });
    else {
      const n = F.trees?.length;
      F.addTree({
        x: it.x,
        z: it.z,
        y: it.seat.y,
        r: info.radius * it.s * (it.kind === 'clump' ? 1.6 : 1),
        h: top,
        kind: it.kind === 'snag' ? 'snag' : it.kind === 'clump' ? 'clump' : it.kind === 'young' ? 'young' : 'mature',
        dense: it.kind === 'snag' ? 0.05 : it.kind === 'young' ? 0.2 : 0.3,
      });
      it.told = F.trees?.[n];
      if (F.admitShade && top > 6 && !(it.src.owner === 'hero' && F.has?.('trees') && !O.heroes))
        F.admitShade(it.x, it.z, top, 2, { force: true, dense: 0.3 });
    }
    it.said = true;
  };
  const shots = [];
  for (const v of viewsOf(F, 7)) {
    let e = shots[shots.length - 1];
    if (!e || e.id !== v.shot.id) shots.push((e = { id: v.shot.id, t0: v.shot.t0, V: [] }));
    e.V.push(v);
  }
  const api = {
    items: [],
    dist(x, z) {
      let d = 1e9;
      for (const t of api.items)
        for (const c of t.capsules) {
          const dx = c.b[0] - c.a[0],
            dz = c.b[2] - c.a[2],
            u = Math.min(1, Math.max(0, ((x - c.a[0]) * dx + (z - c.a[2]) * dz) / (dx * dx + dz * dz || 1)));
          d = Math.min(d, Math.hypot(x - c.a[0] - dx * u, z - c.a[2] - dz * u) - c.r);
        }
      return d;
    },
    kinds: Object.keys(KINDS),
    kindOf,
    stats,
    jobs,
  };
  const finish = async () => {
    const [T, built] = await work;
    await TXM_.ready(built);
    const mips = Math.log2(T.size) + 1;
    const tex = (data, label, size = T.size, count = T.count) => {
      const t = dev.createTexture({
        size: [size, size, count],
        format: 'rgba8unorm',
        mipLevelCount: size === T.size ? mips : Math.log2(size) + 1,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        label,
      });
      dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: size * 4, rowsPerImage: size }, [size, size, count]);
      generateMips(dev, t);
      return t.createView({ dimension: '2d-array' });
    };
    let nv = 0,
      ni = 0,
      nt = 0;
    for (const L of built)
      for (const p of L) {
        nv += p.nv;
        ni += p.idx.length;
        nt += p.nt + p.ns;
        if (p.dense?.crown) nt += p.dense.crown.nt + p.dense.crown.ns;
        if (p.denseErr) {
          console.error('[rlod] ' + p.denseErr);
          (globalThis.__filmErrors ||= []).push(p.denseErr);
        }
      }
    const VB = new Uint8Array(Math.max(1, nv) * VSTRIDE),
      IB = new Uint32Array(Math.max(3, ni)),
      TB = new Uint8Array(Math.max(1, nt) * TSTRIDE * 4);
    const XB = new Uint8Array(Math.max(1, nv) * XSTRIDE);
    let ov = 0,
      oi = 0,
      ot = 0;
    const sphere = (lo, hi) => ({
      c: lo.map((v, k) => (v + hi[k]) / 2),
      r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.1,
    });
    const box = (lo, hi) =>
      [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2).concat([0, 1, 2].map((k) => (hi[k] - lo[k]) / 2 + 0.1));
    items.forEach((it, k) => {
      const L = built[k];
      if (!L?.length) return;
      it.L = [];
      for (const p of L) {
        VB.set(new Uint8Array(p.vb, 0, p.nv * VSTRIDE), ov * VSTRIDE);
        if (p.xb) XB.set(new Uint8Array(p.xb, 0, p.nv * XSTRIDE), ov * XSTRIDE);
        for (let i = 0; i < p.idx.length; i++) IB[oi + i] = p.idx[i] + ov;
        TB.set(new Uint8Array(p.tb, 0, (p.nt + p.ns) * TSTRIDE * 4), ot * TSTRIDE * 4);
        it.L[p.lod] = {
          lod: p.lod,
          i0: oi,
          ni: p.idx.length,
          t0: ot,
          nt: p.nt,
          ns: p.ns,
          ch: p.chunks
            .filter((c) => c.ni || c.nt || c.ns)
            .map((c) => ({
              i0: oi + c.i0,
              ni: c.ni,
              t0: ot + c.t0,
              nt: c.nt,
              s0: ot + c.s0,
              ns: c.ns,
              a: c.ni ? box(c.lo, c.hi) : null,
              b: c.nt || c.ns ? box(c.tlo, c.thi) : null,
            })),
        };
        ov += p.nv;
        oi += p.idx.length;
        ot += p.nt + p.ns;
      }
      const p = L[0];
      it.dense = p.dense || null;
      if (it.dense?.crown) {
        const q = it.dense.crown;
        TB.set(new Uint8Array(q.tb, 0, (q.nt + q.ns) * TSTRIDE * 4), ot * TSTRIDE * 4);
        it.dc = {
          lod: -1,
          err: q.err,
          i0: 0,
          ni: 0,
          t0: ot,
          nt: q.nt,
          ns: q.ns,
          ch: q.chunks
            .filter((c) => c.nt || c.ns)
            .map((c) => ({
              i0: 0,
              ni: 0,
              t0: ot + c.t0,
              nt: c.nt,
              s0: ot + c.s0,
              ns: c.ns,
              a: null,
              b: box(c.tlo, c.thi),
            })),
        };
        ot += q.nt + q.ns;
      }
      Object.assign(it, sphere(p.lo, p.hi));
      it.info = p.info;
      it.top = p.hi[1] - it.seat.y;
      live.push(it);
      it.caps = capsOf({ x: it.x, z: it.z, s: it.s, c: Math.cos(it.rot), sn: Math.sin(it.rot), seat: it.seat }, p.info);
      it.low = lowPoints(p.vb, p.nv, VSTRIDE, it.seat.y);
      if (!it.said) tell(it, p.info, it.top);
      else if (it.told) it.told.h = it.top;
    });
    vb = vertexBuffer(dev, VB, 'heroVB');
    xb = vertexBuffer(dev, XB, 'heroXB');
    ib = indexBuffer(dev, IB, 'heroIB');
    const tb = storageBuffer(dev, TB, 'heroTB');
    const Q = new Uint32Array(Math.max(1, nt) * 6);
    for (let i = 0, o = 0; i < Q.length / 6; i++, o += 6) {
      const v = i * 4;
      Q[o] = v;
      Q[o + 1] = v + 1;
      Q[o + 2] = v + 2;
      Q[o + 3] = v + 1;
      Q[o + 4] = v + 3;
      Q[o + 5] = v + 2;
    }
    qb = indexBuffer(dev, Q, 'heroQB');
    ub = uniformBuffer(dev, 240, 'heroU');
    TXS_.barkMeshes(items, built, live, VB, XB);
    if (lxViews) DL = heroLive(LX, r, live);
    const GT = await load.grown;
    hasG = !!GT;
    const SP = await load.sprays;
    const spt = dev.createTexture({
      size: [SP[0].w, SP[0].h],
      format: 'rgba8unorm',
      mipLevelCount: SP.length,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label: 'heroSprays',
    });
    SP.forEach((m, i) =>
      dev.queue.writeTexture({ texture: spt, mipLevel: i }, m.data, { bytesPerRow: m.w * 4, rowsPerImage: m.h }, [
        m.w,
        m.h,
      ]),
    );
    bg = dev.createBindGroup({
      layout: bgl,
      entries: TXS_.barkBind(
        [
          { buffer: ub },
          tex(T.albedo, 'heroAlb'),
          tex(T.normal, 'heroNrm'),
          { buffer: tb },
          spt.createView(),
          GT ? tex(GT.data, 'heroGrown', GT.size, GT.count) : tex(new Uint8Array(4 * 8 * 4), 'heroGrown', 2, 8),
        ].map((resource, binding) => ({ binding, resource })),
      ),
    });
    Object.assign(stats, {
      items: live.map((t) => ({
        kind: t.kind,
        form: t.form,
        seed: t.seed,
        x: +t.x.toFixed(2),
        y: +t.seat.y.toFixed(2),
        z: +t.z.toFixed(2),
        s: +t.s.toFixed(2),
        rot: +t.rot.toFixed(2),
        lod: t.best,
        mpp: +t.mpp.toFixed(4),
        seen: [...t.seen].join(' '),
        auto: !!t.src.auto,
        why: t.src.why,
        hero: t.hero || 0,
        tris: t.L[t.best].ni / 3,
        twigs: t.L[t.best].nt,
        sprays: t.L[t.best].ns,
      })),
      totalTris: ni / 3,
      totalTwigs: nt,
      mb: +((VB.length + IB.byteLength + TB.length + Q.byteLength) / 1e6).toFixed(1),
      doneMs: Math.round(performance.now() - t0),
    });
    api.items = live.map((t) => ({
      kind: t.kind,
      form: t.form,
      seed: t.seed,
      x: t.x,
      y: t.seat.y,
      z: t.z,
      scale: t.s,
      rot: t.rot,
      height: t.top,
      radius: t.info.radius * t.s,
      center: t.c,
      bound: t.r,
      capsules: t.caps,
      low: t.low,
      src: t.src,
    }));
    ready = true;
    console.log('[herowood] ' + JSON.stringify(stats));
  };
  if (
    COMPILE.deferLoad &&
    pipes.solid?.ready &&
    O.defer !== 0 &&
    load.stats.workers &&
    items.every((it) => it.pre || it.src.hunt)
  ) {
    for (const it of items) tell(it, it.pre || { colliders: [] }, (it.pre?.top || 0) * it.s);
    api.items = items
      .filter((it) => it.pre)
      .map((t) => {
        const h = t.pre.top * t.s;
        return {
          kind: t.kind,
          form: t.form,
          seed: t.seed,
          x: t.x,
          y: t.seat.y,
          z: t.z,
          scale: t.s,
          rot: t.rot,
          height: h,
          radius: t.pre.radius * t.s,
          center: [t.x, t.seat.y + h / 2, t.z],
          bound: h / 2,
          capsules: capsOf(t, t.pre),
          src: t.src,
        };
      });
    stats.waitMs = Math.round(performance.now() - t0);
    const done = finish().catch((e) => {
      if (ctx.options.filmStrict) throw e;
      console.warn('[herowood] ' + (e.stack || e));
    });
    try {
      COMPILE.deferLoad(done);
    } catch {
      await done;
    }
  } else {
    await finish();
    stats.waitMs = stats.doneMs;
  }
  const planes = (m) => {
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
      a = row(0),
      b = row(1),
      w = row(3);
    return [
      [a, 1],
      [a, -1],
      [b, 1],
      [b, -1],
    ].map(([q, s]) => {
      const p = w.map((v, i) => v + s * q[i]),
        l = Math.hypot(p[0], p[1], p[2]) || 1;
      return p.map((v) => v / l);
    });
  };
  const seen = (Pl, d) => {
    for (const p of Pl) if (p[0] * d.c[0] + p[1] * d.c[1] + p[2] * d.c[2] + p[3] < -d.r) return false;
    return true;
  };
  let draws = [],
    tdraws = [];
  const pick = (it, l) => {
    for (l = Math.max(it.best, Math.min(2, l)); !it.L[l]; l--);
    return it.L[l];
  };
  const inBox = (Pl, d) => {
    for (const p of Pl)
      if (
        p[0] * d[0] + p[1] * d[1] + p[2] * d[2] + p[3] <
        -(Math.abs(p[0]) * d[3] + Math.abs(p[1]) * d[4] + Math.abs(p[2]) * d[5])
      )
        return false;
    return true;
  };
  const run = (R, s, n) => {
    const k = R.length;
    if (k && R[k - 1] + R[k - 2] === s) R[k - 1] += n;
    else R.push(s, n);
  };
  let crownShot = null;
  const crownAt = (it, eye, ppu) =>
    (it.dc.err / Math.max(0.5, Math.hypot(it.c[0] - eye[0], it.c[1] - eye[1], it.c[2] - eye[2]) - it.r * 0.5)) * ppu;
  const crownNear = (it, cv) => {
    if (cv.shot == null) return crownAt(it, cv.eye, cv.ppu);
    const key = LX.height();
    if (!crownShot || crownShot.key !== key) {
      crownShot = { key, m: new Map() };
      for (const s of LX.shots(9)) {
        const m = new Map();
        for (const q of live) if (q.dc) m.set(q, Math.max(...s.views.map((v) => crownAt(q, v.eye, key / (2 * v.ty)))));
        crownShot.m.set(s.id, m);
      }
    }
    return crownShot.m.get(cv.shot)?.get(it) ?? crownAt(it, cv.eye, cv.ppu);
  };
  const gather = (it, l, Pl, cv) => {
    const L = pick(it, l),
      A = [],
      B = [],
      C = [];
    let a = 0,
      b = 0,
      c2 = 0;
    const dl = DL && DL.has(it);
    let T_ = L;
    if (it.dc && cv) {
      if (crownNear(it, cv) > cv.threshold) T_ = it.dc;
    }
    for (const c of L.ch) {
      if (!dl && c.a && inBox(Pl, c.a)) {
        run(A, c.i0, c.ni);
        a += c.ni / 3;
      }
    }
    for (const c of T_.ch) {
      if (c.b && inBox(Pl, c.b)) {
        if (c.nt) {
          run(B, c.t0, c.nt);
          b += c.nt;
        }
        if (c.ns) {
          run(C, c.s0, c.ns);
          c2 += c.ns;
        }
      }
    }
    return { it, l: L.lod, A, B, C, a, b, c: c2 };
  };
  const levelFor = (it, cam, pa, lens, q) => {
    const d = Math.max(0.5, Math.hypot(it.c[0] - cam[0], it.c[1] - cam[1], it.c[2] - cam[2]) - it.r * 0.5);
    let mpp = (d * pa) / it.s / P.lod / (q * q);
    if (lens && lens.cocInf) {
      const cc = Math.min(lens.maxCoc || 20, Math.abs((lens.cocInf * (d - lens.focus)) / d));
      mpp *= 1 + cc * 0.08;
    }
    const b = Math.max(it.px || 0.01, it.hero ? 0.007 : 0);
    return { d, l: O.lod ?? it.lod ?? Math.max(it.best, q < 0.6 ? 1 : 0, mpp < b * 2.2 ? 0 : mpp < b * 5 ? 1 : 2) };
  };
  const lensOf = (c) => {
    const f = (c.focalMm || 10.1 / Math.tan((c.fovY * Math.PI) / 360)) / 1000,
      s = c.focusDist || 15;
    return {
      focus: s,
      cocInf: Math.min(7, ((0.5 * f * f) / ((c.fStop || 8) * Math.max(1, s - f)) / 0.02025) * 1080),
      maxCoc: 30,
    };
  };
  let held = '';
  const settle = () => {
    const q = Math.max(0.2, P.quality),
      capA = P.budget * q,
      capB = P.twigBudget * q;
    for (const e of shots) {
      const list = live
        .map((it) => {
          let l = 2,
            d = 1e9,
            vis = false;
          for (const v of e.V) {
            const k = levelFor(it, v.p, (2 * v.ty) / 1080, lensOf(v.c), q);
            l = Math.min(l, k.l);
            d = Math.min(d, k.d);
            const a = v.at(it.c);
            if (
              a[2] > -it.r &&
              Math.abs(a[0]) < 1 + it.r / (Math.max(a[2], 0.1) * v.tx) &&
              Math.abs(a[1]) < 1 + it.r / (Math.max(a[2], 0.1) * v.ty)
            )
              vis = true;
          }
          return { it, l, d, vis };
        })
        .sort((a, b) => b.d - a.d);
      const sum = (f) => list.reduce((s, g) => s + (g.vis ? f(pick(g.it, g.l)) : 0), 0);
      let ta = sum((L) => L.ni / 3),
        tb2 = sum((L) => L.nt);
      for (let pass = 0; pass < 2; pass++)
        for (const g of list) {
          const L = pick(g.it, g.l);
          if (!g.vis || L.lod !== pass || O.lod != null || (ta <= capA && (tb2 <= capB || L.nt < 500))) continue;
          const H2 = pick(g.it, pass + 1);
          ta += (H2.ni - L.ni) / 3;
          tb2 += H2.nt - L.nt;
          g.l = H2.lod;
        }
      e.list = list;
      stats.levels[e.id] = list
        .filter((g) => g.vis)
        .map((g) => g.it.kind + g.l)
        .join(' ');
    }
  };
  W.heroWood = api;
  (W.tunables ||= {}).herowood = P;
  const DK = dressKnob(W, F),
    gK = () => (hasG ? Math.max(0, P.grown * DK.strength * DK.wood) : 0);
  (W.probeFeatures ||= {}).herowood = (on) => {
    P.on = on ? 1 : 0;
  };
  const mod = {
    name: 'hero',
    order: 1100,
    listed: false,
    params: P,
    stats,
    staticShadow: true,
    api,
    dispose() {
      FINE_.dispose();
    },
    update(f) {
      if (!ready) return;
      const pa = (2 * Math.tan(f.cam.fovY / 2)) / r.height;
      U.set([
        pa,
        P.wind,
        P.amb,
        P.bark,
        P.twig,
        P.trans,
        P.fmin,
        P.cover,
        P.relief,
        P.selfShadow,
        P.snow,
        P.twigShadow,
        P.sun,
        P.rime,
        P.dust,
        P.crust,
        P.peel,
        P.snowTrans,
        P.depthCut,
        P.ao,
        P.crownSun,
        P.crownAmb,
        P.warm,
        P.dens,
        P.fill,
        P.flank,
        P.sprayShadow,
        fog,
        P.detail,
        P.crownGold,
        P.bounce,
        0,
        gK(),
        P.gRelief,
        P.gLichen,
        P.gFrost,
        P.gThrough,
        P.gCrust,
        P.gWood,
        P.gDust,
        P.gShade,
        P.gForm,
        P.gLog,
        P.gDamp,
        P.gPale,
        P.gPaleFill,
        P.gPaleBase,
        P.gPaleMark,
      ]);
      U[48] = LX.mode();
      U[49] = LX.params.self;
      U[50] = LX.on('trunk') ? 1 : 0;
      U[51] = LX.on('dead') ? 1 : 0;
      U[52] = LX.on('crown') ? 1 : 0;
      for (let k = 0; k < 7; k++) U[53 + k] = P['lx' + k] || 0;
      U[31] = FINE_.frame(f);
      dev.queue.writeBuffer(ub, 0, U);
      draws = [];
      tdraws = [];
      if (!P.on) {
        DL?.clear();
        stats.tris = stats.twigs = stats.sprays = 0;
        return;
      }
      const Pl = planes(f.viewProjNJ),
        cam = f.cam.position;
      let ta = 0,
        tb2 = 0;
      const key = P.quality + ':' + P.lod + ':' + P.budget + ':' + P.twigBudget;
      if (key !== held) {
        held = key;
        settle();
      }
      let e = f.cam.shotId != null && shots.find((s) => s.id === f.cam.shotId);
      if (!e) {
        e = shots[0];
        for (const s of shots) if (f.time >= s.t0 - 1e-4) e = s;
      }
      let list = e?.list;
      if (!list) {
        const pa = (2 * Math.tan(f.cam.fovY / 2)) / r.height,
          lens = r.lens?.(f);
        list = live
          .map((it) => ({ it, ...levelFor(it, cam, pa, lens, Math.max(0.2, P.quality)) }))
          .sort((a, b) => b.d - a.d);
      }
      const cv = LX.on('crown') && live.some((it) => it.dc) ? LX.view(f, 'crown') : null;
      if (DL) ta += DL.update(f);
      for (const k of list) {
        if (!seen(Pl, k.it)) continue;
        const g = gather(k.it, k.l, Pl, cv);
        if (!g.a && !g.b && !g.c) continue;
        draws.push(g);
        ta += g.a;
        tb2 += g.b;
      }
      stats.tris = ta;
      stats.twigs = tb2;
      if (cv) LX.report('crown', { heroTwigs: tb2 });
      stats.sprays = draws.reduce((s, g) => s + g.c, 0);
      if (O.track) {
        const id = F.shotAt?.(f.time) ?? '?';
        stats.perShot[id] = [ta, tb2, stats.sprays, draws.map((g) => g.it.kind + g.l).join(' ')];
        if (O.track > 1) {
          const m = ((stats.seen ||= {})[id] ||= {});
          for (const g of draws) {
            const k = live.indexOf(g.it);
            if (m[k] != null && m[k] !== g.l) stats.switches = (stats.switches || 0) + 1;
            m[k] = g.l;
          }
        }
      }
      tdraws = draws;
      draws = draws.slice().reverse();
    },
    shadowSource() {
      return [
        null,
        ready && P.on
          ? 1 + P.twigShadow + (P.twigs ? 10 : 0) + (gK() > 0 ? 100 + Math.min(1, gK()) : 0) + (DL ? DL.key() : 0)
          : 0,
      ];
    },
    drawShadow(p, c) {
      if (!ready || !P.on) return;
      const C = r.cascades,
        M = C?.mats?.[c],
        Pl = M && planes(M);
      const list = [];
      for (const it of live) {
        if (Pl && !seen(Pl, it)) continue;
        list.push(pick(it, Math.min(2, c || (it.hero ? 0 : 1))));
      }
      if (!list.length && !DL?.reaches?.((d) => !Pl || seen(Pl, d))) return;
      p.setBindGroup(2, bg);
      p.setPipeline(pipes.sh);
      p.setVertexBuffer(0, vb);
      p.setVertexBuffer(1, xb);
      p.setIndexBuffer(ib, 'uint32');
      if (DL) {
        for (const it of live) {
          if ((Pl && !seen(Pl, it)) || DL.has(it) || (LX.casts && LX.on() && !LX.casts(c, it.r * 1.2))) continue;
          const L = pick(it, Math.min(2, c || (it.hero ? 0 : 1)));
          if (L.ni) p.drawIndexed(L.ni, 1, L.i0);
        }
        DL.drawShadow(p, c, (d) => !Pl || seen(Pl, d));
      } else for (const L of list) if (L.ni) p.drawIndexed(L.ni, 1, L.i0);
      if (P.twigs && P.twigShadow > 0) {
        p.setPipeline(pipes.tsh);
        p.setIndexBuffer(qb, 'uint32');
        for (const L of list) if (L.nt + L.ns) p.drawIndexed((L.nt + L.ns) * 6, 1, L.t0 * 6);
      }
    },
    drawOpaque(p) {
      if (!draws.length && !DL) return;
      p.setPipeline(pipes.solid);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, bg);
      p.setVertexBuffer(0, vb);
      p.setVertexBuffer(1, xb);
      p.setIndexBuffer(ib, 'uint32');
      for (const g of draws) for (let i = 0; i < g.A.length; i += 2) p.drawIndexed(g.A[i + 1], 1, g.A[i]);
      if (DL) DL.draw(p);
    },
    drawTransparent(p) {
      if (!P.twigs || !(stats.twigs + stats.sprays)) return;
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, bg);
      p.setIndexBuffer(qb, 'uint32');
      p.setPipeline(pipes.twig);
      for (const g of tdraws) {
        for (let i = 0; i < g.B.length; i += 2) p.drawIndexed(g.B[i + 1] * 6, 1, g.B[i] * 6);
        for (let i = 0; i < g.C.length; i += 2) p.drawIndexed(g.C[i + 1] * 6, 1, g.C[i] * 6);
      }
    },
    drawTransparentDepth(p) {
      if (!P.twigs || !P.twigDepth || P.quality < 0.6 || !stats.twigs) return;
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, bg);
      p.setIndexBuffer(qb, 'uint32');
      p.setPipeline(pipes.twigD);
      for (const g of draws) for (let i = 0; i < g.B.length; i += 2) p.drawIndexed(g.B[i + 1] * 6, 1, g.B[i] * 6);
    },
  };
  return mod;
}
