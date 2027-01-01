//
//
export const legacy = true;
export function wgsl(env) {
  const { f, look: L } = env;
  return /* wgsl */ `
//                                                             
fn skn_scr(p: vec2f, cell: vec2f, dens: f32, fp: f32, s: u32) -> f32 {
  var acc = 0.0;
  let g = p / cell; let ci = vec2i(floor(g));
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = ci + vec2i(i, j); let h = skn_r4(skn_h(c, s));
    if (h.w > dens) { continue; }
    let o = (vec2f(c) + h.xy) * cell;
    let a = (h.z - 0.5) * 0.8; let dir = vec2f(cos(a), sin(a));
    let L = cell.x * (0.15 + 0.35 * fract(h.w * 13.7));
    let r = p - o; let t = dot(r, dir); let u = t / L;
    if (abs(u) > 1.0) { continue; }
    let off = dot(r, vec2f(-dir.y, dir.x)) - (h.x - 0.5) * 0.08 * L * u * u;
    //                                       
    let w = (0.004 + 0.008 * h.y) * (1.0 - 0.6 * u * u);
    let brk = mk_ss(0.25, 0.7, mk_vn(vec2f(t * 45.0, off * 250.0) + h.xy * 50.0, s + 7u));
    acc = max(acc, (1.0 - mk_ss(0.0, w + fp, abs(off))) * (0.35 + 0.65 * h.z) * (1.0 - u * u) * (0.3 + 0.7 * brk));
  } }
  return acc;
}
//                                                                                 
fn skn_marks(p: vec3f) -> vec3f {
  let a = skn_ang(p); let w = (3.14159265 - abs(a)) * sign(a);   //                     
  let y = w * skn_R; let x = p.x;
  var rust = 0.0;
  for (var k = 0; k < 2; k++) {
    let o = select(vec2f(skn_NX - 9.0, -3.6), vec2f(skn_NX + 3.0, -5.2), k == 1);
    let t = o.x - x;
    if (t > -0.2 && t < 9.0) {
      let c = o.y - t * 0.12 - 0.02 * t * t;
      let wd = 0.06 + 0.025 * max(t, 0.0);
      let n = mk_vn(vec2f(t * 0.7, (y - c) * 14.0), 300u + u32(k));
      rust = max(rust, (1.0 - mk_ss(0.0, wd, abs(y - c))) * mk_ss(0.0, 0.2, t) * (1.0 - mk_ss(0.5, 6.0, t)) * (0.3 + 1.0 * n));
    }
  }
  var smear = 0.0;
  let nz = mk_ss(skn_NX - 1.0, skn_NX + 4.0, x);
  if (nz > 0.0) {
    let t = skn_X1 - x; let ay = abs(y);
    let f = ay - 0.35 * t - 0.03 * t * t;
    let n = mk_vn(vec2f(f * 0.9, t * 0.15 + sign(y) * 7.0), 310u) * 0.6 + 0.4 * mk_vn(vec2f(f * 5.0, t * 0.4), 311u);
    smear = mk_ss(0.5, 0.85, n) * nz * mk_ss(0.3, 2.0, ay) * 0.6;
  }
  for (var k = 0; k < skn_pins_N; k++) {
    let v = skn_pins[k]; let pa = v.y / skn_R; let py = (3.14159265 - abs(pa)) * sign(pa) * skn_R;
    let t = v.x - x;
    skn_rub = max(skn_rub, (1.0 - mk_ss(0.05, 0.4, abs(y - py))) * mk_ss(0.8, 1.6, t) * (1.0 - mk_ss(1.5, 5.0, t)));
  }
  let dmg = 1.0 - mk_ss(0.0, 1.2, x - skn_X0);
  return vec3f(rust, smear, dmg);
}
fn skn_wear0(p: vec2f, gx: vec2f, gy: vec2f, fp: f32, hull: bool, rad: f32, heatIn: f32, sootIn: f32, o0: SknS) -> SknS {
  var o = o0; var c = o.c; var r = o.r; var sl = o.sl;
  let fpy = max(abs(gx.y) + abs(gy.y), 1e-5);
  let near = 1.0 - mk_ss(0.004, 0.02, fp);
  let dx = sk_taux.x; let dy = sk_taux.y;
  let skirt = 1.0 - step(skn_LOX.x, p.x);
  var frost = 0.0; var soot = sootIn; var burn = heatIn; var scuff = 0.0; var scrape = 0.0;
  if (hull) {
    let x = p.x; let y = p.y;
    let side = sign(y);
    let edgeA = (3.14159265 - skn_half(x)) * skn_R;       //                     
    let de = edgeA - abs(y);                               //                                
    let sn = mk_vn(vec2f(x * 0.25, side * 5.0), 61u) * 0.65 + mk_vn(vec2f(x * 0.7, de * 0.5), 62u) * 0.35;
    let st2 = mk_vn(vec2f(x * 0.2, y * 0.5), 93u);
    let sk2 = 0.5 * mk_vn(vec2f(x * 0.25, y * 0.8), 91u) + 0.3 * mk_vn(vec2f(x * 0.6, y * 1.8), 92u) + 0.2 * st2;
    let hasT = step(0.01, skn_half(x));
    //                                                                                                
    let noseK = mk_ss(skn_NX - 4.0, skn_X1 - 3.0, x);
    let reachS = (1.1 + 2.0 * noseK + 0.8 * skirt) * (0.6 + 0.8 * sn);
    let drift = mk_vn(vec2f(x * 0.35, de * 0.6 + side * 9.0), 64u) * 0.7 + mk_vn(vec2f(x * 1.1, de * 1.3 + side * 4.0), 65u) * 0.3 - 0.5;
    let sc = (1.0 - mk_ss(-0.2, reachS * 1.15, de + drift * 0.9)) * hasT;
    burn = max(burn, sc * (0.75 + 0.35 * noseK) + 0.25 * noseK * (0.5 + sn));
    //                                                    
    let dcap = skn_CAPX - x;
    if (dcap > -0.1 && dcap < 2.5) { burn = max(burn, (1.0 - mk_ss(0.0, 1.0 + 1.2 * sn, dcap)) * 0.8 * hasT); }
    let up = x - skn_X0;
    let sk = 1.0 - mk_ss(-0.5, 1.0 + 5.0 * sk2 * sk2, up);
    soot = max(soot, sk * (0.6 + 0.5 * sk2) * skn_SOOT);
    burn = max(burn, (1.0 - mk_ss(0.5, 7.0, up + st2 * 3.0)) * 0.5);

    if (skn_FROST > 0.0) {
      for (var t = 0; t < 2; t++) {
        let T = select(skn_LOX, skn_CH4, t == 1);
        let lvl = mix(T.x, T.y, select(0.62, 0.5, t == 1) * saturate(skn_FROST * 1.4));
        let fn1 = mk_vn(vec2f(y * 0.5, f32(t) * 9.0), 71u) + 0.4 * mk_vn(vec2f(y * 2.5, x * 0.7), 72u);
        let e = min(x - T.x - 0.5, lvl - x) + (fn1 - 0.7) * 2.0;
        let clear = mk_ss(0.02, 0.16, min(abs(dx), abs(dy)));
        let patchy = 0.55 + 0.45 * mk_vn(p / vec2f(1.5, 2.5), 73u);
        frost = max(frost, mk_ss(-0.5, 2.0, e) * mix(0.6, 1.0, clear) * patchy * select(1.0, 0.8, t == 1));
      }
      frost *= saturate(skn_FROST * 1.3);
      for (var k = 0; k < skn_vents_N; k++) {
        let v = skn_vents[k]; let dd = vec2f(v.x - x, y - v.y);
        let wdt = 0.2 + max(dd.x, 0.0) * 0.3;
        let pl = (1.0 - mk_ss(0.0, wdt * 1.3, abs(dd.y) + (sk2 - 0.5) * 0.5)) * mk_ss(-0.3, 0.2, dd.x) * (1.0 - mk_ss(0.0, 4.0, dd.x));
        frost = max(frost, pl * v.z * (0.2 + 0.9 * sk2) * saturate(skn_FROST * 1.5));
      }
    }
    //                                                                                           
    for (var k = 0; k < skn_thr_N; k++) {
      let v = skn_thr[k]; let dd = vec2f(v.x - x, (y - v.y) * rad / skn_R);
      if (dd.x < -1.5 || dd.x > 4.0 || abs(dd.y) > 1.5) { continue; }
      let rr = length(vec2f(dd.x * select(1.3, 0.45, dd.x > 0.0), dd.y * 1.4)) / (v.w + 0.25);
      let nz = mk_vn(vec2f(dd.x * 1.2, dd.y * 2.0 + f32(k) * 3.0), 350u);
      let h = (1.0 - mk_ss(0.5, 1.8, rr + (nz - 0.5) * 0.3)) * v.z;
      burn = max(burn, h * 0.95);
      soot = max(soot, (1.0 - mk_ss(0.6, 1.3, rr + (nz - 0.5) * 0.3)) * 0.15 * v.z * saturate(skn_SCORCH * 2.0));
      r += 0.03 * h;
    }
    //                                                  
    for (var k = 0; k < skn_vents_N; k++) {
      let v = skn_vents[k]; let dd = vec2f(v.x - x, (y - v.y) * rad / skn_R);
      let len = 1.5 + 2.5 * v.z;
      if (dd.x < -0.4 || dd.x > len || abs(dd.y) > 1.0) { continue; }
      let wd = v.w * 1.3 + max(dd.x, 0.0) * 0.12;
      let nz = mk_vn(vec2f(dd.x * 0.8, dd.y * 5.0 + f32(k) * 5.0), 351u);
      let h = (1.0 - mk_ss(wd * 0.3, wd, abs(dd.y))) * mk_ss(-v.w * 1.5, 0.0, dd.x) * (1.0 - mk_ss(0.0, len, dd.x)) * (0.5 + nz) * v.z * saturate(skn_SCORCH * 2.0);
      c *= mix(vec3f(1.0), vec3f(0.86, 0.82, 0.78), saturate(h)); r += 0.04 * h;
    }
    //                             
    for (var k = 0; k < skn_pins_N; k++) {
      let v = skn_pins[k]; let dd = vec2f(v.x - x, y - v.y);
      scrape = max(scrape, (1.0 - mk_ss(0.15, 0.45, abs(dd.y))) * mk_ss(0.3, 0.8, dd.x) * (1.0 - mk_ss(2.0, 6.0, dd.x)));
    }
    for (var k = 0; k < skn_rails_N; k++) { let v = skn_rails[k]; scuff = max(scuff, 1.0 - mk_ss(0.1, 0.9, skn_seg(p, v.xy, v.zw))); }
    //                                                                  
    let rc = (skn_ROUTE.xy + skn_ROUTE.zw) * 0.5; let rh3 = (skn_ROUTE.zw - skn_ROUTE.xy) * 0.5;
    let along3 = 1.0 - mk_ss(rh3.x, rh3.x + 1.0, abs(x - rc.x));
    scuff = max(scuff, along3 * (1.0 - mk_ss(0.5, 1.8, abs(y - skn_RAILY - 0.3))) * 0.8);
    for (var k = 0; k < skn_ops_N; k++) {
      let v = skn_ops[k]; let cc = (v.xy + v.zw) * 0.5; let hs = (v.zw - v.xy) * 0.5;
      let od = skn_rr(p - cc, hs, 0.2);
      scuff = max(scuff, (1.0 - mk_ss(0.0, 0.7, od)) * 0.9);
    }
    for (var k = 0; k < skn_pan_N; k++) {
      let v = skn_pan[k]; let cc = (v.xy + v.zw) * 0.5; let hs = (v.zw - v.xy) * 0.5;
      let od = skn_rr(p - cc, hs, 0.15);
      scuff = max(scuff, (1.0 - mk_ss(0.0, 0.6, od)) * 0.8);
    }
    if (skn_FOOT.z > 0.0) { scuff = max(scuff, 1.0 - mk_ss(0.2, 1.0, length(p - skn_FOOT.xy))); }
  } else {
    burn = heatIn * (0.6 + 0.8 * mk_vn(p / 2.5, 63u));
  }
  //                                     
  if (burn > 0.005 && skn_SCORCH > 0.0) {
    let b = saturate(burn);
    c *= mix(vec3f(1.0), skn_iris(b), saturate(skn_SCORCH * 1.2) * mk_ss(0.0, 0.2, b));
    r += 0.02 * b * saturate(skn_SCORCH);
  }
  if (scrape > 0.01) {
    let s3 = mk_vn(vec2f(p.x * 1.2, p.y * 8.0), 85u) * mk_vn(vec2f(p.x * 0.5, p.y * 3.0), 86u);
    let k = scrape * mix(0.1, mk_ss(0.2, 0.55, s3), skn_vis(0.1, fpy)) * saturate(skn_SCORCH * 1.5);
    r += 0.04 * k; c *= 1.0 + 0.03 * k;
  }
  if (scuff > 0.01 && skn_SCUFF > 0.0) {
    //                                                                                                        
    let k = saturate(scuff * skn_SCUFF * 2.0);
    let cl = mk_ss(0.45, 0.7, mk_vn(p * vec2f(1.1, 1.8), 81u));
    let vis1 = 1.0 - mk_ss(0.005, 0.015, fp);
    if (vis1 > 0.0 && cl > 0.0) {
      let s1 = skn_scr(p, vec2f(0.3, 0.14), 0.3 * cl * k, fp, 360u);
      let s2 = skn_scr(p + 3.1, vec2f(0.16, 0.08), 0.25 * cl * k, fp, 361u);
      let sc2 = max(s1, s2 * 0.8) * vis1;
      r += 0.06 * sc2; c *= 1.0 - 0.08 * sc2;
    }
    let rub = cl * mk_ss(0.4, 0.85, mk_vn(p * vec2f(3.0, 7.0), 82u)) * k;
    r += 0.04 * rub; c *= 1.0 - 0.03 * rub;
  }
  if (soot > 0.005) {
    let k = saturate(soot);
    c = mix(c, vec3f(0.05, 0.047, 0.045), k * 0.8); r = mix(r, 0.6, k * 0.8); o.m *= 1.0 - 0.5 * k; o.an *= 1.0 - k;
  }
  if (frost > 0.005) {
    let gr = skn_tex(p, 0, vec2f(0.8), gx, gy);
    let fine = mix(0.5, mk_vn(p * 40.0, 75u) * 0.5 + mk_vn(p * 9.0, 76u) * 0.5, near);
    let k = saturate(frost * 1.0 + (fine - 0.5) * 0.5 * saturate(frost * 3.0)) * 0.8;
    let Bf = textureSampleGrad(mk_tB, mk_s, p / 1.3, 12, gx / 1.3, gy / 1.3);
    c = mix(c, vec3f(0.55, 0.59, 0.63) * (0.9 + 0.2 * fine), k);
    o.m = mix(o.m, 0.0, k); r = mix(r, 0.62, k); sl = mix(sl, sl * 0.5 + Bf.xy * 0.25, k); o.an *= 1.0 - k;
  }
  o.c = c; o.r = r; o.sl = sl;
  return o;
}
//                                                
fn skn_lost0(pos: vec3f, q: vec2f, sc: f32) -> f32 {
  if (skn_STREAK <= 0.0) { return 0.0; }
  let a = skn_ang(pos); let yb = (3.14159265 - abs(a)) * sign(a) * skn_R;
  for (var k = 0; k < 2; k++) {
    let o2 = select(vec2f(skn_NX - 9.0, -3.6), vec2f(skn_NX + 3.0, -5.2), k == 1);
    let dd = vec2f(o2.x - pos.x, o2.y - yb);
    if (abs(dd.x) < 0.4 && abs(dd.y) < 0.4) {
      let H0 = skn_hex(q); let H1 = skn_hex(q + dd / sc);
      if (all(H0.c == H1.c)) { return 1.0; }
    }
  }
  return 0.0;
}
//                                                          
fn skn_twea0(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  if (c.kind == SK_WALL || c.kind == SK_FELT || c.kind == SK_CAP) { return s; }
  if (c.kind == SK_ABL) {
    let st = mk_vn(vec2f(c.q.x * 0.8, c.q.y * 4.0), 320u) * mk_vn(vec2f(c.q.x * 0.3, c.q.y * 1.5), 321u);
    s.albedo = mix(s.albedo, s.albedo * 2.2, mk_ss(0.25, 0.65, st) * 0.35 * skn_STREAK * (1.0 - mk_ss(4.0, 16.0, c.extra.y - c.q.x)));
    return s;
  }
  let kv = 1.0 - mk_ss(0.22, 0.7, c.fp / skn_P);
  let w = mix(saturate(c.heat * 0.85 * skn_WEAR) * 0.93, saturate(c.heat * (0.7 + 0.3 * s.rnd.y) * skn_WEAR), kv);
  s.albedo = mix(s.albedo, s.albedo * vec3f(1.35, 1.32, 1.30), w * 0.8); s.rough += 0.07 * w;
  if (c.hull) {
    let fl = skn_marks(c.pos) * skn_STREAK;
    let per = mix(1.0, 0.6 + 0.8 * s.rnd.z, kv);
    s.albedo = mix(s.albedo, vec3f(0.07, 0.034, 0.018), saturate(fl.x * per) * 0.6); s.rough += 0.15 * saturate(fl.x);
    s.albedo = mix(s.albedo, s.albedo * 1.9 + 0.012, saturate(fl.y * per) * 0.6); s.rough += 0.12 * saturate(fl.y);
    if (skn_rub > 0.0) {
      let s3 = mk_vn(vec2f(c.pos.x * 1.5, c.q.y * 5.0), 87u) * 0.6 + mk_vn(vec2f(c.pos.x * 5.0, c.q.y * 12.0), 88u) * 0.4;
      let k = skn_rub * mk_ss(0.35, 0.75, s3) * mix(1.0, 0.5 + s.rnd.y, kv) * saturate(skn_STREAK);
      s.albedo = mix(s.albedo, s.albedo * 2.2 + 0.006, k * 0.7); s.rough += 0.06 * k;
    }
    if (c.kind != SK_EDGE && skn_lost0(c.pos, c.q, c.scale) > 0.5) { s.albedo = mix(s.albedo, vec3f(0.16, 0.15, 0.14), kv); s.rough = 0.9; s.f0 = 0.03; s.slope *= 0.2; }
  }
  return s;
}
`;
}
