import { NOISE } from './noise.js';
import { GRAIN } from './wood.js';

const face = { minArea: 0.01, minSide: 0.03 };
export const FAMILIES = [
  { re: /^paint:beam_paint/, detail: 'timber', kind: 2, keep: 1, opts: face },
  { re: /^wood:ceiling/, detail: 'timber', kind: 3, keep: 1, opts: { minArea: 0.3, minSide: 0.1 } },
  { re: /^wood:benches/, detail: 'joinery', kind: 4, keep: 1, opts: { minArea: 0.08, minSide: 0.06 } },
  { re: /^paint:wall_e/, detail: 'boards', kind: 5, keep: 1, opts: face },
  { re: /^paint:wall_[ns]/, detail: 'boards', kind: 9, keep: 1, opts: face },
  { re: /^fittings:piano/, detail: 'joinery', kind: 8, keep: 1, opts: face },
];

const COMMON =
  NOISE +
  GRAIN +
  /* wgsl */ `
fn authored(p: vec2f, t: f32, amt: f32) -> vec3f {
  let bt = max(ch.n.w, t);
  let c = baseColor(p, bt);
  let k = 1.0 - smoothstep(0.45, 1.0, t / ch.n.w);
  if (k <= 0.0 || amt <= 0.0) { return c; }
  let r = bt * 1.4;
  let a = baseColor(p + vec2f(r, 0.0), bt); let b = baseColor(p - vec2f(r, 0.0), bt);
  let u = baseColor(p + vec2f(0.0, r), bt); let v = baseColor(p - vec2f(0.0, r), bt);
  let lo = min(min(min(a, b), min(u, v)), c); let hi = max(max(max(a, b), max(u, v)), c);
  return clamp(c + (c - (a + b + u + v) * 0.25) * amt * k, lo, hi);
}
fn ownFigure(p: vec2f, t: f32, a: f32, b: f32) -> f32 {
  let l1v = luma(baseColor(p, max(a, t))); let l2v = luma(broadColor(p, b));
  return clamp(l1v / max(l2v, 0.02) - 1.0, -0.3, 0.3);
}
fn wideK(t: f32) -> f32 { return smoothstep(0.0004, 0.0016, t); }
fn sgn(v: f32) -> f32 { return v * 2.0 - 1.0; }
fn zone(p: vec2f, s: u32) -> f32 { return even(fbm(p, s)); }
fn seedOf() -> u32 {
  let a = vec3i(floor(ch.o.xyz * 20.0 + 0.5)); return (h2u(a.xy, u32(a.z + 1000) + u32(ch.at.z * 50.0)) & 0xffffu) + 101u;
}
fn warmTint(k: f32) -> vec3f { return max(vec3f(1.0) + k * vec3f(0.10, -0.005, -0.15), vec3f(0.6)); }

fn fineGrain(f: Fig, wd: Wood, t: f32, s: u32, K: f32) -> f32 {
  let fr = fract(f.c); let id = i32(floor(f.c));
  let h = rnd4(vec2i(id, 11), s);
  let lw = 0.15 + 0.3 * h.x;
  let e = clamp(t / f.pitch, 0.02, 0.3);
  let rise = smoothstep(1.0 - lw - 0.3, 1.0 - lw * 0.4, fr) * (1.0 - smoothstep(1.0 - e, 1.0, fr));
  let mean = lw * 0.7 + 0.15 - e * 0.5 - 0.01;
  let st = 0.5 + 0.8 * h.y;
  let k = smoothstep(1.5, 3.5, f.pitch / t) * (1.0 - smoothstep(0.025, 0.06, f.pitch)) * mix(0.4, 1.0, smoothstep(0.3, 0.8, f.along));
  let vary = 0.6 + 0.8 * vn(vec2f(f.flow.x * 5.0, f.c * 0.5), s + 19u);
  return ((mean - rise) * 0.45 * st * vary * k + wd.fib * 0.1) * K;
}
var<private> leanK: f32 = 0.8;
fn growth(f: Fig, q: vec2f, sp: f32, t: f32, s: u32) -> f32 {
  let lean = clamp(f.flow.y - q.y, -0.2, 0.2) * leanK;
  let w = (q.y + lean) / sp + f32(s % 7u);
  let ph = w + (n1(w * 0.9, 51, s) - 0.5) * 0.7 + (vn(vec2f(q.x * 2.0, w * 0.4), s + 50u) - 0.5) * leanK;
  let cyc = floor(ph); let fr = ph - cyc;
  let hr = rnd4(vec2i(i32(cyc), 52), s);
  let sk = pow(fr, 0.7 + 0.8 * hr.x);
  let a = clamp(sin(sk * 6.2832) * 1.3, -1.0, 1.0) * (0.35 + 0.75 * hr.y);
  let along = smoothstep(0.25, 0.75, n1(q.x * 1.8 + hr.z * 30.0, i32(cyc), s + 54u));
  let b = sin(ph * 6.2832 * 2.1 + 5.0 * n1(q.x * 3.0, 53, s));
  let k = smoothstep(2.0, 5.0, sp / 2.1 / t);
  return (a * 1.1 * (0.2 + 0.9 * along) + b * 0.3 * k * (1.0 - along * 0.6));
}

fn runs(q: vec2f, pitch: f32, len: f32, dens: f32, t: f32, s: u32) -> f32 {
  if (dens <= 0.001) { return 0.0; }
  let y = q.y / pitch; let row = i32(floor(y)); let fy = fract(y);
  let hr = rnd4(vec2i(row, 1), s);
  let L = len * (0.6 + 0.8 * hr.x);
  let u = q.x / L + hr.y * 20.0; let seg = i32(floor(u));
  let h = rnd4(vec2i(seg, row), s + 3u);
  let on = smoothstep(h.w * 0.8, h.w * 0.8 + 0.25, dens);
  if (on <= 0.0) { return 0.0; }
  let half = (0.22 + 0.28 * h.x) * (0.5 + 0.5 * on); let ctr = 0.5 + (h.y - 0.5) * (1.0 - 2.0 * half);
  let a = (fract(u) - ctr) / half;
  if (abs(a) >= 1.0) { return 0.0; }
  let tp = 1.0 - a * a;
  let c = 0.5 + (h.z - 0.5) * 0.25;
  let w0 = (0.12 + 0.2 * fract(h.z * 5.3)) * sqrt(tp) * (0.6 + 0.8 * l1(q.x / (L * 0.1), row, s + 4u)) * (0.4 + 0.6 * on);
  let e = clamp(max(t / pitch, w0 * 0.45), 0.04, 0.35);
  let k = smoothstep(1.5, 4.0, pitch / t);
  let inner = 0.65 + 0.7 * mix(0.5, vn(vec2f(q.x / (L * 0.2), y * 5.0), s + 5u), keep(pitch * 0.25, t));
  return mix(0.2 * dens, (1.0 - smoothstep(w0 - e, w0 + e, abs(fy - c))) * (0.45 + 0.55 * fract(h.x * 7.0)) * smoothstep(0.0, 0.5, tp) * on * inner, k);
}

fn split(q: vec2f, y0: f32, x0: f32, x1: f32, wid: f32, wander: f32, t: f32, s: u32) -> vec3f {
  let u = (q.x - x0) / (x1 - x0);
  if (u <= 0.0 || u >= 1.0) { return vec3f(0.0, 0.0, 1.0); }
  let yc = y0 + (n1(q.x * 3.0, 61, s) - 0.5) * wander + (n1(q.x * 11.0, 62, s) - 0.5) * wander * 0.3 + (l1(q.x * 60.0, 63, s) - 0.5) * wid * 0.8;
  let d = q.y - yc;
  if (abs(d) > wid * 8.0 + t * 2.0) { return vec3f(0.0, 0.0, d); }
  let tp = pow(sin(u * 3.14159), 0.7);
  let w = wid * tp * (0.55 + 0.9 * n1(q.x * 9.0, 64, s)) * (0.8 + 0.4 * l1(q.x * 90.0, 65, s));
  let v = band(d, max(w, 1e-6), t);
  let sh = (1.0 - smoothstep(0.0, w * 5.0 + t, abs(d) - w)) * tp;
  return vec3f(v, sh, d);
}

fn hewn(q: vec2f, w: f32, pitch: f32, dens: f32, t: f32, s: u32) -> vec3f {
  if (dens <= 0.01) { return vec3f(0.0); }
  let x = q.x / pitch;
  let i0 = floor(x);
  var o = vec3f(0.0);
  for (var j = -1; j <= 1; j++) {
    let i = i0 + f32(j); let r = rnd4(vec2i(i32(i), 71), s); let r2 = rnd4(vec2i(i32(i), 72), s);
    let on = smoothstep(r.w * 0.7, r.w * 0.7 + 0.3, dens);
    if (on <= 0.0) { continue; }
    let cy = 0.2 + 0.6 * r.z; let hw = 0.35 + 0.35 * r.x;
    let v = (q.y / w - cy) / hw;
    let across = 1.0 - smoothstep(0.3, 1.1, abs(v));
    if (across <= 0.0) { continue; }
    let len = 0.7 + 0.4 * r2.x;
    let rag = (n1(q.y * 70.0, i32(i), s + 73u) - 0.5) * 0.12 + (l1(q.y * 350.0, i32(i), s + 74u) - 0.5) * 0.05 * keep(0.003, t);
    let u = (x - i - 0.4 * r2.y + 0.1) / len + v * v * 0.2 + (r.y - 0.5) * 0.4 * v + rag;
    if (u < 0.0 || u > 1.3) { continue; }
    let depth = (0.5 + 0.7 * r2.z) * on * across;
    let wall = clamp(max(0.22, t * 2.5 / pitch), 0.22, 0.4);
    let prof = smoothstep(0.0, 0.8, u) * (1.0 - smoothstep(1.0 - wall, 1.0 + wall, u));
    o.x = min(o.x, -prof * depth);
    let brk = 0.5 + 1.0 * n1(q.y * 160.0, i32(i), s + 75u) * keep(0.006, t) + 0.5 * (1.0 - keep(0.006, t));
    let sw = sin(saturate(u / 1.25) * 6.2832) * select(1.0, -1.0, r2.w > 0.6);
    o.y += sw * depth * brk;
    o.z = max(o.z, smoothstep(0.75, 1.0, u) * (1.0 - smoothstep(1.0, 1.2, u)) * depth);
  }
  return o;
}

fn passes(q: vec2f, wid: f32, len: f32, t: f32, s: u32) -> vec3f {
  let y = q.y / wid + 0.25 * sin(q.x * 5.0 + f32(s % 13u)) + (n1(q.x * 3.0, 81, s) - 0.5) * 0.5;
  let row = i32(floor(y)); let fy = fract(y);
  var acc = 0.0; var lap = 0.0; var load = 0.0;
  for (var j = -1; j <= 1; j++) {
    let rr = row + j;
    let hr = rnd4(vec2i(rr, 82), s);
    let L = len * (0.7 + 0.6 * hr.x);
    let u = q.x / L + hr.y * 9.0;
    let seg = i32(floor(u)); let fu = fract(u);
    let h = rnd4(vec2i(seg, rr), s + 83u); let h2 = rnd4(vec2i(seg + 1, rr), s + 83u);
    let sg = select(-1.0, 1.0, ((rr + seg) & 1) == 0);
    let tone = mix(sg * (0.2 + 0.8 * h.x), -sg * (0.2 + 0.8 * h2.x), smoothstep(0.85, 1.0, fu));
    let off = y - (f32(rr) + 0.5 + (h.y - 0.5) * 0.2);
    let half = 0.5 + 0.15 * h.z;
    let br = (n1((q.y) * 260.0 + f32(rr) * 3.1, seg, s + 84u) - 0.5) * 0.25 * keep(0.004, t);
    let e = max(0.12, t / wid);
    let m = 1.0 - smoothstep(half - e, half + e, abs(off) + br);
    let dry = 1.0 - 0.5 * fu * h.w;
    acc += tone * m * dry;
    load += m * dry;
    lap = max(lap, (1.0 - smoothstep(0.0, 0.1 + e, abs(abs(off) + br - half))) * step(0.4, h.w));
  }
  return vec3f(clamp(acc, -1.2, 1.2), lap, load);
}
`;

const CEILING = [
  -4.4, -4.21, -4.03, -3.85, -3.65, -3.47, -3.27, -3.06, -2.87, -2.67, -2.48, -2.32, -2.15, -1.97, -1.8, -1.64, -1.45,
  -1.25, -1.06, -0.87, -0.69, -0.5, -0.31, -0.13, 0.07, 0.25, 0.42, 0.59, 0.75, 0.92, 1.08, 1.27, 1.46, 1.63, 1.8, 1.97,
  2.17, 2.34, 2.51, 2.69, 2.86, 3.05, 3.25, 3.44, 3.6, 3.78, 3.97, 4.15, 4.33, 4.53,
];
const CEILING_TONE = [
  -0.08, 0.12, 0.22, -0.3, -0.14, 0.18, 0.01, 0.19, 0.09, 0.19, -0.3, -0.17, 0.13, 0.01, 0.27, -0.05, -0.3, -0.05, 0.21,
  -0.09, 0.17, -0.15, -0.3, 0.17, -0.19, 0.17, 0.07, -0.3, 0.07, 0.17, 0.03, -0.3, 0.03, 0.17, -0.09, 0.17, -0.01, 0.19,
  -0.01, 0.19, -0.07, -0.3, 0.12, -0.06, 0.3, 0.0, -0.3, -0.06, 0.08, 0.18,
];
const TIMBER =
  COMMON +
  /* wgsl */ `
fn ceilingTone(z: f32) -> f32 {
  var Z = array<f32, ${CEILING.length}>(${CEILING.map((v) => v.toFixed(2)).join(', ')});
  var T = array<f32, ${CEILING.length}>(${CEILING_TONE.map((v) => v.toFixed(2)).join(', ')});
  var i = 0; for (var k = 1; k < ${CEILING.length}; k++) { if (abs(z - Z[k]) < abs(z - Z[i])) { i = k; } }
  return T[i];
}
fn inkAt(c: vec3f, ground: f32) -> f32 {
  let l = luma(c) / ground;
  return max(smoothstep(0.72, 0.5, l), smoothstep(0.85, 0.68, l) * smoothstep(0.2, 0.1, warmth(c)));
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let t = texel; let s = seedOf(); let L = ch.at.z; let W = ch.at.w;
  let q = clamp(p, vec2f(0.0), ch.at.zw);
  let rp = roomPos(q);
  let wk = wideK(t);
  let ground = max(luma(fact.mean.rgb), 0.05);
  let c = authored(p, t, 0.9);
  let c1 = baseColor(p, max(0.008, t));
  let c2 = baseColor(p, max(0.03, t));
  let ey = min(q.y, W - q.y);
  let hr = rnd4(vec2i(i32(s), 5), 91u);

  if (part == 3u) {
    ringScale = 1.6; leanK = 0.4;
    let f = figure(q, W, L, t, s, 0.0, 0.5);
    let wd = softwood(q, f, t, s, 0.7, 0.8);
    let tone = ceilingTone(roomPos(ch.at.zw * 0.5).z);
    let old = smoothstep(-0.22, -0.28, tone);
    let mk = smoothstep(0.1, 0.22, markAt(p, 0.03, max(0.008, t)));
    let g = growth(f, q, 0.07, t, s);
    let gk = mix(0.6, 1.2, smoothstep(0.0006, 0.003, t));
    let drift = sgn(n1(q.x * 1.2, 7, s)) * 0.06;
    var v = (g * (0.2 + 0.12 * old) + fineGrain(f, wd, t, s, 0.8) * 0.9) * gk + ownFigure(p, t, 0.012, 0.1) * 0.4;
    let fl = vec2f(q.x, mix(q.y, f.flow.y, 0.5));
    let dens = 0.1 + 0.6 * old;
    let st = runs(fl, 0.035, 0.9, dens, t, s + 44u);
    v += -st * 0.3 + dens * 0.2 * 0.3;
    let edge = 1.0 - smoothstep(0.0, 0.025, ey);
    v += 0.025 - edge * 0.18;
    let ck = split(q, W * (0.3 + 0.4 * hr.y), 0.2 + 1.6 * hr.x, 1.2 + 1.8 * hr.x, 0.003, 0.02, t, s + 5u);
    let crack = ck.x * step(0.55, hr.z + old * 0.5);
    let col = c * max(1.0 + tone + drift + v * (1.0 - mk * 0.7), 0.3) * warmTint(-tone * 1.5 - g * 0.2 + st * 0.4);
    d.color = col * (1.0 - crack * 0.6) * 1.03;
    d.height = wd.h + g * 0.0006 - crack * 0.002;
    d.rough = wd.r;
    return d;
  }

  let isBeam = L > 4.0;
  let under = isBeam && ch.n.y < -0.5;
  let isPost = !isBeam && ch.o.y < 0.5;
  let painted = !isPost && !under;

  var ink = 0.0; var near = 0.0;
  if (painted) {
    ink = inkAt(c, ground * 1.05);
    near = saturate(max(ink, inkAt(c1, ground * 1.05) * 1.2));
  }
  var mark = 0.0;
  if (isPost) {
    let sz = max(0.006, t);
    mark = max(smoothstep(0.05, 0.16, markAt(p, 0.04, sz)), smoothstep(0.9, 0.75, luma(c) / max(luma(c2), 0.03)) * 0.8);
    near = smoothstep(0.95, 0.8, luma(c1) / max(luma(c2), 0.03));
  }
  let open = 1.0 - ink;

  ringScale = select(1.1, 1.6, isBeam);
  wildK = select(1.2, 0.7, isPost);
  if (isPost) { leanK = 0.35; }
  let f = figure(q, W, L, t, s, 0.0, select(0.6, 0.7, isPost));
  let gz = zone(q * vec2f(1.6, 6.0), s + 40u);

  var rub = 0.0; var foot = 0.0;
  if (isPost) {
    let aisle = saturate(0.55 - ch.n.x * sign(rp.x) * 0.45 + ch.n.z * 0.25);
    let hz = rp.y + (n1(q.y * 12.0 + f32(s % 31u), 3, s) - 0.5) * 0.25 + (vn(q * vec2f(8.0, 30.0), s + 7u) - 0.5) * 0.12;
    rub = smoothstep(0.85, 1.1, hz) * (1.0 - smoothstep(1.4, 1.65, hz)) * aisle;
    foot = (1.0 - smoothstep(0.05, 0.4, hz)) * 0.8;
  }

  let wd = softwood(q, f, t, s, 0.8, select(1.0, 0.6, painted));
  var v = 0.0; var h = 0.0; var r = 0.0; var warm = 0.0;

  let hz2 = smoothstep(0.3, 0.75, zone(vec2f(q.x * select(2.5, 1.5, isBeam), 0.5 + f32(s % 50u)), s + 41u));
  let hk = select(select(0.25 + 0.75 * hz2, 0.0, under), 0.4 * hz2, painted) * (1.0 - rub * 0.5);
  let hw = hewn(q, W, select(0.08, 0.13, isBeam) * (0.85 + 0.3 * hr.z), hk, t, s + 42u);
  let amp = select(1.0, 0.6, painted);
  h += hw.x * 0.0025 * amp;
  v += hw.y * 0.36 * amp;
  r += hw.z * 0.08;

  let show = (0.5 + 0.8 * gz) * select(select(1.0, 1.1, under), 1.1, painted) + rub * 0.4;
  let g = growth(f, q, clamp(W * 0.3, 0.025, 0.05), t, s);
  let gk = mix(select(0.75, 0.9, isPost), 1.35, smoothstep(0.0003, 0.001, t));
  let show2 = select(show, (0.5 + 0.95 * gz) + rub * 0.3, isPost);
  v += (g * select(select(0.32, 0.32, isPost), 0.36, painted) + fineGrain(f, wd, t, s, 0.8) * select(1.0, 1.3, painted)) * show2 * gk;
  if (isPost) { v += ownFigure(p, t, 0.006, 0.05) * 0.7; }
  h += wd.h * (0.5 + 0.6 * show) * (1.0 - rub * 0.4) * select(1.0, 0.7, painted) + g * 0.0005 * show;
  warm += -g * 0.12 * show + wd.warm * 0.25;
  r += wd.r * show;

  let fl = vec2f(q.x, mix(q.y, f.flow.y, select(1.0, 0.5, isPost)));
  let wz = smoothstep(0.35, 0.85, zone(q * vec2f(2.0, 9.0), s + 43u));
  let dens = saturate(0.08 + 0.5 * wz + rub * 0.5 + foot * 0.4) * (1.0 - near * 0.7);
  let st = max(runs(fl, 0.016, 0.22, dens * 0.8, t, s + 44u), runs(fl + 3.1, 0.007, 0.1, dens * 0.8, t, s + 45u) * 0.8);
  let st2 = runs(fl + 7.7, 0.003, 0.05, dens, t, s + 46u) * keep(0.004, t);
  let bare = saturate(max(st, st2 * 0.8));
  v += -bare * 0.32 + dens * 0.22 * 0.32;
  warm += bare * 0.5 - dens * 0.1;
  h -= bare * 0.0004;

  var ck = vec3f(0.0);
  if (isPost) {
    let y0 = W * (0.3 + 0.4 * hr.x);
    let x0 = 0.15 + 0.7 * hr.w; let x1 = x0 + 0.6 + 0.5 * hr.y;
    ck = split(q, y0, x0, x1, 0.002 + 0.001 * wk, 0.02, t, s + 50u);
    let yb = select(y0 + W * 0.28, y0 - W * 0.28, y0 > W * 0.5);
    let xb = select(x0 - 0.45, x1 - 0.2, x0 < 0.5);
    let c3 = split(q, yb, xb, xb + 0.4, 0.0014 + 0.0008 * wk, 0.012, t, s + 51u);
    let bx = x0 + (x1 - x0) * 0.4;
    let c4 = split(vec2f(q.x, q.y - (q.x - bx) * 0.06), y0 + 0.004, bx, bx + 0.25, 0.0007, 0.01, t, s + 52u);
    ck = vec3f(max(ck.x, max(c3.x, c4.x)), max(ck.y, max(c3.y, c4.y)), 0.0);
  } else {
    let cell = select(0.9, 1.3, isBeam);
    let ci = floor(q.x / cell);
    let cr = rnd4(vec2i(i32(ci), 66), s);
    if (cr.w < 0.9) {
      let x0 = (ci + 0.05 + 0.3 * cr.x) * cell; let x1 = x0 + cell * (0.3 + 0.35 * cr.y);
      let y0 = W * select(0.12 + 0.15 * cr.z, 0.75 + 0.13 * cr.z, fract(cr.w * 7.0) > 0.5);
      ck = split(q, select(y0, W * (0.3 + 0.4 * cr.z), !isBeam), x0, x1, 0.002 + 0.0012 * wk, 0.015, t, s + u32(ci + 4.0) * 13u);
    }
  }
  let fine = ringChecks(q, f, (0.05 + 0.2 * wz) * (1.0 - near), 0.18, 0.0005, t, s + 55u);
  let crack = max(ck.x, fine.x * 0.8) * (1.0 - ink * 0.6);

  let a0 = max(0.001, t * 1.2);
  let arris = 1.0 - smoothstep(a0, a0 + 0.003 + 0.006 * n1(q.x * 5.0, select(0, 1, q.y > W * 0.5), s + 56u), ey);
  let rimT = n1(q.x * 4.0, select(0, 1, q.y > W * 0.5), s + 57u);

  let palm = rub * (0.55 + 0.45 * zone(q * vec2f(6.0, 14.0), s + 59u));
  v += -palm * 0.1 - foot * 0.1 * (0.5 + wz);
  warm += palm * 0.5;
  r -= palm * 0.25;

  let kn = keep(0.0015, t);
  if (kn > 0.0) {
    let tear = runs(fl + 1.3, 0.0016, 0.025, 0.6 * saturate(-hw.x * 1.5), t, s + 60u) * kn;
    v -= tear * 0.12; h -= tear * 0.0002;
    let dn = dents(q, 0.05, 0.004, 2.0, (0.08 + 0.3 * foot + 0.1 * rub) * (1.0 - near), t, s + 61u);
    v -= dn.v * 0.18 * kn; h -= dn.v * 0.0008 * kn;
    let chalk = (fbm(q * 400.0, s + 62u) - 0.5) * keep(0.001, t);
    v += chalk * 0.08; h += chalk * 0.00008;
  }

  if (painted) {
    let ps = passes(q, 0.05, 0.5, t, s + 63u);
    v += ps.x * 0.16 - ps.y * 0.04;
    let br = fibres(q, 0.0025, 0.12, t, s + 64u);
    v += br * 0.03; h += br * 0.00006;
  }

  let k = mix(1.0, 0.2, ink) * (1.0 - mark * 0.6) * (1.0 - arris);
  var col = c * max(1.0 + v * k, 0.3) * warmTint(warm * k);
  col *= (1.0 - crack * 0.72 * (1.0 - arris)) * (1.0 - ck.y * 0.1 * open * (1.0 - arris));
  col *= select(select(select(1.0, 1.02, under), 1.06, isPost), 1.02, painted && isBeam);
  if (arris > 0.0) {
    let yy = select(0.004, W - 0.004, q.y > W * 0.5);
    var a = vec3f(0.0);
    for (var i = -3; i <= 3; i++) { a += baseColor(vec2f(q.x + f32(i) * 0.012, yy), 0.012); }
    let edgeC = a / 7.0 * (0.94 + 0.14 * rimT) * select(1.0, 1.0 - 0.1 * rub, isPost);
    col = mix(col, edgeC, arris * (1.0 - ink));
  }
  d.color = col;
  let kh = mix(1.0, 0.2, ink) * (1.0 - arris);
  d.height = h * kh - (ck.x * 0.003 + fine.x * 0.001) * (1.0 - arris);
  d.rough = (r * kh + crack * 0.1) * (1.0 - arris);
  d.variance = (1.0 - keep(0.0015, t)) * 0.004;
  return d;
}`;

const JOINTS = {
  east: [
    0.276, 0.518, 0.796, 1.006, 1.326, 1.582, 1.848, 2.142, 2.398, 2.644, 2.874, 3.134, 3.436, 3.676, 4.132, 4.438,
    4.678, 4.898, 5.138, 5.424, 5.688, 5.938, 6.234, 6.518, 6.808, 7.064,
  ],
  sideS: [0.276, 0.512, 0.748, 0.988, 1.296, 1.518, 1.742],
  sideN: [0.084, 0.356, 0.512, 0.748, 0.888, 1.152, 1.364, 1.644],
};
const table = (name, a, end) => `fn ${name}(x: f32) -> vec3f {
  var J = array<f32, ${a.length + 2}>(${[0, ...a, end].map((v) => v.toFixed(3)).join(', ')});
  var i = 0; for (var k = 1; k < ${a.length + 1}; k++) { if (x > J[k]) { i = k; } }
  return vec3f(J[i], J[i + 1], f32(i));
}`;

const BOARDS =
  COMMON +
  table('eastBoard', JOINTS.east, 7.3) +
  table('sideS', JOINTS.sideS, 1.95) +
  table('sideN', JOINTS.sideN, 1.95) +
  /* wgsl */ `
fn pigment(c: vec3f) -> f32 {
  let l = luma(c); let w = warmth(c); let rd = redness(c);
  return max(max(smoothstep(0.26, 0.44, w), smoothstep(0.02, -0.16, w)), max(smoothstep(1.12, 1.26, rd), smoothstep(0.32, 0.2, l)));
}
fn oval(p: vec2f, c: vec2f, r: vec2f) -> f32 { return 1.0 - smoothstep(0.8, 1.15, length((p - c) / r)); }
fn segD(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let d = b - a; return length(p - a - d * saturate(dot(p - a, d) / dot(d, d)));
}
fn greyFigure(rp: vec2f, c: vec3f) -> f32 {
  let w = warmth(c); let l = luma(c);
  let skirt = oval(rp, vec2f(-1.36, 1.47), vec2f(0.2, 0.27)) * max(smoothstep(0.13, 0.06, w), smoothstep(0.37, 0.3, l));
  let hair = oval(rp, vec2f(-1.36, 2.3), vec2f(0.2, 0.22)) * smoothstep(0.4, 0.32, l);
  let wing = oval(rp, vec2f(-1.66, 2.2), vec2f(0.17, 0.45)) * max(smoothstep(0.17, 0.23, w), smoothstep(0.4, 0.34, l));
  let body = oval(rp, vec2f(-1.35, 1.8), vec2f(0.2, 0.3)) * max(smoothstep(0.18, 0.25, w), smoothstep(0.38, 0.32, l));
  let body2 = oval(rp, vec2f(1.38, 1.8), vec2f(0.22, 0.35)) * max(smoothstep(0.2, 0.27, w), smoothstep(0.36, 0.3, l));
  let shaft = min(min(segD(rp, vec2f(-1.86, 2.92), vec2f(-1.3, 2.0)), segD(rp, vec2f(-1.25, 2.05), vec2f(-1.75, 1.3))),
                  min(segD(rp, vec2f(1.66, 3.08), vec2f(1.28, 2.15)), segD(rp, vec2f(1.4, 2.15), vec2f(1.8, 1.3))));
  let horn = max(oval(rp, vec2f(-2.95, 2.17), vec2f(0.1, 0.12)), oval(rp, vec2f(2.96, 2.17), vec2f(0.1, 0.12)));
  return max(max(max(skirt, hair), max(wing, max(body, body2))), max(horn, 1.0 - smoothstep(0.02, 0.05, shaft)));
}
fn pigmentSide(c: vec3f) -> f32 {
  let l = luma(c); let w = warmth(c); let rd = redness(c);
  return max(max(smoothstep(0.36, 0.55, w), smoothstep(0.04, -0.1, w)), max(smoothstep(1.18, 1.3, rd), smoothstep(0.15, 0.1, l)));
}
fn within(p: vec2f, lo: vec2f, hi: vec2f) -> f32 {
  let d = max(lo - p, p - hi);
  return 1.0 - smoothstep(-0.03, 0.08, max(d.x, d.y));
}
fn sideFigures(rp: vec3f) -> f32 {
  let p = rp.zy;
  if (p.x > -0.9) { return 0.0; }
  if (rp.x > 0.0) {
    var m = within(p, vec2f(-4.6, 0.6), vec2f(-4.17, 2.1));
    m = max(m, oval(p, vec2f(-3.22, 1.02), vec2f(0.26, 0.26)));
    m = max(m, oval(p, vec2f(-3.16, 1.75), vec2f(0.14, 0.12)));
    m = max(m, oval(p, vec2f(-2.75, 1.29), vec2f(0.28, 0.12)));
    m = max(m, oval(p, vec2f(-2.36, 1.0), vec2f(0.3, 0.6)));
    return max(m, within(p, vec2f(-2.15, 0.3), vec2f(-1.05, 1.5)));
  }
  var m = within(p, vec2f(-4.6, 0.75), vec2f(-4.2, 2.1));
  m = max(m, within(p, vec2f(-4.15, 0.25), vec2f(-3.55, 1.3)));
  m = max(m, oval(p, vec2f(-2.92, 1.25), vec2f(0.36, 0.52)));
  return max(m, within(p, vec2f(-1.9, 0.25), vec2f(-1.05, 1.45)));
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  var d = detailInit();
  let t = texel; let wk = wideK(t);
  let rp = roomPos(clamp(p, vec2f(0.0), ch.at.zw));
  let c = authored(p, t, 0.8);
  let c1 = baseColor(p, max(0.012, t));
  let c2 = broadColor(p, 0.06);
  let wall = part == 5u;

  var B: vec3f; var q: vec2f; var L = 3.4; var s0 = 300u;
  if (wall) { let x = rp.x + 3.65; B = eastBoard(x); q = vec2f(rp.y, x - B.x); }
  else {
    L = 8.92;
    if (rp.x > 0.0) { B = sideS(rp.y); s0 = 1300u; } else { B = sideN(rp.y); s0 = 1700u; }
    q = vec2f(rp.z + 4.46, rp.y - B.x);
  }
  let W = B.y - B.x; let bi = i32(B.z);
  let s = s0 + u32(bi) * 977u;
  let hr = rnd4(vec2i(bi, 1), s0);
  let e = max(min(q.y, W - q.y), 0.0);

  var pic = 0.0; var halo = 0.0; var amt = 1.0; var figs = 0.0;
  if (wall) {
    let cb = broadColor(p, 0.12);
    let ax = abs(rp.x);
    let rail = 0.6 + 0.2 * saturate((ax - 2.3) / 1.35);
    let brown = (1.0 - smoothstep(rail - 0.06, rail, rp.y)) * smoothstep(1.4, 1.6, ax) * smoothstep(0.24, 0.18, luma(cb));
    let plain = smoothstep(3.05, 3.2, ax) * smoothstep(2.1, 2.25, rp.y) + smoothstep(2.4, 2.6, ax) * smoothstep(2.4, 2.6, rp.y);
    let cs = baseColor(p, max(0.006, t));
    var ring4 = 0.0;
    for (var i = 0; i < 4; i++) {
      let o = vec2f(f32(i & 1), f32(i >> 1)) * 0.05 - 0.025; ring4 += pigment(baseColor(p + o, 0.03)) * 0.25;
    }
    ring4 = saturate(ring4 * 2.0);
    let fig = greyFigure(rp.xy, c1);
    let bareG = max(brown, saturate(plain));
    pic = max(saturate(max(max(pigment(cs), pigment(c1)) * 1.3, ring4 * 0.7)) * (1.0 - bareG), fig);
    halo = max(pic, max(pigment(c2), ring4) * (1.0 - bareG));
  } else {
    var ring4 = 0.0;
    for (var i = 0; i < 4; i++) {
      let o = vec2f(f32(i & 1), f32(i >> 1)) * 0.06 - 0.03; ring4 += pigmentSide(baseColor(p + o, 0.04)) * 0.25;
    }
    ring4 = saturate(ring4 * 1.8);
    let fig = sideFigures(rp); figs = fig;
    let worn = 1.0 - smoothstep(0.35, 0.6, rp.y);
    pic = max(fig, max(max(pigmentSide(baseColor(p, max(0.01, t))), pigmentSide(c2)), ring4 * 0.6) * (1.0 - worn * 0.7));
    halo = max(pic, ring4 * (1.0 - worn * 0.7));
    amt = mix(1.15, 0.85, smoothstep(0.6, 1.1, rp.y));
  }

  ringScale = 1.5; wildK = 1.1;
  let f = figure(q, W, L, t, s, 0.0, select(0.5, 0.75, wall));
  let gz = zone(q * vec2f(1.5, 5.0), s + 40u);
  let wd = softwood(q, f, t, s, 0.8, 0.9);

  let alt = select(-1.0, 1.0, (bi & 1) == 0);
  let bt = alt * (0.45 + 0.55 * hr.x);
  let drift = sgn(n1(q.x * 1.8, 7, s));
  let board = bt * select(0.17, 0.18, wall) + drift * 0.06;
  var v = 0.0;
  var warm = -bt * 0.3 + sgn(hr.y) * 0.15;

  let show = (0.4 + 0.8 * hr.z) * (0.45 + 0.9 * gz);
  let g = growth(f, q, 0.07, t, s);
  let gk = mix(0.65, 1.75, smoothstep(0.0005, 0.003, t));
  v += (g * 0.3 + fineGrain(f, wd, t, s, 0.8) * 0.8) * show * gk;
  warm -= g * 0.3 * show;
  var h = (wd.h * 0.6 + g * 0.0006) * show;
  var r = wd.r * show;

  let fl = vec2f(q.x, f.flow.y);
  let low = 1.0 - smoothstep(0.2, 1.3, rp.y);
  let edge = 1.0 - smoothstep(0.0, 0.05, e);
  let wz = smoothstep(0.4, 0.85, zone(q * vec2f(1.8, 6.0), s + 43u));
  let dens = saturate(0.05 + 0.45 * wz + low * 0.3 + edge * 0.25) * (1.0 - halo);
  let st = max(runs(fl, 0.03, 0.4, dens * 0.8, t, s + 44u), runs(fl + 3.1, 0.012, 0.18, dens * 0.8, t, s + 45u) * 0.85);
  let st2 = runs(fl + 5.3, 0.004, 0.07, dens, t, s + 46u) * keep(0.005, t);
  let bare = max(st, st2 * 0.8);
  v += (-bare * 0.25 + dens * 0.22 * 0.25) * mix(0.8, 1.3, wk);
  warm += bare * 0.7 - dens * 0.15;
  h -= bare * 0.0006;

  var ck = vec3f(0.0);
  let cell = 1.1; let ci = floor((q.x + hr.w) / cell);
  let cr = rnd4(vec2i(i32(ci), 66), s);
  if (cr.w < 0.6 && W > 0.12) {
    let x0 = (ci + 0.05 + 0.3 * cr.x) * cell - hr.w;
    ck = split(q, W * (0.25 + 0.5 * cr.z), x0, x0 + cell * (0.25 + 0.4 * cr.y), 0.0016 + 0.0014 * wk, 0.02, t, s + u32(ci + 10.0) * 7u);
  }
  let fine = ringChecks(q, f, 0.06 + 0.15 * wz, 0.25, 0.0006, t, s + 55u);
  let crack = max(ck.x, fine.x * 0.7) * (1.0 - saturate(halo * 1.5)) * min(amt, 1.0);

  let sideI = select(0, 1, q.y > W * 0.5);
  let reach = 0.008 + 0.03 * n1(q.x * 3.0, sideI, s + 56u);
  let grime = 1.0 - smoothstep(0.0, reach, e + (fbm(q * vec2f(10.0, 60.0), s + 57u) - 0.5) * reach);
  v -= grime * 0.12;

  let cup = (q.y / W - 0.5) * 2.0;
  h += cup * cup * (0.004 + 0.006 * hr.w) * select(1.0, -1.0, hr.y > 0.6);

  let kn = keep(0.0015, t);
  if (kn > 0.0) {
    let chalk = (fbm(q * 350.0, s + 62u) - 0.5) * keep(0.0012, t);
    v += chalk * 0.07; h += chalk * 0.00008;
    let br = fibres(q, 0.003, 0.15, t, s + 64u);
    v += br * 0.03; h += br * 0.00008;
  }

  v += ownFigure(p, t, 0.015, 0.12) * mix(0.15, 0.7, smoothstep(0.001, 0.003, t)) * (1.0 - halo);

  let k = mix(1.0, select(mix(0.25, 0.0, figs), 0.0, wall), pic) * mix(1.0, 0.7, halo * (1.0 - pic)) * amt;
  let kb = mix(1.0, select(mix(0.6, 0.0, figs), 0.0, wall), max(pic, halo * 0.6));
  var col = c * max(1.0 + (v + select(0.06, 0.01, wall)) * k + board * kb, 0.3) * warmTint(warm * k * (1.0 - pic));
  col *= (1.0 - crack * 0.65) * (1.0 - ck.y * 0.08 * (1.0 - halo) * min(amt, 1.0));
  d.color = col;
  d.height = h * mix(1.0, select(mix(0.3, 0.0, figs), 0.0, wall), pic) * amt - crack * 0.002;
  d.rough = r * k;
  d.variance = (1.0 - keep(0.0015, t)) * 0.004;
  return d;
}`;

const JOINERY =
  COMMON +
  /* wgsl */ `
fn organ(p: vec2f, t: f32, s: u32) -> Detail {
  var d = detailInit();
  let L = ch.at.z; let W = ch.at.w;
  let q0 = clamp(p, vec2f(0.0), ch.at.zw);
  let rp = roomPos(q0);
  let c = authored(p, t, 1.0);
  let ao = baseData(p, max(0.006, t)).y;
  let front = L > 1.1 && W > 0.9;
  var q = q0; var mw = W; var ml = L; var id = 0;
  if (front) {
    let u = q0.x / L; let w = q0.y / W;
    let stile = u < 0.08 || u > 0.925;
    let grille = w > 0.11 && w < 0.325;
    let panel = w > 0.445 && w < 0.91;
    if (stile) { q = vec2f(q0.y, select(L - q0.x, q0.x, u < 0.5)); mw = 0.09; ml = W; id = select(1, 2, u < 0.5); }
    else if (grille) {
      let su = (u - 0.07) / 0.0512; q = vec2f(q0.y - 0.11 * W, fract(su) * 0.06); mw = 0.06; ml = 0.3; id = 10 + i32(su);
    }
    else if (panel) {
      let pu = (u - 0.075) / 0.855 * 4.0; let fu = fract(pu);
      if (fu > 0.78 && pu < 3.5) {
        q = vec2f(q0.y - 0.445 * W, (fu - 0.78) * 0.25); mw = 0.06; ml = 0.45; id = 50 + i32(pu);
      }
      else { q = vec2f(q0.y - 0.445 * W, fu * 0.25); mw = 0.2; ml = 0.45; id = 40 + i32(pu); }
    }
    else {
      let y0 = select(select(0.91, 0.325, w < 0.6), 0.0, w < 0.2); q = vec2f(q0.x, q0.y - y0 * W); mw = 0.11;
      id = 3 + i32(y0 * 10.0);
    }
  } else if (W > 0.3) {
    let n = round(W / 0.2); let bw = W / n; id = i32(floor(q0.y / bw)); q = vec2f(q0.x, q0.y - f32(id) * bw); mw = bw;
  }
  let sd = s + u32(id) * 131u;
  let hr = rnd4(vec2i(id, 9), s);
  ringScale = 1.3; wildK = 0.6; leanK = 0.3;
  let f = figure(q, mw, max(ml, 0.6), t, sd, 0.0, 0.0);
  let wd = softwood(q, f, t, sd, 0.9, 1.0);
  let g = growth(f, q, clamp(mw * 0.3, 0.02, 0.05), t, sd);
  let gz = zone(q0 * 4.0, s + 3u);
  let inner = smoothstep(0.55, 0.85, ao);
  let show = 0.6 + 0.6 * gz;
  let wk = wideK(t);
  let own = ownFigure(p, t, 0.012, 0.1);
  var v = (g * mix(0.28, 0.4, wk) + fineGrain(f, wd, t, sd, 0.9) * 1.1) * show + select(-1.0, 1.0, (id & 1) == 0) * (0.03 + 0.05 * hr.x) + own * mix(0.2, 0.9, wk);
  let e = min(min(q0.x, L - q0.x), min(q0.y, W - q0.y));
  let hand = smoothstep(0.55, 0.95, rp.y);
  let low = 1.0 - smoothstep(0.05, 0.3, rp.y);
  let fl = vec2f(q.x, mix(q.y, f.flow.y, 0.4));
  let dens = saturate(smoothstep(0.5, 0.9, gz) * 0.5 + hand * 0.3 + low * 0.3 + (1.0 - smoothstep(0.0, 0.04, e)) * 0.5);
  let st = max(runs(fl, 0.022, 0.25, dens * 0.8, t, sd + 5u), runs(fl + 3.0, 0.008, 0.1, dens, t, sd + 6u) * 0.8);
  v += (st * 0.4 - dens * 0.2 * 0.4) * mix(0.8, 1.4, wk);
  let ck = ringChecks(q, f, 0.1, 0.2, 0.0008, t, sd + 7u);
  var col = c * max(1.0 + v * inner, 0.3) * warmTint(-g * 0.4 * inner);
  col = mix(col, mix(col, vec3f(luma(col)), 0.4), st * inner);
  col *= 1.0 - ck.x * 0.55 * inner;
  let kn = keep(0.0015, t);
  var h = (wd.h + g * 0.0005) * inner - ck.x * 0.0012;
  if (kn > 0.0) {
    let sc = strokes(rot(q0, 0.6), vec2f(0.07, 0.04), 0.04, 0.0005, 0.8, (0.05 + 0.4 * low + 0.15 * hand) * gz, 0.0005, t, s + 8u);
    col *= 1.0 + sc.v * 0.3 * kn * inner; h -= sc.v * 0.0002;
  }
  d.color = col;
  d.height = h * 1.2;
  d.rough = (wd.r + st * 0.1 - hand * 0.08) * inner;
  return d;
}

fn bench(p: vec2f, t: f32, s: u32) -> Detail {
  var d = detailInit();
  let L = ch.at.z; let W = ch.at.w;
  let q = clamp(p, vec2f(0.0), ch.at.zw);
  let rp = roomPos(q);
  let c = authored(p, t, 1.0);
  let c1 = baseColor(p, max(0.01, t));
  let ao = baseData(p, max(0.005, t)).y;
  let up = smoothstep(0.6, 0.9, ch.n.y);
  let mk = max(smoothstep(0.08, 0.2, markAt(p, 0.03, max(0.008, t))), smoothstep(0.85, 0.65, ao));
  let bareA = smoothstep(-0.25, 0.05, warmth(c1));
  let n = max(round(W / 0.16), 1.0); let bw = W / n; let bi = min(floor(q.y / bw), n - 1.0);
  let bq = vec2f(q.x, q.y - bi * bw);
  let sd = s + u32(bi) * 71u; let hr = rnd4(vec2i(i32(bi), 4), s);
  ringScale = 1.4; wildK = 1.1;
  let f = figure(bq, bw, L, t, sd, 0.0, 0.4);
  let wd = softwood(bq, f, t, sd, 0.8, 0.8);
  let g = growth(f, bq, clamp(bw * 0.3, 0.02, 0.05), t, sd);
  let along = rp.z + rp.x;
  let sitter = 0.5 + 0.5 * cos(along / 0.65 * 6.2832);
  let rub = saturate(up * (0.3 + 0.6 * sitter) + (1.0 - up) * smoothstep(0.5, 0.7, rp.y) * 0.5 * sitter);
  let gz = zone(q * vec2f(2.5, 6.0), s + 3u);
  let show = 0.25 + 0.5 * gz + bareA * 0.6;
  let bw2 = mix(1.05, 1.3, smoothstep(0.0008, 0.003, t));
  var v = select(-1.0, 1.0, ((i32(bi) + i32(s)) & 1) == 0) * (0.04 + 0.05 * hr.x) * select(0.4, 1.0, n > 1.5) + (g * 0.35 + fineGrain(f, wd, t, sd, 0.8) * 1.0) * show * bw2;
  let fl = vec2f(q.x, f.flow.y);
  let e = min(bq.y, bw - bq.y);
  let dens = saturate(smoothstep(0.4, 0.85, gz) * 0.5 + rub * 0.4 + (1.0 - smoothstep(0.0, 0.04, e)) * 0.3) * (1.0 - bareA);
  let st = max(runs(fl, 0.025, 0.35, dens * 0.8, t, sd + 5u), runs(fl + 3.0, 0.01, 0.15, dens, t, sd + 6u) * 0.8);
  let k = 1.0 - mk;
  let own = ownFigure(p, t, 0.012, 0.1);
  var col = c * max(1.0 + (v + dens * 0.06 + own * mix(0.2, 0.6, wideK(t))) * k, 0.3);
  let worn = mix(vec3f(luma(col)), col, 0.3) * vec3f(1.0, 0.9, 0.82) * (1.0 + g * 0.2);
  col = mix(col, worn, st * 0.7 * k);
  let ck = ringChecks(bq, f, 0.08, 0.25, 0.0009, t, sd + 7u);
  col *= 1.0 - ck.x * 0.5 * k;
  d.color = col;
  d.height = ((wd.h + g * 0.001) * show - st * 0.0006 - ck.x * 0.0012) * k;
  d.rough = (wd.r - rub * 0.1) * k;
  return d;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  let s = seedOf();
  var d = detailInit();
  if (length(ch.n.xyz) < 0.5 || ch.n.w > 0.008 || max(ch.at.z, ch.at.w) > 5.0) { d.color = baseColor(p, max(texel, ch.n.w)); return d; }
  if (part == 8u) { d = organ(p, texel, s); } else { d = bench(p, texel, s); }
  d.variance = (1.0 - keep(0.0015, texel)) * 0.004;
  return d;
}`;

export const DETAILS = { timber: TIMBER, boards: BOARDS, joinery: JOINERY };
