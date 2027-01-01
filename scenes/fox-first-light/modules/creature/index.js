import * as FH from '../force/hooks.js';

import { takeGeneration } from './loader.js';
import { createRetarget, poseWeights } from './rigsrc.js';
import { makeContact } from './contact.js';
import { foreleg as forgeForeleg } from '../forge/foreleg/foreleg.js';
import { muscleMasses } from './muscle.js';
import { createBuffer, uniformBuffer, shader, texture } from '../../engine/gpu.js';
import { SHADOW_PASS_WGSL } from '../../engine/common.js';
import { lookAt, orthoRev, mul, norm, sub, clamp } from '../../engine/math.js';
import { VMAX } from './pack.js';
import { groomLive } from '../forge/groomk/hook.js';
import { SS } from './shade.js';
import { skinWGSL, worldVisWGSL, strandWGSL } from './sim.js';
import { furWGSL, shadowWGSL, castFurWGSL, bodyWGSL } from './draw.js';
import { seedWGSL, resolveWGSL } from './resolve.js';
import { motionSource, configureHost, publishBody, derivedSnow } from './host.js';
import { prepareSkin } from './perf_skin.js';
import { prepareStrands, oneStrand, JOB_SLACK } from './perf_strand.js';
import { attachLook, LOOK_V4 } from '../decorate/look/live.js';

const STUDIO = {
  direct: 1,
  ambient: 1,
  wrap: 0.35,
  depth: 0,
  dark: 0,
  clump: 0,
  darkSpec: 1,
  contact: 0,
  fibre: 0.35,
  ear: 0,
  fill: 0,
  fillK: 0,
  nose: 0,
  eye: 0,
  locks: 0,
  grain: 0,
  form: 0,
};
const SCENE_TUNE = {
  direct: 0.85,
  ambient: 1.6,
  wrap: 0.36,
  depth: 0.3,
  dark: 0.4,
  clump: 0.6,
  darkSpec: 0.4,
  contact: 1,
  fibre: 0.4,
  ear: 1,
  fill: 1,
  fillK: 0.18,
  nose: 1,
  eye: 1,
  locks: 0.6,
  grain: 0.6,
  form: 1,
  fit: 0.8,
  rim: 1.8,
  sheen: 1.2,
  eyeRead: 1,
  warm: 1,
  knee: 0.8,
  relief: 1.5,
  glow: 2.8,
  shadeGain: 1.15,
  dirFill: 0.65,
  dirGain: 1.6,
  dirAo: 1.2,
  bodyGlow: 0.85,
  tailT: 1.0,
  sat: 1.15,
  gainB: 1.1,
  fitGain: 0.65,
};
const UV4 = 4 + 17 + 18 + 4 + 5 + 24 + 12 + 14 + 2 + 13 + LOOK_V4;
const MX = {
  irisGain: 1,
  irisSat: 1,
  pupilW: 1,
  glint: 1,
  lidDark: 1,
  coatSat: 1,
  coatGain: 1,
  coatHue: 0,
  coatCon: 0,
  ambK: 1,
  paleGain: 1,
  fillCool: 0,
  varAmp: 0,
  varFreq: 14,
  legLift: 1,
  irisLift: 1,
  paleWarm: 0,
  deepK: 0.45,
  legFill: 1,
  earDark: 0.25,
  tailRim: 2,
  griz: 0,
  hueVar: 0,
  dirK: 1,
  rearG: 1,
  frontG: 1,
  tailG: 1,
  tailS: 1,
  topG: 1,
  lowG: 1,
  legS: 1,
  frontS: 1,
};
const MX2 = {
    rearS: 1,
    headG: 1,
    headS: 1,
    hollow: 1,
    sock: 0,
    rimPig: 0,
    noseK: 1,
    earK: 0,
    gapK: 0,
    rearTex: 0,
    aoFloor: 0,
    ruffK: 0,
  },
  MX3 = { keyK: 1, underRim: 0, legGlow: 0, tailDir: 1 };
const xp = (m, o, p) => [
  m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2] + m[o + 12],
  m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2] + m[o + 13],
  m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2] + m[o + 14],
];
const xd = (m, o, p) => [
  m[o] * p[0] + m[o + 4] * p[1] + m[o + 8] * p[2],
  m[o + 1] * p[0] + m[o + 5] * p[1] + m[o + 9] * p[2],
  m[o + 2] * p[0] + m[o + 6] * p[1] + m[o + 10] * p[2],
];
const xi = (m, o, p) => [
  m[o] * p[0] + m[o + 1] * p[1] + m[o + 2] * p[2],
  m[o + 4] * p[0] + m[o + 5] * p[1] + m[o + 6] * p[2],
  m[o + 8] * p[0] + m[o + 9] * p[1] + m[o + 10] * p[2],
];

export async function create(ctx) {
  const r = ctx.renderer,
    dev = r.device,
    world = ctx.world;
  const tw = performance.now();
  const { spec, packed: P, ms } = await takeGeneration();
  const waitMs = performance.now() - tw;
  const B = spec.bones,
    NB = B.length,
    I = Object.fromEntries(B.map((b, i) => [b.name, i]));
  const ground = (x, z) => world.terrain.height(x, z);
  const perf = await createRetarget(spec, motionSource(world));
  const stand = publishBody(ctx, spec, perf, P.proxy),
    snowAlt = derivedSnow(world.fox, perf.duration || motionSource(world).duration);
  const cache = new Map();
  const mats = (t) => {
    let m = cache.get(t);
    if (m) return m;
    m = new Float32Array(16 * NB);
    const o = perf.matrices(t, m);
    if (o && o !== m) m.set(o.subarray ? o.subarray(0, 16 * NB) : o);
    if (cache.size > 64) cache.clear();
    cache.set(t, m);
    return m;
  };
  const scache = new Map();
  const hb = 16 * (I.head ?? 0);
  function state(t) {
    let s = scache.get(t);
    if (s) return s;
    s = { ...perf.state(t) };
    const m = mats(t),
      M = spec.marks;
    s.com ||= xp(m, 0, M.com);
    s.head ||= xp(m, hb, M.head);
    s.nose ||= xp(m, hb, M.nose);
    s.mouth ||= xp(m, hb, M.mouth || M.nose);
    s.fwd ||= xd(m, 0, [1, 0, 0]);
    s.headFwd ||= xd(m, hb, M.headFwd);
    s.velocity ||= [0, 0, 0];
    s.root ||= xp(m, 0, [0, 0, 0]);
    for (const k of ['com', 'head', 'nose', 'mouth', 'fwd', 'headFwd', 'velocity', 'root']) s[k] = [...s[k]];
    if (!s.bounds) {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      B.forEach((b, i) => {
        const w = xp(m, 16 * i, b.head);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], w[k] - 0.1);
          hi[k] = Math.max(hi[k], w[k] + 0.1);
        }
      });
      s.bounds = { min: lo, max: hi };
    }
    if (scache.size > 256) scache.clear();
    scache.set(t, s);
    return s;
  }
  const joints = (t) => (perf.joints ? Array.from(perf.joints(t)) : B.flatMap((b, i) => xp(mats(t), 16 * i, b.head)));
  const ST = GPUBufferUsage.STORAGE,
    VS = GPUShaderStage.VERTEX,
    FS = GPUShaderStage.FRAGMENT,
    CS = GPUShaderStage.COMPUTE;
  const sbuf = (d, l) => createBuffer(dev, d instanceof ArrayBuffer ? new Uint8Array(d) : d, ST, l);
  const ebuf = (size, l, extra = 0) =>
    dev.createBuffer({
      size: Math.max(16, Math.ceil(size / 16) * 16),
      usage: ST | GPUBufferUsage.COPY_DST | extra,
      label: l,
    });
  const lay = (vis, types, base = 0) =>
    dev.createBindGroupLayout({
      entries: types.map((t, i) => ({
        binding: base + i,
        visibility: vis,
        ...(t === 'u'
          ? { buffer: { type: 'uniform' } }
          : t === 'r'
            ? { buffer: { type: 'read-only-storage' } }
            : t === 'w'
              ? { buffer: { type: 'storage' } }
              : t === 'd'
                ? { texture: { sampleType: 'depth' } }
                : t === 'f'
                  ? { texture: { sampleType: 'float' } }
                  : t === 'uf'
                    ? { texture: { sampleType: 'unfilterable-float' } }
                    : t === '3'
                      ? { texture: { sampleType: 'float', viewDimension: '3d' } }
                      : t === 's'
                        ? { storageTexture: { access: 'write-only', format: 'rgba16float' } }
                        : t === 'm'
                          ? { texture: { sampleType: 'unfilterable-float', multisampled: true } }
                          : { texture: { sampleType: 'depth', multisampled: true } }),
      })),
    });
  const bg = (l, res, base = 0) =>
    dev.createBindGroup({
      layout: l,
      entries: res.map((x, i) => ({ binding: base + i, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const ubo = uniformBuffer(dev, UV4 * 16, 'heroU');
  const ub = new ArrayBuffer(UV4 * 16),
    uf = new Float32Array(ub),
    uu = new Uint32Array(ub);
  const FLEG = forgeForeleg(world, P, spec);
  const restB = sbuf(P.mesh, 'heroRest'),
    skinB = ebuf(P.n * 96, 'heroSkin');
  const idxB = createBuffer(dev, new Uint32Array(P.index), GPUBufferUsage.INDEX, 'heroIdx');
  const headB = sbuf(P.head, 'heroHeads'),
    ptsB = sbuf(P.pts, 'heroPts');
  const fgLive = groomLive(world, dev, ptsB, P);
  FLEG.attach(dev, restB, headB, ptsB);
  const boneB = ebuf(NB * 128, 'heroBones'),
    inertB = ebuf(NB * 48 + 16 * Math.max(1, P.tufts.length), 'heroInert');
  const volTex = (V) => {
    const t = dev.createTexture({
      size: V.dim,
      dimension: '3d',
      format: 'r8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    dev.queue.writeTexture({ texture: t }, V.d, { bytesPerRow: V.dim[0], rowsPerImage: V.dim[1] }, V.dim);
    return t.createView();
  };
  const bodyT = texture(
    dev,
    SS,
    SS,
    'depth32float',
    GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  ).createView();
  const wvT = texture(
    dev,
    64,
    64,
    'rgba16float',
    GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  ).createView();
  const params = {
    targetPx: 0.32,
    maxBudget: 170000,
    inertia: 1,
    breathAmp: 0.0035,
    minFrac: 0.06,
    cull: 1,
    poseform: 1,
    snowGain: 1,
    follow: 0.7,
    hiPx: 24,
    smoothPx: 70,
    tune: {},
    ...ctx.options.hero,
  };
  params.tune = { ...SCENE_TUNE, ...MX, ...MX2, ...MX3, streak: 0, ...params.tune };
  configureHost(r, params.ao);
  const LK = attachLook(P, spec, params, dev, { rest: restB, head: headB, pts: ptsB }, ground);
  if (P.lookErr) console.warn('[look]', P.lookErr);
  const feat = {
    fur: true,
    furshadow: true,
    eyes: true,
    body: true,
    whiskers: true,
    furcast: true,
    lod: true,
    viewlod: true,
    inertia: true,
    poseform: true,
    coatContact: true,
    snow: true,
    lookFit: true,
  };
  const contact = makeContact(world, B, ground, params.coatContact, P.tufts, mats, ctx.options.physicsParts);
  delete params.coatContact;
  const FORM = poseWeights ? P.form : null;
  const fd = new Uint32Array(P.n + (FORM ? FORM.data.length : 0));
  fd.set(P.formB);
  if (FORM) fd.set(FORM.data, P.n);
  const formB = sbuf(fd, 'heroForm');
  if (FORM) FORM.data = null;
  P.formB = null;
  const masses = muscleMasses(spec) || [];
  const wts = (mm, t) => poseWeights(FORM.driver, B, mm, t);
  let dbg = {};
  const cap = Math.min(P.nc, Math.max(180000, params.maxBudget + 10000));
  const Mhi = Math.max(2, Math.min(P.K, 8)),
    Mmid = Math.min(Mhi, Math.max(3, Math.min(4, P.K))),
    Mlo = Math.min(Mhi, 3),
    Mw = Math.max(2, Math.min(P.KW, 12));
  const Mx = Mhi <= 5 && Mhi >= 3 ? 2 * Mhi - 1 : Mhi,
    maxSmooth = 60000;
  const maxPts = cap * Mhi + maxSmooth * (Mx - Mhi) + P.nw * Mw + 2048 * Mx;
  const oPB = ebuf(maxPts * 32, 'heroOut');
  const maxJobs = Math.ceil((cap + P.nw) / 64) + P.clusters.length + 8 + JOB_SLACK;
  const jobB = ebuf(maxJobs * 32, 'heroJobs'),
    jb = new ArrayBuffer(maxJobs * 32),
    ju = new Uint32Array(jb),
    jf = new Float32Array(jb);
  const stripIdx = (M, n) => {
    const a = new Uint32Array(Math.max(1, n) * (M - 1) * 6);
    let o = 0;
    for (let s = 0; s < n; s++)
      for (let k = 0; k < M - 1; k++) {
        const v = (s * M + k) * 2;
        a[o++] = v;
        a[o++] = v + 1;
        a[o++] = v + 2;
        a[o++] = v + 2;
        a[o++] = v + 1;
        a[o++] = v + 3;
      }
    return createBuffer(dev, a, GPUBufferUsage.INDEX, 'strip');
  };
  const LU = lay(VS | FS | CS, ['u']);
  const LL = lay(FS | CS, ['u', 'd', 'f', '3', '3']);
  const gU = bg(LU, [ubo]),
    gL = bg(LL, [ubo, bodyT, wvT, volTex(P.vol), volTex(P.hvol)]);
  const Lskin = lay(CS, ['r', 'r', 'w', 'r']),
    gSkin = bg(Lskin, [boneB, restB, skinB, formB]);
  const Lwv = lay(CS, ['s']),
    gWv = bg(Lwv, [wvT]);
  const Lstr = lay(CS, ['r', 'r', 'r', 'r', 'r', 'r', 'w']),
    gStr = bg(Lstr, [boneB, inertB, skinB, headB, ptsB, jobB, oPB]);
  const Lfur = lay(VS, ['r']),
    gFur = bg(Lfur, [oPB]);
  const Lsh = lay(VS, ['r', 'r']),
    gSh = bg(Lsh, [skinB, restB]);
  const Lbody = lay(VS | FS, ['r', 'r', 'r']),
    gBody = bg(Lbody, [skinB, restB, boneB]);
  const castN = Math.min(P.nc, 8192),
    castStep = Math.max(1, Math.floor(P.nc / Math.max(castN, 1)));
  const cjB = createBuffer(dev, new Uint32Array([castStep, castN, P.K, P.nc]), GPUBufferUsage.UNIFORM);
  const Lcast = lay(VS, ['u', 'r', 'r', 'r']),
    gCast = bg(Lcast, [cjB, skinB, headB, ptsB]);
  const Lseed = lay(FS, ['d']),
    Lres = lay(FS, ['m', 'm', 'md', 'uf']);
  const C = r.commonWGSL;
  const cp = (l, code, a, b) => {
    const d = {
      label: l,
      layout: r.pipelineLayout([a, b]),
      compute: { module: shader(dev, C + code, l), entryPoint: 'main' },
    };
    return (ctx.options.perfLoad && deferAsync(dev, d, true)) || dev.createComputePipelineAsync(d);
  };
  const rp = (d) => (ctx.options.perfLoad && deferAsync(dev, d)) || dev.createRenderPipelineAsync(d);
  const msT = [{ format: 'rgba16float' }, { format: 'rgba16float' }];
  const ds = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
  const shMod = shader(dev, C + SHADOW_PASS_WGSL + shadowWGSL, 'heroShadow'),
    furMod = shader(dev, C + furWGSL, 'heroFur'),
    bodyMod = shader(dev, C + bodyWGSL, 'heroBody');
  const fvMod = shader(
    dev,
    `@vertex fn vf(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }`,
    'vf',
  );
  const levels = [...new Set([Mlo, Mmid, Mhi, Mx, Mw])];
  const SL = prepareSkin(ctx, P, bodyWGSL, { LL, skinB, restB, boneB, targets: msT, depth: ds });
  const SO = oneStrand(ctx, strandWGSL(NB), Math.min(Mhi, P.K), Math.min(P.K, 32), Math.max(...levels));
  const SP = SO
    ? null
    : prepareStrands(ctx, strandWGSL(NB), Math.min(Mhi, P.K), Math.min(P.K, 32), {
        LL,
        Lstr,
        bufs: [boneB, inertB, skinB, headB, ptsB, jobB, oPB],
        jobIndex: 5,
        ju,
      });
  const pipes = await Promise.all([
    cp('heroSkin', skinWGSL(NB), LU, Lskin),
    cp('heroWV', worldVisWGSL, LU, Lwv),
    cp('heroStrand', strandWGSL(NB), LL, Lstr),
    rp({
      layout: r.pipelineLayout([LU, Lsh], true),
      vertex: { module: shMod, entryPoint: 'vsBody' },
      primitive: { topology: 'triangle-list' },
      depthStencil: ds,
    }),
    rp({
      layout: r.pipelineLayout([LU, Lsh], true),
      vertex: { module: shMod, entryPoint: 'vsCast' },
      primitive: { topology: 'triangle-list' },
      depthStencil: ds,
    }),
    rp({
      layout: r.pipelineLayout([LU, Lcast], true),
      vertex: { module: shader(dev, C + SHADOW_PASS_WGSL + castFurWGSL, 'heroCast'), entryPoint: 'vs' },
      depthStencil: ds,
    }),
    rp({
      layout: r.pipelineLayout([LL, Lbody]),
      vertex: { module: bodyMod, entryPoint: 'vs' },
      fragment: { module: bodyMod, entryPoint: 'fs', targets: msT },
      depthStencil: ds,
      multisample: { count: 4 },
    }),
    rp({
      layout: r.pipelineLayout([Lseed]),
      vertex: { module: fvMod, entryPoint: 'vf' },
      fragment: {
        module: shader(dev, seedWGSL, 'seed'),
        entryPoint: 'fs',
        targets: msT.map((t) => ({ ...t, writeMask: 0 })),
      },
      depthStencil: { ...ds, depthCompare: 'always' },
      multisample: { count: 4 },
    }),
    rp({
      layout: r.pipelineLayout([Lres]),
      vertex: { module: fvMod, entryPoint: 'vf' },
      fragment: {
        module: shader(dev, resolveWGSL, 'res'),
        entryPoint: 'fs',
        targets: [{ format: 'rgba16float' }, { format: 'rg16float' }, { format: 'rgba16float' }],
      },
      depthStencil: { ...ds, depthCompare: 'always' },
    }),
    ...levels.map((M) =>
      rp({
        layout: r.pipelineLayout([LU, Lfur]),
        vertex: { module: furMod, entryPoint: 'vs', constants: { M } },
        fragment: { module: furMod, entryPoint: 'fs', targets: msT },
        depthStencil: ds,
        multisample: { count: 4 },
      }),
    ),
  ]);
  const [pSkin, pWv, pStr, pBodySh, pCast, pCastF, pBody, pSeed, pRes] = pipes;
  if (ctx.options.perfLoad && pipes[0]?.ready)
    deferLoad(
      Promise.all([SL?.done, SP?.done]).then(() => {
        stats.fast = [!!SL?.ready, !!SP?.pipe || !!SO?.done];
      }),
    );
  else {
    await SL?.done;
    await SP?.done;
  }
  const CH = cap + P.nw + 1024;
  const room = (M) =>
    M === Mx && Mx !== Mhi ? maxSmooth + P.nw + 1024 : M === Mw && ![Mlo, Mmid, Mhi].includes(M) ? P.nw : CH;
  const LV = Object.fromEntries(levels.map((M, i) => [M, { p: pipes[9 + i], ib: stripIdx(M, room(M)) }]));
  const set = (i, a) => uf.set(a, i * 4);
  const look = { spec: 1, scatter: 1, trans: 1, shadow: 1, rough: 1, ...(spec.look || {}) };
  const inv = (V) => V.hi.map((h, i) => 1 / (h - V.lo[i]));
  set(11, [...P.vol.lo, P.vol.cell]);
  set(12, [...inv(P.vol), VMAX]);
  set(13, [...P.hvol.lo, P.hvol.cell]);
  set(14, [...inv(P.hvol), 0]);
  const nz = spec.nose || { center: spec.marks.nose, fwd: [1, 0, 0], up: [0, 1, 0], size: 0.02 };
  set(15, [...nz.center, nz.size || 0.02]);
  set(16, [...nz.fwd, 0]);
  uu.set([P.K, P.KW, P.nc, P.nc + P.nw], 19 * 4);
  (spec.eyes || []).slice(0, 2).forEach((e, i) => {
    const o = 21 + i * 9,
      op = e.open || { axis: e.gaze, halfW: 1, up: 0.6, down: 0.5 };
    set(o, [...e.center, e.radius]);
    set(o + 1, [...e.gaze, e.irisR]);
    set(o + 2, [...e.up, e.depth]);
    set(o + 3, [...e.iris, e.bulge || 0]);
    set(o + 4, [...(e.irisOuter || e.iris), e.bone]);
    set(o + 5, [e.pupil[0], e.pupil[1], 0, 0]);
    set(o + 6, [...op.axis, op.halfW]);
    set(o + 7, [...e.tangent, op.up]);
    set(o + 8, [op.down, 0, 0, 0]);
  });
  P.mesh = P.head = P.pts = P.vol.d = P.hvol.d = null;
  const eyesOK = (spec.eyes || []).length > 0;
  const inert = new Float32Array(NB * 12);
  const mids = B.map((b) => b.head.map((v, k) => (v + b.tail[k]) / 2));
  function inertia(t, m0) {
    const h = 0.05,
      m1 = mats(t - h),
      m2 = mats(t - 2 * h),
      m3 = mats(t - 4 * h);
    for (let b = 0; b < NB; b++) {
      const p0 = xp(m0, 16 * b, mids[b]),
        p1 = xp(m1, 16 * b, mids[b]),
        p2 = xp(m2, 16 * b, mids[b]),
        p3 = xp(m3, 16 * b, mids[b]);
      const d = [0, 1, 2].map(
        (k) =>
          -(p0[k] - p1[k] - (p1[k] - p2[k])) * 0.25 -
          ((p0[k] - p1[k]) * 3 - (p1[k] - p3[k])) * 0.02 -
          (p0[k] - p1[k]) * 0.03,
      );
      const l = Math.hypot(...d),
        s = (l > 1e-9 ? (0.008 * Math.tanh(l / 0.008)) / l : 0) * (feat.inertia ? params.inertia : 0);
      inert[12 * b] = d[0] * s;
      inert[12 * b + 1] = d[1] * s;
      inert[12 * b + 2] = d[2] * s;
    }
    if (feat.inertia) FH.each('inertia', (f) => f(t, inert, { bones: B, mids, mats, params, world }));
  }
  let T = null,
    fr = null,
    pSolo = null;
  const stats = {
    strands: 0,
    fast: [!!SL?.ready, !!SP?.pipe || !!SO?.done],
    loadMs: { ...ms, wait: waitMs },
    cover: P.cover,
    tauScale: P.scale,
    clusters: P.clusters.length,
    generated: P.nc,
    lookMs: LK?.ms,
    poseform: FORM ? { shapes: FORM.names, entries: FORM.entries } : null,
  };
  function resize(w, h) {
    if (T) for (const t of T.all) t.destroy();
    const RA = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const mk = (f, s = 4, u = RA) => texture(dev, w, h, f, u, { samples: s, label: 'heroMS' });
    const c = mk('rgba16float'),
      a = mk('rgba16float'),
      d = mk('depth32float'),
      s = mk('rgba16float', 1, GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING);
    T = { all: [c, a, d, s], s, c: c.createView(), a: a.createView(), d: d.createView() };
    T.gS = bg(Lseed, [r.views.depth]);
    T.gR = bg(Lres, [T.c, T.a, T.d, s.createView()]);
  }
  const blinks = (s) => [
    clamp(s.blinkR || 0, 0, 1),
    clamp(s.blinkL || 0, 0, 1),
    clamp(s.inhale ?? 0, 0, 1) * params.breathAmp,
  ];
  function update(f) {
    if (!heroRef.ownIdle?.()) stand.update(f);
    fgLive();
    if (!T) resize(r.width, r.height);
    const t = f.time,
      dt = f.historyValid ? (f.dt ?? 1 / 60) : 0;
    let m = mats(t),
      mp = dt ? mats(t - dt) : m,
      s = state(t),
      sp = dt ? state(t - dt) : s;
    if (dbg.rest) {
      m = new Float32Array(16 * NB);
      for (let b = 0; b < NB; b++) {
        m.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...dbg.rest, 1], 16 * b);
      }
      mp = m;
      s = sp = { pupil: 1 };
    }
    if (LK) {
      LK.refresh();
      if (!dbg.rest) {
        m = LK.pose(m, 0);
        mp = LK.pose(mp, 1);
      }
    }
    dev.queue.writeBuffer(boneB, 0, m);
    dev.queue.writeBuffer(boneB, NB * 64, mp);
    if (dbg.rest) inert.fill(0);
    else inertia(t, m);
    const cc = contact.fill(t, inert, uf, 48 * 4, feat.coatContact && !dbg.rest && !dbg.light);
    if (cc[2] > 0)
      for (let b = 0; b < NB; b++) {
        const w = xp(m, 16 * b, mids[b]);
        inert[12 * b + 8] = contact.groundAt(b, w[0], w[2], t);
      }
    dev.queue.writeBuffer(inertB, 0, inert);
    dev.queue.writeBuffer(inertB, NB * 48, contact.values);
    const useF = FORM && feat.poseform && !dbg.rest;
    if (useF) {
      const w0 = Array.from(wts(m, t)),
        w1 = dt ? Array.from(wts(mp, t - dt)) : w0,
        g = params.poseform ?? 1;
      uf.fill(0, 72 * 4);
      FORM.index.forEach((j, i) => {
        uf[288 + i] = (w0[j] || 0) * g;
        uf[312 + i] = (w1[j] || 0) * g;
      });
    }
    masses.forEach((q, j) => {
      set(84 + 2 * j, [...xp(m, 16 * q.bone, q.c), q.gain]);
      set(85 + 2 * j, [...q.r, q.bone]);
    });
    const snow =
      params.snow ??
      (snowAlt ? Math.max(snowAlt(t), s.snowOnHead || 0) : (s.snowOnHead ?? world.fox.evaluate(t).snowOnHead ?? 0));
    set(46, cc.slice(0, 4));
    set(47, [
      cc[4] || 0,
      feat.snow ? clamp(snow * (params.snowGain ?? 1), 0, 1) : 0,
      useF ? FORM.count : 0,
      params.follow ?? 0.7,
    ]);
    uf[17 * 4 + 3] = FORM ? FORM.base : 0;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let b = 0; b < NB; b++) {
      const w = xp(m, 16 * b, B[b].tail);
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], w[k]);
        hi[k] = Math.max(hi[k], w[k]);
      }
    }
    const ctr = lo.map((v, k) => (v + hi[k]) / 2);
    let R = 0;
    for (let b = 0; b < NB; b++) {
      const w = xp(m, 16 * b, B[b].tail);
      R = Math.max(R, Math.hypot(w[0] - ctr[0], w[1] - ctr[1], w[2] - ctr[2]));
    }
    R = Math.ceil((R + 0.16) * 10) / 10;
    const L = dbg.light ? norm(dbg.light) : r.sun.dir;
    const rng = 2 * R;
    const lvp = mul(
      orthoRev(-R, R, -R, R, -R, R),
      lookAt(ctr, sub(ctr, L), Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]),
    );
    uf.set(lvp, 0);
    set(4, [...L, dbg.light ? 1 : 0]);
    set(5, [
      ...(dbg.light ? dbg.color || [1, 0.985, 0.965].map((v) => v * Math.PI * 0.9 * (dbg.gain ?? 1.7)) : r.sun.color),
      rng,
    ]);
    set(6, [...ctr, R]);
    const lk = { ...look, ...params.look };
    set(7, [lk.spec, lk.scatter, lk.trans, lk.shadow]);
    set(8, [lk.rough, P.taper, P.wtaper, (((f.jitterIdx ?? r.frameIndex) % 64) + 64) % 64]);
    const b0 = LK ? LK.blink(blinks(s), s) : blinks(s),
      b1 = LK ? LK.blink(blinks(sp), sp) : blinks(sp);
    set(9, [...b0, s.pupil ?? 1]);
    set(20, [ground(ctr[0], ctr[2]), ...b1]);
    const tn = dbg.light
      ? { ...STUDIO, ...dbg.tune }
      : { ...SCENE_TUNE, ...MX, ...params.tune, ...(feat.lookFit ? {} : { form: 0, fit: 0, eyeRead: 0 }) };
    set(43, [tn.form || 0, tn.fit || 0, tn.rim || 0, tn.fitGain || 0]);
    set(44, [tn.sheen || 0, tn.eyeRead || 0, tn.warm || 0, tn.knee || 0]);
    set(45, [tn.relief || 0, tn.glow || 0, tn.shadeGain ?? 1, params.unshrink ?? 0.7]);
    set(98, [tn.dirFill || 0, tn.dirGain ?? 0.93, tn.dirAo ?? 1.3, tn.bodyGlow ?? 1]);
    set(99, [tn.tailT || 0, tn.streak || 0, tn.sat || 0, tn.gainB ?? 1]);
    {
      const mx = { ...MX, ...tn };
      set(
        100,
        Object.keys(MX).map((k) => mx[k]),
      );
      const b0 = B[0].head || B[0].tail,
        b1 = B[4].tail;
      set(108, [b0[0], b1[0], b0[1], tn.keyK ?? 1]);
      const m2 = { ...MX2, ...tn };
      set(
        109,
        Object.keys(MX2).map((k) => m2[k]),
      );
      set(112, [tn.underRim ?? 0, tn.legGlow ?? 0, tn.tailDir ?? 1, 0]);
    }
    set(10, [feat.eyes && eyesOK ? 1 : 0, feat.furshadow ? 1 : 0, feat.fur ? 1 : 0, tn.direct]);
    set(39, [tn.ambient, tn.wrap, tn.depth, tn.dark]);
    set(40, [tn.clump, tn.darkSpec, tn.contact, tn.fibre]);
    set(41, [tn.ear, dbg.gain ?? 1.7, params.minPx ?? 1, tn.fill]);
    uf[16 * 4 + 3] = tn.fillK;
    set(42, [tn.nose, tn.eye, tn.locks, tn.grain]);
    const pxm = r.height / (2 * Math.tan(f.cam.fovY / 2));
    set(18, [P.n, I.head ?? 0, pxm, { albedo: 1, light: 2, ao: 3, form: 4 }[dbg.mode] || 0]);
    LK?.uniforms(uf, 113, !dbg.light);
    FLEG.frame(uf);
    dev.queue.writeBuffer(ubo, 0, ub);
    const vp = f.viewProjNJ,
      W = r.width,
      H = r.height;
    let x0 = W,
      y0 = H,
      x1 = 0,
      y1 = 0,
      full = false;
    const proj = (c, rad) => {
      const w = vp[3] * c[0] + vp[7] * c[1] + vp[11] * c[2] + vp[15];
      if (w < -rad) return -1;
      const x = vp[0] * c[0] + vp[4] * c[1] + vp[8] * c[2] + vp[12],
        y = vp[1] * c[0] + vp[5] * c[1] + vp[9] * c[2] + vp[13];
      const ex = rad * f.projNJ[0] * 1.3,
        ey = rad * f.projNJ[5] * 1.3;
      if (Math.abs(x) - ex > w || Math.abs(y) - ey > w) return -1;
      if (w - rad < 0.1) full = true;
      else {
        const ax = ((x / w) * 0.5 + 0.5) * W,
          ay = (0.5 - (y / w) * 0.5) * H,
          e = (rad * pxm) / (w - rad);
        x0 = Math.min(x0, ax - e);
        x1 = Math.max(x1, ax + e);
        y0 = Math.min(y0, ay - e);
        y1 = Math.max(y1, ay + e);
      }
      return Math.max(w, 0.1);
    };
    const sel = [];
    let total = 0;
    for (const c of P.clusters) {
      const o = 16 * c.bone,
        cw = xp(m, o, c.c),
        z = proj(cw, c.r + 0.02);
      if (z < 0 || !feat.fur) continue;
      const ppm = pxm / z,
        wpx = c.width * ppm;
      let frac = feat.lod ? clamp(wpx / params.targetPx, params.minFrac, 1) : 1;
      if (feat.lod) frac *= clamp((c.len * ppm) / 10, 0.5, 1);
      let keep = 1;
      if (feat.viewlod) {
        const v = norm(xi(m, o, sub(f.cam.position, cw)));
        let a = 0,
          ws = 0;
        for (let k = 0; k < 26; k++) {
          const d = P.dirs[k],
            q = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
          if (q > 0.8) {
            const w = (q - 0.8) ** 2;
            a += w * c.vis[k];
            ws += w;
          }
        }
        keep = clamp(0.2 + params.cull * 1.6 * (a / ws), c.ear || c.face ? 0.5 : 0.2, 1);
      }
      if (c.ear && feat.lod) frac = Math.min(1, frac * 1.6);
      if (c.head && feat.lod) frac = Math.min(1, frac * (1 + (c.face ? 2 : 0.3) * clamp((ppm - 700) / 500, 0, 1)));
      frac = Math.max(0.02, frac * keep);
      total += frac * c.count;
      sel.push({ c, frac, keep, lenPx: c.len * ppm });
    }
    const budget = Math.min(cap, feat.lod ? params.maxBudget : cap),
      sc = total > budget ? budget / total : 1;
    proj(ctr, R);
    SL?.select(f, pxm, ctr, R, dbg.mode || dbg.light || dbg.rest || !feat.body || !feat.fur);
    let sm = 0;
    for (const q of sel) {
      q.M = !feat.lod || q.lenPx > (params.hiPx ?? 24) ? Mhi : q.lenPx > 7 ? Mmid : Mlo;
      const n = q.c.count * q.frac * sc;
      if (q.lenPx > (params.smoothPx ?? 70) && sm + n <= maxSmooth && feat.lod) {
        q.M = Mx;
        sm += n;
      }
    }
    let nj = 0,
      np = 0;
    const draws = [];
    SP?.reset();
    stats.strands = 0;
    const emit = (src, nf, nmax, M, K, scale, hq) => {
      if (SP && !SP.fits(M, K, K !== P.K || src >= P.nc)) nj = SP.start(nj);
      const n = Math.min(nmax, Math.ceil(nf));
      const band = nf < nmax ? nf * 0.25 : 0,
        end = nf;
      for (let i = 0; i < n; i += 64) {
        const k = Math.min(64, n - i),
          o = nj * 8;
        ju[o] = src + i;
        ju[o + 1] = k;
        ju[o + 2] = np + i * M;
        ju[o + 3] = M | (K << 8) | (hq << 16);
        jf[o + 4] = scale * (band ? 1 / 0.875 : 1);
        jf[o + 5] = i;
        jf[o + 6] = band ? end - band : n + 10;
        jf[o + 7] = band ? end : n + 11;
        nj++;
      }
      np += n * M;
      return n;
    };
    for (const M of levels) {
      const st = np;
      let n = 0;
      for (const q of sel)
        if (q.M === M) {
          const c = q.c,
            nf = Math.min(c.count, Math.max(4, c.count * q.frac * sc));
          const u = (nf / c.count) * 32,
            i = Math.min(31, Math.floor(u)),
            cov = c.cum[i] + (c.cum[i + 1] - c.cum[i]) * (u - i);
          const scale = clamp(Math.pow(1 / Math.max(cov, 0.01), params.comp ?? 0.9), 1, 8);
          const e = emit(c.start, nf, c.count, M, P.K, scale, M === Mhi && q.lenPx > 60 ? 1 : 0);
          n += e;
          stats.strands += e;
        }
      if (M === Mw && P.nw && feat.whiskers) n += emit(P.wStart, P.nw, P.nw, M, P.KW, 1, 0);
      if (n) draws.push({ M, st, n });
    }
    if (nj) dev.queue.writeBuffer(jobB, 0, jb, 0, nj * 32);
    if (full) {
      x0 = 0;
      y0 = 0;
      x1 = W;
      y1 = H;
    }
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(W, Math.ceil(x1));
    y1 = Math.min(H, Math.ceil(y1));
    fr = { nj, draws, ctr, R, rect: x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null };
  }
  const mesh = (pass, p, g, g2 = gU) => {
    pass.setPipeline(p);
    pass.setBindGroup(2, g2);
    pass.setBindGroup(3, g);
    pass.setIndexBuffer(idxB, 'uint32');
    pass.drawIndexed(P.index.length);
  };
  const setFeature = (k, on) => {
    if (k in feat) {
      feat[k] = !!on;
      return true;
    }
    return false;
  };
  const hbx = P.headBox,
    hcen = hbx.lo.map((v, k) => (v + hbx.hi[k]) / 2);
  const eyeMid = eyesOK
    ? [0, 1, 2].map((k) => spec.eyes.reduce((a, e) => a + e.center[k] + e.gaze[k] * e.radius, 0) / spec.eyes.length)
    : spec.marks.head;
  const heroRef = (world.fox.hero = {
    boneCount: NB,
    bones: B.map((b) => b.name),
    state,
    joints,
    boneMatrices: (t) => mats(t).slice(),
    headFrame: (t) => {
      const m = mats(t);
      return {
        center: xp(m, hb, hcen),
        eye: xp(m, hb, eyeMid),
        height: hbx.hi[1] - hbx.lo[1] + 0.02,
        length: hbx.hi[0] - hbx.lo[0],
      };
    },
    extent: P.bounds.hi.map((v, k) => v - P.bounds.lo[k]),
    coatContact: contact.C,
    prepareContact: contact.prepare,
    features: Object.keys(feat),
    setFeature,
    params,
    stats,
    debugView: (o) => {
      dbg = o || {};
    },
  });
  (world.tunables ||= {}).hero = world.fox.hero;
  console.log('[hero]', JSON.stringify(stats));
  return {
    name: 'fox',
    hero: true,
    order: 10,
    update,
    resize,
    params,
    stats,
    features: {
      ...Object.fromEntries(Object.keys(feat).map((k) => [k, (on) => setFeature(k, on)])),
      coatFit: (on) => {
        params.tune.fit = on ? (ctx.options.hero?.tune?.fit ?? SCENE_TUNE.fit) : 0;
      },
    },
    encodePre(enc) {
      if (!heroRef.ownIdle?.()) stand.encode(enc);
      const c = enc.beginComputePass();
      c.setPipeline(pSkin);
      c.setBindGroup(0, r.frameBGNoShadow);
      c.setBindGroup(1, r.emptyBG);
      c.setBindGroup(2, gU);
      c.setBindGroup(3, gSkin);
      c.dispatchWorkgroups(Math.ceil(P.n / 64));
      c.end();
    },
    drawShadow(pass, ci) {
      if (!feat.body && !feat.fur) return;
      const m = r.cascades.mats[ci],
        c = fr.ctr,
        sx = Math.hypot(m[0], m[4], m[8]);
      const x = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12],
        y = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13];
      if (Math.abs(x) > 1 + fr.R * sx || Math.abs(y) > 1 + fr.R * sx || ci > 2) return;
      mesh(pass, pCast, gSh);
      if (feat.fur && feat.furcast && castN >= 1024 && ci < 2) {
        pass.setPipeline(pCastF);
        pass.setBindGroup(3, gCast);
        pass.draw(6144, castN >> 10);
      }
    },
    encodeSplats(enc) {
      if (!fr.rect || (!feat.body && !feat.fur)) return;
      let c = enc.beginComputePass();
      c.setPipeline(pWv);
      c.setBindGroup(0, r.frameBG);
      c.setBindGroup(1, r.emptyBG);
      c.setBindGroup(2, gU);
      c.setBindGroup(3, gWv);
      c.dispatchWorkgroups(8, 8);
      c.end();
      let p = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: bodyT, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, r.frameBGNoShadow);
      p.setBindGroup(1, r.shadowPassBGs[0]);
      if (feat.furshadow) mesh(p, pBodySh, gSh);
      p.end();
      if (fr.nj) {
        c = enc.beginComputePass();
        c.setBindGroup(0, r.frameBG);
        c.setBindGroup(1, r.emptyBG);
        c.setBindGroup(2, gL);
        if (SP) SP.encode(c, pStr, gStr, fr.nj);
        else {
          c.setPipeline(pStr);
          c.setBindGroup(3, gStr);
          c.dispatchWorkgroups(fr.nj);
        }
        if (SL?.on) SL.encode(c);
        c.end();
      }
      p = enc.beginRenderPass({
        colorAttachments: [T.c, T.a].map((view) => ({
          view,
          clearValue: [0, 0, 0, 0],
          loadOp: 'clear',
          storeOp: 'store',
        })),
        depthStencilAttachment: { view: T.d, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setScissorRect(...fr.rect);
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(1, r.emptyBG);
      p.setPipeline(pSeed);
      p.setBindGroup(2, T.gS);
      p.draw(3);
      if (feat.body) {
        if (fr.nj && SL?.on) SL.draw(p, pBody, gL, gBody);
        else mesh(p, pBody, gBody, gL);
      }
      for (const d of fr.draws) {
        p.setPipeline(LV[d.M].p);
        p.setBindGroup(2, gU);
        p.setBindGroup(3, gFur);
        p.setIndexBuffer(LV[d.M].ib, 'uint32');
        p.drawIndexed(Math.min(CH, d.n) * (d.M - 1) * 6, 1, 0, 0, d.st);
      }
      p.end();
      enc.copyTextureToTexture(
        { texture: r.hdr, origin: fr.rect.slice(0, 2) },
        { texture: T.s, origin: fr.rect.slice(0, 2) },
        fr.rect.slice(2),
      );
      p = enc.beginRenderPass({
        colorAttachments: ['hdr', 'vel', 'normal'].map((k) => ({ view: r.views[k], loadOp: 'load', storeOp: 'store' })),
        depthStencilAttachment: { view: r.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setScissorRect(...fr.rect);
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(1, r.emptyBG);
      p.setPipeline(
        r.soloHero
          ? (pSolo ||= dev.createRenderPipeline({
              layout: r.pipelineLayout([Lres]),
              vertex: { module: fvMod, entryPoint: 'vf' },
              fragment: {
                module: shader(dev, resolveWGSL, 'res'),
                entryPoint: 'fs',
                constants: { SOLO: 1 },
                targets: [{ format: 'rgba16float' }, { format: 'rg16float' }, { format: 'rgba16float' }],
              },
              depthStencil: { ...ds, depthCompare: 'always' },
            }))
          : pRes,
      );
      p.setBindGroup(2, T.gR);
      p.draw(3);
      p.end();
    },
    dispose() {
      if (T) for (const t of T.all) t.destroy();
    },
  };
}

import { deferAsync, deferLoad } from '../../engine/compile.js';
