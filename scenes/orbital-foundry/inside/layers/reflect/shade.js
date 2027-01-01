import { reflectFor } from './config.js';
import { PN, PL, createBaker, placeProbes, shapeProbes } from './probes.js';
const MAXP = 4,
  NU = 12 + MAXP * 2 + 4;

const HEAD = /* wgsl */ `
@group(0) @binding(40) var<uniform> reflect_U: array<vec4f, ${NU}>;
@group(0) @binding(41) var reflect_T: texture_2d_array<f32>;
@group(0) @binding(42) var reflect_Smp: sampler;
//                                                                                                       
//                                                                                                                      
var<private> reflect_w: f32;
var<private> reflect_tier: u32;
`;

const IDLE = /* wgsl */ `
fn reflect_begin(px: vec2i) { reflect_w = 0.0; reflect_tier = 7u; }
`;
const IDLE0 = /* wgsl */ `
fn reflect_begin(px: vec2i) {
  reflect_w = 0.0; reflect_tier = 7u;
  if (hkG.f0 >= 0.2499 && hkG.part != 0u) { hkG.f0 = 0.04; hkG.sheen = 0.0; hkG.coatRough = 0.3; }
}
`;

const LOAD = [
  [
    'g.coatRough = L.b; g.sheen = L.a;',
    'let reflect_o = S.r != 0u && (S.b & 65535u) >= 0x3400u; g.coatRough = select(L.b, 0.3, reflect_o); g.sheen = select(L.a, 0.0, reflect_o);',
  ],
  ['g.f0 = fk.x;', 'g.f0 = select(fk.x, 0.04, reflect_o);'],
];
const UNPACK =
  'fn reflect_unpack(f: f32) -> u32 { return select(1024u + u32(round((f - 0.5) * 2048.0)), u32(round((f - 0.25) * 4096.0)), f < 0.4999); }\n';
const READ =
  UNPACK +
  /* wgsl */ `
fn reflect_fetch(px: vec2i) -> u32 { let S = textureLoad(gt_source, px, 0); return select(0xffffffffu, reflect_unpack(unpack2x16float(S.b).x), S.r != 0u && (S.b & 65535u) >= 0x3400u); }
fn reflect_fetch2(px: vec2i) -> vec2f { return textureLoad(gt_lobes, px, 0).ab; }
fn reflect_begin(px: vec2i) {
  reflect_w = 0.0; reflect_tier = 7u;
  let p = reflect_fetch(px); if (p == 0xffffffffu) { return; }
  reflect_tier = reflect_tierOf(p); reflect_w = reflect_weight(reflect_tier);
}
`;
const READ0 =
  UNPACK +
  /* wgsl */ `
var<private> reflect_q0: u32; var<private> reflect_q1: vec2f;
fn reflect_fetch(px: vec2i) -> u32 { return reflect_q0; }
fn reflect_fetch2(px: vec2i) -> vec2f { return reflect_q1; }
fn reflect_begin(px: vec2i) {
  reflect_q0 = 0xffffffffu; reflect_q1 = vec2f(0); reflect_w = 0.0; reflect_tier = 7u;
  if (hkG.f0 < 0.2499 || hkG.part == 0u) { return; }
  reflect_q0 = reflect_unpack(hkG.f0); reflect_q1 = vec2f(hkG.sheen, hkG.coatRough);
  hkG.f0 = 0.04; hkG.sheen = 0.0; hkG.coatRough = 0.3;
  reflect_tier = reflect_tierOf(reflect_q0); reflect_w = reflect_weight(reflect_tier);
}
`;
const COMMON = /* wgsl */ `
var<private> reflect_p: u32;
var<private> reflect_gs: vec2f;

fn reflect_hash(x: u32) -> f32 { return f32(ltPcg(x) & 65535u) / 65535.0; }
fn reflect_soft(c: vec3f, cap: f32) -> vec3f { let y = ltMax(c) / cap; return c * inverseSqrt(1.0 + y * y); }
fn reflect_bell(x: f32, c: f32, w: f32) -> f32 { let e = (x - c) / w; return exp(-e * e); }
fn reflect_tierOf(p: u32) -> u32 { let t = p >> 8u; return select(select(t, 4u, t > 6u), 7u, p == 0xffffffffu); }
fn reflect_take(px: vec2i) { reflect_p = reflect_fetch(px); reflect_gs = reflect_fetch2(px); }

fn reflect_weight(tier: u32) -> f32 {
  if (reflect_U[0].x <= 0.0 || hkG.kind == 35u || tier > 6u) { return 0.0; }
  if (tier == 4u) { return reflect_U[0].x * min(reflect_U[5].x, 1.0); }
  if (tier == 5u) { return reflect_U[0].x; }
  return reflect_U[0].x * smoothstep(0.5, 0.7, hkG.metal);
}
`;
const code = (LEAN) => /* wgsl */ `
const reflect_lean = ${LEAN ? 'true' : 'false'};
fn reflect_hit(q: vec3f, r: vec3f, R: f32) -> vec3f { let b = dot(q, r); return normalize(q + r * (sqrt(max(b * b - dot(q, q) + R * R, 0.0)) - b)); }
struct reflect_P { q: vec3f, R: f32, l: i32 }
//                                                         
fn reflect_pick(wp: vec3f, r: vec3f, exact: bool) -> reflect_P {
  let cnt = i32(reflect_U[0].z); let span = reflect_U[4].w;
  var i0 = 0;
  if (cnt > 1) { var d0 = 1e20; for (var i = 0; i < cnt; i++) { let e = wp - reflect_U[13 + i * 2].xyz; let d = dot(e, e); if (d < d0) { d0 = d; i0 = i; } } }
  let l = i32(reflect_U[5].w) + i0;
  var q = wp - reflect_U[12 + i0 * 2].xyz; let R = span * 2.5; let ql = max(length(q), 1e-4);
  let sc = min(1.0, R * 0.6 / ql); q *= sc;
  var Rp = span * 3.0;
  if (exact) { let inv = textureSampleLevel(reflect_T, reflect_Smp, ltOct(reflect_hit(q, r, R)), l, 3.0).a; Rp = span / max(inv, 0.05); }
  return reflect_P(q, clamp(Rp, max(ql * sc * 1.6, span * 1.5), span * 6.0), l);
}
fn reflect_env(P: reflect_P, r: vec3f, x: f32) -> vec3f { return textureSampleLevel(reflect_T, reflect_Smp, ltOct(reflect_hit(P.q, r, P.R)), P.l, clamp(x, 0.0, ${PL - 1}.0)).rgb; }

fn reflect_ggx(n: vec3f, T: vec3f, B: vec3f, v: vec3f, l: vec3f, ax: f32, ay: f32) -> f32 {
  let h = normalize(l + v); let nh = max(dot(n, h), 0.0); let a = dot(T, h) / ax; let b = dot(B, h) / ay; let d = a * a + b * b + nh * nh;
  let nl = max(dot(n, l), 1e-3); let nv = max(dot(n, v), 1e-3);
  return 1.0 / (LT_PI * ax * ay * d * d) * 0.5 / (mix(2.0 * nl * nv, nl + nv, sqrt(ax * ay)) + 1e-4) * nl;
}
fn reflect_iso(n: vec3f, h: vec3f, nl: f32, nv: f32, a: f32) -> f32 {
  let nh = max(dot(n, h), 0.0); let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (LT_PI * d * d) * 0.5 / (mix(2.0 * nl * nv, nl + nv, a) + 1e-4) * nl;
}

//                                                                              
//                                                                                           
fn reflect_profile(s: f32, w: f32) -> f32 {
  let fill = 0.75 * smoothstep(-0.15 + w, -0.25 - w, s) * (0.55 + 0.45 * smoothstep(-0.9, -0.3, s));
  let kw = 0.1 + w;
  let key = 6.0 * reflect_bell(s, 0.36, kw) * (0.1 / (0.1 + w * 0.6));
  let shoulder = 0.5 * smoothstep(0.14 - w, 0.22 + w, s) * (1.0 - smoothstep(0.55, 0.95, s));
  let rim = 1.8 * reflect_bell(s, -0.88, 0.06 + w) * (0.06 / (0.06 + w * 0.6));
  return 0.06 + fill + key + shoulder + rim;
}

//                                                                                                          
fn reflect_sun(nn: vec3f, v: vec3f, l: vec3f, widen: f32) -> f32 {
  let nl = dot(nn, l); if (nl <= 0.0) { return 0.0; }
  let n1 = hkG.n; let r1 = hkG.rough; hkG.n = nn;
  let rr = clamp(sqrt(sqrt(r1 * r1 * r1 * r1 + widen * widen)), 0.06, 1.0); hkG.rough = select(r1, rr, widen > 0.0);
  let o = ltLum(REFLECT_DIRECT);
  hkG.n = n1; hkG.rough = r1;
  return o * REFLECT_RAKE;
}

// Pale gold film. The light it had keeps its hue and level; broad swells and the form of the body only modulate it.
fn reflect_pale(old: vec3f, oy: f32) -> vec3f {
  let n0 = hkG.anisoDir; let acr0 = vec3f(reflect_U[15].w, reflect_U[16].w, reflect_U[17].w);
  let drift = dot(hkG.V - reflect_U[10].xyz, acr0);
  let sw = f32(reflect_p & 255u) / 127.5 - 1.0;
  let form = 0.1 * reflect_bell(dot(n0, acr0) - drift, 0.35, 0.6) - 0.05;
  let m = (form + 0.14 * sw * (1.0 + clamp(drift * 6.0, -0.5, 0.5))) * reflect_gs.y * 2.0;
  //                                          
  return old * (1.0 + m / (1.0 + max(oy - 1.0, 0.0) * step(0.0, m)));
}

//                                                                                                            
fn reflect_all(D: vec3f, I: vec3f, E: vec3f, ao: f32, wp: vec3f, sh: f32, vis: f32, sun: vec3f, fw: f32) -> vec3f {
  let old = D + I;
  let tier = reflect_tier;
  let wgt = reflect_w;
  if (wgt <= 0.0) { return old; }
  let unit = reflect_U[0].y;
  let Dy = ltLum(D) / unit; let Iy = ltLum(I) / unit; let oy = Dy + Iy;
  let foil = tier == 4u;
  let cheap = reflect_lean || reflect_U[10].w > 0.5;
  let hold = reflect_U[14].w;
  //                                                     
  var fade = 1.0;
  if (!foil && tier != 5u && hold > 0.0) {
    let lo = select(0.004, 0.012, cheap);
    fade = mix(1.0, smoothstep(lo, lo * 2.5, oy), saturate(hold));
    if (fade <= 0.0) { return old; }
  }
  if (reflect_p >= 1792u) { return mix(old, reflect_pale(old, oy), wgt); }
  let U1 = reflect_U[1]; let U2 = reflect_U[2]; let A = reflect_U[3]; let K = reflect_U[4];
  let v = hkG.V; let l = ltU.sun.xyz;
  let back = reflect_U[10].xyz; let keyD = reflect_U[11].xyz;
  let acr0 = vec3f(reflect_U[15].w, reflect_U[16].w, reflect_U[17].w);
  let q8 = reflect_p & 255u;
  let val = f32(q8) / 255.0; let stv = reflect_gs.y;
  var kk = select(val * 2.0, f32(q8 & 15u) / 7.5, tier == 6u);
  if (tier == 5u) { kk *= reflect_U[7].y; }
  var n = hkG.n;
  if (!foil && tier != 6u) {
    let id = hkG.part * 2654435761u + hkG.inst * 40503u;
    let tl = vec3f(reflect_hash(id), reflect_hash(id + 7919u), reflect_hash(id + 104729u)) * 2.0 - 1.0;
    n = normalize(n + tl * A.w);
  }
  let nv0 = dot(n, v); if (nv0 < 0.05) { n = normalize(n + v * (0.05 - nv0)); }
  let nv = max(dot(n, v), 1e-3);
  let n0 = select(hkG.n, hkG.anisoDir, foil);
  let nl0 = max(dot(n0, l), 0.0);
  let lit = saturate(sh) * smoothstep(0.0, 0.12, max(nl0, dot(hkG.n, l)));
  let r = clamp(hkG.rough, 0.12, 1.0); let a = r * r;
  var R = reflect(-v, n); R = normalize(R + n0 * max(0.05 - dot(R, n0), 0.0));
  let sy = max(ltLum(sun) / unit, 1e-3);
  let drift = v - back;

  if (tier == 5u) {
    //                                                                       
    let P = reflect_pick(wp, R, false);
    let m = reflect_env(P, R, clamp(0.8 + r * 1.4 + (0.5 - stv), 0.0, 3.0));
    let my = max(ltLum(m), 1e-3);
    let s0 = dot(n, acr0) - dot(drift, acr0) * 1.2;
    let con = clamp(mix(pow(my, reflect_U[6].w), reflect_profile(s0, 0.08), 0.5), 0.1, 5.0) * (0.8 + 0.4 * stv);
    let e4 = 1.0 - nv; let F = 0.08 + 0.6 * e4 * e4 * e4 * e4;
    let k = clamp(pow(max(ltLum(E) * U2.w, 1e-3), U1.w), 0.4, 1.8);
    var lvl = (U1.z * 2.5 * k + sy * reflect_U[7].z * 0.5 * lit) * mix(0.4, 1.0, ao);
    //                                                                                 
    lvl = mix(lvl, min(lvl, 0.1 * oy + 0.004), saturate(hold));
    let add_ = reflect_soft(m / my * (con * F * lvl * 2.5), U2.z * 0.5);
    //                                                                              
    let res = old * mix(1.0, 0.85 + 0.15 * saturate(con), min(kk, 1.0)) + add_ * unit * kk;
    if (reflect_U[0].w > 0.5) { return vec3f(con * 0.2) * unit; }
    return mix(old, res, wgt);
  }

  let alb = hkG.albedo; let ay0 = max(ltLum(alb), 0.03);
  var f0 = min(alb * clamp(pow(0.6 / ay0, U2.y), 0.8, 2.4), vec3f(1.0));
  if (foil) {
    if (alb.r > alb.b * 1.8) {
      //                                                                             
      let c = clamp(nv0, 0.0, 1.0); let mu = sqrt(1.0 - (1.0 - c * c) / 2.9);
      let kc = 0.95 * pow(vec3f(0.98, 0.64, 0.17), vec3f(1.4 / mu));
      f0 = mix(f0, kc * clamp(ay0 / 0.45, 0.7, 1.1), 0.85);
    } else { f0 = min(f0 * 1.1, vec3f(0.95)); }
  }
  var glint = vec3f(0);
  if (reflect_gs.x > 0.0 && lit > 0.0) { glint = mix(f0, vec3f(1), 0.4) * (reflect_gs.x * reflect_U[5].z * unit * lit) * (sun / max(ltMax(sun), 1e-3)); }
  let P = reflect_pick(wp, R, !cheap && tier < 2u);
  let so = saturate(pow(nv + ao, exp2(-16.0 * a - 1.0)) - 1.0 + ao);
  let fy = max(ltLum(f0), 0.02);
  let hue = f0 / fy;
  let k = clamp(pow(max(ltLum(E) * U2.w, 1e-3), U1.w), 0.4, 1.8);
  let farK = 1.0 - smoothstep(reflect_U[11].w * 3.0, reflect_U[11].w * 8.0, fw);

  //                                                                                           
  //                                                               
  let ab = reflect_U[7].w;
  let steadyD = fy * sy * reflect_U[7].z * (0.6 + 0.8 * nl0);
  let steadyI = fy * U1.z * k * mix(0.35, 1.0, so) * mix(0.7, 1.0, saturate(vis));
  var refD = 0.0; if (lit > 0.0) { refD = steadyD * pow(clamp(Dy / max(steadyD, 1e-5), 0.08, 20.0), 1.0 - ab); }
  let refI = steadyI * pow(clamp(Iy / max(steadyI, 1e-6), 0.08, 20.0), 1.0 - ab);
  //                                                       
  let lvl = refI * U1.y + mix(Dy, refD, lit);

  var res: vec3f;
  if (foil) {
    let m = reflect_env(P, R, 1.2 + r * 1.5);
    let my = max(ltLum(m), 1e-3);
    let body = clamp(pow(my, 0.8), 0.4, 2.2);
    //                                                                                         
    let dev = n - n0;
    var kd = keyD - n0 * dot(keyD, n0); if (dot(kd, kd) < 1e-4) { kd = ltOnb(n)[0]; } kd = normalize(kd);
    let kc = cross(n0, kd);
    //                                                                                           
    let dr0 = drift * reflect_U[9].w; let dr = dr0 / sqrt(1.0 + dot(dr0, dr0) / 0.0064);
    let lean = vec2f(dot(dev - dr, kd), dot(dev - dr, normalize(kc + kd * 0.5)));
    let soft = exp2(clamp(lean.x * 3.4 + lean.y * 1.3, -1.5, 1.2));
    let cr = val;
    let crest = cr * cr * (0.25 + 0.75 * saturate(0.5 + lean.y * 3.0 + (my - 1.0) * 0.4));
    let valley = stv;
    // the broad form of the wrapped body, so that a cylinder in foil still turns from light to dark
    let fs = dot(n0, acr0) - dot(drift, acr0) + lean.x * 0.8;
    let formK = 0.5 + 1.4 * reflect_bell(fs, 0.35, 0.28) + 0.35 * smoothstep(-0.2, -0.6, fs);
    let shape = mix(1.0, body, 0.5) * formK * soft * (1.0 - 0.4 * valley) * 0.95;
    //                                                                 
    let dp = hue * sqrt(hue); let deep = dp / max(ltLum(dp), 0.05);
    let hi = mix(hue, vec3f(1), 0.06);
    let hv = normalize(l + v);
    let keepS = reflect_U[12].w; let spr = reflect_U[13].w;
    let full = select(0.0, smoothstep(0.02, 0.12, steadyD) * lit * min(keepS, 1.0), keepS > 0.0);
    var c = vec3f(0); var spec = 0.0;
    if (full < 1.0) {
      //                                                                        
      let crisp = reflect_bell(lean.x, 0.15, 0.05) + 0.6 * reflect_bell(lean.y, 0.18, 0.045) + 0.4 * reflect_bell(lean.x, -0.22, 0.04);
      var s = 0.0;
      if (lit > 0.0) { s = reflect_iso(n, hv, max(dot(n, l), 1e-3), nv, max(a * 0.6, 0.1)); }
      //                                                                                  
      let L1 = lvl * reflect_U[5].y; let L0 = L1 / (1.0 + max(L1 - 0.15, 0.0) * 2.5);
      let col = mix(deep, hue, saturate(0.3 + 0.7 * shape - valley * 0.4));
      spec = (crisp + crest * 0.8) * reflect_U[8].w * mix(0.3, 1.0, farK);
      c = col * (L0 * shape) + hi * (L0 * spec) + hi * (min(max(s - 0.3, 0.0) * K.y * 0.6 * fy * sy, K.z * 0.6) * lit);
      c = reflect_soft(c, K.z);
    }
    //                                                                                                   
    if (full > 0.0) {
      let shv = saturate(sh) * sy;
      //                                                                                                                
      //                                                                                                            
      var g = 1.0; var env0 = Dy;
      REFLECT_ENV
      let dif = min(ay0 * (1.0 - hkG.metal) * nl0 / LT_PI * shv * g, env0);
      let sp0 = max(env0 - dif, 0.0);
      //                                                                                                             
      let hd = hv - n0 * dot(hv, n0); let hl = length(hd);
      let toward = select(kd, hd / max(hl, 1e-4), hl > 0.02);
      let mixd = normalize(mix(kd, toward, 0.65 * smoothstep(0.02, 0.15, hl)) + kd * 1e-3);
      let ln = dot(dev - dr * 0.5, mixd) * 0.85 + lean.x * 0.35 + lean.y * 0.3;
      let silv = saturate(hue.b * 1.6 - 0.6);
      let x = clamp(ln * 6.5, -2.5, 2.5);
      let hot = smoothstep(0.5, 3.0, sp0);
      //                                                                                                                       
      let knee = mix(0.7, 1.2, silv);
      let spc = select(sp0, knee + (sp0 - knee) / (1.0 + (sp0 - knee) * mix(0.75, 0.4, silv)), sp0 > knee);
      let wide = exp2(clamp(x * 1.5 * spr, -2.2 + 0.5 * silv, 1.8 - 0.8 * hot) - 0.2 * spr - 0.35 * hot);
      //                                                                   
      let fa = max(a * 0.7, 0.08);
      let t1 = reflect_iso(n, hv, max(dot(n, l), 1e-3), nv, fa); let t0 = reflect_iso(n0, hv, max(nl0, 1e-3), max(dot(n0, v), 1e-3), fa);
      let brk = clamp(pow((t1 + 0.01) / (t0 + 0.01), 0.6), 0.35, 3.0 - 1.2 * hot);
      let occ = 1.0 - 0.5 * valley;
      // body of the foil: most of the matte share and half the specular, darker in the folds
      let bodyL = (dif * 0.85 + spc * 0.55) * wide * occ * mix(1.0, brk, 0.3);
      //                     
      let glL = spc * 0.5 * mix(wide, brk * mix(1.0, wide, 0.5), 0.6) * occ;
      //                                                              
      let glintF = smoothstep(1.0, 2.2, x) * 0.5;
      let catchL = (glintF + crest * 1.1) * reflect_U[8].w * 0.3 * spr * (0.35 + 0.65 * saturate(env0)) * fy * 1.6 * mix(0.4, 1.0, farK);
      let amb = refI * U1.y * shape;
      let bc = mix(deep, hue, saturate(0.3 + 0.6 * wide - valley * 0.5));
      let hc = mix(hue, vec3f(1), 0.08 + 0.25 * hot);
      var cs = bc * (bodyL + amb) + hc * glL + hi * catchL;
      cs *= reflect_U[5].y / 1.6;
      cs = reflect_soft(cs, max(K.z, mix(3.2, 6.0, silv)));
      c = mix(c, cs, full);
    }
    res = mix(old, c * unit, 1.0 - K.x);
    if (reflect_U[0].w > 0.5) { return select(vec3f(body * 0.25), vec3f(spec * 0.2, shape * 0.3, cr), reflect_U[0].w > 3.5) * unit; }
  } else {
    var T = hkG.anisoDir - n * dot(hkG.anisoDir, n);
    if (dot(T, T) < 1e-5) { T = ltOnb(n)[0]; }
    T = normalize(T); var B = cross(n, T);
    var an = saturate((0.35 + 0.9 * hkG.aniso) * A.x);
    let st = 1.0 + (stv - 0.5) * 2.0 * A.z;
    var cw = 0.0; var bent = 0.0;
    //                                                              
    var wt = 1.0; var blur = 0.0; var bw = 1.0;
    //                                                                                       
    var room = 1.6; var hd = 0.55;
    if (tier == 1u) { wt = 0.9; blur = 0.4; bw = 0.9; room = 1.15; hd = 1.0; } else if (tier == 2u) { wt = 0.55; blur = 1.0; bw = 0.5; room = 1.15; hd = 1.0; } else if (tier == 3u) { wt = 0.3; blur = 1.5; bw = 0.3; room = 1.1; hd = 1.0; }
    else if (tier == 6u) {
      //                                                                                                
      let cv = q8 >> 4u;
      var rad = 4.0;
      if (cv == 15u) { bent = 0.5; } else if (cv > 0u) { rad = 0.25 * exp2((f32(cv) - 1.0) / 1.6); cw = fw / rad; bent = smoothstep(0.0015, 0.006, cw * 1080.0 / ltF.res.y); }
      let big = smoothstep(1.5, 6.0, rad); let huge = smoothstep(10.0, 30.0, rad);
      wt = mix(0.35, mix(1.0, 0.8, big) - 0.3 * huge, bent); blur = mix(1.2, 0.5 * big + 0.5 * huge, bent); bw = mix(0.3, 1.0 - 0.2 * big, bent);
      room = mix(1.1, mix(1.5, 1.15, big), bent); hd = mix(1.0, mix(0.7, 1.0, big), bent);
      if (bent > 0.3 && cv != 15u) { an = saturate(0.8 * A.x); }
    }
    //                                         
    let dark = 1.0 - smoothstep(0.25, 0.5, ay0);
    hd = saturate(mix(hd, 1.0, dark) * hold);
    room = mix(room, 1.05, dark * 0.7);
    //                                                                                                    
    let own = Dy + Iy * U1.y;
    let lv = mix(lvl, clamp(lvl, own * mix(0.8, 0.6, lit), own * room), hd);
    let rr = r * U2.x * (1.25 - 0.5 * stv);
    let x = clamp((rr - 0.08) * 7.0, 0.0, ${PL - 1}.0) + blur + (1.0 - farK) * 1.5;
    var m: vec3f;
    if (cheap || tier >= 2u) { m = reflect_env(P, R, x + 0.5 * an); }
    else {
      let sp = A.y * an * (0.6 + r) * 0.5;
      m = reflect_env(P, R, x - 0.4 * an) * 0.4 + reflect_env(P, reflect(-v, normalize(n + B * sp)), x) * 0.3 + reflect_env(P, reflect(-v, normalize(n - B * sp)), x) * 0.3;
    }
    let my = max(ltLum(m), 1e-3);
    let tint = mix(vec3f(1), m / my, 0.6);
    //                                                  
    var acr = acr0;
    if (an > 0.5 && (tier != 6u || bent > 0.3)) { let c2 = cross(B, back); if (dot(c2, c2) > 0.04) { let c3 = normalize(c2); let sg = dot(c3, acr); acr = normalize(mix(acr, c3 * select(-1.0, 1.0, sg > 0.0), 0.85 * smoothstep(0.1, 0.4, abs(sg))) + acr * 1e-3); acr = normalize(acr - back * dot(acr, back) + acr0 * 1e-3); } }
    let s0 = dot(n, acr) - dot(drift, acr) * 1.5 + (stv - 0.5) * 0.06 * an;
    let prof = reflect_profile(s0, 0.01 + a * 0.15 + blur * 0.05 + min(cw * 1.5, 0.3) + (1.0 - farK) * 0.1);
    let envc = clamp(pow(my, reflect_U[6].w), 0.1, 6.0);
    var con = mix(envc, prof * (0.65 + 0.35 * min(envc, 3.0)), saturate(0.8 * bw * reflect_U[7].x));
    //                                                                                               
    con = mix(con, mix(1.0, clamp(con * 1.15, 0.3, 3.0), 0.75), hd) * U1.x;
    con *= mix(1.0, st, 0.3 + 0.7 * saturate(con - 0.5));
    let e4 = 1.0 - nv; let fr = e4 * e4 * e4 * e4;
    let col = mix(hue, vec3f(1), 0.25 * fr + 0.2 * saturate((con - 2.0) * 0.5)) * tint;
    let occ = mix(mix(0.6, 1.0, saturate(so)), 1.0, hd);
    var c = col * (lv * con * occ);
    if (lit > 0.0) {
      let ax = max(a * mix(0.8, 0.3, an), 0.04); let ay = min(a * mix(0.8, 2.4, an) * (1.25 - 0.5 * stv), 0.8);
      let s = reflect_ggx(n, T, B, v, l, ax, ay) * st;
      if (s > 0.15) {
        let Fr = ltFres(f0, max(dot(normalize(l + v), v), 0.0));
        c += reflect_soft(Fr * (s - 0.15) * K.y * sun / unit, K.z) * lit * mix(1.0, 0.6, hd);
      }
    }
    c = max(c, col * (Dy * 0.5));
    c = reflect_soft(c, max(U2.z, Dy * 1.2));
    res = mix(old, c * unit, saturate((1.0 - K.x) * wt * kk) * mix(0.6, 1.0, farK) * fade);
    if (reflect_U[0].w > 0.5) { return select(m * 0.25, vec3f(con * 0.2, lit * 0.5, lv * 2.0), reflect_U[0].w > 3.5) * unit; }
  }
  return mix(old, res + glint, wgt);
}
`;
const LOW = /* wgsl */ `
//                                                                                              
//                                                          
//                                                                                               
fn reflect_lprof(s: f32, w: f32) -> f32 {
  let kw = 0.1 + w; let e = (s - 0.36) / kw; let f = (s + 0.88) / (0.06 + w);
  let fill = 0.75 * saturate((-0.15 + w - s) / (0.1 + 2.0 * w)) * (0.55 + 0.45 * saturate((s + 0.9) * 1.667));
  let sh = 0.5 * saturate((s - 0.14 + w) / (0.08 + 2.0 * w)) * saturate((0.95 - s) * 2.5);
  return 0.06 + fill + sh + 6.0 * exp(-e * e) * (0.1 / (0.1 + w * 0.6)) + 1.8 * exp(-f * f) * (0.06 / (0.06 + w * 0.6));
}
//                        
fn reflect_lpow(x: f32, e: f32) -> f32 { let r = sqrt(x); return select(mix(1.0, r, e * 2.0), mix(r, x, e * 2.0 - 1.0), e > 0.5); }

fn reflect_all(D: vec3f, I: vec3f, E: vec3f, ao: f32, sh: f32) -> vec3f {
  let old = D + I;
  let wgt = reflect_w; if (wgt <= 0.0) { return old; }
  let tier = reflect_tier; let q8 = reflect_p & 255u;
  let L0 = reflect_U[20]; let L1 = reflect_U[21]; let L2 = reflect_U[22];
  let Dy = ltLum(D) * L0.w; let Iy = ltLum(I) * L0.w; let oy = Dy + Iy;
  let n = hkG.n; let v = hkG.V; let acr0 = L0.xyz;
  let drift = dot(v - reflect_U[10].xyz, acr0);
  if (reflect_p >= 1792u) {
    let sw = f32(q8) / 127.5 - 1.0;
    let m = (0.1 * reflect_bell(dot(hkG.anisoDir, acr0) - drift, 0.35, 0.6) - 0.05 + 0.14 * sw * (1.0 + clamp(drift * 6.0, -0.5, 0.5))) * reflect_gs.y * 2.0;
    return old * (1.0 + wgt * m / (1.0 + max(oy - 1.0, 0.0) * step(0.0, m)));
  }
  let foil = tier == 4u; let gloss = tier == 5u;
  let fade = select(mix(1.0, saturate((oy - 0.012) / 0.018), L1.w), 1.0, foil || gloss);
  if (fade <= 0.0) { return old; }
  let U1 = reflect_U[1]; let U2 = reflect_U[2]; let K = reflect_U[4];
  let l = ltU.sun.xyz; let stv = reflect_gs.y;
  let n0 = select(n, hkG.anisoDir, foil);
  let nl0 = max(dot(n0, l), 0.0); let nl = max(dot(n, l), 0.0);
  let lit = saturate(sh) * saturate(max(nl0, nl) * 8.0);
  let r = clamp(hkG.rough, 0.12, 1.0); let a = r * r;
  let nv = clamp(dot(n, v), 0.02, 1.0);
  let e2 = (1.0 - nv) * (1.0 - nv); let fr = e2 * e2;
  let an = saturate((0.35 + 0.9 * hkG.aniso) * reflect_U[3].x);
  //                                             
  var wt = 1.0; var blur = 0.0; var bw = 1.0; var room = 1.6; var hd = 0.55; var bent = 1.0;
  var kk = f32(q8) / 127.5;
  if (tier == 1u) { wt = 0.9; blur = 0.4; bw = 0.9; room = 1.15; hd = 1.0; }
  else if (tier == 2u) { wt = 0.55; blur = 1.0; bw = 0.5; room = 1.15; hd = 1.0; }
  else if (tier == 3u) { wt = 0.3; blur = 1.5; bw = 0.3; room = 1.1; hd = 1.0; }
  else if (tier == 6u) {
    let cv = q8 >> 4u; kk = f32(q8 & 15u) / 7.5;
    //                                                   
    let c = f32(cv); let big = saturate((c - 5.0) / 3.3); let huge = saturate((c - 9.5) / 2.5);
    bent = select(select(1.0, 0.5, cv == 15u), 0.0, cv == 0u);
    let bg = select(big, 0.7, cv == 15u); let hg = select(huge, 0.0, cv == 15u);
    wt = mix(0.35, 1.0 - 0.2 * bg - 0.3 * hg, bent); blur = mix(1.2, 0.5 * bg + 0.5 * hg, bent); bw = mix(0.3, 1.0 - 0.2 * bg, bent);
    room = mix(1.1, 1.5 - 0.35 * bg, bent); hd = mix(1.0, 0.7 + 0.3 * bg, bent);
  }
  let lod = select(select(clamp((r * U2.x * (1.25 - 0.5 * stv) - 0.08) * 7.0, 0.0, ${PL - 1}.0) + blur + 0.5 * an, 1.2 + r * 1.5, foil), 0.8 + r * 1.4 + (0.5 - stv), gloss);
  let m = textureSampleLevel(reflect_T, reflect_Smp, ltOct(reflect(-v, n)), i32(reflect_U[5].w), clamp(lod, 0.0, ${PL - 1}.0));
  let envc = m.a;
  let k = clamp(reflect_lpow(max(ltLum(E) * U2.w, 1e-3), U1.w), 0.4, 1.8);
  var res: vec3f;
  if (gloss) {
    kk *= reflect_U[7].y;
    let con = clamp(mix(envc, reflect_lprof(dot(n, acr0) - drift * 1.2, 0.08), 0.5), 0.1, 5.0) * (0.8 + 0.4 * stv);
    var lvl = (U1.z * 2.5 * k + L1.y * 0.5 * lit) * mix(0.4, 1.0, ao);
    lvl = mix(lvl, min(lvl, 0.1 * oy + 0.004), L1.w);
    let add_ = reflect_soft(m.rgb * (con * (0.08 + 0.6 * fr) * lvl * 2.5), U2.z * 0.5);
    res = old * mix(1.0, 0.85 + 0.15 * saturate(con), min(kk, 1.0)) + add_ * (reflect_U[0].y * kk);
  } else {
    let alb = hkG.albedo; let ay0 = max(ltLum(alb), 0.03);
    var fy = min(ay0 * clamp(reflect_lpow(0.6 / ay0, U2.y), 0.8, 2.4), 1.0);
    var hue = alb / ay0;
    let gold = foil && alb.r > alb.b * 1.8;
    if (gold) { hue = mix(hue, reflect_U[23].rgb, 0.85); fy = mix(fy, reflect_U[23].w * clamp(ay0 / 0.45, 0.7, 1.1), 0.85); }
    let steadyD = fy * L1.y * (0.6 + 0.8 * nl0);
    let steadyI = fy * U1.z * k * mix(0.35, 1.0, ao);
    let refD = steadyD * reflect_lpow(clamp(Dy / max(steadyD, 1e-5), 0.08, 20.0), L1.z);
    let refI = steadyI * reflect_lpow(clamp(Iy / max(steadyI, 1e-6), 0.08, 20.0), L1.z) * U1.y;
    let lvl = refI + mix(Dy, refD, lit);
    let hv = normalize(l + v);
    let nh = max(dot(n, hv), 0.0);
    var c: vec3f; var amt = 1.0 - K.x;
    if (foil) {
      let dev = n - n0;
      var kd = reflect_U[11].xyz - n0 * dot(reflect_U[11].xyz, n0); kd = normalize(kd + acr0 * 0.02);
      let kc = cross(n0, kd);
      let dr0 = (v - reflect_U[10].xyz) * reflect_U[9].w; let dr = dr0 * inverseSqrt(1.0 + dot(dr0, dr0) * 156.25);
      let dv = dev - dr;
      let lx = dot(dv, kd); let ly = dot(dv, kc + kd * 0.45) * 0.9;
      let soft = exp2(clamp(lx * 3.4 + ly * 1.3, -1.5, 1.2));
      let cr = f32(q8) / 255.0;
      let body = clamp(0.25 + 0.75 * envc, 0.4, 2.2);
      let crest = cr * cr * (0.25 + 0.75 * saturate(0.5 + ly * 3.0 + (body - 1.0) * 0.4));
      let fs = dot(n0, acr0) - drift + lx * 0.8;
      let shape = (0.5 + 0.5 * body) * (0.5 + 1.4 * reflect_bell(fs, 0.35, 0.28) + 0.35 * saturate((-0.2 - fs) * 2.5)) * soft * (1.0 - 0.4 * stv) * 0.95;
      let dp = hue * sqrt(hue); let deep = dp / max(ltLum(dp), 0.05);
      let hi = mix(hue, vec3f(1), 0.06);
      let crestK = reflect_U[8].w;
      let full = saturate((steadyD - 0.02) * 10.0) * lit * min(reflect_U[12].w, 1.0);
      //                                     
      let L3 = lvl * reflect_U[5].y; let Lb = L3 / (1.0 + max(L3 - 0.15, 0.0) * 2.5);
      let crisp = reflect_bell(lx, 0.15, 0.05) + 0.6 * reflect_bell(ly, 0.18, 0.045);
      c = reflect_soft(mix(deep, hue, saturate(0.3 + 0.7 * shape - stv * 0.4)) * (Lb * shape) + hi * (Lb * (crisp + crest * 0.8) * crestK), K.z);
      if (full > 0.0) {
        let spr = reflect_U[13].w;
        let dif = min(ay0 * (1.0 - hkG.metal) * nl0 * 0.318 * saturate(sh) * L1.x, Dy);
        let sp0 = max(Dy - dif, 0.0);
        let hdir = hv - n0 * dot(hv, n0); let hl = length(hdir);
        let ln = mix(dot(dev - dr * 0.5, kd), dot(dev - dr * 0.5, hdir) / max(hl, 0.05), 0.65 * saturate((hl - 0.02) * 7.7)) * 0.85 + lx * 0.35 + ly * 0.3;
        let silv = saturate(hue.b * 1.6 - 0.6);
        let x = clamp(ln * 6.5, -2.5, 2.5);
        let hot = saturate((sp0 - 0.5) * 0.4);
        let knee = mix(0.7, 1.2, silv); let ov = max(sp0 - knee, 0.0);
        let spc = min(sp0, knee) + ov / (1.0 + ov * mix(0.75, 0.4, silv));
        let wide = exp2(clamp(x * 1.5 * spr, -2.2 + 0.5 * silv, 1.8 - 0.8 * hot) - 0.2 * spr - 0.35 * hot);
        let fa = max(a * 0.7, 0.08); let f2 = fa * fa; let nh0 = max(dot(n0, hv), 0.0);
        let d1 = nh * nh * (f2 - 1.0) + 1.0; let d0 = nh0 * nh0 * (f2 - 1.0) + 1.0;
        let brk = clamp(d0 / d1 * sqrt(d0 / d1) * 0.8 + 0.2, 0.35, 3.0 - 1.2 * hot);
        let occ = 1.0 - 0.5 * stv;
        let bodyL = (dif * 0.85 + spc * 0.55) * wide * occ * mix(1.0, brk, 0.3);
        let glL = spc * 0.5 * mix(wide, brk * mix(1.0, wide, 0.5), 0.6) * occ;
        let catchL = (saturate((x - 1.0) * 0.833) * 0.5 + crest * 1.1) * crestK * 0.48 * spr * (0.35 + 0.65 * saturate(Dy)) * fy;
        var cs = mix(deep, hue, saturate(0.3 + 0.6 * wide - stv * 0.5)) * (bodyL + refI * shape) + mix(hue, vec3f(1), 0.08 + 0.25 * hot) * glL + hi * catchL;
        cs = reflect_soft(cs * (reflect_U[5].y * 0.625), max(K.z, mix(3.2, 6.0, silv)));
        c = mix(c, cs, full);
      }
    } else {
      let dark = saturate((0.5 - ay0) * 4.0);
      hd = saturate(mix(hd, 1.0, dark) * L1.w); room = mix(room, 1.05, dark * 0.7);
      let own = Dy + Iy * U1.y;
      let lv = mix(lvl, clamp(lvl, own * mix(0.8, 0.6, lit), own * room), hd);
      let T = normalize(hkG.anisoDir - n * dot(hkG.anisoDir, n) + vec3f(1e-4, 2e-4, 3e-4)); let B = cross(n, T);
      let an2 = select(an, saturate(0.8 * reflect_U[3].x), tier == 6u && bent > 0.9);
      var s0 = dot(n, acr0) - drift * 1.5;
      let c2 = cross(B, reflect_U[10].xyz); let c2l = dot(c2, c2);
      if (an2 > 0.5 && bent > 0.3 && c2l > 0.04) {
        let c3 = c2 * inverseSqrt(c2l); let sg = dot(c3, acr0);
        let acr = normalize(mix(acr0, c3 * sign(sg), 0.85 * saturate((abs(sg) - 0.1) * 3.33)) + acr0 * 1e-3);
        s0 = dot(n, acr) - dot(v - reflect_U[10].xyz, acr) * 1.5;
      }
      let st = 1.0 + (stv - 0.5) * 2.0 * reflect_U[3].z;
      let prof = reflect_lprof(s0 + (stv - 0.5) * 0.06 * an2, 0.01 + a * 0.15 + blur * 0.05);
      var con = mix(envc, prof * (0.65 + 0.35 * min(envc, 3.0)), saturate(0.8 * bw * reflect_U[7].x));
      con = mix(con, mix(1.0, clamp(con * 1.15, 0.3, 3.0), 0.75), hd) * U1.x;
      con *= mix(1.0, st, 0.3 + 0.7 * saturate(con - 0.5));
      let col = mix(hue, vec3f(1), 0.25 * fr + 0.2 * saturate((con - 2.0) * 0.5)) * mix(vec3f(1), m.rgb, 0.6);
      c = col * (lv * con * mix(mix(0.6, 1.0, ao), 1.0, hd));
      if (lit > 0.0) {
        let ax = max(a * mix(0.8, 0.3, an2), 0.04); let ay = min(a * mix(0.8, 2.4, an2) * (1.25 - 0.5 * stv), 0.8);
        let ta = dot(T, hv) / ax; let tb = dot(B, hv) / ay; let dd = ta * ta + tb * tb + nh * nh;
        let s = 0.159 * nl / (ax * ay * dd * dd * (mix(2.0 * nl * nv, nl + nv, a) + 1e-4)) * st;
        c += reflect_soft(hue * fy * L2.rgb * (max(s - 0.15, 0.0) * K.y * L1.x), K.z) * lit * mix(1.0, 0.6, hd);
      }
      c = reflect_soft(max(c, col * (Dy * 0.5)), max(U2.z, Dy * 1.2));
      amt = saturate(amt * wt * kk) * fade;
    }
    res = mix(old, c * reflect_U[0].y, amt);
  }
  return mix(old, res, wgt);
}
`;
const ENTRIES = [
  { binding: 40, visibility: 4, buffer: {} },
  { binding: 41, visibility: 4, texture: { viewDimension: '2d-array' } },
  { binding: 42, visibility: 4, sampler: {} },
];
/* 
                                                                                                                                    
                                                                                                                                 
 */

function reflectEdits(src, mode0, dbg) {
  const late = mode0.endsWith('+'),
    mode = late ? mode0.slice(0, -1) : mode0;
  const b = 'fn hkBegin(px: vec2i) {',
    i = /col \+= hkIndirect\(Ei, env, ao\)[^;{}]*;/.exec(src)?.[0];
  if (!i || !src.includes(b)) return null;
  const begin = `${b} reflect_hkBegin0(px); reflect_begin(px); }`;
  const at = src.indexOf('fn g_load('),
    gl = at < 0 ? '' : src.slice(at, src.indexOf('\n}', at));
  const clean =
    LOAD.every(([x]) => gl.includes(x)) &&
    gl.indexOf(LOAD[0][0]) < gl.indexOf(LOAD[1][0]) &&
    /var gt_source\b/.test(src) &&
    /var gt_lobes\b/.test(src);
  const load = clean ? LOAD : [],
    defer = late && clean;
  const pre =
    HEAD +
    (defer
      ? READ.replace('fn reflect_begin(px: vec2i) {', 'fn reflect_begin(px: vec2i) {}\nfn reflect_late(px: vec2i) {')
      : clean
        ? READ
        : READ0) +
    COMMON;
  const go = defer ? 'reflect_late(px); ' : '';
  if (mode === 'idle') return { b, i, begin, load, call: i, tail: HEAD + (clean ? IDLE : IDLE0) };
  if (mode === 'low')
    return {
      b,
      i,
      begin,
      load,
      call: `let reflect_d = col; ${i} ${go}if (reflect_w > 0.0) { reflect_take(px); col = reflect_all(reflect_d, max(col - reflect_d, vec3f(0)), Ei, ao, sh); }`,
      tail: pre + LOW,
    };
  const lean = mode === 'lean';
  const call =
    `let reflect_d = col; ${i} ${go}if (reflect_tier < 7u${dbg ? ' || reflect_U[0].w > 0.5' : ''}) { reflect_take(px); col = reflect_all(reflect_d, max(col - reflect_d, vec3f(0)), Ei, ao, wp, sh, select(1.0, Rc.w, clean), sc, fw);` +
    (dbg
      ? `
  if (reflect_U[0].w > 0.5) { let dm = i32(reflect_U[0].w); let t = reflect_tier; let rw = reflect_w; if (dm == 1 || dm == 4) { if (rw <= 0.0) { col = vec3f(0); } } else if (dm == 2) { col = vec3f(select(0.0, 0.6, t == 0u || t == 6u) + select(0.0, 0.5, t == 1u), select(0.0, 0.6, t == 4u) + select(0.0, 0.5, t == 1u) + select(0.0, 0.2, t == 2u), select(0.0, 0.6, t == 5u) + select(0.0, 0.3, t == 3u) + reflect_gs.x * 3.0) * rw * reflect_U[0].y; } else if (dm == 3) { col = vec3f(reflect_gs.y, f32(reflect_p & 255u) / 255.0, select(0.0, f32((reflect_p >> 4u) & 15u) / 15.0, t == 6u)) * 0.4 * rw * reflect_U[0].y; } } }
  `
      : ' }');
  const direct = /fn hkDirect\(/.test(src)
    ? 'hkDirect(nn, v, l, rr * rr, 0.0047)'
    : 'hkG.albedo * reflect_iso(nn, normalize(l + v), nl, max(dot(nn, v), 1e-3), max(rr * rr, 0.05))';
  const rake = /fn ltK\(/.test(src)
    ? 'mix(1.0, min(inverseSqrt(max(nl, 0.1)), 1.8), ltK(2).z * smoothstep(0.0, 0.12, nl))'
    : '1.0';
  const env = lean
    ? 'g = 1.0; env0 = Dy;'
    : `let e0 = reflect_sun(n0, v, l, 0.12) * shv; let e1 = reflect_sun(hkG.n, v, l, 0.0) * shv;
      g = clamp((Dy + 0.03) / (e1 + 0.03), 0.25, 4.0);
      env0 = mix(Dy, min(e0 * g, Dy * 2.5 + 0.25), 0.6);`;
  let body = code(lean).replace('REFLECT_DIRECT', direct).replace('REFLECT_RAKE', rake).replace('REFLECT_ENV', env);
  if (!dbg) body = body.replace(/ *if \(reflect_U\[0\]\.w > 0\.5\) \{ return [^\n]*\n/g, '');
  return { b, i, begin, load, call, tail: pre + body };
}

const shared = (fin, E) => /\breflect_(w|tier)\b/.test(fin.replace(E.tail, '').replace(E.call, ''));
const applyEdits = (src, E) =>
  E.load
    .reduce((s, [x, y]) => s.replace(x, () => y), src)
    .replace(E.b, () => 'fn reflect_hkBegin0(px: vec2i) {')
    .replace(E.i, () => E.call) +
  `\n${E.begin}\n` +
  E.tail;
function swapEdits(fin, A, B) {
  if (!fin.includes(A.tail) || !fin.includes(A.call)) return null;
  return fin.replace(A.tail, () => B.tail).replace(A.call, () => B.call);
}
export function reflectShade(src, mode = 'full', dbg = true) {
  if (src.includes('fn reflect_begin')) return src;
  const E = reflectEdits(src, mode === true ? 'low' : mode || 'full', dbg);
  if (!E) {
    console.warn('reflect: lighting hooks not found');
    return src;
  }
  return applyEdits(src, E);
}
/*                                                                                  */
export const modeOf = (k) => (!(k.strength > 0) ? 'idle' : k.cheap && !(k.debug > 0) ? 'low' : 'full');

let WATCH = null;
function watch(fn) {
  const P = globalThis.GPUDevice?.prototype;
  if (!P) return;
  if (!P.createShaderModule.reflectWatch) {
    const make = P.createShaderModule;
    const w = function (d) {
      if (WATCH && typeof d?.code === 'string' && d.code.includes('fn reflect_begin(')) WATCH(d.code);
      return make.call(this, d);
    };
    w.reflectWatch = true;
    w.reflectLate = make.reflectLate;
    P.createShaderModule = w;
  }
  WATCH = fn;
}

try {
  watch(null);
} catch {}

function passes(make, own) {
  if (make.reflectLate) return !!make.reflectThrough;
  const t = Function.prototype.toString.call(make);
  if (/\[native code\]/.test(t)) return true;
  return own && /^\(d\) => \{\s*const m = orig\.createShaderModule\(d\);/.test(t);
}
export { passes };
/*                                                                                        */
export function reflectAttach(device, host, nShots) {
  host.shadeEntries = [...host.shadeEntries.filter((e) => e.binding < 40 || e.binding > 49), ...ENTRIES];
  const layers = Math.min(256, Math.max(2, Math.max(1, nShots) * MAXP));
  const ub = device.createBuffer({ size: NU * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const tex = device.createTexture({
    size: [PN, PN, layers],
    mipLevelCount: PL,
    format: 'rgba16float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const sb = host.shadeBind,
    view = tex.createView({ dimension: '2d-array' });
  host.shadeBind = (g, s) => [...sb(g, s), [40, ub], [41, view], [42, smp]];
  const has = (n) => Object.prototype.hasOwnProperty.call(device, n);
  const make = device.createShaderModule,
    own = has('createShaderModule');
  const build = device.createComputePipelineAsync,
    ownB = has('createComputePipelineAsync');
  const H = {
    device,
    ub,
    tex,
    layers,
    patched: false,
    done: false,
    U: new Float32Array(NU * 4),
    frame() {},
    dispose() {
      ub.destroy();
      tex.destroy();
    },
  };
  let plan = { modes: ['full'], dbg: true, sure: false };
  try {
    plan = globalThis.__reflect?.plan?.(nShots) || plan;
  } catch {}
  const main = !plan.sure || plan.modes.includes('full') ? 'full' : plan.modes.includes('low') ? 'low' : 'idle';
  H.main = main;
  H.dbg = plan.dbg;
  const mods = new WeakMap();
  const variant = (K, mode) =>
    (K.v[mode] ||= (async () => {
      const E = reflectEdits(K.src, mode !== 'idle' && K.alone ? mode + '+' : mode, H.dbg);
      if (!E) return null;
      let mod;
      const fin = K.fin && swapEdits(K.fin, K.E, E);
      if (fin) mod = GPUDevice.prototype.createShaderModule.call(device, { code: fin });
      else if (!H.done) mod = make.call(device, { ...K.d, code: applyEdits(K.src, E) });
      else return null;
      return await K.build({ ...K.q, compute: { ...K.q.compute, module: mod } });
    })().catch((e) => {
      console.warn(`reflect: ${mode} kernel: ${e.message}`);
      return null;
    }));
  const wrapped = function (d) {
    if (!H.done && d && d.label === 'shade_' && typeof d.code === 'string' && !d.code.includes('fn reflect_begin')) {
      const E = reflectEdits(d.code, main, H.dbg);
      H.patched = !!E;
      if (!E) {
        console.warn('reflect: lighting hooks not found');
        return make.call(this, d);
      }
      const K = { src: d.code, d, E, fin: null, v: {} };
      const through = passes(make, own) && !globalThis.__transitLook && !/\breflect_(w|tier)\b/.test(d.code);
      let E1 = E;
      if (through) {
        K.alone = true;
        if (main !== 'idle') E1 = K.E = reflectEdits(d.code, main + '+', H.dbg);
      } else
        watch((c) => {
          K.fin ||= c;
        });
      let mod;
      try {
        mod = make.call(this, { ...d, code: applyEdits(d.code, E1) });
      } finally {
        WATCH = null;
      }
      mods.set(mod, K);
      return mod;
    }
    return make.call(this, d);
  };
  const built = function (q) {
    const K = !H.done && q?.compute && mods.get(q.compute.module);
    if (K && K.fin && !K.alone && q.layout && q.layout !== 'auto' && !shared(K.fin, K.E)) {
      K.alone = true;
      const E = main !== 'idle' && reflectEdits(K.src, main + '+', H.dbg),
        fin = E && swapEdits(K.fin, K.E, E);
      if (fin && fin !== K.fin) {
        q = {
          ...q,
          compute: { ...q.compute, module: GPUDevice.prototype.createShaderModule.call(device, { code: fin }) },
        };
        K.fin = fin;
        K.E = E;
      }
    }
    const r = build.call(this, q);
    if (!K || !q.layout || q.layout === 'auto') return r;
    K.q = q;
    K.build = (x) => build.call(device, x);
    K.variant = (mode) => variant(K, mode);
    H.K = K;
    K.pipe = r.then(
      (p) => p,
      () => null,
    );
    for (const m of plan.modes) if (m !== main) variant(K, m);
    return r;
  };
  device.createShaderModule = wrapped;
  device.createComputePipelineAsync = built;
  H.unhook = () => {
    H.done = true;
    if (device.createShaderModule === wrapped) {
      if (own) device.createShaderModule = make;
      else delete device.createShaderModule;
    }
    if (device.createComputePipelineAsync === built) {
      if (ownB) device.createComputePipelineAsync = build;
      else delete device.createComputePipelineAsync;
    }
  };
  H.setup = async (o) => {
    H.unhook();
    try {
      return await reflectSetup(H, o);
    } catch (e) {
      console.warn('reflect: ' + e.message);
    }
  };
  return H;
}
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
async function reflectSetup(H, { ctx, core, shots, shotLook, sunOf }) {
  if (!core.reflectX || !H.patched) return;
  const t0 = performance.now(),
    { device } = H;
  const K = H.K,
    pipes = {},
    base = K && (await K.pipe);
  const want = (s) => {
    const k = reflectFor(ctx.config, s.shot);
    return s.info.camera ? modeOf(k) : 'idle';
  };
  const canSwap = !!base && typeof core.pass === 'function';
  if (canSwap)
    await Promise.all(
      [...new Set(shots.map(want))]
        .filter((m) => m !== H.main)
        .map(async (m) => {
          const p = await K.variant(m);
          if (p) pipes[m] = p;
        }),
    );
  const runs = (m) => (m === H.main || pipes[m] ? m : H.main);
  if (canSwap && Object.keys(pipes).length) {
    const pass = core.pass;
    core.pass = function (enc, p, g, w, h, g1) {
      return pass.call(this, enc, p === base && H.now ? H.now : p, g, w, h, g1);
    };
  }
  const api0 = { kernels: [H.main, ...Object.keys(pipes)] };
  if (!shots.some((s) => runs(want(s)) !== 'idle' && want(s) !== 'idle')) return api0;
  const B = await createBaker(device, core);
  let layer = 0;
  const info = [];
  for (const s of shots) {
    const k = reflectFor(ctx.config, s.shot),
      cam = s.info.camera;
    const mode = runs(want(s));
    if (!(k.strength > 0) || !cam || mode === 'idle') continue;
    const low = mode === 'low';
    let own = {};
    try {
      own = shotLook(s) || {};
    } catch {}
    const look = { ...core.look, ...own };
    const sunC = sunOf(s).map((v) => v * (look.sunGain ?? 1));
    const count = Math.max(1, Math.min(MAXP, H.layers - layer));
    if (layer >= H.layers) break;
    const { P, span } = await placeProbes(B, s, low ? 1 : Math.min(k.probes, count));
    const reach = Math.min(6000, Math.max(600, span * 20)),
      raws = [];
    for (const p of P) raws.push(await B.bake(s.sun, p.c, reach, span * 0.05, sunC, look.ind ?? 1));
    const back = norm(cam.position.map((v, i) => v - cam.target[i]));
    const { out, stats, frame } = shapeProbes(raws, k, span, reach, back, s.dir, cam.up || [0, 1, 0], low);
    const ref = Math.max(0.01, (s.field?.mean || 0.1) * (look.ind ?? 1));
    let seen = 0;
    try {
      const m = Array.from(await core.meter(s.sun, cam))
        .filter((v) => v > 1e-5)
        .sort((a, b) => a - b);
      if (m.length > 8) seen = m[Math.floor(m.length * 0.8)] / Math.max(lum(sunOf(s)) / 6, 1e-3);
    } catch {}
    const trim = seen > 0 ? Math.min(1.1, Math.max(0.8, Math.pow(seen / 0.4, 0.25))) : 1;
    const wide = !s.close;
    const kk = {
      ...k,
      est: k.est * trim,
      shadeAbs: k.shadeAbs * trim * (wide ? 0.7 : 1),
      abs: wide ? k.abs * 0.6 : k.abs,
    };
    const key = norm(frame.up.map((v, i) => v * 0.8 + frame.side[i] * 0.6 + s.dir[i] * 0.5));
    const kb = key[0] * back[0] + key[1] * back[1] + key[2] * back[2],
      acr = norm(key.map((v, i) => v - back[i] * kb + frame.up[i] * 1e-3));
    s.reflect = { k: kk, k0: { ...kk }, P, span, layer, sunC, frame, back, key, acr, ref, mode };
    for (const L of out) {
      L.forEach((h, j) => {
        const m = PN >> j;
        device.queue.writeTexture({ texture: H.tex, mipLevel: j, origin: [0, 0, layer] }, h, { bytesPerRow: m * 8 }, [
          m,
          m,
          1,
        ]);
      });
      layer++;
    }
    info.push({ id: s.shot.id, span, n: P.length, cover: stats.cover, ref, seen, trim, wide, mode });
  }
  let last = null,
    lastEx = 0;
  H.frame = (s, ex) => {
    if (last === s && lastEx === ex) return;
    last = s;
    lastEx = ex;
    const R = s.reflect,
      U = H.U;
    U.fill(0);
    H.now = pipes[R ? R.mode : 'idle'] || null;
    if (R) {
      const k = R.k,
        up = Math.max(k.strength, 1);
      U.set([
        Math.min(k.strength, 1),
        6 / Math.max(ex || 5, 0.1),
        R.P.length,
        k.debug,
        k.level * up,
        k.shade,
        k.shadeAbs,
        k.follow,
        k.sharp,
        k.lift,
        k.cap,
        1 / R.ref,
        k.aniso,
        k.stretch,
        k.streak,
        k.tilt,
        k.keep,
        k.lobe * up,
        k.lobeCap,
        R.span,
        k.foil * Math.min(1, k.families?.foil ?? 1),
        k.foilGain,
        k.glintGain * k.glint * up,
        R.layer,
        ...R.sunC,
        k.shape,
        k.band,
        k.gloss,
        k.est,
        k.abs,
        ...R.frame.up,
        k.crest,
        ...R.frame.side,
        k.travel,
        ...R.back,
        k.cheap ? 1 : 0,
        ...R.key,
        R.span / 540,
      ]);
      R.P.forEach((p, i) => U.set([...p.c, 0, ...p.at, 0], 48 + i * 8));
      U[51] = k.sunKeep;
      U[55] = k.spread;
      U[59] = Math.max(0, k.hold);
      U[63] = R.acr[0];
      U[67] = R.acr[1];
      U[71] = R.acr[2];
      const unit = U[1],
        sy = Math.max(lum(R.sunC) / unit, 1e-3),
        kap = [0.98, 0.64, 0.17].map((c) => 0.95 * Math.pow(c, 1.4 / 0.93)),
        ky = lum(kap);
      U.set(
        [
          ...R.acr,
          1 / unit,
          sy,
          sy * k.est,
          Math.min(1, Math.max(0, 1 - k.abs)),
          Math.min(1, Math.max(0, k.hold)),
          ...R.sunC.map((c) => c / Math.max(lum(R.sunC), 1e-4)),
          k.keep,
          ...kap.map((c) => c / ky),
          ky,
        ],
        80,
      );
    }
    device.queue.writeBuffer(H.ub, 0, U);
  };
  const api = {
    ...api0,
    info,
    ms: performance.now() - t0,
    reset() {
      for (const s of shots) if (s.reflect) Object.assign(s.reflect.k, s.reflect.k0);
      last = null;
    },
    set(o) {
      for (const s of shots) if (s.reflect) Object.assign(s.reflect.k, o);
      last = null;
    },
  };
  globalThis.__reflectApi = api;
  return api;
}
