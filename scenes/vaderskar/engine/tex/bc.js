import BC7 from './bc7-wgsl.js';

export const BC_FORMAT = { bc1: 'bc1-rgba-unorm', bc4: 'bc4-r-unorm', bc5: 'bc5-rg-unorm', bc7: 'bc7-rgba-unorm' };
export const bcBytes = (k) => (k === 'bc1' || k === 'bc4' ? 8 : 16);
export const bcFormat = (k, srgb) => BC_FORMAT[k] + (srgb && (k === 'bc1' || k === 'bc7') ? '-srgb' : '');

const SMALL = /*wgsl*/ `
struct U {
  bw: u32, bh: u32, stride: u32, z0: u32, w: u32, h: u32, st: u32, flags: u32, step: u32, off: u32, bad: f32, skip: f32
};
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> u: U;
@group(0) @binding(3) var<storage, read_write> stat: array<atomic<u32>>;
var<private> P: array<vec4f, 16>;
var<private> ERR: f32;
var<private> MX: f32;
fn acc(i: u32, v: u32) { atomicAdd(&stat[i], v & 0xffffu); atomicAdd(&stat[i + 1u], v >> 16u); }

fn bc4(c: u32) -> vec2u {
  var lo = 255.0; var hi = 0.0;
  for (var i = 0u; i < 16u; i++) { lo = min(lo, P[i][c]); hi = max(hi, P[i][c]); }
  if (hi == lo) { return vec2u(u32(hi) | (u32(lo) << 8u), 0u); }
  for (var it = 0; it < 2; it++) {
    var aa = 0.0; var bb = 0.0; var ab = 0.0; var ax = 0.0; var bx = 0.0;
    let k = 7.0 / max(hi - lo, 1.0);
    for (var i = 0u; i < 16u; i++) {
      let t = clamp(round((P[i][c] - lo) * k), 0.0, 7.0) / 7.0; let s = 1.0 - t; aa += s * s; bb += t * t; ab += s * t;
      ax += s * P[i][c]; bx += t * P[i][c];
    }
    let det = aa * bb - ab * ab;
    if (det > 1e-3) {
      let l2 = clamp(round((bb * ax - ab * bx) / det), 0.0, 255.0);
      let h2 = clamp(round((aa * bx - ab * ax) / det), 0.0, 255.0);
      if (h2 > l2) { lo = l2; hi = h2; }
    }
  }
  var w0 = u32(hi) | (u32(lo) << 8u); var w1 = 0u;
  let k = 7.0 / (hi - lo);
  for (var i = 0u; i < 16u; i++) {
    let t = u32(clamp(round((hi - P[i][c]) * k), 0.0, 7.0));
    let e = abs(mix(hi, lo, f32(t) / 7.0) - P[i][c]); ERR += e * e; MX = max(MX, e);
    var idx = t + 1u; if (t == 0u) { idx = 0u; } if (t == 7u) { idx = 1u; }
    let at = 16u + 3u * i;
    if (at < 32u) { w0 |= idx << at; if (at > 29u) { w1 |= idx >> (32u - at); } } else { w1 |= idx << (at - 32u); }
  }
  return vec2u(w0, w1);
}
fn q565(c: vec3f) -> vec3f {
  return clamp(round(c * vec3f(31.0, 63.0, 31.0) / 255.0), vec3f(0.0), vec3f(31.0, 63.0, 31.0));
}
fn x565(q: vec3f) -> vec3f { let s = q * vec3f(8.0, 4.0, 8.0); return s + floor(s / vec3f(32.0, 64.0, 32.0)); }
fn p565(q: vec3f) -> u32 { return (u32(q.x) << 11u) | (u32(q.y) << 5u) | u32(q.z); }
fn bc1() -> vec2u {
  var mean = vec3f(); var lo = vec3f(255.0); var hi = vec3f();
  for (var i = 0u; i < 16u; i++) { let p = P[i].xyz; mean += p; lo = min(lo, p); hi = max(hi, p); }
  mean /= 16.0;
  var c0 = vec3f(); var c1 = vec3f(); var c2 = vec3f();
  for (var i = 0u; i < 16u; i++) { let d = P[i].xyz - mean; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; }
  var ax = hi - lo + 0.01;
  for (var k = 0; k < 4; k++) {
    ax = vec3f(dot(c0, ax), dot(c1, ax), dot(c2, ax)); let l = max(max(abs(ax.x), abs(ax.y)), abs(ax.z));
    if (l < 1e-6) { ax = vec3f(1.0); break; }
    ax /= l;
  }
  let l2 = max(dot(ax, ax), 1e-6); var t0 = 1e9; var t1 = -1e9;
  for (var i = 0u; i < 16u; i++) { let t = dot(P[i].xyz - mean, ax); t0 = min(t0, t); t1 = max(t1, t); }
  var a = clamp(mean + ax * (t1 / l2), vec3f(), vec3f(255.0));
  var b = clamp(mean + ax * (t0 / l2), vec3f(), vec3f(255.0));
  for (var it = 0; it < 2; it++) {
    let d = b - a; let dd = dot(d, d); if (dd < 1.0) { break; }
    var aa = 0.0; var bb = 0.0; var ab = 0.0; var av = vec3f(); var bv = vec3f();
    for (var i = 0u; i < 16u; i++) {
      let t = clamp(round(dot(P[i].xyz - a, d) / dd * 3.0), 0.0, 3.0) / 3.0; let s = 1.0 - t; aa += s * s; bb += t * t;
      ab += s * t; av += s * P[i].xyz; bv += t * P[i].xyz;
    }
    let det = aa * bb - ab * ab; if (det < 1e-3) { break; }
    a = clamp((bb * av - ab * bv) / det, vec3f(), vec3f(255.0));
    b = clamp((aa * bv - ab * av) / det, vec3f(), vec3f(255.0));
  }
  var qa = q565(a); var qb = q565(b);
  var pa = p565(qa); var pb = p565(qb);
  if (pa < pb) { let t = qa; qa = qb; qb = t; let s = pa; pa = pb; pb = s; }
  let A = x565(qa); let B = x565(qb);
  var bits = 0u;
  if (pa != pb) {
    let d = B - A; let k = 3.0 / max(dot(d, d), 1e-3);
    for (var i = 0u; i < 16u; i++) {
      let t = u32(clamp(round(dot(P[i].xyz - A, d) * k), 0.0, 3.0));
      let e = abs(mix(A, B, f32(t) / 3.0) - P[i].xyz); ERR += dot(e, e); MX = max(MX, max(max(e.x, e.y), e.z));
      var idx = t + 1u; if (t == 0u) { idx = 0u; } if (t == 3u) { idx = 1u; }
      bits |= idx << (2u * i);
    }
  } else {
  for (var i = 0u; i < 16u; i++) {
    let e = abs(A - P[i].xyz); ERR += dot(e, e); MX = max(MX, max(max(e.x, e.y), e.z));
  }
  }
  return vec2u(pa | (pb << 16u), bits);
}
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.bw || g.y >= u.bh) { return; }
  for (var i = 0u; i < 16u; i++) {
    let c = min(vec2u(g.x * 4u + (i & 3u), g.y * 4u + (i >> 2u)), vec2u(u.w - 1u, u.h - 1u));
    P[i] = round(textureLoad(src, c, g.z, 0) * 255.0);
  }
  ERR = 0.0; MX = 0.0;
  let o = (g.z * u.bh + g.y) * u.stride + g.x;
  if (u.flags == 4u) { let r = bc4(0u); dst[o * 2u] = r.x; dst[o * 2u + 1u] = r.y; }
  else if (u.flags == 5u) {
    let r = bc4(0u); let s = bc4(1u); dst[o * 4u] = r.x; dst[o * 4u + 1u] = r.y; dst[o * 4u + 2u] = s.x;
    dst[o * 4u + 3u] = s.y;
  }
  else { let r = bc1(); dst[o * 2u] = r.x; dst[o * 2u + 1u] = r.y; }
  if (u.step > 1u && (g.x + g.y) % 4u == 0u) {
    acc(0u, u32(ERR)); atomicMax(&stat[12], u32(MX)); atomicAdd(&stat[13], 1u);
  }
}`;

export async function createBC(dev) {
  if (!dev.features.has('texture-compression-bc')) return null;
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 4, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: 4, buffer: { type: 'storage' } },
      { binding: 2, visibility: 4, buffer: { type: 'uniform', hasDynamicOffset: true } },
      { binding: 3, visibility: 4, buffer: { type: 'storage' } },
    ],
  });
  const layout = dev.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const mk = (code, label) =>
    dev.createComputePipelineAsync({
      label,
      layout,
      compute: { module: dev.createShaderModule({ label, code }), entryPoint: 'main' },
    });
  const [p7, ps] = await Promise.all([mk(BC7, 'tex.bc7'), mk(SMALL, 'tex.bc')]);
  const MAXJ = 256,
    RING = 4096,
    CAP = 24 << 20;
  let buf = null,
    cap = 0,
    ring = 0;
  const old = [];
  const ub = dev.createBuffer({ size: RING * 256, usage: 64 | 8 });
  const STN = 8,
    st = dev.createBuffer({ size: 256 * STN, usage: 128 | 4 | 8 });
  const scratch = new ArrayBuffer(MAXJ * 256),
    U32 = new Uint32Array(scratch),
    F32 = new Float32Array(scratch);
  const need = (n) => {
    if (n > cap) {
      if (buf) old.push(buf);
      cap = Math.max(n, 4 << 20);
      buf = dev.createBuffer({ size: cap, usage: 128 | 4, label: 'tex.bc' });
    }
    return buf;
  };
  function encode(
    enc,
    src,
    dst,
    kind,
    {
      srcLayer = 0,
      dstLayer = 0,
      layers = 1,
      srcMip0 = 0,
      mips = dst.mipLevelCount,
      quality = 1,
      measure = false,
      slot = 0,
    } = {},
  ) {
    const bb = bcBytes(kind),
      per256 = 256 / bb,
      jobs = [];
    const flags =
      kind === 'bc7' ? (quality <= 0 ? 0 : quality === 1 ? 1 : 3) : kind === 'bc4' ? 4 : kind === 'bc5' ? 5 : 1;
    for (let m = 0; m < mips; m++) {
      const sm = m + srcMip0,
        w = Math.max(1, src.width >> sm),
        h = Math.max(1, src.height >> sm),
        bw = Math.ceil(w / 4),
        bh = Math.ceil(h / 4);
      const stride = Math.ceil(bw / per256) * per256,
        per = stride * bh * bb,
        n = Math.max(1, Math.min(layers, Math.floor(CAP / per)));
      for (let z = 0; z < layers; z += n)
        jobs.push({ m, sm, w, h, bw, bh, stride, z, n: Math.min(n, layers - z), per });
    }
    let total = 0;
    for (const j of jobs) total += j.per * j.n;
    const b = need(Math.min(Math.max(CAP, ...jobs.map((j) => j.per * j.n)), Math.max(total, 256)));
    const pipe = kind === 'bc7' ? p7 : ps;
    let base = 0;
    while (base < jobs.length) {
      const batch = jobs.slice(base, base + MAXJ);
      base += MAXJ;
      batch.forEach((j, i) => {
        U32.set(
          [
            j.bw,
            j.bh,
            j.stride,
            0,
            j.w,
            j.h,
            kind === 'bc7' ? slot * 64 : 0,
            flags,
            kind === 'bc7' ? 1 : measure ? 2 : 1,
            0,
          ],
          i * 64,
        );
        F32.set([6400, quality >= 2 ? 200 : 600], i * 64 + 10);
      });
      if (ring + batch.length > RING) ring = 0;
      const r0 = ring;
      ring += batch.length;
      dev.queue.writeBuffer(ub, r0 * 256, scratch, 0, batch.length * 256);
      let i = 0;
      while (i < batch.length) {
        let off = 0;
        const grp = [];
        while (i < batch.length) {
          const j = batch[i],
            sz = Math.ceil((j.per * j.n) / 256) * 256;
          if (grp.length && off + sz > cap) break;
          grp.push([j, i, off, sz]);
          off += sz;
          i++;
        }
        const p = enc.beginComputePass();
        p.setPipeline(pipe);
        for (const [j, k, o, sz] of grp) {
          const v = src.createView({
            format: src.format.replace('-srgb', ''),
            dimension: '2d-array',
            baseMipLevel: j.sm,
            mipLevelCount: 1,
            baseArrayLayer: srcLayer + j.z,
            arrayLayerCount: j.n,
          });
          const g = dev.createBindGroup({
            layout: bgl,
            entries: [
              v,
              { buffer: b, offset: o, size: sz },
              { buffer: ub, size: 48 },
              kind === 'bc7' ? { buffer: st } : { buffer: st, offset: slot * 256, size: 64 },
            ].map((resource, binding) => ({ binding, resource })),
          });
          p.setBindGroup(0, g, [(r0 + k) * 256]);
          p.dispatchWorkgroups(Math.ceil(j.bw / 8), Math.ceil(j.bh / 8), j.n);
        }
        p.end();
        for (const [j, , o] of grp)
          enc.copyBufferToTexture(
            { buffer: b, offset: o, bytesPerRow: j.stride * bb, rowsPerImage: j.bh },
            { texture: dst, mipLevel: j.m, origin: [0, 0, dstLayer + j.z] },
            [j.bw * 4, j.bh * 4, j.n],
          );
      }
    }
  }
  const copyP = {};
  const copier = (unf) =>
    (copyP[unf] ||= (() => {
      const layout = dev.createBindGroupLayout({
        entries: [
          {
            binding: 0,
            visibility: 4,
            texture: { viewDimension: '2d-array', sampleType: unf ? 'unfilterable-float' : 'float' },
          },
          { binding: 1, visibility: 4, storageTexture: { format: 'rgba8unorm', viewDimension: '2d-array' } },
          { binding: 2, visibility: 4, buffer: { type: 'uniform' } },
        ],
      });
      return dev.createComputePipelineAsync({
        label: 'tex.copy',
        layout: dev.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: {
          entryPoint: 'main',
          module: dev.createShaderModule({
            code: `
@group(0) @binding(0) var t: texture_2d_array<f32>;
@group(0) @binding(1) var o: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> k: vec4u;
fn enc(c: vec3f) -> vec3f {
  let x = saturate(c); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(o); if (g.x >= n.x || g.y >= n.y) { return; }
  var c = textureLoad(t, g.xy, g.z, 0); if (k.x == 1u) { c = vec4f(enc(c.rgb), c.a); } textureStore(o, g.xy, g.z, c); }`,
          }),
        },
      });
    })());
  async function compress(
    tex,
    { format, measure = false, quality = 2, usage = 0, label, into, layer = 0, srgb: asSrgb } = {},
  ) {
    const kind = into
      ? into.format.slice(0, 3)
      : format
        ? BC_FORMAT[format]
          ? format
          : /^bc[1457]/.exec(format)?.[0] || 'bc7'
        : /^r(8|16|32)/.test(tex.format)
          ? 'bc4'
          : /^rg(8|16|32)/.test(tex.format)
            ? 'bc5'
            : 'bc7';
    const srcSrgb = /srgb/.test(tex.format),
      srgb = asSrgb ?? (srcSrgb || /srgb/.test(format || ''));
    if (/int|depth|stencil/.test(tex.format) || tex.width & 3 || tex.height & 3 || tex.dimension !== '2d')
      throw new Error(
        `compress: cannot compress ${tex.format} ${tex.width}x${tex.height} (needs a 2D colour texture with sides that are multiples of 4)`,
      );
    const out =
      into ||
      dev.createTexture({
        label: label || `${kind} ${tex.label}`,
        size: [tex.width, tex.height, tex.depthOrArrayLayers],
        mipLevelCount: tex.mipLevelCount,
        format: bcFormat(kind, srgb),
        usage: 7 | usage,
      });
    if (measure) dev.queue.writeBuffer(st, 0, new Uint32Array(16));
    const direct = /^(rgba|bgra)8unorm$/.test(tex.format),
      mips = Math.min(tex.mipLevelCount, out.mipLevelCount);
    const per = Math.max(
      1,
      Math.min(
        Math.floor(200 / mips),
        direct ? 1e9 : Math.max(1, Math.floor((64 << 20) / (tex.width * tex.height * 4))),
      ),
    );
    let tmp = null,
      pipe = null,
      kb = null;
    if (!direct) {
      pipe = await copier(/32float/.test(tex.format) ? 1 : 0);
      tmp = dev.createTexture({
        size: [tex.width, tex.height, Math.min(per, tex.depthOrArrayLayers)],
        mipLevelCount: mips,
        format: 'rgba8unorm',
        usage: 4 | 8,
      });
      kb = dev.createBuffer({ size: 16, usage: 64 | 8 });
      dev.queue.writeBuffer(kb, 0, new Uint32Array([srgb ? 1 : 0, 0, 0, 0]));
    }
    for (let z = 0; z < tex.depthOrArrayLayers; z += per) {
      const e = dev.createCommandEncoder(),
        n = Math.min(per, tex.depthOrArrayLayers - z);
      if (tmp) {
        const p = e.beginComputePass();
        p.setPipeline(pipe);
        for (let m = 0; m < mips; m++) {
          const v = (t, l) =>
            t.createView({
              dimension: '2d-array',
              baseMipLevel: m,
              mipLevelCount: 1,
              baseArrayLayer: l,
              arrayLayerCount: n,
            });
          p.setBindGroup(
            0,
            dev.createBindGroup({
              layout: pipe.getBindGroupLayout(0),
              entries: [v(tex, z), v(tmp, 0), { buffer: kb }].map((resource, binding) => ({ binding, resource })),
            }),
          );
          p.dispatchWorkgroups(
            Math.ceil(Math.max(1, tex.width >> m) / 8),
            Math.ceil(Math.max(1, tex.height >> m) / 8),
            n,
          );
        }
        p.end();
      }
      encode(e, tmp || tex, out, kind, {
        srcLayer: tmp ? 0 : z,
        dstLayer: layer + z,
        layers: n,
        mips,
        quality,
        measure,
      });
      dev.queue.submit([e.finish()]);
    }
    tmp?.destroy();
    kb?.destroy();
    if (!measure) return { texture: out };
    return { texture: out, ...(await readStats(kind)) };
  }
  async function readStats(kind, slot = 0) {
    const rb = dev.createBuffer({ size: 64, usage: 9 }),
      e = dev.createCommandEncoder();
    e.copyBufferToBuffer(st, slot * 256, rb, 0, 64);
    dev.queue.submit([e.finish()]);
    await rb.mapAsync(1);
    const a = new Uint32Array(rb.getMappedRange().slice(0));
    rb.destroy();
    const ch = kind === 'bc7' ? 4 : kind === 'bc1' ? 3 : kind === 'bc5' ? 2 : 1;
    const se = [0, 2, 4, 6].reduce((s, i) => s + a[i] + a[i + 1] * 65536, 0),
      mse = se / Math.max(1, a[13] * 16 * ch);
    return { psnr: mse ? +(10 * Math.log10(65025 / mse)).toFixed(2) : 99, maxError: a[12] };
  }
  return {
    encode,
    compress,
    readStats,
    resetStats: () => dev.queue.writeBuffer(st, 0, new Uint32Array(64 * STN)),
    release() {
      buf?.destroy();
      buf = null;
      cap = 0;
      old.splice(0).forEach((b) => b.destroy());
    },
    dispose() {
      buf?.destroy();
      old.splice(0).forEach((b) => b.destroy());
      ub.destroy();
      st.destroy();
    },
  };
}
