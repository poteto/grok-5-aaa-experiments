import { splitDecls } from '../../engine/shader-merge.js';

export const JOINED = 85000;
export const GUESTS = new Set(['j8-fig', 'far', 'nave_floor', 'nave_brick_geo']);

const REST =
  'if (abs(si.n.x) > 0.5) { shadowRest = shadowRest + si.n * 0.004 + vec3f(0.0, -shadowRest.x * 0.8, 0.0); }';
const PREV = 'fn srfNaveBrickGeoPrevShade(si: SurfaceIn, s: Surface) -> vec3f { return shade(si, s); }';
const HEAD = `fn xShade(si: SurfaceIn, s: Surface) -> vec3f { ${REST} var c = srfNaveBrickGeoPrevShade(si, s);`;

export function guestOf(m) {
  if (m.name !== 'nave_brick_geo' || !m.shadeWgsl) return m;
  const S = splitDecls(m.shadeWgsl),
    D = splitDecls(m.wgsl);
  if (!S || !D || S.length !== 2 || S[0].text !== PREV || !S[1].text.startsWith(HEAD)) return m;
  if (D.some((d) => d.name === 'fxGeoSurface') || (m.wgsl.match(/fn\s+materialSurface\s*\(/g) || []).length !== 1)
    return m;
  return {
    ...m,
    wgsl:
      m.wgsl.replace(/fn\s+materialSurface\s*\(/, 'fn fxGeoSurface(') +
      `\nfn materialSurface(si: SurfaceIn) -> Surface { let s = fxGeoSurface(si); ${REST} return s; }\n`,
    shadeWgsl: S[1].text.replace(HEAD, 'fn xShade(si: SurfaceIn, s: Surface) -> vec3f { var c = shade(si, s);'),
  };
}
