import { WGSL as FEAT } from '../../l2/feat-pay.js';
const AW = 3.84,
  AH = 1.92,
  LAYERS = 3,
  CUSH = [
    [0, 2, 3],
    [3, 2, 3],
    [9, 2, 3],
    [12, 2, 3],
    [18, 2, 4],
    [21, 2, 4],
    [27, 2, 4],
    [30, 2, 4],
    [36, 4, 4],
  ],
  CUSHIONS = CUSH.map(([c, nu, nv], i) => ({
    u0: c * 0.16,
    nu,
    nv,
    x: (i < 5 ? i * 0.72 : (i - 5) * 0.72) + 0.2,
    y: (i < 5 ? 0 : 0.96) + 0.16,
  })),
  BERTH = [
    [-0.38, -0.4, 0.8125, 0.875],
    [0.06, -0.4, 0.8125, 0.875],
    0,
    0,
    [-0.38, -0.4, 0.8125, 1.25],
    [0.06, -0.4, 0.8125, 1.25],
    0,
    0,
    [-0.32, -0.32, 1, 1.03],
  ].map((v) => v || [0, 0, 1, 1]),
  FOOT = CUSH.map((c, i) => (i < 4 ? [0, -0.02, 0.29, 0.33] : i < 8 ? [0, 0, 0.29, 0.32] : [0, -0.02, 0.32, 0.33])),
  CELLS = [
    [0.0455, 0.037],
    [0.0455, 0.0385],
    [0.0415, 0.043],
  ],
  f = (v) => (+v).toFixed(5),
  v4 = (a) => `vec4f(${a.map(f).join(', ')})`,
  CAL = {
    pad: 1.135,
    liner: 1.21,
    web: 1,
    harness: 1.1,
    rubber: 1.08,
    turn: 1.01,
    mill: 0.96,
    paint: 0.96,
    grip: 1.14,
    cell: 0.92,
    dish: 1.16,
    tape: 1.2,
  },
  LEFT = [0.5, 0.3];
function genWgsl() {
  return `
${FEAT}
const PG_LEFT = vec2f(${f(LEFT[0])}, ${f(LEFT[1])});
struct PgO { h: f32, t: f32, a: f32 };
fn pg_pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn pg_hu(c: vec2i, s: u32) -> u32 { return pg_pcg((bitcast<u32>(c.x) * 1597334677u) ^ pg_pcg((bitcast<u32>(c.y) * 3812015801u) ^ (s * 2654435761u))); }
fn pg_h(c: vec2i, s: u32) -> f32 { return f32(pg_hu(c, s) >> 8u) / 16777216.0; }
fn pg_h4(c: vec2i, s: u32) -> vec4f { let a = pg_hu(c, s); let b = pg_pcg(a); return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0; }
fn pg_n(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let q = fract(p); let u = q * q * (3.0 - 2.0 * q);
  return mix(mix(pg_h(i, s), pg_h(i + vec2i(1, 0), s), u.x), mix(pg_h(i + vec2i(0, 1), s), pg_h(i + vec2i(1, 1), s), u.x), u.y); }
fn pg_fbm(p: vec2f, s: u32) -> f32 { return 0.57 * pg_n(p, s) + 0.29 * pg_n(p * 2.03 + 5.2, s + 1u) + 0.14 * pg_n(p * 4.1 + 1.3, s + 2u); }
//                                 
fn pg_hold(size: f32, tx: f32) -> f32 { return saturate(size / tx - 1.0); }
fn pg_line(d: f32, w: f32, tx: f32) -> f32 { let h = max(tx, 1e-6) * 0.5; return max(min(d + h, w) - max(d - h, -w), 0.0) / (2.0 * h); }
fn pg_step(x: f32, tx: f32) -> f32 { return saturate(x / max(tx, 1e-6) + 0.5); }
fn pg_pulses(x: f32, duty: f32, w0: f32) -> f32 { let w = max(w0, 1e-4); let a = x - 0.5 * w; let b = x + 0.5 * w;
  return saturate((floor(b) * duty + min(fract(b), duty) - floor(a) * duty - min(fract(a), duty)) / w); }
fn pg_g(x: f32, w: f32) -> f32 { let t = x / w; return exp(-t * t); }
//                                                                            
fn pg_cr(x: f32, w: f32, tx: f32) -> f32 { let e = max(w, tx * 0.9); return pg_g(x, e) * sqrt(w / e); }
fn pg_fold(x: f32, w: f32) -> f32 { return fp_bell(x, w) - 0.4 * fp_bell(x - w * 2.4, w * 1.5); }
fn pg_rot(p: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }

//                                                             
fn pg_weave(p: vec2f, pitch: f32, twill: f32, tx: f32) -> vec2f {
  let k = smoothstep(2.0, 4.0, pitch / tx); if (k <= 0.0) { return vec2f(0.0); }
  let q = p / pitch; let c = floor(q); let t = fract(q) - 0.5;
  let over = fract((c.x + c.y) / select(2.0, 4.0, twill > 0.5) + 0.01) < 0.5;
  let a = select(t.yx, t, over); let id = select(vec2i(i32(c.y), 7), vec2i(i32(c.x), 3), over);
  let yarn = pg_h(id, 91u) - 0.5;
  let slub = pg_n(vec2f(f32(id.x) * 3.1, select(q.x, q.y, over) * 0.08), 92u) - 0.5;
  let r = 1.0 - 4.0 * a.x * a.x; let along = 1.0 - 2.0 * a.y * a.y;
  return vec2f((r * along - 0.5) * pitch * 0.22, (r * along - 0.55) * 0.3 + yarn * 0.12 + slub * 0.12) * k;
}
//                                          
fn pg_stitch(d: f32, al: f32, pitch: f32, w: f32, tx: f32) -> vec2f {
  let cov = pg_line(d, w, tx) * pg_pulses(al / pitch, 0.72, tx / pitch);
  let ph = fract(al / pitch) / 0.72; let body = sin(saturate(ph) * 3.1416) * step(ph, 1.0);
  let k = pg_hold(pitch * 0.5, tx);
  let hole = pg_cr((fract(al / pitch) - 0.86) * pitch, w, tx) * pg_cr(d, w * 1.6, tx) * k;
  return vec2f(cov, (body * pg_g(d, w * 1.2) * w * 0.9 - hole * w * 0.8) * k);
}
//                                                                                          
fn pg_pucker(al: f32, d: f32, gap: f32, len: f32, s: u32, tx: f32) -> f32 {
  var o = 0.0; let c0 = floor(al / gap);
  for (var j = -1; j <= 1; j++) {
    let c = c0 + f32(j); let r = pg_h4(vec2i(i32(c), 11), s);
    if (r.w < 0.4) { continue; }
    let L = len * (0.3 + 1.0 * r.y * r.y + 0.2); let e = saturate(1.0 - d / L);
    let x = al - (c + r.x) * gap - (r.z - 0.5) * 0.8 * d - sin(d / L * 3.0 + r.w * 20.0) * gap * 0.15;
    let w = gap * (0.16 + 0.14 * r.z) * (0.7 + 0.8 * d / L);
    o += (pg_cr(x, w, tx) - 0.4 * pg_cr(x - w * 2.2, w * 1.6, tx)) * e * e * (3.0 - 2.0 * e) * (0.4 + r.w);
  }
  return o;
}
//                                                                              
//                                                                   
fn pg_half(v: f32, wide: f32) -> f32 {
  let hw = mix(0.241, 0.277, wide);
  return hw * mix(0.82, 1.0, sin(saturate(v / 0.125) * 1.5708));
}
fn pg_pad(p: vec2f, k: i32, tx: f32) -> PgO {
  let side = k / 4; let pad = k % 4; let wide = select(0.0, 1.0, pad == 0 || pad == 3);
  let s = u32(k) * 101u + 7u;
  let muv = vec2f(p.x + 2.0 * f32(pad + 1), p.y);
  let keep = 1.0 - tx_layout(0u).x;
  //                                                               
  let inner = f32(side);
  let press = max(smoothstep(0.38, 0.47, p.y) * (1.0 - 0.5 * smoothstep(0.1, 0.24, abs(p.x))), inner * smoothstep(0.12, 0.3, p.y) * 0.6);
  let dc = abs(abs(p.x) - FP_PAD.w); let de = max(pg_half(p.y, wide) - abs(p.x), 0.0); let db = abs(p.y - 0.088) - 0.021;
  let endOn = 1.0 - smoothstep(0.27, 0.33, p.y);
  let nearC = 1.0 - smoothstep(0.0, 0.04, dc);
  let nearE = (1.0 - smoothstep(0.0, 0.03, de)) * endOn;
  let nearB = 1.0 - smoothstep(0.0, 0.025, max(db, 0.0));
  let qv = (1.0 - 0.8 * nearC) * (1.0 - 0.5 * nearE);
  var fd = min(dc, select(1.0, de, p.y < 0.29)); var fal = p.y + muv.x * 0.5;
  if (p.y - FP_PAD2.x < fd) { fd = abs(p.y - FP_PAD2.x); fal = muv.x; }
  let fpk = fp_pk1(fd, fal);

  //                                                                            
  let q = vec2f(p.x + p.y, p.y - p.x) / FP_PAD.x; let id = vec2i(floor(q)); let c = fract(q) - 0.5;
  let r = pg_h4(id, s);
  let fill = (0.8 + 0.4 * r.x) * (1.0 - 0.25 * press);
  let cc = c - (r.yz - 0.5) * 0.12 * (1.0 - 4.0 * c * c);
  let pc = clamp(abs(cc) * 2.0, vec2f(0.0), vec2f(1.0));
  //                                                                  
  let pr = 1.0 - (0.4 * pc * pc + 0.4 * pc * pc * pc) / 0.8;
  let puff = pr.x * pr.y;
  let dm = (0.5 - abs(c)) * 0.04243; let qd = min(dm.x, dm.y);
  //                                                                                
  let share = mix(PG_LEFT.x, 1.0, keep);
  var h = puff * 0.0085 * fill * qv * share;
  h += share * (-0.006 * nearC * nearC - 0.0035 * fpk);

  var pk = 0.0;
  if (dc < 0.04) { pk += pg_pucker(p.y, dc, 0.018, 0.035, s + select(1u, 2u, p.x > 0.0) + select(0u, 4u, abs(p.x) > 0.065), tx); }
  if (db < 0.04 && db > -0.005) { pk += pg_pucker(p.x, max(db, 0.0), 0.02, 0.035, s + select(21u, 22u, p.y > 0.088), tx); }
  h -= pk * 0.0014;
  //                                                                    
  let roll = select(select(0, 1, p.x > -0.065), 2, p.x > 0.065);
  let rx = p.x - f32(roll - 1) * 0.17; let hw = select(0.1, 0.065, roll == 1);
  let squeeze = smoothstep(0.12, 0.18, p.y) * (1.0 - smoothstep(0.36, 0.44, p.y));
  var fold = 0.0;
  if (squeeze > 0.0) {
    for (var j = 0; j < 3; j++) {
      let fr = pg_h4(vec2i(roll, j), s + 30u);
      if (fr.w < 0.45) { continue; }
      let yy = p.y - (0.16 + (f32(j) + 0.6 * fr.x) * 0.085) - (fr.y - 0.5) * 0.3 * rx - (fr.z - 0.2) * 2.0 * rx * rx; let w = 0.016 + 0.006 * fr.y;
      if (abs(yy) > 0.14) { continue; }
      let e = saturate(1.0 - abs(rx - (fr.z - 0.5) * hw * 0.5) / (hw * (0.6 + 0.5 * fr.w))) * saturate((hw - abs(rx)) / 0.04);
      fold += pg_fold(yy, max(w, tx * 1.5)) * smoothstep(0.0, 0.6, e);
    }
    fold *= squeeze;
  }
  h -= fold * 0.005 * mix(0.25, 1.0, keep);
  h -= 0.003 * pg_g(de, 0.01) * endOn;
  let groove = max(pg_line(dc, 0.0026, tx), pg_line(de, 0.0022, tx) * endOn);
  let wv = pg_weave(p, 0.0009, 0.0, tx);
  let rip = max(pg_pulses(p.x / 0.006, 0.12, tx / 0.006), pg_pulses(p.y / 0.006, 0.12, tx / 0.006)) - 0.22;
  let rk = pg_hold(0.006, tx);
  h += wv.x + rip * 0.0001 * rk;
  var st = pg_stitch(dc - 0.01, p.y, 0.007, 0.0009, tx);
  let st2 = pg_stitch(de - 0.009, p.y, 0.007, 0.0009, tx) * endOn;
  let st3 = pg_stitch(qd, select(q.x, q.y, dm.x < dm.y) * 0.04243, 0.005, 0.0005, tx) * qv * 0.4;
  st = vec2f(max(max(st.x, st2.x), st3.x), st.y + st2.y + st3.y);
  h += st.y;

  let far = smoothstep(0.0008, 0.0025, tx);
  let cav = saturate(max(pk, 0.0) * 0.4 + fpk * 0.6 + max(fold, 0.0) * 0.5);
  var t = (1.0 + (puff * fill - 0.5) * (0.32 + 0.3 * far) * qv) * (0.95 + 0.1 * r.w);
  t *= 1.0 - 0.3 * nearC - 0.15 * nearE - 0.1 * nearB;
  t *= 1.0 - 0.5 * groove;
  t *= 1.0 - 0.3 * cav;
  //                    
  t *= 1.0 - (0.15 + 0.15 * far) * pg_line(qd, 0.0014, tx) * qv;
  t *= 1.0 + wv.y * 0.8 + rip * 0.08 * rk;
  return PgO(h, t * ${f(CAL.pad)}, st.x - 0.5);
}

//                                                                             
const pg_cush = array<vec4f, 9>(${CUSHIONS.map((c) => v4([c.x, c.y, c.nu * 0.16, c.nv * 0.16])).join(', ')});
const pg_cu0 = array<f32, 9>(${CUSHIONS.map((c) => f(c.u0)).join(', ')});
const pg_berth = array<vec4f, 9>(${BERTH.map(v4).join(', ')});
const pg_foot = array<vec4f, 9>(${FOOT.map(v4).join(', ')});
//                                                                                         
fn pg_unroll(x: f32, n: f32) -> f32 {
  let o = max(max(-x, x - n), 0.0); let e = o + 1.1 * max(o - 0.03, 0.0);
  return select(select(x, n + e, x > n), -e, x < 0.0);
}
//                                                                   
fn pg_soft(p: vec2f, gap: f32, len: f32, amt: f32, s: u32, tx: f32) -> f32 {
  let ph = p.y / gap + (pg_n(p / vec2f(len * 1.6, gap * 3.0), s) - 0.5) * 1.3; let row = floor(ph); let r = pg_h4(vec2i(i32(row), 5), s + 3u);
  let e = min(max(gap * (0.13 + 0.04 * r.w), tx * 1.3), gap * 0.17); let u = fract(ph); let x = (u - 0.42 + (r.z - 0.5) * 0.16) * gap;
  let win = smoothstep(0.0, 0.15, min(u, 1.0 - u));
  let c = (fp_bell(x, e) - 0.5 * fp_bell(x - e * 1.7, e * 1.1)) * win;
  if (c == 0.0) { return 0.0; }
  return c * smoothstep(0.66 - 0.45 * amt, 1.0 - 0.4 * amt, pg_n(vec2f(p.x / (len * (0.6 + 0.8 * r.x)) + r.y * 40.0, row * 1.7), s + 4u)) * (0.5 + 0.7 * r.x);
}
//                                                                      
fn pg_gather(al: f32, d: f32, gap: f32, len: f32, s: u32) -> f32 {
  var o = 0.0; let c0 = floor(al / gap);
  for (var j = -1; j <= 1; j++) {
    let c = c0 + f32(j); let r = pg_h4(vec2i(i32(c), 11), s);
    let L = len * (0.4 + 0.6 * r.y); let e = saturate(1.0 - d / L);
    let x = al - (c + 0.3 + 0.4 * r.x) * gap - (r.z - 0.5) * 0.4 * d;
    let w = gap * (0.2 + 0.08 * r.z) * (0.85 + 0.4 * d / L);
    let win = 1.0 - smoothstep(0.6 * gap, 0.95 * gap, abs(x));
    o += (pg_g(x, w) - 0.4 * pg_g(x, w * 1.8)) * win * e * e * (3.0 - 2.0 * e) * smoothstep(0.35, 0.75, r.w) * 1.7;
  }
  return o;
}
fn pg_liner(uv: vec2f, tx: f32) -> PgO {
  let row = select(0, 1, uv.y > 0.96); let col = i32(floor(uv.x / 0.72));
  let k = clamp(select(min(col, 4), 5 + min(col, 3), row == 1), 0, 8);
  let C = pg_cush[k]; let Bm = pg_berth[k]; let F = pg_foot[k];
  let p = uv - C.xy; let s = u32(k) * 131u + 300u;
  //                    
  let m = vec2f(pg_unroll(p.x, C.z), pg_unroll(p.y, C.w));
  let out2 = max(max(-p, p - C.zw), vec2f(0.0)); let sh = max(out2.x, out2.y);
  let top = 1.0 - smoothstep(0.0, 0.03, sh);
  //                                  
  let b = Bm.xy + p * Bm.zw; let fq = abs(b - F.xy) - F.zw;
  let fd = length(max(fq, vec2f(0.0))) + min(max(fq.x, fq.y), 0.0);
  let press = (1.0 - smoothstep(-0.08, 0.06, fd)) * top;
  let rim = pg_g(fd, 0.07) * top;

  let muv = vec2f(p.x + pg_cu0[k], p.y);
  let q = muv / FP_QUILT.x; let id = vec2i(floor(q)); let c = fract(q) - 0.5;
  let r = pg_h4(id, s); let r2 = pg_h4(id, s + 50u);
  let dm = (0.5 - abs(c)) * 0.16; let ax = dm.x < dm.y; let d = min(dm.x, dm.y);
  let al = select(m.x, m.y, ax);
  let near = 1.0 - smoothstep(0.0, 0.045, d);
  //                                                                             
  let e2 = fp_lean(c, (r.yz - 0.5) * 0.2);
  let puff = fp_puffs(e2);
  let fill = 0.5 + r.x;
  let geo = tx_layout(0u).y > 0.5; let share = select(1.0, PG_LEFT.y, geo);
  let fr = length(dm);
  let side = smoothstep(0.0, 0.06, sh); let wx = smoothstep(-0.03, 0.03, out2.x - out2.y); let calm = 1.0 - smoothstep(0.0, 0.03, min(out2.x, out2.y));
  let far = smoothstep(0.0012, 0.004, tx);
  let boost = 1.0 + 0.5 * far;
  let ch = 1.0 - 4.0 * c * c;
  var body = (0.016 + 0.01 * far) * (0.55 + 0.9 * r.x) * fp_dome(puff) - press * 0.006 * pg_g(length(e2), 0.55);
  body = mix(body, 0.008 * fp_dome(mix(ch.x, ch.y, wx)) * (0.5 + 0.5 * calm), side);
  //                                                                                                      
  let fp = max(tx, 0.0045);
  var cr = 0.0;
  if (calm > 0.0 && !geo) {
    cr = fp_fan(dm, 0.08, id * 4 + select(vec2i(2), vec2i(0), c < vec2f(-1e-5)), s + 9u, fp) * (0.5 + 0.7 * r2.x);
    if (top > 0.0 && d > 0.01) { cr += 0.9 * top * smoothstep(0.01, 0.04, d) * pg_soft(pg_rot(c * 0.16, r2.y * 3.1416) + r2.zw * 3.0, 0.06, 0.09, 0.25 + 0.6 * (1.0 - r.x), s + 70u + u32(r2.w * 50.0), tx); }
    if (press > 0.0) { cr += 0.8 * press * smoothstep(0.005, 0.03, d) * pg_soft(m, 0.05, 0.12, 0.45, s + 80u, tx); }
    if (sh > 0.01) { cr += smoothstep(0.01, 0.06, sh) * abs(2.0 * wx - 1.0) * pg_soft(select(m.yx, m, out2.x > out2.y), 0.07, 0.2, 0.45, s + 95u, tx); }
    cr *= calm;
  }
  //                                                            
  var sf = 0.0; if (geo) { sf = fp_qsoft(muv, max(tx, 0.006)); }
  var h = (body - cr * 0.009 * boost) * share - sf * mix(0.006, 0.008, side) * boost;
  //                                                                    
  var pk = 0.0;
  if (d < 0.07 && !geo) {
    let sx = select(0u, 1u, c.x > 0.0) + u32(id.x * 2 + 400); let sy = select(0u, 1u, c.y > 0.0) + u32(id.y * 2 + 600);
    let gp = 0.042;
    pk = pg_gather(m.y, dm.x, gp, 0.07, s + sx * 7u) + pg_gather(m.x, dm.y, gp, 0.07, s + sy * 7u);
    pk *= smoothstep(0.25, 0.6, pg_n(m / 0.12, s + 60u)) ;
    pk *= smoothstep(0.0, 0.008, d) * (1.0 - 0.6 * smoothstep(0.03, 0.12, sh)) * calm;
  }
  var gath = 0.0; if (!geo) { gath = pg_soft(m.yx, 0.06, 0.1, 0.7, s + 90u, tx) * rim * smoothstep(0.004, 0.04, d); }
  h -= (pk * 0.005 + gath * 0.006) * boost;
  //                                          
  let wv = pg_weave(m, 0.0012, 0.0, tx * 1.5) * 0.6 * top;
  // slubs of the canvas, long along the warp and gone before they alias
  let gk = smoothstep(2.5, 5.0, 0.004 / tx) * top;
  let slub = ((pg_n(m / vec2f(0.03, 0.004), 73u) - 0.5) + (pg_n(m / vec2f(0.004, 0.03), 74u) - 0.5)) * gk;
  h += wv.x + slub * 0.00025;
  //                                                                
  let roll = smoothstep(-0.07, -0.03, max(max(-p.x, p.x - C.z), max(-p.y, p.y - C.w)));
  let st = pg_stitch(d - 0.01, al, 0.008, 0.0011, tx) * (1.0 - roll) + pg_stitch(d - 0.01, al, 0.004, 0.0006, tx) * vec2f(0.4, 0.0) * roll * (1.0 - smoothstep(0.02, 0.06, sh));
  h += st.y * 0.3;
  let tuft = 1.0 - smoothstep(0.002, 0.018, fr);
  h -= tuft * 0.003;
  cr = cr * mix(share, 1.0, 0.3) + sf * 0.3;
  let cav = saturate(max(cr, 0.0) * 1.1 + max(pk, 0.0) * 1.0 + max(gath, 0.0) * 0.9);
  let lit = saturate(-(min(cr, 0.0) + min(pk, 0.0) + min(gath, 0.0)) * 1.5);
  var t = (0.98 + (r.w - 0.5) * (0.16 + 0.16 * far) * (0.4 + 0.6 * top)) * (1.0 + (puff * fill - 0.44) * (0.32 + 0.3 * far) * top);
  t *= (1.0 - 0.35 * near) * (1.0 - 0.55 * pg_line(d, 0.003, tx)) * (1.0 - 0.45 * tuft);
  t *= (1.0 - (0.3 + 0.18 * far) * cav) * (1.0 + (0.06 + 0.1 * far) * lit);
  let rub = press * smoothstep(0.4, 0.7, pg_fbm(m / vec2f(0.12, 0.04) + f32(k) * 7.0, 71u));
  t *= 1.0 + 0.1 * rub + (pg_fbm(m / 0.2 + f32(k) * 3.0, 72u) - 0.5) * 0.12;
  t *= (1.0 + wv.y + slub * 0.1) * (1.0 + 0.03 * far);
  if (geo) {
    //                                      
    let gk = smoothstep(2.0, 5.0, 0.012 / tx);
    let nap = (pg_n(m / vec2f(0.04, 0.014), 73u) + pg_n(m / vec2f(0.014, 0.04), 74u) - 1.0) * gk;
    let blot = pg_fbm(m / 0.06 + f32(k) * 5.0, 75u) - 0.5;
    t *= 1.0 + nap * 0.08 + blot * 0.14;
    h += nap * 0.0002 + blot * 0.001 * top;
  }
  return PgO(h, t * ${f(CAL.liner)} * select(1.0, 0.97, geo), st.x - 0.5);
}

//                                                                                          
//                                           
fn pg_web(p: vec2f, tx: f32) -> PgO {
  let wv = pg_weave(p, 0.0011, 0.0, tx);
  let rk = pg_hold(0.004, tx); let rib = sin(p.x / 0.004 * 6.2832) * rk;
  let a = abs((fract(vec2f(p.y, p.x - FP_WEB.w) / FP_WEB.xy) - 0.5) * FP_WEB.xy);
  let bd = max(a.x - 0.008, a.y - 0.014); let xd = abs(a.x * 0.014 - a.y * 0.008) / 0.0161;
  let st = pg_stitch(select(bd, xd, bd < -0.001), a.x + a.y, 0.0035, 0.0005, tx);
  let fuzz = smoothstep(0.5, 0.8, pg_fbm(p / vec2f(0.08, 0.02), 402u));
  let h = wv.x + rib * 0.00012 + st.y + feat_pay(p, 11, 0.0) * 0.5;
  let t = (1.0 + rib * 0.1 + wv.y + 0.18 * (fuzz - 0.2));
  return PgO(h, t * ${f(CAL.web)}, st.x - 0.5);
}
//                                                                        
fn pg_harness(p: vec2f, pitch: f32, tx: f32) -> PgO {
  let n = floor(p.y / pitch); let r = pg_h4(vec2i(i32(n), 3), 501u);
  let d = (fract(p.y / pitch) - 0.5) * pitch;
  let knot = pg_step(0.0026 - length(vec2f((fract(p.x / 0.03 + r.y) - 0.5) * 0.03, d * 0.8)), tx);
  let tie = max(pg_line(abs(d) - 0.0011, 0.001, tx), knot);
  let pinch = exp(-abs(d) / FP_HARNESS.y);
  //                                         
  let wq = p.x / 0.0028 + p.y * 4.0 + 0.8 * pg_n(vec2f(p.y / 0.05, 1.0), 502u);
  let wi = i32(floor(wq)); let w = pg_h4(vec2i(wi, 2), 503u); let t = fract(wq) - 0.5;
  let v = pg_hold(0.0035, tx); let prof = 1.0 - 4.0 * t * t;
  let h = (prof * 0.0007 * v * (1.0 - tie) + feat_pay(p, 8, pitch) + tie * 0.0005);
  var tone = (1.0 + ((w.x - 0.5) * 0.5 + (prof - 0.667) * 0.7) * v) * (1.0 - 0.18 * pinch);
  tone *= 1.0 + (r.z - 0.5) * 0.12;
  return PgO(h, tone * ${f(CAL.harness)}, tie - 0.5);
}
//                                                              
fn pg_rubber(p: vec2f, tx: f32) -> PgO {
  let k = pg_hold(0.004, tx);
  let a = (p.x + p.y) / 0.004; let b = (p.x - p.y) / 0.004;
  let over = fract((floor(a) + floor(b)) / 4.0) < 0.5;
  let t = fract(select(b, a, over)) - 0.5; let prof = 1.0 - 4.0 * t * t;
  let fh = feat_pay(p, 16, 0.0); let corr = (1.0 + 2.0 * fh / FP_JACKET.z) * pg_hold(0.018, tx);
  let scuff = smoothstep(0.55, 0.8, pg_fbm(p / vec2f(0.03, 0.1), 601u));
  let h = (prof - 0.6) * 0.0004 * k + fh * (1.0 - 0.5 * tx_layout(0u).z);
  let tone = 1.0 + (prof - 0.667) * 0.5 * k + corr * 0.18 + 0.3 * (scuff - 0.15);
  return PgO(h, tone * ${f(CAL.rubber)}, scuff * 0.2 - 0.03);
}
//                                                                       
//                                                                                           
fn pg_beds(x: f32, size: f32, s: u32) -> vec4f {
  let c = floor(x / size); var lo = -1e9; var hi = 1e9; var id = 0.0;
  for (var j = -1; j <= 2; j++) {
    let e = (c + f32(j) + 0.8 * (pg_h(vec2i(i32(c) + j, 0), s) - 0.5)) * size;
    if (e <= x && e > lo) { lo = e; id = c + f32(j); } if (e > x && e < hi) { hi = e; }
  }
  return vec4f(pg_h(vec2i(i32(id), 1), s), min(x - lo, hi - x), (x - lo) / (hi - lo), hi - lo);
}
//                                                              
fn pg_scr(p: vec2f, cell: vec2f, amt: f32, s: u32, tx: f32) -> vec2f {
  let g = p / cell; let id = vec2i(floor(g)); let r = pg_h4(id, s);
  if (r.x > amt) { return vec2f(0.0); }
  let l = (fract(g) - 0.5) * cell; let o = pg_rot(l - (r.yz - 0.5) * cell * 0.2, (r.w - 0.5) * 0.5);
  let env = saturate(1.4 - 1.4 * length(o / (cell * vec2f(0.36, 0.26))));
  let gap = cell.y / 22.0; let row = floor(o.y / gap); let h = pg_h4(id * 31 + vec2i(i32(row), 7), s + 1u);
  let len = cell.x * (0.08 + 0.22 * h.y); let x = abs(o.x - (h.z - 0.5) * cell.x * 0.3);
  let ln = pg_line((fract(o.y / gap) - 0.5 + (h.w - 0.5) * 0.5) * gap, max(gap * 0.12, 0.00015), tx) * step(x, len) * step(0.35, h.x);
  return vec2f(ln * saturate(env * 2.0), env);
}
//                                          
fn pg_turn(p: vec2f, tx: f32) -> PgO {
  let z = pg_beds(p.y, 0.09, 701u); let zr = pg_h4(vec2i(i32(z.x * 9999.0), 2), 702u);
  let kind = zr.x; // <0.4 finish turned, <0.7 rough turned, <0.85 ground, else rubbed contact band
  let rough = step(0.4, kind) * step(kind, 0.7); let ground = step(0.7, kind) * step(kind, 0.8); let band = step(0.8, kind);
  let feed = mix(0.0007, 0.0022, rough) * (0.7 + 0.6 * zr.y);
  let fk = pg_hold(feed * 1.5, tx);
  let ph = p.y / feed + p.x * 0.0; let saw = sin(ph * 6.2832);
  //                                            
  let mid = pg_beds(p.y + zr.z * 3.0, 0.02, 703u);
  let mk = pg_hold(0.02, tx);
  let streak = (pg_n(vec2f(p.x / 0.08, p.y / 0.0015), 704u) - 0.5) * pg_hold(0.003, tx);
  let axial2 = pg_n(vec2f(p.x / 0.012, p.y / 0.08), 706u) - 0.5;
  let witness = pg_line(z.y, max(0.002, tx * 0.8), tx) * step(0.35, zr.z);
  let sc = pg_scr(p.yx, vec2f(0.2, 0.12), 0.45, 707u, tx);
  let edgeB = smoothstep(0.0, 0.25, z.z) * smoothstep(1.0, 0.75, z.z);
  let rub = band * edgeB * smoothstep(0.3, 0.6, pg_n(vec2f(p.x / 0.05, z.x * 50.0), 708u) + 0.15);
  let far = smoothstep(0.0008, 0.0025, tx);
  var t = 1.0 + (z.x - 0.5) * (0.5 + 0.2 * far) + (mid.x - 0.5) * (0.08 + 0.14 * rough + 0.12 * far) * mk - rough * 0.18 + ground * 0.15;
  t += saw * 0.06 * fk * (0.5 + rough) + streak * 0.12 + rub * (0.3 + axial2 * 0.4);
  t = t * (1.0 - 0.5 * witness) + sc.x * 0.3 - sc.y * 0.1;
  let r = (zr.y - 0.5) * 0.16 + rough * 0.1 - ground * 0.08 - rub * 0.12 + (mid.x - 0.5) * 0.06 * mk + sc.y * 0.08 - sc.x * 0.08;
  let h = saw * feed * 0.05 * fk * (0.4 + rough) - pg_cr(z.y, 0.0025, tx) * 0.0012 * step(0.45, zr.z) - sc.x * 0.0001 + (mid.x - 0.5) * 0.0004 * mk;
  return PgO(h, t * ${f(CAL.turn)}, clamp(r, -0.5, 0.5));
}
//                                                                  
fn pg_mill(p: vec2f, tx: f32) -> PgO {
  
  let q = p; let R = 0.04; let stp = R * 1.5;
  let lane = floor(q.y / stp); let y = (fract(q.y / stp) - 0.5) * stp;
  let lr = pg_h4(vec2i(i32(lane), 3), 802u);
  let dir = select(1.0, -1.0, fract(lane * 0.5) > 0.25);
  let arc = q.x * dir + sqrt(max(R * R - y * y, 0.0));
  let feed = 0.0012 + 0.001 * lr.x; let fk = pg_hold(feed * 1.5, tx);
  let fine = sin(arc / feed * 6.2832);
  let coarse = pg_beds(arc + lr.y * 5.0, 0.014, 803u); let ck = pg_hold(0.014, tx);
  let seam = pg_line(stp * 0.5 - abs(y), 0.0008, tx);
  let sc = pg_scr(p, vec2f(0.14, 0.1), 0.4, 804u, tx);
  let cross = (abs(y) / (stp * 0.5));
  var t = 1.0 + (lr.z - 0.5) * 0.3 + (coarse.x - 0.5) * 0.24 * ck + fine * 0.07 * fk + (cross - 0.5) * 0.12;
  t = t * (1.0 - 0.15 * seam) + sc.x * 0.25 - sc.y * 0.05;
  let r = (lr.w - 0.5) * 0.14 + (coarse.x - 0.5) * 0.06 * ck + sc.y * 0.08;
  let h = fine * feed * 0.04 * fk + (coarse.x - 0.5) * 0.0002 * ck + (lr.z - 0.5) * 0.0002 - pg_cr(stp * 0.5 - abs(y), 0.001, tx) * 0.0001 - sc.x * 0.0001;
  return PgO(h, t * ${f(CAL.mill)}, clamp(r, -0.5, 0.5));
}
//                                                                                 
fn pg_paint(p: vec2f, tx: f32) -> PgO {
  //                                                                                    
  let n = pg_fbm(p / vec2f(0.05, 0.11), 903u);
  let rag = pg_n(p / vec2f(0.006, 0.02), 904u) - 0.5;
  let edge = n + rag * 0.12 * pg_hold(0.008, tx);
  let wear = smoothstep(0.54, 0.6, edge);
  let core = smoothstep(0.62, 0.66, edge);
  //                       
  let sk = pg_hold(0.005, tx);
  let streak = mix(0.5, pg_n(vec2f(p.x / 0.004, p.y / 0.06), 907u), sk);
  let sc = pg_scr(p.yx, vec2f(0.16, 0.08), 0.6, 905u, tx);
  //                                                          
  let cn = pg_n(p / vec2f(0.008, 0.016), 909u) * 0.65 + pg_n(p / 0.003, 910u) * 0.35;
  let ck = pg_hold(0.01, tx);
  let chip = mix(core * 0.4, smoothstep(0.6, 0.63, cn + core * 0.15 - 0.1) * wear, ck);
  let bare = saturate(max(chip, sc.x * (0.4 + wear)));
  let lip = wear * (1.0 - smoothstep(0.57, 0.63, edge));
  let t = (1.0 - wear * (0.15 + 0.25 * streak) - 0.08 * lip - 0.1 * sc.y);
  let h = -bare * 0.0003 - wear * 0.0001;
  return PgO(h, t * ${f(CAL.paint)}, bare - 0.5);
}
//                                                                  
fn pg_grip(p: vec2f, tx: f32) -> PgO {
  //                                                         
  let band = step(fract(p.y / 0.06), 0.3);
  let g = pg_pulses(p.y / 0.003, 0.35, tx / 0.003) * band;
  let hold = smoothstep(0.42, 0.68, pg_fbm(p / vec2f(0.06, 0.04), 1001u));
  let sc = pg_scr(p, vec2f(0.08, 0.06), 0.6, 1002u, tx);
  let fk = pg_hold(0.003, tx);
  let fleck = mix(0.62, pg_n(vec2f(p.x / 0.02, p.y / 0.002), 1003u), fk);
  let bare = saturate(sc.x * 0.8 + hold * smoothstep(0.45, 0.85, fleck) * 0.6);
  let y = fract(p.y / 0.06) * 0.06;
  let edge = max(pg_line(y - 0.018, 0.0018, tx), pg_line(y - 0.003, 0.0012, tx));
  let t = (1.0 - 0.55 * g - 0.12 * band) * (1.0 + 0.4 * (hold - 0.3) - 0.15 * sc.y) * (1.0 - 0.45 * edge);
  return PgO(-g * 0.0003 - sc.x * 0.0001 - band * 0.0006 - edge * 0.0005, t * ${f(CAL.grip)}, bare - 0.5);
}

//                                                                           
fn pg_cell(q: vec2f, S: vec2f, id: vec2i, tx: f32) -> PgO {
  let r = pg_h4(id, 1101u); let r2 = pg_h4(id, 1102u);
  let e2 = min(q, S - q); let cut = (e2.x + e2.y - 0.006) * 0.7071; let e = min(min(e2.x, e2.y), cut);
  let bx = abs(q.x - S.x * 0.5) - S.x * 0.25;
  let far = smoothstep(0.0008, 0.0025, tx);
  let bus = max(pg_line(bx, (0.0007 + 0.0007 * saturate(q.y / S.y)) * (1.0 + 0.3 * far), tx), pg_line(q.y - (S.y - 0.0018), 0.0012 * (1.0 + 0.3 * far), tx));
  //                                       
  let pads = pg_line(bx, 0.0024, tx) * pg_line(q.y - (S.y - 0.0025), 0.0016, tx);
  let fineK = pg_hold(0.002, tx);
  let fing = mix(pg_pulses(q.y / 0.004, 0.12, tx / 0.004) * 0.3, pg_pulses(q.y / 0.001, 0.1, tx / 0.001) * 0.36, fineK);
  let dq = abs(q - 0.005); let dio = pg_step(0.003 - (dq.x + dq.y) * 0.7071, tx);
  //                                                                                     
  let rim = pg_line(e - 0.0005, 0.0004, tx);
  let wedge = dot(q / S - 0.5, (r.zw - 0.5) * 2.0);
  let haze = pg_fbm(q / 0.015 + r2.xy * 20.0, 1103u) - 0.5;
  let glue = (1.0 - smoothstep(0.0, 0.002 + 0.003 * r2.z, e)) * step(0.4, r2.w);
  var t = (1.0 + (r.x - 0.5) * (0.6 + 0.5 * far)) * (1.0 + wedge * (0.9 + 0.5 * far) + haze * 0.5 + 0.5 * glue);
  t = mix(t, 0.9, dio);
  let silver = saturate(max(max(bus, pads) * (0.48 + 0.02 * far) * (0.7 + 0.6 * r.y), fing * (0.55 - 0.4 * far) * (1.0 - dio)) + rim * 0.12);
  let h = (r.y - 0.5) * q.x * 0.08 + (r.z - 0.5) * q.y * 0.08 + haze * 0.0002 - (1.0 - smoothstep(0.0, 0.001, e)) * 0.0003;
  return PgO(h, min(t, 2.0) * ${f(CAL.cell)}, silver - 0.5);
}
//                                   
fn pg_dish(p: vec2f, tx: f32) -> PgO {
  let r = length(p); let a = atan2(p.y, p.x) / 6.2832 + 0.5;
  let g = a * 8.0 + 0.5; let id = i32(floor(g)) % 8; let t = fract(g) - 0.5; let h4 = pg_h4(vec2i(id, 1), 1201u);
  let arcw = r * 6.2832 / 8.0; let d = (0.5 - abs(t)) * arcw;
  let hub = smoothstep(0.02, 0.03, r);
  let seam = pg_line(d, 0.002, tx) * hub;
  let ring = max(pg_line(r - 0.075, 0.0015, tx) * 0.8, pg_line(r - 0.116, 0.002, tx));
  let q = pg_rot(p, f32(id) / 8.0 * 6.2832);
  let wv = pg_weave(q, 0.0015, 1.0, tx);
  let tw = sin((q.x + q.y) / 0.006 * 6.2832) * pg_hold(0.006, tx);
  let sag = (0.25 - t * t) * hub;
  //                                                                          
  let alt = select(-1.0, 1.0, (id & 1) == 0);
  let collar = 1.0 - smoothstep(0.03, 0.04, r) * (1.0 - smoothstep(0.108, 0.114, r));
  let tone = (1.0 + (alt * 0.22 + (h4.x - 0.5) * 0.25) * hub + (sag - 0.16) * 1.4 * hub + wv.y * 0.8 + tw * 0.06) * (1.0 - 0.6 * max(seam, ring)) * (1.0 - 0.3 * collar * step(0.015, r));
  let h = -sag * 0.012 + (h4.y - 0.5) * 0.04 * (r - 0.07) * hub - max(seam, ring) * 0.0006 + wv.x;
  return PgO(h, tone * ${f(CAL.dish)}, (h4.z - 0.5) * 0.3 + alt * 0.1);
}
//                                                                      
fn pg_tape(p: vec2f, row: f32, tx: f32) -> PgO {
  let x = p.x + row * 7.3; let seg = x / 0.0825; let r = pg_h4(vec2i(i32(floor(seg)), i32(row)), 1301u);
  let u = fract(seg); let lap = u * 0.0825 - 0.004; let d = 0.008 - abs(p.y - 0.008);
  let over = pg_step(lap, tx) * pg_step(0.016 - lap, tx);
  //                                                 
  let bk = sin(u * 6.2832 * (1.0 + floor(r.z * 2.0)) + r.w * 6.0 + p.y * 60.0) * sin(u * 3.1416);
  let show = pg_line(p.y - 0.008 + (r.w - 0.5) * 0.004, 0.0008, tx);
  let far = smoothstep(0.0008, 0.0025, tx);
  let t = (1.0 + (r.x - 0.5) * (0.56 + 0.4 * far)) * (1.0 + (0.18 + 0.12 * far) * bk) * (1.0 - 0.35 * pg_line(d - 0.0008, 0.0008, tx)) * (1.0 - 0.55 * pg_line(lap, 0.0014 + 0.0012 * far, tx)) * (1.0 - 0.3 * over) * (1.0 - 0.12 * show) * 0.98;
  let h = (r.y - 0.5) * 0.5 * (u - 0.5) * 0.0825 + (r.w - 0.5) * 0.5 * (p.y - 0.008) + bk * 0.0016 - saturate(1.0 - d / 0.003) * 0.0006 + over * 0.0003 - show * 0.0002;
  return PgO(h, t * ${f(CAL.tape)} * (1.0 + 0.03 * far), (r.z - 0.5) * 0.3 + over * 0.08);
}
const pg_cells = array<vec2f, 3>(${CELLS.map((c) => `vec2f(${f(c[0])}, ${f(c[1])})`).join(', ')});
fn detail(uv: vec2f, texel: f32, layer: u32) -> TxD {
  var o = PgO(0.0, 1.0, 0.0); let tx = texel;
  if (layer == 0u) {
    if (uv.y < 1.12 && uv.x < 2.56) { let c = floor(uv / vec2f(0.64, 0.56)); o = pg_pad(uv - c * vec2f(0.64, 0.56) - vec2f(0.32, 0.04), i32(c.x) + 4 * i32(c.y), tx); }
    else if (uv.y < 0.56) { }
    else if (uv.x < 2.56) { o = pg_web(uv - vec2f(1.92, 1.2), tx); }
    else if (uv.y < 0.72) { o = pg_harness(vec2f(uv.y - 0.66, uv.x - 2.56), 0.04, tx); }
    else if (uv.y < 0.84) { o = pg_harness(vec2f(uv.y - 0.76, uv.x - 2.58), 0.03, tx); }
    else { o = pg_rubber(vec2f(uv.y - 0.86, uv.x - 2.52), tx); }
  } else if (layer == 1u) { o = pg_liner(uv, tx); }
  else {
    //                                                           
    let l = uv;
    if (l.x < 0.3) { o = pg_turn(l, tx); }
    else if (l.x < 0.64) { o = pg_paint(l, tx); }
    else if (l.x < 0.92) {
      if (l.y < 0.28) { o = pg_dish(l - vec2f(0.78, 0.14), tx); }
      else if (l.y < 0.56) { o = pg_mill(l, tx); }
      else { o = pg_grip(l, tx); }
    } else if (l.y < 0.24) {
      // two cell sizes, 4 x 2 variants each
      let q = l - vec2f(0.96, 0.0); let c = floor(q / 0.06); let k = select(0, 2, c.y > 1.5);
      o = pg_cell(q - c * 0.06 - 0.006, pg_cells[k], vec2i(c), tx);
    } else if (l.y < 0.48) { let row = floor(l.y / 0.024); o = pg_tape(vec2f(l.x, l.y - row * 0.024 - 0.004), row, tx); }
    else { let c = floor(l / 0.06); o = pg_cell(fract(l / 0.06) * 0.06, vec2f(0.06), vec2i(c), tx); }
  }
  var d = tx_d(); d.height = o.h; d.color = vec3f(o.t); d.rough = o.a; return d;
}`;
}
export { AH, AW, CAL, CELLS, CUSHIONS, LAYERS, genWgsl };
