import { U, B } from './base.js';

export const ACCUM =
  U(0) +
  B(['cur', 'hist', 'mv', 'sm:s', 'K:vec4f']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let dim = vec2i(textureDimensions(cur)); let p = vec2i(i.pos.xy);
  let c = textureLoad(cur, p, 0);
  var m1 = vec4f(0.0); var m2 = vec4f(0.0);
  for (var k = 0; k < 9; k++) {
    let s = textureLoad(cur, clamp(p + vec2i(k % 3 - 1, k / 3 - 1) * 2, vec2i(0), dim - 1), 0); m1 += s; m2 += s * s;
  }
  m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec4f(0.0)));
  let v = textureLoad(mv, min(p * 2, vec2i(P.res.xy) - 1), 0).xy;
  let uv = i.uv + v * K.z;
  if (P.fr.y > 0.5 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return mix(c, m1, 0.7); }
  let h = clamp(textureSampleLevel(hist, sm, uv, 0.0), m1 - sd * K.y, m1 + sd * K.y);
  return mix(h, mix(c, m1, 0.35), max(K.x, 1.0 / (P.fr.x + 1.0)));
}`;
