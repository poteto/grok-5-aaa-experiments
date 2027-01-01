//
//
//
//
export const WGSL = '';
const CALM = /*wgsl*/ `
var<private> GP_K: f32 = 0.0;
fn gpCalm(p: vec3f) -> f32 {
  let t = frame.camPos.w;
  let on = step(18.5, t) * (1.0 - step(22.3, t));
  let d = length((p.xz - vec2f(30.0, -5.0)) / vec2f(130.0, 90.0));
  return 1.0 * on * (1.0 - smoothstep(0.75, 1.25, d));
}
`;
export function patch(tail, label, comp) {
  if (comp || !tail.includes('fn clShade(') || !tail.includes('let ma = lgMapA(p.xz);')) return tail;
  let s = tail;
  const rep = (a, b) => {
    s = s.replace(a, b);
  };
  const lod = s.includes('var<private> LD_H');
  //
  rep(
    /(let a = textureSampleGrad\(clA, clS, q, )gx \* CL_INV, gy \* CL_INV\);/,
    '$1gx * CL_INV * (1.0 + 5.0 * GP_K), gy * CL_INV * (1.0 + 5.0 * GP_K));',
  );
  rep(
    /(let b = textureSampleGrad\(clB, clS, q, )gx \* CL_INV, gy \* CL_INV\);/,
    '$1gx * CL_INV * (1.0 + 3.0 * GP_K), gy * CL_INV * (1.0 + 3.0 * GP_K));',
  );
  rep(/let occ = a\.z;\n/, 'let occ = mix(a.z, 0.68, 0.35 * GP_K);\n');
  rep(
    'let tone = (a.w - 0.5) * 2.0 + rel * 0.07;',
    'let tone = ((a.w - 0.5) * 2.0 + rel * 0.07) * (1.0 - 0.4 * GP_K);',
  );
  rep(/(var tv = \(\(ga\.z[^;]*;)/, '$1 tv *= 1.0 - 0.6 * GP_K;');
  rep('var g2 = T * gsl.x + B * gsl.y;', 'var g2 = (T * gsl.x + B * gsl.y) * (1.0 - 0.6 * GP_K);');
  rep(/let n0 = ([^;]*?nr, [^;]*);/, 'let n0 = normalize(mix($1, cn, 0.2 * GP_K));');
  rep(/(o\.vis = mix\(1\.0, vis, [^;]*);/, '$1; o.vis = mix(o.vis, max(o.vis, 0.75), 0.6 * GP_K);');
  //
  const fa = s.includes('var fgA:') ? 'fgA' : 'clA',
    fb = fa === 'fgA' ? 'fgB' : 'clB';
  if (lod) {
    rep(
      'LD_H = saturate(lm.hush * lw); } else { LD_F = 0.0; }',
      'LD_H = saturate(lm.hush * lw); } else { LD_F = 0.0; }\n  GP_K = gpCalm(p); LD_H = max(LD_H, 0.3 * GP_K); LD_T *= 1.0 - 0.25 * GP_K; LD_C = mix(LD_C, 1.0, 0.4 * GP_K); LD_O = mix(LD_O, 1.0, 0.4 * GP_K); LD_V = mix(LD_V, 1.0, 0.25 * GP_K);',
    );
    rep('LD_K = ldKey(gn, Lk);', 'LD_K = mix(ldKey(gn, Lk), 1.0, 0.35 * GP_K); tone *= 1.0 - 0.3 * GP_K;');
    rep('resp *= clamp(1.0 + 0.5000', 'resp = mix(resp, 1.0, 0.25 * GP_K); resp *= clamp(1.0 + 0.5000');
  } else {
    rep('let ma = lgMapA(p.xz);', 'GP_K = gpCalm(p);\n  let ma = lgMapA(p.xz);');
    rep(
      new RegExp(`(let a = textureSampleGrad\\(${fa}, clS, q, )gx \\* FG_INV \\* 0\\.8, gy \\* FG_INV \\* 0\\.8\\);`),
      '$1gx * FG_INV * (0.8 + 1.5 * GP_K), gy * FG_INV * (0.8 + 1.5 * GP_K));',
    );
    rep(
      new RegExp(`(let b = textureSampleGrad\\(${fb}, clS, q, )gx \\* FG_INV, gy \\* FG_INV\\);`),
      '$1gx * FG_INV * (1.0 + 1.5 * GP_K), gy * FG_INV * (1.0 + 1.5 * GP_K));',
    );
    rep(
      'n0 = normalize(mix(n0, gn, edgeOn * 0.8));',
      'n0 = normalize(mix(n0, gn, edgeOn * 0.8)); n0 = normalize(mix(n0, normalize(mix(cn, MJ_B, mk1) + cn * 0.3), 0.1 * GP_K));',
    );
    rep(/(var g2 = R\.g[^;]*;)/, '$1 g2 *= 1.0 - 0.5 * GP_K;');
    rep(/(var tv = [^;]*R\.a\.z[^;]*;)/, '$1 tv *= 1.0 - 0.6 * GP_K;');
  }
  rep(
    'let occ = a.z; let tone = (a.w - 0.5) * 2.0;',
    'let occ = mix(a.z, 0.7, 0.3 * GP_K); let tone = (a.w - 0.5) * 2.0 * (1.0 - 0.4 * GP_K);',
  );
  rep(/let oc = (clamp\(0\.85[^;]*);/, 'let oc = mix($1, 0.85, 0.25 * GP_K);');
  rep(/let vis = (vis0 \*[^;]*);/, 'let vis = mix($1, max(vis0, 0.8), 0.3 * GP_K);');
  rep(/(let turf = lmC\(0\.5 \+ nf\.z[^;]*), mk, tw\);/g, '$1, mk, tw + 0.25 * GP_K);');
  return CALM + s;
}

//
export const late = (tail, label, comp) =>
  !comp && tail.includes('struct LVO {') && tail.includes('fn lTop(')
    ? tail.replace(/return LVO\((?:owClip\(p\)|(\w+)\(p, p\))/, (_, f) =>
        f ? `return LVO(${f}(p, p + gTuck(p))` : 'return LVO(owClip(p + gTuck(p))',
      )
    : tail;
