export const VERTEX_IN_WGSL = /* wgsl */ `
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec3f,
  @location(2) uv: vec2f,
  @location(3) col: vec4f,
  @location(4) wind: vec4f,
  @location(5) extra: vec4f,
};
`;

export const VFETCH_WGSL = '';
export const VS_ARGS = 'v: VIn, @builtin(instance_index) ii: u32, @builtin(vertex_index) vi: u32';
export const VS_LOAD = '';
