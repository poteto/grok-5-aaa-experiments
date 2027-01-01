import { shader } from '../../engine/gpu.js';
import { buildTiles } from './tiles.js';

const DERIV = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> PP: array<vec4f, 2>; // x = height scale (meters per unit h) / texel size (m) ; sun xz, rise per texel, on
@group(0) @binding(3) var smp: sampler;
@compute @workgroup_size(8, 8) fn deriv(@builtin(global_invocation_id) g: vec3u) {
  let P = PP[0];
  let n = i32(textureDimensions(src).x);
  let c = vec2i(g.xy);
  if (c.x >= n || c.y >= n) { return; }
  let l = textureLoad(src, (c + vec2i(n - 1, 0)) % n, 0).r; let r = textureLoad(src, (c + vec2i(1, 0)) % n, 0).r;
  let d = textureLoad(src, (c + vec2i(0, n - 1)) % n, 0).r; let u = textureLoad(src, (c + vec2i(0, 1)) % n, 0).r;
  let h = textureLoad(src, c, 0).r;
  let sx = (r - l) * 0.5 * P.x; let sz = (u - d) * 0.5 * P.x;
  // cavity: height relative to neighborhood mean
  var m = 0.0;
  if (P.z > 0.5) { m = textureLoad(src, c, 0).g; } else {
  for (var k = 0; k < 8; k++) {
    let a = f32(k) * 0.785398;
    let o = vec2i(round(vec2f(cos(a), sin(a)) * P.y));
    m += textureLoad(src, (c + o + n) % n, 0).r;
  }
  m /= 8.0; }
  var w = select(sx * sx + sz * sz, h, P.z > 0.5);   // w keeps the height for relief mapping
  if (PP[1].w > 0.5) {
    // self-shadowing of the lumps under the fixed low sun
    let uv = (vec2f(c) + 0.5) / f32(n);
    var vis = 1.0; var d = 1.5;
    for (var k = 0; k < 48; k++) {
      let hs = textureSampleLevel(src, smp, uv + PP[1].xy * d / f32(n), 0.0).r;
      let dz = (hs - h) * P.x - d * PP[1].z;   // in texels
      let pen = 0.5 + d * 0.05;
      vis = min(vis, clamp(1.0 - dz / pen, 0.0, 1.0));
      if (vis <= 0.0) { break; }
      d += 1.0 + d * 0.08;
    }
    w = vis;
  }
  textureStore(dst, c, vec4f(sx, sz, h - m, w));
}
`;

const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst).x;
  if (g.x >= n || g.y >= n) { return; }
  let c = vec2i(g.xy) * 2;
  let v = textureLoad(src, c, 0) + textureLoad(src, c + vec2i(1, 0), 0) + textureLoad(src, c + vec2i(0, 1), 0) + textureLoad(src, c + vec2i(1, 1), 0);
  textureStore(dst, g.xy, v * 0.25);
}
`;

function box(src, n, r) {
  const M = n - 1,
    t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    inv = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    const q = j * n;
    for (let i = -r; i <= r; i++) s += src[q + (i & M)];
    for (let i = 0; i < n; i++) {
      t[q + i] = s * inv;
      s += src[q + ((i + r + 1) & M)] - src[q + ((i - r) & M)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += t[(j & M) * n + i];
    for (let j = 0; j < n; j++) {
      o[j * n + i] = s * inv;
      s += t[((j + r + 1) & M) * n + i] - t[((j - r) & M) * n + i];
    }
  }
  return o;
}

export function buildDetailTextures(device, seed, sunDir = [-0.57, 0.13, -0.81]) {
  {
    const pre = shelf.take(device, 'detail', seed + ':' + sunDir.join());
    if (pre) return pre;
  }
  const derP = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader(device, DERIV, 'snowDetailDeriv'), entryPoint: 'deriv' },
  });
  const mipP = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader(device, MIP, 'snowDetailMip'), entryPoint: 'mip' },
  });
  const enc = device.createCommandEncoder(),
    pass = enc.beginComputePass();
  const rs = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const hl = Math.hypot(sunDir[0], sunDir[2]) || 1,
    rise = Math.max(0.2, (sunDir[1] / hl) * 1.6);
  const out = {};
  for (const T of buildTiles(seed)) {
    const { n, meters } = T,
      gain = 1;
    let ss = 0;
    for (let i = 0; i < n * n; i++) ss += T.height[i] ** 2;
    const rms = Math.sqrt(ss / (n * n)) || 1e-4;
    const texel = meters / n,
      data = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) data[i] = (T.height[i] / rms) * 0.25;
    const unit = rms * 4 * gain,
      mips = Math.log2(n) + 1,
      wide = T.name === 'rubble';
    const tmp = device.createTexture({
      size: [n, n],
      format: wide ? 'rg32float' : 'r32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    if (wide) {
      const s = box(box(data, n, 2), n, 1),
        m = box(box(s, n, 8), n, 8),
        d2 = new Float32Array(n * n * 2);
      for (let i = 0; i < n * n; i++) {
        d2[i * 2] = s[i];
        d2[i * 2 + 1] = m[i];
      }
      device.queue.writeTexture({ texture: tmp }, d2, { bytesPerRow: n * 8 }, [n, n]);
    } else device.queue.writeTexture({ texture: tmp }, data, { bytesPerRow: n * 4 }, [n, n]);
    const tex = device.createTexture({
      size: [n, n],
      format: 'rgba16float',
      mipLevelCount: mips,
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      label: 'tile_' + T.name,
    });
    const ub = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(
      ub,
      0,
      new Float32Array([
        unit / texel,
        T.name === 'grain' ? 3 : 10,
        wide ? 1 : 0,
        0,
        sunDir[0] / hl,
        sunDir[2] / hl,
        rise,
        T.name === 'settled' ? 1 : 0,
      ]),
    );
    pass.setPipeline(derP);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: derP.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: tmp.createView() },
          { binding: 1, resource: tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
          { binding: 2, resource: { buffer: ub } },
          { binding: 3, resource: rs },
        ],
      }),
    );
    pass.dispatchWorkgroups(n / 8, n / 8);
    pass.setPipeline(mipP);
    for (let m = 1; m < mips; m++) {
      const s = Math.max(1, n >> m);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: mipP.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: tex.createView({ baseMipLevel: m - 1, mipLevelCount: 1 }) },
            { binding: 1, resource: tex.createView({ baseMipLevel: m, mipLevelCount: 1 }) },
          ],
        }),
      );
      pass.dispatchWorkgroups(Math.ceil(s / 8), Math.ceil(s / 8));
    }
    console.log('snow tile', T.name, n, meters, rms);
    out[T.name] = tex;
  }
  pass.end();
  device.queue.submit([enc.finish()]);
  return out;
}

const HORIZON = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var<uniform> P: array<vec4f, 2>;   // sun dir, texel (m) ; size (m)
fn H(uv: vec2f) -> f32 { return textureSampleLevel(src, smp, uv, 0.0).r; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst);
  if (g.x >= n.x || g.y >= n.y) { return; }
  let uv = (vec2f(g.xy) + 0.5) / vec2f(n);
  let tx = P[0].w; let inv = 1.0 / P[1].x;
  let L = P[0].xyz;
  let hl = max(length(L.xz), 1e-4);
  let lh = L.xz / hl;
  let tanE = L.y / hl;
  let h0 = H(uv) + 0.004;
  var vis = 1.0; var wide = 1.0; var thick = 0.0;
  var d = tx;
  var stp = tx;
  for (var i = 0; i < 64; i++) {
    let dz = H(uv + lh * d * inv) - (h0 + d * tanE);
    // penumbra: sun disc widened for light diffusing through snow
    let pen = d * 0.03 + 0.006;
    vis = min(vis, clamp(0.5 - dz / pen, 0.0, 1.0));
    wide = min(wide, clamp(1.0 - (dz + pen * 0.5) / (pen * 2.0 + 0.03), 0.0, 1.0));
    thick += clamp(dz / 0.01, 0.0, 1.0) * stp;
    if (d > 6.0 || (wide <= 0.0 && thick > 0.5)) { break; }
    stp = min(tx * (1.0 + f32(i) * 0.08), 0.2);
    d += stp;
  }
  // sky visibility over ~2 m
  let e = tx * 3.0 * inv;
  let gr = vec2f(H(uv + vec2f(e, 0.0)) - H(uv - vec2f(e, 0.0)), H(uv + vec2f(0.0, e)) - H(uv - vec2f(0.0, e))) / (6.0 * tx);
  var occ = 0.0;
  for (var k = 0; k < 8; k++) {
    let a = f32(k) * 0.785398 + 0.2;
    let dd = vec2f(cos(a), sin(a));
    var mx = -10.0; var r = 0.15;
    for (var j = 0; j < 6; j++) { mx = max(mx, (H(uv + dd * r * inv) - h0) / r); r *= 1.7; }
    occ += sin(clamp(atan(mx) - atan(dot(gr, dd)), 0.0, 1.5708));
  }
  let edge = smoothstep(0.86, 0.98, max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0);
  let o = vec4f(vis, wide, clamp(thick / 0.5, 0.0, 1.0), 1.0 - occ / 8.0);
  textureStore(dst, g.xy, mix(o, vec4f(1.0, 1.0, 0.0, 1.0), edge));
}
`;

export function bakeHorizon(device, nearTex, near, sunDir) {
  const n = 2048;
  const tex = device.createTexture({
    size: [n, n],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    label: 'snowHorizon',
  });
  const pipe = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader(device, HORIZON, 'snowHorizon'), entryPoint: 'main' },
  });
  const ub = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(
    ub,
    0,
    new Float32Array([sunDir[0], sunDir[1], sunDir[2], near.size / n, near.size, 0, 0, 0]),
  );
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(pipe);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: nearTex.createView() },
        { binding: 1, resource: smp },
        { binding: 2, resource: tex.createView() },
        { binding: 3, resource: { buffer: ub } },
      ],
    }),
  );
  pass.dispatchWorkgroups(n / 8, n / 8);
  pass.end();
  device.queue.submit([enc.finish()]);
  return tex;
}

import { shelf } from '../../engine/compile.js';
