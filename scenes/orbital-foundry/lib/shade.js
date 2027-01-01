import { COMMON } from './common.js';
import { RAY } from './raster.js';

export const RESOLVE =
  COMMON +
  RAY +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> vis: array<Solid>;
@group(0) @binding(2) var<storage, read> zb: array<u32>;
@group(0) @binding(3) var<storage, read> ib: array<u32>;
@group(0) @binding(4) var hwId: texture_2d<u32>;
@group(0) @binding(5) var hwZ: texture_depth_2d;
@group(0) @binding(6) var gA: texture_storage_2d<rgba16float, write>; // normal + rough
@group(0) @binding(7) var gB: texture_storage_2d<rgba8unorm, write>;  //                      
@group(0) @binding(8) var gC: texture_storage_2d<rgba16float, write>; // emissive + cavity ao
@group(0) @binding(9) var gD: texture_storage_2d<r32float, write>;
@group(0) @binding(10) var gE: texture_storage_2d<r32uint, write>;
@group(0) @binding(11) var noiseT: texture_2d<f32>;
@group(0) @binding(12) var repS: sampler;
@group(0) @binding(13) var tileA: texture_2d_array<f32>;
@group(0) @binding(14) var tileB: texture_2d_array<f32>;
@group(0) @binding(15) var<storage, read> roots: array<Solid>;
fn u8d(e: u32) -> f32 { return (f32(e & 255u) - 128.0) / 127.0 * 0.4; }

fn cellH(c: vec2f, s: u32) -> f32 { let a = vec2u(vec2i(c) + 65536); return rnd(hsh(a.x, a.y), s); }
//                                                                            
fn lineCov(d: f32, w: f32, f: f32) -> f32 {
  let h = max(f, 1e-4) * 0.65;
  return max(min(d + h, w) - max(d - h, -w), 0.0) / (2.0 * h);
}
// Directional streak noise in -0.5..0.5: features about len long and wid wide, faded before they alias.
fn streak(uv: vec2f, len: f32, wid: f32, f: f32, o: vec2f) -> f32 {
  let k = 1.0 - smoothstep(0.25, 1.0, f / wid);
  if (k <= 0.0) { return 0.0; }
  let sc = vec2f(wid * 16.0, len * 4.0);
  let lod = max(log2(f * 512.0 / sc.x) - 1.0, 2.0);
  return (textureSampleLevel(noiseT, repS, vec2f(uv.y, uv.x) / sc + o, lod).b - 0.5) * k;
}
fn vnoise1(x: f32, s: u32) -> f32 { let c = floor(x); let t = x - c; return mix(cellH(vec2f(c, 11.0), s), cellH(vec2f(c + 1.0, 11.0), s), t * t * (3.0 - 2.0 * t)); }

struct Fab { seam: f32, major: f32, tone: f32, rgh: f32, tilt: vec2f, lip: vec2f, soot: f32 }
fn spanCov(x: f32, a: f32, b: f32, f: f32) -> f32 { return lineCov(x - (a + b) * 0.5, (b - a) * 0.5, f); }
fn cutAt(i: f32, n: f32, j: f32, s: u32) -> f32 { if (i < 0.5 || i > n - 0.5) { return i; } return i + (cellH(vec2f(i, 5.0), s) - 0.5) * j; }
//                                                                                            
fn part1(x: f32, n: f32, j: f32, s: u32) -> vec3f {
  var i = clamp(floor(x), 0.0, n - 1.0); var a = cutAt(i, n, j, s); var b = cutAt(i + 1.0, n, j, s);
  if (x < a) { b = a; i -= 1.0; a = cutAt(i, n, j, s); } else if (x > b) { a = b; i += 1.0; b = cutAt(i + 1.0, n, j, s); }
  return vec3f(i, a, b);
}
//                                                                                        
//                                                                                                          
//                                                                                           
fn fab(p: vec2f, ext: vec2f, P: vec2f, f: vec2f, s: u32, wrap: bool, dens: f32) -> Fab {
  var o: Fab;
  let nb = max(round(ext.x / (P.x * select(2.2, 1.0, P.y > ext.y * 0.75 || wrap))), 1.0);
  let cb = ext.x / nb;
  let vis = smoothstep(3.0, 9.0, min(max(P.x, cb * 0.5) / f.x, min(P.y, ext.y) * 1.4 / f.y));
  if (vis <= 0.0) { return o; }
  let simple = P.y > ext.y * 0.75;
  let B = part1(p.x / cb, nb, select(0.5, 0.12, simple || wrap), s + 61u);
  let x0 = B.y * cb; let x1 = B.z * cb;
  let w = clamp(min(P.x, min(P.y, ext.y)) * 0.019, 0.06, 3.0 * max(1.0, P.y / 40.0));
  let gwx = max(w * 2.0, f.x); let gwy = max(w * 2.0, f.y);
  let kx = min(1.0, w * 2.0 / f.x); let ky = min(1.0, w * 2.0 / f.y);
  //            
  var dx = select(p.x - x0, p.x - x1, p.x - x0 > x1 - p.x);
  let ib = B.x + select(0.0, 1.0, dx < 0.0);
  var sm = 0.0;
  if (ib > 0.5 && ib < nb - 0.5) { o.major = lineCov(dx, w * select(1.5, 1.1, simple), f.x); sm = o.major;
    o.lip.x = sign(dx) * exp(-abs(dx) / gwx) * kx; }
  var lo = vec2f(x0, 0.0); var hi = vec2f(x1, ext.y);
  var id = B.x + 1.0;
  let bs = hsh(s, u32(B.x) + 300u);
  if (!simple) {
    //                                                            
    let nr = max(round(ext.y / (P.y * select(1.6, 2.4, rnd(bs, 1u) < 0.5))), select(1.0, 4.0, wrap));
    let shared_ = rnd(bs, 2u) < select(0.55, 0.15, wrap);
    let R = part1(p.y / (ext.y / nr), nr, 0.6, select(bs + 7u, s + 71u, shared_));
    lo.y = R.y * ext.y / nr; hi.y = R.z * ext.y / nr;
    var h = hsh(bs, u32(R.x) + 11u);
    let edgeLo = R.x < 0.5 && !wrap; let edgeHi = R.x > nr - 1.5 && !wrap;
    var keep = vec4f(1.0, 1.0, select(1.0, 0.0, edgeLo), select(1.0, 0.0, edgeHi)); //                            
    for (var k = 0; k < 3; k++) {
      let sz = hi - lo; let q = sz / P;
      let r = rnd(h, 20u + u32(k)); let t = mix(0.3, 0.7, rnd(h, 40u + u32(k)));
      if (max(q.x, q.y) < 1.0 || (k > 0 && r > dens + 0.35)) { break; }
      let alongX = q.x >= 0.8 && (q.x > q.y * 0.9 || q.y < 1.0);
      if (alongX) { let c = lo.x + sz.x * t; if (p.x < c) { hi.x = c; keep.y = 1.0; h = hsh(h, 1u); } else { lo.x = c; keep.x = 1.0; h = hsh(h, 2u); } }
      else { let c = lo.y + sz.y * t; if (p.y < c) { hi.y = c; keep.w = 1.0; h = hsh(h, 3u); } else { lo.y = c; keep.z = 1.0; h = hsh(h, 4u); } }
    }
    let d = vec4f(p.x - lo.x, hi.x - p.x, p.y - lo.y, hi.y - p.y);
    let ddx = select(d.x, -d.y, d.y < d.x);
    let ddy = select(d.z, -d.w, d.w < d.z);
    let kyOn = select(keep.z, keep.w, d.w < d.z);
    sm = max(sm, lineCov(ddx, w * 0.85, f.x) * 0.75);
    o.lip.x += sign(ddx) * exp(-abs(ddx) / gwx) * kx * 0.5;
    if (kyOn > 0.5) { sm = max(sm, lineCov(ddy, w * 0.85, f.y) * 0.75); o.lip.y = sign(ddy) * exp(-abs(ddy) / gwy) * ky * 0.6; }
    id = f32(h & 65535u);
  }
  let csz = hi - lo; let l = p - lo; let cell = vec2f(id, 3.0);
  let h1 = cellH(cell, s + 3u); let h2 = cellH(cell, s + 5u); let h3 = cellH(cell, s + 9u);
  let fx = max(f.x, f.y); let m = min(csz.x, csz.y);
  var t2 = 0.0; var r2 = 0.0; var sub = 0.0;
  let fine = smoothstep(7.0, 16.0, m / fx);
  if (fine > 0.0 && !simple) {
    let e0 = l - csz * vec2f(mix(0.35, 0.65, h1), 0.5);
    if (h3 < dens * 0.3) { let e = abs(e0) - m * vec2f(0.3, 0.22); let sd = max(e.x, e.y); sub = lineCov(sd, w * 0.7, fx) * 0.7; let ins = 1.0 - smoothstep(-fx, fx, sd); t2 = -ins * 0.4; r2 = ins * 0.6; }
    else if (h3 < dens * 0.42) { let e = abs(e0) - m * vec2f(0.38, 0.06); sub = (1.0 - smoothstep(-fx * 0.7, fx * 0.7, max(e.x, e.y))) * 0.8; }
    else if (h3 < dens * 0.85) { let ins = spanCov(l.x, 0.0, csz.x * 0.14, f.x); t2 = -ins * 0.5; r2 = ins * 0.8; sub = lineCov(l.x - csz.x * 0.14, w * 0.6, f.x) * 0.5; }
    else if (h3 > 1.0 - dens * 0.6 && csz.x > csz.y * 1.5) { //                
      let nn = 3.0; let pp = csz.y / nn; let kk = smoothstep(5.0, 10.0, pp / f.y);
      let yy = (l.y / pp - floor(l.y / pp + 0.5)) * pp; if (l.y > pp * 0.5 && l.y < csz.y - pp * 0.5) { sub = lineCov(yy, w * 0.6, f.y) * 0.45 * kk; } }
    sub *= fine; t2 *= fine; r2 *= fine;
  }
  o.seam = clamp(max(sm, sub), 0.0, 1.0) * vis; o.major *= vis; o.lip *= vis;
  let odd = step(0.9, cellH(cell, s + 33u)) * (h1 - 0.5) * 1.6;
  o.tone = ((h1 - 0.5) * 0.7 + (rnd(bs, 8u) - 0.5) * 0.4 + odd + t2) * vis;
  o.rgh = ((h2 - 0.5) * 1.5 + r2) * vis;
  o.tilt = (vec2f(h1, h2) - 0.5 + vec2f(0.0, (l.y / csz.y - 0.5) * 0.6)) * vis;
  //                                                       
  let zone = P.y * 2.5; let zn = max(round(ext.y / zone), 1.0); let zc = ext.y / zn; let zi = clamp(floor(p.y / zc), 0.0, zn - 1.0);
  let src = cellH(vec2f(B.x, zi + 17.0), s + 41u);
  if (src < select(0.24, 0.12, simple) && B.x > 0.5) {
    let u = p.x - x0; let reach = min((x1 - x0) * 0.9, P.x * (1.2 + fract(src * 91.0) * 1.6)); let v = (p.y - zi * zc) / zc - 0.5 + (fract(src * 37.0) - 0.5) * 0.2;
    let wd = 0.14 + 0.26 * sqrt(clamp(u / reach, 0.0, 1.0));
    o.soot = pow(clamp(1.0 - u / reach, 0.0, 1.0), 1.2) * (1.0 - smoothstep(0.0, wd, abs(v))) * smoothstep(0.0, max(f.x, reach * 0.08), u) * vis;
  }
  return o;
}

@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= F.res.x || f32(g.y) >= F.res.y) { return; }
  let pix = vec2i(g.xy); let li = g.x + g.y * u32(F.res.x);
  let hz = textureLoad(hwZ, pix, 0); let hid = textureLoad(hwId, pix, 0).x;
  let sz = bitcast<f32>(zb[li]); let sid = ib[li];
  var id = 0u; var zz = 0.0;
  if (hid != 0u) { id = hid; zz = hz; }
  if (sid != 0u && sz > zz) { id = sid; zz = sz; }
  if (id == 0u) { textureStore(gD, pix, vec4f(1e9)); textureStore(gE, pix, vec4u(0)); return; }
  var s = vis[id - 1u];
  var body = 0u;
  if ((s.info & (1u << 30u)) != 0u) { body = u32(s.pitch) + 1u; s.pitch = 0.0; }
  let rd = viewRay(vec2f(g.xy) + 0.5);
  let iq = qinv(s.q);
  let ro = qrot(iq, -s.c); let rl = qrot(iq, rd);
  var hit = hitSolid(s, ro, rl);
  if (hit.t <= 0.0) { hit.t = F.fwd.w / zz; }
  let depth = hit.t;
  let lp = ro + rl * hit.t;
  var ln = hit.n;
  let rl1 = normalize(rl);
  let fp0 = depth / F.misc.z;
  let graz = max(abs(dot(ln, rl1)), 0.15);
  let fp = fp0 / sqrt(graz);
  let kind = sKind(s);
  let grain = (s.info & (1u << 26u)) != 0u;
  let mi = min(sMat(s), 31u);
  let M = F.mats[mi];
  var alb = M.col.rgb; var rough = M.col.a; var metal = M.emi.a; var emi = M.emi.rgb;
  if (metal < 0.5 && dot(emi, emi) == 0.0) { rough *= 0.8; } //                       
  let age = f32(s.aux & 255u) / 255.0; var heat = f32((s.aux >> 8u) & 255u) / 255.0;
  let fade = f32((s.aux >> 16u) & 255u) / 255.0;
  let glow = f32(s.aux >> 24u) / 255.0;
    var uv: vec2f; var edge = 1e3; var ao = 1.0; var tu = vec3f(1,0,0); var tv = vec3f(0,1,0); var fsz = vec2f(10);
  let minsz = min(s.h.x, min(s.h.y, s.h.z));
  let midsz = max(min(s.h.x, s.h.y), min(max(s.h.x, s.h.y), s.h.z));

  var CH: Chain; CH.on = false;
  if ((s.info & (1u << 28u)) != 0u) { CH = chainOf(roots[s.seed], roots[s.seed + 1u]); }
  var runSide = false;
  //                                                                                         
  var fc = vec2f(0); var fe = vec2f(0); var fwrap = false; var fid = 0u; var cap = false;
  //           
  if (kind <= 1u || kind == 4u) {
    var hh = s.h; var bwdir = vec2f(0); var bwd = 1e4;
    if ((s.info & (1u << 29u)) != 0u) { hh.x = s.h.x * (1.0 + s.tx * lp.z); }
    if (kind == 4u) { let ty = mix(1.0, s.tx, clamp(lp.y / s.h.y * 0.5 + 0.5, 0.0, 1.0)); hh = s.h * vec3f(ty, 1.0, ty); }
    if (kind == 1u) { let ty = clamp(lp.y / s.h.y * 0.5 + 0.5, 0.0, 1.0); hh = s.h * vec3f(mix(1.0, s.tx, ty), 1.0, mix(1.0, s.tz, ty)); }
    let an = abs(ln);
    var ed = max(hh - abs(lp), vec3f(0));
    var dom: vec3f;
    if (an.x > an.y && an.x > an.z) { uv = lp.zy; ed.x = 1e4; dom = vec3f(1,0,0); tu = vec3f(0,0,1); tv = vec3f(0,1,0); fsz = s.h.zy; }
    else if (an.y > an.z) { uv = lp.xz; ed.y = 1e4; dom = vec3f(0,1,0); tu = vec3f(1,0,0); tv = vec3f(0,0,1); fsz = s.h.xz; }
    else { uv = lp.xy; ed.z = 1e4; dom = vec3f(0,0,1); fsz = s.h.xy; }
    if (kind == 4u && an.x > 0.2 && an.z > 0.2) { tu = normalize(vec3f(ln.z, 0, -ln.x)); tv = vec3f(0,1,0); uv = vec2f(dot(lp, tu), lp.y); }
    if (kind == 4u && an.y < 0.9) { //                                                         
      let c1 = hh.xz * (1.0 - s.tz);
      if (an.x > 0.2 && an.z > 0.2) { let e_ = normalize(vec2f(-hh.x, hh.z)); let q_ = abs(lp.xz); let L2 = length(hh.xz) * s.tz; let w_ = dot(q_ - vec2f(hh.x, c1.y), e_);
        let dirw = select(-e_, e_, w_ > L2 * 0.5);
        bwdir = dirw * sign(lp.xz); bwd = max(min(w_, L2 - w_), 0.0); ed = vec3f(1e4, ed.y, 1e4);
      } else if (dom.x > 0.5) { ed.z = max(c1.y - abs(lp.z), 0.0); } else if (dom.z > 0.5) { ed.x = max(c1.x - abs(lp.x), 0.0); }
    }
    if (CH.on && abs(ln.y) < 0.97) {
      runSide = true; ed.y = 1e4;
      if ((!CH.has1 && lp.y > 0.0) || (!CH.has0 && lp.y <= 0.0)) { ed.y = max(hh.y - abs(lp.y), 0.0); }
      let onX = abs(ln.x) > abs(ln.z);
      let wref = select(CH.refx, CH.refz, onX);
      let acr = select(lp.x / hh.x, lp.z / hh.z, onX) * wref;
      uv = vec2f(CH.arc + lp.y, acr + floor(atan2(ln.z, ln.x) * 1.2732 + 4.5) * 53.0);
      tu = normalize(vec3f(0, 1, 0) - ln * ln.y); tv = select(vec3f(1, 0, 0), vec3f(0, 0, 1), onX);
      fsz = vec2f(max(CH.total * 0.5, wref), wref);
    } else if (fsz.y > fsz.x * 1.3) { uv = uv.yx; let tt_ = tu; tu = tv; tv = tt_; fsz = fsz.yx; }
    { fid = u32(dot(sign(round(ln)), vec3f(1, 3, 9)) + 20.0);
      let chamf = kind == 4u && an.x > 0.2 && an.z > 0.2 && an.y < 0.9;
      let ks = select(1.0, max(1.0 - s.tz, 0.05), kind == 4u && an.y < 0.9);
      var cw = 0.0; //                                
      if (chamf) { cw = clamp(dot(abs(lp.xz) - vec2f(hh.x, hh.z * (1.0 - s.tz)), normalize(vec2f(-hh.x, hh.z))) / max(length(hh.xz) * s.tz, 1e-3), 0.0, 1.0);
        tu = vec3f(0, 1, 0); tv = normalize(vec3f(-hh.x, 0, hh.z) * vec3f(sign(lp.x), 1, sign(lp.z))); }
      if (runSide) { let onX = abs(ln.x) > abs(ln.z); let wr = select(CH.refx, CH.refz, onX);
        fe = vec2f(max(CH.total, 1.0), wr * ks * 2.0); fc = vec2f(CH.arc + lp.y, select(lp.x / hh.x, lp.z / hh.z, onX) * wr + wr * ks);
        if (chamf) { fe.y = length(vec2f(CH.refx, CH.refz)) * s.tz; fc.y = cw * fe.y; }
      } else if (chamf) { fe = vec2f(s.h.y * 2.0, length(s.h.xz) * s.tz); fc = vec2f(lp.y + s.h.y, cw * fe.y); uv = fc;
      } else { let hs = max(hh / s.h, vec3f(0.05)); let k2 = vec2f(abs(dot(tu, hs)), abs(dot(tv, hs)));
        let e0 = fsz * select(vec2f(1, ks), vec2f(ks, 1), abs(tv.y) > 0.5);
        fc = uv / k2 + e0; fe = e0 * 2.0; }
    }
    if (runSide) { ln = bendN(CH, lp, ln); }
    if (grain && kind == 0u && an.y <= max(an.x, an.z)) { ao = mix(0.55, 1.0, clamp((lp.y + s.h.y) / max(min(s.h.y * 2.0, midsz), 1e-3), 0.0, 1.0)); }
    edge = min(min(ed.x, bwd), min(ed.y, ed.z));
    if (grain && kind == 0u && s.tz < 0.0 && ln.y > 0.5) {
      let pk = u32(-s.tz) - 1u;
      ln = normalize(vec3f(u8d(pk) * lp.x / hh.x, 1.0, u8d(pk >> 8u) * lp.z / s.h.z + u8d(pk >> 16u)));
    }
    if (grain) { if (lp.y < 0.0 && dom.y < 0.5) { edge = select(ed.z, ed.x, dom.z > 0.5); ed.y = 1e4; } }
    let bw = min(clamp(midsz * 0.1, 0.01, select(1.8, 0.8, grain)), minsz * 0.6 + 0.002);
    let bwe = max(bw, fp0 * 1.0);
    let str = clamp(bw / bwe, 0.0, 1.0) * 0.9 + 0.1;
    let infl = (1.0 - smoothstep(vec3f(0), vec3f(bwe), ed)) * sign(lp) * str;
    let ci = (1.0 - smoothstep(0.0, bwe, bwd)) * str * 0.7;
    ln = normalize(ln + infl * 0.9 + vec3f(bwdir.x, 0, bwdir.y) * ci);
  } else if (kind == 2u) {
    if (abs(ln.y) > 0.99) { uv = lp.xz; tv = vec3f(0,0,1); fsz = s.h.xz; edge = s.h.x * select(1.0, s.tx, ln.y > 0.0) - length(lp.xz); cap = true; fid = 40u; }
    else { let a = atan2(lp.z / s.h.z, lp.x / s.h.x); uv = vec2f(lp.y, a * 0.5 * (s.h.x + s.h.z)); tu = vec3f(0,1,0); tv = normalize(vec3f(-sin(a) * s.h.x, 0, cos(a) * s.h.z)); edge = s.h.y - abs(lp.y); fsz = vec2f(s.h.y, s.h.x);
      let bw = min(clamp(s.h.x * 0.05, 0.01, 0.5), s.h.y * 0.5);
      if (CH.on) { runSide = true; ln = bendN(CH, lp, ln); uv = vec2f(CH.arc + lp.y, a * 0.5 * (CH.refx + CH.refz)); fsz = vec2f(max(CH.total, CH.refx), max(CH.refx, CH.refz)); }
      let circ_ = 6.2831853 * select(0.5 * (s.h.x + s.h.z), 0.5 * (CH.refx + CH.refz), CH.on);
      fc = vec2f(select(lp.y + s.h.y, uv.x, CH.on), uv.y + circ_ * 0.5); fe = vec2f(select(s.h.y * 2.0, max(CH.total, uv.x), CH.on), circ_);
      fwrap = true;
      if (CH.on && ((lp.y > 0.0 && CH.has1) || (lp.y <= 0.0 && CH.has0))) { edge = 1e3; }
      else { ln = normalize(ln + vec3f(0, sign(lp.y) * (1.0 - smoothstep(0.0, max(bw, fp0), edge)) * clamp(bw / max(bw, fp0), 0.2, 1.0) * 0.8, 0)); } }
  } else {
    let q = normalize(lp / s.h); uv = vec2f(atan2(q.z, q.x), asin(clamp(q.y, -1.0, 1.0))) * s.h.x; tu = normalize(vec3f(-q.z, 0, q.x) + vec3f(1e-4, 0, 0)); tv = cross(tu, ln); fsz = vec2f(s.h.x);
  }
  var n = qrot(s.q, ln);
  let wp = rd * depth + F.cam.xyz;

  let sd = s.seed;
  var cs = sd; var chainR = 0.0;
  if (CH.on) { cs = hsh(CH.seed, mi); if (runSide) { chainR = 0.5 * (CH.refx + CH.refz); } }
  let r1 = rnd(cs, 501u) - 0.5; let r2 = rnd(cs, 502u) - 0.5;
  let off = vec2f(rnd(cs, 503u), rnd(cs, 504u)) * 97.0;
  var shadowK = 1.0;
  let isEmis = dot(emi, emi) > 0.0;
 
  if (!isEmis) {
    // per-part variation, faded out when the part is sub-pixel
    let pv = 1.0 - smoothstep(0.5, 2.0, fp0 / max(midsz * 2.0, 1e-3));
    alb *= 1.0 + r1 * select(select(0.16, 0.09, grain), 0.12, sRec(s) == 1u || sRec(s) == 7u) * pv;
    if (grain && kind == 0u) { n = normalize(n + (qrot(s.q, tu) * r1 + qrot(s.q, tv) * (rnd(cs, 505u) - 0.5)) * 0.045 * pv); } rough += r2 * select(0.1, 0.16, grain) * pv;
    let rec = sRec(s);
    let bare = metal > 0.5;
    let fs = hsh(cs, fid + 77u);
    //                                    
    let gx0 = dot(rl1, tu); let gy0 = dot(rl1, tv); let gl = max(length(vec2f(gx0, gy0)), 1e-4);
    let gdir = vec2f(gx0, gy0) / gl;
    let fpx = vec2f(length(vec2f(gdir.x / graz, gdir.y)), length(vec2f(gdir.y / graz, gdir.x))) * fp0;
    let Tu = qrot(s.q, tu); let Tv = qrot(s.q, tv);
    let fuv = select(uv, fc, fe.x > 0.0);
    //                                                                                            
    let span = select(min(fsz.x, fsz.y) * 2.0, fe.y, fe.x > 0.0);
    let oct = exp2(clamp(floor(log2(max(span, 1.0) / 90.0)), 0.0, 5.0));
    //                                                                              
    let o1 = vec2f(rnd(fs, 7u), rnd(fs, 8u));
    let st1 = streak(fuv, 90.0 * oct, 4.0 * oct, fpx.y, o1);
    let st2 = streak(fuv + 31.0, 30.0 * oct, 1.3 * oct, fpx.y, o1.yx + 0.37);
    let farK = smoothstep(0.8, 3.0, fpx.y / oct);
    var st3 = 0.0; if (farK > 0.0 && span > 30.0 * oct) { st3 = streak(fuv, 500.0 * oct, 18.0 * oct, fpx.y, o1 + 0.71) * farK; }
    let st = st1 * 0.65 + st2 * 0.5 + st3 * 0.6;
    let wear = 0.45 + age * 0.8;
    let mean = 0.98 - 0.14 * age; //                                               
    alb *= mean * (1.0 + st * select(0.22 * wear + 0.06, 0.24, bare));
    rough += st * select(0.2, 0.28, bare);
    let foil = mi == 7u || mi == 14u;

    if (!foil && fe.x > 0.0) {
      let rnd_ = fwrap;
      let clean = rec == 0u;
      // plate pitch: structural bays on members, broader sheets on hull plating
      let p0 = select(select(10.0, clamp(s.pitch, 6.0, 40.0), s.pitch > 0.0) * 0.8, 12.0, clean) * select(oct, max(1.0, oct * 0.5), !clean && s.pitch > 0.0);
      var P = vec2f(p0 * 1.7, p0);
      if (clean && !rnd_ && fe.y < p0 * 1.3) { P = vec2f(clamp(fe.y * 3.0, 9.0, 30.0), fe.y * 2.0); } //                                        
      if (rnd_) { P = vec2f(max(p0 * 0.9, min(fe.y * 0.12, 30.0 * oct)), p0); if (fe.y < 50.0) { P.y = fe.y / 4.0 * select(1.0, 4.0, fe.y < 25.0); } }
      if (grain) { P = vec2f(clamp(p0 * 1.3, 9.0, 36.0), clamp(p0 * 0.8, 5.0, 20.0)); }
      let amt = select(select(select(1.0, 0.85, grain), 0.5, rec == 4u), 0.7, fwrap && bare);
      let F1 = fab(fc, fe, P, fpx, fs, fwrap, select(0.55, 0.35, clean));
      //                                                                                  
      if (!grain || fe.y > 40.0) { var Pt = P; var far = 1.0 - smoothstep(5.0, 12.0, P.y / fpx.y);
        for (var o_ = 0; o_ < 2; o_++) { Pt *= 3.0; if (far < 0.01 || fe.y < Pt.y * 0.6 || fe.x < Pt.x) { break; }
          let F2 = fab(fc, fe, Pt, fpx, fs + 5u + u32(o_), fwrap, 0.4);
          alb *= (1.0 + F2.tone * 0.16 * far) * (1.0 - F2.seam * 0.5 * far); rough += F2.rgh * 0.15 * far;
          n = normalize(n + (Tu * F2.tilt.x + Tv * F2.tilt.y) * 0.05 * far);
          alb *= mix(vec3f(1.0), vec3f(0.5, 0.46, 0.43), F2.soot * far * (0.35 + age * 0.6));
          far *= 1.0 - smoothstep(5.0, 12.0, Pt.y / fpx.y); } }
      alb *= 1.0 + F1.tone * select(0.13, 0.16, bare) * amt;
      rough += F1.rgh * 0.18 * amt;
      let tilted = (Tu * F1.tilt.x + Tv * F1.tilt.y) * select(0.05, 0.06, bare) + (Tu * F1.lip.x + Tv * F1.lip.y) * select(-0.18, -0.06, fwrap);
      n = normalize(n + tilted * amt);
      alb *= 1.0 - (F1.seam * 0.48 + F1.major * 0.12) * amt;
      rough += F1.seam * 0.15; ao *= 1.0 - F1.seam * 0.35 * amt;
      //                                                             
      let sk = textureSampleLevel(noiseT, repS, vec2f(fuv.y / (24.0 * oct), fuv.x / (240.0 * oct)) + o1 * 0.61, max(log2(fpx.y * 512.0 / (24.0 * oct)) - 0.5, 1.5)).b;
      let skv = mix(0.5, sk, 1.0 - smoothstep(1.0, 3.0, fpx.y / oct));
      let soot = clamp(F1.soot * (0.45 + 1.0 * smoothstep(0.4, 0.7, skv)) * (0.65 + age * 0.9), 0.0, 0.85);
      alb *= mix(vec3f(1.0), vec3f(0.42, 0.38, 0.35), soot * 0.9); rough += soot * 0.2;

      if (!rnd_ && clean && fe.y <= 10.0 && fe.x > fe.y * 2.5) { //                             
        let fl = fe.y * 0.22; let k = lineCov(min(fc.y, fe.y - fc.y) - fl, max(fe.y * 0.025, 0.05), fpx.y) * smoothstep(10.0, 20.0, fe.y / fpx.y);
        alb *= 1.0 - k * 0.35; rough += 0.05 * step(fl, min(fc.y, fe.y - fc.y));
      } else if (!rnd_ && fe.y > 6.0) {
        //                                         
        let ins = clamp(fe.y * 0.1, 1.2, 5.0 * oct);
        let d2 = min(fc, fe - fc);
        let runAx = select(d2.x, 1e3, runSide);
        let dd = min(runAx, d2.y);
        let ff = select(fpx.y, fpx.x, runAx < d2.y);
        let on = select(0.0, 1.0, rnd(fs, 61u) < select(0.7, 0.25, grain) && rec != 4u);
        let k = lineCov(dd - ins, clamp(ins * 0.1, 0.08, 0.6), ff) * on * smoothstep(4.0, 10.0, ins * 3.0 / ff);
        alb *= 1.0 - k * 0.4; ao *= 1.0 - k * 0.3;
        //                                                        
        let rim = (1.0 - smoothstep(ins - ff, ins + ff, dd)) * on;
        rough -= rim * 0.06; alb *= 1.0 - rim * 0.04;
      }
      alb *= 0.95;
    }
    if (cap && s.h.x > 4.0 && !foil) { //                                   
      let rr = length(lp.xz); let R_ = max(s.h.x, 1e-3);
      let k = max(lineCov(rr - R_ * 0.72, 0.02 * R_ + 0.05, fp), lineCov(rr - R_ * 0.4, 0.015 * R_ + 0.05, fp)) * smoothstep(6.0, 16.0, R_ / fp);
      alb *= 1.0 - 0.45 * k; rough += 0.05 * step(rr, R_ * 0.72);
    }
    //                                                                 
    let works = rec == 2u || rec == 3u || rec == 5u || rec == 6u || rec == 8u;
    if (!foil && works && fsz.y > 1.0 && (kind != 3u || s.h.x > 20.0) && !(grain && fsz.y < 8.0)) {
      var lay = 1; if (rec == 3u || rec == 6u) { lay = 2; }
      let ptc0 = select(clamp(fsz.y * 0.7, 3.0, 20.0), s.pitch, s.pitch > 0.0);
      let ptc = select(ptc0, CH.tp, chainR > 0.0);
      var strength = select(0.9, 0.65, grain);
      if (heat > 0.3) { strength *= 0.12; }
      if (ptc >= 18.0) { strength *= 0.67; }
      if (rec == 8u) { strength *= 0.7; }
      let tsz = ptc * 6.0;
      var tuv = uv / tsz + off;
      if (kind == 2u) { let circ = 6.2831853 * select(0.5 * (s.h.x + s.h.z), chainR, chainR > 0.0); tuv.y = uv.y / circ * max(1.0, round(circ / tsz)); }
      let wl = qrot(iq, F.sun.xyz);
      let lodv = max(log2(fp * 1024.0 / tsz), 0.0);
      let fs_ = fp0 / tsz * 0.95;
      let ddx_ = gdir * fs_ / max(graz, 0.15); let ddy_ = vec2f(-gdir.y, gdir.x) * fs_;
      let ta = textureSampleGrad(tileA, repS, tuv, lay, ddx_, ddy_); let tb = textureSampleGrad(tileB, repS, tuv, lay, ddx_, ddy_);
      rough += clamp(log2(max(fp * 1024.0 / tsz, 1.0)) * 0.012, 0.0, 0.08);
      let dn = (ta.xy - 0.5) * 2.0;
      let lu = vec2f(dot(wl, tu), dot(wl, tv)); let ln_ = dot(ln, wl);
      var tsh = 1.0;
      if (ln_ > 0.0 && lodv < 5.0) {
        let stp = lu / max(ln_, 0.12) * (1.0 / 1024.0) * 9.0;
        for (var i = 1; i <= 5; i++) { let f = f32(i) * f32(i) * 0.06; let hs = textureSampleLevel(tileA, repS, tuv + stp * f * 2.2, lay, lodv + f).z; tsh = min(tsh, clamp(1.0 - (hs - ta.z - f * 0.4) * 12.0, 0.0, 1.0)); }
        tsh = mix(tsh, 1.0, smoothstep(3.5, 5.0, lodv));
      }
      let tone = (tb.x - 0.5) * 2.0;
      strength *= mix(1.0, 0.9, smoothstep(3.0, 6.0, lodv));
      alb *= mix(1.0, clamp(1.0 + tone * 0.8, 0.4, 1.5) * mix(0.85, 1.08, ta.z), strength);
      alb *= mix(1.0, 0.55 + 0.45 * ta.w, strength * 0.6);
      let mm_ = tb.y * strength;
      alb = mix(alb, vec3f(0.4, 0.39, 0.38) * (1.0 + tone), mm_ * 0.45); metal = mix(metal, 0.8, mm_ * 0.6);
      rough += (ta.z - 0.35) * -0.15 + clamp((1.0 - ta.w), 0.0, 1.0) * 0.12;
      ao *= mix(1.0, ta.w, strength);
      n = normalize(n + (Tu * dn.x + Tv * dn.y) * 0.85 * strength);
      shadowK = mix(1.0, tsh, strength);
      emi += vec3f(1.0, 0.72, 0.42) * tb.z * 3.0 * select(0.6, 1.5, rec == 6u);
    } else if (!foil && rec != 0u && !grain) { alb *= 0.95; }
    if (foil) { //              
      let n2 = textureSampleLevel(noiseT, repS, (uv + off * 1.7) / 9.0, max(log2(fp * 512.0 / 9.0) + 1.0, 0.0));
      let n3 = textureSampleLevel(noiseT, repS, (uv.yx + off) / 1.3, max(log2(fp * 512.0 / 1.3) + 1.0, 0.0));
      let cr = (n3.rg - 0.5) * 0.14 * (1.0 - smoothstep(0.02, 0.08, fp)) + (n2.ra - 0.5) * 0.05; rough += 0.08 * smoothstep(0.02, 0.1, fp);
      let t1 = normalize(cross(n, vec3f(0.31, 0.9, 0.2))); let t2 = cross(n, t1);
      n = normalize(n + t1 * cr.x + t2 * cr.y);
    }
    // edge wear: paint rubbed back along exposed arrises in long runs of varying width
    if (!foil && edge < 50.0 * oct) {
      let along = fuv.x + fuv.y * 0.37;
      let L = clamp(fe.x * 0.12, 5.0, 40.0 * oct);
      let run_ = vnoise1(along / L, fs + 90u) * 0.7 + vnoise1(along / (L * 0.3), fs + 91u) * 0.3;
      let ww = clamp(min(midsz, 40.0) * 0.14, 0.05, 2.2 * oct);
      let wwid = ww * (0.25 + 1.5 * smoothstep(0.4, 0.75, run_));
      let res = min(1.0, 1.3 * wwid / fp);
      let ek = (1.0 - smoothstep(wwid * 0.5, max(wwid * 1.3, fp * 1.3), edge)) * res * smoothstep(4.0, 12.0, span / fp);
      if (!bare) { let k = clamp(ek * (0.6 + age * 0.8) * select(1.0, 0.7, grain), 0.0, 0.85);
        alb = mix(alb, mix(alb * 1.35 + 0.04, vec3f(0.56, 0.55, 0.53), 0.5), k); metal = mix(metal, 0.7, k); rough = mix(rough, 0.34, k); }
      else { alb *= 1.0 + ek * 0.15; rough -= ek * 0.08; }
    }
    //                                                               
    if (grain && kind == 0u && metal < 0.5 && midsz > 1.5 && s.pitch < 18.0 && (rec == 1u || rec == 3u) && rnd(sd, 777u) < 0.04) { alb = vec3f(0.6, 0.6, 0.58) * (1.0 + r1 * 0.2); metal = 0.9; rough = 0.32 + 0.08 * r2; }
    //                           
    alb *= mix(vec3f(1.0), vec3f(0.82, 0.76, 0.68), age * 0.7);
    rough += age * 0.06;
    if (heat > 0.0) { //                                                    
      let ax = select(0.0, (fc.x / max(fe.x, 1e-3) - 0.5) * 0.25, fwrap && fe.x < 400.0);
      let hv = clamp(heat * (1.0 + st * 0.7 + ax), 0.0, 1.0);
      let tint = mix(vec3f(0.5, 0.4, 0.28), vec3f(0.3, 0.3, 0.36), smoothstep(0.2, 0.5, hv));
      alb = mix(alb, tint * 0.6, smoothstep(0.05, 0.35, hv) * 0.7);
      alb = mix(alb, vec3f(0.03, 0.028, 0.027), smoothstep(0.45, 0.9, hv));
      rough = mix(rough, 0.8, smoothstep(0.4, 0.9, hv)); metal *= 1.0 - smoothstep(0.5, 0.9, hv);
    }
  } else {
    emi *= 0.6 + 0.8 * (r1 + 0.5);
    if ((s.info & (1u << 27u)) != 0u) { emi *= fade * mix(fade, 1.0, 0.5); }
    if (mi == 25u && !grain && midsz > 0.8 && fsz.y > 0.8) { //                                                           
      let e1n = textureSampleLevel(noiseT, repS, (uv + off) / 40.0, max(log2(fp * 512.0 / 40.0), 0.0));
      let e2n = textureSampleLevel(noiseT, repS, (uv * vec2f(0.4, 1.0) + off) / 7.0, max(log2(fp * 512.0 / 7.0), 0.0));
      let core = smoothstep(0.0, max(fsz.y * 0.9, 0.5), edge);
      let hot = clamp(0.25 + 0.6 * core + (e1n.r - 0.5) * 0.9 + (e2n.g - 0.5) * 0.6, 0.0, 1.2);
      emi *= vec3f(1.0, 0.6 + 0.6 * hot, 0.4 + 0.8 * hot) * (0.15 + hot * hot);
      alb = vec3f(0.03); metal = 0.0;
    }
    if (mi == 12u) { emi *= mix(vec3f(1.0), vec3f(0.75, 0.9, 1.3), step(0.3, r2)); }
  }
  if (glow > 0.0) { let gv = glow * (0.35 + 0.9 * (1.0 - ao)) ; emi += mix(vec3f(1.0, 0.16, 0.02), vec3f(1.0, 0.36, 0.08), glow) * gv * gv * 4.0; }
  if (grain && fade < 1.0) {
    let A = F.mats[min(sFaces(s), 31u)];
    if (dot(A.emi.rgb, A.emi.rgb) == 0.0) {
      alb = mix(A.col.rgb * 0.9, alb, fade); rough = mix(A.col.a, rough, fade); metal = mix(A.emi.a, metal, fade);
    }
    emi *= fade; ao = mix(1.0, ao, fade);
  }
  //                                              
  let sub = smoothstep(0.15, 1.5, fp / max(midsz, 1e-3));
  rough = clamp(sqrt(rough * rough + sub * 0.12), 0.08, 1.0);
  textureStore(gA, pix, vec4f(n, rough));
  textureStore(gB, pix, vec4f(sqrt(clamp(alb, vec3f(0), vec3f(1))), metal));
  textureStore(gC, pix, vec4f(emi / 6.0, ao));
  textureStore(gD, pix, vec4f(depth));
  textureStore(gE, pix, vec4u((body << 16u) | (sGrp(s) + 1u) | (u32(clamp(1.0 - shadowK, 0.0, 1.0) * 255.0) << 8u)));
}
`;

export const shade = (sky, SHN = 4096) =>
  COMMON +
  RAY +
  sky +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var gA: texture_2d<f32>;
@group(0) @binding(2) var gB: texture_2d<f32>;
@group(0) @binding(3) var gC: texture_2d<f32>;
@group(0) @binding(4) var gD: texture_2d<f32>;
@group(0) @binding(5) var shT: texture_depth_2d_array;
@group(0) @binding(6) var shS: sampler_comparison;
@group(0) @binding(7) var volA: texture_3d<f32>; //                                 
@group(0) @binding(8) var volB: texture_3d<f32>; // bounce L1 xyz
@group(0) @binding(12) var volC: texture_3d<f32>; // visibility L1 xyz, planet visibility
@group(0) @binding(13) var volD: texture_3d<f32>; // density
@group(0) @binding(9) var linS: sampler;
@group(0) @binding(10) var outT: texture_storage_2d<rgba16float, write>;
@group(0) @binding(11) var gE: texture_2d<u32>;
@group(0) @binding(14) var<storage, read> LL: array<vec4f>;
@group(0) @binding(15) var shO: texture_storage_2d<rgba16float, write>;

const PI = 3.14159265;
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn shMap(m: mat4x4f, layer: i32, p: vec3f, rot: f32, rad: f32) -> f32 {
  let q = (m * vec4f(p, 1.0)).xyz;
  var acc = 0.0;
  for (var i = 0; i < 10; i++) {
    let a = f32(i) * 2.39996 + 0.7; let r = sqrt((f32(i) + 0.5) / 10.0) * rad;
    acc += textureSampleCompareLevel(shT, shS, q.xy + vec2f(cos(a), sin(a)) * r / f32(textureDimensions(shT).x), layer, q.z);
  }
  return acc / 10.0;
}
fn inside(q: vec3f) -> bool { return all(q > vec3f(0.003)) && all(q < vec3f(0.997)); }
fn sunShadow(wp: vec3f, n: vec3f, rot: f32) -> f32 {
  let st = staticShadow(wp, n, rot);
  if (F.shInfo.w > 0.0 && st > 0.0) { let p = wp + (n * 2.0 + F.sun.xyz) * F.shInfo.w; if (inside((F.sh3 * vec4f(p, 1)).xyz)) { return min(st, shMap(F.sh3, 3, p, rot, 1.5)); } }
  return st;
}
fn staticShadow(wp: vec3f, n: vec3f, rot: f32) -> f32 {
  let sl = 1.0 + 2.5 * (1.0 - clamp(dot(n, F.sun.xyz), 0.0, 1.0));
  let off = n * 1.6 * (0.6 + 0.4 * sl) + F.sun.xyz * sl;
  var p = wp + off * F.shInfo.z;
  if (inside((F.sh2 * vec4f(p, 1)).xyz)) { return shMap(F.sh2, 2, p, rot, 1.5); }
  p = wp + off * F.shInfo.y;
  if (inside((F.sh1 * vec4f(p, 1)).xyz)) { return shMap(F.sh1, 1, p, rot, 1.3); }
  p = wp + off * F.shInfo.x;
  if (inside((F.sh0 * vec4f(p, 1)).xyz)) { return shMap(F.sh0, 0, p, rot, 1.2); }
  return 1.0;
}
fn sunShadow1(wp: vec3f, n: vec3f) -> f32 {
  var q = (F.sh2 * vec4f(wp + n * 2.0 * F.shInfo.z, 1)).xyz; if (inside(q)) { return textureSampleCompareLevel(shT, shS, q.xy, 2, q.z); }
  q = (F.sh1 * vec4f(wp + n * 2.0 * F.shInfo.y, 1)).xyz; if (inside(q)) { return textureSampleCompareLevel(shT, shS, q.xy, 1, q.z); }
  q = (F.sh0 * vec4f(wp + n * 2.0 * F.shInfo.x, 1)).xyz; if (inside(q)) { return textureSampleCompareLevel(shT, shS, q.xy, 0, q.z); }
  return 1.0;
}
var<private> vjit: f32;
fn volCoord(wp: vec3f, n: vec3f, k: f32) -> vec4f {
  var c = (wp + n * F.vol2Min.w * k - F.vol2Min.xyz) * F.vol2Inv.xyz;
  let e2 = min(c, 1.0 - c); let m2 = min(e2.x, min(e2.y, e2.z));
  let hz = 1.0 / f32(textureDimensions(volA).z);
  if (m2 > 0.06) { return vec4f(c.xy, 0.5 + clamp(c.z * 0.5, hz, 0.5 - hz), 1.0); }
  if (m2 > 0.0 && vjit < m2 / 0.06) { return vec4f(c.xy, 0.5 + clamp(c.z * 0.5, hz, 0.5 - hz), 1.0); }
  c = (wp + n * F.volMin.w * k - F.volMin.xyz) * F.volInv.xyz;
  let e = min(c, 1.0 - c); let m = min(e.x, min(e.y, e.z));
  return vec4f(c.xy, clamp(c.z * 0.5, hz, 0.5 - hz), smoothstep(0.0, 0.05, m));
}
fn toPx(p: vec3f) -> vec3f { let c = F.vp * vec4f(p, 1.0); let n = c.xy / c.w; return vec3f((n.x * 0.5 + 0.5) * F.res.x, (0.5 - n.y * 0.5) * F.res.y, c.w); }
fn dAt(px: vec2f) -> f32 { return textureLoad(gD, clamp(vec2i(px), vec2i(0), vec2i(F.res.xy) - 1), 0).x; }
fn ggx(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
fn visf(nv: f32, nl: f32, a: f32) -> f32 { let k = a * 0.5; return 0.25 / max(mix(nv, 1.0, k) * mix(nl, 1.0, k), 1e-4); }
fn fres(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
fn brdf(n: vec3f, v: vec3f, l: vec3f, dif: vec3f, f0: vec3f, a: f32) -> vec3f {
  let nl = dot(n, l); if (nl <= 0.0) { return vec3f(0); }
  let nv = max(dot(n, v), 1e-3); let h = normalize(l + v);
  let fr = fres(f0, dot(h, v));
  return (dif / PI * (1.0 - fr) + min(ggx(max(dot(n, h), 0.0), a) * visf(nv, nl, a), 60.0) * fr) * nl;
}

@compute @workgroup_size(8, 8) fn light(@builtin(global_invocation_id) g: vec3u) {
  if (f32(g.x) >= F.res.x || f32(g.y) >= F.res.y) { return; }
  let pix = vec2i(g.xy); let fc = vec2f(g.xy) + 0.5;
  let d = textureLoad(gD, pix, 0).x;
  let ray = viewRay(fc); let rd = normalize(ray);
  if (d > 1e8) { textureStore(outT, pix, vec4f(0)); textureStore(shO, pix, vec4f(1)); return; }
  let A = textureLoad(gA, pix, 0); let B = textureLoad(gB, pix, 0); let C = textureLoad(gC, pix, 0);
  let n = normalize(A.xyz); let rough = A.w; let alb = B.rgb * B.rgb; let metal = B.a;
  let a = rough * rough;
  let dif = alb * (1.0 - metal); let f0 = mix(vec3f(0.04), alb, metal);
  let v = -rd; let p = ray * d; let wp = p + F.cam.xyz;
  let jit = fract(ign(fc) + F.jit.z * 0.618034);
  let rot = jit * 6.2831;
  let fpw = d / F.misc.z;

  //                
  var occ = 0.0;
  let aoR = clamp(fpw * 70.0, 0.4, 160.0);
  let t1 = normalize(cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.9))); let t2 = cross(n, t1);
  for (var i = 0; i < 10; i++) {
    let fi = (f32(i) + 0.5) / 10.0; let an = f32(i) * 2.39996 + rot;
    let rr = sqrt(fi) * 0.9; let dir = t1 * cos(an) * rr + t2 * sin(an) * rr + n * sqrt(1.0 - rr * rr);
    let len_ = aoR * (0.03 + 0.97 * pow(fract(f32(i) * 0.618 + jit), 2.5));
    let sp = p + n * fpw * 1.5 + dir * len_;
    let q = toPx(sp);
    if (q.x < 0.0 || q.y < 0.0 || q.x >= F.res.x || q.y >= F.res.y) { continue; }
    let sd = dAt(q.xy);
    let dz = q.z - sd;
    if (dz > fpw * 0.5) { occ += 1.0 - smoothstep(aoR * 0.6, aoR * 1.5, dz); }
  }
  let ssao = clamp(1.0 - occ / 10.0 * 1.6, 0.0, 1.0);

  //    
  let L = F.sun.xyz;
  var sh = 0.0;
  if (dot(n, L) > 0.0 || F.sun.w > 1.5) {
    sh = sunShadow(wp, n, rot) * (1.0 - f32((textureLoad(gE, pix, 0).x >> 8u) & 255u) / 255.0);
    if (sh > 0.0) { //                                
      let cl = fpw * 24.0;
      for (var i = 0; i < 10; i++) {
        let tt = cl * (f32(i) + jit) / 10.0 + fpw;
        let q = toPx(p + n * fpw * 1.0 + L * tt);
        if (q.x < 0.0 || q.y < 0.0 || q.x >= F.res.x || q.y >= F.res.y || q.z <= 0.0) { break; }
        let dz = q.z - dAt(q.xy);
        if (dz > fpw * 0.8 && dz < cl * 0.35) { sh *= smoothstep(0.3, 1.0, tt / cl); break; }
      }
    }
  }
  var col = brdf(n, v, L, dif, f0, max(a, 0.02)) * F.sunCol.rgb * sh;

  //                                                     
  vjit = jit;
  let g0 = volCoord(wp, n, 1.2);
  let va = textureSampleLevel(volA, linS, g0.xyz, 0.0); let vb = textureSampleLevel(volB, linS, g0.xyz, 0.0); let vc = textureSampleLevel(volC, linS, g0.xyz, 0.0);
  let vin = g0.w;
  let ao = ssao * C.a;
  let envD = skyEnvDiffuse(n);
  let visN = mix(1.0, clamp(va.a * 1.25 + 1.1 * dot(vc.xyz, n), 0.04, 1.0), vin);
  let bounce = (1.0 + 1.6 * dot(vb.xyz, n)) * va.rgb * F.sunCol.rgb * vin * F.vol2Inv.w;
  //                                                                                           
  let pd = normalize(F.planet.xyz + F.sun.xyz * 0.5);
  let fillL = F.fill.rgb * (0.25 + 0.75 * (0.5 + 0.5 * dot(n, pd))) * mix(0.35, 1.0, visN);
  let ind = envD * visN + max(bounce, vec3f(0)) + fillL;
  col += dif * ind * ao;
  let R = reflect(rd, n);
  let nv = max(dot(n, v), 1e-3);
  //                                           
  let rr4 = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a004 = min(rr4.x * rr4.x, exp2(-9.28 * nv)) * rr4.x + rr4.y;
  let ab = vec2f(-1.04, 1.04) * a004 + rr4.zw;
  let fa = f0 * ab.x + ab.y;
  let vox = select(F.volMin.w, F.vol2Min.w, g0.z > 0.5);
  let g1 = volCoord(wp + R * vox * 2.5, n, 1.0);
  let ra = textureSampleLevel(volA, linS, g1.xyz, 0.0); let rb = textureSampleLevel(volB, linS, g1.xyz, 0.0); let rc = textureSampleLevel(volC, linS, g1.xyz, 0.0);
  let rvis = mix(1.0, clamp((ra.a + 1.4 * dot(rc.xyz, R)) * 1.3, 0.0, 1.0), g1.w) * mix(ssao, 1.0, 0.3);
  var envS = mix(skyRadianceBlur(R), skyEnvDiffuse(R), smoothstep(0.25, 0.85, rough)) * rvis
    + max(1.0 + 1.6 * dot(rb.xyz, R), 0.0) * ra.rgb * F.sunCol.rgb * g1.w * F.vol2Inv.w * 1.6 / max(1.0 - ra.a, 0.35) * (1.0 - rvis) * ao;
  // nearby structure mirrored in smoother surfaces: march the depth buffer and relight the hit
  let gloss = (1.0 - smoothstep(0.3, 0.6, rough)) * F.misc.y;
  if (gloss > 0.0 && max(fa.r, max(fa.g, fa.b)) > 0.08) {
    let j2 = fract(jit * 7.31 + 0.37); let ph = fract(ign(fc.yx + 17.0) + F.jit.z * 0.7548) * 6.2831;
    let Rt = normalize(cross(R, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(R.y) > 0.9))); let Rb = cross(R, Rt);
    let sr = normalize(R + (Rt * cos(ph) + Rb * sin(ph)) * a * 0.35 * sqrt(j2));
    var tprev = fpw * 2.0; var tt = fpw * (3.0 + 3.0 * jit);
    for (var i = 0; i < 18; i++) {
      let sp = p + n * fpw * 1.5 + sr * tt; let q = toPx(sp);
      if (q.z <= 0.0 || q.x < 0.0 || q.y < 0.0 || q.x >= F.res.x || q.y >= F.res.y) { break; }
      let dz = q.z - dAt(q.xy);
      if (dz > 0.0 && dz < (tt - tprev) * 2.0 + max(fpw * 8.0, tt * 0.15)) {
        var lo = tprev; var hi = tt; var hq = q;
        for (var k = 0; k < 4; k++) { let m = 0.5 * (lo + hi); let mq = toPx(p + n * fpw * 1.5 + sr * m); if (mq.z > dAt(mq.xy)) { hi = m; hq = mq; } else { lo = m; } }
        let hp = vec2i(hq.xy); let hn = textureLoad(gA, hp, 0).xyz; let hb = textureLoad(gB, hp, 0); let hc = textureLoad(gC, hp, 0);
        let hw = viewRay(floor(hq.xy) + 0.5) * textureLoad(gD, hp, 0).x + F.cam.xyz;
        let hal = hb.rgb * hb.rgb * (1.0 - 0.6 * hb.a);
        var hs = 0.0; let hnl = max(dot(hn, L), 0.0); if (hnl > 0.0) { hs = sunShadow1(hw, hn); }
        let hgc = volCoord(hw, hn, 1.2); let hva = textureSampleLevel(volA, linS, hgc.xyz, 0.0);
        let hcol = hal * (F.sunCol.rgb * (hnl * hs / PI) + skyEnvDiffuse(hn) * mix(1.0, hva.a, hgc.w) * hc.a + hva.rgb * F.sunCol.rgb * hgc.w * F.vol2Inv.w) + hc.rgb * 6.0;
        let eu = abs(hq.xy / F.res.xy * 2.0 - 1.0);
        let wgt = gloss * (1.0 - smoothstep(0.75, 1.0, max(eu.x, eu.y))) * (1.0 - smoothstep(10.0, 18.0, f32(i))) * (1.0 - smoothstep(0.5, 1.0, dz / ((tt - tprev) * 2.0 + max(fpw * 8.0, tt * 0.15))));
        envS = mix(envS, hcol, wgt);
        break;
      }
      tprev = tt; tt = tt * 1.38 + fpw * 2.0;
    }
  }
  //                                                                               
  envS += F.fill.rgb * (0.3 + 0.7 * smoothstep(-0.3, 0.8, dot(R, pd)) * 1.6) * mix(0.4, 1.0, rvis) * (1.0 + F.fill.w);
  col += envS * fa * mix(0.35, 1.0, C.a);

  //             
  let nl_ = i32(F.misc.x);
  for (var i = 0; i < min(nl_, 128); i++) {
    var Lt: Light; Lt.p = LL[i * 4]; Lt.col = vec4f(LL[i * 4 + 1].rgb * 6.0, LL[i * 4 + 1].w); let fl = bitcast<u32>(LL[i * 4 + 2].w); Lt.e = vec4f(LL[i * 4 + 2].xyz, f32(fl & 1u));
    var lp = Lt.p.xyz;
    let range = Lt.p.w;
    if (Lt.e.w > 0.5) {
      let seg = Lt.e.xyz - lp; let sl2 = max(dot(seg, seg), 1e-4);
      let m = lp + seg * 0.5; if (length(m - p) > range + sqrt(sl2) * 0.5) { continue; }
      //                                                                
      let tc = clamp(dot(p - lp, seg) / sl2, 0.0, 1.0);
      //                                                                                                          
      let reach = clamp((sqrt(sl2) * 0.5 + length(p - lp - seg * tc)), 1.0, 4.0 * Lt.col.w + 1.0) / sqrt(sl2);
      let tq = clamp(dot(p + n * reach * sqrt(sl2) - lp, seg) / sl2, 0.0, 1.0);
      lp = lp + seg * clamp(mix(tq, 0.5, 0.15), 0.0, 1.0);
    }
    let dv = lp - p; let d2 = dot(dv, dv);
    if (d2 > range * range) { continue; }
    let dist = sqrt(d2); let l = dv / dist;
    let win = clamp(1.0 - pow(dist / range, 4.0), 0.0, 1.0);
    let rad2 = Lt.col.w * Lt.col.w;
    var att = win * win / (d2 + rad2);
    if ((fl & 2u) != 0u) { let cn = unpack2x16float(bitcast<u32>(LL[i * 4 + 3].w)); att *= smoothstep(cn.y, max(cn.x, cn.y + 1e-3), dot(-l, LL[i * 4 + 3].xyz)); }
    if (dot(n, l) <= 0.0) { continue; }
    var lc = brdf(n, v, l, dif, f0, clamp(a + Lt.col.w / (3.0 * dist + 1e-3), 0.02, 1.0)) * Lt.col.rgb * att * mix(0.5, 1.0, ao);
    if (g0.z > 0.5 && max(lc.r, max(lc.g, lc.b)) > 0.002 && dist > F.vol2Min.w * 3.0) {
      let v2 = F.vol2Min.w; var tr = 1.0;
      let t0 = v2 * 2.0; let t1 = dist - v2 * 2.0;
      for (var q = 0; q < 6; q++) {
        let sp = wp + n * v2 + l * mix(t0, max(t1, t0), (f32(q) + 0.5) / 6.0);
        let c = (sp - F.vol2Min.xyz) * F.vol2Inv.xyz;
        if (all(c > vec3f(0)) && all(c < vec3f(1))) { tr *= 1.0 - 0.6 * textureSampleLevel(volD, linS, c, 0.0).a; }
      }
      lc *= tr;
    }
    col += lc;
  }
  col = col / 6.0 + C.rgb;
  textureStore(shO, pix, vec4f(sh, ao * visN, 0.0, 1.0));
  textureStore(outT, pix, vec4f(min(col, vec3f(4000.0)), 1.0));
}
`;

//
export const BAKE =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var dens: texture_3d<f32>;
@group(0) @binding(2) var linS: sampler;
@group(0) @binding(3) var shT: texture_depth_2d_array;
@group(0) @binding(4) var shS: sampler_comparison;
@group(0) @binding(5) var oA: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var oB: texture_storage_3d<rgba16float, write>;
@group(0) @binding(7) var oC: texture_storage_3d<rgba16float, write>;
struct BP { mn: vec4f, inv: vec4f, o: vec4u }
@group(0) @binding(8) var<uniform> B: BP;
fn lit(wp: vec3f) -> f32 {
  var q = (F.sh2 * vec4f(wp, 1)).xyz;
  if (all(q > vec3f(0.01)) && all(q < vec3f(0.99))) { return textureSampleCompareLevel(shT, shS, q.xy, 2, q.z); }
  q = (F.sh1 * vec4f(wp, 1)).xyz;
  if (all(q > vec3f(0.01)) && all(q < vec3f(0.99))) { return textureSampleCompareLevel(shT, shS, q.xy, 1, q.z); }
  q = (F.sh0 * vec4f(wp, 1)).xyz;
  if (all(q > vec3f(0.01)) && all(q < vec3f(0.99))) { return textureSampleCompareLevel(shT, shS, q.xy, 0, q.z); }
  return 1.0;
}
@compute @workgroup_size(4, 4, 4) fn bake(@builtin(global_invocation_id) g0: vec3u) {
  let g = g0 + vec3u(0, 0, B.o.x); let dim = textureDimensions(dens);
  if (any(g >= dim)) { return; }
  let uvw = (vec3f(g) + 0.5) / vec3f(dim);
  let vox = B.mn.w;
  var open = 0.0; var vd = vec3f(0); var bounce = vec3f(0); var bd = vec3f(0); var bl = 0.0;
  let N = 48;
  let spin = rnd(g.x + g.y * 977u, g.z) * 6.283;
  for (var i = 0; i < N; i++) {
    let z = 1.0 - (2.0 * f32(i) + 1.0) / f32(N); let r = sqrt(max(1.0 - z * z, 0.0)); let ph = f32(i) * 2.39996 + spin;
    let dir = vec3f(r * cos(ph), z, r * sin(ph));
    var tr = 1.0; var t = 1.2 * vox; var stp = 0.8 * vox;
    let facing = clamp(0.35 - 0.65 * dot(dir, F.sun.xyz), 0.0, 1.0);
    for (var k = 0; k < 26; k++) {
      let q = uvw + dir * t * B.inv.xyz;
      if (any(q < vec3f(0)) || any(q > vec3f(1))) { break; }
      let de = textureSampleLevel(dens, linS, q, 0.0);
      let al = 1.0 - exp(-de.a * stp / vox * 2.0);
      if (al > 0.01) {
        let wp = B.mn.xyz + q / B.inv.xyz - dir * vox * 1.5 + F.sun.xyz * vox * 0.5;
        let c = tr * al * (de.rgb / max(de.a, 0.05)) * lit(wp) * facing;
        bounce += c; let l = dot(c, vec3f(0.3, 0.6, 0.1)); bd += dir * l; bl += l;
        tr *= 1.0 - al;
        if (tr < 0.03) { tr = 0.0; break; }
      }
      t += stp; stp *= 1.1;
    }
    open += tr; vd += dir * tr;
  }
  let o = g + vec3u(0, 0, B.o.y);
  textureStore(oA, o, vec4f(bounce / f32(N) / 3.14159 * 2.0, open / f32(N)));
  textureStore(oB, o, vec4f(bd / max(bl, 1e-4), 0));
  textureStore(oC, o, vec4f(vd / f32(N) * 2.0, 0));
}`;
