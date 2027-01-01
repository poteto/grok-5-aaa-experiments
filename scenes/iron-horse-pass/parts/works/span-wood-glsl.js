//
//
import * as G from './span-wood-map.js';
import { S0 } from './chasm-bridge-data.js';
const f = (v) => (Number.isInteger(v) ? v + '.' : String(v));
export const WOOD_LIGHT = {
  grime: 0.2,
  near: 1.1,
  soot: 0.0,
  rust: 1.0,
  rust2: 0.7,
  chkW: 0.9,
  cut: 0.8,
  grain: 0.7,
  hewn: 0.3,
  svK: 0.6,
  knee: 0.26,
  kneeK: 2.0,
  sat: 1.1,
  deep: 0.32,
};
const AMT = 1.0; //

export const WOOD_FN = /* wgsl */ `
struct WoodIn {
  age: CbAge, lp: vec3f, L: f32, across: f32, hw: f32, face: u32,
  N: vec3f, ax: vec3f, tdir: vec3f, wpos: vec3f, seed: f32, foot: f32,
  nb: f32, ord: f32,
  depth: f32, st: f32, rib: f32, chord: f32, longR: f32, cav: f32,
  extra: f32,
  core: vec3f, grey: vec3f,
  M: vec4f,
  fxy: vec2f, lod: f32, upT: f32, run: f32, above: f32, cs: vec2f, back: f32, kind: f32, line: f32, mi: f32, base: f32,
  X: vec4f, Y: vec4f, Z: vec4f, S: wkPart,
};
struct WoodOut { c: vec3f, ao: f32, sh: f32, sl: vec2f, rough: f32, spec: f32 };
fn wcLum(c: vec3f) -> f32 { return dot(c, vec3f(.3, .6, .1)); }
fn wcMap(e: f32, row: f32, s: f32, d: f32) -> vec4f {
  return cbT(vec2f(clamp((s - (${f(G.GS0)})) / ${f(G.GSL)} * ${f(G.GW)}, .5, ${f(G.GW - 0.5)}), e + row + clamp((d - (${f(G.GD0)})) / ${f(G.GDL)} * ${f(G.GH)}, .5, ${f(G.GH - 0.5)})));
}
fn wcFine(e: f32, s: f32, d: f32) -> vec4f {
  let u = (s - (${f(G.FS0)})) / ${f(G.FSL)}; let t = clamp(floor(u), .0, ${f(G.FT - 1)});
  return cbT(vec2f(clamp((u - t) * ${f(G.FW)}, .5, ${f(G.FW - 0.5)}), e + ${f(G.GF)} + t * ${f(G.FH)} + clamp((d - ${f(G.FD0)}) / ${f(G.FDL)} * ${f(G.FH)}, .5, ${f(G.FH - 0.5)})));
}
fn wcTileL(e: f32, q: vec2f, lv: f32) -> vec4f {
  let sz = ${f(G.TS)} * exp2(-lv); var o = vec2f(.0);
  if (lv > .5) { o = vec2f(${f(G.TS)}, select(select(.0, 256., lv > 1.5), 384., lv > 2.5)); }
  return cbT(vec2f(o.x, e + ${f(G.GT)} + o.y) + clamp(fract(q) * sz, vec2f(.5), vec2f(sz - .5)));
}
fn wcTile(e: f32, q: vec2f, ft: f32) -> vec4f {
  let lv = clamp(log2(max(ft * ${f(G.TS / G.TLEN)}, 1.)), .0, 3.); let l0 = floor(lv);
  var a = wcTileL(e, q / ${f(G.TLEN)}, l0);
  if (l0 < 3. && lv - l0 > .1) { a = mix(a, wcTileL(e, q / ${f(G.TLEN)}, l0 + 1.), lv - l0); }
  return a;
}
// coverage of a grown layer: crisp where the field resolves, its mean where it does not
fn wcCov(a: f32, fld: f32, sharp: f32, w: f32) -> f32 {
  let k = saturate(a); let c = saturate((fld - (1. - k)) / w + .5) * gsS(.0, .08, k);
  return mix(k, mix(c, 1., gsS(.92, 1., k)), sharp);
}
fn woodAge(I: WoodIn, o0: WoodOut) -> WoodOut {
  var o = o0;
  if (I.line > .5) { return o; }
  let A = I.age; let isEnd = I.face >= 4u;
  let sp = A.spare * 4.; let gen = floor(sp + .02); let fr = sp - gen;
  let crossM = fr > .3;
  let grown = select(1., 1. - exp(-A.years / 10.), gen > .5);
  let amt = ${f(AMT)};
  let Hd = vec3f(.9846, .0, -.1748);
  let s = I.st + select(dot(I.tdir, Hd) * I.across, .0, isEnd);
  let d = I.depth;
  let E0 = wcMap(I.extra, ${f(G.GA)}, s, d); let E1 = wcMap(I.extra, ${f(G.GB)}, s, d);
  let nRow = f32(u32(I.S.y.w) >> 8u); let mr = floor(I.mi / 64.);
  let C = cbT(vec2f((I.mi - mr * 64.) * 16. + clamp(I.lp.x / I.L * 16., .5, 15.5), I.base + ${f(S0)} + nRow * 4. + mr + .5));
  let ig = 1. / max(grown, .2);
  let carved = C.w > .48;
  var run = E0.x; var damp = mix(E0.y, I.M.z, .3); var soot = max(E0.z, A.soot * ig * .8); var alg = E0.w; var moss = E1.x;
  if (crossM) { run = C.z; damp = I.M.z; soot = A.soot * ig; alg = A.growth * ig; moss = alg * .5; }
  let fu = (s - (${f(G.FS0)})) / ${f(G.FSL * G.FT)};
  let fk = select(0., gsS(.0, .03, fu) * gsS(1., .97, fu) * gsS(${f(G.FDL)}, ${f(G.FDL - 2)}, d) * gsS(.3, .12, I.foot), !crossM);
  var fRun = .0; var fGrow = .0; var fStr = .0;
  if (fk > .0) { let Fm = wcFine(I.extra, s, d); fRun = Fm.x; fGrow = Fm.w; fStr = Fm.z; damp = mix(damp, Fm.y, fk); moss *= 1. - fk; alg *= 1. - fk; }

  let base = mix(I.core, I.grey, I.X.x);
  let det = t2wDet(clamp(wcLum(o.c) / max(wcLum(base), .005), .08, 2.4), I.X.z);
  let strk = I.Y.z; let grain = I.Y.y; let cut = I.X.z;
  let gd = I.Z.zw; let gl = length(vec2f(I.ax.y, I.tdir.y));
  let vert = gsS(.3, .7, gl); let up = gsS(.3, .9, I.N.y); let under = gsS(.3, .9, -I.N.y);
  let sharp = gsS(.16, .05, I.foot);
  var T = vec4f(.5, .5, .3, .5);
  let q2 = vec2f(I.lp.x, I.across);
  let g2 = select(vec2f(.0, 1.), gd, gl > .2);
  let g3 = select(g2, vec2f(1., .0), abs(I.ax.y) > .45);
  let tq = vec2f(dot(q2, vec2f(-g3.y, g3.x)), dot(q2, g3)) + vec2f(I.seed * 37., I.seed * 91. + f32(I.face) * 1.7);
  if (I.foot < .3) { T = mix(wcTile(I.extra, tq, I.foot), T, gsS(.15, .3, I.foot)); }
  let grainF = t2wField((strk + grain * .5) * (.4 + .6 * abs(gd.x)));
  let eD = min(I.lp.x, I.L - I.lp.x);
  let lam = I.kind > 2.5 && I.kind < 3.5;
  let endK = select(1. - gsS(.0, .25 + .45 * T.x, eD), .0, lam || isEnd);
  // the upper edge of a level or slanted face, where water stands
  let fromTop = I.hw + I.across * gd.y;
  let lie = gsS(.4, .85, abs(gd.y)) * vert;
  let topE = lie * (1. - gsS(.02, .08 + .14 * T.y, fromTop));
  let joint = select(max(endK, gsS(.55, .9, I.M.w) * .7), .0, lam);

  // 1. one weathered tone to each face, carrying the grain and checks of its board
  let sv = select(gsS(.1, .9, I.S.x.w + (I.M.y - .62) * .5 - under * .25 + strk * .3), .6, isEnd);
  let tone = mix(I.core, I.grey, sv);
  let detC = select(mix(det, min(det, 1.15) + max(det - 1.15, .0) * .5, I.nb), det, isEnd);
  var c = tone * detC;
  // the close view sits in warmer light than the wide ones; hold old timber to the same grey-brown
  c *= mix(vec3f(1.), vec3f(.95, 1.02, 1.11), I.nb * select(1., .5, gen > 1.5));
  c = mix(c, o.c, select(.0, 1., isEnd));

  let ac = I.Z.x; let hw = I.Z.y;
  let cv = t2wOld(gsV(hw * 3., I.fxy.y));
  let fid = floor(I.seed * 50000.) + f32(I.face) * 77.;
  let lt = clamp(dot(frame.sunDir.xyz, I.tdir) * 2.5, -1., 1.);
  // one narrow tapered check on about half the plain members; sculpted sticks bring their own
  if (!isEnd && !lam && !carved && cv > .0 && hw > .07 && I.L > 1.2) {
    let fj = fid; let h1 = gsH(fj); let h2 = gsH(fj + 5.); let h3 = gsH(fj + 9.);
    if (h1 < select(.2 + .35 * A.wear, .8, gen > 1.5)) {
      let len = I.L * (.4 + .45 * h2); let c0 = (I.L - len) * h3; let t = (I.lp.x - c0) / len;
      if (t > .0 && t < 1.) {
        let prof = sin(3.1416 * t); let w = (.008 + .006 * h3) * (.6 + .6 * A.wear) * sqrt(prof) * (.7 + .6 * gsN(I.lp.x * 4.3 + fj));
        let off = (fract(h2 * 7.7) - .5) * .6;
        let dd = ac - (off * hw + (gsN(I.lp.x * .8 + fj) - .5) * .3 * hw + (gsN(I.lp.x * 7. + fj) - .5) * .01);
        let ww = max(w, I.fxy.y * .5); let ck = saturate(gsL(dd, ww, I.fxy.y) * min(1.2, w / ww * 2.5)) * cv;
        let lip = (1. - gsS(ww, ww + .025, abs(dd))) * prof * cv;
        let wall = -sign(dd) * lt;
        c *= (1. - .6 * ck) * (1. + .15 * saturate(wall) * lip * (1. - ck));
        o.sl.y -= sign(dd) * .5 * lip; o.ao *= 1. - .3 * ck; o.sh *= 1. - .35 * ck;
      }
    }
  }

  let tex = clamp(det, .4, 1.6);
  let enc = 1. - I.M.x;
  // 2. soot and cinders. From afar a band under the deck; close by it hangs from the deck and gathers on some members.
  let own = fract(I.seed * 13.71);
  let band = (1. - gsS(6., 11., d + (own - .5) * 1.5)) * (.8 + .2 * soot);
  let soFar = max(gsS(.05, 1., soot * (.95 + .4 * under + .3 * enc + .2 * up)), band) * (1. - .4 * I.chord) + E1.w * .25 * up;
  let soNear = A.soot * ig * (.15 + .8 * gsS(.5, .85, own)) * (.7 + .6 * under + .5 * enc) * (1. - .7 * gsS(2., 4.5, d)) + .6 * (1. - gsS(.9, 1.8, d + .4 * grainF));
  let soA = saturate(mix(soFar * mix(grown, 1., .5), soNear * grown * grown, I.nb) * amt);
  let soC = mix(soA, saturate(soA * (1. + grainF * .5)), sharp);
  c = mix(c, vec3f(.030, .027, .025) * (.5 + .7 * tex), soC * mix(.95, .75, I.nb));
  o.sh *= 1. - .35 * soC * (1. - I.nb);
  // 3. runoff stain carried down from the deck
  let rFar = saturate(gsS(.15, .7, run) * (1. + .3 * under) * mix(grown, 1., .2) * amt * (1. - .4 * I.chord)) * .65;
  var rC = rFar * (1. - I.nb * .5);
  let steepM = gsS(.35, .55, abs(I.ax.y));
  if (fk > .0) {
    // across level members, an edge cut from the baked distance field
    let ew = clamp(I.foot / .24, .06, .25);
    let rN = gsS(.5 - ew, .5 + ew, fRun + grainF * .25 + (T.x - .5) * .15) * fStr * .6 * (1. - steepM) * (.6 + .6 * T.x);
    // on posts and braces water enters at the head and follows the grain down in tapered fingers
    var rG = .0; let fed = select(C.w, C.w - .5, carved) * 2.2;
    if (steepM > .0 && fed > .3 && !isEnd && !lam) {
      let y = select(I.lp.x, I.L - I.lp.x, I.ax.y > .0);
      let side = select(-1., 1., gsH(fid + 399.) > .5);
      for (var j = 0; j < 2; j++) {
        let fj = fid + 400. + f32(j) * 17.; let a1 = gsH(fj); let a2 = gsH(fj + 3.); let a3 = gsH(fj + 7.);
        let len = min(I.L, 4.) * select(.6 + .4 * a2, .35 + .3 * a2, j > 0) * (.6 + .5 * fed); let t = y / len;
        if (t < 1.) {
          let w0 = hw * select(.3 + .12 * a3, .14 + .1 * a3, j > 0) * (1. - .85 * t * t) * (.85 + .3 * gsN(y * 3. + fj));
          let x0 = side * hw * select(.2 + .3 * a1, -.45 + .2 * a1, j > 0) + (gsN(y * 1.2 + fj) - .5) * .2 * hw;
          let dd = ac - x0 + strk * .06;
          rG = max(rG, (1. - gsS(w0 * .5, w0 * 1.2 + I.fxy.y, abs(dd))) * select(.75, .6, j > 0) * (1. - .4 * t));
        }
      }
      rG *= steepM * gsS(.3, .6, fed);
    }
    rC = mix(rC, saturate(max(rN, rG) * grown * grown * amt), fk);
  }
  rC = t2wCrisp(rC);
  c = mix(c, c * mix(vec3f(.30, .28, .28), vec3f(.40, .38, .37), fk) + vec3f(.003), rC);
  // 4. iron stain
  let ru = t2wCrisp(gsS(.1, .8, I.X.w) * (.5 + .5 * grown));
  c = mix(c, vec3f(.065, .042, .032) * (.6 + .6 * tex), ru * .5);
  // 5. algae, a muted film
  let keep = mix(1., .5, I.chord * (1. - I.nb));
  let aA = saturate((alg * (.8 + .5 * up + .4 * joint) + .15 * endK * damp * (1. - fk)) * grown * keep * amt);
  let aC = wcCov(aA, saturate(T.w + grainF * .4), sharp, .15);
  c = mix(c, vec3f(.046, .056, .038) * (.6 + .6 * tex), aC * .65);
  // 6. moss in colonies on tops, at joints and feet
  let site = max(max(up * (1. - steepM), topE * (1. - steepM)), endK * .8);
  let mFar = moss * (.55 + .8 * up + .5 * I.M.w - .4 * under);
  let mNear = (.7 * gsS(.1, .6, fGrow) + .35 * gsS(.75, .95, own)) * gsS(1.2, 2.5, d) * site * .75;
  let mA = saturate(mix(mFar, mNear, fk) * grown * keep * amt);
  let mC = wcCov(mA, saturate(T.y * .9 + .05 + grainF * .3), sharp, .1);
  let cush = mix(.5, T.y, sharp);
  c = mix(c, mix(mix(vec3f(.040, .050, .028), vec3f(.070, .084, .046), cush), mix(vec3f(.045, .050, .038), vec3f(.065, .072, .052), cush), fk) * (.8 + .3 * tex), mC * mix(.8, .7, fk));
  o.sl *= 1. - .6 * mC; o.ao *= 1. - .15 * mC;
  // 7. water darkens whatever lies beneath
  let wFar = gsS(.15, .8, damp) * (1. + .25 * (1. - I.upT)) + .25 * endK * damp;
  let wNear = (.35 + .5 * own) * max(endK * (1.2 - .6 * I.upT), topE * (1. - steepM) * .6) * grown;
  let wA = saturate(mix(wFar * mix(grown, 1., .5), wNear, fk) * mix(1., .45, I.chord) * amt);
  let wC = t2wCrisp(mix(wA, saturate(wA * (1. + grainF * .8 + (T.x - .5) * .5)), sharp));
  c *= mix(vec3f(1.), mix(vec3f(.42, .41, .41), vec3f(.5, .48, .47), fk), wC * .9);
  c *= 1. - .3 * cut * max(mC, soC);
  // checks and splits of the sculpted sticks
  let cav = gsS(.4, .9, I.cav) * I.nb; c *= 1. - .25 * cav;
  o.rough = mix(mix(.9, .95, mC), .6, wC * (1. - mC) * A.spray);
  o.spec = mix(.45, .7, wC * A.spray * (1. - mC));
  o.c = c;
  o = t2wApply(I, o, vec4f(rC, ru, max(mC, aC), wC), det);
  return o;
}
fn woodLight(I: WoodIn, k: vec3f, deep: f32) -> vec3f {
  let dk = max(I.age.damp, I.age.soot) * (1. - deep);
  let lift = 1. - I.nb; return k * vec3f(1. + .2 * dk * I.ord * lift, 1.15 + .5 * dk * lift - .3 * I.nb * deep, 1.2 + .6 * dk * lift - .4 * I.nb * deep);
}
fn woodBolt(I: WoodIn, c: vec3f, nut: f32) -> vec3f {
  let r = .4 + .6 * fract(I.seed * 7.3) * (1. - .6 * I.age.repair);
  return mix(c, mix(vec3f(.065, .036, .026), vec3f(.10, .07, .055), nut), r * .6);
}
fn woodIron(v: wkV2F, P: wkPart, N: vec3f, s0: wkSurface) -> wkSurface {
  var s = s0; let sd = f32(P.n.y >> 16u) / 65535.; let ft = max(g_foot, 1e-4);
  let q = vec2f(dot(v.wpos.xz, vec2f(.8, .6)), -v.wpos.y) + sd * 11.;
  let n = wkT(13, q * 1.3, vec2f(ft * 1.3, .0), vec2f(.0, ft * 1.3));
  let g = gsF(12, q.x, q.y, vec2f(1.3, 2.6), vec2f(ft)).grbg;
  let own = fract(sd * 5.37);
  let r = gsS(.6, .8, g.a * .6 + n.b * .6 + (own - .5) * .3);
  let rc = mix(vec3f(.038, .022, .017), vec3f(.075, .040, .028), g.b);
  s.albedo = mix(s.albedo * vec3f(1.15, 1.05, 1.), rc, r * .75);
  s.roughness = mix(s.roughness, .9, r); s.spec = mix(s.spec, .2, r);
  s = t2wIron(v, P, N, s, r, sd, ft);
  return s;
}
`;
