const FN = /* wgsl */ `
fn cs_k(p: vec2f) -> f32 {
  let z = ex_crumble_data(0);
  if (z.w <= 0.0 || z.z <= 0.0) { return 0.0; }
  return z.w * (1.0 - smoothstep(z.z * 0.8, z.z * 1.15, distance(p, z.xy)));
}
fn cs_h(p: vec2f, lod: f32, d: f32) -> f32 {
  let k = cs_k(p); if (k <= 0.0) { return d; }
  let uv = defUV(p); if (!defInside(uv)) { return d; }
  let w = textureSampleLevel(fA, linearSmp, uv, max(lod, 0.0) + 2.0).r;
  // raised crests and the upper rim give way most; the floor of the bowl keeps its depth
  let up = smoothstep(-0.12, 0.0, w);
  let spike = smoothstep(0.0, 0.012, d - w);
  let m = saturate(k * mix(0.35, 1.0, up) * mix(0.6, 1.2, spike));
  var o = mix(d, w, m);
  // tall thin crests settle a little
  if (o > 0.02) { o = 0.02 + (o - 0.02) * (1.0 - 0.25 * saturate(k)); }
  return o;
}
`;

export function softCode(src, log = []) {
  let code = src;
  const rep = (a, b) => {
    if (!code.includes(a)) {
      log.push(a.slice(0, 50));
      return false;
    }
    code = code.replace(a, () => b);
    return true;
  };
  const B = 'b = textureSampleLevel(fB, linearSmp, uv, lod0);',
    C = 'c = textureSampleLevel(fC, linearSmp, uv, lod0);',
    R = 'reach = max(reach, gVol);';
  const miss = ['fn displaced(', 'var d = defH(p, lod);', B, C, R].find((s) => !code.includes(s));
  if (miss) {
    log.push(miss);
    return src;
  }
  rep('fn displaced(', FN + 'fn displaced(');
  rep('var d = defH(p, lod);', 'var d = defH(p, lod); d = cs_h(p, lod, d);');
  if (code.includes('let s = lipShift(w);'))
    rep('let s = lipShift(w);', 'let s = lipShift(w) * (1.0 - 0.6 * saturate(cs_k(w.xz)));');
  rep(
    R,
    R +
      ' if (inside && reach > 0.0) { let csK = saturate(cs_k(p)); if (csK > 0.0) { b = textureSampleLevel(fB, linearSmp, uv, lod0 + 1.8 * csK); let csC = textureSampleLevel(fC, linearSmp, uv, lod0 + 1.8 * csK); c = vec4f(csC.r, csC.g, c.b, csC.a * (1.0 - 0.4 * csK)); } }',
  );
  const BS = 'bs = textureSampleLevel(fB, linearSmp, uv, rl);';
  if (code.includes(BS)) rep(BS, 'bs = textureSampleLevel(fB, linearSmp, uv, rl + 1.0 * saturate(cs_k(p)));');
  if (code.includes('rcav = cv * rk;')) rep('rcav = cv * rk;', 'rcav = cv * rk; rub *= 1.0 - 0.3 * saturate(cs_k(p));');
  return code;
}
