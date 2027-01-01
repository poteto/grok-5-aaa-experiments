import { SUB, CODE0 } from './build.js';
import { HAND, MARK, MIDMARK, handCode } from './handover.js';
import { ODD, LEAN, PATCH, FIELD, JOINT } from './field.js';
const f = (v) => (+v).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const v2 = (a) => `vec2f(${a.map(f).join(', ')})`;
/*                                                                           */
function planCode(G) {
  let out = '';
  const E = G?.edges || [];
  if (E.length) {
    const pts = E.flatMap((e) => e.pts);
    out += `const tl_edge: array<vec2f, ${pts.length}> = array<vec2f, ${pts.length}>(${pts.map(v2).join(', ')});\n`;
    let o = 0,
      body = '';
    for (const e of E) {
      body += `  if (seed == ${e.seed}u) { lo = ${o}; hi = ${o + e.pts.length - 1}; }\n`;
      o += e.pts.length;
    }
    out += `//                                                                                       
fn tl_cut(q: vec2f, seed: u32) -> vec3f {
  var lo = -1; var hi = -1;
${body}  if (lo < 0) { return vec3f(1e3, 0.0, 1.0); }
  if (abs(q.y) < ${f(Math.min(...pts.map((p) => p[1])) - 0.6)}) { return vec3f(100.0, 0.0, sign(q.y)); }
  //                              
  while (hi - lo > 1) { let k = (lo + hi) / 2; if (tl_edge[k].x < q.x) { lo = k; } else { hi = k; } }
  let a = tl_edge[lo]; let b = tl_edge[hi];
  let m = (b.y - a.y) / max(b.x - a.x, 1e-4);
  let e = a.y + m * (q.x - a.x);
  let sg = select(-1.0, 1.0, q.y >= 0.0);
  let n = normalize(vec2f(-m, sg));
  return vec3f((e - abs(q.y)) * abs(n.y), n);
}\n`;
  } else out += 'fn tl_cut(q: vec2f, seed: u32) -> vec3f { return vec3f(1e3, 0.0, 1.0); }\n';
  const M = G?.map;
  if (M) {
    const N = M.u.length - 1;
    out += `const tl_umap: array<f32, ${N + 1}> = array<f32, ${N + 1}>(${M.u.map(f).join(', ')});
const tl_SEED0 = ${M.seed}u;
//                                                                              
fn tl_lat(c: SkCtx) -> vec3f {
  let t = (c.h.x - ${f(M.x0)}) / ${f(M.x1 - M.x0)} * ${N}.0;
  if (t < 0.0 || t >= ${N}.0) { return vec3f(0.0); }
  let k = i32(t);
  return vec3f(mix(tl_umap[k], tl_umap[k + 1], fract(t)), sk_belly(c.h) * ${f(M.kv)}, 1.0);
}\n`;
  } else out += 'const tl_SEED0 = 101u;\nfn tl_lat(c: SkCtx) -> vec3f { return vec3f(0.0); }\n';
  return out;
}
export function tileCode(S, G = {}) {
  const w = S.wear,
    HD = G.hand || HAND;
  const mean = 1 - (1 - S.gap / S.pitch) ** 2;
  return /* wgsl */ `
const tl_ALB = ${v3(S.albedo)};
const tl_FELT = ${v3(S.felt)};
const tl_BODY = ${v3(S.body)};
const tl_R = ${f(S.rough + S.wearRough * w)};
const tl_F0 = ${f(S.f0)};
const tl_G = ${f(S.gap * 0.5)};
const tl_BEV = ${f(S.bevel)};
const tl_MEAN = ${f(mean)};
const tl_VARY = ${f(S.vary)};
const tl_BROAD = ${f(S.broad)};
const tl_KEEP = ${f(S.keep)};
const tl_WEAR = ${f(w)};
const tl_TILT = ${f(S.tilt * S.relief)};
const tl_FV = ${f(S.feltVary)};
const tl_CR = ${f(S.cornerShade)};
const tl_n: array<vec2f, 3> = array<vec2f, 3>(vec2f(0.8660254, 0.5), vec2f(0.0, 1.0), vec2f(-0.8660254, 0.5));
${planCode(G)}
${handCode(HD, G.smears || [])}
//                                                          
struct TlId { r: vec4f, v: vec4f, lean: vec2f };   //                               
fn tl_id(c: vec2i, seed: u32) -> TlId {
  let h = skn_h(c, seed);
  let r2 = skn_r4(mk_pcg(h ^ 0x51ed27u)); let r3 = skn_r4(mk_pcg(h ^ 0x2545f491u));
  let odd = r3.x < ${f(ODD)};
  let g = (r2 - vec4f(0.5)) * 1.4;
  let shn = select(0.42 * (fract(r3.x * 7.31 + r2.y * 3.17) + fract(r3.w * 5.13 + r2.z * 1.71) - 1.0), select(1.0, -1.0, r3.y < 0.4) * (0.8 + 0.2 * r2.z), odd);
  let mag = select(mix(${f(LEAN[0])}, ${f(LEAN[1])}, r3.z), 0.85 + 0.15 * r3.z, odd);
  let an = r3.w * 6.2831853;
  var t: TlId; t.r = skn_r4(h);
  t.v = vec4f(0.6 * (g.x + g.y), 0.75 * (g.z + g.w), shn, select(0.0, 1.0, odd));
  t.lean = vec2f(cos(an), sin(an)) * mag;
  return t;
}

//                                                                                
fn tl_org(seed: u32) -> vec2f { return vec2f(51.5 + f32(seed % 97u) * 3.1, 45.9 + f32(seed % 89u) * 1.7); }
fn tl_patch(p: vec2f) -> f32 { return mk_ss(${f(PATCH[0])}, ${f(PATCH[1])}, 0.68 * mk_vn(p / ${v2(FIELD.a)}, 611u) + 0.32 * mk_vn(p / ${v2(FIELD.b)}, 612u)); }
fn tl_bias(p: vec2f) -> f32 { return (mk_vn(p / ${v2(FIELD.bias)}, 613u) - 0.5) * 2.0; }
fn tl_area(p: vec2f) -> f32 { return mk_vn(p / ${v2(FIELD.felt)}, 614u); }
fn tl_lot(i: i32, v: f32, seed: u32) -> vec4f {
  let sec = i32(floor(f32(i + 4) / 30.0)); let course = i32(floor(f32(i + 2 * (sec & 1)) / 7.0));
  let C = skn_r4(skn_h(vec2i(course, 17), seed + 9u)); let run = 2.2 + 1.4 * C.x;
  let L = skn_r4(skn_h(vec2i(course, i32(floor((v + 30.0) / run + C.y * 3.0))), seed + 1u)) * 2.0 - 1.0;
  let sx = skn_r4(skn_h(vec2i(sec, 11), seed + 4241u)).x * 2.0 - 1.0;
  return vec4f(L.yzw, clamp(0.55 * sx + 0.6 * L.x, -1.0, 1.0));
}
fn tl_er(mid: vec2f, seed: u32) -> vec4f { return skn_r4(skn_h(vec2i(round(mid * 40.0)), seed + 31u)); }
//                                      
fn tl_joint(er: vec4f, area: f32) -> f32 {
  var a = mix(${f(JOINT.lo)}, ${f(JOINT.hi)}, er.z);
  if (er.w < ${f(JOINT.gone)}) { a *= 0.3 + 0.2 * er.z; }
  a *= 1.0 + ${f(JOINT.area)} * (mk_ss(0.25, 0.75, area) * 2.0 - 1.0);
  return max(0.1, 1.0 + (a * 1.085 - 1.0) * tl_FV);
}
//                                   
fn tl_run(p: vec2f, fp: f32) -> f32 {
  let k = skn_vis(${f(FIELD.run)}, fp);
  if (k <= 0.0) { return 1.0; }
  let n = mk_vn(p / ${f(FIELD.run)}, 615u);
  return max(0.2, 1.0 + (mk_ss(0.2, 0.8, n) - 0.5) * ${f(S.feltRun)} * k * tl_FV);
}

//                                                                                          
struct TlR { d: f32, w: f32, n: vec2f, n2: vec2f, along: f32 };
fn tl_round(o: vec2f, en: vec2f, r: f32) -> TlR {
  var t = vec2f(-en.y, en.x);
  var x = dot(o, t); let y = dot(o, en);
  if (x < 0.0) { t = -t; x = -x; }
  var R: TlR; R.along = x;
  R.n2 = en * 0.5 + t * 0.8660254;
  let ri = skn_P * 0.5 - r;
  let q = vec2f(x - ri * 0.57735, y - ri);
  if (q.x > 0.0 && r > 0.0) {
    let l = max(length(q), 1e-6); let m = q / l;
    R.d = r - l; R.n = t * m.x + en * m.y;
    R.w = 0.5 * saturate(m.x * 2.0);
  } else { R.d = skn_P * 0.5 - y; R.n = en; R.w = 0.0; }
  return R;
}
//                                                                                                             
fn tl_junc(H: SknHex, seed: u32) -> vec3f {
  let a = abs(H.o); let sx = select(-1.0, 1.0, H.o.x >= 0.0); let sy = select(-1.0, 1.0, H.o.y >= 0.0);
  let ax = a.y < a.x * 0.57735;
  let o = select(vec2f(0.5 * sx, 0.8660254 * sy), vec2f(sx, 0.0), ax) * skn_P * 0.57735;
  let dj = length(H.o - o);
  if (dj > 0.05) { return vec3f(dj, 0.5, 0.0); }
  let r = skn_r4(skn_h(vec2i(round((H.ctr + o) * 20.0)), seed + 77u));
  let main = select(0.0, 1.0, ax == (sx > 0.0));
  return vec3f(dj, r.x, mix(${f(S.knotAll)}, 1.0, main) * (0.7 + 0.6 * r.y));
}
//                                                                                                                       
fn tl_lotsheen(p0: vec2f, V2: vec3f) -> f32 {
  let p = p0 + vec2f(45.9);
  let n = 0.7 * mk_vn(p / vec2f(5.0, 2.2), 631u) + 0.3 * mk_vn(p / vec2f(2.2, 1.2), 632u);
  if (n < ${f(S.lotAt[0] - 0.05)}) { return 0.0; }
  let turn = sin(dot(V2.xy, vec2f(2.5, 3.5)) + p.x * 0.5 + p.y * 0.8);
  return mk_ss(${f(S.lotAt[0])}, ${f(S.lotAt[1])}, n + 0.05 * turn);
}
//                                                                   
fn tl_soft(d: f32, w: f32, s: f32) -> f32 { return 1.0 - mk_ss(w - s * 0.5, w + s * 0.5, d); }

//                                                                                                            
//                                                                                                     
fn tl_facet(t: TlId, V2: vec3f) -> f32 {
  let vd = V2.xy / max(length(V2.xy), 0.2);
  let turn = sin(dot(V2.xy, vec2f(5.0, 7.0)) + t.r.w * 6.2831853);
  return clamp(dot(t.lean, vd) * 1.5 + turn * 0.35 + t.v.z * 0.7 + t.v.y * 0.3 + t.v.w * 0.3, -1.0, 1.4);
}

//                                      
struct TlM { col: vec3f, r: f32, f0: f32, lift: f32, far: f32, felt: vec3f, coat: f32 };
fn tl_mean(c: SkCtx, fp: f32, k: f32) -> TlM {
  var m: TlM;
  m.far = mk_ss(0.004, 0.02, fp);
  let boost = select(1.0 + ${f(S.nearLift)}, 1.0, c.far);
  m.lift = 1.0 + ${f(S.lift)} * m.far * boost * k * mix(1.0, ${f(S.distLift)}, tl_dist(fp));
  m.felt = tl_FELT * mix(vec3f(1.0), vec3f(0.82, 0.8, 0.77), saturate(tl_WEAR * 0.5));
  m.r = mix(tl_R, ${f(S.farRough)}, m.far);
  m.f0 = mix(tl_F0, ${f(S.farF0)} * mix(1.0, boost, 0.8), m.far) * mix(1.0, ${f(S.distF0)}, tl_dist(fp));
  m.col = tl_ALB * m.lift * (1.0 + 0.12 * tl_WEAR);
  m.coat = ${f(S.coat)} * select(2.0, 1.0, c.far) * m.far;
  return m;
}
//                                                                                                      
fn tl_dist(fp: f32) -> f32 { return mk_ss(${f(S.distAt[0])}, ${f(S.distAt[1])}, fp); }
//                                                                                        
fn tl_face(nv: f32) -> f32 { return mix(1.0, ${f(S.faceOn)}, mk_ss(0.7, 0.98, nv)); }
//                                                                                             
fn tl_rake(c: SkCtx) -> f32 { let nl = dot(c.hn, c.L); return mk_ss(0.0, 0.08, nl) * (1.0 - mk_ss(0.35, 0.7, nl)) * (1.0 - mk_ss(0.75, 0.95, dot(c.hn, c.V))); }
fn tl_rk(c: SkCtx) -> f32 { return mix(1.0, ${f(S.rake)}, tl_rake(c)); }
fn tl_rs(c: SkCtx) -> f32 { return mix(1.0, ${f(S.rakeShade)}, tl_rake(c)); }
//                                                                                                  
fn tl_coat(v: f32) -> f32 { return max(v, 0.015); }

//                                                                                                               
//                                                          
fn tl_out(c: SkCtx, s0: SkSurf, keep: f32, lift: f32, sun: f32) -> SkSurf {
  var s = s0;
  s.rough = clamp(s.rough, 0.08, 1.0); s.metal = 0.0; s.cavity = saturate(s.cavity);
  let n = sk_bend(c, s.n, s.slope);
  var k = keep;
  if (dot(n, c.L) > 0.0) {
    let a = max(s.rough * s.rough, 0.002); let a2 = a * a;
    let nh = max(dot(n, normalize(c.L + c.V)), 0.0); let d = nh * nh * (a2 - 1.0) + 1.0;
    let lobe = a2 * a2 / (d * d);
    k = keep * mix(${f(S.tail)}, ${f(S.core)}, mk_ss(0.08, 0.5, lobe)) / mix(0.35, 1.0, mk_ss(0.05, 0.5, lobe));
  }
  s.keep = clamp(k, 0.0, 0.99);
  skn_lift = lift;
  //                                                                                           
  let rest = select(1.0, (1.0 / lift) / mix(1.0, 1.0 / lift, 0.8), c.far);
  s.selfShadow = 1.0 - (1.0 - s.selfShadow) * saturate(rest * sun);
  return s;
}

fn tl_wear(c: SkCtx, r: vec4f) -> f32 { return saturate(c.heat * (0.7 + 0.3 * r.y) * 0.5 * tl_WEAR); }

fn sk_tiles(c: SkCtx) -> SkSurf {
  var s = sk_tile_base(c);
  let lat = c.kind == SK_OWN_TILES && ((c.x.user.x >> 22u) & 1u) != 0u;
  let mine = lat && c.tag >= ${SUB.near}u && c.tag <= ${SUB.cutnear}u;
  let own = mine && c.vedge >= ${CODE0 - 1}.0;
  //                                                                   
  let marked = own && c.vedge > ${MARK - 0.5};
  let vedge = select(c.vedge, c.vedge - ${MARK}.0, marked)${HD.mid ? ` - select(0.0, ${MIDMARK}.0, own && !marked && c.vedge > ${MIDMARK + CODE0 - 1}.0)` : ''};
  //                                             
  let other = lat && !own;
  let solid = (own && !marked && (c.tag == ${SUB.near}u || c.tag == ${SUB.cutnear}u || c.dense)) || (other && c.dense);
  //                                                                                               
  let edgeP = own && c.tag >= ${SUB.cutfar}u && !(c.dense && c.wrapN == 0);
  let part = c.kind == SK_PTILES;
  let la = length(c.dpx); let lb = length(c.dpy);
  let fpm = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 2e-4, 10.0);   //                 
  let q = c.q; let gx = c.gx; let gy = c.gy; let fp = c.fp;
  let M = tl_mean(c, fpm, select(1.0, ${f(S.flapLift)}, part));
  let far = M.far;
  let geo = 1.0 - mk_ss(${f(S.geoFade[0])}, ${f(S.geoFade[1])}, fpm);
  let dist = tl_dist(fpm); let dc = mix(1.0, ${f(S.dist * S.distGain)}, dist);

  let H = skn_hex(q); let E = skn_edge(H.o);
  let id = skn_wrap(H.c, c.wrapN);
  var d = E.x; var en = E.zw; let k = i32(E.y);
  var joint = select(0.0, 1.0, ((c.mask >> u32(k)) & 1u) != 0u);
  var cutd = c.cutd; var cutn = c.cutn;
  var rolld = c.cutd;
  if (lat) {
    let T = tl_cut(q, c.seed);
    if (edgeP) {
      let v = max(vedge - ${CODE0}.0, 0.0); let hi = floor((v + 0.5) / 512.0);
      cutd = max(v - hi * 512.0, 0.0) / 500.0;
      cutn = select(vec2f(0.0, sign(q.y)), vec2f(-1.0, 0.0), c.wrapN > 0);
      if (T.x < 500.0) { cutn = T.yz; }
      rolld = cutd;
    } else if (T.x < 500.0) {
      rolld = T.x; cutn = T.yz;
      if (other || c.dense || marked) { cutd = T.x; }
    }
  }
  var lim = false; var atCut = false;
  if (q.x - c.lim.x < d) { d = q.x - c.lim.x; en = vec2f(-1, 0); lim = true; joint = 1.0; } else if (c.lim.y - q.x < d) { d = c.lim.y - q.x; en = vec2f(1, 0); lim = true; joint = 1.0; }
  if (cutd < d) { d = cutd; joint = 0.0; en = cutn; atCut = true; }
  d = max(d, 0.0);
  let fe = max(abs(dot(gx, en)) + abs(dot(gy, en)), 1e-5);
  let fmax = max(length(gx), length(gy)); let fmin = max(min(length(gx), length(gy)), 1e-5);
  let nv = saturate(dot(select(c.ng, c.hn, c.hull), c.V));

  //                                                                                                     
  let per = (1.0 - mk_ss(0.18, 0.42, fmin / skn_P)) * (1.0 - mk_ss(0.4, 1.0, fmax / skn_P));
  let limb = mk_ss(${f(S.limb[0])}, ${f(S.limb[1])}, nv);
  let keepT = (1.0 - mk_ss(0.2, 0.5, fe / skn_P)) * (1.0 - mk_ss(0.15, 0.36, fmin / skn_P)) * (1.0 - mk_ss(${f(S.limbFade[0])}, ${f(S.limbFade[1])}, fmax / skn_P)) * limb;

  let org = tl_org(c.seed);
  var chipped = false;
  if (own && !edgeP) { chipped = ((u32(vedge + 0.5) - ${CODE0}u) >> 19u) != 0u; }
  let lv = skn_vis(2.5, fp);
  var lot = vec4f(0.0);
  if (lv > 0.0) { lot = tl_lot(H.c.x, H.ctr.y, c.seed) * lv; }
  let br = lot.w * tl_BROAD * mix(1.0, 0.8, dist);

  //                                                         
  var patchv = 0.3; var bias = 0.0;
  let pv = skn_vis(1.3, fpm);
  if (pv > 0.0) {
    let pc = mix(q, H.ctr, per * (1.0 - 0.6 * dist)) + org;
    patchv = mix(0.3, tl_patch(pc), pv);
    bias = tl_bias(pc) * pv;
  }
  let spread = mix(${f(S.quiet)}, ${f(S.lively)}, patchv);

  let t = tl_id(id, c.seed);
  var tv = t.v; var lean = t.lean;
  var fc = 0.0;
  let kF = per * ${f(S.breakup)} * mix(0.25, 1.0, c.calm) * mix(spread, max(spread, ${f(S.distFloor)}), dist) * dc;
  if (kF > 0.0) { fc = tl_facet(t, c.V2); }
  //                                                                                                 
  let share = 1.0 - mk_step(d, fe * mix(1.4, 2.2, far));
  if (share > 0.01 && joint > 0.5 && !lim && per > 0.0 && !(solid && geo > 0.99)) {
    let t2 = tl_id(skn_wrap(skn_nb(H.c, k), c.wrapN), c.seed);
    tv = mix(tv, t2.v, share); lean = mix(lean, t2.lean, share);
    if (kF > 0.0) { fc = mix(fc, tl_facet(t2, c.V2), share); }
  }
  //                                                
  fc = fc * kF + mix(bias * patchv * ${f(S.patchBias)}, (patchv - 0.25) * ${f(S.distSheen)}, dist) * mix(0.4, 1.0, c.calm) * ${f(S.breakup)};

  let kv = per * mix(1.0, ${f(S.farVary)}, far) * tl_VARY * mix(1.0, spread, mix(0.75, 1.0, far)) * dc;
  //                                                                                                        
  let dlv = c.level + c.ldata.x + c.blend;
  let seated = c.dense && c.ldata.y > 0.5 && (own || other);
  let paint = select(1.0, mk_ss(${f(HD.paintAt[0])}, ${f(HD.paintAt[1])}, dlv), seated);
  //                                                                                        
  var hk = 0.0; var hpx = 1.0;
  ${HD.cheap ? '' : 'if (marked || seated) { hpx = th_px(c); hk = th_k(hpx, fpm); }'}
  let old = paint * (1.0 - hk);   //                                     
  let settle = max(max(far * ${f(S.farSettle)}, 1.0 - per), dist * saturate(1.0 - ${f(S.dist * S.distGain)})) * old;
  var ng = c.ng;
  if (own || other) {
    // quiet tiles follow the hull's curve more closely, so they do not break a reflection into facets
    let flat = (1.0 - patchv) * ${f(S.quietFlat)} * (1.0 - mk_ss(0.004, 0.02, 1.0 - dot(ng, c.hn)) * select(0.0, 1.0, solid));
    ng = normalize(mix(ng, c.hn, max(settle, flat * old)));
    if (hk > 0.0) {
      //                                                                                                 
      let tl = th_tilt(id, c.seed) * select(1.0, 0.5, edgeP);
      let fn0 = normalize(c.hn - c.B * (H.o.y * c.scale / skn_R));
      ng = normalize(mix(ng, sk_bend(c, fn0, tl), hk * paint));
    }
  }
  var col = M.col * (1.0 + (tv.x * 0.05 + lot.x * 0.025) * kv + br * 0.04);
  var r = M.r + (tv.y + lot.y * 0.47) * ${f(S.roughVary)} * kv - br * ${f(S.broadRough)};
  let gloss = 1.0 + tv.z * ${f(S.sheenVary)} * kv + br * ${f(S.broadSheen)};
  var f0 = M.f0 * gloss; let keep = tl_KEEP * gloss;
  let lost = tl_TILT * 0.7 * settle;
  r = sqrt(sqrt(r * r * r * r + 2.0 * lost * lost));
  var sl = lean * tl_TILT * (1.0 - settle) * tl_VARY * mix(${f(S.quietLean)}, 1.0, patchv) * old;

  //                                                               
  if (rolld < ${f(S.rollW * 1.5)}) {
    //                                                                                     
    let al = dot(q, vec2f(-cutn.y, cutn.x));
    let w1 = mk_vn(vec2f(al / 0.9, 3.0 + sign(q.y)), 621u) - 0.5;
    let w2 = mk_vn(vec2f(al / 0.23, 7.0 + sign(q.y)), 622u) - 0.5;
    let vary = ${f(S.rollVary)};
    let rw = ${f(S.rollW)} * (1.0 + vary * (w1 * 1.1 + w2 * 0.3));
    let u = 1.0 - saturate(rolld / rw);
    let rk = max(0.0, 1.0 + vary * (w1 * 1.2 - w2 * 0.6 + (t.r.x - 0.5) * 0.8 * per));
    sl -= cutn * ${f(S.rollK)} * rk * u * u * (3.0 - 2.0 * u) * (1.0 - 0.6 * far) * old;
  }
  if (hk > 0.0 && rolld < ${f(HD.taper + 0.01)}) { sl -= cutn * th_ramp(max(rolld, 0.0)) * hk * paint; }

  let gk = 1.0 / sqrt(max(c.scale, 0.2));
  //                                               
  let cr = tl_CR * gk;
  var Rn = tl_round(H.o, E.zw, cr);
  var dr = Rn.d; var rn = Rn.n;
  if (lim || atCut || joint < 0.5) { dr = d; rn = en; Rn.w = 0.0; }

  let near = 1.0 - mk_ss(0.003, 0.012, fpm);
  if (near > 0.0) {
    //                                                                                                               
    let h = t.r;
    let an = h.x * 6.2831853; let cs = vec2f(cos(an), sin(an));
    let g1 = skn_vis(0.008, fpm);
    if (g1 > 0.0) {
      let tq = vec2f(dot(H.o, cs), dot(H.o, vec2f(-cs.y, cs.x))) + h.yz * 5.0;
      let p1 = skn_nd(tq * 190.0, 43u);
      let gg = p1.yz * ${f(S.grain)} * g1;
      sl += cs * gg.x + vec2f(-cs.y, cs.x) * gg.y;
      r += p1.x * 0.01 * g1;
    }
    r += dot(H.o, cs) / (skn_P * 0.5) * 0.012 * (h.w - 0.3) * near;
  }

  //                                                           
  var chipC = 0.0;
  if (chipped && !solid && per > 0.0) {
    let ca = floor(t.r.z * 6.0) * 1.0471976; let cp = vec2f(cos(ca), sin(ca)) * skn_P * 0.57735;
    let sz = 0.012 + 0.012 * t.r.w;
    chipC = mk_step(sz - length(H.o - cp), max(fp, 0.002)) * per;
    col = mix(col, tl_BODY, chipC * 0.8); r = mix(r, 0.9, chipC); f0 = mix(f0, 0.03, chipC);
  }

  //                                                                                      
  let mid = H.ctr + E.zw * skn_P * 0.5;
  let er = tl_er(mid, c.seed);
  let g = tl_G * gk * (1.0 + ${f(S.gapVary)} * (2.0 * er.x - 1.0));
  //                                                                                                            
  let slant = ${f(S.slant)} * select(1.0, 0.5, c.dense);
  let drawn = select(1.0, max(1.0 - geo, slant * mk_ss(0.8, 3.0, fe / (tl_G * 2.0))), solid) * old;
  var cov = tl_MEAN; var edgeK = 0.0; var shown = tl_MEAN * drawn; var amt = 1.0; var halo = 0.0;
  let closeK = 1.0 - mk_ss(0.03, 0.08, fmax / skn_P);
  //                                                               
  let inner0 = closeK >= 1.0 && d > max(0.07, fmax * 3.0 + 0.04);
  if (inner0) { cov = mix(tl_MEAN, 0.0, keepT); shown = mix(tl_MEAN * drawn, 0.0, keepT); }
  else if (keepT > 0.0 && old <= 0.0) { cov = mix(tl_MEAN, 0.0, keepT); shown = 0.0; }
  else if (keepT > 0.0) {
    let area = tl_area(mid + org);
    let a1 = tl_joint(er, area);
    amt = a1;
    if (Rn.w > 0.0) { amt = mix(a1, tl_joint(tl_er(H.ctr + Rn.n2 * skn_P * 0.5, c.seed), area), Rn.w); }
    let run = tl_run(q + org, fp);
    amt *= run;
    let fr = max(abs(dot(gx, rn)) + abs(dot(gy, rn)), 1e-5);
    //                                                   
    var acc = 0.0; var acc2 = 0.0;
    let hold = ${f(S.hold)};
    if (closeK > 0.0) {
      let gw = max(g * ${f(S.drawW)}, min(fr * 0.5, g * hold));
      let wgt = mix(1.0, ${f(S.holdK)}, saturate((gw / g - 1.0) / max(hold - 1.0, 1e-3)));
      let sw = max(fr * 1.8, ${f(S.soft)} * gk);
      //                                                                                         
      let inner = mix(${f(S.pocket)}, 1.0, mk_ss(-gw - sw * 0.6, -gw * 0.2, dr));
      let cn = tl_soft(dr - gw * 0.3 * saturate(Rn.w * 3.0), gw, sw) * inner * min(1.0, 2.0 * gw / max(sw, 1e-5) + 0.35) * wgt * joint;
      acc = cn; acc2 = cn * drawn;
    }
    if (closeK < 1.0) {
      //                                                                                                                   
      var b1 = 0.0; var b2 = 0.0; var am = 0.0; var aw = 0.0;
      for (var j = 0; j < 3; j++) {
        let nj = tl_n[j]; let a = dot(H.o, nj); let dj = max(skn_P * 0.5 - abs(a), 0.0);
        let fj = max(abs(dot(gx, nj)) + abs(dot(gy, nj)), 1e-5);
        let kj = u32(select(j, j + 3, a < 0.0));
        let hj = max(g * ${f(S.drawW)}, min(fj * 0.5, g * hold));
        let wgt = mix(1.0, ${f(S.holdK)}, saturate((hj / g - 1.0) / max(hold - 1.0, 1e-3)));
        let alj = abs(dot(H.o, vec2f(-nj.y, nj.x)));
        let seg = mk_step(skn_P * 0.2887 + hj - alj, fj * 1.5);
        var on = select(0.0, 1.0, ((c.mask >> kj) & 1u) != 0u);
        let sj = select(nj, -nj, a < 0.0);
        //                                                      
        if (cutd < 100.0) { on *= mk_ss(0.0, 0.02, cutd - dot(sj * skn_P * 0.5 - H.o, cutn)); }
        let cj = mk_line(dj, hj, fj * 2.4) * wgt * seg * on;
        if (cj > 0.002) {
          let dj2 = select(1.0, max(1.0 - geo, slant * mk_ss(0.8, 3.0, fj / (tl_G * 2.0))), solid);
          am += cj * tl_joint(tl_er(H.ctr + sj * skn_P * 0.5, c.seed), area); aw += cj;
          b1 += cj * (1.0 - b1); b2 += cj * dj2 * (1.0 - b2);
        }
      }
      if (lim) { let cl = mk_line(d, max(g, min(fe * 0.5, g * hold)), fe * 2.0) * 0.6; b1 = max(b1, cl); b2 = max(b2, cl * drawn); }
      acc = mix(b1, acc, closeK); acc2 = mix(b2, acc2, closeK);
      if (aw > 0.0) { amt = mix(am / aw * run, amt, closeK); }
    }
    //                                                                              
    var knot = 0.0;
    let kk = (1.0 - mk_ss(0.008, 0.02, fpm)) * joint * old;
    if (kk > 0.0 && d < 0.04 && !lim) {
      let J = tl_junc(H, c.seed);
      let kr = ${f(S.knotR)} * gk * (0.75 + 0.5 * J.y);
      let kw = max(kr, fr * 0.8);
      knot = (1.0 - mk_ss(kw * 0.3, kw * 1.25, J.x)) * kk * saturate(J.z) * min(1.0, kr / kw + 0.3) * mix(0.5, 1.0, saturate(a1));
      amt = mix(amt, ${f(S.knotGain)} * (0.8 + 0.4 * J.y), saturate(knot * 1.3));
    }
    cov = mix(tl_MEAN, max(acc, knot), keepT);
    shown = mix(tl_MEAN * drawn, max(acc2, knot * max(drawn, select(1.0, 0.6, c.dense))), keepT);
    //                                                                
    let hw = ${f(S.haloW)} * gk;
    let hlk = joint * keepT * (1.0 - mk_ss(0.005, 0.014, fpm)) * old;
    if (hlk > 0.0 && d < 0.05) {
      //                                                                                                       
      //                                                                    
      let Rh = tl_round(H.o, E.zw, cr * 1.3);
      let dh = select(Rh.d, d, lim);
      halo = (1.0 - mk_ss(0.0, hw + fr, dh - g)) * mk_ss(-hw - fr, 0.0, dh - g) * hlk * mix(0.8, 1.4, drawn);
      if (solid && !lim) {
        let cw = max(g * 1.3, min(fr * 0.6, g * 4.0));
        let ring = tl_soft(abs(dr - cw * 0.6), cw, max(fr * 1.6, 0.004)) * hlk * mk_ss(0.0, 0.12, Rn.w) * (1.0 - 0.6 * drawn);
        shown = max(shown, ring * 0.95);
        let pk = (1.0 - mk_ss(-cw * 2.0 - fr, -cw, dr)) * hlk * mk_ss(0.0, 0.15, Rn.w) * (1.0 - knot);
        f0 *= 1.0 - 0.5 * pk; col *= 1.0 - 0.3 * pk;
      }
    }
    //                                                                  
    let bw = clamp(fr * 1.5, tl_BEV, skn_P * 0.2);
    let bt = saturate(1.0 - (dr - g) / bw); let bk = bt * bt * (3.0 - 2.0 * bt);
    let hold1 = max(tl_BEV / bw, 0.6) * keepT * joint * drawn * dc;
    sl -= rn * mix(0.2 * (tl_BEV / bw) + 0.04, 0.08, far) * bk * hold1;
    let ld = normalize(c.L2.xy * 0.7 - c.V2.xy * 0.5 + vec2f(0.3, 0.2));
    edgeK = dot(rn, ld) * bk * hold1 * far;
    col *= 1.0 + 0.15 * edgeK;
    r += 0.06 * bk * drawn * dc + 0.04 * halo;
  }
  let gc = M.felt * mix(1.0, amt, keepT * (1.0 - 0.4 * far)) * mix(1.0, M.lift, mix(0.5, 0.3, far)) * ${f(S.drawGain)} * mix(tl_face(nv) * tl_rk(c), 1.0, dist);
  let gcK = mix(1.0, ${f(S.distGrid)}, dist);
  let c2 = saturate(shown * mix(${f(S.grid)}, ${f(S.farGrid)}, far) * gcK) * old;

  //                                                            
  var gl = fc * (1.0 - cov) * old;
  //                                                                                            
  var ls = 0.0;
  let lsk = dist * ${f(S.lotSheen)};
  if (lsk > 0.0) {
    ls = tl_lotsheen(mix(q, H.ctr, 0.5 * per) + org, c.V2) * lsk * (1.0 + 0.5 * (tv.z + t.r.w - 0.5) * per);
    ls = max(ls, 0.0);
    gl += ls * 1.0 * (1.0 - 0.7 * cov);
    col *= 1.0 + 3.0 * ls;
  }
  r -= 0.055 * gl;
  f0 = clamp(f0 * (1.0 + 0.5 * gl), mix(0.02, 0.02 * ${f(S.distF0)}, dist), 0.14);
  col *= 1.0 + 0.1 * gl;
  col = mix(col, gc, saturate(halo * halo * ${f(S.halo)}));
  col = mix(col, gc, c2);
  var sh = saturate(c2 * 1.5) * ${f(S.feltShade * 0.7)} * mix(tl_rs(c), 0.5, far);
  var hcav = 1.0; var hocc = 1.0; var hrel = 0.0;
  if (hk > 0.0) {
    //                                                                                   
    let wk = hk * select(1.0, max(paint, ${f(HD.sub)} * mk_ss(${f(HD.subAt[0])}, ${f(HD.subAt[1])}, fe / (th_HW * 2.0))), seated);
    let sk = hk * paint;
    let reach = max(select(0.02, ${f(Math.max(0.03, HD.shW + 0.03))}, sk > 0.0), fmax * 1.5);
    if (wk > 0.0 && d < reach && !lim) {
      let V2h = vec3f(dot(c.V, c.T), dot(c.V, c.B), dot(c.V, c.hn));
      let L2h = vec3f(dot(c.L, c.T), dot(c.L, c.B), dot(c.L, c.hn));
      let hot = select(0.0, th_hot(c.h.x, abs(q.y)), q.y < 0.0);
      let drift = th_n2(q / 0.6, c.seed + 57u);
      //                                      
      let ex = ${f(HD.open)} * ${HD.rich ? 'mk_ss(0.85, 0.95, fract(er.w * 7.13 + er.y * 3.1)) * ' : ''}select(0.0, select(0.5, 1.0, hot > ${f(HD.openAt[1])}), hot > ${f(HD.openAt[0])});
      //                                                               
      let a = abs(H.o); let sx = select(-1.0, 1.0, H.o.x >= 0.0); let sy = select(-1.0, 1.0, H.o.y >= 0.0);
      let ax = a.y < a.x * 0.57735;
      let isK = ax == (sx > 0.0);
      let Rh = tl_round(H.o, E.zw, select(${f(HD.corner)}, ${f(HD.knotCorner)}, isK));
      var acc = 0.0; var dk = 0.0; var jc = vec3f(0.0); var js = 0.0; var jv = 1.0;
      let wide = ${HD.noFan ? '0.0' : 'mk_ss(0.005, 0.011, fmax)'};
      let f1 = max(abs(dot(gx, Rh.n)) + abs(dot(gy, Rh.n)), 1e-5);
      let on1 = select(1.0, mk_ss(0.0, 0.01, cutd), cutd < 100.0);
      if (wide < 1.0 && Rh.d < f1 * 1.5 + 0.012) {
        let A = th_cover(Rh.d, Rh.n, th_joint(mid, c.seed, hot, drift), V2h, L2h, f1, ex);
        acc = A.cov * on1; dk = A.dark * on1; jc = A.col; js = A.sh; jv = A.cav;
      }
      if (wide > 0.0) {
        //                                                                         
        var b1 = 0.0; var b2 = 0.0; var c3 = vec3f(0.0); var s3 = 0.0; var v3s = 0.0; var w3 = 0.0;
        for (var j = 0; j < 3; j++) {
          let nj = tl_n[j]; let aj = dot(H.o, nj); let dj = max(skn_P * 0.5 - abs(aj), 0.0);
          let fj = max(abs(dot(gx, nj)) + abs(dot(gy, nj)), 1e-5);
          if (dj > fj * 1.3 + 0.008) { continue; }
          let sj = select(nj, -nj, aj < 0.0);
          let alj = abs(dot(H.o, vec2f(-nj.y, nj.x)));
          var on = mk_step(skn_P * 0.2887 + th_HW - alj, fj * 1.2);
          if (cutd < 100.0) { on *= on1 * mk_ss(-0.01, 0.01, cutd - dot(sj * skn_P * 0.5 - H.o, cutn)); }
          let A = th_cover(dj, sj, th_joint(H.ctr + sj * skn_P * 0.5, c.seed, hot, drift), V2h, L2h, fj, ex);
          let cj = A.cov * on;
          b1 += cj * (1.0 - b1); b2 += A.dark * on * (1.0 - b2);
          c3 += A.col * cj; s3 += A.sh * cj; v3s += A.cav * cj; w3 += cj;
        }
        if (w3 > 1e-5) {
          let m = select(wide, 1.0, acc <= 0.0);
          jc = mix(jc, c3 / w3, m); js = mix(js, s3 / w3, m); jv = mix(jv, v3s / w3, m);
        }
        acc = mix(acc, b1, wide); dk = mix(dk, b2, wide);
      }
      if (isK && hot < 0.5 && !edgeP) {
        let dj = length(H.o - select(vec2f(0.5 * sx, 0.8660254 * sy), vec2f(sx, 0.0), ax) * skn_P * 0.57735);
        let kr = ${f(HD.knotR)}; let kw = max(kr, fmax * 0.5);
        let kn = (1.0 - mk_ss(kw * 0.5, kw * 1.3, dj)) * min(1.0, kr * kr / (kw * kw) + 0.15);
        if (kn > 0.01) { jc = mix(select(th_FELT * ${f(HD.knot)}, jc, acc > 0.0), th_FELT * ${f(HD.knot)}, kn); js *= 1.0 - kn; jv = mix(jv, 1.0, kn); acc = max(acc, kn); }
      }
      ${
        HD.shD > 0 && HD.shW > 0
          ? `//                                                                         
      if (sk > 0.0) {
        let tr = skn_r4(skn_h(H.c, c.seed + 2511u));
        let ea = tr.z * 6.2832; let side = 0.5 + 0.5 * dot(Rh.n, vec2f(cos(ea), sin(ea)));
        let w0 = ${f(HD.shW)} * ${HD.RS ? `mix(${f(HD.RS.wLo)}, ${f(HD.RS.wHi)}, tr.x) * mix(${f(HD.RS.sLo)}, 1.0, side)` : 'mix(0.75, 1.0, tr.x) * mix(0.8, 1.0, side)'};
        let d0 = ${f(HD.shD)} * ${HD.RS ? `mix(${f(HD.RS.dLo)}, ${f(HD.RS.dHi)}, tr.y) * mix(${f(HD.RS.tLo)}, 1.0, side)` : 'mix(0.7, 1.0, tr.y) * mix(0.75, 1.0, side)'};
        let w = max(w0, f1 * 1.5);
        let dd = max(Rh.d - th_HW - ex - ${f(HD.round)}, 0.0);
        let u = 1.0 - saturate(dd / w);
        if (u > 0.0) {
          let on = sk * select(1.0, mk_ss(${f(HD.taper * 0.8)}, ${f(HD.taper + 0.03)}, cutd), cutd < 100.0);
          let slp = d0 * (3.0 * u - 1.5 * u * u) / w * (w0 / w) * on;
          let n1 = normalize(ng + (c.T * Rh.n.x + c.B * Rh.n.y) * slp);
          let up = L2h.z; let acr = dot(L2h.xy, Rh.n);
          let foot = d0 * (1.5 * u * u - 0.5 * u * u * u);
          let run = dd + ${f(HD.gap + HD.round)} + w0 * 0.5;
          let lit = mk_ss(0.0, 0.1, up);
          var occ = 0.0;
          if (acr > 0.01) { let pen = 0.0004 + f1 * 0.3; occ = smoothstep(-pen, pen, foot - run / acr * max(up, 0.0)) * lit; }
          sh = max(sh, occ * 0.7 * on);
          let cv = u * u * on * saturate(d0 / 0.003 + 0.3);
          hcav *= 1.0 - 0.25 * cv; hocc = 1.0 - 0.2 * cv;
          hrel = clamp((dot(n1, c.L) - dot(ng, c.L)) / max(up, 0.2), -1.0, 1.2) * lit * (1.0 - occ * 0.7);
          col = max(col * (1.0 + ${f(0.8 * HD.shGain)} * hrel) + vec3f(0.97, 0.985, 1.0) * ${f(HD.shLift)} * max(hrel, 0.0) * M.lift, vec3f(0.0));
          ng = n1;
        }
      }`
          : ''
      }
      let cf = saturate(acc) * wk; let cd = saturate(dk) * wk;
      //                                                                               
      let eq = mix(1.0, 1.0 / mix(1.0, 1.0 / M.lift, 0.8), mk_ss(0.0, 0.15, L2h.z));
      col = mix(col, jc * eq, cf);
      r = mix(r, 0.95, cf); f0 = mix(f0, 0.025, cf);
      f0 *= 1.0 - 0.8 * cd; col *= 1.0 - 0.6 * cd;
      sh = max(sh, max(js * cf, cd * 0.8));
      hcav *= (1.0 - cf * (1.0 - jv)) * (1.0 - 0.85 * cd);
      hrel *= 1.0 - cf;
    }
  }
  let jm = c2 * mix(1.0, 0.4, far);
  r = mix(r, 0.7, jm * 0.6); f0 = mix(f0, 0.025, jm);

  //                                                             
  var sun = (1.0 + 0.04 * gl) * (1.0 + 0.06 * edgeK);
  if (kF > 0.0 && c.calm > 0.0 && dot(ng, c.L) > 0.0) {
    let n2 = normalize(ng + (c.T * lean.x + c.B * lean.y) * 0.1);
    let H1 = normalize(c.L + c.V); let a2 = r * r * r * r;
    let c1 = max(dot(ng, H1), 0.0); let cc = max(dot(n2, H1), 0.0);
    let d1 = c1 * c1 * (a2 - 1.0) + 1.0; let d2 = cc * cc * (a2 - 1.0) + 1.0;
    sun *= mix(1.0, clamp((d1 * d1) / (d2 * d2), 0.6, 1.8), saturate(kF) * c.calm * mk_ss(0.08, 0.4, (a2 * a2) / (d1 * d1)) * old);
  }

  s.albedo = col;
  s.rough = r; s.f0 = f0; s.n = ng; s.slope = sl; s.selfShadow = sh;
  s.coat = tl_coat(saturate(M.coat * (1.0 + 0.8 * gl)) * (1.0 - cov) + select(0.0, ${f(S.flapCoat)} * (1.0 - cov), part)); s.coatRough = ${f(S.coatRough)};
  if (solid) { s.cavity = mix(1.0, c.ao, max(geo, 1.0 - paint)); s.occl = 1.0 / max(mix(c.ao, 1.0, max(geo, 1.0 - paint)), 0.2); }
  s.cavity *= hcav; s.occl *= hocc;
  s.id = id; s.rnd = t.r;
  s.occl *= mix(1.0, ${f(S.distSky)}, dist) * (1.0 + ${f(S.lotSky)} * ls);
  s.aux = vec4f(d * c.scale, cov * gcK, max(tl_wear(c, t.r), chipC), saturate(per * dc));
  //                                                                            
  var o = tl_out(c, s, keep * max(sun, 1.0), M.lift, min(sun, 1.0));
  if (hrel != 0.0) { o.keep = clamp(o.keep * (1.0 + ${f(HD.shSheen)} * hrel), 0.0, 0.99); }
  return o;
}

//                                                                                                         
fn sk_tile_cap(c: SkCtx) -> SkSurf {
  var s = sk_tile_base(c);
  let fp = c.fp; let M = tl_mean(c, fp, 1.0);
  let len = max(c.extra.x, 0.1); let R0 = max(c.extra.y, 0.2);
  let fromTip = len - c.uv.x; let ang = c.uv.y / 0.5;
  let rows = max(2.0, round((len - 0.16) / 0.2)); let rh = (len - 0.16) / rows;
  let t0 = fromTip - 0.16;
  var d = abs(t0); var en = vec2f(1.0, 0.0); var id = vec2i(-1, 0);
  if (t0 > 0.0) {
    let ri = min(floor(t0 / rh), rows - 1.0);
    let rm = R0 * sin(min(1.5, (0.16 + (ri + 0.5) * rh) / len * 1.3)) / sin(1.3);
    let n = max(6.0, round(6.2831853 * rm / 0.2));
    let a = (ang / 6.2831853 + 0.5) * n + 0.5 * (ri % 2.0);
    let rHere = R0 * sin(min(1.5, fromTip / len * 1.3)) / sin(1.3);
    let fa = fract(a) - 0.5;
    let da = (0.5 - abs(fa)) / n * 6.2831853 * rHere;
    let d0 = t0 - ri * rh; let d1 = (ri + 1.0) * rh - t0;
    if (da < min(d0, d1)) { d = da; en = vec2f(0.0, sign(fa)); } else { d = min(d0, d1); en = vec2f(select(-1.0, 1.0, d0 < d1), 0.0); }
    id = vec2i(i32(ri), ((i32(floor(a)) % i32(n)) + i32(n)) % i32(n));
  }
  d = max(d, 0.0);
  let per = 1.0 - mk_ss(0.18, 0.45, fp / 0.2);
  let t = tl_id(id, 370u);
  let spread = mix(${f(S.quiet)}, ${f(S.lively)}, tl_patch(vec2f(fromTip, ang * R0) + vec2f(200.0)));
  let dc = mix(1.0, ${f(S.dist)}, tl_dist(fp));
  let kv = per * mix(1.0, ${f(S.farVary)}, M.far) * tl_VARY * spread * dc;
  let g = tl_G; let gw = max(g, min(fp * 0.5, g * ${f(S.hold)}));
  let cov = mix(tl_MEAN, mk_line(d, gw, fp * 2.2) * mix(1.0, ${f(S.holdK)}, saturate((gw / g - 1.0) / ${f(Math.max(S.hold - 1, 0.01))})), per);
  let gl = tl_facet(t, c.V2) * per * ${f(S.breakup)} * spread * dc * mix(0.35, 1.0, mk_ss(0.003, 0.009, fp)) * (1.0 - cov);
  let gloss = 1.0 + t.v.z * ${f(S.sheenVary)} * kv;
  var col = M.col * (1.0 + t.v.x * 0.05 * kv + 0.1 * gl);
  var r = M.r + t.v.y * ${f(S.roughVary)} * kv - 0.055 * gl;
  let c2 = saturate(cov * mix(${f(S.grid)}, ${f(S.farGrid)}, M.far) * mix(1.0, ${f(S.distGrid)}, tl_dist(fp)));
  col = mix(col, M.felt * mix(1.0, tl_joint(skn_r4(skn_h(id, 377u)), 0.5), per * 0.7) * ${f(S.drawGain)} * mix(1.0, M.lift, mix(0.5, 0.3, M.far)), c2);
  let bw = clamp(fp * 1.5, tl_BEV, 0.04); let bt = saturate(1.0 - (d - g) / bw);
  s.albedo = col;
  s.rough = mix(r, 0.7, c2 * 0.6);
  s.f0 = mix(clamp(M.f0 * gloss * (1.0 + 0.5 * gl), 0.02, 0.14), 0.025, c2);
  s.coat = saturate(M.coat * (1.0 + 0.8 * gl)) * (1.0 - cov); s.coatRough = ${f(S.coatRough)};
  s.slope = (t.lean * tl_TILT * per * (1.0 - M.far * ${f(S.farSettle)}) - en * 0.1 * bt * bt * per) * dc;
  s.selfShadow = saturate(c2 * 1.5) * ${f(S.feltShade * 0.7)};
  let rad = normalize(vec3f(0.0, c.pos.yz) + vec3f(0.0, 1e-6, 0.0));
  s.coat = tl_coat(s.coat + ${f(S.flapCoat)} * (1.0 - mk_ss(0.6, 0.85, dot(c.ng, rad))) * (1.0 - cov));
  skn_calm = mk_ss(0.003, 0.009, fp);
  s.id = id + vec2i(4000, 0); s.rnd = t.r;
  s.occl *= mix(1.0, ${f(S.distSky)}, tl_dist(fp));
  s.aux = vec4f(d, cov * dc, tl_wear(c, t.r), saturate(per * dc));
  return tl_out(c, s, tl_KEEP * gloss, M.lift, 1.0);
}

fn sk_tile_side(c: SkCtx) -> SkSurf {
  var s = sk_tile_base(c);
  let fp = c.fp; let M = tl_mean(c, fp, 1.0);
  let geo = 1.0 - mk_ss(${f(S.geoFade[0])}, ${f(S.geoFade[1])}, fp);
  let code = u32(max(c.vedge, 0.0) + 0.5);
  let q = c.uv;
  let hb = vec2f(c.h.x, sk_belly(c.h));
  var col = M.col; var r = M.r; var f0 = M.f0; var cav = 1.0; var sh = 0.0; var n = c.ng; var lf = M.lift;
  var gap = 0.0; var wear = saturate(c.heat * 0.85 * 0.5 * tl_WEAR);
  let H0 = skn_hex(hb);
  var id = H0.c; var rnd = skn_r4(skn_h(H0.c, 101u));
  let isF = c.tag == ${SUB.felt}u; let isW = c.tag == ${SUB.wall}u;
  let foreign = !isF && !isW && c.tag != ${SUB.chip}u && c.tag != ${SUB.rim}u && (c.kind == SK_FELT || (c.tag == 0u && c.vedge < 1.5));
  if (isF || isW || foreign) {
    //                                                                                  
    let b = f32(code & 255u) / 255.0; let knot = select(0.0, f32((code >> 16u) & 1u), isF);
    //                                                                      
    let dense = ((c.x.user.x >> 4u) & 0xffffu) != c.tag;
    var amt = max(0.1, b * 2.0);
    var p = hb + vec2f(80.0); var kn = 0.0; var pk = 0.0;
    let L = tl_lat(c);
    if (L.z > 0.5) {
      let H = skn_hex(L.xy); let E = skn_edge(H.o);
      let org = tl_org(tl_SEED0);
      let mid = H.ctr + E.zw * skn_P * 0.5;
      let area = tl_area(mid + org);
      let R = tl_round(H.o, E.zw, tl_CR);
      amt = tl_joint(tl_er(mid, tl_SEED0), area);
      if (R.w > 0.0) { amt = mix(amt, tl_joint(tl_er(H.ctr + R.n2 * skn_P * 0.5, tl_SEED0), area), R.w); }
      p = L.xy + org;
      let J = tl_junc(H, tl_SEED0);
      let kr = ${f(S.knotR)} * (0.75 + 0.5 * J.y);
      kn = (1.0 - mk_ss(kr * 0.4, max(kr, fp) * 1.3, J.x)) * saturate(J.z);
      pk = (1.0 - mk_ss(-0.006, -0.0015, R.d)) * (1.0 - kn);
      id = H.c; rnd = skn_r4(skn_h(H.c, tl_SEED0));
    }
    amt = mix(amt * tl_run(p, fp), 0.6 + 0.6 * b, knot * select(1.0, 0.0, L.z > 0.5));
    if (dense && isF) { amt *= mix(1.0, 0.75 + 0.5 * b, 0.5 * (1.0 - knot)); }
    amt = mix(amt * mix(1.0, ${f(S.pocket)}, pk), ${f(S.knotGain)} * (0.85 + 0.3 * b), kn * mix(0.5, 1.0, saturate(amt)));
    let hn0 = c.hn;
    //                                                     
    let comp = tl_face(saturate(dot(hn0, c.V))) * tl_rk(c) * select(1.0, ${f(G.denseGain || 1)} * select(1.0, ${f(S.denseWall)}, isW) * mix(${f(S.denseSlant)}, 1.0, mk_ss(0.55, 0.9, dot(hn0, c.V))), dense);
    n = normalize(mix(c.hn, c.ng, geo));
    gap = 1.0;
    if (isW) {
      //                                                          
      col = mix(mix(M.col, M.felt, 0.2), mix(M.col * 1.3, M.felt * ${f(S.wallGain)} * amt, mk_ss(0.0002, 0.0014, q.y)) * comp, geo);
      r = mix(M.r, 0.8, geo); f0 = 0.03; cav = mix(1.0, c.ao, geo);
      sh = ${f(S.feltShade)} * geo * tl_rs(c);
    } else {
      //                                                           
      var fv = 0.5;
      if (geo > 0.0) { fv = mix(0.5, mk_vn(p * 60.0, 63u) * 0.6 + mk_vn(p * 380.0, 61u) * 0.4, geo); }
      let c0 = M.felt * amt * (0.75 + 0.5 * fv) * mix(0.6, 1.15, c.ao) * comp;
      col = mix(mix(M.col, M.felt, 0.25), c0, select(geo, 0.6, foreign));
      r = mix(M.r, 0.95, geo); f0 = mix(M.f0, 0.025, geo); cav = mix(1.0, c.ao, geo);
      lf = mix(M.lift, 1.0, geo);
      //                                         
      sh = ${f(S.feltShade)} * geo * tl_rs(c);
    }
  } else if (c.tag == ${SUB.chip}u) {
    let gr = mk_vn(q * 500.0, 71u) * 0.6 + mk_vn(q * 1300.0, 72u) * 0.4;
    let g = skn_nd(q * 400.0, 73u);
    col = mix(M.col * 2.0, tl_BODY * (0.8 + 0.4 * gr) * mix(1.0, 0.75, saturate(tl_WEAR * 0.5)), max(geo, 0.3));
    r = 0.9; f0 = 0.03; cav = c.ao; lf = 1.0; wear = 1.0;
    s.slope = g.yz * 0.12 * geo;
  } else {
    //                             
    col = M.col * 1.2; r = tl_R + 0.15; f0 = tl_F0; cav = c.ao;
  }
  ${
    G.hand && !HD.cheap
      ? `//                                                                                           
  if ((isF || isW) && c.ldata.y > 0.5) {
    let L = tl_lat(c);
    let hk = th_k(th_px(c), fp) * ${f(HD.side)};
    if (L.z > 0.5 && hk > 0.0) {
      let H = skn_hex(L.xy); let E = skn_edge(H.o);
      let mid = H.ctr + E.zw * skn_P * 0.5;
      let J = th_joint(mid, tl_SEED0, select(0.0, th_hot(c.h.x, abs(mid.y)), mid.y < 0.0), th_n2(mid / 0.6, tl_SEED0 + 57u));
      let sky = th_HW / sqrt(th_HW * th_HW + J.x * J.x);
      let eq = mix(1.0, 1.0 / mix(1.0, 1.0 / lf, 0.8), mk_ss(0.0, 0.15, dot(c.hn, c.L)));
      let tone = select(J.y, ${f(HD.knot)}, ((code >> 16u) & 1u) != 0u);
      let fc = th_FELT * tone * mix(1.0, ${f(HD.burnt)}, mk_ss(0.0018, 0.006, J.x)) * mix(0.5, 1.0, sky) * eq;
      col = mix(col, select(fc, M.col * mix(1.0, lf / M.lift, 0.8), isW), hk);
      sh = mix(sh, select(0.15, 0.6, isW || J.x > 0.004), hk);
    }
  }`
      : ''
  }
  s.albedo = col; s.rough = r; s.f0 = f0; s.cavity = cav; s.n = n; s.selfShadow = sh;
  s.occl = 1.0 / max(c.ao, 0.2);
  s.id = id; s.rnd = rnd;
  s.aux = vec4f(0.0, gap, wear, 1.0 - mk_ss(0.18, 0.42, fp / skn_P));
  return tl_out(c, s, tl_KEEP, lf, 1.0);
}

//                                               
fn sk_ablative(c: SkCtx) -> SkSurf {
  var s = sk_tile_base(c);
  let seg = floor((c.q.x - skn_W0) / (skn_RING * 0.5));
  let id = vec2i(i32(seg), select(0, 1, c.h.y > 0.0));
  let rr = skn_r4(skn_h(id, 322u));
  let n1 = mk_vn(c.q * vec2f(3.0, 9.0), 321u) - 0.5;
  let dj = (fract((c.q.x - skn_W0) / (skn_RING * 0.5) + 0.5) - 0.5) * skn_RING * 0.5;
  let j = skn_line(dj, 0.003, c.fp, 3.0);
  s.albedo = mix(skn_ABL * (1.0 + n1 * 0.3 + (rr.x - 0.5) * 0.15), tl_FELT * 0.5, j * 0.6);
  s.rough = 0.7 + n1 * 0.1; s.f0 = 0.025;
  s.id = id; s.rnd = rr; s.aux = vec4f(abs(dj), j, tl_wear(c, rr), skn_vis(skn_RING * 0.5, c.fp));
  return tl_out(c, s, tl_KEEP, 1.0, 1.0);
}
`;
}
