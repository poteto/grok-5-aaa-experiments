import { shader } from '../../engine/gpu.js';

export const SHADOW_CACHE = { step: 64, zStep: 192 };

export function snapCascades(cas, size, o = SHADOW_CACHE) {
  const h = size / 2;
  cas.mats.forEach((m, i) => {
    const q = Float32Array.from(m),
      g = o.step / h,
      gz = (o.zStep * cas.texels[i]) / cas.depths[i];
    q[12] = Math.round(q[12] / g) * g;
    q[13] = Math.round(q[13] / g) * g;
    q[14] = Math.floor(q[14] / gz) * gz;
    cas.mats[i] = q;
  });
  return cas;
}

const ids = new WeakMap();
let nid = 0;
const idOf = (o) => {
  if (!o || typeof o !== 'object') return String(o);
  let i = ids.get(o);
  if (!i) ids.set(o, (i = ++nid));
  return i;
};

function sourceKey([list, ...rest]) {
  if (!list) return '-' + rest.map(idOf).join();
  let h1 = 2166136261,
    h2 = 0,
    n = 0;
  for (const d of list.draws) {
    n = Math.max(n, d.s0 + d.n);
    h1 = Math.imul(h1 ^ (d.f0 * 7 + d.i0 + d.nf * 3 + d.ni + d.n), 16777619);
  }
  const u = new Uint32Array(list.data.buffer, 0, n * 16);
  for (let i = 0; i < u.length; i++) {
    h1 = Math.imul(h1 ^ u[i], 16777619);
    h2 = (h2 + Math.imul(u[i] ^ i, 0x9e3779b1)) | 0;
  }
  return [n, h1, h2, ...rest.map(idOf)].join();
}

export function create(ctx) {
  const r = ctx.renderer,
    o = ctx.options.shadowCache ?? SHADOW_CACHE;
  if (!o) return null;
  const opt = o === true ? SHADOW_CACHE : { ...SHADOW_CACHE, ...o };
  const casters = r.modules.filter((m) => m.drawShadow && m.shadowSource);
  if (!casters.length) return null;
  if (casters.some((m) => m.staticShadow)) {
    const k = { name: 'shadowKeep', order: -3000, drawShadow: () => {}, shadowSource: () => [null] };
    r.addModule(k);
    casters.unshift(k);
  }
  const dev = r.device,
    n = r.cascades?.mats.length || r.shadowLayerViews.length,
    S = r.shadowSize;
  const base = r.computeCascades.bind(r);
  r.computeCascades = (cam, aspect) => snapCascades(base(cam, aspect), S, opt);
  const mod = shader(
    dev,
    /* wgsl */ `
@group(0) @binding(0) var kept: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(kept, vec2i(p.xy), 0); }`,
    'shadowKeep',
  );
  const lay = dev.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } }],
  });
  const pipe = dev.createRenderPipeline({
    label: 'shadowKeep',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: [] },
    depthStencil: { format: r.shadowTex.format, depthWriteEnabled: true, depthCompare: 'greater' },
  });
  const L = [...Array(n)].map(() => {
    const tex = dev.createTexture({
      size: [S, S],
      format: r.shadowTex.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      label: 'shadowKept',
    });
    const view = tex.createView();
    return { tex, view, bg: dev.createBindGroup({ layout: lay, entries: [{ binding: 0, resource: view }] }), key: '' };
  });
  const stats = { refreshed: 0, reused: 0 };
  const draws = casters.map((m) => m.drawShadow);
  casters.forEach((m, i) => {
    m.drawShadow = i
      ? () => {}
      : (p, c) => {
          p.setPipeline(pipe);
          p.setBindGroup(0, L[c].bg);
          p.draw(3);
          p.setBindGroup(0, r.frameBGNoShadow);
          p.setBindGroup(1, r.shadowPassBGs[c]);
        };
  });
  const api = {
    name: 'shadowCache',
    stats,
    encodePre(enc, f) {
      const C = r.cascades;
      for (let c = 0; c < n; c++) {
        const key =
          Array.from(C.mats[c]).join() +
          '|' +
          C.texels[c].toPrecision(6) +
          '|' +
          C.depths[c].toPrecision(6) +
          '|' +
          r.sun.dir.join() +
          '|' +
          casters.map((m) => sourceKey(m.shadowSource(c, f))).join('|');
        if (key === L[c].key) {
          stats.reused++;
          continue;
        }
        L[c].key = key;
        stats.refreshed++;
        const p = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: L[c].view, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setBindGroup(0, r.frameBGNoShadow);
        p.setBindGroup(1, r.shadowPassBGs[c]);
        casters.forEach((m, i) => {
          if (!m._off && (!m.shadowCascades || m.shadowCascades.includes(c))) draws[i].call(m, p, c, f);
        });
        p.end();
      }
    },
    dispose() {
      L.forEach((l) => l.tex.destroy());
    },
  };
  return api;
}
