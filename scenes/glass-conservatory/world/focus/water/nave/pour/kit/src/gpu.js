export const f = (x) => {
  const s = (+x).toFixed(6);
  return s;
};
export const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
export const v2 = (a) => `vec2f(${a.map(f).join(', ')})`;

function shiftLod(code, shift) {
  const re = /textureSampleLevel\((noiseT|strT|nrmT|foamT), rep,/g;
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(code))) {
    const s = shift[m[1] === 'foamT' ? 1 : 0];
    if (!s) continue;
    let i = re.lastIndex,
      d = 0,
      c = i;
    for (; i < code.length; i++) {
      const ch = code[i];
      if (ch === '(') d++;
      else if (ch === ')') {
        if (!d) break;
        d--;
      } else if (ch === ',' && !d) c = i;
    }
    out += code.slice(at, c + 1) + ' (' + code.slice(c + 1, i).trim() + ') - ' + s.toFixed(1);
    at = i;
    re.lastIndex = i;
  }
  return out + code.slice(at);
}

export function makeGpu(dev) {
  const B = GPUBufferUsage,
    T = GPUTextureUsage;
  const kinds = {
    u: { buffer: {} },
    r: { buffer: { type: 'read-only-storage' } },
    w: { buffer: { type: 'storage' } },
    s: { sampler: {} },
    S: { sampler: { type: 'comparison' } },
    t: { texture: {} },
    a: { texture: { viewDimension: '2d-array' } },
    v: { texture: { viewDimension: '3d' } },
    c: { texture: { viewDimension: 'cube' } },
    d: { texture: { sampleType: 'depth' } },
    D: { texture: { sampleType: 'depth', multisampled: true } },
    f: { texture: { sampleType: 'unfilterable-float' } },
    W: { storageTexture: { format: 'rgba16float' } },
    A: { storageTexture: { format: 'rgba16float', viewDimension: '2d-array' } },
    V: { storageTexture: { format: 'rgba8unorm', viewDimension: '3d' } },
    H: { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
    E: { storageTexture: { format: 'rgba8unorm' } },
    G: { storageTexture: { format: 'r32float' } },
    F: { storageTexture: { format: 'r32float', viewDimension: '3d' } },
    g: { texture: { viewDimension: '3d', sampleType: 'unfilterable-float' } },
  };
  const g = {
    dev,
    buf(d, usage = B.STORAGE) {
      const size = typeof d === 'number' ? d : d.byteLength;
      const b = dev.createBuffer({
        size: Math.max(16, Math.ceil(size / 16) * 16),
        usage: usage | B.COPY_DST | B.COPY_SRC,
      });
      if (typeof d !== 'number' && size)
        dev.queue.writeBuffer(
          b,
          0,
          d.buffer || d,
          d.byteOffset || 0,
          Math.ceil(size / 4) * 4 > (d.buffer ? d.buffer.byteLength - d.byteOffset : size)
            ? Math.floor(size / 4) * 4
            : Math.ceil(size / 4) * 4,
        );
      return b;
    },
    uni: (d) => g.buf(d, B.UNIFORM),
    tex: (size, format = 'rgba16float', usage = T.RENDER_ATTACHMENT | T.TEXTURE_BINDING, x = {}) =>
      dev.createTexture({ size, format, usage, ...x }),
    stex: (size, format = 'rgba16float', x = {}) =>
      dev.createTexture({ size, format, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC | T.COPY_DST, ...x }),
    stex3: (size, format = 'rgba8unorm', x = {}) =>
      dev.createTexture({
        size,
        format,
        dimension: '3d',
        usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC | T.COPY_DST,
        ...x,
      }),
    layout(str, vis) {
      return dev.createBindGroupLayout({
        entries: [...str]
          .map((k, binding) => ({ binding, visibility: vis, ...kinds[k === 'd' ? g.depthKind : k] }))
          .filter((_, i) => str[i] !== '-'),
      });
    },
    layers(t) {
      const l = Array.from({ length: t.depthOrArrayLayers }, (_, i) =>
        t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
      );
      l.all = t.createView({ dimension: '2d-array' });
      l.tex = t;
      return l;
    },
    depthKind: 'd',
    free(list) {
      for (const r of list) if (r) r.destroy();
    },
    group: (layout, list) =>
      dev.createBindGroup({
        layout,
        entries: list
          .map((r, binding) => ({
            binding,
            resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
          }))
          .filter((e) => e.resource),
      }),
    mod(code, label) {
      if (g.depthKind === 'D')
        code = code.replace('var depthT: texture_depth_2d;', 'var depthT: texture_depth_multisampled_2d;');
      if (g.depthDecl)
        code = code
          .replace('var depthT: texture_depth_2d;', g.depthDecl)
          .replace(/hostZ\(textureLoad\(depthT, (.*?), 0\)\)/g, 'hostZ(textureLoad(depthT, $1, 0).x)');
      if (g.lodShift) code = shiftLod(code, g.lodShift);
      const m = dev.createShaderModule({ code, label });
      m.getCompilationInfo().then((i) => {
        for (const e of i.messages)
          if (e.type === 'error') {
            const s = `${label}:${e.lineNum} ${e.message}\n${code.split('\n')[e.lineNum - 1]}`;
            console.error(s);
          }
      });
      return m;
    },
    async compute(label, code, str, entry = 'main') {
      const L = g.layout(str, GPUShaderStage.COMPUTE);
      const p = await dev.createComputePipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [L] }),
        compute: { module: g.mod(code, label), entryPoint: entry },
      });
      return { p, L, bind: (l) => g.group(L, l) };
    },
    async render(label, code, str, targets, o = {}) {
      const L = g.layout(str, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT),
        m = o.module || g.mod(code, label);
      const p = await dev.createRenderPipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [L] }),
        vertex: { module: m, entryPoint: o.vs || 'vs', buffers: o.buffers || [] },
        fragment: {
          module: m,
          entryPoint: o.fs || 'fs',
          targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)),
        },
        primitive: { topology: o.topo || 'triangle-list', cullMode: o.cull || 'none' },
        depthStencil: o.depth,
        multisample: o.ms ? { count: o.ms } : undefined,
      });
      return { p, L, bind: (l) => g.group(L, l) };
    },
    label: 'misc',
    prof: null,
    cpass(e) {
      return e.beginComputePass(g.prof ? { timestampWrites: g.prof.mark(g.label) } : {});
    },
    dispatch(e, c, bg, x, y = 1, z = 1) {
      const own = typeof e.beginComputePass === 'function';
      const p = own ? g.cpass(e) : e;
      p.setPipeline(c.p);
      p.setBindGroup(0, bg);
      p.dispatchWorkgroups(Math.ceil(x), Math.ceil(y), Math.ceil(z));
      if (own) p.end();
    },
    pass(e, views, { clear = true, depth, dclear = true, color = [0, 0, 0, 0] } = {}) {
      return e.beginRenderPass({
        timestampWrites: g.prof ? g.prof.mark(g.label) : undefined,
        colorAttachments: views.map((v) => ({
          view: v instanceof GPUTexture ? v.createView() : v,
          loadOp: clear ? 'clear' : 'load',
          storeOp: 'store',
          clearValue: color,
        })),
        depthStencilAttachment: depth
          ? {
              view: depth instanceof GPUTexture ? depth.createView() : depth,
              depthLoadOp: dclear ? 'clear' : 'load',
              depthStoreOp: 'store',
              depthClearValue: 0,
            }
          : undefined,
      });
    },
    async read(src, size = src.size, offset = 0) {
      const b = dev.createBuffer({ size, usage: B.COPY_DST | B.MAP_READ });
      const e = dev.createCommandEncoder();
      e.copyBufferToBuffer(src, offset, b, 0, size);
      dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ);
      const o = b.getMappedRange().slice(0);
      b.destroy();
      return o;
    },
  };
  g.rep = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  g.rep3 = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  g.clp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  return g;
}
export const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
export const OVER = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
};
export const FULL = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }\n`;

export const HASH = /* wgsl */ `
fn pcg3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
fn hash3(v: vec3u) -> vec3f { return vec3f(pcg3(v) >> vec3u(8u)) / 16777216.0; }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
`;

export const MIP2 = (fmt) => /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<${fmt}, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let m = vec2i(textureDimensions(src)) - 1; let p = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, min(p, m), 0) + textureLoad(src, min(p + vec2i(1, 0), m), 0) + textureLoad(src, min(p + vec2i(0, 1), m), 0) + textureLoad(src, min(p + vec2i(1, 1), m), 0)));
}`;
export const MIP3 = (fmt) => /* wgsl */ `
@group(0) @binding(0) var src: texture_3d<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<${fmt}, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (any(g >= d)) { return; }
  var s = vec4f(0.0); let p = vec3i(g) * 2;
  for (var i = 0; i < 8; i++) { s += textureLoad(src, p + vec3i(i & 1, (i >> 1) & 1, i >> 2), 0); }
  textureStore(dst, g, s / 8.0);
}`;
export async function mipChain(g, tex, kind = '2d') {
  const key = kind + tex.format;
  g._mips = g._mips || {};
  const k =
    kind === '3d' ? 'v' + (tex.format === 'rgba8unorm' ? 'V' : 'H') : 't' + (tex.format === 'rgba8unorm' ? 'E' : 'W');
  const c =
    g._mips[key] || (g._mips[key] = await g.compute('mip', kind === '3d' ? MIP3(tex.format) : MIP2(tex.format), k));
  const v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
  const steps = [];
  for (let m = 1; m < tex.mipLevelCount; m++) {
    const w = Math.max(1, tex.width >> m),
      h = Math.max(1, tex.height >> m),
      d = Math.max(1, tex.depthOrArrayLayers >> m),
      s = kind === '3d' ? 4 : 8;
    steps.push([c.bind([v(m - 1), v(m)]), w / s, h / s, kind === '3d' ? d / s : 1]);
  }
  return (e) => {
    for (const [b, x, y, z] of steps) g.dispatch(e, c, b, x, y, z);
  };
}

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
export function half(v) {
  f32[0] = v;
  const x = u32[0];
  const s = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 112;
  const m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
export function toHalf(a) {
  const o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = half(a[i]);
  return o;
}

export function makeProfiler(dev) {
  if (!dev.features.has('timestamp-query')) return null;
  const N = 128,
    qs = dev.createQuerySet({ type: 'timestamp', count: N });
  const rb = dev.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const mb = dev.createBuffer({ size: N * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  let labels = [];
  return {
    mark(l) {
      if (labels.length * 2 >= N) return undefined;
      labels.push(l);
      return {
        querySet: qs,
        beginningOfPassWriteIndex: labels.length * 2 - 2,
        endOfPassWriteIndex: labels.length * 2 - 1,
      };
    },
    resolve(e) {
      e.resolveQuerySet(qs, 0, labels.length * 2, rb, 0);
      e.copyBufferToBuffer(rb, 0, mb, 0, labels.length * 16);
    },
    destroy() {
      qs.destroy();
      rb.destroy();
      mb.destroy();
    },
    async read() {
      await mb.mapAsync(GPUMapMode.READ);
      const a = new BigInt64Array(mb.getMappedRange().slice(0));
      mb.unmap();
      const out = {};
      let lo = a[0],
        hi = a[1];
      labels.forEach((l, i) => {
        const s = a[i * 2],
          t = a[i * 2 + 1];
        if (s < lo) lo = s;
        if (t > hi) hi = t;
        out[l] = (out[l] || 0) + Number(t - s) / 1e6;
      });
      out.span = Number(hi - lo) / 1e6;
      labels = [];
      return out;
    },
  };
}
