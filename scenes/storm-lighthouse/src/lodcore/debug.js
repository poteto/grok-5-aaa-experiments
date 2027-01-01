import { LEVEL_COLORS } from './control.js';

const MARK = '-7654321.0';

export function debugShader(code) {
  const a = /if \(v\.ia\.w != 0\.0\) \{[^\n]*\n/,
    b = /o\.b = i\.uv;/;
  if (!a.test(code) || !b.test(code)) return null;
  return code
    .replace(a, 'o.lodc = v.ia.w;\n')
    .replace(b, `o.b = vec2f(${MARK}, i.lodc);`)
    .replace(/struct VO \{/, 'struct VO { @location(12) @interpolate(flat) lodc: f32,');
}

export const LODC_SHADE = `{ let lodcU = textureLoad(g1, q, 0).xy; if (lodcU.x == ${MARK}) {
  var lodcC = array<vec3f, 7>(${LEVEL_COLORS.map((c) => `vec3f(${c.map((v) => v.toFixed(3)).join(', ')})`).join(', ')});
  let lodcN = normalize(textureLoad(g0, q, 0).xyz);
  let lodcS = 0.35 + 0.65 * saturate(dot(lodcN, normalize(vec3f(0.4, 0.8, 0.3))) * 0.5 + 0.5);
  ind = lodcC[clamp(i32(lodcU.y + 0.5), 0, 6)] * (0.16 * lodcS); dir = vec3f(0.0); dyn = vec3f(0.0); glazeC = vec3f(0.0); wgt = vec3f(0.0); refl = vec3f(0.0); M.emi = vec3f(0.0);
} }`;

export function flagShader(code) {
  const a = 'if (v.ia.x >= 0.0) {';
  return code.includes(a) ? code.replace(a, 'if (v.ia.x < -1.5) { o.m |= 32u; } ' + a) : null;
}
