export const HELPERS_WGSL = /* wgsl */ `
const st_TAU: f32 = 6.2831853;

fn st_u3(v0: vec3u) -> vec3u {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
fn st_u1(x: u32) -> u32 {
  var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v;
}
fn st_hash(c: vec2i, seed: u32) -> vec4f {
  let a = st_u3(vec3u(bitcast<vec2u>(c), seed * 2654435769u + 1013u));
  return vec4f(vec4u(a, st_u1(a.x ^ (a.z >> 7u))) >> vec4u(8u)) * (1.0 / 16777216.0);
}
fn st_rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }

fn st_fade(size: f32, texel: f32) -> f32 { return smoothstep(1.0, 3.0, size / max(texel, 1e-12)); }
fn st_cover(d: f32, texel: f32) -> f32 { return saturate(0.5 - d / max(texel, 1e-12)); }
fn st_line(d: f32, width: f32, texel: f32) -> f32 {
  let t = max(texel, 1e-12); let h = 0.5 * width;
  return saturate((min(d + 0.5 * t, h) - max(d - 0.5 * t, -h)) / t);
}
fn st_lines(x: f32, period: f32, width: f32, texel: f32) -> f32 {
  let duty = saturate(width / period); let t = max(texel, 1e-12) / period;
  let a = x / period + 0.5 * duty - 0.5 * t; let b = a + t;
  let ia = floor(a) * duty + min(fract(a), duty); let ib = floor(b) * duty + min(fract(b), duty);
  return select(saturate((ib - ia) / t), duty, t > 8.0);
}
fn st_keep(value: f32, mean: f32, size: f32, texel: f32) -> f32 { return mix(mean, value, st_fade(size, texel)); }
fn st_lost(slope: f32, size: f32, texel: f32) -> f32 {
  let k = 1.0 - st_fade(size, texel); return 0.5 * slope * slope * k;
}

fn st_rank(rank: f32, amount: f32, soft: f32) -> f32 {
  let s = max(soft, 1e-5);
  return saturate((saturate(amount) * (1.0 + s) - rank) / s);
}
fn st_rankF(rank: f32, amount: f32, soft: f32, size: f32, texel: f32) -> f32 {
  return mix(saturate(amount), st_rank(rank, amount, soft), st_fade(size, texel));
}

fn st_grad(c: vec2i) -> vec2f {
  let h = st_u3(vec3u(bitcast<vec2u>(c), 7u)); let g = vec2f(h.xy >> vec2u(8u)) * (2.0 / 16777216.0) - 1.0;
  return g * inverseSqrt(max(dot(g, g), 1e-4));
}
fn st_noise(p: vec2f) -> f32 {
  let fl = floor(p); let i = vec2i(fl); let f = p - fl; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(st_grad(i), f); let b = dot(st_grad(i + vec2i(1, 0)), f - vec2f(1.0, 0.0));
  let c = dot(st_grad(i + vec2i(0, 1)), f - vec2f(0.0, 1.0));
  let d = dot(st_grad(i + vec2i(1, 1)), f - vec2f(1.0, 1.0));
  return 1.41 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn st_vnoise(p: vec2f, seed: u32) -> f32 {
  let fl = floor(p); let i = vec2i(fl); let f = p - fl; let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(st_hash(i, seed).x, st_hash(i + vec2i(1, 0), seed).x, u.x), mix(st_hash(i + vec2i(0, 1), seed).x, st_hash(i + vec2i(1, 1), seed).x, u.x), u.y);
}
fn st_fbm(p: vec2f, octaves: i32, texel: f32) -> f32 {
  var q = p; var a = 0.5; var s = 0.0; var t = texel;
  for (var i = 0; i < octaves; i++) {
    let w = st_fade(0.5, t);
    if (w <= 0.0) { break; }
    s += a * w * st_noise(q);
    q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + vec2f(17.3, 5.1); a *= 0.5; t *= 2.0;
  }
  return s;
}
fn st_warp(p: vec2f, amount: f32, texel: f32) -> vec2f {
  return p + amount * vec2f(st_fbm(p + vec2f(3.7, 1.3), 3, texel), st_fbm(p + vec2f(-8.1, 6.9), 3, texel));
}

fn st_uniform(n: f32) -> f32 { return 1.0 / (1.0 + exp(-n * 9.8)); }

struct StCell { d: f32, edge: f32, local: vec2f, id: vec2i, rnd: vec4f };
fn st_cells(p: vec2f, size: f32, jitter: f32, seed: u32) -> StCell {
  let q = p / size; let fl = floor(q); let i = vec2i(fl); let f = q - fl;
  var best = 9.0; var bo = vec2i(0); var br = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let r = vec2f(o) + 0.5 + (st_hash(i + o, seed).xy - 0.5) * jitter - f; let d = dot(r, r);
      if (d < best) { best = d; bo = o; br = r; }
    } }
  var e = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = bo + vec2i(x, y);
      if (x != 0 || y != 0) {
        let r = vec2f(o) + 0.5 + (st_hash(i + o, seed).xy - 0.5) * jitter - f; let n = r - br;
        e = min(e, dot(0.5 * (r + br), n) * inverseSqrt(max(dot(n, n), 1e-8)));
      }
    } }
  return StCell(sqrt(best) * size, e * size, -br * size, i + bo, st_hash(i + bo, seed + 7919u));
}

struct StElem { local: vec2f, center: vec2f, rnd: vec4f, id: vec2i };
fn st_elem(p: vec2f, cell: f32, k: i32, seed: u32) -> StElem {
  let n = vec2i(floor(p / cell - 0.5)) + vec2i(k & 1, k >> 1u);
  let h = st_hash(n, seed); let c = (vec2f(n) + h.xy) * cell;
  let r = st_hash(n, seed + 104729u);
  return StElem(st_rot(h.z * st_TAU) * (p - c), c, r, n);
}
struct StBlob { cover: f32, height: f32, rnd: vec4f, local: vec2f };
fn st_scatter(p: vec2f, cell: f32, radius: f32, density: f32, aspect: f32, seed: u32, texel: f32) -> StBlob {
  let rmax = min(radius, cell * 0.5);
  let mean = min(1.0, density * 3.14159 * rmax * rmax * 0.66 / max(aspect, 1.0) / (cell * cell));
  let w = st_fade(rmax * 1.6, texel);
  var o = StBlob(mean, mean * 0.6, vec4f(0.5), vec2f(0.0));
  if (w <= 0.0) { return o; }
  var cov = 0.0; var hgt = 0.0; var rnd = vec4f(0.5); var loc = vec2f(0.0); var top = -1.0;
  for (var k = 0; k < 4; k++) {
    let e = st_elem(p, cell, k, seed);
    if (e.rnd.x >= density) { continue; }
    let r = rmax * (0.6 + 0.4 * e.rnd.y);
    let ax = vec2f(r, r / max(aspect, 1.0));
    let l = e.local / ax; let len = length(l);
    let c = st_cover((len - 1.0) * ax.y, texel);
    let h = sqrt(saturate(1.0 - len * len)) * (0.6 + 0.4 * e.rnd.z);
    cov = max(cov, c);
    if (c > 0.0 && h > top) { top = h; hgt = h; rnd = e.rnd; loc = l; }
  }
  o.cover = mix(mean, cov, w); o.height = mix(mean * 0.6, hgt * cov, w); o.rnd = mix(vec4f(0.5), rnd, w); o.local = loc;
  return o;
}

fn st_stroke(p: vec2f, a: vec2f, b: vec2f, w0: f32, w1: f32) -> vec2f {
  let ab = b - a; let t = saturate(dot(p - a, ab) / max(dot(ab, ab), 1e-20));
  return vec2f(length(p - a - ab * t) - 0.5 * mix(w0, w1, t), t);
}
fn st_taper(p: vec2f, a: vec2f, b: vec2f, width: f32, bend: f32, texel: f32) -> f32 {
  let ab = b - a; let L = max(length(ab), 1e-9); let dir = ab / L; let nrm = vec2f(-dir.y, dir.x);
  let r = p - a; let t = dot(r, dir) / L;
  if (t <= 0.0 || t >= 1.0) { return 0.0; }
  let s = 4.0 * t * (1.0 - t);
  let off = dot(r, nrm) - bend * L * s;
  return st_line(off, width * sqrt(s), texel);
}
fn st_scratches(p: vec2f, cell: f32, len: f32, width: f32, angle: f32, spread: f32, density: f32, seed: u32, texel: f32) -> f32 {
  let L = min(len, cell);
  let mean = min(1.0, density * L * 0.75 * width * 0.78 / (cell * cell));
  let w = st_fade(cell * 0.5, texel);
  if (w <= 0.0) { return mean; }
  var s = 0.0;
  let base = vec2i(floor(p / cell - 0.5));
  for (var k = 0; k < 4; k++) {
    let n = base + vec2i(k & 1, k >> 1u); let h = st_hash(n, seed);
    if (h.w >= density) { continue; }
    let g = st_hash(n, seed + 31u);
    let c = (vec2f(n) + h.xy) * cell; let a = angle + (h.z - 0.5) * spread;
    let d = vec2f(cos(a), sin(a)) * L * (0.25 + 0.25 * g.x);
    s = max(s, st_taper(p, c - d, c + d, width * (0.5 + g.y), (g.z - 0.5) * 0.15, texel) * (0.5 + 0.5 * g.w));
  }
  return mix(mean * 0.6, s, w);
}
`;
