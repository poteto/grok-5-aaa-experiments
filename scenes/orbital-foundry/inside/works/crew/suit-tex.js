export const TEX = /* wgsl */ `
fn sd_h(p: vec2f) -> f32 { var q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn sd_n(p: vec2f) -> f32 { let i = floor(p); let u = fract(p); let w = u * u * (3.0 - 2.0 * u);
  return mix(mix(sd_h(i), sd_h(i + vec2f(1, 0)), w.x), mix(sd_h(i + vec2f(0, 1)), sd_h(i + 1.0), w.x), w.y); }
fn sd_vis(s: f32, f: f32) -> f32 { return 1.0 - smoothstep(0.22, 0.55, f / s); }
//                                                                                 
fn sdx_detail(uv: vec2f, t: f32, lay: u32) -> vec4f {
  let a = sd_n(uv / vec2f(0.004, 0.024)) - 0.5; let b = sd_n(uv / vec2f(0.024, 0.004) + 9.0) - 0.5;
  let emb = lay == 2u;
  var o = vec4f(a * 0.08, b * 0.08, (a + b) * select(0.045, 0.3, emb), 0.0) * sd_vis(0.005, t);
  if (lay == 0u) {
    //                                                                       
    let R = 0.01; let w = max(0.0006, t * 0.8); let k = 0.0006 / w;
    let nz = sd_n(uv * 24.0);
    let rd = (fract((uv + vec2f(nz - 0.5, a) * 0.006) / R + 0.5) - 0.5) * R;
    let z = clamp(rd / w, vec2f(-1), vec2f(1)); let h = 1.0 - z * z;
    let ten = smoothstep(0.2, 0.9, fract(nz * 1.7 + 0.3)) * 1.1 * sd_vis(R * 0.6, t);
    o += vec4f(-z * step(abs(rd), vec2f(w)) * 0.3 * sqrt(k), (max(h.x, h.y) * k - 0.16) * -0.07, 0.0) * ten;
  }
  let P = select(select(0.001, 0.0015, lay >= 4u), 0.00067, emb);
  let v1 = sd_vis(P * 1.6, t);
  if (v1 > 0.0) {
    let q = select(uv, vec2f(uv.x + uv.y, uv.x - uv.y), lay == 4u) / P;
    let c = floor(q); let u = fract(q) * 2.0 - 1.0;
    let warp = !emb && fract((c.x + c.y) * select(0.5, 0.25, lay == 5u)) < 0.5;
    let ac = select(u.y, u.x, warp); let al = select(u.x, u.y, warp);
    let ya = select(ac, fract(ac + 1.0) * 2.0 - 1.0, lay == 0u || lay == 5u);
    let hh = (0.6 * (1.0 - ya * ya) + 0.4 * (1.0 - ac * ac)) * (1.0 - 0.4 * al * al * f32(!emb));
    let ga = -(ya * 0.5 + ac * 0.2);
    let yr = sd_h(vec2f(select(c.y, c.x, warp), f32(warp))) - 0.5;
    let mean = select(0.56, 0.67, emb);
    o += vec4f(select(vec2f(yr * 0.1, ga), vec2f(ga, yr * 0.1), warp), (hh - mean) * select(0.25, 0.6, emb) + yr * select(0.05, 0.2, emb), (mean - hh) * 0.4) * v1;
  }
  return o;
}
//                                                  
fn sdx_stitch(uv: vec2f, t: f32, pitch: f32) -> vec4f {
  let s = uv.x / pitch; let u = fract(s) - 0.5;
  let e = saturate(1.0 - u * u * 5.2); let rad = 0.00025 + 0.0002 * e;
  let th = saturate((rad - abs(uv.y)) / t + 0.5) * saturate(e * 8.0);
  let z = clamp(uv.y / rad, -1.0, 1.0);
  let hl = vec2f((0.5 - abs(u)) * pitch, uv.y);
  return vec4f(vec2f(-u * 0.7 + cos((uv.x / 0.00075 + z * 0.45) * 6.2832) * 0.3 * sd_vis(0.0007, t), -z * 0.7) * th, th, exp(-dot(hl, hl) * 1.25e6) * (1.0 - th) * 0.6);
}
`;
