import { fxOn } from '../../engine/xtr-switches.js';
import { createFFT } from './fft.js';
import { computePipe } from './pipes.js';

export { omega as dispersion } from './eckv.js';
import { eckv, buildCascade } from './eckv.js';

export const DEFAULT_SEA = {
  depth: 15,
  U10: 3.5,
  fetch: 2000,
  windDir: 0.9,
  chop: 0.5,
  shortScale: 1.0,
  causticCut: 0.36,
  cascades: [
    { L: 23.3, N: 128, kMin: 0.0, kMax: (2 * Math.PI) / 0.89 },
    { L: 23.3 / 4, N: 128, kMin: (2 * Math.PI) / 0.89, kMax: (2 * Math.PI) / 0.36 },
    { L: 23.3 / 4, N: 128, kMin: (2 * Math.PI) / 0.36, kMax: (2 * Math.PI) / 0.13 },
    { L: 1.37, N: 128, kMin: (2 * Math.PI) / 0.13, kMax: (2 * Math.PI) / 0.025 },
  ],
};

export function buildSpectrum(sea, seed, duration) {
  sea = { ...sea, cascades: sea.cascades.map((c) => ({ ...c })) };
  if (sea.cascades.length === 4) {
    sea.cascades[1].kMax = (2 * Math.PI) / sea.causticCut;
    sea.cascades[2].kMin = (2 * Math.PI) / sea.causticCut;
  }
  const E = eckv({ U10: sea.U10, F: sea.fetch });
  const cascades_len = sea.cascades.length;
  const cascades = sea.cascades.map((c, ci) => {
    const scale = ci === cascades_len - 1 ? sea.shortScale : 1;
    const spec = (kx, kz) => E.psi(kx, kz, sea.windDir) * scale * (sea.gain ?? 1);
    const r = buildCascade({
      N: c.N,
      L: c.L,
      kMin: c.kMin,
      kMax: c.kMax,
      spec,
      depth: sea.depth,
      loopT: duration,
      seed: seed + ci * 101,
    });
    return { ...c, packed: r.h0, stats: { L: c.L, hs: r.Hs, mss: r.mss, rmsSlope: Math.sqrt(r.mss) } };
  });
  return { cascades, stats: cascades.map((c) => c.stats), eckv: E };
}

const EVOLVE_WGSL = (N) => `
const N: u32 = ${N}u;
struct P { L: f32, time: f32, chop: f32, depth: f32, w0: f32, pad0: f32, pad1: f32, pad2: f32 };
@group(0) @binding(0) var<uniform> P_: P;
@group(0) @binding(1) var<storage, read> h0: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outA: array<vec2f>; //

fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= N || id.y >= N) { return; }
  let idx = id.y * N + id.x;
  let kx = f32(select(i32(id.x), i32(id.x) - i32(N), id.x >= N / 2u)) * 6.28318530718 / P_.L;
  let kz = f32(select(i32(id.y), i32(id.y) - i32(N), id.y >= N / 2u)) * 6.28318530718 / P_.L;
  let k = sqrt(kx * kx + kz * kz);
  let base = idx;
  if (k < 1e-6) {
    for (var l = 0u; l < 4u; l++) { outA[l * N * N + base] = vec2f(0.0); }
    return;
  }
  let om = sqrt((9.81 * k + 7.4e-5 * k * k * k) * tanh(min(k * P_.depth, 20.0)));
  let omq = max(1.0, round(om / P_.w0)) * P_.w0;
  let ph = omq * P_.time;
  //
  let c = cos(ph); let s = sin(ph);
  let H0 = h0[idx];
  //
  let e1 = vec2f(c, -s); let e2 = vec2f(c, s);
  let h = cmul(H0.xy, e1) + cmul(H0.zw, e2);
  let ik = vec2f(-h.y, h.x); //
  let invk = 1.0 / k;
  //
  let Dx = ik * (kx * invk) * P_.chop;
  let Dz = ik * (kz * invk) * P_.chop;
  let sx = ik * kx;
  let sz = ik * kz;
  let dDxdx = -h * (kx * kx * invk) * P_.chop;
  let dDzdz = -h * (kz * kz * invk) * P_.chop;
  let dDxdz = -h * (kx * kz * invk) * P_.chop;
  //
  outA[0u * N * N + base] = h + vec2f(-Dx.y, Dx.x);
  outA[1u * N * N + base] = Dz + vec2f(-sx.y, sx.x);
  outA[2u * N * N + base] = sz + vec2f(-dDxdx.y, dDxdx.x);
  outA[3u * N * N + base] = dDzdz + vec2f(-dDxdz.y, dDxdz.x);
}
`;

const ASSEMBLE_WGSL = (N) => `
const N: u32 = ${N}u;
@group(0) @binding(0) var<storage, read> inA: array<vec2f>;
@group(0) @binding(1) var dispOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var slopeOut: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= N || id.y >= N) { return; }
  let idx = id.y * N + id.x;
  let a = inA[idx]; let b = inA[N * N + idx]; let c = inA[2u * N * N + idx]; let d = inA[3u * N * N + idx];
  let h = a.x; let Dx = a.y; let Dz = b.x; let sx = b.y; let sz = c.x;
  let jxx = 1.0 + c.y; let jzz = 1.0 + d.x; let jxz = d.y;
  //
  let det = jxx * jzz - jxz * jxz;
  let gx = (sx * jzz - sz * jxz) / max(det, 0.2);
  let gz = (sz * jxx - sx * jxz) / max(det, 0.2);
  textureStore(dispOut, vec2i(id.xy), vec4f(Dx, h, Dz, det));
  textureStore(slopeOut, vec2i(id.xy), vec4f(gx, gz, gx * gx + gz * gz, 0.0));
}
`;

const MIP_WGSL = `
@group(0) @binding(0) var srcT: texture_2d<f32>;
@group(0) @binding(1) var dstT: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(dstT);
  if (id.x >= d.x || id.y >= d.y) { return; }
  let p = vec2i(id.xy) * 2;
  let s = textureLoad(srcT, p, 0) + textureLoad(srcT, p + vec2i(1, 0), 0) + textureLoad(srcT, p + vec2i(0, 1), 0) + textureLoad(srcT, p + vec2i(1, 1), 0);
  textureStore(dstT, vec2i(id.xy), s * 0.25);
}
`;

const MIP_PIPES = new WeakMap();
export function createMipChain(device, tex, format = 'rgba16float', maxLayers = 1e9) {
  let cache = MIP_PIPES.get(device);
  if (!cache) MIP_PIPES.set(device, (cache = {}));
  const { pipe, group } = (cache[format] ||= computePipe(
    device,
    MIP_WGSL.replace(/rgba16float/g, format),
    'water.mip',
  ));
  const levels = [];
  const layers = Math.min(tex.depthOrArrayLayers, maxLayers);
  for (let layer = 0; layer < layers; layer++) {
    for (let m = 1; m < tex.mipLevelCount; m++) {
      const src = tex.createView({
        dimension: '2d',
        baseMipLevel: m - 1,
        mipLevelCount: 1,
        baseArrayLayer: layer,
        arrayLayerCount: 1,
      });
      const dst = tex.createView({
        dimension: '2d',
        baseMipLevel: m,
        mipLevelCount: 1,
        baseArrayLayer: layer,
        arrayLayerCount: 1,
      });
      const bg = group([src, dst]);
      levels.push({ bg, size: Math.max(1, tex.width >> m) });
    }
  }
  return {
    run(pass) {
      pass.setPipeline(pipe);
      for (const l of levels) {
        pass.setBindGroup(0, l.bg);
        pass.dispatchWorkgroups(Math.ceil(l.size / 8), Math.ceil(l.size / 8));
      }
    },
  };
}

export class WaveSystem {
  constructor(engine, sea, duration, seed) {
    this.engine = engine;
    this.device = engine.device;
    this.sea = sea;
    this.duration = duration;
    const { cascades, stats } = buildSpectrum(sea, (seed >>> 0) % 100000, duration);
    this.stats = stats;
    this.cascades = cascades;
    const d = this.device;
    const N = cascades[0].N;
    this.N = N;
    const nC = cascades.length;
    this.layersPerCascade = 4;
    const totalLayers = nC * 4;
    const bytes = N * N * 8 * totalLayers;
    this.bufA = d.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.bufB = d.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE });
    this.fft = createFFT(d, N, totalLayers, this.bufA, this.bufB);
    const ev = computePipe(d, EVOLVE_WGSL(N), 'water.evolve'),
      asm = computePipe(d, ASSEMBLE_WGSL(N), 'water.assemble');
    this.evolvePipe = ev.pipe;
    this.asmPipe = asm.pipe;
    const mips = Math.log2(N) + 1;
    this.dispTex = d.createTexture({
      size: [N, N, nC],
      format: 'rgba16float',
      mipLevelCount: mips,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      label: 'water.disp',
    });
    this.slopeTex = d.createTexture({
      size: [N, N, nC],
      format: 'rgba16float',
      mipLevelCount: mips,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
      label: 'water.slope',
    });
    this.ub = [];
    this.evolveBG = [];
    this.asmBG = [];
    for (let ci = 0; ci < nC; ci++) {
      const c = cascades[ci];
      const h0 = d.createBuffer({ size: c.packed.byteLength, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true });
      new Float32Array(h0.getMappedRange()).set(c.packed);
      h0.unmap();
      const ub = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.ub.push(ub);
      const layerBytes = N * N * 8;
      const part = { buffer: this.bufA, offset: ci * 4 * layerBytes, size: 4 * layerBytes };
      const top = (t) =>
        t.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: ci, arrayLayerCount: 1 });
      this.evolveBG.push(ev.group([ub, h0, part]));
      this.asmBG.push(asm.group([part, top(this.dispTex), top(this.slopeTex)]));
    }
    this.dispMips = createMipChain(d, this.dispTex, 'rgba16float', fxOn('leanMips') ? 1 : 1e9);
    this.slopeMips = createMipChain(d, this.slopeTex);
    this.dispView = this.dispTex.createView({ dimension: '2d-array' });
    this.slopeView = this.slopeTex.createView({ dimension: '2d-array' });
  }
  update(encoder, time) {
    const d = this.device;
    const w0 = (2 * Math.PI) / this.duration;
    this.cascades.forEach((c, ci) => {
      d.queue.writeBuffer(this.ub[ci], 0, new Float32Array([c.L, time, this.sea.chop, this.sea.depth, w0, 0, 0, 0]));
    });
    const pass = encoder.beginComputePass({ label: 'water.waves' });
    pass.setPipeline(this.evolvePipe);
    for (let ci = 0; ci < this.cascades.length; ci++) {
      pass.setBindGroup(0, this.evolveBG[ci]);
      pass.dispatchWorkgroups(this.N / 8, this.N / 8);
    }
    this.fft.run(pass);
    pass.setPipeline(this.asmPipe);
    for (let ci = 0; ci < this.cascades.length; ci++) {
      pass.setBindGroup(0, this.asmBG[ci]);
      pass.dispatchWorkgroups(this.N / 8, this.N / 8);
    }
    this.dispMips.run(pass);
    this.slopeMips.run(pass);
    pass.end();
  }
}
