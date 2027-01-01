export const GAIN = 1.12;

const HELP = /* wgsl */ `
fn j8CurbG(i: i32) -> f32 { return max(1.0 + srfJ8CurbD(i), 0.0); }
`;

export function shadeCurb(src, K) {
  let s = src;
  const miss = [];
  const rep = (a, b, must = true) => {
    if (typeof a === 'string' ? !s.includes(a) : !a.test(s)) {
      if (must) miss.push(String(a).slice(0, 40));
      return false;
    }
    s = s.replace(a, (m) => b(m));
    return true;
  };
  const sub = (a, b, must) => rep(a, () => b, must);
  sub(
    'let kind = i32(si.extra.x + 0.5); let seed = si.extra.w;',
    `let kind = i32(si.extra.x + 0.5);
  let j8On = si.extra.w > 3.5 && kind == 0;
  let j8I = floor((si.extra.w - 4.0 + 0.25) * 0.5); let j8J = floor((gVary.y + 0.25) * 0.5);
  let seed = select(si.extra.w, j8I / 15.0, j8On);
  let j8Wear = select(0.0, saturate(si.extra.w - 4.0 - 2.0 * j8I), j8On);
  let j8Sh = select(0.0, saturate(gVary.y - 2.0 * j8J), j8On);
  let j8Cav = select(0.0, gVary.w, j8On);
  let j8K = clamp(srfJ8CurbK(), 0.0, 2.0);`,
  );
  sub(
    'let fr = srfFrame(si.wp, si.n, si.uv);',
    `var fr = srfFrame(si.wp, si.n, si.uv); var j8W = srfWorld(si.wp, si.n);
  if (j8On && gVary.x < -0.5) { j8W.uv += vec2f(seed * 10.0, seed * 7.0); fr = j8W; }`,
  );
  sub('let q = si.uv / sc;', 'let q = fr.uv / sc;');
  rep('srfNaveFloorTap(si.uv / gs,', () => 'srfNaveFloorTap(fr.uv / gs,');
  rep('srfNaveFloorTap(si.uv / gs,', () => 'srfNaveFloorTap(fr.uv / gs,');
  sub(
    'let chip = -gVary.x; let wet = gVary.y; let edge = -gVary.z;',
    `let chip = -gVary.x; let wet = select(gVary.y, j8J / 15.0, j8On); let edge = -gVary.z;
    let j8Fin = select(0.0, j8CurbG(2) * min(j8K, 1.5), j8On);
    let j8Brk = select(0.0, saturate(chip), j8On);
    let j8Rel = select(1.0, j8CurbG(1) * mix(0.6, 0.35, j8Wear) * mix(1.0, 0.45, chip), j8On);`,
  );
  sub('c *= 1.0 - 0.35 * Gm.g * kD - 0.3 * cav;', 'c *= 1.0 - 0.35 * Gm.g * kD - 0.3 * cav * min(j8Rel, 1.0);');
  sub(
    'c *= 1.0 + ((M.r - 0.5) * 1.3 + (Gm.r - 0.5) * 1.1) * kD;',
    'c *= 1.0 + ((M.r - 0.5) * 1.3 * mix(1.0, 0.7, j8Wear * min(j8Fin, 1.0)) + (Gm.r - 0.5) * 1.1) * kD;',
  );
  rep(/let amp = (0\.007[^;]*);/, (m) => m.replace('let amp = ', 'let amp = j8Rel * '));
  sub('ind = -0.3 * cav;', 'ind = -0.3 * cav * min(j8Rel, 1.0);');
  sub(
    'let hrLip = smoothstep(0.3, 0.6, si.n.y) * (1.0 - hrTop);',
    'let hrLip = smoothstep(0.3, 0.6, si.n.y) * (1.0 - hrTop) * select(1.0, (0.5 + 0.5 * saturate(edge * 2.0)) * (1.0 - 0.8 * j8Brk), j8On);',
    false,
  );
  sub(
    'n = norm_safe(mix(n, norm_safe(vec3f(n.x, n.y + select(-0.25, 0.6, si.n.y > 0.8), n.z)), 0.6 * saturate(hrK)));',
    'n = norm_safe(mix(n, norm_safe(vec3f(n.x, n.y + select(-0.25, 0.6, si.n.y > 0.8), n.z)), select(0.6, 0.15, j8On) * saturate(hrK)));',
    false,
  );
  const fin = `if (j8On) {
      let bare = 1.0 - max(moss, soil);
      c *= mix(vec3f(1.0), vec3f(1.06, 1.05, 1.04), saturate(j8Wear * j8Fin) * bare);
      c *= mix(vec3f(1.0), vec3f(1.1, 1.07, 1.02), saturate(chip * j8Fin) * bare);
      r = mix(r, r * 0.75, saturate(j8Wear * j8Fin) * bare); r = mix(r, 0.9, saturate(chip * j8Fin) * bare);
      sp += 0.4 * saturate(j8Wear * j8Fin) * bare;
    }
`;
  if (!rep('c *= mix(1.0, heirFit_curb(), 1.0 - 0.5 * moss);', (m) => fin + m, false))
    rep('sh *= 1.0 - moss * 0.6;', (m) => m + '\n' + fin);
  sub(
    's.albedo = max(c, vec3f(0.0)); s.roughness = r;',
    `if (j8On) {
    let kc = j8CurbG(0) * j8K;
    let occ = saturate(j8Cav * 1.6);
    sh = max(sh, saturate(j8Sh * 0.9 * kc));
    ind = ind + (0.1 - 0.6 * occ) * kc;
    ao *= 1.0 - 0.3 * saturate(occ * kc);
    sp -= 0.5 * saturate(occ * kc);
    c *= ${GAIN.toFixed(3)} * j8CurbG(3);
  }
  s.albedo = max(c, vec3f(0.0)); s.roughness = r;`,
  );
  sub(
    's.aux = vec4f(sh, ind, sp, 2.0);',
    `s.aux = vec4f(sh, ind, sp, 2.0);
  let j8Clay = srfJ8CurbD(6);
  if (j8Clay > 0.5 && kind <= 1) { s.albedo = vec3f(0.3); s.roughness = 0.75; s.specular = 0.3;
    if (j8Clay < 1.5) { s.n = si.n; s.ao = 1.0; s.aux = vec4f(0.0, 0.0, 0.0, 2.0); } }`,
  );
  if (miss.length) throw new Error('curb shading anchors missing: ' + miss.join(' | '));
  return K.wgsl + HELP + s;
}
