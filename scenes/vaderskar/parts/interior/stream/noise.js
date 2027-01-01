export const NOISE = /* wgsl */ `
fn hu(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h;
}
fn h2u(c: vec2i, s: u32) -> u32 {
  return hu((bitcast<u32>(c.x) * 1597334677u) ^ hu(bitcast<u32>(c.y) * 3812015801u + s * 2654435769u));
}
fn hf(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn rnd(c: vec2i, s: u32) -> f32 { return hf(h2u(c, s)); }
fn rnd4(c: vec2i, s: u32) -> vec4f {
  let a = h2u(c, s); let b = hu(a ^ 0x68bc21ebu);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn vn(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i, s), rnd(i + vec2i(1, 0), s), u.x), mix(rnd(i + vec2i(0, 1), s), rnd(i + vec2i(1, 1), s), u.x), u.y);
}
fn n1(x: f32, k: i32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  return mix(rnd(vec2i(i, k), s), rnd(vec2i(i + 1, k), s), u);
}
fn l1(x: f32, k: i32, s: u32) -> f32 {
  let i = i32(floor(x)); return mix(rnd(vec2i(i, k), s), rnd(vec2i(i + 1, k), s), fract(x));
}
fn fbm(p: vec2f, s: u32) -> f32 {
  return vn(p, s) * 0.55 + vn(p * 2.03 + 7.1, s + 1u) * 0.3 + vn(p * 4.1 + 3.3, s + 2u) * 0.15;
}
fn even(v: f32) -> f32 { let x = (v - 0.5) * 9.0; return 1.0 / (1.0 + exp(-x)); }
fn keep(w: f32, t: f32) -> f32 { return smoothstep(0.7, 2.5, w / t); }
fn band(d: f32, w: f32, t: f32) -> f32 {
  let e = max(w, t * 0.6); return (1.0 - smoothstep(e - t * 0.6, e + t * 0.6, abs(d))) * saturate(w / e);
}
fn fill(d: f32, t: f32) -> f32 { return 1.0 - smoothstep(-t * 0.7, t * 0.7, d); }
fn rot(p: vec2f, a: f32) -> vec2f {
  let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

struct Hit { v: f32, r: f32, u: f32, side: f32, d: f32 };

fn strokes(p: vec2f, cell: vec2f, len: f32, wid: f32, ang: f32, dens: f32, jag: f32, t: f32, s: u32) -> Hit {
  var h = Hit(0.0, 0.0, 0.0, 0.0, 1.0);
  if (dens <= 0.001) { return h; }
  let i = vec2i(floor(p / cell));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let r = rnd4(c, s);
      if (r.w >= dens) { continue; }
      let o = (vec2f(c) + r.xy) * cell;
      if (abs(p.x - o.x) > len * 1.05 || abs(p.y - o.y) > len * (0.2 + ang) + wid * 4.0 + t) { continue; }
      var q = rot(p - o, (r.z - 0.5) * 2.0 * ang);
      if (abs(q.x) > len || abs(q.y) > len * 0.2 + wid * 4.0 + t) { continue; }
      let r2 = rnd4(c, s + 101u);
      let L = len * (0.35 + 0.65 * r2.x); let u = q.x / L;
      if (abs(u) > 1.0) { continue; }
      var off = (r2.z - 0.5) * L * 0.12 * (u * u - 0.4);
      if (jag > 0.0) { off += (l1(q.x / (L * 0.18) + r2.w * 50.0, c.y, s + 7u) - 0.5) * jag; }
      let tp = 1.0 - u * u;
      let w = wid * (0.5 + r2.y) * sqrt(tp) * (0.6 + 0.4 * tp);
      let d = q.y - off;
      let v = band(d, max(w, 1e-7), t);
      if (v > h.v) { h = Hit(v, r2.w, u, d / max(w, 1e-6), abs(d) - w); }
    } }
  return h;
}

fn fibres(p: vec2f, pitch: f32, len: f32, t: f32, s: u32) -> f32 {
  let k = keep(pitch * 1.2, t);
  if (k <= 0.0) { return 0.0; }
  let y = p.y / pitch; let row = i32(floor(y)); let fy = fract(y);
  var acc = 0.0;
  for (var j = 0; j < 2; j++) {
    let rr = row + j - 1 + i32(step(0.5, fy));
    let wgt = 1.0 - abs(y - (f32(rr) + 0.5));
    let ph = rnd(vec2i(rr, 0), s) * 10.0;
    let x = p.x / (len * (0.6 + 0.8 * rnd(vec2i(rr, 1), s))) + ph;
    acc += wgt * (n1(x, rr, s + 3u) - 0.5);
  }
  return acc * 2.6 * k;
}

fn dents(p: vec2f, cell: f32, rad: f32, stretch: f32, dens: f32, t: f32, s: u32) -> Hit {
  var h = Hit(0.0, 0.0, 0.0, 0.0, 1.0);
  if (dens <= 0.001) { return h; }
  let i = vec2i(floor(p / cell));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let r = rnd4(c, s);
      if (r.w >= dens) { continue; }
      let R = rad * (0.35 + 0.65 * r.z * r.z + 0.2 * r.z);
      var q = p - (vec2f(c) + r.xy) * cell;
      if (dot(q, q) > R * R * stretch * stretch * 2.0) { continue; }
      let r2 = rnd4(c, s + 55u);
      q = rot(q, (r2.x - 0.5) * 1.2); q.x /= mix(1.0, stretch, r2.y);
      let a = atan2(q.y, q.x);
      let wob = 1.0 + 0.18 * sin(a * 3.0 + r2.z * 6.3) + 0.1 * sin(a * 5.0 + r2.w * 6.3);
      let d = length(q) / (R * wob);
      let v = 1.0 - smoothstep(0.55, 1.0 + t / R, d);
      if (v > h.v) {
        h = Hit(v * (1.0 - 0.5 * d * d), r2.w, d, smoothstep(0.8, 1.05, d) * (1.0 - smoothstep(1.05, 1.4, d)), (d - 1.0) * R);
      }
    } }
  return h;
}

fn vn2(p: vec2f, s: u32) -> f32 { return 0.5 * (vn(p, s) + vn(rot(p, 0.7) * 1.13 + 17.0, s + 9u)); }
fn fbm4(p: vec2f, s: u32) -> f32 {
  var a = 0.5; var v = 0.0; var q = p;
  for (var i = 0u; i < 4u; i++) { v += a * vn(q, s + i); q = rot(q, 0.6) * 2.07 + 5.3; a *= 0.5; }
  return v / 0.9375;
}
fn sat1(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn hue(c: vec3f) -> vec3f { return c / max(luma(c), 1e-3); }

fn lv(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p);
  let a = rnd(i, s); let b = rnd(i + vec2i(1, 0), s); let c = rnd(i + vec2i(0, 1), s); let d = rnd(i + vec2i(1, 1), s);
  if (f.x + f.y < 1.0) { return a + (b - a) * f.x + (c - a) * f.y; }
  return d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);
}
`;
