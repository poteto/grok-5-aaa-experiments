//
//
//
//
const FN = /*wgsl*/ `
fn cwX(uv: vec2f) -> vec4f { return wF(uv, 6); }
fn cwY(uv: vec2f) -> vec4f { return wF(uv, 7); }
// boils welling up in the plunge basin and rolling outward
fn cwBoil(q: vec2f, t: f32) -> f32 {
  let x = t / 2.4 + 0.8 * sin(q.x * 0.21 + q.y * 0.13) + 64.0; let p0 = fract(x); let p1 = fract(x + 0.5);
  let w = 1.0 - abs(2.0 * p0 - 1.0);
  let a = textureSampleLevel(wDet, sRep, (q - vec2f(0.0, 6.0 * p0)) / 20.0 + wH2(vec2f(floor(x) % 251.0, 3.1)), 12, 1.5).w;
  let b = textureSampleLevel(wDet, sRep, (q - vec2f(0.0, 6.0 * p1)) / 20.0 + wH2(vec2f(floor(x + 0.5) % 251.0, 7.7)), 12, 1.5).w;
  return 0.5 + (mix(b, a, w) - 0.5) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
`;

export function chasmShade(code) {
  const rep = (a, b) => {
    if (!code.includes(a)) {
      console.warn('chasm water: shader anchor missing', a);
      return;
    }
    code = code.replace(a, b);
  };
  rep('fn wSw(', FN + 'fn wSw(');
  //
  rep(
    'fn wLift(i: WIn, f: vec4f, near: f32, t: f32) -> f32 {',
    `fn wLift(i: WIn, f: vec4f, near: f32, t: f32) -> f32 {
  let e = cwX(i.b.xy).w;
  var h = wLift0(i, f, near, t);
  if (e > 0.02) { let far = 1.0 - smoothstep(300.0, 450.0, distance(i.a.xyz, frame.camPos.xyz)); h += far * e * (cwBoil(i.c.xy, t) - 0.45) * 1.6; }
  return h;
}
fn wLift0(i: WIn, f: vec4f, near: f32, t: f32) -> f32 {`,
  );
  rep(
    'let K = wF(i.uv.xy, 4); let G0 = wF(i.uv.xy, 5);',
    `let K = wF(i.uv.xy, 4); let G0 = wF(i.uv.xy, 5);
  let cx6 = cwX(i.uv.xy); let cx7 = cwY(i.uv.xy); let ck = cx6.x;
  var cwr = vec4f(0.5); var cws = vec4f(0.5); var cwb = 0.5;
  if (ck > 0.0) {
    cwr = wLN(lag, 12, 40.0, 12.0, vec4f(0.5));
    cws = wL(lag + vec2f(7.0 + (cwr.z - 0.5) * 3.0, 1.3 + 0.08 * t), 12, 20.0, 6.5);
    if (cx6.w > 0.02 || cx7.x > 0.05) { cwb = cwBoil(q, t); }
  }
  let cwOwn = ck * cx7.w;`,
  );
  //
  rep(
    'let wcov = wcovS * (1.3 + mix(0.15, 0.05, casc) * farC);',
    `wcovS *= mix(1.0, 0.7 + 0.6 * cwr.z, ck);
  let wcov = wcovS * (1.3 + mix(0.15, 0.05, casc) * farC);`,
  );
  //
  rep(
    'let ms = side * micro.x + cdir * micro.y;',
    'micro *= 1.0 - 0.25 * cwOwn;\n  let ms = side * micro.x + cdir * micro.y;',
  );
  //
  rep('var fA = 0.0; var wA = 0.0;', 'var cwd = vec4f(0.0); var fA = 0.0; var wA = 0.0;');
  rep(
    'let clump = saturate(0.5 + (trA.w - 0.5) * 0.9 + rib * 0.5);',
    'let clump = saturate(0.5 + (trA.w - 0.5) * 0.9 + rib * 0.5);\n    cwd = vec4f(trA.x - 0.5, thr, fb, clump - 0.5);',
  );
  rep(
    'let m = chn.x - 0.5; let firm = clamp(lean, 0.0, 1.0);',
    'let m = chn.x - 0.5; let firm = clamp(lean, 0.0, 1.0);\n    cwm = m + mb * 0.5 + (chn.w - 0.5) * 0.4;',
  );
  rep('var cwd = vec4f(0.0);', 'var cwd = vec4f(0.0); var cwm = 0.0;');
  //
  rep(
    'let vh = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));',
    `if (ck > 0.0) {
    let st = 0.7 * cwr.x + 0.3 * cws.x;
    let fray = cwd.x * 0.2 + cwd.y * 0.4 + cwd.z * 0.2 + (cws.y - 0.5) * 0.25;
    let streak = clamp((st - 0.5) * 1.25 + 0.5 + 0.25 * (cwr.z - 0.5), 0.0, 1.0);
    let ch = cx7.x; let tl = cx7.y;
    let mass = smoothstep(0.15, 0.75, ch * 1.15 + (cwb - 0.5) * 0.6 + (streak - 0.5) * 0.6 + cwm * 0.4 + fray * 0.6 - 0.06) * smoothstep(0.02, 0.25, ch);
    let sup = tl * (0.7 + 0.6 * cwr.z);
    let thrL = 0.97 - sup * 0.88;
    let soft = 0.16 + 0.1 * farW;
    let line = smoothstep(-soft, soft * 1.6, streak + fray - thrL) * smoothstep(0.03, 0.4, tl);
    let skirtL = smoothstep(-0.3, 0.2, streak + fray * 1.4 - thrL) * smoothstep(0.03, 0.4, tl) * 0.35;
    let mine = saturate(max(mass * 0.95, max(line * (0.6 + 0.25 * sup), skirtL)));
    let k = cwOwn;
    let add = ck * (1.0 - cx7.w);
    let fA0 = fA;
    fA = max(mix(fA, max(mine, fA0 * 0.3 * smoothstep(0.1, 0.6, max(tl, ch))), k), mine * add * 0.8);
    let cb = saturate(mix(0.55 + 0.5 * (streak - 0.5) + fray * 0.6, 0.3 + 0.6 * cwb + cwm * 0.8, mass));
    let wk = max(k, add * mine);
    bill = mix(bill, mix(cb, bill, 0.3 * step(0.05, fA0)), wk);
    core = mix(core, saturate(0.3 + 0.8 * max(mass, line * 0.85)), wk);
    fS *= 1.0 - 0.3 * k;
    heap = mix(heap, (cwb - 0.5) * 1.5 + cwm, k);
    cloud = mix(cloud, saturate(max(ch, tl * 0.6) * (0.5 + 0.8 * cwr.z) + fray * 0.3) * 0.7, k);
  }
  let vh = normalize(vec3f(V.x, 1e-4, V.z) + vec3f(1e-5));`,
  );
  //
  rep(
    'let ab = mix(wu.absorb.rgb, vec3f(0.25, 0.19, 0.31), ctint); let csc = mix(wu.scat.rgb, vec3f(0.13), ctint);',
    'let ab = mix(mix(wu.absorb.rgb, vec3f(0.25, 0.19, 0.31), ctint), mix(vec3f(0.36, 0.2, 0.3), vec3f(0.38, 0.2, 0.28), cx6.y), ck); let csc = mix(mix(wu.scat.rgb, vec3f(0.13), ctint), mix(vec3f(0.11, 0.12, 0.115), vec3f(0.13, 0.145, 0.14), cx6.y), ck);',
  );
  rep(
    'body = mix(body, milk, mix(0.46 - 0.14 * G.x, 0.55, ctint) * milkT);',
    `body = mix(body, milk, mix(0.46 - 0.14 * G.x, 0.55, ctint) * milkT);
  let cAmb = mix(ambW, vec3f(lum(ambW)), 0.85) * 1.5;
  if (ck > 0.0) {
    let calm = mix(vec3f(0.24, 0.37, 0.31), vec3f(0.17, 0.28, 0.245), deepK);
    let turq = mix(vec3f(0.25, 0.42, 0.38), vec3f(0.17, 0.32, 0.295), deepK);
    let tint = mix(calm, turq, saturate(cx6.y * 1.2 + cx6.z));
    let gl = (cAmb * 0.75 + sunI * 0.4) * tint * (0.9 + 0.2 * slick) * (0.88 + 0.24 * cwr.z);
    body = mix(body, gl + bedL * Tr * 0.25, ck * 0.8 * milkT);
  }`,
  );
  rep(
    'let Ea = mix(amb, ambW, 0.7) *',
    'let Ea = mix(amb, ambW, 0.7 + 0.3 * ck) * mix(vec3f(1.0), vec3f(lum(ambW)) / max(ambW, vec3f(1e-4)), 0.8 * ck) *',
  );
  rep(
    'body += Ea * vec3f(0.2, 0.34, 0.33) *',
    'body += Ea * mix(vec3f(0.2, 0.34, 0.33), vec3f(0.25, 0.33, 0.29), ck) *',
  );
  rep(
    'exp(-mix(vec3f(0.56, 0.22, 0.33), vec3f(0.5, 0.22, 0.28), ctint) *',
    'exp(-mix(mix(vec3f(0.56, 0.22, 0.33), vec3f(0.5, 0.22, 0.28), ctint), vec3f(0.55, 0.25, 0.33), ck) *',
  );
  rep(
    'let crest = saturate(A.w * 4.0 + 0.3 * hgt * B.w);',
    `if (ck > 0.0) {
    let pl = saturate(cx6.z * (0.7 + 0.6 * cwr.z) * (0.85 + 0.3 * cwr.x));
    body = mix(body, (cAmb * 1.3 + sunI * 0.5) * mix(vec3f(0.32, 0.49, 0.44), vec3f(0.58, 0.71, 0.67), pl), ck * 0.55 * smoothstep(0.05, 0.9, pl));
  }
  let crest = saturate(A.w * 4.0 + 0.3 * hgt * B.w);`,
  );
  //
  rep('var col = body;', 'F *= 1.0 - 0.12 * ck * (1.0 - cx7.z * 0.5);\n  var col = body;');
  //
  rep(
    'let ambC = wCascLight(amb, casc, sh);',
    'let ambC = mix(wCascLight(amb, casc, sh), amb * (1.6 + 0.4 * cx6.w * (cwb - 0.3)), ck * (1.0 - 0.6 * saturate(sh * 1.5)));',
  );
  return code;
}
