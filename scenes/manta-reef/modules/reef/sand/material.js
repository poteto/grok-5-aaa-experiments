import { RIPPLE_WGSL } from './ripples.js';
import { GRAIN_TILE, BIO_TILE, MACRO_TILE, BIO_SLOPE, RUBBLE_TILE } from './textures.js';

export const SWEPT = { gain: 1.08, trough: 0.5, far: 0.25 };

const COMMON = `
struct SandIn { wpos: vec3f, n: vec3f, vdist: f32, px: f32, rippleMask: f32, dark: f32, ao: f32 };
struct SandExtra { hash: f32, cyano: f32, bio: f32, shelter: f32 };

//
//
const SAND_CLEAN = vec3f(0.57, 0.52, 0.42);
const SAND_FILM = vec3f(0.36, 0.31, 0.22);
const SAND_DETRITUS = vec3f(0.22, 0.185, 0.135);
const SAND_CYANO = vec3f(0.19, 0.155, 0.105);
const SAND_SPEC = 0.05;

//
//
fn sandSafeNorm(v: vec3f) -> vec3f {
  let l2 = dot(v, v);
  return select(vec3f(0.0, 1.0, 0.0), v * inverseSqrt(max(l2, 1e-12)), l2 > 1e-10);
}
fn sandSafeIn(i: SandIn) -> SandIn {
  var o = i;
  o.n = sandSafeNorm(i.n);
  o.vdist = max(i.vdist, 0.0);
  o.px = clamp(i.px, 1e-5, 10.0);
  o.rippleMask = clamp(i.rippleMask, 0.0, 1.0);
  o.dark = clamp(i.dark, 0.0, 1.0);
  o.ao = clamp(i.ao, 0.0, 1.0);
  return o;
}

fn sandFootprint(wpos: vec3f, n: vec3f, pxIn: f32) -> vec4f {
  let px = clamp(pxIn, 1e-5, 10.0);
  let V = sandSafeNorm(frame.camPos.xyz - wpos);
  let nv = clamp(abs(dot(n, V)), 0.04, 1.0);
  var t = V - n * dot(n, V);
  let tl = length(t);
  t = select(vec3f(1.0, 0.0, 0.0), t / max(tl, 1e-4), tl > 1e-3);
  return vec4f(px, px / nv, t.x, t.z);
}

fn sandPerturb(n: vec3f, slope: vec2f) -> vec3f {
  //
  let sl = clamp(slope, vec2f(-3.0), vec2f(3.0));
  return sandSafeNorm(vec3f(n.x - sl.x * n.y, n.y, n.z - sl.y * n.y));
}

//
//
fn sandRippleShade(troughIn: f32, slope: vec2f) -> f32 {
  let trough = clamp(troughIn, 0.0, 1.0);
  let L = frame.sunDir.xyz;
  let away = clamp(dot(slope, L.xz) / max(L.y, 0.3), 0.0, 1.0);
  return (1.0 - 0.42 * trough) * (1.0 - 0.35 * away * trough);
}

fn sandAlbedo(dark: f32, cyano: f32, macroV: f32, trough: f32, crest: f32) -> vec3f {
  var c = SAND_CLEAN * (0.93 + 0.14 * macroV);
  c = mix(c, SAND_FILM, smoothstep(0.15, 0.7, dark) * 0.85);
  c = mix(c, SAND_DETRITUS, smoothstep(0.5, 1.0, dark) * 0.85);
  //
  let tr = clamp(trough, 0.0, 1.0);
  let cr = clamp(crest, 0.0, 1.0);
  c = mix(c, c * vec3f(0.70, 0.66, 0.58), tr * tr * (0.75 + 0.25 * dark) + tr * 0.12);
  c *= mix(vec3f(1.0), vec3f(1.06, 1.04, 1.0), cr * cr);
  c = mix(c, SAND_CYANO, cyano * 0.85);
  return c;
}
//
fn sandMultiBounce(aoIn: f32, albIn: vec3f) -> f32 {
  let ao = clamp(aoIn, 0.0, 1.0); let alb = clamp(albIn, vec3f(0.0), vec3f(1.0));
  let a = 2.0404 * alb - 0.3324; let b = -4.7951 * alb + 0.6417; let c = 2.7552 * alb + 0.6903;
  let r = max(vec3f(ao), ((ao * a + b) * ao + c) * ao);
  return clamp(dot(r, vec3f(0.3333)), 0.0, 1.0);
}
`;

const RIPPLE_EVAL = `
//
struct SandRipple { slope: vec2f, h: f32, aa: f32, filt: f32 };
fn sandRipple(xz: vec2f, bend: f32, bendG: vec2f, amp: f32, fp: vec4f) -> SandRipple {
  var r: SandRipple; r.slope = vec2f(0.0); r.h = RP_MEAN; r.aa = 0.0; r.filt = 0.0;
  //
  if (amp < 0.01 || fp.x > 0.3) { return r; }
  let f = rpField(xz, bend, bendG, amp);
  let fw = (abs(dot(f.g, fp.zw)) * fp.y + abs(dot(f.g, vec2f(-fp.w, fp.z))) * fp.x) / TAU;
  r.filt = 1.0 - smoothstep(0.22, 0.5, fw);
  r.aa = r.filt * f.env;
  let pr = rpProfile(f.ph, fw);
  r.slope = pr.y * f.g * RP_ETA * r.aa;
  r.h = pr.x;
  return r;
}
fn sandRippleHeight(xz: vec2f) -> f32 { return rpHeight(xz, 0.0, 1.0); }
`;

export const SAND_WGSL =
  COMMON +
  RIPPLE_WGSL +
  RIPPLE_EVAL +
  `
fn sandSurface(iIn: SandIn) -> Surface {
  let i = sandSafeIn(iIn);
  let xz = i.wpos.xz;
  let fp = sandFootprint(i.wpos, i.n, i.px);
  let rmask = i.rippleMask;
  let rp = sandRipple(xz, 0.0, vec2f(0.0), rmask, fp);
  let slope = rp.slope * rmask * 1.25;
  let trough = (1.0 - rp.h) * rmask * rp.aa;
  let macroV = fbm2(xz * 0.4, 3);
  let grainAA = 1.0 - smoothstep(0.002, 0.008, fp.y);
  let g = vnoise2(xz * 400.0) * 0.6 + vnoise2(xz * 130.0) * 0.4;
  var alb = sandAlbedo(i.dark, 0.0, macroV, trough, rp.h * rmask * rp.aa);
  alb *= 1.0 + (g - 0.5) * 0.25 * grainAA;
  var s = defaultSurface(clamp(alb, vec3f(0.0), vec3f(1.0)), sandPerturb(i.n, slope));
  s.roughness = 0.92; s.specular = SAND_SPEC;
  s.ao = sandMultiBounce(i.ao * sandRippleShade(trough, slope), alb);
  return s;
}
`;

export const SAND_TEX_BINDINGS = `
@group(2) @binding(0) var sandGrainA: texture_2d<f32>;
@group(2) @binding(1) var sandGrainB: texture_2d<f32>;
@group(2) @binding(2) var sandBioTex: texture_2d<f32>;
@group(2) @binding(3) var sandMacroTex: texture_2d<f32>;
@group(2) @binding(4) var sandRubbleTex: texture_2d<f32>;
@group(2) @binding(5) var sandRubbleN: texture_2d<f32>;
`;

export const SAND_WGSL_FLOOR =
  COMMON +
  RIPPLE_WGSL +
  RIPPLE_EVAL +
  SAND_TEX_BINDINGS +
  `
const SAND_GT = ${GRAIN_TILE.toFixed(3)};
const SAND_BT = ${BIO_TILE.toFixed(3)};
const SAND_MT = ${MACRO_TILE.toFixed(3)};

struct SandGrad { dx: vec2f, dy: vec2f };
fn sandGrad(fp: vec4f) -> SandGrad {
  let t = fp.zw; let b = vec2f(-t.y, t.x);
  var g: SandGrad; g.dx = t * fp.y; g.dy = b * fp.x; return g;
}
fn sandTex(t: texture_2d<f32>, uv: vec2f, g: SandGrad, sc: f32) -> vec4f {
  return textureSampleGrad(t, linearRepeat, uv, g.dx * sc, g.dy * sc);
}

struct SandExtra2 { bend: f32, bendG: vec2f, rubble: f32, relief: f32, amp: f32 };

fn sandSurfaceFull(iIn: SandIn, exIn: SandExtra, ex2In: SandExtra2) -> Surface {
  let i = sandSafeIn(iIn);
  let ex = exIn; let ex2 = ex2In;   //
  let xz = i.wpos.xz;
  let fp = sandFootprint(i.wpos, i.n, i.px);
  let g = sandGrad(fp);
  let mac = sandTex(sandMacroTex, xz / SAND_MT, g, 1.0 / SAND_MT);
  let mac2 = sandTex(sandMacroTex, xz / (SAND_MT * 0.23) + 0.5, g, 1.0 / (SAND_MT * 0.23));
  let mac3 = textureSampleLevel(sandMacroTex, linearRepeat, xz / (SAND_MT * 3.1) + 0.21, 2.0);

  // ripples. ex2.amp is the unclamped field amplitude the geometry uses.
  let amp = clamp(ex2.amp, 0.0, 1.6);
  let rp = sandRipple(xz, ex2.bend, ex2.bendG, amp, fp);
  let rmask = amp * (1.0 - 0.7 * ex.cyano);
  //
  let midLift = 1.1 + 0.5 * smoothstep(3.0, 8.0, i.vdist);
  var slope = rp.slope * rmask * midLift;
  let rh = rp.h;
  let ra = min(rp.aa * rmask, 1.2);
  //
  let swept = clamp(-ex2.relief, 0.0, 1.0);
  let trough = (1.0 - rh) * ra * (1.0 - 0.15 * swept) + 0.3 * min(rmask, 1.0) * (1.0 - rp.filt) * mix(1.0, ${SWEPT.trough.toFixed(3)}, swept);
  var rShade = sandRippleShade((1.0 - rh) * ra * (1.0 - 0.15 * swept), slope);
  let crest = rh * ra;

  //
  var mound = 0.0; var pit = 0.0;
  let relief = clamp(ex2.relief, 0.0, 1.5);
  if (relief > 0.01) {
    let m = rpMound(xz);
    let mf = relief * (1.0 - smoothstep(0.08, 0.25, fp.x));
    slope = slope * (1.0 - clamp(abs(m.w) * 2.0, 0.0, 1.0) * min(relief, 1.0)) + m.yz * mf * 1.8;
    mound = clamp(m.w * mf * 1.3, 0.0, 1.0); pit = clamp(-m.w * mf * 1.4, 0.0, 1.0);
    rShade *= 1.0 - 0.5 * pit;
  }

  //
  let bq = xz + (mac.xy - 0.5) * 0.8;
  let bioT = sandTex(sandBioTex, bq / SAND_BT, g, 1.0 / SAND_BT);
  let bio = vec4f((bioT.xy - 128.0 / 255.0) * ${(2 * BIO_SLOPE).toFixed(1)}, bioT.zw);
  let bmask = ex.bio;
  slope = slope * (1.0 - 0.8 * bio.w * bmask) + bio.xy * bmask;

  //
  let ga = sandTex(sandGrainA, xz / SAND_GT, g, 1.0 / SAND_GT);
  let gb = sandTex(sandGrainB, xz / SAND_GT, g, 1.0 / SAND_GT);
  let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let gs = 1.0 / (SAND_GT * 1.8);
  var g2: SandGrad; g2.dx = rot * g.dx; g2.dy = rot * g.dy;
  let uv2 = rot * xz * gs + 0.31;
  let ga2 = sandTex(sandGrainA, uv2, g2, gs);
  let gb2 = sandTex(sandGrainB, uv2, g2, gs);

  //
  let hashW = clamp(ex.hash + trough * 0.25 * ex.hash + (mac2.z - 0.5) * 0.4, 0.0, 1.0);
  let keep1 = smoothstep(0.25, 0.75, hashW + (mac2.y - 0.5) * 0.6);
  let shell1 = gb.w * (1.0 - keep1);
  var gcol = mix(ga.rgb * 2.0, vec3f(1.0) + (ga.rgb * 2.0 - 1.0) * 0.3, shell1);
  var gn = (gb.xy * 2.0 - 1.0) * (1.0 - shell1 * 0.85);
  let shell2 = gb2.w * smoothstep(0.45, 0.9, hashW);
  gcol = mix(gcol, ga2.rgb * 2.0, shell2);
  gn = mix(gn, (gb2.xy * 2.0 - 1.0) * rot, shell2);
  //
  let farG = smoothstep(0.003, 0.012, fp.x);
  gcol = max(vec3f(1.0) + (gcol - 1.0) * (1.0 + 1.2 * farG), vec3f(0.5));
  //
  let coarse = 0.75 + 0.6 * crest;
  slope -= gn * 0.5 * coarse;

  //
  let macroV = mac.x * 0.45 + mac2.x * 0.25 + mac3.x * 0.3;
  let darkV = clamp(i.dark * (0.75 + 0.5 * mac2.y) + (mac.z - 0.5) * 0.12, 0.0, 1.0);
  let cy = ex.cyano * smoothstep(0.4, 0.62, mac2.y * 0.7 + mac.y * 0.3 + ex.cyano * 0.25);
  var alb = sandAlbedo(darkV, cy, macroV, trough, crest);
  alb *= gcol;
  alb = mix(alb, alb * vec3f(1.05, 1.04, 1.02), bio.w * bmask * 0.5);
  //
  alb = mix(alb, SAND_CLEAN * 1.08 * gcol, mound * 0.7);
  alb = mix(alb, SAND_DETRITUS * 1.2 * gcol, pit * 0.55);
  alb *= 1.0 - 0.55 * bio.z * bmask;
  alb *= mix(vec3f(1.0), vec3f(1.03, 1.0, 0.95) * (${SWEPT.gain.toFixed(3)} + ${(SWEPT.far * 0.5).toFixed(3)}), swept);

  // baked bed of forked coral fragments between and beyond the geometric pieces
  var rubAO = 1.0;
  if (ex2.rubble > 0.01) {
    let rs = 1.0 / ${RUBBLE_TILE.toFixed(2)};
    //
    let rt = sandTex(sandRubbleTex, xz * rs, g, rs * 0.85);
    let rn = sandTex(sandRubbleN, xz * rs, g, rs * 0.85);
    let farR = smoothstep(0.004, 0.016, fp.x);
    let keep = mix(smoothstep(0.95 - ex2.rubble, 1.15 - ex2.rubble, rt.w), min(ex2.rubble * 1.3, 1.0), farR * 0.6);
    //
    let cover = keep * clamp(rn.z * (1.0 + 0.6 * farR), 0.0, 1.0);
    let rsl = clamp((rn.xy - 0.5) * 4.0, vec2f(-2.0), vec2f(2.0)) * (1.0 + farR);
    //
    let lit = clamp(1.0 - dot(rsl, frame.sunDir.xz) * (0.3 + 0.4 * farR), 0.65, 1.25);
    let bed = rt.rgb * lit * (1.0 - 0.12 * farR + farR * 0.4 * (mac2.z - 0.5));
    //
    let shade = (1.0 - clamp(rn.w, 0.0, 1.0)) * keep;
    alb *= 1.0 - 0.6 * shade * (1.0 - cover);
    alb = mix(alb, bed, max(cover, smoothstep(0.03, 0.06, fp.x) * ex2.rubble * 0.5) * 0.92);
    slope = mix(slope, slope * 0.3 + rsl, cover);
    rubAO = 1.0 - shade;
  }

  var s = defaultSurface(clamp(alb, vec3f(0.0), vec3f(1.0)), sandPerturb(i.n, slope));
  s.roughness = mix(0.93, clamp(gb.z, 0.3, 1.0), gb.w * keep1 * 0.7);
  s.specular = mix(SAND_SPEC, 0.1, gb.w * keep1 * 0.5);
  let ao = clamp(i.ao, 0.0, 1.0) * rShade * (1.0 - 0.5 * bio.z * bmask) * rubAO;
  s.ao = sandMultiBounce(ao, alb);
  return s;
}

`;

export const SAND_WGSL_TEX =
  SAND_WGSL_FLOOR +
  `
fn sandSurfaceEx(i: SandIn, ex: SandExtra) -> Surface {
  var e2: SandExtra2; e2.bend = 0.0; e2.bendG = vec2f(0.0); e2.rubble = 0.0; e2.relief = 0.0; e2.amp = clamp(i.rippleMask, 0.0, 1.0);
  return sandSurfaceFull(i, ex, e2);
}
fn sandSurface(i: SandIn) -> Surface {
  var ex: SandExtra; ex.hash = 0.3; ex.cyano = 0.0; ex.bio = 0.6; ex.shelter = 0.0;
  return sandSurfaceEx(i, ex);
}
`;
