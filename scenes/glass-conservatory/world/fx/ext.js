import * as wtr from '../focus/water/ext.js';
export const WGSL =
  wtr.WGSL +
  /* wgsl */ `\n
//
@group(0) @binding(27) var fxImp: texture_3d<f32>;
//
@group(0) @binding(28) var fxSpl: texture_2d<f32>;
@group(0) @binding(26) var fxEnvC: texture_2d_array<f32>;
fn fxOct(d: vec3f) -> vec2f { let p = d.xz / (abs(d.x) + abs(d.y) + abs(d.z) + 1e-6);
  let q = select((1.0 - abs(p.yx)) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), p, d.y >= 0.0); return q * 0.5 + 0.5; }
`;
export function bindings(device) {
  const t = device.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING });
  const im = device.createTexture({
    size: [1, 1, 1],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  const sp = device.createTexture({ size: [1, 1, 1], format: 'rg16float', usage: GPUTextureUsage.TEXTURE_BINDING });
  return [
    ...wtr.bindings(device),
    { binding: 28, layout: { texture: {} }, resource: sp.createView() },
    { binding: 27, layout: { texture: { viewDimension: '3d' } }, resource: im.createView() },
    {
      binding: 26,
      layout: { texture: { viewDimension: '2d-array' } },
      resource: t.createView({ dimension: '2d-array' }),
    },
  ];
}
export function write(put, r, cam, t) {
  const X = r.fxExt;
  if (!X) return;
  X.pts.forEach((p, i) => put(i, [p[0], p[1], p[2], 1]));
  const im = X.impacts ? X.impacts(t) : [];
  const s = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const e = im[i];
    if (e) {
      s[i] = e.strength;
      put(5 + i, [e.p[0], e.p[1], e.p[2], t - e.t]);
    }
  }
  put(4, [X.pts.length, s[0], s[1], s[2]]);
}
