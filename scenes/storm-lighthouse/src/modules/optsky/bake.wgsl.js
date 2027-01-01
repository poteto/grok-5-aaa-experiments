export const PANO = /* wgsl */ `
fn panoUV(d: vec3f, fwd: vec4f) -> vec2f {
  let az = atan2(dot(d.xz, fwd.zw), dot(d.xz, fwd.xy));
  let el = asin(clamp(d.y, -1.0, 1.0));
  let x = saturate((el - (-0.03)) / (1.5707963 + 0.03));
  let a = az / 3.14159265;
  return vec2f(a * 1.6 / (1.0 + 0.6 * abs(a)) * 0.5 + 0.5, sqrt(x));
}
fn panoDir(uv: vec2f, fwd: vec4f) -> vec3f {
  let w = uv.x * 2.0 - 1.0; let a = w / (1.6 - 0.6 * abs(w)); let az = a * 3.14159265;
  let el = uv.y * uv.y * (1.5707963 + 0.03) - 0.03;
  let h = (fwd.xy * cos(az) + fwd.zw * sin(az)) * cos(el);
  return vec3f(h.x, sin(el), h.y);
}
`;
