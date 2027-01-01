export const KNOBS = 48;
export const WGSL = `
@group(0) @binding(32) var folTex: texture_2d_array<f32>;
@group(0) @binding(33) var<uniform> folU: array<vec4f, ${KNOBS}>;

fn folTexAt(uv: vec2f, layer: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let a = length(dx); let b = length(dy); let w = max(max(a, b) * 0.4, min(a, b));
  return textureSampleLevel(folTex, repSamp, uv, layer, log2(max(w * 1024.0, 1.0)));
}
fn folTexLod(uv: vec2f, layer: i32, lod: f32) -> vec4f { return textureSampleLevel(folTex, linSamp, uv, layer, lod); }
`;
export function bindings(device) {
  const t = device.createTexture({
    size: [1, 1, 1],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: t }, new Uint8Array([128, 128, 128, 255]), { bytesPerRow: 4 }, [1, 1, 1]);
  const u = device.createBuffer({ size: KNOBS * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  return [
    {
      binding: 32,
      layout: { texture: { viewDimension: '2d-array' } },
      resource: t.createView({ dimension: '2d-array' }),
    },
    { binding: 33, layout: { buffer: { type: 'uniform' } }, resource: { buffer: u } },
  ];
}
