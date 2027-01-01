export const SHADE = { open: 0.85, crisp: 0.6, shape: 0.35, grit: 1.2, form: 1.0 };

const f = (v) => (+v).toFixed(4);

export function shadeCode(src, zone, over, log = []) {
  const K = { ...SHADE, ...over };
  if (src.includes('fn ssn_w(')) return src;
  let code = src;
  const rep = (a, b, must = true) => {
    if (!code.includes(a)) {
      if (must) log.push(a.slice(0, 50));
      return false;
    }
    code = code.replace(a, () => b);
    return true;
  };
  const head = 'fn shade(i: VOut) -> GOut {',
    D0 = 'let loose = sat(a.b * 2.5);';
  const end = code.match(/(?:let|var) col = sunL \+ amb[^;]*;/)?.[0];
  if (!end || ![head, D0, 'var dist01', 'var tRub', 'fn defUV(', 'fn vnoise3('].every((s) => code.includes(s))) {
    log.push('shade anchors');
    return src;
  }
  const FN = /* wgsl */ `
var<private> ssn: f32 = 0.0;
fn ssn_z(p: vec2f) -> f32 { return 1.0 - smoothstep(${f(zone[2] * 0.8)}, ${f(zone[2])}, distance(p, vec2f(${f(zone[0])}, ${f(zone[1])}))); }
fn ssn_w(p: vec2f, h: f32) -> f32 { return ssn_z(p) * smoothstep(-0.035, 0.005, h); }
fn ssn_rub(q: vec2f, gx: vec2f, gy: vec2f, T: f32, o: f32) -> vec3f {
  let t = textureSampleGrad(tRub, repSmp, q / T + o, gx / T, gy / T).xyz;
  return vec3f(t.xy / (1.0 + 0.4 * length(t.xy)), clamp(t.z * 5.0, -1.5, 1.5));
}
`;
  rep(head, FN + head);
  const Z0 =
    'var dist01 = a.a; if (a.a > 0.0 && !(ex_tracks_k() > 0.0 && trk_zone(p) < 0.5)) { let z = pwZone(p); dist01 *= mix(';
  const Z1 = ', 1.0, z); }';
  const zi = code.indexOf(Z0),
    ze = zi < 0 ? -1 : code.indexOf(Z1, zi);
  if (ze < 0) {
    log.push('dist01');
    return src;
  }
  code =
    code.slice(0, zi) +
    Z0 +
    '(' +
    code.slice(zi + Z0.length, ze) +
    `) * (1.0 - ${f(K.open)} * ssn_w(p, a.r))` +
    code.slice(ze);
  rep('reach = max(max(reach, dist01),', 'reach = max(max(reach, max(dist01, a.a * ssn_w(p, a.r))),');
  rep(
    'let k = cs_k(p); if (k <= 0.0) { return d; }',
    `let k = cs_k(p) * (1.0 - ${f(K.shape)} * ssn_z(p) * smoothstep(-0.01, 0.02, d)); if (k <= 0.0) { return d; }`,
    false,
  );
  rep(
    'if (inside && reach > 0.0) { let csK = saturate(cs_k(p));',
    `if (inside && reach > 0.0) { ssn = ssn_w(p, max(a.r, textureSampleLevel(fA, linearSmp, uv, max(lod0, 2.5)).r)) * smoothstep(-0.08, -0.03, a.r) * saturate(a.a * 2.0) * efade; let csK = saturate(cs_k(p)) * (1.0 - ${f(K.crisp)} * ssn);`,
  );
  rep('rl + 1.0 * saturate(cs_k(p))', `rl + 1.0 * saturate(cs_k(p)) * (1.0 - ${f(K.crisp)} * ssn)`, false);
  rep('let pwk = pwSoft(p);', `let pwk = pwSoft(p) * (1.0 - ${f(K.crisp)} * ssn_w(p, a.r) * saturate(a.a));`, false);
  rep(
    'let flmv = saturate(max(dist01, a.a * 0.6) * 1.5);',
    `let flmv = saturate(max(dist01, a.a * 0.6 * (1.0 - ${f(K.open)} * ssn_w(p, a.r))) * 1.5);`,
    false,
  );
  rep(
    end,
    /* wgsl */ `
  if (inside && reach > 0.0 && ssn > 0.01) {
    let sB = textureSampleLevel(fB, linearSmp, uv, lod0);
    let sW = textureSampleLevel(fB, linearSmp, uv, max(lod0, 3.0));
    let nS = nrm(gb0 + sW.xy);
    let kd = normalize(vec3f(l.x, 0.9, l.z));
    let near = 1.0 - smoothstep(0.006, 0.02, pxw);
    // light and shade of each clod against the broad heap
    let rel = clamp((a.r - textureSampleLevel(fA, linearSmp, uv, max(lod0, 3.0)).r) * 40.0, -1.0, 1.0);
    let face = clamp(-dot(sB.xy - sW.xy, normalize(l.xz + vec2f(1e-5))) * 0.8, -1.0, 1.0);
    // crumbs of 1-3 cm
    var w3 = abs(nS); w3 = w3 * w3; w3 *= w3; w3 /= (w3.x + w3.y + w3.z);
    var g3 = vec3f(0.0); var cz = 0.0; let T = 0.34;
    if (w3.y > 0.05) { let t = ssn_rub(wp.xz, dwx.xz, dwy.xz, T, 0.37); g3 += vec3f(t.x, 0.0, t.y) * w3.y; cz += t.z * w3.y; }
    if (w3.x > 0.05) { let t = ssn_rub(wp.zy, dwx.zy, dwy.zy, T, 0.71); g3 += vec3f(0.0, t.y, t.x) * w3.x; cz += t.z * w3.x; }
    if (w3.z > 0.05) { let t = ssn_rub(wp.xy, dwx.xy, dwy.xy, T, 0.13); g3 += vec3f(t.x, t.y, 0.0) * w3.z; cz += t.z * w3.z; }
    g3 -= nS * dot(g3, nS);
    let gk3 = ${f(K.grit)} * mix(0.6, 1.2, vnoise3(wp * 13.0 + 5.0)) * (0.4 + 0.6 * near);
    let g = clamp((-dot(g3, kd) * 1.3 + cz * 0.25) * gk3, -0.5, 0.5);
    let fm = (0.22 * rel + 0.25 * face) * ${f(K.form)};
    // the open snow's own fine grain, a little stronger on the sunlit faces
    let fg = textureSampleGrad(tFine, repSmp, p / (TFINE * 1.6) + 0.3, dpx / (TFINE * 1.6), dpy / (TFINE * 1.6)).xy;
    let fine = clamp(-dot(fg, normalize(l.xz + vec2f(1e-5))) * 2.5, -0.35, 0.3) * ${f(K.grit)};
    sunL *= 1.0 + ssn * clamp(g * 1.1 + fm + fine - 0.08, -0.6, 0.5);
    amb *= 1.0 + ssn * clamp(g * 0.7 + fine * 0.5 + 0.15 * rel * ${f(K.form)}, -0.35, 0.3);
  }
  ` + end,
  );
  return code;
}

export function filtCode(src, zone, over) {
  const K = { ...SHADE, ...over };
  const A = 'h = mix(h, mean, min(0.8, GG[1].y + 0.3 * GG[2].w * inz) * steep)';
  if (!src.includes(A) || src.includes('ssnK')) return src;
  return src.replace(
    A,
    () =>
      `let ssnK = 1.0 - ${f(K.shape)} * (1.0 - smoothstep(${f(zone[2] * 0.8)}, ${f(zone[2])}, distance(wp, vec2f(${f(zone[0])}, ${f(zone[1])})))) * smoothstep(-0.01, 0.015, mean);\n    h = mix(h, mean, ssnK * min(0.8, GG[1].y + 0.3 * GG[2].w * inz) * steep)`,
  );
}
