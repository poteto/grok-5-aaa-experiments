export const WGSL = `
@group(0) @binding(35) var srfTex: texture_2d_array<f32>;
fn srfAt(p: vec2f, layer: i32, dx: vec2f, dy: vec2f) -> vec4f {
  let a = length(dx); let b = length(dy); let w = max(max(a, b) * 0.35, min(a, b));
  return textureSampleLevel(srfTex, repSamp, p, layer, log2(max(w * 1024.0, 1.0)));
}
fn srfLod(p: vec2f, layer: i32, lod: f32) -> vec4f { return textureSampleLevel(srfTex, repSamp, p, layer, lod); }

@group(0) @binding(36) var srfFloorTex: texture_2d<f32>;

fn srfK(k: i32) -> f32 { return 1.0 + F.ext[20 + k / 4][k % 4]; }

fn srfD(k: i32) -> f32 { return F.ext[22 + k / 4][k % 4]; }

@group(0) @binding(37) var<uniform> srfB: array<vec4f, 48>;
fn srfBGet(i: i32) -> f32 { return srfB[i / 4][i % 4]; }
`;
export function bindings(device) {
  const t = device.createTexture({
    size: [1, 1, 2],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture(
    { texture: t },
    new Uint8Array([128, 128, 128, 158, 128, 128, 128, 128]),
    { bytesPerRow: 4, rowsPerImage: 1 },
    [1, 1, 2],
  );
  const m = device.createTexture({
    size: [1, 1],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: m }, new Uint8Array([128, 255, 255, 128]), { bytesPerRow: 4 }, [1, 1]);
  return [
    {
      binding: 35,
      layout: { texture: { viewDimension: '2d-array' } },
      resource: t.createView({ dimension: '2d-array' }),
    },
    { binding: 36, layout: { texture: {} }, resource: m.createView() },
    {
      binding: 37,
      layout: { buffer: { type: 'uniform' } },
      resource: {
        buffer: device.createBuffer({
          size: 768,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          label: 'srfB',
        }),
      },
    },
  ];
}
export function write(put, r, cam, t) {
  if (r.srfBDirty && r.srfBuf) {
    r.device.queue.writeBuffer(r.srfBuf, 0, r.srfB);
    r.srfBDirty = false;
  }
  const w = r.srf;
  if (!w) return;
  for (let k = 0; k < 4; k++) put(k, [w[k * 4] || 0, w[k * 4 + 1] || 0, w[k * 4 + 2] || 0, w[k * 4 + 3] || 0]);
}
