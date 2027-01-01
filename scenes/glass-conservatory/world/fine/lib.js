export const LIB = /* wgsl */ `
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };
fn detailInit() -> Detail { return Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0); }

fn st_pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn st_u(c: vec2i, seed: u32) -> u32 {
  return st_pcg((bitcast<u32>(c.x) * 0x8da6b343u) ^ st_pcg((bitcast<u32>(c.y) * 0xd8163841u) ^ (seed * 0xcb1ab31fu)));
}
fn st_hash(c: vec2i, seed: u32) -> vec4f {
  let a = st_u(c, seed); let b = st_pcg(a ^ 0x68e31da4u);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn st_h1(c: vec2i, seed: u32) -> f32 { return f32(st_u(c, seed) >> 8u) / 16777216.0; }

fn st_period() -> f32 { return st_J.per; }

fn st_cell(c: vec2i, n: i32) -> vec2i {
  let m = vec2i(max(n, 1)); let w = ((c % m) + m) % m; return select(c, w, n > 0);
}

fn st_cells(size: f32) -> i32 { if (st_J.per <= 0.0) { return 0; } return max(1, i32(round(st_J.per / size))); }
fn st_fit(size: f32) -> f32 { if (st_J.per <= 0.0) { return size; } return st_J.per / f32(st_cells(size)); }

fn st_grad(c: vec2i, seed: u32) -> vec2f { let a = st_h1(c, seed) * 6.2831853; return vec2f(cos(a), sin(a)); }

fn st_gnoise(p: vec2f, n: i32, seed: u32) -> f32 {
  let i = floor(p); let f = p - i; let c = vec2i(i);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(st_grad(st_cell(c, n), seed), f);
  let b = dot(st_grad(st_cell(c + vec2i(1, 0), n), seed), f - vec2f(1.0, 0.0));
  let d = dot(st_grad(st_cell(c + vec2i(0, 1), n), seed), f - vec2f(0.0, 1.0));
  let e = dot(st_grad(st_cell(c + vec2i(1, 1), n), seed), f - vec2f(1.0, 1.0));
  return 1.45 * mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}
fn st_noise(p: vec2f) -> f32 { return st_gnoise(p, 0, 7u); }

fn st_fade(size: f32, texel: f32) -> f32 { return smoothstep(1.0, 3.0, size / texel); }

fn st_fbm(p: vec2f, octaves: i32, texel: f32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var t = texel;
  for (var i = 0; i < octaves; i++) {
    let k = st_fade(1.0, t); if (k <= 0.0) { break; }
    s += a * k * st_gnoise(q, 0, u32(i) + 11u); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 17.3; t *= 2.0; a *= 0.5;
  }
  return s;
}

fn st_mnoise(p: vec2f, size: f32, seed: u32) -> f32 { return st_gnoise(p / st_fit(size), st_cells(size), seed); }
fn st_mfbm(p: vec2f, size: f32, octaves: i32, texel: f32, seed: u32) -> f32 {
  var s = 0.0; var a = 0.5; var z = size;
  for (var i = 0; i < octaves; i++) {
    let k = st_fade(z, texel); if (k <= 0.0) { break; }
    s += a * k * st_mnoise(p, z, seed + u32(i) * 31u); z *= 0.5; a *= 0.5;
  }
  return s;
}

fn st_cover(d: f32, texel: f32) -> f32 { return saturate(0.5 - d / texel); }

fn st_line(d: f32, width: f32, texel: f32) -> f32 {
  let w = max(width, texel); return saturate((0.5 * w - abs(d)) / texel + 0.5) * (width / w);
}
fn st_rank(rank: f32, amount: f32, soft: f32) -> f32 { return 1.0 - smoothstep(amount - soft, amount + soft, rank); }
fn st_rot(a: f32) -> mat2x2f { let c = cos(a); let s = sin(a); return mat2x2f(c, s, -s, c); }
fn st_seg(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  let pa = p - a; let ba = b - a; let h = saturate(dot(pa, ba) / max(dot(ba, ba), 1e-12));
  return vec2f(length(pa - ba * h), h);
}

struct StPt { d: f32, o: vec2f, r: vec4f, id: vec2i };
fn st_pt(p: vec2f, size: f32, jit: f32, seed: u32) -> StPt {
  let n = st_cells(size); let z = st_fit(size); let q = p / z; let c = vec2i(floor(q)); let f = q - floor(q);
  var best = 9.0; var bo = vec2f(0.0); var bc = vec2i(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = vec2i(i, j); let k = st_cell(c + g, n); let h = st_u(k, seed);
      let o = vec2f(g) + 0.5 + (vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0 - 0.5) * jit - f; let d = dot(o, o);
      if (d < best) { best = d; bo = o; bc = k; } } }
  return StPt(sqrt(best) * z, -bo * z, st_hash(bc, seed + 101u), bc);
}

struct StCell { d: f32, e: f32, o: vec2f, r: vec4f, id: vec2i };

fn st_vor(p: vec2f, size: f32, jit: f32, seed: u32) -> StCell {
  let n = st_cells(size); let z = st_fit(size); let q = p / z; let c = vec2i(floor(q)); let f = q - floor(q);
  var best = 9.0; var bo = vec2f(0.0); var bc = vec2i(0); var bg = vec2i(0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = vec2i(i, j); let k = st_cell(c + g, n); let h = st_hash(k, seed);
      let o = vec2f(g) + 0.5 + (h.xy - 0.5) * jit - f; let d = dot(o, o);
      if (d < best) { best = d; bo = o; bc = k; bg = g; } } }
  var e = 9.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = bg + vec2i(i, j); if (i == 0 && j == 0) { continue; }
      let h = st_hash(st_cell(c + g, n), seed); let o = vec2f(g) + 0.5 + (h.xy - 0.5) * jit - f;
      e = min(e, dot(0.5 * (bo + o), normalize(o - bo)));
    }
  }
  return StCell(sqrt(best) * z, e * z, -bo * z, st_hash(bc, seed + 101u), bc);
}
`;
