const VIEW = `
fn giView(col: vec3f, alb: vec3f, ind: vec3f, dir: vec3f, n: vec3f) -> vec3f {
  let v = LU.gb.z;
  if (v < 0.5) { return col; }
  if (v < 1.5) { return ind * 0.25; }
  if (v < 2.5) { return (ind + dir) * 0.25; }
  if (v < 3.5) { return alb * 3.0; }
  if (v < 4.5) { return dir * 0.25; }
  if (v < 5.5) { return giVN * 0.5 + 0.5; }
  if (v > 6.5) { return n * 0.5 + 0.5; }
  return vec3f(giVM, giVS, 1.0);
}`;
const VARS = `var<private> giVN: vec3f; var<private> giVM: f32; var<private> giVS: f32;
//
fn giOk(v: vec3f) -> bool { return all((bitcast<vec3u>(v) & vec3u(0x7f800000u)) != vec3u(0x7f800000u)); }
fn giDir(v: vec3f, f: vec3f) -> vec3f { return select(f, v, giOk(v) && dot(v, v) > 0.25); }
`;

const OUT = 'return vec4f(applyMedium(col / PI, p), 1.0);';
const GUARD = 'col = select(vec3f(0.0), clamp(col, vec3f(0.0), vec3f(400.0)), giOk(col));';

const endAt = (src, i) => {
  const e = src.indexOf(OUT, i);
  return e >= 0 ? e : src.indexOf('return vec4f(applyMedium(col', i);
};

function coral(src) {
  const dense = src.includes('let lcav = i.lx.x;');
  const A = 'let ao = a.x * up4.w;',
    Z = 'if (morph.w > 0.0) {';
  const i = src.indexOf(A),
    j = src.indexOf(Z, i);
  if (i < 0 || j < 0) return src;
  const e = src.indexOf('\n', j);
  const old = src.slice(i, e);
  const sh = old.match(
    /(let lean_\w+ = [^;]*;\s*)*var light = vec3f\(0\.0\);\s*if \(nl > 0\.0\) \{[\s\S]*?light = sun \* sunShadowTap\(p \+ L \* 0\.12\);\s*\}/,
  );
  const moved = sh ? sh[0] : '';
  const gap =
    src.includes('ftForm(ci, gapK') || src.includes('(gapK - fmE.x)')
      ? (old.match(/let gapK = [^;]*;/) || [''])[0]
      : '';
  const body = `${moved}${gap}
  let gN = giDir(${dense ? 'G0' : 'G'}, vec3f(0.0, 1.0, 0.0));
  let gS = giDir(Nb, gN);
  let gi = giAt(p + gN * LU.gb.x);
  //
  let mic = mix(1.0, cav / 0.84, LU.gc.x);
  //
  let fine = ${dense ? 'mix(1.0, lcav, LU.gc.y)' : '1.0'};
  let occ = mic * fine;
  let amb0 = giLive(p, gS, giEval(gi, gS));
  let wallK = select(0.0, saturate(morph.z), morph.x > 1.5);
  let gsun = mix(1.0, giSunShare(gi), wallK * LU.gb.w) * LU.gc.w${dense ? ' * lsun' : ''};
  let gD = light * (nl * gsun * mix(1.0, mic, 0.5));
  //
  let thru = select(0.0, LU.ge.y, isBr) * giSunShare(gi) * clamp(0.4 + 0.6 * sunR, 0.4, 1.3) * saturate(0.6 - 0.8 * dot(gS, L)) * lv;
  let gI = amb0 * occ;
  let hue = alb / max(luminance(alb), 0.04) - 1.0;
  let back = max(max((gdl + 0.7) / 1.7, 0.0) - nl, 0.0);
  let fwd = max(-dot(V, L), 0.0);
  giVN = gN; giVM = occ; giVS = gsun;
  var col = alb * (gD + gI + sun * thru * (1.0 + hue * 0.3)) + alb * ((1.0 + hue * 0.25) * thin * LU.gc.z) * (light * ((back + 0.4 * fwd * fwd) * 0.7 * gsun) + giEval(gi, -gS) * (0.25 * fine));
`;
  let s = src.slice(0, i) + body + src.slice(e);
  s = s.replace(
    /alb \*= mix\(vec3f\(1\.0\), mix\(vec3f\(0\.84, 0\.8, 0\.8\)[^\n]*?\* mix\(grade0, grade1, w\) \* /,
    'alb *= ',
  );
  const at = s.indexOf('{ col = select(select(vec3f(i.c.z)');
  if (at > 0) {
    const b = s.lastIndexOf('if (', at);
    s = s.slice(0, b) + 'col = giView(col, alb, gI, gD, gS);\n  ' + s.slice(b);
  }
  {
    const r = endAt(s, i);
    if (r >= 0) s = s.slice(0, r) + GUARD + '\n  ' + s.slice(r);
  }
  return VARS + VIEW + s;
}

function rock(src) {
  const A = 'let shade = (1.0 - smoothstep(0.0, 0.25, luminance(col)';
  const i = src.indexOf(A);
  if (i < 0) return src;
  const e = endAt(src, i);
  if (e < 0) return src;
  const mon = /if \(true\) \{\s*\{\s*let bay/.test(src.slice(i, e)) || src.includes('o.m.y = 2.0; o.st = monOf(v.c);');
  let s =
    src.slice(0, i) +
    `let gi = giAt(p + giDir(Ns, vec3f(0.0, 1.0, 0.0)) * (LU.gb.x * 1.5));
  let mic = mix(1.0, clamp(occ, 0.3, 1.25), LU.gd.x);
  let gN = giDir(normalize(Ns + (Nb - Ns) * LU.gd.w), vec3f(0.0, 1.0, 0.0));
  ${
    mon
      ? `//
  let tex = mix(1.0, monS.x * (1.0 - 0.85 * giCrack), LU.gd.y);
  let gD = col / max(alb, vec3f(1e-3)) * (LU.gd.z * tex);`
      : `let gD = col / max(alb, vec3f(1e-3)) * (LU.gd.z * mix(1.0, mic, 0.5));`
  }
  let gI = giLive(p, gN, giEval(gi, gN)) * (mic${mon ? ' * tex' : ''});
  let nv = clamp(dot(Nb, V), 0.0, 1.0);
  let fuzz = fuzzA * 0.35 * (1.0 - nv) * (1.0 - nv);
  giVN = Ns; giVM = mic${mon ? ' * tex' : ''}; giVS = 1.0;
  col = giView(alb * (gD + gI * (1.0 + fuzz)), alb, gI, gD, gN);
  col = select(vec3f(0.0), clamp(col, vec3f(0.0), vec3f(400.0)), giOk(col));
  ` +
    src.slice(e);
  s = s.replace('* mix(0.55, 1.0, occ)); }', '); }');
  if (mon) s = 'var<private> giCrack: f32;\n' + s.replace('monC = max((1.0 - ', 'giCrack = crack; monC = max((1.0 - ');
  return VARS + VIEW + s;
}

function skin(src) {
  const a = 'let spec = skSheen(n, ng, V, L, skGloss, i.en, i.fld, keep);',
    b = 'let even = skSheen(ng, ng, V, L, 0.5, i.en, i.fld, keep);';
  if (!src.includes(a) || !src.includes(b)) return src;
  return src
    .replace(
      a,
      () => `let gS = giUnpack3(i.g0, i.g1, i.g2);
    let gU = luminance(giEval(gS, vec3f(0.0, 1.0, 0.0))); let gD = luminance(giEval(gS, vec3f(0.0, -1.0, 0.0)));
    let gE = vec4f(0.6 * gU, 0.4 * gU, 0.0, luminance(sunIrradiance(i.w)) * giSunShare(gS));
    let gF = vec3f(1.0, 0.5 * gD, -0.5 * gD);
    let spec = skSheen(n, ng, V, L, skGloss, gE, gF, keep);`,
    )
    .replace(b, 'let even = skSheen(ng, ng, V, L, 0.5, gE, gF, keep);');
}

export function adaptReef(label, src) {
  if (typeof src === 'string' && src.includes('fn skSheen(')) return skin(src);
  if (typeof src !== 'string' || src.includes('fn giView(')) return src;
  if (src.includes('let ao = a.x * up4.w;')) return coral(src);
  if (src.includes('let shade = (1.0 - smoothstep(0.0, 0.25, luminance(col)')) return rock(src);
  return src;
}
