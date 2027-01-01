import { CHANNELS } from './timeline.js';
import { adoptAhead, earlyAdapter } from '../ahead.js';

const MAXED = [
  'maxStorageBufferBindingSize',
  'maxBufferSize',
  'maxComputeWorkgroupStorageSize',
  'maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX',
  'maxComputeWorkgroupSizeY',
  'maxStorageBuffersPerShaderStage',
  'maxStorageTexturesPerShaderStage',
  'maxSampledTexturesPerShaderStage',
  'maxSamplersPerShaderStage',
  'maxColorAttachmentBytesPerSample',
  'maxTextureDimension2D',
  'maxTextureDimension3D',
  'maxTextureArrayLayers',
  'maxImmediateSize',
  'maxInterStageShaderVariables',
  'maxStorageBuffersInVertexStage',
  'maxStorageBuffersInFragmentStage',
  'maxDynamicUniformBuffersPerPipelineLayout',
  'maxUniformBuffersPerShaderStage',
  'maxVertexBuffers',
];
const BPP = (f) => {
  const m = /^(rgba|bgra|rgb|rg|r)(\d+)/.exec(f);
  if (/^(bc1|bc4|etc2-rgb8u|eac-r11)/.test(f)) return 0.5;
  if (/^(bc|astc|etc2|eac)/.test(f)) return 1;
  if (f.startsWith('depth')) return f.includes('16') ? 2 : 4;
  if (f === 'rgb10a2unorm' || f === 'rg11b10ufloat' || f === 'rgb9e5ufloat') return 4;
  return m ? (m[1].length * +m[2]) / 8 : 4;
};

export function trackMemory(device) {
  const mem = { bytes: 0, peak: 0, buffers: 0, textures: 0, count: 0 };
  const hook = (name, kind, size) => {
    const make = device[name].bind(device);
    device[name] = (desc) => {
      const r = make(desc),
        n = size(desc);
      let live = true;
      mem.bytes += n;
      mem[kind] += n;
      mem.count++;
      if (mem.bytes > mem.peak) mem.peak = mem.bytes;
      const kill = r.destroy.bind(r);
      r.destroy = () => {
        if (live) {
          live = false;
          mem.bytes -= n;
          mem[kind] -= n;
          mem.count--;
        }
        kill();
      };
      return r;
    };
  };
  hook('createBuffer', 'buffers', (d) => +d.size || 0);
  hook('createTexture', 'textures', (d) => {
    const s = d.size,
      w = s[0] ?? s.width,
      h = s[1] ?? s.height ?? 1,
      z = s[2] ?? s.depthOrArrayLayers ?? 1;
    let n = 0;
    for (let m = 0; m < (d.mipLevelCount || 1); m++)
      n += Math.max(1, w >> m) * Math.max(1, h >> m) * (d.dimension === '3d' ? Math.max(1, z >> m) : z);
    return n * BPP(d.format) * (d.sampleCount || 1);
  });
  return mem;
}

export function unboundedLoops(code) {
  const src = code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const consts = new Set([...src.matchAll(/\b(?:const|override)\s+(\w+)/g)].map((m) => m[1]));
  const fixed = (e) => {
    e = e.trim();
    if (/^(0x[0-9a-f]+|\d+)[iu]?$/i.test(e)) return true;
    if (consts.has(e)) return true;
    const m = /^min\w*\s*\((.*)\)$/.exec(e);
    if (m) return m[1].split(',').some(fixed);
    const c = /^[iu]32\((.*)\)$/.exec(e);
    return c ? fixed(c[1]) : false;
  };
  const out = [],
    at = (i) => ({
      line: src.slice(0, i).split('\n').length,
      text: src
        .slice(i, i + 70)
        .split('\n')[0]
        .trim(),
    });
  for (const m of src.matchAll(/\b(?:loop|while)\s*[({a-zA-Z_!]/g)) out.push(at(m.index));
  for (const m of src.matchAll(/\bfor\s*\(([^;]*);([^;]*);/g)) {
    let cond = m[2].trim();
    while (/^\((.*)\)$/.test(cond)) cond = cond.slice(1, -1).trim();
    const ok = cond.split('&&').some((c) => {
      const k = /^(.*?)\s*[<>]=?\s*(.*)$/.exec(c.trim());
      return k && (fixed(k[2]) || fixed(k[1]));
    });
    if (!ok) out.push(at(m.index));
  }
  return out;
}

export async function readBuffer(device, buffer, size = buffer.size, T = Float32Array, offset = 0) {
  size = Math.ceil(size / 4) * 4;
  const b = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const e = device.createCommandEncoder();
  e.copyBufferToBuffer(buffer, offset, b, 0, size);
  device.queue.submit([e.finish()]);
  try {
    await b.mapAsync(GPUMapMode.READ);
    return new T(b.getMappedRange().slice(0));
  } finally {
    b.destroy();
  }
}

export async function readTexture(device, tex, bpp = BPP(tex.format), { mip = 0, layer = 0 } = {}) {
  const w = Math.max(1, tex.width >> mip),
    h = Math.max(1, tex.height >> mip),
    row = w * bpp,
    bpr = Math.ceil(row / 256) * 256;
  const b = device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const e = device.createCommandEncoder();
  e.copyTextureToBuffer({ texture: tex, mipLevel: mip, origin: [0, 0, layer] }, { buffer: b, bytesPerRow: bpr }, [
    w,
    h,
  ]);
  device.queue.submit([e.finish()]);
  try {
    await b.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(b.getMappedRange()),
      out = new Uint8Array(row * h);
    if (bpr === row) out.set(src);
    else for (let y = 0; y < h; y++) out.set(src.subarray(y * bpr, y * bpr + row), y * row);
    return out;
  } finally {
    b.destroy();
  }
}

export async function runInChunks(
  device,
  total,
  encode,
  { first = 1, max = total, targetMs = 20, abortMs = 1500, label = 'bake', onProgress } = {},
) {
  let at = 0,
    n = Math.max(1, Math.min(first, max)),
    slowest = 0;
  const t0 = performance.now();
  await device.queue.onSubmittedWorkDone();
  while (at < total) {
    const c = Math.min(n, total - at),
      e = device.createCommandEncoder();
    await encode(e, at, c);
    const t = performance.now();
    device.queue.submit([e.finish()]);
    await device.queue.onSubmittedWorkDone();
    const ms = performance.now() - t;
    slowest = Math.max(slowest, ms);
    at += c;
    if (ms > abortMs)
      throw new Error(`${label}: one submission of ${c} units took ${ms.toFixed(0)} ms (limit ${abortMs})`);
    if (ms < targetMs / 2) n = Math.min(max, n * 2);
    else if (ms > targetMs * 1.5) n = Math.max(1, Math.floor((n * targetMs) / ms));
    onProgress?.(at / total);
  }
  return { ms: performance.now() - t0, slowest };
}

export class Pipelines {
  constructor(device, onError, { concurrency = 4, defer = true, checkLoops = false, onWarn } = {}) {
    Object.assign(this, { device, onError, concurrency, defer, checkLoops, onWarn });
    this.items = new Map();
    this.modules = new Map();
    this.queue = [];
    this.active = 0;
    this.loaded = false;
    this.dead = false;
    this.paused = false;
  }
  module(code, label) {
    let m = this.modules.get(code);
    if (m) return m;
    if (this.checkLoops)
      for (const l of unboundedLoops(code))
        this.onWarn?.(`${label}:${l.line} shader loop without a fixed bound: ${l.text}`);
    m = this.device.createShaderModule({ code, label });
    this.modules.set(code, m);
    return m;
  }
  compute(name, desc, opt) {
    const { code, module, entryPoint = 'main', constants, layout = 'auto' } = desc;
    return this.#add(
      name,
      'createComputePipelineAsync',
      () => ({
        label: name,
        layout,
        compute: { module: module || this.module(code, name), entryPoint, ...(constants && { constants }) },
      }),
      opt,
    );
  }
  render(name, desc, opt) {
    const fix = (s) => {
      if (!s?.code) return s;
      const { code, ...r } = s;
      return { ...r, module: this.module(code, name) };
    };
    return this.#add(
      name,
      'createRenderPipelineAsync',
      () => ({
        label: name,
        layout: 'auto',
        ...desc,
        vertex: fix(desc.vertex),
        ...(desc.fragment && { fragment: fix(desc.fragment) }),
      }),
      opt,
    );
  }
  #add(name, method, make, { when = 'load', priority = 0, optional = false } = {}) {
    if (this.items.has(name)) throw new Error(`pipeline '${name}' added twice`);
    const deferred = when === 'background' && this.defer;
    const h = { name, method, make, deferred, optional, priority, pipeline: null, state: 'queued', ms: 0 };
    h.promise = new Promise((res, rej) => {
      h.res = res;
      h.rej = rej;
    });
    h.promise.catch(() => {});
    this.items.set(name, h);
    this.queue.push(h);
    this.queue.sort((a, b) => a.deferred - b.deferred || b.priority - a.priority);
    this.#pump();
    return h;
  }
  #pump() {
    while (!this.dead && this.queue.length) {
      const h = this.queue[0];
      if (h.deferred && (!this.loaded || this.paused || this.active >= 1)) return;
      if (this.active >= this.concurrency) return;
      this.queue.shift();
      this.#start(h);
    }
  }
  async #start(h) {
    this.active++;
    h.state = 'compiling';
    const t = performance.now();
    try {
      const d = h.make();
      try {
        h.pipeline = await this.device[h.method](d);
      } catch (e) {
        throw new Error(await this.#explain(d, e));
      }
      h.state = 'ready';
      h.res(h.pipeline);
    } catch (e) {
      h.state = 'failed';
      const err = new Error(`pipeline '${h.name}': ${e.message || e}`);
      h.error = err;
      if (!this.dead && (h.deferred || h.optional)) this.onError(err.message);
      h.rej(err);
    }
    h.ms = performance.now() - t;
    this.active--;
    if (h.deferred) setTimeout(() => this.#pump(), 50);
    else this.#pump();
  }
  async #explain(d, e) {
    for (const s of [d.compute, d.vertex, d.fragment]) {
      const i = s?.module && (await s.module.getCompilationInfo().catch(() => null)),
        m = i?.messages.filter((x) => x.type === 'error');
      if (m?.length)
        return m
          .slice(0, 4)
          .map((x) => `line ${x.lineNum}:${x.linePos} ${x.message}`)
          .join('\n');
    }
    return e.message || String(e);
  }
  get(name) {
    return this.items.get(name)?.pipeline || null;
  }
  need(name) {
    const h = this.items.get(name);
    if (!h) return Promise.reject(new Error(`no pipeline '${name}'`));
    if (h.state === 'queued') {
      this.queue.splice(this.queue.indexOf(h), 1);
      h.deferred = false;
      this.#start(h);
    }
    return h.promise;
  }
  async finishLoad() {
    for (;;) {
      const w = [...this.items.values()].filter(
        (h) => !h.deferred && (h.state === 'queued' || h.state === 'compiling'),
      );
      if (!w.length) break;
      await Promise.allSettled(w.map((h) => h.promise));
    }
    const bad = [...this.items.values()].find((h) => h.state === 'failed' && !h.optional);
    if (bad) throw bad.error;
  }
  startBackground() {
    this.loaded = true;
    this.modules.clear();
    this.#pump();
  }
  pause(p = true) {
    this.paused = p;
    this.#pump();
  }
  report() {
    const a = [...this.items.values()];
    return {
      total: a.length,
      ready: a.filter((h) => h.state === 'ready').length,
      pending: a.filter((h) => h.state === 'queued' || h.state === 'compiling').length,
      failed: a.filter((h) => h.state === 'failed').length,
      items: a
        .map(({ name, state, ms, deferred }) => ({ name, state, ms: Math.round(ms), deferred }))
        .sort((x, y) => y.ms - x.ms),
    };
  }
  dispose() {
    this.dead = true;
    for (const h of this.queue) h.rej(new Error('disposed'));
    this.queue = [];
  }
}

const FIELD = {
  depth: 's.depth',
  objectId: 's.id',
  normal: 's.normal',
  motion: 's.motion',
  fx: 's.fx',
  keyVisibility: 's.keyVisibility',
  albedo: 's.albedo',
  hdr: 's.hdr',
};
const MEMBER = {
  depth: 'depth: f32',
  objectId: 'id: f32',
  normal: 'normal: vec3f',
  motion: 'motion: vec2f',
  fx: 'fx: f32',
  keyVisibility: 'keyVisibility: f32',
  albedo: 'albedo: vec3f',
  hdr: 'hdr: vec3f',
};

export async function createInspectPacker(ctx, { code, buffers, countNonFinite = false, uid = '' }) {
  const { device, pipelines } = ctx;
  buffers = [...buffers];
  const count = countNonFinite && buffers.includes('hdr');
  const list = [];
  buffers.forEach((b) => {
    for (let c = 0; c < CHANNELS[b]; c++) list.push([b, CHANNELS[b] === 1 ? FIELD[b] : `${FIELD[b]}.${'xyz'[c]}`, c]);
  });
  const src = `struct HostInspect { ${buffers.map((b) => MEMBER[b]).join(', ')} };
struct HostPack { size: vec2u, base: array<vec4i, 2> };
@group(1) @binding(0) var<uniform> hostPack: HostPack;
@group(1) @binding(1) var<storage, read_write> hostOut: array<f32>;
${count ? '@group(1) @binding(2) var<storage, read_write> hostBad: atomic<u32>;' : ''}
fn hostFin(x: f32) -> bool { return (bitcast<u32>(x) & 0x7f800000u) != 0x7f800000u; }
${code}
@compute @workgroup_size(8, 8) fn hostPackMain(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= hostPack.size.x || g.y >= hostPack.size.y) { return; }
  let s = hostInspect(vec2i(g.xy)); let i = i32(g.y * hostPack.size.x + g.x);
${buffers
  .map((b, k) => {
    const n = CHANNELS[b];
    return `  { let b = hostPack.base[${k >> 2}][${k & 3}]; if (b >= 0) { ${list
      .filter((l) => l[0] === b)
      .map(([, e, c]) => `hostOut[b + i * ${n} + ${c}] = ${b === 'hdr' ? e : `select(0.0, ${e}, hostFin(${e}))`};`)
      .join(' ')} } }`;
  })
  .join('\n')}
${count ? '  if (!(hostFin(s.hdr.x) && hostFin(s.hdr.y) && hostFin(s.hdr.z))) { atomicAdd(&hostBad, 1u); }' : ''}
}`;
  const pipe = await pipelines.compute('host.inspect' + (uid || ''), { code: src, entryPoint: 'hostPackMain' }).promise;
  const U = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bad = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  let out = null,
    chain = Promise.resolve();
  const run = async (names, groups, w, h) => {
    const u = new Int32Array(12).fill(-1);
    u[0] = w;
    u[1] = h;
    u[2] = u[3] = 0;
    let n = 0;
    const off = {};
    for (const k of names) {
      const j = buffers.indexOf(k);
      if (j < 0) throw new Error(`no buffer ${k}`);
      u[4 + j] = off[k] = n;
      n += w * h * CHANNELS[k];
    }
    if (!out || out.size < n * 4) {
      out?.destroy();
      out = device.createBuffer({ size: Math.max(16, n * 4), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    }
    device.queue.writeBuffer(U, 0, u);
    device.queue.writeBuffer(bad, 0, new Uint32Array(4));
    const bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(1),
      entries: (count ? [U, out, bad] : [U, out]).map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const e = device.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(pipe);
    if (groups) p.setBindGroup(0, groups);
    p.setBindGroup(1, bg);
    p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    p.end();
    device.queue.submit([e.finish()]);
    const [all, nb] = await Promise.all([
      readBuffer(device, out, Math.max(4, n * 4)),
      count ? readBuffer(device, bad, 4, Uint32Array) : null,
    ]);
    const r = { width: w, height: h };
    for (const k of names) r[k] = all.subarray(off[k], off[k] + w * h * CHANNELS[k]);
    if (nb) api.nonFinite = nb[0];
    return r;
  };
  const api = {
    pipeline: pipe,
    nonFinite: 0,
    bind: (entries, g = 0) => device.createBindGroup({ layout: pipe.getBindGroupLayout(g), entries }),
    read: (names, groups, w, h) => (chain = chain.catch(() => {}).then(() => run(names, groups, w, h))),
    dispose() {
      out?.destroy();
      U.destroy();
      bad.destroy();
    },
  };
  return api;
}

const PRESENT = `@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(src, vec2i(p.xy), 0); }`;

export async function createWebGPU(canvas, cfg, onError, capture) {
  if (!navigator.gpu) throw new Error('WebGPU is not available in this browser');
  const adapter =
    (!capture && (await earlyAdapter())) ||
    (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }));
  if (!adapter) throw new Error('No WebGPU adapter');
  for (const f of cfg.features || [])
    if (!adapter.features.has(f)) throw new Error(`WebGPU feature '${f}' is required`);
  const optional = cfg.optionalFeatures === 'all' ? [...adapter.features] : cfg.optionalFeatures || [];
  const requiredFeatures = [
    ...new Set([
      ...(cfg.features || []),
      ...optional.filter((f) => adapter.features.has(f) && !f.startsWith('chromium-experimental')),
    ]),
  ];
  const requiredLimits = {};
  const L = adapter.limits;
  const want =
    cfg.limits === undefined || cfg.limits === 'max'
      ? Object.fromEntries(MAXED.filter((k) => L[k] !== undefined).map((k) => [k, L[k]]))
      : cfg.limits;
  for (const k in want) if (L[k] !== undefined) requiredLimits[k] = Math.min(want[k], L[k]);
  const early = capture ? null : await adoptAhead({ requiredFeatures, requiredLimits });
  const device = early
    ? early.device
    : await adapter
        .requestDevice({ requiredFeatures, requiredLimits })
        .catch(async () =>
          (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })).requestDevice({
            requiredFeatures,
            requiredLimits,
          }),
        );
  device.addEventListener('uncapturederror', (e) => onError(e.error.message));
  const st = { disposed: false, lost: false };
  device.lost.then((i) => {
    if (!st.disposed) {
      st.lost = true;
      onError('GPU device lost: ' + (i.message || i.reason));
    }
  });
  const memory = trackMemory(device);
  const context = canvas.getContext('webgpu');
  if (!context) {
    device.destroy();
    throw new Error('Could not get a WebGPU canvas context');
  }
  const preferred = navigator.gpu.getPreferredCanvasFormat();
  const retain = cfg.retain !== false || capture,
    format = retain ? 'rgba8unorm' : cfg.format || preferred;
  const swap = retain && preferred !== format;
  context.configure({
    device,
    format: swap ? preferred : format,
    alphaMode: 'opaque',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | (retain && !swap ? GPUTextureUsage.COPY_DST : 0),
  });
  let target = null,
    view = null,
    blit = null,
    group = null;
  if (swap) {
    const module = device.createShaderModule({ label: 'host.present', code: PRESENT });
    blit = await device.createRenderPipelineAsync({
      label: 'host.present',
      layout: 'auto',
      vertex: { module },
      fragment: { module, targets: [{ format: preferred }] },
    });
  }
  const show = (e) => {
    const out = context.getCurrentTexture();
    if (!blit) return e.copyTextureToTexture({ texture: target }, { texture: out }, [target.width, target.height]);
    const p = e.beginRenderPass({
      label: 'host.present',
      colorAttachments: [{ view: out.createView(), loadOp: 'clear', storeOp: 'store' }],
    });
    p.setPipeline(blit);
    p.setBindGroup(0, group);
    p.draw(3);
    p.end();
  };
  return {
    api: 'webgpu',
    adapter,
    device,
    format,
    memory,
    features: new Set(requiredFeatures),
    get lost() {
      return st.lost;
    },
    resize(w, h) {
      if (!retain) return;
      target?.destroy();
      target = device.createTexture({
        label: 'host.output',
        size: [w, h],
        format,
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT |
          GPUTextureUsage.STORAGE_BINDING |
          GPUTextureUsage.COPY_SRC |
          GPUTextureUsage.TEXTURE_BINDING,
      });
      view = target.createView();
      if (blit)
        group = device.createBindGroup({
          layout: blit.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: view }],
        });
    },
    begin(frame) {
      frame.encoder = device.createCommandEncoder();
      if (retain) {
        frame.output = target;
        frame.outputView = view;
      } else {
        frame.output = context.getCurrentTexture();
        frame.outputView = frame.output.createView();
      }
    },
    end(frame, present = true) {
      if (retain && present) show(frame.encoder);
      device.queue.submit([frame.encoder.finish()]);
      frame.encoder = null;
    },
    present() {
      if (!retain) return;
      const e = device.createCommandEncoder();
      show(e);
      device.queue.submit([e.finish()]);
    },
    async readPixels() {
      if (!target) throw new Error('readPixels needs gpu.retain or a readPixels() on the engine');
      const px = await readTexture(device, target, 4);
      for (let i = 3; i < px.length; i += 4) px[i] = 255;
      return px;
    },
    done: () => device.queue.onSubmittedWorkDone(),
    dispose() {
      st.disposed = true;
      try {
        context.unconfigure();
      } catch {}
      device.destroy();
    },
  };
}
