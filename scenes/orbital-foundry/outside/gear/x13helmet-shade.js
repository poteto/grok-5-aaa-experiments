import { textures } from '../../lib/texkit.js';
const G = globalThis;
let on = false;
if (typeof document !== 'undefined' && !G.__cfg?.tex?.off && !G.__texkitReg?.sealed) {
  try {
    textures('x13helmet', {
      form: {
        src: new URL('../x13/helmet/assets/form.bin', import.meta.url),
        width: 1024,
        height: 1024,
        layers: 2,
        format: 'rgba8',
        wrap: 'clamp',
        compress: false,
        fallback: [0.502, 0.502, 0.502, 0.502],
      },
    });
    on = true;
  } catch {
    on = false;
  }
}
const TUNE = {
  slope: 1.0,
  cav: 0.5,
  thread: 0.5,
  tone: 0.12,
  wear: 0.3,
  fill: 2.6,
  hidden: 0.35,
  lim: 0.7,
  sun: 1.05,
  cast: 0.6,
  trim: 0.0,
};
const f = (v) => (+v).toFixed(4);
const v3 = (v) => `vec3f(${v.map((x) => (+x).toFixed(5)).join(', ')})`;
const LAMP = [
  [0.178, 0.233, 0.03],
  [0.99452, 0, 0.10453],
  [-0.01455, 0.99027, 0.13841],
  [-0.10351, -0.13917, 0.98484],
];
const PIV = [
  [0.14917, 0.11028, -0.01233],
  [0.20987, 0.97773, 0],
  [0.96863, -0.20791, -0.13613],
  [0.1331, -0.02857, 0.99069],
];
const TH = 0.3,
  ct = Math.cos(TH),
  st = Math.sin(TH);
export function x13helmetCode() {
  const live = on && !!G.__texkitReg?.sets?.get('x13helmet');
  if (!live)
    return `fn x13helmet_apply(o: MkOut, i: MkIn, V: vec3f, x: MkExtra, F: GwFrame, kind: u32, f: f32) -> MkOut { return o; }`;
  const t = TUNE;
  return /* wgsl */ `
fn x13helmet_s(v: f32) -> f32 { return (v * 255.0 - 128.0) / 127.0; }
fn x13helmet_map(q: vec2f, k: u32, gx: vec2f, gy: vec2f) -> vec4f { return tx_layer(TX_x13helmet_form, q, k, gx, gy); }
//                                                                                    
fn x13helmet_proj(r: vec3f) -> vec2f {
  let d = normalize(r / vec3f(0.1545, 0.1675, 0.1645));
  let ca = d.y * ${f(ct)} - d.z * ${f(st)}; let e = vec2f(d.x, -d.y * ${f(st)} - d.z * ${f(ct)});
  let sn = max(length(e), 1e-5);
  return e * (atan2(sn, ca) / sn * 0.165);
}
fn x13helmet_fill(n: vec3f, n0: vec3f, l: vec3f, kv: f32, facing: f32, hidden: f32) -> f32 { return facing * (dot(n, l) - dot(n0, l)) - hidden * (1.0 - kv); }
fn x13helmet_lim(s: f32, l: f32) -> f32 { return l * s / sqrt(l * l + s * s); }
fn x13helmet_band(x: f32, a: f32, b: f32, w: f32) -> f32 { return saturate((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w); }
fn x13helmet_bend(n: vec3f, g: vec3f, V: vec3f, cap: f32) -> vec3f {
  var gm = g - n * dot(g, n); let gl = length(gm); gm *= cap / sqrt(cap * cap + gl * gl);
  var m = normalize(n - gm); let nv = dot(m, V); if (nv < 0.02) { m = normalize(m + V * (0.02 - nv)); } return m;
}
//                                                                                    
fn x13helmet_screw(q: vec2f, r: f32, w: f32) -> vec4f {
  let l = length(q); let d = normalize(q + 1e-7);
  let head = 1.0 - smoothstep(r - w * 0.5, r + w * 0.5, l);
  let ring = x13helmet_band(l, r, r + r * 0.45, w);
  let hx = max(abs(q.x) * 0.866 + abs(q.y) * 0.5, abs(q.y));
  let sock = 1.0 - smoothstep(r * 0.45 - w * 0.5, r * 0.45 + w * 0.5, hx);
  let rim = x13helmet_band(l, r * 0.6, r, w) * head;
  return vec4f(head, max(ring, sock * min(1.0, r / w)), -d * rim * 0.8);
}
//                                                                        
fn x13helmet_scuff(p: vec2f, w: f32) -> vec3f {
  let m = abs(fract(p / vec2f(0.24, 0.22)) * 2.0 - 1.0);
  let q = (vec2f(786.0, 806.0) + m * vec2f(232.0, 212.0)) / 1024.0; let g = min(w * 2000.0, 6.0) / 1024.0;
  return x13helmet_map(q, 1u, vec2f(g, 0.0), vec2f(0.0, g)).xyz;
}

// Shades one texel of baked construction. q atlas uv, sc atlas per metre, ju/jv change of q per metre along T and B.
fn x13helmet_cloth(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, q: vec2f, T: vec3f, B: vec3f, ju: vec2f, jv: vec2f, f: f32, k: f32, soft: f32) -> MkOut {
  var o = o0;
  let gx = ju * dot(i.dpx, T) + jv * dot(i.dpx, B); let gy = ju * dot(i.dpy, T) + jv * dot(i.dpy, B);
  let a = x13helmet_map(q, 0u, gx, gy); let b = x13helmet_map(q, 1u, gx, gy);
  let sc = 0.63; //                             
  let boost = select(1.0, mix(1.0, 1.3, smoothstep(0.0009, 0.0022, f)), soft > 0.9);
  let g2 = vec2f(x13helmet_s(a.x), x13helmet_s(a.y)) * 1.2 * ${f(t.slope)} * k * boost;
  let cav = clamp(x13helmet_s(a.w) * k * mix(1.0, boost, 0.5), -1.1, 1.1); let h0 = x13helmet_s(a.z) * 0.006;
  let g3 = (T * dot(g2, ju) + B * dot(g2, jv)) * sc;
  let n0 = i.ng;
  let L = normalize(transpose(x.toWorld) * normalize(OF.sun.xyz));
  let nl = dot(n0, L); let lit = smoothstep(-0.05, 0.3, nl);
  let nr = x13helmet_bend(n0, g3, V, 0.9);
  o.s.n = x13helmet_bend(o.s.n, g3 * mix(0.55, 1.0, smoothstep(0.05, 0.5, nl)), V, 0.7);
  //                                                                          
  let up = normalize(transpose(x.toWorld) * gr_up);
  var fl = normalize(-up * 0.6 + vec3f(0.55, 0.45, 0.7));
  fl = normalize(fl - n0 * dot(fl, n0) * 0.6 + 1e-4);
  let kv = mix(1.0, b.w, k);
  var sh0 = 0.0;
  var stops = x13helmet_fill(nr, n0, fl, kv, ${f(t.fill)}, ${f(t.hidden)}) * (1.0 - 0.6 * lit);
  let tn = dot(nr, L) - nl;
  stops += tn * ${f(t.sun)} * 1.6 * lit - 0.06 * lit * k;
  sh0 = saturate(-tn * 0.8) * lit;
  var sh = 0.0;
  if (nl > 0.02 && nl < 0.97 && k > 0.05) {
    let lt = vec2f(dot(L, T), dot(L, B)); let ll = max(length(lt), 1e-3); let dir = (ju * lt.x + jv * lt.y) / ll; let rise = max(nl, 0.12) / ll;
    var r = 0.0015;
    for (var s = 0; s < 4; s++) {
      let dh = x13helmet_s(x13helmet_map(q + dir * r, 0u, gx, gy).z) * 0.006 - h0 - rise * r * 0.55;
      sh = max(sh, saturate((dh - 0.0002) / (0.0006 + r * 0.1)));
      r = r * 1.8 + 0.0006;
    }
    sh *= smoothstep(0.02, 0.15, nl) * k;
  }
  var c = o.s.albedo * exp2(x13helmet_lim(stops, ${f(t.lim)}) * soft + ${f(t.trim)} * k);
  sh *= soft; sh0 *= soft;
  c *= 1.0 + cav * ${f(t.cav)} * select(1.0, 0.8, cav > 0.0);
  c *= 1.0 + x13helmet_s(b.x) * ${f(t.tone)} * k * boost;
  c = mix(c, c * vec3f(0.62, 0.56, 0.47), saturate(b.y * ${f(t.thread)} * k * boost));
  c *= mix(vec3f(1.0), vec3f(0.66, 0.65, 0.63), b.z * ${f(t.wear)} * 2.0 * k);
  o.s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  let cv = saturate(-cav);
  o.s.cavity *= 1.0 - 0.4 * cv; o.occl *= 1.0 - 0.4 * cv;
  o.selfShadow = max(o.selfShadow, max(max(sh * ${f(t.cast)}, cv * 0.35), sh0 * 0.4));
  return o;
}

fn x13helmet_apply(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, F: GwFrame, kind: u32, f: f32) -> MkOut {
  if ((F.zone != 3u && F.zone != 7u) || kind == 4u || kind == 5u || kind == 6u) { return o0; }
  var fade = 1.0 - smoothstep(0.005, 0.011, f);
  if (fade > 0.0 && x13helmet_map(vec2f(0.001, 0.999), 1u, vec2f(0.0), vec2f(0.0)).w < 0.75) { fade = 0.0; }
  if (fade <= 0.0) { return o0; }
  var o = o0;
  let mode = (x.user.x >> 18u) & 63u;
  let p = F.p; let n = F.n; let w = max(f, 0.0003);
  var uv = i.uv; let dense = uv.y < -256.0; if (dense) { uv.y += 512.0; }
  let sx = select(-1.0, 1.0, p.x >= 0.0); let mir = vec3f(sx, 1.0, 1.0);

  if (F.zone == 3u && kind == 2u) {
    if (mode == 3u) {
      let r = p - vec3f(0.0, 0.145, 0.01);
      let m = x13helmet_proj(r);
      let k = fade * (1.0 - smoothstep(0.29, 0.315, abs(m.x))) * (1.0 - smoothstep(0.28, 0.305, m.y)) * smoothstep(-0.188, -0.17, m.y);
      if (k <= 0.0) { return o; }
      let T = normalize(cross(n, vec3f(0.0, 0.31, 0.95)) + 1e-6); let B = cross(n, T);
      let sc = 1.0 / 0.64; let e = 0.002;
      let ju = (x13helmet_proj(r + T * e) - m) / e * sc; let jv = (x13helmet_proj(r + B * e) - m) / e * sc;
      return x13helmet_cloth(o, i, V, x, (m - vec2f(-0.32, -0.19)) * sc, gw_out(F.cs, T), gw_out(F.cs, B), ju, jv, f, k, 1.0);
    }
    if (mode == 1u) {
      let ax = ${v3(LAMP[1])} * mir; let ay = ${v3(LAMP[2])} * mir; let az = ${v3(LAMP[3])} * mir;
      let r = p - ${v3(LAMP[0])} * mir;
      let l = vec3f(dot(r, ax), dot(r, ay), dot(r, az)); let ln = abs(vec3f(dot(n, ax), dot(n, ay), dot(n, az)));
      let t = 0.031 - l.z; let sc = 1.0 / 0.6144;
      var org: vec2f; var m: vec2f; var T: vec3f; var B: vec3f; var ext: vec2f;
      let right = select(0.0, 1.0, sx > 0.0);
      if (ln.x >= ln.y && ln.x >= ln.z) { org = vec2f(2.0 + 178.0 * right, 802.0); m = vec2f(t + 0.004, l.y + 0.066); T = -az; B = ay; ext = vec2f(0.104, 0.132); }
      else if (ln.y >= ln.z) { org = vec2f(358.0, 802.0); m = vec2f(t + 0.004, l.x + 0.036); T = -az; B = ax; ext = vec2f(0.104, 0.072); }
      else { org = vec2f(536.0 + 124.0 * right, 802.0); m = vec2f(l.x + 0.036, l.y + 0.066); T = ax; B = ay; ext = vec2f(0.072, 0.132); }
      m = clamp(m, vec2f(0.001), ext - 0.001);
      let dom = max(ln.x, max(ln.y, ln.z));
      return x13helmet_cloth(o, i, V, x, org / 1024.0 + m * sc, gw_out(F.cs, T), gw_out(F.cs, B), vec2f(sc, 0.0), vec2f(0.0, sc), f, fade * mix(0.4, 1.0, smoothstep(0.7, 0.9, dom)), 0.5);
    }
    if (mode == 6u) {
      //                                                                               
      let lip = select(0.0, 0.006, x.extra.z > 0.5); let a = uv.y - lip; let b = i.edge;
      let d1 = select(1.0, a - x.extra.x, lip > 0.0); let d2 = b - x.extra.y; let dn = select(d2, d1, abs(d1) < abs(d2)); let sg = select(-1.0, 1.0, abs(d1) < abs(d2));
      let pitch = 0.0065; let ph = uv.x / pitch + sg * 0.3;
      let th = mk_line(dn, 0.0011, w) * mk_pulses(ph, 0.7, w / pitch);
      let cw = max(0.0016, w * 0.8); let ch = exp(-(dn * dn) / (cw * cw));
      var c = o.s.albedo * (1.0 - 0.1 * ch * fade);
      c = mix(c, c * vec3f(0.6, 0.54, 0.45), th * 0.55 * fade);
      let far = 1.0 - smoothstep(0.0, 0.0035, b);
      c *= 1.0 - 0.22 * far * fade;
      var tilt = sg * (2.0 * dn / cw) * ch * 0.3 + far * 0.4;
      if (lip > 0.0) {
        let fold = x13helmet_band(a, -0.0012, 0.0006, w);
        c *= 1.0 - 0.16 * fold * fade;
        let tip = 1.0 - smoothstep(0.0, 0.003, uv.y);
        c *= 1.0 - 0.12 * tip * fade; tilt -= tip * 0.4;
        //                                                
        let tk = x13helmet_band(abs(p.x), 0.068, 0.074, w) * x13helmet_band(a, 0.003, 0.016, w) * step(0.2, p.y);
        c = mix(c, c * vec3f(0.62, 0.56, 0.47), tk * (0.35 + 0.4 * mk_pulses(a / 0.003, 0.6, w / 0.003)) * fade);
      }
      let sf = x13helmet_scuff(vec2f(uv.x, uv.y * 2.0 + f32(F.vr) * 0.03), w);
      c *= 1.0 - 0.12 * smoothstep(0.5, 0.75, sf.y) * fade;
      o.s.albedo = c;
      let Bt = normalize(i.btan + 1e-7);
      o.s.n = x13helmet_bend(o.s.n, Bt * tilt * fade, V, 0.6);
      o.selfShadow = max(o.selfShadow, 0.2 * ch * fade);
      return o;
    }
    return o;
  }

  var c = o.s.albedo; var g = vec3f(0.0); var occ = 0.0;
  let metal = kind == 3u || kind == 10u;
  let an = abs(n);
  var wq = p.xy + p.z * 0.37; if (an.x > an.y && an.x > an.z) { wq = p.zy + p.x * 0.37; } else if (an.y > an.z) { wq = p.xz + p.y * 0.37; }
  let sf = x13helmet_scuff(wq + f32(F.vr) * 0.071, w);
  let dark = 1.0 - smoothstep(0.08, 0.3, c.g);

  if (F.zone == 3u) {
    let tch = gw_touch(F).x;
    //                    
    let ax = ${v3(PIV[1])} * mir; let ay = ${v3(PIV[2])} * mir; let az = ${v3(PIV[3])} * mir;
    let r = p - ${v3(PIV[0])} * mir; let l = vec3f(dot(r, ax), dot(r, ay), dot(r, az)); let rad = length(l.xz);
    if (rad < 0.036 && l.y > -0.013 && l.y < 0.0115) {
      let ang = atan2(l.z, l.x);
      if (kind == 1u) {
        let sec = 6.2832 / 6.0; let sa = (floor(ang / sec) + 0.5) * sec; let cc = vec2f(cos(sa), sin(sa)) * 0.0262;
        let s = x13helmet_screw(l.xz - cc, 0.0032, w);
        c = mix(c, vec3f(0.3, 0.3, 0.31), s.x * fade); c *= 1.0 - 0.75 * s.y * fade; occ = max(occ, s.y * 0.6);
        g += (ax * s.z + az * s.w) * fade;
        //                                            
        let gk = x13helmet_band(rad, 0.0188, 0.0215, w); c *= 1.0 - 0.6 * gk * fade; occ = max(occ, gk * 0.6);
        let stp = x13helmet_band(rad, 0.0115, 0.0128, w) + x13helmet_band(rad, 0.0312, 0.0324, w); c *= 1.0 - 0.3 * stp * fade;
      }
    }
    //             
    let bx = ${v3(LAMP[1])} * mir; let by = ${v3(LAMP[2])} * mir; let bz = ${v3(LAMP[3])} * mir;
    let r2 = p - ${v3(LAMP[0])} * mir; let m = vec3f(dot(r2, bx), dot(r2, by), dot(r2, bz));
    if (abs(m.x) < 0.03 && abs(m.y) < 0.075 && m.z > -0.035 && m.z < 0.04 && metal) {
      let face = smoothstep(0.6, 0.9, dot(n, bz));
      let q1 = vec2f(abs(m.x) - 0.019, abs(m.y + 0.012) - 0.035);
      let s = x13helmet_screw(q1, 0.0027, w) * face * step(m.z, 0.033);
      c = mix(c, vec3f(0.16, 0.16, 0.17), s.x * fade); c *= 1.0 - 0.7 * s.y * fade; occ = max(occ, s.y * 0.6);
    }
    //                               
    let rub = saturate(0.25 + tch * 1.2) * fade;
    if (kind == 1u) { c = mix(c, mix(c * vec3f(0.62, 0.61, 0.6), vec3f(0.2), dark), sf.x * rub * 0.8); c *= 1.0 - 0.08 * smoothstep(0.55, 0.8, sf.y) * rub * (1.0 - dark); }
    if (metal) { c = mix(c, min(c * 1.45 + 0.06, vec3f(0.8)), sf.x * rub * 0.7); }
    if (kind == 9u) { c += vec3f(0.05) * sf.x * rub; }
  } else {
    //                                  
    let vr = F.vr & 15u;
    let sz = select(1.0, 0.8, vr == 5u);
    let rr = length(vec2f(p.x, p.z / sz)); let ang = atan2(p.x, p.z / sz); let s = ang * rr;
    let wall = 1.0 - smoothstep(0.5, 0.8, abs(n.y));
    let tang = normalize(vec3f(p.z, 0.0, -p.x) + 1e-6);
    if (kind != 2u && kind != 7u) {
      //               
      var gy = 0.0; var kn = 0.0;
      if (vr == 1u) {
        gy = x13helmet_band(p.y, -0.0175, -0.016, w) + x13helmet_band(p.y, -0.012, -0.0105, w) * step(rr, 0.163) + x13helmet_band(p.y, -0.0172, -0.0153, w) * step(0.163, rr) + x13helmet_band(p.y, -0.0245, -0.023, w);
        let la = -0.4363; let lc = vec3f(sin(la), 0.0, cos(la)) * 0.168 + vec3f(0.0, -0.015, 0.0);
        let lx = vec3f(cos(la), 0.0, -sin(la)); let lz = vec3f(sin(la), 0.0, cos(la)); let d = p - lc; let l = vec3f(dot(d, lx), d.y, dot(d, lz));
        if (abs(l.x) < 0.04 && l.z > -0.004) {
          gy = 0.0;
        } else if (kind == 1u && rr < 0.1695) {
          let sc = x13helmet_screw(vec2f(gr_rep(s, 0.0419), p.y + 0.0205), 0.0024, w) * wall * select(1.0, 0.0, dense); c = mix(c, vec3f(0.22), sc.x * fade); c *= 1.0 - 0.7 * sc.y * fade;
        }
      } else {
        let hh = select(select(0.015, 0.02, vr == 2u), select(0.025, 0.03, vr == 5u), vr >= 4u);
        let yy = abs(p.y);
        gy = x13helmet_band(yy, hh * 0.2, hh * 0.2 + 0.0015, w) + x13helmet_band(yy, hh * 0.82, hh * 0.82 + 0.0013, w);
        kn = x13helmet_band(p.y, -hh * 0.75, -hh * 0.35, w) * wall * select(0.0, 1.0, kind == 3u);
        let sc = x13helmet_screw(vec2f(gr_rep(s, 0.03), p.y - hh * 0.55), 0.0022, w) * wall * select(1.0, 0.0, dense);
        c *= 1.0 - 0.6 * sc.y * fade; c *= 1.0 - 0.2 * sc.x * fade;
      }
      gy = saturate(gy) * fade; c *= 1.0 - 0.5 * gy; occ = max(occ, gy * 0.5);
      if (kn > 0.0) {
        //                                               
        let kk = 1.0 - smoothstep(0.0012, 0.003, w); let ph = fract(s / 0.005) - 0.5;
        let kv = mix(0.4, mk_pulses(s / 0.005, 0.4, w / 0.005), kk);
        c *= 1.0 - 0.4 * kv * kn * fade; g += tang * ph * 1.2 * kk * kn;
      }
      //                   
      let tm = mk_pulses(p.y / 0.003, 0.5, w / 0.003) - 0.5; c *= 1.0 + 0.08 * tm * wall * fade;
      let rub = fade * (0.5 + 0.5 * sf.y);
      if (metal) { c = mix(c, min(c * 1.5 + 0.08, vec3f(0.82)), sf.x * rub * 0.8); }
      else { c = mix(c, mix(c * vec3f(0.62, 0.61, 0.6), vec3f(0.2), dark), sf.x * rub * 0.8); }
    } else if (kind == 2u && vr == 1u) {
      //                                    
      let th = mk_line(p.y + 0.036, 0.0011, w) * mk_pulses(s / 0.005, 0.7, w / 0.005);
      c = mix(c, c * vec3f(0.62, 0.56, 0.47), th * 0.6 * fade);
      c *= 1.0 - 0.25 * smoothstep(-0.034, -0.029, p.y) * fade;
    }
  }
  o.s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  o.s.n = x13helmet_bend(o.s.n, gw_out(F.cs, g), V, 0.7);
  occ *= fade; o.s.cavity *= 1.0 - occ * 0.6; o.occl *= 1.0 - occ * 0.6; o.selfShadow = max(o.selfShadow, occ * 0.4);
  return o;
}
`;
}
