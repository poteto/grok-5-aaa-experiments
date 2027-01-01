export const WIND_WGSL = `
fn frHash(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }
fn frNoise(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(frHash(i), frHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
// outward travel in metres for full slack
fn frWindH(p: vec3f, d: vec3f, flow: vec3f, jolt: f32, gain: f32, t: f32, seed: f32) -> f32 {
  let U = length(flow); let k = U * U / (30.0 + U * U) * 1.6;
  let along = -p.x + p.z * 0.6;
  // gusts carried aft along the car
  let g = frNoise(t * 0.9 - along * 0.22 + seed * 7.0) * 0.65 + frNoise(t * 2.3 - along * 0.5 + seed * 3.0 + 11.0) * 0.35;
  let gust = 0.25 + 1.1 * smoothstep(0.25, 0.8, g);
  let lee = clamp(0.75 + 0.25 * dot(d, flow / max(U, 0.1)) * 2.0, 0.35, 1.2);
  let ph = seed * 6.28 + p.y * 1.7;
  let slow = sin(t * 5.2 - along * 2.1 + ph + 1.5 * g);
  let fast = sin(t * 11.5 - along * 6.0 + p.y * 3.0 + ph * 1.3 + 2.0 * g) * 0.6 + sin(t * 16.3 - along * 8.7 - p.y * 4.1 + ph) * 0.4;
  return (0.03 * gust + 0.035 * slow * gust + 0.018 * fast * (0.4 + gust)) * k * lee * min(gain, 1.5) + jolt * 0.01;
}
struct FrW { d: vec3f, n: vec3f };
fn frWind(p: vec3f, n: vec3f, col: vec4f, m: vec4u, veh: u32, w: u32, t: f32, full: bool) -> FrW {
  let o = veh * 18u + 12u + w * 3u; let A = vraw[o]; let B = vraw[o + 1u]; let G = vraw[o + 2u].w;
  let s = min(col.a, 0.3) * 0.9; let dir = normalize(vec3f(col.r * 2.0 - 1.0, 0.12, col.g * 2.0 - 1.0)); let seed = f32(m.w) * 0.37;
  let h0 = frWindH(p, dir, A.xyz, B.z, G, t, seed) * s;
  var r = FrW(dir * h0, n);
  if (full && s > 0.01) {
    let ta = normalize(cross(vec3f(0, 1, 0), dir)); let e = 0.1;
    let h1 = frWindH(p + ta * e, dir, A.xyz, B.z, G, t, seed) * s; let h2 = frWindH(p + vec3f(0, e, 0), dir, A.xyz, B.z, G, t, seed) * s;
    let sg = select(1.0, -1.0, m.y == 8u);
    r.n = normalize(n - (ta * (h1 - h0) + vec3f(0, h2 - h0, 0)) / e * sg);
  }
  return r;
}
`;
