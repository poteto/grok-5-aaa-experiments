import { farFill } from './shared.js';

const SCENERY = /^(trees(Solid|Strand|Imp)$|cover|hero(Wood|Twig)$|rock$|events\.solid$|wood|stand)/;

export function commonLate(code, label) {
  if (!SCENERY.test(label || '')) return code;
  code = farFill(code);
  const e = code.indexOf('// keylight end');
  if (e < 0 || !code.includes('fn flFarAny(')) return code;
  let own = code.slice(e);
  if (own.includes('var detT') && own.includes('let col = o.sun + o.amb;')) return code;
  const was = own;
  if (code.includes('fn giW(')) own = own.replace(/(?<![.\w])giW\(/g, 'flFarAny(');
  else if (own.includes('let bounce = flBounce(M) * cu2.e.z;') && own.includes('let amb = flAmbient(M, Na, 1.0);')) {
    const r = (a, b) => {
      own = own.replace(a, () => b);
    };
    r('let amb = flAmbient(M, Na, 1.0);', 'let amb = flAmbient(M, Na, 1.0); let giw = flFarW(M.xz);');
    r(
      'let loc = clamp(sLum(amb) / max(sLum(up), 1e-4), 0.7, 1.2);',
      'let loc = mix(clamp(sLum(amb) / max(sLum(up), 1e-4), 0.7, 1.2), sLum(amb) / max(sLum(up), 1e-4), giw);',
    );
    r(
      'let sb2 = skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * flSkyVis(M) * 0.3 + bounce * 0.12;',
      'let sb2 = (skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * flSkyVis(M) * 0.3 + bounce * 0.12) * (1.0 - giw);',
    );
    r(
      'am += alb * min(fl, 1.6) * ao * (skyB * 0.3 + bounce * 0.12);',
      'am += alb * min(fl, 1.6) * ao * (skyB * 0.3 + bounce * 0.12) * (1.0 - giw);',
    );
    r('let a0 = amb + skyB * 0.3 + bounce * 0.2;', 'let a0 = amb + (skyB * 0.3 + bounce * 0.2) * (1.0 - giw);');
    r('vec3f(0.8, 0.83, 0.88) * up * 0.8 * ao, rime)', 'vec3f(0.8, 0.83, 0.88) * mix(up, amb, giw) * 0.8 * ao, rime)');
  } else {
    own = own.replace(
      /(let am = o\.ambient \* )(U\.e\.x \* tCool\(\) \* select\(1\.0, max\(flP\(57\)\.z[^;]*?flP\(57\)\.z > 0\.0\))/,
      (m, a, b) =>
        own.includes('var s = flSurf(') && code.includes('s.p') ? `${a}mix(${b}, vec3f(1.0), flFarW(s.p.xz))` : m,
    );
  }
  return own === was ? code : code.slice(0, e) + own;
}
