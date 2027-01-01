import { openHidden } from './eng/open-hide.js';
import * as __onpath from './eng/onpath.js';
import { warmPipelines } from './eng/warmup.js';
import { fixAir, airTrim } from './eng/airfix.js';
import { openModule, netOpen } from './eng/open-speed-late.js';
import { openUniform, openLut } from './eng/open-warp.js';
import { cullM, seatCull, fieldOn, pairPlanes } from './eng/open-spread-cull.js';
import { played as playedCam } from '../vista/open-cam.js';
import { shotCamera as stagedCam } from '../shots.js';
import * as layout from '../layout.js';
import * as CM from './common.js';
import * as PM from './post.js';
import * as LM from './light.js';
import * as RM from './eng/resolve/index.js';
import { COMMON_WGSL, SM, SM_N, DYN_N } from './common.js';
import { TRANS_WGSL, FOG_WGSL, TAA_WGSL, BLOOM_WGSL, FINAL_WGSL } from './post.js';
import { LOOK } from './config.js';
import { uploadLight } from './light.js';
import { perspectiveRevInf, lookAt, mmul, ortho, sub, mul, len, norm, rng, clamp, dot } from './util.js';
import { Params } from './eng/params.js';
import { Prof } from './eng/prof.js';
import { Volumes, wrapParticles } from './eng/volumes.js';
import { PASS_WGSL } from './eng/passes.js';
import { createBlit, sceneReader } from './eng/copies.js';
import { hiddenNow } from './eng/frame-hidden.js';
import { prevShotCamera, shotInfo } from './eng/camtrack.js';
import { xBindings, xWrap } from './x/index.js';

export const DYN_LAYERS = CM.DYN_LAYERS >= 2 ? 2 : 1;
export const HAS_MAT_BINDING = /@group\(0u?\)\s*@binding\(21u?\)/.test(COMMON_WGSL);
export const VEL_DT = 1 / 60,
  NEAR = 0.25;
const WIND3 = Array.from(
  (typeof layout.makeWind === 'function' && layout.makeWind(layout.WIND)?.mean) || layout.WIND,
).slice(0, 3);

export async function createDevice() {
  if (!navigator.gpu) throw new Error('WebGPU is not available');
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!ad) throw new Error('No WebGPU adapter');
  const L = ad.limits;
  const requiredFeatures = ad.features.has('timestamp-query') ? ['timestamp-query'] : [];
  const device = await ad.requestDevice({
    requiredFeatures,
    requiredLimits: {
      maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 1 << 30),
      maxBufferSize: Math.min(L.maxBufferSize, 1 << 30),
      maxSampledTexturesPerShaderStage: Math.min(48, L.maxSampledTexturesPerShaderStage),
      maxStorageBuffersPerShaderStage: Math.min(10, L.maxStorageBuffersPerShaderStage),
    },
  });
  netOpen(device);
  return device;
}
export function makeBuffer(dev, data, usage) {
  const b = dev.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
}
export async function shader(dev, code, label) {
  const [m, shown] = openModule(dev, airTrim(dev, code), label);
  const info = await m.getCompilationInfo();
  const e = info.messages.filter((x) => x.type === 'error');
  if (e.length) {
    const lines = shown().split('\n');
    throw new Error(
      `${label}: ` +
        e
          .slice(0, 5)
          .map((x) => `${x.lineNum}:${x.linePos} ${x.message}\n  ${lines[x.lineNum - 1]}`)
          .join('\n'),
    );
  }
  return m;
}

function noiseTex(dev) {
  const N = 64,
    R = rng(99),
    out = new Uint8Array(N * N * N * 4);
  const chans = [
    [4, 4, 0],
    [8, 3, 0],
    [16, 2, 0],
    [4, 0, 1],
  ];
  chans.forEach(([f0, oct, worley], c) => {
    const acc = new Float32Array(N * N * N);
    if (worley) {
      const C = 8,
        pts = Float32Array.from({ length: C * C * C * 3 }, R);
      for (let z = 0; z < N; z++)
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const px = (x / N) * C,
              py = (y / N) * C,
              pz = (z / N) * C,
              ix = px | 0,
              iy = py | 0,
              iz = pz | 0;
            let m = 9;
            for (let k = -1; k <= 1; k++)
              for (let j = -1; j <= 1; j++)
                for (let i = -1; i <= 1; i++) {
                  const a = ix + i,
                    b = iy + j,
                    d = iz + k,
                    q = ((((d + C) % C) * C + ((b + C) % C)) * C + ((a + C) % C)) * 3;
                  const dx = a + pts[q] - px,
                    dy = b + pts[q + 1] - py,
                    dz = d + pts[q + 2] - pz;
                  const s = dx * dx + dy * dy + dz * dz;
                  if (s < m) m = s;
                }
            acc[(z * N + y) * N + x] = 1 - Math.min(1, Math.sqrt(m));
          }
    } else {
      let amp = 1;
      for (let o = 0, F = f0; o < oct && F <= 64; o++, F *= 2, amp *= 0.55) {
        const g = Float32Array.from({ length: F * F * F }, R),
          s = F / N,
          M = F - 1;
        const ix = new Int32Array(N),
          w = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const p = i * s;
          ix[i] = p | 0;
          const t = p - ix[i];
          w[i] = t * t * (3 - 2 * t);
        }
        let n = 0;
        for (let z = 0; z < N; z++)
          for (let y = 0; y < N; y++) {
            const r00 = (ix[z] * F + ix[y]) * F,
              r10 = (ix[z] * F + ((ix[y] + 1) & M)) * F,
              r01 = (((ix[z] + 1) & M) * F + ix[y]) * F,
              r11 = (((ix[z] + 1) & M) * F + ((ix[y] + 1) & M)) * F;
            for (let x = 0; x < N; x++) {
              const a = ix[x],
                b = (a + 1) & M,
                u = w[x];
              const l0 = g[r00 + a] + (g[r00 + b] - g[r00 + a]) * u,
                l1 = g[r10 + a] + (g[r10 + b] - g[r10 + a]) * u,
                l2 = g[r01 + a] + (g[r01 + b] - g[r01 + a]) * u,
                l3 = g[r11 + a] + (g[r11 + b] - g[r11 + a]) * u;
              const A = l0 + (l1 - l0) * w[y],
                B = l2 + (l3 - l2) * w[y];
              acc[n++] += amp * (A + (B - A) * w[z]);
            }
          }
      }
    }
    let lo = 1e9,
      hi = -1e9;
    for (const v of acc) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (let i = 0; i < acc.length; i++) out[i * 4 + c] = ((acc[i] - lo) / (hi - lo)) * 255;
  });
  const t = dev.createTexture({
    size: [N, N, N],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  dev.queue.writeTexture({ texture: t }, out, { bytesPerRow: N * 4, rowsPerImage: N }, [N, N, N]);
  return t;
}

const STD_WGSL = /*wgsl*/ `
struct SU { a: vec4f, b: vec4f }; // a.rgb transmit, a.w coverage; b.x rough, b.y moving
@group(1) @binding(0) var<uniform> su: SU;
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f };
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) pw: vec3f };
fn xf(v: VI) -> vec3f { let p = vec4f(v.p, 1.0); return vec3f(dot(v.m0, p), dot(v.m1, p), dot(v.m2, p)); }
@vertex fn vs(v: VI, @location(6) q0: vec4f, @location(7) q1: vec4f, @location(8) q2: vec4f) -> VO { let w = xf(v); let p = vec4f(v.p, 1.0); return VO(frame.viewProj * vec4f(w, 1.0), w, normalize(vec3f(dot(v.m0.xyz, v.n), dot(v.m1.xyz, v.n), dot(v.m2.xyz, v.n))), v.c, vec3f(dot(q0, p), dot(q1, p), dot(q2, p))); }
@vertex fn vsShadow(v: VI) -> @builtin(position) vec4f { return shadowClip(xf(v)); }
@fragment fn fsShadow(@builtin(position) p: vec4f) { if (su.a.w < 0.99 && hash13(vec3f(fract(p.xy / 97.0) * 97.0, fract(p.z * 13.37) * 61.0)) > su.a.w) { discard; } }
@fragment fn fs(i: VO) -> GOut {
  if (su.a.w < 0.99 && fract(ign(i.pos.xy) + i.pos.z * 9173.0) > su.a.w) { discard; }
  let v = normalize(frame.camPos.xyz - i.w); var n = normalize(i.n); if (dot(n, v) < 0.0 && su.b.z > 0.5) { n = -n; }
  let nl = dot(n, frame.sunDir.xyz); let F = field(i.w);
  var c = i.c * fieldE(F, n);
  if (nl > 0.0) { c += i.c * frame.sunE.rgb * nl * sunVis(i.w, n); }
  if (dot(su.a.rgb, su.a.rgb) > 0.0) { c += su.a.rgb * fieldE(F, -n); if (nl < 0.0) { c += su.a.rgb * frame.sunE.rgb * -nl * sunVis(i.w, -n); } }
  return makeOut(c, i.w, i.pw);
}`;

const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
function invert(m) {
  const inv = new Float32Array(16),
    a = m;
  inv[0] =
    a[5] * a[10] * a[15] -
    a[5] * a[11] * a[14] -
    a[9] * a[6] * a[15] +
    a[9] * a[7] * a[14] +
    a[13] * a[6] * a[11] -
    a[13] * a[7] * a[10];
  inv[4] =
    -a[4] * a[10] * a[15] +
    a[4] * a[11] * a[14] +
    a[8] * a[6] * a[15] -
    a[8] * a[7] * a[14] -
    a[12] * a[6] * a[11] +
    a[12] * a[7] * a[10];
  inv[8] =
    a[4] * a[9] * a[15] -
    a[4] * a[11] * a[13] -
    a[8] * a[5] * a[15] +
    a[8] * a[7] * a[13] +
    a[12] * a[5] * a[11] -
    a[12] * a[7] * a[9];
  inv[12] =
    -a[4] * a[9] * a[14] +
    a[4] * a[10] * a[13] +
    a[8] * a[5] * a[14] -
    a[8] * a[6] * a[13] -
    a[12] * a[5] * a[10] +
    a[12] * a[6] * a[9];
  inv[1] =
    -a[1] * a[10] * a[15] +
    a[1] * a[11] * a[14] +
    a[9] * a[2] * a[15] -
    a[9] * a[3] * a[14] -
    a[13] * a[2] * a[11] +
    a[13] * a[3] * a[10];
  inv[5] =
    a[0] * a[10] * a[15] -
    a[0] * a[11] * a[14] -
    a[8] * a[2] * a[15] +
    a[8] * a[3] * a[14] +
    a[12] * a[2] * a[11] -
    a[12] * a[3] * a[10];
  inv[9] =
    -a[0] * a[9] * a[15] +
    a[0] * a[11] * a[13] +
    a[8] * a[1] * a[15] -
    a[8] * a[3] * a[13] -
    a[12] * a[1] * a[11] +
    a[12] * a[3] * a[9];
  inv[13] =
    a[0] * a[9] * a[14] -
    a[0] * a[10] * a[13] -
    a[8] * a[1] * a[14] +
    a[8] * a[2] * a[13] +
    a[12] * a[1] * a[10] -
    a[12] * a[2] * a[9];
  inv[2] =
    a[1] * a[6] * a[15] -
    a[1] * a[7] * a[14] -
    a[5] * a[2] * a[15] +
    a[5] * a[3] * a[14] +
    a[13] * a[2] * a[7] -
    a[13] * a[3] * a[6];
  inv[6] =
    -a[0] * a[6] * a[15] +
    a[0] * a[7] * a[14] +
    a[4] * a[2] * a[15] -
    a[4] * a[3] * a[14] -
    a[12] * a[2] * a[7] +
    a[12] * a[3] * a[6];
  inv[10] =
    a[0] * a[5] * a[15] -
    a[0] * a[7] * a[13] -
    a[4] * a[1] * a[15] +
    a[4] * a[3] * a[13] +
    a[12] * a[1] * a[7] -
    a[12] * a[3] * a[5];
  inv[14] =
    -a[0] * a[5] * a[14] +
    a[0] * a[6] * a[13] +
    a[4] * a[1] * a[14] -
    a[4] * a[2] * a[13] -
    a[12] * a[1] * a[6] +
    a[12] * a[2] * a[5];
  inv[3] =
    -a[1] * a[6] * a[11] +
    a[1] * a[7] * a[10] +
    a[5] * a[2] * a[11] -
    a[5] * a[3] * a[10] -
    a[9] * a[2] * a[7] +
    a[9] * a[3] * a[6];
  inv[7] =
    a[0] * a[6] * a[11] -
    a[0] * a[7] * a[10] -
    a[4] * a[2] * a[11] +
    a[4] * a[3] * a[10] +
    a[8] * a[2] * a[7] -
    a[8] * a[3] * a[6];
  inv[11] =
    -a[0] * a[5] * a[11] +
    a[0] * a[7] * a[9] +
    a[4] * a[1] * a[11] -
    a[4] * a[3] * a[9] -
    a[8] * a[1] * a[7] +
    a[8] * a[3] * a[5];
  inv[15] =
    a[0] * a[5] * a[10] -
    a[0] * a[6] * a[9] -
    a[4] * a[1] * a[10] +
    a[4] * a[2] * a[9] +
    a[8] * a[1] * a[6] -
    a[8] * a[2] * a[5];
  let d = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12];
  d = d ? 1 / d : 0;
  for (let i = 0; i < 16; i++) inv[i] *= d;
  return inv;
}
function planes(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const R = [r(0), r(1), r(2), r(3)];
  const c = (a, b, s) => {
    const p = a.map((v, i) => v + s * b[i]);
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  };
  return [c(R[3], R[0], 1), c(R[3], R[0], -1), c(R[3], R[1], 1), c(R[3], R[1], -1), c(R[3], R[2], -1)];
}
const readsScene = sceneReader(TRANS_WGSL);
const RT =
  GPUTextureUsage.RENDER_ATTACHMENT |
  GPUTextureUsage.TEXTURE_BINDING |
  GPUTextureUsage.COPY_SRC |
  GPUTextureUsage.COPY_DST;
const FRAME_F = 256;
const PREMUL = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
};
const mk2 = (g) => {
  const t = g.device.createTexture({ size: [g.w, g.h], format: g.fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  g.T.all.push(t);
  return t.createView();
};
const fovRad = (p) => (clamp(p.fovY, 1, 150) * Math.PI) / 180;

export class Engine {
  constructor(canvas, device, query) {
    warmPipelines(device, () => !this.baking && !this.frameIdx);
    this.canvas = canvas;
    this.device = device;
    this.query = query;
    this.drawables = [];
    this.parts = [];
    this.pending = [];
    this.frameIdx = 0;
    this.acc = 0;
    this.skip = new Set((query.get('off') || '').split(',').filter(Boolean));
    this.mode = query.has('cmp') ? 1 : query.has('nogi') ? 2 : 0;
    this.accumulate = query.has('acc');
    this.exposure = +(query.get('exp') || LOOK.exposure);
    this.fixExp = query.has('exp');
    this.fog = query.has('nofog') ? 0 : 1;
    this.failures = [];
    this.isolate = false;
    this.loadTimes = {};
    this.loadStages = {};
    this.compileTimes = [];
    this.owner = '';
    this.params = new Params(query, (k) => {
      this.reset = true;
      if (k === 'engine.scale' && this.T) this.resize(this.w, this.h, true);
    });
    this.prof = new Prof(device);
    if (query.has('prof')) this.prof.setEnabled(true);
    this.params.reg('engine.taa', 1, { min: 0, max: 1, step: 1 });
    this.params.reg('engine.scale', 0.9, { min: 0.5, max: 1, step: 0.05 });
    this.params.reg('engine.volumeOcclusion', 1, { min: 0, max: 1, step: 1 });
    this.params.reg('engine.trainFirst', 1, { min: 0, max: 1, step: 1 });
    this.params.reg('engine.nearShadow', 1, { min: 0, max: 1, step: 1 });
    this.params.reg('engine.fastCopy', 1, { min: 0, max: 1, step: 1 });
    this.mods = new Map();
  }
  fail(owner, stage, err) {
    const msg = String((err && err.message) || err);
    this.failures.push({ part: owner, stage, error: msg.slice(0, 1500) });
    console.warn(`[engine] isolated ${owner} (${stage}): ${msg}`);
  }
  drop(owner) {
    this.drawables = this.drawables.filter((d) => d.owner !== owner);
    if (this.T) this.resize(this.w, this.h, true);
  }
  //
  hook(p, name, a, b) {
    if (!p[name] || p.failed) return undefined;
    const t0 = this.prof.enabled ? performance.now() : 0;
    if (t0) this.prof.tag = `${p.name}.${name}`;
    let r;
    if (!this.isolate) r = p[name](a, b);
    else
      try {
        r = p[name](a, b);
      } catch (e) {
        p.failed = true;
        this.fail(p.name, name, e);
        for (const d of this.drawables) if (d.owner === p.name) d.hidden = true;
      }
    if (t0) ((this.prof.tag = 'other'), this.prof.addCpu(`${p.name}.${name}`, performance.now() - t0));
    return r;
  }
  init(light) {
    const d = this.device;
    this.ctx2 = this.canvas.getContext('webgpu');
    this.fmt = navigator.gpu.getPreferredCanvasFormat();
    this.ctx2.configure({ device: d, format: this.fmt, alphaMode: 'opaque' });
    const Lt = (this.light = uploadLight(d, light));
    const ubf = () => d.createBuffer({ size: FRAME_F * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.ub = ubf();
    this.ubH = ubf();
    this.ubO = ubf();
    this.U = new Float32Array(FRAME_F);
    this.U2 = new Float32Array(FRAME_F);
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    const T = (binding, viewDimension = '2d', sampleType = 'float') => ({
      binding,
      visibility: V,
      texture: { viewDimension, sampleType },
    });
    const dynDim = DYN_LAYERS > 1 ? '2d-array' : '2d';
    const entries = [
      { binding: 0, visibility: V, buffer: {} },
      { binding: 1, visibility: V, buffer: {} },
      { binding: 2, visibility: V, sampler: {} },
      { binding: 3, visibility: V, sampler: {} },
      { binding: 4, visibility: V, sampler: { type: 'comparison' } },
      T(5),
      T(6, '3d'),
      T(7, '3d'),
      T(8, '3d'),
      T(9),
      T(10, '2d-array'),
      T(11, '2d-array'),
      T(12, '2d-array'),
      T(13, '3d'),
      T(14, '2d-array', 'depth'),
      T(15, dynDim, 'depth'),
      T(16, '3d'),
      T(17, '3d'),
      T(18, '3d'),
      T(19),
      T(20),
    ];
    this.sLin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const extra = [];
    if (HAS_MAT_BINDING) {
      let view = this.mat?.view,
        sampler = this.mat?.sampler;
      if (!view) {
        const t = d.createTexture({
          size: [1, 1, 1],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
        d.queue.writeTexture({ texture: t }, new Uint8Array([128, 128, 128, 255]), {}, [1, 1, 1]);
        view = t.createView({ dimension: '2d-array' });
      }
      entries.push(T(21, '2d-array'), { binding: 22, visibility: V, sampler: {} });
      extra.push({ binding: 21, resource: view }, { binding: 22, resource: sampler || this.sLin });
    }
    for (const x of [
      ...(typeof LM.extraBindings === 'function' ? LM.extraBindings(d, Lt, this) || [] : []),
      ...xBindings(d, Lt, this),
      (this.owLut = openLut(d)).binding,
    ]) {
      const { binding, layout: l, visibility, resource, ...rest } = x;
      entries.push({ binding, visibility: visibility ?? V, ...(l || rest) });
      extra.push({ binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource });
    }
    this.bgl = d.createBindGroupLayout({ entries });
    this.tbgl = d.createBindGroupLayout({ entries: [T(0), T(1, '2d', 'depth')] });
    this.vol = new Volumes(d);
    this.emptyBGL = d.createBindGroupLayout({ entries: [] });
    this.emptyBG = d.createBindGroup({ layout: this.emptyBGL, entries: [] });
    const sRep = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    });
    const sCmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
    const DU = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.smTex = d.createTexture({ size: [SM_N, SM_N, 2], format: 'depth32float', usage: DU });
    this.dynTex = d.createTexture({ size: [DYN_N, DYN_N, DYN_LAYERS], format: 'depth32float', usage: DU });
    this.dynV = Array.from({ length: DYN_LAYERS }, (_, i) =>
      this.dynTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
    );
    const dummy = d.createTexture({ size: [1, 1, 1], format: 'depth32float', usage: DU });
    const nz = noiseTex(d).createView(),
      arr = { dimension: '2d-array' };
    const lit = [
      Lt.sky.createView(),
      ...Lt.field.map((t) => t.createView()),
      Lt.base.createView(),
      Lt.ground.createView(arr),
      Lt.shadow.createView(arr),
      Lt.env.createView(arr),
      nz,
    ].concat([null, null, ...Lt.det.map((t) => t.createView()), Lt.gdet.createView(), Lt.mist.createView()]);
    const mkBG = (ub, vb, live) => {
      lit[9] = (live ? this.smTex : dummy).createView(arr);
      lit[10] = (live ? this.dynTex : dummy).createView({ dimension: dynDim });
      return d.createBindGroup({
        layout: this.bgl,
        entries: [
          ...[{ buffer: ub }, { buffer: vb }, this.sLin, sRep, sCmp, ...lit].map((resource, binding) => ({
            binding,
            resource,
          })),
          ...extra,
        ],
      });
    };
    const mkView = (live, ub = this.ub) => {
      const vb = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      return { vb, bg: mkBG(ub, vb, live) };
    };
    this.mainView = mkView(true);
    this.histView = mkView(true, this.ubH);
    this.outView = mkView(true, this.ubO);
    this.sViews = [mkView(false), mkView(false), mkView(false), mkView(false)];
    //
    this.sunView = lookAt(mul(layout.SUN_DIR, 1500), [0, 0, 0]);
    this.sm = [];
    SM.forEach((s, i) => {
      const range = 3000,
        sv = this.sunView,
        c = s.center || [0, 0, 0],
        m1 = (r) => (s.center ? sv[r] * c[0] + sv[4 + r] * c[1] + sv[8 + r] * c[2] + sv[12 + r] : 0),
        cx = m1(0),
        cy = m1(1);
      const m = mmul(ortho(cx - s.half, cx + s.half, cy - s.half, cy + s.half, 0, range), sv);
      this.sm[i] = { m, ts: (2 * s.half) / SM_N, range };
      this.writeView(i, m, i, this.sm[i].ts);
    });
    fixAir(this);
    this.postP = this.buildPost();
    this.postP.catch(() => {});
  }
  writeView(i, m, level, ts) {
    const f = new Float32Array(20);
    f.set(m);
    f[16] = level;
    f[17] = ts;
    this.device.queue.writeBuffer(this.sViews[i].vb, 0, f);
  }
  async buildPost() {
    const d = this.device;
    const resP =
      RM.createResolve && !this.accumulate
        ? Promise.resolve(
            RM.createResolve(d, {
              param: (k, v) => this.params.read(k, v),
              shader: (c, l) => shader(d, c, l),
              query: this.query,
              quality: this.quality || 'live',
              up: ((k) => (this.mode === 1 || k >= 1 ? false : k <= 0.97 ? true : undefined))(
                clamp(this.params.get('engine.scale'), 0.5, 1),
              ),
            }),
          ).catch((e) => {
            this.fail('resolve', 'init', e);
            return null;
          })
        : null;
    const blitP = createBlit(d);
    blitP.catch(() => {});
    const [fog, taa, bl, fin, own] = await Promise.all([
      shader(d, FOG_WGSL, 'fog'),
      shader(d, TAA_WGSL, 'taa'),
      shader(d, BLOOM_WGSL, 'bloom'),
      shader(d, FINAL_WGSL, 'final'),
      shader(d, PASS_WGSL, 'engpass'),
    ]);
    const VF = GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX;
    const pubgl = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VF, buffer: {} },
        { binding: 1, visibility: VF, texture: {} },
      ],
    });
    this.pubgl = pubgl;
    const lay = d.createPipelineLayout({ bindGroupLayouts: [this.bgl, pubgl, this.tbgl] });
    const P = (m, e, format = 'rgba16float', extra = {}) =>
      d.createRenderPipelineAsync({
        layout: extra.layout || 'auto',
        vertex: { module: m, entryPoint: 'vsF' },
        fragment: { module: m, entryPoint: e, targets: [{ format, blend: extra.blend }] },
      });
    const one = { srcFactor: 'one', dstFactor: 'one' };
    this.ownBGL = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 2, buffer: {} },
        { binding: 1, visibility: 2, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, visibility: 2, texture: { sampleType: 'depth' } },
        { binding: 3, visibility: 2, texture: {} },
        { binding: 4, visibility: 2, sampler: {} },
      ],
    });
    const ownL = d.createPipelineLayout({ bindGroupLayouts: [this.ownBGL] });
    const upP2 = d.createRenderPipelineAsync({
      layout: ownL,
      vertex: { module: own, entryPoint: 'vsF' },
      fragment: { module: own, entryPoint: 'fsUp', targets: [{ format: 'rg16float' }] },
      depthStencil: { format: 'depth32float', depthCompare: 'always', depthWriteEnabled: true },
    });
    PM.prePost?.(this);
    const [fogP, compP, fullP, taaP, downP, upP, finP, fixP, oneP, upsP] = await Promise.all([
      this.accumulate ? null : P(fog, 'fsFog', undefined, { layout: lay }),
      this.accumulate || PM.prePost ? null : P(fog, 'fsComp', undefined, { layout: lay }),
      this.accumulate ? P(fog, 'fsFull', undefined, { layout: lay }) : null,
      P(taa, 'fs'),
      P(bl, 'down'),
      P(bl, 'up', undefined, { blend: { color: one, alpha: one } }),
      P(fin, 'fs', this.fmt),
      P(own, 'fsFix', 'rg16float', { layout: ownL }),
      d.createRenderPipelineAsync({
        layout: d.createPipelineLayout({ bindGroupLayouts: [] }),
        vertex: { module: own, entryPoint: 'vsF' },
        fragment: {
          module: own,
          entryPoint: 'fsOne',
          targets: [{ format: 'rgba16float', writeMask: GPUColorWrite.ALPHA }],
        },
      }),
      upP2,
    ]);
    Object.assign(this, { fogP, compP, fullP, taaP, downP, upP, finP, fixP, oneP, upsP });
    //
    this.fogLate = (e) =>
      d.createRenderPipeline({
        layout: lay,
        vertex: { module: fog, entryPoint: 'vsF' },
        fragment: { module: fog, entryPoint: e, targets: [{ format: 'rgba16float' }] },
      });
    this.blit = await blitP;
    this.ext = await xWrap(typeof PM.makePostExt === 'function' ? (await PM.makePostExt(this)) || {} : {}, this);
    this.resolve = await resP;
  }
  addDrawable(desc) {
    const d = this.device;
    const dr = { ...desc, layer: desc.layer || 'opaque', owner: this.owner };
    const tj = performance.now();
    const job = (async () => {
      const tr = dr.layer === 'transparent' || dr.layer === 'particles';
      dr.readsScene = tr && readsScene(desc.code || '');
      const primitive = { topology: desc.topology || 'triangle-list', cullMode: desc.cullMode || 'none' };
      const buffers = desc.vertexBuffers || [];
      //
      let wrapped =
        dr.layer === 'particles' && desc.volumeOcclusion !== false && !desc.blend ? wrapParticles(desc.code) : null;
      const load = () => {
        const key = (wrapped ? 'p' : tr ? 't' : 'o') + desc.code;
        let mp = this.mods.get(key);
        if (!mp) {
          mp = shader(d, COMMON_WGSL + (tr ? TRANS_WGSL : '') + (wrapped || desc.code), desc.label || 'drawable');
          this.mods.set(key, mp);
          mp.catch(() => this.mods.delete(key));
        }
        return mp;
      };
      const mod = await load();
      const g = [this.bgl, desc.bindGroupLayout || this.emptyBGL];
      if (tr) g.push(this.tbgl);
      const plain = () => {
        wrapped = null;
        return main();
      };
      const main = () =>
        load().then((m) =>
          d.createRenderPipelineAsync({
            label: desc.label,
            layout: d.createPipelineLayout({ bindGroupLayouts: wrapped ? [...g, this.vol.bgl] : g }),
            vertex: { module: m, entryPoint: 'vs', buffers },
            fragment: {
              module: m,
              entryPoint: 'fs',
              targets: tr
                ? [{ format: 'rgba16float', blend: desc.blend || PREMUL }]
                : [{ format: 'rgba16float' }, { format: 'rg16float' }],
            },
            primitive,
            depthStencil: {
              format: 'depth32float',
              depthCompare: 'greater-equal',
              depthWriteEnabled: tr ? false : (desc.depthWrite ?? true),
            },
          }),
        );
      const shOnly =
        desc.label === 'cover-shadow' || desc.label === 'trees-s2-cast' || desc.label === 'trees-grove-cast';
      if (shOnly) dr.__shOnly = true;
      const jobs = [
        shOnly
          ? Promise.resolve(null)
          : (wrapped
              ? main().then(
                  (pp) => {
                    dr.occluded = true;
                    return pp;
                  },
                  (e) => {
                    console.warn('engine: volume occlusion off for', desc.label, e.message);
                    return plain();
                  },
                )
              : main()
            ).then((pp) => {
              if (!this.baking && !tr) this.warmPipe(pp);
              return pp;
            }),
      ];
      if (desc.castsStaticShadow || desc.castsDynamicShadow)
        jobs.push(
          d.createRenderPipelineAsync({
            label: desc.label + '-shadow',
            layout: d.createPipelineLayout({ bindGroupLayouts: g.slice(0, 2) }),
            vertex: { module: mod, entryPoint: 'vsShadow', buffers: desc.shadowBuffers || buffers },
            fragment: /fn\s+fsShadow/.test(desc.code)
              ? { module: mod, entryPoint: 'fsShadow', targets: [] }
              : undefined,
            primitive: { ...primitive, cullMode: desc.shadowCull || 'none' },
            depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true },
          }),
        );
      [dr.pipe, dr.spipe] = await Promise.all(jobs);
      if (shOnly) dr.pipe = dr.spipe;
      this.compileTimes.push({
        owner: dr.owner,
        label: desc.label || '',
        kind: 'render',
        ms: Math.round(performance.now() - tj),
      });
    })();
    dr.job = this.isolate
      ? job.catch((e) => {
          dr.hidden = true;
          dr.error = e;
          this.fail(dr.owner, 'pipeline ' + (desc.label || ''), e);
        })
      : job;
    if (!this.isolate) dr.job.catch(() => {});
    this.pending.push(dr.job);
    this.drawables.push(dr);
    if (desc.order) this.drawables.sort((a, b) => (a.order || 0) - (b.order || 0));
    return dr;
  }
  //
  //
  warmPipe(pipe) {
    const d = this.device;
    this.warmV ||= ['rgba16float', 'rg16float', 'depth32float'].map((format) =>
      d.createTexture({ size: [4, 4], format, usage: GPUTextureUsage.RENDER_ATTACHMENT }).createView(),
    );
    const [c, v, z] = this.warmV,
      e = d.createCommandEncoder();
    const p = e.beginRenderPass({
      colorAttachments: [c, v].map((view) => ({ view, loadOp: 'clear', storeOp: 'discard' })),
      depthStencilAttachment: { view: z, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    p.setPipeline(pipe);
    p.end();
    d.queue.submit([e.finish()]);
  }
  async flush() {
    while (this.pending.length) await Promise.all(this.pending.splice(0));
  }
  //
  addMesh({
    label = 'mesh',
    positions,
    normals,
    indices,
    albedo = [0.5, 0.5, 0.5],
    transmit = [0, 0, 0],
    coverage = 1,
    transforms,
    transformsAt,
    dynamic = false,
    castShadow = true,
    doubleSided = true,
  }) {
    if (transformsAt) {
      transforms = transforms || transformsAt(0);
      dynamic = true;
    }
    const d = this.device,
      n = positions.length / 3,
      vb = new Float32Array(n * 9);
    const pc = albedo.length > 3;
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) {
        vb[i * 9 + c] = positions[i * 3 + c];
        vb[i * 9 + 3 + c] = normals[i * 3 + c];
        vb[i * 9 + 6 + c] = pc ? albedo[i * 3 + c] : albedo[c];
      }
    const xf = transforms || [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    const cnt = xf.length / 12;
    const rows = new Float32Array(cnt * 12),
      prow = new Float32Array(cnt * 12);
    const toRows = (o, x) => {
      for (let k = 0; k < cnt; k++)
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[k * 12 + r * 4 + c] = x[k * 12 + c * 3 + r];
    };
    toRows(rows, xf);
    prow.set(rows);
    if (!this.stdBGL)
      this.stdBGL = d.createBindGroupLayout({
        entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {} }],
      });
    const u = makeBuffer(
      d,
      new Float32Array([...transmit, coverage, 0.8, dynamic ? 1 : 0, doubleSided ? 1 : 0, 0]),
      GPUBufferUsage.UNIFORM,
    );
    const VU = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST;
    const v = makeBuffer(d, vb, GPUBufferUsage.VERTEX),
      ib = makeBuffer(d, indices instanceof Uint32Array ? indices : new Uint32Array(indices), GPUBufferUsage.INDEX),
      mb = makeBuffer(d, rows, VU);
    let pb = dynamic ? makeBuffer(d, rows, VU) : mb;
    let setAt = -1;
    const A = (l, o, f) => ({ shaderLocation: l, offset: o, format: f });
    const inst = (l) => ({
      arrayStride: 48,
      stepMode: 'instance',
      attributes: [A(l, 0, 'float32x4'), A(l + 1, 16, 'float32x4'), A(l + 2, 32, 'float32x4')],
    });
    const vbs = [
      { arrayStride: 36, attributes: [A(0, 0, 'float32x3'), A(1, 12, 'float32x3'), A(2, 24, 'float32x3')] },
      inst(3),
    ];
    const dr = this.addDrawable({
      label,
      code: STD_WGSL,
      bindGroupLayout: this.stdBGL,
      bindGroup: d.createBindGroup({ layout: this.stdBGL, entries: [{ binding: 0, resource: { buffer: u } }] }),
      vertexBuffers: [...vbs, inst(6)],
      shadowBuffers: vbs,
      castsStaticShadow: castShadow && !dynamic,
      castsDynamicShadow: castShadow && dynamic,
      draw: (p, view) => {
        p.setVertexBuffer(0, v);
        p.setVertexBuffer(1, mb);
        if (view.kind === 'main') p.setVertexBuffer(2, pb);
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexed(indices.length, cnt);
      },
    });
    dr.setTransforms = (x, prev) => {
      if (prev) {
        if (pb === mb) pb = makeBuffer(d, rows, VU);
        toRows(prow, prev);
      } else if (pb !== mb) {
        const f = this.fr;
        if (!f || f.reset || setAt < this.frameIdx - 1) toRows(prow, x);
        else if (f.histDt > 0) prow.set(rows);
      }
      setAt = this.frameIdx;
      toRows(rows, x);
      d.queue.writeBuffer(mb, 0, rows);
      if (pb !== mb) d.queue.writeBuffer(pb, 0, prow);
    };
    if (transformsAt)
      dr.animate = (f) => {
        toRows(prow, transformsAt(f.prevT));
        toRows(rows, transformsAt(f.t));
        d.queue.writeBuffer(mb, 0, rows);
        d.queue.writeBuffer(pb, 0, prow);
      };
    return dr;
  }
  //
  blitTo(e, st, sv, dt, dv, w, h) {
    if (this.fastCopy) this.blit(e, sv, dv, this.prof.tw(this.prof.tag !== 'other' ? this.prof.tag : 'copies'));
    else e.copyTextureToTexture({ texture: st }, { texture: dt }, [w, h]);
  }
  lensHook(p) {
    return p.lens ? 'lens' : p.name === 'lens' && p.post && !p.preResolve ? 'post' : null;
  }
  internalScale() {
    return !this.resolve || this.accumulate || this.mode === 1 ? 1 : clamp(this.params.get('engine.scale'), 0.5, 1);
  }
  resize(w, h, force) {
    const d = this.device;
    w = Math.max(16, Math.round(w));
    h = Math.max(16, Math.round(h));
    const sc = this.internalScale();
    if (this.T && !force && w === this.w && h === this.h && sc === this.scale) return;
    if (this.T) for (const t of this.T.all) t.destroy();
    this.w = this.canvas.width = w;
    this.h = this.canvas.height = h;
    this.scale = sc;
    const iw = (this.iw = sc === 1 ? w : Math.max(16, Math.round(w * sc))),
      ih = (this.ih = sc === 1 ? h : Math.max(16, Math.round(h * sc)));
    const all = [];
    const mk = (W, H, format = 'rgba16float') => {
      const t = d.createTexture({ size: [W, H], format, usage: RT });
      all.push(t);
      return t;
    };
    const T = (this.T = {
      all,
      hdr: mk(iw, ih),
      copy: mk(iw, ih),
      vel: mk(iw, ih, 'rg16float'),
      hvel: mk(iw, ih, 'rg16float'),
      depth: mk(iw, ih, 'depth32float'),
      fog: [mk(Math.ceil(iw / 2), Math.ceil(ih / 2)), mk(Math.ceil(iw / 2), Math.ceil(ih / 2))],
      hist: [mk(w, h), mk(w, h)],
      bl: [],
    });
    for (const k of ['hdr', 'copy', 'vel', 'hvel', 'depth']) T[k + 'V'] = T[k].createView();
    T.fogV = T.fog.map((t) => t.createView());
    T.histV = T.hist.map((t) => t.createView());
    const sceneBG = (c, z) =>
      d.createBindGroup({
        layout: this.tbgl,
        entries: [
          { binding: 0, resource: c },
          { binding: 1, resource: z },
        ],
      });
    T.sceneBG = sceneBG(T.copyV, T.depthV);
    let bw = Math.ceil(w / 2),
      bh = Math.ceil(h / 2);
    for (let i = 0; i < 6; i++) {
      T.bl.push({ w: bw, h: bh, v: mk(bw, bh).createView() });
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
    }
    const ubuf = (a = [], n = 8) => {
      const b = d.createBuffer({
        size: Math.max(32, (n * 4 + 15) & ~15),
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      all.push(b);
      const f = new Float32Array(b.size / 4);
      f.set(a);
      d.queue.writeBuffer(b, 0, f);
      return b;
    };
    const X = this.ext || {};
    this.fogU = ubuf([], Math.max(24, X.fogFloats || 0));
    this.gu = new Float32Array(this.fogU.size / 4);
    this.taaU = ubuf([], Math.max(56, X.taaFloats || 0));
    this.finU = ubuf([], Math.max(8, X.finalFloats || 0));
    this.cuU = ubuf([], 72);
    this.tu = new Float32Array(this.taaU.size / 4);
    this.fu = new Float32Array(this.finU.size / 4);
    this.cu = new Float32Array(72);
    T.fogBG = T.fogV.map((v) =>
      d.createBindGroup({
        layout: this.pubgl,
        entries: [
          { binding: 0, resource: { buffer: this.fogU } },
          { binding: 1, resource: v },
        ],
      }),
    );
    const bg = (p, u, vs) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: u } },
          { binding: 1, resource: this.sLin },
          ...vs.map((resource, i) => ({ binding: i + 2, resource })),
        ],
      });
    X.resize?.(iw, ih, w, h);
    T.taaBG = [0, 1].map((i) =>
      bg(this.taaP, this.taaU, [T.hdrV, T.histV[1 - i], T.velV, T.depthV, ...(X.taaInputs?.(i, T) || [])]),
    );
    T.taaBG2 = [0, 1].map((i) =>
      bg(this.taaP, this.taaU, [T.hdrV, T.histV[1 - i], T.hvelV, T.depthV, ...(X.taaInputs?.(i, T) || [])]),
    );
    const upU = T.bl.map((b) => ubuf([b.w, b.h])),
      upU2 = T.bl.map((b, i) => (i ? ubuf([T.bl[i - 1].w, T.bl[i - 1].h, 0.8]) : null));
    T.upBG = T.bl.map((b, i) => (i ? bg(this.upP, upU2[i], [b.v]) : null));
    const srcs = new Map();
    T.src = (v, k) => {
      let s = srcs.get(v);
      if (!s) {
        s = {
          down: T.bl.map((b, i) => bg(this.downP, upU[i], [i ? T.bl[i - 1].v : v])),
          fin: bg(this.finP, this.finU, [v, T.bl[0].v, ...(X.finalInputs?.(k, T) || [])]),
        };
        if (srcs.size > 16) srcs.clear();
        srcs.set(v, s);
      }
      return s;
    };
    T.downBG = [0, 1].map((k) => T.src(T.histV[k], k).down);
    T.finBG = [0, 1].map((k) => T.src(T.histV[k], k).fin);
    T.ownBG = (src = T.hdrV) =>
      d.createBindGroup({
        layout: this.ownBGL,
        entries: [{ buffer: this.cuU }, T.velV, T.depthV, src, this.sLin].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
    T.fixBG = T.ownBG();
    //
    if (iw !== w || ih !== h) {
      T.odep = mk(w, h, 'depth32float');
      T.ovel = mk(w, h, 'rg16float');
      T.odepV = T.odep.createView();
      T.ovelV = T.ovel.createView();
    } else {
      T.odep = T.depth;
      T.ovel = T.vel;
      T.odepV = T.depthV;
      T.ovelV = T.velV;
    }
    T.scratch = () =>
      T.scr ||
      (T.scr = [0, 1].map(() => {
        const t = mk(w, h),
          v = t.createView();
        return { t, v, bg: sceneBG(v, T.odepV) };
      }));
    this.resolve?.resize({
      inW: iw,
      inH: ih,
      outW: w,
      outH: h,
      color: T.hdrV,
      velocity: T.velV,
      depth: T.depthV,
      out: T.histV,
      outTex: T.hist,
    });
    this.reset = true;
    for (const p of this.parts) {
      const L = this.lensHook(p);
      this.hook(p, 'resize', L ? w : iw, L ? h : ih);
    }
  }
  //
  opaqueList() {
    const list = this.drawables.filter((x) => x.layer === 'opaque' && !x.__shOnly && this.visible(x));
    if (this.params.get('engine.trainFirst') < 0.5) return list;
    const early = (x) => x.owner === 'train' && !x.order;
    if (!list.some(early)) return list;
    const rest = list.filter((x) => !early(x)),
      k = rest.findIndex((x) => (x.order || 0) > -1);
    rest.splice(k < 0 ? rest.length : k, 0, ...list.filter(early));
    return rest;
  }
  visible(dr) {
    return (
      dr.pipe &&
      !dr.hidden &&
      !openHidden(dr.label) &&
      !this.skip.has(dr.label) &&
      !this.skip.has(dr.owner) &&
      !(this.unseen && this.unseen.has(dr.label))
    );
  }
  draw(pass, list, view) {
    for (const dr of list) {
      if (!this.visible(dr)) continue;
      pass.setPipeline(view.kind === 'main' ? dr.pipe : dr.spipe);
      pass.setBindGroup(1, dr.bindGroup || this.emptyBG);
      if (!this.isolate) dr.draw(pass, view);
      else
        try {
          dr.draw(pass, view);
        } catch (e) {
          dr.hidden = true;
          this.fail(dr.owner, 'draw ' + dr.label, e);
        }
    }
  }
  //
  drawPass(e, name, list, view, setup, desc) {
    const groups = [];
    if (this.prof.enabled && this.prof.perPart)
      for (const dr of list) {
        const g = groups[groups.length - 1];
        if (g && g.o === dr.owner) g.l.push(dr);
        else groups.push({ o: dr.owner, l: [dr] });
      }
    if (!groups.length) groups.push({ o: null, l: list });
    groups.forEach((g, i) => {
      const ds = desc(i > 0);
      ds.label = g.o ? `${name}.${g.o}` : name;
      ds.timestampWrites = this.prof.tw(g.o ? `${name}.${g.o}` : name);
      const p = e.beginRenderPass(ds);
      setup(p);
      this.draw(p, g.l, view);
      p.end();
    });
  }
  fullPass(e, target, pipe, bgs, load = 'clear', name = 'post') {
    const q = e.beginRenderPass({
      label: name,
      colorAttachments: (Array.isArray(target) ? target : [target]).map((view) => ({
        view,
        loadOp: load,
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      timestampWrites: this.prof.tw(name),
    });
    q.setPipeline(pipe);
    bgs.forEach((b, i) => q.setBindGroup(i, b));
    q.draw(3);
    q.end();
  }
  bakeStaticShadows() {
    const e = this.device.createCommandEncoder();
    for (let i = 0; i < 2; i++) {
      const p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.smTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      p.setBindGroup(0, this.sViews[i].bg);
      this.draw(
        p,
        this.drawables.filter((x) => x.castsStaticShadow && x.spipe),
        {
          kind: 'shadow',
          level: i,
          texel: this.sm[i].ts,
          camPos: layout.heroCamera(6).position,
          planes: planes(this.sm[i].m),
          viewProj: this.sm[i].m,
          t: 0,
          prevT: 0,
          width: SM_N,
          height: SM_N,
        },
      );
      p.end();
    }
    for (const view of this.dynV)
      e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      }).end();
    this.device.queue.submit([e.finish()]);
  }
  sunBox(bodies) {
    const sv = this.sunView;
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9,
      z0 = 1e9;
    for (const B of bodies)
      for (const sg of [-1, 0, 1]) {
        const x = B.pos[0] + B.fwd[0] * B.halfLen * sg,
          y = B.pos[1] + B.fwd[1] * B.halfLen * sg,
          z = B.pos[2] + B.fwd[2] * B.halfLen * sg;
        const cx = sv[0] * x + sv[4] * y + sv[8] * z + sv[12],
          cy = sv[1] * x + sv[5] * y + sv[9] * z + sv[13];
        x0 = Math.min(x0, cx);
        x1 = Math.max(x1, cx);
        y0 = Math.min(y0, cy);
        y1 = Math.max(y1, cy);
        z0 = Math.min(z0, -(sv[2] * x + sv[6] * y + sv[10] * z + sv[14]));
      }
    return { x0, x1, y0, y1, z0 };
  }
  camMatrix(c, asp) {
    return mmul(perspectiveRevInf(fovRad(c), asp, NEAR), lookAt(c.position, c.target));
  }
  render(t, cam) {
    const c0 = this.prof.enabled ? performance.now() : 0;
    if (this.scale !== this.internalScale()) this.resize(this.w, this.h, true);
    const d = this.device,
      T = this.T,
      U = this.U,
      w = this.iw,
      h = this.ih,
      W = this.w,
      H = this.h,
      X = this.ext;
    const fov = fovRad(cam),
      asp = W / H;
    const pos = Array.from(cam.position),
      tgt = Array.from(cam.target),
      fwd = norm(sub(tgt, pos));
    const V = lookAt(pos, tgt);
    const nj = mmul(perspectiveRevInf(fov, asp, NEAR), V);
    let reset = !!(
      this.reset ||
      this.lastT === undefined ||
      t < this.lastT - 1e-4 ||
      t - this.lastT > 0.25 ||
      cam.shot !== this.lastShot ||
      !!cam.override !== this.lastOv
    );
    let moved = false;
    if (!reset && this.lastCam) {
      const dd = len(sub(pos, this.lastCam.p)),
        c = dot(fwd, this.lastCam.f);
      if (dd > 8 || c < 0.9) reset = true;
      else moved = dd > 1e-5 || c < 0.9999999 || Math.abs(fov - this.lastCam.fov) > 1e-5;
    }
    if (reset) this.acc = 0;
    this.reset = false;
    this.lastShot = cam.shot;
    this.lastOv = !!cam.override;
    if (!this.fixExp) this.exposure = LOOK.exposure * (cam.exposure || 1);
    const histDt = reset ? 0 : Math.max(0, t - this.lastT);
    this.lastT = t;
    this.lastCam = { p: pos, f: fwd, fov };
    const dt = VEL_DT,
      prevT = t - dt;
    const hist = reset ? nj : this.prevNJ;
    let prev;
    if (cam.onPath ? cam.onPath.lens : !cam.override && cam.shot !== undefined) {
      prev = this.camMatrix(
        cam.onPath
          ? __onpath.before(cam, prevShotCamera(t, dt, cam.onPath, this.train))
          : prevShotCamera(t, dt, cam, this.train),
        asp,
      );
      this.ovPrev = null;
    } else {
      if (reset) this.ovPrev = null;
      else if (moved) this.ovPrev = hist;
      else if (histDt > 0) this.ovPrev = null;
      prev = this.ovPrev || nj;
    }
    this.hold = !reset && histDt === 0 ? (this.hold || 0) + 1 : 0;
    const sample = this.accumulate ? this.acc : Math.max(0, Math.round(t * 60)) + this.hold;
    const ji = (sample % (this.accumulate ? 256 : 16)) + 1;
    const noTAA = this.skip.has('taa');
    const own =
      this.resolve &&
      !noTAA &&
      !this.accumulate &&
      this.mode !== 1 &&
      (this.scale < 1 || this.params.get('engine.taa') > 0.5);
    let jit = [0, 0];
    if (!noTAA)
      jit =
        own && this.resolve.jitter
          ? this.resolve.jitter(sample, w, h, W, H)
          : [halton(ji, 2) - 0.5, halton(ji, 3) - 0.5];
    const P = mmul(perspectiveRevInf(fov, asp, NEAR, (jit[0] * 2) / w, (jit[1] * 2) / h), V),
      inv = invert(P);
    const focus = cam.focusDistance > 0 ? cam.focusDistance : len(sub(tgt, pos));
    const si = shotInfo(t, cam);
    const lens = {
      focusDistance: focus,
      aperture: cam.aperture || 5.6,
      shutter: cam.shutter ?? 1 / 120,
      exposure: cam.exposure || 1,
      grade: cam.grade ?? si.grade,
      fovY: (fov * 180) / Math.PI,
      shot: cam.shot ?? si.shot,
      override: cam.onPath ? !cam.onPath.lens : !!cam.override,
    };
    const fr = (this.fr = {
      t,
      dt,
      prevT,
      reset,
      camPos: pos,
      width: w,
      height: h,
      outWidth: W,
      outHeight: H,
      frame: sample,
      sample,
      age: this.acc,
      viewProj: nj,
      prevViewProj: prev,
      histDt,
      histViewProj: hist,
      cam,
      lens,
      views: [],
      pxScale: H / (2 * Math.tan(fov / 2)),
    });
    //
    const s = this.train.frontS(t);
    const tc = layout.trackPos(s - 38);
    const dyn = this.drawables.filter((x) => x.castsDynamicShadow && x.spipe && this.visible(x));
    const hasDyn = dyn.length > 0 && !this.skip.has('dynshadow');
    const bodies = this.train.bodies(t);
    const { x0, x1, y0, y1, z0 } = this.sunBox(bodies);
    if (this.dynH === undefined) {
      let m = 0;
      for (let q = 0; q <= layout.DURATION; q += layout.DURATION / 24) {
        const b = this.sunBox(this.train.bodies(q));
        m = Math.max(m, b.x1 - b.x0, b.y1 - b.y0);
      }
      this.dynH = Math.ceil((m / 2) * 1.05 + 10);
    }
    const DH = this.dynH,
      dts = (2 * DH) / DYN_N,
      qx = Math.round((x0 + x1) / 2 / dts) * dts,
      qy = Math.round((y0 + y1) / 2 / dts) * dts;
    const dm = mmul(ortho(qx - DH, qx + DH, qy - DH, qy + DH, z0 - 10, z0 + 1050), this.sunView);
    fr.cullVP = nj;
    if (fieldOn() && !this.baking) {
      seatCull(this.ctx?.terrain, (q, c, a) => {
        const s = stagedCam(Math.min(34.999, Math.max(0, q)), this.train);
        return this.camMatrix(playedCam(q, { ...s, shot: c.shot }), a);
      });
      fr.cullVP = cullM(nj, cam, t);
    }
    const view = {
      kind: 'main',
      camPos: pos,
      planes: pairPlanes(planes(fr.cullVP), nj, planes),
      t,
      prevT,
      fovY: fov,
      pxScale: fr.pxScale,
      viewProj: nj,
      width: w,
      height: h,
    };
    if (cam.played && !cam.override) {
      const sc = stagedCam(t, this.train);
      if (sc?.position)
        view.staged = fr.staged = {
          t,
          cam: sc,
          kind: 'main',
          camPos: Array.from(sc.position),
          viewProj: this.camMatrix(sc, asp),
          fovY: fovRad(sc),
        };
    }
    fr.views.push(view);
    const sviews = [];
    if (hasDyn)
      sviews.push({
        kind: 'dynShadow',
        level: 0,
        texel: dts,
        camPos: pos,
        planes: planes(dm),
        t,
        prevT,
        viewProj: dm,
        pxScale: view.pxScale,
        width: DYN_N,
        height: DYN_N,
      });
    if (DYN_LAYERS > 1) {
      //
      const fp = [pos[0] + fwd[0] * focus, pos[1] + fwd[1] * focus, pos[2] + fwd[2] * focus];
      let best = null,
        bd = 1e9;
      for (const B of bodies) {
        const a = clamp(dot(sub(fp, B.pos), B.fwd), -B.halfLen, B.halfLen);
        const q = [B.pos[0] + B.fwd[0] * a, B.pos[1] + B.fwd[1] * a + 1.8, B.pos[2] + B.fwd[2] * a];
        const l = len(sub(q, fp));
        if (l < bd) {
          bd = l;
          best = q;
        }
      }
      let on = 0,
        nts = 0,
        NH = 0;
      if (hasDyn && best && this.params.get('engine.nearShadow') > 0.5 && !this.skip.has('nearshadow')) {
        const dist = len(sub(best, pos)),
          half = dist * Math.tan(fov / 2) * asp * 0.9;
        NH = clamp(2 ** (Math.round(Math.log2(Math.max(half, 6)) * 4) / 4), 6, 24);
        nts = (2 * NH) / DYN_N;
        if (bd < 40 && NH < DH * 0.6) {
          on = 1;
          const sv = this.sunView,
            m = (r) => sv[r] * best[0] + sv[4 + r] * best[1] + sv[8 + r] * best[2] + sv[12 + r];
          const cx = Math.round(m(0) / nts) * nts,
            cy = Math.round(m(1) / nts) * nts;
          const nm = mmul(ortho(cx - NH, cx + NH, cy - NH, cy + NH, z0 - 10, z0 + 1050), sv);
          U.set(nm, 176);
          this.writeView(3, nm, 1, nts);
          sviews.push({
            kind: 'dynShadow',
            level: 1,
            texel: nts,
            camPos: pos,
            planes: planes(nm),
            t,
            prevT,
            viewProj: nm,
            pxScale: view.pxScale,
            width: DYN_N,
            height: DYN_N,
          });
        }
      }
      U.set([nts, 1060, on, NH], 192);
    }
    fr.views.push(...sviews);
    this.vol.seen = [];
    if (this.ctx) this.vol.watch(this.ctx);
    this.unseen = hiddenNow(this, fr);
    for (const p of this.parts) this.hook(p, 'update', t, fr);
    for (const dr of this.drawables) if (dr.animate && !dr.hidden) dr.animate(fr);
    U.set(P, 0);
    U.set(prev, 16);
    U.set(nj, 32);
    U.set(inv, 48);
    this.prevNJ = nj;
    U.set(
      [
        ...pos,
        t,
        ...layout.SUN_DIR,
        sample % 4096,
        ...this.light.sunE,
        0,
        w,
        h,
        1 / w,
        1 / h,
        ...((this.ctx?.physics?.wind?.mean?.length === 3 && Array.from(this.ctx.physics.wind.mean)) || WIND3),
        prevT,
        t,
        this.exposure,
        this.fog,
        this.mode,
      ],
      64,
    );
    U.set(this.sm[0].m, 88);
    U.set(this.sm[1].m, 104);
    U.set(dm, 120);
    U.set(
      [this.sm[0].ts, this.sm[1].ts, dts, hasDyn ? 1 : 0, this.sm[0].range, this.sm[1].range, 1060, 0, ...tc, s],
      136,
    );
    this.light.envP.slice(0, 6).forEach((q, i) => U.set([q[0], q[1], q[2], 0], 148 + i * 4));
    this.trainLen ??= (() => {
      const B = this.train.bodies(0),
        l = B[B.length - 1];
      return this.train.frontS(0) - layout.trackProject(l.pos[0], l.pos[2])[0] + l.halfLen - 1;
    })();
    U.set([this.skip.has('fine') ? 0 : this.light.fine, hasDyn && this.mode !== 1 ? this.trainLen : 0, 0, 0], 172);
    openUniform(U);
    this.owLut.update(this.ctx?.terrain);
    X.frameUniform?.(U, fr);
    d.queue.writeBuffer(this.ub, 0, U);
    this.writeView(2, dm, 0, dts);
    //
    let fix = false;
    if (!reset && !this.accumulate) {
      fix = Math.abs(histDt - dt) > dt * 0.2;
      if (!fix)
        for (let i = 0; i < 16; i++)
          if (Math.abs(hist[i] - prev[i]) > 0.05 * Math.max(1, Math.abs(prev[i]))) {
            fix = true;
            break;
          }
    }
    //
    this.U2.set(U);
    this.U2.set(hist, 16);
    this.U2[83] = t - histDt;
    d.queue.writeBuffer(this.ubH, 0, this.U2);
    const invNJ = invert(nj);
    const info = {
      fr,
      cam: cam.shot === undefined ? { ...cam, shot: si.shot } : cam,
      lens,
      grade: lens.grade,
      exposure: this.exposure,
      clean: this.mode === 1,
      width: W,
      height: H,
      inWidth: w,
      inHeight: h,
      alpha: 0,
      params: this.params,
    };
    this.gu[0] = reset || noTAA ? 0 : 0.88;
    this.gu.set(hist, 8);
    X.fogUniform?.(this.gu, info);
    d.queue.writeBuffer(this.fogU, 0, this.gu);
    const e = this.prof.begin();
    for (const p of this.parts) if (!this.skip.has(p.name)) this.hook(p, 'prepare', e, fr);
    for (const sv of sviews)
      this.drawPass(
        e,
        sv.level ? 'nearShadow' : 'dynShadow',
        dyn,
        sv,
        (p) => p.setBindGroup(0, this.sViews[2 + sv.level].bg),
        (more) => ({
          colorAttachments: [],
          depthStencilAttachment: {
            view: this.dynV[sv.level],
            depthClearValue: 1,
            depthLoadOp: more ? 'load' : 'clear',
            depthStoreOp: 'store',
          },
        }),
      );
    this.prof.tag = 'ext';
    X.beforeMain?.(e, fr);
    this.prof.tag = 'other';
    //
    const fogOn = !this.skip.has('fog');
    this.drawPass(
      e,
      'opaque',
      this.opaqueList(),
      view,
      (p) => p.setBindGroup(0, this.mainView.bg),
      (more) => ({
        colorAttachments: [fogOn ? T.copyV : T.hdrV, T.velV].map((v) => ({
          view: v,
          loadOp: more ? 'load' : 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        })),
        depthStencilAttachment: {
          view: T.depthV,
          depthClearValue: 0,
          depthLoadOp: more ? 'load' : 'clear',
          depthStoreOp: 'store',
        },
      }),
    );
    if (X.afterOpaque && !this.skip.has('xopaque')) {
      const O = {
        src: fogOn ? T.copy : T.hdr,
        srcView: fogOn ? T.copyV : T.hdrV,
        dst: fogOn ? T.hdr : T.copy,
        dstView: fogOn ? T.hdrV : T.copyV,
        depth: T.depth,
        depthView: T.depthV,
        velocity: T.vel,
        velocityView: T.velV,
        width: w,
        height: h,
        fr,
        frameBG: this.mainView.bg,
        invViewProj: inv,
        near: NEAR,
      };
      const home = O.src;
      this.prof.tag = 'ext';
      X.afterOpaque(e, O);
      this.prof.tag = 'other';
      if (O.src !== home) this.blitTo(e, O.src, O.srcView, O.dst, O.dstView, w, h);
    }
    const k = this.frameIdx & 1;
    const full = (target, pipe, bgs, load, name) => this.fullPass(e, target, pipe, bgs, load, name);
    const fast = (this.fastCopy = this.params.get('engine.fastCopy') > 0.5);
    const copy = () => this.blitTo(e, T.hdr, T.hdrV, T.copy, T.copyV, w, h);
    if (fogOn) {
      if (this.accumulate) this.fullP ||= this.fogLate('fsFull');
      else if (!this.fogP) {
        this.fogP = this.fogLate('fsFog');
        this.compP = this.fogLate('fsComp');
      }
      if (this.accumulate) full(T.hdrV, this.fullP, [this.mainView.bg, T.fogBG[0], T.sceneBG], 'clear', 'fog');
      else {
        full(T.fogV[k], this.fogP, [this.histView.bg, T.fogBG[1 - k], T.sceneBG], 'clear', 'fog');
        if (!X.composite?.(e, k))
          full(
            T.hdrV,
            (this.compP ||= this.fogLate('fsComp')),
            [this.mainView.bg, T.fogBG[k], T.sceneBG],
            'clear',
            'composite',
          );
      }
    }
    const tg = {
      color: T.hdr,
      colorView: T.hdrV,
      colorCopy: T.copy,
      colorCopyView: T.copyV,
      format: 'rgba16float',
      depth: T.depth,
      depthView: T.depthV,
      velocity: T.vel,
      velocityView: T.velV,
      width: w,
      height: h,
      frameBG: this.mainView.bg,
      sceneBG: T.sceneBG,
      fr,
      lens,
      dt,
      near: NEAR,
      viewProj: nj,
      prevViewProj: prev,
      refresh: copy,
    };
    if (X.afterFog) {
      copy();
      this.prof.tag = 'ext';
      X.afterFog(e, { ...tg, fogView: T.fogV[k] });
      this.prof.tag = 'other';
    }
    //
    let pre;
    for (const q of this.parts)
      if (q.preTransparent && !q.failed && !this.skip.has(q.name) && !(this.unseen && this.unseen.has(q.name))) {
        if (!T.dcopy) {
          T.dcopy = d.createTexture({ size: [w, h], format: 'depth32float', usage: RT });
          T.all.push(T.dcopy);
          T.dcopyV = T.dcopy.createView();
          T.sceneCopyBG = d.createBindGroup({
            layout: this.tbgl,
            entries: [
              { binding: 0, resource: T.copyV },
              { binding: 1, resource: T.dcopyV },
            ],
          });
        }
        pre ||= {
          ...tg,
          depthCopy: T.dcopy,
          depthCopyView: T.dcopyV,
          sceneCopyBG: T.sceneCopyBG,
          depthFormat: 'depth32float',
          velocityFormat: 'rg16float',
          invViewProj: inv,
          view,
          refresh: () => {
            copy();
            e.copyTextureToTexture({ texture: T.depth }, { texture: T.dcopy }, [w, h]);
          },
        };
        if (q.lazyCopy) {
          const r0 = pre.refresh;
          let done = false;
          pre.refresh = () => {
            done = true;
            r0();
          };
          pre.need = () => {
            if (!done) pre.refresh();
          };
        } else pre.refresh();
        this.hook(q, 'preTransparent', e, pre);
      }
    const tr = this.drawables.filter((x) => x.layer === 'transparent' && this.visible(x));
    if (tr.length) {
      if (!fast || tr.some((x) => x.readsScene)) copy();
      this.drawPass(
        e,
        'transparent',
        tr,
        view,
        (p) => {
          p.setBindGroup(0, this.mainView.bg);
          p.setBindGroup(2, T.sceneBG);
        },
        () => ({
          colorAttachments: [{ view: T.hdrV, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: T.depthV, depthReadOnly: true },
        }),
      );
    }
    for (const q of this.parts)
      if (q.post && !q.failed && !this.skip.has(q.name) && this.lensHook(q) !== 'post') {
        if (q.name !== 'plume' && q.name !== 'fx') copy();
        this.hook(q, 'post', e, tg);
      }
    const cu = this.cu;
    let cuSet = false;
    const setCU = () => {
      if (cuSet) return;
      cuSet = true;
      cu.set(inv, 0);
      cu.set(nj, 16);
      cu.set(prev, 32);
      cu.set(hist, 48);
      cu.set([w, h, clamp(histDt / dt, 0, 4), 0, W, H, 0, 0], 64);
      d.queue.writeBuffer(this.cuU, 0, cu);
    };
    if (own)
      ((this.prof.tag = 'resolve'),
        this.resolve.encode(e, {
          k,
          reset,
          age: this.acc,
          sample,
          invViewProj: inv,
          viewProj: nj,
          prevViewProj: prev,
          velDt: dt,
          histViewProj: hist,
          histDt,
          jitter: jit,
          exposure: this.exposure,
          near: NEAR,
          fr,
          timing: (n) => this.prof.tw('resolve' + (n ? '.' + n : '')),
        }));
    else {
      const alpha = reset || noTAA ? 0 : this.accumulate ? this.acc / (this.acc + 1) : 0.9;
      const tu = this.tu;
      tu.set([alpha, this.accumulate ? 1 : 0, this.exposure, 0, w, h, 1 / w, 1 / h]);
      tu.set(inv, 8);
      tu.set(nj, 24);
      tu.set(hist, 40);
      info.alpha = alpha;
      X.taaUniform?.(tu, info);
      d.queue.writeBuffer(this.taaU, 0, tu);
      const fx = fix && !noTAA;
      if (fx) {
        setCU();
        full(T.hvelV, this.fixP, [T.fixBG], 'clear', 'velfix');
      }
      full(T.histV[k], this.taaP, [fx ? T.taaBG2[k] : T.taaBG[k]], 'clear', 'resolve');
    }
    this.prof.tag = 'other';
    //
    const clean = this.mode === 1;
    let out = { t: T.hist[k], v: T.histV[k] };
    const parts = this.drawables.filter((x) => x.layer === 'particles' && this.visible(x));
    const lenses =
      clean || this.baking ? [] : this.parts.filter((q) => this.lensHook(q) && !q.failed && !this.skip.has(q.name));
    if (parts.length || lenses.length || X.afterResolve) {
      if (T.odep !== T.depth) {
        setCU();
        const q = e.beginRenderPass({
          label: 'upsample',
          colorAttachments: [{ view: T.ovelV, loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: T.odepV, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' },
          timestampWrites: this.prof.tw('upsample'),
        });
        q.setPipeline(this.upsP);
        q.setBindGroup(0, T.fixBG);
        q.draw(3);
        q.end();
      }
      this.U2.set(U);
      this.U2.set(nj, 0);
      this.U2.set(invNJ, 48);
      this.U2.set([W, H, 1 / W, 1 / H], 76);
      d.queue.writeBuffer(this.ubO, 0, this.U2);
      const S = T.scratch();
      const cp = (a, b) => this.blitTo(e, a.t, a.v, b.t, b.v, W, H);
      const ofr = w === W ? fr : { ...fr, width: W, height: H };
      const stage = (fn, read = true) => {
        const [A, B] = S;
        if (A !== out) {
          cp(out, A);
          if (own && !RM.RESOLVE_OPAQUE) full(A.v, this.oneP, [], 'load', 'alpha');
        }
        if (read || !fast) cp(A, B);
        const g = {
          color: A.t,
          colorView: A.v,
          colorCopy: B.t,
          colorCopyView: B.v,
          format: 'rgba16float',
          depth: T.odep,
          depthView: T.odepV,
          velocity: T.ovel,
          velocityView: T.ovelV,
          width: W,
          height: H,
          depthSize: [W, H],
          frameBG: this.outView.bg,
          sceneBG: B.bg,
          fr: ofr,
          lens,
          dt,
          exposure: this.exposure,
          near: NEAR,
          viewProj: nj,
          prevViewProj: prev,
          invViewProj: invNJ,
          fovY: lens.fovY,
          aspect: asp,
          clean,
          accumulate: this.accumulate,
          refresh: () => cp(A, B),
        };
        const r = fn(g);
        out = r && r.view && r.texture ? { t: r.texture, v: r.view } : A;
      };
      if (X.afterResolve) stage((g) => X.afterResolve(e, g));
      if (parts.length)
        stage(
          (g) => {
            this.drawPass(
              e,
              'particles',
              parts,
              { ...view, width: W, height: H, pxScale: H / (2 * Math.tan(fov / 2)) },
              (p) => {
                p.setBindGroup(0, this.outView.bg);
                p.setBindGroup(2, g.sceneBG);
                this.vol.on = this.params.get('engine.volumeOcclusion') > 0.5;
                p.setBindGroup(3, this.vol.group());
              },
              () => ({
                colorAttachments: [{ view: g.colorView, loadOp: 'load', storeOp: 'store' }],
                depthStencilAttachment: { view: T.odepV, depthReadOnly: true },
              }),
            );
          },
          parts.some((x) => x.readsScene),
        );
      for (const q of lenses) stage((g) => this.hook(q, this.lensHook(q), e, g));
    }
    this.outTex = out.t;
    const src = T.src(out.v, k);
    if (!clean && !this.skip.has('bloom')) {
      T.bl.forEach((b, i) => full(b.v, this.downP, [src.down[i]], 'clear', 'bloom'));
      for (let i = 5; i > 0; i--) full(T.bl[i - 1].v, this.upP, [T.upBG[i]], 'load', 'bloom');
    }
    let norm_ = 0;
    for (let i = 0; i < 6; i++) norm_ += 0.8 ** i;
    this.fu.set([
      W,
      H,
      this.exposure,
      clean || this.skip.has('bloom') ? 0 : LOOK.bloom,
      clean ? 0 : LOOK.vignette,
      clean ? 0 : 1,
      sample % 997,
      1 / norm_,
    ]);
    X.finalUniform?.(this.fu, info);
    d.queue.writeBuffer(this.finU, 0, this.fu);
    X.beforeFinal?.(e);
    full(
      this.prof.serial ? (T.dbgV ||= mk2(this)) : this.ctx2.getCurrentTexture().createView(),
      this.finP,
      [src.fin],
      'clear',
      'final',
    );
    if (this.prof.enabled) this.prof.end(e, t, c0 ? performance.now() - c0 : 0);
    this.prof.submit(e);
    if (this.prof.enabled) this.prof.addCpu('total', performance.now() - c0);
    this.frameIdx++;
    this.acc++;
  }
}
