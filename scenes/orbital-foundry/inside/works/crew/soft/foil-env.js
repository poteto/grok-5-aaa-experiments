import { ENVMAP } from './foil-field.js';
const f = (v) => (+v).toFixed(5);

export const envWgsl = (TX) => /* wgsl */ `
fn fl_env(d: vec3f, blur: f32) -> f32 {
  var e = d.xz / (abs(d.x) + abs(d.y) + abs(d.z));
  if (d.y < 0.0) { e = (1.0 - abs(e.yx)) * select(vec2f(-1.0), vec2f(1.0), e >= vec2f(0.0)); }
  let b = blur * ${f(ENVMAP[2])};
  let v = tx_sample(${TX}, vec2f(${f(ENVMAP[0])}, ${f(ENVMAP[1])}) + e * ${f(ENVMAP[2])}, vec2f(b, 0.0), vec2f(0.0, b)).x;
  return 0.01 * exp2(v * 10.0);
}`;
