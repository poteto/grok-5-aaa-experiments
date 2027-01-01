export const SHORE_N = 512;
export const SHORE_NEAR = 256,
  SHORE_FAR = 1536;

export const SHORE_LOOKUP = /* wgsl */ `
fn shoreTap(p: vec2f, half_: f32, side: f32) -> vec4f {
  let px = 0.5 / ${SHORE_N}.0;
  let q = clamp(p / half_ * 0.5 + 0.5, vec2f(px), vec2f(1.0 - px));
  return textureSampleLevel(shoreT, clp, vec2f(q.x * 0.5 + side, q.y), 0.0);
}
fn shoreAt(p: vec2f) -> vec4f {
  let m = max(abs(p.x), abs(p.y));
  if (m < 200.0) { return shoreTap(p, ${SHORE_NEAR}.0, 0.0); }
  if (m > ${SHORE_FAR - 8}.0) { return vec4f(200.0, 1.0, 0.0, 0.0); }
  let f = shoreTap(p, ${SHORE_FAR}.0, 0.5);
  if (m > 232.0) { return f; }
  return mix(shoreTap(p, ${SHORE_NEAR}.0, 0.0), f, smoothstep(200.0, 232.0, m));
}
`;

export const SHORE_GEN = /* wgsl */ `
// #include common
// #include stacksample
@group(1) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@group(1) @binding(1) var<uniform> cfg: vec4f; //
fn dist(p: vec2f) -> f32 { return clamp(stackFieldAt(p).r, -60.0, 200.0); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let side = g.x / ${SHORE_N}u;
  let wide = side == 1u;
  let ext = select(${SHORE_NEAR}.0, ${SHORE_FAR}.0, wide);
  let sc = select(1.0, 2.5, wide);
  let n = ${SHORE_N}.0;
  let p = ((vec2f(f32(g.x % ${SHORE_N}u), f32(g.y)) + 0.5) / n * 2.0 - 1.0) * ext;
  if (cfg.w < 0.5) { textureStore(dst, g.xy, vec4f(200.0, 1.0, 0.0, 0.0)); return; }
  let d = dist(p);
  let e = 3.0 * sc;
  var gr = vec2f(dist(p + vec2f(e, 0)) - dist(p - vec2f(e, 0)), dist(p + vec2f(0, e)) - dist(p - vec2f(0, e)));
  gr = gr / max(length(gr), 1e-3);
  if (d > 180.0) { textureStore(dst, g.xy, vec4f(d, gr, 0.6)); return; }
  //
  var block = 0.0;
  for (var k = -1; k <= 1; k++) {
    let dir = -(rotate2(f32(k) * 0.4) * cfg.xy);
    var b = 0.0;
    var r = 3.0 * sc;
    for (var i = 1; i < 28; i++) {
      let f = stackFieldAt(p + dir * r);
      if (f.r < 0.5) { b = max(b, smoothstep(1.0, 16.0, f.g) * (1.0 - r / (260.0 * sc))); }
      r = r * 1.1 + 3.0 * sc;
    }
    block += b / 3.0;
  }
  //
  var mass = 0.0;
  for (var i = 0; i < 12; i++) {
    let a = f32(i) * 0.5236;
    let f = stackFieldAt(p + vec2f(cos(a), sin(a)) * 14.0 * sc);
    mass += select(0.0, 1.0, f.r < 2.0 * sc);
  }
  let face = saturate(0.5 - 0.6 * dot(gr, cfg.xy));
  let expo = (1.0 - 0.75 * block) * (0.45 + 0.55 * face) * mix(0.6, 1.0, saturate(mass / 5.0));
  textureStore(dst, g.xy, vec4f(d, gr, expo));
}`;
