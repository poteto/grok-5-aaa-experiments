const GATE = 61;
import { X13HARD_TETHER } from './x13hard-tether.js';
export const CLOTH = 0,
  WEB = 1,
  LABEL = 2,
  METAL = 3,
  ZIP = 4,
  LINE = 5,
  PLAIN = 6,
  VELCRO = 7,
  QUILT = 8,
  PLATE = 9,
  PAD = 10,
  STOW = 11,
  STRAP = 12;
const b8 = (v, n = 255) => Math.round(Math.min(1, Math.max(0, v)) * n);
let live = false;
import { x13cargo_fns, x13cargo_var, x13cargo_call } from './x13cargo-detail.js';
import { x13texcargo_fns, x13texcargo_call, x13texcargo_on, x13texcargo_on2 } from './x13texcargo-detail.js';
/*                                                           */
export const TAGGING = { on: true };
function tagOf(kind, c, rough) {
  if (!TAGGING.on) return false;
  if (kind === CLOTH || kind === QUILT || kind === PAD)
    return {
      family: 'suit',
      kind: 'fabric',
      color: c,
      weave: 0.0015,
      sheen: 0.5,
      rough,
      folds: kind === CLOTH ? 0.4 : 0.2,
    };
  if (kind === WEB || kind === LINE)
    return { family: 'suit', kind: 'webbing', color: c, weave: 0.0025, sheen: 0.6, rough };
  return false;
}
export function finish(kind, c, { rough = 0.8, a = 0, e = [0, 0, 0, 0], v = 0 } = {}) {
  const fxSurface = tagOf(kind, c, rough);
  if (!live)
    return kind === METAL || kind === PLATE
      ? { finish: 'brushed', tint: c.map((q) => q * 1.6), fxSurface }
      : kind === CLOTH || kind === QUILT || kind === PAD
        ? { finish: 'mli-cloth', tint: c.map((q) => q / 0.68), fxSurface }
        : { finish: 'paint-white', tint: c, fxSurface };
  return {
    fxSurface,
    finish: kind === METAL || kind === PLATE ? 'brushed' : 'mli-cloth',
    finishId: kind === METAL || kind === PLATE ? 9 : 4,
    tint: [1, 1, 1],
    flags: 2 | 8,
    contact: 0,
    skin: false,
    user: [
      ((GATE << 24) | kind | ((v & 15) << 4) | ((a & 0xffff) << 8)) >>> 0,
      (b8(c[0]) | (b8(c[1]) << 8) | (b8(c[2]) << 16) | (b8(rough) << 24)) >>> 0,
    ],
    extra: e,
  };
}

const FONT = {
  0: '01110100011001110101110011000101110',
  1: '00100011000010000100001000010001110',
  2: '01110100010000100010001000100011111',
  3: '11111000100010000010000011000101110',
  4: '00010001100101010010111110001000010',
  5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110',
  7: '11111000010001000100010000100001000',
  8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100',
  E: '11111100001000011110100001000011111',
  V: '10001100011000110001100010101000100',
  A: '01110100011000111111100011000110001',
  T: '11111001000010000100001000010000100',
  O: '01110100011000110001100011000101110',
  L: '10000100001000010000100001000011111',
  P: '11110100011000111110100001000010000',
  U: '10001100011000110001100011000101110',
};
const GL = Object.keys(FONT).sort();
export const glyph = (ch) => Math.max(0, GL.indexOf(ch));
/*                                            */
export const text = (s) =>
  [...String(s).padStart(3, ' ').slice(0, 3)].reduce((m, ch, i) => m | ((ch === ' ' ? 31 : glyph(ch)) << (i * 5)), 0);
const fontCode = GL.map((ch) => {
  const b = FONT[ch];
  let lo = 0,
    hi = 0;
  for (let i = 0; i < 35; i++)
    if (b[i] === '1') {
      if (i < 20) lo |= 1 << i;
      else hi |= 1 << (i - 20);
    }
  return `vec2u(${lo >>> 0}u, ${hi >>> 0}u)`;
}).join(',');
const CODE = /* wgsl */ `
const osf_font: array<vec2u, ${GL.length}> = array<vec2u, ${GL.length}>(${fontCode});
fn osf_fade(f: f32, p: f32) -> f32 { return 1.0 - mk_ss(0.12, 0.45, f / p); }
fn osf_glyph(g: u32, q: vec2f) -> f32 {
  if (g >= ${GL.length}u || any(q < vec2f(0.0)) || any(q >= vec2f(1.0))) { return 0.0; }
  let c = u32(q.x * 5.0); let r = u32((1.0 - q.y) * 7.0); let b = r * 5u + c;
  let w = osf_font[g];
  if (b < 20u) { return f32((w.x >> b) & 1u); } return f32((w.y >> (b - 20u)) & 1u);
}
fn osf_text(t: u32, q: vec2f, f: f32) -> f32 {
  if (any(q < vec2f(0.0)) || any(q >= vec2f(1.0))) { return 0.0; }
  var acc = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * f * 0.5;
    let p = (q + o) * vec2f(3.0, 1.0); let i = u32(clamp(p.x, 0.0, 2.99));
    acc += osf_glyph((t >> (i * 5u)) & 31u, vec2f(fract(p.x) * 1.2 - 0.1, p.y));
  }
  return mix(acc * 0.25, 0.35, mk_ss(0.08, 0.3, f));
}
//                    
fn osf_cr(p: vec2f, s: u32) -> f32 {
  let a = 1.0 - abs(mk_vn(p, s) * 2.0 - 1.0); let b = 1.0 - abs(mk_vn(p * 2.3 + 7.1, s + 1u) * 2.0 - 1.0);
  return a * a * 0.7 + b * b * 0.3;
}
//                                                                                                   
fn osf_fold(p: vec2f, cell: f32, ang: f32, jit: f32, dens: f32, s: u32) -> f32 {
  let g = p / cell; let c0 = vec2i(floor(g)); var h = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2i(i, j); let a = mk_h2v(c, s); let b = mk_h2v(c, s + 7u);
    if (b.x > dens) { continue; }
    let o = (vec2f(c) + 0.15 + 0.7 * a) * cell;
    let th = ang + (b.y - 0.5) * jit; let d = vec2f(cos(th), sin(th));
    let q = p - o; let L = cell * (0.45 + 0.75 * a.x * a.y + 0.3 * b.x);
    let u = dot(q, d) / L; if (abs(u) >= 1.0) { continue; }
    var v = dot(q, vec2f(-d.y, d.x)) + (u * u - 0.3) * L * (a.y - 0.5) * 0.5;
    let w = cell * (0.09 + 0.08 * a.x);
    let env = (1.0 - u * u); let x = v / w;
    //                                                
    h += (-exp(-x * x * 1.6) + 0.55 * exp(-(x - 1.8) * (x - 1.8) * 0.5)) * env * env * (0.5 + 0.8 * b.y);
  } }
  return h;
}
// roughness variation at three scales, about zero mean
fn osf_rv(p: vec2f, f: f32, s: u32) -> f32 {
  return (mk_vn(p * 4.0, s) - 0.5) * 1.0 + (mk_vn(p * 22.0, s + 1u) - 0.5) * 0.7 * osf_fade(f, 0.045) + (mk_vn(p * 110.0, s + 2u) - 0.5) * 0.5 * osf_fade(f, 0.009);
}
//                       
fn osf_rub(p: vec2f, s: u32) -> f32 { return mk_vn(p * vec2f(7.0, 70.0), s) * 0.6 + mk_vn(p * vec2f(16.0, 160.0), s + 3u) * 0.4; }
${x13texcargo_fns}
${x13cargo_fns}
${X13HARD_TETHER}
fn osf_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let u = x.user.x; let kind = u & 15u; let vr = (u >> 4u) & 15u; let pa = (u >> 8u) & 0xffffu;
  let pk = unpack4x8unorm(x.user.y);
  var c = pk.rgb; var r = pk.a;
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 2e-4, 5.0);
  var gx = i.duvx; var gy = i.duvy;
  let lim = max(min(length(gx), length(gy)), 1e-6) * 12.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let uv = i.uv; let e = x.extra;
  let sq = clamp(x.kelvin / 400.0, 0.0, 1.5);       //                                  
  var s = mk_default_surf(i.ng); s.anisoDir = T; s.sheen = 0.5; s.f0 = 0.035;
  var sl = vec2f(0.0); var cav = 1.0; var metal = 0.0; ${x13cargo_var}
  let seed = f32(pa & 255u) * 0.731;

  if (kind == ${CLOTH}u || kind == ${QUILT}u) {
    //                                                                                                                                              
    let q = uv + vec2f(seed, seed * 1.7);
    let cs = vec2f(mk_fin[4].a.x * 0.35);
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 4, gx / cs, gy / cs);
    let cc = textureSampleGrad(mk_tC, mk_s, q / cs, 4, gx / cs, gy / cs);
    sl = cb.xy * mk_fin[4].d.w * 0.35;
    cav = mix(1.0, cc.y, 0.4);
    let M = textureSampleGrad(mk_tU, mk_s, q / 1.3, 1, gx / 1.3, gy / 1.3) - 0.5;
    c *= 1.0 + M.y * 0.07;
    //                 
    let wp = 0.0022; let kw = osf_fade(f, wp * 2.0) * ${x13texcargo_on};
    let wv = sin(uv.x / wp * 3.14159) * sin(uv.y / wp * 3.14159);
    sl += vec2f(cos(uv.x / wp * 3.14159), cos(uv.y / wp * 3.14159)) * 0.08 * kw;
    c *= 1.0 + wv * 0.03 * kw;
    //             
    let rp = 0.012; let rg = abs(fract(uv / rp) - 0.5) * rp;
    c *= 1.0 - 0.035 * max(mk_line(rg.x - rp * 0.5, 0.0006, f), mk_line(rg.y - rp * 0.5, 0.0006, f)) * osf_fade(f, rp);
    //                 
    let de = e.xy - abs(uv); let d = min(de.x, de.y);
    let ep = 0.004; let sc = vec2f(9.0, 13.0);
    let wq = q * sc + (mk_vn(q * 4.0, 3u) - 0.5) * 1.5;
    let h0 = osf_cr(wq, 11u); let hx = osf_cr(wq + vec2f(ep, 0.0) * sc, 11u); let hy = osf_cr(wq + vec2f(0.0, ep) * sc, 11u);
    let near = 1.0 - mk_ss(0.0, 0.12, d);
    let quilt = kind == ${QUILT}u;
    let kc = osf_fade(f, 0.05) * (0.5 + 0.8 * near) * select(e.z, 0.45, quilt);
    sl -= vec2f(hx - h0, hy - h0) / ep * 0.006 * kc;
    cav *= 1.0 - 0.12 * (1.0 - h0) * kc * 0.6;
    //                                           
    if ((vr & 3u) != 0u && sq > 0.01) {
      let alongU = (vr & 1u) != 0u;
      var z = select(uv.y, uv.x, alongU); let w = select(uv.x, uv.y, alongU);
      if ((vr & 4u) == 0u) { z = -z; }
      let hz = select(e.y, e.x, alongU);
      let depth = clamp((hz - z) / (2.0 * hz), 0.0, 1.0);
      let lam = 0.06;
      let ph = z / lam * 6.2832 + (mk_vn(vec2f(w * 9.0, z * 6.0) + seed, 21u) - 0.5) * 5.0 + w * 6.0;
      let amp = sq * (1.0 - 0.6 * depth) * (0.55 + 0.9 * mk_vn(vec2f(w * 7.0, z * 12.0), 5u));
      let g = cos(ph) * 0.55 * amp * osf_fade(f, lam);
      let ph2 = ph * 2.1 + 1.3; let g2 = cos(ph2) * 0.25 * amp * osf_fade(f, lam * 0.5);
      if (alongU) { sl.x += g + g2; } else { sl.y += g + g2; }
      cav *= 1.0 - 0.22 * saturate(amp) * (0.5 - 0.5 * sin(ph));
    } else if (sq > 0.01) {
      //                                                             
      let cq = e.xy - abs(uv); let an = atan2(cq.y, cq.x); let rr = length(cq);
      let ph = an * 14.0 + mk_vn(q * 10.0, 8u) * 3.0;
      let amp = sq * (1.0 - mk_ss(0.03, 0.3, rr)) * osf_fade(f, 0.04);
      let g = cos(ph) * 0.4 * amp; let tg = normalize(vec2f(-cq.y, cq.x) + 1e-5) * -sign(uv);
      sl += tg * g; cav *= 1.0 - 0.15 * saturate(amp) * (0.5 - 0.5 * sin(ph));
    }
    if (quilt) {
      //                                                                          
      let qo = e.xy - 0.03; var qc = (uv + qo) / e.zw;
      if ((vr & 1u) != 0u) { qc.x = (qo.x - select(-uv.x, uv.x, (vr & 4u) != 0u)) / e.z; }
      if ((vr & 2u) != 0u) { qc.y = (qo.y - select(-uv.y, uv.y, (vr & 4u) != 0u)) / e.w; } let qf = fract(qc); let qd = (0.5 - abs(qf - 0.5)) * e.zw;
      let inside = step(0.0, min(qo.x - abs(uv.x), qo.y - abs(uv.y)) + 0.004);
      let kq = osf_fade(f, e.z) * inside;
      let puff = (qf - 0.5) * (0.5 + 0.5 * sq);
      sl -= puff * 0.9 * kq;
      let sd = min(qd.x, qd.y);
      cav *= 1.0 - (0.35 + 0.3 * saturate(sq)) * (1.0 - mk_ss(0.0, 0.018 + 0.012 * sq, sd)) * kq;
      let thr = max(mk_line(qd.x, 0.0011, f) * mk_pulses(uv.y / 0.006, 0.6, f / 0.006), mk_line(qd.y, 0.0011, f) * mk_pulses(uv.x / 0.006, 0.6, f / 0.006));
      c *= 1.0 - 0.5 * thr * inside;
      c *= 1.0 + (mk_h2(vec2i(floor(qc)), 19u) - 0.5) * 0.05 * kq;
      //                            
      cav *= 1.0 - 0.25 * (1.0 - mk_ss(0.0, 0.012, length(qd))) * kq;
    }
    if (!quilt && (vr & 8u) != 0u) {
      //                                      
      let pc = 0.16; let pd = abs(fract(uv / pc + 0.5) - 0.5) * pc;
      let sm = mk_line(min(pd.x, pd.y), 0.0015, f);
      let sm2 = max(mk_line(pd.x - 0.006, 0.0008, f) * mk_pulses(uv.y / 0.006, 0.6, f / 0.006), mk_line(pd.y - 0.006, 0.0008, f) * mk_pulses(uv.x / 0.006, 0.6, f / 0.006));
      c *= 1.0 - 0.3 * sm - 0.35 * sm2; cav *= 1.0 - 0.25 * (1.0 - mk_ss(0.0, 0.008, min(pd.x, pd.y)));
      sl += vec2f(sign(fract(uv.x / pc + 0.5) - 0.5) * (1.0 - mk_ss(0.0, 0.01, pd.x)), sign(fract(uv.y / pc + 0.5) - 0.5) * (1.0 - mk_ss(0.0, 0.01, pd.y))) * 0.25;
    }
    //                                
    let along = select(uv.x, uv.y, de.x < de.y);
    let bind = mk_step(0.016 - d, f);
    c = mix(c, c * vec3f(0.86, 0.85, 0.82), bind);
    let st = max(mk_line(d - 0.022, 0.0009, f), mk_line(d - 0.011, 0.0009, f)) * mk_pulses(along / 0.006, 0.65, f / 0.006);
    c *= 1.0 - 0.45 * st * ${x13texcargo_on};
    cav *= 1.0 - 0.3 * (1.0 - mk_ss(0.0, 0.03, d));
    let groove = (1.0 - saturate(abs(d - 0.017) / 0.004)) * sign(d - 0.017) * 0.5 * osf_fade(f, 0.02);
    if (de.x < de.y) { sl.x += groove * sign(uv.x); } else { sl.y += groove * sign(uv.y); }
    //                             
    let gr = mk_vn(q * 6.0, 41u) * mk_vn(q * 17.0, 43u);
    c *= mix(vec3f(1.0), vec3f(0.8, 0.77, 0.72), mk_ss(0.3, 0.6, gr) * 0.6 + near * 0.25);
    r = mix(r, 0.7, bind);
  } else if (kind == ${PAD}u) {
    //                                                                                                               
    let q = uv + vec2f(seed, seed * 1.7);
    let cs = vec2f(mk_fin[4].a.x * 0.35);
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 4, gx / cs, gy / cs);
    sl = cb.xy * mk_fin[4].d.w * 0.3;
    let M = textureSampleGrad(mk_tU, mk_s, q / 1.1, 1, gx / 1.1, gy / 1.1) - 0.5;
    c *= 1.0 + M.y * 0.1;
    let wp = 0.003; let kw = osf_fade(f, wp * 2.0) * ${x13texcargo_on};
    sl += vec2f(cos(uv.x / wp * 3.14159), cos(uv.y / wp * 3.14159)) * 0.1 * kw;
    c *= 1.0 + sin(uv.x / wp * 3.14159) * sin(uv.y / wp * 3.14159) * 0.04 * kw;
    let alongU = (vr & 1u) != 0u; let side = (vr & 3u) != 0u; let cover = (vr & 8u) != 0u;
    var z = select(uv.y, uv.x, alongU); let w = select(uv.x, uv.y, alongU);
    let zs = select(-1.0, 1.0, (vr & 4u) != 0u); z *= zs;
    let hz = select(e.y, e.x, alongU); let hw = select(e.x, e.y, alongU);
    let de = e.xy - abs(uv);
    var d = min(de.x, de.y); var along = select(uv.x, uv.y, de.x < de.y);
    if (side) { let dz = select(min(hz - z, z - (hz - e.w)), min(hz - e.w - z, z + hz - 0.05), cover); d = min(dz, hw - abs(w)); along = select(w, z, hw - abs(w) < dz); }
    //                                                       
    let ep = 0.005; let sc = vec2f(6.0, 10.0);
    let wq = q * sc + (mk_vn(q * 3.0, 3u) - 0.5) * 1.2;
    let gate = mk_ss(0.45, 0.7, mk_vn(q * 5.0, 17u));
    let h0 = osf_cr(wq, 11u); let hx = osf_cr(wq + vec2f(ep, 0.0) * sc, 11u); let hy = osf_cr(wq + vec2f(0.0, ep) * sc, 11u);
    let kc = osf_fade(f, 0.06) * gate * e.z * (1.0 + select(1.2 * sq, 0.0, cover));
    sl -= vec2f(hx - h0, hy - h0) / ep * 0.008 * kc;
    cav *= 1.0 - 0.1 * (1.0 - h0) * kc;
    if (cover) {
      //        
      let rp = 0.012; let rg = abs(fract(uv / rp) - 0.5) * rp;
      c *= 1.0 - 0.04 * max(mk_line(rg.x - rp * 0.5, 0.0006, f), mk_line(rg.y - rp * 0.5, 0.0006, f)) * osf_fade(f, rp);
      let st = max(mk_line(d - 0.03, 0.001, f), mk_line(d - 0.036, 0.001, f)) * mk_pulses(along / 0.006, 0.65, f / 0.006);
      c *= 1.0 - 0.5 * st * ${x13texcargo_on2};
    } else {
      //                                
      let st = max(mk_line(d - 0.045, 0.0014, f), mk_line(d - 0.053, 0.0014, f)) * mk_pulses(along / 0.008, 0.65, f / 0.008);
      c = mix(c, c * 1.9 + 0.04, st * 0.8 * ${x13texcargo_on2});
      cav *= 1.0 - 0.25 * (1.0 - mk_ss(0.0, 0.008, abs(d - 0.049)));
      if (!side && sq > 0.01) {
        //                                              
        let rr = length(uv / e.xy); let an = atan2(uv.y, uv.x);
        let ph = an * 7.0 + mk_vn(vec2f(an * 1.5, rr * 2.0) + seed, 8u) * 4.0;
        let amp = sq * mk_ss(0.35, 0.6, rr) * (1.0 - mk_ss(0.75, 1.0, rr)) * mk_ss(0.4, 0.65, mk_vn(vec2f(an * 1.2, 3.0), 9u)) * osf_fade(f, 0.05);
        let tg = normalize(vec2f(-uv.y, uv.x) + 1e-5);
        sl += tg * cos(ph) * 0.35 * amp; cav *= 1.0 - 0.15 * saturate(amp) * (0.5 - 0.5 * sin(ph));
      }
    }
    cav *= 1.0 - 0.3 * (1.0 - mk_ss(0.0, 0.035, d));
    let gr = mk_vn(q * 6.0, 41u) * mk_vn(q * 17.0, 43u);
    c *= mix(vec3f(1.0), vec3f(0.78, 0.75, 0.7), mk_ss(0.3, 0.6, gr) * 0.6);
    s.sheen = 0.6; s.f0 = 0.03;
  } else if (kind == ${STOW}u) {
    //                                                                                                                                        
    //                                                                                                       
    let wear = select(saturate(i.edge), 0.0, i.edge > 50.0);
    let q = uv + vec2f(seed, seed * 1.7); let sd = pa & 255u;
    let de = e.xy - abs(uv); let d = min(de.x, de.y); let along = select(uv.x, uv.y, de.x < de.y);
    let near = 1.0 - mk_ss(0.02, 0.16, d);
    let cs = vec2f(mk_fin[4].a.x * 0.5);
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 4, gx / cs, gy / cs);
    sl = cb.xy * mk_fin[4].d.w * 0.25;
    //                  
    let wp = 0.003; let kw = osf_fade(f, wp * 2.0) * ${x13texcargo_on};
    let wv = sin(uv.x / wp * 3.14159) * sin(uv.y / wp * 3.14159);
    sl += vec2f(cos(uv.x / wp * 3.14159), cos(uv.y / wp * 3.14159)) * 0.07 * kw;
    c *= 1.0 + wv * 0.025 * kw;
    //                                                
    let ex = mk_vn(q * 3.0, 31u) * 0.65 + mk_vn(q * 9.0, 32u) * 0.35;
    c *= mix(vec3f(1.0), vec3f(0.95, 0.93, 0.88), mk_ss(0.35, 0.8, ex));
    let rv = osf_rv(q, f, 51u);
    r += rv * 0.16;
    let ep = max(0.0025, f);
    if (e.w > 0.0) {
      //                 
      let rq = vec2f(uv.x + uv.y, uv.x - uv.y) * 0.7071 / e.w; let qf = fract(rq) - 0.5; let qd = (0.5 - abs(qf)) * e.w;
      let kq = osf_fade(f, e.w); let m = min(qd.x, qd.y);
      let pf = -qf * 1.5 * kq * (0.8 + 0.4 * sq);
      sl += vec2f(pf.x + pf.y, pf.x - pf.y) * 0.7071;
      cav *= 1.0 - 0.3 * (1.0 - mk_ss(0.0, 0.014, m)) * kq;
      let thr = max(mk_line(qd.x, 0.0012, f) * mk_pulses(rq.y * e.w / 0.007, 0.6, f / 0.007), mk_line(qd.y, 0.0012, f) * mk_pulses(rq.x * e.w / 0.007, 0.6, f / 0.007));
      c *= 1.0 - 0.4 * thr;
      c *= 1.0 + (mk_h2(vec2i(floor(rq)), 19u) - 0.5) * 0.04 * kq;
      r += 0.08 * (1.0 - mk_ss(0.0, 0.02, m));
      //                                   
      let pk2 = sin((rq.x + rq.y) * 40.0 + mk_vn(q * 20.0, 5u) * 6.0) * (1.0 - mk_ss(0.0, 0.02, m)) * osf_fade(f, 0.012);
      sl += vec2f(pk2, -pk2) * 0.15;
    } else {
      //                                                                                        
      let ang = select(select(1.3, 0.25, vr == 0u), 1.57, vr == 2u) + (f32(sd) - 128.0) * 0.004;
      let dens = clamp(e.z * (0.22 + 0.4 * near + 0.25 * wear), 0.0, 1.0);
      let k1 = osf_fade(f, 0.08); let k2 = osf_fade(f, 0.03);
      let h0 = osf_fold(q, 0.13, ang, 1.6, dens, sd); let h1 = osf_fold(q + vec2f(ep, 0.0), 0.13, ang, 1.6, dens, sd); let h2 = osf_fold(q + vec2f(0.0, ep), 0.13, ang, 1.6, dens, sd);
      sl += vec2f(h1 - h0, h2 - h0) / ep * 0.0045 * k1;
      cav *= 1.0 - 0.08 * saturate(-h0) * k1;
      let g0 = osf_fold(q + 3.1, 0.055, ang + 0.9, 2.4, dens * 0.5, sd + 40u); let g1 = osf_fold(q + 3.1 + vec2f(ep, 0.0), 0.055, ang + 0.9, 2.4, dens * 0.5, sd + 40u); let g2 = osf_fold(q + 3.1 + vec2f(0.0, ep), 0.055, ang + 0.9, 2.4, dens * 0.5, sd + 40u);
      sl += vec2f(g1 - g0, g2 - g0) / ep * 0.002 * k2;
      cav *= 1.0 - 0.04 * saturate(-g0) * k2;
      r += 0.06 * saturate(-h0);
      //                          
      let pp = along / 0.028 * 6.2832 + mk_vn(vec2f(along * 12.0, d * 8.0) + seed, 61u) * 5.0;
      let pa2 = (1.0 - mk_ss(0.01, 0.045, d)) * mk_ss(0.4, 0.8, mk_vn(vec2f(along * 9.0, 1.0) + seed, 62u)) * osf_fade(f, 0.028);
      if (de.x < de.y) { sl.y += cos(pp) * 0.1 * pa2; } else { sl.x += cos(pp) * 0.1 * pa2; }
      if (sq > 0.01) {
        if (vr == 1u) {
          //                                                                                                        
          let ends = mk_ss(0.1, 0.9, abs(uv.x) / e.x); let low = mk_ss(-e.y, 0.0, uv.y);
          let amp = sq * (0.45 + 0.75 * ends) * (0.4 + 0.6 * low) * osf_fade(f, 0.07);
          let bq = q * vec2f(1.0, 0.55) + 5.3; let bd = 0.35 + 0.5 * ends;
          let b0 = osf_fold(bq, 0.07, 1.57, 0.7, bd, sd + 80u); let b1 = osf_fold(bq + vec2f(ep, 0.0), 0.07, 1.57, 0.7, bd, sd + 80u); let b2 = osf_fold(bq + vec2f(0.0, ep * 0.55), 0.07, 1.57, 0.7, bd, sd + 80u);
          sl += vec2f(b1 - b0, b2 - b0) / ep * 0.006 * amp;
          cav *= 1.0 - 0.14 * saturate(-b0 * amp);
        } else if (vr == 2u) {
          let amp = sq * osf_fade(f, 0.06);
          let bq = q * vec2f(0.55, 1.0) + 2.1;
          let b0 = osf_fold(bq, 0.06, 0.0, 0.6, 0.7, sd + 80u); let b1 = osf_fold(bq + vec2f(ep * 0.55, 0.0), 0.06, 0.0, 0.6, 0.7, sd + 80u); let b2 = osf_fold(bq + vec2f(0.0, ep), 0.06, 0.0, 0.6, 0.7, sd + 80u);
          sl += vec2f(b1 - b0, b2 - b0) / ep * 0.004 * amp;
          cav *= 1.0 - 0.12 * saturate(-b0 * amp);
        } else if (vr == 0u) {
          //                                                                 
          //                                                                 
          let open = 1.0;
          for (var k = 0; k < 2; k++) {
            let gc = select(vec2f(-0.15, 0.01), vec2f(0.175, -0.05), k == 1); let dv = uv - gc; let rr = length(dv); let an = atan2(dv.y, dv.x);
            let ph = an * 9.0 + mk_vn(vec2f(an * 2.0, rr * 5.0) + f32(k) * 7.0, 8u) * 4.0;
            let amp = sq * open * mk_ss(0.05, 0.11, rr) * (1.0 - mk_ss(0.16, 0.32, rr)) * mk_ss(0.3, 0.65, mk_vn(vec2f(an * 1.6, f32(k) * 5.0), 9u)) * osf_fade(f, 0.04);
            sl += normalize(vec2f(-dv.y, dv.x) + 1e-5) * cos(ph) * 0.4 * amp;
            cav *= 1.0 - 0.14 * saturate(amp) * (0.5 - 0.5 * sin(ph));
            //                                    
            cav *= 1.0 - 0.28 * saturate(sq * 1.4) * (1.0 - mk_ss(0.05, 0.3, length(dv * vec2f(0.85, 0.9))));
          }
        }
      }
    }
    //                                           
    let bind = mk_step(0.022 - d, f);
    c = mix(c, c * vec3f(0.9, 0.89, 0.86), bind);
    r = mix(r, 0.62 + rv * 0.1, bind);
    let st = max(mk_line(d - 0.028, 0.0011, f), mk_line(d - 0.016, 0.0011, f)) * mk_pulses(along / 0.007, 0.65, f / 0.007);
    c *= 1.0 - 0.4 * st * ${x13texcargo_on};
    cav *= 1.0 - 0.12 * (1.0 - mk_ss(0.0, 0.012, abs(d - 0.023)));
    let groove = (1.0 - saturate(abs(d - 0.023) / 0.005)) * sign(d - 0.023) * 0.5 * osf_fade(f, 0.02);
    if (de.x < de.y) { sl.x += groove * sign(uv.x); } else { sl.y += groove * sign(uv.y); }
    //                                                         
    let dep = mk_ss(0.55, 0.85, mk_vn(q * 7.0, 41u) * 0.6 + mk_vn(q * 25.0, 43u) * 0.4) * (0.35 + 0.65 * near);
    c *= mix(vec3f(1.0), vec3f(0.9, 0.89, 0.86), dep * 0.35);
    //                                                                                                    
    let rp = select(uv, uv.yx, vr == 2u || vr == 0u);
    let rub = osf_rub(rp + seed, 71u);
    let wm = saturate(wear * 1.2 - 0.35 * (1.0 - rub) - 0.15 * mk_vn(q * 14.0, 72u));
    c *= mix(vec3f(1.0), vec3f(0.84, 0.82, 0.79), wm * 0.5 * (0.4 + 0.6 * ${x13texcargo_on}));
    r -= 0.2 * wm;
    //                                                            
    let sc = osf_fold(rp + 9.0, 0.06, 0.1, 0.7, 0.3 * wear, 91u);
    c *= 1.0 - 0.07 * saturate(-sc * 1.5) * saturate(wear * 2.0) * osf_fade(f, 0.01);
    s.sheen = 0.45 - 0.2 * wm; s.f0 = 0.035;
  } else if (kind == ${STRAP}u) {
    //                                                                                           
    let wear = select(saturate(i.edge), 0.0, i.edge > 50.0);
    let hw = max(e.x, 0.005); let y = uv.x; let a = uv.y; let ed = abs(y) / hw;
    let rib = 0.004; let kr = osf_fade(f, rib * 1.5) * ${x13texcargo_on};
    let ph = (a + abs(y) * 0.7) / rib * 6.2832;
    sl.y += cos(ph) * 0.22 * kr; c *= 1.0 + sin(ph) * 0.08 * kr;
    let ln = mk_pulses(y / 0.005, 0.5, f / 0.005); c *= 0.94 + 0.12 * ln;
    c *= 1.0 + (mk_vn(vec2f(a * 6.0, y * 40.0), 9u) - 0.5) * 0.16;
    sl.x -= sign(y) * mk_ss(0.7, 1.0, ed) * 0.5;
    c *= 1.0 - 0.22 * mk_ss(0.84, 1.0, ed);
    let st = mk_line(ed - 0.74, 0.05, f / hw) * mk_pulses(a / 0.008, 0.6, f / 0.008);
    c = mix(c, c * 0.55 + 0.1, st * 0.7 * ${x13texcargo_on});
    if (e.y > 0.0) {
      let tq = vec2f((fract(a / e.y + 0.5) - 0.5) * e.y / hw, y / hw);
      let bx = mk_rect(tq, vec2f(1.1, 0.6));
      let xx = min(abs(tq.x * 0.545 - tq.y), abs(tq.x * 0.545 + tq.y)) + step(0.0, bx);
      c = mix(c, c * 0.55 + 0.12, max(mk_line(bx, 0.06, f / hw), mk_line(xx, 0.06, f / hw)) * 0.75 * ${x13texcargo_on});
    }
    r += osf_rv(vec2f(a, y) + seed, f, 81u) * 0.18;
    let fz = mk_vn(vec2f(a * 60.0, y * 200.0), 83u);
    let wm = saturate(wear * 1.4 - 0.4 * fz);
    c *= mix(vec3f(1.0), vec3f(0.62, 0.58, 0.54), wm * 0.8);
    //                                
    c = mix(c, c * 1.35 + 0.05, mk_ss(0.6, 0.95, ed) * wear * mk_ss(0.4, 0.7, fz) * 0.6);
    r -= 0.18 * wm;
    s.sheen = 0.3; s.aniso = 0.2; s.anisoDir = B;
  } else if (kind == ${WEB}u || kind == ${LINE}u) {
    //                                                      
    let hw = max(e.x, 0.005); let y = uv.x; let uv = vec2f(i.uv.y, i.uv.x / hw);
    let rib = 0.0025; let kr = osf_fade(f, rib * 1.5) * ${x13texcargo_on};
    let tw = sin((uv.x + abs(y) * 0.8) / rib * 6.2832);
    sl.x += cos((uv.x + abs(y) * 0.8) / rib * 6.2832) * 0.18 * kr;
    c *= 1.0 + tw * 0.07 * kr;
    let ln = mk_pulses(y / 0.004, 0.5, f / 0.004);
    c *= 0.95 + 0.1 * ln;
    c *= 1.0 + (mk_vn(vec2f(uv.x * 8.0, uv.y), 9u) - 0.5) * 0.14;
    //             
    let ed = abs(uv.y);
    sl.y -= sign(uv.y) * mk_ss(0.7, 1.0, ed) * 0.5;
    c *= 1.0 - 0.25 * mk_ss(0.82, 1.0, ed);
    if (kind == ${WEB}u) {
      //                                                
      let st = mk_line(ed - 0.72, 0.05, f / hw) * mk_pulses(uv.x / 0.007, 0.6, f / 0.007);
      c = mix(c, c * 0.6 + 0.12, st * 0.6 * ${x13texcargo_on});
      if (e.y > 0.0) {
        let tq = vec2f((fract(uv.x / e.y + 0.5) - 0.5) * e.y / hw, uv.y);
        let bx = mk_rect(tq, vec2f(0.9, 0.6));
        let xx = min(abs(tq.x * 0.667 - tq.y), abs(tq.x * 0.667 + tq.y)) + step(0.0, bx);
        let tk = max(mk_line(bx, 0.05, f / hw), mk_line(xx, 0.05, f / hw));
        c = mix(c, c * 0.6 + 0.15, tk * 0.7 * ${x13texcargo_on});
      }
    } else {
      //                                
      let tr = mk_line(ed - 0.45, 0.1, f / hw);
      if (vr == 3u) { c = mix(c, c * 0.55, mk_line(ed - 0.6, 0.1, f / hw) * 0.7); } else if (vr == 2u) { c = mix(c, vec3f(0.1, 0.07, 0.03), mk_line(ed - 0.8, 0.08, f / hw) * 0.8); } else { c = mix(c, select(vec3f(0.7, 0.12, 0.05), vec3f(0.85, 0.83, 0.78), vr == 1u), tr * 0.85); }
      let mk = mk_line((fract(uv.x / 0.5) - 0.5) * 0.5, 0.012, f);
      c = mix(c, vec3f(0.05), mk * 0.8 * e.y);
    }
    s.sheen = 0.25; s.aniso = 0.2; sl = sl.yx;
    if (kind == 5u) { c = x13hard_tether(c, i.uv, e, f); }
  } else if (kind == ${LABEL}u) {
    //                                      
    let m = uv * e.xy; let fm = f / e.y;
    let bd = min(min(m.x, e.x - m.x), min(m.y, e.y - m.y));
    c = vec3f(0.86, 0.86, 0.83);
    let ink = vec3f(0.03, 0.03, 0.035);
    if (vr == 0u) {
      //                                                                    
      let band = mk_step(uv.y - 0.78, fm);
      c = mix(c, pk.rgb, band);
      let num = osf_text(pa, (uv - vec2f(0.06, 0.36)) / vec2f(0.5, 0.36), fm * 2.5);
      c = mix(c, ink, num);
      let bq = (uv - vec2f(0.06, 0.08)) / vec2f(0.55, 0.22);
      if (all(bq > vec2f(0.0)) && all(bq < vec2f(1.0))) {
        let cell = bq.x * 40.0; let bar = step(0.45, mk_h2(vec2i(i32(cell), 3), pa));
        c = mix(c, ink, mix(bar, 0.5, mk_ss(0.5, 1.5, f / e.x * 40.0)));
      }
      let lq = (uv - vec2f(0.64, 0.1)) / vec2f(0.3, 0.6);
      if (all(lq > vec2f(0.0)) && all(lq < vec2f(1.0))) {
        let row = floor(lq.y * 7.0); let ln = 0.5 + 0.5 * mk_h2(vec2i(i32(row), 7), pa);
        c = mix(c, ink, mk_pulses(lq.y * 7.0, 0.45, fm * 12.0) * step(lq.x, ln) * 0.75);
      }
      let tq = (uv - vec2f(0.08, 0.84)) / vec2f(0.6, 0.1);
      if (all(tq > vec2f(0.0)) && all(tq < vec2f(1.0))) { c = mix(c, vec3f(0.9), mk_pulses(tq.x * 9.0, 0.7, f / e.x * 15.0) * 0.8); }
    } else if (vr == 1u) {
      //            
      c = pk.rgb;
      let num = osf_text(pa, (uv - vec2f(0.1, 0.25)) / vec2f(0.8, 0.5), fm * 2.0);
      c = mix(c, ink, num);
      c = mix(c, ink, mk_line(bd - 0.006, 0.0015, f));
    } else {
      //                                    
      let num = osf_text(pa, (uv - vec2f(0.05, 0.1)) / vec2f(0.9, 0.8), fm * 1.2);
      c = mix(pk.rgb, ink, num * 0.85);
    }
    if (vr != 2u) {
      c *= 1.0 - 0.3 * mk_step(0.003 - bd, f);
      r = 0.38; s.sheen = 0.0; s.f0 = 0.04; s.coat = 0.3; s.coatRough = 0.25;
      sl = (vec2f(mk_vn(m * 30.0, 2u), mk_vn(m * 30.0 + 5.0, 3u)) - 0.5) * 0.12;
    }
  } else if (kind == ${PLATE}u) {
    //                                                           
    metal = 1.0; s.sheen = 0.0; s.f0 = 0.04;
    let br = mk_vn(vec2f(uv.x * 8.0, uv.y * 900.0), 6u) + mk_vn(vec2f(uv.x * 3.0, uv.y * 200.0), 7u);
    r = r * (0.8 + 0.25 * br); c *= 0.94 + 0.06 * br;
    let g = abs(fract(uv / 0.06) - 0.5) * 0.06; let ln = mk_line(g.x - 0.03, 0.0012, f) * osf_fade(f, 0.02);
    c *= 1.0 - 0.4 * ln; cav *= 1.0 - 0.4 * ln;
  } else if (kind == ${METAL}u) {
    metal = 1.0; s.sheen = 0.0; s.f0 = 0.04;
    let n = mk_vn(i.pos.xy * 300.0 + i.pos.z * 170.0, 4u);
    r = r * (0.85 + 0.3 * n);
  } else if (kind == ${ZIP}u) {
    //                       
    let ed = abs(uv.y);
    let teeth = mk_step(0.32 - ed, f / 0.015);
    let tp = mk_pulses(uv.x / 0.006 + select(0.0, 0.5, uv.y > 0.0), 0.6, f / 0.006);
    c = mix(c, mix(vec3f(0.08), vec3f(0.55, 0.55, 0.56), tp), teeth);
    metal = teeth * tp * 0.9; r = mix(r, 0.35, teeth);
    sl.x += (tp - 0.5) * teeth * 0.6;
    c *= 1.0 - 0.4 * mk_line(ed - 0.7, 0.06, f / 0.015) * mk_pulses(uv.x / 0.006, 0.6, f / 0.006);
    s.sheen = 0.3 * (1.0 - teeth);
  } else if (kind == ${VELCRO}u) {
    let n = mk_vn(uv * 400.0, 3u); let k = osf_fade(f, 0.006);
    c *= 1.0 + (n - 0.5) * 0.3 * k;
    sl = (vec2f(n, mk_vn(uv * 400.0, 8u)) - 0.5) * 0.6 * k;
    s.sheen = 0.8; r = 0.95;
  } else {
    let n = mk_vn(i.pos.xy * 60.0 + i.pos.zx * 40.0, 4u);
    c *= 0.94 + 0.12 * n; s.sheen = e.x;
  }
  ${x13cargo_call}
  s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(r, 0.15, 1.0); s.metal = metal; s.cavity = cav;
  s.n = normalize(i.ng - T * sl.x - B * sl.y);
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  var o: MkOut; o.s = s; o.emit = vec3f(0.0); o.occl = cav * i.ao; o.selfShadow = 0.0; o.selfShadow = max(o.selfShadow, x13cargo_sh); ${x13texcargo_call}
  return o;
}
`;
const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
const wrap = (src) =>
  src.includes(KEY) && !src.includes('osf_next')
    ? src.replace(
        KEY,
        `${KEY}
  if ((x.user.x >> 24u) == ${GATE}u && !ofm_special(x)) { return osf_eval(i, V, x); }
  return osf_next(i, V, x);
}
fn osf_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
      )
    : src;
/*                                                                                       */
export async function installFabric() {
  if (!globalThis.__forgeSurf?.hook) {
    try {
      (await import('../../adopted/fresh/geo-surf.js')).installSurfaces();
    } catch (e) {
      /*              */
    }
  }
  const FS = globalThis.__forgeSurf;
  if (!FS || !FS.hook) return (live = false);
  live = true;
  if (FS.osoft) return true;
  const desc = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  const get = desc?.get ? () => desc.get.call(FS) : null;
  let cur = FS.wgsl;
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = get ? get() : cur;
      return w.includes('fn osf_eval') ? w : w + CODE;
    },
    set: (v) => {
      cur = v.replace(CODE, '');
    },
  });
  const h = FS.hook;
  FS.hook = (src) => wrap(h.call(FS, src));
  FS.osoft = true;
  return true;
}
