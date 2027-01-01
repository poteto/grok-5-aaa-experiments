import { tex, shader } from './gpu.js';
import { TARGETS } from './targets.js';
import { drawOne } from './perf/scene.js';
import { viewShadows } from './spd/load/shadow.js';

const PACK = `@group(0) @binding(0) var c: texture_2d<f32>; @group(0) @binding(1) var z: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy); return vec4f(textureLoad(c, q, 0).rgb, min(textureLoad(z, q, 0).a, 60000.0));
}`;
const KEEP = [
  'w',
  'h',
  'viewProj',
  'invViewProj',
  'view',
  'camFwd',
  'near',
  'jit',
  'uvp',
  'prevUvp',
  'time',
  'opts',
  'temporal',
  'gview',
  'dview',
  'gbuf',
  'depthMS',
  'objects',
  'stats',
];

export function makeRenderView(frustumPlanes) {
  return function renderView({ out, w, h, time = 0, staticOnly = true, near = 0.05, ...cam }) {
    const d = this.device,
      U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const C = (this._alt ||= {
      cache: new Map(),
      pipe: (() => {
        const m = shader(d, PACK, 'altview');
        return d.createRenderPipeline({
          layout: 'auto',
          vertex: { module: m, entryPoint: 'vs' },
          fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
        });
      })(),
    });
    let G = C.cache.get(w + 'x' + h);
    if (!G) {
      const g = TARGETS.map((f) => tex(d, w, h, f, U)),
        z = tex(d, w, h, 'depth32float', U),
        v = g.map((t) => t.createView());
      G = {
        g,
        z,
        v,
        zv: z.createView(),
        bg: d.createBindGroup({
          layout: C.pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: v[0] },
            { binding: 1, resource: v[2] },
          ],
        }),
      };
      C.cache.set(w + 'x' + h, G);
    }
    if (this.pipeLoader.on) this.pipeLoader.finish();
    const saved = KEEP.map((k) => this[k]);
    Object.assign(this, {
      w,
      h,
      time,
      uvp: null,
      opts: { ...this.opts, jitter: false },
      temporal: { ...this.temporal, reset: true, frames: 0, dt: 0 },
      gbuf: G.g,
      gview: G.v,
      depthMS: G.z,
      dview: G.zv,
      stats: { drawCalls: 0, triangles: 0 },
    });
    try {
      if (staticOnly) this.objects = this.objects.filter((o) => !o.dynamic);
      this._writeFrame({ ...cam, near }, time);
      viewShadows(this, saved[KEEP.indexOf('objects')]);
      const enc = d.createCommandEncoder();
      for (const f of this.features) f.prepare?.(enc, this);
      const opq = this.visibleSet(frustumPlanes(this.viewProj, true)).filter((o) => !o.pl.transparent && o.pl.pipe);
      if (this.opts.prepass !== false) {
        const p = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: G.zv, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setBindGroup(0, this.frameBG);
        for (const o of opq)
          if (o.pl.pre) {
            p.setPipeline(o.pl.pre.prePipe);
            p.setBindGroup(1, o.matBG);
            drawOne(p, o);
          }
        for (const f of this.features) f.drawPrepass?.(p, this);
        p.end();
      }
      for (const f of this.features) f.drawVis?.(enc, this);
      const p = enc.beginRenderPass({
        colorAttachments: G.v.map((view, i) => ({
          view,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: i === 1 ? [0.5, 0.5, 0.5, 1] : [0, 0, 0, 0],
        })),
        depthStencilAttachment: {
          view: G.zv,
          depthClearValue: 0,
          depthLoadOp: this.opts.prepass !== false ? 'load' : 'clear',
          depthStoreOp: 'store',
        },
      });
      p.setBindGroup(0, this.frameBG);
      for (const o of opq) {
        p.setPipeline(o.pl.pipe);
        p.setBindGroup(1, o.matBG);
        drawOne(p, o);
      }
      for (const f of this.features) f.drawOpaque?.(p, this);
      this._drawSky(p);
      p.end();
      const q = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'clear', storeOp: 'store' }] });
      q.setPipeline(C.pipe);
      q.setBindGroup(0, G.bg);
      q.draw(3);
      q.end();
      d.queue.submit([enc.finish()]);
    } finally {
      KEEP.forEach((k, i) => (this[k] = saved[i]));
    }
  };
}
