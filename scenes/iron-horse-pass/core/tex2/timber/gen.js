//
import { SX, SY, BD, BW, T0, ASP } from './layout.js';
import * as G from '../../../parts/works/span-wood-map.js';
import { S0, HLAYER } from '../../../parts/works/chasm-bridge-data.js';
const f = (v) => (Number.isInteger(v) ? v + '.' : String(v));
export const MAXT = 4096,
  MAXJ = 512;
const TX = Math.ceil(BW / 8);

export const GEN = /* wgsl */ `
struct Part { o: vec4f, x: vec4f, y: vec4f, c: vec4f, m: vec4u, n: vec4u, f: vec4f, g: vec4f };
struct GU { ah: f32, s0: f32, s1: f32, s2: f32 };
struct Tx { h: f32, a: u32, b: u32, c: u32 };
@group(0) @binding(0) var<uniform> U: GU;
@group(0) @binding(1) var<storage, read> J: array<u32>;
@group(0) @binding(2) var<storage, read> PT: array<Part>;
@group(0) @binding(3) var AT: texture_2d<f32>;
@group(0) @binding(4) var SM: sampler;
@group(0) @binding(5) var<storage, read_write> SC: array<Tx>;
@group(0) @binding(6) var OUT: texture_storage_2d_array<rgba8unorm, write>;

fn hu(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn h1(a: i32, s: u32) -> f32 { return f32(hu((bitcast<u32>(a) * 0x9E3779B1u) ^ hu(s)) >> 8u) / 16777216.; }
fn h2(a: vec2i, s: u32) -> f32 { return f32(hu((bitcast<u32>(a.x) * 0x9E3779B1u) ^ (bitcast<u32>(a.y) * 0x85EBCA77u) ^ hu(s)) >> 8u) / 16777216.; }
fn n1(x: f32, s: u32) -> f32 { let i = floor(x); let t = x - i; let k = i32(i); return mix(h1(k, s), h1(k + 1, s), t * t * (3. - 2. * t)); }
fn n2(p: vec2f, s: u32) -> f32 { let i = floor(p); let t = p - i; let k = vec2i(i); let w = t * t * (3. - 2. * t);
  return mix(mix(h2(k, s), h2(k + vec2i(1, 0), s), w.x), mix(h2(k + vec2i(0, 1), s), h2(k + vec2i(1, 1), s), w.x), w.y); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return t * t * (3. - 2. * t); }
// box-filtered coverage of a band of half width w
fn band(d: f32, w: f32, ft: f32) -> f32 { let h = max(ft * .5, 1e-5); return saturate((min(d + h, w) - max(d - h, -w)) / (2. * h)); }
fn vis(sz: f32, ft: f32) -> f32 { return ss(1.5, 4., sz / ft); }
fn at(p: vec2f) -> vec4f { return textureSampleLevel(AT, SM, p / vec2f(1024., U.ah), 0.); }

struct Mem { L: f32, hw: f32, hd: f32, sd: u32, ms: u32, face: u32, kind: i32, wear: f32, age: f32, grown: f32, repair: f32,
  gd: vec2f, vert: f32, up: f32, under: f32, lt: vec3f, carved: f32, fed: f32, run: f32, damp: f32, soot: f32, grow: f32, M: vec4f, np: f32, lam: bool, open0: f32, open1: f32, ax: vec3f, td: vec3f, S: Part, tx: vec2f, lvft: f32 };

fn member(j: vec4u, x: f32) -> Mem {
  var m: Mem; let P = PT[j.x]; let S = PT[u32(P.g.y) - 2u]; m.S = S;
  let face = j.y & 15u; let l = f32(j.y >> 4u);
  m.face = face; m.tx = vec2f(${f(T0 * ASP)}, ${f(T0)}) * exp2(l); m.lvft = m.tx.y;
  let ax = P.x.xyz; let ay = P.y.xyz; let az = cross(ax, ay);
  let odd = (face & 1u) == 1u;
  m.L = P.o.w; m.hw = select(P.y.w, P.x.w, odd); m.hd = select(P.x.w, P.y.w, odd);
  m.ax = ax; m.td = select(az, ay, odd);
  let N = select(ay, az, odd) * select(1., -1., face >= 2u);
  m.ms = hu((P.n.y >> 16u) * 31u + u32(S.y.x)); m.sd = hu(m.ms + face * 7919u);
  m.kind = i32(S.o.x) - 10; m.lam = m.kind == 3;
  let fl = u32(S.y.w); let nRow = fl >> 8u; let mi = u32(S.y.x + .5); let base = u32(S.o.w);
  m.open0 = f32(fl & 1u); m.open1 = f32((fl >> 1u) & 1u);
  let row = i32(base + ${S0}u + nRow * 5u + mi / 512u); let col = i32((mi % 512u) * 2u);
  let t0 = textureLoad(AT, vec2i(col, row), 0); let t1 = textureLoad(AT, vec2i(col + 1, row), 0);
  let sp = t1.w * 4.; let gen = floor(sp + .02);
  m.grown = select(1., 1. - exp(-t0.x * 6.), gen > .5);
  m.wear = t0.y; m.age = S.c.w; m.repair = t1.y; m.soot = t0.w; m.grow = t1.x; m.damp = t0.z;
  let mr = f32(mi / 64u); let cx = f32(mi % 64u) * 16. + clamp(x / m.L * 16., .5, 15.5);
  m.M = at(vec2f(cx, f32(base) + ${f(S0)} + mr * 4. + f32(face) + .5));
  let C = at(vec2f(cx, f32(base) + ${f(S0)} + f32(nRow) * 4. + mr + .5));
  m.carved = step(.48, C.w); m.fed = (C.w - .5 * m.carved) * 2.2; m.run = C.z;
  let g2 = vec2f(-ax.y, -m.td.y); let gl = length(g2); m.gd = g2 / max(gl, 1e-3); m.vert = ss(.3, .7, gl);
  m.up = ss(.3, .9, N.y); m.under = ss(.3, .9, -N.y);
  let Ld = vec3f(U.s0, U.s1, U.s2); m.lt = vec3f(dot(Ld, ax), dot(Ld, m.td), dot(Ld, N));
  let np0 = select(S.o.z, S.o.y, odd); m.np = select(np0, max(np0, ceil(2. * m.hw / .8)), 2. * m.hw / np0 > .9 && m.kind != 4);
  // the fine weathering of the close stretch
  let hb = (P.m.y >> 8u) & 65535u;
  let e = f32(base) + ${f(S0)} + f32(nRow) * 5. + ceil(f32(nRow) / 8.) + select(0., ${f(2 * HLAYER)}, hb > 0u);
  let s = S.g.y + S.g.z * x + S.g.w; let d = S.g.x - ax.y * x;
  let fu = (s - (${f(G.FS0)})) / ${f(G.FSL)};
  if (fu > 0. && fu < ${f(G.FT)} && d < ${f(G.FDL)} && sp - gen < .3) {
    let t = floor(fu);
    let Fm = at(vec2f(clamp((fu - t) * ${f(G.FW)}, .5, ${f(G.FW - 0.5)}), e + ${f(G.GF)} + t * ${f(G.FH)} + clamp((d - ${f(G.FD0)}) / ${f(G.FDL)} * ${f(G.FH)}, .5, ${f(G.FH - 0.5)})));
    m.run = max(m.run * .5, ss(.3, .6, Fm.x) * Fm.z); m.damp = mix(m.damp, Fm.y, .6); m.grow = max(m.grow * .6, Fm.w);
  }
  return m;
}

struct D { h: f32, tone: f32, cav: f32, fld: f32 };

fn r4(a: i32, s: u32) -> vec4f { return unpack4x8unorm(hu((bitcast<u32>(a) * 0x9E3779B1u) ^ hu(s))); }
fn r4b(a: vec2i, s: u32) -> vec4f { return unpack4x8unorm(hu((bitcast<u32>(a.x) * 0x9E3779B1u) ^ (bitcast<u32>(a.y) * 0x85EBCA77u) ^ hu(s))); }

// Accumulated checks: coverage, lit lip, shaded lip, damp halo, depth.
struct Ck { cv: f32, lit: f32, dim: f32, halo: f32, dep: f32 };
// One cross-section of a check. d: signed distance from its centre, w: half width, k: strength.
fn cut(C: ptr<function, Ck>, d: f32, w: f32, k: f32, dep: f32, ly: f32, ft: f32) {
  if (w <= 1e-5) { return; }
  let ww = max(w, min(ft * .6, w * 2.5));
  let ad = abs(d);
  // a soft-shouldered profile, so slanted edges stay smooth between texels
  let aa = ft * 1.1;
  let cv = (1. - ss(ww - aa, ww + aa, ad)) * min(1., ww / aa * .9 + .1) * saturate(w / ww * 2.2);
  let lw = max(w * 1.3 + .003, ft * 1.5);
  // the wall facing the light catches it just inside and along the lip
  let side = -sign(d) * ly;
  let lip = (1. - ss(ww * .7, ww + lw, ad)) * ss(ww * .3, ww * 1., ad) * k;
  (*C).cv = max((*C).cv, cv * k);
  (*C).lit = max((*C).lit, lip * (.35 + .65 * saturate(side)));
  (*C).dim = max((*C).dim, lip * saturate(-side));
  (*C).halo = max((*C).halo, (1. - ss(w, w * 3. + .02, ad)) * k * saturate(w / .004));
  (*C).dep = max((*C).dep, (1. - ss(w * .2, w + lw * .8, ad)) * dep * k);
}

// A check dies out before it reaches a knot. kd: offset from the knot's centre, dy: offset of the check's line from it.
fn stopAt(kd: vec2f, dy: f32, kr: f32, on: f32) -> f32 {
  let hit = 1. - ss(kr * 1.1, kr * 1.9, abs(dy));
  let gap = ss(kr * 1.3, kr * 1.3 + .14, abs(kd.x));
  return 1. - on * hit * (1. - gap);
}

// Path of a split: straight runs joined by short angular jogs. u in metres along it.
fn path(u: f32, seg: f32, amp: f32, s: u32) -> f32 {
  let x = u / seg; let i = floor(x); let t = x - i; let k = i32(i);
  // each step carries on the same way, so the split never zigzags
  let dr = select(-1., 1., h1(0, s + 3u) > .5);
  let a = (i + .5 * h1(k, s)) * dr; let b = (i + 1. + .5 * h1(k + 1, s)) * dr;
  let j = .3 + .3 * h1(k, s + 1u);
  return (mix(a, b, ss(j - .1, j + .4, t)) - 1.5 * dr) * amp * .4;
}

// Strands of fibre: tapered lenses in staggered rows. Returns a signed value.
fn strands(p: vec2f, cl: f32, cw: f32, s: u32, ft: f32) -> f32 {
  let v = vis(cw * 1.6, ft); if (v <= 0.) { return 0.; }
  var acc = 0.;
  for (var k = 0u; k < 2u; k++) {
    let yy = p.y / cw + f32(k) * .5; let row = floor(yy); let xx = p.x / cl + h1(i32(row), s + k * 7u) * 9.;
    let a = h2(vec2i(i32(floor(xx)), i32(row)), s + 1u + k * 7u);
    let tx = 1. - abs(fract(xx) * 2. - 1.); let ty = abs(fract(yy) - .5) * 2.;
    let wdt = sqrt(tx);
    acc += (a - .5) * 2. * saturate((wdt - ty) * clamp(cw / ft, 2., 8.)) * ss(0., .2, tx);
  }
  return acc * v;
}

// Where along a stick the weather has bitten hardest; calm stretches lie between.
fn zoneAt(x: f32, s: u32) -> f32 { return ss(.4, .68, n1(x * .9 + 11., s + 10u) * .7 + n1(x * 2.6, s + 11u) * .3); }

fn detail(m: Mem, q: vec2f) -> D {
  var o: D; o.tone = 1.;
  let ft = m.tx.y; let ftx = m.tx.x;
  let pw = 2. * m.hw / m.np; let pu = clamp((q.y + m.hw) / pw, 0., m.np - .001); let pi = floor(pu);
  let hw = pw * .5; let y = (pu - pi - .5) * pw; let x = q.x;
  let s = hu(m.sd + u32(pi) * 101u);
  let R = unpack4x8unorm(hu(s + 1u)); let R2 = unpack4x8unorm(hu(s + 2u));
  let gx = select(x, x + m.S.y.z, m.lam);
  let expo = saturate(.4 + .7 * m.M.y - .3 * m.under + .2 * m.up);
  let old = (.5 + .5 * m.grown) * (.6 + .4 * m.wear) * (1. - .4 * m.repair);
  let zone = zoneAt(gx, s);
  let eD = max(min(x, m.L - x), 0.);
  let endZ = select(1. - ss(.0, .4 + .6 * R.y, eD), 0., m.lam);
  let dmg = saturate((.3 + .7 * max(zone, endZ * .8)) * (.6 + .5 * old) * (.75 + .4 * expo));
  var lightY = clamp(m.lt.y * 2.5 + m.td.y * 1.2, -1., 1.);
  lightY = select(-1., 1., lightY >= 0.) * max(abs(lightY), .6);
  var lightX = clamp(m.lt.x * 2.5 + m.ax.y * 1.2, -1., 1.);
  lightX = select(-1., 1., lightX >= 0.) * max(abs(lightX), .6);
  let heavy = ss(.05, .15, hw);
  // each member ages its own way: checked, figured, hewn or torn
  let CH = unpack4x8unorm(hu(m.ms + 500u));
  let chK = .6 + 1. * CH.x; let figK = .6 + .8 * CH.y; let tornK = .3 + 1.4 * CH.z;
  let farK = ss(.004, .014, m.lvft);
  // structure sized for the film's own distance; up close it stays as a quieter ground under the fine detail
  let midK = mix(.3, 1., ss(.002, .01, m.lvft));

  // knots: the grain swells around them
  var p = vec2f(gx, y); var knot = 0.; var kring = 0.; var kinf = 0.; var kbump = 0.; var kr0 = 0.;
  var kd = vec2f(9.); var krad = .03; var kstop = 0.; var kseed = 0.;
  let kc = 1. + .6 * R2.z; let kx = (gx / kc) + R.z; let kid = i32(floor(kx));
  let K = r4(kid, s + 20u);
  if (K.x < .85 && hw > .04) {
    let kr = min(.022 + .026 * K.w, hw * .32);
    let c = vec2f((f32(kid) + .4 + .2 * K.y - R.z) * kc, (K.z - .5) * hw * 1.1);
    let d = vec2f(gx, y) - c;
    let cx_ = c.x - (gx - x);
    let inside = select(ss(.1, .3, min(cx_, m.L - cx_)), 1., m.lam);
    if (inside > 0.) {
    // every influence dies out before the next knot's stretch begins
    let reach = .4 * kc;
    let win = 1. - ss(reach * .45, reach, abs(d.x));
    let e = vec2f(d.x / min(kr * 8., .2), d.y / (kr * 3.2));
    kinf = exp(-dot(e, e)) * win;
    // flow around an obstacle
    let e2 = vec2f(d.x / min(kr * 6., .16), d.y / (kr * 2.4));
    let push = kr * 1.8 * exp(-dot(e2, e2) * .5) * win;
    p.y -= d.y / sqrt(d.y * d.y + kr * kr * 1.2) * push * inside;
    kbump = kinf;
    let de = vec2f(d.x / (1.15 + .5 * K.z), d.y);
    let rr = length(de) * (1. + .16 * (n2(de / kr * 1.5 + 5., s + 25u) - .5));
    let kv = vis(kr * 3., ft);
    knot = (1. - ss(kr * .92 - ft * .6, kr + ft * .6, rr)) * kv;
    kr0 = rr / kr;
    kd = d; krad = kr; kstop = inside; kseed = K.y * 6.28;
    let ang = atan2(de.y, de.x);
    // the gap where the knot has shrunk from the wood around it
    kring = band(rr - kr * 1.02, max(.0012, kr * .05), ft * 1.3) * kv * .8 * (.3 + .7 * ss(-.6, .6, sin(ang + K.y * 6.)));
    // one drying split across the heart of the knot, widest at its centre
    let ca = vec2f(cos(kseed), sin(kseed));
    let sa = dot(de, ca); let sd_ = dot(de, vec2f(-ca.y, ca.x)) + .06 * kr * sin(sa / kr * 4. + kseed);
    let sl_ = kr * (.55 + .35 * K.w);
    let sw = kr * .045 * saturate(1. - abs(sa) / sl_);
    kring = max(kring, band(sd_, sw, ft * 1.5) * knot * .75);
    kinf *= inside; kbump *= inside; knot *= inside; kring *= inside;
    }
  }

  // growth rings of the log cut by the face. The pith dives and rises along the stick, so flat-sawn
  // faces show nested cathedral arches; knots lift the rings around them.
  let rp = .016 + .014 * R.x;
  let fls = R.w < .9;
  let py = (R.y - .5) * hw * .9 + (n1(gx * .45, s + 30u) - .5) * hw * .6;
  let dive = (n1(gx * 1.3, s + 31u) - .5) * .4 + (n1(gx * 2.4, s + 35u) - .5) * .04;
  let pz = select(.35 + .3 * R2.x, max(.07 + .05 * R2.x + dive * .8, .03), fls) - kbump * .02;
  let wob = (n2(vec2f(p.x * 1.2, p.y * 8.), s + 32u) - .5) * .008 + (n2(vec2f(p.x * 5., p.y * 30.), s + 33u) - .5) * .0015 * vis(.01, ft);
  let dy = select(p.y + select(-.4, .4, R.y > .5), p.y - py, fls);
  let az_ = sqrt(pz * pz + .0004);
  let rad = length(vec2f(dy, az_)) + wob;
  let ph = rad / rp + n1(rad * 18., s + 34u) * 1.2;
  let grad = max(abs(dy) / max(rad, 1e-3), .15) / rp;
  let ero = (.55 + .6 * dmg + .3 * kinf) * figK;
  var sc = 1.;
  for (var k = 0; k < 2; k++) {
    let g = grad / sc; let v = ss(1.8, 4., 1. / g / ft);
    if (v > 0.) {
      let f_ = ph / sc; let ri = i32(floor(f_)); let fr = fract(f_);
      let aa = clamp(ft * g * .9, .02, .3);
      let rr = r4(ri, s + 36u + u32(k));
      let e0 = .5 + .2 * rr.x;
      let e1 = min(.93, 1. - aa);
      let lw = ss(e0 - aa, e0 + aa + .04, fr) * (1. - ss(e1 - aa, e1 + aa, fr));
      let mean = e1 - .04 - e0;
      let brk = .35 + 1.1 * n1(p.x * 3. + rr.z * 50., s + 38u);
      let val = (lw - mean) * v * min((.3 + 1.2 * rr.y) * ero * brk, 1.4) * mix(.55, 1., ss(.15, .5, grad * rp));
      o.tone -= val * select(.95, .6 * (1. - .7 * ss(1.8, 4., 1. / grad / ft)), k == 1);
      o.h += val * select(.0025, .003 * (1. - .7 * ss(1.8, 4., 1. / grad / ft)), k == 1);
    }
    sc = 3.;
  }

  // fibres: fine ones show only up close
  let f1 = strands(p, .045, .0025, s + 40u, ft);
  let f2 = strands(p + 3.1, .14, .005, s + 44u, ft);
  let f3 = strands(p + 7.7, .5, .03, s + 48u, ft);
  o.tone += (f1 * .3 + f2 * .24) * (.6 + .8 * dmg) + f3 * .14 * (.5 + .8 * dmg);
  o.h += (f1 * .0008 + f2 * .0012) * (.6 + .7 * dmg);

  // peeled flakes in the worn zones
  {
    let cw = .035; let cl = .5;
    let v = vis(cw * .8, ft);
    if (v > 0.) {
      let yy = (p.y + .37) / cw; let row = floor(yy);
      let off = h1(i32(row), s + 150u) * 5.; let xx = p.x / cl + off;
      let Q = r4b(vec2i(i32(floor(xx)), i32(row)), s + 151u);
      let zc = zoneAt((floor(xx) + .5 - off) * cl, s);
      if (Q.x < (.08 + .4 * zc) * (.5 + .6 * old) * tornK) {
        let len = .35 + .6 * Q.y; let t = (fract(xx) - (1. - len) * Q.z) / len;
        let tt = t + (n1(p.y / (cw * .3), s + 155u) - .5) * .2 * vis(cw * .4, ft);
        if (tt > 0. && tt < 1.) {
          let prof = pow(saturate(min(tt, 1. - tt) * 2.5), 1.);
          let w = cw * (.2 + .22 * Q.w) * prof;
          let d = (fract(yy) - .5) * cw;
          let fl = band(d, w, ft * 1.6) * v;
          let rim = band(d + sign(lightY) * w, max(.002, ft * .5), ft * 1.6) * v * prof;
          o.tone += fl * .24 - rim * .25;
          o.h -= fl * .0025;
        }
      }
    }
  }
  // lifted slivers
  {
    let cw = .016; let cl = .4; let yy = floor(p.y / cw); let off = h1(i32(yy), s + 50u) * 5.; let xx = p.x / cl + off;
    let Q = r4b(vec2i(i32(floor(xx)), i32(yy)), s + 51u);
    let v = vis(cw, ft);
    if (Q.x < .4 && v > 0. && Q.x < (.06 + .22 * zoneAt((floor(xx) + .5 - off) * cl, s)) * tornK) {
      let u = fract(xx) / (.3 + .65 * Q.y);
      if (u < 1.) {
        let w = cw * .3 * (1. - u * .85);
        let d = (fract(p.y / cw) - .5) * cw; let cv = band(d, w, ft) * v * ss(0., .2, u);
        o.h += cv * .004 * u * (1. - ss(.8, 1., u)); o.tone += cv * (.15 + .35 * u);
        o.cav = max(o.cav, band(d + sign(lightY) * (w + .0012), .0012, ft) * u * .6 * v);
      }
    }
  }

  // adze scallops: runs of shallow dishes across the grain, each ending in a curved bite
  let MR = unpack4x8unorm(hu(m.ms + 77u));
  if (MR.x < select(.55, .3, m.kind == 1 || m.kind == 4) && !m.lam) {
    let pitch = .2 + .12 * MR.y;
    let v = vis(pitch * .5, ftx);
    let dir = select(-1., 1., MR.z > .5);
    let u0 = (gx * dir + y * (R2.z - .5) * .6) / pitch;
    let u = u0 + (n1(u0 * .4, s + 61u) - .5) * .8;
    let ui = floor(u);
    let F_ = r4(i32(ui), s + 62u);
    let run = ss(.25, .5, n1(ui * pitch * dir * .8, s + 63u));
    let amp = (.6 + .6 * F_.x) * run * v;
    if (amp > 0.) {
      let yc = (F_.y - .5) * hw * .8; let yr = max(hw * (.8 + .6 * F_.z), .08);
      let vy = (y - yc) / yr;
      let side = 1. - ss(.45, 1., abs(vy));
      let t = (u - ui - .2 * min(vy * vy, 1.) - .05) / .7;
      if (t > 0. && t < 1.) {
        let edge = clamp(ftx / pitch * 3., .22, .4);
        let bite = ss(0., edge, t);
        let k = side * amp * bite;
        // a scoop: steep where the blade entered, running out shallow
        let prof = 1. - ss(.2, 1., t);
        o.h -= k * prof * .009;
        let L_ = lightX * dir;
        let wall = 1. - ss(.1, .5, t);
        let rag = .6 + .8 * n1(y * 50., s + 64u);
        o.tone += ((-wall * .8 + .5 * ss(.3, .6, t)) * L_ * .26 - .03) * k * (1. - ss(.6, 1., t)) * rag;
      }
    }
  }

  // ---- structure that reads from across the gorge ----
  let far_ = ss(.003, .012, m.lvft);
  let steep = ss(.4, .8, abs(m.ax.y));
  // level timbers are often seen end-on, so their structure runs longer
  let zl = mix(2.4, 1.3, steep) * (.8 + .4 * R2.x);
  // the fine striping steps back a little at this distance
  o.tone = mix(o.tone, 1. + (o.tone - 1.) * .6, far_);
  let zamp = (.8 + .4 * CH.w) * midK;
  // weathering zones: one bleached stretch per length of stick, its ends drawn out in long tongues along the fibres
  {
    let off = R2.y * 7.; let xx = gx / zl + off; let zi = i32(floor(xx));
    let Z = r4(zi, s + 302u);
    let len = .45 + .3 * Z.y; let t = (fract(xx) - .1 - (.8 - len) * Z.z) / len;
    let tongue = (n1(p.y / max(hw * .45, .05) + Z.w * 20., s + 300u) - .5) * .5;
    let tt = t + tongue * (t - .5) * 1.2;
    let prof = ss(0., .18, tt) * (1. - ss(.82, 1., tt)) * ss(0., .05, fract(xx)) * (1. - ss(.95, 1., fract(xx)));
    let yc = (Z.w - .5) * hw * .6;
    let w = hw * (.55 + .5 * Z.x) * (.6 + .4 * prof);
    let body = (1. - ss(w * .7, w + ft, abs(p.y - yc))) * prof;
    let sgn = select(-.8, 1.2, fract(Z.x * 7.3 + Z.w * 3.1) > .35);
    o.tone += sgn * (body - .3) * .5 * zamp;
  }
  // the ends of a stick weather darker
  let ends = select(1. - ss(.05, .5 + .6 * R.y, eD + (n1(p.y * 8., s + 301u) - .5) * .4), 0., m.lam);
  o.tone += (.07 - ends * .4) * zamp * select(1., 0., m.lam);
  // broad figure: long nested arches of grouped rings, two or three across a face
  {
    let bp = clamp(hw * .8, .11, .24);
    let fpy = (R.y - .5) * hw * .7 + (n1(gx * .2, s + 307u) - .5) * hw * .6;
    let fpz = .1 + .3 * n1(gx / (zl * 1.6), s + 308u);
    let fdy = p.y - fpy;
    let frad = length(vec2f(fdy, fpz));
    let bph = frad / bp;
    let bg = max(abs(fdy) / frad, .4) / bp;
    let bv = ss(3., 6., 1. / bg / ft);
    let bi = i32(floor(bph)); let bf = fract(bph);
    let B_ = r4(bi, s + 305u);
    let aa = clamp(ft * bg * 1.2, .07, .25);
    let band_ = ss(.55 - aa, .55 + aa, bf) * (1. - ss(.85 - aa, .85 + aa, bf));
    let run_ = ss(.35, .6, n1(p.x / (zl * 1.3) + B_.z * 40., s + 306u));
    let val = (band_ - .3) * bv * run_ * (.8 + .4 * B_.y) * figK;
    o.tone -= val * .7 * midK;
    o.h += val * .004 * midK;
  }

  // checks
  var C: Ck; C.cv = 0.; C.lit = 0.; C.dim = 0.; C.halo = 0.; C.dep = 0.;
  let ck = select(1., .8, m.lam) * chK;
  let wk = 1. + .5 * farK;
  let cy = y;
  // one or two dominant checks per stick: long, straight, stepped, sometimes forked
  if (hw > .035) {
    for (var j = 0u; j < 2u; j++) {
      let cl = select(1.1 + 1. * R.z, .8 + .6 * R.x, j == 1u);
      let off = R2.y * 4. + f32(j) * 1.7;
      let xx = gx / cl + off; let ci = i32(floor(xx));
      let hh = hu(bitcast<u32>(ci) * 3571u + s + 180u + j * 50u); let E = unpack4x8unorm(hh); let E2 = unpack4x8unorm(hu(hh + 9u));
      let odds = select(.9, .5, j == 1u) * ck;
      if (E.x > odds) { continue; }
      let len = select(.65 + .33 * E.y, .4 + .45 * E.y, j == 1u); let t = (fract(xx) - (1. - len) * E.z) / len;
      if (t <= 0. || t >= 1.) { continue; }
      let L = len * cl; let u = t * L;
      let pk = .3 + .4 * E2.x;
      let prof = pow(saturate(min(t / pk, (1. - t) / (1. - pk))), .8) * select(ss(.0, .25, eD), 1., m.lam);
      let lane = select((E.w - .5) * .7, select(-1., 1., E.w > .5) * (.35 + .3 * E2.y), j == 1u) * hw;
      let lean = (E2.z - .5) * .25 * hw;
      let y0 = lane + lean * (t - .5) + path(u, .4 + .3 * E2.w, min(.025, hw * .2), hh + 1u) + (n1(u * 25., hh + 5u) - .5) * .0012 * vis(.01, ft);
      let w0 = min(select(.007 + .005 * heavy, .0045 + .003 * heavy, j == 1u) * (.75 + .5 * E2.w) * wk, hw * .11);
      // further off the leading checks are held open a little, then give way to the long one below
      let hold = select(min(max(w0 * prof, ft * .85 * sqrt(prof)), hw * .16), w0 * prof, j == 1u);
      let stop = stopAt(kd, kd.y + (y0 - y), krad, kstop);
      let w = mix(w0 * prof, hold, farK) * (.85 + .3 * n1(u * 4., hh + 3u)) * stop * (1. - select(.7, 1., j == 1u) * farK);
      var d = cy - y0;
      cut(&C, d, w, 1., .012, lightY, ft);
      // a fork leaving at a sharp angle and then running parallel
      if (fract(E2.x * 7.1) < .45) {
        let tf = .3 + .35 * fract(E2.y * 5.3); let fd = select(-1., 1., tf < .5);
        let fl = min(.25 + .35 * fract(E2.z * 3.7), select(tf, 1. - tf, fd > 0.));
        let ft_ = (t - tf) * fd / fl;
        if (ft_ > 0. && ft_ < 1.) {
          let fu = ft_ * fl * L;
          let sg = select(-1., 1., lane < 0.);
          let spread = min(fu * .08, min(.018 + .015 * E.y, hw * .25));
          let fw = min(w0 * .6 * pow(1. - ft_, .8), w * 1.2 + .002 * stop) * ss(0., .1, ft_) * (.85 + .3 * n1(fu * 8., hh + 7u)) * (1. - farK);
          cut(&C, d - sg * spread, fw, 1., .008, lightY, ft);
        }
      }
    }
  }
  // from afar, one long open check on the heavier sticks, held wide enough to read
  if (far_ > 0. && hw > .06) {
    let cl = (1.8 + 1.4 * R.x) * mix(1.6, 1., steep); let off = R2.w * 5.;
    let xx = gx / cl + off; let ci = i32(floor(xx));
    let hh = hu(bitcast<u32>(ci) * 4513u + s + 340u); let E = unpack4x8unorm(hh);
    if (E.x < .85 * min(ck, 1.1)) {
      let len = .55 + .4 * E.y; let t = (fract(xx) - (1. - len) * E.z) / len;
      if (t > 0. && t < 1.) {
        let u = t * len * cl;
        let pk = .3 + .4 * E.w;
        let prof = pow(saturate(min(t / pk, (1. - t) / (1. - pk)) * 1.6), .7) * select(ss(.0, .3, eD), 1., m.lam);
        let y0 = (E.z - .5) * .7 * hw + path(u, 1.2, min(.04, hw * .2), hh + 1u);
        let w = min(max(.022, ft * 1.4), hw * .22) * prof * stopAt(kd, kd.y + (y0 - y), krad, kstop);
        cut(&C, cy - y0, w, far_, .02, lightY, ft);
      }
    }
  }
  // clusters of short checks in the worn zones and near the ends
  {
    let cl = .7; let off = R2.w * 3.; let xx = gx / cl + off; let ci = i32(floor(xx));
    let hh = hu(bitcast<u32>(ci) * 7919u + s + 80u); let E = unpack4x8unorm(hh);
    let cx = (f32(ci) + .5 - off) * cl;
    let ce = select(1. - ss(.2, .9, min(cx, m.L - cx)), 0., m.lam);
    let zc = max(zoneAt(cx, s), ce);
    if (E.x < (.3 + .7 * zc) * ck * (.6 + .5 * old) && ft < .008) {
      let fade = 1. - ss(.003, .008, ft);
      let yc = (E.y - .5) * hw * 1.1; let sp = min(hw * .6, .03 + .04 * E.z);
      for (var i = 0u; i < 7u; i++) {
        let h2_ = hu(hh + i * 13u + 1u); let Q = unpack4x8unorm(h2_);
        let len = .1 + .25 * Q.x; let c0 = .26 + .48 * Q.y;
        let u = (fract(xx) - c0) * cl; let t = u / len + .5;
        if (t <= 0. || t >= 1.) { continue; }
        let yi = yc + (Q.z - .5) * 2. * sp + (Q.w - .5) * .012 * t + path(u + .1, .12, .006, h2_);
        let w = (.0025 + .0035 * Q.w * (.5 + .5 * heavy)) * pow(sin(3.1416 * t), .8) * stopAt(kd, kd.y + (yi - y), krad, kstop);
        cut(&C, cy - yi, w, .9 * fade, .004, lightY, ft);
      }
    }
  }
  // hairline checks, only up close
  if (ft < .003) {
    let cw = .018; let cl = .16; let row = floor(cy / cw); let off = h1(i32(row), s + 90u) * 7.; let xx = gx / cl + off;
    let Q = r4b(vec2i(i32(floor(xx)), i32(row)), s + 91u);
    if (Q.x < .3) {
      let zc = zoneAt((floor(xx) + .5 - off) * cl, s);
      if (Q.x < .3 * zc) {
        let len = .4 + .5 * Q.y; let t = (fract(xx) - (1. - len) * Q.z) / len;
        if (t > 0. && t < 1.) { cut(&C, (fract(cy / cw) - .3 - .4 * Q.w) * cw + (t - .5) * .003 * (Q.x * 3. - .5), .0009 * pow(sin(3.1416 * t), 1.5) * stopAt(kd, kd.y, krad, kstop), .55 * (1. - ss(.0015, .003, ft)), .0012, lightY, ft); }
      }
    }
  }
  // splits running in from the ends
  if (!m.lam && eD < 1.1) {
    let es = s + select(100u, 110u, x > m.L * .5);
    for (var i = 0u; i < 3u; i++) {
      let E = unpack4x8unorm(hu(es + i * 7u)); if (E.x > .15 + .35 * old) { continue; }
      let len = (.2 + .8 * E.y) * (.6 + .5 * heavy); let t = eD / len; if (t >= 1.) { continue; }
      let y0 = ((f32(i) + .2 + .6 * E.z) / 3. - .5) * hw * 1.6 + path(eD, .2, .012, es + i);
      let w = (.004 + .006 * heavy) * (.6 + .6 * E.w) * pow(1. - t, 1.1) * (.85 + .3 * n1(eD * 10., es + 7u + i)) * min(ck, 1.) * stopAt(kd, kd.y + (y0 - y), krad, kstop) * (1. - .8 * farK);
      cut(&C, y - y0, w, 1., .01, lightY, ft);
    }
  }
  o.cav = max(o.cav, C.cv);
  o.h -= C.dep;
  o.tone *= 1. - .1 * C.halo;
  o.tone += (.6 + .3 * far_) * C.lit * (1. - C.cv) - .25 * C.dim * (1. - C.cv);
  // the knot: hard, darker wood with its own tight rings, standing a little proud of the worn face
  if (knot > 0.) {
    let nr = 3.; let rv = ss(1.8, 3.5, krad / nr / ft);
    let ph_ = kr0 * nr + .4 * n2(kd / krad * 1.2 + kseed, s + 26u);
    let ring = .5 - .5 * cos(6.2832 * ph_);
    let heart = 1. - ss(.05, .3, kr0);
    let kt = .62 - .4 * (ring - .5) * rv - .14 * heart - .1 * ss(.6, 1., kr0);
    o.tone = mix(o.tone, kt, knot);
    let dome = sqrt(saturate(1. - kr0 * kr0));
    o.h = mix(o.h, .008 * dome + .0008 * ring * rv, knot);
    // shade on the side turned from the light, a sheen on the side facing it
    let kn = kd / max(krad * vec2f(1.4, 1.), vec2f(1e-3));
    let face_ = clamp(dot(kn, vec2f(lightX, lightY) * .7), -1., 1.);
    o.tone += knot * .24 * face_;
  }
  o.cav = max(o.cav, kring * .85);
  o.h -= kring * .004;
  o.tone *= 1. - .1 * kinf * (1. - knot);
  // splintered arrises
  let edge = m.hw - abs(q.y);
  if (edge < .06) {
    let es2 = hu(m.ms + m.face * 3u + select(0u, 17u, q.y > 0.));
    let cl = .6; let xx = gx / cl + h1(0, es2) * 3.;
    let E = unpack4x8unorm(hu(bitcast<u32>(i32(floor(xx))) * 6151u + es2));
    if (E.x < .45 + .3 * old) {
      let len = .25 + .7 * E.y; let t = (fract(xx) - (1. - len) * E.z) / len;
      if (t > 0. && t < 1.) {
        let tt = select(t, 1. - t, E.w > .5);
        let dep = (.016 + .03 * fract(E.w * 2.)) * min(1., m.hw / .12);
        let v = vis(dep * 2.5, ft);
        let rag = dep * ss(0., .3, tt) * pow(1. - tt, 1.3) * (.85 + .3 * n1(gx * 20., es2 + 6u));
        let cv = saturate((rag - edge) / (ft * 1.5) + .5) * v;
        let inner = saturate(edge / max(rag, 1e-3));
        o.h -= cv * .012 * (1. - inner * .8);
        let fib = (n1(edge * 160. + gx * 3., es2 + 8u) - .5) * vis(.012, ft);
        o.tone = mix(o.tone, 1.25 + .4 * inner + .5 * fib, cv);
        o.cav *= 1. - cv; o.tone *= 1. - .4 * band(edge - rag - .003, .004, ft) * v * ss(.004, .012, rag);
      }
    }
  }

  // worn arris: a ragged pale band along the edge
  if (edge < .05) {
    let es3 = hu(m.ms + m.face * 5u + select(1u, 29u, q.y > 0.));
    let wd = (.006 + .02 * n1(gx * 2.5, es3) + .006 * n1(gx * 12., es3 + 1u)) * min(1., m.hw / .1);
    let cv = saturate((wd - edge) / (ft * 1.5) + .5) * vis(.02, ft);
    o.tone = mix(o.tone, o.tone * 1.2 + .1, cv * .8);
    o.h -= cv * .006 * (1. - saturate(edge / wd));
  }
  // long worn stretches of the arris, wide enough to read from afar
  {
    let es4 = hu(m.ms + m.face * 7u + select(3u, 41u, q.y > 0.));
    let on = ss(.4, .6, n1(gx * .6, es4));
    let wd = min(max(.05 + .06 * n1(gx * 1.5, es4 + 1u), ft * 2.5), m.hw * .45) * on;
    let v = ss(4., 10., m.hw * 2. / ft) * ss(.002, .008, m.lvft);
    let cv = (1. - ss(wd - ft, wd + ft, edge)) * saturate(wd / ft) * v;
    let up_ = sign(q.y) * lightY;
    o.tone += cv * select(-.3, .7, up_ > 0.);
  }
  // runoff: a few distinct fingers, each with a source above it
  let wetK = saturate(.3 + .8 * max(m.run, m.fed * .8) + .4 * m.M.z) * m.grown;
  var stn = 0.;
  let hasJ = (u32(m.S.y.w) & 8u) != 0u;
  if (m.vert > 0. && !m.lam) {
    if (abs(m.gd.x) > .6) {
      // posts and braces: water enters at the head or under a joint and follows the grain down
      let sg = sign(m.gd.x);
      var src = select(x, m.L - x, sg < 0.); var feed = wetK; var sid = 0u;
      if (hasJ) {
        for (var i = 0u; i < 8u; i++) {
          var jw = m.S.m[i & 3u]; if (i >= 4u) { jw = m.S.n[i & 3u]; } if (jw == 0u) { break; }
          if (((jw >> (17u + m.face)) & 17u) == 0u) { continue; }
          let b = (x - f32(jw & 4095u) * .01) * sg - f32((jw >> 12u) & 31u) * .03;
          if (b > 0. && b < src) { src = b; feed = max(wetK, .8); sid = i + 1u; }
        }
      }
      if (src < 2.5) {
        for (var k = 0u; k < 3u; k++) {
          let F_ = r4(i32(sid * 8u + k), s + 130u);
          if (F_.w > .25 + .6 * feed) { continue; }
          let len = (.3 + 1.5 * F_.x * F_.x) * (.5 + feed);
          let t = src / len; if (t >= 1.) { continue; }
          let y0 = ((f32(k) + .2 + .6 * F_.y) / 3. - .5) * hw * 1.7 + (n1(src * 2., s + 131u + k) - .5) * .02;
          let w = min(.012 + .022 * F_.z, hw * .3) * (1. - t * .8) * (.8 + .4 * n1(src * 7., s + 135u + k));
          let d = abs(y - y0) + (f3 + f2) * .004;
          stn = max(stn, (1. - ss(w * .3, w * 1.2 + ft, d)) * (1. - .8 * t) * vis(w * 3., ft));
        }
      }
    } else {
      // level timbers: a drip below each bolt
      let dn = m.hw + q.y * sign(m.gd.y);
      if (hasJ) {
        for (var i = 0u; i < 8u; i++) {
          var jw = m.S.m[i & 3u]; if (i >= 4u) { jw = m.S.n[i & 3u]; } if (jw == 0u) { break; }
          if (((jw >> (17u + m.face)) & 1u) == 0u) { continue; }
          let dx = x - f32(jw & 4095u) * .01; if (abs(dx) > .12) { continue; }
          let jk = (jw >> 25u) & 7u; if (jk == 6u) { continue; }
          let by = m.hw + (f32(jw >> 28u) - 8.) / 7.5 * m.hw * sign(m.gd.y);
          let b = dn - by - .03;
          let F_ = r4(i32(i * 4u), m.sd + 140u);
          let len = .2 + .3 * F_.x; let t = b / len; if (t <= 0. || t >= 1.) { continue; }
          let w = (.014 + .012 * F_.y) * (1. - .8 * t);
          let d = abs(dx - (F_.z - .5) * .02 - (n1(b * 8., m.sd + i) - .5) * .008);
          stn = max(stn, (1. - ss(w * .4, w + ftx * 1.5, d)) * (1. - .7 * t) * ss(0., .15, t) * vis(w * 3., ftx) * .8);
        }
      }
    }
    stn *= m.vert * (.6 + .4 * wetK);
  }
  o.tone *= 1. - .45 * stn * clamp(1. - (f2 + f3) * .5, .6, 1.3);
  // iron streaks: one tapered run below each fastening, broad enough to read from afar
  var fe = 0.;
  if (m.vert > .3 && hasJ && !m.lam) {
    let g = m.gd; let nrm = vec2f(-g.y, g.x);
    for (var i = 0u; i < 8u; i++) {
      var jw = m.S.m[i & 3u]; if (i >= 4u) { jw = m.S.n[i & 3u]; } if (jw == 0u) { break; }
      if (((jw >> (17u + m.face)) & 17u) == 0u) { continue; }
      let jx = f32(jw & 4095u) * .01; if (abs(x - jx) > 3.) { continue; }
      let jh = f32((jw >> 12u) & 31u) * .04; let jk = (jw >> 25u) & 7u;
      let bolt = ((jw >> (17u + m.face)) & 1u) != 0u;
      if (!bolt && jk != 2u) { continue; }
      let F_ = r4(i32(i), m.sd + 320u);
      let off = select(0., (f32(jw >> 28u) - 8.) / 7.5 * m.hw, bolt && jk != 6u);
      let r = vec2f(x - jx, q.y - off);
      let along = abs(g.x) > .6;
      let b = dot(r, g) - select(0., jh, along && (!bolt || jk == 6u));
      let len = select(.3 + .4 * F_.x, .7 + 1.1 * F_.x, along);
      let t = b / len; if (t <= 0. || t >= 1.) { continue; }
      let w0 = max(select(.05 + .03 * F_.y, min(.06 + .05 * F_.y, m.hw * .45), along), ft * 1.5);
      let w = w0 * (1. - .65 * t);
      let side = dot(r, nrm) - select(0., (F_.z - .5) * m.hw * .8, along && !bolt);
      fe = max(fe, (1. - ss(w * .5, w + ft, abs(side))) * (1. - .7 * t) * ss(0., .08, t));
    }
    fe *= m.vert * ss(.002, .008, m.lvft);
    o.tone *= 1. - .55 * fe;
  }
  // the field that cuts soft stains to ragged edges: fingers along the fall of water, broken by fibres
  {
    let g = select(vec2f(1., 0.), select(vec2f(0., sign(m.gd.y)), vec2f(sign(m.gd.x), 0.), abs(m.gd.x) > .4), m.vert > .3);
    let w2 = vec2f(dot(vec2f(gx, q.y), g), dot(vec2f(gx, q.y), vec2f(-g.y, g.x)));
    let fing = (n2(vec2f(w2.x * 2.5, w2.y * 22.), m.sd + 200u) - .5) * 1.6 * mix(.4, 1.1, abs(g.x));
    let fib = (n2(vec2f(p.x * 3., p.y * 60.), s + 202u) - .5) * 1.3 + (n2(vec2f(p.x * 8., p.y * 160.), s + 203u) - .5) * .7 * vis(.01, ft);
    o.fld = clamp(fing * .9 + fib * .8 + C.halo * .15 + (1. - o.tone) * .3, -1., 1.);
  }

  o.tone = clamp(o.tone, .4, 1.9);
  return o;
}

struct Job { j: vec4u, c: vec2u, base: u32, h: u32 };
fn job(w: u32, l: vec2u) -> Job {
  let t = J[${MAXJ * 8}u + w]; let o = (t & 65535u) * 8u; let ti = t >> 16u;
  var r: Job; r.j = vec4u(J[o], J[o + 1u], J[o + 2u], J[o + 3u]); r.base = J[o + 4u] * 64u; r.h = J[o + 5u];
  r.c = vec2u((ti % ${TX}u) * 8u + l.x, (ti / ${TX}u) * 8u + l.y); return r;
}
fn sidx(r: Job, c: vec2i) -> u32 { let k = clamp(c, vec2i(0), vec2i(${BW - 1}, i32(r.h) - 1)); return r.base + u32(k.y) * ${TX * 8}u + u32(k.x); }

@compute @workgroup_size(8, 8) fn gen1(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) li: vec3u) {
  let r = job(w.x, li.xy); if (r.c.x >= ${BW}u || r.c.y >= r.h) { return; }
  let j = r.j; let l = f32(j.y >> 4u);
  let tc = vec2f(f32(j.z & 65535u) * ${f(SX)}, f32(j.z >> 16u) * ${f(SY)}) + vec2f(r.c) - ${f(BD)} + .5;
  let tx = vec2f(${f(T0 * ASP)}, ${f(T0)}) * exp2(l);
  var m = member(j, tc.x * tx.x);
  let q0 = vec2f(tc.x * tx.x, tc.y * tx.y - m.hw);
  // coarser levels average several taps of the finer surface, so every level shows the same wood
  var d: D; d.h = 0.; d.tone = 0.; d.cav = 0.; d.fld = 0.;
  let n = select(1, 2, l > .5);
  if (n > 1) { m.tx = tx * vec2f(.8, .6); }
  for (var i = 0; i < 2; i++) {
    if (i >= n) { break; }
    let jit = select(vec2f(0.), select(vec2f(-.2, -.25), vec2f(.2, .25), i == 1), n > 1);
    let qq = q0 + jit * tx;
    let e = detail(m, vec2f(clamp(qq.x, 0., m.L), clamp(qq.y, -m.hw, m.hw)));
    d.h += e.h; d.tone += e.tone; d.cav += e.cav; d.fld += e.fld;
  }
  let inv = 1. / f32(n); d.h *= inv; d.tone *= inv; d.cav *= inv; d.fld *= inv;
  var t: Tx; t.h = d.h;
  t.a = pack4x8unorm(vec4f(d.tone * .5, d.fld * .5 + .5, d.cav, 0.));
  t.b = pack2x16float(m.lt.xy); t.c = pack2x16float(vec2f(m.lt.z, 0.));
  SC[sidx(r, vec2i(r.c))] = t;
}
fn H(r: Job, c: vec2i) -> f32 { return SC[sidx(r, c)].h; }

@compute @workgroup_size(8, 8) fn gen2(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) li: vec3u) {
  let r = job(w.x, li.xy); if (r.c.x >= ${BW}u || r.c.y >= r.h) { return; }
  let c = vec2i(r.c); let tx = vec2f(${f(T0 * ASP)}, ${f(T0)}) * exp2(f32(r.j.y >> 4u));
  let t = SC[sidx(r, c)]; let A = unpack4x8unorm(t.a);
  let hx = (H(r, c + vec2i(1, 0)) - H(r, c - vec2i(1, 0))) / (2. * tx.x);
  let hy = (H(r, c + vec2i(0, 1)) - H(r, c - vec2i(0, 1))) / (2. * tx.y);
  let g = -vec2f(hx, hy) * .8;
  let sl = clamp(g, vec2f(-1.5), vec2f(1.5)) / 1.5;
  // the sun stands still, so the shading and shadow of the relief are baked in part
  let lt = vec3f(unpack2x16float(t.b), unpack2x16float(t.c).x);
  var tone = A.x * 2.;
  let ll = length(lt.xy);
  if (lt.z > -.05 && ll > .05) {
    let n = normalize(vec3f(g, 1.));
    let lam = (dot(n, lt) - lt.z) / max(lt.z, .35);
    tone *= 1. + clamp(lam, -.5, .7) * .35 * ss(-.05, .15, lt.z);
    let stp = lt.xy / ll / tx * tx.y; let rise = max(lt.z, .05) / ll;
    var occ = 0.;
    for (var i = 1; i <= 2; i++) { occ = max(occ, saturate((H(r, c + vec2i(round(stp * f32(i)))) - t.h - f32(i) * tx.y * rise) / tx.y)); }
    tone *= 1. - .12 * occ;
  }
  let fk = ss(.004, .014, tx.y);
  let tn = max(tone, .4);
  tone = mix(tn, .04, saturate(A.z * (1. + .6 * fk)));
  textureStore(OUT, vec2u(r.j.w & 65535u, r.j.w >> 16u) + r.c, 0, vec4f(tone * .5, sl * .5 + .5, A.y));
}
`;
