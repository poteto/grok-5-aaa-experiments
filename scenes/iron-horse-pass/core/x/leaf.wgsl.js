import { knobs, NVEC } from './leaf/params.js';
export const WGSL = knobs(`
@group(0) @binding(30) var<uniform> x_leaf_U: array<vec4f, ${NVEC}>;
fn x_leaf_on() -> bool { return frame.xU[4].x > 0.5; }
fn x_leaf_onF() -> bool { return frame.xU[4].x > 0.5 && frame.xU[4].y > 0.5; }
fn x_leaf_sat(c: vec3f, s: f32) -> vec3f { let y = lum(c); return max(y + (c - y) * s, vec3f(0.0)); }
fn x_leaf_ross(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x); }
fn x_leaf_h(seed: f32, k: f32) -> f32 { return fract(sin(seed * 91.7 + k * 47.3) * 4375.85); }
fn x_leaf_far(p: vec3f) -> f32 { return smoothstep(120.0, 650.0, distance(p, frame.camPos.xyz)) * saturate($recede); }

// 1 for near crowns, which keep more foliage and a little more gold in sunlight.
fn x_leaf_near(p: vec3f) -> f32 { return (1.0 - smoothstep(140.0, 260.0, distance(p, frame.camPos.xyz))) * saturate($near); }

// q: offset from the stem in crown radii. u: height in the crown. h: per-spray random. amt: host scale.
fn x_leaf_keep(q: vec2f, u: f32, seed: f32, h: f32, amt: f32) -> f32 {
  let o = vec3f(x_leaf_h(seed, 1.0), x_leaf_h(seed, 2.0), x_leaf_h(seed, 3.0));
  // gaps lie between branch groups: wider than tall
  let n = noise3(vec3f(q.x * 0.13, u * 0.62, q.y * 0.13) + o);
  let m = noise3(vec3f(q.x * 0.3, u * 1.3, q.y * 0.3) + o.zxy);
  let f = (n.x - 0.514) * 7.5 + (m.y - 0.507) * 4.0;
  let rad = length(q);
  // each tree its own openness; more gaps low down and near the stem
  let own = 0.7 + 0.6 * x_leaf_h(seed, 4.0);
  let cut = (0.62 - 0.4 * u + 0.25 * (1.0 - smoothstep(0.1, 0.6, rad))) * own * $thin * amt;
  let th = -2.2 + 4.4 * cut;
  return smoothstep(th - 0.2, th + 0.2, f + (h - 0.5) * 0.9);
}

// Gold toward muted ochre, each tree its own; farther crowns lose chroma and contrast.
fn x_leaf_tone(c: vec3f, seed: f32, far: f32, ks: f32) -> vec3f { return x_leaf_toneG(c, seed, far, ks, 0.0); }
fn x_leaf_toneG(c: vec3f, seed: f32, far: f32, ks: f32, gold: f32) -> vec3f {
  let v = $vary;
  let h1 = (x_leaf_h(seed, 5.0) - 0.5) * v; let h2 = (x_leaf_h(seed, 6.0) - 0.5) * v; let h3 = (x_leaf_h(seed, 7.0) - 0.5) * v;
  let w = $warm * (1.0 + 1.0 * h2) * (1.0 - 0.35 * gold);
  var o = c * max(vec3f(1.0 + 0.08 * w, 1.0 - 0.04 * w, 1.0 - 0.1 * w), vec3f(0.2));
  o *= lum(c) / max(lum(o), 1e-5);
  o = x_leaf_sat(o, max((0.82 + 0.2 * h3) * (1.0 - 0.1 * far) * $sat * ks * (1.0 + 0.08 * gold), 0.0));
  return o * (0.86 + 0.26 * h1) * (1.0 - 0.15 * far) * $gain * (1.0 + 0.04 * gold);
}
// Pull toward the colour of the air between eye and crown.
fn x_leaf_hazeK(far: f32) -> f32 { return 0.05 * far * $haze; }
fn x_leaf_haze(c: vec3f, far: f32) -> vec3f { return mix(c, vec3f(0.16, 0.17, 0.19), x_leaf_hazeK(far)); }

struct x_leaf_K { d: vec3f, a: vec3f };
// d0, a0: host radiance from sun and sky. ex: exposure inside the branch mass, -1..1. fine: per spray, -1..1.
fn x_leaf_crown(d0: vec3f, a0: vec3f, alb: vec3f, p: vec3f, q: vec2f, V: vec3f, u: f32, ex: f32, fine: f32, seed: f32, sun: f32, gain: f32, ks: f32) -> x_leaf_K {
  let L = frame.sunDir.xyz; let far = x_leaf_far(p);
  let vh = normalize(V.xz + vec2f(1e-4));
  let lat = abs(q.x * vh.y - q.y * vh.x);
  let open = smoothstep(0.2, 0.9, max(lat, length(q) * 0.8) * 0.8 + ex * 0.25 + 0.2 * smoothstep(0.75, 1.0, u));
  let k = $airy * (1.0 - 0.5 * far);
  let det = 1.0 + (0.25 * ex + 0.35 * fine) * $detail * (1.0 - 0.5 * far);
  let g = max(mix(1.0, mix(0.6, 1.15, open), k) * det, 0.25);
  var d = d0 * select(g, 1.0 + (g - 1.0) * 0.35, g > 1.0);
  var a = a0 * max(mix(1.0, mix(0.75, 1.1, open), k) * mix(1.0, det, 0.6), 0.25);
  // transmission only through the thin rim
  let rim = smoothstep(0.65, 1.0, lat + ex * 0.15);
  d += frame.sunE.rgb * alb * vec3f(0.95, 0.88, 0.6) * (rim * rim * (0.02 + 0.35 * x_leaf_ross(-dot(V, L))) * sun * $trans * (1.0 - far));
  // highlights do not glow
  let y = lum(d) / (0.45 * $cap);
  d *= inverseSqrt(1.0 + y * y) * 1.15;
  d = x_leaf_toneG(d, seed, far, ks, x_leaf_near(p)) * gain; a = x_leaf_tone(a, seed, far, ks) * gain;
  let hk = x_leaf_hazeK(far);
  return x_leaf_K(d * (1.0 - hk), x_leaf_haze(a, far));
}
`);
