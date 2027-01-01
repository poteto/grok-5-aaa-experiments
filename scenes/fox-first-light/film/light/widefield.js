export const WIDE_WGSL = /* wgsl */ `
// x floor of the valley, y height of the sightline over the crest in front, z weight of that crest, w steps of layers passed
fn flWideMap(p: vec3f) -> vec4f {
  let M = flP(81); let N = flP(82);
  let o = p.xz - M.xy; let r = max(length(o), 1.0);
  var a = atan2(o.y, o.x) - M.z; a = a - 6.2831853 * round(a / 6.2831853);
  let uv = vec2f(a / M.w * 0.5 + 0.5, log(max(r, N.x) / N.x) * N.y);
  return flWideTile(uv, 0.0);
}
// -1 on the shaded side of a mass of the range .. 1 on its lit side
fn flWideSide(p: vec3f) -> f32 { return flWideTile(p.xz / flP(1).z + 0.5, 1.0).x; }
// Share of the easing of warm beige on the middle slopes.
fn flWideMid(p: vec3f) -> f32 {
  let k = flP(85).z * flP(80).x;
  if (k <= 0.0) { return 0.0; }
  let d = length(p.xz - flP(81).xy);
  return k * smoothstep(250.0, 1100.0, d);
}
var<private> flWm: f32 = 0.0;
fn flWideWood(c: vec3f, m: f32) -> vec3f {
  if (m <= 0.0) { return c; }
  let l = flLum(c);
  let o = mix(c, l * vec3f(1.02, 0.99, 1.06), 0.55) * flP(88).x;
  return mix(c, o, saturate(m));
}
// Light on a face of the range, gathered onto one side of each mass. Ribs and couloirs keep their own relief.
fn flWideLit(p: vec3f, ng: vec3f, n: vec3f, o: f32, vis: f32) -> f32 {
  let S = flP(85); let k = S.x * flP(80).x;
  if (k <= 0.0) { return o; }
  let s = flWideSide(p);
  let K = flP(89).xyz;
  let g = dot(ng, K); let f = dot(n, K);
  let side = smoothstep(-0.3, 0.3, s + (g - 0.25) * 0.9);
  // raking response on the lit side: each rib turns through the light
  let x = max(mix(g, f, 0.6) + 0.12, 0.0);
  let rake = 1.9 * (1.0 - exp(-2.2 * x));
  let up = mix(0.85, 1.2, smoothstep(flP(45).w, flP(45).w + flP(46).x * 2.2, p.y));
  let lit = mix(o, max(rake * up * mix(0.45, 1.0, saturate(vis)), o * 0.8), 0.6) * S.w;
  // the shaded side keeps only the odd rib that turns hard to the light
  let dark = min(o, 1.0) * 0.35 * smoothstep(0.35, 0.7, f);
  // masses behind the leading summit recede
  let rec = mix(1.0, 0.6, smoothstep(1.05, 1.7, length(p.xz - flP(81).xy) / max(flP(89).w, 500.0)));
  return mix(o, mix(dark, lit, side) * rec, saturate(k));
}
fn flWideShade(p: vec3f) -> vec3f {
  let S = flP(85); let k = S.x * flP(80).x;
  if (k <= 0.0) { return vec3f(1.0); }
  let s = smoothstep(-0.35, 0.35, flWideSide(p));
  return mix(vec3f(1.0), mix(vec3f(0.9, 0.99, 1.2) * S.y, vec3f(1.0), s), saturate(k));
}
// Warmth given back to lit faces so it carries through the air.
fn flWideWarm(c: vec3f) -> vec3f {
  let k = flP(88).y * flP(80).x;
  if (k <= 0.0) { return c; }
  return c * mix(vec3f(1.0), vec3f(1.18, 0.97, 0.74), k);
}
// Weight of the lower faces of the range, between the foot and the alpine band.
fn flWideLower(p: vec3f) -> f32 {
  let F = flP(90); let k = F.x * flP(80).x;
  if (k <= 0.0) { return 0.0; }
  let r = length(p.xz - flP(81).xy);
  let R = flP(86);
  let h = (p.y - F.z) / max(R.x + R.y - F.z, 100.0);
  return k * smoothstep(F.y * 0.7, F.y * 1.05, r) * (1.0 - smoothstep(1.0, 1.3, r / max(flP(89).w, 500.0))) * smoothstep(0.03, 0.14, h) * (1.0 - smoothstep(0.45, 0.7, h));
}
// Gives the lower faces back some of the form the air takes: shade deepens, lit snow lifts, and each
// buttress leans to its lit or shaded side. fa is the share of ambient light.
fn flWideForm(c: vec3f, p: vec3f, n: vec3f, fa: f32) -> vec3f {
  let w = flWideLower(p);
  if (w <= 0.0) { return c; }
  let s = flWideSide(p);
  let g = dot(n, flP(89).xyz);
  let side = smoothstep(-0.5, 0.5, s * 0.6 + (g - 0.3) * 1.6);
  let lit = 1.0 - smoothstep(0.3, 0.85, fa);
  let gain = mix(0.72, 1.12, lit) * mix(0.82, 1.15, side);
  return c * max(mix(1.0, gain, w), 0.3);
}
// The nearer valley holds its depth and a little of the low warm light.
fn flWideNear(c: vec3f, d: f32, fa: f32) -> vec3f {
  let k = flP(90).w * flP(80).x;
  if (k <= 0.0 || d > 1600.0) { return c; }
  let w = k * smoothstep(80.0, 200.0, d) * (1.0 - smoothstep(700.0, 1500.0, d));
  let lit = 1.0 - smoothstep(0.3, 0.85, fa);
  return c * mix(vec3f(1.0), mix(vec3f(0.84, 0.82, 0.82), vec3f(1.08, 1.0, 0.9), lit), w);
}
// Surfaces lose a little of their own colour as they recede.
fn flWideFade(c: vec3f, p: vec3f, d: f32, keep: f32) -> vec3f {
  let k = flP(88).z * flP(80).x;
  if (k <= 0.0 || d < 100.0) { return c; }
  let w = saturate(k * smoothstep(2.5, 6.0, log2(d / 80.0))) * (1.0 - keep);
  return mix(c, vec3f(flLum(c)), w * 0.45);
}
// Breaks up the long edge of the wood's shade on snow behind the hunt. Lobes are laid out across the hunt
// camera's view and lean along the sun: in some, sun reaches on past the lip of the clearing into the wood;
// in others, shade comes forward over it. x sun let through, y share of sun kept.
fn flEdgeBreak(p: vec3f) -> vec2f {
  let E = flP(87);
  if (E.x <= 0.0) { return vec2f(0.0, 1.0); }
  let V = flP(33);
  let q = p.xz - flP(9).xz;
  let u = dot(q, V.xy);
  if (u <= E.z || u > E.w) { return vec2f(0.0, 1.0); }
  let across = vec2f(-V.y, V.x);
  let lh = normalize(frame.sunDir.xz);
  let lean = clamp(dot(lh, across) * dot(lh, V.xy) * 0.6, -0.2, 0.2);
  let a = dot(q, across) - V.z - (u - E.y) * lean;
  if (abs(a) > 12.0) { return vec2f(0.0, 1.0); }
  let n2 = textureSampleLevel(noiseTex, repeatSmp, vec2f(a / 1.6, u / 9.0) + 0.71, 0.0).g - 0.5;
  let n1 = textureSampleLevel(noiseTex, repeatSmp, vec2f(a / 5.0, u / 40.0) + 0.37, 0.0).r - 0.5;
  let s = sin(a * 3.9 + 1.0 + n1 * 2.0) * 0.9 + sin(a * 7.3 + 2.6) * 0.4 + n1 * 0.6 + n2 * 0.7;
  let k = (1.0 - smoothstep(8.0, 12.0, abs(a))) * saturate(E.x);
  let amp = clamp(E.x, 0.0, 1.5);
  // tongues of sun beyond the lip, narrowing as they go
  let far = E.y + (14.0 + 22.0 * saturate(s)) * amp;
  let open = smoothstep(0.0, 0.25, s - max(u - E.y, 0.0) * 0.012) * (1.0 - smoothstep(far * 0.8, far, u + n2 * 5.0)) * smoothstep(E.y - 1.5, E.y, u);
  // fingers of shade drawn forward over the lip
  let near_ = mix(E.y + 1.0, E.z, saturate(-s * 1.1) * min(amp, 1.0));
  let shut = smoothstep(0.05, 0.3, -s + (u - E.y) * 0.06) * smoothstep(near_, near_ + 0.8, u + n2 * 1.0) * (1.0 - smoothstep(E.w * 0.7, E.w, u));
  return vec2f(open * k * 0.75, 1.0 - shut * k * 0.85);
}
`;

export const WIDE_AIR = /* wgsl */ `
fn flWideAir(ro: vec3f, rd: vec3f, d: f32, od0: f32, c0: vec3f) -> FlAir {
  var o: FlAir;
  let A = flP(80); let N = flP(82); let R = flP(86); let Q = flP(88);
  let p = ro + rd * d;
  let m = flWideMap(p);
  let r = length(p.xz - flP(81).xy);
  let on = smoothstep(50.0, 180.0, r);
  // air over distance, held back in the nearer valley and stepping on with each layer passed
  let x = max(log2(max(d, 60.0) / 60.0), 0.0);
  let rng = smoothstep(R.z * 0.55, R.z * 0.95, r);
  let up = saturate((p.y - R.x) / R.y);
  let deep = smoothstep(300.0, 2000.0, r);
  var base = (0.011 * x * x + 0.03 * x) * A.y * mix(0.9, 1.0, deep);
  base += m.w * 0.08 * A.w * mix(0.6, 1.0, deep);
  let keep = saturate(flWideLower(p));
  let behind = smoothstep(1.0, 1.6, r / max(flP(89).w, 500.0));
  base *= mix(mix(1.0, R.w, smoothstep(0.1, 0.7, up) * rng), 1.7, behind);
  // cold air pooled along the valley floor
  let th = N.z * (0.3 + 0.7 * smoothstep(150.0, 2500.0, r));
  let nz = textureSampleLevel(noiseTex, repeatSmp, vec2f(dot(p.xz, vec2f(0.8, 0.6)) / 4000.0, p.y / 1200.0 + dot(p.xz, vec2f(-0.6, 0.8)) / 6000.0), 0.0).r;
  let vary = 0.65 + 0.7 * smoothstep(0.35, 0.65, nz);
  let h = max(p.y - m.x, 0.0);
  let grow = smoothstep(150.0, 2000.0, r);
  var low = 0.6 * A.z * grow * exp(-h / (th * vary));
  // and banked against the foot of the range
  let hf = max(p.y - R.x, 0.0) / (R.y * 0.16 * vary);
  low += 0.55 * Q.w * rng * exp(-hf * hf * 0.8 - hf * 0.4);
  // and just over the crest of whatever stands in front
  let hc = max(p.y - m.y, 0.0);
  let tc = (8.0 + r * 0.022) * vary;
  low += 0.4 * A.w * m.z * exp(-hc / tc) * mix(0.7, 1.0, deep) * mix(1.0, 0.5, smoothstep(0.3, 0.8, up) * rng);
  // the lower faces stand a little clearer of it than the foot below them
  base *= 1.0 - 0.3 * keep; low *= 1.0 - 0.45 * keep;
  // Valley mist, the same for every camera: pale mist lying in the gaps between layers and along the
  // valley floor, with a soft step of air for each layer passed. The upper faces stand clear of it.
  let VM = flP(118); let VC = flP(119);
  var vm = 0.0; var vs = 0.0;
  if (VM.x > 0.0) {
    let clearUp = 1.0 - smoothstep(0.02, 0.4, up);
    let reach = smoothstep(250.0, 900.0, r);
    // along the floor of the valley
    let tv = (18.0 + r * 0.045) * VM.y * vary;
    let floorM = exp(-h / tv) * smoothstep(300.0, 1500.0, r);
    // over the crest of whatever stands in front
    let crestM = m.z * exp(-hc / ((13.0 + r * 0.04) * VM.y * vary)) * reach;
    // in the gaps the engine found between layers
    var gapM = 0.0;
    if (r > 400.0) {
      let g = flGap(p.xz); let tg = (15.0 + r * 0.02) * VM.y;
      gapM = g.y * smoothstep(-tg * 0.6, tg, g.x + tg * 0.5 - p.y);
    }
    let patchy = 0.55 + 0.9 * smoothstep(0.3, 0.7, nz);
    vm = VM.x * (0.3 * floorM + 0.45 * crestM + 0.45 * gapM) * patchy * clearUp;
    // a step of air for every layer passed, and a little more with distance through the middle valley
    vs = VM.z * (0.06 * m.w * reach + 0.05 * smoothstep(350.0, 2600.0, r)) * mix(0.35, 1.0, clearUp);
    base += vs; low += vm;
  }
  var od = mix(od0, base + low, on);
  let cap = N.w + 0.3 * saturate(VM.x); let k0 = cap * 0.6;
  if (od > k0) { let e = cap - k0; od = k0 + e * (1.0 - exp(-(od - k0) / e)); }
  // colour: blue low down, paler and a touch warmer high up and toward the sun
  let Lo = flP(83); let Hi = flP(84);
  let share = low / max(base + low, 1e-3);
  let tw = saturate(dot(normalize(rd.xz + vec2f(1e-5, 0.0)), normalize(frame.sunDir.xz)) * 0.5 + 0.5);
  let far = smoothstep(0.5, 6.5, x);
  let c0n = c0 / max(flLum(c0), 1e-5);
  let c1n = mix(c0n, flP(69).rgb, 0.3 * (1.0 - deep));
  var hi = mix(c1n * flLum(Hi.rgb), Hi.rgb, smoothstep(2.0, 5.0, x)) * mix(0.8, 1.15, far);
  hi = mix(hi, flP(69).rgb * flLum(hi), saturate(Lo.w * (0.3 + 0.7 * tw * tw) * (0.35 + 0.65 * smoothstep(0.0, 0.2, rd.y))));
  let lo = mix(c1n * flLum(Lo.rgb), Lo.rgb, smoothstep(1.5, 4.5, x)) * mix(0.8, 1.1, far);
  var c = mix(hi, lo, saturate(share * 1.4)) * Hi.w;
  if (VM.x > 0.0) { c = mix(c, VC.rgb, saturate(vm / max(base + low, 1e-3) * 1.6) * VC.w); }
  // far land lying on the horizon melts into the sky behind it
  let hz = flP(70).w * rlHorizon(d, rd.y);
  if (hz > 0.0) {
    let sk = flSkyDawn(normalize(vec3f(rd.x, max(rd.y, 0.002), rd.z)), flP(29).w * 1.6, 0.0) * flP(74).x;
    c = mix(c, sk, hz); od = mix(od, 3.0, hz * hz);
  }
  c = mix(c0, c, on);
  let t = exp(-od);
  o.T = vec3f(t); o.L = c * (1.0 - t);
  return o;
}
`;
