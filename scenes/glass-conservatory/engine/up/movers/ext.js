const disc = (n, rot, f) =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n),
      a = i * 2.39996323 + rot;
    return f(`vec2f(${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)})`);
  }).join('\n  ');
export const WGSL = /* wgsl */ `
@group(0) @binding(52) var engMSun: texture_depth_2d;
fn engMBlock(uv: vec2f, z: f32) -> vec2f {
  let d = textureLoad(engMSun, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * 1024.0), 0) * F.ssvB.y;
  return select(vec2f(0.0), vec2f(d, 1.0), d < z);
}

fn engMShadow(c: vec3f) -> vec2f {
  let K = F.ext[43];
  if (K.z <= 0.0) { return vec2f(1.0, 0.0); }
  let uv = (c.xy - K.xy) * vec2f(K.z, K.z * F.ssvA.y / F.ssvA.x);
  let e = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
  if (e >= 1.0) { return vec2f(1.0, 0.0); }
  let w = 1.0 - smoothstep(0.8, 0.98, e);
  let tx = K.w; let toUV = 1.0 / (tx * 1024.0);
  let z = c.z - max(0.004, tx * 2.0);
  let zc = min(z * F.ssvB.z, 0.9999);
  let reach = 0.012; let s = reach * toUV;
  var b = engMBlock(uv, z);
  ${disc(6, 0, (v) => `b += engMBlock(uv + ${v} * s, z);`)}
  if (b.y == 0.0) { return vec2f(1.0, w); }
  let rad = clamp((z - b.x / b.y) * 0.00465 * 1.3, tx * 0.8, reach) * toUV;
  var v = 0.0;
  ${disc(8, 0.7, (v) => `v += textureSampleCompareLevel(engMSun, shadowSamp, uv + ${v} * rad, zc);`)}
  return vec2f(v / 8.0, w);
}
`;
export function bindings(device) {
  const v = device
    .createTexture({ size: [1, 1], format: 'depth16unorm', usage: GPUTextureUsage.TEXTURE_BINDING })
    .createView();
  return [{ binding: 52, layout: { texture: { sampleType: 'depth' } }, resource: v, idle: v }];
}
export function write(put, r) {
  const M = r.engMove;
  if (M && M.live && r.dyn) put(3, M.sunU);
}
