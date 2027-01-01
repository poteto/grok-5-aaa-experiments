import { leanShadowWGSL } from '../../../engine/xtr-vertexshade.js';

export function rockWGSL(src, lean = true) {
  let s = src
    .replace('if (ii == 1u) { o.m.y = 2.0; }', 'o.m.y = 2.0; o.st = monOf(v.c); o.cs = vec2f(unpack4x8unorm(v.m).zy);')
    .replaceAll('i.m.y > 1.5', 'true');
  if (!lean) return s;
  s = s.replace(
    'for (var k = 0; k < 3; k++) {\n      let wa = P.w[k];',
    'for (var k = 0; k < 2; k++) {\n      let wa = P.w[k];',
  );
  s = s.replace('let near = 1.0 - smoothstep(5.0, 10.0, dist);', 'let near = 1.0 - smoothstep(8.0, 13.0, dist);');
  s = s.replace('let fade = dispFade(d);', 'let fade = 0.0;');
  s = s.replace(
    'mix(1.6, 1.0, smoothstep(0.15, 0.6, abs(dot(N, V))))',
    'mix(1.15, 0.9, smoothstep(0.15, 0.6, abs(dot(N, V))))',
  );
  return leanShadowWGSL(4, 0, 2.5, true) + s.replace(/\bsunShadow\(/g, 'xtrShadow(');
}
export const plainWGSL = (src) => src.replace('if (ii == 1u) { o.m.y = 2.0; }', '').replaceAll('i.m.y > 1.5', 'false');
