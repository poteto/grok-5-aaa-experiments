export const FACE_WGSL = /* wgsl */ `
fn fcS(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn fcG(x: f32, c: f32, w: f32) -> f32 { let t = (x - c) / w; return exp(-t * t); }
fn fcLip(zw: f32) -> f32 {
  var z = zw;
  if (zw < -8.75) {
    var d = -8.75 - zw; for (var i = 0; i < 4; i++) { d = (-8.75 - zw) / (1.0 - 0.1 * fcS(0.0, 0.6, d)); } z = -8.75 - d;
  }
  let t = clamp((-8.08 - z) / 2.45, 0.0, 1.0);
  return 0.64 - 0.08 * (1.0 - fcS(-0.02, 0.30, t)) + 0.035 * fcG(z, -9.3, 0.55) - 0.05 * fcS(0.9, 1.02, t);
}

fn fcEye(p: vec3f) -> vec3f {
  let e = vec3f(abs(p.x), p.yz) - vec3f(0.56, 1.22, -8.35);
  return vec3f(dot(e, vec3f(-0.51417,-0.24254,-0.82268)), dot(e, vec3f(-0.12854,0.97014,-0.20567)), dot(e, vec3f(0.84800,0.00000,-0.53000)));
}

fn fcLid(e: vec3f) -> f32 {
  let xx = clamp(e.x / 0.165, -1.5, 1.5); let sh = select(0.078, 0.066, e.y > 0.0) * max(-0.5, 1.0 - xx * xx);
  return max(abs(e.y) - sh, abs(e.x) - 0.165);
}
`;
