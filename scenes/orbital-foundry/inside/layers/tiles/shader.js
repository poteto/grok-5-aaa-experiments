const f = (v) => {
  const s = (+v).toFixed(5);
  return s;
};
export const TUNE = {
  tone: 0.07,
  gloss: 0.04,
  tilt: 0.026,
  broad: 0.16,
  band: 0.08,
  gapC: 0.13,
  bevel: 0.015,
  slope: 0.25,
  satin: 0.85,
  f0: 0.02,
  lift: 1.0,
  fade0: 0.08,
  fade1: 0.24,
  debug: 0,
};
export function tilesWgsl({ group, bind, CAP, SHOTS, NS, NA, GATE, low, tune = {}, emit }) {
  const K = { ...TUNE, ...tune };
  const hi = (s) => (low ? '' : s);
  const isHi = low ? 'false' : '!S.low';
  return /* wgsl */ `
@group(${group}) @binding(${bind}) var<uniform> tiles_U: array<vec4u, ${CAP}>;
fn tiles_f(r: u32) -> vec4f { return bitcast<vec4f>(tiles_U[r]); }
fn tiles_s(r: u32, k: u32) -> f32 { return bitcast<f32>(tiles_U[r + (k >> 2u)][k & 3u]); }
const tiles_TAU = 6.2831853;
const tiles_H = 0.8660254;

fn tiles_h(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn tiles_hc(c: vec2i, s: u32) -> u32 { return tiles_h((bitcast<u32>(c.x) * 1597334677u) ^ tiles_h((bitcast<u32>(c.y) * 3812015801u) ^ s)); }
fn tiles_r(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn tiles_r4(h: u32) -> vec4f { return unpack4x8unorm(tiles_h(h ^ 0x9e3779b9u)); }
fn tiles_wrap(c: i32, n: i32) -> i32 { if (n <= 0) { return c; } return ((c % n) + n) % n; }
//                                      
fn tiles_n(p: vec2f, n: i32, s: u32) -> f32 {
  let c = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  var x0 = c.x; var x1 = c.x + 1;
  if (n > 0) { x0 = tiles_wrap(x0, n); x1 = select(x0 + 1, 0, x0 + 1 == n); }
  let a0 = (bitcast<u32>(x0) * 1597334677u) ^ s; let a1 = (bitcast<u32>(x1) * 1597334677u) ^ s;
  let b0 = bitcast<u32>(c.y) * 3812015801u; let b1 = b0 + 3812015801u;
  var h = vec4u(a0 ^ b0, a1 ^ b0, a0 ^ b1, a1 ^ b1);
  h = (h ^ (h >> vec4u(15u))) * 2246822519u; h = (h ^ (h >> vec4u(13u))) * 3266489917u; h ^= h >> vec4u(16u);
  let v = vec4f(h >> vec4u(8u)) / 16777216.0;
  return mix(mix(v.x, v.y, u.x), mix(v.z, v.w, u.x), u.y);
}

struct tiles_S {
  col: vec3f, size: f32, wear: f32, glaze: f32, rough: f32, vary: f32, seat: f32, gap: f32,
  k: f32, low: bool, seed: u32,
  T: vec3f, B: vec3f,      //                                           
  g: vec2f, gx: vec2f, gy: vec2f, //                                                      
  w: f32,                  //                     
  wrap: vec2i,             //                           
  seam: vec2f,             //                                                                   
  seamAx: vec2f,
  m: vec2f,                // surface position for broad variation, in metres-like units
  per: f32,                //                                     
  along: f32,              //                                 
  plain: bool,
  edge: f32,               //                                           
  edgeAx: vec2f,
  own: bool, oid: vec2i,   //                                               
};

//                                  
fn tiles_bn(S: tiles_S, m: vec2f, cell: vec2f, s: u32) -> f32 {
  if (S.per > 0.0) { let n = max(1.0, round(S.per / cell.x)); return tiles_n(vec2f(m.x / S.per * n, m.y / cell.y), i32(n), s); }
  return tiles_n(m / cell, 0, s);
}
//                             
fn tiles_band(y: f32, s: u32, fw: f32) -> f32 {
  let L = 1.83 * 2.0; let q = y / L; let c = floor(q); let t = q - c;
  let a = tiles_r(tiles_hc(vec2i(i32(c), 7), s)) - 0.5;
  let e = max(fw / L, 0.01);
  if (t < e) { let b = tiles_r(tiles_hc(vec2i(i32(c) - 1, 7), s)) - 0.5; return mix(b, a, 0.5 + 0.5 * t / e); }
  if (t > 1.0 - e) { let b = tiles_r(tiles_hc(vec2i(i32(c) + 1, 7), s)) - 0.5; return mix(b, a, 0.5 + 0.5 * (1.0 - t) / e); }
  return a;
}

fn tiles_box(d: f32, h: f32, w: f32) -> f32 { //                                                         
  let a = max(d - 0.5 * w, -h); let b = min(d + 0.5 * w, h); return saturate((b - a) / w);
}

struct tiles_O { s: MkSurf, sh: f32 };

fn tiles_shade(S: tiles_S, i: MkIn, V: vec3f, L: vec3f) -> tiles_O {
  var o: tiles_O; var s = mk_default_surf(i.ng);
  let lx = length(S.gx); let ly = length(S.gy);
  let fmax = max(max(lx, ly), 1e-5); let fmin = max(min(lx, ly), fmax * 0.12);
  let fp = mix(sqrt(fmax * fmin), fmax, 0.55) * select(1.0, 1.6, S.low);
  let fm = fp * S.w; //       
  let K = min(S.k, 2.0);
  let vary = S.vary * K; let seat = S.seat * K;

  //                      
  let gl = S.glaze;
  var r0 = select(mix(0.85, S.rough * ${f(K.satin)}, saturate(gl)), S.rough * ${f(K.satin)} / (0.6 + 0.4 * gl), gl > 1.0);
  let nv = saturate(dot(i.ng, V));
  let f0 = min(${f(K.f0)} * gl * (0.8 + 1.2 * (1.0 - nv) * (1.0 - nv)), 0.12);
  let graze = (1.0 - nv) * (1.0 - nv);
  r0 = r0 - 0.06 * saturate(gl) * graze;

  // broad variation, sampled once per pixel
  let b1 = tiles_bn(S, S.m, vec2f(7.0, 6.0), S.seed + 11u) - 0.5;
  let k2 = 1.0 - smoothstep(0.25, 0.7, fm);
  var b2 = 0.0;
  if (k2 > 0.0) { b2 = (tiles_bn(S, S.m, vec2f(2.6, 2.2), S.seed + 12u) - 0.5) * k2; }
  var bd = 0.0;
  if (S.along >= 0.0) { bd = tiles_band(S.m.y, S.seed + 13u, fm); }
  let broad = (b1 * 1.4 + b2 * 0.5) * ${f(K.broad)} * vary + bd * ${f(K.band)} * vary;

  //                                                
  var worn = 0.0; var streak = 0.0;
  if (S.wear > 0.01) {
    let nose = select(0.35, smoothstep(0.55, 0.95, S.along), S.along >= 0.0);
    let sw = tiles_bn(S, vec2f(S.m.x + b1 * 3.0, S.m.y), vec2f(1.1, 5.0), S.seed + 21u);
    worn = smoothstep(0.75 - 0.45 * S.wear, 1.05 - 0.4 * S.wear, sw + 0.25 * nose * S.wear + b2 * 0.3) * min(S.wear * 1.6, 1.0);
    if (S.wear > 0.25 && S.along >= 0.0) {
      let st = tiles_bn(S, vec2f(S.m.x + b2 * 0.6, S.m.y), vec2f(0.35, 5.0), S.seed + 22u);
      streak = smoothstep(0.9 - 0.08 * S.wear, 1.0 - 0.06 * S.wear, st + b1 * 0.1) * smoothstep(0.25, 0.8, S.wear) * (1.0 - smoothstep(0.1, 0.35, fm));
    }
  }
  var base = S.col * ${f(K.lift)} * max(1.0 + broad, 0.4);
  base = mix(base, base * 1.6 + vec3f(0.006, 0.0055, 0.005), worn * 0.6);
  base = mix(base, vec3f(0.05, 0.03, 0.02), streak * 0.45);
  r0 = r0 + (b1 * 0.06 + b2 * 0.03 + bd * 0.04) * vary + worn * 0.12 + S.wear * 0.04;

  let hg = clamp(0.5 * S.gap / S.w, 0.0, 0.1);
  let gapCol = vec3f(${f(K.gapC)}) * vec3f(1.0, 0.98, 0.95) * mix(1.0, 0.8, saturate(S.wear));
  let gapMean = 1.0 - (1.0 - 2.0 * hg) * (1.0 - 2.0 * hg);
  let gapRough = 0.85;
  //                                        
  let farGap = gapMean * min(K, 1.0) * 0.6;
  let farA = mix(base, gapCol, farGap);
  let farR = sqrt(sqrt(r0 * r0 * r0 * r0 + 2.0 * ${f(K.tilt * K.tilt)} * seat * seat * 0.7 + 0.004 * min(K, 1.0)));
  let farR2 = mix(farR, gapRough, gapMean);

  if (S.plain) { s.albedo = base; s.rough = clamp(farR, 0.08, 1.0); s.f0 = f0; o.s = s; return o; }

  let near = 1.0 - smoothstep(${f(K.fade0)}, ${f(K.fade1)}, fp);
  if (near <= 0.0) {
    s.albedo = farA; s.rough = clamp(farR2, 0.08, 1.0); s.f0 = f0;
    o.s = s; return o;
  }

  //                       
  var p = S.g; var id = S.oid;
  if (!S.own) {
    let R = vec2f(1.0, 2.0 * tiles_H); let Hh = R * 0.5;
    let a = S.g - R * floor(S.g / R) - Hh;
    let gb = S.g - Hh; let b = gb - R * floor(gb / R) - Hh;
    p = select(b, a, dot(a, a) < dot(b, b));
    id = vec2i(round((S.g - p) / Hh));
    if (S.wrap.x > 0) { id.x = tiles_wrap(id.x, S.wrap.x); }
    if (S.wrap.y > 0) { id.y = tiles_wrap(id.y, S.wrap.y); }
  }
  let h = tiles_hc(id, S.seed);
  let q = unpack4x8unorm(h); let q2 = tiles_r4(h);

  let ap = abs(p); let d1 = ap.x; let d2 = dot(ap, vec2f(0.5, tiles_H));
  var e = select(vec2f(0.5, tiles_H) * select(vec2f(-1.0), vec2f(1.0), p >= vec2f(0.0)), vec2f(select(-1.0, 1.0, p.x >= 0.0), 0.0), d1 > d2);
  var d = max(0.5 - max(d1, d2), 0.0);
  if (S.seam.x < d) { d = S.seam.x; e = S.seamAx * S.seam.y; }
  if (S.edge < d) { d = max(S.edge, 0.0); e = S.edgeAx; }
  let fw = max(length(vec2f(dot(S.gx, e), dot(S.gy, e))), 1e-4);

  //         
  let odd = step(0.95, q2.w) * 1.2;
  let tone = ((q.x - 0.5) * 2.0 + (q2.x - 0.5) * odd) * ${f(K.tone)} * vary;
  var alb = base * max(1.0 + tone, 0.3);
  var rg = r0 + (q.y - 0.5) * 2.0 * ${f(K.gloss)} * vary - odd * 0.012 * vary;
  var tilt = (q.zw - 0.5) * 2.0 * ${f(K.tilt)} * seat;
  //                        
  tilt += p * 0.008 * seat;

  let fine = 1.0 - smoothstep(0.012, 0.04, fp);
  var chip = 0.0;
  ${hi(`if (${isHi} && fine > 0.0) {
    let gp = p * 9.0 + q2.xy * 50.0;
    let gr = tiles_n(gp, 0, S.seed + 31u) - 0.5;
    let fine2 = 1.0 - smoothstep(0.005, 0.014, fp);
    var gr2 = 0.0;
    if (fine2 > 0.0) { gr2 = (tiles_n(p * 32.0 + q.xy * 90.0, 0, S.seed + 32u) - 0.5) * fine2; }
    alb *= 1.0 + (gr * 0.04 + gr2 * 0.06) * fine * min(K, 1.5);
    rg += (gr * 0.015 + gr2 * 0.025) * fine;
    tilt += vec2f(gr, gr2) * 0.006 * fine * seat;
    //                                    
    let aft = select(0.0, 1.0 - smoothstep(0.0, 0.08, S.along), S.along >= 0.0);
    let cw = max(S.wear - 0.15, 0.0) * 0.6 + aft * 0.6 * min(S.wear * 4.0, 1.0);
    if (cw > 0.02 && q2.z < cw * 0.4 && d < 0.12) {
      let cn = tiles_n(p * 5.0 + q.zw * 40.0, 0, S.seed + 33u) + 0.15 * gr;
      let cd = hg + (cn - 0.72) * 0.3 * (0.6 + cw);
      chip = saturate((cd - d) / fw + 0.5) * fine;
    }
  }`)}
  alb = mix(alb, vec3f(0.13, 0.125, 0.12), chip * 0.8);
  rg = mix(rg, 0.85, chip);

  //      
  let bw = ${f(K.bevel)};
  let bwf = max(bw, fw * 1.5);
  let bev = (1.0 - smoothstep(hg, hg + bwf, d)) * (bw / bwf);
  var sl = tilt + e * bev * ${f(K.slope)} * min(K, 1.5);

  //    
  var cov = tiles_box(d, hg, max(fw, 1e-4));
  cov = mix(cov, gapMean, smoothstep(0.08, 0.3, fw));
  //                                                                          
  let along_e = dot(p, vec2f(-e.y, e.x));
  let mid = S.g + e * d; let eh = tiles_r(tiles_hc(vec2i(floor(mid * 4.0 + 0.5)), S.seed + 41u));
  let corner = smoothstep(0.17, 0.29, abs(along_e));
  var gc = gapCol * mix(1.0, (0.6 + 0.7 * eh) * (0.85 + 0.6 * corner), 1.0 - smoothstep(0.04, 0.15, fw)); var cav = 1.0; var sh = 0.0;
  let Vt = vec2f(dot(V, S.T), dot(V, S.B)); let Lt = vec2f(dot(L, S.T), dot(L, S.B));
  let ln = dot(L, i.ng);
  ${hi(`if (${isHi} && d < 0.14 + fw) {
    //                                                                           
    let depth = 0.03;
    let look = dot(Vt, e) / max(nv, 0.25);
    let wall = saturate(abs(look) * depth / max(2.0 * hg, 1e-3));
    gc = mix(gapCol, base * 2.0, wall * 0.25 * fine);
    //                                                   
    let lit = saturate(ln * 4.0);
    let run = dot(Lt, e) / max(ln, 0.15);
    let sink = (q2.y - 0.55) * 0.02 * seat;
    if (sink > 0.0 && run > 0.0) {
      let len = min(sink * run, 0.08);
      sh = tiles_box(d - hg - len * 0.5, len * 0.5, fw) * lit * 0.6;
    }
    cav = 1.0 - 0.15 * (1.0 - smoothstep(hg, hg + 0.03 + fw, d)) * min(1.0, 0.03 / fw);
    sh = max(sh, cov * lit * saturate(abs(run) * 0.8) * 0.25);
  }`)}
  //                                                         
  alb *= 1.0 - 0.08 * bev * min(K, 1.0);
  let kc = min(K, 1.0);
  let nearA = mix(alb, gc, cov * kc * mix(0.6, 1.0, near));
  let nearR = mix(rg, gapRough, cov * kc);

  s.albedo = mix(farA, nearA, near);
  s.rough = clamp(mix(farR2, nearR, near), 0.08, 1.0);
  sl *= near * (1.0 - cov * 0.7) * mix(1.0, 0.6, smoothstep(0.04, 0.12, fp));
  s.n = normalize(i.ng + S.T * sl.x + S.B * sl.y);
  s.cavity = mix(1.0, cav * (1.0 - 0.15 * cov), near * kc);
  s.f0 = f0 * (1.0 - 0.5 * cov * near);
  o.s = s; o.sh = sh * near * kc;
  return o;
}

fn tiles_flat(v: vec3f, n: vec3f) -> vec3f { let t = v - n * dot(v, n); return t / max(length(t), 1e-6); }

fn tiles_out(i: MkIn, x: MkExtra, o: tiles_O) -> MkOut {
  ${emit ? 'var r = ofm_out(i, x, o.s);' : 'var r: MkOut; r.s = o.s; r.emit = x.emit * x.state; r.occl = o.s.cavity * i.ao;'}
  r.selfShadow = o.sh; return r;
}

//                                                               
fn tiles_plane(S0: tiles_S, i: MkIn, u: vec3f, v: vec3f, c: vec2f, rot: vec2f, w: f32) -> tiles_S {
  var S = S0;
  let U = u * rot.x + v * rot.y; let W = v * rot.x - u * rot.y;
  let cc = vec2f(c.x * rot.x + c.y * rot.y, c.y * rot.x - c.x * rot.y);
  S.T = tiles_flat(U, i.ng); S.B = tiles_flat(W, i.ng);
  S.w = w; S.g = cc / w;
  S.gx = vec2f(dot(i.dpx, U), dot(i.dpx, W)) / w; S.gy = vec2f(dot(i.dpy, U), dot(i.dpy, W)) / w;
  S.m = c; S.per = 0.0; S.along = -1.0;
  return S;
}

fn tiles_remap(at: u32, t: f32) -> f32 { //          
  let x = t * ${NA}.0; let k = min(u32(x), ${NA - 1}u); let a = tiles_s(at, k);
  var b = 1.0; if (k < ${NA - 1}u) { b = tiles_s(at, k + 1u); }
  return mix(a, b, x - f32(k));
}
fn tiles_shape(at: u32, t: f32) -> f32 {
  let x = fract(t) * ${NA}.0; let k = min(u32(x), ${NA - 1}u);
  return mix(tiles_s(at + ${NA / 4}u, k), tiles_s(at + ${NA / 4}u, (k + 1u) % ${NA}u), x - f32(k));
}

struct tiles_R { o: MkOut, mask: f32 };
//                                             
fn tiles_eval(i: MkIn, V: vec3f, x: MkExtra, rec: u32) -> tiles_R {
  var res: tiles_R;

  let hd = tiles_f(0u);
  var kn = vec2f(hd.y, hd.z); var sun = tiles_f(2u).xyz;
  let ns = u32(hd.x);
  for (var j = 0u; j < ns; j++) { let t = tiles_f(1u + j * 2u); if (x.time < t.x) { kn = t.yz; sun = tiles_f(2u + j * 2u).xyz; break; } }
  if (kn.x <= 0.0 || (x.role >= 1u && x.role <= 5u)) { return res; }

  let H0 = tiles_U[rec]; let A1 = tiles_f(rec + 1u); let A2 = tiles_f(rec + 2u); let A3 = tiles_f(rec + 3u);
  var S: tiles_S;
  S.col = A1.rgb; S.size = A1.w; S.wear = A2.x; S.glaze = A2.y; S.rough = A2.z; S.vary = A2.w; S.seat = A3.x; S.gap = A3.y;
  S.k = kn.x; S.low = ${low ? 'true' : 'kn.y > 0.5'}; S.seed = H0.y;
  S.seam = vec2f(1e3, 1.0); S.edge = 1e3; S.w = S.size; S.along = -1.0;
  let fl = H0.x; let np = fl >> 8u;
  var done = false; var mask = 1.0;

  if ((fl & 32u) != 0u && (i.flags & 1u) == 0u) {
    let sc = 1.0 / tiles_f(rec + 4u).z;
    if ((fl & 128u) != 0u) { S.oid = vec2i(i32(round(i.edge)), 17); }
    else {
      let c = i.pos - (i.tangent * i.uv.x + i.btan * i.uv.y) * (S.size * sc);
      let ci = vec3i(floor(c / (S.size * 0.5) + 0.37));
      S.oid = vec2i(ci.x * 7919 + ci.y, ci.z);
    }
    S.own = true; S.w = S.size;
    if ((fl & 64u) != 0u) { S.g = i.uv.yx * sc; S.gx = i.duvx.yx * sc; S.gy = i.duvy.yx * sc; S.T = i.btan; S.B = i.tangent; }
    else { S.g = i.uv * sc; S.gx = i.duvx * sc; S.gy = i.duvy * sc; S.T = i.tangent; S.B = i.btan; }
    S.m = vec2f(i.pos.y * 0.8 + i.pos.z, i.pos.x + i.pos.y * 0.3);
    done = true;
  } else if ((fl & 8u) != 0u && (i.flags & 1u) == 0u) {
    S = tiles_plane(S, i, i.tangent, i.btan, i.uv, A3.zw, S.size);
    S.gx = vec2f(dot(i.duvx, A3.zw), dot(i.duvx, vec2f(-A3.w, A3.z))) / S.size;
    S.gy = vec2f(dot(i.duvy, A3.zw), dot(i.duvy, vec2f(-A3.w, A3.z))) / S.size;
    done = true;
  } else if ((fl & 1u) != 0u) {
    let hr = H0.z;
    let O = tiles_f(hr); let AX = tiles_f(hr + 1u); let BE = tiles_f(hr + 2u); let P = tiles_U[hr + 3u];
    let ax = AX.xyz; let be = BE.xyz; let sd = cross(ax, be);
    let dv = i.pos - O.xyz; let sa = dot(dv, ax);
    let fs = clamp(sa / O.w, 0.0, 1.0) * ${NS - 1}.0; let k0 = min(u32(fs), ${NS - 2}u); let ft = fs - f32(k0);
    let s0 = tiles_f(hr + 4u + k0); let s1 = tiles_f(hr + 5u + k0);
    let st = mix(s0.xyz, s1.xyz, ft);
    let cx = dot(dv, be) - st.z; let cy = dot(dv, sd); let rr = max(length(vec2f(cx, cy)), 1e-5);
    let rad = (be * cx + sd * cy) / rr;
    let na = dot(i.ng, ax); let nr = dot(i.ng, rad);
    let nl2 = max(length(vec2f(dot(i.ng, be), dot(i.ng, sd))), 1e-4);
    let ang = atan2(cy, cx); let t01 = fract(ang / tiles_TAU + 1.0);
    var on = true;
    if ((fl & 2u) != 0u) {
      var want = st.x; if (P.z != 0u) { want *= tiles_shape(P.z, t01); }
      let tol = max(0.06 * AX.w, 0.12 * want) + 0.05;
      on = sa > -0.05 * AX.w && sa < O.w + 0.05 * AX.w && abs(rr - want) < tol && (abs(na) > 0.8 || nr / nl2 > select(0.8, 0.2, P.z != 0u));
    }
    if (on) {
      if (nr < -0.3 && nr / nl2 < -0.5) { return res; } //                   
      done = true;
      var tt = t01; var stretch = 1.0;
      if (P.z != 0u) { tt = tiles_remap(P.z, t01); let t2 = tiles_remap(P.z, min(t01 + 0.01, 1.0)); stretch = clamp((t2 - tt) / max(min(t01 + 0.01, 1.0) - t01, 1e-3), 0.5, 2.0); if (t01 > 0.98) { stretch = 1.0; } }
      let m = st.y;
      let nb = u32(BE.w);
      var bi = u32(s0.w); var bd = vec4f(0.0, -1.0, 6.0, 1.0);
      if (nb > 0u) {
        bd = tiles_f(P.x + bi);
        for (var j = 0; j < 4; j++) { if (m >= bd.y && bi + 1u < nb) { bi++; bd = tiles_f(P.x + bi); } else { break; } }
      }
      let per = tiles_TAU * AX.w;
      let tang = cross(ax, rad); //                              
      var cov = 4.0;
      if ((fl & 4u) != 0u) { cov = mix(tiles_s(P.y, k0), tiles_s(P.y, k0 + 1u), ft); }
      if (m < bd.x || m >= bd.y) {
        //                    
        let w = S.size * 0.7;
        S = tiles_plane(S, i, sd, be, vec2f(cy, cx), vec2f(1.0, 0.0), w);
        S.seed = H0.y + select(501u, 502u, m >= bd.y);
        if (nb > 0u) { S.seam = vec2f(select(bd.x - m, m - bd.y, m >= bd.y) / w, 1.0); S.seamAx = normalize(vec2f(cy, cx) + 1e-5); }
        if (cov < 3.2 && rr > 0.3 * S.size) { S.edge = (cov - abs(ang)) * rr / w; S.edgeAx = vec2f(0.0); if (S.edge < 0.0) { return res; } S.edge = 1e3; }
      } else {
        let swap = P.w != 0u;
        let across = select(1.0, tiles_H, swap); let along = select(tiles_H, 1.0, swap);
        let n = bd.z; let len = bd.y - bd.x;
        let gu = n * across;            //                  
        let gv = bd.w * along / len;    //                           
        let circ = tiles_TAU * max(st.x, 1e-3);
        let ku = gu / circ * stretch;   //                            
        let slope = (s1.y - s0.y) / (O.w / ${NS - 1}.0);
        let pu = tt * gu; let pv = (m - bd.x) * gv;
        let du = vec2f(dot(i.dpx, tang) * ku, dot(i.dpx, ax) * slope * gv);
        let dvv = vec2f(dot(i.dpy, tang) * ku, dot(i.dpy, ax) * slope * gv);
        let T0 = tiles_flat(tang, i.ng); let B0 = tiles_flat(cross(tang, i.ng) * -1.0, i.ng);
        let Bm = select(B0, -B0, dot(B0, ax) < 0.0 && abs(na) < 0.99);
        S.w = 1.0 / gv;
        let e0 = pv; let e1 = bd.w * along - pv;
        let first = bi == 0u && bd.x <= 1e-4; let last = bi + 1u == nb && bd.y >= tiles_f(hr + ${4 + NS - 1}u).y - 1e-3;
        var sm = 1e3; var sg = 1.0;
        if (!first && e0 < sm) { sm = e0; sg = -1.0; }
        if (!last && e1 < sm) { sm = e1; sg = 1.0; }
        S.seam = vec2f(sm, sg);
        S.m = vec2f(tt * per, m); S.per = per; S.along = saturate(sa / O.w);
        
        if (swap) {
          S.g = vec2f(pv + f32(bi) * 64.0, pu); S.gx = du.yx; S.gy = dvv.yx; S.T = Bm; S.B = T0; S.wrap = vec2i(0, i32(n)); S.seamAx = vec2f(1.0, 0.0);
        } else {
          S.g = vec2f(pu, pv + f32(bi) * 512.0 * tiles_H); S.gx = du; S.gy = dvv; S.T = T0; S.B = Bm; S.wrap = vec2i(i32(n) * 2, 0); S.seamAx = vec2f(0.0, 1.0);
        }
        if (cov < 3.2) {
          let side = select(-1.0, 1.0, ang >= 0.0);
          let ea = select(vec2f(side, 0.0), vec2f(0.0, side), swap);
          if ((fl & 16u) != 0u) {
            let R = vec2f(1.0, 2.0 * tiles_H); let Hh = R * 0.5;
            let a = S.g - R * floor(S.g / R) - Hh; let gb = S.g - Hh; let b = gb - R * floor(gb / R) - Hh;
            let p = select(b, a, dot(a, a) < dot(b, b));
            let cu = fract((pu - select(p.x, p.y, swap)) / gu + 0.5) - 0.5;
            if (abs(cu) * tiles_TAU > cov) { return res; }
          } else {
            let de = (cov - abs(ang)) / tiles_TAU * gu;
            let fw = max(length(vec2f(du.x, dvv.x)), 1e-4);
            mask = saturate(de / fw + 0.5);
            if (mask <= 0.0) { return res; }
            S.edge = de; S.edgeAx = ea;
          }
        }
      }
    }
  }
  if (!done) {
    var best = 0u; var bs = -1e9; var bc = vec2f(0.0);
    for (var j = 0u; j < np; j++) {
      let r = H0.w + j * 4u;
      let C = tiles_f(r); let U = tiles_f(r + 1u); let W = tiles_f(r + 2u); let N = tiles_f(r + 3u);
      let dv = i.pos - C.xyz; let c = vec3f(dot(dv, U.xyz), dot(dv, W.xyz), dot(dv, N.xyz));
      let ou = max(abs(c) - vec3f(C.w, U.w, W.w), vec3f(0.0));
      let dist = length(ou); let al = abs(dot(i.ng, N.xyz));
      let wrapd = N.w > 1.5;
      if (dist > 0.15 + 0.5 * S.size || al < select(0.4, 0.0, wrapd)) { continue; }
      let sc = al * 2.0 - dist * 4.0 - select(0.0, 1.0, N.w > 0.5 && !wrapd);
      if (sc > bs) { bs = sc; best = r; bc = c.xy; }
    }
    let kindp = tiles_f(best + 3u).w;
    if (best != 0u && (kindp < 0.5 || kindp > 1.5)) {
      S = tiles_plane(S, i, tiles_f(best + 1u).xyz, tiles_f(best + 2u).xyz, bc, A3.zw, S.size);
      S.seed = H0.y + (best - H0.w) * 131u;
    } else {
      S.plain = true; S.m = i.pos.xy + i.pos.z * 0.7;
      S.gx = vec2f(length(i.dpx), 0.0) / S.size; S.gy = vec2f(0.0, length(i.dpy)) / S.size;
    }
  }
  let L = normalize(transpose(x.toWorld) * sun + vec3f(0.0, 1e-6, 0.0));
  var o = tiles_out(i, x, tiles_shade(S, i, V, L));
  ${K.debug ? 'o.emit = vec3f(fract(S.g / 4.0), select(0.2, 1.0, S.plain)) * 2.0;' : ''}
  res.o = o; res.mask = mask;
  return res;
}

//                                                                                 
fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  var xb = x; var t: tiles_R;
  if ((x.user.x >> 24u) == ${GATE}u) {
    let rec = x.user.x & 0xfffffu;
    xb.user = tiles_U[rec + 4u].xy;
    t = tiles_eval(i, V, x, rec);
    if (t.mask >= 1.0) { return t.o; }
  }
  var b = tiles_base(i, V, xb);
  if (t.mask > 0.0) {
    b.s.albedo = mix(b.s.albedo, t.o.s.albedo, t.mask); b.s.rough = mix(b.s.rough, t.o.s.rough, t.mask);
    b.s.metal *= 1.0 - t.mask; b.s.n = normalize(mix(b.s.n, t.o.s.n, t.mask)); b.s.f0 = min(b.s.f0, 0.2);
  }
  return b;
}
`;
}
