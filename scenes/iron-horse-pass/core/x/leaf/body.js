//
//
//
//
//
//
import { knobs } from './params.js';

export const BODY = knobs(/*wgsl*/ `
fn x_leaf_body() -> bool { return $body > 0.5; }
// Apparent height of a tree in pixels of a 1080-line frame.
fn x_leaf_px(p: vec3f, H: f32) -> f32 { return H * 1080.0 * max(frame.xU[4].z, 0.3) / max(distance(p + vec3f(0.0, 0.5 * H, 0.0), frame.camPos.xyz), 1.0); }
fn x_leaf_big(p: vec3f, H: f32) -> f32 { return smoothstep(55.0, 130.0, x_leaf_px(p, H) * $bSize); }
// The largest crowns in frame open less: a gap there reads as a missing limb.
fn x_leaf_huge(p: vec3f, H: f32) -> f32 { return 1.0 - $bHuge * smoothstep(250.0, 600.0, x_leaf_px(p, H)); }
fn x_leaf_bfar(p: vec3f) -> f32 { return smoothstep(120.0, 650.0, distance(p, frame.camPos.xyz)) * saturate($recede) * $bFar; }

// q: offset from the stem in crown radii. u: height in the crown. h: per spray. big: x_leaf_big.
// amt: openness of this tree. Returns a scale for the spray's area.
fn x_leaf_bkeep(q: vec2f, u: f32, seed: f32, h: f32, big: f32, amt: f32, fill: f32) -> f32 {
  let rad = length(q);
  // small crowns close into one form, filling from the core outward
  let core = 1.0 - smoothstep(0.3, 1.0, rad);
  let tip = 1.0 - 0.6 * smoothstep(0.8, 1.0, u);
  let full = (1.0 + (0.08 + 0.25 * core) * $close * (1.0 - big) * tip + 0.1 * core * $fill * fill * big);
  if (big <= 0.0 || amt <= 0.0) { return full; }
  let o = vec3f(x_leaf_h(seed, 1.0), x_leaf_h(seed, 2.0), x_leaf_h(seed, 3.0));
  // pockets between branch groups, narrower than the crown so none severs it
  let n = noise3(vec3f(q.x * 0.2, u * 0.85, q.y * 0.2) + o);
  let m = noise3(vec3f(q.x * 0.3, u * 1.3, q.y * 0.3) + o.zxy);
  let f = (n.x - 0.514) * 7.5 + (m.y - 0.507) * 4.0;
  let own = min((0.65 + 0.7 * x_leaf_h(seed, 4.0)) * amt, 1.4);
  // share of sprays opened here: few at the top, more low down
  let top = 1.0 - smoothstep(0.55, 0.95, u);
  var cut = (0.55 - 0.32 * u) * top * $notch;
  // the skirt opens around the stem and shows some trunk
  let sk = 0.1 + 0.14 * fract(o.z * 7.31 + o.x);
  cut += 0.55 * $skirt * (1.0 - smoothstep(sk * 0.3, sk + 0.1, u)) * (1.0 - 0.5 * smoothstep(0.3, 0.9, rad));
  // each tree slims its outer edge by its own amount
  cut += 0.45 * $bRag * smoothstep(0.55, 1.1, rad) * (0.3 + 0.7 * fract(o.y * 5.17 + o.z)) * (1.0 - smoothstep(0.8, 1.0, u));
  cut = min(cut * own, 0.75);
  let th = -2.6 + 4.6 * cut + 0.6 * smoothstep(0.0, 0.15, cut);
  let keep = smoothstep(th - 0.3, th + 0.3, f + (h - 0.5) * 1.0);
  // pockets stay feathery: some sprays survive inside them
  return full * mix(1.0, max(keep, 0.5 * step(0.85, h)), big);
}

// Muted gold-ochre. gold lifts the sunlit side a little.
fn x_leaf_btone(c: vec3f, seed: f32, far: f32, ks: f32, gold: f32) -> vec3f {
  let v = $vary;
  let h1 = (x_leaf_h(seed, 5.0) - 0.5) * v; let h2 = (x_leaf_h(seed, 6.0) - 0.5) * v; let h3 = (x_leaf_h(seed, 7.0) - 0.5) * v;
  let gl = gold * $gold;
  let w = $warm * $bWarm * (1.0 + $bHue * h2) * (1.0 - 0.3 * gl);
  var o = c * max(vec3f(1.0 + 0.08 * w, 1.0 - 0.04 * w, 1.0 - 0.1 * w), vec3f(0.2));
  o *= lum(c) / max(lum(o), 1e-5);
  o = x_leaf_sat(o, max(($bSat + 0.16 * h3) * (1.0 - $bFarSat * far) * $sat * ks * (1.0 + 0.05 * gl), 0.0));
  return o * (0.97 + 0.2 * h1) * (1.0 - $bFarVal * far) * ($gain / 1.1) * $bGain;
}
fn x_leaf_bhaze(far: f32) -> f32 { return 0.05 * far * $haze; }

// Direction across the crown toward its lit side, turned toward the view plane as the hosts do.
fn x_leaf_side(q: vec2f, V: vec3f) -> f32 {
  let lh = normalize(frame.sunDir.xz + vec2f(1e-4)); let vh = normalize(V.xz + vec2f(1e-4));
  let rt = vec2f(-vh.y, vh.x);
  let acr = rt * clamp(dot(lh, rt) * 2.5, -1.0, 1.0) + vh * dot(lh, vh) * 0.4;
  return dot(q, acr);
}
// d0, a0: host radiance. ex: exposure in the branch mass -1..1. fine: per-spray deviation the host applied, -1..1.
fn x_leaf_bcrown(d0: vec3f, a0: vec3f, alb: vec3f, p: vec3f, q: vec2f, V: vec3f, u: f32, ex: f32, fine: f32, seed: f32, sun: f32, big: f32, gain: f32, ks: f32) -> x_leaf_K {
  let far = x_leaf_bfar(p);
  let side = smoothstep(-0.75, 0.65, x_leaf_side(q, V) * 1.2 + (u - 0.5) * 0.35 + ex * 0.15);
  // small crowns trade spray-to-spray contrast for one readable turn from light to shade
  let calm = $calm * (1.0 - big);
  let fm = $form * mix(1.25, 1.0, big);
  let lay = 1.0 + 0.16 * ex * big * $bGrain;
  let g = max(1.0 + (mix(0.82, 1.08, side) - 1.0) * fm, 0.3) * lay / max(1.0 + 0.45 * fine * calm, 0.5);
  var d = d0 * g;
  var a = a0 * max(1.0 + (mix(0.9, 1.1, side) - 1.0) * fm, 0.3) * mix(1.0, lay, 0.7) * $bAmb / max(1.0 + 0.25 * fine * calm, 0.6);
  let y = lum(d) / (0.45 * $bCap);
  d *= inverseSqrt(1.0 + y * y) * 1.1;
  // light that has crossed the needles fills the shaded side, warmer and deeper than the lit face
  let lift = $bLift * (1.0 - side) * saturate(sun * 1.5);
  a += frame.sunE.rgb * alb * (0.03 * lift) * (1.0 - 0.5 * far);
  let ws = $bShade * (1.0 - side);
  let tint = vec3f(1.0 + 0.1 * ws, 1.0 - 0.05 * ws, 1.0 - 0.15 * ws);
  d = x_leaf_btone(d * tint, seed, far, ks * (1.0 + 0.06 * ws), side) * gain; a = x_leaf_btone(a * mix(vec3f(1.0), vec3f(1.1, 0.95, 0.85), saturate($bShade)) , seed, far, ks * (1.0 + 0.06 * $bShade), 0.0) * gain;
  let hk = x_leaf_bhaze(far);
  return x_leaf_K(d * (1.0 - hk), mix(a, vec3f(0.16, 0.17, 0.19), hk));
}
`);
