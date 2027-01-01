import { NOISE } from './bake.js';
export const HI = 1024,
  HIL = 9;
const GEN =
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var outH: texture_storage_2d_array<rgba16float, write>;
const TAU = 6.2831853;
fn gs(c: vec2i, s: u32) -> f32 { return (h2(c, s) + h2(c, s + 1u) + h2(c, s + 2u) - 1.5) * 2.0; }
fn md(i: i32, n: i32) -> i32 { return ((i % n) + n) % n; }

//                                                                             
fn interlace(p: vec2f, n: i32, run: i32, stp: i32, s: u32, fib: f32) -> vec2f {
  let x = p * f32(n); let i = vec2i(floor(x)); let f = fract(x); let c = wr(i, vec2i(n));
  let per = run * 2; let ph = md(c.x * stp + c.y, per);
  let warp = ph < run;
  let across = select(f.y, f.x, warp);
  let alongF = select((f32(ph - run) + f.x) / f32(run), (f32(ph) + f.y) / f32(run), warp);
  let id = select(vec2i(c.y, 7), vec2i(c.x, 3), warp);
  let th = 0.8 + 0.4 * h2(id, s);
  let prof = sqrt(max(1.0 - (across * 2.0 - 1.0) * (across * 2.0 - 1.0), 0.0));
  let arch = 0.45 + 0.55 * pow(sin(alongF * 3.14159), 0.6);
  let fibre = sin((across * fib + alongF * 0.5) * TAU + h2(id, s + 1u) * 6.0) * 0.1;
  let under = select(sin(f.x * 3.14159), sin(f.y * 3.14159), warp) * 0.3;
  return vec2f(max(prof * arch * th + fibre * prof, under), h2(id, s + 2u));
}

//                                                                           
fn fold(p: vec2f, a: vec2f, dir: vec2f, L: f32, w: f32, bend: f32) -> f32 {
  let q = p - a; let t = dot(q, dir) / L;
  if (t <= 0.0 || t >= 1.0) { return 0.0; }
  let ww = w * (0.6 + 1.0 * t);
  let e = (dot(q, vec2f(-dir.y, dir.x)) - bend * t * t * L) / ww;
  if (abs(e) > 4.0) { return 0.0; }
  let env = smoothstep(0.0, 0.12, t) * (1.0 - t) * (1.0 - t * 0.6);
  let crest = mix(exp(-e * e), exp(-abs(e) * 1.3), 0.5);
  let tr = (e - 1.9) * 0.75;
  return (crest - 0.35 * exp(-tr * tr)) * env;
}
//                                                                       
fn groups(uv: vec2f, n: i32, s: u32, ang: f32, spread: f32, dens: f32, w: f32) -> f32 {
  let x = uv * f32(n); let i = vec2i(floor(x)); var h = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = i + vec2i(a, b); let c = wr(o, vec2i(n));
    if (h2(c, s) > dens) { continue; }
    let ctr = vec2f(o) + vec2f(h2(c, s + 1u), h2(c, s + 2u));
    let an = ang + (h2(c, s + 3u) - 0.5) * spread;
    let cnt = 2u + u32(h2(c, s + 4u) * 2.5);
    let bend = (h2(c, s + 5u) - 0.5) * 0.5;
    for (var k = 0u; k < cnt; k++) {
      let ss = s + 20u + k * 11u;
      let ak = an + (f32(k) - 1.0) * 0.12 + (h2(c, ss) - 0.5) * 0.15;
      let d = vec2f(cos(ak), sin(ak)); let nn = vec2f(-d.y, d.x);
      let L = 0.6 + 0.45 * h2(c, ss + 1u);
      let st = ctr - d * L * (0.3 + 0.4 * h2(c, ss + 2u)) + nn * (f32(k) - f32(cnt - 1u) * 0.5) * w * 4.5;
      h += fold(x, st, d, L, w * (0.7 + 0.6 * h2(c, ss + 3u)), bend) * (0.5 + 0.5 * h2(c, ss + 4u)) * select(1.0, -0.9, h2(c, ss + 5u) < 0.5);
    }
  } }
  return h;
}
//                                                                     
fn quiltD(uv: vec2f) -> vec4f {
  let n = 4; let x = uv * f32(n); let c = wr(vec2i(floor(x)), vec2i(n)); let f = fract(x);
  let d = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  //                                                      
  let off = (vec2f(h2(c, 701u), h2(c, 702u)) - 0.5) * 0.25;
  let g = f + off * sin(f * 3.14159);
  let dd = min(g, 1.0 - g); let dm = -log(exp(-dd.x * 14.0) + exp(-dd.y * 14.0)) / 14.0;
  let dome = 1.0 - exp(-max(dm + 0.02, 0.0) * 7.0);
  let fill = 0.75 + 0.5 * h2(c, 703u);
  var h = dome * fill * 1.0;
  //                  
  h -= exp(-d * d / 0.0004) * 0.1;
  var fl = 0.0;
  //                                 
  for (var k = 0u; k < 4u; k++) {
    let corner = vec2f(f32(k & 1u), f32(k >> 1u));
    let sg = 1.0 - 2.0 * corner;
    let ss = 710u + k * 13u;
    let cnt = u32(h2(c, ss) * 2.6);
    for (var j = 0u; j < cnt; j++) {
      let s2 = ss + j * 4u + 100u;
      let an = 0.35 + 0.87 * h2(c, s2);
      let dir = vec2f(cos(an), sin(an)) * sg;
      fl += fold(f, corner + dir * 0.02, dir, 0.25 + 0.3 * h2(c, s2 + 1u), 0.016 + 0.012 * h2(c, s2 + 2u), (h2(c, s2 + 3u) - 0.5) * 0.4) * select(-0.8, 0.8, (j & 1u) == 0u);
    }
  }
  //                                             
  for (var k = 0u; k < 4u; k++) {
    let ss = 900u + k * 50u;
    if (h2(c, ss) > 0.55) { continue; }
    let mid = 0.25 + 0.5 * h2(c, ss + 1u);
    let cnt = 1u + u32(h2(c, ss + 2u) * 3.0);
    for (var j = 0u; j < cnt; j++) {
      let s2 = ss + 5u + j * 5u;
      let t = mid + (f32(j) - f32(cnt) * 0.5) * 0.14 + (h2(c, s2) - 0.5) * 0.08;
      let lean = (h2(c, s2 + 1u) - 0.5) * 0.7;
      var a = vec2f(t, 0.0); var dir = normalize(vec2f(lean, 1.0));
      if (k == 1u) { a.y = 1.0; dir.y = -dir.y; }
      if (k >= 2u) { a = a.yx; dir = dir.yx; if (k == 3u) { a.x = 1.0; dir.x = -dir.x; } }
      fl -= fold(f, a, dir, 0.15 + 0.25 * h2(c, s2 + 2u), 0.018 + 0.014 * h2(c, s2 + 3u), (h2(c, s2 + 4u) - 0.5) * 0.6) * 0.55;
    }
  }
  fl *= smoothstep(0.0, 0.03, d);
  return vec4f(h * 0.5 + fl * 0.5, fl, 0, 0);
}
fn clothD(uv: vec2f) -> vec4f {
  let w = vec2f(fbm(uv, vec2i(3), 2, 201u), fbm(uv, vec2i(3), 2, 202u)) * 0.04; let q = uv + w;
  let m1 = smoothstep(-0.3, 0.35, fbm(uv, vec2i(3), 2, 203u)); let m2 = smoothstep(-0.3, 0.35, fbm(uv, vec2i(4), 2, 204u));
  //                                                                       
  var h = groups(q, 4, 210u, 0.6, 1.1, 0.7, 0.045);
  h += groups(q, 6, 400u, 2.3, 1.1, 0.45, 0.05) * 0.55 * (0.3 + 0.7 * m2);
  h += groups(q, 10, 1300u, 1.4, 2.4, 0.3, 0.06) * 0.25 * (0.2 + 0.8 * m1);
  return vec4f(h, m1 - m2, 0, 0);
}
//                                                                                                  
//                                                 
fn broadD(uv: vec2f) -> vec4f {
  let n = 4; let x = uv * f32(n); let i = vec2i(floor(x)); var h = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = i + vec2i(a, b); let c = wr(o, vec2i(n));
    if (h2(c, 2100u) > 0.8) { continue; }
    let ctr = vec2f(o) + 0.25 + 0.5 * vec2f(h2(c, 2101u), h2(c, 2102u));
    let an = select(0.55, 2.5, h2(c, 2103u) > 0.6) + (h2(c, 2104u) - 0.5) * 0.9;
    let bend = (h2(c, 2105u) - 0.5) * 0.5;
    let cnt = 2u + u32(h2(c, 2106u) * 1.8);
    for (var k = 0u; k < cnt; k++) {
      let ss = 2200u + k * 9u;
      let ak = an + (f32(k) - 0.8) * 0.16 + (h2(c, ss) - 0.5) * 0.12;
      let d = vec2f(cos(ak), sin(ak)); let nn = vec2f(-d.y, d.x);
      let q = x - ctr - nn * (f32(k) - f32(cnt - 1u) * 0.5) * 0.3 - d * (h2(c, ss + 1u) - 0.5) * 0.4;
      let L = 0.4 + 0.35 * h2(c, ss + 2u); let t = dot(q, d) / L;
      if (abs(t) >= 1.0) { continue; }
      let w = (0.07 + 0.05 * h2(c, ss + 3u)) * (1.0 - 0.4 * t * t);
      let e = (dot(q, nn) - bend * (t * t - 0.3) * L) / w;
      let ee = select(e * 0.7, e * 1.25, e > 0.0);
      let tr = (e - 1.7) * 0.8;
      let env = (1.0 - t * t); 
      h += (exp(-ee * ee) - 0.55 * exp(-tr * tr)) * env * sqrt(env) * (0.6 + 0.4 * h2(c, ss + 4u)) * w / 0.1;
    }
  } }
  return vec4f(h, h, 0, 0);
}
//                                                                                     
fn weaveD(uv: vec2f) -> vec4f {
  let n = 64; let x = uv * f32(n); let i = vec2i(floor(x)); let f = fract(x); let c = wr(i, vec2i(n));
  let warp = ((c.x + c.y) & 1) == 0;
  let sa = vn(vec2f(f32(c.x), uv.y * 4.0), vec2i(n, 4), 301u); let sb = vn(vec2f(uv.x * 4.0, f32(c.y)), vec2i(4, n), 302u);
  let ga = vn(vec2f(uv.x * 16.0, uv.y * 3.0), vec2i(16, 3), 303u); let gb = vn(vec2f(uv.x * 3.0, uv.y * 16.0), vec2i(3, 16), 304u);
  let ta = 0.75 + 0.3 * h2(vec2i(c.x, 1), 305u) + 0.3 * (sa - 0.5); let tb = 0.75 + 0.3 * h2(vec2i(c.y, 2), 306u) + 0.3 * (sb - 0.5);
  let a = sqrt(max(1.0 - (f.x * 2.0 - 1.0) * (f.x * 2.0 - 1.0), 0.0)); let b = sqrt(max(1.0 - (f.y * 2.0 - 1.0) * (f.y * 2.0 - 1.0), 0.0));
  let fa = sin((f.x * 2.5 + x.y * 1.5) * TAU) * 0.08; let fb = sin((f.y * 2.5 + x.x * 1.5) * TAU) * 0.08;
  let top = select(b * (0.55 + 0.45 * a) * tb + fb, a * (0.55 + 0.45 * b) * ta + fa, warp);
  let under = select(a * ta, b * tb, warp) * 0.4;
  let fz = fibreD(uv).x;
  let h = max(top, under) + (ga + gb - 1.0) * 0.1 + fz * 0.5;
  return vec4f(h, (sa + sb - 1.0) + (ga - gb) * 0.2 + fz * 0.6, 0, 0);
}
//                        
fn webD(uv: vec2f) -> vec4f {
  let t = interlace(uv, 64, 2, 1, 320u, 3.0);
  //                                                                                                  
  let rib = pow(0.5 + 0.5 * cos(uv.y * TAU * 12.0), 0.7);
  let col = floor(uv.y * 48.0);
  let pick = pow(0.5 + 0.5 * cos((uv.x * 32.0 + 0.12 * (col % 2.0)) * TAU), 0.7);
  let yarn = vn(vec2f(uv.x * 3.0, uv.y * 24.0), vec2i(3, 24), 325u);
  return vec4f(t.x * 0.2 + rib * 0.15 + pick * 0.9, yarn + (t.y - 0.5) * 0.3, 0, 0);
}
//                                                                                        
fn braidD(uv: vec2f) -> vec4f {
  let p = vec2f(uv.x + uv.y, uv.x - uv.y);
  let t = interlace(p, 16, 2, 1, 340u, 6.0);
  return vec4f(t.x, t.y, 0, 0);
}
//                                                 
fn stippleD(uv: vec2f) -> vec4f {
  let v = vor(uv * 64.0, vec2i(64), 440u); let v2 = vor(uv * 20.0, vec2i(20), 441u);
  let g = sqrt(saturate(1.0 - v.x * v.x * 2.2)) * (0.6 + 0.4 * v.z);
  return vec4f(g + fbm(uv, vec2i(24), 3, 442u) * 0.4, (1.0 - v2.x) * v2.z + fbm(uv, vec2i(10), 3, 443u), 0, 0);
}
//                                                                                         
//                             
fn rubD(uv: vec2f) -> vec4f {
  let n = 4; let x = uv * f32(n); let i = vec2i(floor(x)); var nap = 0.0; var soil = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let o = i + vec2i(a, b); let c = wr(o, vec2i(n));
    if (h2(c, 450u) > 0.7) { continue; }
    let ctr = vec2f(o) + 0.2 + 0.6 * vec2f(h2(c, 451u), h2(c, 452u));
    let q = x - ctr; if (dot(q, q) > 1.0) { continue; }
    let an = h2(c, 453u) * TAU; let d = vec2f(cos(an), sin(an)); let nn = vec2f(-d.y, d.x);
    let p = vec2f(dot(q, d), dot(q, nn));
    let sz = 0.26 + 0.16 * h2(c, 454u);
    let bend = (h2(c, 456u) - 0.5) * 0.8;
    let r = length(p / vec2f(sz * 1.5, sz * 0.7));
    soil = max(soil, (1.0 - smoothstep(0.0, 1.6, r)) * 0.4);
    let cnt = 8u + u32(h2(c, 455u) * 8.0);
    for (var k = 0u; k < cnt; k++) {
      let ss = 1500u + k * 7u;
      let off = vec2f(gs(c, ss + 900u) * 0.3, gs(c, ss + 910u) * 0.25) * sz;
      let L = sz * (0.3 + 0.8 * h2(c, ss + 2u)); let wd = 0.025 + 0.05 * h2(c, ss + 3u) * h2(c, ss + 3u) + 0.01;
      let e = p - off; let t = e.x / L; if (abs(t) >= 1.0) { continue; }
      let y = (e.y - bend * t * t * L) / (wd * (1.0 - t * t * 0.8));
      let m = (1.0 - smoothstep(-0.2, 1.6, abs(y))) * smoothstep(-1.0, -0.6, t) * (1.0 - smoothstep(-0.2, 1.0, t)) * (0.5 + 0.5 * h2(c, ss + 5u));
      let br = 0.65 + 0.35 * sin(e.y * 300.0 + h2(c, ss + 6u) * 6.0);
      nap = max(nap, m * br); soil = min(1.3, soil + m * (0.7 + 0.3 * br) * 0.45);
    }
  } }
  return vec4f(nap, soil, 0, 0);
}
//                                  
fn fibreD(uv: vec2f) -> vec4f {
  var h = 0.0;
  for (var k = 0u; k < 3u; k++) {
    let n = 24 + i32(k) * 12; let x = uv * f32(n); let i = vec2i(floor(x));
    for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
      let o = i + vec2i(a, b); let c = wr(o, vec2i(n)); let s = 600u + k * 20u;
      if (h2(c, s) > 0.6) { continue; }
      let q = x - (vec2f(o) + vec2f(h2(c, s + 1u), h2(c, s + 2u)));
      let an = h2(c, s + 3u) * TAU; let d = vec2f(cos(an), sin(an));
      let t = dot(q, d); let L = 0.4 + 0.6 * h2(c, s + 4u);
      if (abs(t) > L) { continue; }
      let e = abs(dot(q, vec2f(-d.y, d.x)) - (h2(c, s + 5u) - 0.5) * 1.2 * t * t);
      let w = 0.012 * f32(n) / 24.0 * 1.6;
      h = max(h, (1.0 - smoothstep(w * 0.3, w, e)) * (1.0 - abs(t) / L * 0.6));
    } }
  }
  return vec4f(h, fbm(uv, vec2i(96), 2, 480u), 0, 0);
}
//                                  
fn fuzzD(uv: vec2f) -> vec4f {
  let v = vor(uv * 64.0, vec2i(64), 460u); let v2 = vor(uv * 24.0, vec2i(24), 461u);
  let h = (1.0 - v.x) * (0.5 + v.z) + fbm(uv, vec2i(64), 3, 462u) * 0.6;
  return vec4f(h, v2.x + fbm(uv, vec2i(16), 3, 463u), 0, 0);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let uv = (vec2f(g.xy) + 0.5) / ${HI}.0; var o = vec4f(0.0);
  switch g.z {
    case 0u: { o = clothD(uv); }
    case 1u: { o = weaveD(uv); }
    case 2u: { o = webD(uv); }
    case 3u: { o = braidD(uv); }
    case 4u: { o = stippleD(uv); }
    case 5u: { o = rubD(uv); }
    case 7u: { o = quiltD(uv); }
    case 8u: { o = broadD(uv); }
    default: { o = fuzzD(uv); }
  }
  textureStore(outH, g.xy, g.z, o);
}`;
const SRC = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
fn ld(p: vec2i, l: i32) -> vec4f { return textureLoad(src, (p + vec2i(${HI})) % vec2i(${HI}), l, 0); }
fn raw(p: vec2i, l: i32) -> vec4f {
  let c = ld(p, l);
  let k = 1;
  let g = vec2f(ld(p + vec2i(k, 0), l).x - ld(p - vec2i(k, 0), l).x, ld(p + vec2i(0, k), l).x - ld(p - vec2i(0, k), l).x);
  return vec4f(g, c.x, c.y);
}`;

const STAT =
  SRC +
  /* wgsl */ `
@group(0) @binding(1) var<storage, read_write> st: array<vec4f>;
var<workgroup> A: array<vec4f, 256>; var<workgroup> B: array<vec4f, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  let l = i32(wg.x); var a = vec4f(0); var b = vec4f(0);
  for (var i = 0u; i < 256u; i++) {
    let j = li * 256u + i; let p = vec2i(i32((j % 256u) * ${HI / 256}u + (j * 7u + li) % ${HI / 256}u), i32((j / 256u) * ${HI / 256}u + (j * 3u + j / 256u) % ${HI / 256}u));
    let v = raw(p, l); a += v; b += v * v;
  }
  A[li] = a / 256.0; B[li] = b / 256.0; workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) { if (li < s) { A[li] += A[li + s]; B[li] += B[li + s]; } workgroupBarrier(); }
  if (li == 0u) {
    let m = A[0] / 256.0; var sd = sqrt(max(B[0] / 256.0 - m * m, vec4f(1e-12)));
    let g = sqrt((sd.x * sd.x + sd.y * sd.y) * 0.5);
    st[l * 2] = vec4f(0.0, 0.0, m.zw); st[l * 2 + 1] = vec4f(g, g, sd.zw);
  }
}`;
const OUT =
  SRC +
  /* wgsl */ `
@group(0) @binding(1) var<storage, read> st: array<vec4f>;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let l = i32(g.z); var o = raw(vec2i(g.xy), l);
  o = (o - st[l * 2]) / st[l * 2 + 1] * 0.16 + 128.0 / 255.0;
  textureStore(dst, g.xy, g.z, saturate(o));
}`;
const cache = new WeakMap();
export function bakeHi(device, mips) {
  if (!cache.has(device))
    cache.set(
      device,
      (async () => {
        const levels = Math.log2(HI) + 1,
          U = GPUTextureUsage;
        const pipe = async (code, label) => {
          const m = device.createShaderModule({ code, label });
          const err = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
          if (err.length) throw new Error(label + ': ' + err.map((x) => x.lineNum + ': ' + x.message).join('\n'));
          return device.createComputePipelineAsync({
            label,
            layout: 'auto',
            compute: { module: m, entryPoint: 'main' },
          });
        };
        const [pg, ps, po] = await Promise.all([
          pipe(GEN, 'bay-detail-gen'),
          pipe(STAT, 'bay-detail-stat'),
          pipe(OUT, 'bay-detail-out'),
        ]);
        const tmp = device.createTexture({
          size: [HI, HI, HIL],
          format: 'rgba16float',
          usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
        });
        const tex = device.createTexture({
          size: [HI, HI, HIL],
          mipLevelCount: levels,
          format: 'rgba8unorm',
          usage: U.STORAGE_BINDING | U.TEXTURE_BINDING,
        });
        const st = device.createBuffer({ size: HIL * 32, usage: GPUBufferUsage.STORAGE });
        const tv = tmp.createView({ dimension: '2d-array' });
        const enc = device.createCommandEncoder(),
          p = enc.beginComputePass();
        const run = (pl, res, n, z) => {
          p.setPipeline(pl);
          p.setBindGroup(
            0,
            device.createBindGroup({
              layout: pl.getBindGroupLayout(0),
              entries: res.map((resource, binding) => ({ binding, resource })),
            }),
          );
          p.dispatchWorkgroups(n, z ? n : 1, z || 1);
        };
        run(pg, [tv], HI / 8, HIL);
        run(ps, [tv, { buffer: st }], HIL, 0);
        run(
          po,
          [tv, { buffer: st }, tex.createView({ dimension: '2d-array', baseMipLevel: 0, mipLevelCount: 1 })],
          HI / 8,
          HIL,
        );
        p.end();
        device.queue.submit([enc.finish()]);
        await mips(device, tex, HI, HIL, levels);
        tmp.destroy();
        st.destroy();
        return tex;
      })(),
    );
  return cache.get(device);
}
