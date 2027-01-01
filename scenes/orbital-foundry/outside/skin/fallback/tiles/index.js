//
//
export const legacy = true;
export function wgsl(env) {
  const { f, look: L } = env;
  return /* wgsl */ `
fn skn_tile(c: vec2i, ctr: vec2f, seed: u32, heat: f32, along: f32) -> SknTile {
  let h = skn_h(c, seed);
  var t: SknTile; t.r = skn_r4(h); t.r2 = skn_r4(h ^ 0x51ed27u); t.r3 = skn_r4(h ^ 0x2545f491u);
  //                                                              
  let course = floor((along - skn_W0) / (skn_RING * 2.0));
  let lot = mk_h2v(vec2i(i32(course), i32(floor((ctr.y + 40.0) / 3.0 + course * 0.37))), 911u);
  let clump = mk_vn(ctr / 1.3 + 50.0, seed + 5u);
  //                                                       
  let grp = mk_vn(ctr / 0.9 + 90.0, seed + 17u);
  let fresh = step(0.93, grp * 0.6 + t.r3.x * 0.45)${env.freshK === undefined ? '' : ' * ' + f(env.freshK)};
  let w = saturate(heat * (0.7 + 0.3 * t.r.y + 0.25 * (clump - 0.5)) * skn_WEAR) * (1.0 - 0.5 * fresh);
  t.wear = w;
  let tv = ((t.r.z - 0.5) * 0.16 + (lot.x - 0.5) * 0.06 + (clump - 0.5) * 0.06) * skn_VARY;
  var col = skn_TILE * (1.0 + tv);
  //                                     
  col = mix(col, col * vec3f(1.35, 1.32, 1.30), w * 0.8);
  col *= 1.0 - 0.12 * fresh;
  t.col = col;
  t.rough = skn_TR + ((t.r.w - 0.5) * 0.06 + (lot.y - 0.5) * 0.02 + (clump - 0.5) * 0.03) * skn_VARY + 0.07 * w - 0.03 * fresh;
  t.tilt = (t.r2.xy - 0.5) * 2.0 * skn_TILT * (0.4 + 1.2 * t.r3.y * t.r3.y);
  return t;
}
//                                                                                      
fn skn_tiles(q: vec2f, gx: vec2f, gy: vec2f, fp: f32, V2: vec3f, L2: vec3f, seed: u32, lim: vec2f, wrapN: i32, mask: u32, solid: bool, heat: f32, along: f32) -> SknS {
  var o: SknS; o.m = 0.0; o.cav = 1.0; o.sh = 0.0; o.f0 = 0.035; o.an = 0.0;
  let H = skn_hex(q);
  let E = skn_edge(H.o);
  var d = E.x; var n = E.zw; let k = i32(E.y);
  var present = ((mask >> u32(k)) & 1u) != 0u;
  //                         
  if (q.x - lim.x < d) { d = q.x - lim.x; n = vec2f(-1, 0); } else if (lim.y - q.x < d) { d = lim.y - q.x; n = vec2f(1, 0); }
  if (skn_cutd < d) { d = skn_cutd; n = skn_cutn; present = false; }
  d = max(d, 0.0);
  let fe = max(abs(dot(gx, n)) + abs(dot(gy, n)), 1e-5);
  let fmax = max(length(gx), length(gy));
  let vis = 1.0 - mk_ss(0.22, 0.7, fp / skn_P);                    //                
  let visA = 1.0 - mk_ss(0.3, 1.0, fmax / skn_P);  //                                     
  let al = along - q.x;
  let t = skn_tile(skn_wrap(H.c, wrapN), H.ctr, seed, heat, al + H.ctr.x);
  var col = t.col; var r = t.rough; var tilt = t.tilt;
  //                                                           
  let share = 1.0 - mk_step(d, fe * 1.2);
  if (share > 0.01 && present && vis > 0.0) {
    let c2 = skn_nb(H.c, k); let p2 = skn_ctr(c2);
    let t2 = skn_tile(skn_wrap(c2, wrapN), p2, seed, heat, al + p2.x);
    col = mix(col, t2.col, share); r = mix(r, t2.rough, share); tilt = mix(tilt, t2.tilt, share);
  }
  //                                             
  let course = floor((along - skn_W0) / (skn_RING * 2.0));
  let lot = mk_h2v(vec2i(i32(course), i32(floor((q.y + 40.0) / 3.0 + course * 0.37))), 911u);
  let wm = saturate(heat * 0.85 * skn_WEAR) * 0.93;
  let lv = skn_vis(3.0, fp);
  let mcol = mix(skn_TILE, skn_TILE * vec3f(1.35, 1.32, 1.30), wm * 0.8) * (0.997 + (lot.x - 0.5) * 0.06 * skn_VARY * lv);
  let mr = skn_TR + 0.07 * wm + (lot.y - 0.5) * 0.02 * skn_VARY * lv;
  let kv = vis * mix(0.35, 1.0, visA);
  col = mix(mcol, col, kv); r = mix(mr, r, kv);
  //                            
  let lost = skn_TILT * 0.8 * (1.0 - kv);
  r = sqrt(sqrt(r * r * r * r + 2.0 * lost * lost));
  let farT = mk_ss(0.06, 0.2, fmax / skn_P);
  var sl = tilt * kv * (1.0 - 0.7 * farT);
  r = mix(r, mr, 0.6 * farT);

  let near = 1.0 - mk_ss(0.004, 0.02, fp);
  let g = skn_GAP * skn_gk * 0.5;
  let bev = 0.005;
  if (near > 0.0) {
    //                                                               
    let tq = H.o + t.r3.zw * 7.0;
    let mo = mk_vn(tq * 14.0, 41u) * 0.6 + mk_vn(tq * 45.0, 42u) * 0.4 - 0.5;
    let peel = skn_vis(0.012, fp);
    if (peel > 0.0) { sl += skn_nd(tq * 60.0, 43u).yz * 0.0012 * peel; }
    col *= 1.0 + mo * 0.25 * near; r += mo * 0.04 * near;
    //                                                              
    let rimw = (1.0 - mk_ss(0.0, 0.02 + 0.02 * t.r3.x, d - g)) * t.wear;
    col = mix(col, col * 1.4 + 0.003, rimw * 0.3 * near); r += 0.06 * rimw * near;
    // chips at corners and edges expose the pale ceramic body
    let pc = ((0.02 + 0.05 * t.wear) * select(1.0, 2.0, (mask & 64u) != 0u) + 0.35 * skn_flow.z) * skn_CHIPS;
    if (t.r3.w < pc) {
      let ci = floor(t.r2.w * 6.0); let ca = ci * 1.0471976 + (t.r.x - 0.5) * 0.5;
      let cr = skn_P * 0.5 / cos((t.r.x - 0.5) * 0.5 - 0.5236 * sign(t.r.x - 0.5 + 1e-4)) ;
      let cp = vec2f(cos(ca), sin(ca)) * min(cr, skn_P * 0.577);
      let sz = 0.008 + 0.014 * t.r3.z * t.r3.z;
      let jag = (mk_vn(H.o * 260.0, 77u) - 0.5) * sz * 0.7 + (mk_vn(H.o * 700.0, 78u) - 0.5) * sz * 0.3;
      let cd = length((H.o - cp) * vec2f(1.0, 1.0)) - sz + jag;
      let ch = mk_step(-cd, fp) * near;
      let lip = mk_line(cd - 0.0015, 0.0015, fp) * near;
      col = mix(col, vec3f(0.09, 0.087, 0.083) * (0.7 + 0.5 * mk_vn(H.o * 500.0, 79u)), ch * 0.8);
      col *= 1.0 - 0.4 * lip;
      r = mix(r, 0.9, ch); o.f0 = mix(o.f0, 0.03, ch);
      sl += normalize(H.o - cp + 1e-5) * 0.5 * lip;
    }
  }
  // faint variation inside each tile, held to mid distance: a soft drift across the face and a slight crown
  let inner1 = (1.0 - mk_ss(0.012, 0.04, fp)) * kv;
  if (inner1 > 0.0) {
    let tq = H.o + t.r3.zw * 7.0;
    let dr = mk_vn(tq * 7.0, 46u) - 0.5;
    let ga = t.r2.z * 6.2831853; let grad = dot(H.o, vec2f(cos(ga), sin(ga))) / (skn_P * 0.5);
    col *= 1.0 + (dr * 0.35 + grad * 0.12) * inner1;
    r += (dr * 0.05 + grad * 0.015) * inner1;
    sl -= H.o / (skn_P * 0.5) * (0.008 + 0.012 * t.r3.x) * inner1;
  }
  //                                                                                          
  sk_tid = skn_wrap(H.c, wrapN); sk_trnd = t.r; sk_taux = vec4f(d, E.x, t.wear, kv);
  let fl = skn_flow * skn_STREAK;
  let per = mix(1.0, 0.6 + 0.8 * t.r3.y, kv);
  col = mix(col, vec3f(0.07, 0.034, 0.018), saturate(fl.x * per) * 0.6); r += 0.15 * saturate(fl.x);
  col = mix(col, col * 1.9 + 0.012, saturate(fl.y * per) * 0.6); r += 0.12 * saturate(fl.y);
  //                                       
  let mid = H.ctr + n * skn_P * 0.5;
  let er = mk_h2v(vec2i(round(mid * 97.0)), seed + 31u);
  let along2 = dot(H.o, vec2f(-n.y, n.x));
  let ge = g * (0.6 + 0.8 * er.x);
  //                                      
  {
    let bw = max(bev, fe * 1.5);
    let bt = saturate(1.0 - (d - ge) / bw);
    let bk = bt * bt * (3.0 - 2.0 * bt) * (bev / bw);
    sl -= n * (0.08 + 0.08 * er.x) * bk * vis * (1.0 - farT);
    r += 0.06 * bk;
  }
  //                                                            
  if (near > 0.0 && present) {
    let c2 = skn_nb(H.c, k);
    let dz = (skn_r4(skn_h(skn_wrap(c2, wrapN), seed)).x - t.r.x) * 0.002;
    let ln = dot(L2.xy, n) / max(L2.z, 0.15);
    let reach = clamp(dz * ln, 0.0, 0.012);
    o.sh = (1.0 - mk_ss(ge + reach * 0.5, ge + reach + fp, d)) * step(0.0004, reach) * near * 0.4;
  }
  //                                                                                                       
  let gg = 2.0 * skn_GAP * skn_gk / skn_P; let mean = 1.0 - (1.0 - gg) * (1.0 - gg);
  let gw = max(ge, min(fe * 0.4, ge * 2.2));
  var cov = mk_line(d, gw, fe * 1.5) * mix(1.0, 0.5, saturate((gw / ge - 1.0) / 1.2));
  let knot = (1.0 - mk_ss(0.0, 0.014 + fe, skn_P * 0.2887 - abs(along2))) * near;
  cov = max(cov, knot * mk_line(d, ge * 2.2, fe * 1.5) * 0.8);
  let kvg = kv * (1.0 - 0.85 * mk_ss(0.06, 0.2, fmax / skn_P));
  cov = mix(mean, cov, kvg);
  let run = mk_vn(vec2f(along2 * 16.0 + er.y * 40.0, er.x * 40.0), 44u);
  let broad = mk_vn(q * 1.7, 45u);
  let amt = (0.15 + 1.5 * er.y * er.y) * mix(1.0, 0.3 + 1.4 * run, max(near, inner1 * 0.7)) * (0.5 + 1.0 * broad) + 0.4 * knot;
  var gc = mix(col * 1.2, skn_FILL, saturate(amt));
  gc = mix(mix(mcol * 1.2, skn_FILL, 0.6), gc, kvg);
  let inner = select(0.0, 1.0, present || d < E.x - 1e-5);
  cov *= mix(1.0, inner, kv);
  col = mix(col, gc, cov); r = mix(r, 0.7, cov * 0.8); o.f0 = mix(o.f0, 0.03, cov);
  sk_taux.y = cov;
  if (skn_rub > 0.0) {
    //                                                                  
    let s3 = mk_vn(vec2f(along * 1.5, q.y * 5.0), 87u) * 0.6 + mk_vn(vec2f(along * 5.0, q.y * 12.0), 88u) * 0.4;
    let k = skn_rub * mk_ss(0.35, 0.75, s3) * mix(1.0, 0.5 + t.r.y, kv) * saturate(skn_STREAK);
    col = mix(col, col * 2.2 + 0.006, k * 0.7); r += 0.06 * k;
  }
  if (skn_lost > 0.5) { col = mix(mcol, vec3f(0.16, 0.15, 0.14), kv); r = 0.9; o.f0 = 0.03; sl *= 0.2; }
  //                                                                           
  if (skn_calm > 0.0) {
    sl *= 1.0 - 0.9 * skn_calm;
    r = mix(r, max(mr, 0.4) + (r - mr) * 0.2, skn_calm);
    //                                                                                      
    let tw = max(0.004, fe * 0.6);
    let keepT = (1.0 - mk_ss(0.1, 0.3, fe / skn_P)) * (1.0 - mk_ss(0.4, 1.0, fmax / skn_P));
    let tr = saturate(mk_line(d, tw, fe * 1.6) * inner * keepT * skn_calm * skn_GRID);
    let body = mcol * (1.0 + 2.5 * skn_GLOW);
    let c0 = max(col.g, 0.002);
    col = mix(col, body, 0.7 * skn_calm) + vec3f(0.016) * tr;
    skn_lift = clamp(col.g / c0, 1.0, 8.0);
    o.f0 = mix(o.f0, 0.035 + 0.025 * skn_GLOW, skn_calm);
    o.cav = 1.0 - 0.3 * tr;
  }
  o.c = col; o.r = r; o.sl = sl;
  return o;
}
fn skn_abl(i: MkIn, x: MkExtra, q: vec2f, gx: vec2f, gy: vec2f, fp: f32) -> SknS {
  var o = skn_blank();
      //                                                                                      
      let n1 = skn_tex(q, 1, vec2f(2.0), gx, gy) - 0.5;
      let st = mk_vn(vec2f(q.x * 0.8, q.y * 4.0), 320u) * mk_vn(vec2f(q.x * 0.3, q.y * 1.5), 321u);
      let pi = floor((q.x - skn_W0) / skn_RING);
      o.c = skn_ABL * (1.0 + n1.y * 0.35 + (mk_h2(vec2i(i32(pi), 4), 322u) - 0.5) * 0.15);
      o.c = mix(o.c, o.c * 2.2, mk_ss(0.25, 0.65, st) * 0.35 * skn_STREAK * (1.0 - mk_ss(4.0, 16.0, x.extra.y - q.x)));
      o.r = 0.7 + n1.x * 0.1; o.f0 = 0.025;
      let Bm = textureSampleGrad(mk_tB, mk_s, q / 0.9, 3, gx / 0.9, gy / 0.9);
      o.sl = Bm.xy * mk_fin[3].d.w * 1.5;
      let j = skn_line((fract((q.x - skn_W0) / (skn_RING * 0.5) + 0.5) - 0.5) * skn_RING * 0.5, 0.003, fp, 3.0); o.c = mix(o.c, skn_FILL * 0.4, j * 0.6);
  return o;
}
fn skn_wall(i: MkIn, x: MkExtra, q: vec2f, gx: vec2f, gy: vec2f, fp: f32) -> SknS {
  var o = skn_blank();
      // side of a tile: glaze wraps over the top, bare body and filler below
      let outer = i.edge > 1.5; let hgt = i.uv.y / max(x.extra.x, 0.01);
      let n1 = mk_vn(i.pos.xy * 90.0 + i.pos.z * 50.0, 5u);
      if (outer) {
        o.c = skn_TILE * 1.2 * (0.9 + 0.2 * n1); o.r = skn_TR + 0.15;
      } else { o.c = mix(skn_TILE * 1.2, skn_FILL, 0.3); o.r = 0.7; }
  return o;
}
fn skn_felt(i: MkIn, x: MkExtra, q: vec2f, gx: vec2f, gy: vec2f, fp: f32) -> SknS {
  var o = skn_blank();
      let n1 = mk_vn(i.pos.xy * 200.0 + i.pos.zx * 130.0, 6u);
      if (i.edge > 1.5) { o.c = vec3f(0.07, 0.068, 0.065) * (0.75 + 0.4 * n1); o.r = 0.95; o.f0 = 0.03; o.cav = mix(0.5, 1.0, saturate(i.uv.y / x.extra.x)); }
      else { o.c = mix(skn_TILE * 1.3, skn_FILL, 0.6 * mk_vn(i.pos.xz * 9.0 + i.pos.y * 5.0, 44u)) * (0.85 + 0.3 * n1); o.r = 0.9; o.f0 = 0.03; }
  return o;
}
fn skn_cap(i: MkIn, x: MkExtra, q: vec2f, gx: vec2f, gy: vec2f, fp: f32) -> SknS {
  var o = skn_blank();
      //                                                                    
      let len = max(x.extra.x, 0.1); let R0 = max(x.extra.y, 0.2);
      let fromTip = len - i.uv.x;
      let ang = i.uv.y / 0.5;
      let rows = max(2.0, round((len - 0.16) / 0.2)); let rh = (len - 0.16) / rows;
      let t = fromTip - 0.16;
      var d = abs(t); var tone = 0.5;
      if (t > 0.0) {
        let ri = min(floor(t / rh), rows - 1.0);
        let rm = R0 * sin(min(1.5, (0.16 + (ri + 0.5) * rh) / len * 1.3)) / sin(1.3);
        let n = max(6.0, round(6.2831853 * rm / 0.2));
        let a = (ang / 6.2831853 + 0.5) * n + 0.5 * (ri % 2.0);
        let rHere = R0 * sin(min(1.5, fromTip / len * 1.3)) / sin(1.3);
        let da = (0.5 - abs(fract(a) - 0.5)) / n * 6.2831853 * rHere;
        let dr = min(t - ri * rh, (ri + 1.0) * rh - t);
        d = min(da, dr);
        let h = mk_h2v(vec2i(i32(ri), i32(floor(a)) % i32(n)), 370u); tone = h.x;
        o.sl = (h - 0.5) * 2.0 * skn_TILT * skn_vis(0.2, fp);
      }
      let kv = skn_vis(0.2, fp);
      o.c = skn_TILE * 1.15 * (1.0 + (tone - 0.5) * 0.16 * kv); o.r = skn_TR + 0.04 + (tone - 0.5) * 0.05 * kv; o.f0 = 0.035;
      let j = skn_line(d, skn_GAP * 0.5, fp, 2.2) * kv; o.c = mix(o.c, skn_FILL, j * 0.7);
  return o;
}
`;
}
