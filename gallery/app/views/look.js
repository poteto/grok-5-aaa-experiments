export const HASH = `
fn vm_hash(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn vm_tint(v: u32) -> vec3f {
  let h = vm_hash(v);
  let a = f32(h & 1023u) / 1023.0;
  let k = fract(vec3f(a) + vec3f(0.0, 0.6667, 0.3333)) * 6.0 - 3.0;
  let c = clamp(abs(k) - 1.0, vec3f(0.0), vec3f(1.0));
  let s = 0.45 + 0.4 * f32((h >> 10u) & 255u) / 255.0;
  let l = 0.55 + 0.45 * f32((h >> 18u) & 255u) / 255.0;
  return mix(vec3f(1.0), c, s) * l;
}
fn vm_ramp(t: f32) -> vec3f {
  var s = array<vec3f, 6>(vec3f(0.91, 0.271, 0.173), vec3f(0.961, 0.604, 0.137), vec3f(0.91, 0.835, 0.227), vec3f(0.361, 0.769, 0.416), vec3f(0.184, 0.624, 0.847), vec3f(0.357, 0.357, 0.839));
  let x = clamp(t, 0.0, 1.0) * 5.0; let i = min(i32(x), 4);
  return mix(s[i], s[i + 1], x - f32(i));
}
`;

export const FULL = `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const LOOK =
  FULL +
  `
struct U {
  size: vec4f,    // target w, h, output w, h
  lens: vec4f,    // tan x, tan y, near, far
  right: vec4f,   // w: focus distance
  up: vec4f,
  back: vec4f,
  opt: vec4f,     // exposure, tonemap, 0, 0
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var zt: texture_2d<f32>;
@group(0) @binding(2) var ct: texture_2d<f32>;
@group(0) @binding(3) var pt: texture_2d<f32>;

fn lim(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(u.size.xy) - 1); }
fn Z(p: vec2i) -> f32 { return textureLoad(zt, lim(p), 0).x; }
fn C(p: vec2i) -> vec4f { return textureLoad(ct, lim(p), 0); }
fn P(p: vec2i, z: f32) -> vec3f {
  let n = (vec2f(p) + 0.5) / u.size.xy * 2.0 - 1.0;
  return vec3f(n.x * u.lens.x * z, -n.y * u.lens.y * z, -z);
}
fn Q(c: vec3f) -> vec2f {
  let n = c.xy / (max(-c.z, 1e-6) * u.lens.xy);
  return vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5) * u.size.xy;
}
fn side(p: vec2i, d: vec2i, z: f32) -> vec3f {
  let a = Z(p + d); let b = Z(p - d);
  let a2 = Z(p + 2 * d); let b2 = Z(p - 2 * d);
  let ea = select(1e30, abs(2.0 * a - a2 - z), a > 0.0);
  let eb = select(1e30, abs(2.0 * b - b2 - z), b > 0.0);
  let c = P(p, z);
  if (ea > 1e29 && eb > 1e29) { return P(p + d, z) - c; }
  if (ea <= eb) { return P(p + d, a) - c; }
  return c - P(p - d, b);
}
// Faces the camera, whichever way the triangle was wound.
fn N(p: vec2i, z: f32) -> vec3f {
  let n = cross(side(p, vec2i(1, 0), z), side(p, vec2i(0, -1), z));
  let l = length(n);
  if (!(l > 0.0)) { return vec3f(0.0, 0.0, 1.0); }
  let m = n / l;
  return select(m, -m, dot(m, P(p, z)) > 0.0);
}
fn world(n: vec3f) -> vec3f { return u.right.xyz * n.x + u.up.xyz * n.y + u.back.xyz * n.z; }
fn view(n: vec3f) -> vec3f { return vec3f(dot(u.right.xyz, n), dot(u.up.xyz, n), dot(u.back.xyz, n)); }
fn at(f: vec4f) -> vec2i { return lim(vec2i(f.xy / u.size.zw * u.size.xy)); }
fn ign(f: vec2f) -> f32 { return fract(52.9829189 * fract(dot(f, vec2f(0.06711056, 0.00583715)))); }
fn enc(c: vec3f) -> vec3f { return pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)); }
fn film(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }
fn far(z: f32) -> f32 { return clamp(log(max(z, 1e-6) / u.lens.z) / log(u.lens.w / u.lens.z), 0.0, 1.0); }
fn bg(f: vec4f) -> vec3f { let t = f.y / u.size.w; return mix(vec3f(0.105, 0.11, 0.12), vec3f(0.06, 0.062, 0.068), t); }

// Key light from the upper left, held in the world above the horizon.
fn keyDir() -> vec3f {
  var r = vec3f(u.right.x, 0.0, u.right.z);
  var b = vec3f(u.back.x, 0.0, u.back.z);
  if (dot(b, b) < 1e-3) { b = -vec3f(u.up.x, 0.0, u.up.z); }
  return normalize(view(normalize(r) * -0.85 + vec3f(0.0, 0.6, 0.0) + normalize(b) * 0.5));
}
fn pxw(z: f32) -> f32 { return 2.0 * u.lens.y * z / u.size.y; }

fn ao(p: vec2i, z: f32, n: vec3f, j: f32) -> f32 {
  let c = P(p, z);
  let r = u.size.y * 0.07;
  let wr = r * pxw(z);
  var o = 0.0;
  for (var i = 0; i < 16; i++) {
    let t = (f32(i) + j) / 16.0;
    let a = j * 6.2832 + f32(i) * 2.39996;
    let q = p + vec2i(vec2f(cos(a), sin(a)) * (r * t * t + 1.5));
    let zq = Z(q);
    if (zq > 0.0) {
      let v = P(q, zq) - c;
      let d = length(v);
      o += max(dot(n, v / max(d, 1e-9)) - 0.1, 0.0) * (1.0 - smoothstep(wr * 0.5, wr * 1.5, d));
    }
  }
  return clamp(1.0 - o / 16.0 * 3.2, 0.0, 1.0);
}
fn shadow(p: vec2i, z: f32, n: vec3f, L: vec3f, j: f32) -> f32 {
  let w = pxw(z);
  let c = P(p, z) + n * w * 2.0;
  let len = w * u.size.y * 0.12;
  var s = 1.0;
  for (var i = 0; i < 14; i++) {
    let t = (f32(i) + j) / 14.0;
    let q = c + L * (len * t * t + w * 2.0);
    let sp = Q(q);
    if (any(sp < vec2f(0.0)) || any(sp >= u.size.xy)) { break; }
    let zq = Z(vec2i(sp));
    let dz = -q.z - zq;
    if (zq > 0.0 && dz > w * 1.5 && dz < len * 0.5) { s = min(s, t * t); }
  }
  return s;
}
fn preSize() -> vec2f { return max(floor(u.size.zw * 0.5), vec2f(1.0)); }

@fragment fn pre(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = lim(vec2i(f.xy / preSize() * u.size.xy));
  let z = Z(p);
  if (z <= 0.0) { return vec4f(1.0, 1.0, 0.0, 0.0); }
  let n = N(p, z);
  let j = ign(f.xy);
  return vec4f(ao(p, z, n, j), shadow(p, z, n, keyDir(), fract(j + 0.37)), log2(z), 1.0);
}
fn occ(f: vec4f, z: f32) -> vec2f {
  let s = preSize();
  let c = vec2i(f.xy / u.size.zw * s);
  let lz = log2(z);
  var acc = vec2f(0.0); var ws = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let v = textureLoad(pt, clamp(c + vec2i(x, y), vec2i(0), vec2i(s) - 1), 0);
    let w = v.w * exp(-abs(v.z - lz) * 30.0) * (1.0 - 0.12 * f32(abs(x) + abs(y)));
    acc += v.xy * w; ws += w;
  } }
  return select(vec2f(0.8, 1.0), acc / max(ws, 1e-5), ws > 1e-3);
}
fn lit(p: vec2i, z: f32, n: vec3f, o: vec2f) -> vec3f {
  let L = keyDir();
  let w = world(n);
  let v = normalize(-P(p, z));
  let k = pow(clamp(dot(n, L) * 0.9 + 0.1, 0.0, 1.0), 1.2) * mix(0.2, 1.0, o.y);
  let sky = 0.5 + 0.5 * w.y;
  let amb = mix(vec3f(0.05, 0.045, 0.042), vec3f(0.13, 0.145, 0.175), sky) * o.x * o.x;
  let fillL = max(dot(n, normalize(vec3f(0.5, 0.2, 0.85))), 0.0) * 0.2 * o.x;
  let rim = pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.10 * o.x;
  let h = normalize(L + v);
  let sp = pow(max(dot(n, h), 0.0), 24.0) * 0.06 * o.y;
  return amb + vec3f(1.0, 0.95, 0.88) * (k * 0.8 + sp) + vec3f(0.8, 0.88, 1.0) * (fillL + rim);
}
fn shade(p: vec2i, z: f32, n: vec3f) -> f32 {
  let k = max(dot(n, keyDir()), 0.0);
  let sky = 0.5 + 0.5 * world(n).y;
  return 0.22 + 0.25 * sky + 0.65 * k;
}
fn heat(t: f32) -> vec3f {
  var s = array<vec3f, 6>(vec3f(0.063, 0.102, 0.29), vec3f(0.122, 0.435, 0.816), vec3f(0.184, 0.749, 0.561), vec3f(0.949, 0.82, 0.227), vec3f(0.941, 0.392, 0.165), vec3f(1.0, 0.945, 0.878));
  let x = clamp(t, 0.0, 1.0) * 5.0;
  let i = min(i32(x), 4);
  return mix(s[i], s[i + 1], x - f32(i));
}
fn edge(p: vec2i, z: f32, k: f32) -> f32 {
  var e = 0.0;
  let st = max(i32(u.size.x / u.size.z), 1);
  for (var i = 0; i < 4; i++) {
    let d = vec2i(select(0, 1 - 2 * (i & 1), i < 2), select(0, 1 - 2 * (i & 1), i >= 2)) * st;
    let q = Z(p + d);
    if (q <= 0.0) { e = 1.0; } else { e = max(e, smoothstep(k, k * 2.0, q / z - 1.0)); }
  }
  return e;
}

@fragment fn clay(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = at(f); let z = Z(p);
  let back = mix(vec3f(0.17, 0.175, 0.185), vec3f(0.085, 0.087, 0.092), f.y / u.size.w);
  if (z <= 0.0) { return vec4f(back, 1.0); }
  let n = N(p, z);
  let away = smoothstep(0.4, 3.5, log2(max(z / u.right.w, 1e-3)));
  let c = enc(film(vec3f(0.62, 0.60, 0.57) * lit(p, z, n, occ(f, z)) * mix(1.15, 0.6, away)));
  return vec4f(mix(c, back, away * 0.3), 1.0);
}
@fragment fn normals(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = at(f); let z = Z(p);
  if (z <= 0.0) { return vec4f(bg(f), 1.0); }
  return vec4f(N(p, z) * 0.5 + 0.5, 1.0);
}
@fragment fn depth(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = at(f); let z = Z(p);
  if (z <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return vec4f(vec3f(0.06 + 0.92 * (1.0 - far(z))), 1.0);
}
@fragment fn parts(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = at(f); let z = Z(p);
  if (z <= 0.0) { return vec4f(bg(f), 1.0); }
  let n = N(p, z);
  let c = C(p).rgb;
  let g = mix(vec3f(dot(c, vec3f(0.333))), c, 0.7);
  let l = lit(p, z, n, occ(f, z));
  return vec4f(enc(film(g * g * l * 1.6)) * (1.0 - 0.5 * edge(p, z, 0.05)), 1.0);
}

fn cover(f: vec4f) -> f32 {
  let sc = u.size.xy / u.size.zw;
  let c = f.xy * sc;
  if (sc.x < 1.4) { return C(vec2i(c)).x; }
  let b = vec2i(floor(c - 0.5));
  return 0.25 * (C(b).x + C(b + vec2i(1, 0)).x + C(b + vec2i(0, 1)).x + C(b + vec2i(1, 1)).x);
}
@fragment fn dens(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = lim(vec2i(f.xy / preSize() * u.size.xy));
  let sc = max(u.size.x / u.size.z, 1.0);
  let j = ign(f.xy) * 6.2832;
  var d = 0.0;
  for (var i = 0; i < 16; i++) {
    let a = j + f32(i) * 2.39996;
    let r = sqrt((f32(i) + 0.5) / 16.0) * 7.0 * sc;
    d += C(p + vec2i(round(vec2f(cos(a), sin(a)) * r))).x;
  }
  return vec4f(clamp(d / 16.0 * sc, 0.0, 1.5), 0.0, 0.0, 1.0);
}
@fragment fn wireframe(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = at(f); let z = Z(p);
  let s = preSize();
  let c = vec2i(f.xy / u.size.zw * s);
  var dn = 0.0;
  for (var i = 0; i < 5; i++) {
    var o = array<vec2i, 5>(vec2i(0, 0), vec2i(2, 1), vec2i(-2, -1), vec2i(1, -2), vec2i(-1, 2));
    dn += textureLoad(pt, clamp(c + o[i], vec2i(0), vec2i(s) - 1), 0).x;
  }
  dn /= 5.0;
  let e = cover(f);
  let crowd = smoothstep(0.3, 0.8, dn);
  let base = vec3f(0.028, 0.032, 0.04);
  let thick = clamp(e * mix(1.8, 1.0, crowd), 0.0, 1.0);
  if (z <= 0.0) { return vec4f(base + vec3f(0.6, 0.78, 0.95) * thick * mix(0.85, 0.3, crowd), 1.0); }
  let n = N(p, z);
  let l = clamp(shade(p, z, n), 0.0, 1.2);
  // Edges stay crisp around what the camera looks at and recede behind it.
  let away = smoothstep(0.5, 3.2, log2(max(z / u.right.w, 1e-3)));
  let fill = base + vec3f(0.12, 0.14, 0.17) * l * (1.0 + 0.5 * crowd) * (1.0 - 0.4 * away);
  let ink = mix(vec3f(0.82, 0.93, 1.0), vec3f(0.40, 0.55, 0.82), away) * (0.62 + 0.5 * l);
  let k = thick * mix(1.0, mix(0.42, 0.22, away), crowd) * mix(1.0, 0.5, away);
  let rim = edge(p, z, mix(0.08, 0.2, crowd)) * mix(0.55, 0.25, away) * mix(1.0, 0.6, crowd);
  return vec4f(mix(fill, ink, max(k, rim)), 1.0);
}
@fragment fn overdraw(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let c = C(at(f)).x;
  if (c < 0.5) { return vec4f(0.02, 0.02, 0.03, 1.0); }
  return vec4f(heat(0.08 + log2(c) / 5.0 * 0.92), 1.0);
}
@fragment fn value(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = at(f); let z = Z(p);
  let c = C(p);
  if (z <= 0.0) { return vec4f(bg(f), 1.0); }
  var o = max(c.rgb, vec3f(0.0)) * u.opt.x;
  if (u.opt.y > 2.5) {
    let g = select(o, o * o, u.opt.y > 3.5);
    o = enc(film(g * lit(p, z, N(p, z), occ(f, z)) * 1.6));
  } else if (u.opt.y > 1.5) { o = enc(film(o)); } else if (u.opt.y > 0.5) { o = enc(o); }
  return vec4f(o, 1.0);
}
`;

export const RANGE = `
@group(0) @binding(0) var zt: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> o: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let s = vec2f(textureDimensions(zt));
  let i = g.x;
  let q = (vec2f(f32(i % 64u), f32(i / 64u)) + 0.5) / vec2f(64.0, 36.0);
  o[i] = textureLoad(zt, vec2i(q * s), 0).x;
}`;

export const EDGES = `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> k: vec4u;   // first index, triangles, 16 bit, out offset
fn ix(i: u32) -> u32 {
  if (k.z == 1u) { let w = src[i >> 1u]; return (w >> ((i & 1u) * 16u)) & 0xffffu; }
  return src[i];
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) n: vec3u) {
  let t = g.x + g.y * n.x * 64u;
  if (t >= k.y) { return; }
  let i = k.x + t * 3u;
  let a = ix(i); let b = ix(i + 1u); let c = ix(i + 2u);
  let o = k.w + t * 6u;
  dst[o] = a; dst[o + 1u] = b; dst[o + 2u] = b; dst[o + 3u] = c; dst[o + 4u] = c; dst[o + 5u] = a;
}`;

export const ARGS = `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<storage, read> tab: array<vec4u>;   // in, out, indexed, 0
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= arrayLength(&tab)) { return; }
  let k = tab[g.x];
  if (k.w == 0u) { return; }
  let i = k.x; let o = k.y;
  dst[o] = min(src[i] / 3u, k.w) * 6u; dst[o + 1u] = src[i + 1u];
  if (k.z == 1u) { dst[o + 2u] = (src[i + 2u] / 3u) * 6u; dst[o + 3u] = src[i + 3u]; dst[o + 4u] = src[i + 4u]; }
  else { dst[o + 2u] = 0u; dst[o + 3u] = src[i + 2u]; dst[o + 4u] = src[i + 3u]; }
}`;

export const SPAN = `
struct E { a: u32, b: u32, c: u32, d: u32, e: u32, f: u32, g: u32, h: u32 };
// a: first index or args offset, b: count, c: instances, d: base vertex, e: first instance, f: flags (1 indirect, 2 16 bit, 4 has source), g: index base, h: source length in indices
@group(0) @binding(0) var<storage, read> tab: array<E>;
@group(0) @binding(1) var<storage, read> args: array<u32>;
@group(0) @binding(2) var<storage, read_write> sp: array<u32>;   // 8 per entry: first, tris, at, 0 ...
@group(0) @binding(3) var<storage, read_write> ind: array<u32>;
@group(0) @binding(4) var<uniform> k: vec4u;   // entries, capacity
@compute @workgroup_size(1) fn main() {
  var at = 0u;
  for (var i = 0u; i < k.x; i++) {
    let e = tab[i];
    var first = e.a; var n = e.b; var inst = e.c; var bv = e.d; var fi = e.e;
    if ((e.f & 1u) == 0u) {
      // Placed beforehand: c holds where its edges go.
      sp[i * 4u] = first + e.g; sp[i * 4u + 1u] = n / 3u; sp[i * 4u + 2u] = e.c; sp[i * 4u + 3u] = e.f;
      continue;
    }
    if ((e.f & 1u) != 0u) { n = args[e.a]; inst = args[e.a + 1u]; first = args[e.a + 2u]; bv = args[e.a + 3u]; fi = args[e.a + 4u]; }
    first += e.g;
    var t = n / 3u;
    if (inst == 0u || first >= e.h) { t = 0u; }
    t = min(t, (e.h - min(first, e.h)) / 3u);
    t = min(t, k.y - at);
    sp[i * 4u] = first; sp[i * 4u + 1u] = t; sp[i * 4u + 2u] = k.z + at; sp[i * 4u + 3u] = e.f;
    let o = i * 5u;
    ind[o] = t * 6u; ind[o + 1u] = inst; ind[o + 2u] = (k.z + at) * 6u; ind[o + 3u] = bv; ind[o + 4u] = fi;
    at += t;
  }
}`;
export const FILL = `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<storage, read> sp: array<vec4u>;
@group(0) @binding(3) var<uniform> k: vec4u;   // first entry, entries
fn ix(i: u32, h: bool) -> u32 {
  if (h) { let w = src[i >> 1u]; return (w >> ((i & 1u) * 16u)) & 0xffffu; }
  return src[i];
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) l: u32, @builtin(num_workgroups) nw: vec3u) {
  let per = nw.x / k.y;
  let j = w.x / max(per, 1u);
  if (j >= k.y) { return; }
  let s = sp[k.x + j];
  let h = (s.w & 2u) != 0u;
  for (var t = (w.x % per) * 64u + l; t < s.y; t += per * 64u) {
    let i = s.x + t * 3u;
    let a = ix(i, h); let b = ix(i + 1u, h); let c = ix(i + 2u, h);
    let o = (s.z + t) * 6u;
    dst[o] = a; dst[o + 1u] = b; dst[o + 2u] = b; dst[o + 3u] = c; dst[o + 4u] = c; dst[o + 5u] = a;
  }
}`;
