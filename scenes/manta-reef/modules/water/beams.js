import { SEA_WGSL } from '../reef/monument/sea.js';

import { shaderModule } from '../../engine/gpu.js';
import { FRAME_WGSL } from '../../engine/shaders.js';
import { WATER_STRUCT_WGSL, BANDS_WGSL, PHASE_WGSL } from './common.js';
import { ATLAS_WGSL } from './medium.js';
import { CAST_WGSL } from './castshadow.js';
import { computePipe } from './pipes.js';
import { createMipChain } from './waves.js';

export const BEAM_DEFAULTS = {
  sparse: 0.65,
  soft: 1.2,
  cut: 0.38,
  fine: 0.25,
  tilt: 0.35,
  gain: 5.0,
  trough: 0.35,
  deep: 0.14,
  onset: 1.5,
  occl: 3.0,
  body: 6.0,
  pool: 1.5,
  reachF: 40,
  toward: 45.0,
  away: 110.0,
  side: 0.55,
};

export function beamLook(B) {
  const b = B.away;
  const set = (v) => {
    B.away = b * v;
  };
  return [
    {
      owner: 'lighting',
      name: 'shaftCone',
      about: 'how far from the sun light shafts reach (multiplier)',
      min: 0.7,
      max: 1.6,
      default: 1,
      log: true,
      set,
      reset: () => set(1),
    },
  ];
}

const N = 512;
const SHAPE = `
struct B { a: vec4f, b: vec4f }; //
@group(0) @binding(0) var<uniform> u: B;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var sm: sampler;
@group(0) @binding(3) var outT: texture_storage_2d<rgba16float, write>;
fn clus(w: vec2f, ph: f32) -> f32 {
  let q = w + 0.25 * vec2f(sin(3.0 * w.y + ph), sin(2.0 * w.x - w.y - ph));
  return 0.8 * sin(3.0 * q.x + 2.0 * q.y + ph) * sin(q.x - 4.0 * q.y + 1.3 - ph) + 0.45 * sin(-5.0 * q.x + 3.0 * q.y + 2.0 * ph + 2.0) + 0.3 * sin(7.0 * q.x + 6.0 * q.y - 3.0 * ph);
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / ${N}.0;
  let ph = u.b.x * 6.2831853;
  let s = uv * u.b.z;
  let c = textureSampleLevel(src, sm, s, 0.0);
  //
  let f = textureSampleLevel(src, sm, vec2f(s.y, -s.x) * 2.0 + 0.37, 1.5) - 1.0;
  //
  let w = uv * 6.2831853;
  var m: vec4f;
  for (var i = 0; i < 4; i++) { m[i] = clus(w + f32(i) * u.b.w * vec2f(0.21, 0.13), ph); }
  let th = mix(-1.6, 0.55, u.a.x);
  let g = smoothstep(vec4f(th - 0.3), vec4f(th + 0.35), m);
  let x = (c - 1.0) + f * (u.a.z * (0.5 + 0.5 * clamp(c - 0.5, vec4f(0.0), vec4f(1.0))));
  let pos = max(x - u.a.y, vec4f(0.0));
  let crest = pos * (1.0 + 1.2 * u.a.y);
  let dev = vec4f(crest / (1.0 + 0.08 * crest)) + max(min(x, vec4f(0.0)) * u.b.y, vec4f(-0.9));
  let o = g * dev * (1.0 + 1.3 * u.a.x) - (1.0 - g) * 0.12 * u.a.x;
  textureStore(outT, vec2i(id.xy), max(1.0 + o, vec4f(0.05)));
}`;

export function createBeams(engine, src, rep, o) {
  const d = engine.device;
  const tex = d.createTexture({
    size: [N, N],
    format: 'rgba16float',
    mipLevelCount: 10,
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    label: 'water.beams',
  });
  const ub = d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const p = computePipe(d, SHAPE, 'water.beams');
  const g = p.group([ub, src.view, rep, tex.createView({ mipLevelCount: 1 })]);
  const mips = createMipChain(d, tex, 'rgba16float');
  return {
    view: tex.createView(),
    L: src.L * 2,
    run(enc, t) {
      d.queue.writeBuffer(
        ub,
        0,
        new Float32Array([o.sparse, o.cut, o.fine, 0, (t / engine.duration) % 1, o.trough, 2, o.tilt]),
      );
      const c = enc.beginComputePass();
      c.setPipeline(p.pipe);
      c.setBindGroup(0, g);
      c.dispatchWorkgroups(N / 8, N / 8);
      mips.run(c);
      c.end();
    },
    dispose() {
      tex.destroy();
      ub.destroy();
    },
  };
}

export const beamGrid = (G) => ({ ...G, extra: G.y * 32 });

export function withBeams(src, G) {
  const a = src.indexOf('struct WCell'),
    b = src.indexOf('}', src.indexOf('fn wCellAt'));
  if (a < 0 || b < 0) return src;
  const H = G.y * 49;
  return (
    src.slice(0, a) +
    `struct WCell { a: vec2f, b: vec2f, f: f32, c: vec2f, d: vec2f };
fn wCell(q: vec3f) -> WCell {
  let z = sqrt(clamp(q.z / W.vol.x, 0.0, 1.0)) * 63.0;
  let i = min(floor(z), 62.0);
  let uv = clamp(q.xy, W.vol.yz, 1.0 - W.vol.yz);
  let j = vec2f(i, i + 1.0);
  let row = floor(j / 8.0);
  let t = (vec4f(j - row * 8.0, row).xzyw + uv.xyxy) * vec2f(0.125, W.vol.w).xyxy;
  let h = W.vol.yz * 0.5;
  let r2 = floor(j / 4.0);
  let g = (vec4f(j - r2 * 4.0, r2).xzyw + clamp(q.xy, h, 1.0 - h).xyxy) * vec2f(0.25, 2.0 * W.vol.w).xyxy + vec2f(0.0, ${(G.y * 17) / H}).xyxy;
  return WCell(t.xy, t.zw, z - i, g.xy, g.zw);
}
fn wCellAt(c: WCell, block: f32) -> vec4f {
  let o = vec2f(0.0, block * 8.0 * W.vol.w);
  let a = select(c.a + o, c.c, block == 1.0);
  let b = select(c.b + o, c.d, block == 1.0);
  return mix(textureSampleLevel(wAtlas, wSampClamp, a, 0.0), textureSampleLevel(wAtlas, wSampClamp, b, 0.0), c.f);
` +
    src.slice(b)
  );
}

const MARCH = (
  G,
  low,
  decl,
  air = 'fn giLiveAir(p: vec3f) -> f32 { return 0.0; } fn giLiveGather(r: f32) -> f32 { return 1.0; }',
) =>
  FRAME_WGSL +
  SEA_WGSL +
  WATER_STRUCT_WGSL +
  BANDS_WGSL +
  PHASE_WGSL +
  ATLAS_WGSL(low) +
  decl +
  CAST_WGSL +
  air +
  `
@group(1) @binding(0) var<uniform> W: WaterU;
@group(1) @binding(1) var outV: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var fld: texture_2d<f32>;
@group(1) @binding(4) var sR: sampler;
@group(1) @binding(5) var wSampClamp: sampler;
struct VU { a: vec4f, b: vec4f, c: vec4f, d: vec4f }; //
@group(1) @binding(7) var<uniform> vu: VU;
const VX = ${G[0]}u; const VY = ${G[1]}u;
fn vpx(x: u32, y: u32, k: u32) -> vec2i { return vec2i(i32((k % 4u) * VX + x), i32(${low.y * 17}u + (k / 4u) * VY + y)); }
fn field(q: vec2f, z: f32, lod: f32) -> f32 {
  let sz = W.sliceZ;
  let t = clamp((vec3f(z) - sz.xyz) / (sz.yzw - sz.xyz), vec3f(0.0), vec3f(1.0));
  return dot(textureSampleLevel(fld, sR, q / W.caus2.y, lod), vec4f(1.0 - t.x, t.x - t.y, t.y - t.z, t.z));
}
//
fn vis(p: vec3f, r: f32) -> f32 {
  if (frame.shadowParams.w < 0.5) { return 1.0; }
  let lp = frame.shadowMat[1] * vec4f(p, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  let e = max(abs(lp.x), abs(lp.y));
  if (e > 1.0 || lp.z > 1.0) { return 1.0; }
  let m = frame.shadowMat[1];
  let zs = length(vec3f(m[0].z, m[1].z, m[2].z));
  let o = r * 0.5 / (frame.shadowParams.z * f32(textureDimensions(shadowMap).x));
  let z = lp.z - zs * 0.1;
  let s = 0.25 * (textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(o, 0.4 * o), 1, z) + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(-0.4 * o, o), 1, z)
    + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(-o, -0.4 * o), 1, z) + textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2f(0.4 * o, -o), 1, z));
  return mix(s, 1.0, smoothstep(0.85, 1.0, e));
}
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= VX || id.y >= VY) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(f32(VX), f32(VY));
  let pn = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  let o = frame.camPos.xyz;
  let v = normalize(pn.xyz / pn.w - o);
  let mu = W.sunDirW.w;
  let cs = dot(v, W.sunDirW.xyz);
  //
  let hz = normalize(W.sunDirW.xz + vec2f(1e-5, 0.0));
  let ax = normalize(0.7 * v + frame.camFwd.xyz + vec3f(0.0, 1e-5, 0.0));
  let gate = mix(vu.c.w, 1.0, max(smoothstep(vu.c.y, vu.c.z, dot(normalize(ax.xz + vec2f(1e-5, 0.0)), hz)), smoothstep(0.7, 0.9, cs)));
  let gain = gate * mix(0.8, vu.a.x, 1.0 - smoothstep(0.45, 0.92, cs));
  let src0 = W.b * phaseWaterVeil(cs) * W.sunE;
  let kB = W.cEff / mu;
  let sinT = sqrt(max(1.0 - cs * cs, 0.0));
  var tS = vu.c.x;
  if (v.y > 1e-4) { tS = min(tS, max(SEA - o.y, 0.0) / v.y); }
  let texel = W.caus2.y / ${N}.0;
  //
  let lo = vec2u(uv * vec2f(${low.x}.0, ${low.y}.0));
  let hi = vec2u((vec2f(lo) + 0.5) / vec2f(${low.x}.0, ${low.y}.0) * vec2f(f32(VX), f32(VY)));
  let wl = all(hi == id.xy);
  textureStore(outV, vpx(id.x, id.y, 0u), vec4f(0.0, 0.0, 0.0, 1.0));
  if (wl) { textureStore(outV, atlasPx(lo.x, lo.y, 0u, 1u), vec4f(0.0, 0.0, 0.0, 1.0)); }
  var acc = vec4f(0.0); var base = vec4f(0.0);
  //
  var la = 0.0; var lw = 1e-5; var lg = 0.0;
  let ms = W.msW * W.bb * (W.sunE * mu + W.skyE);
  for (var k = 1u; k < 64u; k++) {
    let w0 = f32(k - 1u) / 63.0; let w1 = f32(k) / 63.0;
    let t0 = w0 * w0 * vu.b.w; let t1 = min(w1 * w1 * vu.b.w, tS);
    if (t1 > t0) {
      let fx = 0.5 * (t0 + t1) * 2.0 / (f32(VY) * frame.proj[1][1]);
      //
      let n = clamp(i32(ceil((t1 - t0) * sinT / 0.3)), 1, 3);
      let dt = (t1 - t0) / f32(n);
      let lod = clamp(log2(max(max(fx, dt * sinT * 0.5), 1e-3) / texel), 0.0, 8.0);
      let pm = o + v * (0.5 * (t0 + t1));
      let V = vis(pm, max(fx, 0.12));
      for (var j = 0; j < 3; j++) {
        if (j >= n) { break; }
        let t = t0 + (f32(j) + 0.5) * dt;
        let p = o + v * t;
        let z = seaZ(p.y);
        let C = field(p.xz + W.sunDirW.xz * (-p.y / mu), z, lod + vu.d.x + max(z - 6.0, 0.0) * 0.1);
        let form = smoothstep(0.0, vu.a.z, z) * exp(-vu.a.y * max(z - 3.0, 0.0)) * smoothstep(0.0, 3.0, t);
        let b = castShade(p);
        let sb = b.z;
        let dev = (C - 1.0) * form * V * (1.0 - sb) * gain - max((1.0 - V) * vu.a.w, sb * vu.b.x);
        let Tv = exp(-W.cEff * t);
        let w = src0 * exp(-kB * z) * Tv * dt;
        acc += w * dev * exp(-t / vu.b.z);
        base += w;
      }
      //
      let z = seaZ(pm.y);
      let wm = ms * exp(-W.Kd * z - W.cEff * t0) * (t1 - t0);
      acc -= wm * ((1.0 - V) * vu.b.y * 0.5 * exp(-t0 / 30.0));
      base += wm;
      let lg1 = giLiveGather(t1); let wa = max(lg1 - lg, 0.0); lg = lg1; la += wa * giLiveAir(pm); lw += wa;
    }
    let r = vec4f(veilToRgb(max(acc, -0.7 * base)) * W.light2.w, 1.0 + la / lw);
    textureStore(outV, vpx(id.x, id.y, k), r);
    if (wl) { textureStore(outV, atlasPx(lo.x, lo.y, k, 1u), r); }
  }
}`;

export function createBeamVolume(engine, waterUB, fld, sR, sC, low, atlas, field, o, gainScale = () => 1) {
  const d = engine.device,
    G = [low.x * 2, low.y * 2],
    C = GPUShaderStage.COMPUTE;
  const ub = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const T = {
    0: [{ buffer: {} }, { buffer: waterUB }],
    1: [{ storageTexture: { format: 'rgba16float' } }, atlas],
    3: [{ texture: {} }, fld],
    4: [{ sampler: {} }, sR],
    5: [{ sampler: {} }, sC],
    7: [{ buffer: {} }, { buffer: ub }],
    12: [{ buffer: {} }, field.entries[0].resource],
    14: [{ texture: { viewDimension: '3d' } }, field.entries[2].resource],
  };
  const air = field.liveAir;
  if (air)
    for (const { binding, visibility, ...e } of air.layout)
      T[binding] = [e, air.entries.find((x) => x.binding === binding).resource];
  const keys = Object.keys(T);
  const bgl = d.createBindGroupLayout({ entries: keys.map((k) => ({ binding: +k, visibility: C, ...T[k][0] })) });
  const bg = d.createBindGroup({ layout: bgl, entries: keys.map((k) => ({ binding: +k, resource: T[k][1] })) });
  const pipe = d.createComputePipeline({
    label: 'water.beamVol',
    layout: d.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, bgl] }),
    compute: {
      module: shaderModule(d, MARCH(G, low, field.decl, air ? air.wgsl : undefined), 'water.beamVol'),
      entryPoint: 'main',
    },
  });
  return {
    run(enc) {
      d.queue.writeBuffer(
        ub,
        0,
        new Float32Array([
          o.gain * gainScale(),
          o.deep,
          o.onset,
          o.occl,
          o.body,
          o.pool,
          o.reachF,
          low.far,
          50,
          Math.cos((Math.min(o.away, 179) * Math.PI) / 180),
          Math.cos((Math.min(o.toward, o.away - 5) * Math.PI) / 180),
          o.side,
          o.soft,
          0,
          0,
          0,
        ]),
      );
      const p = enc.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, bg);
      p.dispatchWorkgroups(Math.ceil(G[0] / 8), Math.ceil(G[1] / 8));
      p.end();
    },
    dispose() {
      ub.destroy();
    },
  };
}
