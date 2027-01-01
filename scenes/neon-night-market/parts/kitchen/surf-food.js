import { fsurfGeo } from './fsurf-geo.js';
import { strandGeo } from './strand-geo.js';

export const FOOD_LOOK = {
  lobe2: 0.04,
  spec: 8,
  voxSh: 1.0,
  vary: 0.5,
  brown: 1.1,
  crisp: 0.9,
  tint: [1.12, 1.12, 1.1],
  vsat: 1.0,
  fsat: 1.05,
  voxAO: 0.8,
  trans: 0.75,
  voxD: 3500,
  thick: 0.66,
  twins: 0.5,
  geo: { strand: { liveTwins: 0.3, crimp: 0.3, loose: 1.0, peel: 0.8, vary: 0.85 } },
};
export const FOOD_KNOBS = [1.8, 0.65, 0.58, 1.4, 0.3, 0.9, 0.7, 3.2];

export const NAT_KNOBS = [1.2, 1.15, 0.6, 0.7, 1.2, 0.6, 1.0, 0.0];
export const pieceGeo = (G, F, b, base, o, R) => strandGeo(G, F, b, base, o) || fsurfGeo(G, F, b, base, o);

export const FOOD = /* wgsl */ `
//
fn fs_frame(n: vec3f, t: vec3f) -> mat2x3f {
  var T = t - n*dot(t, n);
  if (dot(T, T) < 1e-4) { T = cross(n, vec3f(0.31, 0.83, 0.47)); }
  T = normalize(T); return mat2x3f(T, cross(n, T));
}
fn fs_bump(n: vec3f, fr: mat2x3f, g: vec2f) -> vec3f { return normalize(n + fr[0]*g.x + fr[1]*g.y); }
//
fn fs_slope(p: vec3f, c: f32, ch: i32) -> vec2f {
  let e = 0.025; return vec2f(N(p+vec3f(e,0,0))[ch]-c, N(p+vec3f(0,e,0))[ch]-c) * 2.5;
}
//
fn fs_gap(i: VO, n0: vec3f) -> f32 {
  let up = normalize(n0 + vec3f(0, 1.2, 0));
  let d = (vox(i.w + n0*0.007) + vox(i.w + up*0.016) + vox(i.w + up*0.03)) * u.voxs.x;
  return exp(-d*0.05) * mix(0.6, 1.0, ss(-0.5, 0.6, n0.y));
}

fn fs_noodle(s0: S, i: VO, n0: vec3f, v: vec3f, det: f32) -> S {
  var s = s0;
  let seed = i.q.z; let along = i.uv.x; let ch = i.c.a; let bed = i.q.w;
  let ang = i.q.y*6.2832; let ca = cos(ang); let sa = sin(ang);
  let fr = fs_frame(n0, i.t);
  let hs = h1(seed*13.1); let hs2 = h1(seed*57.3); let hs3 = h1(seed*29.9);
  //
  let A = N(vec3f(along*4.0, seed*17.0, 0.3 + ca*0.03));
  let B = N(vec3f(along*12.0, seed*5.3 + ca*0.06, sa*0.06));
  let C = N(vec3f(along*40.0, seed*11.0 + ca*0.12, sa*0.12 + seed*3.0));
  let rich = u.k16.z;
  //
  let share = mix(hs, bed, sat(0.6*u.k18.x));
  var soy = share*0.62 + A.r*0.26 + B.a*0.12 + (u.k0.x-0.9)*0.4 + (rich-0.5)*0.5;
  soy = ss(0.26, 0.74, soy);
  //
  let k = i.c.rgb / vec3f(0.61, 0.45, 0.24);
  let pale = vec3f(0.78, 0.53, 0.15);
  let mid = vec3f(0.66, 0.33, 0.065);
  let deep = vec3f(0.29, 0.11, 0.022);
  let sc = select(mix(mid, deep, soy*2.0-1.0), mix(pale, mid, soy*2.0), soy < 0.5) * k;
  var alb = mix(mid*k, sc, u.k10.z) * (0.85 + 0.3*B.r);

  //
  let side = 0.5 + 0.5*cos(ang + seed*40.0);
  let tv = A.a*0.4 + B.a*0.4 + C.r*0.2 + (ch-0.4)*0.7 + (side-0.5)*0.2 + (hs2-0.5)*0.15;
  let toast = ss(0.50, 0.68, tv) * u.k16.w;
  alb = mix(alb, alb*vec3f(0.55, 0.40, 0.26), sat(toast*u.k9.z*1.2));
  let ends = max(1.0-ss(0.0, 0.08, i.q.x), ss(0.92, 1.0, i.q.x));
  let charA = ss(0.70, 0.84, tv + (C.g-0.5)*0.12 + ends*0.08*hs3 + (u.k18.y-1.0)*0.12) * u.k0.y * min(u.k18.y, 1.0);
  alb = mix(alb, vec3f(0.06, 0.03, 0.015), charA*0.85);
  alb *= 0.92 + 0.16*C.g;
  //
  let fl = (1.0-ss(0.10, 0.18, C.b)) * ss(0.45, 0.7, A.g + (soy-0.5)*0.4) * u.k18.w * (0.4+0.6*det);
  alb = mix(alb, select(vec3f(0.30, 0.16, 0.04), vec3f(0.32, 0.05, 0.015), B.g > 0.55), sat(fl)*0.8);

  let vary = 1.0 + (h1(seed*91.7)-0.5)*u.k5.y*0.8;
  //
  let gap = fs_gap(i, n0);
  let occ = mix(vec3f(1), vec3f(0.40, 0.36, 0.32), sat((1.0-gap)*u.k16.y*1.4)) * (1.0 + 0.3*u.k16.y);
  s.alb = max(mix(vec3f(lum(alb)), alb, u.k4.w), vec3f(0)) * u.k4.rgb * vary * occ;
  let g = vec2f(B.g-0.5, C.g-0.5)*0.4 + vec2f(A.a-0.5, B.r-0.5)*0.5;
  s.n = fs_bump(n0, fr, g*(0.6+u.k5.z));
  s.sss = vec3f(0.36, 0.24, 0.11)*u.k5.x;
  s.trans = s.alb*vec3f(1.0, 0.75, 0.40)*0.5*(1.0-charA)*(1.0-0.5*sat(toast));
  s.rough = 0.55; s.f0 = vec3f(0.024, 0.021, 0.018);

  //
  let oc = vec3f(along*24.0, i.uv.y*45.0 + seed*11.0, seed*3.0 + 0.5);
  let O = N(oc);
  let zone = ss(0.36, 0.58, A.a*0.5 + B.r*0.5 + (soy-0.5)*0.3 + (hs2-0.5)*0.2);
  let bead = 1.0-ss(0.25, 0.38, O.b);
  let run = ss(0.60, 0.67, O.r + (O.a-0.5)*0.3);
  let dry = (1.0-charA) * (1.0-0.4*sat(toast));
  let wet = sat(max(bead, run)*zone) * dry;
  let nv = sat(dot(n0, v));
  let graze = mix(0.4, 1.0, ss(0.1, 0.5, nv));
  let sheen = (0.08 + 0.22*soy*(0.5+A.g)) * u.k18.z * dry;
  s.coat = min(1.4, (sheen*graze + u.k16.x*wet*mix(0.7, 1.0, graze)) * u.k1.x * mix(0.5, 1.0, gap));
  s.crough = mix(0.2, 0.075, wet) * (u.k0.z/0.07*0.5+0.5);
  s.cn = fs_bump(s.n, fr, (vec2f(O.g, C.a)-0.5)*u.k10.w*1.3);
  return s;
}

fn fs_piece(s0: S, i: VO, n0: vec3f, v: vec3f, det: f32) -> S {
  var s = s0; let m = i.m;
  let seed = i.q.z; let un = i.q.x; let x = i.q.y; let ch = i.c.a;
  let code = u32(i.q.w - 10.0 + 0.5); let face = code & 3u; let vr = code >> 2u;
  let cut = select(0.0, 1.0, face >= 2u);
  let fr = fs_frame(n0, i.t);
  let uv = i.uv; let z = seed*7.0 + f32(face)*0.37;
  let A = N(vec3f(uv*14.0, z));          //
  let B = N(vec3f(uv*40.0, z+0.5));      //
  let C = N(vec3f(uv*110.0, z+0.2));     //
  //
  let edge = max(ss(0.72, 1.0, abs(x)), max(1.0-ss(0.0, 0.1, un), ss(0.9, 1.0, un)));
  let glaze = vec3f(0.70, 0.45, 0.22);
  let sauce = u.k17.z*u.k0.x;
  let hs = h1(seed*31.7);
  var alb = i.c.rgb; var g = vec2f(0); var oil = 1.0; var charA = 0.0; var wetR = 0.12; var rough = 0.5;
  var sss = vec3f(0.5, 0.4, 0.2); var tr = 0.5; var coatS = 0.6;
  let D = N(vec3f(uv*24.0, z+1.3));
  let spot = D.a*0.55 + B.a*0.3 + C.r*0.15 + (min(ch, 0.7)-0.4)*0.25;

  switch m {
    case 1u: { //
      if (vr == 1u) { //
        alb = mix(vec3f(0.55, 0.42, 0.12), vec3f(0.36, 0.36, 0.10), hs) * (0.85+0.3*C.r);
        sss = vec3f(0.5, 0.4, 0.15); tr = 0.3;
      } else {
        alb = i.c.rgb*(0.9+0.2*B.r);
        alb = mix(alb, vec3f(0.32, 0.22, 0.10), ss(0.7, 1.0, un)*0.8);
        alb = mix(alb, alb*glaze*1.25, sauce*(0.3+0.6*A.r));
        sss = vec3f(0.7, 0.6, 0.4); tr = 0.8;
      }
      charA = ss(0.78, 0.9, spot)*0.5; oil = 0.9;
    }
    case 2u: { //
      let split = vr >= 2u; let pale = (vr & 1u) == 1u;
      let around = select(x*6.2832, x*1.6, split);
      let fib = N(vec3f(uv.x*6.0, cos(around)*0.35 + seed*5.0, sin(around)*0.35 + select(0.0, x*0.5, split)));
      let fine = 0.5+0.5*sin(around*select(14.0, 22.0, split) + fib.r*6.0);
      var green = i.c.rgb*(0.7+0.6*fib.r)*(0.92+0.16*fine*det);
      green = mix(green, green*vec3f(1.3, 0.95, 0.8), 0.15+hs*0.45); //
      let white = vec3f(0.50, 0.48, 0.30)*(0.85+0.3*fib.a);
      let w = select(ss(0.75, 1.1, un*0.5 + hs*0.6)*0.6, 1.0-ss(0.2, 0.9, un + (fib.r-0.5)*0.4 - hs*0.4), pale);
      alb = mix(green, mix(white, green, 0.25), w);
      if (face == 1u) { alb = mix(alb, vec3f(0.36, 0.40, 0.20), 0.5); if (!split) { alb *= 0.45; } }
      if (face >= 2u) { alb = mix(alb, vec3f(0.42, 0.44, 0.24), 0.6); }
      coatS = 0.7;
      let ends = max(1.0-ss(0.0, 0.15, un), ss(0.85, 1.0, un));
      charA = max(ss(0.76, 0.9, spot + ends*0.12), ss(0.66, 0.85, A.a + (ch-0.4)*0.3)*0.5);
      g = vec2f(B.g-0.5, fib.g-0.5)*0.5 + (C.ra-0.5)*0.3;
      sss = vec3f(0.3, 0.35, 0.15); tr = 0.35; oil = 0.8; wetR = 0.11;
    }
    case 3u: { //
      let ax = abs(x);
      let rib = 1.0-ss(0.08, 0.35, ax + (A.r-0.5)*0.2 + un*0.12);
      let vv = un*6.0 - ax*2.2 + A.a*0.8;
      let vein = (1.0-ss(0.0, 0.1, abs(fract(vv)-0.5))) * (1.0-ax*0.6);
      let net = ss(0.55, 0.75, C.b)*0.5;
      let leaf = i.c.rgb*(0.7+0.6*B.r);
      let stem = vec3f(0.46, 0.45, 0.28);
      alb = mix(leaf, stem, sat(max(rib, vein*0.4) + net*0.12 + (1.0-ss(0.0, 0.35, un))*0.3));
      if (face >= 2u) { alb = mix(alb, stem, 0.5); }
      coatS = 0.8;
      charA = ss(0.72, 0.9, spot + edge*0.16);
      g = fs_slope(vec3f(uv*40.0, z+0.5), B.r, 0)*0.4 + vec2f(vein*0.25, 0.0) + (C.ra-0.5)*0.25;
      sss = vec3f(0.55, 0.55, 0.28); tr = 0.7*(1.0-rib*0.6); oil = 0.7;
    }
    case 4u: { //
      //
      let fa = 0.7 + hs*1.0 + f32(vr)*0.5;
      let d = vec2f(cos(fa), sin(fa)); let e = vec2f(-d.y, d.x);
      let q = vec2f(dot(uv, d), dot(uv, e)) + (A.ra-0.5)*0.006 + (B.ra-0.5)*0.0015;
      let fp = vec3f(q.x*22.0, q.y*80.0, z);
      let F1 = N(fp);
      let F2 = N(vec3f(q.x*50.0, q.y*180.0, z+0.3));
      let fib = F1.r*0.6 + F2.a*0.4;
      let base = i.c.rgb*u.k17.y;
      //
      let inner = base*vec3f(1.55, 1.45, 1.4);
      let crust = base*vec3f(0.62, 0.48, 0.40);
      let sear = ss(0.38, 0.6, A.r*0.4 + D.r*0.35 + B.a*0.25 + (ch-0.4)*0.3 + (fib-0.5)*0.25);
      alb = mix(inner, crust, sear*0.9);
      alb *= 0.55 + 0.9*fib;
      //
      let fat = (1.0-ss(0.0, 0.03, abs(N(vec3f(q.x*12.0, q.y*28.0, z+0.7)).a-0.5))) * ss(0.5, 0.65, A.a);
      alb = mix(alb, vec3f(0.36, 0.24, 0.14)*u.k17.y, fat*0.5);
      //
      let rim = sat(edge*(0.3+1.0*B.r) + cut*0.5);
      alb = mix(alb, base*vec3f(2.0, 1.75, 1.5)*(0.7+0.6*C.r), rim*0.6);
      charA = ss(0.72, 0.9, spot + edge*0.06)*0.75;
      let sl = fs_slope(fp, F1.r, 0);
      g = (d*sl.x*0.4 + e*sl.y*0.9) + fs_slope(vec3f(uv*40.0, z+0.5), B.r, 0)*0.5 + (F2.ra-0.5)*0.4*det;
      coatS = 0.3; sss = vec3f(0.35, 0.17, 0.09); tr = 0.06; oil = 1.0 - 0.45*sear + 0.5*(0.5-fib); wetR = 0.13;
      rough = 0.55;
    }
    case 5u: { //
      let mot = D.r*0.6 + B.r*0.4;
      var skin = mix(i.c.rgb*vec3f(0.6, 0.7, 0.8), i.c.rgb*vec3f(1.15, 1.6, 1.3), ss(0.3, 0.7, mot));
      skin = mix(skin, vec3f(0.30, 0.08, 0.02), hs*0.3);
      let flesh = mix(i.c.rgb, vec3f(0.42, 0.15, 0.05), 0.45);
      alb = skin;
      if (face == 1u) { //
        let rb = 0.5+0.5*sin(x*9.0 + A.r*3.0);
        alb = mix(skin, flesh, 0.55)*(0.8+0.3*rb);
        g = vec2f(0.0, (rb-0.5)*0.35); oil = 0.8;
      } else if (face >= 2u) { alb = flesh*(0.85+0.3*C.r); oil = 0.9; }
      else { //
        let wp = vec3f(uv.x*25.0, uv.y*60.0, z+0.4);
        let W = N(wp);
        g = fs_slope(wp, W.r, 0)*0.35 + fs_slope(vec3f(uv*24.0, z+1.3), D.r, 0)*0.3;
        alb *= 0.8+0.4*W.r;
        oil = 0.75; wetR = 0.1;
      }
      //
      alb = mix(alb, alb*vec3f(0.6, 0.6, 0.5), edge*0.5);
      charA = ss(0.64, 0.82, spot + edge*0.1 + select(0.0, -0.1, face > 0u));
      sss = vec3f(0.35, 0.08, 0.03); tr = 0.3; coatS = 0.8;
    }
    case 6u: { //
      let fib = N(vec3f(uv.x*10.0, uv.y*200.0, z)).r;
      alb = i.c.rgb*(0.85+0.3*fib);
      if (vr >= 1u) { //
        let r = select(length(vec2f((un-0.5)*2.0, x)), length(vec2f((un-0.5)*2.0, x*0.5+0.5)), vr == 1u) + (B.r-0.5)*0.12;
        let core = 1.0-ss(0.38, 0.5, r);
        let ring = 1.0-ss(0.0, 0.08, abs(r-0.52));
        alb = mix(i.c.rgb*(0.9+0.2*B.r), i.c.rgb*vec3f(1.05, 1.5, 1.8), core*0.6) * (1.0-0.2*ring);
      } else if (face == 2u) { alb *= vec3f(1.05, 1.25, 1.4); }
      if (face == 3u) { alb = alb*vec3f(1.05, 1.2, 1.3); }
      coatS = 0.6;
      charA = ss(0.74, 0.9, spot + edge*0.12)*0.8;
      g = (B.ra-0.5)*0.2 + vec2f(0.0, (fib-0.5)*0.3);
      sss = vec3f(0.5, 0.2, 0.05); tr = 0.35; oil = 0.7;
    }
    default: { //
      let lay = 0.5+0.5*sin(x*16.0 + A.r*2.0);
      let line = ss(0.7, 1.0, lay);
      alb = i.c.rgb*(0.88+0.2*B.r)*(1.0-0.18*line);
      alb = mix(alb, alb*glaze*1.35, sat(sauce*(0.5+0.8*A.a)));
      //
      let car = sat(edge*(0.5+0.9*B.r) + ss(0.45, 0.75, D.r)*0.5);
      alb = mix(alb, vec3f(0.30, 0.15, 0.05), car*0.7);
      charA = ss(0.78, 0.9, spot + edge*0.15)*0.8;
      g = vec2f((B.r-0.5)*0.2, (lay-0.5)*0.25);
      sss = vec3f(0.7, 0.6, 0.4); tr = 0.9; oil = 1.0;
    }
  }
  //
  let sc0 = sat(sauce*coatS*(0.35 + 0.9*ss(0.3, 0.7, A.r*0.5 + D.g*0.2 + B.a*0.3) + (hs-0.5)*0.3));
  let soyC = vec3f(0.30, 0.15, 0.05);
  alb = mix(alb, mix(alb*vec3f(0.85, 0.62, 0.40), soyC*(0.5+lum(alb)*2.5), 0.45), sc0*0.75);
  charA = sat(charA*u.k0.y);
  alb = mix(alb, alb*vec3f(0.6, 0.4, 0.24), ss(0.0, 0.5, charA));
  alb = mix(alb, vec3f(0.05, 0.028, 0.016), ss(0.4, 1.0, charA)*0.9);
  //
  let fl = (1.0-ss(0.08, 0.14, C.b)) * ss(0.65, 0.75, A.g) * det;
  alb = mix(alb, select(vec3f(0.07, 0.04, 0.02), vec3f(0.4, 0.06, 0.02), B.g > 0.5), fl*0.6);

  let tn = u.k4.rgb*u.k19.x;
  let gap = fs_gap(i, n0);
  s.alb = max(mix(vec3f(lum(alb)), alb, u.k9.x*0.96), vec3f(0)) * tn * mix(vec3f(1), vec3f(0.5, 0.45, 0.4), sat((1.0-gap)*u.k16.y*1.2));
  s.trans = s.alb*tr*(1.0-charA);
  s.sss = sss*u.k5.x;
  s.n = fs_bump(n0, fr, g*(0.5+u.k5.z));
  s.rough = rough; s.f0 = vec3f(0.025);
  let O = N(vec3f(uv*45.0, z+0.9));
  let wet = sat(ss(0.57, 0.66, O.r*0.6 + A.a*0.4 + sc0*0.06) + (1.0-ss(0.18, 0.3, O.b))*0.8) * (1.0-0.8*charA);
  let graze = mix(0.4, 1.0, ss(0.1, 0.5, sat(dot(n0, v))));
  s.coat = min(1.4, u.k17.x*oil*(0.15 + 1.1*wet)*graze*u.k1.x);
  s.crough = mix(0.22, wetR, wet);
  s.cn = fs_bump(s.n, fr, (O.ra-0.5)*u.k10.w*0.6);
  return s;
}

fn foodMat(s0: S, i: VO, n0: vec3f, v: vec3f, fw: f32, det: f32) -> S {
  if (i.m == 0u) { return fs_noodle(s0, i, n0, v, det); }
  if (i.q.w > 9.5) { return fs_piece(s0, i, n0, v, det); }
  //
  var s = s0;
  let n1 = N(vec3f(i.uv*60.0, i.q.z*7.0));
  s.alb = mix(i.c.rgb, i.c.rgb*vec3f(0.8, 0.55, 0.3), 0.4)*(0.8+0.4*n1.r);
  s.alb = mix(s.alb, vec3f(0.05, 0.03, 0.02), sat((i.c.a + (n1.a-0.5)*0.5 - 0.5)*3.0)*0.6*u.k0.y);
  s.rough = 0.5; s.f0 = vec3f(0.03); s.sss = vec3f(0.3, 0.3, 0.15)*u.k5.x; s.trans = s.alb*0.3;
  s.coat = 0.15*u.k1.x; s.crough = 0.15; s.cn = n0;
  return s;
}
//
fn foodGlint(s: S, i: VO, rc: vec3f, cnv: f32, occ: f32) -> vec3f {
  let w = ss(0.15, 0.5, s.coat) * (1.0-ss(0.1, 0.16, s.crough));
  if (w <= 0.0 || u.k13.x <= 0.0) { return vec3f(0); }
  let sky = ss(0.1, 0.6, rc.y) * ss(0.62, 0.69, N(rc*1.8+0.3).r) + ss(0.94, 0.98, dot(rc, normalize(vec3f(-0.55, 0.8, 0.25))));
  let k = select(0.04+0.3*pow(1.0-cnv, 5.0), 0.25+0.6*pow(1.0-cnv, 5.0), i.m == 0u);
  return vec3f(1.0, 0.9, 0.75)*sky*u.k13.x*u.k17.w*w*k*occ;
}
`;
