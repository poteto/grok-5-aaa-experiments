import { seatCode } from './seatshade.js';
import { richCode, TUNE } from './rich.js';
import { MTUNE, NV } from './macro.js';
import { SEAT } from './seat.js';
import { WTAB, QN, QSTEP, DSTEP } from './pack.js';
const f = (v) => (+v).toFixed(6);
export const TAG = { detail: 0xd702 };
/*                                                                                              */
export function denseCode(S, SUB, o = {}) {
  const K = o.strength ?? 1,
    fs = S.feltShade ?? 0.42;
  const gf = S.geoFade || [0.003, 0.008];
  const E = o.errors || [0, 0.0021, 0.0036, 0.006];
  const ks = 0.45 + 0.55 * Math.max(0, Math.min(2.5, K));
  const M = !!S.feltMatched;
  const sat = Math.max(0, o.satin ?? 0),
    dull = Math.max(0, o.edgeDull ?? sat);
  const own = M && (S.cornerShade ?? 0) >= 0.04;
  const glint = (o.glint ?? 1) * Math.pow(Math.max(0, Math.min(K, 2.5)), 1.3) * Math.max(0.35, 1 - 0.22 * dull);
  const share = o.glintShare ?? (own ? 0.14 : 0.22);
  o.unpaintOn = !own || o.unpaint !== undefined || o.soften !== undefined;
  const gain = M ? (o.gain ?? 0.45) / 0.45 : (o.gain ?? 0.45);
  const felt = S.felt || [0.19, 0.19, 0.18],
    feltK = M ? 0.4 * gain : (0.2 * gain) / 0.45;
  const v3 = (c, k = 1) => `vec3f(${c.map((v) => f(v * k)).join(', ')})`;
  const r0 = (S.rough ?? 0.27) + (M ? 0.07 * (S.satin ?? 0) : 0);
  const has = (n) => !!o.has?.(n);
  const Q = { ...SEAT, ...(o.seat || {}) };
  const seated = !!o.seat && has('tl_mean') && has('tl_out') && has('tl_coat') && has('tl_KEEP');
  const RK = seated && Q.rich > 0 ? Q.rich : 0,
    U = { ...TUNE, ...(o.tune || {}) },
    MK = RK ? o.macro || 0 : 0,
    MU = { ...MTUNE, ...(o.mtune || {}) };
  return /* wgsl */ `
const dt_W = array<f32, 16>(${WTAB.map(f).join(', ')});
const dt_K = ${f(K)};
const dt_SH = ${f(o.shadow ?? 1)};
const dt_GAIN = ${f(gain)};
const dt_FS = ${f(fs)};
const dt_GLINT = ${f(glint)};
const dt_SATIN = ${f(sat)};
const dt_RW = ${f((o.form?.round ?? 0.003) * ks)};
const dt_HW = ${f(((S.gap ?? 0.0035) * (o.gapScale ?? 1.05)) / 2)};

//                                                                                                                  
fn dt_lvl(c: SkCtx) -> f32 {
  if (c.level >= 0.0) { return min(3.0, c.level + c.ldata.x + c.blend); }
  let la = length(c.dpx); let lb = length(c.dpy);
  let fpm = max(sqrt(la * lb), max(la, lb) / 8.0);
  return clamp((fpm - ${f(E[1] * 0.5)}) / ${f(E[1] * 0.5)}, 0.0, 1.0) + clamp((fpm - ${f(E[1])}) / ${f(E[2] - E[1])}, 0.0, 1.0) + clamp((fpm - ${f(E[2])}) / ${f(E[3] - E[2])}, 0.0, 1.0);
}
//                                                              
fn dt_near(c: SkCtx) -> f32 { return 1.0 - mk_ss(1.8, 2.9, dt_lvl(c)); }

//                                                                                                               
//                                                                        
fn dt_finish(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  if (dt_SATIN <= 0.0) { return s; }
  let la = length(c.dpx); let lb = length(c.dpy);
  let fpm = max(sqrt(la * lb), max(la, lb) / 8.0);
  let k = dt_SATIN * (1.0 - mk_ss(${f(E[2])}, ${f(E[3] * 1.6)}, fpm));
  if (k <= 0.0) { return s; }
  let face = 1.0 - saturate(s.aux.y);
  s.rough = mix(s.rough, s.rough + 0.08 * k, face);
  s.f0 = max(min(s.f0, 0.015), s.f0 * max(0.4, 1.0 - 0.25 * k));
  s.occl *= max(0.4, 1.0 - 0.3 * k);
  s.keep *= max(0.3, 1.0 - 0.25 * k);
  s.coat = select(s.coat, max(min(s.coat, 0.015), s.coat * max(0.0, 1.0 - 0.5 * k)), s.coat > 0.0);
  s.coatRough = min(1.0, s.coatRough + 0.1 * k);
  let lean = 1.0 - mk_ss(0.004, 0.02, 1.0 - dot(s.n, c.hn));
  s.n = normalize(mix(s.n, c.hn, min(0.6, 0.25 * k) * lean));
  return s;
}

struct DtHex { o: vec2f, ctr: vec2f };
//                                                                 
fn dt_glint(c: SkCtx, s0: SkSurf, cut: bool, H: DtHex, E: vec4f, lv: f32, near: f32) -> SkSurf {
  var s = s0;
  let up = dot(c.L, c.hn);
  if (up <= 0.0 || dt_GLINT <= 0.0) { return s; }
  var d = E.x - dt_HW; let en = E.zw;
  if (d > 0.02) { return s; }
  if (cut) {
    let v = max(c.vedge - ${f(o.code0 ?? 256)}, 0.0); let cd = max(v - floor((v + 0.5) / 512.0) * 512.0, 0.0) / 500.0;
    if (cd < 0.03) { return s; }
  }
  //                                       
  let mid = H.ctr + en * skn_P * 0.5;
  let er = skn_r4(skn_h(vec2i(round(mid * 40.0)), c.seed + 57u));
  let pickd = mk_ss(${f(1 - share)}, ${f(1.06 - share)}, er.z);
  if (pickd <= 0.0) { return s; }
  let fe = max(abs(dot(c.gx, en)) + abs(dot(c.gy, en)), 1e-5);
  //                                                                                  
  let w0 = dt_RW * ${f(0.45 * (1 + 0.35 * dull))};
  let w = max(w0, fe * 0.7);
  let x = (d - dt_RW * 0.15) / w;
  if (abs(x) > 2.4) { return s; }
  let band = exp(-x * x * 1.5) * mix(1.0, w0 / w, 0.3);
  //                                                   
  var o3 = c.T * en.x + c.B * en.y; o3 -= c.hn * dot(o3, c.hn); o3 /= max(length(o3), 1e-5);
  var l3 = c.L - c.hn * up; let ll = length(l3); l3 /= max(ll, 1e-5);
  //                                      
  let side = mk_ss(0.3, 0.75, dot(o3, l3)) * mk_ss(0.1, 0.5, ll) * mk_ss(0.03, 0.14, up) * mix(0.7, 1.2, mk_ss(0.5, 0.95, ll));
  if (side <= 0.0) { return s; }
  let Hh = normalize(c.L + c.V);
  var h3 = Hh - c.hn * dot(Hh, c.hn); h3 /= max(length(h3), 1e-5);
  let mir = mk_ss(-0.2, 0.9, dot(o3, h3));
  //                                                                                         
  let al = dot(H.o, vec2f(-en.y, en.x)) / (skn_P * 0.2887);
  let at = (er.x - 0.5) * 0.4 + dot(h3, c.T * -en.y + c.B * en.x) * 0.15;
  let len = 0.8 + 0.5 * er.y;
  let run = (1.0 - mk_ss(len * 0.35, len * 1.1, abs(al - at))) * (1.0 - mk_ss(0.6, 0.9, abs(al)));
  let g = band * side * near * mix(1.0, 0.6, mk_ss(0.8, 2.0, lv)) * pickd * run * (0.6 + 0.6 * er.w) * (0.7 + 0.5 * mir) * dt_GLINT;
  //                                               
  s.albedo += vec3f(1.0, 0.97, 0.93) * ${f(o.glintGain ?? (own ? 0.1 : 0.14))} * g * inverseSqrt(max(up, 0.15)) * 0.6 * skn_lift;
  s.selfShadow *= 1.0 - 0.5 * saturate(g);
  s.keep = min(0.99, s.keep + 0.3 * saturate(g));
  return s;
}

//                                                                                
fn dt_round(o: vec2f, r: f32) -> vec3f {
  let a = abs(o);
  //                                          
  var p = a;
  if (p.y > p.x * 0.57735) { p = vec2f(p.x * 0.5 + p.y * 0.8660254, abs(p.x * 0.8660254 - p.y * 0.5)); }
  let ap = skn_P * 0.5 - dt_HW;
  let n = vec2f(0.8660254, 0.5);
  let cx = (ap - r) / 0.8660254;
  let q = p - vec2f(cx, 0.0);
  var d = ap - dot(p, n); var m = n;
  if (q.x > 0.0 && q.y < q.x * 0.57735) { let l = max(length(q), 1e-6); d = r - l; m = q / l; }
  if (a.y > a.x * 0.57735) { let sg = select(-1.0, 1.0, a.x * 0.8660254 - a.y * 0.5 >= 0.0); let mm = vec2f(m.x, m.y * sg); m = vec2f(mm.x * 0.5 + mm.y * 0.8660254, mm.x * 0.8660254 - mm.y * 0.5); }
  return vec3f(d, m * select(vec2f(-1.0), vec2f(1.0), o >= vec2f(0.0)));
}

//                                                                                                    
//                                               
fn dt_unpaint(c: SkCtx, s0: SkSurf, cut: bool, H: DtHex, E: vec4f, near: f32) -> SkSurf {
  var s = s0;
  if (E.x > 0.03) { return s; }
  var on = near;
  if (cut) {
    let v = max(c.vedge - ${f(o.code0 ?? 256)}, 0.0); let cd = max(v - floor((v + 0.5) / 512.0) * 512.0, 0.0) / 500.0;
    on *= mk_ss(0.02, 0.06, cd);
    if (on <= 0.0) { return s; }
  }
  let al = abs(dot(H.o, vec2f(-E.w, E.z))) / (skn_P * 0.2887);
  let k = on * mix(${f(o.unpaint ?? (M ? 0.55 : 0.6))}, ${f(M ? 0.85 : 1)}, mk_ss(0.5, 0.8, al));
  let face = ${v3(S.albedo || [0.007, 0.007, 0.0075], 1.15)} * skn_lift;
  if (s.albedo.g > face.g * 1.3) {
    s.albedo = mix(s.albedo, min(s.albedo, face * 1.3), k);
    s.rough = mix(s.rough, min(s.rough, ${f(r0 + 0.08)}), k);
    s.selfShadow *= 1.0 - k;
    s.f0 = mix(s.f0, max(s.f0, ${f((S.f0 ?? 0.04) * 0.8)}), k);
  }
  //                                    
  let R = dt_round(H.o, ${f(0.036 * (0.75 + 0.25 * Math.min(K, 2)))});
  let fe = max(abs(dot(c.gx, R.yz)) + abs(dot(c.gy, R.yz)), 1e-5);
  let sw = clamp(fe * 1.1, 0.0035, 0.01);
  let sh = (1.0 - mk_ss(-sw * 0.3, sw, R.x - 0.001)) * on * ${f(o.soften ?? 1)};
  let corner = mk_ss(0.55, 0.95, al);
  //                                               
  ${
    has('tl_joint') && has('tl_er') && has('tl_area') && has('tl_org')
      ? `let mid = H.ctr + E.zw * skn_P * 0.5;
  let jv = mix(clamp(dtb_tl_joint(dtb_tl_er(mid, c.seed), dtb_tl_area(mid + dtb_tl_org(c.seed))), 0.3, 1.6), 1.0, corner * 0.6) * ${has('tl_rk') ? 'dtb_tl_rk(c)' : '1.0'};`
      : 'let jv = 1.0;'
  }
  let tone = ${v3(felt, feltK)} * jv * mix(1.0, skn_lift, 0.5);
  let amt = sh * mix(${f(M ? 0.2 : 0.25)}, 0.7, corner);
  s.albedo = mix(s.albedo, max(s.albedo, tone), amt);
  s.rough = mix(s.rough, 0.6, amt);
  s.selfShadow = max(s.selfShadow, amt * dt_FS);
  s.slope -= R.yz * 0.15 * sh;
  return s;
}

//                                                                                       
fn dt_occ(d: f32, rise: f32, across: f32, up: f32, soft: f32) -> f32 {
  if (rise <= 0.0 || across <= 1e-3) { return 0.0; }
  let h = max(d, 0.0) / across * up;
  let pen = soft + max(d, 0.0) * 0.03;
  return 1.0 - smoothstep(rise - pen, rise + pen, h);
}
fn dt_clay(c: SkCtx, sh: f32) -> SkSurf {
  var s = sk_surf(c); s.albedo = vec3f(0.3); s.rough = 0.8; s.f0 = 0.03; s.n = c.ng; s.keep = 1.0;
  s.selfShadow = sh; s.aux = vec4f(0.1, 0, 0, 1); skn_lift = 1.0;
  return s;
}

${
  seated
    ? `//                                                                                                              
//                                                                     
${seatCode(S, Q, { cut: true, code0: o.code0, hand: has('th_k') })}
fn dt_seated(c: SkCtx, cls: u32, rise: f32, br: f32, df: f32) -> SkSurf {
  var s = sk_tile_base(c);
  let M = dtb_tl_mean(c, c.fp, 1.0);
  let hn = c.hn; let up = dot(c.L, hn);
  let hw = ${f(Q.gap / 2)};
  var ax = select(c.i.btan, c.ng, cls == 0u); ax -= hn * dot(ax, hn); ax /= max(length(ax), 1e-5);
  let across = dot(c.L, ax);
  let soft = clamp(c.fp * 0.5, 0.0003, 0.003);
  let glaze = M.col;
  var lift = 1.0;
  s.id = vec2i(0); s.rnd = vec4f(0.5); s.aux = vec4f(0.0, 1.0, 0.0, 1.0);
  if (cls == 0u) {
    //                                                                                    
    let dep = rise + 0.0015;
    let occ = select(0.0, dt_occ(2.0 * hw, dep, across, up, soft), up > 0.0);
    let sky = saturate(1.0 - dep / (2.0 * hw + dep));
    s.albedo = glaze * ${f(Q.wall)}; s.rough = M.r; s.f0 = M.f0; s.n = c.ng;
    s.coat = dtb_tl_coat(0.0); s.coatRough = ${f(0.3 + 0.12 * (S.satin ?? 1))};
    s.cavity = mix(0.25, 1.0, sky); s.occl = mix(0.3, 1.0, sky) / max(c.ao, 0.2);
    s.selfShadow = occ * 0.9;
    lift = M.lift;
  } else {
    let knot = cls == 5u;
    let t = clamp(c.uv.y, -hw, hw);
    //                                                                                   
    let ra = max(rise + df * 0.5, 0.0); let rb = max(rise - df * 0.5, 0.0);
    let dep = select(rise, rise * 0.5, knot);
    let burnt = mk_ss(0.0018, 0.006, dep);
    var occ = 0.0;
    if (up > 0.0) {
      if (knot) { occ = dt_occ(0.005, dep, sqrt(max(1.0 - up * up, 0.0)), up, soft * 2.0); }
      //                                           
      else if (across > 0.0) { occ = dt_occ(hw - t + 0.0015, ra - 0.0006, across, up, soft); }
      else { occ = dt_occ(hw + t + 0.0015, rb - 0.0006, -across, up, soft); }
    }
    let sky = hw / sqrt(hw * hw + dep * dep);
    let fq = select(vec2f(c.uv.x * 160.0, c.uv.y * 900.0), c.uv * 500.0, knot);
    let g1 = skn_vis(0.003, c.fp);
    let g = skn_nd(fq, 64u);
    //                                                                              
    let each = select(mix(0.55, 1.35, br), ${f(Q.knot)} * mix(0.8, 1.2, br), knot);
    s.albedo = vec3f(1.0, 0.985, 0.955) * ${f(Q.felt)} * each * (1.0 + g.x * 0.2 * g1) * mix(${f(Q.feltGain ?? 1)}, 0.45, burnt) * mix(0.5, 1.0, sky);
    s.n = normalize(c.ng + (c.T * g.y + c.B * g.z) * 0.1 * g1);
    s.rough = 0.95; s.f0 = 0.025;
    s.cavity = mix(0.3, 1.0, sky); s.occl = mix(0.4, 1.0, sky) / max(c.ao, 0.2);
    s.selfShadow = occ * 0.85;
${
  RK
    ? `    //                                                                                            
${
  MK
    ? `    let Fm = hm_tile_read(c.uv + vec2f(0.0, br * 0.11), ${NV}u, c.i.duvx, c.i.duvy);
    let fib = (Fm.z * 2.0 - 1.0) * ${f(MU.felt * MK)};`
    : `    let fs = vec2f(0.256, 0.128);
    let fl = max(c.fp, 0.0004);
    let Fm = tx_sample(TX_skin_dense_tiles_felt, c.uv / fs + vec2f(0.0, br * 0.37), vec2f(fl, fl * 0.3) / fs, vec2f(fl * 0.3, fl) / fs);
    let fib = (Fm.z * 2.0 - 1.0) * ${f(U.felt * RK)};`
} let swl = (Fm.w * 2.0 - 1.0) * ${f(U.swell * RK)};
    s.albedo *= max(0.3, 1.0 + fib + swl);
    s.n = normalize(s.n - (c.T * (Fm.x - 0.5) + c.B * (Fm.y - 0.5)) * ${f(0.8 * RK)});
    //                                 
    s.selfShadow = min(s.selfShadow, ${f(0.85 - 0.15 * Math.min(1, RK))});`
    : ''
}
  }
  return dtb_tl_out(c, s, dtb_tl_KEEP, lift, 1.0);
}`
    : ''
}

fn dt_detail(c: SkCtx) -> SkSurf {
  let e = c.vedge; let code = u32(max(floor(e / ${QN}.0), 0.0)); let rise = max(e - f32(code) * ${QN}.0 - 2.0, 0.0) * ${f(QSTEP)};
  let cls = code & 7u; let W = dt_W[(code >> 3u) & 15u]; let br = f32((code >> 7u) & 7u) / 7.0;
  let df = (f32((code >> 10u) & 7u) - 3.0) * ${f(DSTEP)}; let mode = (code >> 13u) & 3u;
  ${seated ? 'let mine = c.ldata.y > 0.5 && (cls == 0u || cls == 1u || cls == 5u); let nk = select(0.0, ds_near(c), mine); var sn: SkSurf; var ln = 1.0; if (nk > 0.0) { let lb = skn_lift; sn = dt_seated(c, cls, rise, br, df); ln = skn_lift; if (nk >= 0.999) { return sn; } skn_lift = lb; }' : ''}
  let hn = c.hn; let fp = c.fp;
  let geo = 1.0 - mk_ss(${f(gf[0])}, ${f(gf[1])}, fp);
  let fine = 1.0 - mk_ss(0.003, 0.008, fp);
  let up = dot(c.L, hn);
  var ax = select(c.i.btan, c.ng, cls == 0u); ax -= hn * dot(ax, hn); ax /= max(length(ax), 1e-5);
  let across = dot(c.L, ax);
  let soft = clamp(fp * 0.6, 0.00025, 0.0025);
  var sh = 0.0;
  if (up > 0.0 && fine > 0.0) {
    if (cls == 0u) { sh = dt_occ(W - c.uv.y, rise + 0.001, across, up, soft); }
    else if (mode == 0u) {
      let t = clamp(c.uv.y, -W, W);
      if (across > 0.0) { sh = dt_occ(W - t, rise + df * 0.5, across, up, soft); } else { sh = dt_occ(W + t, rise - df * 0.5, -across, up, soft); }
    } else if (mode == 1u) { sh = dt_occ(W + c.uv.y, rise, -across, up, soft); }
    else if (mode == 3u) { sh = dt_occ(0.006, rise, sqrt(max(1.0 - up * up, 0.0)), up, soft * 2.0); }
  }
  sh = saturate(sh * dt_SH);
  ${o.clay ? 'if (dt_K > -1.0) { return dt_clay(c, sh * 0.85); }' : ''}

  //                                           
  var b = c;
  let hq = c.h;
  let sd = ((code >> 7u) & 7u) * 29u;
  b.uv = hq; b.q = hq; b.gx = c.hgx; b.gy = c.hgy;
  let b8 = f32(u32(br * 255.0));
  switch cls {
    case 0u: { b.tag = ${SUB.wall}u; b.kind = SK_WALL; b.vedge = 128.0; b.uv = vec2f(c.uv.x, rise); }
    case 1u: { b.tag = ${SUB.felt}u; b.kind = SK_FELT; b.vedge = b8 + f32(sd) * 256.0; }
    case 5u: { b.tag = ${SUB.felt}u; b.kind = SK_FELT; b.vedge = b8 + f32(sd) * 256.0 + 65536.0; }
    case 2u: { b.tag = ${SUB.chip}u; b.kind = SK_WALL; b.vedge = 0.0; b.uv = hq + vec2f(rise * 2.0, 0.0); }
    default: { b.tag = ${SUB.rim}u; b.kind = SK_WALL; b.vedge = 2.0; }
  }
  // Fine cavity is worked out per pixel from where the point lies in its groove or break, so it holds on every level.
  var ao = c.ao;
  let px = max(fp, 0.0002);
  if (cls == 1u) {
    let hw = max(W - 0.001, 0.0008);
    let wander = (mk_vn(vec2f(c.uv.x * 33.0, 3.0), 85u) - 0.5) * 0.3 * hw;
    let sw = max(0.00035, px * 0.8);
    let seam = (1.0 - mk_ss(0.0, sw * 1.6, abs(c.uv.y - wander))) * min(1.0, 0.0005 / sw);
    let side = mk_ss(0.6 * hw, 1.4 * hw + px * 0.5, abs(c.uv.y));
    ao *= 1.0 - (0.16 * seam * min(dt_K, 2.0) + 0.22 * side) * fine;
  } else if (cls == 2u) {
    let fr = saturate(c.ao * 2.0 - 1.0);
    ao = mix(0.25, 1.0, mk_ss(0.05, 0.6, fr));
  } else if (cls == 5u) {
    ao *= 1.0 + 0.1 * cos(3.0 * atan2(c.uv.y, c.uv.x)) * fine;
  }
  b.ao = ao;
  var s = dt_side(b);
  s.occl = 1.0 / max(c.ao, 0.2);
  let keepD = dt_near(c);
  //                                                            
  let trim = ${M ? `mix(${f(o.feltTrim ?? (own ? 0.9 : 0.65))}, ${f(o.feltFace ?? (own ? 1.2 : 1.1))}, mk_ss(0.6, 0.95, dot(hn, c.V)))` : '1.0'};
  let rs = ${has('tl_rs') ? 'mix(1.0, dtb_tl_rs(c), 0.6)' : '1.0'};
  if (cls == 1u || cls == 5u) {
    //                                
    let fq = select(vec2f(c.uv.x * 160.0, c.uv.y * 900.0), c.uv * 500.0, cls == 5u);
    let g1 = skn_vis(0.003, fp) * fine;
    if (g1 > 0.0) {
      let g = skn_nd(fq, 64u);
      s.n = normalize(s.n + (c.T * g.y + c.B * g.z) * 0.12 * g1);
      s.albedo *= 1.0 + g.x * 0.25 * g1;
    }
    s.albedo *= mix(1.0, dt_GAIN * trim * select(1.0, ${f(o.knotGain ?? (own ? 1.0 : M ? 1.1 : 0.8))}, cls == 5u), geo * mix(0.6, 1.0, keepD));
    //                                                                                                   
    let lit = dt_FS * ${f(o.lit ?? 0.85)} * rs; let dark = min(0.9, dt_FS * rs + ${f(o.dark ?? 0.25)});
    let k = select(1.0, 0.95, cls == 5u);
    s.selfShadow = mix(s.selfShadow, mix(lit, dark, sh) * k * geo, fine * dt_SH * keepD);
  } else if (cls == 0u) {
    s.albedo *= mix(1.0, dt_GAIN * trim, geo * mix(0.6, 1.0, keepD));
    s.selfShadow = mix(s.selfShadow, mix(dt_FS * ${f(o.lit ?? 0.85)} * rs, min(0.9, dt_FS * rs + ${f(o.dark ?? 0.25)}), sh) * geo, fine * dt_SH * keepD);
    //                                                                       
    let proud = saturate(br * 1.4) * (1.0 - mk_ss(0.0005 + br * 0.004, 0.0015 + br * 0.005 + px, rise)) * keepD * geo;
    if (proud > 0.0) {
      let face = mk_ss(-0.1, 0.6, across);
      s.albedo = mix(s.albedo, s.albedo * mix(0.6, 1.3, face), proud);
      s.selfShadow *= 1.0 - 0.8 * proud * face;
    }
  } else if (cls == 2u) {
    //                                                                   
    let cq = c.uv + hq * 3.0;
    let g = skn_nd(cq * 420.0, 75u);
    let g2 = skn_nd(cq * 1300.0, 78u);
    let pit = mk_ss(0.58, 0.78, mk_vn(cq * 900.0, 76u));
    let scour = mk_vn(hq * 90.0 + vec2f(rise * 60.0), 77u);
    //                                
    let out1 = max(W + c.uv.y, 0.0);
    let under = (1.0 - mk_ss(0.0002, max(0.0018 + 0.4 * rise, px * 1.5), out1)) * mk_ss(0.0002, 0.001, rise);
    let warm = vec3f(1.14, 1.0, 0.82);
    let grain = 1.0 + (g.x * 0.4 + g2.x * 0.3) * fine;
    //                                                                   
    let fresh = mix(0.5, 1.0, br);
    s.albedo *= mix(vec3f(1.06, 1.0, 0.92), warm, br) * fresh * ${f(o.bodyGain ?? 1.35)} * grain * (1.0 - 0.45 * pit * fine) * mix(0.5, 1.2, ao) * mix(0.8, 1.15, scour) * (1.0 - 0.6 * under);
    s.slope += (g.yz * 0.45 + g2.yz * 0.3) * fine;
    s.rough = 1.0; s.f0 = 0.02;
    s.cavity = min(s.cavity, ao * (1.0 - 0.5 * under));
    s.selfShadow = max(s.selfShadow, max(sh * 0.85, under * 0.6) * geo);
  } else if (cls == 3u) {
    let g = skn_nd(vec2f((c.uv.x + c.uv.y) * 300.0, rise * 30.0), 81u);
    s.rough += g.x * 0.04 * fine + ${f(0.05 * dull)};
    s.n = normalize(s.n + c.T * g.y * 0.025 * fine);
  } else {
    //                      
    let g = mk_vn(hq * 600.0 + vec2f(rise * 400.0), 83u);
    s.albedo = mix(s.albedo * 1.5, ${v3(felt, feltK)}, 0.35 + 0.3 * g);
    s.rough = 0.9; s.f0 = 0.03; s.selfShadow = max(s.selfShadow, 0.5); s.cavity = ao * 0.8;
  }
  ${
    seated
      ? `if (nk > 0.0) {
    let l0 = skn_lift; let n = sn;
    s.albedo = mix(s.albedo, n.albedo, nk); s.rough = mix(s.rough, n.rough, nk); s.f0 = mix(s.f0, n.f0, nk);
    s.n = normalize(mix(s.n, n.n, nk)); s.cavity = mix(s.cavity, n.cavity, nk); s.occl = mix(s.occl, n.occl, nk);
    s.selfShadow = mix(s.selfShadow, n.selfShadow, nk); s.keep = mix(s.keep, n.keep, nk); s.coat = mix(s.coat, n.coat, nk);
    skn_lift = mix(l0, ln, nk);
  }`
      : ''
  }
  return s;
}

`;
}
/*                                             */
function topNames(code) {
  const c = code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  let d = 0,
    t = '';
  for (const ch of c) {
    if (ch === '{') {
      if (!d) t += ';';
      d++;
    } else if (ch === '}') d--;
    else if (!d) t += ch;
  }
  return [
    ...new Set(
      [...t.matchAll(/(?:^|[;\s>])(?:fn|struct|const|alias|override|var(?:<[^>]*>)?)\s+(\w+)/g)].map((m) => m[1]),
    ),
  ].filter((n) => !/^(tx_|TX_|lod_)/.test(n));
}
/* 
                                                                                                                  
                                                                                                               
                                                                                             
 */
export function hookCode(code, S, SUB, o) {
  const top = topNames(code);
  if (!top.includes('sk_tile_side')) return '';
  const re = new RegExp(`(?<![.\\w])(${top.join('|')})\\b`, 'g');
  const copy = code.replace(/\/\/.*$/gm, '').replace(re, (n) => 'dtb_' + n);
  o = { ...o, has: (n) => top.includes(n) };
  const mine = denseCode(S, SUB, o).replace(/dt_side\(/g, 'dtb_sk_tile_side(');
  const rich =
    o.seat?.rich > 0 && !o.clay && top.includes('tl_mean') && top.includes('th_k')
      ? richCode(o.seat.rich, SUB, o.tune, o.macro, o.mtune, o.mid)
      : '';
  return (
    copy +
    mine +
    rich +
    (rich
      ? `fn sk_dense_tiles(c: SkCtx, s0: SkSurf) -> SkSurf { return ${o.mid > 0 && o.macro > 0 ? 'dm_face(c, dr_face(c, dt_all(c, s0)))' : 'dr_face(c, dt_all(c, s0))'}; }`
      : '') +
    `
fn ${rich ? 'dt_all' : 'sk_dense_tiles'}(c: SkCtx, s0: SkSurf) -> SkSurf {
  if (c.kind == SK_WALL && c.tag == ${TAG.detail}u) { return dt_detail(c); }
  ${o.clay ? 'if (dt_K > -1.0) { return dt_clay(c, 0.0); }' : ''}
  var s = s0;
  ${o.seat && top.includes('tl_mean') && top.includes('tl_out') && top.includes('tl_coat') && top.includes('tl_KEEP') ? 'if (c.ldata.y > 0.5) { if (c.kind == SK_OWN_TILES) { return ds_face(c, s, c.tag == ' + SUB.cutnear + 'u || c.tag == ' + SUB.cutfar + 'u); } return s; }' : ''}
  if (c.dense && c.kind == SK_OWN_TILES && (c.tag == ${SUB.near}u || c.tag == ${SUB.cutnear}u)) {
    //                                                   
    let roll = 1.0 - smoothstep(0.9, 0.995, dot(c.ng, c.hn));
    let lv = dt_lvl(c);
    s.rough += roll * 0.06 * mk_ss(0.5, 2.0, lv) * (1.0 - mk_ss(2.3, 3.0, lv));
    let near = 1.0 - mk_ss(1.8, 2.9, lv);
    var H: DtHex; var E = vec4f(1.0);
    let cut = c.tag == ${SUB.cutnear}u;
    if (near > 0.0) {
      let h0 = skn_hex(c.q); H.o = h0.o; H.ctr = h0.ctr; E = skn_edge(h0.o);
      ${o.unpaintOn ? 's = dt_unpaint(c, s, cut, H, E, near);' : ''}
    }
    ${o.satin > 0 ? 's = dt_finish(c, s);' : ''}
    if (near > 0.0) { s = dt_glint(c, s, cut, H, E, lv, near); }
  }${o.satin > 0 ? ` else if (c.hull && c.kind == SK_OWN_TILES) { s = dt_finish(c, s); }` : ''}
  return s;
}
`
  );
}
