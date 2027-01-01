import { buf, shader } from '../../core/gpu.js';
import { splice } from '../kitchen/alt/comp.js';

const blend = (a, b, k) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * k) : a + (b - a) * k);

export async function build(host, K, ctx, { k = 1, o = {}, tag = '' }) {
  const d = host.d,
    t0 = performance.now();
  const G_ = await import('./geo.js' + tag),
    S_ = await import('./shade.js' + tag),
    P_ = await import(new URL('./place.js', import.meta.url).href + tag);
  const kk = Math.min(1, k);
  const geo = { ...G_.GEO };
  if (kk < 1) {
    geo.rad = blend(0.0019, geo.rad, kk);
    geo.count = blend(1.3, geo.count, kk);
    geo.veg = blend(1, geo.veg, kk);
    geo.swap *= kk;
    geo.wander *= 0.4 + 0.6 * kk;
  }
  Object.assign(geo, o.geo || {});
  const L = { ...S_.LOOK };
  if (kk < 1) for (const [n, v] of Object.entries(S_.NEUTRAL)) L[n] = blend(v, L[n], kk);
  Object.assign(L, o.look || {});
  const user = { ...(K.O.grade || {}), ...(typeof K.O.alt === 'object' ? K.O.alt : {}) };
  const grade = { ...ctx.ALT.grade };
  for (const [n, v] of Object.entries({ ...S_.GRADE, ...(o.grade || {}) }))
    if (!(n in user) && n in grade) grade[n] = blend(grade[n], v, kk);
  const M = G_.buildGeo(K, geo, kk);
  const t1 = performance.now();
  const src = splice(ctx.ALT.src.food, { ...ctx.ALT.cfg, fixed: grade }, 'food');
  if (!src) throw new Error('foodfx: unknown food shader');
  const code = S_.patch(src, L, ctx.ALT.cfg.base, kk);
  const mod = await shader(d, code, 'foodfx-surf');
  const pl = (...b) => d.createPipelineLayout({ bindGroupLayouts: b });
  const [pPre, pSu] = await Promise.all([
    d.createRenderPipelineAsync({
      layout: pl(ctx.L0),
      vertex: { module: mod, entryPoint: 'vpre' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    }),
    d.createRenderPipelineAsync({
      layout: pl(ctx.L0, ctx.L1),
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
    }),
  ]);
  const vb = buf(d, M.v),
    ib = buf(d, M.idx, GPUBufferUsage.INDEX),
    ni = M.ni;
  M.v = M.idx = null;
  const g0 = d.createBindGroup({
    layout: ctx.L0,
    entries: [ctx.ub, vb, ctx.fb].map((b, i) => ({ binding: i, resource: { buffer: b } })),
  });
  return {
    on: true,
    place: P_.makePlace(K, o.place || {}, kk),
    info: {
      tris: M.ni / 3,
      base: (K.nCast - ctx.split.split) / 3,
      strands: M.strands,
      extra: M.extra,
      geoMs: Math.round(t1 - t0),
      ms: Math.round(performance.now() - t0),
    },
    pre(p) {
      p.setPipeline(pPre);
      p.setBindGroup(0, g0);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(ni);
    },
    draw(p, t, cam, L_, O, g1) {
      p.setPipeline(pSu);
      p.setBindGroup(0, g0);
      p.setBindGroup(1, g1);
      p.setIndexBuffer(ib, 'uint32');
      p.drawIndexed(ni);
    },
    dispose() {
      setTimeout(() => {
        vb.destroy();
        ib.destroy();
      }, 500);
    },
  };
}
