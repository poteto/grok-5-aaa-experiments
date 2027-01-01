//
//

const f1 = (a) => (+a).toFixed(4);

export function mirrorCode(R, H) {
  return /* wgsl */ `
//           
fn gm_grad(c: vec2i, s: u32) -> vec2f { let a = mk_h2(c, s) * 6.2831853; return vec2f(cos(a), sin(a)); }
fn gm_gn(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = dot(gm_grad(i, s), f); let b = dot(gm_grad(i + vec2i(1, 0), s), f - vec2f(1.0, 0.0));
  let c = dot(gm_grad(i + vec2i(0, 1), s), f - vec2f(0.0, 1.0)); let d = dot(gm_grad(i + vec2i(1, 1), s), f - vec2f(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y) * 1.5;
}
const gm_rot = mat2x2f(1.6, 1.2, -1.2, 1.6);
//                                                                     
fn gm_fbm(p: vec2f, n: i32, g: f32, fp: f32, s: u32) -> f32 {
  var q = p; var a = 0.5; var t = 0.0; var fr = 1.0;
  for (var k = 0; k < n; k++) {
    let keep = 1.0 - smoothstep(0.25, 0.7, fp * fr);
    if (keep <= 0.0) { break; }
    t += a * keep * gm_gn(q, s + u32(k)); q = gm_rot * q + 3.7; a *= g; fr *= 2.0;
  }
  return t;
}
//                                  
fn gm_cell(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); var m = 2.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let h = mk_h2v(i + o, s); let d = vec2f(o) + 0.15 + 0.7 * h - f;
    m = min(m, dot(d, d) * (0.7 + 0.8 * fract(h.x * 7.3 + h.y * 3.1)));
  } }
  return saturate(1.0 - sqrt(m) * 1.25);
}

//                                                                                                
fn gm_cloud(p: vec2f, lead: f32, fp: f32, n: i32) -> vec2f {
  let w = vec2f(gm_gn(p * 0.7 + 4.1, 101u), gm_gn(p * 0.7 + 9.7, 102u));
  let q = p + w * 0.45;
  //                                      
  let front = gm_fbm(vec2f(q.x * 0.55, q.y * 1.25), 5, 0.55, fp, 110u) + lead;
  let det = gm_fbm(q * 3.5 + w * 0.6, n, 0.6, fp * 3.5, 120u);
  let k1 = 1.0 - smoothstep(0.2, 0.6, fp * 11.0);
  let k2 = 1.0 - smoothstep(0.2, 0.6, fp * 30.0);
  var c1 = 0.42; var c2 = 0.42;
  if (k1 > 0.0) { c1 = mix(0.42, gm_cell(q * 11.0 + det * 1.2, 131u), k1); }
  if (k2 > 0.0 && n > 3) { c2 = mix(0.42, gm_cell(q * 30.0 + det * 2.0, 132u), k2); }
  let cells = (c1 - 0.42) * 0.6 + (c2 - 0.42) * 0.5;
  let x = front + det * 0.7 + cells * 0.5;
  let body = smoothstep(0.0, 0.16, x);
  let core = smoothstep(0.0, 0.4, x);
  let lump = saturate(0.5 + (det + cells) * 1.4);
  var tau = body * (1.0 + 8.0 * core) * (0.25 + 1.5 * lump);
  //                                                 
  let field = smoothstep(-0.4, -0.05, front);
  tau = max(tau, smoothstep(0.7, 0.9, c2 * 0.8 + c1 * 0.45 + det * 0.4) * field * 3.0);
  //               
  let fib = gm_fbm(vec2f(q.x * 1.2, q.y * 6.0) + w * 2.0, 3, 0.6, fp * 6.0, 150u);
  let veil = smoothstep(0.0, 0.4, fib) * smoothstep(-0.35, 0.05, front) * 0.2;
  let op = 1.0 - exp(-tau * 0.4);
  return vec2f(saturate(max(op, veil)), tau / (tau + 5.0));
}

//                                                                            
fn gm_sky(d: vec3f, pc: vec3f, rho: f32, seed: vec3f, aa: f32, n: i32, Ls: vec3f) -> vec3f {
  let cs = clamp(dot(d, pc), -1.0, 1.0); let ang = acos(cs); let e = ang - rho;
  let air = vec3f(0.04, 0.1, 0.27);
  var sky = vec3f(0.0);
  if (e > -aa) {
    let h = max(e, 0.0);
    sky = vec3f(0.16, 0.34, 0.9) * exp(-h / 0.012) * 0.7 + vec3f(0.05, 0.12, 0.35) * exp(-h / 0.04) * 0.35 + vec3f(0.6, 0.75, 1.0) * exp(-h / 0.003) * 0.3;
    if (e > aa) { return sky; }
  }
  let D = 1.0 / sin(rho); let b = D * cos(min(ang, rho - 2e-4));
  let t = b - sqrt(max(b * b - D * D + 1.0, 0.0));
  let nrm = normalize(d * t - pc * D);
  let tx = normalize(cross(pc, vec3f(0.0, 0.0, 1.0))); let tz = cross(tx, pc);
  let mu = saturate(-dot(nrm, d));
  let sc = ${f1(R.cloudScale ?? 26)};
  let gp = vec2f(dot(nrm, tx) * 1.3, dot(nrm, tz)) * sc;
  let fp = t * aa * sc / max(mu, 0.1);
  //                                               
  let lx = (gp.x - seed.z * 2.5) * 0.4;
  let lead = 0.26 * exp(-lx * lx) - 0.24;
  let ca = cos(seed.x * 0.25 - 0.6); let sa = sin(seed.x * 0.25 - 0.6);
  let rot = mat2x2f(ca, sa, -sa, ca);
  let p = rot * gp + seed.xy * 13.1;
  let cl = gm_cloud(p, lead, fp, n);
  var rel = 0.75 + 0.35 * cl.y; var sh = 0.0;
  if (n > 3) {
    let lo = vec2f(dot(Ls, tx), dot(Ls, tz));
    let c2 = gm_cloud(p + rot * lo * 0.05, lead, fp * 2.0, 3);
    rel = clamp(rel + (cl.y - c2.y) * 0.8, 0.55, 1.25); sh = c2.x;
  }
  let sea = vec3f(0.008, 0.028, 0.09) * (1.0 - 0.45 * sh) + vec3f(0.015, 0.035, 0.07) * pow(1.0 - mu, 5.0);
  var c = mix(sea, vec3f(0.66, 0.7, 0.78) * rel, cl.x);
  //            
  let am = 1.0 / (mu + 0.04);
  let T = exp(-air * am * 0.7);
  c = c * T + (vec3f(1.0) - T) * vec3f(0.36, 0.52, 0.9) * 0.5;
  return mix(c, sky, smoothstep(-aa, aa, e));
}

fn gm_soft(v: f32, m: f32) -> f32 { return m * tanh(clamp(v / m, -4.0, 4.0)); }
fn gm_ry(d: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * d.x + s * d.z, d.y, c * d.z - s * d.x); }
fn gm_rx(d: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(d.x, c * d.y + s * d.z, c * d.z - s * d.y); }
fn gm_rz(d: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * d.x - s * d.y, s * d.x + c * d.y, d.z); }

//                                                                                                          
fn gm_box3(p: vec3f, b: vec3f) -> f32 { let d = abs(p) - b; return length(max(d, vec3f(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0); }
fn gm_cap3(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 { let pa = p - a; let ba = b - a; return length(pa - ba * saturate(dot(pa, ba) / dot(ba, ba))) - r; }
fn gm_rad(x: f32) -> f32 {
  if (x < 8.0) { return 4.5; }
  let u = min(x - 8.0, 13.0); return max(sqrt(max(24.8 * 24.8 - u * u, 0.0)) - 20.3, 0.0);
}
//                                                                
fn gm_ship(p: vec3f) -> vec2f {
  let rr = length(p.yz);
  var r = vec2f(max((rr - gm_rad(p.x)) * 0.9, max(p.x - 20.5, -30.0 - p.x)), 0.0);
  //                     
  let fz = vec3f(p.x, p.y, abs(p.z));
  let fa = fz - vec3f(-22.0, -0.5, 6.0);
  var fl = gm_box3(vec3f(fa.x + fa.z * 0.6, fa.y, fa.z), vec3f(5.0, 0.12, 2.2));
  let fb = fz - vec3f(14.5, -0.3, 4.6);
  fl = min(fl, gm_box3(vec3f(fb.x + fb.z * 0.7, fb.y, fb.z), vec3f(2.6 - fb.z * 0.4, 0.1, 1.6)));
  if (fl < r.x) { r = vec2f(fl, 1.0); }
  //                                                          
  if (rr < 6.5 && abs(p.x) < 12.0) {
    //                      
    for (var i = 0; i < 2; i++) {
      let a = select(-0.42, 0.30, i == 0);
      let o = vec2f(cos(a), sin(a));
      let seg = 3.2; let off = f32(i) * 1.3;
      let cx = (floor((p.x + off) / seg) + 0.5) * seg - off;
      let c = o * 4.68; let c0 = o * 4.5;
      var d = gm_cap3(p, vec3f(cx - 1.2, c), vec3f(cx + 1.2, c), 0.035);
      let px = cx + 1.1 * sign(p.x - cx);
      d = min(d, gm_cap3(p, vec3f(px, c0), vec3f(px, c), 0.03));
      if (d < r.x) { r = vec2f(d, 2.0); }
    }
    //               
    let a3 = -0.08; let o3 = vec2f(cos(a3), sin(a3)); let t3 = vec2f(-o3.y, o3.x);
    let l3 = vec3f(p.x - 4.6, dot(p.yz, o3) - 4.5, dot(p.yz, t3));
    let rim = max(gm_box3(l3, vec3f(1.0, 0.08, 0.8)), -gm_box3(l3, vec3f(0.88, 0.3, 0.68)));
    if (rim < r.x) { r = vec2f(rim, 3.0); }
  } else if (abs(p.x) < 12.5) { r.x = min(r.x, max(rr - 6.4, 0.05)); }
  return r;
}
fn gm_shipN(p: vec3f) -> vec3f {
  let e = vec2f(0.004, -0.004);
  return normalize(e.xyy * gm_ship(p + e.xyy).x + e.yyx * gm_ship(p + e.yyx).x + e.yxy * gm_ship(p + e.yxy).x + e.xxx * gm_ship(p + e.xxx).x);
}
fn gm_shadow(p: vec3f, L: vec3f) -> f32 {
  var t = 0.03; var s = 1.0;
  for (var i = 0; i < 14; i++) {
    let d = gm_ship(p + L * t).x;
    s = min(s, 12.0 * d / t);
    if (s < 0.02 || t > 3.0) { break; }
    t += clamp(d, 0.03, 0.5);
  }
  return saturate(s);
}

//                                                                                                                 
fn gm_env(d: vec3f, pc: vec3f, rho: f32, Ls: vec3f) -> vec3f {
  let e = acos(clamp(dot(d, pc), -1.0, 1.0)) - rho;
  let g = smoothstep(0.06, -0.12, e);
  let earth = mix(vec3f(0.62, 0.68, 0.78), vec3f(0.16, 0.2, 0.28), smoothstep(0.0, -0.8, e));
  var c = mix(vec3f(0.025, 0.026, 0.03), earth, g);
  let s = max(dot(d, Ls), 0.0);
  c += vec3f(1.0, 0.98, 0.95) * (pow(s, 60.0) * 3.0 + pow(s, 8.0) * 0.18);
  return c;
}

//                                                                                                          
fn gm_hull(o: vec3f, d: vec3f, L: vec3f, B: mat3x3f, pc: vec3f, rho: f32, Ls: vec3f, aa: f32) -> vec4f {
  //                          
  let a = dot(d.yz, d.yz); let b = dot(o.yz, d.yz); let cc = dot(o.yz, o.yz) - 81.0;
  let disc = b * b - a * cc;
  if (disc < 0.0 || a < 1e-6) { return vec4f(0.0); }
  let sq = sqrt(disc); var t = max((-b - sq) / a, 0.0); let t1 = min((-b + sq) / a, 60.0);
  var hit = false; var m = 0.0; var near = 1e9; var tn = 0.0; var mn = 0.0;
  for (var i = 0; i < 72; i++) {
    let h = gm_ship(o + d * t);
    let w = max(t * aa, 0.002);
    let k = h.x / w;
    if (k < near) { near = k; tn = t; mn = h.y; }
    if (h.x < w * 0.3) { hit = true; m = h.y; break; }
    t += max(h.x, w * 0.5);
    if (t > t1) { break; }
  }
  var cov = 1.0;
  if (!hit) { if (near > 1.5) { return vec4f(0.0); } cov = saturate(1.0 - near / 1.5) * 0.6; t = tn; m = mn; }
  let p = o + d * t; var n = gm_shipN(p);
  let fw = max(t * aa, 0.003);
  var sh = 1.0; if (abs(p.x) < 12.0 && length(p.yz) < 6.6) { sh = gm_shadow(p + n * 0.01, L); }
  let nl = max(dot(n, L), 0.0);
  let th = atan2(p.z, p.y);
  let up = (B * n).y;
  let fill = vec3f(0.05, 0.055, 0.065) * (0.6 + 0.4 * -up) + 0.02;
  var c: vec3f;
  if (m < 0.5) {
    let s = vec2f(p.x, th * 4.5);
    let ring = floor(s.x / 1.83);
    let fy = s.y / 2.4 + mk_h2(vec2i(i32(ring), 1), 3u);
    let hv = mk_h2v(vec2i(i32(ring), i32(floor(fy))), 5u) - 0.5;
    let hr = mk_h2(vec2i(i32(ring), 9), 6u) - 0.5;
    let fx = fract(s.x / 1.83) - 0.5;
    let tg = vec3f(0.0, -n.z, n.y);
    let nb = normalize(n + vec3f(hr * 0.10 + fx * 0.10, 0.0, 0.0) + tg * hv.y * 0.10);
    let rr = B * reflect(d, nb);
    if (th > 1.25 || th < -1.9) {
      //           
      let tc = mk_h2(vec2i(floor(s / 0.3)), 9u);
      c = vec3f(0.035 + 0.02 * tc * (1.0 - smoothstep(0.05, 0.2, fw))) * (nl * sh * 1.5 + 0.3) + gm_env(rr, pc, rho, Ls) * 0.08;
    } else {
      //                                                                                                
      let ang = th + hr * 0.07 + fx * 0.06 + hv.y * 0.03;
      let band = exp(-abs(ang - 0.2) * 14.0) * 1.7 + exp(-abs(ang - 0.2) * 5.0) * 0.1;
      let band2 = exp(-abs(ang + 0.4) * 14.0) * 0.5 + exp(-abs(ang - 0.75) * 14.0) * 0.5;
      let side = smoothstep(-0.8, 0.8, ang);
      c = mix(vec3f(0.012, 0.013, 0.016), vec3f(0.06, 0.064, 0.075), side) + gm_env(rr, pc, rho, Ls) * 0.1;
      c += vec3f(0.95, 0.97, 1.0) * (band + band2) * (0.7 + 0.6 * (hv.x + 0.5));
      c *= (0.65 + 0.7 * (hr + 0.5)) * (0.75 + 0.5 * (hv.x + 0.5)) * (0.3 + 0.7 * sh);
      let weld = mk_line(gr_rep(s.x, 1.83), 0.025, fw);
      let seam = mk_line(gr_rep(fy * 2.4, 2.4), 0.012, fw);
      c = mix(c, c * 0.4 + vec3f(0.012), weld); c = mix(c, c * 0.6 + vec3f(0.006), seam);
      //             
      let bq = vec2f(p.x - 4.6, (th + 0.08) * 4.5);
      let bay = gr_box(bq, vec2f(0.88, 0.68));
      if (bay < fw) {
        let inner = 0.015 + 0.08 * smoothstep(0.1, 0.6, bq.y);
        c = mix(c, vec3f(inner), mk_step(-bay, fw));
      }
    }
  } else if (m < 1.5) {
    let rr = B * reflect(d, n);
    c = select(vec3f(0.04) * (nl + 0.4), gm_env(rr, pc, rho, Ls) * 0.8 + 0.08 * nl, n.y > 0.0);
  } else if (m < 2.5) {
    c = vec3f(0.6, 0.45, 0.25) * (nl * sh * 0.8 + fill * 1.5);
  } else {
    c = vec3f(0.5, 0.5, 0.5) * (nl * sh * 0.8 + fill);
  }
  return vec4f(c, cov);
}

//                                                                                              
//                                           
fn gm_lock(d: vec3f, side: f32, aa: f32) -> vec4f {
  let o = vec3f(0.15 * side, 0.05, 0.0);
  let hs = vec3f(1.5, 1.25, 1.3);
  let inv = 1.0 / (d + vec3f(1e-5));
  let tt = (sign(d) * hs - o) * inv;
  let t = min(tt.x, min(tt.y, tt.z));
  let q = o + d * t;
  let fw = max(aa * t * 1.5, 0.004);
  var s = q.xy; var face = 0.0; var n = 1.0;
  if (t == tt.x) { s = q.zy; face = 1.0; n = 0.75; } else if (t == tt.y) { s = q.xz; face = 2.0; n = select(0.55, 0.9, d.y > 0.0); }
  //                          
  let door = gr_box(q.xy - vec2f(0.0, 0.1), vec2f(0.85, 0.7)) - 0.25;
  let front = face == 0.0 && d.z > 0.0;
  let cell = vec2f(0.62, 0.46);
  let ci = floor(s / cell); let cq = (fract(s / cell) - 0.5) * cell;
  let h = mk_h2(vec2i(ci), 77u);
  let seam = mk_line(gr_box(cq, cell * 0.5), 0.008, fw);
  //                                      
  let spill = 0.25 + 1.0 * exp(-max(1.3 - q.z, 0.0) * 0.9);
  var c = vec3f(0.05 + 0.07 * h) * n * spill * (1.0 - 0.6 * seam);
  c *= 0.85 + 0.3 * smoothstep(-0.2, 0.2, cq.y);
  //                                                      
  if (face == 2.0 && d.y > 0.0) { let l = gr_box(vec2f(abs(q.x) - 0.8, q.z), vec2f(0.05, 0.9)); c = mix(c, vec3f(1.5, 1.4, 1.25), 1.0 - smoothstep(-fw, fw, l)); }
  if (face == 1.0) { c = mix(c, vec3f(0.5, 0.42, 0.3) * spill, mk_line(q.y + 0.1, 0.025, fw)); }
  var cov = 1.0;
  if (front) {
    cov = smoothstep(-fw, fw, door);
    let rim = 1.0 - smoothstep(0.06, 0.06 + fw * 2.0, door);
    c = mix(c, vec3f(0.6, 0.58, 0.55) * (0.4 + 0.8 * smoothstep(-0.8, 0.8, q.y)), rim);
  }
  return vec4f(c, cov);
}

//                                                                                            
fn gr_composed(P: vec3f, N: vec3f, V: vec3f, L: vec3f, M: mat3x3f, px: f32, time: f32) -> vec4f {
  let Xh = normalize(M[0]); let U = normalize(M[1]); let F = normalize(M[2]);
  var rt = cross(OF.up.xyz, V); if (dot(rt, rt) < 1e-4) { rt = OF.right.xyz; }
  rt = normalize(rt); let upv = cross(V, rt);

  var m1 = vec2f(0.0); var m2 = vec2f(0.0); var ws = 0.0;
  let low = mix(-0.72, -0.5, 1.0 - smoothstep(-0.5, 0.0, dot(V, U)));
  for (var i = 0; i < 9; i++) {
    let lam = (f32(i) / 8.0 * 2.0 - 1.0) * 1.15;
    let top = 0.72 - 0.08 * lam * lam;
    for (var j = 0; j < 6; j++) {
      let phi = mix(low, top, f32(j) / 5.0);
      let n = Xh * sin(lam) + (U * sin(phi) + F * cos(phi)) * cos(lam);
      let w = smoothstep(0.15, 0.5, dot(n, V));
      let o = vec2f(dot(n, rt), dot(n, upv));
      m1 += o * w; m2 += o * o * w; ws += w;
    }
  }
  var mid = vec2f(0.0); var ext = vec2f(0.8, 0.6);
  if (ws > 0.05) { mid = m1 / ws; ext = sqrt(max(m2 / ws - mid * mid, vec2f(0.0))) * 1.75; }

  let A0 = gr_lay(0, time); let A1 = gr_lay(1, time); let A2 = gr_lay(2, time); let A3 = gr_lay(3, time); let A4 = gr_lay(4, time);
  var mv = vec2f(0.0); var tw = 0.0; var tr = 0.0;
  if (A2.w > 0.0) {
    let dF = F - normalize(A0.xyz); let dU = U - normalize(A4.xyz);
    mv = vec2f(dot(dF, rt), dot(dF, upv)) * A2.w;
    tw = gm_soft((dot(dU, rt) * dot(A4.xyz, upv) - dot(dU, upv) * dot(A4.xyz, rt)) * A2.w * 0.5, 0.25);
    tr = gm_soft((P.x - A2.x) * A4.w, 0.5);
  }
  let shift = vec2f(gm_soft(mv.x + tr * 0.5, 0.4), gm_soft(mv.y * 0.7, 0.18));

  //                                                                                                               
  let o = vec2f(dot(N, rt), dot(N, upv));
  let span = clamp(max(ext.y, ext.x * 0.62), 0.32, 0.85);
  let fov = ${f1(R.fov ?? 1.0)};
  let q0 = (o - mid) / span;
  let r0 = length(q0);
  let a0 = 2.0 * asin(0.5);
  let th1 = min(2.0 * asin(min(r0 * 0.5, 0.995)) / a0 * fov, 2.8);
  var d = vec3f(q0 / max(r0, 1e-5) * sin(th1), cos(th1));
  let edgeK = 1.0 / max(sqrt(max(1.0 - r0 * r0 * 0.25, 0.0)), 0.3);
  let aa = max(px / 0.15 / span * fov * edgeK, 0.0015);
  d = gm_rz(d, -(A0.w + tw));
  d = gm_rx(gm_ry(d, shift.x), shift.y);

  let rho = ${f1(R.rho ?? 1.36)};
  let elL = (A1.z + ${f1(R.limb ?? 0)}) * fov - rho;
  let pc = vec3f(0.0, sin(elL), cos(elL));
  let seed = vec3f(A1.y * 1.37 + 0.4, A1.y * 2.11 + 1.3, A3.z);
  let Ls = normalize(vec3f(A1.w * 0.6, 0.55, 0.35));
  let oct = select(5, 3, aa > 0.03);

  var col = vec3f(0.0);
  {
    var hc = vec4f(0.0);
    ${
      H.on
        ? `{
      //                                                                       
      let yaw = A3.y; let side = A1.x;
      let ax = normalize(vec3f(side * cos(yaw), 0.0, sin(yaw)));
      let elH = (A3.x + ${f1(R.rim ?? 0)}) * fov;
      let hgt = ${f1(R.height ?? 3.4)}; let D = 4.5 + hgt;
      let dipA = acos(4.5 / D);
      //                                                                                  
      let across = max(abs(ax.x), 0.2);
      let tilt = elH + atan(tan(dipA) * across);
      let up0 = gm_rx(vec3f(0.0, 1.0, 0.0), tilt);
      let ax0 = gm_rx(ax, tilt);
      let B = mat3x3f(ax0, up0, cross(ax0, up0));
      let Bi = transpose(B);
      let os = vec3f(tr * 3.0 + A1.y * 0.37 - 1.5, D, 0.0);
      hc = gm_hull(os, Bi * d, normalize(Bi * Ls), B, pc, rho, Ls, aa);
    }`
        : ''
    }
    if (hc.a < 0.99) {
      //                                                              
      let az = atan2(d.x, d.z) * ${f1(R.bow ?? 0.7)}; let hz = length(d.xz);
      col = gm_sky(vec3f(sin(az) * hz, d.y, cos(az) * hz), pc, rho, seed, aa, oct, Ls);
    }
    col = mix(col, hc.rgb, hc.a);
    if (gr_lay(5, time).x > 0.5) { let w = gm_lock(d, A1.x, aa); col = mix(col, w.rgb, w.a); }
  }
  //                                                                                                    
  let fall = 1.0 - 0.35 * smoothstep(0.8, 1.7, length(q0 / vec2f(clamp(ext.x / span, 0.8, 1.4), 1.0)));
  let gq = q0 - vec2f(A1.w * 0.5, 0.3);
  let glow = ${f1(R.coatGlow ?? 0.012)} * (0.5 + 1.0 * exp(-dot(gq, gq) * 1.5));
  return vec4f(col * fall + vec3f(glow), 0.0);
}
`;
}
