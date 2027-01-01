import { SEAT } from '../rsculpt/seat.js';

import { SHADOW_PASS_WGSL } from '../../engine/common.js';
import { shader, storageBuffer, vertexBuffer, indexBuffer, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT } from '../../engine/renderer.js';
import { withLight } from './fl-shim-1.js';
import { bakeBark } from './bark.js';
import { LIBRARY } from './grow.js';
import { buildTree, buildStands, crownable, VW, SW } from './build.js';
import { exposure, skyline } from './crown.js';
import { buildBoth } from './twigs.js';
import { bakeSprays } from './sprays.js';
import { place, standLight } from './place.js';
import { frameWood, MID_BIRCH } from './frame.js';
import { valeViews } from './valeviews.js';
import * as SH from './wgsl.js';
import { buildValley, plantValley, valleyShader, valleyShadow } from './valley.js';
import * as GV from '../rvalley/wood-crowns.js';
import * as GCAP from '../rvalley/free-cap.js';
import { VKEEP, vkeepOld } from '../rvalley/lead-keep.js';
import { crownRoom, crownBuf } from '../fargi/index.js';
import { clamp, sstep, sat, hash2 } from './util.js';
import { mul, lookAt, perspectiveRevInf } from '../../engine/math.js';
import { lodOf } from '../lod/core.js';
import * as DENSE from './dense/live.js';
import * as CLX from './crownlod.js';
import { nearBoughs } from './near/live.js';

export const PARAMS = {
  quality: 1.0,
  wind: 0.6,
  amb: 1.0,
  sun: 1.0,
  twig: 1.0,
  glow: 0.5,
  frost: 0.12,
  dens: 0.9,
  warm: 0.5,
  crownSun: 1.1,
  barkSun: 1.0,
  calm: 0.6,
  bark: 1.0,
  relief: 1.0,
  self: 0.7,
  stand: 0.8,
  snow: 0.5,
  shadow: 0.45,
  barkAmb: 1.0,
  farDens: 1.1,
  valeSun: 0.75,
  valeAmb: 0.85,
  valeDens: 1.25,
  valeFirm: 0.45,
  valeFlank: 0.35,
  valeBirchSun: 0.7,
  valeBirchAmb: 0.8,
  valeCool: 0.9,
  crown: 1.0,
  cwGold: 4.4,
  cwShade: 0.85,
  cwDens: 1.5,
  cwLimb: 1.6,
  cwReach: 1.8,
  cwLimbTone: 2.6,
  cwAir: 0.7,
  cwForm: 1.0,
  cwDeep: 0.8,
  cwRim: 1.3,
  cwFirm: 0.4,
  cwInner: 0.05,
  cwKeep: 1.8,
  fine: 1.0,
  fnDens: 1.5,
  fnFilt: 1.6,
  fnThru: 1.0,
  fnLimb: 1.4,
  fnLimbTone: 0.85,
  fnPhys: 1.0,
  fnPick: 0.8,
  fnGold: 1.1,
  fnOpen: 0.0,
  fnShade: 0.95,
  fnLevel: 0.0,
  fnInner: 0.6,
  fnGrow: 1.1,
  fnEdge: 1.0,
  peel: 1.0,
  peelWhite: 1.5,
  peelDark: 1.9,
  peelForm: 1.0,
  peelFar: 1.0,
  peelLift: 2.2,
  peelCrust: 1.0,
  fnWarm: 0.5,
  fnClump: 1.0,
  fnBody: 0.35,
  fnDroop: 0.6,
  fnLoose: 1.0,
  fnNear: 0.6,
  frame: 1.0,
  lod: 1.0,
  budget: 50000,
  fill: 7.0,
  cull: 0.03,
  impDepth: 120,
  steady: 1,
  near: 1.2,
  imp: 110,
  on: 1,
  lx0: 0,
  lx1: 0,
  lx2: 0,
  lx3: 0,
  lx4: 0,
  lx5: 0,
  ...CLX.KNOBS,
  ...GV.KNOBS,
};

const REAL_LIGHT = {
  warm: 0.5,
  crownSun: 2.3,
  barkSun: 1.0,
  glow: 0.9,
  amb: 2.9,
  barkAmb: 1.05,
  frost: 0.12,
  dens: 0.8,
  self: 0.45,
  stand: 0.95,
  snow: 0.35,
};

function runJobs(n, sunEl) {
  const nw = Math.max(1, Math.min(5, (navigator.hardwareConcurrency || 4) - 1));
  const local = () => ({
    sprays: bakeSprays(),
    lib: LIBRARY.map((_, i) => {
      const t = buildTree(i, sunEl);
      if (crownable(i)) t.alt = buildTree(i, sunEl, null, true);
      return t;
    }),
  });
  if (typeof Worker === 'undefined') return Promise.resolve(local());
  const ws = [];
  const call = (w, msg) =>
    new Promise((res, rej) => {
      w.onmessage = (e) => (e.data.err ? rej(new Error(e.data.err)) : res(e.data.r));
      w.onerror = (e) => rej(new Error(e.message || 'worker'));
      w.postMessage(msg);
    });
  try {
    for (let i = 0; i < nw; i++) ws.push(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
  } catch {
    return Promise.resolve(local());
  }
  const groups = ws.map(() => []);
  const order = LIBRARY.map((s, i) => i).sort(
    (a, b) => LIBRARY[b].d * (LIBRARY[b].stems || 1) - LIBRARY[a].d * (LIBRARY[a].stems || 1),
  );
  order.forEach((id, k) => groups[(k + 1) % nw].push(id));
  let sprays;
  return Promise.all(
    ws.map(async (w, k) => {
      if (k === 0) sprays = await call(w, { job: 'sprays' });
      return call(w, { job: 'trees', ids: groups[k], sunEl });
    }),
  )
    .then((rs) => {
      const lib = [];
      for (const r of rs) for (const t of r) lib[t.idx] = t;
      return { sprays, lib };
    })
    .catch((e) => {
      console.warn('trees: workers failed, building inline', e);
      return local();
    })
    .finally(() => ws.forEach((w) => w.terminate()));
}

const IW = 20;
const elevOf = (sun) => clamp(Math.asin(clamp(sun[1] / Math.hypot(...sun), 0, 1)), 0.06, 0.6);
let early_ = null;

export function early(ctx) {
  const d = ctx.film?.sunDir;
  if (d && !ctx.options?.treesLate) early_ = { el: elevOf(d), p: runJobs(LIBRARY.length, elevOf(d)) };
}

export async function create(ctx, layoutArg) {
  const r = ctx.renderer,
    dev = r.device,
    W = ctx.world,
    O = ctx.options || {};
  const t0 = performance.now(),
    stats = { ms: {} };
  const F = ctx.film || W.film;
  const L0 = layoutArg || F?.layout || ctx.layout || W.layout || (await import('../layout.js'));
  const real = r.commonWGSL.includes('fn flShade(');
  const LP_ = { ...(L0.trees?.params || {}) },
    LQ = { ...(L0.trees?.place || {}) };
  if (!(L0.trees?.version >= 2)) {
    if (LP_.farDens > 1) LP_.farDens = PARAMS.farDens * Math.pow(LP_.farDens, 0.25);
    if (LQ.density > 1) LQ.density = Math.sqrt(LQ.density);
    if (LQ.farBudget) LQ.farBudget = Math.round(LQ.farBudget * 0.5);
  }
  const P = {
    ...PARAMS,
    ...(real ? REAL_LIGHT : {}),
    ...LP_,
    ...(F?.rwood ? { snow: F.rwood.W.snow } : {}),
    ...(O.trees || {}),
  };
  const pv = !real && r.commonWGSL.includes('fn pvAir(');
  const vol = r.stages?.volumetric?.params;
  const hostAir = !real && !pv && vol && vol.airDensity !== undefined;
  if (!real) {
    P.amb *= 1.6;
    P.barkAmb *= 1.5;
  }
  const common = F?.wgsl ? F.wgsl() : withLight(r.commonWGSL);
  const gpuLand = real || common.includes('return landShade(p)');
  SH.VIS.open = common.includes('fn flKey(')
    ? common.includes('fn flLiftF(') && common.includes('fn flCrownOpen(')
      ? 'flCrownOpen(p, flLiftF(p, s))'
      : 's'
    : '';
  const HEAD =
    common +
    SH.head(
      pv ? 'pvAir(c, p)' : hostAir ? 'tHostAir(c, p)' : 'flAir(c, p)',
      gpuLand ? 'flLandVis(p)' : pv ? 'keyVis(p)' : '1.0',
      pv ? 'pvAir(c, p)' : 'c',
      real &&
        ['flCalm(', 'flCrownSun(', 'flCrownAmb(', 'flCrownOpen(', 'flCrownAlb(', 'flAirAt('].every((f) =>
          common.includes('fn ' + f),
        ),
    );
  const sun = F?.sunDir || L0.sun?.dir || r.sun.dir;
  const sunEl = elevOf(sun);
  const jobs = early_ && Math.abs(early_.el - sunEl) < 1e-6 ? early_.p : runJobs(LIBRARY.length, sunEl);
  early_ = null;
  const bark = bakeBark(dev, 1024);
  const VF = 3;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: VF, texture: {} },
      { binding: 5, visibility: VF, texture: { viewDimension: '2d-array' } },
      { binding: 6, visibility: VF, texture: { viewDimension: '2d-array' } },
      { binding: 7, visibility: VF, buffer: { type: 'read-only-storage' } },
      { binding: 8, visibility: VF, texture: { viewDimension: '2d-array' } },
      { binding: 9, visibility: VF, texture: { viewDimension: '2d-array' } },
      { binding: 10, visibility: VF, buffer: { type: 'read-only-storage' } },
    ],
  });
  const pl = r.pipelineLayout([bgl]),
    spl = r.pipelineLayout([bgl], true);
  const vb = [
    {
      arrayStride: VW * 4,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
        { shaderLocation: 2, offset: 16, format: 'float32x2' },
        { shaderLocation: 3, offset: 24, format: 'unorm8x4' },
        { shaderLocation: 4, offset: 28, format: 'unorm8x4' },
      ],
    },
  ];
  const bl = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const blendT = [
    { format: OPAQUE_TARGETS[0].format, blend: { color: bl, alpha: { srcFactor: 'zero', dstFactor: 'one' } } },
    { format: OPAQUE_TARGETS[1].format, writeMask: 0 },
  ];
  const roD = { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater' };
  const mSolid = shader(dev, HEAD + SH.SOLID + SH.SOLID_FS, 'treesSolid');
  const mSolidS = shader(dev, HEAD + SHADOW_PASS_WGSL + SH.SOLID + SH.SOLID_SH, 'treesSolidS');
  const mStr = shader(dev, HEAD + SH.STRAND, 'treesStrand');
  const mStrS = shader(dev, HEAD + SHADOW_PASS_WGSL + SH.STRAND_SH, 'treesStrandS');
  const mImp = shader(dev, HEAD + SH.IMPOSTOR, 'treesImp');
  const mImpS = shader(dev, HEAD + SHADOW_PASS_WGSL + SH.IMP_SH, 'treesImpS');
  const strip = { topology: 'triangle-strip' };
  const mk = (label, m, vs, fs, o = {}) =>
    dev.createRenderPipeline({
      label,
      layout: o.sh ? spl : pl,
      vertex: { module: m, entryPoint: vs, buffers: o.vb || [] },
      fragment: fs ? { module: m, entryPoint: fs, targets: o.t || [] } : undefined,
      depthStencil: o.d || DEPTH_STATE,
      primitive: o.p || {},
    });
  const pipes = {
    solid: mk('treesSolid', mSolid, 'vs', 'fs', { vb, t: OPAQUE_TARGETS }),
    solidS: mk('treesSolidS', mSolidS, 'vsS', null, { vb, sh: 1 }),
    str: mk('treesStrand', mStr, 'vs', 'fs', { t: blendT, d: roD }),
    strS: mk('treesStrandS', mStrS, 'vsH', 'fsH', { sh: 1 }),
    imp: mk('treesImp', mImp, 'vs', 'fs', { t: blendT, d: roD }),
    impD: mk('treesImpD', mImp, 'vsD', 'fsD', { t: [OPAQUE_TARGETS[1]] }),
    impS: mk('treesImpS', mImpS, 'vsH', 'fsH', { sh: 1, p: strip }),
  };
  const { sprays, lib } = await jobs;
  lib.push(...buildStands(lib));
  const lib0 = lib.slice();
  const VO_ =
    L0.trees?.valley === false || L0.trees?.valley === 0
      ? { on: 0 }
      : { ...(L0.trees?.valley || {}), ...(O.treesValley ? { v: 1, ...O.treesValley } : {}) };
  const vale = !!F?.shots?.length && !O.treesLineup && VO_.on !== 0 && VO_.on !== false;
  if (vale) {
    lib.push(...buildValley(lib0));
    const mVS = shader(dev, HEAD + SHADOW_PASS_WGSL + valleyShadow(SH.IMP_SH), 'treesImpS');
    pipes.valeS = mk('treesValeS', mVS, 'vsH', 'fsH', { sh: 1, p: strip });
  }
  const gvOn = vale && VO_.groves !== 0 && HEAD.includes('cv: vec4f');
  const gvLoad = gvOn
    ? GV.load().catch((e) => {
        console.warn('[rvalley] ' + e);
        return null;
      })
    : null;
  const CW = L0.trees?.crown !== 0 && O.treesCrown !== 0 && !!F?.shots?.length && !O.treesLineup,
    stock = new Map();
  for (let i = 0; i < LIBRARY.length; i++) {
    const t = lib[i],
      alt = t.alt;
    delete t.alt;
    if (!CW || !alt) continue;
    if (MID_BIRCH.includes(t.name)) {
      stock.set(i, lib.length);
      lib.push({ ...t, idx: lib.length });
    }
    lib[i] = { ...alt, opacity: t.opacity };
  }
  stats.ms.grow = Math.round(performance.now() - t0);
  let nv = 0,
    ni = 0,
    ns = 0;
  for (const t of lib) {
    for (const m of t.meshes) {
      nv += m.v.length / VW;
      ni += m.i.length;
    }
    ns += t.strands.length / SW;
  }
  const V = new Float32Array(Math.max(VW, nv * VW)),
    IX = new Uint32Array(Math.max(3, ni)),
    S = new Float32Array(ns * SW),
    VU = new Uint32Array(V.buffer),
    SU = new Uint32Array(S.buffer);
  nv = ni = ns = 0;
  const arch = new Float32Array(lib.length * 16),
    snow0 = F?.rwood && O.trees?.snow === undefined ? (LP_.snow ?? (real ? REAL_LIGHT.snow : PARAMS.snow)) : P.snow;
  lib.forEach((t, k) => {
    t.lods = t.meshes.map((m) => {
      VU.set(new Uint32Array(m.v.buffer, m.v.byteOffset, m.v.length), nv * VW);
      for (let q = 0; q < m.i.length; q++) IX[ni + q] = m.i[q] + nv;
      const o = { i0: ni, ni: m.i.length, base: 0 };
      nv += m.v.length / VW;
      ni += m.i.length;
      return o;
    });
    SU.set(new Uint32Array(t.strands.buffer, t.strands.byteOffset, t.strands.length), ns * SW);
    t.s0 = ns;
    ns += t.strands.length / SW;
    const [x0, x1, z0, z1] = t.box,
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    let rad = 0.5,
      top = t.h;
    for (let i = t.bake[0]; i < t.bake[0] + t.bake[1]; i++) {
      const o = i * SW,
        f = t.strands,
        m = f[o + 3] * 0.7;
      for (const q of [0, 4]) {
        rad = Math.max(rad, Math.hypot(f[o + q] - cx, f[o + q + 2] - cz) + m);
        top = Math.max(top, f[o + q + 1] + m * 0.5);
      }
    }
    t.rad = rad;
    t.top = top;
    t.tau = -Math.log(1 - Math.min(0.9, t.opacity));
    t.center = [cx, top / 2, cz];
    const con = t.kind === 'birch' ? 0 : 1;
    const hh = (top / 2) * 1.03 + 0.1 + (t.valley ? 0.6 : t.stand ? 3 : 0);
    let lo = top;
    const U32 = new Uint32Array(t.strands.buffer, t.strands.byteOffset, t.strands.length);
    for (let i = t.bake[0]; i < t.bake[0] + t.bake[1]; i++) {
      const o = i * SW,
        f = t.strands;
      if (U32[o + 10] >>> 24 >= 254) continue;
      const m = U32[o + 9] & 255 ? f[o + 3] * 0.8 : 0.1;
      lo = Math.min(lo, f[o + 1] - m, f[o + 5] - m);
    }
    let bx0 = 1e9,
      bx1 = -1e9,
      bz0 = 1e9,
      bz1 = -1e9;
    for (let i = t.bake[0]; i < t.bake[0] + t.bake[1]; i++) {
      const o = i * SW,
        f = t.strands;
      if (U32[o + 10] >>> 24 < 254) continue;
      for (const q of [0, 4])
        if (f[o + q + 1] <= lo + 1.5) {
          const m = f[o + q + 3] + 0.15;
          bx0 = Math.min(bx0, f[o + q] - m);
          bx1 = Math.max(bx1, f[o + q] + m);
          bz0 = Math.min(bz0, f[o + q + 2] - m);
          bz1 = Math.max(bz1, f[o + q + 2] + m);
        }
    }
    let split = clamp((lo - 0.3 - (top / 2 - hh)) / (2 * hh), 0, 0.8);
    if (bx0 > bx1 || t.stand) split = 0;
    arch.set(
      [
        cx,
        top / 2,
        cz,
        rad * 1.03,
        hh,
        k,
        con,
        t.cr,
        t.cx,
        (t.clo + t.h) / 2,
        t.cz,
        t.crown ? -1 : t.valley ? snow0 * 0.2 : t.stand ? snow0 * 0.3 : P.snow,
        split,
        split ? Math.hypot(bx1 - bx0, bz1 - bz0) / 2 : 0,
        split ? (bx0 + bx1) / 2 : 0,
        split ? (bz0 + bz1) / 2 : 0,
      ],
      k * 16,
    );
    t.meshes = null;
    t.strands = null;
  });
  const vbuf = vertexBuffer(dev, V, 'treesV'),
    ibuf = indexBuffer(dev, IX, 'treesI'),
    abuf = storageBuffer(dev, arch, 'treesA');
  const Q = new Uint32Array(Math.max(1, ns) * 6);
  for (let i = 0, o = 0; i < ns; i++, o += 6) {
    const v = i * 4;
    Q[o] = v;
    Q[o + 1] = v + 1;
    Q[o + 2] = v + 2;
    Q[o + 3] = v + 1;
    Q[o + 4] = v + 3;
    Q[o + 5] = v + 2;
  }
  let sbuf = storageBuffer(dev, S, 'treesS'),
    qbuf = indexBuffer(dev, Q, 'treesQ');
  stats.verts = nv;
  stats.strands = ns;
  const m0 = sprays.mips[0];
  const atlas = dev.createTexture({
    size: [m0.w, m0.h],
    format: 'rgba8unorm',
    mipLevelCount: sprays.mips.length,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    label: 'treesAtlas',
  });
  sprays.mips.forEach((m, l) =>
    dev.queue.writeTexture({ texture: atlas, mipLevel: l }, m.data, { bytesPerRow: m.w * 4 }, [m.w, m.h]),
  );
  const atlasV = atlas.createView();
  const { NA, NE, W: FW, H: FH } = SH.IMP,
    AW = NA * FW,
    AH = NE * FH;
  const impU =
    GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | (gvOn ? GPUTextureUsage.COPY_DST : 0);
  const gvData = gvOn ? await gvLoad : null;
  const impA = dev.createTexture({
    size: [AW, AH, lib.length + (gvData ? 1 : 0)],
    format: 'rgba8unorm',
    mipLevelCount: 5,
    usage: impU,
    label: 'treesImpA',
  });
  const impB = dev.createTexture({
    size: [AW, AH, lib.length],
    format: 'rgba8unorm',
    mipLevelCount: 5,
    usage: impU,
    label: 'treesImpB',
  });
  {
    const tmp = [0, 1].map(() => dev.createTexture({ size: [AW, AH], format: 'rgba16float', usage: impU }));
    const tv = tmp.map((t) => t.createView());
    const bm = shader(dev, SH.BAKE, 'treesBake'),
      rm = shader(dev, SH.RESOLVE, 'treesResolve');
    const add = { srcFactor: 'one', dstFactor: 'one' };
    const bl0 = dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: 3, buffer: { type: 'uniform' } },
        { binding: 2, visibility: 2, texture: {} },
        { binding: 3, visibility: 2, sampler: {} },
      ],
    });
    const rl0 = dev.createBindGroupLayout({
      entries: [0, 1].map((b) => ({ binding: b, visibility: 2, texture: { sampleType: 'unfilterable-float' } })),
    });
    const bp = GPUDevice.prototype.createRenderPipeline.call(dev, {
      layout: dev.createPipelineLayout({ bindGroupLayouts: [bl0] }),
      vertex: { module: bm, entryPoint: 'vs' },
      fragment: {
        module: bm,
        entryPoint: 'fs',
        targets: [0, 1].map(() => ({ format: 'rgba16float', blend: { color: add, alpha: add } })),
      },
    });
    const rp = GPUDevice.prototype.createRenderPipeline.call(dev, {
      layout: dev.createPipelineLayout({ bindGroupLayouts: [rl0] }),
      vertex: { module: rm, entryPoint: 'vs' },
      fragment: { module: rm, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }] },
    });
    const rbg = dev.createBindGroup({ layout: rl0, entries: tv.map((v, b) => ({ binding: b, resource: v })) });
    const ub = dev.createBuffer({ size: 256 * lib.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const enc = dev.createCommandEncoder();
    lib.forEach((t, k) => {
      dev.queue.writeBuffer(ub, k * 256, arch, k * 16, 16);
      const bg = dev.createBindGroup({
        layout: bl0,
        entries: [
          { binding: 0, resource: { buffer: sbuf } },
          { binding: 1, resource: { buffer: ub, offset: k * 256, size: 64 } },
          { binding: 2, resource: atlasV },
          { binding: 3, resource: r.linearSmp },
        ],
      });
      let p = enc.beginRenderPass({
        colorAttachments: tv.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      });
      p.setPipeline(bp);
      p.setBindGroup(0, bg);
      p.setIndexBuffer(qbuf, 'uint32');
      p.drawIndexed(t.bake[1] * 6, NA * NE, (t.s0 + t.bake[0]) * 6, 0, 0);
      p.end();
      p = enc.beginRenderPass({
        colorAttachments: [impA, impB].map((x) => ({
          view: x.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
        })),
      });
      p.setPipeline(rp);
      p.setBindGroup(0, rbg);
      p.draw(3);
      p.end();
    });
    if (gvData) GV.upload(dev, impA, lib.length, gvData);
    generateMips(dev, impA, enc);
    generateMips(dev, impB, enc);
    dev.queue.submit([enc.finish()]);
  }
  const t1 = performance.now();
  vkeepOld(true);
  const L = adapt(L0, ctx, F, sun);
  let placed;
  if (O.treesLineup) {
    const { names, gap = 10, z = -10, x: x0 = 0 } = O.treesLineup;
    placed = {
      nNear: 0,
      trees: names.map((n, i) => {
        const a = lib.findIndex((t) => t.name === n),
          x = x0 + (i - (names.length - 1) / 2) * gap;
        return {
          x,
          y: L.height(x, z),
          z,
          a,
          s: 1,
          rot: 0.7 * i,
          tx: 0,
          tz: 0,
          seed: 0.3 + i * 0.17,
          tint: 0.5,
          girth: 1,
        };
      }),
    };
  } else
    placed = place(L, lib0, {
      seed: (ctx.seed || 1) * 17,
      ...L.place,
      ...LQ,
      ...(O.treesPlace || {}),
      ...(ctx.treesPlace || {}),
    });
  if (F?.shots?.length && !O.treesLineup) {
    try {
      placed = frameWood(placed, lib0, L, F, { ...(L0.trees?.frame || {}), ...(O.treesFrame || {}) }, lib);
      stats.frame = placed.frame;
    } catch (e) {
      console.warn('[rwood] frame skipped', e);
      if (O.filmStrict) throw e;
    }
  }
  if (F?.rwood && F.shots?.length && !O.treesLineup) {
    try {
      placed = F.rwood.regroup(placed, lib0, L);
      stats.wood = placed.wood;
    } catch (e) {
      console.warn('[rwood] trees skipped', e);
      if (O.filmStrict) throw e;
    }
  }
  const trees = placed.trees;
  if (F?.shots?.length && !O.treesLineup) {
    const cs = F.shots.map((s) => s.cam.position),
      ex = cs.reduce((a, c) => a + c[0], 0) / cs.length,
      ez = cs.reduce((a, c) => a + c[2], 0) / cs.length,
      st = (Math.PI * 2) / NA;
    for (const t of trees) {
      if (t.hero || (!lib[t.a].stand && Math.hypot(t.x - ex, t.z - ez) < 60)) continue;
      const a = Math.atan2(ez - t.z, ex - t.x);
      t.rot = a - Math.round((a - t.rot) / st) * st;
    }
  }
  standLight(trees, lib, L, !gpuLand && !pv);
  F?.rwood?.shade(trees);
  const N0 = trees.length;
  let VW0 = null;
  if (vale) {
    try {
      const shots = F.shots.map((s) => {
        const path = [];
        for (let k = 0; k <= 16; k++) path.push(s.at(s.t0 + (s.t1 - s.t0) * (0.002 + (0.996 * k) / 16)));
        return { id: s.id, leap: !!s.leap, establish: !!s.establish, cam: s.cam, path };
      });
      VW0 = plantValley(L, lib, trees, VO_.pinned === 0 ? shots : valeViews(), {
        seed: (ctx.seed || 1) * 17,
        farR: placed.farR,
        ...VO_,
        film: shots,
      });
    } catch (e) {
      console.warn('trees: valley wood skipped', e?.stack || e);
      VW0 = null;
    }
    if (VW0) {
      const cs = F.shots.map((s) => s.cam.position),
        ex = cs.reduce((a, c) => a + c[0], 0) / cs.length,
        ez = cs.reduce((a, c) => a + c[2], 0) / cs.length,
        st = (Math.PI * 2) / NA;
      for (const t of VW0.trees) {
        const a = Math.atan2(ez - t.z, ex - t.x);
        t.rot = a - Math.round((a - t.rot) / st) * st;
      }
      if (VO_.pinned !== 0 && VO_.close !== 0) VW0.hunt = [];
      VW0.trees = VW0.trees.filter((t) => Math.hypot(t.x - 32, t.z + 172) > 40);
      if (placed.frameCut) VW0.trees = VW0.trees.filter((t) => t.gv?.near || !placed.frameCut(t));
      if (VW0.peakAll) {
        vkeepOld(true);
        standLight(
          placed.frameCut ? VW0.peakAll.filter((t) => !placed.frameCut(t)) : VW0.peakAll,
          lib,
          L,
          !gpuLand && !pv,
        );
        vkeepOld(false);
        VW0.peakAll = null;
      }
      if (VW0.closeOnly) {
        vkeepOld(true);
        standLight(
          VW0.trees.filter((t) => t.only !== 1),
          lib,
          L,
          !gpuLand && !pv,
        );
        vkeepOld(false);
        standLight(
          VW0.trees.filter((t) => t.only !== 2 && !t.peak).map((t) => (t.only ? t : { ...t })),
          lib,
          L,
          !gpuLand && !pv,
        );
      } else standLight(VW0.trees, lib, L, !gpuLand && !pv);
      for (const t of VW0.trees) trees.push(t);
      stats.valley = VW0.stats;
    }
  }
  if (VKEEP.on) {
    vkeepOld(false);
    for (let i = 0; i < N0; i++) trees[i].y += VKEEP.delta(trees[i].x, trees[i].z);
  }
  let EX = new Map();
  if (CW) {
    const eye = placed.frameEye || F.shots[0].cam.position;
    for (let i = 0; i < N0; i++) {
      const t = trees[i];
      if (t.mid) {
        if (stock.has(t.a)) t.a = stock.get(t.a);
      } else if (lib[t.a].crown) t.cw = 1;
    }
    EX = exposure(trees, lib, sun, eye);
  }
  const aloft = new Set();
  const inVale = (i) => !aloft.has(i) && (!VW0 || i >= N0 || !VW0.drop[i] || !!trees[i].wood);
  stats.ms.place = Math.round(performance.now() - t1);
  stats.trees = trees.length;
  stats.near = placed.nNear;
  stats.openings = placed.openings;
  stats.groves = placed.groves;
  const N = Math.max(1, trees.length),
    ID = new Float32Array(N * IW);
  const TX = new Float32Array(N),
    TY = new Float32Array(N),
    TZ = new Float32Array(N),
    TR = new Float32Array(N),
    TH = new Float32Array(N),
    TA = new Uint16Array(N),
    TG = new Float32Array(N),
    TQ = new Float32Array(N),
    TB = new Float32Array(N),
    TT = new Float32Array(N),
    TP = new Float32Array(N),
    TW = new Float32Array(N),
    TC = new Float32Array(N),
    TO = new Float32Array(N);
  const huntIds = (F?.shots || []).filter((s) => s.leap).map((s) => s.id);
  trees.forEach((t, i) => {
    const A = lib[t.a],
      c = Math.cos(t.rot),
      s = Math.sin(t.rot),
      h = A.h * t.s;
    ID.set(
      [
        t.x,
        t.y,
        t.z,
        t.s,
        c,
        s,
        t.tx,
        t.tz,
        t.seed,
        t.tint,
        t.girth,
        t.a,
        t.v1 ?? 1,
        t.v2 ?? 1,
        t.v3 ?? 1,
        0.5 + ((t.seed * 13.7) % 1),
        h,
        A.cr * t.s,
        t.calm || 0,
        t.thin || 0,
      ],
      i * IW,
    );
    if (t.cw) {
      const e = EX.get(i) || [0.1, 0.3, 0.8, 0.5];
      ID.set([e[0], e[1], e[2]], i * IW + 12);
      ID[i * IW + 18] = e[3];
    }
    const lx = A.center[0] * t.girth * t.s,
      lz = A.center[2] * t.girth * t.s,
      ly = A.center[1] * t.s;
    if (t.valley) {
      ID[i * IW + 18] = t.side || 0;
      ID[i * IW + 19] = t.lone || 0;
      TX[i] = t.x + c * lx - s * lz;
      TY[i] = t.y + ly;
      TZ[i] = t.z + s * lx + c * lz;
      TR[i] = Math.hypot(A.rad * t.girth * (1 + Math.hypot(t.tx, t.tz)), A.top / 2) * t.s + 0.5;
      TH[i] = h;
      TA[i] = t.a;
      TG[i] = t.girth;
      TQ[i] = 1;
      TW[i] = A.rad * t.s * t.girth;
      TC[i] = A.cr * t.s * t.girth;
      TO[i] = A.tau * 0.6;
      TB[i] = t.y;
      TT[i] = A.top * t.s;
      TP[i] = 0;
      return;
    }
    TX[i] = t.x + c * lx - s * lz + t.tx * ly;
    TY[i] = t.y + ly;
    TZ[i] = t.z + s * lx + c * lz + t.tz * ly;
    TR[i] = Math.hypot(A.rad * t.girth, A.top / 2) * t.s + 0.5;
    TH[i] = h;
    TA[i] = t.a;
    TG[i] = t.girth;
    TQ[i] = 1 - arch[t.a * 16 + 12] * 0.8;
    TW[i] = A.rad * t.s * t.girth;
    TC[i] = A.cr * t.s * t.girth;
    TO[i] = A.tau * 0.6;
    TB[i] = t.y;
    TT[i] = A.top * t.s;
    let pr = t.hero ? (t.caster ? 1.1 : 2.0) : 1;
    if (F?.seenPx && i < placed.nNear) {
      const px = F.seenPx(TX[i], TY[i], TZ[i], h / 2);
      let hp = 0;
      for (const id of huntIds) hp = Math.max(hp, F.seenPx(TX[i], TY[i], TZ[i], h / 2, id));
      if (hp > 700) pr = Math.max(pr, 1.4);
      else if (px === 0) pr = 0.7;
    }
    TP[i] = A.stand ? 0 : pr;
  });
  let gvX = null;
  if (gvData && VW0) {
    try {
      gvX = GV.expand(trees, lib, N0, L, VO_.groveOpt || {});
      GV.bounds(gvX, { TX, TY, TZ, TR, TH, TT, TW, TC });
      stats.groves2 = gvX.stats;
    } catch (e) {
      console.warn('[rvalley] ' + (e.stack || e));
      gvX = null;
    }
  }
  const ibufI = storageBuffer(dev, ID, 'treesInst');
  const CELL = 96;
  const cellsOf = (n, use) => {
    const cmap = new Map();
    for (let i = 0; i < n; i++) {
      if (use && !use(i)) continue;
      const k = Math.floor(TX[i] / CELL) * 4096 + Math.floor(TZ[i] / CELL);
      let c = cmap.get(k);
      if (!c) cmap.set(k, (c = { ids: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
      c.ids.push(i);
      const p = [TX[i], TY[i], TZ[i]];
      for (let a = 0; a < 3; a++) {
        c.lo[a] = Math.min(c.lo[a], p[a] - TR[i]);
        c.hi[a] = Math.max(c.hi[a], p[a] + TR[i]);
      }
    }
    return [...cmap.values()].map((c) => ({
      ids: Uint32Array.from(c.ids),
      c: c.lo.map((v, a) => (v + c.hi[a]) / 2),
      r: Math.hypot(...c.lo.map((v, a) => (c.hi[a] - v) / 2)),
    }));
  };
  let fk = clamp(+P.frame, 0, 1);
  const fkOn = (i) => fk >= 1 || !trees[i]?.rw || trees[i].rw <= fk;
  const swapC = VW0?.closeOnly || null;
  const inWide = (i) => inVale(i) && trees[i].only !== 2,
    inClose = (i) => inVale(i) && trees[i].only !== 1;
  let cells0 = cellsOf(N0, fkOn),
    cells1 = VW0 ? cellsOf(trees.length, (i) => inWide(i) && fkOn(i)) : cells0;
  let cells2 = swapC ? cellsOf(trees.length, (i) => inClose(i) && fkOn(i)) : cells1;
  let cells = cells1;
  const cellsFor = (id) => (VW0 && VW0.hunt.includes(id) ? cells0 : swapC && swapC.includes(id) ? cells2 : cells1);
  const nearList = trees
    .filter((t, i) => i < N0 && Math.abs(t.x) < 130 && Math.abs(t.z) < 130)
    .map((t) => {
      const A = lib[t.a];
      const kind =
        A.kind !== 'birch'
          ? A.kind
          : A.cls === 'sapling'
            ? 'sapling'
            : A.cls === 'broken'
              ? 'snag'
              : A.cls === 'clump'
                ? 'clump'
                : 'mature';
      return {
        x: t.x,
        y: t.y,
        z: t.z,
        r: A.r * t.s,
        h: A.h * t.s,
        crownR: A.cr * t.s,
        kind,
        species: A.kind,
        dense: A.kind === 'birch' ? 0.3 : A.kind === 'pine' ? 0.7 : 1,
      };
    });
  const li = (W.lightInput ||= {});
  li.canopyH ??= 16;
  if (F?.addTree) {
    F.addTree(nearList.filter((t) => t.kind !== 'sapling'));
    if (F.land && !O.land?.forestFrom) {
      const far = placed.farR || 3000,
        LT = L0.trees || {};
      const reach =
        LT.treesTo ??
        O.treesTo ??
        Math.round(Math.min(600, far * 0.3) * clamp(Math.sqrt(placed.thin ?? 1) * 1.2, 0.6, 1));
      if (LT.forestFrom || LT.forestTo)
        Object.assign(F.land, { forestFrom: LT.forestFrom ?? reach * 0.6, forestTo: LT.forestTo ?? reach * 1.2 });
      else if ('treesTo' in F.land) F.land.treesTo = reach;
      else Object.assign(F.land, { forestFrom: reach * 0.6, forestTo: reach * 1.2 });
      stats.treesTo = reach;
    }
  } else {
    li.trees = nearList.map(({ x, z, r, h, dense }) => ({ x, z, r, h, dense }));
    W.forest = Object.assign(W.forest || {}, {
      trees: nearList.filter((t) => t.kind !== 'sapling'),
      props: W.forest?.props || [],
      logs: W.forest?.logs || (() => []),
      settle: W.forest?.settle || (() => {}),
      canopyOcclusion: W.forest?.canopyOcclusion || (() => 0.3),
    });
  }
  const LX = lodOf(ctx);
  let DL = null;
  if (LX.loaded && DENSE.enabled() && F?.shots?.length) {
    try {
      DL = DENSE.treeLive(LX, r, await DENSE.prepare(LX, { lib, trees, N0, sunEl, libN: LIBRARY.length }), {
        lib,
        ID,
        IW,
        trees,
        N0,
        TX,
        TY,
        TZ,
        TR,
      });
    } catch (e) {
      console.error('[rlod] ' + (e.stack || e));
      (globalThis.__filmErrors ||= []).push(String(e.stack || e));
    }
  }
  let CL = null;
  if (LX.loaded) {
    let built = { list: [], ms: 0 };
    try {
      if (CW && O.treesTwigs !== 0)
        built = await CLX.prepare(LX, { lib, trees, N0, sunEl, TX, TY, TZ, TC, TH, libN: LIBRARY.length });
      if (built.list.length) {
        const S2 = CLX.merge(S, built, lib, SW),
          n2 = S2.length / SW,
          Q2 = new Uint32Array(n2 * 6);
        for (let i = 0, o = 0; i < n2; i++, o += 6) {
          const v = i * 4;
          Q2[o] = v;
          Q2[o + 1] = v + 1;
          Q2[o + 2] = v + 2;
          Q2[o + 3] = v + 1;
          Q2[o + 4] = v + 3;
          Q2[o + 5] = v + 2;
        }
        sbuf = storageBuffer(dev, S2, 'treesS');
        qbuf = indexBuffer(dev, Q2, 'treesQ');
      }
    } catch (e) {
      console.error('[rlod] ' + (e.stack || e));
      (globalThis.__filmErrors ||= []).push(String(e.stack || e));
      built = { list: [], ms: 0 };
    }
    CL = CLX.crownLod(LX, W, { lib, trees, P, built, TX, TY, TZ, TC, TH, TA, N0 });
  }
  const pushD = (i, l) => {
    const k = main.n;
    push(main, i, 1, 1, l);
    return k;
  };
  const gvTw = buildBoth();
  if (vale) {
    GV.arm(gvX ? { base: gvTw.length / 4, n0: N0, layer: lib.length } : null);
    GV.reset();
    const mV = shader(dev, HEAD + valleyShader(SH.IMPOSTOR), 'treesImp');
    GV.arm(null);
    pipes.vale = mk('treesVale', mV, 'vs', 'fs', { t: blendT, d: roD });
    pipes.valeD = mk('treesValeD', mV, 'vsD', 'fsD', { t: [OPAQUE_TARGETS[1]] });
    if (gvX && GV.wasSpliced() && ns >= 256) {
      pipes.gvF = mk('treesGrove', mV, 'vsG', 'fsG', { t: blendT, d: roD });
      pipes.gvFD = mk('treesGroveD', mV, 'vsGD', 'fsGD', { t: [OPAQUE_TARGETS[1]] });
    }
  }
  const ubo = uniformBuffer(dev, 768, 'treesU'),
    U = new Float32Array(192),
    twbuf = crownBuf(
      storageBuffer(
        dev,
        real
          ? crownRoom(
              gvX ? GV.append(gvTw, gvX) : gvTw,
              ctx,
              trees.filter((t, i) => inVale(i)),
              lib,
            )
          : gvX
            ? GV.append(gvTw, gvX)
            : gvTw,
        'treesTwigs',
      ),
    );
  const MAXD = Math.max(4096, N * 2 + 8192);
  const mkList = (cap) => {
    const buf = dev.createBuffer({ size: cap * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const ab = new ArrayBuffer(cap * 16);
    const bg = dev.createBindGroup({
      layout: bgl,
      entries: [
        { buffer: ubo },
        { buffer: ibufI },
        { buffer: buf },
        { buffer: sbuf },
        atlasV,
        bark.albedoView,
        bark.normalView,
        { buffer: abuf },
        impA.createView({ dimension: '2d-array' }),
        impB.createView({ dimension: '2d-array' }),
        { buffer: twbuf },
      ].map((resource, binding) => ({ binding, resource })),
    });
    return {
      buf,
      bg,
      f: new Float32Array(ab),
      u: new Uint32Array(ab),
      n: 0,
      cap,
      cmds: [],
      data: new Float32Array(16),
      draws: [{ s0: 0, n: 1, f0: 0, i0: 0, nf: 0, ni: 0 }],
    };
  };
  const main = mkList(MAXD),
    shadow = [0, 1, 2, 3].map(() => mkList(Math.min(MAXD, 16384)));
  const push = (l, i, fade, keep, x) => {
    if (l.n >= l.cap) return;
    const o = l.n++ * 4;
    l.u[o] = i;
    l.f[o + 1] = fade;
    l.f[o + 2] = keep;
    l.f[o + 3] = x;
  };
  const flush = (l) => {
    if (l.n) dev.queue.writeBuffer(l.buf, 0, l.f, 0, l.n * 4);
  };
  const NB = 256,
    bcount = new Uint32Array(NB + 1),
    impIds = new Uint32Array(N),
    VC = new Float32Array(N),
    VA = new Float32Array(N),
    FB = new Float32Array(64);
  const VI = new Uint32Array(N),
    VD = new Float32Array(N),
    VM = new Float32Array(N),
    VW_ = new Float32Array(N),
    VB = new Uint8Array(N),
    VO = new Uint32Array(N),
    ostart = new Uint32Array(NB),
    VS = new Uint8Array(N);
  const HA = 40,
    HS = 48,
    HL = Math.log(4000 / 3) / (HS - 1),
    HD = Float32Array.from({ length: HS }, (_, s) => 3 * Math.exp(s * HL)),
    HZ = { key: '', a0: 0, da: 1, e: new Float32Array(HA * HS), m: new Float32Array(HA * HS) };
  const GW = 48,
    GH = 27,
    occ = new Float32Array(GW * GH),
    PL = new Float32Array(20),
    TRN = new Float32Array(256);
  for (let i = 0; i < 256; i++) TRN[i] = Math.exp(-i / 40);
  let on = true;
  const shadowKey = ['', '', '', ''];
  const RK = new Float32Array(N);
  for (let i = 0; i < N; i++) RK[i] = hash2(i, 77, 5);
  function planes(m, mg = 1) {
    for (let k = 0; k < 5; k++) {
      const a = k >> 1,
        s = k === 4 ? 0 : k & 1 ? -1 : 1,
        o = k * 4;
      for (let j = 0; j < 4; j++) PL[o + j] = m[j * 4 + 3] * (k === 4 ? 1 : mg) + s * m[j * 4 + a];
      const l = Math.hypot(PL[o], PL[o + 1], PL[o + 2]);
      for (let j = 0; j < 4; j++) PL[o + j] /= l;
    }
  }
  const inside = (x, y, z, R) => {
    for (let k = 0; k < 20; k += 4) if (PL[k] * x + PL[k + 1] * y + PL[k + 2] * z + PL[k + 3] < -R) return false;
    return true;
  };
  const seen = (i) => inside(TX[i], TY[i], TZ[i], TR[i] + 0.5);
  const dirOf = (c) => {
    const x = c.target[0] - c.position[0],
      y = c.target[1] - c.position[1],
      z = c.target[2] - c.position[2],
      l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const ppmOf = (fov) => (540 / Math.tan(fov / 2)) * P.lod;
  const qOf = () => clamp(+P.quality || 1, 0.2, 3);
  const aspOf = () => (r.outW || r.width) / (r.outH || r.height);
  const sigOf = () =>
    [fk, P.cwKeep, P.quality, P.budget, P.fill, P.cull, P.lod, P.imp, P.near, P.impDepth, aspOf().toFixed(2)].join();
  const viewM = (c, asp) =>
    mul(perspectiveRevInf(c.fovY, asp, r.settings?.near || 0.05), lookAt(c.position, c.target, c.up || [0, 1, 0]));
  function lensOf(cam, time) {
    let l = null;
    try {
      l = r.stages?.post?.lens?.({ cam, time, dt: 1 / 60, renderer: r, aspect: r.width / r.height, fwd: dirOf(cam) });
    } catch {}
    if (!l || !(l.focus > 0)) return null;
    const k = 1080 / (r.outH || r.height);
    return { focus: l.focus, cocInf: (l.cocInf || 0) * k, maxCoc: (l.maxCoc || 20) * k };
  }
  const blurOf = (l, d) => (l ? 1 + Math.min(l.maxCoc, Math.abs((l.cocInf * (d - l.focus)) / d)) * 0.1 : 1);
  function survey(c, M, asp, ppm, lens) {
    const cam = c.position;
    planes(M, 1.05);
    let nc = 0;
    for (const ce of cells) {
      if (!inside(ce.c[0], ce.c[1], ce.c[2], ce.r + 1)) continue;
      const ids = ce.ids;
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k],
          x = TX[i],
          y = TY[i],
          z = TZ[i];
        if (!inside(x, y, z, TR[i] + 1)) continue;
        const ex = x - cam[0],
          ey = y - cam[1],
          ez = z - cam[2],
          d = Math.max(0.5, Math.sqrt(ex * ex + ey * ey + ez * ez));
        VI[nc] = i;
        VD[nc] = d;
        VM[nc] = (d / ppm) * blurOf(lens, d);
        VW_[nc] = 1;
        VC[nc] = 0;
        VA[nc] = 0;
        VS[nc] = 1;
        VB[nc] = Math.min(NB - 1, Math.max(0, (Math.log2(d) * 20) | 0));
        nc++;
      }
    }
    bcount.fill(0);
    for (let q = 0; q < nc; q++) bcount[VB[q]]++;
    let acc0 = 0;
    for (let b = 0; b < NB; b++) {
      ostart[b] = acc0;
      acc0 += bcount[b];
    }
    for (let q = 0; q < nc; q++) VO[ostart[VB[q]]++] = q;
    occ.fill(0);
    const fwd = [c.target[0] - cam[0], c.target[2] - cam[2]],
      fl = Math.hypot(fwd[0], fwd[1]) || 1;
    fwd[0] /= fl;
    fwd[1] /= fl;
    const halfA = Math.min(1.5, Math.atan(Math.tan(c.fovY / 2) * asp) + 0.08);
    const hkey = cam.join() + ',' + fwd.join() + ',' + halfA;
    if (hkey !== HZ.key) {
      HZ.key = hkey;
      HZ.a0 = Math.atan2(fwd[1], fwd[0]) - halfA;
      HZ.da = (2 * halfA) / (HA - 1);
      for (let a = 0; a < HA; a++) {
        const an = HZ.a0 + a * HZ.da,
          dx = Math.cos(an),
          dz = Math.sin(an);
        let m = -1e9;
        for (let s = 0; s < HS; s++) {
          const d = HD[s];
          const e = (L.height(cam[0] + dx * d, cam[2] + dz * d) - cam[1]) / d;
          if (e > m) m = e;
          HZ.e[a * HS + s] = m;
        }
      }
      for (let a = 0; a < HA; a++)
        for (let s = 0; s < HS; s++) {
          const k = a * HS + s;
          HZ.m[k] = Math.min(HZ.e[k], HZ.e[Math.max(0, a - 1) * HS + s], HZ.e[Math.min(HA - 1, a + 1) * HS + s]);
        }
    }
    const fpx = 1 / Math.tan(c.fovY / 2);
    const c0 = Math.cos(HZ.a0),
      s0 = Math.sin(HZ.a0),
      invDa = 1 / HZ.da,
      invHL = 1 / HL;
    const m0_ = M[0],
      m1_ = M[1],
      m3_ = M[3],
      m4_ = M[4],
      m5_ = M[5],
      m7_ = M[7],
      m8_ = M[8],
      m9_ = M[9],
      m11_ = M[11],
      m12_ = M[12],
      m13_ = M[13],
      m15_ = M[15];
    const kx = (fpx / asp) * 0.5 * GW,
      ky = fpx * 0.5 * GH;
    for (let o = 0; o < nc; o++) {
      const q = VO[o],
        i = VI[q],
        h = TH[i];
      const cx = TX[i],
        cz = TZ[i];
      let cy = TY[i] + h * 0.18,
        hy = h * 0.32;
      const dx = cx - cam[0],
        dz = cz - cam[2],
        dh = Math.sqrt(dx * dx + dz * dz);
      if (dh > 8) {
        const ux = (dx * c0 + dz * s0) / dh,
          uy = (dz * c0 - dx * s0) / dh;
        const an = ux > 0.85 ? uy * (1 + (uy * uy) / 6) : Math.atan2(uy, ux);
        const a = Math.round(an * invDa);
        if (a >= 0 && a < HA) {
          const s = Math.min(HS - 1, Math.floor((Math.log2(dh) - 1.585) * 0.6931 * invHL) - 1);
          if (s >= 0) {
            const e = HZ.m[a * HS + s],
              hid = cam[1] + e * dh;
            if (hid > TY[i] + h * 0.5 + 1) {
              VW_[q] = -1;
              VC[q] = 0.95;
              continue;
            }
            VC[q] = clamp((hid - 1.0 - dh * 0.004 - TB[i]) / TT[i], 0, 0.95);
            const bot = Math.max(cy - hy, hid);
            hy = Math.max(0.5, (cy + hy - bot) / 2);
            cy = bot + hy;
          }
        }
      }
      const w = m3_ * cx + m7_ * cy + m11_ * cz + m15_;
      if (w < 2) continue;
      const iw = 1 / w;
      const gx = ((m0_ * cx + m4_ * cy + m8_ * cz + m12_) * iw + 1) * 0.5 * GW,
        gy = ((m1_ * cx + m5_ * cy + m9_ * cz + m13_) * iw + 1) * 0.5 * GH;
      const rx = TC[i] * kx * iw,
        ry = hy * ky * iw;
      const qw = TW[i] * kx * iw,
        qh = TT[i] * 0.5 * ky * iw,
        qc = gy + (TB[i] + TT[i] * 0.5 - cy) * ky * iw;
      const ox = Math.min(GW, gx + qw) - Math.max(0, gx - qw),
        oy = Math.min(GH, qc + qh) - Math.max(0, qc - qh + 2 * qh * VC[q]);
      VA[q] = ox > 0 && oy > 0 ? ((ox * oy) / (GW * GH)) * TQ[i] : 0;
      const x0 = Math.max(0, Math.floor(gx - rx)),
        x1 = Math.min(GW - 1, Math.floor(gx + rx));
      const y0 = Math.max(0, Math.floor(gy - ry)),
        y1 = Math.min(GH - 1, Math.floor(gy + ry));
      if (x1 < x0 || y1 < y0) {
        VW_[q] = 0.3;
        VS[q] = 0;
        continue;
      }
      const nx = x1 - x0 + 1,
        ny = y1 - y0 + 1;
      const add = TO[i] * Math.min(1, (4 * rx * ry) / (nx * ny));
      let s = 0,
        n = 0;
      const st = Math.max(1, (nx / 4) | 0),
        sy = Math.max(1, (ny / 4) | 0);
      for (let y = y0; y <= y1; y += sy)
        for (let x = x0; x <= x1; x += st) {
          s += TRN[Math.min(255, (occ[y * GW + x] * 40) | 0)];
          n++;
        }
      VW_[q] = s / n;
      for (let y = y0; y <= y1; y++) {
        const r0 = y * GW;
        for (let x = x0; x <= x1; x++) occ[r0 + x] += add;
      }
    }
    return nc;
  }
  function rules(ppm) {
    const Qk = qOf(),
      tele = clamp(Math.sqrt(2500 / ppm), 0.5, 1);
    const l0 = 0.012 * P.near * tele * Math.sqrt(Qk),
      l1 = 0.045 * tele * Math.sqrt(Qk);
    return {
      Qk,
      ppm,
      impPx: P.imp / Math.sqrt(Qk),
      boleM: 0.12 * tele * Qk,
      cut: P.cull * 1.4,
      keepOf: (mpp, k, w, a) =>
        clamp(
          Math.pow((0.028 * k * tele) / mpp, 1.25) *
            (0.25 + 0.75 * w) *
            (a !== undefined && lib[a].crown ? P.cwKeep : 1),
          0.08,
          1,
        ),
      lodOf: (mpp) => (mpp < l0 ? 0 : mpp < l1 ? 1 : 2),
      pxOf: (i, mpp, w) => ((8 + TH[i] * 0.5) / mpp) * TP[i] * (0.35 + 0.65 * sstep(0.05, 0.6, w)),
    };
  }
  const costOf = (a, l, kp) => {
    const A = lib[a];
    return A.core[l][1] + (A.fine[1] + (l === 2 ? A.mid[1] : 0)) * kp;
  };
  function solve(R, views) {
    const budget = P.budget * R.Qk * (CW ? 1.5 : 1);
    const cand = views.map((v) => v.filter((e) => e.px > R.impPx));
    const demand = (k, th) => {
      let mx = 0;
      for (const v of cand) {
        let t = 0;
        for (const e of v) if (e.px > th) t += costOf(e.a, R.lodOf(e.m), R.keepOf(e.m, k, e.w, e.a));
        if (t > mx) mx = t;
      }
      return mx;
    };
    if (demand(1, R.impPx) <= budget) return [1, R.impPx];
    let lo = 0,
      hi = 1;
    const at = (u) => [Math.max(0.5, 1 - u * 2.0), R.impPx * Math.exp(Math.max(0, u - 0.1) * 4.5)];
    for (let it = 0; it < 10; it++) {
      const u = (lo + hi) / 2,
        [k, t] = at(u);
      if (demand(k, t) > budget) lo = u;
      else hi = u;
    }
    return at(hi);
  }
  function viewCode(i, eye) {
    const o = i * IW,
      x = eye[0] - TX[i],
      y = eye[1] - TY[i],
      z = eye[2] - TZ[i],
      d = Math.hypot(x, y, z) || 1;
    const lx = ID[o + 4] * x + ID[o + 5] * z,
      lz = -ID[o + 5] * x + ID[o + 4] * z;
    const az = ((Math.round((Math.atan2(lz, lx) / 6.2831853) * NA) % NA) + NA) % NA;
    const j = clamp(Math.round(Math.asin(clamp(y / d, -1, 1)) / 0.6), 0, NE - 1);
    return 16 + j * 16 + az + (Math.abs(y / d) < 0.3 ? 0 : 64);
  }
  const plans = new Map();
  let planN = 0;
  let shotList = null,
    shotSig = '';
  function shotsNow() {
    if (!F?.shots || !F.cameraAt) return [];
    const a = F.cut?.t0 ?? 0,
      b = F.cut?.t1 ?? 20;
    const probe = [0.1, 0.5, 0.9]
      .map((u) => {
        const c = F.cameraAt(a + (b - a) * u);
        return (
          c.shotId +
          ':' +
          c.position.map((v) => v.toFixed(2)) +
          ':' +
          c.target.map((v) => v.toFixed(2)) +
          ':' +
          c.fovY.toFixed(2)
        );
      })
      .join('|');
    if (shotList && probe === shotSig) return shotList;
    shotSig = probe;
    plans.clear();
    shotList = F.shots
      .map((s) => {
        const t0 = Math.max(s.t0, a),
          t1 = Math.min(s.t1, b);
        if (!(t1 > t0)) return null;
        const n = clamp(Math.ceil((t1 - t0) * 10), 8, 80),
          all = [];
        for (let k = 0; k <= n; k++) {
          const t = t0 + (t1 - t0) * (0.002 + (0.996 * k) / n),
            c = s.at(t);
          all.push({
            t,
            cam: {
              position: [...c.position],
              target: [...c.target],
              fovY: (c.fovY * Math.PI) / 180,
              up: c.up,
              shotId: s.id,
              filmFocus: c.focusDist,
              filmStop: c.fStop,
            },
            focus: c.focusDist || dist3(c.position, c.target),
          });
          all[k].dir = dirOf(all[k].cam);
        }
        return { id: s.id, t0, t1, all, mid: all[n >> 1] };
      })
      .filter(Boolean);
    return shotList;
  }
  function pickViews(all) {
    let span = 0;
    for (let k = 1; k < all.length; k++)
      span +=
        Math.acos(clamp(dot3(all[k].dir, all[k - 1].dir), -1, 1)) / all[k].cam.fovY +
        dist3(all[k].cam.position, all[k - 1].cam.position) / 4;
    const step = Math.max(0.08, span / 9),
      out = [all[0]];
    let acc = 0;
    for (let k = 1; k < all.length; k++) {
      acc +=
        Math.acos(clamp(dot3(all[k].dir, all[k - 1].dir), -1, 1)) / all[k].cam.fovY +
        dist3(all[k].cam.position, all[k - 1].cam.position) / 4;
      const last = out[out.length - 1];
      if (
        acc >= step ||
        Math.abs(all[k].cam.fovY / last.cam.fovY - 1) > 0.06 ||
        (k === all.length - 1 && acc > step * 0.3)
      ) {
        out.push(all[k]);
        acc = 0;
      }
    }
    return out;
  }
  const turned = (c, yaw, pitch = 0) => {
    const d = dirOf(c),
      a = Math.atan2(d[2], d[0]) + yaw,
      e = clamp(Math.asin(clamp(d[1], -1, 1)) + pitch, -1.4, 1.4),
      l = dist3(c.position, c.target) || 10;
    return {
      ...c,
      up: undefined,
      target: [
        c.position[0] + Math.cos(a) * Math.cos(e) * l,
        c.position[1] + Math.sin(e) * l,
        c.position[2] + Math.sin(a) * Math.cos(e) * l,
      ],
    };
  };
  function buildPlan(shot) {
    cells = cellsFor(shot.id);
    const t0 = performance.now(),
      asp = aspOf();
    const views = pickViews(shot.all),
      ref = shot.mid;
    const fov = views.reduce((s, v) => s + v.cam.fovY, 0) / views.length;
    const R = rules(ppmOf(fov));
    const lens = lensOf(ref.cam, ref.t);
    const idx = new Int32Array(N).fill(-1),
      E = [];
    const take = (c, main_) => {
      const nc = survey(c, viewM(c, asp), asp, ppmOf(c.fovY), lens),
        mem = [];
      for (let q = 0; q < nc; q++) {
        const i = VI[q];
        let e = E[idx[i]];
        if (!e) {
          idx[i] = E.length;
          E.push(
            (e = {
              i,
              a: TA[i],
              m: 1e9,
              d: 1e9,
              wmax: -1,
              wsum: 0,
              wn: 0,
              edge: -1,
              cut: 1,
              area: 0,
              main: main_,
              eye: c.position,
            }),
          );
        } else if (!main_ && e.main && e.wn) continue;
        e.m = Math.min(e.m, VM[q]);
        e.d = Math.min(e.d, VD[q]);
        e.cut = Math.min(e.cut, VC[q]);
        e.area = Math.max(e.area, VA[q]);
        if (VS[q]) {
          e.wmax = Math.max(e.wmax, VW_[q]);
          e.wsum += Math.max(0, VW_[q]);
          e.wn++;
        } else e.edge = Math.max(e.edge, VW_[q]);
        mem.push([e, VA[q]]);
      }
      return mem;
    };
    const mems = views.map((v) => take(v.cam, true));
    const hx = Math.atan(Math.tan(fov / 2) * asp),
      yaw0 = Math.atan2(ref.dir[2], ref.dir[0]);
    let lo = views[0],
      hi = views[0],
      ylo = 1e9,
      yhi = -1e9,
      plo = 1e9,
      phi = -1e9;
    for (const v of shot.all) {
      let y = Math.atan2(v.dir[2], v.dir[0]) - yaw0;
      y = Math.atan2(Math.sin(y), Math.cos(y));
      if (y < ylo) {
        ylo = y;
        lo = v;
      }
      if (y > yhi) {
        yhi = y;
        hi = v;
      }
      plo = Math.min(plo, v.dir[1]);
      phi = Math.max(phi, v.dir[1]);
    }
    take(turned(lo.cam, -hx * 0.5), false);
    take(turned(hi.cam, hx * 0.5), false);
    take(turned(ref.cam, 0, phi - ref.dir[1] + fov * 0.4), false);
    take(turned(ref.cam, 0, plo - ref.dir[1] - fov * 0.4), false);
    for (const e of E) {
      e.w = e.wn ? (e.wmax < 0 ? -1 : 0.5 * (e.wmax + e.wsum / e.wn)) : e.edge;
      e.px = e.w >= R.cut ? R.pxOf(e.i, e.m, e.w) : 0;
    }
    const [kS, th] = solve(
      R,
      mems.map((m) => m.map((x) => x[0])),
    );
    const keyOf = (e) => Math.min(1, e.w * (1 + 0.003 / (e.area + 0.003)) * 0.75);
    let kc = 0;
    const fillB = P.fill * R.Qk;
    for (const m of mems) {
      FB.fill(0);
      let fillT = 0;
      for (const [e, ar] of m)
        if (e.w >= R.cut && e.px <= th) {
          FB[Math.min(63, (keyOf(e) * 64) | 0)] += ar;
          fillT += ar;
        }
      if (fillT > fillB) {
        let acc = 0,
          b = 63;
        for (; b > 0; b--) {
          if (acc + FB[b] > fillB) break;
          acc += FB[b];
        }
        kc = Math.max(
          kc,
          clamp((b + 1 - (fillB - acc) / Math.max(1e-6, FB[b])) / 64, 0, clamp(0.32 / Math.sqrt(R.Qk), 0.2, 0.6)),
        );
      }
    }
    const plan = {
      uid: ++planN,
      shot,
      cells,
      R,
      kS,
      th,
      kc,
      lens,
      eye: ref.cam.position,
      ref,
      done: new Uint8Array(N),
      geo: [],
      imp: [],
      sectors: new Set(),
      keyOf,
    };
    for (const e of E) decide(plan, e);
    if (CW) {
      const L_ = plan.geo
        .filter((e) => e.main && TH[e.i] > 4)
        .map((e) => ({ e, x: TX[e.i], y: TB[e.i], z: TZ[e.i], h: TH[e.i], cr: TC[e.i] }));
      const S_ = skyline(L_, ref.cam.position);
      L_.forEach((q, k) => {
        if (!lib[q.e.a].crown) return;
        const [ln, l, r] = S_[k];
        q.e.cw = 2 * (1 + Math.round(clamp(ln / 1.2, 0, 1) * 31) + 32 * Math.round(l * 7) + 256 * Math.round(r * 7));
      });
    }
    if (CW)
      for (const e of plan.geo) {
        if (!lib[e.a].crown) continue;
        const bp = (1.3 * trees[e.i].s) / Math.max(e.m, 1e-4);
        e.cw = (e.cw || 0) + 8192 * (bp > 120 ? 4 : bp > 50 ? 3 : bp > 26 ? 2 : 1);
      }
    plan.geo.sort((a, b) => a.d - b.d || a.i - b.i);
    let tri0 = 0,
      tri1 = 0;
    for (const e of plan.geo) {
      if (!e.main) {
        if (e.lod === 0) e.lod = 1;
        continue;
      }
      if (e.lod === 0) {
        tri0 += lib[e.a].lods[0].ni / 3;
        if (tri0 > 120000 * R.Qk) e.lod = 1;
      }
      if (e.lod === 1) {
        tri1 += lib[e.a].lods[1].ni / 3;
        if (tri1 > 90000 * R.Qk) e.lod = 2;
      }
      if (e.lod === 2) e.bole = e.m < R.boleM && e.d < 160 && lib[e.a].lods[2].ni > 0;
    }
    const nd = Math.round(P.impDepth * R.Qk);
    const near = plan.imp.filter((e) => e.main).sort((a, b) => a.o - b.o || a.i - b.i);
    plan.depTo = nd > 0 && near.length ? near[Math.min(nd, near.length) - 1].o : -1;
    layout(plan);
    let drawn = 0,
      fill = 0,
      ng = 0,
      ni = 0;
    for (const m of mems) {
      let t = 0,
        f = 0,
        g = 0,
        k = 0;
      for (const [e, ar] of m) {
        if (e.kind === 2) {
          t += costOf(e.a, e.lod, e.keep);
          g++;
        } else if (e.kind === 1) {
          f += ar;
          k++;
        }
      }
      drawn = Math.max(drawn, t);
      fill = Math.max(fill, f);
      ng = Math.max(ng, g);
      ni = Math.max(ni, k);
    }
    plan.stats = {
      plan: shot.id,
      geo: ng,
      imp: ni,
      drawn: Math.round(drawn),
      kS: +kS.toFixed(2),
      th: Math.round(th),
      fill: +fill.toFixed(2),
      cut: +kc.toFixed(2),
      views: views.length,
      coc: lens ? +lens.cocInf.toFixed(1) : -1,
      planMs: Math.round(performance.now() - t0),
    };
    return plan;
  }
  function decide(plan, e) {
    const { R, kS, th, kc, eye } = plan,
      i = e.i,
      A = lib[e.a];
    plan.done[i] = 1;
    e.kind = 0;
    if (e.w < R.cut) return;
    e.o = dist3([TX[i], TY[i], TZ[i]], eye);
    e.view = viewCode(i, e.eye);
    e.fade = 1;
    const near = e.m < R.boleM && e.d < 160 && A.lods[2].ni > 0;
    if (e.px > th) {
      e.kind = 2;
      e.lod = R.lodOf(e.m);
      e.keep = R.keepOf(e.m, kS, e.w, e.a);
      e.bole = e.lod === 2 && near;
      plan.geo.push(e);
      return;
    }
    if (kc > 0 && plan.keyOf(e) <= kc + 0.03) return;
    e.kind = 1;
    e.bole = near;
    if (near) e.cut = Math.max(e.cut, arch[e.a * 16 + 12]);
    plan.imp.push(e);
  }
  const NSEC = 12,
    secOf = (plan, i) =>
      ((Math.floor((Math.atan2(TZ[i] - plan.eye[2], TX[i] - plan.eye[0]) / 6.2831853 + 1) * NSEC) % NSEC) + NSEC) %
      NSEC;
  function extend(plan, s) {
    plan.sectors.add(s);
    cells = plan.cells;
    const a = ((s + 0.5) / NSEC) * 6.2831853,
      fov = 0.75,
      asp = 1.2,
      p = plan.eye;
    const c = { position: p, target: [p[0] + Math.cos(a) * 10, p[1] + 0.5, p[2] + Math.sin(a) * 10], fovY: fov };
    const nc = survey(c, viewM(c, asp), asp, plan.R.ppm, plan.lens);
    const add = (i, w, cut, area, m, d) => {
      const e = { i, a: TA[i], w, cut, area, m, d, main: false, eye: p };
      e.px = w >= plan.R.cut ? plan.R.pxOf(i, m, w) : 0;
      decide(plan, e);
      if (e.kind === 2 && e.lod < 2) {
        e.lod = 2;
        e.bole = m < plan.R.boleM && d < 160 && lib[e.a].lods[2].ni > 0;
      }
    };
    for (let q = 0; q < nc; q++) {
      const i = VI[q];
      if (!plan.done[i] && secOf(plan, i) === s) add(i, VW_[q], VC[q], VA[q] * 0.3, VM[q], VD[q]);
    }
    for (let i = 0, n = plan.cells === cells0 ? N0 : trees.length; i < n; i++)
      if (
        !plan.done[i] &&
        (plan.cells === cells0 || (swapC && plan.cells === cells2 ? inClose(i) : inWide(i))) &&
        secOf(plan, i) === s
      ) {
        const d = Math.max(0.5, dist3([TX[i], TY[i], TZ[i]], p));
        add(i, 0.5, 0, 0.01, (d / plan.R.ppm) * blurOf(plan.lens, d), d);
      }
  }
  function groups(geo, dist) {
    const bk = new Map();
    for (let k = geo.length - 1; k >= 0; k--) {
      const e = geo[k],
        key = Math.max(0, Math.floor(Math.log2(Math.max(1, dist(e))) * 3)) * 4096 + e.a * 4 + e.lod;
      let b = bk.get(key);
      if (!b) bk.set(key, (b = []));
      b.push(e);
    }
    return [...bk.keys()]
      .sort((a, b) => b - a)
      .map((key) => {
        const b = bk.get(key);
        let km = 0;
        for (const e of b) km = Math.max(km, e.keep);
        return { A: lib[(key & 4095) >> 2], lod: key & 3, b, km };
      });
  }
  function layout(plan) {
    const geo = plan.geo.slice().sort((a, b) => a.o - b.o || a.i - b.i);
    let imp = plan.imp.slice().sort((a, b) => b.o - a.o || a.i - b.i);
    if (plan.cells !== cells0) {
      const band = (e) => Math.floor(Math.log2(Math.max(e.o, 60)) * 2.5);
      imp = imp.sort((a, b) => band(b) - band(a) || (b.i >= N0) - (a.i >= N0) || b.o - a.o || a.i - b.i);
    }
    const sb = new Map(),
      addS = (k, i) => {
        let b = sb.get(k);
        if (!b) sb.set(k, (b = []));
        b.push(i);
      };
    for (const e of geo) if (e.lod < 2 || e.bole) addS(e.a * 4 + e.lod, e.i);
    for (const e of imp) if (e.bole) addS(e.a * 4 + 2, e.i);
    plan.solid = [...sb].map(([k, b]) => ({ m: lib[k >> 2].lods[k & 3], b })).filter((s) => s.m.ni);
    const pack = (l) => ({
      n: l.length,
      i: Uint32Array.from(l, (e) => e.i),
      v: Float32Array.from(l, (e) => e.view),
      c: Float32Array.from(l, (e) => e.c ?? e.cut),
    });
    plan.I = pack(imp);
    plan.str = groups(geo, (e) => e.o);
    const dep = geo.map((e) => ({
      i: e.i,
      view: e.view,
      c: Math.max(e.cut, e.lod < 2 || e.bole ? arch[e.a * 16 + 12] : 0),
    }));
    for (const e of imp) if (e.o <= plan.depTo) dep.push(e);
    plan.D = pack(dep);
  }
  function planFor(f) {
    const S = shotsNow();
    if (!S.length || O.treesLineup) return null;
    const c = f.cam;
    let shot = null;
    if (c.shotId !== undefined) shot = S.find((s) => s.id === c.shotId) || null;
    else {
      const d = dirOf(c);
      const fit = (s, g) => {
        let best = 1e9;
        for (let k = 0; k < s.all.length; k += 4) {
          const v = s.all[k],
            fr = Math.abs(Math.log(c.fovY / v.cam.fovY)),
            mv = dist3(c.position, v.cam.position),
            R = clamp(v.focus, 12, 40) * g;
          if (mv < R && fr < 0.4 * g && dot3(d, v.dir) > 0.3) best = Math.min(best, mv / R + fr * 2);
        }
        return best;
      };
      const cur = S.find((s) => f.time >= s.t0 && f.time < s.t1);
      if (cur && fit(cur, 1.25) < 1e9) shot = cur;
      else {
        let b = 1e9;
        for (const s of S) {
          if (swapC && cur && swapC.includes(s.id) !== swapC.includes(cur.id)) continue;
          const v = fit(s, 1);
          if (v < b) {
            b = v;
            shot = s;
          }
        }
      }
    }
    if (!shot) return null;
    const sig = sigOf();
    let p = plans.get(shot);
    if (!p || p.sig !== sig) {
      for (const s of S) {
        const q = plans.get(s);
        if (!q || q.sig !== sig) {
          const n = buildPlan(s);
          n.sig = sig;
          plans.set(s, n);
        }
      }
      p = plans.get(shot);
    }
    return p;
  }
  const tmpB = [];
  function emitPlan(plan, f) {
    planes(f.viewProjNJ, 1.02);
    cells = plan.cells;
    gvFree =
      !!pipes.gvF && P.gvOn >= 0.5 && P.gvFree > 0 && f.cam.shotId === undefined && dist3(f.cam.position, plan.eye) > 6;
    let grew = false;
    if (plan.sectors.size < NSEC)
      for (const ce of cells) {
        if (!inside(ce.c[0], ce.c[1], ce.c[2], ce.r + 1)) continue;
        for (const i of ce.ids)
          if (!plan.done[i] && seen(i)) {
            const keep = PL.slice();
            extend(plan, secOf(plan, i));
            PL.set(keep);
            grew = true;
          }
      }
    if (grew) layout(plan);
    let tris = 0;
    const dl = DL && DL.begin(f);
    for (const s of plan.solid) {
      const keep = s.b.filter((i) => seen(i) && !(dl && DL.take(i, pushD)));
      const s0 = main.n;
      for (const i of keep) push(main, i, 1, 1, 0);
      const n = main.n - s0;
      if (n) {
        main.solid.push({ m: s.m, s0, n });
        tris += (s.m.ni / 3) * n;
      }
    }
    let gvP = null;
    if (pipes.gvF && P.gvOn >= 0.5 && P.gvFree > 0 && f.cam.shotId === undefined && plan.cells !== cells0) {
      const off = GCAP.offPath(plan.shot.all, f.cam.position);
      if (off > 1) {
        gvG ||= GCAP.prepare(gvX, (x, z) => L.height(x, z));
        gvP = GCAP.choosePlan(plan.imp, gvX, gvG, f.cam.position, dirOf(f.cam), f.cam.fovY, aspOf(), seen, off, gvFree);
      }
      if (gvP) {
        gvFree = true;
        stats.gvSel = gvP.st;
      }
    }
    const run = (L_) => {
      const s0 = main.n;
      for (let k = 0; k < L_.n; k++)
        if (seen(L_.i[k])) {
          const g = gvP && gvP.get(L_.i[k]);
          if (g) {
            if (g.fade > 0 && (L_ !== plan.D || g.dep)) push(main, L_.i[k], g.fade, L_.v[k], g.code || L_.c[k]);
            continue;
          }
          push(
            main,
            L_.i[k],
            1,
            L_.v[k],
            gvFree && L_.i[k] >= N0 ? gvCode(L_.i[k], f.cam.position, plan.R.ppm, false) || L_.c[k] : L_.c[k],
          );
        }
      return plan.cells === cells0 ? { s0, n: main.n - s0 } : { s0, n: main.n - s0, runs: runsOf(s0) };
    };
    main.imp = run(plan.I);
    if (CL) CL.begin(plan);
    for (const s of plan.str) {
      tmpB.length = 0;
      for (const e of s.b) if (seen(e.i)) tmpB.push(e);
      if (tmpB.length) emitStrands(main, s.A, s.lod, tmpB, s.km);
    }
    if (CL) CL.end();
    main.dep = run(plan.D);
    if (DL) tris += DL.end();
    Object.assign(stats, plan.stats, { ext: plan.sectors.size, tris, calls: main.cmds.length + main.solid.length });
  }
  let free = null,
    gvFree = false,
    gvG = null;
  const gvCode = (i, cam, ppm, all) => {
    const k = i - N0,
      n = gvX.count[k];
    if (!n) return 0;
    const dx = cam[0] - TX[i],
      dz = cam[2] - TZ[i],
      l = Math.hypot(dx, dz) || 1,
      back = (dx * gvX.dir[k * 2] + dz * gvX.dir[k * 2 + 1]) / l;
    if (!all && back < -0.8) return 0;
    const px = (20 / Math.max(1, Math.hypot(l, cam[1] - TY[i]))) * ppm,
      v = n + 256 * (px > 40 ? 1 : px > 22 ? 2 : 3);
    return back > 0 ? -v : v;
  };
  function freeCal() {
    const sig = sigOf();
    if (free && free.sig === sig) return free;
    const held = cells;
    cells = cells1;
    const S = shotsNow(),
      asp = aspOf();
    let o = [0, 0, 0];
    for (const s of S) for (let k = 0; k < 3; k++) o[k] += s.mid.cam.position[k] / S.length;
    o[1] = Math.max(o[1], L.height(o[0], o[2]) + 1.5);
    const ex = new Float32Array(N).fill(-1),
      ring = [];
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * 6.2831853,
        c = { position: o, target: [o[0] + Math.cos(a) * 10, o[1], o[2] + Math.sin(a) * 10], fovY: 0.6 };
      const nc = survey(c, viewM(c, 1.5), 1.5, 1000, null),
        v = [];
      for (let q = 0; q < nc; q++) {
        const i = VI[q];
        if (VS[q] || ex[i] < 0) ex[i] = Math.max(ex[i], VW_[q], 0);
        v.push([i, VD[q], Math.max(0, VW_[q])]);
      }
      ring.push(v);
    }
    for (let i = 0; i < N; i++) if (ex[i] < 0) ex[i] = 0.5;
    const G = 24,
      grid = new Map(),
      gk = (x, z) => Math.floor(x / G) * 8192 + Math.floor(z / G);
    for (let i = 0; i < trees.length; i++) {
      if (!inVale(i)) continue;
      const k = gk(TX[i], TZ[i]);
      let g = grid.get(k);
      if (!g) grid.set(k, (g = { a: 0, top: -1e9 }));
      g.a += TC[i] * TC[i] * 3.14 * (0.4 + TO[i]);
      g.top = Math.max(g.top, TB[i] + TH[i]);
    }
    const own = new Float32Array(N);
    for (let i = 0; i < trees.length; i++) {
      if (!inVale(i)) continue;
      let a = 0;
      const k = gk(TX[i], TZ[i]);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) a += grid.get(k + u * 8192 + v)?.a || 0;
      const dn = a / (9 * G * G),
        up = 1 - clamp((grid.get(k).top - TB[i] - TH[i]) / 8, 0, 1);
      own[i] = clamp(Math.exp(-dn * (1.6 - up)) * (0.4 + 1.2 * RK[i]), 0, 1);
    }
    const cal = [0.1, 0.2, 0.4, 0.8].map((fov) => {
      const R = rules(ppmOf(fov)),
        share = Math.min(1, (2 * Math.tan(fov / 2) * asp) / (2 * Math.tan(0.3) * 1.5));
      const vs = ring.map((v) =>
        v
          .filter(([i, , w]) => w >= R.cut && RK[i] < share)
          .map(([i, d, w]) => ({ a: TA[i], m: d / R.ppm, w, px: R.pxOf(i, d / R.ppm, w) })),
      );
      const [k, th] = solve(R, vs);
      return { lf: Math.log(fov), k, th };
    });
    cells = held;
    return (free = { sig, o, ex, own, cal });
  }
  const fpool = [];
  let freeClose = false;
  const freeCells = () => (freeClose ? cells2 : cells1);
  function emitFree(f) {
    const C = freeCal();
    cells = freeCells();
    const cam = f.cam.position,
      fov = f.cam.fovY,
      R = rules(ppmOf(fov));
    const lf = clamp(Math.log(fov), C.cal[0].lf, C.cal[3].lf);
    let j = 0;
    while (j < 2 && lf > C.cal[j + 1].lf) j++;
    const A_ = C.cal[j],
      B_ = C.cal[j + 1],
      u = (lf - A_.lf) / (B_.lf - A_.lf),
      kS = A_.k + (B_.k - A_.k) * u,
      th =
        Math.exp(Math.log(A_.th) + (Math.log(B_.th) - Math.log(A_.th)) * u) *
        (1 + 0.6 * sstep(15, 60, dist3(cam, C.o)));
    const away = sstep(15, 60, dist3(cam, C.o));
    planes(f.viewProjNJ, 1.02);
    gvFree = !!pipes.gvF && P.gvOn >= 0.5 && P.gvFree > 0;
    const gvAll = away > 0.2,
      gvC = gvFree && f.cam.shotId === undefined;
    const geo = [],
      imp = [];
    let drawn = 0;
    for (const ce of cells) {
      if (!inside(ce.c[0], ce.c[1], ce.c[2], ce.r + (gvFree ? 100 : 1))) continue;
      for (const i of ce.ids) {
        if (!seen(i) && !(gvFree && i >= N0 && gvX.reach[i - N0] > 0 && inside(TX[i], TY[i], TZ[i], gvX.reach[i - N0])))
          continue;
        const d = Math.max(0.5, Math.hypot(TX[i] - cam[0], TY[i] - cam[1], TZ[i] - cam[2])),
          m = d / R.ppm;
        const w = C.ex[i] + (C.own[i] - C.ex[i]) * away * sstep(20, 60, d),
          vis =
            gvFree && trees[i].gv
              ? gvC
                ? Math.max(sstep(0, 0.2, away), sstep(R.cut * 0.6, R.cut * 1.6, w))
                : Math.max(away, sstep(R.cut * 0.6, R.cut * 1.6, w))
              : sstep(R.cut * 0.6, R.cut * 1.6, w);
        if (vis <= 0.01) continue;
        const g = sstep(th * 0.8, th * 1.25, R.pxOf(i, m, w)),
          A = lib[TA[i]];
        const near = m < R.boleM && d < 160 && A.lods[2].ni > 0;
        if (g < 0.99)
          imp.push({ i, d, fade: (1 - g) * vis, bole: near && g <= 0.01, cut: near ? arch[TA[i] * 16 + 12] : 0 });
        if (g > 0.01) {
          const e = fpool[geo.length] || (fpool[geo.length] = {});
          e.i = i;
          e.d = d;
          e.a = TA[i];
          e.fade = g;
          e.lod = R.lodOf(m * 1.6);
          e.keep = R.keepOf(m, kS, w);
          e.bole = e.lod === 2 && near;
          drawn += costOf(e.a, e.lod, e.keep);
          geo.push(e);
        }
      }
    }
    if (gvC) {
      gvG ||= GCAP.prepare(gvX, (x, z) => L.height(x, z));
      const gl = imp.filter((e) => e.i >= N0 && gvX.count[e.i - N0]);
      for (const e of gl) e.gv = 1;
      stats.gvSel = GCAP.choose(gl, gvX, gvG, cam, dirOf(f.cam), fov, aspOf(), GCAP.CAP);
      let w_ = 0;
      for (const e of imp) if (!e.gv || e.fade > 0) imp[w_++] = e;
      imp.length = w_;
    }
    geo.sort((a, b) => a.d - b.d || a.i - b.i);
    imp.sort((a, b) => b.d - a.d || a.i - b.i);
    if (VW0) {
      const band = (e) => Math.floor(Math.log2(Math.max(e.d, 60)) * 2.5);
      imp.sort((a, b) => band(b) - band(a) || (b.i >= N0) - (a.i >= N0) || b.d - a.d || a.i - b.i);
    }
    const sb = new Map(),
      addS = (k, i) => {
        let b = sb.get(k);
        if (!b) sb.set(k, (b = []));
        b.push(i);
      };
    for (const e of geo) if (e.lod < 2 || e.bole) addS(e.a * 4 + e.lod, e.i);
    for (const e of imp) if (e.bole) addS(TA[e.i] * 4 + 2, e.i);
    let tris = 0;
    const dl = DL && DL.begin(f);
    for (const [k, b] of sb) {
      const m = lib[k >> 2].lods[k & 3];
      if (!m.ni) continue;
      const keep = dl ? b.filter((i) => !DL.take(i, pushD)) : b;
      const s0 = main.n;
      for (const i of keep) push(main, i, 1, 1, 0);
      main.solid.push({ m, s0, n: main.n - s0 });
      tris += (m.ni / 3) * b.length;
    }
    if (DL) tris += DL.end();
    const gvX_ = (i, c) => (gvFree && i >= N0 ? gvCode(i, cam, R.ppm, gvAll) || c : c);
    let s0 = main.n;
    for (const e of imp) push(main, e.i, e.fade, 1, e.gv ? e.code || e.cut : gvX_(e.i, e.cut));
    main.imp = { s0, n: main.n - s0, runs: VW0 ? runsOf(s0) : null };
    if (CL) {
      CL.begin(null);
      CL.free(geo, 540 / Math.tan(fov / 2), cam);
    }
    {
      const gs = groups(geo, (e) => e.d),
        one = (s) => emitStrands(main, s.A, s.lod, s.b, Math.ceil(s.km * 8) / 8);
      if (BG_) BG_.emit(f, geo, gs, one);
      else gs.forEach(one);
    }
    if (CL) CL.end();
    s0 = main.n;
    for (const e of geo) if (e.fade > 0.5) push(main, e.i, 1, 1, e.lod < 2 || e.bole ? arch[e.a * 16 + 12] : 0);
    const lim = ((1080 / Math.tan(fov / 2)) * 16) / 60;
    for (const e of imp)
      if (e.gv) {
        if (e.dep) push(main, e.i, 1, 1, e.code || e.cut);
      } else if (e.d < lim * R.Qk && e.fade > 0.5 && !(gvFree && gvAll && trees[e.i].gv && e.d > 250))
        push(main, e.i, 1, 1, gvX_(e.i, e.cut));
    main.dep = { s0, n: main.n - s0, runs: VW0 ? runsOf(s0) : null };
    Object.assign(stats, {
      plan: 'free',
      geo: geo.length,
      imp: imp.length,
      drawn: Math.round(drawn),
      tris,
      kS: +kS.toFixed(2),
      th: Math.round(th),
      calls: main.cmds.length + main.solid.length,
    });
  }
  let lastKey = '',
    lxSig = '';
  function update(f) {
    if (LX.sig) {
      const q = LX.sig();
      if (q !== lxSig) {
        lxSig = q;
        lastKey = '';
      }
    }
    const pa = (2 * Math.tan(f.cam.fovY / 2)) / r.height;
    U.set([
      pa,
      P.wind,
      P.amb,
      P.sun,
      P.twig,
      P.glow,
      P.frost,
      P.dens,
      P.bark,
      P.relief,
      P.self,
      P.stand,
      P.snow,
      P.shadow,
      P.warm,
      P.crownSun,
      P.barkAmb,
      P.farDens,
      P.barkSun,
      P.calm,
    ]);
    {
      const k = clamp(Number.isFinite(+P.crown) ? +P.crown : 1, 0, 1.5),
        m = (a, b) => Math.max(0, a + (b - a) * k);
      U.set(
        [
          m(2.0, P.cwGold),
          m(1.0, P.cwShade),
          P.cwDens,
          m(1.0, P.cwLimb),
          P.cwReach,
          m(1.0, P.cwLimbTone),
          m(1.0, P.cwAir),
          m(0.4, P.cwForm),
          m(0, P.cwDeep),
          m(0.5, P.cwRim),
          m(0, P.cwFirm),
          m(0.45, P.cwInner),
        ],
        48,
      );
    }
    U.set(
      [
        P.fine,
        P.fnDens,
        P.fnFilt,
        P.fnThru,
        P.fnLimb,
        P.fnLimbTone,
        P.fnPhys,
        P.fnPick,
        P.fnGold,
        P.fnOpen,
        P.fnShade,
        P.fnLevel,
        P.fnInner,
        P.fnGrow,
        P.fnEdge,
        P.peel,
        P.peelWhite,
        P.peelDark,
        P.peelForm,
        P.peelFar,
        P.peelLift,
        P.peelCrust,
        P.fnWarm,
        P.fnClump,
        P.fnBody,
        P.fnDroop,
        P.fnLoose,
        P.fnNear,
      ],
      60,
    );
    if (VW0)
      U.set(
        [P.valeSun, P.valeAmb, P.valeDens, P.valeFirm, P.valeFlank, P.valeBirchSun, P.valeBirchAmb, P.valeCool],
        32,
      );
    if (hostAir)
      U.set(
        [
          vol.airDensity,
          vol.airFalloff,
          vol.airBase,
          vol.airSun,
          ...vol.airColor,
          vol.airG,
          vol.far,
          (vol.fogDensity || 0) * 0.6,
          vol.ambient || 0.6,
          vol.airSky,
        ],
        20,
      );
    U.set([LX.mode(), LX.on('bole') ? 1 : 0, P.lx0, P.lx1, P.lx2, P.lx3, P.lx4, P.lx5], 88);
    if (CL) CL.uniforms(U);
    GV.uniforms(U, P);
    if (!on || !P.on) {
      DL?.clear();
      main.n = 0;
      main.dep = null;
      main.cmds.length = 0;
      main.solid = [];
      main.imp = null;
      lastKey = '';
      dev.queue.writeBuffer(ubo, 0, U);
      for (const s of shadow) {
        s.n = 0;
        s.cmds.length = 0;
        s.solid = [];
        s.imp = null;
        s.data[0] = -1;
      }
      shadowKey.fill('');
      return;
    }
    {
      const k = clamp(Number.isFinite(+P.frame) ? +P.frame : 1, 0, 1);
      if (k !== fk) {
        fk = k;
        cells0 = cellsOf(N0, fkOn);
        cells1 = VW0 ? cellsOf(trees.length, (i) => inWide(i) && fkOn(i)) : cells0;
        cells2 = swapC ? cellsOf(trees.length, (i) => inClose(i) && fkOn(i)) : cells1;
        cells = cells1;
        shadowKey.fill('');
      }
    }
    const plan = planFor(f);
    freeClose = !plan && !!swapC && shotsNow().some((s) => f.time >= s.t0 && f.time < s.t1 && swapC.includes(s.id));
    if (plan) {
      U.set([plan.eye[0], plan.eye[1], plan.eye[2], 1], 40);
      U.set([plan.ref.dir[0], plan.ref.dir[1], plan.ref.dir[2], clamp(+P.steady || 0, 0, 1.5)], 44);
    } else {
      U.set([0, 0, 0, 0], 40);
      U.set([0, 0, 1, clamp(+P.steady || 0, 0, 1.5)], 44);
    }
    dev.queue.writeBuffer(ubo, 0, U);
    const c = f.cam,
      key =
        c.position.join() +
        c.target.join() +
        c.fovY +
        (c.up || '') +
        sigOf() +
        GCAP.pending() +
        [LX.params.on, LX.params.bole, LX.params.err, LX.params.fit, LX.params.blur, LX.mode()].join() +
        (plan ? plan.shot.id + shotSig : freeClose ? 'c' : '') +
        (CL ? CL.sig() : '');
    if (key !== lastKey) {
      lastKey = key;
      main.n = 0;
      main.dep = null;
      main.cmds.length = 0;
      main.solid = [];
      main.imp = null;
      if (plan) emitPlan(plan, f);
      else emitFree(f);
      flush(main);
    }
    updateShadows(qOf(), plan);
    if (CL && !r.addModule) CL.report();
  }
  function emitStrands(l, A, lod, b, kfix) {
    const [c0, cn] = A.core[lod];
    const late = A.crown && l === main,
      k0 = l.cmds.length;
    if (cn) {
      const s0 = l.n;
      for (const e of b) push(l, e.i, e.fade, 1, late ? e.cw || 0 : 0);
      const nb = lod === 2 ? A.bole : 0;
      if (cn - nb > 0) l.cmds.push({ first: (A.s0 + c0) * 4, cnt: cn - nb, s0, n: l.n - s0, lod, core: 1 });
      if (nb) {
        let s1 = s0,
          n1 = l.n - s0;
        if (b.some((e) => e.bole)) {
          s1 = l.n;
          for (const e of b) if (!e.bole) push(l, e.i, e.fade, 1, late ? e.cw || 0 : 0);
          n1 = l.n - s1;
        }
        if (n1) l.cmds.push({ first: (A.s0 + c0 + cn - nb) * 4, cnt: nb, s0: s1, n: n1, lod, core: 1 });
      }
    }
    const held = late ? l.cmds.splice(k0) : null;
    let kmax = kfix || 0;
    if (!kfix) for (const e of b) kmax = Math.max(kmax, e.keep);
    const share = Math.min(1, kmax >= 0.999 ? 1 : kmax + (0.25 * kmax + 0.02) * 0.5);
    const tw = late && CL?.cur && A.tw ? b.map((e) => CL.pick(e, A)) : null;
    if (tw)
      for (let k = 0; k < b.length; k++) {
        const c = tw[k];
        if (!c) continue;
        const e = b[k],
          s1 = l.n;
        push(l, e.i, e.fade * c.w, c.k, CL.code(e, c));
        if (l.n > s1) {
          l.cmds.push({ first: A.tw.s0 * 4, cnt: c.n, s0: s1, n: 1, lod });
          CL.drew(c.n);
        }
      }
    const s0 = l.n;
    for (let k = 0; k < b.length; k++) {
      const e = b[k],
        c = tw && tw[k],
        un = c ? c.u : 0;
      if (c && c.w >= 0.99 && !un) continue;
      if (un) {
        push(l, e.i, e.fade, e.keep * (1 - c.w * (1 - un)), 1 + (e.cw || 0));
        continue;
      }
      push(l, e.i, c ? e.fade * (1 - c.w) : e.fade, e.keep, 1 + (late ? e.cw || 0 : 0));
    }
    const cnt = Math.min(A.fine[1], Math.ceil(A.fine[1] * share));
    if (cnt && (!tw || l.n > s0)) l.cmds.push({ first: (A.s0 + A.fine[0]) * 4, cnt, s0, n: l.n - s0, lod });
    if (lod === 2 && A.mid[1] && (!tw || l.n > s0))
      l.cmds.push({
        first: (A.s0 + A.mid[0]) * 4,
        cnt: Math.min(A.mid[1], Math.ceil(A.mid[1] * share)),
        s0,
        n: l.n - s0,
        lod,
      });
    if (held) for (const c of held) l.cmds.push(c);
  }
  const gather = (q) => {
    const sx = Math.hypot(q[0], q[4], q[8]),
      sy = Math.hypot(q[1], q[5], q[9]),
      sz = Math.hypot(q[2], q[6], q[10]),
      o = [];
    const hit = (x, y, z, R) =>
      Math.abs(q[0] * x + q[4] * y + q[8] * z + q[12]) < 1 + R * sx &&
      Math.abs(q[1] * x + q[5] * y + q[9] * z + q[13]) < 1 + R * sy &&
      Math.abs(q[2] * x + q[6] * y + q[10] * z + q[14] - 0.5) < 0.5 + R * sz;
    for (const ce of cells) {
      if (!hit(ce.c[0], ce.c[1], ce.c[2], ce.r)) continue;
      for (const i of ce.ids) if (hit(TX[i], TY[i], TZ[i], TR[i])) o.push(i);
    }
    return o;
  };
  function castRule(c, cas, Qk, plan) {
    const q = cas.mats[c],
      tx = cas.texels[c],
      key = c + ':' + tx.toPrecision(4) + ':' + Qk;
    const memo = plan ? (plan.cast ||= {}) : null;
    if (memo?.[key]) return memo[key];
    const m = Float32Array.from(q),
      far = cas.splits?.[c] ?? 100,
      near = c ? (cas.splits?.[c - 1] ?? 0) * 0.88 : 0.5;
    const eye = plan ? plan.eye : freeCal().o,
      dir = plan ? plan.ref.dir : [0, 0, 0],
      zc = Math.min(far, 0.5 * (near + far));
    const p = [0, 1, 2].map((k) => eye[k] + dir[k] * zc);
    for (let a = 0; a < 2; a++) m[12 + a] = -(m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2]);
    const cnt = gather(m).length,
      cap = 180 * Qk;
    const rule = {
      share: Math.min(1, cap / Math.max(1, cnt)),
      keep: clamp(
        Math.min(0.02 / Math.max(tx, 0.005), (12000 * Qk) / (Math.max(1, Math.min(cnt, cap)) * 700)),
        0.08,
        0.5,
      ),
      lod: cnt > 60 || tx > 0.03 ? 2 : 1,
    };
    if (memo) memo[key] = rule;
    return rule;
  }
  function updateShadows(Qk, plan) {
    const cas = r.cascades;
    if (!cas) return;
    cells = plan ? plan.cells : freeCells();
    for (let c = 0; c < 4; c++) {
      const q = cas.mats[c],
        l = shadow[c];
      const key =
        q[12] +
        ',' +
        q[13] +
        ',' +
        q[14] +
        ',' +
        q[0] +
        ',' +
        q[5] +
        ',' +
        P.shadow +
        ',' +
        Qk +
        ',' +
        (plan ? plan.uid : freeClose ? 'c' : '');
      if (key === shadowKey[c]) continue;
      shadowKey[c] = key;
      const tx = cas.texels[c];
      l.n = 0;
      l.cmds.length = 0;
      l.solid = [];
      l.imp = null;
      const bk = new Map(),
        imps = [];
      const useImp = tx > 0.12,
        rule = useImp ? null : castRule(c, cas, Qk, plan);
      for (const i of gather(q)) {
        if (useImp || RK[i] >= rule.share || lib[TA[i]].stand) {
          imps.push(i);
          continue;
        }
        const k = TA[i] * 4 + rule.lod;
        let b = bk.get(k);
        if (!b) bk.set(k, (b = []));
        b.push({ i, fade: 1, keep: rule.keep, bole: lib[TA[i]].lods[2].ni > 0 });
      }
      for (const [k, b] of bk) {
        const A = lib[k >> 2],
          m = A.lods[k & 3],
          s0 = l.n;
        for (const e of b) push(l, e.i, 1, 1, 0);
        if (m.ni) l.solid.push({ m, s0, n: l.n - s0 });
        emitStrands(l, A, k & 3, b);
      }
      l.vale = null;
      if (imps.length && cells !== cells0) {
        const s0 = l.n;
        for (const i of imps) if (i < N0) push(l, i, 1, 1, 0);
        l.imp = { s0, n: l.n - s0 };
        const s1 = l.n;
        for (const i of imps) if (i >= N0) push(l, i, 1, 1, 0);
        l.vale = { s0: s1, n: l.n - s1 };
      } else if (imps.length) {
        const s0 = l.n;
        for (const i of imps) push(l, i, 1, 1, 0);
        l.imp = { s0, n: l.n - s0 };
      }
      l.data[0] = l.n;
      l.data[1] = q[12];
      l.data[2] = q[13];
      l.data[3] = (l.data[3] + 1) % 1000;
      flush(l);
    }
  }
  const drawSolid = (p, l, pipe) => {
    if (!l.solid?.length) return;
    p.setPipeline(pipe);
    p.setBindGroup(2, l.bg);
    p.setVertexBuffer(0, vbuf);
    p.setIndexBuffer(ibuf, 'uint32');
    for (const d of l.solid) p.drawIndexed(d.m.ni, d.n, d.m.i0, d.m.base, d.s0);
  };
  const drawStr = (p, l, pipe, maxLod = 9, coreOnly = false) => {
    if (!l.cmds.length) return;
    p.setPipeline(pipe);
    p.setBindGroup(2, l.bg);
    p.setIndexBuffer(qbuf, 'uint32');
    for (const d of l.cmds)
      if (d.n && (d.lod <= maxLod || (coreOnly && d.core))) p.drawIndexed(d.cnt * 6, d.n, (d.first / 4) * 6, 0, d.s0);
  };
  const drawImp = (p, l, pipe) => {
    if (!l.imp?.n) return;
    p.setPipeline(pipe);
    p.setBindGroup(2, l.bg);
    p.draw(4, l.imp.n, 0, l.imp.s0);
  };
  const drawImp2 = (p, l, pipe, s0, n) => {
    if (n <= 0) return;
    p.setPipeline(pipe);
    p.setBindGroup(2, l.bg);
    p.setIndexBuffer(qbuf, 'uint32');
    p.drawIndexed(12, n, 0, 0, s0);
  };
  const runsOf = (s0) => {
    const out = [];
    for (let k = s0; k < main.n; k++) {
      const i = main.u[k * 4],
        v = i >= N0,
        x = gvFree && v && gvX.count[i - N0] ? Math.abs(main.f[k * 4 + 3]) : 0,
        g = x >= 256 ? Math.ceil((x & 255) / (x >> 8)) : 0,
        l = out[out.length - 1];
      if (l && l.v === v && !l.g === !g) {
        l.n++;
        if (g > l.g) l.g = g;
      } else out.push({ v, s0: k, n: 1, g });
    }
    return out;
  };
  const drawRuns = (p, l, a, b) => {
    if (!l.runs) return drawImp2(p, main, a, l.s0, l.n);
    for (const q of l.runs) {
      if (q.g) {
        p.setPipeline(b === pipes.valeD ? pipes.gvFD : pipes.gvF);
        p.setBindGroup(2, main.bg);
        p.setIndexBuffer(qbuf, 'uint32');
        p.drawIndexed(q.g * 6, q.n, 0, 0, q.s0);
      } else drawImp2(p, main, q.v ? b : a, q.s0, q.n);
    }
  };
  const mod = {
    name: 'trees',
    staticShadow: true,
    params: P,
    stats,
    lib,
    trees,
    update,
    shadowSource(c) {
      return on && !mod._off ? [shadow[c], vbuf] : [null];
    },
    drawShadow(p, c) {
      const l = shadow[c];
      if (!on || !l.n) return;
      drawSolid(p, l, pipes.solidS);
      drawStr(p, l, pipes.strS);
      drawImp(p, l, pipes.impS);
      if (l.vale) drawImp(p, { bg: l.bg, imp: l.vale }, pipes.valeS);
    },
    drawOpaque(p) {
      if (!on) return;
      p.setBindGroup(1, r.emptyBG);
      if (DL) DL.draw(p, pipes.solid, main.bg);
      drawSolid(p, main, pipes.solid);
    },
    drawTransparent(p) {
      if (!on) return;
      p.setBindGroup(1, r.emptyBG);
      if (main.imp) drawRuns(p, main.imp, pipes.imp, pipes.vale);
      drawStr(p, main, pipes.str);
    },
    drawTransparentDepth(p) {
      if (!on || !main.dep) return;
      p.setBindGroup(1, r.emptyBG);
      drawRuns(p, main.dep, pipes.impD, pipes.valeD);
    },
    setOn(v) {
      on = !!v;
    },
  };
  const LT_ = L0.trees || {},
    ML_ = L0.meta?.land || {};
  if (
    VW0 &&
    VW0.paint > 0 &&
    F?.land &&
    !O.land?.forestFrom &&
    !(LT_.treesTo > 0 || LT_.forestFrom || LT_.forestTo || ML_.treesTo > 0 || ML_.forestFrom || ML_.forestTo) &&
    r.addModule
  ) {
    let was = null;
    const setLand = (f) => {
      const P_ = F.land,
        plan = on && P.on ? planFor(f) : null,
        want = !!plan && plan.cells !== cells0;
      if (want && !was) {
        was = [P_.forestFrom, P_.forestTo];
        P_.forestFrom = Math.max(was[0], VW0.paint);
        P_.forestTo = Math.max(was[1], VW0.paint * 1.5);
      } else if (!want && was) {
        [P_.forestFrom, P_.forestTo] = was;
        was = null;
      }
    };
    r.addModule({
      name: 'treesLand',
      order: -2000,
      update: (f) => {
        try {
          setLand(f);
        } catch (e) {}
      },
    });
  }
  if (CL && r.addModule) r.addModule({ name: 'treesCrownCount', order: 5000, update: () => CL.report() });
  SEAT.trees =
    VW0 && O.treesSeat !== false
      ? (at) => {
          aloft.clear();
          for (let i = 0; i < trees.length; i++) {
            const t = trees[i];
            if (t.gv || Math.hypot(t.x, t.z) < 1500 || !inVale(i)) continue;
            const g = at(t.x, t.z);
            if (g !== null && t.y - g > 4) aloft.add(i);
          }
          cells1 = cellsOf(trees.length, (i) => inWide(i) && fkOn(i));
          cells2 = swapC ? cellsOf(trees.length, (i) => inClose(i) && fkOn(i)) : cells1;
          cells = cells1;
          plans.clear();
          free = null;
          lastKey = '';
          return (stats.aloft = aloft.size);
        }
      : null;
  (W.probeFeatures ||= {}).trees = (v) => {
    on = !!v;
  };
  (W.tunables ||= {}).trees = P;
  W.trees = mod;
  const BG_ = nearBoughs(ctx, mod, {
    S,
    lib,
    trees,
    N0,
    ID,
    IW,
    TX,
    TY,
    TZ,
    TR,
    HEAD,
    common,
    ubo,
    insts: ibufI,
    strands: sbuf,
    archs: abuf,
    twigs: twbuf,
    L: LX,
    list: main,
    idx: qbuf,
    pipe: pipes.str,
    shots: shotsNow,
    key: (k) => (k === undefined ? lastKey : (lastKey = k)),
  });
  stats.ms.total = Math.round(performance.now() - t0);
  console.log('[trees]', JSON.stringify(stats));
  return mod;
}

function adapt(L0, ctx, F, sun) {
  const W = ctx.world;
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const hostH = F?.height || ctx.height || ctx.groundHeight;
  const height = hostH ? (x, z) => num(hostH(x, z)) : (x, z) => num(L0.height(x, z));
  const raw = L0.cover || (() => 0.6);
  const ceil = Object.values(L0).some(
    (v) => v && typeof v === 'object' && [].concat(v).some((o) => o && typeof o.ceiling === 'function'),
  );
  const cover = (x, z) => {
    const c = raw(x, z);
    if (typeof c === 'number') return { birch: sat(c), spruce: 0, brush: 0, dead: 0 };
    if (!c) return { birch: 0, spruce: 0, brush: 0, dead: 0 };
    const pine = sat(num(c.pine)),
      con = sat(num(c.spruce) + num(c.fir) + num(c.cedar) + num(c.conifer));
    const op = ceil ? 0 : sat(num(c.opening ?? c.clear ?? c.vista ?? c.gap ?? c.open)),
      k = 1 - op;
    return {
      birch: k * sat(num(c.birch) + num(c.aspen) + num(c.larch) + num(c.grove)),
      spruce: k * sat(con + pine),
      pine: c.pine === undefined ? undefined : pine / Math.max(1e-4, con + pine),
      share: (con + pine) / Math.max(1e-4, con + pine + num(c.birch)),
      brush: k * sat(num(c.brush)),
      dead: sat(num(c.dead)),
      sapling: k * sat(num(c.sapling ?? c.saplings ?? c.young)),
      open: op,
    };
  };
  const rock =
    F?.rock ||
    (L0.rock
      ? (x, z) => {
          const v = L0.rock(x, z);
          return num(typeof v === 'number' ? v : (v?.rock ?? v?.density));
        }
      : () => 0);
  const L = { ...L0, height, cover, rock, sun: { ...(L0.sun || {}), dir: sun }, place: {} };
  const extra = ctx.keepClear || ctx.blocked;
  if (extra) {
    const prev = L0.keepClear;
    L.keepClear = (x, z, r, h) => extra(x, z, r, h) || (prev ? prev(x, z, r, h) : false);
  }
  {
    const c = raw(0, -10);
    if (!ceil && c && typeof c === 'object' && ['opening', 'clear', 'vista', 'gap', 'open'].some((k) => k in c)) {
      const prev = L.keepClear;
      L.keepClear = (x, z, r, h) => cover(x, z).open > 0.5 || (prev ? prev(x, z, r, h) : false);
    }
  }
  if (F?.shots) {
    const shots = F.shots;
    L.shots = [];
    for (const s of shots)
      for (const u of [0.05, 0.5, 0.95]) {
        const c = s.at(s.t0 + (s.t1 - s.t0) * u);
        L.shots.push({ position: c.position, target: c.target, fovY: c.fovY });
      }
    L.heroes = F.heroes || L0.heroes;
    L.hostClear = (x, z, r, h, cr) =>
      F.blocksView(x, z, r, h) ||
      (cr > 1 &&
        F.blocksView(x, z, cr * 0.6, h, { route: false, camPad: 1.5 }) &&
        F.clearHeight(x, z, cr * 0.6, { route: false, camPad: 1.5 }) > h * 0.35);
    L.hostSun = (x, z, r, h) => F.blocksSun(x, z, r, h, 0.5);
    if (F.admitShade) L.admit = (x, z, h, cr, o) => F.admitShade(x, z, h, cr, o);
    L.heroTaken = F.has?.('hero')
      ? (h) =>
          !!(F.trees || []).some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 1.5) ||
          !!(F.occluders || []).some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 1.5) ||
          (W.hero?.owns ? W.hero.owns(h) : false)
      : null;
    L.heroSlot = !!F.has?.('hero');
    const live = [];
    if (F.foxAt && F.cut)
      for (let t = F.cut.t0; t <= F.cut.t1 + 0.01; t += 0.25) {
        const p = F.foxAt(t);
        if (p && Number.isFinite(p[0])) {
          const q = live[live.length - 1];
          if (!q || Math.hypot(q[0] - p[0], q[1] - p[2]) > 0.3) live.push([p[0], p[2]]);
        }
      }
    if (live.length > 1) {
      const a = live[live.length - 1];
      let b = live[0];
      for (let i = live.length - 2; i >= 0; i--) {
        b = live[i];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1.5) break;
      }
      const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (l > 0.5) live.push([a[0] + ((a[0] - b[0]) / l) * 3, a[1] + ((a[1] - b[1]) / l) * 3]);
    }
    const planned =
      Array.isArray(L0.route) && L0.route.length > 1 ? L0.route.map((p) => (p.length > 2 ? [p[0], p[2]] : p)) : null;
    L.place.route = planned || (live.length > 1 ? live : F.route);
    L.place.routes = [planned && live, F.route && F.route !== L.place.route && F.route].filter(Boolean);
    L.place.backs = shots
      .filter((s) => !s.establish && s.cam.fovY < 16)
      .map((s) => ({ cam: s.cam.position, target: s.cam.target, fov: s.cam.fovY }));
    const LP = F.leap;
    L.place.views = shots
      .filter((s) => !s.establish || Math.hypot(s.cam.position[0], s.cam.position[2]) < 80)
      .map((s) => {
        const tm = (s.t0 + s.t1) / 2,
          c = s.cam,
          f = F.foxAt ? F.foxAt(s.leap && LP ? LP.apex : tm) : c.target;
        const yaw = (q) => Math.atan2(q.target[0] - q.position[0], -(q.target[2] - q.position[2])),
          tx = (Math.tan((c.fovY * Math.PI) / 360) * 16) / 9;
        let lo = 0,
          hi = 0;
        for (let i = 0; i <= 6; i++) {
          let a = yaw(s.at(s.t0 + (((s.t1 - s.t0) * i) / 6) * 0.999)) - yaw(c);
          a = Math.atan2(Math.sin(a), Math.cos(a));
          lo = Math.min(lo, a / tx);
          hi = Math.max(hi, a / tx);
        }
        return {
          id: s.id,
          cam: c,
          focus: f,
          leap: !!s.leap,
          establish: !!s.establish,
          src: s.src,
          sweep: [clamp(lo, -1.5, 0), clamp(hi, 0, 1.5)],
        };
      });
    if (LP) {
      L.place.impact = [LP.to[0], LP.to[2]];
      L.place.arcs = shots
        .filter((s) => s.leap && s.src?.clear !== false && s.src?.arc !== false)
        .map((s) => ({
          cam: s.at(LP.apex).position,
          from: LP.coil || LP.from,
          to: LP.land || LP.to,
          top: Math.max(1.5, LP.top || 0),
        }));
    }
  }
  return L;
}
