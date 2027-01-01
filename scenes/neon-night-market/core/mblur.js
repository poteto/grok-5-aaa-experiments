import * as __sh from './speed-host.js';
import { shader, buf } from './gpu.js';
const BLUR = /* wgsl */ `
struct U { vp: mat4x4f, res: vec4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var colT: texture_2d<f32>;
@group(0) @binding(2) var velT: texture_2d<f32>;
@group(0) @binding(3) var depthT: texture_depth_2d;
@group(0) @binding(4) var smp: sampler;
struct Q { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vq(@builtin(vertex_index) i: u32) -> Q { var o: Q; let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.pos = vec4f(p * 2.0 - 1.0, 0, 1); o.uv = vec2f(p.x, 1.0 - p.y); return o; }
fn vel(px: vec2f) -> vec2f { let m = vec2i(textureDimensions(velT)) - 1; return textureLoad(velT, clamp(vec2i(px * 0.5), vec2i(0), m), 0).xy; }
fn zAt(px: vec2f) -> f32 { return 0.05 / max(textureLoad(depthT, clamp(vec2i(px), vec2i(0), vec2i(u.res.xy) - 1), 0), 1e-6); }
@fragment fn fs(q: Q) -> @location(0) vec4f {
  let c0 = textureLoad(colT, vec2i(q.pos.xy), 0);
  let own = vel(q.pos.xy); var V = own; let r = u.k.y * 0.5;
  for (var i = 0; i < 8; i++) { let a = f32(i) * 0.785398 + 0.39; let s = vel(q.pos.xy + vec2f(cos(a), sin(a)) * r * select(0.4, 0.9, (i & 1) == 0)); if (dot(s, s) > dot(V, V)) { V = s; } }
  let L = length(V); if (L < 1.5) { return c0; }
  let z0 = zAt(q.pos.xy); let ownL = length(own);
  let j = fract(52.9829189 * fract(dot(q.pos.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  var acc = c0.rgb; var w = 1.0;
  for (var i = 0; i < 10; i++) {
    let off = V * ((f32(i) + 0.5 + j) / 10.0 - 0.5); let sp = q.pos.xy + off; let d = length(off);
    let zs = zAt(sp); let sl = length(vel(sp));
    let fore = clamp(1.0 - (zs - z0) * 4.0, 0.0, 1.0); let back = clamp(1.0 - (z0 - zs) * 4.0, 0.0, 1.0);
    let k = fore * clamp(sl * 0.5 - d + 1.0, 0.0, 1.0) * step(0.5, sl) + back * clamp(ownL * 0.5 - d + 1.0, 0.0, 1.0) * step(0.5, ownL);
    if (k > 0.0) { acc += textureSampleLevel(colT, smp, sp * u.res.zw, 0.0).rgb * k; w += k; }
  }
  return vec4f(acc / w, c0.a);
}`;
export async function makeBlur(d, smp, fmt, shutter = 1) {
  const mb = await shader(d, BLUR, 'blur');
  const pb = await d.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: mb, entryPoint: 'vq' },
    fragment: { module: mb, entryPoint: 'fs', targets: [{ format: fmt }] },
  });
  const U = new Float32Array(24),
    ub = buf(d, U, GPUBufferUsage.UNIFORM);
  let G = null;
  const grp = (p, r) =>
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: r.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const __fast = { f: null };
  return {
    shCode: BLUR,
    shState: () => ({ G, fmt, mod: mb, fast: __fast }),
    resize(T, W, H, dep, col) {
      const w = Math.max(1, W >> 1),
        h = Math.max(1, H >> 1),
        vel = T(w, h).createView(),
        vd = T(w, h, { format: 'depth32float' }).createView(),
        out = T(W, H).createView();
      U.set([W, H, 1 / W, 1 / H, shutter, (20 * H) / 1080, 0, 0], 16);
      G = { vel, vd, gb: grp(pb, [ub, col, vel, dep, smp]), out, shRes: [ub, col, vel, dep, smp] };
      return out;
    },
    run(e, VP, more) {
      U.set(VP, 0);
      d.queue.writeBuffer(ub, 0, U);
      let p = e.beginRenderPass({
        colorAttachments: [{ view: G.vel, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: { view: G.vd, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      p.end();
      if (more) more(e, G.vel);
      if (__fast.f && __fast.f(e, G, G.shRes)) return;
      p = e.beginRenderPass({
        colorAttachments: [{ view: G.out, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(pb);
      p.setBindGroup(0, G.gb);
      p.draw(3);
      p.end();
    },
  };
}
