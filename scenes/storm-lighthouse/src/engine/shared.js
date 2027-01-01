export const SHARED_WGSL = /* wgsl */ `
struct OceanShared {
  size: vec4f,      //
  params: vec4f,    //
  extra: vec4f,
};
struct StackShared {
  field: vec4f,     //
  sdfMin: vec4f,
  sdfMax: vec4f,
};
@group(3) @binding(0) var oceanDisp: texture_2d_array<f32>;
@group(3) @binding(1) var oceanDeriv: texture_2d_array<f32>;
@group(3) @binding(2) var<uniform> oceanShared: OceanShared;
@group(3) @binding(3) var stackFieldTex: texture_2d<f32>;
@group(3) @binding(4) var<uniform> stackShared: StackShared;
@group(3) @binding(5) var stackSdfTex: texture_3d<f32>;
`;

export const OCEAN_SAMPLE_DEFAULT = /* wgsl */ `
// #include shared
fn oceanDisplaceAt(xz: vec2f) -> vec4f {
  var d = vec4f(0.0);
  let n = i32(oceanShared.params.x);
  for (var i = 0; i < n; i++) { d += textureSampleLevel(oceanDisp, sampRepeat, xz / oceanShared.size[i], i, 0.0); }
  return d;
}
fn oceanDerivAt(xz: vec2f) -> vec4f {
  var d = vec4f(0.0, 0.0, 1.0, 0.0);
  let n = i32(oceanShared.params.x);
  for (var i = 0; i < n; i++) { let s = textureSampleLevel(oceanDeriv, sampRepeat, xz / oceanShared.size[i], i, 0.0); d.x += s.x; d.y += s.y; d.z = min(d.z, s.z); }
  return d;
}
fn oceanHeightAt(xz: vec2f) -> f32 {
  var p = xz;
  for (var k = 0; k < 3; k++) { let d = oceanDisplaceAt(p); p = xz - d.xz; }
  return oceanDisplaceAt(p).y;
}
fn oceanNormalAt(xz: vec2f) -> vec3f { let d = oceanDerivAt(xz); return normalize(vec3f(-d.x, 1.0, -d.y)); }
fn oceanFoamAt(xz: vec2f) -> f32 { return oceanDisplaceAt(xz).w; }
`;

export const STACK_SAMPLE_DEFAULT = /* wgsl */ `
// #include shared
fn stackFieldAt(xz: vec2f) -> vec4f {
  let uv = xz / (2.0 * stackShared.field.x) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(1e4, -100.0, 1e4, 0.0); }
  return textureSampleLevel(stackFieldTex, sampClamp, uv, 0.0);
}
fn stackSdfAt(p: vec3f) -> f32 {
  if (stackShared.field.z > 0.5) {
    let uvw = (p - stackShared.sdfMin.xyz) / (stackShared.sdfMax.xyz - stackShared.sdfMin.xyz);
    if (all(uvw > vec3f(0.0)) && all(uvw < vec3f(1.0))) { return textureSampleLevel(stackSdfTex, sampClamp, uvw, 0.0).r; }
  }
  let f = stackFieldAt(p.xz);
  return max(f.r, p.y - f.g);
}
`;

export class SharedServices {
  constructor(device) {
    this.device = device;
    const V = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({
      label: 'shared',
      entries: [
        { binding: 0, visibility: V, texture: { viewDimension: '2d-array' } },
        { binding: 1, visibility: V, texture: { viewDimension: '2d-array' } },
        { binding: 2, visibility: V, buffer: {} },
        { binding: 3, visibility: V, texture: {} },
        { binding: 4, visibility: V, buffer: {} },
        { binding: 5, visibility: V, texture: { viewDimension: '3d' } },
      ],
    });
    const T = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    this.defaults = {
      oceanDisp: device.createTexture({ size: [1, 1, 4], format: 'rgba16float', usage: T }),
      oceanDeriv: device.createTexture({ size: [1, 1, 4], format: 'rgba16float', usage: T }),
      stackField: device.createTexture({ size: [1, 1], format: 'rgba16float', usage: T }),
      stackSdf: device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba16float', usage: T }),
    };
    device.queue.writeTexture(
      { texture: this.defaults.stackField },
      new Uint16Array([0x70e2, 0xd640, 0x70e2, 0]),
      { bytesPerRow: 8 },
      [1, 1],
    );
    device.queue.writeTexture(
      { texture: this.defaults.stackSdf },
      new Uint16Array([0x70e2, 0, 0, 0]),
      { bytesPerRow: 8 },
      [1, 1, 1],
    );
    for (let i = 0; i < 4; i++)
      device.queue.writeTexture(
        { texture: this.defaults.oceanDeriv, origin: [0, 0, i] },
        new Uint16Array([0, 0, 0x3c00, 0]),
        { bytesPerRow: 8 },
        [1, 1],
      );
    this.oceanParams = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.stackParams = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.oceanParams, 0, new Float32Array([100, 100, 100, 100, 0, 0, 0, 0, 0, 0, 0, 0]));
    device.queue.writeBuffer(this.stackParams, 0, new Float32Array([128, 1, 0, 0, -1, -1, -1, 0, 1, 1, 1, 0]));
    this.views = {
      oceanDisp: this.defaults.oceanDisp.createView({ dimension: '2d-array' }),
      oceanDeriv: this.defaults.oceanDeriv.createView({ dimension: '2d-array' }),
      stackField: this.defaults.stackField.createView(),
      stackSdf: this.defaults.stackSdf.createView(),
    };
    this.rebuild();
  }
  set(views) {
    Object.assign(this.views, views);
    this.rebuild();
  }
  rebuild() {
    this.bindGroup = this.device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: this.views.oceanDisp },
        { binding: 1, resource: this.views.oceanDeriv },
        { binding: 2, resource: { buffer: this.oceanParams } },
        { binding: 3, resource: this.views.stackField },
        { binding: 4, resource: { buffer: this.stackParams } },
        { binding: 5, resource: this.views.stackSdf },
      ],
    });
  }
}
