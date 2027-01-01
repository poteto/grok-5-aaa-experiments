export const GUIDED_WGSL = /* wgsl */ `
var<private> gCh: i32;
var<private> gMt: f32;
var<private> gTx: f32;
var<private> gSt: vec4f;
var<private> gK: f32;
var<private> gMid: f32;
var<private> gTint: f32;
var<private> gSun: f32;
var<private> gHollow: f32;
var<private> gSc: f32;
var<private> gStretch: f32;
var<private> gSea: bool;
var<private> gHt: f32;
var<private> gAng: f32;

fn gLod(r: f32) -> f32 { return max(log2(max(r, gTx) / gMt), 0.0); }
var<private> gIn: mat2x2f;
var<private> gOut: mat2x2f;
var<private> gGain: f32;
fn g_space(on: bool) {
  let I = mat2x2f(1.0, 0.0, 0.0, 1.0);
  if (!on) { gIn = I; gOut = I; return; }
  let R = st_rot(gAng + 0.45); let Ri = transpose(R);
  gIn = mat2x2f(R[0] * vec2f(1.0 / gStretch, 1.0), R[1] * vec2f(1.0 / gStretch, 1.0));
  gOut = Ri * mat2x2f(gStretch, 0.0, 0.0, 1.0);
}
fn gCol(p: vec2f, r: f32) -> vec3f { return chA(gCh, chUV(gCh, gOut * p).xy, gLod(r)); }
fn gL(c: vec3f) -> f32 { return log2(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.004)); }
fn gAt(p: vec2f, r: f32) -> f32 { return gL(gCol(p, r)); }
fn gRaw(p: vec2f) -> f32 { return gL(chA(gCh, chUV(gCh, gOut * p).xy, 0.0)); }
fn gMask(p: vec2f, r: f32) -> vec3f { return chM(gCh, chUV(gCh, gOut * p).xy, gLod(r)); }
fn gWide(p: vec2f, r: f32) -> f32 {
  let o = r * 0.35;
  return 0.25 * (gAt(p + vec2f(o, o * 0.4), r * 0.7) + gAt(p - vec2f(o, o * 0.4), r * 0.7) + gAt(p + vec2f(-o * 0.4, o), r * 0.7) + gAt(p + vec2f(o * 0.4, -o), r * 0.7));
}
fn gOpen(p: vec2f, r: f32) -> f32 { return gMask(p, r).y; }

struct Crisp { v: f32, t: f32, lo: f32, hi: f32, w: f32 };
fn g_crisp(p: vec2f, L0: f32, reach: f32, brk: f32, texel: f32) -> Crisp {
  let r = gMt * reach;
  var lo = L0; var hi = L0; var g = vec2f(0.0); var mean = L0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7854 + 0.3;
    let d = vec2f(cos(a), sin(a));
    let rr = r * select(1.0, 0.55, (i & 1) == 1);
    let v = gRaw(p + d * rr);
    lo = min(lo, v); hi = max(hi, v); g += d * (v - L0); mean += v;
  }
  mean /= 9.0;
  let span = hi - lo;
  let w = smoothstep(0.08, 0.3, span * gK);
  let t = saturate((L0 - lo) / max(span, 1e-3));
  let iso = clamp((mean - lo) / max(span, 1e-3), 0.3, 0.7);
  let slope = max(length(g) / (r * 2.2) / max(span, 1e-3), 0.25 / r);
  let dist = (t - iso) / slope + brk * gMt;
  let hard = saturate(0.5 + dist / max(texel * 1.2, gMt * 0.12));
  let side = mix(lo, hi, mix(t * 0.35, 0.65 + t * 0.35, hard));
  return Crisp(mix(L0, side, w), hard, lo, hi, w);
}

fn g_soft(texel: f32) -> f32 { return 1.0 - smoothstep(0.001, 0.0024, texel); }
fn g_softAt(texel: f32) -> f32 { return select(g_soft(texel), 1.0 - smoothstep(0.0015, 0.0035, texel), gSea); }

struct Grain { d: f32, e: f32, c: vec2f, r: vec4f };
fn g_grain(p: vec2f, size: f32, seed: u32) -> Grain {
  let q = p / size; let fl = floor(q); let i = vec2i(fl); let f = q - fl;
  var d1 = 9.0; var d2 = 9.0; var bl = vec2f(0.0); var br = vec4f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let h = g_h(i + o, seed);
      let r = vec2f(o) + h.xy - f; let d = sqrt(dot(r, r)) - h.z * 0.35;
      if (d < d1) { d2 = d1; d1 = d; bl = r; br = h; } else if (d < d2) { d2 = d; }
    } }
  return Grain(max(d1, 0.0) * size, (d2 - d1) * 0.5 * size, (q + bl) * size, vec4f(br.zw, fract(br.x * 7.13 + br.y * 3.71), fract(br.y * 5.31 + br.z * 9.17)));
}

struct Lobe { cov: f32, dome: f32, rim: f32, id: f32, along: f32, field: f32 };
fn g_lobes(p: vec2f, s: f32, fill: f32, dir: vec2f, stretch: f32, seed: u32, texel: f32) -> Lobe {
  let q = p / s; let fl = floor(q); let i = vec2i(fl); let f = q - fl;
  var o = Lobe(0.0, 0.0, 0.0, 0.0, 0.0, 0.0); var top = -1.0;
  let guided = dot(dir, dir) > 0.01;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let h = g_h(i + vec2i(x, y), seed);
      let l = f - (vec2f(f32(x), f32(y)) + 0.15 + 0.7 * h.xy);
      let r = fill * (0.7 + 0.6 * h.z);
      if (dot(l, l) > r * r * stretch * stretch * 1.6) { continue; }
      var a = h.w * 6.2832; var ax = vec2f(cos(a), sin(a));
      if (guided) {
        a = (h.w - 0.5) * 1.3; let cs = cos(a); let sn = sin(a);
        ax = vec2f(dir.x * cs - dir.y * sn, dir.x * sn + dir.y * cs);
      }
      let u = dot(l, ax) / (r * stretch); let w = dot(l, vec2f(-ax.y, ax.x)) / r;
      let wid = mix(0.6, 1.1, smoothstep(-1.0, 0.6, u));
      let d = length(vec2f(u, w / wid));
      o.field = max(o.field, 1.0 - d * 0.75);
      let cv = st_cover((d - 1.0) * r * s, texel);
      o.cov = max(o.cov, cv);
      let pr = fract(h.x * 13.7 + h.w * 5.3) + 0.01;
      if (cv > 0.5 && pr > top) {
        top = pr; o.dome = sqrt(saturate(1.0 - d * d)); o.rim = smoothstep(0.6, 0.97, d);
        o.id = fract(h.y * 17.1 + h.z * 3.3) - 0.5; o.along = u;
      }
    } }
  return o;
}

fn g_grow(p: vec2f) -> f32 {
  return g_zone(p * vec2f(0.9, 1.0), 0.85 * gSc, 31.0);
}

struct Grove { x: f32, kind: f32, ctr: vec2f };
fn g_grove(p: vec2f) -> Grove {
  var o = Grove(0.0, 0.0, p);
  let s = 1.45;
  let q = p / s; let i = vec2i(floor(q));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let h = g_h(c, 811u);
      let ctr = (vec2f(c) + 0.2 + 0.6 * h.xy) * s;
      let R = 0.42 + 0.3 * h.z;
      let l = p - ctr;
      if (dot(l, l) > R * R * 2.6) { continue; }
      let sh = gShelter(gOut * ctr);
      if (h.w > sh - 0.2) { continue; }
      let g = g_h(c, 812u);
      let e = st_rot(g.x * 6.283) * l * vec2f(1.0, 1.0 + 0.6 * g.y);
      let d = length(e) / (R * mix(0.7, 1.0, sh)) + 0.25 * st_noise(p / 0.3 + g.zw * 30.0);
      let v = 1.0 - smoothstep(0.55, 1.1, d);
      if (v > o.x) { o = Grove(v, g.w, ctr); }
    } }
  return o;
}

struct Col { d: f32, R: f32, v: f32, id: f32, kind: f32, dir: vec2f, ctr: vec2f };
fn g_colony(p: vec2f, s: f32, R0: f32, thr: f32, sgn: f32, seed: u32) -> Col {
  var o = Col(-s, R0, gMid, 0.0, 0.0, vec2f(1.0, 0.0), p);
  let q = p / s; let fl = floor(q); let i = vec2i(fl); let f = q - fl;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let h = g_h(i + vec2i(x, y), seed);
      let cc = vec2f(f32(x), f32(y)) + 0.15 + 0.7 * h.xy;
      let l = (f - cc) * s;
      let R = min(R0 * (0.55 + 1.0 * h.z * h.z), s * 0.62);
      let lim = R * 1.55 + 0.03;
      if (dot(l, l) > lim * lim) { continue; }
      let ctr = (fl + cc) * s;
      let zone = g_grow(ctr);
      if (zone * 2.6 + 1.1 < thr) { continue; }
      let v = gAt(ctr, R * 0.6);
      let g = clamp((v - gMid) * gK * sgn, -1.2, 1.2) * 0.6 + zone * 2.8 + (h.w - 0.5) * 0.7 - thr;
      if (g <= 0.0) { continue; }
      let gg = g_h(i + vec2i(x, y), seed + 77u);
      let rr = R * mix(0.7, 1.0, saturate(g / 0.6));
      let le = st_rot(gg.y * 6.283) * l * vec2f(1.0, 1.0 + 0.45 * gg.x);
      var d = rr * 0.8 - length(le);
      for (var k = 0; k < 3; k++) {
        let hk = fract(gg.xyz * (3.1 + f32(k) * 2.7) + gg.w * f32(k + 1));
        let a = hk.x * 6.2832 + f32(k) * 2.1;
        let off = vec2f(cos(a), sin(a)) * rr * (0.3 + 0.35 * hk.y);
        let rk = rr * (0.3 + 0.3 * hk.z);
        let dk = rk - length(l - off);
        let bl = rr * 0.25; let hh = saturate(0.5 + 0.5 * (dk - d) / bl);
        d = mix(d, dk, hh) + bl * hh * (1.0 - hh);
      }
      if (d < -0.05 - rr * 0.4) { continue; }
      let dir = l / max(length(l), 1e-5);
      d += rr * (0.2 * st_noise(dir * 1.3 + gg.xy * 50.0) + 0.12 * st_noise(dir * 3.3 + gg.zw * 50.0) + 0.08 * st_noise(dir * 7.0 + gg.yx * 50.0));
      if (d > o.d) { o = Col(d, rr, v, gg.w - 0.5, gg.z, dir, ctr); }
    } }
  return o;
}

fn g_crevice(p: vec2f, texel: f32) -> vec2f {
  let r0 = max(0.01, texel);
  let a0 = gOpen(p, r0);
  let a1 = gOpen(p, max(0.05, texel * 3.0));
  let a2 = gOpen(p, max(0.25, texel * 8.0));
  var core = max(a2 - a0, 0.0);
  if (core > 0.03) {
    let e = max(0.05, r0 * 3.0); let w = max(0.035, r0 * 2.5);
    var best = 0.0;
    for (var i = 0; i < 4; i++) {
      let an = f32(i) * 0.7854; let d = vec2f(cos(an), sin(an)); let n = vec2f(-d.y, d.x);
      let along = max(gOpen(p + d * e, r0 * 1.5), gOpen(p - d * e, r0 * 1.5));
      let across = min(gOpen(p + n * w, r0 * 1.5), gOpen(p - n * w, r0 * 1.5));
      best = max(best, across - max(along, a0));
    }
    core = min(core, best * 1.6);
  }
  return vec2f(core, max(a2 - a1, 0.0) + max(gOpen(p, 0.8) - a2, 0.0) * 0.6);
}

struct Frac { d: f32, w: f32, on: f32, side: f32, along: f32, id: f32 };
fn g_fracRun(l: vec2f, len: f32, width: f32, h: vec4f, row: i32, seed: u32, texel: f32) -> Frac {
  var o = Frac(1.0, 0.0, 0.0, 1.0, 0.0, h.w);
  let t = l.x / len + 0.5;
  if (t <= 0.0 || t >= 1.0) { return o; }
  let taper = smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.7, t);
  var yc = g_zig(l.x / (len * 0.4) + h.x * 40.0, row, seed) * len * 0.1;
  let sx = l.x / 0.55 + h.y * 30.0 + 0.35 * g_zig(l.x / 0.9, row, seed + 5u);
  let si = i32(floor(sx)); let sf = fract(sx);
  let hs = g_h(vec2i(si, row), seed + 6u);
  let a = 0.02 + 0.3 * hs.x * hs.x; let b = 1.0 - 0.02 - 0.35 * hs.y * hs.y;
  let seg = smoothstep(a, a + 0.18, sf) * smoothstep(b, b - 0.22, sf) * step(0.15, hs.w);
  yc += (hs.z - 0.5) * 0.09 + (sf - 0.5) * (hs.w - 0.5) * 0.12;
  yc += g_zig(l.x / 0.16 + h.y * 30.0, row, seed + 1u) * width * 1.6;
  yc += g_zig(l.x / 0.04, row, seed + 2u) * width * 0.5 * g_hold(0.01, texel);
  yc += g_zig(l.x / 0.006, row, seed + 3u) * 0.004 * g_hold(0.004, texel);
  let fr = f32(row & 255);
  let vary = st_vnoise(vec2f(l.x / 0.22, fr * 1.7), seed);
  let vary2 = st_vnoise(vec2f(l.x / 0.05, fr * 2.3), seed + 4u);
  let w = width * taper * seg * (0.25 + 1.9 * vary * vary) * (0.6 + 0.8 * vary2) * (0.6 + 0.8 * hs.z);
  o.d = l.y - yc; o.w = w; o.on = taper * seg; o.side = select(-1.0, 1.0, h.w > 0.5); o.along = l.x;
  return o;
}
fn g_fracs(p: vec2f, s: f32, len: f32, width: f32, amount: f32, ang: f32, seed: u32, texel: f32) -> Frac {
  var o = Frac(1.0, 0.0, 0.0, 1.0, 0.0, 0.0); var best = 1e3;
  let q = p / s; let i = vec2i(floor(q));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y);
      let h = g_h(c, seed);
      if (h.w > amount) { continue; }
      let ctr = (vec2f(c) + 0.2 + 0.6 * h.xy) * s;
      let L = min(len * (0.6 + 0.6 * h.z), s * 1.5);
      let dl = p - ctr;
      if (dot(dl, dl) > (L * 0.55 + 0.25) * (L * 0.55 + 0.25)) { continue; }
      let g = g_h(c, seed + 9u);
      let a = ang + (g.x - 0.5) * 1.6 + select(0.0, 1.2, g.y > 0.75);
      let l = st_rot(a) * dl;
      if (abs(l.y) > L * 0.4 + 0.25) { continue; }
      let row = (c.x * 31 + c.y * 17) & 4095;
      let W = width * (0.7 + 0.7 * g.z);
      let F = g_fracRun(l, L, W, vec4f(g.zw, h.xy), row, seed + 20u, texel);
      if (F.on > 0.0 && abs(F.d) - F.on * 0.05 < best) { best = abs(F.d) - F.on * 0.05; o = F; }
      if (g.w > 0.7) {
        let bx = (h.z - 0.5) * L * 0.4;
        let by = g_zig(bx / (L * 0.4) + g.z * 40.0, row, seed + 20u) * L * 0.1;
        let ba = select(-0.6, 0.6, g.x > 0.5) * (0.7 + 0.6 * h.x);
        let bl = L * 0.3;
        let lb = st_rot(ba) * (l - vec2f(bx, by)) - vec2f(bl * 0.4, 0.0);
        let B = g_fracRun(lb, bl, W * 0.6, vec4f(h.zw, g.xy), row + 7, seed + 30u, texel);
        if (B.on > 0.0 && abs(B.d) - B.on * 0.05 < best) { best = abs(B.d) - B.on * 0.05; o = B; }
      }
    } }
  return o;
}

struct Flake { cov: f32, scar: f32, edge: f32, under: f32, h: f32, id: f32 };
fn g_flakes(p: vec2f, s: f32, R0: f32, amount: f32, seed: u32, texel: f32) -> Flake {
  var o = Flake(0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let base = vec2i(floor(p / s - 0.5));
  for (var k = 0; k < 4; k++) {
    let c = base + vec2i(k & 1, k >> 1u); let h = g_h(c, seed);
    if (h.w > amount) { continue; }
    let ctr = (vec2f(c) + 0.3 + 0.4 * h.xy) * s;
    let R = min(R0 * (0.6 + 0.7 * h.z), s * 0.5);
    let dl = p - ctr;
    if (dot(dl, dl) > R * R * 2.2) { continue; }
    let g = g_h(c, seed + 5u);
    let l = st_rot(g.x * 6.283) * dl / vec2f(R, R * (0.55 + 0.35 * g.y));
    var d = -1.0;
    for (var e = 0; e < 6; e++) {
      let he = fract(g.zwx * (5.3 + f32(e) * 1.9) + h.xyz * f32(e));
      let a = f32(e) * 1.0472 + (he.x - 0.5) * 0.8;
      d = max(d, dot(l, vec2f(cos(a), sin(a))) - (0.6 + 0.35 * he.y));
    }
    let row = (c.x * 13 + c.y * 7) & 1023;
    d = max(d, length(l) - 1.0);
    d += g_zig(l.y * 4.0 + l.x * 2.5, row, seed) * 0.22 + g_zig(l.y * 13.0 - l.x * 9.0, row, seed + 1u) * 0.08 * g_hold(R * 0.1, texel);
    let dm = d * R * 0.8;
    let free = smoothstep(-0.3, 0.6, l.x + (g.z - 0.5) * 0.4) * smoothstep(-0.3, 0.2, g_zig(l.y * 2.5 + 9.0, row, seed + 3u) + 0.1);
    let cv = st_cover(dm, texel);
    let cut = g_zig(l.y * 3.0, row, seed + 2u) * 0.5 + (g.w - 0.3) * 0.6;
    let gone = st_cover((cut - l.x) * R, texel) * step(0.35, g.w);
    let sheet = cv * (1.0 - gone);
    let scar = cv * gone;
    let lipd = select(dm, max(dm, (l.x - cut) * R), g.w > 0.35);
    let edge = (1.0 - smoothstep(0.0, 0.03 + 0.04 * g.y, -lipd)) * free * sheet;
    let under = (1.0 - smoothstep(0.01, 0.035 + 0.03 * g.z, lipd)) * step(0.0, lipd) * free * (1.0 - sheet) * st_cover(dm - 0.07, texel);
    o.cov = max(o.cov, sheet * smoothstep(-0.7, 0.4, l.x));
    o.scar = max(o.scar, scar * smoothstep(0.0, 0.5, l.x - cut + 0.3));
    o.edge = max(o.edge, edge); o.under = max(o.under, under);
    o.h = max(o.h, sheet * (0.002 + 0.014 * free));
    if (cv > 0.5) { o.id = g.x - 0.5; }
  }
  return o;
}

struct Stn { cov: f32, v: f32, dome: f32, ring: f32, id: f32, h: f32 };
fn g_stones(p: vec2f, s: f32, R: f32, dens: f32, m: f32, follow: f32, seed: u32, texel: f32) -> Stn {
  var o = Stn(0.0, m, 0.0, 0.0, 0.0, 0.0);
  let base = vec2i(floor(p / s - 0.5)); var top = -1.0;
  for (var k = 0; k < 4; k++) {
    let c = base + vec2i(k & 1, k >> 1u); let h = g_h(c, seed);
    if (h.w > dens) { continue; }
    let ctr = (vec2f(c) + 0.25 + 0.5 * h.xy) * s;
    let dl = p - ctr; let r0 = min(R * (0.5 + 0.9 * h.z), s * 0.5);
    if (dot(dl, dl) > (r0 * 1.6 + texel) * (r0 * 1.6 + texel)) { continue; }
    var v = m;
    if (follow > 0.0) {
      v = gAt(ctr, r0); if (h.w > dens * saturate(0.5 + (v - m) * follow * 2.0 + (1.0 - follow) * 0.5)) { continue; }
    }
    let g = g_h(c, seed + 55u);
    let l0 = st_rot(g.x * 6.283) * dl; let asp = 1.0 + 0.7 * g.y;
    let l = l0 / vec2f(r0, r0 / asp); let th = atan2(l.y, l.x);
    let sh = 1.0 + 0.12 * cos(3.0 * th + g.z * 20.0) + 0.07 * cos(5.0 * th + g.w * 50.0) + 0.06 * cos(2.0 * th + g.x * 9.0);
    let d = length(l) / sh;
    let cv = st_cover((d - 1.0) * r0 / asp, texel);
    let dome = pow(saturate(1.0 - d * d), 0.55);
    o.ring = max(o.ring, 1.0 - smoothstep(0.95, 1.5, d));
    if (cv > 0.0 && dome * r0 + r0 * 0.1 > top) {
      top = dome * r0 + r0 * 0.1; o.v = v; o.dome = dome; o.id = g.w - 0.5; o.h = dome * r0;
    }
    o.cov = max(o.cov, cv);
  }
  o.ring *= 1.0 - o.cov;
  return o;
}

fn g_shoreColony(p: vec2f, s: f32, R0: f32, thr: f32, seed: u32, texel: f32) -> Col {
  var o = Col(-s, R0, gMid, 0.0, 0.0, vec2f(1.0, 0.0), p);
  let q = p / s; let fl = floor(q); let i = vec2i(fl); let f = q - fl;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let h = g_h(i + vec2i(x, y), seed);
      let cc = vec2f(f32(x), f32(y)) + 0.2 + 0.6 * h.xy;
      let l = (f - cc) * s;
      let R = min(R0 * (0.55 + 0.9 * h.z * h.z + 0.1), s * 0.55);
      let lim = R * 1.3 + 0.05;
      if (dot(l, l) > lim * lim) { continue; }
      let ctr = (fl + cc) * s;
      let zone = g_grove(ctr).x;
      if (zone < 0.15) { continue; }
      let v = gAt(ctr, R * 0.6);
      let g = zone * 1.2 + clamp((v - gMid) * gK, -1.0, 1.0) * 0.25 + (h.w - 0.5) * 0.8 - 0.45 - thr;
      if (g <= 0.0) { continue; }
      let gg = g_h(i + vec2i(x, y), seed + 77u);
      let rr = R * mix(0.75, 1.0, saturate(g / 0.6));
      let le = st_rot(gg.y * 6.283) * l * vec2f(1.0, 1.0 + 0.5 * gg.x);
      let len = length(le); let dir = le / max(len, 1e-5);
      let body = rr * (0.6 + 0.45 * st_noise(dir * 1.2 + gg.xy * 50.0));
      var d = body - len;
      let n = floor(clamp(rr / 0.012, 6.0, 13.0));
      let th = atan2(le.y, le.x) / 6.2832 + 0.5;
      let k0 = floor(th * n);
      let lw = g_hold(rr * 3.0 / n, texel);
      for (var k = -1; k <= 1; k++) {
        let kk = k0 + f32(k);
        let id = (kk + n) % n;
        let hk = g_h(vec2i(i32(id), i32(gg.x * 4096.0)), seed + 5u).xyz;
        let a = ((kk + 0.5 + (hk.x - 0.5) * 0.4) / n - 0.5) * 6.2832;
        let ax = vec2f(cos(a), sin(a));
        let reach = rr * (0.6 + 0.45 * st_noise(ax * 1.2 + gg.xy * 50.0)) * (0.95 + 0.4 * hk.y);
        let wid = rr * 3.3 / n * (0.85 + 0.4 * hk.z);
        let u = dot(le, ax) - reach; let w = dot(le, vec2f(-ax.y, ax.x));
        let dl = wid - length(vec2f(max(u, 0.0) + min(u, 0.0) * 0.35, w));
        let bl = wid * 0.35; let m = saturate(0.5 + 0.5 * (dl - d) / bl);
        d = mix(d, mix(d, dl, m) + bl * m * (1.0 - m), lw);
      }
      if (d > o.d) { o = Col(d, rr, v, gg.w - 0.5, gg.z, l / max(length(l), 1e-5), ctr); }
    } }
  return o;
}

fn g_guidedRock(p: vec2f, texel: f32, L0: f32, wet: f32, amt: f32) -> Detail {
  var D = Detail(0.0, 0.0, 0.0, 0.0, 1.0);
  let sc = gSc;
  let M = gWide(p, max(0.35, texel * 8.0));
  let m = gWide(p, max(0.06, texel * 3.0));
  let L1 = gAt(p, max(select(0.022, 0.016, gSea), gMt * 1.5));
  let mag = 1.0 - smoothstep(gMt * 0.45, gMt * 1.3, texel);
  let near = 1.0 - smoothstep(0.0012, 0.004, texel);
  var H = 0.0; var Cv = 0.0; var tint = 0.0;

  let live = amt * (1.0 - wet);
  let dev = (L1 - M) * gK;
  let dm = (m - M) * gK;

  let w1 = g_hold(0.03, texel); let w2 = g_hold(0.012, texel); let w3 = st_fade(0.005, texel);
  let n1 = st_noise(p / 0.05) * w1;
  var n2 = 0.0; if (w2 > 0.0) { n2 = st_noise(p / 0.016 + 3.0) * w2; }
  var n3 = 0.0; if (w3 > 0.0) { n3 = st_noise(p / 0.005 + 8.0) * w3; }

  var T = L0; var hard = L0;
  let soft = g_softAt(texel);
  var grain = 0.0; var grainR = 0.5;
  if (soft > 0.0) {
    let gc = g_grain(p + vec2f(n2, n1) * 0.003 + n3 * 0.001, 0.0045, 361u);
    let gd = g_grain(p + vec2f(n1, n2) * 0.006, 0.013, 362u);
    grain = (gc.r.y - 0.5) * 0.5 + (gd.r.x - 0.5) * 0.3 - 0.35 * step(gc.r.w, 0.12) + 0.06;
    grainR = gd.r.w * 0.6 + gc.r.z * 0.4;
  }
  if (mag > 0.0) {
    let C = g_crisp(p, L0, 2.2, (n2 * 0.9 + n3 * 0.8), texel);
    let k = mag * select(1.0, 0.65, gSea);
    T = mix(L0, C.v, k); hard = T;
    if (soft > 0.0) {
      let S = g_crisp(p, L0, 2.2, (n2 * 0.7 + n3 * 0.6 + grain * 0.8), texel * 3.0);
      T = mix(T, mix(L0, S.v, k * 0.45), soft);
    }
    H += k * clamp((C.v - m) * gK, -1.0, 1.0) * 0.0012;
  }
  let base = T;
  let fine = clamp(base - m, -1.2, 1.2);
  let fineH = clamp(hard - m, -1.2, 1.2);

  var gap = 0.0; var margin = 0.0; var beside = 0.0; var lip = 0.0; var wall = 0.0;
  let cr = g_crevice(p + vec2f(n2, n3) * 0.004, texel);
  let crv = 0.5 + st_noise(p / 0.4 + 17.0) * 1.2;
  let core = smoothstep(0.03, 0.11, cr.x + n1 * 0.03 + n2 * 0.015) * mix(0.45, 1.0, saturate(crv));
  let byCrev = smoothstep(0.01, 0.07, cr.y);
  gap = core * select(0.85, 0.6, gSea) * amt;
  margin = byCrev * select(0.8, 0.35, gSea) * amt;
  beside = byCrev;
  H -= core * 0.006;

  g_space(true);
  let q = gIn * p;
  let jw = g_hold(0.4, texel) * select(1.0, 0.0, gSea);
  if (jw > 0.0) {
    let F = g_fracs(q, 2.2 * sc, 2.0 * sc, 0.03 * sc, 0.6, -0.6, 21u, texel);
    if (F.on > 0.0) {
      let fd = F.d + clamp(dev, -1.0, 1.0) * 0.02 + n1 * 0.015 + n2 * 0.004;
      let ad = abs(fd);
      let wmin = max(F.w * clamp(1.0 - dev * 0.6, 0.3, 1.8), texel * 1.2 * F.on * saturate(F.w / 0.01));
      let g0 = st_line(fd, wmin, texel) * jw * saturate(F.w / max(texel * 0.6, 1e-5));
      gap = max(gap, g0);
      let ds = fd * F.side;
      wall = smoothstep(0.0, 0.5, ds / max(F.w, 1e-5)) * near;
      let mv = st_noise(vec2f(F.along / 0.3, F.id * 50.0)) + 0.5;
      let mw = (0.04 + 0.18 * mv) * sc * select(1.0, 0.6, ds > 0.0);
      let mg = (1.0 - smoothstep(mw * 0.2, mw, ad + n1 * 0.03 + n2 * 0.01 + clamp(dev, -1.0, 1.0) * 0.03)) * F.on * jw;
      margin = max(margin, mg);
      beside = max(beside, (1.0 - smoothstep(0.03, 0.16 * sc, ad)) * F.on * jw);
      let chip = g_zig(F.along / 0.12, 5, 77u) + 0.5;
      let lw = (0.02 + 0.06 * chip) * sc;
      lip = (1.0 - smoothstep(0.0, lw, ds - F.w * 0.4)) * step(0.0, ds) * F.on * smoothstep(0.35, 0.7, chip) * jw;
      let fall = 1.0 - smoothstep(0.0, 0.3, ds);
      H += (0.025 * smoothstep(-F.w * 0.3, max(F.w * 1.5, texel), ds) * fall * fall * F.on - 0.012 * g0 - 0.004 * mg) * jw;
    }
  }

  var gz = 0.0; var gkind = 0.0;
  if (gSea) { let G0 = g_grove(q); gz = G0.x * 0.5 - 0.25; gkind = G0.kind; }
  else { gz = g_grow(q); }
  var crust = 0.0;
  {
    var f: f32;
    if (gSea) {
      let damp = max(byCrev, gHollow * 0.8);
      f = -0.85 + damp * 0.6 + smoothstep(-0.25, 0.2, gz) * 0.6 - dm * 0.8 - clamp(dev, -1.0, 1.0) * 0.4 + n1 * 0.2 + n2 * 0.12 + n3 * 0.06 - wet;
    } else {
      f = gz * 2.0 - 0.1 - dm * 0.9 - clamp(dev, -1.0, 1.0) * 0.35 - clamp((M - gMid) * gK, -1.0, 1.0) * 0.3 + n1 * 0.2 + n2 * 0.12 + n3 * 0.06 + gHollow * 0.25 + margin * 0.4;
    }
    crust = saturate(0.5 + f / max(texel * 20.0, 0.04)) * amt;
    let pw = g_hold(0.02, texel);
    var plate = 0.0; var seam = 0.0;
    if (crust > 0.0 && pw > 0.0) {
      let G1 = g_grain(q + vec2f(n2, n3) * 0.004, 0.035, 511u);
      plate = (G1.r.y - 0.5) * pw;
      crust *= 1.0 - pw * 0.7 * step(G1.r.w, 0.4 * (1.0 - saturate(f * 3.0)));
      let sw = st_fade(0.004, texel);
      if (sw > 0.0) {
        let G2 = g_grain(q + n3 * 0.001, 0.0065, 512u);
        seam = (1.0 - smoothstep(0.0002, 0.0009, G2.e)) * sw;
        plate += (G2.r.y - 0.5) * 0.6 * sw;
        H += crust * sw * (0.001 - seam * 0.001 + G2.r.z * 0.0006);
      }
    }
    let dk = select(0.85, 0.7, gSea);
    let ct = T + fine * 0.3 - (dk + 0.45 * saturate(f * 2.0)) * (1.0 - 0.45 * smoothstep(0.1, 0.6, fine)) * (0.75 + 0.5 * saturate(0.5 + st_noise(q / 0.15 + 5.0))) + plate * 0.35 + seam * 0.5;
    if (soft > 0.0) {
      let cs = saturate(0.5 + (f + grain * 0.3) / 0.35) * amt * mix(1.0, 0.8, step(grainR, 0.3));
      let cts = T + fine * 0.15 - (dk + 0.45 * saturate(f * 2.0)) * 0.8 * (1.0 - 0.45 * smoothstep(0.1, 0.6, fine)) * (0.75 + 0.5 * saturate(0.5 + st_noise(q / 0.15 + 5.0))) + plate * 0.2 + seam * 0.3 + grain * 0.3;
      T = mix(mix(T, max(ct, min(T, gMid - 1.7)), crust), mix(T, max(cts, min(T, gMid - 1.6)), mix(cs, crust, 0.2)), soft);
    } else {
      T = mix(T, max(ct, min(T, gMid - 1.7)), crust);
    }
    tint += crust * select(-0.05, 0.1, gSea);
    H += crust * 0.001;
  }

  let fw = g_hold(0.08, texel) * amt * select(1.0, 0.0, gSea);
  if (fw > 0.0) {
    let fz = smoothstep(0.1, -0.2, gz);
    if (fz > 0.0) {
      let K = g_flakes(q, 0.85 * sc, 0.34 * sc, 0.6 * fz, 601u, texel);
      let k = fw * 1.0;
      let fresh = max(mix(T, m, 0.3), gMid - 0.4) + 0.4 + fine * 0.4;
      T = mix(T + k * K.cov * (0.15 + K.id * 0.4), fresh, K.scar * k * 0.85 * (1.0 - 0.4 * soft));
      T += k * (K.edge * 0.45 - K.under * 1.2) * (1.0 - 0.4 * soft);
      tint += k * K.scar * 0.15;
      H += K.h * 1.6 * k;
      Cv = max(Cv, K.under * 0.4 * k);
    }
  }

  var cov = 0.0;
  let cw = g_hold(0.06, texel) * live;
  if (gSea) {
    if (cw > 0.01 && gz > -0.25) {
      var C = g_shoreColony(q, 0.3, 0.15, 0.2, 311u, texel);
      let sw = g_hold(0.03, texel);
      var C2 = Col(-1.0, 0.05, gMid, 0.0, 0.0, vec2f(1.0, 0.0), q);
      if (sw > 0.0 && C.d < 0.0) { C2 = g_shoreColony(q, 0.13, 0.045, 0.75, 321u, texel); C2.d -= (1.0 - sw) * 0.03; }
      if (C2.d > C.d) { C = C2; }
      if (C.d > -0.04) {
        let depth0 = C.d / C.R;
        var d = C.d + clamp(dev, -1.0, 1.0) * C.R * 0.07 * (1.0 - smoothstep(0.1, 0.4, depth0)) - core * 0.012;
        let lw = g_hold(0.012, texel); let bw = st_fade(0.006, texel);
        var A = Lobe(0.6, 0.5, 0.3, 0.0, 0.0, 0.5); var B = A;
        if (lw > 0.0) {
          A = g_lobes(q, 0.022, 0.62, C.dir, 1.6, 301u, texel); d += (A.field - 0.45) * min(0.03, C.R * 0.25) * lw;
        }
        if (bw > 0.0) { B = g_lobes(q, 0.006, 0.62, C.dir, 1.7, 302u, texel); d += (B.field - 0.45) * 0.005 * bw; }
        let depth = d / C.R;
        let old = smoothstep(0.06, 0.12, C.R);
        let holes = smoothstep(0.5, 0.62, st_noise(q / 0.035 + C.id * 40.0) + n2 * 0.2 - clamp(fineH, -0.5, 0.5) * 0.25) * old * smoothstep(0.5, 0.8, depth) * 0.6;
        cov = saturate(0.5 + d / max(texel, 0.0008)) * cw * (1.0 - holes) * (1.0 - gap);
        let rw = clamp(C.R * 0.3, 0.01, 0.04);
        let rim = 1.0 - smoothstep(rw * 0.3, rw * 1.4, d + A.id * rw * 0.5);
        let kind = (gkind - 0.5) * 0.8 + (C.kind - 0.5) * 0.2;
        let ochre = step(0.14, kind);
        let sage = step(kind, -0.25);
        let lift = mix(mix(0.6, 0.45, near), mix(0.75, 0.55, near), ochre);
        let body = mix(base, mix(M, max(C.v, M), 0.5), 0.5) + lift + C.id * 0.15 + fine * 0.5;
        var inner = body + rim * 0.25 - (1.0 - rim) * (0.1 + 0.25 * old) - ochre * 0.25;
        inner += (A.id * 0.3 + (A.cov - 0.7) * 0.35 + A.along * 0.15) * lw - 0.12 * st_noise(q / 0.06 + C.id * 9.0);
        var hh = (0.005 + 0.004 * rim) * mix(1.0, 0.45, near) * smoothstep(0.0, 0.004, d) + A.dome * 0.0025 * lw;
        if (bw > 0.0) {
          inner += bw * mix(-0.3, 0.08 + 0.25 * B.along + 0.12 * B.rim * step(0.0, B.along) + B.id * 0.3, B.cov);
          hh += bw * B.cov * (0.0005 + 0.001 * (B.along * 0.5 + 0.5));
          Cv = max(Cv, bw * cov * (1.0 - B.cov) * 0.3);
        }
        let out = (1.0 - smoothstep(0.0, 0.012, -d)) * step(d, 0.0) * cw;
        let ct = mix(mix(0.08, -0.6, sage), mix(0.85, 0.6, rim), ochre);
        var Tn = mix(T - out * 0.3, clamp(inner, base + 0.1, max(base, M) + mix(0.95, 1.05, ochre)), cov * 0.92);
        var tn = mix(tint, ct, cov);
        if (soft > 0.0) {
          let wear = st_noise(q / 0.025 + C.id * 31.0) * 0.6 + n1 * 0.4 + (grainR - 0.5) * 0.8 + clamp(fine, -0.6, 0.6) * 0.6;
          let edgeW = clamp(C.R * 0.25, 0.006, 0.025);
          let de = d + wear * edgeW * 0.8 + edgeW * 0.1;
          let thin = smoothstep(0.3, 0.65, -wear * 0.8 + (0.5 - B.field) * 0.5 * bw) * 0.5;
          let cv = smoothstep(-0.002, edgeW * 0.6, de) * cw * (1.0 - holes) * (1.0 - gap) * (1.0 - thin);
          let dens = mix(0.7, 0.95, smoothstep(0.0, 0.45, depth + wear * 0.3));
          let up = mix(0.48, 0.68, ochre) - ochre * 0.2 + rim * 0.12 * (0.5 + wear) - (1.0 - rim) * 0.15 * old + C.id * 0.1;
          let tex = (A.id * 0.2 + (A.cov - 0.7) * 0.25 + A.along * 0.1) * lw + bw * mix(-0.18, 0.06 + 0.15 * B.along + B.id * 0.2, B.cov);
          let ins = T + up + tex + grain * 0.6 + fine * 0.15;
          let Ts = mix(T - out * 0.08, ins, cv * dens);
          Tn = mix(Tn, Ts, soft);
          tn = mix(tn, mix(tint, ct * 1.05 + wear * 0.1, cv * dens), soft);
        }
        T = Tn; tint = tn;
        H = mix(H, H * 0.5 + hh, cov);
        crust *= 1.0 - cov;
      }
    }
  } else if (cw > 0.01) {
    var C = g_colony(q, 0.36 * sc, 0.2 * sc, 0.25, 1.0, 311u);
    let sw = g_hold(0.03, texel);
    if (sw > 0.0 && C.d < 0.0) {
      let C2 = g_colony(q, 0.13 * sc, 0.05 * sc, 0.6, 1.0, 321u);
      if (C2.d > C.d) { C = C2; C.d -= (1.0 - sw) * 0.03; }
    }
    if (C.d > -0.07) {
      var d = C.d + clamp(dev, -1.5, 1.0) * C.R * 0.2 + n1 * 0.008 - (byCrev * 0.5 + core) * 0.03;
      let lw = g_hold(0.016, texel); let bw = st_fade(0.006, texel);
      var A = Lobe(0.6, 0.5, 0.3, 0.0, 0.0, 0.5); var B = A;
      if (lw > 0.0) {
        A = g_lobes(q, 0.026 * sc, 0.6, C.dir, 1.5, 301u, texel); d += (A.field - 0.45) * min(0.04 * sc, C.R * 0.4) * lw;
      }
      if (bw > 0.0) { B = g_lobes(q, 0.006, 0.6, C.dir, 1.7, 302u, texel); d += (B.field - 0.45) * 0.008 * bw; }
      let old = smoothstep(0.06 * sc, 0.13 * sc, C.R);
      let depth = d / C.R;
      var holes = smoothstep(0.35, 0.45, st_noise(q / (0.03 * sc) + C.id * 40.0) + n2 * 0.3 + n3 * 0.2 - clamp(fineH, -0.6, 0.6) * 0.5) * old * smoothstep(0.3, 0.6, depth);
      cov = saturate(0.5 + d / max(texel, 0.0008)) * cw * (1.0 - holes * 0.85) * (1.0 - gap);
      let rw = clamp(C.R * 0.35, 0.012, 0.045 * sc);
      let rim = (1.0 - smoothstep(rw * 0.3, rw * 1.5, d + (A.id * 0.8 + n1 * 0.8 + n2 * 0.5) * rw)) * (0.7 + 0.3 * smoothstep(-0.3, 0.3, st_noise(q / 0.07 + C.id * 20.0)));
      var kind = g_zone(C.ctr, 0.9 * sc, 44.0) + (C.kind - 0.5) * 0.3;
      let ochre = step(0.24, kind);
      let sage = step(kind, -0.2);
      var body = max(mix(M, max(C.v, M), 0.5), gMid) + 0.85 + C.id * 0.3 + fine * 0.65;
      var inner = body + rim * 0.35 - (1.0 - rim) * (0.1 + 0.35 * old) - ochre * 0.35 - sage * 0.1;
      inner += (A.id * 0.35 + (A.cov - 0.7) * 0.4 + A.along * 0.15) * lw - 0.2 * st_noise(q / 0.06 + C.id * 9.0);
      var hh = (0.006 + 0.004 * rim) * mix(1.0, 0.4, near) * smoothstep(0.0, 0.005, d) + A.dome * 0.0025 * lw;
      if (bw > 0.0) {
        inner += bw * mix(-0.4, 0.1 + 0.3 * B.along + 0.15 * B.rim * step(0.0, B.along) + B.id * 0.35, B.cov);
        hh += bw * B.cov * (0.0005 + 0.001 * (B.along * 0.5 + 0.5));
        Cv = max(Cv, bw * cov * (1.0 - B.cov) * 0.35);
        let cupw = st_fade(0.003, texel) * (1.0 - rim) * step(0.3, fract(C.kind * 7.0));
        if (cupw > 0.0 && cov > 0.5) {
          let c = g_cell(q, 0.011, 331u);
          let rr = 0.0018 + 0.0022 * c.r.y; let on = step(c.r.x, 0.5) * cupw;
          let cup = st_cover(c.d - rr * 0.75, texel) * on; let lipc = st_line(c.d - rr * 0.9, rr * 0.35, texel) * on;
          inner += -0.6 * cup + 0.4 * lipc; hh += 0.001 * lipc;
        }
      }
      let out = (1.0 - smoothstep(0.0, 0.015 * sc, -d)) * step(d, 0.0) * cw;
      var ct = ochre * mix(0.85, 0.45, rim) - sage * 0.8 - (1.0 - ochre - sage) * 0.15;
      var Tn = mix(T - out * 0.25 * (1.0 - near), max(inner, base + 0.4), cov * 0.95);
      var tn = mix(tint, ct, cov);
      if (soft > 0.0) {
        let wear = n2 * 0.5 + (grainR - 0.5) * 0.8 + n1 * 0.3;
        let cv = smoothstep(-0.008, 0.02, d + wear * 0.016) * cw * (1.0 - holes * 0.6) * (1.0 - gap);
        let was = max(inner, base + 0.4) - base;
        let up = mix(was, 0.5 + (was - 0.9) * 0.3, 0.8) - rim * 0.1;
        let thin = smoothstep(0.3, 0.7, grainR + (0.5 - A.field) * 0.4 - fine * 0.4) * 0.4;
        let ins = mix(T, base, 0.5) + up + grain * 0.55;
        let a = cv * (0.85 - thin);
        Tn = mix(Tn, mix(T, ins, a), soft);
        tn = mix(tn, mix(tint, ct * 0.8 + 0.06, a), soft);
      }
      T = Tn; tint = tn;
      H = mix(H, H * 0.5 + hh, cov);
      crust *= 1.0 - cov;
    }
  }

  g_space(false);

  let bare = (1.0 - cov) * (1.0 - gap);
  let mw2 = st_fade(0.009, texel) * bare * mag;
  if (mw2 > 0.0) {
    let c = g_grain(p + vec2f(n2, st_noise(p / 0.017 + 2.0)) * 0.004 + n3 * 0.0012, 0.011, 343u);
    let lc = gAt(c.c, 0.006);
    let k = mw2 * (1.0 - 0.5 * crust) * select(1.0, 0.7, gSea);
    let snapped = lc + (c.r.y - 0.5) * 0.35 + (lc - m) * 0.25;
    T = mix(T, T + (snapped - base), k * (0.35 + 0.4 * smoothstep(-0.3, 0.3, n1)) * (1.0 - 0.5 * soft));
    H += k * ((c.r.z - 0.5) * 0.0012 + clamp(lc - m, -1.0, 1.0) * 0.001);
  }
  let gw = st_fade(0.004, texel) * bare;
  if (gw > 0.0) {
    let wq = p + vec2f(n2, st_noise(p / 0.013 + 9.0)) * 0.0016;
    let c = g_grain(wq, 0.0042, 341u);
    let c2 = g_grain(wq + 0.37, 0.012, 342u);
    let mica = 0.1 + 0.12 * saturate(0.5 - fine * 1.5);
    var g = (c.r.y - 0.5) * 0.4;
    var gt = 0.0;
    let cool = select(-0.3, -0.1, gSea);
    if (c.r.w < mica) { g = -0.75; } else if (c.r.w < mica + 0.25) { g = 0.35; gt = 0.08; } else if (c.r.w > 0.8) { g = -0.15; gt = cool; }
    let big = step(0.72, c2.r.w) * smoothstep(0.0004, 0.0015, c2.e);
    g = mix(g, 0.22 + (c2.r.y - 0.5) * 0.3, big);
    gt = mix(gt, 0.3 * (c2.r.z - select(0.5, 0.2, gSea)), big);
    let seam = (1.0 - smoothstep(0.0, 0.0007, c.e)) * step(0.4, c.r.z);
    let k = gw * (1.0 - 0.5 * crust) * select(1.0, 0.8, gSea);
    T += (g + 0.03 - 0.15 * seam) * k;
    tint += gt * k;
    H += ((c.r.z - 0.5) * 0.0007 + big * 0.0006 - seam * 0.0003) * k;
    let mc = g_grain(p + vec2f(n2, n1) * 0.01 + n3 * 0.0015, 0.07, 351u);
    let on = step(mc.r.w, 0.25) * smoothstep(0.0, 0.3, st_noise(p / 0.06 + 4.0));
    let crack = st_line(mc.e, 0.0016, texel) * on * k;
    T -= crack * 0.7 * (1.0 - 0.4 * soft); H -= crack * 0.0015;
  }

  T += -0.25 * margin * (1.0 - cov * 0.6) + 0.45 * lip * (1.0 - cov);
  tint += 0.25 * margin * (1.0 - cov);
  var inn = min(T, M) - select(1.4, 1.1, gSea) + fine * 0.5 + wall * 0.9;
  if (near > 0.0 && gap > 0.0) {
    let db = g_grain(p, 0.008, 391u); inn += (db.r.x - 0.4) * 0.8 * near * smoothstep(-0.1, 0.4, n1);
  }
  T = mix(T, min(inn, T), gap);
  Cv = max(Cv, gap * (0.5 - 0.3 * wall));
  tint = mix(tint, 0.15, gap);

  let pw = g_hold(0.02, texel) * amt;
  if (pw > 0.0) {
    let grp = smoothstep(-0.1, 0.25, g_zone(p, 0.6, 91.0));
    let dens = saturate(max(gHollow * 1.3, beside) * grp * 1.6) * select(1.0, 0.5 * (1.0 - wet) * smoothstep(0.3, 0.8, gHollow), gSea);
    if (dens > 0.02) {
      let S = g_stones(p, 0.07, 0.03, dens * 0.75, m, 0.0, 701u, texel);
      let S2 = g_stones(p + 0.7, 0.024, 0.009, dens, m, 0.0, 702u, texel);
      let k2 = g_hold(0.012, texel) * (1.0 - S.cov);
      let tone = mix(m, gMid, 0.5);
      T = mix(T, tone - 0.5 + fine * 0.5, dens * 0.5 * pw * (1.0 - gap));
      T = mix(T - 0.6 * S.ring * pw - 0.4 * S2.ring * k2, tone + select(0.45, 0.25, gSea) + S.id * 0.7 + 0.3 * (S.dome - 0.6) + n3 * 0.25 + n2 * 0.15, S.cov * pw);
      T = mix(T, tone + 0.3 + S2.id * 1.0, S2.cov * k2);
      tint = mix(tint, 0.1 + S.id * 0.4, S.cov * pw);
      H += S.h * 0.6 * pw + S2.h * 0.5 * k2;
      Cv = max(Cv * (1.0 - S.cov), S.ring * 0.4 * pw);
    }
  }

  var alb = (T - base) * gGain;
  if (gSea) {
    let top = 0.47 + 0.07 * g_zone(p, 1.6, 61.0) * 2.0 + 0.1 * byCrev + 0.04 * gHollow - clamp(dm, -1.0, 1.0) * 0.04 + n1 * 0.025 + n2 * 0.01;
    let band = 1.0 - smoothstep(top - 0.02, top + 0.04, gHt);
    let soak = 1.0 - smoothstep(top, top + 0.15, gHt);
    alb += (-1.5 * band - 0.2 * soak) * amt + band * clamp(fine, -0.5, 0.5) * 0.2;
    tint += band * 0.08 + saturate(alb) * 0.05;
  }
  D.alb = clamp(alb + (base - L0), -2.4, 1.5);
  if (gSea) { H *= mix(0.85, 0.55, near); Cv *= 0.7; }
  D.height = H; D.cavity = Cv; gTint = tint;
  return D;
}

fn g_bare(p: vec2f, r: f32) -> f32 {
  let c = gCol(p, r); let cs = c / (c.r + c.g + c.b + 1e-4);
  return 1.0 - smoothstep(gSt.w - 0.02, gSt.w + 0.02, cs.g - cs.b);
}

fn g_guidedSoil(p: vec2f, texel: f32, L0: f32, col: vec3f, path: f32, core: f32) -> Detail {
  var D = Detail(0.0, 0.0, 0.0, 0.0, 1.0);
  let m = gWide(p, max(0.08, texel * 3.0));
  let mag = 1.0 - smoothstep(gMt * 0.45, gMt * 1.3, texel);
  var base = L0;
  if (mag > 0.0) {
    base = mix(L0, g_crisp(p, L0, 2.0, st_noise(p / 0.008) * 1.2 + st_noise(p / 0.02) * 0.8, texel).v, mag);
  }
  var T = base; var H = 0.0; var Cv = 0.0; var tint = 0.0;
  let sum = col.r + col.g + col.b + 1e-4;
  let green = smoothstep(0.0, 0.06, (col.g - col.r) / sum);

  if (path > 0.01) {
    let z2 = g_zone(p, 0.4, 22.0);
    let tread = smoothstep(0.5, 0.9, core + z2 * 0.35 + st_noise(p / 0.06) * 0.1);
    let wide = gWide(p, 0.2);
    var t = mix(base, mix(m, wide, 0.5) + (base - m) * 0.45, tread * 0.85) + 0.32 * tread - 0.1 * (1.0 - tread);
    var h = 0.0; var cv = 0.0;
    gSun = tread * path;
    let w1 = g_hold(0.04, texel);
    var occ = 0.0;
    let grp = 0.4 + 0.8 * smoothstep(-0.3, 0.3, g_zone(p, 0.3, 25.0));
    if (w1 > 0.0) {
      let S = g_stones(p, 0.08, 0.026, mix(0.85, 0.12, tread) * grp, m, 0.5, 401u, texel);
      t = mix(t - 0.5 * S.ring * w1, max(S.v, m) + 0.25 + S.id * 0.7 + 0.2 * (S.dome - 0.6), S.cov * w1 * 0.85);
      h += S.h * 0.45 * w1; cv = S.ring * 0.3 * w1; occ = S.cov * w1;
    }
    let w2 = g_hold(0.014, texel);
    if (w2 > 0.0) {
      let S = g_stones(p, 0.024, 0.008, mix(0.95, 0.25, tread) * grp, m, 0.3, 402u, texel);
      let k = w2 * (1.0 - occ);
      t = mix(t - 0.4 * S.ring * k, mix(m, S.v, 0.6) + 0.2 + S.id * 0.7, S.cov * k * 0.8);
      h += S.h * 0.45 * k; cv = max(cv, S.ring * 0.2 * k); occ = max(occ, S.cov * k);
    }
    let w3 = st_fade(0.005, texel);
    if (w3 > 0.0) {
      let S = g_stones(p, 0.008, 0.003, 0.9, m, 0.0, 403u, texel);
      let k = w3 * (1.0 - occ * 0.8) * mix(1.0, 0.5, tread);
      t += k * ((S.cov - 0.3) * 0.3 + S.id * 0.5 * S.cov - 0.2 * S.ring);
      h += S.h * 0.35 * k;
    }
    T = mix(T, t, path); H = h * path; Cv = cv * path; tint = -0.2 * tread * path;
  }
  let off = 1.0 - path;
  if (off > 0.01) {
    var t = base; var h = 0.0;
    let w1 = g_hold(0.04, texel);
    if (w1 > 0.0) {
      let S = g_stones(p, 0.06, 0.026, 1.0, m, 0.8, 411u, texel);
      t += w1 * (0.2 * (S.dome * S.cov - 0.25) + S.id * 0.2 * S.cov - 0.15 * S.ring);
      h += S.h * 0.15 * w1;
    }
    let w2 = g_hold(0.01, texel);
    if (w2 > 0.0) {
      let B = g_lobes(p, 0.008, 0.5, vec2f(0.0), 1.8, 412u, texel);
      t += w2 * ((B.cov - 0.45) * 0.35 + (0.15 * B.along + B.id * 0.4) * B.cov);
      h += w2 * B.cov * 0.001;
    }
    let dry = 1.0 - green * 0.6;
    let s1 = st_scratches(p, 0.08, 0.08, 0.003, 0.6, 2.6, 0.6, 122u, texel);
    let s2 = st_scratches(p + 1.3, 0.06, 0.06, 0.0025, 2.2, 2.6, 0.5, 123u, texel);
    let s3 = st_scratches(p + 0.4, 0.2, 0.18, 0.007, 1.3, 2.6, 0.4, 124u, texel);
    t += dry * (0.55 * s1 + 0.4 * s2 + 0.3 * s3 - 0.02);
    h += dry * (0.001 * s1 + 0.001 * s2 + 0.002 * s3);
    T = mix(T, t, off); H += h * off;
  }
  D.alb = clamp(T - L0, -2.0, 1.5); D.height = H; D.cavity = Cv; gTint = tint;
  return D;
}
`;
