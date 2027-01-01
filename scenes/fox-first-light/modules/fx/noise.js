import { shader } from '../../engine/gpu.js';

const GEN = /* wgsl */ `
@group(0) @binding(0) var outA: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(1) var outB: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> U: vec4f;

fn hu(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn h3(c: vec3i, per: i32, seed: u32) -> vec3f {
  let w = vec3u(((c % per) + per) % per);
  let a = hu(w.x + hu(w.y + hu(w.z + hu(seed))));
  let b = hu(a); let d = hu(b);
  return vec3f(f32(a & 0xffffu), f32(b & 0xffffu), f32(d & 0xffffu)) / 65535.0;
}
fn gnoise(p: vec3f, per: i32, seed: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var acc = 0.0;
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let g = normalize(h3(i + o, per, seed) * 2.0 - 1.0 + 1e-4);
    v[k] = dot(g, f - vec3f(o));
  }
  let x0 = mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y);
  let x1 = mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y);
  return mix(x0, x1, u.z) * 1.6;
}
fn worley(p: vec3f, per: i32, seed: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p);
  var d = 1e9;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z);
    let c = vec3f(o) + h3(i + o, per, seed) - f;
    d = min(d, dot(c, c));
  } } }
  return sqrt(d);
}
fn fbm(p: vec3f, per: i32, oct: i32, seed: u32) -> f32 {
  var s = 0.0; var a = 0.5; var f = 1;
  for (var k = 0; k < oct; k++) { s += a * gnoise(p * f32(f), per * f, seed + u32(k) * 7u); a *= 0.5; f *= 2; }
  return s;
}
fn wfbm(p: vec3f, per: i32, seed: u32) -> f32 {
  return (1.0 - worley(p, per, seed)) * 0.625 + (1.0 - worley(p * 2.0, per * 2, seed + 1u)) * 0.25 + (1.0 - worley(p * 4.0, per * 4, seed + 2u)) * 0.125;
}
fn potential(p: vec3f, seed: u32) -> vec3f {
  return vec3f(fbm(p, 4, 3, seed), fbm(p, 4, 3, seed + 31u), fbm(p, 4, 3, seed + 67u));
}

@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = U.x;
  if (f32(id.x) >= n) { return; }
  let uvw = (vec3f(id) + 0.5) / n;
  let seed = u32(U.y);
  // A
  let pf = fbm(uvw * 4.0, 4, 5, seed) * 0.5 + 0.5;
  let wf = wfbm(uvw * 4.0, 4, seed + 11u);
  let pw = clamp(remap(pf, wf - 1.0, 1.0, 0.0, 1.0), 0.0, 1.0);
  let wf2 = wfbm(uvw * 6.0, 6, seed + 21u);
  // wispy: domain warped ridged gradient noise
  let w = vec3f(fbm(uvw * 3.0, 3, 3, seed + 41u), fbm(uvw * 3.0, 3, 3, seed + 43u), fbm(uvw * 3.0, 3, 3, seed + 47u));
  var ridge = 0.0; var a = 0.5; var f = 1;
  for (var k = 0; k < 4; k++) {
    let g = gnoise(uvw * 4.0 * f32(f) + w * 1.5, 4 * f, seed + 51u + u32(k));
    ridge += a * (1.0 - abs(g) * 1.6); a *= 0.5; f *= 2;
  }
  let plain = fbm(uvw * 8.0, 8, 4, seed + 61u) * 0.5 + 0.5;
  textureStore(outA, id, vec4f(pw, wf2, clamp(ridge, 0.0, 1.0), plain));
  // B: curl
  let e = 1.0 / n;
  let p = uvw * 4.0;
  let h = e * 4.0;
  let dx = (potential(p + vec3f(h, 0, 0), seed + 71u) - potential(p - vec3f(h, 0, 0), seed + 71u)) / (2.0 * h);
  let dy = (potential(p + vec3f(0, h, 0), seed + 71u) - potential(p - vec3f(0, h, 0), seed + 71u)) / (2.0 * h);
  let dz = (potential(p + vec3f(0, 0, h), seed + 71u) - potential(p - vec3f(0, 0, h), seed + 71u)) / (2.0 * h);
  let c = vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
  let wh = 1.0 - worley(uvw * 16.0, 16, seed + 81u);
  textureStore(outB, id, vec4f(clamp(c * 0.18 + 0.5, vec3f(0.0), vec3f(1.0)), wh));
}
fn remap(v: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (v - a) / (b - a) * (d - c); }
`;

const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_3d<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(dst);
  if (any(id >= n)) { return; }
  var s = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) { s += textureLoad(src, id * 2u + vec3u(k & 1u, (k >> 1u) & 1u, (k >> 2u) & 1u), 0); }
  textureStore(dst, id, s / 8.0);
}`;

export function makeNoiseVolumes(device, seed, N = 128) {
  {
    const pre = shelf.take(device, 'noise', N === 128 ? seed : false);
    if (pre) return pre;
  }
  const mips = Math.log2(N) + 1;
  const mk = (label) =>
    device.createTexture({
      size: [N, N, N],
      dimension: '3d',
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
      label,
    });
  const A = mk('fxNoiseA'),
    B = mk('fxNoiseB');
  const view = (t, m) => t.createView({ dimension: '3d', baseMipLevel: m, mipLevelCount: 1 });
  const gen = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader(device, GEN, 'fxNoiseGen'), entryPoint: 'main' },
  });
  const mip = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader(device, MIP, 'fxNoiseMip'), entryPoint: 'main' },
  });
  const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ub, 0, new Float32Array([N, seed % 10000, 0, 0]));
  const enc = device.createCommandEncoder();
  const cp = enc.beginComputePass();
  cp.setPipeline(gen);
  cp.setBindGroup(
    0,
    device.createBindGroup({
      layout: gen.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: view(A, 0) },
        { binding: 1, resource: view(B, 0) },
        { binding: 2, resource: { buffer: ub } },
      ],
    }),
  );
  cp.dispatchWorkgroups(N / 4, N / 4, N / 4);
  cp.setPipeline(mip);
  for (const t of [A, B])
    for (let m = 1; m < mips; m++) {
      cp.setBindGroup(
        0,
        device.createBindGroup({
          layout: mip.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: view(t, m - 1) },
            { binding: 1, resource: view(t, m) },
          ],
        }),
      );
      const s = Math.max(1, Math.ceil((N >> m) / 4));
      cp.dispatchWorkgroups(s, s, s);
    }
  cp.end();
  device.queue.submit([enc.finish()]);
  return { A, B, viewA: A.createView({ dimension: '3d' }), viewB: B.createView({ dimension: '3d' }) };
}

import { shelf } from '../../engine/compile.js';
