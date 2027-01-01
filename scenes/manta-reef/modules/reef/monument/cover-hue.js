import * as WC from '../../water/color.js';

export const HUE = { hold: 0, keep: 1.0, u0: 0.25, u1: 0.8, v0: -0.85, v1: -0.3 };

const ok = WC.COL_T && WC.COL_P && /fn wColTab/.test(WC.COLOR_WGSL || '');
const f = (v) => (+v).toFixed(3);
export const HUE_WGSL = `
//
fn coverMid() -> f32 { return ${ok ? '3.14159 / max(W.col[5].w, 1e-4)' : '1e6'}; }
fn coverHue(want: vec2f, dist: f32) -> vec3f {
  let u = clamp(want, vec2f(${f(HUE.u0)}, ${f(HUE.v0)}), vec2f(${f(HUE.u1)}, ${f(HUE.v1)})) * ${f(HUE.keep)};
  let c = vec3f(exp2(u.x), 1.0, exp2(u.y));
  return c / dot(c, vec3f(0.2126, 0.7152, 0.0722));
}`;
