import * as FH from '../force/hooks.js';

import { GENS_DEFAULT, GENERATORS } from './gen/index.js';
import { BURST } from './gen/cores.js';
import { shader, storageBuffer, indexBuffer, uniformBuffer } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT, HDR_FORMAT, VEL_FORMAT } from '../../engine/renderer.js';
import { DURATION } from '../../world/layout.js';
import { bakeSnow, EMIT_F, EMIT_LIFE } from './sim.js';
import { buildShapes, buildVolume, NVOL } from './shapes.js';
import * as W from './wgsl.js';

export const FLAGS = {
  spray: true,
  coatOn: true,
  fallbackClumps: true,
  midMax: 0.005,
  ownJets: true,
  ownAmount: 0.7,
  dig: 0.5,
  digLumps: 1,
  glint: 1,
  sprayAmount: 1,
};

export async function create(ctx) {
  const tStart = performance.now();
  const r = ctx.renderer,
    dev = r.device,
    world = ctx.world,
    fox = world.fox,
    seed = ctx.seed || 1;
  if (!fox?.rest || !fox.boneMatrices || !fox.skin) return null;
  FH.each('airGen', (g, p) => {
    GENERATORS['f_' + p.name] = g;
    if (!GENS_DEFAULT.gens.includes('f_' + p.name)) GENS_DEFAULT.gens = [...GENS_DEFAULT.gens, 'f_' + p.name];
  });
  const opt = ctx.options?.snowair || {};
  const P = {
    ...FLAGS,
    breakup: 1,
    coat: 1,
    seat: 1,
    grains: 1,
    powder: 0.75,
    ambient: 1,
    sss: world.terrain?.params?.sss ?? 1,
    ...GENS_DEFAULT,
    trim: { ...GENS_DEFAULT.trim },
    ...FH.merged('airOpts'),
    ...opt,
  };
  const owned = [];
  let bytes = 0;
  const own = (b) => {
    owned.push(b);
    bytes += b.size || 0;
    return b;
  };
  const CSL = GPUShaderStage.COMPUTE,
    VFL = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const lay = (spec, vis) =>
    dev.createBindGroupLayout({
      entries: Object.entries(spec).map(([b, c]) => ({
        binding: +b,
        visibility: vis,
        ...(c === 'u'
          ? { buffer: { type: 'uniform' } }
          : c === 'r'
            ? { buffer: { type: 'read-only-storage' } }
            : c === 'w'
              ? { buffer: { type: 'storage' } }
              : c === 'o'
                ? { storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }
                : c === 'd'
                  ? { texture: { sampleType: 'depth' } }
                  : { texture: { sampleType: 'float', viewDimension: '3d' } }),
      })),
    });
  const G_ = { 8: 't', 9: 't' };
  const L = {
    splat: lay({ 0: 'u', 1: 'r', 2: 'w' }, CSL),
    light: lay({ 0: 'u', 1: 'r', 2: 'o' }, CSL),
    ev: lay({ 0: 'u', 1: 'r', 2: 'w', 3: 'w', 4: 'r', 5: 'r' }, CSL),
    cl: lay({ 0: 'u', 1: 'r', 2: 'r', ...G_ }, VFL),
    qz: lay({ 0: 'u', 1: 'r', 3: 'r', 4: 'r', ...G_ }, VFL),
    qu: lay({ 0: 'u', 1: 'r', 2: 'd', 3: 'r', 4: 'r', ...G_ }, VFL),
  };
  const [HI, LO] = buildShapes(seed * 13 + 1, [2, 0]);
  const consts = `const HI_NV = ${HI.nv}u; const LO_NV = ${LO.nv}u; const LO_BASE = ${HI.vcount}u;\n`;
  const base = W.trim(r.commonWGSL),
    mod = (c, n) => shader(dev, base + W.HEAD + c, 'snowair.' + n);
  const cp = (name, l, entryPoint) =>
    dev.createComputePipeline({
      label: entryPoint,
      layout: r.pipelineLayout([l]),
      compute: { module: mod(name, entryPoint), entryPoint },
    });
  const ext = world.snow?.opticsWGSL,
    optics =
      typeof ext === 'string' && /fn\s+optBrdf/.test(ext) && /fn\s+optTrans/.test(ext) && /fn\s+optCavity/.test(ext)
        ? ext
        : W.OPTICS;
  const clCode = consts + W.GRIDREAD + optics + '\n' + W.CLUMP;
  const mC = mod(clCode, 'clump'),
    mG = mod(W.GRIDREAD + W.SPRAY, 'spray');
  const pSplat = cp(W.SPLAT, L.splat, 'splat'),
    pLight = cp(W.LIGHT, L.light, 'light'),
    pEv = cp(W.EVAL, L.ev, 'evalC');
  const pC = dev.createRenderPipeline({
    label: 'clump',
    layout: r.pipelineLayout([L.cl]),
    vertex: { module: mC, entryPoint: 'vs' },
    fragment: { module: mC, entryPoint: 'fs', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'back', frontFace: 'ccw' },
  });
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const pG = dev.createRenderPipeline({
    label: 'spray',
    layout: r.pipelineLayout([L.qu]),
    vertex: { module: mG, entryPoint: 'vs' },
    fragment: {
      module: mG,
      entryPoint: 'fs',
      targets: [
        { format: HDR_FORMAT, blend: { color: blend, alpha: blend } },
        { format: VEL_FORMAT, writeMask: 0 },
      ],
    },
    primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater' },
  });
  const mZ = slimTwin(dev, mG);
  const pZ = dev.createRenderPipeline({
    label: 'grainZ',
    layout: r.pipelineLayout([L.qz]),
    vertex: { module: mZ, entryPoint: 'vs' },
    fragment: { module: mZ, entryPoint: 'fsZ', targets: [{ format: VEL_FORMAT }] },
    primitive: { topology: 'triangle-strip' },
    depthStencil: DEPTH_STATE,
  });
  const T = world.terrain;
  if (!world.snow?.offset && T?.deform && 'info' in T.deform && !T.deform.info) {
    try {
      r.modules
        .find((m) => m.name === 'terrain')
        ?.update(r.setupFrame({ position: [0, 1, 13], target: [0, 0, 0], fovY: 0.12 }, 0, 0, 0));
    } catch (e) {}
  }
  const mk = (size, extra = 0) =>
    own(dev.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | extra }));
  const ubo = own(uniformBuffer(dev, 144)),
    bAcc = mk(W.GX * W.GY * W.GZ * 4),
    bInd = mk(64, GPUBufferUsage.INDIRECT);
  const ind0 = new Uint32Array(16);
  ind0[0] = HI.idx.length;
  ind0[8] = LO.idx.length;
  ind0[10] = HI.idx.length;
  ind0[11] = 16384;
  const cat = (a, b) => {
    const o = new a.constructor(a.length + b.length);
    o.set(a);
    o.set(b, a.length);
    return o;
  };
  const tex3 = (size, format, usage, bpp) => {
    const t = dev.createTexture({ size, format, usage, dimension: '3d' });
    owned.push(t);
    bytes += size[0] * size[1] * size[2] * bpp;
    return t;
  };
  const gs = [W.GX, W.GY, W.GZ];
  const vL = tex3(gs, 'rgba16float', GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING, 8).createView();
  const nT = tex3([NVOL, NVOL, NVOL], 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, 4);
  dev.queue.writeTexture({ texture: nT }, buildVolume(seed + 5), { bytesPerRow: NVOL * 4, rowsPerImage: NVOL }, [
    NVOL,
    NVOL,
    NVOL,
  ]);
  const G8 = { 8: vL, 9: nT.createView() };
  const bg = (layout, m) =>
    dev.createBindGroup({
      layout,
      entries: Object.entries({ 0: ubo, ...m }).map(([b, x]) => ({
        binding: +b,
        resource: x instanceof GPUBuffer ? { buffer: x } : x,
      })),
    });
  const bMV = own(storageBuffer(dev, cat(HI.data, LO.data))),
    mib = own(indexBuffer(dev, cat(HI.idx, LO.idx)));
  const B = { light: bg(L.light, { 1: bAcc, 2: vL }) },
    stats = {};
  let nD = 0,
    dT0 = 0,
    DQ;
  let box = null,
    lastRate = 1;
  let S,
    NC,
    bE,
    baked = [],
    bakedFor,
    qbg = null,
    qdepth = null;
  function fit(a0, a1) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      E = S.E;
    for (let i = a0; i < a1; i++) {
      if (((E[i * EMIT_F + 10] >> 8) & 4095) === 0) continue;
      for (let k = 0; k < 3; k++) {
        const a = E[i * EMIT_F + k],
          b = a + E[i * EMIT_F + 4 + k] * 0.25;
        lo[k] = Math.min(lo[k], a, b);
        hi[k] = Math.max(hi[k], a, b);
      }
    }
    if (lo[0] > hi[0]) return { vs: 0.03, o: [0, 0, 0] };
    const vs = Math.max(0.03, ...gs.map((g, k) => (hi[k] - lo[k] + 0.4) / g));
    return { vs, o: gs.map((g, k) => Math.round((lo[k] + hi[k]) / 2 / vs - g / 2) * vs) };
  }
  function build() {
    for (const b of baked) {
      b.destroy();
      bytes -= b.size;
      owned.splice(owned.indexOf(b), 1);
    }
    const t0 = performance.now();
    bakedFor = world.snow;
    S = bakeSnow(world, seed, DURATION, P);
    delete S.src;
    NC = Math.max(1, S.nC);
    bE = own(storageBuffer(dev, S.E));
    const bC = own(storageBuffer(dev, S.C)),
      bSt = mk(NC * 2 * 96),
      bD = own(storageBuffer(dev, S.dust));
    baked = [bE, bC, bSt, bD];
    DQ = { 3: bD, 4: fox.skin.buffer };
    nD = S.stat.dust;
    dT0 = 1e9;
    for (let i = 0; i < nD; i++) dT0 = Math.min(dT0, S.dust[i * 8 + 1]);
    Object.assign(B, {
      splat: bg(L.splat, { 1: bE, 2: bAcc }),
      qz: bg(L.qz, { 1: bE, ...DQ, ...G8 }),
      m: bg(L.cl, { 1: bMV, 2: bSt, ...G8 }),
      ev: bg(L.ev, { 1: bC, 2: bSt, 3: bInd, 4: fox.skin.buffer, 5: fox.skin.prevBuffer || fox.skin.buffer }),
    });
    qdepth = null;
    box = S.main ? fit(lower(S.main[0]), lower(S.main[1])) : null;
    if (box && box.vs > 0.07) box = null;
    Object.assign(stats, S.stat, {
      source: bakedFor ? 'solver' : 'body',
      bakeMs: Math.round(performance.now() - t0),
      gpuMB: +(bytes / 1048576).toFixed(1),
    });
    console.log('snowair:', JSON.stringify(stats));
  }
  if (ctx.options?.bburst === false) P.cores = false;
  build();
  stats.loadMs = Math.round(performance.now() - tStart);
  world.snowairStats = stats;
  const on = {
    snowair: true,
    clumps: true,
    coat: true,
    grains: true,
    powder: true,
    selfShadow: true,
    streaks: true,
    debris: true,
    glints: true,
  };
  const U = new Float32Array(36);
  (world.tunables ||= {}).bburst = BURST;
  if (ctx.options?.bburst && typeof ctx.options.bburst === 'object') Object.assign(BURST, ctx.options.bburst);
  let first = 0,
    nE = 0;
  function lower(t) {
    let a = 0,
      b = S.nE;
    while (a < b) {
      const m = (a + b) >> 1;
      if (S.ET[m] < t) a = m + 1;
      else b = m;
    }
    return a;
  }
  const drawMeshes = (pass, p) => {
    pass.setPipeline(p);
    pass.setBindGroup(2, B.m);
    pass.setIndexBuffer(mib, 'uint32');
    pass.drawIndexedIndirect(bInd, 0);
    pass.drawIndexedIndirect(bInd, 32);
  };
  const m = {
    name: 'snowair',
    order: 20,
    stats,
    params: P,
    features: Object.fromEntries(
      Object.keys(on).map((k) => [
        k,
        (v) => {
          on[k] = !!v;
          if (k === 'snowair' || k === 'coat') world.fxCoatLive?.set(v);
        },
      ]),
    ),
    update(f) {
      if (world.snow !== bakedFor) build();
      const t = f.time;
      first = lower(t - EMIT_LIFE);
      nE = on.powder || on.grains ? Math.max(0, lower(t) - first) : 0;
      if (opt.limit) nE = Math.min(nE, opt.limit);
      const G = box && t > S.main[0] && t < S.main[1] ? box : fit(first, first + nE),
        vs = G.vs,
        o = G.o;
      let rate = r.timeScale ?? f.timeScale;
      if (typeof rate === 'function') rate = r.timeScale ? r.timeScale(t) : rate(t);
      rate = Math.min(+rate, 2);
      if (!(rate > 0)) rate = f.dt > 1e-5 ? Math.min(1.5, Math.max(0.1, f.dt * 60)) : lastRate;
      lastRate = rate;
      U.set([
        ...o,
        vs,
        1 / (vs * gs[0]),
        1 / (vs * gs[1]),
        1 / (vs * gs[2]),
        nE > 0 && on.powder ? 1 : 0,
        t,
        first,
        nE,
        S.nC,
        +on.clumps,
        +on.coat,
        +on.grains,
        +on.powder,
        +on.selfShadow,
        +on.streaks,
        P.grains,
        P.powder,
        P.sss,
        on.streaks ? rate / 200 : 0,
        P.ambient,
        +on.debris,
        on.glints ? P.glint : 0,
        0,
        0,
        0,
      ]);
      {
        const I = BURST.info,
          k = I ? Math.max(0, +BURST.k || 0) : 0;
        U.set(
          k > 0
            ? [
                I.c[0],
                I.c[1],
                I.c[2],
                k * Math.max(0, +BURST.shade || 0) + 1e-3,
                I.t0,
                I.end,
                k * Math.max(0, +BURST.core || 0),
                k * Math.max(0, +BURST.veil || 0),
              ]
            : [0, 0, 0, 0, 0, 0, 0, 0],
          28,
        );
        if (k > 0) U.set([k * Math.max(0, +BURST.gap || 0), I.hd[0], I.hd[1]], 25);
      }
      dev.queue.writeBuffer(ubo, 0, U);
      dev.queue.writeBuffer(bInd, 0, ind0);
      stats.liveEmitters = nE;
    },
    encodePre(enc) {
      if (!on.snowair) return;
      const g = nE > 0 && on.powder;
      if (g) enc.clearBuffer(bAcc);
      const c = enc.beginComputePass();
      c.setBindGroup(0, r.frameBG);
      c.setBindGroup(1, r.emptyBG);
      const run = (p, b, x, y = 1, z = 1) => {
        c.setPipeline(p);
        c.setBindGroup(2, b);
        c.dispatchWorkgroups(x, y, z);
      };
      if (g) {
        run(pSplat, B.splat, Math.ceil((nE * W.KP) / 64));
        run(pLight, B.light, W.GX / 4, W.GY / 4, W.GZ / 4);
      }
      run(pEv, B.ev, Math.ceil(NC / 64));
      c.end();
    },
    drawOpaque(pass) {
      if (!on.snowair) return;
      pass.setBindGroup(1, r.emptyBG);
      drawMeshes(pass, pC);
    },
    drawTransparent(pass) {
      const dOn = nD > 0 && on.coat && U[8] >= dT0;
      if (!on.snowair || (!nE && !dOn)) return;
      if (qdepth !== r.views.depth) {
        qdepth = r.views.depth;
        qbg = bg(L.qu, { 1: bE, 2: qdepth, ...DQ, ...G8 });
      }
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, qbg);
      pass.setPipeline(pG);
      if (dOn) pass.draw(4, nD, 0, 4000000);
      if (!nE) return;
      const g = nE * W.KG,
        pw = on.powder ? nE * W.KP : 0;
      if (on.grains) pass.draw(4, g + pw);
      else pass.draw(4, pw, 0, g);
    },
    drawTransparentDepth(pass) {
      if (!on.snowair || !nE || !on.grains || m.drawTransparent !== m0) return;
      pass.setPipeline(pZ);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, B.qz);
      pass.draw(4, nE * W.KG);
    },
    dispose() {
      owned.forEach((b) => b.destroy());
    },
  };
  const m0 = m.drawTransparent;
  world.features = Object.assign(
    world.features || {},
    Object.fromEntries(Object.entries(m.features).map(([k, fn]) => [k === 'snowair' ? k : 'snowair.' + k, fn])),
  );
  return m;
}

import { slimTwin } from '../../engine/slim.js';
