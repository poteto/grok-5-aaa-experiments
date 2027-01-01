import { buildVoxelShader, voxelMaterial, VCH } from './voxelize.js';
import { RESOLVE_WGSL } from './volume.js';
import { SUN_WGSL, PLACE_WGSL, TRACEPROBE_WGSL, FEEDBACK_WGSL, DILATE_WGSL, PACK_WGSL, CACHE_WGSL } from './kernels.js';
import { STANDARD, FOLIAGE, DEFAULT_VERTEX } from '../../../engine/shaders/materials.js';
import { GLASS, WATER } from '../../../engine/shaders/transparent.js';
import { isTranslucentMaterial } from '../../../engine/renderer.js';
import { mergeable, mergeMaterials } from '../../../engine/shader-merge.js';
import { quietly } from '../../../engine/pipeline-loader.js';

const now = () => performance.now();

function compile(device, code, label) {
  const m = device.createShaderModule({ code, label });
  return m;
}
async function checkModule(m, label) {
  const info = await m.getCompilationInfo();
  const errs = info.messages.filter((x) => x.type === 'error');
  if (errs.length)
    throw new Error(
      `[${label}] ` +
        errs
          .slice(0, 5)
          .map((e) => `${e.lineNum}:${e.linePos} ${e.message}`)
          .join('\n'),
    );
}

function classify(o) {
  const m = o.material || {};
  if (o.layer === 'glass' || m.kind === 'glass') return 2;
  if (o.layer === 'water' || m.kind === 'water') return 3;
  if (o.giMode === 'foliage' || m.kind === 'foliage') return 1;
  if (o.giMode === 'opaque') return 0;
  if (isTranslucentMaterial(m)) return 4;
  if (m.kind === 'custom' && (o.layer === 'cutout' || m.alphaTest != null)) return 4;
  return 0;
}

export function defaultBounds(L) {
  return { min: [-L.tranHalfL - 4, -1.0, -L.naveHalfL - 4], max: [L.tranHalfL + 4, L.domeTop + 3, L.naveHalfL + 4] };
}

export function bakeObjects(r, opts) {
  const skipMods = new Set(opts.skipModules || ['butterflies', 'atmosphere', 'lighting']);
  const objs = r.objects.filter(
    (o) =>
      o.visible !== false &&
      o.layer !== 'particle' &&
      !o.noGI &&
      !o.dynamic &&
      !(o.material && o.material.noGI) &&
      o.giMode !== 'skip' &&
      !skipMods.has(o.module) &&
      o.indexCount >= 3 &&
      o.instCount > 0,
  );
  return objs;
}

export function createBakeCompiler(engine) {
  const r = engine.renderer,
    device = engine.device;
  const pipes = new Map(),
    noProbes = !r.probeInfo;
  const voxLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const pipeLayout = device.createPipelineLayout({
    bindGroupLayouts: [r.frameLayout, r.matLayout, r.instLayout, voxLayout],
  });
  const mk = async (code, entry, label) => {
    const mod = compile(device, code, label);
    let pipe;
    try {
      pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: mod, entryPoint: entry } });
    } catch (e) {
      await checkModule(mod, label);
      throw e;
    }
    USED.set(pipe, usedBindings(code, entry));
    return pipe;
  };
  const kernels = Promise.all([
    mk(RESOLVE_WGSL, 'resolve', 'gi.resolve'),
    mk(SUN_WGSL, 'sunMain', 'gi.sun'),
    mk(PLACE_WGSL, 'placeMain', 'gi.place'),
    mk(TRACEPROBE_WGSL, 'traceMain', 'gi.trace'),
    mk(FEEDBACK_WGSL, 'feedbackMain', 'gi.feedback'),
    mk(DILATE_WGSL, 'dilateMain', 'gi.dilate'),
    mk(PACK_WGSL, 'packMain', 'gi.pack'),
  ]);
  kernels.catch(() => {});
  const matSrcFor = (m) => {
    if (m.kind === 'custom' || m.wgsl) return (m.vertexWgsl || DEFAULT_VERTEX) + '\n' + m.wgsl;
    return (
      { standard: STANDARD, foliage: FOLIAGE, glass: GLASS, water: WATER }[m.kind] ||
      DEFAULT_VERTEX + '\nfn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }'
    );
  };
  const isTransparent = (o) => {
    const c = classify(o);
    return c === 2 || c === 3;
  };
  const slot = new Map(),
    known = new Set();
  const add = (objs) => {
    const srcs = [
      ...new Set(
        objs
          .filter((o) => !isTransparent(o) && o.material.wgsl && !known.has(o.material.wgsl))
          .map((o) => o.material.wgsl),
      ),
    ].filter((w) => {
      known.add(w);
      return mergeable(w);
    });
    const N = 16;
    const per = Math.ceil(srcs.length / Math.ceil(srcs.length / N));
    for (let i = 0; i < srcs.length; i += per) {
      const g = srcs.slice(i, i + per);
      if (g.length < 2) continue;
      const code = buildVoxelShader(DEFAULT_VERTEX + '\n' + mergeMaterials(g.map(voxelMaterial), 'OU.p.w'), noProbes);
      const job = quietly(device, () =>
        device.createComputePipelineAsync({
          layout: pipeLayout,
          compute: { module: compile(device, code, 'gi.vox.merged'), entryPoint: 'voxMain' },
        }),
      ).catch(() => null);
      g.forEach((w, k) => slot.set(w, { job, k }));
    }
    for (const o of objs) getPipe(o).catch(() => {});
  };
  const getPipe = (o) => {
    const m = o.material;
    const key = isTransparent(o) ? '__transparent' : (m.kind || '') + '|' + (m.wgsl || '') + '|' + (m.vertexWgsl || '');
    const sl = !isTransparent(o) && slot.get(m.wgsl);
    if (!pipes.has(key))
      pipes.set(key, sl ? sl.job.then((p) => p || makePipe(m, false)) : makePipe(m, isTransparent(o)));
    return pipes.get(key);
  };
  const makePipe = async (m, transparent) => {
    let src = voxelMaterial(matSrcFor(m));
    if (transparent)
      src = DEFAULT_VERTEX + '\nfn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }';
    const build = (module) =>
      device.createComputePipelineAsync({ layout: pipeLayout, compute: { module, entryPoint: 'voxMain' } });
    const mod = compile(device, buildVoxelShader(src, noProbes), 'gi.vox.' + m.kind);
    try {
      return await build(mod);
    } catch (e) {
      const why = await checkModule(mod, 'voxelize ' + (m.name || m.kind)).then(
        () => e.message,
        (x) => x.message,
      );
      console.warn('GI: material not compute-compatible, using fallback albedo:', why);
      return build(
        compile(
          device,
          buildVoxelShader(
            DEFAULT_VERTEX +
              '\nfn materialSurface(si: SurfaceIn) -> Surface { var s = defaultSurface(si); s.albedo = si.col.rgb * M.p[0].rgb; return s; }',
          ),
          'gi.vox.fallback',
        ),
      );
    }
  };
  return { voxLayout, kernels, getPipe, slot, add, prepare: (opts) => add(bakeObjects(r, opts)) };
}

export async function bakeGI(engine, opts = {}) {
  const r = engine.renderer,
    device = engine.device;
  const T = {};
  let t0 = now();
  const lap = (k) => {
    const t = now();
    T[k] = +(t - t0).toFixed(1);
    t0 = t;
  };
  const L = opts.layout;
  const fence = () => (opts.during ? null : device.queue.onSubmittedWorkDone());
  let vs = opts.voxelSize || 0.25;
  const b0 = opts.bounds || defaultBounds(L);
  const maxBytes = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  const vol = (b0.max[0] - b0.min[0]) * (b0.max[1] - b0.min[1]) * (b0.max[2] - b0.min[2]);
  const need = (vol / (vs * vs * vs)) * VCH * 4 * 1.05;
  if (need > maxBytes) vs *= Math.cbrt(need / maxBytes);
  const bounds = { min: b0.min.map((v, k) => v - vs * [0.381, 0.2917, 0.413][k]), max: b0.max };
  const dims = [0, 1, 2].map((k) => Math.ceil((bounds.max[k] - bounds.min[k]) / vs));
  const nvox = dims[0] * dims[1] * dims[2];
  const spacing = opts.probeSpacing || 0.8;
  const accBuf = device.createBuffer({
    size: nvox * VCH * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'gi.vacc',
  });
  const voxBuf = device.createBuffer({
    size: nvox * 32,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    label: 'gi.vox',
  });
  const bdims = dims.map((d) => Math.ceil(d / 4));
  const brickBuf = device.createBuffer({
    size: bdims[0] * bdims[1] * bdims[2] * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'gi.brick',
  });
  const VU = new ArrayBuffer(64);
  {
    const f = new Float32Array(VU),
      u = new Uint32Array(VU);
    f.set([...bounds.min, vs], 0);
    u.set([...dims, nvox], 4);
    f.set([1 << 20, opts.sampleSpacing || 0.5, 0, 0], 8);
  }
  const vuBuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(vuBuf, 0, VU);
  const objs = bakeObjects(r, opts);
  const isTransparent = (o) => {
    const c = classify(o);
    return c === 2 || c === 3;
  };
  const C = opts.compiler || createBakeCompiler(engine);
  const { voxLayout, kernels, getPipe, slot } = C;
  C.add(objs);
  const QN = 1 << 20;
  const queueBuf = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | GPUBufferUsage.INDIRECT,
  });
  const queueItems = device.createBuffer({ size: QN * 16, usage: GPUBufferUsage.STORAGE });
  const passFlag = device.createBuffer({ size: 4, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(passFlag, 0, new Uint32Array([1]));
  r._writeFrameForBake?.();
  let triTotal = 0;
  const enc = device.createCommandEncoder();
  enc.clearBuffer(accBuf);
  enc.clearBuffer(brickBuf);
  device.queue.submit([enc.finish()]);
  const compiled = Promise.all([Promise.all(objs.map((o) => getPipe(o))), kernels]);
  if (opts.during) {
    compiled.catch(() => {});
    const idle = await Promise.race([
      compiled.then(
        () => false,
        () => false,
      ),
      new Promise((r) => setTimeout(r, 5, true)),
    ]);
    if (idle) await opts.during();
  }
  const [resolveP, sunP, placeP, traceP, feedP, dilP, packP] = (await compiled)[1];
  const ouBufs = [];
  lap('compile');
  for (const o of objs) {
    const cls = classify(o);
    const m = o.material;
    const pipe = await getPipe(o);
    const triCount = o.indexCount / 3;
    const OU = new ArrayBuffer(48);
    const u = new Uint32Array(OU),
      f = new Float32Array(OU);
    u.set([triCount, o.instCount, cls, m.doubleSided ? 1 : 0], 0);
    const p = m.params || [];
    f.set(
      [
        m.alphaTest ?? -1,
        o.giOpacity ?? 1,
        opts.foliageTransmission ?? 1,
        (!isTransparent(o) && slot.get(m.wgsl)?.k) || 0,
      ],
      4,
    );
    if (cls === 2) {
      const tint = [p[0] ?? 0.9, p[1] ?? 0.95, p[2] ?? 0.9];
      const absorb = p[3] ?? 0.05,
        dirt = p[6] ?? 0.3,
        cond = p[7] ?? 0.2;
      const tr = (1 - absorb * 0.6) * (1 - dirt * 0.12) * (1 - cond * 0.15);
      f.set([...tint.map((t) => 0.85 + 0.15 * t), tr], 8);
    } else if (cls === 3) {
      f.set([0.97, 0.99, 0.98, o.giWaterT ?? 0.95], 8);
    }
    const ouBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ouBuf, 0, OU);
    ouBufs.push(ouBuf);
    const tmp = [],
      [rawVb, rawIb] = o.rawGeom ? o.rawGeom((b) => tmp.push(b)) : [o.vb, o.ib];
    const bg = device.createBindGroup({
      layout: voxLayout,
      entries: [
        { binding: 0, resource: { buffer: vuBuf } },
        { binding: 1, resource: { buffer: ouBuf } },
        { binding: 2, resource: { buffer: rawVb } },
        { binding: 3, resource: { buffer: rawIb } },
        { binding: 4, resource: { buffer: accBuf } },
        { binding: 5, resource: { buffer: queueBuf } },
        { binding: 6, resource: { buffer: queueItems } },
      ],
    });
    const total = triCount * o.instCount;
    triTotal += total;
    const e = device.createCommandEncoder();
    e.clearBuffer(queueBuf);
    const dispatch = (x, y) => {
      const pass = e.beginComputePass();
      pass.setBindGroup(0, r.frameBGNoShadow);
      pass.setBindGroup(1, o.matBG);
      pass.setBindGroup(2, o.instBG);
      pass.setBindGroup(3, bg);
      pass.setPipeline(pipe);
      pass.dispatchWorkgroups(x, y);
      pass.end();
    };
    const wg = Math.ceil(total / 64);
    dispatch(Math.min(wg, 65535), Math.ceil(wg / 65535));
    e.copyBufferToBuffer(passFlag, 0, queueBuf, 4, 4);
    dispatch(QN / 64, 1);
    device.queue.submit([e.finish()]);
    for (const b of tmp) b.destroy();
  }
  await fence();
  for (const b of [queueBuf, queueItems, passFlag, ...ouBufs]) b.destroy();
  lap('voxelize');
  {
    const e = device.createCommandEncoder();
    const p = e.beginComputePass();
    p.setPipeline(resolveP);
    p.setBindGroup(
      0,
      device.createBindGroup({
        layout: resolveP.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: vuBuf } },
          { binding: 1, resource: { buffer: accBuf } },
          { binding: 2, resource: { buffer: voxBuf } },
          { binding: 3, resource: { buffer: brickBuf } },
        ],
      }),
    );
    p.dispatchWorkgroups(Math.ceil(dims[0] / 4), Math.ceil(dims[1] / 4), Math.ceil(dims[2] / 4));
    p.end();
    device.queue.submit([e.finish()]);
  }
  await fence();
  accBuf.destroy();
  lap('resolve');
  const pmin = [bounds.min[0] + spacing * 0.5, opts.probeBaseY ?? 0.35, bounds.min[2] + spacing * 0.5];
  const pdims = [0, 1, 2].map((k) => Math.max(2, Math.floor((bounds.max[k] - pmin[k]) / spacing) + 1));
  const nprobes = pdims[0] * pdims[1] * pdims[2];
  const sunVisBuf = device.createBuffer({ size: nvox * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const indA = device.createBuffer({ size: nvox * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const probeA = device.createBuffer({
    size: nprobes * 128,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  const probeB = device.createBuffer({
    size: nprobes * 128,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  const stateBuf = device.createBuffer({ size: nprobes * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const BU = new ArrayBuffer(256 + 144);
  const bf = new Float32Array(BU),
    bu = new Uint32Array(BU);
  const sunDir = r.env.sunDir,
    sunE = r.sunE || [100, 100, 100];
  const writeBU = (bounce, rays) => {
    bf.set([...sunDir, 1], 0);
    bf.set([...sunE, opts.foliageScatter ?? 0.5], 4);
    bf.set([...pmin, spacing], 8);
    bu.set([...pdims, nprobes], 12);
    bf.set([rays, bounce, opts.aoRadius ?? 1.5, opts.maxDist ?? 80], 16);
    bf.set([opts.skyScale ?? 1, opts.foliageTransmit ?? 0.5, opts.bounceGain ?? 1, 0], 20);
    for (let k = 0; k < 9; k++) bf.set([r.sh[k * 3], r.sh[k * 3 + 1], r.sh[k * 3 + 2], 0], 24 + k * 4);
    device.queue.writeBuffer(buBuf, 0, BU);
  };
  const buBuf = device.createBuffer({ size: BU.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  writeBU(0, opts.rays || 128);
  const skyView = r.skyTex.createView();
  const run = (pipe, entries, groups) => {
    const e = device.createCommandEncoder();
    const p = e.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: entries.map(([b, res]) => ({ binding: b, resource: res })),
      }),
    );
    p.dispatchWorkgroups(...groups);
    p.end();
    device.queue.submit([e.finish()]);
  };
  const B = (buf) => ({ buffer: buf });
  const vgroups = [Math.ceil(dims[0] / 4), Math.ceil(dims[1] / 4), Math.ceil(dims[2] / 4)];
  const pgroups = [Math.ceil(nprobes / 64)];
  run(
    sunP,
    [
      [0, B(vuBuf)],
      [1, B(buBuf)],
      [2, B(voxBuf)],
      [3, B(brickBuf)],
      [4, B(sunVisBuf)],
    ],
    vgroups,
  );
  await fence();
  lap('sun');
  const probeEntries = (pin, extra = []) => [
    [0, B(vuBuf)],
    [1, B(buBuf)],
    [2, B(voxBuf)],
    [3, B(brickBuf)],
    [4, B(sunVisBuf)],
    [5, B(indA)],
    [6, B(pin)],
    [7, skyView],
    [8, r.linSamp],
    [9, B(stateBuf)],
    ...extra,
  ];
  run(placeP, usedOnly(placeP, probeEntries(probeA)), pgroups);
  await fence();
  lap('place');
  {
    const e = device.createCommandEncoder();
    e.clearBuffer(indA);
    device.queue.submit([e.finish()]);
  }
  const bounces = opts.bounces ?? 2;
  for (let b = 0; b < bounces; b++) {
    writeBU(b, b === bounces - 1 ? opts.rays || 128 : opts.bounceRays || 64);
    run(traceP, usedOnly(traceP, probeEntries(probeA)), pgroups);
    if (b < bounces - 1) run(feedP, usedOnly(feedP, probeEntries(probeA, [[10, B(indA)]])), vgroups);
    await fence();
    lap('trace' + b);
  }
  let src = probeA,
    dst = probeB;
  for (let k = 0; k < (opts.dilatePasses ?? 4); k++) {
    run(dilP, usedOnly(dilP, probeEntries(src, [[10, B(dst)]])), pgroups);
    [src, dst] = [dst, src];
  }
  const tex = device.createTexture({
    size: [pdims[0] * 3, pdims[1] * 2, pdims[2]],
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
    label: 'gi.probes',
  });
  run(packP, usedOnly(packP, probeEntries(src, [[10, tex.createView()]])), [
    Math.ceil(pdims[0] / 4),
    Math.ceil(pdims[1] / 4),
    Math.ceil(pdims[2] / 4),
  ]);
  let cache = null;
  if (opts.cache !== false) {
    const cp = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: compile(device, CACHE_WGSL), entryPoint: 'cacheMain' },
    });
    run(feedP, usedOnly(feedP, probeEntries(src, [[10, B(indA)]])), vgroups);
    cache = device.createTexture({
      size: dims,
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
      label: 'gi.cache',
    });
    run(
      cp,
      [
        [0, B(vuBuf)],
        [1, B(buBuf)],
        [2, B(voxBuf)],
        [4, B(sunVisBuf)],
        [5, B(indA)],
        [10, cache.createView()],
      ],
      vgroups,
    );
  }
  if (opts.during) await opts.during();
  await device.queue.onSubmittedWorkDone();
  lap('pack');
  const result = {
    dims,
    nvox,
    vs,
    bounds,
    pmin,
    pdims,
    nprobes,
    spacing,
    T,
    triTotal,
    objs: objs.length,
    probeTex: tex,
    cache,
    buffers: { voxBuf, brickBuf, sunVisBuf, probeBuf: src, stateBuf, vuBuf, buBuf, indA },
  };
  if (opts.afterBake) await opts.afterBake(result);
  if (!opts.keepBuffers) {
    for (const b of [voxBuf, brickBuf, sunVisBuf, probeA, probeB, stateBuf, indA, vuBuf, buBuf]) b.destroy();
    result.buffers = null;
  }
  return result;
}

const USED = new WeakMap();
function usedOnly(pipe, entries) {
  const used = USED.get(pipe);
  return used ? entries.filter(([b]) => used.has(b)) : entries;
}

function usedBindings(code, entry) {
  const fns = new Map();
  const re = /fn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(code))) {
    const open = code.indexOf('{', code.indexOf(')', m.index));
    let d = 0,
      i = open;
    for (; i < code.length; i++) {
      if (code[i] === '{') d++;
      else if (code[i] === '}') {
        d--;
        if (!d) break;
      }
    }
    fns.set(m[1], code.slice(m.index, i + 1));
  }
  const seen = new Set();
  const stack = [entry];
  let body = '';
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f) || !fns.has(f)) continue;
    seen.add(f);
    const b = fns.get(f);
    body += b;
    for (const g of fns.keys()) if (g !== f && new RegExp('\\b' + g + '\\s*\\(').test(b)) stack.push(g);
  }
  const used = new Set();
  const bre = /@group\(0\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s+(\w+)/g;
  while ((m = bre.exec(code)))
    if (new RegExp('\\b' + m[2] + '\\b').test(body.replace(/^fn\s+\w+/, ''))) used.add(+m[1]);
  return used;
}
