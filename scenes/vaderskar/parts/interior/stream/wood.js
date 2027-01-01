import { NOISE } from './noise.js';

export const GRAIN = /* wgsl */ `
fn far(t: f32) -> f32 { return smoothstep(0.0008, 0.003, t); }

struct Fig {
  c: f32, pitch: f32, flow: vec2f, along: f32, knot: f32, core: f32, kr: f32, ka: f32, ringv: f32, spacing: f32, side: f32
};

struct Log { pith: f32, z0: f32, taper: f32, spacing: f32, dir: f32, ph: f32, wob: f32, bow: f32, per: f32, L: f32 };
var<private> ringScale: f32 = 1.0;
var<private> archScale: f32 = 1.0;
var<private> taperK: f32 = 0.0;
var<private> wildK: f32 = 1.0;
fn logOf(s: u32, w: f32, L: f32, flatShare: f32) -> Log {
  let r = rnd4(vec2i(i32(s), 3), 11u); let r2 = rnd4(vec2i(i32(s), 5), 12u); let r3 = rnd4(vec2i(i32(s), 8), 13u);
  var g: Log;
  let narrow = w < 0.07;
  let flatsawn = r.w < flatShare && !narrow;
  let side = select(-1.0, 1.0, r.x > 0.5);
  g.pith = select(w * 0.5 + side * (w * 0.5 + 0.02 + 0.15 * fract(r.x * 2.0)), w * (0.35 + 0.3 * r.x), flatsawn);
  g.z0 = select(0.05 + 0.10 * r.y, 0.02 + 0.03 * r.y, flatsawn);
  g.taper = select(0.01 + 0.015 * r.z, 0.035 + 0.03 * r.z, flatsawn);
  g.taper = min(g.taper, 0.12 / max(L, 1.0));
  g.bow = select(0.005, 0.01 + 0.014 * r3.x, flatsawn) * archScale;
  if (taperK > 0.0) {
    g.taper = taperK * (0.8 + 0.4 * r.z); g.bow = 0.0; g.pith = w * (0.38 + 0.24 * r.x); g.z0 = 0.015 + 0.015 * r.y;
  }
  g.per = (1.5 + 1.3 * r3.y) / archScale;
  g.spacing = (0.006 + 0.005 * r2.x) * ringScale;
  g.dir = r2.y; g.ph = r2.z * 40.0; g.wob = 0.6 + 0.8 * r2.w; g.L = L;
  return g;
}
fn depthAt(x0: f32, g: Log) -> f32 {
  let x = select(x0, g.L - x0, g.dir > 0.5);
  var u = x + 0.2 * sin(x * 3.1 + g.ph) + 0.05 * sin(x * 8.3 + g.ph * 3.0);
  if (taperK > 0.0) { u = x + 0.07 * sin(x * 9.0 + g.ph) + 0.02 * sin(x * 23.0 + g.ph * 3.0); }
  let ph = fract(u / g.per + g.ph); let sk = ph + 0.12 * sin(ph * 6.2832);
  let bow = (0.5 - 0.5 * cos(sk * 6.2832)) * g.bow * 2.0;
  return max(g.z0 + (u + 0.25) * g.taper + bow, 0.008);
}
fn sideAt(p: vec2f, g: Log) -> f32 {
  return p.y - g.pith - (sin(p.x * 1.3 + g.ph) * 0.02 + sin(p.x * 3.7 + g.ph * 2.0) * 0.006) * g.wob;
}
fn radiusOf(y: f32, z: f32, x: f32, g: Log) -> f32 {
  let a = atan2(y, z);
  let oval = 1.0 + 0.10 * sin(a * 2.0 + g.ph) + 0.04 * sin(a * 5.0 + g.ph * 1.7 + x * 0.8);
  return sqrt(y * y * 1.3 + z * z + 0.5 * z * (sqrt(y * y + 0.0016) - 0.04)) * oval;
}
fn years(c: f32, s: u32) -> f32 {
  return c + (4.5 * n1(c * 0.08, 1, s + 6u) + 2.0 * n1(c * 0.25, 2, s + 6u) + 0.7 * n1(c * 0.6, 3, s + 6u)) * (0.6 + 0.4 * wildK);
}

fn figure(p: vec2f, w: f32, L: f32, t: f32, s: u32, knots: f32, flatShare: f32) -> Fig {
  var f: Fig;
  let g = logOf(s, w, L, flatShare);
  let wv = ((fbm(p * vec2f(1.6, 5.0), s + 4u) - 0.5) * 0.03 * g.wob + (vn(p * vec2f(7.0, 20.0), s + 5u) - 0.5) * 0.004) * wildK;
  let q = vec2f(p.x, p.y + wv);
  let z = depthAt(q.x, g); let y = sideAt(q, g);
  let r0 = radiusOf(y, z, q.x, g);
  f.knot = 0.0; f.core = 0.0; f.kr = 0.0; f.ka = 0.0;
  var push = 0.0; var bend = 0.0; var aside = 0.0;
  if (knots > 0.0) {
    let kc = vec2f(0.8, 0.3);
    let ki = vec2i(floor(p / kc));
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let c = ki + vec2i(i, j); let h = rnd4(c, s + 60u);
        if (h.w > knots) { continue; }
        let o = (vec2f(c) + 0.25 + 0.5 * h.xy) * kc;
        let R = 0.004 + 0.008 * h.z * h.z;
        let dv = p - o;
        if (abs(dv.x) > R * 15.0 || abs(dv.y) > R * 6.5) { continue; }
        let d = dv / vec2f(1.15 + 0.5 * h.x, 1.0);
        let l = length(d);
        let ls = length(dv / vec2f(3.0, 1.3));
        let infl = max(exp(-ls * ls / (R * R * 6.0)) - 0.02, 0.0) * 1.02;
        push += infl * g.spacing * 0.35;
        aside += sign(dv.y) * R * 1.3 * infl * smoothstep(0.0, R, abs(dv.y));
        bend -= dv.y * infl * 0.7;
        let an = atan2(d.y, d.x);
        let rr = R * (1.0 + 0.08 * sin(an * 2.0 + h.x * 9.0) + 0.05 * sin(an * 3.0 + h.y * 9.0));
        let core = fill(l - rr, t);
        if (core > f.core) { f.core = core; f.kr = l / rr; f.ka = an + h.y * 6.0; }
        f.knot = max(f.knot, max(exp(-max(l - rr, 0.0) / (R * 0.8)) - 0.02, 0.0));
      } }
  }
  let rk = select(r0, radiusOf(y + aside, z, q.x, g), aside != 0.0);
  let c0 = (rk - push) / g.spacing;
  f.c = years(c0, s);
  let e = 0.002;
  let rx = (radiusOf(sideAt(q + vec2f(e, 0.0), g), depthAt(q.x + e, g), q.x + e, g) - r0) / e;
  let ry = (radiusOf(y + e, z, q.x, g) - r0) / e;
  let slope = max(length(vec2f(rx, ry)), 0.08);
  let rate = (years(c0 + 0.5, s) - years(c0 - 0.5, s));
  f.pitch = g.spacing / (slope * max(rate, 0.35));
  f.along = abs(ry) / max(length(vec2f(max(abs(rx), 0.05), ry)), 1e-4);
  f.spacing = g.spacing;
  f.flow = vec2f(p.x, q.y + bend - y * 0.5 * z / sqrt(y * y + z * z));
  f.side = y;
  f.ringv = rnd(vec2i(i32(floor(f.c)), 7), s);
  return f;
}

const LATE_MEAN = 0.24;
struct Ring { late: f32, edge: f32, ridge: f32, fr: f32, st: f32 };
fn ring(c: f32, pitch: f32, t: f32, s: u32, fuzz: f32) -> Ring {
  var o: Ring;
  let fr = fract(c); let id = i32(floor(c));
  let h = rnd4(vec2i(id, 11), s);
  let hn = rnd4(vec2i(id - 1, 11), s);
  let lw = 0.05 + 0.35 * h.x * h.x + 0.03;
  let st = 0.2 + 1.4 * h.y * h.y;
  let stn = 0.2 + 1.4 * hn.y * hn.y;
  let e = clamp(t / pitch, 0.002, 0.4);
  let soft = 0.15 + 0.35 * h.z;
  let fr2 = fr + fuzz * (1.0 - smoothstep(0.85, 0.98, fr)) * smoothstep(0.0, 0.3, fr);
  let rise = smoothstep(1.0 - lw - soft, 1.0 - lw * 0.5, fr2);
  let fall = 1.0 - smoothstep(1.0 - e, 1.0, fr) * 0.5;
  let back = (1.0 - smoothstep(0.0, e, fr)) * 0.5 * stn;
  let k = smoothstep(1.2, 3.0, pitch / t);
  o.late = mix(LATE_MEAN, rise * rise * fall * st + back, k);
  let ew = clamp(pitch * 0.06, 0.00025, 0.001);
  let de = (1.0 - fr) * pitch;
  o.edge = band(de - ew, ew, t) * st * k;
  let rr = smoothstep(1.0 - lw - soft * 1.1, 1.0 - lw * 0.4, fr) * (1.0 - smoothstep(1.0 - max(e * 1.5, 0.06), 1.0, fr));
  o.ridge = mix(0.3, rr * st, k);
  o.fr = fr; o.st = st;
  return o;
}

struct Wood { v: f32, h: f32, r: f32, late: f32, warm: f32, edge: f32, fib: f32, ridge: f32 };

fn softwood(p: vec2f, f: Fig, t: f32, s: u32, contrast: f32, relief: f32) -> Wood {
  var o: Wood;
  let sc = f.spacing * 1.3;
  let rs = vec2f(p.x, f.c * sc);
  let tr = t * clamp(sc / f.pitch, 0.15, 3.0);
  let onRing = smoothstep(0.4, 0.95, f.along);
  var fibA = fibres(rs, 0.0012, 0.05, tr, s + 20u);
  var fibB = fibres(rs + vec2f(1.7, 0.3), 0.003, 0.12, tr, s + 24u);
  if (onRing < 1.0) {
    fibA = mix(fibres(f.flow, 0.0012, 0.05, t, s + 20u), fibA, onRing);
    fibB = mix(fibres(f.flow + vec2f(1.7, 0.3), 0.003, 0.12, t, s + 24u), fibB, onRing);
  }
  let fibC = fibres(rs + vec2f(4.1, 0.9), 0.0006, 0.02, tr, s + 27u) * onRing;
  var drift = (0.35 + 1.2 * vn(vec2f(p.x * 1.5, f.c * 0.15), s + 8u)) * (0.6 + 0.8 * vn(vec2f(p.x * 9.0, f.c * 0.8), s + 18u));
  if (wildK > 1.0) { drift *= 0.25 + 1.5 * smoothstep(0.3, 0.7, vn(vec2f(p.x * 5.0, f.c * 0.45), s + 19u)); }
  let cc = f.c + (fibA * 0.02 + fibC * 0.015) + (vn(p * vec2f(20.0, 60.0), s + 9u) - 0.5) * 0.06;
  let R = ring(cc, f.pitch, t, s, fibA * 0.05 + fibB * 0.05);
  o.late = R.late; o.edge = R.edge * drift; o.ridge = R.ridge; o.fib = fibA * 0.6 + fibB * 0.6;
  let d = (R.late - LATE_MEAN) * drift;
  let K = contrast;
  let gz = n1(f.c * 0.3, 15, s) * 0.6 + n1(f.c * 0.7 + 3.0, 16, s) * 0.4;
  let bandz = (smoothstep(0.3, 0.7, gz) - 0.5) * 0.2 * smoothstep(1.0, 2.5, f.pitch * 3.0 / t);
  let tone = (n1(f.c * 0.8, 6, s) - 0.5) * 0.08 * keep(f.pitch, t) + (n1(f.c * 0.15, 5, s) - 0.5) * 0.16 + bandz;
  let feather = (vn(vec2f(p.x * 14.0, f.c * 6.0), s + 12u) - 0.5) * keep(f.pitch / 6.0, t) * smoothstep(0.006, 0.02, f.pitch);
  o.v = 1.0 + ((-d * 0.55 - o.edge * 0.13) * (1.0 + 0.3 * far(t)) + 0.025 + tone + feather * 0.2) * K + (fibA * 0.08 + fibB * 0.10 + fibC * 0.05) * (0.6 + 0.4 * K);
  o.warm = d * K + tone * 1.5;
  let amp = clamp(f.pitch / 0.01, 0.5, 1.4);
  o.h = ((R.ridge - 0.3) * 0.0005 * amp * drift * (1.0 + 0.5 * far(t)) + bandz * 0.002 + fibA * 0.00007 + fibB * 0.0001 + fibC * 0.00004) * relief;
  o.r = -d * 0.16 + fibB * 0.04;
  let kp = keep(0.0008, t);
  if (kp > 0.0) {
    let grp = smoothstep(0.4, 0.7, vn(p * vec2f(6.0, 20.0), s + 30u));
    let pr = strokes(rs, vec2f(0.03, 0.005), 0.008, 0.00025, 0.02, 0.4 * grp, 0.0, tr, s + 31u);
    let v = pr.v * (1.0 - saturate(R.late)) * kp * onRing;
    o.v *= 1.0 - v * 0.22; o.h -= v * 0.00015 * relief;
  }
  if (f.knot > 0.01) {
    o.v *= 1.0 - 0.3 * f.knot * (1.0 - f.core);
    let kr = 0.5 + 0.5 * sin(f.kr * 16.0 + sin(f.ka * 2.0));
    let rim = smoothstep(0.5, 1.0, f.kr);
    let split = band(sin(f.ka) * f.kr * 0.007, 0.0003, t) * (1.0 - smoothstep(0.5, 0.95, f.kr));
    o.v = mix(o.v, (0.66 - 0.06 * kr * keep(0.0015, t)) * (1.0 - 0.25 * rim) * (1.0 - 0.35 * split), f.core);
    o.warm += f.core * 0.8 + f.knot * 0.25;
    o.h = mix(o.h, 0.0004 - rim * 0.0005 - split * 0.0008, f.core);
    o.r -= f.core * 0.1;
  }
  return o;
}
fn tintWood(c: vec3f, w: Wood) -> vec3f {
  return c * max(w.v, 0.05) * max(vec3f(1.0) + w.warm * vec3f(0.12, -0.01, -0.16), vec3f(0.5));
}

fn ringChecks(p: vec2f, f: Fig, dens: f32, len: f32, wid: f32, t: f32, s: u32) -> vec3f {
  if (dens <= 0.001) { return vec3f(0.0); }
  var o = vec3f(0.0);
  let gate = smoothstep(0.6, 0.9, f.along);
  if (gate <= 0.0) { return o; }
  let b0 = i32(floor(f.c));
  for (var j = 0; j <= 1; j++) {
    let b = b0 + j;
    let ph = rnd(vec2i(b, 21), s) * 7.0;
    let u = p.x / (len * 1.5) + ph; let seg = i32(floor(u));
    let h = rnd4(vec2i(seg, b), s + 77u);
    let pr = dens * clamp(f.spacing * 1.3 / 0.012, 0.3, 2.0);
    if (h.w > pr) { continue; }
    let half = 0.12 + 0.36 * h.x; let ctr = 0.5 + (h.y - 0.5) * (1.0 - 2.0 * half);
    let a = (fract(u) - ctr) / half;
    if (abs(a) >= 1.0) { continue; }
    let tp = 1.0 - a * a;
    let ww = wid * (0.35 + 1.3 * h.z * h.z) * tp * (0.65 + 0.7 * l1(p.x * 50.0, b, s));
    let d = (f.c - f32(b)) * f.pitch + (l1(p.x * 30.0, b + 9, s) - 0.5) * wid * 1.5;
    let v = band(d, ww, t) * gate;
    if (v > o.x) { o.x = v; o.y = ww / wid; }
    o.z = max(o.z, (1.0 - smoothstep(0.0, ww * 4.0 + t, abs(d) - ww)) * tp * gate);
  }
  return o;
}

fn findNail(p: vec2f, bg: f32, reach: f32, lim: f32) -> vec3f {
  let sz = reach * 0.6;
  let here = min(luma(baseColor(p, sz * 1.5)), luma(baseColor(p, sz * 2.5)) - bg * 0.04);
  if (here > bg * 0.92) { return vec3f(0.0); }
  var c = p;
  for (var it = 0; it < 3; it++) {
    var acc = vec2f(0.0); var ws = 0.0;
    let st = reach * select(0.45, 0.7, it == 0);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
        let o = vec2f(f32(i), f32(j)) * st;
        let w = max(bg * 0.8 - luma(baseColor(c + o, st)), 0.0);
        acc += o * w * w; ws += w * w;
      } }
    if (ws <= 0.0) { return vec3f(0.0); }
    c += acc / ws * 1.3;
  }
  let core = luma(baseColor(c, reach * 0.4));
  let R = reach * 1.5;
  let a = luma(baseColor(c + vec2f(R, 0.0), sz)); let b = luma(baseColor(c - vec2f(R, 0.0), sz));
  let e = luma(baseColor(c + vec2f(0.0, R), sz)); let g = luma(baseColor(c - vec2f(0.0, R), sz));
  let around = min(min(a, b), min(e, g));
  let mean = (a + b + e + g) * 0.25;
  let k = smoothstep(lim, lim + 0.1, 1.0 - core / max(mean, 0.02)) * smoothstep(lim * 0.6, lim * 0.6 + 0.1, 1.0 - core / max(around, 0.02));
  return vec3f(p - c, k);
}

fn L_(p: vec2f, s: f32) -> f32 { return luma(baseColor(p, s)); }
fn figured(p: vec2f) -> f32 {
  var g = 0.0;
  for (var i = 0; i < 12; i++) {
    let a = f32(i) * 2.4; let rr = sqrt((f32(i) + 0.5) / 12.0);
    let q = clamp(p + vec2f(cos(a) * 0.12, sin(a) * 0.05) * rr, vec2f(0.03), max(ch.at.zw - 0.03, vec2f(0.03)));
    g += min(abs(L_(q, 0.005) - L_(q + vec2f(0.0, 0.01), 0.005)), 0.05);
  }
  return g / 12.0;
}
fn acrossGrain(p: vec2f, reach: f32, sz: f32) -> vec3f {
  var a = vec3f(0.0);
  for (var i = -3; i <= 3; i++) {
    a += baseColor(p + vec2f(f32((i * 5 + 15) % 3 - 1) * sz * 0.7, f32(i) / 3.0 * reach), sz);
  }
  return a / 7.0;
}
fn crispBase(p: vec2f, t: f32, s: u32, amt: f32) -> vec3f {
  let bt = max(ch.n.w, t);
  let k = 1.0 - smoothstep(0.5, 1.2, t / ch.n.w);
  if (k <= 0.0) { return baseColor(p, bt); }
  let j = (vec2f(lv(p / (bt * 2.2) * vec2f(0.6, 1.0), s + 201u), lv(p / (bt * 2.2) * vec2f(0.6, 1.0) + 9.0, s + 202u)) - 0.5) * bt * 1.1 * k;
  let q = p + j;
  let c = baseColor(q, bt);
  let r = vec2f(bt * 1.6, bt * 1.3);
  let a = baseColor(q + vec2f(r.x, 0.0), bt); let b = baseColor(q - vec2f(r.x, 0.0), bt);
  let u = baseColor(q + vec2f(0.0, r.y), bt); let v = baseColor(q - vec2f(0.0, r.y), bt);
  let m = (a + b + u + v) * 0.25;
  let lo = min(min(min(a, b), min(u, v)), c); let hi = max(max(max(a, b), max(u, v)), c);
  return clamp(c + (c - m) * amt * k, lo, hi);
}
fn markAt(p: vec2f, R: f32, sz: f32) -> f32 {
  let l = L_(p, sz);
  let a = min(L_(p + vec2f(R, 0.0), sz * 1.5), L_(p - vec2f(R, 0.0), sz * 1.5));
  if (l > a * 0.95) { return 0.0; }
  let b = min(L_(p + vec2f(0.0, R * 0.8), sz * 1.5), L_(p - vec2f(0.0, R * 0.8), sz * 1.5));
  return saturate(1.0 - l / max(min(a, b * 1.08), 0.02));
}
fn crossMark(p: vec2f, R: f32, sz: f32) -> f32 {
  let l = L_(p, sz);
  let a = min(L_(p + vec2f(R, 0.0), sz * 1.5), L_(p - vec2f(R, 0.0), sz * 1.5));
  if (l > a * 0.97) { return 0.0; }
  let o = vec2f(0.0, R * 0.7);
  let u = L_(p + o, sz * 1.5) / max(min(L_(p + o + vec2f(R, 0.0), sz * 2.0), L_(p + o - vec2f(R, 0.0), sz * 2.0)), 0.02);
  let v = L_(p - o, sz * 1.5) / max(min(L_(p - o + vec2f(R, 0.0), sz * 2.0), L_(p - o - vec2f(R, 0.0), sz * 2.0)), 0.02);
  return saturate(1.0 - l / max(a, 0.02)) * smoothstep(0.01, 0.04, 1.0 - min(u, v));
}
`;

export const FLOOR =
  NOISE +
  GRAIN +
  /* wgsl */ `
fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let s = u32(ch.o.w * 65535.0); let t = texel;
  let L = ch.at.z; let w = ch.at.w;
  let bt = max(ch.n.w, t);
  let c0 = baseColor(p, bt);
  let c1 = baseColor(p, max(0.05, bt * 3.0));
  let cb = broadColor(p, 0.25);
  let dt = baseData(p, 0.08);
  let rp = roomPos(p); let R = rp.zx;
  let ed = edgeAt(p.x);
  let ex = min(p.x, L - p.x); let ey = min(p.y - ed.x, ed.y - p.y); let e = max(min(ex, ey), 0.0);
  let bw = max(ed.y - ed.x, 0.02);

  let aisle = 1.0 - smoothstep(0.35, 1.0, abs(rp.x + 0.12 * sin(rp.z * 1.3)));
  let fore = (1.0 - smoothstep(-1.6, -1.0, rp.z)) * (1.0 - smoothstep(1.0, 2.6, abs(rp.x)));
  let walk = saturate(max(max(aisle, fore * 0.85), smoothstep(0.68, 0.56, dt.x) * 0.6));
  let prone = rnd(vec2i(i32(s), 9), 3u);

  let f = figure(p, w, L, t, s, 0.12, 0.85);
  let hol = even(fbm(vec2f(p.x * 1.3, p.y * 3.0), s + 70u));
  let across = (p.y - ed.x) / bw * 2.0 - 1.0 + (n1(p.x * 2.0, 4, s) - 0.5) * 0.5;
  let mid = 1.0 - smoothstep(0.2, 0.95, abs(across));
  let hollow = smoothstep(0.25, 0.8, hol) * mid * walk;

  let lively = clamp(fact.joint.w / 0.09, 0.8, 1.25);
  let zone = even(fbm(p * vec2f(1.2, 4.0), s + 40u));
  let contrast = (0.62 + 0.36 * prone) * (0.65 + 0.6 * zone) * lively * mix(1.0, 0.75, hollow);
  let scrub = 0.6 + 0.8 * even(fbm(p * vec2f(2.0, 6.0), s + 46u));
  let wd = softwood(p, f, t, s, contrast, scrub * mix(1.3, 0.55, hollow));

  let nearK = 1.0 - far(t) * 0.7;
  let fig = smoothstep(0.011, 0.022, figured(p) * 0.35 / max(luma(cb), 0.1));
  let inner = smoothstep(0.01, 0.04, e);
  let mot = acrossGrain(p, 0.03, max(0.014, t));
  let cs = crispBase(p, t, s, 1.2);
  let calm = mix(mot, cs, 0.75);
  let tone = mix(mix(cb, c1, 0.45), mix(calm, mot, fig), (0.35 + 0.65 * inner) * nearK);
  let wk = mix(1.0, mix(0.95, 1.1, fig), nearK);
  var col = tintWood(tone, wd) / max(wd.v, 0.05) * max(1.0 + (wd.v - 1.0) * wk, 0.05);
  let pz = fbm4(vec2f(p.x * 3.0, (p.y + f.flow.y) * 9.0), s + 47u) - 0.5;
  let pz2 = fbm(vec2f(p.x * 9.0, p.y * 40.0), s + 48u) - 0.5;
  col *= 1.0 + (pz * (0.55 + 0.25 * far(t)) + pz2 * (0.25 + 0.3 * far(t)) * keep(0.012, t)) * mix(1.0, 0.6, nearK);
  var h = wd.h - hollow * 0.006;
  var r = wd.r - hollow * 0.14;
  col = mix(col, mix(col, vec3f(luma(col)), 0.45) * 1.12, hollow);

  let endz = 1.0 - smoothstep(0.05, 0.9, ex);
  let cz = smoothstep(0.45, 0.9, even(fbm(p * vec2f(1.4, 6.0), s + 41u)));
  let cd = (0.03 + 0.26 * cz) * (0.4 + 0.6 * step(0.3, fract(prone * 7.3))) + 0.2 * endz;
  let ck = ringChecks(p, f, cd, 0.4, 0.0011 * (1.0 + 1.6 * far(t)), t, s + 50u);
  let ck2 = ringChecks(p, f, cd * 1.4, 0.1, 0.00045, t, s + 51u);
  let c = max(ck.x, ck2.x * 0.8);
  col *= (1.0 - c * mix(0.65, 0.75, far(t))) * (1.0 - ck.z * 0.12) * (1.0 + 0.06 * cd);
  h -= ck.x * 0.002 * ck.y + ck2.x * 0.0008; r += c * 0.15;

  let side = select(0, 1, p.y - ed.x > ed.y - p.y);
  let reach = 0.015 + 0.06 * even(n1(p.x * 2.2, side, s + 43u) * 0.7 + n1(p.x * 9.0, side, s + 45u) * 0.3);
  let gn = (fbm(vec2f(p.x * 8.0, f.c * 0.7), s + 44u) - 0.5);
  let eg = min(ey, ex * 0.7);
  let grime = (1.0 - smoothstep(0.0, reach, eg + gn * reach * 1.1 + wd.fib * 0.004)) * mix(1.0, 0.7, walk);
  let joint = 1.0 - smoothstep(0.0, 0.004 + 0.006 * n1(p.x * 8.0 + p.y * 8.0, 3, s), e);
  let settle = 0.65 + 0.9 * saturate(0.45 - wd.late);
  col *= mix(vec3f(1.0), vec3f(0.66, 0.62, 0.58), saturate(grime * settle));
  col *= 1.0 - joint * 0.4; col *= 1.02 + 0.04 * far(t);
  r += grime * 0.1; h -= joint * 0.0012 + grime * 0.0003;

  let kg = keep(0.001, t);
  if (kg > 0.0 && grime > 0.1) {
    let gr = dents(p, 0.007, 0.0008, 1.4, 0.4 * grime, t, s + 90u);
    col *= 1.0 + gr.v * kg * select(-0.45, 0.25, gr.r > 0.75); h += gr.v * kg * 0.0004;
  }

  let lb = max(luma(cb), 0.05);
  let stain = saturate((1.0 - luma(mot) / lb) * 8.0);
  let rubd = saturate((baseData(p, 0.02).x - dt.x) * 12.0 + 0.3);
  let grp = smoothstep(0.35, 0.85, even(fbm(p * vec2f(2.5, 7.0), s + 210u)));
  let wear = saturate(0.08 + stain * 0.7 + rubd * 0.3 + grp * 0.6) * (0.6 + 0.4 * walk);
  let ks = keep(0.002, t);
  if (ks > 0.0) {
    let sc1 = strokes(p, vec2f(0.1, 0.05), 0.06, 0.0009, 0.6, wear * 0.45, 0.0008, t, s + 211u);
    let sc2 = strokes(rot(p, 1.0), vec2f(0.08, 0.05), 0.03, 0.0009, 0.6, wear * 0.3, 0.0006, t, s + 212u);
    let sc3 = strokes(p + 3.0, vec2f(0.08, 0.04), 0.045, 0.0035, 0.35, wear * 0.4, 0.0015, t, s + 213u);
    let scf = max(sc1.v * (0.4 + 0.6 * sc1.r), sc2.v * (0.4 + 0.6 * sc2.r));
    col *= 1.0 + select(-0.25, 0.1, fract((sc1.r + sc2.r) * 3.7) > 0.8) * scf - sc3.v * (0.06 + 0.1 * sc3.r);
    h -= scf * 0.0004 + sc3.v * 0.0004; r += scf * 0.1 + sc3.v * 0.08;
    let dn = dents(p, 0.04, 0.005, 2.4, wear * 0.4, t, s + 214u);
    col *= 1.0 - dn.v * 0.16; h -= dn.v * 0.0008;
    let sp1 = dents(p, 0.014, 0.0012, 1.6, 0.03 + wear * 0.2, t, s + 215u);
    let sp2 = dents(p + 1.7, 0.07, 0.0032, 1.8, 0.1 + wear * 0.35, t, s + 216u);
    let spk = max(smoothstep(0.2, 0.5, sp1.v) * (0.3 + 0.5 * sp1.r), smoothstep(0.2, 0.45, sp2.v) * (0.35 + 0.4 * sp2.r));
    col *= 1.0 - spk * 0.7; h -= spk * 0.0003;
    let fm = (fbm4(p * vec2f(30.0, 60.0), s + 217u) - 0.5) * keep(0.004, t);
    col *= 1.0 + fm * (0.12 + 0.3 * wear);
    h += fm * 0.0004;
  }
  var slope = keptSlope(p, t) * vec2f(0.8, mix(0.6, 0.1, fig)) * nearK;

  if (e > 0.01) {
    let xm = crossMark(p, 0.03, max(0.005, t)) * smoothstep(0.01, 0.03, e);
    col *= 1.0 - saturate(xm - 0.02) * 1.6 * mix(0.5, 1.0, fig);
    let mk = max(markAt(p, 0.035, max(0.008, t)), markAt(p, 0.016, max(0.004, t)) * 0.9) - fig * 0.14;
    let km = smoothstep(0.1, 0.2, mk);
    if (km > 0.0) {
      col = mix(col, cs * (1.0 + (wd.v - 1.0) * 0.3), km); slope = mix(slope, keptSlope(p, t), km); h *= 1.0 - km * 0.7;
    }
  }

  if (e > 0.012) {
    let nl = findNail(p, luma(c1), 0.011, 0.45);
    if (nl.z > 0.0) {
      let an = atan2(nl.y, nl.x); let dist = length(nl.xy);
      let rad = 0.0055 * (1.0 + 0.06 * sin(an * 3.0 + f32(s)) + 0.04 * sin(an * 5.0));
      let nail = fill(dist - rad, t) * nl.z;
      let rust = (1.0 - smoothstep(rad, rad * 1.8, dist)) * nl.z;
      col *= 1.0 - rust * 0.3;
      let dome = saturate(dist / rad);
      col = mix(col, vec3f(0.075, 0.062, 0.055) * (1.2 - 0.5 * dome * dome), nail);
      h = mix(h, -0.0006 + 0.0004 * (1.0 - dome * dome), nail); r = mix(r, -0.1, nail);
    }
  }
  d.color = col;
  d.rough = r; d.height = h * 1.3; d.slope = slope;
  d.variance = (1.0 - keep(0.0015, t)) * 0.004;
  return d;
}`;

export const PAINT =
  NOISE +
  GRAIN +
  /* wgsl */ `
var<private> wLo: f32; var<private> wHi: f32; var<private> pRef: f32; var<private> wRef: f32;
var<private> busyK: f32; var<private> seed0: u32; var<private> rubK: f32; var<private> narrowK: f32;
var<private> proneK: f32;

fn handled(rp: vec3f, n: vec3f, part: u32) -> f32 {
  let up = smoothstep(0.5, 0.9, n.y);
  let ax = abs(rp.x);
  let aisleEnd = 1.0 - smoothstep(0.95, 1.8, ax);
  let seats = 0.5 + 0.5 * cos((ax - 1.35) / 0.62 * 6.2832);
  let top = smoothstep(0.68, 0.84, rp.y);
  let seat = up * (1.0 - smoothstep(0.5, 0.6, rp.y)) * step(0.3, rp.y);
  let back = (1.0 - up) * smoothstep(0.5, 0.62, rp.y) * (1.0 - smoothstep(0.7, 0.8, rp.y)) * step(0.5, n.z);
  let low = 1.0 - smoothstep(0.05, 0.3, rp.y);
  return saturate(0.05 + seat * (0.25 + 0.6 * seats) + top * (0.3 + 0.5 * aisleEnd) + back * 0.45 * seats + aisleEnd * 0.3 * smoothstep(0.4, 0.8, rp.y) + low * 0.3 * seats);
}

fn inStripeZone(p: vec2f) -> f32 {
  if (fact.red.w < 0.5) { return 0.0; }
  let S = fact.stripe;
  let sd = max(max(S.x - p.y, p.y - S.y), max(S.z - p.x, p.x - S.w));
  return 1.0 - smoothstep(0.0, 0.025, sd);
}

fn placed(p0: vec2f) -> f32 {
  let bt = ch.n.w;
  let p = clamp(p0, vec2f(0.004), ch.at.zw - 0.004);
  let a = baseColor(p, max(0.014, bt * 2.0));
  let b = baseColor(p, max(0.04, bt * 3.0));
  let b1 = smoothstep(wLo - 0.02, wHi - 0.08, warmth(a));
  let b2 = smoothstep(wLo - 0.05, wHi - 0.12, warmth(b));
  return saturate(b1 * 0.7 + b2 * 0.6) * (1.0 - inStripeZone(p));
}
fn coverAt(p: vec2f) -> f32 {
  let pl = placed(p);
  let e = max(min(min(p.x, ch.at.z - p.x), min(p.y, ch.at.w - p.y)), 0.0);
  let arris = (1.0 - smoothstep(0.0, 0.02 + 0.035 * rubK, e)) * (1.0 - narrowK * 0.7);
  let most = (arris * (0.55 + 0.5 * rubK) + rubK * 0.45) * (0.7 + 0.6 * proneK) * (1.0 - narrowK);
  if (most <= max(pl, 0.05)) { return pl; }
  let group = smoothstep(0.4, 0.8, even(fbm(p * vec2f(2.2, 5.0), seed0 + 40u)));
  let extra = most * group * (1.0 - inStripeZone(p));
  return saturate(max(pl, extra));
}

struct Cell { edge: f32, r: vec4f, c: vec2f, r2: vec4f, c2: vec2f };
fn cellRand(h: vec4f) -> vec4f { return vec4f(h.zw, fract(h.xy * 7.31 + h.zw)); }
fn flakeCell(p: vec2f, size: vec2f, s: u32) -> Cell {
  let q = p / size; let i = floor(q); let f = q - i;
  var d1 = 9.0; var d2 = 9.0; var c1 = vec2f(0.0); var c2 = vec2f(0.0); var r1 = vec4f(0.0); var r2 = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let h = rnd4(vec2i(i + g), s);
    let o = g + 0.1 + 0.8 * h.xy - f; let d = dot(o, o);
    if (d < d1) { d2 = d1; c2 = c1; r2 = r1; d1 = d; c1 = o; r1 = h; } else if (d < d2) { d2 = d; c2 = o; r2 = h; }
  } }
  let n = normalize(c2 - c1 + vec2f(1e-5, 0.0));
  var o: Cell;
  o.edge = dot((c1 + c2) * 0.5, n) * length(n * size);
  o.r = cellRand(r1); o.r2 = cellRand(r2);
  o.c = (q + c1) * size; o.c2 = (q + c2) * size;
  return o;
}
fn flakeMargin(c: vec2f, r: vec4f, ang: f32, off: vec2f, bias: f32) -> f32 {
  return coverAt(rot(c - off, -ang)) - (0.5 + (mix(r.x, bias, 0.3) - 0.5) * mix(0.5, 0.3, busyK));
}
fn flakeOff(c: Cell, ang: f32, off: vec2f, bias: f32, soft: f32) -> f32 {
  let a = flakeMargin(c.c, c.r, ang, off, bias);
  if (c.edge >= soft) { return a; }
  let b = flakeMargin(c.c2, c.r2, ang, off, bias);
  return mix(0.5 * (a + b), a, smoothstep(0.0, soft, c.edge));
}
fn flakes(p: vec2f, s: u32) -> vec2f {
  let w = p + (vec2f(vn(p * vec2f(14.0, 30.0), s + 5u), vn(p * vec2f(14.0, 30.0) + 5.0, s + 6u)) - 0.5) * vec2f(0.024, 0.014)
            + (vec2f(vn(p * vec2f(40.0, 110.0), s + 1u), vn(p * vec2f(40.0, 110.0) + 5.0, s + 2u)) - 0.5) * vec2f(0.008, 0.004)
            + (vec2f(vn(p * vec2f(140.0, 360.0), s + 3u), vn(p * vec2f(140.0, 360.0) + 5.0, s + 4u)) - 0.5) * vec2f(0.0016, 0.0008);
  let big = flakeCell(w, vec2f(0.06, 0.024), s + 10u);
  let here = coverAt(w);
  let mb = mix(coverAt(big.c), here, 0.3) - 0.5;
  if (mb > 0.42) { return vec2f(-0.01, big.r.z); }
  if (mb < -0.47 && here < 0.05) { return vec2f(0.01, 0.0); }
  let ang = (big.r.w - 0.5) * 0.25;
  let sz = vec2f(0.04, 0.012) * (0.7 + 0.8 * big.r.y * big.r.y) * mix(1.0, 0.8, busyK);
  let off = big.r.zw * 3.0;
  let mid = flakeCell(rot(w, ang) + off, sz, s + 20u);
  var m = flakeOff(mid, ang, off, big.r.x, 0.0025);
  var id = mid.r.z;
  let rag = (vn(w * vec2f(22.0, 90.0), s + 40u) - 0.5) * 0.4 + (vn(w * vec2f(60.0, 260.0), s + 41u) - 0.5) * 0.24 + (vn(w * vec2f(200.0, 700.0), s + 42u) - 0.5) * 0.1;
  let field = here - 0.5 + rag;
  m = mix(field, m + rag * 0.4, 0.65);
  if (abs(m) < 0.2) {
    let sm = flakeCell(rot(w, -ang) + 3.7, vec2f(0.02, 0.007), s + 30u);
    let k = smoothstep(0.0, 0.0012, sm.edge);
    m += (mix(0.5 * (sm.r.x + sm.r2.x), sm.r.x, k) - 0.5) * 0.24;
    id = mix(id, sm.r.z, 0.3);
  }
  return vec2f(clamp(-m * 0.012, -0.01, 0.01), id);
}

fn dashes(q: vec2f, pitch: f32, len: f32, dens: f32, t: f32, s: u32) -> f32 {
  let k = keep(pitch * 1.3, t);
  if (dens <= 0.001) { return 0.0; }
  let mean = dens * 0.3;
  if (k <= 0.0) { return mean; }
  let y = q.y / pitch; let row = i32(floor(y)); let fy = fract(y) - 0.5;
  let hr = rnd4(vec2i(row, 1), s);
  let L = len * (0.5 + 1.0 * hr.x);
  let u = q.x / L + hr.y * 20.0; let seg = i32(floor(u));
  let h = rnd4(vec2i(seg, row), s + 3u);
  var v = 0.0;
  if (h.w < dens) {
    let half = 0.2 + 0.3 * h.x; let ctr = 0.5 + (h.y - 0.5) * (1.0 - 2.0 * half);
    let a = (fract(u) - ctr) / half;
    if (abs(a) < 1.0) {
      let tp = sqrt(1.0 - a * a);
      let w = pitch * (0.08 + 0.24 * h.z) * tp * (0.5 + 1.0 * l1(q.x / (L * 0.15), row, s + 4u));
      v = band((fy - (h.z - 0.5) * 0.2) * pitch, w, max(t, pitch * 0.12)) * (0.35 + 0.65 * fract(h.x * 7.0)) * (0.5 + 0.5 * tp);
    }
  }
  return mix(mean, v, k);
}

fn planks(y: f32, w: f32, s: u32) -> vec4f {
  let n = max(round(w / 0.15), 1.0);
  if (n < 1.5) { return vec4f(min(y, w - y), 0.0, w, y / w); }
  let pw = w / n;
  var a = 0.0; var b = w; var k = 0.0;
  for (var i = 1; i < 5; i++) {
    if (f32(i) >= n) { break; }
    let j = (f32(i) + (rnd(vec2i(i, 31), s) - 0.5) * 0.25) * pw;
    if (j < y) { a = j; k = f32(i); } else { b = min(b, j); }
  }
  return vec4f(min(y - a, b - y), k, b - a, (y - a) / (b - a));
}

fn streaks(q: vec2f, pitch: f32, len: f32, dens: f32, t: f32, s: u32) -> f32 {
  if (dens <= 0.001) { return 0.0; }
  let y = q.y / pitch; let row = i32(floor(y)); let fy = fract(y);
  let hr = rnd4(vec2i(row, 1), s);
  let L = len * (0.5 + 1.0 * hr.x);
  let u = q.x / L + hr.y * 20.0; let seg = i32(floor(u));
  let h = rnd4(vec2i(seg, row), s + 3u);
  if (h.w >= dens) { return 0.0; }
  let half = 0.2 + 0.3 * h.x; let ctr = 0.5 + (h.y - 0.5) * (1.0 - 2.0 * half);
  let a = (fract(u) - ctr) / half;
  if (abs(a) >= 1.0) { return 0.0; }
  let tp = 1.0 - a * a;
  let c = 0.5 + (h.z - 0.5) * 0.3;
  let w0 = (0.12 + 0.22 * fract(h.z * 5.3)) * sqrt(tp) * (0.6 + 0.8 * l1(q.x / (L * 0.12), row, s + 4u));
  let e = clamp(t / pitch, 0.03, 0.3);
  return (1.0 - smoothstep(w0 - e, w0 + e, abs(fy - c))) * (0.45 + 0.55 * fract(h.x * 7.0)) * smoothstep(0.0, 0.3, tp);
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let s0 = u32(ch.o.w * 65535.0); let t = texel;
  let L = ch.at.z; let W = ch.at.w;
  let bt = max(ch.n.w, t);
  let c0 = baseColor(p, bt);
  let c1 = baseColor(p, max(0.012, bt * 2.0));
  let c2 = baseColor(p, max(0.04, bt * 3.0));
  let cb = broadColor(p, 0.16);
  let l0 = luma(c0); let l1 = max(luma(c1), 0.02); let l2 = max(luma(c2), 0.02); let lb = max(luma(cb), 0.02);
  let rp = roomPos(p);

  var y0 = 0.0; var y1 = W; var bi = 0u;
  for (var i = 0; i < 3; i++) {
    let j = fact.joint[i]; if (j <= 0.0) { continue; }
    if (j < p.y) { y0 = max(y0, j); bi += 1u; } else { y1 = min(y1, j); }
  }
  let s = s0 + bi * 7919u;
  let w = y1 - y0; let bp = vec2f(p.x, p.y - y0);

  let whole = smoothstep(0.6, 0.85, fact.mean.w);
  let paintRef = mix(fact.paint.rgb, vec3f(0.502, 0.517, 0.523), smoothstep(0.08, 0.2, warmth(fact.paint.rgb)));
  let woodRef = select(vec3f(0.30, 0.225, 0.19), mix(vec3f(0.30, 0.225, 0.19), fact.wood.rgb, 0.6 * (1.0 - fact.red.w)), fact.wood.r > 0.0);
  let w0 = warmth(paintRef); let w1 = max(warmth(woodRef), w0 + 0.3);
  let lo = w0 + 0.22 * (w1 - w0); let hi = w0 + 0.75 * (w1 - w0);
  wLo = lo; wHi = hi; pRef = luma(paintRef); wRef = luma(woodRef);
  let b1 = smoothstep(lo, hi, warmth(c1));
  let b2 = smoothstep(lo - 0.03, hi - 0.05, warmth(c2));
  let bb = smoothstep(lo - 0.05, hi - 0.08, warmth(cb));
  let stripeZone = max(inStripeZone(p), smoothstep(1.3, 1.5, max(redness(c1), redness(c2))));

  let ex = min(p.x, L - p.x); let ey = min(p.y, W - p.y); let e = min(ex, ey);
  let rub = handled(rp, ch.n.xyz, part);
  let prone = rnd(vec2i(i32(s), 9), 3u);
  let zone = even(fbm(p * vec2f(2.2, 5.0), s0 + 40u));
  let narrow = 1.0 - smoothstep(0.03, 0.08, min(W, L));
  busyK = smoothstep(0.13, 0.19, fact.joint.w); seed0 = s0; rubK = rub; narrowK = narrow;
  proneK = rnd(vec2i(i32(s0), 9), 3u);

  ringScale = mix(1.3, 1.2, whole);
  wildK = mix(2.2, 1.0, whole);
  if (whole > 0.5 && w > 0.1) { taperK = clamp(0.1 / max(L, 0.5), 0.05, 0.13); }
  let f = figure(bp, w, L, t, s, mix(0.0, 0.15, whole), mix(0.7, 1.0, whole));
  let fl = f.flow;
  let polish = rub * 0.8;
  let wz = even(fbm(bp * vec2f(5.0, 10.0), s + 161u));
  let wd = softwood(bp, f, t, s, mix(0.45 + 0.9 * wz, 0.5 + 0.6 * wz, whole) * mix(1.0, 0.6, narrow), mix(1.0, 0.7, polish) * mix(1.0, 0.6, max(whole, narrow)));

  if (whole > 0.5) {
    let gain = clamp(mix(l2, lb, 0.5) / wRef, 0.6, 1.5) * 0.95;
    var woodC = tintWood(mix(hue(woodRef), hue(c2), b2 * 0.5) * wRef * gain, wd);
    let wthr = even(fbm(bp * vec2f(4.0, 9.0), s + 160u));
    woodC = mix(woodC, vec3f(luma(woodC)) * 1.15, smoothstep(0.4, 1.0, wthr) * 0.4);
    woodC *= 1.0 + (wthr - 0.5) * 0.28 + (fbm4(bp * vec2f(14.0, 30.0), s + 162u) - 0.5) * 0.4;
    let fz0 = far(t);
    woodC *= 1.0 + fz0 * ((smoothstep(0.3, 0.7, n1(f.c * 0.3, 41, s)) - 0.5) * 0.7 + (even(fbm(bp * vec2f(3.0, 12.0), s + 164u)) - 0.5) * 0.35);
    woodC *= 1.0 + polish * 0.06;
    var h = wd.h;
    let sp = ringChecks(bp, f, 0.11 * (0.3 + zone) * (1.0 - narrow), 0.16, 0.0007, t, s + 150u);
    woodC *= 1.0 - sp.x * 0.65; h -= sp.x * 0.0015;
    var slope = vec2f(0.0);
    if (e > 0.01) {
      let km = smoothstep(0.14, 0.26, markAt(p, 0.035, max(0.008, t)));
      if (km > 0.0) { woodC = mix(woodC, crispBase(p, t, s, 1.0), km); slope = keptSlope(p, t) * km; h *= 1.0 - km; }
    }
    d.color = woodC * 1.01;
    d.rough = 0.05 + wd.r - polish * 0.15; d.height = h * 0.75; d.slope = slope;
    d.variance = (1.0 - keep(0.0015, t)) * 0.004;
    return d;
  }

  let trust = 1.0 - smoothstep(0.0022, 0.0035, ch.n.w);
  var carve = 0.0;
  if (trust > 0.0) {
    var exn = 0.0;
    for (var i = 0; i < 6; i++) {
      let a = f32(i) * 1.047; exn = max(exn, abs(baseNormal(p + vec2f(cos(a), sin(a)) * 0.004, 0.004).x));
    }
    carve = smoothstep(0.1, 0.2, exn) * trust;
  }
  let cs = crispBase(p, t, s0, 1.3 + carve);
  let ao = keptAO(p, t);
  let mark = smoothstep(0.06, 0.2, 1.0 - l0 / l2);

  let cov = coverAt(p);
  let kc = 1.0 - smoothstep(0.006, 0.012, t);
  var sd = 1.0; var fid = 0.0;
  let patchy = max(max(b2, bb * 1.5), cov) ;
  let open = (1.0 - stripeZone) * (1.0 - carve);
  if (kc > 0.0 && open > 0.0 && (patchy > 0.02 || (zone > 0.3 && rub > 0.2) || e < 0.07)) { let fa = flakes(p, s0 + 100u); sd = fa.x; fid = fa.y; }
  let hard = fill(sd, t) * open * kc;
  let coat = 1.0 - hard;
  let live = kc * open * (0.4 + 0.6 * vn(p * 90.0, s0 + 9u)) * (1.0 - 0.6 * busyK);
  let lipIn = (1.0 - smoothstep(0.0, max(0.0009, t * 1.2), sd)) * step(0.0, sd) * live;
  let lipOut = (1.0 - smoothstep(0.0, max(0.0014, t * 1.5), -sd)) * step(sd, 0.0) * live;

  let own = smoothstep(lo, hi, warmth(cs));
  let wbase = mix(woodRef * clamp(l2 / mix(pRef, wRef, b2), 0.75, 1.3), mix(c1, cs, mix(0.5, 1.0, busyK)), max(own * 0.85, busyK * 0.9));
  var ww = wd; ww.v = max(1.0 + (wd.v - 1.0) * mix(1.0, 0.6, busyK), 0.6);
  var woodC = tintWood(wbase * (0.97 + 0.06 * fid), ww);
  woodC *= 1.0 + (fbm4(bp * vec2f(18.0, 40.0), s + 163u) - 0.5) * mix(0.5, 0.2, busyK);
  woodC *= 1.0 - lipOut * 0.3;
  woodC *= 1.0 + polish * 0.04;

  let smear = smoothstep(lo, hi, warmth(c1)) * kc * open * (1.0 - mark * 0.7);
  let film = mix(cs, hue(paintRef) * clamp(max(l0, l2), pRef * 0.7, pRef * 1.1) * mix(1.0, clamp(l0 / l1, 0.7, 1.2), 0.8), smear * 0.6 * (1.0 - busyK));
  let body = even(fbm4(vec2f(p.x * 2.5, p.y * 7.0), s + 120u));
  let worn = saturate(smoothstep(0.4, 0.95, body * 0.65 + rub * 0.55 + b2 * 0.6 - 0.05)) * (1.0 - carve);
  let bq = vec2f(p.x, p.y + 0.012 * sin(p.x * 2.3 + f32(s % 11u)) + (vn(p * 3.0, s) - 0.5) * 0.03);
  let brushZone = smoothstep(0.45, 0.9, even(vn(p * vec2f(1.8, 9.0), s + 121u)));
  let brush = (fibres(bq, 0.003, 0.15, t, s + 122u) * 0.6 + fibres(bq + 2.0, 0.008, 0.3, t, s + 126u) * 0.7) * (0.15 + 0.85 * brushZone);
  let clump = smoothstep(0.3, 0.75, vn(vec2f(p.x * 10.0, p.y * 35.0), s + 135u));
  let show = (0.15 + 0.6 * worn) * (0.3 + 1.0 * clump);
  let dq = fl + vec2f(0.0, (vn(p * vec2f(6.0, 20.0), s + 138u) - 0.5) * 0.006);
  let dd = saturate(0.04 + worn) * (0.25 + 0.75 * clump) * (1.0 - carve) * (1.0 - 0.5 * busyK);
  let d1 = dashes(dq, 0.003, 0.09, dd * 0.8, t, s + 141u);
  let d2 = dashes(dq + 3.3, 0.006, 0.14, dd * 0.6, t, s + 142u);
  let d3 = dashes(dq + 7.1, 0.002, 0.04, dd * 0.6, t, s + 143u);
  let d4 = dashes(dq + 5.7, 0.014, 0.3, dd * 0.5, t, s + 145u);
  let scuff = max(max(max(d1, d2 * 0.8), d3 * 0.8), d4 * 0.7);
  let fine = (fbm(p * 250.0, s + 146u) - 0.5) * keep(0.002, t);
  var pv = 1.0 + brush * 0.05 + fine * 0.08 + (wd.v - 1.0) * show * 0.45;
  pv *= 1.0 - scuff * 0.3 * (1.0 + 0.3 * far(t)) + dd * 0.05;
  var paintC = film * pv;
  let through = saturate(scuff * worn * 0.6) * (1.0 - stripeZone);
  paintC = mix(paintC, mix(paintC, woodC, 0.5), through);
  paintC *= 1.0 + lipIn * 0.12;

  let fz = smoothstep(0.0004, 0.0014, t);
  let mk = mix(0.55, 1.0, fz) * (1.0 - carve * 0.7);
  let pl = planks(bp.y, w, s);
  let ps = s + u32(pl.y) * 3571u + 17u;
  let pr = rnd4(vec2i(i32(ps), 77), 5u);
  let wide = step(1.5, round(w / 0.15));
  let alt = select(-1.0, 1.0, (u32(pl.y) + bi + s0) % 2u == 0u);
  let btone = alt * (0.5 + 0.5 * pr.x) * select(0.7, 1.0, wide > 0.5 || w < W - 0.01);
  paintC *= (1.0 + btone * 0.2 * mk) * mix(vec3f(1.0), vec3f(1.03, 1.0, 0.96), saturate(-btone) * mk);
  let gq = vec2f(p.x, bp.y + (vn(vec2f(p.x * 1.5, pl.y * 3.0), ps) - 0.5) * 0.05);
  let arch = sqrt((pl.w - 0.5) * (pl.w - 0.5) * pl.z * pl.z + 0.002 + 0.0015 * sin(p.x * 2.0 + pr.z * 6.0)) + (gq.y - bp.y) * 0.4;
  let gb = (smoothstep(0.4, 0.6, n1(arch * 32.0, 3, ps)) - 0.5) * 1.1 + (n1(arch * 70.0 + gq.x, 4, ps) - 0.5) * 0.7;
  let gAlong = smoothstep(0.3, 0.7, vn(vec2f(p.x * 2.5, pl.y * 5.0 + gq.y * 8.0), ps + 1u));
  let bands = gb * (0.3 + 0.7 * gAlong) * (0.6 + 0.7 * pr.y);
  paintC *= 1.0 + bands * 0.5 * mk * (1.0 - stripeZone * 0.5);
  let gz = smoothstep(0.35, 0.75, even(fbm(vec2f(bp.x * 2.5, bp.y * 7.0), s + 170u)) * 0.85 + rub * 0.35 + b2 * 0.4);
  let lowEdge = 1.0 - smoothstep(0.0, 0.05, pl.x);
  let gd = saturate(gz * (0.7 + 0.5 * lowEdge) + lowEdge * 0.25) * open * (1.0 - narrow * 0.5);
  let sq = vec2f(p.x, gq.y);
  let g1 = streaks(sq, 0.04, 0.5, gd * 0.8, t, s + 171u);
  let g2 = streaks(sq + 4.1, 0.022, 0.3, gd * 0.6, t, s + 172u);
  let g3 = streaks(sq + 9.3, 0.065, 0.7, gd * 0.6, t, s + 174u);
  let brk = 0.7 + 0.6 * vn(vec2f(p.x * 12.0, p.y * 200.0), s + 173u);
  let run = saturate(max(max(g1, g2 * 0.9), g3 * 0.8) * brk);
  let gk = mix(0.5, 1.0, fz);
  let bareC = mix(paintC * vec3f(0.58, 0.54, 0.51), woodRef * clamp(l2 / pRef, 0.7, 1.2) * 0.9, 0.6);
  paintC = mix(paintC, bareC, run * 0.75 * gk);
  let seatX = (abs(rp.x) - 1.35) / 0.62 + (rnd(vec2i(i32(rp.z * 3.0), 5), 91u) - 0.5) * 0.3;
  let seatI = i32(floor(seatX + 0.5));
  let sr = rnd4(vec2i(seatI, i32(floor(rp.z * 1.6))), 93u);
  let span = (1.0 - smoothstep(0.12, 0.42, abs(seatX - f32(seatI)) + (sr.x - 0.5) * 0.2)) * step(0.25, sr.y);
  let aisleK = 1.0 - smoothstep(1.0, 1.5, abs(rp.x));
  let place = saturate(max(span * (0.45 + 0.55 * sr.z), aisleK * 0.8));
  let across2 = 1.0 - smoothstep(0.1, 0.5, abs(pl.w - (0.3 + 0.4 * sr.w)));
  let wz2 = fbm(vec2f(p.x * 5.0, p.y * 22.0), s + 180u) - 0.5;
  let wz3 = vn(vec2f(p.x * 14.0, p.y * 120.0), s + 181u) - 0.5;
  let wf = place * (0.35 + 0.65 * across2) * (0.6 + 0.6 * max(rub, 0.3)) + wz2 * 0.9 + wz3 * 0.25 - 0.42;
  let we = 0.08;
  let thin = smoothstep(-we, we, wf) * open * (1.0 - narrow) * smoothstep(0.05, 0.1, pl.z);
  let thinIn = 0.55 + 0.45 * smoothstep(0.3, 0.7, vn(vec2f(p.x * 8.0, p.y * 90.0), s + 182u));
  paintC = mix(paintC, mix(paintC, bareC, 0.75) * (1.0 + (wd.v - 1.0) * 0.8), thin * thinIn * 0.6);
  let sideI = i32(pl.y) * 2 + select(0, 1, pl.w > 0.5);
  let along = smoothstep(0.4, 0.7, n1(p.x * 3.0, sideI, s + 175u) * 0.7 + n1(p.x * 11.0, sideI, s + 176u) * 0.3 + rub * 0.2);
  let reachE = (0.012 + 0.05 * along) * (0.7 + 0.6 * lv(vec2f(p.x * 40.0, p.y * 120.0), s + 177u));
  let rim = (1.0 - smoothstep(reachE * 0.5, reachE + t, pl.x)) * along * open * (1.0 - narrow);
  paintC = mix(paintC, bareC * 0.92, rim * 0.85 * gk);
  let inner = wide * step(0.004, min(bp.y, w - bp.y));
  let seam = band(pl.x, 0.0018, t) * inner * (0.5 + 0.5 * n1(p.x * 4.0, i32(pl.y), s + 178u)) * (1.0 - carve) * (1.0 - stripeZone);
  paintC *= 1.0 - seam * 0.55;
  let lc = clamp(l0 / max(mix(l2, lb, 0.5), 0.05), 0.6, 1.4);
  paintC *= pow(lc, mix(0.15, 0.7, fz) * (0.6 + 0.8 * gz) * (1.0 - stripeZone));
  paintC *= 1.0 + (mix(0.16, 0.11, fz) * gk + 0.03 + 0.08 * busyK) * open;
  var col = mix(paintC, woodC, hard);
  var h = coat * 0.001 * kc * (1.0 - 0.6 * busyK) + wd.h * mix(0.1 + 0.6 * show, 1.0, hard) * (1.0 - carve) + brush * 0.00008 * coat - scuff * 0.00025 * coat - (run * 0.002 + rim * 0.0015 + thin * 0.0006) * coat - seam * 0.0015 + bands * 0.003 * mk * coat;
  let cup = (pl.w - 0.5) * 2.0; h += cup * cup * (pr.w - 0.3) * 0.012 * mk * smoothstep(0.06, 0.12, pl.z);
  var r = mix(-polish * 0.08 + brush * 0.03 + wd.r * (0.2 + worn * 0.6) + scuff * 0.08, 0.05 + wd.r - polish * 0.12, hard);

  let age = smoothstep(0.65, 0.95, even(fbm(p * vec2f(2.0, 5.0) + 9.0, s + 130u))) * (0.4 + 0.6 * prone);
  let near = saturate(b2 * 2.0 + bb) * open;
  let crd = saturate(age * 0.3 + near * 0.3) * (1.0 - 0.8 * busyK);
  if (crd > 0.02 && coat > 0.0 && t < 0.003) {
    let cl2 = smoothstep(0.35, 0.65, vn(p * vec2f(14.0, 30.0), s + 136u));
    if (crd * cl2 > 0.02) {
      let cq = fl + vec2f(0.0, (vn(p * vec2f(25.0, 60.0), s) - 0.5) * 0.003);
      let cr = strokes(cq, vec2f(0.05, 0.014), 0.04, 0.00035, 0.12, crd * cl2 * 0.8, 0.0015, t, s + 131u);
      let cr2 = strokes(cq + 1.3, vec2f(0.02, 0.011), 0.014, 0.00028, 0.3, crd * cl2 * 0.3, 0.001, t, s + 137u);
      let c = max(cr.v, cr2.v * 0.8) * coat;
      col *= 1.0 - c * 0.4; h -= c * 0.0005; r += c * 0.1;
    }
  }

  let mref = max(luma(fact.mean.rgb), 0.05);
  let rel = clamp(luma(col) / mref, 0.45, 1.7);
  let emph = (0.1 + 0.15 * saturate(max(thin, gz))) * (1.0 - stripeZone * 0.7);
  col *= pow(rel, emph) * (1.0 + emph * mix(0.1, 0.4, busyK)) * mix(1.0, 1.0 + btone * 0.1, hard);
  d.color = col;
  d.cavity = mix(1.0, ao, carve * 0.3);
  d.slope = keptSlope(p, t) * (0.25 + 0.25 * carve) * (1.0 - hard * (1.0 - busyK));
  d.rough = r; d.height = h * 0.75;
  d.variance = (1.0 - keep(0.0015, t)) * 0.004;
  return d;
}`;
