export const DK_WGSL = /* wgsl */ `
fn dk_gain(mo: vec4f, vel: f32, still: f32, up: bool) -> vec3f {
  if (up) { return vec3f(0); }
  let k = select(vec3f(0.130, 0.250, 0.030), vec3f(0.220, 0.150, 0.025), mo.w > 0.5);
  let far = mix(1.0, 0.1, smoothstep(550.0, 1100.0, mo.z));
  let slow = 0.025 * (1.0 - smoothstep(0.5, 2.0, vel));
  return vec3f(k.x * far, k.y * (1.0 - still), (k.z + slow) * (1.0 - still));
}
`;

export const DK_TAA = { contrastCut: 0 };
