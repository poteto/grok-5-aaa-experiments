import META from './meta.js';
import { atlasLayout, EMAX, BS } from './expand.js';
import AIR from './air/slot.js';
const STRIKE = /fn gairRaw\(/.test(AIR.wgsl || '');
const f = (x) => (+x).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const R0 = META.rigs[0],
  R1 = META.rigs[1];
const AL = atlasLayout(META),
  K = META.K;
const pick = (a, b) => `select(${a}, ${b}, glRigB())`;

export const GIL_KNOBS = {
  glSky: 1,
  glGap: 1,
  glGap2: 1,
  glKey: 1,
  glDir: 1,
  glAlb: K.gam,
  glRock: K.rkd,
  glSgam: K.sgam,
  glStone: K.stone,
  glTurf: K.turf,
  glAo: K.ao,
  glLao: K.lao,
  glFace: K.face,
  glFine: K.fine,
  glDet: K.det,
  glSdet: K.sdet,
  glStilt: K.stilt,
  glR0: K.r0,
  glRk: K.rk,
  glSr: K.sr,
  glF0: K.f0,
  glF1: K.f1,
  glLtr: K.ltr,
  glS0: K.s0,
  glS1: K.s1,
  glSoak: K.wsoak,
  glGlaze: K.wgl,
  glF90: K.f90,
  glS90: K.s90,
  glFexp: K.fexp,
  glHold: K.hold,
  glCav: K.cav,
  glSao: K.sao,
  glSpec: K.spec,
  glKspec: K.kspec,
  glKmin: K.kmin,
  glKnee: K.knee,
  glToe: K.toe,
  glRoll: K.roll,
  glWide: K.wide,
  glSsat: K.ssat,
  glDtoe: K.dtoe,
  glTgam: K.tgam,
  glWear: K.wear,
  glWet: 1,
  glSoft: 1,
  glStrike: K.strike ?? 1,
  glDens: K.dens ?? 1.2,
  glFoam: K.foamL ?? 0.8,
  glFoamS: K.foamS ?? 1.8,
  glRun: K.run ?? 0.6,
  glDbg: 0,
  glExp0: META.expo[0],
  glExp1: META.expo[1],
  glExp2: META.expo[2],
};

export const GIL_FN = /* wgsl */ `
// #include gilfield
@group(1) @binding(7) var glA: texture_3d<f32>;
@group(1) @binding(8) var glB: texture_3d<f32>;
const GL_CELL = ${f(META.cell)};
const GL_BR = ${v3(META.bricks)};
const GL_DIM = ${v3(AL.dim)};
const GL_DIMB = ${v3(AL.dimB)};
fn glRigB() -> bool { return frame.stage2.w > 0.5; }
fn glKeyDir() -> vec3f { return ${pick(v3(R0.key), v3(R1.key))}; }
fn glKeyCol() -> vec3f { return ${pick(v3(R0.keyC), v3(R1.keyC))}; }
fn glKeyR() -> f32 { return ${pick(f(R0.keyR), f(R1.keyR))}; }
struct GlS { c: vec3f, gv: f32, b: vec3f, sv: f32, gw: f32 };
fn glCoarse(p: vec3f) -> vec3f { let c = clamp((p - GIL_LO) / (GL_CELL * 8.0), vec3f(0.5), GL_BR - 0.5); return vec3f(c.x, c.z, c.y); }
var<private> mxOff: vec3f; /*geofx-masonry*/
fn glFetch(p0: vec3f, n: vec3f) -> GlS { let p = p0 - mxOff;
  let q = (p + n * (GL_CELL * 0.5) - GIL_LO) / GL_CELL - 0.5;
  let bi = vec3i(floor(q / 8.0));
  let cc = glCoarse(p + n * (GL_CELL * 4.0));
  let cuv = (cc + vec3f(0.0, 0.0, ${pick(f(AL.coarse[0]), f(AL.coarse[1]))})) / GL_DIM;
  var a = vec4f(0.0); var k = 0.0;
  if (all(bi >= vec3i(0)) && all(bi < vec3i(GL_BR))) {
    let z0 = ${pick(f(AL.ind[0]), f(AL.ind[1]))};
    let ix = textureLoad(glB, vec3i(bi.x, bi.z, bi.y + i32(z0)), 0);
    if (ix.a > 0.5) {
      a = textureSampleLevel(glA, sampClamp, (round(ix.xyz * 255.0) * ${f(BS)} + (q - vec3f(bi) * 8.0) + vec3f(0.5, 0.5, 0.5 + ${pick(f(AL.fine[0]), f(AL.fine[1]))})) / GL_DIM, 0.0);
      //
      let e = clamp((q + 0.5) / 8.0, vec3f(0.5), GL_BR - 0.5);
      k = saturate((textureSampleLevel(glB, sampClamp, vec3f(e.x, e.z, e.y + z0) / GL_DIMB, 0.0).a - 0.5) * 4.0);
    }
  }
  if (k < 1.0) { a = mix(textureSampleLevel(glA, sampClamp, cuv, 0.0), a, k); }
  let b = textureSampleLevel(glB, sampClamp, (cc + vec3f(0.0, 0.0, ${pick(f(AL.dir[0]), f(AL.dir[1]))})) / GL_DIMB, 0.0);
  let tw = (b.a * 2.0 - 1.0) * 0.4;
  let tint = vec3f(1.0 + tw, 1.0 - 0.196 * tw, 1.0 - tw);
  return GlS(tint * (a.r * a.r * ${f(META.cmax)}), a.g, (b.rgb * 2.0 - 1.0) * ${f(META.bmax)}, a.b, a.a);
}
//
fn glSkyLv(u: f32, v: f32, l: f32) -> vec3f {
  let k = exp2(-l); let w = 128.0 * k; let h = 64.0 * k;
  let t = textureSampleLevel(glA, sampClamp, vec3f(1.0 + u * w, clamp(v * h, 0.5, h - 0.5), ${f(AL.env + 0.5)} + l + ${pick('0.0', '4.0')}) / GL_DIM, 0.0).rgb;
  return t * t * ${f(EMAX)};
}
fn glSkyUv(d: vec3f) -> vec2f { return vec2f(fract(atan2(d.z, d.x) / TAU + 1.0), acos(clamp(d.y, -1.0, 1.0)) / PI); }
fn glSkyAt(d: vec3f, rough: f32) -> vec3f {
  let uv = glSkyUv(d);
  let l = clamp((rough - 0.15) / 0.16, 0.0, 3.0); let l0 = min(floor(l), 2.0);
  return mix(glSkyLv(uv.x, uv.y, l0), glSkyLv(uv.x, uv.y, l0 + 1.0), l - l0);
}
//
fn glGapAt(uv: vec2f, x0: f32) -> vec3f {
  let t = textureSampleLevel(glA, sampClamp, vec3f(x0 + uv.x * 32.0, clamp(uv.y * 16.0, 0.5, 15.5), ${f(AL.env + 3.5)} + ${pick('0.0', '4.0')}) / GL_DIM, 0.0).rgb;
  return t * t * ${f(EMAX)};
}
fn glIrr(s: GlS, n: vec3f, ng: vec3f) -> vec3f {
  let uv = glSkyUv(n);
  //
  let hz = smoothstep(-0.2, 0.15, dot(ng, ${pick(v3(R0.gd), v3(R1.gd))}));
  return s.c * max(1.0 + dot(s.b, n) * su.glDir, 0.2) + glGapAt(uv, 33.0) * (s.gv * su.glGap) + glGapAt(uv, 73.0) * (s.gw * hz * su.glGap2);
}
fn glCoat(f0: f32, f90: f32, nov: f32) -> f32 { return f0 + (f90 - f0) * pow(1.0 - saturate(nov), su.glFexp); }
//
fn glVisAt(p: vec3f, n: vec3f, d: vec3f) -> f32 {
  let c = glCoarse(p + n * (GL_CELL * 3.0));
  let a = fract(atan2(d.z, d.x) / TAU + 1.0) * 4.0 - 0.5;
  let k = abs(fract((a - vec4f(0.0, 1.0, 2.0, 3.0)) / 4.0 + 0.5) - 0.5) * 4.0;
  let w = max(1.0 - k, vec4f(0.0));
  let e = saturate((asin(clamp(d.y, -1.0, 1.0)) - 0.2) / 0.5);
  return dot(mix(textureSampleLevel(glB, sampClamp, (c + vec3f(0, 0, ${f(AL.vis[0])})) / GL_DIMB, 0.0), textureSampleLevel(glB, sampClamp, (c + vec3f(0, 0, ${f(AL.vis[1])})) / GL_DIMB, 0.0), e), w);
}
`;

const SM = (r, i) =>
  `vec4f(${r.sm
    .slice(i * 4, i * 4 + 4)
    .map(f)
    .join(', ')})`;
const smv = (i) => pick(SM(R0, i), SM(R1, i));

export const GIL_SHADE_FN = /* wgsl */ `
@group(1) @binding(15) var glDepth: texture_depth_2d_array;
fn glKeyVis(p: vec3f, n: vec3f) -> f32 {
  let X = ${smv(0)}; let Y = ${smv(1)}; let Z = ${smv(2)}; let S = ${smv(3)};
  let tex = S.x / ${f(META.sm[0])};
  let o = p + n * (tex * 1.5 + 0.02);
  let dim = vec2f(${f(META.sm[0])}, ${f(META.sm[1])});
  let uv = vec2f((dot(o, X.xyz) - X.w) / S.x, (dot(o, Y.xyz) - Y.w) / S.y * S.w / dim.y);
  let z = (dot(o, Z.xyz) - Z.w) / S.z;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let layer = i32(frame.stage2.w + 0.5);
  let zb = z + (0.04 + tex) / S.z;
  let sr = 0.5 / S.x;
  var bs = 0.0; var bn = 0.0;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * 1.5708 + 0.6; let c = vec2i(clamp((uv + vec2f(cos(a), sin(a)) * sr * vec2f(1.0, dim.x / dim.y)) * dim, vec2f(0.0), dim - 1.0));
    let d = textureLoad(glDepth, c, layer, 0); if (d > zb) { bs += d; bn += 1.0; }
  }
  let dist = select(0.0, (bs / max(bn, 1.0) - z) * S.z, bn > 0.0);
  let rad = clamp(dist * glKeyR() * su.glSoft, tex * 1.2, 0.9);
  var s = 0.0;
  for (var i = 0; i < 8; i++) {
    let r = sqrt((f32(i) + 0.5) / 8.0) * rad; let a = f32(i) * 2.39996;
    let off = vec2f(cos(a), sin(a)) * r;
    s += textureSampleCompareLevel(glDepth, sampShadow, uv + off / (tex * dim), layer, zb + r / S.z);
  }
  return s / 8.0;
}
`;

export function gilForm(matw) {
  const decl = /@group\(2\) @binding\(\d+\) var stWetFormT[^\n]*\n/.exec(matw),
    fn = /fn stWetForm\(P: vec3f\) -> vec4f \{[\s\S]*?\n\}/.exec(matw);
  return (decl ? decl[0] : '') + (fn ? fn[0] : 'fn stWetForm(P: vec3f) -> vec4f { return vec4f(0.0); }') + '\n';
}

export const GIL_REFL =
  (STRIKE ? '\n// #include gilair\n' : '') +
  /* wgsl */ `
struct GO2 { @location(0) a: vec4f, @location(1) b: vec4f };
` +
  (STRIKE
    ? /* wgsl */ `
fn glMarch(o: vec3f, d: vec3f, steps: i32, t0: f32, grow: f32) -> vec2f {
  var t = t0; var T = 1.0; var L = 0.0;
  for (var i = 0; i < steps; i++) {
    let len = t * grow;
    let u = gairUv(o + d * (t + len * 0.5));
    if (all(u > vec3f(0.0)) && all(u < vec3f(1.0))) {
      let r = gairRaw(u);
      let sig = r.z * r.z * su.glDens;
      let a = 1.0 - exp(-sig * len);
      L += T * a * (0.8 * exp2(r.x * 5.0 - 3.0) + 0.2 * min(r.y * r.y * 4.0, 2.5));
      T *= 1.0 - a;
      if (T < 0.05) { break; }
    }
    t += len;
  }
  return vec2f(L, 1.0 - T);
}
`
    : '') +
  /* wgsl */ `
@fragment fn fs(i: FsOut) -> GO2 {
  var o: GO2; o.a = vec4f(0.0); o.b = vec4f(0.0, 0.0, 0.0, 1e4);
  let dv = i32(su.misc.y);
  let q = min(vec2i(i.pos.xy) * dv + dv / 2, vec2i(frame.resolution.xy) - 1);
  let d0 = textureLoad(gD, q, 0);
  if (d0 <= 0.0) { return o; }
  let z = linearDepth(d0); o.b.w = z;
` +
  (STRIKE
    ? /* wgsl */ `
  let p = posAt(vec2f(q) + 0.5, z);
  let u0 = gairUv(p);
  if (any(u0 < vec3f(-0.25)) || any(u0 > vec3f(1.25)) || !gairOn()) { return o; }
  let g = textureLoad(g0, q, 0); let code = u32(g.w);
  let V = normalize(frame.camPos.xyz - p); var N = sside(normalize(g.xyz), V, code);
  var acc = N;
  var off = array<vec2i, 4>(vec2i(1, 1), vec2i(-1, 1), vec2i(1, -1), vec2i(-1, -1));
  for (var k = 0; k < 4; k++) {
    let qq = clamp(q + off[k] * max(dv, 1), vec2i(0), vec2i(frame.resolution.xy) - 1);
    if (abs(depthAt(qq) - z) < z * 0.01) { acc += sside(normalize(textureLoad(g0, qq, 0).xyz + 1e-5), V, code); }
  }
  N = normalize(acc);
  var nC = N;
  if ((code & 31u) == 0u) { let fm = stWetForm(p); if (fm.w > 0.01 && length(fm.xyz) > 0.05) { let nf = normalize(fm.xyz + N * 0.05); nC = normalize(mix(nf, N, su.glFine)); N = normalize(mix(nf, N, 0.3)); } }
  nC = normalize(nC + V * max(0.0, 0.05 - dot(nC, V)));
  var R = reflect(-V, nC); R = normalize(R + N * max(0.0, 0.05 - dot(R, N)));
  let org = p + N * 1.0;
  let ql = frame.stage2.y;
  let steps = 5;
  let grow = pow(14.0, 1.0 / f32(steps)) - 1.0;
  let rf = glMarch(org, R, steps, 1.5, grow);
  let B = basis(N);
  var h = vec2f(0.0);
  for (var k = 0; k < 4; k++) {
    let c = (f32(k) + 0.5) / 4.0; let r = sqrt(c); let an = f32(k) * 2.39996;
    h += glMarch(org, B * vec3f(cos(an) * r, sin(an) * r, sqrt(1.0 - c)), steps, 1.5, grow);
  }
  h /= 4.0;
  if (ql > 0.05) {
    var h2 = vec2f(0.0);
    for (var k = 0; k < 4; k++) {
      let c = (f32(k) + 0.5) / 4.0; let r = sqrt(c); let an = f32(k) * 2.39996 + 3.14159;
      h2 += glMarch(org, B * vec3f(cos(an) * r, sin(an) * r, sqrt(1.0 - c)), steps, 1.5, grow);
    }
    h = mix(h, h2 / 4.0, 0.5 * ql);
  }
  o.a = vec4f(rf, h);
`
    : '') +
  /* wgsl */ `
  return o;
}`;

export const GIL_BODY = /* wgsl */ `
  var glDn = vec3f(0.0); /*gildetail*/
  let rockOn = gRock.on > 0.5;
  let built = m >= 1 && m <= 3;
  let cover = select(0.0, saturate(gRock.cover), rockOn);
  //
  let lg = clodSlope(); let lf = lg.w;
  let ld = lg.xyz * (saturate(lf * 2.0) * su.glFace);
  let nG = normalize(N0 + ld); let nS = normalize(M.n + ld);
  let lm = clodSurf();
  let la = mix(1.0, lm.x, saturate(lf) * su.glLao);
  let gs = glFetch(P, N0);
  let ex = select(select(su.glExp2, su.glExp1, frame.stage.x < 1.5), su.glExp0, frame.stage.x < 0.5);

  //
  let al = max(luminance(M.alb), 1e-4);
  var alb = M.alb;
  if (rockOn) { alb *= mix(${f(K['piv'])} * pow(al / ${f(K['piv'])}, su.glAlb) * su.glRock / al, 0.08 * pow(al / 0.08, su.glTgam) * su.glTurf / al, cover); }
  if (!built && !rockOn && M.metal < 0.5) { alb *= 1.3; }
  if (built) { alb = mix(vec3f(al), alb, su.glSsat) * (${f(K['spiv'])} * pow(al / ${f(K['spiv'])}, su.glSgam) * su.glStone / al); }

  //
  var soak = 0.0;
  var rough = max(M.rough, 0.4); var f0 = 0.02; var f90 = 0.15;
  if (built) { soak = saturate(su.glSoak * (1.0 - smoothstep(0.03, 0.08, al)) + su.glGlaze * M.glaze); rough = su.glSr; f0 = mix(su.glS0, su.glS1, soak); f90 = su.glS90; }
  var cav = 1.0; var hold = 1.0;
  var nc = normalize(mix(M.nc, M.n, su.glSdet) + vec3f(0.0, su.glStilt, 0.0));
  if (rockOn) {
    let fresh = saturate(stWetS.y * su.glWet);
    let film = saturate(gRock.film + fresh * 0.5);
    rough = su.glR0 + (gRock.filmR - 0.28) * su.glRk - fresh * 0.06;
    f0 = mix(su.glF0, su.glF1, film) + su.glLtr * lm.y + fresh * 0.02; f90 = su.glF90;
    alb *= 1.0 - 0.15 * fresh;
    let fm = stWetForm(P); var nM = nG;
    if (fm.w > 0.01 && length(fm.xyz) > 0.05) { nM = normalize(fm.xyz + N0 * 0.05); }
    cav = 1.0 - su.glCav * gRock.cav;
    let nF = normalize(nG + (N - N0) * 0.6 + (M.n - N) * su.glDet + glDn);
    nc = normalize(mix(nM, nF, su.glFine));
  }
  rough = clamp(mix(rough, min(rough, 0.15), M.mirror), 0.1, 1.0);
  nc = normalize(nc + V * max(0.0, 0.05 - dot(nc, V)));
  let nov = max(dot(nc, V), 0.02);
  if (rockOn) { hold = mix(su.glHold, 1.0, smoothstep(-0.1, 0.6, nc.y)) * (1.0 - su.glWear * smoothstep(0.2, 0.8, gRock.wear)); }
  let F0 = mix(vec3f(f0), M.alb, M.metal);
  let glassy = m == 11 || m == 13;
  var F = vec3f(glCoat(f0, f90, nov)) * ((1.0 - 0.95 * cover) * hold);
  if (glassy || M.metal > 0.0) { F = mix(F, max(envBRDFApprox(select(F0, vec3f(0.04), glassy), rough, nov), vec3f(0.0)), select(M.metal, 1.0, glassy)); }

  //
  let ao = mix(1.0, M.ao, su.glAo) * la;
  let kd = alb * (1.0 - M.metal) * (vec3f(1.0) - min(F, vec3f(0.5)));
  var E = glIrr(gs, nS, N0) * su.glSky;
  let hp = (vec2f(q) + 0.5) / su.misc.y - 0.5; let h0 = vec2i(floor(hp)); let hf = hp - floor(hp); let hD = vec2i(textureDimensions(gaT)) - 1;
  var lv = vec4f(0.0); var lw = 0.0;
  for (var k = 0; k < 4; k++) {
    let o2 = vec2i(k & 1, k >> 1); let c = clamp(h0 + o2, vec2i(0), hD); let b = textureLoad(gbT, c, 0);
    let bw = mix(1.0 - hf, hf, vec2f(o2));
    let w = (bw.x * bw.y + 0.02) * (exp(-abs(b.w - z) / (z * 0.01 + 0.2)) + 1e-4);
    lv += textureLoad(gaT, c, 0) * w; lw += w;
  }
  lv /= lw;
  //
  lv *= su.glStrike;
  let foamC = vec3f(0.95, 0.99, 1.05) * su.glFoam;
  let sShade = 1.0 - 0.6 * lv.w;
  E = E * (1.0 - 0.4 * lv.w) + foamC * lv.z;
  var ind = kd * E * ao;
  if (M.trans > 0.0) { ind += kd * glIrr(gs, -nS, -N0) * su.glSky * 0.5 * M.trans * ao; }
  let L = glKeyDir();
  let kr = glKeyR();
  let nl = dot(nS, L);
  let wrapL = select(max(nl, 0.0), (nl + kr) * (nl + kr) / (4.0 * kr), abs(nl) < kr);
  var shv = 0.0;
  if (dot(N0, L) > -kr - 0.1) { shv = glKeyVis(P, N0); }
  let kc = glKeyCol() * su.glKey * shv * sShade;
  var dir = kd * kc * wrapL * mix(1.0, ao, 0.5);

  var dyn = vec3f(0.0);
  if (frame.flashPos.w > 0.0) {
    let fl = flashLight(P);
    dyn += brdf(M, V, fl.xyz, 0.2) * frame.flashColor.rgb * fl.w * su.flash * ao;
    dyn += kd * frame.flashColor.rgb * frame.flashPos.w * 0.012 * su.flash * gs.sv * saturate(M.n.y * 0.5 + 0.6) * ao;
  }
  if (frame.beamOrigin.w > 0.0) {
    for (var b = 0; b < 2; b++) { let bl = beamLight(b, P); if (bl.w > 0.0) { dyn += brdf(M, V, bl.xyz, 0.1) * frame.beamColor.rgb * bl.w * su.beam * beamShadow(b, P + N * 0.1); } }
  }
  dyn += localLights(M, P, N, V, ao);

  //
  var R = reflect(-V, nc); R = normalize(R + N0 * max(0.0, 0.03 - dot(R, N0)));
  //
  let cv = glVisAt(P, N0, R);
  var vf = 0.86 * cv + 0.20 * gs.sv + 0.19 * R.y - 0.14;
  if (!rockOn) { vf = 0.72 * cv + 0.75 * gs.sv - 0.30; }
  let vis = mix(1.0, saturate(vf), smoothstep(-0.15, 0.05, R.y));
  var refl = mix(E * 0.1, glSkyAt(R, rough) * su.glSky, vis);
  let so = cav * mix(1.0, M.ao, su.glSao) * la;
  var wgt = F * su.glSpec * su.refl * so;
  var glazeC = min(specL(nc, V, L, max(rough, su.glKmin), F0), vec3f(4.0)) * kc * PI * su.glSpec * su.glKspec * ((1.0 - 0.95 * cover) * so * hold);
  //
  if (built) { glazeC += E * vec3f(0.94, 1.01, 1.1) * (su.glWide * soak * soak * so); }
  //
  let sl = max(luminance(refl * wgt + glazeC), 1e-6);
  let s1 = sl * sl / (sl + su.glToe);
  let kn = s1 / (1.0 + s1 / max(su.glKnee, 0.01)) / sl;
  wgt *= kn; glazeC *= kn;
  //
  refl *= 1.0 - lv.y;
  let fw = foamC * lv.x * min(F * su.glSpec * su.glFoamS, vec3f(0.4)) * so * su.refl;
  glazeC += fw / (1.0 + luminance(fw) / 0.15);
  //
  if (rockOn) {
    let rn = stRunoff(P, N, M.n, fpx, 1.0 - cover);
    if (rn.x > 0.002) {
      let water = vec3f(0.95, 0.99, 1.05) * (E + kc * wrapL) * (su.glRun * (0.5 + rn.y * rn.y));
      ind = mix(ind, max(water, ind), rn.x); dir *= 1.0 - 0.5 * rn.x;
    }
  }
  let dl = max(luminance(ind + dir), 1e-6); let dx = dl * dl / (dl + su.glDtoe);
  let roll = dx / (1.0 + dx / max(su.glRoll, 0.01)) / dl;
  ind *= roll * ex; dir *= roll * ex; wgt *= ex; glazeC *= ex;
  let rr = 1.0;
  if (m >= 11 && m <= 13) { M.emi = trEmission(M.emi, m, P); }
  if (gRock.on > 0.5 && (su.stClay > 0.5 || su.stDbg > 0.5)) { dir = vec3f(0.0); glazeC = vec3f(0.0); wgt = vec3f(0.0); refl = vec3f(0.0); M.emi = vec3f(0.0); dyn = vec3f(0.0);
    ind = select(stDebug(N0) * 0.3, clodClay(N0, ao), su.stClay > 0.5); }
  ${'${LODC_SHADE}'} /*lodcore*/
  if (su.invDbg > 0.5) { dir = vec3f(0.0); glazeC = vec3f(0.0); wgt = vec3f(0.0); refl = vec3f(0.0); M.emi = vec3f(0.0); dyn = vec3f(0.0);
    ind = invClay(N0, ao); if (su.invDbg > 1.5) { ind = select(ind * 0.5, tn.rgb * (0.35 + 1.6 * ind.x), (code & 256u) != 0u); } }
  var col = (ind + dir + dyn + glazeC) * su.exposure + M.emi; if (su.clodDbgG > 0.5 && clodOn > 0.5) { col = clodDebug(col, N0); wgt = vec3f(0.0); }
  wgt *= su.exposure;
  let dbg = i32(su.debug) + i32(su.glDbg);
  if (dbg > 0) {
    let sp = wgt * refl + glazeC; let rf = refl; wgt = vec3f(0); refl = vec3f(0);
    switch (dbg) { case 1: { col = alb * 0.3; } case 2: { col = (nc * 0.5 + 0.5) * 0.3; } case 3: { col = vec3f(gs.sv) * 0.3; } case 4: { col = E * 0.3; } case 5: { col = vec3f(vis) * 0.3; } case 6: { col = vec3f(shv) * 0.3; }
      case 7: { col = vec3f(gs.gv) * 0.3; } case 8: { col = vec3f(lv.x, lv.z, lv.w) * 0.3; } case 9: { col = ind; } case 11: { col = sp; } case 12: { col = rf * 0.2; } case 13: { col = vec3f(cv) * 0.3; } case 14: { col = vec3f(gs.gw) * 0.3; } default: { col = dir; } }
  }
  let e = octEncode(R);
  o.c = vec4f(col, 1.0); o.w = vec4f(wgt, rr); o.r = vec4f(refl, M.mirror); o.n = vec4f(e, 0.0, 0.0);
  return o;
`;

export const GIL_DETAIL = {
  form: 1.4,
  relief: 1.8,
  cavity: 1.0,
  shadow: 0.8,
  lift: 0.45,
  turf: 0.2,
  shape: 0.6,
  masonry: 1.0,
  sink: 0.3,
};
const HELD = [
  '  let aoS = pow(saturate(vs.r), 1.8 * su.ao);',
  'ind = stO.ind; dir = stO.dir; glazeC = stO.glaze; wgt = stO.wgt;',
  'if (built) { let ic = invCast(P, l1);',
];
export function gilDetail(code, held = '') {
  const D = GIL_DETAIL,
    has = (s) => code.includes(s);
  const [h0, h1, h2] = held.split('@@').map((s, i) => s.replace(HELD[i], '').trim());
  const sx = has('fn sx_prep('),
    gx = /var<private>\s+gxK\s*:\s*f32/.test(code) && has('var<private> gxDn'),
    own = has('fn glDetailIn(');
  const mx = /(?:\/\*geofx-masonry\*\/ )?if \(built && uv\.x > -5400\.0[^\n]*mxg[^\n]*\n/.exec(code);
  if (!sx && !gx && !own && !mx && !h1) return code;
  const rep = (a, b) => {
    if (code.includes(a)) code = code.replace(a, () => b);
    else console.warn('[gil] detail anchor missing:', a);
  };
  let add = `
  var gdAlb = vec3f(1.0); var gdAo = 1.0; var gdSh = 1.0; var gdLift = 0.0; var gdP = P;
`;
  let fns = `
struct GlDetail { dn: vec3f, alb: vec3f, ao: f32, sh: f32, h: f32 };
fn glDetailNone() -> GlDetail { return GlDetail(vec3f(0.0), vec3f(1.0), 1.0, 1.0, 0.0); }
var<private> stLRf: vec3f;
fn stLLim(s: f32, lim: f32) -> f32 { return lim * s / sqrt(lim * lim + s * s); }
`;
  if (own)
    add += `  { let gd = glDetailIn(P, N0, V, m, fpx); glDn += gd.dn; gdAlb *= gd.alb; gdAo *= gd.ao; gdSh *= gd.sh; gdP -= N0 * gd.h; }\n`;
  if (gx) {
    add += `  if (gxK > 0.0) {
    let gk = saturate(gxK * su.gxAmt) * mix(1.0, su.gxTurf, saturate(gRock.cover));
    glDn += gxDn * (gk * ${f(D.relief)} * su.gxForm);
    gdAo *= mix(1.0, max(1.0 - gxCv, 0.2), saturate(gk * ${f(D.cavity)}));
    gdSh *= mix(1.0, max(gxSv, 0.2), saturate(gk * ${f(D.shadow)}));
    gdLift += gk * ${f(D.lift)};
    //
    let sink = max(dot(clodI.P - P, clodI.N), 0.0) * (1.0 - clodR.fresh);
    gdP += clodI.N * min(sink, 1.5) * saturate(gk * 2.0);
  }\n`;
  }
  if (sx) {
    add += `  if (sxOn > 0.5 && sxOn < 1.5) {
    glDn += sxDn * ${f(D.form)}; gdAlb *= sxAlb; gdAo *= sxCav;
    gdLift += ${f(D.turf)} * saturate(gRock.cover) * sxT.w;
`;
    if (has('var<private> sxDeep:') && has('var<private> sxDeepT:'))
      add += `    let dp = sxDeep + sxDeepT; gdSh *= saturate(1.0 - dp.x * 0.8); gdAo *= saturate(1.0 + 0.06 * dp.z - dp.y * 0.6);\n`;
    if (has('var<private> sxSoil'))
      add += `    if (sxSoil > 0.0) { gdAlb = mix(gdAlb, luminance(gdAlb) * vec3f(1.25, 0.95, 0.72), sxSoil * 0.6); }\n`;
    if (has('var<private> sxKc') && has('fn sxColumns(P: vec3f, fp: f32)') && has('fn sxColWeight(')) {
      const share =
        (has('fn sxColShare()') ? ' * sxColShare()' : '') + (has('fn sxColGone()') ? ' * (1.0 - sxColGone())' : '');
      const at = has('fn gxColP(') ? 'gxColP(gP)' : 'gP',
        full = /struct SxCol \{[^}]*tone: f32/.test(code);
      add += `    if (sxKc > 0.0) { let C = sxColumns(${at}, fpx); let kc = sxColWeight(C, N0) * saturate(sxKc) * (1.0 - 0.15 * clodF)${share};
      if (kc > 0.0) { glDn += (C.n - C.n0 * dot(C.n, C.n0)) * (kc * ${f(D.relief)}); gdAo *= mix(1.0, C.ao, kc); gdSh *= mix(1.0, C.sh, kc * ${f(D.shadow)}); gdLift += kc * ${f(D.lift)};${full ? ' gdAlb *= exp2(C.tone * 0.1 * kc);' : ''} } }\n`;
    }
    add += `  }\n`;
    if (has('var<private> sxDamp')) add += `  if (sxOn > 1.5) { gdAlb *= sxAlb * sxDamp; }\n`;
    code = code.replace(/\{ let sg = sxStonePost\(N, l1\);[^\n]*\n/, '');
    code = code.replace(
      /fn sxKeyDir\(\) -> vec3f \{/,
      'fn sxKeyDir() -> vec3f { return glKeyDir(); }\nfn sxKeyDir0() -> vec3f {',
    );
  }
  let gain = '';
  if (mx) {
    code = code.replace(mx[0], '');
    gain +=
      mx[0].replace(/let mxg = exp2\(/, `let mxg = exp2(${f(D.masonry)} * `) +
      `  if (built && uv.x > -5400.0 && uv.x < -4600.0) { gdP += N0 * (${f(D.sink)} * saturate(uv.y - 1.0)); }\n`;
  }
  if (h1) gain += `  ${h1}\n`;
  if (gain)
    add += `  { let built = m >= 1 && m <= 3; var ind = vec3f(1.0); var dir = ind; var dyn = ind; var glazeC = ind; var wgt = ind;\n${gain}  gdAlb *= ind; }\n`;
  add += `  M.n = normalize(M.n + glDn); M.nc = normalize(M.nc + glDn * 0.8); M.ao *= gdAo; gdAlb *= exp2(gdLift);\n`;
  rep('/*gildetail*/', add);
  rep('let gs = glFetch(P, N0);', 'let gs = glFetch(gdP, N0);');
  rep('shv = glKeyVis(P, N0); }', 'shv = glKeyVis(gdP, N0) * gdSh; }');
  rep('var soak = 0.0;', 'alb *= gdAlb;\n  var soak = 0.0;');
  rep(
    '  let rr = 1.0;',
    `  if (dot(glDn, glDn) > 1e-6) { let n1 = normalize(nS - glDn); let e0 = luminance(glIrr(gs, n1, N0)) + luminance(kc) * max(dot(n1, L), 0.0); let e1 = luminance(glIrr(gs, nS, N0)) + luminance(kc) * wrapL;
    let gk2 = clamp(pow(max(e1, 1e-4) / max(e0, 1e-4), ${f(D.shape)}), 0.6, 1.6); ind *= gk2; dir *= gk2; }
  let rr = 1.0;`,
  );
  rep('var wgt = F * su.glSpec * su.refl * so;', 'var wgt = F * su.glSpec * su.refl * so * mix(1.0, gdAo, 0.5);');
  return code + fns;
}
