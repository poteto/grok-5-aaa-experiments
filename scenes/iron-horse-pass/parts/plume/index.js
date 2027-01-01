import { tune, tuneOn, tuneGain } from './fume-tune.js';
//
import { PARAMS, LIVE, KNOBS } from './params.js';
import { wlFrame } from './wisp-light-ctl.js';
import { sampleHistory, simulate, shedRolls, ROLL_RATE, makeModes, KEYS, KA, NV, keyC } from './flow.js';
import { condensationTable, F_LO, F_HI, F_N } from './thermo.js';
import { simWGSL } from './sim.wgsl.js';
import { makeHeads, schedule } from './schedule.js';
import { createLobes } from './lobes.js';
import { shapeMasses, shapeHeads, markPuffs, distant } from './silhouette.js';
import { disperse, disperseBursts } from './disperse.js';
import { makeClusters, fillClusters, KMAX, KSTRIDE } from './cauli.js';
import { createTurbulence } from './turbulence.js';
import { setVapor, joinAt } from './vapor-wisp.js';
import { fsShape, fsStem, fsHead, fsLobes, fsLife, fsView, fsHeads } from './fume-shape.js';
import { createFumeWisp } from './fume-wisp.js';
import { cauliWGSL, bakeKnobs } from './draw.wgsl.js';
import {
  own,
  scatterWGSL,
  resolveWGSL,
  fillWGSL,
  lightWGSL,
  marchWGSL,
  compWGSL,
  NK,
  NSEG,
  NSPINE,
  NEDDY,
  NPUFF,
  NHEAD,
  fillLimit,
} from './draw.wgsl.js';

export default {
  name: 'plume',
  startEarly: 'engine', //
  lateAfter: 'train', //
  physicsSpec(desc, ctx) {
    if (ctx.query?.has?.('keepstack')) return;
    //
    if (Array.isArray(desc.jets)) for (const j of desc.jets) if (j.kind === 'stack') j.steam = 0;
  },
  async init(ctx) {
    let pre = null;
    if (!ctx.baking && ctx.afterPhysics) {
      if (ctx.ahead && ctx.frameBGL)
        try {
          pre = prepare(ctx);
        } catch {
          pre = null;
        }
      await ctx.afterPhysics;
    }
    if (ctx.baking || !ctx.train) {
      pre?.drop();
      return {};
    }
    const inst = {};
    let live = null;
    inst.lateInit = async () => {
      if (ctx.train?.stackAt && ctx.train.state && ctx.frameBGL) {
        live = await build(ctx, pre);
        Object.assign(inst, live);
      } else pre?.drop();
    };
    inst.update = (t, fr) => live?.update(t, fr);
    inst.steamShadow = (t) => (live?.steamShadow ? live.steamShadow(t) : []);
    inst.post = (e, tg) => live?.post(e, tg);
    return inst;
  },
};

//
const fixedC = (ctx, P, ref) => {
  const G3 = ref ? [352, 96, 96] : [256, 64, 64];
  return {
    LN: P.dK > 0 && P.yNest > 0 ? 96 : 64,
    farTau: P.farTau,
    farE: P.farE,
    farD: P.farD,
    fogA: /fn\s+fogApply\s*\(/.test(ctx.commonWGSL || ''),
    RR: ROLL_RATE,
    RW: ref ? 8 : 5,
    lobe: P.lobe,
    ref,
    KEYS,
    KA,
    c: keyC(P.life),
    life: P.life,
    NV,
    SL: P.slices,
    NL: ref ? 48 : P.lanes,
    NM: 26,
    NH: 10,
    SUB: ref ? 3 : 2,
    VMAX: 2.3,
    FLO: F_LO,
    FHI: F_HI,
    GX: G3[0],
    GY: G3[1],
    GZ: G3[2],
    NA: ref ? 10 : 5,
    STEPS: ref ? 240 : 96,
    LSTEPS: ref ? 12 : 8,
    LGROW: ref ? 1.32 : 1.55,
  };
};
//
const steady = (code) =>
  ['NSLUG', 'NGRP'].reduce(
    (s, k) =>
      (s.match(new RegExp('\\b' + k + '\\b', 'g')) || []).length === 1
        ? s.replace(new RegExp(' ?const ' + k + ' = [^;]*;'), '')
        : s,
    code,
  );
const drawCode = (C) =>
  [scatterWGSL(C), resolveWGSL(C), fillWGSL(C), lightWGSL(C), marchWGSL(C), cauliWGSL(C)].map(steady);
function prepare(ctx) {
  //
  const Q = ctx.engine?.params,
    P = { ...PARAMS };
  for (const k in P) {
    const v = Q?.get?.('pl_' + k) ?? (ctx.query?.has?.('pl_' + k) ? +ctx.query.get('pl_' + k) : undefined);
    if (Number.isFinite(v)) P[k] = v;
  }
  P.life = fsLife(P);
  const C = { ...fixedC(ctx, P, ctx.quality === 'ref'), N: 946, G: 244, NR: 452, RT0: -14.970833333333333 };
  const turb = createTurbulence(ctx.device);
  turb.ready.catch(() => {});
  bakeKnobs(P);
  const K = compile(ctx, drawCode(C), true);
  const simCode = simWGSL(C);
  const simP = ctx
    .shader(simCode, 'plume-sim')
    .then((module) =>
      ctx.device.createComputePipelineAsync({
        layout: ctx.device.createPipelineLayout({ bindGroupLayouts: [K.LSim] }),
        compute: { module, entryPoint: 'main' },
      }),
    );
  simP.catch(() => {});
  return {
    turb,
    K,
    simCode,
    simP,
    drop() {
      turb.ready
        .catch(() => {})
        .then(() => {
          turb.shape?.destroy();
          turb.warp?.destroy();
        });
    },
  };
}

//
function compile(ctx, code, guess = false, had = null) {
  const d = ctx.device;
  const reuse = (i) =>
    had && ((i > 4 && i < 8) || had.code[i > 7 ? 5 : i] === code[i > 7 ? 5 : i]) ? had.jobs[i] : null;
  const skip = () => false;
  const CS = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const layout = (vis, list) =>
    d.createBindGroupLayout({
      entries: list.map((t, binding) => {
        const e = { binding, visibility: vis };
        if (t === 'u') e.buffer = {};
        else if (t === 'r') e.buffer = { type: 'read-only-storage' };
        else if (t === 'w') e.buffer = { type: 'storage' };
        else if (t === 't2') e.texture = {};
        else if (t === 't3') e.texture = { viewDimension: '3d' };
        else if (t === 'd') e.texture = { sampleType: 'depth' };
        else if (t === 'st') e.storageTexture = { format: 'rgba16float', viewDimension: '3d' };
        return e;
      }),
    });
  //
  const common = ctx.commonWGSL;
  const L1 = layout(CS, ['u', 'r', 'r', 'r', 'r', 'w']),
    LR = layout(CS, ['u', 'r', 'st', 'st']),
    LF = layout(CS, ['u', 't3', 't3', 't3', 't3', 'st']),
    LL = layout(CS, ['u', 't3', 'st']),
    LD = layout(GPUShaderStage.FRAGMENT, ['u', 't3', 't3', 'd', 't3', 't3', 't2', 't2']);
  const LK = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: {} },
      { binding: 6, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '3d' } },
      { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '3d' } },
    ],
  });
  const LSim = layout(CS, ['r', 'r', 'r', 'r', 'w', 'u', 'r', 'r']);
  const cpl = (l, entry, i) =>
    reuse(i) ||
    (skip(i)
      ? null
      : ctx
          .shader(common + '\n' + own(code[i]), 'plume-' + entry)
          .then((module) =>
            d.createComputePipelineAsync({
              label: entry,
              layout: d.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, l] }),
              compute: { module, entryPoint: entry },
            }),
          ));
  const over = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const LC = d.createBindGroupLayout({
    entries: [{ texture: {} }, { texture: {} }, { texture: { sampleType: 'depth' } }, { buffer: {} }].map(
      (e, binding) => ({ ...e, binding, visibility: GPUShaderStage.FRAGMENT }),
    ),
  });
  const compMod = had ? null : ctx.shader(compWGSL, 'plume-comp'),
    compLay = d.createPipelineLayout({ bindGroupLayouts: [LC] });
  const mkComp = async (fmt, entry = 'fs', blend = over) => {
    const m = await compMod;
    return d.createRenderPipelineAsync({
      layout: compLay,
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: entry, targets: [{ format: fmt, ...(blend ? { blend } : {}) }] },
    });
  };
  const jobs = [
    cpl(L1, 'scatter', 0),
    cpl(LR, 'resolve', 1),
    cpl(LF, 'fill', 2),
    cpl(LL, 'light', 3),
    reuse(4) ||
      (skip(4)
        ? null
        : ctx
            .shader(common + '\n' + own(code[4]), 'plume-march')
            .then((m) =>
              d.createRenderPipelineAsync({
                layout: d.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, LD] }),
                vertex: { module: m, entryPoint: 'vs' },
                fragment: {
                  module: m,
                  entryPoint: 'fs',
                  targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }],
                },
              }),
            )),
    reuse(5) || mkComp('rgba16float'),
    reuse(6) || mkComp('rg16float', 'fv', 0),
    reuse(7) ||
      compMod.then((m) =>
        d.createRenderPipelineAsync({
          layout: compLay,
          vertex: { module: m, entryPoint: 'va' },
          fragment: { module: m, entryPoint: 'fa', targets: [{ format: 'rgba16float', blend: over }] },
        }),
      ),
    reuse(8) ||
      (skip(8)
        ? null
        : ctx
            .shader(common + '\n' + own(code[5]), 'plume-cauli')
            .then((m) =>
              d.createRenderPipelineAsync({
                layout: d.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, LK] }),
                vertex: { module: m, entryPoint: 'kvs' },
                fragment: {
                  module: m,
                  entryPoint: 'kfs',
                  targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }],
                },
                depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
              }),
            )),
  ];
  for (const j of jobs) j?.catch(() => {});
  const pipes = Promise.all(jobs);
  pipes.catch(() => {});
  return { code, jobs, pipes, L1, LR, LF, LL, LD, LSim, LC, LK, kP: jobs[8] };
}

async function build(ctx, pre = null) {
  const T0 = performance.now();
  const d = ctx.device,
    ref = ctx.quality === 'ref';
  const P = { ...PARAMS };
  const sr = ctx.train.anchors?.stackRadius;
  if (Number.isFinite(sr) && sr > 0.05) P.bore = Math.min(0.3, sr * 0.75);
  for (const k in P) P[k] = ctx.param('pl_' + k, P[k]);
  if (ctx.watch && ctx.dev !== false)
    for (const k of LIVE)
      ctx.watch(
        'pl_' + k,
        PARAMS[k],
        (v) => {
          P[k] = v;
        },
        { min: 0, max: Math.max(1, PARAMS[k] * 4), step: PARAMS[k] / 50 || 0.01 },
      );
  const turb = pre?.turb || createTurbulence(d);
  turb.ready.catch(() => {});
  const H = sampleHistory(ctx, P),
    S = simulate(ctx, H, P);
  shapeMasses(S, P, KEYS);
  fsShape(S, P, KEYS);
  const FV = disperseBursts(tune(fsView(disperse(distant(P, S.W), P, S, ctx.layout?.SUN_DIR), P, S)), P, S, ctx);
  const cpuMs = performance.now() - T0;
  const N = S.slugs.length,
    G = S.groups.length;
  if (N < 3) return { update() {}, post() {} };
  const SL = P.slices,
    NL = ref ? 48 : P.lanes;
  //
  let maxLive = 0;
  for (let i = 0, j = 0; i < N; i++) {
    while (S.slugs[i].t - S.slugs[j].t > P.life) j++;
    maxLive = Math.max(maxLive, i - j + 2);
  }
  maxLive = Math.min(maxLive, 1100);
  const NH = 10,
    NM = 26;
  const G3 = ref ? [352, 96, 96] : [256, 64, 64];
  const rolls = shedRolls(S, P);
  const C = {
    LN: P.dK > 0 && P.yNest > 0 ? 96 : 64,
    farTau: P.farTau,
    farE: P.farE,
    farD: P.farD,
    fogA: /fn\s+fogApply\s*\(/.test(ctx.commonWGSL || ''),
    NR: rolls.count,
    RT0: rolls.t0,
    RR: ROLL_RATE,
    RW: ref ? 8 : 5,
    lobe: P.lobe,
    ref,
    KEYS,
    KA,
    c: S.c,
    life: P.life,
    NV,
    SL,
    NL,
    N,
    G,
    NM,
    NH,
    SUB: ref ? 3 : 2,
    VMAX: 2.3,
    FLO: F_LO,
    FHI: F_HI,
    GX: G3[0],
    GY: G3[1],
    GZ: G3[2],
    NA: ref ? 10 : 5,
    STEPS: ref ? 240 : 96,
    LSTEPS: ref ? 12 : 8,
    LGROW: ref ? 1.32 : 1.55,
  };
  const sd = new Float32Array(N * 16);
  //
  //
  const per = (s) => s.rate / Math.pow(Math.max(3, s.spd), 0.5);
  const rates = S.slugs.map(per).sort((a, b) => a - b),
    nom = rates[Math.floor(N * 0.7)] || 1;
  S.slugs.forEach((s, n) => {
    s.load = per(s) / nom;
    s.kload = s.kmean;
  });
  S.slugs.forEach((s, n) =>
    sd.set(
      [
        s.t,
        s.span,
        s.g,
        s.e1[0],
        s.steam + s.gas,
        s.kload,
        s.r0,
        s.e1[2],
        s.e2[0],
        s.e2[2],
        s.water,
        s.pulse,
        s.rel,
        s.x0[1] - 0.5,
        s.rate,
        Math.round(s.work * 100) + Math.min(0.99, s.kick * 0.9),
      ],
      n * 16,
    ),
  );
  const gd = new Float32Array(G * 4);
  S.groups.forEach((g, i) => gd.set([g.t0, g.c, g.a, g.b], i * 4));
  //
  const lanes = [];
  for (let i = 0; i < NL; i++) {
    const r = Math.sqrt((i + 0.5) / NL);
    const h = 1 - 2 * ((i * 0.7548777 + 0.31) % 1);
    lanes.push([r, i * 2.399963, Math.max(-1.6, Math.min(1.6, (h * 0.85 * Math.sqrt(1 - r * r * 0.8)) / r))]);
  }
  const md = new Float32Array(NL * 8 + NM * 8);
  const xy = lanes.map(([r, a, v]) => [r * Math.cos(a), r * Math.sin(a), r * v]);
  for (let i = 0; i < NL; i++) {
    let best = 0,
      bd = 1e9;
    for (let j = 0; j < NL; j++)
      if (j !== i) {
        const q = Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1], xy[i][2] - xy[j][2]) * (j > i ? 1 : 1.3);
        if (q < bd) {
          bd = q;
          best = j;
        }
      }
    const [r, a, v] = lanes[i];
    md.set(
      [
        r,
        v,
        a,
        0.5 + 0.4 * (((i * 0.618034) % 1) - 0.5),
        best,
        Math.min(1, Math.max(0, 1 - r * 0.9)),
        0.5 + 0.5 * Math.sin(a * 2 + r * 3),
        0.5 + 0.5 * Math.sin(i * 1.7),
      ],
      i * 8,
    );
    md[i * 8 + 6] = (Math.floor(r * 4) * 0.37 + Math.floor((a % 6.2832) / 1.6) * 0.21) % 1;
  }
  md.set(makeModes(21, NH, 4.5, 1.4, 1), NL * 8);
  md.set(makeModes(22, NM - NH, 4, 1.0, 1), NL * 8 + NH * 8);
  const bufs = [];
  const SB = (data, u = GPUBufferUsage.STORAGE) => {
    const b = ctx.buffer(data, u);
    bufs.push(b);
    return b;
  };
  const EB = (size, u = GPUBufferUsage.STORAGE) => {
    const b = d.createBuffer({ size: Math.ceil(size / 16) * 16, usage: u | GPUBufferUsage.COPY_DST });
    bufs.push(b);
    return b;
  };
  const bS = SB(sd),
    bK = SB(S.keys),
    bV = SB(S.vkeys),
    bM = SB(md),
    bG = SB(gd),
    bRoll = SB(rolls.data);
  const nTr = (N - 1) * SL * NL,
    bT = EB(nTr * KEYS * 8);
  const bg = (l, res) =>
    d.createBindGroup({
      layout: l,
      entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  bakeKnobs(P);
  const { L1, LR, LF, LL, LD, LSim, LC, LK, kP, pipes } = compile(ctx, drawCode(C), false, pre?.K);
  const sc = simWGSL(C);
  const simP =
    pre && pre.simCode === sc
      ? pre.simP
      : ctx
          .shader(sc, 'plume-sim')
          .then((module) =>
            d.createComputePipelineAsync({
              layout: d.createPipelineLayout({ bindGroupLayouts: [LSim] }),
              compute: { module, entryPoint: 'main' },
            }),
          );
  simP.catch(() => {});
  const pSim = await simP;
  const CH = 8192,
    tmpU = [];
  for (let o = 0, c = 0; o < nTr; o += CH, c++) {
    const u = ctx.buffer(
      new Float32Array([
        o,
        P.grow,
        P.induct,
        P.jet,
        ...S.W,
        P.world,
        P.along,
        P.fill,
        P.leak,
        P.stir,
        P.counter,
        P.bloom,
        P.curl,
        P.gather,
      ]),
      GPUBufferUsage.UNIFORM,
    );
    tmpU.push(u);
    const e = d.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(pSim);
    p.setBindGroup(0, bg(LSim, [bS, bK, bV, bM, bT, u, bG, bRoll]));
    p.dispatchWorkgroups(CH / 64);
    p.end();
    d.queue.submit([e.finish()]);
    if (c % 16 === 15) await d.queue.onSubmittedWorkDone();
  }
  await d.queue.onSubmittedWorkDone();
  tmpU.forEach((b) => b.destroy());
  const simMs = performance.now() - T0 - cpuMs;
  const tab = condensationTable({ rh: P.rh, air: P.air, water: 0.44, exit: 160 });
  const KL = Object.keys(KNOBS),
    O_I = 20 + NK * 4,
    O_C = O_I + 4,
    O_S = O_C + 64,
    O_F = O_S + NSPINE * 4,
    O_R = O_F + NSPINE * 4,
    O_B = O_R + NSPINE * 4,
    O_E = O_B + NSEG * 8,
    O_T = O_E + NEDDY * 8,
    O_P = O_T + 24,
    O_M = O_P + NPUFF * 8,
    O_H = O_M + NSPINE * 4,
    O_HR = O_H + NHEAD * 8,
    O_A = O_HR + NSPINE * 4;
  const O_D = O_A + 4,
    U = new Float32Array(O_D + NSPINE * 4);
  {
    //
    const a = S.slugs[0].x0,
      b = S.slugs[N - 1].x0,
      dx = a[0] - b[0],
      dz = a[2] - b[2],
      l = Math.hypot(dx, dz);
    U.set(l > 1 ? [dx / l, 0, dz / l, 0] : [1, 0, 0, 0], O_A);
  }
  const heads = makeHeads(S, P),
    live = [];
  shapeHeads(heads, S, P);
  markPuffs(heads, P);
  fsHeads(heads, S, P);
  for (let i = 0; i < 64; i++) U[O_C + i] = tab[Math.round((i / 63) * (F_N - 1))];
  const H3 = G3.map((v) => v / 2);
  const bU = EB(U.byteLength, GPUBufferUsage.UNIFORM),
    bC = EB(96, GPUBufferUsage.UNIFORM),
    bGrid = EB(H3[0] * H3[1] * H3[2] * 8);
  const texs = [turb.shape, turb.warp];
  const V3 = (sz) => {
    const t = d.createTexture({
      size: sz,
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    });
    texs.push(t);
    return t.createView();
  };
  const lobeT = createLobes(d, P.dK > 0 ? P.yNest : 0);
  texs.push(lobeT);
  const vLobe = lobeT.createView();
  const vR = V3(H3),
    vT = V3(H3),
    vD = V3(G3),
    vL = V3(H3);
  const g1 = bg(L1, [bU, bS, bK, bM, bT, bGrid]),
    gR = bg(LR, [bU, bGrid, vR, vT]),
    gF = bg(LF, [bU, vR, vT, turb.shapeView, turb.warpView, vD]),
    gL = bg(LL, [bU, vD, vL]);
  const [p1, pR, pF, pL, pD, pC0, pV, pA] = await pipes;
  await turb.ready;
  const pK = await kP;
  const KC = makeClusters(S, P, heads),
    KD = new Float32Array(KMAX * KSTRIDE),
    bKC = EB(KD.byteLength);
  const gK = d.createBindGroup({
    layout: LK,
    entries: [
      { binding: 0, resource: { buffer: bU } },
      { binding: 6, resource: { buffer: bKC } },
      { binding: 7, resource: turb.shapeView },
      { binding: 8, resource: vLobe },
    ],
  });
  let kCount = 0,
    kStr_ = 0;
  const kEnd = (s) => {
    const p0 = FV.prog(0, s.last),
      p1 = FV.prog(10, s.last),
      e = ((FV.P.kEnd - p0) * 10) / Math.max(p1 - p0, 0.1);
    return e + (20 - e) * (1 - Math.min(1, FV.near));
  };
  const kAt = (n, age, o) => FV.adj(at(n, age, o), age);
  const comps = { rgba16float: pC0 };
  const loadMs = performance.now() - T0;
  const times = Float64Array.from(S.slugs, (s) => s.t);
  const lower = (t) => {
    let a = 0,
      b = N;
    while (a < b) {
      const m = (a + b) >> 1;
      if (times[m] < t) a = m + 1;
      else b = m;
    }
    return a;
  };
  const at = (n, age, o = [0, 0, 0, 0]) => {
    const kf = Math.min(KEYS - 1.001, Math.max(0, Math.log(1 + Math.max(age, 0) / KA) / S.c)),
      k = kf | 0,
      f = Math.min(1, Math.max(0, (age - S.ages[k]) / (S.ages[k + 1] - S.ages[k]))),
      i = (n * KEYS + k) * 8;
    for (let c = 0; c < 4; c++) o[c] = S.keys[i + c] * (1 - f) + S.keys[i + 8 + c] * f;
    return o;
  };
  S.slugs.forEach((s, n) => {
    s.rFix = at(n, 2.5)[3];
  });
  const FW = await createFumeWisp({
    ctx,
    P,
    S,
    FV,
    heads,
    at: kAt,
    lower,
    U,
    O_S,
    O_F,
    O_R,
    NS: NSPINE,
    vD,
    vL,
    turb,
    LC,
    bC,
    bufs,
    fogA: C.fogA,
  });
  //
  //
  const drying = (age, base, v, fate, fk, h0 = 1, h1 = 1) => {
    const t0 = Math.max(1.0, P.dry * base * (1 + 0.4 * (v - 1)) * h0 + 0.4 * fate),
      dur = Math.max(2.2, P.dryT * (0.5 + 0.5 * base) * (1 + P.fullT * fk) * (1 + 0.6 * (v - 1)) * h1 + fate);
    return (age - t0) / dur;
  };
  const hold = (m) => (m > -0.4 ? -0.4 + (m + 0.4) * (1 - 0.55 * P.wearK) : m);
  //
  let reach = 20;
  const W = S.W;
  for (let t = 0; t <= H.t1; t += 1) {
    const a = lower(t - P.life),
      b = Math.min(N - 1, lower(t));
    const p = at(a, t - times[a]),
      q = S.slugs[b].x0;
    reach = Math.max(reach, Math.hypot(p[0] - q[0], p[2] - q[2]));
  }
  const span = Math.min(reach + 16, 220),
    lam = 12,
    xmin = -2,
    iw = 1 / Math.log(1 + span / lam);
  const toU = (x) => Math.log(1 + Math.max(x - xmin, -lam * 0.9) / lam) * iw,
    fromU = (u) => xmin + (Math.exp(u / iw) - 1) * lam;
  let count = 0,
    tgt = null,
    cam = null,
    boxes = [],
    seenBoxes = [];
  const scale = ctx.param('pl_res', ref ? 1 : 0.5);
  const accL = new Float64Array(NSPINE),
    lastL = new Float64Array(NSPINE),
    acc = new Float64Array(NSPINE * 18),
    ext = new Float64Array(NSPINE * 4),
    alive = new Uint8Array(NSPINE),
    nodeX = Float64Array.from({ length: NSPINE }, (_, k) => fromU((k + 0.5) / NSPINE));
  const update = (t, fr) => {
    const n1 = Math.min(N - 1, lower(t)),
      n0 = Math.max(Math.max(0, lower(t - P.life) - 1), n1 - maxLive);
    const m = n1 - n0;
    count = Math.max(0, m) * SL;
    if (!count) return;
    cam = fr;
    const head = Array.from(ctx.train.stackAt(t));
    FV.set(fr, head, t);
    U[O_A + 3] = FV.k;
    U[O_A + 1] = FV.mid;
    const nb = Math.max(0, lower(t - 8)),
      q5 = at(nb, t - times[nb]);
    let ax = [q5[0] - head[0], 0, q5[2] - head[2]],
      al = Math.hypot(ax[0], ax[2]);
    if (al < 2) {
      const s = S.slugs[Math.max(0, n1 - 1)];
      ax = [-s.e2[0] * 2 + ax[0], 0, -s.e2[2] * 2 + ax[2]];
      al = Math.hypot(ax[0], ax[2]) || 1;
    }
    ax = [ax[0] / al, 0, ax[2] / al];
    const az = [-ax[2], 0, ax[0]];
    acc.fill(0);
    accL.fill(0);
    const pts = [],
      q = [0, 0, 0, 0];
    for (let i = 0; i < m; i++) {
      const n = n0 + i,
        s = S.slugs[n],
        age = Math.max(0, t - s.t);
      FV.adj(at(n, age, q), age);
      const dx = q[0] - head[0],
        dy = q[1] - head[1],
        dz = q[2] - head[2];
      const lx = dx * ax[0] + dz * ax[2],
        lz = dx * az[0] + dz * az[2];
      const ex = q[0] - s.x0[0] - W[0] * age,
        ey = q[1] - s.x0[1],
        ez = q[2] - s.x0[2] - W[2] * age;
      const pt = [lx, dy, lz, q[3]];
      pts.push(pt);
      const f = Math.min(NSPINE - 1.001, Math.max(0, toU(lx) * NSPINE - 0.5)),
        k = f | 0;
      for (let j = 0; j < 2; j++) {
        const w = (j ? f - k : 1 - (f - k)) * (0.5 + 0.5 * s.work),
          o = (k + j) * 18;
        acc[o + 17] += w * s.fate;
        accL[k + j] += w * s.last;
        acc[o + 16] += w * s.rFix;
        acc[o + 12] += w * s.lifeK * (0.95 + 0.1 * s.hard);
        acc[o + 13] += w * s.burstS;
        acc[o + 14] += w * s.swell;
        acc[o + 15] += w * s.thinS;
        acc[o + 10] += w * s.work;
        acc[o + 11] += w * s.kick;
        acc[o + 8] += w * s.load;
        acc[o + 9] += w * s.kload;
        acc[o] += w;
        acc[o + 1] += w * dy;
        acc[o + 2] += w * lz;
        acc[o + 3] += w * q[3];
        acc[o + 4] += w * (ex * ax[0] + ez * ax[2]);
        acc[o + 5] += w * ey;
        acc[o + 6] += w * (ex * az[0] + ez * az[2]);
        acc[o + 7] += w * age;
      }
    }
    //
    let sp = Array.from({ length: NSPINE }, (_, k) =>
      Array.from({ length: 17 }, (_, c) => (acc[k * 18] > 1e-3 ? acc[k * 18 + 1 + c] / acc[k * 18] : NaN)),
    );
    const has = sp.map((_, k) => acc[k * 18] > 1e-3);
    for (let k = 0; k < NSPINE; k++)
      if (!has[k]) {
        let a = k,
          b = k;
        while (a >= 0 && !has[a]) a--;
        while (b < NSPINE && !has[b]) b++;
        sp[k] =
          a < 0
            ? sp[b].slice()
            : b >= NSPINE
              ? sp[a].slice()
              : sp[a].map((v, c) => v + ((sp[b][c] - v) * (k - a)) / (b - a));
      }
    const blur = (A, R) => {
      const n = A[0].length,
        out = [];
      for (let k = 0; k < NSPINE; k++) {
        const o = new Array(n).fill(0);
        for (let j = -R; j <= R; j++) {
          const g = R + 1 - Math.abs(j),
            a = A[Math.min(NSPINE - 1, Math.max(0, k + j))];
          for (let c = 0; c < n; c++) o[c] += g * a[c];
        }
        for (let c = 0; c < n; c++) o[c] /= (R + 1) * (R + 1);
        out.push(o);
      }
      return out;
    };
    const lastK = has.lastIndexOf(true);
    {
      let v = S.slugs[Math.max(0, n1 - 1)].last;
      for (let k = 0; k < NSPINE; k++) {
        if (has[k]) v = accL[k] / acc[k * 18];
        lastL[k] = v;
      }
    }
    const sp1 = blur(sp, 1);
    sp = blur(blur(sp, 3), 3).map((v, k) =>
      v.map((x, c) =>
        c === 9
          ? sp1[k][c] * 0.4 + x * 0.6
          : c === 12 || c === 14
            ? x
            : c === 16
              ? sp1[k][c]
              : c >= 7
                ? sp1[k][c] * 0.7 + x * 0.3
                : c === 6
                  ? Math.min(x, sp1[k][c] * 0.8 + x * 0.2)
                  : x,
      ),
    );
    const tailX = pts.length ? Math.max(...pts.slice(0, 20).map((q) => q[0])) + sp[Math.max(0, lastK)][2] : 0;
    //
    let hw = new Array(NSPINE).fill(0).map(() => [1.0, 1.0]);
    for (const [x, y, z, r] of pts) {
      const f = Math.min(NSPINE - 1.001, Math.max(0, toU(x) * NSPINE - 0.5)),
        k = f | 0,
        u = f - k;
      const cy = sp[k][0] * (1 - u) + sp[k + 1][0] * u,
        cz = sp[k][1] * (1 - u) + sp[k + 1][1] * u,
        R_ = Math.max(r * (P.room + FV.room()) + 0.4, 1.8);
      const ey = Math.abs(y - cy) + R_,
        ez = Math.abs(z - cz) + R_,
        kr = 2 + Math.ceil((0.6 * R_) / ((fromU(f / NSPINE) - xmin + lam) / iw / NSPINE));
      for (let j = Math.max(0, k - kr); j <= Math.min(NSPINE - 1, k + kr); j++) {
        hw[j][0] = Math.max(hw[j][0], ey);
        hw[j][1] = Math.max(hw[j][1], ez);
      }
    }
    hw = blur(blur(hw, 3), 3);
    const M = fr.viewProj,
      near = M[14];
    const w = Math.max(8, Math.round(fr.width * scale)),
      h = Math.max(8, Math.round(fr.height * scale));
    U.set(
      [
        ...head.slice(0, 3),
        t,
        ...ax,
        fr.prevT ?? t,
        ...az,
        n0 * SL,
        xmin,
        span,
        lam,
        iw,
        count,
        w,
        h,
        P.step * (ref ? 0.7 : 1.6),
      ],
      0,
    );
    for (let i = 0; i < KL.length; i++) U[20 + i] = FV.P[KL[i]];
    U.set([W[0], W[2], 0, near], O_I);
    const sm = (a, b, x) => {
      const v = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return v * v * (3 - 2 * v);
    };
    for (let k = 0; k < NSPINE; k++) {
      const q = sp[k],
        pres = 1 - Math.min(1, Math.max(0, (fromU((k + 0.5) / NSPINE) - tailX + q[2]) / (q[2] + 1)));
      U.set([q[0], q[1], hw[k][0] * 1.1, hw[k][1] * 1.1], O_S + k * 4);
      U.set([q[9], q[10], q[5], q[6]], O_F + k * 4);
      //
      const lk = Math.max(0.4, q[11]),
        base = lastL[k],
        fk = P.fullK;
      U[O_HR + k * 4 + 3] = fk;
      U.set([FV.keep(t - q[6]), FV.young, 0, FV.prog(q[6], base)], O_D + k * 4);
      U.set(
        [
          FV.dry(hold(drying(q[6], base, lk / base, q[16], fk)), q[6], t - q[6], 0.6, base),
          sm(0.0, 0.9, q[12]),
          q[13],
          FV.thin(sm(0.0, 0.8, q[14])),
        ],
        O_M + k * 4,
      ); //
      U.set([q[2], Math.min(1.25, Math.max(0.6, Math.pow(Math.max(q[7], 0.05), P.effort))), q[8], pres], O_R + k * 4);
    }
    //
    for (let k = 0; k < NSPINE; k++) {
      const o = k * 4,
        S_ = O_S + o,
        age = Math.max(0, U[O_F + o + 3]);
      alive[k] =
        U[O_R + o + 3] > 0.001 &&
        (U[O_M + o] < (FV.near + FV.k > 0.99 && P.dK > 0.99 ? 1.1 : P.aliveM) || (P.veil > 0 && age < P.veilT + 0.5))
          ? 1
          : 0;
      const e = fillLimit(U[O_R + o], Math.min(1, Math.max(0, U[O_F + o + 1]))),
        ey = Math.min(e, U[S_ + 2]),
        ez = Math.min(e, U[S_ + 3]);
      ext[o] = Math.min(U[S_] - ey, nodeX[k] < 1 ? -0.8 : 1e9);
      ext[o + 1] = U[S_] + ey;
      ext[o + 2] = U[S_ + 1] - ez;
      ext[o + 3] = U[S_ + 1] + ez;
    }
    const corners = (L, x0, x1, y0, y1, z0, z1) => {
      for (let c = 0; c < 8; c++) {
        const X = c & 1 ? x1 : x0,
          Y = c & 2 ? y1 : y0,
          Z = c & 4 ? z1 : z0;
        L.push(head[0] + ax[0] * X + az[0] * Z, head[1] + Y, head[2] + ax[2] * X + az[2] * Z);
      }
    };
    boxes.length = seenBoxes.length = 0;
    for (let b = 0; b < NSEG; b++) {
      const k0 = Math.max(0, Math.floor((b * NSPINE) / NSEG) - 1),
        k1 = Math.min(NSPINE - 1, Math.ceil(((b + 1) * NSPINE) / NSEG));
      const x0 = fromU(b / NSEG),
        x1 = fromU((b + 1) / NSEG);
      let y0 = 1e9,
        y1 = -1e9,
        z0 = 1e9,
        z1 = -1e9,
        any = false;
      for (let k = k0; k <= k1; k++) {
        const o = k * 4;
        any ||= !!alive[k];
        y0 = Math.min(y0, ext[o]);
        y1 = Math.max(y1, ext[o + 1]);
        z0 = Math.min(z0, ext[o + 2]);
        z1 = Math.max(z1, ext[o + 3]);
      }
      U.set(any ? [x0, y0, z0, 0, x1, y1, z1, 0] : [0, 0, 0, 0, -1, -1, -1, 0], O_B + b * 8);
      if (any) corners(boxes, x0, x1, y0, y1, z0, z1);
    }
    //
    for (let k = 0; k < NSPINE - 1; k++) {
      if (!alive[k] && !alive[k + 1]) continue;
      const o = k * 4;
      corners(
        seenBoxes,
        k ? nodeX[k] : xmin,
        k < NSPINE - 2 ? nodeX[k + 1] : fromU(1),
        Math.min(ext[o], ext[o + 4]),
        Math.max(ext[o + 1], ext[o + 5]),
        Math.min(ext[o + 2], ext[o + 6]),
        Math.max(ext[o + 3], ext[o + 7]),
      );
    }
    //
    const RD = rolls.data,
      ed = [];
    for (let i = Math.max(0, Math.floor((t - 6 - rolls.t0) * ROLL_RATE)); i < rolls.count && ed.length < NEDDY; i++) {
      const o = i * 12,
        tb = RD[o + 10],
        ha = t - tb,
        age = ha - RD[o + 8];
      if (tb > t) break;
      if (age <= 0 || ha > 4 || i % 6 === 4) continue;
      at(RD[o + 9], ha, q);
      const r = q[3],
        x = Math.min(1, age / RD[o + 7]);
      const w = Math.hypot(RD[o + 4], RD[o + 5], RD[o + 6]) || 1e-6,
        env = (x - Math.sin(6.2832 * x) / 6.2832) * RD[o + 7];
      const dx = q[0] + RD[o] * r - head[0],
        dy = q[1] + RD[o + 1] * r - head[1],
        dz = q[2] + RD[o + 2] * r - head[2];
      const A = [RD[o + 4] / w, RD[o + 5] / w, RD[o + 6] / w];
      const e = [
        dx * ax[0] + dz * ax[2],
        dy,
        dx * az[0] + dz * az[2],
        Math.min(RD[o + 3] * r * 1.1 + 0.2, 4.0),
        A[0] * ax[0] + A[2] * ax[2],
        A[1],
        A[0] * az[0] + A[2] * az[2],
        1.8 * Math.tanh((w * env * P.turn) / 1.8) * P.calm * (1 - sm(1.4, 3.0, ha)),
      ];
      if (e[7] > 0.01) {
        U.set(e, O_E + ed.length * 8);
        ed.push(e);
      }
    }
    U[O_I + 2] = ed.length;
    //
    const r0 = P.bore * P.lip;
    U.set([0, -0.15, 0, r0], O_T);
    //
    const punch = (tt) => {
      const i = Math.min(H.n - 1, Math.max(0, Math.round((tt - H.t0) * H.HZ)));
      const f = (d) => {
        const ph = (((H.beats[i] / d) % 1) + 1) % 1;
        return ph < 0.15 ? Math.sin((ph / 0.15) * 1.5708) : Math.exp(-(ph - 0.15) / 0.3) * (1 - ph * ph * ph);
      };
      const g = sm(4.0, 5.0, H.rate[i]);
      return P.punch * (f(1) * (1 - g) + f(2) * g) * H.work[i] * (1 - H.merge[i]);
    };
    let prev = [0, 0, 0],
      run = 0,
      rad = r0;
    [0.04, 0.1, 0.18, 0.3, 0.5].forEach((age, j) => {
      //
      let c = [0, 0, 0],
        cr = 0,
        cw = 0;
      const w_ = Math.min(age * 0.5, 0.07);
      for (let k = -2; k <= 2; k++) {
        const i = Math.min(N - 1, Math.max(0, lower(t - age + k * w_))),
          s = S.slugs[i];
        at(i, age, q);
        for (let a = 0; a < 3; a++) c[a] += (q[a] - s.x0[a]) / 5;
        cr += (q[3] - s.r0) / 5;
        cw += s.work / 5;
      }
      const w0 = ctx.train.stackAt(Math.max(t - age, times[0])),
        dx = c[0] + w0[0] - head[0],
        dz = c[2] + w0[2] - head[2];
      const l = [dx * ax[0] + dz * ax[2], c[1], dx * az[0] + dz * az[2]];
      run += Math.hypot(l[0] - prev[0], l[1] - prev[1], l[2] - prev[2]);
      prev = l;
      rad = Math.max(
        rad,
        r0 +
          (0.15 * cr + P.stemK * (1 + P.farStem * FV.k + P.yStem * FV.young + (P.dK > 0 ? P.fStem * FV.k : 0)) * run) *
            (0.5 + 0.5 * cw),
      );
      //
      const sh_ = 0.38 * (rad - r0),
        pu_ = punch(t - age) * Math.min(1, age / 0.08);
      U.set(
        [l[0] * (1 + 0.06 * pu_) + sh_, l[1] * (1 + 0.16 * pu_) + 0.18 * (rad - r0), l[2], rad * (1 + 0.16 * pu_)],
        O_T + 4 + j * 4,
      );
    });
    fsStem(U, O_T, P, FV, S.slugs[n1]);
    //
    U.fill(0, O_P, O_M);
    if (count)
      for (
        let gi = S.slugs[n1].g, lo = S.slugs[Math.max(n0, lower(t - 3))].g, j = 0;
        gi >= lo && gi >= 0 && j < NPUFF;
        gi--
      ) {
        const g = S.groups[gi],
          s = S.slugs[g.c],
          age = t - s.t;
        if (age < 0) continue;
        const kk = s.kick < 0.08 ? 0 : Math.min(1, 1.8 * s.kick);
        const f = Math.min(1, Math.max(0, (age - 0.8) / 1.0)),
          wk = 0.7 * kk * (1 - f * f * (3 - 2 * f));
        const f2 = Math.min(1, Math.max(0, (age - 0.35) / 0.75)),
          apart = 1 - Math.min(1, Math.max(0, (H.rate[s.i] - 4) / 4));
        const wc = P.chuff * s.work * (0.45 + 0.55 * apart) * Math.min(1, age / 0.05) * (1 - f2 * f2 * (3 - 2 * f2));
        const wgt = Math.max(wk, wc);
        if (wgt < 0.01) continue;
        at(g.c, age, q);
        const dx = q[0] - head[0],
          dz = q[2] - head[2];
        const rk = (0.35 + 0.7 * q[3] * (0.8 + 0.6 * f)) * g.size,
          rc = (0.12 + 0.85 * q[3] * (0.8 + 0.5 * f2)) * g.size;
        const r = wk >= wc ? rk : rc;
        U.set(
          [dx * ax[0] + dz * ax[2], q[1] - head[1] + 0.15 * r * (1 - kk), dx * az[0] + dz * az[2], r, wgt, 0, 0, 0],
          O_P + j++ * 8,
        );
      }
    //
    live.length = 0;
    for (const h of heads) {
      const age = t - h.t;
      if (age < 0) break;
      if (age > P.life) continue;
      const s = S.slugs[h.n];
      FV.adj(at(h.n, age, q), age);
      const hl = h.life,
        vj = h.gen ? joinAt(P, FV, h.t) : 0;
      const pv = h.near ?? FV.puff(h),
        cf = h.gen ? P.clumpK * (pv - 0.3) : 0,
        lv_ = Math.max(0.4, s.lifeK * (0.95 + 0.1 * s.hard)) / s.last;
      const d0 = drying(age - cf, s.last, lv_, s.fate, s.fullK, 0.5 + 0.5 * hl, hl);
      //
      const wear = h.gen ? Math.min(1, 1.2 * P.wearK) * sm(-0.15, 0.85, d0) * (1 - FV.k) * (1 - FV.near) : 0;
      const dry = FV.dry(hold(d0), age, s.t, pv, s.last);
      //
      const gone = h.gen
        ? (1 - sm(0.2, 0.6, pv)) *
          sm(P.gap0 * s.last * s.last * s.last, P.gap0 * s.last * s.last * s.last + 1.8, age) *
          P.gapK *
          (1 - FV.k) *
          (1 - FV.near) *
          (1 - Math.max(0.8 * vj, P.vHold * Math.min(1, P.vK) * (1 - FV.tight)))
        : 0;
      if (dry > 1.6 || gone > 0.97 || (!h.gen && age > 2.6)) continue;
      const ye = 0.6 + (P.yEarly - 0.6) * FV.young,
        gw = h.gen ? sm(ye, ye + 1.0 - 0.3 * FV.young, age) : 1 - sm(1.1, 2.0, age);
      if (gw < 0.02) continue;
      const R_ = q[3],
        grow = sm(0.02, 0.4, age),
        off0 = P.headO * (1 + (P.yOff - 1) * FV.young) * (0.5 + 0.5 * sm(0.1, 1.2, age)),
        off = off0 * R_ * (1 + P.spreadO * (1 - 0.5 * s.fullK) * sm(2.5, 8, age));
      //
      const pt = h.gen
          ? (sm(P.gap0 * s.last - 0.3, P.gap0 * s.last + 1.6, age) * (1 - FV.k) +
              sm(-0.25, 0.3, drying(age, s.last, lv_, s.fate, s.fullK)) * FV.k) *
            P.partK
          : 0,
        shrink =
          (1 + P.spreadH * sm(2.0, 7, age)) *
          (1 - P.shrinkK * FV.k * sm(0.1, 1.0, dry)) *
          (1 - 0.5 * gone) *
          (1 - 0.25 * wear) *
          (1 + P.nearW * (s.nearW - 1) * (1 - FV.k) * sm(0.3, 1.5, age)) *
          (1 + 0.12 * Math.min(1, pt) * sm(0.5, 0.8, pv) * (1 - FV.k));
      const vr =
        vj > 0 ? Math.exp(P.vEven * vj * Math.max(-0.6, Math.min(0.6, -Math.log(h.size / (h.sub ? 0.6 : 1.0))))) : 1;
      const r =
        vr *
        Math.max(
          0.3,
          R_ *
            P.headR *
            (h.gen ? 0.95 : 1.1) *
            h.size *
            FV.size(h, age, R_, s.rFix) *
            FV.youngSize(h, age) *
            (0.85 + 0.15 * grow) *
            shrink *
            (0.6 + 0.4 * gw),
        );
      const dx = q[0] - head[0],
        dz = q[2] - head[2];
      const wgt =
        s.work *
        sm(0.03, 0.2, age) *
        Math.min(1, 1.6 * gw) *
        (h.sub ? sm(0.15, 0.6, age) : 1) *
        (1 - gone) *
        (1 - wear);
      if (wgt < 0.01) continue;
      //
      const join = Math.max(h.stretch, ((0.55 + 0.2 * s.fullK) * h.gap * s.rel) / r);
      const old_ = Math.max(sm(1.5, 3.2, age) * (1 - 0.6 * s.fullK), Math.min(1, pt)),
        st = h.sub ? h.stretch * (1 + 0.3 * old_) : join + (Math.max(h.stretch * P.oldSt, 1.0) - join) * old_;
      //
      const rec = [
        dx * ax[0] + dz * ax[2] + h.along * off0 * Math.min(R_, s.rFix),
        q[1] -
          head[1] +
          h.up * off * (1 - 0.2 * sm(1.5, 3, age)) -
          P.sink * Math.max(0, age - 2) +
          P.driftK * FV.drift() * R_ * (h.du ?? 0) * sm(-0.2, 1.0, dry),
        dx * az[0] + dz * az[2] + h.across * off + P.driftK * FV.drift() * R_ * (h.da ?? 0) * sm(-0.2, 1.0, dry),
        r,
        wgt,
        dry,
        h.smoke,
        FV.join(
          FV.stretch(
            Math.min(st + (Math.max(st, 1.6) - st) * FV.near * sm(1.5, 4, age) + P.vLong * vj * sm(0.8, 1.8, age), 2.3),
            age,
          ),
          age,
        ),
      ];
      fsHead(rec, age, P, FV, h);
      live.push(rec);
      h.live = rec;
      h.seen = t;
    }
    live.sort((a, b) => a[0] - b[0]);
    if (live.length > NHEAD) live.length = NHEAD;
    live.forEach((h, j) => U.set(h, O_H + j * 8));
    for (let k = 0; k < NSPINE; k++) {
      const x = nodeX[k],
        pad = (x - xmin + lam) / iw / NSPINE + 0.6 * U[O_R + k * 4] + 0.5;
      let a = -1,
        b = -1;
      for (let j = 0; j < live.length; j++) {
        const h = live[j],
          e = 1.7 * h[3] * h[7] + pad;
        if (Math.abs(h[0] - x) < e) {
          if (a < 0) a = j;
          b = j;
        }
      }
      U[O_HR + k * 4 + 2] = sp[k][15];
      U[O_HR + k * 4] = Math.max(a, 0);
      U[O_HR + k * 4 + 1] = a < 0 ? 0 : b - a + 1;
    }
    const cpos = fr.camPos || fr.cam?.position,
      fy = Math.hypot(M[1], M[5], M[9]);
    const kStr = !(cpos && fy > 1e-3)
        ? 0
        : Math.min(1, Math.max(0, P.kK)) *
          Math.min(1, Math.max(0, P.dK)) *
          (1 - FV.k * (1 - P.kFar)) *
          (1 - FV.tight) *
          (1 + (FV.P.kMid - 1) * FV.mid),
      sun = ctx.layout?.SUN_DIR;
    let front = 0;
    if (sun && cpos) {
      const dx = head[0] - cpos[0],
        dy = head[1] - cpos[1],
        dz = head[2] - cpos[2];
      front = sm(0.2, 0.8, -(dx * sun[0] + dy * sun[1] + dz * sun[2]) / (Math.hypot(dx, dy, dz) || 1));
    }
    const kT = 1 + (P.kFrontT - 1) * front * (1 - FV.mid) + (FV.P.kMidT - 1) * FV.mid;
    U[O_D + 2] = kStr;
    U[O_D + 6] = kT;
    kStr_ = kStr;
    const mx = (a, b, k) => a + (b - a) * k,
      fn_ = front * (1 - FV.mid),
      by = (n, f, m) => mx(mx(n, f, fn_), m, FV.mid);
    const KG = {
      m0: by(P.kM0, P.kM0F, P.kM0M),
      m1: by(P.kM1, P.kM1F, P.kM1M),
      mk: by(P.kMeltN, P.kMeltF, P.kMeltM),
      calm: P.kCalmC + P.kCalmF * fn_ + P.kCalmM * FV.mid,
      min: mx(1, P.kMinM, FV.mid),
      broad: P.kBroadM * FV.mid,
      str: 1 + 0.8 * P.kMidG * FV.mid,
      FV,
    };
    U[O_D + 10] = by(P.kThinN, 1, P.kThinM);
    U[O_D + 14] = fn_;
    U[O_D + 18] = KG.m0;
    U[O_D + 22] = KG.m1;
    U[O_D + 26] = Math.min(1, kStr) * by(P.kRelN, 1, 0);
    U[O_D + 30] = P.kFade;
    if (cpos) {
      const dc = [cpos[0] - head[0], cpos[1] - head[1], cpos[2] - head[2]];
      const vq = [0, 0, 0, 0];
      const spineL = (age) => {
        const n = Math.min(N - 1, lower(t - age));
        FV.adj(at(n, age, vq), age);
        const x = vq[0] - head[0],
          z = vq[2] - head[2];
        return [x * ax[0] + z * ax[2], vq[1] - head[1], x * az[0] + z * az[2]];
      };
      setVapor(U, O_D, P, FV, {
        cam: [dc[0] * ax[0] + dc[2] * ax[2], dc[1], dc[0] * az[0] + dc[2] * az[2]],
        spine: spineL,
        heads: live,
        xEnd: spineL(9 + 4 * FV.k)[0],
      });
    }
    if (tuneOn()) for (let k = 1; k < NSPINE; k++) U[O_D + k * 4 + 1] = tuneGain(t - U[O_F + k * 4 + 3]);
    d.queue.writeBuffer(bU, 0, U);
    {
      kCount =
        kStr > 0
          ? fillClusters(
              KC,
              S,
              FV.P,
              t,
              kAt,
              KD,
              cpos,
              2 / (720 * fy),
              kStr,
              { o: head, ax, az },
              kT,
              1 + (FV.P.kMidS - 1) * FV.mid,
              1 + (FV.P.kMidV - 1) * FV.mid,
              FV.near > 0 ? kEnd : null,
              1 + (P.kMidC - 1) * FV.mid,
              KG,
            )
          : 0;
      if (kStr > 0) kCount = fsLobes(KD, kCount, P, FV, t, { o: head, ax, az }, kAt, lower, S, cpos, kStr, KMAX);
      if (kCount) d.queue.writeBuffer(bKC, 0, KD, 0, kCount * KSTRIDE);
    }
    FW.update(t, fr, head, ax, az, seenBoxes);
    CU.set([near, P.velcut, ref ? 3 : 3.2, 0]);
    wlArgs = [M, head, sun, fy];
  };
  const CU = new Float32Array(24);
  let wlArgs = null;
  const wlI = KL.indexOf('wlS');
  //
  //
  const scissor = (w, h, boxes, stop) => {
    const M = cam.viewProj;
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      seen = false,
      behind = false;
    for (let i = 0; i < boxes.length; i += 24) {
      let out = 15,
        back = false,
        a0 = 1e9,
        b0 = 1e9,
        a1 = -1e9,
        b1 = -1e9;
      for (let c = i; c < i + 24; c += 3) {
        const X = boxes[c],
          Y = boxes[c + 1],
          Z = boxes[c + 2],
          cx = M[0] * X + M[4] * Y + M[8] * Z + M[12],
          cy = M[1] * X + M[5] * Y + M[9] * Z + M[13],
          cw = M[3] * X + M[7] * Y + M[11] * Z + M[15],
          e = cw + 0.05 * Math.abs(cw);
        out &= (cx > e ? 1 : 0) | (cx < -e ? 2 : 0) | (cy > e ? 4 : 0) | (cy < -e ? 8 : 0);
        if (!(cw >= 0.3)) {
          back = true;
          continue;
        }
        const x = ((cx / cw) * 0.5 + 0.5) * w,
          y = (0.5 - (cy / cw) * 0.5) * h;
        a0 = Math.min(a0, x);
        a1 = Math.max(a1, x);
        b0 = Math.min(b0, y);
        b1 = Math.max(b1, y);
      }
      if (out) continue;
      if (stop) return [0, 0, w, h];
      seen = true;
      if (back) {
        behind = true;
        break;
      }
      x0 = Math.min(x0, a0);
      x1 = Math.max(x1, a1);
      y0 = Math.min(y0, b0);
      y1 = Math.max(y1, b1);
    }
    if (!seen) return [0, 0, 0, 0];
    if (behind) return [0, 0, w, h];
    x0 = Math.min(w, Math.max(0, Math.floor(x0 - 4)));
    y0 = Math.min(h, Math.max(0, Math.floor(y0 - 4)));
    x1 = Math.min(w, Math.ceil(x1 + 4));
    y1 = Math.min(h, Math.ceil(y1 + 4));
    return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
  };
  const fmt = (tg) => tg.format || tg.color?.format || 'rgba16float';
  let gridT = -1,
    gridKept = false;
  const post = (e, tg) => {
    if (!count) return;
    const f = fmt(tg);
    //
    if (!comps[f]) return;
    if (P.cull) {
      const v = scissor(64, 64, seenBoxes, true);
      if (!v[2] || !v[3]) return;
    }
    const full = FW.rect(scissor(tg.width, tg.height, boxes), tg.width, tg.height, scissor);
    if (!full[2] || !full[3]) return;
    const w = Math.max(8, Math.round(tg.width * scale)),
      h = Math.max(8, Math.round(tg.height * scale));
    U[17] = w;
    U[18] = h;
    d.queue.writeBuffer(bU, 64, U, 16, 4);
    CU.set([w, h, 1 / tg.width, 1 / tg.height], 4);
    if (wlArgs) {
      wlFrame(FV.P, CU, ...wlArgs, tg.exposure ?? ctx.engine?.exposure);
      U[20 + wlI] = FV.P.wlS;
      d.queue.writeBuffer(bU, (20 + wlI) * 4, U, 20 + wlI, 1);
    }
    d.queue.writeBuffer(bC, 0, CU);
    if (!tgt || tgt.w !== w || tgt.h !== h || tgt.depth !== tg.depthView) {
      tgt?.t.forEach((t) => t.destroy());
      const t = [0, 1, 2, 3].map(() =>
          d.createTexture({
            size: [w, h],
            format: 'rgba16float',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          }),
        ),
        v = t.map((x) => x.createView());
      t.push(d.createTexture({ size: [w, h], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT }));
      v.push(t[4].createView());
      tgt = {
        w,
        h,
        t,
        v,
        depth: tg.depthView,
        draw: bg(LD, [bU, vD, vL, tg.depthView, turb.shapeView, vLobe, v[2], v[3]]),
        comp: bg(LC, [v[0], v[1], tg.depthView, bC]),
      };
    }
    //
    const gt = U[3],
      heavy = !ref && ((gt >= 18.5 && gt < 22.3) || (gt >= 24.7 && gt < 26.8));
    const keepGrid = heavy && gridT >= 0 && gt > gridT && gt - gridT < 0.025 && !gridKept;
    gridKept = keepGrid;
    if (!keepGrid) {
      gridT = gt;
      e.clearBuffer(bGrid);
      const p = e.beginComputePass();
      p.setBindGroup(0, tg.frameBG);
      p.setPipeline(p1);
      p.setBindGroup(1, g1);
      p.dispatchWorkgroups(Math.ceil((count * NL) / 64));
      p.setPipeline(pR);
      p.setBindGroup(1, gR);
      p.dispatchWorkgroups(C.GX / 8, C.GY / 8, C.GZ / 8);
      p.setPipeline(pF);
      p.setBindGroup(1, gF);
      p.dispatchWorkgroups(C.GX / 4, C.GY / 4, C.GZ / 4);
      p.setPipeline(pL);
      p.setBindGroup(1, gL);
      p.dispatchWorkgroups(C.GX / 8, C.GY / 8, C.GZ / 8);
      p.end();
    }
    if (kStr_ > 0) {
      const k = e.beginRenderPass({
        colorAttachments: [tgt.v[2], tgt.v[3]].map((view) => ({
          view,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        })),
        depthStencilAttachment: { view: tgt.v[4], depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 },
      });
      k.setScissorRect(...scissor(w, h, boxes));
      k.setPipeline(pK);
      k.setBindGroup(0, tg.frameBG);
      k.setBindGroup(1, gK);
      if (kCount) k.draw(6, kCount);
      k.end();
    }
    let r = e.beginRenderPass({
      colorAttachments: [tgt.v[0], tgt.v[1]].map((view) => ({
        view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
    });
    r.setScissorRect(...scissor(w, h, boxes));
    r.setPipeline(pD);
    r.setBindGroup(0, tg.frameBG);
    r.setBindGroup(1, tgt.draw);
    r.draw(3);
    r.end();
    FW.draw(e, tg, tgt);
    r = e.beginRenderPass({ colorAttachments: [{ view: tg.colorView, loadOp: 'load', storeOp: 'store' }] });
    r.setScissorRect(...full);
    r.setPipeline(comps[f]);
    r.setBindGroup(0, tgt.comp);
    r.draw(3);
    r.end();
    const aux = ctx.lensAux?.acquire?.('plume', e, { clear: true });
    if (aux?.view && (aux.format || 'rgba16float') === 'rgba16float') {
      r = e.beginRenderPass({ colorAttachments: [{ view: aux.view, loadOp: 'load', storeOp: 'store' }] });
      r.setPipeline(pA);
      r.setBindGroup(0, tgt.comp);
      r.draw(3);
      r.end();
    } else {
      const vf = tg.velocity?.format || 'rg16float';
      if (tg.velocityView && vf === 'rg16float' && P.velcut < 1) {
        r = e.beginRenderPass({ colorAttachments: [{ view: tg.velocityView, loadOp: 'load', storeOp: 'store' }] });
        r.setScissorRect(...full);
        r.setPipeline(pV);
        r.setBindGroup(0, tgt.comp);
        r.draw(3);
        r.end();
      }
    }
  };
  //
  const steamShadow = (t) => {
    const out = [];
    let prev = Array.from(ctx.train.stackAt(t)).slice(0, 3),
      pr = 0.3;
    const dens = [0.6, 0.45, 0.12, 0.02];
    [1, 2.5, 4.5, Math.min(8, P.life)].forEach((age, i) => {
      const o = [0, 0, 0, 0],
        w = [-0.1, 0, 0.1];
      let e = 0;
      for (const j of w) {
        const n = Math.min(N - 1, lower(t - age + j)),
          s = at(n, Math.max(0, t - times[n]));
        for (let c = 0; c < 4; c++) o[c] += s[c] / 3;
        e += ((0.15 + 0.85 * S.slugs[n].work) * S.slugs[n].ee) / 3;
      }
      const p = o.slice(0, 3),
        r = Math.min(5, o[3] * 0.8 + 0.2);
      if (o.every(Number.isFinite)) {
        out.push({
          a: prev,
          b: p,
          ra: pr,
          rb: r,
          density: Math.min(1, dens[i] * (0.2 + 0.9 * Math.min(1, e))) * P.shadow,
        });
        prev = p;
        pr = r;
      }
    });
    return out;
  };
  return {
    update,
    post,
    steamShadow,
    P,
    stats: { cpuMs, simMs, loadMs, tracers: nTr, slugs: N, maxLive, span },
    dispose() {
      bufs.forEach((b) => b.destroy());
      texs.forEach((t) => t.destroy());
      tgt?.t.forEach((t) => t.destroy());
    },
  };
}
