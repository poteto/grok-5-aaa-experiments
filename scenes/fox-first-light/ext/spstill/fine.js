import { makeModule, makeComp } from './tap.js';

const CODE = `
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
@group(0) @binding(3) var<uniform> P: vec4f;   // near, exposure, blocks x, blocks y
fn tone(x: vec3f) -> vec3f { let v = max(select(x, vec3f(0.0), x != x), vec3f(0.0)) * P.y; return pow(v / (1.0 + v), vec3f(1.0 / 2.2)); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= P.z || f32(g.y) >= P.w) { return; }
  let dim = vec2f(textureDimensions(z));
  let a = vec2i(floor(vec2f(g.xy) * dim / P.zw)); let b = max(vec2i(floor(vec2f(g.xy + 1u) * dim / P.zw)), a + 1);
  var s = vec4f(0.0); var zn = 1e9; var zf = 0.0; var zs = 0.0; var lost = 0.0; var near_ = 0.0;
  for (var j = a.y; j < b.y; j++) { for (var i = a.x; i < b.x; i++) {
    let q = vec2i(i, j);
    let d = textureLoad(z, q, 0);
    if (d > 0.0) {
      let w = P.x / d; let k = textureLoad(c, q, 0);
      s += vec4f(tone(k.rgb), 1.0); zn = min(zn, w); zf = max(zf, w); zs += log2(w);
      if (k.a < -40000.0) { lost += 1.0; } else if (k.a < -30000.0) { near_ += 1.0; }
    }
  } }
  let n = f32((b.x - a.x) * (b.y - a.y));
  let k = (g.y * u32(P.z) + g.x) * 2u;
  res[k] = s / n;
  // gaps stay counted in sixteenths of a block
  res[k + 1u] = vec4f(select(0.0, zn, s.w > 0.0), zf, select(0.0, exp2(zs / max(s.w, 1.0)), s.w > 0.0), round(lost * 16.0 / n) * 32.0 + round(near_ * 16.0 / n));
}`;

export async function fineProbe(ctx, dev, { w, h, bx, by, near, exposure, target, pass }) {
  const T = ctx.world?.tex;
  let on = false;
  try {
    on = !!(T?.K?.on > 0 && T.K.bark > 0 && T.stats?.().bark?.on);
  } catch {}
  if (!on) return null;
  let pipe;
  try {
    pipe = await makeComp(dev, {
      label: 'spstillFine',
      layout: 'auto',
      compute: { module: makeModule(dev, CODE, 'spstillFine'), entryPoint: 'main' },
    });
  } catch {
    return null;
  }
  const N = bx * by * 32,
    U = GPUBufferUsage;
  const t = target(w, h);
  const out = dev.createBuffer({ size: N, usage: U.STORAGE | U.COPY_SRC }),
    u = dev.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST });
  dev.queue.writeBuffer(u, 0, new Float32Array([near, exposure, bx, by]));
  const g = dev.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [t.v[0], t.v[3], { buffer: out }, { buffer: u }].map((resource, binding) => ({ binding, resource })),
  });
  return {
    is: (c) => c.name === 'herowood',
    async read(fns) {
      const rd = dev.createBuffer({ size: N * fns.length, usage: U.MAP_READ | U.COPY_DST }),
        enc = dev.createCommandEncoder();
      fns.forEach((fn, i) => {
        const p = pass(enc, t);
        fn(p);
        p.end();
        const c = enc.beginComputePass();
        c.setPipeline(pipe);
        c.setBindGroup(0, g);
        c.dispatchWorkgroups(Math.ceil(bx / 8), Math.ceil(by / 8));
        c.end();
        enc.copyBufferToBuffer(out, 0, rd, i * N, N);
      });
      dev.queue.submit([enc.finish()]);
      await rd.mapAsync(GPUMapMode.READ);
      const a = new Float32Array(rd.getMappedRange().slice(0));
      rd.unmap();
      rd.destroy();
      return fns.map((_, i) => a.subarray((i * N) / 4, ((i + 1) * N) / 4));
    },
    free() {
      t.free();
      out.destroy();
      u.destroy();
    },
  };
}
