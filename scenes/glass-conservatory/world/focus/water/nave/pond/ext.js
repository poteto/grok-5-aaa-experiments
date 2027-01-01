export const WGSL = /* wgsl */ `
@group(0) @binding(30) var wtrNaveSky: texture_2d_array<f32>;
fn wtrNaveHemi(d: vec3f) -> vec2f {
  let p = d.xz / (abs(d.x) + max(d.y, 0.0) + abs(d.z) + 1e-6); return vec2f(p.x + p.y, p.x - p.y) * 0.5 + 0.5;
}
`;
export function bindings(device) {
  const t = device.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
  return [
    {
      binding: 30,
      layout: { texture: { viewDimension: '2d-array' } },
      resource: t.createView({ dimension: '2d-array' }),
    },
  ];
}
export function write(put, r, cam, t) {}
