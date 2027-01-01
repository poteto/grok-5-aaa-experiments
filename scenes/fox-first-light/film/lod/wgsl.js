export const LOD_WGSL = /* wgsl */ `
fn lodTint(l: f32) -> vec3f {
  let k = i32(l + 0.5) % 8;
  switch k { case 0: { return vec3f(1.0, 0.1, 0.1); } case 1: { return vec3f(1.0, 0.5, 0.05); } case 2: { return vec3f(1.0, 0.9, 0.1); } case 3: { return vec3f(0.2, 0.9, 0.2); }
    case 4: { return vec3f(0.1, 0.8, 0.9); } case 5: { return vec3f(0.2, 0.35, 1.0); } case 6: { return vec3f(0.7, 0.25, 1.0); } default: { return vec3f(0.9, 0.3, 0.7); } }
}
fn lodShade(mode: f32, lvl: f32, wp: vec3f, n: vec3f, ao: f32, col: vec3f) -> vec3f {
  let V = normalize(frame.camPos.xyz - wp); let L = frame.sunDir.xyz;
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let E = max(dot(flSunColor(), lw), 1e-3) / 3.14159;
  let sky = max(dot(flAmbient(wp, vec3f(0.0, 1.0, 0.0), 1.0), lw), 1e-3);
  if (mode < 1.5) { return lodTint(lvl) * (0.25 + 0.75 * saturate(dot(n, V))) * (sky * 1.5 + E * 0.12); }
  // clay under a raking key from the sun's side, raised a little
  let K = normalize(vec3f(L.x, L.y + 0.3, L.z) - V * 0.15);
  let d = saturate(dot(n, K)); let amb = 0.5 + 0.3 * n.y + 0.2 * saturate(dot(n, V));
  let lvl0 = max(sky * 3.2, E * 0.2);
  return vec3f(lvl0) * (amb * ao * 0.9 + d * 2.2 * mix(0.5, 1.0, ao));
}
`;
