import { COAT_FIT } from './coatfit.js';
import { lookUniforms, lookLight } from '../decorate/look/shade.js';
import { FG_SHADE } from '../forge/groomk/hook.js';
export const SS = 1024;

export const UNIFORMS = lookUniforms(/* wgsl */ `
struct Eye {
  center: vec4f,  // xyz rest, w radius
  gaze: vec4f,    // w irisR
  up: vec4f,      // w depth
  iris: vec4f,    // w bulge
  outer: vec4f,   // w bone
  pupil: vec4f,   // xy half size
  axis: vec4f,    // w halfW
  tang: vec4f,    // w up
  lid: vec4f,     // x down, y blink side
};
struct U {
  lvp: mat4x4f,     // world -> body light clip
  light: vec4f,     // xyz toward light, w debug
  lightCol: vec4f,  // rgb irradiance, w light depth range
  center: vec4f,    // xyz, w radius
  look: vec4f,      // spec, scatter, trans, shadow
  look2: vec4f,     // rough, taper, wtaper, frame seed
  skin: vec4f,      // blink(+z), blink(-z), breath m, pupil
  flags: vec4f,     // eyes on, fur shadow on, fur on, inertia
  volLo: vec4f,     // w cell
  volInv: vec4f,    // 1/extent, w vmax
  hvLo: vec4f,
  hvInv: vec4f,
  nose: vec4f,      // xyz rest, w size
  noseF: vec4f,     // w fill strength
  noseU: vec4f,     // w pose-form table base
  misc: vec4f,      // mesh n, head bone, px per metre at 1m, dbg mode
  counts: vec4u,    // K, KW, coat count, total
  ground: vec4f,    // y, 0
  eyes: array<Eye, 2>,
  tune: vec4f,      // ambient gain, diffuse wrap, buried-fibre darkening, dark-coat deepening
  tune2: vec4f,     // clump variation, dark-coat specular, snow contact, fibre diffuse share
  tune3: vec4f,     // ear cup shading, resolution of studio mapping, min strand px, scene fill
  tune4: vec4f,     // wet nose, softer eyes, lock gathering, coat relief (scene only)
  fA: vec4f,        // form key, fitted response mix, rim, fitted gain
  fB: vec4f,        // sheen, eye readability, warmth, highlight knee
  fC: vec4f,        // form strength, soft glow, ambient gain, strand unshrink
  cc: vec4f,        // coat contact: amount, count, automatic ground amount, ground y (explicit) or offset
  cc2: vec4f,       // explicit ground, snow on head, pose-form shapes, strand follow
  con: array<vec4f, 24>,   // per contact: plane|sphere, anchor+amount, kind+reach
  pw: array<vec4f, 12>,    // pose-form weights, current then previous
  ms: array<vec4f, 14>,    // anatomical masses: centre+gain, half extents+bone
  fD: vec4f,        // directional fill mix, fill gain, occlusion exponent, body glow scale
  fE: vec4f,        // tail transmission, streak contrast, saturation, desat
  m0: vec4f,        // iris gain, iris saturation, pupil width, glint
  m1: vec4f,        // lid brightening, coat saturation, coat gain, coat hue
  m2: vec4f,        // coat contrast, ambient scale, pale gain, fill cooling
  m3: vec4f,        // variation amount, frequency, leg lift, iris lift in shade
  m4: vec4f,        // pale warmth, deepening, warm fill on legs, ear darkening
  m5: vec4f,        // tail rim, guard-hair flecks, hue spread, direct scale
  m6: vec4f,        // rear gain, front gain, tail gain, tail saturation
  m7: vec4f,        // top gain, underside gain, leg saturation, front saturation
  m8: vec4f,        // trunk frame in rest space
  n0: vec4f,        // rear saturation, head gain, head saturation, hollow depth
  n1: vec4f,        // eye socket shading, rim pigment, nose gain, ear cup contrast
  n2: vec4f,        // dark gaps, rear texture, occlusion floor, ruff paling
  n3: vec4f,        // rim kept off undersides, lift of black stockings, direct light on the tail
};
fn bodyW(b: u32) -> f32 { if (b == 5u) { return 0.8; } if (b == 6u) { return 0.55; } if (b == 7u) { return 0.25; } return select(1.0, 0.0, b >= 8u && b < 16u); }

@group(2) @binding(0) var<uniform> u: U;
`);

export const LIGHTING = lookLight(/* wgsl */ `
${COAT_FIT}
@group(2) @binding(1) var bodyMap: texture_depth_2d;
@group(2) @binding(2) var worldVis: texture_2d<f32>;
@group(2) @binding(3) var volT: texture_3d<f32>;
@group(2) @binding(4) var hvolT: texture_3d<f32>;

fn lightUV(p: vec3f) -> vec3f { let c = u.lvp * vec4f(p, 1.0); return vec3f(c.xy * vec2f(0.5, -0.5) + 0.5, c.z); }
fn sunVisWorld(p: vec3f) -> f32 {
  if (u.light.w > 0.5) { return 1.0; }
  return textureSampleLevel(worldVis, linearSmp, lightUV(p).xy, 0.0).r;
}
fn dbk() -> f32 { return u.tune3.y; }
// x: visibility past the body, y: softer version that lets scattered light wrap around the terminator
fn bodyVis(p: vec3f, n: vec3f, rad: f32) -> vec2f {
  if (u.flags.y < 0.5) { return vec2f(1.0); }
  let rng = u.lightCol.w; let ndl = dot(n, u.light.xyz);
  let c = lightUV(p + n * (0.003 * (1.0 - 0.5 * saturate(ndl)) + 0.001));
  let z = c.z + 0.0025 / rng;
  let r = rad / rng;
  var s = textureSampleCompareLevel(bodyMap, shadowSmp, c.xy + vec2f(r, 0.5 * r), z);
  s += textureSampleCompareLevel(bodyMap, shadowSmp, c.xy - vec2f(r, 0.5 * r), z);
  s += textureSampleCompareLevel(bodyMap, shadowSmp, c.xy + vec2f(-0.5 * r, r), z);
  s += textureSampleCompareLevel(bodyMap, shadowSmp, c.xy - vec2f(-0.5 * r, r), z);
  s *= 0.25;
  if (s > 0.999) { return vec2f(1.0); }
  let g = smoothstep(-0.6, -0.1, ndl);
  if (g <= 0.0) { return vec2f(s); }
  let tc = clamp(vec2i(c.xy * ${SS}.0), vec2i(0), vec2i(${SS - 1}));
  let dd = (textureLoad(bodyMap, tc, 0) - c.z) * rng;
  let pen = exp(-max(dd, 0.0) / (0.012 + 0.012 * u.tune3.w));
  let r2 = 0.006 / rng; let z2 = c.z + 0.003 / rng;
  let w = 0.5 * (textureSampleCompareLevel(bodyMap, shadowSmp, c.xy + vec2f(r2), z2) + textureSampleCompareLevel(bodyMap, shadowSmp, c.xy - vec2f(r2), z2));
  return vec2f(s, max(s, max(pen, w) * g));
}
fn dens(q: vec3f) -> f32 { let t = (q - u.volLo.xyz) * u.volInv.xyz; let e = textureSampleLevel(volT, linearSmp, t, 0.0).r; return e * e * u.volInv.w; }
fn hdens(q: vec3f) -> f32 { let e = textureSampleLevel(hvolT, linearSmp, (q - u.hvLo.xyz) * u.hvInv.xyz, 0.0).r; return e * e * u.volInv.w; }
// optical depth through the coat in rest space; the volume already holds the 0.64 calibration
fn coatTau(q: vec3f, d: vec3f) -> f32 {
  if (u.flags.y < 0.5 || u.flags.z < 0.5) { return 0.0; }
  // Only the coat near the sample is marched in rest space; occlusion by other body parts comes from the posed body map.
  let hq = abs((q - u.hvLo.xyz) * u.hvInv.xyz - 0.5);
  var t = 0.0; var s: f32; var st: f32;
  if (max(max(hq.x, hq.y), hq.z) < 0.38) {
    s = 0.6 * u.hvLo.w; st = 1.3 * u.hvLo.w;
    for (var i = 0; i < 10; i++) { t += hdens(q + d * (s + 0.5 * st)) * st; s += st; st *= 1.3; }
    t += dens(q + d * (s + 0.012)) * 0.024;
  } else {
    s = 0.6 * u.volLo.w; st = max(1.3 * u.volLo.w, 0.005);
    for (var i = 0; i < 8; i++) { t += dens(q + d * (s + 0.5 * st)) * st * select(1.0, 0.7, i > 5); s += st; st *= 1.28; }
  }
  return t * u.look.w;
}
const LW = vec3f(0.2126, 0.7152, 0.0722);
fn ambAt(n: vec3f) -> vec3f {
  if (u.light.w > 0.5) { return dbk() * mix(vec3f(0.28, 0.28, 0.285), vec3f(0.31, 0.325, 0.35), saturate(0.5 + 0.5 * n.y)); }
  // Fill from sunlit snow and the bright sky around a low sun. It comes mostly from below and the sides,
  // leans a little toward the sun's azimuth so shaded forms stay modelled, and is close to neutral.
  let f = u.tune3.w;
  let s = skyIrradiance(n) * u.tune.x;
  let E = u.lightCol.rgb / PI; let el = dot(E, LW);
  let lh = normalize(vec3f(u.light.x, 0.0, u.light.z) + vec3f(1e-5, 0.0, 0.0));
  let shape = (0.75 - 0.45 * n.y) * (1.0 + 0.3 * dot(n, lh));
  return s + mix(vec3f(el), E, 0.45) * (f * u.noseF.w * shape);
}
var<private> gBody: f32 = 0.0;   // 1 on the coat behind the head
// Fill light of the inherited coat: the sky half around the sun leads, the underside falls off.
fn ambDir(C: vec3f, N: vec3f, ao: f32) -> vec3f {
  let L = u.light.xyz; let white = paleOf(C);
  let up = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let snowL = vec3f(0.86, 0.88, 0.92) * (up + u.lightCol.rgb * max(L.y, 0.0) / PI * 0.6);
  var env = mix(skyIrradiance(N), snowL, saturate(0.5 - 0.5 * N.y) * 0.4) + snowL * 0.32 * white;
  env *= mix(vec3f(1.07, 1.0, 0.91), vec3f(1.0), white);
  let key = saturate(dot(N, normalize(vec3f(L.x + 1e-5, 0.5, L.z))) * 0.65 + 0.5 + 0.25 * gForm);
  let k0 = 0.42 + 1.4 * key * (0.6 + 0.4 * key) - 0.4 * smoothstep(0.6, 1.0, key);
  env *= mix(mix(0.85 + 0.3 * key, k0, u.m8.w), 0.72 + 0.55 * key, white);
  env *= mix(mix(1.0, 0.68 + 0.62 * saturate(N.y * 0.8 + 0.5), u.m8.w), 0.85 + 0.3 * saturate(N.y * 0.7 + 0.5), white);
  let vis = pow(saturate(ao * 1.1), u.fD.z * mix(1.0, 0.6, white));
  let occ = vec3f(vis) + (1.0 - vis) * C * mix(0.7, 0.9, white) * (0.35 + 0.65 * vis);
  var a = env * occ * u.fD.y;
  let front = smoothstep(-0.1, 0.7, dot(hflat(gView), hflat(L)));
  let low = saturate(0.45 - N.y * 0.9);
  let dim = 1.0 - 0.6 * smoothstep(0.2, 0.8, dot(a, LW) / max(dot(up, LW) * u.fD.y, 1e-4));
  a += mix(snowL, vec3f(dot(snowL, LW)) * vec3f(1.14, 1.0, 0.84), 0.8) * (0.3 * low * low * dim * (1.0 - 0.9 * front) * (1.0 - white) * mix(1.0, u.m4.z, darkK(C)) * u.fD.y) * (occ * occ * 0.7 + occ * 0.3);
  return C * a * exp2(0.5 * clamp(gForm, -1.2, 1.2) * u.fC.x);
}
fn ambT(C0: vec3f, N: vec3f, ao0: f32) -> vec3f {
  let ao = mix(ao0, max(ao0, 0.75), u.n2.z * gBody);
  var o = ambT0(C0, N, ao);
  if (u.fD.x > 0.0 && gBody > 0.0 && earMode == 0u) { o = mix(o, ambDir(C0, N, ao), u.fD.x * gBody); }
  let pw = paleOf(C0); let cw = u.m2.w - u.m4.x * pw;
  let t = vec3f(1.0 - cw, 1.0, 1.0 + cw);
  return o * t / dot(t, LW) * u.m2.y * mix(1.0, u.m2.z, pw);
}
fn ambT0(C: vec3f, N: vec3f, ao: f32) -> vec3f {
  let f = u.tune3.w;
  // fur passes some light around in every direction, so its fill is less one-sided than a surface's
  let a = ambAt(normalize(N * vec3f(1.0, 1.0 - 0.5 * f * (1.0 - saturate(u.fA.x)), 1.0) + vec3f(0.0, 1e-3, 0.0)));
  // on the long coat keep more of the groom's own occlusion, at about the same average
  let g = min(1.0, u.tune4.w * grainK.x) * f; let aoL = mix(ao, sqrt(ao), f * (1.0 - 0.7 * g)) * (1.0 + 0.07 * g);
  let base = C * a * mix(ao * C, vec3f(aoL), 0.6 - 0.15 * f);
  if (u.fA.x <= 0.0) { return base; }
  let pale = paleOf(C); let k = max(formKey(N, pale), 0.15);
  // dimmer parts deepen in hue, as light there has crossed more fibres
  let hue = C / max(max(C.r, max(C.g, C.b)), 1e-3);
  let deep = mix(vec3f(1.0), pow(max(hue, vec3f(0.08)), vec3f(u.m4.y)), saturate((1.0 - k) * 0.8) * (1.0 - faceK) * (1.0 - pale));
  return base * deep * (k * u.fC.z);
}
fn macroD(ndl: f32) -> f32 { return saturate((ndl + u.tune.y) / (1.0 + u.tune.y)); }
var<private> earMode: u32;   // 0 coat, 1 outer ear, 2 inner ear
var<private> cup: f32;
var<private> grainK: vec2f;   // x share of long coat, y -1 tucked below .. 1 standing out of the nearby coat
// share of the coat that counts as dark guard hair
var<private> faceK: f32; var<private> openSun: f32;
var<private> gForm: f32 = 0.0;    // modelling in stops: -1 hollow .. 1 lit crest
var<private> gH: f32 = 0.5;       // height in the coat
var<private> gTail: f32 = 0.0;
var<private> gSnow: f32 = 0.0;    // settled snow
var<private> gSeed: f32 = 0.5;
var<private> gView: vec3f = vec3f(0.0, 0.0, 1.0);
fn paleOf(c: vec3f) -> f32 { let mx = max(max(c.r, c.g), max(c.b, 1e-4)); let s = (mx - min(min(c.r, c.g), c.b)) / mx; return smoothstep(0.25, 0.6, dot(c, LW)) * (1.0 - smoothstep(0.3, 0.65, s)); }
fn hollowK(g: f32) -> f32 { return select(g, g * u.n0.w, g < 0.0); }
fn hflat(v: vec3f) -> vec3f { return normalize(vec3f(v.x + 1e-5, 0.0, v.z)); }
// Directional ambient: the brighter sky around the sun, tipped up, models the body on its shaded side.
fn formKey(N: vec3f, pale: f32) -> f32 {
  let back = 1.0 - smoothstep(-0.1, 0.7, dot(hflat(gView), hflat(u.light.xyz)));
  return exp2(clamp(gForm, -1.5, 1.3) * u.fC.x * u.fA.x * mix(1.0, 0.5, pale) * mix(0.3, 1.0, back));
}     // 1 on short face fur
fn darkK(C: vec3f) -> f32 { return (1.0 - smoothstep(0.05, 0.1, dot(C, LW))) * (1.0 - 0.7 * faceK); }
fn coatC(C: vec3f) -> vec3f { let k = u.tune.w * darkK(C) * select(1.0, u.m4.w, earMode > 0u); return mix(C, vec3f(dot(C, LW)), min(1.0, k * 1.3)) * (1.0 - k); }
// snow packed around the paws keeps light out of the lowest fur
fn contactK(p: vec3f) -> f32 { return mix(1.0, mix(0.4, 1.0, smoothstep(0.0, 0.045, p.y - u.ground.x)), u.tune2.z); }
fn scatterT(C: vec3f, ndl: f32, tau: f32, direct: f32, vis: vec2f) -> vec3f {
  let dk = 0.35 * tau * 0.7 / max(u.look.y, 0.05);
  let m = min(1.0, 0.85 * exp(-0.12 * tau) * mix(1.0, saturate(0.5 + 0.9 * ndl), 0.6));
  let ms = pow(clamp(C, vec3f(0.005), vec3f(1.0)), vec3f(min(dk, 30.0))) * m;
  if (earMode == 2u) { // white hair inside the ear cup: pale fibres would otherwise fill every shadow
    let k = u.tune3.x;
    return max(vec3f(direct * vis.x), ms * vis.y * mix(1.0, 0.45, k)) * (1.0 - k * 0.55 * cup);
  }
  // in the scene some sun-coloured light diffuses through the coat at the edge of cast shadows
  let f = u.tune3.w;
  let leak = f * 0.12 * pow(sqrt(clamp(C, vec3f(0.04), vec3f(1.0))), vec3f(min(0.6 + 0.25 * dk, 8.0))) * saturate(0.55 + 0.8 * ndl);
  return max(max(vec3f(direct * vis.x), ms * vis.y), leak * openSun * max(vis.y, 0.6 * f));
}
struct Lit { c: vec3f, amb: f32 };
// Direct light from the fitted coat response, per unit of what lit() scales.
fn fitted(C: vec3f, N: vec3f, V: vec3f, tau: f32, vis: vec2f, h: f32, rimOK: f32) -> vec3f {
  let L = u.light.xyz; let nl = dot(N, L); let nv = dot(N, V); let ct = -dot(L, V);
  let Cf = max(C, vec3f(0.02));
  let sp = (clamp(1.0 - nl * nl, 0.0, 1.0) * 0.34 + 0.06) * mix(0.4, 1.0, gTail);
  let hl = mix(h, 1.0, 0.09 * gTail);
  let r1 = coatResponse(nl - sp * 0.75, nv, ct, hl, Cf); let r2 = coatResponse(nl + sp * 0.75, nv, ct, hl, Cf);
  var cr = CoatR((r1.d + r2.d) * 0.5, (r1.t + r2.t) * 0.5);
  let tauAvg = 2.2 * pow(max(1.0 - h, 1e-3), 1.1) / max(nl, 0.3);
  cr = coatRelief(cr, (min(tau, 8.0) - tauAvg) * 0.9 * mix(0.6, 0.3, gTail) * smoothstep(0.0, 0.35, nl), Cf);
  let lc = max(dot(Cf, LW), 1e-4);
  let sat3 = pow(Cf / max(max(Cf.r, Cf.g), Cf.b), vec3f(0.35 * u.fB.z));
  let d = cr.d * sat3 / max(dot(sat3 * Cf, LW) / lc, 0.3);
  var t = mix(cr.t, vec3f(dot(cr.t * Cf, LW) / lc), 0.3 * u.fB.z);
  let vis2 = mix(mix(max(vis.y, 0.45 * openSun), vis.y, smoothstep(0.05, 0.4, nl)), max(vis.y, 0.6 * openSun), gTail);
  let sun = u.lightCol.rgb * (vis2 * u.fA.w / max(u.flags.w, 0.05));
  let edge = 1.0 - smoothstep(0.0, 0.65, nv);
  // fine rim: forward scattering through sunlit outer fibres seen edge-on, tinted by the pigment and rolled off
  let tf = exp(-0.9 * tau) * vis.x * smoothstep(0.0, 0.8, ct) * edge * edge * smoothstep(0.45, 1.0, h) * (0.4 + 1.3 * gSeed);
  let bk = select(0.0, gBody, u.fD.x > 0.0);
  let rimC = mix(mix(Cf, sqrt(Cf) * 0.6, 0.45), pow(Cf, vec3f(0.3)), bk * u.fE.x);
  let rp = mix(rimC, clamp(Cf / max(max(Cf.r, Cf.g), 0.02), vec3f(0.0), vec3f(1.0)) * 0.75, u.n1.y);
  var tr = sun * mix(t, vec3f(dot(t, LW)), u.n1.y) * rp * ((0.25 + 0.9 * edge) * mix(0.55, 1.2, smoothstep(0.2, 1.0, h)) * (0.6 + 0.8 * gSeed)) + u.lightCol.rgb / PI * rp * (2.2 * tf * (1.0 - 0.5 * gTail));
  tr *= u.fA.z * rimOK * (1.0 + bk * u.fE.x * mix(0.3, u.m5.x, gTail));
  tr = tr / (1.0 + dot(tr, LW) / max(0.7 * dot(u.lightCol.rgb, LW) / PI, 0.05));
  // broad warm diffusion into the shaded side
  let nlb = dot(N, normalize(L + vec3f(0.0, 0.35, 0.0))) + 0.4 * gForm;
  let softT = smoothstep(-0.2, 0.6, ct) * (1.0 - 0.75 * smoothstep(0.1, 1.0, nv)) * smoothstep(-1.1, 0.3, nlb);
  let gl = (1.0 - 0.8 * u.n3.x * (1.0 - smoothstep(-0.6, 0.35, N.y))) * u.lightCol.rgb / PI * C * vec3f(1.05, 1.0, 0.9) * (0.12 * u.fC.y * mix(1.0, u.fD.w, bk) * softT * softT * openSun * mix(0.5, 1.0, vis.y) * mix(0.5, 1.2, h) * (1.0 - 0.6 * paleOf(C)));
  let rel = exp2(0.3 * gForm * u.fC.x);
  return sun * d * Cf * rel + tr + gl;
}
fn knee(c: vec3f, pale: f32) -> vec3f {
  if (u.fB.w <= 0.0) { return c; }
  let l = dot(c, LW); let k = mix(1.0, 0.6, pale) * u.fB.w * max(dot(u.lightCol.rgb, LW) / PI, 0.3);
  if (l <= k) { return c; }
  let x = (l - k) / k; return c * (k * (1.0 + x / (1.0 + x * 0.8)) / l);
}
var<private> gLeg: f32 = 0.0;
var<private> gCoat: f32 = 0.0; var<private> gZone: vec2f = vec2f(1.0); var<private> gZ0: vec2f = vec2f(1.0);
fn zoneAt(p: vec3f, nr: vec3f) {
  let f = (p.x - u.m8.x) / max(u.m8.y - u.m8.x, 0.05); let body = (1.0 - gTail) * smoothstep(-0.24, -0.12, p.y - u.m8.z);
  let fr = smoothstep(0.55, 0.9, f) * (1.0 - smoothstep(1.2, 1.5, f)); let re = 1.0 - smoothstep(0.05, 0.45, f);
  var g = mix(1.0, mix(1.0, u.m6.x, re) * mix(1.0, u.m6.y, fr) * mix(u.m7.y, 1.0, smoothstep(-0.7, 0.0, nr.y)) * mix(1.0, u.m7.x, smoothstep(0.2, 0.8, nr.y)), body);
  var s = mix(1.0, u.m7.w, fr * body);
  g *= mix(1.0, u.m6.z, gTail); s *= mix(1.0, u.m6.w, gTail);
  s *= mix(1.0, u.n0.x, re * body);
  let hd = smoothstep(0.2, 0.28, p.x) * smoothstep(0.22, 0.28, p.y) * select(1.0, 0.0, earMode > 0u);
  g *= mix(1.0, u.n0.y, hd); s *= mix(1.0, u.n0.z, hd);
  if (hd > 0.0 && u.n1.x > 0.0) {
    let e = u.eyes[select(0u, 1u, distance(p, u.eyes[1].center.xyz) < distance(p, u.eyes[0].center.xyz))].center;
    let sk = (1.0 - smoothstep(1.2, 3.2, distance(p, e.xyz) / max(e.w, 1e-3))) * u.n1.x;
    g *= 1.0 - 0.6 * sk; s *= 1.0 + 0.3 * sk;
  }
  if (hd > 0.0 && u.n2.w > 0.0) { // pale straw cheek ruff
    let e = u.eyes[0].center.xyz; let rf = hd * (1.0 - smoothstep(e.x - 0.045, e.x - 0.01, p.x)) * (1.0 - smoothstep(e.y - 0.02, e.y + 0.005, p.y)) * smoothstep(0.012, 0.03, abs(p.z)) * u.n2.w;
    g *= 1.0 + 0.4 * rf; s *= 1.0 - 0.45 * rf;
  }
  gZ0 = vec2f(g, s);
}
fn setZoneC(col: vec3f) {
  let pl = paleOf(col); let g = gZ0.x; let s = gZ0.y;
  gZone = vec2f(mix(1.0, g, 1.0 - pl), mix(1.0, s, 1.0 - pl) * mix(1.0, u.m7.z, darkK(col)));
}
fn setZone(p: vec3f, nr: vec3f, col: vec3f) { zoneAt(p, nr); setZoneC(col); }
fn gradeCoat(c: vec3f) -> vec3f {
  if (gCoat <= 0.0) { return c; }
  let l = max(dot(c, LW), 1e-5);
  var o = max(mix(vec3f(l), c, u.m1.y * gZone.y), vec3f(0.0)) * gZone.x;
  // hue: positive turns orange toward yellow
  o = o * vec3f(1.0, 1.0 + u.m1.w, 1.0 - 0.5 * u.m1.w); o *= l * gZone.x / max(dot(o, LW), 1e-5);
  let piv = 0.12 * max(dot(u.lightCol.rgb, LW) / PI, 0.2);
  return o * u.m1.z * clamp(pow(l / piv, u.m2.x), 0.4, 2.5);
}
var<private> gSeat: vec4f = vec4f(1.0, 1.0, 0.0, 1.0); // x fill gain, y fill saturation, z weight, w share of leaked sun kept
var<private> gSock: vec3f = vec3f(0.0);
// Seats the coat in the light (modules/lighting/form.js): fur lit only by sky and snow loses some orange and
// brightness and is modelled toward the bright sky, while direct sun keeps its richness. Once per strand.
${FG_SHADE}
fn seatAt(p: vec3f, N: vec3f, C: vec3f, jit: f32) {
  gSeat = vec4f(1.0, 1.0, 0.0, 1.0); gSock = vec3f(0.0);
  if (frame.fm[5].x <= 0.0 || u.light.w > 0.5) { return; }
  let A = frame.fm[5]; let B = frame.fm[6]; let S = frame.fm[7]; let Q = frame.fm[8];
  let K = normalize(hflat(frame.fm[0].xyz) + vec3f(0.0, frame.fm[9].z, 0.0));
  let side = clamp(dot(fgFill(N), K) * 1.3 + B.y + 0.25 * clamp(gForm, -1.0, 1.0), -1.0, 1.0);
  let f = (p.x - u.m8.x) / max(u.m8.y - u.m8.x, 0.05);
  let mott = (vnoise3(p * vec3f(6.0, 9.0, 8.0) + 21.0) - 0.5) * 2.6 * gBody;
  let pale = paleOf(C); let dn = u.m8.z - p.y;
  let w = A.x * mix(B.z, 1.0, gBody) * select(1.0, 0.5, earMode > 0u) * mix(1.0, S.w, gTail);
  let wc = w * (1.0 - 0.8 * pale);
  let rear = mix(0.8, 1.3, max(gTail, 1.0 - smoothstep(0.1, 0.6, f)));
  let g = exp2(wc * (-A.z + B.x * side + 0.6 * B.w * mott));
  let sat = max(0.3, 1.0 - wc * (A.y * rear * (1.0 - 0.5 * side) - B.w * mott));
  gSeat = vec4f(g, sat, w, 1.0 - saturate(S.z * w) * (1.0 - smoothstep(-0.6, 0.2, dot(N, u.light.xyz))));
  // brown fur and soot interleave over a longer stretch of the leg
  let slip = Q.y * (0.7 * jit + 1.8 * (vnoise3(p * vec3f(70.0, 25.0, 70.0) + 5.0) - 0.5));
  let y = dn + Q.z + 0.05 * slip; let onLeg = saturate(Q.x) * (1.0 - gTail) * (1.0 - pale);
  gSock = vec3f(onLeg * (1.0 - smoothstep(0.19, 0.27, y)), onLeg * smoothstep(0.10, 0.19, y) * frame.fm[9].x, pale);
  if (u.eyes[1].lid.z > 0.0 && p.x > 0.03 && p.x < 0.2 && p.y < 0.26) { let flT = u.eyes[1].lid.w; gSock.x *= 1.0 - u.eyes[1].lid.z * (1.0 - smoothstep(flT - 0.02, flT + 0.025, p.y + 0.025 * jit)) * smoothstep(0.01, 0.022, abs(p.z)) * (1.0 - gTail); }
}
fn seatCol(C: vec3f) -> vec3f {
  if (gSock.x + gSock.y <= 0.0) { return C; }
  let l = dot(C, LW); let k = gSock.x * (1.0 - smoothstep(0.07, 0.13, l));
  let up = mix(C, max(C, vec3f(0.17, 0.085, 0.045)), k);
  return mix(up, min(up, vec3f(0.11, 0.055, 0.03)), saturate(gSock.y));
}
fn lit(d: vec3f, a: vec3f) -> Lit {
  let lw = vec3f(0.2126, 0.7152, 0.0722); let am = select(1.0, (1.0 - u.tune3.x * (0.6 * cup - 0.05)) * mix(1.0 + 0.5 * u.n1.w, 1.0 - 0.7 * u.n1.w, smoothstep(0.1, 0.7, cup)), earMode == 2u); let aa = max(a, vec3f(0.0)) * am + gLeg * vec3f(1.0, 0.86, 0.74);
  var dd = max(d, vec3f(0.0)) * u.flags.w * mix(1.0, u.m5.w, gCoat); var ab = aa;
  if (gSeat.z > 0.0 && gCoat > 0.0) {
    let S = frame.fm[7]; let keep = gSnow; let la = dot(aa, lw); let ld = dot(dd, lw);
    // a trace of sky and snow light lies on the shaded fur
    let sky = mix(vec3f(1.0), vec3f(0.9, 1.0, 1.18), frame.fm[5].w * min(gSeat.z, 1.2));
    let pc = mix(vec3f(1.0), vec3f(0.93, 1.0, 1.12), gSock.z * frame.fm[8].w);
    ab = mix(max(mix(vec3f(la), aa, gSeat.y), vec3f(0.0)) * sky * pc / dot(sky * pc, lw) * gSeat.x, aa, keep);
    dd = mix(max(mix(vec3f(ld), dd, mix(1.0, S.x, gSeat.z)), vec3f(0.0)) * (mix(1.0, S.y, gSeat.z) * gSeat.w), dd, keep);
  }
  let tot = gradeCoat(dd + ab);
  return Lit(tot, saturate(dot(aa, lw) / max(dot(tot, lw), 1e-6)));
}
// Shared fur shading of the fox, calibrated like the offline renderer.
// dep: x open share of coat above this point, y and z clump character, w contact
fn shadeFur(C0: vec3f, T: vec3f, N: vec3f, V: vec3f, ao0: f32, tau: f32, vis: vec2f, gloss: f32, jit0: f32, whisk: bool, dep: vec4f) -> Lit {
  let L = u.light.xyz; let E = u.lightCol.rgb;
  let ndl = dot(N, L); let tl = dot(T, L); let tv = dot(T, V); let lv = dot(L, V);
  let direct = exp(-tau);
  let kk = sqrt(max(0.0, 1.0 - tl * tl));
  let mac = macroD(ndl);
  let dv = direct * vis.x;
  var C = C0; var ao = ao0; var jit = jit0; var sk = 1.0;
  var o: vec3f; gLeg = 0.0;
  if (whisk) { o = C * (kk * 0.8 * dv) * E / PI; }
  else {
    gCoat = 1.0; sk = mix(1.0, u.tune2.y, darkK(C0) * select(1.0, 0.5, earMode > 0u)) * mix(1.0, 0.5 + dep.z, u.tune2.x);
    let C1 = seatCol(C0); C = coatC(C1) * (1.0 + u.tune2.x * 0.4 * (dep.y - 0.5));
    let dk0 = darkK(C1) * select(1.0, 0.0, earMode > 0u); C *= mix(1.0, u.m3.z, darkK(C1));
    gLeg = u.n3.y * dk0 * (0.0035 * dot(u.lightCol.rgb, LW) / PI) * (0.5 + 0.5 * saturate(ao)) * (0.6 + 0.8 * gSeed);
    if (u.fE.z > 0.0) { let lc0 = dot(C, LW); C = max(mix(vec3f(lc0), C, 1.0 + (u.fE.z - 1.0) * gBody) * mix(1.0, u.fE.w, gBody), vec3f(0.002)); }
    let relief = max(0.2, 1.0 + (0.3 * u.tune4.w * grainK.x + u.fE.y * gBody) * grainK.y);
    jit += u.tune2.x * 0.35 * (dep.z - 0.5);
    // fibres buried under neighbours receive less light from above and scatter it warmer
    let bury = u.tune.z * (1.0 - dep.x);
    let deep = mix(vec3f(1.0), pow(clamp(C, vec3f(0.1), vec3f(1.0)), vec3f(0.35)) * 0.85, bury) * dep.w;
    ao *= mix(1.0, dep.x, 0.6 * u.tune.z) * dep.w * relief;
    o = C * deep * relief * mix(mac, kk * 0.8, u.tune2.w * (0.4 + 0.6 * direct)) * scatterT(C, ndl, tau, direct, vis) * E / PI;
    if (u.fA.y > 0.0 && openSun > 0.003) {
      let kf = u.fA.y * select(select(1.0, 0.6, faceK > 0.5), 0.3, earMode > 0u) * (1.0 - 0.4 * darkK(C0));
      o = mix(o, fitted(C, N, V, tau, vis, gH, 1.0 - 0.3 * faceK) * mix(vec3f(1.0), deep, 0.5) * relief, kf);
    }
  }
  let gate = select(smoothstep(-0.35, 0.1, ndl), 1.0, whisk);
  if (dv * gate > 1e-3) {
    let w = clamp(0.30 * u.look2.x, 0.08, 1.5) * select(1.0, 0.8, whisk);
    let x = tl + tv + 0.10 + jit;
    let M = exp(-x * x / (2.0 * w * w)) / (w * 2.5066);
    let lp = L - T * tl; let vp = V - T * tv;
    let cphi = dot(lp, vp) / (sqrt(dot(lp, lp) * dot(vp, vp)) + 1e-6);
    let F = min(0.2, F_Schlick1(0.046, max(sqrt(saturate(0.5 + 0.5 * lv)), 0.3)));
    let Np = mix(0.5 / PI, 0.25 * sqrt(saturate(0.5 + 0.5 * cphi)), 0.7);
    o += E * (dv * gate * F * M * Np * kk * 1.3 * gloss * u.look.x * sk * mix(1.0, dep.x, u.tune.z) * (1.0 - 0.6 * u.fA.y));
  }
  let ftt = min(0.5, 0.1 * u.look.z);
  var bk = saturate(-lv); bk *= bk; bk *= bk;
  o = o * (1.0 - ftt) + E / PI * sqrt(C) * (dv * ftt * 3.0 * bk * (1.0 - 0.7 * u.fA.y));
  o *= (1.0 - u.n3.x * (1.0 - smoothstep(-0.6, 0.35, N.y))) * mix(1.0, u.n3.z, gTail);
  gView = V;
  if (u.fA.x <= 0.0 || whisk) { return lit(o, ambT(C, N, saturate(ao))); }
  let pale = paleOf(C);
  o = fgDirect(o); var a = fgAmb(ambT(C, fgFill(N), saturate(ao)));
  // warm cuticle sheen from the bright sky, on the outer guard hairs
  let kl = normalize(hflat(L) * 0.8 + vec3f(0.0, 1.0, 0.0)); let th = dot(T, normalize(kl + V + N * 0.15)) - 0.08;
  let lobe = exp(-th * th * 14.0) * smoothstep(0.35, 0.9, gH) * (0.2 + 2.2 * gSeed * gSeed) * (1.0 - 0.7 * pale) * (1.0 - 0.6 * faceK) * select(1.0, 0.0, earMode > 0u);
  let cl = max(dot(C, LW), 1e-3);
  a += (a / max(C, vec3f(0.02))) * (C + 0.15 * vec3f(cl)) * vec3f(1.1, 1.0, 0.85) * (lobe * 0.45 * u.fB.x * saturate(dot(N, kl) + 0.6));
  if (gSnow > 0.0) {
    let S = vec3f(0.82, 0.84, 0.88); let amb = ambAt(N); let ambS = mix(amb, vec3f(dot(amb, LW)) * vec3f(1.03, 1.0, 0.97), 0.6);
    a = mix(a, S * ambS * (1.35 * u.fC.z * (0.6 + 0.4 * saturate(ao + 0.3))), gSnow);
    o = mix(o, S * E / PI * (0.6 * saturate((ndl + 0.4) / 1.4) * exp(-0.4 * tau) * max(vis.y, 0.15 * openSun)), gSnow);
  }
  return lit(knee(o, max(pale, gSnow)), a);
}
fn dbgCol(C: vec3f, tau: f32, v: f32, ao: f32) -> vec3f { if (u.misc.w > 3.5) { return vec3f(saturate(0.3 + 0.3 * gForm)); } if (u.misc.w > 2.5) { return vec3f(ao); } if (u.misc.w > 1.5) { return vec3f(exp(-tau) * v); } return C; }
fn unC(x: u32) -> vec4f { let c = unpack4x8unorm(x); return vec4f(c.rgb * c.rgb, c.a); }
`);
