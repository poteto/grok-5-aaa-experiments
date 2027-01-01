export const ATTACH_WGSL = /* wgsl */ `
fn bfAttach(pos: vec3f, ip: vec4f, wind: vec4f, extra: vec4f, uv: vec2f) -> vec3f {
  let keep = vExtra; let kn = vN; vExtra = extra; let d = windOffset(pos, ip, wind, vTime); vExtra = keep; vN = kn;
  return d;
}
`;
