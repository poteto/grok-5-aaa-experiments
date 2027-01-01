import { buf, shader } from './gpu.js';

const FACES = [
  [
    [1, 0, 0],
    [0, -1, 0],
  ],
  [
    [-1, 0, 0],
    [0, -1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [0, 0, -1],
  ],
  [
    [0, 0, 1],
    [0, -1, 0],
  ],
  [
    [0, 0, -1],
    [0, -1, 0],
  ],
];

const BLUR = /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> P: vec4f;
@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }
fn dirOf(f: i32, uv: vec2f) -> vec3f {
  let a = uv * 2.0 - 1.0;
  switch f { case 0: { return vec3f(1, -a.y, -a.x); } case 1: { return vec3f(-1, -a.y, a.x); } case 2: { return vec3f(a.x, 1, a.y); }
    case 3: { return vec3f(a.x, -1, -a.y); } case 4: { return vec3f(a.x, -a.y, 1); } default: { return vec3f(-a.x, -a.y, -1); } }
}
@fragment fn fb(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let d = normalize(dirOf(i32(P.x), fc.xy / P.y));
  let up = select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(d.y) > 0.9); let x = normalize(cross(up, d)); let y = cross(d, x);
  var acc = vec3f(0); var ws = 0.0;
  for (var k = 0; k < 24; k++) {
    let r = sqrt((f32(k) + 0.5) / 24.0); let a = f32(k) * 2.39996; let w = exp(-2.0 * r * r);
    let o = (x * cos(a) + y * sin(a)) * r * P.z;
    acc += min(textureSampleLevel(src, smp, d + o, 0.0).rgb, vec3f(30)) * w; ws += w;
  }
  return vec4f(acc / ws, 1);
}`;

export async function makeProbe(d, host, size = 128) {
  if (!host.drawStatic) return null;
  const mips = 6;
  const cube = d.createTexture({ size: [size, size, 6], mipLevelCount: mips, format: 'rgba16float', usage: 20 });
  const dep = d.createTexture({ size: [size, size], format: 'depth32float', usage: 16 }).createView();
  const m = await shader(d, BLUR, 'probe');
  const pipe = await d.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: m, entryPoint: 'vq' },
    fragment: { module: m, entryPoint: 'fb', targets: [{ format: 'rgba16float' }] },
  });
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  let done = false;
  return {
    view: cube.createView({ dimension: 'cube' }),
    capture(e, pos, FU) {
      if (done) return;
      done = true;
      const side = (f, l) =>
        cube.createView({ dimension: '2d', baseArrayLayer: f, arrayLayerCount: 1, baseMipLevel: l, mipLevelCount: 1 });
      FACES.forEach(([f, up], i) => {
        // right-handed camera looking along f; the cube convention is left-handed, so mirror x
        const r = [f[1] * -up[2] - f[2] * -up[1], f[2] * -up[0] - f[0] * -up[2], f[0] * -up[1] - f[1] * -up[0]];
        const u = [-up[0], -up[1], -up[2]];
        const dt = (a) => a[0] * pos[0] + a[1] * pos[1] + a[2] * pos[2];
        // clip = (dot(r,p-e)*-1, dot(u,p-e), near, dot(f,p-e))
        const X = r.map((v) => -v);
        const M = [X[0], u[0], 0, f[0], X[1], u[1], 0, f[1], X[2], u[2], 0, f[2], -dt(X), -dt(u), 0.05, -dt(f)];
        const U = new Float32Array(FU);
        U.set(M, 0);
        U.set([...pos, FU[19], ...f, 1, ...X, 1, ...u, 5, size, size, 1 / size, 1 / size], 16);
        U[51] = 0;
        const g = host.frameGroup(buf(d, U, GPUBufferUsage.UNIFORM));
        const p = e.beginRenderPass({
          colorAttachments: [
            { view: side(i, 0), loadOp: 'clear', storeOp: 'store', clearValue: [...host.look.sky, 1] },
          ],
          depthStencilAttachment: { view: dep, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
        });
        p.setBindGroup(0, g);
        host.drawStatic(p, M, size);
        p.end();
      });
      for (let l = 1; l < mips; l++) {
        const src = cube.createView({ dimension: 'cube', baseMipLevel: l - 1, mipLevelCount: 1 }),
          n = size >> l;
        for (let f = 0; f < 6; f++) {
          const g = d.createBindGroup({
            layout: pipe.getBindGroupLayout(0),
            entries: [
              src,
              smp,
              { buffer: buf(d, new Float32Array([f, n, (2.2 / n) * 1.2, 0]), GPUBufferUsage.UNIFORM) },
            ].map((resource, binding) => ({ binding, resource })),
          });
          const p = e.beginRenderPass({
            colorAttachments: [{ view: side(f, l), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
          });
          p.setPipeline(pipe);
          p.setBindGroup(0, g);
          p.draw(3);
          p.end();
        }
      }
    },
  };
}
