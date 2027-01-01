import { fullscreenPipeline, tex, mipGenerator, buffer } from '../../engine/gpu.js';

import { NRAY, NST, NOUT, rayAngle, fromPolar } from './rig-shape.js';

export const TILE_W = 320,
  TILE_H = 272,
  COLS = 5,
  ROWS = 3,
  PAD = 10;

export function placeTiles(sets) {
  sets.forEach((ws, s) =>
    ws.forEach((w, h) => {
      const i = s * 2 + h,
        tx = (i % COLS) * TILE_W,
        ty = Math.floor(i / COLS) * TILE_H;
      const ex = w.mx[0] - w.mn[0],
        ey = w.mx[1] - w.mn[1];
      w.rot = ey > ex * 1.05;
      w.tile = [tx, ty];
      const lx = w.rot ? ey : ex,
        ly = w.rot ? ex : ey;
      w.kx = (TILE_W - 2 * PAD) / lx;
      w.ky = (TILE_H - 2 * PAD) / ly;
      w.uv = (x, y) => {
        let a = x - w.mn[0],
          b = y - w.mn[1];
        if (w.rot) [a, b] = [b, a];
        return [(tx + PAD + a * w.kx) / (TILE_W * COLS), (ty + PAD + b * w.ky) / (TILE_H * ROWS)];
      };
    }),
  );
}

const REC = 12 + (NRAY * NST) / 4 + NRAY + NOUT / 2;

const CODE = /* wgsl */ `
@group(0) @binding(0) var<storage, read> D: array<vec4f>;
const TILEW = ${TILE_W}; const TILEH = ${TILE_H}; const NCOL = ${COLS}; const PADD = ${PAD}.; const REC = ${REC}; const NST = ${NST};
const NR = ${NRAY}; const NOUT = ${NOUT};
var<private> B: i32;
fn df(i: i32) -> f32 { return D[i / 4][i % 4]; }

fn h21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z);
}
fn vn(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2f(1, 0)), u.x), mix(h21(i + vec2f(0, 1)), h21(i + vec2f(1, 1)), u.x), u.y);
}
fn fbm(p: vec2f) -> f32 {
  var s = 0.; var a = .5; var q = p;
  for (var i = 0; i < 4; i++) {
    s += a * vn(q); q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 3.1; a *= .5;
  }
  return s / .9375;
}
fn ch(i: f32, s: f32) -> f32 { return h21(vec2f(i * 1.37 + s, s * 7.1 + 2.)); }

struct Out { @location(0) a: vec4f, @location(1) b: vec4f };

fn poly(i: i32) -> vec2f {
  let o = B + 12 + NR * NST / 4 + NR; let q = D[o + (i % NOUT) / 2]; return select(q.xy, q.zw, (i & 1) == 1);
}
fn ray(i: i32, r: f32) -> f32 {
  let f = clamp(r / D[B + 3].w * f32(NST - 1), 0., f32(NST) - 1.001); let j = i32(f); let o = (B + 12) * 4 + i * NST + j;
  return mix(df(o), df(o + 1), f - f32(j));
}
fn rinfo(i: i32) -> vec4f { return D[B + 12 + NR * NST / 4 + clamp(i, 0, NR - 1)]; }
fn seg(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a; let ba = b - a; return length(pa - ba * saturate(dot(pa, ba) / dot(ba, ba)));
}

var<private> P: vec2f; var<private> G: f32; var<private> CI: f32; var<private> V: f32; var<private> DV: f32;
var<private> HW: f32;
var<private> RHO: f32; var<private> U: f32; var<private> M: f32; var<private> TO: f32; var<private> CA: f32;
var<private> CB: f32; var<private> NZ: f32; var<private> GR: f32;
var<private> VEIN: f32; var<private> SH: f32; var<private> SEEDv: f32; var<private> OUT: f32;

fn e(x: f32, w: f32) -> f32 {
  let ww = w * 1.2 + .0025; let j = NZ * .008 + GR * max(w, .006) * .6; return 1. - smoothstep(-ww, ww, x + j);
}
fn band(x: f32, c: f32, w: f32, s: f32) -> f32 { return e(abs(x - c) - w, s); }
fn jit(s: f32, k: f32) -> f32 { return (ch(CI, s + SEEDv) - .5) * 2. * k; }
fn blob(d: f32, a: f32, b: f32, pw: f32) -> f32 {
  let q = abs(vec2f(d / a, V / b)); return (pow(pow(q.x, pw) + pow(q.y, pw), 1. / pw) - 1.) * min(a, b * HW);
}
fn spot(rr: f32, a: f32, b: f32, s: f32) -> f32 { return e(blob(RHO - rr, a, b, 2.), s); }
fn spotm(mm: f32, a: f32, b: f32, s: f32) -> f32 { return e(blob(TO - mm, a, b, 2.), s); }
fn inC(a: f32, b: f32) -> f32 { return step(a - .5, CI) * step(CI, b + .5); }
fn chev(mm: f32, w: f32, bow: f32, s: f32) -> f32 { return band(TO, mm + bow * V * V, w, s) * OUT; }
fn oval(p: vec2f, c: vec2f, r: vec2f, an: f32) -> f32 {
  let d = p - c; let cs = vec2f(cos(an), sin(an)); let q = vec2f(dot(d, cs), dot(d, vec2f(-cs.y, cs.x))) / r;
  return (length(q) - 1.) * min(r.x, r.y);
}

fn ocellus(c0: vec3f, q: vec2f, halo: vec3f, ring: vec3f, iris: vec3f, pupil: vec3f, outer: vec3f) -> vec3f {
  var c = c0; let r = length(q) + NZ * .04 + GR * .02;
  c = mix(c, outer, (1. - smoothstep(1.08, 1.35, r)) * .65);
  c = mix(c, halo * (.85 + .25 * q.x), 1. - smoothstep(.97, 1.07, r));
  c = mix(c, ring, 1. - smoothstep(.72, .82, r));
  c = mix(c, iris, (1. - smoothstep(.15, .72, length(q - vec2f(.1, 0.)))) * .6);
  let pr = length((q + vec2f(.14, -.08)) * vec2f(1., 1.3));
  return mix(c, pupil, 1. - smoothstep(.12, .22, pr));
}
fn fq(i: i32, rad: f32, st: f32) -> vec2f { let f = rinfo(i).zw; let d = normalize(f - D[B + 2].xy); let q = P - f;
  return vec2f(dot(q, d) / st, dot(q, vec2f(-d.y, d.x))) / rad;
}

const K = vec3f(.022, .018, .016);
const WH = vec3f(.60, .58, .53);

@fragment fn fs(@builtin(position) fc: vec4f) -> Out {
  var o: Out; o.a = vec4f(0., 0., 0., 0.); o.b = vec4f(.1, .1, .1, .5);
  let ti = i32(fc.x) / TILEW + i32(fc.y) / TILEH * NCOL;
  if (ti >= 14) { return o; }
  B = ti * REC;
  let t0 = D[B]; let t1 = D[B + 1]; let t2 = D[B + 2]; let t3 = D[B + 3]; let t4 = D[B + 4]; let t5 = D[B + 5];
  var ab = (fc.xy - t0.xy - PADD) / t1.zw;
  if (t0.z > .5) { ab = ab.yx; }
  P = t1.xy + ab; let sp = ti / 2; let hind = (ti & 1) == 1; SEEDv = f32(ti) * 3.7;
  var d2 = 9.; var ins = false; var prev = poly(NOUT - 1);
  for (var i = 0; i < NOUT; i++) {
    let cur = poly(i); let pa = P - prev; let ba = cur - prev;
    let q = pa - ba * saturate(dot(pa, ba) / max(dot(ba, ba), 1e-9)); d2 = min(d2, dot(q, q));
    if ((cur.y > P.y) != (prev.y > P.y) && P.x < (prev.x - cur.x) * (P.y - cur.y) / (prev.y - cur.y) + cur.x) { ins = !ins; }
    prev = cur;
  }
  M = sqrt(d2) * select(-1., 1., ins);
  let sd = f32(ti) * 11.3;
  NZ = (fbm(P * 12. + sd) - .5) * 2.4; GR = (h21(floor(fc.xy)) - .5) * .8 + (vn(P * 140. + sd) - .5) * 1.2;

  let dq = P - t2.zw; RHO = max(length(dq), 1e-4); var th = t4.z - atan2(dq.y, dq.x);
  th -= 6.2831853 * floor((th + 3.14159265) / 6.2831853);
  let first = ray(0, RHO); var lo = first; var k = -1; var a0 = lo; var a1 = lo;
  for (var i = 1; i < NR; i++) { let hi = ray(i, RHO); if (k < 0 && th < hi) { k = i - 1; a0 = lo; a1 = hi; } lo = hi; }
  let wA = .07 / max(RHO, .25); let wB = .11 / max(RHO, .25);
  if (th < first) { k = -1; a1 = first; a0 = first - wA; G = (th - first) / wA; }
  else if (k < 0) { k = NR - 1; a0 = lo; a1 = lo + wB; G = f32(NR - 1) + (th - lo) / wB; }
  else { G = f32(k) + (th - a0) / (a1 - a0); }
  CI = f32(k); let fr = (th - a0) / (a1 - a0); let fc01 = saturate(fr);
  V = fr * 2. - 1.; HW = max((a1 - a0) * RHO * .5, .006);
  let dA = select(abs(th - a0) * RHO, 1., k < 0); let dB = select(abs(th - a1) * RHO, 1., k > NR - 2);
  let ri = rinfo(k); let rj = rinfo(k + 1);
  let r0 = mix(ri.x, rj.x, fc01); let r1 = mix(ri.y, rj.y, fc01);
  U = (RHO - r0) / max(r1 - r0, .05); TO = r1 - RHO;

  let rel = P - t2.xy; let ax = t3.xy; let nx = vec2f(-ax.y, ax.x); let Lc = t3.z; let W = t4.x;
  CA = dot(rel, ax) / Lc; CB = dot(rel, nx) / W;
  let prof = pow(saturate(CA * 1.05), .6) * (1. - .1 * CA);
  let cb = clamp(CB, -1., 1.);
  let endc = 1. - .10 * (1. - cb) * .5 - .04 * (1. - abs(cb));
  let dend = (CA - endc) * Lc; let dcell = max((abs(CB) - prof) * W, dend);
  let inCell = step(dcell, 0.); OUT = 1. - inCell;

  let fa_ = select(0., 1., CI >= 0.) * step(ri.x - .015, RHO); let fb_ = step(rj.x - .015, RHO);
  DV = mix(1., min(dA + (1. - fa_), dB + (1. - fb_)), OUT);
  if (CA > .04) { let cross_ = select(0., t4.w, dend > (abs(CB) - prof) * W); DV = min(DV, abs(dcell) + cross_); }
  let vw = t4.y * mix(.0075, .0028, saturate(RHO / .9));
  VEIN = (1. - smoothstep(vw * .45, vw + .004, DV)) * mix(1., .6, smoothstep(.6, 1., RHO));
  let vhalo = exp(-DV / .018);
  let VS = clamp(V, -1., 1.);
  SH = mix(ch(floor(G), SEEDv), ch(floor(G) + 1., SEEDv), smoothstep(0., 1., fc01)) - .5;
  let x = P.x; let y = P.y; let rr = length(rel);
  let bas = fbm(P * 5. + sd * 1.7);
  let mid = fbm(P * 20. + sd * 2.3) - .5;
  var top = K; var bot = K; var iri = 0.;
  if (inCell > .5) { CI = 20.; V = CB / max(prof, .2); HW = W * prof; }
  let cv = jit(1., 1.) * OUT;
  let VV = clamp(V * V, 0., 1.5);

  let outerE = select(smoothstep(1.8, 3.2, G) * (1. - smoothstep(8., 8.5, G)), smoothstep(.3, 1.2, G) * (1. - smoothstep(6.7, 7.3, G)), hind);
  let anal = select(0., smoothstep(7.6, 8.8, G), hind) * OUT;

  switch sp {
    case 0: {
      var fld: f32;
      if (!hind) {
        let lim = .80 + .10 * smoothstep(.1, -.2, y) + SH * .03 - .012 * VV;
        fld = e(max(x + y * .60 - lim - .0, (.13 + .02 * VV - TO - max(G - 7.6, 0.) * .025)), .012);
        fld *= mix(smoothstep(-1.3, .3, G + NZ * .4), 1., inCell);
        let s1 = spot(.80, .024, .48, .006) * inC(3., 4.);
        let s2 = spotm(.075, .014, .22, .006) * inC(4., 7.);
        top = mix(K, WH * .85, max(s1, s2) * (1. - smoothstep(.0, .3, fld)));
      } else {
        fld = max(inCell, e(.22 + SH * .03 + .015 * VV - TO, .02));
        fld *= 1. - smoothstep(7., 8., G + NZ * .4) * OUT;
        top = mix(K, WH * .7, spotm(.07, .009, .3, .006) * inC(2., 6.) * .6);
      }

      let rootK = smoothstep(.02, .24, rr + NZ * .02 + GR * .015);
      fld *= .45 + .55 * rootK;
      iri = fld * (1. - VEIN * mix(.28, .12, smoothstep(.4, .9, rr))) * (.88 + .2 * bas);
      top = mix(top, vec3f(.010, .013, .026), fld);

      let br = vec3f(.085, .052, .032);
      bot = mix(br, vec3f(.13, .085, .052), bas);
      let cs = select(x + y * .55, rr, hind) + cv * .01 + .012 * VV;
      let cc = select(.56, .27, hind);
      let paleB = vec3f(.33, .27, .20);
      bot = mix(bot, paleB, band(cs, cc, .02 + .01 * bas, .03) * .75 * (1. - anal));
      bot = mix(bot, vec3f(.04, .025, .016), (band(cs, cc - .045, .008, .012) + band(cs, cc - .15, .007, .012)) * .7);
      if (inCell > .5 && !hind) {
        bot = mix(bot, vec3f(.035, .022, .015), (band(CA, .55 + .08 * V, .045, .03) + band(CA, .86, .04, .03)) * .85);
        bot = mix(bot, vec3f(.30, .20, .12), band(CA, .68 + .06 * V, .035, .03) * .7);
      }
      bot = mix(bot, vec3f(.19, .135, .09), (chev(.10 + cv * .005, .014, .02, .015) * outerE) * .8);
      bot = mix(bot, vec3f(.26, .10, .04), chev(.062, .010, .014, .008) * outerE * .85);
      bot = mix(bot, paleB, chev(.034, .006, .01, .006) * outerE * .85);
      bot = mix(bot, vec3f(.05, .03, .02), e(M - .016, .006) * outerE);
      for (var i = 1; i < 8; i++) {
        var rad = 0.;
        if (!hind) { if (i == 4) { rad = .060; } if (i == 5) { rad = .048; } if (i == 6) { rad = .066; } }
        else { if (i == 1) { rad = .068; } if (i == 3) { rad = .052; } if (i == 5) { rad = .072; } }
        if (rad > 0.) {
          let q = fq(i, rad, 1.15);
          bot = ocellus(bot, q, vec3f(.48, .32, .10), vec3f(.016, .012, .011), vec3f(.16, .07, .03), vec3f(.55, .57, .62), vec3f(.035, .02, .014));
        }
      }
      bot *= 1. - .4 * VEIN;
    }
    case 1: {
      let Y = mix(vec3f(.66, .46, .07), vec3f(.70, .52, .10), bas); let KB = vec3f(.035, .025, .018);
      top = KB; let Yv = vec3f(.55, .44, .16); let Kv = vec3f(.10, .072, .045);
      if (!hind) {

        let along = dot(P, normalize(vec2f(.75, .55)));
        let across = dot(P - vec2f(.22, -.19), normalize(vec2f(-.50, .80)));
        let wid = mix(.13, .045, smoothstep(.1, .85, along));
        let ctr = .02 + SH * .02;
        let sep = mix(.004, .022, smoothstep(.45, .8, along));
        var pat = e(abs(across - ctr) + .035 * VV - mix(wid, wid * .8, step(across, ctr)), .008) * e(sep - DV, .008) * OUT * inC(6., 8.);
        pat = max(pat, e(blob(RHO - .71, .07, .78, 2.6), .008) * inC(5., 5.) + e(blob(RHO - .79, .055, .72, 2.6), .008) * inC(4., 4.) + spot(.85, .035, .65, .007) * inC(3., 3.));
        if (inCell > .5) { pat = e(length(vec2f((CA - .86) / .06, (V - .1) / .55)) * .04 - .04, .008); }
        let sub_ = spotm(.06, .016, .5, .007) * inC(7., 7.) ;
        top = mix(top, Y, max(pat, sub_));
        bot = mix(Yv * .8, Kv, saturate(vhalo * .9) * .8);
        bot = mix(bot, Kv, e(ctr - across, .02) * .75 * (1. - pat));
        bot = mix(bot, Kv, band(across, ctr - wid - .07, .045, .025) * .85);
        bot = mix(bot, Yv, pat);
        if (inCell > .5) {
          bot = mix(mix(Yv, Kv, .7), Yv, pat + .4 * (1. - smoothstep(.05, .15, abs(fract(V * 2.) - .5))));
        }
      } else {
        let edge = dot(P, normalize(vec2f(.75, -.66))) + SH * .015 + .015 * VV;
        var pat = e(edge - .44, .01) * (1. - anal);
        pat *= 1. - .5 * VEIN;
        top = mix(top, Y, pat);
        bot = mix(Yv * .85, Yv, pat);
        let lun = e(blob(TO - .085 + cv * .005 + .03 * VV, .022, .68, 2.), .007) * inC(1., 6.);
        top = mix(top, Y, lun);
        let tl = e(oval(P, t5.xy, vec2f(.06, .014), t5.w), .007);
        top = mix(top, Y, tl);
        bot = mix(bot, Kv, band(edge, .51 - .02 * VV, .065, .015));
        let bl = e(blob(.49 - edge + .015 * VV, .016, .7, 2.), .012) * inC(1., 7.);
        bot = mix(bot, vec3f(.15, .22, .45), bl);
        bot = mix(bot, Kv, e(M - .035 - .02 * VV, .01) * outerE);
        let red = spotm(.13, .022, .7, .008) * inC(7., 7.);
        top = mix(top, vec3f(.13, .20, .42), spotm(.18, .014, .7, .01) * inC(7., 7.));
        top = mix(top, vec3f(.60, .12, .03), red); bot = mix(bot, vec3f(.55, .14, .04), red);
      }
      bot *= 1. - .55 * VEIN;
    }
    case 2: {
      let dark = vec3f(.05, .038, .032) * (.85 + .3 * bas); let vio = vec3f(.075, .062, .10);
      if (!hind) {
        let cs = x + y * .72;
        let f = e(cs - .5 - SH * .03, .18);
        top = mix(dark, vio, f); iri = f * smoothstep(.05, .3, rr) * (1. - .4 * VEIN);
        let ochre = band(cs + SH * .02 - .012 * VV, .73, .07, .035);
        top = mix(top, vec3f(.30, .21, .11), ochre * (.75 + .3 * bas) * (1. - .6 * VEIN));
        top = mix(top, WH * .7, spotm(.12, .013, .3, .006) * inC(4., 4.));
      } else {
        let f = e(rr - .48 - SH * .03, .2) * (1. - anal);
        top = mix(mix(dark, vio, f), vec3f(.10, .08, .06), anal * .7);
        iri = f * smoothstep(.05, .35, rr) * (1. - .4 * VEIN);
        top = mix(top, vec3f(.16, .11, .07), e(.04 - M, .03) * outerE * .6);
      }
      top *= 1. - .2 * VEIN;
      let wv = fbm(P * 8. + sd) * 9.;
      let across = th * .6;
      let str = vn(vec2f(RHO * 130. + wv, across * 22. + sd)) * .6 + vn(vec2f(RHO * 200. + wv * 1.7, across * 34.)) * .4;
      let ripple = smoothstep(.33, .75, str);
      let cs = select(x + y * .6, rr, hind) + SH * .03 + mid * .10;
      let c1 = select(.52, .30, hind);
      let tanC = vec3f(.32, .26, .19); let dkC = vec3f(.11, .075, .05);
      let zone = e(cs - c1, .03);
      bot = mix(dkC, tanC, ripple * mix(.85, .5, zone));
      bot = mix(bot, vec3f(.50, .45, .38), band(cs, c1 + .04, .03, .04) * (.5 + .5 * ripple) * .65);
      bot = mix(bot, dkC * .5, band(cs, c1, .006, .01) * .7);
      bot = mix(bot, mix(vec3f(.17, .11, .06), vec3f(.32, .22, .13), ripple * .6), e(.17 - TO + mid * .05, .05) * OUT * outerE);
      bot = mix(bot, dkC * .55, (chev(.11, .007, -.04, .01) + chev(.045, .005, -.012, .008)) * outerE * .7);
      if (inCell > .5 && !hind) {
        bot = mix(bot, dkC * .5, (band(CA, .45 + .08 * sin(V * 3.5), .035, .03) + band(CA, .72 + .06 * sin(V * 3.), .03, .03)) * .7);
      }
      bot *= 1. - .3 * VEIN;
      if (hind) {
        let q = fq(5, .14, 1.1); let r = length(q) + NZ * .03;
        bot = mix(bot, vec3f(.10, .07, .045), 1. - smoothstep(1.05, 1.3, r));
        bot = mix(bot, vec3f(.03, .022, .018), 1. - smoothstep(1.02, 1.08, r));
        bot = mix(bot, mix(vec3f(.52, .36, .12), vec3f(.40, .25, .08), saturate(q.x + .5)) * (.88 + .2 * ripple), 1. - smoothstep(.93, .99, r));
        bot = mix(bot, vec3f(.016, .013, .012) + vec3f(.06, .04, .02) * smoothstep(.2, .75, r + q.x * .3) * .6, 1. - smoothstep(.70, .76, r));
        let cq = q - vec2f(.28, .06);
        let cr = (1. - smoothstep(.02, .11, abs(length(cq) - .66))) * smoothstep(.3, .6, -cq.x) * (.6 + .6 * ripple);
        bot = mix(bot, vec3f(.55, .56, .60), saturate(cr) * (1. - smoothstep(.62, .7, r)));
        bot = ocellus(bot, fq(1, .05, 1.), vec3f(.45, .32, .12), K, vec3f(.12, .08, .04), WH, vec3f(.05, .035, .02));
      } else {
        bot = ocellus(bot, fq(4, .048, 1.), vec3f(.45, .32, .12), K, vec3f(.12, .08, .04), WH, vec3f(.05, .035, .02));
        bot = ocellus(bot, fq(5, .026, 1.), vec3f(.40, .32, .20), vec3f(.07, .05, .035), vec3f(.2, .14, .08), WH * .8, vec3f(.10, .07, .05));
      }
    }
    case 3: {
      let O = mix(vec3f(.64, .12, .010), vec3f(.70, .19, .018), saturate(bas * .8 + .3 * (1. - rr)));
      let KB = vec3f(.045, .025, .016);
      let apexK = select(smoothstep(.55, 1., x), 0., hind);
      var dk = e(M - select(.016, .040, hind) - .02 * VV - .06 * apexK, .008) * outerE;
      dk = max(dk, select(e(M - .012, .006) * smoothstep(.3, .6, x) * step(G, 3.), 0., hind));
      if (hind) { dk *= smoothstep(.12, .25, x - y * .5); dk *= 1. - .75 * e(blob(M - .022, .006, .5, 2.), .005); }
      else {

        let cend = t2.xy + ax * Lc * .95 - nx * W * .3;
        let dirv = normalize(mix(ax, vec2f(1., .05), .5));
        let bar = e(seg(P, cend - dirv * .03, cend + dirv * .20) - mix(.018, .006, saturate(dot(P - cend, dirv) / .2)), .008);
        let up_ = e(seg(P, cend, cend + nx * .10 + ax * .06) - .012, .008);
        dk = max(dk, max(bar, up_ * .9));
      }
      top = mix(O, KB, saturate(dk)) * (1. - .18 * VEIN);
      bot = mix(vec3f(.42, .17, .05), vec3f(.34, .15, .055), bas);
      bot = mix(bot, vec3f(.20, .10, .05), saturate(dk) * .7 + chev(.11 + cv * .01, .018, .02, .03) * .35 * outerE);
      if (hind) { bot = mix(bot, vec3f(.50, .46, .40), spotm(.075, .01, .25, .006) * inC(5., 7.) * .6);
        bot = mix(bot, vec3f(.5, .08, .03), e(oval(P, t2.xy + vec2f(.05, .0), vec2f(.025, .012), 0.), .01) * .8);
      }
      bot *= 1. - .18 * VEIN;
    }
    case 4: {
      let R = mix(vec3f(.55, .035, .015), vec3f(.60, .06, .02), bas); let Y = vec3f(.68, .50, .08);
      let KB = vec3f(.02, .017, .017);
      var rd = 0.; var yl = 0.;
      if (!hind) {
        let d = dot(P - (t2.xy + ax * Lc * 1.12), normalize(ax + nx * .25));
        let sideK = smoothstep(-.17, -.12, dot(P - (t2.xy + ax * Lc), nx)) ;
        rd = e(abs(d + .005) + .012 * VV - (.085 + SH * .02 - .1 * saturate(-dot(P - (t2.xy + ax * Lc), nx))), .012) * sideK * e(.02 - M, .01);
      } else {
        let line = -.17 + .04 * x;
        yl = e(abs(y - line) + .006 * VV - .040 * (1. - .7 * x), .008) * e(x - .48 - SH * .03, .02);
      }
      top = mix(mix(KB, R, rd), Y, yl) * (1. - .25 * VEIN);
      bot = mix(mix(vec3f(.055, .04, .032), vec3f(.48, .17, .13), rd * .9), Y * .85, yl * .95);
      if (hind) {
        for (var i = 0; i < 3; i++) {
          bot = mix(bot, R * .85, e(length(P - t2.xy - vec2f(.04 + .01 * f32(i % 2), .02 - .05 * f32(i))) - .014, .006));
        }
      }
      else { bot = mix(bot, R * .8, e(oval(P, t2.xy + vec2f(.08, .06), vec2f(.08, .012), .45), .008)); }
      bot *= 1. - .3 * VEIN;
    }
    case 5: {
      let KB = vec3f(.06, .038, .024) * (.85 + .3 * bas); let Gn = mix(vec3f(.17, .40, .08), vec3f(.27, .46, .10), bas);
      var g = 0.;
      let i = i32(CI);
      if (!hind) {
        var c = .8; var a = .04; var b = 0.; var c2 = .0; var a2 = .03;
        switch i {
          case 3: { c = .80; a = .03; b = .6; }
          case 4: { c = .74; a = .05; b = .8; c2 = .90; }
          case 5: { c = .67; a = .075; b = .85; c2 = .86; a2 = .025; }
          case 6: { c = .62; a = .085; b = .88; c2 = .82; }
          case 7: { c = .50; a = .12; b = .9; c2 = .75; }
          case 8: { c = .33; a = .19; b = 1.3; }
          default: {} }
        if (b > 0.) { g = e(blob(RHO - c, a, b, 2.3), .008); }
        if (c2 > 0.) { g = max(g, spot(c2, a2, .6, .007)); }
        if (inCell > .5) {
          g = max(e((length(vec2f((CA - .74) / .12, (V + .1) / .6)) - 1.) * .05, .008), e((length(vec2f((CA - .45) / .08, V / .45)) - 1.) * .03, .008));
        }
      } else {
        g = max(inCell, e(rr - .42 - SH * .03 + .03 * VV, .01)) * e(.07 - rr, .04) * (1. - anal) * mix(smoothstep(-.8, .0, G), 1., inCell);
        g *= 1. - .6 * VEIN * OUT;
        g = max(g, spotm(.085, .026, .62, .008) * inC(1., 6.));
      }
      g *= e(.035 - M, .012);
      top = mix(KB, Gn, g);
      let br = mix(vec3f(.25, .13, .055), vec3f(.32, .18, .08), bas);
      bot = mix(br, vec3f(.48, .56, .34), g);
      bot = mix(bot, vec3f(.45, .22, .07), chev(.15, .012, .02, .015) * (1. - g) * .8 * outerE);
      bot = mix(bot, vec3f(.14, .075, .035), chev(.035, .007, .01, .01) * .7 * outerE);
      bot *= 1. - .35 * VEIN * (1. - g * .6);
    }
    default: {
      let Y = mix(vec3f(.52, .40, .06), vec3f(.55, .44, .09), bas);
      let c1 = t2.xy + ax * Lc * .92;
      top = mix(Y, vec3f(.55, .48, .16), saturate(e(rr - .25, .12) * .35 + e(.12 - TO, .1) * .35));
      top = mix(top, vec3f(.36, .36, .18), e(rr - .12, .08) * .4);
      let tipk = e(length(vec2f(max(M, 0.) - .012, DV * 1.2)) - .016, .01) * outerE * select(1., .5, hind);
      let dsc = e(oval(P, c1, vec2f(.012, .022), atan2(ax.y, ax.x)), .008);
      top = mix(top, vec3f(.12, .08, .04), saturate(tipk) * .6 + dsc * select(.65, 0., hind));
      top *= 1. - .08 * VEIN;
      let fl = smoothstep(.64, .8, fbm(vec2f(RHO * 45., th * 18.) + sd));
      bot = mix(vec3f(.55, .45, .10), vec3f(.57, .42, .10), bas);
      bot = mix(bot, vec3f(.38, .22, .10), fl * .4 * (.4 + chev(.2, .07, 0., .08)));
      bot = mix(bot, vec3f(.36, .22, .10), chev(.2 + cv * .015, .01, .035, .015) * .35 * inC(2., 7.));
      for (var i = 0; i < 2; i++) { if (i == 1 && !hind) { break; }
        let cc = c1 + select(vec2f(0.), nx * .05 - ax * .02, i == 1);
        let r = length(P - cc) / select(.030, .021, i == 1) + NZ * .1;
        bot = mix(bot, vec3f(.38, .17, .07), (1. - smoothstep(.9, 1.6, r)) * .7);
        bot = mix(bot, vec3f(.17, .07, .04), 1. - smoothstep(.7, .9, r));
        bot = mix(bot, vec3f(.62, .58, .56), 1. - smoothstep(.42, .58, r));
      }
      bot *= 1. - .08 * VEIN;
    }
  }

  let hair = e(rr - .09 - .04 * bas, .07);
  let mot = .93 + .14 * vn(vec2f(RHO * 70., th * RHO * 90. + sd));
  let wear = smoothstep(.56, .78, fbm(P * 18. + sd * 3.)) * e(M - .05, .05) * outerE;
  let grainK = mot * (.97 + .06 * GR);
  top *= grainK; bot *= grainK;
  top = mix(top, vec3f(.18, .16, .14), wear * .25 * (1. - iri)); bot = mix(bot, vec3f(.20, .17, .14), wear * .2);
  top = mix(top, top * .7 + vec3f(.008, .006, .004), hair * .5);
  iri *= (1. - wear * .7) * mix(1., .6, hair);

  let outerK = smoothstep(0., .07, dcell) * smoothstep(0., .3, U) * step(0., G) * step(G, 8.);
  let relief = .4 + .25 * (1. - VS * VS) * outerK + .12 * exp(-DV / .008);
  o.a = vec4f(top, saturate(iri)); o.b = vec4f(bot, saturate(relief));
  return o;
}
`;

const FOCUS = {
  morpho: [
    [0, 0, 0, 0, 0.19, 0.19, 0.19, 0],
    [0, 0.22, 0, 0.25, 0, 0.27, 0.25, 0],
  ],
  caligo: [
    [0, 0, 0, 0, 0.17, 0.19],
    [0, 0.2, 0, 0, 0, 0.32],
  ],
};

export function bakeAtlas(device, sets, ids) {
  const data = new Float32Array(14 * REC * 4);
  sets.forEach((ws, s) =>
    ws.forEach((w, h) => {
      const o = (s * 2 + h) * REC * 4,
        F = FOCUS[ids[s]]?.[h] || [];
      const tp = w.tailC || [9, 9];
      data.set(
        [
          w.tile[0],
          w.tile[1],
          +w.rot,
          0,
          w.mn[0],
          w.mn[1],
          w.kx,
          w.ky,
          w.root[0],
          w.root[1],
          w.o[0],
          w.o[1],
          w.ax[0],
          w.ax[1],
          w.Lc,
          w.rmax,
          w.W,
          w.S.vein,
          w.a0,
          w.S.weak ?? 0.002,
          tp[0],
          tp[1],
          0,
          w.tailAng || 0,
        ],
        o,
      );
      data.set(w.tab, o + 48);
      const io = o + 48 + NRAY * NST;
      for (let i = 0; i < NRAY; i++) {
        let f = [-9, -9];
        if (F[i] && i < NRAY - 1) {
          const r = (w.r1[i] + w.r1[i + 1]) / 2 - F[i];
          f = fromPolar(w, r, (rayAngle(w, i, r) + rayAngle(w, i + 1, r)) / 2);
        }
        data.set([w.r0[i], w.r1[i], f[0], f[1]], io + i * 4);
      }
      w.poly.forEach((p, i) => data.set(p, io + NRAY * 4 + i * 2));
    }),
  );
  const W = TILE_W * COLS,
    H = TILE_H * ROWS,
    fmt = 'rgba8unorm-srgb',
    mips = 8;
  const [t0, t1] = [0, 1].map(() =>
    tex(device, W, H, fmt, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      mips,
      label: 'butterfly-atlas',
    }),
  );
  const buf = buffer(device, data, GPUBufferUsage.STORAGE),
    pipe = fullscreenPipeline(device, CODE, [fmt, fmt], { label: 'butterfly-bake' });
  const enc = device.createCommandEncoder();
  const p = enc.beginRenderPass({
    colorAttachments: [t0, t1].map((t) => ({
      view: t.createView({ mipLevelCount: 1 }),
      loadOp: 'clear',
      storeOp: 'store',
    })),
  });
  p.setPipeline(pipe);
  p.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: buf } }],
    }),
  );
  p.draw(3);
  p.end();
  device.queue.submit([enc.finish()]);
  const gen = mipGenerator(device);
  gen(t0, fmt);
  gen(t1, fmt);
  device.queue.onSubmittedWorkDone().then(() => buf.destroy());
  return { t0, t1, bytes: Math.round((W * H * 32) / 3) };
}
