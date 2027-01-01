import { COMMON_WGSL } from '../shaders/common.js';
import { shader, tex, FULLSCREEN_VS } from '../gpu.js';

export const HDR = 'rgba16float';
export const OVER = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
};

export function pass(r, name, spec, code, o = {}) {
  const d = r.device,
    g = o.frame === false ? 0 : 1;
  const V = GPUShaderStage.FRAGMENT | (o.vs ? GPUShaderStage.VERTEX : 0);
  const entries = [],
    decl = [];
  spec.forEach((s, i) => {
    const [k, n, ty] = s.split(':');
    const at = `@group(${g}) @binding(${i}) `;
    const e = { binding: i, visibility: V };
    if (k === 'u') {
      e.buffer = {};
      decl.push(`${at}var<uniform> ${n}: ${ty};`);
    } else if (k === 's') {
      e.buffer = { type: 'read-only-storage' };
      decl.push(`${at}var<storage, read> ${n}: ${ty};`);
    } else if (k === 'd') {
      e.texture = { sampleType: 'depth' };
      decl.push(`${at}var ${n}: texture_depth_2d;`);
    } else if (k === 'm') {
      e.sampler = {};
      decl.push(`${at}var ${n}: sampler;`);
    } else if (k === 'f') {
      e.texture = { sampleType: 'unfilterable-float', viewDimension: ty || '2d' };
      decl.push(
        `${at}var ${n}: ${ty === '2d-array' ? 'texture_2d_array' : ty === 'cube' ? 'texture_cube' : 'texture_2d'}<f32>;`,
      );
    } else {
      const dim = { t: '2d', c: 'cube', a: '2d-array', 3: '3d' }[k],
        tn = { t: '2d', c: 'cube', a: '2d_array', 3: '3d' }[k];
      e.texture = { viewDimension: dim };
      decl.push(`${at}var ${n}: texture_${tn}<f32>;`);
    }
    entries.push(e);
  });
  const bl = d.createBindGroupLayout({ entries });
  const layout = d.createPipelineLayout({ bindGroupLayouts: g ? [r.frameLayout, bl] : [bl] });
  const m = shader(
    d,
    'diagnostic(off, derivative_uniformity);\n' +
      (g ? COMMON_WGSL : '') +
      (o.head || '') +
      decl.join('\n') +
      '\n' +
      FULLSCREEN_VS +
      '\n' +
      code,
    name,
  );
  const P = { bl, g, pipe: null, cache: new Map(), r };
  P.ready = d
    .createRenderPipelineAsync({
      label: name,
      layout,
      vertex: { module: m, entryPoint: o.vs || 'vsFull', buffers: o.buffers || [] },
      fragment: {
        module: m,
        entryPoint: o.fs || 'fs',
        targets: [].concat(o.fmt || HDR).map((format) => ({ format, blend: o.blend })),
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      ...(o.depth ? { depthStencil: o.depth } : {}),
    })
    .then(
      (p) => {
        P.pipe = p;
      },
      (e) => {
        console.error('error ' + name + ': ' + e.message);
      },
    );
  r.post.ready = Promise.all([r.post.ready, P.ready]);
  P.bind = (res) =>
    d.createBindGroup({ layout: bl, entries: res.map((x, binding) => ({ binding, resource: wrap(x) })) });
  P.run = (enc, res, target, load, scissor) => {
    if (!P.pipe) return;
    const bg = res instanceof GPUBindGroup ? res : P.memo(res);
    const p = enc.beginRenderPass({
      colorAttachments: []
        .concat(target)
        .map((t) => ({ view: wrap(t), loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
    });
    p.setPipeline(P.pipe);
    if (g) p.setBindGroup(0, r.frameBG);
    p.setBindGroup(g, bg);
    if (scissor) p.setScissorRect(...scissor);
    p.draw(3);
    p.end();
  };
  const ids = new Map();
  P.memo = (res) => {
    const key = res
      .map((x) => {
        if (!ids.has(x)) ids.set(x, ids.size);
        return ids.get(x);
      })
      .join();
    let b = P.cache.get(key);
    if (!b) P.cache.set(key, (b = P.bind(res)));
    return b;
  };
  return P;
}
export const wrap = (x) =>
  x instanceof GPUBuffer ? { buffer: x } : x instanceof GPUTexture ? (x.v ||= x.createView()) : x;
export const ubuf = (d, bytes) =>
  d.createBuffer({ size: Math.ceil(bytes / 16) * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
export const target = (d, w, h, f = HDR, o = {}) => {
  const t = tex(d, w, h, f, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | (o.usage || 0), o);
  t.v = t.createView();
  return t;
};
