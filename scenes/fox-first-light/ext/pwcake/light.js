import { OPTICS_WGSL, OPT_BOUNCE } from '../../modules/snow/optics.js';

const has = (c, ...f) => f.every((n) => c.includes(`fn ${n}(`));
export const filmLight = (c) =>
  c.includes('fn flP(i: i32) -> vec4f { return ex_light_data(i); }') &&
  has(c, 'flTap', 'flKeyFast', 'flHunt', 'flPool', 'flRoll', 'flLandAt', 'flSkyL', 'flBounceL', 'flAir', 'flMedia');

const FILM = (c) => /* wgsl */ `
fn praw(p: vec3f, taps: i32) -> f32 {
  var ci = cascadeIndex(viewDepth(p));
  for (var i = 0; i < 4; i++) {
    if (ci > 3) { break; }
    let s = flTap(ci, p, vec3f(0.0, 1.0, 0.0), 0.0, taps);
    if (s >= 0.0) { return s; }
    ci++;
  }
  return 1.0;
}
// Sun reaching a point, as the ground finds it: openings in the wood lift only the shade of distant casters.
fn pvis(p: vec3f, taps: i32) -> f32 {
  var s = praw(p, taps);
  if (s < 0.99) {
    let h = max(flHunt(p), flPool(p) * 0.94);
    if (h > s) { s = max(s, h * (1.0 - praw(p + frame.sunDir.xyz * 4.0, 1))); }
  }
  ${has(c, 'rlOpen') ? 'if (flP(92).x > 0.0) { return flMedia(p, s); }' : ''}
  s *= flKeyFast(p);
  ${has(c, 'flEdgeBreak') ? 'let eb = flEdgeBreak(p); if (eb.x > 0.0 || eb.y < 1.0) { s = max(s, eb.x) * eb.y; }' : ''}
  return s;
}
fn proll(x: f32) -> f32 { return flRoll(x); }
// Share of the snowfield around p that lies in sun: the clearing is mostly sunlit, as film/light solves it for bounce.
fn pfield(p: vec3f) -> f32 {
  let l = flLandAt(p.xz);
  let q = p + vec3f(0.0, 0.8, 0.0);
  return max(min(l.b.z, 1.2), 0.6 * step(0.001, flHunt(p))) * flKeyFast(q);
}
// gold in sun, blue in shade, and the hold on warmth: the occlusion pass's treatment of snow
fn psplit(d0: vec3f, a0: vec3f) -> vec3f {
  var d = d0; var a = a0;
  ${has(c, 'rlOpen') ? 'if (flP(92).x > 0.0) { d *= flP(94).rgb * flP(103).y; a *= flP(95).rgb * flP(103).y; }' : ''}
  let c = d + a;
  let fa = saturate(plm(a) / max(plm(c), 1e-5));
  var gd = flP(28).rgb; if (flP(77).g > 0.0) { gd *= flP(77).rgb; }
  var o = c * mix(gd, flP(29).rgb, fa);
  let hold = flP(75).y;
  if (hold > 0.0 && fa < 0.8) {
    let l = max(plm(o), 1e-5); let w = (o.r - o.b) / l; let over = max(w - ${has(c, 'rlOpen') ? 'max(0.42, flP(103).x)' : '0.42'}, 0.0);
    if (over > 0.0) { o = mix(o, vec3f(l), saturate(hold * (over - over / (1.0 + over * 3.0)) / max(w, 1e-3))); }
  }
  return o;
}
fn pair(c: vec3f, p: vec3f) -> vec3f { return ${has(c, 'flAirNear') ? 'flAirNear' : 'flAir'}(c, p); }
// The fill the coat receives from direction n, solved once a frame by film/light (flcEnv in film/light/coat.js).
fn pfur(n: vec3f, old: vec3f) -> vec3f {
  let k = flP(10).x; if (k <= 0.0) { return old; }
  let U = flP(40); let S = flP(41); let D = flP(42);
  ${has(c, 'giCoat') ? 'if (flP(52).w > 0.0) { let r0 = flP(15).w; return mix(old, giCoat(n) * select(1.0, r0, r0 > 0.0), k); }' : ''}
  let e = mix(S.rgb, select(D.rgb, U.rgb, n.y > 0.0), abs(n.y));
  let away = 1.0 - smoothstep(-0.8, 0.3, dot(n.xz, vec2f(S.w, D.w)));
  let r = flP(15).w;
  return mix(old, e * (1.0 - U.w * away * (0.75 - 0.25 * n.y)) * select(1.0, r, r > 0.0), k * 0.6);
}
// sun reaching the fox past the wood, as the coat finds it
fn popen(p: vec3f) -> f32 { return flMedia(p + frame.sunDir.xyz * 0.8, praw(p + frame.sunDir.xyz * 0.8, 4)); }
// the share of the sun and shade split that the occlusion pass gives the coat
fn pfsplit(d0: vec3f, a0: vec3f) -> vec3f {
  var d = d0; var a = a0; var gk = 1.0;
  ${has(c, 'rlOpen') ? 'if (flP(92).x > 0.0) { d *= flP(102).x; a *= flP(102).y; gk = flP(103).y; }' : ''}
  let c = (d + a) * gk; let fa = saturate(plm(a) / max(plm(c), 1e-5));
  let D = flP(28);
  return c * mix(vec3f(1.0), mix(D.rgb, flP(29).rgb, fa), D.w);
}
`;
const PLAIN = /* wgsl */ `
fn pvis(p: vec3f, taps: i32) -> f32 { return sunShadowCheap(p); }
fn proll(x: f32) -> f32 { let y = max(frame.sunDir.y, 0.06); let f0 = (0.6 * y + 0.4 * (y + 0.3) / 1.3) * 1.15; if (x <= f0) { return x; } return f0 * exp2(1.8 * tanh(log2(x / f0) / 1.8)); }
fn pfield(p: vec3f) -> f32 { return sunShadowCheap(p + vec3f(0.0, 0.8, 0.0)); }
fn psplit(d: vec3f, a: vec3f) -> vec3f { return d + a; }
fn pair(c: vec3f, p: vec3f) -> vec3f { return c; }
fn pfur(n: vec3f, old: vec3f) -> vec3f { return old; }
fn popen(p: vec3f) -> f32 { return 1.0; }
fn pfsplit(d: vec3f, a: vec3f) -> vec3f { return d + a; }
`;

export const lightWGSL = (c) =>
  (c.includes('fn optBrdf(') ? '' : OPTICS_WGSL + OPT_BOUNCE) +
  (filmLight(c) ? FILM(c) : PLAIN) +
  /* wgsl */ `
// gains the scene gives the ground's snow
fn pgain() -> vec2f { ${c.includes('params2:') ? 'return select(vec2f(1.0), frame.params2.xy, frame.params2.x > 0.0);' : 'return vec2f(1.06, 1.15);'} }
// The ground's soft key from the bright sky around the sun (modules/lighting/form.js), as modules/snow/shading.js applies it.
${
  c.includes('fn fmFill(')
    ? `fn pkey(n: vec3f) -> vec3f {
  if (frame.fm[0].w <= 0.0${filmLight(c) && has(c, 'giCoat') ? ' || flP(52).w > 0.0' : ''}) { return vec3f(1.0); }
  let kh = normalize(frame.fm[0].xz); let F = frame.fm[10];
  let face = dot(n.xz, kh) * 0.3 * F.x + F.w;
  return fmFill(face / (1.0 + abs(face)), 1.0, 0.2, frame.fm[11].w);
}
fn pwarm() -> vec3f { if (frame.fm[0].w <= 0.0) { return vec3f(1.0); } return mix(vec3f(1.0), vec3f(1.25, 1.0, 0.7) * 0.95, frame.fm[10].z); }`
    : `fn pkey(n: vec3f) -> vec3f { return vec3f(1.0); }
fn pwarm() -> vec3f { return vec3f(1.0); }`
}
fn phg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }

struct PSnow { d: vec3f, a: vec3f };
// Sky from above and light returned by the snowfield below, as the scene's own environment holds them.
fn penv(n: vec3f, field: f32) -> vec3f {
  ${filmLight(c) && has(c, 'giCoat') ? 'if (flP(52).w > 0.0) { return giCoat(n) * flP(94).w; }' : ''}
  let up = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let bo = vec3f(0.88, 0.91, 0.95) * (up + frame.sunColor.rgb * max(frame.sunDir.y, 0.03) / PI * field);
  let w = saturate(0.5 + 0.5 * n.y);
  return up * w + bo * (1.0 - w);
}
// A small body of snow of radius r. n: surface normal, ng: smooth normal, nb: facing of the body as a whole,
// V: openness to the sky,
// path: metres of snow between this point and the sun, loose: how porous it is.
// After the ground shader and the ground solver's clods: wrapped diffuse light, light crossing the body, sky in hollows.
fn psnow(n: vec3f, ng: vec3f, nb: vec3f, v: vec3f, r: f32, path: f32, V: f32, vis: f32, field: f32, comp: f32, relief: f32, loose: f32) -> PSnow {
  let L = frame.sunDir.xyz; let E = frame.sunColor.rgb; let G = pgain();
  var o: PSnow; o.d = vec3f(0.0);
  if (vis > 0.001) {
    let nl = dot(n, L); let ngl = dot(ng, L);
    let wr = clamp(optDiffuseRadius(comp).y * 1.6 / max(r, 0.002) + 0.3 * loose, 0.3, 0.9);
    let w0 = proll(max((ngl + wr) / (1.0 + wr), 0.0) * 0.45);
    let irr = max(w0 + 0.5 * (nl - ngl) * smoothstep(-wr, 0.2, ngl), 0.0);
    let nB = normalize(n + L * max(0.15 - nl, 0.0));
    let brdf = min(vec3f(0.6), optBrdf(nB, L, v, comp, 0.8));
    // light entering the far face: E * cos(lit face) / PI, as for rims in the ground shader and porous clods
    let thru = optTrans(max(path, 0.004), comp) * (1.0 - saturate(ngl + 0.2)) * mix(0.5 / PI, 0.32, loose) * (0.85 + 0.6 * pow(saturate(dot(v, -L)), 4.0));
    o.d = E * vis * G.x * (brdf * irr + thru) * pwarm();
  }
  // form under the sky, as the ground shader gives disturbed snow: each facet against the body it sits on
  let kd = normalize(vec3f(L.x, 0.9, L.z));
  let form = clamp(1.0 + 0.85 * relief * (dot(n - nb, kd) + 0.25 * (dot(nb, kd) - 0.3)), 0.65, 1.35);
  let open = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let sky = ${filmLight(c) && has(c, 'giCoat') ? 'select(mix(penv(n, field), open, 0.65) * form, penv(n, field), flP(52).w > 0.0)' : 'mix(penv(n, field), open, 0.65) * form'};
  // hollows between granules and against the fur
  let cav = snowCavity(V, 0.5, comp, 1.15);
  o.a = sky * cav * optAlbedo(comp) * G.y * pkey(nb);
  return o;
}
// Snow held in the fur shares the light of that fur. This is the light the coat gives snow caught in it
// (ambAt and the gSnow terms of modules/creature/shade.js): sky, fill returned by the sunlit snowfield from below
// and the sides, and wrapped sun. T0: ambient gain, fill, gain, direct gain. T1: fill on, knee, coat gain, cap.
fn pheld(n: vec3f, ng: vec3f, nb: vec3f, V: f32, vis: f32, open: f32, relief: f32, T0: vec4f, T1: vec4f) -> vec3f {
  let L = frame.sunDir.xyz; let E = frame.sunColor.rgb / PI; let el = plm(E);
  let lh = normalize(vec3f(L.x, 0.0, L.z) + vec3f(1e-5, 0.0, 0.0));
  let nf = normalize(mix(nb, ng, 0.5));
  let shape = (0.75 - 0.45 * nf.y) * (1.0 + 0.3 * dot(nf, lh));
  let amb = pfur(nf, skyIrradiance(nf) * T0.x + mix(vec3f(el), E, 0.45) * (T1.x * T0.y * shape));
  let ambS = mix(amb, vec3f(plm(amb)) * vec3f(1.03, 1.0, 0.97), 0.6);
  let S = vec3f(0.82, 0.84, 0.88);
  let a = S * ambS * (1.35 * T0.z * 0.95);
  let ndl = dot(ng, L);
  var d = S * E * (0.6 * saturate((ndl + 0.4) / 1.4) * 0.8 * max(vis, 0.15 * open * 0.4));
  let kn = 0.6 * T1.y * max(el, 0.3); let ld = plm(d);
  if (T1.y > 0.0 && ld > kn) { let x = (ld - kn) / kn; d *= kn * (1.0 + x / (1.0 + x * 0.8)) / ld; }
  d *= T0.w;
  var c = pfsplit(d, a) * T1.z;
  if (T1.w > 0.0) { let l = max(plm(c), 1e-5); let x = max(l - T1.w, 0.0); c *= (min(l, T1.w) + x / (1.0 + 1.5 * x / T1.w)) / l; }
  // gentle form under that light, in stops around the mean
  let kd = normalize(vec3f(L.x * 0.7, 1.0, L.z * 0.7));
  let ev = relief * (1.3 * dot(n - nb, kd) + 0.35 * (ng.y - 0.4)) - (1.0 - V) * 1.2 + 0.1;
  let deep = exp(-vec3f(1.0, 0.8, 0.6) * max(-ev, 0.0) * 0.25);
  return c * exp2(clamp(ev, -0.7, 0.3)) * deep / deep.g;
}
// Radiance of flat open snow at p, in sun and from the sky alone: the measure for powder in the air.
${
  has(c, 'flLightV', 'flSurf', 'flLandAt')
    ? `fn pground(p: vec3f, v: vec3f) -> PSnow {
  var s = flSurf(p, vec3f(0.0, 1.0, 0.0), vec3f(0.93, 0.95, 0.97)); s.snow = 1.0; s.rough = 0.6; s.f0 = 0.018;
  let r = flLightV(s, v, 1.0, flLandAt(p.xz));
  var o: PSnow; o.d = r.direct; o.a = r.ambient; return o;
}`
    : `fn pground(p: vec3f, v: vec3f) -> PSnow {
  let y = max(frame.sunDir.y, 0.06); var o: PSnow;
  o.d = frame.sunColor.rgb * (0.6 * y + 0.4 * (y + 0.3) / 1.3) / PI; o.a = skyIrradiance(vec3f(0.0, 1.0, 0.0)) * 1.1; return o;
}`
}
// Fine powder in the air, about as bright as the snow it came from. thru: share of the sun that crosses the cloud.
fn pcloud(p: vec3f, G: PSnow, vis: f32, thru: f32, gain: f32, sat_: f32) -> vec3f {
  let cs = dot(normalize(p - frame.camPos.xyz), frame.sunDir.xyz);
  // a mild forward lobe, eased
  let ph = phg(cs, 0.45) / phg(0.0, 0.45);
  let ex = max(ph - 1.0, 0.0);
  let fwd = (0.85 + 0.15 * min(ph, 1.0)) * (1.0 + 0.5 * ex / (1.5 + ex));
  let c = psplit(G.d * (vis * thru * fwd * gain), G.a * (0.95 + 0.1 * thru));
  return max(mix(vec3f(plm(c)), c, sat_), vec3f(0.0));
}
// Powder in the air scatters light many times over and reads whiter than the ground under a low sun.
fn pwhite(c: vec3f, sat_: f32, cool: f32) -> vec3f {
  let l = plm(c);
  return max(mix(vec3f(l), c, sat_), vec3f(0.0)) * mix(vec3f(1.0), vec3f(0.95, 1.0, 1.07), cool);
}
`;
