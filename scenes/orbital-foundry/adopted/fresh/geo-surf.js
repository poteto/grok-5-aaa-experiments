//
//
import { ID, DUR } from './site.js';

export const PAINT = 1,
  CLOTH = 2,
  FOIL = 3,
  BARE = 4,
  PLATE = 5,
  GRATE = 6,
  RAD = 7,
  TILE = 8,
  HAZ = 9,
  WEB = 10,
  TUBE = 11,
  SKIN = 12,
  LAND = 13,
  SHEEN = 15;
const b8 = (v, n) => Math.round(Math.min(1, Math.max(0, v)) * n);
//
export const F = (k, c, r = 0.6, m = 0, o = {}) => ({
  k,
  c: typeof c === 'number' ? [c, c, c] : c,
  r,
  m,
  s: o.s ?? 1,
  v: o.v ?? 0.08,
  w: o.w ?? 0.3,
  p: o.p ?? 0,
  q: o.q ?? 0,
});
export const pack = (f) => ({
  user: [
    ((3 << 24) | f.k | (b8(f.m, 63) << 4) | (b8(f.w, 63) << 10) | (b8(f.v * 2, 255) << 16)) >>> 0,
    (b8(f.c[0], 255) | (b8(f.c[1], 255) << 8) | (b8(f.c[2], 255) << 16) | (b8(f.r, 255) << 24)) >>> 0,
  ],
  extra: [f.s, f.p, f.q, 0],
});

//
const STOCK = {
  nLat: [0.6, 0.12, 1],
  nLatB: [0.45, 0.12, 1],
  dChord: [0.3, 0.18, 1],
  dRam: [0.6, 0.12, 1],
  dRib: [0.5, 0.12, 1],
  dBrace: [0.5, 0.12, 1],
  yPaintGrey: [0.55, 0.1, 1],
  yTrussNode: [0.7, 0.1, 1],
  betaCloth: [0.75, 0.05, 1],
  dKeel: [0.42, 0.12, 1],
  dDeck: [0.42, 0.18, 1],
  fFrame: [0.7, 0.1, 1],
  fRoll: [0.7, 0.1, 1],
  cFrame: [0.6, 0.1, 1],
  cHullD: [0.7, 0.1, 1],
  dModule: [0.75, 0.05, 1],
  gCloth: [0.8, 0.05, 1],
  gClothB: [0.8, 0.05, 1],
  dTankSilver: [0.75, 0.1, 1],
  yAluTrim: [0.6, 0.12, 1],
  steel: [0.55, 0.12, 1],
  white: [0.5, 0.1, 1],
};
const stockKeys = Object.keys(STOCK);

const CODE = /* wgsl */ `
fn fg_rep(v: f32, p: f32) -> f32 { return (fract(v / p + 0.5) - 0.5) * p; }
fn fg_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  let u = x.user.x; let kind = u & 15u; let pk = unpack4x8unorm(x.user.y);
  var c = pk.rgb; var r = pk.a; var met = f32((u >> 4u) & 63u) / 63.0;
  let wear = f32((u >> 10u) & 63u) / 63.0; let vary = f32((u >> 16u) & 255u) / 510.0;
  let sc = max(x.extra.x, 0.1); let pitch = x.extra.y; let spare = x.extra.z;
  //                                          
  let es = fract(i.edge * 1.0 + 0.0); let es2 = fract(i.edge * 7.13 + 0.37);
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 1e-3, 20.0);
  var gx = i.duvx; var gy = i.duvy;
  let lim = max(min(length(gx), length(gy)), 1e-5) * 12.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let off = vec2f(es * 37.0, es2 * 29.0) + vec2f(i.seed * 11.0, i.seed * 5.0);
  let uv = i.uv; let q = uv + off;
  let known = i.ext.x > 0.0 && i.ext.y > 0.0;
  var e2 = vec2f(1e3); if (known) { e2 = max(min(uv, i.ext - uv), vec2f(0.0)); }
  let ed = min(e2.x, e2.y);
  var s = mk_default_surf(i.ng); s.anisoDir = T;
  var sl = vec2f(0.0); var cav = 1.0;
  let ms = 23.0 * sc; let ws = 9.0 * sc;
  let M = textureSampleGrad(mk_tU, mk_s, q / ms, 1, gx / ms, gy / ms) - 0.5;
  let W = textureSampleGrad(mk_tU, mk_s, (q * vec2f(1.0, 1.3) + 3.1) / ws, 0, gx / ws, gy / ws);
  c *= 1.0 + (es - 0.5) * 2.0 * vary; r += (es2 - 0.5) * vary;
  let fine = 1.0 - mk_ss(0.25, 0.7, f);

  if (kind == ${SKIN}u || kind == ${LAND}u) {
    //                                                                                        
    let pk2 = floor(i.edge + 0.002); let sz = vec2f(pk2 - floor(pk2 / 256.0) * 256.0, floor(pk2 / 256.0)) * 0.5;
    let bare = met > 0.5; let li = select(1, 10, bare);
    let ts = 9.0 * sc; let tb = textureSampleGrad(mk_tB, mk_s, q / ts, li, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[li].d.w * 0.8;
    r += (tb.z - mk_fin[li].e.y) * 0.6 + M.x * 0.1;
    c *= 1.0 + M.y * 0.08; s.f0 = 0.035;
    if (bare) { s.aniso = 0.3; }
    if (kind == ${LAND}u) {
      //                                                                              
      let d = abs(uv.y); let hw = pitch;
      let band = 1.0 - mk_ss(hw * 0.55, hw + 0.15 * (W.x - 0.5), d);
      let tint = mk_temper(0.25 + 0.3 * saturate(1.0 - d / hw));
      c = mix(c * vec3f(0.62, 0.6, 0.58), c * mix(vec3f(1.0), tint, 0.35), band);
      met *= mix(0.4, 1.0, band); r = mix(0.65, r, band);
      c *= 1.0 - 0.35 * mk_line(d, 0.07, f);
    } else {
      let fx = max(f, abs(gx.x) + abs(gy.x)); let fy = max(f, abs(gx.y) + abs(gy.y));
      // broad variation stretched along the hull
      let sq = vec2f(0.3, 1.0);
      let st2 = textureSampleGrad(mk_tU, mk_s, q * sq / 12.0, 1, gx * sq / 12.0, gy * sq / 12.0) - 0.5;
      c *= 1.0 + st2.x * 0.1 * (0.6 + wear); r += st2.y * 0.12;
      //                                                                          
      let gs = 26.0; let gr = textureSampleGrad(mk_tB, mk_s, q / gs, 10, gx / gs, gy / gs);
      let ga = textureSampleGrad(mk_tA, mk_s, q / gs, 10, gx / gs, gy / gs).rgb;
      let gm = textureSampleLevel(mk_tA, mk_s, q / gs, 10, 10.0).rgb;
      c *= mix(vec3f(1.0), clamp(ga / max(gm, vec3f(0.02)), vec3f(0.7), vec3f(1.3)), 0.8);
      sl += gr.xy * mk_fin[10].d.w * 0.6 + M.zw * 0.05;
      r += (gr.z - mk_fin[10].e.y) * 0.8;
      //                                                
      let sd = u32(es * 65535.0) * 31u + u32(i.seed * 977.0);
      var loc = uv; var ext2 = vec2f(0.0);
      if (sz.x > 0.0) { loc = clamp(uv + sz * 0.5, vec2f(0.0), sz - 0.001); ext2 = sz; }
      let cy = mk_split(loc.y, ext2.y, 3.4, 0.5, sd + 21u);
      let rs = mk_pcg(sd + bitcast<u32>(i32(cy.z)) * 747796405u);
      let rh = f32(rs & 255u) / 255.0;
      let cx = mk_split(loc.x, ext2.x, 7.0 * (0.7 + 0.7 * rh), 0.6, rs);
      let cellv = vec2f(cx.y, cy.y); let pm = vec2f(cx.x, cy.x);
      let id = vec2i(i32(cx.z), i32(cy.z)) + vec2i(i32(es * 97.0), i32(es2 * 61.0));
      let h1 = ofm_h2(id, 41u); let h2 = ofm_h2(id, 42u); let h3 = ofm_h2(id, 43u);
      let kk = 1.0 - mk_ss(0.5, 1.4, f);
      c *= 1.0 + (h1 - 0.5) * 0.08 * kk; r += (h2 - 0.5) * 0.14 * kk;
      sl += ((vec2f(h2, h3) - 0.5) * 0.03 - (pm / cellv - 0.5) * 0.03) * kk;
      let ce = min(pm, cellv - pm);
      c *= 1.0 - 0.25 * max(mk_line(ce.x, 0.05, fx), mk_line(ce.y, 0.05, fy));
      if (h2 > 0.7) { c *= 1.0 - 0.15 * mk_line(pm.x - cellv.x * 0.5, 0.04, fx) * kk; }
      //                                              
      let ctr = pm - cellv * vec2f(0.35 + 0.3 * h2, 0.5);
      if (h3 > 0.9 && cellv.y > 2.2) {
        let hs = vec2f(0.9 + 0.6 * h1, min(0.8, cellv.y * 0.3));
        let dd = abs(ctr) - hs; let sd = max(dd.x, dd.y);
        c *= 1.0 - 0.4 * mk_line(sd, 0.06, f);
        c *= select(1.0, 0.93, sd < 0.0);
      } else if (h3 < 0.04 && cellv.y > 2.2 && cellv.x > 4.0) {
        let dd = abs(ctr) - vec2f(1.4, min(0.7, cellv.y * 0.28));
        let inside = 1.0 - mk_ss(-f * 0.5, f * 0.5, max(dd.x, dd.y));
        let lv = mk_pulses(ctr.x / 0.55, 0.55, fx / 0.55);
        c *= 1.0 - 0.6 * inside * lv;
      }
      if (sz.x > 0.0) {
        let h = sz * 0.5; let e = max(h - abs(uv), vec2f(0.0)); let d = min(e.x, e.y);
        sl += (vec2f(es, es2) - 0.5) * 0.025;
        let pp = select(2.4, pitch, pitch > 0.0);
        let n = max(round(sz.x / pp), 1.0); let cell = sz.x / n; let k = 1.0 - mk_ss(0.25, 0.7, f / cell);
        let ph = (uv.x + h.x) / cell;
        sl.x += sin(ph * 6.2832) * 0.014 * spare * k * (0.4 + W.z);
        sl.y += uv.y / max(h.y, 0.5) * 0.012 * spare;
        let sx = mk_line(e.x, 0.07, fx); let sy = mk_line(e.y, 0.09, fy);
        c *= 1.0 - (0.32 * sx + 0.42 * sy) * (0.6 + wear);
        let film = (1.0 - mk_ss(0.0, 0.9 + 1.6 * W.y, d)) * wear;
        c *= mix(vec3f(1.0), vec3f(0.84, 0.83, 0.82), film);
        r += film * 0.08;
        let fr = mk_line(e.y - 0.45, 0.07, f) * mk_pulses(uv.x / 0.9, 0.35, f / 0.9);
        c *= 1.0 - 0.35 * fr * (0.5 + wear);
      }
    }
  } else if (kind == ${SHEEN}u) {
    //                                                                   
    let pk2 = floor(i.edge + 0.002); let sz = vec2f(pk2 - floor(pk2 / 256.0) * 256.0, floor(pk2 / 256.0)) * 0.5;
    let fp = max(vec2f(f), abs(gx) + abs(gy));
    var loc = uv; var ext2 = vec2f(0.0);
    if (sz.x > 0.0) { loc = clamp(uv + sz * 0.5, vec2f(0.0), sz - 0.001); ext2 = sz; }
    let sd = u32(es * 65535.0) * 31u + u32(i.seed * 977.0);
    let ee = select(vec2f(1e3), min(loc, ext2 - loc), sz.x > 0.0); let d = min(ee.x, ee.y);
    {
      //                                                                                
      let ts = 24.0 * sc; let st = vec2f(0.3, 1.0);
      let tb = textureSampleGrad(mk_tB, mk_s, q * st / ts, 9, gx * st / ts, gy * st / ts);
      let cy = mk_split(loc.y, ext2.y, 3.6, 0.5, sd + 21u);
      let rs = mk_pcg(sd + bitcast<u32>(i32(cy.z)) * 747796405u);
      let cx = mk_split(loc.x, ext2.x, 8.0 * (0.7 + 0.7 * f32(rs & 255u) / 255.0), 0.6, rs);
      let cellv = vec2f(cx.y, cy.y); let pm = vec2f(cx.x, cy.x);
      let hv = mk_h2v(vec2i(i32(cx.z), i32(cy.z)), rs + 5u);
      let kk = 1.0 - mk_ss(0.5, 1.4, f);
      c *= 1.0 + (hv.x - 0.5) * 0.3 * kk + M.y * 0.15;
      c *= vec3f(1.0 + (hv.y - 0.5) * 0.08, 1.0, 1.0 - (hv.y - 0.5) * 0.08);
      r += (hv.y - 0.5) * 0.2 * kk + (tb.z - mk_fin[9].e.y) * 1.5 + M.x * 0.15;
      sl = tb.xy * mk_fin[9].d.w * 0.6 + M.zw * 0.12 + ((hv - 0.5) * 0.08 - (pm / cellv - 0.5) * 0.12) * kk;
      s.aniso = 0.5;
      let ce = min(pm, cellv - pm);
      let seam = max(max(mk_line(ce.x, 0.07, fp.x), mk_line(ce.y, 0.07, fp.y)), mk_line(d, 0.12, f));
      c *= 1.0 - 0.6 * seam; met *= 1.0 - 0.5 * seam;
    }
  } else if (kind == ${PAINT}u || kind == ${PLATE}u || kind == ${WEB}u) {
    let ts = 8.0 * sc; let tb = textureSampleGrad(mk_tB, mk_s, q / ts, select(1, 10, met > 0.5), gx / ts, gy / ts);
    sl = tb.xy * mk_fin[select(1, 10, met > 0.5)].d.w * 0.5;
    r += (tb.z - mk_fin[select(1, 10, met > 0.5)].e.y) * 0.35 + M.x * 0.08;
    c *= 1.0 + M.y * 0.10;
    s.f0 = 0.035;
    if (kind == ${PLATE}u) {
      //                                                                  
      sl += (vec2f(es, es2) - 0.5) * 0.05;
      let pp = select(1.6, pitch, pitch > 0.0);
      let ph = uv.x / pp; let k = 1.0 - mk_ss(0.3, 0.8, f / pp);
      sl.x += sin(ph * 6.2832) * 0.02 * k;
      if (known) {
        //                               
        let land = 1.0 - mk_ss(0.25, 0.7 + 0.5 * W.y, ed);
        c *= mix(1.0, 0.86, land * wear * 1.5); r += land * 0.08;
        let seam = mk_line(ed, 0.09, f); c *= 1.0 - 0.45 * seam;
        //                                      
        let hnd = mk_ss(0.55, 0.9, W.z) * (1.0 - mk_ss(0.5, 3.0, ed));
        c *= 1.0 - 0.12 * hnd * wear * 2.0;
      }
    }
    if (kind == ${WEB}u && pitch > 0.0) {
      //                                          
      let d = vec2f(fg_rep(uv.x, pitch), uv.y - spare * 0.5);
      let hr = min(spare * 0.3, pitch * 0.32);
      let dl = length(vec2f(max(abs(d.x) - hr * 0.5, 0.0), d.y)) - hr;
      let hole = 1.0 - mk_ss(-f * 0.6, f * 0.6, dl);
      let lip = mk_line(dl - 0.08, 0.07, f);
      c = mix(c, c * 0.12, hole); cav = mix(1.0, 0.3, hole);
      sl += normalize(d + 1e-4) * lip * 0.5;
    }
    //             
    let ch = (1.0 - mk_ss(0.0, 0.25 + f, ed)) * saturate((W.x - 0.45) * 2.0) * wear;
    c = mix(c, vec3f(0.45, 0.45, 0.46), ch * 0.5); met = max(met, ch * 0.5);
  } else if (kind == ${CLOTH}u) {
    let ts = 7.0 * sc; let tb = textureSampleGrad(mk_tB, mk_s, q / ts, 4, gx / ts, gy / ts);
    let tc = textureSampleGrad(mk_tC, mk_s, q / ts, 4, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[4].d.w * 0.9; cav = mix(1.0, tc.y, 0.8);
    s.sheen = select(0.6, 0.15, c.g < 0.2); s.f0 = 0.025;
    c *= 1.0 + M.y * 0.12;
    //                                                  
    let pp = select(1.5, pitch, pitch > 0.0);
    let row = floor(uv.y / pp); let cu = vec2f(uv.x / (pp * 1.6) + row * 0.5, uv.y / pp);
    let g = fract(cu) - 0.5; let k = 1.0 - mk_ss(0.25, 0.7, f / pp);
    sl += g * 0.4 * k;
    let st = max(mk_line((0.5 - abs(g.x)) * pp * 1.6, 0.05, f), mk_line((0.5 - abs(g.y)) * pp, 0.05, f));
    c *= 1.0 - 0.16 * st * k;
    c *= 1.0 + (ofm_h2(vec2i(floor(cu)), 7u) - 0.5) * 0.08 * k;
    if (known) { c *= 1.0 - 0.3 * mk_line(ed - 0.1, 0.1, f); }
  } else if (kind == ${FOIL}u) {
    //                                                                               
    let pp = select(3.2, pitch, pitch > 0.0);
    let col = floor(uv.x / pp); let hc = ofm_h2(vec2i(i32(col), 3), 11u);
    let gw = pp * (0.8 + 0.6 * hc); let cu = vec2f(uv.x / pp, (uv.y + hc * 9.0) / gw);
    let sh = ofm_h2(vec2i(floor(cu)), 5u); let sh2 = ofm_h2(vec2i(floor(cu)), 9u);
    let an = sh * 3.0; let rot = mat2x2f(cos(an), sin(an), -sin(an), cos(an));
    let ts = 9.0 * sc; let tb = textureSampleGrad(mk_tB, mk_s, rot * q / ts + sh * 3.0, 5, rot * gx / ts, rot * gy / ts);
    let t2 = 4.5 * sc; let tb2 = textureSampleGrad(mk_tB, mk_s, q / t2, 6, gx / t2, gy / t2);
    let tc = textureSampleGrad(mk_tC, mk_s, rot * q / ts + sh * 3.0, 5, rot * gx / ts, rot * gy / ts);
    let g = fract(cu) - 0.5;
    sl = (transpose(rot) * tb.xy) * mk_fin[5].d.w * 1.1 + tb2.xy * mk_fin[6].d.w * 0.6 + (vec2f(sh, sh2) - 0.5) * 0.22 + g * 0.2;
    r = mix(r, tb.z, 0.3) + (sh - 0.5) * 0.08; cav = mix(1.0, tc.y, 0.5);
    c *= 0.9 + 0.18 * sh;
    let tp = mk_line(min((0.5 - abs(g.x)) * pp, (0.5 - abs(g.y)) * gw), 0.07, f);
    c = mix(c, c * vec3f(0.75, 0.62, 0.5), tp * 0.8); sl *= 1.0 - 0.8 * tp; r = mix(r, 0.45, tp);
    s.coat = 0.15; s.coatRough = 0.35;
  } else if (kind == ${BARE}u || kind == ${TUBE}u) {
    let ts = 8.0 * sc; let st = select(vec2f(0.35, 1.0), vec2f(1.0, 0.3), kind == ${TUBE}u);
    let tb = textureSampleGrad(mk_tB, mk_s, q * st / ts, 7, gx * st / ts, gy * st / ts);
    r += (tb.z - mk_fin[7].e.y) * 0.45 + M.x * 0.1; c *= 1.0 + M.y * 0.12;
    sl = tb.xy * mk_fin[7].d.w * 0.4 + M.zw * 0.04; s.aniso = 0.4;
    if (kind == ${TUBE}u) { s.anisoDir = B; }
    if (spare > 0.0) { c *= mk_temper(saturate(spare + M.x * 0.3)); r += spare * 0.15; }
    if (pitch > 0.0) { let j = mk_line(fg_rep(uv.y, pitch), 0.08, f); c *= 1.0 - 0.4 * j; }
  } else if (kind == ${GRATE}u) {
    let pp = select(0.6, pitch, pitch > 0.0);
    let bars = mk_pulses(uv.x / pp, 0.45, f / pp);
    let cross_ = mk_pulses(uv.y / (pp * 4.0), 0.15, f / (pp * 4.0));
    let solid = max(bars, cross_);
    c *= mix(0.35, 1.15, solid); cav = mix(0.5, 1.0, solid); met *= solid;
  } else if (kind == ${RAD}u) {
    let pp = select(0.9, pitch, pitch > 0.0);
    let ph = fract(uv.y / pp) - 0.5; let k = 1.0 - mk_ss(0.3, 0.8, f / pp);
    sl.y = ph * 0.9 * k;
    c *= 1.0 - 0.35 * mk_line((0.5 - abs(ph)) * pp, 0.08, f) ;
    c *= 1.0 + M.y * 0.08; s.f0 = 0.04;
  } else if (kind == ${TILE}u) {
    //                                       
    let pp = select(2.4, pitch, pitch > 0.0);
    let row = floor(uv.y / pp); let ln = pp * (1.4 + 1.2 * ofm_h2(vec2i(i32(row), 1), 20u)); let cu = vec2f(uv.y / pp, uv.x / ln + ofm_h2(vec2i(i32(row), 2), 20u));
    let g = fract(cu) - 0.5; let h = ofm_h2(vec2i(floor(cu)), 21u); let h2 = ofm_h2(vec2i(floor(cu)), 22u);
    let e = min((0.5 - abs(g.x)) * pp, (0.5 - abs(g.y)) * ln);
    let k = 1.0 - mk_ss(0.3, 0.9, f / pp);
    c *= mix(1.0, 0.9 + 0.2 * h, k) * (1.0 - 0.35 * mk_line(e, 0.08, f));
    c *= mix(vec3f(1.0), vec3f(1.3, 1.05, 0.85), mk_ss(-450.0, -468.0, i.pos.x)); s.f0 = 0.02;
    c *= 1.0 + M.y * 0.15; r += (h2 - 0.5) * 0.1;
    sl = (vec2f(h, h2) - 0.5) * 0.06 * k;
  } else if (kind == ${HAZ}u) {
    let pp = select(1.4, pitch, pitch > 0.0);
    let st = mk_pulses((uv.x + uv.y) / pp, 0.5, f * 1.4 / pp);
    c = mix(vec3f(0.04), c, st); c *= 1.0 + M.y * 0.15;
  }
  //                 
  c *= mix(1.0, 0.72, saturate((1.0 - i.ao) * 1.2) * (0.4 + wear));
  s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(max(r, mix(0.22, select(0.38, 0.3, kind == ${SHEEN}u), mk_ss(0.05, 0.4, f))), 0.15, 1.0);
  s.metal = saturate(met); s.cavity = cav;
  s.n = normalize(i.ng - T * sl.x - B * sl.y);
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  return s;
}
var<private> FG_STOCK: array<vec3f, ${stockKeys.length}> = array<vec3f, ${stockKeys.length}>(${stockKeys.map((k) => `vec3f(${STOCK[k].map((v) => v.toFixed(3)).join(', ')})`).join(', ')});
fn fg_stock(s0: MkSurf, x: MkExtra) -> MkSurf {
  var s = s0; let k = FG_STOCK[min(u32(x.color.a * -1.0 + 0.5) - 1u, ${stockKeys.length - 1}u)];
  //                                                                  
  let l = max(s.albedo.r, max(s.albedo.g, s.albedo.b));
  let a = s.albedo * k.x; let la = l * k.x;
  s.albedo = a * select(1.0, (0.32 + (la - 0.32) * 0.45) / max(la, 1e-3), la > 0.32);
  s.rough = saturate(s.rough + k.y); s.metal *= k.z; s.coat *= 0.5;
  return s;
}
`;

//
//
export function installSurfaces() {
  let prev = globalThis.__forgeSurf;
  if (prev?.fresh) prev = prev.prev;
  const pids = prev ? prev.ids || [prev.id] : [],
    pnear = prev?.near || [];
  let order = [],
    film = null;
  const plan = () => {
    const me = order.indexOf(ID),
      oth = order.filter((i) => pids.includes(i));
    if (!oth.length) return { ids: [ID], near: [], on: 'fs_on(t)', theirOn: 'false', theirNear: 'false' };
    const N = oth.filter((i) => pnear.includes(i)),
      Fa = oth.filter((i) => !pnear.includes(i));
    if (!N.length)
      return {
        ids: [...oth, ID],
        near: [ID],
        on: 'fs_near(t)',
        theirOn: '(fs_on(t) && !fs_near(t))',
        theirNear: 'false',
      };
    if (!Fa.length)
      return {
        ids: [...oth, ID],
        near: [ID],
        on: 'fs_near(t)',
        theirOn: '(fs_on(t) && !fs_near(t))',
        theirNear: 'true',
      };
    //
    const before = (i) => order.indexOf(i) < me;
    for (const [G, H, gNear] of [
      [N, Fa, true],
      [Fa, N, false],
    ]) {
      if (
        G.every(before) &&
        H.every(before) &&
        G.includes(order[me - 1]) &&
        H.every((h) => G.every((g) => order.indexOf(h) < order.indexOf(g)))
      ) {
        const mine = '(fs_on(t) && !fs_near(t) && fg_after(t))';
        return {
          ids: [...oth, ID],
          near: G,
          scan: true,
          on: mine,
          theirOn: `(fs_on(t) && !${mine})`,
          theirNear: gNear ? 'fs_near(t)' : '!fs_near(t)',
        };
      }
      if (
        G.every((i) => !before(i)) &&
        H.every((i) => !before(i)) &&
        G.includes(order[me + 1]) &&
        H.every((h) => G.every((g) => order.indexOf(h) > order.indexOf(g)))
      ) {
        const mine = '(fs_on(t) && !fs_near(t) && fg_ahead(t))';
        return {
          ids: [...oth, ID],
          near: G,
          scan: true,
          on: mine,
          theirOn: `(fs_on(t) && !${mine})`,
          theirNear: gNear ? 'fs_near(t)' : '!fs_near(t)',
        };
      }
    }
    //
    if (film) {
      const g = (l) =>
          l.map((q) => `(t >= ${(q.start - 0.001).toFixed(4)} && t < ${q.end.toFixed(4)})`).join(' || ') || 'false',
        of = (ids) => film.filter((q) => ids.includes(q.id));
      return {
        ids: [...oth, ID],
        near: N,
        on: 'fg_mine(t)',
        theirOn: 'fg_theirs(t)',
        theirNear: 'fs_near(t)',
        exact: `fn fg_mine(t: f32) -> bool { return ${g(of([ID]))}; }\nfn fg_theirs(t: f32) -> bool { return ${g(of(oth))}; }\n`,
      };
    }
    //
    return { ids: [...oth, ID], near: N, on: 'false', theirOn: 'fs_on(t)', theirNear: 'fs_near(t)', lost: true };
  };
  let P = null,
    first = true;
  const ids = {
    includes(id) {
      if (first) {
        order = [];
        first = false;
        P = null;
      }
      order.push(id);
      return id === ID || pids.includes(id);
    },
  };
  const cur = () => {
    first = true;
    return (P ||= plan());
  };
  const steps = Math.ceil(DUR) + 1;
  globalThis.__forgeSurf = {
    ...(prev || {}),
    fresh: true,
    prev,
    id: prev?.id || ID,
    ids,
    film(l) {
      film = l;
    },
    get near() {
      return cur().near;
    },
    get wgsl() {
      const p = cur(),
        oth = p.ids.length > 1;
      const scan = p.scan
        ? `fn fg_after(t: f32) -> bool { for (var k = 1; k <= ${steps}; k++) { if (fs_near(t - f32(k) + 0.5)) { return true; } } return fs_near(t - 0.01); }
fn fg_ahead(t: f32) -> bool { for (var k = 1; k <= ${steps}; k++) { if (fs_near(t + f32(k) - 0.5)) { return true; } } return fs_near(t + 0.01); }\n`
        : '';
      return (
        (oth ? prev.wgsl.replace(/fs_near\(/g, 'fg_tnear(').replace(/fs_on\(/g, 'fg_ton(') : '') +
        CODE +
        scan +
        (p.exact || '') +
        `fn fg_on(t: f32) -> bool { return ${p.on}; }\nfn fg_ton(t: f32) -> bool { return ${p.theirOn}; }\nfn fg_tnear(t: f32) -> bool { return ${p.theirNear}; }\n`
      );
    },
    prepare(model, base) {
      const p = cur(),
        out = p.ids.length > 1 ? prev.prepare(model, base) : base;
      if (p.lost || String(model.name || '') !== 'yard') return out;
      return model.parts.map((q, i) => {
        const k = stockKeys.indexOf(q.name);
        if (k < 0 || q.role || q.color || (q.emit || []).some((v) => v > 0)) return out[i];
        return { ...(out[i] || {}), color: [1, 1, 1, -(k + 1)] };
      });
    },
    hook(src) {
      const p = cur();
      let h =
        p.ids.length > 1
          ? prev
              .hook(src)
              .replace(/fs_near\(/g, 'fg_tnear(')
              .replace(/fs_on\(/g, 'fg_ton(')
          : src;
      const head = 'if (ofm_special(x)) { return ofm_role(i, x); }',
        tail = 'return ofm_out(i, x, s);';
      h = h.replace(head, head + '\n  if ((x.user.x >> 24u) == 3u) { return ofm_out(i, x, fg_eval(i, V, x)); }');
      const at = h.lastIndexOf(tail);
      return h.slice(0, at) + 'if (x.color.a < -0.5) { if (fg_on(x.time)) { s = fg_stock(s, x); } }\n  ' + h.slice(at);
    },
  };
}
