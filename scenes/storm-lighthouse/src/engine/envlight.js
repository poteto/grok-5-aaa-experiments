import { computePipeline, fullscreenPipeline } from './gpu.js';
import { whenReady } from './loader.js';

export const ENV_SIZE = 256;
export const ENV_MIP_COUNT = 9;

const CUBE_DIR = /* wgsl */ `
fn cubeDir(face: u32, uv: vec2f) -> vec3f {
  let c = uv * 2.0 - 1.0;
  switch face {
    case 0u: { return normalize(vec3f(1.0, -c.y, -c.x)); }
    case 1u: { return normalize(vec3f(-1.0, -c.y, c.x)); }
    case 2u: { return normalize(vec3f(c.x, 1.0, c.y)); }
    case 3u: { return normalize(vec3f(c.x, -1.0, -c.y)); }
    case 4u: { return normalize(vec3f(c.x, -c.y, 1.0)); }
    default: { return normalize(vec3f(-c.x, -c.y, -1.0)); }
  }
}`;
export { CUBE_DIR };

const PREFILTER =
  CUBE_DIR +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> u: vec4f; //
const PI: f32 = 3.14159265;
fn radicalInverse(b0: u32) -> f32 {
  var b = b0;
  b = (b << 16u) | (b >> 16u);
  b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u);
  b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u);
  b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u);
  return f32(b) * 2.3283064365386963e-10;
}
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let n = cubeDir(u32(u.y), i.uv);
  let rough = u.x;
  if (rough < 0.01) { return textureSampleLevel(src, smp, n, 0.0); }
  let a = rough * rough;
  let up = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.999);
  let tx = normalize(cross(up, n)); let ty = cross(n, tx);
  var sum = vec3f(0.0); var wsum = 0.0;
  let N = 48u;
  for (var k = 0u; k < N; k++) {
    let xi = vec2f(f32(k) / f32(N), radicalInverse(k));
    let phi = 2.0 * PI * xi.x;
    let cosT = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));
    let sinT = sqrt(1.0 - cosT * cosT);
    let h = tx * (cos(phi) * sinT) + ty * (sin(phi) * sinT) + n * cosT;
    let l = 2.0 * dot(n, h) * h - n;
    let nol = dot(n, l);
    if (nol > 0.0) {
      let a2 = a * a;
      let d = (cosT * a2 - cosT) * cosT + 1.0;
      let D = a2 / (PI * d * d);
      let pdf = D * 0.25 + 1e-4;
      let saTexel = 4.0 * PI / (6.0 * u.z * u.z);
      let saSample = 1.0 / (f32(N) * pdf);
      let mip = clamp(0.5 * log2(saSample / saTexel) + 1.0, 0.0, u.w - 1.0);
      sum += textureSampleLevel(src, smp, l, mip).rgb * nol;
      wsum += nol;
    }
  }
  return vec4f(sum / max(wsum, 1e-4), 1.0);
}`;

export const SH_PROJECT =
  CUBE_DIR +
  /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<storage, read_write> sh: array<vec4f, 9>;
var<workgroup> acc: array<array<vec3f, 9>, 64>;
fn shBasis(d: vec3f) -> array<f32, 9> {
  return array<f32, 9>(0.282095, 0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x,
    1.092548 * d.x * d.y, 1.092548 * d.y * d.z, 0.315392 * (3.0 * d.z * d.z - 1.0), 1.092548 * d.x * d.z, 0.546274 * (d.x * d.x - d.y * d.y));
}
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  var local: array<vec3f, 9>;
  for (var k = 0; k < 9; k++) { local[k] = vec3f(0.0); }
  let R = 16u;
  let total = 6u * R * R;
  for (var idx = li; idx < total; idx += 64u) {
    let face = idx / (R * R);
    let j = idx % (R * R);
    let uv = (vec2f(f32(j % R), f32(j / R)) + 0.5) / f32(R);
    let c = uv * 2.0 - 1.0;
    let d = cubeDir(face, uv);
    let w = 4.0 / (f32(R * R) * pow(1.0 + dot(c, c), 1.5));
    let L = textureSampleLevel(src, smp, d, 4.0).rgb;
    let b = shBasis(d);
    for (var k = 0; k < 9; k++) { local[k] += L * b[k] * w; }
  }
  for (var k = 0; k < 9; k++) { acc[li][k] = local[k]; }
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (li < s) { for (var k = 0; k < 9; k++) { acc[li][k] += acc[li + s][k]; } }
    workgroupBarrier();
  }
  if (li == 0u) {
    let PI = 3.14159265;
    var conv = array<f32, 9>(PI, 2.0 * PI / 3.0, 2.0 * PI / 3.0, 2.0 * PI / 3.0, PI / 4.0, PI / 4.0, PI / 4.0, PI / 4.0, PI / 4.0);
    for (var k = 0; k < 9; k++) { sh[k] = vec4f(acc[0][k] * conv[k], 0.0); }
  }
}`;

export class EnvLighting {
  constructor(device, mipGen) {
    this.device = device;
    this.mipGen = mipGen;
    this.src = device.createTexture({
      label: 'envSrc',
      size: [ENV_SIZE, ENV_SIZE, 6],
      format: 'rgba16float',
      mipLevelCount: ENV_MIP_COUNT,
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.STORAGE_BINDING |
        GPUTextureUsage.COPY_DST,
    });
    this.env = device.createTexture({
      label: 'envPrefiltered',
      size: [ENV_SIZE, ENV_SIZE, 6],
      format: 'rgba16float',
      mipLevelCount: ENV_MIP_COUNT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.srcFaceViews = [0, 1, 2, 3, 4, 5].map((f) =>
      this.src.createView({
        dimension: '2d',
        baseArrayLayer: f,
        arrayLayerCount: 1,
        baseMipLevel: 0,
        mipLevelCount: 1,
      }),
    );
    this.envView = this.env.createView({ dimension: 'cube' });
    this.sh = device.createBuffer({
      label: 'skySH',
      size: 9 * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
    const pipes = [
      fullscreenPipeline(device, null, {
        label: 'envPrefilter',
        code: PREFILTER,
        targets: ['rgba16float'],
        later: true,
      }),
      computePipeline(device, null, { label: 'shProject', code: SH_PROJECT, later: true }),
    ];
    whenReady(device, pipes, (prefilter, shPipe) => {
      this.prefilter = prefilter;
      this.shPipe = shPipe;
      const srcView = this.src.createView({ dimension: 'cube' });
      this.jobs = [];
      for (let m = 0; m < ENV_MIP_COUNT; m++) {
        for (let f = 0; f < 6; f++) {
          const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const rough = m / (ENV_MIP_COUNT - 1);
          device.queue.writeBuffer(ub, 0, new Float32Array([rough, f, ENV_SIZE, ENV_MIP_COUNT]));
          const bg = device.createBindGroup({
            layout: this.prefilter.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: srcView },
              { binding: 1, resource: this.sampler },
              { binding: 2, resource: { buffer: ub } },
            ],
          });
          const dst = this.env.createView({
            dimension: '2d',
            baseArrayLayer: f,
            arrayLayerCount: 1,
            baseMipLevel: m,
            mipLevelCount: 1,
          });
          this.jobs.push({ bg, dst, m });
        }
      }
      this.shBG = device.createBindGroup({
        layout: this.shPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: srcView },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.sh } },
        ],
      });
    });
  }
  update(enc, maxMip = ENV_MIP_COUNT) {
    this.mipGen.generate(enc, this.src, 6);
    for (const j of this.jobs) {
      if (j.m >= maxMip) continue;
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: j.dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      pass.setPipeline(this.prefilter);
      pass.setBindGroup(0, j.bg);
      pass.draw(3);
      pass.end();
    }
    const cp = enc.beginComputePass();
    cp.setPipeline(this.shPipe);
    cp.setBindGroup(0, this.shBG);
    cp.dispatchWorkgroups(1);
    cp.end();
  }
}
