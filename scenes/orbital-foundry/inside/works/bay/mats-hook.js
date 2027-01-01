import { l2Wgsl } from './l2-tex.js';
import * as FB from './foil-bay.js';

import { NOISE, mips } from './bake.js';
const fail = (what, e) => {
  const m = what + ': ' + (e?.message || e);
  (globalThis.__bayFailed ||= []).push(m);
  console.error('bay ' + m);
};

const cacheSpec = (c) => {
  if (!c || !c.wgsl) return null;
  const size = Math.min(4096, Math.max(64, 2 ** Math.round(Math.log2(c.size || 2048))));
  return {
    size,
    layers: Math.min(16, Math.max(1, c.layers | 0 || 4)),
    mode: c.mode === 'raw' ? 'raw' : 'relief',
    wgsl: c.wgsl,
  };
};
const cacheCode = ({ size, mode }) => {
  const SRC = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
fn ld(p: vec2i, l: i32) -> vec4f { return textureLoad(src, (p + vec2i(${size})) % vec2i(${size}), l, 0); }
fn raw(p: vec2i, l: i32) -> vec4f {
  let c = ld(p, l);
  ${
    mode === 'raw'
      ? 'return c;'
      : `let g = vec2f(ld(p + vec2i(1, 0), l).x - ld(p - vec2i(1, 0), l).x, ld(p + vec2i(0, 1), l).x - ld(p - vec2i(0, 1), l).x);
  return vec4f(g, c.x, c.y);`
  }
}`;
  const st = Math.max(1, size / 256);
  return {
    stat:
      SRC +
      `
@group(0) @binding(1) var<storage, read_write> st: array<vec4f>;
var<workgroup> A: array<vec4f, 256>; var<workgroup> B: array<vec4f, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  let l = i32(wg.x); var a = vec4f(0); var b = vec4f(0);
  for (var i = 0u; i < 256u; i++) {
    let j = li * 256u + i; let p = vec2i(i32((j % 256u) * ${st}u + (j * 7u + li) % ${st}u), i32((j / 256u) * ${st}u + (j * 3u + j / 256u) % ${st}u));
    let v = raw(p, l); a += v; b += v * v;
  }
  A[li] = a / 256.0; B[li] = b / 256.0; workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) { if (li < s) { A[li] += A[li + s]; B[li] += B[li + s]; } workgroupBarrier(); }
  if (li == 0u) {
    let m = A[0] / 256.0; let sd = sqrt(max(B[0] / 256.0 - m * m, vec4f(1e-12)));
    let g = sqrt((sd.x * sd.x + sd.y * sd.y) * 0.5);
    st[l * 2] = vec4f(0.0, 0.0, m.zw); st[l * 2 + 1] = vec4f(g, g, sd.zw);
  }
}`,
    out:
      SRC +
      `
@group(0) @binding(1) var<storage, read> st: array<vec4f>;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let l = i32(g.z); var o = raw(vec2i(g.xy), l);
  ${mode === 'raw' ? 'o += st[0] * 0.0;' : 'o = (o - st[l * 2]) / st[l * 2 + 1] * 0.16 + 128.0 / 255.0;'}
  textureStore(dst, g.xy, g.z, saturate(o));
}`,
  };
};
async function bakeCache(device, C) {
  const { size, layers } = C,
    levels = Math.log2(size) + 1,
    U = GPUTextureUsage;
  const pipe = async (code, label) => {
    const m = device.createShaderModule({ code, label });
    const err = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
    if (err.length) throw new Error(label + ': ' + err.map((x) => x.lineNum + ': ' + x.message).join('\n'));
    return device.createComputePipelineAsync({ label, layout: 'auto', compute: { module: m, entryPoint: 'main' } });
  };
  const GEN =
    NOISE +
    '\n' +
    C.wgsl +
    `
@group(0) @binding(0) var hcOut: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  textureStore(hcOut, g.xy, g.z, hardBake((vec2f(g.xy) + 0.5) / ${size}.0, 1.0 / ${size}.0, g.z));
}`;
  const K = cacheCode(C);
  const [pg, ps, po] = await Promise.all([
    pipe(GEN, 'bay-hard-gen'),
    pipe(K.stat, 'bay-hard-stat'),
    pipe(K.out, 'bay-hard-out'),
  ]);
  const tmp = device.createTexture({
    size: [size, size, layers],
    format: 'rgba16float',
    usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
  });
  const tex = device.createTexture({
    size: [size, size, layers],
    mipLevelCount: levels,
    format: 'rgba8unorm',
    usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
  });
  const st = device.createBuffer({ size: layers * 32, usage: GPUBufferUsage.STORAGE });
  const tv = tmp.createView({ dimension: '2d-array' });
  const enc = device.createCommandEncoder(),
    p = enc.beginComputePass();
  const run = (pl, res, x, y, z) => {
    p.setPipeline(pl);
    p.setBindGroup(
      0,
      device.createBindGroup({
        layout: pl.getBindGroupLayout(0),
        entries: res.map((resource, binding) => ({ binding, resource })),
      }),
    );
    p.dispatchWorkgroups(x, y, z);
  };
  run(pg, [tv], size / 8, size / 8, layers);
  run(ps, [tv, { buffer: st }], layers, 1, 1);
  run(
    po,
    [tv, { buffer: st }, tex.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 })],
    size / 8,
    size / 8,
    layers,
  );
  p.end();
  device.queue.submit([enc.finish()]);
  await mips(device, tex, size, layers, levels);
  tmp.destroy();
  st.destroy();
  return tex;
}

const KIT = globalThis.__texkit?.streamSurface && globalThis.__texkit?.texPass ? globalThis.__texkit : null;
const registered = new Map();
/*                                                                                                          */
export function bayStream(specs) {
  if (!KIT || !specs) return null;
  const out = {};
  for (const [name, spec] of Object.entries(specs)) {
    out[name] = KIT.streamSurface(name, spec);
    registered.set(out[name], name);
  }
  return out;
}
const live = () => {
  if (!KIT) return false;
  const L = globalThis.__streamReg?.list;
  if (!registered.size) return !!L?.size;
  for (const k of registered.keys()) if (L && !L.has(k)) return false;
  return true;
};
const APPLY = `
//                                                         
fn bayApply(s0: S, d: TxS, k: f32) -> S {
  var s = s0; let w = saturate(k * d.mask);
  if (d.mul > 0.5) { s.alb *= mix(vec3f(1.0), d.color, w); s.rough += d.rough * w; s.ao *= mix(1.0, d.cavity, w); }
  else { s.alb = mix(s.alb, d.color, w); s.rough = mix(s.rough, d.rough, w); s.ao = mix(s.ao, d.cavity, w); }
  s.bump += -d.n.xy / max(d.n.z, 0.2) * w;
  let a = s.rough * s.rough; s.rough = sqrt(sqrt(min(a * a + 2.0 * d.variance * w, 1.0)));
  return s;
}
`;
const SAMPLES = /\btx_(stream|sample|normal|layer|lod|mask|tri|relief|q)\w*\s*\(/;
const APPLY_BAY = 'fn tx_applyBay(s0: S, d: TxS, k: f32) -> S { return bayApply(s0, d, k); }\n';
const FRAME = `
var<private> hdT: vec3f; var<private> hdB: vec3f; var<private> hdCurv: f32; var<private> hdMat: u32;
`;
export const FRAME_SET = `
  hdT = Tg; hdB = Bt; hdMat = mi;
  hdCurv = 0.0; if (abs(det) > 1e-14) { hdCurv = length(((nb - na) * d2.y - (nc - na) * d1.y) / det); }
`;
/*                                                           */
export async function prepareHooks(device, HD, soft) {
  const C = cacheSpec(HD.HARD_CACHE);
  let tex = null;
  if (C) {
    try {
      tex = await bakeCache(device, C);
    } catch (e) {
      fail('hard cache', e);
    }
  }
  let stream = live();
  if (stream) {
    await globalThis.__stream?.ready?.();
    stream = !!globalThis.__texkitReg?.live?.sb || !!globalThis.__streamReg?.live;
  }
  const build = (useStream) => {
    let code = FRAME;
    if (tex) {
      const dec = C.mode === 'raw' ? 'v' : '(v - 128.0 / 255.0) / 0.16';
      code += `@group(0) @binding(12) var hcT: texture_2d_array<f32>;
fn hardCacheG(l: i32, p: vec2f, dx: vec2f, dy: vec2f) -> vec4f { let v = textureSampleGrad(hcT, sm, p, l, dx, dy); return ${dec}; }
fn hardCache2(l: i32, p: vec2f, tile: vec2f) -> vec4f { let s = 1.0 / tile; return hardCacheG(l, p * s, gdx * s, gdy * s); }
fn hardCache(l: i32, p: vec2f, tile: f32) -> vec4f { return hardCache2(l, p, vec2f(tile)); }
`;
    }
    if (useStream) code += APPLY;
    const opts = {
      frame: true,
      mat: true,
      cache: tex ? { size: C.size, layers: C.layers, mode: C.mode } : null,
      stream: useStream,
    };
    code +=
      (soft ? soft(opts) : '') +
      '\n' +
      (HD.hardWgsl ? HD.hardWgsl(opts) : HD.HARD_WGSL) +
      '\n' +
      FB.foilBayWgsl(opts) +
      '\n' +
      l2Wgsl(opts);
    /*bay-guard*/ if (useStream && !SAMPLES.test(code)) return build(false);
    if (useStream && !/fn\s+tx_applyBay/.test(code)) code += APPLY_BAY;
    return { opts, code };
  };
  return {
    stream,
    layout: tex ? [{ binding: 12, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } }] : [],
    bind: tex ? [{ binding: 12, resource: tex.createView({ dimension: '2d-array' }) }] : [],
    /*                                                                       */
    async wire(make, useStream = stream) {
      const b = build(useStream),
        code = make(b.code);
      if (!b.opts.stream) return { code, layouts: [], groups: [] };
      const P = await KIT.texPass(code, { group: 1, base: 0, visibility: GPUShaderStage.FRAGMENT, device });
      await P.ready;
      return { code: P.code, layouts: [P.layout], groups: [P.bindGroup] };
    },
    fail,
  };
}
/*foil-hook*/
