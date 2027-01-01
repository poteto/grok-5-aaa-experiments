import { FULLSCREEN } from './util.js';
import { toHalf } from './half.js';

const BPP = {
  r8unorm: 1,
  rg8unorm: 2,
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
  bgra8unorm: 4,
  r16float: 2,
  rg16float: 4,
  rgba16float: 8,
  r32float: 4,
  rg32float: 8,
  rgba32float: 16,
  r32uint: 4,
  rg32uint: 8,
  rgba32uint: 16,
  r8uint: 1,
  rgba8uint: 4,
  r16uint: 2,
  rgb10a2unorm: 4,
  rg11b10ufloat: 4,
};

export function blockInfo(format) {
  let m = /^bc(\d)/.exec(format);
  if (m) return { bw: 4, bh: 4, bytes: m[1] === '1' || m[1] === '4' ? 8 : 16 };
  if ((m = /^astc-(\d+)x(\d+)/.exec(format))) return { bw: +m[1], bh: +m[2], bytes: 16 };
  if (/^(etc2|eac)/.test(format))
    return { bw: 4, bh: 4, bytes: /^(etc2-rgb8|etc2-rgb8a1|eac-r11)/.test(format) ? 8 : 16 };
  return null;
}
const ALIAS = {
  bc1: 'bc1-rgba-unorm',
  'bc1-srgb': 'bc1-rgba-unorm-srgb',
  bc3: 'bc3-rgba-unorm',
  'bc3-srgb': 'bc3-rgba-unorm-srgb',
  bc4: 'bc4-r-unorm',
  bc5: 'bc5-rg-unorm',
  bc6h: 'bc6h-rgb-ufloat',
  bc7: 'bc7-rgba-unorm',
  'bc7-srgb': 'bc7-rgba-unorm-srgb',
};

export async function createHelpers(E) {
  const { device, g } = E;
  const mipPipes = new Map();
  const MIP =
    FULLSCREEN +
    `@group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var sm: sampler;
  @fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { let sz = max(vec2f(textureDimensions(src)) / 2.0, vec2f(1.0)); return textureSampleLevel(src, sm, fc.xy / floor(sz), 0.0); }`;
  const mipMod = device.createShaderModule({ code: MIP });
  const mipPipe = (format) => {
    let p = mipPipes.get(format);
    if (!p) {
      p = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: mipMod },
        fragment: { module: mipMod, targets: [{ format }] },
      });
      mipPipes.set(format, p);
    }
    return p;
  };
  const mipCache = new WeakMap();
  function genMips(tex, enc) {
    if (tex.mipLevelCount < 2 || blockInfo(tex.format)) return;
    const p = mipPipe(tex.format);
    let steps = mipCache.get(tex);
    if (!steps) {
      steps = [];
      for (let l = 0; l < tex.depthOrArrayLayers; l++)
        for (let m = 1; m < tex.mipLevelCount; m++) {
          const v = (k) =>
            tex.createView({
              dimension: '2d',
              baseMipLevel: k,
              mipLevelCount: 1,
              baseArrayLayer: l,
              arrayLayerCount: 1,
            });
          steps.push([
            v(m),
            device.createBindGroup({
              layout: p.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: v(m - 1) },
                { binding: 1, resource: g.lin },
              ],
            }),
          ]);
        }
      mipCache.set(tex, steps);
    }
    const e = enc || device.createCommandEncoder();
    for (const [view, bg] of steps) {
      const rp = e.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
      rp.setPipeline(p);
      rp.setBindGroup(0, bg);
      rp.draw(3);
      rp.end();
    }
    if (!enc) device.queue.submit([e.finish()]);
  }
  const cm = await g.compute(
    'mips16',
    `@in tex src; @in smp sLin; @out tex dst: rgba16float;
  @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; } textureStore(dst, id.xy, textureSampleLevel(src, sLin, (vec2f(id.xy) + 0.5) / vec2f(sz), 0.0)); }`,
  );
  const cmCache = new WeakMap();
  function genMipsFast(t, enc) {
    let st = cmCache.get(t);
    if (!st) {
      st = [];
      for (let m = 1; m < t.mips; m++)
        st.push([cm.bind({ src: t.mip(m - 1), dst: t.mip(m) }), Math.max(1, t.w >> m), Math.max(1, t.h >> m)]);
      cmCache.set(t, st);
    }
    const cp = enc.beginComputePass();
    for (const [b, w, h] of st) g.disp(cp, cm, b, w, h);
    cp.end();
  }
  const N = 512,
    noise = g.tex(N, N, 'rgba8unorm', { mips: 10, render: 1 });
  const gen = await g.compute(
    'noise',
    `@out tex o: rgba8unorm;
  @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
    let uv = (vec2f(id.xy) + 0.5) / ${N}.0;
    let a = sat(fbmT(uv * 8.0, 8, 5) * 1.6 + 0.5); let b = sat(fbmT(uv * 16.0 + 3.0, 16, 4) * 1.6 + 0.5);
    let c = sat(1.0 - worley(uv * 16.0, 16).x); let d = vnoise(uv * 128.0, 128) * 0.6 + h21(vec2i(id.xy)) * 0.4;
    textureStore(o, id.xy, vec4f(a, b, c, d)); }`,
  );
  if (device.vkLater)
    device.vkLater(gen.pipe, () => {
      g.dispatch(gen, { o: noise }, N / 8, N / 8);
      genMips(noise.t);
    });
  else {
    g.dispatch(gen, { o: noise }, N / 8, N / 8);
    genMips(noise.t);
  }
  const USAGE = {
    vertex: GPUBufferUsage.VERTEX,
    index: GPUBufferUsage.INDEX,
    uniform: GPUBufferUsage.UNIFORM,
    storage: GPUBufferUsage.STORAGE,
    indirect: GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE,
  };
  function buffer(data, usage = 'storage', label) {
    const u =
      typeof usage === 'number'
        ? usage
        : String(usage)
            .split(/[|, ]+/)
            .reduce((a, k) => a | (USAGE[k] || 0), 0);
    if (Array.isArray(data)) data = new Float32Array(data);
    const size = typeof data === 'number' ? data : data.byteLength;
    const b = device.createBuffer({
      label,
      size: Math.max(16, Math.ceil(size / 16) * 16),
      usage: u | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    if (typeof data !== 'number' && size) {
      if (size % 4) {
        const c = new Uint8Array(Math.ceil(size / 4) * 4);
        c.set(new Uint8Array(data.buffer || data, data.byteOffset || 0, size));
        device.queue.writeBuffer(b, 0, c);
      } else device.queue.writeBuffer(b, 0, data.buffer || data, data.byteOffset || 0, size);
    }
    return b;
  }
  const full = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
  function compressed(o, format, B) {
    const w = o.width,
      h = o.height || w,
      layers = o.layers || 1;
    const feat = format.startsWith('bc')
      ? 'texture-compression-bc'
      : format.startsWith('astc')
        ? 'texture-compression-astc'
        : 'texture-compression-etc2';
    if (!device.features.has(feat)) throw new Error(`texture: ${format} needs ${feat}, which this device lacks`);
    const size = (m) => {
      const bw = Math.ceil(Math.max(1, w >> m) / B.bw),
        bh = Math.ceil(Math.max(1, h >> m) / B.bh);
      return { bw, bh, n: bw * bh * B.bytes * layers };
    };
    let data = o.data,
      mips = o.mips === true ? full(w, h) : o.mips || (Array.isArray(data) ? data.length : 1);
    let levels = !data ? [] : Array.isArray(data) ? data : [data];
    if (data && !Array.isArray(data) && mips > 1) {
      const u8 = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
      levels = [];
      let off = 0;
      for (let m = 0; m < mips && off + size(m).n <= u8.length; m++) {
        levels.push(u8.subarray(off, off + size(m).n));
        off += size(m).n;
      }
    }
    const t = device.createTexture({
      label: o.label,
      size: [w, h, layers],
      mipLevelCount: mips,
      format,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | (o.usage || 0),
      ...(o.viewFormats && { viewFormats: o.viewFormats }),
    });
    levels.slice(0, mips).forEach((d, m) => {
      const z = size(m);
      device.queue.writeTexture({ texture: t, mipLevel: m }, d, { bytesPerRow: z.bw * B.bytes, rowsPerImage: z.bh }, [
        z.bw * B.bw,
        z.bh * B.bh,
        layers,
      ]);
    });
    return t;
  }
  function texture(o) {
    const format = ALIAS[o.format] || o.format || 'rgba8unorm',
      w = o.width,
      h = o.height || w,
      layers = o.layers || 1,
      is3 = !!o.depth;
    const B = blockInfo(format);
    if (B) return compressed(o, format, B);
    const renderable = (!is3 && !/32/.test(format)) || (/32float/.test(format) && !is3);
    const mips = o.mips === true ? full(w, h) : o.mips || 1;
    let usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
    if (renderable && (mips > 1 || o.render)) usage |= GPUTextureUsage.RENDER_ATTACHMENT;
    if (o.storage) usage |= GPUTextureUsage.STORAGE_BINDING;
    const t = device.createTexture({
      label: o.label,
      size: [w, h, o.depth || layers],
      mipLevelCount: mips,
      format,
      usage: usage | (o.usage || 0),
      dimension: is3 ? '3d' : '2d',
      ...(o.viewFormats && { viewFormats: o.viewFormats }),
    });
    let data = o.data;
    if (data) {
      if (/16float/.test(format) && data instanceof Float32Array) data = Uint16Array.from(data, toHalf);
      const levels = Array.isArray(data) ? data : [data];
      levels.forEach((d, m) => {
        const mw = Math.max(1, w >> m),
          mh = Math.max(1, h >> m);
        device.queue.writeTexture(
          { texture: t, mipLevel: m },
          d,
          { bytesPerRow: mw * (BPP[format] || 4), rowsPerImage: mh },
          [mw, mh, is3 ? Math.max(1, o.depth >> m) : layers],
        );
      });
      if (levels.length === 1 && mips > 1 && renderable) genMips(t);
    }
    return t;
  }
  function textureFromImage(img, o = {}) {
    const format = o.srgb === false ? 'rgba8unorm' : 'rgba8unorm-srgb',
      mips = o.mips === false ? 1 : full(img.width, img.height);
    const t = device.createTexture({
      size: [img.width, img.height],
      format,
      mipLevelCount: mips,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture({ source: img }, { texture: t }, [img.width, img.height]);
    genMips(t);
    return t;
  }
  function bindGroup(entries, o = {}) {
    const vis = o.visibility ?? GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const L = [],
      G = [];
    entries.forEach((e, binding) => {
      let l = { binding, visibility: vis },
        r;
      if (e instanceof GPUBuffer) {
        const uni = e.usage & GPUBufferUsage.UNIFORM && !(e.usage & GPUBufferUsage.STORAGE);
        l.buffer = { type: uni ? 'uniform' : 'read-only-storage' };
        r = { buffer: e };
      } else if (e instanceof GPUTexture) {
        l.texture = {
          viewDimension: e.dimension === '3d' ? '3d' : e.depthOrArrayLayers > 1 ? '2d-array' : '2d',
          sampleType: e.format.startsWith('depth') ? 'depth' : /uint/.test(e.format) ? 'uint' : 'float',
        };
        r = e.createView();
      } else if (e instanceof GPUTextureView) {
        l.texture = {};
        r = e;
      } else if (e instanceof GPUSampler) {
        l.sampler = {};
        r = e;
      } else if (
        e.view instanceof GPUTextureView &&
        e.texture instanceof GPUTexture &&
        e.dim &&
        e.compressed !== undefined
      ) {
        l.texture = { viewDimension: e.dim, sampleType: 'float' };
        r = e.view;
      } else if (e.uniform) {
        l.buffer = { type: 'uniform' };
        r = { buffer: e.uniform };
      } else if (e.storage || e.rw || e.buffer) {
        l.buffer = { type: e.rw ? 'storage' : e.type || 'read-only-storage' };
        if (e.rw && vis !== GPUShaderStage.COMPUTE) l.visibility = GPUShaderStage.FRAGMENT;
        r = { buffer: e.storage || e.rw || e.buffer, offset: e.offset || 0, ...(e.size && { size: e.size }) };
      } else if (e.storageTexture) {
        const t = e.storageTexture;
        l.storageTexture = {
          access: e.access || 'write-only',
          format: e.format || t.format,
          viewDimension: e.dim || '2d',
        };
        if (vis !== GPUShaderStage.COMPUTE) l.visibility = GPUShaderStage.FRAGMENT;
        r = e.view || t.createView();
      } else if (e.texture) {
        let t = e.texture;
        if (t.compressed !== undefined && t.texture instanceof GPUTexture) {
          l.texture = { viewDimension: e.dim || t.dim, sampleType: e.sampleType || 'float' };
          r = e.view || (e.dim && e.dim !== t.dim ? t.texture.createView({ dimension: e.dim }) : t.view);
        } else {
          l.texture = { viewDimension: e.dim || '2d', sampleType: e.sampleType || 'float' };
          r = e.view || (t.createView ? t.createView() : t);
        }
      } else if (e.sampler) {
        l.sampler = { type: e.type || 'filtering' };
        r = e.sampler;
      } else throw new Error('bindGroup: unsupported entry ' + binding);
      L.push(l);
      G.push({ binding, resource: r });
    });
    const layout = o.layout || device.createBindGroupLayout({ entries: L });
    return { layout, group: device.createBindGroup({ layout, entries: G }) };
  }
  const submit = (fn) => {
    const e = device.createCommandEncoder();
    fn(e);
    device.queue.submit([e.finish()]);
  };
  return {
    noise,
    genMips,
    genMipsFast,
    textureFromImage,
    api: {
      buffer,
      texture,
      genMips,
      bindGroup,
      submit,
      toHalf,
      samplers: { linear: g.lin, repeat: g.rep, aniso: g.aniso },
    },
  };
}
