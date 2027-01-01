export const TUFT = /*wgsl*/ `
fn tfh(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn tuftLarch(t: f32, x: f32, n: f32, seed: f32) -> vec3f {
  let a = t * n; let row = floor(x * 1.3 + 0.5 * seed);
  let b = a + tfh(vec2f(row, seed)) * 0.8; let c = vec2f(floor(b), row);
  let h = tfh(c + seed * 17.0); let h2 = tfh(c.yx + seed * 5.0 + 3.1);
  let o = vec2f(fract(b) - 0.5 + (h - 0.5) * 0.3, fract(x * 1.3 + 0.5 * seed) - 0.5 + (h2 - 0.5) * 0.3);
  let r = length(o * vec2f(1.0, 1.15));
  let rad = 0.62 - 0.22 * abs(x) + 0.2 * (h2 - 0.5);
  let cov = select(0.0, 1.0, r < rad || (abs(x) < 0.3 && h > 0.15));
  return vec3f(cov, 0.6 + 0.8 * h + 0.4 * (0.5 - r), h2);
}
fn tuftFir(t: f32, x: f32, n: f32, seed: f32) -> vec3f {
  let ax = abs(x); let sd = select(0.0, 1.0, x > 0.0);
  let ph = t * n - ax * 1.1 + sd * 0.5 + seed * 7.0; let c = floor(ph); let f = fract(ph);
  let h = tfh(vec2f(c, seed * 31.0 + sd)); let h2 = tfh(vec2f(c + 9.0, seed * 13.0 + sd));
  let reach = 0.6 + 0.55 * h;
  let cov = select(0.0, 1.0, ax < 0.35 || (ax < reach && f < 0.78 - 0.4 * ax));
  return vec3f(cov, 0.75 + 0.5 * h2 + 0.3 * (f - 0.4) + 0.15 * ax, h);
}
fn barkPlates(y: f32, x: f32, seed: f32) -> f32 {
  let col = floor(x * 3.0 + 0.4 * sin(y * 2.0 + seed)); let fy = y * 1.2 + tfh(vec2f(col, seed)) * 5.0;
  let h = tfh(vec2f(col, floor(fy) + seed));
  let fx = fract(x * 3.0 + 0.4 * sin(y * 2.0 + seed));
  return (0.7 + 0.6 * h) * (0.55 + 0.45 * smoothstep(0.0, 0.3, min(fx, 1.0 - fx))) * (0.7 + 0.3 * smoothstep(0.0, 0.15, fract(fy)));
}
`;
export const CLUSTER = /*wgsl*/ `
fn tfc(p: vec3f) -> vec3f {
  let i = floor(p); let f = fract(p); var best = 9.0; var o = vec3f(0.0);
  for (var k = 0; k < 8; k++) {
    let g = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1)) + floor(f + 0.5) - 1.0;
    let c = i + g; var q = fract(c * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); let h = fract((q.xxy + q.yxx) * q.zyx);
    let d = f - (g + 0.15 + 0.7 * h); let l = dot(d, d);
    if (l < best) { best = l; o = vec3f(fract(h.x * 7.1 + h.z * 3.3), l, d.y); }
  }
  return vec3f(o.x, saturate(1.0 - sqrt(best) * 1.4), o.z);
}
`;
