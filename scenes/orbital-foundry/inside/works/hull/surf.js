import { H, D2R, tileEdge } from './spec.js';
export const GATE = 3;
export const MARK = 0x2a5;
export const KIND = { PLAIN: 1, METAL: 2, SKIN: 3, FLAP: 4, DOOR: 5, HEX: 7, BELL: 8, GLASS: 9, RACE: 10 };

export const LOOK = {
  wave: 0.75,
  tint: 1.0,
  soot: 0.6,
  wear: 0.25,
  glow: 0.6,
  hold: 2.5,
  near: 0.7,
  gain: 0.9,
  aniso: 0.4,
};
const state = { sun: null, steel: false };
const f = (v) => (+v).toFixed(4);
function code() {
  const D = H.door,
    sun = state.sun || [0, 0, 1],
    hold = state.sun && LOOK.hold > 0;
  const NE = 53,
    edges = Array.from({ length: NE }, (_, i) =>
      f(tileEdge(Math.min(H.capLine - 0.01, H.base + (i * (H.tip - H.base)) / (NE - 1))) * D2R),
    ).join(', ');
  return /* wgsl */ `
const ss_R = ${f(H.R)}; const ss_B = ${f(H.base)}; const ss_S = ${f(H.shoulder)}; const ss_TIP = ${f(H.tip)}; const ss_RING = ${f(H.ring)};
const ss_WAVE = ${f(LOOK.wave)}; const ss_TINT = ${f(LOOK.tint)};
const ss_E: array<f32, ${NE}> = array<f32, ${NE}>(${edges});
fn ss_edge(y: f32) -> f32 { let t = clamp((y - ss_B) / (ss_TIP - ss_B), 0.0, 1.0) * ${f(NE - 1)}; let i = min(i32(t), ${NE - 2}); return mix(ss_E[i], ss_E[i + 1], t - f32(i)); }
fn ss_h(c: vec2i, s: u32) -> f32 { return ofm_h2(c, s); }
fn ss_h2(c: vec2i, s: u32) -> vec2f { return vec2f(ofm_h2(c, s), ofm_h2(c, s + 101u)); }
fn ss_ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn ss_n(p: vec2f, s: u32) -> f32 { return ofm_noise(p, s); }
fn ss_fbm(p: vec2f, s: u32) -> f32 { return ss_n(p, s) * 0.55 + ss_n(p * 2.13 + 7.1, s + 1u) * 0.3 + ss_n(p * 4.37 + 3.3, s + 2u) * 0.15; }
fn ss_nd(p: vec2f, s: u32) -> vec3f {
  let c = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q); let du = 6.0 * q * (1.0 - q);
  let a = ss_h(c, s); let b = ss_h(c + vec2i(1, 0), s); let e = ss_h(c + vec2i(0, 1), s); let g = ss_h(c + vec2i(1, 1), s);
  let k = a - b - e + g;
  return vec3f(a + (b - a) * u.x + (e - a) * u.y + k * u.x * u.y, du * (vec2f(b - a, e - a) + k * u.yx));
}
fn ss_line(d: f32, w: f32, fp: f32) -> f32 { let h = max(fp, 1e-5) * 0.5; return max(min(d + h, w) - max(d - h, -w), 0.0) / (2.0 * h); }
fn ss_rep(v: f32, p: f32) -> f32 { return (fract(v / p + 0.5) - 0.5) * p; }
//                                                          
fn ss_temper(t: f32) -> vec3f {
  var c = mix(vec3f(1.0), vec3f(1.06, 0.93, 0.72), ss_ss(0.05, 0.3, t));
  c = mix(c, vec3f(0.98, 0.74, 0.58), ss_ss(0.3, 0.45, t));
  c = mix(c, vec3f(0.78, 0.62, 0.78), ss_ss(0.45, 0.58, t));
  c = mix(c, vec3f(0.62, 0.72, 0.92), ss_ss(0.58, 0.72, t));
  return mix(c, vec3f(0.62, 0.62, 0.64), ss_ss(0.78, 1.0, t));
}
//                                          
fn ss_wave(p: vec2f, fp: f32, s: u32) -> vec2f {
  let k1 = 1.0 - ss_ss(0.2, 0.6, fp); let k2 = 1.0 - ss_ss(0.06, 0.2, fp);
  return ss_nd(p / vec2f(2.2, 1.2), s).yz * 0.02 * k1 + ss_nd(p / vec2f(0.7, 0.5) + 5.0, s + 7u).yz * 0.008 * k2;
}
struct ss_W { c: vec3f, r: f32, m: f32, sl: vec2f }
//                                                                                                             
//                                                                                                     
fn ss_hold(n: vec3f, T: vec3f, V: vec3f, c: vec3f, r: f32, an: f32, dist: f32) -> f32 {
  ${
    hold
      ? `let L = vec3f(${sun.map(f).join(', ')}); let nl = dot(n, L); if (nl <= 0.0) { return 1.0; }
  let rr = r * 0.82; let a = max(rr * rr, 0.002); let asp = sqrt(1.0 - 0.63 * an);
  let al = vec2f(max(a * asp, 0.002), min(a / asp, 1.0));
  let H = normalize(L + V); let nv = max(dot(n, V), 0.05); let nh = max(dot(n, H), 0.0);
  let t = normalize(T - n * dot(T, n) + 1e-6); let b = cross(n, t);
  let u = dot(t, H) / al.x; let w = dot(b, H) / al.y; let d = u * u + w * w + nh * nh;
  let e = 1.0 / (3.14159 * al.x * al.y * d * d) * 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-5) * nl * c.g * 16.0 * ${f(LOOK.gain)};
  let q = e / mix(${f(LOOK.near)}, ${f(LOOK.hold)}, ss_ss(15.0, 40.0, dist));
  return ${f(LOOK.gain)} * inverseSqrt(sqrt(1.0 + q * q));`
      : 'return 1.0;'
  }
}
//                                                            
fn ss_weld(w0: ss_W, d: f32, along: f32, dir: vec2f, fp: f32, amt: f32, s: u32) -> ss_W {
  var w = w0; let ad = abs(d);
  if (ad > 0.35 + fp) { return w; }
  let v = ss_n(vec2f(along * 0.7, 3.0), s);
  let t = saturate(1.0 - ad / (0.03 + 0.035 * v));
  w.c *= mix(vec3f(1.0), ss_temper(t * 0.6), 0.6 * amt);
  w.r += 0.04 * t * amt;
  let bead = ss_line(d, 0.006, fp);
  w.c = mix(w.c, w.c * vec3f(0.62, 0.6, 0.58), bead * 0.8);
  w.r = mix(w.r, 0.4, bead);
  let pull = exp(-ad / 0.1) * sign(d);
  w.sl += dir * pull * 0.025 * (1.0 - ss_ss(0.1, 0.4, fp));
  return w;
}
fn ss_hex(p: vec2f, size: f32) -> vec4f {
  let q = p / size; let r = vec2f(1.0, 1.7320508); let h = r * 0.5;
  let a = q - r * floor(q / r) - h; let b = (q - h) - r * floor((q - h) / r) - h;
  let g = select(b, a, dot(a, a) < dot(b, b));
  return vec4f(g * size, round((q - g) * 2.0));
}
fn ss_hexd(g: vec2f) -> f32 { let a = abs(g); return max(dot(a, vec2f(0.5, 0.8660254)), a.x); }

//                                                                                             
fn ss_streak(q: vec2f, o: vec2f, l: f32) -> f32 {
  let d = q - o; let t = -d.y / l;
  if (t < 0.0 || t > 1.0) { return 0.0; }
  let x = d.x - sign(o.x) * t * t * l * 0.3 - (ss_n(vec2f(d.y * 0.8, o.x), 6u) - 0.5) * 0.2;
  let w = 0.1 + 0.5 * t;
  return (1.0 - ss_ss(0.0, w, abs(x))) * (1.0 - t) * (1.0 - t) * (0.4 + 0.8 * ss_n(vec2f(x * 9.0, d.y * 1.2), 5u));
}

fn ss_tile(c0: vec3f, r0: f32, id: vec2i, g: vec2f, half: f32, pos: vec3f, fp: f32, hull: bool) -> ss_W {
  var w: ss_W;
  let h = ss_h2(id, 11u); let h2 = ss_h2(id, 23u);
  let k = 1.0 - ss_ss(0.15, 0.6, fp / (half * 2.0));
  let ang = atan2(pos.x, -pos.z);
  let q = vec2f(ang * ss_R, pos.y);
  let batch = ss_n(q * vec2f(0.4, 0.5), 5u);
  var c = c0 * (0.94 + 0.12 * batch) * mix(1.0, 0.92 + 0.16 * h.x, k);
  var r = r0 + (h.y - 0.5) * 0.08 * k + (batch - 0.5) * 0.04;
  if (h2.x > 0.99) { c *= mix(1.0, 1.3, k); r += 0.08 * k; }
  if (hull) {
    //                                                       
    let nose = ss_ss(ss_S - 2.0, ss_S + 6.0, pos.y);
    if (nose > 0.0) {
      let sw = vec2f(abs(q.x) * 0.9 + (pos.y - ss_S) * 0.5, (pos.y - ss_S) * 0.12 - abs(q.x) * 0.1);
      let smear = ss_ss(0.55, 0.85, ss_fbm(sw * vec2f(2.5, 3.0), 31u)) * nose * ${f(LOOK.wear)};
      c = mix(c, vec3f(0.12, 0.115, 0.11), smear * 0.12 * (0.6 + 0.4 * h2.y));
      r += smear * 0.15;
    }
    let st = max(ss_streak(q, vec2f(3.2, 6.0), 7.0), ss_streak(q, vec2f(-2.0, -9.0), 5.0)) * ${f(LOOK.wear)};
    c = mix(c, vec3f(0.1, 0.055, 0.03), saturate(st) * 0.45); r += st * 0.15;
    //                          
    let chip = (1.0 - ss_ss(0.0, 0.8, pos.y - ss_B)) * step(0.8, h2.y);
    c = mix(c, vec3f(0.2, 0.19, 0.18), chip * 0.5 * k);
  }
  let e = half - ss_hexd(g);
  let fine = 1.0 - ss_ss(0.008, 0.03, fp);
  if (fine > 0.0) {
    c *= 1.0 + (ss_n(g * 45.0 + h * 50.0, 3u) - 0.5) * 0.25 * fine;
    c *= 1.0 + (1.0 - ss_ss(0.0, 0.01, e)) * 0.3 * fine * h2.y;
  }
  w.c = c; w.r = r; w.m = 0.0; w.sl = (h2 - 0.5) * 0.02 * k;
  return w;
}

fn ss_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let kind = x.user.x & 15u; let pk = unpack4x8unorm(x.user.y);
  var s = mk_default_surf(i.ng);
  var w: ss_W; w.c = pk.rgb; w.r = pk.a; w.m = f32((x.user.x >> 4u) & 63u) / 63.0; w.sl = vec2f(0.0);
  let la = length(i.dpx); let lb = length(i.dpy);
  let fp = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 5e-4, 5.0);
  var T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  var B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let es = fract(i.edge);
  var emit = vec3f(0.0); var cav = 1.0;
  s.anisoDir = T;

  if (kind == ${KIND.SKIN}u) {
    let p = i.pos; let az = atan2(p.x, p.z); let rr = max(length(p.xz), 0.3);
    T = vec3f(cos(az), 0.0, -sin(az)); B = normalize(cross(i.ng, T));
    let u = az * ss_R; let y = p.y - ss_B;
    let q = vec2f(u, y);
    let nose = p.y > ss_S;
    var cell: vec2i; var du: f32; var dv: f32; var loc: vec2f; var cw: f32; var ch: f32;
    if (!nose) {
      //                                                              
      let yr = -p.y;
      let row = floor(yr / ss_RING); let fy = ss_RING - (yr - row * ss_RING);
      cw = 6.2831853 * ss_R / 2.0; ch = ss_RING;
      let uu = u + ss_h(vec2i(i32(row), 1), 3u) * cw;
      let col = floor(uu / cw); let fx = uu - col * cw;
      cell = vec2i(i32(col), i32(row)); loc = vec2f(fx / cw, fy / ch);
      du = select(fx, fx - cw, fx > cw * 0.5); dv = select(fy, fy - ch, fy > ch * 0.5);
    } else {
      let hn = p.y - ss_S;
      //                                   
      var t0 = 0.0; var t1 = 3.6; var ng = 20.0; var row = 0.0;
      if (hn > 3.6) { t0 = 3.6; t1 = 7.6; ng = 16.0; row = 1.0; }
      if (hn > 7.6) { t0 = 7.6; t1 = 10.8; ng = 12.0; row = 2.0; }
      if (hn > 10.8) { t0 = 10.8; t1 = 14.0; ng = 8.0; row = 3.0; }
      ch = t1 - t0; let fy = hn - t0;
      let ga = az / 6.2831853 * ng + row * 0.5; let col = floor(ga); let fx = ga - col;
      cw = 6.2831853 * rr / ng;
      cell = vec2i(i32(col), i32(row) + 100); loc = vec2f(fx, fy / ch);
      du = select(fx, fx - 1.0, fx > 0.5) * cw; dv = select(fy, fy - ch, fy > ch * 0.5);
    }
    let hv = ss_h2(cell, 17u); let hr = ss_h(vec2i(cell.y, 9), 19u);
    w.c *= 0.97 + 0.05 * hv.x;
    w.r += (hv.y - 0.5) * 0.05 + (hr - 0.5) * 0.04;
    let roll = ss_n(vec2f(u * 0.3, y * 7.0), 41u) - 0.5;
    let broad = ss_fbm(q * 0.3, 43u) - 0.5;
    w.r += roll * 0.02 * (1.0 - ss_ss(0.03, 0.12, fp)) + broad * 0.06;
    //                                                          
    let dry = select(0.0, 1.0, nose || y < ${f(H.lox[0])} || y > ${f(H.ch4[1])});
    let amp = 0.8 + 0.5 * dry;
    w.sl = ss_wave(q + hv * 20.0, fp, 51u) * amp + (hv - 0.5) * 0.014 + (loc - 0.5) * vec2f(select(0.0, 0.012, nose), 0.022) * amp;
    let amt = 0.6 + 0.4 * hr;
    w = ss_weld(w, dv, u, vec2f(0.0, 1.0), fp, amt, u32(cell.y + 200));
    w = ss_weld(w, du, y, vec2f(1.0, 0.0), fp, amt * 0.8, u32(cell.x + 300));

    //                                                                            
    let kd = 1.0 - ss_ss(0.025, 0.08, fp);
    if (kd > 0.0) {
      let ly = loc.y * ch;
      let dome = max(max(1.0 - ss_ss(0.8, 1.6, abs(y - ${f(H.lox[0] + 0.3)})), 1.0 - ss_ss(1.0, 2.0, abs(y - ${f(H.lox[1])}))), 1.0 - ss_ss(1.0, 2.0, abs(y - ${f(H.ch4[1] - 0.8)})));
      let skirt = 1.0 - step(${f(H.lox[0])}, y);
      let bayz = step(${f(H.ch4[1])}, y) * select(1.0, 0.0, nose);
      let stiff = max(max(dome, skirt), bayz * 0.45);
      let sp = select(0.3, 0.2, skirt > 0.5);
      let dx = ss_rep(u, sp);
      //                                  
      let dy = ss_rep(ly, 0.16);
      let inb = step(0.2, ly) * step(ly, ch - 0.2);
      let dash = ss_line(dx, 0.007, fp) * ss_line(dy, 0.03, fp) * inb * stiff;
      let rowm = ss_line(ss_rep(u, 0.1), 0.008, fp) * ss_line(abs(dv) - 0.1, 0.008, fp);
      var m = max(dash, rowm * (0.4 + 0.6 * stiff)) * kd;
      if (nose) {
        //                                            
        let gq = vec2f(az * rr, p.y - ss_S);
        let gc = floor(gq / vec2f(0.7, 1.8)); let gl = gq - gc * vec2f(0.7, 1.8) - vec2f(0.35, 1.2);
        let on = step(0.45, ss_h(vec2i(gc), 55u));
        let bx = abs(gl) - vec2f(0.16, 0.25);
        let vert = ss_line(bx.x, 0.007, fp) * step(bx.y, 0.0) * ss_line(ss_rep(gl.y, 0.08), 0.008, fp);
        let horz = ss_line(bx.y, 0.007, fp) * step(bx.x, 0.0) * ss_line(ss_rep(gl.x, 0.08), 0.008, fp);
        m = max(m, max(vert, horz) * on * kd);
      }
      w.c *= mix(vec3f(1.0), vec3f(0.78, 0.73, 0.68), m); w.r += 0.1 * m;
      w.sl.x += sin(u / sp * 6.2832) * 0.003 * stiff * kd * inb;
    }
    //                             
    let ddx = (abs(az - ${f(D.az * D2R)}) - ${f(D.half * D2R)}) * ss_R;
    let ddy = max(${f(D.y0)} - p.y, p.y - ${f(D.y1)});
    let dd = max(ddx, ddy);
    if (dd < 1.0) { w = ss_weld(w, dd - 0.5, u + y, select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), ddx > ddy), fp, 0.45, 77u); }

    //                                                                 
    let de = min((ss_edge(p.y) - abs(az)) * rr, ${f(H.capLine)} - p.y);          //                            
    let flow = ss_fbm(vec2f(u * 0.5 + y * 0.15, y * 0.18), 61u);
    let flank = exp(-max(de, 0.0) / (0.9 + 1.6 * flow));
    let noseh = ss_ss(ss_S - 1.0, ${f(H.capLine)}, p.y) * (0.4 + 0.6 * flow);
    let heat = saturate(max(flank * 0.85, noseh * 0.6) + (flow - 0.5) * 0.25 * flank);
    w.c *= mix(vec3f(1.0), ss_temper(heat * 0.62), saturate(heat * 2.5) * 0.5 * ss_TINT);
    w.r += heat * 0.04;

    //                       
    let sn = ss_fbm(vec2f(u * 1.8, y * 0.5), 81u);
    let soot = saturate((1.0 - ss_ss(0.0, 3.0, y + (sn - 0.5) * 2.0)) * (0.4 + sn)) * ${f(LOOK.soot)};
    w.sl *= ss_WAVE;
    if (soot > 0.001) { w.c = mix(w.c, vec3f(0.12, 0.11, 0.1), soot * 0.7); w.r = mix(w.r, 0.55, soot * 0.7); w.m = mix(w.m, 0.6, soot * 0.6); }
    s.aniso = ${f(LOOK.aniso)}; s.anisoDir = T;
  } else if (kind == ${KIND.FLAP}u) {
    //                                                                                                                  
    let q = i.uv;
    let plainF = x.extra.x > 0.5;
    let cs = select(vec2f(1.5, 1.2), vec2f(2.4, 0.7), plainF);
    let cc = floor(q / cs); let lc = q / cs - cc; let id = vec2i(cc);
    let hv = ss_h2(id, 91u);
    let flip = select(lc.x, 1.0 - lc.x, (id.x + id.y) % 2 == 0);
    let dg = (flip - lc.y);
    let tri = step(0.0, dg);
    let ht = ss_h2(id + vec2i(i32(tri) * 50, 0), 92u);
    let hp = select(ht, hv, plainF);
    w.c *= 0.98 + 0.03 * hp.x; w.r += (hp.y - 0.5) * 0.04;
    let ctr = select(vec2f(0.33, 0.67), vec2f(0.67, 0.33), tri > 0.5);
    var bow = select((vec2f(flip, lc.y) - ctr) * 0.02, (lc - 0.5) * vec2f(0.0, 0.012), plainF);
    if ((id.x + id.y) % 2 != 0 && !plainF) { bow.x = -bow.x; }
    w.sl = (ss_wave(q + hv * 9.0, fp, 93u) + bow + select((ht - 0.5) * 0.012, (hv - 0.5) * 0.008, plainF)) * ss_WAVE;
    let e = (lc - 0.5) * cs; let de = cs * 0.5 - abs(e);
    w = ss_weld(w, de.x * -sign(e.x), q.y, vec2f(1.0, 0.0), fp, 0.3, 95u);
    w = ss_weld(w, de.y * -sign(e.y), q.x, vec2f(0.0, 1.0), fp, 0.4, 97u);
    let m = ss_line(dg * 0.94, 0.006, fp) * step(0.6, hv.x) * select(1.0, 0.0, plainF);
    w.c *= 1.0 - 0.2 * m; w.r += 0.1 * m;
    let sc = ss_fbm(q * vec2f(1.2, 0.4), 99u);
    w.c *= mix(vec3f(1.0), ss_temper(0.15 + 0.5 * sc), 0.3 * ss_ss(0.35, 0.8, sc) * ss_TINT);
    s.aniso = 0.3;
  } else if (kind == ${KIND.DOOR}u) {
    let q = i.uv;
    let az = atan2(i.pos.x, i.pos.z); T = vec3f(cos(az), 0.0, -sin(az)); B = normalize(cross(i.ng, T)); s.anisoDir = T;
    if (x.extra.x > 0.5) {
      //                                 
      let n1 = ss_fbm(q * 1.5, 93u) - 0.5;
      w.c *= 1.0 + n1 * 0.05; w.r += n1 * 0.06;
    } else {
      //                                                                                    
      let cs = vec2f(8.0, ss_RING);
      let g = vec2f(q.x - ${f(D.az * D2R * 4.5)}, q.y - ${f(D.y1 + D.gap - (D.y0 - 0.12))});
      let cc = floor(g / cs); let lc = g / cs - cc;
      let hv = ss_h2(vec2i(cc), 91u);
      w.c *= 0.97 + 0.04 * hv.x; w.r += (hv.y - 0.5) * 0.04 + (ss_n(vec2f(q.x * 0.3, q.y * 7.0), 41u) - 0.5) * 0.015 * (1.0 - ss_ss(0.03, 0.12, fp));
      w.sl = (ss_wave(q + hv * 9.0, fp, 93u) + (lc - 0.5) * vec2f(0.0, 0.015)) * ss_WAVE;
      let e = (lc - 0.5) * cs; let de = cs * 0.5 - abs(e);
      w = ss_weld(w, de.x * -sign(e.x), q.y, vec2f(1.0, 0.0), fp, 0.6, 95u);
      w = ss_weld(w, de.y * -sign(e.y), q.x, vec2f(0.0, 1.0), fp, 0.7, 97u);
      //                        
      let hw = ${f(D.half * D2R * 4.5 + 0.12)}; let ex = hw - abs(g.x); let ey0 = q.y - ${f(D.y1 + D.gap)}; let ey1 = ${f(D.y1 + D.gap + D.y1 - D.y0 + 0.24)} - q.y;
      let ey = min(ey0, ey1);
      w = ss_weld(w, min(ex, ey) - 0.16, q.x + q.y, select(vec2f(0.0, select(-1.0, 1.0, ey0 < ey1)), vec2f(-sign(g.x), 0.0), ex < ey), fp, 0.6, 98u);
      //                                                
      let kd = 1.0 - ss_ss(0.025, 0.08, fp);
      let ly = lc.y * cs.y; let inb = step(0.2, ly) * step(ly, cs.y - 0.2);
      let m = ss_line(ss_rep(g.x, 0.4), 0.007, fp) * ss_line(ss_rep(ly, 0.16), 0.03, fp) * inb * step(0.3, min(ex, ey)) * kd * 0.5;
      w.c *= mix(vec3f(1.0), vec3f(0.78, 0.73, 0.68), m); w.r += 0.1 * m;
      w.sl.x += sin(g.x / 0.4 * 6.2832) * 0.003 * kd * inb;
    }
    s.aniso = 0.35;
  } else if (kind == ${KIND.RACE}u) {
    //                      
    let q = i.uv; let d = ss_rep(q.y, 1.2);
    let id = vec2i(i32(floor(q.y / 1.2)), 3);
    w.c *= 0.96 + 0.06 * ss_h(id, 4u);
    let m = ss_line(d, 0.006, fp);
    w.c *= 1.0 - 0.6 * m; cav = 1.0 - 0.5 * m;
    let b = ss_line(abs(d) - 0.05, 0.01, fp) * ss_line(ss_rep(q.x, 0.1), 0.01, fp) * (1.0 - ss_ss(0.01, 0.04, fp));
    w.c *= 1.0 - 0.5 * b;
    w.r += (ss_n(q * 2.0, 6u) - 0.5) * 0.08;
    s.aniso = 0.3;
  } else if (kind == ${KIND.HEX}u) {
    var sz = x.extra.x; var q = i.uv; var band = 0;
    let onHull = x.extra.z > 0.5;
    if (onHull) {
      let az = atan2(i.pos.x, i.pos.z); T = vec3f(cos(az), 0.0, -sin(az)); B = normalize(cross(i.ng, T));
      //                                                                              
      let h = max(i.pos.y - ss_S, 0.0); if (h > 2.0) { band = i32(floor((h - 2.0) / 2.2)) + 1; }
      let hm = select(0.0, 2.0 + (f32(band) - 0.5) * 2.2, band > 0);
      let rm = sqrt(max(${f(H.ogive ** 2)} - hm * hm, 1.0)) - ${f(H.ogive - H.R)};
      sz = 0.25 * (0.7 + 0.3 * saturate((rm / ss_R - 0.15) / 0.7));
      let n = round(6.2831853 * rm / sz);
      q = vec2f(atan2(i.pos.x, -i.pos.z) / 6.2831853 * n * sz, i.pos.y);
    }
    let hx = ss_hex(q, sz);
    let ft = max(fp, max(la, lb) * 0.6);
    w = ss_tile(w.c, w.r, vec2i(hx.zw) + vec2i(0, band * 1000), hx.xy, sz * 0.5, i.pos, ft, onHull);
    w.sl *= ss_ss(0.35, 0.7, dot(i.ng, V));
    let gw = 0.004 * sz / 0.25;
    let gp = mix(ss_line(sz * 0.5 - ss_hexd(hx.xy), gw, ft), 4.0 * gw / sz, ss_ss(0.1, 0.3, ft / sz));
    w.c = mix(w.c, vec3f(0.075, 0.074, 0.072), gp); w.r = mix(w.r, 0.9, gp);
  } else if (kind == ${KIND.METAL}u) {
    let q = i.uv + es * 31.0;
    let n1 = ss_n(q * 3.0, 5u) - 0.5; let n2 = ss_n(q * vec2f(2.0, 30.0), 6u) - 0.5;
    w.c *= 1.0 + (es - 0.5) * 0.08 + n1 * 0.06; w.r += n1 * 0.08 + n2 * 0.06 * (1.0 - ss_ss(0.01, 0.05, fp));
    if (x.extra.x > 0.0) { w.c *= ss_temper(saturate(x.extra.x + n1 * 0.4)); }
    s.aniso = 0.3;
  } else if (kind == ${KIND.BELL}u) {
    let q = i.uv;
    let st = ss_n(vec2f(q.x * 18.0, q.y * 0.8), 7u); let st2 = ss_fbm(q * vec2f(3.0, 1.2), 8u);
    w.c *= 0.85 + 0.3 * st * st2 * 1.6; w.r += (st2 - 0.5) * 0.15;
    w.c *= mix(vec3f(1.0), ss_temper(0.3 + 0.4 * st2), 0.4);
    //                                     
    let rib = mix(0.05, 0.3, x.extra.y) * (1.0 - ss_ss(0.006, 0.025, fp));
    w.sl.x = sin(q.x / 0.025 * 6.2832) * rib;
  } else if (kind == ${KIND.GLASS}u) {
    //                                                                                                 
    let q = i.uv;
    let rd = -vec3f(dot(V, T), dot(V, B), max(dot(V, i.ng), 0.15));
    let hs = ss_h2(vec2i(i32(es * 1000.0), 3), 4u);
    let lo = vec3f(-1.6, -1.3, -3.2); let hi = vec3f(1.6, 1.1, 0.0);
    let ro = vec3f(q, 0.0);
    let inv = 1.0 / (rd + vec3f(1e-5));
    let tb = max((lo - ro) * inv, (hi - ro) * inv);
    let tt = min(min(tb.x, tb.y), tb.z);
    let hp = ro + rd * tt;
    let lit = 0.7 + 0.4 * hs.x;
    var cab = vec3f(0.0);
    let warm = vec3f(1.0, 0.86, 0.7);
    if (tt == tb.y && rd.y > 0.0) {
      //                           
      let strip = (1.0 - ss_ss(0.12, 0.2, abs(hp.z + 1.4))) * (1.0 - ss_ss(0.9, 1.0, abs(hp.x)));
      cab = warm * (0.15 + 1.5 * strip);
    } else if (tt == tb.y) {
      cab = warm * 0.06;
    } else {
      let along = select(hp.z, hp.x, tt == tb.z);
      let fall = 0.02 + 0.22 * ss_ss(-0.8, 1.1, hp.y);
      let pan = ss_line(ss_rep(along + hs.x, 0.8), 0.02, 0.02) + ss_line(hp.y + 0.2, 0.02, 0.02);
      let rack = step(0.5, ss_h(vec2i(i32(floor((along + hs.x) / 0.8)), i32(floor(hp.y / 0.6))), 8u));
      cab = warm * fall * (0.6 + 0.5 * rack) * (1.0 - 0.6 * saturate(pan));
      if (tt == tb.x) { cab *= 0.7; }
    }
    //                         
    let depth = 0.15; let rv = q + rd.xy / -rd.z * depth;
    let hw = x.extra.yz;
    let inr = 1.0 - ss_ss(-0.02, 0.02, max(abs(rv.x) - hw.x, abs(rv.y) - hw.y));
    emit = mix(warm * 0.02, cab, inr) * lit * x.extra.x * ${f(LOOK.glow)};
    s.f0 = 0.04;
  } else {
    let n1 = ss_n((i.uv + es * 17.0) * 4.0, 5u) - 0.5;
    w.c *= 1.0 + n1 * 0.12; w.r += n1 * 0.1;
  }
  s.albedo = clamp(w.c, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(max(w.r, select(0.05, 0.12 + 0.08 * ss_ss(0.02, 0.3, fp), kind != ${KIND.GLASS}u)), 0.04, 1.0);
  s.metal = saturate(w.m); s.cavity = cav;
  if (kind == ${KIND.HEX}u) { s.f0 = 0.025; }
  s.n = normalize(i.ng + T * w.sl.x + B * w.sl.y);
  let nv = dot(s.n, V); if (nv < 0.03) { s.n = normalize(s.n + V * (0.03 - nv)); }
  var o: MkOut; o.s = s; o.emit = emit; o.occl = cav * i.ao; o.selfShadow = 0.0;
  ${hold ? `if (s.metal > 0.9${state.steel ? ' && ((x.user.x >> 10u) & 1u) == 0u' : ''}) { o.selfShadow = 1.0 - ss_hold(s.n, s.anisoDir, V, s.albedo, s.rough, s.aniso, length(x.pos)); }` : ''}
  return o;
}
`;
}
const MINE = `((x.user.x >> 24u) == ${GATE}u && ((x.user.x >> 12u) & 4095u) == ${MARK}u)`;
/*                                                                                                                   */
function keepOwn() {
  const R = globalThis.__reflect;
  if (!R?.materials || R.ssHooked) return;
  R.ssHooked = true;
  const inner = R.materials;
  const fix = (c) =>
    c.includes('var<private> reflect_own') && c.includes('var<private> reflect_matte')
      ? c.replace(
          '/*ss_own*/',
          'reflect_own = 1u; reflect_look = vec4f(o.s.albedo, o.s.rough); reflect_matte = o.s.metal < 0.55;',
        )
      : c;
  R.materials = (m, ctx) => {
    const r = inner(m, ctx);
    if (r?.prepareModel && !r.ssPrep) {
      r.ssPrep = true;
      const prep = r.prepareModel;
      r.prepareModel = (model) => {
        if (!model?.meta?.starshipHull) return prep(model);
        const S = globalThis.__star || {};
        const fb = model.meta.starshipHull;
        const swap = model.parts.filter(
          (p) => fb[p.name] !== undefined && p.fxSurface?.family && !S[p.fxSurface.family],
        );
        const keep = swap.map((p) => p.fxSurface);
        swap.forEach((p) => {
          p.fxSurface = fb[p.name];
        });
        try {
          return prep(model);
        } finally {
          swap.forEach((p, i) => {
            p.fxSurface = keep[i];
          });
        }
      };
    }
    if (r?.wgsl) {
      const w = r.wgsl;
      r.wgsl = (o) => fix(w(o));
    }
    return r;
  };
}
/*                                                                                                                                 */
export function installSurf(sun, steel) {
  keepOwn();
  if (sun && sun.length >= 3) {
    const l = Math.hypot(sun[0], sun[1], sun[2]) || 1;
    state.sun = [sun[0] / l, sun[1] / l, sun[2] / l];
  }
  state.steel = steel ?? (state.set ? state.steel : !!globalThis.__star?.steel);
  if (steel !== undefined) state.set = true;
  let prev = globalThis.__surfFinish;
  if (prev?.starshipHull) prev = prev.prev;
  const head = /fn\s+sf_finish\s*\(/;
  const theirs = prev?.wgsl && head.test(prev.wgsl) ? prev.wgsl.replace(head, 'fn ss_prev(') : '';
  const wgsl =
    theirs +
    code() +
    `
fn sf_finish(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  if (${MINE}) { let o = ss_eval(i, V, x); /*ss_own*/ return o; }
  ${theirs ? 'return ss_prev(o0, i, V, x);' : 'return o0;'}
}`;
  globalThis.__surfFinish = {
    ...(prev || {}),
    starshipHull: true,
    prev,
    wgsl,
    roles: prev?.roles || false,
    prepare: prev?.prepare || null,
  };
}
