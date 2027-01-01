//
//
//
//
//
//
import * as L from '../../layout.js';
import { calm } from '../../world/geo/ascent-calm.js';

//
//
export const ASC_LIGHT = { fill: calm(0.3, 0.15), lead: 0.7, gain: 1, s0: -76, s1: -56 };
const A = L.trackPos(-110),
  B = L.trackPos(-80),
  l = Math.hypot(B[0] - A[0], B[2] - A[2]);
const D = [(B[0] - A[0]) / l, 0.35, (B[2] - A[2]) / l],
  dl = Math.hypot(...D);
const f = (v) => (+v).toFixed(3);
export const ASCENT_LIGHT = /*wgsl*/ `
fn ascLightW() -> f32 { if (frame.tm.w > 1.5) { return 0.0; } return 1.0 - smoothstep(${f(ASC_LIGHT.s0)}, ${f(ASC_LIGHT.s1)}, frame.trainPos.w); }
fn ascGain(g: f32, veh: u32) -> f32 { return select(g, g * mix(1.0, ${f(ASC_LIGHT.gain)}, ascLightW()), veh <= 1u); }
fn ascField(p: vec3f, veh: u32) -> Field {
  let F = field(p); let w = ascLightW() * ${f(ASC_LIGHT.fill)};
  if (veh > 1u || w <= 0.0) { return F; }
  let m = fieldM(F); let c = mix(m, vec3f(lum(m)) * vec3f(1.06, 1.0, 0.94), 0.5) * w;
  let k = vec4f(1.0, vec3f(${D.map((v) => f((v / dl) * ASC_LIGHT.lead)).join(', ')}));
  return Field(F.r + c.r * k, F.g + c.g * k, F.b + c.b * k);
}
`;
/*
 */
export function ascFill(code, freight) {
  const at = 'let E = rlEnv(i.bi.y, i.wp, i.vp);';
  if (freight || !code.includes('fn rlEnv(') || !code.includes(at) || !/(?<![\w.])field\(i\.wp\)/.test(code))
    return code;
  return (
    code
      .replace(/(?<![\w.])field\(i\.wp\)/g, 'ascField(i.wp, i.bi.y)')
      .split(at)
      .join('var E = rlEnv(i.bi.y, i.wp, i.vp); E.gain = ascGain(E.gain, i.bi.y);') + ASCENT_LIGHT
  );
}
