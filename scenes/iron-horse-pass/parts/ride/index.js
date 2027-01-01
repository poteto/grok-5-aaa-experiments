import * as __film from '../../shots.js';
//
import { sceneFor } from './setup.js';

export default {
  name: 'ride',
  async init(ctx) {
    if (ctx.baking || !ctx.train || !ctx.param('ridefx', 1)) return {};
    const t0 = performance.now(),
      { drawCode, packScene } = await import('./draw.js');
    const sc = sceneFor(ctx);
    if (!ctx.param('ridecable', 0) && __cableClose(ctx, sc)) sc.cables = [];
    const P = packScene(sc),
      d = ctx.device,
      U = GPUBufferUsage,
      res = [];
    const buf = (a, usage) => {
      const b = d.createBuffer({ size: Math.max(16, a.byteLength), usage: usage | U.COPY_DST });
      d.queue.writeBuffer(b, 0, a);
      res.push(b);
      return b;
    };
    const group = (bufs) => {
      const bgl = d.createBindGroupLayout({
        entries: bufs.map((_, i) => ({
          binding: i,
          visibility: GPUShaderStage.VERTEX,
          buffer: { type: 'read-only-storage' },
        })),
      });
      return {
        bindGroupLayout: bgl,
        bindGroup: d.createBindGroup({
          layout: bgl,
          entries: bufs.map((buffer, i) => ({ binding: i, resource: { buffer } })),
        }),
      };
    };
    const c = ctx.layout.trackAt(-10, 0, -8);
    const seen = (v) => !(v.planes || []).some((q) => q[0] * c[0] + q[1] * c[1] + q[2] * c[2] + q[3] < -60);
    if (P.count) {
      const vb = buf(P.V, U.VERTEX),
        A = (i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' });
      ctx.addDrawable({
        label: 'ride',
        code: drawCode(sc),
        ...group([buf(P.O, U.STORAGE), buf(P.T, U.STORAGE)]),
        vertexBuffers: [{ arrayStride: 48, attributes: [A(0), A(1), A(2)] }],
        cullMode: 'none',
        castsDynamicShadow: false,
        castsStaticShadow: false,
        draw: (p, v) => {
          if (!seen(v)) return;
          p.setVertexBuffer(0, vb);
          p.draw(P.count);
        },
      });
    }
    ctx.ride = { scene: sc, info: { ms: Math.round(performance.now() - t0), verts: P.count } };
    return {
      info: ctx.ride.info,
      dispose() {
        for (const b of res) b.destroy();
        delete ctx.ride;
      },
    };
  },
};

//
function __cableClose(ctx, sc) {
  const C = sc.cables;
  if (!C.length || !__film.FILM_VIEWS || !__film.filmCamera) return false;
  const L = ctx.layout,
    s0 = C[0].s - 8,
    s1 = C[C.length - 1].s + 14;
  try {
    for (const S of __film.FILM_SHOTS || [])
      for (let k = 0; k <= 8; k++) {
        const p = __film.filmCamera(S.t0 + (S.t1 - S.t0) * (0.01 + (0.98 * k) / 8), ctx.train)?.position;
        if (!p) continue;
        const s = L.trackProject(p[0], p[2])[0];
        if (s < s0 || s > s1) continue;
        if (C.some((c) => Math.hypot(p[0] - c.A[0], p[1] - c.A[1], p[2] - c.A[2]) < 40)) return true;
      }
  } catch (e) {
    console.warn('ride cable:', e);
  }
  return false;
}
