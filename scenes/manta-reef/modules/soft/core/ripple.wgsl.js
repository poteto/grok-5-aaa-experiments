export const RIPPLE_WGSL = `
fn ripplePhase(p: vec2f, d: vec2f, lt: f32) -> vec2f {
  let a = dot(p, d); let b = dot(p, vec2f(-d.y, d.x));
  let t = 6.28318530718 * lt;
  //
  let warp = 1.3 * sin(b * 5.0 + t * 2.0) + 0.7 * sin(b * 9.0 - a * 3.0 - t * 3.0);
  return vec2f(a * 15.0 + warp - t * 13.0, (a * 0.75 + b * 0.66) * 21.0 - 0.6 * warp - t * 17.0);
}
fn rippleGust(p: vec2f, lt: f32) -> f32 { return 0.72 + 0.28 * sin(6.28318530718 * lt * 4.0 + p.x * 1.7 + p.y); }
`;
