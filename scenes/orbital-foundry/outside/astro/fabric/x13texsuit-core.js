export const TILE = 0.144;
const HELP = /* wgsl */ `
fn x13texsuit_u(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn x13texsuit_h(c: vec2f, s: u32) -> u32 { let q = bitcast<vec2u>(vec2i(c)); return x13texsuit_u((q.x * 1597334677u) ^ (q.y * 3812015801u) ^ (s * 2654435761u)); }
fn x13texsuit_r(h: u32, n: u32) -> f32 { return f32(x13texsuit_u(h + n * 0x9E3779B9u) >> 8u) / 16777216.0; }
fn x13texsuit_w(c: vec2f, n: vec2f) -> vec2f { return c - n * floor(c / n); }
//                                                                       
fn x13texsuit_f(s: f32, t: f32) -> f32 { return 1.0 - smoothstep(0.28, 0.62, t / s); }
//                                                                   
fn x13texsuit_n(p: vec2f, n: vec2f, s: u32) -> vec3f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a0 = x13texsuit_w(i, n); let a1 = x13texsuit_w(i + 1.0, n);
  let a = x13texsuit_r(x13texsuit_h(a0, s), 0u); let b = x13texsuit_r(x13texsuit_h(vec2f(a1.x, a0.y), s), 0u);
  let c = x13texsuit_r(x13texsuit_h(vec2f(a0.x, a1.y), s), 0u); let d = x13texsuit_r(x13texsuit_h(a1, s), 0u);
  let k = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * vec2f(b - a + k * u.y, c - a + k * u.x));
}
//                                                       
fn x13texsuit_y(x: f32) -> vec2f { let q = clamp(x, -1.0, 1.0); return vec2f(1.0 - q * q, select(0.0, -2.0 * q, abs(x) < 1.0)); }
`;

const WEAVE = /* wgsl */ `
//                                                                                                              
fn x13texsuit_cloth(uv: vec2f, t: f32, N: f32, M: f32, tw: f32, twill: f32, depth: f32, s: u32) -> TxD {
  var d = tx_d();
  let T = 0.144; let P = T / N;
  let q0 = uv / T;
  //                                    
  let wa = x13texsuit_n(q0 * 12.0, vec2f(12), s + 1u); let wb = x13texsuit_n(q0 * 12.0, vec2f(12), s + 2u);
  let wc = x13texsuit_n(q0 * 3.0, vec2f(3), s + 11u);
  let wd = x13texsuit_n(q0 * 3.0, vec2f(3), s + 12u);
  let q = q0 * N + (vec2f(wa.x, wb.x) - 0.5) * 2.2 + (vec2f(wc.x, wd.x) - 0.5) * 13.0;
  var tone = 0.0; var g = vec2f(0); var h = 0.0; var cav = 0.0; var rg = 0.0; var va = 0.0; var top = 0.5;

  //                                                                                                     
  let v0 = x13texsuit_f(P * 4.0, t);
  if (v0 > 0.0) {
    let na = vec2f(N / 4.0, 8.0); let nb = vec2f(8.0, N / 4.0);
    let a = x13texsuit_n(q0 * na, na, s + 3u); let b = x13texsuit_n(q0 * nb, nb, s + 4u);
    tone += ((a.x - 0.5) + (b.x - 0.5)) * 0.035 * v0;
    g += vec2f(a.y, b.z) * 0.035 * v0;
  }

  //                                                                                      
  var rib = 0.0;
  if (M > 0.0) {
    let R = P * M;
    let rd = (fract(q / M + 0.5) - 0.5) * R;
    let w0 = P * 0.5; let w = max(w0, t * 0.9); let k = w0 / w;
    let vr = x13texsuit_f(R * 0.5, t);
    let ra = x13texsuit_y(rd.x / w); let rb = x13texsuit_y(rd.y / w);
    //                                                          
    let ri = x13texsuit_w(floor(q / M + 0.5), vec2f(N / M));
    let ta = 0.25 + 1.1 * smoothstep(0.2, 0.85,  x13texsuit_n(vec2f(ri.x + 0.0, q0.y * 6.0), vec2f(N / M, 6.0), s + 5u).x);
    let tb = 0.25 + 1.1 * smoothstep(0.2, 0.85,  x13texsuit_n(vec2f(q0.x * 6.0, ri.y), vec2f(6.0, N / M), s + 6u).x);
    let A = 0.0001 * k * vr;
    let inter = select(1.0, 0.55, ra.x > 0.0 && rb.x > 0.0);
    g += vec2f(ra.y * ta, rb.y * tb) / w * A * inter;
    h += max(ra.x * ta, rb.x * tb) * A;
    rib = max(ra.x * ta, rb.x * tb) * k * 0.8;
    //                               
    let gw = max(w0 * 1.9, t);
    let ga = max(1.0 - abs(rd.x) / gw, 0.0); let gb = max(1.0 - abs(rd.y) / gw, 0.0);
    let sh = max((ga - ra.x * 0.8) * ta, (gb - rb.x * 0.8) * tb) * 0.8;
    let mean = 1.2 * (w0 * 1.9 * 0.55) / R;
    let shk = max(sh, 0.0) * (w0 * 1.9 / gw);
    cav += shk * 0.15 * vr;
    tone += ((rib - 1.2 * (w0 * 1.33) / R) * 0.03 - (shk - mean) * 0.07) * vr;
    rg -= rib * 0.05;
  }

  //                          
  let v1 = x13texsuit_f(P * 1.5, t);
  va += (1.0 - v1) * 0.02;
  if (v1 > 0.0) {
    let c = floor(q); let u = q - c - 0.5; let cw = x13texsuit_w(c, vec2f(N));
    let ci = vec2i(cw);
    var warp = ((ci.x + ci.y) & 1) == 0;
    var run = 0.0; var span = 1.0;
    if (twill > 0.0) { let m = (ci.x + ci.y) & 3; warp = m < 2; run = f32(m & 1) - 0.5; span = 2.0; }
    let ac = select(u.y, u.x, warp); let al = (select(u.x, u.y, warp) + run) / span;
    let v2 = x13texsuit_f(P * 1.3 / tw, t);
    let yy = (ac + 0.5) * tw; let yi = min(floor(yy), tw - 1.0);
    let id = select(cw.y, cw.x, warp) * tw + yi + select(0.0, 4096.0, warp);
    let yh = x13texsuit_h(vec2f(id, 7.0), s + 7u);
    let yr = x13texsuit_r(yh, 0u);
    //                                                     
    let along = select(q0.x, q0.y, warp);
    let sl = x13texsuit_n(vec2f(along * 16.0 + yr * 16.0, id), vec2f(16.0, 65536.0), s + 8u).x;
    let thick = 0.82 + 0.36 * sl;
    let ya = (yy - yi) * 2.0 - 1.0;
    let one = x13texsuit_y(ya / min(1.0, 0.9 + 0.2 * thick));
    let all = x13texsuit_y(ac * 2.0);
    let sec = mix(vec2f(all.x, all.y * 2.0), vec2f(one.x * 0.75 + all.x * 0.25, one.y * 1.5 * tw + all.y * 0.5), v2);
    //                                                          
    let ar = x13texsuit_y(al * 2.0);
    let arch = 0.6 + 0.4 * ar.x; let darch = 0.8 * ar.y / span;
    let cr = x13texsuit_r(x13texsuit_h(cw, s + 9u), 0u);
    let A = depth * thick * (0.8 + 0.4 * cr) * (1.0 - 0.5 * saturate(rib));
    let hh = sec.x * arch;
    let ga = sec.y * arch * A; let gl = sec.x * darch * A;
    g += select(vec2f(gl, ga), vec2f(ga, gl), warp) * v1;
    h += (hh - 0.578) * A * P * v1;
    cav += (1.0 - hh) * 0.4 * v1;
    top = mix(0.5, hh, v1);
    //                                                                          
    let dirT = select(-0.018, 0.018, warp);
    tone += ((hh - 0.578) * 0.22 + (yr - 0.5) * 0.04 + (sl - 0.5) * 0.06 + dirT) * v1;
    rg += (0.578 - hh) * 0.12 * v1;
    va += (1.0 - v2) * v1 * 0.01;
  }
  d.color = vec3f(1.0 + tone - select(0.0, 0.005 * x13texsuit_f((P * M) * 0.5, t), M > 0.0)); d.slope = g; d.height = h; d.cavity = 1.0 - saturate(cav); d.rough = rg; d.variance = va; d.extra = top;
  return d;
}

//                                                                                                    
//                                           
fn x13texsuit_marks(d0: TxD, uv: vec2f, t: f32, amp: f32, M: f32, s: u32) -> TxD {
  var d = d0; let T = 0.144;
  let vc = x13texsuit_f(0.008, t);
  if (vc > 0.0) {
    let C = T / M; let c0 = floor(uv / C); let Z = 3.0 / M;
    var g = vec2f(0); var cv = 0.0; var hh = 0.0; var rub = 0.0;
    let vr = x13texsuit_f(0.002 * Z, t);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let c = c0 + vec2f(f32(i), f32(j)); let cw = x13texsuit_w(c, vec2f(M));
      let h0 = x13texsuit_h(cw, s + 21u);
      let r0 = x13texsuit_r(h0, 0u);
      if (r0 > 0.8) { continue; }
      let an = (x13texsuit_r(h0, 1u) - 0.5) * 0.9 + 0.15;
      let dir = vec2f(cos(an), sin(an)); let nrm = vec2f(-dir.y, dir.x);
      let ctr = (c + 0.25 + 0.5 * vec2f(x13texsuit_r(h0, 2u), x13texsuit_r(h0, 3u))) * C;
      let r = (uv - ctr) / Z; let X = dot(r, dir); let Y = dot(r, nrm);
      if (abs(X) > 0.034 || abs(Y) > 0.03) { continue; }
      //                                                              
      let sp = 0.009 + 0.007 * x13texsuit_r(h0, 4u);
      let bow = (x13texsuit_r(h0, 5u) - 0.5) * 20.0;
      let Yb = Y - bow * X * X;
      let k = clamp(round(Yb / sp), -1.0, 1.0);
      let hk = x13texsuit_u(h0 + u32(k + 2.0) * 77u);
      let L = 0.014 + 0.016 * x13texsuit_r(hk, 0u);
      let x = (X - (x13texsuit_r(hk, 1u) - 0.5) * 0.012) / L;
      if (abs(x) < 1.0) {
        let env = (1.0 - x * x);
        let y = Yb - k * sp - (x13texsuit_r(hk, 2u) - 0.5) * sp * 0.3;
        let w = max(0.0024 + 0.0016 * x13texsuit_r(hk, 3u), t / Z * 0.9) * (0.5 + 0.5 * env);
        let z = y / w;
        let e = exp(-z * z); let z2 = (z - 1.6) * 0.75; let e2 = exp(-z2 * z2);
        let A = amp * env * (0.6 + 0.8 * x13texsuit_r(hk, 4u)) * w * 0.36;
        let dz = (2.0 * z * e - 1.5 * z2 * e2 * 0.55) / w;
        g += (nrm - dir * 2.0 * bow * X) * dz * A; hh += (0.55 * e2 - e) * A * Z; cv = max(cv, e * env);
      }
      //                                                       
      if (r0 < 0.3) {
        let q = vec2f(X / 0.022, (Y - 0.004) / 0.011); let e = length(q);
        if (e < 1.2) {
          let body = 1.0 - smoothstep(0.3, 1.1, e);
          let lane = Y / 0.0016; let li = floor(lane); let hl = x13texsuit_u(h0 + u32(li + 64.0) * 131u);
          let la = x13texsuit_r(hl, 0u); let lb = x13texsuit_r(hl, 1u);
          let st = saturate(1.0 - abs(X - (la - 0.5) * 0.02) / (0.006 + 0.014 * lb)) * (1.0 - abs(fract(lane) - 0.5) * 2.0) * step(0.25, la);
          rub = max(rub, body * mix(0.22, st * 1.6, vr));
        }
      }
    } }
    d.slope += g * vc; d.height += hh * vc; d.cavity *= 1.0 - 0.35 * cv * vc;
    d.color *= 1.0 + (0.013 + (0.07 - cv) * 0.12 + (0.012 - rub) * 0.22) * vc;
    d.rough += rub * 0.08;
  } else { d.variance += 0.004; }

  //                                                  
  let vf = x13texsuit_f(0.0007, t);
  let zone = smoothstep(0.62, 0.8, x13texsuit_n(uv / T * 6.0, vec2f(6), s + 30u).x);
  d.rough += zone * 0.04;
  if (vf > 0.0 && zone > 0.0) {
    let C = T / 48.0; let c = floor(uv / C); let h0 = x13texsuit_h(x13texsuit_w(c, vec2f(48)), s + 31u);
    if (x13texsuit_r(h0, 0u) < zone * 0.8) {
      let an = x13texsuit_r(h0, 1u) * 6.2832; let dir = vec2f(cos(an), sin(an)); let nrm = vec2f(-dir.y, dir.x);
      let r = uv - (c + 0.5) * C; let L = C * (0.25 + 0.2 * x13texsuit_r(h0, 2u));
      let x = dot(r, dir) / L; let y = dot(r, nrm) - (x * x - 0.5) * L * 0.35;
      let w = max(0.00011, t * 0.6);
      let f = saturate(1.0 - abs(y) / w) * saturate((1.0 - abs(x)) * 4.0) * (0.00011 / w) * vf;
      d.color *= 1.0 + 0.16 * f; d.slope += nrm * sign(y) * -0.5 * f; d.height += f * 0.0001; d.rough += f * 0.1;
    }
  }
  return d;
}
`;
const STITCH = /* wgsl */ `
// One row of lockstitch. uv = (along, across) in metres; pitch per stitch. extra = thread cover.
fn x13texsuit_stitch(uv: vec2f, t: f32, pitch: f32, pk: f32) -> TxD {
  var d = tx_d();
  let R = select(0.00036, 0.00046, pk < 1.2);
  if (abs(uv.y) > 0.03) { return d; }
  let v = x13texsuit_f(pitch * 0.6, t);
  //                                         
  let cw = max(0.002, t);
  let cz = uv.y / cw; let ch = exp(-cz * cz) * (0.002 / cw);
  var g = vec2f(0.0, 2.0 * cz / cw * ch * 0.00045);
  var h = -ch * 0.0006; var cav = ch * 0.3; var tone = -ch * 0.04;
  //                                                                                              
  let vg = x13texsuit_f(0.008, t);
  let suit = pk < 1.2;
  if (vg > 0.0) {
    let run = select(smoothstep(0.17, 0.52, x13texsuit_n(vec2f(uv.x / 0.048, 3.5 + pk), vec2f(3, 64), 41u).x),
      0.35 + 0.65 * smoothstep(0.25, 0.65, x13texsuit_n(vec2f(uv.x / 0.036, 7.5), vec2f(4, 64), 41u).x), suit);
    let side = sign(uv.y); let ad = abs(uv.y);
    let GN = select(round(11.0 * (0.4 + 0.6 * pk)), 9.0, suit); let G = 0.144 / GN;
    //                                                              
    let ux = uv.x + select(0.0, 0.007 * sin(uv.x / 0.144 * 12.566 + side), suit);
    let k0 = floor(ux / G);
    for (var j = -1; j <= 1; j++) {
      let k = k0 + f32(j); let hg = x13texsuit_h(vec2f(x13texsuit_w(vec2f(k), vec2f(GN)).x, side), 42u);
      let r1 = x13texsuit_r(hg, 0u); let r2 = x13texsuit_r(hg, 1u); let r3 = x13texsuit_r(hg, 2u); let r4 = x13texsuit_r(hg, 3u);
      if (suit && r4 < 0.15) { continue; }
      let len = select(min(0.006 + 0.016 * mix(r2 * r2, r2, saturate(pk - 1.0)), 0.018), 0.010 + 0.018 * r2, suit);
      let lean = (r3 - 0.5) * select(0.7, 1.1, suit);
      let x = ux - (k + select(0.2 + 0.6 * r1, r1, suit)) * G - lean * ad;
      let w = max(select((0.0018 + 0.0016 * r1 + ad * 0.1) / (0.5 + 0.5 * pk), 0.0022 + 0.0032 * r4 + ad * 0.14, suit), t * 0.8);
      let z = x / w; let e = exp(-z * z);
      let env = smoothstep(0.0003, 0.0025, ad) * (1.0 - smoothstep(len * 0.3, len, ad)) * run * vg * select(0.5 + r3, 0.4 + 1.2 * r3 * r1 + 0.3 * r2, suit);
      let A = select(0.0006 * pk, 0.00045 * w / 0.0026, suit) * env;
      g += vec2f(1.0, -lean * side) * (2.0 * z / w * e) * A; h -= A * e;
      cav = max(cav, e * env * 0.4 * select(pk, 1.3, suit));
    }
  }
  var th = 0.0;
  if (v > 0.0) {
    let s = uv.x / pitch; let k = floor(s); let hs = x13texsuit_h(vec2f(x13texsuit_w(vec2f(k), vec2f(round(0.144 / pitch))).x, 5.0), 43u);
    let u = (s - k - 0.5) * pitch;
    let r1 = x13texsuit_r(hs, 0u); let r2 = x13texsuit_r(hs, 1u);
    let y = uv.y - (r1 - 0.5) * 0.00012 - u * (r2 - 0.5) * 0.08;
    let half = pitch * (0.43 + 0.03 * r2);
    let e = saturate(1.0 - (u / half) * (u / half));
    let rad = R * (0.55 + 0.45 * sqrt(e)) * (0.92 + 0.16 * r1);
    th = saturate((rad - abs(y)) / t + 0.5) * saturate((half - abs(u)) / t + 0.5);
    let sec = x13texsuit_y(y / rad);
    //                                     
    let vt = x13texsuit_f(0.0006, t);
    let ph = (u / 0.00075 + y / rad * 0.45) * 6.2832 + r1 * 6.0;
    let ply = sin(ph) * vt;
    let body = sqrt(e + 0.02);
    let A = 0.00022;
    let gt = vec2f(-u / (half * half) * A / body * 0.8 + cos(ph) * 0.35 * vt, sec.y / rad * A * body * 0.8 + cos(ph) * 0.25 * vt);
    g = mix(g, clamp(gt, vec2f(-1.4), vec2f(1.4)) * v, th);
    h = mix(h, A * body * sec.x + ply * 0.00004, th);
    //                                    
    let hx = (0.5 - abs(s - k - 0.5)) * pitch; let sx = sign(s - k - 0.5);
    let hd = vec2f(hx, uv.y); let hl = length(hd * vec2f(0.8, 1.0));
    let hole = saturate((0.00042 - hl) / t + 0.5) * (1.0 - th);
    let dm = exp(-hl * hl / 0.0000012);
    let hk = select(1.0, 0.35, suit);
    g += vec2f(-sx * hx, uv.y) / 0.0000006 * dm * 0.00025 * hk * (1.0 - th) * v;
    cav = mix(cav + (dm * 0.3 + hole * 0.6) * v * hk, 0.1 + 0.2 * (1.0 - sec.x), th);
    tone = th * ((sec.x - 0.6) * 0.25 + ply * 0.10 - (1.0 - e) * 0.12) - (hole * 0.4 + dm * 0.06 * (1.0 - th)) * hk;
    tone *= v; th *= v;
    d.rough = -0.2 * th;
  }
  tone -= cav * 0.08 * (1.0 - th);
  d.slope = g; d.height = h; d.cavity = 1.0 - saturate(cav); d.color = vec3f(1.0 + tone); d.extra = th; d.variance = (1.0 - v) * 0.01;
  return d;
}
`;
const EMB = /* wgsl */ `
//                                                                                                      
//                                                                         
fn x13texsuit_emb(uv: vec2f, t: f32, rows: f32, cols: f32, satin: f32) -> TxD {
  var d = tx_d(); let T = 0.144;
  let P = T / rows; let L = T / cols;
  let v = x13texsuit_f(P * 1.4, t);
  let v2 = x13texsuit_f(P * 4.0, t);
  //                                                                         
  let gn = vec2f(cols / 2.0, rows / 4.0);
  let grp = x13texsuit_n(uv / T * gn, gn, 51u);
  var tone = (grp.x - 0.5) * 0.24 * v2; var g = vec2f(grp.y * 0.08, grp.z * 0.16) * v2; var cav = 0.0; var h = 0.0; var rg = 0.0;
  if (v > 0.0) {
    let a = uv.y / P + (grp.x - 0.5) * 0.8; let row = floor(a); let y = (a - row) * 2.0 - 1.0;
    let rw = x13texsuit_w(vec2f(row, 0.0), vec2f(rows)).x;
    let rr = x13texsuit_r(x13texsuit_h(vec2f(rw, 1.0), 52u), 0u);
    let b = uv.x / L + mix(rw * 0.333333 + rr * 0.12, rr * 0.06, satin);
    let col = floor(b); let x = b - col - 0.5;
    let hs = x13texsuit_h(x13texsuit_w(vec2f(col, rw), vec2f(cols, rows)), 53u);
    let c1 = x13texsuit_r(hs, 0u); let c2 = x13texsuit_r(hs, 1u);
    let sec = x13texsuit_y(y);
    //                                                        
    let endd = (0.5 - abs(x)) * L; let dip = max(0.0006, t);
    let e = saturate(endd / dip); let de = select(0.0, 1.0 / dip, e < 1.0) * -sign(x);
    let vt = x13texsuit_f(0.0005, t);
    let ph = (uv.x / 0.0006 + y * 0.5) * 6.2832 + c1 * 6.0; let ply = sin(ph) * vt;
    let hh = sec.x * (0.35 + 0.65 * e);
    let A = 0.2 * (0.6 + 0.8 * c2);
    g += vec2f(de * 0.65 * A * P * 1.5 * sec.x - x * 0.7 * satin + (c1 - 0.5) * 0.16 + cos(ph) * 0.2 * vt, sec.y * 2.0 * A * (0.5 + 0.5 * e) + (c2 - 0.5) * 0.15) * v;
    h = (hh - 0.6) * A * P * v;
    cav = (1.0 - hh) * 0.6 * v;
    tone += ((hh - 0.6 - 0.012 * satin) * 0.7 + (c1 - 0.5) * 0.22 + ply * 0.08 + satin * (0.08 - x * x)) * v;
    rg = ((0.6 - hh) * 0.2 + (c2 - 0.5) * 0.1) * v;
    d.extra = mix(0.5, hh, v);
  } else { d.extra = 0.5; }
  d.color = vec3f(1.0 + tone); d.slope = g; d.height = h; d.cavity = 1.0 - cav; d.rough = rg; d.variance = (1.0 - v) * 0.03;
  return d;
}
`;
const GRIP = /* wgsl */ `
//                                                                                                            
fn x13texsuit_grip(uv: vec2f, t: f32) -> TxD {
  var d = tx_d(); let T = 0.144;
  let N = 96.0; let P = T / N;
  let v = x13texsuit_f(P * 1.3, t);
  //                                                                         
  let zn = x13texsuit_n(uv / T * 8.0, vec2f(8), 61u).x;
  let worn = smoothstep(0.55, 0.8, zn);
  var g = vec2f(0); var h = 0.0; var cav = 0.0; var tone = 0.0; var rg = 0.0;
  if (v > 0.0) {
    let q = vec2f(uv.x + uv.y, uv.x - uv.y) / P;
    let c = floor(q); let u = (q - c) * 2.0 - 1.0;
    let a = saturate((1.0 - abs(u)) * 1.8); let b2 = a * a * (3.0 - 2.0 * a);
    let da = 6.0 * a * (1.0 - a) * 1.8 * -sign(u);
    let hh = b2.x * b2.y;
    let gq = vec2f(da.x * b2.y, da.y * b2.x) * 2.0 / P;
    let A = 0.00006 * (1.0 - 0.7 * worn) * v;
    g = vec2f(gq.x + gq.y, gq.x - gq.y) * A;
    h = (hh - 0.5) * A; cav = (1.0 - hh) * 0.35 * v * (1.0 - 0.7 * worn);
    tone = (hh - 0.52) * 0.10 * v * (1.0 - 0.7 * worn);
    rg = (0.5 - hh) * 0.15 * v;
  }
  //                                                              
  let vs = x13texsuit_f(0.0008, t);
  if (vs > 0.0 && worn > 0.0) {
    let C = T / 18.0; let c = floor(uv / C); let hs = x13texsuit_h(x13texsuit_w(c, vec2f(18)), 62u);
    let an = 1.3 + (x13texsuit_r(hs, 0u) - 0.5) * 0.8; let dir = vec2f(cos(an), sin(an)); let nrm = vec2f(-dir.y, dir.x);
    let r = uv - (c + 0.5) * C; let x = dot(r, dir); let y = dot(r, nrm);
    let lane = y / 0.0009; let li = floor(lane); let hl = x13texsuit_h(vec2f(li, f32(hs & 1023u)), 63u);
    let len = C * (0.15 + 0.3 * x13texsuit_r(hl, 0u)); let off = (x13texsuit_r(hl, 1u) - 0.5) * C * 0.3;
    let w = max(0.00012, t * 0.5);
    let ly = (lane - li - 0.5) * 0.0009;
    let env = saturate(1.0 - abs(x - off) / len) * (1.0 - smoothstep(C * 0.25, C * 0.45, abs(y)));
    let sc = saturate(1.0 - abs(ly) / w) * env * step(0.4, x13texsuit_r(hl, 2u)) * worn * vs * (0.00012 / w);
    tone += sc * 0.35; rg += sc * 0.3; g += nrm * sign(ly) * sc * 0.4; h -= sc * 0.00005;
  }
  rg += worn * 0.08;
  d.color = vec3f(1.0 + tone); d.slope = g; d.height = h; d.cavity = 1.0 - cav; d.rough = rg; d.variance = (1.0 - v) * 0.015; d.extra = worn;
  return d;
}
`;
const CAP = /* wgsl */ `
//                                                                                                      
fn x13texsuit_worn(uv: vec2f, t: f32) -> TxD {
  var d = tx_d(); let T = 0.144; let q = uv / T;
  let z1 = x13texsuit_n(q * 16.0, vec2f(16), 81u); let z2 = x13texsuit_n(q * 48.0, vec2f(48), 82u);
  let worn = smoothstep(0.35, 0.7, z1.x * 0.7 + z2.x * 0.3);
  var g = z1.yz * 0.06 + z2.yz * 0.08; var tone = (worn - 0.4) * 0.2; var rg = (worn - 0.45) * 0.2; var cav = 0.0;
  //                               
  let vg = x13texsuit_f(0.0009, t);
  if (vg > 0.0) {
    let n = x13texsuit_n(q * 240.0, vec2f(240), 83u);
    g += n.yz * 0.16 * vg; tone += (n.x - 0.5) * 0.14 * vg; cav += saturate(0.4 - n.x) * 0.6 * vg;
  }
  //                                                      
  let vs = x13texsuit_f(0.0012, t);
  if (vs > 0.0) {
    let C = T / 24.0; let c0 = floor(uv / C);
    var sc = 0.0; var sg = vec2f(0);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let c = c0 + vec2f(f32(i), f32(j)); let hs = x13texsuit_h(x13texsuit_w(c, vec2f(24)), 84u);
      if (x13texsuit_r(hs, 0u) > 0.1 + 0.6 * worn) { continue; }
      let an = 1.4 + (x13texsuit_r(hs, 1u) - 0.5) * 1.6; let dir = vec2f(cos(an), sin(an)); let nrm = vec2f(-dir.y, dir.x);
      let r = uv - (c + vec2f(x13texsuit_r(hs, 2u), x13texsuit_r(hs, 3u))) * C;
      let x = dot(r, dir); let y = dot(r, nrm);
      if (abs(x) > C || abs(y) > C * 0.6) { continue; }
      let lane = y / 0.0007; let li = floor(lane); let hl = x13texsuit_u(hs + u32(li + 32.0) * 97u);
      let la = x13texsuit_r(hl, 0u); let lb = x13texsuit_r(hl, 1u);
      let len = C * (0.3 + 0.6 * la); let ly = (lane - li - 0.5) * 0.0007;
      let w = max(0.00025, t * 0.6);
      let e = saturate(1.0 - abs(x - (lb - 0.5) * C * 0.5) / len) * (1.0 - smoothstep(C * 0.2, C * 0.6, abs(y))) * step(0.35, lb);
      let k = saturate(1.0 - abs(ly) / w) * e * min(1.0, 0.00022 / w);
      if (k > sc) { sc = k; sg = nrm * sign(ly) * k; }
    } }
    sc *= vs; tone += sc * 0.22 - 0.006 * vs; rg += sc * 0.2; g += sg * 0.3 * vs; cav += sc * 0.2;
  }
  d.color = vec3f(1.0 + tone); d.slope = g; d.cavity = 1.0 - saturate(cav); d.rough = rg; d.variance = (1.0 - vg) * 0.02; d.extra = worn;
  return d;
}
`;
const ATLAS = /* wgsl */ `
fn x13texsuit_strip(x: f32, y: f32, t: f32, glove: bool, edge: f32) -> TxD {
  var d = x13texsuit_stitch(vec2f(x, y), t, select(0.0036, 0.0032, glove), select(1.0, 1.6, glove));
  let cav = 1.0 - d.cavity;
  d.color = vec3f(1.0 + (d.color.g - 1.0 - cav * 0.25 - select(0.16, 0.08, glove) * d.extra) * edge);
  d.slope = clamp(d.slope, vec2f(-1.2), vec2f(1.2)) * edge; d.rough = -0.2 * d.extra; d.variance = 0.0;
  return d;
}
//                                                                            
fn x13texsuit_seams(uv: vec2f, t: f32) -> TxD {
  let k = step(0.072, uv.y);
  var y = uv.y - (k + 0.5) * 0.072; let edge = 1.0 - smoothstep(0.026, 0.033, abs(y));
  var x = uv.x;
  if (k > 0.0) { x += select(0.0, 0.0013, y > 0.0); y -= 0.003 * sign(y); }
  return x13texsuit_strip(x, y, t, false, edge);
}
//                                                                                                         
fn x13texsuit_knuck(uv: vec2f, t: f32) -> TxD {
  if (uv.y > 0.108) { let y = uv.y - 0.126; return x13texsuit_strip(uv.x, y, t, true, 1.0 - smoothstep(0.012, 0.0165, abs(y))); }
  var d = tx_d();
  let c = floor(uv / 0.036); let p = uv - (c + 0.5) * 0.036;
  let seed = x13texsuit_h(c, 91u); let L = 0.013;
  var g = vec2f(0); var v = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let h = x13texsuit_u(seed + k * 977u);
    let a = x13texsuit_r(h, 0u); let b = x13texsuit_r(h, 1u); let e0 = x13texsuit_r(h, 2u);
    let x = (p.x - (b - 0.5) * L * 0.4) / (L * (0.55 + 0.45 * a));
    if (abs(x) >= 1.0) { continue; }
    let env = 1.0 - x * x;
    let bow = (e0 - 0.3) * 30.0; let tilt = (a - 0.5) * 0.3;
    let y = p.y - (f32(k) - 1.5) * 0.0045 - (e0 - 0.5) * 0.002 - bow * p.x * p.x - tilt * p.x;
    let w = max(0.0012 + 0.0008 * b, t) * (0.6 + 0.4 * env);
    let z = y / w; let e = exp(-z * z); let z2 = (z - 1.7) * 0.8; let e2 = exp(-z2 * z2);
    g += vec2f(-(2.0 * bow * p.x + tilt), 1.0) * (2.0 * z * e - 0.8 * z2 * e2) * env * (0.5 + 0.6 * a) * 0.6;
    v = max(v, e * env);
  }
  let m = (1.0 - smoothstep(0.013, 0.017, max(abs(p.x), abs(p.y)))) * x13texsuit_f(0.004, t);
  d.slope = g * m; d.color = vec3f(1.0 - v * 0.16 * m);
  return d;
}
`;

export const LAYERS = { ortho: 0, glove: 1, tatami: 2, satin: 3, grip: 4, cap: 5, seams: 6, gloveSeams: 7 };
const ENTRY = /* wgsl */ `
fn x13texsuit_detail(uv: vec2f, texel: f32, layer: u32) -> TxD {
  if (layer == 6u) { return x13texsuit_seams(uv, texel); }
  if (layer == 7u) { return x13texsuit_knuck(uv, texel); }
  var d: TxD; var mean = 0.0; var ck = 0.35; var rk = 0.5; var hold = 1.05; var rb = -0.03; var gk = 1.0;
  let vw = x13texsuit_f(0.0015, texel);
  if (layer == 2u || layer == 3u) {
    d = x13texsuit_emb(uv, texel, 216.0, select(36.0, 30.0, layer == 3u), select(0.0, 1.0, layer == 3u));
    mean = 0.19 * x13texsuit_f(0.00093, texel); ck = 0.6; rk = 1.0; hold = 1.02; rb = -0.08; gk = 1.5;
  } else if (layer == 4u) { d = x13texsuit_grip(uv, texel); mean = 0.144 * x13texsuit_f(0.00195, texel); ck = 0.3; rk = 1.5; d.rough -= 0.015; rb = 0.0; }
  else if (layer == 5u) { d = x13texsuit_worn(uv, texel); mean = 0.03 * x13texsuit_f(0.0009, texel); ck = 0.3; rk = 1.5; d.color += 0.006; rb = 0.0; }
  else {
    let gl = layer == 1u;
    d = x13texsuit_cloth(uv, texel, 144.0, select(8.0, 0.0, gl), select(2.0, 1.0, gl), 0.0, select(0.1, 0.11, gl), 100u * layer);
    d = x13texsuit_marks(d, uv, texel, select(1.15, 1.3, gl), select(3.0, 6.0, gl), 100u * layer);
    mean = 0.165 * vw + 0.058 * x13texsuit_f(0.008, texel); d.rough -= 0.008;
    if (gl) { hold = 1.07; rb = -0.02; }
  }
  // cavity, lost variance and the brightness hold are folded into tone and roughness, so one read serves a pixel
  d.color *= exp2(-(1.0 - d.cavity - mean) * ck) * hold;
  d.slope *= gk;
  d.rough += d.variance * rk + rb; d.variance = 0.0;
  return d;
}
`;
export const CORE = HELP + WEAVE + STITCH + EMB + GRIP + CAP + ATLAS + ENTRY;
/*                                                                                    */
export const direct = (code, pre = 'x13texsuit_') =>
  (
    `
struct TxD { color: vec3f, rough: f32, height: f32, slope: vec2f, cavity: f32, extra: f32, variance: f32 };
fn tx_d() -> TxD { return TxD(vec3f(1), 0.0, 0.0, vec2f(0), 1.0, 0.0, 0.0); }
` + code.replace(/\bx13texsuit_/g, pre)
  )
    .replace(/\bTxD\b/g, pre + 'D')
    .replace(/\btx_d\b/g, pre + 'd0');
