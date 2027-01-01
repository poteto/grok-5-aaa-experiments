//
//
//
//
export const WIND_VEC4S = 62;
export const PHYSICS_WGSL = /* wgsl */ `
const PH_MODES: u32 = 24u;
// Mean wind speed at height h above ground.
fn phMeanWind(h: f32) -> f32 {
  let a = phWindTexel(0u); let b = phWindTexel(1u);
  return a.z * log((clamp(h, 0.3, 120.0) + b.x) / b.x) / log((b.y + b.x) / b.x);
}
// Ambient air velocity at world position p, h metres above ground.
fn phWind(p: vec3f, h: f32, t: f32) -> vec3f {
  let a = phWindTexel(0u); var f = vec3f(a.x, 0.0, a.y);
  for (var i = 0u; i < PH_MODES; i++) {
    let k = phWindTexel(14u + 2u * i); let v = phWindTexel(15u + 2u * i);
    let ph = k.x * p.x + k.y * p.z - k.z * t + k.w; let c = cos(ph);
    f += vec3f(v.x * c, v.z * sin(ph), v.y * c);
  }
  return f * phMeanWind(h);
}
fn phPlantFreq(kind: u32, height: f32) -> f32 {
  let h = max(height, 0.1);
  switch kind {
    case 0u: { return clamp(0.0948 + 3.4317 / (0.65 * h), 0.15, 2.0); }
    case 1u: { return clamp(2.2 / sqrt(h), 0.8, 4.0); }
    case 2u: { return clamp(1.4 / sqrt(h), 1.0, 5.0); }
    default: { return clamp(2.55 * pow(h, -0.59), 0.6, 6.0); }
  }
}
fn phBend(k1: vec4f, lim: f32, u: f32) -> f32 { return lim * tanh(min(k1.y / lim * pow(max(u, 0.0) / k1.z, k1.w), 10.0)); }
// Steady response of a damped plant oscillator to the ambient wind.
// Returns horizontal tip displacement (xy) and tip velocity (zw) in metres. 24 sines: run once per plant where you can.
fn phSway(kind: u32, xz: vec2f, height: f32, freq: f32, exposure: f32, t: f32) -> vec4f {
  let d = phWindTexel(0u).xy; let k0 = phWindTexel(2u + 3u * kind); let k1 = phWindTexel(3u + 3u * kind); let lim = phWindTexel(4u + 3u * kind).x;
  let u = k0.w * exposure; if (u < 0.05) { return vec4f(0.0); }
  var g = k0.xyz;
  if (exposure != 1.0) { let e = 0.05 * u + 0.01; let lo = max(u - e, 0.0); g.x = phBend(k1, lim, u); g.y = (phBend(k1, lim, u + e) - phBend(k1, lim, lo)) / (u + e - lo); g.z = g.x / u; }
  let n = vec2f(-d.y, d.x); let w0 = 6.2831853 * freq; let w2 = w0 * w0;
  var p = d * g.x * height; var v = vec2f(0.0);
  for (var i = 0u; i < PH_MODES; i++) {
    let k = phWindTexel(14u + 2u * i); let m = phWindTexel(15u + 2u * i).xy;
    let f = (d * dot(m, d) * g.y + n * dot(m, n) * g.z) * (u * height);
    let A = w2 - k.z * k.z; let B = 2.0 * k1.x * w0 * k.z; let s = w2 / (A * A + B * B);
    let ph = k.z * t - (dot(k.xy, xz) + k.w); let c = cos(ph); let sn = sin(ph);
    p += f * ((A * c + B * sn) * s); v -= f * ((A * sn - B * c) * s * k.z);
  }
  return vec4f(p, v);
}
// Offset of a point at fraction x (0 root .. 1 tip) along a plant of length L whose tip moved by tip.
// Conifer stems bend mostly near the top; grass bends along its length. Arc length is kept.
fn phBendOffset(kind: u32, tip: vec2f, L: f32, x: f32) -> vec3f {
  let e = select(1.6, 2.6, kind == 0u);
  let w = pow(clamp(x, 0.0, 1.0), e);
  let d = tip * w; let l = max(L * x, 1e-3); let q = min(dot(d, d) / (l * l), 0.8);
  return vec3f(d.x, -l * q * e * e / (2.0 * (2.0 * e - 1.0)), d.y);
}
// Deck motion at arc length s: (dy, lateral +right, twist, shake). info = (s0, ds, count).
fn phDeck(info: vec3f, s: f32) -> vec4f {
  let f = (s - info.x) / info.y; if (f <= 0.0 || f >= info.z - 1.0) { return vec4f(0.0); }
  let i = u32(f); return mix(phDeckTexel(i), phDeckTexel(i + 1u), f - f32(i));
}
// World offset of a trestle point. lateral = offset from the centreline (+right); depthFrac = 1 at the deck, 0 at the foundation.
fn phDeckOffset(deck: vec4f, right: vec3f, lateral: f32, depthFrac: f32) -> vec3f {
  return (vec3f(0.0, deck.x - deck.z * clamp(lateral, -3.0, 3.0), 0.0) + right * deck.y) * depthFrac;
}
`;
