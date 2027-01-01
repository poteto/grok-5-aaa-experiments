import { scratchTexture } from '../../engine/scratch.js';
/*join*/

import { storageBuffer, bindGroup, computePipeline } from '../../engine/gpu.js';
import { keep, renderAsync } from '../../engine/loader.js';
import { HEAD } from '../parcel/surface.js';
import { PARCEL_LIGHT } from '../parcel/light.js';
import { SHORE_LOOKUP } from '../parcel/shore.js';
import { MAXC } from './crests.js';
import { SWELL_WGSL, fxBind, LK, EXT, XK, STK } from './swell.js';
import { zeroExit } from '../liquid/liq-more.js';

const BODYC = 960,
  SPRAYC = 192,
  KID = 16;
const CPER = BODYC + SPRAYC,
  NC = CPER * MAXC + 3200,
  NR = NC * KID;

const STRUCT = /* wgsl */ `
struct RP { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
struct CL { p: vec4f, t: vec4f, n: vec4f, v: vec4f, c0: vec4f, c1: vec4f, x: vec4f, anc: vec4f };
`;

const SIM =
  fxBind(2, 8) +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> view: View;
@group(2) @binding(1) var rep: sampler;
@group(2) @binding(2) var clp: sampler;
@group(2) @binding(3) var A_: texture_2d_array<f32>;
@group(2) @binding(4) var B_: texture_2d_array<f32>;
@group(2) @binding(5) var dispT: texture_2d_array<f32>;
@group(2) @binding(6) var shoreT: texture_2d<f32>;
@group(2) @binding(7) var foamT: texture_2d<f32>;
@group(2) @binding(9) var<storage, read_write> outC: array<CL>;
@group(2) @binding(10) var<storage, read_write> args: array<atomic<u32>, 4>;
` +
  STRUCT +
  HEAD +
  SHORE_LOOKUP +
  PARCEL_LIGHT +
  SWELL_WGSL +
  /* wgsl */ `
fn rr3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 77u)) >> vec3u(8u)) / 16777216.0; }
//
//
fn rollLight(p: vec3f, n: vec3f, V: vec3f, phi: f32, thin: f32, sh: f32) -> vec3f {
  let L = frame.keyDir.xyz;
  let sky = ambientDiffuse(vec3f(0, 1, 0));
  let skyN = ambientDiffuse(normalize(n + vec3f(0, 0.6, 0)));
  let up = saturate(n.y * 0.5 + 0.5);
  var c = mix(sky, skyN, 0.5) * (0.45 + 0.9 * up) * mix(0.25, 1.25, phi) * 1.4;
  let K = frame.keyColor.rgb * sh * INV_PI;
  let cs = dot(-V, L);
  let wrapd = saturate((dot(n, L) + 0.5) / 1.5);
  //
  c += K * (0.10 + 0.35 * wrapd) * mix(0.35, 1.0, phi);
  c += K * max(phaseHG(cs, 0.6) - 0.08, 0.0) * 0.5 * thin;
  c *= vec3f(0.80, 0.82, 0.84);
  if (frame.ev8.x > 0.5) { c = mix(vec3f(luminance(c)) * vec3f(0.97, 1.0, 1.04), c, 0.35); }
  if (frame.flashPos.w > 0.0) { let f = flashLight(p); c += frame.flashColor.rgb * (0.18 * min(f.w, 4.0)) * INV_PI * saturate(dot(n, f.xyz) * 0.8 + 0.15) * phi; }
  return c;
}
//
var<private> rlChop: f32 = 1.0;
fn surf(q: vec2f) -> vec3f {
  let a = cA(q);
  let d = a.xyz + bandD(q, 1, 1.5) * vec3f(0.3, 1.0, 0.3) * rlChop * chopGain(q, a.y) * frame.ev12.z;
  return vec3f(q.x + d.x, d.y, q.y + d.z);
}
//
fn envT(x: f32) -> f32 { return smoothstep(-0.45, 0.0, x) * (1.0 - smoothstep(0.3, 1.15, x)) * (1.0 - 0.4 * saturate(x)); }
//
//
fn path(s: f32, x0: f32, run: f32, lay: f32, hop: f32) -> vec3f {
  let x = x0 + run * s * (1.3 - 0.3 * s);
  let y = mix(lay, lay * 0.4, smoothstep(0.6, 1.0, s));
  let arc = sin(3.14159 * saturate(s / 0.5));
  return vec3f(x, y, arc * hop);
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let ci = i32(g.x / ${CPER}u);
  if (ci >= i32(fxT[0].x)) { return; }
  let k6 = ${LK(6)}; let k7 = ${LK(7)}; //
  let cl = g.x % ${CPER}u;
  let A = fxT[1 + ci * 4]; let B = fxT[2 + ci * 4]; let Cc = fxT[3 + ci * 4]; let Dd = fxT[4 + ci * 4];
  let tau = B.x; let sd = Dd.y; let span = Dd.w;
  let life = fxLife(tau, Dd.x);
  let runK = select(0.0, ${XK()}.z, Dd.z > 0.5);
  rlChop = select(1.0, 0.0, runK > 0.0);
  if (life <= 0.0 || Cc.w <= 0.0 || tau < Cc.x - 1.0 || tau > Cc.x + Cc.y + span * 1.5 / ${EXT('ci')}.z + 2.5 + 2.5 * saturate(runK)) { return; }
  //
  let ln = fxLn();
  if (ln && cl < ${BODYC}u && (cl % 8u) >= 5u) { return; }
  let spray = cl >= ${BODYC}u;
  if (spray && k6.w <= 0.0) { return; }
  let cid = ci * 4096 + i32(cl);
  //
  let lobe = u32(cid) / 8u;
  let l0 = rr3(lobe, 5u);
  let c0 = rr3(u32(cid), 1u);
  let L = select(1.4 + 0.8 * l0.y, 0.8 + 0.6 * c0.y, spray);
  let tt = tau + select(l0.x * L * 7.0 + c0.x * 0.25, c0.x * L * 7.0, spray);
  let cyc = floor(tt / L);
  let age = tt - cyc * L;
  let e = u32(i32(cyc) + 4096);
  let r1 = rr3(u32(cid), e * 3u + 11u); let r2c = rr3(u32(cid), e * 3u + 12u);
  let q1 = rr3(lobe, e * 3u + 21u); let q2 = rr3(lobe, e * 3u + 22u);
  let r2 = select(mix(q2, r2c, 0.4), r2c, spray);
  let tb = tau - age;
  //
  let slot = fract(f32(cl / 8u) * 0.618034 + q1.x * 0.08);
  let ac = Cc.z * 0.5 + select((slot * 2.0 - 1.0) * span + (r1.x - 0.5) * 6.0, (r1.x * 2.0 - 1.0) * span, spray);
  let E = ${EXT('ci')};
  let phb = tb - fxOnset(ac, Cc, Dd, E.z);
  let ph = phb + age;
  let dir = A.zw; let acr = vec2f(-dir.y, dir.x);
  let base = A.xy + acr * ac + dir * (B.y * tau - fxBend(ac, Dd));
  let cs = shoreAt(base).x; let sup = fxSup(base);
  let brk = fxBrk(phb + 0.4, ac, tb, Cc, Dd) * life * fxHere(base, cs, Dd) * sup.y;
  //
  let seg = fxN1(ac / 14.0 + sd * 1.7 + tb * 0.3);
  //
  let rq = select(fxRp(), 0.0, runK > 0.0); var sec = 0.5; if (rq > 0.0) { sec = fxPeel(ac, tau, sd); }
  //
  let join = saturate((brk * (0.75 + 0.5 * seg) * mix(1.0, mix(1.15, 0.92, sec), rq) - select(q1.z, r1.z, spray) * 0.6) * 3.0);
  if (join <= 0.0) { return; }
  var sg = 0.0; var keepR = 1.0; var still5 = 0.0; var held5 = 0.0; var sink5 = 0.0;
  if (${STK()}.x > 0.0) {
    //
    let lag = fxLag(ac, sd, Cc.z * 0.5, span) + l0.z * 0.3;
    let sp5 = fxSpent(tau - lag, sd);
    keepR = mix(1.0, ${STK()}.w, sp5);
    if (keepR <= 0.02) { return; }
    sink5 = sp5 * ${STK()}.x;
    //
    let x5 = fxSince();
    if (x5 > 0.0) {
      let y5 = min(x5, 0.4);
      held5 = min((y5 * y5 / 0.8 + max(x5 - 0.4, 0.0)) * ${STK()}.x, age);
      still5 = smoothstep(0.0, 0.4, x5) * ${STK()}.x;
      rlChop *= 1.0 - still5;
    }
  }
  let tau5 = tau - held5; let age5 = age - held5;
  if (runK > 0.0) {
    let o = 100.0 - ac;
    keepR = smoothstep(28.0, 55.0, o) * mix(1.0, 0.15 + 0.85 * fxTongue(o), smoothstep(0.6, 1.8, fxRunPh(o, tb + 0.3 + L * 0.5)));
    if (keepR <= 0.02) { return; }
    sg = max(fxRunGo(fxRunPh(o, tb + 0.3 + L * 0.5)), 0.6 * (1.0 - smoothstep(-1.0, 0.0, tb + 0.3))) * runK;
  }
  let K = fxKeys(ph, B.z);
  let amp = select(fxAmp(ac, B, Dd, K, tau), B.z, Dd.z > 0.5);
  //
  let heavy = (fxN1(ac / 20.0 + sd * 3.0 + tau5 * 0.2) - 0.5) * mix(0.7, 0.3, rq);
  //
  let reach = fxReach(select(ph, phb + L * 0.5, runK > 0.0), ac, select(tau5, tb + L * 0.5, runK > 0.0), K, sd) * k7.y * E.y * (1.0 + heavy) * select(1.0, 0.5, runK > 0.0); //
  let n7 = fxN1(ac / 7.0 + sd * 7.0 + tau5 * 0.6);
  let lump = mix(0.7 + 0.6 * n7 + heavy, (0.8 + 0.4 * n7 + heavy) * mix(0.72, 1.5, sec), rq);
  let Tm = (0.5 + 0.2 * amp) * k6.y * E.x * lump * (0.5 + 0.5 * saturate(brk * 1.3)) * mix(0.5, 1.0, smoothstep(0.0, 2.0, ph)) * (1.0 + 0.35 * sg);
  let D3 = vec3f(dir.x, 0.0, dir.y); let X3 = vec3f(acr.x, 0.0, acr.y); let UP = vec3f(0, 1, 0);
  let anc = surf(base + dir * reach * 0.4);
  let toC = view.cam.xyz - anc; let dist = length(toC); let V = toC / dist;
  if (dist > 600.0) { return; }
  let cc0 = frame.viewProjNJ * vec4f(anc, 1.0);
  if (cc0.w < 1.0 || abs(cc0.x) > cc0.w + 25.0 || abs(cc0.y) > cc0.w + 25.0) { return; }
  let shd = mix(0.35, 1.0, seaKey(anc + vec3f(0, 2, 0))) * view.k[11].x * view.t3.w;
  let gain = view.t1.x * k6.z * frame.ev3.z;
  var o: CL;
  o.anc = vec4f(anc, f32((g.x * 7u + e * 131u) % 65536u) + select(0.0, 65536.0, rq > 0.5) + select(0.0, 131072.0, ln));
  if (!spray) {
    let s = age / L;
    //
    let tongue = step(0.92, fract(r2c.z * 7.31 + r1.y * 3.7));
    let far = mix(0.45 + 0.62 * r2.x, mix(1.0 + 0.5 * r2c.x, 0.95 + 0.4 * r2c.x, rq), tongue);
    let lay = mix(0.15 + 0.85 * sqrt(r2.y), 0.1, tongue);
    let hop = (0.2 + 1.0 * r2.z * r2.z) * Tm * 0.25 * (1.0 - tongue);
    //
    let run = min(select(1.1, 0.0, runK > 0.0) * L * (0.6 + 0.6 * r1.z), (far + 0.25) * reach) / max(reach, 0.5);
    let pick = fract(r2c.y * 5.17 + q1.y * 3.3 + r1.z * 1.9);
    let x0 = mix(-0.25, far, 0.2 + 0.8 * (1.0 - 0.9 * (1.0 - pick) * (1.0 - pick))) - run * 0.5;
    let s5 = age5 / L;
    let P0 = path(s5, x0, run, lay, hop); let P1 = path(min(s5 + 0.03 / L * (1.0 - still5), 1.0), x0, run, lay, hop);
    let u = P0.x * reach;
    let gq = surf(base + dir * u);
    var Bn = cB(base + dir * u).xy;
    if (still5 > 0.0) { Bn = mix(Bn, (cB(base + dir * (u - 4.0)).xy + cB(base + dir * (u + 4.0)).xy) * 0.3, still5); }
    let nS = normalize(vec3f(-Bn.x, 1.0, -Bn.y));
    let T = (Tm * envT(P0.x) + 0.15) * (1.0 - 0.7 * sink5);
    let grow = smoothstep(0.0, 0.15, s) * (1.0 - smoothstep(0.7, 1.0, s));
    let R = (1.0 - 0.3 * sink5) * (0.45 + 0.65 * pow(fract(r2c.x * 13.7 + r1.z * 3.1), 1.5)) * (0.6 + 0.3 * Tm) * grow * (0.4 + 0.6 * join) * mix(1.0, mix(0.95, 1.05, sec), rq) * select(1.0, 1.15, ln);
    let tau0 = 1.4 * k6.x * grow * join * mix(1.0 - mix(0.5 * smoothstep(0.5, 1.2, P0.x), 0.55 * smoothstep(0.45, 1.15, P0.x), rq), 0.6, tongue) * mix(1.0, mix(0.95, 1.3, sec), rq) * select(1.0, 1.2, ln) * keepR * keepR;
    if (tau0 < 0.02 || R < 0.03) { return; }
    let ctr = gq + normalize(nS + UP) * (T * (0.15 + 0.8 * P0.y)) + UP * P0.z + X3 * (r1.y - 0.5) * 2.0 * s5;
    let tng = normalize(D3 + UP * dot(Bn, dir));
    let du = (P1.x - P0.x) * reach / 0.03;
    let vel = D3 * (B.y + du) + UP * ((P1.z - P0.z) / 0.03 + dot(Bn, dir) * du);
    //
    let nB = normalize(nS + D3 * (0.9 * smoothstep(0.2, 1.0, P0.x) - 0.5 * (1.0 - smoothstep(-0.1, 0.2, P0.x))));
    let lo = r2c - q2;
    let nL = normalize(tng * lo.x * 2.0 + nS * (lo.y * 2.0 + 0.3) + X3 * (r1.x - 0.5) * 2.0);
    let n0 = nB * mix(0.9, 1.0, rq) + nL * mix(0.55, 0.35, rq);
    //
    let ab0 = T * (1.0 - P0.y) * 1.0 + max(-lo.y, 0.0) * mix(1.0, 0.65, rq) + (q1.y - 0.5) * mix(0.33, 0.21, rq);
    let under = mix(1.0, 0.5, saturate(smoothstep(0.35, 1.1, P0.x) * (1.0 - P0.y * 0.6) * k7.x) * (1.0 - 0.6 * tongue));
    //
    let aT = max(ab0 - R * 0.75, 0.0); let aB = max(ab0 + R * 1.2, 0.0) + 0.3;
    let fT = 1.0 / (1.0 + 0.75 * 2.6 * aT * k7.x); let fB = 1.0 / (1.0 + 0.75 * 2.6 * aB * k7.x);
    let tint = vec3f(0.82, 0.92, 0.97);
    let cT = foamKnee(rollLight(ctr, normalize(n0 + nS * 0.6), V, fT * under, saturate(1.0 - aT) * 0.7, shd) * mix(tint, vec3f(1.0), fT) * gain, dist);
    let cD2 = foamKnee(rollLight(ctr, normalize(n0 - nS * 0.6 + tng * 0.3), V, fB * under, saturate(1.0 - aB) * 0.5, shd) * mix(tint, vec3f(1.0), fB) * gain, dist);
    o.p = vec4f(ctr, R); o.t = vec4f(tng, tau0); o.n = vec4f(nS, s5); o.v = vec4f(vel, c0.z * 6.28 - age5 * (0.5 + 0.6 * c0.y) * select(1.0, 0.0, runK > 0.0)); //
    o.c0 = vec4f(cT, gq.y); o.c1 = vec4f(cD2, c0.z * 6.28); o.x = vec4f(X3, 0.25 * tongue);
  } else {
    //
    let gust = (1.0 - still5) * smoothstep(0.35, 0.6, fxN1(ac / 6.0 + sd + tb * 1.2)) * join * k6.w * mix(0.6, 1.0, smoothstep(60.0, 120.0, dist));
    if (gust < 0.02) { return; }
    let u = (r2.x * 0.3 - 0.15) * reach;
    //
    let x0 = surf(base + dir * u) + UP * (Tm * (0.9 + 0.5 * r2.y));
    let td = 0.6 + 0.6 * r2.z;
    let W3 = vec3f(WIND.x, 0.0, WIND.y);
    //
    //
    let vinf = mix(W3 * (10.0 + 8.0 * r1.y), D3 * B.y, 0.85) + vec3f(0, -1.0 * td, 0);
    let v0 = D3 * (B.y + 1.0 * r2.x) + UP * (4.0 + 6.0 * r2.y * r2.y) * 0.65 + X3 * (r1.z - 0.5) * 1.5;
    let col = foamKnee(rollLight(x0, normalize(UP + V * 0.5), V, 1.0, 1.0, shd) * gain * 1.05, dist);
    o.p = vec4f(x0, 0.7 + 0.15 * Tm); o.t = vec4f(v0, 1.6 * gust); o.n = vec4f(vinf, td); o.v = vec4f(D3 * B.y, age);
    o.c0 = vec4f(col, L - 0.25); o.x = vec4f(X3, 1.0);
  }
  let j = atomicAdd(&args[1], ${KID}u) / ${KID}u;
  outC[j] = o;
}
`;

const KIDS =
  /* wgsl */ `
// #include common
@group(1) @binding(0) var<storage, read> C: array<CL>;
@group(1) @binding(1) var<storage, read_write> outP: array<RP>;
@group(1) @binding(2) var<storage, read> args: array<u32, 4>;
` +
  STRUCT +
  /* wgsl */ `
fn rr3(a: u32, b: u32) -> vec3f { return vec3f(pcg3(vec3u(a, b, 91u)) >> vec3u(8u)) / 16777216.0; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let id = g.x; if (id >= args[1]) { return; }
  let q = C[id / ${KID}u]; let kid = id % ${KID}u;
  let ln = q.anc.w > 131071.5;
  if (ln && (kid & 1u) == 1u) { outP[id] = RP(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0)); return; }
  let rp = (u32(q.anc.w) & 65536u) != 0u;
  let sd = (u32(q.anc.w) & 65535u) * ${KID}u + kid;
  let kc = rr3(sd, 3u); let kd = rr3(sd, 4u);
  let V = normalize(frame.camPos.xyz - q.anc.xyz);
  let fk = (f32(kid) + kc.x) / ${KID}.0;
  var pos: vec3f; var pr: f32; var ax: vec3f; var tauP: f32; var col: vec3f; var vel: vec3f; var tag = kc.x;
  if (q.x.w < 0.5) {
    let R = q.p.w; let s = q.n.w;
    let zz = 1.0 - 2.0 * fk; let rad = sqrt(max(1.0 - zz * zz, 0.0)); let an = f32(kid) * 2.39996 + q.c1.w + q.v.w;
    let off = vec3f(cos(an) * rad, sin(an) * rad, zz) * (0.45 + 0.65 * kd.x);
    let loose = step(0.9, kd.y);
    let spread = 1.0 + 0.5 * s + loose * 0.9 * s;
    let tg = q.x.w * 4.0;
    let sh3 = mix(select(vec3f(1.2, 0.8, 1.55), vec3f(1.25, 0.75, 1.6), rp), select(vec3f(1.9, 0.4, 0.9), vec3f(1.7, 0.4, 1.15), rp), tg);
    pos = q.p.xyz + (q.t.xyz * off.x * sh3.x + q.n.xyz * off.y * sh3.y + q.x.xyz * off.z * sh3.z) * R * spread + (kd - 0.5) * 0.8 * s * (0.4 + loose) * (1.0 - 0.6 * tg);
    pos.y = max(pos.y, q.c0.w - 0.1);
    col = mix(q.c1.rgb, q.c0.rgb, saturate(0.55 + off.y * 0.8)) * select(0.92 + 0.16 * kc.z, 0.95 + 0.1 * kc.z, rp);
    pr = R * (0.45 + 0.34 * kc.y) * (1.0 - 0.45 * loose);
    ax = q.t.xyz * pr * (0.2 + 0.4 * s + loose * 0.6 + tg * 0.8);
    if (rp) {
      let jit = fract(kd.z * 5.3 + kc.y * 3.1);
      let cj = fract(q.c1.w * 3.77) - 0.5;
      let lean = normalize(q.t.xyz + q.x.xyz * ((jit - 0.5) * 0.6 + cj) + q.n.xyz * (kc.z - 0.5) * 0.4);
      ax = lean * pr * (0.2 + 0.4 * s + loose * 0.5 + tg * 0.7) * (0.7 + 0.6 * fract(jit * 7.7));
      tag += 4.0;
    }
    tauP = q.t.w * (1.0 - 0.5 * loose); vel = q.v.xyz;
  } else {
    let ag = max(q.v.w - fk * 0.25, 0.0); let s = ag / q.c0.w; let td = q.n.w;
    let ex = exp(-ag / td);
    pos = q.p.xyz - q.v.xyz * ag + q.n.xyz * ag + (q.t.xyz - q.n.xyz) * td * (1.0 - ex) + (kc - 0.5) * (0.5 + 2.2 * ag);
    vel = q.n.xyz + (q.t.xyz - q.n.xyz) * ex;
    pr = (0.15 + 0.4 * s) * (0.7 + 0.6 * kd.x) * q.p.w;
    tauP = q.t.w * smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.3, 1.0, s));
    if (tauP < 0.01) { pr = 0.0; }
    ax = (vel - q.v.xyz * 0.8) * 0.05; col = q.c0.rgb; tag += 2.0;
  }
  if (ln) { pr *= 1.3; ax *= 1.3; tauP *= 1.25; }
  let dz = dot(q.anc.xyz - pos, V);
  if (ln) { tag += 8.0; }
  outP[id] = RP(vec4f(pos, pr), vec4f(ax, tauP), vec4f(col, exp(clamp(dz * 1.2, -4.0, 4.0)) * 0.1), vec4f(vel, tag));
}
`;

const DRAW =
  /* wgsl */ `
// #include common
// #include sceneinputs
@group(2) @binding(0) var<storage, read> P: array<RP>;
@group(2) @binding(1) var grainT: texture_2d<f32>;
@group(2) @binding(2) var rep: sampler;
` +
  STRUCT +
  /* wgsl */ `
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) d: vec4f, @location(3) @interpolate(flat) v: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  let q = P[ii];
  var o: O;
  if (q.a.w <= 0.0) { o.pos = vec4f(2.0, 2.0, 0.0, 1.0); return o; }
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let c = q.a.xyz;
  let cv = (frame.view * vec4f(c, 1.0)).xyz;
  let av = (frame.view * vec4f(q.b.xyz, 0.0)).xyz;
  let zz = max(-cv.z, 0.5);
  let a2 = av.xy + cv.xy * (av.z / zz);
  let rad = q.a.w;
  let pix = 2.0 * frame.camRight.w * frame.resolution.w * zz;
  let r2 = sqrt(rad * rad + pix * pix);
  let la = length(a2);
  let keep = (rad * rad + rad * la) / (r2 * r2 + r2 * la);
  let dir = select(vec2f(1, 0), a2 / max(la, 1e-5), la > 1e-4);
  let maj = sqrt(r2 * r2 + la * la);
  let off = dir * cn.x * maj + vec2f(-dir.y, dir.x) * cn.y * r2;
  o.pos = frame.proj * vec4f(cv.xy + off, cv.z, 1.0);
  o.uv = cn;
  o.c = q.c;
  o.d = vec4f(q.b.w * keep, q.d.w, r2, off.y / max(r2, 1e-4));
  o.v = velocityFromClip(frame.viewProjNJ * vec4f(c, 1.0), frame.prevViewProjNJ * vec4f(c - q.d.xyz * frame.camFwd.w, 1.0));
  return o;
}
struct Acc { @location(0) c: vec4f, @location(1) w: vec4f };
@fragment fn fs(i: O) -> Acc {
  let r2 = dot(i.uv, i.uv);
  if (r2 > 1.0) { discard; }
  let tg = i.d.y - select(0.0, 8.0, i.d.y > 7.5);
  let rp = tg > 3.5;
  let spray = tg > 1.5 && !rp;
  let sd = fract(i.d.y);
  var guv = i.uv * select(vec2f(0.05, 0.08), vec2f(0.03, 0.1), spray);
  if (rp) { let ga = (fract(sd * 13.7) - 0.5) * 1.4; guv = mat2x2f(cos(ga), sin(ga), -sin(ga), cos(ga)) * i.uv * 0.09; }
  let n = textureSampleLevel(grainT, rep, guv + vec2f(sd * 7.3, sd * 3.1), 1.5);
  let k = 1.0 - r2;
  var m = select(select(saturate((k * 1.3 + (n.a - 0.5) * 0.8 + (n.r - 0.5) * 0.8 + (n.b - 0.5) * 0.8 - 0.5) * 1.5), saturate((k * 1.3 + (n.a - 0.5) * 0.6 + (n.r - 0.5) * 0.9 + (n.g - 0.5) * 0.4 + (n.b - 0.5) * 0.4 - 0.5) * 1.4), rp), k * k * (0.3 + 1.4 * n.a), spray);
  let z = textureLoad(sceneDepthCopy, vec2i(i.pos.xy * select(1.0, 2.0, i.d.y > 7.5)), 0);
  if (z > 0.0) { m *= saturate((linearDepth(z) - linearDepth(i.pos.z) + 1.0) / max(i.d.z * 2.0, 0.8)); }
  let tau = m * i.d.x;
  if (tau < 0.002) { discard; }
  let w = tau * i.c.a;
  return Acc(vec4f(i.c.rgb * w, w), vec4f(tau, i.v * w, select(tau, 0.0, spray)));
}
`;

const RESOLVE =
  /* wgsl */ `
// #include common
@group(2) @binding(0) var accC: texture_2d<f32>;
@group(2) @binding(1) var accW: texture_2d<f32>;
` +
  fxBind(2, 2) +
  /* wgsl */ `
@group(2) @binding(3) var smp: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
fn tw(p: vec2i) -> f32 { return textureLoad(accW, clamp(p, vec2i(0), vec2i(textureDimensions(accW)) - 1), 0).w; }
@fragment fn fs(@builtin(position) fp: vec4f) -> SceneOut {
  var px = vec2i(fp.xy);
  var c: vec4f; var w: vec4f;
  let half8 = ${XK()}.y > 0.5;
  if (half8) {
    let uv = fp.xy / frame.resolution.xy; px = vec2i(fp.xy * 0.5);
    w = textureSampleLevel(accW, smp, uv, 0.0);
    if (w.x <= 1e-3) { discard; }
    c = textureSampleLevel(accC, smp, uv, 0.0);
  } else { c = textureLoad(accC, px, 0); w = textureLoad(accW, px, 0); }
  if (w.x <= 1e-3 || c.a <= 0.0) { discard; }
  var col = c.rgb / c.a;
  let st = max(i32(frame.resolution.y / 270.0), 2);
  var up: f32; var dn: f32;
  if (half8) { let s2 = max(st / 2, 1); up = tw(px + vec2i(s2 / 2, -s2)) * 2.0; dn = tw(px + vec2i(-s2 / 2, s2)) * 2.0; }
  else {
  up = tw(px + vec2i(0, -st)) + tw(px + vec2i(st, -st)) * 0.5 + tw(px + vec2i(-st, -st)) * 0.5;
  dn = tw(px + vec2i(0, st)) + tw(px + vec2i(st, st)) * 0.5 + tw(px + vec2i(-st, st)) * 0.5; }
  let rl = (dn - up) / (dn + up + 3.0);
  let rq = ${XK()}.x; let rc = mix(vec4f(0.8, 0.55, 1.35, 0.0), vec4f(0.6, 0.6, 1.3, 0.06), rq);
  col *= clamp(1.0 + rl * rc.x * ${LK(7)}.z, rc.y, rc.z);
  let body = w.w; let mist = max(w.x - w.w, 0.0);
  let ab = 0.95 * (1.0 - exp(-body * body * body / (body * body + 1.5) * 1.1 - rc.w * body));
  let am = 0.85 * (1.0 - 1.0 / (1.0 + 1.0 * mist));
  let a = 1.0 - (1.0 - ab) * (1.0 - am);
  var o: SceneOut;
  o.color = vec4f(col * a, a);
  o.velocity = w.yz / c.a;
  return o;
}
`;

export class Roller {
  constructor(sea) {
    const dev = (this.dev = sea.dev),
      own = sea.own;
    this.sea = sea;
    this.P = own(storageBuffer(dev, NR * 64));
    this.C = own(storageBuffer(dev, NC * 128));
    this.args = own(storageBuffer(dev, 16));
    this.ind = own(dev.createBuffer({ size: 16, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST }));
  }
  bind(fxbuf, res, grain, smp) {
    const sea = this.sea,
      dev = this.dev,
      ctx = sea.ctx,
      S = GPUShaderStage;
    const l1 = sea.lay('ussaaa22uww', S.COMPUTE);
    keep(
      dev,
      this,
      'simP',
      computePipeline(dev, ctx.lib, {
        label: 'fxRoller',
        code: SIM,
        bindGroupLayouts: [ctx.globalLayout, ctx.emptyLayout, l1],
        later: true,
      }),
    );
    this.b1 = bindGroup(dev, l1, [...res, fxbuf, this.C, this.args]);
    const lk = sea.lay('rwr', S.COMPUTE);
    keep(
      dev,
      this,
      'kidP',
      computePipeline(dev, ctx.lib, {
        label: 'fxRollerKids',
        code: KIDS,
        bindGroupLayouts: [ctx.globalLayout, lk],
        later: true,
      }),
    );
    this.bk = bindGroup(dev, lk, [this.C, this.P, this.args]);
    const l2 = sea.lay('r2s', (k) => (k === 'r' ? S.VERTEX : S.FRAGMENT));
    const add = { srcFactor: 'one', dstFactor: 'one' },
      over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const addT = { format: 'rgba16float', blend: { color: add, alpha: add } };
    const dmSrc = zeroExit(ctx.lib.resolve(DRAW), 'fs');
    const dm = ctx.shader(dmSrc || DRAW, 'fxRollerDraw');
    keep(
      dev,
      this,
      'drawP',
      renderAsync(dev, {
        label: 'fxRollerDraw',
        layout: ctx.pipelineLayout(ctx.sceneInputLayout, l2),
        vertex: { module: dm, entryPoint: 'vs' },
        fragment: { module: dm, entryPoint: 'fs', targets: [addT, addT] },
        primitive: { topology: 'triangle-strip' },
      }),
    );
    this.b2 = bindGroup(dev, l2, [this.P, grain, smp]);
    this.l3 = sea.lay('22us', S.FRAGMENT);
    const rm = ctx.shader(RESOLVE, 'fxRollerResolve');
    const keepA = { srcFactor: 'zero', dstFactor: 'one' };
    keep(
      dev,
      this,
      'resP',
      renderAsync(dev, {
        label: 'fxRollerResolve',
        layout: ctx.pipelineLayout(null, this.l3),
        vertex: { module: rm, entryPoint: 'vs' },
        fragment: {
          module: rm,
          entryPoint: 'fs',
          targets: [{ format: ctx.HDR_FORMAT, blend: { color: over, alpha: keepA } }, { format: ctx.VELOCITY_FORMAT }],
        },
        primitive: { topology: 'triangle-list' },
      }),
    );
    this.fxbuf = fxbuf;
  }
  targets(w, h, dv = this.dv || 1) {
    if (!this.l3 || !(w > 0) || !(h > 0)) return;
    if (this.w !== w || this.h !== h || !this.sets) {
      this.acc?.forEach((t) => t.destroy());
      this.w = w;
      this.h = h;
      this.sets = {};
      this.acc = [];
    }
    for (const k of [dv, ...(this.sizes || [])]) {
      if (!this.sets[k]) {
        const T = [0, 1].map((i) =>
          scratchTexture(this.dev, i, {
            label: 'fxRollerAcc',
            size: [Math.ceil(w / k), Math.ceil(h / k)],
            format: 'rgba16float',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          }),
        );
        const V = T.map((t) => t.createView());
        this.sets[k] = { V, b3: bindGroup(this.dev, this.l3, [...V, this.fxbuf, this.sea.ctx.samplers.clamp]) };
        this.acc.push(...T);
      }
    }
    this.dv = dv;
    this.accV = this.sets[dv].V;
    this.b3 = this.sets[dv].b3;
  }
  draw(enc, eng) {
    if (!this.simP || !this.kidP || !this.drawP || !this.resP) return;
    const dv = this.lean ? 2 : 1;
    if (this.w !== eng.width || this.h !== eng.height || this.dv !== dv) this.targets(eng.width, eng.height, dv);
    this.dev.queue.writeBuffer(this.args, 0, new Uint32Array([4, 0, 0, 0]));
    const cp = enc.beginComputePass({ label: 'fxRoller' });
    cp.setPipeline(this.simP);
    cp.setBindGroup(0, eng.globalBG);
    cp.setBindGroup(1, eng.emptyBG);
    cp.setBindGroup(2, this.b1);
    if (this.count > 0) cp.dispatchWorkgroups(Math.ceil((CPER * this.count) / 64));
    const extra = this.extra ? this.extra(cp) : 0;
    cp.setPipeline(this.kidP);
    cp.setBindGroup(1, this.bk);
    cp.dispatchWorkgroups(Math.max(1, Math.ceil(((CPER + 0) * KID * this.count) / 64 + (extra * KID) / 64)));
    cp.end();
    enc.copyBufferToBuffer(this.args, 0, this.ind, 0, 16);
    const rp = enc.beginRenderPass({
      label: 'fxRollerDraw',
      colorAttachments: this.accV.map((view) => ({
        view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
    });
    rp.setPipeline(this.drawP);
    rp.setBindGroup(0, eng.globalBG);
    rp.setBindGroup(1, eng.sceneInputBG);
    rp.setBindGroup(2, this.b2);
    rp.drawIndirect(this.ind, 0);
    rp.end();
    const rz = enc.beginRenderPass({
      label: 'fxRollerResolve',
      colorAttachments: [
        { view: eng.views.color, loadOp: 'load', storeOp: 'store' },
        { view: eng.views.velocity, loadOp: 'load', storeOp: 'store' },
      ],
    });
    rz.setPipeline(this.resP);
    rz.setBindGroup(0, eng.globalBG);
    rz.setBindGroup(1, eng.emptyBG);
    rz.setBindGroup(2, this.b3);
    rz.draw(3);
    rz.end();
    enc.copyTextureToTexture({ texture: eng.targets.color }, { texture: eng.targets.colorCopy }, [
      eng.width,
      eng.height,
    ]);
  }
}
