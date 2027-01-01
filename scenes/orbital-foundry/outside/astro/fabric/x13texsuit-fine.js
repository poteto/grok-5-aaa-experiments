const T4 = typeof window !== 'undefined' ? await import('../../x13/tex4/x13tex4.js').catch(() => null) : null;
export const T = T4?.tex4On ? T4 : null;
const D = 0.0012;
const GEN = /* wgsl */ `
fn x13texsuit_cr(z: f32) -> vec2f { let a = exp(-z * z); let b = exp(-z * z * 0.25); return vec2f(0.5 * b - a, 2.0 * z * a - 0.25 * z * b); }
fn x13texsuit_v(q: vec2f, n: vec2f, s: u32) -> f32 { return x13texsuit_n(q * n, n, s).x; }
//                                                        
fn x13texsuit_crinkle(uv: vec2f, t: f32, n: vec2f, A: f32, s: u32, gl: f32) -> vec4f {
  let C = 0.144 / n; let v = x13texsuit_f(C.y * 0.6, t);
  var o = vec4f(0);
  if (v <= 0.0) { return o; }
  let q = uv / 0.144;
  let zone = x13texsuit_v(q, vec2f(5, 6), s) + 0.12 * gl;
  let lean = (x13texsuit_v(q, vec2f(3), 301u) - 0.5) * 1.2 * (1.0 - 0.6 * gl);
  let c0 = floor(uv / C);
  for (var j = 0; j < 9; j++) {
    let c = c0 + vec2f(f32(j % 3 - 1), f32(j / 3 - 1)); let h = x13texsuit_h(x13texsuit_w(c, n), s + 2u);
    let r0 = x13texsuit_r(h, 0u); let m = smoothstep(0.2 + r0 * 0.7, 0.45 + r0 * 0.7, zone);
    if (m <= 0.0) { continue; }
    let r1 = x13texsuit_r(h, 1u); let r2 = x13texsuit_r(h, 2u); let r3 = x13texsuit_r(h, 3u);
    let an = lean + (r3 - 0.5) * 0.35; let dir = vec2f(cos(an), sin(an)); let nr = vec2f(-dir.y, dir.x);
    let r = uv - (c + 0.15 + 0.7 * vec2f(r1, r2)) * C;
    let L = C.x * (0.45 + 0.5 * r2); let x = dot(r, dir) / L;
    if (abs(x) >= 1.0) { continue; }
    let e = 1.0 - x * x; let bow = (r1 - 0.5) * 0.5;
    let w = max(C.y * (0.24 + 0.16 * r1 + 0.12 * gl) * (0.45 + 0.55 * e), t * 0.8);
    let z = (dot(r, nr) - bow * L * 0.4 * e) / w;
    if (abs(z) > 4.0) { continue; }
    let k = x13texsuit_cr(z); let B = A * e * e * m * v * (0.5 + r3);
    o += vec4f((nr + dir * bow * 0.8 * x) * k.y / w * B, k.x * B, saturate(-k.x * 1.8) * 0.6 * e * m * v);
  }
  return o;
}
fn x13texsuit_weave4(uv: vec2f, t: f32, l: u32) -> vec4f {
  let gl = f32(l); let s = 100u * l; let q0 = uv / 0.144;
  //                                           
  let q = q0 * 144.0 + (vec2f(x13texsuit_v(q0, vec2f(12), s + 1u), x13texsuit_v(q0, vec2f(12), s + 2u)) - 0.5) * 2.2
    + (vec2f(x13texsuit_v(q0, vec2f(3), s + 11u), x13texsuit_v(q0, vec2f(3), s + 12u)) - 0.5) * 13.0;
  let v1 = x13texsuit_f(0.0015, t);
  let c0 = floor(q); let u = (q - c0 - 0.5) * 3.14159; let cw = x13texsuit_w(c0, vec2f(144));
  let fl = 0.4 + 0.2 * gl; let hm = 0.637 * (fl + (1.0 - fl) * 0.637);
  let ex = select(vec2f(fl, 0.0), vec2f(0.0, fl), ((i32(cw.x) + i32(cw.y)) & 1) == 0);
  let pr = ex + (1.0 - ex) * cos(u); let hh = pr.x * pr.y;
  let A = (0.00015 - 0.00003 * gl) * (0.7 + 0.6 * x13texsuit_r(x13texsuit_h(cw, 340u), 0u)) * v1;
  var o = vec4f(-(1.0 - ex) * sin(u) * pr.yx * 3141.6 * A, (hh - hm) * A * 0.5, (hm - hh) * (0.8 - 0.1 * gl) * v1);
  let vr = x13texsuit_f(0.004, t);
  if (l == 0u && vr > 0.0) {
    //                                                                         
    let qr = q + (vec2f(x13texsuit_v(q0, vec2f(24), 341u), x13texsuit_v(q0, vec2f(24), 342u)) - 0.5) * 1.6;
    let rd = (fract(qr / 8.0 + 0.5) - 0.5) * 0.008; let ri = x13texsuit_w(floor(qr / 8.0 + 0.5), vec2f(18));
    let T = smoothstep(vec2f(0.35), vec2f(0.8), vec2f(x13texsuit_n(vec2f(ri.x, q0.y * 12.0), vec2f(18, 12), 343u).x, x13texsuit_n(vec2f(q0.x * 12.0, ri.y), vec2f(12, 18), 344u).x)) * (0.7 + 0.5 * hh);
    let w = max(0.0008, t); let z = rd / w; let e = exp(-z * z) * T; let B = 0.00011 * vr;
    let z2 = z / 2.4; let sh = exp(-z2 * z2) * T - e;
    o += vec4f(-2.0 * z / w * e * B, max(e.x, e.y) * B, (max(sh.x, sh.y) - 0.04) * 0.35 * vr);
  }
  let g = l == 1u;
  o += x13texsuit_crinkle(uv, t, select(vec2f(8, 16), vec2f(12, 20), g), 0.0006, 300u + l * 10u, gl);
  o += x13texsuit_crinkle(uv, t, select(vec2f(12, 28), vec2f(16, 32), g), select(0.00025, 0.00022, g), 305u + l * 10u, gl);
  return o - vec4f(0, 0, 0, 0.12 - 0.03 * gl);
}
// one row of lockstitch: plump thread in a channel of varying pull, needle dimples, grouped puckers
fn x13texsuit_seam4(x: f32, y: f32, t: f32, gl: bool) -> vec4f {
  let ad = abs(y); let sd = sign(y);
  if (ad > 0.024) { return vec4f(0); }
  let pitch = select(0.0036, 0.0032, gl); let v = x13texsuit_f(pitch * 0.6, t);
  let pull = 0.35 + 0.9 * x13texsuit_n(vec2f(x / 0.012, 4.5), vec2f(12, 64), 332u).x;
  let cw = max(0.0013, t); let z = y / cw; let ch = exp(-z * z) * pull;
  let zw = (ad - 0.0036) / 0.0026; let wl = exp(-zw * zw) * pull;
  let A = select(0.00045, 0.0007, gl);
  var o = vec4f(0.0, (2.0 * z / cw * ch - 1.2 * zw / 0.0026 * wl * sd) * A, (0.6 * wl - ch) * A, ch * select(0.35, 0.5, gl));
  let s = x / pitch; let f = fract(s) - 0.5; let hx = (0.5 - abs(f)) * pitch;
  let dm = exp(-(hx * hx + y * y) / 0.0000009) * v;
  o += vec4f(vec2f(-sign(f) * hx, y) / 0.00000045 * dm * 0.00025, -dm * 0.00025, dm * 0.35);
  let run = smoothstep(0.4, 0.75, x13texsuit_n(vec2f(x / 0.024, 2.5 + sd), vec2f(6, 64), 330u).x) * x13texsuit_f(0.004, t);
  if (run > 0.0) {
    let G = 0.0072; let ux = x + 0.004 * sin(x / 0.144 * 18.85 + sd); let c0 = floor(ux / G);
    for (var j = -1; j <= 1; j++) {
      let c = c0 + f32(j); let h = x13texsuit_h(vec2f(x13texsuit_w(vec2f(c), vec2f(20)).x, sd), 331u);
      let r1 = x13texsuit_r(h, 0u); let r2 = x13texsuit_r(h, 1u); let r3 = x13texsuit_r(h, 2u);
      if (r3 < 0.3) { continue; }
      let len = 0.006 + 0.014 * r2; let lean = 0.45 * sin(x / 0.144 * 12.566 + sd * 2.0) + (r3 - 0.65) * 0.3;
      let w = max(0.0012 + 0.0012 * r3 + ad * 0.12, t * 0.8);
      let r = x13texsuit_cr((ux - (c + 0.25 + 0.5 * r1) * G - lean * ad) / w);
      let en = run * smoothstep(0.0005, 0.002, ad) * (1.0 - smoothstep(len * 0.3, len, ad)); let B = select(0.0005, 0.0006, gl) * en;
      o += vec4f(vec2f(1.0, -lean * sd) * r.y / w * B, r.x * B, saturate(-r.x * 2.2) * en * 0.7);
    }
  }
  let R = select(0.0005, 0.0006, gl); let H = select(0.0003, 0.0004, gl);
  let ex = x13texsuit_y(f * 2.3); let ey = x13texsuit_y(y / R);
  let ply = cos((f * pitch / 0.00075 + y / R * 0.45) * 6.2832) * 0.2 * x13texsuit_f(0.0006, t);
  let cov = saturate(ex.x * 3.0) * saturate(ey.x * 4.0) * v;
  return mix(o, vec4f(ex.y * 2.3 / pitch * H * ey.x + ply, ey.y / R * H * ex.x, 0.0005 * ex.x * ey.x + 0.0001, -0.3), cov);
}
fn x13texsuit_more4(uv: vec2f, t: f32, l: u32) -> vec4f {
  var o = vec4f(0);
  if (l < 2u) { o = x13texsuit_weave4(uv, t, l); }
  else if (l == 4u) {
    //                                                                                        
    o = x13texsuit_crinkle(uv, t, vec2f(4, 10), 0.0011, 360u, 1.0) + x13texsuit_crinkle(uv, t, vec2f(6, 16), 0.0006, 365u, 1.0);
    o = vec4f(o.xy * 4.0, (x13texsuit_v(uv / 0.144, vec2f(3, 4), 371u) - 0.5) * 0.0016, (o.w - 0.22) * 1.3);
  }
  else if (l == 2u) {
    let k = step(0.072, uv.y); var y = uv.y - (k + 0.5) * 0.072; let edge = 1.0 - smoothstep(0.02, 0.024, abs(y)); var x = uv.x;
    if (k > 0.0) { x += select(0.0, 0.0013, y > 0.0); y -= 0.003 * sign(y); }
    o = x13texsuit_seam4(x, y, t, false) * edge;
  } else if (uv.y > 0.108) { let y = uv.y - 0.126; o = x13texsuit_seam4(uv.x, y, t, true) * (1.0 - smoothstep(0.012, 0.0165, abs(y))); }
  else {
    //                                              
    let c = floor(uv / 0.036); let p = uv - (c + 0.5) * 0.036; let seed = x13texsuit_h(c, 91u);
    for (var k = 0u; k < 4u; k++) {
      let h = x13texsuit_u(seed + k * 977u);
      let a = x13texsuit_r(h, 0u); let b = x13texsuit_r(h, 1u); let e0 = x13texsuit_r(h, 2u);
      let x = (p.x - (b - 0.5) * 0.0052) / (0.013 * (0.55 + 0.45 * a));
      if (abs(x) >= 1.0) { continue; }
      let env = 1.0 - x * x; let bow = (e0 - 0.3) * 30.0; let tilt = (a - 0.5) * 0.3;
      let y = p.y - (f32(k) - 1.5) * 0.0045 - (e0 - 0.5) * 0.002 - bow * p.x * p.x - tilt * p.x;
      let w = max(0.0012 + 0.0008 * b, t) * (0.6 + 0.4 * env);
      let z = y / w; let e = exp(-z * z); let z2 = (z - 1.7) * 0.8; let e2 = exp(-z2 * z2); let A = env * (0.5 + 0.6 * a) * 0.6;
      o += vec4f(vec2f(-(2.0 * bow * p.x + tilt), 1.0) * (2.0 * z * e - 0.8 * z2 * e2) * A * 0.9, (0.5 * e2 - e) * w * A * 1.9, 0.0);
      o.w = max(o.w, e * env * 0.5);
    }
    o *= (1.0 - smoothstep(0.013, 0.017, max(abs(p.x), abs(p.y)))) * x13texsuit_f(0.004, t);
  }
  return vec4f(o.xy / (1.0 + 0.35 * length(o.xy)), o.zw);
}
fn x13texsuit_fine(uv: vec2f, texel: f32, layer: u32) -> TxD {
  var d = tx_d();
  if (layer < 8u) { d = x13texsuit_detail(uv, texel, layer); }
  else { let o = x13texsuit_more4(uv, texel, layer - 8u); d.slope = o.xy; d.color = vec3f(1.0 + o.z / ${D}); d.rough = clamp(o.w, -1.0, 1.0) * 0.5; }
  return d;
}
`;
export const fineCore = (core) => core + GEN;
/*                                                      */
export const fineWgsl = (Q) => `
fn @near(t: f32) -> f32 { return ${Q} * (1.0 - smoothstep(0.0006, 0.001, t)); }
//                                              
fn @far(t: f32) -> f32 { return ${Q} * smoothstep(0.0006, 0.001, t) * (1.0 - smoothstep(0.003, 0.0048, t)); }
fn @more(uv: vec2f, t: f32, l: u32) -> vec4f { let s = tx_streamLayer(TX_texsuit_cloth, uv, l + 8u, vec2f(t, 0), vec2f(0, t)); return vec4f(-s.n.xy / max(s.n.z, 0.3), (s.color.g - 1.0) * ${D}, s.rough * 2.0); }
fn @deep(o0: MkOut, i: MkIn, e: vec4f, lz: f32, cs: f32, k: f32, g: vec2f) -> MkOut {
  var o = o0; let c = e.w;
  let rake = 1.35 - 0.35 * smoothstep(0.2, 0.8, abs(lz));
  o.s.n = normalize(o.s.n - (i.tangent * e.x + i.btan * e.y) * rake);
  o.occl = saturate(o.occl * (1.0 - 0.24 * (c + 0.15 * k)));
  let sh = max(saturate(c) * 0.25 * mix(1.0, 0.6, saturate(lz)), cs * 0.35) * g.x;
  o.selfShadow = 1.0 - (1.0 - o.selfShadow) * (1.0 - saturate(sh));
  o.s.albedo = min(o.s.albedo * (1.0 + 0.085 * g.y * k * mix(0.35, 1.1, smoothstep(-0.1, 0.5, lz)) - 0.08 * c), vec3f(1.0));
  o.s.sheen = saturate(o.s.sheen - 0.2 * c);
  return o;
}
`;
export const castWgsl = (Q) => `//                                                                   
fn @cast(uv: vec2f, t: f32, l: u32, h: f32, L: vec3f) -> f32 {
  let gq = smoothstep(0.5, 0.9, ${Q}); if (gq <= 0.0 || L.z <= 0.0) { return 0.0; }
  let ll = max(length(L.xy), 0.05); let rise = L.z / ll; let dd = clamp(0.0005 / max(rise, 0.2), 0.0004, 0.0018);
  let hs = (tx_streamLayer(TX_texsuit_cloth, uv + L.xy / ll * dd, l + 8u, vec2f(t, 0), vec2f(0, t)).color.g - 1.0) * ${D};
  return saturate((hs - h - rise * dd * 0.5) / 0.0003) * smoothstep(0.0, 0.15, L.z) * gq;
}
`;
export const edit = (src, list) => list.reduce((s, [a, b]) => s.replace(a, () => b), src);
