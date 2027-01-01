import { computePipeline } from './gpu.js';
import { whenReady } from './loader.js';

const NOISE_GEN = /* wgsl */ `
fn h3(p: vec3u, seed: u32) -> vec3f {
  var v = p * 1664525u + 1013904223u + seed * 2654435761u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v) / 4294967295.0;
}
fn wrap(i: vec3i, per: i32) -> vec3u { return vec3u(((i % per) + per) % per); }
fn gradP(i: vec3i, per: i32, seed: u32) -> vec3f { return normalize(h3(wrap(i, per), seed) * 2.0 - 1.0 + 1e-4); }
fn perlin(p: vec3f, per: i32, seed: u32) -> f32 {
  let i = vec3i(floor(p)); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  let n000 = dot(gradP(i, per, seed), f);
  let n100 = dot(gradP(i + vec3i(1, 0, 0), per, seed), f - vec3f(1, 0, 0));
  let n010 = dot(gradP(i + vec3i(0, 1, 0), per, seed), f - vec3f(0, 1, 0));
  let n110 = dot(gradP(i + vec3i(1, 1, 0), per, seed), f - vec3f(1, 1, 0));
  let n001 = dot(gradP(i + vec3i(0, 0, 1), per, seed), f - vec3f(0, 0, 1));
  let n101 = dot(gradP(i + vec3i(1, 0, 1), per, seed), f - vec3f(1, 0, 1));
  let n011 = dot(gradP(i + vec3i(0, 1, 1), per, seed), f - vec3f(0, 1, 1));
  let n111 = dot(gradP(i + vec3i(1, 1, 1), per, seed), f - vec3f(1, 1, 1));
  r = mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
  return r;
}
fn worley(p: vec3f, per: i32, seed: u32) -> vec2f {
  let i = vec3i(floor(p)); let f = fract(p);
  var f1 = 8.0; var f2 = 8.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z);
    let c = vec3f(o) + h3(wrap(i + o, per), seed) - f;
    let d = dot(c, c);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  } } }
  return sqrt(vec2f(f1, f2));
}
fn perlinFbm(p: vec3f, per: i32, oct: i32, seed: u32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var pr = per; var n = 0.0;
  for (var o = 0; o < oct; o++) { s += a * perlin(q, pr, seed + u32(o) * 7u); n += a; q *= 2.0; pr *= 2; a *= 0.5; }
  return s / n;
}
fn worleyFbm(p: vec3f, per: i32, seed: u32) -> f32 {
  return (1.0 - worley(p, per, seed).x) * 0.625 + (1.0 - worley(p * 2.0, per * 2, seed + 1u).x) * 0.25 + (1.0 - worley(p * 4.0, per * 4, seed + 2u).x) * 0.125;
}
fn remap(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (x - a) * (d - c) / (b - a); }
`;

const GEN2D =
  NOISE_GEN +
  /* wgsl */ `
@group(0) @binding(0) var outTex: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var<uniform> seedU: vec4u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(outTex);
  if (any(id.xy >= size)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  let s = seedU.x;
  let p = vec3f(uv * 8.0, 0.5);
  let pf = perlinFbm(p, 8, 6, s) * 0.5 + 0.5;
  let w = worley(vec3f(uv * 12.0, 0.5), 12, s + 11u);
  let white = h3(vec3u(id.xy, 3u), s).x;
  textureStore(outTex, id.xy, vec4f(saturate(pf * 1.6 - 0.3), saturate(w.x), saturate((w.y - w.x) * 1.5), white));
}`;

const GEN3D =
  NOISE_GEN +
  /* wgsl */ `
@group(0) @binding(0) var outVol: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(1) var<uniform> seedU: vec4u;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(outVol);
  if (any(id >= size)) { return; }
  let q = (vec3f(id) + 0.5) / vec3f(size);
  let s = seedU.x;
  let pf = perlinFbm(q * 4.0, 4, 5, s) * 0.5 + 0.5;
  let wf = worleyFbm(q * 4.0, 4, s + 3u);
  let pw = saturate(remap(pf, wf - 1.0, 1.0, 0.0, 1.0));
  let wl = worleyFbm(q * 6.0, 6, s + 5u);
  let wh = worleyFbm(q * 12.0, 12, s + 9u);
  textureStore(outVol, id, vec4f(pw, wl, wh, saturate(pf * 1.4 - 0.2)));
}`;

export function generateNoiseTextures(device, seed = 1) {
  const tex2d = device.createTexture({
    label: 'noise2d',
    size: [256, 256],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const tex3d = device.createTexture({
    label: 'noise3d',
    size: [64, 64, 64],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ub, 0, new Uint32Array([seed, 0, 0, 0]));
  const pipes = [
    computePipeline(device, null, { label: 'noisegen2d', code: GEN2D, later: true }),
    computePipeline(device, null, { label: 'noisegen3d', code: GEN3D, later: true }),
  ];
  whenReady(device, pipes, (p2, p3) => {
    const enc = device.createCommandEncoder();
    let pass = enc.beginComputePass();
    pass.setPipeline(p2);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: p2.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tex2d.createView() },
          { binding: 1, resource: { buffer: ub } },
        ],
      }),
    );
    pass.dispatchWorkgroups(32, 32);
    pass.setPipeline(p3);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: p3.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tex3d.createView() },
          { binding: 1, resource: { buffer: ub } },
        ],
      }),
    );
    pass.dispatchWorkgroups(16, 16, 16);
    pass.end();
    device.queue.submit([enc.finish()]);
  });
  return { tex2d, tex3d };
}
