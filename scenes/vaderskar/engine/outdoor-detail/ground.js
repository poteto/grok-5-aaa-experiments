export const GROUND_WGSL = /* wgsl */ `
struct Detail { alb: f32, edge: f32, height: f32, cavity: f32, cover: f32 };

fn g_h(c: vec2i, s: u32) -> vec4f { return st_hash(c, s); }
fn g_zone(p: vec2f, size: f32, seed: f32) -> f32 {
  let q = p / size + vec2f(seed * 13.17, seed * 7.31);
  return st_noise(q) * 0.8 + st_noise(vec2f(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8) * 2.3 + 3.1) * 0.4;
}
fn g_hold(size: f32, texel: f32) -> f32 { return smoothstep(0.75, 2.0, size / max(texel, 1e-9)); }

struct Cell { d: f32, e: f32, l: vec2f, r: vec4f };
fn g_cell(p: vec2f, size: f32, seed: u32) -> Cell {
  let q = p / size; let fl = floor(q); let i = vec2i(fl); let f = q - fl;
  var d1 = 9.0; var d2 = 9.0; var bl = vec2f(0.0); var br = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let h = g_h(i + o, seed);
      let r = vec2f(o) + 0.1 + 0.8 * h.xy - f; let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; bl = r; br = h; } else if (d < d2) { d2 = d; }
    } }
  d1 = sqrt(d1); d2 = sqrt(d2);
  return Cell(d1 * size, (d2 - d1) * 0.5 * size, -bl * size, vec4f(br.zw, fract(br.x * 7.13 + br.y * 3.71), fract(br.y * 5.31 + br.z * 9.17)));
}
fn g_zig(x: f32, row: i32, seed: u32) -> f32 {
  let i = floor(x); let f = x - i;
  return mix(g_h(vec2i(i32(i), row), seed).x, g_h(vec2i(i32(i) + 1, row), seed).x, f) - 0.5;
}
`;
