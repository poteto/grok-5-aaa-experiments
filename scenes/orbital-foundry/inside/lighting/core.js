import { spent as __spent, bytesOf as __bytesOf } from '../join-trim/spent.js';

import { intake, arrange } from './layout.js';
import { SOLVE, PACK, NS } from './solve.js';
import { traceCode, shadeCode, filterCode, MAXLIVE } from './live.js';
import { METER, MW, MH } from './meter.js';
import { GLOWF, packGlow } from './work.js';
import { YARDF } from './yardlight.js';
import { tierLights, reachOf, holdLamps } from './steady.js';
import { CLEAN, packClean, NCLEAN } from './clean.js';
import { grabSource, rawModule, groupUniforms, pipeSource } from '../lib/gpuwatch.js';
import { createEnv, precompileEnv } from './env.js';
import { openBake, seeSkies } from './baked.js';
import * as giSave from './gi/save/engine.js';
import { createGi, giShade } from './gi/in-a/index.js';
import { lampsFromFixtures, packLights, groupEmitters, groupOf, luminance } from './lamps.js';
const BU = GPUBufferUsage,
  TU = GPUTextureUsage;

const RANKS = new Map();
const rankOf = (id) => {
  let h = RANKS.get(id);
  if (h === undefined) {
    h = 7;
    for (const ch of String(id)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    h = (h % 65521) + 1;
    if (RANKS.size > 4000) RANKS.clear();
    RANKS.set(id, h);
  }
  return h;
};
export const LOOK = {
  sky: 1,
  bounce: 1,
  lamps: 1,
  resp: 1,
  respMelt: 1,
  respWeld: 1,
  reflCut: 0.55,
  refl: 1,
  rays: 2,
  reach: 3000,
  roughRay: 1,
  ao: 1.6,
  aoRad: 60,
  rough: 1,
  spec: 1,
  lift: 0.4,
  div: 0,
  texels: 42000,
  ind: 1,
  indSat: 1,
  shape: 0,
  contrast: 1,
  pivot: 0.08,
  specSky: 1,
  specBounce: 1,
  sheen: 1,
  sunGain: 1,
  rake: 0,
  leak: 0,
  cap: 0,
  wrap: 0.4,
  spill: 0.5,
  spillReach: 5,
  spillSize: 0.8,
  bypass: 0.3,
  spillFloor: 0.15,
  liveMetal: 0.3,
  weldFall: 0,
  reflEmit: 40,
  meltFall: 0,
  cool: 0,
  warm: 0,
  meltK: 1,
  weldK: 1,
  back: 1,
  backSpec: 1,
  glow: 0,
  sharp: 4,
  quality: [16, 24, 48],
  entries: 70000,
  debug: 0,
  ...CLEAN,
};
function gpuKit(device) {
  const all = [];
  const buf = (d, k) => {
    const size = typeof d === 'number' ? d : d.byteLength;
    const b = device.createBuffer({
      size: Math.max(16, Math.ceil(size / 16) * 16),
      usage: (k === 'u' ? BU.UNIFORM : BU.STORAGE) | BU.COPY_DST | BU.COPY_SRC,
    });
    if (typeof d !== 'number' && d.byteLength) device.queue.writeBuffer(b, 0, d);
    all.push(b);
    return b;
  };
  const build = async (e, layout, m, code) => {
    try {
      return await device.createComputePipelineAsync({ label: e, layout, compute: { module: m, entryPoint: e } });
    } catch (x) {
      const err = (await m.getCompilationInfo()).messages.filter((y) => y.type === 'error'),
        L = code.split('\n');
      throw new Error(
        e +
          ': ' +
          (err.length
            ? err
                .slice(0, 6)
                .map((y) => `${y.lineNum}: ${y.message} | ${L[y.lineNum - 1]}`)
                .join('\n')
            : x.message),
      );
    }
  };
  const mod = (code, label) => device.createShaderModule({ code, label });
  const pipe = (code, e, mods = {}) => build(e, 'auto', (mods[code] ||= mod(code, e)), code);
  const res = (r) => (r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r);
  const bind = (p, list, layout) =>
    list instanceof GPUBindGroup
      ? list
      : device.createBindGroup({
          layout: layout || p.getBindGroupLayout(0),
          entries: list.map(([binding, r]) => ({ binding, resource: res(r) })),
        });
  return { buf, mod, pipe, bind, all, build };
}
const UN = 8 * 8 + 4 * 8 + 64 + 16;
const UO = { cnt: 64, sun: 68, sunC: 72, job: 76, g0: 80, g1: 84, grid: 88, gridD: 92, grp: 96, pr: 160 };
/*                                                                                                             */
export const SOLVE_KERNELS = ['place', 'direct', 'gather', 'smooth_'];

function bakeKernels(gpu) {
  const mods = {};
  return {
    kern: Object.fromEntries(SOLVE_KERNELS.map((k) => [k, gpu.pipe(SOLVE, k, mods)])),
    kPack: gpu.pipe(PACK, 'pack_'),
  };
}
function kernels(device, gpu, host, nSuns = 0, sky = false, defer = false) {
  const { kern, kPack } = defer ? { kern: {} } : bakeKernels(gpu);
  const kM = defer ? null : gpu.pipe(METER, 'meter'),
    once = [kPack, kM].filter(Boolean);
  if (!host) {
    const pending = [
      ...Object.values(kern),
      ...once,
      gpu.pipe(filterCode, 'filter_'),
      ...(defer ? [] : precompileEnv(gpu)),
    ];
    pending.forEach((p) => p.catch(() => {}));
    return { pending };
  }
  const traceC = (host.giSave && giSave.leanTrace(traceCode(host.trace))) || traceCode(host.trace),
    shadeC = giShade(shadeCode(host.shade, host.hooks).replace('HOST_SKY', host.sky || ''), device, gpu);
  const hostLayout = (entries) => device.createBindGroupLayout({ entries });
  const ent = (binding, x) => ({ binding, visibility: 4, ...x });
  const envE = [ent(6, { texture: { viewDimension: '2d-array' } }), ent(7, { sampler: {} })],
    uniE = [ent(0, { buffer: {} }), ent(1, { buffer: {} })];
  const RO = { buffer: { type: 'read-only-storage' } },
    WO = { storageTexture: { format: 'rgba16float' } },
    TX = { texture: { sampleType: 'unfilterable-float' } };
  const layT = hostLayout([
    ...uniE,
    ent(2, RO),
    ent(3, RO),
    ent(4, RO),
    ent(5, RO),
    ...envE,
    ent(8, WO),
    ent(9, WO),
    ent(10, WO),
    ent(11, RO),
    ...host.traceEntries,
  ]);
  const layS = hostLayout([...uniE, ...envE, ent(8, TX), ent(9, TX), ent(10, TX), ent(11, WO), ...host.shadeEntries]);
  const got = {};
  const mk = (c, e, l, extra = []) => {
    const lay = device.createPipelineLayout({ bindGroupLayouts: [l, ...extra] });
    const [m, fin] = nSuns ? grabSource(() => gpu.mod(c, e)) : [gpu.mod(c, e), null];
    got[e] = fin;
    return gpu.build(e, lay, m, c);
  };
  const kT = mk(traceC, 'trace_', layT),
    kS = mk(shadeC, 'shade_', layS, host.skyGroupLayout ? [host.skyGroupLayout] : []);
  const kF = gpu.pipe(filterCode, 'filter_');
  const envP = nSuns ? createEnv(device, nSuns, gpu, sky, defer) : null;
  const pending = [...Object.values(kern), ...once, kT, kS, kF, ...(envP ? [envP] : [])];
  pending.forEach((p) => p.catch(() => {}));
  const again = (c, e, lay) =>
    device.createComputePipelineAsync({
      label: e,
      layout:
        lay ||
        device.createPipelineLayout({
          bindGroupLayouts: e === 'trace_' ? [layT] : [layS, ...(host.skyGroupLayout ? [host.skyGroupLayout] : [])],
        }),
      compute: { module: rawModule(device, { code: c, label: e }), entryPoint: e },
    });
  return {
    kern,
    kPack,
    kM,
    kT,
    kS,
    kF,
    envP,
    layT,
    layS,
    pending,
    sources: got.shade_ ? { trace: got.trace_, shade: got.shade_ } : null,
    again,
  };
}
export const precompileKernels = (device, host, defer = false) =>
  Promise.allSettled(kernels(device, gpuKit(device), host, 0, false, defer).pending);
export const precompileBake = (device) => {
  const gpu = gpuKit(device),
    { kern, kPack } = bakeKernels(gpu);
  return Promise.allSettled([...Object.values(kern), kPack, gpu.pipe(METER, 'meter'), ...precompileEnv(gpu)]);
};
/*
desc = {
  solids?: Uint32Array, count, materials, meshes?: [...], bounds?,
  regions: [{center, half, cell}],         finest first; derived from focus if absent
  focus: [{center, radius}],
  suns: [{dir, color, envTint?}],           color = irradiance in host units
  env: {sky} | {code, layout, group, prepare(i)},
  lamps?: [{pos,end?,color,radius,range,dir?,cone?}], fixtures?: options|false,
  emitters?: t => [light], span: [t0,t1], sunScale: 6, look: {}
}
host = { trace: wgsl, shade: wgsl, traceBind: (gb)=>[[b,r]], shadeBind, skyGroupLayout?, sky?: 'statement', after? }
*/
export async function createLighting(device, desc, host) {
  const T = {};
  let t0 = performance.now();
  const mark = (k) => {
    const n = performance.now();
    T[k] = Math.round(n - t0);
    t0 = n;
  };
  const look = { ...LOOK, ...desc.look },
    S = desc.sunScale || 6,
    gpu = gpuKit(device);
  const giS = !!desc.giSave && !desc.keep && !!desc.env?.sky && !!giSave.leanTrace(traceCode(host.trace));
  host.giSave = giS;
  if (giS) desc.bake = true;
  if (giS) desc.ahead = async () => giSave.emptyLayout(desc, intake, arrange);
  const bk = giS ? giSave.emptyBake(desc, MW, MH, openBake(desc, look)) : openBake(desc, look);
  const K0 = kernels(device, gpu, host, desc.suns.length, desc.env?.sky, !!bk && !bk.recording),
    { kT, kS, kF, envP, layT, layS } = K0;
  let { kern, kPack, kM } = K0;
  const meterK = () => (kM ||= gpu.pipe(METER, 'meter'));
  const skies =
    bk && !bk.recording && desc.flow && desc.env?.sky
      ? seeSkies(device, { ...desc.env, suns: desc.suns }, desc.suns.length)
      : null;
  const pre = desc.ahead && (await desc.ahead());
  if (desc.ahead) mark('layoutWait');
  const G = pre ? pre.G : intake(desc);
  const { bvh, focus, levels, C } = pre || arrange(G, desc, look.entries, mark);
  if (desc.keepIn && C.probes[1] && !C.kept) {
    C.kept = true;
    const { r, y0, y1 } = desc.keepIn,
      P = C.probes[1],
      n = P.dim[0] * P.dim[1] * P.dim[2] * 6,
      E = C.entries;
    for (let i = C.nEntries - n; i < C.nEntries; i++) {
      const o = i * 12;
      let x = E[o],
        y = Math.min(y1, Math.max(y0, E[o + 1])),
        z = E[o + 2];
      const d = Math.hypot(x, z);
      if (d > r) {
        x *= r / d;
        z *= r / d;
      }
      E[o] = E[o + 8] = x;
      E[o + 1] = E[o + 9] = y;
      E[o + 2] = E[o + 10] = z;
    }
  }
  if (desc.late) {
    Object.assign(desc, await desc.late());
    mark('lateWait');
  }
  const lamps = [
    ...(desc.lamps || []),
    ...(desc.fixtures === false ? [] : lampsFromFixtures(G.fixtures, { sun: S, focus, ...desc.fixtures })),
  ].slice(0, 1024);
  const span = desc.span || [0, 10];
  const groups = desc.emitters ? groupEmitters(desc.emitters, span[0], span[1], desc.groups || {}) : [];
  const emitScale = desc.emitBounce ?? 1;
  const aux = new Float32Array((lamps.length + 16 + G.emit.length + 1) * 16);
  packLights(lamps, aux, 0);
  packLights(groups, aux, lamps.length * 16);
  const chan = (g) => (g.kind === 'melt' || g.line ? 0 : 1);
  groups.forEach((g, i) => {
    if (chan(g)) aux[(lamps.length + i) * 16 + 10] = -1;
  });
  const chans = [0, 1].map((c) => {
    const G2 = groups.filter((g) => chan(g) === c),
      m = G2.reduce((s, g) => s + g.mean, 0);
    return { c, m, hue: [0, 1, 2].map((k) => G2.reduce((s, g) => s + g.hue[k] * g.mean, 0) / (m || 1)) };
  });
  const setCh = (u, acc, look = self.look, at = null) =>
    chans.forEach((h) => {
      let now = 0,
        m = 0;
      const hue = [0, 0, 0];
      groups.forEach((g, i) => {
        if (chan(g) !== h.c) return;
        let w = 1;
        if (at) {
          const d =
            Math.max(
              0,
              Math.hypot(g.pos[0] - at.center[0], g.pos[1] - at.center[1], g.pos[2] - at.center[2]) -
                at.radius -
                g.range * 0.5,
            ) /
            (g.range + at.radius);
          w = 1 / (1 + d * d * d * d * 4) + 1e-6;
        }
        now += acc[i] * w;
        m += g.mean * w;
        for (let k = 0; k < 3; k++) hue[k] += g.hue[k] * g.mean * w;
      });
      const g = Math.min(at ? 2 : 3, now / (m || 1)) * look.resp * (h.c ? look.respWeld : look.respMelt);
      u.set([...hue.map((v) => (v / (m || 1)) * g), 0], UO.grp + h.c * 4);
    });
  const gained = (L, look) => {
    if (look.lampK !== 1 && look.clean > 0)
      L = L.map((l) =>
        !l.work && (l.kind === 'lamp' || l.kind === 'practical')
          ? { ...l, color: l.color.map((v) => v * look.lampK) }
          : l,
      );
    if (look.meltK !== 1 || look.weldK !== 1)
      L = L.map((l) => {
        const k = l.work ? 1 : l.kind === 'melt' ? look.meltK : l.kind === 'weld' ? look.weldK : 1;
        return k === 1 ? l : { ...l, color: l.color.map((v) => v * k) };
      });
    return L;
  };
  G.emit.forEach((e, i) =>
    aux.set(
      e.map((v) => v * emitScale),
      (lamps.length + 16) * 16 + i * 4,
    ),
  );
  const em = new Float32Array(Math.max(1, G.emit.length) * 4);
  G.emit.forEach((e, i) => em.set(e, i * 4));
  const bN = gpu.buf(bvh.nodes),
    bP = gpu.buf(bvh.prims),
    bTab = gpu.buf(C.table.subarray(0, C.cap * 2)),
    bTabF = gpu.buf(C.table),
    bEnt = gpu.buf(C.entries),
    bAux = gpu.buf(aux),
    bEm = gpu.buf(em);
  const base = new ArrayBuffer(UN * 4),
    bf32 = new Float32Array(base),
    bu32 = new Uint32Array(base);
  const putL = (o, l, w = 0) => {
    bf32.set([...l.min, l.cell], o);
    bu32.set([...l.dim, w], o + 4);
  };
  levels.forEach((l, i) => putL(i * 8, l));
  C.probes.slice(0, 2).forEach((l, i) => putL(UO.pr + i * 8, l, l.off));
  bu32.set([levels.length, C.cap - 1, C.nEntries, lamps.length], UO.cnt);
  bf32.set([look.sky, look.bounce, look.lamps, look.resp], UO.g0);
  const ltUscale = levels[0].cell;
  bf32.set([levels[0].cell * 0.025, 0, 0, S * 0.0008], UO.g1);
  const sunU = (s, si) => {
    bf32.set([...s.dir, si], UO.sun);
    bf32[UO.g0] = s.skyGain ? s.skyGain * look.sky : look.sky;
    bf32.set([...s.color, s.envGain ?? 1], UO.sunC);
  };
  const env = await envP;
  if (bk) {
    const given = desc.suns.map((s, i) => (sunU(s, i), base.slice(0)));
    const { sky, bounce, lamps: lg, resp, skyLevel, skyAdapt, skyMin, skyMax, quality, smooth, reuse } = look;
    bk.geometry(G, desc);
    bk.inputs([
      bvh.nodes,
      bvh.prims,
      C.table,
      C.entries,
      aux,
      ...given,
      {
        sched: desc.suns.map((s) => s.quality || quality),
        smooth: smooth ?? 2,
        reuse: reuse !== false,
        groups: groups.length,
        nCells: C.nCells,
        sky: [sky, bounce, lg, resp, skyLevel, skyAdapt, skyMin, skyMax],
        tint: desc.suns.map((s) => s.envTint || 0),
        extra: desc.bakeKey ?? 0,
      },
    ]);
  }
  if (skies) {
    bk.seen(skies);
    desc.env.prepare?.(desc.suns.length - 1);
  } else if (bk)
    desc.suns.forEach((s, i) => {
      const e = desc.env.prepare?.(i) || desc.env.sky.updateEnvironment(s.dir);
      bk.seeSky(device, e);
    });
  const hit = !!bk && (await bk.match(Math.max(1, C.nCells) * 48, 48));
  if (giS) await bk.fill(env);
  if (hit) env.restore(bk.env());
  else if (bk && !kPack) {
    ({ kern, kPack } = bakeKernels(gpu));
    meterK().catch(() => {});
    [...Object.values(kern), kPack].forEach((p) => p.catch(() => {}));
  }
  if (!hit)
    for (const [i, s] of desc.suns.entries()) {
      if (desc.env.sky) await env.fromSky(i, desc.env.sky, s.dir, s.envTint, desc.env.prepare?.(i), s.shot);
      else {
        desc.env.prepare?.(i);
        await env.fromCode(i, desc.env.code, desc.env.layout, desc.env.group, s.envTint);
      }
    }
  const envM = [],
    measured = hit ? bk.envM() : await Promise.all(desc.suns.map((_, i) => env.measure(i)));
  for (const [i, s] of desc.suns.entries()) {
    const m = measured[i];
    envM.push(m);
    if (look.skyLevel && m.level > 0) {
      const want = (look.skyLevel * S) / Math.PI / (m.level * (s.envGain ?? 1));
      s.skyGain = Math.min(look.skyMax ?? 8, Math.max(look.skyMin ?? 0.5, Math.pow(want, look.skyAdapt ?? 1)));
    }
  }
  for (const k in kern) kern[k] = await kern[k];
  const pack = hit ? null : await kPack;
  mark('compileWait');
  const bytes = Math.max(1, C.nEntries) * NS * 16;
  let A = hit ? null : gpu.buf(bytes),
    B = hit ? null : gpu.buf(bytes);
  const copy = (x, y) => {
    const e = device.createCommandEncoder();
    e.copyBufferToBuffer(x, 0, y, 0, x.size);
    device.queue.submit([e.finish()]);
  };
  const U = gpu.buf(UN * 4, 'u');
  let rays = 0;
  const suns = [],
    nS = desc.suns.length,
    nSm = look.smooth ?? 2;
  const sched = (s) => s.quality || look.quality;
  const reuse = !hit && look.reuse !== false && C.nEntries > 0 && (nS > 1 || nSm > 1);
  const together =
    reuse &&
    nS > 1 &&
    C.nEntries < 4e6 &&
    desc.suns.every((s) => String(sched(s)) === String(sched(desc.suns[0]))) &&
    device.limits.maxStorageBufferBindingSize >= 96 << 20 &&
    device.limits.maxBufferSize >= 96 << 20;
  const chunkOf = (n) => Math.max(8192, Math.floor(3e6 / n / 64) * 64);
  const visAt = together
      ? 6 * Math.max(0, ...sched(desc.suns[0]).map((n) => Math.min(C.nEntries, chunkOf(n)) * Math.min(n, 256)))
      : 0,
    memo = gpu.buf(reuse ? (visAt + C.nEntries) * 4 : 16);
  const base0 = [];
  for (const [si, s] of desc.suns.entries()) {
    sunU(s, si);
    if (hit) {
      const u = base.slice(0);
      suns.push({ ...s, cells: gpu.buf(bk.cells(si)), solved: null, u, ub: gpu.buf(u, 'u') });
      rays = bk.info().rays;
      continue;
    }
    let a = si && together ? gpu.buf(bytes) : A,
      b = si && together ? gpu.buf(bytes) : B;
    base0.push({ s, si, a, b, u: base.slice(0) });
  }
  const bytesOf = new Uint8Array(base);
  let seen = false;
  const step = async (list, k, n, seed, chunk, shared) => {
    const bgs = list.map((q) =>
      gpu.bind(
        kern[k],
        [
          [0, bN],
          [1, bP],
          [2, U],
          [3, bEnt],
          [4, q.a],
          [5, q.b],
          [6, bTabF],
          [7, bAux],
          [8, env.view],
          [9, env.smp],
          [10, memo],
        ].filter(([b]) => USE[k].includes(b)),
      ),
    );
    for (let i = 0; i < C.nEntries; i += chunk) {
      const c = Math.min(chunk, C.nEntries - i),
        w = Math.ceil(c / 64);
      list.forEach((q, j) => {
        bytesOf.set(new Uint8Array(q.u));
        bu32.set([i, c, n, seed], UO.job);
        const mode = k === 'smooth_' ? (!reuse ? 0 : seen ? 2 : 1) : k === 'gather' && shared ? (j ? 2 : 1) : 0;
        bu32[UO.gridD] = mode;
        bu32[UO.gridD + 1] = k === 'smooth_' ? visAt : i;
        device.queue.writeBuffer(U, 0, base);
        const e = device.createCommandEncoder(),
          cp = e.beginComputePass();
        cp.setPipeline(kern[k]);
        cp.setBindGroup(0, bgs[j]);
        cp.dispatchWorkgroups(Math.min(w, 1024), Math.ceil(w / 1024));
        cp.end();
        device.queue.submit([e.finish()]);
      });
    }
    if (k === 'smooth_') seen = true;
    await device.queue.onSubmittedWorkDone();
    for (const q of list) [q.a, q.b] = [q.b, q.a];
  };
  const P0 = nS > 1 && !hit && !together ? gpu.buf(bytes) : null;
  const finish = (q) => {
    bytesOf.set(new Uint8Array(q.u));
    const cells = gpu.buf(Math.max(1, C.nCells) * 48);
    let solved = null;
    if (desc.keep) {
      solved = gpu.buf(bytes);
      copy(q.a, solved);
    }
    bu32.set([0, C.nCells, 0, 0], UO.job);
    device.queue.writeBuffer(U, 0, base);
    const e = device.createCommandEncoder(),
      cp = e.beginComputePass();
    cp.setPipeline(pack);
    cp.setBindGroup(
      0,
      gpu.bind(pack, [
        [0, U],
        [1, q.a],
        [2, bTabF],
        [3, cells],
      ]),
    );
    const w = Math.ceil(C.nCells / 64);
    cp.dispatchWorkgroups(Math.min(w, 1024), Math.ceil(w / 1024));
    cp.end();
    device.queue.submit([e.finish()]);
    suns.push({ ...q.s, cells, solved, u: q.u, ub: gpu.buf(q.u, 'u') });
    A = q.a;
    B = q.b;
  };
  for (const list of hit ? [] : together ? [base0] : base0.map((q) => [q])) {
    if (!together) {
      list[0].a = A;
      list[0].b = B;
    }
    const f0 = list[0];
    if (f0.si && P0) copy(P0, f0.a);
    else {
      await step([f0], 'place', 0, 0, 32768);
      if (P0) copy(f0.a, P0);
    }
    for (const q of list.slice(1)) copy(f0.a, q.a);
    await step(list, 'direct', 0, groups.length, lamps.length > 200 ? 16384 : 32768);
    for (const [j, n] of sched(f0.s).entries()) {
      await step(list, 'gather', n, j + 1, chunkOf(n), list.length > 1);
      rays += n * C.nEntries * list.length;
    }
    for (let k = 0; k < nSm; k++) await step(list, 'smooth_', 0, 0, 16384);
    list.forEach(finish);
  }
  if (!(hit && desc.flow)) await device.queue.onSubmittedWorkDone();
  const readback = async (b, n = b.size) => {
    const r = device.createBuffer({ size: n, usage: BU.MAP_READ | BU.COPY_DST }),
      e = device.createCommandEncoder();
    e.copyBufferToBuffer(b, 0, r, 0, n);
    device.queue.submit([e.finish()]);
    await r.mapAsync(1);
    const o = r.getMappedRange().slice(0);
    r.destroy();
    return o;
  };
  let stats = hit && desc.debug ? bk.info().stats : null;
  if (!hit && (desc.debug || bk?.recording)) {
    const v = new Float32Array(await readback(A));
    let n = 0;
    const m = [0, 0, 0, 0, 0, 0];
    const s = desc.suns[desc.suns.length - 1],
      sl = luminance(s.color);
    for (let i = 0; i < C.nEntries; i++) {
      const o = i * 20;
      if (C.entries[i * 12 + 11] < 0 || !v[o + 3]) continue;
      n++;
      m[0] += v[o + 4] + v[o + 5];
      m[1] += v[o + 7];
      m[2] += v[o + 8] + v[o + 9];
      m[3] += (v[o + 12] + v[o + 13]) * sl;
      m[4] += (v[o + 15] * sl) / Math.PI;
      m[5] += v[o + 18] + v[o + 19];
    }
    const [sky, open, lamp, bounce, direct, resp] = m.map(
      (x, i) => +(x / n / ([0, 2, 3].includes(i) ? 2 : 1)).toPrecision(3),
    );
    stats = { valid: n, sky, open, lamp, bounce, direct, resp };
  }
  if (bk?.recording) await bk.record({ env, envM, suns, info: { rays, stats }, readback });
  A?.destroy();
  B?.destroy();
  memo.destroy();
  if (together)
    for (const q of base0) {
      q.a.destroy();
      q.b.destroy();
    }
  bEnt.destroy();
  if (!desc.keep) bTabF.destroy();
  bAux.destroy();
  U.destroy();
  mark('solve');
  const pT = await kT,
    pS = await kS,
    pF = await kF;
  mark('liveWait');
  let GI = null;
  try {
    GI = await createGi(device, desc, host, gpu, layS);
  } catch (e) {
    console.error('gi in-a failed: ' + (e.stack || e));
    if (globalThis.__cfg?.strict) throw e;
  }
  const FO = 36 + 56;
  const F = new Float32Array(FO + MAXLIVE * 20 + NCLEAN + GLOWF + YARDF),
    fb = gpu.buf(F.byteLength, 'u');
  let cur = 0,
    RT = null;
  const V = desc.variants
    ? desc.variants.map((i, set) => ({ ...suns[i], set, cells: suns[i].cells, u: suns[i].u, ub: suns[i].ub }))
    : suns;
  let dry = null,
    lastU = null,
    lastF = null,
    picked = false,
    g1now = null;
  const ASK = {};
  const others = (g1) => {
    const g0 = RT?.gS?.[cur];
    if (!g0) return null;
    let o = RT.o[cur];
    if (!o || o.g1 !== g1) {
      const m = new Map();
      for (const [k, v] of groupUniforms(g0)) if (k > 1) m.set('0.' + k, v);
      for (const [k, v] of groupUniforms(g1)) m.set('1.' + k, v);
      o = RT.o[cur] = { g1, m };
    }
    return o.m;
  };
  let ask = null,
    sub = null;
  const runs = (p, g, w, h, g1) => {
    if (self.pass === ownPass) return p;
    const a = (ask = { n: 0, p: null });
    try {
      self.pass(ASK, p, g, w, h, g1);
    } catch {
      a.n = 0;
    } finally {
      ask = null;
    }
    return a.n === 1 && a.g === g && a.w === w && a.h === h && (a.g1 || null) === (g1 || null) ? a.p : null;
  };
  const of = (p, e) => {
    const k = pipeSource(p);
    return k && k.entry === e ? k.code : p === pS ? K0.sources?.shade : p === pT ? K0.sources?.trace : null;
  };
  function ownPass(enc, p, g, w, h, g1) {
    if (ask && enc === ASK) {
      ask.n++;
      ask.p = p;
      ask.g = g;
      ask.w = w;
      ask.h = h;
      ask.g1 = g1;
      return;
    }
    if (sub) {
      const s = sub;
      sub = null;
      if (g === s.g && w === s.w && h === s.h && (g1 || null) === (s.g1 || null))
        p = s.K.pick(lastF, lastU, F, s.which, s.which === 'shade' ? others(g1now) : undefined, p) || p;
    }
    const c = enc.beginComputePass();
    c.setPipeline(p);
    c.setBindGroup(0, g);
    if (g1) c.setBindGroup(1, g1);
    c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    c.end();
  }
  const self = {
    shotKernels: null,
    sources: K0.sources && { shade: of(pS, 'shade_'), trace: of(pT, 'trace_') },
    /*                                                           */
    sourceOf: (p, e) => of(p, e) || null,
    /*
     */
    probe(run, wide = 0, fill) {
      const keep = [RT, cur, lastU, lastF];
      dry = { wide };
      lastU = null;
      const was = fill === undefined ? null : F.slice();
      if (was) F.fill(fill);
      if (!RT) {
        const w = 1920,
          h = 1080;
        RT = { w, h, div: look.div || Math.max(3, Math.round(Math.sqrt((w * h) / (look.texels || 90000)))) };
      }
      try {
        run();
        if (!lastU) throw new Error('no uniforms');
        const X = new Map();
        for (const [k, v] of others(g1now) || []) if (v.r.ok && v.r.n) X.set(k, v.u.slice());
        return {
          U: lastU.slice(),
          F: F.slice(),
          X,
          drawn: !!dry.drawn,
          S: dry.S === undefined ? pS : dry.S,
          T: dry.T === undefined ? pT : dry.T,
        };
      } finally {
        dry = null;
        [RT, cur, lastU, lastF] = keep;
        picked = false;
        if (was) F.set(was);
      }
    },
    forgetProbe() {
      F.fill(0);
    },
    /*                                                                                                  */
    async build(code, e, like) {
      device.pushErrorScope('validation');
      let p;
      try {
        p = K0.again(code, e, like && like !== pS && like !== pT ? pipeSource(like)?.layout : null);
      } catch (x) {
        p = Promise.reject(x);
      }
      const err = device.popErrorScope();
      const [r, x] = await Promise.all([p, err.catch(() => null)]);
      if (x) throw new Error(x.message);
      return r;
    },
    look,
    sky0: look.sky,
    groups,
    lamps,
    levels,
    suns,
    env,
    readback,
    gpu,
    kept: !!desc.keep,
    repack() {
      for (const s of suns) {
        const u = s.u.slice(0),
          f = new Float32Array(u),
          w = new Uint32Array(u),
          k = self.look;
        f[UO.g0 + 1] = k.bounce;
        f[UO.g0 + 2] = k.lamps;
        f[UO.g1 + 1] = k.sky / self.sky0 || 1e-6;
        w.set([0, C.nCells, 0, 0], UO.job);
        const ub = gpu.buf(u, 'u');
        const e = device.createCommandEncoder(),
          cp = e.beginComputePass();
        cp.setPipeline(pack);
        cp.setBindGroup(
          0,
          gpu.bind(pack, [
            [0, ub],
            [1, s.solved],
            [2, bTabF],
            [3, s.cells],
          ]),
        );
        const n = Math.ceil(C.nCells / 64);
        cp.dispatchWorkgroups(Math.min(n, 1024), Math.ceil(n / 1024));
        cp.end();
        device.queue.submit([e.finish()]);
      }
      return device.queue.onSubmittedWorkDone();
    },
    envM,
    info: {
      env: envM.map((m) => +m.level.toPrecision(3)),
      prims: G.n,
      nodes: bvh.nNodes,
      cells: C.nSurf,
      entries: C.nEntries,
      lamps: lamps.length,
      groups: groups.length,
      rays,
      cacheMB: +((C.nCells * 48 * suns.length) / 1e6).toFixed(1),
      ms: T,
      stats,
      baked: hit,
    },
    resize(w, h, gb) {
      RT?.t.forEach((t) => t.destroy());
      const div = look.div || Math.max(3, Math.round(Math.sqrt((w * h) / (look.texels || 90000)))),
        tw = Math.ceil(w / div),
        th = Math.ceil(h / div);
      const t = [0, 1, 2, 3, 4, 5].map(() =>
        device.createTexture({ size: [tw, th], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING }),
      );
      RT = {
        w,
        h,
        tw,
        th,
        div,
        t,
        o: [],
        gF: gpu.bind(pF, [[1, fb], ...t.map((x, i) => [8 + i, x])]),
        gS: V.map((s) =>
          gpu.bind(
            pS,
            [
              [0, s.ub],
              [1, fb],
              [6, env.view],
              [7, env.smp],
              [8, t[3]],
              [9, t[4]],
              [10, t[5]],
              [11, gb.out],
              ...host.shadeBind(gb, s),
            ],
            layS,
          ),
        ),
        gT: V.map((s) =>
          gpu.bind(
            pT,
            [
              [0, s.ub],
              [1, fb],
              [2, bN],
              [3, bP],
              [4, bTab],
              [5, s.cells],
              [6, env.view],
              [7, env.smp],
              [8, t[0]],
              [9, t[1]],
              [10, t[2]],
              [11, bEm],
              ...host.traceBind(gb, s),
            ],
            layT,
          ),
        ),
      };
      GI?.resize(w, h, gb, V, fb, env);
    },
    async meter(si, cam, emitters = []) {
      const sb = (a, b) => a.map((v, k) => v - b[k]),
        cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
        nm = (a) => {
          const l = Math.hypot(...a);
          return a.map((v) => v / l);
        };
      const f = nm(sb(cam.target, cam.position)),
        r = nm(cr(f, cam.up || [0, 1, 0])),
        u = cr(r, f),
        ty = Math.tan((cam.fovY * Math.PI) / 360);
      const L = emitters
          .slice()
          .sort((a, b) => luminance(b.color) - luminance(a.color))
          .slice(0, 16),
        d = new Float32Array(16 + 256);
      d.set([
        ...cam.position,
        L.length,
        ...f,
        0.6 * ty,
        ...r.map((v) => (v * ty * 16) / 9),
        0,
        ...u.map((v) => v * ty),
        0,
      ]);
      packLights(L, d, 16);
      const sum = (all) => {
        const v = all.slice(0, MW * MH).filter((x) => x >= 0),
          o = all.slice(MW * MH).filter((x) => x >= 0);
        v.open = o.length ? o.reduce((a, b) => a + b, 0) / o.length : 0;
        return v;
      };
      const kept = hit && (await bk.meter(si, d));
      if (kept) return sum([...kept]);
      const p = await meterK(),
        ub = gpu.buf(d, 'u'),
        ob = gpu.buf(MW * MH * 8),
        s = suns[si];
      const e = device.createCommandEncoder(),
        c = e.beginComputePass();
      c.setPipeline(p);
      c.setBindGroup(
        0,
        gpu.bind(p, [
          [0, s.ub],
          [1, ub],
          [2, bN],
          [3, bP],
          [4, bTab],
          [5, s.cells],
          [6, env.view],
          [7, env.smp],
          [8, ob],
        ]),
      );
      c.dispatchWorkgroups(MW / 8, MH / 4);
      c.end();
      device.queue.submit([e.finish()]);
      const raw = await readback(ob);
      if (bk?.recording) await bk.recordMeter(si, d, raw);
      ub.destroy();
      ob.destroy();
      return sum([...new Float32Array(raw)]);
    },
    probes: C.probes,
    async readProbes() {
      const n = (C.nCells - C.nSurf) * 48;
      if (!n) return suns.map(() => new Uint32Array(0));
      if (hit)
        return suns.map((_, i) => {
          const c = bk.cells(i);
          return new Uint32Array(c.slice(C.nSurf * 48, C.nSurf * 48 + n).buffer);
        });
      const r = device.createBuffer({ size: n * suns.length, usage: BU.MAP_READ | BU.COPY_DST }),
        e = device.createCommandEncoder();
      suns.forEach((s, i) => e.copyBufferToBuffer(s.cells, C.nSurf * 48, r, i * n, n));
      device.queue.submit([e.finish()]);
      await r.mapAsync(1);
      const o = suns.map((_, i) => new Uint32Array(r.getMappedRange(i * n, n).slice(0)));
      r.destroy();
      return o;
    },
    update(f) {
      if (GI) f = GI.pre(f);
      const look = { ...self.look, ...f.look };
      cur = f.sun || 0;
      const s = V[cur],
        u = new Float32Array(s.u);
      lastU = u;
      lastF = f.focus;
      picked = false;
      if (f.sunColor) u.set(f.sunColor, UO.sunC);
      if (look.warm) {
        u[UO.sunC] *= 1 + look.warm;
        u[UO.sunC + 1] *= 1 - look.warm * 0.15;
        u[UO.sunC + 2] *= 1 - look.warm * 1.4;
      }
      if (f.probes) {
        const w = new Uint32Array(u.buffer);
        for (let j = 0; j < 2; j++) {
          const l = C.probes[f.probes[j]],
            o = UO.pr + j * 8;
          w.fill(0, o, o + 8);
          if (l) {
            u.set([...l.min, l.cell], o);
            w.set([...l.dim, l.off], o + 4);
          }
        }
      }
      u.set([(u[UO.g0] * look.sky) / self.sky0, look.bounce, look.lamps, look.resp], UO.g0);
      let L = f.emitters || [];
      const acc = groups.map(() => 0);
      L = L.map((l, i) => {
        const g = groupOf(groups, l, i);
        if (g < 0) return l;
        acc[g] += luminance(l.color);
        return { ...l, mean: groups[g].mean };
      });
      setCh(u, acc, look, desc.groups?.active ? f.focus : null);
      const bk = f.back || 0,
        ind = look.ind * (1 + (look.back - 1) * bk),
        con = look.contrast + (1 - look.contrast) * (look.back < 1 ? bk : 0);
      if (f.rig) f.rig(F, 36, [u[UO.sunC], u[UO.sunC + 1], u[UO.sunC + 2]]);
      else F.fill(0, 36, FO);
      u.set([look.reflEmit, look.meltFall, look.cool, look.sharp], UO.grp + 20);
      u.set(
        [u[UO.sunC], u[UO.sunC + 1], u[UO.sunC + 2]].map((v) => v * look.glow * bk),
        UO.grp + 24,
      );
      L = gained(L, look);
      u.set(
        [
          ind,
          look.indSat,
          look.shape,
          con,
          look.pivot,
          look.leak,
          look.cap,
          look.aoRad,
          look.specSky * (1 + (look.backSpec - 1) * bk),
          look.sunGain,
          look.rake,
          look.wrap,
          look.spill,
          look.spillReach,
          look.bypass,
          look.sheen,
          look.liveMetal,
          look.specBounce,
          look.spillFloor,
          look.weldFall,
        ],
        UO.grp + 32,
      );
      const spillOf = (l, sl) =>
        l.spillR ||
        Math.max(l.radius || 0.5, Math.sqrt(luminance(l.color) / look.meltK / 0.6) * look.spillSize) + sl * 0.25;
      const ty = f.tanY * (dry?.wide || 1),
        tx = (ty * RT.w) / RT.h,
        nx = 1 / Math.hypot(1, tx),
        ny = 1 / Math.hypot(1, ty);
      const inView = (l) => {
        const sl = l.end ? Math.hypot(l.end[0] - l.pos[0], l.end[1] - l.pos[1], l.end[2] - l.pos[2]) : 0;
        const R =
          (l.kind === 'melt' && look.spill > 0
            ? Math.max(l.range, l.spillR ? l.range : spillOf(l, sl) * look.spillReach)
            : l.range) + sl;
        const x = l.pos[0] - f.cam[0],
          y = l.pos[1] - f.cam[1],
          q = l.pos[2] - f.cam[2],
          dp = (a) => x * a[0] + y * a[1] + q * a[2],
          z = dp(f.fwd);
        return z > -R && (Math.abs(dp(f.right)) - z * tx) * nx < R && (Math.abs(dp(f.up)) - z * ty) * ny < R;
      };
      const yd = desc.yard?.take(L, f, look, inView, MAXLIVE / 2);
      if (yd) L = yd.rest;
      let hold = null;
      if (f.hold && f.focus) {
        const key = [look.sharp, look.lampK, look.weldK, look.clean].join();
        if (f.hold.key !== key) {
          f.hold.key = key;
          f.hold.v = holdLamps(
            f.hold.samples().map((S) => {
              S = gained(S, look);
              return desc.yard ? S.filter((l) => !l.y) : S;
            }),
            f.focus,
            look.sharp > 0 ? look.sharp : MAXLIVE,
          );
        }
        hold = f.hold.v;
      }
      let tiers = tierLights(
        L,
        f.focus,
        f.focus ? f.focus.center : f.cam,
        look.sharp > 0 ? look.sharp : MAXLIVE,
        MAXLIVE * 4,
        hold,
      )
        .filter((x) => inView(x.l))
        .slice(0, MAXLIVE - (yd ? yd.out.length : 0));
      tiers = [...tiers.filter((x) => x.tier > 0), ...tiers.filter((x) => x.tier <= 0)];
      L = tiers.map((x) => x.l);
      u[UO.grp + 23] = tiers.filter((x) => x.tier > 0).length;
      tiers.forEach((x, i) =>
        F.set([x.tier, x.lead, x.l.work ? 1 : 0, rankOf(x.l.id)], FO + MAXLIVE * 16 + NCLEAN + i * 4),
      );
      self.dawn?.(u, UO.grp);
      f.finish?.(u, UO.grp);
      device.queue.writeBuffer(s.ub, 0, u);
      const { w, h } = RT,
        k = look;
      F.set([
        ...f.cam,
        L.length,
        ...f.right,
        (f.tanY * w) / h,
        ...f.up,
        f.tanY,
        ...f.fwd,
        f.frame || 0,
        w,
        h,
        1 / w,
        1 / h,
        ...(f.jitter || [0, 0]),
        f.exposure || 1,
        RT.div,
        k.reflCut,
        k.refl,
        k.rays,
        f.reach ?? k.reach,
        k.ao,
        k.debug,
        k.rough,
        k.spec,
        f.lift ?? k.lift,
        k.spillSize,
        k.roughRay,
        f.unit ?? ltUscale,
      ]);
      const weldR = (l) =>
        l.kind === 'weld' && look.clean > 0 && !f.rig && look.weldR > 0 ? Math.max(look.weldR, (l.r0 || 0) * 4) : 0;
      packLights(
        L.map((l) => {
          const w = weldR(l),
            r = reachOf(l);
          return { ...l, range: w ? Math.min(r, Math.max(w * 1.5, Math.sqrt(w * r))) : r };
        }),
        F,
        FO,
        f.cam,
      );
      L.forEach((l, i) => {
        const o = FO + i * 16,
          sl = l.end ? Math.hypot(l.end[0] - l.pos[0], l.end[1] - l.pos[1], l.end[2] - l.pos[2]) : 0;
        if (F[o + 15] > -1.5) {
          return;
        }
        if (l.kind === 'melt') {
          const r0 =
            l.spillR ||
            Math.max(l.radius || 0.5, Math.sqrt(luminance(l.color) / look.meltK / 0.6) * look.spillSize) + sl * 0.25;
          F[o + 12] = r0;
          F[o + 13] = l.spillR ? l.range : r0 * look.spillReach;
        }
        if (l.kind === 'weld') F[o + 12] = weldR(l);
        F[o + 14] = sl;
      });
      packGlow(F, FO + MAXLIVE * 20 + NCLEAN, f.glow, f.cam);
      packClean(F, FO + MAXLIVE * 16, look, { ...f, sky: envM[desc.variants ? desc.variants[cur] : cur] });
      if (f.rig2) f.rig2(F, FO + MAXLIVE * 16);
      GI?.post(f, F, !!dry);
      device.queue.writeBuffer(fb, 0, F);
      if (desc.yard) {
        desc.yard.pack(yd, F, FO, FO + MAXLIVE * 16 + NCLEAN, F.length - YARDF, L.length, f.cam);
        device.queue.writeBuffer(fb, 0, F);
      }
    },
    pass: ownPass,
    encodeTrace(enc) {
      if (dry) {
        if (RT.gT) dry.T = runs(pT, RT.gT[cur], RT.tw, RT.th);
        return;
      }
      if (GI?.trace(enc)) return;
      const K = self.shotKernels;
      if (K && lastU) sub = { K, which: 'trace', g: RT.gT[cur], w: RT.tw, h: RT.th };
      try {
        self.pass(enc, pT, RT.gT[cur], RT.tw, RT.th);
      } finally {
        sub = null;
      }
      self.pass(enc, pF, RT.gF, RT.tw, RT.th);
    },
    encodeShade(enc, g1) {
      g1now = g1 || null;
      if (dry) {
        dry.drawn = true;
        if (RT.gS) dry.S = runs(pS, RT.gS[cur], RT.w, RT.h, g1);
        return;
      }
      const K = self.shotKernels,
        gS_ = GI?.group() || RT.gS[cur];
      if (K && lastU) sub = { K, which: 'shade', g: gS_, w: RT.w, h: RT.h, g1 };
      try {
        self.pass(enc, pS, gS_, RT.w, RT.h, g1);
      } finally {
        sub = null;
      }
    },
    encode(enc, g1) {
      self.encodeTrace(enc);
      self.encodeShade(enc, g1);
    },
    dispose() {
      GI?.dispose();
      RT?.t.forEach((t) => t.destroy());
      gpu.all.forEach((b) => b.destroy());
      env.dispose();
    },
  };
  self.reflectX = { bN, bP, bTab };
  if (!desc.keep && !desc.debug && !desc.yard && !bk?.recording)
    __spent('lighting', () => {
      const M = desc.merged || {},
        n = __bytesOf(G.u, bvh.nodes, bvh.prims, C.table, C.entries, ...Object.values(M));
      G.u = G.f = null;
      bvh.nodes = bvh.prims = null;
      C.table = C.entries = null;
      if (C.__live) C.__live = null;
      desc.solids = desc.meshes = desc.merged = desc.ahead = null;
      return n;
    });
  return self;
}
const USE = {
  place: [0, 1, 2, 3, 5],
  direct: [0, 1, 2, 3, 4, 5, 7],
  gather: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  smooth_: [0, 1, 2, 3, 4, 5, 6, 10],
};
