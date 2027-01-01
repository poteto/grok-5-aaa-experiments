export const FORM = /* wgsl */ `
fn fh(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn fr(x: u32) -> f32 { return f32(fh(x) & 0xffffu) / 65535.0; }
fn fr3(x: u32) -> vec3f { let a = fh(x); let b = fh(a); return vec3f(f32(a & 1023u), f32((a >> 10u) & 1023u), f32(b & 1023u)) / 1023.0; }
fn hc3(c: vec3i) -> f32 { return fr((u32(c.x + 4096) * 73856093u) ^ (u32(c.y + 4096) * 19349663u) ^ (u32(c.z + 4096) * 83492791u)); }
fn n3(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hc3(i), hc3(i + vec3i(1, 0, 0)), w.x), mix(hc3(i + vec3i(0, 1, 0)), hc3(i + vec3i(1, 1, 0)), w.x), w.y),
             mix(mix(hc3(i + vec3i(0, 0, 1)), hc3(i + vec3i(1, 0, 1)), w.x), mix(hc3(i + vec3i(0, 1, 1)), hc3(i + vec3i(1, 1, 1)), w.x), w.y), w.z) * 2.0 - 1.0; }
//
fn nw(s: f32, t: f32, n: i32, seed: u32) -> f32 { let x = s * f32(n); let i = i32(floor(x)); let j = i32(floor(t)); let f = vec2f(fract(x), fract(t)); let w = f * f * (3.0 - 2.0 * f);
  let a = u32(((i % n) + n) % n); let b = u32((((i + 1) % n) + n) % n); let c = u32(j + 512) * 977u + seed * 7919u; let d = c + 977u;
  return mix(mix(fr(a + c), fr(b + c), w.x), mix(fr(a + d), fr(b + d), w.x), w.y) * 2.0 - 1.0; }
fn gs(x: f32) -> f32 { return exp(-x * x); }
fn wd(x: f32) -> f32 { return x - round(x); }
const TAU = 6.2831853;
var<private> PH: f32;

//
//
fn chilli(s: f32, t: f32, R: f32, seed: u32, lobes: f32) -> vec2f {
  let r = fr3(seed * 3u + 1u); let r2 = fr3(seed * 5u + 2u);
  let age = mix(0.45, 1.25, r.x * r.x * 0.5 + r.x * 0.5);
  let k = clamp(R / 6.5, 0.3, 1.3);
  let body = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.8, 1.0, t));
  let nl = select(3.0, 4.0, r.y > 0.6);
  let tw = s + (nw(s, t * 2.5, 3, seed) * 0.035) + t * (r.z - 0.5) * 0.18;
  let x = tw * nl + r2.x * 3.0; let f = fract(x);
  let d = min(f, 1.0 - f);
  //
  let along = (mix(1.0, 0.5, smoothstep(0.15, 0.55, t)) + 0.2 * smoothstep(0.6, 0.85, t)) * (0.75 + 0.45 * nw(s, t * 3.0, 3, seed + 11u));
  let furrow = gs(d / 0.13);
  var h = (0.9 * sqrt(sin(f * 3.14159)) - 0.55 - 0.6 * furrow) * along * lobes * age;
  var cav = furrow * along * lobes * 0.8;
  //
  for (var i = 0u; i < 2u; i++) { let q = fr3(seed * 11u + i * 17u + 5u);
    let ds = wd(s - q.x) * TAU * 6.5; let dt = (t - mix(0.25, 0.7, q.y)) * 80.0;
    let e = length(vec2f(ds / mix(3.5, 6.0, q.z), dt / mix(8.0, 16.0, q.x)));
    let dent = (1.0 - smoothstep(0.2, 1.1, e)) * step(0.25, q.z + 0.3 * (1.0 - f32(i)));
    h -= dent * 0.9 * age; cav += dent * 0.15; }
  //
  for (var i = 0u; i < 7u; i++) { let q = fr3(seed * 13u + i * 29u + 9u);
    let tip = i >= 4u; let y = select(t, 1.0 - t, tip) * 80.0;
    let y0 = mix(2.0, 8.0, q.y); let L = mix(16.0, 36.0, q.z); let a = (y - y0) / L;
    if (a > 0.0 && a < 1.0) { let env = smoothstep(0.0, 0.25, a) * (1.0 - a);
      let c = (f32(i) + q.x) / select(4.0, 3.0, tip) + 0.04 * sin(a * 3.0 + q.x * 6.0);
      let ds = wd(s - c) * TAU * 6.5; let cr = gs(ds / 1.1) * env;
      h -= cr * 0.9 * age; h += gs((abs(ds) - 2.2) / 1.2) * env * 0.25; cav += cr * 0.7; } }
  //
  h += nw(s, t * 4.0, 6, seed + 3u) * 0.3;
  return vec2f(h * k * body, clamp(cav, 0.0, 1.0) * body);
}

//
fn stem(s: f32, v: f32, seed: u32) -> vec2f {
  if (v < 0.3005) {
    let e = 1.0 - clamp(v / 0.3, 0.0, 1.0);
    let x = s * 5.0 + PH; let f = fract(x); let d = min(f, 1.0 - f) * 2.0; //
    let body = 0.5 + 0.5 * cos(d * 3.14159);
    let rib = gs(d / 0.3);
    let collar = gs((e - 0.1) / 0.2);
    //
    let round_ = select(sin(d * 3.14159) * 0.45, 0.0, PH > 1.5) * smoothstep(0.4, 1.0, e);
    let h = (body - 0.4) * 0.45 * smoothstep(0.15, 0.8, e) + rib * 0.2 * e + collar * 0.3 + round_;
    return vec2f(h, clamp((1.0 - body) * smoothstep(0.3, 0.9, e) * 0.7 + gs((e - 0.36) / 0.12) * 0.25, 0.0, 1.0));
  }
  let rib = cos((s * 5.0 + v * 0.8) * TAU);
  let k = smoothstep(0.3, 0.4, v);
  return vec2f((rib * 0.12 + nw(s, v * 8.0, 2, seed) * 0.12) * k, max(-rib, 0.0) * 0.3 * k);
}

//
fn egg(p: vec3f, t: f32, seed: u32) -> vec2f {
  let o = fr3(seed * 7u + 3u) * 40.0;
  return vec2f(n3(p / 24.0 + o) * 0.5, 0.0);
}

//
fn cane(x: f32, s: f32, w: f32, kind: u32, ph: f32, seed: u32) -> vec2f {
  let c = s * 2.0 - 1.0;
  let prof = sqrt(max(1.0 - c * c, 0.0));
  var h = ((1.0 - c * c) - 0.6) * w * 0.12; var cav = (1.0 - smoothstep(0.2, 0.7, prof)) * 0.6;
  let r = fr3(seed + 21u);
  if (kind == 0u) {
    //
    let u = cos(ph * TAU); h += u * 0.35; cav += smoothstep(0.1, 1.0, -u) * 0.3;
    //
    let sp = gs((c - (r.x - 0.5)) / 0.16) * smoothstep(0.0, 0.5, n3(vec3f(x / 25.0, r.y * 9.0, 1.0))) * step(0.4, r.z);
    h -= sp * 0.5; cav += sp * 0.6;
  }
  if (kind == 1u) {
    //
    let u = s * 5.0 + 0.25; let b = fract(u); let bp = sin(b * 3.14159);
    let bi = u32(floor(u));
    //
    let rough = n3(vec3f(x / 22.0, f32(bi) * 3.1, 7.0));
    let nick = smoothstep(0.35, 0.6, n3(vec3f(x / 14.0, f32(bi) * 5.3, 11.0))) * gs((b - 0.5) / 0.22);
    h = (pow(bp, 0.7) - 0.68) * 1.6 + ((fr(bi + 40u) - 0.5) * 0.6 + rough * 0.6) * bp - nick * 0.5;
    cav = (1.0 - smoothstep(0.0, 0.6, bp)) * 0.9 + nick * 0.6;
  }
  if (kind < 2u) {
    //
    let nx = (fract(x / 85.0 + r.y + floor(s * 5.0) * 0.37 * f32(kind)) - 0.5) * 85.0; let col = gs(nx / 1.6);
    h += col * 0.6; cav += gs((abs(nx) - 2.8) / 1.3) * 0.4;
    h += n3(vec3f(x / 30.0, c * 1.5, r.z * 20.0)) * 0.15;
  }
  return vec2f(h, clamp(cav, 0.0, 1.0));
}

`;
