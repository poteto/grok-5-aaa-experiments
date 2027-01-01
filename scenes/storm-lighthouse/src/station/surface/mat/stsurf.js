import { generated as __slGen } from '../../../engine/speed-load-cache.js';

import { genRelief, genGrowth, genTurf, maskRanges } from '../../../stonefx/stsurf_gen.js';

let SITE = null;
const f3 = (v) => (+v).toFixed(4);

export default {
  name: 'stsurf',
  knobs: {
    stSOn: 1,
    stSAlb: 1,
    stSTone: 1,
    stSStain: 1,
    stSRelief: 1,
    stSGrow: 1,
    stSWet: 1,
    stSDbg: 0,
    stSSat: 1,
    stSSheen: 1,
    stSTurf: 1,
    stSCover: 0.7,
    stSTurfSat: 0.92,
  },
  layers: [
    { key: 'rel', upload: (N) => __slGen('stonefx/stsurf_gen.js', 'genRelief', genRelief, [N]) },
    { key: 'grow', upload: (N) => __slGen('stonefx/stsurf_gen.js', 'genGrowth', genGrowth, [N]) },
    { key: 'turf', upload: (N) => __slGen('stonefx/stsurf_gen.js', 'genTurf', genTurf, [N]) },
  ],
  prepare(world, env) {
    const g = world.info?.stoneRock || null;
    const R = g
      ? maskRanges(g)
      : {
          flow: [0, 0.1, 0.2, 0.4, 0.7, 1],
          expo: [0.2, 0.4, 0.6, 0.8, 1, 1],
          fresh: [0, 0, 0.2, 0.3, 0.5, 0.8],
          wear: [0, 0, 0.2, 0.8, 1, 1],
          dmg: [0.2, 0.3, 0.5, 0.7, 0.9, 1],
          cav: [0, 0, 0, 0.2, 0.4, 0.6],
          top: 18,
          edge: 0.4,
        };
    const L = env.layout || {};
    const keep = L.tower?.c ? [L.tower.c[0], L.tower.c[1], L.tower.rFoot || 11] : [16, -14, 11];
    SITE = {
      R,
      wind: L.wind || [0.94, 0.34],
      keep: L.tower?.c ? [L.tower.c[0], L.tower.c[1], L.tower.rFoot || 11] : [16, -14, 11],
    };
  },
  build: (env) => ({
    site: SITE,
    loop: env.WORLD?.loop || 24,
    imp: (env.services?.impacts || env.WORLD?.impacts || [])
      .filter((e) => Number.isFinite(e.t) && e.pos)
      .slice(0, 6)
      .map((e) => [e.pos[0], e.pos[2], e.t, Math.max(e.radius || 24, 10)]),
  }),
  code: (Bd) => {
    const { R, wind, keep } = Bd.site;
    const dm0 = 0.4;
    const wl = Math.hypot(wind[0], wind[1]) || 1;
    const v2 = (a, b) => `vec2f(${f3(a)}, ${f3(b)})`;
    const fl0 = Math.min(R.flow[1], 0.3),
      fl1 = Math.max(fl0 + 0.3, R.flow[4]);
    const fr0 = Math.max(0.35, Math.min(R.fresh[2] + 0.1, 0.75)),
      fr1 = Math.max(fr0 + 0.2, R.fresh[5]);
    const frK = Math.min(1, 0.25 / Math.max(0.01, R.freshShare || 0));
    const cv1 = Math.max(0.35, Math.min(1, R.cav[5] / 0.8));
    const coarse = Math.min(1, Math.max(0, (R.edge - 0.3) / 0.4));
    return /* wgsl */ `
const STS_FLOW = ${v2(fl0, fl1)}; const STS_FRESH = ${v2(fr0, fr1)}; const STS_CAV = ${v2(0.03, cv1)};
const STS_DMG0 = ${f3(dm0)}; const STS_FRK = ${f3(frK)}; const STS_COARSE = ${f3(coarse)}; const STS_TOP = ${f3(Math.max(R.top, 10))};
const STS_WIND = ${v2(wind[0] / wl, wind[1] / wl)}; const STS_KEEP = vec3f(${keep.map(f3).join(', ')});
//
var<private> stsHost: vec4f;
fn stsKeep(k: f32) -> f32 { return select(1.0, 1.0 - saturate(k), gRock.on > 0.5 && su.stSOn > 0.5); }
fn stsN(x: f32, r: vec2f) -> f32 { return saturate((x - r.x) / (r.y - r.x)); }
fn stsV(p: vec3f) -> f32 { return clamp((volNoise(p).a - 0.5) * 4.0, -1.0, 1.0); }
fn stsGrow(a: f32, s: f32, soft: f32) -> f32 { return saturate((a - (1.0 - s)) / soft + 0.5) * saturate(s * 8.0); }
//
fn stsZone(P: vec3f) -> f32 { return smoothstep(-0.1, 0.6, stsV(P / 60.0 + 0.47) + (gRock.fresh - 0.25) * 0.8); }
fn stsTint(c: vec3f, t: vec3f) -> vec3f { return c * t / luminance(t); }

var<private> stsLod: f32; var<private> stsUV0: vec2f; var<private> stsW: vec3f;
fn stsA(l: i32, tile: f32, o: f32) -> vec4f { return textureSampleLevel(texA, sampRepeat, stsUV0 / tile + o, l, max(stsLod - log2(tile), 0.0)); }
fn stsB(l: i32, tile: f32, o: f32) -> vec4f { return textureSampleLevel(texB, sampRepeat, stsUV0 / tile + o, l, max(stsLod - log2(tile), 0.0)); }
//
fn stsTriA(l: i32, tile: f32, o: f32) -> vec4f {
  let p = gP / tile + o; let lod = max(stsLod - log2(tile), 0.0); var a = vec4f(0.0);
  if (stsW.x > 0.0) { a += textureSampleLevel(texA, sampRepeat, p.zy, l, lod) * stsW.x; }
  if (stsW.y > 0.0) { a += textureSampleLevel(texA, sampRepeat, p.xz + 0.37, l, lod) * stsW.y; }
  if (stsW.z > 0.0) { a += textureSampleLevel(texA, sampRepeat, p.xy + 0.61, l, lod) * stsW.z; }
  return a;
}
struct StsR { c: vec4f, dn: vec3f, h: f32, cr: f32 };
fn stsRel(tile: f32, o: f32, sharp: f32) -> StsR {
  let p = gP / tile + o; let dx = gDx / tile * sharp; let dy = gDy / tile * sharp;
  var r: StsR; r.c = vec4f(0.0); r.dn = vec3f(0.0); r.h = 0.0; r.cr = 0.0;
  if (stsW.x > 0.0) { let a = textureSampleGrad(texA, sampRepeat, p.zy, stsurf_rel, dx.zy, dy.zy); let b = textureSampleGrad(texB, sampRepeat, p.zy, stsurf_rel, dx.zy, dy.zy); let t = -(b.rg * 2.0 - 1.0);
    r.c += a * stsW.x; r.h += b.b * stsW.x; r.cr += b.a * stsW.x; r.dn += vec3f(0.0, t.y, t.x) * stsW.x; }
  if (stsW.y > 0.0) { let a = textureSampleGrad(texA, sampRepeat, p.xz + 0.37, stsurf_rel, dx.xz, dy.xz); let b = textureSampleGrad(texB, sampRepeat, p.xz + 0.37, stsurf_rel, dx.xz, dy.xz); let t = -(b.rg * 2.0 - 1.0);
    r.c += a * stsW.y; r.h += b.b * stsW.y; r.cr += b.a * stsW.y; r.dn += vec3f(t.x, 0.0, t.y) * stsW.y; }
  if (stsW.z > 0.0) { let a = textureSampleGrad(texA, sampRepeat, p.xy + 0.61, stsurf_rel, dx.xy, dy.xy); let b = textureSampleGrad(texB, sampRepeat, p.xy + 0.61, stsurf_rel, dx.xy, dy.xy); let t = -(b.rg * 2.0 - 1.0);
    r.c += a * stsW.z; r.h += b.b * stsW.z; r.cr += b.a * stsW.z; r.dn += vec3f(t.x, t.y, 0.0) * stsW.z; }
  return r;
}
fn stsTriB(l: i32, tile: f32, o: f32) -> vec4f {
  let p = gP / tile + o; let lod = max(stsLod - log2(tile), 0.0); var a = vec4f(0.0);
  if (stsW.x > 0.0) { a += textureSampleLevel(texB, sampRepeat, p.zy, l, lod) * stsW.x; }
  if (stsW.y > 0.0) { a += textureSampleLevel(texB, sampRepeat, p.xz + 0.37, l, lod) * stsW.y; }
  if (stsW.z > 0.0) { a += textureSampleLevel(texB, sampRepeat, p.xy + 0.61, l, lod) * stsW.z; }
  return a;
}
var<private> stsFallW: f32;
fn stsFall(sc: f32, o: f32, second: bool) -> vec4f {
  let A = vec2f(0.83, 0.56); let B = vec2f(-0.56, 0.83);
  let lod = max(stsLod - log2(sc), 0.0);
  let ua = vec2f(dot(gP.xz, A), gP.y) / sc + o; let ub = vec2f(dot(gP.xz, B), gP.y) / sc + o + 0.43;
  if (second) { return mix(textureSampleLevel(texB, sampRepeat, ub, stsurf_turf, lod), textureSampleLevel(texB, sampRepeat, ua, stsurf_turf, lod), stsFallW); }
  return mix(textureSampleLevel(texA, sampRepeat, ub, stsurf_turf, lod), textureSampleLevel(texA, sampRepeat, ua, stsurf_turf, lod), stsFallW);
}
struct StsT { a: vec4f, b: f32, dn: vec3f };
//
fn stsTurfT(tile: f32, o: f32, sharp: f32) -> StsT {
  let p = gP / tile + o; let dx = gDx / tile * sharp; let dy = gDy / tile * sharp;
  var r: StsT; r.a = vec4f(0.0); r.b = 0.0; r.dn = vec3f(0.0);
  var w = pow(abs(gN) * vec3f(1.0, 1.6, 1.0), vec3f(6.0)); w /= (w.x + w.y + w.z); w = max(w - 0.15, vec3f(0.0)); w /= (w.x + w.y + w.z);
  if (w.x > 0.0) { let a = textureSampleGrad(texA, sampRepeat, p.zy, stsurf_turf, dx.zy, dy.zy); let b = textureSampleGrad(texB, sampRepeat, p.zy, stsurf_turf, dx.zy, dy.zy); let t = -(b.rg * 2.0 - 1.0);
    r.a += a * w.x; r.b += b.b * w.x; r.dn += vec3f(0.0, t.y, t.x) * w.x; }
  if (w.y > 0.0) { let a = textureSampleGrad(texA, sampRepeat, p.xz, stsurf_turf, dx.xz, dy.xz); let b = textureSampleGrad(texB, sampRepeat, p.xz, stsurf_turf, dx.xz, dy.xz); let t = -(b.rg * 2.0 - 1.0);
    r.a += a * w.y; r.b += b.b * w.y; r.dn += vec3f(t.x, 0.0, t.y) * w.y; }
  if (w.z > 0.0) { let a = textureSampleGrad(texA, sampRepeat, p.xy + 0.41, stsurf_turf, dx.xy, dy.xy); let b = textureSampleGrad(texB, sampRepeat, p.xy + 0.41, stsurf_turf, dx.xy, dy.xy); let t = -(b.rg * 2.0 - 1.0);
    r.a += a * w.z; r.b += b.b * w.z; r.dn += vec3f(t.x, t.y, 0.0) * w.z; }
  return r;
}
fn stsAfter(P: vec3f, t: f32) -> f32 {
  var e = 0.0;
  ${(Bd.imp || [])
    .map(
      ([x, z, t, r]) => `{ let d = distance(P.xz, vec2f(${f3(x)}, ${f3(z)}));
    let a0 = t - ${f3(t - 0.5)} - d / 30.0; let a = a0 - ${f3(Bd.loop)} * floor(a0 / ${f3(Bd.loop)});
    e = max(e, smoothstep(0.0, 1.0, a) * exp(-max(a - 1.0, 0.0) / 4.0) * (1.0 - smoothstep(${f3(r * 1.2)}, ${f3(r * 3.0)}, d))); }`,
    )
    .join('\n  ')}
  return e;
}

fn stsurf_mat(M0: Mat, I: MatIn) -> Mat {
  if (gRock.on < 0.5 || su.stSOn < 0.5) {
    if (gRock.on > 0.5 && su.stSDbg > 19.5) { let k = i32(su.stSDbg) - 20; let th = f32(k - 2) / 8.0 + 0.0625; let d = select(select(vec3f(0.0), vec3f(1.0), vec3f(luminance(M0.alb) / 0.2, M0.glaze, M0.film) > vec3f(th)), vec3f(f32(k)), k < 2); gRock.wet = d.r; gRock.film = d.g; gRock.run = d.b; }
    return M0;
  }
  var M = M0;
  let P = I.P; let N = I.N; let px = max(I.fp, 0.01); let t = frame.camPos.w;
  let kT = su.stSTone; let kS = su.stSStain; let kR = su.stSRelief * mix(1.0, su.clodOld, clodF); let kG = su.stSGrow;

  stsLod = log2(max(px, 0.7 * max(length(gDx), length(gDy))) * 1024.0);
  let vn = volNoise(P / 23.0 + 0.11);
  let mid3 = clamp((vn.a - 0.5) * 4.0, -1.0, 1.0);
  var w = pow(abs(gN), vec3f(8.0)); w /= (w.x + w.y + w.z); w = max(w - 0.2, vec3f(0.0)); stsW = w / (w.x + w.y + w.z);
  let an = abs(gN) + (vn.a - 0.5) * vec3f(0.4, -0.3, 0.1);
  stsUV0 = select(select(P.xy + 7.1, P.xz + 3.3, an.y > an.z), P.zy, an.x > max(an.y, an.z));
  let fa = abs(dot(gN.xz, vec2f(-0.56, 0.83))); let fb = abs(dot(gN.xz, vec2f(0.83, 0.56)));
  stsFallW = smoothstep(0.35, 0.65, fa / (fa + fb + 1e-4));

  let side = 1.0 - smoothstep(0.55, 0.85, gN.y);
  let up = smoothstep(0.3, 0.8, gN.y);
  let oxz = gN.xz / max(length(gN.xz), 1e-3);
  let region = stsV(P / 70.0 + 0.21);
  let region2 = stsV(P / 52.0 + 0.63);

  let flowV = stsN(gRock.flow, STS_FLOW);
  let flow = max(flowV, smoothstep(0.3, 0.9, gH.flow) * gH.valid * 0.6);
  let expo = gRock.expo;
  let wear = smoothstep(0.15, 0.9, gRock.wear);
  let fresh0 = stsN(gRock.fresh, STS_FRESH);
  let cav = max(stsN(gRock.cav, STS_CAV), saturate(-gH.bend * 1.5) * (1.0 - side) * 0.6);
  let dmg = saturate(0.5 + (gRock.dmg - STS_DMG0) * 1.4 + region2 * 0.25);
  let foam = stsHost.w;

  let G0 = stsTriA(stsurf_grow, 43.0, 0.13); let G0b = stsTriB(stsurf_grow, 43.0, 0.13);
  let G1 = stsA(stsurf_grow, 17.0, 0.41); let G1b = stsB(stsurf_grow, 17.0, 0.41);
  let R1 = stsFall(30.0, 0.0, false);

  let fresh = smoothstep(0.0, 1.0, fresh0) * stsGrow(0.5 + (G0.g * 0.6 + G1.g * 0.4 - 0.5) * 1.5, mix(STS_FRK, 1.0, step(0.99, STS_FRK)), 0.3);
  //
  var dn = vec3f(0.0); var rtone = 0.0; var pit = 0.0; var rcav = 0.0; var crack = 0.0; var rh = 0.5;
  let zone = stsZone(P);
  let upper = smoothstep(0.35, 0.7, P.y / STS_TOP);
  let act = mix(0.65, 1.1, zone) * (1.0 - 0.3 * wear) * mix(1.0, 0.9, upper);
  if (kR > 0.0) {
    let A = stsRel(26.0, 0.17, 0.95);
    let far = 1.0 - smoothstep(0.25, 0.6, px);
    //
    let k1 = act * kR * 0.65;
    let kc = mix(0.95, 1.1, STS_COARSE) * act * kR;
    let C = stsRel(44.0, 0.53, 0.8);
    dn = A.dn * 1.3 * k1 * far + C.dn * 1.9 * kc;
    rtone = (A.c.r - 0.5) * 0.9 * k1 + (C.c.r - 0.5) * 1.4 * kc;
    pit = saturate(A.c.g * 0.9 * k1 + C.c.g * 0.7 * kc);
    rcav = saturate(A.c.a * 1.0 * k1 + C.c.a * 1.2 * kc);
    crack = saturate(max(A.cr * 1.8 * k1 * far, C.cr * 1.8 * kc) * mix(0.6, 1.2, zone));
    rh = mix(0.5, A.h * 0.4 + C.h * 0.6, saturate(act * kR));
  }
  //
  let joint = smoothstep(0.25, 0.8, gRock.cav) * zone * saturate(kR);
  dn -= N * dot(dn, N);

  //
  let l0 = max(luminance(M0.alb), 1e-4);
  var c = M0.alb;
  //
  let E = 5.0 + 6.0 * expo;
  let zw = P.y / E + region * 0.25 + (G0.b - 0.5) * 0.4 - flow * 0.15;
  let sea = 1.0 - smoothstep(0.4, 1.3, zw);
  if (kT > 0.0) {
    //
    var b = mix(c, l0 * vec3f(0.98, 1.0, 1.03), 0.6);
    //
    let mot = region * 0.5 + (G0.b - 0.5) * 1.2 + (G1.b - 0.5) * 0.45 + mid3 * 0.25;
    b *= exp2(mot);
    //
    let rind = stsGrow(0.5 + (G1.g * 0.2 + G0.g * 0.8 - 0.5) * 1.5 + cav * 0.1, 0.4, 0.6) * (1.0 - fresh);
    b *= mix(1.1, 0.82, rind);
    //
    b = mix(b, b * 1.15 * vec3f(0.98, 1.0, 1.03), fresh * (1.0 - 0.7 * sea));
    b *= mix(1.0, 0.88, wear * sea) * 0.95;
    c = mix(c, b, kT);
  }
  c *= clamp(1.0 + rtone, 0.5, 1.2) * (1.0 - 0.3 * pit) * (1.0 - 0.35 * rcav) * (1.0 - 0.5 * crack) * (1.0 + 0.15 * act * kR * (1.0 - 0.4 * sea));
  c *= 1.0 - 0.3 * joint;
  //
  let lc0 = max(luminance(c), 1e-4);
  let knee = 0.1;
  let lc1 = select(lc0, knee + (lc0 - knee) / (1.0 + (lc0 - knee) / 0.15), lc0 > knee);
  c *= mix(1.0, lc1 / lc0 * 0.92, saturate(kT) * upper);
  //
  c *= mix(1.0, mix(1.22, 1.0, upper) * mix(1.0, 1.1, stsHost.x), saturate(kT));

  //
  var stain = 0.0;
  if (kS > 0.0) {
    let above = smoothstep(0.3, 1.0, zw);
    //
    let pf = (G0b.r - 0.5) * 0.5 + (G0b.g - 0.5) * 0.5 + region2 * 0.45 + (G1b.r - 0.5) * 0.12 + rcav * 0.05;
    let patchS = smoothstep(0.05, 0.5, pf);
    stain = saturate(patchS * 0.5) * mix(0.15, 1.0, above) * (1.0 - 0.6 * fresh) * kS;
    let iron = mix(vec3f(1.25, 1.0, 0.74), vec3f(1.35, 0.99, 0.66), G0b.g);
    c = mix(c, stsTint(c, iron) * 1.1, stain);
    c *= 1.0 - 0.02 * kS;
  }

  //
  var turf = 0.0; var cover = 0.0; var tn = vec3f(0.0, 1.0, 0.0); var tao = 1.0; var tdamp = 0.0; var tsoil = 0.0;
  let m0 = saturate(gRock.turf);
  if (kG > 0.0 && m0 > 0.01) {
    //
    let graze = 1.0 - smoothstep(0.15, 0.5, abs(dot(gN, I.V)));
    let T = stsTurfT(56.0, 0.21, mix(0.8, 1.3, graze));
    let steep = 1.0 - smoothstep(0.2, 0.55, gN.y);
    let hol = clamp(-gH.bend * 1.5, -1.0, 1.0) * gH.valid;
    //
    //
    let T2 = textureSampleLevel(texB, sampRepeat, (P.xz + vec2f(P.y * 0.5, -P.y * 0.4)) / 17.0 + 0.4, stsurf_turf, max(stsLod - 4.5, 0.0)).b;
    //
    let fray = (T.a.a - 0.5) * 0.3 + (T2 - 0.55) * 0.35 + hol * 0.05 - (rh - 0.5) * 0.12 + max(gRock.cav - 0.2, 0.0) * 0.15 + crack * 0.08;
    let edge = m0 - 0.2 / max(su.stSCover, 0.2) - 0.08 * (1.0 - smoothstep(0.3, 0.7, gN.y)) + fray;
    let soft = 0.08 + 0.2 * smoothstep(0.15, 0.6, px);
    let cap = saturate(edge / soft + 0.5) * smoothstep(0.01, 0.06, m0);
    let gate = smoothstep(-0.7, -0.3, gN.y) * (1.0 - 0.5 * wear) * saturate(kG);
    turf = cap * gate;
    //
    tsoil = saturate((edge + 0.18) / 0.2 + 0.5) * smoothstep(0.02, 0.1, m0) * gate * (1.0 - turf);
    c = mix(c, c * vec3f(0.7, 0.66, 0.6), tsoil);
    if (turf > 0.0) {
      //
      let q = vec2f(P.x + P.y * 0.4, P.z - P.y * 0.3);
      let B0 = textureSampleLevel(texB, sampRepeat, q / 60.0 + 0.2, stsurf_grow, 2.0).g;
      let B1 = textureSampleLevel(texB, sampRepeat, q.yx / 50.0 + 0.7, stsurf_grow, 2.0).g;
      //
      let s1 = volNoise(P / vec3f(34.0, 26.0, 34.0) + 0.37); let s2 = volNoise(P / vec3f(15.0, 12.0, 15.0) + 0.71);
      let stand = clamp((s1.a - 0.5) * 3.0 + (s2.a - 0.5) * 1.6, -1.0, 1.0);
      let stand2 = clamp((s1.g - 0.5) * 3.0 + (s2.g - 0.5) * 1.6, -1.0, 1.0);
      //
      let moist = 0.5 + (B0 - 0.5) * 1.0 + region * 0.15 + stand * 0.12 + hol * 0.12 + (flowV - 0.3) * 0.25 - (expo - 0.6) * 0.25 + (m0 - 0.7) * 0.15;
      let hollow = saturate((0.5 - T.b) * 2.5 + hol * 0.3) * (1.0 - 0.4 * graze);
      let straw = smoothstep(0.65, 0.25, moist);
      let brown = smoothstep(0.4, 0.85, B1 + region2 * 0.12 + stand2 * 0.12 + (1.0 - smoothstep(0.0, 0.2, edge)) * 0.12);
      var hue = mix(vec3f(0.74, 1.12, 0.54), vec3f(1.12, 1.01, 0.62), straw * 0.45);
      hue = mix(hue, vec3f(1.2, 0.97, 0.76), brown * 0.4);
      hue = max(mix(vec3f(1.0), hue / luminance(hue), 1.55 * su.stSTurfSat), vec3f(0.05));
      //
      let under = clamp(l0 / 0.08, 0.6, 1.5);
      //
      let s3 = volNoise(P / vec3f(11.0, 16.0, 11.0) + 0.13);
      let shag = clamp((s3.a - 0.5) * 4.0 + (s3.g - 0.5) * 2.0, -1.0, 1.0);
      let tone = (B1 - 0.5) * 0.4 + region2 * 0.15 + (T.a.r - 0.5) * mix(1.8, 1.4, graze) + stand * 0.3 + shag * 0.6 - hollow * 0.7 + straw * 0.12 - brown * 0.2;
      let lt = 0.074 * su.stSTurf * exp2(tone) * mix(1.0, under, 0.4);
      c = mix(c, hue * lt, turf);
      tn = normalize(mix(gN, M0.n, 0.5) + T.dn * mix(1.1, 0.8, graze) + vec3f(stand * 0.2 + shag * 0.3, 0.1 + 0.15 * steep + shag * 0.25, stand2 * 0.2 - shag * 0.2));
      tao = M0.ao * mix(0.6, 1.0, smoothstep(0.2, 0.8, T.b)) * 0.95;
      tdamp = hollow;
    }
    cover = turf;
    dn *= 1.0 - 0.8 * turf;
  }

  // ---- water ----
  c = sat3(c, su.stSSat) * su.stSAlb;
  c = mix(c, M0.alb, foam);
  let shelter = smoothstep(-0.6, 0.05, gN.y);
  let drain = smoothstep(0.4, 0.95, flow + (R1.b - 0.5) * 0.3 * side);
  var live = 0.0;
  if (P.y < 24.0 && zw < 1.8) {
    let wa = finish_wash(P.xz - oxz * 2.5); let wb = finish_wash(P.xz + oxz * 2.0);
    let w0 = saturate(max(wa.x, wb.x) + max(wa.w, wb.w) * 2.0 + length(wa.yz + wb.yz) * 0.15);
    live = max(w0 * (1.0 - smoothstep(3.0, 10.0, gH.drop)), stsAfter(P, t) * 0.6) * (1.0 - smoothstep(1.0, 1.8, zw));
  }
  let wet = saturate(max(max(0.6 + 0.15 * shelter + region * 0.1 + mid3 * 0.08, max(sea, stsHost.x)), max(drain, live)) + cav * 0.05);
  //
  let shoulder = smoothstep(0.2, 0.75, gN.y) * smoothstep(0.3, 0.65, gRock.sky);
  let body = 0.32 + 0.4 * max(wear, sea * 0.8) + 0.35 * shoulder + 0.2 * drain + 0.2 * live - 0.12 * (dmg - 0.5);
  let brk = (rh - 0.5) * 0.25 + (G0.b - 0.5) * 0.25 + mid3 * 0.08 - crack * 0.15 - rcav * 0.05;
  let film = saturate(body + brk) * shelter * (1.0 - 0.8 * cover) * (1.0 - 0.2 * tsoil);
  let runZ = max(1.0 - smoothstep(1.0, 1.8, zw), live);
  var rill = 0.0; if (runZ > 0.0 && side > 0.0 && flowV * 0.8 + flow * 0.3 + live * 0.2 > 0.25) { rill = stsFall(22.0, 0.3, true).a; }
  let run = saturate(max(smoothstep(0.45, 1.0, flowV * 0.8 + flow * 0.3 + live * 0.2 + (R1.b - 0.5) * 0.4) * runZ * mix(0.7, 0.35 + 0.8 * saturate(rill * 2.5), side), foam) * shelter) * (1.0 - 0.8 * cover);

  var n = normalize(M0.n + dn);
  //
  n = normalize(mix(n, M0.n, 0.3 * wear * saturate(kR)));
  n = normalize(mix(n, normalize(tn + dn), cover));
  M.n = n;
  M.nc = normalize(mix(mix(M0.nc, n, 0.3) + dn * 0.1, tn, cover));
  M.ao = mix(M0.ao * (1.0 - 0.25 * crack) * (1.0 - 0.2 * rcav) * (1.0 - 0.1 * pit) * (1.0 - 0.25 * joint) * mix(1.0, mix(1.0, 0.88, upper), saturate(kT)) * (1.0 - 0.25 * tsoil), tao, cover);
  M.alb = c;
  //
  M.rough = mix(M0.rough, mix(0.85, 0.6, tdamp), cover);
  M.glaze *= 1.0 - 0.85 * cover; M.film *= 1.0 - 0.8 * cover;
  M.trans = mix(M.trans, 0.3, cover);
  if (su.stSWet > 0.0) {
    gRock.wet = wet; gRock.film = film; gRock.run = run;
    gRock.filmR = clamp(mix(0.32, 0.16, saturate(wear * 0.8 + shoulder * 0.3 + live * 0.3)) + 0.08 * dmg + 0.1 * cover + 0.05 * smoothstep(0.1, 0.4, px) - 0.05 * run, 0.08, 0.5);
    //
    let add = film * 0.3 * up * mix(1.0, 0.2, sea) * su.stSSheen * su.stSWet;
    M.glaze = max(M.glaze, saturate(max(M.glaze, M.glaze * 0.6 + add) * (1.0 - 0.15 * crack)));
  }
  gRock.cover = cover;

  if (su.stSDbg > 0.5) {
    //
    var d = M.alb * 6.0;
    if (su.stSDbg > 1.5) { d = vec3f(stain, turf, gRock.turf); }
    if (su.stSDbg > 2.5) { d = vec3f(crack, pit, rcav); }
    if (su.stSDbg > 3.5) { d = vec3f(live, drain, sea); }
    if (su.stSDbg > 4.5) { d = stsHost.xyz; }
    if (su.stSDbg > 19.5) { let k = i32(su.stSDbg) - 20; let th = f32(k - 2) / 8.0 + 0.0625; d = select(select(vec3f(0.0), vec3f(1.0), vec3f(luminance(M.alb) / 0.2, luminance(M0.alb) / 0.2, gRock.film) > vec3f(th)), vec3f(f32(k)), k < 2); }
    gRock.wet = d.r; gRock.film = d.g; gRock.run = d.b;
  }
  return M;
}
`;
  },
};
