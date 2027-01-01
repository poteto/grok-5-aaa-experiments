//
import { FINISH_MEAN, finishIndex } from './api.js';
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
fn ofb_F(f0: vec3f, c: f32) -> vec3f { let k = pow(1.0 - clamp(c, 0.0, 1.0), 5.0); return f0 + (1.0 - f0) * k; }
fn ofb_spec(N: vec3f, T: vec3f, B: vec3f, V: vec3f, L: vec3f, H: vec3f, al: vec2f) -> f32 {
  let nv = max(dot(N, V), 1e-3); let nl = max(dot(N, L), 1e-3);
  let nh = max(dot(N, H), 0.0); let a = dot(T, H) / al.x; let b = dot(B, H) / al.y; let d = a * a + b * b + nh * nh;
  let D = 1.0 / (OFB_PI * al.x * al.y * d * d);
  let lv = nl * length(vec3f(al.x * dot(T, V), al.y * dot(B, V), nv)); let ll = nv * length(vec3f(al.x * dot(T, L), al.y * dot(B, L), nl));
  return D * 0.5 / max(lv + ll, 1e-5);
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
  let ms = 1.0 + f0 * (1.0 / max(dfg.z, 0.05) - 1.0);
  let spec = ofb_spec(N, T, B, V, L, H, al) * ofb_F(f0, vh) * ms;
  let sv = dot(L, V) - nl * nv; let t = select(1.0, max(nl, nv), sv > 0.0); let q = r * 0.6; let A = 1.0 / (1.0 + 0.287793 * q);
  let E = g.f0 * dfg.x + dfg.y;
  var o = spec + g.albedo * (A + (1.0 - A) * g.albedo + A * q * sv / max(t, 0.05)) / OFB_PI * ((1.0 - E) * (1.0 - g.metal));
  if (g.sheen > 0.0) { let nh = max(dot(N, H), 0.0); let D = 4.5 * pow(max(1.0 - nh * nh, 0.0078), 1.25) / (2.0 * OFB_PI);
    o += g.sheen * mix(g.albedo, vec3f(1.0), 0.3) * D / (4.0 * (nl + nv - nl * nv)) * 0.5; }
  if (g.coat > 0.0) { let ca = max(g.coatRough * g.coatRough, 0.003); let Fc = ofb_F(vec3f(0.04), vh).x * g.coat;
    o = o * (1.0 - Fc) + Fc * ofb_spec(N, T, B, V, L, H, vec2f(sqrt(ca * ca + w * w))); }
  return max(o, vec3f(0.0)) * nl;
}
//                                                                                                                     
fn of_ambient(g: G, V: vec3f, irrOverPi: vec3f, env: vec3f) -> vec3f {
  let nv = clamp(dot(g.n, V), 1e-3, 1.0); let r = clamp(g.rough, 0.0, 1.0);
  let dfg = ofb_dfg(nv, r); let f0 = mix(vec3f(g.f0), g.albedo, g.metal); let irr = irrOverPi * g.occl;
  let sv = mix(g.occl, 1.0, 0.3);
  let Fss = f0 * dfg.x + dfg.y; let Ems = 1.0 - (dfg.x + dfg.y); let Favg = f0 + (1.0 - f0) / 21.0;
  let Fms = min(Fss * Favg / (1.0 - Ems * Favg), vec3f(1.0)) * Ems;
  let kd = g.albedo * ((1.0 - g.metal) * max(1.0 - (g.f0 * dfg.x + dfg.y), 0.0));
  var o = Fss * (env * sv) + (Fms + kd) * irr;
  o += g.sheen * 0.25 * g.albedo * pow(1.0 - nv, 3.0) * irr;
  if (g.coat > 0.01) { let Fc = ofb_F(vec3f(0.04), nv).x * g.coat; o = o * (1.0 - Fc) + Fc * env * sv; }
  return o;
}
`;
//
const OFS_X = [
  [2, 1.25, 0, 0, 0],
  [1.6, 1, 0, 0, 0],
  [1.4, 1, 0, 0, 0],
  [1.5, 1, 0, 0, 0],
  [1.3, 1, 0, 0, 0.6],
  [1.6, 1.3, 0, 0.3, 0],
  [1.8, 1.5, 0, 0.3, 0],
  [1, 0.7, 0.2, 0, 0],
  [1, 0.7, 0.2, 0, 0],
  [2.4, 1.2, 0.6, 0, 0],
  [2.6, 1.3, 0, 0, 0],
  [1.8, 1, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [1.6, 1, 0.3, 0.8, 0],
  [3, 2, 0, 0, 0],
  [2, 1.5, 0, 1, 0],
];
const ofsV = (a) => a.map((v) => (+v).toFixed(4)).join(', ');

const OFS = /* wgsl */ `
const OFS_A = array<vec4f, 16>(${FINISH_MEAN.map((m) => `vec4f(${ofsV(m.slice(0, 4))})`).join(', ')});
const OFS_B = array<vec4f, 16>(${FINISH_MEAN.map((m, i) => `vec4f(${ofsV([m[4], OFS_X[i][0], OFS_X[i][1], OFS_X[i][2]])})`).join(', ')});
const OFS_C = array<vec2f, 16>(${OFS_X.map((m) => `vec2f(${ofsV([m[3], m[4]])})`).join(', ')});

//                                                                      
fn ofs_line(d: f32, w: f32, f: f32) -> f32 { let h = max(f, 1e-5) * 0.5; return max(min(d + h, w) - max(d - h, -w), 0.0) / (2.0 * h); }

fn ofs_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  let id = min(i.finish, 15u); let A = OFS_A[id]; let B = OFS_B[id]; let C = OFS_C[id];
  var s = mk_default_surf(i.ng);
  let q = ofm_uv(i); let f = q.f;
  let sd = u32(clamp(i.seed, 0.0, 1.0) * 16777215.0) + id * 977u;
  var col = A.rgb * i.tint; var r = A.w; var cav = 1.0;
  let known = (i.flags & 1u) == 0u && i.ext.x > 0.0 && i.ext.y > 0.0;
  if (B.y > 0.0) {
    let big = (i.flags & 4u) != 0u || (known && max(i.ext.x, i.ext.y) > 60.0 && min(i.ext.x, i.ext.y) > 12.0);
    var cell = B.yz * select(1.0, 3.0, big);
    var p = q.uv;
    if (known) { cell = i.ext / max(round(i.ext / cell), vec2f(1.0)); } else { p += vec2f(i.seed * 37.0, i.seed * 91.0); }
    let m = min(cell.x, cell.y);
    let vis = 1.0 - smoothstep(0.12, 0.5, f / m);
    let g = p / cell; let c = vec2i(floor(g));
    let h = ofm_h2(c, sd);
    let tone = (h - 0.5) * 0.16 * vis;
    let dd = (0.5 - abs(fract(g) - 0.5)) * cell;
    let w = select(0.006, 0.02, big);
    let seam = mix(max(ofs_line(dd.x, w, f), ofs_line(dd.y, w, f)), 2.0 * w * (1.0 / cell.x + 1.0 / cell.y), 1.0 - vis);
    col *= (1.0 + tone) * (1.0 - 0.6 * seam);
    r += (ofm_h2(c, sd + 11u) - 0.5) * 0.1 * vis;
    cav -= 0.4 * seam;
    if (big) { //                                      
      let bc = vec2f(44.0, 16.0); let bv = 1.0 - smoothstep(0.1, 0.4, f / bc.y);
      col *= 1.0 + (ofm_h2(vec2i(floor(p / bc)), sd + 5u) - 0.5) * 0.12 * bv;
    }
  }
  //                  
  let dv = 1.0 - smoothstep(1.0, 4.0, f);
  let drift = (ofm_noise(q.uv * 0.15, sd + 21u) - 0.5) * dv;
  col *= 1.0 + drift * 0.25 * i.age; r += drift * 0.2;
  //                           
  let ew = max(f, 0.02); let wear = (1.0 - smoothstep(0.0, ew * 2.0, i.edge)) * min(1.0, 0.04 / ew * 1.5) * i.age;
  if (B.x < 0.5 && id < 4u) { col = mix(col, vec3f(0.5), wear * 0.6); }
  //       
  let fm = saturate(1.0 - i.ao) * i.age * 0.4;
  col = mix(col, col * vec3f(0.6, 0.55, 0.5), fm);
  col = mix(col, col * mix(vec3f(1.0, 0.8, 0.5), vec3f(0.6, 0.55, 0.75), saturate(i.heat * 1.5)), i.heat * mix(0.25, 0.8, B.x));
  col = mix(col, vec3f(0.35, 0.3, 0.24), i.deposit * 0.5); r = mix(r, 0.8, i.deposit * 0.6);
  col *= exp(-1.6 * i.soot); r = mix(r, 0.85, i.soot * 0.7);
  let sl = saturate(i.slag);
  col = mix(col, vec3f(0.09, 0.08, 0.075), sl * 0.85);
  s.albedo = col; s.rough = clamp(mix(r, 0.8, sl) - 0.1 * i.contact * select(0.0, 1.0, id >= 9u), 0.05, 1.0);
  s.metal = B.x * (1.0 - 0.8 * max(max(i.soot, sl), i.deposit * 0.6));
  s.cavity = cav; s.aniso = B.w * (1.0 - sl); s.coat = C.x * (1.0 - i.soot); s.sheen = C.y;
  s.anisoDir = i.tangent;
  return s;
}
fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  if (ofm_special(x)) { return ofm_role(i, x); }
  return ofm_out(i, x, ofs_eval(ofm_prep(i, x), V, x));
}
`;

export async function createMaterials(ctx) {
  const code = OFM_COMMON + OFS;
  return {
    finishId: (name) => finishIndex(name),
    wgsl: () => code,
    layoutEntries: () => [],
    bindEntries: () => [],
    brdf: OFB,
    dispose() {},
  };
}
