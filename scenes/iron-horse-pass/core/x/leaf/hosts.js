//
import { knobs } from './params.js';
import { BODY } from './body.js';

export const FAR =
  BODY +
  knobs(/*wgsl*/ `
fn x_leaf_farC(c: vec3f, larch: bool, cl: f32, u: f32, seed: f32) -> vec3f {
  if (!larch) { return c; }
  if (x_leaf_body()) { let f = saturate($recede) * $bFar; return mix(x_leaf_btone(c * clamp(1.0 + 0.1 * cl, 0.9, 1.1), seed, f, 1.03, 0.0) * $fGain * $bFGain, vec3f(0.16, 0.17, 0.19), x_leaf_bhaze(f)); }
  return x_leaf_haze(x_leaf_tone(c * clamp(1.0 + 0.3 * cl, 0.7, 1.2), seed, saturate($recede), 1.05) * $fGain, saturate($recede));
}
// Extra gaps cut into distant larch crowns.
fn x_leaf_farGap(larch: bool, g: f32) -> f32 { if (x_leaf_body()) { return select(0.0, -0.12 * $close, larch && x_leaf_onF()); } return select(0.0, (0.15 + 0.3 * g) * $fThin * $thin, larch && x_leaf_onF()); }
`);

export const ROCK = knobs(/*wgsl*/ `
fn x_leaf_rock(d: vec3f, a: vec3f, alb: vec3f, w: vec3f, rel: vec3f, hf: f32, sh: f32, seed: f32, sun: f32, jit: f32) -> vec3f {
  let V = normalize(frame.camPos.xyz - w);
  let o = x_leaf_crown(d, a, alb, w, rel.xz / max(0.3 * (1.0 - hf) + 0.04, 0.06), V, hf, clamp((sh - 0.7) * 3.0, -1.0, 1.0), (jit - 1.0) * 3.0, seed, sun, 1.0, 1.0);
  return o.d + o.a;
}
`);
