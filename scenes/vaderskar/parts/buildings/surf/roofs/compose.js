import { HMIN, HMAX } from './shape.js';

export const COMMON = /* wgsl */ `
struct RP {
  rect: vec4f,
  size: vec4f,
  prof: vec4f,
  grid: vec4f,
  col: vec4f,
  amt: vec4f,
  amt2: vec4f,
  box: vec4f,
  U: vec4f, V: vec4f, N: vec4f,
  tgt: vec4f,
  m0: vec4f, m1: vec4f,
  ext: vec4f,
  far: vec4f,
  wx: vec4f,     // strength, course shade, pan shade, reach of the course shade (sheets: reach of the cap)
  wx2: vec4f,
  skin: vec4f, clean: vec4f, fresh: vec4f,
  sh: vec4f,
};
const HMIN = ${HMIN.toFixed(4)}; const HMAX = ${HMAX.toFixed(4)};
const PI = 3.14159265;
@group(0) @binding(0) var<storage, read> RP_: array<RP>;
@group(0) @binding(1) var<storage, read> BLK: array<u32>;

fn hu(x: u32) -> u32 {
  var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v;
}
fn hh(p: vec2i, s: u32) -> f32 {
  return f32(hu(hu(u32(p.x + 4096) * 0x9E3779B1u + s * 7919u) ^ (u32(p.y + 4096) * 0x85EBCA77u)) >> 8u) / 16777216.0;
}
fn h3(p: vec2i, s: u32) -> vec3f {
  let h = hu(hu(u32(p.x + 4096) * 0x9E3779B1u + s * 7919u) ^ (u32(p.y + 4096) * 0x85EBCA77u));
  return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn satu(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(lum(c)), c, s), vec3f(0.0)); }
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn vn(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i, s), hh(i + vec2i(1, 0), s), u.x), mix(hh(i + vec2i(0, 1), s), hh(i + vec2i(1, 1), s), u.x), u.y);
}
fn blk(w: vec3u) -> vec3u { let b = BLK[w.x + w.y * 4096u]; return vec3u(b & 1023u, (b >> 10u) & 1023u, b >> 20u); }
`;

const HEAD =
  COMMON +
  /* wgsl */ `
@group(0) @binding(2) var<storage, read> TL: array<vec4f>;
@group(0) @binding(3) var lib: texture_2d_array<f32>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var<storage, read> PR: array<vec2f>;
@group(0) @binding(6) var oC: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(7) var oH: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> ACC: array<atomic<u32>>;

var<private> P: RP; var<private> tx: f32; var<private> sd: u32;

fn L(l: i32, q: vec2f, m: f32) -> vec4f {
  let lod = max(log2(tx / m * 1024.0) - 0.5, 0.0); return textureSampleLevel(lib, smp, q / m, l, lod);
}
fn L0(l: i32, q: vec2f, m: f32, lod: f32) -> vec4f { return textureSampleLevel(lib, smp, q / m, l, lod); }
fn cov(v: f32, c: f32, feat: f32) -> f32 {
  let w = clamp(0.03 + 0.9 * (tx / feat - 0.15), 0.03, 1.0);
  return clamp((v - (1.0 - c)) / w + 0.5, 0.0, 1.0) * ss(0.0, 0.04, c);
}
fn covS(v: f32, c: f32, w: f32) -> f32 { return clamp((v - (1.0 - c)) / w + 0.5, 0.0, 1.0) * ss(0.0, 0.04, c); }
fn prof(f: f32) -> vec2f {
  let o = i32(P.U.w + 0.5) * 256;
  let x = fract(f) * 256.0; let i = i32(x); return mix(PR[o + i], PR[o + ((i + 1) & 255)], fract(x));
}
fn cell(i: i32, j: i32) -> u32 {
  let nx = i32(P.grid.x); let ny = i32(P.grid.y);
  return (u32(P.size.w) + u32(clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1))) * 6u;
}
fn chipAt(c: f32, f: f32) -> f32 {
  if (c <= 0.0) { return 0.0; }
  let at = floor(c) / 100.0; let d = fract(c); let w = 0.1 + 0.25 * d;
  let t = max(0.0, 1.0 - abs(f - at) / w); return t * t * (3.0 - 2.0 * t) * 0.03 * d;
}
fn turned(f: f32, v: f32, yaw: f32) -> f32 { return f - yaw / P.prof.x * (0.5 - v) * sin(PI * f) * 1.5; }
fn buttY(a: vec4f, b: vec4f, j: i32, f: f32) -> f32 {
  let p = prof(turned(f, 0.0, b.x)).x;
  return f32(j) * P.prof.y + a.x - P.V.w * (1.0 - p) + a.w * (f - 0.5) + chipAt(b.z, f);
}
struct O { c: vec3f, r: f32, h: f32, cav: f32, k: f32 };
`;
const TILE = `fn lichCol(k: f32, body: f32) -> vec3f {
  var c = vec3f(0.285, 0.28, 0.25);
  if (k > 0.33) { c = vec3f(0.225, 0.225, 0.19); }
  if (k > 0.63) { c = vec3f(0.23, 0.23, 0.17); }
  if (k > 0.83) { c = vec3f(0.29, 0.21, 0.11); }
  return c * (0.72 + 0.56 * body);
}

fn tile(q: vec2f) -> O {
  let pw = P.prof.x; let ch = P.prof.y; let dep = P.prof.z;
  let nx = i32(P.grid.x); let ny = i32(P.grid.y);
  let age = P.col.w; let old = min(P.amt.w, 1.0);
  let fx = q.x / pw; let i = clamp(i32(floor(fx)), 0, nx - 1); let f = clamp(fx - f32(i), 0.0, 0.9999);
  var j = clamp(i32(floor(q.y / ch)), 0, ny - 1);
  var ci = cell(i, j); var a = TL[ci]; var b = TL[ci + 1u];
  var yb = buttY(a, b, j, f);
  if (j < ny - 1) {
    let c2 = cell(i, j + 1); let a2 = TL[c2]; let b2 = TL[c2 + 1u]; let y2 = buttY(a2, b2, j + 1, f);
    if (q.y >= y2) { j++; ci = c2; a = a2; b = b2; yb = y2; }
  }
  if (q.y < yb && j > 0) { j--; ci = cell(i, j); a = TL[ci]; b = TL[ci + 1u]; yb = buttY(a, b, j, f); }
  var yt = P.size.y - 0.12; var above = 0.6;
  if (j < ny - 1) {
    let c2 = cell(i, j + 1); let a2 = TL[c2]; let b2 = TL[c2 + 1u]; yt = buttY(a2, b2, j + 1, f); above = 1.0 + b2.w;
  }
  let t2 = TL[ci + 2u]; let t3 = TL[ci + 3u];
  let wx = P.wx2.y; let e0 = TL[ci + 4u]; let e1 = TL[ci + 5u];
  var up = vec4f(0.0, 0.0, 0.0, 0.0); up.x = 1.0;
  if (j < ny - 1) { up = TL[cell(i, j + 1) + 5u]; }
  let id = vec2i(i, j); let r = h3(id, sd); let r2 = h3(id, sd + 7u);
  let v = (q.y - f32(j) * ch) / ch;
  let pr = prof(turned(f, v, b.x)); let p = pr.x;
  let dB = q.y - yb;
  let dT = yt - q.y;
  let lit = floor(t3.w / 10.0) / 9.0; let rest = t3.w - floor(t3.w / 10.0) * 10.0; let fresh = step(1.5, rest);
  let crack = rest - fresh * 2.0;

  var h = p * dep * b.y + pr.y + P.ext.w * (1.0 - v) + a.y * (1.0 - 0.6 * v) + a.z * (f - 0.5);
  h += (sin(v * 3.0 + r.x * 6.0) * 0.0015 + (vn(vec2f(f * 3.0, v * 2.0) + r.xy * 50.0, 3u) - 0.5) * 0.003) * (0.5 + age);
  let nose = ss(0.0, 0.012, dB);
  h -= (1.0 - nose) * (1.0 - nose) * 0.003;
  let lean = (r.zx - 0.5) * (0.07 + 0.07 * age);
  h += (lean.x * (f - 0.5) * pw + lean.y * (v - 0.5) * ch) * 0.6;

  let lq = vec2f(f * pw, v * ch);
  let off = r.xy * 7.0 + r2.z * 3.0;
  let goff = vec2f(P.size.z * 13.0, P.size.z * 7.0);
  let cl = L(1, lq + off, 0.8);
  let fl = L(2, lq * vec2f(1.3, 0.9) + off.yx * 1.3, 1.6);
  let mc = L(3, q + goff, 8.0);
  h += (cl.g - 0.5) * 0.002;

  let vary = select(P.amt2.x, 1.0 + (P.amt2.x - 1.0) * 0.4, P.amt2.x > 1.0);
  let c0 = P.col.rgb;
  var c = satu(c0, 1.0 + 0.15 * age) * (1.0 + 0.15 * age);
  let amp = (0.16 + 0.14 * age) * vary * (1.0 + 0.1 * old);
  let cls = floor((t2.y + 5.0) / 10.0);
  let hue = t2.y - cls * 10.0;
  c *= max(0.4, 1.0 + t2.x * amp);
  c *= vec3f(1.0 + 0.07 * hue * vary, 1.0 - 0.08 * hue * vary, 1.0 - 0.14 * hue * vary);
  let ck = min(vary, 1.2) * (0.55 + 0.45 * r.z);
  let y0 = lum(c);
  var cc = c;
  if (cls == 1.0) { cc = mix(c, vec3f(y0) * vec3f(1.1, 1.0, 0.93), 0.6) * 0.95; }
  if (cls == 2.0) { cc = mix(vec3f(y0), c, 0.65) * vec3f(0.72, 0.71, 0.72); }
  if (cls == 3.0) { cc = mix(c, vec3f(y0) * vec3f(1.8, 0.87, 0.5), 0.5) * vec3f(1.2, 1.12, 1.02); }
  if (cls == 4.0) { cc = mix(c, vec3f(y0) * vec3f(1.3, 0.95, 0.75), 0.4) * 1.2; }
  c = mix(c, cc, min(ck, 1.0));
  let dirF = select(vec2f(f, v), vec2f(1.0 - f, 1.0 - v), r2.x > 0.5);
  let flash = ss(0.45, 0.95, cl.a * 0.6 + (dirF.y * 0.5 + dirF.x * 0.5) * 0.6 - 0.1) * step(0.55, r2.y);
  c = mix(c, satu(c, 0.8) * vec3f(0.75, 0.71, 0.72), flash * 0.5 * vary);
  c *= 0.84 + 0.32 * cl.r;
  let body = c;

  let pan = 1.0 - ss(0.08, 0.75, p);
  let low = 1.0 - ss(0.0, 0.7, v);

  let gA = t2.z;
  let gsite = gA * (0.66 + 0.33 * pan + 0.12 * low) + (mc.g - 0.5) * 0.1 * gA;
  let film = covS(fl.g * 0.5 + fl.r * 0.5, clamp(gsite, 0.0, 1.0), 0.5 + tx * 20.0);
  let filmC = clamp(film * 0.55 + gsite * 0.5, 0.0, 1.0);
  let gl = lum(c);
  var gcol = mix(c, vec3f(gl) * vec3f(1.04, 1.0, 0.95), 0.4 + 0.2 * old) * vec3f(0.6, 0.59, 0.59);
  gcol = mix(gcol, vec3f(gl) * vec3f(0.68, 0.68, 0.58), 0.2 * P.amt2.y * fl.g);
  c = mix(c, gcol, filmC * 0.75);
  c *= 1.0 - 0.08 * ss(0.6, 0.95, fl.r) * pan * gA;
  let hang = exp(-max(dT, 0.0) / (0.05 + 0.12 * fl.r * (0.5 + r.y))) * step(0.5, above);
  c = mix(c, gcol * 0.85, hang * ss(0.35, 0.85, fl.r) * (0.25 + 0.6 * gA) * (1.0 - fresh));
  c *= 1.0 + 0.1 * age * ss(0.6, 1.0, p);

  let rep = select(0.0, 1.0, e0.z > 0.5 && e0.z < 1.5) * wx;
  if (wx > 0.0) {
    let rel = clamp(c / max(c0 * 0.92, vec3f(0.01)), vec3f(0.5), vec3f(1.6));
    let relT = mix(vec3f(lum(rel)), rel, 0.5);
    let grain = 0.9 + 0.2 * cl.r;
    var cc2 = P.clean.rgb * mix(vec3f(1.0), relT, 0.8) * (1.0 + e1.z);
    let gr0 = L(0, q + goff + r.xy * 0.2, 1.6);
    let two = step(1.5, P.prof.w);
    var zk = e0.x;
    if (P.wx2.w < 1.5) {
      let vv = clamp(dB / ch, 0.0, 1.2);
      let head = P.clean.w;
      let lip = 1.0 - ss(0.0, 0.55 + 0.3 * r.y, vv);
      let lean2 = (r2.z - 0.5) * (0.5 + 0.5 * head) * (f - 0.4);
      let bowl = 1.0 - ss(0.0, 0.85, p);
      let brk = (fl.r - 0.5) * 0.3 + (fl.g - 0.5) * 0.22 + (gr0.g - 0.5) * 0.2 + (cl.a - 0.5) * 0.15;
      let site = (0.5 - 0.12 * head) * bowl + (0.32 + 0.1 * head) * lip + 0.12 * (1.0 - ss(0.0, 0.08, dT)) + lean2 + brk * (1.0 + 0.6 * head) + 0.03 * head;
      let th = mix(0.82, -0.02, e0.x);
      let ew = 0.07 + tx * 6.0;
      zk = ss(th - ew, th + ew, site) * (0.7 + 0.3 * ss(0.3, 0.9, e0.x)) * ss(0.0, 0.05, e0.x);
      zk = max(zk, (0.3 + 0.12 * head) * ss(0.5, 1.0, e0.x) + P.skin.w * 0.6 * ss(0.2, 0.9, e0.x));
      if (P.wx2.w > 0.5) { zk = max(zk * 0.7, cov(gr0.g, clamp(e0.x * 0.7, 0.0, 0.8), 0.05)); }
    }
    let sk = P.skin.rgb * (0.85 + 0.3 * mix(cl.r, gr0.b, 0.5)) * (1.0 + e1.z * 0.8) * mix(1.0, lum(rel), 0.5);
    if (e0.z > 1.5 && e0.z < 2.5) { cc2 = mix(cc2, select(sk * 1.1, cc2 * vec3f(0.82, 0.8, 0.8), r.x < 0.5), 0.7); }
    cc2 = mix(cc2, sk, clamp(zk, 0.0, 1.0));
    let chan = mix(1.0 - ss(0.1, 0.6 + 0.3 * fl.r, p), 1.0 - ss(0.2, 0.9, p), two);
    let rk = clamp(e0.y * P.wx2.x, 0.0, 1.3) * mix(0.35 + 0.65 * chan, 0.85, P.skin.w) * (0.75 + 0.5 * fl.r);
    cc2 = mix(cc2, satu(cc2, 0.7) * vec3f(0.52, 0.5, 0.46), clamp(rk * 0.85, 0.0, 0.9));
    if (e0.w > 0.0) {
      let mm = (1.0 - ss(0.02, 0.06 + 0.14 * e0.w * (0.4 + fl.b), dT)) * (0.5 + 0.5 * pan);
      cc2 = mix(cc2, vec3f(lum(P.tgt.rgb)) * vec3f(0.6, 0.58, 0.38) * (0.7 + 0.6 * fl.b), clamp(mm * e0.w * 1.2, 0.0, 0.9));
    }
    if (rep > 0.0) {
      cc2 = mix(mix(P.fresh.rgb, P.clean.rgb, 0.25 * r.y) * (0.85 + 0.3 * cl.r) * (0.9 + 0.2 * r.x), sk * 1.15, zk * 0.7);
    }
    if (e0.z > 2.5) { cc2 = mix(cc2, P.fresh.rgb * grain, 0.55); }
    if (wx < 1.0) {
      let m0 = c0 * 0.92; let m1 = P.tgt.rgb;
      let dev = (c / m0 - 1.0) * (1.0 - wx) + (cc2 / m1 - 1.0) * wx;
      c = max(mix(m0, m1, wx) * (1.0 + dev * inverseSqrt(max((1.0 - wx) * (1.0 - wx) + wx * wx, 0.5))), vec3f(0.0));
    } else { c = cc2; }
  }

  let spA = t3.y * (0.4 + 0.6 * (1.0 - pan * 0.6) + 0.5 * low);
  var spall = 0.0;
  let core = satu(body, 1.05) * vec3f(1.12, 1.08, 1.04) * (0.85 + 0.3 * cl.r);
  if (spA > 0.01) {
    let spv = L(1, lq * vec2f(1.0, 1.3) + off.yx, 0.45).b;
    spall = cov(spv, clamp(spA * 0.25, 0.0, 0.4), 0.02);
    let spRim = cov(spv, clamp(spA * 0.25 + 0.04, 0.0, 0.45), 0.02) - spall;
    c = mix(c, core, spall * 0.5);
    c *= 1.0 - 0.12 * max(spRim, 0.0);
    h -= spall * 0.0025;
  }

  c *= 1.0 - 0.5 * t3.z * (0.6 + 0.4 * fl.r);

  let C = cells(q);
  let lA = mix(C.b.w, t2.w, mix(0.45, 0.85, wx)) * (1.0 - fresh) * (1.0 - rep);
  var lich = 0.0;
  if (lA > 0.01) {
    let style = P.amt2.w;
    let two = step(1.5, P.prof.w);
    let site = mix(mix(0.3 + 1.05 * pan, 0.55 + 0.7 * (1.0 - abs(p - 0.3) * 1.6), style), 0.6 + 0.45 * pan, two) * (0.8 + 0.4 * low);
    let lc = clamp(lA * site * (0.7 + 0.5 * mc.r) * 0.8, 0.0, 0.7) * (1.0 - spall * 0.8);
    let gr = L(0, q + goff, 1.6);
    let sw = (vn(q * 2.3 + goff, 23u) - 0.5) * 0.5 * lc;
    let fine = 1.0 - ss(0.004, 0.009, tx);
    let fr = select(0.5, L(0, q.yx + goff.yx + 0.41, 0.7).r, fine > 0.0);
    let big = cov(gr.g + (fr - 0.5) * 0.16 * fine + (gr.r - 0.5) * 0.12, clamp(lc * 0.95 + sw, 0.0, 0.7), 0.05);
    let small = cov(gr.r, clamp(lc * 0.5 - sw, 0.0, 0.45), 0.025);
    lich = max(big, small * 0.8);
    let sp = vn(q * 0.7 + goff, 21u);
    let kd = clamp(sp * 1.2 - 0.15 + (gr.a - 0.45) * 0.5 - 0.15 * step(big, small), 0.0, 1.0);
    var lcol = lichCol(kd, gr.b);
    lcol = mix(lcol, lcol * clamp(lum(c0) / 0.14, 0.65, 1.5), 0.6);
    lcol = mix(lcol, c * 1.35, 0.4);
    c = mix(c, lcol, lich * (0.55 + 0.3 * gr.b));
    h += lich * 0.0012 * (0.5 + gr.b);
  }

  var cav = 1.0;
  if (crack > 0.0) {
    let along = crack > 0.6;
    let run = vec2f(select(lq.x, lq.y, along), 0.5);
    let wob = (vn(run * 14.0 + off, 5u) - 0.5) * 0.025 + (vn(run * 45.0 + off, 6u) - 0.5) * 0.008;
    var d: f32; var len: f32;
    if (along) {
      d = abs(lq.x - pw * (0.25 + 0.5 * r.x) - wob - lq.y * (r.y - 0.5) * 0.4);
      len = 1.0 - ss(0.1, 0.3 * (0.6 + r2.z), dB);
    }
    else { d = abs(lq.y - ch * (0.3 + 0.4 * r.x) - wob - lq.x * (r.y - 0.3) * 0.8); len = 1.0; }
    let w = max(0.0015, tx * 0.9);
    let cr = (1.0 - ss(w * 0.4, w * 1.3, d)) * len * min(1.0, 0.004 / w);
    c *= 1.0 - 0.7 * cr; h -= cr * 0.004; cav -= cr * 0.5;
  }
  let chip = chipAt(b.z, f);
  if (chip > 0.002) { let e = 1.0 - ss(0.0, 0.012, dB); c = mix(c, core * 0.9, e * 0.6); }

  let mA = t3.x * (1.0 - fresh);
  var moss = 0.0;
  if (mA > 0.01) {
    let r3 = h3(id, sd + 13u);
    let inLap = (r3.x < 0.8 || P.prof.w > 1.5) && above > 0.9;
    let rag = L(2, q + vec2f(1.7, P.size.z * 3.0), 0.7);
    let md = L(5, q, 0.8).a;
    let tuft = L(5, q.yx + 0.3, 0.5).a;
    let sz = 0.7 + 0.7 * mA;
    var e: vec2f;
    if (inLap) {
      e = vec2f((f - (0.35 + 0.2 * r3.y)) * pw / min((0.06 + 0.06 * r3.z) * sz, pw * 0.3), dT / ((0.03 + 0.035 * r.x) * sz));
    }
    else { e = vec2f((p - 0.03) / (0.36 * sz), (v - (0.3 + 0.35 * r3.y)) * ch / ((0.05 + 0.06 * r3.z) * sz)); }
    let d = length(e) + (rag.b - 0.5) * 1.0 + (rag.g - 0.5) * 0.7 + (md - 0.5) * 1.1 + (tuft - 0.5) * 0.7 - 0.1 + 2.0 * (1.0 - ss(0.0, 0.03, min(f, 1.0 - f) * pw));
    let w = 0.08 + tx * 8.0;
    moss = 1.0 - ss(1.0 - w, 1.0 + w, d);
    if (moss > 0.0) {
      let dome = clamp(1.0 - d, 0.0, 1.0);
      let mcol = mix(vec3f(0.036, 0.036, 0.022), vec3f(0.10, 0.096, 0.054), clamp((md - 0.5) * 1.8 + 0.35 + dome * 0.35 + (r3.z - 0.5) * 0.4, 0.0, 1.0)) * clamp(1.0 + (tuft - 0.5) * 1.8, 0.55, 1.45);
      c = mix(c, mcol, moss * 0.92);
      h += moss * (0.004 + 0.012 * sqrt(dome)) * (0.4 + 1.2 * md);
      cav *= 1.0 - 0.3 * moss * (1.0 - md);
    }
  }
  if (lit > 0.0) {
    let lv = L0(2, q + 0.21, 1.6, 0.0).a;
    let lm = step(1.0 - 0.6 * lit * (0.2 + pan), lv) * step(0.3, lv) * (1.0 - ss(0.003, 0.008, tx));
    c = mix(c, mix(vec3f(0.11, 0.07, 0.04), vec3f(0.15, 0.10, 0.05), r.x), lm * 0.7);
  }
  if (fresh > 0.5) { c = mix(c, satu(c0, 1.2) * 1.2 * (0.85 + 0.3 * cl.r), 0.6); }

  let gapW = max(0.009, tx * 1.3);
  let gap = (1.0 - ss(gapW * 0.4, gapW * 1.6, dT)) * step(0.9, above);
  let throat = (1.0 - ss(0.0, 0.06, dT)) * step(0.5, above);
  if (b.w > 0.5) { c = mix(c, body * 0.95, ss(ch - 0.04, ch, v * ch) * 0.8); }
  let sx = f * pw; let sw = max(0.004, tx);
  let side = 1.0 - ss(sw * 0.3, sw * 1.5, sx);
  let gk = mix(0.65, 1.0, ss(0.004, 0.012, tx));
  c *= (1.0 - 0.42 * gap * gk) * (1.0 - 0.12 * throat) * (1.0 - 0.18 * side);
  cav *= (1.0 - 0.45 * gap * gk) * (1.0 - 0.25 * throat) * (1.0 - 0.22 * side);
  c *= 1.0 + 0.05 * (1.0 - nose);
  if (wx > 0.0) {
    let head = P.clean.w;
    let jk = P.wx.y * up.x * (1.0 + 0.7 * up.y) * (1.0 - 0.3 * head);
    let reach = ch * (0.15 + 0.05 * pan) * P.wx.w * (0.7 + 0.3 * up.x) * (1.0 + 1.3 * up.y) * (1.0 - 0.3 * head);
    let on = step(0.5, above);
    let core2 = 1.0 - ss(reach * 0.35, reach, dT);
    let course = core2 * on;
    let flank = (1.0 - ss(0.02, 0.4, p)) * (0.7 - 0.4 * head) + (1.0 - ss(0.0, 0.035, sx)) * 0.6;
    let crest = ss(0.55, 0.95, p) * (1.0 - ss(0.5, 1.0, v));
    var sh = 1.0 - clamp(0.55 * jk, 0.0, 0.8) * course;
    sh *= 1.0 - clamp(0.18 * P.wx.z, 0.0, 0.5) * clamp(flank, 0.0, 1.0);
    sh *= 1.0 + 0.08 * (1.0 - head) * min(P.wx.z, 1.5) * crest;
    sh /= max(0.5, 1.0 - (0.07 * P.wx.y * P.wx.w + 0.055 * P.wx.z) * (1.0 - 0.5 * head));
    sh *= 1.0 + 0.15 * e1.y * wx;
    let sd2 = select(sx, pw - sx, P.fresh.w < 0.0);
    sh *= 1.0 - 0.55 * e1.w * wx * (1.0 - ss(0.01, 0.09, sd2)) * (1.0 - ss(0.4, 1.0, v));
    if (b.w > 0.5) { sh *= 1.0 - 0.55 * wx * ss(ch - 0.03, ch + 0.01, dB); }
    c *= sh;
    h += e1.z * ((v - 0.5) * ch * 0.5 + (f - 0.5) * pw * 0.4) * wx;
  }
  var o: O; o.c = c; o.r = mix(0.72, 0.95, max(lich, moss)); o.h = h; o.cav = cav;
  o.k = max(gap, 0.6 * (1.0 - ss(0.0, 0.05, dT)) * step(0.9, above));
  return o;
}
`;
const CELLS = `//
struct C4 { a: vec4f, b: vec4f, c: vec4f };
fn cells(q: vec2f) -> C4 {
  let g = q / P.grid.zw - 0.5; let i = vec2i(floor(g)); let f = fract(g);
  var o: C4; o.a = vec4f(0.0); o.b = vec4f(0.0); o.c = vec4f(0.0);
  for (var k = 0; k < 4; k++) {
    let d = vec2i(k & 1, k >> 1); let w = select(1.0 - f.x, f.x, d.x == 1) * select(1.0 - f.y, f.y, d.y == 1);
    let ci = cell(i.x + d.x, i.y + d.y);
    o.a += TL[ci] * w; o.b += TL[ci + 2u] * w; o.c += TL[ci + 3u] * w;
  }
  return o;
}
fn markD(q: vec2f) -> vec2f {
  var o = vec2f(0.0);
  for (var k = 0; k < 2; k++) {
    let m = select(P.m0, P.m1, k == 1); if (m.w < 0.5) { continue; }
    let d = q - m.xy; let e = max(abs(d) - m.z, vec2f(0.0));
    o.y = max(o.y, 1.0 - ss(0.0, 0.5, length(e)));
    if (d.y < 0.0) { o.x = max(o.x, (1.0 - ss(m.z * 0.6, m.z + 0.2 - d.y * 0.1, abs(d.x))) * exp(d.y / 2.5)); }
  }
  return o;
}
`;
const SHEET = `fn sheet(q: vec2f, corr: bool) -> O {
  let W = P.size.x; let H = P.size.y; let pw = P.prof.x; let dep = P.prof.z;
  let age = P.col.w; let wear = clamp(max(age * 0.8, P.amt.w * 0.8), 0.0, 1.2) * P.ext.z;
  let bare = P.U.w;
  let quiet = P.ext.w;
  let blot = 1.0 - quiet;
  let C = cells(q);
  let sw = select(pw, pw * round(1.0 / pw), corr);
  let si = i32(floor(q.x / sw)); let sx = q.x - f32(si) * sw;
  let nl = max(1.0, round(H / select(2.0, 3.0, corr)));
  let lh = H / nl;
  let stag = select((f32(si & 1) - 0.5) * 0.35, 0.0, corr) * step(1.5, nl);
  let ly = q.y / lh + stag;
  let li = clamp(floor(ly), 0.0, nl - 1.0);
  let lf = (ly - li) * lh;
  let hasLap = step(0.5, li); let hasTop = step(li, nl - 1.5);
  let below = select(9.0, lh - lf, hasTop > 0.5);
  let r = h3(vec2i(si, i32(li)), sd); let rc = h3(vec2i(si, 99), sd);
  let off = r.xy * 5.0;
  let goff = vec2f(P.size.z * 11.0, P.size.z * 3.0);
  let mt = L(4, q + off, 2.0);
  let mt2 = L(4, q * vec2f(1.0, 0.7) + goff, 2.6);
  let mc = L(3, q + goff, 8.0);
  let fl = L(2, q + goff + vec2f(rc.x, 0.0), 1.6);
  let down = 1.0 - clamp(q.y / H, 0.0, 1.0);
  let seamD = min(sx, sw - sx);
  let c0 = P.col.rgb; let l0 = lum(c0);
  let mk = markD(q);

  var h = 0.0; var cav = 1.0; var onSeam = 0.0; var trough = 0.0; var k = 0.0;
  let u = sx / sw;
  if (corr) {
    let a = q.x / pw * 2.0 * PI;
    var pr = 0.5 + 0.5 * cos(a);
    if (P.V.w > 0.5) { let d = abs(fract(q.x / pw + 0.5) - 0.5); pr = 1.0 - clamp((d - 0.12) / 0.18, 0.0, 1.0); }
    h = pr * dep; trough = 1.0 - pr;
    h += (mt.r - 0.5) * 0.006 * wear * (0.3 + 0.7 * blot);
    let lapE = 1.0 - ss(0.0, max(0.006, tx), abs(sx - pw * 0.25));
    h += step(sx, pw * 0.25) * 0.0015; k = lapE * 0.5;
  } else {
    let env = sin(u * PI);
    let m1 = sin((lf / lh) * PI * (1.0 + floor(r.z * 3.0)) + r.x * 6.0);
    let m2 = sin((lf / lh) * PI * (3.0 + floor(r.y * 3.0)) + r.z * 6.0 + u * 2.0);
    h = env * (0.004 * m1 + 0.0015 * m2) * (0.5 + wear) + (mt.r - 0.5) * 0.012 * env * (0.4 + wear);
    let hw = max(0.007, tx * 0.75);
    onSeam = 1.0 - ss(hw, hw + max(0.003, tx * 0.5), seamD);
    let inner = step(0.02, q.x) * step(q.x, W - 0.02);
    onSeam *= inner;
    h += onSeam * dep;
    cav *= 1.0 - 0.35 * (1.0 - ss(0.0, 0.05, seamD)) * (1.0 - onSeam) * inner;
    trough = env * 0.5;
  }
  let lapL = (1.0 - ss(0.0, max(0.008, tx * 1.2), lf)) * hasLap;
  h += hasLap * 0.004 * (1.0 - ss(0.0, 0.3, lf));

  var c = c0;
  var rough = 0.42;
  let rep = step(0.93, r.z) * step(0.4, wear);
  let wk = wear * (1.0 - 0.7 * rep);
  if (bare > 0.5) {
    let dull = clamp(0.3 + wk * 0.6 + (mc.b - 0.5) * 0.5 + (r.x - 0.5) * 0.3, 0.0, 1.0);
    let spang = L(1, q + off, 1.6).b;
    c = mix(c0, vec3f(0.30, 0.30, 0.29), dull * 0.6) * (0.92 + 0.16 * r.y) * (0.95 + 0.1 * spang);
    c = mix(c, vec3f(0.5, 0.5, 0.48), cov(mt.g, 0.12 * wk * (0.5 + trough), 0.05) * 0.5);
    rough = mix(0.35, 0.6, dull);
  } else {
    let chalk = clamp(wk * 0.55 + (r.x - 0.5) * (0.35 + 0.45 * quiet) * max(wk, 0.6 * quiet) + ((mt.b - 0.5) * 0.4 + (mc.b - 0.5) * 0.25) * wk * (0.15 + 0.85 * blot) + (1.0 - P.amt2.y) * 0.1, 0.0, 1.0);
    let rich = satu(c0, 1.08) * 0.9;
    let dull = mix(c0, vec3f(l0) * vec3f(1.1, 1.0, 0.95), 0.28) * 1.22 + 0.006;
    c = mix(rich, dull, chalk);
    c *= 1.0 + (r.y - 0.5) * 0.08;
    rough = mix(0.5, 0.75, chalk) + (r.y - 0.5) * 0.06;
  }
  let nearSeam = (1.0 - ss(0.0, 0.07, seamD));
  let dirtA = clamp((C.b.z * 0.6 + down * 0.35 + nearSeam * 0.25 + trough * 0.3 * f32(corr) + mk.x * 0.6) * wk, 0.0, 1.0);
  let dirt = covS(mt2.b * 0.5 + fl.r * 0.3 + mc.g * 0.2, dirtA * 0.8, 0.35);
  var dirtK = dirt * (0.6 * blot + 0.08);
  if (quiet > 0.5) {
    let ri = i32(floor(q.x / pw)); let rr = h3(vec2i(ri, i32(li)), sd + 51u);
    let foot = 1.0 - clamp(lf / lh, 0.0, 1.0);
    dirtK = trough * ss(0.5, 1.0, rr.x) * (0.15 + 0.5 * foot * foot) * (0.6 + 0.8 * fl.r) * 0.6;
  }
  c = mix(c, satu(c, 0.8) * vec3f(0.66, 0.64, 0.6), dirtK);
  rough = mix(rough, 0.8, dirtK);
  c *= 1.0 - 0.35 * max(C.c.z, mk.x) * (0.4 + 0.6 * fl.r);

  var fix = 0.0; var fixRun = 0.0; var fixHalo = 0.0;
  {
    let rowS = select(lh, 0.9, corr);
    let colS = select(sw, pw * select(3.0, 2.0, quiet > 0.5), corr);
    let fy = select(lf - 0.06, (fract(q.y / rowS + 0.5) - 0.5) * rowS, corr);
    let row = i32(floor(select(li, q.y / rowS + 0.5, corr)));
    let fxp = select(sx - sw * 0.5, q.x, corr);
    let colI = select(si, i32(floor(fxp / colS)), corr);
    let fx = select((fract(sx / sw * 2.0) - 0.5) * sw * 0.5, (fract(fxp / colS) - 0.5) * colS, corr);
    let fr = h3(vec2i(colI * 2 + i32(step(0.5, u)), row), sd + 31u);
    let on = select(hasLap, 1.0, corr) * step(0.1, q.y);
    let d = length(vec2f(fx, fy));
    let rad = max(0.007, tx * 0.8);
    fix = (1.0 - ss(rad * 0.7, rad * 1.2, d)) * on;
    var len = 0.1 + 0.6 * fr.x * fr.x;
    var t = -fy / len; var run = fr; var runOn = on;
    if (!corr) {
      run = h3(vec2i(colI * 2 + i32(step(0.5, u)), row + 1), sd + 31u); len = 0.15 + 0.7 * run.x * run.x;
      t = (below + 0.06) / len; runOn = hasTop;
    }
    let wob = (vn(vec2f(q.y * 8.0, fr.y * 50.0), 9u) - 0.5) * 0.01;
    let rw = (0.006 + 0.012 * fr.z) * (1.0 - 0.6 * clamp(t, 0.0, 1.0));
    fixRun = (1.0 - ss(rw * 0.4, max(rw, tx), abs(fx + wob))) * step(0.0, t) * (1.0 - ss(0.3, 1.0, t)) * runOn * step(1.0 - 0.6 * wk, run.y);
    fixHalo = (1.0 - ss(0.008, 0.02 + 0.03 * fr.z * mt.g, d)) * on * step(1.0 - 0.7 * wk, fr.y);
    if (corr) {
      let fr2 = h3(vec2i(colI * 2 + i32(step(0.5, u)), row + 1), sd + 31u); let len2 = 0.1 + 0.6 * fr2.x * fr2.x;
      let tt = (rowS - fy) / len2;
      fixRun = max(fixRun, (1.0 - ss(rw * 0.4, max(rw, tx), abs(fx + wob))) * (1.0 - ss(0.3, 1.0, tt)) * step(1.0 - 0.6 * wk, fr2.y));
    }
  }

  let rv = L(4, q * vec2f(1.0, 0.6) + off.yx + 0.4, 1.1).g * 0.7 + fl.r * 0.3;
  let eave = (1.0 - ss(0.0, 0.06 + 0.3 * mc.r * (0.4 + r.y), q.y)) * blot;
  let lapZ = (1.0 - ss(0.0, 0.05 + 0.12 * r.x, lf)) * hasLap;
  let lapRun = exp(-below / (0.15 + 0.5 * r.y)) * ss(0.45, 0.9, fl.r + (mt.b - 0.5) * 0.4);
  let verge = 1.0 - ss(0.0, 0.12, min(q.x, W - q.x));
  let seamZ = (1.0 - ss(0.0, 0.04, seamD)) * 0.45;
  let zone = max(max(eave, lapZ * 0.7), max(verge * 0.5, seamZ));
  let rA = clamp((zone * 0.7 + 0.06 * ss(0.6, 0.95, C.c.y) + 0.18 * trough * f32(corr) * down * down + mk.y * 0.3) * wk * (0.5 + r.z * 0.8 + 0.3 * bare), 0.0, 1.0);
  let rK = 0.75 * blot;
  var rust = max(cov(rv, rA * rK, 0.03), fixHalo * cov(rv, 0.6, 0.02) * (0.35 + 0.65 * blot));
  let halo = max(cov(rv, rA * rK + 0.1 * step(0.01, rA), 0.05) - rust, 0.0) * blot;
  let rustC = mix(vec3f(0.17, 0.072, 0.032), vec3f(0.085, 0.042, 0.025), clamp(L(1, q, 0.8).r * 1.6 - 0.3 + (rv - 0.8), 0.0, 1.0));
  let stain = clamp(max(fixRun, lapRun * 0.7 * step(0.4, r.x + 0.3 * mc.a)) * wk, 0.0, 1.0);
  c = mix(c, mix(c, rustC * 1.2, 0.6) * 0.85, stain * (0.7 - 0.25 * quiet));
  c = mix(c, mix(c * 1.3 + 0.02, rustC, 0.4), halo * 0.6);
  c = mix(c, rustC, rust * 0.8);
  rough = mix(rough, 0.9, max(rust, stain * 0.5));
  h -= rust * 0.0008;
  let scr = step(1.0 - 0.5 * wk, mt.a) * step(0.05, mt.a) * (1.0 - ss(0.006, 0.02, tx)) * step(0.5, mc.a);
  c = mix(c, c * 1.35 + 0.015, scr * 0.5 * blot);

  let gr = L(0, q + goff, 1.2);
  let lich = cov(gr.g, clamp(C.b.w * 0.2 * wk * (0.2 + down + nearSeam * 0.6), 0.0, 0.25), 0.04) * blot;
  c = mix(c, mix(vec3f(0.24, 0.24, 0.22), c * 1.6, 0.6) * (0.7 + 0.6 * gr.b), lich * 0.5);
  rough = mix(rough, 0.9, lich);

  c = mix(c, c * 0.55 + 0.01, fix * (0.8 - 0.3 * quiet)); h += fix * 0.004;
  c *= 1.0 - (0.45 - 0.15 * quiet) * lapL - 0.3 * k;
  c *= 1.0 - 0.15 * (1.0 - ss(0.0, 0.06, below));
  cav *= 1.0 - 0.4 * lapL;
  c = mix(c, c * 1.2 + 0.008, onSeam * 0.5);
  var o: O; o.c = c; o.r = rough; o.h = h; o.cav = cav; o.k = rust;
  return o;
}
`;
const BUILT = `//
fn mk(k: u32) -> u32 { return (u32(P.size.w) + k) * 6u + 4u; }
fn built(q: vec2f) -> O {
  let W = P.size.x; let H = P.size.y; let pw = P.prof.x; let dep = P.prof.z;
  let G = P.wx.x; let cap = P.wx.w;
  let sw = pw * P.sh.x;
  let si = clamp(i32(floor(q.x / sw)), 0, 15); let sx = q.x - f32(si) * sw; let u = sx / sw;
  let A = TL[mk(u32(si))]; let Bq = TL[mk(u32(si)) + 1u];
  let c0 = P.col.rgb; let l0 = lum(c0);
  let d = abs(fract(q.x / pw + 0.5) - 0.5);
  let pr = 1.0 - clamp((d - 0.12) / 0.18, 0.0, 1.0);
  let trough = 1.0 - pr;
  let ri = i32(floor(q.x / pw));
  let goff = vec2f(P.size.z * 11.0, P.size.z * 3.0);
  let fl = L(2, q + goff, 1.6);
  let mt = L(4, q + vec2f(A.w, Bq.x), 2.0);
  let toCap = (H - cap) - q.y;
  let onCap = step(toCap, 0.0);

  let fade = clamp(0.45 + A.x * 0.6 * G, 0.0, 1.0);
  let rich = satu(c0, 1.08) * 0.9;
  let dull = mix(c0, vec3f(l0) * vec3f(1.1, 1.0, 0.95), 0.28) * 1.22 + 0.006;
  var c = mix(rich, dull, fade) * (1.0 + Bq.y * 0.07 * G);
  var rough = P.wx2.z + (fade - 0.45) * 0.3 + Bq.y * 0.05;

  let rowF = (q.y - P.sh.y) / P.sh.z;
  let bay = sin(fract(rowF) * PI);
  let env = sin(clamp(u, 0.0, 1.0) * PI);
  var h = pr * dep;
  h += G * (A.y * (u - 0.5) * sw * 0.02);
  h += G * env * (0.005 * sin(q.y * Bq.x * 1.3 + A.w) + 0.002 * bay * (0.6 + A.z));
  h += G * (mt.r - 0.5) * 0.003 * env;
  var cav = 1.0;

  let inner = step(0.5, f32(si));
  let lw = max(0.012, tx * 1.1);
  let lapE = (1.0 - ss(lw * 0.5, lw * 1.6, abs(sx - pw * 0.3))) * inner;
  let lapT = (1.0 - ss(0.0, pw * 0.35, abs(sx - pw * 0.02))) * inner;
  let lapS = (1.0 - ss(0.0, 0.09, abs(sx - pw * 0.55))) * inner;
  h += inner * (1.0 - ss(pw * 0.15, pw * 0.4, sx)) * 0.003;
  c *= 1.0 - (0.4 * lapE + 0.2 * lapS) * min(G, 1.3);
  c = mix(c, c * 1.15 + 0.005, lapT * 0.5 * min(G, 1.0));
  cav *= 1.0 - 0.2 * lapE;

  let row = clamp(round(rowF), 0.0, P.sh.w);
  let fy = q.y - (P.sh.y + row * P.sh.z);
  let colS = pw * 3.0;
  let stag = row - 3.0 * floor(row / 3.0);
  let ci = floor(q.x / colS - stag / 3.0 + 0.33);
  let fx = q.x - (ci * 3.0 + stag + 0.5) * pw;
  let has = step(0.3, hh(vec2i(i32(ci), i32(row)), sd + 61u)) * step(row, P.sh.w - 0.5);
  let fr = max(0.017, tx * 1.2);
  let fd = length(vec2f(fx, fy));
  let fix = (1.0 - ss(fr * 0.6, fr * 1.3, fd)) * has;
  let dimple = (1.0 - ss(fr, 0.05, fd)) * has;
  h -= dimple * 0.004;
  c *= 1.0 - 0.18 * dimple * min(G, 1.0);
  c *= 1.0 - 0.05 * (1.0 - ss(0.0, 0.06, abs(fy))) * min(G, 1.0);

  var dirt = 0.0;
  for (var k = 24u; k < 28u; k++) {
    let m = TL[mk(k)]; if (m.w < 0.5) { continue; }
    let o = (f32(ri) + 0.5) * pw - m.x; let t = abs(o) / (pw * m.y * 0.5 + 0.01);
    if (t < 1.0) {
      let rr = hh(vec2i(ri, i32(k)), sd);
      let len = m.z * (0.5 + 0.7 * rr) * (1.0 - 0.5 * t);
      dirt = max(dirt, (1.0 - ss(len * 0.3, len, q.y + (fl.r - 0.5) * 0.3)) * (0.35 + 0.65 * trough) * (0.7 + 0.5 * fl.r));
    }
  }
  dirt = clamp(dirt * G, 0.0, 1.0);
  c = mix(c, satu(c, 0.6) * vec3f(0.6, 0.58, 0.55), dirt * 0.7);
  rough = mix(rough, 0.85, dirt);

  var run = 0.0; var rustK = 0.0;
  for (var k = 16u; k < 24u; k++) {
    let m = TL[mk(k)]; let m2 = TL[mk(k) + 1u]; if (m2.x < 0.5) { continue; }
    let t = (m.y - q.y) / m.z; let dx = q.x - m.x;
    if (t > -0.1 && t < 1.0 && abs(dx) < 0.3) {
      let tt = clamp(t, 0.0, 1.0);
      let w = m2.z * mix(1.0 - 0.6 * tt, (0.5 + 1.3 * sin(min(tt * 2.0, 1.0) * 1.57)) * (1.0 - 0.4 * tt), m2.w);
      let wob = (vn(vec2f(q.y * 4.0, m2.y * 40.0), 9u) - 0.5) * 0.03 + m2.w * 0.05 * tt;
      let lr = hh(vec2i(ri, i32(k)), sd + 71u);
      let lane = (0.45 + 0.55 * lr) * (1.0 - ss(0.3 + 0.5 * lr, 0.5 + 0.5 * lr, t));
      let a = (1.0 - ss(w * 0.2, w * 1.3, abs(dx + wob))) * ss(-0.03, 0.03, t) * (1.0 - ss(0.1 + 0.3 * m2.y, 1.0, t)) * (0.55 + 0.9 * fl.r) * (0.55 + 0.45 * trough) * mix(1.0, lane * 1.3, m2.w);
      let hd = vec2f(dx * mix(1.0, 1.8, m2.w), (q.y - m.y) * mix(1.0, 0.3, m2.w));
      let halo = (1.0 - ss(0.01, 0.05, length(hd) + (mt.g - 0.5) * 0.03));
      let v = max(a, halo);
      if (v > run) { run = v; rustK = m.w; }
    }
  }
  run = clamp(run * G, 0.0, 1.0);
  let grimeC = satu(c, 0.6) * 0.55;
  let rustC = P.skin.rgb;
  c = mix(c, mix(grimeC, rustC, rustK), clamp(run * 1.1, 0.0, 0.9));
  rough = mix(rough, 0.88, run);

  var sc = 0.0;
  for (var k = 28u; k < 30u; k++) {
    let m = TL[mk(k)]; if (TL[mk(k) + 1u].x < 0.5) { continue; }
    let dir = vec2f(sin(m.w), cos(m.w)); let o = q - m.xy;
    let a = dot(o, dir) / m.z; let b = dot(o, vec2f(dir.y, -dir.x));
    if (abs(a) < 0.6 && abs(b) < 0.15) {
      let ln = floor(b / 0.035); let rr = h3(vec2i(i32(ln), i32(k)), sd + 3u);
      let w = max(0.008, tx);
      let one = (1.0 - ss(w * 0.5, w * 1.4, abs(fract(b / 0.035) - 0.5) * 0.035)) * (1.0 - ss(0.15 + 0.2 * rr.x, 0.3 + 0.25 * rr.y, abs(a + (rr.z - 0.5) * 0.3)));
      let smear = (1.0 - ss(0.03, 0.12, abs(b))) * (1.0 - ss(0.2, 0.55, abs(a)));
      sc = max(sc, max(one * step(0.3, rr.z) * (1.0 - ss(0.08, 0.13, abs(b))), smear * 0.35) * (0.5 + 0.5 * pr));
    }
  }
  sc *= min(G, 1.0);
  c = mix(c, mix(c * 1.5, vec3f(l0 * 1.7), 0.3), sc * 0.7);
  rough = mix(rough, 0.7, sc);

  c = mix(c, c * 0.4 + 0.01, fix * 0.9 * min(G, 1.0));
  h += fix * 0.004;

  c *= 1.0 - 0.12 * (1.0 - ss(0.0, 0.05, q.y)) * min(G, 1.0);

  let under = (1.0 - ss(0.0, 0.08, toCap)) * (1.0 - onCap);
  let under2 = (1.0 - ss(0.01, 0.04, toCap)) * (1.0 - onCap);
  c *= 1.0 - (0.18 * under + 0.3 * under2) * min(G, 1.0);
  cav *= 1.0 - 0.4 * under;
  if (onCap > 0.5) {
    let seg = floor(q.x / 2.0); let sx2 = q.x - seg * 2.0;
    let e = -toCap;
    c = mix(rich, dull, 0.55 + 0.15 * (hh(vec2i(i32(seg), 5), sd) - 0.5)) * 1.03;
    c *= 1.0 + 0.15 * (1.0 - ss(0.0, 0.03, e));
    c *= 1.0 - 0.45 * (1.0 - ss(0.005, max(0.02, tx), sx2)) * step(0.5, seg);
    let cf = length(vec2f((fract(q.x / 0.44) - 0.5) * 0.44, e - 0.06));
    c = mix(c, c * 0.45 + 0.012, (1.0 - ss(fr * 0.6, fr * 1.3, cf)) * 0.8);
    rough = P.wx2.z + 0.05;
    h = dep + 0.006; cav = 1.0;
  }
  var o: O; o.c = c; o.r = clamp(rough, 0.2, 0.95); o.h = h; o.cav = cav; o.k = 0.0;
  return o;
}
`;
const FELT = `fn felt(q: vec2f) -> O {
  let W = P.size.x; let H = P.size.y; let age = P.col.w; let wear = clamp(age + 0.3 * P.amt.w, 0.0, 1.2) * P.ext.z;
  let bat = P.V.w > 0.5;
  let C = cells(q);
  let goff = vec2f(P.size.z * 11.0, P.size.z * 3.0);
  var id: vec2i; var e: f32; var along: f32; var across: f32; var h = 0.0; var cav = 1.0; var lapL = 0.0;
  var endL = 0.0; var strip: f32;
  if (bat) {
    let pw = P.prof.x; let i = floor(q.x / pw); id = vec2i(i32(i), 0); across = q.x - i * pw; along = q.y; strip = pw;
    e = min(across, pw - across);
    let bw = 0.035; let ridge = max(0.0, 1.0 - e / bw) * step(0.03, q.x) * step(q.x, W - 0.03);
    h = ridge * 0.03;
    lapL = (1.0 - ss(0.0, max(0.006, tx), abs(across - 0.06))) * step(0.1, q.x);
    cav *= 1.0 - 0.3 * (1.0 - ss(bw, bw + 0.05, e)) * step(bw, e);
  } else {
    let ch = P.prof.y; let j = floor(q.y / ch); across = q.y - j * ch; strip = ch;
    let len = 5.0; let xo = q.x + hh(vec2i(i32(j), 3), sd) * len; let i = floor(xo / len); along = xo - i * len;
    id = vec2i(i32(i), i32(j)); e = across;
    let w = max(0.008, tx * 1.2);
    lapL = (1.0 - ss(w * 0.3, w * 1.5, ch - across)) ;
    endL = 1.0 - ss(w * 0.3, w * 1.5, along);
    h = 0.006 * (1.0 - across / ch) + 0.004 * (1.0 - ss(0.0, 0.1, across));
    cav *= 1.0 - 0.4 * lapL;
  }
  let r = h3(id, sd);
  let lq = select(q, q.yx, !bat);
  let ft = L(5, q + r.xy * 3.0, 0.8);
  let ft2 = L(5, lq + r.yx * 5.0, 2.6);
  let mc = L(3, q + goff, 8.0);
  let mc2 = L(3, lq * vec2f(1.6, 0.8) + r.xy * 8.0, 6.0);
  let fl = L(2, q + goff, 2.4);
  let mt = L(4, q + goff, 3.0);
  let down = 1.0 - clamp(q.y / H, 0.0, 1.0);
  let mk = markD(q);
  let c0 = P.col.rgb;
  let toLap = select(strip - across, e, bat);
  let nearLap = 1.0 - ss(0.0, 0.22, toLap);
  var c = c0 * (1.0 + (r.x - 0.5) * 0.22) * (0.78 + 0.44 * ft.r);
  c *= vec3f(1.0 + (r.y - 0.5) * 0.06, 1.0, 1.0 - (r.y - 0.5) * 0.06);
  let fade = clamp(wear * 0.5 + (mc.b - 0.5) * 0.7 + (r.z - 0.5) * 0.4, 0.0, 1.0);
  c = mix(c, c * 1.4 + 0.006, fade * 0.7);
  var rough = 0.92;
  h += (ft.g - 0.5) * 0.002 + (ft2.g - 0.5) * 0.012 * wear + (mt.r - 0.5) * 0.008;
  let lossA = clamp(wear * (0.06 + 0.22 * ss(0.5, 1.0, C.c.y) + 0.15 * (1.0 - ss(0.0, 0.2, e))), 0.0, 0.5);
  let loss = covS(mc2.r * 0.7 + ft2.b * 0.3, lossA, 0.2 + tx * 2.0);
  c = mix(c, c0 * 0.7, loss * 0.6);
  rough = mix(rough, 0.6, loss);
  h -= loss * 0.0015;
  let dust = covS(mc.g * 0.6 + fl.r * 0.4, clamp(wear * (0.08 + 0.5 * nearLap) * (0.6 + 0.6 * down), 0.0, 0.8), 0.4);
  c = mix(c, vec3f(0.10, 0.095, 0.085), dust * 0.3);
  let tar = (1.0 - ss(0.0, 0.015 + 0.03 * ft2.b, select(strip - across, abs(across - 0.06), bat))) * ss(0.2, 0.5, mc2.b);
  c = mix(c, vec3f(0.018), tar * 0.7); rough = mix(rough, 0.5, tar * 0.7);
  c *= 1.0 - 0.6 * max(lapL, endL);
  c *= 1.0 - 0.12 * (1.0 - ss(0.0, 0.08, toLap));
  let pc = floor(q / vec2f(2.4, 1.8)); let pr = h3(vec2i(pc), sd + 77u);
  if (pr.x < 0.14 * wear) {
    let ctr = (pc + 0.35 + 0.3 * pr.yz) * vec2f(2.4, 1.8); let hs = vec2f(0.35 + 0.4 * pr.y, 0.25 + 0.25 * pr.z);
    let d = abs(q - ctr) - hs; let dd = max(d.x, d.y) + (ft2.b - 0.5) * 0.01;
    let inside = 1.0 - ss(-tx, tx, dd);
    let rim = 1.0 - ss(0.0, 0.012 + 0.02 * ft2.b, abs(dd));
    c = mix(c, c0 * select(0.88, 1.12, pr.z > 0.5) * (0.85 + 0.3 * L(5, q.yx, 0.8).r), inside);
    c = mix(c, vec3f(0.025), rim * 0.4); rough = mix(rough, 0.5, rim * 0.8);
    h += inside * 0.005;
  }
  c *= 1.0 - 0.3 * max(C.c.z, mk.x);
  let mA = clamp(C.c.x * (0.1 + 0.8 * nearLap * nearLap) * P.ext.z, 0.0, 0.7);
  let moss = cov(fl.b, mA, 0.08);
  let md = ft.a;
  c = mix(c, mix(vec3f(0.038, 0.038, 0.025), vec3f(0.085, 0.08, 0.052), md), moss * 0.9);
  h += moss * 0.01 * (0.7 + 0.6 * md);
  let lich = covS(mc.r * 0.75 + L(0, q + goff, 2.0).g * 0.25, C.b.w * (0.15 + 0.3 * nearLap) * P.ext.z, 0.12) * (1.0 - moss);
  c = mix(c, vec3f(0.14, 0.14, 0.125), lich * 0.5);
  rough = mix(rough, 0.95, max(moss, lich));
  var o: O; o.c = c; o.r = rough; o.h = h; o.cav = cav; o.k = 0.0;
  return o;
}
`;
const main = (body) => `
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u) {
  if (BLK[w.x + w.y * 4096u] == 0xffffffffu) { return; }
  let B = blk(w); let px = vec2i(B.xy * 8u + l.xy);
  P = RP_[B.z];
  tx = 1.0 / P.rect.z; sd = u32(P.size.z * 100000.0);
  let q0 = (vec2f(px) + 0.5 - P.rect.xy) * tx;
  let q = clamp(q0, vec2f(0.0005, -0.08), P.size.xy - 0.0005);
  let kind = i32(P.rect.w);
  var o: O;
  ${body}
  o.c = clamp(o.c, vec3f(0.0), vec3f(1.0));
  textureStore(oC, px, vec4f(sqrt(o.c), o.r));
  textureStore(oH, px, vec4f(o.h, o.cav, o.k, 0.0));
  let cut = kind == 0 && q.x < P.sh.x && q.y < P.sh.y;
  if ((px.x & 3) == 0 && (px.y & 3) == 0 && all(q0 == q) && !cut) {
    let b = B.z * 8u; let a = vec3u(o.c * 1024.0 + 0.5);
    atomicAdd(&ACC[b], a.x); atomicAdd(&ACC[b + 1u], a.y); atomicAdd(&ACC[b + 2u], a.z); atomicAdd(&ACC[b + 3u], 1u);
  }
}`;
export const COMPOSE =
  HEAD +
  CELLS +
  TILE +
  SHEET +
  BUILT +
  FELT +
  main(`if (kind == 0) {
    let n = select(1, 2, tx > 0.012);
    o.c = vec3f(0.0); o.cav = 0.0;
    for (var i = 0; i < n; i++) {
      let t = tile(clamp(q + vec2f(0.3, -0.35) * tx * f32(i), vec2f(0.0005, -0.08), P.size.xy - 0.0005));
      if (i == 0) { o = t; } else { o.c = (o.c + t.c) * 0.5; o.cav = (o.cav + t.cav) * 0.5; }
    }
  } else if (kind == 3) { o = felt(q); } else {
    let bt = kind == 2 && P.wx.x > 0.0;
    if (bt) { o = built(q); }
    if (!bt || P.wx2.y < 1.0) {
      let b = sheet(q, kind == 2);
      if (bt) {
        o.c = mix(b.c, o.c, P.wx2.y); o.r = mix(b.r, o.r, P.wx2.y); o.h = mix(b.h, o.h, P.wx2.y);
        o.cav = mix(b.cav, o.cav, P.wx2.y);
      } else { o = b; }
    }
  }`);

export const LIGHT =
  COMMON +
  /* wgsl */ `
@group(0) @binding(2) var iC: texture_2d<f32>;
@group(0) @binding(3) var iH: texture_2d<f32>;
@group(0) @binding(4) var<storage, read_write> ACC: array<atomic<u32>>;
@group(0) @binding(5) var oA: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(6) var<uniform> SUN: vec4f;
var<private> P: RP;
fn H(p: vec2i) -> f32 { return textureLoad(iH, clamp(p, vec2i(P.box.xy), vec2i(P.box.zw) - 1), 0).x; }
fn Hf(p: vec2f) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p);
  return mix(mix(H(i), H(i + vec2i(1, 0)), f.x), mix(H(i + vec2i(0, 1)), H(i + vec2i(1, 1)), f.x), f.y);
}

@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u) {
  if (BLK[w.x + w.y * 4096u] == 0xffffffffu) { return; }
  let B = blk(w); let px = vec2i(B.xy * 8u + l.xy);
  P = RP_[B.z];
  let tx = 1.0 / P.rect.z; let kind = i32(P.rect.w);
  if (SUN.w > 0.5) {
    let b = B.z * 8u; let cnt = max(f32(atomicLoad(&ACC[b + 3u])), 1.0);
    let cnt2 = max(f32(atomicLoad(&ACC[b + 6u])), 1.0);
    let mean = vec3f(f32(atomicLoad(&ACC[b])), f32(atomicLoad(&ACC[b + 1u])), f32(atomicLoad(&ACC[b + 2u]))) / (cnt * 1024.0);
    let g = mix(vec3f(1.0), clamp(P.tgt.rgb / max(mean, vec3f(1e-3)), vec3f(0.35), vec3f(3.0)), P.N.w);
    let q = clamp((vec2f(px) + 0.5 - P.far.xy) / P.far.z, vec2f(0.0), P.size.xy);
    var acc = vec3f(0.0); var wsum = 0.0;
    for (var j = 0; j < 14; j++) { for (var i = 0; i < 14; i++) {
        let jt = h3(vec2i(i, j) + px * 16, 5u).xy;
        let o = (vec2f(f32(i), f32(j)) + jt) / 14.0 * 2.0 - 1.0;
        let wt = (1.0 - abs(o.x)) * (1.0 - abs(o.y));
        let s = clamp(q + o * 1.0, vec2f(0.01), P.size.xy - 0.01);
        let t = textureLoad(iC, vec2i(P.rect.xy + s * P.rect.z), 0).rgb;
        acc += t * t * wt; wsum += wt;
      } }
    let c = min(acc / wsum * g, vec3f(1.0));
    textureStore(oA, px, 0, vec4f(sqrt(c), 1.0));
    textureStore(oA, px, 1, vec4f(0.5, 0.5, f32(atomicLoad(&ACC[b + 5u])) / (cnt2 * 1024.0), f32(atomicLoad(&ACC[b + 4u])) / (cnt2 * 1024.0)));
    return;
  }
  let C = textureLoad(iC, px, 0); let Hh = textureLoad(iH, px, 0);
  let h = Hh.x;
  let hl = H(px - vec2i(1, 0)); let hr = H(px + vec2i(1, 0)); let hd = H(px - vec2i(0, 1));
  let hu_ = H(px + vec2i(0, 1));
  var dx = (hr - hl) / (2.0 * tx); var dy = (hu_ - hd) / (2.0 * tx);
  if (kind == 0) {
    let lim = 0.012 + tx * 1.5;
    if (abs(hu_ - h) > lim || abs(h - hd) > lim) {
      dy = select((hu_ - h) / tx, (h - hd) / tx, abs(h - hd) < abs(hu_ - h)); if (abs(dy) * tx > lim) { dy = -0.1; }
    }
    let cx = (f32(px.x) + 0.5 - P.rect.x) * tx / P.prof.x; let cw = tx / P.prof.x;
    if (floor(cx - cw) != floor(cx)) { dx = (hr - h) / tx; } else if (floor(cx + cw) != floor(cx)) { dx = (h - hl) / tx; }
    else if (abs(hr - h) > lim * 1.5 || abs(h - hl) > lim * 1.5) {
      dx = select((hr - h) / tx, (h - hl) / tx, abs(h - hl) < abs(hr - h));
    }
  }
  dx = clamp(dx, -3.0, 3.0); dy = clamp(dy, -3.0, 3.0);
  let n = normalize(vec3f(-dx, -dy, 1.0));

  var occ = 0.0;
  let reach = select(0.10, 0.16, kind == 0);
  for (var k = 0; k < 8; k++) {
    let a = (f32(k) + 0.5) * PI / 4.0; let d = vec2f(cos(a), sin(a));
    var m = 0.0;
    for (var s = 1; s <= 5; s++) {
      let t = reach * f32(s * s) / 25.0 + tx;
      let dh = H(px + vec2i(round(d * t / tx))) - h;
      m = max(m, dh / sqrt(dh * dh + t * t));
    }
    occ += m;
  }
  let ao = clamp((1.0 - occ / 8.0 * 1.0) * Hh.y, 0.05, 1.0);

  let Ls = vec3f(dot(SUN.xyz, P.U.xyz), dot(SUN.xyz, P.V.xyz), dot(SUN.xyz, P.N.xyz));
  var D = 0.0;
  if (Ls.z > 0.0) {
    let nl = max(dot(n, Ls), 0.0);
    var vis = 1.0;
    let lxy = length(Ls.xy);
    if (nl > 0.0 && lxy > 1e-3) {
      let d = Ls.xy / lxy; let rise = Ls.z / lxy;
      let maxT = min(0.4, 0.12 / max(rise, 0.05));
      var t = tx * 1.0;
      for (var s = 0; s < 28; s++) {
        if (t > maxT) { break; }
        let dh = Hf(vec2f(px) + d * t / tx) - (h + 0.0015 + t * rise);
        vis = min(vis, clamp(0.5 - dh / (0.002 + t * 0.03), 0.0, 1.0));
        if (vis <= 0.0) { break; }
        t += max(tx, t * 0.12);
      }
    }
    D = nl * vis;
    if (kind == 0) {
      let high = ss(0.6, 0.9, Ls.z);
      let e2 = (vec2f(px) + 0.5 - P.rect.xy) * tx; let e3 = min(e2, P.size.xy - e2); let edge = min(e3.x, e3.y);
      let hollow = mix(1.0, clamp(1.0 + (ao - 0.75) * 1.6, 0.6, 1.25), ss(0.1, 0.45, edge));
      D = mix(D * (1.0 - 0.55 * Hh.z) * mix(1.0, hollow, high), Ls.z * 0.9, 0.18 - 0.1 * high);
    }
  }
  var ao2 = ao;
  if (kind == 0) {
    ao2 = clamp(ao * P.ext.y, 0.05, 1.0);
    if (Ls.z > 0.0) { D = min(D * P.tgt.w * (1.0 + P.ext.x * (1.0 - ss(0.0, 0.8, Ls.z))), 1.0); }
  }
  let b = B.z * 8u; let cnt = max(f32(atomicLoad(&ACC[b + 3u])), 1.0);
  let mean = vec3f(f32(atomicLoad(&ACC[b])), f32(atomicLoad(&ACC[b + 1u])), f32(atomicLoad(&ACC[b + 2u]))) / (cnt * 1024.0);
  var g = clamp(P.tgt.rgb / max(mean, vec3f(1e-3)), vec3f(0.35), vec3f(3.0));
  g = mix(vec3f(1.0), g, P.N.w);
  let c = min(C.rgb * C.rgb * g, vec3f(1.0));
  let q = (vec2f(px) + 0.5 - P.rect.xy) * tx;
  if ((px.x & 3) == 0 && (px.y & 3) == 0 && all(q > vec2f(0.0)) && all(q < P.size.xy)) {
    atomicAdd(&ACC[b + 4u], u32(D * 1024.0)); atomicAdd(&ACC[b + 5u], u32(ao2 * 1024.0)); atomicAdd(&ACC[b + 6u], 1u);
  }
  let a4 = select(C.a, clamp((h - HMIN) / (HMAX - HMIN), 0.0, 1.0), kind == 0);
  textureStore(oA, px, 0, vec4f(sqrt(c), a4));
  let ns = select(1.0, 2.0, kind == 1 || kind == 3);
  textureStore(oA, px, 1, vec4f(clamp(n.xy * ns, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5, ao2, D));
}
`;
