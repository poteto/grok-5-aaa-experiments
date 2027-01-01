export const LARCHW = /*wgsl*/ `
fn ltH(p: vec2f, k: f32) -> f32 { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973) + k * 0.137); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn ltTurn(p: vec2f, k: f32, g: f32, v: f32, hi: f32, lo: f32, bl: f32) -> vec4f {
  let ph = saturate(g + (ltH(p, 1.0) - 0.5) * 0.3);
  let straw = 1.0 - abs(ph * 2.0 - 1.0);
  let val = (0.98 + 0.22 * v + 0.16 * straw - 0.16 * (ph - 0.5)) * (0.93 + 0.14 * ltH(p, 2.0));
  let b = bl * (0.7 + 0.8 * straw + 0.3 * saturate(1.0 - ph * 2.0) + 0.15 * (ltH(p, 3.0) - 0.5));
  return vec4f(mix(hi, lo, ph) + 0.06, mix(1.0, val, k), b, k);
}
fn ltGrade(c: vec3f, t: vec4f, sh: f32, hl: f32, hi: f32) -> vec3f {
  let y = lum(c); if (y < 1e-6) { return c; }
  let r = max(c.r, 1e-6);
  let gs = clamp(0.6 * (c.g / r / 0.5 - 1.0), -0.12, 0.12);
  var g = t.x * (1.0 + 0.02 * sh) * (1.0 + select(gs, gs * 0.5, gs > 0.0));
  let cap = max(hi - 0.03, 0.05); if (g > cap) { g = cap + (g - cap) * 0.4; }
  let b = t.z * (1.0 - hl) * clamp(1.0 + 0.4 * (c.b / r / 0.16 - 1.0), 0.8, 1.25);
  var o = vec3f(1.0, g, b); o *= y / lum(o);
  return o;
}
fn ltKeep(q: vec2f, u: f32, p: vec2f, h: f32, amt: f32) -> f32 {
  if (amt <= 0.0) { return 1.0; }
  let o = vec3f(ltH(p, 4.0), ltH(p, 5.0), ltH(p, 6.0));
  let n = noise3(vec3f(q.x * 0.14, u * 0.8, q.y * 0.14) + o);
  let m = noise3(vec3f(q.x * 0.3, u * 1.5, q.y * 0.3) + o.zxy);
  let f = (n.x - 0.514) * 7.5 + (m.y - 0.507) * 4.0 + (h - 0.5) * 1.0;
  let own = (0.65 + 0.7 * ltH(p, 7.0)) * amt;
  var cut = (0.5 - 0.34 * u) * (1.0 - smoothstep(0.65, 0.95, u));
  cut += 0.22 * (1.0 - smoothstep(0.1, 0.5, length(q))) * (1.0 - smoothstep(0.2, 0.6, u));
  cut = min(cut * own, 0.7);
  let th = -2.6 + 4.6 * cut + 0.6 * smoothstep(0.0, 0.15, cut);
  return max(smoothstep(th - 0.2, th + 0.2, f), 0.5 * step(0.88, fract(h * 7.7)));
}
`;
