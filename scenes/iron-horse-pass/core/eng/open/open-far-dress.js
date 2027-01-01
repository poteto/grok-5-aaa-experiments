//
//
//
const CODE = /*wgsl*/ `
// share of this dressing around the cliff, in the ground's own coordinates
fn ofZone(p: vec3f) -> f32 {
  let d = (p.xz - vec2f(760.0, -980.0)) / vec2f(680.0, 900.0); let r = dot(d, d);
  if (r >= 1.0) { return 0.0; }
  return (1.0 - smoothstep(0.35, 1.0, r)) * smoothstep(-30.0, 30.0, p.y) * smoothstep(220.0, 420.0, p.x);
}
// broad stands, drawn out down the slope; about -1..1
fn ofMass(q: vec3f) -> f32 {
  return a9N3(q / vec3f(340.0, 380.0, 340.0) + 3.1) * 4.0 + a9N3(q / vec3f(90.0, 180.0, 90.0) + 11.0);
}
// A stand of conifers at true size, wrapped upright around the crossing. rgb: lit colour, a: cover.
fn ofStand(q: vec3f, ex: vec3f, ey: vec3f, dens: f32, hi: bool, lit: f32, amb: vec3f, sun: vec3f) -> vec4f {
  let r = length(q.xz); let rad = q.xz / r; let t = vec2f(-rad.y, rad.x);
  let S = 140.0; let cnt = 81.0; let sc = 1800.0 / r; let dk = select(0.4, 0.8, hi);
  let uv = vec2f(atan2(q.z, q.x) / 6.2831853 * cnt, (q.y + dk * r) / S);
  let a = vec2f(dot(ex.xz, t) * sc, ex.y + dk * dot(ex.xz, rad)) / S * 0.8; let b = vec2f(dot(ey.xz, t) * sc, ey.y + dk * dot(ey.xz, rad)) / S * 0.8;
  let C = textureSampleGrad(a9T, lSharp, uv, select(7, 8, hi), a, b); let M = textureSampleGrad(a9T, lSharp, uv, 9, a, b);
  let cov = select(M.x, M.y, hi);
  let fp = max(length(ex), length(ey)); let res = 1.0 - smoothstep(2.0, 7.0, fp);
  let crown = saturate((cov - 1.0 + dens) * 6.0) * smoothstep(0.1, 0.3, cov);
  let k = mix(saturate(dens * 1.3), max(crown, smoothstep(0.6, 0.95, dens) * 0.92), res);
  if (k <= 0.0) { return vec4f(0.0); }
  let T = vec3f(t.x, 0.0, t.y); let dn = vec3f(-rad.x, 0.0, -rad.y);
  let cn = normalize(T * (C.x * 2.0 - 1.0) * 1.2 + vec3f(0.0, C.y * 2.0 - 0.6, 0.0) + dn * 0.7);
  let grp = a9N3(q / vec3f(170.0, 130.0, 170.0) + 41.0) * 2.6;
  let gold = smoothstep(0.45, 0.6, 0.4 + grp * 0.5 + (C.w - 0.5) * 0.8 * res);
  let alb = mix(vec3f(0.026, 0.042, 0.019), vec3f(0.14, 0.10, 0.04), gold * 0.85) * (0.85 + 0.9 * (M.w - 0.5));
  let op = mix(0.65, C.z, res);
  let nl = saturate(dot(cn, frame.sunDir.xyz) * 0.8 + 0.35);
  let c = alb * (sun * nl * lit * (0.3 + 1.3 * op * op) * 0.8 + amb * (0.4 + 0.7 * op) * 0.9);
  return vec4f(c, k);
}
fn ofAmb() -> vec3f { return ambient(C9O + C9N * 150.0 + vec3f(0.0, 120.0, 0.0), normalize(C9N + vec3f(0.0, 1.0, 0.0))); }
// The wall itself: upright ribs over the widened faces, trees on ledges and in gullies.
fn ofWall(c: vec3f, p: vec3f, N0: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  let q = p + ofO; let nb = dgBroad(p.xz, N0);
  a9F = a9Frame(p, N0, nb, dx, dy);
  let o1 = vec2f(0.13, 0.37);
  let A = a9Dec(a9Tap(0, 320.0, o1)); let C = a9Tap(3, 320.0, o1);
  let g = a9G(A);
  let N = normalize(N0 - (g - N0 * dot(g, N0)));
  let rib = clamp(1.0 + dot(N - N0, frame.sunDir.xyz) + 0.12 * (A.z + A.w) - 0.3 * C.w - 0.2 * C.z, 0.55, 1.5);
  let t = (c9Q - C9R.xy) * C9R.zw;
  // the smooth bright slab beside the chute
  let sd = (t - vec2f(0.36, 0.55)) / vec2f(0.2, 0.32); let slab = 1.0 - smoothstep(0.3, 1.0, dot(sd, sd));
  var o = c * rib * 0.88 * (1.0 - 0.25 * slab);
  let cav = (0.5 - c9A.y) * 3.0;
  let gd = abs(t.x - 0.478 + 0.01 * sin(t.y * 17.0)); let gul = (1.0 - smoothstep(0.01, 0.06, gd)) * (1.0 - smoothstep(0.7, 0.85, t.y));
  let m = ofMass(q);
  // outcrops break through the stands where the wall's own ribs stand proud
  let hold = m + 1.6 * (mix(nb.y, N0.y, 0.3) - 0.45) + 0.6 * cav - 0.25 * A.z + 0.25 * C.x + 0.5 * c9B.x + 0.7 * (1.0 - smoothstep(-20.0, 80.0, p.y)) + 0.5 * smoothstep(170.0, 250.0, p.y) + gul * 0.9 + 0.3;
  let dens = smoothstep(0.0, 0.45, hold);
  if (dens > 0.02) {
    let lit = 0.35 + 0.65 * saturate(0.3 + 1.1 * c9A.x);
    let W = ofStand(q, dx * ofS, dy * ofS, dens, false, lit, ofAmb(), frame.sunE.rgb * sunAtt(p));
    o = mix(o * (1.0 - 0.35 * dens), W.rgb, W.a);
  }
  return o;
}
// The shoulders and benches around the wall.
fn ofLand(c: vec3f, p: vec3f, N0: vec3f, dx: vec3f, dy: vec3f, own: f32) -> vec3f {
  let z = ofZone(p); if (z <= 0.0) { return c; }
  let q = p + ofO; let nb = dgBroad(p.xz, N0);
  let cav = dgCover(p.xz, 40.0).c.z * 2.0 - 1.0;
  let dens = smoothstep(-0.1, 0.45, ofMass(q) + 1.8 * (mix(nb.y, N0.y, 0.3) - 0.7) + 0.4 * cav + 0.5) * z;
  if (dens <= 0.02) { return c; }
  let lit = 0.3 + 0.7 * own * smoothstep(-0.2, 0.3, dot(nb, frame.sunDir.xyz));
  let W = ofStand(q, dx * ofS, dy * ofS, dens, nb.y > 0.88, lit, ofAmb(), frame.sunE.rgb * sunAtt(p));
  return mix(c * (1.0 - 0.4 * dens), W.rgb, W.a);
}
`;

export function dress(s) {
  const at = 'if (c9W > 0.0) { col = mix(col, c9Light(p, N0), c9W); }';
  if (
    ![
      'fn a9Frame(',
      'fn a9Tap(',
      'fn a9Dec(',
      'fn a9G(',
      'fn a9N3(',
      'var<private> a9F',
      'fn c9Light(',
      'fn dgBroad(',
      'fn dgCover(',
      'var own = ',
      'lSharp',
      at,
    ].every((a) => s.includes(a))
  )
    return s;
  s = s.replace(
    at,
    `if (c9W < 0.999) { col = ofLand(col, p, N0, dx, dy, own); }\n  if (c9W > 0.0) { col = mix(col, ofWall(c9Light(p, N0), p, N0, dx, dy), c9W); }`,
  );
  //
  s = s.replace(
    'c9A = textureSampleGrad(c9T, c9S, uv, 0, ga, gb);',
    `c9A = textureSampleGrad(c9T, c9S, uv, 0, ga, gb);
  let ofc = (1.0 - smoothstep(0.022, 0.05, abs(t.x - 0.478 + 0.006 * sin(t.y * 23.0)))) * (1.0 - smoothstep(0.66, 0.78, t.y));
  if (ofc > 0.0) { let u2 = uv + vec2f(0.16 * C9M.z, 0.0); c9A = mix(c9A, textureSampleGrad(c9T, c9S, u2, 0, ga, gb), ofc); c9B = mix(c9B, textureSampleGrad(c9T, c9S, u2, 1, ga, gb), ofc); }`,
  );
  //
  s = s.replace(
    'var D = (textureSampleGrad(c9D, rgRep, c9Q * s, c9G.xy * s, c9G.zw * s).xyz - 0.5) * 4.0;',
    'let ofg = s * vec2f(1.38, 0.75); var D = (textureSampleGrad(c9D, rgRep, c9Q * ofg, c9G.xy * ofg, c9G.zw * ofg).xyz - 0.5) * 4.0;',
  );
  s = s.replace('let q = vec2f(dot(p, T2), dot(p, V)) * w;', 'let q = vec2f(dot(p + ofO, T2), dot(p + ofO, V)) * w;');
  s = s.replace(
    'vec2f(dot(c9X, T2), dot(c9X, V)) * w, vec2f(dot(c9Y, T2), dot(c9Y, V)) * w',
    'vec2f(dot(c9X * ofS, T2), dot(c9X * ofS, V)) * w, vec2f(dot(c9Y * ofS, T2), dot(c9Y * ofS, V)) * w',
  );
  return s + CODE;
}
