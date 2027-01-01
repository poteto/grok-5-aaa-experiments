import { HULL, STATIONS, TILE } from './profile.js';
import { X13ROOMS } from './x13rooms-surf.js';
import { X13HARD_WGSL } from './x13hard-wear.js';
import { x13texhardShip, x13texhardShipCall } from './x13texhard-ship.js';
export const PLAIN = 0,
  STEEL = 1,
  TILES = 2,
  CLOTH = 3,
  FOIL = 4,
  BELL = 5,
  PIPE = 6,
  GLOW = 7,
  GLASS = 8,
  GRILLE = 9,
  PANEL = 10,
  SCREEN = 11,
  CARBON = 12,
  SHEET = 13,
  HARD = 14,
  DIAL = 15;
const GATE = 23;
const b8 = (v, n) => Math.round(Math.min(1, Math.max(0, v)) * n);
const NATIVE = [
  'paint-white',
  'paint-grey',
  'paint-safety',
  'paint-black',
  'mli-cloth',
  'mli-gold',
  'mli-silver',
  'anodised',
  'anodised-gold',
  'brushed',
  'steel',
  'furnace-alloy',
  'slag',
  'carbon',
  'radiator',
  'solar',
];

export const SF = (k, c, r = 0.55, m = 0, o = {}) => ({
  k,
  c: typeof c === 'number' ? [c, c, c] : c,
  r,
  m,
  p: o.p ?? 0,
  q: o.q ?? 0,
  v: o.v ?? 0.05,
  w: o.w ?? 0.3,
  mode: o.mode ?? 0,
  fill: o.fill ?? 0,
  fin: o.fin ?? (m > 0.5 ? 10 : 1),
});

let SATIN = 1;
export const useSatin = (v) => {
  SATIN = v;
};
export const satinNow = () => SATIN;
/*                                                                                                   */
export const satinRough = (r, s = SATIN) => {
  const d = Math.max(r - 0.28, 0),
    a = Math.max(r, 0.5 + d * 0.4),
    b = Math.max(r, 0.68 + d * 0.25);
  return s <= 1 ? r + (a - r) * Math.max(s, 0) : a + (b - a) * Math.min(s - 1, 1);
};
export const pack = (f) => ({
  user: [
    ((GATE << 24) | f.k | (b8(f.m, 63) << 4) | (b8(f.w, 63) << 10) | (b8(f.v * 4, 63) << 16) | ((f.mode & 3) << 22)) >>>
      0,
    (b8(f.c[0], 255) | (b8(f.c[1], 255) << 8) | (b8(f.c[2], 255) << 16) | (b8(f.r, 255) << 24)) >>> 0,
  ],
  extra: [f.p, f.q, 4 + SATIN, f.fill],
});
export const nativeOf = (f) => ({ finish: NATIVE[f.fin], finishId: f.fin });
const fl = (v) => (+v).toFixed(4);
const CODE = /* wgsl */ `
fn ssh_rep(v: f32, p: f32) -> f32 { return (fract(v / p + 0.5) - 0.5) * p; }
fn ssh_fade(f: f32, p: f32) -> f32 { return 1.0 - mk_ss(0.15, 0.5, f / p); }
//                                                                                                
fn ssh_hex(p: vec2f) -> vec4f {
  let s = vec2f(1.0, 1.7320508);
  let a = floor(p / s) + 0.5; let b = floor((p - s * 0.5) / s) + 0.5;
  let ha = p - a * s; let hb = p - (b + 0.5) * s;
  if (dot(ha, ha) < dot(hb, hb)) { return vec4f(ha, a * 2.0); }
  return vec4f(hb, b * 2.0 + 1.0);
}
fn ssh_hexd(h: vec2f) -> f32 { let q = abs(h); return max(dot(q, vec2f(0.5, 0.8660254)), q.x); }

//                                                             
fn ssh_scr(p: vec2f, cell: vec2f, dens: f32, w: f32, f: f32, sd: u32) -> f32 {
  let g = p / cell; let id = vec2i(floor(g)); let h = mk_h2v(id, sd); let h2 = mk_h2v(id, sd + 7u);
  if (h.x > dens) { return 0.0; }
  let l = (fract(g) - 0.5) * cell;
  let a = (h.y - 0.5) * 0.5; let d = vec2f(cos(a), sin(a));
  let o = l - (h2 - 0.5) * cell * 0.3;
  let t = dot(o, d); let n = dot(o, vec2f(-d.y, d.x));
  let hl = cell.x * (0.12 + 0.2 * h2.x);
  let taper = saturate(1.0 - abs(t) / hl);
  return mk_line(n, w * taper, f) * step(0.001, taper) * ssh_fade(f, w * 12.0);
}
//                                                                                                    
fn ssh_satin(r: f32, s: f32) -> f32 {
  let d = max(r - 0.28, 0.0); let a = max(r, 0.5 + d * 0.4); let b = max(r, 0.68 + d * 0.25);
  return select(mix(a, b, min(s - 1.0, 1.0)), mix(r, a, max(s, 0.0)), s <= 1.0);
}
//                                                                                           
fn ssh_tone(c: vec3f, sat: f32) -> vec3f {
  let k = 1.0 - 0.1 * min(sat, 1.0) - 0.14 * max(sat - 1.0, 0.0);
  return c * mix(1.0, k, mk_ss(0.15, 0.5, max(c.r, max(c.g, c.b))));
}
//                                                                                                        
fn ssh_aniso(a: f32, sat: f32) -> f32 {
  let b = a * (1.0 - 0.5 * min(sat, 1.0));
  return select(b, max(b, 0.22), a > 0.2);
}
// Plain finishes on dense close-up geometry take a short way out ahead of the long chain of kinds in ssh_eval.
//                                      
${X13HARD_WGSL}
${X13ROOMS}
${x13texhardShip}
fn ssh_dense(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let u = x.user.x; let pk = unpack4x8unorm(x.user.y);
  let met = f32((u >> 4u) & 63u) / 63.0; let wear = f32((u >> 10u) & 63u) / 63.0; let vary = f32((u >> 16u) & 63u) / 252.0;
  let dcav = saturate((i.edge - 2.0) / 8.0);
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 3e-4, 20.0);
  var gx = i.duvx; var gy = i.duvy;
  let lim = max(min(length(gx), length(gy)), 1e-5) * 12.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  let q = i.uv + vec2f(18.5, 27.115);
  let isM = met > 0.5;
  let sat = clamp(x.extra.z - 4.0, 0.0, 2.0) * mk_ss(0.25, 0.5, met);
  let sat1 = min(sat, 1.0);
  let rs = ssh_satin(pk.a, sat);
  var r = rs + 0.435 * vary;
  let M = textureSampleGrad(mk_tU, mk_s, q / 6.0, 1, gx / 6.0, gy / 6.0) - 0.5;
  let li = select(0, 9, isM);
  let ts = mk_fin[li].a.x;
  let tb = textureSampleGrad(mk_tB, mk_s, q / ts, li, gx / ts, gy / ts);
  let sl = tb.xy * mk_fin[li].d.w * 0.12;
  r += ((tb.z - mk_fin[li].e.y) * 0.4 + M.x * 0.08) * 0.3 * (1.0 - 0.4 * sat1);
  var c = pk.rgb * (1.0 + M.y * select(0.06, 0.1, isM));
  c *= mix(1.0, 0.8, saturate((1.0 - i.ao) * 1.2) * (0.4 + wear));
  c *= 1.0 - 0.55 * dcav * dcav - 0.12 * dcav;
  r += 0.12 * dcav; if (sat > 0.0) { r = max(r, rs - 0.04); c = ssh_tone(c, sat); }
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  let cr = cross(i.ng, T);
  let B = cr * select(1.0, -1.0, dot(cr, i.btan) < 0.0);
  var s = mk_default_surf(i.ng); s.anisoDir = T; s.f0 = 0.04;
  s.aniso = select(0.0, ssh_aniso(0.3, sat), isM);
  s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(max(r, mix(0.08, 0.3, mk_ss(0.02, 0.3, f))), 0.05, 1.0);
  s.metal = met; s.cavity = 1.0 - 0.5 * dcav;
  s.n = normalize(i.ng - T * sl.x - B * sl.y);
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  var o = ofm_out(i, x, s);
  o.selfShadow = 0.75 * dcav * dcav;
  o = x13hard_ship(o, i, x, f, dcav);${x13texhardShipCall}
  if (x.extra.w > 0.0) {
    let shade = 0.65 + 0.35 * dot(s.n, normalize(vec3f(0.6, 0.5, 0.6)));
    o.emit += s.albedo * vec3f(1.0, 0.93, 0.84) * x.extra.w * shade * i.ao * s.cavity * mix(1.0, 0.5, s.metal);
  }
  return o;
}
fn ssh_eval(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
  let u = x.user.x; let kind = u & 15u; let pk = unpack4x8unorm(x.user.y);
  var c = pk.rgb; var r = pk.a; var met = f32((u >> 4u) & 63u) / 63.0;
  let wear = f32((u >> 10u) & 63u) / 63.0; let vary = f32((u >> 16u) & 63u) / 252.0; let mode = (u >> 22u) & 3u;
  let pitch = x.extra.x; let spare = x.extra.y; let fill = x.extra.w;
  //                                                                                   
  let dense = i.edge > 1.5 && i.edge < 10.5;
  let dcav = select(0.0, saturate((i.edge - 2.0) / 8.0), dense);
  //                                                                                                         
  let lit = i.edge > 199.5 && i.edge < 208.5;
  let lsh = select(0.0, saturate((i.edge - 200.0) / 8.0), lit);
  let painted = select(1.0, 0.0, lit);
  let es = select(fract(i.edge), 0.5, dense || lit); let es2 = fract(es * 7.13 + 0.37);
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 8.0), 3e-4, 20.0);
  var gx = i.duvx; var gy = i.duvy;
  let lim = max(min(length(gx), length(gy)), 1e-5) * 12.0;
  if (length(gx) > lim) { gx *= lim / length(gx); } if (length(gy) > lim) { gy *= lim / length(gy); }
  let fp = max(vec2f(f * 0.6), abs(gx) + abs(gy));
  let T = normalize(i.tangent - i.ng * dot(i.tangent, i.ng) + 1e-7);
  let B = cross(i.ng, T) * select(1.0, -1.0, dot(cross(i.ng, T), i.btan) < 0.0);
  let uv = i.uv;
  let q = uv + vec2f(es * 37.0, es2 * 29.0);
  var s = mk_default_surf(i.ng); s.anisoDir = T; s.f0 = 0.04;
  var sl = vec2f(0.0); var cav = 1.0; var glow = vec3f(0.0);
  let ms = 6.0;
  let M = textureSampleGrad(mk_tU, mk_s, q / ms, 1, gx / ms, gy / ms) - 0.5;
  c *= 1.0 + (es - 0.5) * 2.0 * vary; r += (es2 - 0.5) * vary;
  let isM = met > 0.5;
  //                                       
  let sat = select(clamp(x.extra.z - 4.0, 0.0, 2.0) * mk_ss(0.25, 0.5, met), 0.0, kind == ${STEEL}u || kind == ${SHEET}u || kind == ${BELL}u);
  let sat1 = min(sat, 1.0);
  let r0 = r;
  r += ssh_satin(pk.a, sat) - pk.a;

  if (kind == ${SHEET}u && mode == 2u) {
    //                                                                                         
    let id = vec2i(i32(floor(uv.x / pitch)), 1);
    let d1 = ssh_rep(uv.x, pitch);
    let hv = mk_h2v(id, 13u);
    let wv = textureSampleGrad(mk_tU, mk_s, (uv + hv * 7.0) / 3.0, 1, gx / 3.0, gy / 3.0) - 0.5;
    sl = (hv - 0.5) * 0.015 + wv.zw * 0.03;
    c *= 1.0 + (hv.x - 0.5) * 0.05; r += (hv.y - 0.5) * 0.05;
    let bead = mk_line(d1, 0.005, f) * step(pitch * 0.5, uv.x);
    c *= 1.0 - 0.22 * bead; r += 0.06 * bead;
    s.aniso = 0.3;
  } else if (kind == ${SHEET}u && mode == 1u) {
    //                                                                                                      
    //                                                            
    let pp = pitch; let dir = vec2f(0.7071, 0.7071);
    let dg = dot(uv, dir); let ac = dot(uv, vec2f(0.7071, -0.7071));
    let row = floor(dg / pp);
    let stag = mk_h2(vec2i(i32(row), 5), 3u) * 1.7;
    let id = vec2i(i32(row), i32(floor((ac + stag) / 1.7)) + i32(floor(uv.y / spare)) * 17);
    let hv = mk_h2v(id, 13u);
    let d1 = ssh_rep(dg, pp); let d2 = ssh_rep(ac + stag, 1.7); let d3 = ssh_rep(uv.y, spare);
    let wd = min(abs(d1), min(abs(d2), abs(d3)));
    let wv = textureSampleGrad(mk_tU, mk_s, (uv + hv * 7.0) / 3.0, 1, gx / 3.0, gy / 3.0) - 0.5;
    let g1 = fract(dg / pp) - 0.5;
    sl = (hv - 0.5) * 0.02 + wv.zw * 0.035 + dir * g1 * 0.03;
    c *= 1.0 + (hv.x - 0.5) * 0.05; r += (hv.y - 0.5) * 0.05;
    let bead = max(mk_line(d1, 0.006, f), max(mk_line(d2, 0.005, f) * 0.7, mk_line(d3, 0.007, f)));
    let haz = exp(-wd / 0.015);
    c *= mix(vec3f(1.0), mk_temper(saturate(0.6 - wd / 0.04)), haz * 0.4);
    c *= 1.0 - 0.55 * bead; r = mix(r, 0.4, haz * 0.4);
    //                                    
    let sp = length(vec2f(abs(d1) - 0.06, ssh_rep(ac, 0.12)));
    c *= 1.0 - 0.3 * mk_step(0.012 - sp, f) * ssh_fade(f, 0.06);
    s.aniso = 0.3;
  } else if (kind == ${STEEL}u || kind == ${SHEET}u) {
    //                                                                   
    let hull = kind == ${STEEL}u;
    let ring = ${fl(HULL.ring)};
    let ax = i.pos.x;
    let along = select(uv.y, ax - ${fl(HULL.x0)}, hull);
    let rp = select(ring, 3.4, hull && ax > ${fl(HULL.noseX)});
    let al = select(along, ax - ${fl(HULL.noseX)}, hull && ax > ${fl(HULL.noseX)});
    let ri = floor(al / rp); let rv = al - ri * rp;
    let rh = mk_h2v(vec2i(i32(ri), 3), 11u);
    //                                          
    let circ = ${fl(2 * Math.PI * HULL.r)};
    let lu = uv.x + rh.x * circ;
    let seg = circ / select(2.0, 12.0, ax > ${fl(HULL.noseX)});
    let ld = ssh_rep(lu, seg);
    let rd = ssh_rep(al, rp);
    let wd = min(abs(rd), abs(ld));
    let big = textureSampleGrad(mk_tU, mk_s, uv / 17.0, 1, gx / 17.0, gy / 17.0) - 0.5;
    //                                                                  
    let wv = textureSampleGrad(mk_tU, mk_s, (uv + rh * 9.0) * vec2f(0.7, 1.3) / 5.0, 1, gx / 5.0, gy / 5.0) - 0.5;
    let wv2 = textureSampleGrad(mk_tU, mk_s, (uv + rh * 5.0) * vec2f(1.0, 2.2) / 1.7, 1, gx / 1.7, gy / 1.7) - 0.5;
    let ph = rv / rp - 0.5;
    sl = wv.zw * 0.05 + wv2.zw * 0.018 + vec2f(0.0, -ph * 0.03 * (0.4 + rh.y));
    sl += (rh - 0.5) * 0.012;
    //             
    sl.y += sign(rd) * exp(-abs(rd) / 0.08) * 0.05;
    //                              
    let st = vec2f(0.08, 1.0); let gs = 3.0;
    let gr = textureSampleGrad(mk_tB, mk_s, q * st / gs, 9, gx * st / gs, gy * st / gs);
    sl += gr.xy * mk_fin[9].d.w * 0.12;
    r += (rh.y - 0.5) * 0.06 + big.x * 0.08 + (gr.z - mk_fin[9].e.y) * 0.3;
    c *= 1.0 + (rh.x - 0.5) * 0.06 + big.y * 0.05;
    s.aniso = 0.35;
    //                        
    let bead = max(mk_line(rd, 0.006, fp.y), mk_line(ld, 0.006, fp.x));
    let haz = exp(-wd / 0.035);
    c *= mix(vec3f(1.0), mk_temper(saturate(0.75 - wd / 0.06 + M.x * 0.3)), haz * 0.8);
    c *= 1.0 - 0.45 * bead; r = mix(r, 0.45, max(bead, haz * 0.5));
    if (hull) {
      //                                                                  
      let strung = max(1.0 - mk_ss(${fl(STATIONS.skirt[1] - 0.1)}, ${fl(STATIONS.skirt[1] + 0.1)}, ax), mk_ss(${fl(STATIONS.equipment[0])}, ${fl(STATIONS.equipment[0] + 0.2)}, ax) * (1.0 - mk_ss(12.0, 12.4, ax)));
      let sd = vec2f(ssh_rep(uv.x, 0.3), ssh_rep(rv, 0.15));
      let k = ssh_fade(f, 0.08);
      let spot = mk_step(0.012 - length(sd), f) * strung * k;
      c = mix(c, c * mk_temper(0.4), spot * 0.7);
      sl.x += ssh_rep(uv.x, 0.3) / 0.15 * 0.012 * strung * ssh_fade(f, 0.3);
      //                                                     
      let th = abs(atan2(i.pos.z, i.pos.y)) * 57.2958;
      let edge = (mix(${fl(TILE.from)}, ${fl(TILE.site)}, mk_ss(${fl(TILE.siteX0)}, ${fl(TILE.siteX1)}, ax)) - th) * 0.0785;
      let streak = textureSampleGrad(mk_tU, mk_s, uv * vec2f(1.5, 0.12) / 4.0, 1, gx / 4.0, gy / 4.0).x;
      let scorch = saturate((1.0 - smoothstep(0.0, 1.6, edge + (streak - 0.5) * 1.5)) * spare);
      c *= mix(vec3f(1.0), mk_temper(scorch * 0.55), scorch * 0.7);
      let soot = saturate((1.0 - smoothstep(0.0, 4.0, along + (streak - 0.5) * 3.0)) * spare);
      c *= 1.0 - 0.45 * soot; r += 0.15 * soot + 0.06 * scorch;
    }
  } else if (kind == ${TILES}u) {
    //                                                               
    let ts = select(0.25, pitch, pitch > 0.0);
    var p = uv;
    if (mode == 0u) {
      //                                                                   
      let rr = length(i.pos.yz);
      let band = floor(uv.y / 2.4);
      let k = clamp(rr / ${fl(HULL.r)}, 0.15, 1.0);
      let kb = select(1.0, clamp(floor(k * 8.0 + 0.5) / 8.0, 0.25, 1.0), i.pos.x > ${fl(HULL.noseX + 3)});
      p = vec2f((uv.x - ${fl(Math.PI * HULL.r)}) * kb + band * 0.0, uv.y);
    }
    if (mode == 1u) { p = p.yx; } //                                          
    let h = ssh_hex(p / ts);
    let id = vec2i(h.zw);
    let hv = mk_h2v(id, 5u); let hw = mk_h2v(id, 9u);
    let k = ssh_fade(f, ts * 0.6);
    let d = (0.5 - ssh_hexd(h.xy)) * ts;
    let gap = mk_line(d, 0.004, f);
    let big = textureSampleGrad(mk_tU, mk_s, uv / 13.0, 1, gx / 13.0, gy / 13.0) - 0.5;
    var tone = 1.0 + (hv.x - 0.5) * 0.28 + big.x * 0.2;
    if (hw.x > 0.985) { tone *= 1.4; }
    c *= mix(1.0 + big.x * 0.25, tone, k);
    r += (hv.y - 0.5) * 0.15 * k + big.y * 0.1;
    sl = (hw - 0.5) * 0.03 * k + M.zw * 0.02;
    let bev = (1.0 - smoothstep(0.0, 0.02, d)) * k;
    sl -= normalize(select(h.xy, h.yx, mode == 1u) + 1e-5) * bev * 0.5;
    c = mix(c, vec3f(0.07, 0.068, 0.065), gap * 0.35); cav = 1.0 - 0.4 * gap;
    //                
    let pp = h.xy * ts;
    let pd = min(length(pp - vec2f(0.0, 0.06)), min(length(pp - vec2f(0.052, -0.03)), length(pp - vec2f(-0.052, -0.03))));
    c *= 1.0 + 0.5 * mk_step(0.008 - pd, f) * ssh_fade(f, 0.03);
    s.f0 = 0.025;
  } else if (kind == ${CLOTH}u) {
    let cs = mk_fin[4].a.x * 1.5;
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 4, gx / cs, gy / cs);
    let cc = textureSampleGrad(mk_tC, mk_s, q / cs, 4, gx / cs, gy / cs);
    sl = cb.xy * mk_fin[4].d.w * 0.8 + M.zw * 0.15; cav = mix(1.0, cc.y, 0.7);
    s.sheen = 0.5; s.f0 = 0.03; c *= 1.0 + M.y * 0.08;
    if (pitch > 0.0) {
      let cu = uv / pitch; let g = fract(cu) - 0.5; let k = ssh_fade(f, pitch);
      sl -= g * 0.4 * k;
      let ce = (0.5 - abs(g)) * pitch;
      c *= 1.0 - 0.15 * max(mk_line(ce.x, 0.006, fp.x), mk_line(ce.y, 0.006, fp.y)) * k;
    }
  } else if (kind == ${FOIL}u) {
    let fli = select(5, 6, c.b > c.r * 0.8);
    let an = es * 3.0; let rot = mat2x2f(cos(an), sin(an), -sin(an), cos(an));
    let fs = mk_fin[fli].a.x * 1.5;
    let fb = textureSampleGrad(mk_tB, mk_s, rot * q / fs, fli, rot * gx / fs, rot * gy / fs);
    let fc = textureSampleGrad(mk_tC, mk_s, rot * q / fs, fli, rot * gx / fs, rot * gy / fs);
    sl = (transpose(rot) * fb.xy) * mk_fin[fli].d.w * 0.9;
    r = mix(r, fb.z + (r - r0), 0.35); cav = mix(1.0, fc.y, 0.5);
    sl *= 1.0 - 0.35 * sat1;
    sl *= 0.6 + 0.4 * painted;
  } else if (kind == ${BELL}u) {
    //                                                                               
    let pp = select(0.03, pitch, pitch > 0.0);
    let k = ssh_fade(fp.x, pp);
    let ph = fract(uv.x / pp) - 0.5;
    sl = vec2f(-ph * 1.2 * k, 0.0);
    c *= 1.0 - 0.3 * mk_pulses(uv.x / pp + 0.1, 0.2, fp.x / pp);
    let st = vec2f(3.0, 0.4);
    let gr = textureSampleGrad(mk_tU, mk_s, q * st / 2.0, 1, gx * st / 2.0, gy * st / 2.0) - 0.5;
    let t = saturate(uv.y);
    c *= mix(vec3f(1.0), mk_temper(saturate(0.9 - t * 0.9 + gr.x * 0.4)), spare);
    c *= 1.0 + gr.y * 0.3; r += gr.x * 0.15;
    if (mode == 1u) { c *= mix(0.35, 0.8, t); }
    s.aniso = 0.5; s.anisoDir = B;
  } else if (kind == ${PIPE}u) {
    let st = vec2f(1.0, 0.2); let ps = 1.0;
    let pb = textureSampleGrad(mk_tB, mk_s, q * st / ps, 9, gx * st / ps, gy * st / ps);
    sl = pb.xy * mk_fin[9].d.w * 0.3; r += (pb.z - mk_fin[9].e.y) * 0.4 + M.x * 0.08;
    s.aniso = select(0.0, 0.5, isM); s.anisoDir = B;
    if (pitch > 0.0 && !lit) { let k = ssh_fade(fp.y, pitch); sl.y += (fract(uv.y / pitch) - 0.5) * 1.4 * k; c *= 1.0 - 0.3 * mk_pulses(uv.y / pitch, 0.3, fp.y / pitch); }
    if (spare > 0.0) { c *= mk_temper(saturate(spare + M.x * 0.3)); }
  } else if (kind == ${GLOW}u) {
    glow = c * spare;
  } else if (kind == ${GLASS}u) {
    //                                                              
    s.rough = 0.05; s.coat = 1.0; s.coatRough = 0.04; s.f0 = 0.06;
    //                                                                                         
    let vt = vec2f(dot(V, T), dot(V, B)) / max(dot(V, i.ng), 0.3);
    let back = uv - vt * 0.8;
    let n1 = textureSampleLevel(mk_tU, mk_s, back / 3.0 + es * 5.0, 1, 2.0);
    var inner = 0.25 + 0.6 * n1.x * n1.x;
    inner *= 0.4 + 0.6 * smoothstep(-0.3, 0.25, uv.x);
    inner += 1.2 * exp(-abs(back.x - 0.12 - (es - 0.5) * 0.3) * 14.0) * smoothstep(0.5, 0.1, abs(back.y));
    inner *= 1.0 - 0.6 * step(fract(back.y / 0.9 + es), 0.25) * step(back.x, 0.0);
    inner *= 0.6 + 0.4 * smoothstep(0.0, 0.12, 0.3 - abs(uv.x));
    if (mode == 1u) { inner = 0.7 + 0.5 * n1.y; }
    glow = vec3f(1.0, 0.8, 0.6) * inner * spare * select(0.7 + 0.6 * es, 1.0, mode == 1u);
    c = vec3f(0.01); r = 0.06;
  } else if (kind == ${GRILLE}u) {
    let pp = select(0.02, pitch, pitch > 0.0);
    let k = ssh_fade(fp.y, pp);
    let open = mk_pulses(uv.y / pp, 0.45, fp.y / pp);
    sl.y = (fract(uv.y / pp) - 0.5) * 1.2 * k;
    c *= 1.0 - 0.75 * open; cav *= 1.0 - 0.5 * open;
  } else if (kind == ${PANEL}u && mode == 2u && lit) {
    //                                          
    c *= 1.0 + M.y * 0.015; r += M.x * 0.03;
  } else if (kind == ${PANEL}u && mode == 2u) {
    //                                                                                                      
    let pp = select(0.5, pitch, pitch > 0.0);
    let cell = vec2f(pp, select(pp * 0.7, spare, spare > 0.0));
    let cu = uv / cell; let hv = mk_h2v(vec2i(floor(cu)), 31u);
    let g = fract(cu) - 0.5;
    let e = (0.5 - abs(g)) * cell;
    let ed = min(e.x, e.y);
    let seam = max(mk_line(e.x, 0.0025, fp.x), mk_line(e.y, 0.0025, fp.y));
    let k = ssh_fade(f, 0.03);
    let bev = (1.0 - smoothstep(vec2f(0.0), vec2f(0.012), e)) * k;
    sl = -sign(g) * bev * 0.35 + (hv - 0.5) * 0.008;
    c *= (1.0 + (hv.x - 0.5) * 0.035) * (1.0 - 0.45 * seam) * (1.0 - 0.05 * (1.0 - smoothstep(0.0, 0.03, ed)));
    r += (hv.y - 0.5) * 0.04;
    cav *= 1.0 - 0.35 * seam;
    //                                            
    let n = max(1.0, round((cell.x - 0.06) / 0.3));
    let sp = (cell.x - 0.06) / n;
    let fx = ssh_rep(e.x - 0.03, sp);
    let fd = length(vec2f(fx, e.y - 0.03));
    let kf = ssh_fade(f, 0.02);
    c *= 1.0 - 0.3 * mk_step(0.006 - fd, f) * kf;
    c *= 1.0 - 0.25 * mk_line(fd - 0.006, 0.0012, f) * kf;
  } else if (kind == ${PANEL}u && mode == 3u) {
    //                                         
    c *= 1.0 + M.y * 0.015;
    r += M.x * 0.03;
  } else if (kind == ${PANEL}u) {
    //                                                
    let pp = select(0.5, pitch, pitch > 0.0);
    let cell = vec2f(pp, pp * 0.7);
    let cu = uv / cell; let hv = mk_h2v(vec2i(floor(cu)), 31u);
    let e = (0.5 - abs(fract(cu) - 0.5)) * cell;
    let ed = min(e.x, e.y);
    let seam = max(mk_line(e.x, 0.004, fp.x), mk_line(e.y, 0.004, fp.y));
    c *= (1.0 + (hv.x - 0.5) * 0.08) * (1.0 - 0.6 * seam) * (1.0 + M.y * 0.06);
    cav *= 1.0 - 0.4 * seam;
    sl = (hv - 0.5) * 0.03;
    let bd = length(e - vec2f(0.025));
    c *= 1.0 - 0.5 * mk_step(0.006 - bd, f);
    if (mode == 1u) { let g = fract(cu) - 0.5; sl -= g * 0.3; s.sheen = 0.4; }
  } else if (kind == ${SCREEN}u) {
    //                                   
    let row = floor(uv.y * 14.0); let col = floor(uv.x * 24.0);
    let hv = mk_h2(vec2i(i32(col / 3.0), i32(row)), u32(es * 100.0));
    let txt = step(0.45, hv) * mk_pulses(uv.y * 14.0, 0.5, f * 40.0) * step(uv.x, 0.6) * step(0.1, uv.y);
    let bar = step(0.68, uv.x) * step(uv.x, 0.92) * step(uv.y, 0.3 + 0.5 * mk_h2(vec2i(i32(uv.x * 16.0), 1), 7u)) * mk_pulses(uv.x * 16.0, 0.7, f * 40.0);
    let hdr = step(0.88, uv.y);
    glow = (c * 0.12 + mix(c, vec3f(1.0), 0.4) * (txt * 0.8 + hdr * 0.5) + vec3f(0.3, 1.0, 0.5) * bar * 0.7) * spare;
    c = vec3f(0.01); r = 0.15;
  } else if (kind == ${CARBON}u) {
    let cs = 0.6;
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 13, gx / cs, gy / cs);
    sl = cb.xy * mk_fin[13].d.w * 0.5; r += (cb.z - mk_fin[13].e.y) * 0.5;
    if (pitch > 0.0) { let w = sin((uv.x + uv.y) / pitch * 6.283) * sin((uv.x - uv.y) / pitch * 6.283); c *= 1.0 + 0.25 * w * ssh_fade(f, pitch); }
    s.coat = 0.4; s.coatRough = 0.25;
  } else if (kind == ${HARD}u && mode == 0u) {
    //                                                                                                          
    let li = 9; let ts = mk_fin[li].a.x * 0.6;
    let tb = textureSampleGrad(mk_tB, mk_s, q / ts, li, gx / ts, gy / ts);
    let mid = textureSampleGrad(mk_tU, mk_s, q / 0.7, 1, gx / 0.7, gy / 0.7) - 0.5;
    let fine = textureSampleGrad(mk_tU, mk_s, q / 0.11, 1, gx / 0.11, gy / 0.11) - 0.5;
    sl = tb.xy * mk_fin[li].d.w * 0.12;
    r += ((tb.z - mk_fin[li].e.y) * 0.3 + mid.x * 0.1 + fine.y * 0.06) * (1.0 - 0.4 * sat1);
    c *= 1.0 + mid.y * 0.07 + fine.x * 0.04;
    //                                                   
    let pp = select(0.03, pitch, pitch > 0.0);
    let row = floor(q.y / pp); let ry = (fract(q.y / pp) - 0.5) * pp;
    let arc = q.x + ry * ry / (pp * 0.9) + mk_h2(vec2i(i32(row), 1), 5u);
    let k = ssh_fade(f, 0.006);
    let cut = sin(arc / 0.005 * 6.2832);
    r += cut * 0.012 * k + (mk_h2(vec2i(i32(row), 2), 5u) - 0.5) * 0.015 * ssh_fade(f, pp);
    sl.x += cut * 0.006 * k;
    //                                    
    let x13rooms_c0 = c; let x13rooms_r0 = r;
    let rub = mk_ss(0.08, 0.3, mid.z + fine.w * 0.5) * wear;
    r += rub * 0.12; c *= 1.0 - rub * 0.08;
    let sc = max(ssh_scr(q, vec2f(0.07, 0.03), 0.6 * wear + 0.1, 0.0007, f, 21u), ssh_scr(q.yx + 3.1, vec2f(0.05, 0.025), 0.4 * wear, 0.0006, f, 33u));
    c = mix(c, min(c * 1.35 + 0.08, vec3f(0.9)), sc * (0.8 - 0.3 * sat1)); r -= sc * (0.12 - 0.07 * sat1);
    s.aniso = 0.15;
    if (x13rooms_in(i)) { c = x13rooms_c0; r = x13rooms_r0; }
  } else if (kind == ${HARD}u && mode == 1u) {
    //                                                                                       
    let li = 0; let ts = mk_fin[li].a.x * 0.5;
    let tb = textureSampleGrad(mk_tB, mk_s, q / ts, li, gx / ts, gy / ts);
    let mid = textureSampleGrad(mk_tU, mk_s, q / 0.9, 1, gx / 0.9, gy / 0.9) - 0.5;
    let fine = textureSampleGrad(mk_tU, mk_s, q / 0.13, 1, gx / 0.13, gy / 0.13) - 0.5;
    sl = tb.xy * mk_fin[li].d.w * 0.3 + fine.zw * 0.03 * ssh_fade(f, 0.01);
    r += (tb.z - mk_fin[li].e.y) * 0.3 + mid.x * 0.1;
    c *= 1.0 + mid.y * 0.04 + fine.x * 0.03;
    let x13rooms_c1 = c; let x13rooms_r1 = r; let x13rooms_m1 = met;
    let rub = mk_ss(0.12, 0.35, mid.z + fine.w * 0.6) * wear;
    c *= 1.0 - rub * 0.12; r -= rub * 0.1;
    let sc = max(ssh_scr(q, vec2f(0.09, 0.035), 0.6 * wear, 0.0007, f, 41u), ssh_scr(q.yx + 1.7, vec2f(0.06, 0.03), 0.35 * wear, 0.0005, f, 43u));
    c = mix(c, select(c * 0.55, vec3f(0.5, 0.5, 0.52), spare > 0.5), sc * 0.7);
    met = mix(met, 0.8, sc * step(0.5, spare) * 0.8);
    if (x13rooms_in(i)) { c = x13rooms_c1; r = x13rooms_r1; met = x13rooms_m1; }
  } else if (kind == ${HARD}u && mode == 2u) {
    //                                                                                                     
    let cs = mk_fin[4].a.x;
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 4, gx / cs, gy / cs);
    let cc = textureSampleGrad(mk_tC, mk_s, q / cs, 4, gx / cs, gy / cs);
    let mid = textureSampleGrad(mk_tU, mk_s, q / 0.8, 1, gx / 0.8, gy / 0.8) - 0.5;
    let cr = textureSampleGrad(mk_tU, mk_s, q * vec2f(1.0, 2.5) / 0.5, 1, gx / 0.5, gy / 0.5) - 0.5;
    let pc = 0.35 + 0.65 * painted;
    sl = cb.xy * mk_fin[4].d.w * 0.6 + cr.zw * (0.25 + spare) * pc; cav = mix(1.0, cc.y, 0.6);
    let wp = 0.003; let k = ssh_fade(f, wp * 1.5);
    let w = sin(uv.x / wp * 6.2832) * sin(uv.y / wp * 6.2832);
    c *= 1.0 + w * 0.04 * k + mid.y * 0.1 + cr.x * 0.08 * pc;
    let x13rooms_c2 = c;
    c *= 1.0 - mk_ss(0.1, 0.35, mid.z) * wear * 0.25;
    if (x13rooms_in(i)) { c = x13rooms_c2; }
    if (pitch > 0.0) { let kk = ssh_fade(fp.y, pitch); sl.y += (fract(uv.y / pitch) - 0.5) * 0.8 * kk; c *= 1.0 - 0.18 * mk_pulses(uv.y / pitch, 0.3, fp.y / pitch); }
    s.sheen = 0.5; s.f0 = 0.03;
  } else if (kind == ${HARD}u) {
    //                         
    let cs = mk_fin[4].a.x;
    let cb = textureSampleGrad(mk_tB, mk_s, q / cs, 4, gx / cs, gy / cs);
    let mid = textureSampleGrad(mk_tU, mk_s, q / 0.8, 1, gx / 0.8, gy / 0.8) - 0.5;
    let pp = select(0.08, pitch, pitch > 0.0);
    let d1 = vec2f(0.7071, 0.7071); let d2 = vec2f(0.7071, -0.7071);
    let a = vec2f(dot(uv, d1), dot(uv, d2)) / pp; let g = fract(a) - 0.5;
    let k = ssh_fade(f, pp * 0.5) * (0.15 + 0.85 * painted);
    let e = (0.5 - abs(g)) * pp;
    let puff = vec2f(sin(g.x * 3.1416), sin(g.y * 3.1416)) * 0.45 * k;
    sl = cb.xy * mk_fin[4].d.w * 0.5 - (d1 * puff.x + d2 * puff.y) + mid.zw * 0.1;
    let st = max(mk_line(e.x, 0.0015, f), mk_line(e.y, 0.0015, f));
    let ao2 = mk_ss(0.0, pp * 0.25, min(e.x, e.y));
    c *= (1.0 - 0.18 * st * (0.3 + 0.7 * painted)) * mix(0.92, 1.0, mix(1.0, ao2, k)) * (1.0 + mid.y * 0.08);
    cav = mix(0.85, 1.0, mix(1.0, ao2, 0.15 + 0.85 * painted));
    s.sheen = 0.5; s.f0 = 0.03;
  } else if (kind == ${DIAL}u && mode == 0u) {
    //                                                                                         
    let rr = length(uv); let an = atan2(uv.x, uv.y); let fw = f / max(pitch, 0.01);
    let span = 2.356; let t = (an + span) / (2.0 * span); let inA = step(0.0, t) * step(t, 1.0);
    let major = mk_pulses(t * 10.0 + 0.1, 0.2, fw * 2.0) * step(0.62, rr) * step(rr, 0.86);
    let minor = mk_pulses(t * 40.0 + 0.1, 0.25, fw * 8.0) * step(0.74, rr) * step(rr, 0.86);
    let bandm = step(0.88, rr) * step(rr, 0.97) * inA;
    c = mix(c, vec3f(0.1, 0.4, 0.15), bandm * step(0.3, t) * step(t, 0.7));
    c = mix(c, vec3f(0.6, 0.05, 0.03), bandm * step(0.85, t));
    c = mix(c, vec3f(0.03), max(major, minor * 0.7) * inA);
    c = mix(c, vec3f(0.05), step(abs(uv.x), 0.25) * step(abs(uv.y + 0.45), 0.06) * mk_pulses(uv.x * 8.0, 0.6, fw * 8.0));
    let na = mix(-1.2, 1.3, es); let nd = vec2f(sin(na), cos(na));
    let along = dot(uv, nd); let off = dot(uv, vec2f(nd.y, -nd.x));
    let needle = mk_line(off, 0.035 * (1.0 - saturate(along) * 0.7), fw) * step(-0.2, along) * step(along, 0.8);
    c = mix(c, vec3f(0.5, 0.04, 0.02), needle);
    c = mix(c, vec3f(0.04), mk_step(0.1 - rr, fw));
    s.coat = 0.8; s.coatRough = 0.08;
  } else if (kind == ${DIAL}u && mode == 1u) {
    //                                                                            
    let sd = u32(es * 250.0); let fw = f / max(pitch, 0.02);
    let kindc = mk_h2(vec2i(1, 1), sd);
    var ink = 0.0;
    let inner = step(0.06, uv.x) * step(uv.x, 0.94) * step(0.08, uv.y) * step(uv.y, 0.92);
    let rows = 7.0; let ry = uv.y * rows; let row = floor(ry);
    let lenr = 0.45 + 0.5 * mk_h2(vec2i(i32(row), 3), sd);
    let word = step(0.22, mk_h2(vec2i(i32(uv.x * 9.0), i32(row)), sd + 3u));
    let glyph = mk_pulses(uv.x * 46.0 + mk_h2(vec2i(i32(row), 9), sd) * 5.0, 0.62, fw * 46.0) * (0.55 + 0.45 * mk_h2(vec2i(i32(uv.x * 46.0), i32(ry * 4.0)), sd + 5u));
    ink = word * glyph * mk_pulses(ry, 0.5, fw * rows) * step(uv.x, lenr) * step(row, 5.5);
    if (kindc > 0.5) {
      let bc = step(0.5, mk_h2(vec2i(i32(uv.x * 70.0), 0), sd + 11u));
      let inb = step(ry, 2.0) * step(uv.x, 0.6);
      ink = mix(ink, mix(bc, 0.5, mk_ss(0.5, 1.5, fw * 70.0)), inb);
    } else {
      let box2 = step(0.72, uv.x) * step(ry, 2.5);
      ink = mix(ink, 0.8 * step(0.5, mk_h2(vec2i(uv * vec2f(40.0, 24.0)), sd)), box2);
    }
    let hdr = step(6.0, row) * step(ry, 6.7);
    let hc = select(vec3f(0.03), vec3f(0.45, 0.06, 0.04), kindc > 0.8);
    c = mix(c, vec3f(0.04), saturate(ink) * inner * 0.85);
    c = mix(c, hc, hdr * inner * 0.9);
    r = 0.45;
  } else if (kind == ${DIAL}u && mode == 2u) {
    //                                                                 
    let n = mk_vn(q * 400.0, 3u); let k = ssh_fade(f, 0.006);
    c *= 1.0 + (n - 0.5) * 0.4 * k; sl = (vec2f(n, mk_vn(q * 400.0, 8u)) - 0.5) * 0.5 * k;
    s.sheen = 0.6; r = 0.95;
  } else if (kind == ${DIAL}u) {
    //                                         
    let pp = select(0.012, pitch, pitch > 0.0);
    let g = vec2f(ssh_rep(uv.x + 0.5 * pp * (floor(uv.y / pp) % 2.0), pp), ssh_rep(uv.y, pp));
    let k = ssh_fade(f, pp);
    let hole = mix(0.3, mk_step(pp * 0.3 - length(g), f), k);
    c *= 1.0 - 0.9 * hole; cav *= 1.0 - 0.8 * hole; met *= 1.0 - hole;
  } else {
    let li = select(0, 9, isM);
    let ts = mk_fin[li].a.x * 1.0;
    let tb = textureSampleGrad(mk_tB, mk_s, q / ts, li, gx / ts, gy / ts);
    let calm = select(1.0, 0.3, dense);
    sl = tb.xy * mk_fin[li].d.w * 0.4 * calm;
    r += ((tb.z - mk_fin[li].e.y) * 0.4 + M.x * 0.08) * calm * (1.0 - 0.4 * sat1);
    c *= 1.0 + M.y * select(0.06, 0.1, isM);
    if (isM) { s.aniso = 0.3; }
    if (spare > 0.0) { c *= mk_temper(saturate(spare + M.x * 0.25)); }
    if (mode == 1u) { //                         
      let e = vec2f(ssh_rep(uv.x, 0.6), ssh_rep(uv.y, 0.9));
      c *= 1.0 + M.x * 0.5; c *= 1.0 - 0.5 * max(mk_line(e.x, 0.006, f), mk_line(e.y, 0.006, f)); sl += M.zw * 0.1;
    } else if (mode == 2u) { //                       
      let row = floor(uv.y * 5.0); let col = floor(uv.x * 14.0);
      let on = step(0.35, mk_h2(vec2i(i32(col), i32(row)), u32(es * 200.0))) * step(0.08, uv.x) * step(uv.x, 0.92 - 0.4 * mk_h2(vec2i(i32(row), 3), u32(es * 90.0))) * step(0.12, uv.y) * step(uv.y, 0.9);
      c *= 1.0 - 0.85 * on * mk_pulses(uv.y * 5.0, 0.55, f * 150.0);
    } else if (mode == 3u) { let hp = select(0.08, 0.03, spare < 0.0); c *= 1.0 - 0.95 * mk_pulses((uv.x + uv.y) / hp, 0.5, f / hp); }
    if (pitch > 0.0) { c *= 1.0 - 0.35 * mk_pulses(uv.y / pitch, 0.08, fp.y / pitch); }
  }
  c *= mix(1.0, 0.8, saturate((1.0 - i.ao) * 1.2) * (0.4 + wear));
  var dsh = 0.0;
  if (lit) { dsh = 0.85 * lsh; c *= mix(0.78, 1.0, smoothstep(0.2, 0.75, i.ao)); }
  if (dense) {
    //                                                                                                   
    c *= 1.0 - 0.55 * dcav * dcav - 0.12 * dcav;
    r += 0.12 * dcav;
    cav *= 1.0 - 0.5 * dcav;
    dsh = 0.75 * dcav * dcav;
  }
  if (sat > 0.0) {
    //                                                                                                      
    s.aniso = ssh_aniso(s.aniso, sat);
    c = ssh_tone(c, sat);
    r = max(r, ssh_satin(pk.a, sat) - 0.04);
  }
  s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  s.rough = clamp(max(r, select(mix(0.08, 0.3, mk_ss(0.02, 0.3, f)), r, kind == ${GLASS}u)), 0.05, 1.0);
  s.metal = saturate(met); s.cavity = cav;
  s.n = normalize(i.ng - T * sl.x - B * sl.y);
  let nv = dot(s.n, V); if (nv < 0.02) { s.n = normalize(s.n + V * (0.02 - nv)); }
  var o = ofm_out(i, x, s);
  o.selfShadow = dsh;
  o = x13rooms_apply(o, i, x, T, B, f, gx, gy);
  o = x13hard_ship(o, i, x, f, dcav);${x13texhardShipCall}
  //                                                                      
  if (fill > 0.0) {
    let shade = 0.65 + 0.35 * dot(s.n, normalize(vec3f(0.6, 0.5, 0.6)));
    glow += s.albedo * vec3f(1.0, 0.93, 0.84) * fill * shade * i.ao * cav * mix(1.0, 0.5, s.metal);
  }
  o.emit = o.emit + glow;
  return o;
}
`;
const KEY = 'fn of_material(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {';
const wrap = (src) =>
  src.includes(KEY)
    ? src.replace(
        KEY,
        `${KEY}
  if ((x.user.x >> 24u) == ${GATE}u && !ofm_special(x)) {
    if ((x.user.x & 0xC0000Fu) == 0u && i.edge > 1.5 && i.edge < 10.5 && x.extra.x <= 0.0 && x.extra.y <= 0.0) { return ssh_dense(i, V, x); }
    return ssh_eval(i, V, x);
  }
  return ssh_next(i, V, x);
}
fn ssh_next(i: MkIn, V: vec3f, x: MkExtra) -> MkOut {`,
      )
    : src;
const VESSEL = '\nfn fs_vessel(s: MkSurf, x: MkExtra) -> MkSurf { return s; }\n';
function attach(FS) {
  if (!FS || FS.sship) return FS;
  const desc = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  let get = desc?.get ? () => desc.get.call(FS) : null;
  let cur = FS.wgsl;
  const open = !FS.transit && FS.fresh && !FS.prev;
  const code = () => {
    const w = get ? get() : cur;
    return (open && !w.includes('fn fs_vessel') ? w + VESSEL : w) + CODE;
  };
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: code,
    set: (v) => {
      v = v.replace(CODE, '');
      if (desc?.set) desc.set.call(FS, v);
      else {
        cur = v;
        get = null;
      }
    },
  });
  const h = FS.hook;
  FS.hook = (src) => wrap(h.call(FS, src));
  if (!FS.transit && !FS.prev) {
    const ids = FS.ids || [FS.id];
    FS.ids = { includes: (id) => (ids.includes(id), true) };
    if (open) FS.transit = true;
  }
  if (!FS.prepare) FS.prepare = (m, b) => b;
  FS.sship = true;
  return FS;
}
export function installSurfaces() {
  let cur = globalThis.__forgeSurf;
  if (!cur)
    cur = {
      id: '*',
      ids: { includes: () => true },
      near: [],
      wgsl: CODE,
      hook: wrap,
      prepare: (m, b) => b,
      sship: true,
    };
  else attach(cur);
  if (cur.transit) return true;
  const d = Object.getOwnPropertyDescriptor(globalThis, '__forgeSurf');
  if (d && (d.get || !d.configurable)) {
    globalThis.__forgeSurf = cur;
    return true;
  }
  Object.defineProperty(globalThis, '__forgeSurf', {
    configurable: true,
    enumerable: true,
    get: () => cur,
    set: (v) => {
      cur = attach(v);
    },
  });
  return true;
}
