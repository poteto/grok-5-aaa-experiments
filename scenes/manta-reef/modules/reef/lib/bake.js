import { shaderModule } from '../../../engine/gpu.js';

export const TILE_NOISE_WGSL = `
fn tHash(p: vec2i, seed: u32) -> u32 {
  var h = (u32(p.x) * 0x8da6b343u) ^ (u32(p.y) * 0xd8163841u) ^ (seed * 0xcb1ab31fu);
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  return h;
}
fn tHash1(p: vec2i, seed: u32) -> f32 { return f32(tHash(p, seed) & 0xffffffu) / 16777216.0; }
fn tHash2(p: vec2i, seed: u32) -> vec2f { let h = tHash(p, seed); return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0; }
fn tWrap(p: vec2i, per: vec2i) -> vec2i { return ((p % per) + per) % per; }
//
fn tGNoise(uv: vec2f, per: vec2i, seed: u32) -> f32 {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = array<f32, 4>();
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let a = tHash1(tWrap(i + o, per), seed) * 6.2831853;
    r[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o));
  }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y) * 1.41;
}
fn tFbm(uv: vec2f, per: vec2i, oct: i32, seed: u32) -> f32 {
  var s = 0.0; var a = 0.5; var n = 0.0; var p = per;
  for (var i = 0; i < oct; i++) { s += a * tGNoise(uv, p, seed + u32(i) * 17u); n += a; a *= 0.5; p *= 2; }
  return s / n;
}
//
fn tWorley(uv: vec2f, per: vec2i, seed: u32, jitter: f32) -> vec4f {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  var f1 = 9.0; var f2 = 9.0; var id = 0.0; var id2 = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2i(x, y); let c = tWrap(i + g, per);
    let o = vec2f(g) + 0.5 + (tHash2(c, seed) - 0.5) * jitter - f;
    let d = length(o);
    if (d < f1) { f2 = f1; id2 = id; f1 = d; id = tHash1(c, seed + 91u); } else if (d < f2) { f2 = d; id2 = tHash1(c, seed + 91u); }
  } }
  return vec4f(f1, f2, id, id2);
}
`;

const VS = `
struct BOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn bvs(@builtin(vertex_index) i: u32) -> BOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: BOut; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
@group(0) @binding(0) var<uniform> bakeU: vec4f; //
`;

const states = new WeakMap();
function state(device) {
  let st = states.get(device);
  if (st) return st;
  const bgl = device.createBindGroupLayout({
    label: 'bake',
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  });
  const mipBgl = device.createBindGroupLayout({
    label: 'mips',
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    ],
  });
  st = {
    bgl,
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    mipBgl,
    mipLayout: device.createPipelineLayout({ bindGroupLayouts: [mipBgl] }),
    smp: device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    }),
    pipes: new Map(),
    mips: new Map(),
    pending: [],
  };
  states.set(device, st);
  return st;
}

export function deferBake(device, promise) {
  promise.catch(() => {});
  state(device).pending.push(promise);
  return promise;
}

export async function flushBakes(device) {
  const st = state(device);
  while (st.pending.length) await Promise.all(st.pending.splice(0));
}

function bakeDesc(device, st, { label = 'bake', formats = ['rgba8unorm'], wgsl, mrt = false }) {
  const fs = mrt
    ? `@fragment fn bfs(i: BOut) -> BakeOut { return bake(i.uv, i32(bakeU.x)); }`
    : `@fragment fn bfs(i: BOut) -> @location(0) vec4f { return bake(i.uv, i32(bakeU.x)); }`;
  const mod = shaderModule(device, VS + TILE_NOISE_WGSL + wgsl + fs, label);
  return {
    label,
    layout: st.layout,
    vertex: { module: mod, entryPoint: 'bvs' },
    fragment: { module: mod, entryPoint: 'bfs', targets: formats.map((format) => ({ format })) },
    primitive: { topology: 'triangle-list' },
  };
}
function mipDesc(device, st, format) {
  const mod = shaderModule(
    device,
    VS.replace('@group(0) @binding(0) var<uniform> bakeU: vec4f;', '') +
      `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn mfs(i: BOut) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`,
    'mips',
  );
  return {
    label: 'mips',
    layout: st.mipLayout,
    vertex: { module: mod, entryPoint: 'bvs' },
    fragment: { module: mod, entryPoint: 'mfs', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  };
}
function compile(device, map, key, desc) {
  let e = map.get(key);
  if (!e) {
    e = { desc: desc(), pipe: null };
    e.ready = device.createRenderPipelineAsync(e.desc).then(
      (p) => (e.pipe ||= p),
      () => (e.pipe ||= device.createRenderPipeline(e.desc)),
    );
    map.set(key, e);
  }
  return e;
}
const now = (device, e) => (e.pipe ||= device.createRenderPipeline(e.desc));
const bakeKey = (o) => (o.mrt ? 'm' : 's') + (o.formats || ['rgba8unorm']).join() + o.wgsl;

export function prepareBake(device, opts) {
  const st = state(device);
  const e = compile(device, st.pipes, bakeKey(opts), () => bakeDesc(device, st, opts));
  const all = [e.ready];
  if (opts.mipmap !== false)
    for (const f of new Set(opts.formats || ['rgba8unorm']))
      all.push(compile(device, st.mips, f, () => mipDesc(device, st, f)).ready);
  return Promise.all(all).then((r) => r[0]);
}

function makeTargets(device, { label = 'bake', size = 512, layers = 1, formats = ['rgba8unorm'], mipmap = true }) {
  const mips = mipmap ? Math.floor(Math.log2(size)) + 1 : 1;
  const texs = formats.map((format, k) =>
    device.createTexture({
      label: `${label}${k}`,
      size: [size, size, layers],
      format,
      mipLevelCount: mips,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    }),
  );
  return { texs, mips };
}

function runBake(
  device,
  st,
  pipe,
  texs,
  mips,
  { label = 'bake', size = 512, layers = 1, formats = ['rgba8unorm'], mipmap = true, user = [0, 0] },
) {
  const enc = device.createCommandEncoder({ label });
  for (let l = 0; l < layers; l++) {
    const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ub, 0, new Float32Array([l, size, user[0], user[1]]));
    const bg = device.createBindGroup({ layout: st.bgl, entries: [{ binding: 0, resource: { buffer: ub } }] });
    const pass = enc.beginRenderPass({
      colorAttachments: texs.map((t) => ({
        view: t.createView({
          dimension: '2d',
          baseArrayLayer: l,
          arrayLayerCount: 1,
          baseMipLevel: 0,
          mipLevelCount: 1,
        }),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
    });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg);
    pass.draw(3);
    pass.end();
  }
  if (mipmap) for (let k = 0; k < texs.length; k++) genMips(device, enc, texs[k], formats[k], layers, mips);
  device.queue.submit([enc.finish()]);
  return texs;
}

export function bakeTextures(device, opts) {
  const st = state(device);
  const { texs, mips } = makeTargets(device, opts);
  if (opts.lazy) {
    deferBake(
      device,
      prepareBake(device, opts).then((pipe) => runBake(device, st, pipe, texs, mips, opts)),
    );
    return texs;
  }
  const e = st.pipes.get(bakeKey(opts));
  const pipe = e ? now(device, e) : device.createRenderPipeline(bakeDesc(device, st, opts));
  return runBake(device, st, pipe, texs, mips, opts);
}

export function genMips(device, enc, tex, format, layers, mips) {
  const st = state(device);
  let e = st.mips.get(format);
  if (!e) {
    const desc = mipDesc(device, st, format);
    const pipe = device.createRenderPipeline(desc);
    st.mips.set(format, (e = { desc, pipe, ready: Promise.resolve(pipe) }));
  }
  const pipe = now(device, e);
  for (let l = 0; l < layers; l++)
    for (let m = 1; m < mips; m++) {
      const view = (lv) =>
        tex.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: lv, mipLevelCount: 1 });
      const bg = device.createBindGroup({
        layout: st.mipBgl,
        entries: [
          { binding: 0, resource: view(m - 1) },
          { binding: 1, resource: st.smp },
        ],
      });
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: view(m), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
    }
}
