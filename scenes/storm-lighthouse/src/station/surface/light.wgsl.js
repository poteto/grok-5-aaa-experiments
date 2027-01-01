import { GIL_FN, GIL_REFL } from '../../gil/shade.wgsl.js';
import { LODC_SHADE } from '../../lodcore/debug.js'; /*lodcore*/
import {
  TRANSPORT_ON,
  TRANSPORT_FN,
  TRANSPORT_VIS,
  TRANSPORT_SHADE,
  TRANSPORT_MIX,
  when as W,
} from './light-transport.wgsl.js';
const TR = (s) => (TRANSPORT_ON ? s : '');
export const GB_IN = /* wgsl */ `
fn FAST() -> bool { return su.prev0.z > 0.5; }
fn SAVE(k: f32) -> bool { return FAST() && k > 0.5; }
@group(1) @binding(1) var g0: texture_2d<f32>;
@group(1) @binding(2) var g1: texture_2d<f32>;
@group(1) @binding(3) var g2: texture_2d<f32>;
@group(1) @binding(4) var g3: texture_2d<f32>;
@group(1) @binding(5) var gD: texture_depth_2d;
@group(1) @binding(6) var voxT: texture_3d<f32>;
@group(1) @binding(9) var wxT: texture_3d<f32>;
fn depthAt(q: vec2i) -> f32 { return linearDepth(textureLoad(gD, clamp(q, vec2i(0), vec2i(frame.resolution.xy) - 1), 0)); }
fn posAt(q: vec2f, z: f32) -> vec3f {
  let uv = q * frame.resolution.zw; let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - frame.jitter.xy;
  let s = ndc * vec2f(frame.camRight.w * frame.camUp.w, frame.camRight.w);
  return frame.camPos.xyz + (frame.camFwd.xyz + frame.camRight.xyz * s.x + frame.camUp.xyz * s.y) * z;
}
fn toScreen(p: vec3f) -> vec3f { let c = frame.viewProj * vec4f(p, 1.0); return vec3f((c.xy / c.w) * vec2f(0.5, -0.5) + 0.5, c.w); }
`;

export const LIGHTFN = /* wgsl */ `
fn sside(n: vec3f, V: vec3f, code: u32) -> vec3f {
  let m = code & 31u;
  if (m == 10u || m == 15u) { return select(n, -n, dot(n, V) < 0.0); }
  if ((code & 128u) != 0u) { if (dot(n, V) < -0.3) { return -n; } }
  else if ((code & 64u) != 0u && dot(n, V) < 0.0) { return -n; }
  return n;
}
fn skyLobe() -> vec3f { return glKeyDir(); }
fn skyLobe2() -> vec3f { let l = glKeyDir(); return normalize(vec3f(-l.x, 0.75, -l.z)); }
${GIL_FN}
${TRANSPORT_FN}`;

export const VISPASS = /* wgsl */ `
@fragment fn fs(i: FsOut) -> @location(0) vec4f { return vec4f(1.0); }`;

export const SHADE = /* wgsl */ `
@group(1) @binding(10) var runT: texture_3d<f32>;
@group(1) @binding(11) var texA: texture_2d_array<f32>;
@group(1) @binding(12) var texB: texture_2d_array<f32>;
struct LO { @location(0) c: vec4f, @location(1) w: vec4f, @location(2) r: vec4f, @location(3) n: vec4f };

fn specL(n: vec3f, v: vec3f, l: vec3f, r: f32, f0: vec3f) -> vec3f { return specularGGX(n, v, l, r, f0); }
fn brdf(M: Mat, v: vec3f, l: vec3f, wrap: f32) -> vec3f {
  let nl = dot(M.n, l);
  let w = saturate((nl + wrap) / (1.0 + wrap));
  let f0 = mix(vec3f(M.f0), M.alb, M.metal);
  var o = M.alb * (1.0 - M.metal) * INV_PI * (w * (1.0 - 0.5 * M.mirror) + M.trans * saturate(-nl) * 0.5);
  let graze = mix(0.25, 1.0, smoothstep(0.1, 0.5, nl)) * mix(0.4, 1.0, smoothstep(0.05, 0.3, dot(M.nc, v)));
  o += specL(M.n, v, l, max(M.rough, 0.3), f0) * (1.0 - M.film * 0.6 * (1.0 - M.metal)) * su.sunSpec * graze;
  if (M.film > 0.0) { o += min(specL(M.nc, v, l, max(M.filmR, 0.22), vec3f(0.025)), vec3f(0.8)) * M.film * su.sunSpec * graze * su.sheen; }
  return o;
}
fn envSky(r: vec3f, rough: f32) -> vec3f {
  let c = envRadiance(normalize(vec3f(r.x, max(r.y, 0.02), r.z)), rough) * frame.keyColor.w;
  return mix(c * 0.45, c, smoothstep(-0.25, 0.08, r.y));
}
fn localLights(M: Mat, p: vec3f, N: vec3f, V: vec3f, ao: f32) -> vec3f {
  var s = vec3f(0.0); let cnt = ${W('select(i32(su.misc.x), 0, SAVE(su.lightsLite) && su.lights <= 0.0)', 'i32(su.misc.x)')};
  ${TR('let lc = SAVE(su.lightsLite); let kMin = select(0.002, clamp(0.006 / max(su.lights, 0.05), 0.006, 0.06), lc);')}
  for (var i = 0; i < cnt; i++) {
    let a = su.L[i * 3]; let d = a.xyz - p; let r2 = dot(d, d);
    if (r2 > a.w * a.w) { continue; }
    let b = su.L[i * 3 + 1]; let c0 = su.L[i * 3 + 2]; let r = sqrt(r2); let l = d / max(r, 1e-3);
    //
    let c = vec4f(c0.xyz, select(c0.w, step(3.5, c0.w), c0.w > 1.5));
    let w = sqr(saturate(1.0 - sqr(sqr(r / a.w))));
    //
    var lobe = 1.0;
    if (c.w > 0.5) {
      let ax = dot(-l, c.xyz);
      lobe = smoothstep(-0.05, 0.75, ax) * mix(1.0, 0.25, saturate(-l.y * 1.5));
    }
    let k = w * b.w * lobe / (r2 + mix(1.5, 5.0, c.w) * su.windowSpread);
    if (k < ${W('kMin', '0.002')}) { continue; }
    ${TR('// a light behind the surface adds nothing unless the wet film catches it\n    if (lc && dot(N, l) <= -0.2 && (M.film <= 0.0 || dot(M.nc, l) <= 0.0)) { continue; }\n    ')}var vis = 1.0;
    if (r > 2.5) { let src = a.xyz + c.xyz * 0.8 * c.w; let o = p + N * 0.6 + l * 0.5; let tt = march(o, normalize(src - o), distance(src, o) - 0.8, ${W('select(16, 12, lc)', '16')}, ${W('select(0.3, 0.6, lc)', '0.3')}); vis = select(0.1, 1.0, tt < 0.0); }
    //
    let nl = saturate(dot(M.n, l) * 0.9 + 0.1 * c.w + 0.05) * smoothstep(-0.2, 0.25, dot(N, l));
    let tintL = mix(b.rgb, vec3f(1.0, 0.72, 0.48), 0.45);
    s += (M.alb * (1.0 - 0.5 * M.metal) * INV_PI * nl + min(specL(M.nc, V, l, max(M.filmR, 0.4), vec3f(0.025)), vec3f(0.3)) * M.film * 0.6) * ${TR('trSpill(tintL, b.rgb, c0.w)').replace(/^$/, 'tintL')} * k * vis;
  }
  return s * ao * su.lights;
}
${TRANSPORT_SHADE}//
fn trSpill(legacy: vec3f, col: vec3f, w: f32) -> vec3f {
  if (w < 1.5) { return legacy; }
  return mix(legacy, col, saturate(w - select(2.0, 4.0, w > 3.5))) * mix(1.0, trWindowDay(), ${TRANSPORT_MIX});
}
@group(1) @binding(13) var gaT: texture_2d<f32>;
@group(1) @binding(14) var gbT: texture_2d<f32>;

@group(1) @binding(15) var glDepth: texture_depth_2d_array;
fn glKeyVis(p0: vec3f, n: vec3f) -> f32 { let p = p0 - mxOff;
  let X = select(vec4f(0.05245, 0.00000, 0.99862, -95.11761), vec4f(-0.85712, 0.00000, 0.51511, -122.94084), glRigB()); let Y = select(vec4f(0.61481, 0.78801, -0.03229, -63.07339), vec4f(0.33111, 0.76604, 0.55095, -79.87269), glRigB()); let Z = select(vec4f(-0.78693, 0.61566, 0.04133, -92.40849), vec4f(-0.39460, 0.64279, -0.65659, -41.66622), glRigB()); let S = select(vec4f(154.50507, 138.41080, 172.57101, 2064.00000), vec4f(186.11620, 135.70973, 139.03610, 1680.00000), glRigB());
  let tex = S.x / 2304.00000;
  let o = p + n * (tex * 1.5 + 0.02);
  let dim = vec2f(2304.00000, 2064.00000);
  let uv = vec2f((dot(o, X.xyz) - X.w) / S.x, (dot(o, Y.xyz) - Y.w) / S.y * S.w / dim.y);
  let z = (dot(o, Z.xyz) - Z.w) / S.z;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return 1.0; }
  let layer = i32(frame.stage2.w + 0.5);
  let zb = z + (0.04 + tex) / S.z;
  //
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
fn facetStep(q: vec2i, s: vec2i, z: f32) -> vec3f {
  let o = posAt(vec2f(q) + 0.5, z); let za = depthAt(q + s); let zb = depthAt(q - s);
  return select(o - posAt(vec2f(q - s) + 0.5, zb), posAt(vec2f(q + s) + 0.5, za) - o, abs(za - z) < abs(zb - z));
}

/*geofx-masonry*/
struct MxS { d: vec3f, off: f32, ao: f32, tone: f32 };
fn mxOpen(m: i32, uv: vec2f, N: vec3f) -> MxS {
  var o = MxS(vec3f(0.0), 0.0, 1.0, 1.0);
  let x = bitcast<u32>(uv.x); let y = bitcast<u32>(uv.y);
  if (m < 1 || m > 2 || (x >> 28u) != 13u || (y >> 28u) != 13u) { return o; }
  let T = select(vec3f(1.0, 0.0, 0.0), normalize(vec3f(N.z, 0.0, -N.x) + vec3f(1e-6, 0.0, 0.0)), abs(N.y) < 0.9);
  var t = (vec2f(f32(x & 1023u), f32((x >> 10u) & 1023u)) / 511.0 - 1.0) * 2.0;
  //
  t = t * (1.300 / sqrt(1.0 + dot(t, t) * 4.000));
  let lit = smoothstep(-0.100, 0.350, dot(N, glKeyDir()));
  o.d = (T * t.x + cross(N, T) * t.y) * mix(0.800, 1.0, lit);
  o.off = (f32((x >> 20u) & 255u) / 127.0 - 1.0) * 0.25;
  o.ao = 1.0 - f32(y & 255u) / 255.0 * mix(0.700, 0.800, lit);
  o.tone = exp2((f32((y >> 8u) & 1023u) / 511.0 - 1.0) * mix(0.500, 0.900, lit));
  return o;
}
@fragment fn fs(i: FsOut) -> LO {
  let q = vec2i(i.pos.xy); let d0 = textureLoad(gD, q, 0);
  var o: LO; o.c = vec4f(0); o.w = vec4f(0); o.r = vec4f(0); o.n = vec4f(0);
  if (d0 <= 0.0) { return o; }
  let z = linearDepth(d0); let P = posAt(i.pos.xy, z); let g = textureLoad(g0, q, 0); let code = u32(g.w); let m = i32(code & 31u);
  let toC = frame.camPos.xyz - P; let dist = length(toC); let V = toC / dist;
  var N = sside(normalize(g.xyz), V, code); let clodUv = clodOpen(g, textureLoad(g1, q, 0).xy, q, P, (2.0 * frame.camRight.w) / frame.resolution.y * z); N = clodBend(N, V); let N0 = N;
  if (m == 0 && su.facets > 0.0) {
    //
    let px0 = facetStep(q, vec2i(1, 0), z); let py0 = facetStep(q, vec2i(0, 1), z);
    let fnc = cross(px0, py0);
    if (dot(fnc, fnc) > 1e-12) { var nf = normalize(fnc); if (dot(nf, N) < 0.0) { nf = -nf; } N = normalize(mix(N, nf, 0.6 * saturate(su.facets) * smoothstep(0.6, 0.85, dot(nf, N)))); }
  }
  let uv = clodUv; let at = textureLoad(g2, q, 0) * vec4f(1.0, 1.0, 1.0, 1.0 - clodOn); let tn = textureLoad(g3, q, 0);

  //
  let fpx = (2.0 * frame.camRight.w) / frame.resolution.y * z;
  let rx = frame.camRight.xyz * fpx; let ry = -frame.camUp.xyz * fpx;
  gDx = rx + V * (-dot(rx, N) / max(dot(N, V), 0.15)); gDy = ry - V * (dot(ry, N) / max(dot(N, V), 0.15));
  gDx *= 0.7; gDy *= 0.7;   //
  gP = P; if (clodK > 0.0) { gP = clodMatP(P); } gN = N0; setFrame();
  gInst = (code & 32u) != 0u; gT = gFrameT; gB = gFrameB; gTN = 0.0; gG = mat2x2f();
  if (m == 7 || m == 14) {
    //
    let ua = textureLoad(g1, q + vec2i(1, 0), 0).xy - uv; let ub = textureLoad(g1, q - vec2i(1, 0), 0).xy - uv;
    let va = textureLoad(g1, q + vec2i(0, 1), 0).xy - uv; let vb = textureLoad(g1, q - vec2i(0, 1), 0).xy - uv;
    let ex = select(-ub, ua, dot(ua, ua) < dot(ub, ub) && dot(ua, ua) > 0.0); let ey = select(-vb, va, dot(va, va) < dot(vb, vb) && dot(va, va) > 0.0);
    let det = ex.x * ey.y - ex.y * ey.x;
    if (abs(det) > 1e-10 && length(ex) < fpx * 20.0 && length(ey) < fpx * 20.0) {
      let T = (gDx * ey.y - gDy * ex.y) / det; let B = (gDy * ex.x - gDx * ey.x) / det;
      if (dot(T, T) > 1e-12 && dot(B, B) > 1e-12) { gT = normalize(T); gB = normalize(B); gG = mat2x2f(ex, ey); gTN = 1.0; }
    }
  }
  let seed = round(at.x * 255.0) / 255.0;
  var M = material(m, P, N, V, uv, seed, at.y, at.z, tn.rgb * 2.0, tn.a, fpx);
  //
  let jf = smoothstep(0.02, 0.07, fpx);
  let jt = saturate(at.w * su.joints * mix(0.1, 1.3, fract(seed * 37.1 + 0.3))) * jf;
  if (gInst && (m == 1 || m == 2)) { M.alb *= 1.0 + 0.05 * jf * saturate(su.joints); }   //
  M.alb *= 1.0 - 0.3 * jt; M.ao *= 1.0 - 0.15 * jt; M.film *= 1.0 - jt; M.glaze *= 1.0 - jt;
  //
  M.n = normalize(M.n + V * max(0.0, 0.05 - dot(M.n, V)));
  M.nc = normalize(M.nc + V * max(0.0, 0.03 - dot(M.nc, V)));


  var glDn = vec3f(0.0); /*gildetail*/
  let rockOn = gRock.on > 0.5;
  let built = m >= 1 && m <= 3;
  let cover = select(0.0, saturate(gRock.cover), rockOn);
  //
  let lg = clodSlope(); let lf = lg.w;
  let mxs = mxOpen(m, uv, N0); mxOff = N0 * mxs.off; /*geofx-masonry*/
  let ld = lg.xyz * (saturate(lf * 2.0) * su.glFace) + mxs.d;
  let nG = normalize(N0 + ld); let nS = normalize(M.n + ld);
  let lm = clodSurf();
  let la = mix(1.0, lm.x, saturate(lf) * su.glLao) * mxs.ao;
  let gs = glFetch(P, N0);
  let ex = select(select(su.glExp2, su.glExp1, frame.stage.x < 1.5), su.glExp0, frame.stage.x < 0.5);

  //
  let al = max(luminance(M.alb), 1e-4);
  var alb = M.alb * mxs.tone;
  if (rockOn) { alb *= mix(0.05000 * pow(al / 0.05000, su.glAlb) * su.glRock / al, 0.08 * pow(al / 0.08, su.glTgam) * su.glTurf / al, cover); }
  if (!built && !rockOn && M.metal < 0.5) { alb *= 1.3; }
  if (built) { alb = mix(vec3f(al), alb, su.glSsat) * (0.10000 * pow(al / 0.10000, su.glSgam) * su.glStone / al); }

  //
  var soak = 0.0;
  var rough = max(M.rough, 0.4); var f0 = 0.02; var f90 = 0.15;
  if (built) { soak = saturate(su.glSoak * (1.0 - smoothstep(0.03, 0.08, al)) + su.glGlaze * M.glaze); rough = su.glSr; f0 = mix(su.glS0, su.glS1, soak); f90 = su.glS90; }
  var cav = 1.0; var hold = 1.0;
  var nc = normalize(mix(M.nc + mxs.d * 0.150, M.n + mxs.d * 0.150, su.glSdet) + vec3f(0.0, su.glStilt, 0.0));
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
  ${LODC_SHADE} /*lodcore*/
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
}`;

export const RESOLVE = /* wgsl */ `
@group(1) @binding(1) var cT: texture_2d<f32>; @group(1) @binding(2) var wT: texture_2d<f32>; @group(1) @binding(3) var rT: texture_2d<f32>;
@group(1) @binding(4) var nT: texture_2d<f32>; @group(1) @binding(5) var gD: texture_depth_2d; @group(1) @binding(6) var vT: texture_2d<f32>;
struct RO { @location(0) color: vec4f, @location(1) velocity: vec2f, @builtin(frag_depth) depth: f32 };
fn scr(p: vec3f) -> vec3f { let c = frame.viewProj * vec4f(p, 1.0); return vec3f((c.xy / c.w) * vec2f(0.5, -0.5) + 0.5, c.w); }
@fragment fn fs(i: FsOut) -> RO {
  let q = vec2i(i.pos.xy); let d = textureLoad(gD, q, 0);
  if (d <= 0.0) { discard; }
  var o: RO; o.depth = d; o.velocity = textureLoad(vT, q, 0).xy;
  let c = textureLoad(cT, q, 0).rgb; let w = textureLoad(wT, q, 0); var r = textureLoad(rT, q, 0).rgb;
  if (w.a < 0.28 && maxComp(w.rgb) > 0.015) {
    let P = worldFromDepth(i.uv, d); let R = octDecode(textureLoad(nT, q, 0).xy);
    let j = ign(i.pos.xy, frame.params.x);
    var t = 0.15 + linearDepth(d) * 0.005; var prev = 0.0;
    let NS = select(40, 24, su.prev0.z > 0.5);
    let grow = select(1.16, 1.28, su.prev0.z > 0.5);
    for (var k = 0; k < NS; k++) {
      let s = scr(P + R * t);
      if (s.z <= 0.0 || any(s.xy < vec2f(0.0)) || any(s.xy > vec2f(1.0))) { break; }
      let sd = textureLoad(gD, vec2i(s.xy * frame.resolution.xy), 0);
      let dz = s.z - linearDepth(sd);
      if (sd > 0.0 && dz > 0.0 && dz < (t - prev) * 2.0 + 0.4 + s.z * 0.01) {
        var a = prev; var b = t; var hs = s;
        for (var e = 0; e < 5; e++) { let mid = 0.5 * (a + b); let sm = scr(P + R * mid); let dd = sm.z - linearDepth(textureLoad(gD, vec2i(sm.xy * frame.resolution.xy), 0)); if (dd > 0.0) { b = mid; hs = sm; } else { a = mid; } }
        let edge = min(min(hs.x, 1.0 - hs.x), min(hs.y, 1.0 - hs.y));
        let hq = vec2i(hs.xy * frame.resolution.xy + (vec2f(j, fract(j * 7.0)) - 0.5) * w.a * 30.0);
        let hc = textureLoad(cT, clamp(hq, vec2i(0), vec2i(frame.resolution.xy) - 1), 0);
        let f = smoothstep(0.0, 0.08, edge) * (1.0 - smoothstep(0.12, 0.28, w.a)) * saturate(hc.a);
        r = mix(r, hc.rgb / max(su.exposure, 0.01), f);
        break;
      }
      prev = t; t = t * grow + 0.05 * j;
    }
  }
  o.color = vec4f(min(c + w.rgb * r, vec3f(200.0)), 1.0);
  return o;
}`;

export const GATHER = GIL_REFL;
export const DENOISE_ALL = '';

export const GLOW = /* wgsl */ `
@group(1) @binding(1) var gD: texture_depth_2d;
fn dAt(p: vec3f) -> vec3f { let c = frame.viewProj * vec4f(p, 1.0); return vec3f((c.xy / c.w) * vec2f(0.5, -0.5) + 0.5, c.w); }
@fragment fn fs(i: FsOut) -> SceneOut {
  let C = frame.beamOrigin.xyz; let s = dAt(C);
  if (s.z < 3.0 || su.glow <= 0.0 || su.debug > 0.0) { discard; }
  let V = viewRayJittered(i.uv); let oc = C - frame.camPos.xyz; let dist = length(oc); let along = dot(oc, V);
  if (along <= 0.0) { discard; }
  let off = V * along - oc; let r = length(vec2f(length(off.xz), off.y * 1.3));
  let pxr = dist * frame.camRight.w * 2.0 / max(frame.resolution.y, 1.0);
  let scale = max(1.0, pxr / 0.08);
  ${TR('let crop = su.glowCrop > 0.5;\n  ')}if (r > ${W('select(30.0, 14.0, crop)', '30.0')} * scale) { discard; }
  ${TR('if (crop && linearDepth(textureLoad(gD, vec2i(i.pos.xy), 0)) <= s.z - 12.0) { discard; }\n  ')}//
  var vis = 0.0;
  for (var k = 0; k < 8; k++) {
    let a = f32(k) * 2.4; let rr = 1.6 * sqrt(f32(k) / 8.0);
    let t = dAt(C + frame.camRight.xyz * cos(a) * rr + frame.camUp.xyz * sin(a) * rr);
    let q = clamp(vec2i(t.xy * frame.resolution.xy), vec2i(0), vec2i(frame.resolution.xy) - 1);
    vis += select(0.0, 0.125, linearDepth(textureLoad(gD, q, 0)) > s.z - 8.0);
  }
  let z = linearDepth(textureLoad(gD, vec2i(i.pos.xy), 0));
  let front = saturate((z - (s.z - 12.0)) / 8.0);
  let fl = pow(max(dot(-V, frame.beamDir0.xyz), dot(-V, frame.beamDir1.xyz)), 40.0);
  let k0 = mix(0.25, 1.0, smoothstep(25.0, 90.0, dist));
  let rn = r / scale;
  let rc = rn; let core = exp(-rc * rc / 2.2) * 0.35; let halo = 0.012 / (1.0 + rn * rn / 6.0) * (1.0 - smoothstep(5.0, 14.0, rn));
  let c = mix(vec3f(1.0, 0.55, 0.22), vec3f(1.0, 0.75, 0.45), exp(-rn * 0.5)) * (core + halo) * (1.0 + 3.0 * max(fl, 0.0)) * k0 * vis * front * mix(1.0, 0.35, smoothstep(1.0, 4.0, -off.y / scale));
  var o: SceneOut; o.color = vec4f(c * su.glow * su.lens, 1.0); o.velocity = vec2f(0.0); return o;
}`;

export const GIL_HELD = `
  let aoS = pow(saturate(vs.r), 1.8 * su.ao);
@@
ind = stO.ind; dir = stO.dir; glazeC = stO.glaze; wgt = stO.wgt;
@@
if (built) { let ic = invCast(P, l1);
`;
