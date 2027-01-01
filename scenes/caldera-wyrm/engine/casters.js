import { norm, cross, dot, madd } from './math.js';

export const CASTER_WGSL = `
@in uniform e_caster: mat4x4f;
fn casterClip(p: vec3f) -> vec4f { return e_caster * vec4f(p, 1.0); }
`;

export function casterView({ center, dir, radius, depth = 4 * radius }) {
  const f = norm(dir),
    r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0])),
    u = cross(r, f),
    eye = madd(center, f, -depth / 2);
  const X = [...r.map((v) => v / radius), -dot(r, eye) / radius],
    Y = [...u.map((v) => v / radius), -dot(u, eye) / radius],
    Z = [...f.map((v) => -v / depth), 1 + dot(f, eye) / depth],
    W = [0, 0, 0, 1];
  const viewProj = new Float32Array(16);
  for (let c = 0; c < 4; c++) viewProj.set([X[c], Y[c], Z[c], W[c]], c * 4);
  return { center, dir: f, radius, depth, viewProj };
}

export function makeCasters(E) {
  const { g, device } = E;
  return async ({ count = 1, casters = E.casters, name = 'shadow' } = {}) => {
    const pipes = await Promise.all(
      casters.map((c) =>
        E.render(`${name}.${c.name.replace('/', '.')}`, E.wgsl() + CASTER_WGSL + c.wgsl, {
          vs: 'vsCaster',
          targets: null,
          cull: c.cull,
        }),
      ),
    );
    const slots = Array.from({ length: count }, () => {
      const u = g.ubo(64);
      return { u, b: pipes.map((p, i) => p.bind({ ...casters[i].bind, e_caster: u })) };
    });
    const draw = (rp, f, slot, view) => {
      const s = slots[slot];
      device.queue.writeBuffer(s.u, 0, view.viewProj);
      casters.forEach((c, i) => {
        rp.setPipeline(pipes[i].pipe);
        rp.setBindGroup(0, s.b[i]);
        c.draw(rp, f, view);
      });
    };
    return {
      draw,
      render(enc, f, slot, target, v, clear = true, also = null) {
        const view = v.viewProj ? v : casterView(v);
        const rp = enc.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: {
            view: target.view || target,
            depthLoadOp: clear ? 'clear' : 'load',
            depthClearValue: 0,
            depthStoreOp: 'store',
          },
        });
        draw(rp, f, slot, view);
        if (also) also.draw(rp, f, slot, view);
        rp.end();
        return view;
      },
    };
  };
}
