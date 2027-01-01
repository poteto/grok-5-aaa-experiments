//
import { finishIndex } from './api.js';

const IFACE = `struct MkIn {
pos: vec3f,
finish: u32,
ng: vec3f,
seed: f32,
dpx: vec3f,
edge: f32,
dpy: vec3f,
ao: f32,
tangent: vec3f,
age: f32,
btan: vec3f,
contact: f32,
uv: vec2f,
ext: vec2f,
duvx: vec2f,
duvy: vec2f,
tint: vec3f,
flags: u32,
heat: f32,
deposit: f32,
soot: f32,
slag: f32,
uvExp: vec3f,
uvDose: f32,
ram: vec3f,
ramDose: f32,
};
struct MkSurf {
albedo: vec3f,
rough: f32,
n: vec3f,
metal: f32,
anisoDir: vec3f,
aniso: f32,
height: f32,
cavity: f32,
coat: f32,
coatRough: f32,
sheen: f32,
f0: f32,
emit: f32,
};
fn mk_default_in(pos: vec3f, ng: vec3f, foot: f32, finish: u32) -> MkIn {
var i: MkIn;
i.pos = pos; i.ng = ng; i.finish = finish; i.seed = 0.5;
let a = select(vec3f(0.0,1.0,0.0), vec3f(1.0,0.0,0.0), abs(ng.y) > 0.9);
i.tangent = normalize(cross(a, ng)); i.btan = cross(ng, i.tangent);
i.dpx = i.tangent * foot; i.dpy = i.btan * foot;
i.duvx = vec2f(foot, 0.0); i.duvy = vec2f(0.0, foot);
i.edge = 100.0; i.ao = 1.0; i.age = 0.4; i.tint = vec3f(1.0);
i.flags = 1u; i.uvDose = 1.0; i.ramDose = 0.5;
return i;
}
fn mk_default_surf(ng: vec3f) -> MkSurf {
var s: MkSurf;
s.albedo = vec3f(0.5); s.rough = 0.5; s.n = ng; s.cavity = 1.0; s.coatRough = 0.1; s.f0 = 0.04;
let a = select(vec3f(0.0,1.0,0.0), vec3f(1.0,0.0,0.0), abs(ng.y) > 0.9);
s.anisoDir = normalize(cross(a, ng));
return s;
}
fn mk_cause(p: vec3f, n: vec3f, cpos: vec3f, radius: f32, strength: f32, dir: vec3f, cone: f32) -> f32 {
let d = p - cpos; let r = length(d); if (r >= radius) { return 0.0; }
let w = d / max(r, 1e-4); let x = r / radius;
var f = (1.0 - x) * (1.0 - x) * (1.0 + 2.0 * x); f = f * f / (0.25 + x * x) * 0.25;
let facing = clamp(dot(n, -w) * 0.8 + 0.35, 0.0, 1.0);
var c = 1.0;
if (dot(dir, dir) > 0.5) { let th = acos(clamp(dot(w, dir), -1.0, 1.0)); c = exp(-(th * th) / max(cone * cone, 1e-4)); }
return strength * min(f, 1.5) * facing * c;
}
//                                                                                                                        
struct MkExtra { role: u32, emit: vec3f, kelvin: f32, state: f32, instanceSeed: f32, part: u32, time: f32, moving: f32,
  inst: u32,            // scene instance index + 1 (meshes) or moving relief body + 1; 0 none
  grains: u32,          //                     
  level: u32,           //                                                                                     
  palette: u32,         //                    
  paletteColor: vec3f, paletteRough: f32, paletteMetal: f32,
  open: f32,            //                                           
  pos: vec3f,           //                                 
  wpos: vec3f,          //                                     
  wn: vec3f,            //                                   
  toWorld: mat3x3f,     //                                               
  restToWorld: mat3x3f, //                                                    
  causes: vec4f,        //                                                                        
  layoutScale: f32,     // construction size multiplier; i is NOT pre-scaled
  batch: u32,           // shared variation group; 0 = none
  batchSeed: f32,       //                             
  zone: u32,            //                                           
  color: vec4f,         //                                             
  user: vec2u,          //                 
  extra: vec4f,         //                 
};
struct MkOut { s: MkSurf, emit: vec3f, occl: f32, selfShadow: f32 };
`;
//
export function createIface() {
  return IFACE;
}
//
export const RELIEF_IFACE = `struct MkRelief {
  palette: u32, color: vec3f, rough: f32, metal: f32,
  recipe: u32, kind: u32,
  bits: u32,            //                                                                               
  center: vec3f, half: vec3f, seed: u32, pitch: f32, open: f32,
  hostUv: vec2f, hostExt: vec2f, host: u32,
  heat: f32,            //                 
  solid: u32,           //           
  face: u32,            //                  
  x: MkExtra,
};
struct MkClassic { albedo: vec3f, rough: f32, metal: f32, n: vec3f, ao: f32, emit: vec3f };
`;

// ---- shared role and glow handling (same text in lib/mat_simple.js, lib/matwrap.js and materials/materials.js)
const OFM_COMMON = /* wgsl */ `
fn ofm_hash(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn ofm_h2(c: vec2i, s: u32) -> f32 { return f32(ofm_hash((bitcast<u32>(c.x) * 1597334677u) ^ ofm_hash((bitcast<u32>(c.y) * 3812015801u) ^ s)) >> 8u) / 16777216.0; }
fn ofm_noise(p: vec2f, s: u32) -> f32 {
  let c = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(ofm_h2(c, s), ofm_h2(c + vec2i(1, 0), s), u.x), mix(ofm_h2(c + vec2i(0, 1), s), ofm_h2(c + vec2i(1, 1), s), u.x), u.y);
}
//                                       
fn ofm_kelvin(K: f32) -> vec3f {
  if (K <= 800.0) { return vec3f(0.0); }
  let x = min(3.0, (K - 800.0) / 1000.0); let e = 2.5 * x * x * x + 0.02 * x; let h = clamp((K - 1000.0) / 1200.0, 0.0, 1.0);
  return vec3f(e, e * (0.18 + 0.4 * h), e * (0.02 + 0.16 * h * h));
}
fn ofm_seed(a: f32, b: f32) -> f32 { if (b == 0.0) { return a; } return fract(a + fract(b * 0.6180339 + 0.1377)); }
fn ofm_prep(i: MkIn, x: MkExtra) -> MkIn { var o = i; o.seed = ofm_seed(i.seed, x.instanceSeed); return o; }
//                                                    
struct OfmUV { uv: vec2f, f: f32 }
fn ofm_uv(i: MkIn) -> OfmUV {
  var o: OfmUV;
  let a = length(i.dpx); let b = length(i.dpy);
  o.f = clamp(max(sqrt(a * b), max(a, b) / 8.0), 1e-5, 50.0);
  o.uv = i.uv;
  if ((i.flags & 1u) != 0u) {
    let n = abs(i.ng);
    if (n.x > n.y && n.x > n.z) { o.uv = i.pos.zy; } else if (n.y > n.z) { o.uv = i.pos.xz; } else { o.uv = i.pos.xy; }
  }
  return o;
}
fn ofm_special(x: MkExtra) -> bool { return x.role >= 1u && x.role <= 5u; }
//                                                       
fn ofm_role(i: MkIn, x: MkExtra) -> MkOut {
  var o: MkOut; var s = mk_default_surf(i.ng);
  let q = ofm_uv(i); let sd = u32(clamp(ofm_seed(i.seed, x.instanceSeed), 0.0, 1.0) * 16777215.0);
  var e = x.emit; let has = any(e > vec3f(0.0));
  if (x.role == 1u || x.role == 3u) {
    s.albedo = vec3f(0.012, 0.014, 0.018) * i.tint; s.rough = 0.07; s.coat = 1.0; s.coatRough = 0.06; s.f0 = 0.06;
    if (x.role == 1u) {
      if (!has) { e = vec3f(0.6, 0.48, 0.34); }
      //                                                                
      let cell = vec2f(1.6, 1.2); let c = q.uv / cell; let w = smoothstep(0.25, 0.9, q.f / cell.y);
      let h = ofm_h2(vec2i(floor(c)), sd + 7u);
      let v = 0.45 + 0.9 * h;
      let fr = abs(fract(c) - 0.5); let aa = clamp(q.f / cell.y, 0.01, 0.5);
      let mull = 1.0 - smoothstep(0.46 - aa, 0.5 + aa * 0.2, max(fr.x, fr.y));
      e *= mix(v * mix(0.25, 1.0, mull), 0.82, w);
    } else { e = select(vec3f(0.0), x.emit, has); }
  } else if (x.role == 2u) {
    s.albedo = vec3f(0.6) ; s.rough = 0.25;
    if (!has) { e = vec3f(1.6, 1.45, 1.25); }
  } else {
    let weld = x.role == 5u;
    let t = x.time * select(0.12, 1.5, weld);
    let sc = select(0.35, 6.0, weld);
    let w = smoothstep(0.15, 0.6, q.f * sc * 3.0);
    let n1 = ofm_noise(q.uv * sc + vec2f(t, t * 0.37), sd);
    let n2 = ofm_noise(q.uv * sc * 3.1 - vec2f(t * 0.6, -t), sd + 3u);
    let n = mix(n1 * 0.65 + n2 * 0.35, 0.5, w);
    let crust = select(smoothstep(0.58, 0.72, n) * 0.7, 0.0, weld);
    s.albedo = mix(vec3f(0.5, 0.45, 0.4), vec3f(0.08, 0.07, 0.065), crust); s.rough = mix(0.3, 0.8, crust); s.metal = 1.0 - crust;
    if (!has) { e = select(ofm_kelvin(max(x.kelvin, 1900.0)), vec3f(12.0, 9.0, 6.5), weld) ; }
    e *= (0.6 + 0.8 * n) * (1.0 - 0.8 * crust);
    o.emit = e * x.state;
    if (!has && !weld) { o.s = s; o.occl = i.ao; o.selfShadow = 0.0; return o; }
    if (!has || x.kelvin <= 0.0) { o.s = s; o.occl = i.ao; o.selfShadow = 0.0; return o; }
    o.s = s; o.emit += ofm_kelvin(x.kelvin); o.occl = i.ao; o.selfShadow = 0.0; return o;
  }
  o.s = s; o.emit = e * x.state + ofm_kelvin(x.kelvin); o.occl = i.ao; o.selfShadow = 0.0;
  return o;
}
fn ofm_out(i: MkIn, x: MkExtra, s: MkSurf) -> MkOut {
  var o: MkOut; o.s = s;
  //                                                                        
  let k = 0.75 + 0.35 * i.heat + 0.3 * (1.0 - s.cavity);
  o.emit = x.emit * x.state + ofm_kelvin(x.kelvin) * k * (1.0 - 0.5 * s.metal);
  o.occl = s.cavity * i.ao; o.selfShadow = 0.0;
  return o;
}
`;
//
//
const OFB = /* wgsl */ `
const OFB_PI = 3.14159265;
var<private> ofb_tab: array<u32, 100> = array<u32, 100>(14946713u,14946713u,12985241u,9307935u,5589675u,2657655u,896805u,167895u,12285u,4095u,12468847u,12468847u,12035052u,9078585u,5540531u,2645366u,900900u,167895u,12285u,4095u,8857135u,8857135u,8263229u,7043060u,4844231u,2514269u,904966u,188355u,16376u,4086u,5855625u,5855625u,5405024u,4544954u,3361562u,1989885u,827017u,204637u,24485u,4037u,3746749u,3746749u,3447706u,2857864u,2124769u,1338543u,638345u,200305u,32499u,3890u,2424077u,2424077u,2211040u,1805459u,1326153u,842788u,433280u,158990u,32146u,3566u,1625542u,1625542u,1461625u,1162456u,830450u,519066u,277380u,109449u,27559u,3046u,1142305u,1142305u,1011107u,773266u,531338u,326372u,170578u,72150u,18828u,2407u,851522u,851522u,732550u,527341u,355041u,211425u,108781u,47143u,14205u,1782u,663103u,663103u,552249u,379751u,240142u,137403u,71570u,30346u,9640u,1261u);
fn ofb_t(k: u32) -> vec2f { let v = ofb_tab[k]; return vec2f(f32(v & 4095u), f32(v >> 12u)) / 4095.0; }
fn ofb_dfg(nv: f32, r: f32) -> vec3f {
  let p = clamp(vec2f(sqrt(nv), r), vec2f(0.0), vec2f(1.0)) * 9.0; let c = min(vec2u(p), vec2u(8u)); let f = p - vec2f(c); let k = c.y * 10u + c.x;
  let ab = mix(mix(ofb_t(k), ofb_t(k + 1u), f.x), mix(ofb_t(k + 10u), ofb_t(k + 11u), f.x), f.y);
  return vec3f(ab, min(ab.x + ab.y, 1.0));
}
fn ofb_F(f0: vec3f, c: f32) -> vec3f { let x = 1.0 - clamp(c, 0.0, 1.0); let k = x * x * x * x * x; return f0 + (1.0 - f0) * k; }
fn ofb_spec(N: vec3f, T: vec3f, B: vec3f, V: vec3f, L: vec3f, H: vec3f, al: vec2f) -> f32 {
  let nv = max(dot(N, V), 1e-3); let nl = max(dot(N, L), 1e-3);
  let nh = max(dot(N, H), 0.0); let a = dot(T, H) / al.x; let b = dot(B, H) / al.y; let d = a * a + b * b + nh * nh;
  let D = 1.0 / (OFB_PI * al.x * al.y * d * d);
  return D * 0.5 / (mix(2.0 * nl * nv, nl + nv, sqrt(al.x * al.y)) + 1e-5);
}
//                                                        
fn of_brdf(g: G, V: vec3f, L: vec3f, lightRad: f32) -> vec3f {
  let N = g.n; let nl = dot(N, L); if (nl <= 0.0) { return vec3f(0.0); }
  let hv = V + L; if (dot(hv, hv) < 1e-8) { return vec3f(0.0); }
  let nv = max(dot(N, V), 1e-3); let H = normalize(hv); let vh = max(dot(V, H), 0.0);
  var T = g.anisoDir - N * dot(g.anisoDir, N);
  if (dot(T, T) < 1e-6) { T = cross(N, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(N.y) > 0.9)); }
  T = normalize(T); let B = cross(N, T);
  let r = clamp(g.rough, 0.0, 1.0);
  let a = max(r * r, 0.002); let asp = sqrt(1.0 - 0.9 * clamp(g.aniso, 0.0, 0.95));
  var al = vec2f(max(a * asp, 0.002), min(a / asp, 1.0)); let w = lightRad * 0.5; al = sqrt(al * al + w * w);
  let dfg = ofb_dfg(nv, r); let f0 = mix(vec3f(g.f0), g.albedo, g.metal);
  var o = ofb_spec(N, T, B, V, L, H, al) * ofb_F(f0, vh) * (1.0 + f0 * (1.0 / max(dfg.z, 0.05) - 1.0));
  if (g.metal < 1.0) {
    let sv = dot(L, V) - nl * nv; let t = select(1.0, max(nl, nv), sv > 0.0); let q = r * 0.6; let A = 1.0 / (1.0 + 0.287793 * q);
    o += g.albedo * (A + (1.0 - A) * g.albedo + A * q * sv / max(t, 0.05)) / OFB_PI * ((1.0 - (g.f0 * dfg.x + dfg.y)) * (1.0 - g.metal));
  }
  if (g.sheen > 0.0) { let nh = max(dot(N, H), 0.0); let sh = max(1.0 - nh * nh, 0.0078); let D = 4.5 * sh * sqrt(sqrt(sh)) / (2.0 * OFB_PI);
    o += g.sheen * g.albedo * D / (8.0 * (nl + nv - nl * nv)); }
  if (g.coat > 0.0) { let ca = max(g.coatRough * g.coatRough, 0.003); let Fc = ofb_F(vec3f(0.04), vh).x * g.coat;
    o = o * (1.0 - Fc) + Fc * ofb_spec(N, T, B, V, L, H, vec2f(sqrt(ca * ca + w * w))); }
  return max(o, vec3f(0.0)) * nl;
}
//                                                                                                
fn of_ambient(g: G, V: vec3f, irrOverPi: vec3f, env0: vec3f) -> vec3f {
  let nv = clamp(dot(g.n, V), 1e-3, 1.0); let r = clamp(g.rough, 0.0, 1.0);
  let dfg = ofb_dfg(nv, r); let f0 = mix(vec3f(g.f0), g.albedo, g.metal);
  let env = env0 * mix(g.occl, 1.0, 0.3);
  var o = (f0 * dfg.x + dfg.y) * (1.0 + f0 * (1.0 / max(dfg.z, 0.05) - 1.0)) * env;
  if (g.metal < 1.0) {
    let irr = irrOverPi * g.occl;
    o += g.albedo * ((1.0 - g.metal) * max(1.0 - g.f0 * dfg.x - dfg.y, 0.0)) * irr;
    let q = 1.0 - nv; o += g.sheen * 0.2 * g.albedo * q * q * q * irr;
  }
  if (g.coat > 0.01) { let Fc = ofb_F(vec3f(0.04), nv).x * g.coat; o = o * (1.0 - Fc) + Fc * env; }
  return o;
}
`;
const ofkHooks = /* wgsl */ `
fn host_irradiance(N: vec3f) -> vec3f { return vec3f(0.0); }
fn host_env(R: vec3f, rough: f32) -> vec3f { return vec3f(0.0); }
fn host_specular_vis(R: vec3f, rough: f32) -> f32 { return 1.0; }
//                                                                                         
@group(GK_G) @binding(GK_B) var<uniform> gkU: GkU;
fn gk_cal(fin: u32, role: i32) -> vec4f { return gkU.cal[(fin * 10u + u32(clamp(role + 1, 0, 9))) * 2u]; }
fn gk_calR(fin: u32, role: i32) -> f32 { return gkU.cal[(fin * 10u + u32(clamp(role + 1, 0, 9))) * 2u + 1u].x; }
fn gk_scale(i: MkIn, k: f32) -> MkIn {
  var o = i; if (k <= 0.0 || k == 1.0) { return o; }
  o.pos /= k; o.uv /= k; o.ext /= k; o.dpx /= k; o.dpy /= k; o.duvx /= k; o.duvy /= k; o.edge = min(i.edge / k, 100.0); return o;
}
`;

const OFK_HOOK = /* wgsl */ `
fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  if (ofm_special(x)) { return ofm_role(i, x); }
  var inp = gk_scale(ofm_prep(i, x), x.layoutScale);
  if (x.batch != 0u) { inp.seed = ofm_seed(x.batchSeed, x.instanceSeed); }
  inp.finish = min(i.finish, 15u);
  //                                            
  let la = length(inp.duvx); let lb = length(inp.duvy); let lim = max(min(la, lb), 1e-5) * 16.0;
  if (la > lim) { inp.duvx *= lim / la; } if (lb > lim) { inp.duvy *= lim / lb; }
  var post = vec3f(1.0);
  if (x.color.a > 0.0) {
    let big = (inp.flags & 4u) != 0u || (max(inp.ext.x, inp.ext.y) > 60.0 && min(inp.ext.x, inp.ext.y) > 12.0);
    let role = select(-1, i32((inp.flags >> 4u) & 15u), big);
    let gain = mix(vec3f(1.0), x.color.rgb / max(gk_cal(inp.finish, role).rgb, vec3f(0.01)), x.color.a);
    let pre = min(gain, vec3f(2.5)); inp.tint *= pre; post = gain / pre;
  }
  var s = mk_eval(inp, V);
  s.albedo *= post;
  if (x.kelvin > 800.0) { s.albedo *= mix(1.0, 0.7, saturate((x.kelvin - 800.0) / 1000.0)); }
  return ofm_out(i, x, s);
}
`;

//
const OFK_RELIEF = /* wgsl */ `
fn gk_h(a: u32, b: u32) -> f32 { return f32(ofm_hash(a ^ ofm_hash(b + 0x9E3779B9u)) >> 8u) / 16777216.0; }
fn of_relief(i0: MkIn, V: vec3f, r: MkRelief, c: MkClassic) -> MkOut {
  var I = i0; let cfg = gkU.cfg; let cfg2 = gkU.cfg2;
  let gm = gkU.mats[min(r.palette, 31u) * 2u]; let gm2 = gkU.mats[min(r.palette, 31u) * 2u + 1u];
  let grain = (r.bits & 1u) != 0u; let wrap = (r.bits & 2u) != 0u; let rec = r.recipe;
  let fa = length(I.dpx); let fb = length(I.dpy); let fp = max(sqrt(fa * fb), 1e-5);
  let midsz = max(min(r.half.x, r.half.y), min(max(r.half.x, r.half.y), r.half.z));
  let pv = 1.0 - smoothstep(0.5, 2.0, fp / max(midsz * 2.0, 1e-3));
  let vy = cfg2.z * pv; let batch = r.x.batch;
  let known = I.ext.x > 0.0 && I.ext.y > 0.0;
  let bigE = max(I.ext.x, I.ext.y); let smallE = min(I.ext.x, I.ext.y);
  let span = select(midsz * 2.0, smallE, known);
  let q0 = I.uv;

  var fin = u32(gm.x) & 15u;
  let share = gm.w * cfg2.z * select(select(1.0, 0.0, bigE > 80.0), 1.0, grain);
  let swapped = gk_h(batch ^ (r.palette * 7919u), 901u) < share;
  if (swapped) { fin = u32(gm.z) & 15u; }
  if (r.heat > 0.1) { fin = 11u; }
  let foil = fin >= 4u && fin <= 6u;

  var role = -1; var flags = I.flags;
  let big = known && ((bigE > 10.0 && smallE > 3.0) || (wrap && bigE > 8.0));
  if (big) {
    var ks = cfg2.x * exp2(clamp(floor(log2(max(smallE, 1.0) / 110.0)), 0.0, 3.0)) ;
    ks = min(ks, max(smallE / 12.0, 0.6));
    I = gk_scale(I, ks);
    let L = max(I.ext.x, I.ext.y);
    if (rec == 4u) { role = 5; }
    else if (rec == 7u) { role = 2; }
    else if (rec == 5u) { role = 7; }
    else if (fin == 11u && r.heat > 0.1) { role = 8; }
    else if (foil || fin >= 12u) { role = 1; }
    else if (rec == 2u || rec == 3u || rec == 8u) { role = select(1, 4, !grain && gk_h(r.seed, 903u) < 0.6); }
    else if (grain && L < 90.0) {
      let h = gk_h(batch, 904u); role = 2;
      if (fin >= 7u) { if (h > 0.88) { role = 4; } } else if (h < 0.25) { role = 6; } else if (h < 0.4) { role = 1; } else if (h > 0.93) { role = 7; } else if (h > 0.89) { role = 4; }
    } else {
      let ax = I.ext.x >= I.ext.y; var p = select(I.uv.yx, I.uv, ax); var e = select(I.ext.yx, I.ext, ax);
      let nm = max(round(e.x / 90.0), 1.0); let mw = e.x / nm; let im = min(floor(p.x / mw), nm - 1.0);
      let nb = max(round(e.y / 48.0), 1.0); let bw = e.y / nb; let ib = min(floor(p.y / bw), nb - 1.0);
      let ms = ofm_hash(r.face ^ (u32(im) * 131u + u32(ib) * 17u));
      p -= vec2f(im * mw, ib * bw); e = vec2f(mw, bw);
      I.uv = select(p.yx, p, ax); I.ext = select(e.yx, e, ax); I.seed = gk_h(ms, 1u);
      let h = mix(gk_h(ms, 2u), gk_h(r.face ^ (u32(im) * 977u), 3u), 0.5);
      role = 2;
      if (fin >= 7u) { if (h < 0.45) { role = 1; } else if (h > 0.8) { role = 4; } }
      else if (h < 0.2) { role = 6; } else if (h < 0.3) { role = 4; } else if (h > 0.8) { role = 7; }
    }
    flags |= 4u | (u32(role) << 4u) | select(0u, 8u, wrap || (grain && gk_h(r.seed, 908u) < 0.7));
  }
  I.finish = fin; I.flags = flags;
  I.ao = saturate(i0.ao * mix(0.55, 1.0, r.open));
  I.age = clamp(cfg2.y + i0.age * 1.1 + gm2.x + (gk_h(batch, 905u) - 0.5) * 0.4, 0.02, 1.0);
  I.contact = saturate(gm.y + select(0.0, 0.15, rec == 2u || rec == 3u) + select(0.0, 0.4, (r.bits & 16u) != 0u));
  if (any(r.x.causes > vec4f(0.002))) {
    let w = (0.6 + 0.8 * ofm_noise((r.center.zy + r.center.x * 0.7 + i0.pos.xy * 0.5) / 9.0, 17u)) * cfg2.w;
    I.heat = saturate(max(r.x.causes.x * w, r.heat)); I.deposit = saturate(r.x.causes.y * w); I.soot = saturate(r.x.causes.z * w); I.slag = saturate(r.x.causes.w * w);
  }
  I.soot = max(I.soot, smoothstep(0.35, 0.95, r.heat) * 0.8);

  let ca = gk_cal(fin, min(role, 8)); let cr = gk_calR(fin, min(role, 8));
  let mean = max(ca.rgb, vec3f(0.01));
  let goal = r.color * (0.93 - 0.12 * i0.age) * mix(vec3f(1.0), vec3f(0.82, 0.76, 0.68), i0.age * 0.7) * cfg.x;
  let gain = mix(vec3f(cfg.x), goal / mean, cfg.y);
  let pre = min(gain, vec3f(2.5)); I.tint = pre;
  var S = mk_eval(I, V);
  let lift = select(1.0, 1.15, swapped && ca.a > 0.5 && r.metal < 0.5);
  var alb = S.albedo * (gain / pre) * lift;
  let mid = mean * gain * lift;
  alb = mix(alb, clamp(mid + (alb - mid) * 1.3, vec3f(0.0), vec3f(1.2)), saturate(cfg2.z * pv * (1.0 - I.heat - I.soot)));
  let tv = (gk_h(batch, 906u) - 0.5) * select(0.14, 0.28, grain) + select(0.0, (gk_h(r.seed, 501u) - 0.5) * 0.1, grain);
  alb *= max(1.0 + (tv + 0.04) * vy, 0.3);
  let pull = select(cfg.z, 0.1, (r.metal < 0.5) == (ca.a < 0.5) || fin == 11u || swapped);
  var metal = saturate(S.metal + (r.metal - ca.a) * pull);
  var rough = mix(cr, S.rough, 1.0 + 0.5 * cfg2.z) + (c.rough - cr) * cfg.w + ((gk_h(batch, 907u) - 0.5) * 0.16 + (gk_h(r.seed, 502u) - 0.5) * 0.08) * vy;
  if (S.coat > 0.0) { rough = mix(rough, max(S.coatRough, 0.25), S.coat * 0.4); }
  S.n = normalize(I.ng + (S.n - I.ng) * (1.0 + 0.5 * min(cfg2.z, 1.5)));
  let ww = clamp(span * 0.04, 0.05, 3.0);
  if (!foil && span > 4.0 && i0.edge < ww * 2.0 + fp) {
    let run = ofm_noise(vec2f((q0.x + q0.y * 0.37) / clamp(span * 0.4, 4.0, 40.0), 0.5), r.face);
    let wd = ww * smoothstep(0.35, 0.8, run) + 0.02;
    let ek = min(1.0, (1.0 - smoothstep(wd * 0.4, max(wd * 1.2, fp * 1.2), i0.edge)) * min(1.0, 1.3 * wd / fp) * 0.5);
    if (ca.a < 0.5) { alb = mix(alb, vec3f(0.52, 0.51, 0.5), ek); metal = mix(metal, 0.8, ek); rough = mix(rough, 0.35, ek); }
    else { alb *= 1.0 + ek * 0.2; rough -= ek * 0.08; }
  }
  S.albedo = alb; S.metal = metal; S.rough = rough;
  var o: MkOut; o.s = S; o.occl = i0.ao * S.cavity;
  return o;
}
`;

const GK_DEFAULTS = {
  gain: 1.1,
  match: 1.0,
  metalPull: 0.45,
  roughPull: 0,
  scale: 1.6,
  ageBase: 0.15,
  vary: 1.0,
  causes: 1.2,
};
const GK_CAL =
  'o5uMAIuUkIgDhZ2VhwCKm5OGAHuqoZAAvzk5OiRzurizBKGvqqMAbY+HegCJnnxb/1o4OToAd1ZWViR3Nzc4AHY2NzgAZ6qhkADAOjo6IHS6uLMEoDs9PwBeMTIzAHadfFv/WoZEEACWcz8VB4WGRBAAlYRDDwCHqaCQAMA7Ozspc7q4swSglEkKAHd3PA4AlZ18XP9ZCwsLAJ4REREHjwoKCwCeCgoLAJCpoZAAwDo7OypzurizAqAKCgsAggoKCgCenXxb/1mqopAAwKyklQC5qaCQAL+qoZAAwKqhkADAhH5yJKepoJAAwLexpQCalY5/AMGUfFwAwuOHKP9Q4IYo/0/ghSj/T+CGKP9P4IUo/0+rbzDRT+CGKP9P7o8r/0zDdCP/T+N2HP9PxMXJ9UvExsn3TMTFyfVOw8XI9U7DxMj0Tp+go8xOw8XI9U7P0dX7RKyusfVOxq6P8U5zeYP/aGltd/hrc3iC/21zd4L/baqhkADAPkBE1GW5t7IEoHt/iv9oZ2t0/2yefVz/WdmUPv9OvIQ/9lXZkz7/U9uUPv9SqqGQAMA/QkXRZbm4swSg551C/0/ChDf/Up58W/9Z09XX/1a6vL70XNTW2P9a19nc/1mqoZAAwEBCRtVlurizA6Dk5un/Vr2/wv9ZnHpZ/1k+QUb/Xj9CR/ViP0JI/2FAQ0j/YqmgkAC/QUNH12W5t7IEoENGTP9eODo//2GffFr/WZmLfP9UhW1V9FyZin3/WZuNf/9ZqqGQAMBAQkbSZbu5tAShpJSF/1aKfXH/WZ99XP9ZBwYGAMgHBgYAzAcGBgDNBwYGAM0HBgYAzQcGBgDNBwYGAMwIBgYAzgcGBgDMBwYGAMsPDxBmaA4PEGZlDg8QZmcPDxBmZw4PEGZnHh4fa2gPDxBmZw4PEGZUDQ4PZmcODQxmZ7y6tQ+Yuri0B5y4trEIoLq4swagt7WxCaCamZUik7q4swWhwsG+CoKhn5sFoKSRdwihCQoRIUALCxIlQgsLEiZECgoRI0QJChEiRBUVGjFOCQoRIUQJChEgOAgJDyFECgoNJkQ=';
//
const GK_FIXED = {
  dark: [3, 0.2, 13, 0.3, 0],
  steel: [10, 0.3, 7, 0.2, 0],
  alu: [9, 0.2, 7, 0.3, 0],
  copper: [11, 0.2, 8, 0.4, 0],
  gold: [5, 0.1, 5, 0, 0],
  girder: [7, 0.3, 1, 0.3, 0],
  black: [13, 0.1, 13, 0, 0],
  foil: [6, 0.1, 6, 0, 0],
  quay: [1, 0.5, 10, 0.35, 0.1],
  'girder-dark': [10, 0.3, 7, 0.2, 0],
  grate: [10, 0.5, 10, 0, 0],
};
//
function gkPick(m, name) {
  if (GK_FIXED[name]) return GK_FIXED[name];
  const l = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2],
    ch = Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]);
  if (m[4] > 0.5) return ch > 0.2 ? [11, 0.2, 8, 0.3, 0] : l > 0.6 ? [9, 0.2, 7, 0.3, 0] : [10, 0.3, 7, 0.2, 0];
  if (m[4] > 0.22) return [7, 0.3, 1, 0.3, 0];
  if (ch > 0.2 && ch > l * 0.6) return [2, 0.5, 2, 0, 0];
  if (ch > 0.12 && m[0] > m[2] && l < 0.35) return [10, 0.3, 11, 0.3, 0.35];
  if (m[0] > m[2] * 1.2 && l < 0.4 && l > 0.15) return [1, 0.3, 11, 0.2, 0.3];
  if (l > 0.62) return [0, 0.2, 7, 0.14, 0.1];
  if (l > 0.4) return [0, 0.2, 9, 0.12, 0];
  if (l > 0.27) return [1, 0.2, 7, 0.15, 0];
  if (l > 0.14) return [1, 0.3, 10, 0.25, 0];
  if (l > 0.07) return [3, 0.2, 10, 0.25, 0];
  return [3, 0.2, 13, 0.3, 0];
}

//
async function ofkWrap(ctx, mod, baseUrl) {
  const seed = ctx.seed >>> 0 || 1,
    device = ctx.device;
  const kit = await mod.createKit(device, {
    group: 1,
    bindingBase: 0,
    seed,
    ...(baseUrl ? { baseUrl } : {}),
    ...(ctx.kitOptions || {}),
  });
  const names = new Map(
    (mod.FINISHES || []).map((f, i) => [typeof f === 'string' ? f : f.name, typeof f === 'string' ? i : (f.id ?? i)]),
  );
  const cfg = { ...GK_DEFAULTS, ...(ctx.config?.reliefMatConfig || {}) };
  const cal = Uint8Array.from(atob(GK_CAL), (c) => c.charCodeAt(0));
  const U = new Float32Array(8 + 32 * 8 + 160 * 8),
    means = [];
  U.set([cfg.gain, cfg.match, cfg.metalPull, cfg.roughPull, cfg.scale, cfg.ageBase, cfg.vary, cfg.causes]);
  for (let k = 0; k < 160; k++) {
    const v = Array.from(cal.subarray(k * 5, k * 5 + 5), (b) => b / 255);
    U.set(v, 264 + k * 8);
    if (k % 10 === 0) means.push([v[0], v[1], v[2], v[4], v[3]]);
  }
  const ub = device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(ub, 0, U);
  const NB = kit.layoutEntries.length;
  const src = ({ group = 1, base = 0 } = {}) =>
    OFM_COMMON +
    '\nstruct GkU { cfg: vec4f, cfg2: vec4f, mats: array<vec4f, 64>, cal: array<vec4f, 320> };\n' +
    kit.wgsl.replace(
      /@group\(\s*\d+u?\s*\)\s*@binding\(\s*(\d+)u?\s*\)/g,
      (_, b) => `@group(${group}) @binding(${+b + base})`,
    ) +
    ofkHooks.replace('GK_G', group).replace('GK_B', base + NB);
  const relief = [];
  return {
    kit,
    relief,
    finishId(name) {
      return typeof name === 'number' ? name : (names.get(name) ?? finishIndex(name));
    },
    finishMean: (id) => means[id & 15],
    fitPlanar: true,
    wgsl: (o) => src(o) + OFK_HOOK,
    reliefWgsl: (o) => src(o) + OFK_RELIEF,
    attachScene({ relief: R }) {
      (R?.materials || []).slice(0, 32).forEach((m, i) => {
        const p = gkPick(m, R.names?.[i]);
        U.set(p, 8 + i * 8);
        relief[i] = m[5] && m[5].some((v) => v > 0) ? -1 : p[0];
      });
      device.queue.writeBuffer(ub, 0, U, 0, 264);
    },
    layoutEntries({ base = 0, visibility } = {}) {
      return [
        ...kit.layoutEntries,
        { binding: NB, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, buffer: {} },
      ].map((e) => ({ ...e, binding: e.binding + base, visibility: visibility ?? e.visibility }));
    },
    bindEntries({ base = 0 } = {}) {
      return [...kit.bindEntries, { binding: NB, resource: { buffer: ub } }].map((e) => ({
        ...e,
        binding: e.binding + base,
      }));
    },
    brdf: OFB,
    dispose() {
      kit.dispose();
      ub.destroy();
    },
  };
}

//
export async function wrapKit(ctx, kitUrl = '../materials/kit/kit.js') {
  if (kitUrl && typeof kitUrl === 'object' && kitUrl.createKit) return ofkWrap(ctx, kitUrl);
  return ofkWrap(ctx, await import('../materials/kit/kit.js'));
}
