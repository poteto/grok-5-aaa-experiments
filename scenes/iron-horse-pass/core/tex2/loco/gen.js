//
//
//
//
export const N = 1024,
  TILE = 1.6; //

export const GEN = /* wgsl */ `
struct Job { y0: u32, n: u32, a: u32, b: u32 };
@group(0) @binding(0) var<uniform> J: Job;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
fn rnd(c: vec2i, per: vec2i, s: u32) -> f32 {
  let w = vec2u(((c % per) + per) % per);
  var v = (w.x * 1597334677u) ^ (w.y * 3812015801u) ^ (s * 2654435769u);
  v = (v ^ (v >> 16u)) * 2246822519u; v = (v ^ (v >> 13u)) * 3266489917u; v ^= v >> 16u;
  return f32(v >> 8u) / 8388608.0 - 1.0;
}
fn vn(p: vec2f, per: vec2i, s: u32) -> f32 {
  let q = p * vec2f(per); let i = vec2i(floor(q)); let f = q - floor(q); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i, per, s), rnd(i + vec2i(1, 0), per, s), u.x), mix(rnd(i + vec2i(0, 1), per, s), rnd(i + vec2i(1, 1), per, s), u.x), u.y);
}
// Parallel strokes along u, each row broken into lengths.
fn rows(p: vec2f, n: i32, segs: i32, tx: f32, s: u32) -> f32 {
  let w = saturate(1.5 - tx * f32(n) * 1.5);
  if (w <= 0.0) { return 0.0; }
  let y = p.y * f32(n); let r = i32(floor(y));
  let x = p.x * f32(segs) + rnd(vec2i(r, 0), vec2i(n, 1), s) * f32(segs);
  let i = i32(floor(x)); let per = vec2i(segs, n);
  let v = mix(rnd(vec2i(i, r), per, s + 1u), rnd(vec2i(i + 1, r), per, s + 1u), smoothstep(0.55, 1.0, fract(x)));
  let e = clamp(tx * f32(n), 0.05, 0.5);
  return v * w * mix(0.6, 1.0, smoothstep(0.0, e + 0.2, min(fract(y), 1.0 - fract(y))));
}
// Narrow streaks running down v, each in its own column with a firm head and a fading tail.
fn runs(p: vec2f, n: i32, m: i32, tx: f32, s: u32) -> f32 {
  let x = p.x * f32(n); let cx = i32(floor(x));
  let y = p.y * f32(m) + rnd(vec2i(cx, 0), vec2i(n, 1), s) * 3.0;
  let c = vec2i(cx, i32(floor(y))); let per = vec2i(n, m);
  let h = rnd(c, per, s + 1u) * 0.5 + 0.5; let h2 = rnd(c, per, s + 2u) * 0.5 + 0.5;
  let t = fract(y) / (0.45 + 0.55 * h2);
  let w = (0.14 + 0.2 * h) * (1.0 - 0.55 * saturate(t)); let e = max(w, tx * f32(n) * 0.6);
  let d = (fract(x) - 0.5 - (h2 - 0.5) * 0.3) / e;
  return exp(-d * d) * (w / e) * sqrt(saturate(1.0 - t)) * smoothstep(0.0, 0.04, t) * step(0.25, h) * (0.5 + 0.5 * fract(h * 7.3));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let at = vec2u(g.x, g.y + J.y0);
  if (at.y >= J.n || at.x >= J.n) { return; }
  let tx = 1.0 / f32(J.n); let p = (vec2f(at) + 0.5) * tx;
  let broad = vn(p, vec2i(3, 6), 1u) * 1.1 + vn(p, vec2i(6, 12), 2u) * 0.6 + vn(p, vec2i(12, 24), 3u) * 0.25 * saturate(1.5 - tx * 36.0);
  let pass1 = rows(p, 24, 3, tx, 10u) * 0.7 + rows(p, 64, 5, tx, 12u) * 0.5;
  let grp = 0.35 + 0.65 * saturate(0.5 + rows(p, 40, 4, tx, 14u));
  let fine = (rows(p, 256, 6, tx, 16u) * 0.6 + rows(p, 512, 8, tx, 18u) * 0.6) * grp;
  let run = max(runs(p, 40, 3, tx, 20u), runs(p, 96, 5, tx, 30u) * 0.6);
  textureStore(dst, at, saturate(vec4f(vec3f(broad, pass1, fine) * 0.5 + 0.50196, run)));
}`;
