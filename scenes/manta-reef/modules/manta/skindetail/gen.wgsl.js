import { ZF } from '../shape.js';
import { PITCH } from '../body-hide.js';

const f = (v) => (+v).toFixed(5);

export const COMMON_WGSL = `
fn sdH(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn sdH2(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn sdN(p: vec2f) -> f32 {
  let i = floor(p); let t = fract(p); let u = t * t * (3.0 - 2.0 * t);
  return mix(mix(sdH(i), sdH(i + vec2f(1.0, 0.0)), u.x), mix(sdH(i + vec2f(0.0, 1.0)), sdH(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn sdF(p: vec2f, n: i32) -> f32 {
  var s = 0.0; var a = 0.5; var q = p; var w = 0.0;
  for (var i = 0; i < n; i++) { s += a * sdN(q); w += a; q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q + 7.3; a *= 0.5; }
  return s / w;
}
fn sdG(v: f32, w: f32) -> f32 { let e = v / w; return exp(-e * e); }
fn sdG2(p: vec2f, c: vec2f, r: vec2f) -> f32 { let e = (p - c) / r; return exp(-dot(e, e)); }
//
fn sdKeep(w: f32, t: f32) -> f32 { return smoothstep(1.0, 3.0, w / t); }
//
fn sdSeg(p: vec2f, a: vec2f, b: vec2f, bow: f32) -> vec2f {
  let ab = b - a; let L = length(ab); let t = ab / L; let nn = vec2f(-t.y, t.x);
  let r = p - a; let s = dot(r, t) / L; let sc = clamp(s, 0.0, 1.0);
  return vec2f(dot(r, nn) - bow * 4.0 * sc * (1.0 - sc), s);
}
//
fn sdTaper(s: f32, k: f32) -> f32 { return smoothstep(0.0, k, s) * (1.0 - smoothstep(1.0 - k, 1.0, s)); }
`;

export const GEN_WGSL =
  COMMON_WGSL +
  `
const SD_ZF = ${f(ZF)};
const SD_GP = ${f(PITCH)};

struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };
//
//
//
struct Gen { height: f32, tone: f32, gloss: f32, edge: f32, mark: f32, fleck: f32 };

fn sdSeed() -> f32 { return genU.x; }

//
//
fn sdBasket(p: vec2f, texel: f32) -> vec3f {
  let q = vec2f(abs(p.x), p.y);
  if (q.x > 0.62 || q.x < 0.03 || q.y > 0.62 || q.y < -0.2) { return vec3f(0.0); }
  let base = select(5, 0, p.x >= 0.0);
  let sd = sdSeed() + sign(p.x) * 5.0;
  var hgt = 0.0; var tone = 0.0; var cover = 0.0;
  for (var i = 0; i < 5; i++) {
    let A = gillA(base + i); let B = gillB(base + i);
    let len = A.z - A.x;
    let h = (q.x - A.x) / len;
    if (h < -0.35 || h > 1.45) { continue; }
    let hc = clamp(h, 0.0, 1.0);
    let arc = -B.x * 4.0 * hc * (1.0 - hc);
    let hook = 0.006 * (exp(-hc * 14.0) + 0.7 * exp(-(1.0 - hc) * 14.0));
    let d = mix(A.y, A.w, hc) + arc + hook - q.y;
    if (abs(d) > 0.16) { continue; }
    let fi = f32(i);
    let hx = (h - 0.5) / 0.58;
    let panel = sqrt(clamp(1.0 - hx * hx, 0.0, 1.0));
    let W = B.z;
    //
    let lip = sdG(d + 0.008, 0.009) * (1.0 - smoothstep(-0.004, 0.003, d));
    //
    let ramp = smoothstep(-0.002, 0.008, d) * (1.0 - smoothstep(0.0, 0.4 * SD_GP, d));
    let swell = sdG(d - 0.66 * SD_GP, 0.03);
    let k = panel * B.y;
    hgt += k * (0.0008 * lip - 0.0014 * ramp + 0.0004 * swell);
    tone += k * (0.03 * lip - 0.10 * ramp * ramp + 0.02 * swell);
    cover = max(cover, panel * (1.0 - smoothstep(0.06, 0.11, abs(d))));
    //
    let pl = (q.x - A.x) / 0.04 + 0.5 * sdN(vec2f(q.x * 12.0, fi + sd));
    let pr = sdH(vec2f(floor(pl), fi * 3.1 + sd));
    let pd = (fract(pl) - 0.5) * 0.04;
    let pleat = sdG(pd, 0.007) * smoothstep(0.006, 0.02, d) * (1.0 - smoothstep(0.02, 0.03 + 0.03 * pr, d)) * step(0.5, pr);
    hgt -= 0.0004 * pleat * k * sdKeep(0.012, texel);
  }
  return vec3f(hgt, tone, cover);
}

//
//
fn sdHinge(z: f32) -> f32 {
  let d = SD_ZF - z;
  return mix(0.50, 0.30, smoothstep(0.35, 1.45, d)) + 0.03 * sin(d * 3.0);
}
//
fn sdSoft(d: f32, w: f32) -> f32 {
  return -sdG(d, w) + 0.4 * sdG(d - 1.9 * w, w * 1.5);
}
//
fn sdEnv(s: f32) -> f32 {
  let e = sin(3.14159 * pow(clamp(s, 0.0, 1.0), 0.8));
  return e * e;
}
//
//
//
fn sdHingeFolds(p: vec2f, texel: f32, gain: f32, off: f32) -> vec2f {
  let ax = abs(p.x);
  if (ax < 0.2 || ax > 0.9 || p.y > 0.5 || p.y < -0.4) { return vec2f(0.0); }
  let sd = sdSeed() * 1.3 + select(11.0, 3.0, p.x >= 0.0) + off * 40.0;
  let q = vec2f(ax - off, p.y);
  var acc = 0.0;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i);
    let r = sdH2(vec2f(fi * 1.9, sd)) - 0.5; let s = sdH2(vec2f(fi * 2.7, sd + 8.0)) - 0.5;
    //
    var c = vec2f(0.54, 0.28); var an = 0.5; var L = 0.18; var w = 0.022; var k = 0.8;
    if (i == 1) { c = vec2f(0.49, 0.07); an = -0.1; L = 0.24; w = 0.026; k = 1.0; }
    if (i == 2) { c = vec2f(0.41, -0.14); an = -0.6; L = 0.16; w = 0.021; k = 0.75; }
    c += r * vec2f(0.04, 0.06);
    an += s.x * 0.3; L *= 1.0 + s.y * 0.4;
    let t = vec2f(sin(an), -cos(an)) * L * 0.5;
    let g = sdSeg(q, c - t, c + t, (r.x + s.x) * 0.03);
    if (g.y <= 0.0 || g.y >= 1.0) { continue; }
    let e = sdEnv(g.y);
    acc += sdSoft(g.x, max(w, texel * 1.5) * (0.65 + 0.35 * e)) * e * k;
  }
  return vec2f(0.0040, 0.10) * acc * gain;
}

//
//
fn sdSwell(q: vec2f, a: vec2f, b: vec2f, bow: f32, w: f32) -> f32 {
  let g = sdSeg(q, a, b, bow);
  if (g.y <= 0.0 || g.y >= 1.0) { return 0.0; }
  let e = sdEnv(g.y);
  let ww = w * (0.75 + 0.25 * e);
  //
  return (sdG(g.x, ww) - 0.5 * sdG(g.x + 1.8 * ww, ww * 1.4)) * e;
}
//
fn sdOnWing(x: f32, c: f32) -> vec2f { let pl = planAt(x); return vec2f(x, mix(pl.x, pl.y, c)); }
//
//
//
fn sdRays(p: vec2f, texel: f32) -> vec3f {
  let ax = abs(p.x);
  if (ax < 0.35) { return vec3f(0.0); }
  let sd = sdSeed() + select(21.0, 7.0, p.x >= 0.0);
  let q = vec2f(ax, p.y);
  let r = vec2f(ax - 0.05, p.y - 0.14);
  let rad = length(r);
  let ang = atan2(r.y, r.x) + 0.08 * (sdN(vec2f(rad * 2.0, sd)) - 0.5) + 0.10 * rad * rad;
  var big = 0.0;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i);
    let h = sdH2(vec2f(fi * 3.3, sd + 1.0)) - 0.5; let k = sdH2(vec2f(fi * 5.1, sd + 2.0)) - 0.5;
    //
    var s = vec4f(0.64, 0.38, 1.30, 0.32); var w = 0.055; var g = 1.0;
    if (i == 1) { s = vec4f(0.60, 0.50, 1.08, 0.64); w = 0.065; g = 0.85; }
    if (i == 2) { s = vec4f(0.54, 0.64, 0.86, 0.86); w = 0.050; g = 0.7; }
    s += vec4f(h.x * 0.08, h.y * 0.05, k.x * 0.12, k.y * 0.06);
    big += sdSwell(q, sdOnWing(s.x, s.y), sdOnWing(s.z, s.w), 0.02 + 0.03 * k.x, w * (1.0 + 0.3 * h.y)) * g;
  }
  var fine = 0.0;
  for (var i = 0; i < 2; i++) {
    let fi = f32(i);
    let h = sdH2(vec2f(fi * 7.7, sd + 5.0)) - 0.5;
    var s = vec4f(1.00, 0.47, 1.30, 0.56);
    if (i == 1) { s = vec4f(0.70, 0.43, 0.92, 0.47); }
    s += vec4f(h.x * 0.08, h.y * 0.05, h.x * 0.08, h.y * 0.05);
    let g = sdSeg(q, sdOnWing(s.x, s.y), sdOnWing(s.z, s.w), 0.012);
    if (g.y <= 0.0 || g.y >= 1.0) { continue; }
    fine += sdSoft(g.x, max(0.020, texel * 1.5)) * sdEnv(g.y);
  }
  let streak = sdN(vec2f(ang * 14.0 + sd, rad * 2.5)) - 0.5;
  return vec3f(big, fine, streak * 1.6);
}

//
fn sdStroke(q: vec2f, a: vec2f, b: vec2f, bow: f32, w: f32) -> f32 {
  let s = sdSeg(q, a, b, bow);
  if (s.y < 0.0 || s.y > 1.0 || abs(s.x) > w * 6.0) { return 0.0; }
  let e = sdEnv(s.y);
  return sdSoft(s.x, w * (0.6 + 0.4 * e)) * e;
}
fn sdBodyFolds(p: vec2f, back: bool) -> f32 {
  let q = vec2f(abs(p.x), p.y);
  let sd = sdSeed() + select(4.0, 0.0, p.x >= 0.0);
  var acc = 0.0;
  if (!back) {
    //
    if (q.y > 0.44 && q.x < 0.45) {
      for (var i = 0; i < 2; i++) {
        let r = sdH2(vec2f(f32(i), sd + 50.0));
        let z = 0.62 - 0.06 * f32(i) - 0.015 * r.x;
        let x0 = 0.02 + 0.1 * r.y; let x1 = x0 + 0.14 + 0.1 * r.x;
        acc += 0.4 * sdStroke(q, vec2f(x0, z), vec2f(x1, z - 0.02 - 0.05 * r.y), -0.015, 0.024);
      }
    }
    //
    if (q.y < 0.0 && q.x < 0.55) {
      for (var i = 0; i < 2; i++) {
        let r = sdH2(vec2f(f32(i), sd + 70.0));
        let a = select(vec2f(0.27, -0.36), vec2f(0.30, -0.20), i == 0) + (r - 0.5) * 0.05;
        let b = a + select(vec2f(-0.13, -0.10), vec2f(-0.04, -0.16), i == 0) * (0.85 + 0.3 * r.y);
        if (i == 0 && p.x < 0.0) { continue; }
        acc += 0.4 * sdStroke(q, a, b, 0.015, 0.028);
      }
    }
  } else if (q.x < 0.7) {
    //
    for (var i = 0; i < 2; i++) {
      let r = sdH2(vec2f(f32(i), sd + 30.0));
      let fi = f32(i);
      let a = vec2f(0.18 + 0.14 * fi + 0.04 * r.x, 0.10 - 0.14 * fi + 0.12 * r.y);
      let b = a + vec2f(-0.04 - 0.03 * fi, -0.34 - 0.12 * r.y);
      acc += 0.45 * sdStroke(q, a, b, -0.03, 0.035);
    }
  }
  return acc;
}

//
fn sdScars(p: vec2f, back: bool, texel: f32) -> vec2f {
  let sd = sdSeed() + select(0.0, 13.0, back);
  var m = 0.0; var h = 0.0;
  for (var i = 0; i < 3; i++) {
    let r = sdH2(vec2f(f32(i) * 1.7, sd + 101.0)); let r2 = sdH2(vec2f(f32(i) * 2.3, sd + 202.0));
    let side = select(-1.0, 1.0, (i + i32(genU.y)) % 2 == 0);
    var c = vec2f(0.75 + 0.25 * f32(i) + 0.15 * r.x, 0.0);
    let pl = planAt(c.x);
    c.y = mix(pl.x, pl.y, 0.3 + 0.35 * r.y);
    c.x *= side;
    let rel = p - c;
    if (dot(rel, rel) > 0.06) { continue; }
    let an = 0.6 + (r2.x - 0.5) * 1.6; let t = vec2f(cos(an) * side, sin(an));
    let L = 0.12 + 0.10 * r2.y;
    //
    let cnt = select(1, 2, i == 0);
    for (var j = 0; j < cnt; j++) {
      let fj = f32(j);
      let o = vec2f(-t.y, t.x) * fj * 0.05 + t * fj * 0.04;
      let Lj = L * (1.0 - 0.45 * fj);
      let tj = vec2f(cos(an + 0.4 * fj) * side, sin(an + 0.4 * fj));
      let s = sdSeg(p, c + o - tj * Lj * 0.5, c + o + tj * Lj * 0.5, 0.015);
      let e = sdTaper(s.y, 0.35);
      let w = max((0.006 + 0.004 * sdN(vec2f(s.y * 7.0, f32(i * 3 + j)))) * e, texel * 0.8);
      let v = (1.0 - smoothstep(w * 0.5, w * 1.4, abs(s.x))) * e;
      m = max(m, v * (1.0 - 0.3 * fj)); h -= 0.0008 * v;
    }
  }
  return vec2f(m, h);
}

//
fn sdFlecks(p: vec2f, cell: f32, dens: f32, rmin: f32, rmax: f32, texel: f32, sd: f32) -> f32 {
  if (dens <= 0.01) { return 0.0; }
  let g = p / cell; let i0 = floor(g);
  var m = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var k = -1; k <= 1; k++) {
      let c = i0 + vec2f(f32(k), f32(j));
      let r = sdH2(c + sd);
      if (sdH(c + sd + 17.0) > dens) { continue; }
      let r2 = sdH2(c + sd + 41.0);
      let rad = mix(rmin, rmax, r2.x * r2.x);
      var d = (g - c - r) * cell;
      let an = r2.y * 6.283;
      d = mat2x2f(cos(an), sin(an), -sin(an), cos(an)) * d;
      d.x *= 0.7 + 0.3 * r.x;
      let l = length(d) + rad * 0.25 * (sdN(p * 160.0 + sd) - 0.5);
      let aa = max(texel, rad * 0.25);
      m = max(m, 1.0 - smoothstep(rad - aa, rad + aa, l));
    }
  }
  return m;
}

//
fn skinGen(p: vec2f, texel: f32, part: u32) -> Gen {
  var o = Gen(0.0, 0.0, 0.5, 0.0, 0.0, 0.0);
  let back = part == 0u;
  let ax = abs(p.x);
  let pl = planAt(p.x);
  let ch = max(pl.x - pl.y, 0.03);
  let c = clamp((pl.x - p.y) / ch, 0.0, 1.0);
  let inside = smoothstep(0.0, 0.07, min(pl.x - p.y, p.y - pl.y)) * (1.0 - smoothstep(1.6, 1.78, ax));
  let sd = sdSeed();
  let q = p + vec2f(sd * 2.7, sd * 1.3) + select(0.0, 31.0, back);

  //
  let zone = sdF(q * 3.2, 3);
  let warp = vec2f(sdF(q * 22.0, 2), sdF(q * 22.0 + 5.2, 2)) - 0.5;
  o.edge = (sdF(q * 30.0 + warp * 2.0, 3) - 0.5) * 2.0;

  let rays = sdRays(p, texel);
  let rayZone = smoothstep(0.04, 0.2, ax - sdHinge(p.y)) * smoothstep(0.12, 0.28, c) * (1.0 - smoothstep(0.78, 0.98, c));
  let folds = sdBodyFolds(p, back);
  let sc = sdScars(p, back, texel);
  o.mark = sc.x * inside;

  //
  let mq = vec2f(q.x * 8.0, q.y * 5.0) + warp * 1.5;
  let isl = sdF(mq, 3);
  let mottle = smoothstep(0.50, 0.60, isl) - 0.32;
  //
  let qq = vec2f(ax, p.y);

  if (!back) {
    let B = sdBasket(p, texel);
    let H = sdHingeFolds(p, texel, 1.0, 0.0) * (1.0 - B.z);
    //
    let bar = sdG(sdSeg(qq, vec2f(0.0, 0.53), vec2f(0.55, 0.47), 0.03).x, 0.07) * (1.0 - smoothstep(0.45, 0.7, ax));
    let hs = sdSeg(qq, vec2f(0.62, 0.05), vec2f(0.30, -0.55), -0.04);
    let hollow = sdG(hs.x, 0.11) * sdTaper(hs.y, 0.45);
    //
    let spar = sdG(c - 0.16, 0.10) * smoothstep(0.5, 0.8, ax);
    let bellyM = sdG2(qq, vec2f(0.13, -0.28), vec2f(0.09, 0.2)) - 0.7 * sdG(ax, 0.05) * sdG(p.y + 0.3, 0.25);
    let mass = 0.008 * bar - 0.009 * hollow + 0.006 * spar + 0.009 * bellyM;
    o.height = B.x + H.x + 0.0045 * folds + (0.008 * rays.x + 0.0025 * rays.y) * rayZone + sc.y + mass;
    o.tone = B.y + H.y + 0.12 * folds + (0.10 * rays.x + 0.07 * rays.y) * rayZone + 0.04 * bar - 0.07 * hollow + 0.04 * spar + 0.05 * bellyM;
    //
    let mz = smoothstep(0.42, 0.62, zone) * max(smoothstep(0.0, -0.3, p.y) * (1.0 - smoothstep(0.4, 0.7, ax)), smoothstep(0.3, 0.7, c) * smoothstep(0.5, 0.9, ax));
    o.tone -= 0.10 * mottle * mz;
    o.edge = o.edge * 0.9 + rays.z * 0.8;
    o.gloss = 0.55;
    //
    let near = markNear(p, 1u);
    let clus = smoothstep(0.05, 0.25, near) * smoothstep(0.4, 0.65, sdN(q * 7.0)) * (1.0 - B.z);
    o.fleck = sdFlecks(p, 0.035, 0.4 * clus, 0.005, 0.011, texel, sd);
  } else {
    let H = sdHingeFolds(p, texel, 0.5, 0.08);
    //
    let spine = (sdG(ax, 0.035) - 0.6 * sdG(ax - 0.10, 0.05)) * smoothstep(0.5, 0.2, p.y) * smoothstep(-0.8, -0.5, p.y);
    o.height = H.x + 0.004 * folds + (0.005 * rays.x + 0.002 * rays.y) * rayZone + 0.006 * spine + sc.y;
    o.tone = H.y + 0.15 * folds + (0.12 * rays.x + 0.10 * rays.y) * rayZone + 0.12 * spine;
    o.tone += 0.18 * mottle * smoothstep(0.4, 0.6, zone);
    //
    o.gloss = 0.45 + 0.4 * (1.0 - smoothstep(0.05, 0.35, c)) + 0.25 * (zone - 0.5) * 2.0 + 0.15 * spine + 0.15 * rays.x * rayZone - 0.4 * sc.x;
  }
  o.height *= inside; o.tone *= inside; o.fleck *= inside;
  o.gloss = clamp(o.gloss, 0.0, 1.0);
  return o;
}

//
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  let g = skinGen(p, texel, part);
  var d: Detail;
  d.color = vec3f(max(1.0 + g.tone, 0.3));
  d.rough = 1.0 - g.gloss;
  d.height = g.height;
  d.cavity = clamp(1.0 + min(g.height, 0.0) * 30.0, 0.5, 1.0);
  d.metal = 0.0;
  d.variance = 0.02 * (1.0 - sdKeep(0.01, texel));
  return d;
}
`;
