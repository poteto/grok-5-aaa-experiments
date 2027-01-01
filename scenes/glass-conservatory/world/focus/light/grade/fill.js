import { shader } from '../../../../engine/gpu.js';

export const FILL = {
  gain: [1, 1, 1],
  open: [1, 1, 1],
  shut: [1, 1, 1],
  v0: 0.04,
  v1: 0.25,
  sat: 1,
  dir: 1,
  rho: 1,
  slope: 1,
  pivot: 1.4,
  lim: 1.6,
  lift: 0,
  liftAt: 0.9,
};

const CODE = /* wgsl */ `
@group(0) @binding(0) var src: texture_3d<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
@group(0) @binding(2) var<uniform> K: array<vec4f, 5>;
fn Y(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn heirAt(g: vec3i, o: vec2i, i: i32) -> vec3i { return g + vec3i((i % 3) * o.x, (i / 3) * o.y, 0); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(src) / vec3u(3, 2, 1); if (any(id >= n)) { return; }
  let g = vec3i(id); let o = vec2i(n.xy);
  let c0 = textureLoad(src, g, 0);
  let y = max(Y(c0.rgb), 1e-4);
  var k = clamp(pow(y / K[3].z, K[3].y - 1.0), 1.0 / K[3].w, K[3].w);
  let rel = y / K[4].y;
  k *= 1.0 + K[4].x * (rel * 2.0) / (0.5 + rel * rel * 2.0) * smoothstep(0.08, 0.35, rel);
  let tint = K[0].rgb * mix(K[2].rgb, K[1].rgb, smoothstep(K[1].w, K[2].w, c0.a)) * k;
  let s = max(mix(vec3f(y), c0.rgb, K[0].w), vec3f(0.0)) / max(c0.rgb, vec3f(1e-5));
  let m = tint * s;
  let c1 = vec3f(Y(textureLoad(src, heirAt(g, o, 1), 0).rgb), Y(textureLoad(src, heirAt(g, o, 2), 0).rgb), Y(textureLoad(src, heirAt(g, o, 3), 0).rgb));
  let rho = length(c1) / (2.0 * y) * K[3].x;
  let dk = K[3].x * select(1.0, min(1.0, K[4].z / max(rho, 1e-4)), K[4].z < 1.0);
  textureStore(dst, g, vec4f(c0.rgb * m, c0.a));
  for (var i = 1; i < 6; i++) { let q = heirAt(g, o, i); var v = textureLoad(src, q, 0);
    if (i < 4) { v = vec4f(v.rgb * m * dk, v.a); } textureStore(dst, q, v); }
}`;

export async function shapeFill(r, o, from = r.probeTex) {
  const F = { ...FILL, ...o },
    d = r.device,
    info = r.probeInfo;
  if (!info) return null;
  const P = await d.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: shader(d, CODE, 'gradeFill'), entryPoint: 'main' },
    }),
    size = [from.width, from.height, from.depthOrArrayLayers];
  const t = d.createTexture({
    size,
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
  });
  const u = d.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  d.queue.writeBuffer(
    u,
    0,
    new Float32Array([
      ...F.gain,
      F.sat,
      ...F.open,
      F.v0,
      ...F.shut,
      F.v1,
      F.dir,
      F.slope,
      F.pivot,
      F.lim,
      F.lift,
      F.liftAt,
      F.rho,
      0,
    ]),
  );
  const e = d.createCommandEncoder(),
    p = e.beginComputePass();
  p.setPipeline(P);
  p.setBindGroup(
    0,
    d.createBindGroup({
      layout: P.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: from.createView() },
        { binding: 1, resource: t.createView() },
        { binding: 2, resource: { buffer: u } },
      ],
    }),
  );
  p.dispatchWorkgroups(...info.dims.map((v) => Math.ceil(v / 4)));
  p.end();
  d.queue.submit([e.finish()]);
  return t;
}
