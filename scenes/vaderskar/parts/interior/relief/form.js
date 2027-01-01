export const NOISE = /* wgsl */ `
fn rh(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h;
}
fn rh2(c: vec2i, s: u32) -> u32 {
  return rh((bitcast<u32>(c.x) * 1597334677u) ^ rh(bitcast<u32>(c.y) * 3812015801u + s * 2654435769u));
}
fn rr(c: vec2i, s: u32) -> f32 { return f32(rh2(c, s) >> 8u) / 16777216.0; }
fn rr4(c: vec2i, s: u32) -> vec4f {
  let a = rh2(c, s); let b = rh(a ^ 0x68bc21ebu);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn r1(k: i32, s: u32) -> f32 { return rr(vec2i(k, 911), s); }
fn vn(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rr(i, s), rr(i + vec2i(1, 0), s), u.x), mix(rr(i + vec2i(0, 1), s), rr(i + vec2i(1, 1), s), u.x), u.y);
}
fn n1(x: f32, k: i32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x); let u = f * f * (3.0 - 2.0 * f);
  return mix(rr(vec2i(i, k), s), rr(vec2i(i + 1, k), s), u);
}
fn l1(x: f32, k: i32, s: u32) -> f32 {
  let i = i32(floor(x)); return mix(rr(vec2i(i, k), s), rr(vec2i(i + 1, k), s), fract(x));
}
fn fbm(p: vec2f, s: u32) -> f32 {
  return vn(p, s) * 0.55 + vn(p * 2.03 + 7.1, s + 1u) * 0.3 + vn(p * 4.1 + 3.3, s + 2u) * 0.15;
}
fn even(v: f32) -> f32 { return 1.0 / (1.0 + exp(-(v - 0.5) * 9.0)); }
fn hold(w: f32, e: f32) -> f32 { return smoothstep(0.8, 2.2, w / e); }
fn groove(d: f32, w: f32, e: f32) -> f32 {
  let ww = max(w, e * 1.1); let x = saturate(1.0 - abs(d) / ww); return x * x * (3.0 - 2.0 * x) * sqrt(w / ww);
}
fn arris(d: f32, r: f32) -> f32 { let x = saturate(1.0 - d / r); return 1.0 - sqrt(max(1.0 - x * x, 0.0)); }
`;

export const FORM = /* wgsl */ `
struct Form { h: f32, cav: f32 };

fn boardChecks(q: vec2f, w: f32, pitch: f32, wid: f32, dens: f32, e: f32, s: u32) -> vec2f {
  var o = vec2f(0.0); let c0 = i32(floor(q.x / pitch));
  for (var i = -1; i <= 1; i++) {
    let c = c0 + i; let r = rr4(vec2i(c, 5), s); if (r.w > dens) { continue; }
    let L = pitch * (0.2 + 0.35 * r.z); let u = (q.x - (f32(c) + r.x) * pitch) / L; if (abs(u) > 1.0) { continue; }
    let at = w * (0.2 + 0.6 * r.y) + (n1(q.x * 5.0, c, s) - 0.5) * min(0.02, w * 0.15) + (l1(q.x * 60.0, c + 3, s) - 0.5) * wid * 0.8;
    let tp = 1.0 - u * u; let ww = wid * (0.6 + 0.8 * r.z) * tp * (0.75 + 0.5 * n1(q.x * 30.0, c + 5, s));
    let d = q.y - at;
    o.x = max(o.x, groove(d, max(ww, 1e-5), e) * sqrt(tp));
    o.y = max(o.y, (1.0 - smoothstep(0.0, wid * 4.0 + e, abs(d))) * tp);
  }
  return o;
}

fn endSplit(x: f32, y: f32, w: f32, len: f32, wid: f32, e: f32, k: i32, s: u32) -> f32 {
  let r = rr4(vec2i(k, 77), s);
  if (r.w > 0.55) { return 0.0; }
  let L = len * (0.35 + 0.65 * r.x); let u = x / L; if (u > 1.0) { return 0.0; }
  let at = w * (0.25 + 0.5 * r.y) + (n1(x * 9.0, k, s + 3u) - 0.5) * 0.01 + (l1(x * 50.0, k, s + 4u) - 0.5) * 0.002;
  let tp = (1.0 - u) * (1.0 - u * 0.5);
  return groove(y - at, max(wid * tp * (0.6 + 0.8 * r.z), 1e-5), e) * sqrt(tp);
}

fn chips(x: f32, d: f32, k: i32, pitch: f32, size: f32, dens: f32, s: u32) -> f32 {
  let c = i32(floor(x / pitch)); var o = 0.0;
  for (var i = -1; i <= 1; i++) {
    let r = rr4(vec2i(c + i, k), s); if (r.w > dens) { continue; }
    let m = (f32(c + i) + r.x) * pitch; let L = size * (1.5 + 3.0 * r.y); let u = (x - m) / L;
    if (abs(u) > 1.0) { continue; }
    let prof = select(1.0 - u, 1.0 + u * 2.5, u < 0.0);
    let reach = size * (0.4 + 0.8 * r.z) * saturate(prof) * (0.8 + 0.4 * l1(x * 120.0, k, s));
    o = max(o, saturate((reach - d) / (size * 0.35)) * step(1e-5, reach));
  }
  return o;
}
`;
